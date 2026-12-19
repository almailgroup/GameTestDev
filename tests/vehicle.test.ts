import { afterEach, describe, expect, it } from "vitest";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { driverInput, type DriverWish } from "../src/engine/vehicle/logic";
import { DRIVEABLE, driveSpec } from "../src/engine/vehicle/specs";
import { Vehicle } from "../src/engine/vehicle/Vehicle";

/**
 * Driving in Jolt (engine/vehicle/Vehicle.ts): the vehicles stand on their wheels, drive, steer the
 * right way, take a kerb and the desert's dunes, stop at a wall, and don't go through the ground.
 */

let world: PhysicsWorld | null = null;
afterEach(() => { world?.dispose(); world = null; });

const STEP = 1 / 60;

/** flat ground (a height field, as the country's), dunes past x = 60, a kerb, and a wall */
async function course(): Promise<PhysicsWorld> {
  const w = world = await PhysicsWorld.create();
  const n = 129, cell = 4, x0 = -256, z0 = -256, h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * cell, z = z0 + j * cell;
    h[j * n + i] = x > 60 ? 1.5 * Math.sin(x / 12) * Math.cos(z / 15) + 1.5 : 0;
  }
  w.addHeightField(h, n, x0, z0, cell, { friction: 0.8 });
  // a kerb across the way at z = 30, and a wall at z = 90
  w.addBox({ x: 30, y: 0.15, z: 3 }, { x: 0, y: 0.075, z: 31.5 });
  w.addBox({ x: 30, y: 4, z: 1 }, { x: 0, y: 2, z: 90.5 });
  return w;
}

function drive(w: PhysicsWorld, car: Vehicle, seconds: number, wish: DriverWish, each?: (t: number) => void): void {
  let steer = 0;
  for (let t = 0; t < seconds; t += STEP) {
    const d = driverInput(wish, car.forwardSpeed, steer, STEP, car.spec.top_speed);
    steer = d.right;
    car.input(d);
    w.step(STEP);
    each?.(t);
  }
}

describe("a vehicle in Jolt", () => {
  it("settles on its wheels with them on the ground", async () => {
    const w = await course();
    for (const name of DRIVEABLE) {
      const car = new Vehicle(w, driveSpec(name), { x: name.length * 9 - 60, y: 0.3, z: -100 }, 0);
      drive(w, car, 2, { throttle: 0, brake: 0, steer: 0, handbrake: true });
      const p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 1 };
      car.read(p, q);
      expect(car.grounded, name).toBe(4);
      // (the model's wheels on y = 0: within a few centimetres of the ground)
      expect(Math.abs(p.y), name).toBeLessThan(0.08);
      car.dispose();
    }
  });

  it("drives forward, over a kerb, and stops at a wall", async () => {
    const w = await course();
    const car = new Vehicle(w, driveSpec("suv"), { x: 0, y: 0.3, z: 0 }, 0);
    const p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 1 };
    let lowest = Infinity, tilt = 1;
    drive(w, car, 12, { throttle: 1, brake: 0, steer: 0, handbrake: false }, () => {
      car.read(p, q);
      lowest = Math.min(lowest, p.y);
      tilt = Math.min(tilt, 1 - 2 * (q.x * q.x + q.z * q.z));
    });
    car.read(p, q);
    // against the wall (its nose 2.5 m ahead of its middle), not through it, and never under the ground
    expect(p.z).toBeGreaterThan(80);
    expect(p.z).toBeLessThan(90 - 2.3);
    expect(lowest).toBeGreaterThan(-0.2);
    expect(tilt).toBeGreaterThan(0.85);
  });

  it("turns right when steered right, and reverses on the brake once stopped", async () => {
    const w = await course();
    const car = new Vehicle(w, driveSpec("sedan"), { x: 0, y: 0.3, z: -150 }, 0);
    drive(w, car, 3, { throttle: 0.6, brake: 0, steer: 1, handbrake: false });
    const p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 1 };
    car.read(p, q);
    // facing +z, its right is -x
    expect(p.x).toBeLessThan(-1);
    drive(w, car, 3, { throttle: 0, brake: 1, steer: 0, handbrake: false });
    drive(w, car, 2, { throttle: 0, brake: 1, steer: 0, handbrake: false });
    expect(car.forwardSpeed).toBeLessThan(-1);
  });

  it("crosses the dunes at speed and stays upright", async () => {
    const w = await course();
    const car = new Vehicle(w, driveSpec("buggy"), { x: 20, y: 0.3, z: -60 }, Math.PI / 2);
    const p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 1 };
    let tilt = 1;
    drive(w, car, 9, { throttle: 1, brake: 0, steer: 0, handbrake: false }, () => {
      car.read(p, q);
      tilt = Math.min(tilt, 1 - 2 * (q.x * q.x + q.z * q.z));
    });
    car.read(p, q);
    expect(p.x).toBeGreaterThan(120);
    expect(tilt).toBeGreaterThan(0.6);
    expect(p.y).toBeGreaterThan(-0.3);
  });

  it("frees everything it made", async () => {
    const w = await course();
    const before = w.count;
    const car = new Vehicle(w, driveSpec("quad"), { x: 0, y: 0.3, z: 0 }, 0);
    expect(w.count).toBe(before + 1);
    drive(w, car, 0.5, { throttle: 1, brake: 0, steer: 0, handbrake: false });
    car.dispose();
    expect(w.count).toBe(before);
    w.step(STEP);
  });
});
