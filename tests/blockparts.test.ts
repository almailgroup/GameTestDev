import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { drawParts, fileParts, PART, runIn, type Span } from "../src/world/real/blocks/parts";

/** A tile's buildings, only the run of them in view drawn (world/real/blocks/parts.ts). */

/** buildings all about a tile, in no order: a box each (8 corners, 12 triangles) */
function town(n: number) {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, spans: Span[] = [], pos: number[] = [], idx: number[] = [];
  for (let k = 0; k < n; k++) {
    const b = new THREE.BoxGeometry(12, 9, 10), x = rnd() * 1000, z = rnd() * 1000, v0 = pos.length / 3, i0 = idx.length, P = b.getAttribute("position");
    for (let i = 0; i < P.count; i++) pos.push(P.getX(i) + x, P.getY(i) + 4.5, P.getZ(i) + z);
    for (let i = 0; i < b.index!.count; i++) idx.push(b.index!.getX(i) + v0);
    spans.push({ i0, i1: idx.length, v0, v1: pos.length / 3, x, z });
  }
  return { spans, pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}
const tri = (idx: ArrayLike<number>, o: number) => `${idx[o]},${idx[o + 1]},${idx[o + 2]}`;

describe("a tile's buildings by where they stand", () => {
  it("keeps every triangle, each building's in one run, and says where that starts now", () => {
    const { spans, pos, idx } = town(300), was = idx.slice(), { parts, starts } = fileParts(idx, pos, spans);
    spans.forEach((s, k) => { expect([...idx.subarray(starts[k]!, starts[k]! + s.i1 - s.i0)]).toEqual([...was.subarray(s.i0, s.i1)]); });
    const all = (a: Uint32Array) => { const out: string[] = []; for (let o = 0; o < a.length; o += 3) out.push(tri(a, o)); return out.sort(); };
    expect(all(idx)).toEqual(all(was));
    let end = 0;
    for (let p = 0; p < parts.length; p += PART) { expect(parts[p]).toBe(end); end += parts[p + 1]!; }
    expect(end).toBe(idx.length);
  });

  it("draws everything a view meets, in the picture and in the shadow map, and far from all of it", () => {
    const { spans, pos, idx } = town(500), { parts } = fileParts(idx, pos, spans), g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
    m.position.set(3000, 2, -5000);
    m.updateMatrixWorld();
    drawParts(m, parts);
    const eye = new THREE.PerspectiveCamera(55, 1.7, 0.1, 5000), sun = new THREE.OrthographicCamera(-45, 45, 45, -45, 1, 400), v = new THREE.Vector3(), view = new THREE.Frustum();
    let seen = 0, shade = 0;
    for (let k = 0; k < 60; k++) {
      const x = 3000 + (k * 137) % 1000, z = -5000 + (k * 311) % 1000;
      eye.position.set(x, 4, z);
      eye.rotation.set(-0.1, k, 0, "YXZ");
      sun.position.set(x + 80, 120, z + 60);
      sun.lookAt(x, 2, z);
      for (const c of [eye, sun]) {
        c.updateMatrixWorld();
        if (c === eye) m.onBeforeRender(null as never, null as never, c, null as never, null as never, null as never);
        else m.onBeforeShadow(null as never, m as never, eye, c, null as never, null as never, null as never);
        const { start, count } = g.drawRange;
        view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
        for (let o = 0; o < idx.length; o++) if (view.containsPoint(v.fromArray(pos, idx[o]! * 3).applyMatrix4(m.matrixWorld)) && (o < start || o >= start + count)) throw new Error(`left out ${o}`);
        if (c === eye) seen += count; else shade += count;
      }
    }
    expect(seen / 60 / idx.length).toBeLessThan(0.75);
    expect(shade / 60 / idx.length).toBeLessThan(0.3);
  });

  it("nothing at all when none's in view", () => {
    const { spans, pos, idx } = town(20), { parts } = fileParts(idx, pos, spans);
    expect(runIn(parts, { intersectsBox: () => false })).toEqual([0, 0]);
    expect(runIn(parts, { intersectsBox: () => true })).toEqual([0, idx.length]);
  });
});
