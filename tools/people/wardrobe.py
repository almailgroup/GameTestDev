"""What people are made of: every piece's recipe. Each makes a Part (parts.py) and its pictures."""
import glob
import os
import types
import numpy as np
from scipy import ndimage
from scipy.spatial import cKDTree

import bake
import cloth
import faces
import figure
import mh
import parts
import rig
import robes
from parts import FLAG_SKIRT, GEAR, HAIR, HEAD, LOW, OVER, Part, RAW, SHOE, SKIN, TOP, TRIM

SYSTEM = "makehuman_system_assets_cc0"
FACE_SIZE, MASK_SIZE = (480, 800), (288, 480)
REGIONS = ("face", "hand", "foot", "body")  # each with its own place in the skin's picture (faces.AREAS)
# where the photograph's two eyes are, and how much round the middle of each is taken (shares of it)
EYES, EYE, EYE_SIZE = ((0.707, 0.2975), (0.2915, 0.710)), 0.285, (240, 240)
FLAG_FACE = 2  # on the face's own tile: which face it is, its brows, scalp and beard are the person's

SOURCES = {
    # piece: (pack or model, who made it, licence, link)
    "MakeHuman base mesh, targets, skin weights (MPFB 2.0.18)": ("MakeHuman team", "CC0", "https://static.makehumancommunity.org/about/license.html"),
}


class Made:
    """a finished piece and its pictures: colour (srgb, neutral), normal (x, y as 0..1), mask"""

    def __init__(self, part, tile, size, colour=None, normal=None, mask=None, extra=None):
        self.part, self.tile, self.size = part, tile, size
        self.colour, self.normal, self.mask = colour, normal, mask
        self.extra = extra or {}


def lips_edge(hole, at):
    """the points round the opening of the mouth's inside, in order: the free edge of its faces that's furthest forward"""
    e, n = np.unique(np.sort(np.array([[q[k], q[k - 1]] for q in hole for k in range(len(q))]), 1), axis=0, return_counts=True)
    to = {}
    for a, b in e[n == 1].tolist():
        to.setdefault(a, []).append(b)
        to.setdefault(b, []).append(a)
    loops, left = [], set(to)
    while left:
        a = min(left)
        loop = [a]
        left.discard(a)
        while True:
            go = [b for b in to[loop[-1]] if b in left]
            if not go:
                break
            loop.append(go[0])
            left.discard(go[0])
        loops.append(loop)
    return np.array(max(loops, key=lambda l: at[l][:, 2].mean()))


class Wardrobe:
    def __init__(self, mpfb, packs, sketchfab, rig_json, cache, say):
        self.packs, self.sketchfab, self.cache, self.say = packs, sketchfab, cache, say
        self.figs, self.poses = figure.load(os.path.join(mpfb, "data"), rig_json)
        self.base = self.figs["m"].base
        self.memo, self.fines = {}, {}
        self.allowed()

    def allowed(self):
        """what the pictures of skin and the models may be used under (the clothes are asked as each is opened: mh.Clothes)"""
        for f in [self.system("skins", s) for of in faces.SKINS.values() for s in of] + [os.path.join(self.packs, "skins02_cc0", "skins", "mindfront_aksel_skin", "Aksel_Skin_NRM.png")]:
            mh.licence(f)
        import outfits
        for uid in outfits.MODELS:
            mh.model_licence(os.path.join(self.sketchfab, uid, "model.glb"))

    def clothes(self, name):
        f = glob.glob(os.path.join(self.packs, "*", "*", name, "*.mhclo"))
        if not f:
            raise FileNotFoundError(name)
        return mh.Clothes(f[0])

    def system(self, *p):
        return os.path.join(self.packs, SYSTEM, *p)

    # ---------------------------------------------------------------- skin

    def fine(self, sex):
        """the skin with every quad cut in four and rounded (Catmull and Clark's way, as MakeHuman's own pictures
        of it are): the figure's points, as it stands and at rest, weights and moves, all carried along alike"""
        if sex in self.fines:
            return self.fines[sex]
        fig, base = self.figs[sex], self.base
        keep, uvs, face = [], [], []
        shut = lambda q, lo, hi: (hi[0] < 0.16 and lo[1] > 0.35 and hi[1] < 0.47) or (lo[0] > 0.75 and lo[1] > 0.855)
        pad = lambda q: fig.hand[[c[0] for c in q]].max() >= 0.01
        # (that pad last: a thinned face depends on the order it's gone through in)
        for q in sorted(base.group_faces("body"), key=lambda q: bool(shut(q, *(f(base.vt[[c[1] for c in q]] * [1, -1] + [0, 1], 0) for f in (np.min, np.max))) and pad(q))):
            uv = base.vt[[c[1] for c in q]] * [1, -1] + [0, 1]
            lo, hi = uv.min(0), uv.max(0)
            # (inside the eye sockets and the mouth; not the pad of the left middle finger, which lies beside the mouth's)
            if shut(q, lo, hi) and not pad(q):
                continue
            # (the left arm's piece reaches in beside it)
            f = lo[0] > 0.634 and hi[1] < 0.862 and fig.neck[[c[0] for c in q]].mean() > 0.3
            keep.append([c[0] for c in q])
            # (which picture it's in: by what it is, as the pieces lie among each other)
            low = fig.st.v[[c[0] for c in q]][:, 1].max() < 0.16
            is_hand = fig.hand[[c[0] for c in q]].mean() > 0.2 and lo[1] > 0.799
            r = 0 if f else 1 if is_hand else 2 if (low and lo[1] > 0.828) or (hi[1] >= 0.862 and lo[0] <= 0.355) else 3 if hi[1] < 0.862 else 1
            uvs.append((faces.face_uv(uv) if f else faces.area_uv(uv, REGIONS[r])) + [2 * r, 0])
            face.append(f)
        cols = dict(easy=fig.easy, stand=fig.st.v, w=fig.w, neck=fig.neck[:, None], hand=fig.hand[:, None], arm=fig.arm[:, None], leg=fig.leg[:, None],
                    **{"move_" + k: fig.shape[k]["rest"] - fig.rest for k in fig.shape}, **{f"face_{i}": m for i, m in enumerate(faces.face_moves(fig))}, **{f"mime_{i}": m for i, m in enumerate(faces.mime_moves(fig))})
        n = [c.shape[1] for c in cols.values()]
        whole = keep, uvs
        v, keep, uvs, _ = cloth.subdivide(np.concatenate(list(cols.values()), 1), keep, uvs)
        o = types.SimpleNamespace(faces=[list(map(int, q)) for q in keep], uvs=uvs, whole=whole)
        for k, c in zip(cols, np.split(v, np.cumsum(n)[:-1], 1)):
            setattr(o, k, c[:, 0] if c.shape[1] == 1 else c)
        o.w = np.clip(o.w, 0, None)
        o.w /= np.maximum(1e-9, o.w.sum(1, keepdims=True))
        o.rest = fig.st.rest(o.easy, o.w, fig.easy_mats)
        o.moves = {k: getattr(o, "move_" + k) for k in fig.shape}
        o.ways = faces.lips_shut(fig, o.stand, o.faces, [getattr(o, f"face_{i}") for i in range(len(faces.FACES))])
        o.mime = faces.mimes(o.stand, [o.mime_0, o.mime_1, o.mime_2], self.eye_middles(sex, True), self.hinge(sex)) * np.clip(o.neck * 1.15 - 0.15, 0, 1)[:, None]
        self.fines[sex] = o
        return o

    def skin(self, sex):
        """head, neck, hands, feet and the rest of the body; what clothes cover is left out person by person"""
        fig, o = self.figs[sex], self.fine(sex)
        P = Part(f"skin_{sex}", sex, o.rest, o.faces, o.uvs, o.w, SKIN, "skin", pose=o.easy, moves=o.moves)
        P.leg = o.leg[P.src]
        P.region = np.floor(P.uv[:, 0] / 2 + 0.25).astype(int)
        P.uv[:, 0] -= 2 * P.region
        on_face = P.region == 0
        folded = self.lid_edges(P, on_face)
        P.lid_rim = np.unique(folded[1])
        P.mime = o.mime[P.src]
        P.mime[folded[0]] = P.mime[folded[1]]
        P.flags = np.where(on_face, FLAG_FACE, 0)
        # which part of the body each triangle is, thinned on its own (joined along unthinned edges)
        hand, neck, y = o.hand[P.src], o.neck[P.src], o.stand[P.src, 1]
        region = np.where(neck > 0.5, 0, np.where(hand > 0.5, 1, np.where(y < 0.13, 2, 3)))
        tr = region[P.tris].max(1)
        # the lids and what's round them keep nearly all theirs: it's there a face is looked at
        at, eye = o.stand[P.src], faces.landmarks(fig)["eye"]
        lids = (np.abs(at[:, 1] - eye) < 0.017) & (np.abs(np.abs(at[:, 0]) - 0.033) < 0.022) & (at[:, 2] > 0.08)
        tr[lids[P.tris].all(1) & (tr == 0)] = 4
        nrm = P.shade(P.tris)
        # (a nail's cut edge is the picture's: thinned, the body's own left dents of light across the plate)
        tips = o.w[P.src][:, [i for i, n in enumerate(fig.skel.names) if n.startswith(("thumb", "index", "middle", "ring", "pinky")) and "_03_" in n]].sum(1)
        ends = np.nonzero(tips > 0.5)[0]
        near = cKDTree(P.pose[ends]).query_ball_point(P.pose[ends], 0.005)
        was = nrm[ends]
        for i, js in zip(ends, near):
            k = np.exp(-(np.linalg.norm(P.pose[ends[js]] - P.pose[i], axis=1) / 0.0022) ** 2) * np.maximum(0, was[js] @ nrm[i])
            to = k @ was[js]
            to = nrm[i] + (to / np.linalg.norm(to) - nrm[i]) * min(1, (tips[i] - 0.5) / 0.35)
            nrm[i] = to / np.linalg.norm(to)
        P.set_normals(nrm, fig.easy_mats)
        # (further off, thinned from the quads as they were: the fine ones round the lids are too many knots to undo)
        key = lambda i, u: (int(i), *np.round(np.asarray(u) * 16384).astype(int))
        at_ = {key(i, u): k for k, (i, u) in enumerate(zip(P.src, P.uv + np.stack([2 * P.region, 0 * P.region], 1)))}
        whole = np.array([[at_[key(q[j], u[j])] for j in (0, k, k + 1)] for q, u in zip(*o.whole) for k in range(1, len(q) - 1)])
        P.uv = np.clip(P.uv, 0.001, 0.999)
        tr_ = region[whole].max(1)
        tr_[lids[whole].all(1) & (tr_ == 0)] = 4
        # (near, the fingers' ends and the thumb are thinned on their own: round where they're seen edge on, and held up close)
        tr[(tr == 1) & (tips[P.tris].min(1) > 0.5)] = 5
        # (and what a wide sleeve shows of the forearm is thinned with the hand: with the body's, it had five flat sides)
        names = fig.skel.names
        fore = o.w[P.src][:, [i for i, n in enumerate(names) if n.startswith("lowerarm")]].sum(1) > 0.5
        wrist = np.min([np.linalg.norm(P.pose - np.median(P.pose[(np.abs(o.w[P.src][:, names.index(f"hand_{x}")] - 0.5) < 0.2)], 0), axis=1) for x in "lr"], 0)
        tr[(tr == 3) & (fore & (wrist < 0.12))[P.tris].all(1)] = 1
        lods = [[], [], []]
        goal = {0: (3400, 1000, 175), 1: (2225, 500, 50), 2: (1100, 200, 44), 3: (1325, 450, 215), 4: (1200, 380, 16), 5: (1350, 0, 0)}
        for r in range(6):
            t = P.tris[tr == r]
            others = np.unique(P.place[P.tris[tr != r]])
            lock = np.isin(P.place, others)
            for k in range(3 if r < 5 else 1):
                if k < 2:
                    idx = whole[tr_ == r] if k else t
                    lock = np.isin(P.place, np.unique(P.place[whole[tr_ != r]])) if k else lock
                if k == 2 and r == 4:
                    idx = idx[~np.isin(idx, folded[0]).any(1)]  # (nobody sees the lids' own thickness from there)
                idx = parts.simplify(P.pose, idx, nrm, goal[r][k], (0.01, 0.04, 0.2)[k], lock if k < 2 else None, (0.6, 0.6, 0.6))
                lods[k].append(idx)
        P.lods = [np.concatenate(l) for l in lods]
        self.say("  skin", [len(l) for l in P.lods], [[len(x) for x in l] for l in lods])
        P.faces12 = [m[P.src] for m in o.ways]
        for m in (*P.faces12, *P.moves.values()):
            m[folded[0]] = m[folded[1]]
        # the pictures
        return P, on_face

    def skin_made(self, sex):
        fig, o = self.figs[sex], self.fine(sex)
        P, on_face = self.skin(sex)
        nrm = P.shade(P.tris)
        F = P.tris[on_face[P.tris].all(1)]
        half = lambda x: bake.Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)).resize(MASK_SIZE, bake.Image.LANCZOS)
        B = P.tris[~on_face[P.tris].any(1)]
        stand = o.stand[P.src]
        body = parts.tree(o.easy, o.faces)
        ao = parts.occlusion(P.pose, nrm, [body], reach=0.10)
        pos, nor, sh, on = bake.raster(P.uv, F, FACE_SIZE, stand, nrm, ao[:, None])
        nor = bake.unit(nor)
        load = lambda s: bake.load(self.system("skins", s))
        # a photographed skin as it lies in one of our pictures
        def laid(photo, uv, on):
            at = bake.fill(uv, on) * [photo.shape[1], photo.shape[0]] - 0.5
            return np.stack([ndimage.map_coordinates(photo[..., k], [at[..., 1], at[..., 0]], order=1, mode="nearest") for k in range(3)], -1)
        own = np.zeros((len(P.uv), 2))
        for r, n in enumerate(REGIONS):
            own[P.region == r] = faces.photo_uv(P.uv[P.region == r], n)
        whole = [load(s) for s in faces.SKINS[sex]]
        photo_at = bake.raster(P.uv, F, FACE_SIZE, own)[0]
        photos = [laid(p, photo_at, on) for p in whole]
        brow = {"m": ("eyebrow012", "eyebrow009"), "f": ("eyebrow005", "eyebrow010")}[sex]
        M = faces.paint_masks(fig, pos, nor, on, photos[0], [self.system("eyebrows", e, e + ".mhclo") for e in brow], stand[P.lid_rim])
        fill = lambda x: bake.fill(x, on)
        shade = np.clip(0.45 + 0.55 * sh, 0, 1)
        # each face is made neutral by its own cheeks and forehead; towards the neck, where it meets the
        # rest of the skin, it is brought to exactly neutral, so one skin colour runs on from face to hands
        rim = np.isin(P.place, np.intersect1d(np.unique(P.place[on_face]), np.unique(P.place[~on_face])))
        seam = np.ones(on.shape, bool)
        for u in (P.uv[rim & on_face] * FACE_SIZE).astype(int):
            seam[np.clip(u[1], 0, FACE_SIZE[1] - 1), np.clip(u[0], 0, FACE_SIZE[0] - 1)] = False
        far = ndimage.distance_transform_edt(seam)
        by = np.exp(-(far / 50.0) ** 2)[..., None]
        L = faces.landmarks(fig)
        cheeks = on & (pos[..., 2] > L["front"] - 0.07) & (pos[..., 1] > L["chin"]) & (pos[..., 1] < L["eye"] + 0.045)
        soft = ndimage.gaussian_filter(on.astype(float), 18)
        tiles = []
        for p in photos:
            lin = bake.linear(p.astype(float))
            c = lin / np.median(lin[cheeks], 0)
            # (the studio's own light is in the photograph: most of it out again)
            wide = lambda x: ndimage.gaussian_filter(np.where(on, x, 0), 34) / np.maximum(1e-3, ndimage.gaussian_filter(on.astype(float), 34))
            lit = wide(c @ [0.3, 0.6, 0.1])
            c = c / np.maximum(0.4, lit / np.median(lit[cheeks]))[..., None] ** 0.75
            near = np.stack([ndimage.gaussian_filter(np.where(on, c[..., k], 0), 18) / np.maximum(1e-3, soft) for k in range(3)], -1)
            c = np.clip(c / (1 - by + by * near) * bake.NEUTRAL, 0, 1) * shade
            # (the head they shaved is redder than their face, and speckled: a bald man's is his own skin all over, and so is
            # a neck under cropped hair. What's left of it is its light and dark, faintly)
            shaved = np.maximum(faces.step(L["ear"][2] + 0.004, L["ear"][2] - 0.012, pos[..., 2]) * (np.abs(pos[..., 0]) < L["ear"][0] - 0.006), faces.step(L["eye"] + 0.050, L["eye"] + 0.066, pos[..., 1]))
            shaved = ndimage.gaussian_filter(np.where(on, shaved, 0), 9)[..., None] / np.maximum(1e-3, ndimage.gaussian_filter(on.astype(float), 9))[..., None]
            grain = (c / np.maximum(1e-3, bake.NEUTRAL)) @ [0.3, 0.6, 0.1]
            grain = np.clip(grain / np.maximum(1e-3, ndimage.gaussian_filter(np.where(on, grain, 1), 12)), 0.7, 1.3)
            c = c * (1 - shaved) + bake.NEUTRAL * shade * (1 + 0.25 * (grain[..., None] - 1)) * shaved
            if sex == "m":
                # (their lips a little less red than these young men's)
                c = c * (1 - 0.6 * ndimage.gaussian_filter(M["lips"], 1.5)[..., None] * (1 - np.array([0.86, 1.02, 0.98])))
            tiles.append(fill(bake.srgb(c)))
        small = lambda *c: np.asarray(half(fill(np.stack(c, -1))), np.float32) / 255
        masks = small(M["brows"][0], M["scalp"], M["beard"])
        second = small(M["brows"][1], M["lips"], M["tache"])
        def bumps(photo, pos, on, deep):
            """creases, from the photo's own light and dark (the pores are the shader's: they're finer than this)"""
            g = bake.linear(photo.astype(float)) @ [0.3, 0.6, 0.1]
            g = np.where(on, g, np.median(g[on]))
            g = ndimage.gaussian_filter(g, 0.8)
            h = np.clip(g / ndimage.gaussian_filter(g, 9) - 1, -0.22, 0.22) * deep
            m = [np.clip(ndimage.gaussian_filter(np.linalg.norm(np.gradient(pos, axis=a), axis=-1), 3), 3e-4, 4e-3) for a in (1, 0)]
            return fill_(bake.encode_normal(np.stack([-np.gradient(h, axis=1) / m[0], -np.gradient(h, axis=0) / m[1]], -1)), on)
        fill_ = bake.fill
        normals = [bumps(p, pos, on, 0.0034) for p in photos]
        # how red the blood under the skin makes it: lips most, then ears, nose and cheeks, round the eyes, the chin
        x_, y_, z_ = np.abs(pos[..., 0]), pos[..., 1], pos[..., 2]
        blob = lambda p, r: np.exp(-(((x_ - p[0]) / r[0]) ** 2 + ((y_ - p[1]) / r[1]) ** 2)) * (z_ > L["front"] - 0.075)
        ear = faces.step(L["ear"][0] - 0.010, L["ear"][0] - 0.002, x_) * (np.abs(y_ - L["ear"][1]) < 0.04) * (np.abs(z_ - L["ear"][2]) < 0.035)
        blood = np.max([M["lips"], 0.55 * blob((0.040, L["nose"] + 0.006), (0.021, 0.017)), 0.62 * blob((0.0, L["nose"] + 0.006), (0.017, 0.011)), 0.58 * ear,
                        0.30 * blob((0.031, L["eye"] - 0.008), (0.017, 0.008)), 0.25 * blob((0.0, L["chin"] + 0.012), (0.017, 0.012)), np.full(on.shape, 0.04)], 0)
        blood = fill(ndimage.gaussian_filter(np.where(on, blood, 0.04), 2.0) * (1 - by[..., 0]) + 0.04 * by[..., 0])
        # the rest of the skin: hands and feet from the photo; what's always under clothes left plain
        rest, sculpt = {}, os.path.join(self.packs, "skins02_cc0", "skins", "mindfront_aksel_skin")
        for r, n in enumerate(REGIONS[1:], 1):
            size = faces.SMALLER.get((n, sex), faces.AREAS[n][1])
            here = (P.region == r) & ((stand[:, 0] < 0) | (n == "body"))
            T = P.tris[here[P.tris].all(1)]
            at, uv2, ys, sh2, arm, on2 = bake.raster(P.uv, T, size, stand, own, stand[:, 1:2], ao[:, None], o.arm[P.src][:, None])
            # (hands and feet: the creases, tendons and nails a sculptor cut, Mindfront's, over the photograph)
            cut = n in ("hand", "foot")
            hand = n == "hand"
            ph = laid(whole[0] if not hand or sex == "m" else load(faces.SKINS["m"][0]), uv2, on2)
            lin = bake.linear(ph.astype(float))
            wide = 9 if n == "body" else 40
            around = lambda x: ndimage.gaussian_filter(np.where(on2, x, 0), wide) / np.maximum(1e-3, ndimage.gaussian_filter(on2.astype(float), wide))
            near = np.stack([around(lin[..., k]) for k in range(3)], -1)
            # (neutral by its own middle, or by what's round each place, and exactly so where it meets the rest)
            rim = np.isin(P.place, np.intersect1d(P.place[P.region == r], P.place[P.region != r])) & here
            seam = np.ones(on2.shape, bool)
            q = np.clip((P.uv[rim] * size).astype(int), 0, np.array(size) - 1)
            seam[q[:, 1], q[:, 0]] = False
            gap = ndimage.distance_transform_edt(seam)[..., None]
            c = lin / near
            if n != "body":
                by = np.exp(-(gap / 45.0) ** 2)
                c = lin / np.median(lin[on2], 0)
                c = c / (1 - by + by * np.stack([around(c[..., k]) for k in range(3)], -1))
            if hand:
                # (one even skin: what's left of the photograph's own blotches and studio light mostly out again, the
                # palm still a little the lighter, and nothing bluer than the rest)
                mid = np.stack([ndimage.gaussian_filter(np.where(on2, c[..., k], 0), 7) / np.maximum(1e-3, ndimage.gaussian_filter(on2.astype(float), 7)) for k in range(3)], -1)
                grey = (mid @ [0.3, 0.6, 0.1])[..., None]
                c = c / mid * (0.25 * (mid / grey - 1) + 1) * (1 + 0.42 * (np.clip(grey, 0.5, 1.5) - 1))
            meets = np.exp(-(gap / (9.0 if n == "body" else 22.0)) ** 2)
            c = c * (1 - meets) + meets
            c = np.clip(c, 0.3, 1.6) * bake.NEUTRAL
            plain = np.clip((ys[..., 0] - 0.45) / 0.1, 0, 1) * np.clip(1 - arm[..., 0] * 2, 0, 1) if n == "body" else 0 * ys[..., 0]
            plain = ndimage.gaussian_filter(np.where(on2, plain, 0), 3)[..., None]
            c = c * (1 - plain) + bake.NEUTRAL * plain
            red = np.full(on2.shape, 0.04)
            if cut:
                deep = np.clip(laid(bake.load(os.path.join(sculpt, "Aksel_Skin_SPEC.png")), uv2, on2)[..., 0], 0, 1)
                level = lambda x, s: ndimage.gaussian_filter(np.where(on2, x, 0), s) / np.maximum(1e-3, ndimage.gaussian_filter(on2.astype(float), s))
                crease = np.clip(1 - deep / np.maximum(0.02, level(deep, 7)), 0, 0.6) * (1 - meets[..., 0])
                c = c * (1 - ((0.6 if sex == "m" else 0.42) if hand else 1.1 if sex == "m" else 0.75) * crease[..., None] * [0.75, 1.0, 1.0])
                # (blood nearer the outside where it's bent and pressed: fingertips, knuckles, the heel of the hand)
                tips = np.zeros(on2.shape)
                for b_ in [k for k, x in enumerate(fig.skel.names) if x.endswith(("_03_r", "_02_r", "ball_r"))]:
                    far = np.linalg.norm(at - fig.st.a[fig.skel.names[b_]], axis=-1)
                    tips = np.maximum(tips, np.exp(-(far / (0.013 if hand else 0.03)) ** 2) * (0.8 if fig.skel.names[b_].endswith("_03_r") else 0.5))
                red = 0.10 + 0.35 * tips
            if hand:
                nail, along, rim = faces.nails(size)
                own_ = bake.NEUTRAL * np.array([1.16, 1.04, 1.02])
                pale = faces.step(0.70, 0.86, along)[..., None]
                moon = np.exp(-(((along + 0.95) / 0.30) ** 2))[..., None] * 0.22
                plate = own_ * (1 - pale) + bake.NEUTRAL * np.array([1.26, 1.28, 1.27]) * pale
                plate = plate * (1 - moon) + bake.NEUTRAL * np.array([1.34, 1.32, 1.32]) * moon
                c = c * (1 - 0.13 * rim[..., None] * [0.6, 1, 1])
                c = c * (1 - nail[..., None]) + plate * nail[..., None]
                red = red * (1 - nail) + nail * 0.34 * (1 - pale[..., 0])
            red = bake.fill(ndimage.gaussian_filter(np.where(on2, red, 0.04), 1.5), on2) * (1 - meets[..., 0]) + 0.04 * meets[..., 0]
            flat = 0.5 * plain + (1 - plain) * bumps(ph, at, on2, 0.0014 if n == "hand" else 0.0030)
            if cut:
                n3 = laid(bake.load(os.path.join(sculpt, "Aksel_Skin_NRM.png")), uv2, on2)
                lean = bake.decode_normal(n3, {"m": 0.85, "f": 0.42}[sex])
                if hand:
                    # (dry skin: the creases as deep as they were cut, the grain between them, which glinted all over as if
                    # it were wet, a third of that)
                    soft_ = np.stack([level(lean[..., k], 2.2) for k in range(2)], -1)
                    lean = (soft_ + 0.3 * (lean - soft_)) * {"m": 0.95, "f": 1.0}[sex]
                if hand:  # (a nail's plate is smooth, and curved from side to side by the hand's own shape)
                    flesh = 1 - np.clip(ndimage.gaussian_filter(np.where(on2, nail, 0), 1.5) * 1.6, 0, 1)[..., None]
                    lean, flat = lean * flesh, 0.5 + (flat - 0.5) * flesh
                    lean = lean + bake.slope(np.where(on2, nail * 0.00022 - rim * 0.00012, 0), 0.30, size) * 0.9
                lean = lean * (1 - meets) + (flat * 2 - 1)
                flat = bake.fill(bake.encode_normal(np.clip(lean, -1.2, 1.2)), on2)
            rest[f"{n}_{sex}"] = (bake.fill(bake.srgb(c * np.clip(0.4 + 0.6 * sh2, 0, 1)), on2), flat, red)
        # how much hair grows at each point (for its thickness)
        at = lambda m: ndimage.map_coordinates(fill(m), [P.uv[:, 1] * FACE_SIZE[1] - 0.5, P.uv[:, 0] * FACE_SIZE[0] - 0.5], order=1, mode="nearest") * on_face
        blur = lambda m, s: ndimage.gaussian_filter(m, s)
        P.paint = np.stack([at(blur(M["scalp"], 6)), at(blur(M["beard"], 5)), at(blur(M["tache"], 3))], 1)
        P.compact_faces = True
        return Made(P, "skin", FACE_SIZE, None, None, None, dict(faces=tiles, masks=masks, second=second, face_normals=normals, rest=rest, blood=blood))

    def hinge(self, sex):
        """what the jaw turns about: under the ear (y, z), as the figure stands"""
        e = faces.landmarks(self.figs[sex])["ear"]
        return e[1] - 0.012, e[2] + 0.012

    def mime_about(self, sex):
        """what the lids and the jaw turn about, at rest (the kit's header)"""
        fig, (y, z) = self.figs[sex], self.hinge(sex)
        v = np.array([*self.eye_middles(sex, True), [0, y, z]])
        w = np.zeros((3, len(fig.skel.names)))
        w[:, fig.bone("Head")] = 1
        v = fig.st.rest(v, w)
        return dict(eyes=[[round(float(x), 5) for x in p] for p in v[:2]], hinge=[round(float(x), 5) for x in v[2, 1:]])

    def eye_middles(self, sex, stand=False):
        """the middles of the eyeballs, as the figure stands easy (or as it was made): the left one's, the right one's"""
        fig = self.figs[sex]
        v = mh.Clothes(self.system("eyes", "low-poly", "low-poly.mhclo")).fit(fig.body_dm) * fig.st.scale + fig.st.shift
        if stand:
            return [(v[i].min(0) + v[i].max(0)) / 2 for i in (v[:, 0] > 0, v[:, 0] < 0)]
        w = np.zeros((len(v), len(fig.skel.names)))
        w[:, fig.bone("Head")] = 1
        v = rig.skin(fig.st.rest(v, w), w, fig.easy_mats)
        return [(v[i].min(0) + v[i].max(0)) / 2 for i in (v[:, 0] > 0, v[:, 0] < 0)]

    def lid_edges(self, P, on_face):
        """MakeHuman's lids are lined a long way in, close behind the lid itself, and the lining comes through it as
        faces differ. Only an edge as thick as a lid is kept: in as far as the eye, and going with the lid's rim.
        Returns the lining's points, and the rim's that each goes with"""
        fig = self.figs[P.sex]
        n = np.cross(P.pose[P.tris[:, 1]] - P.pose[P.tris[:, 0]], P.pose[P.tris[:, 2]] - P.pose[P.tris[:, 0]])
        line, rim = [], []
        for mid in self.eye_middles(P.sex):
            near = on_face & (np.linalg.norm(P.pose - mid, axis=1) < 0.021)
            T = near[P.tris].all(1)
            away = ((P.pose[P.tris].mean(1) - mid) * n).sum(1)
            inner, outer = np.unique(P.place[P.tris[T & (away < 0)]]), np.unique(P.place[P.tris[T & (away >= 0)]])
            edge = np.intersect1d(inner, outer)
            i = np.nonzero(np.isin(P.place, np.setdiff1d(inner, outer)))[0]
            j = np.nonzero(np.isin(P.place, edge))[0]
            to = j[cKDTree(P.pose[j]).query(P.pose[i])[1]]
            d = P.pose[to] - mid
            far = np.linalg.norm(d, axis=1, keepdims=True)
            P.pose[i] = mid + d / far * (far - 0.0021)
            line.append(i)
            rim.append(to)
        line, rim = np.concatenate(line), np.concatenate(rim)
        P.p[line] = fig.st.rest(P.pose[line], P.W[line], fig.easy_mats)
        self.say("    the lids' lining:", len(line), "points, drawn in to", len(np.unique(rim)))
        return line, rim

    def lids(self, sex):
        """the skin's faces round the eyes (not the sockets' insides)"""
        o, y = self.fine(sex), faces.landmarks(self.figs[sex])["eye"]
        p = np.array([o.stand[q].mean(0) for q in o.faces])
        near = (np.abs(p[:, 1] - y) < 0.03) & (np.abs(np.abs(p[:, 0]) - 0.033) < 0.035) & (p[:, 2] > 0.05)
        return [o.faces[i] for i in np.nonzero(near)[0]]

    def eyes(self, sex):
        """the eyeballs; and, for whoever is near enough to be seen talking, the dark inside of the mouth and the teeth"""
        fig, base = self.figs[sex], self.base
        c = mh.Clothes(self.system("eyes", "low-poly", "low-poly.mhclo"))
        # ---- the mouth: two rows of teeth, each a band bent to the jaw and moved as one thing (as so many loose teeth, each
        # carried by the skin in front of it, they sheared into splinters), inside a bag that starts at the lips' own edge
        hole = []
        outside = []
        for q in base.group_faces("body"):
            uv = base.vt[[x[1] for x in q]] * [1, -1] + [0, 1]
            if uv[:, 0].min() > 0.75 and uv[:, 1].min() > 0.855 and np.abs(fig.body_dm[[x[0] for x in q], 0]).max() < 1:
                hole.append([x[0] for x in q])
            else:
                outside.append([x[0] for x in q])
        face = lambda dm, st: dm * st.scale + st.shift
        at0 = face(fig.body_dm, fig.st)
        near_ = at0[np.unique(np.concatenate(hole))]
        rim = lips_edge(hole, at0)
        outside = [q for q in outside if at0[q].min(0)[1] > near_[:, 1].min() - 0.06 and at0[q].max(0)[1] < near_[:, 1].max() + 0.05 and at0[q].mean(0)[2] > 0.02]
        T = np.concatenate([[[q[0], q[k], q[k + 1]] for k in range(1, len(q) - 1)] for q in outside])
        mimed = [fig.variant(fig.human(extra=x)) for x in faces.MIMES]
        # (which half of the edge is the lower lip's: what the jaw takes down)
        falls = (at0 - face(mimed[1]["dm"], mimed[1]["st"]))[rim][:, 1]
        nr, ends = len(rim), sorted([int(np.argmax(at0[rim][:, 0])), int(np.argmin(at0[rim][:, 0]))])
        one, two = np.arange(ends[0], ends[1] + 1), np.append(np.arange(ends[1], nr), np.arange(0, ends[0] + 1))
        lower, upper = (one, two) if falls[one].mean() > falls[two].mean() else (two, one)
        lower = lower[1:-1]
        half = np.abs(at0[rim][:, 0]).max()
        lip = np.median(at0[rim][upper][np.abs(at0[rim][upper][:, 0]) < 0.4 * half][:, 1])
        # the rows: how wide each tooth is, from the middle out; the row's bend, off MakeHuman's own teeth
        wide = np.cumsum([0, 0.0042, 0.0042, 0.0033, 0.0033, 0.0037, 0.0037, 0.0033, 0.0033]) * (half / 0.0250)
        arch = 11.0
        x_ = np.concatenate([-wide[:0:-1], wide])
        x_ = np.sign(x_) * (np.abs(x_) - 3.2 * np.abs(x_) ** 2)  # (along the bend, not straight across)
        gap = np.abs(np.arange(len(x_)) - len(wide) + 1) % 2 == 0
        seat = np.interp(0.0, *zip(*sorted((float(q[0]), float(q[2])) for q in at0[rim][upper])))
        def row(up):
            """(its gum, its edge, and that edge turned in, or it would be as thin as paper from below)"""
            g = 1 if up else -1
            z = seat - 0.0050 - (0 if up else 0.0016) - arch * (x_ * (1 if up else 1.03)) ** 2
            bite = lip - 0.0038 if up else lip - 0.0016
            bite = bite + g * (0.0003 + np.where(gap, 0.0004, 0) + 3.4 * x_ ** 2)
            return np.concatenate([np.stack([x_, bite + g * (0.0085 if up else 0.0060), z - 0.0016], 1), np.stack([x_, bite, z], 1), np.stack([x_ * 0.94, bite + g * 0.0004, z - 0.0042], 1)])
        rows = np.concatenate([row(True), row(False)])
        nx = len(x_)
        def band(o, up):
            q = [[o + r * nx + i, o + (r + 1) * nx + i, o + (r + 1) * nx + i + 1, o + r * nx + i + 1] for r in range(2) for i in range(nx - 1)]
            return q if up else [k[::-1] for k in q]
        tooth = band(0, True) + band(3 * nx, False)
        # behind the face by enough, smiling or not
        smiles = face(mimed[2]["dm"], mimed[2]["st"])
        def back(v, tree, want):
            """how much further back these must go to lie that deep behind the skin, looked at from the front"""
            by = np.zeros(len(v))
            for i, p in enumerate(v):
                h = tree.ray_cast((p + [0, 0, 0.06]).tolist(), (0, 0, -1), 0.12)
                if h[0] is not None:
                    # (the skin turns away towards the cheeks: deeper there for the same clearance)
                    by[i] = max(0, p[2] - h[0][2] + want / max(0.5, h[1][2]))
            return by
        skin_tree = parts.tree(at0, T)
        for tree in (skin_tree, parts.tree(smiles, T)):
            for o in (0, 3 * nx):  # (each point as its column needs, both sides alike)
                k = np.maximum.reduce([back(rows[o + r * nx: o + (r + 1) * nx], tree, 0.0030) for r in range(2)])
                k = np.maximum(k, k[::-1])
                k = np.maximum(k, ndimage.gaussian_filter1d(k, 1.5, mode="nearest"))
                rows[o: o + 3 * nx, 2] -= np.tile(k, 3)
        nt, small = len(rows), np.arange(0, nr, 2)
        side_ = np.where(np.isin(small, lower), -1.0, 1.0)
        def bag(edge, tree):
            """the dark of it: from the lips' edge up (or down) between them and the teeth, over the teeth, and shut behind"""
            e = edge[small]
            g = side_ * np.clip((half - np.abs(at0[rim][small][:, 0])) / (0.3 * half), 0.15, 1)
            a = np.stack([e[:, 0] * 1.05, e[:, 1] + g * np.where(g > 0, 0.0070, 0.0085), e[:, 2] - 0.0010], 1)
            a[:, 2] -= back(a, tree, 0.0014)
            mid = edge.mean(0)
            b = np.stack([e[:, 0] * 0.8, e[:, 1] + g * 0.0135, np.minimum(a[:, 2], mid[2] + 0.004) - 0.030], 1)
            return np.concatenate([edge, a, b, [mid - [0, 0, 0.045]]])
        def before(v, b, up):
            """how much further back a row's points must go to be behind the front of the bag there, edge to fold"""
            by = np.zeros(len(v))
            a = b[nr: nr + len(small)]
            for k in (b[rim_of(up)], a[side_ > 0 if up else side_ < 0]):
                k = k[np.argsort(k[:, 0])]
                by = np.maximum(by, v[:, 2] + 0.0013 - np.interp(v[:, 0], k[:, 0], k[:, 2]))
            return by
        rim_of = lambda up: upper if up else lower
        first = bag(at0[rim], skin_tree)
        for o, up in ((0, True), (3 * nx, False)):
            k = np.maximum.reduce([before(rows[o + r * nx: o + (r + 1) * nx], first, up) for r in range(2)])
            k = np.maximum(k, k[::-1])
            rows[o: o + 3 * nx, 2] -= np.tile(np.maximum(k, ndimage.gaussian_filter1d(k, 1.5, mode="nearest")), 3)
        ne = len(c.fit(fig.body_dm))
        fit = lambda dm, st: np.concatenate([face(c.fit(dm), st), rows, bag(face(dm, st)[rim], parts.tree(face(dm, st), T))])
        stand = fit(fig.body_dm, fig.st)
        nt += ne
        def follow(dm, st):
            """on another face: the bag from its own lips; the rows whole, by as much as the lips' edge, and clear of the skin"""
            v = fit(dm, st)
            by = v[nt: nt + nr] - stand[nt: nt + nr]
            by = by[np.abs(stand[nt: nt + nr, 0]) < 0.6 * half].mean(0)
            tree = parts.tree(face(dm, st), T)
            for o, up in ((ne, True), (ne + 3 * nx, False)):
                v[o: o + 3 * nx] = rows[o - ne: o - ne + 3 * nx] + by
                q = v[o: o + 2 * nx]
                v[o: o + 3 * nx, 2] -= max(back(q, tree, 0.0022).max(), before(q, v[nt:], up).max())
            return v
        ns = len(small)
        ring = lambda o, n: [(o + i, o + (i + 1) % n) for i in range(n)]
        hole = []
        for i in range(nr):  # (its edge has twice the points of the rest)
            j = (i + 1) % nr
            a, b = nt + nr + (i // 2) % ns, nt + nr + ((i + 1) // 2 if i % 2 else i // 2) % ns
            hole += [[nt + i, nt + j, b, a]] if a != b else [[nt + i, nt + j, a]]
        hole += [[a, b, b + ns, a + ns] for a, b in ring(nt + nr, ns)] + [[a, b, len(stand) - 1] for a, b in ring(nt + nr + ns, ns)]
        q = hole[nr + ns // 4]  # (turned to be seen from inside)
        n_ = np.cross(stand[q[1]] - stand[q[0]], stand[q[2]] - stand[q[0]])
        if n_ @ (stand[nt: nt + nr].mean(0) - [0, 0, 0.015] - stand[q].mean(0)) < 0:
            hole = [q[::-1] for q in hole]
        q = tooth[nx // 2]
        flip = np.cross(rows[q[1]] - rows[q[0]], rows[q[2]] - rows[q[0]])[2] < 0
        tooth = [q[::-1] for q in tooth] if flip else tooth
        w = np.zeros((len(stand), len(fig.skel.names)))
        w[:, fig.bone("Head")] = 1
        r = fig.st.rest(stand, w)
        mv = {k: s["st"].rest(follow(s["dm"], s["st"]), w) - r for k, s in fig.shape.items()}
        mv.update({k: mv[k] * 0 for k in figure.BELOW_NECK})
        # (the photograph has two eyes, both alike: one picture for both, with the pupil in its middle)
        def one(f):
            uv = c.vt[[q[1] for q in f]] * [1, -1] + [0, 1]
            return (uv - EYES[0 if uv[:, 0].mean() > 0.5 else 1]) / (2 * EYE) + 0.5
        F = [[q[0] for q in f] for f in c.faces] + [[q + ne for q in f] for f in tooth] + hole
        # (teeth are as white as the eyes, duller between one and the next, and the mouth as dark as their pupils)
        shade_ = np.tile(np.where(gap, 0.980, 0.845), 6)
        U = [one(f) for f in c.faces] + [np.stack([shade_[f], np.full(4, 0.5)], 1) for f in tooth] + [np.tile([[0.5, 0.5]], (len(q), 1)) for q in hole]
        P = Part(f"eyes_{sex}", sex, r, F, U, w, RAW, "eyes", pose=rig.skin(r, w, fig.easy_mats), moves=mv)
        ball, teeth = P.src < ne, (P.src >= ne) & (P.src < nt)
        # kept inside the lids, which it would come through between one corner of its own and the next
        skin = parts.tree(self.fine(sex).easy, self.lids(sex))
        for i in (ball & (P.pose[:, 0] > 0), ball & (P.pose[:, 0] < 0)):
            mid = (P.pose[i].min(0) + P.pose[i].max(0)) / 2
            d = P.pose[i] - mid
            long_ = np.linalg.norm(d, axis=1)
            room = np.array([(lambda h: 9 if h[0] is None else h[3])(skin.ray_cast(mid.tolist(), (k / l).tolist(), 0.03)) for k, l in zip(d, long_)])
            P.pose[i] = mid + d * (np.minimum(long_, np.maximum(room - 0.0015, long_ * 0.88)) / long_)[:, None]
        P.p = fig.st.rest(P.pose, P.W, fig.easy_mats)
        P.set_normals(P.shade(P.tris), fig.easy_mats)
        whole = P.tris
        P.tris = whole[(P.src >= nt)[whole[:, 0]]]
        near = [whole[teeth[whole[:, 0]]], P.tris]
        self.say("    teeth and mouth:", [len(x) for x in near])
        P.tris = whole[ball[whole[:, 0]]]
        P.thin((260, 100, 24), errors=(0.01, 0.2, 0.9))
        P.lods[0] = np.concatenate([P.lods[0], *near])
        P.tris = whole
        P.faces12 = []
        for h in faces.heads(fig):
            v = h["st"]
            P.faces12.append((h["mid"] + (v.rest(follow(h["dm"], v), w) - h["by"] - h["mid"]) * h["large"] - r)[P.src])
        # the bag's edge moves as the lips do, being theirs; the lower row with the jaw, and the floor with it
        lips = faces.mimes(at0[rim], [(face(v["dm"], v["st"]) - at0)[rim] for v in mimed], self.eye_middles(sex, True), self.hinge(sex))
        lips[:, 0] = 0
        jaw = lips[lower][:, 1].max()
        P.mime = np.zeros((len(stand), 4))
        P.mime[:ne, 3] = 1
        P.mime[ne + 3 * nx: nt, 1] = jaw
        P.mime[nt: nt + nr] = lips
        for k in (0, 1):
            in_ = np.clip((half - np.abs(at0[rim][small][:, 0])) / (0.3 * half), 0, 1)
            P.mime[nt + nr + k * ns: nt + nr + (k + 1) * ns, 1] = np.where(np.isin(small, lower), lips[small, 1] * (1 - in_) + jaw * in_, lips[small, 1])
        P.mime[-1, 1] = jaw * 0.5
        P.mime = P.mime[P.src]
        im = bake.load(self.system("eyes", "materials", "brown_eye.png"))
        n, (u, v) = im.shape[0], EYES[0]
        cut = im[round((v - EYE) * n): round((v + EYE) * n), round((u - EYE) * n): round((u + EYE) * n)]
        im = np.stack([np.asarray(bake.Image.fromarray(cut[..., k], "F").resize(EYE_SIZE, bake.Image.LANCZOS)) for k in range(3)], -1)
        # (the photograph's brown is a red one, and its white is grey)
        x, y = np.meshgrid(*(np.linspace(-1, 1, EYE_SIZE[0]),) * 2)
        far = np.hypot(x, y)
        iris = faces.step(0.425, 0.385, far)[..., None]
        lin = bake.linear(im)
        light = lin @ [0.5, 0.4, 0.1]
        fibres = np.clip(light / np.maximum(1e-4, ndimage.gaussian_filter(light, 7)), 0.55, 1.9)
        glow = np.interp(far, [0, 0.125, 0.15, 0.24, 0.34, 0.405, 0.43], [0.01, 0.01, 0.62, 1.0, 0.72, 0.22, 0.10])[..., None]
        brown = np.array([0.150, 0.068, 0.027]) * glow * fibres[..., None] ** 1.3
        white = lin / np.median(lin[(far > 0.5) & (far < 0.75)], 0) * [0.62, 0.575, 0.54]
        # (duller and yellower towards the corners)
        white = white * (1 - 0.35 * faces.step(0.5, 0.95, far)[..., None] * [0.7, 1.0, 1.15])
        return Made(P, "eyes", EYE_SIZE, bake.srgb(np.clip(white * (1 - iris) + brown * iris, 0, 1)))

    # ---------------------------------------------------------------- clothes from MakeHuman's packs

    def worn(self, name, sex, asset, slot, size, lods=(3600, 1300, 380), pick=None, crop=None, kind="cloth", flat=0.0,
             bump=1.0, tile=None, clean=None, mask=None, slots=None, ao=(0.35, 0.65), colour=None, double=None, normal=None, wash=1.0, tuck=None):
        """one garment. pick(uv middle, place middle) -> keep this face?  crop: the part of its picture used
        (v down). flat: how far its picture is evened out to plain cloth (0..1). clean: boxes of its picture
        (logos) painted over. slots(uv middle, rgb) -> a slot for each face."""
        fig = self.figs[sex]
        c = self.clothes(asset)
        r, w, mv = fig.wear(c)
        pose = rig.skin(r, w, fig.easy_mats)
        if tuck is not None:
            # tucked in: flat on the skin below the waistband (tuck: its height), full again just above it
            t_ = parts.tree(*self.surface("body_" + sex))
            for i in np.nonzero((pose[:, 1] < tuck + 0.03) & (np.abs(pose[:, 0]) < 0.24) & (fig_arm(fig, w) < 0.3))[0]:
                q, n_, _, d_ = t_.find_nearest(pose[i].tolist())
                k_ = smoothstep(tuck + 0.03, tuck + 0.004, pose[i, 1])
                pose[i] += (np.array(q) + np.array(n_) * 0.0025 - pose[i]) * k_
            r = fig.st.rest(pose, w, fig.easy_mats)
        F, U = [], []
        # (each separate piece of it, by its lowest and highest point: a pocket, a belt, the trousers)
        lab = components(len(pose), [[q[0] for q in f] for f in c.faces])
        span = {k: (pose[lab == k].min(0), pose[lab == k].max(0)) for k in np.unique(lab)}
        for f in c.faces:
            uv = c.vt[[q[1] for q in f]] * [1, -1] + [0, 1]
            uv = uv - np.floor(uv.mean(0))
            if pick and not pick(uv.mean(0), pose[[q[0] for q in f]].mean(0), *span[lab[f[0][0]]]):
                continue
            F.append([q[0] for q in f])
            U.append(uv)
        allu = np.concatenate(U)
        box = crop or (max(0, allu[:, 0].min() - 0.004), max(0, allu[:, 1].min() - 0.004), min(1, allu[:, 0].max() + 0.004), min(1, allu[:, 1].max() + 0.004))
        U = [faces.crop_uv(u, box) for u in U]
        mats = c.mat()
        P = Part(name, sex, r, F, U, w, slot, tile or name, pose=pose, moves=mv)
        nrm = P.shade(P.tris)
        P.set_normals(nrm, fig.easy_mats)
        body = parts.tree(fig.easy[:figure.BODY], [q for q in fig.faces if fig.hand[q].max() < 0.5])
        own = parts.tree(P.pose, P.tris)
        sky = parts.occlusion(P.pose, nrm, [own], reach=0.12)
        sh, on = bake.raster(P.uv, P.tris, size, sky[:, None])
        photo = bake.load(mats["diffuseTexture"], size, box)
        if clean:
            for (x0, y0, x1, y1) in clean:
                X0, Y0, X1, Y1 = [round(v * s) for v, s in zip((x0, y0, x1, y1), (*size, *size))]
                ring = np.concatenate([photo[max(0, Y0 - 3): Y0, X0: X1].reshape(-1, 3), photo[Y1: Y1 + 3, X0: X1].reshape(-1, 3)])
                photo = photo.copy()
                photo[Y0: Y1, X0: X1] = np.median(ring, 0) if len(ring) else photo[Y0, X0]
        if slots:
            px = np.clip((P.uv[P.tris].mean(1) * size).astype(int), 0, [size[0] - 1, size[1] - 1])
            rgb = photo[px[:, 1], px[:, 0]]
            s = np.array([slots(u, x) for u, x in zip(P.uv[P.tris].mean(1), rgb)])
            # a point takes the slot of the triangles round it (they're split where it matters)
            P = split_slots(P, s)
        P.thin(lods)
        # (it lies on the skin, and goes where that goes as bodies differ)
        P.fitted, P.moves = True, {}
        if colour is not None:
            pic = colour(photo, on)
        else:
            pic = bake.linear(bake.neutral(photo, on, "light", contrast=wash))
            if flat:
                pic = pic * (1 - flat) + bake.NEUTRAL * flat
            pic = pic * np.clip(ao[0] + ao[1] * sh, 0, 1) * 1.0
            pic = bake.srgb(pic)
        nm = None
        f = normal if normal is not None else mats.get("normalmapTexture") or mats.get("bumpmapTexture")
        if f and os.path.exists(f) and bump:
            nm = bake.encode_normal(bake.decode_normal(bake.load(f, size, box), bump))
            nm = bake.fill(nm, on)
        mk = mask(photo, on) if mask else None
        whole = bake.fill(pic, on)
        if flat and colour is None:
            # (between the pieces of its pattern a thinned garment's triangles run over the gaps, and what its darkest
            # edges had been spread out there was a toothed grey patch on the shoulder: plain cloth, a few texels out)
            from scipy import ndimage as nd
            k = np.clip((nd.distance_transform_edt(~on) - 1) / 3, 0, 1)[..., None]
            whole = whole * (1 - k) + np.median(pic[on], 0) * k
        return Made(P, tile or name, size, whole, nm, None if mk is None else bake.fill(mk, on))

    def stand_collar(self, fig, high, o, v, T, W, mv, f, u, fell):
        """a band standing round the neck, `high` at the back, sewn to the edge the garment is cut to there"""
        body, faces_ = self.surface("body_" + fig.sex)
        skin = parts.tree(body, faces_)
        loop = next(np.array(L) for L in cloth.loops(f) if o[L, 1].min() > 1.40 and (T[L, 0] < 0.02).all() and np.abs(o[L, 0]).max() < 0.16)
        # how far out the neck is, round it, at a height
        an = np.linspace(-np.pi, np.pi, 72, endpoint=False)

        def girth(y):
            r = np.zeros(len(an))
            for i, a in enumerate(an):
                yy = float(np.interp(a, an, y, period=2 * np.pi)) if np.ndim(y) else y
                c, d = np.array([0, yy, robes.NECK_Z(yy)]), np.array([np.sin(a), 0, np.cos(a)])
                h = skin.ray_cast((c + d * 0.3).tolist(), (-d).tolist(), 0.3)
                r[i] = min(0.3 - h[3], 0.074) if h[3] is not None else 0.05
            return ndimage.gaussian_filter1d(r, 2.2, mode="wrap")

        ring = np.stack([np.sin(an), np.zeros(len(an)), np.cos(an)], 1)
        foot = np.array([robes.collar_foot(np.array([np.sin(a) * 0.06, 1.48, robes.NECK_Z(1.48) + np.cos(a) * 0.06])) for a in an])
        tall = high * (0.93 - 0.07 * np.cos(an))
        # from the seam up the outside, over the edge and a little down inside: (share of the height, off the neck)
        ROWS = [(0.0, 0.0085), (0.3, 0.0065), (0.68, 0.0060), (0.96, 0.0060), (1.0, 0.0050), (0.96, 0.0032), (0.62, 0.0024)]
        curves = [(foot + tall * s, girth(foot + tall * min(s, 0.9)) + gap) for s, gap in ROWS]
        # each point of the garment's edge goes to the seam, on its own side
        a = robes.neck_angle(o[loop])
        at = lambda c, x: np.interp(x, an, c, period=2 * np.pi)
        put = lambda k: np.stack([np.sin(a) * at(curves[k][1], a), at(curves[k][0], a), robes.NECK_Z(at(curves[k][0], a)) + np.cos(a) * at(curves[k][1], a)], 1)
        seam = put(0)
        # (and the cloth round it is let down onto the shoulders, or it stands off them like a dish)
        d = np.min(np.linalg.norm(o[:, None] - seam[None, ::3], axis=2), axis=1)
        near = np.nonzero((d < 0.055) & (T[:, 0] < 0.02))[0]
        for i in near:
            q, n_, _, _ = skin.find_nearest(o[i].tolist())
            k = smoothstep(0.055, 0.008, d[i])
            o[i] += (np.array(q) + np.array(n_) * 0.0085 - o[i]) * k
        o[loop] = seam
        M = cloth.neighbours(len(o), f)
        s_ = cloth.smooth(o, M, 4, 0.5)
        soft = np.zeros(len(o))
        soft[near] = 1
        soft[loop] = 0
        o = o + (s_ - o) * soft[:, None]
        # the band's own points, a row at a time, a column for each of the edge's
        k, n = len(loop), len(o)
        rows = [put(j) for j in range(1, len(ROWS))]
        new = np.concatenate(rows)
        near_ = np.array([body_nearest(skin, body, faces_, p) for p in new])
        bw = fig.w[:len(body)][near_]
        W = np.concatenate([W, cloth_even(bw, k)])
        mv = [np.concatenate([m_, cloth_even(m_[loop][None].repeat(len(rows), 0).reshape(-1, 3), k)]) for m_ in mv]
        o = np.concatenate([o, new])
        v = np.concatenate([v, new])
        T = np.concatenate([T, np.stack([np.zeros(len(new)), (np.cos(np.tile(a, len(rows))) > 0).astype(float)], 1)])
        idx = [loop] + [np.arange(n + j * k, n + (j + 1) * k) for j in range(len(rows))]
        # its strip of the picture, where there's room for it
        order = np.argsort(a)
        along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.concatenate([seam[order], seam[order[:1]]]), axis=0), axis=1))])
        length = along[-1]
        up = np.interp(np.arange(len(ROWS)), [0, 3, 6], [0, tall.mean(), tall.mean() + 0.013])
        a3 = sum(np.linalg.norm(np.cross(o[q[1]] - o[q[0]], o[q[2]] - o[q[0]])) for q in f[::7])
        a2 = sum(abs((x[1] - x[0])[0] * (x[2] - x[0])[1] - (x[1] - x[0])[1] * (x[2] - x[0])[0]) for x in u[::7])
        scale = float(np.sqrt(a2 / a3))
        x0, y0 = room(u, length * scale, up[-1] * scale)
        place = np.empty(k, int)
        place[order] = np.arange(k)
        for i in range(k):
            j = (i + 1) % k
            pi, pj = place[i], place[j]
            ui, uj = along[pi], along[pj]
            if abs(ui - uj) > length / 2:  # (across the nape: to the strip's other end)
                if ui < uj:
                    ui = length
                else:
                    uj = length
            for r in range(len(ROWS) - 1):
                # (the other way along the shared edge: both faces look the same way)
                q = [idx[r][j], idx[r][i], idx[r + 1][i], idx[r + 1][j]]
                x = [(uj, up[r]), (ui, up[r]), (ui, up[r + 1]), (uj, up[r + 1])]
                f.append([int(z) for z in q])
                u.append(np.array(x) * scale + [x0, y0])
        every = cloth.normals(o, f)
        fell = np.concatenate([fell, every[n:]])
        fell[near] = every[near]
        fell[loop] = every[loop]
        return o, v, T, W, mv, f, u, fell

    # ---------------------------------------------------------------- what is hung here

    def hung(self, name, sex, cut, slot, size, levels=1, finer=1, frames=55, pin=None, lods=(5200, 1700, 460), paint=None, labels=None,
             after=None, slot_of=None, ao=(0.4, 0.6), mask=None, bumps=1.0, skirt=True, over=(), neckline=None, waistband=None, collar=None, **sim):
        """a garment cut by robes.py and hung on the figure; paint(maps) adds seams, pockets, plackets"""
        fig = self.figs[sex]
        lab = labels or robes.robe_labels(cut)
        uv = robes.unwrap(cut.ref, cut.faces, lab)
        ref = cut.ref
        v, f, u, W, mv = cut.refine(uv, levels)
        t = np.zeros(len(cut.ref))
        t[: cut.n0] = cut.shell.t * (cut.shell.A > 0.5)
        fr = np.zeros(len(cut.ref))
        for q, l in zip(cut.faces, lab):
            fr[q] = np.maximum(fr[q], 1.0 if l == "front" else 0)
        # the sleeves' length and which side is the front, carried to the fine mesh
        T = np.stack([t, fr], 1)
        x, y = cut.ref, cut.faces
        for _ in range(levels):
            x, y, _, T = cloth.subdivide(x, y, None, T)
        if after:
            v, f, u, W, mv, T = after(v, f, u, W, mv, T)
        keyfile = os.path.join(self.cache, f"{name}.sim.npy")
        sig = float(np.abs(v).sum()) + frames + sum(float(np.abs(self.surface(n)[0]).sum()) for n in over) + sum(float(x) for x in sim.values() if np.isscalar(x)) + (float(np.sum(pin(v))) if pin else 0)
        done = np.load(keyfile, allow_pickle=True).item() if os.path.exists(keyfile) else None
        if done and abs(done["sig"] - sig) < 1e-6:
            o = done["v"]
        else:
            o = robes.hang(fig, v, f, over=[self.surface(n) for n in over], pin=pin(v) if pin else None, frames=frames, log=lambda a, b: self.say("   ", name, a, b), **sim)
            np.save(keyfile, dict(sig=sig, v=o))
        # (simulated at about 2 cm; the finer mesh the bumps are taken from is that, rounded)
        for _ in range(finer):
            k = [W.shape[1]] + [3] * (len(mv) + 1) + [T.shape[1]]
            o, f, u, X = cloth.subdivide(o, f, u, np.concatenate([W, *mv, v, T], 1))
            W, *mv, v, T = np.split(X, np.cumsum(k)[:-1], 1)
        if collar is not None:
            # cut round the neck where a stand collar is sewn on (collar: how high that stands)
            lim = robes.collar_foot(v)
            up_ = (T[:, 0] < 0.02) & (v[:, 1] > lim + 0.002)
            f, u = zip(*[(q, x) for q, x in zip(f, u) if not up_[q].any()])
            f, u = [list(q) for q in f], list(u)
            for loop_ in cloth.loops(f):
                L_ = np.array(loop_)
                if v[L_, 1].min() > 1.44 and (T[L_, 0] < 0.02).all():
                    o[L_, 1] += np.clip(lim[L_] - v[L_, 1], -0.004, 0.012)
        if waistband:
            # cut level at the top
            keep_ = [k for k, q in enumerate(f) if v[q, 1].max() < waistband + 0.004]
            f, u = [f[k] for k in keep_], [u[k] for k in keep_]
            for loop_ in cloth.loops([list(q) for q in f]):
                L_ = np.array(loop_)
                if v[L_, 1].min() > waistband - 0.03:
                    o[L_, 1] += np.clip(waistband - v[L_, 1], -0.01, 0.02)
        if neckline:
            # the neck's opening, a round one: (where the neck's middle is, z; how far out from it, m)
            z0, r0, *most = neckline   # (and, if given, how high it may stand: what climbs the nape above that is cut off)
            top = (T[:, 0] < 0.02) & (o[:, 1] > 1.40)
            r_ = np.hypot(o[:, 0], o[:, 2] - z0)
            gone = top & ((r_ < r0 - 0.003) | ((o[:, 1] > most[0]) & (np.abs(o[:, 0]) < 0.055) & (o[:, 2] < z0) if most else False))
            keep_ = [k for k, q in enumerate(f) if not gone[q].any()]
            f, u = [f[k] for k in keep_], [u[k] for k in keep_]
            for loop_ in cloth.loops([list(q) for q in f]):
                L_ = np.array(loop_)
                if top[L_].mean() > 0.9:
                    k_ = np.clip(r0 / np.maximum(r_[L_], 1e-3), 0.8, 1.2)
                    o[L_, 0] *= k_
                    o[L_, 2] = z0 + (o[L_, 2] - z0) * k_
                    if most:
                        # (and the line of it even)
                        a_ = np.arctan2(o[L_, 0], o[L_, 2] - z0)
                        g_ = np.linspace(-np.pi, np.pi, 73)
                        i_ = np.argsort(a_)
                        for c_ in (0, 1, 2):
                            v_ = np.interp(g_, a_[i_], o[L_[i_], c_], period=2 * np.pi)
                            o[L_, c_] = np.interp(a_, g_, ndimage.gaussian_filter1d(v_[:-1], 2.5, mode="wrap")[np.r_[0:72, 0]])
        M = cloth.neighbours(len(o), f)
        W = cloth.smooth(W, M, 6, 0.6)
        W /= W.sum(1, keepdims=True)
        # Folds pinched tight become slivers when the mesh is thinned, and black lines: the mesh itself is
        # eased, and the folds as they fell are kept in the bumps.
        fell = cloth.normals(o, f)
        o = cloth.smooth(o, M, 9, 0.5)
        if collar is not None:
            o, v, T, W, mv, f, u, fell = self.stand_collar(fig, collar, o, v, T, W, mv, f, u, fell)
            M = cloth.neighbours(len(o), f)
        rest = fig.st.rest(o, W, fig.easy_mats)
        mv = {k: cloth.smooth(m, M, 8, 0.6) for k, m in zip(fig.shape, mv)}
        if sex == "m" and "frame" in mv:
            # (broad or narrow shoulders don't reach the skirt under them: it hangs over the same hips and trousers)
            arm = W[:, [i for i, n in enumerate(fig.skel.names) if n.startswith(("upperarm", "lowerarm", "hand"))]].sum(1)
            t_ = np.clip((o[:, 1] - 0.85) / 0.30, 0, 1)
            mv["frame"] = mv["frame"] * np.maximum(0.1 + 0.9 * t_ * t_ * (3 - 2 * t_), np.clip(arm * 1.5, 0, 1))[:, None]
        # (moves are given as it stands easy: turned back to rest with each point's own matrix)
        A = np.linalg.inv(np.einsum("nb,bij->nij", W, fig.easy_mats[:, :3, :3]))
        mv = {k: np.einsum("nij,nj->ni", A, m) for k, m in mv.items()}
        legs = W[:, [i for i, n in enumerate(fig.skel.names) if n.startswith(("thigh", "calf"))]].sum(1)
        P = Part(name, sex, rest, f, [np.stack([q[:, 0], 1 - q[:, 1]], 1) for q in u], W, slot if slot_of is None else slot_of(v, T), name, pose=o, moves=mv,
                 flags=np.where(legs > 0.02, FLAG_SKIRT, 0) if skirt else 0)
        fine_n = fell[P.src]
        own = parts.tree(P.pose, P.tris)
        sky = parts.occlusion(P.pose, P.shade(P.tris), [own], reach=0.16, rays=20)
        P.thin(lods, weights=(0.35, 0.35, 0.35), errors=(0.01, 0.03, 0.12))
        low = P.shade(P.lods[0])
        xy, on = bake.normal_map(size, (P.pose, fine_n, P.uv, P.tris), (P.pose, low, P.uv, P.lods[0]), bumps)
        P.set_normals(low, fig.easy_mats)
        pat, tt, sh, _ = bake.raster(P.uv, P.tris, size, v[P.src], T[P.src], sky[:, None])
        # metres of cloth to the whole square
        a3 = np.linalg.norm(np.cross(P.pose[P.tris[:, 1]] - P.pose[P.tris[:, 0]], P.pose[P.tris[:, 2]] - P.pose[P.tris[:, 0]]), axis=1).sum()
        e1, e2 = P.uv[P.tris[:, 1]] - P.uv[P.tris[:, 0]], P.uv[P.tris[:, 2]] - P.uv[P.tris[:, 0]]
        a2 = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum()
        metres = float(np.sqrt(a3 / a2))
        r = np.random.default_rng(3)
        h, w = size[1], size[0]
        colour = np.full((h, w), 1.0)
        height = np.zeros((h, w))
        if paint:
            dc, dh = paint(pat, tt[..., 0], tt[..., 1])
            colour *= dc
            height += dh
        xy = xy + bake.slope(np.where(on, height, 0), metres, size)
        weave = 1 + 0.02 * ndimage.gaussian_filter(r.standard_normal((h, w)), 0.7) / 0.4
        # (the shade in the folds, softened: narrow ones come out as pencil lines)
        shade = ndimage.gaussian_filter(np.where(on, sh[..., 0], 1.0), 1.6)
        c = bake.NEUTRAL * colour * weave * np.clip(ao[0] + ao[1] * shade, 0, 1)
        c = bake.srgb(np.clip(c, 0, 1))[..., None] * np.ones(3)
        mk = mask(pat, tt[..., 0], tt[..., 1]) if mask else None
        self.say("   ", name, [len(l) for l in P.lods], "metres", round(metres, 2))
        return Made(P, name, size, bake.fill(c, on), bake.fill(bake.encode_normal(xy), on), None if mk is None else bake.fill(mk, on))

    def sewn(self, made, neck=0.019, hem=0.020, sleeve=0.017, folds=1.0, seed=1):
        """knitted cloth as it's cut and worn, painted on a garment that came smooth: a ribbed neck, stitched hems, the
        seams where the sleeves are set in and along the shoulders, and folds: from the armpits, across the
        belly, round the sleeves. (neck, hem, sleeve: how wide each band is, m; 0: it has its own)"""
        P, size = made.part, made.size
        fig = self.figs[P.sex]
        stand = P.pose
        arm = P.W[:, [i for i, n in enumerate(fig.skel.names) if n.startswith(("upperarm", "lowerarm"))]].sum(1)
        pos, far, on = bake.raster(P.uv, P.tris, size, stand, arm[:, None])
        far = far[..., 0]
        # its open edges, as points close together: the neck's, the sleeves', the bottom one's
        e = {}
        for t in P.place[P.tris]:
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                e[(min(a, b), max(a, b))] = e.get((min(a, b), max(a, b)), 0) + 1
        one = {p: i for i, p in enumerate(P.place)}
        ends = np.array([[one[a], one[b]] for (a, b), n in e.items() if n == 1])
        A, B = stand[ends[:, 0]], stand[ends[:, 1]]
        line = np.concatenate([A + (B - A) * k for k in np.linspace(0, 1, 9)])
        w_ = np.tile(arm[ends].mean(1), 9)
        top, low = stand[:, 1].max(), stand[:, 1].min()
        kinds = dict(neck=(w_ < 0.5) & (line[:, 1] > top - 0.16), sleeve=w_ >= 0.5, hem=(w_ < 0.5) & (line[:, 1] < low + 0.10))
        near = {k: np.where(on, cKDTree(line[i]).query(np.where(on[..., None], pos, 0))[0], 9.0) if i.any() else np.full(on.shape, 9.0) for k, i in kinds.items()}
        step = faces.step
        x, y, z = (pos[..., i] for i in range(3))
        h, dark = np.zeros(on.shape), np.zeros(on.shape)
        if neck:
            d = near["neck"]
            band = step(neck + 0.0008, neck - 0.0008, d)
            round_ = np.arctan2(x, z - 0.02)
            h += band * (0.0010 + 0.0004 * np.cos(round_ * 150))
            dark += 0.35 * np.exp(-(((d - neck) / 0.0012) ** 2)) + band * 0.05
        for k, wide in (("hem", hem), ("sleeve", sleeve)):
            if wide:
                d = near[k]
                h += 0.0007 * step(wide + 0.0006, wide - 0.0014, d)
                dark += 0.20 * (np.exp(-(((d - wide) / 0.0011) ** 2)) + 0.6 * np.exp(-(((d - wide + 0.0045) / 0.0010) ** 2)))
        # where the sleeve is set in, and the seam along the shoulder
        g = np.hypot(*np.gradient(ndimage.gaussian_filter(np.where(on, far, 0), 1)))
        m = np.clip(np.linalg.norm(np.gradient(pos, axis=1), axis=-1), 5e-4, 4e-3)
        d = np.abs(far - 0.42) / np.maximum(g, 1e-4) * m
        set_in = np.exp(-((d / 0.0016) ** 2)) * step(0.004, 0.02, g / m * 0.004)
        h -= 0.0009 * set_in
        dark += 0.28 * set_in
        # folds: waves running where the cloth is pulled, no two alike
        r = np.random.default_rng(seed)
        wander = ndimage.gaussian_filter(r.standard_normal(on.shape), 14)
        wander /= wander.std()
        some = ndimage.gaussian_filter(r.standard_normal(on.shape), 22)
        some = np.clip(0.55 + 0.5 * some / some.std(), 0, 1.3)
        ridge = lambda a: (1 - np.abs(np.sin(a))) ** 1.6 - 0.36
        fold = np.zeros(on.shape)
        pit = stand[(arm > 0.35) & (arm < 0.65)]
        for s in (1, -1):
            c = pit[pit[:, 0] * s > 0]
            c = c[c[:, 1] < np.percentile(c[:, 1], 15)].mean(0)
            q = pos - c
            away = np.linalg.norm(q, axis=-1)
            turn = np.arctan2(q[..., 1], np.abs(q[..., 0]) * 1.0 + 1e-4)
            fold += ridge(turn * 3.6 + wander * 0.7 + s) * step(0.02, 0.05, away) * step(0.21, 0.07, away) * 0.0034 * some * (far < 0.6)
            # round the sleeve, gathered at the inside of the arm
            fold += ridge(np.abs(x) * 95 + y * 40 + wander * 1.1) * step(0.55, 0.8, far) * 0.0016 * some * step(0.012, 0.03, near["sleeve"])
        belly = step(low + 0.30, low + 0.16, y) * step(low + 0.015, low + 0.05, y) * (far < 0.3)
        fold += ridge(y * 52 + np.abs(x) * 14 + wander * 1.5) * belly * 0.0022 * some
        fold += ridge(np.arctan2(x, z) * 5.5 + wander * 0.8) * step(low + 0.36, low + 0.05, y) * (far < 0.3) * 0.0026 * some
        h += fold * folds
        h = ndimage.gaussian_filter(np.where(on, h, 0), 0.6)
        mx = [np.clip(ndimage.gaussian_filter(np.linalg.norm(np.gradient(pos, axis=a), axis=-1), 1.5), 5e-4, 4e-3) for a in (1, 0)]
        lean = np.stack([-np.gradient(h, axis=1) / mx[0], -np.gradient(h, axis=0) / mx[1]], -1)
        lean = np.clip(lean, -0.8, 0.8) * ndimage.binary_erosion(on, iterations=1)[..., None]
        if made.normal is not None:
            n = made.normal * 2 - 1
            lean = lean + n / np.sqrt(np.maximum(0.05, 1 - (n ** 2).sum(-1, keepdims=True)))
        made.normal = bake.fill(bake.encode_normal(lean), on)
        hollow = np.clip(-fold * folds / 0.0014, 0, 1) * 0.22
        lin = bake.linear(made.colour) * (1 - np.clip(dark, 0, 0.6) * 0.8)[..., None] * (1 - hollow)[..., None]
        made.colour = bake.fill(bake.srgb(np.clip(lin, 0, 1)), on)
        return made

    # ---------------------------------------------------------------- hair, hats and headcloths

    def on_head(self, name, sex, asset, slot, size, lods=(2400, 1000, 260), cards=False, pick=None, flat=0.0, ao=(0.45, 0.55), colour=None,
                mask=None, tile=None, lift=0.0, stiff=True, dark=0.0):
        """hair or a hat from MakeHuman's packs: moves with the head, and fits whatever face is under it"""
        fig = self.figs[sex]
        c = self.clothes(asset)
        r, w, _ = fig.wear(c)
        if stiff:
            w = np.zeros_like(w)
            w[:, fig.bone("Head")] = 1
            r = fig.st.rest(c.fit(fig.body_dm) * fig.st.scale + fig.st.shift, w)
        pose = rig.skin(r, w, fig.easy_mats)
        if cards:
            # (hair pulled tight lies in the scalp here and there once it's thinned out: a little off it)
            clear = parts.push_out(pose, parts.tree(*self.surface("body_" + sex)), 0.0045, cloth.neighbours(len(pose), [[k[0] for k in q] for q in c.faces]), hold=pose[:, 1] < faces.landmarks(fig)["eye"] - 0.05, reach=0.02)
            r, pose = r + clear - pose, clear
        F, U = [], []
        for q in c.faces:
            uv = c.vt[[k[1] for k in q]] * [1, -1] + [0, 1]
            if pick and not pick(uv.mean(0), pose[[k[0] for k in q]].mean(0)):
                continue
            F.append([k[0] for k in q])
            U.append(uv)
        allu = np.concatenate(U)
        box = (max(0, allu[:, 0].min() - 0.003), max(0, allu[:, 1].min() - 0.003), min(1, allu[:, 0].max() + 0.003), min(1, allu[:, 1].max() + 0.003))
        P = Part(name, sex, r, F, [faces.crop_uv(u, box) for u in U], w, slot, tile or name, pose=pose)
        P.set_normals(P.shade(P.tris), fig.easy_mats)
        nrm = P.shade(P.tris)
        sky = parts.occlusion(P.pose, nrm, [parts.tree(P.pose, P.tris)], reach=0.05, rays=16)
        P.thin(lods, errors=(0.01, 0.06, 0.25))
        P.bound = True
        sh, on = bake.raster(P.uv, P.tris, size, sky[:, None])
        mats = c.mat()
        photo = bake.load(mats["diffuseTexture"], size, box, mode="RGBA")
        alpha = photo[..., 3] if cards else np.ones(size[::-1])
        rgb = bake.fill(photo[..., :3], alpha > 0.5) if cards else photo[..., :3]
        pic = colour(rgb, on) if colour is not None else bake.linear(bake.neutral(rgb, on & (alpha > 0.5), "light", contrast=0.9))
        if colour is None:
            pic = pic * (1 - flat) + bake.NEUTRAL * flat
            pic = bake.srgb(pic * np.clip(ao[0] + ao[1] * sh, 0, 1))
        nm = None
        f = mats.get("normalmapTexture")
        if f and os.path.exists(f):
            nm = bake.encode_normal(bake.decode_normal(bake.load(f, size, box), 0.7))
        mk = alpha if cards else (mask(rgb, on) if mask else None)
        whole = bake.fill(pic, on)
        if flat and colour is None:
            # (between the pieces of its pattern a thinned garment's triangles run over the gaps, and what its darkest
            # edges had been spread out there was a toothed grey patch on the shoulder: plain cloth, a few texels out)
            from scipy import ndimage as nd
            k = np.clip((nd.distance_transform_edt(~on) - 1) / 3, 0, 1)[..., None]
            whole = whole * (1 - k) + np.median(pic[on], 0) * k
        return Made(P, tile or name, size, whole, nm, mk, dict(cards=cards))

    def model(self, name, sex, uid, fit, slot, size, lods, weights, pick=None, avoid=(), gap=0.006, colour=None, mask=None, slot_of=None,
              keep=None, ao=(0.3, 0.7), bumps=1.0, settle=None, flat=True, cut=None, layers=0.02):
        """a headcloth or hat from a downloaded model: fitted on (fit: the model's points -> metres on the
        figure standing easy), pressed clear of what's under it, its shape's fine folds baked to bumps"""
        fig = self.figs[sex]
        z = dict(np.load(os.path.join(self.sketchfab, uid, "mesh.npz")))
        b = z["v"]
        v = np.stack([b[:, 0], b[:, 2], -b[:, 1]], 1)
        P0 = fit(v)
        F, U = [], []
        for q, s in zip(z["f"], z["start"]):
            q = q[q >= 0]
            u = z["uv"][s: s + len(q)]
            if pick and not pick(u.mean(0) * [1, -1] + [0, 1], P0[q].mean(0), z["lab"][q[0]]):
                continue
            if len({tuple(np.round(P0[i], 5)) for i in q}) < 3:
                continue
            F.append(q.tolist())
            U.append(u * [1, -1] + [0, 1])
        used = np.unique(np.concatenate(F))
        # (the model's file splits points at its uv seams: joined again for pressing it into place)
        place = parts.weld(P0)
        first = np.unique(place[used], return_index=True)
        joint = P0[used][first[1]]
        where = np.full(place.max() + 1, -1)
        where[first[0]] = np.arange(len(first[0]))
        FJ = [[int(where[place[i]]) for i in q] for q in F]
        # (some files hold every face several times over, back to back)
        once, keep_ = set(), []
        for k, q in enumerate(FJ):
            if len(set(q)) == len(q) and frozenset(q) not in once:
                once.add(frozenset(q))
                keep_.append(k)
        FJ, U = [FJ[k] for k in keep_], [U[k] for k in keep_]
        M = cloth.neighbours(len(joint), FJ)
        if avoid:
            trees = [parts.tree(*self.surface(a)) for a in avoid]
            hold = keep(joint) if keep else None
            for t in trees:
                joint = parts.push_out(joint, t, gap, M, hold)
        if settle:
            joint = settle(joint, FJ, M)
        old = np.concatenate([np.concatenate([u[[0, k, k + 1]] for k in range(1, len(u) - 1)]) for u in U])
        if flat:
            # laid out afresh in two halves, cut down the back: its own layout is in too many pieces to
            # thin out along (or overlaps itself)
            side = [("l" if joint[q][:, 0].mean() > 0 else "r") + (cut(joint[q].mean(0)) if cut else "") for q in FJ]
            U = [np.stack([u[:, 0], 1 - u[:, 1]], 1) for u in robes.unwrap(joint, FJ, side)]
        # Which way is out: away from the body under it. A layer lying close under another is never seen
        # and only fights with it: left out.
        c_ = np.array([joint[q].mean(0) for q in FJ])
        under_ = [parts.tree(*self.surface(x)) for x in (avoid or ("body_" + sex,))]
        away = np.zeros_like(c_)
        for i, p_ in enumerate(c_):
            best = None
            for t in under_:
                h = t.find_nearest(p_.tolist(), 0.6)
                if h[0] is not None and (best is None or h[3] < best[1]):
                    best = (np.array(p_) - np.array(h[0]), h[3], np.array(h[1]))
            if best:
                away[i] = best[0] / best[1] if best[1] > 0.004 and np.dot(best[0], best[2]) > 0 else best[2]
        turn = cloth.wind(joint, FJ, away)
        FJ, U = [q[::-1] if t else q for q, t in zip(FJ, turn)], [u[::-1] if t else u for u, t in zip(U, turn)]
        all_ = parts.tree(joint, FJ)
        seen_ = np.array([all_.ray_cast((p_ + d_ * 0.0015).tolist(), d_.tolist(), layers)[3] is None for p_, d_ in zip(c_, away)])
        # (as whole patches: a face here and there left out would only make holes)
        near_ = cloth.neighbours(len(joint), FJ)
        up, many = np.zeros(len(joint)), np.zeros(len(joint))
        for q, k_ in zip(FJ, seen_):
            up[q] += k_
            many[q] += 1
        up = up / np.maximum(many, 1)
        for _ in range(10):
            up = up + 0.7 * (near_ @ up - up)
        keep_ = [k for k, q in enumerate(FJ) if up[q].mean() > 0.42] if layers else list(range(len(FJ)))
        lab_ = components(len(joint), [FJ[k] for k in keep_])
        size_ = np.bincount(lab_[[FJ[k][0] for k in keep_]], minlength=lab_.max() + 1)
        keep_ = [k for k in keep_ if size_[lab_[FJ[k][0]]] > len(FJ) * 0.004]
        self.say("    layers left out:", len(FJ) - len(keep_), "of", len(FJ))
        FJ, U = [FJ[k] for k in keep_], [U[k] for k in keep_]
        W = weights(joint)
        P = Part(name, sex, fig.st.rest(joint, W, fig.easy_mats), FJ, U, W, slot, name, pose=joint)
        out_ = np.zeros_like(joint)
        for q, k in zip(FJ, keep_):
            out_[q] += away[k]
        out_ = out_[P.src]
        # folds and all: shading of the fine mesh, against the thinned one's
        fine_n = P.shade(P.tris)
        # (shade as it's seen from outside, also where the cloth is folded back)
        side_ = np.where((fine_n * out_).sum(1, keepdims=True) < 0, -1.0, 1.0)
        sky = parts.occlusion(P.pose, fine_n * side_, [parts.tree(P.pose, P.tris)], reach=0.05, rays=14)
        P.thin(lods, weights=(0.25, 0.25, 0.25), errors=(0.03, 0.12, 0.6))
        low = P.shade(P.lods[0])
        xy, on = bake.normal_map(size, (P.pose, fine_n, P.uv, P.tris), (P.pose, low, P.uv, P.lods[0]), bumps)
        P.set_normals(low, fig.easy_mats)
        sh, _ = bake.raster(P.uv, P.tris, size, sky[:, None])
        img = [i for i in glob.glob(os.path.join(self.sketchfab, uid, "*.png"))]
        photo = bake.load(img[0]) if img else None
        if photo is not None:
            # its picture, moved to the new layout
            new = np.concatenate([np.concatenate([u[[0, k, k + 1]] for k in range(1, len(u) - 1)]) for u in U])
            at, _ = bake.raster(new, np.arange(len(new)).reshape(-1, 3), size, old)
            hh, ww = photo.shape[:2]
            at = at % 1.0
            photo = np.stack([ndimage.map_coordinates(photo[..., k], [at[..., 1] * hh - 0.5, at[..., 0] * ww - 0.5], order=1, mode="nearest") for k in range(3)], -1)
        if colour is not None:
            pic = colour(photo, on)
        else:
            pic = np.full(size[::-1] + (3,), bake.NEUTRAL)
        pic = bake.srgb(np.clip(pic * np.clip(ao[0] + ao[1] * sh, 0, 1), 0, 1))
        mk = mask(photo, on) if mask else None
        P.bound = True
        self.say("   ", name, len(P.tris), "->", [len(l) for l in P.lods])
        return Made(P, name, size, bake.fill(pic, on), bake.fill(bake.encode_normal(xy), on), None if mk is None else bake.fill(mk, on))

    def shaped(self, name, sex, v, f, uv, W, slot, size, lods, colour=None, height=None, mask=None, bound=True, metres=0.3, ao=(0.5, 0.5), flags=0):
        """a piece modelled here outright: points as it stands easy, faces, uv per corner (v down)"""
        fig = self.figs[sex]
        rest = fig.st.rest(v, W, fig.easy_mats)
        P = Part(name, sex, rest, f, uv, W, slot, name, pose=v, flags=flags)
        n = P.shade(P.tris)
        P.set_normals(n, fig.easy_mats)
        sky = parts.occlusion(P.pose, n, [parts.tree(P.pose, P.tris)], reach=0.06, rays=16)
        P.thin(lods, errors=(0.005, 0.05, 0.3))
        P.bound = bound
        sh, at, on = bake.raster(P.uv, P.tris, size, sky[:, None], P.pose)
        c = np.full(size[::-1], bake.NEUTRAL) if colour is None else bake.NEUTRAL * colour(at)
        c = bake.srgb(np.clip(c * np.clip(ao[0] + ao[1] * sh[..., 0], 0, 1), 0, 1))[..., None] * np.ones(3)
        nm = bake.encode_normal(bake.slope(np.where(on, height(at), 0), metres, size)) if height else None
        mk = mask(at) if mask else None
        return Made(P, name, size, bake.fill(c, on), None if nm is None else bake.fill(nm, on), None if mk is None else bake.fill(mk, on))

    def resurfaced(self, name, sex, uid, fit, slot, size, lods, weights, head, foot, pick=None, avoid=(), gap=0.006, settle=None, mask=None, ao=(0.45, 0.55),
                   rows=112, cols=140, jump=0.045):
        """A headcloth made of a downloaded model's *outside*: a clean single sheet, by looking in at the
        model from all round (over the crown, then down round the neck and shoulders) and laying a grid on
        the first cloth met. Models fold cloth over itself, layer on layer; only the outer one is seen.
        head: (middle of the head: y, z), foot: (y the cloth ends above, z of the body's middle)"""
        fig = self.figs[sex]
        z = dict(np.load(os.path.join(self.sketchfab, uid, "mesh.npz")))
        b = z["v"]
        P0 = fit(np.stack([b[:, 0], b[:, 2], -b[:, 1]], 1))
        tri, tuv = [], []
        for q, s in zip(z["f"], z["start"]):
            q = q[q >= 0]
            u = z["uv"][s: s + len(q)]
            for k in range(1, len(q) - 1):
                tri.append((q[0], q[k], q[k + 1]))
                tuv.append(u[[0, k, k + 1]])
        tri, tuv = np.array(tri), np.array(tuv)
        t = parts.tree(P0, tri)
        img = bake.load([i for i in glob.glob(os.path.join(self.sketchfab, uid, "*.png"))][0])
        hy, hz = head
        fy, fz = foot
        crown = 0.105 * np.pi / 2
        long_ = crown + hy - fy

        def look(u, v):
            """the model at a place of the sheet (u round, 0 and 1 at the back; v from the crown down)"""
            a = (u - 0.5) * 2 * np.pi
            d = v * long_
            if d < crown:
                e = (1 - d / crown) * np.pi / 2
                o, w_ = np.array([0, hy, hz]), np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])
            else:
                y = hy - (d - crown)
                # (from above over the shoulders, where the cloth lies nearly flat, most of all at the sides)
                y_ = y - hy + 1.672
                e = 0.8 * smoothstep(1.66, 1.42, y_) * smoothstep(1.10, 1.36, y_) * (0.3 + 0.7 * abs(np.sin(a)))
                o, w_ = np.array([0, y, hz + (fz - hz) * smoothstep(hy - 0.08, hy - 0.26, y)]), np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])
            r = 0.55
            for _ in range(4):
                h = t.ray_cast((o + w_ * r).tolist(), (-w_).tolist(), r)
                if h[0] is None:
                    return None
                p, i = np.array(h[0]), h[2]
                A, B, C = P0[tri[i]]
                e0, e1, e2 = B - A, C - A, p - A
                d00, d01, d11, d20, d21 = e0 @ e0, e0 @ e1, e1 @ e1, e2 @ e0, e2 @ e1
                den = d00 * d11 - d01 * d01
                b1, b2 = ((d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den) if abs(den) > 1e-16 else (0.3, 0.3)
                uv = (1 - b1 - b2) * tuv[i][0] + b1 * tuv[i][1] + b2 * tuv[i][2]
                if pick is None or pick(uv * [1, -1] + [0, 1], p, 0):
                    n = np.array(h[1])
                    return p, uv, n if n @ w_ > 0 else -n
                r = float((p - o) @ w_) - 0.002  # (past the cord round the head, to the cloth under it)
            return None

        grid = np.full((rows + 1, cols + 1, 3), np.nan)
        for r in range(rows + 1):
            for c in range(cols + 1):
                h = look(c / cols, r / rows)
                if h:
                    grid[r, c] = h[0]
        # where the cord round the head hid it: from the cloth above to the cloth below
        for c in range(cols + 1):
            good_ = np.nonzero(~np.isnan(grid[:, c, 0]))[0]
            for a_, b_ in zip(good_[:-1], good_[1:]):
                if 1 < b_ - a_ <= 13 and a_ < rows * 0.45:
                    for r in range(a_ + 1, b_):
                        f_ = (r - a_) / (b_ - a_)
                        grid[r, c] = grid[a_, c] * (1 - f_) + grid[b_, c] * f_
        # (small holes: from the cloth round them)
        for _ in range(3):
            bad = np.isnan(grid[..., 0])
            near = np.zeros(bad.shape)
            for sh in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                near += ~np.roll(bad, sh, (0, 1))
            fillable = bad & (near >= 3)
            for r, c in zip(*np.nonzero(fillable)):
                if 0 < r < rows and 0 < c < cols:
                    grid[r, c] = np.nanmean([grid[r - 1, c], grid[r + 1, c], grid[r, c - 1], grid[r, c + 1]], 0)
        grid[:, cols] = grid[:, 0]
        id_ = np.full(grid.shape[:2], -1)
        ok = ~np.isnan(grid[..., 0])
        id_[ok] = np.arange(ok.sum())
        joint = grid[ok]
        FJ, U = [], []
        for r in range(rows):
            for c in range(cols):
                k = [(r, c), (r + 1, c), (r + 1, c + 1), (r, c + 1)]
                q = [id_[x] for x in k]
                if min(q) < 0:
                    continue
                V = joint[q]
                if np.linalg.norm(V - np.roll(V, -1, 0), axis=1).max() > jump * (2.2 if r < rows * 0.2 else 1):
                    continue  # one fold's edge and the cloth far behind it
                FJ.append([int(i) for i in q])
                U.append(np.array([[x[1] / cols, x[0] / rows] for x in k]))
        # joined round the back, and only the big pieces
        place = parts.weld(joint)
        first = np.unique(place, return_index=True)[1]
        FJ = [[int(place[i]) for i in q] for q in FJ]
        joint = joint[first]
        good = [k for k, q in enumerate(FJ) if len(set(q)) == 4 or len(set(q)) == 3]
        FJ, U = [FJ[k] for k in good], [U[k] for k in good]
        lab = components(len(joint), FJ)
        sizes = np.bincount(lab[[q[0] for q in FJ]], minlength=lab.max() + 1)
        good = [k for k, q in enumerate(FJ) if sizes[lab[q[0]]] > 60]
        FJ, U = [FJ[k] for k in good], [U[k] for k in good]
        M = cloth.neighbours(len(joint), FJ)
        # the cut edges are steps of the grid: drawn along smoothly
        for L_ in cloth.loops([q for q in FJ if len(set(q)) == 4]):
            L_ = np.array(L_)
            # (and round the face more so: it's a hem, drawn close)
            for _ in range(40 if abs(joint[L_, 1].mean() - hy) < 0.12 else 8):
                joint[L_] += 0.5 * ((joint[np.roll(L_, 1)] + joint[np.roll(L_, -1)]) / 2 - joint[L_])
        fine = joint.copy()
        joint = cloth.smooth(joint, M, 2, 0.4)
        for a_ in avoid:
            joint = parts.push_out(joint, parts.tree(*self.surface(a_)), gap, M, wide=4, spread=10, close=4)
        if settle:
            joint = settle(joint, FJ, M)
        W = weights(joint)
        P = Part(name, sex, fig.st.rest(joint, W, fig.easy_mats), FJ, U, W, slot, name, pose=joint)
        P.thin(lods, weights=(0.25, 0.25, 0.25), errors=(0.03, 0.12, 0.6))
        low = P.shade(P.lods[0])
        P.set_normals(low, fig.easy_mats)
        n_ = P.shade(P.tris)
        sky = parts.occlusion(P.pose, n_, [parts.tree(P.pose, P.tris)], reach=0.05, rays=16)
        # the picture and the finest folds: the model itself, looked at once a texel
        w_, h_ = size
        old, bump = np.zeros((h_, w_, 2)), np.zeros((h_, w_, 3))
        on = np.zeros((h_, w_), bool)
        for y in range(h_):
            for x in range(w_):
                h = look((x + 0.5) / w_, (y + 0.5) / h_)
                if h:
                    old[y, x], bump[y, x], on[y, x] = h[1], h[2], True
        T_, B_ = bake.tangents(P.pose, P.uv, P.lods[0])
        k3 = len(P.lods[0])
        nc, tt, bb, m2 = bake.raster(P.uv[P.lods[0]].reshape(-1, 2), np.arange(3 * k3).reshape(-1, 3), size, low[P.lods[0]].reshape(-1, 3), np.repeat(T_, 3, 0), np.repeat(B_, 3, 0))
        nc = bake.unit(nc)
        tt = bake.unit(tt - nc * (tt * nc).sum(-1, keepdims=True))
        bb = bake.unit(bb - nc * (bb * nc).sum(-1, keepdims=True))
        zz = np.maximum(0.45, (bump * nc).sum(-1))
        xy = np.stack([(bump * tt).sum(-1) / zz, (bump * bb).sum(-1) / zz], -1)
        both = on & m2
        xy = np.where(both[..., None], np.clip(xy, -0.8, 0.8), 0)
        # (what laying it on this body turned is no fold: only the fine part is kept)
        xy = np.stack([(xy[..., k] - ndimage.gaussian_filter(xy[..., k], 14)) for k in range(2)], -1)
        xy = np.stack([ndimage.gaussian_filter(xy[..., k], 0.8) for k in range(2)], -1) * 0.8
        hh, ww = img.shape[:2]
        o2 = old % 1.0
        photo = np.stack([ndimage.map_coordinates(img[..., k], [(1 - o2[..., 1]) * hh - 0.5, o2[..., 0] * ww - 0.5], order=1, mode="nearest") for k in range(3)], -1)
        photo = bake.fill(photo, on)
        sh, m3 = bake.raster(P.uv, P.tris, size, sky[:, None])
        c = np.full((h_, w_, 1), bake.NEUTRAL) * np.clip(ao[0] + ao[1] * bake.fill(sh, m3), 0, 1)
        self.say("   ", name, len(P.tris), "->", [len(l) for l in P.lods])
        P.bound = True
        return Made(P, name, size, bake.srgb(np.clip(c, 0, 1)) * np.ones(3), bake.encode_normal(xy), mask(photo, on) if mask else None)

    def surface(self, name):
        """the outside of something already made (points as it stands easy, faces), to keep cloth off it"""
        if name.startswith("body_"):
            fig = self.figs[name[-1]]
            return fig.easy[:figure.BODY], fig.faces
        P = self.finished(name).part
        return P.pose, P.lods[0]

    def finished(self, name):
        import pickle
        if name not in self.memo:
            self.memo[name] = pickle.load(open(os.path.join(self.cache, name + ".pkl"), "rb"))
        return self.memo[name]

    def recipes(self):
        import outfits
        return outfits.recipes(self)


def body_nearest(tree, body, faces_, p):
    """the point of the body nearest a place"""
    q, _, i, _ = tree.find_nearest(p.tolist())
    c = list(faces_[i])
    return c[int(np.argmin(np.linalg.norm(body[c] - np.array(q), axis=1)))]


def cloth_even(x, k):
    """rows of k values round a ring, evened out round it"""
    y = x.reshape(-1, k, x.shape[1])
    return ndimage.gaussian_filter1d(y, 3, axis=1, mode="wrap").reshape(-1, x.shape[1])


def room(u, w, h, n=512, margin=0.006):
    """a corner of the picture (0..1) with nothing of the garment in it, w by h"""
    from PIL import Image, ImageDraw
    im = Image.new("L", (n, n), 0)
    d = ImageDraw.Draw(im)
    for q in u:
        d.polygon([(float(a) * n, float(b) * n) for a, b in q], fill=255, outline=255)
    full = np.asarray(im) > 0
    W, H = int(np.ceil((w + 2 * margin) * n)), int(np.ceil((h + 2 * margin) * n))
    s = np.pad(np.cumsum(np.cumsum(full, 0), 1), ((1, 0), (1, 0)))
    free = s[H:, W:] - s[:-H, W:] - s[H:, :-W] + s[:-H, :-W]
    y, x = np.unravel_index(np.argmin(free), free.shape)
    assert free[y, x] == 0, f"no room for {w:.2f} by {h:.2f} in the picture ({free[y, x]} of {W * H} taken)"
    return x / n + margin, y / n + margin


def fig_arm(fig, w):
    """how much each point goes with an arm"""
    return w[:, [i for i, n in enumerate(fig.skel.names) if n.startswith(("upperarm", "lowerarm", "hand"))]].sum(1)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def components(n, faces):
    import scipy.sparse as sp
    import scipy.sparse.csgraph as cg
    e = np.array([(a, b) for q in faces for a, b in zip(q, q[1:] + q[:1])])
    return cg.connected_components(sp.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False)[1]


def split_slots(P, tri_slot):
    """give each triangle's points its slot, splitting points where two meet"""
    seen, src, tris, slot = {}, [], [], []
    for t, s in zip(P.tris, tri_slot):
        q = []
        for i in t:
            k = (int(i), int(s))
            j = seen.get(k)
            if j is None:
                j = seen[k] = len(src)
                src.append(int(i))
                slot.append(int(s))
            q.append(j)
        tris.append(q)
    s = np.array(src)
    for k in ("p", "uv", "W", "flags", "pose", "n", "place", "src"):
        setattr(P, k, getattr(P, k)[s])
    P.moves = {k: v[s] for k, v in P.moves.items()}
    P.slot = np.array(slot)
    P.tris = np.array(tris)
    return P
