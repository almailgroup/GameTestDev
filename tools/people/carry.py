"""What people wear on them and carry: a watch, a ring, a lanyard with its card, a bag across the body, a backpack, a
handbag by its handles, a phone, prayer beads (misbaha), a tool belt. Each is made on the wearer's own body: a strap
is laid on the outside of whatever is worn under it (the body and the tops of that sex), a watch goes round the wrist it
is on, what is held is made in the hand's own frame, at the places the animation closes the fingers on (HANDLE, PHONE).

One small picture does them all (TONES): the thing's own colour, its dark, its metal, a screen's black, a card's white."""
import numpy as np

import bake
import parts
from specs import Mesh

# the shared picture: five plain tones in a row; what is drawn with which (as a share of the slot's colour)
TONES = dict(body=1.0, dark=0.32, metal=1.75, screen=0.07, light=1.8)
SIZE = (80, 16)
UV = {k: ((i + 0.5) / len(TONES), 0.5) for i, k in enumerate(TONES)}
# the tops a strap may lie on (it is made to clear them all, so it is a little off the thinnest)
UNDER = {"m": ("tshirt_m", "polo_m", "shirt_m", "sweater_m"), "f": ("tshirt_f", "blouse_f", "tunic_f")}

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


def band(M, path, out, wide, thick, closed, tone="body", tones=None, caps=True):
    """a strap along path, lying flat: `out` is the way it faces at each point"""
    d = np.gradient(path, axis=0) if not closed else (np.roll(path, -1, 0) - np.roll(path, 1, 0))
    d /= np.maximum(1e-9, np.linalg.norm(d, axis=1, keepdims=True))
    out = out - (out * d).sum(1, keepdims=True) * d
    out /= np.maximum(1e-9, np.linalg.norm(out, axis=1, keepdims=True))
    across = np.cross(d, out)
    n0 = len(M.F)
    M.sweep(path, across * (wide / 2), out * (thick / 2), closed, caps=caps)
    M.tone += [tone] * (len(M.F) - n0)


def pillow(M, c, ax, tone="body", n=(10, 7), square=0.45):
    """a soft box: middle c, ax: its three half sizes as vectors (3, 3)"""
    ax = np.asarray(ax, float)
    u = np.linspace(-np.pi, np.pi, n[0] + 1)
    v = np.linspace(-np.pi / 2, np.pi / 2, n[1] + 1)
    sq = lambda x: np.sign(x) * np.abs(x) ** square
    P = np.array([[c + sq(np.cos(a) * np.cos(b)) * ax[0] + sq(np.sin(a) * np.cos(b)) * ax[1] + sq(np.sin(b)) * ax[2] for b in v] for a in u]).reshape(-1, 3)
    at, m = M.n, n[1] + 1
    F = [[at + i * m + j, at + (i + 1) * m + j, at + (i + 1) * m + j + 1, at + i * m + j + 1] for i in range(n[0]) for j in range(n[1])]
    q = P[np.array(F[len(F) // 2]) - at]
    if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), q.mean(0) - c) < 0:
        F = [f[::-1] for f in F]
    M.V.append(P)
    M.F += F
    M.tone += [tone] * len(F)
    M.n += len(P)


def finish(w, M, name, sex, W, slot, lods):
    V = np.concatenate(M.V)
    U = [np.tile(UV[t], (len(q), 1)) for q, t in zip(M.F, M.tone)]
    made = w.shaped(name, sex, V, M.F, U, W, slot, SIZE, lods, ao=(1, 0))
    made.tile = made.part.tile = "carry"
    c = np.zeros((SIZE[1], SIZE[0], 3))
    for i, k in enumerate(TONES.values()):
        c[:, i * 16: (i + 1) * 16] = float(bake.srgb(np.array(min(1.0, bake.NEUTRAL * k))))
    made.colour = c
    return made


def new():
    M = Mesh()
    M.tone = []
    return M


def rigid(fig, n, bone):
    W = np.zeros((n, len(fig.skel.names)))
    W[:, fig.bone(bone)] = 1
    return W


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


# the places a hand closes on things, as the animation's Hands.ts has them (GRIPS there): in the hand bone's own frame,
# x out of the palm on the left hand (into it on the right), y the way the fingers point, z towards the first finger; m
HANDLE, PHONE = (0.026, 0.118, -0.002), (0.036, 0.095, -0.004)


def hand_frame(fig, s, at=HANDLE):
    """the hand as the body stands easy: the place `at` of it, the way the fingers point, out of the palm, towards the thumb"""
    i = fig.skel.names.index("hand" + s)
    M = fig.easy_mats[i][:3, :3] @ np.asarray(fig.skel.R[i])[:3, :3]
    k = 1 if s == "_l" else -1
    return joint(fig, "hand" + s) + M @ (np.array(at) * [k, 1, 1]), M[:, 1], M[:, 0] * k, M[:, 2]


# ------------------------------------------------------------------------------------------- on the wrist, on a finger

def watch(w, sex):
    """a wristwatch on the left wrist: its strap round the arm just above the hand, its case on the back of the wrist"""
    fig = w.figs[sex]
    O = Outside(w, sex, ())
    e, h = joint(fig, "lowerarm_l"), joint(fig, "hand_l")
    ax = unit(h - e)
    c = e + (h - e) * 0.91
    grip, along, palm, thumb = hand_frame(fig, "_l")
    back = unit(-palm - np.dot(-palm, ax) * ax)
    side = np.cross(ax, back)
    a = np.linspace(0, 2 * np.pi, 20, endpoint=False)
    dirs = np.cos(a)[:, None] * back + np.sin(a)[:, None] * side
    ring = np.array([c + d * ((O.far(c, d, 0.12, [O.whole]) or 0.028) + 0.0018) for d in dirs])
    big = 1.0 if sex == "m" else 0.72
    M = new()
    band(M, ring, dirs, 0.021 * big, 0.0026, True, "body")
    # the case: a low drum on the back of the wrist, its glass a little sunk
    top = ring[0] + back * 0.0015
    r, tall = 0.0195 * big, 0.0085
    k = np.linspace(0, 2 * np.pi, 14, endpoint=False)
    rim = lambda rr, up: top + back * up + (np.cos(k)[:, None] * ax + np.sin(k)[:, None] * side) * rr
    rows = [rim(r, -0.001), rim(r, tall * 0.7), rim(r * 0.9, tall), rim(r * 0.8, tall - 0.0008)]
    at = M.n
    M.V.append(np.concatenate(rows + [(top + back * (tall - 0.0008))[None]]))
    F = [[at + j * 14 + i, at + j * 14 + (i + 1) % 14, at + (j + 1) * 14 + (i + 1) % 14, at + (j + 1) * 14 + i] for j in range(3) for i in range(14)]
    F += [[at + 3 * 14 + i, at + 3 * 14 + (i + 1) % 14, at + 4 * 14] for i in range(14)]
    q = M.V[-1][np.array(F[0][:3]) - at]
    if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), q.mean(0) - (top + back * tall / 2)) < 0:
        F = [f[::-1] for f in F]
    M.F += F
    M.tone += ["metal"] * (3 * 14) + ["screen" if sex == "m" else "light"] * 14
    M.n += 4 * 14 + 1
    n = M.n
    return finish(w, M, "watch_" + sex, sex, rigid(fig, n, "lowerarm_l"), parts.GEAR, (420, 180, 40))


def ring(w, sex):
    """a plain band on the right hand's ring finger"""
    fig = w.figs[sex]
    O = Outside(w, sex, ())
    a_, b_ = joint(fig, "ring_01_r"), joint(fig, "ring_02_r")
    ax = unit(b_ - a_)
    c = a_ + (b_ - a_) * 0.45
    u = unit(np.cross(ax, [0, 1.0, 0]))
    v = np.cross(ax, u)
    a = np.linspace(0, 2 * np.pi, 12, endpoint=False)
    dirs = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v
    pts = np.array([c + d * (min(O.far(c, d, 0.05, [O.whole]) or 0.009, 0.012) + 0.0006) for d in dirs])
    M = new()
    band(M, pts, dirs, 0.0042, 0.0016, True, "metal")
    return finish(w, M, "ring_" + sex, sex, rigid(fig, M.n, "ring_01_r"), parts.GEAR, (190, 90, 24))


# ------------------------------------------------------------------------------------------- on the trunk

def heights(fig, O):
    """the trunk's own heights: the shoulders' tops, the fork of the legs"""
    top = 2.2 - O.whole.ray_cast([0.10, 2.2, -0.02], [0, -1.0, 0], 2.2)[3]
    fork = 0.3 + O.whole.ray_cast([0.0, 0.3, 0.0], [0, 1.0, 0], 1.5)[3]
    return top, fork


def lanyard(w, sex):
    """a card on a ribbon round the neck: the ribbon from the nape over the collar and down the chest, the card on the breastbone"""
    fig = w.figs[sex]
    O = Outside(w, sex)
    top, fork = heights(fig, O)
    neck = joint(fig, "neck_01")[1] + 0.012
    cy = top - 0.275 if sex == "m" else top - 0.30
    mid = np.array([0.0, neck, joint(fig, "neck_01")[2] - 0.01])
    front = lambda x, y: (O.far([x, y, 0.0], [0, 0, 1.0]) or 0.1) + 0.004
    # round the back of the neck, from one side to the other
    a = np.radians(np.linspace(62, 298, 13))
    back = O.lay(mid, np.stack([np.sin(a), 0 * a, np.cos(a)], 1), 0.003, closed=False)
    # and down the chest to where the two meet over the card
    t = np.linspace(0, 1, 9)[1:]
    down = lambda p: np.array([[p[0] * (1 - k) ** 0.8, p[1] + (cy + 0.05 - p[1]) * k, 0] for k in t])
    L, R = down(back[0]), down(back[-1])
    for q in (L, R):
        q[:, 2] = [front(x, y) for x, y, _ in q]
    path = np.concatenate([L[::-1], back, R])
    out = path - np.stack([0 * path[:, 0], path[:, 1], np.full(len(path), mid[2])], 1)
    out[len(L): len(L) + len(back), 1] = 0.6
    M = new()
    band(M, path, out, 0.011, 0.0016, False, "dark")
    z = front(0.0, cy) + 0.003
    for c, half, tone in ((np.array([0, cy + 0.047, z]), (0.006, 0.006, 0.002), "metal"), (np.array([0, cy, z]), (0.029, 0.043, 0.0016), "light")):
        pillow(M, c, np.diag(half), tone, n=(8, 4), square=0.25)
    return finish(w, M, "lanyard_" + sex, sex, of_skin(fig, np.concatenate(M.V)), parts.TRIM, (360, 150, 40))


def loop_round(O, c, u, v, n, off):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    dirs = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v
    return O.lay(c, dirs, off), dirs


def crossbag(w, sex):
    """a bag worn across the body: its strap from the right shoulder to the left hip and round the back, the bag on the hip"""
    fig = w.figs[sex]
    O = Outside(w, sex)
    top, fork = heights(fig, O)
    S = np.array([-0.085, top - 0.005, -0.01])
    H = np.array([0.15, fork + 0.13, 0.0])
    c = (S + H) / 2
    u = unit(S - H)
    pts, dirs = loop_round(O, c, u, np.array([0, 0, 1.0]), 44, 0.004)
    M = new()
    band(M, pts, dirs, 0.034, 0.003, True, "dark")
    # the bag: on the strap at the hip, a little to the front
    i = int(np.argmin(np.linalg.norm(dirs - unit(-u * 0.92 + np.array([0, 0, 0.4])), axis=1)))
    out = unit(dirs[i] * [1, 0, 1])
    across = unit(np.cross([0, 1.0, 0], out))
    bc = pts[i] + out * 0.034 - [0, 0.05, 0]
    pillow(M, bc, np.array([across * 0.115, [0, 0.082, 0], out * 0.032]), "body")
    pillow(M, bc + out * 0.030 + [0, 0.02, 0], np.array([across * 0.112, [0, 0.055, 0], out * 0.008]), "body", n=(8, 4))   # its flap
    pillow(M, bc + out * 0.040 - [0, 0.03, 0], np.array([across * 0.012, [0, 0.008, 0], out * 0.003]), "metal", n=(6, 3))  # and the clasp
    V = np.concatenate(M.V)
    W = of_skin(fig, V)
    n_strap = 44 * 8
    W[n_strap:] = of_skin(fig, pts[i][None])[0]
    return finish(w, M, "crossbag_" + sex, sex, W, parts.TRIM, (900, 380, 90))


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
    M = new()
    pillow(M, c, np.diag([hw, hy, hd]), "body", n=(12, 8), square=0.5)
    pillow(M, c + [0, -hy * 0.35, -hd * 0.9], np.diag([hw * 0.78, hy * 0.42, hd * 0.45]), "body", n=(8, 5), square=0.5)  # the front pocket
    pillow(M, c + [0, hy + 0.012, hd * 0.4], np.diag([0.035, 0.012, 0.006]), "dark", n=(6, 3))                          # the grab handle
    for s in (1, -1):
        x = s * 0.105 * k
        o = np.array([x, top - 0.10, 0.0])
        a = np.radians(np.linspace(150, -62, 20))
        dirs = np.stack([0 * a + 0.12 * s, np.sin(a), np.cos(a)], 1)
        pts = O.lay(o, dirs, 0.005, closed=False)
        # (from the pack's top, over the shoulder, down the chest; then back under the arm to the pack's foot)
        start = np.array([x * 0.75, cy + hy * 0.9, z + hd])
        end = np.array([s * hw * 0.92, cy - hy * 0.75, z + hd * 0.6])
        keep = pts[(pts[:, 2] > start[2] + 0.01) | (pts[:, 1] > start[1])]
        tail = keep[-1] + (end - keep[-1]) * np.linspace(0.25, 1, 4)[:, None]
        tail[:-1, 0] += s * 0.018 * np.sin(np.linspace(0.25, 1, 4)[:-1] * np.pi)
        path = np.concatenate([start[None], keep, tail])
        out = path - np.array([x, top - 0.10, 0.0])
        band(M, path, out, 0.045 * k, 0.006, False, "dark")
    V = np.concatenate(M.V)
    return finish(w, M, "backpack_" + sex, sex, rigid(fig, len(V), "spine_03"), parts.TRIM, (1100, 460, 110))


def toolbelt(w, sex="m"):
    """a tradesman's belt over his shirt: a pouch on each hip, a tape on the front of one"""
    fig = w.figs[sex]
    O = Outside(w, sex)
    top, fork = heights(fig, O)
    c = np.array([0, fork + 0.165, 0.0])
    pts, dirs = loop_round(O, c, np.array([1.0, 0, 0]), np.array([0, 0, 1.0]), 40, 0.006)
    M = new()
    band(M, pts, dirs, 0.048, 0.005, True, "dark")
    pillow(M, pts[10] + dirs[10] * 0.006, np.array([[0.022, 0, 0], [0, 0.017, 0], dirs[10] * 0.005]), "metal", n=(6, 3))  # the buckle
    for i, (wd, hy, dp, tone) in ((2, (0.060, 0.072, 0.024, "body")), (18, (0.055, 0.066, 0.024, "body")), (25, (0.028, 0.028, 0.020, "metal"))):
        out = unit(dirs[i] * [1, 0, 1])
        across = unit(np.cross([0, 1.0, 0], out))
        pillow(M, pts[i] + out * (dp + 0.002) - [0, hy * 0.75, 0], np.array([across * wd, [0, hy, 0], out * dp]), tone, n=(8, 5), square=0.4)
    V = np.concatenate(M.V)
    return finish(w, M, "toolbelt_" + sex, sex, rigid(fig, len(V), "pelvis"), parts.TRIM, (800, 340, 80))


# ------------------------------------------------------------------------------------------- in the hand

def held(fig, at=HANDLE, s="_r"):
    return hand_frame(fig, s, at)


def handbag(w, sex="f"):
    """a handbag carried by its two handles in the right hand: it hangs from the fingers, flat to the leg"""
    fig = w.figs[sex]
    grip, along, palm, thumb = held(fig)
    M = new()
    hw, hh, hd = 0.150, 0.105, 0.052
    c = grip + along * (0.115 + hh)
    pillow(M, c, np.array([thumb * hw, along * hh, palm * hd]), "body", n=(12, 7), square=0.5)
    for side in (1, -1):
        t = np.linspace(0, np.pi, 11)
        path = np.array([c - along * hh * 0.96 + palm * (side * hd * 0.55) + thumb * (np.cos(k) * 0.062) - along * (np.sin(k) * 0.118) for k in t])
        path += palm * (-side * hd * 0.5) * np.sin(t)[:, None] ** 2   # (the two come together in the hand)
        band(M, path, np.tile(palm * side, (len(path), 1)), 0.011, 0.005, False, "dark")
    pillow(M, c - along * hh * 0.55 + palm * (hd * 0.9), np.array([thumb * 0.013, along * 0.009, palm * 0.004]), "metal", n=(6, 3))   # the clasp
    return finish(w, M, "handbag_" + sex, sex, rigid(fig, M.n, "hand_r"), parts.TRIM, (700, 300, 80))


def phone(w, sex):
    """a phone in the right hand: lying in the fingers, its glass out of the palm"""
    fig = w.figs[sex]
    c, along, palm, thumb = held(fig, PHONE)
    M = new()
    pillow(M, c, np.array([thumb * 0.0355, along * 0.0745, palm * 0.0042]), "dark", n=(12, 4), square=0.22)
    pillow(M, c + palm * 0.0040, np.array([thumb * 0.0325, along * 0.0705, palm * 0.0006]), "screen", n=(8, 2), square=0.15)
    return finish(w, M, "phone_" + sex, sex, rigid(fig, M.n, "hand_r"), parts.GEAR, (240, 110, 30))


def misbaha(w, sex="m"):
    """prayer beads in the right hand: thirty-three on a loop over the fingers, hanging from them, and the tassel"""
    fig = w.figs[sex]
    grip, along, palm, thumb = held(fig)
    M = new()
    top = grip + along * 0.012 + palm * 0.006
    n = 33
    for i in range(n):
        t = (i + 0.5) / n * 2 * np.pi
        # a long loop: over the fingers at its top, hanging the way the fingers point
        p = top + along * (0.085 * (1 - np.cos(t))) + thumb * (0.020 * np.sin(t)) + palm * (0.004 * np.sin(2 * t))
        r = 0.0042
        at = M.n
        M.V.append(p + np.array([along, -along, thumb, -thumb, palm, -palm]) * r)
        M.F += [[at + a, at + b, at + c] for a, b, c in ((0, 2, 4), (0, 4, 3), (0, 3, 5), (0, 5, 2), (1, 4, 2), (1, 3, 4), (1, 5, 3), (1, 2, 5))]
        M.tone += ["body"] * 8
        M.n += 6
    foot = top + along * 0.170
    pillow(M, foot + along * 0.010, np.array([thumb * 0.0045, along * 0.010, palm * 0.0045]), "metal", n=(6, 3))
    pillow(M, foot + along * 0.040, np.array([thumb * 0.006, along * 0.022, palm * 0.006]), "dark", n=(6, 3), square=0.8)
    return finish(w, M, "misbaha_" + sex, sex, rigid(fig, M.n, "hand_r"), parts.GEAR, (330, 140, 40))


def recipes(w, add):
    for sex in "mf":
        for name, make in (("watch", watch), ("ring", ring), ("lanyard", lanyard), ("crossbag", crossbag), ("backpack", backpack), ("phone", phone)):
            add(f"{name}_{sex}", lambda make=make, sex=sex: make(w, sex))
    add("toolbelt_m", lambda: toolbelt(w))
    add("handbag_f", lambda: handbag(w))
    add("misbaha_m", lambda: misbaha(w))
