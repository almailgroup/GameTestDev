"""Shoes past the first pairs: a laced dress shoe, a slip-on trainer; a woman's loafer, a flat with a strap, an open
leather sandal. Their shapes from MakeHuman's makers, the pictures evened out to grey and given back their seams; no
maker's marks. Cut like the laced one, at the price of a small picture: a buckled shoe and a man's loafer."""
import numpy as np

import cuts
import sandals
from cuts import line, step
from parts import SHOE


def recipes(w, add):
    def pair(name, sex, asset, size=(144, 144), flat=0.3, wash=0.7, lods=(1000, 230, 90), **k):
        add(name, lambda: w.worn(name, sex, asset, SHOE, size, lods, flat=flat, wash=wash, **k))

    pair("oxford_m", "m", "mindfront_shoes_oxford_male")
    # (left out for its price, 24 KB and 7 on a phone, nearly all of it under a trouser leg)
    # pair("boots_m", "m", "toigo_ankle_boots_male", size=(128, 128))
    pair("sneakers_m_slip", "m", "punkduck_comfortable_sneakers")
    # (left out too, 35 KB and 12 on a phone: straps this thin will not thin out further off)
    # pair("slides_m", "m", "elvs_male_flip_flop_sandals1", size=(128, 128), lods=(900, 230, 90))
    pair("loafers_f", "f", "mindfront_shoes_oxford_female", flat=0.7)
    pair("flats_f_strap", "f", "toigo_mj_cloth_shoes", size=(128, 128), flat=0.7)
    add("sandals_f", lambda: sandals.sandals(w, "sandals_f", "f"))

    def axis(name):
        """how far to the side of a shoe's own middle line a place is, and how far along it (0 the heel, 1 the toe)"""
        P = w.finished(name).part
        q = P.pose[P.pose[:, 1] < 0.09]
        x, z = np.abs(q[:, 0]), q[:, 2]
        lo, hi = z.min(), z.max()
        ks = np.linspace(lo + 0.02, hi - 0.02, 12)
        mid = np.array([(x[np.abs(z - k) < 0.018].min() + x[np.abs(z - k) < 0.018].max()) / 2 for k in ks])
        fit = np.polyfit(ks, mid, 2)
        return lambda p: (np.abs(p[..., 0]) - np.polyval(fit, p[..., 2]), (p[..., 2] - lo) / (hi - lo))

    def loafer(name):
        side = axis(name)

        def fn(p, arm):
            d, k = side(p)
            y = p[..., 1]
            # an apron stitched round the toes, and a strap across the instep with a slot cut in it
            up = step(0.030, 0.036, y)
            rim = np.hypot(d / 0.030, (k - 0.60) / 0.27) * (k > 0.60) + (np.abs(d) / 0.030) * (k <= 0.60)
            apron = line(rim, 1.0, 0.055) * up * (k > 0.46)
            strap = step(0.455, 0.465, k) * step(0.565, 0.555, k) * up
            slot = step(0.012, 0.010, np.abs(d)) * line(k, 0.51, 0.008) * up
            return 0.30 * apron + 0.22 * (line(k, 0.460, 0.004) + line(k, 0.560, 0.004)) * up + 0.5 * slot, 0.0012 * apron + 0.0011 * strap - 0.001 * slot
        return fn

    def monk(name):
        side = axis(name)

        def fn(p, arm):
            d, k = side(p)
            y = p[..., 1]
            up = step(0.040, 0.046, y)
            at = k - 0.40 - 0.10 * (y - 0.06) / 0.04
            strap = step(-0.052, -0.044, at) * step(0.052, 0.044, at) * up * step(0.72, 0.60, k)
            cap = line(k + 0.35 * (d / 0.04) ** 2 * 0.1, 0.80, 0.006) * step(0.022, 0.028, y)
            return 0.24 * (line(at, -0.048, 0.005) + line(at, 0.048, 0.005)) * up + 0.28 * cap, 0.0014 * strap - 0.0006 * cap

        def buckle(p, arm):
            d, k = side(p)
            at = k - 0.40 - 0.10 * (p[..., 1] - 0.06) / 0.04
            r = np.maximum(np.abs(at) / 0.045, np.abs(p[..., 1] - 0.062) / 0.012)
            return step(1.05, 0.95, r) * step(0.55, 0.65, r) * (d > 0.012)
        return fn, buckle

    add("loafers_m", lambda: cuts.like(w, "loafers_m", "oxford_m", (128, 128), loafer("oxford_m"), plain=1.0))
    add("monk_m", lambda: cuts.like(w, "monk_m", "oxford_m", (128, 128), *monk("oxford_m"), plain=1.0))
