import { describe, expect, it } from "vitest";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { floorPatches } from "../src/world/real/RealSites";

// a park's own ground goes into the physics a patch at a time, and it's the same ground
describe("a site's own ground in patches", () => {
  const tris: number[] = [], high = (x: number, z: number) => Math.sin(x / 9) + Math.cos(z / 7);
  for (let i = 0; i < 60; i++) for (let j = 0; j < 40; j++) {
    const x = i * 4 - 120, z = j * 4 - 80, p = (a: number, b: number) => [a, high(a, b), b];
    tris.push(...p(x, z), ...p(x, z + 4), ...p(x + 4, z), ...p(x + 4, z), ...p(x, z + 4), ...p(x + 4, z + 4));
  }

  it("keeps every triangle, once", () => {
    const f = new Float32Array(tris), key = (t: ArrayLike<number>, k: number) => Array.from({ length: 9 }, (_, q) => t[k + q]).join();
    const was: string[] = [], now: string[] = [], P = floorPatches(f);
    for (let k = 0; k < f.length; k += 9) was.push(key(f, k));
    for (const p of P) for (let k = 0; k < p.tris.length; k += 9) {
      now.push(key(p.tris, k));
      for (let q = 0; q < 9; q += 3) expect(Math.hypot(p.tris[k + q]! - p.x, p.tris[k + q + 2]! - p.z)).toBeLessThanOrEqual(p.r + 1e-3);
    }
    expect(P.length).toBeGreaterThan(8);
    expect(now.sort()).toEqual(was.sort());
  });

  it("has no gap between them: a ray down lands where it would on the whole", async () => {
    const ask = async (put: (w: PhysicsWorld) => void) => {
      const w = await PhysicsWorld.create(), out: (number | null)[] = [], look = new StaticProbe(w);
      put(w); w.step(1 / 60);
      for (let x = -118; x < 118; x += 3.7) for (let z = -78; z < 78; z += 3.1) out.push(look.groundY(x, 20, z, 40));
      return out;
    };
    const whole = await ask(w => { w.addMesh(tris); }), parts = await ask(w => { for (const p of floorPatches(tris)) w.addMesh(p.tris); });
    whole.forEach((y, i) => { expect(y).not.toBeNull(); expect(parts[i]).toBeCloseTo(y!, 3); });
  });
});
