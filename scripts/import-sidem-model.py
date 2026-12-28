#!/usr/bin/env python3
"""Turn a character bundle of SideM LIVE ON ST@GE! into an audience avatar for this machine.

    python3 -B scripts/import-sidem-model.py ch001_00_touma_l_1p000_00.unity3d touma \\
        --name 天ヶ瀬冬馬 --color '#0d386d'

One file holds a whole character in one costume. The faces have no blend shapes: small
bones move the lids and lips, so closed eyes and an open mouth are taken from the facial
animations in the same file. Needs numpy, Pillow and UnityPy. Only reads the bundle: use
files you already have, and keep the result to yourself, see import-fan-model.py.
"""

import argparse
import importlib.util
import json
import re
import sys
import tempfile
from pathlib import Path

import numpy as np
import UnityPy
from PIL import Image
from UnityPy.helpers.MeshHelper import MeshHandler

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fan_cloth  # noqa: E402

BONES = {"j_hip": "Hips", "j_waist": "Spine", "j_spine_00": "Spine1", "j_spine_01": "Spine2", "j_neck": "Neck", "j_head": "Head"}
for s, side in (("L", "Left"), ("R", "Right")):
    for bone, name in (("collar", "Shoulder"), ("shoulder", "Arm"), ("ellbow", "ForeArm"), ("hand", "Hand"),
                       ("upleg", "UpLeg"), ("knee", "Leg"), ("foot", "Foot")):
        BONES[f"j_{s}_{bone}"] = side + name
    for bone, name in (("hito", "Index"), ("naka", "Middle"), ("kusu", "Ring"), ("ko", "Pinky"), ("oya", "Thumb")):
        for i in range(3):
            BONES[f"j_{s}_{bone}_0{i}"] = f"{side}Hand{name}{i + 1}"

# Outlines are drawn here. Sweat, blushes and other lights in the eyes come and go on stage.
SPARE = re.compile(r"line$|^g_(ase|cheek|shy|grin|great|closeeye)|h[igh]*light_?0?2$")
GLINT = re.compile("h[igh]*light")
FACE = re.compile(r"^g_(face|shirome|eye(?!patch)|h[igh]*light|mayu|matsuge|miken|teeth|tooth|bero|ha(_|$))")
HAIR = re.compile(r"^g_(hair|incom)")
# What the loose bones carry, by name. Collars, ears of hoods and trouser legs stay still.
KINDS = (("hair", "hair|ribbon<j_hair|ribon"), ("sleeve", "sode|sleeve"), ("coat", "cloak|suso.*<j_hip|dress|loincloth"),
         ("ribbon", "himo|hachi|hati|scarf|tie|chief|cloth|ribbon|flower|chain|bandana|tail|hatEar|frill|munekazari|kneebelt"))
# The game has a ball or two for some. These round bodies do for everybody: from, to, radius.
SOLIDS = (("Hips", "Hips", .11), ("Spine1", "Spine2", .1), ("Spine2", "Neck", .08), ("Neck", "Head", .055), ("LeftUpLeg", "LeftLeg", .075), ("RightUpLeg", "RightLeg", .075))
LIDS, LIPS = re.compile("upper_eye|under_eye"), re.compile("mouth|tooth|bero")


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), Path(__file__).with_name(name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def matrix(t, r, s):
    x, y, z, w = np.array(r) / np.linalg.norm(r)
    out = np.eye(4)
    out[:3, :3] = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(s)
    out[:3, 3] = t
    return out


class Model:
    def __init__(self, path):
        self.objects = list(UnityPy.load(str(path)).objects)
        nodes = {o.path_id: o.read() for o in self.objects if o.type.name == "Transform"}
        names = {key: node.m_GameObject.read().m_Name for key, node in nodes.items()}
        # The file repeats the character for each little scene. The first import is the T pose.
        root = next(key for key, node in nodes.items() if not node.m_Father.path_id and names[key].startswith("fbx_"))
        self.ids, self.names, self.nodes, queue = {}, {}, {}, [(root, None)]
        while queue:
            key, parent = queue.pop(0)
            node, i = nodes[key], len(self.ids) + 1
            self.ids[key], self.names[i] = i, names[key]
            p, r, s = node.m_LocalPosition, node.m_LocalRotation, node.m_LocalScale
            self.nodes[i] = {"name": BONES.get(names[key], names[key]), "parent": parent,
                             "t": [p.x, p.y, p.z], "r": [r.x, r.y, r.z, r.w], "s": [s.x, s.y, s.z]}
            queue += [(child.path_id, i) for child in node.m_Children]
        self.by_name = {name: i for i, name in self.names.items()}

    def swinging(self):
        """The loose bones and the round parts of the body, for fan_cloth.py."""
        loose, seen = [], set()
        for o in self.objects:
            if o.type.name != "MonoBehaviour" or o.read().m_Script.read().m_ClassName != "OlClothBone":
                continue
            name = o.read().m_GameObject.read().m_Name
            if name in seen or name not in self.by_name:  # Every copy of the character has its own.
                continue
            seen.add(name)
            i = self.by_name[name]
            held = self.names[self.nodes[i]["parent"]]
            kind = next((kind for kind, known in KINDS if re.search(known, f"{name}<{held}")), None)
            tip = next((j for j, node in self.nodes.items() if node["parent"] == i), None)
            if kind and tip:
                loose.append({"bone": self.nodes[i]["name"], "tip": self.nodes[tip]["name"], "kind": kind, "limit": None, "radius": .01, "groups": 1})
        at = {node["name"]: self.world(i)[:3, 3].tolist() for i, node in self.nodes.items() if node["name"] in BONES.values()}
        return loose, [{"bone": a, "a": at[a], "b": at[b], "radius": radius, "group": 1} for a, b, radius in SOLIDS]

    def meshes(self):
        """The T pose's meshes, each with the picture its copies in the scenes wear."""
        found, pictures = [], {}
        for o in self.objects:
            if o.type.name == "SkinnedMeshRenderer":
                renderer = o.read()
                name = renderer.m_GameObject.read().m_Name
                if renderer.m_Bones and renderer.m_Bones[0].path_id in self.ids:
                    found.append((name, renderer))
                if name not in pictures:
                    saved = renderer.m_Materials[0].read().m_SavedProperties
                    pictures.update({name: t.m_Texture.read() for key, t in saved.m_TexEnvs if key == "_MainTex" and t.m_Texture.path_id})
        return [(name, Mesh(self, name, renderer, pictures[name])) for name, renderer in found if not SPARE.search(name)]

    def above(self, i):
        while i:
            yield self.names[i]
            i = self.nodes[i]["parent"]

    def world(self, i, pose=None):
        node = self.nodes[i]
        local = matrix(*((pose or {}).get(self.names[i]) or (node["t"], node["r"], node["s"])))
        return self.world(node["parent"], pose) @ local if node["parent"] else local

    def poses(self):
        """Every key of the facial animations, as places of the bones they move."""
        for o in self.objects:
            clip = o.type.name == "AnimationClip" and o.read()
            if not clip or "facial" not in clip.m_Name:
                continue
            tracks = {}
            for kind, curves, axes in (("t", clip.m_PositionCurves, "xyz"), ("r", clip.m_RotationCurves, "xyzw"), ("s", clip.m_ScaleCurves, "xyz")):
                for track in curves:
                    keys = track.curve.m_Curve
                    tracks.setdefault(track.path.split("/")[-1], {})[kind] = (
                        np.array([k.time for k in keys]), np.array([[getattr(k.value, a) for a in axes] for k in keys]))
            times = np.unique(np.concatenate([track[0] for bone in tracks.values() for track in bone.values()]).round(3))
            for now in times:
                pose = {}
                for name, bone in tracks.items():
                    if name in self.by_name:
                        node = self.nodes[self.by_name[name]]
                        pose[name] = tuple(np.array([np.interp(now, bone[k][0], bone[k][1][:, a]) for a in range(bone[k][1].shape[1])])
                                           if k in bone else node[k] for k in "trs")
                yield pose


class Mesh:
    def __init__(self, model, name, renderer, picture):
        self.picture, mesh = picture, renderer.m_Mesh.read()
        handler = MeshHandler(mesh)
        handler.process()
        count = handler.m_VertexCount
        self.pos, self.nrm, self.uv = (np.array(v, "f8").reshape(count, -1)[:, :n] for v, n in (
            (handler.m_Vertices, 3), (handler.m_Normals, 3), (handler.m_UV0, 2)))
        self.slots = np.array(handler.m_BoneIndices, "i8").reshape(count, -1)
        self.weights = np.array(handler.m_BoneWeights, "f8").reshape(count, -1) if handler.m_BoneWeights else (
            (np.arange(self.slots.shape[1]) == 0) * np.ones((count, 1)))
        self.bones = [model.ids[bone.path_id] for bone in renderer.m_Bones]
        self.binds = np.array([[[getattr(m, f"e{i}{j}") for j in range(4)] for i in range(4)] for m in mesh.m_BindPose])
        # Everybody's pieces have other names. For hats, glasses and the like the bones they
        # hang on tell where they belong.
        share = {"face": 0, "hair": 0, "body": 0}
        for slot, bone in enumerate(self.bones):
            above = set(model.above(bone))
            share["face" if "j_face" in above else "hair" if "j_head" in above else "body"] += self.weights[self.slots == slot].sum()
        self.kind = "face" if FACE.search(name) else "hair" if HAIR.search(name) else "body" if share["body"] > share["hair"] + share["face"] else "hair"
        self.faces = np.concatenate([np.array(part, "i8").reshape(-1, 3) for part in handler.get_triangles()])

    def placed(self, model, pose=None):
        skin = np.array([model.world(bone, pose) for bone in self.bones]) @ self.binds
        moved = np.einsum("vk,vkij->vij", self.weights, skin[self.slots])
        return np.einsum("vij,vj->vi", moved, np.c_[self.pos, np.ones(len(self.pos))])[:, :3]


def expressions(model, face):
    """How far closed eyes and an open mouth move each vertex, both starting from the calm face."""
    def height(pose, kind):
        return np.mean([model.world(i, pose)[1, 3] for name, i in model.by_name.items() if re.search(kind, name)])

    poses, found = list(model.poses()), {}
    if not poses:
        raise SystemExit("No facial animation in this file")
    eyes = [height(pose, "upper_eye0[234]") - height(pose, "under_eye") for pose in poses]
    lips = [height(pose, "upper_mouth") - height(pose, "under_mouth") for pose in poses]
    print(f"{len(poses)} poses, eyes {min(eyes) * 1e3:.1f} to {max(eyes) * 1e3:.1f} mm, mouth {min(lips) * 1e3:.1f} to {max(lips) * 1e3:.1f} mm")
    for name, pose, part in (("blink", poses[int(np.argmin(eyes))], LIDS), ("cheer", poses[int(np.argmax(lips))], LIPS)):
        found[name] = {bone: place for bone, place in pose.items() if part.search(bone)}
    calm = {key: mesh.placed(model) for key, mesh in face.items()}
    return {name: {key: mesh.placed(model, pose) - calm[key] for key, mesh in face.items()} for name, pose in found.items()}


def shade(image, skin, shadow):
    """The same picture in shade. Skin turns to the tone its painted shadows have."""
    colour = np.asarray(image.convert("RGB"), "f8") / 255
    size = np.linalg.norm(colour, axis=2, keepdims=True)
    away = np.linalg.norm(colour / np.maximum(size, 1e-3) - skin / np.linalg.norm(skin), axis=2, keepdims=True)
    like = np.clip(1.6 - away * 16, 0, 1) * np.clip(size * 2 - 1.2, 0, 1)
    return Image.fromarray(((colour * (like * shadow / skin + (1 - like) * [.76, .72, .76])) * 255).round().astype("u1"))


def tones(image):
    """The skin and the shadow painted on it: the two commonest colours of the face."""
    area = np.asarray(image.convert("RGB"))[:image.height // 2, :image.width // 2].reshape(-1, 3)
    colours, counts = np.unique(area // 4, axis=0, return_counts=True)
    warm = (colours[:, 0] > colours[:, 1]) & (colours[:, 1] > colours[:, 2]) & (colours[:, 0] > 35)
    order = np.argsort(-counts * warm)
    light, dark = sorted((colours[order[0]], next(colours[i] for i in order[1:] if np.abs(colours[i] - colours[order[0]]).sum() > 20)),
                         key=lambda c: -int(c.sum()))
    return (light * 4 + 2) / 255, (dark * 4 + 2) / 255


def write(out, model, meshes, kind, moves, tone):
    out.mkdir(parents=True)
    pos, nrm, uv, slots, weights, faces, parts, used, binds, names, materials = ([] for _ in range(11))
    start = first = 0
    wide = max(4, *(mesh.slots.shape[1] for mesh in meshes.values()))
    record = {}
    for name, mesh in meshes.items():
        pad = ((0, 0), (0, wide - mesh.slots.shape[1]))
        slots.append(np.pad(mesh.slots, pad) + len(used))
        weights.append(np.pad(mesh.weights, pad))
        used += mesh.bones
        binds.append(mesh.binds)
        normals = mesh.nrm
        if kind == "face":  # Nose and lips would throw hard little shadows. Light the face as one round shape.
            front = meshes["g_face"].pos
            away = (getattr(mesh, "seen", mesh.pos) - [0, (front[:, 1].min() + front[:, 1].max()) / 2, front[:, 2].min()]) * [1, .6, 1]
            normals = away / np.linalg.norm(away, axis=1, keepdims=True)
        pos.append(mesh.pos), nrm.append(normals), uv.append(mesh.uv)
        faces.append(mesh.faces.ravel() + start)
        parts.append([first, mesh.faces.size, 0])
        first += mesh.faces.size
        start += len(mesh.pos)
        picture = mesh.picture
        colour, dark = f"{picture.m_Name}_hir_col_alp", f"{picture.m_Name}_hir_sdw"  # Kept at full size by these endings.
        if not (out / f"{colour}.png").exists():
            image = picture.image.convert("RGB")
            image.save(out / f"{colour}.png")
            shade(image, *tone).save(out / f"{dark}.png")
        glint = kind == "face" and GLINT.search(name)  # Painted on black, added as light.
        # Only solid parts get an outline. A mesh that must not have one counts as cut out.
        cut = ["_ALPHATEST_ON"] if getattr(mesh, "unlined", False) else []
        record[name] = {"name": "eye_highlight" if glint else name[2:], "keywords": cut, "floats": {"_Cull": 2, "_DstBlend": 1 if glint else 0},
                        "tex": {"_BaseMap": {"tex": colour}, "_ShadeMap": {"tex": dark}}, "line": [.24, .15, .12] if kind != "body" else [.15, .11, .12]}
        materials.append(name)
    slots, weights, binds = np.concatenate(slots), np.concatenate(weights), np.concatenate(binds)
    # Some games paint how wide the outline is. It follows the mesh, not the round light of a face.
    edges = {"edge": np.concatenate([mesh.edge for mesh in meshes.values()]), "way": np.concatenate([mesh.nrm for mesh in meshes.values()])} if hasattr(mesh, "edge") else {}
    np.savez(out / "mesh.npz", **edges, pos=np.concatenate(pos), nrm=np.concatenate(nrm), uv0=np.concatenate(uv), bw=weights, bi=slots,
             bindpose=binds.transpose(0, 2, 1), idx=np.concatenate(faces))
    part = {"transforms": {str(i): node for i, node in model.nodes.items()}, "materials": record,
            "renderers": [{"mesh": "mesh", "node": None, "bones": used, "submeshes": parts, "materials": materials}]}
    if kind == "face":
        np.save(out / "face_bwi.npy", ((weights[:, :4] * 65535).round().astype("i8") << 16) | slots[:, :4])
        stored = {}
        for i, shape in enumerate(moves):
            move = np.concatenate([moves[shape][name] for name in meshes])
            hit = np.flatnonzero(np.abs(move).max(1) > 1e-6)
            stored[f"i{i}"], stored[f"position{i}"] = hit, move[hit]
        np.savez(out / "face_blendshapes.npz", **stored)
        part["face"] = {"bones": used, "bindposes": binds.tolist(), "names": list(moves)}
    (out / "model.json").write_text(json.dumps(part), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("bundle", type=Path)
    parser.add_argument("id")
    parser.add_argument("--name", required=True)
    parser.add_argument("--name-zh")
    parser.add_argument("--color")
    parser.add_argument("--order", type=int, default=3001)
    args = parser.parse_args()
    convert(args.bundle, args.id, args.name, args.name_zh, args.color, args.order, parser.error)
    script("import-fan-model").refresh_index()


def convert(bundle, name_id, japanese, chinese, colour, order, fail):
    model, body, hair, face = Model(bundle), {}, {}, {}
    for name, mesh in model.meshes():
        {"face": face, "hair": hair, "body": body}[mesh.kind][name] = mesh
    print("body:", *body, "| hair:", *hair, "| face:", *face)
    tone, moves = tones(face["g_face"].picture.image), expressions(model, face)
    with tempfile.TemporaryDirectory() as folder:
        for kind, meshes in (("body", body), ("hair", hair), ("face", face)):
            write(Path(folder) / f"{name_id}_{kind}", model, meshes, kind, moves, tone)
        fan_cloth.write_loose(Path(folder), *model.swinging())
        script("import-fan-model").build(argparse.Namespace(
            source=Path(folder), id=name_id, body=None, hair=None, face=None, name=japanese, name_zh=chinese, color=colour,
            group="sidem", type=None, order=order, blink="blink", rest="cheer=0", cheer="cheer", texture_size=1024), fail)


if __name__ == "__main__":
    main()
