"""Shirts' collars, made again. The packs' are a few big faces folded over: their edges ran in steps, their ends came out of
the shoulders in shards, and further off, thinned, nothing was left of them but splinters. So a garment's own collar is
cut off where it's sewn on, and one is made there: a stand round the neck, a fold, and a leaf that comes down from it over
the shoulders to its two points, with cloth's own thickness at the edge."""
import numpy as np
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

import bake
import figure
import parts
import robes
from cuts import edges
from parts import Part

step = robes.smoothstep

# stand: how high it is behind and in front, m; leaf: how long behind and to its points; ends: how far round from the throat
# the fold begins, radians (None: where the garment's own opening is); lean: how far the points are drawn to the side,
# degrees; round: how round the points are cut; lift: how far off what's under it the leaf lies; open: how much of a V
KINDS = {
    "shirt": dict(stand=(0.034, 0.026), leaf=(0.049, 0.070), ends=0.10, shut=True, lean=33, lift=0.0030, thick=0.0022),
    "open": dict(stand=(0.032, 0.012), leaf=(0.049, 0.070), ends=None, lean=26, lift=0.0030, thick=0.0022),
    "polo": dict(stand=(0.027, 0.016), leaf=(0.047, 0.058), ends=0.24, lean=30, lift=0.0032, thick=0.0028),
}
PAD = 0.085         # the picture's new strip, of its height


# whose collars are made here, of what kind, and (where a garment has more in it than a shirt) which of its colours that is
OF = {"shirt_m": ("open", None), "shirt_m_short": ("open", None), "shirt_m_tucked": ("shirt", None), "blouse_f": ("open", None),
      "polo_m": ("polo", None), "polo_m_tucked": ("polo", None)}

# what has a round neck, to be lifted clear of the shoulders beside it
ROUND = ("tshirt_f",)


def about(p):
    """round the neck from the throat (0), how far out from its middle, m"""
    z = p[..., 2] - robes.NECK_Z(p[..., 1])
    return np.arctan2(p[..., 0], z), np.hypot(p[..., 0], z)


def foot(a, sex):
    """how high a collar is sewn on, round the neck"""
    return 1.4825 - 0.0165 * np.cos(a) + 0.004 * np.sin(a) ** 2 + (0.013 if sex == "f" else 0)


def islands(P, tris):
    """which joined-up piece each triangle is of, and each piece's area, m2"""
    n = int(P.place.max()) + 1
    t = P.place[tris]
    e = np.concatenate([t[:, :2], t[:, 1:]])
    _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n)), directed=False)
    of = lab[t[:, 0]]
    area = np.linalg.norm(np.cross(P.pose[tris[:, 1]] - P.pose[tris[:, 0]], P.pose[tris[:, 2]] - P.pose[tris[:, 0]]), axis=1) / 2
    return of, np.bincount(of, area, minlength=lab.max() + 1)[of]


def leaves(P, slot, least=0.0008, placket=0.024):
    """each level's triangles without the collar that's folded down over the rest: what lies over more of the garment round the neck"""
    T = np.asarray(P.lods[0])
    tree = parts.tree(P.pose, T)
    c = P.pose[T].mean(1)
    n = np.cross(P.pose[T[:, 1]] - P.pose[T[:, 0]], P.pose[T[:, 2]] - P.pose[T[:, 0]])
    n /= np.maximum(1e-12, np.linalg.norm(n, axis=1, keepdims=True))
    a, r = about(c)
    zone = (c[:, 1] > 1.385) & (r < 0.165) & (~((np.abs(c[:, 0]) < placket) & (c[:, 2] > 0) & (c[:, 1] < 1.455)))
    if slot is not None:
        zone &= (P.slot[T[:, 0]] == slot) & (c[:, 1] > 1.42) & ~((np.abs(c[:, 0]) < 0.034) & (c[:, 2] > 0) & (c[:, 1] < 1.470))
    is_ = np.zeros(len(T), bool)
    for i in np.flatnonzero(zone):
        m = n[i] if n[i][1] > -0.2 else -n[i]
        h = tree.ray_cast((c[i] - m * 0.0012).tolist(), (-m).tolist(), 0.035)
        is_[i] = h[0] is not None and abs(float(np.dot(m, np.array(h[1])))) > 0.2
    of, big = islands(P, T[is_]) if is_.any() else (None, np.zeros(0))
    is_[np.flatnonzero(is_)[big < least]] = False
    # (and what's left of it once that's gone: scraps)
    _, big = islands(P, T[~is_])
    left = np.flatnonzero(~is_)
    is_[left[(big < 0.004) & (big > min(least, 0.00025)) & zone[left]]] = True
    k = int(P.place.max()) + 1
    on, off = np.zeros(k, bool), np.zeros(k, bool)
    on[P.place[T[is_]]] = True
    off[P.place[T[~is_]]] = True
    folded, kept, out = parts.tree(P.pose, T[is_]) if is_.any() else None, parts.tree(P.pose, T[~is_]), []
    for l in P.lods:
        l = np.asarray(l)
        q = P.place[l]
        gone = on[q].all(1) & ~off[q].all(1)
        # (a coarser one's triangles have other corners: they go with whichever of the two they lie nearer to)
        c = P.pose[l].mean(1)
        a, r = about(c)
        near = (c[:, 1] > 1.40) & (r < 0.15) & (np.abs(c[:, 0]) > 0.012) & (True if slot is None else P.slot[l[:, 0]] == slot)
        for i in np.flatnonzero(near & ~gone) if folded else ():
            much = 0
            for b in ((1, 1, 1), (4, 1, 1), (1, 4, 1), (1, 1, 4)):
                x = (P.pose[l[i]] * np.array(b)[:, None]).sum(0) / sum(b)
                f, k = (t.find_nearest(x.tolist(), 0.1)[3] for t in (folded, kept))
                much += f is not None and (k is None or f < k - 0.0015)
            gone[i] = much >= 3
        out.append(l[~gone])
    out[0] = T[~is_]
    # (buttons and other scraps are drawn close to only: with three triangles left they're black diamonds)
    for i in range(1, len(out)):
        out[i] = out[i][islands(P, out[i])[1] > 0.0007]
    return out


def far_out(tree, o, k, reach=0.2):
    """how far out from o along k the last of it is"""
    h = tree.ray_cast((np.asarray(o) + np.asarray(k) * reach).tolist(), (-np.asarray(k)).tolist(), reach)
    return np.nan if h[3] is None else reach - h[3]


def spanned(x, v, loop):
    ok = ~np.isnan(v)
    return np.interp(x, x[ok], v[ok], period=2 * np.pi if loop else None)


def pad(a, k):
    """a picture with the strip for the collar added under it"""
    if a is None:
        return None
    more = np.repeat(a[-1:], k, 0)
    return np.concatenate([a, more])


def collared(w, made, kind, slot=None):
    K, P = {"shut": False, **KINDS[kind]}, made.part
    fig, sex = w.figs[P.sex], P.sex
    skin = parts.tree(*w.surface("body_" + sex))

    # ---- its own collar off
    lods = leaves(P, slot, *((0.00006, 0.015) if kind == "polo" else ()))
    buttons = []
    if kind == "polo":
        which, big = islands(P, lods[0])
        bare_ = parts.tree(P.pose, lods[0][big > 0.0007])
        small = (big < 0.0007) & (big > 0.00002) & (np.abs(P.pose[lods[0]].mean(1)[:, 0]) < 0.03)
        for i in np.unique(which[small]):
            t = lods[0][which == i]
            at = P.pose[t].mean((0, 1))
            face = np.array([at[0], 0.02, max(0.02, at[2])])
            h = bare_.find_nearest(at.tolist(), 0.02)
            if h[0] is None:
                continue
            m = np.array(h[1]) * np.sign(np.dot(h[1], face))
            buttons.append((np.array(h[0]) + m * 0.0008, m, P.uv[t].mean((0, 1))))
        lods[0] = lods[0][~small]
    a, r = about(P.pose)
    seam = lambda x: foot(x, sex)
    high = seam(a)
    near = (r < 0.115) & (P.pose[:, 1] > 1.40)
    if slot is not None:
        near &= P.slot == slot
    bare = parts.tree(P.pose, lods[0])
    # (how far out the cloth is where it's sewn on)
    ring = np.linspace(-np.pi, np.pi, 73)
    d = lambda x: np.stack([np.sin(x), 0 * x, np.cos(x)], -1)
    neck = lambda y: np.array([0, y, robes.NECK_Z(y)])
    def round_(tree, dy=0.0, least=None):
        v = np.array([far_out(tree, neck(seam(x) + dy), d(x), 0.13) for x in ring])
        v = spanned(ring, v, True)
        return v if least is None else np.maximum(v, least)
    body = np.minimum(round_(skin), 0.085)
    at_seam = np.clip(round_(bare, -0.002), body + 0.004, body + 0.016)
    at_seam = ndimage.gaussian_filter1d(at_seam[:-1], 3, mode="wrap")
    R = lambda x: np.interp(x, ring[:-1], at_seam, period=2 * np.pi)
    seat = lambda x: np.stack([np.sin(x) * R(x), seam(x), robes.NECK_Z(seam(x)) + np.cos(x) * R(x)], -1)
    ends = K["ends"]
    if ends is None:
        used = np.unique(lods[0])
        at_top = used[(P.pose[used, 1] > high[used] - 0.006) & (np.abs(a[used]) < 1.2) & (r[used] < 0.115)]
        ends = float(np.clip(np.mean([np.abs(a[at_top][a[at_top] * s > 0]).min() for s in (1, -1)]), 0.12, 0.75))
    w.say("   ", made.tile, "collar from", round(float(np.degrees(ends))), "degrees off the throat")
    # what's higher than where it's sewn on goes; and what then ends short of there is drawn up to it
    N = len(P.p)
    extra, moved = [], []
    for i, l in enumerate(lods):
        above = near & (P.pose[:, 1] > high)
        l = l[~above[l].all(1)]
        e, _ = edges(P, l)
        rim = np.zeros(N, bool)
        rim[np.unique(e)] = True
        rim = np.isin(P.place, P.place[rim]) & (r < np.where(np.abs(a) > 1.9, 0.185, 0.155)) & (P.pose[:, 1] > high - 0.105) & (np.abs(a) > ends + 0.05) & (True if slot is None else P.slot == slot)
        if K["ends"] is None:
            rim &= (np.abs(a) > ends + 0.3) | (P.pose[:, 1] > high - 0.02)
        go = np.intersect1d(np.flatnonzero(above | rim), l)
        m = np.arange(N)
        m[go] = N + len(extra) + np.arange(len(go))
        extra += go.tolist()
        moved += seat(a[go]).tolist()
        lods[i] = m[l]
    extra = np.array(extra, int)
    allp = np.concatenate([P.pose, np.array(moved).reshape(-1, 3)])
    # (and clear of the skin: under a collar nobody had looked)
    shy = np.zeros(len(allp), bool)
    for j in np.unique(np.concatenate(lods)):
        aj, rj = about(allp[j])
        if rj > 0.19 or allp[j, 1] < 1.40 or abs(aj) < 0.5 or (slot is not None and P.slot[j if j < N else extra[j - N]] != slot):
            continue
        h = skin.find_nearest(allp[j].tolist(), 0.03)
        if h[0] is not None:
            m = np.array(h[1])
            s_ = float(np.dot(allp[j] - np.array(h[0]), m))
            if s_ < 0.0075:
                allp[j] += m * (0.0075 - s_)
                shy[j] = True
    from_ = np.concatenate([np.arange(N), extra])
    lods = [l[np.linalg.norm(np.cross(allp[l[:, 1]] - allp[l[:, 0]], allp[l[:, 2]] - allp[l[:, 0]]), axis=1) > 1e-8] for l in lods]
    # (inside a jacket it lies on the shirt, under the jacket's own)
    cloth = parts.tree(allp, lods[0] if slot is None else lods[0][P.slot[from_[lods[0][:, 0]]] == slot])

    def level(cols, rows, fine):
        """columns from one end round behind to the other: (cols + 1, rows, 3)"""
        t = np.linspace(-1, 1, cols + 1)
        t = np.sign(t) * (1 - (1 - np.abs(t)) ** 1.25)      # (closer together at the points)
        g = (np.pi - ends) * t                              # (0 behind)
        x = robes.wrap(g + np.pi)
        front = np.abs(t)
        k = (0.5 + 0.5 * np.cos(x))                         # (1 at the throat, 0 behind)
        stand = K["stand"][0] + (K["stand"][1] - K["stand"][0]) * k
        long = K["leaf"][0] + (K["leaf"][1] - K["leaf"][0]) * step(0.35, 0.95, front)
        lean = np.radians(K["lean"]) * step(0.55, 0.93, front)
        y0 = seam(x)
        u, side = d(x), np.stack([np.cos(x), 0 * x, -np.sin(x)], -1) * -np.sign(t)[:, None]
        base = np.stack([neck(b) for b in y0]) + u * R(x)[:, None]
        top_r = np.array([far_out(skin, neck(b), d(c), 0.10) for b, c in zip(y0 + stand, x)])
        top_r = ndimage.gaussian_filter1d(np.maximum(spanned(np.arange(len(x)), top_r, False) + 0.0055, R(x) - 0.45 * stand), 1.0 if fine else 0.5, mode="nearest")
        top = np.stack([neck(b) for b in y0 + stand]) + u * np.minimum(top_r, R(x) + 0.004)[:, None]
        thick = K["thick"]
        # the leaf, down from the fold: out a little, on whatever it comes to
        n = 12
        out = 0.16 + 0.14 * step(0.15, 0.5, front)
        gap = thick + (0.0022 if rows == "near" else 0.0045)
        p = top + u * (thick + 0.0016) + [0, -0.001, 0]
        go = (-np.array([0, 1.0, 0]) * np.cos(lean)[:, None] + side * np.sin(lean)[:, None]) * np.cos(out)[:, None] + u * np.sin(out)[:, None]
        line = [p]
        run = go.copy()
        for i in range(n):
            q = line[-1] + run * (long / n)[:, None]
            run = go.copy()
            for _ in range(3):
                # (off the stand behind it, which widens to the shoulders)
                h = np.clip((q[:, 1] - base[:, 1]) / (top[:, 1] - base[:, 1]), 0, 1)
                b_ = base + (top - base) * h[:, None]
                q += u * np.maximum(0, ((b_ - q) * u).sum(1) + gap)[:, None]
                for j in range(len(q)):
                    h = cloth.find_nearest(q[j].tolist(), 0.04)
                    if h[0] is None:
                        continue
                    m = np.array(h[1])
                    if np.dot(m, [u[j][0], 0.6, u[j][2]]) < 0:
                        m = -m
                    s = float(np.dot(q[j] - np.array(h[0]), m))
                    if s < K["lift"] + thick:
                        q[j] += m * (K["lift"] + thick - s)
                        # (and on along it, outwards)
                        e = go[j] - m * float(np.dot(go[j], m)) + 1e-4 * u[j]
                        run[j] = e / np.linalg.norm(e)
                q[1:-1] = q[1:-1] * 0.5 + (q[:-2] + q[2:]) * 0.25
            e = q - line[-1]
            line.append(line[-1] + e * ((long / n) / np.maximum(1e-6, np.linalg.norm(e, axis=1)))[:, None])
        L = np.stack(line, 1)                               # (cols + 1, n + 1, 3)
        L[1:-1] = L[1:-1] * 0.6 + (L[:-2] + L[2:]) * 0.2
        pick = lambda f: L[:, int(round(f * n))]
        # (its underside at the edge: cloth has a thickness)
        o = np.cross(L[:, -1] - L[:, -3], np.gradient(L[:, -1], axis=0))
        o /= np.maximum(1e-9, np.linalg.norm(o, axis=1, keepdims=True))
        o *= np.sign((o * (u + [0, 0.6, 0])).sum(1))[:, None]
        rim = L[:, -1]
        if rows == "near":
            G = [base - u * 0.0015 - [0, 0.004, 0], base * 0.4 + top * 0.6 - u * 0.001, top, top + u * 0.0016 + [0, 0.0022, 0], pick(0.0), pick(0.34), pick(0.67), rim, rim - o * thick * 0.8]
            v = [0.30, 0.10, 0.0, 0.0, 0.02, 0.36, 0.68, 0.98, 1.0]
        elif rows == "mid":
            G = [base - u * 0.0015 - [0, 0.004, 0], top, top + u * 0.0022 + [0, 0.0018, 0], pick(0.5), rim]
            v = [0.30, 0.0, 0.02, 0.52, 1.0]
        else:
            G = [top, rim]
            v = [0.0, 1.0]
        return np.stack(G, 1), np.array(v), t

    H, W_ = made.size[1], made.size[0]
    # (the strip: as many metres to a texel as the rest of its picture)
    T = np.asarray(P.lods[0])
    far = np.linalg.norm(np.cross(P.pose[T[:, 1]] - P.pose[T[:, 0]], P.pose[T[:, 2]] - P.pose[T[:, 0]]), axis=1).sum()
    e1, e2 = (P.uv[T[:, 1]] - P.uv[T[:, 0]]) * [W_, H], (P.uv[T[:, 2]] - P.uv[T[:, 0]]) * [W_, H]
    texel = np.sqrt(far / np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum())
    strip = int(np.ceil(H * PAD / 8)) * 8
    H2 = H + strip
    across = 2 * (np.pi - ends) * 0.075 / texel / W_
    V, F, U, of = [], [], [], []
    count = 0
    for lod, (cols, rows) in enumerate(((24, "near"), (18, "mid"), (8, "far"))):
        G, v, t = level(cols, rows, lod == 0)
        m = G.shape[1]
        V.append(G.reshape(-1, 3))
        uv = np.stack(np.broadcast_arrays(0.5 + t[:, None] * min(0.48, across / 2), (H + 3 + v[None] * (strip - 6)) / H2), -1).reshape(-1, 2)
        for i in range(cols):
            for j in range(m - 1):
                q = [count + i * m + j, count + i * m + j + 1, count + (i + 1) * m + j + 1, count + (i + 1) * m + j]
                F.append(q); U.append(uv[np.array(q) - count]); of += [lod] * 2
        count += len(V[-1])
        for at, face, spot in buttons if lod == 0 else ():
            # (round ones for the four-cornered ones it came with)
            e = np.cross([0, 1.0, 0], face)
            e /= np.linalg.norm(e)
            turn = np.arange(8) * np.pi / 4
            edge = at + (np.cos(turn)[:, None] * e + np.sin(turn)[:, None] * np.cross(face, e)) * 0.0056
            V.append(np.concatenate([edge, edge * 0.8 + at * 0.2 + face * 0.0016, [at + face * 0.0010]]))
            for i in range(8):
                k = (i + 1) % 8
                for q in ([i, k, 8 + k], [i, 8 + k, 8 + i], [8 + i, 8 + k, 16]):
                    F.append([count + x for x in q]); U.append(np.repeat(spot[None], 3, 0)); of += [lod]
            count += 17
        if K["shut"]:
            # (buttoned: its stand runs on across the throat from one end to the other)
            rows_ = {"near": [0, 1, 2], "mid": [0, 1], "far": []}[rows]
            for j, k in zip(rows_, rows_[1:]):
                q = [count, count + 2, count + 3, count + 1]
                V.append(np.array([G[-1, j], G[-1, k], G[0, j], G[0, k]]) + [0, 0, 0.0004])
                uv = np.array([[0.5 + e, (H + 3 + v[x] * (strip - 6)) / H2] for e in (-0.012, 0.012) for x in (j, k)])
                F.append(q); U.append(uv[[0, 2, 3, 1]]); of += [lod] * 2
                count += 4
    V, of = np.concatenate(V), np.array(of)
    # (what it goes with: the garment there as it was, a column's all the same way)
    near_ = np.unique(P.lods[0])
    W = np.zeros((len(V), P.W.shape[1]))
    for i, p in enumerate(V):
        dist = np.linalg.norm(P.pose[near_] - p, axis=1)
        j = np.argsort(dist)[:6]
        b = 1 / (dist[j] + 0.006) ** 2
        W[i] = (P.W[near_[j]] * b[:, None]).sum(0) / b.sum()

    # ---- one garment again
    M = len(from_)
    uv0 = (P.uv * [1, H / H2])[from_]
    faces = [t for l in lods for t in l.tolist()] + [[i + M for i in q] for q in F]
    uvs = [uv0[t] for l in lods for t in l] + U
    lev = np.concatenate([np.full(len(l), i) for i, l in enumerate(lods)] + [of])
    grow = lambda x, z: np.concatenate([x[from_], np.broadcast_to(z, (len(V),) + x.shape[1:])])
    first_ = P.p.copy()
    on = np.flatnonzero(shy[:N])
    if len(on):
        first_[on] = fig.st.rest(allp[on], P.W[on], fig.easy_mats)
    rest = np.concatenate([first_, fig.st.rest(allp[N:], P.W[extra], fig.easy_mats) if len(extra) else np.zeros((0, 3)), fig.st.rest(V, W, fig.easy_mats)])
    s = P.slot[near_[0]] if slot is None else slot
    Q = Part(P.name, sex, rest, faces, uvs, np.concatenate([P.W[from_], W]), grow(P.slot, s), P.tile, pose=np.concatenate([allp, V]), moves={k: grow(x, 0) for k, x in P.moves.items()}, flags=grow(P.flags, 0))
    Q.lods = [Q.tris[lev == i] for i in range(3)]
    Q.tris = Q.lods[0]
    n = np.zeros_like(Q.pose)
    for l in Q.lods[::-1]:
        on = np.unique(l)
        n[on] = Q.shade(l)[on]
    # (what was not touched keeps the normals it had)
    Q.set_normals(n, fig.easy_mats)
    keep = Q.src < N
    keep[keep] = r[Q.src[keep]] > 0.12
    Q.n[keep] = P.n[Q.src[keep]]
    for name in ("fitted", "bound"):
        if getattr(P, name, None):
            setattr(Q, name, True)
    # ---- its picture: the shade under the fold and at the stand's foot, a row of stitches in from the edge
    made.part = Q
    made.size = (W_, H2)
    made.colour, made.normal, made.mask = (pad(x, strip) for x in (made.colour, made.normal, made.mask))
    y_, x_ = np.mgrid[0:strip, 0:W_]
    v = np.clip((y_ + 0.5 - 3) / (strip - 6), 0, 1)
    end = np.abs((x_ + 0.5) / W_ - 0.5) / min(0.48, across / 2)
    light = 1 - 0.10 * np.exp(-((v - 0.88) / 0.035) ** 2) * (end < 0.95) - 0.10 * np.exp(-((end - 0.95) / 0.012) ** 2) * (v < 0.9) - 0.10 * step(0.10, 0.0, v)
    if kind == "polo":
        light = light - 0.05 * (0.5 + 0.5 * np.sin(x_ * 2 * np.pi / 3.0))
    made.colour[H:] = bake.srgb(bake.linear(np.full((strip, W_, 3), bake.srgb(np.array(bake.NEUTRAL)))) * light[..., None])
    if made.normal is not None:
        made.normal[H:] = np.array([0.5, 0.5, 1.0])[: made.normal.shape[2]]
    if made.mask is not None:
        made.mask[H:] = 0
    w.say("   ", P.name, "with a collar made for it", [len(l) for l in Q.lods], "triangles,", made.size)
    return made


def upright(w, over, high=0.050):
    """a stand collar for what is cut with a round neck (a tracksuit's top, a rider's, a chef's jacket): from under that neck
    straight up, over its edge and down again inside"""
    fig = w.figs["m"]
    skin, cloth = parts.tree(*w.surface("body_m")), parts.tree(*w.surface(over))
    neck = lambda y: np.array([0, y, robes.NECK_Z(y)])
    ring = np.linspace(-np.pi, np.pi, 73)
    u = np.stack([np.sin(ring), 0 * ring, np.cos(ring)], -1)

    def far(tree, dy, most):
        v = spanned(ring, np.array([far_out(tree, neck(foot(x, "m") + dy), d, 0.13) for x, d in zip(ring, u)]), True)
        return ndimage.gaussian_filter1d(np.minimum(v, most)[:-1], 3, mode="wrap")
    low, mid, top = far(skin, -0.016, 0.105) + 0.005, far(skin, 0.0, 0.085) + 0.0085, far(skin, high * 0.8, 0.075) + 0.0085
    top = np.minimum(top, mid)

    def level(cols, fine):
        import hats
        S = hats.Sheets()
        x = np.linspace(-np.pi, np.pi, cols + 1)
        d = np.stack([np.sin(x), 0 * x, np.cos(x)], -1)
        tall = high - 0.008 * (0.5 + 0.5 * np.cos(x))
        def row(k, r, off):
            y = foot(x, "m") + k
            return np.stack([neck(b) for b in y]) + d * (np.interp(x, ring[:-1], r, period=2 * np.pi) + off)[:, None]
        rows = [row(-0.016, low, 0), row(0.0, mid, 0), row(tall * 0.5, (mid + top) / 2, 0.0008), row(tall - 0.002, top, 0), row(tall, top, -0.0016), row(tall - 0.002, top, -0.0032), row(tall * 0.35, mid * 0.6 + top * 0.4, -0.0040)]
        if not fine:
            rows = [rows[0], rows[1], rows[3], rows[6]]
        S.add(np.stack(rows, 1), (0.02, 0.05, 0.98, 0.95), neck(1.50))
        return S
    import hats
    P = w.finished(over).part
    def weigh(V):
        used = np.unique(P.lods[0])
        W = np.zeros((len(V), P.W.shape[1]))
        for i, p in enumerate(V):
            dist = np.linalg.norm(P.pose[used] - p, axis=1)
            j = np.argsort(dist)[:6]
            b = 1 / (dist[j] + 0.006) ** 2
            W[i] = (P.W[used[j]] * b[:, None]).sum(0) / b.sum()
        return W
    return hats.build(w, "collar_m", fig, parts.TOP, (128, 32), [level(28, True), level(16, False), level(9, False)], ao=(0.7, 0.3), weigh=weigh)


def proud(w, P):
    """lifts what's cut without a collar clear of the shoulders beside the neck, where they came up through its edge"""
    fig = w.figs[P.sex]
    skin = parts.tree(*w.surface("body_" + P.sex))
    N = int(P.place.max()) + 1
    v = np.zeros((N, 3))
    v[P.place] = P.pose
    was = v.copy()
    a, r = about(v)
    zone = (v[:, 1] > 1.36) & (r < 0.20)
    T = np.unique(np.concatenate([np.sort(P.place[np.asarray(l)], 1) for l in P.lods[:2]]), axis=0)
    T = T[zone[T].all(1)]
    # (corners, and the middles of large triangles and their sides)
    at = np.array([(1, 0, 0), (0, 1, 0), (0, 0, 1), (1, 1, 0), (0, 1, 1), (1, 0, 1), (1, 1, 1), (4, 1, 1), (1, 4, 1), (1, 1, 4)], float)
    at /= at.sum(1, keepdims=True)
    for _ in range(4):
        up = np.zeros((N, 3))
        for t in T:
            for b in at:
                x = b @ v[t]
                h = skin.find_nearest(x.tolist(), 0.03)
                if h[0] is None:
                    continue
                m = np.array(h[1])
                s = 0.0085 - float(np.dot(x - np.array(h[0]), m))
                if s > 0:
                    for k, w_ in zip(t, b):
                        if w_ and s > np.linalg.norm(up[k]):
                            up[k] = m * s
        v += up
        if not up.any():
            break
    on = np.flatnonzero(np.linalg.norm(v - was, axis=1)[P.place] > 1e-6)
    P.pose[on] = v[P.place[on]]
    if len(on):
        P.p[on] = fig.st.rest(P.pose[on], P.W[on], fig.easy_mats)
