"""The dishdasha, made the way a tailor makes one: cut flat, sewn, hung on the man, pressed into pictures.

Kuwait's cut: a stiff stand collar whose rounded ends meet at the throat over one button; a covered placket
to below the chest, ending in a point; a pocket on the wearer's left breast; a yoke over the shoulders;
sleeves set in, with deep straight cuffs; pocket openings in the side seams; a hem four and a half
centimetres deep, at the ankle. White poplin, crisp.

Every piece is drawn flat, in metres, as it is seen from outside (across the cloth, up its length). Those
drawings are at once the cloth's own size, which the drape keeps to (drape.py), and its place in the robe's
own picture: so one texel is the same bit of cloth everywhere, the grain runs down the body and down the
sleeve, nothing is mirrored, and the picture is cut only where a tailor sews.
"""
import copy
import os
import pickle
import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg as sla
from scipy import ndimage
from scipy.interpolate import PchipInterpolator
from scipy.spatial import ConvexHull, Delaunay, cKDTree

import bake
import cloth
import drape
import parts
import robes
from figure import SHAPES
from parts import FLAG_SKIRT, TOP, Part

MM = 0.0008                 # a texel, metres
SHEET = (2624, 1920)        # the robe's own picture, texels (the phones' is half that)
HEM = 0.085                 # how high the hem hangs
LIP = 0.030                 # cloth turned in at the hem and the cuffs
HIPS = 1.04                 # below here the near mesh is an even net
NEAR_H = 0.0206              # and above, triangles about this size
ROWS, COLS = 22, 16         # its rows, and its columns across the front (as many across the back)
HEM_ROUND, CHEST_ROUND = 1.56, 1.10
UNDER = 1.258               # how high the underarm point is
TIP = np.array([0.208, 1.440, 0.006])  # where shoulder seam and sleeve meet
CUFF, CUFF_ROUND = 0.070, 0.236
COLLAR = 0.038
SHOULDER_AT = np.radians(103)          # where the shoulder seam meets the collar, round the neck from the throat
STITCH = 0.0040
FINE = 0.0095               # how fine the cloth is hung and its folds are taken from


# ---------------------------------------------------------------- curves

def lengths(p):
    return np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])


def along(p, t):
    """points at shares t (0..1) of a line's length"""
    s = lengths(p)
    return np.stack([np.interp(np.asarray(t) * s[-1], s, p[:, k]) for k in range(p.shape[1])], 1)


def bezier(a, b, c, d, n=80):
    t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d


def inside(poly, p):
    x, y = p[:, 0], p[:, 1]
    a, b = poly, np.roll(poly, -1, 0)
    out = np.zeros(len(p), bool)
    for (x0, y0), (x1, y1) in zip(a, b):
        if y0 != y1:
            out ^= ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0)
    return out


def fill(edge, h, seed=0):
    """a drawing's inside meshed with triangles of about size h; its edge points come first"""
    lo, hi = edge.min(0), edge.max(0)
    r = h * np.sqrt(3) / 2
    ys = np.arange(lo[1] + 0.5 * r, hi[1], r)
    P = np.concatenate([np.stack([np.arange(lo[0] + (0.25 + 0.5 * (i % 2)) * h, hi[0], h), np.full(len(np.arange(lo[0] + (0.25 + 0.5 * (i % 2)) * h, hi[0], h)), y)], 1) for i, y in enumerate(ys)])
    dense = np.concatenate([np.linspace(a, b, 6)[:-1] for a, b in zip(edge, np.roll(edge, -1, 0))])
    P = P[inside(edge, P) & (cKDTree(dense).query(P)[0] > 0.55 * h)]
    n = len(edge)
    for k in range(4):
        A = np.concatenate([edge, P])
        T = Delaunay(A).simplices
        T = T[inside(edge, A[T].mean(1))]
        if k == 3:
            break
        # evened out
        s, c = np.zeros_like(A), np.zeros(len(A))
        for i in range(3):
            for j in range(3):
                np.add.at(s, T[:, i], A[T[:, j]])
                np.add.at(c, T[:, i], 1)
        P = (s / np.maximum(1, c)[:, None])[n:]
    a, b, c = (A[T[:, i]] for i in range(3))
    turn = (b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]
    T = np.where((turn < 0)[:, None], T[:, [0, 2, 1]], T)
    T = T[np.abs(turn) > 1e-9]
    have = {(min(x, y), max(x, y)) for t in T.tolist() for x, y in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))}
    lost = [i for i in range(n) if (min(i, (i + 1) % n), max(i, (i + 1) % n)) not in have]
    assert not lost, (len(lost), "edges of the drawing are missing", edge[lost[:3]])
    return A, T


# ---------------------------------------------------------------- the pattern

class Pattern:
    """the pieces, drawn flat, for this man; and where each point of them starts from, round him"""

    def __init__(self, fig, skin):
        self.fig, self.skin = fig, skin
        self.neck_ring()
        # how much cloth it takes from the shoulder over the chest (or the shoulder blades) to a level below
        self.level = 1.15
        nx = np.interp(SHOULDER_AT, self.ring_a, self.ring[:, 0])
        up = {}
        for side in (1, -1):
            up[side] = [self.fall(nx, np.interp(SHOULDER_AT, self.ring_a, self.ring[:, 1]), side), self.fall(TIP[0] - 0.02, TIP[1], side) - 0.004]
        self.width = lambda y: (HEM_ROUND + (CHEST_ROUND - HEM_ROUND) * (np.asarray(y) - HEM) / (UNDER - HEM)) / 4
        s = lengths(self.ring)
        at = np.interp([-SHOULDER_AT, SHOULDER_AT], self.ring_a, s)
        neck_f, neck_b = at[1] - at[0], s[-1] - (at[1] - at[0])
        self.neck_at = at
        self.edges, self.made = {}, {}
        lean = {}
        for side, name, neck, drop in ((1, "front", neck_f, None), (-1, "back", neck_b, 0.020)):
            yn, ys = self.level + up[side][0], self.level + up[side][1]
            U = np.array([float(self.width(UNDER)), UNDER])
            # the neck: a quarter of an oval either side of the middle, as long as the collar's foot is there
            def curve(w, d):
                t = np.linspace(0, np.pi / 2, 60)
                return np.stack([w * np.cos(t), yn - d * np.sin(t) ** (1.0 if side > 0 else 1.3)], 1)
            lo, hi = 0.02, 0.2
            for _ in range(50):
                m = (lo + hi) / 2
                l = 2 * lengths(curve(nx * 0.98, m) if side > 0 else curve(m, drop))[-1]
                lo, hi = (m, hi) if l < neck else (lo, m)
            half = curve(nx * 0.98, m) if side > 0 else curve(m, drop)
            N = half[0]
            if side > 0:
                S = np.array([TIP[0] + 0.004, ys])
                self.shoulder = np.linalg.norm(S - N)
            else:
                S = np.array([N[0] + np.sqrt(max(1e-6, self.shoulder ** 2 - (ys - N[1]) ** 2)), ys])
            depth = S[1] - U[1]
            arm = bezier(U, U + [-0.036 if side > 0 else -0.028, 0.004], S + [-0.030 if side > 0 else -0.018, -0.60 * depth], S)
            lean[side] = lengths(arm)[-1]
            w = float(self.width(HEM))
            flip = [-1, 1]
            R = [("hem", np.array([[-w, HEM], [w, HEM]])), ("side", np.array([[w, HEM], U])), ("arm", arm), ("shoulder", np.array([S, N])),
                 ("neck", np.concatenate([half, half[::-1][1:] * flip])), ("shoulder-", np.array([N * flip, S * flip])), ("arm-", arm[::-1] * flip), ("side-", np.array([U * flip, [-w, HEM]]))]
            self.edges[name] = R
        # the sleeve: a bell, its edge as long as the armhole it is sewn into
        J, E, H = (fig.at(f"{n}_l") for n in ("upperarm", "lowerarm", "hand"))
        a = (E - J) / np.linalg.norm(E - J)
        self.arm = np.array([J - a * 0.045, E, H, H + (H - E) / np.linalg.norm(H - E) * 0.1])
        reach = lengths(self.arm)[2]
        b, c = 0.206, 0.140
        self.sleeve = L = reach - CUFF - 0.057  # (its cuff ends at the wrist: a centimetre further the thumb begins)
        round_ = lean[1] + lean[-1]

        def cap(h):
            t = np.linspace(-1, 1, 160)
            bell = 0.5 + 0.5 * np.cos(np.pi * np.abs(t) ** 1.12)
            return np.stack([-t * b, -h * (1 - bell)], 1)  # from its right-hand end over the top to the left
        lo, hi = 0.02, 0.25
        for _ in range(50):
            m = (lo + hi) / 2
            lo, hi = (m, hi) if lengths(cap(m))[-1] < round_ else (lo, m)
        self.cap = m
        for S_ in "lr":
            back_first = S_ == "l"  # (seen from outside, the left sleeve's right-hand edge is at the back)
            share = (lean[-1] if back_first else lean[1]) / round_
            whole = cap(m)
            first, then = along(whole, np.linspace(0, share, 90)), along(whole, np.linspace(share, 1, 90))
            self.edges["sleeve_" + S_] = [("wrist", np.array([[-c, -L], [c, -L]])), ("under", np.array([[c, -L], [b, -m]])), ("cap1", first), ("cap2", then), ("under-", np.array([[-b, -m], [-c, -L]]))]
            q = CUFF_ROUND / 2
            self.edges["cuff_" + S_] = [("end", np.array([[-q, -CUFF], [q, -CUFF]])), ("shut", np.array([[q, -CUFF], [q, 0]])), ("wrist", np.array([[q, 0], [-q, 0]])), ("shut-", np.array([[-q, 0], [-q, -CUFF]]))]
        self.lean = lean
        self.frames()

    # which edges are sewn to which: (piece, edge, backwards?) twice
    SEAMS = [
        (("front", "side", 0), ("back", "side-", 1)), (("front", "side-", 0), ("back", "side", 1)),
        (("front", "shoulder", 0), ("back", "shoulder-", 1)), (("front", "shoulder-", 0), ("back", "shoulder", 1)),
        (("front", "arm", 0), ("sleeve_l", "cap2", 1)), (("back", "arm-", 0), ("sleeve_l", "cap1", 1)),
        (("front", "arm-", 0), ("sleeve_r", "cap1", 1)), (("back", "arm", 0), ("sleeve_r", "cap2", 1)),
        (("sleeve_l", "under", 0), ("sleeve_l", "under-", 1)), (("sleeve_r", "under", 0), ("sleeve_r", "under-", 1)),
        (("sleeve_l", "wrist", 0), ("cuff_l", "wrist", 1)), (("sleeve_r", "wrist", 0), ("cuff_r", "wrist", 1)),
        (("cuff_l", "shut", 0), ("cuff_l", "shut-", 1)), (("cuff_r", "shut", 0), ("cuff_r", "shut-", 1)),
    ]
    PIECES = ("front", "back", "sleeve_l", "sleeve_r", "cuff_l", "cuff_r")

    def neck_ring(self):
        """where the collar is sewn on, round the neck; 0 at the throat, + towards the wearer's left"""
        a = self.ring_a = np.linspace(-np.pi, np.pi, 361)
        foot = np.array([robes.collar_foot(np.array([np.sin(x) * 0.06, 1.48, robes.NECK_Z(1.48) + np.cos(x) * 0.06])) for x in a])
        self.foot, self.tall = foot, COLLAR * (0.93 - 0.07 * np.cos(a))
        self.ring = self.round_neck(foot, 0.0085)

    def round_neck(self, y, gap):
        """points round the neck at heights y (one per angle of ring_a), so far off the skin"""
        a = self.ring_a
        r = np.zeros(len(a))
        z0 = robes.NECK_Z(np.minimum(y, self.foot + self.tall * 0.9))
        for i in range(0, len(a) - 1, 3):
            yy = min(y[i], self.foot[i] + self.tall[i] * 0.9)
            c, d = np.array([0, yy, robes.NECK_Z(yy)]), np.array([np.sin(a[i]), 0, np.cos(a[i])])
            h = self.skin.ray_cast((c + d * 0.3).tolist(), (-d).tolist(), 0.3)
            r[i] = min(0.3 - h[3], 0.074) if h[3] is not None else 0.05
        k = np.arange(0, len(a) - 1, 3)
        r = np.interp(np.arange(len(a) - 1), k, r[k], period=len(a) - 1)
        r = ndimage.gaussian_filter1d(r, 11, mode="wrap")
        r = np.append(r, r[0]) + gap
        return np.stack([np.sin(a) * r, y, z0 + np.cos(a) * r], 1)

    def fall(self, x, top, side):
        """the length of cloth from the shoulder at (x, top) down to self.level, taut over what sticks out"""
        ys = np.linspace(top - 0.004, self.level, 60)
        z = []
        for y in ys:
            h = self.skin.ray_cast((x, y, 0.6 * side), (0, 0, -side), 0.7)
            z.append(h[0][2] * side + 0.007 if h[0] is not None else -1)
        z = np.array(z)
        z[0] = max(z[0], 0.0)
        best = [0]
        while best[-1] < len(ys) - 1:
            i = best[-1]
            # the farthest-out next point it can go straight to; once past the peak, straight down
            s = [(z[j] - z[i]) / (ys[i] - ys[j]) for j in range(i + 1, len(ys))]
            j = i + 1 + int(np.argmax(s))
            if s[j - i - 1] <= 0:
                break
            best.append(j)
        p = np.stack([ys[best], z[best]], 1)
        return float(lengths(p)[-1] + p[-1, 0] - self.level) + 0.006

    def frames(self):
        """the arm's own axes down its length: along, and out"""
        A = self.arm
        d = np.diff(A, axis=0)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        o = np.array([0.80, 0.55, 0.12])
        O = []
        for t in d:
            o = o - (o @ t) * t
            o /= np.linalg.norm(o)
            O.append(o)
        self.arm_d, self.arm_o = d, np.array(O)

    def oval(self, y, share):
        """round the body at a height: share -1..1 of the way from the front's middle to its side seams"""
        g = 4 * self.width(y)
        k = 0.84
        h = ((1 - k) / (1 + k)) ** 2
        rx = g / (np.pi * (1 + k) * (1 + 3 * h / (10 + np.sqrt(4 - 3 * h))))
        t = np.linspace(-np.pi, np.pi, 721)
        s = lengths(np.stack([np.sin(t), k * np.cos(t)], 1))
        s = (s / s[-1] - 0.5) * 4  # (-2..2: 0 the front, +-1 the sides)
        a = np.interp(share, s, t)
        return rx * np.sin(a), 0.026 + k * rx * np.cos(a)

    def place(self, name, q):
        """where flat points start from"""
        if name in ("front", "back"):
            side = 1 if name == "front" else -1
            R = dict(self.edges[name])
            top = np.concatenate([R["shoulder"], R["neck"], R["shoulder-"]])[::-1]
            t2 = np.interp(q[:, 0], top[:, 0], top[:, 1])
            S, N = R["shoulder"]
            ring = self.ring
            i = np.interp(SHOULDER_AT, self.ring_a, ring[:, 1])
            t3 = np.where(np.abs(q[:, 0]) > N[0], np.interp(np.abs(q[:, 0]), [N[0], S[0]], [i, TIP[1]]), i + (t2 - N[1]) * 0.8)
            y = q[:, 1].copy()
            hi = y > self.level
            y[hi] = self.level + (y[hi] - self.level) * ((t3 - self.level) / (t2 - self.level))[hi]
            sh = q[:, 0] / self.width(np.minimum(q[:, 1], UNDER)) * side
            ox, oz = self.oval(np.minimum(y, UNDER), sh if side > 0 else np.where(sh >= 0, 2 - sh, -2 - sh))
            u = robes.smoothstep(UNDER - 0.02, UNDER + 0.12, y)
            x = ox * (1 - u) + q[:, 0] * side * 0.97 * u
            z = oz.copy()
            for k in np.nonzero(u > 0)[0]:
                h = self.skin.ray_cast((float(x[k]), float(y[k]), 0.6 * side), (0, 0, -side), 0.7)
                zz = h[0][2] + 0.013 * side if h[0] is not None else 0.006
                z[k] = oz[k] * (1 - u[k]) + zz * u[k]
            return np.stack([x, y, z], 1)
        S = name[-1]
        sleeve = name.startswith("sleeve")
        d = -q[:, 1] + (0 if sleeve else self.sleeve)
        R = dict(self.edges["sleeve_" + S])
        b, c = R["under"][1][0], R["under"][0][0]
        half = np.interp(d, [self.cap, self.sleeve], [b, c]) if sleeve else np.full(len(q), CUFF_ROUND / 2)
        s = lengths(self.arm)
        P = np.stack([np.interp(d, s, self.arm[:, k]) for k in range(3)], 1)
        k = np.clip(np.searchsorted(s, d) - 1, 0, 2)
        bend = np.clip((d - s[1]) / 0.05 * 0.5 + 0.5, 0, 1)[:, None]
        a_ = self.arm_d[0] * (1 - bend) + self.arm_d[1] * bend
        o = self.arm_o[0] * (1 - bend) + self.arm_o[1] * bend
        a_ /= np.linalg.norm(a_, axis=1, keepdims=True)
        o -= (o * a_).sum(1, keepdims=True) * a_
        o /= np.linalg.norm(o, axis=1, keepdims=True)
        f = np.pi * q[:, 0] / half * (1 if S == "l" else -1)
        r = (half / np.pi)[:, None]
        P = P + r * (np.cos(f)[:, None] * o + np.sin(f)[:, None] * np.cross(o, a_))
        return P * ([1, 1, 1] if S == "l" else [-1, 1, 1])


class Sewn:
    """The pieces meshed at a size and sewn into one: flat drawings, triangles, and which points are one"""

    def __init__(self, pat, h, pieces=Pattern.PIECES, counts=None, net=False):
        self.pat = pat
        rim = {}  # (piece, edge) -> its points' numbers
        self.Q, self.T, self.name = [], [], []
        n = 0
        count = {}
        for x, y in pat.SEAMS:
            l = np.mean([lengths(dict(pat.edges[p])[e])[-1] for p, e, _ in (x, y)])
            count[x[:2]] = count[y[:2]] = max(2, int(round(l / h)))
        count.update(counts or {})
        self.at = {}
        for name in pieces:
            pts, spans = [], {}
            k = 0
            for e, line in pat.edges[name]:
                m = count.get((name, e), max(1, int(round(lengths(line)[-1] / h))))
                t = np.linspace(0, 1, m + 1) if not hasattr(m, "__len__") else np.asarray(m)
                P = along(line, t)
                if net and name in ("front", "back") and e in ("side", "side-"):
                    # up the side: the net's own rows, then the finer mesh above
                    ys = np.concatenate([np.linspace(HEM, HIPS, ROWS + 1), np.linspace(HIPS, UNDER, int(round((UNDER - HIPS) / h)) + 1)[1:]])
                    P = np.stack([pat.width(ys), ys], 1)
                    if e == "side-":
                        P = P[::-1] * [-1, 1]
                spans[e] = np.arange(k, k + len(P))
                pts.append(P[:-1])
                k += len(P) - 1
            edge = np.concatenate(pts)
            for e in spans:
                spans[e] = spans[e] % len(edge)
            if net and name in ("front", "back"):
                A, T, spans = self.netted(edge, spans, h)
            elif net and name.startswith("cuff"):
                A, T, spans = self.band(count[name, "wrist"])
            else:
                A, T = fill(edge, h)
            for e, i in spans.items():
                rim[name, e] = i + n
            self.at[name] = (n, n + len(A), sum(len(t) for t in self.T), sum(len(t) for t in self.T) + len(T))
            self.Q.append(A)
            self.T.append(T + n)
            n += len(A)
        self.q = np.concatenate(self.Q)
        self.flat_tris = np.concatenate(self.T)
        self.rim = rim
        one = np.arange(n)

        def root(i):
            while one[i] != i:
                one[i] = one[one[i]]
                i = one[i]
            return i
        for (p, e, b), (p2, e2, b2) in pat.SEAMS:
            if (p, e) not in rim or (p2, e2) not in rim:
                continue
            i, j = rim[p, e], rim[p2, e2]
            assert len(i) == len(j), (p, e, p2, e2, len(i), len(j))
            for x, y in zip(i, j[::-1]):
                x, y = root(x), root(y)
                one[max(x, y)] = min(x, y)
        r = np.array([root(i) for i in range(n)])
        u, self.id = np.unique(r, return_inverse=True)  # flat point -> sewn point
        self.n = len(u)
        self.tris = self.id[self.flat_tris]
        self.flat = self.q[self.flat_tris]
        self.piece = np.concatenate([np.full(len(q), i) for i, q in enumerate(self.Q)])

    def netted(self, edge, spans, h):
        """front or back: below the hips rows and columns, above them triangles"""
        pat = self.pat
        ys = np.linspace(HEM, HIPS, ROWS + 1)
        x = np.linspace(-1, 1, COLS + 1)
        grid = np.stack([np.outer(pat.width(ys), x), np.repeat(ys[:, None], COLS + 1, 1)], -1).reshape(-1, 2)
        g = np.arange(len(grid)).reshape(ROWS + 1, COLS + 1)
        T = []
        for r in range(ROWS):
            for c in range(COLS):
                a, b, d, e = g[r, c], g[r, c + 1], g[r + 1, c + 1], g[r + 1, c]
                T += [(a, b, d), (a, d, e)] if (r + c) % 2 == 0 else [(a, b, e), (b, d, e)]
        # the upper part's edge: the net's top row, then the rest of the drawing's round to it again
        up = np.nonzero(edge[:, 1] > HIPS + 1e-6)[0]
        i0 = spans["side"][ROWS]
        order = [(i0 + k) % len(edge) for k in range(1, len(edge))]
        order = [i for i in order if edge[i, 1] > HIPS + 1e-6]
        assert len(order) == len(up)
        A, U = fill(np.concatenate([grid[g[-1]], edge[order]]), h)
        m = np.concatenate([g[-1], np.arange(len(A) - COLS - 1) + len(grid)])
        P = np.concatenate([grid, A[COLS + 1:]])
        T = np.concatenate([np.array(T), m[U]])
        new = np.full(len(edge), -1)
        new[order] = m[COLS + 1: COLS + 1 + len(order)]
        out = {}
        for e, i in spans.items():
            j = new[i].copy()
            for k in np.nonzero(j < 0)[0]:
                y = edge[i[k], 1]
                if e == "hem":
                    continue
                r = int(round((y - HEM) / (HIPS - HEM) * ROWS))
                j[k] = g[r, COLS if edge[i[k], 0] > 0 else 0]
            out[e] = g[0] if e == "hem" else j
        self.nets = getattr(self, "nets", [])
        self.nets.append((g + sum(len(q) for q in self.Q)))
        return P, T, out

    def band(self, k):
        """a cuff: a strip of squares"""
        r = CUFF_ROUND / 2
        ys, x = [-CUFF, -CUFF * 0.5, 0], np.linspace(-r, r, k + 1)
        P = np.array([(a, y) for y in ys for a in x])
        g = np.arange(len(P)).reshape(len(ys), k + 1)
        self.bands = getattr(self, "bands", [])
        self.bands.append(g + sum(len(q) for q in self.Q))
        T = [t for i in range(len(ys) - 1) for j in range(k) for t in ((g[i, j], g[i, j + 1], g[i + 1, j + 1]), (g[i, j], g[i + 1, j + 1], g[i + 1, j]))]
        return P, np.array(T), {"end": g[0], "shut": g[:, -1], "wrist": g[-1][::-1], "shut-": g[::-1, 0]}

    def look(self, name, q):
        """flat points of a piece as shares of this mesh's points: (rows of a matrix onto sewn points)"""
        a, b, t0, t1 = self.at[name]
        T = self.flat_tris[t0:t1]
        A, B, C = (self.q[T[:, k]] for k in range(3))
        mid = cKDTree((A + B + C) / 3)
        _, near = mid.query(q, k=min(24, len(T)))
        d = (B - A)[:, 0] * (C - A)[:, 1] - (C - A)[:, 0] * (B - A)[:, 1]
        best, worst = np.zeros((len(q), 3)), np.full(len(q), -9.0)
        tri = np.zeros(len(q), int)
        for k in range(near.shape[1]):
            t = near[:, k]
            p = q - A[t]
            u = (p[:, 0] * (C - A)[t, 1] - (C - A)[t, 0] * p[:, 1]) / d[t]
            v = ((B - A)[t, 0] * p[:, 1] - p[:, 0] * (B - A)[t, 1]) / d[t]
            w = np.stack([1 - u - v, u, v], 1)
            m = w.min(1)
            on = (m > worst) & (worst < -1e-9)
            best[on], worst[on], tri[on] = w[on], m[on], t[on]
        return self.id[T[tri]], best


def shares(where, w, n):
    k = len(where)
    return sp.csr_matrix((w.ravel(), (np.repeat(np.arange(k), 3), where.ravel())), shape=(k, n))


# ---------------------------------------------------------------- hung on the man

def ring_at(pat, sewn, name):
    """how far round the collar's foot each of a piece's neck points is"""
    i = sewn.rim[name, "neck"]
    q = sewn.q[i]
    s = lengths(q)
    a0, a1 = pat.neck_at
    whole = lengths(pat.ring)[-1]
    if name == "front":
        at = a1 - s / s[-1] * (a1 - a0)
    else:
        at = (a0 - s / s[-1] * (whole - a1 + a0)) % whole
    return i, at


# The skirt's long folds, where they stand out and where they turn in: which column of the net (0 the middle of the
# front, on round by the wearer's left; as many as the net has, so that its edges run along them and it keeps the
# whole width of the cloth), how far out or in (shares of the skirt's radius), and from what height they fall.
# None like the next.
FOLDS = ((0, -0.11, 1.12), (2, 0.18, 1.28), (4, -0.16, 1.26), (6, 0.13, 1.12), (8, -0.11, 1.08), (9, 0.11, 1.08), (12, -0.17, 1.18), (14, 0.20, 1.22), (16, -0.12, 1.14), (18, 0.14, 1.20),
         (20, -0.17, 1.26), (22, 0.19, 1.28), (24, -0.09, 1.08), (25, 0.12, 1.10), (28, -0.16, 1.20), (30, 0.20, 1.28))


def folds(share, y):
    """Where the skirt lies, as it settles round a man who has walked and stopped: long folds, from nothing at
    the chest to their whole depth at the hem, the line round it as long as the cloth is there. share: round
    it, 0 the middle of the front, a quarter the wearer's left side seam."""
    share, y = np.asarray(share) % 1.0, np.asarray(y)
    out = np.zeros((len(share), 2))
    a = np.linspace(0, 2 * np.pi, 1441)
    want = np.array([c / (2 * COLS) for c, _, _ in FOLDS])
    turn = want * 2 * np.pi
    band = np.round(y / 0.02).astype(int)
    for b in np.unique(band)[::-1]:
        h = b * 0.02
        d = np.clip((1.16 - h) / (1.16 - HEM), 0, 1)
        deep = np.array([k * np.clip((top - h) / (top - HEM), 0, 1) ** 0.6 for _, k, top in FOLDS])
        for _ in range(40):
            at = np.concatenate([turn[-3:] - 2 * np.pi, turn, turn[:3] + 2 * np.pi])
            r = 1 + PchipInterpolator(at, np.concatenate([deep[-3:], deep, deep[:3]]))(a)
            r = ndimage.gaussian_filter1d(r[:-1], 22, mode="wrap")
            r = np.append(r, r[0]) + 0.014 * np.cos(2 * a + 0.4) + 0.007 * d * np.sin(17 * a + 1.1 + h)
            p = np.stack([np.sin(a) * r, 0.86 * np.cos(a) * r], 1)
            s = lengths(p)
            # (each fold where its column is, measured along the cloth)
            off = want - np.interp(turn, a, s / s[-1])
            turn = turn + 0.6 * 2 * np.pi * (off - off[0])
            if np.abs(off - off[0]).max() < 1e-4:
                break
        p *= (HEM_ROUND + (CHEST_ROUND - HEM_ROUND) * (h - HEM) / (UNDER - HEM)) / s[-1]
        on = band == b
        out[on] = along(p, share[on]) + [0, 0.022]
    return out


def start(pat, S):
    """where the sewn robe starts from: its pieces round him, the cloth about the armholes drawn smooth (laid
    on by its pieces' own places it starts off tangled there, and stays so)"""
    x, m = np.zeros((S.n, 3)), np.zeros(S.n)
    free = np.zeros(S.n)
    for name in Pattern.PIECES:
        a, b, _, _ = S.at[name]
        np.add.at(x, S.id[a:b], pat.place(name, S.q[a:b]))
        np.add.at(m, S.id[a:b], 1)
        rim = [S.q[S.rim[name, e]] for e, _ in pat.edges[name] if e.strip("-") in ("arm", "cap1", "cap2")]
        if rim:
            d = cKDTree(np.concatenate(rim)).query(S.q[a:b])[0]
            np.maximum.at(free, S.id[a:b], np.clip((0.085 - d) / 0.03, 0, 1))
    x /= m[:, None]
    M = cloth.neighbours(S.n, S.tris)
    for _ in range(150):
        x += 0.7 * free[:, None] * (M @ x - x)
    return x


def hung(fig, cache, say):
    """the robe as it hangs on the man standing easy: (pattern, the fine sewn mesh, its points)"""
    body = [q for q in fig.faces if fig.hand[q].max() < 0.5]
    pat = Pattern(fig, parts.tree(fig.under, body))
    f = os.path.join(cache, "dishdasha.body.pkl")
    if os.path.exists(f):
        air = pickle.load(open(f, "rb"))
    else:
        air = drape.Field(fig.under, body, (-0.56, 0.0, -0.24), (0.56, 1.62, 0.38))
        pickle.dump(air, open(f, "wb"))
    say("    the body's field")
    was = None
    # (kept: how the finished cloth lies, for this cut and these steps)
    import hashlib
    import inspect
    told = inspect.getsource(drape.Cloth) + inspect.getsource(hung) + inspect.getsource(thick) + inspect.getsource(folds) + repr(FOLDS) + inspect.getsource(Pattern.place) + inspect.getsource(fill)
    sig = hashlib.md5(told.encode() + b"".join(np.round(l, 5).tobytes() for e in pat.edges.values() for _, l in e) + np.round(pat.ring, 5).tobytes()).hexdigest()
    keep_ = os.path.join(cache, "dishdasha.sim.npy")
    done = np.load(keep_, allow_pickle=True).item() if os.path.exists(keep_) else None
    if done and done.get("sig") == sig:
        return pat, Sewn(pat, FINE), done["v"]
    # (sewn up with hardly any weight, then let fall, then again in cloth fine enough to crease; steps, how far a
    # step lets a free point fall, how far cloth keeps from cloth, what's left of a move after a step, how far
    # it is blown out in one, in how many it grows to its size)
    plans = (0.021, [(600, 1e-7, 0.013, 0.94, 8e-6, 500), (700, 1e-6, 0.013, 0.96, 2e-6, 0), (2500, 5e-6, 0.013, 0.994, 0, 0), (800, 3e-6, 0.014, 0.99, 0, 0)]), (FINE, [(1300, 1.3e-6, 0.0075, 0.99, 0, 0), (900, 6e-7, 0.0075, 0.985, 0, 0)])
    for h, plan in plans:
        S = Sewn(pat, h)
        if was is None:
            x = start(pat, S)
        else:
            x, m = np.zeros((S.n, 3)), np.zeros(S.n)
            for name in Pattern.PIECES:
                a, b, _, _ = S.at[name]
                w, k = was[0].look(name, S.q[a:b])
                np.add.at(x, S.id[a:b], np.einsum("nk,nkc->nc", k, was[1][w]))
                np.add.at(m, S.id[a:b], 1)
            x /= m[:, None]
        k = thick(S)
        C = drape.Cloth(x, S.tris, S.flat, k)
        s = lengths(pat.ring)
        for name in ("front", "back"):
            i, at = ring_at(pat, S, name)
            C.x[S.id[i]] = np.stack([np.interp(at, s, pat.ring[:, c]) for c in range(3)], 1)
            C.fixed[S.id[i]] = True
        C.old = C.x.copy()
        for name in ("cuff_l", "cuff_r"):
            a, b, _, _ = S.at[name]
            ids, one = np.unique(S.id[a:b], return_index=True)
            q = S.q[a:b][one]
            r = CUFF_ROUND / 2 / np.pi
            shape = np.stack([r * np.cos(q[:, 0] / r), q[:, 1], -r * np.sin(q[:, 0] / r)], 1)
            C.rigid.append((ids, shape - shape.mean(0), 0.5))
        say("    cut to", h, "m:", S.n, "points", len(C.sets), "sets, top", round(C.top, 1))
        for i, (steps, pull, apart, keep, puff, ease) in enumerate(plan):
            C.run(steps, air, pull=pull, gap=0.0055, apart=apart, keep=keep, puff=puff, ease=ease, log=lambda *a: say("     ", *a))
            if i == (1 if was is None else 0):
                # Left to itself a new robe hangs as a smooth cone. One that is worn has its folds: the skirt is
                # drawn, weakly, to where they are, and the cloth finds its own way there.
                for name in ("front", "back"):
                    a, b, _, _ = S.at[name]
                    q = S.q[a:b]
                    j = np.nonzero(q[:, 1] < 1.12)[0]
                    much = 0.0007 * np.clip((1.12 - q[j, 1]) / 0.45, 0, 1) ** 2 + 0.012 * np.clip((HEM + 0.03 - q[j, 1]) / 0.03, 0, 1)
                    C.led.append((S.id[a:b][j], folds(q[j, 0] / (4 * pat.width(q[j, 1])) + (0 if name == "front" else 0.5), q[j, 1]), much[:, None]))
        was = (S, C.x)
    np.save(keep_, dict(sig=sig, v=C.x))
    return pat, S, C.x


def thick(S):
    """how many times as stiff as one layer each triangle is: the placket, the pocket, the cuffs, the hem, the yoke"""
    k = np.ones(len(S.tris))
    c = S.flat.mean(1)
    for name in S.at:
        _, _, a, b = S.at[name]
        x, y = c[a:b].T
        d = np.ones(b - a)
        if name == "front":
            d = np.where((np.abs(x) < PLACKET / 2) & (y > placket_end(S.pat)), 4.0, d)
            x0, x1, y0, y1 = pocket(S.pat)
            d = np.where((x > x0) & (x < x1) & (y > y0) & (y < y1), 2.2, d)
        if name in ("front", "back"):
            d = np.where(y < HEM + HEM_DEEP, 3.0, d)
        if name == "back":
            d = np.where(y > yoke(S.pat), 2.5, d)
        if name.startswith("cuff"):
            d[:] = 4.0
        # (and along the seams, where the edges are turned in)
        rim = np.concatenate([along(line, np.linspace(0, 1, 200)) for e, line in S.pat.edges[name] if e.strip("-") in ("side", "arm", "shoulder", "under", "cap1", "cap2")] or [np.full((1, 2), 9.0)])
        d = np.where(cKDTree(rim).query(c[a:b])[0] < 0.011, np.maximum(d, 2.5), d)
        k[a:b] = d
    return k


PLACKET, HEM_DEEP = 0.036, 0.045


def throat(pat):
    """the middle of the front's neck edge, on the drawing"""
    return float(dict(pat.edges["front"])["neck"][:, 1].min())


def placket_end(pat):
    return throat(pat) - 0.315


def placket(pat):
    """its outline, down to its point"""
    top, end, h = throat(pat), placket_end(pat), PLACKET / 2
    return np.array([[-h, end + 0.016], [0.0, end], [h, end + 0.016], [h, top + 0.03], [-h, top + 0.03]])


def pocket(pat):
    y = throat(pat) - 0.150
    return 0.046, 0.158, y - 0.140, y


CORNER = 0.019


def sewn_pocket(pat):
    """its outline, its lower corners cut off"""
    x0, x1, y0, y1 = pocket(pat)
    c = CORNER
    return np.array([[x0, y0 + c], [x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1], [x0, y1]])


def yoke(pat):
    return float(dict(pat.edges["back"])["neck"][:, 1].min()) - 0.085


# ---------------------------------------------------------------- the collar

# from the seam up the outside, over the edge and down inside: (share of the height, how far off the neck)
BAND = [(0.0, 0.0085), (0.42, 0.0068), (0.90, 0.0066), (1.0, 0.0050), (0.90, 0.0034), (0.45, 0.0028)]
OVER = 0.012                # how far the wearer's left end laps over the right


class Collar:
    """a band of stiff cloth standing round the neck; its two ends, rounded, meet at the throat"""

    def __init__(self, pat):
        self.pat = pat
        self.s = lengths(pat.ring)
        self.round = self.s[-1]
        self.mid = float(np.interp(0.0, pat.ring_a, self.s))
        # the surface over (how far round, how far up its profile): worked out once for every height of BAND
        self.rows = [self.row(h, g) for h, g in BAND]

    def dip(self, s):
        """how much lower the edge is at the throat, where the ends are rounded off"""
        d = np.abs((s - self.mid + self.round / 2) % self.round - self.round / 2)
        R = 0.0165
        return np.where(d < R, 1.1 * (R - np.sqrt(np.maximum(0, R * R - (R - d) ** 2))), 0.0)

    def row(self, h, gap):
        pat = self.pat
        y = pat.foot + (pat.tall - self.dip(self.s)) * h
        return pat.round_neck(y, gap)

    def up(self):
        """how long the cloth is from the seam to each row, at the nape"""
        P = np.stack(self.rows)
        d = np.linalg.norm(np.diff(P, axis=0), axis=2)
        return np.concatenate([[0], np.cumsum(np.concatenate([d[:, :20], d[:, -20:]], 1).mean(1))])

    def low(self, s):
        """how high the band is at a place round it, against the nape"""
        t = self.pat.tall - self.dip(self.s)
        return np.interp(np.asarray(s) % self.round, self.s, t) / self.pat.tall[0]

    def at(self, s):
        """the rows' points at places round it (m from the nape): (rows, len(s), 3)"""
        s = np.asarray(s) % self.round
        return np.stack([np.stack([np.interp(s, self.s, R[:, c]) for c in range(3)], 1) for R in self.rows])

    def curve(self, s, n=60):
        """the profile at places round it, rounded: (n, len(s), 3)"""
        up = self.up()
        return PchipInterpolator(up, self.at(s))(np.linspace(0, up[-1], n))


# the net's columns round the neck in front, metres either side of the throat; and how many behind
FRONT_NECK = (0.0, 0.0055, OVER, 0.021, 0.034, 0.050, 0.066, 0.082, 0.099)
BACK_NECK = 14


# ---------------------------------------------------------------- what is drawn on it

class Drawing:
    """A piece's own part of the picture: heights (metres) and tone, by its texels' places on the drawing"""

    def __init__(self, lo, w, h):
        """lo: the lower left corner of its flat place, metres; w, h: texels"""
        self.w, self.h = w, h
        self.x = lo[0] + (np.arange(w) + 0.5) * MM
        self.y = lo[1] + (h - np.arange(h) - 0.5) * MM
        self.X, self.Y = np.meshgrid(self.x, self.y)
        self.height = np.zeros((self.h, self.w))
        self.tone = np.ones((self.h, self.w))
        self.P = np.stack([self.X.ravel(), self.Y.ravel()], 1)

    def line(self, p, reach=0.02):
        """how far each texel is from a line, and how far along the line; (far off: reach)"""
        s = lengths(p)
        k = max(2, int(s[-1] / 0.0003))
        q = along(p, np.linspace(0, 1, k))
        lo, hi = p.min(0) - reach, p.max(0) + reach
        x0, x1 = np.searchsorted(self.x, [lo[0], hi[0]])
        y1, y0 = len(self.y) - np.searchsorted(self.y[::-1], [lo[1], hi[1]])
        D, S = np.full(self.X.shape, 9.0), np.zeros(self.X.shape)
        if x1 > x0 and y1 > y0:
            P = np.stack([self.X[y0:y1, x0:x1].ravel(), self.Y[y0:y1, x0:x1].ravel()], 1)
            d, i = cKDTree(q).query(P, distance_upper_bound=reach)
            ok = np.isfinite(d)
            D[y0:y1, x0:x1] = np.where(ok, d, 9.0).reshape(y1 - y0, x1 - x0)
            S[y0:y1, x0:x1] = np.where(ok, np.minimum(i, k - 1) * s[-1] / (k - 1), 0).reshape(y1 - y0, x1 - x0)
        return D, S

    def seam(self, D, S, deep=1.0, seed=0):
        """where two pieces are sewn together: a groove, the cloth a little full either side of it"""
        g = lambda w: np.exp(-(D / w) ** 2)
        full = np.exp(-((D - 0.0045) / 0.0032) ** 2) * (0.6 + 0.4 * wavy(S, 0.013, seed))
        self.height += deep * (-0.0008 * g(0.0013) + 0.00035 * full)
        self.tone *= 1 - deep * 0.20 * g(0.0010)

    def stitches(self, D, S, at, deep=1.0, seed=1):
        """a row of stitches `at` metres from a line: each thread stands up, the row draws the cloth in"""
        d = D - at
        on = S % STITCH
        th = np.clip(np.minimum(on, 0.72 * STITCH - on) / 0.0004, 0, 1)
        row, thread = np.exp(-(d / 0.0011) ** 2), np.exp(-(d / 0.00042) ** 2) * th
        self.height += deep * (-0.00030 * row + 0.00034 * thread + 0.00016 * np.exp(-((np.abs(d) - 0.003) / 0.002) ** 2) * wavy(S, 0.009, seed))
        self.tone *= 1 - deep * (0.11 * row * (1 - thread) + 0.10 * np.exp(-(d / 0.0005) ** 2) * (1 - th))

    def laid(self, inner, thick, soft=0.0011, shadow=0.0):
        """another layer of cloth on top: inner is how far inside its edge a texel is (outside: less than 0)"""
        self.height += thick * np.clip(inner / soft + 0.5, 0, 1)
        if shadow:
            self.tone *= 1 - shadow * np.exp(-((inner + 0.0008) / 0.0009) ** 2)

    def button(self, x, y, r=0.0056):
        d = np.hypot(self.X - x, self.Y - y)
        s = lambda a, b: np.clip((b - d) / (b - a), 0, 1)
        self.height += 0.0020 * s(r - 0.0009, r) - 0.0006 * s(r - 0.0024, r - 0.0014)
        self.tone *= 1 - 0.30 * np.exp(-((d - r - 0.0006) / 0.0008) ** 2)
        for a, b in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
            h = np.exp(-(np.hypot(self.X - x - a * 0.0011, self.Y - y - b * 0.0011) / 0.0006) ** 2)
            self.height -= 0.0007 * h
            self.tone *= 1 - 0.45 * h


def wavy(s, length, seed):
    """-1..1, going up and down along a seam about every `length` metres, never quite evenly"""
    r = np.random.default_rng(seed)
    k = r.standard_normal(4096)
    k = ndimage.gaussian_filter1d(k, 1.2)
    k /= np.abs(k).max()
    return np.interp(np.asarray(s) / (length / 4) % 4096, np.arange(4096), k)


def within(poly, X, Y):
    """how far inside a drawn shape each texel is (outside: less than 0)"""
    P = np.stack([X.ravel(), Y.ravel()], 1)
    d = np.full(len(P), 9.0)
    for a, b in zip(poly, np.roll(poly, -1, 0)):
        t = np.clip(((P - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
        d = np.minimum(d, np.hypot(*(P - a - t[:, None] * (b - a)).T))
    return np.where(inside(poly, P), d, -d).reshape(X.shape)


ONE = 0.965                 # one layer of white cloth against two, which let less of what's under them through


def draw(pat, name, D):
    """the seams, stitching, placket, pocket, hem and buttons of one piece"""
    X, Y = D.X, D.Y
    E = dict(pat.edges[name])
    layers = np.zeros(X.shape)
    if name in ("front", "back"):
        # the hem: turned up inside, felled
        D.height += 0.00045 * np.clip((HEM + HEM_DEEP - Y) / 0.0014 + 0.5, 0, 1)
        layers = np.maximum(layers, np.clip((HEM + HEM_DEEP - Y) / 0.0012 + 0.5, 0, 1))
        L = np.array([[-0.40, HEM + HEM_DEEP - 0.0022], [0.40, HEM + HEM_DEEP - 0.0022]])
        D.stitches(*D.line(L), 0.0, seed=11)
        # the edge itself, pressed
        D.tone *= 1 - 0.10 * np.exp(-((Y - HEM) / 0.0010) ** 2)
        for e in ("side", "side-", "shoulder", "shoulder-", "arm", "arm-"):
            d, s = D.line(E[e])
            D.seam(d, s, 0.8 if e.startswith("side") else 1.0, seed=3 if e.startswith("side") else 5)
            if e.startswith("arm"):
                D.stitches(d, s, 0.0065, 0.9, seed=7)
        # the pocket's opening in each side seam
        for e, k in (("side", 1), ("side-", -1)):
            d, s = D.line(E[e], 0.03)
            on = np.clip((Y - 0.790) / 0.002, 0, 1) * np.clip((0.952 - Y) / 0.002, 0, 1)
            D.tone *= 1 - 0.30 * np.exp(-(d / 0.0016) ** 2) * on
            D.height -= 0.0011 * np.exp(-(d / 0.0020) ** 2) * on
            if name == "front":
                w = pat.width(0.79), pat.width(0.952)
                L = np.array([[k * (w[0] - 0.001), 0.788], [k * (w[0] - 0.022), 0.788], [k * (w[1] - 0.022), 0.954], [k * (w[1] - 0.001), 0.954]])
                D.stitches(*D.line(L), 0.0, 0.8, seed=13)
    if name == "front":
        top, end = throat(pat), placket_end(pat)
        h = PLACKET / 2
        k = within(placket(pat), X, Y)
        D.laid(k, 0.0012, shadow=0.16)
        # (its free edge, on the wearer's right, stands off a little: it is only stitched down on the left and at the end)
        D.tone *= 1 - 0.20 * np.exp(-((X + h + 0.0012) / 0.0014) ** 2) * (Y > end + 0.05) * (Y < top + 0.02)
        D.height += 0.0005 * np.exp(-((X + h - 0.003) / 0.003) ** 2) * (Y > end + 0.045)
        layers = np.maximum(layers, np.clip(k / 0.001, 0, 1))
        L = np.array([[h, top + 0.01], [h, end + 0.016], [0, end], [-h, end + 0.016], [-h, end + 0.045]])
        d, s = D.line(L)
        D.stitches(np.where(k > 0, d, 9.0), s, 0.0026, seed=17)
        for yy in (end + 0.045, end + 0.040):
            D.stitches(*D.line(np.array([[-h + 0.002, yy], [h - 0.002, yy]])), 0.0, seed=19)
        # the pocket, on the wearer's left
        x0, x1, y0, y1 = pocket(pat)
        c = CORNER
        k = within(sewn_pocket(pat), X, Y)
        D.laid(k, 0.0009, shadow=0.13)
        layers = np.maximum(layers, np.clip(k / 0.001, 0, 1))
        L = np.array([[x0, y1], [x0, y0 + c], [x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1]])
        d, s = D.line(L)
        D.stitches(np.where(k > 0, d, 9.0), s, 0.0024, seed=23)
        # its top, hemmed three and a half centimetres deep, gapes a hair
        D.height += 0.0006 * np.clip(k / 0.002, 0, 1) * np.clip((Y - y1 + 0.012) / 0.012, 0, 1) * np.sin(np.clip((X - x0) / (x1 - x0), 0, 1) * np.pi)
        D.height += 0.0003 * np.clip((Y - y1 + 0.036) / 0.001, 0, 1) * np.clip(k / 0.001, 0, 1)
        D.stitches(*D.line(np.array([[x0 + 0.003, y1 - 0.034], [x1 - 0.003, y1 - 0.034]])), 0.0, seed=29)
        D.tone *= 1 - 0.18 * np.exp(-((Y - y1 - 0.0010) / 0.0010) ** 2) * (X > x0) * (X < x1)
        d, s = D.line(E["neck"])
        D.seam(d, s, 1.2, seed=31)
        for e in ("shoulder", "shoulder-"):
            d, s = D.line(E[e])
            D.stitches(d, s, 0.0050, 0.6, seed=37)
    if name == "back":
        # the yoke: two layers over the shoulders, its seam straight across
        y = yoke(pat) + 0.004 * np.cos(np.clip(X / 0.24, -1, 1) * np.pi / 2)
        L = np.stack([np.linspace(-0.25, 0.25, 60), yoke(pat) + 0.004 * np.cos(np.linspace(-1, 1, 60) * np.pi / 2)], 1)
        d, s = D.line(L)
        D.seam(d, s, 0.9, seed=41)
        D.stitches(np.where(Y > y, d, 9.0), s, 0.0030, seed=43)
        layers = np.maximum(layers, np.clip((Y - y) / 0.001, 0, 1))
        d, s = D.line(E["neck"])
        D.seam(d, s, 1.2, seed=31)
        for e in ("shoulder", "shoulder-"):
            d, s = D.line(E[e])
            D.stitches(d, s, 0.0040, seed=47)
    if name.startswith("sleeve"):
        for e in ("cap1", "cap2", "under", "under-"):
            d, s = D.line(E[e])
            D.seam(d, s, 1.0 if e.startswith("cap") else 0.8, seed=5 if e.startswith("cap") else 53)
        d, s = D.line(E["wrist"])
        D.seam(d, s, 1.3, seed=59)
        # two small pleats taken in at the cuff, on the outer side
        for x in (0.035, 0.052):
            x = x if name[-1] == "l" else -x
            up = np.clip(1 - (Y + pat.sleeve) / 0.05, 0, 1)
            u = X - x * (1 + 0.1 * (Y + pat.sleeve) / 0.05)
            D.height += 0.0011 * up * np.clip(u / 0.0016 + 0.5, 0, 1) * np.exp(-np.clip(u, 0, 1) / 0.010)
            D.tone *= 1 - 0.20 * up * np.exp(-((u + 0.0006) / 0.0010) ** 2)
    if name.startswith("cuff"):
        k = 1 if name[-1] == "l" else -1
        layers[:] = 1
        r = CUFF_ROUND / 2
        D.height += 0.0010 * np.clip((-Y - 0.0004) / 0.0012, 0, 1)
        D.tone *= 1 - 0.20 * np.exp(-(Y / 0.0011) ** 2)
        for y in (-0.0030, -CUFF + 0.0050):
            D.stitches(*D.line(np.array([[-r, y], [r, y]])), 0.0, seed=61)
        # it closes behind the little finger: one end over the other, a button
        x = k * r * 0.52
        side = (X - x) * k
        on = Y < 0
        D.height += 0.0010 * np.clip(-side / 0.0012 + 0.5, 0, 1) * on * np.exp(-np.clip(-side - 0.004, 0, 1) / 0.03)
        D.tone *= 1 - 0.30 * np.exp(-((side - 0.0008) / 0.0010) ** 2) * on
        D.stitches(*D.line(np.array([[x - k * 0.0035, -0.002], [x - k * 0.0035, -CUFF + 0.004]])), 0.0, seed=67)
        D.button(x - k * 0.0125, -CUFF * 0.5)
    D.tone *= ONE + (1 - ONE) * layers


def rumple(pat, name, D):
    """the slight unevenness of cloth that has been worn: long and shallow, along the thread, none at the seams"""
    r = np.random.default_rng({"front": 5, "back": 6, "sleeve_l": 7, "sleeve_r": 8}[name])
    out = np.zeros(D.X.shape)
    for across, down, high in ((9, 60, 0.00034), (18, 130, 0.00070), (30, 24, 0.00036)):
        k = ndimage.gaussian_filter(r.standard_normal((D.h // 4 + 1, D.w // 4 + 1)), (down / 4, across / 4))
        k = ndimage.zoom(k, 4, order=1)[: D.h, : D.w]
        if name in ("front", "back") and down < across:
            # (a hanging skirt has none of its own weight to crease it across: there it looks like a stain)
            k = k * robes.smoothstep(HIPS - 0.05, HIPS + 0.12, D.Y)
        out += high * k / k.std()
    edge = np.concatenate([along(l, np.linspace(0, 1, 300)) for _, l in pat.edges[name]])
    d = cKDTree(edge).query(D.P[:: 1])[0].reshape(D.X.shape)
    out *= robes.smoothstep(0.006, 0.040, d)
    if name == "front":
        # (what is doubled and stitched lies flatter)
        out *= 1 - 0.7 * np.clip(within(sewn_pocket(pat), D.X, D.Y) / 0.006 + 0.5, 0, 1)
        out *= 1 - 0.7 * np.clip(within(placket(pat), D.X, D.Y) / 0.004 + 0.5, 0, 1)
    return out


def creases(pat, name, D):
    """The creases crisp cotton keeps once it has been worn: narrow, sharp along their crest, steep on one side
    and easy on the other. A fan of them from the inside of each elbow, long ones down the sleeve, a few short
    ones above the cuff; on the body fainter ones from the armholes and round the waist."""
    r = np.random.default_rng({"front": 25, "back": 26, "sleeve_l": 27, "sleeve_r": 38}[name])
    out = np.zeros(D.X.shape)

    def one(a, way, long, high, bow=0.0, steep=0.0036, easy=0.013, up=0.65):
        """from a, `way` degrees round (0 to the right, 90 up); bow: how far its middle is off the straight"""
        d = np.array([np.cos(np.radians(way)), np.sin(np.radians(way))])
        n = np.array([-d[1], d[0]])
        t = np.linspace(0, 1, 60)
        p = np.asarray(a) + np.outer(t * long, d) + np.outer(4 * bow * t * (1 - t) + 0.0012 * wavy(t * long, 0.028, int(r.integers(1 << 30))), n)
        lo, hi = p.min(0) - 0.05, p.max(0) + 0.05
        x0, x1 = np.searchsorted(D.x, [lo[0], hi[0]])
        y1, y0 = len(D.y) - np.searchsorted(D.y[::-1], [lo[1], hi[1]])
        if x1 <= x0 or y1 <= y0:
            return
        q = np.stack([D.X[y0:y1, x0:x1].ravel(), D.Y[y0:y1, x0:x1].ravel()], 1)
        fine = along(p, np.linspace(0, 1, 500))
        far, i = cKDTree(fine).query(q)
        side = ((q - fine[i]) @ n)
        t = i / 499
        body = np.sin(np.pi * np.clip(t, 0, 1) ** up) ** 0.8 * np.where((i == 0) | (i == 499), 0, 1)
        w = np.where(side > 0, steep, easy) * (0.55 + 0.6 * t)
        out[y0:y1, x0:x1] += (high * body * np.exp(-far / w)).reshape(y1 - y0, x1 - x0)

    if name.startswith("sleeve"):
        m = 1 if name[-1] == "l" else -1
        turn = lambda way: way if m > 0 else 180 - way
        elbow = lengths(pat.arm)[1]
        half = np.interp(elbow, [pat.cap, pat.sleeve], [0.206, 0.140])
        x, y = -m * 0.5 * half, -elbow  # (the inside of the elbow)
        # (each from a place of its own along the bend, or they would make a star)
        for dx, dy, way, long, high, bow in ((0.030, 0.034, 44, 0.095, 0.0010, 0.010), (-0.004, 0.016, 24, 0.150, 0.0013, 0.016), (0.022, 0.000, 6, 0.105, 0.0014, 0.008), (-0.018, -0.012, -9, 0.165, 0.0013, -0.012), (0.014, -0.031, -30, 0.110, 0.0010, -0.010),
                                             (-0.040, 0.004, 172, 0.045, 0.0009, 0.003), (-0.034, 0.030, 150, 0.050, 0.0008, 0.004), (-0.030, -0.030, 205, 0.045, 0.0007, -0.003)):
            one((x + m * (dx + r.uniform(-0.004, 0.004)), y + dy + r.uniform(-0.003, 0.003)), turn(way + r.uniform(-4, 4)), long * r.uniform(0.9, 1.1), high, m * bow * r.uniform(0.6, 1.3))
        # down the outside of the upper arm, from the seam at the shoulder
        for a, down, long, high in ((-0.120, 0.085, 0.12, 0.0008), (-0.060, 0.055, 0.17, 0.0009), (0.020, 0.075, 0.13, 0.0007), (0.095, 0.080, 0.15, 0.0008)):
            one((m * a, -down - r.uniform(0, 0.02)), turn(-90 + r.uniform(-4, 14)), long, high, 0.012 * r.uniform(-1, 1), easy=0.016)
        # the forearm
        for a, down, long, high in ((-0.070, 0.070, 0.09, 0.0007), (0.012, 0.055, 0.11, 0.0008), (0.080, 0.040, 0.12, 0.0007)):
            one((m * a, y - down), turn(-90 + r.uniform(-16, 16)), long, high, 0.010 * r.uniform(-1, 1), easy=0.014)
    else:
        for k in (-1, 1):
            turn = lambda way: way if k > 0 else 180 - way
            w = float(pat.width(UNDER))
            # from under each arm, towards the middle and down; and where he bends at the waist
            some = ((0.016, 0.010, 200, 0.130, 0.0007, -0.012), (0.030, -0.036, 221, 0.150, 0.0009, -0.012), (0.018, -0.085, 236, 0.110, 0.0007, -0.008), (0.020, -0.205, 184, 0.120, 0.0007, 0.008), (0.050, -0.245, 171, 0.100, 0.0006, 0.006))
            # (no two sides alike)
            for z in {("front", -1): (0, 2, 3), ("front", 1): (1, 4), ("back", -1): (1, 3), ("back", 1): (0, 2, 4)}[name, k]:
                dx, dy, way, long, high, bow = some[z]
                one((k * (w - dx - r.uniform(0, 0.02)), UNDER + dy + r.uniform(-0.025, 0.025)), turn(way + r.uniform(-9, 9)), long * r.uniform(0.7, 1.2), high, k * bow * r.uniform(0.5, 1.4), easy=0.018)
        # (long and faint, down from the chest or the shoulder blades)
        for a, b in ((-0.055, 0.02), (0.045, -0.09), (0.090, 0.05) if name == "back" else (0.030, -0.13)):
            one((a + r.uniform(-0.008, 0.008), UNDER + b), -90 + r.uniform(-7, 7), r.uniform(0.16, 0.24), 0.0007, 0.008 * r.uniform(-1, 1), easy=0.020)
    out = ndimage.gaussian_filter(out, 1.8)
    edge = np.concatenate([along(l, np.linspace(0, 1, 300)) for _, l in pat.edges[name]])
    out *= robes.smoothstep(0.004, 0.022, cKDTree(edge).query(D.P)[0].reshape(D.X.shape))
    if name == "front":
        out *= 1 - 0.8 * np.clip(within(sewn_pocket(pat), D.X, D.Y) / 0.012 + 0.5, 0, 1)
        out *= 1 - 0.85 * np.clip(within(placket(pat), D.X, D.Y) / 0.012 + 0.5, 0, 1)
    return out


def draw_collar(C, D):
    """the band, flat: its left end first (it laps over the right one), its foot at the bottom"""
    X, Y = D.X, D.Y
    top = C.up()[3]
    s = C.mid - OVER + X          # how far round
    high = top * C.low(s)
    L = np.linspace(0.0, C.round, 1200)
    edge = np.stack([L, top * C.low(C.mid - OVER + L)], 1)
    d, a = D.line(edge)
    below = Y < high
    # sewn round its edge and its foot
    D.stitches(np.where(below, d, 9.0), a, 0.0048, seed=71)
    D.stitches(*D.line(np.array([[0.0, 0.0034], [C.round, 0.0034]])), 0.0, seed=73)
    D.height += 0.0005 * np.clip((Y - 0.0004) / 0.0014, 0, 1) * below
    D.tone *= 1 - 0.24 * np.exp(-(Y / 0.0012) ** 2)
    # the end that laps over: its edge is this strip's first; what it lies on is the strip's last
    D.height += 0.0010 * np.exp(-np.maximum(X, 0) / 0.02) * np.clip(X / 0.0010, 0, 1) * below
    D.tone *= 1 - 0.34 * np.exp(-((X - C.round) / 0.0016) ** 2) * below
    D.tone *= 1 - 0.12 * np.exp(-(X / 0.0008) ** 2) * below
    D.stitches(*D.line(np.array([[0.0034, 0.0045], [0.0034, float(np.interp(0.0034, L, edge[:, 1])) - 0.005]])), 0.0, seed=79)
    D.button(OVER, 0.0102)
    D.tone *= np.where(below, 1.0, 0.94)


# ---------------------------------------------------------------- the mesh the game gets

def eased(x, tris, times):
    """evened out, free edges along themselves"""
    n = len(x)
    e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    k = np.sort(e, 1)
    u, c = np.unique(k, axis=0, return_counts=True)
    edge = np.zeros(n, bool)
    edge[u[c == 1].ravel()] = True
    keep = ~edge[u[:, 0]] & ~edge[u[:, 1]] | (c == 1)
    half = (edge[u[:, 0]] != edge[u[:, 1]])  # (an inner point does look at the edge)
    a = np.concatenate([u[keep], u[keep][:, ::-1], u[half & edge[u[:, 0]]][:, ::-1], u[half & edge[u[:, 1]]]])
    M = sp.csr_matrix((np.ones(len(a)), (a[:, 0], a[:, 1])), shape=(n, n))
    M = sp.diags(1 / np.maximum(1, np.asarray(M.sum(1)).ravel())) @ M
    return cloth.smooth(x, M, times, 0.5)


def nearest(v, tri, values, p):
    """values of a surface's points, carried to the places on it nearest p"""
    t = parts.tree(v, tri.tolist())
    out = np.zeros((len(p), values.shape[1]))
    for i, x in enumerate(p.tolist()):
        q, _, f, _ = t.find_nearest(x)
        a, b, c = v[tri[f]]
        v0, v1, v2 = b - a, c - a, np.array(q) - a
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = max(1e-16, d00 * d11 - d01 * d01)
        y, z = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
        k = np.clip([1 - y - z, y, z], 0, 1)
        out[i] = k / k.sum() @ values[tri[f]]
    return out


def bones(fig, S, x):
    """what moves each point of the hung robe, and how the cut moves for each body: from the shell it is cut
    round (robes.py), the sleeves' points from its sleeves only, the trunk's from its trunk"""
    cut = robes.Cut(fig, girth=(0.25, 0.21), hem=HEM, ease=(0.016, 0.018), sleeve=(0.016, 0.013))
    A = np.zeros(cut.n)
    A[: cut.n0] = cut.shell.A
    V = np.concatenate([cut.weights(), *[cut.coarse(fig.shape[k]["easy"]) - cut.ref for k in SHAPES]], 1)
    tri = cloth.triangles(cut.faces)
    high = A[tri].max(1)
    out, m = np.zeros((S.n, V.shape[1])), np.zeros(S.n)
    for arms in (False, True):
        ids = np.unique(np.concatenate([S.id[S.at[n][0]: S.at[n][1]] for n in Pattern.PIECES if n.startswith(("sleeve", "cuff")) == arms]))
        on = high > 0.3 if arms else high < 0.7
        out[ids] += nearest(cut.ref, tri[on], V, x[ids])
        m[ids] += 1
    out /= m[:, None]
    b = len(fig.skel.names)
    W, mv = out[:, :b], out[:, b:]
    # (below the hips the skirt's own: not a cuff that hangs as low)
    trunk = np.zeros(S.n, bool)
    trunk[np.concatenate([S.id[S.at[n][0]: S.at[n][1]] for n in ("front", "back")])] = True
    k = np.where(trunk, 1 - robes.smoothstep(1.0, 1.06, x[:, 1]), 0)[:, None]
    # (the skirt bends over a length of cloth at the knee, not along one row of it)
    W = W * (1 - k) + robes.skirt_weights(fig, x, knee=(0.36, 0.72)) * k
    M = cloth.neighbours(S.n, S.tris)
    W = cloth.smooth(W, M, 8, 0.6)
    mv = cloth.smooth(mv, M, 12, 0.6)
    # (a cuff is worn round the wrist: its edge goes some of the way the hand does, or a bent hand comes out through it)
    for s in "lr":
        a, e = S.at["cuff_" + s][:2]
        k = 0.45 * np.clip(-S.q[a:e, 1] / CUFF, 0, 1)[:, None]
        hand = np.zeros((1, b))
        hand[0, fig.skel.names.index("hand_" + s)] = 1
        W[S.id[a:e]] = W[S.id[a:e]] * (1 - k) + hand * k
    return W / W.sum(1, keepdims=True), mv


def places(pat, C):
    """where each piece lies on the sheet: its flat place's lower left corner (metres), and its box (texels:
    left, top, width, height), a gap of padding round it"""
    PAD = 22
    out = {}
    up = C.up()
    box = {n: np.concatenate([l for _, l in pat.edges[n]]) for n in Pattern.PIECES}
    box = {n: [p.min(0), p.max(0)] for n, p in box.items()}
    for n in ("front", "back"):
        w = float(pat.width(HEM - LIP))
        box[n] = [np.array([-w, HEM - LIP]), np.array([w, box[n][1][1]])]
    for n in ("cuff_l", "cuff_r"):
        box[n][0][1] -= LIP
    box["collar"] = [np.array([0, 0.0]), np.array([C.round, up[-1]])]
    size = {n: np.ceil((b[1] - b[0]) / MM).astype(int) for n, b in box.items()}
    x, y = PAD, SHEET[1] - PAD
    at = {"front": (PAD, SHEET[1] - PAD - size["front"][1])}
    x = 2 * PAD + size["front"][0]
    at["back"] = (x, SHEET[1] - PAD - size["back"][1])
    x += PAD + size["back"][0]
    y = PAD
    for n in ("sleeve_l", "sleeve_r", "cuff_l", "cuff_r", "collar"):
        at[n] = (x, y)
        y += size[n][1] + PAD
    for n, (a, b) in at.items():
        assert a >= PAD and b >= PAD and a + size[n][0] + PAD <= SHEET[0] and b + size[n][1] + PAD <= SHEET[1], (n, a, b, size[n], SHEET)
        # (texel (a, b) is the box's upper left corner)
        out[n] = (box[n][0], (a, b, *size[n]))
    return out


def to_sheet(place, q):
    """flat places as places in the picture, 0..1, down"""
    lo, (a, b, w, h) = place
    return np.stack([(a + (q[:, 0] - lo[0]) / MM) / SHEET[0], (b + h - (q[:, 1] - lo[1]) / MM) / SHEET[1]], 1)


def robe(w):
    """the whole of it: a wardrobe.Made whose picture is its own"""
    fig, say = w.figs["m"], w.say
    pat, S, x = hung(fig, w.cache, say)
    C = Collar(pat)
    W, mv = bones(fig, S, x)
    soft = eased(x, S.tris, 9)
    say("    its weights")
    # ---- the near mesh
    a0, a1 = pat.neck_at
    half = (a1 - a0) / 2
    e = np.array(FRONT_NECK)
    e = np.concatenate([e, np.linspace(e[-1], half, max(1, int(round((half - e[-1]) / 0.018))) + 1)[1:]])
    e = np.concatenate([-e[::-1], e[1:]]) + half
    front = e / e[-1]
    N = Sewn(pat, NEAR_H, net=True, counts={("front", "hem"): COLS, ("back", "hem"): COLS, ("front", "neck"): front, ("back", "neck"): BACK_NECK,
                                            ("sleeve_l", "wrist"): 14, ("cuff_l", "wrist"): 14, ("sleeve_r", "wrist"): 14, ("cuff_r", "wrist"): 14})
    M, m = 0, np.zeros(N.n)
    for name in Pattern.PIECES:
        a, b, _, _ = N.at[name]
        where, k = S.look(name, N.q[a:b])
        up = sp.csr_matrix((np.ones(b - a), (N.id[a:b], np.arange(b - a))), shape=(N.n, b - a))
        M = M + up @ shares(where, k, S.n)
        m += np.bincount(N.id[a:b], minlength=N.n)
    M = sp.diags(1 / m) @ M
    p, nW, nM = M @ soft, M @ W, M @ mv
    sheet = places(pat, C)
    points, tris = [p], [N.tris]
    flat = [np.concatenate([to_sheet(sheet[n], N.q[N.at[n][0]: N.at[n][1]]) for n in Pattern.PIECES])]
    corner = [N.flat_tris]                      # (which flat point each triangle's corners are)
    kind = [np.zeros(len(N.tris), int)]         # 0 the cloth, 1 cloth turned in, 2 the collar
    WW, MM_ = [nW], [nM]
    n_points, n_flat = N.n, len(N.q)
    own = cloth.normals(p, N.tris)

    def strip(ids_top, pts, uv_top, uv_rows, weights, moves_, k, closed=False):
        """rows of new points hung on a row there already; faces keep the way round of (row above, along it)"""
        nonlocal n_points, n_flat
        rows = len(pts)
        c = len(ids_top)
        I = np.concatenate([np.asarray(ids_top)[None], n_points + np.arange(rows * c).reshape(rows, c)])
        J = n_flat + np.arange((rows + 1) * c).reshape(rows + 1, c)
        points.append(np.concatenate(pts))
        WW.append(np.concatenate(weights))
        MM_.append(np.concatenate(moves_))
        flat.append(np.concatenate([uv_top, *uv_rows]))
        T, F = [], []
        for r in range(rows):
            for i in range(c - 1):
                for t in (((r, i), (r + 1, i), (r + 1, i + 1)), ((r, i), (r + 1, i + 1), (r, i + 1))):
                    T.append([I[z] for z in t])
                    F.append([J[z] for z in t])
        tris.append(np.array(T))
        corner.append(np.array(F))
        kind.append(np.full(len(T), k))
        n_points += rows * c
        n_flat += (rows + 1) * c
        return I

    # the hem and the cuffs turned in: the cloth's edge has a thickness, and there's cloth behind it
    fine = cloth.normals(soft, S.tris)

    cloth_tree = cKDTree(p)

    def lip(names, edge, y0, sign):
        made_ = {}
        for name in names:
            j = N.rim[name, edge]
            j = j[np.argsort(N.q[j, 0])]
            q = N.q[j]
            across = q[:, 0] / (pat.width(y0) if name in ("front", "back") else 1.0)
            wide = lambda y: np.stack([across * (pat.width(y) if name in ("front", "back") else 1.0), np.full(len(q), y)], 1)
            where, k = S.look(name, wide(y0 + LIP - 0.004))
            deep = np.einsum("nk,nkc->nc", k, soft[where]) - np.einsum("nk,nkc->nc", k, fine[where]) * 0.0036
            ids = N.id[j]
            n_ = own[ids]
            tip = p[ids] - n_ * 0.0028
            # (the side seams' points are one from either side)
            for r, P in enumerate((tip, deep)):
                for i, z in enumerate(ids):
                    made_.setdefault((r, int(z)), []).append(P[i])
            made_[name] = (j, ids, q, wide)
        for name in names:
            j, ids, q, wide = made_[name]
            rows = [np.array([np.mean(made_[r, int(z)], 0) for z in ids]) for r in range(2)]
            # (what's turned in goes with the cloth it lies behind, not with the edge: a bent wrist pushed it out through the cuff)
            far_, near_ = cloth_tree.query(rows[1], 4)
            by = 1 / (far_ + 1e-4)[..., None]
            behind = lambda v: (v[near_] * by).sum(1) / by.sum(1)
            uv = lambda y: to_sheet(sheet[name], wide(y))
            strip(ids, rows, uv(y0), [uv(y0 - 0.0028), uv(y0 - LIP)], [nW[ids], behind(nW)], [nM[ids], behind(nM)], 1)

    lip(("front", "back"), "hem", HEM, 1)
    lip(("cuff_l",), "end", -CUFF, 1)
    lip(("cuff_r",), "end", -CUFF, 1)
    # the collar, a column for each of the neck's points
    at, ids = [], []
    for name in ("front", "back"):
        i, s = ring_at(pat, N, name)
        at.append(s)
        ids.append(N.id[i])
    at, ids = np.concatenate(at), np.concatenate(ids)
    ids, one = np.unique(ids, return_index=True)
    at = at[one]
    start_ = C.mid - OVER
    along_ = np.maximum(0, (at - start_ + 0.002) % C.round - 0.002)  # (the neck isn't quite the same either side)
    o = np.argsort(along_)
    ids, at, along_ = ids[o], at[o], along_[o]
    assert along_[0] < 1e-3, along_[:3]
    at[0], along_[0] = start_, 0.0
    ids, at, along_ = np.append(ids, ids[0]), np.append(at, at[0]), np.append(along_, C.round)
    rows = C.at(at)
    p[ids] = rows[0]
    points[0] = p
    body, faces_ = w.surface("body_m")
    skin = parts.tree(body, faces_)
    from wardrobe import body_nearest
    near = np.array([body_nearest(skin, body, faces_, q) for q in rows.reshape(-1, 3)]).reshape(len(rows), -1)
    bw = fig.w[near]
    bw = np.stack([ndimage.gaussian_filter1d(b[:-1], 2, axis=0, mode="wrap") for b in bw])
    bw = np.concatenate([bw, bw[:, :1]], 1)
    # (its foot goes with the robe it is sewn to and the skin it stands on, half and half; the robe's own neck edge too)
    foot = 0.5 * (nW[ids] + bw[0])
    nW[ids] = foot
    up = C.up()
    uvs = [to_sheet(sheet["collar"], np.stack([along_, u * C.low(at)], 1)) for u in up]
    # (its foot's points again, so that light breaks along the seam)
    I = strip(ids, [r for r in rows[1:]], uvs[0], uvs[1:], [foot * (1 - k) + b * k for k, b in zip(np.clip(up[1:] / up[2], 0, 1) * 0.8 + 0.2, bw[1:])], [nM[ids]] * (len(rows) - 1), 2)
    P3, T, F, K = np.concatenate(points), np.concatenate(tris), np.concatenate(corner), np.concatenate(kind)
    U, WW, MV = np.concatenate(flat), np.concatenate(WW), np.concatenate(MM_)
    WW = WW / WW.sum(1, keepdims=True)
    # (all wound the way the cloth is: outside out)
    d1, d2 = U[F[:, 1]] - U[F[:, 0]], U[F[:, 2]] - U[F[:, 0]]
    c = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
    F = np.where((c > 0)[:, None], F[:, [0, 2, 1]], F)
    T = np.where((c > 0)[:, None], T[:, [0, 2, 1]], T)
    # ---- the Part
    rest = fig.st.rest(P3, WW, fig.easy_mats)
    legs = WW[:, [i for i, n in enumerate(fig.skel.names) if n.startswith(("thigh", "calf"))]].sum(1)
    A = np.linalg.inv(np.einsum("nb,bij->nij", WW, fig.easy_mats[:, :3, :3]))
    moves_ = {k: np.einsum("nij,nj->ni", A, MV[:, 3 * i: 3 * i + 3]) for i, k in enumerate(SHAPES)}
    # one point per place, place in the picture and side of a sharp edge
    key, flat_at = {}, {}
    src, uv, side, tri = [], [], [], np.zeros_like(T)
    for t in range(len(T)):
        for c in range(3):
            g = (int(T[t, c]), int(round(U[F[t, c], 0] * SHEET[0] * 8)), int(round(U[F[t, c], 1] * SHEET[1] * 8)), int(K[t]))
            j = key.get(g)
            if j is None:
                j = key[g] = len(src)
                src.append(T[t, c])
                uv.append(U[F[t, c]])
                side.append(K[t])
            tri[t, c] = j
            flat_at[int(F[t, c])] = j
    src, uv, side = np.array(src), np.array(uv), np.array(side)
    P = Part("dishdasha", "m", rest[src], tri.tolist(), [uv[t] for t in tri], WW[src], TOP, "dishdasha", pose=P3[src], moves={k: v[src] for k, v in moves_.items()},
             flags=np.where(legs[src] > 0.02, FLAG_SKIRT, 0))
    where = np.full(len(src), -1)
    where[P.src] = np.arange(len(P.src))
    side = side[P.src]
    # ---- further off: every other row of the skirt, all its columns; the rest thinned
    net = np.zeros(len(P.p), bool)
    rows1 = []
    for g in N.nets:
        g = where[np.vectorize(flat_at.get)(g)]
        net[g] = True
        for r in range(0, ROWS, 2):
            for c in range(COLS):
                a, b, d, e = g[r, c], g[r, c + 1], g[r + 2, c + 1], g[r + 2, c]
                rows1 += [(a, b, d), (a, d, e)] if (r // 2 + c) % 2 == 0 else [(a, b, e), (b, d, e)]
    kinds = side[P.tris[:, 0]]
    skirt = net[P.tris].all(1)
    down = P.pose[P.tris][:, :, 1].max(1) < HEM + LIP + 0.02
    hem = (kinds == 1) & down
    # (turned in at one go, without the thickness of its edge)
    lip1 = []
    t_ = P.tris[hem]
    uv_y = P.uv[:, 1]
    top_, tip_, deep_ = (np.unique(t_[np.abs(uv_y[t_] - to_sheet(sheet["front"], np.array([[0, y]]))[0, 1]) < 1e-5]) for y in (HEM, HEM - 0.0028, HEM - LIP))
    o = lambda k: k[np.argsort(P.uv[k, 0])]
    top_, deep_ = o(top_), o(deep_)
    for i in range(len(top_) - 1):
        if i != COLS:
            lip1 += [(top_[i], deep_[i + 1], top_[i + 1]), (top_[i], deep_[i], deep_[i + 1])]
    turn = lambda t: (lambda d1, d2: d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0])(P.uv[t[:, 1]] - P.uv[t[:, 0]], P.uv[t[:, 2]] - P.uv[t[:, 0]])
    rows1, lip1 = (np.where((turn(t) > 0)[:, None], t[:, [0, 2, 1]], t) for t in (np.array(rows1), np.array(lip1)))
    n_all = P.shade(P.tris)
    upper = P.tris[~skirt & ~hem]

    def thinned(tris, most, slack, locked, care):
        """as few triangles as that, or a few less, whichever leaves none turned over in the picture"""
        tries = [parts.simplify(P.pose, tris, n_all, most - 2 * k, slack, locked, [c * by for c in care]) for k in range(12) for by in (1.0, 0.6, 1.6, 0.3)]
        return min(tries, key=lambda t: (turn(t) > 0.5 / SHEET[0] / SHEET[1]).sum())

    up1 = thinned(upper, MIDDLE - len(rows1) - len(lip1), 0.03, net, (0.35, 0.35, 0.35))
    far = thinned(np.concatenate([rows1, up1[side[up1[:, 0]] != 1]]), FAR, 0.12, None, (0.3, 0.3, 0.3))
    say("    turned over:", *[int((turn(l) > 0.5 / SHEET[0] / SHEET[1]).sum()) for l in (P.tris, up1, far)])
    P.lods = [P.tris, np.concatenate([rows1, lip1, up1]), far]
    say("    dishdasha", [len(l) for l in P.lods], "triangles; its skirt", ROWS, "rows of", 2 * COLS)
    low = parts.shade(P.pose, P.tris, np.unique(np.stack([P.place, side]), axis=1, return_inverse=True)[1].ravel())
    P.set_normals(low, fig.easy_mats)
    picture = pictures(P, low, pat, S, x, C, sheet, say)
    from wardrobe import Made
    # (between the collar's rounded ends the throat is seen: how far either side of the middle, and from what height)
    open_ = C.at(np.array([C.mid]))[-1, 0]
    return Made(P, "dishdasha", SHEET, extra=dict(own=dict(size=SHEET, metres=MM, planes=picture), throat=(0.030, float(open_[1]) - 0.010)))


MIDDLE, FAR = 1740, 460


def pictures(P, low, pat, S, x, C, sheet, say):
    """the robe's picture: how its surface leans across and down (as a normal map's x and y), and how light it is"""
    W, H = SHEET
    planes = np.full((3, H, W), 0.5, np.float32)
    done = np.zeros((H, W), bool)
    n = cloth.normals(x, S.tris)
    sky = parts.occlusion(x, n, [parts.tree(x, S.tris.tolist())], rays=24, reach=0.085, lift=0.003)
    M = cloth.neighbours(S.n, S.tris)
    bent = ((M @ x - x) * n).sum(1) * 4 / FINE ** 2   # (1/m: more than 0 in the hollow of a fold)
    bent[np.unique(np.concatenate([S.id[i] for (_, e), i in S.rim.items() if e in ("hem", "neck", "end")]))] = 0
    near_, wide_ = cloth.smooth(bent, M, 2, 0.6), cloth.smooth(bent, M, 25, 0.6)
    sky = cloth.smooth(sky, M, 3, 0.5)
    dark = np.clip(near_ / 70, 0, 1) * 0.22 + np.clip(wide_ / 22, 0, 1) * 0.16
    ridge = np.clip(-near_ / 70, 0, 1) * 0.05
    light = (0.38 + 0.62 * np.clip(sky * 1.06, 0, 1)) * (1 - dark + ridge)
    PAD = 10
    for name, (lo, (a, b, w, h)) in sheet.items():
        a, b, w, h = int(a) - PAD, int(b) - PAD, int(w) + 2 * PAD, int(h) + 2 * PAD
        D = Drawing(lo - PAD * MM, w, h)
        local = lambda q: np.stack([(q[:, 0] - D.x[0]) / MM + 0.5, h - (q[:, 1] - D.y[-1]) / MM - 0.5], 1) / [w, h]
        # the cloth as it fell
        if name == "collar":
            s = np.linspace(0, C.round, 260)
            G = C.curve(C.mid - OVER + s, 44)
            du, dv = np.gradient(G, axis=1), np.gradient(G, axis=0)
            fn = bake.unit(np.cross(du, dv)).reshape(-1, 3)
            up = np.linspace(0, C.up()[-1], 44)
            q = np.stack([np.tile(s, 44), np.outer(up, C.low(C.mid - OVER + s)).ravel()], 1)
            g = np.arange(len(q)).reshape(44, -1)
            t = np.concatenate([np.stack([g[:-1, :-1], g[:-1, 1:], g[1:, 1:]], -1).reshape(-1, 3), np.stack([g[:-1, :-1], g[1:, 1:], g[1:, :-1]], -1).reshape(-1, 3)])
            top = C.up()[3]
            v = q[:, 1] / C.low(C.mid - OVER + q[:, 0])
            fl = (1 - 0.22 * np.exp(-v / 0.007)) * (1 - 0.26 * robes.smoothstep(top + 0.001, top + 0.006, v))
            # (where it stands on the robe, its own dark is under it)
        else:
            i0, i1, t0, t1 = S.at[name]
            q, t, ids = S.q[i0:i1], S.flat_tris[t0:t1] - i0, S.id[i0:i1]
            fn, fl = n[ids], light[ids]
        nf, lit, m1 = bake.raster(local(q), t, (w, h), fn, fl[:, None])
        # the mesh it is laid on, with its own light taken off
        px = P.uv * [W, H] - [a, b]
        mid = px[P.tris].mean(1)
        T = P.tris[((mid > 0) & (mid < [w, h])).all(1)]
        t3, b3 = bake.tangents(P.pose, px, T)
        k = np.arange(3 * len(T)).reshape(-1, 3)
        nc, tt, bb, m2 = bake.raster(px[T].reshape(-1, 2) / [w, h], k, (w, h), low[T].reshape(-1, 3), np.repeat(bake.unit(t3), 3, 0), np.repeat(bake.unit(b3), 3, 0))
        nc, nf = bake.unit(nc), bake.unit(nf)
        t_ = bake.unit(tt - nc * (tt * nc).sum(-1, keepdims=True))
        b_ = bake.unit(bb - nc * (bb * nc).sum(-1, keepdims=True))
        z = np.maximum(0.3, (nf * nc).sum(-1))
        xy = np.stack([(nf * t_).sum(-1) / z, (nf * b_).sum(-1) / z], -1)
        m = m1 & m2
        xy = bake.fill(np.where(m[..., None], xy, 0), m)
        xy = np.stack([ndimage.gaussian_filter(xy[..., i], 0.8) for i in range(2)], -1)
        lit = bake.fill(np.where(m1, lit[..., 0], 1.0), m1)
        if name in ("front", "back"):
            # (the finest folds, which the mesh hasn't: a little deeper than they fell, or they are lost in the sun.
            # They fall straight: how a skirt leans down its length is the mesh's to say)
            xy[..., 0] *= 1.35
            xy[..., 1] *= 1 - 0.6 * (1 - robes.smoothstep(HIPS - 0.05, HIPS + 0.08, D.Y))
        if name.startswith("sleeve"):
            # (a sleeve falls into a few deep hollows, as if it were rubber: what crisp cloth does there instead is
            # drawn, below, and of the hollows less is left the deeper they are)
            deep = ndimage.gaussian_filter(np.linalg.norm(xy, axis=-1), 9)[..., None]
            rim = np.concatenate([along(l, np.linspace(0, 1, 200)) for e_, l in pat.edges[name]])
            k = robes.smoothstep(0.008, 0.045, cKDTree(rim).query(D.P)[0].reshape(h, w))
            xy *= 1 - k[..., None] * (1 - 0.62 / (1 + (deep / 0.22) ** 2) ** 0.5)
            lit = lit * (1 - k) + k * (1 - 0.42 * (1 - lit) / (1 + np.clip(1 - lit, 0, 1) * 1.2))
        pit = [along(l, np.linspace(0, 1, 200)) for e_, l in pat.edges[name] if e_.strip("-") in ("arm", "cap1", "cap2")] if name in ("front", "back", "sleeve_l", "sleeve_r") else []
        if pit:
            # (the cloth pressed together under a hanging arm: nobody sees it till the arm's lifted, and then it isn't
            # pressed together. Its dark and its folds, drawn, were a tear in the armpit of whoever held up a phone)
            low_ = np.concatenate(pit)
            low_ = low_[low_[:, 1] < low_[:, 1].min() + 0.72 * np.ptp(low_[:, 1])]
            k = 1 - robes.smoothstep(0.035, 0.105, cKDTree(low_).query(D.P)[0].reshape(h, w))
            xy *= 1 - 0.92 * k[..., None]
            lit = lit + k * 0.85 * np.maximum(0, 0.95 - lit)
        if name in ("front", "back", "sleeve_l", "sleeve_r"):
            D.height += rumple(pat, name, D)
            worn = creases(pat, name, D)
        else:
            worn = 0.0
        if name in ("front", "back"):
            turned = D.Y < HEM - 0.001
            xy[turned] = 0
        elif name.startswith("cuff"):
            turned = D.Y < -CUFF - 0.001
            xy[turned] = 0
        else:
            turned = np.zeros((h, w), bool)
        lit = np.where(turned, 0.72, lit)
        # what is sewn and laid on it
        draw_collar(C, D) if name == "collar" else draw(pat, name, D)
        if pit:
            # (nor is the seam drawn right at the armpit, where a finger's breadth of cloth opens out to a hand's)
            ends = np.array([[l[0], l[-1]][int(l[-1][1] < l[0][1])] for l in pit])
            k = robes.smoothstep(0.025, 0.075, cKDTree(ends).query(D.P)[0].reshape(h, w))
            D.height *= k
            D.tone = 1 - k * (1 - D.tone)
            worn = worn * k
        hollow = np.clip((ndimage.gaussian_filter(D.height, 3.0) - D.height) / 0.0005, -0.5, 1) * 0.14
        gy, gx = np.gradient(D.height + worn, MM)
        xy += np.stack([-gx, -gy], -1)
        steep = np.linalg.norm(xy, axis=-1, keepdims=True)
        xy *= np.tanh(steep / 1.3) * 1.3 / np.maximum(steep, 1e-6)
        shade = lit * D.tone * (1 - hollow) * BRIGHT
        s_ = np.s_[b: b + h, a: a + w]
        e = bake.encode_normal(xy)
        on = ndimage.binary_dilation(m2, iterations=PAD - 1)
        for k, z_ in enumerate((e[..., 0], e[..., 1], np.clip(shade, 0, 1))):
            planes[k][s_] = np.where(on, z_, planes[k][s_])
        done[s_] |= on
        say("      drawn:", name)
    near = ndimage.distance_transform_edt(~done, return_distances=False, return_indices=True)
    return np.stack([k[tuple(near)] for k in planes])


BRIGHT = 0.86               # what one flat layer comes to in the picture, so that what stands up can be lighter


# ---------------------------------------------------------------- once everything is made: worn with the rest

def in_pose(fig, P, shape=None):
    """a piece's points as they stand easy, on one of the bodies"""
    M = np.einsum("nb,bij->nij", P.W, fig.easy_mats)
    x = P.p + (P.moves[shape] if shape else 0)
    return np.einsum("nij,nj->ni", M[:, :3, :3], x) + M[:, :3, 3], M[:, :3, :3]


def spread(d, M, less, rings=1):
    """at least as much as d everywhere, evenly about it (`rings` of points round) and falling off from there"""
    A = M.tocoo()
    e = d.copy()
    for _ in range(rings):
        w = e.copy()
        np.maximum.at(w, A.row, e[A.col])
        e = w
    # (the mean of what is all at least that much is too)
    for _ in range(rings):
        e = 0.5 * (e + M @ e)
    d = np.maximum(d, e)
    e = d.copy()
    for _ in range(60):
        e = np.maximum(d, less * (M @ e))
    return e


def shares_of(tri, p, q):
    """a triangle's three points as shares of a place on it"""
    a, b, c = p[tri]
    v0, v1, v2 = b - a, c - a, q - a
    d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
    den = max(1e-16, d00 * d11 - d01 * d01)
    y, z = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
    k = np.clip([1 - y - z, y, z], 0, 1)
    return k / k.sum()


def finish(fig, P, ghutra, skin, say):
    """The robe as it is worn, whatever was made first: its back inside the ghutra that hangs over it, moving
    with it from one body to another and from one step to the next; its cuffs clear of every body's hands; its
    corners lit from the side they face; and its back drawn before its front (the camera follows the player: what's
    hidden needn't be shaded first). Changes P."""
    n = len(P.p)
    x0, turned = in_pose(fig, P)
    lit = bake.unit(np.einsum("nij,nj->ni", turned, P.n))
    low0 = parts.shade(x0, P.tris, P.place)
    places = P.place.max() + 1
    one = np.zeros(places, int)
    one[P.place] = np.arange(n)
    T = P.place[P.tris]
    M = cloth.neighbours(places, T)
    at = lambda v: v[P.place]
    # ---- under the ghutra's back
    G = ghutra
    tied, much = parts.bind_to(copy.copy(G), skin).bind
    gmove = {k: np.einsum("nk,nkc->nc", much, skin.moves[k][tied]) for k in SHAPES}
    g0, _ = in_pose(fig, G)
    X = x0[one]
    trees = [parts.tree(g0, l.tolist()) for l in G.lods[:2]]
    hang = np.zeros((places, G.W.shape[1]))
    move = {k: np.zeros((places, 3)) for k in SHAPES}
    under = np.zeros(places)
    normal = low0[one]
    behind = X[:, 2] < 0.0
    # (seen from straight behind, and from either side of that: over the shoulders it turns down)
    WAYS = [np.array([np.sin(a), 0, -np.cos(a)]) for a in (0.0, 0.5, -0.5)]
    FROM, NEAR = 0.30, 0.022

    def over(way, l, p):
        """where the ghutra lies over a point, from there: (its face, the place, how far outside it the point is)"""
        h = trees[l].ray_cast((p + way * FROM).tolist(), (-way).tolist(), FROM + 0.12)
        if h[0] is None or abs(np.array(h[1]) @ way) < 0.35:
            return None
        out = h[3] - FROM
        return (h[2], np.array(h[0]), out) if out < NEAR else None

    def region(way):
        q = X[:, 1]
        return np.nonzero(behind & (q > 1.0) & (q < 1.47) & (np.abs(X[:, 0]) < 0.25) & (normal @ way > 0.3))[0]

    out = 0
    for way in WAYS:
        for i in region(way):
            h = over(way, 0, X[i])
            if h is None:
                continue
            out += h[2] > 0
            if not under[i]:
                tri = G.lods[0][h[0]]
                k = shares_of(tri, g0, h[1])
                hang[i] = k @ G.W[tri]
                for s in SHAPES:
                    move[s][i] = k @ gmove[s][tri]
                under[i] = 1
    on = under > 0
    # (as the ghutra moves, so what's under it does, and what's near that partly; but cloth on the arm stays with the
    # arm: held by the back as the ghutra is there, it stood off a lowered shoulder as a flap, on whoever wears a robe)
    mine = P.W[one][:, [i for i, b in enumerate(fig.skel.names) if b.startswith(("upperarm", "lowerarm"))]].sum(1)
    k = (spread(under, M, 0.9) * (1 - robes.smoothstep(0.10, 0.35, mine)))[:, None]
    def carried(v):
        """what the ghutra does there, and further out what it does at its edge"""
        v = np.where(on[:, None], v, 0)
        a, w = v.copy(), under.copy()
        for _ in range(60):
            a2, w2 = M @ a, M @ w
            a, w = np.where(on[:, None], v, a2), np.where(on, 1.0, w2)
        return a / np.maximum(w, 1e-9)[:, None]
    W = P.W[one] * (1 - k) + carried(hang) * k
    W /= W.sum(1, keepdims=True)
    P.W = at(W)
    for s in SHAPES:
        P.moves[s] = at(P.moves[s][one] * (1 - k) + carried(move[s]) * k)
    say("    under the ghutra:", int(on.sum()), "places, outside it", int(out))
    GAP = 0.005
    # (more by the arms: hanging, they bring what is under them in below its edge)
    arm = 0.010 * robes.smoothstep(0.12, 0.17, np.abs(X[:, 0]))
    # (not the skirt, the collar, the chest or the lower arms; the small of the back goes with it)
    near_ = robes.smoothstep(0.86, 1.09, X[:, 1]) * (1 - robes.smoothstep(1.44, 1.485, X[:, 1])) * (1 - robes.smoothstep(0.0, 0.06, X[:, 2])) * (1 - robes.smoothstep(0.25, 0.32, np.abs(X[:, 0])))
    # (well inside the ghutra's edge the robe isn't drawn at all (pack.covers), and may lie as it fell)
    seen = ~on
    for _ in range(8):
        seen = seen | (M @ seen.astype(float) > 0)
    for way in WAYS:
        push = np.zeros(places)
        for i in region(way):
            for l in range(2 if seen[i] else 0):
                h = over(way, l, X[i])
                if h is not None:
                    push[i] = max(push[i], h[2] + GAP + arm[i])
        lies = [np.unique(l[(g0[l].mean(1)[:, 2] < 0.0) & (g0[l].mean(1)[:, 1] < 1.47) & (parts.shade(g0, G.lods[0], G.place)[l].mean(1) @ way > 0.35)]) for l in G.lods[:2]]
        worst = 0.0
        for _ in range(12):
            e = spread(push, M, 0.93, 3) * near_
            worst = 0.0
            # (and between its points: a fold of the ghutra dips in there)
            for l, ids in enumerate(lies):
                tri = P.place[P.lods[l]]
                t = parts.tree(X - np.outer(e, way), tri.tolist())
                for q in g0[ids]:
                    h = t.ray_cast((q + way * NEAR).tolist(), (-way).tolist(), NEAR + GAP * 0.7)
                    if h[0] is None or not seen[tri[h[2]]].any() or not (normal[tri[h[2]]] @ way > 0.1).all():
                        continue
                    by = NEAR + GAP * 0.7 - h[3]
                    if by > 0.0002:
                        worst = max(worst, by)
                        push[tri[h[2]]] = np.maximum(push[tri[h[2]]], e[tri[h[2]]] + by)
            if worst < 0.0005:
                break
        e = spread(push, M, 0.93, 3) * near_
        X = X - np.outer(e, way)
        say("      brought in by up to %.1f mm; still short of it by %.1f" % (1000 * e.max(), 1000 * worst))
    # ---- the cuffs, clear of the hands
    bone = lambda s: fig.skel.names.index(s)
    R = np.einsum("nb,bij->nij", W, fig.easy_mats)
    inv = np.linalg.inv(R[:, :3, :3])
    rest = np.einsum("nij,nj->ni", inv, X - R[:, :3, 3])
    moves = {s: P.moves[s][one] for s in SHAPES}
    hand0 = [np.array([t for t in skin.lods[0] if (skin.W[t][:, bone(f"hand_{s}")] + skin.W[t][:, bone(f"lowerarm_{s}")]).min() > 0.02]) for s in "lr"]
    for i, s in enumerate("lr"):
        wrist, elbow = fig.at("hand_" + s), fig.at("lowerarm_" + s)
        axis = (wrist - elbow) / np.linalg.norm(wrist - elbow)
        d = (X - wrist) @ axis
        ring = np.nonzero((W[:, [bone(f"hand_{s}"), bone(f"lowerarm_{s}")]].sum(1) > 0.5) & (d > -0.055) & (np.linalg.norm(X - wrist - np.outer(d, axis), axis=1) < 0.075) & (np.abs(d) < 0.055))[0]
        # (how far down an arm a crumpled sleeve comes to rest is chance: both end just short of where the hand begins)
        by = -0.010 - d[ring].max()
        say(f"    cuff {s}: ends {1000 * d[ring].max():.0f} mm past the wrist, brought to -10")
        arm = W[:, [bone(f"hand_{s}"), bone(f"lowerarm_{s}")]].sum(1) > 0.3
        slide = axis * (np.where(arm, robes.smoothstep(-0.20, -0.05, d), 0) * by)[:, None]
        X, rest = X + slide, rest + np.einsum("nij,nj->ni", inv, slide)
        d = (X - wrist) @ axis
        base = np.zeros((places, 3))
        for shape in (None, *SHAPES):
            q, _ = in_pose(fig, skin, shape)
            c = np.einsum("nij,nj->ni", R[:, :3, :3], rest + (moves[shape] if shape else 0)) + R[:, :3, 3]
            t = parts.tree(q, hand0[i].tolist())
            need = np.zeros(places)
            for j in ring:
                o = c[j] - wrist
                o = o - (o @ axis) * axis
                far = np.linalg.norm(o)
                o /= far
                # the skin's farthest out there and a little further down the hand
                r_ = 0.0
                for down in (0.0, 0.004):
                    h = t.ray_cast((c[j] + axis * down * (d[j] > -0.012) + o * (0.09 - far)).tolist(), (-o).tolist(), 0.09)
                    if h[0] is not None:
                        r_ = max(r_, 0.09 - h[3])
                need[j] = max(0.0, r_ + (0.0095 if normal[j] @ o > 0 else 0.0065) - far)  # (its turned-in edge lies inside it)
            e = spread(need, M, 0.90)
            e[np.setdiff1d(np.arange(places), np.nonzero(np.abs(d) < 0.10)[0])] = 0
            o = c - wrist - np.outer((c - wrist) @ axis, axis)
            o /= np.maximum(1e-6, np.linalg.norm(o, axis=1, keepdims=True))
            by = np.einsum("nij,nj->ni", inv, o * e[:, None])
            if e.max() > 0:
                say(f"      {shape or 'plain'}: let out by up to {1000 * e.max():.1f} mm")
            if shape is None:
                rest = rest + by
                X = X + o * e[:, None]
            else:
                moves[shape] = moves[shape] + by
    P.p, P.pose = at(rest), at(X)
    P.moves = {s: at(v) for s, v in moves.items()}
    # ---- its light: as it was, turned as far as the cloth was
    lit = bake.unit(lit + parts.shade(P.pose, P.tris, P.place) - low0)
    P.set_normals(lit, fig.easy_mats)
    # thinned, a triangle may look another way than its corners do, and so may one crumpled in the
    # armpit: such a corner gets a point of its own
    new, light, new_of = [], [], {}
    for l, least in ((0, 0.0), (1, 0.12), (2, 0.12)):
        t = P.lods[l] = P.lods[l].copy()
        f = bake.unit(np.cross(P.p[t[:, 1]] - P.p[t[:, 0]], P.p[t[:, 2]] - P.p[t[:, 0]]))
        bad = (np.einsum("tkc,tc->tk", P.n[t], f) < least) & ((l > 0) | (P.pose[t][:, :, 1] > 1.1))
        for i, c in np.argwhere(bad):
            v = t[i, c]
            m = bake.unit(f[(bad & (t == v)).any(1)].sum(0)[None])[0]
            m = m if m @ f[i] > 0.2 else f[i]
            key = (l, int(v), *np.round(m, 2))
            if key not in new_of:
                new_of[key] = n + len(new)
                new.append(v)
                light.append(m)
            t[i, c] = new_of[key]
            bad[i, c] = False
    say("    corners of their own:", len(new))
    if new:
        for a in ("p", "uv", "W", "slot", "flags", "pose", "place", "src"):
            v = getattr(P, a)
            setattr(P, a, np.concatenate([v, v[new]]))
        P.moves = {s: np.concatenate([v, v[new]]) for s, v in P.moves.items()}
        P.n = np.concatenate([P.n, np.array(light, dtype=P.n.dtype)])
    # ---- the back first
    for i, t in enumerate(P.lods):
        behind = P.pose[t][:, :, 2].mean(1) < 0.026
        P.lods[i] = np.concatenate([t[behind], t[~behind]])
    P.tris = P.lods[0]
    return P
