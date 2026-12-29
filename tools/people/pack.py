"""Puts every finished piece into the files the game loads:

  people.bin       every mesh (desktop): positions, shading, weights and moves as small integers,
                   compressed with meshoptimizer; three index lists a piece (near, middle, far)
  people-lite.bin  the same without the near lists and the points only they use (phones)
  people-own.bin   for the player on a phone, who is always seen close: what he comes in, whole
  people-lite-more.bin  what a phone's crowd has besides, fetched once the game runs (LATER)
  people-own-more.bin  the rest of what the menu's wardrobe has for him (fetched when he picks it)
  colour, normal, mask .webp, and the same -half for phones: clothes and shoes, painted by paint.py (dyed in the game,
                   so their colour is one number, light or dark). A computer's have places of their own, larger
  fine/*.webp      each garment's part of a computer's three, in full (fine.ts fetches them as they're worn)
  skin, skin-normal .webp  faces, hands and the rest of the skin, the masks for hair on it, and eyes; the bumps at half
                   the size
  robe, robe-half .webp    the dishdasha's own (tailor.py): bumps across, bumps down, shade, one above the other

The layout of the .bin files is written out in src/engine/character/people/kit.ts, which reads them.
"""
import copy
import json
import os
import pickle
import struct
from multiprocessing import get_context
import numpy as np
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import ConvexHull, Delaunay, cKDTree
import meshoptimizer as mo
from PIL import Image

import bake
import collars
import carry
import cloth
import faces
import figure
import headcloth
import outfits
import paint
import paint_skin
import parts
import squeeze
import tailor
import wardrobe

ATLAS = (4096, 2048)
# the clothes' picture on a computer
FINE = (4096, 4096)
SKIN = (2048, 2960)
VERSION = 2


def lit_by_itself(name, shade):
    """cloth's folds are lit by the cloth round them too, white cloth's most: only a dark one is black inside"""
    if name in ("cap_m", "hardhat_m", "gahfiya", "helmet_m", "vest_m"):
        # (a hat's few points in the corner its peak makes spread their shade up its front in dark blocks: its picture has it)
        shade = shade.copy()
        shade[:, 0] = 255 - (255 - shade[:, 0].astype(float)) * 0.3
    pale = 0.80 if name.startswith(("ghutra", "shemagh", "dishdasha")) else 0.0 if name.startswith(("skin_", "eyes_")) else 0.45
    s = shade[:, 0] / 255
    shade = shade.copy()
    shade[:, 0] = np.round(s / (1 - pale * (1 - s)) * 255 if pale < 0.8 else np.maximum(0.16, s) / (1 - pale * (1 - np.maximum(0.16, s))) * 255)
    return shade


# (what a file holds already, and where: each file starts with none)
SAID = {}


def put(out, b):
    """append bytes, unless the same are in there already; returns [offset, bytes]"""
    if b not in SAID:
        SAID[b] = len(out)
        out += b
        while len(out) % 4:
            out.append(0)
    return [SAID[b], len(b)]


def stream(out, a, stride):
    """append an array of points' data, compressed; returns [offset, bytes]"""
    a = np.ascontiguousarray(a)
    raw = a.view(np.uint8).reshape(len(a), -1)
    if raw.shape[1] < stride:
        raw = np.concatenate([raw, np.zeros((len(raw), stride - raw.shape[1]), np.uint8)], 1)
    b = mo.encode_vertex_buffer(np.ascontiguousarray(raw), len(raw), stride)
    return put(out, bytes(b))


def indices(out, tris, n):
    t = np.ascontiguousarray(tris.astype(np.uint32)).ravel()
    return [*put(out, bytes(mo.encode_index_buffer(t, len(t), n))), int(len(t))]


def take(P, o, lods):
    for k in ("p", "uv", "W", "slot", "flags", "pose", "n", "place", "src", "region", "leg", "strand", "mime"):
        v = getattr(P, k, None)
        if v is not None:
            setattr(P, k, v[o])
    P.moves = {k: v[o] for k, v in P.moves.items()}
    for k in ("covered", "paint"):
        v = getattr(P, k, None)
        if v is not None:
            setattr(P, k, v[o])
    if getattr(P, "faces12", None):
        P.faces12 = [v[o] for v in P.faces12]
    if P.bind is not None:
        P.bind = (P.bind[0][o], P.bind[1][o])
    P.lods = lods


def opened(P, bones):
    """Cloth in an armpit is crumpled while the arm hangs, and so is the way its points face; lifted, that was a torn black
    streak. Nobody sees it but lifted: so there it faces as the cloth does with the arms out, as a body stands at rest."""
    w = P.W[:, [i for i, b in enumerate(bones) if b.startswith(("upperarm", "lowerarm", "hand"))]].sum(1)
    n = parts.shade(P.p, P.lods[0], P.place)
    # (evened out over its neighbours, a seam's two sides together)
    same = np.unique(P.place, return_inverse=True)[1].ravel()
    t = same[P.lods[0]]
    a, b = np.concatenate([t[:, 0], t[:, 1], t[:, 2]]), np.concatenate([t[:, 1], t[:, 2], t[:, 0]])
    m = np.zeros((same.max() + 1, 3))
    m[same] = n
    for _ in range(6):
        e = m.copy()
        np.add.at(e, a, m[b])
        np.add.at(e, b, m[a])
        m = e / np.maximum(1e-9, np.linalg.norm(e, axis=1, keepdims=True))
    n = m[same]
    ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    k = np.clip(6 * w * (1 - w), 0, 1) * ramp(0.05, -0.35, n[:, 1])
    n = P.n * (1 - k[:, None]) + n * k[:, None]
    n /= np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))
    # (and never away from a triangle it's a corner of)
    t = P.lods[0]
    f = np.cross(P.p[t[:, 1]] - P.p[t[:, 0]], P.p[t[:, 2]] - P.p[t[:, 0]])
    f /= np.maximum(1e-12, np.linalg.norm(f, axis=1, keepdims=True))
    for _ in range(12):
        e = n.copy()
        for c in range(3):
            i = t[:, c]
            bad = ((n[i] * f).sum(1) < 0) & (k[i] > 0)
            np.add.at(e, i[bad], 0.4 * f[bad])
        n = e / np.maximum(1e-9, np.linalg.norm(e, axis=1, keepdims=True))
    P.n = n


def moves8(d, least=1e-4):
    """small moves as bytes, with the metres one step stands for (never finer than can be seen)"""
    s = max(least, float(np.abs(d).max()) / 127)
    return np.round(d / s).astype(np.int8), s


WOVEN = ()
# the far level, thinner still, where a dress is made of many pieces (triangles)
FAR = {"dupatta_f": 130, "saree_f": 100, "sareeSkirt_f": 170,
       "vest_m": 150, "agal": 80, "sandals_m": 170, "ghutra": 222, "glasses_m": 40, "glasses_f": 40, "shades_m": 44, "shades_f": 44, "kameez_f": 340, "kameez_m": 340, "suit_m": 640, "cap_m": 130, "tshirt_f": 220,
       "crossbag_m": 40, "crossbag_f": 40}
# (bags too much in pieces to thin: their body alone, as so many points with a skin drawn tight over them)
BAGS = {}  # (the wardrobe makes each bag's far level itself now: a box of twelve triangles)
# and what's under a pixel wide there isn't drawn at all (one triangle with no size, so that every piece has every level)
SPECKS = ()  # (the wardrobe leaves these out far off itself: carry.finish)


# and the near level, where one piece needn't be as fine as it was made
NEAR = {"helmet_m": 1500, "agal": 480, "ghutra": 2200, "glasses_m": 480, "glasses_f": 480, "shades_m": 480, "shades_f": 480, "abaya": 4600, "flats_f": 900, "shoes_m": 1000, "sandals_m": 1000, "sneakers_m": 1200, "sneakers_f": 1200, "trousers_f": 2200, "blouse_f": 2700,
        "kameez_f": 3400, "dupatta_f": 1500, "saree_f": 1350, "sareeSkirt_f": 1650, "tshirt_f": 2000}
MIDDLE = {"watch_m": 60, "watch_f": 60, "ring_m": 24, "ring_f": 24, "phone_m": 48, "phone_f": 48, "handbag_m": 190, "handbag_f": 190, "lanyard_m": 120, "lanyard_f": 120, "blouse_f": 840, "abaya": 1580, "hijab_a": 1280, "hardhat_m": 400, "cap_m": 400, "helmet_m": 520, "backpack_m": 320, "backpack_f": 320, "crossbag_m": 260, "crossbag_f": 260, "toolbelt_m": 240, "vest_m": 620, "sandals_m": 210, "ghutra": 890, "agal": 200, "shades_m": 180, "shades_f": 180, "glasses_m": 180, "glasses_f": 180, "kameez_f": 1130, "dupatta_f": 500, "hair_long": 660, "saree_f": 480, "sareeSkirt_f": 560, "tshirt_f": 740}
# slots the shader has besides those in parts.py (material.ts SLOT)
DETAIL, LENS, CARRY = 11, 12, 13
# (the pieces that are cut like one already here: thinned as that is)
ALIKE = {"ghutra_back": "ghutra", "ghutra_over": "ghutra", "ghutra_peak": "ghutra", "agal_back": "agal", "agal_askew": "agal",
         "ghutra_side": "ghutra", "ghutra_up": "ghutra", "ghutra_cross": "ghutra", "ghutra_wrap": "ghutra"}
ALIKE.update({"shirt_m_short": "shirt_m", "tshirt_m_fit": "tshirt_m", "abaya_wide": "abaya"})
ALIKE.update({f"{k}_{s}{i}": k + "_m" for k in ("glasses", "shades") for s in "mf" for i in (2, 3, 4, 5)})
# (the everyday cuts, cuts.py: a street of them costs a phone less than the shirts and jeans they're worn in place of)
CUTS = ("trousers_m", "jeans_m_loose", "shirt_m_tucked", "polo_m_tucked", "sweatshirt_m", "jacket_m", "shirt_m_open", "blouse_f_long", "cardigan_f", "dress_f_shirt")
NEAR.update({**{n: 2000 for n in CUTS}, "jacket_m": 2300, "shirt_m_open": 2300, "polo_m_tucked": 1800, "skirt_f": 2200, "dress_f_shirt": 2600})
MIDDLE.update({**{n: 540 for n in CUTS}, "jacket_m": 560, "polo_m_tucked": 500, "shirt_m_open": 540, "dress_f_shirt": 540, "trousers_m": 480, "jeans_m_loose": 500, "skirt_f": 420})
FAR.update({**{n: 170 for n in CUTS}, "jacket_m": 200, "shirt_m_open": 190, "skirt_f": 130})
# (Kuwaiti women's dress past the closed abaya: none dearer than the abaya or the scarf it stands in for)
NEAR.update({"abaya_open": 3000, "sandals_f": 1000})
MIDDLE.update({"abaya_open": 540, "sandals_f": 400})
FAR.update({"abaya_open": 190, "sandals_f": 130, "oxford_m": 90, "flats_f_strap": 90})
SECOND = {*CUTS, "track_m", "joggers_m", "skirt_f", "abaya_open", "abaya_ras", "hijab_c", "shayla", "bisht", "oxford_m", "loafers_m", "monk_m", "sneakers_m_slip", "loafers_f",
          "coverall_m_tape", "station_m", "rider_m", "guard_m", "chef_m", "scrubs_m", "scrubs_f", "kurta_m"} - {"polo_m_tucked"}
for table in (FAR, NEAR, MIDDLE):
    table.update({n: table[o] for n, o in ALIKE.items() if o in table})


# far off, sleeves thinned by themselves (triangles for the pair): in a garment of many loose pieces they'd be the first to go
SLEEVES = {"suit_m": 130}
# (and trouser legs, below a height, at the middle level and far off: a waistband's lips and loops took nearly all there was)
LEGS = {"trousers_m": (0.95, 350, 120)}


def apart(P, k, target, sleeves, below=None, above=9):
    """a level made from the one before it, its sleeves (or what's below a height) and the rest each brought down to their own share"""
    src = P.lods[k - 1]
    src = src[P.pose[src][:, :, 1].min(1) < above]
    arm = (np.abs(P.pose[src][:, :, 0]) > 0.25).all(1) if below is None else (P.pose[src][:, :, 1] < below).all(1)
    seam = np.zeros(len(P.p), bool)
    seam[np.intersect1d(P.place[src[arm]], P.place[src[~arm]])] = True
    lock = seam[P.place]
    n = P.shade(P.tris)
    done = [parts.simplify(P.pose, src[arm], n, sleeves, 0.6, lock, (0.2, 0.2, 0.2))]
    rest = parts.simplify(P.pose, src[~arm], n, target - sleeves, 1.0, lock, (0.2, 0.2, 0.2))
    if len(rest) > (target - sleeves) * 1.2:
        rest = parts.simplify(P.pose, rest, n, target - sleeves, 0.5, lock, (0.2, 0.2, 0.2), prune=True)
    P.lods = [np.concatenate(done + [rest]) if i == k else l for i, l in enumerate(P.lods)]


def thinner(P, k, target):
    idx = parts.simplify(P.pose, P.lods[k], P.shade(P.tris), target, 1.0, None, (0.2, 0.2, 0.2))
    if k and len(idx) > target * 1.2:
        less = parts.simplify(P.pose, idx, P.shade(P.tris), target, 0.5, None, (0.2, 0.2, 0.2), prune=True)
        # (it drops what's loose: small things, but once a pair of trousers' two legs, and far off they were gone. Then rather a few too many)
        area = lambda t: np.linalg.norm(np.cross(P.pose[t[:, 1]] - P.pose[t[:, 0]], P.pose[t[:, 2]] - P.pose[t[:, 0]]), axis=1).sum()
        if area(less) > 0.9 * area(idx):
            idx = less
        else:
            print("     kept whole at level", k, P.name, len(idx), "for", target, flush=True)
    P.lods = [idx if i == k else l for i, l in enumerate(P.lods)]


# (where on a face things are: faces.landmarks)
FACE = {}


def lips_together(P, k, mouth, front):
    """further off nobody's teeth are drawn, and the lips' edges, thinned one by one, gaped at the corners: what's open between them is sewn up"""
    t = P.lods[k]
    q = P.place[t]
    e = np.sort(np.concatenate([q[:, :2], q[:, 1:], q[:, ::2]]), 1)
    e, n = np.unique(e, axis=0, return_counts=True)
    _, first = np.unique(P.place, return_index=True)
    at = np.unique(e[n == 1])
    used = np.unique(t)
    of = {}
    for i in used:
        of.setdefault(int(P.place[i]), int(i))
    v = np.array([of[int(a)] for a in at if int(a) in of])
    v = v[(np.abs(P.pose[v, 1] - mouth) < 0.016) & (np.abs(P.pose[v, 0]) < 0.036) & (P.pose[v, 2] > front - 0.05)]
    if len(v) < 3:
        return 0
    # (as seen from the front: the net between them, but for what bridges a lip itself)
    out = []
    for a, b, c in Delaunay(P.pose[v][:, :2] * [1, 4]).simplices:
        f = np.array([v[a], v[b], v[c]])
        x = P.pose[f]
        m = np.cross(x[1] - x[0], x[2] - x[0])
        out.append(f if m[2] > 0 else f[::-1])
    P.lods = [np.concatenate([l, np.array(out, l.dtype)]) if i == k else l for i, l in enumerate(P.lods)]
    return len(out)


def bagged(P, points):
    """the largest part of a piece, as the hull of a few of its points spread as far apart as they'll go"""
    t = P.place[P.lods[1]]
    n = int(P.place.max()) + 1
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]]])
    lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False)[1][P.place]
    used = np.unique(P.lods[1])
    parts_ = [used[lab[used] == k] for k in np.unique(lab[used])]
    ids = max(parts_, key=lambda i: np.prod(np.ptp(P.pose[i], axis=0) + 0.01))
    v = P.pose[ids]
    pick = [int(np.argmax(((v - v.mean(0)) ** 2).sum(1)))]
    for _ in range(points - 1):
        pick.append(int(np.argmin(-np.min(((v[:, None] - v[pick][None]) ** 2).sum(-1), axis=1))))
    hull = ConvexHull(v[pick])
    out = []
    for f, eq in zip(hull.simplices, hull.equations):
        a, b, c = v[pick][f]
        out.append(f if np.cross(b - a, c - a) @ eq[:3] > 0 else f[::-1])
    P.lods = [*P.lods[:2], ids[np.array(pick)[np.array(out)]]]


def own_picture(m):
    """a garment's own picture, where it has one (tailor.py), rather than a place on everybody's"""
    return (m.extra or {}).get("own") if isinstance(m.extra, dict) else None


def same(m):
    """the garment a piece is cut like, point for point, where only its picture is its own (cuts.like)"""
    return m.extra.get("same") if isinstance(m.extra, dict) else None


def on_skin(name):
    return name.startswith(("skin_", "eyes_"))


# what the player comes in (src/engine/character/people/player.ts), and what else the wardrobe has: tests/people.test.ts
# holds these to it
OWN = ("skin_m", "eyes_m", "agal", "dishdasha", "ghutra", "pen_m", "sandals_m", "watch_m")
OWN_MORE = ("chinos_m", "gahfiya", "ghutra_back", "ghutra_over", "ghutra_peak", "glasses_m4",
            "jeans_m", "polo_m", "shades_m", "shirt_m", "shirt_m_short", "shoes_m", "shorts_m", "sneakers_m",
            "suit_m", "sweater_m", "tshirt_m",
            "belt_m", "jeans_m_loose", "oxford_m", "shirt_m_tucked", "trousers_m", "loafers_m", "monk_m")


# what a phone fetches once the game runs (people-lite-more.bin), and what's worn of what it has till then ("": nothing)
LATER = {"ghutra_over": "ghutra", "ghutra_peak": "ghutra_back", "ghutra_side": "ghutra_back", "ghutra_up": "ghutra_back", "ghutra_cross": "ghutra_back", "ghutra_wrap": "ghutra",
         "gahfiya_turban": "gahfiya", "gahfiya_kumma": "gahfiya", "agal_tail": "", "neck_ae": "", "neck_om": "", "collar_sa": "", "agal_back": "agal", "agal_askew": "agal",
         "abaya_wide": "abaya", "oxford_m": "shoes_m", "loafers_m": "shoes_m", "monk_m": "shoes_m", "sneakers_m_slip": "sneakers_m", "loafers_f": "flats_f", "flats_f_strap": "flats_f"}


def mesh_file(made, names, atlas, skin, bones, levels, shades, say, half=False, more=()):
    """a file's pieces, as (what's said of them, their bytes); `more`: those that go in a second file, tied to the first's skin"""
    out = bytearray()
    SAID.clear()
    head = []
    files = [(head, out)]
    skins = {}
    near = {s: None for s in "mf"}
    kept = os.path.join(shades, "shade.pkl")
    store = pickle.load(open(kept, "rb")) if os.path.exists(kept) else {}
    solid = {s: parts.tree(made[f"skin_{s}"].part.pose, made[f"skin_{s}"].part.lods[1]) for s in "mf"}
    recs = {}
    for name in (*names, *more):
        if more and name == more[0]:
            head, out = [], bytearray()
            files.append((head, out))
            SAID.clear()
        of = same(made[name])
        if of:
            # (cut like another: its points, looked up in a picture of its own; under a kilobyte)
            r0, r1 = atlas.rect(made[of].tile), atlas.rect(made[name].tile)
            k = r1[2:] / r0[2:]
            o = made[of].part
            rec = dict(name=name, sex=o.sex, tile=made[name].tile, n=0, like=of, at=[round(float(x), 7) for x in (*k, *(r1[:2] - r0[:2] * k))])
            rec["weave"] = int(np.clip(round(recs[of]["weave"] / np.sqrt(k[0] * k[1])), 1, 255))
            if of in outfits.MADE_FROM:
                rec["by"], rec["licence"] = outfits.MADE_FROM[of], outfits.LICENCE[of]
            head.append(rec)
            say("   ", name, "cut like", of)
            continue
        P = copy.copy(made[name].part)
        if name.startswith("skin_"):
            near[P.sex] = copy.copy(P)
            near[P.sex].lods = P.lods[levels[0]:]
        elif getattr(P, "bound", False):
            P = parts.bind_to(P, near[P.sex])
        elif getattr(P, "fitted", False):
            if name in FALLS:
                # (what hangs from the hips goes out and in with the hips, not with the crease under a paunch: tied to the skin as
                # far down as they go)
                Q = copy.copy(P)
                y = P.pose[:, 1]
                Q.pose = np.where((y < 1.04)[:, None] & (P.W[:, [i for i, b in enumerate(bones) if "arm" in b or "hand" in b]].sum(1) < 0.3)[:, None], np.stack([P.pose[:, 0], 1.04 - (1.04 - y) * FALLS[name], P.pose[:, 2]], 1), P.pose)
                P.bind = parts.bind_to(Q, near[P.sex], bones).bind
            else:
                P = parts.bind_to(P, near[P.sex], bones)
        if name in BAGS:
            bagged(P, BAGS[name])
        if not on_skin(name) and not name.startswith(("ghutra", "hair", "beard", "crossbag_", "backpack_", "handbag_", "shoulderbag_")):
            opened(P, bones)
        if name in FAR:
            if name in SLEEVES:
                apart(P, 2, FAR[name], SLEEVES[name])
            elif name in LEGS:
                apart(P, 2, FAR[name], LEGS[name][2], LEGS[name][0], 1.0)   # (far off without the band: a shirt or a belt is there)
            else:
                thinner(P, 2, FAR[name])
        if name.startswith(SPECKS):
            P.lods = [*P.lods[:2], np.repeat(P.lods[1][:1, :1], 3, 1)]
        if name in NEAR:
            thinner(P, 0, NEAR[name])
        if name.startswith("skin_"):
            L = FACE[P.sex]
            say("    lips together:", [lips_together(P, k, L["mouth"], L["front"]) for k in (1, 2)], "triangles")
        if name in LEGS:
            apart(P, 1, MIDDLE[name], LEGS[name][1], LEGS[name][0])
        elif name in MIDDLE:
            thinner(P, 1, MIDDLE[name])
        P.lods = P.lods[levels[0]: levels[1]]
        # (what has a colour of its own: a beard, lenses, a bag, a watch)
        slot = CARRY if name.startswith(("crossbag_", "backpack_", "handbag_", "shoulderbag_", "toolbelt_")) else DETAIL if name.startswith(("watch_", "ring_")) else None
        if slot is not None:
            P.slot = np.full(len(P.p), slot)
        elif name.startswith(("glasses_", "shades_")):
            P.slot = np.where(P.uv[:, 0] > 0.5, LENS, P.slot)
        used = np.unique(np.concatenate([l.ravel() for l in P.lods]))
        remap = np.full(len(P.p), -1)
        remap[used] = np.arange(len(used))
        P.lods = [remap[l] for l in P.lods]
        lods = P.lods
        take(P, used, lods)
        # (a robe's back before the front that hides it: tailor.py)
        o, lods = squeeze.ordered(P.lods, len(P.p), (lambda t: P.pose[t][:, :, 2].mean(1) < 0.026) if own_picture(made[name]) else None)
        take(P, o, lods)
        if name.startswith("skin_"):
            back = np.full(len(remap), -1)
            m2 = np.empty(len(o), int)
            m2[o] = np.arange(len(o))
            back[used] = m2
            skins[P.sex] = back, P.lods[0]
        n = len(P.p)
        own = own_picture(made[name])
        rect = np.array([0, 0, 1, 1]) if own or name.startswith("skin_") else (skin if on_skin(name) else atlas).rect(made[name].tile)
        uv = P.uv * rect[2:] + rect[:2]
        if name.startswith("skin_"):
            for r, t in enumerate((f"face_{P.sex}0", *(f"{n}_{P.sex}" for n in wardrobe.REGIONS[1:]))):
                at = skin.rect(t)
                uv[P.region == r] = P.uv[P.region == r] * at[2:] + at[:2]
        lo, step, q = squeeze.places(P.p, on_skin(name) or np.ptp(P.p, axis=0).max() < 0.4)
        ix, wt = squeeze.bones(*parts.top4(P.W))
        # (its places in a picture are counted in quarters of a texel: of the half-size pictures' in a phone's files)
        grid = [int(x) * squeeze.QUARTER // (2 if half else 1) for x in (own["size"] if own else SKIN if on_skin(name) else ATLAS)]
        rec = dict(name=name, sex=P.sex, n=n, lo=[round(float(x), 6) for x in lo], step=step, grid=grid)
        if name in outfits.MADE_FROM:
            rec["by"], rec["licence"] = outfits.MADE_FROM[name], outfits.LICENCE[name]
        if own or on_skin(name):
            rec["own"] = 1 if own else 2
        else:
            rec["tile"] = made[name].tile
        rec["pos"] = stream(out, q, 8)
        rec["nrm"] = stream(out, squeeze.normals(P.n, P.slot), 4)
        rec["uv"] = stream(out, np.minimum(65535, np.round(np.clip(uv, 0, 1) * grid)).astype(np.uint16), 4)
        rec["bone"] = stream(out, ix, 4)
        rec["wgt"] = stream(out, wt, 4)
        if name in WOVEN or P.slot.max() >= parts.TOP:
            # how much cloth a texel is: the piece's area over its picture's
            A, B, C = (P.pose[P.lods[0][:, i]] for i in range(3))
            u0, u1, u2 = (uv[P.lods[0][:, i]] * (own["size"] if own else ATLAS) for i in range(3))
            cloth_ = np.linalg.norm(np.cross(B - A, C - A), axis=1).sum()
            d1, d2 = u1 - u0, u2 - u0
            texels = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]).sum()
            rec["weave"] = int(np.clip(round(np.sqrt(cloth_ / max(texels, 1e-9)) / 2e-5), 1, 255))
        if P.flags.any():
            rec["flag"] = stream(out, np.repeat(P.flags[:, None].astype(np.uint8), 4, 1), 4)
        own_tree = solid[P.sex] if name.startswith("skin_") else parts.tree(P.pose, P.lods[0])
        # (in 63rds)
        rec["shade"] = stream(out, np.round(lit_by_itself(name, parts.shading(P, own_tree, solid[P.sex], store, name.startswith("ghutra"))) / 255 * 63).astype(np.uint8), 4)
        if name.startswith("ghutra"):
            # (what a lifted arm does to it, and which of all such points its first is: scarf.ts. In steps no finer than show: a phone's crowd sees it from further off)
            fine = (0.0025, 0.045) if levels[0] == 0 else (0.004, 0.08)
            rec["lift"] = [sum(r["n"] for r in recs.values() if "lift" in r), *([round(s, 9), *stream(out, b, 4)] for b, s in (moves8(P.moves[l + n], f) for l in headcloth.LIFTS for n, f in zip(("", "_n"), fine)))]
        elif P.moves:
            rec["moves"] = {}
            for k in figure.SHAPES:
                # (a shape that leaves it where it is: nothing)
                if np.abs(P.moves[k]).max() < 2e-4:
                    continue
                b, s = moves8(P.moves[k], 1e-4 if levels[0] == 0 else 2e-4)
                rec["moves"][k] = [round(s, 9), *stream(out, b, 4)]
        if getattr(P, "faces12", None):
            rec["faces"] = []
            # only the points that move
            for d in P.faces12:
                b, s = moves8(d, 1e-4 if levels[0] == 0 else 2e-4)
                rec["faces"].append([round(s, 9), *stream(out, b, 4)])
        if getattr(P, "paint", None) is not None:
            rec["paint"] = stream(out, np.round(np.clip(P.paint, 0, 1) * 255).astype(np.uint8), 4)
        if getattr(P, "mime", None) is not None and levels[0] == 0:
            rec["mime"] = stream(out, np.round(P.mime * 127).astype(np.int8), 4)
        if P.bind is not None:
            back, tris = skins[P.sex]
            ids = back[P.bind[0]]
            assert (ids >= 0).all(), name
            rec["bind"] = stream(out, squeeze.ties(ids, P.bind[1], tris), 4)
        if getattr(P, "covered", None) is not None:
            # (31 garments to a word: a piece nothing of a word hides goes without it)
            for k, key in ((0, "cover"), (31, "cover2")):
                b = ((P.covered >> np.uint64(k)) & np.uint64(0x7FFFFFFF)).astype(np.uint32)
                if b.any() or (k == 0 and name.startswith("skin_")):
                    rec[key] = stream(out, b[:, None], 4)
        rec["lods"] = [indices(out, l, n) for l in P.lods]
        head.append(rec)
        recs[name] = rec
        say("   ", name, n, "points,", [int(l[2] / 3) for l in rec["lods"]], "triangles")
    pickle.dump(store, open(kept, "wb"))
    return files


def rim(P):
    """points close together along a piece's open edges"""
    e = np.sort(P.place[P.lods[0]][:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), axis=1)
    e, n = np.unique(e, axis=0, return_counts=True)
    at = np.zeros((P.place.max() + 1, 3))
    at[P.place] = P.pose
    e = at[e[n == 1]]
    return np.concatenate([e[:, 0] + (e[:, 1] - e[:, 0]) * k for k in np.linspace(0, 1, 7)])


# tops worn inside the waistband
TUCKED = ("blouse_f", "shirt_m_tucked", "polo_m_tucked")


# what hangs free from the hips though it goes with the skin: how much of its length below them is
FALLS = {"abaya_open": 0.15, "blouse_f_long": 0.25, "skirt_f": 0.15, "cardigan_f": 0.2}

SCARVES = ("hijab_a", "hijab_b", "hijab_c", "shayla")

# what closes in all that's under it but between its two edges: how far past those what's under it is still there, m
CLOSES = {"abaya_open": 0.03, "abaya_ras": 0.04, "bisht": 0.015, "cardigan_f": 0.04}

# what's worn open down the front, with what's under it seen
OPEN = ("cardigan_f", "shirt_m_open", "abaya_open", "abaya_ras", "bisht")


# what each garment hides, as bits: those that hide something
def covers(w, made, say):
    """for every point of the skin (and of clothes worn under others) which garments it can't be seen through"""
    outer = [n for n, m in made.items() if not n.startswith(("skin_", "eyes_", "lashes_", "glasses", "shades", "agal", "neck_", "collar_sa", "watch_", "ring_", "lanyard_", "crossbag_", "backpack_", "phone_", "pen_", "toolbelt_", "handbag_", "shoulderbag_", "belt_", "tie_", "hood_", "collar_", "gahfiya_rim")) and not same(m)]
    bits = {}
    for s in "mf":
        for i, n in enumerate(sorted(n for n in outer if made[n].part.sex == s)):
            assert i < 62, "too many garments for two words of 31 bits"
            bits[n] = i
    # what lies over what: a piece hides only what is below it
    layer = lambda n: (0 if n.startswith("skin") else 1 if n in TUCKED or n.startswith(("sneakers", "shoes", "flats", "sandals", "oxford", "boots", "slides", "loafers")) else 2 if n.startswith(("jeans", "chinos", "shalwar", "trousers", "shorts", "joggers", "skirt", "lungi")) else
                       4 if n in ("vest_m", "saree_f", "sareeSkirt_f", "dupatta_f", "jacket_m", "shirt_m_open", "cardigan_f") else 7 if n == "abaya_ras" else 5 if n.startswith("abaya") or n == "bisht" else 5.5 if n == "underscarf" else 6 if n.startswith("ghutra_") or n in ("ghutra", *SCARVES, "niqab", "cap_m", "gahfiya", "hardhat_m", "helmet_m") else 3) + (1 if n == "niqab" else 0)
    under = {s: sorted((n for n, m in made.items() if m.part.sex == s and (n in outer or n.startswith("skin_")) and (layer(n) < 5 or n in SCARVES or n in ("bisht", "ghutra_back", "abaya", "abaya_wide", "abaya_open"))), key=layer) for s in "mf"}
    # (pairs nobody wears together, which needn't be worked out: everything else is)
    never = {(a, b) for a in outer for b in ("dishdasha", "dress_f", "dress_f_shirt", "kameez_m") if a != b and not a.startswith("shalwar")}
    long = ("dishdasha", "abaya", "abaya_wide", "abaya_open", "abaya_ras", "bisht", "dress_f", "dress_f_shirt", "skirt_f", "lungi_m", "saree", "kameez_m", "kameez_f")
    for s in "mf":
        trees = {n: parts.tree(made[n].part.pose, made[n].part.lods[0]) for n in bits if made[n].part.sex == s}
        for inner in under[s]:
            if inner not in made:
                continue
            P = made[inner].part
            n = P.shade(P.tris)
            # each place once
            _, one, back = np.unique(P.place, return_index=True, return_inverse=True)
            q, d = P.pose[one], n[one]
            out = np.zeros(len(one), np.uint64)
            a, b = back.ravel()[P.tris[:, [0, 1, 2]]], back.ravel()[P.tris[:, [1, 2, 0]]]
            for g, t in trees.items():
                if inner == "ghutra_back" and g == "bisht":
                    # (a bisht's collar lies over the thrown-back ghutra's front, but where that stands out past it)
                    o_ = q * [1, 0, 1] - [0, 0, 0.02]
                    o_ /= np.maximum(1e-6, np.linalg.norm(o_, axis=1, keepdims=True))
                    hit = np.array([t.ray_cast((x - k * 0.004).tolist(), k.tolist(), 0.07)[3] is not None for x, k in zip(q, o_)])
                    gone = (q[:, 2] > 0) & (hit & (q[:, 1] < 1.50) | (q[:, 1] < 1.48) & (np.abs(q[:, 0]) < 0.21))
                    # (and those next to them: the ring that's still drawn round what's hidden came out through its shoulders)
                    more = gone.copy()
                    for i in range(3):
                        np.logical_or.at(more, a[:, i], gone[b[:, i]])
                        np.logical_or.at(more, b[:, i], gone[a[:, i]])
                    out |= (more & (q[:, 2] > 0.01) & (q[:, 1] < 1.53)).astype(np.uint64) << np.uint64(bits[g])
                    continue
                if layer(g) <= layer(inner) or (inner, g) in never or inner.startswith("ghutra") or (inner.startswith("abaya") and g not in SCARVES) or (g == "abaya_ras" and inner in SCARVES):
                    continue
                # (from a little inside: tight clothes dip under the skin here and there)
                deep = (0.035 if g in long else 0.018) if inner.startswith("skin") else 0.075 if inner in TUCKED else 0.028
                reach = deep + (0.30 if g in long else 0.07)
                hit = np.array([t.ray_cast((x - k * deep).tolist(), k.tolist(), reach)[3] is not None for x, k in zip(q, d)])
                if inner == "bisht":
                    # (over the back the ghutra lies on it, and close under it here and there; in front only what's really under it goes)
                    o_ = q * [1, 0, 1] - [0, 0, 0.02]
                    o_ /= np.maximum(1e-6, np.linalg.norm(o_, axis=1, keepdims=True))
                    far = np.where(q[:, 2] > 0, -0.004, 0.05)
                    hit = np.array([t.ray_cast((x - k * f).tolist(), k.tolist(), 0.07 + f)[3] is not None for x, k, f in zip(q, o_, far)])
                hem, straight = np.zeros(len(q), bool), hit.copy()
                if not inner.startswith("skin"):
                    # (or straight out from the body's middle: a tail turned under looks the wrong way)
                    o_ = q * [1, 0, 1] - [0, 0, 0.02]
                    o_ /= np.maximum(1e-6, np.linalg.norm(o_, axis=1, keepdims=True))
                    hit |= np.array([t.ray_cast((x - k * deep).tolist(), k.tolist(), reach)[3] is not None for x, k in zip(q, o_)]) & (q[:, 1] < 1.12) & (np.abs(q[:, 0]) < 0.24)
                if g in long:
                    # shins stay: the hem swings up off them
                    hit &= ~((q[:, 1] < 0.30) & (P.leg[one] > 0.5) if inner.startswith("skin") else (q[:, 1] < 0.30))
                if g == "abaya_open" and not inner.startswith("skin"):
                    # (a cuff inside its wide sleeve ends where it ends: hidden point by point, what was left of one was jagged)
                    fore = P.W[one][:, [i for i, k in enumerate(w.figs[s].skel.names) if k.startswith(("lowerarm", "hand"))]].sum(1)
                    hem = (fore > 0.5) & (cKDTree(rim(made[g].part)).query(q)[0] < 0.09)
                if g in long and g != "dishdasha" and inner.startswith("skin"):
                    # (a wide sleeve's looked into: the forearm stays, as far up as is seen)
                    fore = P.W[one][:, [i for i, k in enumerate(w.figs[s].skel.names) if k.startswith(("lowerarm", "hand"))]].sum(1)
                    hem = (fore > 0.5) & (cKDTree(rim(made[g].part)).query(q)[0] < 0.17)
                if inner.startswith("skin") and g.startswith(("tshirt", "polo", "shirt", "sweater", "tunic", "blouse", "coverall", "sweatshirt", "track", "jacket", "cardigan")):
                    # (an armpit's cloth is pinched between arm and chest, so rays miss it: always under a sleeve)
                    names = w.figs[s].skel.names
                    arm = P.W[one][:, [i for i, k in enumerate(names) if k.startswith("upperarm")]].sum(1)
                    # (but by a short sleeve's hem, which ends right there: with the arm gone the sleeve was looked into)
                    hem = cKDTree(rim(made[g].part)).query(q)[0] < 0.035
                    pinched = (arm > 0.08) & (arm < 0.97) & (d[:, 1] < 0.35) & (q[:, 1] > 1.15) & (np.abs(q[:, 0]) < 0.27)
                    hem &= pinched & ~hit
                    hit |= pinched & ~hem

                if g in ("abaya_ras", "bisht"):
                    # (the hands are inside it, holding it closed: an arm that swings mustn't come out through it)
                    names = w.figs[s].skel.names
                    hit |= P.W[one][:, [i for i, k in enumerate(names) if k.startswith(("upperarm", "lowerarm", "hand", "index", "middle", "ring", "pinky", "thumb"))]].sum(1) > 0.3
                if g.startswith("ghutra") and inner == "dishdasha":
                    # (beside the armpits all but what's near the ghutra's edges: an arm held out at a steering wheel
                    # pushes the robe through it there)
                    pit = hit & (cKDTree(rim(made[g].part)).query(q)[0] > 0.034) & (np.abs(np.abs(q[:, 0]) - 0.17) < 0.07) & (q[:, 2] > 0) & (np.abs(q[:, 1] - 1.31) < 0.12)
                    # (but not the armpit's own underside: from behind and below it's seen between arm and body)
                    armpit = (np.abs(q[:, 0]) > 0.10) & (np.abs(q[:, 0]) < 0.32) & (q[:, 1] < 1.42) & ((d[:, 1] < -0.2) | (d[:, 2] < 0.1))
                    pit &= ~armpit

                # (from point to point of a scarf's fine mesh only: along its coarse ones' long edges a face veil hid the
                # whole of the hood round it, further off, crown and shoulders)
                short = np.linalg.norm(q[a] - q[b], axis=2) < (0.03 if g == "niqab" and inner in SCARVES else np.inf)

                def ring(x, join):
                    y = x.copy()
                    for i in range(3):
                        k = short[:, i]
                        join.at(y, a[k, i], x[b[k, i]])
                        join.at(y, b[k, i], x[a[k, i]])
                    return y

                # a stray point missed here and there is hidden with those round it
                # (the dishdasha's points are close together: one ring only, or the gap between a ghutra's two ends is
                # taken for hidden; and then five back, for a ghutra's edge stands off the chest and is seen under)
                robe = inner == "dishdasha"
                # (and what's worn open would be closed by it)
                for join in [np.logical_or] * (0 if g in OPEN else 1 if robe or inner == "bisht" else 3) + [np.logical_and] * (6 if robe else 1 if g in OPEN or inner == "bisht" else 3):
                    hit = ring(hit, join)
                if g.startswith("ghutra") and robe:
                    hit = (hit | pit) & ~armpit
                hit &= ~hem
                if g in CLOSES and (not inner.startswith("skin") or g == "abaya_open"):
                    # (all round but between its two edges it closes in what's under it, however that's folded)
                    e = rim(made[g].part)
                    e = e[(e[:, 2] > 0.02) & (np.abs(e[:, 0]) < 0.2)]
                    ys = np.linspace(0.1, 1.45, 28)
                    edge = np.array([np.abs(e[np.abs(e[:, 1] - y) < 0.05][:, 0]).max(initial=0.05) for y in ys])
                    names = w.figs[s].skel.names
                    arm = P.W[one][:, [i for i, k in enumerate(names) if k.startswith(("upperarm", "lowerarm", "hand", "index", "middle", "ring", "pinky", "thumb"))]].sum(1)
                    # (down to its hem, but for the legs, which it swings clear of; a trouser leg is further round than what hangs)
                    low = 0.30 if inner.startswith("skin") else made[g].part.pose[:, 1].min() + 0.05 if g == "cardigan_f" else -1
                    # (a cloak's sleeves too, where it has none)
                    hit |= ((arm < 0.3) | (g in ("abaya_ras", "bisht"))) & (q[:, 1] > low) & (q[:, 1] < (1.505 if g == "bisht" else 1.40)) & ((q[:, 2] < 0) | (np.abs(q[:, 0]) > np.interp(q[:, 1], ys, edge) + CLOSES[g] + (0 if layer(inner) != 2 else 0.09 if g == "abaya_open" else 0.03)))
                if g == "abaya_open" and layer(inner) == 2:
                    # (a stride opens it wider than it hangs: the trouser legs stay whole in front)
                    hit &= ~((q[:, 2] > 0) & (q[:, 1] < 0.95) & (np.abs(q[:, 0]) < np.interp(q[:, 1], ys, edge) + CLOSES[g] + 0.09))
                if inner == "bisht" and g.startswith("ghutra"):
                    hit &= ~((q[:, 2] > -0.01) & (q[:, 1] < 1.54) & (np.abs(q[:, 0]) < 0.24))
                if inner.startswith("skin") and g in collars.OF:
                    # (a neck is looked in at from over its collar, and between the collar's ends)
                    a_, r_ = collars.about(q)
                    looked = (r_ < 0.12) & (q[:, 1] > collars.foot(a_, s) - 0.012)
                    gap = ~straight & (np.abs(a_) < 0.9) & (np.abs(q[:, 0]) < 0.075) & (q[:, 1] > 1.28) & (d[:, 2] > 0)
                    hit &= ~(looked | ring(ring(ring(gap, np.logical_or), np.logical_or), np.logical_or))
                if g in SCARVES and inner.startswith("skin"):
                    # (round the face it stands off the jaw and the cheeks, and is looked in under)
                    off = np.array([(lambda h: 0 if h is None else h - deep)(t.ray_cast((x - k * deep).tolist(), k.tolist(), reach)[3]) for x, k in zip(q, d)])
                    hit &= ~((cKDTree(rim(made[g].part)).query(q)[0] < 0.024) & (off > 0.0035) & (q[:, 2] > 0.0) & (q[:, 1] > faces.landmarks(w.figs[s])["chin"] - 0.03))
                if g == "niqab" and inner.startswith("skin"):
                    # (beside the ears, between its hood and its veil, a strip of cheek could be seen on a heavy woman)
                    hit |= (q[:, 2] < 0.055) & (np.abs(q[:, 0]) > 0.045) & (q[:, 1] > 1.47) & (q[:, 1] < 1.70)
                if g in ("sandals_m", "sandals_f", "slides_m"):
                    # (they leave the foot bare but for the sole it stands on)
                    hit &= (d[:, 1] < -0.4) & (q[:, 1] < 0.034)
                if g.startswith("ghutra") and inner.startswith("skin"):
                    # (it stands off the cheeks: what's in front of the ears, and the ears, can be looked in at)
                    # (but an ear's tip that touches the cloth, away from its edges, would come through it: that goes)
                    off = np.array([(lambda h: 1 if h is None else h - deep)(t.ray_cast((x - k * deep).tolist(), k.tolist(), reach)[3]) for x, k in zip(q, d)])
                    through = (off < 0.005) & (np.abs(q[:, 0]) > 0.065) & (cKDTree(rim(made[g].part)).query(q)[0] > 0.02)
                    say("    ", g, "hides of the ears", int((through & (q[:, 2] > 0.025) & (q[:, 1] > 1.50) & (q[:, 1] < 1.655)).sum()))
                    hit |= through & (q[:, 1] > 1.55)
                    hit &= ~((q[:, 2] > 0.025) & (q[:, 1] > 1.50) & (q[:, 1] < 1.655) & ~through)
                out |= hit.astype(np.uint64) << np.uint64(bits[g])
            P.covered = out[back.ravel()]
        say("  hidden under clothes:", s, len(trees), "garments")
    # (cut alike, they hide alike)
    bits.update({n: bits[same(m)] for n, m in made.items() if same(m)})
    return bits


def plain_between(m):
    """A garment's shade, with plain cloth between the pieces of its pattern: triangles of a thinned one, and of another cut
    that shares the picture, run over the gaps, and what a dark edge had been spread out to there was a dark patch on a sleeve."""
    _, on = bake.raster(m.part.uv, m.part.tris, m.colour.shape[1::-1], np.ones((len(m.part.uv), 1)))
    if on.all() or not on.any():
        return m.colour
    k = np.clip((ndimage.distance_transform_edt(~on) - 1) / 3, 0, 1)[..., None]
    return np.maximum(m.colour, m.colour * (1 - k) + np.median(m.colour[on], 0) * k)


def soft_under(colour, normal, least=0.8):
    """The shade a polo's collar throws on its back, without the teeth its edge had been baked with: never as deep, and
    spread as a shade is, the bumps of it with it."""
    mid = np.median(colour)
    deep = np.clip((0.9 - colour.mean(-1) / mid) / 0.12, 0, 1)
    near = np.clip(ndimage.gaussian_filter(ndimage.maximum_filter(deep, 9), 3), 0, 1)[..., None]
    calm = ndimage.gaussian_filter(np.maximum(colour, least * mid), (7, 7, 0))
    out = colour * (1 - near) + calm * near
    if normal is not None:
        normal = normal * (1 - near) + ndimage.gaussian_filter(normal, (6, 6, 0)) * near
    return out, normal


def half(a):
    return a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, -1).mean((1, 3)).squeeze()


def bumps(a):
    return np.concatenate([np.clip(a, 0, 1), np.ones(a.shape[:2] + (1,), np.float32)], -1)


def save(a, path, quality):
    """numbers 0 … 1 as a picture (what has a fourth number, that too; exact: what's under none of it is a picture as well)"""
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).convert("RGBA" if a.shape[-1] == 4 else "RGB").save(path, quality=quality, method=6, exact=True, alpha_quality=70)


def clothes(made, A, folder, photos, cache, say):
    """The clothes' pictures, painted (paint.py). A phone's: every garment in the places of `A`, at half its size. A computer's:
    places of their own in a larger picture, which comes at half its size, and a file a garment with its own part of it in
    full (`fine/`), fetched when somebody first wears it. Returns where each is in both, for the game to go from one to the other."""
    tiles = paint.tiles_of(made, own_picture, on_skin, same)
    before = {}
    for tile, name in tiles.items():
        m = made[name]
        assert np.ptp(m.colour, axis=2).max() < 0.01, f"{name}'s picture has a colour of its own"
        c, n = m.colour if (m.extra or {}).get("cards") else plain_between(m), m.normal
        before[tile] = soft_under(c, n) if tile == "polo_m" else (c, n)
    B = bake.Atlas(*FINE)
    k = B.fit(paint.sizes(made, tiles, same), paint.PLAIN)
    say(f"the clothes' fine picture: {k:.0%} of the size asked for, filled to {max(y + h for _, y, _, h in B.tiles.values()) / FINE[1]:.0%}")
    with get_context("fork").Pool(2) as pool:
        done = pool.starmap(paint.one, [(before[t], made[n].mask, made[same(made[n]) or n].part, t, B.tiles[t][2:], photos, cache) for t, n in tiles.items()], 1)
    where, files = {}, os.path.join(folder, "fine")
    os.makedirs(files, exist_ok=True)
    for f in os.listdir(files):
        os.remove(os.path.join(files, f))
    for tile, (shade, bump, mask) in zip(tiles, done):
        for X in (A, B):
            X.put(tile, np.repeat(shade[..., None], 3, -1), bump, mask)
        x, y, w, h = B.tiles[tile]
        where[tile] = [*A.tiles[tile], x, y, w, h]
        if tile in paint.PLAIN:
            continue
        # (its bumps, its shade, and where its second colour goes, if it has one: one above the other, each with the edge that goes on round it)
        s = np.s_[y - bake.ROUND: y + h + bake.ROUND, x - bake.ROUND: x + w + bake.ROUND]
        grey = lambda a: np.repeat(a[s][..., None], 3, -1)
        second = B.mask[s].max() > 0.02
        save(np.concatenate([bumps(B.normal[s]), grey(B.colour[..., 0]), *([grey(B.mask)] if second else [])]), os.path.join(files, tile + ".webp"), 88)
        where[tile].append(3 if second else 2)
    for X, end, q in ((B, "", (88, 90, 84)), (A, "-half", (60, 60, 60))):
        save(half(np.repeat(X.colour[..., :1], 3, -1)), os.path.join(folder, f"colour{end}.webp"), q[0])
        save(half(bumps(X.normal)), os.path.join(folder, f"normal{end}.webp"), q[1])
        save(half(np.repeat(X.mask[..., None], 3, -1)), os.path.join(folder, f"mask{end}.webp"), q[2])
    return {"from": list(ATLAS), "size": list(FINE), "edge": bake.ROUND, "at": where}


def write(w, made, folder, photos, say):
    os.makedirs(folder, exist_ok=True)
    tailor.finish(w.figs["m"], made["dishdasha"].part, made["ghutra"].part, made["skin_m"].part, say)
    for n, m in made.items():
        if not same(m) and not n.startswith(("skin_", "eyes_", "dishdasha", "ghutra", "hijab", "shayla", "underscarf", "niqab", "bisht", "abaya_ras", "gahfiya", "agal", "neck_", "collar_sa")):
            fig = w.figs[m.part.sex]
            cloth.armpits(fig, m.part)
            if n.startswith(("shirt_m", "coverall", "station", "guard", "polo_m_tucked")):
                cloth.layers(fig, m.part)
            if n.startswith("coverall"):
                cloth.plain_front(fig, m.part)
    bits = covers(w, made, say)
    paint.bags(made, {k: (carry.TONES[k], carry.UV[k]) for k in ("body", "dark", "metal")})
    # the pictures
    A = bake.Atlas(*ATLAS)
    # (the second wave's pictures a fifth smaller each way than they're made: what was there before keeps nearly all of its own)
    smaller = lambda n, m: tuple(max(8, int(round(v * 0.8 / 8)) * 8) if v > 64 else v for v in m.size) if n in SECOND else m.size
    A.fit({m.tile: smaller(n, m) for n, m in made.items() if not own_picture(m) and not on_skin(n)})
    say(f"the clothes' picture is filled to {max(y + h for _, y, _, h in A.tiles.values()) / ATLAS[1]:.0%}")
    fine = clothes(made, A, folder, photos, w.cache, say)
    # the skin's
    S = bake.Atlas(*SKIN)
    # (each with how red the blood makes it, kept in the picture's alpha)
    tiles = {"eyes": (made["eyes_m"].colour, None, None)}
    for s in "mf":
        x = made[f"skin_{s}"].extra
        tiles.update({f"face_{s}{i}": (c, n, x["blood"]) for i, (c, n) in enumerate(zip(x["faces"], x["face_normals"]))})
        tiles[f"masks_{s}"], tiles[f"second_{s}"] = ((bake.srgb(x[k]), None, None) for k in ("masks", "second"))
        tiles.update(x["rest"])
    about = {s: w.mime_about(s) for s in "mf"}
    tiles = paint_skin.skin(tiles, {s: made[f"skin_{s}"].part for s in "mf"}, {s: about[s]["eyes"][0] for s in "mf"}, say)
    S.fit({n: c.shape[1::-1] for n, (c, *_) in tiles.items()}, set(tiles))
    say(f"the skin's to {max(y + h for _, y, _, h in S.tiles.values()) / SKIN[1]:.0%}")
    for n, (c, b, red) in tiles.items():
        S.put(n, c, b, red)
    pics = {"skin": (np.concatenate([S.colour, S.mask[..., None]], -1), 88, 74)}
    pics["skin-normal"] = (half(bumps(S.normal)), 90, 74)
    for k, (a, much, small) in pics.items():
        save(a, os.path.join(folder, f"{k}.webp"), much)
        save(half(a), os.path.join(folder, f"{k}-half.webp"), small)
    # the robe's own picture: three planes of one number each (the bumps across and down, the shade), one above
    # the other in one grey picture, since a webp keeps every pixel of its lightness and a quarter of its colour
    robe = own_picture(made["dishdasha"])
    planes = np.clip(robe["planes"], 0, 1)
    # (worked out with the arms held out; hung down, an armpit's deepest cloth is turned out and seen, and black on a
    # white robe reads as a hole in it: the hollows' own shade stops at a grey, lines and stitches keep theirs)
    wide = ndimage.gaussian_filter(planes[2], 10)
    planes = np.stack([planes[0], planes[1], np.clip(planes[2] + np.maximum(0, 0.66 - wide) * 0.7, 0, 1)])
    planes = paint_skin.robe(made["dishdasha"].part, planes, tailor.BRIGHT, photos, say)
    small = planes.reshape(3, planes.shape[1] // 2, 2, planes.shape[2] // 2, 2).mean((2, 4))
    for f, a, q_ in (("robe", planes, 88), ("robe-half", small, 68)):
        Image.fromarray((np.concatenate(list(a)) * 255 + 0.5).astype(np.uint8)).convert("RGB").save(os.path.join(folder, f"{f}.webp"), quality=q_, method=6)
    # the meshes: the skins first (others are tied to them)
    names = sorted(made, key=lambda n: (not n.startswith("skin_"), bool(same(made[n])), n))   # (and last what's cut like another)
    skel = {}
    for s, fig in w.figs.items():
        sk = fig.skel
        skel[s] = dict(height=round(fig.height, 4), mime=about[s], p=[[round(float(x), 5) for x in r] for r in sk.p])
    common = dict(
        version=VERSION, bones=w.figs["m"].skel.names, skeletons=skel,
        tiles={n: [round(float(x), 6) for x in S.rect(n)] for n in S.tiles if n.startswith(("face_", "masks_", "second_", "eyes"))}, skin=list(SKIN),
        ways=[f[0] for f in faces.FACES], shapes=list(figure.SHAPES), neutral=bake.NEUTRAL, covers=bits,
        robe=dict(size=list(robe["size"]), bright=tailor.BRIGHT))
    def file(name, about, head, body):
        h = json.dumps(dict(about, parts=head), separators=(",", ":")).encode()
        while (len(h) + 12) % 4:
            h += b" "
        with open(os.path.join(folder, name), "wb") as o:
            o.write(b"N9PP" + struct.pack("<II", VERSION, len(h)) + h + bytes(body))

    FACE.update({s: faces.landmarks(w.figs[s]) for s in "mf"})
    file("people.bin", dict(common, fine=fine), *mesh_file(made, names, A, S, common["bones"], (0, 3), w.cache, say)[0])
    # (where the clothes are in a computer's picture is of no use to a phone)
    late = [n for n in names if n in LATER]
    lite, rest = mesh_file(made, [n for n in names if n not in LATER], A, S, common["bones"], (1, 3), w.cache, say, True, late)
    file("people-lite.bin", dict(common, later={n: LATER[n] for n in late}), *lite)
    file("people-lite-more.bin", dict(version=VERSION), *rest)
    own, more = mesh_file(made, OWN, A, S, common["bones"], (0, 3), w.cache, say, True, OWN_MORE)
    file("people-own.bin", common, *own)
    file("people-own-more.bin", dict(version=VERSION), *more)
    for n in sorted(os.listdir(folder)):
        say(f"  {n}: {os.path.getsize(os.path.join(folder, n)) / 1e6:.2f} MB")
