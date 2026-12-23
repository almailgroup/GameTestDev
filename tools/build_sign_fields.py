#!/usr/bin/env python3
"""
Bakes Kuwait's road signs into the picture the real-size world draws them from: not their colours but
how far each point is from the edge of each colour (a distance field a colour), so a sign's edge is as
sharp from the driver's seat as from across the road, at a quarter of the size a picture that fine would be.

  python3 tools/build_sign_fields.py <folder with the pictures>

The pictures: each sign's SVG in Wikimedia Commons' Category:SVG road signs in Kuwait, as Commons itself
draws it 480 px wide (https://commons.wikimedia.org/w/thumb.php?f=<file>&w=480), named as on Commons with
_ for spaces and .png for .svg.

The three channels: R how far inside the red, G the black, B the sign's ground (blue, green or yellow:
which, each sign's list entry says); what's in none is white. 0.5 is the edge, one step of `REACH` texels
either way the end. A colour goes on under the ones over it (ground, black, red), so no line of white shows
between two that touch.

Writes public/assets/signs/sign-fields.webp (lossless) and src/world/real/roadside/signArt.ts (where each
sign is, its shape and its real size). Needs numpy and Pillow.
"""
import sys
import numpy as np
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else sys.exit(__doc__)
CELL, PAD, REACH, FINE, W = 160, 4, 4, 3, 1024
RED, BLACK, WHITE, BLUE, GREEN, YELLOW = range(6)
INK = np.array([[227, 16, 24], [0, 0, 0], [255, 255, 255], [0, 98, 184], [0, 118, 78], [255, 199, 0]], float)
GROUND = {"blue": BLUE, "green": GREEN, "yellow": YELLOW}

# id, Commons file, shape, real width (m; the smaller, town sizes), its ground's colour, part of the picture (a plate under a sign)
SIGNS = [
    ("stop", "KW road sign 400", "octagon", 0.75, None),
    ("give-way", "Kuwait - Give Way", "give-way", 0.9, "yellow"),
    ("give-way-plate", "KW road sign 401", "rect", 0.62, None, (0.09, 0.53, 0.91, 1.0)),
    ("speed-45", "KW road sign 441-45", "round", 0.75, None),
    ("speed-60", "KW road sign 441-60", "round", 0.75, None),
    ("speed-80", "KW road sign 441-80", "round", 0.75, None),
    ("speed-100", "KW road sign 441-100", "round", 0.75, None),
    ("speed-120", "KW road sign 441-120", "round", 0.75, None),
    ("no-entry", "KW road sign 421", "round", 0.75, None),
    ("no-u-turn", "KW road sign 418", "round", 0.75, None),
    ("no-overtaking", "KW road sign 431", "round", 0.75, None),
    ("no-parking", "KW road sign 436", "round", 0.6, None),
    ("roundabout", "KW road sign 414", "round", 0.75, "blue"),
    ("ahead-only", "KW road sign 415", "rect", 0.5, "blue"),
    ("crossing", "KW road sign 305", "rect", 0.6, "blue"),
    ("no-through-road", "KW road sign 329", "rect", 0.6, "blue"),
    ("motorway", "KW road sign 444", "rect", 0.9, "green"),
    ("warn-crossroads", "KW road sign 500", "triangle", 0.9, None),
    ("warn-side-left", "KW road sign 501L", "triangle", 0.9, None),
    ("warn-side-right", "KW road sign 501R", "triangle", 0.9, None),
    ("warn-merge", "KW road sign 505R", "triangle", 0.9, None),
    ("warn-roundabout", "KW road sign 507", "triangle", 0.9, None),
    ("warn-bends", "KW road sign 510R", "triangle", 0.9, None),
    ("warn-signals", "KW road sign 529", "triangle", 0.9, "yellow"),
    ("warn-crossing", "KW road sign 531", "triangle", 0.9, None),
    ("warn-animals", "KW road sign 532", "triangle", 0.9, None),
]

R = REACH * FINE
offs = sorted(((dx * dx + dy * dy) ** 0.5, dx, dy) for dx in range(-R, R + 1) for dy in range(-R, R + 1) if 0 < dx * dx + dy * dy <= R * R)


def moved(a, dx, dy, fill):
    b = np.full_like(a, fill)
    h, w = a.shape
    b[max(0, dy):h + min(0, dy), max(0, dx):w + min(0, dx)] = a[max(0, -dy):h + min(0, -dy), max(0, -dx):w + min(0, -dx)]
    return b


def filled(c, wild):
    """each wild point given the colour of the nearest that isn't"""
    c, left = c.copy(), wild.copy()
    src = np.where(wild, -1, c)
    for _, dx, dy in offs:
        if not left.any():
            break
        m = moved(src, dx, dy, -1)
        take = left & (m >= 0)
        c[take] = m[take]
        left &= ~take
    c[left] = WHITE
    return c


def field(m):
    """0 … 1: how far inside `m` (0.5 on its edge)"""
    d = np.full(m.shape, float(R))
    for k, dx, dy in offs:
        other = moved(m.astype(np.int8), dx, dy, -1)
        hit = (other >= 0) & (other != m) & (d > k)
        d[hit] = k
    return 0.5 + np.where(m, d - 0.5, 0.5 - d) / (2 * R)


def cell(entry):
    name, part = entry[1].replace(" ", "_"), entry[5] if len(entry) > 5 else None
    im = Image.open(f"{SRC}/{name}.png").convert("RGBA")
    if part:
        im = im.crop(tuple(round(v * (im.width if i % 2 == 0 else im.height)) for i, v in enumerate(part)))
    a = np.asarray(im)[:, :, 3] > 128
    ys, xs = np.where(a)
    im = im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    k = CELL / max(im.size)
    pw, ph = round(im.width * k), round(im.height * k)
    im = im.resize((pw * FINE, ph * FINE), Image.LANCZOS)
    full = np.zeros(((ph + 2 * PAD) * FINE, (pw + 2 * PAD) * FINE, 4), np.uint8)
    e = PAD * FINE
    full[e:e + ph * FINE, e:e + pw * FINE] = np.asarray(im)
    rgb, out = full[:, :, :3].astype(float), full[:, :, 3] <= 128
    ok = [RED, BLACK, WHITE] + ([GROUND[entry[4]]] if entry[4] else []) + ([GREEN] if entry[0] == "warn-signals" else [])
    far = ((rgb[:, :, None, :] - INK[ok]) ** 2).sum(3)
    c = np.array(ok)[np.argmin(far, 2)]
    # (the shades along an edge are neither side's colour, and may look like a third: they go by the nearest plain one)
    c = filled(c, out | (far.min(2) > 45 ** 2))
    # (the lights' green is drawn where another sign has its black: signArt.ts says so)
    if entry[0] == "warn-signals":
        c[c == GREEN] = BLACK
    fields = [field(c == RED), field(filled(c, c == RED) == BLACK),
              field(filled(c, (c == RED) | (c == BLACK)) == GROUND[entry[4]]) if entry[4] else np.zeros(c.shape)]
    h, w = c.shape
    return pw, ph, [f.reshape(h // FINE, FINE, w // FINE, FINE).mean((1, 3)) for f in fields]


cells = [cell(s) for s in SIGNS]
x = y = row = 0
at = []
for pw, ph, _ in cells:
    w, h = pw + 2 * PAD, ph + 2 * PAD
    if x + w > W:
        x, y, row = 0, y + row, 0
    at.append((x, y))
    x += w
    row = max(row, h)
H = 1
while H < y + row:
    H *= 2
pic = np.zeros((H, W, 3))
for (x, y), (pw, ph, f) in zip(at, cells):
    for i in range(3):
        pic[y:y + ph + 2 * PAD, x:x + pw + 2 * PAD, i] = f[i]
Image.fromarray(np.round(pic * 255).astype(np.uint8)).save("public/assets/signs/sign-fields.webp", lossless=True, quality=100, method=6)

rows = []
for s, (x, y), (pw, ph, _) in zip(SIGNS, at, cells):
    g = f'"{s[4]}"' if s[4] else "null"
    rows.append(f'  "{s[0]}": {{ x: {x + PAD}, y: {y + PAD}, pw: {pw}, ph: {ph}, shape: "{s[2]}", w: {s[3]}, h: {round(s[3] * ph / pw, 3)}, ground: {g} }},')
open("src/world/real/roadside/signArt.ts", "w").write(f"""// Written by tools/build_sign_fields.py from the Commons SVGs (see public/assets/signs/CREDITS.md): don't edit.

import type {{ RoadSignShape }} from "../../kit/roadSigns";

/** the picture of the signs' distance fields: its file in public/assets/signs, its size, px, and how many texels an edge's field reaches either way */
export const SIGN_FIELDS = {{ file: "sign-fields.webp", w: {W}, h: {H}, reach: {REACH} }} as const;

/** each sign: where it is in the picture (x, y from its top left, pw by ph, px), its shape, its real width and height (m), and its ground's colour (null: it has none but white) */
export const SIGN_ART = {{
{chr(10).join(rows)}
}} as const satisfies Record<string, {{ x: number; y: number; pw: number; ph: number; shape: RoadSignShape; w: number; h: number; ground: "blue" | "green" | "yellow" | null }}>;

export type SignId = keyof typeof SIGN_ART;
""")
print(f"{len(SIGNS)} signs, {W} x {H}")
