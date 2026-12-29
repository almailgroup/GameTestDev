"""The leather sandals worn with a dishdasha (na'al): a thick stitched sole cut to the foot, a broad band over the
instep, a ring for the big toe and a strap that joins the two. Cut to the figure's own foot, so toes and heel show."""
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

import bake
import parts
from robes import smoothstep as step

GROUND, BED = 0.0050, 0.0215   # the sole's underside and the bed the foot stands on, m
ROUND = 32                     # points round the sole
# the picture, down it: the bed (and the underside), the sole's edge, the band, the toe's strap and ring
PARTS = dict(bed=(0.0, 0.46), edge=(0.47, 0.59), band=(0.60, 0.82), strap=(0.83, 0.99))


def place(part, u, v):
    a, b = PARTS[part]
    return np.stack([np.asarray(u, float), a + (b - a) * np.asarray(v, float)], -1)


def sheet(V, F, U, grid, part, out, u=None, v=None):
    """a strip of leather: grid (along, across, 3) and its picture; `out`: a point it faces away from"""
    n, m = grid.shape[:2]
    at = sum(map(len, V))
    V.append(grid.reshape(-1, 3))
    u = np.linspace(0, 1, n) if u is None else u
    v = np.linspace(0, 1, m) if v is None else v
    uv = place(part, *np.meshgrid(u, v, indexing="ij"))
    q = grid[n // 2, m // 2]
    way = np.cross(grid[n // 2 + 1, m // 2] - q, grid[n // 2, m // 2 - 1] - q)
    turn = np.dot(way, q - out) < 0
    for i in range(n - 1):
        for j in range(m - 1):
            c = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
            c = c if not turn else c[::-1]
            c = c[::-1]
            F.append([at + a * m + b for a, b in c])
            U.append(np.array([uv[a, b] for a, b in c]))


def one(fig, s, V, F, U):
    """the sandal of one foot (s: 1 the left, -1 the right)"""
    foot = fig.easy[:len(fig.w)]
    low = (foot[:, 0] * s > 0) & (foot[:, 1] < 0.13)
    skin = parts.tree(fig.easy, [q for q in fig.faces if low[[i for i in q if i < len(low)]].all() and max(q) < len(low)])
    p = foot[low] * [s, 1, 1]
    # ---- the sole: the foot's print, a little wider all round
    print_ = p[p[:, 1] < 0.050]
    lo, step_ = print_[:, [0, 2]].min(0) - 0.03, 0.001
    size = np.ceil((print_[:, [0, 2]].max(0) + 0.03 - lo) / step_).astype(int)
    seen = np.zeros(size)
    k = np.round((print_[:, [0, 2]] - lo) / step_).astype(int)
    seen[k[:, 0], k[:, 1]] = 1
    yy, xx = np.ogrid[-9:10, -9:10]
    solid = ndimage.binary_fill_holes(ndimage.binary_closing(np.pad(seen > 0, 24), yy ** 2 + xx ** 2 <= 81, iterations=2))[24:-24, 24:-24]
    away = ndimage.distance_transform_edt(~solid) - ndimage.distance_transform_edt(solid)
    away = ndimage.gaussian_filter(away * step_, 7)
    mid = np.array([print_[:, 0].min() + print_[:, 0].max(), print_[:, 2].min() + print_[:, 2].max()]) / 2
    a = np.linspace(0, 2 * np.pi, 721)[:-1]
    r = np.linspace(0, 0.2, 401)
    q = (mid + np.stack([np.sin(a), np.cos(a)], -1)[:, None] * r[None, :, None] - lo) / step_
    d = ndimage.map_coordinates(away, [q[..., 0], q[..., 1]], order=1, mode="nearest", cval=1)
    far = r[np.argmax(d > 0.0045, axis=1)]
    ring = mid + np.stack([np.sin(a), np.cos(a)], -1) * far[:, None]
    # (points closer together round the toes and the heel)
    fine = 1 + 1.3 * (np.abs(ring[:, 1] - mid[1]) / np.abs(ring[:, 1] - mid[1]).max()) ** 3
    run = np.append(0, np.cumsum(np.linalg.norm(np.roll(ring, -1, 0) - ring, axis=1) * fine))
    t = np.linspace(0, run[-1], ROUND + 1)
    ring = np.stack([np.interp(t, run, np.append(ring[:, c], ring[0, c])) for c in (0, 1)], -1)
    # (the toe turns up a little)
    lift = lambda z: 0.006 * step(0.13, 0.215, z) ** 2
    level = lambda in_, y: np.stack([mid[0] + (ring[:, 0] - mid[0]) * in_[0], y + lift(ring[:, 1]), mid[1] + (ring[:, 1] - mid[1]) * in_[1]], -1)
    m = np.array([s, 1, 1])
    long = t / 0.13
    sheet(V, F, U, np.stack([level((0.96, 0.985), GROUND), level((1, 1), GROUND + 0.003), level((1.01, 1.003), 0.0135), level((0.99, 0.997), BED)], 1) * m, "edge", np.array([mid[0] * s, 0.0135, mid[1]]),
          u=long / long[-1], v=np.array([0, 0.18, 0.55, 1]))
    # its bed and its underside, each in rings round the middle
    for y, sign in ((BED, 1), (GROUND, -1)):
        k0 = (0.99, 0.997) if sign > 0 else (0.96, 0.985)
        rows = [level(k0, y), level((0.0, 0.60), y - (0.0008 if sign > 0 else 0))]
        at = sum(map(len, V))
        rows = np.stack(rows, 1)[:-1]
        n = len(rows)
        V.append((rows * m).reshape(-1, 3))
        uv = place("bed", (rows[..., 2] - lo[1]) / (size[1] * step_), (rows[..., 0] - lo[0]) / (size[0] * step_))
        for i in range(n):
            for j in range(1):
                c = [(i, j), ((i + 1) % n, j), ((i + 1) % n, j + 1), (i, j + 1)]
                c = c if (s * sign > 0) else c[::-1]
                F.append([at + b * 2 + e for b, e in c])
                U.append(np.array([uv[b, e] for b, e in c]))
    # ---- the band: from one side of the sole over the instep to the other
    def cast(o, d, reach):
        hit = skin.ray_cast((o * m).tolist(), (d * m).tolist(), reach)
        return None if hit[0] is None else np.array(hit[0]) * m

    def over_foot(z, turn):
        """the skin met coming in from outside at this turn (0 the inner side, pi the outer) round the foot at z"""
        near = p[np.abs(p[:, 2] - z) < 0.012]
        c = np.array([(near[:, 0].min() + near[:, 0].max()) / 2, 0.034, z])
        d = np.array([-np.cos(turn), np.sin(turn), 0])
        hit = cast(c + d * 0.13, -d, 0.13)
        w = (near[:, 0].max() - near[:, 0].min()) / 2
        return c + d * w if hit is None else hit

    T = np.linspace(-0.22, np.pi + 0.22, 13)
    wide = 0.023 + 0.005 * np.sin(np.clip(T, 0, np.pi))
    zs = 0.093 + 0.010 * np.cos(np.clip(T, 0, np.pi))      # (further forward on the big toe's side)
    cols = np.array([-1.0, -0.98, -0.55, 0.0, 0.55, 0.98, 1.0])
    high = np.array([-0.0015, 0.0046, 0.0058, 0.0061, 0.0058, 0.0046, -0.0015])
    G = np.array([[over_foot(z + c * w, a_) for c in cols] for a_, z, w in zip(T, zs, wide)])
    c0 = np.array([mid[0], 0.030, 0.086])
    off = (G - c0) * [1, 1, 0]
    # (stiff: it bridges the hollows of the foot)
    tall = np.linalg.norm(off, axis=2, keepdims=True)
    off /= tall
    G = G + off * (np.maximum(ndimage.gaussian_filter(tall, (0.7, 1.2, 0), mode="nearest") - tall, 0) + high[None, :, None])
    for e in (0, -1):
        G[e, :, 1] = BED - 0.004
    sheet(V, F, U, G * m, "band", c0 * m)
    # ---- the big toe: where it ends and the next begins, looked for from above
    z = 0.176
    xs = np.arange(p[p[:, 2] > 0.15][:, 0].min(), mid[0] + 0.01, 0.0005)
    top = np.array([h[1] if (h := cast(np.array([x, 0.15, z]), np.array([0, -1.0, 0]), 0.14)) is not None else 0.0 for x in xs])
    first = np.argmax(top)
    first = first if xs[first] < xs[0] + 0.030 else np.argmax(top[xs < xs[0] + 0.030])
    span = (xs > xs[first] + 0.005) & (xs < xs[first] + 0.024)
    gap = xs[span][np.argmin(top[span])]
    inner = xs[top > 0.026].min()
    c1 = np.array([(gap + inner) / 2, 0.036, z])
    rx, ry = (gap - inner) / 2 + 0.0006, top[first] - 0.036 + 0.0008
    b = np.linspace(-0.75, np.pi + 0.75, 11)
    way = np.stack([-np.cos(b), np.sin(b), 0 * b], -1)
    body = c1 + way * [rx, ry, 0]
    loop = np.stack([body + way * h + np.array([0, 0, k_ * 0.0062]) for k_, h in ((-1.0, -0.001), (-0.9, 0.0018), (0.0, 0.0026), (0.9, 0.0018), (1.0, -0.001))], 1)
    sheet(V, F, U, loop * m, "strap", c1 * m, u=np.linspace(0, 0.45, len(b)))
    # ---- the strap from the band to the ring, along the foot's top
    n = 7
    zz = np.linspace(0.104, z, n)
    xx = np.linspace(xs[first] + 0.016, xs[first] + 0.003, n)
    ys = np.array([(cast(np.array([x, 0.15, z_]), np.array([0, -1.0, 0]), 0.14) + 0)[1] for x, z_ in zip(xx, zz)])
    line = np.stack([xx, np.maximum(ys, np.interp(zz, [zz[0], z], [ys[0], c1[1] + ry])) + 0.0008, zz], -1)
    strap = np.stack([line + np.array([k_ * 0.0068, h - abs(k_) * 0.0008, 0]) for k_, h in ((-1.0, -0.002), (-0.92, 0.0016), (0.0, 0.0024), (0.92, 0.0016), (1.0, -0.002))], 1)
    sheet(V, F, U, strap * m, "strap", (line[n // 2] - [0, 0.02, 0]) * m, u=np.linspace(0.5, 1, n))


def sandals(w, name="sandals_m", sex="m"):
    fig = w.figs[sex]
    V, F, U = [], [], []
    for s in (1, -1):
        one(fig, s, V, F, U)
    V = np.concatenate(V)
    # it bends as the foot in it does
    body = fig.easy[:len(fig.w)]
    near = np.nonzero(body[:, 1] < 0.12)[0]
    far, k = cKDTree(body[near]).query(V, k=10)
    share = 1 / (far + 0.004) ** 2
    W = (fig.w[near][k] * (share / share.sum(1, keepdims=True))[..., None]).sum(1)
    size = (256, 256)
    u, v = np.meshgrid((np.arange(size[0]) + 0.5) / size[0], (np.arange(size[1]) + 0.5) / size[1])
    r = np.random.default_rng(3)
    grain = ndimage.gaussian_filter(r.standard_normal(size[::-1]), 0.9)
    grain /= grain.std()
    broad = ndimage.gaussian_filter(r.standard_normal(size[::-1]), 9)
    broad /= broad.std()
    h, c = 0.00005 * grain, 1 + 0.05 * broad + 0.03 * grain
    inside = lambda part: ((v >= PARTS[part][0] - 0.005) & (v <= PARTS[part][1] + 0.005), (v - PARTS[part][0]) / (PARTS[part][1] - PARTS[part][0]))

    def stitched(on, off, along, dent=0.0005):
        """a sewn line: a groove, with threads lying in it"""
        nonlocal h, c
        thread = np.abs(np.sin(along * np.pi)) ** 0.6
        line = np.exp(-((off / 0.018) ** 2)) * on
        h = h + line * (thread * 1.6 - 1) * dent
        c = c * (1 + line * (thread * 0.75 - 0.30))

    on, t = inside("edge")
    # stacked layers of leather, and a welt
    c = np.where(on, c * (0.72 + 0.10 * np.sin(t * 6 * np.pi)) * (1 - 0.35 * step(0.80, 0.86, t) * step(0.95, 0.89, t)), c)
    h = np.where(on, h + 0.0003 * np.sin(t * 6 * np.pi), h)
    on, t = inside("band")
    for at in (0.13, 0.87):
        stitched(on, t - at, u * 44)
    h = h + on * 0.0006 * (step(0.24, 0.27, t) * step(0.76, 0.73, t)) + on * 0.0005 * np.cos((u * 26 + t * 5) * np.pi) * np.cos((u * 26 - t * 5) * np.pi) * step(0.27, 0.31, t) * step(0.73, 0.69, t)
    c = np.where(on, c * (1 - 0.14 * step(0.27, 0.31, t) * step(0.73, 0.69, t) * (np.cos((u * 26 + t * 5) * np.pi) * np.cos((u * 26 - t * 5) * np.pi) < 0)), c)
    on, t = inside("strap")
    for at in (0.16, 0.84):
        stitched(on, (t - at) * 0.7, u * 60)
    made = w.shaped(name, sex, V, F, U, W, parts.SHOE, size, (1300, 420, 150), ao=(0.35, 0.65), metres=0.28)
    on, t = inside("bed")
    c = np.where(on, c * 0.95, c)
    lin = np.clip(bake.linear(made.colour) * c[..., None], 0, 1)
    made.colour = bake.srgb(lin)
    mx = 0.28 / size[0]
    made.tile = "sandals_m"    # (hers and his from one picture)
    made.normal = bake.encode_normal(np.clip(np.stack([-np.gradient(h, axis=1), -np.gradient(h, axis=0)], -1) / mx, -0.7, 0.7))
    return made
