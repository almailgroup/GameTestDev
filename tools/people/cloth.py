"""Hanging cloth on a body with Blender's cloth simulation (the bpy module), and small mesh helpers."""
import collections
import numpy as np
import bpy


def to_blender(v):
    v = np.asarray(v, float)
    return np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)


def from_blender(v):
    return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mesh_object(name, v, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata(to_blender(v).tolist(), [], [list(map(int, f)) for f in faces])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def loops(faces):
    """the open edges of a mesh, as closed loops of points (in the faces' own winding)"""
    e = set()
    for q in faces:
        for a, b in zip(q, q[1:] + q[:1]):
            e.add((a, b))
    nxt = {a: b for (a, b) in e if (b, a) not in e}
    out = []
    while nxt:
        s, t = next(iter(nxt.items()))
        del nxt[s]
        L = [s]
        while t != s:
            L.append(t)
            t = nxt.pop(t)
        out.append(L)
    return out


def subdivide(v, faces, uv=None, attrs=None, smooth=True):
    """one step of Catmull-Clark (or plain midpoints) on quads: v (n, any number of columns); uv per face corner (list of (k,2));
    attrs (n, m) carried along by plain averaging. Returns the same, finer."""
    v = np.asarray(v, float)
    n = len(v)
    edges = {}
    ef = collections.defaultdict(list)
    for fi, q in enumerate(faces):
        for a, b in zip(q, q[1:] + q[:1]):
            k = (min(a, b), max(a, b))
            edges.setdefault(k, len(edges))
            ef[k].append(fi)
    fc = np.array([v[q].mean(0) for q in faces])
    E = np.array(list(edges.keys()))
    mid = v[E].mean(1)
    new_e = mid.copy()
    old = v.copy()
    if smooth:
        border = np.zeros(len(E), bool)
        for k, i in edges.items():
            fs = ef[k]
            if len(fs) == 2:
                new_e[i] = (v[k[0]] + v[k[1]] + fc[fs[0]] + fc[fs[1]]) / 4
            else:
                border[i] = True
        val = np.zeros(n)
        F = np.zeros((n, v.shape[1]))
        nf = np.zeros(n)
        for fi, q in enumerate(faces):
            F[q] += fc[fi]
            nf[q] += 1
        R = np.zeros((n, v.shape[1]))
        for i in range(2):
            np.add.at(R, E[:, i], mid)
            np.add.at(val, E[:, i], 1)
        on = np.zeros(n, bool)
        on[E[border].ravel()] = True
        BR = np.zeros((n, v.shape[1]))
        for i in range(2):
            np.add.at(BR, E[border][:, i], mid[border])
        inner = ~on & (val > 2)
        k = val[inner, None]
        old[inner] = (F[inner] / nf[inner, None] + 2 * R[inner] / k + (k - 3) * v[inner]) / k
        two = on & (np.bincount(E[border].ravel(), minlength=n) == 2)
        old[two] = BR[two] / 4 + v[two] / 2
    V = np.concatenate([old, new_e, fc])
    out, out_uv = [], []
    for fi, q in enumerate(faces):
        m = len(q)
        c = n + len(E) + fi
        es = [n + edges[(min(a, b), max(a, b))] for a, b in zip(q, q[1:] + q[:1])]
        if uv is not None:
            u = np.asarray(uv[fi], float)
            uc = u.mean(0)
            um = (u + np.roll(u, -1, 0)) / 2
        for i in range(m):
            out.append([q[i], es[i], c, es[i - 1]])
            if uv is not None:
                out_uv.append(np.array([u[i], um[i], uc, um[i - 1]]))
    A = None
    if attrs is not None:
        attrs = np.asarray(attrs, float)
        A = np.concatenate([attrs, attrs[E].mean(1), np.array([attrs[q].mean(0) for q in faces])])
    return V, out, (out_uv if uv is not None else None), A


def neighbours(n, faces):
    """a sparse smoothing matrix: each point's neighbours, evenly weighted"""
    import scipy.sparse as sp
    e = set()
    for q in faces:
        for a, b in zip(q, list(q[1:]) + [q[0]]):
            e.add((a, b))
            e.add((b, a))
    e = np.array(list(e))
    M = sp.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n))
    d = np.asarray(M.sum(1)).ravel()
    return sp.diags(1 / np.maximum(d, 1)) @ M


def worn(P, n):
    """a finished piece's neighbours: as it's drawn, and by its whole pattern for the points that aren't drawn any more. (With
    none, those fell to the floor when the cloth was smoothed, and the painter, who works on the whole pattern, took a
    coverall's front for its feet.)"""
    import scipy.sparse as sp
    M = neighbours(n, P.place[P.lods[0]].tolist())
    alone = (np.asarray(M.sum(1)).ravel() < 0.5).astype(float)
    return sp.diags(1 - alone) @ M + sp.diags(alone) @ neighbours(n, P.place[P.tris].tolist())


def wind(v, faces, away):
    """faces turned to agree with their neighbours, and on the whole to look `away` (a direction a face):
    which ones to turn round. (Cloth folded back on itself looks the other way there, as it should.)"""
    import bmesh
    me = bpy.data.meshes.new("wind")
    me.from_pydata(np.asarray(v).tolist(), [], [list(q) for q in faces])
    b = bmesh.new()
    b.from_mesh(me)
    b.faces.ensure_lookup_table()
    was = np.array([f.normal for f in b.faces])
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    now = np.array([f.normal for f in b.faces])
    a = np.array([f.calc_area() for f in b.faces])
    b.free()
    if ((now * away).sum(1) * a).sum() < 0:
        now = -now
    return (now * was).sum(1) < 0


def smooth(x, M, times, k=0.5, keep=None):
    for _ in range(times):
        y = x + k * (M @ x - x)
        if keep is not None:
            y[keep] = x[keep]
        x = y
    return x


def normals(v, faces):
    """smooth normals, area-weighted"""
    n = np.zeros_like(v)
    tri = triangles(faces)
    c = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]])
    for i in range(3):
        np.add.at(n, tri[:, i], c)
    return n / np.maximum(1e-12, np.linalg.norm(n, axis=1, keepdims=True))


def triangles(faces):
    t = []
    for q in faces:
        for i in range(1, len(q) - 1):
            t.append((q[0], q[i], q[i + 1]))
    return np.array(t)


def drape(v, faces, body, body_faces, pin=None, frames=60, quality=6, mass=0.25, stiff=15.0, bend=0.5, shear=5.0,
          thick=0.004, rest=None, self_collide=False, air=1.0, friction=5.0, shrink=0.0, log=None):
    """Let cloth (v, faces) fall over a body and settle. pin: per point, 1 = held where it is.
    rest: the cloth's own unstretched shape, if not v. Returns the points when it has settled."""
    fresh()
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, frames
    bo = mesh_object("body", body, body_faces)
    bo.modifiers.new("Collision", "COLLISION")
    bo.collision.thickness_outer = thick
    bo.collision.thickness_inner = 0.02
    bo.collision.cloth_friction = friction
    co = mesh_object("cloth", v, faces)
    m = co.modifiers.new("Cloth", "CLOTH")
    s = m.settings
    s.quality = quality
    s.mass = mass / 1000 if mass > 50 else mass
    s.tension_stiffness = s.compression_stiffness = stiff
    s.shear_stiffness = shear
    s.bending_model = "ANGULAR"
    s.bending_stiffness = bend
    s.tension_damping = s.compression_damping = 5
    s.shear_damping = 5
    s.bending_damping = 0.5
    s.air_damping = air
    s.shrink_min = shrink
    if pin is not None:
        g = co.vertex_groups.new(name="pin")
        for i in np.nonzero(np.asarray(pin) > 0)[0]:
            g.add([int(i)], float(pin[i]), "REPLACE")
        s.vertex_group_mass = "pin"
        s.pin_stiffness = 5
    if rest is not None:
        co.shape_key_add(name="Basis")
        k = co.shape_key_add(name="rest")
        k.data.foreach_set("co", to_blender(rest).ravel())
        s.rest_shape_key = k
    c = m.collision_settings
    c.use_collision = True
    c.distance_min = thick
    c.collision_quality = 3
    c.use_self_collision = self_collide
    c.self_distance_min = 0.003
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    out = None
    prev = None
    for f in range(1, frames + 1):
        sc.frame_set(f)
        if f % 10 == 0 or f == frames:
            dg = bpy.context.evaluated_depsgraph_get()
            me = co.evaluated_get(dg).data
            a = np.empty(len(me.vertices) * 3)
            me.vertices.foreach_get("co", a)
            out = from_blender(a.reshape(-1, 3))
            if log:
                log(f, None if prev is None else float(np.abs(out - prev).max()))
            prev = out
    return out


def armpits(fig, P, down=(34.0, 14.0), most=0.0015):
    """Cloth in the armpits, evened out: a point there that goes half with the arm and its neighbour with the chest are
    pulled apart as the arm comes down to the side, and the cloth stood out in a spike behind the arm. What each goes
    with is shared out among those round it, until lowering the arm bends the cloth and doesn't tear at it."""
    import rig
    arm = P.W[:, [i for i, n in enumerate(fig.skel.names) if n.startswith("upperarm")]].sum(1)
    if arm.max() < 0.3 or arm.min() > 0.3:
        return
    n = int(P.place.max()) + 1
    M = worn(P, n)
    once = np.zeros(n, int)
    once[P.place] = np.arange(len(P.place))
    W, pose, p = P.W[once].astype(float), P.pose[once], P.p[once]
    low, easy = (fig.st.easy(arms=a) for a in down)
    here = (np.abs(pose[:, 0]) > 0.08) & (np.abs(pose[:, 0]) < 0.36) & (pose[:, 1] > 1.10) & (pose[:, 1] < 1.46)
    bump = lambda q: np.linalg.norm(q - M @ q, axis=1)
    for _ in range(24):
        q = fig.st.rest(pose, W, fig.easy_mats)
        bad = here & (bump(rig.skin(q, W, low)) - bump(rig.skin(q, W, easy)) > most)
        if not bad.any():
            break
        k = np.minimum(1, bad + 0.7 * (M @ bad.astype(float) > 0))[:, None] * 0.6
        W = W + k * (M @ W - W)
    W /= W.sum(1, keepdims=True)
    turn = lambda W_: np.einsum("nb,bij->nij", W_, fig.easy_mats[:, :3, :3])
    faced = np.einsum("nij,nj->ni", turn(P.W), P.n)
    P.W = W[P.place]
    P.p = fig.st.rest(P.pose, P.W, fig.easy_mats)
    P.n = np.linalg.solve(turn(P.W), faced[..., None])[..., 0]
    P.n /= np.maximum(1e-9, np.linalg.norm(P.n, axis=1, keepdims=True))


def plain_front(fig, P, wide=0.10, low=0.80, high=1.00, times=40):
    """A coverall's front below the waist hangs plain, whatever its pattern was drawn round."""
    n = int(P.place.max()) + 1
    M = worn(P, n)
    once = np.zeros(n, int)
    once[P.place] = np.arange(len(P.place))
    q = P.pose[once].copy()
    t = lambda a, b, x: (lambda k: k * k * (3 - 2 * k))(np.clip((x - a) / (b - a), 0, 1))
    k = t(wide, wide * 0.6, np.abs(q[:, 0])) * t(low - 0.03, low + 0.02, q[:, 1]) * t(high, high - 0.05, q[:, 1]) * t(-0.02, 0.03, q[:, 2])
    for _ in range(times):
        q += (M @ q - q) * k[:, None] * 0.6
    P.pose = q[P.place]
    P.p = fig.st.rest(P.pose, P.W, fig.easy_mats)
    P.set_normals(P.shade(P.lods[0]), fig.easy_mats)


def layers(fig, P, low=1.40, wide=0.17, least=0.0022):
    """A collar folded over lies on itself, its lining under it: thinned, the lining came up through the cloth in dark
    slivers. Each is moved off what lies too close over it or under it."""
    import parts
    for _ in range(3):
        t = parts.tree(P.pose, P.lods[0])
        n = P.shade(P.lods[0])
        near = np.nonzero((P.pose[:, 1] > low) & (np.abs(P.pose[:, 0]) < wide))[0]
        n_ = int(P.place.max()) + 1
        go, many = np.zeros((n_, 3)), np.zeros(n_)
        for i in near:
            for s in (1, -1):
                d = n[i] * s
                h = t.ray_cast((P.pose[i] + d * 0.0002).tolist(), d.tolist(), 0.005)
                # (what faces the other way: its own lining's back, or, come through it, the cloth it lines)
                if h[0] is None or np.dot(h[1], n[i]) > -0.3:
                    continue
                go[P.place[i]] += n[i] * (h[3] + least * 0.6) if s > 0 else n[i] * max(0.0, least - h[3]) * 0.5
                many[P.place[i]] += 1
        if not many.any():
            break
        P.pose = P.pose + (go / np.maximum(1, many)[:, None])[P.place]
    P.p = fig.st.rest(P.pose, P.W, fig.easy_mats)
