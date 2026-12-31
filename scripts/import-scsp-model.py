#!/usr/bin/env python3
"""Import a Song for Prism character that is already exported as a rig.json.

    .venv/bin/python -B scripts/import-scsp-model.py RIG.json TEXTURES hana \\
        --name 鈴木羽那 --name-zh 铃木羽那 --color '#e0b5d3'

RIG.json holds bones and meshes in Unity space, with materials.json beside it, and
TEXTURES the PNG files those materials name. Only reads files you already have.
A ring.json beside the rig says where the light on the hair lies, as the game's
AngelRingController has it: offset, tilt and radius, and the cube picture.
A cloth.json lists the MagicaCloth groups and capsules, for skirts and hair that swing.
Needs numpy and Pillow. The result stays in assets/local-models/, which Git ignores.
"""

import argparse
import base64
import importlib.util
import json
import re
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import fan_cloth  # noqa: E402

# Mesh of the head -> its material. Clothes are matched by name in cloth().
FACE = {"face_close": "M_face", "faceline": "M_faceline", "mouthline": "M_mouthline", "eyelash_L": "M_eyelash",
        "eyelash_R": "M_eyelash", "eyebrow_L": "M_eyebrow", "eyebrow_R": "M_eyebrow"}
# The game cuts these patches out of the face with a stencil and shows what lies
# behind. There is none here, so the patch itself carries the picture.
HOLES = {"eye_hole_L": ("eyesclera_L", "M_eye_L"), "eye_hole_R": ("eyesclera_R", "M_eye_R"), "mouth_hole": ("mouth_inner", "M_mouth_inner")}
SPARE = ("RoomShoes", "Bodyskin_RoomShoes", "hairpin_upstyle", "hairpin_UpStyle")  # Worn instead of others: indoor shoes, pins for hair put up.
LIFT = .0006  # Metres a patch lies before the face.
HEM = (.03, .07, .06)  # As in export-mltd-model.py: how a skirt is shared between the thighs.
BLINK = "eye_L_close,eye_R_close"
CHEER = "A=.75,eye_L_smile=.25,eye_R_smile=.25,eyebrow_L_up=.5,eyebrow_R_up=.5"


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), HERE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def array(text, kind, width):
    return np.frombuffer(base64.b64decode(text), kind).reshape(-1, width)


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


class Mesh:
    def __init__(self, record):
        self.name, self.bones = record["name"], list(record["bones"])
        self.pos, self.uv = array(record["pos"], "<f4", 3).astype("f8"), array(record["uv0"], "<f4", 2).astype("f8")
        self.parts = [array(part, "<u4", 3).astype("i8") for part in record["sub"]]
        self.faces, self.given = np.concatenate(self.parts), record.get("mats")
        self.strand = array(record["uv1"], "<f4", 2).astype("f8") if record.get("uv1") else np.full((len(self.pos), 2), -1.0)
        self.slots, self.weights = array(record["si"], "<u2", 4).astype("i8"), array(record["sw"], "<f4", 4).astype("f8")
        self.binds = [np.array(bind).reshape(4, 4) for bind in record["bind"]]
        self.shapes = {shape["name"]: array(shape["d"], "<f4", 3).astype("f8") for shape in record["shapes"]}
        self.nrm = array(record["nrm"], "<f4", 3).astype("f8") if record["nrm"] else self.normals()

    def normals(self):
        a, b, c = (self.pos[self.faces[:, i]] for i in range(3))
        total = np.zeros_like(self.pos)
        for i in range(3):
            np.add.at(total, self.faces[:, i], np.cross(b - a, c - a))
        return total / np.maximum(np.linalg.norm(total, axis=1, keepdims=True), 1e-12)


def world(bones, i):
    x, y, z, w = bones[i]["q"]
    local = np.eye(4)
    local[:3, :3] = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(bones[i]["s"])
    local[:3, 3] = bones[i]["p"]
    return local if bones[i]["parent"] is None else world(bones, bones[i]["parent"]) @ local


def from_hips(bones, bone):
    """Whether a bone belongs to cloth that hangs from the hips."""
    if bones[bone]["name"] in ("Hips", "Spine", "LeftUpLeg", "RightUpLeg"):
        return False
    while (bone := bones[bone]["parent"]) is not None:
        name = bones[bone]["name"]
        if name in ("Spine", "LeftUpLeg", "RightUpLeg"):
            return False
        if name == "Hips":
            return True
    return False


# What the game's cloth groups are. Breasts, earrings, hoods, collars and tight cuffs stay still.
KINDS = (("skirt", "sk[ia]rt"), ("coat", "coat|cardigan|jac?ket|jamper|outer"), ("sleeve", "^sode$"), ("ribbon", "ribbon|necktie|string|^sleeve$"), ("hair", "^hair"))


def swinging(bones, cloth, kinds=KINDS):
    """The loose bones and the round parts of the body, for fan_cloth.py."""
    names, after = {}, {}
    for i, bone in enumerate(bones):
        names.setdefault(bone["name"], i)
        after.setdefault(bone["parent"], []).append(i)
    loose, solids = [], []
    for item in cloth:
        data = item["data"]
        if item["script"] == "MagicaCloth":
            kind = next((kind for kind, name in kinds if re.search(name, item["on"].strip(), re.I)), None)
            cloth = data["serializeData"]
            limit = cloth["angleLimitConstraint"]
            for root in cloth["rootBones"] if kind else ():
                bone = names.get(root)
                while bone in after:
                    tip = after[bone][0]
                    loose.append({"bone": bones[bone]["name"], "tip": bones[tip]["name"], "kind": kind, "groups": 1,
                                  "limit": limit["limitAngle"]["value"] if limit["useAngleLimit"] else None, "radius": min(cloth["radius"]["value"], .03)})
                    bone = tip
        elif item["script"] == "MagicaCapsuleCollider" and item["on"] in names and not item["on"].startswith("Hair"):
            place, size = world(bones, names[item["on"]]), data["size"]
            middle, way = np.array([data["center"][axis] for axis in "xyz"]), np.eye(3)[data["direction"]] * (1 if data["reverseDirection"] else -1)
            wide, narrow = (size["x"], size["y"]) if data["radiusSeparation"] else (size["x"], size["x"])
            long = max(size["z"] - wide - narrow, 0)
            first = middle - way * long / 2 if data["alignedOnCenter"] else middle
            a, b = ((place @ [*end, 1])[:3] for end in (first, first + way * long))
            solids.append({"bone": item["on"], "a": a.tolist(), "b": b.tolist(), "radius": (wide + narrow) / 2, "group": 1, "ends": (wide, narrow)})
    return loose, solids


def hang(mesh, bones, swung):
    """What has no springs of its own follows the nearer thigh, to stay clear of the legs."""
    def held(bone):
        while bone is not None:
            if bones[bone]["name"] in swung:
                return True
            bone = bones[bone]["parent"]
        return False

    loose = [slot for slot, bone in enumerate(mesh.bones) if from_hips(bones, bone) and not held(bone)]
    if not loose:
        return
    names = [bone["name"] for bone in bones]
    thighs = [names.index("LeftUpLeg"), names.index("RightUpLeg")]
    left, right = (world(bones, thigh)[:3, 3] for thigh in thighs)
    amount = (mesh.weights * np.isin(mesh.slots, loose)).sum(1)
    low = smooth((left[1] + HEM[0] - mesh.pos[:, 1]) / (HEM[0] + HEM[1])) * amount
    side = smooth(.5 + (mesh.pos[:, 0] - (left[0] + right[0]) / 2) / np.sign(right[0] - left[0]) / HEM[2])
    keep = 1 - (low / np.maximum(amount, 1e-9))[:, None] * np.isin(mesh.slots, loose)
    mesh.weights = np.c_[mesh.weights * keep, low * (1 - side), low * side]
    for thigh in thighs:
        mesh.slots = np.c_[mesh.slots, np.full(len(mesh.pos), len(mesh.bones))]
        mesh.bones.append(thigh)
        mesh.binds.append(np.linalg.inv(world(bones, thigh)))


def look_through(patch, behind):
    """Give each corner of a patch the place on the mesh behind it, seen from the front."""
    corners, uv = behind.pos[behind.faces][..., :2], behind.uv[behind.faces]
    a, ab, ac = corners[:, 0], corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]
    area = ab[:, 0] * ac[:, 1] - ab[:, 1] * ac[:, 0]
    good = np.abs(area) > 1e-12
    found = []
    for point in patch.pos[:, :2]:
        d = point - a[good]
        s = (d[:, 0] * ac[good][:, 1] - d[:, 1] * ac[good][:, 0]) / area[good]
        t = (ab[good][:, 0] * d[:, 1] - ab[good][:, 1] * d[:, 0]) / area[good]
        best = np.argmin(np.maximum(np.maximum(-s, -t), s + t - 1))  # Inside, or else nearest to it.
        u = uv[good][best]
        found.append(u[0] + s[best] * (u[1] - u[0]) + t[best] * (u[2] - u[0]))
    return np.array(found)


def rasterize(corners, size):
    """For each triangle, the pixels it covers and how near each is to its three corners."""
    for number, (a, b, c) in enumerate(corners):
        low, high = np.floor(np.minimum(np.minimum(a, b), c)).astype(int), np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
        low, high = np.maximum(low, 0), np.minimum(high, size - 1)
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(area) < 1e-9 or (high < low).any():
            continue
        x, y = np.meshgrid(np.arange(low[0], high[0] + 1), np.arange(low[1], high[1] + 1))
        t = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area
        s = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area
        inside = (t >= -.02) & (s >= -.02) & (t + s <= 1.02)
        if inside.any():
            yield number, x[inside], y[inside], np.stack([1 - t - s, t, s], -1)[inside]


def fringe_shadow(face, hair, side=1024, detail=1400):
    """Where the hair keeps the light off the face, as a picture in the face's own layout.
    Hair does not move against the head here, so this holds for every pose."""
    light = np.array([-.12, .5, .86])
    light /= np.linalg.norm(light)
    across = np.cross([0, 1, 0], light)
    across /= np.linalg.norm(across)
    frame = np.stack([across, np.cross(light, across), light])
    seen = face.pos @ frame.T
    middle, scale = (seen[:, :2].min(0) + seen[:, :2].max(0)) / 2, detail / .3
    place = lambda points: (points[:, :2] - middle) * scale + detail / 2
    depth = np.full((detail, detail), -np.inf)
    for mesh in hair:
        turned = mesh.pos @ frame.T
        flat = place(turned)
        for number, x, y, near in rasterize(flat[mesh.faces], detail):
            np.maximum.at(depth, (y, x), near @ turned[mesh.faces[number], 2])
    shadow, spots = np.zeros((side, side)), place(seen)
    corners = np.c_[face.uv[:, 0], 1 - face.uv[:, 1]] * side
    for number, x, y, near in rasterize(corners[face.faces], side):
        chosen = face.faces[number]
        if (face.nrm[chosen, 2] < .2).all():
            continue
        at = np.clip((near @ spots[chosen]).round().astype(int), 0, detail - 1)
        shadow[y, x] = depth[at[:, 1], at[:, 0]] > near @ seen[chosen, 2] + .002
    soft = Image.fromarray((shadow * 255).astype("u1")).filter(ImageFilter.GaussianBlur(1.2))
    return np.asarray(soft)[..., None] / 255


def halo(faces, noise):
    """The game's cube with the light on the hair, seen from above as one flat picture, and
    beside it in green the noise that breaks the light up into strands."""
    side = 256
    y, x = (np.mgrid[0:side, 0:side] + .5) / side * 2 - 1
    far = x * x + y * y
    way = np.stack([2 * x, 1 - far, 2 * y], -1) / (1 + far)[..., None]
    most, light = np.abs(way).argmax(-1), np.zeros((side, side))
    a, b, c = way[..., 0], way[..., 1], way[..., 2]
    for face, (axis, sign, s, t) in enumerate(((0, 1, -c, -b), (0, -1, c, -b), (1, 1, a, c), (1, -1, a, -c), (2, 1, a, -b), (2, -1, -a, -b))):
        here = (most == axis) & (way[..., axis] * sign > 0)
        picture, depth = faces[face], np.abs(way[..., axis])[here]
        size = len(picture)
        u, v = (np.clip((side_[here] / depth + 1) / 2 * size - .5, 0, size - 1) for side_ in (s, t))
        i, j = np.minimum(u.astype(int), size - 2), np.minimum(v.astype(int), size - 2)
        u, v = u - i, v - j
        light[here] = (picture[j, i] * (1 - u) + picture[j, i + 1] * u) * (1 - v) + (picture[j + 1, i] * (1 - u) + picture[j + 1, i + 1] * u) * v
    grain = np.asarray(noise.convert("L").resize((side, side), Image.BILINEAR))
    return Image.fromarray(np.dstack([light.round(), grain, np.zeros_like(grain)]).astype("u1"))


class Pictures:
    def __init__(self, folder, materials):
        self.folder, self.materials = folder, materials
        self.fringe = self.ring = self.halo = None
        self.tan = np.ones(3)  # What turns the skin all bodies share into this one's.
        self.sheer = False  # Whether thin cloth stays half clear, as the game draws it. The page's own characters cannot.

    def open(self, name):
        return Image.open(self.folder / f"{name}.png").convert("RGBA")

    def tone(self, material, skin=False):
        """How the game darkens this material in shade: a colour of its own, or the dark end of a ramp."""
        hair, own = material["shader"].endswith("Hair"), material["colors"].get("_DarkColor")
        if skin:  # The game sets it from outside now. Older files still had it with the material.
            return np.array([.905, .725, .71])
        strength = min(material["floats"].get("_ShadeEffect", 1), 1)
        if own and not hair:
            return 1 - (1 - np.clip(np.array(own[:3]) * 2, 0, 1)) * (.2 + .45 * strength)
        entry = material["tex"].get("_GradeTex") or {}
        if not entry.get("tex") or hair:
            return np.array([.80, .82, .93])  # Hair has separate steps there instead of a tone.
        ramp = np.asarray(self.open(entry["tex"]))[..., :3].astype("f8")
        dark = np.clip(ramp[ramp.shape[0] // 2, 1] / 128, 0, 1)
        return 1 - (1 - dark) * (.35 + .65 * strength)

    def eye(self, material):
        """White, iris and light in one picture."""
        side, (dx, dy, hx, hy) = 512, material["colors"].get("_IrisUV", [0, 0, 0, 0])
        def layer(name, x=0, y=0):
            image = np.asarray(self.open(material["tex"][name]["tex"]).resize((side, side), Image.LANCZOS)).astype("f8") / 255
            return np.roll(image, (round(y * side), -round(x * side)), (0, 1))
        if not (self.folder / f"{material['tex']['_BaseTex']['tex']}.png").is_file():
            material["tex"]["_BaseTex"]["tex"] = "eye_sclera"
        base, iris, light = layer("_BaseTex"), layer("_IrisTex", dx, dy), layer("_HighLightTex", hx, hy)
        colour = base[..., :3] * (1 - iris[..., 3:]) + iris[..., :3] * iris[..., 3:]
        colour = colour * (1 - light[..., 3:]) + light[..., :3] * light[..., 3:]
        return Image.fromarray((np.dstack([colour, np.ones((side, side))]) * 255).round().astype("u1"), "RGBA")

    def mouth(self):
        """Upper teeth, the dark behind them and the tongue, over a whole open mouth."""
        side = 128
        y, x = np.mgrid[0:side, 0:side] / (side - 1)
        colour = np.array([150, 62, 66]) + (y[..., None] - .3) * np.array([40, 22, 22])
        tongue = np.clip((1 - ((x - .5) / .36) ** 2 - ((y - 1.02) / .42) ** 2) * 9, 0, 1)[..., None]
        teeth = np.clip((.2 - .05 * (2 * x - 1) ** 2 - y) * 40, 0, 1)[..., None]
        colour = colour * (1 - tongue) + np.array([226, 122, 120]) * tongue
        colour = colour * (1 - teeth) + np.array([250, 243, 240]) * teeth
        return Image.fromarray(np.dstack([colour, np.full((side, side), 255)]).round().astype("u1"), "RGBA")

    def save(self, name, out, kind, skin):
        material = self.materials[name]
        if name == "M_mouth_inner":
            colour, tone = self.mouth(), np.ones(3)
        elif "_IrisTex" in material["tex"]:
            colour, tone = self.eye(material), np.array([.9, .87, .93])
        else:
            colour, tone = self.open(material["tex"]["_MainTex"]["tex"]), self.tone(material, "_skin_" in name or name.startswith("M_face"))
        alpha = np.asarray(colour.getchannel("A"))
        if "_skin_" in name and (self.tan < .97).any():
            pixels = np.asarray(colour).astype("f8")
            pixels[..., :3] = np.minimum(pixels[..., :3] * self.tan, 255)
            colour = Image.fromarray(pixels.round().astype("u1"), "RGBA")
        if name.startswith("M_face") and self.fringe is not None:
            pixels, dark = np.asarray(colour).astype("f8"), np.array([.94, .83, .86])
            shade = np.asarray(Image.fromarray((self.fringe[..., 0] * 255).astype("u1")).resize(colour.size)) / 255
            pixels[..., :3] *= 1 - shade[..., None] * (1 - dark)
            colour = Image.fromarray(pixels.round().astype("u1"), "RGBA")
        sheer = self.sheer and "_IrisTex" not in material["tex"] and material["floats"].get("_BlendDstFactor") == 10 and ((alpha > 12) & (alpha < 242)).mean() > .02
        clear = "_IrisTex" not in material["tex"] and alpha.min() < 128 and not sheer
        if not clear and not sheer and alpha.min() < 250:  # Sheer cloth: let the skin through in the picture.
            pixels, a = np.asarray(colour).astype("f8"), alpha[..., None] / 255
            colour = Image.fromarray(np.dstack([pixels[..., :3] * a + skin * (1 - a), np.full(alpha.shape, 255)]).round().astype("u1"), "RGBA")
        ends = {"body": ("_bdy_col", "_bdy_sdw"), "hair": ("_hir_col_alp", "_hir_sdw")}.get(kind, ("_col", "_sdw"))
        if name.startswith("M_face") and kind == "face" and "line" not in name:  # At full size, for the edge of the shadow.
            ends = "_bdy_col", "_bdy_sdw"
        colour.save(out / f"{name}{ends[0]}.png")
        dark = np.asarray(colour).astype("f8")
        dark[..., :3] *= tone
        Image.fromarray(dark.round().astype("u1"), "RGBA").save(out / f"{name}{ends[1]}.png")
        # What is called eye disappears when the eyes close. Lashes and brows must stay.
        label = name.lower().replace("eyelash", "lash").replace("eyebrow", "brow")
        look = {"ring": self.ring} if kind == "hair" and "hair" in name else {}
        if self.halo and material["shader"].endswith("Hair"):
            faces = [np.asarray(self.open(f"{self.halo['picture']}_{face}"))[..., 0].astype("f8") for face in range(6)]
            grain = (material["tex"].get("_NoiseTex") or {}).get("tex")
            halo(faces, self.open(grain) if grain else Image.new("L", (8, 8), 128)).save(out / f"{name}_halo.png")
            bright = material["colors"].get("_AngelRingColor", [1, 1, 1])
            look = {"halo": {"picture": f"{name}_halo.png", "at": self.halo["at"], "radius": self.halo["radius"], "tilt": self.halo["tilt"],
                             "bright": round(float(np.mean(bright[:3])), 3)}}
        line = material["colors"].get("_OutlineColor")
        if line and ("_GradeTex" in material["tex"] or "_DarkColor" in material["colors"]):
            look["line"] = [round(value * (.8 if kind == "hair" else .62), 3) for value in line[:3]]
        if sheer:
            look |= {"line": False, "sheer": True}  # An outline would show through it.
        # Where it always lies in shade, and how brightly light runs along its edge.
        if material["shader"].endswith(("CharacterOutline", "Hair")) and not clear:
            look["style"], look["hidden"] = "prism", []
            for key, usual in (("_ShadeTex", 255), ("_RimEffectTex", 0)):
                entry = material["tex"].get(key) or {}
                mask = self.open(entry["tex"]).getchannel("R") if entry.get("tex") else Image.new("L", (8, 8), usual)
                look["hidden"].append(f"{name}{key}.png")
                mask.save(out / look["hidden"][-1])
        return {**look, "name": label, "keywords": ["_ALPHATEST_ON"] if clear else [],
                "floats": {"_Cull": 0 if kind != "face" and "skin" not in name and "hair" not in name else 2},
                "tex": {"_BaseMap": {"tex": name + ends[0]}, "_ShadeMap": {"tex": name + ends[1]}}}


def write(out, bones, meshes, kind, pictures, skin):
    """One part for import-fan-model.py, with everything in a single mesh."""
    out.mkdir(parents=True)
    transforms = {str(i + 1): {"name": bone["name"], "parent": None if bone["parent"] is None else bone["parent"] + 1,
                               "t": bone["p"], "r": bone["q"], "s": bone["s"]} for i, bone in enumerate(bones)}
    width = max(mesh.slots.shape[1] for mesh, _ in meshes)
    pos, nrm, uv, slots, weights, faces, submeshes, used, binds, strand = [], [], [], [], [], [], [], [], [], []
    names = sorted({name for mesh, _ in meshes for name in mesh.shapes}) if kind == "face" else []
    moves, start, first = {name: [] for name in names}, 0, 0
    for mesh, _ in meshes:
        pad = ((0, 0), (0, width - mesh.slots.shape[1]))
        slots.append(np.pad(mesh.slots, pad) + len(used))
        weights.append(np.pad(mesh.weights, pad))
        used += [bone + 1 for bone in mesh.bones]
        binds += mesh.binds
        pos.append(mesh.pos), nrm.append(mesh.nrm), uv.append(mesh.uv), strand.append(mesh.strand)
        for part in mesh.parts:
            faces.append(part.ravel() + start)
            submeshes.append([first, part.size, 0])
            first += part.size
        for name in names:
            moves[name].append(mesh.shapes.get(name, np.zeros_like(mesh.pos)))
        start += len(mesh.pos)
    slots, weights, binds = np.concatenate(slots), np.concatenate(weights), np.array(binds)
    np.savez(out / "mesh.npz", pos=np.concatenate(pos), nrm=np.concatenate(nrm), uv0=np.concatenate(uv), strand=np.concatenate(strand), bw=weights, bi=slots,
             bindpose=binds.transpose(0, 2, 1), idx=np.concatenate(faces))
    chosen = [material for _, given in meshes for material in given]
    part = {"transforms": transforms, "materials": {name: pictures.save(name, out, kind, skin) for name in sorted(set(chosen))},
            "renderers": [{"mesh": "mesh", "node": None, "bones": used, "submeshes": submeshes, "materials": chosen}]}
    if kind == "face":
        np.save(out / "face_bwi.npy", ((weights[:, :4] * 65535).round().astype("i8") << 16) | slots[:, :4])
        stored = {}
        for i, name in enumerate(names):
            move = np.concatenate(moves[name])
            hit = np.flatnonzero(np.abs(move).max(1) > 1e-7)
            stored[f"i{i}"], stored[f"position{i}"] = hit, move[hit]
        np.savez(out / "face_blendshapes.npz", **stored)
        part["face"] = {"bones": used, "bindposes": binds.tolist(), "names": names}
    (out / "model.json").write_text(json.dumps(part), encoding="utf-8")


def cloth(name, materials):
    """The game numbers a costume's materials: skin, then cloth, then sheer cloth."""
    kinds = [key for key in materials if "_dress_" in key]
    if "skin" in name:
        return next(key for key in materials if "_skin_" in key)
    return sorted(kinds)[-1 if name.startswith("sheer") else 0]


def sort(rig, textures, without=(), kinds=KINDS, later=()):
    """The meshes of an exported rig as (mesh, materials) for body, hair and face, with their pictures and springs.
    later: (prefab, mesh) of hair worn only after a change on stage. The face is painted for the first one."""
    data = json.loads(rig.read_text(encoding="utf-8"))
    materials = json.loads((rig.parent / "materials.json").read_text(encoding="utf-8"))
    bones, costume = data["bones"], data["meshes"][0]["prefab"].split("_")[2:4]
    own = {key: value for key, value in materials.items() if "_".join(costume).lower() in key.lower()}
    springs = rig.parent / "cloth.json"  # Written by the exporter, see KINDS.
    loose, solids = swinging(bones, json.loads(springs.read_text(encoding="utf-8")), kinds) if springs.is_file() else ([], [])
    meshes, swaps = {}, {}
    for record in data["meshes"]:
        name, prefab = record["name"], record["prefab"]
        if prefab.startswith(("m_acce_8", "m_acce_9")) and name.startswith("M_"):
            # A costume's own make-up: another face, or only another picture for lashes and eyes.
            swaps[name] = record["mats"][0]
            if name != "M_face":
                continue
            name, prefab = "face_close", "m_head"
        while name in meshes and name != "face_close":
            name += "@"  # Dress and hair may both have an "opacity".
        meshes[name] = (prefab, Mesh({**record, "name": name}))
    pictures, body, hair, face = Pictures(textures, materials), [], [], []
    for name, (prefab, mesh) in meshes.items():
        if name in SPARE or name.split("@")[0] in without or name.startswith("M_"):
            continue  # Named like a material, a mesh is only there to carry it.
        given = mesh.given and [mesh.given[min(i, len(mesh.given) - 1)] for i in range(len(mesh.parts))]
        if prefab.startswith("m_dress"):
            hang(mesh, bones, {item["bone"] for item in loose})
            body.append((mesh, given or [cloth(name, own)] * len(mesh.parts)))
        elif prefab.startswith(("m_hair", "m_acce")):
            hair.append((mesh, given or ["M_hair_00"] * len(mesh.parts)))
        elif name in FACE:
            own_material = mesh.given[0] if mesh.given else FACE[name]
            face.append((mesh, [swaps.get(FACE[name], own_material)]))
        elif name in HOLES:
            behind, material = HOLES[name]
            source = meshes[behind][1]
            if name == "mouth_hole":  # Laid out over the mouth as it is when wide open.
                wide = (mesh.pos + mesh.shapes["A"])[:, :2]
                mesh.uv = (wide - wide.min(0)) / np.ptp(wide, axis=0)
            else:
                mesh.uv = look_through(mesh, source)
            mesh.pos = mesh.pos + np.array([0, 0, LIFT])
            face.append((mesh, [swaps.get(material, material)]))
    # Nose and lips would throw hard little shadows. Light the face as one round shape.
    front = meshes["face_close"][1].pos
    middle = np.array([0, (front[:, 1].min() + front[:, 1].max()) / 2, front[:, 2].min()])
    for mesh, _ in face:
        away = (mesh.pos - middle) * [1, .6, 1]
        mesh.nrm = away / np.linalg.norm(away, axis=1, keepdims=True)
    skin = np.asarray(pictures.open(materials["M_face"]["tex"]["_MainTex"]["tex"]))[..., :3].reshape(-1, 3)
    skin = np.median(skin, axis=0)
    body_skin = next((name for _, given in body for name in given if "_skin_" in name), None)
    if body_skin:  # All bodies are painted in the same pale tone, also those with a picture of their own.
        common = np.asarray(pictures.open(materials[body_skin]["tex"]["_MainTex"]["tex"]))[..., :3].reshape(-1, 3)
        pictures.tan = skin / np.median(common, axis=0)
    strands = [mesh for mesh, given in hair if "hair" in given[0] and not any(mesh is meshes[name][1] for name in meshes if (meshes[name][0].lower(), name.rstrip("@").lower()) in later)]
    pictures.fringe = fringe_shadow(meshes["face_close"][1], strands)
    crown = np.concatenate([mesh.pos for mesh in strands])
    pictures.ring = [0, round(float(middle[1]) + .02, 4), round(float((crown[:, 2].min() + front[:, 2].max()) / 2), 4)]
    around = rig.parent / "ring.json"
    if around.is_file():
        about = json.loads(around.read_text(encoding="utf-8"))
        head = world(bones, next(i for i, bone in enumerate(bones) if bone["name"] == "Head"))
        x, y, z = (head @ [*about["offset"], 1])[:3]
        pictures.halo = {**about, "at": [round(-float(x), 5), round(float(y), 5), round(float(z), 5)], "radius": round(about["radius"], 4), "tilt": round(about["tilt"], 3)}
    return argparse.Namespace(bones=bones, meshes=meshes, materials=materials, loose=loose, solids=solids, pictures=pictures, body=body, hair=hair, face=face, skin=skin)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("rig", type=Path)
    parser.add_argument("textures", type=Path)
    parser.add_argument("id")
    parser.add_argument("--name", required=True)
    parser.add_argument("--name-zh")
    parser.add_argument("--color")
    parser.add_argument("--order", type=int, default=2001)
    parser.add_argument("--height", type=float, help="how tall against the body all idols share, for the portrait")
    parser.add_argument("--rest", default="", help="blend shapes of the calm face, as NAME=WEIGHT,NAME")
    parser.add_argument("--cheer", default=CHEER, help="blend shapes of the excited face")
    parser.add_argument("--without", default="", help="meshes to leave out, separated by commas")
    args = parser.parse_args()
    parts = sort(args.rig, args.textures, args.without.split(","))
    # Not every face has every expression.
    known = {name for mesh, _ in parts.face for name in mesh.shapes}
    args.cheer, args.rest = (",".join(item for item in text.split(",") if item.split("=")[0] in known) for text in (args.cheer, args.rest))
    with tempfile.TemporaryDirectory() as folder:
        for kind, chosen in (("body", parts.body), ("hair", parts.hair), ("face", parts.face)):
            write(Path(folder) / f"{args.id}_{kind}", parts.bones, chosen, kind, parts.pictures, parts.skin)
        fan_cloth.write_loose(Path(folder), parts.loose, parts.solids)
        importer = script("import-fan-model")
        importer.build(argparse.Namespace(source=Path(folder), id=args.id, body=None, hair=None, face=None, name=args.name,
                                          name_zh=args.name_zh, color=args.color, group="shiny", type=None, height=args.height, order=args.order, blink=BLINK,
                                          rest=args.rest or "mouth_open=0", cheer=args.cheer, texture_size=1024), parser.error)
        importer.refresh_index()


if __name__ == "__main__":
    main()
