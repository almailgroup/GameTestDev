"""Downloaded models (Sketchfab .glb) as plain arrays for wardrobe.py:

    python tools/people/unpack_models.py DIR/<model id> ...

Reads model.glb in each folder; writes mesh.npz (points, faces, uv, which connected piece each point is
in) and its picture as a .png beside it."""
import os
import sys
import bpy
import numpy as np
import scipy.sparse as sp
import scipy.sparse.csgraph as cg

for folder in sys.argv[1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(folder, "model.glb"))
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        me, n = o.data, len(o.data.vertices)
        v = np.empty(n * 3)
        me.vertices.foreach_get("co", v)
        M = np.array(o.matrix_world)
        v = v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        f = [list(p.vertices) for p in me.polygons]
        uv = np.empty(len(me.loops) * 2)
        me.uv_layers[0].data.foreach_get("uv", uv)
        k = np.unique(np.round(v, 5), axis=0, return_inverse=True)[1].ravel()
        e = np.array([(k[a], k[b]) for q in f for a, b in zip(q, q[1:] + q[:1])])
        lab = cg.connected_components(sp.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (k.max() + 1,) * 2), directed=False)[1][k]
        np.savez(os.path.join(folder, "mesh.npz"), v=v, f=np.array([q + [-1] * (4 - len(q)) for q in f]), uv=uv.reshape(-1, 2),
                 start=np.array([p.loop_start for p in me.polygons]), lab=lab)
        print(folder, n, "points", len(f), "faces")
    for i in bpy.data.images:
        if i.size[0]:
            i.filepath_raw = os.path.join(folder, i.name.split(".")[0] + ".png")
            i.file_format = "PNG"
            i.save()
