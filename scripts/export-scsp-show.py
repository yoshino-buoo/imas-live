#!/usr/bin/env python3
"""Turn a Song for Prism song into a stage show for the page.

    python3 -B scripts/export-scsp-show.py FOLDER countdown-love --song 174_countd \\
        --cast fuyuko:1.05 hana:1.02 chiyoko:.96 tenka:1.02 nichika:1.02 \\
        --title カウントダウンラブ --bpm 143 --key NUMBER

FOLDER holds files of the game you already have: for each place the dance and the way across
the stage, SONG_01_body.asset and SONG_01_root.asset, the changes of the face SONG_01_exp.json,
the lips NAME_ID.asset, the lights NAME.playable and the sound SONG.acb. A folder for each
member, named by the id, holds the costume as import-scsp-model.py takes it: rig.json,
materials.json, cloth.json, ring.json and the pictures in tex/, and beside them avatar.json,
the skeleton Unity's muscles move, and helpers.json, the rules of the bones between them.
SONG_reflectionprobe.asset, where there is one, is what foil and metal on the costumes mirror. screen/ has the movies of the
game's screen, NAME.ivf as the lights call them, or the two pictures it shows where a song has none. SONG_scenecreate.json
says which member stands at which place. SONG.unity has the light that is always there. Where the one in the
middle says something, SONG_sequence.json tells when; it goes into the song if the files of that picture of
hers are there, CUT.playable and the bank it names. prism.acf, the sound setup that comes with the game,
says how loud each kind of sound is against the others. music_jacket_NUMBER.png is the
cover, with the number SONG begins with.

--cast lists the members in the order of the places, each with the height against the common
body. They walk as in the dance, which has no jumps. The dance is written in Unity's muscles;
every bone is worked out from them here, once, so the page only plays turns.

--key is the number the songs of the game are locked with; it is not kept here. Lyrics and
cameras are left out. Where the game changes hair or clothes in the middle, switch.json beside a costume says what is
worn before and after, and --change hair=52.18 body=108.32 when. Clothes hang by the game's own numbers, see sheets(). With --own-light each member is lit as the game lights her: brighter while she sings. --peak,
below 1, holds the light back where it is brightest, so white cloth keeps its folds. Needs numpy, Pillow, UnityPy, cricodecs and ffmpeg. The result goes to
assets/local-shows/ID, which Git ignores. Keep it to yourself.
"""

import argparse
import importlib.util
import io
import json
import re
import struct
import subprocess
import sys
import tempfile
import wave
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import UnityPy
from PIL import Image, ImageEnhance
from UnityPy.export.Texture2DConverter import parse_image_data

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import show_squeeze
import show_thin


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), HERE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


show, scsp, fan = script("export-mltd-show"), script("import-scsp-model"), script("import-fan-model")

RATE = 60
THIN = {"skin": .002}, .008  # How far, in metres, skin and all else may end from their own surface when needless triangles go.
SIDE = 768  # Of the largest pictures. Nobody sees them from nearer.
LATE = 8  # Pictures the lips' numbers come after the voice.
AROUND = "around.webp"  # What foil and metal mirror.
LOCKS, ALL = 52, 400  # Bones of hair that swing, and how many where only half of them are on at a time.
# On a stage all that swings in the game does so here: ribbons and belts, and whatever else hangs on a dress.
LOOSE = (*scsp.KINDS, ("streamer", "streamer|^spine_bow|belt|ornament"), ("charm", "^(?!opai)"))
# The page moves these bones itself and knows them by the names of the first shows.
NAMES = {"Hips": "BASE", "Head": "ATAMA"} | {f"{side}{a}": f"{b}_{side[0]}" for side in ("Left", "Right") for a, b in (("UpLeg", "MOMO"), ("Leg", "HIZA"), ("Foot", "TSUMASAKI"))}
VOWELS = "AIUEO"
BONES = ("Hips LeftUpperLeg RightUpperLeg LeftLowerLeg RightLowerLeg LeftFoot RightFoot Spine Chest UpperChest Neck Head LeftShoulder RightShoulder "
         "LeftUpperArm RightUpperArm LeftLowerArm RightLowerArm LeftHand RightHand LeftToes RightToes LeftEye RightEye Jaw").split()
# Which joint each muscle turns, and about which of its axes, in the order of the clips.
SIDES = ("Left", "Right")
MUSCLES = [(bone, axis) for bone in ("Spine", "Chest", "UpperChest", "Neck", "Head") for axis in (2, 1, 0)] + [(bone, axis) for bone in ("LeftEye", "RightEye", "Jaw") for axis in (2, 1)]
MUSCLES += [(side + bone, axis) for side in SIDES for bone, axis in (("UpperLeg", 2), ("UpperLeg", 1), ("UpperLeg", 0), ("LowerLeg", 2), ("LowerLeg", 0), ("Foot", 2), ("Foot", 1), ("Toes", 2))]
MUSCLES += [(side + bone, axis) for side in SIDES for bone, axis in (("Shoulder", 2), ("Shoulder", 1), ("UpperArm", 2), ("UpperArm", 1), ("UpperArm", 0), ("LowerArm", 2), ("LowerArm", 0), ("Hand", 2), ("Hand", 1))]
HIGH, FACING, FIRST, FINGERS = 8, 10, 42, 97  # Where in a clip the height, the turn of the body, the muscles and the fingers are.


# ---- Turns, as [x, y, z, w] for every picture ---------------------------------
def times(a, b):
    ax, ay, az, aw = np.moveaxis(np.asarray(a), -1, 0)
    bx, by, bz, bw = np.moveaxis(np.asarray(b), -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)


def back(q):
    return np.asarray(q) * [-1, -1, -1, 1]


def turned(q, v):
    across = 2 * np.cross(q[..., :3], v)
    return v + q[..., 3:] * across + np.cross(q[..., :3], across)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def about(axis, angle):
    q = np.zeros((*np.shape(angle), 4))
    q[..., axis], q[..., 3] = np.sin(np.asarray(angle) / 2), np.cos(np.asarray(angle) / 2)
    return q


def angle_about(q, axis):
    """How far a turn goes about one axis. An arm that passes half a turn goes on, it does not start again behind."""
    a = 2 * np.arctan2(q[..., axis], q[..., 3])
    return np.unwrap((a + np.pi) % (2 * np.pi) - np.pi)


def between(a, b):
    """The shortest turn from one direction to another."""
    a, b = unit(a), unit(b)
    return unit(np.concatenate([np.cross(a, b), 1 + (a * b).sum(-1, keepdims=True)], -1))


def from_matrix(m):
    """The turn in a 3 x 3 matrix, whatever its sizes."""
    m = m / np.linalg.norm(m, axis=-2, keepdims=True)
    g, k = lambda i, j: m[..., i, j], np.empty((*m.shape[:-2], 4, 4))
    for i, signs in enumerate(((1, -1, -1), (-1, 1, -1), (-1, -1, 1), (1, 1, 1))):
        k[..., i, i] = sum(sign * g(n, n) for n, sign in enumerate(signs))
    for i, j, a, b, sign in ((0, 1, (0, 1), (1, 0), 1), (0, 2, (0, 2), (2, 0), 1), (1, 2, (1, 2), (2, 1), 1), (0, 3, (2, 1), (1, 2), -1), (1, 3, (0, 2), (2, 0), -1), (2, 3, (1, 0), (0, 1), -1)):
        k[..., i, j] = k[..., j, i] = g(*a) + sign * g(*b)
    return np.linalg.eigh(k)[1][..., -1]


def steady(q):
    """The same turn never written with the other sign from one picture to the next."""
    q = q.copy()
    q[1:] *= np.cumprod(np.where((q[1:] * q[:-1]).sum(-1) < 0, -1, 1))[:, None]
    return q


# ---- Dance -------------------------------------------------------------------
def streamed(words, count, at):
    data, keys, place = struct.pack(f"<{len(words)}I", *words), [[] for _ in range(count)], 0
    while place + 8 <= len(data):
        time, changed = struct.unpack_from("<fi", data, place)
        place += 8
        for _ in range(changed):
            number, *cubic = struct.unpack_from("<i4f", data, place)
            place += 20
            keys[number].append((time, cubic))
    out = np.zeros((len(at), count))
    for number, found in enumerate(keys):
        if found:
            start, cubic = np.array([time for time, _ in found]), np.array([c for _, c in found])
            i = np.clip(np.searchsorted(start, at, "right") - 1, 0, len(start) - 1)
            d = np.where(np.abs(at - start[i]) < 1e4, at - start[i], 0)
            out[:, number] = ((cubic[i, 0] * d + cubic[i, 1]) * d + cubic[i, 2]) * d + cubic[i, 3]
    return out


def clip(path):
    """Every curve of a humanoid clip by its number, one value a picture."""
    tree = next(show.objects(path, "AnimationClip")).read_typetree()
    whole = tree["m_MuscleClip"]
    data, at = whole["m_Clip"]["data"], np.arange(round(whole["m_StopTime"] * RATE) + 1) / RATE
    dense = data["m_DenseClip"]
    columns = [streamed(data["m_StreamedClip"]["data"], data["m_StreamedClip"]["curveCount"], at)]
    if dense["m_CurveCount"]:
        table = np.array(dense["m_SampleArray"]).reshape(-1, dense["m_CurveCount"])
        x = np.clip((at - dense["m_BeginTime"]) * dense["m_SampleRate"], 0, len(table) - 1)
        i, j = x.astype(int), np.minimum(x.astype(int) + 1, len(table) - 1)
        columns.append(table[i] + (table[j] - table[i]) * (x - i)[:, None])
    still = np.array(data["m_ConstantClip"]["data"], float)
    columns = np.concatenate([*columns, np.repeat(still[None], len(at), 0)], 1)
    bindings = tree["m_ClipBindingConstant"]["genericBindings"]
    if columns.shape[1] != len(bindings) or any(b["typeID"] != 95 for b in bindings):
        raise SystemExit(f"{path.name} is not a humanoid dance")
    return {b["attribute"]: columns[:, i] for i, b in enumerate(bindings)}


def way(path, count):
    """Where a member goes, in metres."""
    curves, at, out = next(show.objects(path, "MonoBehaviour")).read_typetree()["rootCurveData"], np.arange(count) / RATE, np.zeros((count, 3))
    if any(curves[name]["m_Curve"] for name in ("pos_y", "rot_x", "rot_y", "rot_z", "rot_w")):
        raise SystemExit(f"{path.name} also turns or lifts the member, which is not known here")
    for k, name in ((0, "pos_x"), (2, "pos_z")):
        start, value, into, away = (np.array([key[part] for key in curves[name]["m_Curve"]]) for part in ("time", "value", "inSlope", "outSlope"))
        i = np.clip(np.searchsorted(start, at, "right") - 1, 0, len(start) - 2)
        step = start[i + 1] - start[i]
        u = np.clip((at - start[i]) / step, 0, 1)
        out[:, k] = (2 * u ** 3 - 3 * u ** 2 + 1) * value[i] + (u ** 3 - 2 * u ** 2 + u) * away[i] * step + (3 * u ** 2 - 2 * u ** 3) * value[i + 1] + (u ** 3 - u ** 2) * into[i + 1] * step
    return out


class Human:
    """The skeleton Unity's muscles move."""

    def __init__(self, avatar):
        human = self.human = avatar["m_Avatar"]["m_Human"]["data"]
        bones, paths, number = human["m_Skeleton"]["data"], dict(map(tuple, avatar["m_TOS"])), lambda value: np.array(list(value.values()), float)
        self.names = [paths.get(key, "").split("/")[-1] for key in bones["m_ID"]]
        self.parent = [node["m_ParentId"] for node in bones["m_Node"]]
        self.axes = [None if node["m_AxesId"] < 0 else {name[2:]: number(value) if isinstance(value, dict) and "x" in value else value for name, value in bones["m_AxesArray"][node["m_AxesId"]].items()} for node in bones["m_Node"]]
        self.offset, self.rest = ([number(x[part]) for x in human["m_SkeletonPose"]["data"]["m_X"]] for part in "tq")
        self.at = {name: i for name, i in zip(BONES, human["m_HumanBoneIndex"]) if i >= 0}
        self.scale = human["m_Scale"]

    def joints(self):
        """For every muscle of the clip, its joint and axis."""
        for i, (bone, axis) in enumerate(MUSCLES):
            if bone in self.at:
                yield FIRST + i, self.at[bone], axis
        for side, hand in enumerate(("m_LeftHand", "m_RightHand")):
            bones = self.human[hand]["data"]["m_HandBoneIndex"]
            for finger in range(5):
                for i, (joint, axis) in enumerate(((0, 2), (0, 1), (1, 2), (2, 2))):
                    if bones[finger * 3 + joint] >= 0:
                        yield FINGERS + side * 20 + finger * 4 + i, bones[finger * 3 + joint], axis

    def pose(self, curves, count):
        """The turn of every bone in the one above, and of the hips and where they are."""
        local, bent = [np.tile(q, (count, 1)) for q in self.rest], {}
        for muscle, bone, axis in self.joints():
            axes, value = self.axes[bone], curves[muscle]
            low, high = (np.array(list(axes["Limit"][end].values()))[axis] for end in ("m_Min", "m_Max"))
            bent.setdefault(bone, np.zeros((count, 3)))[:, axis] = np.tan(np.where(value >= 0, value * high, -value * low) * axes["Sgn"][axis] / 2)
        for bone, (x, y, z) in ((bone, half.T) for bone, half in bent.items()):
            swing = unit(np.stack([x, y + x * z, z - x * y, np.ones(count)], 1))
            local[bone] = times(times(self.axes[bone]["PreQ"], swing), back(self.axes[bone]["PostQ"]))
        # How much of its own twist a limb keeps. The joint after it takes the rest and ends up the same.
        for upper, lower, share in (("UpperArm", "LowerArm", "m_ArmTwist"), ("LowerArm", "Hand", "m_ForeArmTwist"), ("UpperLeg", "LowerLeg", "m_UpperLegTwist"), ("LowerLeg", "Foot", "m_LegTwist")):
            for side in SIDES:
                i, k = self.at[side + upper], self.at[side + lower]
                off = times(times(self.axes[i]["PostQ"], about(0, -2 * np.arctan(bent[i][:, 0]) * (1 - self.human[share]))), back(self.axes[i]["PostQ"]))
                local[i], local[k] = times(local[i], off), times(back(off), local[k])
        # The clip says where the middle of all the weight is and how the body faces. The hips follow from that.
        hips, turn, place = self.at["Hips"], [None] * len(local), [None] * len(local)
        for i, above in enumerate(self.parent):
            if above < 0 or i == hips:
                turn[i], place[i] = np.tile([0., 0, 0, 1], (count, 1)), np.zeros((count, 3))
            else:
                turn[i], place[i] = times(turn[above], local[i]), place[above] + turned(turn[above], self.offset[i])
        middle = 0
        for name, i in self.at.items():
            middle = middle + self.human["m_HumanBoneMass"][BONES.index(name)] * (place[i] + turned(turn[i], turned(self.axes[i]["PostQ"], np.array([1., 0, 0])) * self.axes[i]["Length"] / 2))
        spot = lambda bone: place[self.at[bone]]
        up = unit(spot("LeftUpperArm") + spot("RightUpperArm") - spot("LeftUpperLeg") - spot("RightUpperLeg"))
        ahead = unit(np.cross(unit(spot("RightUpperArm") - spot("LeftUpperArm") + spot("RightUpperLeg") - spot("LeftUpperLeg")), up))
        facing = from_matrix(np.stack([np.cross(up, ahead), up, ahead], -1))
        local[hips] = times(unit(np.stack([curves[FACING + k] for k in range(4)], 1)), back(facing))
        return local, np.stack([np.zeros(count), curves[HIGH] * self.scale, np.zeros(count)], 1) - turned(local[hips], middle)


def helpers(rules, bones, local):
    """The bones the game places between two others, so that sleeves do not wring at a joint."""
    rest, names, count = {b["name"]: np.array(b["q"]) for b in bones}, [b["name"] for b in bones], len(local["Hips"])
    own = lambda name: times(back(rest[name]), local[name] if name in local else np.tile(rest[name], (count, 1)))
    found = {}
    for kind, name, rule in sorted(rules, key=lambda rule: rule[0] == "TwoBoneConstrain"):
        if name not in rest:
            continue
        if kind in ("XRotConstrain", "InverseConstrain"):
            by = about(0, angle_about(own(rule["baseTransform"]), 0) * (rule["x_rot"] if "x_rot" in rule else -rule["x_inv"]))
        elif kind == "QuaternionConstrain":
            q = steady(own(rule["baseTransform"]))
            q *= -1 if np.median(q[:, 3]) < 0 else 1
            angle = 2 * np.arccos(np.clip(q[:, 3], -1, 1)) * rule["rate"]
            by = np.c_[unit(q[:, :3]) * np.sin(angle / 2)[:, None], np.cos(angle / 2)]
        elif kind == "TwoBoneConstrain":
            by = np.tile([0., 0, 0, 1], (count, 1))
            for number in "01":
                axis = next(i for i, letter in enumerate("xyz") if rule[letter + number])
                by = times(by, about(axis, angle_about(own(rule["baseTransform" + number]), axis) * rule["rate" + number] * rule["xyz"[axis] + number]))
        elif kind == "AimConstraint" and len(rule["m_Sources"]) == 1:
            # It stays where it is and points at the arm, wherever that goes.
            goal = names.index(rule["m_Sources"][0]["sourceTransform"])
            above, mine, chain = bones[names.index(name)]["parent"], np.array(bones[names.index(name)]["p"]), []
            while goal != above and goal is not None:
                chain.append(goal)
                goal = bones[goal]["parent"]
            if goal is None:
                continue
            place, at = np.zeros((count, 3)), np.zeros(3)
            for i in chain:
                place = np.array(bones[i]["p"]) + turned(local.get(names[i], np.tile(rest[names[i]], (count, 1))), place)
                at = np.array(bones[i]["p"]) + turned(rest[names[i]], at)
            local[name] = found[name] = times(between(np.tile(at - mine, (count, 1)), place - mine), rest[name])
            continue
        else:
            continue
        local[name] = found[name] = times(rest[name], by)
    return found


# ---- Members -----------------------------------------------------------------
# Columns of a table and how fine it is: a fifth of a millimetre, one degree, a small part of a picture's dot.
FINE = {"position": (3, .0002), "normal": (3, 1 / 64), "uv": (2, 1 / 4096), "uv2": (2, 1 / 1024), "joints": (4,), "weights": (4, "shares")}


class Member(show.Member):
    def __init__(self, bones, wanted):
        """bones: of the rig. The ones no mesh and no rule asks for are left out."""
        super().__init__()
        self.bodies, self.arrays, keep = [], [], {0}
        for i in wanted:
            while i is not None and i not in keep:
                keep.add(i)
                i = bones[i]["parent"]
        names = [bone["name"] for bone in bones]
        hips, top = names.index("Hips"), names.index("Hips")
        while bones[top]["parent"] is not None:
            top = bones[top]["parent"]
        self.world = [scsp.world(bones, i) for i in range(len(bones))]
        self.turns = [from_matrix(w[:3, :3]) for w in self.world]
        over = set()  # What only holds the hips has no say in the dance.
        i = bones[hips]["parent"]
        while i is not None:
            over.add(i)
            i = bones[i]["parent"]
        self.bones, self.index = [["Position", -1, [0, 0, 0], [0, 0, 0, 1]]], dict.fromkeys(over, 0)
        for i in sorted(keep - over):
            above = bones[i]["parent"]
            slot = self.index[above]
            held, at = (np.array([0., 0, 0, 1]), np.zeros(3)) if slot == 0 else (self.turns[above], self.world[above][:3, 3])
            self.index[i] = len(self.bones)
            self.bones.append([NAMES.get(names[i], names[i]), slot, [round(float(v), 5) for v in show.point(turned(back(held), self.world[i][:3, 3] - at))], [round(float(v), 6) for v in show.turn(times(back(held), self.turns[i]))]])

    def add(self, values, columns=1, step=None):
        """step: how finely the numbers have to be told apart, nothing for whole ones."""
        place = super().add(values)
        self.arrays.append([place[0], values, columns, step])
        return place

    def wear(self, name, meshes, look, shapes=()):
        """Meshes as import-scsp-model.py sorts them, made one, with the game's own shapes of the face."""
        flip, tables, parts, start = np.array([-1, 1, 1]), {key: [] for key in ("position", "normal", "uv", "uv2", "joints", "weights")}, {}, 0
        moves = {shape: [] for shape in shapes}
        for mesh, given in meshes:
            skin = np.array([self.world[bone] for bone in mesh.bones]) @ np.array(mesh.binds)
            blend = np.einsum("vk,vkij->vij", mesh.weights, skin[mesh.slots])
            share, slots = np.zeros((len(mesh.pos), len(self.bones))), np.array([self.index[bone] for bone in mesh.bones])
            for k in range(mesh.slots.shape[1]):
                np.add.at(share, (np.arange(len(share)), slots[mesh.slots[:, k]]), mesh.weights[:, k])
            joints = np.argsort(-share, 1, kind="stable")[:, :4]
            weights = np.take_along_axis(share, joints, 1)
            tables["position"].append((np.einsum("vij,vj->vi", blend, np.c_[mesh.pos, np.ones(len(mesh.pos))])[:, :3] * flip).astype("<f4"))
            tables["normal"].append((unit(np.einsum("vij,vj->vi", blend[:, :3, :3], mesh.nrm)) * flip).astype("<f4"))
            tables["uv"].append(mesh.uv.astype("<f4"))
            tables["uv2"].append(mesh.strand.astype("<f4"))
            tables["joints"].append(joints.astype("<u2"))
            tables["weights"].append((weights / weights.sum(1, keepdims=True)).astype("<f4"))
            for triangles, material in zip(mesh.parts, given):
                if "hairshadow" not in material:
                    parts.setdefault((material, getattr(mesh, "worn", None)), []).append(triangles[:, ::-1] + start)
            for shape in shapes:
                if shape in mesh.shapes:
                    moved = np.einsum("vij,vj->vi", blend[:, :3, :3], mesh.shapes[shape]) * flip
                    hit = np.flatnonzero(np.abs(moved).max(1) > 1e-4)
                    moves[shape].append((hit + start, moved[hit]))
            start += len(mesh.pos)
        if start > 65535:
            raise SystemExit(f"{name} has too many vertices for the page")
        tables = {key: np.concatenate(values) for key, values in tables.items() if key != "uv2" or name == "hair"}
        parts = {key: np.concatenate(triangles) for key, triangles in parts.items()}
        if not shapes:  # The face keeps every point, for its looks.
            into, tables["normal"] = show_thin.merged(tables["position"], tables["normal"], [tables[key] for key in ("uv", "uv2") if key in tables], tables["joints"], tables["weights"])
            layers = [into[triangles] for triangles in parts.values()]
            off = show_thin.room(tables["position"], layers, [THIN[0].get(look[material]["prism"]["of"], THIN[1]) for material, _ in parts])
            keep, fewer = show_thin.thin(tables["position"], tables["normal"], tables["joints"], tables["weights"], layers, off)
            start, tables, parts = len(keep), {key: values[keep] for key, values in tables.items()}, dict(zip(parts, fewer))
        about = {"name": name, "count": start, **{key: self.add(values, *FINE[key]) for key, values in tables.items()}, "parts": []}
        for (material, worn), triangles in parts.items():
            if len(triangles):
                about["parts"].append({**look[material], **({"worn": worn} if worn else {}), "index": self.add(triangles.ravel().astype("<u2"))})
        for number, shape in enumerate(shapes):
            if moves[shape]:
                self.faces[number] = [self.add(np.concatenate([hit for hit, _ in moves[shape]]).astype("<u2")), self.add(np.concatenate([moved for _, moved in moves[shape]]).astype("<f4"), 3, .00002)]
        if shapes:
            about["face"] = True
        self.meshes.append(about)


def mirrored(path, out):
    """What is around the members on the game's stage, as foil shows it: a little blurred."""
    cube = next(o for o in UnityPy.load(str(path)).objects if o.type.name == "Cubemap")
    about, sides = cube.read(), []
    data, side = about.get_image_data(), about.m_Width
    for i in range(6):
        start = i * len(data) // 6
        dots = np.asarray(parse_image_data(data[start:start + side * side], side, side, about.m_TextureFormat, cube.version, cube.platform, flip=False)).astype("f8") / 255
        # The last channel says how bright the other three are, up to five times white.
        plain = Image.fromarray(((dots[..., :3] * dots[..., 3:] * 5).clip(0, 1) * 255).round().astype("u1"))
        sides.append(np.asarray(plain.resize((24, 24), Image.LANCZOS).resize((128, 128), Image.BICUBIC)))
    show.panorama(sides, 128, 128).save(out / AROUND, quality=80, method=6)


def foil(material, pictures):
    """Where a costume mirrors: 0 not at all, from a fifth on it does, up to 1 for half metal."""
    if "_SPECULAR_ON" not in material.get("kw", []):
        return None
    entry, floats = (material["tex"].get("_SpecularMap") or {}).get("tex"), material["floats"]
    dots = np.asarray(pictures.open(entry).convert("RGB") if entry else Image.new("RGB", (8, 8), "white")).astype("f8") / 255
    strong, rough, metal = dots[..., 0], dots[..., 1] * floats.get("_Roughness", 1), dots[..., 2] * floats.get("_Metallic", 0)
    part = np.where((strong > .5) & (rough < .4), .2 + 1.6 * np.minimum(metal, .5), 0)
    return Image.fromarray((part * 255).round().astype("u1")) if part.any() else None


def edge(material, pictures):
    """The line the game draws around a part: how wide in metres, and in a picture where all of it is
    and where less. Nothing for what has none, like the mouth and the teeth."""
    floats, shader = material["floats"], material["shader"]
    if not (shader.endswith("/Hair") or shader.endswith("/CharacterOutline") and floats.get("_OutlineSettingGroups", 1)):
        return None
    wide, entry = floats.get("_OutlineWidth", .0005), (material["tex"].get("_OutlineTex") or {}).get("tex")
    mask = pictures.open(entry).convert("RGB").getchannel("R") if entry else None
    return (wide, mask) if wide and (mask is None or mask.getextrema()[1]) else None


def look(folder, part, kind, member, out, parts, mirror, size):
    """The materials import-scsp-model.py has written, as the page's dancers take them."""
    found = {}
    for name, about in part["materials"].items():
        if "hairshadow" in name:
            continue
        clear, stem = "_ALPHATEST_ON" in about["keywords"], f"{member}_{name}"
        files = {}
        for key, entry in (("map", "_BaseMap"), ("dark", "_ShadeMap")):
            image = Image.open(folder / f"{about['tex'][entry]['tex']}.png")
            image.thumbnail((size, size), Image.LANCZOS)
            if key == "dark" and max(image.size) > 256:
                image = image.resize((image.width // 3, image.height // 3), Image.LANCZOS)
            files[key] = f"{stem}_{key}.webp"
            (image if (clear or about.get("sheer")) and key == "map" else image.convert("RGB")).save(out / files[key], quality=76 if key == "map" else 70, alpha_quality=85 if about.get("sheer") else 70, method=6)
        eye = name.startswith("M_eye_")
        entry = {"map": files["map"], "kind": "eye" if eye or name == "M_mouth_inner" else "face" if kind == "face" else "skin" if "_skin_" in name or kind == "hair" and "hair" in name.lower() else "cloth",
                 "shade": [1, 1, 1], "cut": clear, "double": about["floats"]["_Cull"] == 0, "line": False}
        if entry["kind"] == "cloth" and parts.materials[name]["floats"].get("_Cull") == 2:
            # Made of two layers. The lining would come through where the outside has fewer triangles.
            entry |= {"double": False, "single": True}
        if about.get("sheer"):
            entry["sheer"] = True
        painted = entry["prism"] = {"of": kind if kind == "face" else "hair" if kind == "hair" and "hair" in name.lower() else "skin" if "_skin_" in name else "cloth", "dark": files["dark"]}
        if around := None if about.get("sheer") else edge(parts.materials[name], parts.pictures):
            entry["line"] = [round(value, 3) for value in parts.materials[name]["colors"]["_OutlineColor"][:3]]
            painted["edge"] = {"wide": round(around[0], 5)}
            if around[1]:
                around[1].thumbnail((128, 128), Image.LANCZOS)
                painted["edge"]["mask"] = f"{stem}_edge.webp"
                around[1].save(out / painted["edge"]["mask"], quality=80, method=6)
        if about.get("hidden"):
            # In one picture: where it always lies in shade, how brightly light runs along the edge, and what mirrors.
            masks = [Image.open(folder / file).convert("L") for file in about["hidden"]]
            if mirror and (shiny := foil(parts.materials[name], parts.pictures)):
                masks.append(shiny)
                painted["mirror"] = AROUND
            both = tuple(min(size // 2, max(mask.size[i] for mask in masks)) for i in (0, 1))
            Image.merge("RGB", ([mask.resize(both, Image.LANCZOS) for mask in masks] + [Image.new("L", both)])[:3]).save(out / f"{stem}_where.webp", quality=80, method=6)
            painted["where"] = f"{stem}_where.webp"
        if about.get("halo"):
            halo = about["halo"]
            Image.open(folder / halo["picture"]).save(out / f"{stem}_halo.webp", quality=80, method=6)
            painted["halo"] = {"picture": f"{stem}_halo.webp", **{key: halo[key] for key in ("at", "radius", "tilt", "bright")}}
        found[name] = entry
    return found


def worn(folder, changes):
    """(prefab, mesh) -> [number of the change, 0 worn before it or 1 after it]."""
    path = folder / "switch.json"
    given = json.loads(path.read_text(encoding="utf-8")) if path.is_file() and changes else {}
    return {(prefab.lower(), mesh.lower()): [number, side] for number, kind in enumerate(changes) for side, when in enumerate(("before", "after")) for prefab, mesh in given.get(kind, {}).get(when, [])}


def only(parts, bone):
    """When a strand is seen: [change, side] if nothing else hangs on it, else None."""
    below, grown = {bone}, True
    while grown:
        more = {i for i, one in enumerate(parts.bones) if one["parent"] in below} - below
        below |= more
        grown = bool(more)
    seen = [mesh.worn for meshes in (parts.body, parts.hair) for mesh, _ in meshes for k, one in enumerate(mesh.bones) if one in below and (mesh.weights[mesh.slots == k] > 0).any()]
    return seen[0] if seen and seen[0] and all(one == seen[0] for one in seen) else None


def loose(member, springs, names, parts):
    """The strands of hair and the bodies they stay out of, as the page's dancers take them."""
    called, made = lambda bone: NAMES.get(bone, bone), []
    for s in springs["bones"]:
        entry = {"bone": called(s["bone"]), "tip": called(s["tip"]), "radius": s["radius"], "drag": s["drag"], "stiff": s["stiffness"], "gravity": s["gravity"], "carried": s.get("follow", 0),
                 "cone": s["limit"], "hits": s["hits"]}
        if seen := only(parts, names[s["bone"]]):
            entry["worn"] = seen
        made.append(entry)
    return made, [body(member, names, item["bone"], item["ends"], radius=item["radius"]) for item in springs["bodies"]]


def body(member, names, bone, ends, **more):
    """A round part of the body, from one place in its bone to another."""
    i = names[bone]
    a, b = (show.point(turned(back(member.turns[i]), np.array(end) - member.world[i][:3, 3])) for end in ends)
    return {"bone": NAMES.get(bone, bone), "from": [round(float(v), 4) for v in a], "to": [round(float(v), 4) for v in b], **more}


def along(value, depth):
    """A number of the game's cloth at a depth, 0 where it is held and 1 at the far end."""
    keys = value["curve"]["m_Curve"] if value["useCurve"] else []
    if not keys:
        return value["value"]
    a = max((key for key in keys if key["time"] <= depth), key=lambda key: key["time"], default=keys[0])
    b = min((key for key in keys if key["time"] > depth), key=lambda key: key["time"], default=a)
    wide = b["time"] - a["time"]
    if wide <= 0:
        return value["value"] * a["value"]
    t = (depth - a["time"]) / wide
    return value["value"] * ((2 * t ** 3 - 3 * t ** 2 + 1) * a["value"] + (t ** 3 - 2 * t ** 2 + t) * wide * a["outSlope"]
                             + (3 * t ** 2 - 2 * t ** 3) * b["value"] + (t ** 3 - t ** 2) * wide * b["inSlope"])


def above(parents, i):
    """A bone and all that carry it."""
    while i is not None:
        yield i
        i = parents[i]


def hangs(item):
    """Is it cloth? Hair swings by springs of its own, but a ribbon in it is cloth like any other."""
    return item["script"] == "MagicaCloth" and next((kind for kind, name in LOOSE if re.search(name, item["on"].strip(), re.I)), "hair") != "hair"


def sheets(member, names, bones, cloth, solids, parts):
    """All clothes that hang, with every number the game gives them (MagicaCloth 2, its manual says what
    each one means), and the round parts of the body they stay out of. The page moves them by the same rules."""
    after, solids, used, made = {}, {item["bone"]: item for item in solids}, [], []
    for i, bone in enumerate(bones):
        after.setdefault(bone["parent"], []).append(i)
    legs = {item["data"]["clothController"]: item["data"] for item in cloth if item["script"] == "SkirtConstraint"}
    place, exact = lambda i: member.world[i][:3, 3], lambda v, digits=4: [round(float(x), digits) for x in v]
    for item in cloth:
        if not hangs(item):
            continue
        its, chains = item["data"]["serializeData"], []
        for root in its["rootBones"]:
            chain = [names[root]]
            while chain[-1] in after:
                chain.append(after[chain[-1]][0])
            chains.append(chain)
        far = [np.cumsum([0, *(np.linalg.norm(place(b) - place(a)) for a, b in zip(chain, chain[1:]))]) for chain in chains]
        depth = [value / max(row[-1] for row in far) for row in far for value in row]
        curve = lambda value, digits=4: [round(along(value, at), digits) for at in depth]
        still, back, limit, moved = its["angleRestorationConstraint"], its["motionConstraint"], its["angleLimitConstraint"], its["inertiaConstraint"]
        most = lambda name: moved[name]["value"] if moved[name]["use"] else None
        axis = its["normalAxis"]
        ways = [member.world[i][:3, axis % 3] * (1 if axis < 3 else -1) for chain in chains for i in chain]
        hits = [name for name in its["colliderCollisionConstraint"]["colliderList"] if name in solids]
        used += [name for name in hits if name not in used]
        entry = {"chains": [[NAMES.get(bones[i]["name"], bones[i]["name"]) for i in chain] for chain in chains], "joined": its["connectionMode"], "depth": exact(depth, 3),
                 "edges": its["colliderCollisionConstraint"]["mode"] == 2, "hits": [used.index(name) for name in hits], "wide": curve(its["radius"]), "grip": round(its["colliderCollisionConstraint"]["friction"], 3),
                 "gravity": its["gravity"], "falloff": round(its["gravityFalloff"], 3), "damp": curve(its["damping"], 3), "tether": round(its["tetherConstraint"]["distanceCompression"], 3),
                 "tight": curve(its["distanceConstraint"]["stiffness"], 3), "bend": round(its["triangleBendingConstraint"]["stiffness"], 3), "pose": its["animationPoseRatio"],
                 "carried": [round(moved["localInertia"], 3), most("localMovementSpeedLimit"), most("localRotationSpeedLimit"), round(moved["depthInertia"], 3)], "fast": most("particleSpeedLimit"),
                 "turn": [its["rootRotation"], its["rotationalInterpolation"]]}
        if still["useAngleRestoration"]:
            entry |= {"stiff": curve(still["stiffness"]), "calm": round(still["velocityAttenuation"], 3), "drop": round(still["gravityFalloff"], 3)}
        if limit["useAngleLimit"]:
            entry |= {"limit": curve(limit["limitAngle"], 2), "firm": round(limit["stiffness"], 3)}
        if back["useBackstop"]:
            entry["stop"] = {"radius": back["backstopRadius"], "behind": curve(back["backstopDistance"]), "firm": back["stiffness"], "out": [exact(show.point(way / np.linalg.norm(way)), 3) for way in ways]}
        if item["on"] in legs:  # A thigh that swings towards a strand takes it along.
            its, hips = legs[item["on"]], member.world[names["Hips"]][:3, :3]
            roots = {its["boneTransformArray"][row["RootBoneIndex"]]: row for row in its["rootBoneDataArray"]}
            way = lambda row, side: exact(show.point(hips @ np.array([row[f"{side}CenterToRootDirection"][k] for k in "xyz"]) / np.linalg.norm(hips[:, 0])), 3)
            entry["legs"] = {"from": its["borderMinAngle"], "to": its["borderMaxAngle"], "weight": its["weight"],
                             "ways": [[way(roots[bones[chain[0]]["name"]], side) for side in ("Left", "Right")] for chain in chains]}
        if seen := only(parts, chains[0][0]):
            entry["worn"] = seen
        made.append(entry)
    return {"sheets": made, "bodies": [body(member, names, name, (solids[name]["a"], solids[name]["b"]), wide=exact(solids[name]["ends"])) for name in used]}


def dressed(folder, out, name, mirror, changes=(), size=SIDE):
    """One member with bones, clothes and springs."""
    when = worn(folder, changes)
    most = ALL if when else LOCKS
    parts, temporary = scsp.sort(folder / "rig.json", folder / "tex", kinds=LOOSE, later={key for key, (_, side) in when.items() if side}), tempfile.TemporaryDirectory()
    for called, (prefab, mesh) in parts.meshes.items():
        found = when.pop((prefab.lower(), called.rstrip("@").lower()), None)
        mesh.worn = tuple(found) if found else None
    parts.pictures.sheer = True
    if when:
        raise SystemExit(f"{name} has no {', '.join(mesh for _, mesh in when)}")
    helper = json.loads((folder / "helpers.json").read_text(encoding="utf-8"))
    human = Human(json.loads((folder / "avatar.json").read_text(encoding="utf-8")))
    with temporary as work:
        work, looks, made = Path(work), {}, {}
        for tag, kind, chosen in (("b", "body", parts.body), ("h", "hair", parts.hair), ("f", "face", parts.face)):
            scsp.write(work / kind, parts.bones, chosen, kind, parts.pictures, parts.skin)
            made[tag] = json.loads((work / kind / "model.json").read_text(encoding="utf-8"))
            looks |= {(kind, key): value for key, value in look(work / kind, made[tag], kind, name, out, parts, mirror, size).items()}
        rig = fan.Rig(made)
        rig.legs = scsp.fan_cloth.legs(rig, work / "body", made["b"])
        key = lambda item, *names: {part: rig.by_name[item[part]] for part in names}
        springs = scsp.fan_cloth.prepare(rig, [{**item, **key(item, "bone", "tip")} for item in parts.loose if item["kind"] == "hair"],
                                         [{**item, **key(item, "bone"), "a": np.array(item["a"]), "b": np.array(item["b"])} for item in parts.solids], most, most, True)
    names = {}
    for i, bone in enumerate(parts.bones):
        names.setdefault(bone["name"], i)
    wanted = {bone for meshes in (parts.body, parts.hair, parts.face) for mesh, _ in meshes for bone in mesh.bones}
    wanted |= {names[bone] for bone in human.names if bone in names} | {names[bone] for _, bone, _ in helper if bone in names and bone.startswith(SIDES)}
    wanted |= {names[s[end]] for s in springs["bones"] for end in ("bone", "tip")} | {names[b["bone"]] for b in springs["bodies"]}
    cloth, below = json.loads((folder / "cloth.json").read_text(encoding="utf-8")), {i: bone["parent"] for i, bone in enumerate(parts.bones)}
    roots = {names[root] for item in cloth if hangs(item) for root in item["data"]["serializeData"]["rootBones"]}
    wanted |= {names[item["bone"]] for item in parts.solids} | {i for i in below if roots & set(above(below, i))}
    member = Member(parts.bones, wanted)
    for kind, meshes in (("body", parts.body), ("hair", parts.hair)):
        member.wear(kind, meshes, {key: value for (of, key), value in looks.items() if of == kind})
    known = {shape for mesh, _ in parts.face for shape in mesh.shapes}
    shapes = list(VOWELS) + sorted(shape for shape in known if re.match(r"mouth_(serious|shy|surp|anger)$", shape))
    mouths = len(shapes)
    shapes += sorted(shape for shape in known if shape.startswith(("eye_", "eyebrow_")))
    member.wear("face", parts.face, {key: value for (of, key), value in looks.items() if of == "face"}, shapes)
    called = lambda bone: NAMES.get(bone, bone)
    member.springs, member.bodies = loose(member, springs, names, parts)
    member.cloth = sheets(member, names, parts.bones, cloth, parts.solids, parts)
    return member, human, helper, parts.bones, shapes, mouths


# ---- Faces -------------------------------------------------------------------
def faces(path, shapes, end):
    """Every change of the face as [time, number of the face, 0], and what each face is made of."""
    events = sorted(json.loads(path.read_text(encoding="utf-8-sig"))["events"], key=lambda e: e["startFrame"])
    now, changes = {}, []
    brows = {"EyebrowSad": "sad", "EyebrowSerious": "serious", "EyebrowUnique": "unique"}
    for event in events:
        name, at = event["eventName"], event["startFrame"] / RATE
        if name in ("ChangeTarget", "EyeLimit"):  # Where she looks.
            continue
        first, second = float(event["arg1"]), float(event["arg2"])
        wink = re.match(r"(Blink|Wink([LR])(Smile)?)$", name)
        if wink:
            # Shut for so many pictures, whatever the eyes do besides.
            sides, shape = wink[2] or "LR", "smile" if wink[3] else "close"
            changes.append((at, {f"eye_{side}_{shape}": 1 for side in sides}, max(first, 6) / RATE))
            continue
        if name in ("OpenEye", "CloseEye", "CloseEyeSmile"):
            shut, smile = {"OpenEye": (1 - second / 100, 0), "CloseEye": (second / 100, 0), "CloseEyeSmile": (0, second / 100)}[name]
            now |= {f"eye_{side}_{shape}": value for side in "LR" for shape, value in (("close", shut), ("smile", smile))}
        elif name in brows or name == "EyebrowNormal":
            now |= {f"eyebrow_{side}_{shape}": first / 100 if brows.get(name) == shape else 0 for side in "LR" for shape in brows.values()}
        elif name in ("EyebrowAddUp", "EyebrowAddDown"):
            up = name.endswith("Up")
            now |= {f"eyebrow_{side}_{shape}": first / 100 if (shape == "up") == up else 0 for side in "LR" for shape in ("up", "down")}
        elif name not in ("MouthLipSerious", "MouthNormal") or first:
            print(f"  not known: {name} {first} {second}")
        changes.append((at, dict(now), None))
    # Winks lie over the rest and end by themselves.
    moments = sorted({at for at, _, _ in changes} | {at + long for at, _, long in changes if long})
    looks, numbers, found = {}, {}, []
    for at in moments:
        state = next((state for start, state, long in reversed(changes) if start <= at and long is None), {})
        for start, over, long in changes:
            if long and start <= at < start + long - 1e-6:
                state = {**state, **{key: 0 for key in state if key.startswith("eye_") and key[4] in {k[4] for k in over}}, **over}
        shown = tuple(sorted((shapes.index(key), round(value, 2)) for key, value in state.items() if value > .02 and key in shapes))
        if shown not in numbers:
            numbers[shown] = len(numbers)
            looks[numbers[shown]] = [dict(shown), dict(shown)]
        if at < end and (not found or found[-1][1] != numbers[shown]):
            found.append([round(at, 3), numbers[shown], 0])
    return found, looks


def lips(path):
    """How far the mouth is on its way to each vowel: a new entry whenever that changes by much."""
    tree = next(show.objects(path, "MonoBehaviour")).read_typetree()
    table = np.array([[data[vowel] for vowel in "aiueo"] for data in tree["datas"]])
    found, last = [], np.full(5, -1.)
    for i, values in enumerate(table[LATE:]):
        if np.abs(values - last).max() > .12 or values.max() < .02 <= last.max():
            last = values
            found.append([round(i / RATE, 3), [round(float(v), 2) for v in values]])
    return found


# ---- Lights and screen --------------------------------------------------------
def level(list_, time, before=False):
    """What a list of fades [start, seconds, colour] shows at a moment, or right before it."""
    last = value = np.array(list_[0][2], float)
    for start, seconds, colour in list_:
        if start > time or before and start == time:
            break
        last = value + (np.array(colour) - value) * (min(1, (time - start) / seconds) if seconds else 1)
        until, value = start + seconds, np.array(colour, float)
        if time >= until:
            last = value
    return last


def mixed(lists, mix):
    """Several lists of fades as one."""
    knots, out = sorted({round(t, 3) for fades in lists for start, seconds, _ in fades for t in (start, start + seconds)}), []
    for t, after in zip(knots, [*knots[1:], None]):
        now = mix(*(level(fades, t) for fades in lists))
        if not out or np.abs(now - mix(*(level(fades, t, True) for fades in lists))).max() > .002:
            out.append([t, 0, now.round(3).tolist()])
        if after is not None:
            then = mix(*(level(fades, after, True) for fades in lists))
            if np.abs(then - now).max() > .002:
                out.append([t, round(after - t, 3), then.round(3).tolist()])
    return out


def sky(path):
    """The colour a scene of the game is lit in from above, whatever its lamps do."""
    found = next((o.read_typetree()["m_AmbientSkyColor"] for o in UnityPy.load(str(path)).objects if o.type.name == "RenderSettings"), None) if path.is_file() else None
    return np.array([found[c] for c in "rgb"]) if found else 0


def lights(path, bpm, places, films, own, sky=0):
    """The light on the members, the lamps and what the screen shows, from the timeline of the stage.

    places  of the members in the order of the game's scene
    films   for each movie its number, pictures across and down, pictures a second and two colours
    sky     the light that is always there in the game's scene
    """
    parts = {o.path_id: o.read_typetree() for o in UnityPy.load(str(path)).objects if o.type.name == "MonoBehaviour"}
    clips = lambda track: sorted(((k["m_Start"], k["m_Start"] + k["m_Duration"], k["m_DisplayName"], parts.get(k["m_Asset"]["m_PathID"], {}).get("behaviour")) for k in track["m_Clips"]), key=lambda k: k[:2])
    rgb = lambda colour, by=1: np.array([colour[c] for c in "rgb"]) * by

    def fades(found, value):
        """A clip that starts before the last one ends takes over little by little."""
        out, until = [], 0
        for start, end, _, about in found:
            out.append([round(start, 3), round(max(0, min(until, end) - start), 3), value(about)])
            until = end
        return out

    def under(track):
        names, above = [], parts.get(track["m_Parent"]["m_PathID"])
        while above and "m_Parent" in above:
            if above.get("m_Muted"):
                return None
            names.append(above["m_Name"])
            above = parts.get(above["m_Parent"]["m_PathID"])
        return names

    tracks = [(names, clips(t), t["m_Name"]) for t in parts.values() if t.get("m_Clips") and not t["m_Muted"] for names in [under(t)] if names is not None]
    # The timeline is there more than once, for other cameras. This one is for the whole stage.
    whole = lambda name, inside="NormalCamera": next((found for names, found, called in tracks if "NormalCamera" in names and inside in names and re.match(name, called)), [])
    mains = whole("Lighting ?Track")
    main = fades(mains, lambda about: rgb(about["color"], min(about["intensity"], 1.3)).clip(0, 1.1).round(3).tolist())
    edge = lambda about: rgb(about["_RimColor"].get("value", about["_RimColor"]))
    rim = fades(whole("Character Lighting"), lambda about: (edge(about) / edge(about).max() * .9).round(3).tolist()) or [[0, 0, [.9, .9, .9]]]
    light = [main] * len(places)
    if own:
        each = {place: fades(whole("Personal", f"Character{i}"), lambda about: rgb(about["color"]).tolist()) for i, place in enumerate(places)}
        # The stage's light goes up to 1. A member's own colour says how far she is from that: grey
        # leaves it as it is, anything lighter adds twice the difference and anything darker takes it away.
        stage = fades(mains, lambda about: (rgb(about["color"], about["intensity"]) + sky).clip(0, 1).tolist())
        light = [mixed([stage, each[place]], lambda a, b: np.maximum(a + 2 * b - 1, 0)) for place in sorted(places)]
    # Whole parts of the song in bright light have the bright picture and lamps in changing colours.
    bright = [(start, end) for start, end, _, about in mains if end - start > 5 and max(rgb(about["color"])) * about["intensity"] > .8]
    beat = round(240 / bpm, 3)  # Four of them, as the smoke of the game changes.
    lamps, screen, soft = [[], []], [], [[.72, .58, .95], [.5, .85, .82]]
    turn = [[.95, .45, .5], [.95, .85, .5], [.5, .92, .55], [.45, .72, 1], [.75, .5, 1], [1, .5, .75]]
    shown = sorted((start, end, *films[name]) for _, found, called in tracks if called.startswith("Cri Mana") for start, end, name, _ in found)
    for start, end, number, across, down, speed, tints in shown:
        # The lamps take the colours of the movie, and change sides while the light is bright.
        screen.append([round(start, 3), 0, number, [.9, .9, .9], [0, 0, 0, 0], across, down, speed, round(start, 3)])
        for step, at in enumerate(np.arange(start, end, beat)):
            lit = any(a - .1 <= at < b for a, b in bright)
            if step and not lit:
                continue
            for i, lamp in enumerate(lamps):
                lamp.append([round(float(at), 3), .4 if step else 0, (np.array(tints[(i + step * lit) % 2]) * (1 if lit else .7)).round(3).tolist()])
    for start, seconds, colour in () if shown else main:
        lit = any(a - .5 <= start < b for a, b in bright)
        if not lit:
            for lamp, tint in zip(lamps, soft):
                lamp.append([start, seconds, (np.array(tint) * colour).round(3).tolist()])
        screen.append([start, seconds, int(lit), (np.array(colour) / (max(colour) if lit else 1)).clip(0, 1).round(3).tolist(), [0, 0, 0, 0], *GRID, SCROLL, 0])
    for start, end in () if shown else bright:
        for step, at in enumerate(np.arange(start, end, beat)):
            for i, lamp in enumerate(lamps):
                lamp.append([round(float(at), 3), .4, turn[(step + i * 3) % 6]])
    hall = {"light": light, "rim": [rim] * len(places), "lamps": [sorted(lamp, key=lambda e: e[0]) for lamp in lamps], "screen": screen}
    # Light from above on one member, for as long as the clip says.
    pools = {place: [[0, 0, [0, 0, 0]]] for place in places}
    for start, _, name, on in sorted((start, end, *found.groups()) for _, all_, _ in tracks for start, end, called, _ in all_ for found in [re.search(r"SpotLightStraight_Char(\d\d|All)_(On|Off|Alpha50)$", called)] if found):
        for place in places if name == "All" else [places[int(name)]]:
            pools[place].append([round(start, 3), .5, [round(v * {"On": 1, "Off": 0, "Alpha50": .5}[on], 3) for v in (.42, .42, .48)]])
    if any(len(pool) > 1 for pool in pools.values()):
        hall["spots"] = [pools[place] for place in sorted(places)]
    return hall


GRID, SCROLL = (8, 8), 10  # Pictures of our screen on a sheet, and how many a second.
FRAME, STRETCH = (384, 126), 4.58  # One picture of our screen, and how wide the game's screen is for its height.


def movies(folder, out):
    """The movies of the game's screen, each as one sheet. They are square and the game pulls them over the
    whole of its screen, which is wider than ours: we show the middle, pulled as much."""
    found = {}
    for number, path in enumerate(sorted(folder.glob("*.ivf"))):
        cut = f"fps=8,crop=iw*{FRAME[0] / FRAME[1] / STRETCH:.4f}:ih,scale={FRAME[0]}:{FRAME[1]}:flags=area,format=rgb24"
        raw = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(path), "-vf", cut, "-f", "rawvideo", "-"], check=True, capture_output=True).stdout
        frames = np.frombuffer(raw, "u1").reshape(-1, FRAME[1], FRAME[0], 3)
        seconds = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], check=True, capture_output=True, text=True).stdout)
        frames = frames[:len(frames) // GRID[0] * GRID[0]]
        down = len(frames) // GRID[0]
        sheet = frames.reshape(down, GRID[0], *FRAME[::-1], 3).swapaxes(1, 2).reshape(down * FRAME[1], GRID[0] * FRAME[0], 3)
        Image.fromarray(sheet).save(out / f"screen{number}.webp", quality=50, method=6)
        found[path.stem] = [number, GRID[0], down, round(len(frames) / seconds, 3), tones(frames[::4, ::6, ::6].reshape(-1, 3) / 255)]
    return found


def tones(dots):
    """The two colours that stand out most in a movie, at full strength."""
    top, low = dots.max(1), dots.min(1)
    strong = top - low
    hue = np.where(top == dots[:, 0], (dots[:, 1] - dots[:, 2]) / (strong + 1e-6) % 6, np.where(top == dots[:, 1], (dots[:, 2] - dots[:, 0]) / (strong + 1e-6) + 2, (dots[:, 0] - dots[:, 1]) / (strong + 1e-6) + 4)) * 4
    share = np.bincount(hue.astype(int) % 24, strong, 24)
    share = share + (np.roll(share, 1) + np.roll(share, -1)) / 2
    first = int(share.argmax())
    apart = np.abs((np.arange(24) - first + 12) % 24 - 12)
    second = int(np.where(apart >= 3, share, 0).argmax())
    out = []
    for one in (first, second):
        near = np.abs((hue - one - .5 + 12) % 24 - 12) < 1.5
        colour = np.average(dots[near], axis=0, weights=strong[near] ** 2 + 1e-9)
        out.append((colour / colour.max()).round(3).tolist())
    return out


def water(out):
    """For a stage without a screen: light at the bottom of a pool, by night and with the lamps on. Small
    waves bend it as lenses do, so it is brightest where they gather it. The last picture leads into the first."""
    (across, down), (wide, high), dice = GRID, FRAME, np.random.default_rng(7)
    y, x = np.mgrid[0:high, 0:wide] / high * 2.6  # Metres of water.
    waves = []
    for length in np.geomspace(.34, 1.7, 16):
        way = dice.uniform(0, 2 * np.pi)
        k = 2 * np.pi / length
        waves.append((k * np.cos(way), k * np.sin(way), max(1, round(3.4 / length ** .5)), dice.uniform(0, 2 * np.pi), .05 * length ** 1.6 / 4))
    sheets, side = [np.zeros((down * high, across * wide, 3), "u1") for _ in range(2)], x / x.max()
    for i in range(across * down):
        bend = np.zeros((3, high, wide))
        for a, b, turns, start, tall in waves:
            wave = -tall * np.sin(a * x + b * y - 2 * np.pi * turns * i / (across * down) + start)
            bend += np.array([a * a, b * b, a * b])[:, None, None] * wave
        net = 1 / (np.abs((1 + .5 * bend[0]) * (1 + .5 * bend[1]) - (.5 * bend[2]) ** 2) + .16)
        net = (np.clip(net / 6, 0, 1) ** 1.25)[..., None]
        for sheet, (left, right, deep, light) in zip(sheets, (((.02, .2, .42), (.16, .07, .4), .55, (.45, .85, 1)), ((0, .62, .85), (.95, .25, .62), .7, (1, .98, .9)))):
            ground = np.array(left) * (1 - side[..., None]) + np.array(right) * side[..., None]
            dots = ground * (deep + net * .6) + np.array(light) * net * .75
            top, begin = i // across * high, i % across * wide
            sheet[top:top + high, begin:begin + wide] = (dots.clip(0, 1) * 255).round()
    for number, sheet in enumerate(sheets):
        Image.fromarray(sheet).save(out / f"screen{number}.webp", quality=46, method=6)


def screens(folder, out):
    """The two pictures of the game's own screens, wandering by. The last one goes on where the first began."""
    across, down = GRID
    if not any(folder.glob("*.png")):
        return water(out)
    # The small hearts need every dot, the rainbow does not.
    for number, (name, frame, shown, deep, quality) in enumerate((("Stage_001900_lightobj_screen_heart_L", (384, 126), 200, 1, 45), ("Stage_effect_diagonal_07", (256, 84), 160, 1.9, 62))):
        tile = Image.open(folder / f"{name}.png").convert("RGB").resize((shown, shown), Image.LANCZOS)
        wide = Image.new("RGB", (frame[0] + shown, frame[1] + shown))
        for x in range(0, wide.width, shown):
            for y in range(0, wide.height, shown):
                wide.paste(tile, (x, y))
        if not number:
            # The game lays its bright picture over the dark one as light.
            glow = Image.open(folder / "Stage_effect_diagonal_07.png").convert("RGB").resize((8, 8), Image.LANCZOS).resize(wide.size, Image.BICUBIC)
            wide = Image.fromarray((np.asarray(wide, float) * .9 + np.asarray(glow, float) * .2).clip(0, 255).astype("u1"))
        sheet = Image.new("RGB", (across * frame[0], down * frame[1]))
        for i in range(across * down):
            by = i * shown / (across * down)
            sheet.paste(wide.crop((round(by), round(by), round(by) + frame[0], round(by) + frame[1])), (i % across * frame[0], i // across * frame[1]))
        # The page keeps its screen darker than the members, which would leave pale colours grey.
        ImageEnhance.Color(sheet).enhance(deep).save(out / f"screen{number}.webp", quality=quality, method=6)


# ---- Sound -------------------------------------------------------------------
def louder(commands):
    """How loud a row of commands of the game's sound system makes something: 87 has it in hundredths, 146 as a number."""
    volume = 1
    for code, value in commands:
        volume *= int.from_bytes(value, "big") / 100 if code == 87 else struct.unpack(">f", value)[0] if code == 146 else 1
    return volume


def groups(path):
    """How loud the game plays each of its groups of sounds: what is spoken more than twice as loud as the songs."""
    from cricodecs import utf
    whole, orders, found = utf.load(path.read_bytes()), [], {}
    rows = utf.load(whole.data(0, "CommandTable"))
    for i in range(rows.row_count):
        rest, split = rows.data(i, "Command"), []
        while rest:  # A number for what it does, one byte for how long it is, and then the value.
            split.append((int.from_bytes(rest[:2], "big"), rest[3:3 + rest[2]]))
            rest = rest[3 + rest[2]:]
        orders.append(split)
    rows = utf.load(whole.data(0, "CategoryTable"))
    for i in range(rows.row_count):
        number = rows.value(i, "CommandIndex")
        found[rows.value(i, "Id")] = louder(orders[number]) if number < len(orders) else 1
    return found


def heard(path, key, cue=None):
    """A sound of a bank, the first or the one with that name, as numbers in two columns, how many a
    second, and how loud the game plays it. ffmpeg does not know this kind of HCA."""
    from cricodecs import acb, hca, utf
    bank = acb.load(path.read_bytes())
    i = next(i for i in range(bank.waveform_count) if cue in (None, bank.waveform_name(i)))
    with wave.open(io.BytesIO(hca.decode(bank.waveform_bytes(i), key, bank.info().awb_info.subkey))) as told:
        rate, dots = told.getframerate(), np.frombuffer(told.readframes(told.getnframes()), "<i2").reshape(-1, told.getnchannels())
    number, rows = bank.graph.sequences[i].command_index, bank.graph.sequence_commands
    orders = [(command.code, bytes(command.payload)) for command in rows[number].commands] if number < len(rows) else []
    volume = louder(orders) * utf.load(path.read_bytes()).value(0, "AcbVolume")
    of = next((struct.unpack(f">{len(value) // 4}I", value) for code, value in orders if code == 65), ())  # The groups it belongs to.
    known = groups(path.with_name("prism.acf"))
    for group in of:
        volume *= known[group]
    return dots, rate, volume


def plain(line, rate, others):
    """A spoken line as it is clear from loudspeakers too. The game has them as two ears hear somebody close
    by: the far ear gets it later and without its high part, and where both come out of one loudspeaker they
    take the high part from each other. So the near ear counts for both sides. A voice that is duller than
    the middle of all who say something here is brought up to it. It stays as loud as it was."""
    def near(dots):
        parts = np.abs(np.fft.rfft(dots, axis=0)) ** 2
        pitch = np.fft.rfftfreq(len(dots), 1 / rate)
        low, high = (parts[(pitch >= a) & (pitch < b)].sum(0) for a, b in ((80, 1250), (1250, 10000)))
        side = int(high.argmax())
        return dots[:, side].astype("f8"), 10 * np.log10(high[side] / low[side])
    dots, bright = near(line)
    lack = max(float(np.median([near(other)[1] for other in others])) - bright, 0)
    pitch = np.fft.rfftfreq(len(dots), 1 / rate)
    dots = np.fft.irfft(np.fft.rfft(dots) * 10 ** (lack / 20 * pitch ** 2 / (pitch ** 2 + 1000 ** 2)), len(dots))
    dots *= np.sqrt((line.astype("f8") ** 2).mean() / (dots ** 2).mean())
    return np.repeat(dots[:, None], line.shape[1], 1), lack


def spoken(folder, song):
    """What the one in the middle says during the song, as [second, bank, cue]. The game plays it in a
    picture of its own, which is there once for every idol: the one whose files are in the folder counts."""
    path, found = folder / f"{song}_sequence.json", []
    for cut in json.loads(path.read_text(encoding="utf-8-sig"))["cutSceneData"] if path.is_file() else ():
        for name in dict.fromkeys(cut["cutSceneList"]):
            if (inside := folder / f"{name.lower()}.playable").is_file():
                parts = {o.path_id: o.read_typetree() for o in UnityPy.load(str(inside)).objects if o.type.name == "MonoBehaviour"}
                for k in (k for track in parts.values() if track["m_Name"] == "Cri Atom Track" for k in track["m_Clips"]):
                    about = parts[k["m_Asset"]["m_PathID"]]
                    found.append((cut["startFrame"] / RATE + k["m_Start"] - k["m_ClipIn"], folder / f"{about['cueSheet'].lower()}.acb", about["cueName"]))
    return found


def sound(path, target, key, lines=()):
    """The song as MP3, with what is spoken in it, and how long it is."""
    from cricodecs import acb
    dots, rate, loud = heard(path, key)
    for second, bank, cue in lines:
        line, its, volume = heard(bank, key, cue)
        if its != rate:
            raise SystemExit(f"{cue} is not as fast as the song")
        whole = acb.load(bank.read_bytes())
        line, lack = plain(line, rate, [heard(bank, key, whole.waveform_name(i))[0] for i in range(whole.waveform_count)])
        at = round(second * rate)
        line, dots = line[:len(dots) - at], dots.astype("f8")
        dots[at:at + len(line)] += line * (volume / loud)
        dots = dots.round().clip(-32768, 32767).astype("<i2")
        print(f"{cue} at {second:.2f}, {lack:.1f} dB brighter")
    with tempfile.NamedTemporaryFile(suffix=".wav") as file:
        with wave.open(file, "wb") as whole:
            whole.setnchannels(dots.shape[1])
            whole.setsampwidth(2)
            whole.setframerate(rate)
            whole.writeframes(dots.tobytes())
        file.flush()
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", file.name, "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "192k", str(target)], check=True)
    return round(len(dots) / rate, 3)


def share(out):
    """Costumes use some pictures more than once. Each travels one time."""
    first, names = {}, {}
    for path in sorted(out.glob("*.webp")):
        known = first.setdefault(path.read_bytes(), path.name)
        if known != path.name:
            names[path.name] = known
            path.unlink()
    for path in out.glob("*.json"):
        path.write_text(re.sub(r'"([^"]+\.webp)"', lambda found: json.dumps(names.get(found[1], found[1]), ensure_ascii=False), path.read_text(encoding="utf-8")), encoding="utf-8")


def reach(bones, driven):
    """How far, in metres, the bones that hang on each driven one lie from it. Three times as far
    for hips and legs, so that they are kept closely: a foot that stands still must not tremble."""
    names, spots = [bone[0] for bone in bones], []
    far = dict.fromkeys(driven, 0.)
    for i, (_, above, place, _) in enumerate(bones):
        turn, spot = spots[above] if i else (np.array([0., 0, 0, 1]), np.zeros(3))
        spots.append((times(turn, np.array(bones[i][3])), spot + turned(turn, np.array(place, float))))
        while above > 0:
            if names[above] in far:
                far[names[above]] = max(far[names[above]], float(np.linalg.norm(spots[i][1] - spots[above][1])))
            above = bones[above][1]
    return [far[name] * (3 if re.match("BASE|MOMO|HIZA|TSUMASAKI", name) else 1) for name in driven]


def perform(folder, out, song, place, name, height, count, length, about, changes, size):
    """One member with the dance of that place."""
    member, human, rules, bones, shapes, mouths = dressed(folder / name, out, name, (folder / f"{song}_reflectionprobe.asset").is_file(), changes, size)
    curves = clip(folder / f"{song}_{place:02}_body.asset")
    frames = min(count, len(curves[HIGH]))
    local, hips = human.pose({number: values[:frames] for number, values in curves.items()}, frames)
    local = {bone: q for i, (bone, q) in enumerate(zip(human.names, local)) if human.axes[i]}
    local |= helpers(rules, bones, local)
    local = {bone: local[bone] for bone in sorted(local)}  # In the same order for everybody.
    walk, none = way(folder / f"{song}_{place:02}_root.asset", frames), np.zeros(frames)
    moves = np.stack([-walk[:, 0], none, walk[:, 2], none, -hips[:, 0], hips[:, 1], hips[:, 2]], 1)
    turns = np.stack([steady(unit(q * [1, -1, -1, 1])) for q in local.values()], 1)
    hold = lambda table: np.concatenate([table, np.repeat(table[-1:], count - frames, 0)])
    timeline, looks = faces(folder / f"{song}_{place:02}_exp.json", shapes, length)
    said = lips(folder / f"{song.split('_', 1)[-1]}_{name}.asset")
    text = {"id": name, "name": about["name"], "zh": about.get("zh"), "color": about.get("color"), "scale": height, "bones": member.bones, "meshes": member.meshes, "shapes": [],
            "springs": member.springs, "bodies": member.bodies, "cloth": member.cloth, "morphs": member.faces, "looks": looks, "mouths": mouths, "channels": len(shapes)}
    text["pack"], small = show_squeeze.model(member.blob, member.arrays)
    (out / f"{name}.json").write_text(json.dumps(text, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (out / f"{name}.bin").write_bytes(small)
    note = f"{about['name']}: {sum(m['count'] for m in member.meshes)} vertices, {len(member.bones)} bones, {len(member.springs)} springs, {len(looks)} faces, {len(said)} changes of the lips"
    return (hold(moves), hold(turns)), list(local), timeline, said, note, reach(member.bones, [NAMES.get(bone, bone) for bone in local])


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path)
    parser.add_argument("id")
    parser.add_argument("--song", required=True)
    parser.add_argument("--cast", nargs="+", required=True, metavar="ID:HEIGHT")
    parser.add_argument("--title", required=True)
    parser.add_argument("--bpm", type=float, required=True)
    parser.add_argument("--lift", type=float, default=0, metavar="0 TO 1")
    parser.add_argument("--wash", type=float, default=0, metavar="0 TO 1")
    parser.add_argument("--peak", type=float, metavar="0 TO 1")
    parser.add_argument("--own-light", action="store_true")
    parser.add_argument("--change", nargs="+", default=[], metavar="KIND=SECOND", type=lambda text: (text.split("=")[0], float(text.split("=")[1])))
    parser.add_argument("--pictures", type=int, default=SIDE, metavar="DOTS", help="how large the largest pictures of the costumes may be")
    parser.add_argument("--key", type=int, required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"[a-z0-9-]{1,32}", args.id):
        parser.error("the id may use small letters, digits and hyphens")
    roster = {entry["id"]: entry for entry in json.loads((HERE.parent / "assets/local-models/index.json").read_text(encoding="utf-8"))}
    out = Path(tempfile.mkdtemp(prefix="show"))
    length = sound(args.folder / f"{args.song}.acb", out / f"{args.id}.mp3", args.key, spoken(args.folder, args.song))
    count = int((length + 1) * RATE)
    members = [entry.split(":") for entry in args.cast]
    if (around := args.folder / f"{args.song}_reflectionprobe.asset").is_file():
        mirrored(around, out)
    with ProcessPoolExecutor(5) as pool:
        done = list(pool.map(perform, *zip(*[(args.folder, out, args.song, place, name, float(height), count, length, roster[name], [kind for kind, _ in args.change], args.pictures) for place, (name, height) in enumerate(members, 1)])))
    takes, orders, timelines, mouths, said, reaches = zip(*done)
    print(*said, sep="\n")
    driven, cast = orders[0], [roster[name] for name, _ in members]
    if any(order != driven for order in orders):
        raise SystemExit("the members do not move the same bones")
    result = {"faces": timelines, "mouths": mouths, "cast": [name for name, _ in members]}
    moves, turns = (np.concatenate(part) for part in zip(*takes))
    pack, small = show_squeeze.dance(moves, turns, len(cast), reaches)
    (out / "dance.bin").write_bytes(small)
    share(out)
    scene = json.loads((args.folder / f"{args.song}_scenecreate.json").read_text(encoding="utf-8-sig"))["characterCreateData"]
    films = movies(args.folder / "screen", out)
    hall = lights(args.folder / f"{args.song.split('_', 1)[-1]}.playable", args.bpm, [int(one["animName"][-2:]) - 1 for one in scene], films, args.own_light, sky(args.folder / f"{args.song}.unity"))
    if not films:
        screens(args.folder / "screen", out)
    colours = [about["color"] for about in cast]
    show.keep({"id": args.id, "title": args.title, "bpm": args.bpm, "lift": args.lift, "wash": args.wash, **({"peak": args.peak} if args.peak else {}), **({"changes": [second for _, second in args.change]} if args.change else {}), "file": f"{args.id}.mp3", "length": length, "fixed": False,
               "dance": {"fps": RATE, "frames": len(moves), "bones": [NAMES.get(bone, bone) for bone in driven], "pack": pack},
               "places": [[0, [[0, 0, 0]] * len(cast)]], "parts": [[[0, round(i * count / RATE, 4)]] for i in range(len(cast))], "lips": [[0, -1]], "singers": [[0, [1] * len(cast)]],
               **hall, "pictures": len(films) or 2, "sticks": [[0, colours * 4]], "orange": [[0, 0]], **result}, out, args.folder / f"music_jacket_{args.song.split('_')[0]}.png")


if __name__ == "__main__":
    main()
