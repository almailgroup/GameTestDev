import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Condensation, makesCloud, wrung } from "../src/world/real/military/Condensation";
import { Threads } from "../src/world/real/military/Threads";
import { SORTIES } from "../src/world/real/military/program";
import { fly, moment, when } from "../src/world/real/military/sortie";

const out = () => ({ wings: 0, ropes: 0, cone: 0 });
describe("the cloud a hard turn wrings from the air", () => {
  it("is the fighters' and the A-10's, never a bomber's or an airliner's", () => {
    for (const id of ["f16", "f15", "f18", "a10"] as const) expect(makesCloud(id), id).toBe(true);
    for (const id of ["b52", "e767"] as const) expect(makesCloud(id), id).toBe(false);
  });
  it("shows on the patrols: every fighter makes some in its turns, and near none flying straight", () => {
    for (const s of SORTIES.slice(0, 3)) {
      const k = fly(s.id, s.ways), m = moment(), o = out(); let most = 0, on = 0, n = 0, calm = 0, cone = 0;
      for (let t = k.off + 60; t < k.on - 60; t += 0.5, n++) { when(k, t, m); wrung(m.g, m.speed, m.speed / 343, m.y, 0.3, o); most = Math.max(most, o.wings); cone = Math.max(cone, o.cone); if (o.wings > 0.3) on++; if (Math.abs(m.g) < 1.3) calm = Math.max(calm, o.wings); }
      expect(most, s.id).toBeGreaterThan(0.5); expect(on / n, s.id).toBeGreaterThan(0.05); expect(on / n, s.id).toBeLessThan(0.6); expect(calm, s.id).toBe(0); expect(cone, s.id).toBeGreaterThan(0.05);
    }
  });
  it("draws no more than it's allowed, and nothing when there's nothing", () => {
    const scene = new THREE.Scene(), c = new Condensation(scene, 2, false), at = new THREE.Vector3(), q = new THREE.Quaternion(), seen = () => { let n = 0; scene.traverseVisible(o => { if ((o as THREE.Mesh).isMesh) n++; }); return n; };
    c.begin(); for (let i = 0; i < 5; i++) c.add("f16", at, q, { wings: 0.8, ropes: 0.8, cone: 0 }, i); c.done(); expect(seen()).toBe(2);
    c.begin(); c.add("f16", at, q, out(), 0); c.add("b52", at, q, { wings: 1, ropes: 1, cone: 1 }, 0); c.done(); expect(seen()).toBe(0); c.dispose();
  });
  it("leaves threads that stay where they were left, and go when nothing leaves them", () => {
    const scene = new THREE.Scene(), t = new Threads(scene, 4), at = new THREE.Vector3(), n = () => { let k = 0; scene.traverseVisible(o => { if ((o as THREE.Mesh).isMesh) k++; }); return k; };
    for (let i = 0; i < 60; i++) { t.begin(1 / 60); at.z += 4; t.leave("a", "tip", at, 0.9, 1 / 60); t.done(); }
    expect(n()).toBeGreaterThan(0); for (let i = 0; i < 1800; i++) { t.begin(1 / 60); t.done(); } expect(n()).toBe(0); t.dispose();
  });
});
