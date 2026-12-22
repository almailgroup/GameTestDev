"""Heads and skin: which way faces vary, the photographed skins made neutral, and the painted masks
(eyebrows, a shaved scalp, stubble and beards, a moustache, lips and kohl)."""
import glob
import os
import numpy as np
from scipy import ndimage
import bake
import mh
from parts import tree

# the head's own piece of MakeHuman's uv layout (v down), and the rest of the body's
FACE = (0.632, 0.176, 1.0, 0.86)
BODYSKIN = (0.0, 0.0, 0.77, 1.0)

# ways a face can differ, each used from -1 to 1 (see faceOf in src/engine/character/people/look.ts);
# MakeHuman's own targets, or its sliders for age and origin
FACES = [
    ("old", dict(age=0.92), []),
    ("african", dict(race=(0.0, 0.0, 1.0)), []),
    ("asian", dict(race=(0.0, 1.0, 0.0)), []),
    ("nose", None, [("nose/nose-hump-incr", 0.8), ("nose/nose-scale-vert-incr", 0.45), ("nose/nose-point-down", 0.3), ("nose/nose-scale-depth-incr", 0.4)]),
    ("noseWide", None, [("nose/nose-scale-horiz-incr", 0.8), ("nose/nose-width2-incr", 0.4), ("nose/nose-flaring-incr", 0.4)]),
    ("jaw", None, [("head/head-square", 0.7), ("chin/chin-width-incr", 0.5), ("chin/chin-bones-incr", 0.4)]),
    ("round", None, [("head/head-round", 0.7), ("cheek/l-cheek-volume-incr", 0.5), ("cheek/r-cheek-volume-incr", 0.5)]),
    ("long", None, [("head/head-scale-vert-incr", 0.6), ("head/head-oval", 0.5), ("head/head-scale-horiz-decr", 0.4)]),
    ("cheeks", None, [("cheek/l-cheek-bones-incr", 0.7), ("cheek/r-cheek-bones-incr", 0.7), ("cheek/l-cheek-inner-decr", 0.4), ("cheek/r-cheek-inner-decr", 0.4)]),
    ("eyes", None, [("eyes/l-eye-scale-incr", 0.55), ("eyes/r-eye-scale-incr", 0.55), ("eyes/l-eye-corner2-up", 0.4), ("eyes/r-eye-corner2-up", 0.4)]),
    ("lips", None, [("mouth/mouth-lowerlip-volume-incr", 0.7), ("mouth/mouth-upperlip-volume-incr", 0.7), ("mouth/mouth-scale-horiz-incr", 0.3)]),
    ("chin", None, [("chin/chin-prominent-incr", 0.6), ("chin/chin-height-incr", 0.5), ("chin/chin-jaw-drop-incr", 0.3)]),
]

SKINS = {
    "m": ["young_caucasian_male/young_lightskinned_male_diffuse.png", "middleage_caucasian_male/middleage_lightskinned_male_diffuse.png",
          "old_caucasian_male/old_lightskinned_male_diffuse.png", "young_asian_male/young_lightskinned_male_diffuse3.png"],
    "f": ["young_caucasian_female/young_lightskinned_female_diffuse.png", "middleage_caucasian_female/middleage_lightskinned_female_diffuse.png",
          "young_asian_female/young_lightskinned_female_diffuse3.png", "young_caucasian_female2/young_lightskinned_female_diffuse2.png"],
}


def crop_uv(uv, box):
    return (uv - [box[0], box[1]]) / [box[2] - box[0], box[3] - box[1]]


def face_moves(fig):
    """how the figure's points (at rest) move for each way a face can differ; nothing below the neck"""
    m = np.clip(fig.neck * 1.15 - 0.15, 0, 1)
    m = m * m * (3 - 2 * m)
    # and nothing at the neck's root, where the head joins what's worn
    y = fig.st.v[:, 1]
    low = fig.st.a["neck_01"][1]
    m = m * np.clip((y - low + 0.01) / 0.06, 0, 1)
    out = []
    for name, sliders, targets in FACES:
        dm = fig.human(**(sliders or {}), extra=[(t, w) for t, w in targets])
        d = fig.variant(dm)["rest"] - fig.rest
        out.append(d * m[:, None])
    return out


def landmarks(fig):
    """where the face is, metres, as the figure stands (measured on MakeHuman's average faces)"""
    J = lambda n: fig.base.joint(fig.body_dm, "joint-" + n) * fig.st.scale + fig.st.shift
    if fig.sex == "m":
        return dict(mouth=1.5630, nose=1.5745, chin=1.512, ear=(0.085, 1.608, 0.05), eye=1.620, front=0.155, neck=0.075)
    return dict(mouth=1.6125, nose=1.6255, chin=1.565, ear=(0.091, 1.652, 0.022), eye=1.671, front=0.13, neck=0.05)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def lash_line(pos, on, rim, eye_y, upper, lower, width):
    """a dark line along the edges of the eyelids (rim: the points round the eyes' openings)"""
    from scipy.spatial import cKDTree
    out = np.zeros(on.shape)
    near = on & (np.abs(pos[..., 1] - eye_y) < 0.03)
    d, i = cKDTree(rim).query(pos[near])
    # the upper lid's edge or the lower one's
    r = rim[i]
    up = np.zeros(len(r))
    for s in (1, -1):
        own = rim[rim[:, 0] * s > 0]
        mid, half = own[:, 1].mean(), np.ptp(own[:, 1]) / 2
        m = r[:, 0] * s > 0
        up[m] = np.clip((r[m, 1] - mid) / half * 1.6 + 0.5, 0, 1)
    out[near] = np.clip(1 - d / (width * (0.55 + 0.45 * up)), 0, 1) ** 0.7 * (lower + (upper - lower) * up)
    return ndimage.gaussian_filter(out, 0.5)


def paint_masks(fig, pos, nor, on, skin_photo, brows, rim):
    """pos, nor: images of where each texel of the face is as the figure stands, and which way it faces;
    skin_photo: a photographed skin (its shaved scalp shows where hair grows); brows: MakeHuman eyebrows (mhclo)"""
    L = landmarks(fig)
    h, w = on.shape
    x, y, z = np.abs(pos[..., 0]), pos[..., 1], pos[..., 2]
    r = np.random.default_rng(5)
    noise = ndimage.gaussian_filter(r.standard_normal((h, w)), 1.0)
    noise = noise / noise.std()
    blotch = ndimage.gaussian_filter(r.standard_normal((h, w)), 5.0)
    blotch = blotch / blotch.std()
    # the scalp: darker than the face in the photo
    g = bake.linear(skin_photo.astype(np.float64)) @ [0.2126, 0.7152, 0.0722]
    g = ndimage.gaussian_filter(np.where(on, g, np.median(g[on])), 5)
    face = np.median(g[on & (z > L["front"] - 0.03) & (y < L["eye"])])
    scalp = step(0.86, 0.68, g / face)
    hair = (y > L["ear"][1] - 0.035) & ((z < L["ear"][2] + 0.035) | (y > L["eye"] + 0.035))
    ear = (x > L["ear"][0] - 0.013) & (np.abs(y - L["ear"][1]) < 0.034) & (np.abs(z - L["ear"][2]) < 0.03)
    scalp = scalp * hair * ~ear
    crown = step(L["eye"] + 0.062, L["eye"] + 0.085, y) + step(L["ear"][2] + 0.005, L["ear"][2] - 0.02, z) * step(L["ear"][1] - 0.02, L["ear"][1], y)
    # the temples, down to the sideburns in front of the ears
    e = L["ear"]
    edge = e[2] + np.interp(y, [e[1] - 0.012, e[1] + 0.006, L["eye"] + 0.03, L["eye"] + 0.062], [0.012, 0.020, 0.040, 0.060])
    temple = step(-0.004, 0.004, edge - z + blotch * 0.0012) * step(e[1] - 0.016, e[1] - 0.006, y) * step(0.045, 0.055, x)
    scalp = np.clip(np.maximum(np.maximum(scalp, temple * ~ear), np.clip(crown, 0, 1) * ~ear), 0, 1)
    scalp = ndimage.gaussian_filter(bake.fill(scalp, on), 2.0)
    # a beard: along the jaw from the sideburns, over the chin, joined to the moustache
    s = np.clip((z - L["ear"][2]) / (L["front"] - L["ear"][2]), 0, 1)
    top = L["mouth"] + 0.010 + (L["ear"][1] + 0.012 - L["mouth"] - 0.010) * (1 - s) ** 1.7
    low = (L["chin"] - 0.013) * s + (L["ear"][1] - 0.062) * (1 - s)
    dy = y - L["mouth"]
    lips = 1 - step(0.75, 1.15, np.hypot(x / 0.0265, np.where(dy > 0, dy / 0.0078, dy / 0.0095)))
    beard = step(-0.004, 0.006, top - y + blotch * 0.0012) * step(-0.004, 0.006, y - low + blotch * 0.0012) * step(L["ear"][2] + 0.004, L["ear"][2] + 0.016, z)
    beard = beard * (1 - lips) * ~ear
    # not the hollow under the lower lip's corners, nor the nose
    beard *= 1 - 0.55 * np.exp(-(((x - 0.017) / 0.008) ** 2 + ((y - L["mouth"] + 0.0145) / 0.005) ** 2))
    arch = L["mouth"] + 0.0135 - 0.010 * np.clip(x / 0.032, 0, 1) ** 2  # its middle line, dropping to the corners
    tache = step(0.034, 0.027, x) * step(0.0068, 0.0032, np.abs(y - arch + blotch * 0.0006)) * step(L["front"] - 0.045, L["front"] - 0.02, z) * (1 - lips)
    beard = np.maximum(beard, tache * 0.95)
    grain = lambda m, a: np.clip(m * (1 + a * noise * (0.35 + 0.65 * (1 - m))), 0, 1)
    # eyebrows: MakeHuman's, seen from in front of the skin
    out = []
    for b in brows:
        c = mh.Clothes(b)
        v = c.fit(fig.body_dm) * fig.st.scale + fig.st.shift
        t = tree(v, [[q[0] for q in f] for f in c.faces])
        a = bake.load(c.mat()["diffuseTexture"], mode="RGBA")[..., 3]
        bh, bw = a.shape
        m = np.zeros((h, w))
        near = on & (np.abs(y - L["eye"] - 0.02) < 0.03) & (z > L["front"] - 0.06)
        for i, j in zip(*np.nonzero(near)):
            o, d = pos[i, j], nor[i, j]
            hit = t.ray_cast((o + d * 0.012).tolist(), (-d).tolist(), 0.02)
            if hit[2] is None:
                continue
            f = c.faces[hit[2]]
            q = np.array(hit[0])
            tri = [v[k[0]] for k in f]
            uv = np.array([c.vt[k[1]] for k in f])
            best = None
            for k in range(1, len(f) - 1):
                A, B, C = tri[0], tri[k], tri[k + 1]
                e0, e1, e2 = B - A, C - A, q - A
                d00, d01, d11, d20, d21 = e0 @ e0, e0 @ e1, e1 @ e1, e2 @ e0, e2 @ e1
                den = d00 * d11 - d01 * d01
                if abs(den) < 1e-16:
                    continue
                b1, b2 = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
                bad = max(0, -b1) + max(0, -b2) + max(0, b1 + b2 - 1)
                if best is None or bad < best[0]:
                    best = (bad, (1 - b1 - b2) * uv[0] + b1 * uv[k] + b2 * uv[k + 1])
            if best is None:
                continue
            u = best[1]
            m[i, j] = a[int(np.clip((1 - u[1]) * bh, 0, bh - 1)), int(np.clip(u[0] * bw, 0, bw - 1))]
        m = np.clip(ndimage.gaussian_filter(m, 0.6) * (1.25 if fig.sex == "m" else 1.45), 0, 1)
        lash = lash_line(pos, on, rim, L["eye"], *((0.40, 0.08, 0.0017) if fig.sex == "m" else (0.72, 0.16, 0.0023)))
        out.append(np.maximum(m, lash))
    # (carried past the edges of the face's pieces, or a line of bare skin shows where they join)
    over = lambda m: bake.fill(m, on)
    return dict(brows=out, scalp=over(grain(scalp, 0.10)), beard=over(grain(beard, 0.16)), tache=over(grain(tache, 0.16)), lips=lips)
