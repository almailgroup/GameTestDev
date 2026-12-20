import { PhysicsWorld } from "../../src/engine/physics/PhysicsWorld";
import { driverInput, uprightness, type DriverWish } from "../../src/engine/vehicle/logic";
import { driveSpec, type DriveSpec } from "../../src/engine/vehicle/specs";
import { Vehicle, type SuspensionState } from "../../src/engine/vehicle/Vehicle";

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
function run(w: PhysicsWorld, car: Car, seconds: number, wish: (t: number) => DriverWish, each?: (t: number) => boolean | void, raw?: (t: number) => number): void {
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
function cruise(car: Car, kmh: number, steer: number): DriverWish {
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

// ---- the suspension, measured ------------------------------------------------------------------

/** What the suspension does, measured on the test track (see `measureSuspension`). */
export interface SuspensionTest {
  name: string;
  /** body roll per g of lateral acceleration (a slow ramp of steer at 60 km/h, 0.1–0.6 g), deg/g; and the points it came from (g, deg) */
  rollGradient: number;
  roll: [number, number][];
  /** nose down braking at about 0.8 g, and up accelerating at about 0.3 g, deg (each scaled to exactly that from what it held) */
  pitchBrake: number;
  pitchAccel: number;
  /** the body let go 4 cm above where it stands: its heave natural frequency (Hz), the first overshoot (share of the 4 cm) and the damping ratio that implies */
  frequency: number;
  overshoot: number;
  zeta: number;
  /** heave (m above rest) over time (s) after letting go, for drawing */
  drop: [number, number][];
  /** onto a 5 cm step at 30 km/h: the body's overshoot past the step (share of it) and how long it takes to settle within ±10 % of it, s; and its heave over time */
  stepOvershoot: number;
  stepSettle: number;
  step: [number, number][];
  /** a 10 cm, 1 m long bump at 30 and 60 km/h: the most the body was thrown up (m), its peak vertical acceleration (g), the most of the bump travel used (share), and the time to settle (s) */
  bump30: BumpResult;
  bump60: BumpResult;
  /** dropped on its wheels from 0.5 m (a jump's landing): the most bump travel used (share) and peak vertical acceleration (g) */
  landing: { travel: number; g: number };
  /** at rest: the body's speed after settling (m/s; jitter) and whether it fell asleep */
  restSpeed: number;
  sleeps: boolean;
}

export interface BumpResult { lift: number; g: number; travel: number; settle: number; heave: [number, number][] }

/** roll (+ its left side up) and pitch (+ nose up) of a body turned by q, rad */
export function rollOf(q: typeof Q): number {
  return Math.asin(Math.max(-1, Math.min(1, 2 * (q.x * q.y + q.w * q.z))));
}
export function pitchOf(q: typeof Q): number {
  return Math.asin(Math.max(-1, Math.min(1, 2 * (q.y * q.z - q.w * q.x))));
}

/** How far into its bump travel each wheel is (0 at rest, 1 on its hard stop), from the wheel's pose. */
function travelUse(car: Car, rest: number[]): number {
  let most = 0;
  for (let i = 0; i < car.spec.wheels.length; i++) {
    if (car.suspension) most = Math.max(most, car.suspension(i, SS).used);
    // (one without: from its wheel's pose, over the room to its hard stop)
    else most = Math.max(most, (car.wheel(i, POSE).y - rest[i]!) / car.room!(i));
  }
  return most;
}
const POSE = { steer: 0, angle: 0, spin: 0, y: 0 };

/** what the suspension test drives: the game's Vehicle, or one like it (the old one, for comparing) */
export type Car = Pick<Vehicle, "input" | "read" | "velocity" | "forwardSpeed" | "place" | "wheel" | "asleep" | "dispose" | "spec"> & {
  suspension?: Vehicle["suspension"];
  /** (without `suspension`) how far a wheel can rise from standing to its hard stop, m */
  room?: (i: number) => number;
};
export type MakeCar = (w: PhysicsWorld, spec: DriveSpec, at: { x: number; y: number; z: number }, yaw: number) => Car;
const SS: SuspensionState = { contact: false, travel: 0, used: 0, force: 0, speed: 0, damper: 0, stop: false };

function restPoses(car: Car): number[] {
  const pose = { steer: 0, angle: 0, spin: 0, y: 0 };
  return car.spec.wheels.map((_, i) => car.wheel(i, pose).y);
}

/** a smooth bump across the way at z = `z`: a cylinder's top, `h` high and `len` long */
function bump(w: PhysicsWorld, x: number, z: number, h: number, len: number): void {
  const J = w.J, c = len / 2, r = (c * c + h * h) / (2 * h);
  const shape = new J.CylinderShape(6, r, 0.05);
  shape.AddRef();
  // (its axis turned from up to across: about z by 90°)
  w.addShape(shape, { x, y: h - r, z }, { friction: 0.8, rotation: { x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 } });
  shape.Release();
}

/** how long after `from` the series last left ±`band` of `target` */
function settleTime(series: [number, number][], target: number, band: number, from: number): number {
  let last = from;
  for (const [t, y] of series) if (t >= from && Math.abs(y - target) > band) last = t;
  return last - from;
}

export async function measureSuspension(name: string, variant = 0, make: MakeCar = (w, s, at, yaw) => new Vehicle(w, s, at, yaw), spec: DriveSpec = driveSpec(name, variant)): Promise<SuspensionTest> {
  const w = await plain();
  const at = (x: number, z: number) => ({ x, y: 0.3, z });
  const hold = () => ({ throttle: 0, brake: 0, steer: 0, handbrake: true });
  try {
    // ---- standing: settles, sleeps, no jitter; then the drop test (let go 4 cm up)
    let car = make(w, spec, at(-3000, -3000), 0);
    run(w, car, 3, hold);
    car.velocity(Vv);
    const restSpeed = Math.hypot(Vv.x, Vv.y, Vv.z);
    run(w, car, 3, hold);
    const sleeps = car.asleep;
    car.read(P, Q);
    const y0 = P.y, rest = restPoses(car);
    car.place({ x: P.x, y: y0 + 0.04, z: P.z }, 0);
    const drop: [number, number][] = [];
    run(w, car, 3, hold, t => { car.read(P, Q); drop.push([t, P.y - y0]); });
    // (let go at the top of its swing: the deepest it goes after is half a damped period on, and the overshoot)
    let low = 0, lowAt = NaN;
    for (const [t, y] of drop) { if (y < low) { low = y; lowAt = t; } else if (y > low + 0.004 && !Number.isNaN(lowAt)) break; }
    const overshoot = -low / 0.04;
    const dec = overshoot > 1e-3 ? Math.log(1 / overshoot) : 5;
    const zeta = dec / Math.sqrt(Math.PI * Math.PI + dec * dec);
    const fd = Number.isNaN(lowAt) ? NaN : 1 / (2 * lowAt);
    const frequency = fd / Math.sqrt(1 - zeta * zeta);
    // ---- the landing: dropped from 0.5 m
    run(w, car, 1, hold);
    car.read(P, Q);
    car.place({ x: P.x, y: P.y + 0.5, z: P.z }, 0);
    let landTravel = 0, landG = 0, vyPrev = 0;
    run(w, car, 2.5, hold, t => {
      car.velocity(Vv);
      if (t > 0.05) landG = Math.max(landG, (Vv.y - vyPrev) / STEP / 9.81 + 1);
      vyPrev = Vv.y;
      landTravel = Math.max(landTravel, travelUse(car, rest));
    });
    car.dispose();

    // ---- roll: a slow ramp of steer at a steady 60 km/h (or what it can)
    const kmh = Math.min(60, spec.top_speed * 3.6 * 0.8);
    car = make(w, spec, at(-2000, -3000), 0);
    run(w, car, 1, hold);
    run(w, car, 40, () => cruise(car, kmh, 0), () => car.forwardSpeed * 3.6 >= kmh - 1);
    const roll: [number, number][] = [];
    let prevYaw = NaN, ayS = 0;
    run(w, car, 14, () => cruise(car, kmh, 0), t => {
      car.read(P, Q); car.velocity(Vv);
      const yaw = yawOf(Q);
      if (!Number.isNaN(prevYaw)) {
        let d = yaw - prevYaw; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
        ayS += ((d / STEP) * Math.hypot(Vv.x, Vv.z) / 9.81 - ayS) * 0.1;
        if (t > 1 && Math.round(t / STEP) % 6 === 0) roll.push([Math.abs(ayS), Math.abs(rollOf(Q)) * 180 / Math.PI]);
      }
      prevYaw = yaw;
    }, t => Math.min(1, t / 14) * 0.55);
    const lin = roll.filter(([a]) => a > 0.1 && a < 0.6);
    const rollGradient = lin.reduce((s, [a, r]) => s + a * r, 0) / Math.max(1e-9, lin.reduce((s, [a]) => s + a * a, 0));
    car.dispose();

    // ---- pitch: braking held near 0.8 g from 90 km/h, and accelerating near 0.3 g from 15 km/h
    const pitchHeld = (target: number, from: number, x: number): number => {
      const c = make(w, spec, at(x, -3000), 0);
      run(w, c, 1, hold);
      run(w, c, 40, () => cruise(c, from, 0), () => c.forwardSpeed * 3.6 >= from - 1);
      run(w, c, 1.5, () => cruise(c, from, 0));
      c.read(P, Q);
      const p0 = pitchOf(Q);
      let pedal = target < 0 ? 0.5 : 0.3, vPrev = c.forwardSpeed, a = 0, sum = 0, gSum = 0, n = 0;
      run(w, c, 6, () => target < 0 ? { throttle: 0, brake: pedal, steer: 0, handbrake: false } : { throttle: pedal, brake: 0, steer: 0, handbrake: false }, t => {
        const v = c.forwardSpeed;
        a += ((v - vPrev) / STEP / 9.81 - a) * 0.15;
        vPrev = v;
        pedal = Math.max(0.02, Math.min(1, pedal + (target - a) * Math.sign(target) * 0.04));
        c.read(P, Q);
        if (t > 1 && Math.abs(a - target) < 0.1 && v > 4) { sum += pitchOf(Q) - p0; gSum += a; n++; }
        return v < 4 || v * 3.6 > 150;
      });
      c.dispose();
      // (scaled to just the target: deg at `target` g)
      return n ? (sum / n) * 180 / Math.PI * (target / (gSum / n)) : NaN;
    };
    const pitchBrake = -pitchHeld(-0.8, 90, -1000);
    const pitchAccel = pitchHeld(0.3, 15, -500);

    // ---- a 5 cm step, at 30 km/h
    const kerbZ = -2500 + 60;
    w.addBox({ x: 8, y: 0.05, z: 400 }, { x: 0, y: 0.025, z: kerbZ + 200 }, { friction: 0.8 });
    car = make(w, spec, at(0, -2500), 0);
    run(w, car, 1, hold);
    const step: [number, number][] = [];
    let hit = NaN, tStart = 0;
    run(w, car, 14, () => cruise(car, 30, 0), t => {
      car.read(P, Q);
      if (Number.isNaN(hit) && P.z + spec.wheels[0]!.z + spec.wheels[0]!.radius > kerbZ) { hit = t; tStart = t; }
      if (!Number.isNaN(hit)) step.push([t - tStart, P.y]);
      return !Number.isNaN(hit) && t - hit > 4;
    });
    const stepSeries = step.map(([t, y]) => [t, y - y0] as [number, number]);
    const stepPeak = Math.max(...stepSeries.map(s => s[1]));
    const stepOvershoot = (stepPeak - 0.05) / 0.05;
    // (from the back wheels getting up)
    const back = (spec.wheels[0]!.z - spec.wheels[2]!.z) / (30 / 3.6);
    const stepSettle = settleTime(stepSeries, 0.05, 0.005, back);
    car.dispose();

    // ---- a 10 cm bump, at 30 and at 60 km/h
    const bumpAt = (kmh: number, x: number): BumpResult => {
      const z0 = -2500, zb = z0 + 120;
      bump(w, x, zb, 0.1, 1.0);
      const c = make(w, spec, at(x, z0), 0);
      run(w, c, 1, hold);
      const r0 = restPoses(c);
      let base = 0;
      const heave: [number, number][] = [];
      let hitAt = NaN, lift = 0, g = 0, travel = 0, vy = 0;
      run(w, c, 20, () => cruise(c, kmh, 0), t => {
        c.read(P, Q); c.velocity(Vv);
        // (its height cruising, just before: what it settles back to)
        if (Number.isNaN(hitAt) && P.z + spec.wheels[0]!.z + spec.wheels[0]!.radius + 0.5 > zb) { hitAt = t; base = P.y; }
        if (!Number.isNaN(hitAt)) {
          heave.push([t - hitAt, P.y - base]);
          lift = Math.max(lift, P.y - base);
          g = Math.max(g, Math.abs((Vv.y - vy) / STEP) / 9.81);
          travel = Math.max(travel, travelUse(c, r0));
        }
        vy = Vv.y;
        return !Number.isNaN(hitAt) && t - hitAt > 4;
      });
      c.dispose();
      const pass = (spec.wheels[0]!.z - spec.wheels[2]!.z) / (kmh / 3.6);
      return { lift, g, travel, settle: settleTime(heave, 0, 0.005, pass), heave };
    };
    const bump30 = bumpAt(30, 300), bump60 = bumpAt(60, 600);
    return {
      name: `${name}${variant ? "/" + variant : ""}`, rollGradient, roll, pitchBrake, pitchAccel, frequency, overshoot, zeta, drop,
      stepOvershoot, stepSettle, step: stepSeries, bump30, bump60, landing: { travel: landTravel, g: landG }, restSpeed, sleeps,
    };
  } finally {
    w.dispose();
  }
}

export function describeSuspension(s: SuspensionTest): string {
  const f = (v: number, d = 2) => Number.isFinite(v) ? v.toFixed(d) : "—";
  const b = (r: BumpResult) => `lift ${f(r.lift * 100, 1)} cm ${f(r.g, 2)} g travel ${f(r.travel * 100, 0)}% settle ${f(r.settle, 2)} s`;
  return `${s.name.padEnd(9)} roll ${f(s.rollGradient)}°/g  pitch brake@0.8g ${f(s.pitchBrake)}° accel@0.3g ${f(s.pitchAccel)}°  ` +
    `heave ${f(s.frequency)} Hz ζ ${f(s.zeta)} overshoot ${f(s.overshoot * 100, 0)}%  step +${f(s.stepOvershoot * 100, 0)}% settle ${f(s.stepSettle)} s  ` +
    `bump@30 ${b(s.bump30)}  bump@60 ${b(s.bump60)}  landing travel ${f(s.landing.travel * 100, 0)}% ${f(s.landing.g, 1)} g  rest ${s.restSpeed.toExponential(1)} m/s${s.sleeps ? " asleep" : " AWAKE"}`;
}
