import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * A clipped-by-the-weather garden shrub, a metre high, its foot at the origin: a lumpy round of leaves
 * with dark hollows between its lumps and shade under its skirt. For Trees.ts, which draws one instanced
 * mesh of it for all the bushes near you, in the Kit's leaf grain (`aFx`'s second number: Kit.ts).
 */
export function shrub(detail: number): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  ico.deleteAttribute("normal"); ico.deleteAttribute("uv");
  const g = mergeVertices(ico, 1e-4), p = g.getAttribute("position"), n = p.count, col = new Float32Array(n * 3), fx = new Float32Array(n * 2), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(p, i);
    // (lumps of three sizes; 0 in a hollow, 1 on a lump)
    const lump = 0.5 + 0.22 * Math.sin(v.x * 4.1 + 1.3 * v.y) * Math.cos(v.z * 3.7 - v.y) + 0.16 * Math.sin(v.y * 6.3 + v.x * 5.2 + 2) + 0.12 * Math.sin(v.z * 9.1 + v.x * 7.7);
    const r = 0.86 + 0.24 * lump, y = Math.max(0, 0.46 + v.y * r * 0.52), foot = Math.min(1, y / 0.3), s = (0.42 + 0.58 * foot) * (0.6 + 0.5 * lump) * (0.86 + 0.2 * v.y);
    // (drawn in where it meets the ground)
    p.setXYZ(i, v.x * r * 0.62 * (0.7 + 0.3 * foot), y, v.z * r * 0.62 * (0.7 + 0.3 * foot));
    col.set([0.15 * s, 0.25 * s, 0.065 * s], i * 3); fx[i * 2 + 1] = 1;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setAttribute("aFx", new THREE.BufferAttribute(fx, 2));
  g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
