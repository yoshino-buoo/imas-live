#!/usr/bin/env python3
"""Fit each imported model's hand around a light stick.

    .venv/bin/python -B scripts/fan_grip.py            refits every imported model
    .venv/bin/python -B scripts/fan_grip.py haruka     or only some

import-fan-model.py does this for new models. Hands differ in palm depth and
finger length, so one fixed grip pushes the stick through some of them. The
result is stored as "grip" in model.json: where the stick crosses the palm,
measured from the wrist, how it leans there, and how far each finger joint bends.

First the hand closes firmly around a plain thin rod. From there it opens just
enough for the real handle, keeping the fingers wrapped as far around as they
were: a hand that merely touches the handle everywhere looks like it lets go.
The row of knuckles is some eleven degrees off square to the hand. The stick leans
half as far, which looks straighter and holds as well, and the index finger stays
below the ring.
"""

import hashlib
import json
import os
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np

MODELS = Path(__file__).resolve().parents[1] / "assets/local-models"
DIGITS = ["Index", "Middle", "Ring", "Pinky", "Thumb"]
SIZE = 1.335  # Of the avatars in the scene.
ROD = .0188 / SIZE
# Height above the hand and radius of the handle and the ring, from STICK_SHAPE in simulator.js.
STICK = np.array([
    [-.0873, .0032], [-.0802, .0145], [-.0712, .0189], [-.0623, .0218], [-.0533, .0225], [-.0443, .0220],
    [-.0353, .0213], [-.0263, .0204], [-.0174, .0197], [-.0084, .0193], [.0006, .0195], [.0096, .0198],
    [.0186, .0209], [.0275, .0220], [.0365, .0228], [.0455, .0236], [.0456, .0248], [.0785, .0248], [.0786, .0222], [.31, .0222],
]) / SIZE
RING = .0455 / SIZE  # Its lower edge.
LEAN = .5  # Of the slope of the knuckles.
LOW, HIGH = -.015, .004  # How far the hand may slide along the handle.
TWIST = [.40, .72, .72]  # How audience-avatars.js folds the thumb across the palm.
FINGER, THUMB = np.array([.75, 1.15, .9]), np.array([.7, -.12, -.11])


def turn(axis, angle):
    c, s = np.cos(angle), np.sin(angle)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]] if axis == "z" else [[c, 0, s], [0, 1, 0], [-s, 0, c]])


def grown(corners, shares):
    """The triangles of the hand itself. Cuffs, bands and rings are pieces of their own: they carry
    neither three of the fingers nor are they a finger."""
    if not len(corners):
        return np.zeros(0, bool)
    spots = np.unique(np.round(corners.reshape(-1, 3), 5), axis=0, return_inverse=True)[1].reshape(-1, 3)
    piece = np.arange(spots.max() + 1)
    while True:
        lowest = piece.copy()
        np.minimum.at(lowest, spots, piece[spots].min(1)[:, None])
        if (lowest == piece).all():
            break
        piece = lowest
    piece = np.unique(piece[spots[:, 0]], return_inverse=True)[1].ravel()
    each = shares.mean(1)
    digit = np.where(each[:, 1:].sum(1) > .5, each[:, 1:].reshape(-1, 5, 3).sum(2).argmax(1), -1)
    carried = sum(np.bincount(piece[digit == i], minlength=piece.max() + 1) > 0 for i in range(5))
    return ((carried > 2) | (np.bincount(piece, each[:, 1:].sum(1)) > .9 * np.bincount(piece, each.sum(1))))[piece]


class Hand:
    """The left hand, with the wrist at the origin and the fingers along +X."""

    def __init__(self, folder):
        model = json.loads((folder / "model.json").read_text(encoding="utf-8"))
        blob, names = (folder / "geometry.bin").read_bytes(), list(model["joints"])
        read = lambda entry, kind, size: np.frombuffer(blob, kind, entry[1], entry[0]).reshape(-1, size)
        self.scale = 1.256 / model["neck"][1]
        wrist = np.array(model["joints"]["LHand"])
        self.joints = [[(np.array(model["joints"][f"L{digit}{i}"]) - wrist) * self.scale for i in (1, 2, 3)] for digit in DIGITS]
        columns = [names.index("LHand")] + [names.index(f"L{digit}{i}") for digit in DIGITS for i in (1, 2, 3)]
        kept = []
        for part in model["meshes"]:
            p, slots = read(part["position"], "<f4", 3).astype("f8"), read(part["joints"], "u1", 4).astype(int)
            total = np.zeros((len(p), len(names)))
            np.add.at(total, (np.arange(len(p))[:, None], slots), read(part["weights"], "<f4", 4))
            total, p = total[:, columns], (p - wrist) * self.scale
            faces = read(part["index"], "<u2", 3).astype(int)
            # Sleeves and bracelets sit behind the wrist and do not touch the stick.
            faces = faces[(total[faces].sum(2) > .5).all(1) & (p[faces][:, :, 0] > .005).all(1)]
            kept.append((p[faces], total[faces]))
        corners, shares = (np.concatenate(both) for both in zip(*kept))
        chosen = grown(corners, shares)
        corners, shares = corners[chosen], shares[chosen]
        points, weights = [], []
        for i in range(5):  # Points across each triangle, as low-detail hands have large ones.
            for j in range(5 - i):
                share = np.array([4 - i - j, i, j]) / 4
                points.append(np.einsum("k,fkx->fx", share, corners))
                weights.append(np.einsum("k,fkx->fx", share, shares))
        self.points, self.weights = np.concatenate(points), np.concatenate(weights)
        self.weights /= self.weights.sum(1, keepdims=True)
        # From the little finger's knuckle to the index finger's, as a slope against the hand's Z.
        row = self.joints[0][0] - self.joints[3][0]
        self.lean = LEAN * row[:2] / row[2]
        self.axis = np.array([*self.lean, 1]) / np.linalg.norm([*self.lean, 1])
        self.digit = np.array([-1] + [i for i in range(5) for _ in range(3)])[self.weights.argmax(1)]

        chosen = [self.digit == digit for digit in [*range(5), -1]]
        self.parts = [[(self.points[part][::step], self.weights[part][::step]) for part in chosen] for step in (1, 3)]
        self.ends = [[weights[:, 3 + digit * 3] > .6 for digit, (_, weights) in enumerate(parts[:4])] for parts in self.parts]

    def moved(self, digit, bend, rough=0):
        """The points of one finger, bent, or of the palm (-1). A third of them when rough."""
        points, weights = self.parts[rough][digit]
        if digit < 0:
            return points
        moved, done = points * 0, np.zeros(len(points))
        matrix, offset = np.eye(3), np.zeros(3)
        for i, pivot in enumerate(self.joints[digit]):
            step = turn("z", -bend[i]) @ (turn("y", TWIST[i]) if digit == 4 else np.eye(3))
            offset = matrix @ (pivot - step @ pivot) + offset
            matrix = matrix @ step
            weight = weights[:, 1 + digit * 3 + i]
            moved += weight[:, None] * (points @ matrix.T + offset)
            done += weight
        return moved + (1 - done)[:, None] * points

    def distance(self, digit, bend, centre):
        """From a plain rod, square to the hand, to the points of one finger or of the palm."""
        moved = self.moved(digit, bend)
        return np.hypot(moved[:, 0] - centre[0], moved[:, 1] - centre[1]) - ROD

    def around(self, axis, centre, bends, rough=0):
        """How near the fingers and the palm come to the real stick, how many degrees around
        it each fingertip reaches, and how far the hand slides along it."""
        places, reach = [], []
        for digit in (0, 1, 2, 3, 4, -1):
            points = self.moved(digit, None if digit < 0 else bends[digit], rough) - [*centre, 0]
            along = points @ axis
            across = points - along[:, None] * axis
            places.append((np.linalg.norm(across, axis=1), along))
            if 0 <= digit < 4 and self.ends[rough][digit].any():
                tip = across[self.ends[rough][digit]]
                reach.append(((np.degrees(np.arctan2(tip[:, 0], tip[:, 1])) + 60) % 360 - 60).max())
            elif 0 <= digit < 4:
                reach.append(0)
        out, along = places[0]
        near = out < STICK[:, 1].max() + .002
        slide = float(np.clip(RING - .0006 - along[near].max(), LOW, HIGH)) if near.any() else 0.
        return [(out - np.interp(along + slide, STICK[:, 0], STICK[:, 1], left=-1)).min() for out, along in places], np.array(reach), slide


def search(cost, start, spread, limits, rounds, seed):
    random, best, value = np.random.default_rng(seed), np.array(start, float), cost(np.array(start, float))
    for step in range(rounds):
        trial = np.clip(best + random.normal(size=len(best)) * spread * .02 ** (step / rounds), *limits)
        found = cost(trial)
        if found < value:
            best, value = trial, found
    return best, value


def close(hand):
    """A firm grip around the plain rod."""
    mm = 1000

    def contact(digit, bend, centre, tip=True):
        gap = hand.distance(digit, bend, centre) * mm
        if not gap.size:
            return 0
        cost = 4 * max(.3 - gap.min(), 0) ** 2 + .15 * max(gap.min() - 1, 0) ** 2
        if tip and digit < 4:  # Close the last joint as well, instead of resting on the first.
            end = hand.weights[hand.digit == digit][:, 3 + digit * 3] > .6
            cost += .15 * max(gap[end].min() - 1, 0) ** 2 if end.any() else 0
        natural = THUMB if digit == 4 else FINGER
        return cost + 8 * ((bend - natural) ** 2).sum()

    def together(v):
        centre = v[:2] / mm
        palm = hand.distance(-1, None, centre).min() * mm
        return (4 * max(.3 - palm, 0) ** 2 + .3 * max(palm - 1, 0) ** 2
                + sum(contact(digit, v[2:5], centre) for digit in range(4)) + contact(4, v[5:], centre))

    # First one bend for all fingers and the place of the stick, then each finger.
    v = search(together, [60, -22, *FINGER, *THUMB], np.array([8, 5, .35, .3, .35, .25, .2, .2]),
               ([30, -45, .2, .2, .2, -.6, -.6, -.6], [80, -5, 1.6, 1.6, 1.6, 1.1, 1, 1]), 500, 1)[0]
    centre = v[:2] / mm
    bends = [search(lambda bend: contact(digit, bend, centre), v[2:5], np.array([.3, .3, .3]), (.2, 1.6), 200, 2)[0] for digit in range(4)] + [v[5:]]
    return centre, np.array(bends)


def fit(hand):
    mm = 1000
    centre, bends = close(hand)
    first, wanted = centre * mm, hand.around(np.array([0, 0, 1]), centre, bends)[1]

    def cost(v, rough=0):
        now = v[2:].reshape(5, 3)
        gaps, reach, _ = hand.around(hand.axis, v[:2] / mm, now, rough)
        total = .004 * (np.maximum(wanted + 5 - reach, 0) ** 2).sum() + .02 * ((v[:2] - first) ** 2).sum()
        for part, gap in enumerate(gaps):
            total += 3 * max(-.4 - gap * mm, 0) ** 2 + (1.5 if part == 5 else .3) * max(gap * mm - .8, 0) ** 2
        return total + 3 * ((now - bends) ** 2).sum() + 6 * ((now[1:4] - now[:3]) ** 2).sum()  # No finger stands off from the next.

    limits = [30, -50, *[.2] * 12, *[-.6] * 3], [80, -5, *[1.7] * 12, 1.1, 1, 1]
    start = np.clip([*first, *bends.ravel()], *limits)
    v = min((search(lambda v: cost(v, 1), start, np.array([5, 5, *[.3] * 12, *[.2] * 3]), limits, 700, seed) for seed in (1, 2, 3)), key=lambda found: found[1])[0]
    v = search(cost, v, np.array([1.5, 1.5, *[.1] * 15]), limits, 500, 9)[0]
    centre, bends = v[:2] / mm, v[2:].reshape(5, 3)
    gaps, reach, slide = hand.around(hand.axis, centre, bends)
    return {"at": (np.array([*centre, slide]) / hand.scale).round(5).tolist(), "lean": hand.lean.round(4).tolist(),
            "bend": {name: bend.round(3).tolist() for name, bend in zip(DIGITS, bends)}}, max(0, -min(gaps)) * mm, (reach - wanted).min()


def update(*folders):
    """Fits one hand and stores it with every model that has this same hand."""
    hand = Hand(folders[0])
    fitted = set(hand.digit.tolist()) >= {-1, 0, 1, 2, 3, 4} and fit(hand)
    for folder in folders:
        if not fitted:
            print(f"{folder.name}: hands hidden in the sleeves, usual grip", flush=True)
            continue
        grip, depth, reach = fitted
        path = folder / "model.json"
        model = json.loads(path.read_text(encoding="utf-8"))
        model["grip"] = grip
        path.write_text(json.dumps(model, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"{folder.name}: light stick at {grip['at']}, {depth:.1f} mm inside the hand at most, fingers {reach:+.0f} degrees around it", flush=True)


def shape(folder):
    hand = Hand(folder)
    return hashlib.sha1(np.round(np.concatenate([np.ravel(hand.joints), np.ravel(hand.points), np.ravel(hand.weights)]), 4).tobytes()).hexdigest()


if __name__ == "__main__":
    folders = [MODELS / name for name in sys.argv[1:] or sorted(path.parent.name for path in MODELS.glob("*/model.json"))]
    with Pool(max(1, (os.cpu_count() or 2) - 2)) as pool:
        same = {}
        for folder, key in zip(folders, pool.map(shape, folders)):
            same.setdefault(key, []).append(folder)
        pool.starmap(update, same.values(), chunksize=1)
