"""Take needless triangles out of a costume before it travels. Points are only left out, never moved.

The nearest pair of points whose joining changes the surface least goes first (quadrics, after
Garland and Heckbert), until the surface would move further than allowed. Borders, seams of the
picture and folds stay where they are, and so does what a point hangs on.
"""

import heapq

import numpy as np


def merged(position, normal, uvs, joints, weights, least=.8):
    """Points at one spot with one place in the picture, one hold and nearly one direction become one.
    Returns which point each becomes, and the directions."""
    whole = np.concatenate([np.round(position / 1e-5)] + [np.round(uv * 8192) for uv in uvs], 1).astype("i8")
    _, group = np.unique(whole, axis=0, return_inverse=True)
    order = np.argsort(group.reshape(-1), kind="stable")
    into, lean = np.arange(len(position)), normal.astype(float).copy()
    hold = [{k: w for k, w in sorted(zip(a, b)) if w > .02} for a, b in zip(joints.tolist(), weights.tolist())]
    group, sides = group.reshape(-1)[order], normal.tolist()
    first = 0
    while first < len(order):
        last = first
        while last < len(order) and group[last] == group[first]:
            last += 1
        heads = []
        for v in order[first:last].tolist():
            head = next((h for h in heads if sum(i * j for i, j in zip(sides[v], sides[h])) > least
                         and sum(abs(hold[v].get(k, 0) - hold[h].get(k, 0)) for k in hold[v].keys() | hold[h].keys()) < .1), None)
            if head is None:
                heads.append(v)
            else:
                into[v] = head
                lean[head] += normal[v]
        first = last
    return into, (lean / np.maximum(np.linalg.norm(lean, axis=1, keepdims=True), 1e-9)).astype("<f4")


def room(position, parts, most, share=.4, least=.0008):
    """How far each triangle may move before it meets another layer: lining, skin or what is worn
    over it. A share of the way straight up or down to the next one, so that both can move.

    parts   triangles of each material
    most    metres where nothing is near, for each of them
    """
    corners = np.concatenate(parts)
    a, b, c = (position[corners[:, k]] for k in range(3))
    face = np.cross(b - a, c - a)
    face /= np.maximum(np.linalg.norm(face, axis=1, keepdims=True), 1e-12)
    # Points all over every triangle, at most some millimetres from each other.
    reach, spots, of = max(most) / share, [], []
    steps = np.ceil(np.maximum.reduce([np.linalg.norm(b - a, axis=1), np.linalg.norm(c - b, axis=1), np.linalg.norm(a - c, axis=1)]) / .006).astype(int).clip(1, 40)
    for step in np.unique(steps):
        here = np.flatnonzero(steps == step)
        i, j = (grid.ravel() for grid in np.mgrid[0:step + 1, 0:step + 1])
        i, j = (part[i + j <= step] / step for part in (i, j))
        spots.append((a[here, None] * (1 - i - j)[:, None] + b[here, None] * i[:, None] + c[here, None] * j[:, None]).reshape(-1, 3))
        of.append(np.repeat(here, len(i)))
    spots, of = np.concatenate(spots), np.concatenate(of)
    # Looked up in boxes as wide as the way that counts, each with its neighbours.
    box = np.floor(spots / reach).astype("i8")
    box -= box.min(0) - 1
    wide = box.max(0) + 2
    number = lambda at: (at[:, 0] * wide[1] + at[:, 1]) * wide[2] + at[:, 2]
    order = np.argsort(number(box), kind="stable")
    sorted_ = number(box)[order]
    gap = np.full(len(corners), reach)
    seen = np.unique(np.c_[of, np.round(spots / .003).astype("i8")], axis=0, return_index=True)[1]
    for x, y, z in np.ndindex(3, 3, 3):
        there = number(box[seen] + [x - 1, y - 1, z - 1])
        first, last = np.searchsorted(sorted_, there), np.searchsorted(sorted_, there, side="right")
        some = np.flatnonzero(last > first)
        for group in np.array_split(some, max(1, int((last - first)[some].sum() // 4_000_000) + 1)):
            much = (last - first)[group]
            one = np.repeat(seen[group], much)
            other = order[np.arange(much.sum()) - np.repeat(np.cumsum(much) - much, much) + np.repeat(first[group], much)]
            way = spots[other] - spots[one]
            high, far = np.abs((way * face[of[one]]).sum(1)), np.linalg.norm(way, axis=1)
            meets = (high > .93 * far) & (far > 1e-4) & (np.abs((face[of[one]] * face[of[other]]).sum(1)) > .5)
            np.minimum.at(gap, of[one][meets], far[meets])
    return np.clip(gap * share, least, np.repeat(most, [len(part) for part in parts]))


def thin(position, normal, joints, weights, parts, off):
    """parts: triangles of each material. off: metres, for each triangle of them all. Returns the points to keep and the parts, counted anew."""
    place = np.unique(np.round(position / 1e-5).astype("i8"), axis=0, return_inverse=True)[1].reshape(-1)
    corners = np.concatenate(parts)
    owner = np.repeat(np.arange(len(parts)), [len(part) for part in parts])
    at = place[corners]
    fine = (at[:, 0] != at[:, 1]) & (at[:, 1] != at[:, 2]) & (at[:, 2] != at[:, 0])
    corners, owner, at, off = corners[fine], owner[fine], at[fine], np.asarray(off, float)[fine]
    count = place.max() + 1
    spot = np.zeros((count, 3))
    spot[place] = position
    # How far a spot is from the planes of the triangles around it, as ten numbers that can be added up.
    a, b, c = (spot[at[:, k]] for k in range(3))
    face = np.cross(b - a, c - a)
    face /= np.maximum(np.linalg.norm(face, axis=1, keepdims=True), 1e-12)
    upper = np.triu_indices(4)

    def planes(n, p):
        whole = np.c_[n, -(n * p).sum(1)]
        return (whole[:, :, None] * whole[:, None, :])[:, upper[0], upper[1]]

    # Where less is allowed, the same way counts for more.
    limit, care = max(off) ** 2, (max(off) / off) ** 2
    sums, dear = np.zeros((count, 10)), np.ones(count)
    for k in range(3):
        np.add.at(sums, at[:, k], planes(face, a) * care[:, None])
        np.maximum.at(dear, at[:, k], care)
    # Where the surface, the material or the picture ends, a wall along the edge holds it.
    ends = {}
    for t, (x, y) in enumerate(zip(corners.tolist(), at.tolist())):
        for k in range(3):
            i, j = k, (k + 1) % 3
            i, j = (i, j) if y[i] < y[j] else (j, i)
            ends.setdefault((y[i], y[j]), []).append((t, x[i], x[j]))
    border = {}
    for (p, q), sides in ends.items():
        if len(sides) != 2 or sides[0][1:] != sides[1][1:] or owner[sides[0][0]] != owner[sides[1][0]]:
            border.setdefault(p, set()).add(q)
            border.setdefault(q, set()).add(p)
            for t, _, _ in sides:
                wall = np.cross(face[t], spot[q] - spot[p])
                wall /= max(np.linalg.norm(wall), 1e-12)
                held = planes(wall[None], spot[p][None])[0] * care[t]
                sums[p] += held
                sums[q] += held

    share = {}
    for v, (names, much) in enumerate(zip(joints.tolist(), weights.tolist())):
        share[v] = {}
        for name, value in zip(names, much):
            if value > 0:
                share[v][name] = share[v].get(name, 0) + value
    spots, lean, held = spot.tolist(), normal.tolist(), sums.tolist()
    triangles, around = [list(x) for x in corners.tolist()], [set() for _ in range(count)]
    at = place.tolist()
    for t, x in enumerate(triangles):
        for v in x:
            around[at[v]].add(t)
    age, dear = [0] * count, dear.tolist()

    def cross(p, q, r):
        ax, ay, az, bx, by, bz = q[0] - p[0], q[1] - p[1], q[2] - p[2], r[0] - p[0], r[1] - p[1], r[2] - p[2]
        return ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx

    def cost(p, q):
        """Of putting spot p onto q, and which point takes the place of which. None if that cannot be."""
        shared = around[p] & around[q]
        if not shared or p in border and q not in border[p]:
            return None
        into = {}
        for t in shared:
            one = next(v for v in triangles[t] if at[v] == p)
            into.setdefault(one, next(v for v in triangles[t] if at[v] == q))
        near_p = {at[v] for t in around[p] for v in triangles[t]}
        near_q = {at[v] for t in around[q] for v in triangles[t]}
        if len(near_p & near_q) - 2 > len(shared):
            return None
        x, y, z = goal = spots[q]
        for t in around[p] - shared:
            one = triangles[t]
            if not any(v in into for v in one):
                return None
            old = [spots[at[v]] for v in one]
            new = [goal if at[v] == p else s for v, s in zip(one, old)]
            m, n = cross(*old), cross(*new)
            size = (m[0] ** 2 + m[1] ** 2 + m[2] ** 2) * (n[0] ** 2 + n[1] ** 2 + n[2] ** 2)
            along = m[0] * n[0] + m[1] * n[1] + m[2] * n[2]
            if along <= 0 or along * along < .3 * size:
                return None
        g, h = held[p], held[q]
        s = [g[i] + h[i] for i in range(10)]
        moved = s[0] * x * x + 2 * s[1] * x * y + 2 * s[2] * x * z + 2 * s[3] * x + s[4] * y * y + 2 * s[5] * y * z + 2 * s[6] * y + s[7] * z * z + 2 * s[8] * z + s[9]
        far = sum((i - j) ** 2 for i, j in zip(spots[p], goal))
        other = 0
        for v, w in into.items():
            apart = 1 - sum(i * j for i, j in zip(lean[v], lean[w]))
            hang = sum(abs(share[v].get(k, 0) - share[w].get(k, 0)) for k in share[v].keys() | share[w].keys()) / 2
            other = max(other, .1 * apart + .15 * hang)
        return max(moved, 0) + far * (other + 1e-4) * max(dear[p], dear[q]), into

    heap = []

    def offer(p, q):
        found = cost(p, q)
        if found and found[0] <= limit:
            heapq.heappush(heap, (found[0], p, q, age[p], age[q]))

    for p, q in ends:
        offer(p, q)
        offer(q, p)
    while heap:
        _, p, q, one, two = heapq.heappop(heap)
        if age[p] != one or age[q] != two:
            continue
        found = cost(p, q)
        if not found or found[0] > limit:
            continue
        into = found[1]
        for t in list(around[p]):
            if t in around[q]:
                for v in triangles[t]:
                    around[at[v]].discard(t)
                triangles[t] = None
            else:
                triangles[t] = [into[v] if at[v] == p else v for v in triangles[t]]
                around[q].add(t)
        around[p] = set()
        held[q] = [i + j for i, j in zip(held[p], held[q])]
        if p in border:
            for r in border.pop(p):
                border[r].discard(p)
                if r != q:
                    border[r].add(q)
                    border[q].add(r)
        age[p] += 1
        age[q] += 1
        for r in {at[v] for t in around[q] for v in triangles[t]} - {q}:
            offer(r, q)
            offer(q, r)
    left = [(t, x) for t, x in enumerate(triangles) if x]
    which = owner[[t for t, _ in left]]
    corners = np.array([x for _, x in left])
    keep, anew = np.unique(corners, return_inverse=True)
    anew = anew.reshape(-1, 3)
    return keep, [anew[which == k] for k in range(len(parts))]
