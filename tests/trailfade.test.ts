import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BASE } from "../src/world/real/military/base/layout";
import { PLAN } from "../src/world/real/military/drill";
import { PatriotDrill } from "../src/world/real/military/PatriotDrill";

describe("a Patriot's smoke", () => {
  const make = () => {
    const scene = new THREE.Group(), cam = new THREE.PerspectiveCamera(60, 1, 0.1, 40000), you = { x: BASE.x, y: BASE.y, z: BASE.z }; cam.position.set(you.x, you.y + 2, you.z); const d = new PatriotDrill({ scene, mobile: false, arms: { launcher: () => null } as never, flying: () => [], wind: () => ({ windX: 1, windZ: 1 }), push: () => {}, shake: () => {}, flash: () => {} }, Infinity);
    // (how much of the most to be seen of its trails there is)
    const seen = () => { let k = 0, on = true; scene.traverse(o => { if (o.name === "missile's trail" && o.visible) k = Math.max(k, ((o as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.uKeep!.value as number); }); scene.traverse(o => { if (o.name === "missile's trail" && o.visible) for (let p = o.parent; p; p = p.parent) on &&= p.visible; }); return on ? k : 0; };
    const watch = (s: number) => { const dt = 1 / 20; let was = seen(), most = 0; for (let t = 0; t < s; t += dt) { d.update(dt, cam, you); const k = seen(); most = Math.max(most, was - k); was = k; } return most; };
    return { d, seen, watch, cam, you, scene };
  };
  it("fades away when it's over, never all at once", () => { const { d, seen, watch } = make(); expect(d.launch("P1", 2)).toBe("ok"); watch(PLAN.fire + 20); expect(seen()).toBe(1); expect(watch(80)).toBeLessThan(0.02); expect(seen()).toBe(0); expect(d.now).toBe(null); });
  it("and when its launcher's wanted again meanwhile", () => {
    const { d, watch, cam, you, scene } = make(); d.launch("P1", 1); watch(PLAN.fire + 15); const old: THREE.Mesh[] = []; scene.traverse(o => { if (o.name === "missile's trail" && o.visible) old.push(o as THREE.Mesh); }); expect(old.length).toBe(1);
    // (that very trail: the second launch lays one of its own)
    const k = () => (old[0]!.visible && old[0]!.parent!.visible ? (old[0]!.material as THREE.ShaderMaterial).uniforms.uKeep!.value as number : 0);
    d.launch("P2", 1); let was = 1, most = 0; for (let t = 0; t < 18; t += 1 / 20) { d.update(1 / 20, cam, you); most = Math.max(most, was - k()); was = k(); } expect(most).toBeLessThan(0.02); expect(was).toBe(0);
  });
});
