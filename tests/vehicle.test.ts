import { afterEach, describe, expect, it } from "vitest";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { driverInput, type DriverWish } from "../src/engine/vehicle/logic";
import { DRIVEABLE, driveSpec } from "../src/engine/vehicle/specs";
import { MODELS, catalogModel } from "../src/world/traffic/catalog";
import { Vehicle } from "../src/engine/vehicle/Vehicle";
import { rollStiffness } from "../src/engine/vehicle/suspension";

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
    for (const [i, name] of DRIVEABLE.entries()) {
      const car = new Vehicle(w, driveSpec(name), { x: -50 + (i % 14) * 7, y: 0.3, z: -100 }, 0);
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
    const car = new Vehicle(w, driveSpec("raptor"), { x: 20, y: 0.3, z: -60 }, Math.PI / 2);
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

  it("tells where each wheel is: rolling as fast as it goes, the front ones steering, on its springs", async () => {
    const w = await course();
    const spec = driveSpec("sedan"), car = new Vehicle(w, spec, { x: -20, y: 0.3, z: -200 }, 0);
    const pose = { steer: 0, angle: 0, spin: 0, y: 0 };
    drive(w, car, 1.5, { throttle: 0, brake: 0, steer: 0, handbrake: true });
    for (let i = 0; i < 4; i++) {
      car.wheel(i, pose);
      // (standing: straight, still, its middle about a tyre's radius up)
      expect(Math.abs(pose.steer)).toBeLessThan(1e-3);
      expect(Math.abs(pose.spin)).toBeLessThan(0.2);
      expect(Math.abs(pose.y - spec.wheels[i]!.radius)).toBeLessThan(0.06);
    }
    drive(w, car, 4, { throttle: 0.5, brake: 0, steer: 0, handbrake: false });
    const v = car.forwardSpeed;
    expect(v).toBeGreaterThan(5);
    let before = 0;
    for (let i = 0; i < 4; i++) {
      car.wheel(i, pose);
      // turning forward at v / r (a little more on the driven ones, under power)
      expect(pose.spin / (v / spec.wheels[i]!.radius)).toBeGreaterThan(0.97);
      expect(pose.spin / (v / spec.wheels[i]!.radius)).toBeLessThan(1.1);
      if (i === 0) before = pose.angle;
    }
    w.step(STEP);
    car.wheel(0, pose);
    let turned = pose.angle - before;
    turned -= Math.round(turned / (2 * Math.PI)) * 2 * Math.PI;
    expect(turned).toBeCloseTo((v / spec.wheels[0]!.radius) * STEP, 1);
    // steered right: the front wheels turn that way (− in Jolt's sense), the back ones don't
    drive(w, car, 0.6, { throttle: 0.3, brake: 0, steer: 1, handbrake: false });
    for (let i = 0; i < 4; i++) {
      car.wheel(i, pose);
      if (spec.wheels[i]!.front) expect(pose.steer).toBeLessThan(-0.05);
      else expect(Math.abs(pose.steer)).toBe(0);
    }
    car.dispose();
  });

  it("is put together sensibly: gears, brakes, springs", () => {
    for (const name of DRIVEABLE) for (const variant of [0, 1]) {
      const s = driveSpec(name, variant), id = `${name}/${variant}`;
      // each gear taller than the last, and changing up leaves the engine above where it changes down
      for (let g = 1; g < s.gears.length; g++) {
        expect(s.gears[g]!, id).toBeLessThan(s.gears[g - 1]!);
        expect(s.shiftUp * s.gears[g]! / s.gears[g - 1]!, id).toBeGreaterThan(s.shiftDown * 1.2);
      }
      expect(s.reverse, id).toBeLessThan(0);
      expect(s.idle, id).toBeLessThan(s.shiftDown);
      expect(s.shiftUp, id).toBeLessThan(s.rpm);
      // the top gear can reach the top speed below the highest revs
      const wheelRpm = s.top_speed / s.wheels[0]!.radius * 60 / (2 * Math.PI);
      expect(wheelRpm * s.gears[s.gears.length - 1]! * s.final, id).toBeLessThan(s.rpm);
      // the torque curve: from idle to the most, never more than all of it
      expect(Math.max(...s.curve.map(c => c[1])), id).toBeCloseTo(1, 1);
      for (const [, k] of s.curve) expect(k, id).toBeLessThanOrEqual(1);
      // more brake at the front
      expect(s.brakeFront, id).toBeGreaterThan(0.5);
      expect(s.brakeFront, id).toBeLessThan(0.75);
      // springs and dampers as real ones are (docs/suspension.md): ride frequencies of a road
      // vehicle, the back a little higher than the front (a flat ride), rebound damping about twice
      // bump, and travel that holds the car up with room to spare
      const f = s.suspension.front, r = s.suspension.rear;
      for (const a of [f, r]) {
        expect(a.hz, id).toBeGreaterThan(1);
        // (a sports car's up to about 2)
        expect(a.hz, id).toBeLessThan(2);
        expect(a.bumpZeta, id).toBeGreaterThanOrEqual(0.2);
        expect(a.bumpZeta, id).toBeLessThanOrEqual(0.4);
        expect(a.reboundZeta / a.bumpZeta, id).toBeGreaterThan(1.8);
        expect(a.reboundZeta / a.bumpZeta, id).toBeLessThan(3);
        expect(a.preload, id).toBeGreaterThan(0);
        expect(a.X0, id).toBeLessThan(a.Xhard * 0.6);
        expect(a.bar, id).toBeGreaterThanOrEqual(0);
        expect(a.rest, id).toBeGreaterThan(a.min);
        expect(a.rest, id).toBeLessThan(a.max);
      }
      expect(r.hz / f.hz, id).toBeGreaterThan(1.05);
      expect(r.hz / f.hz, id).toBeLessThan(1.25);
      // more of the roll stiffness at the front than its share of the weight (it understeers, steadily)
      expect(rollStiffness(f) / (rollStiffness(f) + rollStiffness(r)), id).toBeGreaterThan(f.share);
      // it leans as its kind does: SUVs and pickups 4–8 °/g, a saloon 2.5–6 (OptimumG)
      const saloon = ["sedan", "taxi", "coupe", "hatchback"].includes(catalogModel(name)?.category ?? name);
      // (a sports saloon or coupe on stiff springs 2–3; a low sporting SUV, or one held by active bars, a little under 4)
      expect(s.suspension.gradient, id).toBeGreaterThan(saloon ? 2 : 3.3);
      expect(s.suspension.gradient, id).toBeLessThan(saloon ? 6 : 8);
      expect(s.massY, id).toBeLessThan(s.top);
    }
    // the big ones softer than a saloon; a pickup's leaf-sprung back the stiffest
    expect(driveSpec("suv").suspension.front.hz).toBeLessThan(driveSpec("sedan").suspension.front.hz);
    expect(driveSpec("pickup").suspension.front.hz).toBeLessThan(driveSpec("sedan").suspension.front.hz);
    expect(driveSpec("pickup").suspension.rear.kind).toBe("leaf");
    // (and the catalog's leaf-sprung pickups so too)
    for (const m of MODELS) if (m.specs.springs === "pickup") expect(driveSpec(m.id).suspension.rear.kind, m.id).toBe("leaf");
  });

  it("stands still on its springs: no jitter, it falls asleep, its wheels at rest", async () => {
    const w = await course();
    const v = { x: 0, y: 0, z: 0 }, st = { contact: false, travel: 0, used: 0, force: 0, speed: 0, damper: 0, stop: false };
    for (const [i, name] of DRIVEABLE.entries()) for (const variant of [0]) {
      const spec = driveSpec(name, variant), car = new Vehicle(w, spec, { x: -50 + (i % 14) * 7, y: 0.3, z: -60 }, 0);
      drive(w, car, 2.5, { throttle: 0, brake: 0, steer: 0, handbrake: true });
      car.velocity(v);
      expect(Math.hypot(v.x, v.y, v.z), name).toBeLessThan(0.01);
      drive(w, car, 3, { throttle: 0, brake: 0, steer: 0, handbrake: true });
      expect(car.asleep, name).toBe(true);
      // (each wheel holding up its share, a few millimetres from where it's meant to stand)
      let total = 0;
      for (let i = 0; i < 4; i++) {
        car.suspension(i, st);
        expect(st.contact).toBe(true);
        expect(Math.abs(st.travel), `${name} wheel ${i}`).toBeLessThan(0.006);
        expect(st.stop).toBe(false);
        total += st.force;
      }
      expect(total / (spec.mass * w.gravity), name).toBeCloseTo(1, 1);
      car.dispose();
    }
  });

  it("holds steady at a coarser step and in other gravity, and over the dunes stays off its bump stops mostly", async () => {
    const w = await course();
    const p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 1 }, st = { contact: false, travel: 0, used: 0, force: 0, speed: 0, damper: 0, stop: false };
    // a step twice as long as the game's: across the dunes, still upright and finite
    const car = new Vehicle(w, driveSpec("raptor"), { x: 20, y: 0.3, z: -20 }, Math.PI / 2);
    let tilt = 1, onStops = 0, steps = 0;
    let steer = 0;
    for (let t = 0; t < 9; t += 1 / 30) {
      const d = driverInput({ throttle: 1, brake: 0, steer: 0, handbrake: false }, car.forwardSpeed, steer, 1 / 30, car.spec.top_speed);
      steer = d.right;
      car.input(d);
      w.step(1 / 30);
      car.read(p, q);
      tilt = Math.min(tilt, 1 - 2 * (q.x * q.x + q.z * q.z));
      for (let i = 0; i < 4; i++) if (car.suspension(i, st).stop) onStops++;
      steps++;
    }
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    expect(p.x).toBeGreaterThan(100);
    expect(tilt).toBeGreaterThan(0.6);
    // (the long-travel desert pickup soaks the dunes up: on a bump stop less than a tenth of the time)
    expect(onStops / (steps * 4)).toBeLessThan(0.1);
    car.dispose();
    // lighter gravity: the same springs squashed less (its wheels hang lower under it), all four down, still
    w.setGravity(4);
    const light = new Vehicle(w, driveSpec("suv"), { x: -40, y: 0.3, z: -150 }, 0);
    drive(w, light, 4, { throttle: 0, brake: 0, steer: 0, handbrake: true });
    light.read(p, q);
    expect(light.grounded).toBe(4);
    expect(Math.abs(p.y)).toBeLessThan(0.03);
    for (let i = 0; i < 4; i++) expect(light.suspension(i, st).travel).toBeLessThan(-0.04);
    light.velocity(p);
    expect(Math.hypot(p.x, p.y, p.z)).toBeLessThan(0.01);
    light.dispose();
    w.setGravity(9.81);
  });

  it("frees everything it made", async () => {
    const w = await course();
    const before = w.count;
    const car = new Vehicle(w, driveSpec("rav4"), { x: 0, y: 0.3, z: 0 }, 0);
    expect(w.count).toBe(before + 1);
    drive(w, car, 0.5, { throttle: 1, brake: 0, steer: 0, handbrake: false });
    car.dispose();
    expect(w.count).toBe(before);
    w.step(STEP);
  });
});
