#!/usr/bin/env python3
"""Turn a Starlight Stage song into a stage show for the page.

    python3 -B scripts/export-cgss-show.py FOLDER muzyuryoku-shuttle --script muzyuryokushuttle_another \\
        --song 9022 --sound song_9022_another.acb --costume 7067 \\
        --cast momoka:145 arisu:141 miria:140 risa:142 koharu:140 --singers momoka \\
        --title "無重力シャトル" --bpm 145 --key NUMBER

FOLDER holds files of the game you already have: 3d_cutt_SCRIPT, a dance for each member as
3d_cutt_an_chr_sonSONG_01_legacy and so on, the films of the big screen as
3d_uvm_uv_movie_musicSONG_001, the sound, and for each member the head, body, pictures and
cloth of the costume, whose last three digits are the idol's own number.

--cast lists the members in the order of the game's places: centre, left, right, far left, far
right as the audience sees them, each with the height in cm. They walk and run as in the
dance, which is one whole for all of them; the script only moves them about for close-ups,
and that is left out. --back is how far behind the middle of our stage that happens. --stand
holds each one at a place for the whole song instead, metres across (to the right) and
forwards, and --instead then puts other passages of the dance in place of a run. --singers names who moves the lips
to the song, for versions sung by some of them only. --key is the number the songs of the game
are locked with; it is not kept here.

The members are lit by the script's own colours, and its lamps come along: beams from the
rig and the floor, one from above for each member, the strips and the spots on the boards.
Cameras, props and what flies about are left out. Needs numpy, Pillow, UnityPy, lz4 and
ffmpeg. The result goes to assets/local-shows/ID, which Git ignores. Keep it to yourself.
"""

import argparse
import importlib.util
import json
import random
import re
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent


def script(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), HERE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


show, idol = script("export-mltd-show"), script("import-cgss-model")

HIP = 1.019  # How high the hip of the middle of the three builds is. All dances are made for that one.
RATE = 60  # The script counts sixty frames a second.
# The page moves these bones itself and knows them by the names of the first shows.
NAMES = {"Root": "BASE", "Head": "ATAMA"} | {f"{a}_{side}": f"{b}_{side}" for side in "LR" for a, b in (("Thigh", "MOMO"), ("Knee", "HIZA"), ("Ankle", "TSUMASAKI"))}
JOINTS = {name: bone for bone, name in idol.BONES.items()}
# Which of the numbered dances belongs to which place: they go across the stage.
DANCES = (3, 2, 4, 1, 5)
# What the numbers of the script mean, as the controller beside every head has it.
VOWELS = "aiueo"
MOUTH = {6: "mouth_n", 7: "mouth_n_laugh", 8: "mouth_n_smile", 0: "mouth_close", 10: "mouth_smile", 11: "mouth_wink", 12: "mouth_halfDeep", 13: "mouth_laugh"}
EYES = {0: "open", 1: "openBig", 2: "openWink", 3: "openLaugh", 20: "half", 21: "halfDeep", 10: "close", 11: "closeSmile", 12: "closeWink", 13: "closeDeep"}
SPECIAL = (1, 2, 10, 11, 12)  # Faces of their own that every head has.
OPEN = {0, 1, 2, 3}
FRAME = (384, 126)  # One picture of our screen, which is three to one. The game's is not as wide.
SHAPE = 1.86
FILM = 30  # Pictures a second.


def keys(track):
    return (track.get("keys") or track)["thisList"]


def seconds(key):
    return round(key["frame"] / RATE, 3)


def fades(track, colour):
    """Colours as [from, seconds, colour]. A key says how it is reached from the one before."""
    found, before = [], 0
    for key in keys(track):
        at = seconds(key)
        found.append([before, round(at - before, 3), colour(key)] if key["interpolateType"] and found else [at, 0, colour(key)])
        before = at
    # A track that stays as it is needs no more entries.
    return [entry for i, entry in enumerate(found) if not i or entry[2] != found[i - 1][2] or i + 1 < len(found) and found[i + 1][2] != entry[2]]


def shine(key, name="color"):
    return [round(key[name][c] * key["f32"], 3) for c in "rgb"]


# ---- Dance -------------------------------------------------------------------
def sample(curve, times):
    """Unity's curves: cubic between two keys, with a slope at each end."""
    table = lambda part: np.array([[key[part][axis] for axis in key[part]] for key in curve["m_Curve"]], "f8")
    at, value, into, out = np.array([key["time"] for key in curve["m_Curve"]]), table("value"), table("inSlope"), table("outSlope")
    if len(at) < 2:
        return np.repeat(value, len(times), 0)
    i = np.clip(np.searchsorted(at, times, "right") - 1, 0, len(at) - 2)
    step = (at[i + 1] - at[i])[:, None]
    u = np.clip((times - at[i])[:, None] / step, 0, 1)
    a, b = np.where(np.isfinite(out[i]), out[i], 0) * step, np.where(np.isfinite(into[i + 1]), into[i + 1], 0) * step
    return (2 * u ** 3 - 3 * u ** 2 + 1) * value[i] + (u ** 3 - 2 * u ** 2 + u) * a + (3 * u ** 2 - 2 * u ** 3) * value[i + 1] + (u ** 3 - u ** 2) * b


def dance(path, length):
    clip = next(o.read_typetree() for o in idol.load(path) if o.type.name == "AnimationClip")
    times, bones, turns = np.arange(int((length + 2) * RATE)) / RATE, [], []
    for track in clip["m_RotationCurves"]:
        bone = track["path"].split("/")[-1]
        if "Attach" in bone:
            continue
        q = sample(track["curve"], times) * [1, -1, -1, 1]
        q /= np.linalg.norm(q, axis=1, keepdims=True)
        q[1:] *= np.cumprod(np.where((q[1:] * q[:-1]).sum(1) < 0, -1, 1))[:, None]
        bones.append(NAMES.get(bone, bone))
        turns.append(q)
    place = sample(next(track["curve"] for track in clip["m_PositionCurves"] if track["path"].endswith("/Root")), times) * [-1, 1, 1]
    # The page wants the way across the stage and the sway of the hip apart.
    reach = np.exp(-.5 * (np.arange(-90, 91) / RATE / .4) ** 2)
    way = np.stack([np.convolve(np.pad(place[:, k], 90, mode="edge"), reach / reach.sum(), "valid") for k in (0, 2)], 1)
    none = np.zeros(len(times))
    return np.stack([way[:, 0], none, way[:, 1], none, place[:, 0] - way[:, 0], place[:, 1], place[:, 2] - way[:, 1]], 1), bones, np.stack(turns, 1)


# ---- Faces -------------------------------------------------------------------
def faces(track, number):
    """Every change of a face, as the names of the poses for mouth, left and right eye. Also the same with eyes shut."""
    events = {}
    for part in ("faceKeys", "mouthKeys", "eyeKeys"):
        for key in keys(track[part]):
            events.setdefault(key["frame"], {})[part] = key
    now, found = {}, []
    for frame in sorted(events):
        now |= events[frame]
        face = now.get("faceKeys", {}).get("faceFlag", 0)
        face = face if face in SPECIAL else 0
        flag, large = (now.get("mouthKeys", {}).get(name, other) for name, other in (("mouthFlag", 7), ("mouthSizeFlag", 0)))
        mouth = f"mouth_{VOWELS[flag - 1]}{'' if large else '_half'}" if 1 <= flag <= 5 else f"mouth_close{face}" if face and flag not in (6, 7, 8) else MOUTH.get(flag, "mouth_n_laugh")
        eyes, shut = [], []
        for side in "LR":
            flag = now.get("eyeKeys", {}).get(f"eye{side}Flag", 0)
            kind = EYES.get(flag, "open")
            eyes.append(f"eye{side}_{re.match('open|half|close', kind)[0].replace('half', 'open')}{face}" if face else f"eye{side}_{kind}")
            shut.append(f"eye{side}_close{face or ''}")
        found.append((frame / RATE, (mouth, *eyes), (mouth, *shut), all(now.get("eyeKeys", {}).get(f"eye{side}Flag", 0) in OPEN for side in "LR")))
    # Nobody blinks in the script: the game does that by itself while the eyes are open.
    chance, out = random.Random(number), []
    for i, (at, look, shut, awake) in enumerate(found):
        end = found[i + 1][0] if i + 1 < len(found) else at
        out.append((at, look, shut, 0))
        at += chance.uniform(.8, 3)
        while awake and at < end - .5:
            out += [(at, look, shut, 1), (at + .12, look, shut, 0)]
            at += chance.uniform(2, 4.5)
    return out


# ---- Members -----------------------------------------------------------------
class Member(show.Member):
    """A figure in the page's own form. Bones that never move by themselves are left out."""

    def __init__(self, model, moving):
        super().__init__()
        self.model, keep = model, set()
        for name in moving:
            i = model.by_name[name]
            while i and i not in keep and model.names[i] != "Position":
                keep.add(i)
                i = model.nodes[i]["parent"]
        self.top = model.by_name["Position"]
        for i in sorted(keep | {self.top}, key=lambda i: (len(list(model.above(i))), i)):
            node, name = model.nodes[i], NAMES.get(model.names[i], model.names[i])
            self.index[i] = len(self.bones)
            above = -1 if i == self.top else self.index[node["parent"]]
            self.bones.append([name, above, [round(v, 5) for v in show.point(node["t"])], [round(v, 6) for v in show.turn(node["r"])]])

    def slot(self, i):
        while i and i not in self.index:
            i = self.model.nodes[i]["parent"]
        return self.index.get(i, 0)

    def wear(self, name, mesh, points, parts, faces=None):
        """points: where the vertices are. parts: triangles with what they are made of. faces: how far each pose moves every vertex."""
        used, flat = np.unique(np.concatenate([triangles for triangles, _ in parts]), return_inverse=True)
        flat, flip, count = flat.reshape(-1, 3), np.array([-1, 1, 1]), len(used)
        skin = np.array([self.model.world(bone) for bone in mesh.bones]) @ mesh.binds
        normal = np.einsum("vk,vkij,vj->vi", mesh.weights, skin[mesh.slots][..., :3, :3], mesh.nrm)[used]
        normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
        share, slots = np.zeros((count, len(self.bones))), np.array([self.slot(bone) for bone in mesh.bones])
        for k in range(mesh.slots.shape[1]):
            np.add.at(share, (np.arange(count), slots[mesh.slots[used, k]]), mesh.weights[used, k])
        joints = np.argsort(-share, axis=1, kind="stable")[:, :4]
        weights = np.take_along_axis(share, joints, 1)
        about = {"name": name, "count": count, "position": self.add((points[used] * flip).astype("<f4")), "normal": self.add((normal * flip).astype("<f4")),
                 "uv": self.add(mesh.uv[used].astype("<f4")), "joints": self.add(joints.astype("<u2")), "weights": self.add((weights / weights.sum(1, keepdims=True)).astype("<f4")), "parts": []}
        start = 0
        for triangles, part in parts:
            about["parts"].append({**part, "index": self.add(flat[start:start + len(triangles), ::-1].ravel().astype("<u2"))})
            start += len(triangles)
        for number, moves in enumerate(faces or ()):
            moves = moves[used] * flip
            moved = np.flatnonzero(np.abs(moves).max(1) > 1e-5)
            self.faces[number] = [self.add(moved.astype("<u2")), self.add(moves[moved].astype("<f4"))]
        if faces:
            about["face"] = True
        self.meshes.append(about)


def paints(objects, out):
    """The pictures of a material: colours, the colour it shines in, and where it does so."""
    found = {o.read().m_Name: o.read() for o in objects if o.type.name == "Texture2D"}
    files = {}
    for name, picture in found.items():
        if name.endswith("_hq"):
            stem, files[name] = name.removesuffix("_hq"), f"{name}.webp"
            picture.image.convert("RGB").save(out / files[name], quality=92, method=6)
            for kind in ("spec", "multi"):
                if f"{stem}_{kind}" in found:
                    image = found[f"{stem}_{kind}"].image.convert("RGB")
                    image.resize((image.width // 2, image.height // 2), Image.LANCZOS).save(out / f"{stem}_{kind}.webp", quality=90, method=6)
    return files


def stuff(file, line, power=32):
    stem = file.removesuffix("_hq.webp")
    return {"map": file, "kind": "skin", "shade": [1, 1, 1], "cut": False, "double": False, "line": line, "rich": [f"{stem}_spec.webp", f"{stem}_multi.webp", power]}


def dressed(folder, number, costume, timeline, driven, out):
    find = lambda name: idol.load(folder / f"{name}.unity3d")
    wear = f"{costume}{number:03}"
    body, head = find(f"3d_md_body{wear}_hq"), find(f"3d_chara_head_{number:04}_{wear}_hq")
    model = idol.Model(body, head)
    cloth = [o for kind in ("hq", "spec", "multi") for o in find(f"3d_tx_body{wear}_{kind}")]
    sway = idol.swinging(model, find(f"3d_chara_body_{wear}"), head)
    figure, whole = idol.Mesh(model, body, "M_Body"), idol.Mesh(model, head, "M_Head")
    idol.loosen(model, figure, {spring["bone"] for spring in sway["bones"]})
    bones = [JOINTS.get(b["bone"], b["bone"]) for b in sway["bodies"]]
    member = Member(model, {*driven, *(s[key] for s in sway["bones"] for key in ("bone", "tip")), *bones})
    named = lambda bone: NAMES.get(bone, bone)
    member.springs = [{"bone": named(s["bone"]), "tip": named(s["tip"]), "radius": s["radius"], "drag": s["drag"], "stiff": s["stiffness"], "gravity": s["gravity"], "hits": s["hits"]} for s in sway["bones"]]
    member.bodies = [{"bone": named(bone), "from": show.point(b["from"]), "to": show.point(b["to"]), "radius": b["radius"]} for b, bone in zip(sway["bodies"], bones)]

    def split(mesh, triangles, file, power=32):
        back = idol.behind(mesh, triangles)
        return [(part, stuff(file, line, power)) for part, line in ((triangles[~back], True), (triangles[back], False)) if len(part)]

    member.wear("body", figure, figure.placed(model), split(figure, figure.faces, next(iter(paints(cloth, out).values()))))
    files, parts = paints(head, out), []
    main = next(name for name in files if not name.endswith("_obj_hq"))
    for name, triangles in zip(whole.materials, whole.parts):
        if "_mayu_" in name:
            parts.append((triangles, stuff(files[main], False)))
        elif "_obj_" in name:
            parts += split(whole, triangles, next(file for key, file in files.items() if key != main))
        else:
            skin, folds, locks, _ = idol.divide(model, whole, triangles, idol.pictures(head)[main])
            parts += [(skin, stuff(files[main], True)), (folds, stuff(files[main], False)), *split(whole, locks, files[main], 2.5)]

    # Every pose as the way from the calm face, the mouth's first and among them the five vowels.
    known = idol.poses(model, head, ("00", *(f"{n:02}" for n in SPECIAL)))
    calm = known["eyeL_open"] | known["eyeR_open"] | known["mouth_n_laugh"]
    used = {name for _, look, shut, _ in timeline for name in (*look, *shut)}
    mouths = [f"mouth_{v}" for v in VOWELS]
    mouths += sorted(name for name in used if name.startswith("mouth") and name not in (*mouths, "mouth_n_laugh"))
    channels = mouths + sorted(name for name in used if name.startswith("eye") and not name.endswith("_open"))
    rest = whole.placed(model, calm)
    member.wear("head", whole, rest, parts, [whole.placed(model, calm | known[name]) - rest for name in channels])
    looks, numbers = {}, {}
    for _, look, shut, _ in timeline:
        if look not in numbers:
            numbers[look] = len(numbers)
            looks[numbers[look]] = [{channels.index(name): 1 for name in names if name in channels} for names in (look, shut)]
    return member, looks, numbers, len(mouths), len(channels), model.world(model.by_name["Head_Height"])[1, 3], model.world(model.by_name["Root"])[1, 3]


# ---- Lamps and films -----------------------------------------------------------
def film(folder, song, number, out, file, longest):
    """A film as one sheet of pictures, each cut to our screen and enlarged softly."""
    sheets = sorted((o.read() for o in idol.load(folder / f"3d_uvm_uv_movie_music{song}_{number:03}.unity3d") if o.type.name == "Texture2D"), key=lambda t: t.m_Name)
    frames = []
    for sheet in sheets:
        image = sheet.image.convert("RGB")
        w, h = image.width // 4, image.height // 4
        tall = h * SHAPE / (FRAME[0] / FRAME[1])
        for i in range(16):
            x, y = i % 4, 3 - i // 4  # From the bottom up.
            one = image.crop((x * w, y * h, (x + 1) * w, (y + 1) * h))
            if np.asarray(one).max() < 8:
                continue  # The rest of the last sheet is empty.
            top = (h - tall) * .55
            frames.append(one.resize(FRAME, Image.LANCZOS, (0, top, w, top + tall)).filter(ImageFilter.GaussianBlur(1.6)))
    frames = frames[:longest]
    columns = max(n for n in range(1, 9) if len(frames) % n == 0)
    if columns < 4 and len(frames) > 8:
        frames, columns = frames + frames[-1:] * (-len(frames) % 8), 8  # The last picture fills up the row.
    rows = len(frames) // columns
    large = Image.new("RGB", (columns * FRAME[0], rows * FRAME[1]))
    for i, one in enumerate(frames):
        large.paste(one, (i % columns * FRAME[0], i // columns * FRAME[1]))
    large.save(out / file, quality=84, method=6)
    return columns, rows


def screens(data, folder, song, out, length):
    """The film that runs, from its first picture on, and the light behind it."""
    film_keys = keys(next(track for track in data["monitorControlList"] if track["name"] == "MonitorA"))
    tints = fades(next(track for track in data["bgColor1List"] if track["name"] == "MovieColorA"), shine)
    ends = [seconds(key) for key in film_keys[1:]] + [length]
    longest, sheets = {}, []
    for key, end in zip(film_keys, ends):
        longest[key["dispID"]] = max(longest.get(key["dispID"], 0), int((end - seconds(key)) * FILM) + 1)
    sizes = {}
    for number in longest:
        sizes[number] = film(folder, song, number, out, f"screen{len(sheets)}.webp", longest[number])
        sheets.append(number)
    found = []
    for at in sorted({entry[0] for entry in tints} | {seconds(key) for key in film_keys}):
        key = [key for key in film_keys if seconds(key) <= at][-1]
        begin, last, tint = [entry for entry in tints if entry[0] <= at][-1]
        # A film that begins in the middle of a change of light goes on with the rest of it.
        found.append([at, round(max(0, begin + last - at), 3), sheets.index(key["dispID"]), tint, [0, 0, 0, 0], *sizes[key["dispID"]], FILM * key["speed"], seconds(key)])
    return found, len(sheets)


def lights(data):
    own = lambda name: sorted((track for track in data["bgColor1List"] if track["name"] == name), key=lambda track: keys(track)[0]["flags"])
    lamps = {track["name"].removeprefix("Bg"): fades(track, lambda key: shine(key, "color1")) for track in data["bgColor2List"]}
    rate = [[seconds(key), 0, [round(key["globalRimRate"] / 5, 3)] * 3] for key in keys(data["globalLightDataLists"][0])]
    return {"light": [fades(track, shine) for track in own("CharaColor")], "rim": [rate] * 5, "spots": [fades(track, shine) for track in own("FollowSpotColor")],
            "lamps": [lamps["WashA"], lamps["WashB"]], "beams": {name[-1]: lamps[name] for name in lamps if name.startswith("Wash")},
            "tubes": [lamps[f"Foot{letter}"] for letter in "DEFG" if f"Foot{letter}" in lamps]}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path)
    parser.add_argument("id")
    parser.add_argument("--script", required=True)
    parser.add_argument("--song", required=True)
    parser.add_argument("--sound", required=True)
    parser.add_argument("--costume", required=True)
    parser.add_argument("--cast", nargs="+", required=True, metavar="ID:HEIGHT")
    parser.add_argument("--singers", nargs="+")
    parser.add_argument("--stand", type=lambda text: text.split(","), metavar="ACROSS:FORWARDS,...")
    parser.add_argument("--back", type=float, default=.5, metavar="METRES")
    parser.add_argument("--lift", type=float, default=0, metavar="0 TO 1")
    parser.add_argument("--instead", nargs="+", default=[], metavar="MEMBER:FROM:TO:AHEAD:WHOSE")
    parser.add_argument("--title", required=True)
    parser.add_argument("--bpm", type=float, required=True)
    parser.add_argument("--key", type=int, required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"[a-z0-9-]{1,32}", args.id):
        parser.error("the id may use small letters, digits and hyphens")
    if len(args.cast) > len(DANCES) or args.stand and len(args.stand) != len(args.cast):
        parser.error("five members at most, and --stand needs a place for each")
    if args.instead and not args.stand:
        parser.error("--instead goes with --stand")
    many = script("import-cgss-models")
    roster, paint = {entry[1]: entry for entry in many.ROSTER}, many.colours()
    cast = [(roster[name], float(height)) for name, height in (entry.split(":") for entry in args.cast)]
    singers = args.singers or [entry[1] for entry, _ in cast]
    out = Path(tempfile.mkdtemp(prefix="show"))
    data = next(tree for o in idol.load(args.folder / f"3d_cutt_{args.script}.unity3d") if o.type.name == "MonoBehaviour" and "ripSyncKeys" in (tree := o.read_typetree()))

    length = show.unlock((args.folder / args.sound).read_bytes(), out / f"{args.id}.mp3", args.key)
    takes, count = [], int((length + 2) * RATE)
    for number in DANCES[:len(cast)]:
        moves, bones, turns = dance(args.folder / f"3d_cutt_an_chr_son{args.song}_{number:02}_legacy.unity3d", length)
        takes.append((moves, turns))
    screen, sheets = screens(data, args.folder, args.song, out, length)
    colours = [paint[entry[2]] for entry, _ in cast if paint.get(entry[2])]
    lead = [paint[entry[2]] for entry, _ in cast if entry[1] in singers and paint.get(entry[2])]
    result = {
        "id": args.id, "title": args.title, "bpm": args.bpm, "lift": args.lift, "wash": 0, "file": f"{args.id}.mp3", "length": length, "fixed": bool(args.stand),
        "dance": {"fps": RATE, "frames": count * len(cast), "bones": bones},
        "places": [[0, [[*map(float, place.split(":")), 0] for place in args.stand or [f"0:{-args.back}"] * len(cast)]]],
        "parts": [[[0, round(i * count / RATE, 4)]] for i in range(len(cast))],
        "lips": [[seconds(key), key["vowel"] - 1 if 1 <= key["vowel"] <= 5 else -1] for key in keys(data["ripSyncKeys"])],
        "singers": [[0, [int(entry[1] in singers) for entry, _ in cast]]],
        **{name: part[:len(cast)] if name in ("light", "rim", "spots") else part for name, part in lights(data).items()},
        "screen": screen, "pictures": sheets, "sticks": [[0, lead * 3 + colours]], "orange": [[0, 0]], "faces": [], "cast": []}
    for who, part in enumerate(result["parts"]):
        own, changes = part[0][1], {}
        for start, end, ahead, whose in sorted(tuple(map(float, entry.split(":")[1:])) for entry in args.instead if int(entry.split(":")[0]) == who):
            changes[start] = round(ahead + int(whose) * count / RATE, 4)  # One may begin right where another ends.
            changes[end] = own
        part.extend([at, ahead] for at, ahead in sorted(changes.items()))
    tracks = [data["facial1Set"], *data["other4FacialArray"]]
    driven = [bone for bone in ({new: old for old, new in NAMES.items()}.get(bone, bone) for bone in bones)]
    for i, ((number, name, japanese, chinese), height) in enumerate(cast):
        timeline = faces(tracks[i], int(number))
        member, looks, numbers, mouths, channels, tall, hip = dressed(args.folder, int(number), args.costume, timeline, driven, out)
        takes[i][0][:] *= hip / HIP  # Shorter legs take shorter steps, and the feet stay on the boards.
        takes[i][0][:, [0, 2]] *= height / 100 / tall  # The page has the way in metres, the sway in the measure of the figure.
        result["faces"].append([[round(at, 3), numbers[look], shut] for at, look, _, shut in timeline])
        about = {"id": name, "name": japanese, "zh": chinese, "color": paint.get(japanese), "scale": round(height / 100 / tall, 4), "bones": member.bones, "meshes": member.meshes,
                 "shapes": [], "springs": member.springs, "bodies": member.bodies, "morphs": member.faces, "looks": looks, "mouths": mouths, "channels": channels}
        (out / f"{name}.json").write_text(json.dumps(about, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        (out / f"{name}.bin").write_bytes(member.blob)
        result["cast"].append(name)
        print(f"{japanese}: {sum(m['count'] for m in member.meshes)} vertices, {len(member.bones)} bones, {len(member.springs)} springs, {len(looks)} faces")
    moves, turns = (np.concatenate(part) for part in zip(*takes))
    (out / "dance.bin").write_bytes(moves.astype("<f4").tobytes() + (turns * 32767).round().astype("<i2").tobytes())
    show.keep(result, out)


if __name__ == "__main__":
    main()
