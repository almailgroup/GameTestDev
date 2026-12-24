import { beforeAll, describe, expect, it } from "vitest";
import { MODELS, catalogModel, type CatalogModel } from "../src/world/traffic/catalog";
import { DRIVEABLE, driveSpec, handlingOf, lockFor } from "../src/engine/vehicle/specs";
import { driverInput, steerLimit, steerSmooth, type Hands } from "../src/engine/vehicle/logic";
import { newContact, Vehicle } from "../src/engine/vehicle/Vehicle";
import { forGame, handlingOf as tableOf, HANDLING, TYPICAL_HANDLING } from "../tools/model-cars/handling.mjs";
import { readCatalog } from "../tools/model-cars/catalog.mjs";
import { cruise, HOLD, plain, roadTest, run, STEP, yawOf, type RoadTest } from "./helpers/roadtest";
import { rollOf } from "./helpers/handling";

/**
 * Each car drives like itself (docs/car-physics.md): on the test track its times, its grip, its brakes
 * and its turning circle are the real one's as published, left and right the same, and no two of a
 * kind the same; its tyres roll without slipping until they really let go.
 */

const T = new Map<string, RoadTest>();
beforeAll(async () => { for (const id of DRIVEABLE) T.set(id, await roadTest(id)); }, 240_000);

/** each car's own entry in the tools' table: its character, and the real one's road test */
const REAL = new Map(readCatalog("src/world/traffic/catalog.json").models.map(m => [m.id as string, HANDLING[m.model as string]!]));

/** within `share` of a published figure (or `least` of it, for small ones) */
const near = (got: number, real: number, share: number, what: string) => {
  expect(got, `${what}: ${got.toFixed(2)} against ${real}`).toBeGreaterThan(real * (1 - share));
  expect(got, `${what}: ${got.toFixed(2)} against ${real}`).toBeLessThan(real * (1 + share));
};

describe("each car's road test, against the real one's", () => {
  for (const id of DRIVEABLE) {
    it(id, () => {
      const t = T.get(id)!, h = REAL.get(id)!, r = h.real!;
      expect(h.says, "its character, in a line").toBeTruthy();
      near(t.to60, r.to60, 0.1, "0–60 mph, s");
      near(t.quarter, r.quarter[0]!, 0.07, "quarter mile, s");
      near(t.trap, r.quarter[1]!, 0.07, "quarter mile, km/h");
      near(t.top, r.top, 0.05, "top speed, km/h");
      near(t.brake, h.stop, 0.05, "100–0 km/h, m");
      near((t.padL + t.padR) / 2, h.pad, 0.07, "skidpad, g");
      near(t.circle, h.circle, 0.04, "turning circle, m");
      near(t.understeer, h.under, 0.25, "understeer, deg/g");
      // the same round to the left and to the right
      expect(Math.abs(t.padL - t.padR)).toBeLessThan(0.012);
      // it leans as its springs were set to (a solid front axle's a little more)
      near(t.roll, driveSpec(id).suspension.gradient, 0.2, "roll, deg/g");
      // over a kerb: a knock, not a crash; and it gets away in sand, however slowly
      expect(t.kerbG).toBeLessThan(4);
      expect(t.sandTop).toBeGreaterThan(40);
    });
  }
});

describe("no two alike", () => {
  /** what's told apart, and by how much of itself */
  const FIGURES: [keyof RoadTest, number][] = [["to60", 0.05], ["quarter", 0.03], ["top", 0.04], ["brake", 0.03], ["padL", 0.025], ["understeer", 0.08], ["circle", 0.025], ["roll", 0.06], ["dive", 0.1], ["squat", 0.12], ["kerbTravel", 0.07], ["sandTop", 0.06], ["powerOut", 0.2]];
  it("every pair in a class differs in at least five of thirteen figures", () => {
    const kinds = new Map<string, string[]>();
    for (const m of MODELS) (kinds.get(m.category) ?? kinds.set(m.category, []).get(m.category)!).push(m.id);
    // (the two SUV classes side by side too: they're the ones easiest to blur)
    kinds.set("suv", [...(kinds.get("suv") ?? []), ...(kinds.get("luxury_suv") ?? [])]);
    // (and what's shaped differently but driven for the same thing: the fast ones, two doors or four)
    kinds.set("coupe", [...(kinds.get("coupe") ?? []), ...(kinds.get("sedan") ?? []).filter(id => catalogModel(id)!.specs.springs === "sports")]);
    let least = 99;
    for (const ids of kinds.values()) for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
      const A = T.get(ids[a]!), B = T.get(ids[b]!);
      if (!A || !B) continue;
      const by = FIGURES.filter(([k, d]) => { const x = A[k] as number, y = B[k] as number; return Math.abs(x - y) > d * Math.max(Math.abs(x), Math.abs(y)); });
      least = Math.min(least, by.length);
      expect(by.length, `${ids[a]} and ${ids[b]}: only ${by.map(q => q[0]).join(", ")}`).toBeGreaterThanOrEqual(5);
    }
    expect(least).toBeLessThan(13);
  });

  it("their characters show: the muscle saloon's tail, the limousine's calm, the desert trucks' legs, the crossover's nose", () => {
    const t = (id: string) => T.get(id)!, all = [...T.values()];
    // the Hellcat: spins its back tyres off the line, and steps its tail out on the throttle, further than any
    // (and grips harder than every car whose real one grips less)
    expect(t("charger-hellcat").spinFor).toBeGreaterThan(1);
    expect(t("charger-hellcat").powerOut).toBeGreaterThan(18);
    for (const o of all) if (o.id !== "charger-hellcat") { expect(o.powerOut, o.id).toBeLessThan(t("charger-hellcat").powerOut * 0.6); if (REAL.get(o.id)!.pad < REAL.get("charger-hellcat")!.pad) expect(o.padL, o.id).toBeLessThan(t("charger-hellcat").padL); }
    // the van and the old pickup lean and take their time; the Cybertruck stays flat
    expect(t("express-van").to60).toBeGreaterThan(8);
    expect(t("cybertruck").dive).toBeLessThan(t("express-van").dive);
    for (const o of all) if (catalogModel(o.id)!.category !== "sedan") expect(o.dive, o.id).toBeGreaterThanOrEqual(t("cybertruck").dive);
    // the long-travel trucks use half of what they have over a kerb, and the others most of it
    for (const id of ["raptor", "raptor-r", "ram-trx"]) expect(t(id).kerbTravel, id).toBeLessThan(0.65);
    // all-terrain tyres off the road: faster through sand than any road-tyred one of the same weight and power
    for (const id of ["raptor-r", "ram-trx", "raptor", "silverado"]) for (const o of ["lc300", "g63", "escalade", "qx80"]) expect(t(id).sand50!, `${id} against ${o}`).toBeLessThan(t(o).sand50!);
    // rear drive on road tyres struggles there
    for (const id of ["charger-hellcat", "f150", "express-van"]) expect(t(id).sandTop, id).toBeLessThan(75);
    // the crossover runs out of front grip first: it only ever pushes wide
    expect(t("rav4").attitude).toBeLessThan(t("express-van").attitude);
  });
});

describe("how it's put together", () => {
  it("wheels in one order, whichever the model's file has; the front axle driven by the front pair", () => {
    for (const id of DRIVEABLE) {
      const w = driveSpec(id).wheels;
      expect(w.map(x => `${x.front ? "F" : "R"}${x.x > 0 ? "L" : "R"}`), id).toEqual(["FL", "FR", "RL", "RR"]);
    }
  });

  it("the catalog has each one's own numbers from the table (written by the tool), and not its words", () => {
    for (const [id, h] of REAL) {
      expect(h, id).toBeTruthy();
      expect(catalogModel(id)!.specs.handling, `${id}: run node tools/build-model-cars.mjs specs`).toEqual(forGame(h));
    }
    // (no two of them from the same row)
    expect(new Set(REAL.values()).size).toBe(REAL.size);
  });

  it("the weight where the real one carries it, more on the front of all but a few", () => {
    for (const id of DRIVEABLE) {
      const s = driveSpec(id), h = catalogModel(id)!.specs.handling!, zf = (s.wheels[0]!.z + s.wheels[1]!.z) / 2, zb = (s.wheels[2]!.z + s.wheels[3]!.z) / 2;
      expect((s.massZ - zb) / (zf - zb), id).toBeCloseTo(h.front, 3);
      expect(s.massY, id).toBe(h.cg);
      expect(s.suspension.front.share, id).toBeCloseTo(h.front, 2);
    }
  });

  it("the driven wheels: one side of the car never drives alone", async () => {
    const w = await plain(), pose = { steer: 0, angle: 0, spin: 0, y: 0 };
    for (const id of ["f150", "rav4", "charger-hellcat", "lc250"]) {
      const s = driveSpec(id), car = new Vehicle(w, s, { x: 0, y: 0.05, z: 0 }, 0), most = [0, 0, 0, 0];
      // (on ice, near enough: the wheels the engine turns spin up)
      car.ground = () => "sand";
      run(w, car, 1, () => HOLD);
      const V = { x: 0, y: 0, z: 0 };
      run(w, car, 2, () => ({ throttle: 1, brake: 0, steer: 0, handbrake: false }), () => { car.velocity(V); for (let i = 0; i < 4; i++) { car.wheel(i, pose); most[i] = Math.max(most[i]!, pose.spin * s.wheels[i]!.radius - car.forwardSpeed); } });
      if (s.split === 0) { expect(most[0], `${id} FL`).toBeLessThan(0.3); expect(most[1], `${id} FR`).toBeLessThan(0.3); expect(most[2]! + most[3]!, id).toBeGreaterThan(0.5); }
      // straight on, both sides alike
      const P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0, w: 1 };
      car.read(P, Q);
      expect(Math.abs(yawOf(Q)), `${id} pulls`).toBeLessThan(0.02);
      car.dispose();
    }
    w.dispose();
  }, 60_000);

  it("a car the table hasn't got is driven on its kind's typical handling, and an entry with none on a plain one", () => {
    for (const cat of ["suv", "luxury_suv", "pickup", "sedan", "hatchback", "coupe", "van", "taxi"]) expect(TYPICAL_HANDLING[cat], cat).toBeTruthy();
    expect(tableOf("Raptor nobody has heard of", "pickup", "rwd")!.split).toBe(0);
    expect(tableOf(null, "sedan", "fwd")!.split).toBe(1);
    expect(tableOf("G 63", "luxury_suv", "4wd")).toBe(HANDLING["G 63"]);
    const base = catalogModel("lc250")!, bare: CatalogModel = { ...base, id: "made-up", specs: { ...base.specs, handling: undefined } };
    const h = handlingOf(bare);
    expect(h.front).toBeGreaterThan(0.45);
    expect(h.pad).toBeGreaterThan(0.6);
    expect(h.springs.front).toHaveLength(4);
  });

  it("the steering: a real turning circle, slower hands in a truck, and at speed no more than its tyres can use", () => {
    // (kerb to kerb 11 m on a 2.7 m wheelbase: about 35° of mean lock; a back axle that steers too needs less)
    expect((lockFor(11, 2.69, 1.6, 0.24) * 180) / Math.PI).toBeGreaterThan(32);
    expect(lockFor(12.4, 3.38, 1.64, 0.28, 0.08)).toBeLessThan(lockFor(12.4, 3.38, 1.64, 0.28));
    const van = driveSpec("express-van"), cyber = driveSpec("cybertruck");
    const turnIn = (s: typeof van) => { let r = 0; for (let i = 0; i < 12; i++) r = driverInput({ throttle: 0, brake: 0, steer: 1, handbrake: false }, 2, r, STEP, 50, s).right; return r; };
    expect(turnIn(cyber)).toBeGreaterThan(turnIn(van) * 1.8);
    for (const id of DRIVEABLE) {
      const s = driveSpec(id);
      expect(steerLimit(2, s), id).toBe(1);
      expect(steerLimit(33, s), id).toBeLessThan(0.33);
      expect(steerLimit(33, s), id).toBeGreaterThan(0.08);
    }
  });
});

describe("tyres roll; they don't skate", () => {
  it("cornering at normal speeds, every wheel turns with the road and none slides", async () => {
    const w = await plain(), pose = { steer: 0, angle: 0, spin: 0, y: 0 }, c = newContact(), P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0, w: 1 }, V = { x: 0, y: 0, z: 0 };
    for (const id of DRIVEABLE) {
      const s = driveSpec(id), car = new Vehicle(w, s, { x: 0, y: 0.05, z: 0 }, 0), spin = { x: 0, y: 0, z: 0 };
      run(w, car, 1, () => HOLD);
      // 40 km/h, then a bend taken at about 0.3 g
      const v = 11.1, L = s.wheels[0]!.z - s.wheels[2]!.z, steer = Math.atan((L * 0.3 * 9.81) / (v * v)) / s.steer;
      run(w, car, 14, () => cruise(car, v), t => {
        if (t < 10) return;
        car.read(P, Q); car.velocity(V); w.spin(car.body, spin);
        const yaw = yawOf(Q), sn = Math.sin(yaw), cs = Math.cos(yaw);
        for (let i = 0; i < 4; i++) {
          car.contact(i, c); car.wheel(i, pose);
          expect(c.slide, `${id} wheel ${i} slides`).toBe(0);
          // the way the ground passes under this wheel, in the car's frame: its own plane within a few degrees of it
          const x = s.wheels[i]!.x, z = s.wheels[i]!.z - s.massZ, vx = V.x * cs - V.z * sn + spin.y * z, vz = V.x * sn + V.z * cs - spin.y * x;
          const slip = Math.abs(Math.atan2(vx, vz) - pose.steer);
          expect((slip * 180) / Math.PI, `${id} wheel ${i}: tyre against road`).toBeLessThan(4);
          // and turning as fast as the road goes by, along its own plane
          const along = vx * Math.sin(pose.steer) + vz * Math.cos(pose.steer);
          expect((pose.spin * s.wheels[i]!.radius) / along, `${id} wheel ${i} spin`).toBeGreaterThan(0.97);
          expect((pose.spin * s.wheels[i]!.radius) / along, `${id} wheel ${i} spin`).toBeLessThan(1.03);
        }
      }, t => (t < 6 ? 0 : -steer));
      car.dispose();
    }
    w.dispose();
  }, 120_000);

  it("braking hard, the wheels turn on to the end (ABS), none locked and none sliding", async () => {
    const w = await plain(), pose = { steer: 0, angle: 0, spin: 0, y: 0 }, c = newContact();
    for (const id of ["lc300", "raptor", "maybach", "express-van"]) {
      const s = driveSpec(id), car = new Vehicle(w, s, { x: 0, y: 0.05, z: 0 }, 0);
      run(w, car, 1, () => HOLD);
      run(w, car, 30, () => cruise(car, 25), () => car.forwardSpeed > 24.5);
      run(w, car, 8, () => ({ throttle: 0, brake: 1, steer: 0, handbrake: false }), t => {
        const v = car.forwardSpeed;
        if (v < 1.5) return true;
        if (t < 0.1) return;
        for (let i = 0; i < 4; i++) { car.wheel(i, pose); car.contact(i, c); expect((pose.spin * s.wheels[i]!.radius) / v, `${id} at ${v.toFixed(1)} m/s, wheel ${i}`).toBeGreaterThan(0.8); expect(c.slide, `${id} wheel ${i}`).toBe(0); }
      });
      car.dispose();
    }
    w.dispose();
  }, 60_000);

  it("parked across a slope, it stays where it is, wheels still", async () => {
    const w = await plain(), a = 0.2;
    w.addBox({ x: 60, y: 1, z: 60 }, { x: 500, y: 0, z: 0 }, { friction: 0.8, rotation: { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) } });
    const top = 0.5 / Math.cos(a), P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0, w: 1 }, pose = { steer: 0, angle: 0, spin: 0, y: 0 };
    for (const [k, id] of ["g63", "charger-hellcat", "raptor-r"].entries()) {
      const car = new Vehicle(w, driveSpec(id), { x: 500, y: top + 0.1, z: -20 + k * 20 }, 0);
      run(w, car, 3, () => HOLD);
      car.read(P, Q);
      const x = P.x, z = P.z, yaw = yawOf(Q);
      expect(Math.abs(rollOf(Q)), id).toBeGreaterThan(0.12);
      run(w, car, 10, () => HOLD);
      car.read(P, Q);
      expect(Math.hypot(P.x - x, P.z - z), `${id} creeps`).toBeLessThan(0.02);
      expect(Math.abs(yawOf(Q) - yaw), id).toBeLessThan(0.01);
      for (let i = 0; i < 4; i++) { car.wheel(i, pose); expect(Math.abs(pose.spin), id).toBeLessThan(0.05); }
      car.dispose();
    }
    w.dispose();
  }, 60_000);

  it("the tail steps out and comes back: full throttle out of a bend, held, then let off, never leaves the Hellcat facing back", async () => {
    const w = await plain(), s = driveSpec("charger-hellcat"), car = new Vehicle(w, s, { x: 0, y: 0.05, z: 0 }, 0), P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0, w: 1 }, V = { x: 0, y: 0, z: 0 };
    run(w, car, 1, () => HOLD);
    run(w, car, 10, () => cruise(car, 13), () => car.forwardSpeed > 12.8);
    let most = 0, end = 0;
    const drift = () => { car.read(P, Q); car.velocity(V); const d = yawOf(Q) - Math.atan2(V.x, V.z); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
    // (with the game's own steering held over, as on a keyboard)
    run(w, car, 3, () => ({ throttle: 1, brake: 0, steer: 1, handbrake: false }), () => { if (Math.hypot(V.x, V.z) > 3 || most === 0) most = Math.max(most, drift()); });
    // (hands off it, the wheel finds its own way into the slide, as in the game)
    const h: Hands = { at: 0, rate: 0 };
    run(w, car, 2, () => ({ throttle: 0.2, brake: 0, steer: 0, handbrake: false }), () => { end = drift(); }, () => steerSmooth(h, 0, car.forwardSpeed, STEP, s, car.slide));
    expect((most * 180) / Math.PI).toBeGreaterThan(12);
    expect((most * 180) / Math.PI).toBeLessThan(75);
    expect((end * 180) / Math.PI).toBeLessThan(8);
    car.dispose(); w.dispose();
  }, 60_000);
});
