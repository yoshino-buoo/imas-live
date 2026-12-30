#!/usr/bin/env python3
"""Draw the pictures of imported models for the character page.

    .venv/bin/python -B scripts/fan_figure.py            redraws every model
    .venv/bin/python -B scripts/fan_figure.py haruka     or only some

import-fan-model.py does this for new models: portrait.webp is the face on a
card, figure.webp the whole body with the arms lowered from the T pose.
"""

import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image

MODELS = Path(__file__).resolve().parents[1] / "assets/local-models"
KEY = np.array([-.42, .5, .76])  # Direction of the light, from the front and above.
ARMS = {"Arm": 66, "ForeArm": 7, "Hand": 4}  # Degrees each joint is lowered.
# These, and models that say which game's shading they are made for, are drawn the way the page and their own game do: lit from beside the
# viewer, the shade colour only near the edge, and a thin brown line around it.
FLAT = {"765", "million", "961"}
VIEWER, LINE = np.array([.268, .358, .894]), np.array([.25, .16, .11])
BEFORE = np.array([.08, .2, .977])  # For faces: from the side, the nose throws a smudge.
HIGHEST = 34  # A wide skirt keeps the arm up, but no further than this.


def turn(axis, degrees):
    a = np.radians(degrees)
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]] if axis == "z" else [[c, 0, s], [0, 1, 0], [-s, 0, c]])


class Model:
    def __init__(self, folder):
        self.about = json.loads((folder / "model.json").read_text(encoding="utf-8"))
        blob, names = (folder / "geometry.bin").read_bytes(), list(self.about["joints"])
        read = lambda entry, kind, size: np.frombuffer(blob, kind, entry[1], entry[0]).reshape(-1, size)
        pictures = {}

        def picture(name):
            if name not in pictures:
                pictures[name] = np.asarray(Image.open(folder / name).convert("RGBA")) / 255.0
            return pictures[name]

        def drawn(part):
            """What the two newer games add, as import-fan-model.py stores it."""
            more = {"style": part.get("style"), "line": np.array(part.get("line", LINE))}
            if part.get("ink"):
                ink = read(part["ink"], "u1", 4).astype("f8")
                more["ink"] = np.c_[ink[:, :3] / 255, ink[:, 3] // 16 / 15, ink[:, 3] % 16 / 15]
            if part.get("edge") and part.get("style"):
                more["width"] = np.linalg.norm(read(part["edge"], "i1", 4)[:, :3] / 127, axis=1)
            if part.get("sheen"):
                more["sheen"] = picture(part["sheen"])[..., :3]
            if part.get("halo"):
                more["halo"] = {**part["halo"], "map": picture(part["halo"]["picture"]), "at": np.array(part["halo"]["at"])}
                more["strand"] = read(part["strand"], "<f4", 2).astype("f8")
            return {**more, "skin": np.array(part.get("skin", (1, 1, 1))), "plain": np.array(part["plain"]) if part.get("plain") else None}

        self.names, self.parts = names, []
        for part in self.about["meshes"]:
            weights = np.zeros((part["count"], len(names)))
            np.add.at(weights, (np.arange(part["count"])[:, None], read(part["joints"], "u1", 4).astype(int)), read(part["weights"], "<f4", 4))
            self.parts.append({
                "points": read(part["position"], "<f4", 3).astype("f8"), "normals": read(part["normal"], "<f4", 3).astype("f8"),
                "uv": read(part["uv"], "<f4", 2).astype("f8"), "faces": read(part["index"], "<u2", 3).astype(int), "weights": weights,
                "map": picture(part["map"]), "shade": picture(part["shade"]), "cutout": part["mode"] == "cutout", "double": part["double"], "face": part["name"].startswith("face"),
                "hair": part["name"].startswith("hair"), "solid": part["mode"] == "opaque", **drawn(part),
                "layer": part["mode"] if part["mode"] in ("eye", "glint") else None})
        # The iris and its light lie on top of everything already drawn there.
        self.parts.sort(key=lambda part: (None, "eye", "glint").index(part["layer"]))

    def arms(self, lowered):
        """What lowering both arms does to each joint."""
        joints, matrices = self.about["joints"], np.tile(np.eye(4), (len(self.names), 1, 1))

        def hinge(name, degrees):
            pivot, step = np.array(joints[name]), np.eye(4)
            step[:3, :3] = turn("z", degrees)
            step[:3, 3] = pivot - step[:3, :3] @ pivot
            return step

        for side, sign in (("L", -1), ("R", 1)):
            parent = np.eye(4)
            for name in ("Arm", "ForeArm", "Hand"):
                parent = parent @ hinge(side + name, sign * (lowered if name == "Arm" else ARMS[name]))
                matrices[self.names.index(side + name)] = parent
            for digit in ("Index", "Middle", "Ring", "Pinky", "Thumb"):
                bend = parent
                for i in (1, 2, 3):
                    bend = bend @ hinge(f"{side}{digit}{i}", sign * (0 if digit == "Thumb" else 14))
                    matrices[self.names.index(f"{side}{digit}{i}")] = bend
        return matrices

    def carrier(self, name):
        """The joint of the body that a piece of cloth hangs by in the end."""
        above = {spring["joint"]: spring["parent"] for spring in self.about.get("cloth", {}).get("springs", ())}
        while name in above:
            name = above[name]
        return name

    def hang(self, matrices):
        """Let loose cloth and hair come to rest, as swing() in audience-avatars.js does."""
        about, joints = self.about["cloth"], self.about["joints"]
        place = lambda joint, point: matrices[self.names.index(joint)][:3] @ [*point, 1]
        bodies = [(place(body["joint"], body["from"]), place(body["joint"], body["to"]), body["radius"]) for body in about["bodies"]]
        for spring in about["springs"]:
            above, root = matrices[self.names.index(spring["parent"])], np.array(joints[spring["joint"]])
            pivot, arm = place(spring["parent"], root), np.array(spring["tip"]) - root
            length, still = np.linalg.norm(arm), above[:3, :3] @ (arm / np.linalg.norm(arm))
            way = still * spring["stiffness"] - [0, spring["gravity"], 0]
            if not way.any():
                way = still
            tip = pivot + way / np.linalg.norm(way) * length
            for _ in range(4):
                for i in spring["hits"]:
                    start, end, radius = bodies[i]
                    line = end - start
                    near = start + line * np.clip((tip - start) @ line / max(line @ line, 1e-9), 0, 1)
                    far = np.linalg.norm(tip - near)
                    if far < radius + spring["radius"]:
                        tip = near + (tip - near) / max(far, 1e-6) * (radius + spring["radius"])
                tip = pivot + (tip - pivot) / np.linalg.norm(tip - pivot) * length
            way = (tip - pivot) / length
            x, y, z = np.cross(still, way)
            cross, step = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]]), np.eye(4)
            step[:3, :3] = (np.eye(3) + cross + cross @ cross / max(1 + still @ way, 1e-3)) @ above[:3, :3]
            step[:3, 3] = pivot - step[:3, :3] @ root
            matrices[self.names.index(spring["joint"])] = step

    def lowered(self):
        """How far the arms come down before a hand is in the skirt."""
        arm = [bool(re.match("[LR](Arm|ForeArm|Hand|Index|Middle|Ring|Pinky|Thumb)", self.carrier(name))) for name in self.names]
        hand = [on and "Arm" not in name and "Cloth" not in name for on, name in zip(arm, self.names)]
        points, weights = (np.concatenate([part[key] for part in self.parts if not part["layer"]]) for key in ("points", "weights"))
        waist = self.about["joints"]["Hips"][1] + .12
        cloth = points[(weights[:, arm].sum(1) < .05) & (points[:, 1] < waist)]
        held = weights[:, hand].sum(1) > .5
        points, weights = points[held], weights[held]
        # How far the clothes reach to each side, by height and depth in small cells.
        cells, size = {}, .03
        for x, y, z in cloth:
            key = x > 0, int(y // size), int(z // size)
            cells[key] = max(cells.get(key, 0), abs(x))
        for degrees in range(ARMS["Arm"], HIGHEST, -2):
            placed = np.einsum("vj,jab,vb->va", weights, self.arms(degrees), np.c_[points, np.ones(len(points))])
            if all(abs(x) > cells.get((x > 0, int(y // size) + i, int(z // size) + j), 0) for x, y, z, _ in placed for i in (-1, 0, 1) for j in (-1, 0, 1)):
                return degrees
        return HIGHEST

    def posed(self, yaw):
        """Lower the arms and turn the whole figure a little."""
        self.low = getattr(self, "low", None) or self.lowered()
        matrices = self.arms(self.low)
        if "cloth" in self.about:
            self.hang(matrices)
        view, parts = turn("y", yaw), []
        for part in self.parts:
            blend = np.einsum("vj,jab->vab", part["weights"], matrices)
            points = np.einsum("vab,vb->va", blend, np.c_[part["points"], np.ones(len(part["points"]))])[:, :3]
            normals = np.einsum("vab,vb->va", blend[:, :3, :3], part["normals"])
            normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
            parts.append({**part, "points": points @ view.T, "normals": normals @ view.T})
            if part.get("halo"):
                parts[-1]["halo"] = {**part["halo"], "at": view @ part["halo"]["at"]}
        return parts


def sample(picture, s, r):
    """Read a picture between its dots, so nothing painted has steps."""
    rows, columns = picture.shape[:2]
    x, y = s * columns - .5, r * rows - .5
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    x, y = (x - i)[:, None], (y - j)[:, None]
    at = lambda down, across: picture[np.clip(j + down, 0, rows - 1), np.clip(i + across, 0, columns - 1)]
    return (at(0, 0) * (1 - x) + at(0, 1) * x) * (1 - y) + (at(1, 0) * (1 - x) + at(1, 1) * x) * y


def step(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def campus(part, n, base, under, between):
    """Gakuen's shading, as AUDIENCE_CAMPUS in audience-avatars.js."""
    early = np.clip(base[:, 3:] * 2 - 1, 0, 1) if part["solid"] else np.full((len(base), 1), .5)
    what = np.clip(under[:, 3:] * 2 - 1, 0, 1) if part["solid"] else np.full((len(base), 1), .3)
    paint, dark = base[:, :3] ** 2, under[:, :3] ** 2
    lit = (n @ [-.235, .42, .876])[:, None] * .5 - .17 + early
    shade = 1 - .88 * step(.44, .5, lit) - .12 * step(.5, .7, lit)
    half = np.maximum(n @ [-.121, .217, .969], 0)[:, None]
    dim = np.array([.76, .74, .82])
    skin, gloss = 1 - step(.05, .18, what), np.maximum(what - .25, 0)
    if part["hair"]:
        if part["plain"] is not None:
            weak = what * (1 - step(.6, .72, half))
            paint = paint * (1 - weak) + part["plain"] ** 2 * weak
        skin = gloss = np.zeros_like(what)
    if "sheen" in part and "ink" in part:
        across = np.clip(n[:, 2:] + early * 2 - 1, .01, .99)[:, 0]
        paint = paint + sample(part["sheen"], across, 1 - between(part["ink"][:, 4])) ** 2
    colour = paint * (1 - shade) + dark * dim * shade
    warm = 1 - np.array([0, .05, .14]) * (1 - step(.5, .56, lit))
    colour = colour * (1 - skin) + paint * (warm * (1 - shade) + part["skin"] ** 2 * dim * shade) * skin
    metal = step(.55, .7, gloss)
    spot = half ** 32
    colour = colour + ((.5 * (1 - metal) + paint * 2 * metal) * spot * gloss + (.05 * (1 - metal) + paint * metal) * gloss * step(-.2, .8, n[:, 1:2]) * .5) * (1 - shade * .6)
    colour = np.sqrt(np.maximum(colour, 0))
    grey = (colour @ [.299, .587, .114])[:, None]
    return np.maximum(grey + (colour - grey) * 1.1, 0) * [.95, .945, .95]


def prism(part, n, base, under, between, points):
    """Song for Prism's, as AUDIENCE_PRISM there: flat tones, light on the hair and along the edge."""
    facing = (n @ VIEWER)[:, None]
    lit = step(-.12, .02, facing) if part["hair"] else step(.26, .34, facing) if part["face"] else step(.33, .4, facing)
    glowing = np.zeros((len(base), 1))
    if part["solid"]:
        lit, glowing = lit * step(.35, .6, base[:, 3:] * 2 - 1), np.clip(under[:, 3:] * 2 - 1, 0, 1)
    colour = under[:, :3] * (1 - lit) + base[:, :3] * lit
    if "halo" in part:
        halo, eye = part["halo"], np.array([0, 0, 1.0])
        here = np.stack([between(points[:, i]) for i in range(3)], 1) - halo["at"]
        across = here * [1, 1, 0]
        hit = across + np.sqrt(np.maximum(halo["radius"] ** 2 - (across ** 2).sum(1), 0))[:, None] * eye
        up = np.array([0, 1 - halo["tilt"], halo["tilt"]])
        up /= np.linalg.norm(up)
        at = np.stack([hit[:, 0], hit @ up, hit @ np.cross([1, 0, 0], up)], 1)
        grain = np.stack([between(part["strand"][:, i]) for i in range(2)], 1)
        at[:, [0, 2]] *= .9 + .2 * sample(halo["map"], grain[:, 0] % 1, 1 - grain[:, 1] % 1)[:, 1:2]
        at /= np.linalg.norm(at, axis=1, keepdims=True)
        place = at[:, [0, 2]] / (1 + np.maximum(at[:, 1:2], -.3)) * .5 + .5
        colour = colour + sample(halo["map"], np.clip(place[:, 0], 0, 1), np.clip(place[:, 1], 0, 1))[:, :1] * halo["bright"] * (grain[:, 1:] > .5) * (at[:, 1:2] > -.3)
    edge = 1 - np.abs(n[:, 2:])
    return colour * .985 + np.array([.8, .82, 1]) * step(.5, .86, edge) * step(-.25, .6, (n @ [-.55, .55, .1])[:, None]) * glowing * .5


def raster(parts, left, bottom, metres, width, height, scale, outline=0, flat=False):
    """Paint with a depth buffer. An outline is a dark, slightly larger inside-out copy."""
    colour, depth = np.zeros((height * scale, width * scale, 4), "f4"), np.full((height * scale, width * scale), -np.inf)
    rows, columns = depth.shape
    dots = width * scale / metres
    solid, layers = [part for part in parts if not part["layer"]], [part for part in parts if part["layer"]]
    for part, hull in [(part, False) for part in solid + layers] + [(part, True) for part in parts if outline and not part["cutout"] and not part["layer"]]:
        aside = part["normals"] * [1, 1, 0] if flat else part["normals"]
        if flat:  # As wide where a rounded surface turns away as anywhere else.
            aside = aside / np.maximum(np.linalg.norm(aside, axis=1, keepdims=True), .3)
        if hull and "width" in part:
            aside = aside * part["width"][:, None]
        points = part["points"] + aside * outline - [0, 0, .001 if flat else 0] if hull else part["points"]
        texture, dark, uv, faces = part["map"], part["shade"], part["uv"], part["faces"]
        x, y, z = (points[:, 0] - left) * dots, rows - (points[:, 1] - bottom) * dots, points[:, 2]
        lit = part["normals"] @ KEY
        a, b, c = faces.T
        area = (x[b] - x[a]) * (y[c] - y[a]) - (x[c] - x[a]) * (y[b] - y[a])
        seen = area > 1e-9 if hull else (np.abs(area) > 1e-9 if part["double"] else area < -1e-9)
        inside = (np.maximum.reduce([y[a], y[b], y[c]]) > 0) & (np.minimum.reduce([y[a], y[b], y[c]]) < rows)
        for (i, j, k), twice in zip(faces[seen & inside], area[seen & inside]):
            x0, x1 = max(int(min(x[i], x[j], x[k])), 0), min(int(max(x[i], x[j], x[k])) + 2, columns)
            y0, y1 = max(int(min(y[i], y[j], y[k])), 0), min(int(max(y[i], y[j], y[k])) + 2, rows)
            if x0 >= x1 or y0 >= y1:
                continue
            gx, gy = np.arange(x0, x1) + .5, (np.arange(y0, y1) + .5)[:, None]
            v = ((gx - x[i]) * (y[k] - y[i]) - (x[k] - x[i]) * (gy - y[i])) / twice
            t = ((x[j] - x[i]) * (gy - y[i]) - (gx - x[i]) * (y[j] - y[i])) / twice
            u = 1 - v - t
            deep = u * z[i] + v * z[j] + t * z[k]
            hit = (u >= -1e-6) & (v >= -1e-6) & (t >= -1e-6) & (deep > depth[y0:y1, x0:x1])
            if not hit.any():
                continue
            u, v, t = u[hit], v[hit], t[hit]
            s = (u * uv[i, 0] + v * uv[j, 0] + t * uv[k, 0]) % 1
            r = 1 - (u * uv[i, 1] + v * uv[j, 1] + t * uv[k, 1]) % 1
            texel = sample(texture, s, r) if flat else texture[(r * (texture.shape[0] - 1)).astype(int), (s * (texture.shape[1] - 1)).astype(int)]
            down, across = np.nonzero(hit)
            if part["cutout"]:
                keep = texel[:, 3] > .5
                down, across, texel, s, r, u, v, t = (value[keep] for value in (down, across, texel, s, r, u, v, t))
            if part["layer"]:
                under = colour[y0 + down, x0 + across, :3]
                over = under + texel[:, :3] if part["layer"] == "glint" else under * (1 - texel[:, 3:]) + texel[:, :3] * texel[:, 3:]
                colour[y0 + down, x0 + across, :3] = np.minimum(over, 1)
                continue
            if hull:
                line = np.stack((u, v, t), 1) @ part["ink"][[i, j, k], :3] if flat and "ink" in part else np.tile(part["line"], (len(texel), 1))
                rgb = line if flat else texel[:, :3] * .38
            elif flat:
                n = np.stack((u, v, t), 1) @ part["normals"][[i, j, k]]
                n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
                if part["double"]:
                    n *= np.where(n[:, 2:] < 0, -1, 1)
                between = lambda values: np.stack((u, v, t), 1) @ values[[i, j, k]]
                if part["style"]:
                    low = sample(dark, s, r)
                    rgb = campus(part, n, texel, low, between) if part["style"] == "campus" else prism(part, n, texel, low, between, part["points"])
                    rgb = np.clip(rgb, 0, 1)
                    colour[y0 + down, x0 + across, :3], colour[y0 + down, x0 + across, 3] = rgb, 1
                    depth[y0 + down, x0 + across] = deep[hit][keep] if part["cutout"] else deep[hit]
                    continue
                facing = (n @ (BEFORE if part["face"] else VIEWER))[:, None]
                light, edge = np.clip((facing - .25) * 5, 0, 1), 1 - np.abs(n[:, 2:])
                rgb = sample(dark, s, r)[:, :3] * (1 - light) + texel[:, :3] * light
                rgb = np.minimum(rgb + np.array([.75, .8, 1]) * edge ** 4 * np.clip(facing * 2 - .2, 0, 1) * .3, 1)
            else:
                low = dark[(r * (dark.shape[0] - 1)).astype(int), (s * (dark.shape[1] - 1)).astype(int), :3]
                light = np.clip((u * lit[i] + v * lit[j] + t * lit[k] - .05) / .3, 0, 1)[:, None]
                rgb = low * (1 - light) + texel[:, :3] * light
            colour[y0 + down, x0 + across, :3] = rgb
            colour[y0 + down, x0 + across, 3] = 1
            depth[y0 + down, x0 + across] = deep[hit][keep] if part["cutout"] else deep[hit]
    # Average with the coverage taken into account, so edges carry no dark fringe.
    small = colour.reshape(height, scale, width, scale, 4)
    cover = small[..., 3:].mean((1, 3))
    rgb = (small[..., :3] * small[..., 3:]).mean((1, 3)) / np.maximum(cover, 1e-6)
    return Image.fromarray((np.concatenate([rgb, cover], 2) * 255).round().clip(0, 255).astype("u1"), "RGBA")


def update(folder):
    model = Model(folder)
    neck = model.about["neck"][1]
    flat = model.about.get("group") in FLAT or any(part["style"] for part in model.parts)
    # Where all bodies of a game are stored alike, a portrait shows them as tall as they are, not as stored.
    near = 1 / model.about.get("height", 1)
    if flat:
        raster(model.posed(0), -.2 * near, neck - .085 * near, .4 * near, 320, 320, 3, .0011 * near, True).save(folder / "portrait.webp", quality=90)
    else:
        raster(model.posed(0), -.2 * near, neck - .085 * near, .4 * near, 208, 208, 2).save(folder / "portrait.webp", quality=88)
    parts = model.posed(-14)
    top = max(part["points"][:, 1].max() for part in parts)
    # Every figure is as tall as in the scene, where necks share one height.
    # Small idols with large heads or hats get a little more room.
    height = max(1.72 * neck / 1.256, top / .98)
    # A long train on one side may need the room that is free on the other.
    left, right = min(part["points"][:, 0].min() for part in parts), max(part["points"][:, 0].max() for part in parts)
    aside = max(min(-height / 4 - left, height / 4 - right), 0) - max(min(right - height / 4, left + height / 4), 0)
    raster(parts, -height / 4 - aside, -.03 * height / 1.72, height / 2, 440, 880, 2, .0014, flat).save(folder / "figure.webp", quality=86)
    print(f"{folder.name}: drawn", flush=True)


if __name__ == "__main__":
    for name in sys.argv[1:] or sorted(path.parent.name for path in MODELS.glob("*/model.json")):
        update(MODELS / name)
