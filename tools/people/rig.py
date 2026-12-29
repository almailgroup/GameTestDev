"""Standing MakeHuman's body on the game's skeleton, and posing it.

MakeHuman's body stands with its arms down and out; the game's skeleton rests with its arms straight
out ("T"). Each bone's place and turn is found on both, and the body is moved from one to the other by
undoing the skinning exactly (each point goes through the inverse of its own blended matrix), so that
the body is *exactly* MakeHuman's when the arms hang down: the pose people are nearly always near.

Metres, y up, the face looks to +z, +x is the person's left (as in the game).
"""
import json
import numpy as np
from scipy.spatial import cKDTree

FINGERS = ["thumb", "index", "middle", "ring", "pinky"]

# How the back and head are turned (degrees, + is forward and down) in the game's clips of someone just
# standing, measured on its skeleton: the clips come from a body whose rest curves otherwise. A person
# standing upright is taken to have their bones turned (nearly) this way, so they stand straight and
# look ahead, instead of stooping and looking at the ground.
UPRIGHT = {"pelvis": -8, "spine_01": -7, "spine_02": 4, "spine_03": 11, "neck_01": 12, "Head": 11}


# how thick the soles people stand on are, m
SOLE = 0.022


def quat_mat(q):
    x, y, z, w = np.asarray(q, float) / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def unit(v):
    v = np.asarray(v, float)
    return v / max(1e-12, np.linalg.norm(v))


def frame(along, across):
    """a turn whose first axis is `along` and whose second is as near `across` as can be"""
    x = unit(along)
    y = unit(np.asarray(across) - x * np.dot(across, x))
    return np.stack([x, y, np.cross(x, y)], 1)


def swing(a, b):
    """the smallest turn from direction a to direction b"""
    a, b = unit(a), unit(b)
    c = np.dot(a, b)
    v = np.cross(a, b)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c) if c > -0.9999 else np.diag([-1.0, -1.0, 1.0])


def pitch(deg):
    """a turn about x: + looks down"""
    c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def rigid(R, src, dst, S=None):
    """the 4x4 that turns by R about src and carries src to dst (stretching by S first)"""
    M = np.eye(4)
    A = R if S is None else R @ S
    M[:3, :3] = A
    M[:3, 3] = dst - A @ src
    return M


class Skeleton:
    """The game's bones in their rest ("T") pose: name, parent, place and turn."""

    def __init__(self, rows):
        self.names = [r["name"] for r in rows]
        self.index = {n: i for i, n in enumerate(self.names)}
        self.parent = [self.index[r["parent"]] if r["parent"] else -1 for r in rows]
        self.p = np.array([r["p"] for r in rows])
        self.R = np.array([quat_mat(r["q"]) for r in rows])
        self.rows = rows

    def copy(self):
        s = Skeleton(self.rows)
        s.p = self.p.copy()
        return s

    def local(self):
        """each bone's turn and place from its parent"""
        out = []
        for i, u in enumerate(self.parent):
            if u < 0:
                out.append((self.R[i], self.p[i]))
            else:
                out.append((self.R[u].T @ self.R[i], self.R[u].T @ (self.p[i] - self.p[u])))
        return out

    def pose(self, pose):
        """bone matrices (what skinning multiplies a rest point by) for a pose from export-rig.mjs"""
        L = self.local()
        W = np.zeros((len(self.names), 4, 4))
        out = np.zeros_like(W)
        rot = pose["rot"]
        for i, u in enumerate(self.parent):
            R, p = L[i]
            n = self.names[i]
            if n in rot:
                R = quat_mat(rot[n])
            if n == "pelvis" and "pelvis" in pose:
                p = np.asarray(pose["pelvis"], float)
            M = np.eye(4)
            M[:3, :3] = R
            M[:3, 3] = p
            W[i] = M if u < 0 else W[u] @ M
            B = np.eye(4)
            B[:3, :3] = self.R[i].T
            B[:3, 3] = -self.R[i].T @ self.p[i]
            out[i] = W[i] @ B
        return out


def skin(v, w, mats):
    """points v (n,3), weights w (n, bones)"""
    M = np.einsum("nb,bij->nij", w, mats)
    return np.einsum("nij,nj->ni", M[:, :3, :3], v) + M[:, :3, 3]


class Stand:
    """One MakeHuman body (its points `v`, decimetres) stood on the game's skeleton `game` (a Skeleton)."""

    def __init__(self, base, v, game, skel=None, scale=None, sole=0.018):
        self.base = base
        J = lambda n: base.joint(v, "joint-" + n)
        y0 = v[:13380, 1].min()
        hip = J("l-upper-leg")
        g = game
        G = lambda n: g.p[g.index[n]]
        # the whole body's size: its hips where the game's are, standing on shoe soles
        if scale is None:
            scale = (G("thigh_l")[1] - sole) / (hip[1] - y0)
        s = self.scale = scale
        # (the hips' middle over the game's)
        self.shift = np.array([0, G("thigh_l")[1] - s * hip[1], G("thigh_l")[2] - s * hip[2]])
        A = lambda n: J(n) * s + self.shift
        self.v = v * s + self.shift
        # -- joints as the body stands
        up = {n: pitch(d) for n, d in UPRIGHT.items()}
        a = {"neck_01": A("neck"), "Head": A("head"), "root": np.zeros(3)}
        hips = lambda n: G(n) * [0, 1, 1]
        a["pelvis"] = hips("thigh_l") - up["pelvis"] @ (hips("thigh_l") - hips("pelvis"))
        for u, k in (("pelvis", "spine_01"), ("spine_01", "spine_02"), ("spine_02", "spine_03")):
            a[k] = a[u] + up[u] @ (hips(k) - hips(u))
        for S in ("l", "r"):
            a[f"clavicle_{S}"] = A(f"{S}-clavicle")
            a[f"upperarm_{S}"] = A(f"{S}-shoulder")
            a[f"lowerarm_{S}"] = A(f"{S}-elbow")
            a[f"hand_{S}"] = A(f"{S}-hand")
            a[f"thigh_{S}"] = A(f"{S}-upper-leg")
            a[f"calf_{S}"] = A(f"{S}-knee")
            a[f"foot_{S}"] = A(f"{S}-ankle")
            a[f"ball_{S}"] = A(f"{S}-foot-1")
            a[f"ball_leaf_{S}"] = A(f"{S}-foot-2")
            for fi, f in enumerate(FINGERS):
                for j in (1, 2, 3):
                    a[f"{f}_0{j}_{S}"] = A(f"{S}-finger-{fi + 1}-{j}")
                a[f"{f}_04_leaf_{S}"] = A(f"{S}-finger-{fi + 1}-4")
        self.a = a
        # -- the skeleton people get: the game's legs and hips; the rest where the body's joints are
        if skel is None:
            skel = g.copy()
            put = lambda n, p: skel.p.__setitem__(skel.index[n], p)
            chest = lambda p: G("spine_03") + up["spine_03"].T @ (p - a["spine_03"])
            put("neck_01", chest(a["neck_01"] * [0, 1, 1]))
            put("Head", skel.p[skel.index["neck_01"]] + up["neck_01"].T @ ((a["Head"] - a["neck_01"]) * [0, 1, 1]))
            for S, d in (("l", 1), ("r", -1)):
                m = lambda n: (a[n + "_l"] + a[n + "_r"] * [-1, 1, 1]) / 2 * [d, 1, 1]
                put(f"clavicle_{S}", chest(m("clavicle")))
                sh = chest(m("upperarm"))
                put(f"upperarm_{S}", sh)
                L = lambda p, q: (np.linalg.norm(a[p + "_l"] - a[q + "_l"]) + np.linalg.norm(a[p + "_r"] - a[q + "_r"])) / 2
                x = np.array([d, 0, 0])
                el = sh + x * L("upperarm", "lowerarm")
                put(f"lowerarm_{S}", el)
                ha = el + x * L("lowerarm", "hand")
                put(f"hand_{S}", ha)
                # the fingers: their knuckles where this hand's are, each joint on from there the game's way (its hinges
                # stay as its clips turn them) as far as this hand's own is: under the creases, or it bends between them
                H = frame(a[f"middle_01_{S}"] - a[f"hand_{S}"], a[f"index_01_{S}"] - a[f"pinky_01_{S}"])
                H0 = frame(G(f"middle_01_{S}") - G(f"hand_{S}"), G(f"index_01_{S}") - G(f"pinky_01_{S}"))
                for f in FINGERS:
                    at = ha + H0 @ H.T @ (a[f"{f}_01_{S}"] - a[f"hand_{S}"])
                    put(f"{f}_01_{S}", at)
                    for j, k in (("01", "02"), ("02", "03"), ("03", "04_leaf")):
                        at = at + unit(G(f"{f}_{k}_{S}") - G(f"{f}_{j}_{S}")) * np.linalg.norm(a[f"{f}_{k}_{S}"] - a[f"{f}_{j}_{S}"])
                        put(f"{f}_{k}_{S}", at)
        self.skel = skel
        T = lambda n: skel.p[skel.index[n]]
        # -- how each bone is turned as the body stands, from its rest
        names = skel.names
        turn = {n: up.get(n, np.eye(3)) for n in names}
        turn["clavicle_l"] = turn["clavicle_r"] = up["spine_03"]
        stretch = {}
        for S, d in (("l", 1), ("r", -1)):
            ua, lo, hd = f"upperarm_{S}", f"lowerarm_{S}", f"hand_{S}"
            u, f = a[lo] - a[ua], a[hd] - a[lo]
            # the elbow bends in this plane; straight out with the palms down, it would bend forwards (about y)
            n = np.cross(u, f)
            n = unit(n) if np.linalg.norm(n) > 1e-4 else np.array([0, -d, 0])
            rest = frame([d, 0, 0], [0, -d, 0])
            turn[ua] = frame(u, n) @ rest.T
            turn[lo] = frame(f, n) @ rest.T
            # the hand: along the middle finger, and across the knuckles
            along = a[f"middle_01_{S}"] - a[hd]
            cross = a[f"index_01_{S}"] - a[f"pinky_01_{S}"]
            along0 = T(f"middle_01_{S}") - T(hd)
            cross0 = T(f"index_01_{S}") - T(f"pinky_01_{S}")
            turn[hd] = frame(along, cross) @ frame(along0, cross0).T
            for f_ in FINGERS:
                for j, k in (("01", "02"), ("02", "03"), ("03", "04_leaf")):
                    n = f"{f_}_{j}_{S}"
                    to = a[f"{f_}_{k}_{S}"] - a[n]
                    was = turn[hd] @ (T(f"{f_}_{k}_{S}") - T(n))
                    turn[n] = swing(was, to) @ turn[hd]
                turn[f"{f_}_04_leaf_{S}"] = turn[f"{f_}_03_{S}"]
            th, ca, fo, ba = f"thigh_{S}", f"calf_{S}", f"foot_{S}", f"ball_{S}"
            turn[th] = swing(T(ca) - T(th), a[ca] - a[th])
            turn[ca] = swing(T(fo) - T(ca), a[fo] - a[ca])
            # feet flat, pointing as they stand
            fa, ft = (a[ba] - a[fo]) * [1, 0, 1], (T(ba) - T(fo)) * [1, 0, 1]
            turn[fo] = swing(ft, fa)
            turn[ba] = turn[fo]
            turn[f"ball_leaf_{S}"] = turn[fo]
            # a leg bone as long as the game's: stretched along itself
            for n, m in ((th, ca), (ca, fo)):
                L0, L1 = np.linalg.norm(T(m) - T(n)), np.linalg.norm(a[m] - a[n])
                ax = unit(T(m) - T(n))
                stretch[n] = np.eye(3) + (L1 / L0 - 1) * np.outer(ax, ax)
        self.turn = turn
        # the feet: the game's ankles are higher off the ground than a bare foot's (its people wear shoes),
        # and its toes' joints lower; the foot is made that much taller, and flat, on SOLE m of shoe
        pivot = {n: T(n) for n in names}
        ground = self.v[:13380, 1].min()
        for S in ("l", "r"):
            fo, ba = f"foot_{S}", f"ball_{S}"
            k = (T(fo)[1] - SOLE) / (a[fo][1] - ground)
            for n in (fo, ba, f"ball_leaf_{S}"):
                stretch[n] = np.diag([1, 1 / k, 1])
            for n in (ba, f"ball_leaf_{S}"):
                pivot[n] = T(n) + [0, SOLE + k * (a[n][1] - ground) - T(n)[1], 0]
        # rest -> as it stands, one matrix a bone
        self.mats = np.array([rigid(turn[n], pivot[n], a.get(n, T(n)), stretch.get(n)) for n in names])

    def easy(self, legs=0.35, arms=14.0):
        """bone matrices for standing easy: as the body stands, but with the feet nearer together
        (`legs`: how much of MakeHuman's wide stance is kept) and the arms nearer the sides (degrees):
        how clothes are hung on people, since they hang as they're nearly always seen"""
        sk = self.skel
        turn = dict(self.turn)
        for S, d in (("l", 1), ("r", -1)):
            down = np.radians(-d * arms)
            R = np.array([[np.cos(down), -np.sin(down), 0], [np.sin(down), np.cos(down), 0], [0, 0, 1]])
            for n in sk.names:
                if n.endswith("_" + S) and not n.startswith(("clavicle", "thigh", "calf", "foot", "ball")):
                    turn[n] = R @ turn[n]
            for n in (f"thigh_{S}", f"calf_{S}", f"foot_{S}"):
                ax = turn[n] - turn[n].T
                v = np.array([ax[2, 1], ax[0, 2], ax[1, 0]]) / 2
                ang = np.arcsin(min(1, np.linalg.norm(v)))
                k = unit(v)
                K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
                turn[n] = np.eye(3) + np.sin(ang * legs) * K + (1 - np.cos(ang * legs)) * K @ K
            for n in (f"ball_{S}", f"ball_leaf_{S}"):
                turn[n] = turn[f"foot_{S}"]
        at = {}
        out = []
        for i, n in enumerate(sk.names):
            u = sk.parent[i]
            if u < 0:
                at[n] = sk.p[i].copy()
            elif n == "pelvis":
                at[n] = self.a["pelvis"].copy()
            else:
                m = sk.names[u]
                at[n] = at[m] + turn[m] @ (sk.p[i] - sk.p[u])
            out.append(rigid(turn[n], sk.p[i], at[n]))
        return np.array(out)

    def rest(self, v, w, mats=None):
        """points as the body stands (n,3), weighted w: where they go in the rest pose (skinning undone)"""
        M = np.einsum("nb,bij->nij", w, self.mats if mats is None else mats)
        I = np.linalg.inv(M)
        return np.einsum("nij,nj->ni", I[:, :3, :3], v) + I[:, :3, 3]


def body_weights(base, mh_weights, stand):
    """MakeHuman's own skin weights, as a (points, bones) table for the game's bones, with the back's
    three bones sharing the trunk at the game's joint heights."""
    sk = stand.skel
    n = len(base.v)
    w = np.zeros((n, len(sk.names)))
    for b, (i, x) in mh_weights.items():
        name = {"head": "Head", "Root": "pelvis"}.get(b, b)
        if name in sk.index:
            np.add.at(w[:, sk.index[name]], i, x)
    s = w.sum(1)
    lost = s < 1e-6
    w[~lost] /= s[~lost, None]
    w[lost, sk.index["Head"]] = 1
    # (the pad of MakeHuman's left middle finger goes half with the ring finger's tip: its fingers are weighted as the right's)
    left = np.nonzero(w[:13380, [k for k, b in enumerate(sk.names) if b.endswith("_l") and b.startswith(tuple(FINGERS))]].sum(1) > 0)[0]
    far, twin = cKDTree(base.v[:13380]).query(base.v[left] * [-1, 1, 1])
    assert far.max() < 0.02, far.max()
    over = np.array([sk.index.get(b[:-2] + "_r", k) if b.endswith("_l") else sk.index.get(b[:-2] + "_l", k) if b.endswith("_r") else k for k, b in enumerate(sk.names)])
    w[left] = w[twin][:, over]
    sp = [sk.index[b] for b in ("spine_01", "spine_02", "spine_03")]
    trunk = w[:, sp].sum(1)
    y = stand.v[:, 1]

    def step(e, r):
        t = np.clip((y - (e - r)) / (2 * r), 0, 1)
        return t * t * (3 - 2 * t)

    up2, up3 = step(stand.a["spine_02"][1], 0.07), step(stand.a["spine_03"][1], 0.07)
    w[:, sp[0]] = trunk * (1 - up2)
    w[:, sp[1]] = trunk * (up2 - up2 * up3)
    w[:, sp[2]] = trunk * up2 * up3
    return w / w.sum(1, keepdims=True)


def load(path):
    j = json.load(open(path))
    return Skeleton(j["male"]), Skeleton(j["female"]), j["poses"]
