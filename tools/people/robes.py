"""Garments cut and hung here: the dishdasha, the abaya, the shalwar kameez, long skirts, the saree.

Each starts as a coarse shell round the body (MakeHuman's "tights" helper gives clean rings round the
trunk and arms), let out as the garment is cut, with a skirt of straight panels below the chest. That is
subdivided and dropped on the body with Blender's cloth simulation, so the folds are where cloth folds.
"""
import numpy as np
import cloth
import rig

MID = np.array([0, 0, 0.02])  # the trunk's middle line (x, z)


def wrap(a):
    return np.angle(np.exp(1j * a))


# the man's neck: how far forward its middle is at a height, and where a collar's foot runs round it
NECK_Z = lambda y: 0.042 + 0.32 * (np.minimum(y, 1.56) - 1.50)


def neck_angle(p):
    """round the neck, 0 at the throat"""
    return np.arctan2(p[..., 0], p[..., 2] - NECK_Z(p[..., 1]))


def collar_foot(p):
    """how high the seam of a stand collar is, on the side of the neck a point is on"""
    a = neck_angle(p)
    return 1.4825 - 0.0165 * np.cos(a) + 0.004 * np.sin(a) ** 2


class Shell:
    """The part of the tights a garment is cut from, on one figure: which faces, and how points move as it is let out."""

    def __init__(self, fig, waist=1.05, trunk=True, arms=True, sleeve_to=1.0, neck_to=9.0, legs=False):
        self.fig = fig
        ev = fig.easy
        tf = [[c[0] for c in q] for q in fig.base.group_faces("helper-tights")]
        # how far along the arm each point is: 0 the shoulder, 1 the wrist
        self.along = np.zeros(len(ev))
        for S in "lr":
            a, b, c = fig.at(f"upperarm_{S}"), fig.at(f"lowerarm_{S}"), fig.at(f"hand_{S}")
            L1, L2 = np.linalg.norm(b - a), np.linalg.norm(c - b)
            side = ev[:, 0] > 0 if S == "l" else ev[:, 0] < 0
            t1 = (ev - a) @ (b - a) / L1
            t2 = (ev - b) @ (c - b) / L2
            s = np.where(t2 > 0, L1 + t2, np.minimum(t1, L1)) / (L1 + L2)
            self.along = np.where(side & (fig.arm > 0.02), s, self.along)
        sel = []
        for q in tf:
            q = np.array(q)
            arm = fig.arm[q].mean() > 0.3
            if arm:
                if not arms or self.along[q].max() > sleeve_to + 0.02:
                    continue
            elif legs:
                if ev[q, 1].max() > waist:
                    continue
            else:
                if not trunk or ev[q, 1].min() <= waist or ev[q, 1].max() > neck_to:
                    continue
            sel.append(q.tolist())
        self.ids = np.array(sorted({i for q in sel for i in q}))
        m = {i: k for k, i in enumerate(self.ids)}
        self.faces = [[m[i] for i in q] for q in sel]
        self.A = fig.arm[self.ids]
        self.t = self.along[self.ids]
        self.W = fig.w[self.ids]


def straight(P, A, y_from, y_to, spread=0.14):
    """cut straight: below y_from, no point of the trunk is nearer the middle than those above it"""
    P = P.copy()
    th = np.arctan2(P[:, 0], P[:, 2] - MID[2])
    r = np.hypot(P[:, 0], P[:, 2] - MID[2])
    y = P[:, 1].copy()
    tr = np.nonzero(A < 0.5)[0]
    for i in tr[np.argsort(-y[tr])]:
        if y[i] > y_from:
            continue
        o = tr[(y[tr] > y[i]) & (y[tr] < y_to) & (np.abs(wrap(th[tr] - th[i])) < spread)]
        if len(o):
            r[i] = max(r[i], r[o].max())
            P[i, 0] = np.sin(th[i]) * r[i]
            P[i, 2] = MID[2] + np.cos(th[i]) * r[i]
    return P


class Cut:
    """One garment's cut: a shell let out, and a skirt. `coarse(ev)` gives its points round any body of the figure."""

    def __init__(self, fig, waist=1.05, hem=0.12, rows=24, ease=(0.018, 0.018), sleeve=(0.016, 0.012), droop=0.0,
                 girth=(0.27, 0.215), sleeve_to=1.0, neck_to=9.0, taper=0.0, chest=1.36, hip_ease=0.02, front=0.0, loose=0):
        self.fig = fig
        self.o = dict(waist=waist, hem=hem, rows=rows, ease=ease, sleeve=sleeve, droop=droop, girth=girth, chest=chest,
                      hip_ease=hip_ease, front=front, loose=loose)
        s = self.shell = Shell(fig, waist, sleeve_to=sleeve_to, neck_to=neck_to)
        F = [list(q) for q in s.faces]
        ls = [L for L in cloth.loops(F) if s.A[L].mean() < 0.5 and abs(fig.easy[s.ids[L], 1].mean() - waist) < 0.06]
        ring = max(ls, key=len)
        self.ring = np.array(ring)
        k = len(ring)
        self.n0 = len(s.ids)
        idx = [list(ring)]
        n = self.n0
        for _ in range(rows):
            idx.append(list(range(n, n + k)))
            n += k
        for r in range(rows):
            a, b = idx[r], idx[r + 1]
            for i in range(k):
                j = (i + 1) % k
                F.append([a[j], a[i], b[i], b[j]])
        self.faces = F
        self.n = n
        self.idx = idx
        self.ref = self.coarse(fig.easy)

    def coarse(self, ev):
        o, s, fig = self.o, self.shell, self.fig
        V = ev[s.ids]
        N = cloth.normals(V, s.faces)
        e = np.interp(V[:, 1], [o["waist"], o["chest"]], [o["ease"][1], o["ease"][0]])
        sl = np.interp(s.t, [0.1, 1.0], o["sleeve"])
        A = s.A
        off = V + N * (e * (1 - A) + sl * A)[:, None]
        # wide sleeves hang below the arm
        off[:, 1] -= o["droop"] * A * np.clip(s.t, 0, 1) * np.clip(-N[:, 1] + 0.3, 0, 1)
        if o["front"]:
            off[:, 2] += o["front"] * (1 - A) * np.clip(N[:, 2], 0, 1) * np.clip((o["chest"] - V[:, 1]) / 0.2, 0, 1)
        if o["loose"]:
            # cloth spans the chest rather than following it
            M = self.span if hasattr(self, "span") else cloth.neighbours(len(off), s.faces)
            self.span = M
            on = (np.clip((V[:, 1] - o["waist"]) / 0.05, 0, 1) * np.clip((1.47 - V[:, 1]) / 0.05, 0, 1) * (1 - A) * np.clip(N[:, 2] * 1.5, 0, 1))[:, None]
            for _ in range(int(o["loose"])):
                e2 = M @ off - off
                # (only ever outwards)
                off = off + 0.6 * on * np.maximum((e2 * N).sum(1, keepdims=True), 0) * N
        off = straight(off, A, o["chest"], o["chest"] + 0.03)
        base = off[self.ring]
        tb = np.arctan2(base[:, 0], base[:, 2] - MID[2])
        rb = np.hypot(base[:, 0], base[:, 2] - MID[2])
        body = ev[:13380]
        hip = (body[:, 1] > 0.74) & (body[:, 1] < 1.0) & (fig.arm[:13380] < 0.1)
        hp = body[hip]
        ht = np.arctan2(hp[:, 0], hp[:, 2] - MID[2])
        hr = np.hypot(hp[:, 0], hp[:, 2] - MID[2])
        rh = np.array([hr[np.abs(wrap(ht - t)) < 0.12].max() for t in tb])
        for _ in range(3):
            rh = (rh + np.roll(rh, 1) + np.roll(rh, -1)) / 3
        out = [off]
        gx, gz = o["girth"]
        for k in range(1, o["rows"] + 1):
            f = k / o["rows"]
            y = base[:, 1] + (o["hem"] - base[:, 1]) * f
            h = np.clip((base[:, 1] - y) / 0.2, 0, 1)
            r = rb + (np.maximum(rb, rh + o["hip_ease"]) - rb) * h
            ell = np.hypot(np.sin(tb) * gx, np.cos(tb) * gz)
            r = r + (np.maximum(r, ell) - r) * f
            out.append(np.stack([np.sin(tb) * r, y, MID[2] + np.cos(tb) * r], 1))
        return np.concatenate(out)

    def weights(self):
        """the trunk and sleeves follow what they lie on; the skirt follows the legs under it, each side its
        own, the middle both (and the shader keeps it outside whichever leg reaches further: see people/material.ts)"""
        W = np.zeros((self.n, len(self.fig.skel.names)))
        W[: self.n0] = self.shell.W
        W[self.n0:] = skirt_weights(self.fig, self.ref[self.n0:])
        # where the trunk meets the skirt: no legs' weights from the body above, so there's no step
        k = np.clip((self.ref[: self.n0, 1] - 1.0) / 0.1, 0, 1) * 0 + 1
        W[: self.n0] *= k[:, None]
        return W / W.sum(1, keepdims=True)

    def refine(self, uv, levels):
        """the finer mesh the simulation works on: points, faces, corners' uv, where each point is on the
        uncut pattern, weights, and how the cut moves for each body shape"""
        v = self.ref
        W = self.weights()
        extra = [self.coarse(self.fig.shape[k]["easy"]) - v for k in ("heavy", "thin", "muscle")]
        attrs = np.concatenate([W, *extra], 1)
        f, u = self.faces, uv
        for _ in range(levels):
            v, f, u, attrs = cloth.subdivide(v, f, u, attrs)
        b = W.shape[1]
        return v, f, u, attrs[:, :b], [attrs[:, b + 3 * i: b + 3 * i + 3] for i in range(3)]


class Trousers:
    """Loose trousers: the tights' legs let out, straighter than the leg, cut off at `hem`."""

    def __init__(self, fig, waist=1.06, hem=0.10, ease=(0.012, 0.030, 0.022), straight_leg=0.7):
        self.fig = fig
        self.o = dict(waist=waist, hem=hem, ease=ease, straight=straight_leg)
        s = self.shell = Shell(fig, waist, trunk=False, arms=False, legs=True)
        keep = [q for q in s.faces if fig.easy[s.ids[q], 1].min() > hem - 0.012]
        used = np.unique(np.concatenate(keep))
        m = {i: k for k, i in enumerate(used)}
        s.ids, s.W, s.A, s.t = s.ids[used], s.W[used], s.A[used], s.t[used]
        self.faces = [[m[i] for i in q] for q in keep]
        self.n = self.n0 = len(s.ids)
        self.side = np.where(fig.rest[s.ids, 0] > 0, 1.0, -1.0)
        self.ref = self.coarse(fig.easy)

    def coarse(self, ev):
        o, s, fig = self.o, self.shell, self.fig
        V = ev[s.ids]
        N = cloth.normals(V, self.faces)
        y = V[:, 1]
        e = np.interp(y, [o["hem"], 0.5, 0.85, o["waist"]], [o["ease"][2], o["ease"][2], o["ease"][1], o["ease"][0]])
        P = V + N * e[:, None]
        # below the seat a leg is a straight tube: no nearer its own middle than higher up
        for S, d in (("l", 1), ("r", -1)):
            a, b = fig.at(f"thigh_{S}"), fig.at(f"foot_{S}")
            on = (fig.rest[s.ids, 0] * d > 0) & (y < 0.80)
            i = np.nonzero(on)[0]
            i = i[np.argsort(-y[i])]
            t = np.clip((a[1] - P[i, 1]) / (a[1] - b[1]), 0, 1)
            c = a + np.outer(t, b - a)
            th = np.arctan2(P[i, 0] - c[:, 0], P[i, 2] - c[:, 2])
            r = np.hypot(P[i, 0] - c[:, 0], P[i, 2] - c[:, 2])
            r0 = r.copy()
            for k in range(len(i)):
                up = np.abs(wrap(th[:k] - th[k])) < 0.25
                if up.any():
                    r[k] = max(r[k], r[k] + (np.median(r[:k][up]) * 0.97 - r[k]) * o["straight"])
            r = np.maximum(r, r0)
            P[i, 0] = c[:, 0] + np.sin(th) * r
            P[i, 2] = c[:, 2] + np.cos(th) * r
            P[i, 0] = np.where(P[i, 0] * d < 0.004, 0.004 * d, P[i, 0])
        return P

    def weights(self):
        return self.shell.W / self.shell.W.sum(1, keepdims=True)

    refine = Cut.refine

    def labels(self):
        out = []
        for q in self.faces:
            c = self.ref[q].mean(0)
            leg = "l" if self.side[q].mean() > 0 else "r"
            a, b = self.fig.at(f"thigh_{leg}"), self.fig.at(f"foot_{leg}")
            t = np.clip((a[1] - c[1]) / (a[1] - b[1]), 0, 1)
            out.append(leg + ("f" if c[2] > (a + t * (b - a))[2] else "b"))
        return out


class Strip:
    """A length of cloth laid over the body along a path (a saree's end, a dupatta).
    path: rows of (left edge, right edge), each a point (x, y, z); z None: on the front, 'b': on the back"""

    def __init__(self, fig, path, over, rows=44, cols=14, gap=0.014):
        import parts
        self.fig = fig
        key = np.linspace(0, 1, len(path))
        L = np.array([p[0] for p in path], float)
        R = np.array([p[1] for p in path], float)
        t = np.linspace(0, 1, rows)
        from scipy.interpolate import PchipInterpolator as Curve
        L, R = Curve(key, L)(t), Curve(key, R)(t)
        u = np.linspace(0, 1, cols)
        P = (L[:, None] * (1 - u[None, :, None]) + R[:, None] * u[None, :, None]).reshape(-1, 3)
        F = [[r * cols + c, r * cols + c + 1, (r + 1) * cols + c + 1, (r + 1) * cols + c] for r in range(rows - 1) for c in range(cols - 1)]
        M = cloth.neighbours(len(P), F)
        for t_ in over:
            P = parts.push_out(P, t_, gap, M, spread=6, wide=10, close=6, reach=0.2)
        self.ref, self.faces, self.n = P, F, len(P)
        self.n0 = 0
        # flat, as cut: its own rows and columns
        across = np.linalg.norm(P.reshape(rows, cols, 3)[:, 1:] - P.reshape(rows, cols, 3)[:, :-1], axis=2).sum(1).mean()
        self.flat = np.array([[c / (cols - 1), r / (rows - 1)] for r in range(rows) for c in range(cols)])
        self.rows, self.cols, self.across = rows, cols, across


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def skirt_weights(fig, P, split=0.10, knee=(0.44, 0.62)):
    """skin weights of cloth hanging round the legs, by where it hangs (standing easy)"""
    ix = fig.skel.index
    W = np.zeros((len(P), len(ix)))
    y = P[:, 1]
    pelvis = smoothstep(0.80, 0.98, y)
    calf = 1 - smoothstep(*knee, y)
    spine = smoothstep(0.98, 1.10, y)
    left = smoothstep(-split, split, P[:, 0])
    W[:, ix["pelvis"]] = pelvis * (1 - spine)
    W[:, ix["spine_01"]] = pelvis * spine
    for s, k in (("l", left), ("r", 1 - left)):
        W[:, ix[f"thigh_{s}"]] = (1 - pelvis) * (1 - calf) * k
        W[:, ix[f"calf_{s}"]] = (1 - pelvis) * calf * k
    return W


def unwrap(v, faces, label, margin=0.008):
    """lay the cloth flat: cut where neighbouring faces' labels differ, and pack the pieces in a square.
    Returns the uv of every face's corners."""
    import bpy
    cloth.fresh()
    ob = cloth.mesh_object("flat", v, faces)
    me = ob.data
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    ef = {}
    for fi, q in enumerate(faces):
        for a, b in zip(q, q[1:] + q[:1]):
            ef.setdefault((min(a, b), max(a, b)), []).append(fi)
    for e in me.edges:
        fs = ef[(min(e.vertices), max(e.vertices))]
        e.use_seam = len(fs) > 1 and label[fs[0]] != label[fs[1]]
    me.uv_layers.new(name="uv")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.unwrap(method="ANGLE_BASED", margin=margin)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, rotate_method="AXIS_ALIGNED", margin=margin)
    bpy.ops.object.mode_set(mode="OBJECT")
    u = np.empty(len(me.loops) * 2)
    me.uv_layers["uv"].data.foreach_get("uv", u)
    u = u.reshape(-1, 2)
    return [u[p.loop_start: p.loop_start + p.loop_total].copy() for p in me.polygons]


def robe_labels(cut):
    """front, back, and each sleeve's upper and lower halves"""
    P, A = cut.ref, np.concatenate([cut.shell.A, np.zeros(cut.n - cut.n0)])
    out = []
    fig = cut.fig
    for q in cut.faces:
        c = P[q].mean(0)
        if A[q].mean() > 0.5:
            S = "l" if c[0] > 0 else "r"
            a, b, w = fig.at(f"upperarm_{S}"), fig.at(f"lowerarm_{S}"), fig.at(f"hand_{S}")
            a, b = (b, w) if np.dot(c - b, w - b) > 0 else (a, b)
            t = np.clip(np.dot(c - a, b - a) / np.dot(b - a, b - a), 0, 1)
            out.append(("up_" if (c - (a + t * (b - a)))[2] > 0 else "lo_") + S)
        else:
            out.append("front" if abs(np.arctan2(c[0], c[2] - MID[2])) < np.pi / 2 else "back")
    return out


def hang(fig, v, faces, pin=None, over=(), **k):
    """drop the cloth on the figure standing easy (its hands left out, or they'd catch the cloth), and on
    what else it's worn over: (points, faces)"""
    under = fig.under
    body = [q for q in fig.faces if fig.hand[q].max() < 0.5]
    for p, f in over:
        body = body + [[int(i) + len(under) for i in q] for q in f]
        under = np.concatenate([under, p])
    return cloth.drape(v, faces, under, body, pin=pin, **k)
