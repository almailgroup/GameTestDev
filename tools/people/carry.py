"""What people wear on them and carry: a watch, a ring, a lanyard with its card, a bag across the body, a backpack, a
woman's bag on her shoulder, prayer beads (misbaha) wound round the hand, a tool belt. Each is made on the wearer's
own body: a strap is laid on the outside of whatever is worn under it (the body and the tops of that sex), a watch
goes round the wrist it is on, beads round the hand itself. Nothing is put loose in a hand here: what a hand takes
up and puts away (a phone, a shopping bag, a cup) is drawn by the crowd (playground/crowd/Carried.ts), which knows
what the hand is doing; a thing welded into it would be held through a handshake and at the wheel.

Each is modelled three times over, once for each distance (the tuples of three in every maker: near, middle, far),
because small hard things can't be thinned: near a few hundred triangles at most, in the middle distance (a phone's
nearest) a few dozen, far off a bag's box or nothing (tests/wardrobe.test.ts holds them to it).

One small picture does them all (TONES): the thing's own colour, its dark, its metal, a screen's black, a card's white."""
import numpy as np

import bake
import parts
from specs import Mesh

NEAR, MID, FAR = 0, 1, 2

# the shared picture: five plain tones in a row; what is drawn with which (as a share of the slot's colour)
TONES = dict(body=1.0, dark=0.32, metal=1.75, screen=0.07, light=1.8)
SIZE = (80, 16)
UV = {k: ((i + 0.5) / len(TONES), 0.5) for i, k in enumerate(TONES)}
# the tops a strap may lie on (it is made to clear them all, so it is a little off the thinnest)
UNDER = {"m": ("tshirt_m", "polo_m", "shirt_m", "sweater_m"), "f": ("tshirt_f", "blouse_f", "tunic_f")}
# and what a tool belt goes round: a workman's shirt or his coverall (never a loose vest: it would hang over the belt)
BELTED = ("tshirt_m", "polo_m", "shirt_m", "coverall_m")

def joint(fig, name):
    i = fig.skel.names.index(name)
    return (fig.easy_mats[i] @ np.append(fig.skel.p[i], 1))[:3]


def unit(v):
    return v / max(1e-9, np.linalg.norm(v))


class Outside:
    """the outside of a dressed trunk (no arms): the body and the tops, to lay straps on"""

    def __init__(self, w, sex, tops=None):
        fig = w.figs[sex]
        body, tris = w.surface("body_" + sex)
        keep = [q for q in tris if fig.arm[list(q)].max() < 0.35]
        self.trees = [parts.tree(body, keep)]
        for n in UNDER[sex] if tops is None else tops:
            P = w.finished(n).part
            arm = P.W[:, [i for i, b in enumerate(fig.skel.names) if b.startswith(("upperarm", "lowerarm", "hand"))]].sum(1)
            t = P.lods[0]
            self.trees.append(parts.tree(P.pose, t[arm[t].max(1) < 0.35]))
        self.whole = parts.tree(body, tris)

    def far(self, o, d, reach=0.6, trees=None):
        """how far out from o along d the outermost of them is (None: nothing that way)"""
        o, d = np.asarray(o, float), unit(np.asarray(d, float))
        best = None
        for t in self.trees if trees is None else trees:
            h = t.ray_cast((o + d * reach).tolist(), (-d).tolist(), reach)
            if h[3] is not None and (best is None or reach - h[3] > best):
                best = reach - h[3]
        return best

    def lay(self, o, dirs, off, smooth=1.2, closed=True):
        """points lying `off` outside it, looked for from o along each of dirs"""
        from scipy import ndimage
        r = np.array([self.far(o, d) or np.nan for d in dirs])
        ok = ~np.isnan(r)
        r = np.interp(np.arange(len(r)), np.nonzero(ok)[0], r[ok])
        r = np.maximum(r, ndimage.gaussian_filter1d(r, smooth, mode="wrap" if closed else "nearest"))
        return o + np.array([unit(d) for d in dirs]) * (r + off)[:, None]


class Shape(Mesh):
    """a thing at one distance: its faces, each of one tone; and which part of it each point is (`now` as it's added)"""

    def __init__(self):
        super().__init__()
        self.tag, self.now = [], 0

    def add(self, pts):
        at = super().add(pts)
        self.tag += [self.now] * (self.n - at)
        return at


def band(M, path, out, wide, thick, closed, tone="body", solid=True):
    """a strap along path, lying flat: `out` is the way it faces at each point. solid: with its two edges (near);
    else its face alone"""
    d = np.gradient(path, axis=0) if not closed else (np.roll(path, -1, 0) - np.roll(path, 1, 0))
    d /= np.maximum(1e-9, np.linalg.norm(d, axis=1, keepdims=True))
    out = out - (out * d).sum(1, keepdims=True) * d
    out /= np.maximum(1e-9, np.linalg.norm(out, axis=1, keepdims=True))
    across = np.cross(d, out) * (wide / 2)
    up = out * thick
    M.strip(path + across + up, path - across + up, out, closed, UV[tone])
    if solid:
        M.strip(path + across, path + across + up, across, closed, UV[tone])
        M.strip(path - across + up, path - across, -across, closed, UV[tone])


def pillow(M, c, ax, tone="body", n=(10, 7), square=0.45):
    """a soft box: middle c, ax: its three half sizes as vectors (3, 3). n: faces round and from end to end (the
    ends along the third); square: 1 a ball, towards 0 a box"""
    ax = np.asarray(ax, float)
    u = np.linspace(-np.pi, np.pi, n[0] + 1)[:-1]
    v = np.linspace(-np.pi / 2, np.pi / 2, n[1] + 1)
    sq = lambda x: np.sign(x) * np.abs(x) ** square
    P = np.array([[c + sq(np.cos(a) * np.cos(b)) * ax[0] + sq(np.sin(a) * np.cos(b)) * ax[1] + sq(np.sin(b)) * ax[2] for b in v[1:-1]] for a in u]).reshape(-1, 3)
    m = n[1] - 1
    at = M.add(np.concatenate([P, [c - ax[2], c + ax[2]]]))
    lo, hi = at + len(P), at + len(P) + 1
    for i in range(n[0]):
        j = (i + 1) % n[0]
        for k in range(m - 1):
            q = [at + i * m + k, at + j * m + k, at + j * m + k + 1, at + i * m + k + 1]
            M.face(q, np.concatenate(M.V[-1:])[np.array(q) - at].mean(0) - c, UV[tone])
        M.face([lo, at + j * m, at + i * m], -ax[2], UV[tone])
        M.face([hi, at + i * m + m - 1, at + j * m + m - 1], ax[2], UV[tone])


def box(M, c, ax, tone="body"):
    """a plain box (far off): twelve triangles"""
    ax = np.asarray(ax, float)
    k = np.array([[i, j, l] for i in (-1, 1) for j in (-1, 1) for l in (-1, 1)])
    at = M.add(c + k @ ax)
    for f, out in (((0, 1, 3, 2), -ax[0]), ((4, 6, 7, 5), ax[0]), ((0, 4, 5, 1), -ax[1]), ((2, 3, 7, 6), ax[1]), ((0, 2, 6, 4), -ax[2]), ((1, 5, 7, 3), ax[2])):
        M.face([at + i for i in f], out, UV[tone])


def finish(w, shapes, name, sex, weigh, slot):
    """the piece, from its three shapes (one may be None: nothing drawn at that distance). weigh(points, tags): bones' weights"""
    from wardrobe import Made
    fig = w.figs[sex]
    V, F, U, of, tag = [], [], [], [], []
    for k, M in enumerate(shapes):
        if M is None:
            continue
        v, f, u = M.done()
        F += [[i + sum(map(len, V)) for i in q] for q in f]
        V.append(v)
        U += u
        of += [k] * sum(len(q) - 2 for q in f)
        tag += M.tag
    V, of = np.concatenate(V), np.array(of)
    W = weigh(V, np.array(tag))
    P = parts.Part(name, sex, fig.st.rest(V, W, fig.easy_mats), F, U, W, slot, "carry", pose=V)
    P.lods = [P.tris[of == k] for k in range(3)]
    # (nothing drawn at a distance: one triangle of no size, so that the piece has every level)
    P.lods = [l if len(l) else np.repeat(P.lods[1][:1, :1], 3, 1) for l in P.lods]
    n = np.zeros_like(P.pose)
    for l in P.lods:
        on = np.unique(l)
        n[on] = P.shade(l)[on]
    P.set_normals(n, fig.easy_mats)
    P.bound = True
    w.say("   ", name, [len(l) if np.ptp(l) else 0 for l in P.lods], "triangles")
    c = np.zeros((SIZE[1], SIZE[0], 3))
    for i, k in enumerate(TONES.values()):
        c[:, i * 16: (i + 1) * 16] = float(bake.srgb(np.array(min(1.0, bake.NEUTRAL * k))))
    return Made(P, "carry", SIZE, c)


def rigid(fig, bone):
    def weigh(V, tag):
        W = np.zeros((len(V), len(fig.skel.names)))
        W[:, fig.bone(bone)] = 1
        return W
    return weigh


def of_skin(fig, pts, k=6):
    """weights for points that go with the skin under them"""
    from scipy.spatial import cKDTree
    body = fig.easy[:len(fig.under)]
    far, at = cKDTree(body).query(pts, k=k)
    near = 1 / (far + 0.01) ** 2
    W = (fig.w[:len(fig.under)][at] * near[..., None]).sum(1) / near.sum(1)[:, None]
    arm = np.array([b.startswith(("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky")) for b in fig.skel.names])
    W[:, arm] = 0
    W[:, fig.bone("spine_03")] += 1e-6
    return W / W.sum(1, keepdims=True)


def hand_frame(fig, s):
    """the hand as the body stands easy: its wrist, the way the fingers point, out of the palm, towards the thumb"""
    i = fig.skel.names.index("hand" + s)
    M = fig.easy_mats[i][:3, :3] @ np.asarray(fig.skel.R[i])[:3, :3]
    k = 1 if s == "_l" else -1
    return joint(fig, "hand" + s), M[:, 1], M[:, 0] * k, M[:, 2]


# ------------------------------------------------------------------------------------------- on the wrist, on a finger

# where a watch is: how far from the elbow to the wrist's joint. Right at the wrist, clear of a dishdasha's, a kameez's and
# an abaya's cuff (which end 1.2 to 1.6 cm short of the joint). A shirt's, a suit's and a coverall's cuffs come down over
# it: with those none is worn (look.ts)
WRIST = {"m": 1.0, "f": 1.0}


def watch(w, sex):
    """a wristwatch on the left wrist: its strap round the arm at the hand, its case on the back of the wrist"""
    fig = w.figs[sex]
    O = Outside(w, sex, ())
    e, h = joint(fig, "lowerarm_l"), joint(fig, "hand_l")
    ax = unit(h - e)
    c = e + (h - e) * WRIST[sex]
    _, along, palm, thumb = hand_frame(fig, "_l")
    back = unit(-palm - np.dot(-palm, ax) * ax)
    side = np.cross(ax, back)
    big = 1.0 if sex == "m" else 0.72

    def shape(lv):
        n = (14, 6)[lv]
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        dirs = np.cos(a)[:, None] * back + np.sin(a)[:, None] * side
        ring = np.array([c + d * ((O.far(c, d, 0.12, [O.whole]) or 0.028) + 0.0012) for d in dirs])
        M = Shape()
        band(M, ring, dirs, 0.020 * big, 0.0024, True, "body", solid=lv == NEAR)
        # the case: a low drum on the back of the wrist, its glass a little sunk
        top = ring[0] + back * 0.0012
        # (no wider than fits between the cuff and the hand)
        r, tall, m = 0.0172 * big, 0.0075, (22, 8)[lv]
        k = np.linspace(0, 2 * np.pi, m, endpoint=False)
        way = lambda k: np.cos(k)[:, None] * ax + np.sin(k)[:, None] * side
        rim = lambda rr, up: top + back * up + way(k) * rr
        out = way(k)
        dial, marks = ("screen", "light") if sex == "m" else ("light", "dark")
        if lv == NEAR:
            M.strip(rim(r, -0.001), rim(r, tall * 0.75), out, True, UV["metal"])
            M.strip(rim(r, tall * 0.75), rim(r * 0.84, tall), out + back, True, UV["metal"])
            face = tall - 0.0008
            M.fan(rim(r * 0.84, face), top + back * face, back, UV[dial])

            # twelve hours and two hands, at ten past ten
            def bar(angle, r0, r1, wide, up):
                d, across = way(np.array([angle]))[0], way(np.array([angle + np.pi / 2]))[0] * wide * big / 2
                o = top + back * (face + up)
                i = M.add(np.array([o + d * r0 * r - across, o + d * r0 * r + across, o + d * r1 * r + across, o + d * r1 * r - across]))
                M.face([i, i + 1, i + 2, i + 3], back, UV[marks])
            for i in range(12):
                bar(i * np.pi / 6, 0.60 if i % 3 == 0 else 0.67, 0.78, 0.0011 if i % 3 == 0 else 0.0007, 0.0002)
            bar(np.radians(-55), -0.08, 0.42, 0.0013, 0.0003)
            bar(np.radians(60), -0.08, 0.66, 0.0009, 0.0004)
        else:
            M.strip(rim(r, -0.001), rim(r, tall), out, True, UV["metal"])
            M.fan(rim(r, tall), top + back * tall, back, UV[dial])
        return M
    return finish(w, [shape(NEAR), shape(MID), None], "watch_" + sex, sex, rigid(fig, "lowerarm_l"), parts.GEAR)


def ring(w, sex):
    """a plain band on the right hand's ring finger"""
    fig = w.figs[sex]
    O = Outside(w, sex, ())
    a_, b_ = joint(fig, "ring_01_r"), joint(fig, "ring_02_r")
    ax = unit(b_ - a_)
    c = a_ + (b_ - a_) * 0.45
    u = unit(np.cross(ax, [0, 1.0, 0]))
    v = np.cross(ax, u)

    def shape(lv):
        a = np.linspace(0, 2 * np.pi, (10, 5)[lv], endpoint=False)
        dirs = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v
        pts = np.array([c + d * (min(O.far(c, d, 0.05, [O.whole]) or 0.009, 0.012) + 0.0004) for d in dirs])
        M = Shape()
        band(M, pts, dirs, 0.0042, 0.0014, True, "metal", solid=lv == NEAR)
        return M
    return finish(w, [shape(NEAR), shape(MID), None], "ring_" + sex, sex, rigid(fig, "ring_01_r"), parts.GEAR)


# ------------------------------------------------------------------------------------------- on the trunk

def heights(fig, O):
    """the trunk's own heights: the shoulders' tops, the fork of the legs"""
    top = 2.2 - O.whole.ray_cast([0.10, 2.2, -0.02], [0, -1.0, 0], 2.2)[3]
    fork = 0.3 + O.whole.ray_cast([0.0, 0.3, 0.0], [0, 1.0, 0], 1.5)[3]
    return top, fork


def skinned(fig):
    return lambda V, tag: of_skin(fig, V)


def lanyard(w, sex):
    """a card on a ribbon round the neck: the ribbon from the nape over the collar and down the chest, the card on the breastbone"""
    fig = w.figs[sex]
    O = Outside(w, sex)
    # (round the back it lies on a T-shirt's neck, so whatever has a collar has it under that: laid on the collar, it stood
    # out of it at the sides)
    close = Outside(w, sex, ("tshirt_" + sex,))
    top, fork = heights(fig, O)
    neck = joint(fig, "neck_01")[1] + 0.012
    cy = top - 0.275 if sex == "m" else top - 0.30
    mid = np.array([0.0, neck, joint(fig, "neck_01")[2] - 0.01])
    front = lambda x, y: (O.far([x, y, 0.0], [0, 0, 1.0]) or 0.1) + 0.004

    def shape(lv):
        # round the back of the neck, from one side to the other
        a = np.radians(np.linspace(62, 298, (11, 5)[lv]))
        # (over the shoulders' slope beside the neck, and lower behind)
        back = np.array([close.lay(mid - [0, 0.045 * max(0.0, -np.cos(q)) ** 1.5, 0], np.array([[np.sin(q), 0, np.cos(q)]]), 0.006, closed=False)[0] for q in a])
        # and down the chest to where the two meet over the card
        t = np.linspace(0, 1, (7, 4)[lv])[1:]
        down = lambda p: np.array([[p[0] * (1 - k) ** 0.8, p[1] + (cy + 0.05 - p[1]) * k, 0] for k in t])
        L, R = down(back[0]), down(back[-1])
        for q in (L, R):
            q[:, 2] = [front(x, y) for x, y, _ in q]
        path = np.concatenate([L[::-1], back, R])
        out = path - np.stack([0 * path[:, 0], path[:, 1], np.full(len(path), mid[2])], 1)
        out[len(L): len(L) + len(back), 1] = 0.6
        M = Shape()
        band(M, path, out, 0.011 if lv == NEAR else 0.014, 0.0012, False, "dark", solid=False)
        z = front(0.0, cy) + 0.003
        Z = np.array([0, 0, 1.0])
        card = np.array([[-0.029, 0.043, 0], [0.029, 0.043, 0], [0.029, -0.043, 0], [-0.029, -0.043, 0]]) + [0, cy, z]
        if lv == NEAR:
            pillow(M, np.array([0, cy + 0.047, z]), np.diag([0.006, 0.006, 0.002]), "metal", n=(6, 2), square=0.3)
            box(M, np.array([0, cy, z]), np.diag([0.029, 0.043, 0.0012]), "light")

            # what's on it: a band across the top, a picture of a head and shoulders, a name and two lines
            def print_(x0, x1, y0, y1, tone, up=0.0004):
                a_ = M.add(np.array([[x0, y1, 0], [x1, y1, 0], [x1, y0, 0], [x0, y0, 0]]) + [0, cy, z + 0.0012 + up])
                M.face([a_, a_ + 1, a_ + 2, a_ + 3], Z, UV[tone])
            print_(-0.029, 0.029, 0.028, 0.043, "body")
            print_(-0.013, 0.013, -0.008, 0.023, "metal")
            print_(-0.005, 0.005, 0.005, 0.018, "dark", 0.0007)
            print_(-0.010, 0.010, -0.008, 0.002, "dark", 0.0007)
            print_(-0.020, 0.020, -0.019, -0.014, "dark")
            print_(-0.014, 0.014, -0.027, -0.0245, "body")
            print_(-0.017, 0.017, -0.034, -0.0315, "body")
        else:
            a_ = M.add(card)
            M.face([a_, a_ + 1, a_ + 2, a_ + 3], Z, UV["light"])
        return M
    return finish(w, [shape(NEAR), shape(MID), None], "lanyard_" + sex, sex, skinned(fig), parts.TRIM)


def loop_round(O, c, u, v, n, off):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    dirs = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v
    return O.lay(c, dirs, off, smooth=1.2 * n / 44), dirs


def crossbag(w, sex):
    """a bag worn across the body: its strap from the right shoulder to the left hip and round the back, the bag in
    front of the hip (not at its side, where the hand hangs)"""
    fig = w.figs[sex]
    O = Outside(w, sex)
    top, fork = heights(fig, O)
    S = np.array([-0.085, top - 0.005, -0.01])
    H = np.array([0.15, fork + 0.15, 0.0])
    c = (S + H) / 2
    u = unit(S - H)
    Zf = np.array([0, 0, 1.0])

    def shape(lv):
        M = Shape()
        if lv != FAR:
            # (a coarser strap stands further off: its straight runs cut the corners of what it goes round)
            pts, dirs = loop_round(O, c, u, Zf, (32, 16)[lv], (0.0075, 0.0115)[lv])
            band(M, pts, dirs, (0.032, 0.038)[lv], 0.003, True, "dark", solid=lv == NEAR)
        # the bag: on the strap where it comes down the belly towards the hip
        fine, fd = loop_round(O, c, u, Zf, 44, 0.0075)
        i = int(np.argmin(np.linalg.norm(fd - unit(-u * 0.55 + Zf * 0.85), axis=1)))
        out = unit(fd[i] * [1, 0, 1])
        across = unit(np.cross([0, 1.0, 0], out))
        bc = fine[i] + out * 0.030 - [0, 0.045, 0]
        M.now = 1
        size = np.array([across * 0.095, [0, 0.070, 0], out * 0.027])
        if lv == FAR:
            box(M, bc, size * 0.92)
            return M
        pillow(M, bc, size[[0, 2, 1]] * [[1], [1], [-1]], "body", n=((12, 6), (6, 3))[lv], square=0.4)
        if lv == NEAR:
            # its flap, the flap's edge, the clasp
            pillow(M, bc + out * 0.026 + [0, 0.024, 0], np.array([across * 0.093, out * 0.006, [0, -0.046, 0]]), "body", n=(8, 3), square=0.35)
            pillow(M, bc + out * 0.033 - [0, 0.020, 0], np.array([across * 0.011, out * 0.003, [0, -0.008, 0]]), "metal", n=(6, 2))
        return M

    def weigh(V, tag):
        W = of_skin(fig, V)
        fine, fd = loop_round(O, c, u, Zf, 44, 0.0075)
        i = int(np.argmin(np.linalg.norm(fd - unit(-u * 0.55 + Zf * 0.85), axis=1)))
        W[tag == 1] = of_skin(fig, fine[i][None])[0]
        return W
    return finish(w, [shape(NEAR), shape(MID), shape(FAR)], "crossbag_" + sex, sex, weigh, parts.TRIM)


def backpack(w, sex):
    """a backpack: the pack high on the back, a strap over each shoulder and back under the arm"""
    fig = w.figs[sex]
    O = Outside(w, sex)
    top, fork = heights(fig, O)
    k = 1.0 if sex == "m" else 0.92
    hy, hw, hd = 0.21 * k, 0.145 * k, 0.065 * k
    cy = top - 0.03 - hy
    back = lambda x, y: -((O.far([x, y, 0.0], [0, 0, -1.0]) or 0.1) + 0.006)
    z = min(back(x, y) for x in (-0.08, 0, 0.08) for y in (cy - hy * 0.7, cy, cy + hy * 0.7)) - hd
    c = np.array([0, cy, z])
    X, Y, Zf = np.eye(3)

    def shape(lv):
        M = Shape()
        M.now = 1
        if lv == FAR:
            box(M, c, np.diag([hw, hy, hd]) * 0.93)
            return M
        pillow(M, c, np.array([X * hw, Zf * hd, Y * hy]), "body", n=((12, 7), (6, 3))[lv], square=0.42)
        if lv == NEAR:
            pillow(M, c + [0, -hy * 0.35, -hd * 0.9], np.array([X * hw * 0.78, Zf * hd * 0.45, Y * hy * 0.42]), "body", n=(7, 4), square=0.42)   # the front pocket
            pillow(M, c + [0, hy + 0.012, hd * 0.4], np.array([X * 0.035, Zf * 0.006, Y * 0.012]), "dark", n=(4, 2))                              # the grab handle
        M.now = 0
        for s in (1, -1):
            x = s * 0.105 * k
            o = np.array([x, top - 0.10, 0.0])
            a = np.radians(np.linspace(150, -40, (11, 6)[lv]))
            dirs = np.stack([0 * a + 0.12 * s, np.sin(a), np.cos(a)], 1)
            pts = O.lay(o, dirs, (0.009, 0.013)[lv], closed=False, smooth=(1.6, 0.8)[lv])
            # (from the pack's top, over the shoulder, down the chest; then back under the arm to the pack's foot)
            start = np.array([x * 0.75, cy + hy * 0.9, z + hd])
            end = np.array([s * hw * 0.92, cy - hy * 0.75, z + hd * 0.6])
            keep = pts[(pts[:, 2] > start[2] + 0.01) | (pts[:, 1] > start[1])]
            # (round the ribs, as a strap drawn tight does: from the front of the chest to the pack, on the shirt all the way)
            t = np.linspace(0, 1, (7, 4)[lv])[1:]
            lie = lambda p, off: np.array([0, p[1], 0.0]) + unit(p * [1, 0, 1]) * ((O.far([0, p[1], 0.0], p * [1, 0, 1]) or 0.1) + off)
            b0, b1 = (np.arctan2(p[0] * s, p[2]) for p in (keep[-1], end))
            tail = np.array([lie(np.array([s * np.sin(b), y, np.cos(b)]), (0.006, 0.010)[lv]) for b, y in zip(b0 + (b1 - b0) * t[:-1], keep[-1][1] + (end[1] - keep[-1][1]) * t[:-1] ** 1.3)])
            tail = np.concatenate([tail, end[None]])
            path = np.concatenate([start[None], keep, tail])
            # (no corner where one way turns into the next)
            for _ in range((3, 1)[lv]):
                path[1:-1] = path[1:-1] * 0.5 + (path[:-2] + path[2:]) * 0.25
            for i, p in enumerate(path[1:-1], 1):
                if p[1] < top - 0.05:
                    q = np.array([p[0], 0, p[2]])
                    far = O.far([0, p[1], 0.0], q)
                    if far is not None and np.linalg.norm(q) < far + 0.006:
                        path[i] = np.array([0, p[1], 0]) + unit(q) * (far + 0.006)
            band(M, path, path - np.array([x, top - 0.10, 0.0]), 0.042 * k, 0.005, False, "dark", solid=lv == NEAR)
        return M

    def weigh(V, tag):
        # (the straps go with the shoulders they lie on, as the shirt under them does; the pack with the back)
        W = of_skin(fig, V)
        W[tag == 1] = 0
        W[tag == 1, fig.bone("spine_03")] = 1
        return W
    return finish(w, [shape(NEAR), shape(MID), shape(FAR)], "backpack_" + sex, sex, weigh, parts.TRIM)


def toolbelt(w, sex="m"):
    """a tradesman's belt over his shirt or his coverall: a pouch behind each hip, a tape measure at the front"""
    fig = w.figs[sex]
    O = Outside(w, sex, BELTED)
    top, fork = heights(fig, O)
    c = np.array([0, fork + 0.165, 0.0])
    X, Y, Zf = np.eye(3)

    def shape(lv):
        pts, dirs = loop_round(O, c, X, Zf, (32, 16)[lv], (0.006, 0.009)[lv])
        M = Shape()
        band(M, pts, dirs, 0.048, 0.005, True, "dark", solid=lv == NEAR)
        fine, fd = loop_round(O, c, X, Zf, 40, 0.006)
        if lv == NEAR:
            pillow(M, fine[10] + fd[10] * 0.006, np.array([[0.022, 0, 0], fd[10] * 0.005, [0, 0.017, 0]]), "metal", n=(6, 2), square=0.4)  # the buckle
        # (the pouches behind the hips, where no hand hangs; a tape measure clipped on in front of one)
        for i, (wd, hy, dp, tone) in ((36, (0.060, 0.072, 0.024, "body")), (24, (0.055, 0.066, 0.024, "body")), (16, (0.022, 0.024, 0.013, "dark"))):
            out = unit(fd[i] * [1, 0, 1])
            across = unit(np.cross([0, 1.0, 0], out))
            at = fine[i] + out * (dp + 0.002) - [0, hy * 0.75, 0]
            if lv == NEAR:
                pillow(M, at, np.array([across * wd, out * dp, [0, -hy, 0]]), tone, n=(8, 4), square=0.35)
            elif tone == "body":
                box(M, at, np.array([across * wd, [0, hy, 0], out * dp]) * 0.94, tone)
        return M
    return finish(w, [shape(NEAR), shape(MID), None], "toolbelt_" + sex, sex, rigid(fig, "pelvis"), parts.TRIM)


def shoulderbag(w, sex="f", tops=None, name=None):
    """a woman's bag on her right shoulder: its strap over the shoulder, the bag at her side behind the arm.
    tops: what it is worn over (left out: a blouse, a tunic, a T-shirt; an abaya has a bag fitted to it alone)"""
    fig = w.figs[sex]
    O = Outside(w, sex, tops)
    top, fork = heights(fig, O)
    X, Y, Zf = np.eye(3)
    by = fork + 0.185
    hw, hh, hd = 0.125, 0.085, 0.036
    side = max((O.far([0, y, -0.06], -X) or 0.15) for y in (by - 0.06, by, by + 0.06))
    bc = np.array([-(side + hd + 0.006), by, -0.075])
    sx = -0.108

    def shape(lv):
        M = Shape()
        M.now = 1
        if lv == FAR:
            box(M, bc, np.diag([hd, hh, hw]) * 0.93)
            return M
        pillow(M, bc, np.array([Zf * hw, X * hd, Y * hh]), "body", n=((12, 6), (6, 3))[lv], square=0.38)
        if lv == NEAR:
            pillow(M, bc + [-hd * 0.95, hh * 0.25, 0], np.array([Zf * hw * 0.96, X * 0.005, Y * -hh * 0.6]), "body", n=(8, 3), square=0.35)  # the flap
            pillow(M, bc + [-hd - 0.006, -hh * 0.2, 0], np.array([Zf * 0.012, X * 0.003, Y * -0.008]), "metal", n=(6, 2))                   # the clasp
        M.now = 0
        # the strap: up from the bag's front end, over the shoulder, down to its back end
        o = np.array([sx, top - 0.10, 0.0])
        a = np.radians(np.linspace(62, -62, (9, 4)[lv]))
        over = O.lay(o, np.stack([0 * a - 0.10, np.cos(a), np.sin(a)], 1), (0.007, 0.010)[lv], closed=False)
        ends = [bc + [0, hh * 0.9, hw * 0.82], bc + [0, hh * 0.9, -hw * 0.82]]
        t = np.linspace(0, 1, (8, 3)[lv])[:-1, None]
        path = np.concatenate([ends[0] + (over[0] - ends[0]) * t, over, (ends[1] + (over[-1] - ends[1]) * t)[::-1]])
        # (nowhere in what she wears: it lies round her chest and back, not through them)
        dressed = O.trees + [parts.tree(P.pose, l[np.abs(P.pose[l][:, :, 0]).max(1) < 0.22]) for P, l in ((w.finished(n).part, w.finished(n).part.lods[0]) for n in (UNDER[sex] if tops is None else tops))]
        def clear():
            for i, p in enumerate(path):
                if ends[0][1] + 0.01 < p[1] < top - 0.03:
                    q = np.array([p[0], 0, p[2]])
                    far = O.far([0, p[1], 0.0], q, trees=dressed)
                    if far is not None and np.linalg.norm(q) < far + 0.007:
                        path[i] = np.array([0, p[1], 0]) + unit(q) * (far + 0.007)
                if p[1] > top - 0.09:
                    q = path[i] - o
                    far = O.far(o, q, trees=dressed)
                    if far is not None and np.linalg.norm(q) < far + 0.007:
                        path[i] = o + unit(q) * (far + 0.007)
        clear()
        # (flat on what's under it: out from the shoulder's own round over the top, from the chest and the back below that)
        up = np.clip((path[:, 1] - (top - 0.12)) / 0.10, 0, 1)[:, None]
        out = unit(path - o) * up + unit(path * [1, 0, 1]) * (1 - up)
        for _ in range(2):
            out[1:-1] = (out[:-2] + 2 * out[1:-1] + out[2:]) / 4
            if lv == NEAR:
                path[1:-1] = (path[:-2] + 4 * path[1:-1] + path[2:]) / 6 + unit(out[1:-1]) * 0.0006
        clear()
        band(M, path, out, 0.013 if lv == NEAR else 0.018, 0.003, False, "dark", solid=lv == NEAR)
        return M

    def weigh(V, tag):
        # the bag goes with the hip it lies on; the strap with what's under it, from the shoulder down to that
        hip = of_skin(fig, np.array([[-side, by, -0.06]]))[0]
        W = of_skin(fig, V)
        k = np.clip((V[:, 1] - (by + hh)) / max(1e-6, top - 0.06 - by - hh), 0, 1)[:, None]
        W = W * k + hip * (1 - k)
        W[tag == 1] = hip
        return W
    return finish(w, [shape(NEAR), shape(MID), shape(FAR)], name or "shoulderbag_" + sex, sex, weigh, parts.TRIM)


# ------------------------------------------------------------------------------------------- round the hand

def misbaha(w, sex="m"):
    """prayer beads wound once round the right hand, as they're carried when they aren't being told: thirty-three
    round the palm below the knuckles, the long bead and the tassel hanging from the back of the hand"""
    fig = w.figs[sex]
    O = Outside(w, sex, ())
    wrist, along, palm, thumb = hand_frame(fig, "_r")
    c = wrist + along * 0.066
    BEADS, r = 33, 0.0034

    def round_hand(n):
        a = (np.arange(n) + 0.5) / n * 2 * np.pi
        dirs = np.cos(a)[:, None] * palm + np.sin(a)[:, None] * thumb
        far = np.array([min(O.far(c, d, 0.09, [O.whole]) or 0.02, 0.056) for d in dirs])
        return c + dirs * (far + r * 0.9)[:, None] + along * (0.004 * np.sin(2 * a))[:, None], dirs

    def shape(lv):
        M = Shape()
        if lv == NEAR:
            pts, dirs = round_hand(BEADS)
            for p_, d in zip(pts, dirs):
                t = unit(np.cross(along, d))
                at = M.add(p_ + np.array([d, -d, t, -t, along, -along]) * r)
                for f in ((0, 2, 4), (0, 4, 3), (0, 3, 5), (0, 5, 2), (1, 4, 2), (1, 3, 4), (1, 5, 3), (1, 2, 5)):
                    q = [at + i for i in f]
                    M.face(q, np.array([d, -d, t, -t, along, -along])[list(f)].sum(0), UV["body"])
        else:
            pts, dirs = round_hand(10)
            band(M, pts, dirs, 2 * r, r, True, "body", solid=False)
        # the long bead and the tassel, on the back of the hand's little-finger side
        pts, dirs = round_hand(BEADS)
        i = int(np.argmax(dirs @ unit(-palm - thumb * 0.6)))
        foot = pts[i] + dirs[i] * r
        if lv == NEAR:
            pillow(M, foot + along * 0.010, np.array([thumb * 0.004, palm * 0.004, along * 0.009]), "metal", n=(5, 2), square=0.8)
            pillow(M, foot + along * 0.036, np.array([thumb * 0.005, palm * 0.005, along * 0.018]), "dark", n=(5, 2), square=0.7)
        else:
            pillow(M, foot + along * 0.026, np.array([thumb * 0.005, palm * 0.005, along * 0.027]), "dark", n=(3, 2), square=0.9)
        return M
    return finish(w, [shape(NEAR), shape(MID), None], "misbaha_" + sex, sex, rigid(fig, "hand_r"), parts.GEAR)


def pen(w, sex="m"):
    """a pen clipped in the dishdasha's breast pocket: its cap stands above the pocket's edge, its clip lies down
    the outside. (Fitted to the dishdasha only: another top has its pocket elsewhere, or none)"""
    import tailor
    fig = w.figs[sex]
    O = Outside(w, sex, tops=("dishdasha",))
    # (where the pocket's top edge has come to hang: from the robe's own drawing, by way of its sewn mesh)
    pat, S, hangs = tailor.hung(fig, w.cache, w.say)
    x0, x1, y0, y1 = tailor.pocket(pat)
    a_, b_ = S.at["front"][2:]
    drawn = S.flat.mean(1)[a_:b_]

    def at(y):
        p = hangs[S.tris[a_ + int(np.argmin(np.linalg.norm(drawn - [x0 + 0.026, y], axis=1)))]].mean(0)
        return np.array([p[0], p[1], O.far([p[0], p[1], 0.0], [0, 0, 1.0])])
    c = at(y1)
    up = unit(at(y1 + 0.025) - at(y1 - 0.03))
    side = unit(np.cross(up, [0, 0, 1.0]))
    out = unit(np.cross(side, up))
    ax = lambda a, b, d: np.stack([side * a, up * b, out * d])

    def shape(lv):
        M = Shape()
        if lv == NEAR:
            box(M, c + up * 0.009 + out * 0.0046, ax(0.0041, 0.0125, 0.0041), "dark")
            box(M, c + up * 0.0215 + out * 0.0046, ax(0.0043, 0.0016, 0.0043), "metal")
            box(M, c + up * 0.003 + out * 0.0098, ax(0.0016, 0.0165, 0.0009), "metal")
        else:
            # (on a phone: the cap and the clip, a face each)
            for k, (a, lo, hi, tone) in enumerate(((0.0041, -0.003, 0.023, "dark"), (0.0017, -0.013, 0.019, "metal"))):
                o = c + out * (0.0088 + 0.0012 * k)
                i = M.add(np.array([o - side * a + up * lo, o + side * a + up * lo, o + side * a + up * hi, o - side * a + up * hi]))
                M.face([i, i + 1, i + 2, i + 3], out, UV[tone])
        return M
    # it goes with the cloth it is clipped to, all of a piece: by the bones of the robe's points beside it (bound
    # point by point to the skin, its two ends went by different shares and it leant as the chest turned)
    robe = w.finished("dishdasha").part
    W = robe.W[np.argsort(np.linalg.norm(robe.pose - c, axis=1))[:4]].mean(0)
    return finish(w, [shape(NEAR), shape(MID), None], "pen_" + sex, sex, lambda V, tag: np.repeat(W[None] / W.sum(), len(V), 0), parts.TRIM)


def recipes(w, add):
    for sex in "mf":
        for name, make in (("watch", watch), ("ring", ring), ("lanyard", lanyard), ("crossbag", crossbag), ("backpack", backpack)):
            add(f"{name}_{sex}", lambda make=make, sex=sex: make(w, sex))
    add("toolbelt_m", lambda: toolbelt(w))
    add("shoulderbag_f", lambda: shoulderbag(w))
    add("shoulderbag_f2", lambda: shoulderbag(w, tops=("abaya",), name="shoulderbag_f2"))   # (over an abaya)
    add("misbaha_m", lambda: misbaha(w))
    add("pen_m", lambda: pen(w))
