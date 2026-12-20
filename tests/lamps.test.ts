import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Kit } from "../src/world/kit/Kit";
import { highwayLamp, streetLamp } from "../src/world/kit/lib/props";
import { NightLights } from "../src/world/env/NightLights";

/** the glowing faces' corners of everything a Kit built, in the world (what lights up at night) */
function glowing(g: THREE.Group): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  g.updateMatrixWorld(true);
  g.traverse(o => {
    const m = o as THREE.Mesh;
    const fx = m.geometry?.getAttribute?.("aFx") as THREE.BufferAttribute | undefined;
    if (!fx) return;
    const pos = m.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) if (fx.getX(i) > 0.05 && fx.getX(i) < 0.75) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
  });
  return out;
}

/** the glowing corners within `r` (plan) of a point, and how they sit round it */
function around(points: THREE.Vector3[], p: [number, number, number], r = 1.2) {
  const near = points.filter(v => Math.hypot(v.x - p[0], v.z - p[2]) < r);
  const box = new THREE.Box3().setFromPoints(near), c = box.getCenter(new THREE.Vector3());
  return { n: near.length, cx: c.x, cz: c.z, bottom: box.min.y };
}

describe("the street lamps' light", () => {
  for (const [name, build, bulbs] of [["street lamp", streetLamp, 1], ["highway lamp", highwayLamp, 2]] as const) {
    it(`a ${name}'s light is written down on its bulb, however it stands`, () => {
      for (const [x, y, z, yaw] of [[0, 0, 0, 0], [120, 3.5, -40, 0.7], [-8, 1, 15, 2.6]] as const) {
        const k = new Kit("test"), lights: [number, number, number][] = [];
        k.place(x, y, z, yaw, () => build(k, lights));
        const lit = glowing(k.build());
        expect(lights).toHaveLength(bulbs);
        for (const p of lights) {
          const b = around(lit, p);
          // (the bulb's glowing face is right there: its middle under the light, the light on its underside)
          expect(b.n).toBeGreaterThan(3);
          expect(Math.hypot(b.cx - p[0], b.cz - p[2])).toBeLessThan(0.02);
          expect(Math.abs(b.bottom - p[1])).toBeLessThan(0.02);
        }
      }
    });
  }

  it("draws the glow on the bulb and the pool under it, for every lamp as far as the world is drawn", () => {
    const scene = new THREE.Scene();
    const lamps = new NightLights(scene, 2, { range: 10000, max: 5000 });
    const list: [number, number, number][] = [];
    for (let i = 0; i < 4000; i++) list.push([(i % 80) * 100, 8.5, Math.floor(i / 80) * 100]);
    lamps.add(list, () => 0.5);
    const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 9000);
    cam.position.set(0, 20, 0);
    lamps.update(1 / 60, cam.position, 1, cam, 720);
    // (every one of them, the furthest over 9 km away, not just those near)
    expect(lamps.stats.drawn).toBe(4000);
    const gp = lamps.glows.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let n = 0; n < lamps.stats.drawn; n += 397) {
      const x = gp.getX(n), z = gp.getZ(n), y = gp.getY(n);
      const at = list.find(p => p[0] === x && p[2] === z)!;
      expect(at).toBeDefined();
      expect(y).toBe(8.5);
      const m = new THREE.Matrix4();
      lamps.pools.getMatrixAt(n, m);
      const e = m.elements;
      expect([e[12], e[14]]).toEqual([x, z]);
    }
  });
});
