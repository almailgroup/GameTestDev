"""Glasses and sunglasses, made to measure: each frame is drawn round the wearer's own eyes, set a finger off the
lashes, its bridge on the nose, and its arms run back along the temples to the ears and hook down behind them
(no arm ends in the air). STYLES are the frames; one small picture does them all: its left half the frame, its
right half the dark of a sunglass lens."""
import numpy as np

import bake
import faces
import parts

# a: half a lens's width, b: half its height, n: how square (2 an oval, 4 nearly a rectangle), bridge: between the lenses,
# rim: (how wide the rim is seen from in front, how deep) top and bottom, m; drop: an aviator's teardrop; lift: the outer
# top corner raised (a cat's eye); bar: a second bar over the bridge; dark: sunglass lenses; arm: (how tall, how thick)
STYLES = {
    "glasses": dict(a=0.0255, b=0.0190, n=3.4, bridge=0.017, rim=((0.0034, 0.0036), (0.0030, 0.0036)), arm=(0.0046, 0.0016)),
    "glasses2": dict(a=0.0260, b=0.0165, n=4.0, bridge=0.017, rim=((0.0012, 0.0014), (0.0012, 0.0014)), arm=(0.0016, 0.0011)),
    "glasses3": dict(a=0.0225, b=0.0215, n=2.0, bridge=0.019, rim=((0.0012, 0.0014), (0.0012, 0.0014)), arm=(0.0016, 0.0011)),
    "glasses4": dict(a=0.0260, b=0.0185, n=3.0, bridge=0.017, rim=((0.0042, 0.0034), (0.0008, 0.0010)), arm=(0.0040, 0.0015)),
    "glasses5": dict(a=0.0275, b=0.0225, n=2.7, bridge=0.016, rim=((0.0026, 0.0030), (0.0024, 0.0030)), arm=(0.0036, 0.0015), lift=0.002),
    "shades": dict(a=0.0265, b=0.0205, n=3.2, bridge=0.017, rim=((0.0036, 0.0038), (0.0030, 0.0038)), arm=(0.0050, 0.0017), dark=True),
    "shades2": dict(a=0.0285, b=0.0235, n=2.3, bridge=0.016, rim=((0.0011, 0.0013), (0.0011, 0.0013)), arm=(0.0015, 0.0011), dark=True, drop=0.22, bar=True),
    "shades3": dict(a=0.0295, b=0.0255, n=2.5, bridge=0.016, rim=((0.0034, 0.0034), (0.0030, 0.0034)), arm=(0.0052, 0.0016), dark=True, lift=0.004),
}
ROUND = 24                     # points round a rim
WRAP = np.radians(7)           # how far the frame's front is bent round the face
FRAME, LENS = (0.25, 0.5), (0.75, 0.5)


def outline(st, side):
    """a rim's middle line, from in front: (ROUND, 2) from the lens's middle (x out towards the temple for side 1), and
    how much of each point is its top"""
    t = (np.arange(ROUND) + 0.5) / ROUND * 2 * np.pi
    c, s = np.cos(t), np.sin(t)
    n = st["n"]
    u = st["a"] * np.sign(c) * np.abs(c) ** (2 / n)
    v = st["b"] * np.sign(s) * np.abs(s) ** (2 / n)
    if st.get("drop"):
        # a teardrop: deeper below, and deepest towards the cheek
        low = np.clip(-v / st["b"], 0, 1)
        v = v * (1 + st["drop"] * low * (0.6 + 0.4 * u / st["a"]))
        u = u * (1 - 0.10 * low * (u < 0))
    if st.get("lift"):
        v = v + st["lift"] * np.clip(u / st["a"], 0, 1) ** 2 * np.clip(v / st["b"] + 0.4, 0, 1)
    return np.stack([u * side, v], 1), np.clip(v / st["b"] * 2 + 0.5, 0, 1)


class Mesh:
    def __init__(self):
        self.V, self.F, self.U, self.n = [], [], [], 0

    def sweep(self, path, A, B, closed, uv=FRAME, caps=True):
        """a bar along `path`, its section a diamond squared off: half as wide as A one way, B the other"""
        n = len(path)
        ring = np.stack([path + A + B * 0.45, path - A + B * 0.45, path - A - B * 0.45, path + A - B * 0.45,
                         path + A * 0.45 + B, path - A * 0.45 + B, path - A * 0.45 - B, path + A * 0.45 - B], 1)
        ring = ring[:, [0, 4, 5, 1, 2, 6, 7, 3]]
        m = ring.shape[1]
        at = self.n
        self.V.append(ring.reshape(-1, 3))
        F = []
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            for k in range(m):
                l = (k + 1) % m
                F.append([at + i * m + k, at + j * m + k, at + j * m + l, at + i * m + l])
        if caps and not closed:
            F.append([at + k for k in range(m)][::-1])
            F.append([at + (n - 1) * m + k for k in range(m)])
        # (its outside out, whichever way the path runs)
        q = ring.reshape(-1, 3)[np.array(F[0]) - at]
        if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), q.mean(0) - (path[0] + path[1]) / 2) < 0:
            F = [f[::-1] for f in F]
        self.F += F
        self.n += n * m
        return at

    def fan(self, ring, mid, uv=LENS):
        at = self.n
        self.V.append(np.concatenate([ring, mid[None]]))
        n = len(ring)
        F = [[at + k, at + (k + 1) % n, at + n] for k in range(n)]
        if np.cross(ring[1] - ring[0], mid - ring[0])[2] < 0:   # (facing forward)
            F = [f[::-1] for f in F]
        self.F += F
        self.n += n + 1
        return at, n + 1


def frame(w, name, sex, style):
    """one pair, on the man's or the woman's face"""
    from hats import skin_at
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
    M = Mesh()
    rims, lens = [], []
    bend = lambda x: -np.tan(WRAP) * np.maximum(0, np.abs(x) - st["bridge"] / 2)
    lines = {}
    for s in (1, -1):
        o, top = outline(st, s)
        P = np.stack([s * cx + o[:, 0], cy + o[:, 1], z0 + bend(s * cx + o[:, 0])], 1)
        lines[s] = (P, o, top)
    # clear of the brows and the cheeks all round, and on the nose
    need = 0.0
    for s in (1, -1):
        P = lines[s][0]
        need = max(need, max(front(p[0], p[1]) + 0.0035 - p[2] for p in P))
    z0 += max(0.0, need)
    for s in (1, -1):
        P, o, top = lines[s]
        P = P + [0, 0, max(0.0, need)]
        out = np.stack([o[:, 0] / st["a"] ** 2, o[:, 1] / st["b"] ** 2, 0 * top], 1)
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        wide = (st["rim"][1][0] + (st["rim"][0][0] - st["rim"][1][0]) * top) / 2
        deep = (st["rim"][1][1] + (st["rim"][0][1] - st["rim"][1][1]) * top) / 2
        M.sweep(P, out * wide[:, None], np.outer(deep, [0, 0, 1.0]), True)
        rims.append(P)
        if st.get("dark"):
            inner = P - out * wide[:, None] * 0.6
            lens.append(M.fan(inner, np.array([s * cx, cy, z0 + bend(s * cx) + 0.0012])))
    # the bridge: from one rim to the other over the nose
    arm_h, arm_t = st["arm"][0] / 2, st["arm"][1] / 2
    by = cy + st["b"] * (0.45 if not st.get("drop") else 0.15)
    half = st["bridge"] / 2 + st["rim"][0][0]
    x = np.linspace(-half, half, 7)
    nose = max(front(0.0, by), front(0.0, by - 0.004)) + 0.0015
    path = np.stack([x, by + 0.0012 * (1 - (x / half) ** 2), np.maximum(z0 + 0.0008 * (1 - (x / half) ** 2), nose * (1 - (x / half) ** 2))], 1)
    bw = max(st["rim"][0][0], 0.0016) / 2
    M.sweep(path, np.outer(np.ones(7), [0, bw, 0]), np.outer(np.ones(7), [0, 0, max(st["rim"][0][1], 0.0014) / 2]), False, caps=False)
    if st.get("bar"):
        path2 = path + [0, st["b"] * 0.62, 0]
        path2[:, 2] = z0
        M.sweep(path2, np.outer(np.ones(7), [0, 0.0006, 0]), np.outer(np.ones(7), [0, 0, 0.0006]), False, caps=False)
    # the arms: from the rim's outer corner back along the temple, over the ear's root and down behind it
    ex, ey, ez = L["ear"]
    for s in (1, -1):
        P = rims[0] if s > 0 else rims[1]
        hy = cy + st["b"] * 0.42
        far = np.abs(P[:, 0]).max()
        hx = max(far + 0.0005, side(hy, z0 - 0.02) + 0.004)
        hinge = np.array([hx, hy, z0 + bend(far) - 0.001])
        rest = np.array([0.0, ey + 0.026, ez + 0.012])          # where the ear's top joins the head
        rest[0] = side(rest[1], rest[2] + 0.016) + 0.0015
        path = [np.array([far - st["rim"][0][0] * 0.4, hy, z0 + bend(far)]), hinge]
        for t in (0.15, 0.3, 0.45, 0.6, 0.75, 0.88):
            p = hinge + (rest - hinge) * t
            p[0] = max(p[0], side(p[1], p[2]) + 0.003)
            path.append(p)
        path.append(rest)
        # the hook: down behind the ear, close to the head
        for dy, dz in ((-0.006, -0.012), (-0.017, -0.019), (-0.028, -0.022)):
            p = rest + [0, dy, dz]
            p[0] = side(p[1], p[2]) + 0.0015
            path.append(p)
        path = np.array(path) * [s, 1, 1]
        d = np.gradient(path, axis=0)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        across = np.array([1.0, 0, 0]) - np.outer(d[:, 0], np.ones(3)) * d
        across /= np.maximum(1e-6, np.linalg.norm(across, axis=1, keepdims=True))
        up = np.cross(across, d)
        thin = np.linspace(1.0, 0.62, len(path))[:, None]
        M.sweep(path, up * arm_h * thin, across * arm_t, False)
    V = np.concatenate(M.V)
    U = [np.tile(FRAME, (len(q), 1)) for q in M.F]
    for at, n in lens:
        for i, q in enumerate(M.F):
            if at <= q[0] < at + n:
                U[i] = np.tile(LENS, (len(q), 1))
    W = np.zeros((len(V), len(fig.skel.names)))
    W[:, fig.bone("Head")] = 1
    made = w.shaped(name, sex, V, M.F, U, W, parts.GEAR, (32, 32), (900, 260, 80), ao=(1, 0))
    made.tile = made.part.tile = "specs"
    c = np.full((32, 32, 3), float(bake.srgb(np.array(bake.NEUTRAL))))
    c[:, 16:] = 0.10
    made.colour = c
    return made


def recipes(w, add):
    for sex in "mf":
        for style in STYLES:
            head, n = (style[:-1], style[-1]) if style[-1].isdigit() else (style, "")
            name = f"{head}_{sex}{n}"
            add(name, lambda name=name, sex=sex, style=style: frame(w, name, sex, style))
