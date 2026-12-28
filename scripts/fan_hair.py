"""Let the hair of an imported model hang before its pose is baked.

Some games store hair spread out from the head and leave the rest to physics while
they run. Avatars have none, so locks would stand in front of the chin. Here every
strand sinks once under its own weight, held back by its springs and turning limits
and kept out of the head and body, all as described by the model's swing.json.
"""

import re

import numpy as np

import fan_cloth

WEIGHT = .01  # Pull of gravity on a strand of mass 1, in metres per step.


def unit(v):
    return v / max(np.linalg.norm(v), 1e-9)


def pure(matrix):
    """The rotation in a matrix, without its scale."""
    return matrix[:3, :3] / np.linalg.norm(matrix[:3, :3], axis=0)


def between(a, b):
    """The shortest turn from direction a to b."""
    v, c = np.cross(a, b), float(np.clip(a @ b, -.9999, 1))
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def angles(r):
    """Unity's Euler angles in degrees: around Z first, then X, then Y."""
    return np.degrees([np.arcsin(np.clip(-r[1, 2], -1, 1)), np.arctan2(r[0, 2], r[2, 2]), np.arctan2(r[1, 0], r[1, 1])])


def turned(degrees):
    (cx, cy, cz), (sx, sy, sz) = np.cos(np.radians(degrees)), np.sin(np.radians(degrees))
    x = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return y @ x @ z


def vector(value):
    return np.array([value[axis] for axis in "xyz"], float)


def bodies(rig, swing):
    """Spheres and capsules of the head and body: both ends, both radii and a mask."""
    found = []
    for tag, parts in swing.items():
        for part in parts:
            if part["cls"] != "ActorSwingStaticBone" or not part["m_Enabled"] or tag + part["node"] not in rig.nodes:
                continue
            shape, key = part["staticCollider"], tag + part["node"]
            matrix, middle = rig.matrix(key), vector(shape["vector3_A"])
            turn, place = pure(matrix), matrix[:3, 3]
            if shape["type"] == 2:  # From a bone to its parent.
                ends = place, rig.matrix(rig.nodes[key]["parent"])[:3, 3]
            elif shape["type"] == 1:
                along = np.zeros(3)
                along[int(shape["vector3_B"]["x"])] = shape["vector3_B"]["y"] / 2 - shape["float_A"]
                ends = place + turn @ (middle - along), place + turn @ (middle + along)
            else:
                ends = place + turn @ middle, place + turn @ middle
            found.append((*ends, shape["float_A"], shape["float_B"], shape["collisionMask"]))
    return found


def settle(rig, swing):
    """Turn the hair bones of a Rig, before anything has asked for their place."""
    strands = {"h" + part["node"]: part for part in swing.get("h", [])
               if part["cls"] == "ActorSwingDynamicBone" and part["m_Enabled"] and "h" + part["node"] in rig.nodes}
    solid = bodies(rig, swing)

    def depth(key):
        parent = rig.nodes[key]["parent"]
        return 0 if parent is None else depth(parent) + 1

    tips = {}
    for key in strands:
        tips.setdefault(rig.nodes[key]["parent"], key)
    moved = 0
    for key in sorted(strands, key=depth):
        tip = tips.get(key)
        if tip is None:
            continue
        matrix, part = rig.matrix(key).copy(), strands[tip]
        root, rest = matrix[:3, 3], (matrix @ np.append(rig.nodes[tip]["t"], 1))[:3]
        length, hold = np.linalg.norm(rest - root), (1 - part["damping"]) ** 2
        if length < 1e-5:
            continue
        mask, shape = part["dynamicCollider"]["collisionMask"], part["dynamicCollider"]
        end = rest.copy()
        for _ in range(240):
            before = end
            end = end + .5 * (hold * (rest - end) - np.array([0, WEIGHT * part["mass"], 0]))
            end = root + unit(end - root) * length
            for a, b, wide, narrow, group in solid:
                if not mask & group:
                    continue
                line = b - a
                t = float(np.clip((end - a) @ line / max(line @ line, 1e-12), 0, 1))
                reach, away = wide + (narrow - wide) * t + shape["float_A"], end - (a + line * t)
                if away @ away < reach * reach:
                    end = root + unit(a + line * t + unit(away) * reach - root) * length
            if np.abs(end - before).max() < 1e-6:
                break
        # How far this joint may turn from where its parent carries it.
        frame, size = pure(matrix), np.linalg.norm(matrix[:3, :3], axis=0)
        turn = between(unit(rest - root), unit(end - root)) @ frame
        limit = strands[key]["limitInfo"]
        if limit["useLimit"] > 0:
            low, high = ([limit["axis" + axis][side] for axis in "XYZ"] for side in "xy")
            turn = frame @ turned(np.clip(angles(frame.T @ turn), low, high))
        matrix[:3, :3] = turn * size
        rig.world[key] = matrix
        moved = max(moved, float(np.degrees(np.arccos(np.clip((np.trace(frame.T @ turn) - 1) / 2, -1, 1)))))
    return len(strands), moved


# What a Gakuen strand is, by the names of its bones. The rest is skin and tight clothes.
KINDS = (("skirt", re.compile("Skirt")), ("coat", re.compile("Jacket|Gown|Poncho|Cloth|^(Left|Right)Sleeve")), ("ribbon", re.compile("Ribbon")))


def springs(rig, swing):
    """The long hair, skirts, coats and ribbons, to go on swinging on the page."""
    loose = []
    for tag in "hb":
        parts = {tag + part["node"]: part for part in swing.get(tag, ()) if part["cls"] == "ActorSwingDynamicBone" and part["m_Enabled"] and tag + part["node"] in rig.nodes}
        after = {}
        for key in parts:
            after.setdefault(rig.nodes[key]["parent"], key)
        for key, part in parts.items():
            kind = "hair" if tag == "h" else next((kind for kind, name in KINDS if name.search(part["name"])), None)
            if not kind or key not in after:
                continue
            limits = part["limitInfo"]
            turns = [abs(limits[axis][side]) for axis in ("axisY", "axisZ") for side in "xy"]
            # Where a strand begins, it is held. Then the next one says how far it goes.
            loose.append({"bone": key, "tip": after[key], "kind": kind, "limit": max(turns) if limits["useLimit"] and max(turns) else None,
                          "radius": min(max(part["dynamicCollider"]["float_A"], .008), .03), "groups": part["dynamicCollider"]["collisionMask"]})
    return fan_cloth.prepare(rig, loose, solids(rig, swing))


def solids(rig, swing):
    found, keys = bodies(rig, swing), []
    for tag, parts in swing.items():
        for part in parts:
            key = tag + part["node"]
            if part["cls"] == "ActorSwingStaticBone" and part["m_Enabled"] and key in rig.nodes:
                # What reaches from a bone to its parent is the limb above, and moves with that.
                keys.append(rig.nodes[key]["parent"] if part["staticCollider"]["type"] == 2 else key)
    return [{"bone": key, "a": a, "b": b, "radius": (wide + narrow) / 2, "group": group} for key, (a, b, wide, narrow, group) in zip(keys, found, strict=True)]
