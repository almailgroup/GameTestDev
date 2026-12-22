import { PhysicsWorld } from "../../src/engine/physics/PhysicsWorld";
import { driverInput, type DriverWish } from "../../src/engine/vehicle/logic";
import { driveSpec, type DriveSpec } from "../../src/engine/vehicle/specs";
import { Vehicle, type SuspensionState } from "../../src/engine/vehicle/Vehicle";
import { pitchOf, rollOf } from "./handling";

/**
 * A magazine's road test of one car, on a flat plain and with no screen: what is measured of the real
 * one (0–60 mph, 0–100 km/h, the quarter mile, top speed, 100–0 km/h, the 300 ft skidpad both ways
 * round, the understeer gradient, the turning circle) and what is felt in it (roll, dive and squat,
 * a kerb, sand). docs/car-physics.md has the table; tests/carphysics.test.ts holds each to its real
 * figures.
 */

export const STEP = 1 / 60;
const P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0, w: 1 }, V = { x: 0, y: 0, z: 0 };
const deg = (r: number) => (r * 180) / Math.PI;

export interface RoadTest {
  id: string;
  /** s; s; s and km/h at the line; km/h */
  to60: number; to100: number; quarter: number; trap: number; top: number;
  /** 100 to 0 km/h, m */
  brake: number;
  /** the most g held on a 300 ft (91.4 m) circle, to the left and to the right */
  padL: number; padR: number;
  /** how much more the front wheels are turned per g on that circle, deg/g (+ understeer) */
  understeer: number;
  /** what ran out first at the limit: how far the car's nose points into the turn against where it's going there, deg (+ nose in: the tail's out) */
  attitude: number;
  /** kerb to kerb, m (by the outside front tyre) */
  circle: number;
  /** body roll per g; nose down at 0.8 g of braking; nose up at full throttle from 20 km/h, deg (the most) */
  roll: number; dive: number; squat: number;
  /** a 15 cm kerb at 30 km/h: the body's hardest knock upward, g; the bump travel used, share */
  kerbG: number; kerbTravel: number;
  /** full throttle from rest: the driven wheels' most slip (tread over ground, m/s) and how long they spun (s) */
  wheelspin: number; spinFor: number;
  /** full throttle out of a second-gear bend: how far the tail steps out, deg */
  powerOut: number;
  /** soft sand: 0–50 km/h, s (null: never), and the most it reaches, km/h */
  sand50: number | null; sandTop: number;
}

export function yawOf(q: { x: number; y: number; z: number; w: number }): number {
  return Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export async function plain(friction = 0.8): Promise<PhysicsWorld> {
  const w = await PhysicsWorld.create();
  w.addBox({ x: 12000, y: 2, z: 12000 }, { x: 0, y: -1, z: 0 }, { friction });
  return w;
}

type Wish = (t: number) => DriverWish;
export const HOLD: DriverWish = { throttle: 0, brake: 0, steer: 0, handbrake: true };
const go = (throttle: number, brake = 0, steer = 0): DriverWish => ({ throttle, brake, steer, handbrake: false });

/** drive with the game's own pedals; `raw`: the steering as a share of lock instead (+ right) */
export function run(w: PhysicsWorld, car: Vehicle, seconds: number, wish: Wish, each?: (t: number) => boolean | void, raw?: (t: number) => number): void {
  let steer = 0;
  for (let t = 0; t < seconds; t += STEP) {
    const d = driverInput(wish(t), car.forwardSpeed, steer, STEP, car.spec.top_speed, car.spec);
    steer = d.right;
    if (raw) d.right = raw(t);
    car.input(d);
    w.step(STEP);
    if (each?.(t)) return;
  }
}

/** hold a speed (m/s) */
export function cruise(car: Vehicle, v: number, steer = 0): DriverWish {
  const e = v - car.forwardSpeed;
  return go(e > 0 ? Math.min(1, e * 0.5 + 0.08) : 0, e < -1.5 ? Math.min(1, -e * 0.15) : 0, steer);
}

const start = (w: PhysicsWorld, spec: DriveSpec, x: number, z: number, yaw = 0): Vehicle => {
  const c = new Vehicle(w, spec, { x, y: 0.05, z }, yaw);
  run(w, c, 1.5, () => HOLD);
  return c;
};

/** full throttle: 0–60 mph and 0–100 km/h, the quarter mile, the top speed, wheelspin */
/** the rollout, m */
const FOOT = 0.3048;

export function launch(w: PhysicsWorld, spec: DriveSpec): Pick<RoadTest, "to60" | "to100" | "quarter" | "trap" | "top" | "wheelspin" | "spinFor" | "squat"> {
  const car = start(w, spec, -5500, -5500, Math.PI / 4), pose = { steer: 0, angle: 0, spin: 0, y: 0 };
  car.read(P, Q);
  const x0 = P.x, z0 = P.z, p0 = pitchOf(Q);
  let clock = 0, to60 = NaN, to100 = NaN, quarter = NaN, trap = NaN, top = 0, best = 0, bestAt = 0, wheelspin = 0, spinFor = 0, squat = 0, tPrev = 0, vPrev = 0;
  run(w, car, 90, () => go(1), t => {
    const v = car.forwardSpeed;
    car.read(P, Q);
    // (the magazines' clock starts a foot down the strip)
    if (Math.hypot(P.x - x0, P.z - z0) < FOOT) clock = t + STEP;
    // (the time a speed was reached, between steps)
    const cross = (u: number) => tPrev + (STEP * (u - vPrev)) / Math.max(1e-6, v - vPrev) + STEP - clock;
    if (Number.isNaN(to60) && v >= 26.822) to60 = cross(26.822);
    if (Number.isNaN(to100) && v >= 27.778) to100 = cross(27.778);
    if (Number.isNaN(quarter) && Math.hypot(P.x - x0, P.z - z0) >= 402.3 + FOOT) { quarter = t + STEP - clock; trap = v * 3.6; }
    if (t < 6) {
      squat = Math.max(squat, deg(pitchOf(Q) - p0));
      let slip = 0;
      for (let i = 0; i < spec.wheels.length; i++) { car.wheel(i, pose); slip = Math.max(slip, pose.spin * spec.wheels[i]!.radius - v); }
      wheelspin = Math.max(wheelspin, slip);
      if (slip > 1) spinFor += STEP;
    }
    top = Math.max(top, v * 3.6);
    if (v > best + 0.05) { best = v; bestAt = t; }
    tPrev = t; vPrev = v;
    return t - bestAt > 5 && !Number.isNaN(quarter);
  });
  car.dispose();
  return { to60, to100, quarter, trap, top, wheelspin, spinFor, squat };
}

/** 100 to 0 km/h, m; and how far its nose goes down */
export function stop(w: PhysicsWorld, spec: DriveSpec, kmh = 100): { brake: number; dive: number } {
  const car = start(w, spec, 4000, -5500);
  run(w, car, 60, () => go(1), () => car.forwardSpeed * 3.6 >= kmh + 3);
  car.read(P, Q);
  const p0 = 0;
  // (foot off for a moment, then on; measured from exactly 100)
  let z0 = NaN, dive = 0;
  run(w, car, 20, () => go(0, 1), () => {
    const v = car.forwardSpeed * 3.6;
    car.read(P, Q);
    if (Number.isNaN(z0) && v <= kmh) z0 = P.z;
    dive = Math.max(dive, p0 - deg(pitchOf(Q)));
    return v < 0.5;
  });
  car.read(P, Q);
  const brake = P.z - z0;
  car.dispose();
  return { brake, dive };
}

/**
 * Round and round, harder and harder (SAE J266's constant-speed test, at 65 km/h: about what a car
 * does on a magazine's 300 ft skidpad), turning the wheel slowly on until it holds no more: the most
 * g it holds for a second, the understeer gradient on the way (0.15 … 0.45 g: how much more the
 * wheel's turned per g than the bend alone needs), the roll per g, and the car's attitude at its
 * limit (+ nose into the turn: its tail's out). `side`: 1 left, −1 right.
 */
export function skidpad(w: PhysicsWorld, spec: DriveSpec, side: 1 | -1, v = 18): { g: number; understeer: number; roll: number; attitude: number } {
  const car = start(w, spec, side * 1500, 1500), L = spec.wheels[0]!.z - spec.wheels[2]!.z, turn = 0.42 / 34;
  run(w, car, 25, () => cruise(car, v), () => car.forwardSpeed > v - 0.3);
  run(w, car, 2, () => cruise(car, v));
  car.read(P, Q);
  let yaw = yawOf(Q), gS = 0, dS = 0, rS = 0, best = 0, attitude = 0, road = 0;
  const pts: [number, number, number][] = [];
  run(w, car, 36, () => cruise(car, v), t => {
    car.read(P, Q); car.velocity(V);
    const now = yawOf(Q), rate = wrap(now - yaw) / STEP, sp = Math.hypot(V.x, V.z);
    yaw = now;
    const g = (side * rate * sp) / 9.81, k = 0.017;
    gS += (g - gS) * k; dS += (road - dS) * k; rS += (Math.abs(rollOf(Q)) - rS) * k;
    if (t > 2) pts.push([gS, deg(dS) - (deg(1) * L * gS * 9.81) / (sp * sp), deg(rS)]);
    if (gS > best) { best = gS; attitude = side * deg(wrap(now - Math.atan2(V.x, V.z))); }
  }, t => { road = Math.min(spec.steer, t * turn); return (-side * road) / spec.steer; });
  car.dispose();
  const fit = (k: 1 | 2, lo: number, hi: number) => {
    const s = pts.filter(p => p[0] > lo && p[0] < hi), n = s.length;
    if (n < 10) return NaN;
    const mx = s.reduce((a, p) => a + p[0], 0) / n, my = s.reduce((a, p) => a + p[k], 0) / n;
    return s.reduce((a, p) => a + (p[0] - mx) * (p[k] - my), 0) / s.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
  };
  return { g: best, understeer: fit(1, 0.15, 0.45), roll: fit(2, 0.15, 0.5), attitude };
}

/** the turning circle, kerb to kerb: the outside front tyre's path at full lock at a walk, m across */
export function turningCircle(w: PhysicsWorld, spec: DriveSpec): number {
  const car = start(w, spec, -3000, 3000);
  const o = spec.wheels.filter(x => x.front).reduce((a, b) => (b.x > a.x ? b : a));
  let x0 = Infinity, x1 = -Infinity;
  run(w, car, 60, () => cruise(car, 1.8), t => {
    if (t < 8) return;
    car.read(P, Q);
    // (turning right: the outside tyre is the left one)
    const yaw = yawOf(Q), s = Math.sin(yaw), c = Math.cos(yaw), ox = o.x + 0.1, oz = o.z;
    const x = P.x + c * ox + s * oz;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
  }, () => 1);
  car.dispose();
  return x1 - x0;
}

/** a kerb across the way (15 cm high, a pavement 6 m deep), at 30 km/h */
export async function kerb(spec: DriveSpec, kmh = 30, h = 0.15): Promise<{ g: number; travel: number }> {
  const w = await plain();
  w.addBox({ x: 60, y: h, z: 6 }, { x: 0, y: h / 2, z: 3 }, { friction: 0.8 });
  try {
    const car = start(w, spec, 0, -60), st: SuspensionState = { contact: false, travel: 0, used: 0, force: 0, speed: 0, damper: 0, stop: false };
    let vy = 0, g = 0, travel = 0;
    run(w, car, 14, () => cruise(car, kmh / 3.6), () => {
      car.velocity(V); car.read(P, Q);
      if (P.z > -6) {
        g = Math.max(g, (V.y - vy) / STEP / 9.81);
        for (let i = 0; i < spec.wheels.length; i++) travel = Math.max(travel, car.suspension(i, st).used);
      }
      vy = V.y;
      return P.z > 16;
    });
    car.dispose();
    return { g, travel };
  } finally { w.dispose(); }
}

/** full throttle out of a bend: rolling at 25 km/h with about a third of lock on, then the pedal down for 2.5 s: how far the tail steps out, deg */
export function powerOut(w: PhysicsWorld, spec: DriveSpec): number {
  const car = start(w, spec, 3000, 3000);
  run(w, car, 20, () => cruise(car, 9), () => car.forwardSpeed > 8.8);
  let out = 0;
  run(w, car, 3, t => (t < 1 ? cruise(car, 9) : go(1)), () => {
    car.read(P, Q); car.velocity(V);
    const sp = Math.hypot(V.x, V.z);
    if (sp > 3) out = Math.max(out, Math.abs(deg(wrap(yawOf(Q) - Math.atan2(V.x, V.z)))));
  }, () => 0.42);
  car.dispose();
  return out;
}

/** soft sand, full throttle for 25 s: 0–50 km/h and the most it reaches */
export function sand(w: PhysicsWorld, spec: DriveSpec): { to50: number | null; top: number } {
  const car = new Vehicle(w, spec, { x: 0, y: 0.05, z: -5500 }, 0);
  car.ground = () => "sand";
  run(w, car, 1.5, () => HOLD);
  let to50: number | null = null, top = 0;
  run(w, car, 25, () => go(1), t => { const v = car.forwardSpeed * 3.6; if (to50 === null && v >= 50) to50 = t; top = Math.max(top, v); });
  car.dispose();
  return { to50, top };
}

export async function roadTest(id: string, spec: DriveSpec = driveSpec(id)): Promise<RoadTest> {
  const w = await plain();
  try {
    const a = launch(w, spec), b = stop(w, spec), l = skidpad(w, spec, 1), r = skidpad(w, spec, -1);
    const circle = turningCircle(w, spec), out = powerOut(w, spec), k = await kerb(spec), s = sand(w, spec);
    return {
      id, ...a, brake: b.brake, dive: b.dive, padL: l.g, padR: r.g, understeer: (l.understeer + r.understeer) / 2, attitude: (l.attitude + r.attitude) / 2,
      circle, roll: (l.roll + r.roll) / 2, kerbG: k.g, kerbTravel: k.travel, powerOut: out, sand50: s.to50, sandTop: s.top,
    };
  } finally { w.dispose(); }
}

const f = (v: number | null | undefined, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : v.toFixed(d));
export const COLUMNS = ["0–60 mph", "0–100", "¼ mile", "top", "100–0", "pad L/R", "US °/g", "att °", "circle", "roll °/g", "dive", "squat", "kerb g", "travel", "spin", "tail", "sand 0–50/top"];
export function row(t: RoadTest): string {
  return [t.id.padEnd(15), f(t.to60), f(t.to100), `${f(t.quarter)}@${f(t.trap, 0)}`, f(t.top, 0), f(t.brake), `${f(t.padL, 2)}/${f(t.padR, 2)}`, f(t.understeer), f(t.attitude), f(t.circle), f(t.roll), f(t.dive), f(t.squat), f(t.kerbG, 2), f(t.kerbTravel, 2), `${f(t.wheelspin)}m/s ${f(t.spinFor)}s`, f(t.powerOut, 0), `${f(t.sand50)}/${f(t.sandTop, 0)}`].join(" | ");
}
