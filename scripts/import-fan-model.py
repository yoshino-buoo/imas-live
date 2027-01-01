#!/usr/bin/env python3
"""Turn an exported humanoid model into an audience avatar for this machine.

Input is a folder of exported parts. Each part holds model.json (transforms,
renderers, materials), one .npz per mesh and PNG textures. Bones follow Unity's
humanoid names (Hips, Spine2, LeftArm, LeftHandIndex1 ...) in a T pose.

    .venv/bin/python -B scripts/import-fan-model.py SOURCE kotone \\
        --name 藤田ことね --name-zh 藤田琴音 --color '#fad356'

SOURCE holds one *_body, one *_hair and one *_face folder. Each run also draws
its pictures and refreshes index.json, which fills the character page. Needs
numpy and Pillow. Output goes to assets/local-models/, which Git ignores: only
publish models you may share.
"""

import argparse
import hashlib
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image

import fan_cloth
import fan_figure
import fan_grip
import fan_hair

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
    """Solid and cut-out surfaces, and the two layers an iris may be painted in."""
    if "_ALPHATEST_ON" in material["keywords"]:
        return "cutout"
    eye = re.search("eye|ehl", material["name"])  # ehl is the light in the eyes.
    return {10: "eye" if eye else "cutout", 1: "glint" if eye else None}.get(int(material["floats"].get("_DstBlend", 0)), "opaque")


def expression(text):
    """Blend shapes and their weights from "b_mouth.mouth_003=.8,b_brow.brow_002"."""
    pairs = (item.partition("=") for item in text.split(",") if item)
    return {name: float(weight or 1) for name, _, weight in pairs}


class Rig:
    def __init__(self, parts):
        self.nodes, self.world, self.swinging = {}, {}, {}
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
            if name in self.swinging:
                return self.swinging[name]
            if name in TORSO:
                return "Spine2"
            key = self.nodes[key]["parent"]
        return "Hips"

    def position(self, name, offset=(0, 0, 0)):
        return ((self.matrix(self.by_name[name]) @ [*offset, 1])[:3] * MIRROR).round(5).tolist()


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def under_chin(early, corners, dark):
    """Paint a shadow, given at the corners of triangles, into a picture they lie on."""
    height, width = early.shape
    for uv, shade in zip(corners % 1.0, dark):
        at = np.c_[uv[:, 0] * width, (1 - uv[:, 1]) * height] - .5
        low, high = np.maximum(np.floor(at.min(0)).astype(int) - 1, 0), np.minimum(np.ceil(at.max(0)).astype(int) + 1, (width - 1, height - 1))
        (ax, ay), (bx, by), (cx, cy) = at
        area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        if abs(area) < 1e-9 or (high < low).any():
            continue
        x, y = np.meshgrid(np.arange(low[0], high[0] + 1), np.arange(low[1], high[1] + 1))
        t = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area
        s = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area
        edge = 1.5 / max(np.sqrt(abs(area)), 1)
        inside = (t >= -edge) & (s >= -edge) & (t + s <= 1 + edge)
        value = np.clip((1 - t - s) * shade[0] + t * shade[1] + s * shade[2], 0, 1)
        spot = early[low[1]:high[1] + 1, low[0]:high[0] + 1]
        spot[inside] = np.minimum(spot[inside], (.5 * (1 - value))[inside] + (value[inside] < .02))


def lowest(points, faces):
    """For every vertex, how far down the piece of mesh it belongs to reaches."""
    _, same = np.unique(points.round(5), axis=0, return_inverse=True)  # Seams are split in two.
    faces, label = same.ravel()[faces], np.arange(same.max() + 1)
    while True:
        least, after = label[faces].min(1), label.copy()
        np.minimum.at(after, faces.ravel(), np.repeat(least, 3))
        after = after[after]
        if (after == label).all():
            break
        label = after
    down = np.full(len(label), np.inf)
    np.minimum.at(down, label[same.ravel()], points[:, 1])
    return down[label[same.ravel()]]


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
    parser.add_argument("--cheer", default="b_mouth.mouth_001", help="blend shapes of an excited face, as NAME=WEIGHT,NAME")
    parser.add_argument("--rest", default="", help="blend shapes of a calm face, written the same way. "
                        "Excitement then leads from this face all the way to --cheer")
    parser.add_argument("--texture-size", type=int, default=1024)
    parser.add_argument("--group", help="section of the character page: 765, million, 961, cinderella, gakuen, shiny or sidem")
    parser.add_argument("--type", help="Princess, Fairy or Angel")
    args = parser.parse_args()
    build(args, parser.error)
    refresh_index()


def refresh_index():
    """List the models for the character page."""
    folder = ROOT / "assets/local-models"
    models = [json.loads(path.read_text(encoding="utf-8")) for path in folder.glob("*/model.json")]
    models.sort(key=lambda model: (model.get("order", 100), model["id"]))
    keys = ("id", "name", "zh", "color", "group", "type")
    (folder / "index.json").write_text(json.dumps(
        [{key: model[key] for key in keys if key in ("id", "name", "zh", "color") or model.get(key)} for model in models],
        ensure_ascii=False, indent=1), encoding="utf-8")


def share_pictures(folder):
    """Keep pictures that came out alike once. Several materials may use one picture, and the front
    and the back of hair are the same where nothing is cut out. Under two names it travels twice."""
    path, first, spare = folder / "model.json", {}, set()
    model = json.loads(path.read_text(encoding="utf-8"))
    for entry in model["meshes"]:
        for key in ("map", "shade"):
            name = entry[key]
            entry[key] = first.setdefault(hashlib.sha256((folder / name).read_bytes()).digest(), name)
            if entry[key] != name:
                spare.add(name)
    if spare:
        path.write_text(json.dumps(model, ensure_ascii=False, indent=1), encoding="utf-8")
    # The page shows a sheen and a halo in another way, so those keep a file of their own.
    for name in spare - {name for entry in model["meshes"] for name in (entry.get("sheen"), entry.get("halo", {}).get("picture"))}:
        (folder / name).unlink()
    return spare


def build(args, fail):
    if not args.id.isascii() or not args.id.isalnum() or args.id != args.id.lower():
        fail("id must be lowercase letters and digits")

    def folder(part):
        if getattr(args, part):
            return args.source / getattr(args, part)
        found = sorted(args.source.glob(f"*_{part}/model.json"))
        if len(found) != 1:
            fail(f"found {len(found)} *_{part} folders in {args.source}; choose one with --{part}")
        return found[0].parent

    folders = {"b": folder("body"), "h": folder("hair"), "f": folder("face")}
    parts = {tag: json.loads((folder / "model.json").read_text(encoding="utf-8")) for tag, folder in folders.items()}
    rig = Rig(parts)
    if any((args.source / name).is_file() for name in ("swing.json", "loose.json")):
        rig.legs = fan_cloth.legs(rig, folders["b"], parts["b"])
    swing = args.source / "swing.json"
    if swing.is_file():
        strands, most = fan_hair.settle(rig, json.loads(swing.read_text(encoding="utf-8")))
        print(f"{strands} hair bones hang down, turned by up to {most:.0f} degrees")
        args.springs = fan_hair.springs(rig, json.loads(swing.read_text(encoding="utf-8")))
    # Hair, skirts and sleeves may keep their bones and swing on the page.
    springs = getattr(args, "springs", None) or fan_cloth.read(args.source, rig) or {"bones": [], "bodies": []}
    rig.swinging = {spring["bone"]: f"Cloth{i}" for i, spring in enumerate(springs["bones"])}
    joints = [*JOINTS.values(), *rig.swinging.values()]
    belt = max((rig.position(spring["bone"])[1] for spring in springs["bones"]
                if spring.get("skirt") and rig.joint(rig.nodes[rig.by_name[spring["bone"]]]["parent"]) == "Hips"), default=None)
    index = {name: i for i, name in enumerate(joints)}
    out = ROOT / "assets/local-models" / args.id
    out.mkdir(parents=True, exist_ok=True)
    for old in out.iterdir():
        if old.suffix in (".webp", ".png", ".json", ".bin"):
            old.unlink()
    blob, meshes, saved, edges, shadows = bytearray(), [], set(), [], {}

    def store(array):
        while len(blob) % 4:
            blob.append(0)
        offset = len(blob)
        blob.extend(array.tobytes())
        return [offset, array.size]

    def campus(tag, info, mode, kind):
        """What a Gakuen material says about light, hidden in the alpha of its two pictures.

        The page draws solid parts without alpha, so nothing more is loaded or looked up.
        Beside the colour goes how early a spot falls into shade, and beside the shade
        colour what it is made of: 0 skin, from a quarter on dull to glossy cloth, 1 metal.
        In hair that is where light is painted on, which then goes into the colour itself.
        Only the upper half of alpha is used, because some browsers lose the colour under
        low values."""
        read = lambda key: np.asarray(Image.open(folders[tag] / f"{info['tex'][key]['tex']}.png").convert("RGBA")) / 255.0
        about = {"style": "campus"}
        ramp = read("_RampMap")[0]
        about["skin"] = ramp[round(len(ramp) * .45), :3].round(3).tolist()
        if "_RampAddMap" in info["tex"]:
            sheen = read("_RampAddMap")
            sheen = np.clip(sheen[..., :3] * (1 - sheen[..., 3:]) * info["colors"]["_RampAddColor"][:3], 0, 1)
            if sheen.max() > .02:
                about["sheen"] = f"{info['tex']['_RampAddMap']['tex']}.png"
                Image.fromarray((sheen * 255).round().astype("u1")).save(out / about["sheen"])
        if mode != "opaque":
            return about, None, None
        light, shade = read("_DefMap"), read("_ShadeMap")[..., 3]
        painted = None
        what = .25 + .5 * np.clip(light[..., 3] * (.4 + light[..., 1]), 0, 1)
        what = np.where(light[..., 2] > .5, 1, what)
        if kind == "h":
            what = light[..., 3]
            if "_HighlightMap" in info["tex"] and what.max() > .5:
                base = read("_BaseMap")[..., :3]
                about["plain"] = base[what > .5].mean(0).round(3).tolist()
                painted = base + (read("_HighlightMap")[..., :3] - base) * what[..., None]
        else:
            what = what * (1 - shade)
        early = light[..., 0].copy()
        for corners, dark in shadows.get(tag, ()):
            under_chin(early, corners, dark)
        return about, (early, what), painted

    def texture(tag, name, mode, extra=None, painted=None):
        # Opaque materials may keep a mask in alpha. Resize colour on its own,
        # or Pillow premultiplies it and blackens everything under that mask.
        file = f"{name}.webp" if mode in ("cutout", "eye") else f"{name}.deep.webp" if extra is not None else f"{name}.rgb.webp"
        if file not in saved:
            image = Image.open(folders[tag] / f"{name}.png").convert("RGBA")
            if painted is not None:
                image = Image.fromarray((painted * 255).round().astype("u1")).convert("RGBA")
            limit = args.texture_size if name.endswith(("_bdy_col", "_bdy_sdw", "_hir_col_alp", "_hir_sdw")) else args.texture_size // 2
            size = tuple(min(side, limit) for side in image.size)
            colour, alpha = image.convert("RGB"), image.getchannel("A")
            if size != image.size:
                colour, alpha = colour.resize(size, Image.LANCZOS), alpha.resize(size, Image.LANCZOS)
            if mode in ("cutout", "eye"):
                colour.putalpha(alpha)
            if extra is not None:
                extra = Image.fromarray((127.5 + 127.5 * extra).round().astype("u1"))
                colour.putalpha(extra.resize(size, Image.BILINEAR if extra.width < 16 else Image.LANCZOS))
            colour.save(out / file, quality=92, alpha_quality=85, method=5, exact=True)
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
            edge = None
            if "edge" in data:  # Which way and how far the outline goes, and how far it stays in front.
                way = np.einsum("vij,vj->vi", blend[:, :3, :3], data["way"]) * MIRROR
                way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
                edge = (np.c_[way * data["edge"][:, :1], data["edge"][:, 1]] * 127).round().astype("i1")
            remap = np.array([index[rig.joint(tag + str(bone))] for bone in bones])
            thigh, neck = rig.position("LeftUpLeg")[1], rig.position("Neck")[1]
            shared = {
                "b": (index["Hips"], index["Spine2"], points[:, 1], thigh, thigh + (rig.position("Spine2")[1] - thigh) * .85),
                "h": (index["Spine2"], index["Head"], points[:, 1], neck - .16, neck + .02),
            }.get(tag)
            if tag == "b" and belt:
                # A skirt with springs hangs from the hips alone. So must the shirt tucked into it.
                shared = (*shared[:3], belt, max(shared[4], belt + .06))
            if tag == "h":
                # A short lock belongs to the head to its very tip. Shared with the body it
                # would be dragged across the jaw with every nod.
                faces = data["idx"].astype("i8")
                faces = np.concatenate([faces[first:first + count].reshape(-1, 3) + base for first, count, base in renderer["submeshes"]])
                height = np.where(lowest(points, faces) > neck - .09, np.inf, points[:, 1])
                shared = (*shared[:2], height, *shared[3:])
            # Gakuen keeps the way of its outline in the tangents, and 4-bit numbers in the vertex
            # colour: the colour and width of the line, light along the edge, a row of the sheen.
            ink = None
            if "col" in data and any("_DefMap" in material["tex"] for material in part["materials"].values()):
                bits = (data["col"] * 255).round().astype(int)
                high, low = bits >> 4, bits & 15
                way = np.einsum("vij,vj->vi", blend[:, :3, :3], data["tan"][:, :3]) * MIRROR
                way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
                edge = (np.c_[way * low[:, 2:3] / 15, 1 - high[:, 2] / 15] * 127).round().astype("i1")
                line = (np.c_[high[:, 0], low[:, 0], high[:, 1]] / 15) ** (1 / 2.2)
                ink = np.c_[(line * 255).round(), high[:, 3] * 16 + low[:, 1]].astype("u1")
            joint, weight, lost = merge(remap[slots], weights, len(joints), shared)
            shapes = {}
            if face:
                deltas = np.load(folders[tag] / "face_blendshapes.npz")

                def shaped(text):
                    move = np.zeros((len(points), 3))
                    for wanted, amount in expression(text).items():
                        i = face["names"].index(wanted)
                        if f"i{i}" in deltas:
                            move[deltas[f"i{i}"]] += deltas[f"position{i}"] * amount
                    return np.einsum("vij,vj->vi", blend[:, :3, :3], move) * MIRROR

                calm = shaped(getattr(args, "rest", None) or "")
                shapes = {"blink": shaped(args.blink), "cheer": shaped(args.cheer) - calm}
                points = points + calm
            # Submeshes that use one material become one draw.
            groups = {}
            for (first, count, base), material in zip(renderer["submeshes"], renderer["materials"], strict=True):
                groups.setdefault(material, []).append(data["idx"][first:first + count].astype("i8").reshape(-1, 3)[:, ::-1] + base)
            if ink is not None and tag == "b":
                # The head keeps the light off the neck and what is close around it. Faces have
                # that painted already. The page has no shadows on figures, so for the body it
                # goes into the picture.
                away = np.hypot(points[:, 0], points[:, 2] - rig.position("Neck")[2])
                dark = smooth((points[:, 1] - neck + .085) / .035) * smooth((.085 - away) / .02) * (points[:, 1] < neck + .075)
                faces = np.concatenate([part for parts_ in groups.values() for part in parts_])
                faces = faces[dark[faces].max(1) > .02]
                if len(faces):
                    shadows.setdefault(tag, []).append((data["uv0"][faces][..., :2], dark[faces]))
            pieces = []
            for material, faces in groups.items():
                faces, name = np.concatenate(faces), part["materials"][material]["name"]
                if name == "m_fcp":
                    # Two white dots of light float before each eye, painted from the corner of
                    # the picture. As a piece of their own they go when the eyes close.
                    dots = (data["uv0"][faces][..., :2] > .965).all((1, 2))
                    pieces.append((material, "m_ehl_dots", faces[dots]))
                    faces = faces[~dots]
                pieces.append((material, name, faces))
            for material, name, faces in pieces:
                if not len(faces):
                    continue
                info = part["materials"][material]
                mode = surface(info)
                if mode is None:
                    continue
                used, flat = np.unique(faces, return_inverse=True)
                uv = data["uv0"][used][:, :2]
                base = info["tex"]["_BaseMap"]["tex"]
                shade = info["tex"].get("_ShadeMap", {}).get("tex", base)
                look, hidden, painted = campus(tag, info, mode, tag) if "_DefMap" in info["tex"] and mode in ("opaque", "cutout") else ({}, None, None)
                if info.get("style") == "prism":
                    look = {"style": "prism"}
                    if "halo" in info:
                        look["halo"] = {**info["halo"]}
                        (out / info["halo"]["picture"]).write_bytes((folders[tag] / info["halo"]["picture"]).read_bytes())
                    hidden = [np.asarray(Image.open(folders[tag] / file)) / 255.0 for file in info["hidden"]] if mode == "opaque" else None
                if "_DefMap" not in info["tex"] and "_DEFMAP_OFF" in info["keywords"] or mode == "eye" and "_DefMap" in info["tex"]:
                    look = {"style": "campus"}
                entry = {
                    "mode": mode, "double": info["floats"].get("_Cull") == 0,
                    "name": {"b": "body", "h": "hair", "f": "face"}[tag] + "_" + name,
                    "map": texture(tag, base, mode, hidden and hidden[0], painted), "shade": texture(tag, shade, "opaque", hidden and hidden[1]), "count": len(used),
                    "position": store(points[used].astype("<f4")), "normal": store(normals[used].astype("<f4")),
                    "uv": store(uv.astype("<f4")), "joints": store(joint[used].astype("u1")),
                    "weights": store(weight[used].astype("<f4")), "index": store(flat.ravel().astype("<u2")),
                }
                if len(used) > 65535:
                    raise SystemExit("Mesh too large for 16-bit indices")
                entry.update({key: info[key] for key in ("line", "ring") if key in info})
                entry.update(look)
                if "halo" in entry:
                    entry["strand"] = store(data["strand"][used].astype("<f4"))
                if ink is not None and mode in ("opaque", "cutout"):
                    entry["ink"] = store(ink[used])
                if edge is not None and mode == "opaque":
                    edges.append((entry, edge[used]))
                for key, move in shapes.items():
                    if np.abs(move[used]).max() > 1e-6:
                        entry[key] = store(move[used].astype("<f4"))
                meshes.append(entry)
                print(f"{entry['name']}: {len(used)} vertices, {len(flat.ravel()) // 3} triangles, "
                      f"{mode}, dropped weight {lost:.1%}")

    # Last, so a browser that still has the model.json from before reads the rest as it was.
    for entry, edge in edges:
        entry["edge"] = store(edge)
    (out / "geometry.bin").write_bytes(blob)
    about = {"id": args.id, "name": args.name, "zh": args.name_zh or args.name, "color": args.color, "order": args.order,
             "group": args.group, "type": args.type, **({"height": args.height} if getattr(args, "height", None) else {})}
    # A calm face of its own can turn into the excited one completely. Without one the
    # mouth is always a little open, and never wide.
    if getattr(args, "rest", None):
        about["cheer"] = [0, 1]

    def ends(body):
        """Both ends of a body, given in its bone or already in the place of the whole figure."""
        if "ends" in body:
            return {key: (np.array(end) * MIRROR).round(5).tolist() for key, end in zip(("from", "to"), body["ends"])}
        return {key: rig.position(body["bone"], body[key]) for key in ("from", "to")}

    def swinging(spring):
        """Where a strand is held. A coat hangs from the back, but its hem lies on the hips.
        What it lies on is not to be sunk into: the hips, or the chest for ribbons and ties."""
        held = rig.joint(rig.nodes[rig.by_name[spring["bone"]]]["parent"])
        above, tip = held, rig.position(spring["tip"])
        while above.startswith("Cloth"):
            above = parents[above]
        parents[rig.swinging[spring["bone"]]] = held
        low = sum(rig.position(name)[1] for name in ("Hips", "Spine2")) / 2
        return {"parent": held, "tip": tip, **({"on": "Hips" if tip[1] < low else "Spine2"} if above.startswith("Spine") else {})}

    parents = {}
    if springs["bones"]:
        about["cloth"] = {
            "springs": [{"joint": rig.swinging[spring["bone"]], **swinging(spring),
                         **{key: spring[key] for key in ("stiffness", "drag", "gravity", "radius", "hits", "follow", "limit", "on", "skirt") if key in spring}}
                        for spring in springs["bones"]],
            "bodies": [{"joint": rig.joint(rig.by_name[body["bone"]]), **ends(body), **{key: body[key] for key in ("radius", "end") if key in body}} for body in springs["bodies"]]}
    (out / "model.json").write_text(json.dumps({
        **about, "bytes": len(blob), "version": hashlib.sha256(blob).hexdigest()[:10], "neck": rig.position("Neck"),
        "joints": {**{name: rig.position(source) for source, name in JOINTS.items()},
                   **{joint: rig.position(bone) for bone, joint in rig.swinging.items()}}, "meshes": meshes,
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    share_pictures(out)
    fan_grip.update(out)
    fan_figure.update(out)
    size = sum(path.stat().st_size for path in out.iterdir())
    print(f"Wrote {out.relative_to(ROOT)}: {len(joints)} joints, {size / 1e6:.1f} MB. Open the page with ?avatar={args.id}")


if __name__ == "__main__":
    main()
