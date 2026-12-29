"""Heads and skin: which way faces vary, the photographed skins made neutral, and the painted masks
(eyebrows, a shaved scalp, stubble and beards, a moustache, lips and kohl)."""
import glob
import os
import numpy as np
from scipy import ndimage
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree
import bake
import cloth
import mh
from parts import tree

# the head's own piece of MakeHuman's uv layout (v down; the face lies on its side in it: u runs down it)
FACE = (0.632, 0.176, 1.0, 0.86)
# the rest of the skin: which piece of the layout, and how many texels it gets; the left hand and foot share the
# right one's picture, turned over (where one becomes the other)
AREAS = {"hand": ((0.358, 0.799, 0.558, 0.993), (784, 752), 1.12441), "foot": ((0.018, 0.826, 0.196, 0.994), (448, 416), 0.389), "body": ((0.0, 0.02, 0.76, 0.868), (336, 376), None)}
# (a man's are the player's own, held up before the camera)
SMALLER = {("hand", "f"): (520, 496), ("foot", "f"): (392, 368)}
# the front of the face gets more of its picture than the back of the head, which is hair or cloth
WARP = [([0, 0.38, 1], [0, 0.26, 1]), ([0, 0.31, 0.69, 1], [0, 0.20, 0.80, 1])]

both = lambda t, k: [(f"{t.split('/')[0]}/{s}-{t.split('/')[1]}", k) for s in "lr"]
LOOK = "expression/units/caucasian/"
GIRL = {"f": 0.7, "m": 1.0}
def young(k):
    """what a child's face has besides MakeHuman's: larger eyes, a small nose, a grown-up's lips made a child's"""
    return [("mouth/mouth-lowerlip-volume-decr", 0.35), ("mouth/mouth-lowerlip-height-decr", 0.45), ("mouth/mouth-scale-horiz-decr", 0.15), *both("eyes/eye-scale-incr", 1.4 * k), *both("eyes/eye-height2-incr", 0.8 * k),
            ("nose/nose-scale-horiz-decr", 1.5 * k), ("nose/nose-scale-depth-decr", 0.8 * k), ("nose/nose-point-up", 0.7 * k), ("nose/nose-volume-decr", 1.2 * k), ("forehead/forehead-scale-vert-decr", 0.9 * k)]


# ways a face can differ, each used from -1 to 1 (see faceFor in src/engine/character/people/face.ts, which also says how
# far each may go on a man and on a woman); MakeHuman's own targets, or its sliders for age and origin. The features (nose,
# lips, eyes, brow) are strong and the skull's outlines gentle: the other way round, everybody was a box or an egg with the
# same face on it.
FACES = [
    ("old", dict(age=0.92), []),
    ("african", dict(race=(0.0, 0.0, 1.0)), []),
    ("asian", dict(race=(0.0, 1.0, 0.0)), []),
    ("nose", None, [("nose/nose-hump-incr", 0.9), ("nose/nose-scale-vert-incr", 0.4), ("nose/nose-point-down", 0.5), ("nose/nose-scale-depth-incr", 0.45), ("nose/nose-width1-incr", 0.3)]),
    ("noseWide", None, [("nose/nose-scale-horiz-incr", 0.7), ("nose/nose-width2-incr", 0.3), ("nose/nose-flaring-incr", 0.6), ("nose/nose-nostrils-width-incr", 0.4), ("nose/nose-point-width-incr", 0.3)]),
    ("jaw", None, [("head/head-square", 0.35), ("chin/chin-width-incr", 0.5), ("chin/chin-bones-incr", 0.8), ("chin/chin-jaw-drop-incr", 0.2)]),
    ("round", None, [("head/head-round", 0.4), *both("cheek/cheek-volume-incr", 0.8), ("chin/chin-height-decr", 0.2)]),
    ("long", None, [("head/head-scale-vert-incr", 0.45), ("head/head-oval", 0.4), ("head/head-scale-horiz-decr", 0.3)]),
    ("cheeks", None, [*both("cheek/cheek-bones-incr", 1.3), *both("cheek/cheek-inner-decr", 0.8), *both("cheek/cheek-volume-decr", 0.3)]),
    ("eyes", None, [*both("eyes/eye-scale-incr", 0.9)]),
    ("lips", None, [("mouth/mouth-lowerlip-volume-incr", 1.2), ("mouth/mouth-upperlip-volume-incr", 1.2), ("mouth/mouth-upperlip-height-incr", 0.5), ("mouth/mouth-lowerlip-height-incr", 0.5)]),
    ("chin", None, [("chin/chin-prominent-incr", 1.0), ("chin/chin-height-incr", 0.7), ("chin/chin-jaw-drop-incr", 0.2)]),
    # (and what tells brothers apart)
    ("apart", None, [*both("eyes/eye-trans-out", 0.9)]),
    ("hooded", None, [*both("eyes/eye-eyefold-down", 1.1), *both("eyes/eye-eyefold-convex", 0.9), *both("eyes/eye-height2-decr", 0.35)]),
    ("wideEyes", None, [*both("eyes/eye-height2-incr", 0.6), *both("eyes/eye-height1-incr", 0.5), *both("eyes/eye-height3-incr", 0.5)]),
    ("bags", None, [*both("eyes/eye-bag-incr", 1.2), *both("eyes/eye-bag-out", 0.9), ("mouth/mouth-laugh-lines-in", 1.0)]),
    ("brow", None, [("eyebrows/eyebrows-trans-forward", 0.7), ("forehead/forehead-trans-backward", 0.5), ("nose/nose-width1-incr", 0.6)]),
    ("browLow", None, [("eyebrows/eyebrows-trans-down", 0.8), ("eyebrows/eyebrows-angle-down", 0.3)]),
    ("noseTip", None, [("nose/nose-point-width-incr", 1.0), ("nose/nose-volume-incr", 0.8), ("nose/nose-width3-incr", 0.4)]),
    ("noseUp", None, [("nose/nose-point-up", 0.9), ("nose/nose-curve-concave", 0.8), ("nose/nose-base-up", 0.5)]),
    ("mouthWide", None, [("mouth/mouth-scale-horiz-incr", 1.0), ("mouth/mouth-dimples-in", 0.3)]),
    ("mouthLow", None, [("mouth/mouth-trans-down", 0.6), ("mouth/mouth-philtrum-volume-incr", 0.5)]),
    ("ears", None, [*both("ears/ear-scale-incr", 0.6), *both("ears/ear-wing-incr", 0.6), *both("ears/ear-lobe-incr", 0.5)]),
    ("full", None, [("head/head-fat-incr", 0.8), ("neck/neck-double-incr", 0.5), *both("cheek/cheek-volume-incr", 0.4)]),
    ("forehead", None, [("forehead/forehead-scale-vert-incr", 0.35), ("forehead/forehead-temple-decr", 0.5)]),
    ("pointed", None, [("chin/chin-triangle", 1.0), ("head/head-invertedtriangular", 0.35), ("chin/chin-width-decr", 0.3)]),
    # (no face is the same on both sides: these lean one way or the other)
    ("askewBrow", None, [("asym/asym-brown-1-l", 0.78), ("asym/asym-brown-2-l", 0.78)]),
    ("askewEye", None, [("asym/asym-eye-1-l", 0.9), ("asym/asym-eye-4-l", 0.9), ("asym/asym-eye-7-l", 0.9)]),
    ("askewNose", None, [("asym/asym-nose-1-l", 0.9), ("asym/asym-nose-3-l", 0.9)]),
    ("askewMouth", None, [("asym/asym-mouth-1-l", 0.96), ("asym/asym-mouth-2-l", 0.96)]),
    ("askewJaw", None, [("asym/asym-jaw-1-l", 0.78), ("asym/asym-jaw-3-l", 0.78), ("asym/asym-cheek-1-l", 0.52)]),
    # and how it rests (from 0 up)
    ("squint", None, [(LOOK + "eye-left-slit", 0.7), (LOOK + "eye-right-slit", 0.7), (LOOK + "eyebrows-left-down", 0.2), (LOOK + "eyebrows-right-down", 0.2)]),
    ("smile", None, [(LOOK + "mouth-corner-puller", 0.6), (LOOK + "eye-left-slit", 0.15), (LOOK + "eye-right-slit", 0.15)]),
    ("press", None, [(LOOK + "mouth-compression", 0.6)]),
    ("frown", None, [(LOOK + "eyebrows-left-down", 0.7), (LOOK + "eyebrows-right-down", 0.7), (LOOK + "mouth-depression", 0.3)]),
    # which way the eyes and brows slant: up at the outer ends, or down
    ("tilt", None, [*both("eyes/eye-corner2-up", 0.9), *both("eyes/eye-corner1-down", 0.3), ("eyebrows/eyebrows-angle-up", 0.6)]),
    # the whole head larger (a tall, broad man's looked small on him)
    ("size", None, [("head/head-scale-vert-incr", 0.5), ("head/head-scale-horiz-incr", 0.7), ("head/head-scale-depth-incr", 0.6)]),
    # the plain face made a man's and a woman's, always the whole of it: MakeHuman's average woman has a wide skull over a
    # flat lower face, a man's neck and small eyes under a low brow, its man heavy lids and a wedge of a nose. (Here and not in
    # the figure itself, whose head every hat, beard and headcloth was made on: they follow a face, whichever it is.)
    ("own", None, {
        "f": [("neck/neck-scale-horiz-decr", 0.55), ("neck/neck-scale-depth-decr", 0.3), ("neck/measure-neck-circ-decr", 0.35), *both("ears/ear-scale-decr", 0.5), *both("ears/ear-wing-decr", 0.5),
              ("chin/chin-triangle", 0.45), ("chin/chin-jaw-drop-decr", 0.3), ("chin/chin-width-decr", 0.25), ("head/head-scale-horiz-decr", 0.45), ("forehead/forehead-scale-vert-decr", 0.15), ("forehead/forehead-trans-forward", 0.15),
              *both("cheek/cheek-bones-incr", 0.35), ("eyebrows/eyebrows-trans-up", 0.35), ("eyebrows/eyebrows-angle-up", 0.5), ("eyebrows/eyebrows-trans-backward", 0.35), *both("eyes/eye-scale-incr", 0.3), *both("eyes/eye-height2-incr", 0.15),
              ("nose/nose-scale-vert-decr", 0.3), ("nose/nose-scale-depth-decr", 0.3), ("nose/nose-point-width-decr", 0.3), ("mouth/mouth-angles-up", 0.3), ("mouth/mouth-lowerlip-volume-incr", 0.15)],
        "m": [*both("eyes/eye-height2-incr", 0.35), *both("eyes/eye-height1-incr", 0.15), *both("eyes/eye-scale-incr", 0.2), ("eyebrows/eyebrows-trans-up", 0.35), ("eyebrows/eyebrows-angle-up", 0.4), ("mouth/mouth-angles-up", 0.3),
              ("chin/chin-bones-decr", 0.2), ("chin/chin-prominent-incr", 0.25), ("head/head-oval", 0.25), *both("cheek/cheek-bones-incr", 0.3), *both("cheek/cheek-inner-decr", 0.3),
              ("nose/nose-width3-decr", 0.45), ("nose/nose-scale-vert-decr", 0.2), ("nose/nose-hump-incr", 0.2), ("nose/nose-point-width-decr", 0.35), ("nose/nose-volume-decr", 0.2), ("nose/nose-width1-incr", 0.15),
              ("mouth/mouth-philtrum-volume-incr", 0.2), ("mouth/mouth-cupidsbow-incr", 0.3), ("mouth/mouth-lowerlip-volume-incr", 0.2), *both("ears/ear-wing-decr", 0.4), *both("ears/ear-scale-decr", 0.2)]}),
    # a child's head, in place of `own`: of about eleven, and of about four (MakeHuman's own children; those between are some of each).
    # Its shape only: as large as the grown one's, for what's worn on it; how large a head is, is the skeleton's (BodyParams.head)
    # (theirs have a grown-up's lips and rather small eyes; and a girl's is nearly a boy's, without the full lips and the small chin the women are given)
    ("child", dict(age=0.1875, gender=GIRL, calm="m"), young(0.35)),
    ("little", dict(age=0.065, gender=GIRL, calm="m"), young(0.5)),
]
CHILDREN = ("child", "little")

SKINS = {
    "m": ["young_caucasian_male/young_lightskinned_male_diffuse.png", "middleage_caucasian_male/middleage_lightskinned_male_diffuse.png",
          "old_caucasian_male/old_lightskinned_male_diffuse.png", "young_asian_male/young_lightskinned_male_diffuse3.png"],
    "f": ["young_caucasian_female/young_lightskinned_female_diffuse.png", "middleage_caucasian_female/middleage_lightskinned_female_diffuse.png",
          "young_asian_female/young_lightskinned_female_diffuse3.png", "young_caucasian_female2/young_lightskinned_female_diffuse2.png"],
}


# the finger nails in the hand's piece of the layout, shares of it: the middle of each, which way the finger points
# there, half how wide and half how long it is (thumb, then on to the little finger): where the plates cut in the body are
NAILS = [((0.8959, 0.7413), (0.21, 0.98), 0.0184, 0.0197), ((0.7149, 0.9444), (0.17, 0.985), 0.0148, 0.0189),
         ((0.4369, 0.9576), (-0.24, 0.97), 0.0150, 0.0184), ((0.2806, 0.8027), (-0.8, 0.6), 0.0120, 0.0167), ((0.2494, 0.6163), (-0.99, 0.12), 0.0103, 0.0107)]


def nails(size):
    """for each texel of the hand's picture: how much it is of a nail, how far along it (-1 at the root, 1 at the tip)
    and how far across, and how near its edge"""
    w, h = size
    x, y = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
    on, along, rim = np.zeros((h, w)), np.zeros((h, w)), np.zeros((h, w))
    for (cx, cy), d, half, long in NAILS:
        d = np.array(d) / np.hypot(*d)
        a = ((x - cx) * d[0] + (y - cy) * d[1]) / long
        b = ((x - cx) * -d[1] + (y - cy) * d[0]) / half
        # (straight sides, a round root and a rounder tip)
        r = (np.abs(b) ** 3.2 + np.abs(a) ** 2.6) ** (1 / 2.8)
        m = step(1.09, 0.90, r)
        on, along = np.maximum(on, m), np.where(r < 1.6, a, along)
        rim = np.maximum(rim, np.exp(-(((r - 1.05) / 0.10) ** 2)) * step(1.15, 0.2, a))
    return on, along, rim


def crop_uv(uv, box):
    return (uv - [box[0], box[1]]) / [box[2] - box[0], box[3] - box[1]]


def _bend(a, k, back=False):
    x = np.linspace(0, 1, 1025)
    y = PchipInterpolator(*WARP[k])(x)
    return np.interp(a, y, x) if back else np.interp(a, x, y)


def face_uv(uv):
    """MakeHuman's uv as places in a face's own picture"""
    q = crop_uv(uv, FACE)
    return np.stack([_bend(q[..., 0], 0), _bend(q[..., 1], 1)], -1)


def area_uv(uv, area):
    box, _, turn = AREAS[area]
    q = uv.copy()
    if turn and q[..., 0].mean() > turn / 2:
        q[..., 0] = turn - q[..., 0]
    return crop_uv(q, box)


def photo_uv(at, area):
    """and back again: where in MakeHuman's own pictures a place is"""
    if area == "face":
        at = np.stack([_bend(at[..., 0], 0, True), _bend(at[..., 1], 1, True)], -1)
    box = FACE if area == "face" else AREAS[area][0]
    return at * [box[2] - box[0], box[3] - box[1]] + [box[0], box[1]]


def face_moves(fig):
    """how the figure's points (at rest) move for each way a face can differ; nothing below the neck"""
    m = np.clip(fig.neck * 1.15 - 0.15, 0, 1)
    m = m * m * (3 - 2 * m)
    # and nothing at the neck's root, where the head joins what's worn
    y = fig.st.v[:, 1]
    low = fig.st.a["neck_01"][1]
    m = m * np.clip((y - low + 0.01) / 0.06, 0, 1)
    return [(v["rest"] - fig.rest) * m[:, None] for v in heads(fig)]


def heads(fig):
    """the figure with each way's face, its head where the figure's own is (age and origin make a body taller or
    shorter, and the whole head higher or lower: that isn't the face's)"""
    if not hasattr(fig, "heads"):
        fig.heads = []
        on = (fig.neck[:13380] > 0.95) & (fig.st.v[:13380, 1] > fig.st.a["neck_01"][1] + 0.06)
        much = lambda x: np.sqrt(((x[:13380][on] - x[:13380][on].mean(0)) ** 2).sum(1).mean())
        for name, sliders, targets in FACES:
            sliders = {k: x[fig.sex] if isinstance(x, dict) else x for k, x in (sliders or {}).items()}
            v = fig.variant(fig.human(**sliders, extra=list(targets[fig.sex] if isinstance(targets, dict) else targets)))
            v["by"] = (v["rest"] - fig.rest)[:13380][on].mean(0) if sliders else np.zeros(3)
            v["rest"] = v["rest"] - v["by"]
            v["mid"], v["large"] = fig.rest[:13380][on].mean(0), much(fig.rest) / much(v["rest"]) if name in CHILDREN else 1.0
            v["rest"] = v["mid"] + (v["rest"] - v["mid"]) * v["large"]
            fig.heads.append(v)
    return fig.heads


# how far each goes when it's all the way, radians or metres (the shader's own numbers: material.ts)
BLINK, JAW, SMILE = 1.2, 0.5, 0.012
CORNER = np.array([0.62, 0.62, -0.48])
MIMES = [[(LOOK + "eye-left-closure", 1.0), (LOOK + "eye-right-closure", 1.0)],
         [(LOOK + "mouth-open", 1.0)], [(LOOK + "mouth-corner-puller", 1.0)]]


def mime_moves(fig):
    """how the points move, as the figure stands, when the eyes shut, the mouth opens, its corners go up"""
    return [fig.variant(fig.human(extra=t))["st"].v - fig.st.v for t in MIMES]


def mimes(at, moves, eyes, hinge):
    """those three moves as one number each: the angle about the eye, the angle about the jaw's hinge, and how far along
    a smile's own way (eyes: the middles of the left and the right; hinge: y, z)"""
    def turn(d, c):
        r, q = at[:, 1:] - c, at[:, 1:] + d[:, 1:] - c
        # (round x: up goes to the front)
        a = np.arctan2(r[:, 0], r[:, 1]) - np.arctan2(q[:, 0], q[:, 1])
        return (a + np.pi) % (2 * np.pi) - np.pi
    lid = turn(moves[0], np.where(at[:, :1] > 0, eyes[0][None, 1:], eyes[1][None, 1:]))
    lid = lid * (np.linalg.norm(moves[0], axis=1) > 4e-4) * (np.linalg.norm(at - np.where(at[:, :1] > 0, eyes[0][None], eyes[1][None]), axis=1) < 0.035)
    jaw = turn(moves[1], np.asarray(hinge)[None]) * (np.linalg.norm(moves[1], axis=1) > 4e-4)
    way = CORNER / np.linalg.norm(CORNER)
    s = (moves[2] * np.stack([np.sign(at[:, 0]) * way[0], np.full(len(at), way[1]), np.full(len(at), way[2])], 1)).sum(1)
    out = np.stack([lid / BLINK, jaw / JAW, s / (SMILE * np.linalg.norm(CORNER)), np.zeros(len(at))], 1)
    print("    mimes: the lids turn", np.degrees([lid.min(), lid.max()]).round(), "the jaw", np.degrees([jaw.min(), jaw.max()]).round(), "a smile", (np.abs(s).max() * 1000).round(1), "mm")
    return np.clip(out, -1, 1)


def lips_shut(fig, at, quads, ways):
    """the ways with the lips still touching where they did: some would leave a dark slot between them"""
    L = landmarks(fig)
    n = cloth.normals(at, quads)
    near = (np.abs(at[:, 1] - L["mouth"]) < 0.014) & (np.abs(at[:, 0]) < 0.032) & (at[:, 2] > L["front"] - 0.045)
    near[np.setdiff1d(np.arange(len(at)), np.concatenate(quads))] = False
    up, lo = np.nonzero(near & (n[:, 1] < -0.25))[0], np.nonzero(near & (n[:, 1] > 0.25))[0]
    d, j = cKDTree(at[lo]).query(at[up])
    ok = d < 0.0025
    up, lo = up[ok], lo[j[ok]]
    ends = np.concatenate([up, lo])
    far, k = cKDTree(at[ends]).query(at)
    k_ = np.exp(-(far / 0.005) ** 2)[:, None] * (far < 0.02)[:, None]
    out = []
    for m in ways:
        half = (m[lo] - m[up]) / 2
        out.append(m + np.concatenate([half, -half])[k] * k_)
    print("    lips:", len(up), "pairs", [round(float(np.abs(m[lo] - m[up]).max()) * 1000, 1) for m in ways], "mm apart, now touching")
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
    blotch = ndimage.gaussian_filter(r.standard_normal((h, w)), 9.0)
    blotch = blotch / blotch.std()
    # the scalp: darker than the face in the photo
    g = bake.linear(skin_photo.astype(np.float64)) @ [0.2126, 0.7152, 0.0722]
    g = ndimage.gaussian_filter(np.where(on, g, np.median(g[on])), 8)
    face = np.median(g[on & (z > L["front"] - 0.03) & (y < L["eye"])])
    scalp = step(0.86, 0.68, g / face)
    hair = (y > L["ear"][1] - 0.035) & ((z < L["ear"][2] + 0.035) | (y > L["eye"] + 0.035))
    ear = (x > L["ear"][0] - 0.013) & (np.abs(y - L["ear"][1]) < 0.034) & (np.abs(z - L["ear"][2]) < 0.03)
    scalp = scalp * hair * ~ear
    # the temples, down to the sideburns in front of the ears
    e = L["ear"]
    edge = e[2] + np.interp(y, [e[1] - 0.012, e[1] + 0.006, L["eye"] + 0.03, L["eye"] + 0.062], [0.012, 0.020, 0.040, 0.060])
    # (the hairline over the forehead goes back a little at the temples and turns down to them in a curve, thinning
    # out unevenly: a straight edge with corners looks painted)
    fine = ndimage.gaussian_filter(r.standard_normal((h, w)), 3.0)
    ragged = blotch * 0.0009 + fine / fine.std() * 0.0009
    # (a woman's lower and round, a man's square, and further back at the temples)
    man = fig.sex == "m"
    over_ = y - (L["eye"] + (0.065 + 0.007 * np.exp(-(((x - 0.036) / 0.014) ** 2)) if man else 0.068 - 4.5 * np.maximum(0, x - 0.014) ** 2))
    edge = edge + (0 if man else 0.007 * step(L["eye"] + 0.005, L["eye"] + 0.03, y))
    back = np.where((y > e[1] - 0.012) & ((x > 0.050) | (y > L["eye"] + 0.055)), edge - z, -0.03)
    k = np.clip(0.5 + (over_ - back) / 0.044, 0, 1)
    line = back * (1 - k) + over_ * k + 0.022 * k * (1 - k) + ragged
    within = step(-0.006, 0.008, line)
    behind = step(e[2] + 0.005, e[2] - 0.02, z) * step(e[1] - 0.02, e[1], y)
    scalp = np.clip(np.maximum(np.maximum(scalp * step(-0.010, 0.002, line), within * step(e[1] - 0.016, e[1] - 0.006, y)), behind) * ~ear, 0, 1)
    scalp = ndimage.gaussian_filter(bake.fill(scalp, on), 1.6)
    # a beard: along the jaw from the sideburns, over the chin, joined to the moustache
    s = np.clip((z - L["ear"][2]) / (L["front"] - L["ear"][2]), 0, 1)
    top = L["mouth"] + 0.010 + (L["ear"][1] + 0.012 - L["mouth"] - 0.010) * (1 - s) ** 1.7
    low = (L["chin"] - 0.013) * s + (L["ear"][1] - 0.062) * (1 - s)
    # (the lips are where the photograph is red)
    lin = bake.linear(skin_photo.astype(np.float64))
    red = ndimage.gaussian_filter(lin[..., 0] / np.maximum(lin[..., 1], 1e-3), 1.2)
    near = on & (x < 0.034) & (np.abs(y - L["mouth"]) < 0.019) & (z > L["front"] - 0.05)
    red = red / np.median(red[on & (z > L["front"] - 0.06) & (np.abs(y - L["mouth"]) < 0.04)])
    lips = step(1.10, 1.32, red) * near
    piece, n = ndimage.label(lips > 0.3)  # (so are the nostrils)
    piece = ndimage.binary_dilation(piece == 1 + np.argmax([(piece == i + 1).sum() for i in range(n)]), iterations=3)
    lips = ndimage.gaussian_filter(lips * piece, 1.0)
    # their upper and lower edges, across the mouth
    c = np.linspace(0, 0.034, 35)
    k = np.round(x / 0.034 * 34).astype(int)
    inside = (lips > 0.4) & near
    wide = np.array([inside[near & (k == i)].any() for i in range(35)])
    corner = c[np.nonzero(wide)[0].max()]
    up = np.array([y[inside & (k == i)].max() if wide[i] else np.nan for i in range(35)])
    lo = np.array([y[inside & (k == i)].min() if wide[i] else np.nan for i in range(35)])
    end = np.nanmean([up[wide][-1], lo[wide][-1]])
    up, lo = (np.interp(x, np.append(c[wide], corner + 0.002), np.append(ndimage.gaussian_filter1d(e[wide], 1.5), end)) for e in (up, lo))
    side = np.clip((x - corner) / 0.008, 0, 1)
    # bare round the mouth: the lips and a hair's breadth more
    bare = np.maximum(step(0.0012, -0.0004, y - up) * step(0.0016, 0.0002, lo - y) * step(0.003, 0, x - corner), lips)
    beard = step(-0.004, 0.007, top - y + blotch * 0.0012) * step(-0.005, 0.008, y - low + blotch * 0.0012) * step(L["ear"][2] + 0.004, L["ear"][2] + 0.016, z)
    # thinner on the cheeks than on the jaw and the chin, and beside the tuft under the lip
    beard *= 0.88 + 0.12 * step(0.022, 0.002, y - low - 0.012)
    beard *= 1 - 0.28 * step(0.006, 0.010, x) * step(0.024, 0.017, x) * step(0.0115, 0.0085, lo - y) * step(-0.004, 0.001, lo - y)
    # a moustache: from the lip nearly to the nose, thinner in the groove under it, its ends down past the corners of the mouth
    tall = 0.0122 - 0.0040 * np.clip(x / corner, 0, 1) ** 2
    tache = step(-0.0002, 0.0010, y - up) * step(tall + 0.0016, tall - 0.0022, y - up) * step(corner + 0.001, corner - 0.002, x) * (1 - 0.35 * np.exp(-((x / 0.0026) ** 2)))
    t = np.clip((x - corner + 0.004) / 0.013, 0, 1)
    line = end + 0.0045 - 0.013 * t ** 1.4
    tail = step(0.0042 - 0.0018 * t, 0.0016 - 0.0010 * t, np.abs(y - line)) * step(corner - 0.004, corner - 0.001, x) * step(corner + 0.0095, corner + 0.0065, x)
    tache = ndimage.gaussian_filter(np.maximum(tache, tail), 1.8) * step(L["front"] - 0.055, L["front"] - 0.03, z) * (1 - bare)
    beard = np.maximum(beard * (1 - bare) * ~ear, tache)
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
        m = np.clip(ndimage.gaussian_filter(m, 0.9) * (1.25 if fig.sex == "m" else 1.45), 0, 1)
        lash = lash_line(pos, on, rim, L["eye"], *((0.62, 0.10, 0.0016) if fig.sex == "m" else (0.95, 0.22, 0.0021)))
        out.append(np.maximum(m, lash))
    # (carried past the edges of the face's pieces, or a line of bare skin shows where they join)
    over = lambda m: bake.fill(m, on)
    return dict(brows=out, scalp=over(scalp), beard=over(beard), tache=over(tache), lips=over(lips))
