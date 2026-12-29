import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { sole, Traces } from "../src/game/body/Traces";

const make = (soft = false) => { const scene = new THREE.Scene(), t = new Traces(scene, { character: { params: { height: 175 } }, move: { heading: 0 } } as never, () => soft); return { t, mesh: scene.children[0] as THREE.InstancedMesh }; };
const walk = (t: Traces, n: number) => { for (let i = 0; i < n; i++) t.step(i % 2 ? "r" : "l", new THREE.Vector3(i % 2 ? -0.1 : 0.1, 0, i * 0.7)); };

describe("what he leaves behind him", () => {
  it("nothing when he's dry, on hard ground; wet footprints out of the sea, till they and he are dry", () => {
    const { t, mesh } = make(); walk(t, 6); t.update(0.1, { swimming: false, sun: true }); expect(t.showing).toBe(0); expect(mesh.visible).toBe(false);
    t.update(0.1, { swimming: true, sun: true }); expect(t.wet).toBe(1); walk(t, 8); t.update(0.1, { swimming: false, sun: true }); expect(t.showing).toBe(8); expect(mesh.visible).toBe(true);
    for (let s = 0; s < 46; s++) t.update(1, { swimming: false, sun: true });
    expect(t.wet).toBe(0); expect(t.showing).toBe(0);
    t.update(0.1, { swimming: true, sun: false }); for (let s = 0; s < 46; s++) t.update(1, { swimming: false, sun: false }); expect(t.wet).toBeGreaterThan(0.55);
  });
  it("in sand he always leaves them, no more than two dozen at a time", () => { const { t, mesh } = make(true); walk(t, 60); t.update(0.1, { swimming: false, sun: true }); expect(t.showing).toBe(24); expect(mesh.count).toBe(24); });
  it("a sole faces up, a shoe's length and width", () => {
    const g = sole(); g.computeVertexNormals(); g.computeBoundingBox(); const s = g.boundingBox!.getSize(new THREE.Vector3()), n = g.attributes.normal!;
    for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeGreaterThan(0.99);
    expect(s.z).toBeCloseTo(1, 2); expect(s.x).toBeGreaterThan(0.3); expect(s.x).toBeLessThan(0.4);
  });
});
