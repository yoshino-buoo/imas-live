"""Loose cloth and hair of imported models, brought into one form for the page.

Each game keeps its springs in its own way. The scripts that know a game write a
springs.json beside the parts, and import-fan-model.py hands it to the page, which moves
everything with the solver in audience-avatars.js:

    bones   bone, tip (the bone its strand goes on with), stiffness, drag, gravity,
            radius, and hits, the numbers of the bodies it stays outside of; where the
            game has them also follow (the share of the body's way it is carried along)
            and limit (degrees it may turn from its place)
    bodies  bone, from and to (places in that bone), radius
"""

import json
import re

import numpy as np

ROOM = .015  # Between a strand at rest and what it may touch, or breathing alone would push it.
TOUCH = 5  # Bodies one bone looks at, the nearest ones.
MOST = 56  # As many as the page has room for, see CLOTHS in audience-avatars.js.


def arrange(bones, bodies, depth, most=MOST):
    """The bones from the root out, with only the bodies they touch. If there are too many,
    the ends of long strands go first: what they carry then follows the bone before."""
    follows = {bone["tip"]: bone["bone"] for bone in bones}

    def along(name):
        return 1 + along(follows[name]) if name in follows else 0

    kept = sorted(bones, key=lambda bone: along(bone["bone"]))[:most]
    kept.sort(key=lambda bone: depth(bone["bone"]))
    used = sorted({hit for bone in kept for hit in bone["hits"]})
    place = {number: i for i, number in enumerate(used)}
    return {"bones": [{**bone, "hits": [place[hit] for hit in bone["hits"]]} for bone in kept], "bodies": [bodies[number] for number in used]}


def write(folder, springs):
    (folder / "springs.json").write_text(json.dumps(springs), encoding="utf-8")


def write_loose(folder, loose, solids):
    """As prepare() wants them, but with the names of bones, and the solids' ends as lists."""
    (folder / "loose.json").write_text(json.dumps({"loose": loose, "solids": solids}), encoding="utf-8")


def read(folder, rig):
    path = folder / "springs.json"
    if path.is_file():
        return json.loads(path.read_text(encoding="utf-8"))
    path = folder / "loose.json"
    if not path.is_file():
        return None
    given = json.loads(path.read_text(encoding="utf-8"))
    key = lambda item, *names: {name: rig.by_name[item[name]] for name in names}
    loose = [{**item, **key(item, "bone", "tip")} for item in given["loose"]]
    return prepare(rig, loose, [{**item, **key(item, "bone"), "a": np.array(item["a"]), "b": np.array(item["b"])} for item in given["solids"]])


def strands(bones):
    """Chains of [bone, .., last] from (bone, tip) pairs. A bone may start several; the first tip goes on."""
    after, starts = {}, []
    for bone in bones:
        after.setdefault(bone["bone"], bone)
    tips = {bone["tip"] for bone in after.values()}
    for name in after:
        if name not in tips:
            chain = [after[name]]
            while chain[-1]["tip"] in after:
                chain.append(after[chain[-1]["tip"]])
            starts.append(chain)
    return starts


def thin(chains, most, even=False):
    """Leave out every second bone of the longest chains until there are few enough.

    A coat has to bend at the hips: that bone stays. Even thins all chains of one kind and
    length alike, or one side of a skirt would swing unlike the other.
    """
    chains = [list(chain) for chain in chains]
    bends = lambda chain: any(bone.get("bend") for bone in chain[1:])
    while sum(map(len, chains)) > most:
        longest = max(range(len(chains)), key=lambda i: len(chains[i]) - bends(chains[i]))
        chain = chains[longest]
        if len(chain) - bends(chain) == 1:
            chains.remove(min(chains, key=lambda chain: (bends(chain), chain[0]["long"])))
            continue
        like = [i for i, other in enumerate(chains) if i == longest or even and (other[0]["kind"], len(other)) == (chain[0]["kind"], len(chain))]
        for i in like:
            chain = chains[i]
            kept = [bone for n, bone in enumerate(chain) if n % 2 == 0 or bone.get("bend")]
            if len(kept) == len(chain):
                kept = [bone for n, bone in enumerate(chain) if n == 0 or bone.get("bend")]
            for bone, following in zip(kept, [*kept[1:], None]):
                bone["tip"] = following["bone"] if following else chain[-1]["tip"]
            chains[i] = kept
    return chains


# How the page's solver is set for games whose own numbers are made for another one: the usual
# values of the Starlight Stage characters. Skirts go with the body, so that a jump does not lift them.
USUAL = {"hair": {"stiffness": .012, "drag": .45, "follow": .3, "limit": 50}, "skirt": {"stiffness": .024, "drag": .45, "follow": .75, "limit": 26},
         "coat": {"stiffness": .02, "drag": .42, "follow": .6, "limit": 32}, "ribbon": {"stiffness": .014, "drag": .42, "follow": .3, "limit": 50},
         "sleeve": {"stiffness": .004, "drag": .4, "gravity": .005, "limit": 180}}


def prepare(rig, loose, solids, most=MOST, hair=32):
    """Springs for a Rig from what a game says is loose.

    loose   bone and tip (keys of the rig), kind, limit in degrees or None, radius, and groups, the
            bodies it may touch
    solids  bone (a key), a and b (places in the rig's space), radius, group
    """
    def deep(key):
        above = rig.nodes[key]["parent"]
        return 1 + deep(above) if above else 0

    place = lambda key: rig.matrix(key)[:3, 3]
    name = lambda key: rig.nodes[key]["name"]
    found, seen = [], set()
    for item in loose:
        if item["bone"] in seen or np.linalg.norm(place(item["tip"]) - place(item["bone"])) < .001:
            continue
        seen.add(item["bone"])
        found.append(item)
    chains = strands(found)
    chin = rig.matrix(rig.by_name["Neck"])[1, 3] + .06
    waist, coat, needed = place(rig.by_name["Hips"])[1], 0, []
    for chain in chains:
        points = [place(bone["bone"]) for bone in chain] + [place(chain[-1]["tip"])]
        chain[0]["long"] = sum(np.linalg.norm(b - a) for a, b in zip(points, points[1:]))
        # Short locks and fringes sway too little to be worth it.
        if chain[0]["kind"] != "hair" or chain[0]["long"] > .1 and points[-1][1] < chin:
            needed.append(chain)
        if chain[0]["kind"] == "coat" and points[0][1] > waist + .05 and points[-1][1] < waist - .05:
            chain[min(range(1, len(chain)), key=lambda i: abs(points[i][1] - waist), default=0)]["bend"] = True
            coat += 1
    if coat > 3:
        hair -= 6
    locks, rest = [c for c in needed if c[0]["kind"] == "hair"], [c for c in needed if c[0]["kind"] != "hair"]
    rest = thin(rest, most - min(hair, sum(map(len, locks))), even=True)
    locks = thin(locks, most - sum(map(len, rest)))
    # Arms swing through long hair all the time, and would push it apart.
    arms = [bool(re.search("Arm|Hand", name(solid["bone"]))) for solid in solids]
    bones, depth = [], {}
    for chain in [*locks, *rest]:
        for number, item in enumerate(chain):
            tip, usual = place(item["tip"]), USUAL[item["kind"]]
            hits = []
            for i, solid in enumerate(solids):
                if arms[i] and item["kind"] == "hair":
                    continue
                line = solid["b"] - solid["a"]
                near = solid["a"] + line * np.clip((tip - solid["a"]) @ line / max(line @ line, 1e-9), 0, 1)
                room = np.linalg.norm(tip - near) - solid["radius"] - ROOM
                if solid["group"] & item["groups"] and room > 0:
                    hits.append((room, i))
            depth[name(item["bone"])] = deep(item["bone"])
            limit = min(item["limit"] or 180, usual["limit"])
            bones.append({"bone": name(item["bone"]), "tip": name(item["tip"]), "gravity": 0, **usual, "stiffness": round(usual["stiffness"] * .85 ** number, 4),
                          "radius": round(min([item["radius"], *(room for room, _ in hits)]), 3), "hits": [i for _, i in sorted(hits)[:TOUCH]], "limit": round(max(limit, usual["limit"] * .5), 1)})
    bodies = [{"bone": name(solid["bone"]), "ends": [solid["a"].tolist(), solid["b"].tolist()], "radius": round(solid["radius"], 3)} for solid in solids]
    return arrange(bones, bodies, depth.get, most)
