"""The painted look's skin and its dishdasha (paint.py): what a photograph of a face has and an even one hasn't, laid over
the kit's own faces: mottling, pores, blood nearer the outside on nose and cheeks, shade in the sockets and at the corners
of the mouth, lines where a face folds. Where each goes is found on the head itself, so every face gets it at once; how
much of the lines each photographed face takes goes by its age. No one's face is copied."""
import os
import numpy as np
from PIL import Image
from scipy import ndimage

import bake
from paint import ARM, Noise, Sheet, above, billow, bump, blur, step

# how lined each photographed face is made (young, middle-aged, old, young: faces.SKINS)
LINED = dict(m=(0.75, 1.15, 0.6, 0.8), f=(0.26, 0.9, 0.36, 0.32))


def region(piece, box, size):
    """the skin that lies in a tile, drawn in it: where it is on the body, which way it faces, what's covered"""
    x, y, w, h = box
    uv = (piece["uv"] - [x, y]) / [w, h]
    t = piece["tris"]
    t = t[((uv[t] > -0.02) & (uv[t] < 1.02)).all((1, 2))]
    P, N, on = bake.raster(uv, t, size, piece["pos"], piece["nrm"])
    return bake.fill(P, on), bake.unit(bake.fill(N, on)), on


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
    """what's painted on a face, whoever's: (times this colour), (this much more or less blood), heights (m). `lined`: how much of the lines is for later"""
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
    red += 0.25 * socket + 0.35 * step(0.074, 0.082, ax)
    paint *= tint(np.clip(red, 0, 1) * 0.42, (1.04, 0.80, 0.78))
    if man:
        dots = blur(np.random.default_rng(seed).standard_normal(x.shape), 0.62)
        dots = dots / dots.std()
        shaved = np.clip(beard, 0, 1) * (1 - lips)
        paint *= tint(shaved * 0.62, (0.70, 0.74, 0.78))
        paint *= (1 - 0.30 * shaved * step(0.55, 1.7, dots))[..., None]
    # ---- mottling: patches of blood and of melanin a few millimetres wide, broken by smaller ones
    blood = 0.6 * q(1, 0.0075) + 0.55 * q(2, 0.0034, 3.0) + 0.25 * q(1, 0.0016, 9.0)
    brown = 0.6 * q(3, 0.011) + 0.5 * q(4, 0.0045, 5.0) + 0.3 * q(3, 0.0020, 2.0)
    much = ahead * (1 - 0.8 * lips)
    paint *= 1 + (much * blood)[..., None] * np.array([0.012, -0.050, -0.052])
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
    return paint, lines, lifts, red, high


def skin(kit, whole, bumps, out, say):
    """the skin's picture and its bumps, painted over"""
    a = np.asarray(whole.convert("RGBA"), np.float32) / 255
    H, W = a.shape[:2]
    rgb, blood = bake.linear(a[..., :3].astype(float)), a[..., 3].astype(float)
    lean = np.stack([np.asarray(Image.fromarray(bumps[..., k]).resize((W, H), Image.BICUBIC)) for k in range(2)], -1) * 2 - 1
    tiles = kit.header["tiles"]
    at = lambda t: tuple(int(round(v)) for v in (t[0] * W, t[1] * H, t[2] * W, t[3] * H))
    for sex in "mf":
        piece = kit.piece(f"skin_{sex}")
        box = at(tiles[f"face_{sex}0"])
        P, N, on = region(piece, tiles[f"face_{sex}0"], box[2:])
        big = lambda name, c: (lambda b: np.clip(np.asarray(Image.fromarray(a[b[1]:b[1] + b[3], b[0]:b[0] + b[2], c]).resize(box[2:], Image.BICUBIC)), 0, 1))(at(tiles[name]))
        eye = kit.header["skeletons"][sex]["mime"]["eyes"][0]
        paint, lines, lifts, red, high = face(P, N, on, big(f"second_{sex}", 1), big(f"masks_{sex}", 2), big(f"masks_{sex}", 0), dict(eye=eye), sex, 40 if sex == "m" else 60)
        mu, mv = (np.clip(blur(np.linalg.norm(np.gradient(P, axis=k), axis=-1), 3), 1.5e-4, 4e-3) for k in (1, 0))
        ahead = step(P[..., 2][on].max() - 0.10, P[..., 2][on].max() - 0.06, P[..., 2])
        for i in range(4):
            x, y, w, h = at(tiles[f"face_{sex}{i}"])
            here = np.s_[y: y + h, x: x + w]
            c, much = rgb[here] / bake.NEUTRAL, LINED[sex][i]
            # (the photograph's own small light and dark and its changes of hue, brought out)
            soft = np.stack([blur(c[..., k], 7) for k in range(3)], -1)
            c = soft * np.clip(c / np.maximum(soft, 1e-3), 0.3, 2.2) ** (1 + 0.55 * ahead[..., None] * (0.4 if much < 0.7 and i == 2 else 1))
            c = c * paint * (1 + lifts * much)[..., None]
            for m, by, colour in lines:
                c = c * np.clip(1 - (m * by * much)[..., None] * (1 - np.array(colour)) * 1.6, 0.2, 1)
            rgb[here] = np.clip(c * bake.NEUTRAL, 0.004, 1)
            blood[here] = np.clip(blood[here] * 1.15 + 0.30 * red * ahead, 0, 1)
            lean[here] += np.stack([-np.gradient(high, axis=1) / mu, -np.gradient(high, axis=0) / mv], -1) * (0.5 + 0.5 * much)
        say(f"  faces {sex}: painted")
    # ---- hands and feet, the body: their creases stronger, veins and mottling
    for name, region_ in (("hands and feet", np.s_[int(tiles["face_m0"][1] * H) + at(tiles["face_m0"])[3] + 4:, : at(tiles["masks_f"])[0] - 4]),):
        c = rgb[region_] / bake.NEUTRAL
        soft = np.stack([blur(c[..., k], 9) for k in range(3)], -1)
        c = soft * np.clip(c / np.maximum(soft, 1e-3), 0.3, 2) ** 1.7
        r = np.random.default_rng(5)
        spot = lambda s: (lambda b: b / b.std())(blur(r.standard_normal(c.shape[:2]), s))
        c = c * (1 + spot(5)[..., None] * np.array([0.01, -0.035, -0.035]) + spot(2.2)[..., None] * np.array([-0.02, -0.03, -0.04]) + 0.03 * spot(0.8)[..., None])
        rgb[region_] = np.clip(c * bake.NEUTRAL, 0.004, 1)
    pic = np.concatenate([bake.srgb(rgb), np.clip(blood, 0, 1)[..., None]], -1)
    save = lambda n, x, q, mode: Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)).convert(mode).save(os.path.join(out, n + ".webp"), quality=q, method=6, exact=True, alpha_quality=70)
    save("skin", pic, 90, "RGBA")
    lean = np.clip(lean, -0.95, 0.95) * 0.5 + 0.5
    lean = lean.reshape(H // 2, 2, W // 2, 2, 2).mean((1, 3))
    save("skin-normal", np.concatenate([lean, np.ones(lean.shape[:2] + (1,))], -1), 92, "RGB")


def robe(kit, pic, photos, out, say):
    """the dishdasha: white, clean and pressed as it was. Only its shade is deeper in the folds, with light from above on
    them, and a few soft folds more where a sleeve bends and the skirt hangs"""
    piece, (w, h) = kit.piece("dishdasha"), kit.header["robe"]["size"]
    bright = kit.header["robe"]["bright"]
    pic = pic[..., 0].astype(float)
    bx, by, shade = pic[:h], pic[h: 2 * h], pic[2 * h:]
    s = Sheet(piece, (0, 0, 1, 1), (w, h))
    lean = np.stack([bx, by], -1) * 2 - 1
    up, arm = above(s, "m")
    a, (x, y, z) = ARM["m"], (s.P[..., 0], s.P[..., 1], s.P[..., 2])
    ax = np.abs(x)
    n = [Noise(300 + i) for i in range(2)]
    high = 0.0110 * arm * billow(n[0]((ax + 0.4 * (y - a["y"])) / 0.050 + np.sign(x) * 3, y / 0.17, z / 0.17)) * (0.10 + bump(ax, a["elbow"], 0.09) + 0.5 * bump(ax, a["wrist"] - 0.05, 0.05))
    turn = np.arctan2(x, z)
    high += 0.0340 * step(1.12, 0.62, y) * billow(n[1](np.sin(turn) * 3.6, np.cos(turn) * 3.6, y / 1.8), 0.3)
    folds = s.slope(blur(high, 2)) * 1.0
    lit = np.tanh(s.light(blur(lean, (1, 1, 0)) * 1.0 + folds, up) * 1.3)
    flat = shade / bright
    deep = high - blur(high, 22)
    new = flat ** 1.7 * (1 + 0.58 * np.minimum(lit, 0) + 0.10 * np.maximum(lit, 0)) * np.exp(np.tanh(np.minimum(deep / 0.004, 0)) * 0.42) * s.photo(photos["cotton"], 0.55) ** 0.3 * 0.97
    new = bake.fill(np.clip(new, 0.18, 1.16), s.on) * bright
    lean = lean + folds * 0.7
    out_ = np.concatenate([lean[..., 0] * 0.5 + 0.5, lean[..., 1] * 0.5 + 0.5, new])
    Image.fromarray((np.clip(out_, 0, 1) * 255 + 0.5).astype(np.uint8)).convert("RGB").save(os.path.join(out, "robe.webp"), quality=90, method=6)
    say(f"  the dishdasha: {s.mm:.2f} mm a texel, darkest to lightest {np.percentile(new[s.on], 2) / bright:.2f} … {np.percentile(new[s.on], 98) / bright:.2f}")
