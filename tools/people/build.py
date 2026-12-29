"""Builds the people of Kuwait: public/assets/characters/people/ (see ASSETS.md, "People").

    python tools/people/build.py --mpfb DIR --packs DIR --sketchfab DIR --rig rig.json --photos DIR --cache DIR [--only NAME ...]

Needs Python 3.13 with bpy, numpy, scipy, pillow and meshoptimizer (all on PyPI).
  --mpfb       the unzipped MPFB extension for Blender (its data/ folder: MakeHuman's base mesh, targets, skin weights)
  --packs      MakeHuman Community's asset packs, each unzipped in a folder of its own name (see SOURCES)
  --sketchfab  one folder per model id, holding model.glb (see SOURCES)
  --rig        from: node tools/people/export-rig.mjs rig.json
  --photos     two photographs of cloth: Fabric001_1K-JPG_Color.jpg (ambientCG, CC0), denim_fabric_diff.jpg (Poly Haven, CC0)
  --cache      where finished pieces are kept (the cloth takes minutes); --only makes just these again
"""
import argparse
import os
import pickle
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402

import wardrobe  # noqa: E402
import pack  # noqa: E402
import paint  # noqa: E402

if __name__ == "__main__":
    a = argparse.ArgumentParser()
    for n in ("mpfb", "packs", "sketchfab", "rig", "cache"):
        a.add_argument("--" + n, required=True)
    a.add_argument("--out", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../public/assets/characters/people"))
    a.add_argument("--photos", required=True)
    a.add_argument("--only", nargs="*")
    a.add_argument("--skip-pack", action="store_true")
    o = a.parse_args()
    os.makedirs(o.cache, exist_ok=True)
    t0 = time.time()
    say = lambda *x: print(f"[{time.time() - t0:6.0f}s]", *x, flush=True)
    w = wardrobe.Wardrobe(o.mpfb, o.packs, o.sketchfab, o.rig, o.cache, say)
    made = {}
    for name, make in w.recipes():
        f = os.path.join(o.cache, name + ".pkl")
        if os.path.exists(f) and not (o.only and name in o.only):
            made[name] = pickle.load(open(f, "rb"))
            continue
        if o.only and name not in o.only:
            say("missing, not asked for:", name)
            continue
        say(name)
        made[name] = make()
        pickle.dump(made[name], open(f, "wb"))
    if not o.skip_pack:
        pack.write(w, made, o.out, paint.photographs(o.photos), say)
