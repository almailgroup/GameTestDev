"""Cloth cut flat and sewn, hung on a body until it is still.

What Blender's cloth can't be told is that the cloth was cut from a flat bolt: here every triangle has its
own flat shape (its place on the tailor's pattern), so the finished drape can be laid out again without a
stretched texel, and the folds are the ones that cut makes. Threads that hardly stretch (each edge pulled
to its length on the pattern, a colour of edges at a time), the stiffness of poplin (quadratic bending,
Bergou et al. 2006), the body as a field of distances, and cloth kept off cloth.
"""
import numpy as np
import scipy.sparse as sp
from scipy import ndimage
from scipy.spatial import cKDTree


class Field:
    """how far each point of space is from a body's skin (inside: less than nothing), and which way is out"""

    def __init__(self, p, faces, lo, hi, step=0.006):
        t = []
        for q in faces:
            for i in range(1, len(q) - 1):
                t.append((q[0], q[i], q[i + 1]))
        t = np.array(t)
        a, b, c = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]
        n = np.cross(b - a, c - a)
        big = np.sqrt(np.linalg.norm(n, axis=1))
        n /= np.maximum(1e-12, np.linalg.norm(n, axis=1, keepdims=True))
        S, N = [], []
        k = np.clip(np.ceil(big / 0.004).astype(int), 1, 14)
        for m in np.unique(k):
            on = k == m
            for i in range(m):
                for j in range(m - i):
                    u, v = (i + 1 / 3) / m, (j + 1 / 3) / m
                    S.append(a[on] * (1 - u - v) + b[on] * u + c[on] * v)
                    N.append(n[on])
        S, N = np.concatenate(S), np.concatenate(N)
        tree = cKDTree(S)
        self.lo, self.step = np.array(lo, float), step
        shape = np.ceil((np.array(hi) - self.lo) / step).astype(int) + 1
        g = np.stack(np.meshgrid(*[np.arange(s) for s in shape], indexing="ij"), -1).reshape(-1, 3) * step + self.lo
        out = np.empty(len(g), np.float32)
        for i in range(0, len(g), 400000):
            d, j = tree.query(g[i: i + 400000], k=3, workers=2)
            side = np.einsum("nkc,nkc->n", g[i: i + 400000][:, None] - S[j], N[j])
            out[i: i + 400000] = d[:, 0] * np.where(side < 0, -1, 1)
        self.d = ndimage.gaussian_filter(out.reshape(shape), 0.6)
        self.g = np.stack(np.gradient(self.d, step), -1).astype(np.float32)

    def at(self, x):
        """distance and outward direction at each point"""
        q = (x - self.lo) / self.step
        s = np.array(self.d.shape)
        q = np.clip(q, 0, s - 1.001)
        i = q.astype(np.int64)
        f = q - i
        dx, dy = s[1] * s[2], s[2]
        base = i[:, 0] * dx + i[:, 1] * dy + i[:, 2]
        D, G = self.d.ravel(), self.g.reshape(-1, 3)
        d, g = np.zeros(len(x)), np.zeros((len(x), 3))
        for a in (0, 1):
            wa = f[:, 0] if a else 1 - f[:, 0]
            for b in (0, 1):
                wb = wa * (f[:, 1] if b else 1 - f[:, 1])
                for c in (0, 1):
                    w = wb * (f[:, 2] if c else 1 - f[:, 2])
                    k = base + a * dx + b * dy + c
                    d += w * D[k]
                    g += w[:, None] * G[k]
        return d, g / np.maximum(1e-6, np.linalg.norm(g, axis=1, keepdims=True))


def colours(groups, n):
    """constraints that share no point, together: greedily"""
    used = [0] * n
    out = np.empty(len(groups), int)
    for i, g in enumerate(groups.tolist()):
        m = 0
        for p in g:
            m |= used[p]
        c = 0
        while m >> c & 1:
            c += 1
        out[i] = c
        for p in g:
            used[p] |= 1 << c
    return out


class Cloth:
    """x: points (n, 3); tris (t, 3); flat (t, 3, 2): each triangle's corners on the pattern, metres, the
    cloth's length down the second axis; stiff (t,): how many times poplin's stiffness (doubled cloth)"""

    def __init__(self, x, tris, flat, stiff=None, bend=1.1e-5, weight=0.125, bias=2.0):
        self.x = np.array(x, float)
        self.old = self.x.copy()
        self.tris = tris
        n = self.n = len(x)
        t = len(tris)
        stiff = np.ones(t) if stiff is None else stiff
        # edges, each with the triangles on it
        half = {}
        for k in range(3):
            for f, (a, b) in enumerate(tris[:, [k, (k + 1) % 3]].tolist()):
                half.setdefault((min(a, b), max(a, b)), []).append((f, k, a < b))
        E = np.array(list(half.keys()))
        L, bi = np.zeros(len(E)), np.zeros(len(E))
        Q = []
        rows, cols, vals = [], [], []

        def cot(u, v):
            return (u * v).sum(-1) / np.maximum(1e-9, np.abs(u[..., 0] * v[..., 1] - u[..., 1] * v[..., 0]))

        area = 0.5 * np.abs(np.cross(np.c_[flat[:, 1] - flat[:, 0], np.zeros(t)], np.c_[flat[:, 2] - flat[:, 0], np.zeros(t)])[:, 2])
        pair = []
        for i, (key, fs) in enumerate(half.items()):
            l = 0
            for f, k, up in fs:
                d = flat[f, (k + 1) % 3] - flat[f, k]
                r = float(np.hypot(*d))
                l += r
                bi[i] += (2 * d[0] * d[1] / r ** 2) ** 2 / len(fs)  # 1 on the bias, 0 along a thread
            L[i] = l / len(fs)
            if len(fs) == 2:
                pair.append((i, fs[0][0], fs[0][1], fs[0][2], fs[1][0], fs[1][1], fs[1][2]))
        P = np.array([[int(z) for z in p] for p in pair])
        # quadratic bending: the edge's two ends and the point across from it on either side
        i, f0, k0, u0, f1, k1, u1 = P.T
        a, b = E[i, 0], E[i, 1]
        c, d = tris[f0, (k0 + 2) % 3], tris[f1, (k1 + 2) % 3]

        def corner(f, k, up):
            p, q, r = flat[f, k], flat[f, (k + 1) % 3], flat[f, (k + 2) % 3]
            up = up[:, None].astype(bool)
            s, e = np.where(up, p, q), np.where(up, q, p)  # (the lower-numbered end first)
            return cot(e - s, r - s), cot(s - e, r - e)

        c01, c03 = corner(f0, k0, u0)
        c02, c04 = corner(f1, k1, u1)
        K = np.stack([c03 + c04, c01 + c02, -c01 - c03, -c02 - c04], 1)
        w = 3 / (area[f0] + area[f1]) * np.sqrt(stiff[f0] * stiff[f1])
        S = np.stack([a, b, c, d], 1)
        for p in range(4):
            for q in range(4):
                rows.append(S[:, p])
                cols.append(S[:, q])
                vals.append(w * K[:, p] * K[:, q])
        Q = sp.csr_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=(n, n))
        m = np.bincount(tris.ravel(), np.repeat(area / 3, 3), n)
        self.B = sp.diags(-bend / weight / np.maximum(m, 1e-9)) @ Q
        # (the stiffest way it can bend: a step has to be shorter than that shakes)
        u = np.random.default_rng(1).standard_normal(n)
        for _ in range(80):
            u = self.B @ u
            self.top = float(np.linalg.norm(u))
            u /= self.top
        self.E, self.L = E, L
        self.soft = bi * bias  # (cloth gives on the bias)
        self.fixed = np.zeros(n, bool)
        col = colours(E, n)
        self.sets = [np.nonzero(col == c)[0] for c in range(col.max() + 1)]
        A = sp.csr_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), shape=(n, n))
        A = A + A.T
        near = ((A + A @ A) > 0).tocoo()
        on = near.row < near.col
        self.near = np.sort(near.row[on].astype(np.int64) * n + near.col[on])
        self.rigid = []  # (points, their shape, how strongly it is kept): stiff cuffs
        self.led = []    # (points, x and z they are drawn to, how strongly)

    def stretch(self):
        d = np.linalg.norm(self.x[self.E[:, 1]] - self.x[self.E[:, 0]], axis=1) / self.L
        return np.percentile(d, [1, 10, 50, 90, 99, 99.9])

    def run(self, steps, body, pull=1e-6, gap=0.004, grip=0.5, keep=0.985, apart=0.0, every=8, log=None, passes=1, puff=0.0, ease=0):
        """`pull`: how far a free point falls in one step, m (the smaller, the less the cloth stretches);
        `puff`: how far air inside blows it out in one, to begin with (it opens what is tangled);
        `ease`: in how many steps cloth that starts too small grows to its size"""
        g = pull / 9.81
        assert self.top * g < 3.3, ("too stiff for this step", self.top * g)
        E, L, x = self.E, self.L, self.x
        w = np.where(self.fixed, 0.0, 1.0)
        sets = [(E[s, 0], E[s, 1], L[s], w[E[s, 0]], w[E[s, 1]], self.soft[s]) for s in self.sets]
        hold = x[self.fixed].copy()
        small = np.minimum(np.linalg.norm(x[E[:, 1]] - x[E[:, 0]], axis=1), L) if ease else L
        pairs = None
        for k in range(steps):
            was = x.copy()
            move = (x - self.old) * keep
            big = np.linalg.norm(move, axis=1, keepdims=True)
            move *= np.minimum(1, 0.003 / np.maximum(big, 1e-9))
            x += move + g * (self.B @ x)
            x[:, 1] -= pull
            if puff and k < 0.8 * steps:
                if k % 4 == 0:
                    a, b, c = (x[self.tris[:, i]] for i in range(3))
                    out = np.cross(b - a, c - a)
                    out = np.stack([np.bincount(self.tris.ravel(), np.repeat(out[:, i], 3), self.n) for i in range(3)], 1)
                    out /= np.maximum(1e-12, np.linalg.norm(out, axis=1, keepdims=True))
                x += puff * (1 - k / (0.8 * steps)) * out
            x[self.fixed] = hold
            if k < ease:
                l_ = small + (L - small) * (k / ease)
                sets = [(i, j, l_[s_], wi, wj, s) for (i, j, _, wi, wj, s), s_ in zip(sets, self.sets)]
            elif k == ease and ease:
                sets = [(i, j, L[s_], wi, wj, s) for (i, j, _, wi, wj, s), s_ in zip(sets, self.sets)]
            for _ in range(passes):
                for i, j, l, wi, wj, s in sets:
                    d = x[j] - x[i]
                    r = np.sqrt(np.einsum("nc,nc->n", d, d))
                    q = ((r - l) / np.maximum(r, 1e-9) / (wi + wj + s + 1e-9))[:, None] * d
                    x[i] += wi[:, None] * q
                    x[j] -= wj[:, None] * q
            if apart:
                if k % every == 0:
                    t = cKDTree(x)
                    p = t.query_pairs(apart * 1.6, output_type="ndarray").astype(np.int64)
                    code = p[:, 0] * self.n + p[:, 1]
                    at = np.searchsorted(self.near, code)
                    pairs = p[self.near[np.minimum(at, len(self.near) - 1)] != code]
                if len(pairs):
                    i, j = pairs.T
                    d = x[j] - x[i]
                    r = np.sqrt(np.einsum("nc,nc->n", d, d))
                    on = r < apart
                    i, j, d, r = i[on], j[on], d[on], np.maximum(r[on], 1e-6)
                    q = (0.35 * (apart - r) / r)[:, None] * d
                    for c in range(3):
                        x[:, c] += w * (np.bincount(j, q[:, c], self.n) - np.bincount(i, q[:, c], self.n)) / np.maximum(1, 0.5 * (np.bincount(i, minlength=self.n) + np.bincount(j, minlength=self.n)))
            for ids, shape, much in self.rigid:
                c = x[ids].mean(0)
                u, _, v = np.linalg.svd((x[ids] - c).T @ shape)
                r_ = u @ np.diag([1, 1, np.sign(np.linalg.det(u @ v))]) @ v
                x[ids] += much * (shape @ r_.T + c - x[ids])
            for ids, to, much in self.led:
                x[ids[:, None], [0, 2]] += much * (to - x[ids[:, None], [0, 2]])
            d, n_ = body.at(x)
            on = np.nonzero((d < gap) & ~self.fixed)[0]
            x[on] += n_[on] * (gap - d[on])[:, None]
            # what lies on the body is held by it a little
            s = x[on] - was[on]
            s -= (s * n_[on]).sum(1, keepdims=True) * n_[on]
            x[on] -= grip * s
            x[self.fixed] = hold
            self.old = was
            if log and (k + 1) % 250 == 0:
                log(k + 1, float(np.abs(x - was).max()), np.round(self.stretch(), 3))
        self.x = x
        return x
