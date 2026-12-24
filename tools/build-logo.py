"""
The game's logo in the sizes it's shown at, from assets-src/logo/nation965.webp (the owner's own).

  python tools/build-logo.py

Writes public/assets/ui/logo.webp (the opening, the menu, the credits), icon.png (a phone's home screen: the whole
logo on black) and favicon.png (a browser's tab: too small for the name, so only the 965).
"""
import os
import numpy as np
from PIL import Image, ImageFilter
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.join(ROOT, "public/assets/ui")
im = Image.open(os.path.join(ROOT, "assets-src/logo/nation965.webp")).convert("RGBA")
a = np.asarray(im).astype(np.float32)
# (the file's solid parts are a shade short of solid)
a[..., 3] = np.clip(a[..., 3] * 255 / 250, 0, 255); im = Image.fromarray(a.astype(np.uint8)); im = im.crop(im.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox())
os.makedirs(OUT, exist_ok=True)
w = 1100; im.resize((w, round(w * im.height / im.width)), Image.LANCZOS).save(os.path.join(OUT, "logo.webp"), quality=90, method=6)
def square(size, pic, share):
    o = Image.new("RGB", (size, size), (6, 8, 12)); k = size * share / pic.width; p = pic.resize((round(pic.width * k), round(pic.height * k)), Image.LANCZOS); o.paste(p, ((size - p.width) // 2, (size - p.height) // 2), p); return o
square(512, im, .9).save(os.path.join(OUT, "icon.png"), optimize=True)
# the numbers: what's green, and the pale edge just inside it
green = Image.fromarray(((a[..., 1] - np.maximum(a[..., 0], a[..., 2]) > 26) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(.8))
n = Image.fromarray(a.astype(np.uint8)); n.putalpha(green); n = n.crop(green.point(lambda v: 255 if v > 128 else 0).getbbox())
square(96, n, .94).save(os.path.join(OUT, "favicon.png"), optimize=True)
for f in ("logo.webp", "icon.png", "favicon.png"): p = os.path.join(OUT, f); print(f, Image.open(p).size, os.path.getsize(p) // 1024, "KB")
