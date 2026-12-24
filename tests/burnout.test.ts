import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { burnout, driverInput, type Burn, type DriverWish } from "../src/engine/vehicle/logic";
import { driveSpec } from "../src/engine/vehicle/specs";
import { newContact, Vehicle } from "../src/engine/vehicle/Vehicle";
import { TyreFx } from "../src/playground/drive/TyreFx";
import { useModelCars } from "./helpers/modelCars";
import { plain, STEP, yawOf } from "./helpers/roadtest";

/** A burnout: the accelerator and the brake both held, standing still. */

beforeAll(async () => { await useModelCars(); });

const wish = (throttle: number, brake: number, steer = 0): DriverWish => ({ throttle, brake, steer, handbrake: false });

describe("the pedals", () => {
  const ask = (w: DriverWish, v: number, b: Burn) => burnout(driverInput(w, v, 0, STEP), w, v, b);
  it("both down at a standstill spin it; at speed the brake's the brake", () => {
    const b: Burn = { on: false, after: false };
    expect(ask(wish(1, 1), 0, b)).toMatchObject({ forward: 1, brake: 1, burn: true });
    expect(ask(wish(1, 1), 20, { on: false, after: false }).burn).toBeUndefined();
    // (it may slide about a little while it's at it)
    expect(ask(wish(1, 1), 3, b).burn).toBe(true);
    expect(ask(wish(0.6, 0.9), 0, b).forward).toBeCloseTo(0.6);
  });
  it("the accelerator let go first, it stands: not reverse till the brake's been up", () => {
    const b: Burn = { on: false, after: false };
    ask(wish(1, 1), 0, b);
    expect(ask(wish(0, 1), 0, b)).toMatchObject({ forward: 0, brake: 1 });
    expect(ask(wish(0, 0), 0, b).forward).toBe(0);
    expect(ask(wish(0, 1), 0, b).forward).toBe(-1);
  });
  it("the brake let go first, it's off", () => {
    const b: Burn = { on: false, after: false };
    ask(wish(1, 1), 0, b);
    expect(ask(wish(1, 0), 0, b)).toMatchObject({ forward: 1, brake: 0 });
  });
});

describe("the car", () => {
  async function burn(id: string, each?: (car: Vehicle, fx: TyreFx) => void) {
    const w = await plain(), car = new Vehicle(w, driveSpec(id), { x: 0, y: 0.05, z: 0 }, 0), fx = new TyreFx(new THREE.Scene(), false), b: Burn = { on: false, after: false };
    let steer = 0;
    const go = (secs: number, a: DriverWish) => { for (let t = 0; t < secs; t += STEP) {
      const d = burnout(driverInput(a, car.forwardSpeed, steer, STEP, car.spec.top_speed, car.spec), a, car.forwardSpeed, b);
      steer = d.right; car.input(d); w.step(STEP); fx.begin(STEP); fx.car(car, STEP, true); fx.end(); each?.(car, fx);
    } };
    const p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 1 };
    go(1, wish(0, 0));
    return { car, fx, go, at: () => { car.read(p, q); return { x: p.x, z: p.z, yaw: yawOf(q) }; }, slides: () => [0, 1, 2, 3].map(i => car.contact(i, newContact()).slide), end: () => { car.dispose(); w.dispose(); } };
  }

  it("rear-, front- and four-wheel drive: the driven tyres spin steadily, the others hold it where it is; the brake let go, it leaves", async () => {
    for (const [id, spun] of [["m4", 2], ["mustang-96", 2], ["camry", 0], ["polo", 0], ["lc300", 2], ["silverado", 2], ["hummer-ev", 2]] as const) {
      const r = await burn(id);
      r.go(1.5, wish(1, 1));
      for (let k = 0; k < 6; k++) {
        r.go(0.3, wish(1, 1));
        const s = r.slides();
        expect(Math.min(s[spun]!, s[spun + 1]!), id).toBeGreaterThan(8);
        expect(Math.max(s[2 - spun]!, s[3 - spun]!), id).toBeLessThan(1);
      }
      expect(Math.hypot(r.at().x, r.at().z), id).toBeLessThan(0.6);
      expect(r.fx.smoke.thrown, id).toBeGreaterThan(100);
      // (its engine heard to be doing it; an electric one's a long way from its most)
      expect(r.car.engine.rpm / r.car.spec.rpm, id).toBeGreaterThan(id === "hummer-ev" ? 0.25 : 0.45);
      r.go(2, wish(1, 0));
      expect(r.car.forwardSpeed, id).toBeGreaterThan(5);
      r.end();
    }
  }, 90_000);

  it("steered, the tail comes round, the way it's steered", async () => {
    const r = await burn("m4");
    r.go(1.5, wish(1, 1));
    r.go(2.5, wish(1, 1, 1));
    // (right: its nose to the right, − about up)
    expect(r.at().yaw).toBeLessThan(-0.6);
    expect(Math.hypot(r.at().x, r.at().z)).toBeLessThan(4);
    expect(r.fx.marks.laid).toBeGreaterThan(15);
    r.end();
  }, 30_000);

  it("its smoke starts outside the body: in the arches past the wings, or low under the car", async () => {
    const r = await burn("m4"), s = r.car.spec, seen: number[][] = [], puff = r.fx.smoke.puff.bind(r.fx.smoke);
    r.fx.smoke.puff = (...a) => { seen.push([a[0], a[1], a[2]]); puff(...a); };
    r.go(3, wish(1, 1));
    const { x, z } = r.at();
    expect(seen.length).toBeGreaterThan(100);
    let arch = 0;
    for (const [px, py, pz] of seen as [number, number, number][]) {
      const out = Math.abs(px - x) > s.width / 2 - 0.08;
      if (out) arch++; else expect(py).toBeLessThan(s.bottom + 0.1);
      // (at the wheels that spin)
      expect(Math.abs(pz - z - s.wheels[2]!.z)).toBeLessThan(0.6);
    }
    expect(arch / seen.length).toBeGreaterThan(0.4);
    r.end();
  }, 30_000);
});
