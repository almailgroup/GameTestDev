"""A piece of a person (the skin, a garment, hair, a hat ...) as a mesh, and what is done to every one:
split at the uv seams, shaded, thinned for each distance, tied to the skin under it."""
import ctypes
import hashlib, types
import numpy as np
import meshoptimizer as mo
from meshoptimizer.simplifier import lib as _lib
import bpy  # noqa: F401  (brings mathutils)
from mathutils.bvhtree import BVHTree
import cloth

# (the Python package leaves this one call's argument types out, and passes its sizes as 32-bit)
_p, _z, _f = ctypes.c_void_p, ctypes.c_size_t, ctypes.c_float
_lib.meshopt_simplifyWithAttributes.argtypes = [_p, _p, _z, _p, _z, _z, _p, _z, _p, _z, _p, _z, _f, ctypes.c_uint, _p]
_lib.meshopt_simplifyWithAttributes.restype = _z

# what each point of a person is coloured by: a tint per slot (see src/engine/character/people/look.ts)
RAW, SKIN, HAIR, TOP, LOW, SHOE, HEAD, OVER, TRIM, GEAR = range(10)
FLAG_SKIRT = 1  # hangs round the legs: the shader keeps it outside both


class Part:
    def __init__(self, name, sex, p, faces, uv, W, slot, tile, moves=None, pose=None, normals=None, flags=0, back=None, bone=None):
        """p: points at rest; faces: polygons; uv: per polygon corner (v down, 0..1 in the tile);
        W: weights (n, bones); pose: the points as they stand easy (for shading); moves: {shape: points' moves}"""
        self.name, self.sex, self.tile = name, sex, tile
        n = len(p)
        self.bones = W.shape[1]
        slot = np.broadcast_to(np.asarray(slot), (n,)).astype(int)
        flags = np.broadcast_to(np.asarray(flags), (n,)).astype(int)
        # one point per place and uv
        seen, src, tu, tris = {}, [], [], []
        for q, u in zip(faces, uv):
            ids = []
            for i, t in zip(q, u):
                k = (int(i), round(float(t[0]) * 16384), round(float(t[1]) * 16384))
                j = seen.get(k)
                if j is None:
                    j = seen[k] = len(src)
                    src.append(int(i))
                    tu.append(t)
                ids.append(j)
            for a in range(1, len(ids) - 1):
                tris.append((ids[0], ids[a], ids[a + 1]))
        s = self.src = np.array(src)
        self.p = np.asarray(p, float)[s]
        self.uv = np.array(tu, float)
        self.W = W[s]
        self.slot = slot[s]
        self.flags = flags[s]
        self.moves = {k: v[s] for k, v in (moves or {}).items()}
        self.pose = (np.asarray(pose, float) if pose is not None else np.asarray(p, float))[s]
        self.tris = np.array(tris)
        self.place = weld(self.p)
        self.back = back  # rest <- standing easy, per point (3,3), for normals
        self.n = None
        self.covered = None
        self.bind = None
        self.lods = []
        self.given_normals = normals[s] if normals is not None else None

    def set_normals(self, n_pose, mats):
        """normals given as the body stands easy, put back to rest so that skinning them gives them again"""
        M = np.einsum("nb,bij->nij", self.W, mats[:, :3, :3])
        n = np.einsum("nij,nj->ni", np.linalg.inv(M), n_pose)
        self.n = n / np.maximum(1e-9, np.linalg.norm(n, axis=1, keepdims=True))

    def shade(self, tris, v=None):
        """smooth normals over some triangles, the same either side of a uv seam"""
        return shade(self.pose if v is None else v, tris, self.place)

    def thin(self, targets, lock=None, group=None, errors=(0.02, 0.05, 0.2), weights=(0.5, 0.5, 0.5)):
        """one index list per target (triangle counts), each made from the one before"""
        idx = self.tris
        self.lods = []
        for k, (t, e) in enumerate(zip(targets, errors)):
            idx = simplify(self.pose, idx, self.shade(self.tris), t, e, lock, weights)
            # many little pieces (straps, laces): the least of them go, as few as will do
            for e2 in (0.03, 0.06, 0.1, 0.16, 0.25, 0.4, 0.6, 1.0) if k and len(idx) > t * 1.25 else ():
                less = simplify(self.pose, idx, self.shade(self.tris), t, e2, lock, weights, prune=True)
                if len(less) < t * 0.4:
                    break
                idx = less
                if len(idx) <= t * 1.25:
                    break
            self.lods.append(idx)
        return self

    def compact(self):
        """only the points the nearest level uses"""
        used = np.unique(np.concatenate([l.ravel() for l in self.lods]))
        m = np.full(len(self.p), -1)
        m[used] = np.arange(len(used))
        for k in ("p", "uv", "W", "slot", "flags", "pose", "n", "place", "src"):
            v = getattr(self, k)
            if v is not None:
                setattr(self, k, v[used])
        self.moves = {k: v[used] for k, v in self.moves.items()}
        for k in ("covered", "bind", "paint"):
            v = getattr(self, k, None)
            if v is not None:
                setattr(self, k, tuple(x[used] for x in v) if isinstance(v, tuple) else v[used])
        self.lods = [m[l] for l in self.lods]
        self.tris = self.lods[0]
        return self


def weld(p, eps=1e-5):
    """points at the same place get the same number"""
    k = np.round(p / eps).astype(np.int64)
    return np.unique(k, axis=0, return_inverse=True)[1].ravel()


def shade(p, tris, place):
    c = np.cross(p[tris[:, 1]] - p[tris[:, 0]], p[tris[:, 2]] - p[tris[:, 0]])
    acc = np.zeros((place.max() + 1, 3))
    for i in range(3):
        np.add.at(acc, place[tris[:, i]], c)
    n = acc[place]
    return n / np.maximum(1e-12, np.linalg.norm(n, axis=1, keepdims=True))


def simplify(p, tris, n, target, error=0.05, lock=None, weights=(0.5, 0.5, 0.5), prune=False):
    if len(tris) <= target:
        return tris.copy()
    idx = tris.astype(np.uint32).ravel()
    out = np.zeros_like(idx)
    kw = {}
    if lock is not None:
        kw["vertex_lock"] = lock.astype(np.uint8)
    k = mo.simplify_with_attributes(out, idx, p.astype(np.float32).copy(), n.astype(np.float32).copy(), np.array(weights, np.float32),
                                    target_index_count=int(target) * 3, target_error=error, options=int(mo.SIMPLIFY_PRUNE) if prune else 0, **kw)
    return out[:k].reshape(-1, 3).astype(int)


def tree(v, faces):
    return BVHTree.FromPolygons([tuple(map(float, x)) for x in v], [tuple(map(int, f)) for f in faces], all_triangles=False)


def shading(P, own, skin, store, open_=False):
    """what the light can't work out by itself, four bytes a point: how much of the sky it sees (255: all), how thin
    it is there (skin: an ear, a nostril's wing, a finger's side), how deep in a crease, and one to spare.
    open_: a cloth that hangs free and is seen from either side: lit as its more open side is"""
    n = P.n
    key = hashlib.sha1(np.round(P.pose, 5).tobytes() + P.lods[0].tobytes() + b"open" * open_ + b"even" * (own is not skin)).hexdigest()
    if key not in store:
        # (each place once)
        _, one, back = np.unique(P.place, return_index=True, return_inverse=True)
        at, d = P.pose[one], n[one]
        trees = [own] if own is skin else [own, skin]
        sky = occlusion(at, d, trees, rays=30, reach=0.16, lift=0.003)
        if open_:
            sky = np.maximum(sky, occlusion(at, -d, trees, rays=30, reach=0.16, lift=0.003))
        if own is not skin:
            # (a point down in an armpit's crease is black and its neighbours aren't: the triangles between them came out
            # as a hard black patch. A shade is as soft as the cloth is coarse)
            near = back.ravel()[P.lods[0]]
            for _ in range(2):
                total, many = np.zeros(len(one)), np.zeros(len(one))
                for a, b in ((0, 1), (1, 2), (2, 0)):
                    for i, j in ((near[:, a], near[:, b]), (near[:, b], near[:, a])):
                        np.add.at(total, i, sky[j])
                        np.add.at(many, i, 1)
                sky = np.where(many > 0, 0.5 * sky + 0.5 * total / np.maximum(1, many), sky)
            sky = 0.12 + 0.88 * sky
        fold = 1 - occlusion(at, d, [own], rays=24, reach=0.014, lift=0.0012)
        thin = np.zeros(len(one))
        if own is skin:
            for i, (p, k) in enumerate(zip(at, d)):
                h = own.ray_cast((p - k * 0.0012).tolist(), (-k).tolist(), 0.03)
                thin[i] = 0 if h[3] is None else np.clip(1 - (h[3] - 0.003) / 0.017, 0, 1)
        store[key] = np.round(np.clip(np.stack([sky, thin, fold, np.zeros(len(one))], 1), 0, 1) * 255).astype(np.uint8)[back.ravel()]
    return store[key]


def occlusion(v, n, trees, rays=28, reach=0.22, lift=0.004, seed=1):
    """how much of the sky each point sees (0..1), past the meshes in `trees`"""
    r = np.random.default_rng(seed)
    u, a = r.random(rays), r.random(rays) * 2 * np.pi
    z = np.sqrt(1 - u * 0.98)
    s = np.sqrt(1 - z * z)
    local = np.stack([s * np.cos(a), s * np.sin(a), z], 1)
    out = np.zeros(len(v))
    up = np.where(np.abs(n[:, 1:2]) < 0.9, [[0, 1.0, 0]], [[1.0, 0, 0]])
    t = np.cross(up, n)
    t /= np.maximum(1e-9, np.linalg.norm(t, axis=1, keepdims=True))
    b = np.cross(n, t)
    D = np.einsum("rk,nkj->nrj", local, np.stack([t, b, n], 1))
    O = v + n * lift
    for i in range(len(v)):
        hit = 0.0
        o = O[i].tolist()
        for d in D[i].tolist():
            for tr in trees:
                h = tr.ray_cast(o, d, reach)
                if h[3] is not None:
                    hit += 1 - (h[3] / reach) ** 2
                    break
        out[i] = 1 - hit / rays
    return out


def push_out(v, tr, gap, M, hold=None, reach=0.10, wide=6, spread=16, close=4):
    """Cloth lifted clear of a surface (nearer than `gap` to it, or inside it) without losing its folds:
    what each point needs is shared out widely over the cloth first, and only the last of it locally."""
    v = v.copy()
    for r in range(wide + close):
        d = np.zeros_like(v)
        worst = 0.0
        for i, p in enumerate(v):
            h = tr.find_nearest(p.tolist(), reach)
            if h[0] is None:
                continue
            q, nn = np.array(h[0]), np.array(h[1])
            s = float(np.dot(p - q, nn))
            if s < gap:
                d[i] = nn * (gap - s)
                worst = max(worst, gap - s)
        if worst < 0.0005:
            break
        n = spread if r < wide else 3
        e = cloth.smooth(d, M, n, 0.85)
        big = np.linalg.norm(d, axis=1).max() / max(1e-9, np.linalg.norm(e, axis=1).max())
        e = e * min(big, 3.0) * (0.7 if r < wide else 1.0)
        if r >= wide:
            e = np.where(np.linalg.norm(e, axis=1, keepdims=True) > np.linalg.norm(d, axis=1, keepdims=True), e, d)
        if hold is not None:
            e = e * (1 - np.asarray(hold, float))[:, None]
        v += e
    return v


def limbs(names):
    """the bones of each limb, and of the rest"""
    arm, leg = ("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky"), ("thigh", "calf", "foot", "ball")
    of = lambda b, s: [i for i, n in enumerate(names) if n.startswith(b) and n.endswith("_" + s)]
    out = [of(arm, "l"), of(arm, "r"), of(leg, "l"), of(leg, "r")]
    return out + [[i for i in range(len(names)) if not any(i in o for o in out)]]


def bind_to(part, skin, names=None):
    """tie each point of a part to the skin's nearest triangle (its three points and how much of each):
    what the face and body do, hair and hats, glasses and close-fitting clothes do with them.
    names: the bones', where a sleeve must go with its arm and not with the ribs it hangs beside"""
    if names is not None:
        groups = limbs(names)
        mine = np.argmax(np.stack([part.W[:, g].sum(1) for g in groups], 1), 1)
        ids, w = np.zeros((len(part.pose), 3), int), np.zeros((len(part.pose), 3))
        for k, g in enumerate(groups):
            on = np.nonzero(mine == k)[0]
            if not len(on):
                continue
            much = skin.W[:, g].sum(1)
            few = types.SimpleNamespace(pose=skin.pose, lods=[skin.lods[0][much[skin.lods[0]].max(1) > 0.12]])
            bit = types.SimpleNamespace(pose=part.pose[on])
            ids[on], w[on] = bind_to(bit, few).bind
        # (where the picture's cut, and where a sleeve is sewn on, both edges go with the same skin)
        _, one, back = np.unique(part.place, return_index=True, return_inverse=True)
        ids, w = ids[one][back.ravel()], w[one][back.ravel()]
        part.bind = (ids, w)
        return part
    tr = tree(skin.pose, skin.lods[0])
    ids = np.zeros((len(part.pose), 3), int)
    w = np.zeros((len(part.pose), 3))
    for i, p in enumerate(part.pose):
        q, _, f, _ = tr.find_nearest(p.tolist())
        t = skin.lods[0][f]
        a, b, c = skin.pose[t]
        v0, v1, v2 = b - a, c - a, np.array(q) - a
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01
        y = (d11 * d20 - d01 * d21) / den if abs(den) > 1e-14 else 0
        z = (d00 * d21 - d01 * d20) / den if abs(den) > 1e-14 else 0
        x = np.clip([1 - y - z, y, z], 0, 1)
        ids[i], w[i] = t, x / x.sum()
    part.bind = (ids, w)
    return part


def top4(W):
    """each point's four strongest bones, as bytes that add up to 255"""
    ix = np.argsort(-W, axis=1)[:, :4]
    w = np.take_along_axis(W, ix, 1)
    w = w / w.sum(1, keepdims=True)
    b = np.floor(w * 255).astype(int)
    b[:, 0] += 255 - b.sum(1)
    ix = np.where(b > 0, ix, 0)
    return ix.astype(np.uint8), b.astype(np.uint8)
