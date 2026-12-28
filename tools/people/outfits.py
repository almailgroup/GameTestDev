"""Every piece of clothing and headwear, and how it is cut, fitted, coloured and painted."""
import os
import numpy as np
from scipy import ndimage

import bake
import carry
import cloth
import cuts
import ease
import faces
import gulf
import gulfmen
import hats
import figure
import fit
import headcloth
import sandals
import shoes
import specs
import parts
from scipy.spatial import cKDTree

import rig
import robes
import tailor
import work
from parts import FLAG_SKIRT, GEAR, HAIR, HEAD, LOW, OVER, Part, RAW, SHOE, TOP, TRIM

step = robes.smoothstep

# whose work each piece is made from (written into the files, and checked against CREDITS.md);
# what isn't here is cut and modelled in this folder
MADE_FROM = {
    **{n: "the MakeHuman team" for n in (
        "skin_m", "skin_f", "eyes_m", "eyes_f", "jeans_m", "jeans_f", "tshirt_m", "tshirt_f", "shirt_m", "blouse_f", "coverall_m", "shoes_m", "shirt_m_short", "tshirt_m_fit")},
    "polo_m": "Namuhekam", "sweater_m": "Margaret Toigo", "suit_m": "Margaret Toigo", "flats_f": "Margaret Toigo",
    **{n: "the MakeHuman team" for n in ("sweatshirt_m", "collar_m", "track_m", "jacket_m")},
    **{n: "Elvaerwyn" for n in ("trousers_m", "joggers_m", "shirt_m_tucked", "shirt_m_open")},
    "oxford_m": "Mindfront", "loafers_m": "Mindfront", "monk_m": "Mindfront", "loafers_f": "Mindfront", "flats_f_strap": "Margaret Toigo", "sneakers_m_slip": "punkduck",
    "coverall_m_tape": "the MakeHuman team", "rider_m": "the MakeHuman team", "chef_m": "the MakeHuman team", "scrubs_m": "the MakeHuman team", "station_m": "Namuhekam", "guard_m": "Elvaerwyn", "scrubs_f": "janexx",
    "jeans_m_loose": "punkduck", "polo_m_tucked": "Namuhekam", "cardigan_f": "Mindfront",
    "chinos_m": "Mindfront", "tunic_f": "janexx", "sneakers_m": "punkduck", "sneakers_f": "punkduck",
    "hijab_b": "witmerad",
}
# on what terms: only these two may ship (mh.licence reads what each file says of itself and stops the build at anything else)
CREDIT = ("Elvaerwyn", "Mindfront", "janexx", "punkduck", "witmerad")
LICENCE = {n: "CC BY" if by in CREDIT else "CC0" for n, by in MADE_FROM.items()}
# a headscarf's model, on Sketchfab: witmerad's "hijab 2.2"
MODELS = ("73d96cfb751d4ad9a8decae6082c1a07",)


def line(x, at, width):
    """1 on a line, 0 away from it"""
    return np.exp(-(((x - at) / width) ** 2))


def recipes(w):
    from wardrobe import Made  # noqa: F401  (kept for unpickling)
    m, f = w.figs["m"], w.figs["f"]
    out = [("skin_m", lambda: w.skin_made("m")), ("skin_f", lambda: w.skin_made("f")),
           ("eyes_m", lambda: w.eyes("m")), ("eyes_f", lambda: w.eyes("f"))]
    add = lambda name, fn: out.append((name, fn))

    # ------------------------------------------------------------ the dishdasha
    # Kuwaiti cut: an upright band collar closed at the throat with a button, a short placket under it
    # with two more, one chest pocket on the left, straight cuffs, ankle length, cut straight and easy.
    def neckband(p, t, front, end, buttons, high):
        """how a stand collar and the placket under it are drawn: (colour, height)"""
        x, y = p[..., 0], p[..., 1]
        fr = (front > 0.5) & (t < 0.02)
        c, h = np.zeros(x.shape), np.zeros(x.shape)
        up = y - robes.collar_foot(p)
        neck = (t < 0.02) & (np.hypot(x, p[..., 2] - robes.NECK_Z(y)) < 0.10) & (y > 1.44)
        below = fr & (up < 0) & (y > end)
        # the placket: a double strip, a stitched edge each side, ending square
        h += step(0.0165, 0.0135, np.abs(x)) * step(end, end + 0.004, y) * (up < 0) * fr * 0.0011
        c -= 0.20 * line(np.abs(x), 0.0155, 0.0015) * below + 0.16 * line(y, end + 0.002, 0.0020) * (np.abs(x) < 0.016) * fr
        # the seam the band stands on, its top edge, and where one end laps over the other
        c -= 0.26 * line(up, 0.0005, 0.0017) * neck + 0.10 * line(up, high * 0.86 - 0.0045, 0.0009) * neck
        c -= 0.24 * line(x, 0.0125, 0.0012) * fr * (up > 0) * neck
        h += step(0.0125, 0.0105, x) * step(0.0, 0.002, up) * fr * neck * 0.0008
        # a button at the throat, and those down the placket
        for yb in buttons:
            r = np.hypot(x, (up - yb) if yb < 0.1 else (y - yb))
            c -= (0.34 * step(0.0056, 0.0046, r) - 0.20 * step(0.0036, 0.0026, r)) * fr
            h += step(0.0056, 0.0034, r) * 0.0014 * fr
        return c, h

    add("dishdasha", lambda: tailor.robe(w))

    # ------------------------------------------------------------ the abaya
    def abaya(name="abaya", size=(704, 704), **more):
        """the closed abaya; with `more`, the same in another cut (robes.Cut's own words)"""
        cut = robes.Cut(f, **{**dict(girth=(0.285, 0.235), hem=0.05, ease=(0.026, 0.030), sleeve=(0.026, 0.050), droop=0.035, neck_to=1.55, chest=1.40, loose=40), **more})

        def paint(p, t, front):
            x, y = p[..., 0], p[..., 1]
            c, h = np.ones(x.shape), np.zeros(x.shape)
            fr = (front > 0.5) & (t < 0.02)
            c -= 0.22 * line(x, 0.0, 0.0022) * fr
            h += step(-0.004, 0.004, x) * 0.0012 * fr
            c -= 0.12 * line(t, 0.93, 0.004)
            return c, h

        # embroidery at the cuffs and down the front edge, for the abayas that have it
        def mask(p, t, front):
            x, y = p[..., 0], p[..., 1]
            r = np.random.default_rng(8)
            n = ndimage.gaussian_filter(r.standard_normal(x.shape), 0.8)
            # (its edges over two of the picture's dots, and the thread's own unevenness slight: harder, it was a mosaic)
            n = np.clip(0.88 + 0.08 * ndimage.gaussian_filter(n, 0.7) / n.std(), 0.6, 1)
            band = step(0.950, 0.968, t) + step(0.019, 0.010, np.abs(x - 0.004)) * (front > 0.5) * (t < 0.02)
            return np.clip(band, 0, 1) * n

        return w.hung(name, "f", cut, OVER, size, pin=lambda v: np.clip((v[:, 1] - 1.47) / 0.03, 0, 1), paint=paint, mask=mask, bend=0.25, mass=0.3)

    add("abaya", abaya)
    # the wide abaya (a "butterfly" cut): fuller in the body, its sleeves deep and falling from the wrist
    add("abaya_wide", lambda: abaya("abaya_wide", (512, 512), girth=(0.36, 0.33), ease=(0.026, 0.050), sleeve=(0.036, 0.125), droop=0.075, loose=90))   # (the shoulders as the plain one: headscarves lie on both)

    # ------------------------------------------------------------ clothes from the packs
    # (tops come fitted like a skin: ease.loose has them hang from the chest and stand off the arms)
    add("jeans_m", lambda: w.worn("jeans_m", "m", "male_casualsuit06", LOW, (512, 400), (2600, 900, 260), pick=lambda uv, p, lo, hi: hi[1] < 1.13, tile="jeans",
                                  ao=(0.45, 0.55)))
    add("tshirt_m", lambda: w.sewn(ease.loose(w, w.worn("tshirt_m", "m", "male_casualsuit06", TOP, (512, 288), (2600, 900, 280), pick=lambda uv, p, lo, hi: hi[1] > 1.13, flat=1.0, ao=(1.0, 0.0)), amount=0.85)))
    add("jeans_f", lambda: w.worn("jeans_f", "f", "female_casualsuit01", LOW, (512, 400), (2400, 850, 260), pick=lambda uv, p, lo, hi: hi[1] < 1.13, tile="jeans_f",
                                  ao=(0.45, 0.55)))
    add("tshirt_f", lambda: w.sewn(ease.loose(w, w.worn("tshirt_f", "f", "female_casualsuit01", TOP, (512, 384), (2600, 900, 280), pick=lambda uv, p, lo, hi: hi[1] > 1.13, flat=1.0, ao=(1.0, 0.0)), amount=0.55), seed=2, folds=0.8))
    add("sneakers_m", lambda: w.worn("sneakers_m", "m", "punkduck_running_shoes_01", SHOE, (256, 256), (1500, 500, 130), tile="sneakers", ao=(0.5, 0.5)))
    add("sneakers_f", lambda: w.worn("sneakers_f", "f", "punkduck_running_shoes_01", SHOE, (256, 256), (1500, 500, 130), tile="sneakers", ao=(0.5, 0.5)))
    add("sandals_m", lambda: sandals.sandals(w))

    add("polo_m", lambda: w.sewn(ease.loose(w, w.worn("polo_m", "m", "namuhekam_male_polo_shirt", TOP, (400, 400), (3000, 1000, 300), flat=0.6, normal=beside("m", "namuhekam_male_polo_shirt", "Polo_Normal_OpenGL.png"), ao=(1.0, 0.0)), amount=0.75), neck=0, folds=0.8, seed=3))
    add("shirt_m", lambda: w.sewn(ease.loose(w, w.worn("shirt_m", "m", "male_casualsuit03", TOP, (448, 448), (3000, 1000, 300), pick=lambda uv, p, lo, hi: hi[1] > 1.13, flat=1.0, ao=(1.0, 0.0)), amount=0.8), neck=0, sleeve=0, folds=0.7, seed=4))
    # the same shirt and T-shirt in a second cut (their pictures are the first's: `tile`)
    def short(uv, p, lo, hi):
        """a shirt's sleeves cut off above the elbow"""
        if hi[1] <= 1.13:
            return False
        s_ = "_l" if p[0] > 0 else "_r"
        a_, b_ = carry.joint(m, "upperarm" + s_), carry.joint(m, "lowerarm" + s_)
        return abs(p[0]) < 0.19 or np.dot(p - a_, b_ - a_) / np.dot(b_ - a_, b_ - a_) < 0.66

    add("shirt_m_short", lambda: ease.loose(w, w.worn("shirt_m_short", "m", "male_casualsuit03", TOP, (448, 448), (2600, 900, 280), pick=short, flat=1.0, tile="shirt_m", ao=(1.0, 0.0)), amount=0.85, cuff=0.012))
    add("tshirt_m_fit", lambda: ease.loose(w, w.worn("tshirt_m_fit", "m", "male_casualsuit06", TOP, (512, 288), (2600, 900, 280), pick=lambda uv, p, lo, hi: hi[1] > 1.13, flat=1.0, tile="tshirt_m", ao=(1.0, 0.0)), amount=0.3, ease=0.003, arm=0.002, cuff=0.0))
    add("sweater_m", lambda: ease.loose(w, w.worn("sweater_m", "m", "toigo_fisherman_sweater", TOP, (400, 400), (3000, 1000, 300), flat=0.2, bump=0.8, ao=(1.0, 0.0)), amount=0.85, ease=0.009, arm=0.007))
    add("chinos_m", lambda: cuts.refit(w, w.worn("chinos_m", "m", "mindfront_male_trousers_2", LOW, (400, 400), (20000, 1000, 280), flat=0.5), 7))
    add("coverall_m", lambda: ease.loose(w, w.worn("coverall_m", "m", "male_casualsuit01", TOP, (448, 448), (4600, 1600, 440), flat=0.8, ao=(1.0, 0.0)), amount=0.6))
    add("shoes_m", lambda: w.worn("shoes_m", "m", "shoes03", SHOE, (192, 192), (1300, 420, 110), flat=0.3, wash=0.6))
    add("tunic_f", lambda: w.sewn(ease.loose(w, w.worn("tunic_f", "f", "janexx_old_female_sweater", TOP, (400, 400), (3000, 1000, 300), flat=1.0, ao=(1.0, 0.0)), amount=0.85, ease=0.008), neck=0, folds=0.6, seed=5))
    add("blouse_f", lambda: w.sewn(ease.loose(w, w.worn("blouse_f", "f", "female_elegantsuit01", TOP, (512, 512), (3000, 1000, 300), pick=lambda uv, p, lo, hi: hi[1] > 1.2, flat=1.0, tuck=1.06, ao=(1.0, 0.0)), amount=0.6, held=1.06), neck=0, sleeve=0, hem=0, folds=0.6, seed=6))
    add("flats_f", lambda: w.worn("flats_f", "f", "toigo_ballet_flats", SHOE, (128, 128), (1300, 420, 110), flat=0.7))

    def suit_slot(uv, rgb):
        g = bake.linear(rgb.astype(float)) @ [0.21, 0.72, 0.07]
        if rgb[0] > 0.45 and rgb[1] < 0.55 * rgb[0]:
            return TRIM  # the tie
        return TOP if g > 0.35 else OVER

    def evened(pic, on):
        """a picture of several cloths, each evened out to its own neutral"""
        g = bake.linear(pic.astype(float)) @ [0.21, 0.72, 0.07]
        big = ndimage.median_filter(g, 41)
        return bake.srgb(np.clip(bake.NEUTRAL * np.clip(g / np.maximum(big, 0.004), 0.6, 1.5) ** 0.6, 0, 1))[..., None] * np.ones(3)

    def suit():
        made = w.worn("suit_m", "m", "toigo_male_suit_3", OVER, (512, 512), (5200, 1800, 480), slots=suit_slot, colour=evened)
        P = made.part
        # (the model's pocket square was a flat white bar across the chest: without it)
        P.slot[(P.slot == TOP) & (np.abs(P.pose[:, 0]) > 0.062) & (P.pose[:, 1] > 1.15) & (P.pose[:, 1] < 1.42)] = OVER
        # (and the jacket's edge came up through the tie in dark specks: the tie lies over the shirt, not in it)
        return cuts.settle(w, P, P.pose + np.outer((P.slot == TRIM) * 0.0045 * step(1.45, 1.38, P.pose[:, 1]), [0, 0, 1])) and made

    add("suit_m", suit)

    def beside(sex, name, file):
        return os.path.join(w.clothes(name).dir, file)

    # ------------------------------------------------------------ shalwar kameez, dresses, trousers, shorts
    def slit(cut_, at=0.86, gap=0.004):
        """open the sides below `at`: the column at each side is cut in two"""
        def f_(v, f, u, W, mv, T):
            side = {}
            v0 = cut_.fine0
            for s_ in (1, -1):
                th = np.arctan2(v0[:, 0], v0[:, 2] - robes.MID[2])
                col = np.nonzero((np.abs(np.abs(th) - np.pi / 2) < 0.055) & (v0[:, 0] * s_ > 0) & (v0[:, 1] < at) & (T[:, 0] < 0.02))[0]
                side[s_] = set(col.tolist())
            extra, src = {}, []
            n = len(v)
            f2 = []
            for q in f:
                c = v0[q].mean(0)
                back = c[2] < robes.MID[2]
                q2 = []
                for i in q:
                    if back and (i in side[1] or i in side[-1]):
                        if i not in extra:
                            extra[i] = n + len(src)
                            src.append(i)
                        q2.append(extra[i])
                    else:
                        q2.append(i)
                f2.append(q2)
            src = np.array(src, int)
            grow = lambda a: np.concatenate([a, a[src]])
            v = grow(v)
            v[n:, 2] -= gap
            return v, f2, u, grow(W), [grow(m_) for m_ in mv], grow(T)
        return f_

    def kameez(fig, name, hem, girth, short=False):
        cut = robes.Cut(fig, girth=girth, hem=hem, rows=16, ease=(0.015, 0.020), sleeve=(0.016, 0.018), neck_to=9.0 if fig.sex == "m" else 1.50, sleeve_to=0.6 if short else 1.0, loose=0 if fig.sex == "m" else 24, chest=1.36 if fig.sex == "m" else 1.40)
        neck = 1.482 if fig.sex == "m" else 1.50

        def paint(p, t, front):
            x, y = p[..., 0], p[..., 1]
            fr = (front > 0.5) & (t < 0.02)
            c, h = np.ones(x.shape), np.zeros(x.shape)
            if fig.sex == "m":
                dc, dh = neckband(p, t, front, 1.20, (0.0125, 1.42, 1.345, 1.27), 0.031)
                c += dc
                h += dh
            else:
                c -= 0.20 * line(np.abs(x), 0.013, 0.0016) * fr * (y > 1.22) + 0.15 * line(y, 1.222, 0.002) * (np.abs(x) < 0.014) * fr
                h += step(0.014, 0.011, np.abs(x)) * (y > 1.22) * fr * 0.0009
            c -= 0.12 * line(y, hem + 0.025, 0.002) * (t < 0.02) + 0.14 * line(t, 0.93, 0.004)
            return c, h

        return w.hung(name, fig.sex, cut, TOP, (448, 448), frames=50, pin=lambda v: np.clip((v[:, 1] - (neck - 0.015)) / 0.02, 0, 1), paint=paint, bend=0.4, lods=(4200, 1400, 400), over=("shalwar_" + fig.sex,),
                      neckline=None if fig.sex == "m" else (0.006, 0.086), collar=0.031 if fig.sex == "m" else None)


    def trousers(fig, name, size, lods=(2600, 900, 260), **k):
        top = 1.06
        cut = robes.Trousers(fig, waist=top + 0.05, **k)

        def paint(p, t, front):
            y = p[..., 1]
            c = 1 - 0.14 * line(y, k.get("hem", 0.1) + 0.025, 0.002)
            return c, np.zeros(y.shape)

        return w.hung(name, fig.sex, cut, LOW, size, labels=cut.labels(), frames=45, pin=lambda v: np.clip((v[:, 1] - (top - 0.05)) / 0.03, 0, 1), paint=paint, bend=0.4, lods=lods, skirt=False, waistband=top)

    add("shalwar_m", lambda: trousers(m, "shalwar_m", (320, 320), ease=(0.012, 0.040, 0.030), straight_leg=0.6, hem=0.105))
    add("shalwar_f", lambda: trousers(f, "shalwar_f", (320, 320), ease=(0.012, 0.035, 0.022), straight_leg=0.35, hem=0.11))
    add("trousers_f", lambda: trousers(f, "trousers_f", (320, 320), ease=(0.007, 0.018, 0.030), straight_leg=0.8, hem=0.07))
    add("kameez_m", lambda: kameez(m, "kameez_m", 0.50, (0.225, 0.185)))
    add("kameez_f", lambda: kameez(f, "kameez_f", 0.52, (0.225, 0.19), short=True))
    add("shorts_m", lambda: trousers(m, "shorts_m", (256, 256), (1500, 560, 170), ease=(0.010, 0.026, 0.030), straight_leg=0.9, hem=0.52))

    def dress():
        cut = robes.Cut(f, waist=1.06, girth=(0.30, 0.26), hem=0.07, ease=(0.010, 0.012), sleeve=(0.012, 0.016), neck_to=1.52, chest=1.0, hip_ease=0.03, loose=14)

        def paint(p, t, front):
            y = p[..., 1]
            c = 1 - 0.20 * line(y, 1.075, 0.003) * (t < 0.02) - 0.12 * line(t, 0.95, 0.004) - 0.10 * line(y, 0.10, 0.002) * (t < 0.02)
            return c, np.zeros(y.shape)

        return w.hung("dress_f", "f", cut, TOP, (512, 512), frames=50, pin=lambda v: np.clip((v[:, 1] - 1.47) / 0.03, 0, 1), paint=paint, bend=0.25, lods=(4600, 1500, 420), neckline=(0.004, 0.080))

    add("dress_f", dress)

    # ------------------------------------------------------------ a hi-vis vest
    # (cut low and wide at the neck, as they are: the shirt's collar lies inside it, and doesn't come through it in shards)
    def vest():
        cut = robes.Cut(m, waist=1.05, hem=0.93, rows=5, ease=(0.022, 0.030), sleeve=(0.018, 0.018), sleeve_to=0.09, neck_to=1.475, girth=(0.20, 0.17), hip_ease=0.035)
        band = lambda y, a, b: step(a - 0.002, a + 0.002, y) * step(b + 0.002, b - 0.002, y)

        def paint(p, t, front):
            x, y = p[..., 0], p[..., 1]
            c = 1 - 0.35 * line(x, 0, 0.003) * (front > 0.5)
            return c, step(-0.003, 0.003, x) * 0.001 * (front > 0.5)

        def mask(p, t, front):
            x, y = np.abs(p[..., 0]), p[..., 1]
            return np.clip(band(y, 1.04, 1.09) + band(y, 1.17, 1.22) + band(x, 0.085, 0.13) * (y > 1.22) * (t < 0.12), 0, 1)

        return w.hung("vest_m", "m", cut, OVER, (320, 320), frames=20, pin=lambda v: np.clip((v[:, 1] - 1.38) / 0.04, 0, 1), paint=paint, mask=mask, bend=2.0, lods=(1800, 700, 220), over=("shirt_m",), neckline=(0.018, 0.133, 1.520))

    add("vest_m", vest)

    # ------------------------------------------------------------ the saree and the dupatta
    def on_top_of(*names):
        return [parts.tree(*w.surface(n)) for n in names]

    def drape_strip(name, path, over, slot, size, pins, border=0.0, skirt=False, cols=14, frames=35, lods=(1800, 700, 220)):
        s_ = robes.Strip(f, path, over, cols=cols)
        v, fc = s_.ref, s_.faces
        body_faces = [q for q in f.faces if f.hand[q].max() < 0.5]
        key = os.path.join(w.cache, name + ".sim.npy")
        pin = pins(s_.flat, v)
        import hashlib
        sig = hashlib.md5(np.round(np.concatenate([v.ravel(), pin]), 5).tobytes() + str(frames).encode()).hexdigest()
        done = np.load(key, allow_pickle=True).item() if os.path.exists(key) else None
        if done and done.get("sig") == sig:
            o = done["v"]
        else:
            under = w.surface(over_names[name])
            o = cloth.drape(v, fc, np.concatenate([f.easy[:figure.BODY], under[0]]), [*body_faces, *(under[1] + figure.BODY).tolist()], pin=pin, frames=frames, bend=0.3, thick=0.006)
            np.save(key, dict(sig=sig, v=o))
        X = np.concatenate([s_.flat], 1)
        for _ in range(1):
            o, fc, _, X = cloth.subdivide(o, fc, None, X)
        return s_, o, fc, X

    over_names = {}

    def cloth_part(name, o, fc, X, slot, size, lods, border):
        uv = [np.stack([X[q, 0], X[q, 1]], 1) for q in fc]
        # it goes with what it lies on: the nearest of the body's points (no arms)
        from scipy.spatial import cKDTree
        ok = np.nonzero(f.arm[:figure.BODY] < 0.3)[0]
        d, i = cKDTree(f.easy[ok]).query(o, k=8)
        k = 1 / (d + 0.01) ** 2
        W = np.einsum("nk,nkb->nb", k / k.sum(1, keepdims=True), f.w[ok[i]])
        M = cloth.neighbours(len(o), fc)
        W = cloth.smooth(W, M, 20, 0.7)
        W /= W.sum(1, keepdims=True)
        n = 1.0

        def mask_(at):
            h_, w_ = size[1], size[0]
            U, V_ = np.meshgrid((np.arange(w_) + 0.5) / w_, (np.arange(h_) + 0.5) / h_)
            ramp = lambda much, dots: np.clip(0.5 + much * dots / 2, 0, 1)   # (over two dots, not a stair)
            return np.maximum.reduce([ramp(border - U, w_), ramp(U - 1 + border, w_), ramp(V_ - 1 + border * 0.8, h_)])

        P = w.shaped(name, "f", o, fc, uv, W, slot, size, lods, mask=mask_ if border else None, bound=True, ao=(0.35, 0.65))
        return P

    def dupatta():
        over_names["dupatta_f"] = "kameez_f"
        over = on_top_of("body_f", "kameez_f")
        path = [((0.20, 0.86, -0.20), (0.03, 0.86, -0.21)), ((0.19, 1.15, -0.17), (0.05, 1.15, -0.18)), ((0.17, 1.40, -0.11), (0.08, 1.42, -0.12)), ((0.165, 1.478, 0.0), (0.085, 1.52, 0.0)),
                ((0.13, 1.40, 0.12), (0.07, 1.46, 0.10)), ((0.0, 1.20, 0.22), (0.0, 1.36, 0.17)), ((-0.13, 1.40, 0.12), (-0.07, 1.46, 0.10)),
                ((-0.165, 1.478, 0.0), (-0.085, 1.52, 0.0)), ((-0.17, 1.40, -0.11), (-0.08, 1.42, -0.12)), ((-0.19, 1.15, -0.17), (-0.05, 1.15, -0.18)), ((-0.20, 0.86, -0.20), (-0.03, 0.86, -0.21))]
        s_, o, fc, X = drape_strip("dupatta_f", path, over, OVER, (128, 384), lambda q, v: ((np.abs(v[:, 2]) < 0.04) & (v[:, 1] > 1.44)) * 1.0)
        return cloth_part("dupatta_f", o, fc, X, OVER, (128, 384), (1800, 700, 220), 0.07)

    add("dupatta_f", dupatta)

    def saree_skirt():
        cut = robes.Cut(f, waist=1.05, girth=(0.225, 0.19), hem=0.05, ease=(0.012, 0.012), rows=22, hip_ease=0.02, neck_to=1.12, sleeve_to=-1)

        def paint(p, t, front):
            x, y = p[..., 0], p[..., 1]
            # the pleats tucked in at the front
            k = step(0.075, 0.055, np.abs(x - 0.015)) * (front > 0.5) * step(1.06, 1.0, y)
            wave = np.sin((x - 0.015) * 2 * np.pi / 0.026)
            return 1 - 0.16 * k * (wave < -0.3), k * wave * 0.0035

        def mask(p, t, front):
            y = p[..., 1]
            return step(0.135, 0.130, y)

        return w.hung("sareeSkirt_f", "f", cut, OVER, (448, 448), frames=45, pin=lambda v: np.clip((v[:, 1] - 1.04) / 0.02, 0, 1), paint=paint, mask=mask, bend=0.3, lods=(2600, 900, 280))

    add("sareeSkirt_f", saree_skirt)

    def saree():
        over_names["saree_f"] = "tshirt_f"
        over = on_top_of("body_f", "tshirt_f", "sareeSkirt_f")
        path = [((-0.17, 1.00, 0.10), (-0.15, 1.08, 0.10)), ((-0.06, 1.01, 0.20), (-0.07, 1.16, 0.18)), ((0.08, 1.10, 0.20), (0.00, 1.31, 0.20)), ((0.135, 1.28, 0.16), (0.05, 1.42, 0.13)),
                ((0.150, 1.45, 0.05), (0.07, 1.50, 0.04)), ((0.150, 1.48, -0.02), (0.07, 1.53, -0.02)), ((0.17, 1.38, -0.12), (0.05, 1.42, -0.13)), ((0.22, 1.10, -0.19), (0.02, 1.10, -0.20)),
                ((0.24, 0.80, -0.22), (0.0, 0.80, -0.23)), ((0.25, 0.52, -0.23), (0.0, 0.52, -0.24))]
        s_, o, fc, X = drape_strip("saree_f", path, over, OVER, (192, 448), lambda q, v: np.clip(((np.abs(v[:, 2]) < 0.05) & (v[:, 1] > 1.42)) + (q[:, 1] < 0.03), 0, 1) * 1.0, cols=16)
        return cloth_part("saree_f", o, fc, X, OVER, (192, 448), (2000, 760, 240), 0.08)

    add("saree_f", saree)

    # ------------------------------------------------------------ headwear
    def head_only(fig):
        def f(p):
            W = np.zeros((len(p), len(fig.skel.names)))
            W[:, fig.bone("Head")] = 1
            return W
        return f

    def draped(fig, top, low, back=0.0):
        """a headcloth: with the head above `top`, with the shoulders and chest under it below `low`"""
        def f(p):
            W = np.zeros((len(p), len(fig.skel.names)))
            k = step(low, top, p[:, 1])
            W[:, fig.bone("Head")] = k
            n = (1 - k) * k * 1.2
            W[:, fig.bone("neck_01")] = n
            W[:, fig.bone("spine_03")] = np.clip(1 - k - n, 0, 1)
            return W / W.sum(1, keepdims=True)
        return f

    def lying(fig, name, top, low):
        """a headcloth lying on `name`'s shoulders: it goes with that cloth there, so as the arms come down it comes down with them"""
        above = draped(fig, top, low)

        def f(p):
            D = w.finished(name).part
            far, at = cKDTree(D.pose).query(p, k=24)
            near = 1 / (far + 0.02) ** 2
            on = (D.W[at] * near[..., None]).sum(1) / near.sum(1)[:, None]
            W = above(p)
            chest = W[:, [fig.bone("spine_03")]].copy()
            W[:, fig.bone("spine_03")] = 0
            W += on * chest
            return W / W.sum(1, keepdims=True)
        return f

    for n_ in headcloth.DRAPES:
        add(n_, lambda n_=n_: headcloth.ghutra(w, n_))
    for n_ in headcloth.AGALS:
        add(n_, lambda n_=n_: headcloth.agal(w, n_))
    # (what else tells one Gulf country's men from the next)
    for n_, f_ in gulfmen.recipes(w):
        add(n_, f_)

    HIJAB2, = MODELS

    def round_the_face(p):
        """the edge of a headscarf that frames the face (not its hem on the chest)"""
        L = faces.landmarks(f)
        return (p[:, 2] > L["ear"][2] + 0.01) & (p[:, 1] > L["chin"] - 0.05)

    # (thinned, a scarf's edge round the face is straight cuts with corners between: ease.fine_edge draws it as a curve)
    def on_hijab2(v):
        x, y, z = v[:, 0] - 0.010, v[:, 1], v[:, 2]
        return np.stack([x * 0.98, y * 1.0 + 1.532, z * 1.0 - 0.002], 1)

    # (laid as a grid, it ended in steps round the face: ease.even_edge draws that edge into one line, off the cheeks)
    add("hijab_b", lambda: ease.fine_edge(w, ease.even_edge(w, ease.close_edge(w, w.resurfaced("hijab_b", "f", HIJAB2, on_hijab2, HEAD, (448, 448), (3600, 1200, 340), lying(f, "abaya", 1.60, 1.47), (1.632, 0.04), (1.22, 0.02),
                                                                             avoid=("abaya", "body_f"), gap=0.006), round_the_face), round_the_face, inward=4, open_=(faces.landmarks(f)["eye"] - 0.010, 0.008)), round_the_face))
    def dome(fig, name, slot, size, y0, tilt, radius, rows=14, cols=40, lods=(1000, 420, 140), brim=None, **k):
        """a cap: rings from its edge up over the crown. radius(angle, height 0..1) -> how far off the head, m"""
        t = parts.tree(*w.surface("body_" + fig.sex))
        L = 0.058 if fig.sex == "m" else 0.032
        top = fig.height
        mid = np.array([0, y0 + 0.012, L])
        V, X = [], []
        for r in range(rows + 1):
            h = r / rows
            el = h * np.pi / 2
            for c in range(cols + 1):
                a = 2 * np.pi * c / cols
                d = np.array([np.sin(a) * np.cos(el), np.sin(el), np.cos(a) * np.cos(el)])
                o_ = mid + np.array([0, tilt * np.cos(a) * np.cos(el), 0])
                hit = t.ray_cast((o_ + d * 0.4).tolist(), (-d).tolist(), 0.45)
                q = np.array(hit[0]) if hit[0] is not None else o_ + d * 0.09
                V.append(q + d * radius(a, h))
                X.append((c / cols, 1 - h * 0.86))
        V, X = np.array(V), np.array(X)
        F = [[r * (cols + 1) + c, r * (cols + 1) + c + 1, (r + 1) * (cols + 1) + c + 1, (r + 1) * (cols + 1) + c] for r in range(rows) for c in range(cols)]
        G = V.reshape(rows + 1, cols + 1, 3)
        for _ in range(3):  # (ears and all evened out)
            G[1:-1, :-1] = (G[1:-1, :-1] * 2 + np.roll(G[1:-1, :-1], 1, 1) + np.roll(G[1:-1, :-1], -1, 1) + G[2:, :-1] + G[:-2, :-1]) / 6
            G[0, :-1] = (G[0, :-1] * 2 + np.roll(G[0, :-1], 1, 0) + np.roll(G[0, :-1], -1, 0)) / 4
            G[:, -1] = G[:, 0]
        V = G.reshape(-1, 3)
        if brim is not None:
            n = len(V)
            ring = V[: cols + 1]
            c0 = ring[:-1].mean(0)
            for j, s_ in enumerate((0.5, 1.0)):
                a = 2 * np.pi * np.arange(cols + 1) / cols
                out_, dn = brim(a)
                d = ring - c0
                d[:, 1] = 0
                d /= np.linalg.norm(d, axis=1, keepdims=True)
                V = np.concatenate([V, ring + d * (out_ * s_)[:, None] - np.outer(dn * s_, [0, 1, 0])])
                X = np.concatenate([X, np.stack([np.arange(cols + 1) / cols, np.full(cols + 1, 1.0 - 0.0)], 1)])
            for j in range(2):
                a_ = np.arange(cols + 1) if j == 0 else n + np.arange(cols + 1)
                b_ = n + j * (cols + 1) + np.arange(cols + 1)
                F += [[int(b_[i]), int(b_[i + 1]), int(a_[i + 1]), int(a_[i])] for i in range(cols)]
        U = [X[q] for q in F]
        return w.shaped(name, fig.sex, V, F, U, head_only(fig)(V), slot, size, lods, **k)

    def knit(at):
        y, a = at[..., 1], np.arctan2(at[..., 0], at[..., 2] - 0.05)
        return 0.0006 * np.sin(y * 900) * np.sin(a * 60) - 0.0008 * line(y, 1.690, 0.002)

    add("gahfiya", lambda: dome(m, "gahfiya", HEAD, (192, 96), 1.668, 0.010, lambda a, h: 0.0045 + 0.006 * step(0.35, 0.75, h) * (1 - step(0.8, 1.0, h) * 0.6), height=knit, metres=0.6,
                                colour=lambda at: 1 - 0.10 * (np.sin(at[..., 1] * 900) * np.sin(np.arctan2(at[..., 0], at[..., 2] - 0.05) * 60) > 0.5)))

    # hats made here (hats.py): each sits where such a thing sits
    add("hardhat_m", lambda: hats.hardhat(w))
    add("cap_m", lambda: hats.cap(w))
    add("helmet_m", lambda: hats.helmet(w))

    def underscarf():
        """a plain layer close round the throat and over the top of the chest, under the hijab with a long end: what shows between its folds"""
        t = [parts.tree(*w.surface(n)) for n in ("body_f", "abaya")]
        cols, rows = 28, 7
        an = np.linspace(-np.pi, np.pi, cols, endpoint=False)
        R, Y = np.zeros((rows, cols)), np.zeros((rows, cols))
        for c, a in enumerate(an):
            ahead = max(0.0, np.cos(a)) ** 2
            Y[:, c] = np.linspace(1.602 - 0.040 * ahead, 1.505 - 0.138 * ahead, rows)
            for r in range(rows):
                d = np.array([np.sin(a), 0, np.cos(a)])
                o_ = np.array([0, Y[r, c], 0.03])
                for k, off in zip(t, (0.004, 0.005)):
                    h = k.ray_cast((o_ + d * 0.4).tolist(), (-d).tolist(), 0.4)
                    if h[3] is not None:
                        R[r, c] = max(R[r, c], min(0.4 - h[3], 0.115 if r < rows - 2 else 0.17) + off)
        R = np.maximum(R, ndimage.gaussian_filter(R, (0.6, 0.9), mode=("nearest", "wrap")))
        V = np.array([[np.sin(a) * R[r, c], Y[r, c], 0.03 + np.cos(a) * R[r, c]] for r in range(rows) for c, a in enumerate(an)])
        F = [[r * cols + c, (r + 1) * cols + c, (r + 1) * cols + (c + 1) % cols, r * cols + (c + 1) % cols] for r in range(rows - 1) for c in range(cols)]
        X = [np.array([[(c + k) / cols, (r + j) / (rows - 1)] for k, j in ((0, 0), (0, 1), (1, 1), (1, 0))]) for r in range(rows - 1) for c in range(cols)]
        # (the throat's in the picture's lower part) and, over the hairline, the band of the cap under it: a loose hijab sits further back than that
        X = [x * [1, 0.6] for x in X]
        E = faces.landmarks(f)["eye"]
        C, top = np.array([0, E + 0.02, 0.03]), np.array([0, 0.97, -0.24])
        across, up = 17, 6
        B = []
        for c in range(across):
            a = np.deg2rad(np.linspace(-105, 105, across)[c])
            low = np.interp(abs(np.rad2deg(a)), [0, 35, 60, 80, 105], [0.050, 0.046, 0.026, 0.004, -0.02]) - 0.02
            e = np.array([np.sin(a) * 0.09, low, np.cos(a) * 0.09])
            e /= np.linalg.norm(e)
            for r in range(up):
                k = np.arccos(np.clip(e @ top, -1, 1))
                d = (np.sin((1 - r / (up - 1) * 0.8) * k) * e + np.sin(r / (up - 1) * 0.8 * k) * top) / np.sin(k)
                h = t[0].ray_cast((C + d * 0.3).tolist(), (-d).tolist(), 0.3)
                B.append(C + d * (0.3 - h[3] + (0.0012 if r == 0 else 0.0040)))
        n = len(V)
        V = np.concatenate([V, B])
        band = [[n + c * up + r, n + (c + 1) * up + r, n + (c + 1) * up + r + 1, n + c * up + r + 1] for c in range(across - 1) for r in range(up - 1)]
        q = V[band[len(band) // 2]]
        if np.cross(q[1] - q[0], q[2] - q[0]) @ (q[0] - C) < 0:
            band = [b[::-1] for b in band]
        F += band
        X += [np.array([[((i - n) // up) / (across - 1), 0.68 + 0.3 * ((i - n) % up) / (up - 1)] for i in b]) for b in band]
        return w.shaped("underscarf", "f", V, F, X, lying(f, "abaya", 1.60, 1.47)(V), HEAD, (32, 48), (490, 230, 80), ao=(0.75, 0.25))

    add("underscarf", underscarf)

    def niqab():
        """A veil from the bridge of the nose down over the chest, and a band across the forehead; between them the
        opening for the eyes, its corners round, closed at the temples. It is tied on before the scarf is wrapped:
        band and corners go in under the scarf's edge, and from the cheeks down the veil hangs free over it. Made
        once for each distance (thinned, the opening's edge broke into blocks)."""
        t = [parts.tree(*w.surface(n)) for n in ("body_f", "hijab_c", "abaya")]
        half = np.array([8, 16, 24, 32, 39, 45, 50, 55, 60, 66, 72, 79.0])
        an = np.radians(np.concatenate([-half[::-1], [0], half]))
        cols, rows = len(an), 14
        mid = np.array([0, 0, 0.03])
        R, B_ = np.zeros((rows, cols)), np.zeros((rows, cols))
        # (beside the eyes it goes up to the band: only a slit is left)
        top = 1.650 + 0.007 * np.exp(-(an / 0.30) ** 2) + 0.056 * step(np.radians(33), np.radians(46), np.abs(an))   # (closed a finger past the eye's corner: the temple beyond is cut in steps by the scarf)
        Ys = top[None] + (1.36 - top[None]) * (np.linspace(0, 1, rows) ** 1.25)[:, None]
        # (at the eyes as far round as the temples go under the scarf; from the cheeks down no wider than the scarf)
        An = an[None] * (1 - 0.21 * step(1.625, 1.555, Ys))
        for r in range(rows):
            for c, a in enumerate(An[r]):
                d = np.array([np.sin(a), 0, np.cos(a)])
                o_ = np.array([mid[0], Ys[r, c], mid[2]])
                for i, k in enumerate(t):
                    h = k.ray_cast((o_ + d * 0.5).tolist(), (-d).tolist(), 0.5)
                    if h[3] is not None:
                        R[r, c] = max(R[r, c], 0.5 - h[3])
                        B_[r, c] = max(B_[r, c], 0.5 - h[3]) if i == 0 else B_[r, c]
        # taut across the nose, then hanging: never nearer than higher up, a little fuller lower down
        for r in range(rows):
            R[r] = np.maximum(R[r], ndimage.gaussian_filter1d(R[r], 1.6, mode="nearest"))
        for r in range(1, rows):
            R[r] = np.maximum(R[r], R[r - 1] * 0.997)
        # (evened out, but never through the bridge of the nose; people's noses differ, so with room to spare there)
        R = np.maximum(R, ndimage.gaussian_filter(R, (0.8, 1.0), mode="nearest"))
        R += 0.007 * np.exp(-(an / 0.25) ** 2)[None] * np.linspace(1, 0, rows)[:, None]
        R += 0.006 + np.linspace(0, 1, rows)[:, None] * (0.007 + 0.004 * np.sin(an * 9)[None])
        # its upper corners lie on the temples, under the scarf
        under = step(np.radians(36), np.radians(56), np.abs(an))[None] * step(1.585, 1.635, Ys)
        R = R * (1 - under) + (np.maximum(B_, ndimage.gaussian_filter(B_, (0.8, 1.0), mode="nearest")) + 0.0045) * under
        V = np.stack([mid[0] + np.sin(An) * R, Ys, mid[2] + np.cos(An) * R], -1)
        X = np.stack([np.linspace(0, 1, cols)[None] * np.ones((rows, 1)), np.linspace(0, 0.78, rows)[:, None] * np.ones((1, cols))], -1)
        # the band: close on the forehead, from just over the brows up under the scarf's edge
        wide, high = 28, 4
        yb, ab = np.linspace(1.752, 1.698, high), np.radians(np.linspace(-84, 84, wide))
        B = np.zeros((high, wide))
        for r, y in enumerate(yb):
            for c, a in enumerate(ab):
                d = np.array([np.sin(a), 0, np.cos(a)])
                h = t[0].ray_cast((np.array([0, y, mid[2]]) + d * 0.4).tolist(), (-d).tolist(), 0.4)
                B[r, c] = 0.4 - h[3] if h[3] is not None else 0.1
        B = np.maximum(B, ndimage.gaussian_filter(B, (0.8, 1.2), mode="nearest")) + 0.0032
        Vb = np.stack([np.sin(ab)[None] * B, yb[:, None] * np.ones((1, wide)), mid[2] + np.cos(ab)[None] * B], -1)
        Xb = np.stack([np.linspace(0, 1, wide)[None] * np.ones((high, 1)), np.linspace(0.83, 1.0, high)[:, None] * np.ones((1, wide))], -1)

        def level(rows_, cols_, high_, wide_):
            S = hats.Sheets()
            S.add(V[np.ix_(rows_, cols_)], None, [0, 1.6, 0], uv=X[np.ix_(rows_, cols_)])
            S.add(Vb[np.ix_(high_, wide_)], None, [0, 1.7, 0], uv=Xb[np.ix_(high_, wide_)])
            return S
        every = lambda n, k: list(range(0, n, k))
        # (786 triangles near, 162 in the middle distance, 42 far off)
        return hats.build(w, "niqab", f, HEAD, (128, 128), [level(every(rows, 1), every(cols, 1), every(high, 1), every(wide, 1)), level([0, 1, 3, 5, 7, 10, 13], every(cols, 2), [0, 3], every(wide, 3)),
                                                            level([0, 3, 8, 13], every(cols, 4), [0, 3], [0, 9, 18, 27])], ao=(0.6, 0.4), weigh=lying(f, "abaya", 1.60, 1.47))

    specs.recipes(w, add)   # glasses and sunglasses, made to each face
    carry.recipes(w, add)   # what is worn on the wrist and carried
    cuts.recipes(w, add)    # everyday clothes in real cuts, and what goes with them
    gulf.recipes(w, add)    # Kuwaiti dress past the closed abaya; the bisht
    add("niqab", niqab)     # (after the pinned scarf it goes in under)
    shoes.recipes(w, add)
    work.recipes(w, add)    # work clothes; a kurta, a lungi
    # (hair and beards aren't made here: the game grows them, person by person: src/engine/character/people/groom.ts)
    return fit.recipes(w, out)[0]
