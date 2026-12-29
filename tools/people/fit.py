"""The last fitting. A garment of the packs comes with the shape somebody once gave it for another body: a collar like a
boat, a tie half inside the shirt, a hole where the legs meet. Here each is put right after it's cut (points moved, a
piece of cloth set in), before it goes into the kit; what's cut like it is cut after that, so it has the same."""
import numpy as np
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

import bake
import cloth
import collars
import cuts
import hats
import headcloth
import parts
from parts import OVER, Part, TOP, TRIM
from robes import smoothstep as step


def settled(w, P, q):
    """its points put somewhere else; each distance's keep the way its own triangles face"""
    fig = w.figs[P.sex]
    P.pose = np.asarray(q, float)
    P.p = fig.st.rest(P.pose, P.W, fig.easy_mats)
    n = P.shade(P.tris)
    for l in P.lods[::-1]:
        on = np.unique(l)
        n[on] = P.shade(l)[on]
    P.set_normals(n, fig.easy_mats)
    return P


def edge_net(P, tris):
    """its points as a net (places, so a seam's two sides are one) with the length of each thread"""
    t = P.place[tris]
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    n = int(P.place.max()) + 1
    at = np.zeros((n, 3))
    at[P.place] = P.pose
    d = np.maximum(1e-6, np.linalg.norm(at[e[:, 0]] - at[e[:, 1]], axis=1))
    return coo_matrix((np.r_[d, d], (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr(), at


def rims(P, tris):
    """the places on its open edges"""
    t = P.place[tris]
    e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1)
    u, c = np.unique(e, axis=0, return_counts=True)
    return np.unique(u[c == 1])


def height_over(tree, x, z, top=2.0):
    """how high the outside of something is at each place from above (nan: not there)"""
    r = np.full(len(x), np.nan)
    for i in range(len(x)):
        h = tree.ray_cast([x[i], top, z[i]], [0, -1.0, 0], 1.2)
        if h[3] is not None:
            r[i] = top - h[3]
    return r


def neck_in(w, P, much=0.020, ends=0.35, reach=(0.100, 0.165)):
    """The neck of it drawn in to the neck of who wears it: `much` nearer at the sides (`ends` of that before and behind),
    all of it to `reach`[0] out from the middle and none past `reach`[1]; as far off the shoulder's slope as it was."""
    fig = w.figs[P.sex]
    arm = cuts.bones(P, fig, "upperarm", "lowerarm", "hand")
    skin = parts.tree(*w.surface("body_" + P.sex))
    q = P.pose.copy()
    z0 = -0.005
    r = np.hypot(q[:, 0], q[:, 2] - z0)
    low = 1.36 if P.sex == "m" else 1.40
    on = np.nonzero((r < reach[1]) & (q[:, 1] > low) & (arm < 0.4))[0]
    side = np.abs(q[on, 0]) / np.maximum(r[on], 1e-6)
    k = step(reach[1], reach[0], r[on]) * step(low, low + 0.06, q[on, 1]) * much * (ends + (1 - ends) * side ** 1.5)
    s = 1 - k / np.maximum(r[on], 0.03)
    x, z = q[on, 0] * s, z0 + (q[on, 2] - z0) * s
    was, now = height_over(skin, q[on, 0], q[on, 2], 1.52), height_over(skin, x, z, 1.52)
    up = np.where(np.isnan(was) | np.isnan(now), 0, np.clip(now - was, -0.02, 0.03))
    q[on, 0], q[on, 2] = x, z
    q[on, 1] += up * step(0.9, 0.5, np.abs(q[on, 2] - z0) / np.maximum(np.hypot(x, z - z0), 1e-6))
    return settled(w, P, q)


def leaf_down(w, P, wide=0.062, spread=0.60, long=0.86, most=1.36):
    """A collar folded over like a plate on the shoulders is turned down: its leaf (what hangs from the fold to its open
    edge) comes in to `spread` of how far out it lay, and lies on the shirt under it."""
    tris = P.lods[0]
    net, at = edge_net(P, tris)
    rim = rims(P, tris)
    r = np.hypot(at[:, 0], at[:, 2] + 0.005)
    # (the collar's own open edge: high up, round the neck, further out than the cut of the throat)
    rim = rim[(at[rim, 1] > most) & (r[rim] > 0.060) & (r[rim] < 0.19)]
    if not len(rim):
        return P
    far = dijkstra(net, indices=rim, min_only=True, limit=wide * 1.6)
    a = np.arctan2(at[:, 0], at[:, 2] + 0.005)
    # the fold: how high and how far out the highest of the cloth is, at each place round
    bins = np.linspace(-np.pi, np.pi, 49)
    mid = (bins[1:] + bins[:-1]) / 2
    F = np.full((48, 2), np.nan)
    used = np.unique(P.place[tris])
    for i in range(48):
        j = used[(np.abs(np.angle(np.exp(1j * (a[used] - mid[i])))) < 0.12) & (r[used] < 0.12) & (at[used, 1] > most) & (far[used] < wide * 1.5)]
        if len(j):
            top = j[np.argmax(at[j, 1])]
            F[i] = at[top, 1], r[top]
    ok = ~np.isnan(F[:, 0])
    F = np.stack([np.interp(mid, mid[ok], F[ok, c], period=2 * np.pi) for c in (0, 1)], 1)
    F = ndimage.gaussian_filter1d(F, 1.0, axis=0, mode="wrap")
    fy, fr = (np.interp(a, mid, F[:, c], period=2 * np.pi) for c in (0, 1))
    leaf = (far < wide) & (r > fr - 0.002) & (at[:, 1] < fy + 0.002)
    # what it lies on: the garment without its leaf
    keep = ~leaf[P.place[tris]].any(1)
    under = parts.tree(P.pose, tris[keep])
    new = at.copy()
    i = np.nonzero(leaf)[0]
    # (its two points in front stay where they were cut)
    k = step(np.radians(24), np.radians(62), np.abs(a[i]))
    spread, long = 1 - (1 - spread) * k, 1 - (1 - long) * k
    rr = fr[i] + (r[i] - fr[i]) * spread
    yy = fy[i] + (at[i, 1] - fy[i]) * long
    x, z = np.sin(a[i]) * rr, -0.005 + np.cos(a[i]) * rr
    floor = height_over(under, x, z, 1.54)
    # (never in what's under it; in front, where that is steep, it's kept off it the way it faces)
    yy = np.where(k > 0.02, np.maximum(yy, np.where(np.isnan(floor), -9, floor + 0.0035)), yy)
    new[i] = np.stack([x, yy, z], 1)
    for j in i[r[i] > fr[i] + 0.012]:
        h = under.find_nearest(new[j].tolist(), 0.03)
        if h[0] is not None:
            s = float(np.dot(new[j] - np.array(h[0]), np.array(h[1])))
            gap = 0.005 + 0.006 * step(2.2, 2.7, abs(a[j]))
            if s < gap:
                new[j] += np.array(h[1]) * (gap - s)
    # (and what's under it a little further in, or the nape came through)
    lid = parts.tree(new[P.place], tris[leaf[P.place[tris]].all(1)])
    n = np.zeros_like(at)
    n[P.place] = P.shade(tris)
    for j in used[(~leaf[used]) & (at[used, 1] > most - 0.03) & (r[used] < 0.17)]:
        for way in (1, -1):
            h = lid.ray_cast(new[j].tolist(), (n[j] * way).tolist(), 0.012)
            if h[3] is not None and h[3] < (0.004 if way > 0 else 0.012):
                new[j] -= n[j] * (0.004 - way * h[3])
                break
    q = P.pose + (new - at)[P.place]
    return settled(w, P, q)


def shoulders(w, P, most=0.007, square=0.0):
    """The head of each sleeve no further off the shoulder than `most`; square: a tailored one, padded out level to its end"""
    fig = w.figs[P.sex]
    body, F = w.surface("body_" + P.sex)
    skin = parts.tree(body, [t for t in F if fig.hand[t].max() < 0.3])
    q = P.pose.copy()
    n = P.shade(P.lods[0])
    for s, S in ((1, "l"), (-1, "r")):
        J = (fig.easy_mats[fig.bone("upperarm_" + S)] @ np.append(fig.skel.p[fig.bone("upperarm_" + S)], 1))[:3]
        d = q - J
        near = np.nonzero((np.linalg.norm(d, axis=1) < 0.16) & (d[:, 0] * s > -0.07) & (d[:, 1] > -0.09))[0]
        for i in near:
            h = skin.find_nearest(q[i].tolist(), 0.08)
            if h[0] is None:
                continue
            c, m = np.array(h[0]), np.array(h[1])
            off = float(np.dot(q[i] - c, m))
            k = step(0.16, 0.09, np.linalg.norm(d[i])) * step(-0.09, -0.03, d[i, 1]) * max(0.0, m[1] * 0.6 + m[0] * s) ** 0.5
            if off > most and np.linalg.norm(q[i] - c) < off * 1.3 + 0.004:
                q[i] -= m * (off - most) * min(1, k) * 0.9
        if square:
            x = np.abs(q[near, 0]) - abs(J[0])
            q[near, 1] += square * np.exp(-(((x - 0.000) / 0.035) ** 2)) * step(-0.02, 0.02, q[near, 1] - J[1]) * step(0.10, 0.06, np.abs(d[near, 2]))
    return settled(w, P, q)


def with_more(w, made, V, F, uv, W, slot, at_levels, moves_from=None):
    """a piece of cloth set in: its points and triangles go with the garment's at each distance (at_levels: which of its
    triangles each has)"""
    P = made.part
    fig = w.figs[P.sex]
    N = len(P.pose)
    j = cKDTree(P.pose).query(V)[1] if moves_from is None else moves_from
    levels = [np.concatenate([l, np.asarray(F)[i] + N]) if len(i) else l for l, i in zip(P.lods, at_levels)]
    T = np.concatenate(levels)
    pose, UV, WW = np.concatenate([P.pose, V]), np.concatenate([P.uv, uv]), np.concatenate([P.W, W])
    grow = lambda x: np.concatenate([x, x[j]])
    Q = Part(P.name, P.sex, fig.st.rest(pose, WW, fig.easy_mats), T.tolist(), [UV[t] for t in T], WW, np.concatenate([P.slot, np.full(len(V), slot)]), P.tile, pose=pose,
             moves={k: grow(x) for k, x in P.moves.items()}, flags=grow(P.flags))
    cut = np.cumsum([0] + [len(l) for l in levels])
    Q.lods = [Q.tris[a: b] for a, b in zip(cut, cut[1:])]
    Q.tris = Q.lods[0]
    Q.set_normals(Q.shade(Q.lods[0]), fig.easy_mats)
    for name in ("fitted", "bound"):
        if getattr(P, name, None):
            setattr(Q, name, True)
    made.part = Q
    return made


def off_body(w, P, gap):
    """its points no nearer the body than `gap`"""
    v, F = w.surface("body_" + P.sex)
    fig = w.figs[P.sex]
    skin = parts.tree(v, [t for t in F if fig.arm[t].max() < 0.3])
    q = P.pose.copy()
    for i in range(len(q)):
        h = skin.find_nearest(q[i].tolist(), 0.05)
        if h[0] is not None:
            s = float(np.dot(q[i] - np.array(h[0]), np.array(h[1])))
            if s < gap:
                q[i] += np.array(h[1]) * (gap - s)
    return cuts.together(P, q - P.pose) + P.pose


def crease(w, P, y=0.86, times=16):
    """where the legs meet, what was crumpled together is let go"""
    q = P.pose
    k = np.exp(-((q[:, 0] / 0.045) ** 2) - (((q[:, 1] - y) / 0.055) ** 2)) * 1.4
    M = cloth.neighbours(len(q), [list(t) for t in P.lods[0]])
    k = np.clip(k, 0, 1)
    x = q.copy()
    drawn = np.zeros(len(q), bool)
    drawn[np.unique(P.lods[0])] = True
    for _ in range(times):
        m = cuts.together(P, cloth.smooth(x, M, 1, 0.5))
        x = np.where((drawn & (k > 0.01))[:, None], x + (m - x) * k[:, None], x)
    settled(w, P, x)
    return settled(w, P, np.where((k > 0.01)[:, None], off_body(w, P, 0.006), x))


def gusset(w, made, slot=None, wide=0.034, inside=0.0025):
    """A strip of the same cloth set in where the legs meet, from the fly to the seat, just inside: legs cut apart left a
    hole there that was seen into whenever they walked."""
    P = made.part
    fig = w.figs[P.sex]
    tris = P.lods[0]
    if slot is not None:
        tris = tris[(P.slot[tris] == slot).all(1)]
    leg = cuts.bones(P, fig, "thigh", "calf")
    solid = parts.tree(P.pose, tris)
    c = np.array([0.0, 0.955, 0.02])
    a = np.radians(np.linspace(-60, 60, 7))    # (from behind, down and round to the front)
    r = np.full(len(a), np.nan)
    for i, t in enumerate(a):
        d = np.array([0, -np.cos(t), np.sin(t)])
        # (the outermost of what's there within a hand's breadth, over a finger's width of it)
        got = []
        for x in (-0.012, -0.006, 0, 0.006, 0.012):
            h = solid.ray_cast((c + [x, 0, 0]).tolist(), d.tolist(), 0.22)
            if h[3] is not None:
                got.append(h[3])
        if len(got) >= 2:
            r[i] = np.median(got)
    ok = ~np.isnan(r)
    if ok.sum() < 3:
        return made
    r = np.interp(np.arange(len(a)), np.nonzero(ok)[0], r[ok])
    r = np.minimum(r, ndimage.median_filter(r, 3, mode="nearest"))
    r = ndimage.gaussian_filter1d(r, 1.0, mode="nearest") - inside
    xs = np.linspace(-wide, wide, 3)
    V = np.array([[x, c[1] - np.cos(t) * (r[i] - 0.10 * abs(x)), c[2] + np.sin(t) * (r[i] - 0.10 * abs(x))] for i, t in enumerate(a) for x in xs])
    m = len(xs)
    F, few = [], []
    for i in range(len(a) - 1):
        for k in range(m - 1):
            p = i * m + k
            F += [[p, p + 1, p + m + 1], [p, p + m + 1, p + m]]
    # (its outside down: the way the rays went)
    n = np.cross(V[F[0][1]] - V[F[0][0]], V[F[0][2]] - V[F[0][0]])
    if n @ (V[0] - c) < 0:
        F = [f[::-1] for f in F]
    near = len(F)
    # (from further off, a strip a quarter as fine)
    for i in range(0, len(a) - 1, 3):
        p, q = i * m, (i + 3) * m
        few += [[p, p + m - 1, q + m - 1], [p, q + m - 1, q]]
    if np.cross(V[few[0][1]] - V[few[0][0]], V[few[0][2]] - V[few[0][0]]) @ (V[0] - c) < 0:
        few = [f[::-1] for f in few]
    F += few
    # it goes half with one leg and half with the other, as the seams beside it do; its picture is a plain bit of the cloth beside it
    used = np.unique(tris)
    d, j = cKDTree(P.pose[used]).query(V, k=24)
    g = 1 / (d + 0.02) ** 2
    W = np.einsum("nk,nkb->nb", g / g.sum(1, keepdims=True), P.W[used[j]])
    plain = used[np.argmin(np.linalg.norm(P.pose[used] - [0.05, 0.80, 0.09 if P.pose[used, 2].max() > 0.09 else 0.05], axis=1))]
    uv = np.tile(P.uv[plain], (len(V), 1)) + (V[:, :2] - V[:, :2].mean(0)) * 0.02
    return with_more(w, made, V, F, uv, W, P.slot[plain], [np.arange(near), np.arange(near, len(F)), []])


def tie(w):
    """A tie laid on the shirt: a knot under the collar's points, a blade that hangs from it down the chest to the belt."""
    fig = w.figs["m"]
    P = w.finished("shirt_m_tucked").part
    leaf = parts.tree(P.pose, P.lods[0])

    def front(x, y):
        got = [0.5 - h[3] for h in (leaf.ray_cast([x + e, y, 0.5], [0, 0, -1.0], 0.5) for e in (-0.006, 0, 0.006)) if h[3] is not None]
        return max(got) if got else 0.10
    TOP_, KNOT, END = 1.452, 1.408, 1.012

    def level(rows, cols, back):
        S = hats.Sheets()
        y = np.linspace(KNOT + 0.004, END, rows)
        f = (KNOT - y) / (KNOT - END)
        half = np.interp(f, [0, 0.10, 0.45, 0.87, 1], [0.0125, 0.0175, 0.028, 0.0415, 0.0415])
        u = np.linspace(-1, 1, cols)
        z = np.array([max(front(k * h, yy) for k in (-1, -0.5, 0, 0.5, 1)) for yy, h in zip(y, half)])
        # (it hangs: from the chest straight down, not in to the belt; and stiff, so it doesn't dip between the buttons)
        for i in range(1, rows):
            z[i] = max(z[i], z[i - 1] - 0.10 * (y[i - 1] - y[i]))
        z = np.maximum(z, ndimage.gaussian_filter1d(z, rows / 12, mode="nearest")) + np.interp(f, [0, 0.15, 1], [0.010, 0.007, 0.009]) + (0 if back else 0.006)
        G = np.stack([half[:, None] * u, y[:, None] - np.where(f[:, None] > 0.999, 0.043 * (1 - np.abs(u)), 0), z[:, None] - 0.0035 * u ** 4 + 0.0025 * np.exp(-(u / 0.3) ** 2) * 0], -1)
        # (a dimple under the knot)
        G[..., 2] -= 0.004 * np.exp(-((f[:, None] / 0.07) ** 2)) * np.exp(-((u[None] / 0.35) ** 2))
        at = np.stack([(u[None] * half[:, None] / 0.0415 * 0.46 + 0.5) * np.ones((rows, 1)), np.repeat(0.13 + 0.80 * f[:, None], cols, 1)], -1)
        at[-1, :, 1] += 0.06 * (1 - np.abs(u))
        c = [0, 1.2, -0.3]
        S.add(G, None, c, uv=at)
        if back:
            # its two edges, folded under
            for k in (0, cols - 1):
                e = np.stack([G[:, k], G[:, k] - np.array([0.004 * np.sign(u[k]), 0, 0.0045])], 1)
                S.add(e, None, [0, 1.2, G[rows // 2, k, 2] - 0.001], uv=np.stack([at[:, k]] * 2, 1))
        # the knot: a wedge, wider above
        n, m = (4, 7) if back else (2, 4)
        a = np.radians(np.linspace(-95, 95, m))
        g = np.linspace(0, 1, n)
        yk = TOP_ + (KNOT - 0.004 - TOP_) * g
        wk = 0.0205 - 0.0075 * g
        zk = np.array([max(front(k, yy) for k in (-0.008, 0, 0.008)) for yy in yk])
        zk = np.maximum(zk, np.interp(yk, [KNOT, TOP_], [z[0] - 0.009, zk.min()])) + 0.001
        K = np.stack([np.sin(a)[None] * wk[:, None], yk[:, None] * np.ones(m), zk[:, None] + 0.0125 * np.cos(a)[None] * (1 - 0.25 * g[:, None])], -1)
        S.add(K, None, [0, 1.43, 0.0], uv=np.stack([0.5 + 0.40 * np.sin(a)[None] * np.ones((n, 1)), 0.02 + 0.09 * g[:, None] * np.ones(m)], -1))
        return S
    used = np.unique(P.lods[0])
    used = used[cuts.bones(P, fig, "upperarm", "lowerarm", "hand")[used] < 0.05]

    def goes(V):
        d, j = cKDTree(P.pose[used]).query(V, k=12)
        g = 1 / (d + 0.01) ** 2
        return np.einsum("nk,nkb->nb", g / g.sum(1, keepdims=True), P.W[used[j]])
    made = hats.build(w, "tie_m", fig, TRIM, (64, 192), [level(16, 5, True), level(8, 3, False), level(3, 2, False)], ao=(0.75, 0.25), weigh=goes)
    made.part.fitted, made.part.bound = True, None
    return made


def tie_over(w, made):
    """the suit's own tie: over the shirt, which isn't there under it, and in under the jacket where that closes"""
    P = made.part
    out = P.pose + np.outer((P.slot == TRIM) * 0.004 * step(1.45, 1.38, P.pose[:, 1]), [0, 0, 1])
    settled(w, P, out)
    t = P.lods[0]
    of = P.slot[t]
    ties, coat = parts.tree(P.pose, t[(of == TRIM).all(1)]), parts.tree(P.pose, t[(of == OVER).all(1)])

    def under(i, tree, far):
        return tree.ray_cast((P.pose[i] + [0, 0, 0.0005]).tolist(), [0, 0, 1.0], far)[3] is not None

    def over(i, tree, far):
        return tree.ray_cast(P.pose[i].tolist(), [0, 0, -1.0], far)[3] is not None
    hid = np.zeros(len(P.pose), bool)
    for i in np.unique(t):
        if P.slot[i] == TOP and abs(P.pose[i, 0]) < 0.06 and P.pose[i, 2] > 0.05:
            # (or on it: buttons and the band they're on stand further out than the tie)
            hid[i] = under(i, ties, 0.03) or over(i, ties, 0.012) or under(i, coat, 0.012)
        elif P.slot[i] == TRIM:
            hid[i] = under(i, coat, 0.03) and P.pose[i, 1] < 1.30
    P.lods = [l[~hid[l].all(1)] for l in P.lods]
    # (six of the tie's own triangles were missing, white specks of the shirt behind it)
    headcloth.mended(P, P.slot == TRIM)
    return made


def hemmed(P):
    """trousers' legs without what's turned in at the hem: at the near level it stood out past the edge in points, like frayed cloth"""
    n = P.lods[0]
    f = np.cross(P.pose[n[:, 1]] - P.pose[n[:, 0]], P.pose[n[:, 2]] - P.pose[n[:, 0]])
    f /= np.maximum(1e-12, np.linalg.norm(f, axis=1, keepdims=True))
    mid = P.pose[n].mean(1)
    drop = np.zeros(len(n), bool)
    for s in (1, -1):
        leg = mid[:, 0] * s > 0
        at = P.pose[P.pose[:, 0] * s > 0]
        low = at[:, 1].min()
        c = np.median(at[at[:, 1] < low + 0.12], 0)
        out = (mid - c) * [1, 0, 1]
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        drop |= leg & (mid[:, 1] < low + 0.13) & ((f * out).sum(1) < 0.15)
    P.lods = [n[~drop], *P.lods[1:]]
    P.tris = P.lods[0]
    return P


def recipes(w, out):
    """the makers with this put after them"""
    then = {}

    def after(name, fn):
        then.setdefault(name, []).append(fn)

    def shaped(name, fn):
        after(name, lambda made: (fn(made.part), made)[1])

    for n in ("polo_m", "polo_m_tucked"):
        shaped(n, lambda P: neck_in(w, P, 0.020))
        shaped(n, lambda P: shoulders(w, P, 0.007))
    shaped("shirt_m_tucked", lambda P: leaf_down(w, P))
    for n in ("shirt_m", "shirt_m_tucked", "shirt_m_short"):
        shaped(n, lambda P: shoulders(w, P, 0.006))
    shaped("coverall_m", lambda P: shoulders(w, P, 0.009))
    shaped("jacket_m", lambda P: shoulders(w, P, 0.014, 0.004))
    shaped("suit_m", lambda P: shoulders(w, P, 0.011, 0.008))
    for n in ("coverall_m", "suit_m", "trousers_m"):
        shaped(n, lambda P: crease(w, P))
    for n in ("coverall_m", "suit_m", "trousers_m", "chinos_m", "jeans_m", "jeans_m_loose", "jeans_f"):
        after(n, lambda made: gusset(w, made))

    shaped("jeans_m_loose", hemmed)
    for n in ("hijab_a", "hijab_c", "shayla"):
        shaped(n, lambda P: settled(w, P, cuts.clear(w, P, ("abaya", "abaya_open"), 0.006).pose))
    after("suit_m", lambda made: tie_over(w, made))
    then["tie_m"] = [lambda made: tie(w)]
    for n in collars.ROUND:
        shaped(n, lambda P: collars.proud(w, P))
    for n, (kind, slot) in collars.OF.items():
        after(n, lambda made, kind=kind, slot=slot: collars.collared(w, made, kind, slot))

    def make(name, fn):
        def fitted():
            made = fn() if name != "tie_m" else None
            for g in then[name]:
                made = g(made)
            return made
        return fitted
    return [(n, make(n, fn) if n in then else fn) for n, fn in out], then
