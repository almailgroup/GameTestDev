import { beforeAll, describe, expect, it } from "vitest";
import { driverInput, intoSlide, steerLimit, steerSmooth, type Hands } from "../src/engine/vehicle/logic";
import { driveSpec } from "../src/engine/vehicle/specs";
import { Vehicle } from "../src/engine/vehicle/Vehicle";
import type { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { CamFeel } from "../src/playground/drive/camFeel";
import { EVERY, LASTS, PadFeel, type Felt } from "../src/playground/drive/padFeel";
import { useModelCars } from "./helpers/modelCars";
import { plain, STEP, yawOf } from "./helpers/roadtest";

/** How a car answers its driver: a slide that can be caught, a fast bend taken without weaving, and what of it all is felt. */

let w: PhysicsWorld;
beforeAll(async () => { await useModelCars(); w = await plain(); });

interface Ask { gas?: number; brake?: number; steer?: number; hand?: boolean }
/** a car set off at `v` m/s; `go` drives it, telling each step its slip (rad, + to its right), its yaw rate and its speed */
function drive(id: string, v: number) {
  const spec = driveSpec(id as never), car = new Vehicle(w, spec, { x: 0, y: 0.05, z: 0 }, 0), h: Hands = { at: 0, rate: 0 };
  const p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 1 }, V = { x: 0, y: 0, z: 0 };
  car.setVelocity({ x: 0, y: 0, z: v });
  const slip = () => { car.read(p, q); car.velocity(V); const a = yawOf(q) - Math.atan2(V.x, V.z); return Math.hypot(V.x, V.z) < 2 ? 0 : Math.atan2(Math.sin(a), Math.cos(a)); };
  return { car, slip, go: (secs: number, ask: Ask | (() => Ask), each?: (slip: number, yaw: number, v: number, t: number) => void) => {
    for (let t = 0; t < secs; t += STEP) {
      const a = typeof ask === "function" ? ask() : ask;
      const d = driverInput({ throttle: a.gas ?? 0, brake: a.brake ?? 0, steer: a.steer ?? 0, handbrake: !!a.hand }, car.forwardSpeed, h.at, STEP, spec.top_speed, spec);
      d.right = steerSmooth(h, a.steer ?? 0, car.forwardSpeed, STEP, spec, car.slide);
      car.input(d); w.step(STEP);
      each?.(slip(), car.yawRate, car.forwardSpeed, t);
    }
  } };
}

describe("a slide", () => {
  it("the front wheels turn into it of themselves, more the further it goes, and not in an ordinary bend", () => {
    expect(intoSlide(0, 0.05, 20)).toBe(0);
    expect(intoSlide(0, 0.4, 20)).toBeGreaterThan(0.2);
    expect(intoSlide(0, -0.4, 20)).toBeCloseTo(-intoSlide(0, 0.4, 20), 9);
    // (hands hold it against that, keeping the wheel in the bend; and slow, there's nothing in it)
    expect(intoSlide(-1, 0.4, 20)).toBeCloseTo(0, 9);
    expect(intoSlide(0, 0.4, 2)).toBe(0);
  });

  it.each(["m4", "charger-hellcat", "camry", "lc300", "polo"])("%s: thrown sideways by the handbrake at 60 km/h, it's caught, and runs straight", id => {
    const d = drive(id, 17);
    d.go(0.4, { gas: 0.2 });
    d.go(0.9, { steer: 1, hand: true });
    expect(Math.abs(d.slip())).toBeGreaterThan(0.2);
    let last = 0;
    d.go(3, () => ({ gas: 0.3, steer: Math.max(-1, Math.min(1, d.slip() * 1.9)) }), (s, _, v, t) => { if (Math.abs(s) > 0.09 && v > 3) last = t; });
    d.car.dispose();
    expect(last).toBeLessThan(2.4);
  });
});

describe("a fast bend", () => {
  it.each(["mustang-96", "silverado", "m4", "polo"])("%s at 100: turned in as far as it goes, it settles into the bend, and neither weaves nor spins", id => {
    const d = drive(id, 27.8), g: number[] = [];
    d.go(0.4, { gas: 0.4 });
    d.go(3, { gas: 0.4, steer: 1 }, (s, yaw, v) => { g.push(Math.abs(yaw) * v); expect(Math.abs(s)).toBeLessThan(0.2); });
    d.car.dispose();
    const late = g.slice(Math.round(1.2 / STEP)), end = late.reduce((a, b) => a + b, 0) / late.length;
    expect(end).toBeGreaterThan(5.5);
    expect(Math.min(...late)).toBeGreaterThan(end * 0.75);
    expect(Math.max(...late)).toBeLessThan(end * 1.3);
  });

  it("nothing's asked of the wheel past its lock, however far it slides", () => {
    const h: Hands = { at: 0, rate: 0 }, car = driveSpec("lc300");
    for (let i = 0; i < 200; i++) expect(Math.abs(steerSmooth(h, 1, 25, STEP, car, 1.4))).toBeLessThanOrEqual(1);
    expect(h.at).toBeGreaterThan(steerLimit(25, car));
  });
});

describe("what's felt", () => {
  const still: Felt = { speed: 0, slide: 0, loose: 0, abs: 0, bump: 0, gear: 0, burn: false };
  const felt = (f: Partial<Felt>, secs = 0.5) => { const p = new PadFeel(); let told = 0; for (let t = 0; t < secs; t += 1 / 60) if (p.update(1 / 60, { ...still, ...f })) told++; return { p, told }; };
  it("standing, or pottering along a street, the controller's still", () => {
    expect(felt({}).told).toBe(0);
    expect(felt({ speed: 12 }).told).toBe(0);
  });
  it("sand, a slide, ABS, a kerb and a burnout each come through, never as hard as a crash", () => {
    for (const f of [{ speed: 15, loose: 1 }, { speed: 15, slide: 8 }, { speed: 20, abs: 1 }, { speed: 10, bump: 2 }, { burn: true, slide: 12 }]) {
      const { p, told } = felt(f);
      expect(told, JSON.stringify(f)).toBeGreaterThan(2);
      expect(Math.max(p.strong, p.weak)).toBeGreaterThan(0.08);
      expect(Math.max(p.strong, p.weak)).toBeLessThanOrEqual(0.7);
    }
    expect(LASTS).toBeGreaterThan(EVERY);
  });
  it("a gear going in nods the view the least bit, and it's over in half a second", () => {
    const f = new CamFeel(); let most = 0;
    f.update(1 / 60, 10, 0, 0, 1); f.shift(1);
    const before = f.pitch;
    for (let i = 0; i < 12; i++) { f.update(1 / 60, 10, 0, 0, 1); most = Math.max(most, Math.abs(f.pitch - before)); }
    expect(most).toBeGreaterThan(0.0006); expect(most).toBeLessThan(0.005);
    for (let i = 0; i < 30; i++) f.update(1 / 60, 10, 0, 0, 1);
    expect(Math.abs(f.pitch)).toBeLessThan(0.0002);
  });
  it("braking throws the head forward, a left bend to the right", () => {
    const f = new CamFeel(); let yaw = 0;
    for (let i = 0; i < 60; i++) f.update(1 / 60, 20 - i * 0.13, (yaw += 0.006), 0, 1);
    expect(f.thrown.back).toBeLessThan(-0.4);
    expect(f.thrown.side).toBeGreaterThan(0.2);
  });
});
