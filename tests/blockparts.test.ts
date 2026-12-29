import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { fileCells, PART, Runs, runsIn } from "../src/engine/core/cells";
import { drawParts, fileParts, type Span } from "../src/world/real/blocks/parts";

/** A tile's buildings, only the ones in view drawn (world/real/blocks/parts.ts). */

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
/** a renderer that writes down what's drawn of an index: three.js's own run, then the rest */
function pen(multi: boolean) {
  const drawn: [first: number, count: number][] = [];
  const gl = { TRIANGLES: 4, UNSIGNED_INT: 5125, UNSIGNED_SHORT: 5123, drawElements: (_m: number, n: number, type: number, at: number) => { drawn.push([at / (type === 5125 ? 4 : 2), n]); } };
  const ext = { multiDrawElementsWEBGL: (_m: number, c: Int32Array, _co: number, type: number, o: Int32Array, _oo: number, n: number) => { for (let k = 0; k < n; k++) drawn.push([o[k]! / (type === 5125 ? 4 : 2), c[k]!]); } };
  return { drawn, r: { getContext: () => gl, extensions: { get: () => (multi ? ext : null) }, info: { render: { calls: 0, triangles: 0 } } } as unknown as THREE.WebGLRenderer };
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
        const { r, drawn } = pen(k % 2 === 0), no = null as never;
        if (c === eye) m.onBeforeRender(r, no, c, no, no, no); else m.onBeforeShadow(r, m as never, eye, c, no, no, no);
        drawn.push([g.drawRange.start, g.drawRange.count]);
        if (c === eye) m.onAfterRender(r, no, c, no, no, no); else m.onAfterShadow(r, m as never, eye, c, no, no, no);
        const count = drawn.reduce((a, d) => a + d[1], 0), is = new Uint8Array(idx.length);
        for (const [at, n] of drawn) for (let o = at; o < at + n; o++) { if (is[o]) throw new Error(`drawn twice ${o}`); is[o] = 1; }
        view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
        for (let o = 0; o < idx.length; o++) if (view.containsPoint(v.fromArray(pos, idx[o]! * 3).applyMatrix4(m.matrixWorld)) && !is[o]) throw new Error(`left out ${o}`);
        if (c === eye) seen += count; else shade += count;
      }
    }
    expect(seen / 60 / idx.length).toBeLessThan(0.4);
    expect(shade / 60 / idx.length).toBeLessThan(0.1);
  });

  it("nothing at all when none's in view", () => {
    const { spans, pos, idx } = town(20), { parts } = fileParts(idx, pos, spans);
    expect(runsIn(new Runs(), parts, { intersectsBox: () => false }).n).toBe(0);
    const all = runsIn(new Runs(), parts, { intersectsBox: () => true });
    expect([all.n, all.at[0], all.at[1]]).toEqual([2, 0, idx.length]);
    // (and what's hidden, where it stands in the world: here all that's east of the middle)
    const west = runsIn(new Runs(), parts, { intersectsBox: () => true }, { hidesBox: x0 => x0 > 3500 }, 3000, 0, -5000);
    let n = 0;
    for (let k = 1; k < west.n; k += 2) n += west.at[k]!;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(idx.length);
  });

  it("files a street's layers each by itself: what's laid later still comes later", () => {
    const { pos, idx } = town(200), layers = [idx.length / 4, 0, idx.length / 4 * 3], was = idx.slice(), parts = fileCells(idx, pos, 1000, 8, layers);
    let from = 0;
    for (const n of layers) {
      const set = (a: Uint32Array) => { const out: string[] = []; for (let o = from; o < from + n; o += 3) out.push(tri(a, o)); return out.sort(); };
      expect(set(idx)).toEqual(set(was));
      from += n;
    }
    // (every piece's own triangles within its bounds)
    let end = 0;
    for (let p = 0; p < parts.length; p += PART) {
      expect(parts[p]).toBe(end); end += parts[p + 1]!;
      for (let o = parts[p]!; o < end; o++) for (let a = 0; a < 3; a++) { const v = pos[idx[o]! * 3 + a]!; if (v < parts[p + 2 + a]! || v > parts[p + 5 + a]!) throw new Error(`out of its piece ${o}`); }
    }
    expect(end).toBe(idx.length);
  });
});
