#!/usr/bin/env python3
"""Turn an exported humanoid model into an audience avatar for this machine.

Input is a folder of exported parts. Each part holds model.json (transforms,
renderers, materials), one .npz per mesh and PNG textures. Bones follow Unity's
humanoid names (Hips, Spine2, LeftArm, LeftHandIndex1 ...) in a T pose.

    .venv/bin/python -B scripts/import-fan-model.py SOURCE kotone \\
        --name 藤田ことね --name-zh 藤田琴音 --color '#fad356'

SOURCE holds one *_body, one *_hair and one *_face folder. Each run also draws
a portrait and refreshes index.json, which fills the character menu. Needs
numpy and Pillow. Output goes to assets/local-models/, which Git ignores: only
publish models you may share.
"""

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
MIRROR = np.array([-1.0, 1.0, 1.0])  # Unity is left-handed, WebGL is right-handed.


def joint_names():
    names = {"Hips": "Hips", "Spine2": "Spine2", "Head": "Head"}
    for side, s in (("Left", "L"), ("Right", "R")):
        for bone in ("Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot"):
            names[side + bone] = s + bone
        for digit in ("Index", "Middle", "Ring", "Pinky", "Thumb"):
            for i in (1, 2, 3):
                names[f"{side}Hand{digit}{i}"] = f"{s}{digit}{i}"
    return names


# Helpers and cloth chains follow the joint that carries them. The avatar
# solver has one rigid torso, so the lower spine, neck and shoulders share it.
JOINTS = joint_names()
TORSO = {"Spine", "Spine1", "Neck", "LeftShoulder", "RightShoulder"}


def rotation(q):
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def surface(material):
    """Avatars are mostly seen from behind. Keep solid and cut-out surfaces only."""
    if "_ALPHATEST_ON" in material["keywords"]:
        return "cutout"
    # Blended eyes work as cut-outs. Additive eye glints are left out.
    return {10: "cutout", 1: None}.get(int(material["floats"].get("_DstBlend", 0)), "opaque")


class Rig:
    def __init__(self, parts):
        self.nodes, self.world = {}, {}
        for tag, part in parts.items():
            for key, node in part["transforms"].items():
                parent = node["parent"]
                self.nodes[tag + key] = {**node, "parent": tag + str(parent) if parent else None}
        self.by_name = {}
        for key, node in self.nodes.items():
            self.by_name.setdefault(node["name"], key)
        for child in ("Head_Hair", "Head_Face"):
            if child in self.by_name:
                self.nodes[self.by_name[child]]["parent"] = self.by_name["Head"]
        missing = [name for name in [*JOINTS, "Neck"] if name not in self.by_name]
        if missing:
            raise SystemExit("Missing humanoid bones: " + ", ".join(missing))

    def matrix(self, key):
        if key not in self.world:
            node, local = self.nodes[key], np.eye(4)
            local[:3, :3] = rotation(node["r"]) * np.array(node["s"])[None, :]
            local[:3, 3] = node["t"]
            self.world[key] = local if node["parent"] is None else self.matrix(node["parent"]) @ local
        return self.world[key]

    def joint(self, key):
        while key:
            name = self.nodes[key]["name"]
            if name in JOINTS:
                return JOINTS[name]
            if name in TORSO:
                return "Spine2"
            key = self.nodes[key]["parent"]
        return "Hips"

    def position(self, name):
        return (self.matrix(self.by_name[name])[:3, 3] * MIRROR).round(5).tolist()


def merge(joints, weights, count, blend=None):
    """Add up influences that now share a joint, then keep the strongest four."""
    total = np.zeros((len(joints), count))
    np.add.at(total, (np.arange(len(joints))[:, None], joints), weights)
    if blend:
        # Share two neighbouring joints by height alone. A jacket hangs from the
        # spine and the shirt under it from the hips, and would slide through
        # each other. Long hair would swing out stiffly with every nod.
        lower, upper, height, low, high = blend
        t = np.clip((height - low) / (high - low), 0, 1)
        t = t * t * (3 - 2 * t)
        both = total[:, lower] + total[:, upper]
        total[:, lower], total[:, upper] = both * (1 - t), both * t
    top = np.argsort(-total, axis=1)[:, :4]
    kept = np.take_along_axis(total, top, axis=1)
    lost = 1 - kept.sum(1) / np.maximum(total.sum(1), 1e-9)
    kept /= np.maximum(kept.sum(1, keepdims=True), 1e-9)
    return np.where(kept > 0, top, 0), kept, lost.max()


def portrait(layers, bottom, path, size=160, scale=3, span=.40):
    """Draw head and shoulders from the front with a small z-buffer."""
    side = size * scale
    colour, depth = np.zeros((side, side, 4)), np.full((side, side), -np.inf)
    for points, normals, uv, faces, image, cutout in layers:
        texture = np.asarray(image.convert("RGBA")) / 255.0
        h, w = texture.shape[:2]
        x = (points[:, 0] / span + .5) * side
        y = (1 - (points[:, 1] - bottom) / span) * side
        light = .86 + .14 * np.clip(normals @ np.array([-.3, .5, .81]), 0, 1)
        a, b, c = faces.T
        area = (x[b] - x[a]) * (y[c] - y[a]) - (x[c] - x[a]) * (y[b] - y[a])
        inside = (np.maximum.reduce([y[a], y[b], y[c]]) > 0) & (np.minimum.reduce([y[a], y[b], y[c]]) < side)
        for (i, j, k), twice in zip(faces[(area < 0) & inside], area[(area < 0) & inside]):
            tx, ty = x[[i, j, k]], y[[i, j, k]]
            x0, x1 = max(int(tx.min()), 0), min(int(tx.max()) + 2, side)
            y0, y1 = max(int(ty.min()), 0), min(int(ty.max()) + 2, side)
            if x0 >= x1 or y0 >= y1:
                continue
            gx, gy = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
            v = ((gx - tx[0]) * (ty[2] - ty[0]) - (tx[2] - tx[0]) * (gy - ty[0])) / twice
            t = ((tx[1] - tx[0]) * (gy - ty[0]) - (gx - tx[0]) * (ty[1] - ty[0])) / twice
            u = 1 - v - t
            z = u * points[i, 2] + v * points[j, 2] + t * points[k, 2]
            hit = (u >= -1e-6) & (v >= -1e-6) & (t >= -1e-6) & (z > depth[y0:y1, x0:x1])
            if not hit.any():
                continue
            s = (u * uv[i, 0] + v * uv[j, 0] + t * uv[k, 0])[hit] % 1
            r = (u * uv[i, 1] + v * uv[j, 1] + t * uv[k, 1])[hit] % 1
            texel = texture[((1 - r) * (h - 1)).astype(int), (s * (w - 1)).astype(int)].copy()
            rows, columns = np.nonzero(hit)
            if cutout:
                keep = texel[:, 3] > .5
                rows, columns, texel = rows[keep], columns[keep], texel[keep]
            texel[:, :3] *= (light[i] + light[j] + light[k]) / 3
            texel[:, 3] = 1
            colour[y0 + rows, x0 + columns] = texel
            depth[y0 + rows, x0 + columns] = z[rows, columns]
    image = Image.fromarray((colour * 255).clip(0, 255).astype("u1"), "RGBA")
    image.resize((size, size), Image.LANCZOS).save(path, quality=88)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("source", type=Path)
    parser.add_argument("id", help="lowercase id used in ?avatar=")
    for part in ("body", "hair", "face"):
        parser.add_argument("--" + part, help=f"folder name, when SOURCE has several *_{part}")
    parser.add_argument("--name", required=True, help="Japanese name")
    parser.add_argument("--name-zh", help="Chinese name, if written differently")
    parser.add_argument("--color", help="image colour as #rrggbb, if there is one")
    parser.add_argument("--order", type=int, default=100, help="position in the character menu")
    parser.add_argument("--blink", default="b_eye.eye_001", help="blend shape that closes both eyes")
    parser.add_argument("--cheer", default="b_mouth.mouth_001", help="blend shape that opens the mouth")
    parser.add_argument("--texture-size", type=int, default=1024)
    args = parser.parse_args()
    if not args.id.isascii() or not args.id.isalnum() or args.id != args.id.lower():
        parser.error("id must be lowercase letters and digits")

    def folder(part):
        if getattr(args, part):
            return args.source / getattr(args, part)
        found = sorted(args.source.glob(f"*_{part}/model.json"))
        if len(found) != 1:
            parser.error(f"found {len(found)} *_{part} folders in {args.source}; choose one with --{part}")
        return found[0].parent

    folders = {"b": folder("body"), "h": folder("hair"), "f": folder("face")}
    parts = {tag: json.loads((folder / "model.json").read_text(encoding="utf-8")) for tag, folder in folders.items()}
    rig = Rig(parts)
    joints = list(JOINTS.values())
    index = {name: i for i, name in enumerate(joints)}
    out = ROOT / "assets/local-models" / args.id
    out.mkdir(parents=True, exist_ok=True)
    for old in out.iterdir():
        if old.suffix in (".webp", ".json", ".bin"):
            old.unlink()
    blob, meshes, saved, layers = bytearray(), [], set(), []

    def store(array):
        while len(blob) % 4:
            blob.append(0)
        offset = len(blob)
        blob.extend(array.tobytes())
        return [offset, array.size]

    def texture(tag, name, mode):
        # Opaque materials may keep a mask in alpha. Resize colour on its own,
        # or Pillow premultiplies it and blackens everything under that mask.
        file = f"{name}.webp" if mode == "cutout" else f"{name}.rgb.webp"
        if file not in saved:
            image = Image.open(folders[tag] / f"{name}.png").convert("RGBA")
            limit = args.texture_size if name.endswith(("_bdy_col", "_bdy_sdw", "_hir_col_alp", "_hir_sdw")) else args.texture_size // 2
            size = tuple(min(side, limit) for side in image.size)
            colour, alpha = image.convert("RGB"), image.getchannel("A")
            if size != image.size:
                colour, alpha = colour.resize(size, Image.LANCZOS), alpha.resize(size, Image.LANCZOS)
            if mode == "cutout":
                colour.putalpha(alpha)
            colour.save(out / file, quality=92, method=5, exact=True)
            saved.add(file)
        return file

    for tag, part in parts.items():
        for renderer in part["renderers"]:
            data = np.load(folders[tag] / f"{renderer['mesh']}.npz")
            face = part["face"] if tag == "f" else None
            if face:
                packed = np.load(folders[tag] / "face_bwi.npy").reshape(-1, 4)
                weights, slots = (packed >> 16) / 65535.0, (packed & 0xFFFF).astype(int)
                bones, binds = face["bones"], np.array(face["bindposes"])
            elif renderer["bones"]:
                weights, slots = data["bw"].astype("f8"), data["bi"]
                bones, binds = renderer["bones"], data["bindpose"].transpose(0, 2, 1)
            else:  # A rigid accessory follows its own node.
                weights, slots = np.ones((len(data["pos"]), 1)), np.zeros((len(data["pos"]), 1), int)
                bones, binds = [renderer["node"]], np.eye(4)[None]
            # Bake the prefab's T pose, so every part shares one bind space.
            skin = np.stack([rig.matrix(tag + str(bone)) @ binds[i] for i, bone in enumerate(bones)])
            blend = np.einsum("vk,vkij->vij", weights, skin[slots])
            points = np.einsum("vij,vj->vi", blend, np.c_[data["pos"], np.ones(len(data["pos"]))])[:, :3] * MIRROR
            normals = np.einsum("vij,vj->vi", blend[:, :3, :3], data["nrm"]) * MIRROR
            normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
            remap = np.array([index[rig.joint(tag + str(bone))] for bone in bones])
            thigh, neck = rig.position("LeftUpLeg")[1], rig.position("Neck")[1]
            shared = {
                "b": (index["Hips"], index["Spine2"], points[:, 1], thigh, thigh + (rig.position("Spine2")[1] - thigh) * .85),
                "h": (index["Spine2"], index["Head"], points[:, 1], neck - .16, neck + .02),
            }.get(tag)
            joint, weight, lost = merge(remap[slots], weights, len(joints), shared)
            shapes = {}
            if face:
                deltas = np.load(folders[tag] / "face_blendshapes.npz")
                for key, wanted in (("blink", args.blink), ("cheer", args.cheer)):
                    i = face["names"].index(wanted)
                    move = np.zeros((len(points), 3))
                    move[deltas[f"i{i}"]] = deltas[f"position{i}"]
                    shapes[key] = np.einsum("vij,vj->vi", blend[:, :3, :3], move) * MIRROR
            # Submeshes that use one material become one draw.
            groups = {}
            for (first, count, base), material in zip(renderer["submeshes"], renderer["materials"], strict=True):
                groups.setdefault(material, []).append(data["idx"][first:first + count].astype("i8").reshape(-1, 3)[:, ::-1] + base)
            for material, faces in groups.items():
                info = part["materials"][material]
                mode = surface(info)
                if mode is None:
                    continue
                used, flat = np.unique(np.concatenate(faces), return_inverse=True)
                uv = data["uv0"][used][:, :2]
                base = info["tex"]["_BaseMap"]["tex"]
                shade = info["tex"].get("_ShadeMap", {}).get("tex", base)
                entry = {
                    "mode": mode, "double": info["floats"].get("_Cull") == 0,
                    "name": {"b": "body", "h": "hair", "f": "face"}[tag] + "_" + info["name"],
                    "map": texture(tag, base, mode), "shade": texture(tag, shade, "opaque"), "count": len(used),
                    "position": store(points[used].astype("<f4")), "normal": store(normals[used].astype("<f4")),
                    "uv": store(uv.astype("<f4")), "joints": store(joint[used].astype("u1")),
                    "weights": store(weight[used].astype("<f4")), "index": store(flat.ravel().astype("<u2")),
                }
                if len(used) > 65535:
                    raise SystemExit("Mesh too large for 16-bit indices")
                for key, move in shapes.items():
                    if np.abs(move[used]).max() > 1e-6:
                        entry[key] = store(move[used].astype("<f4"))
                meshes.append(entry)
                layers.append((points[used], normals[used], uv, flat.reshape(-1, 3), Image.open(out / entry["map"]), mode == "cutout"))
                print(f"{entry['name']}: {len(used)} vertices, {len(flat.ravel()) // 3} triangles, "
                      f"{mode}, dropped weight {lost:.1%}")

    (out / "geometry.bin").write_bytes(blob)
    portrait(layers, rig.position("Neck")[1] - .075, out / "portrait.webp")
    about = {"id": args.id, "name": args.name, "zh": args.name_zh or args.name, "color": args.color, "order": args.order}
    (out / "model.json").write_text(json.dumps({
        **about, "neck": rig.position("Neck"),
        "joints": {name: rig.position(source) for source, name in JOINTS.items()}, "meshes": meshes,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    models = [json.loads(path.read_text(encoding="utf-8")) for path in out.parent.glob("*/model.json")]
    models.sort(key=lambda model: (model.get("order", 100), model["id"]))
    (out.parent / "index.json").write_text(json.dumps(
        [{key: model.get(key) for key in about if key != "order"} for model in models], ensure_ascii=False, indent=1), encoding="utf-8")
    size = sum(path.stat().st_size for path in out.iterdir())
    print(f"Wrote {out.relative_to(ROOT)}: {len(joints)} joints, {size / 1e6:.1f} MB. Open the page with ?avatar={args.id}")


if __name__ == "__main__":
    main()
