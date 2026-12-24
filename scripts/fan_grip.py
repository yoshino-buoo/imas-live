#!/usr/bin/env python3
"""Fit each imported model's hand around a light stick.

    .venv/bin/python -B scripts/fan_grip.py            refits every imported model
    .venv/bin/python -B scripts/fan_grip.py haruka     or only some

import-fan-model.py does this for new models. Hands differ in palm depth and
finger length, so one fixed grip pushes the stick through some of them. The
result is stored as "grip" in model.json: where the stick crosses the palm,
measured from the wrist, and how far each finger joint bends.
"""

import json
import sys
from pathlib import Path

import numpy as np

MODELS = Path(__file__).resolve().parents[1] / "assets/local-models"
DIGITS = ["Index", "Middle", "Ring", "Pinky", "Thumb"]
STICK = .0188 / 1.335  # Thickest handle in simulator.js, over the avatars' size in the scene.
TWIST = [.40, .72, .72]  # How audience-avatars.js folds the thumb across the palm.
FINGER, THUMB = np.array([.75, 1.15, .9]), np.array([.7, -.12, -.11])


def turn(axis, angle):
    c, s = np.cos(angle), np.sin(angle)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]] if axis == "z" else [[c, 0, s], [0, 1, 0], [-s, 0, c]])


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
        points, weights = [], []
        for part in model["meshes"]:
            p, slots = read(part["position"], "<f4", 3).astype("f8"), read(part["joints"], "u1", 4).astype(int)
            total = np.zeros((len(p), len(names)))
            np.add.at(total, (np.arange(len(p))[:, None], slots), read(part["weights"], "<f4", 4))
            total, p = total[:, columns], (p - wrist) * self.scale
            faces = read(part["index"], "<u2", 3).astype(int)
            # Sleeves and bracelets sit behind the wrist and do not touch the stick.
            faces = faces[(total[faces].sum(2) > .5).all(1) & (p[faces][:, :, 0] > .005).all(1)]
            for i in range(5):  # Points across each triangle, as low-detail hands have large ones.
                for j in range(5 - i):
                    share = np.array([4 - i - j, i, j]) / 4
                    points.append(np.einsum("k,fkx->fx", share, p[faces]))
                    weights.append(np.einsum("k,fkx->fx", share, total[faces]))
        self.points, self.weights = np.concatenate(points), np.concatenate(weights)
        self.weights /= self.weights.sum(1, keepdims=True)
        self.digit = np.array([-1] + [i for i in range(5) for _ in range(3)])[self.weights.argmax(1)]

    def distance(self, digit, bend, centre):
        """From the stick's axis to the points of one finger, or of the palm (-1)."""
        chosen = self.digit == digit
        points, weights = self.points[chosen], self.weights[chosen]
        moved, done = points * 0, np.zeros(len(points))
        if digit >= 0:
            matrix, offset = np.eye(3), np.zeros(3)
            for i, pivot in enumerate(self.joints[digit]):
                step = turn("z", -bend[i]) @ (turn("y", TWIST[i]) if digit == 4 else np.eye(3))
                offset = matrix @ (pivot - step @ pivot) + offset
                matrix = matrix @ step
                weight = weights[:, 1 + digit * 3 + i]
                moved += weight[:, None] * (points @ matrix.T + offset)
                done += weight
        moved += (1 - done)[:, None] * points
        return np.hypot(moved[:, 0] - centre[0], moved[:, 1] - centre[1]) - STICK


def search(cost, start, spread, limits, rounds, seed):
    random, best, value = np.random.default_rng(seed), np.array(start, float), cost(np.array(start, float))
    for step in range(rounds):
        trial = np.clip(best + random.normal(size=len(best)) * spread * .02 ** (step / rounds), *limits)
        found = cost(trial)
        if found < value:
            best, value = trial, found
    return best


def fit(folder):
    hand = Hand(folder)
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
               ([30, -45, .2, .2, .2, -.6, -.6, -.6], [80, -5, 1.6, 1.6, 1.6, 1.1, 1, 1]), 500, 1)
    centre = v[:2] / mm
    bends = [search(lambda bend: contact(digit, bend, centre), v[2:5], np.array([.3, .3, .3]), (.2, 1.6), 200, 2) for digit in range(4)] + [v[5:]]
    depth = -min(hand.distance(digit, bend, centre).min() for digit, bend in enumerate([*bends, None]) if digit < 5) * mm
    return {"at": (centre / hand.scale).round(5).tolist(),
            "bend": {name: bend.round(3).tolist() for name, bend in zip(DIGITS, bends)}}, max(depth, 0)


def update(folder):
    path = folder / "model.json"
    model = json.loads(path.read_text(encoding="utf-8"))
    present = set(Hand(folder).digit.tolist())
    if not present >= {-1, 0, 1, 2, 3, 4}:
        print(f"{folder.name}: hands hidden in the sleeves, usual grip", flush=True)
        return
    grip, depth = fit(folder)
    model["grip"] = grip
    path.write_text(json.dumps(model, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{folder.name}: light stick at {grip['at']}, {depth:.1f} mm inside a finger at most", flush=True)


if __name__ == "__main__":
    for name in sys.argv[1:] or sorted(path.parent.name for path in MODELS.glob("*/model.json")):
        update(MODELS / name)
