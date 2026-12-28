#!/usr/bin/env python3
"""Unpack a Theater Days costume for scripts/import-fan-model.py.

    python3 -B scripts/export-mltd-model.py cb_ss001_001har.unity3d ch_ss001_001har.unity3d OUT

The first file is the body and the second the head that belongs to it. OUT gets
one *_body, *_hair and *_face folder. Needs numpy, Pillow and UnityPy. Only
reads the bundles: use files you already have, and keep the result to yourself.
"""

import argparse
import importlib.util
import json
import re
import sys
from pathlib import Path

import numpy as np
import UnityPy
from PIL import Image
from UnityPy.helpers.MeshHelper import MeshHandler

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fan_cloth  # noqa: E402

BONES = {"BASE": "Hips", "MUNE1": "Spine1", "MUNE2": "Spine2", "KUBI": "Neck", "ATAMA": "Head"}
for s, side in (("L", "Left"), ("R", "Right")):
    for bone, name in (("SAKOTSU", "Shoulder"), ("KATA", "Arm"), ("UDE", "ForeArm"), ("TE", "Hand"),
                       ("MOMO", "UpLeg"), ("HIZA", "Leg"), ("ASHI", "Foot")):
        BONES[f"{bone}_{s}"] = side + name
    for bone, name in (("HITO", "Index"), ("NAKA", "Middle"), ("KUSU", "Ring"), ("KO", "Pinky"), ("OYA", "Thumb")):
        for i in (1, 2, 3):  # Counted from the tip here, from the palm in Unity.
            BONES[f"{bone}{4 - i}_{s}"] = f"{side}Hand{name}{i}"

# Elbows, knees, hips and armpits have a bone that turns part of the way with
# the next joint, such as HIJI_L__rot_UDE_L__z50. Share its weight instead.
HELPER = re.compile(r".+__(?:slerp_(\w+?)__i(\d+)_x\d+|rot_(\w+?)__z(\d+))")


HEM = (.03, .07, .06)  # Metres above and below the hip joint, and across, over which that happens.


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), Path(__file__).with_name(name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Bundle:
    def __init__(self, path):
        self.objects = list(UnityPy.load(str(path)).objects)
        found = [(o.path_id, o.read()) for o in self.objects if o.type.name == "Transform"]
        self.ids = {path_id: i for i, (path_id, _) in enumerate(found, 1)}
        self.transforms, self.names = {}, {}
        for path_id, node in found:
            key, name = self.ids[path_id], node.m_GameObject.read().m_Name
            p, r, s = node.m_LocalPosition, node.m_LocalRotation, node.m_LocalScale
            self.names[key] = name
            self.transforms[key] = {
                "name": BONES.get(name, name), "parent": self.ids.get(node.m_Father.path_id),
                "t": [p.x, p.y, p.z], "r": [r.x, r.y, r.z, r.w], "s": [s.x, s.y, s.z]}
        # The body also holds a second, unused control rig with other names.
        self.by_name = {name: key for key, name in self.names.items() if name in BONES}
        self.swinging = set()  # The bones that springs move, see springs().

    def renderers(self):
        for o in self.objects:
            if o.type.name == "SkinnedMeshRenderer":
                yield o.read()


def matrices(poses):
    return np.array([[[getattr(m, f"e{i}{j}") for j in range(4)] for i in range(4)] for m in poses])


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def hangs(bundle, key):
    """Whether a bone is the pelvis or cloth that hangs from it."""
    while key and bundle.names[key] != "KOSHI":
        if bundle.names[key] in BONES or HELPER.fullmatch(bundle.names[key]):
            return False
        key = bundle.transforms[key]["parent"]
    return bool(key)


def swings(bundle, key):
    while key:
        if bundle.names[key] in bundle.swinging:
            return True
        key = bundle.transforms[key]["parent"]
    return False


# Fringes, tufts and small things sway too little to be worth a bone here.
STILL = re.compile("OPAI|hair_(mae|aho)|headphone|bracelet")


def clear(point, body, bundle):
    """How far a point lies outside a body, with everything in the T pose."""
    key = next(key for key, name in bundle.names.items() if name == body["bone"])
    reach = np.zeros(3)
    reach[body["axis"]] = body["length"] / 2
    middle = np.array([-body["offset"][0], *body["offset"][1:]])
    a, b = ((world(bundle, key) @ [*(middle + sign * reach), 1])[:3] for sign in (-1, 1))
    line = b - a
    near = a + line * np.clip((point - a) @ line / max(line @ line, 1e-9), 0, 1)
    return np.linalg.norm(point - near) - body["radius"]


def springs(*bundles):
    """All loose cloth and hair with the game's own numbers, for fan_cloth.py."""
    shapes, found, place, names = {}, [], {}, {}
    for bundle in bundles:
        for o in bundle.objects:
            if o.type.name != "TextAsset":
                continue
            bodies, bones = script("export-mltd-show").sway(o.read().m_Script)
            shapes.update({body["key"]: body for body in bodies})
            found += [(bundle, bone) for bone in bones if not STILL.search(bone["bone"])]
    after, bones, bodies = {}, [], []
    for bundle in bundles:
        for key, node in bundle.transforms.items():
            after.setdefault((bundle, node["parent"]), []).append(key)
    trunk = [key for key, body in shapes.items() if body["bone"] in ("MUNE1", "MUNE2", "KUBI") and body["kind"] in ("Capsule", "Sphere")]
    for bundle, bone in found:
        key = next((key for key, name in bundle.names.items() if name == bone["bone"]), None)
        # Now and then something lies right on the bone, and tells nothing about its way.
        ends = [end for end in after.get((bundle, key), []) if np.linalg.norm(world(bundle, end)[:3, 3] - world(bundle, key)[:3, 3]) > .001] if key else []
        if not ends:
            continue
        bundle.swinging.add(bone["bone"])
        depth, above = 0, key
        while above := bundle.transforms[above]["parent"]:
            depth += 1
        names[bone["bone"]] = depth
        hits, skirt = [], "skirt" in bone["bone"]
        # A head file only knows the head. Long hair also has to stay out of the back.
        wanted, tip = list(bone["hits"]), world(bundle, ends[0])[:3, 3]
        if bundle is bundles[-1]:
            wanted += [key for key in trunk if clear(tip, shapes[key], bundles[0]) > bone["radius"]]
        for hit in wanted:
            body = shapes.get(hit)
            if not body or body["kind"] == "Plane":
                continue
            if hit not in place:
                place[hit] = len(bodies)
                middle, reach = [-body["offset"][0], *body["offset"][1:]], [0, 0, 0]
                reach[body["axis"]] = max(body["length"] / 2, 0)
                ends_ = [[m + sign * r for m, r in zip(middle, reach)] for sign in (-1, 1)]
                bodies.append({"bone": BONES.get(body["bone"], body["bone"]), "from": ends_[0], "to": ends_[1], "radius": round(body["radius"], 3)})
            hits.append(place[hit])
        bones.append({"bone": bone["bone"], "tip": bundle.names[ends[0]], "stiffness": round(max(bone["stiff"], .003), 4), "drag": round(min(bone["drag"], .95), 3),
                      "gravity": round(-bone["gravity"], 5), "radius": round(bone["radius"], 3), "hits": hits,
                      "follow": round(bone["follow"], 3), "limit": round(min(bone["limit"], 30 if skirt else 75), 1)})
    return fan_cloth.arrange(bones, bodies, names.get)


def skinning(bundle, renderer, mesh, handler):
    """Weights per vertex, with the helper bones shared out between real joints."""
    count, bones = handler.m_VertexCount, [bundle.ids[b.path_id] for b in renderer.m_Bones]
    points = np.array(handler.m_Vertices, "f8").reshape(count, -1)
    slots = np.array(handler.m_BoneIndices, "i8").reshape(count, -1)
    weights = np.array(handler.m_BoneWeights, "f8").reshape(count, -1) if handler.m_BoneWeights else (np.arange(slots.shape[1]) == 0) * np.ones((count, 1))
    binds = list(matrices(mesh.m_BindPose))

    def share(target, part):
        """Move part of the weights to another bone."""
        nonlocal slots, weights
        # Everything is stored in the T pose, so any bone may carry the vertex
        # as long as its bind matrix is the inverse of its place in that pose.
        if target not in bones:
            bones.append(target)
            binds.append(np.linalg.inv(world(bundle, target)))
        slots, weights = np.c_[slots, np.full_like(slots, bones.index(target))], np.c_[weights - part, part]

    for slot, bone in enumerate(list(bones)):
        match = HELPER.fullmatch(bundle.names[bone])
        target = match and bundle.by_name.get(match[1] or match[3])
        if target:
            share(target, np.where(slots == slot, weights * int(match[2] or match[4]) / 100, 0))

    # Springs hold the skirt off the legs. What has none follows the nearer thigh.
    loose = [slot for slot, bone in enumerate(bones) if hangs(bundle, bone) and not swings(bundle, bone)]
    if loose:
        thighs = [bundle.by_name[name] for name in ("MOMO_L", "MOMO_R")]
        left, right = (world(bundle, thigh)[:3, 3] for thigh in thighs)
        legs = np.isin(slots, [bones.index(thigh) for thigh in thighs if thigh in bones])
        cloth = np.isin(slots, loose) & ((weights * legs).sum(1, keepdims=True) < .01)
        low = smooth((left[1] + HEM[0] - points[:, 1]) / (HEM[0] + HEM[1]))
        side = smooth(.5 + (points[:, 0] - (left[0] + right[0]) / 2) / np.sign(right[0] - left[0]) / HEM[2])
        for thigh, amount in zip(thighs, (low * (1 - side), low * side / np.maximum(1 - low * (1 - side), 1e-9))):
            share(thigh, np.where(cloth, weights * amount[:, None], 0))
            cloth = np.c_[cloth, np.zeros_like(cloth)]
    total = np.zeros((count, len(bones)))
    np.add.at(total, (np.arange(count)[:, None], slots), weights)
    top = np.argsort(-total, axis=1)[:, :8]
    return bones, np.array(binds), top, np.take_along_axis(total, top, axis=1)


def world(bundle, key):
    node = bundle.transforms[key]
    x, y, z, w = node["r"]
    local = np.eye(4)
    local[:3, :3] = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(node["s"])
    local[:3, 3] = node["t"]
    return world(bundle, node["parent"]) @ local if node["parent"] else local


def material(source, out, kind):
    """Save the picture and the darker tone the game multiplies it with in shade."""
    saved = source.m_SavedProperties
    pictures = {name: t.m_Texture.read() for name, t in saved.m_TexEnvs if t.m_Texture.path_id and name in ("_MainTex", "_SubTex")}
    main, colours, floats = pictures["_MainTex"], dict(saved.m_Colors), dict(saved.m_Floats)
    image = main.image.convert("RGBA")
    shader = source.m_Shader.read().m_ParsedForm.m_Name
    if shader.endswith("CharEye") and "_SubTex" in pictures:  # The glint is a second layer.
        image = Image.alpha_composite(image, pictures["_SubTex"].image.convert("RGBA").resize(image.size))
    tint = colours.get("_AmbientColor")
    tint = np.array([tint.r, tint.g, tint.b, 1]) if tint else np.ones(4)
    shade = Image.fromarray((np.asarray(image) * tint).round().astype("u1"), "RGBA")
    # import-fan-model.py keeps clothes and hair at full size by these endings.
    # Materials that share a picture share its files, one shade for each tone.
    colour, dark = {"body": ("_bdy_col", "_bdy_sdw"), "hair": ("_hir_col_alp", "_hir_sdw")}.get(kind, ("_col", "_sdw"))
    tone = "".join(f"{round(v * 255):02x}" for v in tint[:3])
    colour, dark = main.m_Name + colour, f"{main.m_Name}_{tone}{dark}"
    image.save(out / f"{colour}.png")
    shade.save(out / f"{dark}.png")
    # Lace, sheer cloth and glasses. Avatars have no blending, so half-clear
    # parts are either kept or cut away.
    clear = shader.endswith(("CutOff", "Alpha")) or shader.endswith("NoOutline") and image.getchannel("A").getextrema()[0] < 128
    return {"name": source.m_Name.removesuffix("_m"), "keywords": ["_ALPHATEST_ON"] if clear else [],
            "floats": {"_Cull": floats.get("_CullMode", 2)},
            "tex": {"_BaseMap": {"tex": colour}, "_ShadeMap": {"tex": dark}}}


def expressions(mesh, out):
    """Both eyes closed and an open mouth, under the names the importer looks for."""
    shapes, moves = mesh.m_Shapes, {}
    for channel in shapes.channels:
        shape = shapes.shapes[channel.frameIndex + channel.frameCount - 1]
        moves[channel.name.split(".")[-1]] = {
            v.index: np.array([v.vertex.x, v.vertex.y, v.vertex.z])
            for v in shapes.vertices[shape.firstVertex:shape.firstVertex + shape.vertexCount]}
    names, arrays = {"b_eye.eye_001": ("E_metoji_l", "E_metoji_r"), "b_mouth.mouth_001": ("M_a",)}, {}
    for i, sources in enumerate(names.values()):
        total = {}
        for source in sources:
            for index, move in moves[source].items():
                total[index] = total.get(index, 0) + move
        arrays[f"i{i}"] = np.array(list(total), int)
        arrays[f"position{i}"] = np.array(list(total.values())).reshape(-1, 3)
    np.savez(out / "face_blendshapes.npz", **arrays)
    return list(names)


def export(bundle, renderers, out, kind):
    out.mkdir(parents=True, exist_ok=True)
    part = {"transforms": bundle.transforms, "renderers": [], "materials": {}}
    for renderer in renderers:
        mesh = renderer.m_Mesh.read()
        handler = MeshHandler(mesh)
        handler.process()
        count = handler.m_VertexCount
        bones, binds, slots, weights = skinning(bundle, renderer, mesh, handler)
        name, faces, submeshes, materials = f"mesh{len(part['renderers'])}", [], [], []
        for i, triangles in enumerate(handler.get_triangles()):
            source = renderer.m_Materials[min(i, len(renderer.m_Materials) - 1)].read()
            if source.m_Name not in part["materials"]:
                part["materials"][source.m_Name] = material(source, out, kind)
            triangles = np.array(triangles, "i8").ravel()
            submeshes.append([sum(map(len, faces)), len(triangles), 0])
            faces.append(triangles)
            materials.append(source.m_Name)
        np.savez(out / f"{name}.npz", pos=np.array(handler.m_Vertices, "f8").reshape(count, -1)[:, :3],
                 nrm=np.array(handler.m_Normals, "f8").reshape(count, -1)[:, :3], uv0=np.array(handler.m_UV0, "f8").reshape(count, -1),
                 bw=weights, bi=slots, bindpose=binds.transpose(0, 2, 1), idx=np.concatenate(faces))
        part["renderers"].append({"mesh": name, "node": None, "bones": bones, "submeshes": submeshes, "materials": materials})
        if kind == "face":
            four = [np.pad(value[:, :4], ((0, 0), (0, max(4 - value.shape[1], 0)))) for value in (weights, slots)]
            packed = ((four[0] * 65535).round().astype("i8") << 16) | four[1]
            np.save(out / "face_bwi.npy", packed)
            part["face"] = {"bones": bones, "bindposes": binds.tolist(), "names": expressions(mesh, out)}
        print(f"{out.name}: {mesh.m_Name}, {count} vertices, {len(bones)} bones")
    (out / "model.json").write_text(json.dumps(part, ensure_ascii=False), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("body", type=Path, help="cb_*.unity3d")
    parser.add_argument("head", type=Path, help="ch_*.unity3d")
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    unpack(args.body, args.head, args.out)


def unpack(body_file, head_file, out):
    body, head = Bundle(body_file), Bundle(head_file)
    loose = springs(body, head)
    name, meshes = body_file.stem.removeprefix("cb_"), list(head.renderers())
    face = [r for r in meshes if r.m_Mesh.read().m_Shapes.channels]
    if len(face) != 1:
        raise SystemExit(f"Expected one face with expressions, found {len(face)}")
    export(body, body.renderers(), out / f"{name}_body", "body")
    export(head, [r for r in meshes if r is not face[0]], out / f"{name}_hair", "hair")
    export(head, face, out / f"{name}_face", "face")
    fan_cloth.write(out, loose)


if __name__ == "__main__":
    main()
