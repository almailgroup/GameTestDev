"""Every piece of clothing, hair and headwear, and how it is cut, fitted, coloured and painted."""
import os
import numpy as np
from scipy import ndimage

import bake
import cloth
import figure
import parts
from scipy.spatial import cKDTree

import rig
import robes
from parts import FLAG_SKIRT, GEAR, HAIR, HEAD, LOW, OVER, Part, RAW, SHOE, TOP, TRIM

step = robes.smoothstep

# whose work each piece is made from (written into the files, and checked against CREDITS.md);
# what isn't here is cut and modelled in this folder
MADE_FROM = {
    **{n: "the MakeHuman team" for n in (
        "skin_m", "skin_f", "eyes_m", "eyes_f", "jeans_m", "jeans_f", "tshirt_m", "tshirt_f", "shirt_m", "blouse_f", "coverall_m", "shoes_m",
        "hair_b", "hair_fringe", "hair_curls", "hair_pony", "hair_braid", "hair_long")},
    "polo_m": "Namuhekam", "sweater_m": "Margaret Toigo", "suit_m": "Margaret Toigo", "flats_f": "Margaret Toigo", "cap_m": "Margaret Toigo",
    "chinos_m": "Mindfront", "tunic_f": "janexx", "sneakers_m": "punkduck", "sneakers_f": "punkduck", "sandals_m": "Elvaerwyn", "hair_wave": "Elvaerwyn", "hair_quiff": "Elvaerwyn", "helmet_m": "culturalibre",
    "glasses_m": "spamrakuen", "glasses_f": "spamrakuen", "shades_m": "spamrakuen", "shades_f": "spamrakuen",
    "ghutra": "MohammadRajabloo", "agal": "MohammadRajabloo", "hijab_a": "lam_m_zack", "hijab_b": "witmerad",
}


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

    def dishdasha():
        cut = robes.Cut(m, girth=(0.225, 0.18), hem=0.085, ease=(0.016, 0.018), sleeve=(0.016, 0.013))

        def paint(p, t, front):
            x, y = p[..., 0], p[..., 1]
            fr = (front > 0.5) & (t < 0.02)
            c, h = np.ones(x.shape), np.zeros(x.shape)
            dc, dh = neckband(p, t, front, 1.215, (0.0145, 1.415, 1.325), 0.036)
            c += dc
            h += dh
            # the pocket, on the wearer's left
            px, py = step(0.050, 0.052, x) * step(0.152, 0.150, x), step(1.212, 1.215, y - 0.10 * 0) * step(1.338, 1.336, y)
            h += px * py * 0.0009 * fr
            edge = np.maximum(np.maximum(line(x, 0.051, 0.0014), line(x, 0.151, 0.0014)) * py, np.maximum(line(y, 1.2135, 0.0016), line(y, 1.337, 0.0018)) * px)
            c -= 0.20 * edge * fr + 0.08 * line(y, 1.318, 0.0010) * px * fr
            # cuffs, hem
            body = t < 0.02
            c -= 0.16 * line(t, 0.905, 0.0040) + 0.10 * line(t, 0.985, 0.0030)
            h += step(0.900, 0.910, t) * 0.0010
            c -= 0.10 * line(y, 0.118, 0.0020) * body
            return c, h

        return w.hung("dishdasha", "m", cut, TOP, (704, 704), pin=lambda v: np.clip((v[:, 1] - 1.47) / 0.02, 0, 1), paint=paint, bend=0.6, lods=(4900, 1700, 460), collar=0.036)

    add("dishdasha", dishdasha)

    # ------------------------------------------------------------ the abaya
    def abaya():
        cut = robes.Cut(f, girth=(0.285, 0.235), hem=0.05, ease=(0.026, 0.030), sleeve=(0.026, 0.050), droop=0.035, neck_to=1.55, chest=1.40, loose=40)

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
            n = np.clip(0.7 + 0.3 * n / n.std(), 0.2, 1)
            band = step(0.955, 0.962, t) + step(0.016, 0.013, np.abs(x - 0.004)) * (front > 0.5) * (t < 0.02)
            return np.clip(band, 0, 1) * n

        return w.hung("abaya", "f", cut, OVER, (704, 704), pin=lambda v: np.clip((v[:, 1] - 1.47) / 0.03, 0, 1), paint=paint, mask=mask, bend=0.25, mass=0.3)

    add("abaya", abaya)

    # ------------------------------------------------------------ clothes from the packs
    add("jeans_m", lambda: w.worn("jeans_m", "m", "male_casualsuit06", LOW, (512, 400), (2600, 900, 260), pick=lambda uv, p, lo, hi: hi[1] < 1.13, tile="jeans",
                                  ao=(0.45, 0.55)))
    add("tshirt_m", lambda: w.worn("tshirt_m", "m", "male_casualsuit06", TOP, (512, 288), (2600, 900, 280), pick=lambda uv, p, lo, hi: hi[1] > 1.13, flat=1.0))
    add("jeans_f", lambda: w.worn("jeans_f", "f", "female_casualsuit01", LOW, (512, 400), (2400, 850, 260), pick=lambda uv, p, lo, hi: hi[1] < 1.13, tile="jeans_f",
                                  ao=(0.45, 0.55)))
    add("tshirt_f", lambda: w.worn("tshirt_f", "f", "female_casualsuit01", TOP, (512, 384), (2600, 900, 280), pick=lambda uv, p, lo, hi: hi[1] > 1.13, flat=1.0))
    add("sneakers_m", lambda: w.worn("sneakers_m", "m", "punkduck_running_shoes_01", SHOE, (256, 256), (1500, 500, 130), tile="sneakers", ao=(0.5, 0.5)))
    add("sneakers_f", lambda: w.worn("sneakers_f", "f", "punkduck_running_shoes_01", SHOE, (256, 256), (1500, 500, 130), tile="sneakers", ao=(0.5, 0.5)))
    add("sandals_m", lambda: w.worn("sandals_m", "m", "elvs_male_flip_flop_sandals1", SHOE, (128, 128), (1100, 380, 90), flat=0.75, tile="sandals"))

    add("polo_m", lambda: w.worn("polo_m", "m", "namuhekam_male_polo_shirt", TOP, (400, 400), (3000, 1000, 300), flat=0.6, normal=beside("m", "namuhekam_male_polo_shirt", "Polo_Normal_OpenGL.png")))
    add("shirt_m", lambda: w.worn("shirt_m", "m", "male_casualsuit03", TOP, (448, 448), (3000, 1000, 300), pick=lambda uv, p, lo, hi: hi[1] > 1.13, flat=1.0))
    add("sweater_m", lambda: w.worn("sweater_m", "m", "toigo_fisherman_sweater", TOP, (400, 400), (3000, 1000, 300), flat=0.2, bump=0.8))
    add("chinos_m", lambda: w.worn("chinos_m", "m", "mindfront_male_trousers_2", LOW, (400, 400), (3000, 1000, 280), flat=0.5))
    add("coverall_m", lambda: w.worn("coverall_m", "m", "male_casualsuit01", TOP, (448, 448), (4600, 1600, 440), flat=0.8))
    add("shoes_m", lambda: w.worn("shoes_m", "m", "shoes03", SHOE, (192, 192), (1300, 420, 110), flat=0.3, wash=0.6))
    add("tunic_f", lambda: w.worn("tunic_f", "f", "janexx_old_female_sweater", TOP, (400, 400), (3000, 1000, 300), flat=1.0))
    add("blouse_f", lambda: w.worn("blouse_f", "f", "female_elegantsuit01", TOP, (512, 512), (3000, 1000, 300), pick=lambda uv, p, lo, hi: hi[1] > 1.2, flat=1.0, tuck=1.06))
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

    add("suit_m", lambda: w.worn("suit_m", "m", "toigo_male_suit_3", OVER, (512, 512), (5200, 1800, 480), slots=suit_slot, colour=evened))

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

        return w.hung("vest_m", "m", cut, OVER, (320, 320), frames=20, pin=lambda v: np.clip((v[:, 1] - 1.38) / 0.04, 0, 1), paint=paint, mask=mask, bend=2.0, lods=(1800, 700, 220), over=("shirt_m",))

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
            return np.clip((U < border) + (U > 1 - border) + (V_ > 1 - border * 0.8), 0, 1).astype(float)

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
        path = [((-0.17, 1.00, 0.10), (-0.15, 1.08, 0.10)), ((-0.06, 1.01, 0.20), (-0.07, 1.16, 0.18)), ((0.08, 1.10, 0.20), (0.00, 1.31, 0.20)), ((0.15, 1.27, 0.15), (0.05, 1.42, 0.13)),
                ((0.17, 1.44, 0.05), (0.07, 1.50, 0.04)), ((0.17, 1.47, -0.02), (0.07, 1.53, -0.02)), ((0.19, 1.38, -0.12), (0.05, 1.42, -0.13)), ((0.22, 1.10, -0.19), (0.02, 1.10, -0.20)),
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

    KEFFIYEH = "c28467f2dddc4902b5b3eebaf41a39f1"

    def on_keffiyeh(v):
        # the model faces +x in Blender's axes, here (x, y, z) = (its x, up, minus its y)
        x, y, z = -v[:, 2], v[:, 1], v[:, 0]
        k = 0.69
        p = np.stack([x * k, (y - 0.5) * k + 1.7385, (z - 0.077) * k + 0.058], 1)
        # Below the chin the model hangs in the air: here it lies on a chest, shoulders and back. The two
        # ends in front are laid on the chest as they are, only less deep; the cape behind is taken round
        # the body's middle line, its innermost layer laid on the dishdasha, the folds over it kept.
        mid = np.array([0, 0.02])
        q = step(1.56, 1.44, p[:, 1])
        front = np.clip(step(-0.085, -0.045, p[:, 2]) + step(1.31, 1.25, p[:, 1]), 0, 1)
        th2 = np.arctan2(p[:, 0], p[:, 2] - mid[1])
        r = np.hypot(p[:, 0], p[:, 2] - mid[1])
        Q, faces_ = w.surface("dishdasha")
        D = w.finished("dishdasha").part
        arm = D.W[:, [i for i, n in enumerate(m.skel.names) if n.startswith(("upperarm", "lowerarm"))]].sum(1)
        t = parts.tree(Q, [f_ for f_ in faces_ if arm[f_].mean() < 0.45])
        ny, na = 24, 60
        ys, an = np.linspace(1.0, 1.56, ny), np.linspace(-np.pi, np.pi, na, endpoint=False)
        R = np.zeros((ny, na))
        for i, y_ in enumerate(ys):
            for j, a_ in enumerate(an):
                d = np.array([np.sin(a_), 0, np.cos(a_)])
                h = t.ray_cast((np.array([0, y_, mid[1]]) + d * 0.6).tolist(), (-d).tolist(), 0.6)
                R[i, j] = 0.6 - h[3] if h[3] is not None else 0.0
        # (nothing there: the shoulder's slope; as wide as just below it)
        for i in range(1, ny):
            R[i] = np.where(R[i] < 0.03, R[i - 1] * 0.9, R[i])
        inner = np.full((ny, na), np.nan)
        iy = np.clip(np.round((p[:, 1] - 1.0) / (0.56 / (ny - 1))).astype(int), 0, ny - 1)
        ia = np.round((th2 + np.pi) / (2 * np.pi) * na).astype(int) % na
        low = p[:, 1] < 1.56
        for i in range(ny):
            for j in range(na):
                on_ = low & (iy == i) & (ia == j)
                if on_.sum() > 3:
                    inner[i, j] = np.percentile(r[on_], 8)
        w_ = np.where(np.isnan(inner), 0.0, 1.0)
        g_ = lambda x: ndimage.gaussian_filter(x, (1.4, 1.4), mode=("nearest", "wrap"))
        inner = g_(np.where(np.isnan(inner), 0, inner)) / np.maximum(1e-3, g_(w_))
        R = ndimage.gaussian_filter(R, (0.7, 0.8), mode=("nearest", "wrap"))
        look = lambda G, at: ndimage.map_coordinates(np.concatenate([G, G[:, :1]], 1), [np.clip((at - 1.0) / (0.56 / (ny - 1)), 0, ny - 1), (th2 + np.pi) / (2 * np.pi) * na], order=1, mode="nearest")
        # (the model's cape stops at the shoulder blades; a ghutra, folded corner to corner, hangs in a
        # soft point to the middle of the back)
        off = np.pi - np.abs(th2)
        fall = p[:, 1] - 0.20 * np.clip(1 - off / 1.25, 0, 1) ** 0.75 * np.clip((1.52 - p[:, 1]) / 0.20, 0, 1.05) ** 1.2
        # (its folds fan out from the nape, deeper the lower they are)
        folds = 0.0065 * (1 + np.cos(off * np.sign(th2) * 9.5 + 0.7) + 0.45 * np.cos(off * np.sign(th2) * 17 + 2)) * step(1.47, 1.28, fall) * step(1.25, 0.95, off)
        r2 = look(R, fall) + 0.012 + folds + np.clip(r - look(inner, p[:, 1]), -0.004, 0.2) * 0.55
        behind = np.stack([np.sin(th2) * r2, fall, mid[1] + np.cos(th2) * r2], 1)
        ahead = p.copy()
        ahead[:, 0] = np.sign(p[:, 0]) * (0.040 + np.maximum(np.abs(p[:, 0]) - 0.045, -0.03) * 0.78)
        depth = np.zeros(60)  # how far back the ends' own back is, by height
        k = np.clip(((p[:, 1] - 1.0) / 0.01).astype(int), 0, 59)
        for i in range(60):
            on_ = (np.abs(k - i) <= 2) & (front > 0.9)
            depth[i] = np.percentile(p[on_, 2], 5) if on_.sum() > 5 else 0.0
        depth = ndimage.gaussian_filter1d(depth, 2)
        rest_ = p[:, 2] - depth[k]
        for i in np.nonzero((front > 0) & (q > 0))[0]:
            h = t.ray_cast((float(ahead[i, 0]), float(p[i, 1]), 0.6), (0, 0, -1), 0.7)
            ahead[i, 2] = (h[0][2] if h[0] is not None else 0.03) + 0.010 + np.clip(rest_[i], -0.004, 0.2) * 0.34
        full = ahead * front[:, None] + behind * (1 - front[:, None])
        return p + (full - p) * q[:, None]

    def lie(p, faces, M):
        """where the front ends and the cape part over the shoulder the cloth was pulled about: evened out"""
        k = step(1.53, 1.48, p[:, 1]) * (0.35 + 0.65 * np.exp(-((p[:, 2] - 0.02) / 0.07) ** 2))
        out = p.copy()
        for _ in range(14):
            out += 0.5 * k[:, None] * (M @ out - out)
        t = parts.tree(*w.surface("dishdasha"))
        return under_agal(parts.push_out(out, t, 0.006, M, wide=0, close=5), faces, M)

    def is_black(uv, p, lab):
        t = is_black.pic
        if t is None:
            t = is_black.pic = bake.load(os.path.join(w.sketchfab, KEFFIYEH, "Image_0.png"))
        h, wd = t.shape[:2]
        c = t[min(h - 1, max(0, int(uv[1] * h))), min(wd - 1, max(0, int(uv[0] * wd)))]
        return c.max() < 0.27 and p[1] > 1.63
    is_black.pic = None

    def under_agal(p, faces, M):
        """the cloth goes on under the agal: where the rings were cut from, it is drawn in to the head"""
        t = parts.tree(*w.surface("body_m"))
        ring = p[(p[:, 1] > 1.655) & (p[:, 1] < 1.735)]
        mid = np.array([0, 0, 0.058])
        out = p.copy()
        for i in np.nonzero((p[:, 1] > 1.655) & (p[:, 1] < 1.725))[0]:
            q, n, _, _ = t.find_nearest(p[i].tolist())
            q, n = np.array(q), np.array(n)
            d = np.linalg.norm(p[i] - q)
            if d > 0.005 and p[i, 1] < 1.72:
                k = step(1.655, 1.668, p[i, 1])
                out[i] = p[i] * (1 - k) + (q + n * 0.005) * k
        return cloth.smooth(out, M, 3, 0.5)

    red = lambda c: np.clip((c[..., 0] - c[..., 1:].mean(-1) - 0.10) / 0.42, 0, 1)

    add("ghutra", lambda: w.resurfaced("ghutra", "m", KEFFIYEH, on_keffiyeh, HEAD, (560, 560), (3700, 1200, 340), lying(m, "dishdasha", 1.585, 1.46), (1.672, 0.058), (1.0, 0.02),
                                       pick=lambda uv, p, lab: not is_black(uv, p, lab), avoid=("dishdasha",), gap=0.007, settle=lie, mask=lambda c, on: red(c) * (c.max(-1) > 0.3)))

    def on_agal(v):
        p = on_keffiyeh(v)
        return p + (p - [0, 0, 0.058]) * [0.03, 0, 0.03]

    add("agal", lambda: w.model("agal", "m", KEFFIYEH, on_agal, GEAR, (64, 64), (700, 280, 100), head_only(m), pick=is_black, ao=(0.5, 0.5), layers=0))

    HIJAB = "ee50e01adc864ccc880caed9b5eb3bcb"

    def on_hijab(v):
        x, y, z = v[:, 0], v[:, 1], v[:, 2]
        return np.stack([x * 0.090, (y - 1.933) * 0.128 + 1.783, (z + 0.55) * 0.094 + 0.041], 1)

    add("hijab_a", lambda: w.model("hijab_a", "f", HIJAB, on_hijab, HEAD, (448, 448), (4200, 1400, 380), lying(f, "abaya", 1.60, 1.47),
                                   pick=lambda uv, p, lab: lab == 1, avoid=("abaya", "body_f"), gap=0.006, ao=(0.3, 0.7)))
    HIJAB2 = "73d96cfb751d4ad9a8decae6082c1a07"

    def on_hijab2(v):
        x, y, z = v[:, 0] - 0.010, v[:, 1], v[:, 2]
        return np.stack([x * 0.98, y * 1.0 + 1.532, z * 1.0 - 0.002], 1)

    add("hijab_b", lambda: w.resurfaced("hijab_b", "f", HIJAB2, on_hijab2, HEAD, (448, 448), (3600, 1200, 340), lying(f, "abaya", 1.60, 1.47), (1.632, 0.04), (1.22, 0.02),
                                        avoid=("abaya", "body_f"), gap=0.006))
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

    def shell(a, h):
        ridge = 0.0025 * np.exp(-((np.sin(a) * np.cos(h * np.pi / 2) / 0.16) ** 2)) * step(0.05, 0.2, h)
        return 0.022 + 0.010 * np.sin(h * np.pi / 2) + ridge

    add("hardhat_m", lambda: dome(m, "hardhat_m", HEAD, (96, 96), 1.655, 0.006, shell, brim=lambda a: (0.014 + 0.032 * np.clip(np.cos(a), 0, 1) ** 2, 0.006 + 0.010 * np.clip(np.cos(a), 0, 1) ** 2), lods=(1100, 460, 150), ao=(0.7, 0.3)))
    add("cap_m", lambda: w.on_head("cap_m", "m", "toigo_maga_hat", HEAD, (192, 192), (1500, 560, 170), flat=1.0))
    def visor(c, on):
        """its own picture has the shell grey and the rest, the visor and the lining, black: they stay dark whatever colour the shell is"""
        shell = np.clip(ndimage.gaussian_filter((c.mean(-1) > 0.08).astype(float), 0.7), 0, 1)[..., None]
        return shell * bake.srgb(np.array(bake.NEUTRAL)) + (1 - shell) * 0.16

    add("helmet_m", lambda: w.on_head("helmet_m", "m", "culturalibre_motorcycle_helmet", HEAD, (192, 192), (1800, 1000, 220),
                                      colour=visor))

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
        return w.shaped("underscarf", "f", V, F, X, lying(f, "abaya", 1.60, 1.47)(V), HEAD, (32, 32), (330, 170, 60), ao=(0.75, 0.25))

    add("underscarf", underscarf)

    def niqab():
        """a veil from the bridge of the nose down over the chest, and a band across the forehead"""
        t = [parts.tree(*w.surface(n)) for n in ("body_f", "hijab_b", "abaya")]
        cols, rows = 30, 18
        an = np.radians(np.linspace(-88, 88, cols))
        mid = np.array([0, 0, 0.03])
        R = np.zeros((rows, cols))
        # (beside the eyes it goes up to the band: only a slit is left)
        Ys = np.stack([np.linspace(1.650 + 0.056 * step(np.radians(38), np.radians(56), abs(a)), 1.36, rows) for a in an], 1)
        for r in range(rows):
            for c, a in enumerate(an):
                y = Ys[r, c]
                d = np.array([np.sin(a), 0, np.cos(a)])
                o_ = np.array([mid[0], y, mid[2]])
                for k in t:
                    h = k.ray_cast((o_ + d * 0.5).tolist(), (-d).tolist(), 0.5)
                    if h[3] is not None:
                        R[r, c] = max(R[r, c], 0.5 - h[3])
        # taut across the nose, then hanging: never nearer than higher up, a little fuller lower down
        for r in range(rows):
            R[r] = np.maximum(R[r], ndimage.gaussian_filter1d(R[r], 2, mode="nearest"))
        for r in range(1, rows):
            R[r] = np.maximum(R[r], R[r - 1] * 0.997)
        # (evened out, but never through the bridge of the nose; people's noses differ, so with room to spare there)
        R = np.maximum(R, ndimage.gaussian_filter(R, (0.8, 1.2), mode="nearest"))
        R += 0.007 * np.exp(-(an / 0.25) ** 2)[None] * np.linspace(1, 0, rows)[:, None]
        R += 0.006 + 0.004 * np.linspace(0, 1, rows)[:, None] * np.sin(an * 9)[None]
        V = np.array([[mid[0] + np.sin(a) * R[r, c], Ys[r, c], mid[2] + np.cos(a) * R[r, c]] for r in range(rows) for c, a in enumerate(an)])
        X = np.array([[c / (cols - 1), r / (rows - 1) * 0.78] for r in range(rows) for c in range(cols)])
        F = [[r * cols + c, (r + 1) * cols + c, (r + 1) * cols + c + 1, r * cols + c + 1] for r in range(rows - 1) for c in range(cols - 1)]
        # the band: close on the forehead, from just over the brows up under the scarf's edge
        n, high = len(V), 7
        yb, ab = np.linspace(1.752, 1.698, high), np.radians(np.linspace(-84, 84, cols))
        B = np.zeros((high, cols))
        for r, y in enumerate(yb):
            for c, a in enumerate(ab):
                d = np.array([np.sin(a), 0, np.cos(a)])
                h = t[0].ray_cast((np.array([0, y, mid[2]]) + d * 0.4).tolist(), (-d).tolist(), 0.4)
                B[r, c] = 0.4 - h[3] if h[3] is not None else 0.1
        B = np.maximum(B, ndimage.gaussian_filter(B, (0.8, 1.2), mode="nearest")) + 0.0032
        V = np.concatenate([V, [[np.sin(a) * B[r, c], yb[r], mid[2] + np.cos(a) * B[r, c]] for r in range(high) for c, a in enumerate(ab)]])
        X = np.concatenate([X, [[c / (cols - 1), 0.83 + 0.17 * r / (high - 1)] for r in range(high) for c in range(cols)]])
        F += [[n + r * cols + c, n + (r + 1) * cols + c, n + (r + 1) * cols + c + 1, n + r * cols + c + 1] for r in range(high - 1) for c in range(cols - 1)]
        return w.shaped("niqab", "f", V, F, [X[q] for q in F], lying(f, "abaya", 1.60, 1.47)(V), HEAD, (128, 128), (1200, 520, 150), ao=(0.6, 0.4))

    add("niqab", niqab)
    def shades(sex):
        """the same frames with dark lenses in them"""
        fig = w.figs[sex]
        c = w.clothes("spamrakuen_tbm_glasses_frames_01")
        v = c.fit(fig.body_dm) * fig.st.scale + fig.st.shift
        F = [[k[0] for k in q] for q in c.faces]
        rim = v[v[:, 2] > v[:, 2].max() - 0.020]
        V = [v]
        n = len(v)
        for d in (1, -1):
            r = rim[(rim[:, 0] * d > 0.004)]
            lo, hi = r.min(0), r.max(0)
            c0, e = (lo + hi) / 2, (hi - lo) / 2 * 0.90
            A = np.linspace(0, 2 * np.pi, 17)[:-1]
            ring = np.stack([c0[0] + np.cos(A) * e[0], c0[1] + np.sin(A) * e[1], np.zeros(16)], 1)
            for k in range(16):  # (as far forward as the rim beside it)
                near = np.argsort(np.linalg.norm(r[:, :2] - ring[k, :2], axis=1))[:6]
                ring[k, 2] = r[near, 2].mean()
            mid = np.append(c0[:2], ring[:, 2].mean() + 0.0015)
            V.append(np.concatenate([ring, mid[None]]))
            F += [[n + k, n + (k + 1) % 16, n + 16] if d > 0 else [n + (k + 1) % 16, n + k, n + 16] for k in range(16)]
            n += 17
        V = np.concatenate(V)
        return w.shaped("shades_" + sex, sex, V, F, [np.full((len(q), 2), 0.5) for q in F], head_only(fig)(V), GEAR, (32, 32), (760, 300, 70), ao=(1, 0))

    for s_, g in (("m", m), ("f", f)):
        add("glasses_" + s_, lambda s_=s_: w.on_head("glasses_" + s_, s_, "spamrakuen_tbm_glasses_frames_01", GEAR, (32, 32), (700, 260, 60), flat=1.0, tile="glasses"))
        add("shades_" + s_, lambda s_=s_: shades(s_))
    cards = dict(cards=True)
    add("hair_b", lambda: w.on_head("hair_b", "m", "short04", HAIR, (320, 320), (1000, 700, 260), **cards))
    add("hair_fringe", lambda: w.on_head("hair_fringe", "m", "short02", HAIR, (256, 256), (2000, 900, 240), **cards))
    add("hair_curls", lambda: w.on_head("hair_curls", "m", "afro01", HAIR, (256, 256), (2100, 950, 240), **cards))
    add("hair_quiff", lambda: w.on_head("hair_quiff", "m", "elvs_maxwell_hair", HAIR, (256, 256), (1468, 900, 240), **cards))
    add("hair_pony", lambda: w.on_head("hair_pony", "f", "ponytail01", HAIR, (320, 320), (3000, 1200, 320), stiff=False, **cards))
    add("hair_wave", lambda: w.on_head("hair_wave", "f", "elvs_hazel_hair", HAIR, (320, 320), (3000, 1200, 300), stiff=False, **cards))
    add("hair_braid", lambda: w.on_head("hair_braid", "f", "braid01", HAIR, (320, 320), (3000, 1200, 320), stiff=False, **cards))
    add("hair_long", lambda: w.on_head("hair_long", "f", "long01", HAIR, (320, 320), (3000, 1200, 320), stiff=False, **cards))
    return out
