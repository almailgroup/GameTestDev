"""The skin and the dishdasha, painted (paint.py has the other clothes; pack.py calls all of it): what a photograph of a face has and an even one hasn't, laid over
the kit's own faces: mottling, pores, blood nearer the outside on nose and cheeks, shade in the sockets and at the corners
of the mouth, lines where a face folds. Where each goes is found on the head itself, so every face gets it at once; how
much of the lines each photographed face takes goes by its age. No one's face is copied."""
import numpy as np
from PIL import Image
from scipy import ndimage

import bake
from paint import ARM, Noise, Sheet, arms, billow, bump, blur, step

# how lined each photographed face is made (young, middle-aged, old, young: faces.SKINS)
LINED = dict(m=(0.75, 1.15, 0.6, 0.8), f=(0.26, 0.9, 0.36, 0.32))


def line(x, y, points, wide):
    """how near a texel is to a line through these points (|x|, y; m), softly, thinner towards its ends"""
    p = np.array(points, float)
    f = np.linspace(0, len(p) - 1, 60)
    k = [np.interp(f, np.arange(len(p)), p[:, i]) for i in (0, 1)]
    k = [blur(v, 4, mode="nearest") for v in k]
    out = np.zeros(x.shape)
    for i in range(60):
        thin = 0.35 + 0.65 * np.sin(np.pi * (i + 0.5) / 60) ** 0.6
        out = np.maximum(out, thin * np.exp(-(((x - k[0][i]) ** 2 + (y - k[1][i]) ** 2) / (wide * (0.6 + 0.4 * thin)) ** 2)))
    return out


def face(P, N, on, lips, beard, brows, about, sex, seed):
    """what's painted on a face, whoever's: what it's times, lines (for later: how much of them goes by age), what lifts beside them, blood, heights (m), and what a shaved beard's shadow is times"""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    ax = np.abs(x)
    n = [Noise(seed + i) for i in range(8)]
    q = lambda k, wide, off=0.0: n[k](x / wide + off, y / wide, z / wide)
    (ex, ey, ez), front = about["eye"], z[on].max()
    is_lips = on & (lips > 0.5)
    my = float((y[is_lips].min() + y[is_lips].max()) / 2)
    cx = float(np.percentile(ax[is_lips], 99))
    ny = my + (0.0165 if sex == "m" else 0.0150)
    man = sex == "m"
    ahead = step(front - 0.095, front - 0.06, z)
    paint = np.ones(P.shape)
    tint = lambda much, colour: np.clip(1 - much[..., None] * (1 - np.array(colour)), 0, 4)
    # ---- light from above, as painters lay it in: planes that face down are darker and redder, those that face up lighter
    paint *= tint(step(0.05, 0.85, -N[..., 1]) * 0.55, (0.62, 0.52, 0.50))
    paint *= 1 + 0.08 * step(0.1, 0.8, N[..., 1])[..., None] * ahead[..., None]
    # ---- the sockets: deep by the nose, under the brow, a tired half ring under the lids
    eye = np.sqrt(((ax - ex) / 0.0205) ** 2 + ((y - ey - 0.002) / 0.0135) ** 2)
    ball = step(0.62, 0.45, eye)
    socket = step(1.45, 0.55, eye) * (1 - ball) * ahead
    paint *= tint(socket * (0.42 if man else 0.34), (0.66, 0.50, 0.50))
    paint *= tint(np.exp(-(((ax - ex + 0.0175) / 0.0055) ** 2 + ((y - ey - 0.005) / 0.008) ** 2)) * 0.55 * ahead, (0.60, 0.46, 0.45))
    bag = line(ax, y, [(ex - 0.0135, ey - 0.0075), (ex - 0.006, ey - 0.0145), (ex + 0.004, ey - 0.0165), (ex + 0.013, ey - 0.0125)], 0.0021) * ahead
    puff = line(ax, y, [(ex - 0.010, ey - 0.0085), (ex, ey - 0.0112), (ex + 0.010, ey - 0.009)], 0.0024) * ahead
    lid = line(ax, y, [(ex - 0.013, ey + 0.0045), (ex - 0.004, ey + 0.0098), (ex + 0.006, ey + 0.0098), (ex + 0.0155, ey + 0.003)], 0.0011) * ahead
    lash = line(ax, y, [(ex - 0.0125, ey + 0.0005), (ex - 0.004, ey + 0.0058), (ex + 0.006, ey + 0.0055), (ex + 0.0145, ey - 0.0005)], 0.0013) * ahead
    paint *= tint(lash * 0.5, (0.35, 0.28, 0.26))
    # ---- the folds beside the mouth and what the nose and the lip throw under them
    laugh = line(ax, y, [(0.0165, ny + 0.0075), (0.0225, ny + 0.001), (cx + 0.0055, my + 0.004), (cx + 0.0065, my - 0.007)], 0.0024) * ahead
    cheek = line(ax, y, [(0.0235, ny + 0.008), (0.030, ny), (cx + 0.013, my + 0.004)], 0.0048) * ahead
    wing = line(ax, y, [(0.0125, ny + 0.0135), (0.0172, ny + 0.0095), (0.0170, ny + 0.0035), (0.0135, ny + 0.0005)], 0.0017) * ahead
    paint *= tint(wing * 0.55, (0.55, 0.38, 0.36))
    paint *= tint(step(0.017, 0.008, ax) * bump(y, ny - 0.0015, 0.0032) * 0.42 * ahead, (0.58, 0.44, 0.42))
    corner = np.exp(-((((ax - cx - 0.001) / 0.0050) ** 2) + ((y - my + 0.0005) / 0.0042) ** 2))
    paint *= tint(corner * 0.62 * ahead, (0.46, 0.34, 0.33))
    low = float(y[is_lips].min())
    paint *= tint(step(0.020, 0.006, ax) * bump(y, low - 0.0042, 0.0036) * 0.46 * ahead, (0.62, 0.48, 0.46))
    # (lips: the line between them, the upper in shade, the lower with the light on it and fine lines down it)
    fine = n[5](x / 0.0011, y / 0.012, z / 0.012)
    paint *= tint(lips * bump(y, my - 0.0002, 0.0011) * 0.8, (0.34, 0.24, 0.24))
    paint *= tint(lips * step(my - 0.0005, my + 0.002, y) * 0.55, (0.68, 0.58, 0.58))
    paint *= (1 + lips * (0.10 * bump(y, low + 0.0045, 0.0028) + 0.07 * fine))[..., None]
    # ---- planes: temples and the hollow of the cheek back, brow, nose, cheekbone and chin forward
    paint *= tint((bump(y, ey + 0.018, 0.028) * step(0.050, 0.066, ax) * 0.45 + np.exp(-(((ax - 0.049) / 0.014) ** 2 + ((y - my - 0.012) / 0.020) ** 2)) * 0.42 * step(front - 0.10, front - 0.05, z)), (0.72, 0.62, 0.60))
    paint *= (1 + 0.10 * bump(ax, 0, 0.0052) * step(ny + 0.004, ny + 0.012, y) * step(ey + 0.012, ey, y) * ahead
              + 0.09 * np.exp(-(((ax - 0.043) / 0.012) ** 2 + ((y - ey + 0.021) / 0.007) ** 2)) * ahead + 0.06 * bump(ax, 0, 0.03) * bump(y, ey + 0.045, 0.016) + 0.05 * np.exp(-((ax / 0.011) ** 2 + ((y - low + 0.018) / 0.007) ** 2)))[..., None]
    # ---- colour: yellower on the brow, red about the nose, cheeks and lids, grey-blue where a beard is shaved
    paint *= tint(step(ey + 0.022, ey + 0.045, y) * ahead * 0.5, (1.02, 1.0, 0.90))
    red = 0.55 * np.exp(-((ax / 0.0145) ** 2 + ((y - ny - 0.0075) / 0.0095) ** 2)) + 0.45 * np.exp(-(((ax - 0.040) / 0.018) ** 2 + ((y - ny - 0.008) / 0.016) ** 2)) * (1 + 0.45 * q(0, 0.008))
    red += 0.10 * socket + 0.12 * step(0.074, 0.082, ax)
    paint *= tint(np.clip(red, 0, 1) * 0.30, (1.02, 0.86, 0.84))
    if man:
        dots = blur(np.random.default_rng(seed).standard_normal(x.shape), 0.62)
        dots = dots / dots.std()
        shaved = np.clip(beard, 0, 1) * (1 - lips)
        shaved = tint(shaved * 0.62, (0.70, 0.74, 0.78)) * (1 - 0.30 * shaved * step(0.55, 1.7, dots))[..., None]
    # ---- mottling: patches of blood and of melanin a few millimetres wide, broken by smaller ones
    blood = 0.6 * q(1, 0.0075) + 0.55 * q(2, 0.0034, 3.0) + 0.25 * q(1, 0.0016, 9.0)
    brown = 0.6 * q(3, 0.011) + 0.5 * q(4, 0.0045, 5.0) + 0.3 * q(3, 0.0020, 2.0)
    much = ahead * (1 - 0.8 * lips)
    paint *= 1 + (much * blood)[..., None] * np.array([0.006, -0.026, -0.027])
    paint *= 1 + (much * brown)[..., None] * np.array([-0.028, -0.038, -0.052])
    # (pores: dark points, thickest on and beside the nose and over the brow; and here and there a small mark)
    r = np.random.default_rng(seed + 9)
    spot = lambda s: (lambda a: a / a.std())(blur(r.standard_normal(x.shape), s))
    where = 0.35 + 0.9 * np.exp(-(((ax - 0.018) / 0.022) ** 2 + ((y - ny - 0.010) / 0.018) ** 2)) + 0.45 * step(ey + 0.018, ey + 0.035, y) * step(0.05, 0.03, ax)
    pore = step(0.9, 2.3, spot(0.60)) * where * much
    paint *= tint(pore * 0.34, (0.58, 0.46, 0.42))
    paint *= (1 + 0.035 * spot(0.9) * much)[..., None]
    mark = step(3.05, 3.7, spot(1.7)) * much
    paint *= tint(mark * 0.45, (0.72, 0.50, 0.45))
    # ---- lines, by how lined a face is
    brow_lines = sum(bump(y + 0.0016 * n[6](x / 0.03 + k * 7, 0.5, 0.5) + 0.10 * ax * ax / 0.05, ey + 0.041 + 0.0088 * k, 0.00085) * step(0.040, 0.020, ax) * (0.7 + 0.5 * n[7](x / 0.012 + k * 3, 0, 0)) for k in range(3)) * ahead
    crow = sum(line(ax, y, [(ex + 0.019, ey + 0.001 + 0.001 * k), (ex + 0.029, ey - 0.003 + 0.0052 * k)], 0.0008) for k in range(3)) * step(front - 0.095, front - 0.075, z)
    glab = line(ax, y, [(0.0052, ey + 0.013), (0.0062, ey + 0.021), (0.0056, ey + 0.028)], 0.0011) * ahead * (1.0 if man else 0.35)
    neck = sum(bump(y + 0.004 * n[6](x / 0.05, k * 3.0, 0.2), my - 0.092 - 0.020 * k, 0.0011) for k in range(2)) * step(0.06, 0.04, ax)
    lines = [(laugh, 0.50, (0.60, 0.44, 0.42)), (bag, 0.46, (0.62, 0.46, 0.47)), (lid, 0.60, (0.48, 0.36, 0.35)), (brow_lines, 0.22, (0.68, 0.54, 0.50)), (crow, 0.34, (0.66, 0.52, 0.49)), (glab, 0.30, (0.66, 0.52, 0.48)), (neck, 0.30, (0.70, 0.56, 0.52))]
    lifts = 0.06 * puff + 0.06 * cheek
    high = -0.00055 * laugh - 0.00040 * bag - 0.00055 * lid - 0.00035 * brow_lines - 0.00030 * crow - 0.00030 * glab - 0.0003 * wing + 0.0004 * puff - 0.00012 * pore + 0.00006 * lips * fine
    return paint, lines, lifts, red, high, shaved if man else 1


def evened(c, usual, keep):
    """its hues brought in towards the `usual` one (`keep`: how much of the difference stays), as light as it was: a
    photograph's red eyelids and blotches, brought out with its pores, were a sunburn on every fair man"""
    light = lambda q: np.maximum(q @ [0.2126, 0.7152, 0.0722], 1e-4)[..., None]
    o = usual * np.maximum(c / light(c) / usual, 1e-3) ** keep[..., None]
    return o * light(c) / light(o)


def closed(tache, lips, y, mouth, mm):
    """a moustache down to the lip's own edge: a strip of bare skin between them caught the light, a pale jagged line"""
    grown = ndimage.grey_dilation(tache, size=(2 * max(1, round(2.4 / mm)) + 1,) * 2)
    return np.where(y > mouth - 0.004, np.maximum(tache, blur(grown, 0.8) * np.clip(1.15 - 0.95 * lips, 0, 1)), tache)


def skin(tiles, bodies, eyes, say):
    """the skin's pictures painted over: `tiles`: {name: (colour, bumps, blood)}, `bodies`, `eyes`: the skins, and where their eyes are, by sex"""
    out = dict(tiles)
    for sex, body in bodies.items():
        first = tiles[f"face_{sex}0"][0]
        H, W = first.shape[:2]
        t = body.tris[(body.region[body.tris] == 0).all(1)]
        P, N, on = bake.raster(body.uv, t, (W, H), body.p, body.n if body.n is not None else body.shade(body.tris, body.p))
        P, N = bake.fill(P, on), bake.unit(bake.fill(N, on))
        sized = lambda c: np.asarray(Image.fromarray(c.astype(np.float32)).resize((W, H), Image.BICUBIC)).astype(float)
        big = lambda name, c: np.clip(sized(tiles[name][0][..., c]), 0, 1)
        paint, lines, lifts, red, high, shaved = face(P, N, on, big(f"second_{sex}", 1), big(f"masks_{sex}", 2), big(f"masks_{sex}", 0), dict(eye=eyes[sex]), sex, 40 if sex == "m" else 60)
        mu, mv = (np.clip(blur(np.linalg.norm(np.gradient(P, axis=k), axis=-1), 3), 1.5e-4, 4e-3) for k in (1, 0))
        lips = big(f"second_{sex}", 1)
        (ex, ey, _), (ax, y) = eyes[sex], (np.abs(P[..., 0]), P[..., 1])
        round_eyes = step(1.5, 0.9, np.sqrt(((ax - ex) / 0.0205) ** 2 + ((y - ey) / 0.0135) ** 2))
        keep = (0.55 - 0.32 * round_eyes) * (1 - lips) + (0.30 if sex == "m" else 0.70) * lips
        ahead = step(P[..., 2][on].max() - 0.10, P[..., 2][on].max() - 0.06, P[..., 2])
        for i, much in enumerate(LINED[sex]):
            colour, lean, blood = tiles[f"face_{sex}{i}"]
            c = bake.linear(colour.astype(float)) / bake.NEUTRAL
            # (the photograph's own small light and dark and its changes of hue, brought out)
            soft = np.stack([blur(c[..., k], 7) for k in range(3)], -1)
            c = soft * np.clip(c / np.maximum(soft, 1e-3), 0.3, 2.2) ** (1 + 0.42 * ahead[..., None] * (0.4 if much < 0.7 and i == 2 else 1))
            # (the oldest man's skin is an old woman's too: no shadow of a beard on it)
            c = c * paint * (shaved if i != 2 else 1) * (1 + lifts * much)[..., None]
            for m, by, tone in lines:
                c = c * np.clip(1 - (m * by * much)[..., None] * (1 - np.array(tone)) * 1.6, 0.2, 1)
            usual = np.median((c / np.maximum(c @ [0.2126, 0.7152, 0.0722], 1e-4)[..., None])[on & (ahead > 0.9) & (lips < 0.1)], 0)
            c = evened(c, usual, keep)
            # (and lips a little less deep: at the photograph's they read as painted)
            depth = np.maximum(c @ [0.2126, 0.7152, 0.0722], 1e-4)
            c = c * (np.clip(depth, 0, 1) ** (-lips * (0.12 if sex == "m" else 0.18)))[..., None]
            slope = np.stack([-np.gradient(high, axis=1) / mu, -np.gradient(high, axis=0) / mv], -1) * (0.5 + 0.5 * much)
            lean = np.concatenate([np.clip(lean[..., :2] + slope * 0.5, 0.02, 0.98), lean[..., 2:]], -1)
            out[f"face_{sex}{i}"] = (bake.srgb(np.clip(c * bake.NEUTRAL, 0.004, 1)), lean, np.clip(blood * 0.75, 0, 1))
        if sex == "m":
            on_lips = on & (lips > 0.5)
            mouth, mm = float((y[on_lips].min() + y[on_lips].max()) / 2), float(np.median(mu[on_lips])) * 1000
            for name, k in (("masks_m", 2), ("second_m", 2)):
                c, lean, blood = out[name]
                h, w = c.shape[:2]
                small = lambda q: np.asarray(Image.fromarray(q.astype(np.float32)).resize((w, h), Image.BOX)).astype(float)
                c = c.copy()
                c[..., k] = closed(c[..., k].astype(float), small(lips), small(y), mouth, mm * W / w)
                out[name] = (c, lean, blood)
        say(f"  faces {sex}: painted")
        # hands and feet, the body: their creases stronger, veins and mottling
        for name, (colour, lean, blood) in tiles.items():
            if not name.endswith(f"_{sex}") or name.startswith(("masks_", "second_")):
                continue
            c = bake.linear(colour[..., :3].astype(float)) / bake.NEUTRAL
            soft = np.stack([blur(c[..., k], 9) for k in range(3)], -1)
            c = soft * np.clip(c / np.maximum(soft, 1e-3), 0.3, 2) ** 1.7
            r = np.random.default_rng(5)
            spot = lambda s: (lambda b: b / b.std())(blur(r.standard_normal(c.shape[:2]), s))
            c = c * (1 + spot(5)[..., None] * np.array([0.004, -0.018, -0.018]) + spot(2.2)[..., None] * np.array([-0.02, -0.026, -0.032]) + 0.03 * spot(0.8)[..., None])
            out[name] = (bake.srgb(np.clip(c * bake.NEUTRAL, 0.004, 1)), lean, blood)
    return out


def robe(q, planes, bright, photos, say):
    """the dishdasha: white, clean and pressed as it was. Only its shade is deeper in the folds, with light from above on
    them, and a few soft folds more where a sleeve bends and the skirt hangs. `planes`: its bumps across and down, its shade"""
    s = Sheet(dict(pos=q.p, pose=q.pose, nrm=q.shade(q.tris, q.p), uv=q.uv, tris=q.tris, slot=q.slot), planes.shape[:0:-1])
    lean = np.stack([planes[0], planes[1]], -1).astype(float) * 2 - 1
    arm, a, (x, y, z) = arms(s, "m"), ARM["m"], (s.P[..., 0], s.P[..., 1], s.P[..., 2])
    ax = np.abs(x)
    n = [Noise(300 + i) for i in range(2)]
    high = 0.0110 * arm * billow(n[0]((ax + 0.4 * (y - a["y"])) / 0.050 + np.sign(x) * 3, y / 0.17, z / 0.17)) * (0.10 + bump(ax, a["elbow"], 0.09) + 0.5 * bump(ax, a["wrist"] - 0.05, 0.05))
    turn = np.arctan2(x, z)
    # (the front's folds are the ones that are seen; at the sides and behind they're wide and soft)
    front = 0.42 + 0.58 * step(0.2, 0.9, np.cos(turn))
    high += 0.0270 * front * step(1.12, 0.62, y) * billow(n[1](np.sin(turn) * 3.3, np.cos(turn) * 3.3, y / 1.8), 0.34)
    folds = s.slope(blur(high, 3))
    lit = np.tanh(s.light(blur(lean, (1, 1, 0)) + folds) * 1.3)
    # (what's worked out by what lies round a place stops short of a seam, past which is another part of the picture)
    inside = 1 - s.sewn * step(0.030, 0.004, s.edge)
    flat, deep = planes[2] / bright, (high - blur(high, 22)) * inside
    deeper = front ** 0.5 + (1 - front ** 0.5) * arm
    new = flat ** (1.25 + 0.45 * inside) * (1 + 0.46 * deeper * inside * np.minimum(lit, 0) + 0.10 * np.maximum(lit, 0)) * np.exp(np.tanh(np.minimum(deep / 0.004, 0)) * 0.30 * deeper) * s.photo(photos["cotton"], 0.55) ** 0.16 * 0.97
    new = bake.fill(np.clip(new, 0.22, 1.16), s.on)
    lean = np.clip(lean + folds * 0.7, -1, 1) * 0.5 + 0.5
    say(f"  the dishdasha: {s.mm:.2f} mm a texel, darkest to lightest {np.percentile(new[s.on], 2):.2f} … {np.percentile(new[s.on], 98):.2f}")
    return np.clip(np.stack([lean[..., 0], lean[..., 1], new * bright]), 0, 1).astype(np.float32)
