import { PhysicsWorld } from "../../src/engine/physics/PhysicsWorld";
import { driverInput, uprightness, type DriverWish } from "../../src/engine/vehicle/logic";
import { driveSpec, type DriveSpec } from "../../src/engine/vehicle/specs";
import { Vehicle } from "../../src/engine/vehicle/Vehicle";

/**
 * A test track for the driving physics: a big flat plain (friction as the game's ground) and a
 * vehicle driven on it with the game's own pedals and steering (logic.ts) at the game's fixed
 * 60 Hz step. Measures what a road test would: 0–50 and 0–100 km/h, top speed, braking from
 * 100 km/h, grip in a steady turn, and whether a hard turn at 60 km/h rolls it over.
 */

export const STEP = 1 / 60;

export interface Handling {
  name: string;
  /** s, or null if it never got there (in 60 s) */
  to50: number | null;
  to100: number | null;
  /** km/h */
  top: number;
  /** m, and the speed it was braked from, km/h */
  brake: number;
  brakeFrom: number;
  /** the most of g it holds sideways in a steady turn (at whatever speed suits it best) */
  lateral: number;
  /** the least upright it got in a hard turn at 60 km/h (1 upright, 0 on its side), with the game's steering, and with the wheel flung to full lock */
  rollNormal: number;
  rollFull: number;
  /** a hard turn at speed: did it spin (heading more than 90° off where it's going)? */
  spun: boolean;
  /** a handbrake turn from 50 km/h: the most its tail slid out (degrees between heading and travel) */
  slide: number;
}

const Q = { x: 0, y: 0, z: 0, w: 1 }, P = { x: 0, y: 0, z: 0 }, Vv = { x: 0, y: 0, z: 0 };

async function plain(): Promise<PhysicsWorld> {
  const w = await PhysicsWorld.create();
  w.addBox({ x: 8000, y: 2, z: 8000 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
  return w;
}

function yawOf(q: typeof Q): number {
  return Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
}

/** Drive with the game's own input logic; `wish(t)` says what's pressed. `raw` sets the controller's steering directly instead. */
function run(w: PhysicsWorld, car: Vehicle, seconds: number, wish: (t: number) => DriverWish, each?: (t: number) => boolean | void, raw?: (t: number) => number): void {
  let steer = 0;
  for (let t = 0; t < seconds; t += STEP) {
    const d = driverInput(wish(t), car.forwardSpeed, steer, STEP, car.spec.top_speed);
    steer = d.right;
    if (raw) d.right = raw(t);
    car.input(d);
    w.step(STEP);
    if (each?.(t)) return;
  }
}

/** Hold about `kmh` (throttle and brake on how far off it is). */
function cruise(car: Vehicle, kmh: number, steer: number): DriverWish {
  const e = kmh / 3.6 - car.forwardSpeed;
  return { throttle: e > 0 ? Math.min(1, e * 0.6) : 0, brake: e < -1.5 ? Math.min(1, -e * 0.2) : 0, steer, handbrake: false };
}

export async function measure(name: string, variant = 0): Promise<Handling> {
  const spec: DriveSpec = driveSpec(name, variant);
  const w = await plain();
  const at = (x: number, z: number) => ({ x, y: 0.3, z });
  try {
    // ---- 0–50, 0–100, top speed (straight down the plain)
    let car = new Vehicle(w, spec, at(-3500, -3500), Math.PI / 4);
    run(w, car, 1.5, () => ({ throttle: 0, brake: 0, steer: 0, handbrake: true }));
    let to50: number | null = null, to100: number | null = null, top = 0, best = 0, bestAt = 0;
    run(w, car, 70, () => ({ throttle: 1, brake: 0, steer: 0, handbrake: false }), t => {
      const v = car.forwardSpeed * 3.6;
      if (to50 === null && v >= 50) to50 = t;
      if (to100 === null && v >= 100) to100 = t;
      top = Math.max(top, v);
      if (v > best + 0.3) { best = v; bestAt = t; }
      return t - bestAt > 4;
    });
    car.dispose();

    // ---- braking from 100 (or from as fast as it goes, if that's less)
    const from = Math.min(100, Math.floor(top * 0.95));
    car = new Vehicle(w, spec, at(3000, -3500), 0);
    run(w, car, 1.5, () => ({ throttle: 0, brake: 0, steer: 0, handbrake: true }));
    run(w, car, 60, () => ({ throttle: 1, brake: 0, steer: 0, handbrake: false }), () => car.forwardSpeed * 3.6 >= from);
    car.read(P, Q);
    const z0 = P.z, x0 = P.x, v0 = car.forwardSpeed * 3.6;
    run(w, car, 20, () => ({ throttle: 0, brake: 1, steer: 0, handbrake: false }), () => car.forwardSpeed < 0.3);
    car.read(P, Q);
    const brake = Math.hypot(P.x - x0, P.z - z0) * (from / v0) ** 2;
    car.dispose();

    // ---- steady turns: the most lateral grip, over a few speeds
    let lateral = 0;
    for (const kmh of [35, 50, 70]) {
      if (kmh > top * 0.9) continue;
      car = new Vehicle(w, spec, at(-2000 + kmh * 20, 0), 0);
      run(w, car, 1, () => ({ throttle: 0, brake: 0, steer: 0, handbrake: true }));
      run(w, car, 40, () => cruise(car, kmh, 0), () => car.forwardSpeed * 3.6 >= kmh - 1);
      let prevYaw = NaN, sum = 0, n = 0;
      run(w, car, 8, () => cruise(car, kmh, 1), t => {
        car.read(P, Q);
        const yaw = yawOf(Q);
        if (t > 5 && !Number.isNaN(prevYaw)) {
          let d = yaw - prevYaw; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
          car.velocity(Vv);
          sum += Math.abs(d / STEP) * Math.hypot(Vv.x, Vv.z) / 9.81; n++;
        }
        prevYaw = yaw;
      });
      if (n) lateral = Math.max(lateral, sum / n);
      car.dispose();
    }

    // ---- a hard turn at 60 km/h: the game's steering, and the wheel flung to full lock
    const hard = (rawLock: boolean): { up: number; spun: boolean } => {
      const kmh = Math.min(60, top * 0.9);
      const c = new Vehicle(w, spec, at(rawLock ? 2500 : 1500, 2500), 0);
      run(w, c, 1, () => ({ throttle: 0, brake: 0, steer: 0, handbrake: true }));
      run(w, c, 40, () => cruise(c, kmh, 0), () => c.forwardSpeed * 3.6 >= kmh - 1);
      let up = 1, spun = false;
      run(w, c, 4, () => ({ throttle: 0.5, brake: 0, steer: 1, handbrake: false }), () => {
        c.read(P, Q);
        up = Math.min(up, uprightness(Q));
        c.velocity(Vv);
        const sp = Math.hypot(Vv.x, Vv.z);
        if (sp > 3) {
          const yaw = yawOf(Q), fx = Math.sin(yaw), fz = Math.cos(yaw);
          if ((Vv.x * fx + Vv.z * fz) / sp < 0) spun = true;
        }
      }, rawLock ? () => 1 : undefined);
      c.dispose();
      return { up, spun };
    };
    const a = hard(false), b = hard(true);
    // ---- a handbrake turn
    let slide = 0;
    {
      const kmh = Math.min(50, top * 0.8);
      const c = new Vehicle(w, spec, at(-2500, 2500), 0);
      run(w, c, 1, () => ({ throttle: 0, brake: 0, steer: 0, handbrake: true }));
      run(w, c, 40, () => cruise(c, kmh, 0), () => c.forwardSpeed * 3.6 >= kmh - 1);
      run(w, c, 2.5, t => ({ throttle: 0, brake: 0, steer: 1, handbrake: t < 1.2 }), () => {
        c.read(P, Q); c.velocity(Vv);
        const sp = Math.hypot(Vv.x, Vv.z);
        if (sp < 2) return;
        const yaw = yawOf(Q), fx = Math.sin(yaw), fz = Math.cos(yaw);
        slide = Math.max(slide, Math.acos(Math.max(-1, Math.min(1, (Vv.x * fx + Vv.z * fz) / sp))) * 180 / Math.PI);
      });
      c.dispose();
    }
    return { slide, name: `${name}${variant ? "/" + variant : ""}`, to50, to100, top, brake, brakeFrom: from, lateral, rollNormal: a.up, rollFull: b.up, spun: a.spun };
  } finally {
    w.dispose();
  }
}

export function describeHandling(h: Handling): string {
  const f = (v: number | null, d = 1) => v === null ? "—" : v.toFixed(d);
  return `${h.name.padEnd(9)} 0-50 ${f(h.to50).padStart(5)} s  0-100 ${f(h.to100).padStart(5)} s  top ${f(h.top, 0).padStart(4)} km/h  ` +
    `brake ${f(h.brake).padStart(5)} m from ${h.brakeFrom}  lat ${f(h.lateral, 2)} g  lean@60 ${f(Math.acos(Math.min(1, h.rollNormal)) * 180 / Math.PI)}° / full lock ${f(Math.acos(Math.min(1, h.rollFull)) * 180 / Math.PI)}°  handbrake slide ${f(h.slide, 0)}°${h.spun ? "  SPUN" : ""}`;
}
