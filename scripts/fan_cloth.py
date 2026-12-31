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
WIDE = .045  # Skirts keep this far off the legs if they can: between two bones the cloth is flat, and closer.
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
    """Give the longest chains fewer and longer bones until there are few enough.

    A coat has to bend at the hips: that bone stays. Even thins all chains of one kind and
    length alike, or one side of a skirt would swing unlike the other.
    """
    chains = [list(chain) for chain in chains]
    count = [len(chain) for chain in chains]
    least = [1 + any(bone.get("bend") for bone in chain[1:]) for chain in chains]
    while sum(count) > most:
        longest = max(range(len(chains)), key=lambda i: count[i] - least[i])
        if count[longest] == least[longest]:
            out = min(range(len(chains)), key=lambda i: (least[i], chains[i][0]["long"]))
            for given in (chains, count, least):
                del given[out]
            continue
        like = [i for i in range(len(chains)) if i == longest or even and (chains[i][0]["kind"], count[i]) == (chains[longest][0]["kind"], count[longest])]
        for i in like:
            count[i] -= 1
    found = []
    for chain, wanted, held in zip(chains, count, least):
        places = [round(len(chain) * i / wanted) for i in range(wanted)]
        if held > 1:
            bend = next(i for i, bone in enumerate(chain) if i and bone.get("bend"))
            if bend not in places:
                places[min(range(1, wanted), key=lambda i: abs(places[i] - bend))] = bend
        kept, last = [chain[i] for i in sorted(places)], chain[-1]["tip"]
        for bone, following in zip(kept, [*kept[1:], None]):
            bone["tip"] = following["bone"] if following else last
        found.append(kept)
    return found


# How the page's solver is set for games whose own numbers are made for another one: the usual
# values of the Starlight Stage characters. Skirts go with the body, so that a jump does not lift them.
USUAL = {"hair": {"stiffness": .012, "drag": .45, "follow": .3, "limit": 50}, "skirt": {"stiffness": .024, "drag": .45, "follow": .75, "limit": 26},
         "coat": {"stiffness": .02, "drag": .42, "follow": .6, "limit": 32}, "ribbon": {"stiffness": .014, "drag": .42, "follow": .3, "limit": 50},
         "sleeve": {"stiffness": .004, "drag": .4, "gravity": .005, "limit": 180},
         # Long ribbons over a skirt, and little things on a belt.
         "streamer": {"stiffness": .016, "drag": .42, "gravity": .0012, "follow": .45, "limit": 60}, "charm": {"stiffness": .03, "drag": .35, "follow": .5, "limit": 45}}


def legs(rig, folder, part):
    """Thighs and shins as thick as the mesh has them, for prepare().

    Games give their dancers thinner ones, made for their own poses. Here the legs would
    come through the front of a skirt.
    """
    points, share = [], []
    limbs = [side + bone for side in ("Left", "Right") for bone in ("UpLeg", "Leg")]

    def limb(key):
        while key:
            name = rig.nodes[key]["name"]
            if name in limbs:
                return limbs.index(name)
            if name in ("LeftFoot", "RightFoot"):
                return -1
            key = rig.nodes[key]["parent"]
        return -1

    for renderer in part["renderers"]:
        data = np.load(folder / f"{renderer['mesh']}.npz")
        keys = ["b" + str(bone) for bone in renderer["bones"]]
        skin = np.stack([rig.matrix(key) @ bind for key, bind in zip(keys, data["bindpose"].transpose(0, 2, 1))])
        blend = np.einsum("vk,vkij->vij", data["bw"].astype("f8"), skin[data["bi"]])
        points.append(np.einsum("vij,vj->vi", blend, np.c_[data["pos"], np.ones(len(data["pos"]))])[:, :3])
        of = np.array([limb(key) for key in keys])[data["bi"]]
        share.append(np.stack([(data["bw"] * (of == i)).sum(1) for i in range(len(limbs))], 1))
    points, share = np.concatenate(points), np.concatenate(share)
    found = []
    for i, name in enumerate(limbs):
        top = rig.matrix(rig.by_name[name])[:3, 3]
        end = rig.matrix(rig.by_name[name.replace("UpLeg", "Leg") if "UpLeg" in name else name.replace("Leg", "Foot")])[:3, 3]
        mine, rounds = points[share[:, i] > .7], []
        for t in np.linspace(.2, .85, 8):
            middle = top + (end - top) * t
            near = mine[np.abs(mine[:, 1] - middle[1]) < .03][:, [0, 2]]
            if len(near) < 6:
                continue
            low, high = near.min(0), near.max(0)
            rounds.append([t, (low[0] + high[0]) / 2, middle[1], (low[1] + high[1]) / 2, (high - low).max() / 2])
        if len(rounds) > 1:
            rounds = np.array(rounds)
            # Thighs taper. Measured clear of the trunk, they are drawn on up to the joint.
            middle, wide = (np.array([np.polyval(np.polyfit(rounds[:, 0], rounds[:, i], 1), [0, 1]) for i in columns]).T for columns in ((1, 2, 3), (4,)))
            found.append({"bone": rig.by_name[name], "a": middle[0], "b": middle[1], "radius": min(float(wide[0, 0]), .12), "end": max(min(float(wide[1, 0]), .12), .02), "group": -1, "leg": True})
    return found


def prepare(rig, loose, solids, most=MOST, hair=24, short=False):
    """Springs for a Rig from what a game says is loose.

    loose   bone and tip (keys of the rig), kind, limit in degrees or None, radius, and groups, the
            bodies it may touch
    solids  bone (a key), a and b (places in the rig's space), radius, group
    short   locks above the chin or under ten centimetres swing as well, where hair has room for all
    """
    def deep(key):
        above = rig.nodes[key]["parent"]
        return 1 + deep(above) if above else 0

    measured = getattr(rig, "legs", None)
    if measured:
        solids = [solid for solid in solids if not rig.joint(solid["bone"]).endswith("Leg")] + measured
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
    waist, needed, little = place(rig.by_name["Hips"])[1], [], []
    for chain in chains:
        points = [place(bone["bone"]) for bone in chain] + [place(chain[-1]["tip"])]
        chain[0]["long"] = sum(np.linalg.norm(b - a) for a, b in zip(points, points[1:]))
        # Short locks and fringes sway too little to be worth it.
        if chain[0]["kind"] != "hair" or chain[0]["long"] > .1 and points[-1][1] < chin:
            needed.append(chain)
        else:
            little.append(chain)
        if chain[0]["kind"] == "coat" and points[0][1] > waist + .05 and points[-1][1] < waist - .05:
            chain[min(range(1, len(chain)), key=lambda i: abs(points[i][1] - waist), default=0)]["bend"] = True
    locks, rest = [c for c in needed if c[0]["kind"] == "hair"], [c for c in needed if c[0]["kind"] != "hair"]
    if short and sum(map(len, locks + little)) <= hair:
        locks += little
    rest = thin(rest, most - min(hair, sum(map(len, locks))), even=True)
    locks = thin(locks, most - sum(map(len, rest)))
    # Arms swing through long hair all the time, and would push it apart.
    arms = [bool(re.search("Arm|Hand", name(solid["bone"]))) for solid in solids]

    def touched(hits):
        """The nearest bodies, but for a skirt all of the legs."""
        order = [i for _, i in sorted(hits)]
        return [i for n, i in enumerate(order) if n < TOUCH or solids[i].get("leg")]

    bones, depth = [], {}
    for chain in [*locks, *rest]:
        for number, item in enumerate(chain):
            tip, usual = place(item["tip"]), USUAL[item["kind"]]
            if item["kind"] in ("skirt", "coat"):
                item["radius"] = WIDE
            hits = []
            for i, solid in enumerate(solids):
                if arms[i] and item["kind"] == "hair":
                    continue
                line = solid["b"] - solid["a"]
                share = np.clip((tip - solid["a"]) @ line / max(line @ line, 1e-9), 0, 1)
                near, wide = solid["a"] + line * share, solid["radius"] + (solid.get("end", solid["radius"]) - solid["radius"]) * share
                room = np.linalg.norm(tip - near) - wide - (.002 if solid.get("leg") else ROOM)
                if solid["group"] & item["groups"] and room > 0:
                    hits.append((room, i))
            depth[name(item["bone"])] = deep(item["bone"])
            # As far as the hips go, a skirt lies on them. Below, only the legs hold it off.
            on = {"on": "Hips"} if item["kind"] == "skirt" and rig.joint(rig.nodes[chain[0]["bone"]]["parent"]) == "Hips" and tip[1] > waist - .13 else {}
            limit = min(item["limit"] or 180, usual["limit"])
            if item["kind"] in ("skirt", "coat"):
                on["skirt"] = True  # Legs push it out, and never through to the inside.
            bones.append({**on, "bone": name(item["bone"]), "tip": name(item["tip"]), "gravity": 0, **usual, "stiffness": round(usual["stiffness"] * .85 ** number, 4),
                          "radius": round(min([item["radius"], *(room for room, _ in hits)]), 3), "hits": touched(hits), "limit": round(max(limit, usual["limit"] * .5), 1)})
    bodies = [{"bone": name(solid["bone"]), "ends": [solid["a"].tolist(), solid["b"].tolist()], "radius": round(solid["radius"], 3), **({"end": round(solid["end"], 3)} if "end" in solid else {})} for solid in solids]
    return arrange(bones, bodies, depth.get, most)
