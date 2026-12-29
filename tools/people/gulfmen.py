"""What tells one Gulf country's dress from the next, past the headcloth itself (headcloth.py): a turban wound of the same
square, worn without a cord in the Emirates and Oman; the kumma, Oman's embroidered cap; the two long cords that hang
from the back of a Qatari's agal; the tassel at the neck of a robe cut without a collar (long in the Emirates, a finger
long and to one side in Oman); the turned-down collar and the cuffs of a Saudi or Qatari robe.

The robe is the one robe: where it's worn without its collar the game presses that flat (people/build.ts), and the
band made here lies over where it was."""
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

import bake
import hats
import parts
import robes
from robes import smoothstep as step

SEAM = 1.495                   # where the robe's collar is set on at the side of the neck, m, as he stands


def like(w, piece, V, near=6):
    """bones' weights for points that go with the piece they lie on"""
    P = w.finished(piece).part
    far, at = cKDTree(P.pose).query(V, k=near)
    k = 1 / (far + 0.004)
    W = (P.W[at] * k[..., None]).sum(1)
    return W / W.sum(1, keepdims=True)


def outside(tree, o, d, reach=0.3):
    """how far out from `o` along `d` it is to the outside of what's there"""
    d = np.asarray(d, float) / np.linalg.norm(d)
    far = hats.skin_at(tree, o, d, reach)
    return 0.0 if far is None else far


# ------------------------------------------------------------------------------------------- the turban

def turban(w):
    """Wound round the head over the forehead and the tops of the ears, turn over turn: the turns climb to either side from
    where they cross in front, the crown shows between them, and the point of the cloth hangs at the nape."""
    fig = w.figs["m"]
    L = hats.faces.landmarks(fig)
    c = hats.middle(fig) + [0, -0.002, -0.004]
    tree = parts.tree(*w.surface("body_m"))
    brow, nape = L["eye"] + 0.040, L["eye"] - 0.024
    rim = lambda a: nape + (brow - nape) * (0.5 + 0.5 * np.cos(a)) ** 0.8

    # the head itself, from its middle, all round and up: the turns lie on it
    A, E = np.linspace(-np.pi, np.pi, 49), np.linspace(-0.6, np.pi / 2, 24)
    skull = np.array([[outside(tree, c, [np.cos(e) * np.sin(q), np.sin(e), np.cos(e) * np.cos(q)], 0.2) for e in E] for q in A])
    skull = ndimage.gaussian_filter(skull, (1.5, 1.0), mode=("wrap", "nearest"))

    turns = lambda h, q: h * 5.4 - 1.5 * np.abs(np.sin(q * 0.5 + 0.06)) + 0.25 * np.cos(q * 2 + 1)

    def shell(cols, rows):
        a = np.linspace(-np.pi, np.pi, cols + 1)
        e0 = np.arctan2(rim(a) - c[1], 0.092)
        h = np.linspace(0, 1, rows + 1) ** 0.9
        e = e0[:, None] + (np.pi / 2 - e0[:, None]) * h
        q = a[:, None] * np.ones(rows + 1)
        r = ndimage.map_coordinates(skull, [(q + np.pi) / (2 * np.pi) * 48, (e + 0.6) / (np.pi / 2 + 0.6) * 23], order=1, mode="nearest")
        # (each turn a roll of cloth, the one over it lapping it; slantwise, crossing over the forehead)
        way = turns(h, q)
        on = way % 1
        roll = on ** 0.45 * np.clip((1 - on) / 0.22, 0, 1) ** 0.6
        band = step(0.86, 0.62, h)
        thick = 0.007 + 0.013 * step(0.0, 0.30, h) * step(0.95, 0.55, h)
        creases = 0.0011 * np.sin(way * 2 * np.pi * 3 + 3 * np.sin(q * 2))
        r = r + thick + (0.0105 * roll + creases) * band * step(0, 0.10, h + 0.04) + 0.0015 * (1 - band) * np.sin(q * 5) * np.cos(e)
        return c + np.stack([r * np.cos(e) * np.sin(q), r * np.sin(e), r * np.cos(e) * np.cos(q)], -1), a

    def level(cols, rows, lining, tail):
        G, a = shell(cols, rows)
        S = hats.Sheets()
        S.add(G, (0.0, 0.0, 1.0, 0.80), c)
        if lining:
            S.add(hats.lined(tree, c, G, 0.018, bead=0.003, thick=0.012)[:, lining][:, ::-1], (0.0, 0.82, 1.0, 0.88), c + [0, 0.5, 0])
        # the point of the cloth, out from under the turns at the back
        n, m = tail
        t = np.linspace(0, 1, n)
        T = np.zeros((n, m, 3))
        for i, k in enumerate(t):
            y = nape + 0.012 - 0.125 * k
            half = 0.052 * (1 - k) ** 0.8 + 0.003
            for j, s in enumerate(np.linspace(-1, 1, m)):
                x = s * half
                back = outside(tree, np.array([x, y, 0.02]), [0, 0, -1])
                T[i, j] = [x, y, 0.02 - back - 0.009 - 0.003 * np.cos(s * 4)]
        S.add(T, (0.0, 0.90, 0.5, 1.0), c + [0, -0.05, 0])
        return S
    size = (256, 128)
    made = hats.build(w, "gahfiya_turban", fig, parts.HEAD, size, [level(56, 18, [0, 1, 2, 3, 5], (7, 5)), level(22, 8, [0, 3, 5], (4, 3)), level(11, 4, None, (2, 2))], ao=(0.40, 0.60))
    # where one turn goes in under the next it's dark, and creases run along each
    u, v = np.meshgrid((np.arange(size[0]) + 0.5) / size[0], (np.arange(size[1]) + 0.5) / size[1])
    h, q = np.clip(v / 0.80, 0, 1) ** 0.9, (u * 2 - 1) * np.pi
    way = turns(h, q)
    on, band = way % 1, step(0.92, 0.66, h) * (v < 0.80)
    made.colour = made.colour * (1 - band * (0.42 * np.exp(-(((on + 0.5) % 1 - 0.5) / 0.07) ** 2) + 0.07 * np.sin(way * 2 * np.pi * 3 + 3 * np.sin(q * 2))))[..., None]
    high = 0.0035 * on ** 0.45 * np.clip((1 - on) / 0.2, 0, 1) ** 0.6 + 0.0007 * np.sin(way * 2 * np.pi * 3 + 3 * np.sin(q * 2))
    made.normal = bake.encode_normal(np.clip(bake.slope(ndimage.gaussian_filter(high * band, 0.7), 0.62, size), -0.8, 0.8))
    return made


# ------------------------------------------------------------------------------------------- the kumma

def kumma(w):
    """a round cap with an upright wall and a flat, softly dented top, worked all over in thread (the shader draws the work)"""
    fig = w.figs["m"]
    L = hats.faces.landmarks(fig)
    tree = parts.tree(*w.surface("body_m"))
    c = hats.middle(fig)
    low = L["eye"] + 0.050

    def level(cols, wall, top):
        a = np.linspace(-np.pi, np.pi, cols + 1)
        rows = []
        # (rests on the head all round, and stands straight up from there)
        base = np.array([outside(tree, [0, low + 0.010 - 0.010 * (1 - np.cos(q)), c[2] - 0.004], [np.sin(q), 0, np.cos(q)], 0.2) for q in a]) + 0.0055
        for up in np.linspace(0, 1, wall):
            r = base * (1 - 0.13 * up ** 2) - 0.004 * step(0.8, 1.0, up)
            rows.append((r, low - 0.010 * (1 - np.cos(a)) + 0.066 * up))
        for k in np.linspace(0, 1, top + 1)[1:]:
            rows.append((base * 0.86 * np.cos(k * np.pi / 2) ** 0.8, low - 0.010 * (1 - np.cos(a)) * (1 - k) + 0.066 + 0.006 * np.sin(k * np.pi) * (1 + 0.35 * np.sin(a * 2)) + 0.010 * np.sin(k * np.pi / 2)))
        G = np.stack([np.stack([np.sin(a) * r, y, c[2] - 0.004 + np.cos(a) * r], -1) for r, y in rows], 1)
        S = hats.Sheets()
        v = np.concatenate([np.linspace(1, 0.45, wall), np.linspace(0.45, 0.0, top + 1)[1:]])
        uv = np.stack([np.linspace(0, 1, cols + 1)[:, None] * np.ones(len(v)), np.ones(cols + 1)[:, None] * v], -1)
        S.add(G, None, c, uv=uv)
        return S
    return hats.build(w, "gahfiya_kumma", fig, parts.HEAD, (192, 64), [level(36, 5, 4), level(18, 3, 2), level(10, 2, 1)], ao=(0.7, 0.3))


# ------------------------------------------------------------------------------------------- cords and tassels

def cord(S, line, r, sides, box, inside=(0, 0, 0)):
    """a round cord along a line of points; r: how thick at each"""
    line = np.asarray(line, float)
    along = np.gradient(line, axis=0)
    along /= np.maximum(1e-9, np.linalg.norm(along, axis=1, keepdims=True))
    one = np.cross(along, [0.0, 0.0, 1.0])
    one /= np.maximum(1e-9, np.linalg.norm(one, axis=1, keepdims=True))
    two = np.cross(one, along)
    q = np.linspace(0, 2 * np.pi, sides + 1)
    G = line[:, None] + (one[:, None] * np.cos(q)[None, :, None] + two[:, None] * np.sin(q)[None, :, None]) * np.asarray(r)[:, None, None]
    # (its outside out: against the middle of the cord there)
    i = len(line) // 2
    S.add(G, box, (line[i] + line[min(i + 1, len(line) - 1)]) / 2)


TASSEL = ((0.0, 0.0022), (0.02, 0.0050), (0.07, 0.0062), (0.12, 0.0036), (0.15, 0.0034), (0.24, 0.0062), (0.85, 0.0075), (1.0, 0.0066))   # a knot, a neck, its threads: how far down, how thick


def tassel(S, top, down, long, sides, box, fine=True, by=1.0):
    k = TASSEL if fine else (TASSEL[0], TASSEL[2], TASSEL[4], TASSEL[-1])
    line = np.array([np.asarray(top) + np.asarray(down) * long * t for t, _ in k])
    cord(S, line, [r * by for _, r in k], sides, box)


def threads(made, box):
    """a tassel's threads, side by side, drawn down that part of its picture"""
    h, w_ = made.colour.shape[:2]
    v, u = np.mgrid[0:h, 0:w_]
    u, v = (u + 0.5) / w_, (v + 0.5) / h
    on = (u >= box[0]) & (u <= box[2]) & (v >= box[1]) & (v <= box[3])
    made.colour = np.where(on[..., None], made.colour * (1 - 0.30 * (0.5 + 0.5 * np.sin(v * h * 1.6))[..., None]), made.colour)


def tail(w):
    """the two long cords from the back of a Qatari's agal, each ending in a tassel, down the back of the headcloth (the game
    lays them on whichever way that's worn: people/build.ts)"""
    fig = w.figs["m"]
    tree = parts.tree(*w.surface("ghutra_back"))
    G = w.finished("agal").part.pose
    ring = G[(np.abs(G[:, 0]) < 0.012) & (G[:, 2] < 0)]
    top = ring[:, 1].mean()

    def level(n, sides, fine):
        S = hats.Sheets()
        for d in (1, -1):
            y = np.linspace(top + 0.002, top - 0.345, n)
            x = d * (0.006 + 0.012 * np.linspace(0, 1, n) ** 0.7)
            z = np.array([0.04 - outside(tree, np.array([a, b, 0.04]), [0, 0, -1], 0.4) for a, b in zip(x, y)])
            # (a cord spans the hollows)
            for _ in range(8):
                z[1:-1] = np.minimum(z[1:-1], (z[:-2] + z[2:]) / 2)
            line = np.stack([x, y, z - 0.004], 1)
            cord(S, line, np.full(n, 0.0025), sides, (0.0, 0.0, 1.0, 0.45))
            way = line[-1] - line[-2]
            tassel(S, line[-1], way / np.linalg.norm(way), 0.052, sides + (2 if fine else 0), (0.0, 0.5, 1.0, 1.0), fine, 1.1)
        return S
    made = hats.build(w, "agal_tail", fig, parts.GEAR, (32, 64), [level(12, 5, True), level(4, 3, False), level(3, 3, False)], ao=(0.6, 0.4), weigh=lambda V: like(w, "ghutra_back", V))
    threads(made, (0.0, 0.62, 1.0, 1.0))
    return made


# ------------------------------------------------------------------------------------------- robes without a collar

def ring(w, a, start, wide, off, rows):
    """a band lying on the robe round the neck: from where the collar was sewn, `wide` m down the cloth, whichever way that slopes"""
    tree = parts.tree(*w.surface("dishdasha"))
    d = np.stack([np.sin(a), 0 * a, np.cos(a)], 1)
    far = lambda y, k: outside(tree, np.array([0, y, 0.040]), k, 0.25)
    out = []
    for k in d:
        y0 = robes.collar_foot(np.array([k[0] * 0.06, 1.48, robes.NECK_Z(1.48) + k[2] * 0.06])) + start
        ys = y0 - np.arange(0, 60) * 0.0008
        r = np.array([far(y, k) or np.nan for y in ys])
        ok = ~np.isnan(r)
        r = np.interp(np.arange(60), np.flatnonzero(ok), r[ok]) if ok.any() else np.full(60, 0.06)
        r = np.maximum.accumulate(r)
        long = np.concatenate([[0], np.cumsum(np.hypot(np.diff(r), np.diff(ys)))])
        out.append([(np.interp(t * wide, long, ys), np.interp(t * wide, long, r)) for t in rows])
    out = np.array(out)
    for _ in range(3):
        out[1:-1] = (out[:-2] + 2 * out[1:-1] + out[2:]) / 4
        out[0] = out[-1] = (out[1] + 2 * out[0] + out[-2]) / 4
    y, r = out[..., 0], out[..., 1] + off
    return np.stack([d[:, None, 0] * r, y, 0.040 + d[:, None, 2] * r], -1)


def neck(w, name, long, aside, wide):
    """the worked band round the neck of a robe without a collar, and the tassel that hangs from it. long: the tassel, m;
    aside: how far to the wearer's right of the middle; wide: the band, m"""
    fig = w.figs["m"]
    tree = parts.tree(*w.surface("dishdasha"))

    def level(cols, sides, fine, thick):
        S = hats.Sheets()
        # (over where the collar was pressed flat, and in to the neck behind it)
        R = ring(w, np.linspace(-np.pi, np.pi, cols + 1), 0.003, wide, 0.0052, (0, 0.5, 1))
        top, mid, low = R[:, 0], R[:, 1] + [0, 0.0008, 0], R[:, 2]
        up = top + (np.array([0, 0, 0.040]) - top) * [0.10, 0, 0.10] + [0, 0.0012, 0]
        rows = [up, top, mid, low] if fine else [top + [0, thick, 0], low]
        S.add(np.stack(rows, 1), (0.0, 0.0, 1.0, 0.40), np.array([0, SEAM - 0.055, 0.03]))
        i = int(np.argmin(np.abs(low[:, 0] + aside) + (low[:, 2] < 0.06)))
        start = low[i] * [1, 1, 1]
        start[0] = -aside
        n = 9 if fine else 4
        y = np.linspace(start[1] + 0.008, start[1] - long, n)
        z = np.array([0.02 + outside(tree, np.array([-aside, b, 0.02]), [0, 0, 1], 0.3) for b in y])
        z[0] = max(z[0], start[2] - 0.003)   # (at the throat the robe is open)
        for _ in range(8):
            z[1:-1] = np.maximum(z[1:-1], (z[:-2] + z[2:]) / 2)
        line = np.stack([np.full(n, -aside), y, z + 0.0078 + thick], 1)
        if not fine:   # (from across the room: one bunch, drawn in at the top)
            cord(S, line[[0, 1, -1]], np.array([0.0022, 0.0040, 0.0068]) * (1.0 if long > 0.12 else 0.8), sides, (0.0, 0.64, 1.0, 1.0))
            return S
        cut = max(2, int(round(n * 0.45))) if long > 0.12 else 2
        cord(S, line[:cut], np.full(cut, 0.0021), sides, (0.0, 0.45, 1.0, 0.60))
        # (its threads lie down the chest: a long loose bunch, the knot at their top)
        k = np.linspace(0, 1, n - cut + 3)
        far = np.interp(k, [0, 1], [y[cut - 1], y[-1]])
        P = np.stack([np.full(len(k), -aside), far, np.interp(-far, -y, line[:, 2])], 1)
        r = np.interp(k, [0, 0.05, 0.12, 0.17, 0.35, 1.0], np.array([0.0025, 0.0052, 0.0052, 0.0034, 0.0058, 0.0072])) * (1.0 if long > 0.12 else 0.8)
        cord(S, P, r, sides + 1, (0.0, 0.64, 1.0, 1.0))
        return S
    def weigh(V):
        W = like(w, "dishdasha", V)
        # (the tassel goes with the chest as one thing: point by point, it had kinks)
        hung = (V[:, 1] < 1.454) & (np.abs(V[:, 0] + aside) < 0.010) & (V[:, 2] > 0.08)
        W[hung] = W[hung].mean(0)
        return W
    made = hats.build(w, name, fig, parts.TRIM, (96, 64), [level(40, 5, True, 0.0), level(11, 3, False, 0.0025), level(6, 3, False, 0.005)], ao=(0.65, 0.35), weigh=weigh)
    threads(made, (0.0, 0.70, 1.0, 1.0))
    return made


# ------------------------------------------------------------------------------------------- collar and cuffs

def collar(w):
    """a shirt's collar in the robe's own cloth, turned down over its stand to two points and pressed stiff; and a cuff on each
    wrist, folded back and held by a link"""
    fig = w.figs["m"]
    tree = parts.tree(*w.surface("dishdasha"))
    P = w.finished("dishdasha").part
    names = fig.skel.names

    def level(cols, fine):
        S = hats.Sheets()
        a = np.linspace(-np.pi + 0.11, np.pi - 0.11, cols + 1)   # (from one point round the back to the other; 0 is behind)
        d = np.stack([-np.sin(a), 0 * a, -np.cos(a)], 1)
        front = np.abs(a) / (np.pi - 0.11)
        o = np.array([0, 0, 0.042])
        def at(y, off):
            r = np.array([outside(tree, o + [0, h, 0], k, 0.2) or np.nan for h, k in zip(y, d)])
            ok = ~np.isnan(r)
            r = np.interp(a, a[ok], r[ok])
            r[1:-1] = (r[:-2] + 2 * r[1:-1] + r[2:]) / 4
            return o + np.stack([d[:, 0] * (r + off), y, d[:, 2] * (r + off)], 1)
        # (the fold runs along the stand's top, lower in front, and the leaf comes down past the seam, to a point in front)
        high = SEAM + 0.034 - 0.016 * front ** 2
        leaf = SEAM - 0.010 - 0.026 * step(0.70, 1.0, front) ** 1.5
        inner = at(high - 0.006, 0.0005)
        fold = at(high - 0.003, 0.0026) + [0, 0.0055, 0]
        half = at(high * 0.45 + leaf * 0.55, 0.0050)
        low = at(leaf, 0.0044)
        rows = [inner, fold, half, low] if fine else [fold, low]
        S.add(np.stack(rows, 1), (0.0, 0.0, 1.0, 0.55), o + [0, SEAM - 0.02, 0])
        # the cuffs, round the end of each sleeve
        for s, k in (("l", 1), ("r", -1)):
            # (on the sleeve as he stands easy, ring by ring up from its end: each round the middle of the sleeve there)
            on = P.p[:, 0] * k > 0.45
            end = np.abs(P.p[on, 0]).max()
            far_in = np.abs(P.p[:, 0])
            foot, back_ = P.pose[on & (far_in > end - 0.004)], P.pose[on & (np.abs(far_in - (end - 0.12)) < 0.03)]
            o_ = foot.mean(0)
            up = back_.mean(0) - o_
            up /= np.linalg.norm(up)
            e1 = np.cross(up, [0, 0, 1.0]); e1 /= np.linalg.norm(e1)
            e2 = np.cross(up, e1)
            tip = np.median((foot - o_) @ up)
            t = np.linspace(0, 2 * np.pi, (14 if fine else 7) + 1)
            ring_ = []
            for back, off in ((-0.0015, 0.0006), (-0.0005, 0.0026), (0.026, 0.0032), (0.052, 0.0028), (0.054, 0.0002)) if fine else ((-0.0005, 0.0028), (0.052, 0.0030)):
                c = o_ + up * (tip + max(back, 0.006))
                for _ in range(3):   # (from the middle of the sleeve there)
                    go = [np.cos(g) * e1 + np.sin(g) * e2 for g in t]
                    r = np.array([outside(tree, c, g, 0.09) or np.nan for g in go])
                    r = np.where(np.isnan(r), np.nanmedian(r), r)
                    c = c + np.mean([g * q for g, q in zip(go[:-1], r[:-1])], 0)
                r = np.array([outside(tree, c, g, 0.09) or np.nan for g in go])
                r = np.where(np.isnan(r), np.nanmedian(r), r)
                r[-1] = r[0]
                at_ = c + up * (back - max(back, 0.006))
                ring_.append(at_ + np.outer(np.cos(t) * (r + off), e1) + np.outer(np.sin(t) * (r + off), e2))
            R = np.stack(ring_, 1)
            S.add(R, (0.0, 0.6, 1.0, 1.0), R.reshape(-1, 3).mean(0))
        return S
    made = hats.build(w, "collar_sa", fig, parts.TOP, (128, 48), [level(30, True), level(16, False), level(8, False)], ao=(0.72, 0.28), weigh=lambda V: like(w, "dishdasha", V))
    # stitched a finger's half in from the edge, and the link's dark head on each cuff
    h, w_ = made.colour.shape[:2]
    v, u = np.mgrid[0:h, 0:w_]
    v, u = (v + 0.5) / h, (u + 0.5) / w_
    made.colour = made.colour * (1 - 0.14 * (np.abs(v - 0.50) < 0.012))[..., None]
    return made


def recipes(w):
    return [("gahfiya_turban", lambda: turban(w)), ("gahfiya_kumma", lambda: kumma(w)), ("agal_tail", lambda: tail(w)),
            ("neck_ae", lambda: neck(w, "neck_ae", 0.24, 0.0, 0.012)), ("neck_om", lambda: neck(w, "neck_om", 0.075, 0.030, 0.016)),
            ("collar_sa", lambda: collar(w))]
