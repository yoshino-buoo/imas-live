#!/usr/bin/env python3
"""Turn an idol of Starlight Stage into an audience avatar for this machine.

    python3 -B scripts/import-cgss-model.py FOLDER 262 yoshino --build 1_0_3 --type passion \\
        --name 依田芳乃 --color '#c7bab4'

FOLDER holds the game's files under their own names. The head, the body and their pictures
are files of their own. Bodies come in several builds, --build is HEIGHT_WEIGHT_BUST of
the idol. Everybody starts in costume 0001. As in SideM, small bones move the face, so
closed eyes and an open mouth are taken from the animations beside the head.
Hair, skirts and sleeves swing on the page if FOLDER also has 3d_chara_body_COSTUME, with
the game's numbers for them. Needs numpy, Pillow, UnityPy and lz4. Only reads the files: use
files you already have, and keep the result to yourself, see import-fan-model.py.
"""

import argparse
import importlib.util
import re
import struct
import tempfile
import zlib
from pathlib import Path
from types import SimpleNamespace

import lz4.block
import numpy as np
import UnityPy
from UnityPy.helpers.MeshHelper import MeshHandler

BONES = {"Hip": "Hips", "Waist": "Spine", "Chest": "Spine2", "Neck": "Neck", "Head": "Head"}
for s, side in (("L", "Left"), ("R", "Right")):
    for bone, name in (("Shoulder", "Shoulder"), ("Arm", "Arm"), ("Elbow", "ForeArm"), ("Wrist", "Hand"),
                       ("Thigh", "UpLeg"), ("Knee", "Leg"), ("Ankle", "Foot")):
        BONES[f"{bone}_{s}"] = side + name
    for bone, name in (("Iindex", "Index"), ("Index", "Index"), ("Middle", "Middle"), ("Ring", "Ring"), ("Pinky", "Pinky"), ("Thumb", "Thumb")):
        for i in (1, 2, 3):  # The first one really is spelled Iindex.
            BONES[f"{bone}_0{i}_{s}"] = f"{side}Hand{name}{i}"

TYPES = ("cute", "cool", "passion")
FACE = re.compile("^(Eye|Mouth|Tooth|Nose|Cheek)")
LIPS = re.compile("^(Mouth|Tooth)")
PARKED = .05  # Metres. What a blink moves further than this was out of sight before.
SKIRT = re.compile("^Sp_Hi_")
NOT_LOOSE = re.compile("Bust")  # Flesh, which the avatar has no use for.
HEM = (.03, .07, .06)  # As in export-mltd-model.py: how a skirt is shared between the thighs.


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), Path(__file__).with_name(name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


sidem = script("import-sidem-model")


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def load(path):
    """The objects of a file, which may still be packed the way the game downloads it."""
    data = path.read_bytes()
    if not data.startswith(b"Unity"):
        data = lz4.block.decompress(data[16:], uncompressed_size=struct.unpack_from("<I", data, 4)[0])
    return list(UnityPy.load(data).objects)


def pictures(objects):
    """The painted pictures of a file by name, without its masks."""
    found = [o.read() for o in objects if o.type.name == "Texture2D"]
    return {t.m_Name: SimpleNamespace(m_Name=t.m_Name, image=t.image) for t in found if t.m_Name.endswith("_hq")}


class Model:
    """The bones of the body with those of the head put on its neck."""
    above, world = sidem.Model.above, sidem.Model.world

    def __init__(self, body, head):
        self.ids, self.names, self.nodes, self.by_name = {}, {}, {}, {}
        for objects in (body, head):
            nodes = {o.path_id: o.read() for o in objects if o.type.name == "Transform"}
            names = {key: node.m_GameObject.read().m_Name for key, node in nodes.items()}
            # The head comes with places for sweat, a tree of their own.
            queue = [(key, None) for key, node in nodes.items() if not node.m_Father.path_id and names[key].startswith("md_")]
            while queue:
                key, parent = queue.pop(0)
                node, name = nodes[key], names[key]
                # Neck and head are in both files. The head's own lie elsewhere and only carry it.
                if objects is head and name in self.by_name and name in ("Neck", "Head"):
                    i = self.by_name[name]
                else:
                    i = len(self.names) + 1
                    self.names[i] = name
                    p, r, s = node.m_LocalPosition, node.m_LocalRotation, node.m_LocalScale
                    self.nodes[i] = {"name": BONES.get(name, name) if objects is body else name, "parent": parent,
                                     "t": [p.x, p.y, p.z], "r": [r.x, r.y, r.z, r.w], "s": [s.x, s.y, s.z]}
                    self.by_name.setdefault(name, i)
                self.ids[id(objects), key] = i
                queue += [(child.path_id, i) for child in node.m_Children]


class Mesh:
    placed = sidem.Mesh.placed

    def __init__(self, model, objects, wanted):
        renderer = next(r for r in (o.read() for o in objects if o.type.name == "SkinnedMeshRenderer") if r.m_Mesh.read().m_Name == wanted)
        source = renderer.m_Mesh.read()
        handler = MeshHandler(source)
        handler.process()
        count = handler.m_VertexCount
        self.pos, self.nrm, self.uv = (np.array(v, "f8").reshape(count, -1)[:, :n] for v, n in (
            (handler.m_Vertices, 3), (handler.m_Normals, 3), (handler.m_UV0, 2)))
        # Painted for the outline: how wide it is (red) and how far it stays in front (green).
        self.edge = np.array(handler.m_Colors, "f8").reshape(count, -1)[:, :2] / 255
        self.slots = np.array(handler.m_BoneIndices, "i8").reshape(count, -1)
        self.weights = np.array(handler.m_BoneWeights, "f8").reshape(count, -1)
        self.bones = [model.ids[id(objects), bone.path_id] for bone in renderer.m_Bones]
        self.binds = np.array([[[getattr(m, f"e{i}{j}") for j in range(4)] for i in range(4)] for m in source.m_BindPose])
        self.parts = [np.array(part, "i8").reshape(-1, 3) for part in handler.get_triangles()]
        self.materials = [slot.read().m_Name for slot in renderer.m_Materials]
        self.faces = np.concatenate(self.parts)

    def piece(self, faces, image, unlined=False):
        """Some of the triangles as a mesh of its own."""
        used, flat = np.unique(faces, return_inverse=True)
        out = object.__new__(Mesh)
        out.pos, out.nrm, out.uv, out.slots, out.weights, out.edge = (v[used] for v in (self.pos, self.nrm, self.uv, self.slots, self.weights, self.edge))
        out.bones, out.binds, out.faces, out.picture, out.unlined = self.bones, self.binds, flat.reshape(-1, 3), image, unlined
        return out


def islands(mesh, faces):
    """Which patch of the picture each triangle belongs to."""
    _, same = np.unique(np.c_[mesh.pos, mesh.uv].round(5), axis=0, return_inverse=True)
    faces, label = same.ravel()[faces], np.arange(same.max() + 1)
    while True:
        after = label.copy()
        np.minimum.at(after, faces.ravel(), np.repeat(label[faces].min(1), 3))
        after = after[after]
        if (after == label).all():
            return label[faces[:, 0]]
        label = after


def colours(image, uv):
    height, width = image.shape[:2]
    return image[((1 - uv[:, 1] % 1) * height).astype(int).clip(0, height - 1), (uv[:, 0] % 1 * width).astype(int).clip(0, width - 1)]


def divide(model, mesh, solid, image):
    """Face and hair are one mesh with one picture. Tell them apart by bones and by colour.

    Returns the skin, what moves in it, the hair and the two tones the skin is painted in."""
    pixels = np.asarray(image.image.convert("RGB"), "f8") / 255
    moved = np.array([bool(FACE.match(model.names[bone])) for bone in mesh.bones])
    pull = (mesh.weights * moved[mesh.slots]).sum(1)
    patch = islands(mesh, solid)
    patches = {key: solid[patch == key] for key in np.unique(patch)}
    front = max(patches.values(), key=lambda faces: pull[np.unique(faces)].sum())
    shown = np.unique(front)
    points = mesh.pos[shown]
    nose = np.linalg.inv(mesh.binds[[model.names[bone] for bone in mesh.bones].index("Nose")])[:3, 3]
    light = np.median(colours(pixels, mesh.uv[shown[np.linalg.norm(points - nose, axis=1) < .03]]), axis=0)
    dark = np.median(colours(pixels, mesh.uv[shown[points[:, 2] < np.quantile(points[:, 2], .15)]]), axis=0)

    def skin(faces):
        used = np.unique(faces)
        return pull[used].mean() > .1 or np.abs(np.median(colours(pixels, mesh.uv[used]), axis=0) - dark).max() < .03

    face = {key: skin(faces) for key, faces in patches.items()}
    mine = np.array([face[key] for key in patch])
    # Lids and lips fold when they close. An outline would show through as dark thorns.
    folds = mine & (pull[solid].max(1) > .05)
    return solid[mine & ~folds], solid[folds], solid[~mine], (light, dark)


def behind(mesh, faces):
    """Which triangles are the backs of ribbons and lace: they are lit like their fronts."""
    a, b, c = mesh.pos[faces].transpose(1, 0, 2)
    flat = np.cross(b - a, c - a)
    flat /= np.maximum(np.linalg.norm(flat, axis=1, keepdims=True), 1e-12)
    facing = np.einsum("fj,fvj->fv", flat, mesh.nrm[faces])
    return (facing * np.sign(facing.sum())).min(1) < 0


def backs(meshes):
    """Take the backs of ribbons and lace out of the outline.

    An outline would grow through the front and cover it."""
    found = {}
    for name, mesh in meshes.items():
        away = behind(mesh, mesh.faces)
        if away.any() and not away.all():
            found[name] = mesh.piece(mesh.faces[~away], mesh.picture)
            found[f"{name}_back"] = mesh.piece(mesh.faces[away], mesh.picture, unlined=True)
        else:
            found[name] = mesh
    return found


def loosen(model, mesh, swings):
    """Springs hold the skirt off the legs. What has none follows the nearer thigh."""
    cloth = np.array([bool(SKIRT.match(model.names[bone])) and not swings & set(model.above(bone)) for bone in mesh.bones])
    amount = (mesh.weights * cloth[mesh.slots]).sum(1)
    thighs = [model.by_name["Thigh_L"], model.by_name["Thigh_R"]]
    left, right = (model.world(thigh)[:3, 3] for thigh in thighs)
    low = smooth((left[1] + HEM[0] - mesh.pos[:, 1]) / (HEM[0] + HEM[1])) * amount
    side = smooth(.5 + (mesh.pos[:, 0] - (left[0] + right[0]) / 2) / np.sign(right[0] - left[0]) / HEM[2])
    keep = np.where(cloth[mesh.slots], (1 - low / np.maximum(amount, 1e-9))[:, None], 1)
    slots = [mesh.bones.index(thigh) for thigh in thighs]
    mesh.weights = np.c_[mesh.weights * keep, low * (1 - side), low * side]
    mesh.slots = np.c_[mesh.slots, np.tile(slots, (len(low), 1))]


def swinging(model, objects, head):
    """All loose cloth and hair with the game's own numbers for how it swings, and the body it lies on."""
    about = [o.read_typetree() for o in [*objects, *head] if o.type.name == "MonoBehaviour"]
    # Many bones name shapes that are nowhere, often by an added mark: switched off, not lost.
    known = {body["_collisionName"]: body for part in about for body in part.get("_dataList", ()) if body["_targetObjectName"].split("/")[-1] in model.by_name}
    after = {}
    for i, node in model.nodes.items():
        after.setdefault(node["parent"], []).append(model.names[i])
    bones, bodies = {}, []  # A few are listed twice. The later one has the last word.
    for first in [first for part in about for first in part.get("_elements", ())]:
        for bone in [first, *first["_childElements"]]:
            name = bone["_boneName"]
            # The last bone of a strand only marks its end. If cloth hangs on it, it follows the one before.
            tip = not NOT_LOOSE.search(name) and name in model.by_name and after.get(model.by_name[name])
            if tip:
                bones[name] = {"bone": name, "tip": tip[0], "stiffness": round(bone["_stiffnessForce"], 4), "drag": round(bone["_dragForce"], 3),
                              "gravity": round(bone["_gravity"], 4), "radius": round(bone["_collisionRadius"], 3), "hits": bone["_collisionNameList"]}
    bones = list(bones.values())
    names = sorted({name for bone in bones for name in bone["hits"]} & set(known))
    for body in (known[name] for name in names):
        place, end = ([body[key][axis] for axis in "xyz"] for key in ("_offset", "_offset2"))
        target = body["_targetObjectName"].split("/")[-1]
        bodies.append({"bone": BONES.get(target, target), "from": place, "to": end if body["_type"] == 2 else place, "radius": round(body["_radius"], 3)})
    bones.sort(key=lambda bone: len(list(model.above(model.by_name[bone["bone"]]))))  # From the root out.
    for bone in bones:
        bone["hits"] = [names.index(name) for name in bone["hits"] if name in known]
    return {"bones": bones, "bodies": bodies}


def poses(model, objects, sets=("00",)):
    """The faces that come with the head, by name, as places of the bones they move.

    The ones for all days end in 00. Songs also ask for special ones: name their sets, and
    these keep their numbers. Some heads call every animation Take 001. The controller's states tell them apart: its
    eyeL_close00 plays the one that is elsewhere named an_chr0101_1001_face00_eyeL_close."""
    def paths(i):
        above = [model.names[i]]
        while model.names[i] != "Neck":
            i = model.nodes[i]["parent"]
            above.append(model.names[i])
        return "/".join(["Position", *above[::-1]])

    head = model.by_name["Head"]
    known = {zlib.crc32(paths(i).encode()): name for i, name in model.names.items() if model.nodes[i]["parent"] == head}
    clips, found = {o.path_id: o for o in objects if o.type.name == "AnimationClip"}, {}
    control = next(o.read_typetree() for o in objects if o.type.name == "AnimatorController")
    names, played = dict(control["m_TOS"]), {}
    for machine in control["m_Controller"]["m_StateMachineArray"]:
        for state in machine["data"]["m_StateConstantArray"]:
            for tree in state["data"]["m_BlendTreeConstantArray"]:
                for node in tree["data"]["m_NodeArray"]:
                    clip = control["m_AnimationClips"][node["data"]["m_ClipID"]]["m_PathID"]
                    played[names[state["data"]["m_NameID"]]] = clip
    for name, key in played.items():
        if not name.endswith(tuple(sets)):
            continue
        clip, pose, at = clips[key].read(), {}, 0
        values = clip.m_MuscleClip.m_Clip.data.m_ConstantClip.data  # Nothing in them moves.
        for binding in clip.m_ClipBindingConstant.genericBindings:
            size = {1: 3, 2: 4, 3: 3}[binding.attribute]
            if binding.path in known:
                pose.setdefault(known[binding.path], {})[binding.attribute] = values[at:at + size]
            at += size
        if at != len(values):
            raise SystemExit(f"{clip.m_Name} has {len(values)} values instead of {at}")
        found[name.removesuffix("00")] = {name: tuple(np.array(place.get(k, model.nodes[model.by_name[name]][axis]))
                                                           for k, axis in ((1, "t"), (2, "r"), (3, "s"))) for name, place in pose.items()}
    return found


def expressions(model, objects, meshes):
    """How far the calm face, closed eyes and an excited mouth move each vertex."""
    known = poses(model, objects)
    calm = known["eyeL_open"] | known["eyeR_open"] | known["mouth_laugh"]  # A smile with closed lips.
    shut = calm | known["eyeL_close"] | known["eyeR_close"]
    loud = calm | {bone: place for bone, place in known["mouth_a"].items() if LIPS.match(bone)}
    still = {key: mesh.placed(model) for key, mesh in meshes.items()}
    rest, blink, cheer = ({key: mesh.placed(model, pose) - still[key] for key, mesh in meshes.items()} for pose in (calm, shut, loud))
    return {"calm": rest, "blink": {key: blink[key] - rest[key] for key in rest}, "cheer": cheer}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path)
    parser.add_argument("number", type=int, help="the game's number for the idol")
    parser.add_argument("id")
    parser.add_argument("--build", help="HEIGHT_WEIGHT_BUST, for the common costumes")
    parser.add_argument("--skin", type=int, default=0)
    parser.add_argument("--type", required=True, choices=TYPES)
    parser.add_argument("--costume", default="0001")
    parser.add_argument("--ribbon", type=int, default=0, help="colours of the plain head, for costumes without a head of their own")
    parser.add_argument("--name", required=True)
    parser.add_argument("--name-zh")
    parser.add_argument("--color")
    parser.add_argument("--order", type=int, default=4001)
    args = parser.parse_args()
    convert(args, parser.error)
    script("import-fan-model").refresh_index()


def convert(args, fail):
    def find(*names):
        for name in names:
            if (path := args.folder / f"{name}.unity3d").is_file():
                return load(path)
        fail(f"no {' or '.join(names)} in {args.folder}" + ("" if args.build else ", common costumes need --build"))

    # A costume of one's own fits only its owner. Common ones come in every build.
    number, bust = f"{args.number:04}", (args.build or "__").split("_")[2]
    # They are painted for each type (or once for all as type 3), some again for each idol,
    # and a few have variants, such as 0042:10.
    costume, _, variant = args.costume.partition(":")
    painted, tail = f"{costume}_{args.skin}_{bust}", variant and f"_{variant}"
    kind = TYPES.index(args.type)
    head = find(f"3d_chara_head_{number}_{costume}_hq", f"3d_chara_head_{number}_hq")
    body = find(f"3d_md_body{costume}_hq", f"3d_md_body{costume}_{args.build}{tail}_hq")
    dress = find(f"3d_tx_body{costume}_hq", f"3d_tx_body{painted}_{kind}_{args.number}_hq", f"3d_tx_body{painted}_{kind}{tail}_hq", f"3d_tx_body{painted}_3{tail}_hq")
    own = any(o.type.name == "Texture2D" and re.fullmatch(r"tx_chr\w+_hq", o.read().m_Name) for o in head)
    paints = pictures(head if own else find(f"3d_tx_head{number}_col{args.ribbon:03}_hq"))
    cloth = next(iter(pictures(dress).values()))

    model = Model(body, head)
    whole, figure = Mesh(model, head, "M_Head"), Mesh(model, body, "M_Body")
    # Bodies of one's own say how their cloth swings. The common ones are left without.
    springs = swinging(model, find(f"3d_chara_body_{costume}"), head) if (args.folder / f"3d_chara_body_{costume}.unity3d").is_file() else None
    loosen(model, figure, {spring["bone"] for spring in springs["bones"]} if springs else set())
    main = next(name for name in paints if not name.endswith("_obj_hq"))
    face, hair = {}, {}
    for name, faces in zip(whole.materials, whole.parts):
        if "_mayu_" in name:
            face["g_brow"] = whole.piece(faces, paints[main])
        elif "_obj_" in name:
            hair["g_ornament"] = whole.piece(faces, next(image for key, image in paints.items() if key != main))
        elif name[2:] == main[2:] or "g_face" not in face and name.endswith(f"{number}_hq"):
            skin, folds, locks, tone = divide(model, whole, faces, paints[main])
            face |= {"g_face": whole.piece(skin, paints[main]), "g_lids": whole.piece(folds, paints[main], unlined=True)}
            hair["g_hair"] = whole.piece(locks, paints[main])
            print(f"{len(skin) + len(folds)} triangles of face, {len(locks)} of hair, skin {tone[0].round(2)}, {tone[1].round(2)} in shade")
        else:
            print(f"left out {name}, {len(faces)} triangles")
    figure = {f"g_{'body' if i == 0 else f'body{i}'}": figure.piece(faces, cloth) for i, faces in enumerate(figure.parts)}
    moves = expressions(model, head, face)
    # Closed eyes are pieces of their own that wait inside the head. Light them where they are seen.
    lids, blink = face["g_lids"], moves["blink"]["g_lids"]
    lids.seen = lids.pos + blink * (np.linalg.norm(blink, axis=1, keepdims=True) > PARKED)
    with tempfile.TemporaryDirectory() as folder:
        for kind, meshes in (("body", backs(figure)), ("hair", backs(hair)), ("face", face)):
            sidem.write(Path(folder) / f"{args.id}_{kind}", model, meshes, kind, moves, tone)
        script("import-fan-model").build(argparse.Namespace(
            source=Path(folder), id=args.id, body=None, hair=None, face=None, name=args.name, name_zh=args.name_zh, color=args.color,
            group="cinderella", type=args.type.capitalize(), order=args.order, blink="blink", rest="calm", cheer="cheer", texture_size=1024,
            springs=springs), fail)


if __name__ == "__main__":
    main()
