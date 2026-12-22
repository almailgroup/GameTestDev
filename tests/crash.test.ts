import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { driveSpec } from "../src/engine/vehicle/specs";
import { Vehicle } from "../src/engine/vehicle/Vehicle";
import { bodyPlan, CrashCar, HIT, impactKind, massOf, reaction, shapeOf } from "../src/world/traffic/crash";
import { Traffic, type CrashEvent } from "../src/world/traffic/Traffic";
import type { Road } from "../src/world/traffic/roads";
import { rng } from "../src/world/kit/Kit";
import { crashInto, describeCrash, intoWall } from "./helpers/crash";
import { useModelCars } from "./helpers/modelCars";

// (the traffic is the catalog's vehicles: their models read as the game reads them)
beforeAll(() => useModelCars(), 60_000);

/**
 * Crashes (world/traffic/crash.ts): the traffic's cars and parked ones are bodies of their real
 * weight, so a car driven into one exchanges momentum with it; one that's hit is a wreck that slides
 * to a stop on its wheels, and the traffic queues behind it and goes round it.
 */

describe("vehicles' weights and shapes", () => {
  it("by category, by name, or by size", () => {
    expect(massOf({ length: 4.8, width: 1.85, height: 1.45, category: "sedan" })).toBe(1500);
    expect(massOf({ length: 5, width: 2, height: 1.9, category: "suv" })).toBe(2600);
    expect(massOf({ length: 12, width: 2.55, height: 3.3, category: "bus" })).toBe(12000);
    expect(massOf({ length: 5, width: 2, height: 1.9, category: "suv", mass: 2730 })).toBe(2730);
    // (nothing said: from its size, as a real one of that size weighs)
    const guess = (l: number, w: number, h: number) => massOf({ length: l, width: w, height: h });
    expect(guess(4.7, 1.8, 1.45)).toBeGreaterThan(1250);
    expect(guess(4.7, 1.8, 1.45)).toBeLessThan(1750);
    expect(guess(5.1, 2.0, 1.9)).toBeGreaterThan(2200);
    expect(guess(5.1, 2.0, 1.9)).toBeLessThan(3000);
    expect(guess(12, 2.55, 3.3)).toBeGreaterThan(9000);
    expect(guess(2, 0.75, 1.2)).toBeLessThan(400);
    expect(shapeOf({ length: 5.8, width: 2, height: 1.9, name: "pickup" })).toBe("pickup");
    expect(shapeOf({ length: 8.7, width: 2.5, height: 3.1, name: "tanker" })).toBe("truck");
    expect(shapeOf({ length: 2, width: 0.7, height: 1.6, name: "scooter" })).toBe("bike");
    expect(shapeOf({ length: 4.7, width: 1.75, height: 2, name: "van" })).toBe("van");
  });

  it("are shaped like the vehicle: within its outline, low down, wheels under it", () => {
    for (const b of [{ length: 4.86, width: 1.86, height: 1.45, category: "sedan" }, { length: 5, width: 2, height: 1.96, category: "suv" }, { length: 12, width: 2.56, height: 3.34, category: "bus" }, { length: 8.7, width: 2.5, height: 3.15, category: "tanker" }]) {
      const p = bodyPlan(b);
      for (const box of p.boxes) {
        expect(box.at.y - box.size.y / 2).toBeGreaterThan(0.1);
        expect(box.at.y + box.size.y / 2).toBeLessThanOrEqual(b.height + 1e-6);
        expect(Math.abs(box.at.z) + box.size.z / 2).toBeLessThanOrEqual(b.length / 2 + 1e-6);
        expect(box.size.x).toBeLessThanOrEqual(b.width + 1e-6);
      }
      expect(p.com.y / b.height).toBeLessThan(0.42);
      expect(p.wheels).toHaveLength(4);
      for (const w of p.wheels) { expect(Math.abs(w.x)).toBeLessThan(b.width / 2); expect(Math.abs(w.z)).toBeLessThan(b.length / 2); }
    }
  });

  it("drivers react as drivers do", () => {
    const r = rng(5);
    for (let i = 0; i < 200; i++) {
      const hard = i % 2 === 0, a = reaction(hard ? 8 : 2, r);
      expect(a.brakeAt).toBeGreaterThan(0.3);
      expect(a.brakeAt).toBeLessThan(1.2);
      expect(a.hazardsAt).toBeGreaterThan(a.brakeAt);
      if (a.outAt !== null) expect(a.outAt).toBeGreaterThan(3);
      expect(a.clearAt).toBeGreaterThan(60);
    }
    expect(impactKind(0.5)).toBe("touch");
    expect(impactKind(3)).toBe("bump");
    expect(impactKind(7)).toBe("crash");
    expect(impactKind(14)).toBe("smash");
  });
});

describe("a body of its real weight", () => {
  it("holds where it's put, feels nothing of a light touch, and knows when it's been hit", async () => {
    const w = await PhysicsWorld.create();
    try {
      w.addBox({ x: 100, y: 2, z: 100 }, { x: 0, y: -1, z: 0 });
      const at = { x: 0, y: 0, z: 0 }, rot = { x: 0, y: 0, z: 0, w: 1 };
      const cc = new CrashCar(w, { length: 4.8, width: 1.85, height: 1.45, category: "sedan" }, at, rot);
      let most = 0;
      for (let i = 0; i < 300; i++) { cc.follow(at, rot, 1 / 60); w.step(1 / 60); most = Math.max(most, cc.hit()); }
      expect(most).toBeLessThan(0.01);
      const p = { x: 0, y: 0, z: 0 };
      cc.read(p, rot);
      expect(Math.hypot(p.x, p.y, p.z)).toBeLessThan(1e-3);
      // a 20 kg crate thrown at it at 6 m/s: a nudge, not a crash
      const crate = w.addBox({ x: 0.5, y: 0.5, z: 0.5 }, { x: 3, y: 0.8, z: 0 }, { motion: "dynamic", mass: 20 });
      w.setGravityFactor(crate, 0);
      w.setVelocity(crate, { x: -6, y: 0, z: 0 });
      most = 0;
      for (let i = 0; i < 60; i++) { cc.follow(at, rot, 1 / 60); w.step(1 / 60); most = Math.max(most, cc.hit()); }
      expect(most).toBeLessThan(HIT);
      // a 1,000 kg block at 6 m/s: hit
      const block = w.addBox({ x: 1.5, y: 1, z: 1.5 }, { x: -4, y: 0.8, z: 0 }, { motion: "dynamic", mass: 1000 });
      w.setGravityFactor(block, 0);
      w.setVelocity(block, { x: 6, y: 0, z: 0 });
      most = 0;
      for (let i = 0; i < 60; i++) { cc.follow(at, rot, 1 / 60); w.step(1 / 60); most = Math.max(most, cc.hit()); }
      expect(most).toBeGreaterThan(HIT);
      cc.dispose();
    } finally {
      w.dispose();
    }
  });

  it("follows where it's driven, turning and climbing", async () => {
    const w = await PhysicsWorld.create();
    try {
      const cc = new CrashCar(w, { length: 5, width: 2, height: 1.9, category: "suv" }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 });
      const p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 1 };
      let worst = 0, knock = 0;
      // round a 40 m circle at 12 m/s, up a 5 % climb
      for (let i = 1; i <= 240; i++) {
        const t = i / 60, a = (12 * t) / 40, x = 40 * Math.sin(a), z = 40 - 40 * Math.cos(a), y = 0.05 * 12 * t;
        const yaw = a, hq = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
        cc.read(p, q);
        if (i > 2) worst = Math.max(worst, Math.hypot(p.x - (40 * Math.sin((12 * (t - 1 / 60)) / 40)), p.z - (40 - 40 * Math.cos((12 * (t - 1 / 60)) / 40))));
        cc.follow({ x, y, z }, hq, 1 / 60);
        w.step(1 / 60);
        knock = Math.max(knock, cc.hit());
      }
      expect(worst).toBeLessThan(0.05);
      expect(knock).toBeLessThan(0.05);
      cc.dispose();
    } finally {
      w.dispose();
    }
  });

  it("goes the speed it's driven at whatever the screen's frame rate, and a frame of next to no time doesn't fling it", async () => {
    for (const fps of [60, 120, 144, 90, 30]) {
      const w = await PhysicsWorld.create();
      try {
        const cc = new CrashCar(w, { length: 5, width: 2, height: 1.9, category: "suv" }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 });
        const p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 1 }, v = { x: 0, y: 0, z: 0 }, at = { x: 0, y: 0, z: 0 };
        const V = 20;
        let t = 0, owed = 0, fastest = 0, knock = 0, off = 0;
        for (let i = 0; i < 4 * fps; i++) {
          // (now and then one straight after another, as after a hitch)
          const dt = i % 37 === 20 ? 1e-4 : 1 / fps;
          // (as the game's frame: the steps it's owed, then the traffic moves on and says where next)
          owed += dt;
          for (; owed >= 1 / 60; owed -= 1 / 60) { w.step(1 / 60); fastest = Math.max(fastest, cc.velocity(v).z); }
          knock = Math.max(knock, cc.hit());
          t += dt;
          at.z = V * (t + dt);
          cc.follow(at, q, dt);
          cc.read(p, { x: 0, y: 0, z: 0, w: 1 });
          if (i > 10) off = Math.max(off, Math.abs(p.z - V * t));
        }
        expect(knock, `${fps} fps`).toBeLessThan(0.05);
        expect(fastest, `${fps} fps`).toBeLessThan(V * 2.1);
        expect(off, `${fps} fps`).toBeLessThan(V / 30 + 0.05);
        cc.dispose();
      } finally {
        w.dispose();
      }
    }
  });

  it("turned round at a stroke is put there, not spun there (which would read as a crash)", async () => {
    const w = await PhysicsWorld.create();
    try {
      const cc = new CrashCar(w, { length: 5, width: 2, height: 1.9, category: "suv" }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 });
      const p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 1 }, back = { x: 0, y: 1, z: 0, w: 0 };
      cc.follow(p, q, 1 / 60); w.step(1 / 60);
      cc.follow({ x: 0, y: 0, z: 0 }, back, 1 / 60); w.step(1 / 60);
      expect(cc.hit()).toBeLessThan(0.05);
      cc.read(p, q);
      expect(Math.abs(q.y)).toBeCloseTo(1, 3);
      cc.dispose();
    } finally {
      w.dispose();
    }
  });
});

// [the struck vehicle, its size and category]
const CLASSES: [string, { length: number; width: number; height: number; category: string }][] = [
  ["scooter", { length: 1.99, width: 0.7, height: 1.62, category: "scooter" }],
  ["sedan", { length: 4.86, width: 1.86, height: 1.45, category: "sedan" }],
  ["suv", { length: 5, width: 2, height: 1.96, category: "suv" }],
  ["bus", { length: 12, width: 2.56, height: 3.34, category: "bus" }],
];

describe("a crash at 50 km/h into the back of a still vehicle", () => {
  const results: Record<string, Awaited<ReturnType<typeof crashInto>>> = {};
  for (const [name, body] of CLASSES) {
    it(`${name}: momentum shared as two bodies share it, then it slides to a stop`, async () => {
      const r = (results[name] = await crashInto(body, 50, "suv"));
      console.log(describeCrash(name, r));
      expect(r.crashed).toBe(true);
      expect(r.before * 3.6).toBeGreaterThan(45);
      // (momentum kept, as near as a moment of tyres and air on both allow)
      expect(r.p1 / r.p0).toBeGreaterThan(0.9);
      expect(r.p1 / r.p0).toBeLessThan(1.08);
      // a car crash is nearly plastic: the struck one goes off at about the shared speed, a little faster (restitution ~0.1)
      const shared = (r.bulletMass * r.before) / (r.bulletMass + r.targetMass);
      expect(r.targetAfter).toBeGreaterThan(shared * 0.9);
      expect(r.targetAfter).toBeLessThan(shared * 1.4);
      // the bullet isn't stopped dead (nor thrown back), as off a wall
      expect(r.bulletAfter).toBeGreaterThan(-0.5);
      expect(r.bulletAfter).toBeLessThan(r.targetAfter + 0.5);
      // the struck one slides to a stop, on its wheels, in a sensible way
      expect(r.stopT).toBeLessThan(8);
      expect(r.shoved).toBeLessThan(40);
    }, 60000);
  }
  it("the heavier the struck one, the less it's moved", () => {
    const v = CLASSES.map(([n]) => results[n]?.targetAfter ?? NaN);
    for (let i = 1; i < v.length; i++) expect(v[i]!).toBeLessThan(v[i - 1]!);
    // (a 12 t bus hardly moves for a 2.6 t SUV: under 12 km/h)
    expect(results.bus!.targetAfter * 3.6).toBeLessThan(12);
  });
});

describe("a wall at 50 km/h", () => {
  it("a glancing blow scrapes speed off; the steeper, the more; head on, it stops (with a small rebound)", async () => {
    const kept: number[] = [];
    for (const angle of [10, 20, 30, 90]) {
      const r = await intoWall(angle, 50);
      console.log(`wall at ${String(angle).padStart(2)}°: ${r.before.toFixed(1)} → ${r.after.toFixed(1)} km/h 0.5 s on (along it ${r.along.toFixed(1)}, off it ${r.away.toFixed(1)}); worst step ${r.worstStep.toFixed(1)} m/s`);
      kept.push(r.after / r.before);
      if (angle === 10) {
        // (it scrapes along, not stopped as by a snag)
        expect(r.after / r.before).toBeGreaterThan(0.75);
        expect(r.worstStep).toBeLessThan(2.5);
      }
      if (angle === 20) expect(r.after / r.before).toBeGreaterThan(0.6);
      if (angle === 90) {
        expect(r.after).toBeLessThan(8);
        expect(Math.abs(r.along)).toBeLessThan(2);
      }
    }
    for (let i = 1; i < kept.length; i++) expect(kept[i]!).toBeLessThan(kept[i - 1]!);
  }, 60000);
});

const straight = (lanes: number): Road => ({ pts: [[0, -700], [0, 700]], width: lanes * 7, lanes, oneWay: false, kind: "main", speed: 16 });

describe("a crash in the traffic", () => {
  it("a car that runs into one stopped in its lane crashes: it shoves it (no bulldozing), the traffic behind queues and goes round", async () => {
    const world = await PhysicsWorld.create();
    world.addBox({ x: 2000, y: 2, z: 2000 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
    const t = new Traffic(new THREE.Scene(), [straight(2)], { seed: 3, world });
    const crashes: CrashEvent[] = [];
    t.onCrash = e => crashes.push(e);
    const focus = new THREE.Vector3(0, 0, 0), DT = 1 / 60;
    // an SUV stood in the kerb lane going +z (and not told to the traffic: as if it had just cut in)
    const car = new Vehicle(world, driveSpec("suv"), { x: -5.25, y: 0.3, z: 20 }, 0);
    const P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0, w: 1 };
    let wreck: { uid: number; z: number } | null = null, passed = 0, through = 0, overlap = 0, hazards = false;
    const behind = new Map<number, number>();
    for (let time = 0; time < 70; time += DT) {
      car.input({ forward: 0, right: 0, brake: 1, handBrake: 1 });
      world.step(DT);
      t.update(DT, focus);
      if (!wreck && crashes.length) wreck = { uid: crashes[0]!.uid, z: 0 };
      if (!wreck) continue;
      const w = t.find(wreck.uid);
      if (!w) break;
      wreck.z = w.z;
      if (w.ind === 2) hazards = true;
      for (const s of t.near(0, 0, 400)) {
        if (s.uid === wreck.uid || Math.cos(s.yaw) < 0.5 || s.x > 0) continue;
        // (who was behind it, and who's got by since)
        const was = behind.get(s.uid);
        if (s.z < w.z - 6) behind.set(s.uid, s.z);
        else if (was !== undefined && s.z > w.z + 6) { passed++; behind.delete(s.uid); }
        // (nobody drives through it)
        if (Math.abs(s.z - w.z) < (s.kind.length + w.kind.length) / 2 - 0.3 && Math.abs(s.x - w.x) < (s.kind.width + w.kind.width) / 2 - 0.3) overlap++;
      }
      through++;
    }
    car.read(P, Q);
    expect(crashes.length).toBeGreaterThanOrEqual(1);
    // (the SUV was shoved on, not left standing as a wall nor thrown away)
    expect(P.z - 20).toBeGreaterThan(0.3);
    expect(P.z - 20).toBeLessThan(15);
    expect(hazards).toBe(true);
    expect(through).toBeGreaterThan(60 * 20);
    // the traffic got by it, in the other lane, without running into it
    expect(passed).toBeGreaterThan(3);
    expect(overlap).toBe(0);
    // (and one crash didn't set off a pile-up)
    expect(crashes.length).toBeLessThanOrEqual(2);
    t.dispose();
    car.dispose();
    world.dispose();
  }, 60000);
});
