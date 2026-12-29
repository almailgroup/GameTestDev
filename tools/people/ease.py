"""Clothes that hang. A garment fitted to the body comes as close as its skin all the way down: it shows the chest, the
hollow of the back and the navel as paint would. Woven and knitted cloth doesn't: it lies on what stands out furthest
(the chest and the shoulder blades, a belly) and falls from there, spanning the hollows, to a hem that stands off
the hips. `loose` gives a fitted garment that fall; its picture's shading is then made again for the shape it has."""
import numpy as np
from scipy import ndimage
from scipy.spatial import ConvexHull

import bake
import parts
from robes import smoothstep as step

ROUND, HIGH = 72, 0.01         # the body is measured at this many places round, every centimetre up


def span(pts):
    """how far out a ring of points reaches each way from the middle, with its hollows bridged (as cloth pulled round
    it would): at ROUND places"""
    a = (np.arange(ROUND) + 0.5) / ROUND * 2 * np.pi - np.pi
    d = np.stack([np.sin(a), np.cos(a)], 1)
    try:
        hull = ConvexHull(pts)
    except Exception:
        return None
    n, b = hull.equations[:, :2], hull.equations[:, 2]
    if (b >= 0).any():
        return None  # (the middle isn't inside it)
    along = d @ n.T
    return np.where(along > 1e-6, -b[None] / np.maximum(along, 1e-6), np.inf).min(1)


def fall(q, on, top, amount=0.8, ease=0.006, sides=0.6, taper=0.0, held=None, mid=None):
    """How far out each point of a garment goes to hang. q: its points as it stands; on: how much of each is the
    trunk's (the rest, a sleeve, stays); top: the height it hangs from (the chest: above it, it lies on the
    shoulders as it did); amount: 0 as it came, 1 falling straight; sides: how much of that at the sides, where arms
    hang; taper: how much it comes in again as it falls (m a m); held: a height where it is held in (tucked in, a
    belt): by there it is as it came. Gives the points moved."""
    mid = np.array([0.0, np.average(q[:, 2], weights=np.maximum(on, 1e-3))]) if mid is None else np.asarray(mid)
    rel = q[:, [0, 2]] - mid
    r = np.linalg.norm(rel, axis=1)
    a = np.arctan2(rel[:, 0], rel[:, 1])
    low = q[on > 0.5, 1].min()
    rows = int(np.ceil((top - low) / HIGH)) + 1
    R = np.full((rows, ROUND), np.nan)
    row = np.clip(np.round((top - q[:, 1]) / HIGH).astype(int), -1, rows - 1)
    for k in range(rows):
        i = (row == k) & (on > 0.5)
        if i.sum() < 8:
            continue
        got = span(rel[i])
        if got is not None:
            R[k] = got
    # (rows with too little in them: as the one above)
    for k in range(rows):
        if np.isnan(R[k]).any():
            R[k] = R[k - 1] if k and not np.isnan(R[k - 1]).any() else np.nan
    if np.isnan(R).any():
        first = next(k for k in range(rows) if not np.isnan(R[k]).any())
        R[:first] = R[first]
    R = ndimage.gaussian_filter(R, (0.8, 1.0), mode=("nearest", "wrap"))
    hang = R.copy()
    for k in range(1, rows):
        hang[k] = np.maximum(R[k], hang[k - 1] - taper * HIGH)
    ang = (np.arange(ROUND) + 0.5) / ROUND * 2 * np.pi - np.pi
    side = 1 - (1 - sides) * np.abs(np.sin(ang)) ** 3
    goal = R + (hang - R) * amount * side[None]
    # each point: out to where the cloth hangs at its height and bearing (its own hollows bridged with it)
    kf = np.clip((top - q[:, 1]) / HIGH, 0, rows - 1)
    af = (a + np.pi) / (2 * np.pi) * ROUND - 0.5
    want = ndimage.map_coordinates(np.concatenate([goal, goal[:, :1]], 1), [kf, af % ROUND], order=1, mode="nearest")
    start = step(top + 0.03, top - 0.05, q[:, 1])
    more = np.maximum(0, want - r) * amount + ease
    if held is not None:
        more = more * step(held, held + 0.09, q[:, 1])
    more = more * start * step(0.3, 0.7, on)
    out = q.copy()
    out[:, [0, 2]] += rel / np.maximum(r, 1e-6)[:, None] * more[:, None]
    return out


def sleeves(fig, q, W, ease=0.006, cuff=0.0, bones=("upperarm", "lowerarm")):
    """sleeves a little off the arm all round, and more at their open end (cuff): points moved out from the arm's bone"""
    names = fig.skel.names
    out = q.copy()
    for s in ("_l", "_r"):
        w = W[:, [i for i, n in enumerate(names) if n.endswith(s) and n.startswith(bones)]].sum(1)
        i = w > 0.05
        if not i.any():
            continue
        # the arm's line: through the sleeve's own points (their middle, and the way they run)
        c = np.average(q[i], axis=0, weights=w[i])
        u = np.linalg.svd((q[i] - c) * w[i, None], full_matrices=False)[2][0]
        u = u * np.sign(u[1]) * -1  # (pointing down the arm)
        t = (q - c) @ u
        off = (q - c) - np.outer(t, u)
        far = np.linalg.norm(off, axis=1)
        end = t[i].max()
        grow = ease + cuff * step(end - 0.09, end, t)
        out[i] += (off[i] / np.maximum(far[i], 1e-6)[:, None]) * (grow[i] * step(0.05, 0.6, w[i]))[:, None]
    return out


def loose(w, made, top=None, amount=0.8, ease=0.006, sides=0.6, taper=0.0, held=None, arm=0.005, cuff=0.006, ao=(0.45, 0.55), reach=0.10, wide=None):
    """A fitted garment (wardrobe.Made, as `worn(..., ao=(1, 0))` gives it: its picture without shading) made to hang:
    its trunk falls from the chest (`fall`), its sleeves stand off the arms; then the shading of its folds and
    of what it shades of itself is put in its picture for the shape it now has."""
    P = made.part
    fig = w.figs[P.sex]
    names = fig.skel.names
    armw = P.W[:, [i for i, n in enumerate(names) if n.startswith(("upperarm", "lowerarm", "hand"))]].sum(1)
    legw = P.W[:, [i for i, n in enumerate(names) if n.startswith(("thigh", "calf", "foot"))]].sum(1)
    if top is None:
        top = float(P.pose[armw > 0.5, 1].max()) - 0.11  # (the chest: a hand below the shoulder seam)
    on = 1 - step(0.25, 0.7, armw)
    if wide is not None:
        on = on * (np.abs(P.pose[:, 0]) < wide)  # (a cuff's button isn't the trunk's, whatever it is weighted to)
    q = fall(P.pose, on, top, amount, ease, sides, taper, held)
    if arm or cuff:
        q = sleeves(fig, q, P.W, arm, cuff)
    q[legw > 0.5] = P.pose[legw > 0.5]  # (a coverall's legs stay as they were)
    P.pose = q
    P.p = fig.st.rest(q, P.W, fig.easy_mats)
    n = P.shade(P.tris)
    P.set_normals(n, fig.easy_mats)
    sky = parts.occlusion(P.pose, n, [parts.tree(P.pose, P.tris)], reach=reach)
    sh, on_ = bake.raster(P.uv, P.tris, made.size, sky[:, None])
    pic = bake.linear(made.colour) * np.clip(ao[0] + ao[1] * sh, 0, 1)
    made.colour = bake.fill(bake.srgb(pic), on_)
    return made


def even_edge(w, made, where, times=14, off=0.0035, inward=2, open_=None):
    """An open edge made even. A headscarf laid as a grid on a model ends in steps round the face, and the steps dip
    into the cheeks; here the edge's points are drawn into one smooth line, the cloth just behind them follows, and none
    is left nearer the skin than `off`. where(p) -> is this point of an open edge one of those meant?
    open_: (height, how far to either side): the opening made wider there, for faces broader than this one"""
    P = made.part
    fig = w.figs[P.sex]
    n = int(P.place.max()) + 1
    at = np.zeros((n, 3))
    np.add.at(at, P.place, P.pose)
    at /= np.maximum(1, np.bincount(P.place, minlength=n))[:, None]
    t = P.place[P.tris]
    e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), axis=1)
    e, count = np.unique(e, axis=0, return_counts=True)
    rim = e[count == 1]
    rim = rim[where(at[rim[:, 0]]) & where(at[rim[:, 1]])]
    if not len(rim):
        return made
    # who is next to whom: along the edge, and in the cloth
    def joined(pairs):
        A = np.zeros((n, 3))
        k = np.zeros(n)
        def go(x):
            A[:] = 0
            k[:] = 0
            for a, b in ((0, 1), (1, 0)):
                np.add.at(A, pairs[:, a], x[pairs[:, b]])
                np.add.at(k, pairs[:, a], 1)
            return A / np.maximum(1, k)[:, None], k > 0
        return go
    along, cloth_ = joined(rim), joined(e)
    on = np.zeros(n, bool)
    on[rim.ravel()] = True
    body = parts.tree(*w.surface("body_" + P.sex))
    rings = [on]
    for _ in range(inward):
        mean, _k = cloth_(rings[-1][:, None] * np.ones(3))
        rings.append((mean[:, 0] > 0) & ~np.logical_or.reduce(rings))
    for _ in range(times):
        mean, has = along(at)
        at[on] += (mean[on] - at[on]) * 0.5
        for k, r in enumerate(rings[1:]):
            mean, has = cloth_(at)
            at[r] += (mean[r] - at[r]) * (0.5 / (k + 1))
    if open_:
        for k, r in enumerate(rings):
            at[r, 0] += np.sign(at[r, 0]) * open_[1] * (1 - k / len(rings)) * np.exp(-(((at[r, 1] - open_[0]) / 0.045) ** 2)) * np.clip(np.abs(at[r, 0]) / 0.03, 0, 1)
    for i in np.nonzero(np.logical_or.reduce(rings))[0]:
        q, nn, _, far = body.find_nearest(at[i].tolist())
        if q is None:
            continue
        q, nn = np.array(q), np.array(nn)
        gap = np.dot(at[i] - q, nn)
        if far < 0.03 and gap < off:
            at[i] += nn * (off - gap)
    moved = np.linalg.norm(at[P.place] - P.pose, axis=1)
    P.pose = np.where((moved > 1e-6)[:, None], at[P.place], P.pose)
    P.p = fig.st.rest(P.pose, P.W, fig.easy_mats)
    P.set_normals(P.shade(P.tris), fig.easy_mats)
    return made


def close_edge(w, made, where, gap=0.007, reach=0.06, most=0.035):
    """An open edge laid against the skin: where a scarf's edge round the face stands off it further than `gap`, it and the
    cloth within `reach` of it are brought in, so that nobody looks in behind it past the cheek."""
    P = made.part
    fig = w.figs[P.sex]
    n = int(P.place.max()) + 1
    at = np.zeros((n, 3))
    at[P.place] = P.pose
    t = P.place[P.tris]
    e, count = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), axis=1), axis=0, return_counts=True)
    rim = e[count == 1]
    rim = np.unique(rim[where(at[rim[:, 0]]) & where(at[rim[:, 1]])])
    body = parts.tree(*w.surface("body_" + P.sex))
    go = np.zeros((len(rim), 3))
    for k, i in enumerate(rim):
        q, nn, _, far = body.find_nearest(at[i].tolist())
        if q is not None and gap < far < 0.09:
            go[k] = (np.array(q) - at[i]) / far * min(most, far - gap)
    d = np.linalg.norm(at[rim][:, None] - at[rim][None], axis=2)
    k = np.exp(-(d / 0.018) ** 2)
    go = (k @ go) / k.sum(1, keepdims=True)
    d = np.linalg.norm(at[:, None] - at[rim][None], axis=2)
    k = np.exp(-((d - d.min(1, keepdims=True)) / 0.012) ** 2)
    move = (k @ go) / k.sum(1, keepdims=True) * (1 - step(0, reach, d.min(1)))[:, None]
    print("    ", made.tile if made.tile else "", "edge brought in, mm: most", round(float(np.linalg.norm(go, axis=1).max()) * 1000, 1), flush=True)
    P.pose = P.pose + move[P.place]
    P.p = fig.st.rest(P.pose, P.W, fig.easy_mats)
    P.set_normals(P.shade(P.tris), fig.easy_mats)
    return made


def fine_edge(w, made, where, longest=(0.006, 0.016), off=0.0035):
    """An open edge drawn as a curve. Thinning leaves a headscarf's edge round the face in straight cuts as long as
    a finger, with a corner between each two; here every stretch of it longer than `longest` (near, then in the
    middle distance; m) is cut into shorter ones, the new points on a curve through its neighbours and never nearer
    the skin than `off`. Only the triangle at the edge is divided, so it costs one triangle a new point.
    where(p) -> is this point of an open edge one of those meant?"""
    P = made.part
    fig = w.figs[P.sex]
    assert not P.moves, "fine_edge: for pieces that follow the head (no moves of their own)"
    body = parts.tree(*w.surface("body_" + P.sex))
    place = P.place
    n = int(place.max()) + 1
    at = np.zeros((n, 3))
    at[place] = P.pose
    rest_n = P.n
    new = dict(pose=[], uv=[], W=[], n=[])
    count = len(P.p)
    levels = []
    for k, tris in enumerate(P.lods):
        tris = np.asarray(tris)
        if k >= len(longest):
            levels.append(tris)
            continue
        t = place[tris]
        e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
        which = np.concatenate([np.arange(len(t))] * 3), np.repeat([0, 1, 2], len(t))
        key = np.sort(e, axis=1)
        _, inv, cnt = np.unique(key, axis=0, return_inverse=True, return_counts=True)
        rim = np.nonzero(cnt[inv.ravel()] == 1)[0]
        beside = {}
        for i in rim:
            a, b = e[i]
            beside.setdefault(a, []).append(b)
            beside.setdefault(b, []).append(a)
        other = lambda a, b: next((c for c in beside[a] if c != b), None) if len(beside[a]) == 2 else None
        out, gone, cut = [], np.zeros(len(tris), bool), {}
        for i in rim:
            a, b = e[i]
            far = np.linalg.norm(at[a] - at[b])
            if far <= longest[k] or not (where(at[[a]])[0] and where(at[[b]])[0]):
                continue
            tri, c0 = which[0][i], which[1][i]
            ia, ib = tris[tri][c0], tris[tri][(c0 + 1) % 3]
            # a curve from a to b that leaves a along the line from the point before it to b, and so on
            p0, p3 = other(a, b), other(b, a)
            ta = (at[b] - at[p0]) * far / (far + np.linalg.norm(at[a] - at[p0])) if p0 is not None else at[b] - at[a]
            tb = (at[p3] - at[a]) * far / (far + np.linalg.norm(at[p3] - at[b])) if p3 is not None else at[b] - at[a]
            pieces = min(8, int(np.ceil(far / longest[k])))
            seq = [ia]
            for j in range(1, pieces):
                s = j / pieces
                q = (2 * s ** 3 - 3 * s ** 2 + 1) * at[a] + (s ** 3 - 2 * s ** 2 + s) * ta + (-2 * s ** 3 + 3 * s ** 2) * at[b] + (s ** 3 - s ** 2) * tb
                hit, nn, _, d = body.find_nearest(q.tolist())
                if hit is not None and d < 0.03:
                    gap = np.dot(q - np.array(hit), np.array(nn))
                    q = q + np.array(nn) * max(0.0, off - gap)
                new["pose"].append(q)
                new["uv"].append(P.uv[ia] * (1 - s) + P.uv[ib] * s)
                new["W"].append(P.W[ia] * (1 - s) + P.W[ib] * s)
                new["n"].append(rest_n[ia] * (1 - s) + rest_n[ib] * s)
                seq.append(count)
                count += 1
            seq.append(ib)
            cut.setdefault(tri, {})[c0] = seq
        for tri, sides in cut.items():
            if len(sides) == 3:
                continue  # (a scrap by itself)
            gone[tri] = True
            v = tris[tri]
            if len(sides) == 1:
                (c0, seq), = sides.items()
                out += [(x, y, v[(c0 + 2) % 3]) for x, y in zip(seq, seq[1:])]
                continue
            # a corner of the edge: both its sides are cut, and the strip between them is laced from the corner out
            c0 = next(c for c in sides if (c + 1) % 3 in sides)
            A, B = sides[c0][::-1], sides[(c0 + 1) % 3]
            i = j = 0
            while i < len(A) - 1 or j < len(B) - 1:
                if j == len(B) - 1 or (i < len(A) - 1 and (i + 1) * (len(B) - 1) <= (j + 1) * (len(A) - 1)):
                    t3 = (A[i + 1], A[i], B[j])
                    i += 1
                else:
                    t3 = (A[i], B[j], B[j + 1])
                    j += 1
                if len(set(t3)) == 3:
                    out.append(t3)
        levels.append(np.concatenate([tris[~gone], np.array(out, int).reshape(-1, 3)]))
    if not new["pose"]:
        return made
    pose, W = np.concatenate([P.pose, new["pose"]]), np.concatenate([P.W, new["W"]])
    uv, nr = np.concatenate([P.uv, new["uv"]]), np.concatenate([rest_n, new["n"]])
    rest = np.concatenate([P.p, fig.st.rest(np.array(new["pose"]), np.array(new["W"]), fig.easy_mats)])
    T = np.concatenate(levels)
    Q = parts.Part(P.name, P.sex, rest, T.tolist(), [uv[t] for t in T], W, np.concatenate([P.slot, np.full(len(new["pose"]), P.slot[0])]), P.tile, pose=pose)
    cut = np.cumsum([0] + [len(l) for l in levels])
    Q.lods = [Q.tris[a: b] for a, b in zip(cut, cut[1:])]
    Q.n = nr[Q.src] / np.maximum(1e-9, np.linalg.norm(nr[Q.src], axis=1, keepdims=True))
    Q.bound = getattr(P, "bound", None)
    w.say("   ", P.name, "edge:", len(new["pose"]), "points more,", [len(l) for l in Q.lods], "triangles")
    made.part = Q
    return made
