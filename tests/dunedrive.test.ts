import { afterEach, describe, expect, it } from "vitest";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { driverInput, uprightness, type DriverWish } from "../src/engine/vehicle/logic";
import { driveSpec } from "../src/engine/vehicle/specs";
import { Vehicle } from "../src/engine/vehicle/Vehicle";
import { DUNE_FIELDS, dunesAt } from "../src/world/real/dunes";
import { FINE } from "../src/world/real/ground";

/** Over the dunes themselves (world/real/dunes.ts) on the ground the game stands its wheels on, a two-metre grid of them. */
let world: PhysicsWorld | null = null;
afterEach(() => { world?.dispose(); world = null; });
const STEP = 1 / 60, P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0, w: 1 }, S = Math.SQRT1_2;
const f = DUNE_FIELDS[0]!, h = (x: number, z: number) => dunesAt(f.x + x, f.z + z).h;
let top = { x: 0, z: 0, h: 0 };
for (let x = -130; x < 130; x += 2) for (let z = -130; z < 130; z += 2) { const y = h(x, z); if (y > top.h) top = { x, z, h: y }; }

async function field(): Promise<PhysicsWorld> {
  const w = world = await PhysicsWorld.create(), n = 257, x0 = -128 * FINE, a = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = h(x0 + i * FINE, x0 + j * FINE);
  w.addHeightField(a, n, x0, x0, FINE, { friction: 0.8 });
  return w;
}
function over(w: PhysicsWorld, id: string, from: number, wish: (t: number, v: Vehicle) => DriverWish, secs: number, yaw = Math.PI / 4) {
  const x = top.x - S * from, z = top.z - S * from, v = new Vehicle(w, driveSpec(id), { x, y: h(x, z) + 0.4, z }, yaw); v.ground = () => "dune";
  let steer = 0, up = 1, high = 0, fast = 0, air = 0, flown = 0, past = -99, bump = 0, last = 0;
  for (let t = 0; t < secs; t += STEP) {
    const d = driverInput(t < 0.6 ? { throttle: 0, brake: 0, steer: 0, handbrake: true } : wish(t, v), v.forwardSpeed, steer, STEP, v.spec.top_speed); steer = d.right; v.input(d); w.step(STEP); v.read(P, Q);
    up = Math.min(up, uprightness(Q)); high = Math.max(high, P.y - h(P.x, P.z)); fast = Math.max(fast, v.forwardSpeed); air = v.grounded ? 0 : air + STEP; flown = Math.max(flown, air); past = Math.max(past, (P.x - top.x) * S + (P.z - top.z) * S);
    if (t > 1) bump = Math.max(bump, Math.abs(v.forwardSpeed - last)); last = v.forwardSpeed;
  }
  const r = { id, up: +up.toFixed(2), high: +high.toFixed(2), fast: +(fast * 3.6).toFixed(0), flown: +flown.toFixed(2), past: +past.toFixed(0), sunk: +v.sunk(2).toFixed(3), kmh: +(v.forwardSpeed * 3.6).toFixed(0), bump: +(bump * 3.6).toFixed(1) };
  if (process.env.SAY) console.log(JSON.stringify(r));
  v.dispose(); return r;
}
const FULL = () => ({ throttle: 1, brake: 0, steer: 0, handbrake: false }), GENTLY = (kmh: number) => (_: number, v: Vehicle) => ({ throttle: v.forwardSpeed * 3.6 < kmh ? 0.8 : 0, brake: 0, steer: 0, handbrake: false });
describe("driving the dunes", () => {
  it("is up the long side and down the steep one, on its wheels, flat out or gently", async () => {
    const w = await field();
    for (const id of ["dune-buggy", "quad-bike", "lc300", "bronco", "rav4"]) {
      const a = over(w, id, 62, FULL, 14), b = over(w, id, 62, GENTLY(id === "lc300" || id === "rav4" ? 45 : 32), 14);
      expect(a.up, id).toBeGreaterThan(0.45); expect(a.past, id).toBeGreaterThan(10); expect(a.flown, id).toBeLessThan(1.7);
      expect(b.up, id).toBeGreaterThan(0.6); expect(b.past, id).toBeGreaterThan(10);
    }
    // (two wheels driving: not even off its foot, but dug in to the axle)
    const f150 = over(w, "f150", 62, FULL, 9); expect(f150.past).toBeLessThan(-40); expect(f150.sunk).toBeGreaterThan(0.11);
  }, 60000);
  it("back up the slip face takes a run at it: from a stand at its foot there's no getting up", async () => {
    const w = await field(), back = Math.PI / 4 + Math.PI;
    for (const id of ["dune-buggy", "quad-bike", "lc300"]) {
      const r = over(w, id, -24, FULL, 8, back);
      const at = (P.x - top.x) * S + (P.z - top.z) * S;
      expect(r.up, id).toBeGreaterThan(0.45); if (id !== "dune-buggy") expect(at, id).toBeGreaterThan(2);
    }
  }, 60000);
});
