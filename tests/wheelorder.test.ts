import { describe, expect, it } from "vitest";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { driverInput } from "../src/engine/vehicle/logic";
import { DRIVEABLE, driveSpec } from "../src/engine/vehicle/specs";
import { Vehicle } from "../src/engine/vehicle/Vehicle";

/**
 * Which wheel is which: the catalog has each model's wheels in whatever order its file did, and the
 * differentials and axles go by number, so a car's wheels are put in one order (front left, front
 * right, back left, back right). With them out of it, a car's driven by the wheels of one side, or a
 * diagonal: it spins out one way and pushes on the other.
 */

const STEP = 1 / 60;

/** A flat place with this grip, and the car standing on it (`spec`: its own numbers, or changed ones). */
async function on(friction: number, id: string, spec = driveSpec(id)): Promise<{ w: PhysicsWorld; car: Vehicle }> {
  const w = await PhysicsWorld.create();
  w.addBox({ x: 400, y: 1, z: 400 }, { x: 0, y: -1, z: 0 }, { friction });
  const car = new Vehicle(w, spec, { x: 0, y: 0.05, z: 0 }, 0);
  for (let i = 0; i < 60; i++) { car.input({ forward: 0, right: 0, brake: 0, handBrake: 1 }); w.step(STEP); }
  return { w, car };
}

/** Full throttle from rest, the steering held right over (+1 right, −1 left): how far round it's turned, how far it's gone each way, how fast. */
async function launch(id: string, side: number): Promise<{ yaw: number; across: number; along: number; v: number }> {
  const { w, car } = await on(0.8, id), p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 1 };
  let steer = 0, yaw = 0, was = 0;
  for (let t = 0; t < 4; t += STEP) {
    const d = driverInput({ throttle: 1, brake: 0, steer: side, handbrake: false }, car.forwardSpeed, steer, STEP, car.spec.top_speed);
    steer = d.right;
    car.input(d);
    w.step(STEP);
    car.read(p, q);
    const now = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)), by = now - was;
    yaw += Math.atan2(Math.sin(by), Math.cos(by));
    was = now;
  }
  const out = { yaw, across: p.x, along: p.z, v: car.forwardSpeed };
  car.dispose(); w.dispose();
  return out;
}

describe("each car's wheels", () => {
  it("are in one order: front left, front right, back left, back right", () => {
    for (const id of DRIVEABLE) {
      const w = driveSpec(id).wheels;
      expect(w.map(x => `${x.front ? "F" : "R"}${x.x > 0 ? "L" : "R"}`), id).toEqual(["FL", "FR", "RL", "RR"]);
      expect(Math.min(w[0]!.z, w[1]!.z), id).toBeGreaterThan(Math.max(w[2]!.z, w[3]!.z) + 1.5);
    }
  });

  it("are driven in pairs, on ice: a rear-drive car's back two spin, neither of its front ones, and never one side alone", async () => {
    const pose = { steer: 0, angle: 0, spin: 0, y: 0 };
    for (const id of DRIVEABLE) {
      // (its tyres' grip is their own, not the ground's: a quarter of it, so a small engine spins them too)
      const own = driveSpec(id), { w, car } = await on(0.1, id, { ...own, gripLong: own.gripLong / 4 }), s = car.spec, most = { FL: 0, FR: 0, RL: 0, RR: 0 };
      // (by where each wheel is, not by its number)
      const names = s.wheels.map(x => `${x.z > 0 ? "F" : "R"}${x.x > 0 ? "L" : "R"}` as keyof typeof most);
      for (let t = 0; t < 3; t += STEP) {
        car.input({ forward: 1, right: 0, brake: 0, handBrake: 0 });
        w.step(STEP);
        names.forEach((k, i) => { car.wheel(i, pose); most[k] = Math.max(most[k], pose.spin * s.wheels[i]!.radius - car.forwardSpeed); });
      }
      const told = `${id}: ${Object.entries(most).map(([k, x]) => `${k} ${x.toFixed(1)}`).join(", ")} m/s of wheelspin`;
      if (s.drive === "rear") {
        expect(Math.max(most.FL, most.FR), told).toBeLessThan(0.5);
        expect(Math.min(most.RL, most.RR), told).toBeGreaterThan(0.1);
      }
      // (one of a pair never spins with its other half idle)
      for (const [l, r] of [[most.FL, most.FR], [most.RL, most.RR]] as const) expect(Math.min(l, r), told).toBeGreaterThan(0.45 * Math.max(l, r) - 0.5);
      car.dispose(); w.dispose();
    }
  }, 120_000);

  it("full throttle on full lock, to the left and to the right: the same turn, mirrored", async () => {
    for (const id of DRIVEABLE) {
      const r = await launch(id, 1), l = await launch(id, -1), far = Math.hypot(r.across, r.along);
      const told = `${id}: right ${((r.yaw * 180) / Math.PI).toFixed(0)}° ${r.v.toFixed(1)} m/s, left ${((l.yaw * 180) / Math.PI).toFixed(0)}° ${l.v.toFixed(1)} m/s`;
      expect(r.yaw, told).toBeLessThan(-0.8);
      expect(l.yaw, told).toBeGreaterThan(0.8);
      expect(Math.abs(r.yaw + l.yaw), told).toBeLessThan(0.08 * Math.abs(r.yaw));
      // (inside wheels spinning at the edge of their grip differ a little by themselves)
      expect(Math.abs(r.v - l.v), told).toBeLessThan(Math.max(1, 0.12 * r.v));
      expect(Math.hypot(r.across + l.across, r.along - l.along), told).toBeLessThan(0.6 + 0.1 * far);
    }
  }, 180_000);
});
