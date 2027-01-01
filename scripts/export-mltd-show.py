#!/usr/bin/env python3
"""Turn a Theater Days song into a stage show for the page.

    python3 -B scripts/export-mltd-show.py FOLDER hzwend hanazakari --costume sr018 \\
        --cast c:041fuk:162 a:052kao:165 b:039kon:143 d:048rei:164 \\
        --title "花ざかりWeekend✿" --bpm 137 --key NUMBER

FOLDER holds bundles you already have: dan_CODE_01.imo, scrobj_CODE,
song3_CODE.acb, facial_chara, the cover jacket_CODE, the pictures the script names, and for each member
cb_COSTUME_LETTER with ch_COSTUME_NUMBER. --cast lists the members in the order
of their places, each with the letter of the costume and the height in cm. Costumes
with an x before the letter are the first one in other colours: they hold no more
than the pictures, in cb_COSTUME_xb and ch_COSTUME_xb, and need cb_COSTUME_a too. A
second hairstyle follows the number, as in a:027say_v2:156. --key is
the number the songs of the game are locked with; it is not kept here.

--stand gives each member one place for the whole song, as metres across (to the
right as the audience sees it) and forwards: --stand=1:0,-1:0. Use it where the
script moves them about behind its cuts. --then gives other places from a second on,
--then 130=1.2:0,-1.2:0: they get there beforehand, a little with every step. It is
meant for the picture at the end, which may need some more room here and there.

--lift, from 0 to 1, brightens the members, the boards and the big screen, dark
passages most of all: some scripts are written for a camera close by. --wash, also
from 0 to 1, keeps the lamps and the big screen glowing where the script turns them off.

The big screen is three to one and shows the middle of each film. --beside shows square
films whole instead, that many next to each other, each further on than the one before.
Films are softened, as they would show their pixels at that size. --sharp leaves them as
they are, which suits films that are hardly enlarged, as with --beside 3.

--sides-off leaves out the two lamps of our own hall in front of the stage, left and right.

--peak, below 1, holds the light back where it is brightest and leaves the rest alone.

--fixed keeps everybody at the place of --stand and takes the ways across the stage out
of the dance. A run would then be a run on the spot, so --instead puts another passage
there: which member (from 0), from and to which second, how many seconds that passage
is ahead, and whose dance it is from.

A second version of a song has its own script and sound: name them with --script and
--song. With --each every member has a dance of their own, dan_CODE_01, dan_CODE_02 and
so on. What the members hold through the song, such as fans or microphones, comes from
chara_item_NAME.

Lyrics and cameras are left out. Needs numpy, Pillow, UnityPy and ffmpeg.

The result goes to assets/local-shows/ID, which Git ignores. Keep it to yourself.
"""

import argparse
import hashlib
import importlib.util
import json
import re
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import UnityPy
from PIL import Image, ImageFilter
from UnityPy.export import Texture2DConverter
from UnityPy.helpers.MeshHelper import MeshHandler
from UnityPy.helpers.ResourceReader import get_resource_data

HERE = Path(__file__).resolve().parent
SHOWS = HERE.parent / "assets/local-shows"
FPS = 30
# What is held can turn more than half round in a thirtieth of a second.
FINE = 2
# Models are drawn for somebody of this height.
STANDARD = 160
MOUTHS = ["M_a", "M_i", "M_u", "M_e", "M_o"]
CHANNELS = """M_a M_i M_u M_e M_o M_n M_egao M_shinken M_wide M_up M_n2 M_down M_odoroki M_narrow
B_v_r B_v_l B_hati_r B_hati_l B_agari_r B_agari_l B_odoroki_r B_odoroki_l B_down B_yori
E_metoji_r E_metoji_l E_wink_r E_wink_l E_open_r E_open_l EL_wide EL_up""".split()
# Kinds of script events, and the lights they name.
LIPS, FACE, STAGE, PLACES, SINGERS, STICKS, ORANGE, PART = 43, 45, 51, 52, 59, 64, 65, 68
LAMPS, SCREEN = (8, 9), 20
# Newer songs have one light for all members, and more lamps that may come on long before the first two.
TOGETHER, MORE_LAMPS = 29, (49, 50)
# A thing that nobody holds right now.
GONE = -99
# One moving picture of the big screen, which is three to one.
FRAME = (384, 126)


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), HERE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def objects(path, *kinds):
    for item in UnityPy.load(str(path)).objects:
        if item.type.name in kinds:
            yield item


# ---- From Unity's left-handed space to ours: x changes sides ----------------
def point(v):
    return [-v[0], v[1], v[2]]


def turn(q):
    return [q[0], -q[1], -q[2], q[3]]


def halves(*angles):
    return [(np.sin(a), np.cos(a)) for a in np.radians(angles) / 2]


def euler(x, y, z):
    """Quaternions of Unity's angles: about z first, then x, then y."""
    (sx, cx), (sy, cy), (sz, cz) = halves(x, y, z)
    return np.stack([cy * sx * cz + sy * cx * sz, sy * cx * cz - cy * sx * sz,
                     cy * cx * sz - sy * sx * cz, cy * cx * cz + sy * sx * sz], -1)


def maya(x, y, z):
    """The same for things that are held, whose angles are those of the drawing program: about x first, then y, then z."""
    (sx, cx), (sy, cy), (sz, cz) = halves(x, y, z)
    return np.stack([sx * cy * cz - cx * sy * sz, cx * sy * cz + sx * cy * sz,
                     cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz], -1)


# ---- Dance -------------------------------------------------------------------
def curve(record, times):
    about = dict(line.split(" ", 1) for line in record["attribs"] if " " in line)
    values, kind = np.array(record["values"], "f8"), about["key_type"]
    if kind == "Const":
        found = np.full(len(times), values[0])
    elif kind == "FullFrame":
        found = np.interp(times * 60, np.arange(len(values)), values)
    elif kind == "Discreate":
        found = np.interp(times, *values.reshape(-1, 2).T)
    else:
        raise SystemExit(f"Unknown curve: {kind}")
    return record["path"].split("/")[-1], about.get("property_name") or about["property_type"], found


def dance(path):
    # Some files hold the same dance a second time, packed smaller (".opt").
    clip = next(data for item in objects(path, "MonoBehaviour") if (data := item.read_typetree())["m_Name"].split(".")[0].endswith("_dan") and ".opt" not in data["m_Name"])
    seconds = np.arange(int(clip["time_length"] * FPS) + 1) / FPS
    channels = {}
    for record in clip["curves"]:
        bone, name, values = curve(record, seconds)
        channels.setdefault(bone, {})[name] = values
    root, base, zero = channels.pop("MODEL_00"), channels["BASE"], np.zeros(len(seconds))
    channels.pop("POSITION", None)
    channels.pop("SCALE_POINT", None)
    get = lambda node, name: node.get(name, zero)
    moves = np.stack([-get(root, "PositionX"), get(root, "PositionY"), get(root, "PositionZ"), -np.radians(get(root, "AngleY")),
                      -get(base, "PositionX"), get(base, "PositionY"), get(base, "PositionZ")], 1).astype("<f4")
    bones, turns = list(channels), []
    for bone in bones:
        q = euler(*(get(channels[bone], f"Angle{axis}") for axis in "XYZ")) * [1, -1, -1, 1]
        # The same turn has two signs. Keep the one next to the frame before.
        flips = np.cumprod(np.where((q[1:] * q[:-1]).sum(1) < 0, -1, 1))
        q[1:] *= flips[:, None]
        turns.append(q)
    return moves, bones, np.stack(turns, 1)


def times(a, b):
    """One turn after another."""
    (ax, ay, az, aw), (bx, by, bz, bw) = np.moveaxis(a, -1, 0), np.moveaxis(b, -1, 0)
    return np.stack([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], -1)


def turned(q, v):
    across = 2 * np.cross(q[..., :3], v)
    return v + q[..., 3:] * across + np.cross(q[..., :3], across)


BACK = np.array([-1, -1, -1, 1])


def things(path):
    """What is held through the whole song, each with its way across the stage: where, and turned how."""
    items = {item.path_id: item for item in objects(path, "AssetBundle", "AnimationClip")}
    names = next(item for item in items.values() if item.type.name == "AssetBundle").read_typetree()["m_Container"]
    for file, about in names:
        found = re.search(r"_dan_(ci_\w+)\.anim$", file)
        if not found:
            continue
        clip = items[about["asset"]["m_PathID"]].read_typetree()["m_MuscleClip"]
        stream, at = clip["m_Clip"]["data"]["m_StreamedClip"], 0
        raw, curves = struct.pack(f"<{len(stream['data'])}I", *stream["data"]), [[] for _ in range(stream["curveCount"])]
        while at < len(raw):
            begin, count = struct.unpack_from("<fi", raw, at)
            at += 8
            for _ in range(count):
                number, *shape = struct.unpack_from("<i4f", raw, at)
                at += 20
                if abs(begin) < 1e6:
                    curves[number].append((begin, *shape))
        seconds, values = np.arange(int(clip["m_StopTime"] * FPS * FINE) + 1) / (FPS * FINE), []
        for keys in map(np.array, curves):
            key = keys[np.clip(np.searchsorted(keys[:, 0], seconds + 1e-5, "right") - 1, 0, len(keys) - 1)]
            u = seconds - key[:, 0]
            values.append(((key[:, 1] * u + key[:, 2]) * u + key[:, 3]) * u + key[:, 4])
        yield found[1], np.stack(values[:3], 1) * [-1, 1, 1], maya(*values[3:6]) * [1, -1, -1, 1]


def grip(member, moves, bones, turns, where, turn_):
    """That way as seen from the hand that holds the thing, so it stays there whatever the arm does."""
    # In between two frames of the dance the arm is where the page puts it.
    frames = len(moves)
    moves, turns = ((a[at] * (1 - part) + a[np.minimum(at + 1, frames - 1)] * part) for a in (moves, turns)
                    for at, part in [(np.arange(frames * FINE) // FINE, (np.arange(frames * FINE) % FINE / FINE).reshape(-1, *(1,) * (a.ndim - 1)))])
    turns = turns / np.linalg.norm(turns, axis=-1, keepdims=True)
    frames, numbers = len(moves), {bone[0]: i for i, bone in enumerate(member.bones)}

    def world(i):
        name, above, offset, rest = member.bones[i]
        q = turns[:, bones.index(name)] if name in bones else np.tile(rest, (frames, 1))
        p = moves[:, 4:7] if name == "BASE" else np.tile(offset, (frames, 1))
        if above < 0:
            half = moves[:, 3] / 2
            return moves[:, :3] + p, times(np.stack([0 * half, np.sin(half), 0 * half, np.cos(half)], -1), q)
        up, over = world(above)
        return up + turned(over, p), times(over, q)

    count, best, away = min(frames, len(where)), None, np.inf
    for hand in ("TE_R", "TE_L"):
        p, q = (part[:count] for part in world(numbers[hand]))
        far = np.linalg.norm(where[:count] - p, axis=1)
        away = np.minimum(away, far)
        if not best or np.percentile(far, 10) < best[0]:
            best = np.percentile(far, 10), hand, turned(q * BACK, where[:count] - p), times(q * BACK, turn_[:count])
    _, hand, p, q = best
    flips = np.cumprod(np.where((q[1:] * q[:-1]).sum(1) < 0, -1, 1))
    q[1:] *= flips[:, None]
    p[away > .5] = GONE  # The game puts it far away until it is needed. It may also change hands.
    pad = lambda a: np.pad(a, ((0, frames - count), (0, 0)), mode="edge")
    return hand, pad(p), pad(q)


# ---- Script ------------------------------------------------------------------
def rgb(colour, scale=1):
    return [round(min(4, colour[k] * scale), 3) for k in "rgb"]


def tempi(path):
    """Each tempo of the song: from which second, from which tick of the script, beats a minute."""
    found = next(data["ct"] for item in objects(path, "MonoBehaviour") if "ct" in (data := item.read_typetree()))
    return [[round(change["absTime"], 3), change["tick"], change["tempo"]] for change in found]


def cues(path, members, picture, length, stand=None):
    parts = {}
    for item in objects(path, "MonoBehaviour"):
        data = item.read_typetree()
        if "scenario" in data:
            parts[data["m_Name"].rsplit("scenario_", 1)[-1]] = data
    common, wide = parts["sobj"], parts["yoko_sobj"]
    # Layers above 0 belong to the special appeals.
    events = sorted((e for part in (common, wide) for e in part["scenario"] if e["layer"] == 0), key=lambda e: e["absTime"])
    of = lambda kind: (e for e in events if e["type"] == kind)
    paces = tempi(path)
    # How long something lasts is told in ticks, 480 to a beat, which are shorter where the song is faster.
    second = lambda tick: sum((min(tick, end) - start) / 8 / pace for (_, start, pace), end in zip(paces, [p[1] for p in paces[1:]] + [float("inf")]) if tick > start)
    at, last = lambda e: round(e["absTime"], 3), lambda e: round(second(e["tick"] + e["duration"]) - second(e["tick"]), 3)
    count = len(members)
    idols = script("import-mltd-models")
    paint, names = idols.colours(), {int(entry[0][:3]): entry[2] for entry in idols.ROSTER}
    stick = lambda number: (paint.get(names.get(number)) or ("#ffffff",))[0]
    lights = lambda target: [e for e in of(STAGE) if e["target"] == target]
    lit = lambda e, scale=1: rgb(e["col"], scale) if e["on"] else [0, 0, 0]
    # What falls on each member, how much of it shows on the floor, and the line of light along their edges.
    shared = lights(TOGETHER)
    # A script that starts with a light for each member keeps them apart to the end.
    apart = {e["idol"] for e in shared if e["absTime"] == 0} >= set(range(count))
    own = [lights(1 + i) or [e for e in shared if not apart or e["idol"] == i] for i in range(count)]
    lips = list(of(LIPS))
    vowels = lambda found: [[at(e), e["param"] if e["param"] < len(MOUTHS) else -1] for e in found]

    def lamp(first, other):
        first = lights(first)
        start = next((e["absTime"] for e in first if any(lit(e))), float("inf"))
        found = [e for e in lights(other) if e["absTime"] < start] + [e for e in first if e["absTime"] >= start] or first
        # Out for a moment only: on a whole hall that is a flicker, hard on the eyes. Stay lit.
        return [e for i, e in enumerate(found) if any(lit(e)) or i + 1 == len(found) or found[i + 1]["absTime"] - e["absTime"] > .2]

    def parts_of(i):
        """The dance file is longer than the song: who dances which part of it, from when on, as seconds ahead of the song."""
        found = [[0, 0]]
        for e in of(PART):
            if e["idol"] == 11 + i and e["absTime"] < length:
                ahead = round((e["seekFrame"] - int(e["absTime"] * 60)) / 60, 4)
                if e["absTime"] == 0:
                    found[0][1] = ahead
                elif abs(ahead - found[-1][1]) > .001:
                    found.append([at(e), ahead])
        return found

    screen, pictures = [], []
    for e in lights(SCREEN):
        name = common["texs"][e["texInx"]]["name"] if 0 <= e["texInx"] < len(common["texs"]) else None
        flash = e["vjparam"]["color"]
        if name and name not in pictures:
            pictures.append(name)
            picture(name, f"screen{len(pictures) - 1}.webp", e["vjparam"]["col"], e["vjparam"]["row"])
        screen.append([at(e), last(e), pictures.index(name) if name else -1, lit(e), rgb(flash) + [round(flash["a"], 3)],
                       e["vjparam"]["col"], e["vjparam"]["row"], e["vjparam"]["speed"]])
    return {
        "places": stand if stand else [[at(e), [[-v["x"], v["z"], -v["w"]] for v in e["formation"][:count]]] for e in of(PLACES) if len(e["formation"]) >= count],
        "parts": [parts_of(i) for i in range(count)],
        "faces": [[[at(e), e["param"], int(bool(e["eyeclose"]))] for e in of(FACE) if e["idol"] == i] for i in range(count)],
        # Mostly one line for whoever sings. Songs in which two sing different words have one for each.
        **({"mouths": [vowels(e for e in lips if e["idol"] == i) for i in range(count)], "lips": []} if any(e["idol"] for e in lips) else {"lips": vowels(lips)}),
        "singers": [[at(e), e["mute"][:count]] for e in of(SINGERS)],
        "light": [[[at(e), last(e), lit(e, 2) + [round(e["col"]["a"], 3)]] for e in one] for one in own],
        "rim": [[[at(e), last(e), rgb(e["col2"]) if e["on2"] else [0, 0, 0]] for e in one] for one in own],
        "lamps": [[[at(e), last(e), lit(e)] for e in lamp(*pair)] for pair in zip(LAMPS, MORE_LAMPS)],
        "screen": screen, "pictures": len(pictures),
        "sticks": [[at(e), [stick(n) for n in e["clcols"]]] for e in of(STICKS)],
        "orange": [[at(e), e["param"]] for e in of(ORANGE)],
    }


# ---- Members -----------------------------------------------------------------
def around(cube):
    """The six sides that metal mirrors, as one picture of everything around it."""
    size, stream = cube.m_Width, cube.m_StreamData
    data = bytes(cube.image_data or b"") or bytes(get_resource_data(stream.path, cube.object_reader.assets_file, stream.offset, stream.size))
    one = len(data) // 6
    sides = [np.asarray(Texture2DConverter.parse_image_data(data[i * one:(i + 1) * one], size, size, cube.m_TextureFormat, cube.object_reader.version,
                                                            cube.object_reader.platform, flip=False).convert("RGB")) for i in range(6)]
    return panorama(sides, size)


def panorama(sides, size, side=64):
    """Six square pictures of the world as one, which is SIDE wide and half as high."""
    wide, high = np.meshgrid((np.arange(side) + .5) / side * 2 * np.pi - np.pi, np.pi / 2 - (np.arange(side // 2) + .5) / (side // 2) * np.pi)
    x, y, z = np.sin(wide) * np.cos(high), np.sin(high), np.cos(wide) * np.cos(high)
    way, found = np.stack([x, y, z]), np.zeros((side // 2, side, 3), "u1")
    main = np.abs(way).argmax(0)
    for side, (axis, sign, across, down) in enumerate([(0, 1, -z, -y), (0, -1, z, -y), (1, 1, x, z), (1, -1, x, -z), (2, 1, x, -y), (2, -1, -x, -y)]):
        here = (main == axis) & (way[axis] * sign > 0)
        far = np.abs(way[axis][here])
        u, v = (np.clip(((c[here] / far + 1) / 2 * size).astype(int), 0, size - 1) for c in (across, down))
        found[here] = sides[side][v, u]
    return Image.fromarray(found)


def sway(text):
    """Springs and the shapes they bounce off, from the settings beside a model."""
    shapes, springs, count, common = [], [], {}, {}
    for block in re.split(r"\n(?=\S)", text):
        head, *lines = block.split("\n")
        kind, _, path = head.partition(": ")
        fields = dict(line.strip().split(": ", 1) for line in lines if ": " in line)
        bone = path.strip().split("/")[-1]
        numbers = lambda name: [float(v) for v in fields[name].split(",")]
        if kind == "SwayManager":
            common = fields
        elif kind == "SwayCollider":
            number = count[bone] = count.get(bone, -1) + 1
            shapes.append({"key": f"{bone}#{number}", "bone": bone, "kind": fields["type"], "radius": float(fields["radius"]),
                           "length": float(fields["distance"]) if fields["type"] == "Capsule" else 0, "axis": "XYZ".index(fields["axis"]),
                           "offset": point(numbers("offset"))})
            if fields["type"] == "Bridge":  # From this bone to another one.
                shapes[-1]["to"] = fields["bridgetgt"].split("/")[-1]
        elif kind == "SwayBone":
            limits, skirt = [float(fields[name]) for name in ("minYAngle", "maxYAngle", "minZAngle", "maxZAngle")], fields.get("isSkirt") == "True"
            if fields["refParam"] == "Manager" and not skirt:
                fields = {**fields, **{name: common[name] for name in ("stiffnessForce", "dragForce", "followForce", "gravity")}}
            springs.append({"bone": bone, "radius": float(fields["radius"]), "drag": float(fields["dragForce"]), "stiff": float(fields["stiffnessForce"]),
                            "limit": max(map(abs, limits)) if fields["limitAngle"] == "True" else 180, "skirt": skirt,
                            "range": limits if fields["limitAngle"] == "True" else None, "follow": float(fields["followForce"]),
                            "gravity": numbers("gravity")[1], "twice": fields.get("hitTwice") == "True",
                            "hits": [value.split("/")[-1] for name, value in fields.items() if name.isdigit()]})
    return shapes, springs


class Member:
    def __init__(self):
        self.bones, self.index, self.blob = [], {}, bytearray()
        self.meshes, self.shapes, self.springs, self.faces = [], [], [], {}
        self.paint = {}  # Pictures to take instead of those the model names.

    def add(self, values):
        self.blob += b"\0" * (-len(self.blob) % 4)
        start = len(self.blob)
        self.blob += values.tobytes()
        return [start, values.size]

    def read(self, path, out):
        nodes, meshes = {}, []
        for item in objects(path, "Transform", "SkinnedMeshRenderer", "TextAsset"):
            if item.type.name == "Transform":
                node = item.read()
                nodes[item.path_id] = node.m_GameObject.read().m_Name, node.m_Father.path_id, node
            elif item.type.name == "SkinnedMeshRenderer":
                meshes.append(item.read())
            else:
                shapes, springs = sway(item.read().m_Script)
                self.shapes += shapes
                self.springs += springs

        def bone(key):
            """Number of a bone, added after its parents. The head brings its own neck."""
            name, parent, node = nodes[key]
            if name in self.index:
                return self.index[name]
            above = bone(parent) if parent in nodes else -1
            p, r = node.m_LocalPosition, node.m_LocalRotation
            self.index[name] = len(self.bones)
            self.bones.append([name, above, [round(v, 5) for v in point([p.x, p.y, p.z])], [round(v, 6) for v in turn([r.x, r.y, r.z, r.w])]])
            return self.index[name]

        moving = {spring["bone"] for spring in self.springs}
        for key, (name, parent, _) in nodes.items():
            if name in moving or parent in nodes and nodes[parent][0] in moving or re.search(r"__(rot|slerp|twist)", name):
                bone(key)
        for renderer in meshes:
            self.mesh(renderer, renderer.m_Mesh.read(), [bone(b.path_id) for b in renderer.m_Bones], out)

    def rest(self, i):
        """Where a bone is while nobody dances, and turned how."""
        p, q = np.zeros(3), np.array([0., 0, 0, 1])
        while i >= 0:
            _, i, offset, turn_ = self.bones[i]
            p, q = np.array(offset) + turned(np.array(turn_), p), times(np.array(turn_), q)
        return p, q

    def hold(self, name, hand, path, out):
        """Something in the hand: a bone of its own, which rests where the thing was drawn."""
        above = self.index[hand]
        p, q = self.rest(above)
        self.index[name] = len(self.bones)
        self.bones.append([name, above, [round(float(v), 5) for v in turned(q * BACK, -p)], [round(float(v), 6) for v in q * BACK]])
        for item in objects(path, "MeshRenderer"):
            renderer = item.read()
            mesh = next(c.component.read() for c in renderer.m_GameObject.read().m_Component if c.component.type.name == "MeshFilter").m_Mesh.read()
            self.mesh(renderer, mesh, [self.index[name]], out)

    def mesh(self, renderer, mesh, bones, out):
        handler = MeshHandler(mesh)
        handler.process()
        count, flip = handler.m_VertexCount, np.array([-1, 1, 1])
        table = lambda values, width: np.array(values, "f8").reshape(count, -1)[:, :width]
        bones = np.array(bones)
        slots = np.array(handler.m_BoneIndices, "i8").reshape(count, -1) if handler.m_BoneIndices else np.zeros((count, 1), "i8")
        weights = np.array(handler.m_BoneWeights, "f8").reshape(count, -1) if handler.m_BoneWeights else (np.arange(slots.shape[1]) == 0) * np.ones((count, 1))
        slots, weights = (np.pad(a, ((0, 0), (0, max(0, 4 - a.shape[1]))))[:, :4] for a in (slots, weights))
        weights = weights / weights.sum(1, keepdims=True)
        # Most meshes are drawn where they belong on the body, but some, like a flower for the hair, around
        # a middle of their own. What the mesh knows of its bones puts either kind in its place.
        put = np.tile(np.eye(4)[:3], (len(bones), 1, 1))
        for i, bind in enumerate(mesh.m_BindPose[:len(bones)]):
            bind = np.array([[getattr(bind, f"e{row}{column}") for column in range(4)] for row in range(3)]) * np.outer(flip, [*flip, 1])
            p, q = self.rest(bones[i])
            put[i] = turned(q, bind.T).T
            put[i, :, 3] += p
        put = np.einsum("vk,vkij->vij", weights, put[slots])
        normals = np.einsum("vij,vj->vi", put[:, :, :3], table(handler.m_Normals, 3) * flip)
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
        about = {
            "name": renderer.m_GameObject.read().m_Name, "count": count,
            "position": self.add((np.einsum("vij,vj->vi", put[:, :, :3], table(handler.m_Vertices, 3) * flip) + put[:, :, 3]).astype("<f4")), "normal": self.add(normals.astype("<f4")),
            "uv": self.add(table(handler.m_UV0, 2).astype("<f4")), "joints": self.add(bones[slots].astype("<u2")), "weights": self.add(weights.astype("<f4")), "parts": []}
        for i, triangles in enumerate(handler.get_triangles()):
            order = np.array(triangles, "i8").reshape(-1, 3)[:, ::-1]
            material = renderer.m_Materials[min(i, len(renderer.m_Materials) - 1)].read()
            if not any(t.m_Texture.path_id for _, t in material.m_SavedProperties.m_TexEnvs):
                continue  # A leftover of the modelling program, without a picture.
            part = self.material(material, out)
            about["parts"].append({**part, "index": self.add(order.ravel().astype("<u2"))})
        if any("sheen" in part for part in about["parts"]) and handler.m_UV1:
            about["uv2"] = self.add(table(handler.m_UV1, 2).astype("<f4"))
        if mesh.m_Shapes and mesh.m_Shapes.channels:
            shapes = mesh.m_Shapes
            for channel in shapes.channels:
                shape = shapes.shapes[channel.frameIndex + channel.frameCount - 1]
                moves = shapes.vertices[shape.firstVertex:shape.firstVertex + shape.vertexCount]
                name = channel.name.split(".")[-1]
                if moves and name in CHANNELS:
                    self.faces[CHANNELS.index(name)] = [self.add(np.array([v.index for v in moves], "<u2")),
                                                        self.add(np.einsum("vij,vj->vi", put[[v.index for v in moves], :, :3], np.array([[v.vertex.x, v.vertex.y, v.vertex.z] for v in moves]) * flip).astype("<f4"))]
            about["face"] = True
        self.meshes.append(about)

    def material(self, source, out):
        saved = source.m_SavedProperties
        pictures = {name: t.m_Texture.read() for name, t in saved.m_TexEnvs if t.m_Texture.path_id and name in ("_MainTex", "_SubTex")}
        pictures = {name: self.paint.get(t.m_Name, t) for name, t in pictures.items()}
        colours, floats = dict(saved.m_Colors), dict(saved.m_Floats)
        shader, main = source.m_Shader.read().m_ParsedForm.m_Name, pictures["_MainTex"]
        image, eye = main.image.convert("RGBA"), shader.endswith("CharEye")
        if eye and "_SubTex" in pictures:  # The light in the eye is a second layer.
            image = Image.alpha_composite(image, pictures["_SubTex"].image.convert("RGBA").resize(image.size))
        cut = floats.get("_IsCutOff", 0) > 0 or shader.endswith(("CutOff", "Alpha"))
        if not cut:
            image = image.convert("RGB")
        about, number = {}, lambda name: round(floats.get(name, 0), 3)
        glows = shader.split("/")[-1].startswith("Chr_Glow") and "_SubTex" in pictures
        cube = next((t.m_Texture.read() for name, t in saved.m_TexEnvs if name == "_Cube" and t.m_Texture.path_id), None) if number("_UseReflect") else None
        if glows or cube:
            # Which parts shine by themselves, or like metal. Kept in the upper half of the alpha, so that no colour gets lost.
            mask = np.asarray(main.image.convert("RGBA"), "f4")[..., 3] / 255
            if glows:
                mask = mask * np.asarray(pictures["_SubTex"].image.convert("RGBA").resize(image.size), "f4")[..., 1] / 255 > .5
                about["glow"] = 1
            else:
                about["shine"] = [f"{cube.m_Name}.webp", number("_Reflection")]
                around(cube).save(out / about["shine"][0], quality=92, method=6)
            if not cut:
                image.putalpha(Image.fromarray((128 + 127 * mask).astype("u1")))
        if shader.split("/")[-1].startswith("Chr_Hair") and "_SubTex" in pictures:
            sheen = pictures["_SubTex"]
            sheen.image.convert("RGBA").save(out / f"{sheen.m_Name}.webp", quality=92, method=6, exact=True)
            about["sheen"] = [f"{sheen.m_Name}.webp", number("_SpecTex_Fade"), round(number("_SpecTex_Vector_X") / 10, 4), round(number("_SpecTex_Vector_Y") / 10, 4),
                              round(number("_SpecTex_Move") * number("_SpecTex_Move2"), 4)]
        # Two materials may use one picture in different ways.
        file = f"{main.m_Name}{'_glow' if glows else '_shine' if cube and not cut else ''}.webp"
        image.save(out / file, quality=92, method=6)
        shade, ink = colours.get("_AmbientColor"), colours.get("_OutlineColor")
        kind = "eye" if eye else "skin" if "skin" in source.m_Name else next((k for k in ("face", "hair") if k in source.m_Name), "cloth")
        return {"map": file, "kind": kind, "shade": rgb({k: getattr(shade, k) for k in "rgb"}) if shade and not eye else [1, 1, 1],
                "cut": cut, "double": floats.get("_CullMode", 2) == 0,
                "line": rgb({k: getattr(ink, k) for k in "rgb"}) if ink and not cut and not eye and "NoOutline" not in shader else False, **about}


# ---- Sound -------------------------------------------------------------------
def sound(path, target, key):
    data = next(objects(path, "TextAsset")).read().m_Script
    return unlock(data.encode("utf-8", "surrogateescape") if isinstance(data, str) else bytes(data), target, key)


def unlock(data, target, key):
    """The first sound of a sound bank as MP3, and how long it is."""
    bank = data[data.index(b"AFS2"):]
    size, (width, count, align, subkey) = bank[5], struct.unpack_from("<HIHH", bank, 6)
    start = 16 + count * width
    begin, end = (int.from_bytes(bank[start + i * size:start + (i + 1) * size], "little") for i in (0, 1))
    stream = bank[(begin + align - 1) // align * align:end]
    blocks, delay, padding = struct.unpack_from(">IHH", stream, 16)
    with tempfile.NamedTemporaryFile(suffix=".hca") as raw:
        raw.write(stream)
        raw.flush()
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-hca_lowkey", str(key & 0xffffffff), "-hca_highkey", str(key >> 32),
                        "-hca_subkey", str(subkey), "-i", raw.name, "-map_metadata", "-1",
                        "-af", f"atrim=start_sample={delay}:end_sample={blocks * 1024 - padding},asetpts=PTS-STARTPTS",
                        "-c:a", "libmp3lame", "-b:a", "192k", str(target)], check=True)
    return round((blocks * 1024 - delay - padding) / 44100, 3)


def share(out):
    """Cloth that shines and cloth that does not often come from one picture. Under two names it would travel twice."""
    first, same = {}, {}
    for path in sorted(out.glob("*.webp")):
        same[path.name] = first.setdefault(path.read_bytes(), path.name)
    about = {path: json.loads(path.read_text(encoding="utf-8")) for path in out.glob("*.json")}
    parts = [part for member in about.values() for mesh in member["meshes"] for part in mesh["parts"]]
    for part in parts:
        part["map"] = same[part["map"]]
    used = {part["map"] for part in parts} | {part[key][0] for part in parts for key in ("sheen", "shine") if key in part}
    for name, kept in same.items():
        if name != kept and name not in used:
            (out / name).unlink()
    for path, member in about.items():
        path.write_text(json.dumps(member, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def cover(jacket, out, load=lambda path: UnityPy.load(str(path)).objects):
    """The cover of the record, for the list of songs."""
    image = max((item.read().image for item in load(jacket) if item.type.name == "Texture2D"), key=lambda image: image.width)
    image.convert("RGB").resize((256, 256), Image.LANCZOS).save(out / "cover.webp", quality=82, method=6)


def keep(show, out, jacket, **how):
    """Name the finished show by what is in it and put it where the page looks. It can do without a cover."""
    # Pages keep the files under this name until something in them changes.
    show["made"] = hashlib.sha256(json.dumps(show, sort_keys=True).encode() + b"".join(path.read_bytes() for path in sorted(out.iterdir()))).hexdigest()[:12]
    (out / "show.json").write_text(json.dumps(show, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    if jacket.is_file():
        cover(jacket, out, **how)
    target = SHOWS / show["id"]
    if target.exists():
        shutil.rmtree(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(out, target)
    target.chmod(0o755)
    print(f"{show['title']}: {show['length']} s, {sum(f.stat().st_size for f in target.iterdir()) / 1e6:.1f} MB in {target.relative_to(HERE.parent)}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path)
    parser.add_argument("code")
    parser.add_argument("id")
    parser.add_argument("--costume", required=True)
    parser.add_argument("--cast", nargs="+", required=True, metavar="LETTER:NUMBER:HEIGHT")
    parser.add_argument("--stand", type=lambda text: text.split(","), metavar="ACROSS:FORWARDS,...")
    parser.add_argument("--then", nargs="+", default=[], metavar="SECOND=ACROSS:FORWARDS,...")
    parser.add_argument("--lift", type=float, default=0, metavar="0 TO 1")
    parser.add_argument("--wash", type=float, default=0, metavar="0 TO 1")
    parser.add_argument("--peak", type=float, metavar="0 TO 1")
    parser.add_argument("--sides-off", action="store_true")
    parser.add_argument("--beside", type=int, default=1, metavar="FILMS")
    parser.add_argument("--sharp", action="store_true")
    parser.add_argument("--fixed", action="store_true")
    parser.add_argument("--together", action="store_true",
                        help="passages the members dance half a second or so after each other are danced at once: the game cuts away while they fall behind")
    parser.add_argument("--instead", nargs="+", default=[], metavar="MEMBER:FROM:TO:AHEAD:WHOSE")
    parser.add_argument("--script", metavar="CODE")
    parser.add_argument("--song", metavar="CODE")
    parser.add_argument("--each", action="store_true")
    parser.add_argument("--title", required=True)
    parser.add_argument("--bpm", type=float, required=True)
    parser.add_argument("--key", type=int, required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"[a-z0-9-]{1,32}", args.id):
        parser.error("the id may use small letters, digits and hyphens")
    stand = [[float(start), [[*map(float, place.split(":")), 0] for place in places]] for start, places in
             [(0, args.stand or []), *((start, places.split(",")) for start, places in (entry.split("=") for entry in args.then))]]
    if (args.stand or args.then) and any(len(places) != len(args.cast) for _, places in stand):
        parser.error("--stand and --then need a place for every member")
    bundle = lambda name: args.folder / f"{name}.unity3d"
    members = [entry.split(":") for entry in args.cast]
    roster = {entry[0]: entry for entry in script("import-mltd-models").ROSTER}
    paint = script("import-mltd-models").colours()
    out = Path(tempfile.mkdtemp(prefix="show"))

    def picture(name, file, columns, rows):
        """A sheet of frames for the screen, each 128 pixels wide in the game. Enlarged as they
        are they show their pixels, so every frame is drawn larger and softened by itself."""
        sheet = next(objects(bundle(name), "Texture2D")).read().image.convert("RGB")
        w, h = sheet.width // columns, sheet.height // rows
        if w < 16:  # One plain colour.
            sheet.save(out / file, lossless=True)
            return
        count, beside, large = columns * rows, args.beside, Image.new("RGB", (columns * FRAME[0], rows * FRAME[1]))
        melt = FRAME[0] // beside // 8 if beside > 1 else 0  # So far they reach into each other.
        size = (FRAME[0] + melt * (beside - 1)) // beside, FRAME[1]
        tall = w * size[1] / size[0]

        def frame(i):
            x, y = i % columns, i // columns
            top = (h - tall) / 2  # Leave out a little above and below.
            drawn = sheet.crop((x * w, y * h, (x + 1) * w, (y + 1) * h)).resize(size, Image.LANCZOS, (0, top, w, top + tall))
            return drawn if args.sharp else drawn.filter(ImageFilter.GaussianBlur(size[0] / w * 1.25))

        edge = Image.linear_gradient("L").rotate(90).resize((max(1, melt), size[1]))
        mask = Image.new("L", size, 255)
        mask.paste(edge, (0, 0))
        for i in range(count):
            x, y = i % columns * FRAME[0], i // columns * FRAME[1]
            for k in range(beside):
                large.paste(frame((i + k * count // beside) % count), (x + k * (size[0] - melt), y), mask if k else None)
        large.save(out / file, quality=86, method=6)

    length = sound(bundle(f"song3_{args.song or args.code}.acb"), out / f"{args.id}.mp3", args.key)
    # Dances of their own are kept one after another, each held at its end for as long as the song lasts.
    takes, ends = [], [0]
    for number in range(len(members) if args.each else 1):
        moves, bones, turns = dance(bundle(f"dan_{args.code}_{number + 1:02}.imo"))
        rest = max(0, int((length + 2) * FPS) - len(moves)) if args.each else 0
        takes.append([np.pad(a, ((0, rest), *((0, 0),) * (a.ndim - 1)), mode="edge") for a in (moves, turns)])
        ends.append(ends[-1] + len(moves) + rest)
    moves, turns = (np.concatenate(part) for part in zip(*takes))
    held = [list(things(bundle(f"dan_{args.code}_{number + 1:02}.imo"))) for number in range(len(takes))]
    if any([item for item, _, _ in take] != [item for item, _, _ in held[0]] for take in held):
        raise SystemExit("The members do not hold the same things")
    grips = []  # For each dance.
    show = {"id": args.id, "title": args.title, "bpm": args.bpm, "lift": args.lift, "wash": args.wash, "file": f"{args.id}.mp3", "length": length,
            "dance": {"fps": FPS, "frames": len(moves), "bones": bones}, **cues(bundle(f"scrobj_{args.script or args.code}"), members, picture, length, args.stand and stand), "cast": []}
    paces = tempi(bundle(f"scrobj_{args.script or args.code}"))
    if len(paces) > 1:
        show["tempi"] = [[start, pace] for start, _, pace in paces]
    if args.each:
        show["parts"] = [[[at, round(ahead + ends[i] / FPS, 4)] for at, ahead in part] for i, part in enumerate(show["parts"])]
    if args.together:
        for i, part in enumerate(show["parts"]):
            kept = part[:1]
            for change in part[1:]:
                if abs(change[1] - kept[-1][1]) > 2:
                    kept.append(change)
            show["parts"][i] = kept
    for entry in args.instead:
        who, start, end, ahead, whose = map(float, entry.split(":"))
        part, offset = show["parts"][int(who)], lambda i: ends[int(i)] / FPS if args.each else 0
        after = [ahead_ for at_, ahead_ in part if at_ <= end][-1]
        part[:] = sorted([p for p in part if not start <= p[0] <= end] + [[start, round(ahead + offset(whose), 4)], [end, after]])
    if args.sides_off:
        show["sidesOff"] = True
    if args.fixed:
        show["fixed"] = True
    if args.peak:
        show["peak"] = args.peak
    used = {face for line in show["faces"] for _, face, _ in line}
    looks = next(objects(bundle("facial_chara"), "MonoBehaviour")).read_typetree()["charaParams"]
    for place, (letter, number, height) in enumerate(members):
        member, take = Member(), place if args.each else 0
        if letter.startswith("x"):
            member.paint = {t.m_Name.replace(f"_{letter}_", "_a_"): t for part in ("cb", "ch") for item in objects(bundle(f"{part}_{args.costume}_{letter}"), "Texture2D") for t in [item.read()]}
            letter = "a"
        member.read(bundle(f"cb_{args.costume}_{letter}"), out)
        member.read(bundle(f"ch_{args.costume}_{number}"), out)
        if len(grips) <= take:  # All members have the same arms.
            grips.append([grip(member, takes[take][0], bones, takes[take][1], where, turn_) for _, where, turn_ in held[take]])
        for i, (item, _, _) in enumerate(held[take]):
            member.hold(f"PROP_{i}", grips[take][i][0], bundle("chara_item_" + "_".join(item.split("_")[:2])), out)
        number = number.split("_")[0]
        _, name, japanese, chinese = roster[number]
        faces = next(entry["expressions"] for entry in looks if entry["cid"] == number)
        sparse = lambda values: {i: round(v / 100, 3) for i, v in enumerate(values[:32]) if v}
        about = {"id": name, "name": japanese, "zh": chinese, "color": paint[japanese][0], "scale": round(float(height) / STANDARD, 4),
                 "bones": member.bones, "meshes": member.meshes, "shapes": member.shapes, "springs": member.springs, "morphs": member.faces,
                 "looks": {n: [sparse(faces[n][f"param32{state}"]) for state in ("open", "close")] for n in sorted(used)}}
        (out / f"{name}.json").write_text(json.dumps(about, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        (out / f"{name}.bin").write_bytes(member.blob)
        show["cast"].append(name)
        print(f"{japanese}: {sum(m['count'] for m in member.meshes)} vertices, {len(member.bones)} bones, {len(member.springs)} springs")
    data = moves.astype("<f4").tobytes() + (turns * 32767).round().astype("<i2").tobytes()
    if held[0]:
        reach, ways = (np.concatenate([np.stack([one[part] for one in take], 1) for take in grips]) for part in (1, 2))
        show["dance"]["things"] = {"names": [f"PROP_{i}" for i in range(len(held[0]))], "fps": FPS * FINE, "frames": len(reach)}
        data += reach.astype("<f4").tobytes() + (ways * 32767).round().astype("<i2").tobytes()
    (out / "dance.bin").write_bytes(data)
    share(out)
    keep(show, out, bundle(f"jacket_{args.code}"))


if __name__ == "__main__":
    main()
