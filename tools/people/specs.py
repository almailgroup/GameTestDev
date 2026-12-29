"""Glasses and sunglasses, made to measure: each frame is drawn round the wearer's own eyes, set a finger off the
lashes, its bridge on the nose, and its arms run back clear of the temples and the hair on them to the ears, and
hook down behind them (no arm ends in the air). STYLES are the frames; one small picture does them all: its left
half the frame, its right half the dark of a sunglass lens.

Each of the three levels of detail is modelled outright (LEVELS), not thinned from the one before: a frame is
all thin bars, and thinning bars leaves dashes. Near, the rims are bars with four sides; in the middle distance
(a phone's nearest) their fronts only, a little wider so that a wire stays a line; far off a few triangles."""
import numpy as np

import bake
import faces
import parts

# a: half a lens's width, b: half its height, n: how square (2 an oval, 4 nearly a rectangle), bridge: between the lenses,
# rim: (how wide the rim is seen from in front, how deep) top and bottom, m; drop: an aviator's teardrop; lift: the outer
# top corner raised (a cat's eye); bar: a second bar over the bridge; dark: sunglass lenses; arm: (how tall, how thick)
STYLES = {
    "glasses": dict(a=0.0255, b=0.0190, n=3.4, bridge=0.017, rim=((0.0034, 0.0036), (0.0030, 0.0036)), arm=(0.0046, 0.0016)),
    "glasses2": dict(a=0.0260, b=0.0165, n=4.0, bridge=0.017, rim=((0.0016, 0.0016), (0.0016, 0.0016)), arm=(0.0024, 0.0013)),
    "glasses3": dict(a=0.0225, b=0.0215, n=2.0, bridge=0.019, rim=((0.0016, 0.0016), (0.0016, 0.0016)), arm=(0.0024, 0.0013)),
    "glasses4": dict(a=0.0260, b=0.0185, n=3.0, bridge=0.017, rim=((0.0042, 0.0034), (0.0008, 0.0010)), arm=(0.0040, 0.0015)),
    "glasses5": dict(a=0.0275, b=0.0225, n=2.7, bridge=0.016, rim=((0.0026, 0.0030), (0.0024, 0.0030)), arm=(0.0036, 0.0015), lift=0.002),
    "shades": dict(a=0.0265, b=0.0205, n=3.2, bridge=0.017, rim=((0.0036, 0.0038), (0.0030, 0.0038)), arm=(0.0050, 0.0017), dark=True),
    "shades2": dict(a=0.0285, b=0.0235, n=2.3, bridge=0.016, rim=((0.0016, 0.0016), (0.0016, 0.0016)), arm=(0.0024, 0.0013), dark=True, drop=0.22, bar=True),
    "shades3": dict(a=0.0295, b=0.0255, n=2.5, bridge=0.016, rim=((0.0034, 0.0034), (0.0030, 0.0034)), arm=(0.0052, 0.0016), dark=True, lift=0.004),
}
# a level of detail: points round a rim, whether its bars have all their sides, the least a bar is wide (m), steps along an arm
# and along the bridge. Triangles at most: 464 near, 128 in the middle, 44 far (tests/wardrobe.test.ts holds them to it)
LEVELS = (dict(round=18, solid=True, least=0.0, arm=5, bridge=4),
          dict(round=16, solid=False, least=0.0022, arm=3, bridge=2),
          dict(round=6, solid=False, least=0.0034, arm=1, bridge=1))
WRAP = np.radians(7)           # how far the frame's front is bent round the face
CLEAR = (0.0075, 0.0025)       # how far the arms stand off the head: at the temple (over cropped hair), and where they reach the ear
FRAME, LENS = (0.25, 0.5), (0.75, 0.5)


def outline(st, side, n):
    """a rim's middle line, from in front: (n, 2) from the lens's middle (x out towards the temple for side 1), and
    how much of each point is its top"""
    t = (np.arange(n) + 0.5) / n * 2 * np.pi
    c, s = np.cos(t), np.sin(t)
    k = st["n"]
    u = st["a"] * np.sign(c) * np.abs(c) ** (2 / k)
    v = st["b"] * np.sign(s) * np.abs(s) ** (2 / k)
    if st.get("drop"):
        # a teardrop: deeper below, and deepest towards the cheek
        low = np.clip(-v / st["b"], 0, 1)
        v = v * (1 + st["drop"] * low * (0.6 + 0.4 * u / st["a"]))
        u = u * (1 - 0.10 * low * (u < 0))
    if st.get("lift"):
        v = v + st["lift"] * np.clip(u / st["a"], 0, 1) ** 2 * np.clip(v / st["b"] + 0.4, 0, 1)
    return np.stack([u * side, v], 1), np.clip(v / st["b"] * 2 + 0.5, 0, 1)


class Mesh:
    """faces gathered with the points they stand on; every face is turned to look the way it's told to"""

    def __init__(self):
        self.V, self.F, self.U, self.n = [], [], [], 0

    def add(self, pts):
        at = self.n
        self.V.append(np.asarray(pts, float).reshape(-1, 3))
        self.n += len(self.V[-1])
        return at

    def face(self, ids, out, uv=FRAME):
        self.F.append((list(ids), np.asarray(out, float), uv))

    def strip(self, A, B, out, closed=False, uv=FRAME):
        """quads between two lines of points (A, B: (n, 3)); out: which way they face (one direction, or one a step)"""
        n = len(A)
        a, b = self.add(A), self.add(B)
        out = np.broadcast_to(np.asarray(out, float), (n, 3))
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            self.face([a + i, a + j, b + j, b + i], out[i] + out[j], uv)

    def fan(self, ring, mid, out, uv=LENS):
        a = self.add(np.concatenate([ring, mid[None]]))
        n = len(ring)
        for k in range(n):
            self.face([a + k, a + (k + 1) % n, a + n], out, uv)

    def bar(self, path, A, B, sides, cap=False):
        """a bar along a path, half as wide as A one way and B the other. sides: which of its four are made
        ("+A", "-A", "+B", "-B")"""
        c = {"+A": (path + A + B, path + A - B, A), "-A": (path - A - B, path - A + B, -A), "+B": (path - A + B, path + A + B, B), "-B": (path + A - B, path - A - B, -B)}
        for k in sides:
            self.strip(c[k][0], c[k][1], c[k][2])
        if cap:
            e = path[-1] - path[-2]
            a = self.add([path[-1] + A[-1] + B[-1], path[-1] - A[-1] + B[-1], path[-1] - A[-1] - B[-1], path[-1] + A[-1] - B[-1]])
            self.face([a, a + 1, a + 2, a + 3], e)

    def done(self):
        V = np.concatenate(self.V)
        F = []
        for ids, out, uv in self.F:
            p = V[ids]
            n = np.cross(p[1] - p[0], p[2] - p[0])
            F.append(ids if n @ out >= 0 else ids[::-1])
        return V, F, [np.tile(uv, (len(ids), 1)) for ids, _, uv in self.F]


def level(st, lv, lay):
    """the frame at one level of detail: points, faces, their places in the picture"""
    cx, cy, z0, bend, side, front, ear = lay
    M = Mesh()
    Z = np.array([0, 0, 1.0])
    N = lv["round"]
    corner = {}
    for s in (1, -1):
        o, top = outline(st, s, N)
        P = np.stack([s * cx + o[:, 0], cy + o[:, 1], z0 + bend(s * cx + o[:, 0])], 1)
        out = np.stack([o[:, 0] / st["a"] ** 2, o[:, 1] / st["b"] ** 2, 0 * top], 1)
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        wide = np.maximum(lv["least"], st["rim"][1][0] + (st["rim"][0][0] - st["rim"][1][0]) * top) / 2
        deep = (st["rim"][1][1] + (st["rim"][0][1] - st["rim"][1][1]) * top) / 2
        A, B = out * wide[:, None], np.outer(deep, Z)
        if lv["solid"]:
            # (a ring: the bar's own ends meet)
            for a, b, to in ((P + A + B, P - A + B, Z), (P - A - B, P + A - B, -Z), (P + A - B, P + A + B, out), (P - A + B, P - A - B, -out)):
                M.strip(a, b, to, closed=True)
        else:
            M.strip(P + A + B, P - A + B, Z, closed=True)
        if st.get("dark"):
            inner = P - A * (0.6 if lv["solid"] else 1.0) + (B if not lv["solid"] else 0)
            M.fan(inner, np.array([s * cx, cy, z0 + bend(s * cx) + (0.0012 if lv["solid"] else deep.max())]), Z)
        corner[s] = np.abs(P[:, 0]).max()
    # the bridge: from one rim to the other over the nose
    by = cy + st["b"] * (0.45 if not st.get("drop") else 0.15)
    half = st["bridge"] / 2 + st["rim"][0][0]
    x = np.linspace(-half, half, lv["bridge"] + 1)
    nose = max(front(0.0, by), front(0.0, by - 0.004)) + 0.0015
    arch = 1 - (x / half) ** 2
    path = np.stack([x, by + 0.0012 * arch, np.maximum(z0 + 0.0008 * arch, nose * arch)], 1)
    bw, bd = max(st["rim"][0][0], 0.0018, lv["least"]) / 2, max(st["rim"][0][1], 0.0016) / 2
    ones = np.ones((len(x), 1))
    M.bar(path, ones * [0, bw, 0], ones * [0, 0, bd], ("+A", "-A", "+B", "-B") if lv["solid"] else ("+B",))
    if st.get("bar"):
        path2 = path + [0, st["b"] * 0.62, 0]
        path2[:, 2] = z0
        M.bar(path2, ones * [0, max(0.0007, lv["least"] / 2), 0], ones * [0, 0, 0.0007], ("+A", "+B", "-A") if lv["solid"] else ("+B",))
    # the arms: from the rim's outer corner straight back, clear of the temple, to where the ear's top joins the head,
    # and down behind the ear
    ex, ey, ez = ear
    arm_h, arm_t = max(st["arm"][0], lv["least"]) / 2, st["arm"][1] / 2
    for s in (1, -1):
        hy = cy + st["b"] * 0.42
        far = corner[s]
        zc = z0 + bend(far)
        hinge = np.array([max(far + 0.0005, side(hy, zc - 0.02) + CLEAR[0]), hy, zc - 0.001])
        rest = np.array([0.0, ey + 0.026, ez + 0.012])
        rest[0] = side(rest[1], rest[2] + 0.016) + CLEAR[1]
        path = [np.array([far - st["rim"][0][0] * 0.4, hy, zc])] if lv["solid"] else []
        path.append(hinge)
        n = lv["arm"] - (2 if lv["solid"] else 1 if lv["arm"] > 1 else 0)
        for t in np.linspace(0, 1, n + 1)[1:]:
            q = hinge + (rest - hinge) * t
            q[0] = max(q[0], side(q[1], q[2]) + CLEAR[0] + (CLEAR[1] - CLEAR[0]) * t)
            path.append(q)
        if lv["arm"] > 1:
            # its tip goes in behind the ear, against the head (drawn on down behind it, it came out through the ear's own
            # hollow as a loose stub)
            q = rest + [0, -0.004, -0.010]
            q[0] = side(q[1], q[2]) - 0.004
            path.append(q)
        path = np.array(path) * [s, 1, 1]
        d = np.gradient(path, axis=0)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        across = np.array([float(s), 0, 0]) - np.outer(d[:, 0] * s, np.ones(3)) * d
        across /= np.maximum(1e-6, np.linalg.norm(across, axis=1, keepdims=True))
        up = np.cross(d, across) * s
        # (the tips that sit on the ears are sleeved: thicker than the wire)
        thin = np.linspace(1.0, 0.75, len(path))[:, None]
        M.bar(path, across * arm_t * thin, up * arm_h * thin, ("+A", "-A", "+B", "-B") if lv["solid"] else ("+A", "+B") if lv["arm"] > 1 else ("+A",), cap=lv["solid"])
    return M.done()


def frame(w, name, sex, style):
    """one pair, on the man's or the woman's face"""
    from hats import skin_at
    from wardrobe import Made
    st = STYLES[style]
    fig = w.figs[sex]
    L = faces.landmarks(fig)
    body, tris = w.surface("body_" + sex)
    tree = parts.tree(body, tris)
    k = 1.0 if sex == "m" else 0.96
    st = dict(st, a=st["a"] * k, b=st["b"] * k, bridge=st["bridge"] * k)
    eye = L["eye"]
    front = lambda x, y: skin_at(tree, [x, y, 0.0], [0, 0, 1.0]) or 0.0   # how far forward the face is there

    def side(y, z):
        """how far out the head itself is there (looked for from inside it: an ear in the way is not the head)"""
        hit = tree.ray_cast([0.0, y, z], [1.0, 0, 0], 0.2)
        return hit[3] if hit[3] is not None else 0.07
    cx = st["bridge"] / 2 + st["a"]
    cy = eye - 0.0035
    z0 = max(front(cx - 0.004, eye), front(cx + 0.004, eye)) + 0.012      # a finger off the eye
    bend = lambda x: -np.tan(WRAP) * np.maximum(0, np.abs(x) - st["bridge"] / 2)
    # clear of the brows and the cheeks all round, and on the nose
    need = 0.0
    for s in (1, -1):
        o, _ = outline(st, s, 24)
        need = max(need, max(front(s * cx + u, cy + v) + 0.0035 - (z0 + bend(s * cx + u)) for u, v in o))
    z0 += max(0.0, need)
    lay = (cx, cy, z0, bend, side, front, L["ear"])
    V, F, U, of = [], [], [], []
    for k, lv in enumerate(LEVELS):
        v, f, u = level(st, lv, lay)
        F += [[i + sum(map(len, V)) for i in q] for q in f]
        V.append(v)
        U += u
        of += [k] * sum(len(q) - 2 for q in f)
    V, of = np.concatenate(V), np.array(of)
    W = np.zeros((len(V), len(fig.skel.names)))
    W[:, fig.bone("Head")] = 1
    P = parts.Part(name, sex, fig.st.rest(V, W, fig.easy_mats), F, U, W, parts.GEAR, "specs", pose=V)
    P.lods = [P.tris[of == k] for k in range(len(LEVELS))]
    # (each level lit by its own faces only)
    n = np.zeros_like(P.pose)
    for l in P.lods:
        on = np.unique(l)
        n[on] = P.shade(l)[on]
    P.set_normals(n, fig.easy_mats)
    P.bound = True
    w.say("   ", name, [len(l) for l in P.lods], "triangles")
    c = np.full((32, 32, 3), float(bake.srgb(np.array(bake.NEUTRAL))))
    c[:, 16:] = 0.10
    return Made(P, "specs", (32, 32), c)


def recipes(w, add):
    for sex in "mf":
        for style in STYLES:
            head, n = (style[:-1], style[-1]) if style[-1].isdigit() else (style, "")
            name = f"{head}_{sex}{n}"
            add(name, lambda name=name, sex=sex, style=style: frame(w, name, sex, style))
