"""Hair and beards as shapes: a body of hair that stands off the skin, and over it locks one by one, each a curved
strip that starts in the skin, goes the way the style is combed and thins out to nothing. Nothing is painted: how
thick each place is with hairs, and how deep it lies among the rest, are numbers at the points, and the single hairs
are the game's (src/engine/character/people/skin.ts), laid along the strips by their uv: metres across, metres along."""
import numpy as np
from scipy import ndimage

import faces
import parts
import rig
from parts import HAIR, Part

DOWN = np.array([0, -1.0, 0])
UP, FRONT, SIDE = -DOWN, np.array([0, 0, 1.0]), np.array([1.0, 0, 0])


def unit(v):
    v = np.asarray(v, float)
    return v / max(1e-9, float(np.linalg.norm(v)))


def ease(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Head:
    """a head to grow hair on: the skin as the figure stands easy, and where hair grows on it"""

    def __init__(self, w, sex):
        self.fig, self.sex = w.figs[sex], sex
        self.skin = P = w.finished("skin_" + sex).part
        o = w.fine(sex)
        self.tree = parts.tree(o.easy, o.faces)
        self.L = faces.landmarks(self.fig)
        self.n = P.shade(P.tris)
        on = P.region == 0
        self.tris = P.tris[on[P.tris].all(1)]
        self.eye, self.chin = self.L["eye"], self.L["chin"]
        self.ear = np.array(self.L["ear"])
        self.top = float(P.pose[:, 1].max())
        self.back = float(P.pose[on, 2].min())
        self.front = self.L["front"]
        # where the hair turns about: high on the back of the head
        self.whorl = np.array([0.008, self.top - 0.012, self.back + 0.052])
        self.middle = np.array([0, self.ear[1] + 0.035, self.ear[2] + 0.004])

    def near(self, p):
        q, n, _, _ = self.tree.find_nearest([float(x) for x in p])
        q, n = np.array(q), np.array(n)
        d = p - q
        far = float(np.linalg.norm(d))
        s = far if d @ n > 0 else -far
        return q, n, s

    def roots(self, share, gap, seed, most=None):
        """points spread evenly over the skin where hair grows (share: how much, at each of the skin's points)"""
        r = np.random.default_rng(seed)
        P, T = self.skin.pose, self.tris
        a = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1) * share[T].mean(1)
        n = int(a.sum() / (gap * gap) * 6) + 10
        t = T[r.choice(len(T), n, p=a / a.sum())]
        b = r.dirichlet((1, 1, 1), n)
        p, nn = (np.einsum("nk,nkc->nc", b, x[t]) for x in (P, self.n))
        g = np.einsum("nk,nk->n", b, share[t])
        keep, grid = [], {}
        for i in range(n):
            if g[i] < 0.3:
                continue
            c = tuple(np.floor(p[i] / gap).astype(int))
            if any(np.linalg.norm(p[i] - p[j]) < gap for x in range(-1, 2) for y in range(-1, 2) for z in range(-1, 2) for j in grid.get((c[0] + x, c[1] + y, c[2] + z), ())):
                continue
            grid.setdefault(c, []).append(i)
            keep.append(i)
        return [(p[i], unit(nn[i])) for i in keep[:most]]


class Lock:
    """a strip of hair: its middle line, which way is out along it, how wide it is, how much hair is at its edges,
    in its middle and at its end, and how deep it lies (0 the skin … 1 the outside)"""

    def __init__(self, path, out, wide, edge=0.25, mid=1.0, end=0.0, deep=1.0, root=0.65, shape=None, arch=0.16, start=1.0):
        self.path, self.out, self.wide = np.array(path), np.array(out), wide
        self.edge, self.mid, self.end, self.deep, self.root, self.arch = edge, mid, end, deep, root, arch
        self.shape, self.start = shape, start


def grow(H, p, n, flow, long, steps, lift, stiff=0.35, hang=0.0, hug=1.35, cloth=0.012, jitter=None):
    """one lock from the skin at p: flow(p, t) -> which way it is combed there, lift(p, t) -> how far off the skin,
    hang: how soon it falls by its own weight"""
    path, out = [p - n * 0.0015], [n]
    d = unit(flow(p, 0) - n * (flow(p, 0) @ n) * 0.8 + n * 0.25)
    # (in small steps, or it goes past what it should lie on; and then as few points as were asked for)
    small = max(1, int(np.ceil(long / steps / 0.012)))
    many = steps * small
    step = long / many
    stiff, hang = stiff ** (1 / small), 1 - (1 - hang) ** (1 / small)
    x = p.copy()
    for s in range(1, many + 1):
        t = s / many
        q, m, sd = H.near(x)
        f = np.asarray(flow(x, t), float)
        near = sd < max(0.03, lift(x, t) * 1.7)
        if near:
            f = f - m * (f @ m)
        f = unit(f) if np.linalg.norm(f) > 1e-6 else d
        g = hang * ease(0.0, 1.0, t)
        g = g if near else 0.8
        d = unit(d * stiff + (1 - stiff) * (f * (1 - g) + DOWN * g))
        if jitter is not None:
            d = unit(d + jitter * (0.5 + t) / small)
        y = x + d * step
        q, m, sd = H.near(y)
        want = lift(y, t) + (cloth * ease(H.chin + 0.01, H.chin - 0.05, y[1]) if cloth else 0)
        if sd < want:
            y = y + m * (want - sd)
        elif hug and near and sd > want * hug and g < 0.6:
            y = y + m * (want * hug - sd)
        path.append(y)
        out.append(m if sd < 0.05 else unit(m + unit((y - H.middle) * [1, 0, 1])))
        d = unit(y - x)
        x = y
    path, out = np.array(path), np.array(out)
    if long > 0.09:  # (long hair has no corners in it)
        for _ in range(4):
            path[1:-1] = path[1:-1] * 0.5 + (path[:-2] + path[2:]) * 0.25
            out[1:-1] = out[1:-1] * 0.5 + (out[:-2] + out[2:]) * 0.25
    return path[::small], out[::small]


def strips(locks, r):
    """the locks as strips three points wide: places, faces, uv, (how much hair, how deep), normals"""
    V, F, U, S, N = [], [], [], [], []
    n = 0
    for k in locks:
        p, m, K = k.path, k.out, len(k.path) - 1
        t = np.linspace(0, 1, K + 1)
        d = np.gradient(p, axis=0)
        d /= np.maximum(1e-9, np.linalg.norm(d, axis=1, keepdims=True))
        o = m - d * (m * d).sum(1, keepdims=True)
        o /= np.maximum(1e-9, np.linalg.norm(o, axis=1, keepdims=True))
        a = np.cross(d, o)
        w = k.wide * (k.shape(t) if k.shape else np.interp(t, [0, 0.25, 0.7, 1], [0.7, 1.0, 0.9, 0.35])) / 2
        along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        u0, v0 = r.random() * 0.8, r.random() * 0.25
        full = np.interp(t, [0, 0.16, 0.55, 1], [k.start, 1, 1, k.end])
        deep = k.deep * np.interp(t, [0, 0.45, 1], [k.root, 0.92, 1.0])
        for i in range(K + 1):
            tip = i == K
            for s in ((0,) if tip else (-1, 0, 1)):
                V.append(p[i] + a[i] * s * w[i] - o[i] * (k.arch * w[i] * 2 * abs(s)))
                U.append((u0 + s * w[i] + 0.05, v0 + along[i]))
                S.append((full[i] * (k.edge if s else k.mid), deep[i] * (0.86 if s else 1)))
                N.append(unit(o[i] + a[i] * s * 0.55))
        for i in range(K):
            b, c = n + i * 3, n + (i + 1) * 3
            if i == K - 1:
                F += [[b, b + 1, c], [b + 1, b + 2, c]]
            else:
                F += [[b, b + 1, c + 1, c], [b + 1, b + 2, c + 2, c + 1]]
        n += K * 3 + 1
    return np.array(V), F, np.array(U), np.array(S), np.array(N)


def cut(P, N, T, share, at):
    """a mesh cut off along the line where share comes down to `at`: places, normals, triangles, shares"""
    V, M, S, F, new = [P], [N], [share], [], {}
    n = len(P)

    def between(i, j):
        nonlocal n
        i, j = min(i, j), max(i, j)
        if (i, j) not in new:
            k = np.clip((at - share[i]) / (share[j] - share[i]), 0.03, 0.97)
            V.append((P[i] + (P[j] - P[i]) * k)[None])
            M.append((N[i] + (N[j] - N[i]) * k)[None])
            S.append([at])
            new[i, j] = n
            n += 1
        return new[i, j]
    for t in T:
        on = share[t] >= at
        if on.all():
            F.append(list(t))
        elif on.any():
            q = []
            for k in range(3):
                i, j = int(t[k]), int(t[(k + 1) % 3])
                if on[k]:
                    q.append(i)
                if on[k] != on[(k + 1) % 3]:
                    q.append(between(i, j))
            F += [[q[0], q[k], q[k + 1]] for k in range(1, len(q) - 1)]
    return np.concatenate(V), np.concatenate(M), np.array(F, int).reshape(-1, 3), np.concatenate(S)


def shell(H, share, thick, way="crown", deep=0.55, level=0, keep=0.12, most=None, edge=None, lip=None):
    """the body of short hair: the skin itself, standing off by as much as the hair is thick there. edge: shaved off
    in a line where so much of it grows. lip: how much a place is moustache, combed out to the sides"""
    P = H.skin
    T = P.lods[level]
    on = P.region == 0
    T = T[on[T].all(1) & (share[T].max(1) > keep)]
    at, nn = P.pose, H.n
    if edge is not None:
        # (points at one place are one: a cut line runs on over the picture's seams)
        _, first, same = np.unique(np.round(at, 5), axis=0, return_index=True, return_inverse=True)
        at, nn, T, share = cut(at, nn, first[same.ravel()][T], np.clip(share, 0, 1), edge)
    if most and len(T) > most:
        T = parts.simplify(at, T, nn, most, 0.3, None, (0.3, 0.3, 0.3))
    ids, back = np.unique(T, return_inverse=True)
    T = back.reshape(-1, 3)
    p, n, s = at[ids], nn[ids], np.clip(share[ids], 0, 1)
    H.skin_ids, H.shell_at = ids, p
    high = np.array([thick(x) for x in p]) * (ease(0.05, 0.75, s) if edge is None else 0.35 + 0.65 * ease(edge, 0.9, s)) - 0.0006
    v = p + n * high[:, None]
    if way == "crown":
        c = H.whorl
        d = v - c
        e = unit(H.middle - c)  # (round the line from the crown down through the head)
        x = unit(np.cross(UP, e))
        y = np.cross(e, x)
        an = np.arctan2(d @ x, d @ y)
        far = np.linalg.norm(d, axis=1)
        uv = lambda q: _round(an[q], 0.095, far[q])
    elif way == "back":  # (combed from the forehead to the nape)
        an = np.arctan2(v[:, 0], v[:, 1] - H.middle[1])
        uv = lambda q: _round(an[q], 0.090, H.front + 0.01 - v[q, 2] + 0.4 * (H.top - v[q, 1]))
    elif isinstance(way, float):  # (combed to both sides from a parting there)
        # (at the back of the head there's no across: straight down)
        bk = ease(-0.35, -0.85, n[:, 2])
        uv = lambda q: np.stack([np.clip(0.45 + (v[q, 2] - H.middle[2]) * (1 - bk[q]) + v[q, 0] * bk[q] - 0.08 * bk[q], 0, 1), np.clip(np.abs(v[q, 0] - way) * (1 - bk[q]) + H.top - v[q, 1] + 0.05, 0, 1)], 1)
    else:
        an = np.arctan2(v[:, 0], v[:, 2] - H.middle[2])
        # (down the cheeks, and back along under the jaw)
        low = H.top - v[:, 1] + ease(-0.35, -0.85, n[:, 1]) * (H.front - 0.02 - v[:, 2]) * 0.8
        o = np.zeros(len(v)) if lip is None else np.array([lip(x) for x in p])
        ax = np.abs(v[:, 0])

        def uv(q):
            u = _round(an[q], 0.085, low[q])
            if o[q].mean() > 0.5:
                u = np.stack([0.4 + (v[q, 1] - H.L["mouth"]) * 0.80 + ax[q] * 0.60, 0.05 + ax[q] * 0.80 + (H.top - v[q, 1]) * 0.60], 1)
            return u
    U = [uv(q) for q in T]
    S = np.stack([ease(0.1, 0.62, s) if edge is None else 0.80 + 0.20 * ease(edge, edge + 0.25, s), np.full(len(s), deep)], 1)
    return v, T.tolist(), U, S, n


def fur(H, share, thick, way="crown", layers=5, lean=0.6, full=0.96, few=0.14, root=0.30, out=None, turn=0.0, most=300, edge=None, lip=None):
    """short hair as what it is, hairs standing in the skin: the same pattern of them drawn on shells one over another,
    fewer the further out, moved along the way they lean. (out: moves each shell's points, by its share of the way out)"""
    L = []
    for i in range(layers):
        k = (i + 0.35) / (layers - 0.65)
        v, F, U, S, n = shell(H, share, lambda p: thick(p) * k, way, most=most, edge=None if edge is None else edge + (0.95 - edge) * 0.5 * k ** 2, lip=lip)
        if out is not None:
            v = v + out(v, k)
        by = np.array([thick(p) for p in H.shell_at]) * k * lean
        S[:, 0] = np.clip(S[:, 0], 0, 1) * (full + (few - full) * k ** 1.25)
        S[:, 1] = root + (1 - root) * k
        U = [u - np.stack([by[q] * turn, by[q]], 1) for u, q in zip(U, F)]
        L.append((v, F, U, S, n, 1))
    return L


def _round(a, r, v):
    a = a - np.round((a - a[0]) / (2 * np.pi)) * 2 * np.pi
    return np.stack([np.clip(0.4 + a * r, 0, 1), np.clip(v + 0.05, 0, 1)], 1)


def tube(path, wide, sides=8, deep=0.5, twist=0.0):
    """a tail, a plait's strand: round a line"""
    K = len(path)
    d = np.gradient(path, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    a = np.cross(d, FRONT if abs(d[0] @ FRONT) < 0.8 else UP)
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(d, a)
    an = np.linspace(0, 2 * np.pi, sides + 1)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    V, U, N = [], [], []
    for i in range(K):
        for x in an:
            o = a[i] * np.cos(x) + b[i] * np.sin(x)
            V.append(path[i] + o * wide[i])
            U.append((0.3 + x * max(wide), along[i] + twist * x + 0.1))
            N.append(o)
    m = sides + 1
    F = [[i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j] for i in range(K - 1) for j in range(sides)]
    S = np.stack([np.ones(len(V)), np.full(len(V), deep)], 1)
    return np.array(V), F, [np.array(U)[q] for q in F], S, np.array(N)


def assemble(w, H, name, near, middle, far, falls=False):
    """near, middle, far: lists of (places, faces, uv (a point or a corner each), (hair, depth), normals[, short hairs])"""
    fig = H.fig
    V, F, U, S, N, part_of = [], [], [], [], [], []
    n = 0
    for lod, group in enumerate((near, middle, far)):
        for v, f, u, s, nn, *stub in group:
            if not len(v):
                continue
            V.append(v)
            S.append(np.concatenate([s, np.full((len(v), 1), float(bool(stub)))], 1))
            N.append(nn)
            for j, q in enumerate(f):
                F.append([n + int(i) for i in q])
                U.append(np.asarray(u[j]) if isinstance(u, list) else u[list(q)])
                part_of.append(lod)
            n += len(v)
    V, S, N = np.concatenate(V), np.concatenate(S), np.concatenate(N)
    W = np.zeros((n, len(fig.skel.names)))
    head = fig.bone("Head")
    W[:, head] = 1
    if falls or V[:, 1].min() < H.chin:
        # below the chin it goes more and more with what it lies on
        o = w.fine(H.sex)
        body = np.nonzero((o.hand < 0.1) & (o.easy[:, 1] > 0.9) & (o.neck < (1.1 if falls else 0.99)))[0] if falls else np.arange(len(o.easy))
        from scipy.spatial import cKDTree
        d, i = cKDTree(o.easy[body]).query(V, k=12)
        k = 1 / (d + 0.01)
        near_ = np.einsum("nk,nkb->nb", k / k.sum(1, keepdims=True), o.w[body][i])
        arm = [j for j, b in enumerate(fig.skel.names) if b.startswith(("upperarm", "lowerarm", "hand", "clavicle"))]
        spine = fig.bone("spine_05") if "spine_05" in fig.skel.names else fig.bone("spine_03")
        near_[:, spine] += near_[:, arm].sum(1)
        near_[:, arm] = 0
        by = (ease(H.chin + 0.01, H.chin - 0.16, V[:, 1]) * 0.85 if falls else ease(H.chin + 0.015, H.chin - 0.03, V[:, 1]))[:, None]
        W = W * (1 - by) + near_ * by
    rest = fig.st.rest(V, W, fig.easy_mats)
    # (each point's own numbers are carried through the Part's splitting by its `src`)
    P = Part(name, H.sex, rest, F, U, W, HAIR, "hair", pose=V)
    P.strand = np.clip(S, 0, 1)[P.src]
    N = N / np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True))
    P.set_normals(N[P.src], fig.easy_mats)
    lod_of = np.concatenate([[k] * (len(q) - 2) for k, q in zip(part_of, F)])
    P.lods = [P.tris[lod_of == k] for k in range(3)]
    P.bound = True
    w.say("  ", name, [len(l) for l in P.lods], "triangles")
    from wardrobe import Made
    return Made(P, "hair", (4, 4), extra=dict(hair=True))


# ---- styles ------------------------------------------------------------------------------------------------------

def pick(locks, r, share):
    """some of the locks, for further off"""
    k = r.permutation(len(locks))[: int(len(locks) * share)]
    return [locks[i] for i in sorted(k)]


def coarse(locks, wide=1.6, every=2):
    out = []
    for k in locks:
        i = sorted({0, len(k.path) - 1, *range(0, len(k.path), every)})
        out.append(Lock(k.path[i], k.out[i], k.wide * wide, 0.5, k.mid, 0.15, k.deep, k.root, k.shape, k.arch, k.start))
    return out


def short(w, name, sex, seed, flow, long, lift, wide, gap, share=None, steps=4, hang=0.0, edge=0.38, mids=0.3, jit=0.10, layers=5, clear=1.0, lean=0.6):
    """hair that lies along the head: long(p), lift(p) in metres. What is clipped short is hairs on shells (fur), what is
    longer than a finger's breadth locks over them"""
    H = Head(w, sex)
    r = np.random.default_rng(seed)
    grows = H.skin.paint[:, 0]
    if share is not None:
        grows = grows * np.array([share(H, p) for p in H.skin.pose])
    else:
        grows = grows * np.array([fade(H, p, 0.55) for p in H.skin.pose])
    locks = []
    if steps:
        longer = np.array([ease(0.024, 0.034, long(H, p)) for p in H.skin.pose])
        for p, n in H.roots(grows * longer, gap, seed):
            L, up = long(H, p) * r.uniform(0.75, 1.2), lift(H, p) * r.uniform(0.7, 1.25)
            path, out = grow(H, p, n, lambda x, t: flow(H, x, t, p), L, steps, lambda x, t: 0.0015 + up * np.interp(t, [0, 0.35, 1], [0.5, 1.05, 0.62]), hang=hang, jitter=r.normal(0, jit, 3))
            locks.append(Lock(path, out, wide(H, p) * r.uniform(0.7, 1.25), edge, deep=r.uniform(0.74, 1.0), root=0.7, arch=0.06))
    t = lambda p: min(lift(H, p), 0.0065 + lift(H, p) * 0.35) * clear
    m = shell(H, grows, lambda p: t(p) * 0.95, deep=0.85, level=1)
    small = shell(H, grows, lambda p: t(p), deep=0.85, level=2)
    return assemble(w, H, name, [strips(locks, r), *fur(H, grows, t, layers=layers, lean=lean)], [m, strips(coarse(pick(locks, r, mids)), r)], [small])


def crown_flow(H, x, t, root):
    """out from the whorl: forward over the top, down the sides and the back"""
    d = (x - H.whorl) * [1.0, 1, 1]
    top = ease(H.eye + 0.06, H.top - 0.01, x[1])
    return unit(d) * 0.6 + FRONT * 0.7 * top * ease(H.whorl[2] - 0.02, H.whorl[2] + 0.05, x[2]) + DOWN * (1 - top) * 0.9


def fade(H, p, low=0.30):
    """clipped closer and closer towards the ears and the nape"""
    return low + (1 - low) * ease(H.ear[1] - 0.012 + 0.012 * ease(H.ear[2], H.back, p[2]), H.ear[1] + 0.040, p[1])


def cropped(w, name, high=0.0052, long=0.019, seed=3, share=None, sides=0.75, lean=0.6):
    """clippers' work: a few millimetres, longer on top"""
    top = lambda H, p: ease(H.eye + 0.02, H.eye + 0.075, p[1])
    share = share or (lambda H, p: fade(H, p))
    return short(w, name, "m", seed, crown_flow, lambda H, p: long * (sides + (1 - sides) * top(H, p)), lambda H, p: high * (sides * 0.7 + (1 - sides * 0.7) * top(H, p)),
                 None, 0.01, share=share, steps=0, lean=lean)


def lumps(p, size, seed):
    """a smooth unevenness over a head, about -1 to 1, its bumps so big"""
    r = np.random.default_rng(seed)
    k = r.normal(0, 1, (7, 3))
    k /= np.linalg.norm(k, axis=1, keepdims=True) * size / 3.14 / r.uniform(0.7, 1.3, (7, 1))
    return np.sin(p @ k.T + r.uniform(0, 6.28, 7)).sum(-1) / 2.6


def sculpted(w, name, high, push=None, way="crown", share=None, sex="m", seed=1, rough=0.0, size=0.02, ridges=None, layers=((0.60, 1.0, 0.60), (0.80, 0.84, 0.78), (0.92, 0.50, 0.90), (1.0, 0.24, 1.0)), most=430, wisps=0, lean=0.5, wisp=None, close=0.55, fringe=None, coil=1.0):
    """Hair with a shape: one body of it, opaque, high(H, p) metres off the skin and pushed over by push(H, p), its outside
    going over into single hairs. layers: how far out each is, how dense, how light. ridges(H, p): how much lower it is between one comb's
    tooth and the next; wisps: how many thin locks stand out of its outline;
    fringe(H, p): where it hangs out past the hairline; coil: how much shorter than straight its hairs are drawn"""
    H = Head(w, sex)
    r = np.random.default_rng(seed)
    q = H.skin.pose
    grows = H.skin.paint[:, 0] * np.array([share(H, p) if share else fade(H, p, close) for p in q])
    t = lambda p: high(H, p) * (1 + rough * lumps(np.asarray(p), size, seed)) * (1 - (ridges(H, p) if ridges else 0))
    over = (lambda v, k: np.array([push(H, p) * k ** 1.6 for p in v])) if push else None

    def body(k, dense, deep, level=0, most=None):
        v, F, U, S, n = shell(H, grows, lambda p: t(p) * k, way, deep=deep, level=level, most=most)
        if over:
            out = np.array([fringe(H, p) for p in q[H.skin_ids]]) if fringe else 0
            v = v + over(v, k) * np.maximum(np.clip(grows[H.skin_ids] * 1.5, 0, 1), out)[:, None]
            S[:, 0] = np.maximum(S[:, 0], out * 0.62 * (grows[H.skin_ids] > 0.02))
            # (combed over, it still lies outside the head)
            for i in range(len(v)):
                _, m, far = H.near(v[i])
                v[i] += m * max(0, min(0.004, 0.6 * t(q[H.skin_ids[i]])) * k + 0.0012 - far) * np.clip(S[i, 0] * 3, 0, 1)
        by = np.array([t(p) for p in q[H.skin_ids]]) * k * lean
        S[:, 0] = np.clip(S[:, 0], 0, 1) * dense
        # (lit as its own shape is, not as the skull under it)
        P = np.zeros_like(v)
        F_ = np.asarray(F)
        c = np.cross(v[F_[:, 1]] - v[F_[:, 0]], v[F_[:, 2]] - v[F_[:, 0]])
        for i in range(3):
            np.add.at(P, F_[:, i], c)
        same = {}
        for i, x in enumerate(np.round(v, 5).tolist()):
            same.setdefault(tuple(x), []).append(i)
        for i in same.values():
            P[i] = P[i].sum(0)
        P /= np.maximum(1e-12, np.linalg.norm(P, axis=1, keepdims=True))
        P[(P * n).sum(1) < 0] = n[(P * n).sum(1) < 0]
        n = P * 0.75 + n * 0.25
        return v, F, [np.clip((u - np.stack([by[i] * 0, by[i]], 1)) * [1, coil], 0, 1) for u, i in zip(U, F)], S, n / np.linalg.norm(n, axis=1, keepdims=True), 1
    locks = []
    if wisps:
        for p, n in H.roots(grows * np.array([wisp(H, x) for x in q]), 0.007, seed)[:wisps]:
            h = t(p)
            d = push(H, p) if push else 0 * n
            k = np.linspace(0.6, 1.0 + r.uniform(0.0, 0.14), 4)
            path = p + n * (h * np.minimum(k, 1.08))[:, None] + d * (k ** 1.6)[:, None] + r.normal(0, 0.0012, 3) * k[:, None] ** 2
            side = unit(np.cross(path[-1] - path[0], n))
            locks.append(Lock(path, np.repeat(n[None], 4, 0), 0.006 * r.uniform(0.7, 1.4), 0.0, mid=0.7, deep=r.uniform(0.85, 1), root=0.8))
    L = [body(*x, most=most) for x in layers]
    return assemble(w, H, name, ([strips(locks, r)] if locks else []) + L, [body(0.98, 1.0, 0.85, 1)], [body(0.95, 1.0, 0.85, 2)])


def above(H, p, low=0.045, high=0.080):
    return ease(H.eye + low, H.eye + high, p[1])


def parted(w, name, at=0.034):
    """combed over from a parting"""
    line = lambda H, p: np.exp(-(((p[0] - at) / 0.0045) ** 2)) * ease(H.back + 0.05, H.back + 0.08, p[2])
    big = lambda H, p: np.exp(-(((p[0] - at + 0.030) / 0.024) ** 2)) * ease(H.front - 0.10, H.front - 0.035, p[2])
    return sculpted(w, name, lambda H, p: 0.0055 + above(H, p) * (0.0085 + 0.0095 * big(H, p)), lambda H, p: above(H, p) * (-SIDE * 0.010 * big(H, p) + FRONT * 0.004 * big(H, p)), way=at, seed=5, rough=0.13, size=0.022,
                    ridges=lambda H, p: 0.72 * line(H, p) * above(H, p) + 0.10 * (0.5 + 0.5 * np.sin(p[2] * 420 + p[0] * 60)) * above(H, p),
                    wisps=0, wisp=lambda H, p: above(H, p) * ease(H.front - 0.055, H.front - 0.035, p[2]))


def swept(w, name, up=0.027, back=0.018, over=0.010, seed=8, wisps=0, rough=0.12, sleek=0.10):
    """long on top, brushed up and back from the forehead"""
    fore = lambda H, p: ease(H.front - 0.085, H.front - 0.030, p[2])
    return sculpted(w, name, lambda H, p: 0.005 + above(H, p) * (over + up * fore(H, p)), lambda H, p: above(H, p) * fore(H, p) * (FRONT * 0.008 - FRONT * back * ease(H.eye + 0.085, H.eye + 0.105, p[1])), way="back", seed=seed, rough=rough, size=0.030,
                    ridges=lambda H, p: sleek * (0.5 + 0.5 * np.sin(p[0] * 520 + 2 * np.sin(p[2] * 50))) * above(H, p), wisps=wisps, wisp=lambda H, p: above(H, p) * ease(H.front - 0.06, H.front - 0.04, p[2]))


def forward(w, name):
    """combed forward, a short fringe over the forehead"""
    fore = lambda H, p: ease(H.front - 0.060, H.front - 0.030, p[2]) * ease(0.062, 0.045, abs(p[0]))
    return sculpted(w, name, lambda H, p: 0.0055 + above(H, p) * 0.0085, lambda H, p: above(H, p, 0.055, 0.075) * fore(H, p) * (FRONT * 0.009 - UP * 0.024 * (1 + 0.30 * lumps(p, 0.014, 4))), seed=11, rough=0.14, size=0.020, fringe=lambda H, p: above(H, p, 0.055, 0.070) * fore(H, p),
                    ridges=lambda H, p: 0.12 * (0.5 + 0.5 * np.sin(p[0] * 480 + 3 * np.sin(p[2] * 60))) * above(H, p), wisps=0, wisp=lambda H, p: above(H, p) * ease(H.front - 0.055, H.front - 0.035, p[2]))


def curly(w, name, high=0.013, sides=0.5, size=0.020, rough=0.20, sex="m", seed=4, most=480, share=None, close=0.7):
    """curls close together: a body of small round lumps"""
    return sculpted(w, name, lambda H, p: high * (sides + (1 - sides) * ease(H.eye - 0.005, H.eye + 0.07, p[1])), seed=seed, rough=rough, size=size, sex=sex, most=most, lean=0.1, coil=2.7, share=share, close=close,
                    layers=((0.74, 1.0, 0.55), (0.86, 0.80, 0.72), (0.95, 0.46, 0.88), (1.03, 0.20, 1.0)))


def ball(w, name, out, sex="m", seed=7, most=460, rough=0.06):
    """tight coils grown out: a round cloud, whatever the skull under it; it rolls in to the skin at the forehead, before the ears and at the nape"""
    def high(H, p):
        C = np.array([0, H.eye + 0.036, (H.front + H.back) / 2 - 0.004])
        q = np.asarray(p) - C
        room = 0.108 + out - np.linalg.norm(q * [1.02, 0.97, 0.94])
        nape = ease(H.ear[1] - 0.030, H.ear[1] + 0.060, p[1]) if p[2] < H.ear[2] + 0.01 else ease(H.ear[1] + 0.005, H.ear[1] + 0.050, p[1])
        brow = 1 - 0.62 * ease(H.front - 0.040, H.front - 0.004, p[2]) * (1 - ease(H.eye + 0.070, H.eye + 0.100, p[1]))
        return np.clip(room, 0.45 * out, 1.15 * out) * (0.22 + 0.78 * nape) * brow
    return sculpted(w, name, high, seed=seed, rough=rough, size=0.026, sex=sex, most=most, lean=0.0, coil=2.7, close=0.85,
                    layers=((0.74, 1.0, 0.55), (0.86, 0.80, 0.72), (0.95, 0.46, 0.88), (1.03, 0.20, 1.0)))


class Fall:
    """How hair hangs that nothing holds: one smooth surface, from the parting over the head and down round the neck,
    laid on whatever is under it. A place on it is (round, s): round from the back of the head (0) to beside the face
    (-1 and 1), s metres from the parting. Where it comes to a shoulder it goes down before it or behind it."""

    SPLIT = 0.80  # hair rooted further round than this falls in front

    def __init__(self, H, part, down, volume, wave=0.0, every=0.12, curl=0.0, face=2.02, close=0.55, seed=1):
        self.H, self.part, self.volume, self.wave, self.every, self.curl, self.face = H, part, volume, wave, every, curl, face
        r = np.random.default_rng(seed)
        self.phase = r.uniform(0, 6.28, 4)
        self.C = np.array([0, H.ear[1] + 0.035, H.ear[2] + 0.004])
        crown, fore = np.array([part, H.top + 0.02, H.back + 0.062]), np.array([part * 1.5, H.eye + 0.078, H.front + 0.02])
        self.crown, self.fore = unit(crown - self.C), unit(fore - self.C)
        self.end = down
        # how far out the body is, round it and down it (from a middle that goes from the head's to the neck's)
        self.Y = np.arange(self.C[1], 1.08, -0.008)
        self.A = np.linspace(-np.pi, np.pi, 97)
        R = np.zeros((len(self.Y), len(self.A)))
        for i, y in enumerate(self.Y):
            c = self.mid(y)
            for j, a in enumerate(self.A):
                d = np.array([np.sin(a), 0, -np.cos(a)])
                h = H.tree.ray_cast((c + d * 0.45).tolist(), (-d).tolist(), 0.45)
                R[i, j] = 0.45 - h[3] if h[3] is not None else 0.03
        # (over the ears, not round them; clear of what is worn below the neck)
        R = ndimage.gaussian_filter(R, (1.0, 1.2), mode=("nearest", "wrap"))
        body = R + 0.002 + 0.016 * ease(H.chin + 0.01, H.chin - 0.06, self.Y)[:, None]
        out = body.copy()
        out[0] += volume
        for i in range(1, len(self.Y)):
            low = ease(H.eye, H.chin - 0.02, self.Y[i])
            out[i] = np.maximum(body[i] + volume * (1 - 0.6 * low), out[i - 1] - 0.008 * close * low)
        for _ in range(3):
            out = np.maximum(ndimage.gaussian_filter(out, (2.0, 2.0), mode=("nearest", "wrap")), body + 0.003)
        self.R = out

    def mid(self, y):
        return np.array([0, y, np.interp(y, [1.38, self.H.chin - 0.03, self.C[1]], [-0.015, -0.01, self.C[2]])])

    def at(self, y, a):
        c = self.mid(y)
        r = ndimage.map_coordinates(self.R, [[np.clip((self.C[1] - y) / 0.008, 0, len(self.Y) - 1)], [(a + np.pi) / (2 * np.pi) * 96]], order=1, mode="nearest")[0]
        return c + np.array([np.sin(a), 0, -np.cos(a)]) * r, r

    def line(self, round_, long, steps, off=0.0, sway=0.0):
        """the way one lock lies: its points, which way is out at each"""
        H, side, k = self.H, np.sign(round_) or 1.0, abs(round_)
        a = k * self.face
        d0 = unit(self.crown * (1 - ease(0.45, 1, k)) + self.fore * ease(0.45, 1, k))
        d1 = np.array([np.sin(a) * side, 0, -np.cos(a)])
        top = []
        for t in np.linspace(0, 1, 13):
            w = np.arccos(np.clip(d0 @ d1, -1, 1))
            d = (np.sin((1 - t) * w) * d0 + np.sin(t * w) * d1) / np.sin(w)
            h = H.tree.ray_cast((self.C + d * 0.3).tolist(), (-d).tolist(), 0.3)
            r = 0.3 - h[3]
            top.append(self.C + d * (r + self.volume * (0.40 + 0.60 * ease(0, 0.45, t)) + 0.0035))
        end, _ = self.at(self.C[1], a * side)
        top = np.array(top)
        top += (end - top[-1]) * (np.linspace(0, 1, 13) ** 2)[:, None]
        pts = list(top)
        y, gone = self.C[1], 0.0
        while gone < 0.9 and y > 1.09:
            y -= 0.012
            # (round to the back of the shoulder, or the front of it)
            low = ease(H.chin + 0.03, H.chin - 0.10, y)
            goal = a * 0.60 if k < self.SPLIT else 2.22 + (k - self.SPLIT) * 1.5
            p, r = self.at(y, side * (a + (goal - a) * low))
            pts.append(p)
            gone += 0.012
        pts = np.array(pts)
        s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        if long is None:
            long = float(np.interp(-self.end, -pts[12:, 1], s[12:]))
        # (closer together over the head, which is round, than down the back)
        t = min(long, s[-1]) * np.linspace(0, 1, steps + 1) ** (1.35 if long > 0.2 else 1.0)
        # (rounded, its root staying where it is)
        led = ndimage.gaussian_filter1d(np.concatenate([2 * pts[0] - pts[8:0:-1], pts]), 2.0, axis=0, mode="nearest")[8:]
        p = np.stack([np.interp(t, s, led[:, i]) for i in range(3)], 1)
        d = np.gradient(p, axis=0)
        d /= np.maximum(1e-9, np.linalg.norm(d, axis=1, keepdims=True))
        o = p - np.array([self.C * (q[1] > self.C[1]) + self.mid(q[1]) * (q[1] <= self.C[1]) for q in p])
        o -= d * (o * d).sum(1, keepdims=True)
        o /= np.maximum(1e-9, np.linalg.norm(o, axis=1, keepdims=True))
        across = np.cross(d, o)
        f = t / self.every * 6.283 + self.phase[0] + 0.9 * np.sin(round_ * 5 + self.phase[1]) + 0.5 * np.sin(round_ * 11 + self.phase[2])
        w = self.wave * ease(0.06, 0.20, t)
        p = p + across * (np.sin(f) * w + sway * ease(0.05, 0.3, t))[:, None] + o * (off * ease(0, 0.06, t) + (np.cos(f) + 0.6) * 0.45 * w - self.curl * ease(0.72, 1, t / t[-1]) ** 2)[:, None]
        return p, o, t


def loose(w, name, seed, part, down, wave=0.0, every=0.12, curl=0.0, volume=0.012, fringe=False, count=52, wide=0.031, steps=9, layers=0.0):
    """a woman's hair hanging free: parted at `part`, down to `down` metres above the ground as she stands.
    layers: how much shorter some of it is"""
    H = Head(w, "f")
    r = np.random.default_rng(seed)
    S = Fall(H, part, down, volume, wave, every, curl, seed=seed)
    uneven = lambda k: 0.012 * np.sin(k * 23 + 1) + 0.008 * np.sin(k * 41)

    def sheet(cols, rows, off, deep, thin):
        """the body of it: a sheet over the whole surface, turned in to the skin along the face"""
        ks = np.linspace(-1, 1, cols)
        ks = np.sign(ks) * np.abs(ks) ** 0.9
        V, N, U, A, long = [], [], [], [], []
        edge = lambda k: (S.line(k, None, rows, off), k)
        lines = [edge(k) for k in ks]
        first, last = lines[0], lines[-1]
        # (its two front edges, once more, lying on the skin)
        def tucked(l):
            (p, o, t), k = l
            q = p - o * (volume + off)[..., None] * 0.9 if np.ndim(off) else p - o * (volume + off) * 0.9
            back = np.array([np.sign(k), 0, 0]) * 0.004 - FRONT * 0.010
            return (q + back, o, t), k * 1.03
        lines = [tucked(first), *lines, tucked(last)]
        for (p, o, t), k in lines:
            V.append(p)
            N.append(o)
            U.append(np.stack([np.full(len(t), 0.5 + k * 0.30), t + 0.05], 1))
            end = np.clip((t[-1] + uneven(k) - t) / 0.05, 0, 1)
            A.append(np.stack([0.25 + 0.75 * end, deep * np.interp(t, [0, 0.02, 0.3], [0.50, 0.95, 1])], 1))
        n, m = len(lines), rows + 1
        F = []
        for i in range(n - 1):
            for j in range(rows):
                q = [i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1]
                pts = np.concatenate(V)[q] if False else [V[i][j], V[i + 1][j], V[i + 1][j + 1], V[i][j + 1]]
                split = (abs(lines[i][1]) < S.SPLIT) != (abs(lines[i + 1][1]) < S.SPLIT)
                if split and np.linalg.norm(pts[2] - pts[3]) > 2.2 * np.linalg.norm(V[i + 1][3] - V[i][3]) + 0.02:
                    continue  # (at a shoulder: before it and behind it)
                F.append(q)
        V, N, U, A = (np.concatenate(x) for x in (V, N, U, A))
        # (facing out)
        t = F[len(F) // 2]
        if np.cross(V[t[1]] - V[t[0]], V[t[2]] - V[t[0]]) @ N[t[0]] < 0:
            F = [q[::-1] for q in F]
        return V, F, U, A, N
    locks = []
    ks = np.concatenate([np.linspace(-1, 1, count * 2 // 3), r.uniform(-1, 1, count - count * 2 // 3), [-1.0, 1.0, -0.96, 0.96]])
    for n, k in enumerate(ks):
        k = float(np.clip(k + r.normal(0, 0.008), -1.01, 1.01))
        full = S.line(k, None, 2)[2][-1]
        long = max(0.08, full + uneven(k) + r.normal(0, 0.012) - layers * r.uniform(0, 1) ** 2 * full)
        p, o, t = S.line(k, long, steps, 0.0015 + 0.0045 * r.uniform(0, 1), sway=r.normal(0, 0.006))
        locks.append(Lock(p, o, wide * r.uniform(0.7, 1.25), 0.35, deep=r.uniform(0.76, 1.0), root=0.6, arch=0.10, shape=lambda t: np.interp(t, [0, 0.12, 0.7, 1], [0.55, 1.0, 0.9, 0.35])))
    if fringe:
        grows = H.skin.paint[:, 0]
        for p, n in H.roots(grows * np.array([ease(H.front - 0.062, H.front - 0.05, q[2]) * ease(0.062, 0.055, abs(q[0])) for q in H.skin.pose]), 0.0105, seed):
            path, out = grow(H, p, n, lambda x, t: FRONT * 0.9 * (1 - t) + DOWN * 0.9 + SIDE * p[0] * 2, 0.058 * r.uniform(0.9, 1.1), 5, lambda x, t: 0.007 + 0.003 * np.sin(t * 3.1), hang=0.35, cloth=0, jitter=r.normal(0, 0.03, 3))
            locks.append(Lock(path, out, 0.017 * r.uniform(0.8, 1.2), 0.3, deep=r.uniform(0.85, 1)))
    return assemble(w, H, name, [strips(locks, r), sheet(34, 13, -0.001, 0.72, 0)], [sheet(24, 9, 0.002, 0.84, 0), strips(coarse(pick(locks, r, 0.30), 1.3), r)], [sheet(12, 5, 0.004, 0.86, 0)], falls=True)


def gathered(w, name, seed, tie, rest, volume=0.006, part=None):
    """a woman's hair drawn back to a place on the head; rest(H, tie, r) -> what becomes of it there: (locks, bodies)"""
    H = Head(w, "f")
    r = np.random.default_rng(seed)
    y = float(H.ear[1] + tie[0])
    q = H.tree.ray_cast([0, y, -0.4], [0, 0, 1.0])[0]
    T = np.array([0, y, q[2] - tie[1]])
    grows = H.skin.paint[:, 0]
    locks = []
    for p, n in H.roots(grows, 0.0255, seed):
        way = T - p
        long = float(np.linalg.norm(way)) * (1.0 + 0.32 * ease(0.05, 0.2, np.linalg.norm(way)))
        up = volume * r.uniform(0.6, 1.2) * (1 + 0.6 * ease(H.eye + 0.05, H.top, p[1]))
        side = SIDE * np.sign(p[0] - part) * 0.9 if part is not None and p[2] > H.ear[2] else 0 * SIDE
        path, out = grow(H, p, n, lambda x, t: unit(T - x) + side * (1 - t) ** 2 * 0.8, long, 6, lambda x, t: up * np.interp(t, [0, 0.3, 1], [0.3, 1, 1]), hug=1.2, cloth=0, stiff=0.25)
        locks.append(Lock(path, out, 0.029 * r.uniform(0.8, 1.2), 0.35, end=0.55, deep=r.uniform(0.8, 1.0), root=0.75, shape=lambda t: np.interp(t, [0, 0.25, 1], [0.8, 1, 0.55]), start=0.45))
    # (its edge is single hairs, not a line)
    edge = grows * (grows < 0.72)
    for p, n in H.roots(edge, 0.0072, seed + 2, 60):
        path, out = grow(H, p, n, lambda x, t: unit(T - x), 0.030 * r.uniform(0.7, 1.3), 3, lambda x, t: 0.0006 + 0.004 * t, hug=1.0, cloth=0, stiff=0.2, jitter=r.normal(0, 0.12, 3))
        locks.append(Lock(path, out, 0.0075 * r.uniform(0.7, 1.3), 0.1, mid=0.62, deep=r.uniform(0.8, 0.95), root=0.8, start=0.25))
    # (wisps at the temples and the nape that don't reach)
    for p, n in H.roots(grows * (H.skin.pose[:, 1] < H.eye + 0.04), 0.03, seed + 1):
        path, out = grow(H, p, n, lambda x, t: DOWN + SIDE * p[0] * 3 - FRONT * 0.3, 0.035, 3, lambda x, t: 0.002 + 0.004 * t, cloth=0, jitter=r.normal(0, 0.2, 3))
        locks.append(Lock(path, out, 0.005, 0.0, mid=0.6, deep=0.8))
    more, near, mid, far = rest(H, T, r)
    t = lambda p: volume * (0.7 + 0.5 * ease(H.eye + 0.05, H.top, p[1]))
    return assemble(w, H, name, [strips(locks + more, r), shell(H, grows, t, "back", deep=0.5, most=420), *near], [shell(H, grows, lambda p: t(p) * 1.35, deep=0.8, level=1), *mid], [shell(H, grows, lambda p: t(p) * 1.4, deep=0.85, level=2), *far], falls=True)


def hung(H, start, away, long, steps=12, cloth=0.016, lift=0.018):
    """a line from the back of the head down the back"""
    x, d = start.copy(), unit(away)
    path = [x.copy()]
    for s in range(steps):
        d = unit(d * 0.55 + DOWN * 0.55)
        y = x + d * long / steps
        q, m, sd = H.near(y)
        want = lift + cloth * ease(H.chin, H.chin - 0.05, y[1])
        if sd < want:
            y = y + m * (want - sd)
        path.append(y)
        d, x = unit(y - x), y
    return np.array(path)


def band(T, axis, wide=0.017, high=0.010):
    path = np.array([T - axis * high * 0.5, T, T + axis * high * 0.5])
    return tube(path, [wide * 0.93, wide, wide * 0.93], 10, deep=0.12)


def tail(long=0.30, wide=0.019):
    def rest(H, T, r):
        line = hung(H, T, unit(-FRONT * 1.0 + UP * 0.25), long, 10)
        d = np.gradient(line, axis=0)
        K = len(line)
        along = lambda t, x: np.stack([np.interp(np.minimum(t, K - 1), np.arange(K), x[:, k]) for k in range(3)], 1)
        locks = []
        for i in range(20):
            an, ring = r.uniform(0, 6.283), wide * np.sqrt(r.uniform(0.15, 1))
            s = np.interp(np.linspace(0, 1, K), [0, 0.12, 0.35, 1], [0.6, 0.95, 1.25, 0.55]) * ring
            t = np.linspace(0, r.uniform(0.72, 1.06), 8) * (K - 1)
            c = along(t, line) + DOWN * (np.maximum(t - K + 1, 0) * long / K)[:, None]
            a = np.cross(along(t, d), FRONT + UP * 0.3)
            a /= np.linalg.norm(a, axis=1, keepdims=True)
            b = np.cross(a, along(t, d))
            b /= np.linalg.norm(b, axis=1, keepdims=True)
            an_ = an + np.linspace(0, 0.8, 8)
            o = a * np.cos(an_)[:, None] + b * np.sin(an_)[:, None]
            locks.append(Lock(c + o * np.interp(t, np.arange(K), s)[:, None], o, 0.024 * r.uniform(0.8, 1.2), 0.2, deep=0.45 + 0.55 * ring / wide, root=0.8))
        w_ = np.interp(np.linspace(0, 1, K), [0, 0.12, 0.35, 0.9, 1], [0.6, 0.85, 1.1, 0.5, 0.1]) * wide
        axis = unit(line[1] - line[0])
        return locks, [tube(line[:-1], w_[:-1] * 0.8, 6, 0.35), band(T + axis * 0.006, axis)], [tube(line[::2], w_[::2] * 1.2, 6, 0.85)], [tube(line[::3], w_[::3] * 1.25, 4, 0.85)]
    return rest


def plait(long=0.34, wide=0.0115, turns=5.5):
    def rest(H, T, r):
        line = hung(H, T, unit(-FRONT + DOWN * 1.2), long, 26, lift=0.012)
        K = len(line)
        t = np.linspace(0, 1, K)
        d = np.gradient(line, axis=0)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        a = np.tile(SIDE, (K, 1)) - d * (d @ SIDE)[:, None]
        a /= np.linalg.norm(a, axis=1, keepdims=True)
        b = np.cross(d, a)
        thin = np.interp(t, [0, 0.1, 0.85, 1], [0.75, 1, 0.72, 0.5])
        near, locks = [], []
        for k in range(3):
            f = t * turns * 6.283 + k * 2.0944
            p = line + (a * np.sin(f)[:, None] * wide * 1.15 + b * np.sin(2 * f)[:, None] * wide * 0.55) * thin[:, None]
            v, F, U, S, N = tube(p, wide * thin * 0.86, 6, 1.0, twist=0.004)
            # (dark where one goes under another)
            S[:, 1] = np.clip(0.55 + 0.5 * np.repeat(np.sin(2 * f), 7) * np.sign(b[0] @ -FRONT), 0.25, 1)
            near.append((v, F, U, S, N))
        end = line[-1]
        for i in range(9):
            o = unit(r.normal(0, 1, 3) * [1, 0.2, 1])
            path = end + o * 0.004 + np.outer(np.linspace(0, 1, 5), DOWN * 0.055 * r.uniform(0.7, 1.1)) + np.outer(np.linspace(0, 1, 5) ** 2, o * 0.008)
            locks.append(Lock(path, np.tile(o, (5, 1)), 0.011, 0.15, deep=0.9, root=0.8))
        near.append(band(end + DOWN * 0.002, d[-1], wide * 0.8, 0.008))
        w_ = wide * 1.75 * thin
        return locks, near, [tube(line[::2], w_[::2], 6, 0.8)], [tube(line[::5], w_[::5], 4, 0.8)]
    return rest


def bun(size=0.034):
    def rest(H, T, r):
        c = T - FRONT * size * 0.72
        locks = []
        for i in range(34):
            # round it one way and another
            ax = unit(-FRONT + r.normal(0, 0.55, 3) * [1, 1, 0.3])
            u = unit(np.cross(ax, r.normal(0, 1, 3)))
            v = np.cross(ax, u)
            f, lat = np.linspace(0, r.uniform(1.6, 2.9), 6), r.uniform(-0.75, 0.75)
            o = (u * np.cos(f)[:, None] + v * np.sin(f)[:, None]) * np.sqrt(1 - lat * lat) + ax * lat
            locks.append(Lock(c + o * size * r.uniform(0.92, 1.12) * [1, 0.92, 0.85], o, 0.017 * r.uniform(0.8, 1.2), 0.3, end=0.3, deep=r.uniform(0.7, 1.0), root=0.7))

        def ball(k, na, ne, deep):
            x = np.linspace(0.02, np.pi - 0.02, ne)
            return tube(c - np.outer(np.cos(x), UP) * size * 0.92 * k, size * k * np.sin(x), na, deep)
        return locks, [ball(0.93, 10, 8, 0.4)], [ball(1.05, 8, 6, 0.8)], [ball(1.08, 5, 4, 0.8)]
    return rest


# ---- beards ------------------------------------------------------------------------------------------------------

def beard(w, name, seed, long, lift, gap, wide, share=None, steps=2, body=0.5, fall=0.0, jit=0.10, far=False, layers=5):
    """long(chin, jaw), lift(chin, jaw): how long, and how far off the skin, by how much a place is of the chin and of the jaw"""
    H = Head(w, "m")
    r = np.random.default_rng(seed)
    L, paint = H.L, H.skin.paint
    chin = lambda p: ease(L["front"] - 0.055, L["front"] - 0.02, p[2]) * ease(L["mouth"] - 0.008, L["mouth"] - 0.026, p[1])
    jaw = lambda p: ease(L["mouth"] + 0.012, L["chin"] + 0.012, p[1] - 0.25 * (L["front"] - p[2] - 0.05))
    over = lambda p: ease(L["mouth"] - 0.004, L["mouth"] + 0.004, p[1]) * ease(L["front"] - 0.05, L["front"] - 0.03, p[2]) * ease(0.040, 0.032, abs(p[0]))
    # (a moustache's top edge comes down towards its ends)
    trim = np.array([1 - over(p) * ease(L["mouth"] + 0.0150 - 0.80 * max(0, abs(p[0]) - 0.010), L["mouth"] + 0.0185 - 0.80 * max(0, abs(p[0]) - 0.010), p[1]) for p in H.skin.pose])
    grows = np.maximum(paint[:, 1], paint[:, 2] * trim) * np.where(paint[:, 2] > paint[:, 1], trim, 1)
    # (a full one hangs from the chin and the front of the jaw, not from under the ears)
    fore = lambda p: ease(L["front"] - 0.105, L["front"] - 0.06, p[2])
    if share is not None:
        grows = grows * trim * np.array([share(H, p, over(p)) if g > 0 else 0 for g, p in zip(grows, H.skin.pose)])
    high = lambda p: lift(chin(p), jaw(p)) * (1 - over(p)) + over(p) * min(0.0078, lift(0, 0.6) * 1.5)

    def flow(x, t, p):
        o, c = over(p), chin(p)
        s = np.sign(p[0]) * ease(0.001, 0.006, abs(p[0]))
        return o * (SIDE * s * 0.95 + DOWN * 0.75) + (1 - o) * (DOWN + FRONT * (0.30 + 0.25 * c) - SIDE * p[0] * 5 * c)
    locks = []
    longer = np.array([ease(0.017, 0.022, long(chin(p), jaw(p))) * (1 - over(p)) * fore(p) if g > 0 else 0 for g, p in zip(grows, H.skin.pose)])
    for p, n in H.roots(grows * longer, gap, seed) if longer.max() > 0.3 else []:
        o = over(p)
        L_ = (long(chin(p), jaw(p)) * (1 - o) + 0.0115 * o) * r.uniform(0.75, 1.2)
        up = high(p) * r.uniform(0.75, 1.25)
        k = steps + (L_ > 0.022) + (L_ > 0.034)
        path, out = grow(H, p, n, lambda x, t: flow(x, t, p), L_, k, lambda x, t: 0.0012 + up * np.interp(t, [0, 0.4, 1], [0.5, 1.05, 0.95]), hug=None if fall and o < 0.5 else 1.35, hang=fall, cloth=0, stiff=0.3, jitter=r.normal(0, jit, 3))
        locks.append(Lock(path, out, wide * (1 - 0.35 * o) * r.uniform(0.8, 1.25), 0.40, deep=r.uniform(0.78, 1.0), root=0.6, arch=0.05))

    # (a full one is a body of its own below the chin, not the chin's shape again)
    def body_of(k, level, deep, by):
        v, F, U, S, n = shell(H, grows, lambda p: high(p) * body * k * (1 if k == 1 else 1.4), "down", deep=deep, level=level, most=170 if level == 1 else None, edge=0.42, lip=over)
        if fall:
            v = v + np.array([(DOWN * long(chin(p), jaw(p)) * 0.55 + FRONT * 0.006 * chin(p)) * (1 - over(p)) * jaw(p) ** 2 * fore(p) * by for p in v])
        return v, F, U, S, n
    below = (lambda v, k: np.array([(DOWN * long(chin(p), jaw(p)) * 0.5 + FRONT * 0.006 * chin(p)) * (1 - over(p)) * jaw(p) ** 2 * fore(p) * k for p in v])) if fall else None
    return assemble(w, H, name, [strips(locks, r), *fur(H, grows, lambda p: high(p) * 1.15, "down", layers, out=below, most=260, edge=0.42, lip=over, full=1.0, few=0.18)], [body_of(1.3, 1, 0.78, 1), strips(coarse(pick(locks, r, 0.16), 2.0), r)], [body_of(1.3, 2, 0.8, 1)] if far else [])


def recipes(w):
    """every style, by name"""
    ring = lambda H, p: ease(H.eye + 0.062, H.eye + 0.040, p[1])  # round the back and sides, below where a hat or a bald top begins
    chin_only = lambda H, p, o: max(o, ease(0.036, 0.028, abs(p[0])) * ease(H.front - 0.06, H.front - 0.04, p[2]))
    return {
        "hair_crop": lambda: cropped(w, "hair_crop"),
        "hair_tight": lambda: cropped(w, "hair_tight", high=0.0085, long=0.019, sides=0.8, lean=0.15),
        "hair_sides": lambda: cropped(w, "hair_sides", high=0.0062, long=0.017, share=ring, sides=1.0),
        "hair_bald": lambda: cropped(w, "hair_bald", high=0.0075, long=0.020, share=lambda H, p: ring(H, p) * fade(H, p, 0.5), sides=1.0),
        "hair_fade": lambda: cropped(w, "hair_fade", high=0.0105, long=0.026, share=lambda H, p: fade(H, p, 0.08), sides=0.30),
        "hair_b": lambda: parted(w, "hair_b"),
        "hair_quiff": lambda: swept(w, "hair_quiff"),
        "hair_fringe": lambda: forward(w, "hair_fringe"),
        "hair_curls": lambda: curly(w, "hair_curls"),
        "hair_slick": lambda: swept(w, "hair_slick", up=0.004, back=0.004, over=0.0045, seed=9, wisps=0, rough=0.05, sleek=0.22),
        "hair_mop": lambda: curly(w, "hair_mop", high=0.024, sides=0.62, size=0.030, rough=0.17, seed=6, most=440, close=1.0),
        "hair_afro": lambda: ball(w, "hair_afro", 0.040, seed=7, most=440),
        "hair_pixie": lambda: sculpted(w, "hair_pixie", lambda H, p: 0.009 + 0.008 * above(H, p), lambda H, p: (above(H, p, 0.050, 0.070) * ease(H.front - 0.075, H.front - 0.04, p[2]) * (SIDE * -0.016 + FRONT * 0.008 - UP * 0.016) + ease(H.eye + 0.03, H.eye, p[1]) * -UP * 0.010), way=0.03, sex="f", seed=12, rough=0.12, size=0.026, fringe=lambda H, p: above(H, p, 0.050, 0.066) * ease(H.front - 0.06, H.front - 0.035, p[2]), close=1.0, wisps=0, wisp=lambda H, p: ease(H.front - 0.07, H.front - 0.045, p[2])),
        "hair_cloud": lambda: ball(w, "hair_cloud", 0.054, sex="f", seed=13),
        "hair_long": lambda: loose(w, "hair_long", 21, 0.0, 1.27, volume=0.011),
        "hair_wave": lambda: loose(w, "hair_wave", 22, 0.030, 1.36, wave=0.0085, every=0.115, volume=0.016, steps=13, layers=0.25),
        "hair_bob": lambda: loose(w, "hair_bob", 23, -0.02, 1.545, curl=0.020, volume=0.015, fringe=True, steps=8),
        "hair_pony": lambda: gathered(w, "hair_pony", 24, (0.052, 0.012), tail()),
        "hair_braid": lambda: gathered(w, "hair_braid", 25, (-0.028, 0.010), plait(), part=0.0),
        "hair_bun": lambda: gathered(w, "hair_bun", 26, (0.030, 0.010), bun()),
        "beard_full": lambda: beard(w, "beard_full", 31, lambda c, j: 0.014 + 0.012 * j + 0.018 * c, lambda c, j: 0.0050 + 0.0055 * j + 0.004 * c, 0.0135, 0.0210, steps=3, fall=0.25, far=True),
        "beard_short": lambda: beard(w, "beard_short", 32, lambda c, j: 0.0115 + 0.002 * j + 0.003 * c, lambda c, j: 0.0026 + 0.0014 * j + 0.0014 * c, 0.0082, 0.0125),
        "beard_goatee": lambda: beard(w, "beard_goatee", 33, lambda c, j: 0.010 + 0.007 * c, lambda c, j: 0.003 + 0.003 * c, 0.0072, 0.0115, share=chin_only),
        "beard_strap": lambda: beard(w, "beard_strap", 35, lambda c, j: 0.010, lambda c, j: 0.0030 + 0.001 * c, 0.0082, 0.0125, share=lambda H, p, o: (1 - o) * ease(H.L["mouth"] + 0.004 + (H.front - p[2]) * 0.30, H.L["mouth"] - 0.004 + (H.front - p[2]) * 0.30, p[1])),
        "beard_tache": lambda: beard(w, "beard_tache", 34, lambda c, j: 0.0115, lambda c, j: 0.0052, 0.0052, 0.0088, share=lambda H, p, o: o),
    }
