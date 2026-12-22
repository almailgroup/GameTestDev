import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { cornersOf } from "../src/world/traffic/doorShape";

/** A mesh's corners all at once (world/traffic/doorShape.ts): as three's own reading of them, one by one. */
describe("a mesh's corners, moved", () => {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(1.2, -0.4, 3), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 1.1, -0.2)), new THREE.Vector3(2, 2, 1.5));
  const same = (p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
    const g = new THREE.BufferGeometry(), v = new THREE.Vector3(), want = new Float32Array(p.count * 3);
    g.setAttribute("position", p);
    for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(want, i * 3);
    expect([...cornersOf(g, m)]).toEqual([...want]);
  };
  it("plain, whole numbers standing for −1..1, and woven in with other things (as the car files have them)", () => {
    const whole = Int16Array.from({ length: 80 }, (_, i) => ((i * 7919) % 65536) - 32768);
    same(new THREE.BufferAttribute(Float32Array.from({ length: 30 }, (_, i) => Math.sin(i) * 3), 3));
    same(new THREE.BufferAttribute(whole.slice(0, 30), 3, true));
    same(new THREE.BufferAttribute(whole.slice(0, 30), 3, false));
    same(new THREE.BufferAttribute(Uint16Array.from(whole.slice(0, 30)), 3, true));
    same(new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(whole, 8), 3, 2, true));
  });
});
