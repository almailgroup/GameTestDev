"""How a piece's numbers are written so that little is left to download (read back in kit.ts):
each as fine as can be seen and no finer, in the order that packs best, and what follows from another left out."""
import numpy as np
import meshoptimizer as mo

mo.encode_vertex_version(1)

# places: a tenth of a millimetre on what's as long as a body, half that on heads, hands, hair and what's small
STEP, FINE = 1e-4, 5e-5
# places in a picture, to a quarter of one of its texels; hair's, in metres along and across it, to a sixteenth of a millimetre
QUARTER = 4
HAIR = 16384


def ordered(lods, n, first=None):
    """points and triangles in the order the graphics card likes and that packs best: strips of triangles, and the
    points as they come in those, the far level's first (so each level uses the first so many). first(triangles): those drawn before the others"""
    out = []
    for t in lods:
        before = np.zeros(len(t), bool) if first is None else first(t)
        done = []
        for part in (t[before], t[~before]):
            if len(part):
                i = np.ascontiguousarray(part.astype(np.uint32)).ravel()
                o = np.empty_like(i)
                mo.optimize_vertex_cache_strip(o, i, len(i), n)
                done.append(o)
        out.append(np.concatenate([*done, np.zeros(0, np.uint32)]))
    m, c = np.full(n, -1), 0
    for i in reversed(out):
        u, first = np.unique(i, return_index=True)
        u = u[np.argsort(first)]
        u = u[m[u] < 0]
        m[u] = np.arange(c, c + len(u))
        c += len(u)
    assert c == n, "points no level uses"
    return np.argsort(m), [m[i].reshape(-1, 3) for i in out]


def places(p, fine):
    """(lowest corner, step in metres, whole steps)"""
    lo, step = p.min(0), FINE if fine else STEP
    q = np.round((p - lo) / step)
    assert q.max() < 65536
    return lo, step, q.astype(np.uint16)


def normals(n, slot):
    """a direction as a place on an octahedron laid flat (two bytes), and the slot; 0, 0 where there's none"""
    s = np.abs(n).sum(1, keepdims=True)
    v = n / np.maximum(1e-9, s)
    x, y, under = v[:, 0], v[:, 1], v[:, 2] < 0
    a = np.where(under, (1 - np.abs(y)) * np.where(x >= 0, 1, -1), x)
    b = np.where(under, (1 - np.abs(x)) * np.where(y >= 0, 1, -1), y)
    o = np.round(np.stack([a, b], 1) * 127).astype(int) + 128
    o[s[:, 0] < 1e-6] = 0
    return np.concatenate([o, np.asarray(slot)[:, None], np.zeros((len(n), 1), int)], 1).astype(np.uint8)


def bones(ix, wt):
    """a point's bones by number, not by weight (neighbours' then stand in line), the last said again where it has
    fewer than four; and their shares of 255 but the first's, which is what's left"""
    ix, wt = ix.astype(int), wt.astype(int)
    o = np.argsort(np.where(wt > 0, ix, 999), 1, kind="stable")
    ix, wt = np.take_along_axis(ix, o, 1), np.take_along_axis(wt, o, 1)
    for c in range(1, 4):
        ix[:, c] = np.where(wt[:, c] > 0, ix[:, c], ix[:, c - 1])
    wt[:, 0] = 0
    return ix.astype(np.uint8), wt.astype(np.uint8)


def ties(ids, w, tris):
    """tied to the skin: which of its triangles, and how much of its second and third corners, in 63rds.
    (A packed triangle may come out begun at another of its corners: the lowest numbered is counted its first)"""
    of = {}
    for k, t in enumerate(tris.tolist()):
        a = t.index(min(t))
        of.setdefault(tuple(sorted(t)), (k, t[a:] + t[:a]))
    out = np.zeros((len(ids), 4), np.uint8)
    for i, (t, x) in enumerate(zip(ids.tolist(), w)):
        k, corners = of[tuple(sorted(t))]
        s = np.array([x[t.index(j)] for j in corners])
        s = s / s.sum() * 63
        b = int(round(s[1]))
        c = min(63 - b, int(round(s[2])))
        out[i] = k & 255, k >> 8, b, c
    return out
