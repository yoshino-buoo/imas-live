#!/usr/bin/env python3
"""Draw the pictures of imported models for the character page.

    .venv/bin/python -B scripts/fan_figure.py            redraws every model
    .venv/bin/python -B scripts/fan_figure.py haruka     or only some

import-fan-model.py does this for new models: portrait.webp is the face on a
card, figure.webp the whole body with the arms lowered from the T pose.
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

MODELS = Path(__file__).resolve().parents[1] / "assets/local-models"
KEY = np.array([-.42, .5, .76])  # Direction of the light, from the front and above.
ARMS = {"Arm": 66, "ForeArm": 7, "Hand": 4}  # Degrees each joint is lowered.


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

        self.names, self.parts = names, []
        for part in self.about["meshes"]:
            weights = np.zeros((part["count"], len(names)))
            np.add.at(weights, (np.arange(part["count"])[:, None], read(part["joints"], "u1", 4).astype(int)), read(part["weights"], "<f4", 4))
            self.parts.append({
                "points": read(part["position"], "<f4", 3).astype("f8"), "normals": read(part["normal"], "<f4", 3).astype("f8"),
                "uv": read(part["uv"], "<f4", 2).astype("f8"), "faces": read(part["index"], "<u2", 3).astype(int), "weights": weights,
                "map": picture(part["map"]), "shade": picture(part["shade"]), "cutout": part["mode"] == "cutout", "double": part["double"],
                "layer": part["mode"] if part["mode"] in ("eye", "glint") else None})
        # The iris and its light lie on top of everything already drawn there.
        self.parts.sort(key=lambda part: (None, "eye", "glint").index(part["layer"]))

    def posed(self, yaw):
        """Lower the arms and turn the whole figure a little."""
        joints, matrices = self.about["joints"], np.tile(np.eye(4), (len(self.names), 1, 1))
        for side, sign in (("L", -1), ("R", 1)):
            parent = np.eye(4)
            for name in ("Arm", "ForeArm", "Hand"):
                pivot, step = np.array(joints[side + name]), np.eye(4)
                step[:3, :3] = turn("z", sign * ARMS[name])
                step[:3, 3] = pivot - step[:3, :3] @ pivot
                parent = parent @ step
                matrices[self.names.index(side + name)] = parent
            for digit in ("Index", "Middle", "Ring", "Pinky", "Thumb"):
                bend = parent
                for i in (1, 2, 3):
                    pivot, step = np.array(joints[f"{side}{digit}{i}"]), np.eye(4)
                    step[:3, :3] = turn("z", sign * (0 if digit == "Thumb" else 14))
                    step[:3, 3] = pivot - step[:3, :3] @ pivot
                    bend = bend @ step
                    matrices[self.names.index(f"{side}{digit}{i}")] = bend
        view, parts = turn("y", yaw), []
        for part in self.parts:
            blend = np.einsum("vj,jab->vab", part["weights"], matrices)
            points = np.einsum("vab,vb->va", blend, np.c_[part["points"], np.ones(len(part["points"]))])[:, :3]
            normals = np.einsum("vab,vb->va", blend[:, :3, :3], part["normals"])
            normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
            parts.append({**part, "points": points @ view.T, "normals": normals @ view.T})
        return parts


def raster(parts, left, bottom, metres, width, height, scale, outline=0):
    """Paint with a depth buffer. An outline is a dark, slightly larger inside-out copy."""
    colour, depth = np.zeros((height * scale, width * scale, 4), "f4"), np.full((height * scale, width * scale), -np.inf)
    rows, columns = depth.shape
    dots = width * scale / metres
    solid, layers = [part for part in parts if not part["layer"]], [part for part in parts if part["layer"]]
    for part, hull in [(part, False) for part in solid + layers] + [(part, True) for part in parts if outline and not part["cutout"] and not part["layer"]]:
        points = part["points"] + part["normals"] * outline if hull else part["points"]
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
            texel = texture[(r * (texture.shape[0] - 1)).astype(int), (s * (texture.shape[1] - 1)).astype(int)]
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
                rgb = texel[:, :3] * .38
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
    raster(model.posed(0), -.2, neck - .085, .4, 208, 208, 2).save(folder / "portrait.webp", quality=88)
    parts = model.posed(-14)
    top = max(part["points"][:, 1].max() for part in parts)
    # Every figure is as tall as in the scene, where necks share one height.
    height = 1.72 * neck / 1.256
    raster(parts, -height / 4, -.03 * height / 1.72, height / 2, 440, 880, 2, .0014).save(folder / "figure.webp", quality=86)
    print(f"{folder.name}: drawn" + ("" if top < height * .98 else ", top cut off"), flush=True)


if __name__ == "__main__":
    for name in sys.argv[1:] or sorted(path.parent.name for path in MODELS.glob("*/model.json")):
        update(MODELS / name)
