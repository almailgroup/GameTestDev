"""What people are made of: every piece's recipe. Each makes a Part (parts.py) and its pictures."""
import glob
import os
import numpy as np
from scipy import ndimage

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
FACE_SIZE, MASK_SIZE, SKIN_SIZE = (320, 592), (240, 440), (304, 400)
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


class Wardrobe:
    def __init__(self, mpfb, packs, sketchfab, rig_json, cache, say):
        self.packs, self.sketchfab, self.cache, self.say = packs, sketchfab, cache, say
        self.figs, self.poses = figure.load(os.path.join(mpfb, "data"), rig_json)
        self.base = self.figs["m"].base
        self.memo = {}

    def clothes(self, name):
        f = glob.glob(os.path.join(self.packs, "*", "*", name, "*.mhclo"))
        if not f:
            raise FileNotFoundError(name)
        return mh.Clothes(f[0])

    def system(self, *p):
        return os.path.join(self.packs, SYSTEM, *p)

    # ---------------------------------------------------------------- skin

    def skin(self, sex):
        """head, neck, hands, feet and the rest of the body; what clothes cover is left out person by person"""
        fig = self.figs[sex]
        base = self.base
        keep, uvs, face = [], [], []
        for q in base.group_faces("body"):
            uv = base.vt[[c[1] for c in q]] * [1, -1] + [0, 1]
            lo, hi = uv.min(0), uv.max(0)
            if (hi[0] < 0.16 and lo[1] > 0.35 and hi[1] < 0.47) or (lo[0] > 0.75 and lo[1] > 0.855):
                continue  # inside the eye sockets and the mouth
            # (the left arm's piece reaches in beside it)
            f = lo[0] > 0.634 and hi[1] < 0.862 and fig.neck[[c[0] for c in q]].mean() > 0.3
            keep.append([c[0] for c in q])
            uvs.append(faces.crop_uv(uv, faces.FACE if f else faces.BODYSKIN) + ([0, 0] if f else [2, 0]))
            face.append(f)
        n = len(fig.rest)
        P = Part(f"skin_{sex}", sex, fig.rest, keep, uvs, fig.w, SKIN, "skin", pose=fig.easy,
                 moves={k: fig.shape[k]["rest"] - fig.rest for k in fig.shape})
        on_face = P.uv[:, 0] < 1.5
        P.uv[~on_face, 0] -= 2
        P.flags = np.where(on_face, FLAG_FACE, 0)
        # which part of the body each triangle is, thinned on its own (joined along unthinned edges)
        hand, neck, y = fig.hand[P.src], fig.neck[P.src], fig.st.v[P.src, 1]
        region = np.where(neck > 0.5, 0, np.where(hand > 0.5, 1, np.where(y < 0.13, 2, 3)))
        tr = region[P.tris].max(1)
        nrm = P.shade(P.tris)
        P.set_normals(nrm, fig.easy_mats)
        lods = [[], [], []]
        goal = {0: (2900, 1100, 290), 1: (1250, 320, 56), 2: (760, 200, 48), 3: (2200, 760, 230)}
        for r in range(4):
            t = P.tris[tr == r]
            others = np.unique(P.place[P.tris[tr != r]])
            lock = np.isin(P.place, others)
            idx = t
            for k in range(3):
                idx = parts.simplify(P.pose, idx, nrm, goal[r][k], (0.01, 0.04, 0.2)[k], lock if k < 2 else None, (0.6, 0.6, 0.6))
                lods[k].append(idx)
        P.lods = [np.concatenate(l) for l in lods]
        self.say("  skin", [len(l) for l in P.lods], [[len(x) for x in l] for l in lods])
        P.faces12 = [m[P.src] for m in faces.face_moves(fig)]
        # the pictures
        return P, on_face

    def skin_made(self, sex):
        fig = self.figs[sex]
        P, on_face = self.skin(sex)
        nrm = P.shade(P.tris)
        F = P.tris[on_face[P.tris].all(1)]
        half = lambda x: bake.Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)).resize(MASK_SIZE, bake.Image.LANCZOS)
        B = P.tris[~on_face[P.tris].any(1)]
        stand = fig.st.v[P.src]
        body = parts.tree(fig.easy[:figure.BODY], fig.faces)
        ao = parts.occlusion(P.pose, nrm, [body], reach=0.10)
        pos, nor, sh, on = bake.raster(P.uv, F, FACE_SIZE, stand, nrm, ao[:, None])
        nor = bake.unit(nor)
        photos = [bake.load(self.system("skins", s), FACE_SIZE, faces.FACE) for s in faces.SKINS[sex]]
        brow = {"m": ("eyebrow012", "eyebrow009"), "f": ("eyebrow005", "eyebrow010")}[sex]
        M = faces.paint_masks(fig, pos, nor, on, photos[0], [self.system("eyebrows", e, e + ".mhclo") for e in brow], self.eyelids(P, F, stand, faces.landmarks(fig)["eye"]))
        fill = lambda x: bake.fill(x, on)
        shade = np.clip(0.45 + 0.55 * sh, 0, 1)
        # each face is made neutral by its own cheeks and forehead; towards the neck, where it meets the
        # rest of the skin, it is brought to exactly neutral, so one skin colour runs on from face to hands
        rim = np.isin(P.place, np.intersect1d(np.unique(P.place[on_face]), np.unique(P.place[~on_face])))
        seam = np.ones(on.shape, bool)
        for u in (P.uv[rim & on_face] * FACE_SIZE).astype(int):
            seam[np.clip(u[1], 0, FACE_SIZE[1] - 1), np.clip(u[0], 0, FACE_SIZE[0] - 1)] = False
        far = ndimage.distance_transform_edt(seam)
        by = np.exp(-(far / 34.0) ** 2)[..., None]
        L = faces.landmarks(fig)
        cheeks = on & (pos[..., 2] > L["front"] - 0.07) & (pos[..., 1] > L["chin"]) & (pos[..., 1] < L["eye"] + 0.045)
        soft = ndimage.gaussian_filter(on.astype(float), 12)
        tiles = []
        for p in photos:
            lin = bake.linear(p.astype(float))
            c = lin / np.median(lin[cheeks], 0)
            near = np.stack([ndimage.gaussian_filter(np.where(on, c[..., k], 0), 12) / np.maximum(1e-3, soft) for k in range(3)], -1)
            c = np.clip(c / (1 - by + by * near) * bake.NEUTRAL, 0, 1) * shade
            tiles.append(fill(bake.srgb(c)))
        small = lambda *c: np.asarray(half(fill(np.stack(c, -1))), np.float32) / 255
        masks = small(M["brows"][0], M["scalp"], M["beard"])
        second = small(M["brows"][1], M["lips"], M["tache"])
        # pores and wrinkles, from the photo's own light and dark
        g = bake.linear(photos[1].astype(float)) @ [0.3, 0.6, 0.1]
        g = np.where(on, g, np.median(g[on]))
        d = g / ndimage.gaussian_filter(g, 6) - 1
        bump = bake.slope(np.clip(d, -0.25, 0.25) * 0.0022, 0.42, FACE_SIZE)
        normal = fill(bake.encode_normal(bump))
        # the rest of the skin: hands and feet from the photo; what's always under clothes left plain
        ph = bake.load(self.system("skins", faces.SKINS[sex][0]), SKIN_SIZE, faces.BODYSKIN)
        ys, sh2, on2 = bake.raster(P.uv, B, SKIN_SIZE, stand[:, 1:2], ao[:, None])
        # (evened out: its hands are photographed paler than its arms)
        lin = bake.linear(ph.astype(float))
        around = lambda x: ndimage.gaussian_filter(np.where(on2, x, 0), 9) / np.maximum(1e-3, ndimage.gaussian_filter(on2.astype(float), 9))
        c = np.clip(np.stack([lin[..., k] / around(lin[..., k]) for k in range(3)], -1), 0.4, 1.5) * bake.NEUTRAL
        arm = bake.raster(P.uv, B, SKIN_SIZE, fig.arm[P.src][:, None])[0][..., 0]
        plain = np.clip((ys[..., 0] - 0.45) / 0.1, 0, 1) * np.clip(1 - arm * 2, 0, 1)
        plain = ndimage.gaussian_filter(np.where(on2, plain, 0), 3)[..., None]
        c = c * (1 - plain) + bake.NEUTRAL * plain
        c = bake.fill(bake.srgb(c * np.clip(0.4 + 0.6 * sh2, 0, 1)), on2)
        # how much hair grows at each point (for its thickness)
        at = lambda m: ndimage.map_coordinates(fill(m), [P.uv[:, 1] * FACE_SIZE[1] - 0.5, P.uv[:, 0] * FACE_SIZE[0] - 0.5], order=1, mode="nearest") * on_face
        blur = lambda m, s: ndimage.gaussian_filter(m, s)
        P.paint = np.stack([at(blur(M["scalp"], 6)), at(blur(M["beard"], 5)), at(blur(M["tache"], 3))], 1)
        P.compact_faces = True
        return Made(P, "skin", SKIN_SIZE, c, None, None, dict(faces=tiles, masks=masks, second=second, face_normal=normal))

    @staticmethod
    def eyelids(P, tris, at, y):
        """the points round the eyes' openings: the skin's open edges at the eyes"""
        e, back = {}, P.place
        for t in back[tris]:
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                e[(min(a, b), max(a, b))] = e.get((min(a, b), max(a, b)), 0) + 1
        ends = np.unique([k for k, n in e.items() if n == 1])
        one = {p: i for i, p in enumerate(back)}
        q = at[[one[p] for p in ends]]
        return q[(np.abs(q[:, 1] - y) < 0.018) & (np.abs(np.abs(q[:, 0]) - 0.031) < 0.022)]

    def eyes(self, sex):
        fig = self.figs[sex]
        c = mh.Clothes(self.system("eyes", "low-poly", "low-poly.mhclo"))
        r, w, mv = fig.wear(c)
        w[:] = 0
        w[:, fig.bone("Head")] = 1
        r = fig.st.rest(c.fit(fig.body_dm) * fig.st.scale + fig.st.shift, w)
        mv = {k: s["st"].rest(c.fit(s["dm"]) * s["st"].scale + s["st"].shift, w) - r for k, s in fig.shape.items()}
        P = Part(f"eyes_{sex}", sex, r, [[q[0] for q in f] for f in c.faces], [c.vt[[q[1] for q in f]] * [1, -1] + [0, 1] for f in c.faces],
                 w, RAW, "eyes", pose=rig.skin(r, w, fig.easy_mats), moves=mv)
        P.set_normals(P.shade(P.tris), fig.easy_mats)
        P.thin((172, 90, 24), errors=(0.01, 0.2, 0.9))
        P.faces12 = []
        for name, sl, tg in faces.FACES:
            dm = fig.human(**(sl or {}), extra=list(tg))
            v = fig.variant(dm)["st"]
            P.faces12.append((v.rest(c.fit(dm) * v.scale + v.shift, w) - r)[P.src])
        # (they sit in shade: a little lighter than photographed, or people have black holes for eyes)
        im = bake.srgb(np.clip(bake.linear(bake.load(self.system("eyes", "materials", "brown_eye.png"), (128, 128)).astype(float)) * 1.5, 0, 0.95))
        # (the photograph's brown is a red one)
        red = np.clip((im[..., 0] - im[..., 2] - 0.10) / 0.12, 0, 1)[..., None]
        im = im * (1 - red) + red * np.clip(im[..., :1] * [0.78, 0.50, 0.32] + 0.02, 0, 1)
        return Made(P, "eyes", (128, 128), im)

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
        return Made(P, tile or name, size, bake.fill(pic, on), nm, None if mk is None else bake.fill(mk, on))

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
            k = [W.shape[1]] + [3] * 4 + [T.shape[1]]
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
            z0, r0 = neckline
            top = (T[:, 0] < 0.02) & (o[:, 1] > 1.40)
            r_ = np.hypot(o[:, 0], o[:, 2] - z0)
            keep_ = [k for k, q in enumerate(f) if not (top[q] & (r_[q] < r0 - 0.003)).any()]
            f, u = [f[k] for k in keep_], [u[k] for k in keep_]
            for loop_ in cloth.loops([list(q) for q in f]):
                L_ = np.array(loop_)
                if top[L_].mean() > 0.9:
                    k_ = np.clip(r0 / np.maximum(r_[L_], 1e-3), 0.8, 1.2)
                    o[L_, 0] *= k_
                    o[L_, 2] = z0 + (o[L_, 2] - z0) * k_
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
        mv = {k: cloth.smooth(m, M, 8, 0.6) for k, m in zip(("heavy", "thin", "muscle"), mv)}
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
        return Made(P, tile or name, size, bake.fill(pic, on), nm, mk, dict(cards=cards))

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
