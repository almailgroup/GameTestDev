"""Work clothes, all made up (no firm's marks): each cut like a garment that's here already, point for point, with sewing of
its own painted on, so it costs a small picture. A blank patch stands where a badge would be. And what South Asian men
wear off duty: a kurta with a worked placket, a lungi."""
import numpy as np
from scipy import ndimage

import cuts
import robes
from cuts import limb, line, step
from parts import LOW


def box(x, y, cx, cy, hx, hy, soft=0.0012):
    """a rectangle's inside (1) and its edge line"""
    d = np.maximum(np.abs(x - cx) - hx, np.abs(y - cy) - hy)
    return step(soft, -soft, d), line(d, 0.0, 0.0014)


def recipes(w, add):
    m, f = w.figs["m"], w.figs["f"]
    S = (176, 176)
    fronts = lambda p, arm: (p[..., 2] > 0.02) & (arm < 0.3)

    def alike(name, of, size, fn, mask=None, **k):
        add(name, lambda: cuts.like(w, name, of, size, fn, mask, **k))

    def button(x, y, cx, ys, r=0.0055):
        d = np.min([np.hypot(x - cx, y - q) for q in ys], 0)
        return step(r, r - 0.0012, d), line(d, r + 0.0006, 0.0010)

    def round_arm(fig, p, at, wide):
        t, _, _ = limb(fig, p, p[..., 0])
        return step(wide, wide * 0.94, np.abs(t - at))

    # ---- a coverall with reflective tape: round the chest, over the shoulders, round the arms and the shins
    def tape(p, arm):
        x, y = p[..., 0], p[..., 1]
        body = arm < 0.3
        band = lambda c, h=0.025: step(h, h - 0.0015, np.abs(y - c))
        return np.clip(band(1.20) * body + step(0.024, 0.0225, np.abs(np.abs(x) - 0.105)) * (y > 1.22) * body + round_arm(m, p, 1.45, 0.10) * (arm >= 0.3) + (band(0.36) + band(0.47)) * body, 0, 1)

    def taped(p, arm):
        x, y = p[..., 0], p[..., 1]
        k = ndimage.gaussian_gradient_magnitude(tape(p, arm), 0.8)
        fr = fronts(p, arm)
        dark, h = 0.16 * np.clip(k * 2.2, 0, 1), 0.0005 * tape(p, arm)
        for s in (1, -1):
            a, e = box(x, y, s * 0.085, 1.30, 0.050, 0.048)
            dark, h = dark + 0.22 * e * fr + 0.10 * line(y, 1.325, 0.0016) * a * fr, h + 0.0006 * a * fr
        return dark, h
    alike("coverall_m_tape", "coverall_m", (232, 232), taped, tape)

    # ---- the pump attendant's polo: shoulders and a side panel in the station's second colour, a blank patch
    def yoke(p, arm):
        x, y = p[..., 0], p[..., 1]
        a, _ = box(x, y, 0.085, 1.335, 0.030, 0.016)
        t, _, _ = limb(m, p, x)
        return np.clip(step(1.395, 1.398, y + 0.10 * np.abs(x)) * (arm < 0.6) + step(0.60, 0.61, t) * step(0.72, 0.71, t) * (arm > 0.3) + a * fronts(p, arm), 0, 1)

    def yoked(p, arm):
        k = np.clip(ndimage.gaussian_gradient_magnitude(yoke(p, arm), 0.8) * 2.2, 0, 1)
        return 0.22 * k, 0.0004 * yoke(p, arm)
    alike("station_m", "polo_m_tucked", S, yoked, yoke)

    # ---- a delivery rider's jacket: a zip, shoulders of the second colour, reflective piping
    def zipped(p, arm):
        x, y = p[..., 0], p[..., 1]
        fr = fronts(p, arm)
        teeth = 0.5 + 0.5 * np.sin(y * 2 * np.pi / 0.0045)
        return 0.45 * step(0.0042, 0.0030, np.abs(x)) * (0.5 + 0.5 * teeth) * fr + 0.20 * line(np.abs(x), 0.011, 0.0012) * fr, 0.0014 * step(0.0045, 0.002, np.abs(x)) * fr

    def rider(p, arm):
        x, y = p[..., 0], p[..., 1]
        slope = y - 0.42 * np.abs(x)
        return np.clip(step(1.285, 1.288, slope) * (arm < 0.5) + round_arm(m, p, 0.70, 0.085) * (arm >= 0.3) + step(0.011, 0.0095, np.abs(slope - 1.245)) * (arm < 0.3), 0, 1)

    def rides(p, arm):
        d, h = zipped(p, arm)
        k = np.clip(ndimage.gaussian_gradient_magnitude(rider(p, arm), 0.8) * 2.0, 0, 1)
        return d + 0.18 * k, h + 0.0004 * rider(p, arm)
    alike("rider_m", "sweatshirt_m", S, rides, rider)

    # ---- a guard's shirt: shoulder straps, two flap pockets, a blank badge
    def guard(p, arm):
        x, y = p[..., 0], p[..., 1]
        fr = fronts(p, arm)
        dark, h = np.zeros_like(x), np.zeros_like(x)
        for s in (1, -1):
            a, e = box(x, y, s * 0.078, 1.285, 0.047, 0.056)
            flap = step(1.312, 1.314, y - 0.014 * np.abs(np.abs(x) - 0.078) / 0.047) * a
            b, be = button(x, y, s * 0.078, [1.318])
            dark += fr * (0.24 * e + 0.22 * line(y - 0.014 * np.abs(np.abs(x) - 0.078) / 0.047, 1.312, 0.0016) * a + 0.10 * line(np.abs(x), 0.078, 0.004) * a * (y < 1.31) + 0.35 * be)
            h += fr * (0.0007 * a + 0.0007 * flap + 0.0012 * b)
        # (the straps lie along the top of the shoulders)
        top = (np.abs(x) > 0.085) & (np.abs(x) < 0.185) & (y > 1.38)
        strap = step(0.021, 0.0195, np.abs(p[..., 2] + 0.005)) * top
        dark += 0.22 * line(np.abs(p[..., 2] + 0.005), 0.020, 0.0016) * top
        return dark, h + 0.0010 * strap

    def badge(p, arm):
        x, y = p[..., 0], p[..., 1]
        r = np.maximum(np.abs(x - 0.078) / 0.021, np.abs(y - 1.362) / 0.014 + 0.4 * np.abs(x - 0.078) / 0.021)
        t, turn, _ = limb(m, p, x)
        sleeve = step(1.0, 0.93, np.hypot((t - 0.45) / 0.13, turn / 0.65)) * (arm > 0.3) * (x > 0)
        return np.clip(step(1.0, 0.92, r) * fronts(p, arm) + sleeve, 0, 1)
    alike("guard_m", "shirt_m_tucked", S, guard, badge)

    # ---- a cook's jacket: double-breasted, two rows of buttons, a turned cuff
    def chef(p, arm):
        x, y = p[..., 0], p[..., 1]
        fr = fronts(p, arm)
        ys = [1.36, 1.285, 1.21, 1.135, 1.06]
        lap = -0.074 - 0.02 * step(1.30, 1.42, y)
        dark, h = 0.30 * line(x, lap, 0.0018) * fr + 0.10 * line(x, lap + 0.007, 0.0012) * fr, 0.0012 * step(lap, lap + 0.003, x) * step(0.10, 0.08, x) * fr
        for cx in (-0.052, 0.052):
            b, e = button(x, y, cx, ys, 0.0075)
            dark, h = dark + 0.40 * e * fr, h + 0.0022 * b * fr
        t, _, _ = limb(m, p, x)
        return dark + 0.24 * line(t, 1.72, 0.006) * (arm > 0.3), h + 0.0012 * step(1.71, 1.73, t) * (arm > 0.3)

    def studs(p, arm):
        ys = [1.36, 1.285, 1.21, 1.135, 1.06]
        return np.clip(sum(button(p[..., 0], p[..., 1], c, ys, 0.0075)[0] for c in (-0.052, 0.052)), 0, 1) * fronts(p, arm)
    alike("chef_m", "sweatshirt_m", S, chef, studs, blur=0.7)

    # ---- a nurse's scrubs: a V-shaped neck, faced; a pocket on the chest and two below
    def scrubs(fig, low):
        neck = 1.42 if fig is m else 1.43

        def vee(p):
            x, y = np.abs(p[..., 0]), p[..., 1]
            return (y - (neck - 0.085)) * 0.60 - x   # (above 0: inside the V)

        def fn(p, arm):
            x, y = p[..., 0], p[..., 1]
            fr = fronts(p, arm)
            v = vee(p)
            dark = 0.30 * line(v, 0.0, 0.0018) * fr + 0.18 * line(v, -0.012, 0.0014) * fr
            h = 0.0012 * step(0.0, -0.002, v) * step(-0.013, -0.011, v) * fr
            for cx, cy, hx, hy in ((0.075, neck - 0.135, 0.040, 0.045), (0.082, low, 0.055, 0.060), (-0.082, low, 0.055, 0.060)):
                a, e = box(x, y, cx, cy, hx, hy)
                dark, h = dark + fr * (0.24 * e + 0.16 * line(y, cy + hy - 0.014, 0.0014) * a), h + 0.0007 * a * fr
            return dark, h

        return fn, lambda p, arm: step(-0.001, 0.001, vee(p)) * fronts(p, arm)
    alike("scrubs_m", "tshirt_m", S, *scrubs(m, 1.02))
    alike("scrubs_f", "tunic_f", S, *scrubs(f, 1.00))

    # ---- a kurta: the kameez with a worked placket and cuffs
    def worked(p, arm):
        x, y = np.abs(p[..., 0]), p[..., 1]
        fr = fronts(p, arm) & (y > 1.10)
        t, _, _ = limb(m, p, p[..., 0])
        band = step(0.024, 0.0225, x) * fr
        leaf = 0.5 + 0.5 * np.cos(y * 2 * np.pi / 0.014) * np.cos(x * 2 * np.pi / 0.016)
        cuff = step(1.74, 1.75, t) * (arm > 0.3)
        return np.clip((step(0.40, 0.60, leaf) + line(x, 0.021, 0.0018)) * band + cuff * step(0.35, 0.65, 0.5 + 0.5 * np.cos(t * 2 * np.pi / 0.05)), 0, 1)

    def kurta(p, arm):
        x, y = np.abs(p[..., 0]), p[..., 1]
        fr = fronts(p, arm) & (y > 1.10)
        return 0.22 * line(x, 0.024, 0.0016) * fr + 0.25 * line(x, 0.001, 0.0014) * fr, 0.0006 * step(0.025, 0.023, x) * fr + 0.0005 * worked(p, arm)
    alike("kurta_m", "kameez_m", S, kurta, worked)

    # ---- a lungi: a length of checked cotton wrapped round the waist and tucked, to the ankle
    def lungi():
        cut = robes.Cut(m, waist=1.00, girth=(0.215, 0.185), hem=0.10, ease=(0.008, 0.010), rows=18, hip_ease=0.016, neck_to=1.07, sleeve_to=-1)
        lap = lambda y: -0.055 + 0.10 * (1.0 - y)

        def paint(p, t, front):
            x, y = p[..., 0], p[..., 1]
            fr = front > 0.5
            knot = np.exp(-(((x + 0.02) / 0.035) ** 2 + ((y - 0.985) / 0.018) ** 2)) * fr
            return 1 - 0.30 * line(x, lap(y), 0.0022) * fr - 0.10 * line(y, 0.118, 0.0014), 0.0014 * step(lap(y), lap(y) + 0.004, x) * step(0.16, 0.10, x) * fr + 0.004 * knot
        made = w.hung("lungi_m", "m", cut, LOW, (192, 192), frames=45, pin=lambda v: np.clip((v[:, 1] - 0.985) / 0.02, 0, 1), paint=paint, bend=0.25, lods=(1500, 400, 130), waistband=1.02)
        made.part.fitted, made.part.moves = True, {}
        return cuts.turned(w, made)

    # (not made: 42 KB, 10 on a phone, for one man in a hundred. add("lungi_m", lungi) brings it back)
