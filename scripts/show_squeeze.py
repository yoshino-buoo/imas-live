"""Make the files of a stage show small before they travel. assets/stage-dancers.js opens them again.

Numbers are rounded to steps nobody can see, each is written as the change from the one before,
and the low and the high bytes lie apart. The web server's own compression does the rest. A dance
also leaves out pictures that lie close enough to the line between their neighbours.
"""

import numpy as np

BLOCK = 32  # Pictures that share one spacing.


def bytes_apart(changes):
    """Whole numbers of 16 bits, small ones near 0 whatever their sign: all low bytes, then all high ones."""
    changes = np.asarray(changes, "i8").astype("<i2").astype("i4").ravel()
    folded = np.where(changes < 0, -2 * changes - 1, 2 * changes).astype("<u2")
    return (folded & 255).astype("u1").tobytes() + (folded >> 8).astype("u1").tobytes()


def model(blob, arrays):
    """arrays: [start, values, columns, step] for each table in the blob. Returns the plan and the small file."""
    plan, out = [], bytearray()
    for start, values, columns, step in arrays:
        whole = values.reshape(-1, columns)
        if step == "shares":
            # Weights of a vertex must still add up to one, or it would move by itself.
            step, many = 1 / 255, np.floor(whole * 255 + 1e-6)
            left = (255 - many.sum(1)).round().astype(int)
            order = np.argsort(many - whole * 255, 1, kind="stable")
            for k in range(columns):
                many[np.arange(len(many)), order[:, k]] += left > k
        elif step:
            step = max(step, float(np.abs(whole).max(initial=0)) / 32000)
            many = np.round(whole / step)
        else:
            many = whole.astype("i8")
        out += bytes_apart(np.diff(many, axis=0, prepend=np.zeros((1, columns))).T)
        plan.append([start, values.size, columns, step or 0])
    return {"size": len(blob), "parts": plan}, bytes(out)


def spun(a, b):
    """Degrees between turns."""
    return np.degrees(2 * np.arccos(np.clip(np.abs((a * b).sum(-1)), 0, 1)))


def dance(moves, turns, members, reach, off=.006, steady=8, place=10000):
    """moves: pictures x 7 in metres, turns: pictures x bones x 4, both one member after the other.

    reach: how far what each bone carries goes from it, members x bones in metres. No point may be
    further than off from where it belongs, so the hips are kept closely and a finger loosely.
    steady: how many times finer than that turns are rounded, or slow movements would tremble."""
    count, bones = len(moves) // members, turns.shape[1]
    codes, first, second = bytearray(), [], []
    blocks = -(-(count - 1) // BLOCK)
    place = min(place, int(32000 / max(np.abs(moves).max(), 1e-6)))
    loose = np.radians(np.clip(np.degrees(off / np.maximum(np.asarray(reach) + .03, .05)), .1, 3))
    fine = np.clip(np.round(steady / loose), 100, 4000)
    for i in range(members):
        whole = turns[i * count:(i + 1) * count]
        whole = whole / np.linalg.norm(whole, axis=-1, keepdims=True)
        whole = np.concatenate([whole, np.repeat(whole[-1:], blocks * BLOCK + 1 - count, 0)])
        grid = np.round(whole * fine[i][None, :, None])
        piece = np.arange(blocks)[:, None] * BLOCK
        best = np.zeros((blocks, bones), int)
        for power in range(1, BLOCK.bit_length()):
            step, at = 1 << power, np.arange(BLOCK + 1)
            keys = grid[piece + np.arange(0, BLOCK + 1, step)]
            low = np.minimum(at // step, BLOCK // step - 1)
            share = ((at - low * step) / step)[None, :, None, None]
            line = keys[:, low] * (1 - share) + keys[:, low + 1] * share
            line /= np.linalg.norm(line, axis=-1, keepdims=True)
            best[spun(line, whole[piece + at]).max(1) <= np.degrees(loose[i])] = power
        codes += best.T.astype("u1").tobytes()
        for bone in range(bones):
            kept = np.concatenate([np.arange(k * BLOCK, (k + 1) * BLOCK, 1 << best[k, bone]) for k in range(blocks)] + [[blocks * BLOCK]])
            values = grid[kept, bone]
            for _ in range(2):  # The change of the change: limbs go on as they went.
                values = np.diff(values, axis=0, prepend=np.zeros((1, 4)))
            first.append(values.T.ravel())
        table = np.round(moves[i * count:(i + 1) * count] * place)
        for _ in range(2):
            table = np.diff(table, axis=0, prepend=np.zeros((1, 7)))
        second.append(table.T.ravel())
    first, second = np.concatenate(first), np.concatenate(second)
    return {"members": members, "block": BLOCK, "place": place, "kept": len(first)}, bytes(codes) + bytes_apart(second) + bytes_apart(first)
