import { PhysicsWorld } from "../../src/engine/physics/PhysicsWorld";
import { driverInput, type DriverWish } from "../../src/engine/vehicle/logic";
import { driveSpec } from "../../src/engine/vehicle/specs";
import { Vehicle } from "../../src/engine/vehicle/Vehicle";
import { CrashCar, HIT, type CarBody } from "../../src/world/traffic/crash";

/**
 * A crash test on a flat plain: the player's car (a driveable one, Vehicle.ts) driven at `kmh`
 * square into the back of a still road vehicle (a traffic car or a parked one: crash.ts's
 * CrashCar, held where it stands until it's hit, then a wreck). Measures what each was doing just
 * before and a moment after (when the two have parted), and where the struck one ended up.
 */

export const STEP = 1 / 60;

export interface CrashResult {
  /** kg */
  bulletMass: number;
  targetMass: number;
  /** m/s along the line of the crash, just before it */
  before: number;
  /** m/s along the line, 0.25 s after the hit: the bullet's and the target's */
  bulletAfter: number;
  targetAfter: number;
  /** the momentum along the line just before, and 0.25 s after (kg·m/s) */
  p0: number;
  p1: number;
  /** the hit as the target felt it (m/s), and whether it was counted as a crash */
  knock: number;
  crashed: boolean;
  /** how far the target was shoved before it stopped, m, and how long that took, s */
  shoved: number;
  stopT: number;
  /** the most the bullet's speed fell in one step (m/s): a wall stops it at once */
  worstStep: number;
}

async function plain(): Promise<PhysicsWorld> {
  const w = await PhysicsWorld.create();
  w.addBox({ x: 4000, y: 2, z: 4000 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
  return w;
}

/** drive `car` with the game's own pedals; `wish(t)` says what's pressed */
function drive(car: Vehicle, wish: DriverWish, steer: { now: number }): void {
  const d = driverInput(wish, car.forwardSpeed, steer.now, STEP, car.spec.top_speed);
  steer.now = d.right;
  car.input(d);
}

export async function crashInto(target: CarBody, kmh = 50, bullet = "suv"): Promise<CrashResult> {
  const w = await plain();
  try {
    const spec = driveSpec(bullet);
    const car = new Vehicle(w, spec, { x: 0, y: 0.3, z: -200 }, 0);
    const z0 = 0;
    const tPos = { x: 0, y: 0, z: z0 }, tRot = { x: 0, y: 0, z: 0, w: 1 };
    const cc = new CrashCar(w, target, tPos, tRot);
    const steer = { now: 0 };
    const v = { x: 0, y: 0, z: 0 }, p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 1 };
    // up to speed, then coasting the last stretch
    let before = 0, crashed = false, knock = 0, hitAt = -1, t = 0, worstStep = 0, last = 0, prev = 0;
    for (; t < 60; t += STEP) {
      const going = car.forwardSpeed;
      car.read(p, q);
      const gap = z0 - target.length / 2 - (p.z + spec.length / 2 + spec.mid);
      const coast = gap < 25;
      drive(car, coast ? { throttle: 0, brake: 0, steer: 0, handbrake: false } : { throttle: going * 3.6 < kmh + 2 ? 1 : 0, brake: 0, steer: 0, handbrake: false }, steer);
      if (!crashed) cc.follow(tPos, tRot, STEP);
      w.step(STEP);
      car.velocity(v);
      if (!crashed) {
        const k = cc.hit();
        // (its speed the step before it touched)
        before = prev;
        prev = v.z;
        if (k > HIT) { crashed = true; knock = k; hitAt = t; cc.wreck(); cc.brake = 0; }
      } else {
        worstStep = Math.max(worstStep, last - v.z);
        // (the driver's foot on the brake a moment later)
        if (t - hitAt > 0.8) cc.brake = 1;
        if (t - hitAt > 0.25 - 1e-6 && t - hitAt < 0.25 + STEP) break;
      }
      last = v.z;
    }
    const tv = cc.velocity({ x: 0, y: 0, z: 0 });
    const bulletAfter = v.z, targetAfter = tv.z;
    // the target's slide to a stop
    let stopT = 0;
    for (; stopT < 20; stopT += STEP) {
      drive(car, { throttle: 0, brake: 1, steer: 0, handbrake: false }, steer);
      if (stopT > 0.55) cc.brake = 1;
      w.step(STEP);
      if (stopT > 0.5 && cc.still) break;
    }
    cc.read(p, q);
    const shoved = Math.hypot(p.x - tPos.x, p.z - tPos.z);
    const m1 = spec.mass, m2 = cc.plan.mass;
    const result: CrashResult = {
      bulletMass: m1, targetMass: m2, before, bulletAfter, targetAfter, p0: m1 * before, p1: m1 * bulletAfter + m2 * targetAfter,
      knock, crashed, shoved, stopT, worstStep,
    };
    cc.dispose();
    car.dispose();
    return result;
  } finally {
    w.dispose();
  }
}

export function describeCrash(name: string, r: CrashResult): string {
  return `${name.padEnd(8)} ${String(r.targetMass).padStart(6)} kg: hit at ${(r.before * 3.6).toFixed(1)} km/h by ${r.bulletMass} kg → ` +
    `bullet ${(r.bulletAfter * 3.6).toFixed(1)} km/h, target ${(r.targetAfter * 3.6).toFixed(1)} km/h; momentum kept ${(r.p1 / r.p0 * 100).toFixed(0)}%; ` +
    `shoved ${r.shoved.toFixed(1)} m in ${r.stopT.toFixed(1)} s; knock ${r.knock.toFixed(1)} m/s${r.crashed ? "" : " (NO CRASH)"}`;
}

export interface WallResult {
  /** km/h: going in, and 0.5 s after it touched */
  before: number;
  after: number;
  /** km/h along the wall and away from it, 0.5 s on */
  along: number;
  away: number;
  /** the most its speed fell in one step, m/s */
  worstStep: number;
}

/** The player's car driven at `kmh` into a long wall at `angle` degrees to it (90: head on), coasting. */
export async function intoWall(angle: number, kmh = 50, bullet = "suv"): Promise<WallResult> {
  const w = await plain();
  try {
    // the wall: its face on x = 0, along z
    w.addBox({ x: 1, y: 3, z: 400 }, { x: 0.5, y: 1.5, z: 0 }, { friction: 0.8 });
    const spec = driveSpec(bullet), a = (angle * Math.PI) / 180, back = 60;
    const car = new Vehicle(w, spec, { x: -1.2 - Math.sin(a) * back, y: 0.3, z: -Math.cos(a) * back }, a);
    car.setVelocity({ x: (Math.sin(a) * kmh) / 3.6, y: 0, z: (Math.cos(a) * kmh) / 3.6 });
    const steer = { now: 0 }, v = { x: 0, y: 0, z: 0 };
    let prev = kmh / 3.6, before = prev, hit = -1, worstStep = 0;
    for (let t = 0; t < 12; t += STEP) {
      drive(car, { throttle: hit < 0 && car.forwardSpeed * 3.6 < kmh ? 0.6 : 0, brake: 0, steer: 0, handbrake: false }, steer);
      w.step(STEP);
      car.velocity(v);
      const sp = Math.hypot(v.x, v.z);
      if (hit < 0 && prev - sp > 0.6) { hit = t; before = prev; }
      if (hit >= 0) {
        worstStep = Math.max(worstStep, prev - sp);
        if (t - hit > 0.5) break;
      }
      prev = sp;
    }
    car.dispose();
    return { before: before * 3.6, after: Math.hypot(v.x, v.z) * 3.6, along: v.z * 3.6, away: -v.x * 3.6, worstStep };
  } finally {
    w.dispose();
  }
}
