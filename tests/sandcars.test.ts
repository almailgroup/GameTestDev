import type * as THREE from "three";
import { Box3, Matrix4, Vector3, type BufferGeometry } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { driverInput, uprightness, type DriverWish } from "../src/engine/vehicle/logic";
import { driveSpec, isDriveable, DRIVEABLE } from "../src/engine/vehicle/specs";
import { Vehicle } from "../src/engine/vehicle/Vehicle";
import type { Ground } from "../src/engine/vehicle/tyres";
import { MODELS, catalogModel, variantsOf } from "../src/world/traffic/catalog";
import { cabinOf } from "../src/playground/drive/DriverBody";
import { buildRig } from "../src/world/traffic/vehicleRig";
import { linkMatrix, sandMade } from "../src/world/traffic/sandCars";
import { SAND_KINDS } from "../src/world/traffic/sandKinds";
import { modelLods, modelReady } from "../src/world/traffic/modelCars";
import { vehicleKind } from "../src/world/traffic/vehicles";
import { WHEEL_TRIS } from "./helpers/sand";

/**
 * The camps' buggy and quad (world/traffic/sandKinds.ts, sandCars.ts): what they're made of and how they go in deep sand
 * (the "dune" ground), beside an ordinary 4x4 and an ordinary car.
 */
let world: PhysicsWorld | null = null;
afterEach(() => { world?.dispose(); world = null; });
const STEP = 1 / 60, P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0, w: 1 };

/** flat to z = 20, then up a slope of `deg` for 60 m */
async function slope(deg: number): Promise<PhysicsWorld> {
  const w = world = await PhysicsWorld.create(), n = 129, cell = 2, x0 = -128, z0 = -128, h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = Math.max(0, Math.min(60, z0 + j * cell - 20)) * Math.tan((deg * Math.PI) / 180);
  w.addHeightField(h, n, x0, z0, cell, { friction: 0.8 });
  return w;
}
function drive(w: PhysicsWorld, car: Vehicle, seconds: number, wish: DriverWish, each?: (t: number) => void): void {
  let steer = 0;
  for (let t = 0; t < seconds; t += STEP) {
    const d = driverInput(wish, car.forwardSpeed, steer, STEP, car.spec.top_speed);
    steer = d.right; car.input(d); w.step(STEP); each?.(t);
  }
}
const GO: DriverWish = { throttle: 1, brake: 0, steer: 0, handbrake: false }, HELD: DriverWish = { throttle: 0, brake: 0, steer: 0, handbrake: true };
const put = (w: PhysicsWorld, id: string, z: number, ground: Ground = "dune"): Vehicle => { const v = new Vehicle(w, driveSpec(id), { x: 0, y: 0.3, z }, 0); v.ground = () => ground; return v; };

describe("the camps' buggy and quad", () => {
  it("are known by their ids, and never picked for the road", () => {
    for (const m of SAND_KINDS) {
      expect(catalogModel(m.id)).toBe(m); expect(MODELS).not.toContain(m); expect(DRIVEABLE).not.toContain(m.id);
      expect(isDriveable(m.id)).toBe(true); expect(modelReady(m.id)).toBe(true); expect(vehicleKind(m.id).length).toBeCloseTo(m.size.length, 5); expect(variantsOf(m)).toBeGreaterThanOrEqual(6);
    }
  });
  it("are made within what a vehicle may cost, their parts where the catalog says", () => {
    for (const m of SAND_KINDS) {
      const c = sandMade(m.id)!, l = modelLods(m.id)!, tris = (g: BufferGeometry) => (g.index?.count ?? g.attributes.position!.count) / 3;
      if (process.env.SAY) console.log(m.id, "body", tris(c.body), "lods", l.geometries.map(g => tris(g)), "wheel", tris(c.wheel), "bars", tris(c.steer), "links", tris(c.links.arm), tris(c.links.spring));
      expect(tris(c.body)).toBeLessThan(24000); expect(tris(l.geometries[1]!)).toBeLessThan(6000); expect(tris(l.geometries[2]!)).toBeLessThan(3000); expect(tris(c.wheel)).toBeLessThan(WHEEL_TRIS);
      // (all but the whip, which leans out behind)
      const b = new Box3(), at = c.body.attributes.position!, v3 = new Vector3(); for (let i = 0; i < at.count; i++) { v3.fromBufferAttribute(at, i); if (v3.y < m.size.height - 0.05) b.expandByPoint(v3); }
      expect(b.min.y).toBeGreaterThan(0.2); expect(b.max.z - b.min.z).toBeLessThan(m.size.length + 0.3); expect(b.max.x - b.min.x).toBeLessThan(m.size.width + 0.02);
      for (const g of [c.body, c.wheel, c.steer, ...l.geometries]) for (const v of g.attributes.position!.array as Float32Array) if (!Number.isFinite(v)) throw new Error("a corner nowhere");
    }
  });
  it("are got into over the side, and astride; their arms and springs reach their wheels wherever those are", () => {
    for (const [id, style] of [["dune-buggy", "climb"], ["quad-bike", "straddle"]] as const) {
      const rig = buildRig(vehicleKind(id), 1), parts = cabinOf(rig, "sand"); expect(parts.cabin.style).toBe(style); expect(rig.door).toBeNull(); expect(rig.handle).toBeNull();
      // (several materials draw nothing of a shape without groups to share out among them)
      rig.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && Array.isArray(m.material)) expect(m.geometry.groups.length, m.name).toBeGreaterThan(0); });
      expect(parts.cabin.hip[1] - parts.cabin.feet[1]).toBeGreaterThan(0.3);
      const l = sandMade(id)!.links.list[0]!, M = new Matrix4(), w = catalogModel(id)!.wheels[0]!, a = new Vector3(), end = (y: number) => a.set(0, 1, 0).applyMatrix4(linkMatrix(l, 1, w[1], w[0], y, w[1], M));
      for (const y of [0.2, 0.37, 0.6]) { end(y); expect(a.distanceTo(new Vector3(w[0] + l.to[0], y + l.to[1], w[1] + l.to[2]))).toBeLessThan(1e-3); }
      rig.dispose();
    }
  });
  it("stand on their wheels, sunk a little in a dune and not on a road", async () => {
    const w = await slope(0);
    for (const m of SAND_KINDS) for (const g of ["tarmac", "dune"] as const) {
      const v = put(w, m.id, -60, g); drive(w, v, 3, HELD); v.read(P, Q);
      expect(v.grounded).toBe(4); expect(Math.abs(P.y + v.sunk(0))).toBeLessThan(0.06);
      if (g === "tarmac") expect(v.sunk(0)).toBe(0); else expect(v.sunk(0)).toBeGreaterThan(0.01);
      v.dispose();
    }
  });
  it("go up dunes that a road car can't", async () => {
    const far: Record<string, number[]> = {};
    for (const deg of [8, 12, 18, 25, 31]) {
      const w = await slope(deg);
      for (const id of ["dune-buggy", "quad-bike", "lc300", "camry"]) {
        const v = put(w, id, -40); drive(w, v, 1, HELD);
        let top = 0, up = 1, best = -99; drive(w, v, 16, GO, () => { v.read(P, Q); if (P.z < 78) { top = Math.max(top, v.forwardSpeed); best = Math.max(best, P.z); } up = Math.min(up, uprightness(Q)); });
        (far[id] ??= []).push(Math.round(best)); if (process.env.SAY) console.log(deg, id, "to z", best.toFixed(0), "top", (top * 3.6).toFixed(0), "up", up.toFixed(2), "sunk", v.sunk(2).toFixed(2));
        v.dispose();
      }
      world!.dispose(); world = null;
    }
    // (every dune's windward side; and at its steepest only with a run at it, if then)
    for (const id of ["dune-buggy", "quad-bike"]) for (let i = 0; i < 4; i++) expect(far[id]![i], `${id} ${i}`).toBeGreaterThan(70);
    expect(far["lc300"]![1]).toBeGreaterThan(70); expect(far["lc300"]![4]).toBeLessThan(60); expect(far["camry"]![0]).toBeLessThan(0);
  });
  it("a car that digs itself in is dug out, and drives off on its boards", async () => {
    const w = await slope(0), v = put(w, "camry", 0);
    drive(w, v, 1, HELD); drive(w, v, 6, GO); v.read(P, Q);
    const at = P.z, deep = v.sunk(0);
    expect(at).toBeLessThan(6); expect(deep).toBeGreaterThan(0.05);
    // (as it's left and got into again: as deep as it was)
    const n = put(w, "camry", at); n.sinkTo([deep, deep, 0.03, 0.03]); expect(n.sunk(0)).toBeCloseTo(deep, 3);
    v.dispose(); n.freed(); drive(w, n, 5, { ...GO, throttle: 0.7 }); n.read(P, Q);
    expect(P.z - at).toBeGreaterThan(8);
  });
  it("slides down a slip face, and still steers across one", async () => {
    const w = await slope(31), h = (z: number) => Math.max(0, z - 20) * Math.tan((31 * Math.PI) / 180);
    const v = new Vehicle(w, driveSpec("dune-buggy"), { x: 0, y: h(50) + 0.7, z: 50 }, Math.PI / 2); v.ground = () => "dune";
    drive(w, v, 3.5, { throttle: 0.5, brake: 0, steer: 0, handbrake: false }); v.read(P, Q);
    expect(P.z).toBeLessThan(48.5); expect(P.x).toBeGreaterThan(6); expect(uprightness(Q)).toBeGreaterThan(0.7);
  });
  it("turn, stop and stay on their wheels thrown about on the flat", async () => {
    for (const m of SAND_KINDS) for (const g of ["dune", "sand", "tarmac"] as const) {
      const w = world = await PhysicsWorld.create(); w.addBox({ x: 900, y: 2, z: 900 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
      const v = put(w, m.id, 0, g); let up = 1;
      drive(w, v, 7, GO); const fast = v.forwardSpeed * 3.6;
      drive(w, v, 3, { ...GO, steer: 1 }, () => { v.read(P, Q); up = Math.min(up, uprightness(Q)); }); drive(w, v, 2.5, { ...GO, steer: -1 }, () => { v.read(P, Q); up = Math.min(up, uprightness(Q)); });
      let t0 = 0; drive(w, v, 5, { throttle: 0, brake: 1, steer: 0, handbrake: false }, () => { if (v.forwardSpeed > 1) t0 += STEP; });
      if (process.env.SAY) console.log(m.id, g, "7 s", fast.toFixed(0), "up", up.toFixed(2), "stops in", t0.toFixed(1));
      expect(fast).toBeGreaterThan(45); expect(up, `${m.id} on ${g}`).toBeGreaterThan(0.8); expect(t0).toBeLessThan(6);
      w.dispose(); world = null;
    }
  });
});
