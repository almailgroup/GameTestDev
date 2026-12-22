// new geometry sent to the graphics card so much a frame (real/uploads.ts): everything goes, once, a bit at a time, and it's handed back whole
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Uploads } from "../src/world/real/uploads";

const geo = (n: number) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(n * 4), 4, true));
  g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true));
  g.setIndex([0, 1, 2]);
  return g;
};

/** a frame drawn, as three.js does it: every attribute of whatever's in sight sent, if it hasn't been */
const draw = (scene: THREE.Scene, sent: Set<THREE.BufferAttribute>) => {
  let bytes = 0;
  scene.traverseVisible(o => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const a of Object.values(o.geometry.attributes) as THREE.BufferAttribute[]) if (!sent.has(a)) { sent.add(a); bytes += a.array.byteLength; }
  });
  return bytes;
};

describe("uploads", () => {
  it("sends every array before it hands a job back, no more than a frame's share at a time, in order", () => {
    const scene = new THREE.Scene(), up = new Uploads(scene), sent = new Set<THREE.BufferAttribute>(), done: string[] = [];
    const a = [geo(1000), geo(3000)], b = [geo(500)], whole = [...a, ...b].map(g => Object.entries(g.attributes));
    up.add(a, () => done.push("a"));
    up.add(b, () => done.push("b"));
    expect(Object.keys(a[0]!.attributes)).toEqual([]);
    const most: number[] = [];
    for (let f = 0; f < 40 && done.length < 2; f++) {
      const was = done.length;
      up.update(10000);
      if (done.length > was && was === 0) for (const g of a) for (const at of Object.values(g.attributes)) expect(sent.has(at as THREE.BufferAttribute)).toBe(true);
      most.push(draw(scene, sent));
    }
    expect(done).toEqual(["a", "b"]);
    // (one array at least a frame, and never one past the share on top of another past it)
    expect(Math.max(...most)).toBeLessThanOrEqual(36000 + 10000);
    expect(most.filter(x => x > 0).length).toBeGreaterThan(3);
    // whole again, in the order they were in
    [...a, ...b].forEach((g, k) => expect(Object.entries(g.attributes)).toEqual(whole[k]));
    expect(sent.size).toBe(9);
    // (and nothing left standing in for them)
    up.update(10000);
    expect(draw(scene, new Set())).toBe(0);
  });

  it("lets go of a job whose geometry's let go of on the way", () => {
    const scene = new THREE.Scene(), up = new Uploads(scene), done: string[] = [], a = geo(2000), b = geo(100);
    up.add([a], () => done.push("a"));
    up.add([b], () => done.push("b"));
    up.update(1000);
    a.dispose();
    for (let f = 0; f < 10; f++) { up.update(1000); scene.traverseVisible(o => { if (o instanceof THREE.Mesh) expect(o.geometry).not.toBe(a); }); }
    expect(done).toEqual(["b"]);
  });

  it("takes it all at once when there's room for it", () => {
    const scene = new THREE.Scene(), up = new Uploads(scene), done: number[] = [];
    for (let k = 0; k < 3; k++) up.add([geo(1000), geo(1000)], () => done.push(k));
    up.update(16e6);
    expect(done).toEqual([]);
    up.update(16e6);
    expect(done).toEqual([0, 1, 2]);
  });
});
