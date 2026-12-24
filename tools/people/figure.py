"""The two bodies everyone is made from (a man's and a woman's), on the game's skeleton, with their
heavy, thin and muscular selves, all as MakeHuman makes them."""
import numpy as np
import cloth
import mh
import rig

BODY = 13380  # points of the base mesh that are the body itself; the rest are helpers clothes are tied to

# the average man and woman, and what "heavy", "thin" and "muscular" (BodyParams' weight and muscle at
# their ends) mean on MakeHuman's sliders
AVERAGE = {
    "m": dict(gender=1.0, age=0.52, muscle=0.52, weight=0.5, race=(0.85, 0.0, 0.15)),
    "f": dict(gender=0.0, age=0.5, muscle=0.45, weight=0.5, race=(0.85, 0.05, 0.10), cup=0.2, firm=0.6),
}
SHAPES = {
    "heavy": dict(weight=0.98),
    "thin": dict(weight=0.08),
    "muscle": dict(muscle=0.95),
}
# MakeHuman's neutral face frowns a little: people out for a walk don't
both = lambda t, k: [(f"{t.split('/')[0]}/{s}-{t.split('/')[1]}", k) for s in "lr"]
CALM = {
    "m": [("mouth/mouth-angles-up", 0.45), ("eyebrows/eyebrows-angle-up", 0.45), ("eyebrows/eyebrows-trans-up", 0.25), *both("eyes/eye-scale-incr", 0.30),
          *both("eyes/eye-bag-decr", 0.4), ("mouth/mouth-lowerlip-volume-incr", 0.2), ("mouth/mouth-cupidsbow-incr", 0.4)],
    # (its women have a man's brow, nose and jaw till they're told otherwise)
    "f": [("mouth/mouth-angles-up", 0.5), ("eyebrows/eyebrows-angle-up", 0.45), ("eyebrows/eyebrows-trans-up", 0.45), *both("eyes/eye-scale-incr", 0.55), *both("eyes/eye-corner2-up", 0.25),
          *both("eyes/eye-bag-decr", 0.8), ("mouth/mouth-lowerlip-volume-incr", 0.55), ("mouth/mouth-upperlip-volume-incr", 0.55), ("mouth/mouth-upperlip-height-incr", 0.3),
          ("mouth/mouth-cupidsbow-incr", 0.4), ("nose/nose-scale-horiz-decr", 0.35), ("nose/nose-width2-decr", 0.35), ("chin/chin-width-decr", 0.4), ("chin/chin-bones-decr", 0.4),
          ("head/head-oval", 0.35), ("mouth/mouth-laugh-lines-out", 0.3)],
}
# metres per MakeHuman decimetre (None: as tall as puts the hips where the game's are)
SCALE = {"m": None, "f": 0.109}


class Figure:
    def __init__(self, base, game, weights, sex):
        self.base, self.sex, self.game = base, sex, game
        self.sliders = AVERAGE[sex]
        self.body_dm = self.human()
        st = self.st = rig.Stand(base, self.body_dm, game, scale=SCALE[sex])
        self.skel = st.skel
        self.w = rig.body_weights(base, weights, st)
        self.rest = st.rest(st.v, self.w)
        self.easy_mats = st.easy(arms=9.0)
        self.easy = rig.skin(self.rest, self.w, self.easy_mats)
        self.shape = {}
        for k, d in SHAPES.items():
            self.shape[k] = self.variant(self.human(**d))
        self.faces = [[c[0] for c in f] for f in base.group_faces("body")]
        part = lambda *names: self.w[:, [i for i, n in enumerate(self.skel.names) if n.startswith(names)]].sum(1)
        self.arm = part("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky")
        self.hand = part("hand", "thumb", "index", "middle", "ring", "pinky")
        self.leg = part("thigh", "calf", "foot", "ball")
        self.head = part("Head")
        self.neck = part("neck_01", "Head")
        # what cloth is dropped on: the body with its chest evened out, or every detail of it shows through
        self.under = self.easy[:BODY].copy()
        on = np.clip((self.st.v[:BODY, 1] - 1.12) / 0.06, 0, 1) * np.clip((1.46 - self.st.v[:BODY, 1]) / 0.05, 0, 1) * np.clip((self.st.v[:BODY, 2] - 0.02) / 0.04, 0, 1) * (self.arm[:BODY] < 0.4)
        near = cloth.neighbours(BODY, self.faces)
        for _ in range(50):
            self.under += (0.6 * on)[:, None] * (near @ self.under - self.under)
        # (filled out to it, never drawn in: the skin itself must stay inside the cloth)
        n = cloth.normals(self.easy[:BODY], self.faces)
        out = ((self.under - self.easy[:BODY]) * n).sum(1, keepdims=True)
        self.under = self.easy[:BODY] + n * np.maximum(out, 0)
        self.height = float(st.v[:BODY, 1].max())

    def human(self, **more):
        k = {**self.sliders, **more}
        k["extra"] = [*CALM[self.sex], *k.get("extra", ())]
        return mh.human(self.base, k.pop("gender"), **k)

    def variant(self, dm):
        """another body (decimetres) on this one's skeleton: its points at rest and standing easy"""
        st = rig.Stand(self.base, dm, self.game, skel=self.skel, scale=self.st.scale)
        r = st.rest(st.v, self.w)
        return dict(dm=dm, st=st, rest=r, easy=rig.skin(r, self.w, self.easy_mats))

    def bone(self, name):
        return self.skel.index[name]

    def at(self, name, mats=None):
        i = self.bone(name)
        m = (self.easy_mats if mats is None else mats)[i]
        return m[:3, :3] @ self.skel.p[i] + m[:3, 3]

    def wear(self, clothes):
        """MakeHuman clothes on this body: points at rest, their weights, and their moves for each shape"""
        cw = np.clip(clothes.w, 0, None)
        cw = cw / np.maximum(1e-9, cw.sum(1, keepdims=True))
        w = np.einsum("nk,nkb->nb", cw, self.w[clothes.ref])
        w /= w.sum(1, keepdims=True)

        def on(st, dm):
            v = clothes.fit(dm) * st.scale + st.shift
            return st.rest(v, w)

        r = on(self.st, self.body_dm)
        return r, w, {k: on(s["st"], s["dm"]) - r for k, s in self.shape.items()}


def load(data, rig_json):
    base = mh.Base(data)
    game, _, poses = rig.load(rig_json)
    w = mh.rig_weights(base)
    return {s: Figure(base, game, w, s) for s in ("m", "f")}, {p["name"]: p for p in poses}
