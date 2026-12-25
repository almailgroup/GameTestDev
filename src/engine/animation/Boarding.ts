import * as THREE from "three";

/**
 * Getting into a vehicle and out of it, as a timeline: where the hips and each foot go and which way
 * they face, how the body bends and turns, what each hand holds, how far the door is open and how far
 * the body's sat down, second by second. Pure numbers in the vehicle's own frame (front +z, the
 * ground y = 0, +x its left: the driver's side, Kuwait driving on the right); the driver's body is
 * posed from it (playground/drive/DriverBody.ts).
 *
 * By a door, in, as a person does it: a step or two up to the handle, turning to the car; the left
 * hand to the handle; pull, the weight going back and the right foot with it, clear of the door, let go
 * of part of the way to swing on by itself; round into the opening after it, the left foot planted by the sill; the right hand to the
 * steering wheel's near side, the right foot in, the weight going in over it, bent well down under the
 * roof's edge; down onto the seat, still turned out; round to the front with the left leg coming in;
 * the left hand out to the door's inside pull, the body leaning after it, and the door pulled to; the
 * right hand over to the start button (`start`: the engine, and its lamps after it), then both to the wheel. Out is the same the other way: a push at the door from inside (it swings on by
 * itself), round to the opening, the left foot down, up and out over it bent under the roof, the right
 * foot after; then the handle again, a step back out of the door's way, and it's shut.
 *
 * A car whose door doesn't open: a hand to its handle and a quick step in. A buggy is climbed into
 * over its side (right leg in, sit, left leg in); a quad is straddled from its left (right leg over
 * the seat, sit, feet to the footrests), hands to the bars.
 *
 * How it moves: every path is a minimum-jerk curve (no jump in speed or acceleration anywhere), the
 * parts overlapping: a hand is on its way before the feet have stopped. The hips carry the weight
 * from foot to foot; a foot stays where it's put, facing the way it was put, till it's lifted.
 *
 * Timing is a person's: about 3.5–3.9 s in or out of a car (skipped at a press), under 2 s for a
 * quad, a buggy, or a car whose door doesn't open.
 */

export type BoardStyle = "door" | "step" | "climb" | "straddle";
export type BoardWay = "in" | "out";
export type V3 = [number, number, number];

/**
 * A seat other than the driver's: the hip point of whoever's in it and the floor their feet rest on
 * (as `Cabin.hip` and `feet`), which row it's in (0 beside the driver, 1 behind, 2 the third row) and
 * which side (1 the driver's, −1 the other, 0 the middle), and the roof over it, m. `back`: how far
 * along the car (z) the front of its back is at the middle of somebody's back and at their head
 * (`BACK_AT` over the hip), to sit against and not in.
 */
export interface Seat { hip: V3; feet: V3; row: number; side: number; roof: number; back?: [number, number] }
/** how high over a seat's hip point its back is measured: the middle of the back, the head, m */
export const BACK_AT = [0.22, 0.56] as const;

/** where the parts of the vehicle that matter for getting in are (its own frame) */
export interface Cabin {
  style: BoardStyle;
  /** the body's side at the driver's place (+x, outside face), m */
  side: number;
  /** the driver's hip point on the seat, and the floor where the feet rest */
  hip: V3;
  feet: V3;
  /** the height a foot must clear going in or out (the sill; a quad's seat), m */
  sill: number;
  /** the opening's top (the door frame under the roof): the head ducks under it, m */
  top: number;
  /** the roof inside over the seat (the head stays under it), m (Infinity: open) */
  roof: number;
  /**
   * what's over the driver's side: its height (m; Infinity: open sky) at even steps out from the
   * middle of the seat (x = `x0` + i `dx`): the roof, and its edge over the opening. The head goes in
   * under it.
   */
  over?: { x0: number; dx: number; y: number[] };
  /** the footrests' half spread either side of `feet` (quad), m */
  rests?: number;
  /** the seats it has besides the driver's, front to back (world/traffic/cabinSeats.ts: measured on its model); none known: nobody else rides in it */
  seats?: Seat[];
  /** a car whose door doesn't open (`step`): its outside handle */
  handle?: V3;
  door?: {
    /** the hinge (a vertical axis through this point) */
    hinge: V3;
    /** the door turned this far about +y (radians, signed) is fully open */
    angle: number;
    /** the outside handle, and where the hand holds the door from inside to shut it (both with the door shut) */
    handleOut: V3;
    gripIn: V3;
    /** how far open the door can be for whoever's in the seat to have hold of it there (0 … 1) */
    reach?: number;
    /**
     * its back edge (shut) at even heights up from `y0`: how far from the hinge it comes, seen from
     * above, and the x of its inside there: a window's frame reaches further back than the handle, and leans in
     */
    edge?: { y0: number; dy: number; r: number[]; x: number[] };
  };
}

/** what the timeline needs to know about the person: their size (m) */
export interface Person {
  /** the hips' height standing */
  pelvis: number;
  /** the ankle's height over the sole */
  ankle: number;
  /** half the spread of the feet standing */
  stance: number;
  /** the leg from the hip's joint to the ankle, straight, and the top of the head over the hips (from the hips' height, if not given) */
  leg?: number;
  head?: number;
  /** the arm from the shoulder to the wrist, straight (from their height, if not given) */
  arm?: number;
  /** how much longer than most they take over getting in and out (1: as most do; a heavy body, more) */
  pace?: number;
}

export interface BoardPhase { name: string; start: number; end: number }

/** one moment of the timeline */
export interface BoardSample {
  phase: string;
  /** the ground under the body, and the way the hips face (0 along +z, + toward +x) */
  body: THREE.Vector3;
  yaw: number;
  /** where the hips go, and how much (0: where the standing animation has them) */
  hip: THREE.Vector3;
  hipW: number;
  /** the ankles, left and right */
  foot: [THREE.Vector3, THREE.Vector3];
  /** the way each foot points (as `yaw`: the body's way when it was put down), and how far its heel is up off the ground stepping, radians */
  footYaw: [number, number];
  heel: [number, number];
  /** how far each foot's up on its toes about the ball of it (the ball where the foot's put, the heel up off the ground), radians: a foot caught pushing off */
  tip: [number, number];
  /** how much the feet rest on the floor or a pedal seated (toes up), 0 … 1: both of them, and each */
  seatedFeet: number;
  rest: [number, number];
  /** the way the upper body leans (radians, toward the vehicle's +x and +z), and its shoulders' turn from the hips (+ left) */
  tilt: THREE.Vector2;
  twist: number;
  /** the door, 0 shut … 1 open */
  door: number;
  /** what the hands hold, 0 … 1 each: the outside handle, the inside grip, the wheel (or bars), the right on the wheel's near side (getting in); and the right on someone in the seat (taking a car: the caller says where they are) */
  hands: { lOut: number; lIn: number; lWheel: number; rOut: number; rWheel: number; rNear: number; rGrab: number; rStart: number };
  /** bending to get under the roof, and sitting (the seated pose), 0 … 1 */
  duck: number;
  sit: number;
}

// ---- tracks -----------------------------------------------------------------------------------

type Key = { t: number; v: number[]; stop?: boolean };

/** smootherstep: no speed or acceleration at either end */
export function ease(u: number): number {
  const x = THREE.MathUtils.clamp(u, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/**
 * Values over time through keys. "ease": from key to key, easing in and out of each (weights, the
 * door). "path": a smooth curve through the keys (positions, turns), stopping only at the first, the
 * last and keys marked `stop`: minimum-jerk between them (quintics, so its speed and its acceleration
 * are both unbroken), and never past a key it turns back at.
 */
class Track {
  readonly keys: Key[] = [];
  /** how fast it's already going at its first key (a path) */
  v0: number[] | null = null;
  constructor(readonly mode: "ease" | "path", first?: number[] | number, at = 0) {
    if (first !== undefined) this.add(at, first, true);
  }

  add(t: number, v: number[] | number, stop = false): this {
    const k = { t, v: typeof v === "number" ? [v] : v.slice(), stop };
    let i = this.keys.length;
    while (i > 0 && this.keys[i - 1]!.t > t) i--;
    this.keys.splice(i, 0, k);
    return this;
  }

  /** the last value set */
  get end(): number[] {
    return this.keys[this.keys.length - 1]!.v;
  }

  at(t: number, out: number[]): number[] {
    const k = this.keys, n = k.length;
    if (!n) return out;
    if (t <= k[0]!.t) return copy(out, k[0]!.v);
    if (t >= k[n - 1]!.t) return copy(out, k[n - 1]!.v);
    let i = 0;
    while (i < n - 2 && k[i + 1]!.t <= t) i++;
    const a = k[i]!, b = k[i + 1]!, h = Math.max(1e-6, b.t - a.t), u = (t - a.t) / h;
    if (this.mode === "ease") {
      const e = ease(u);
      for (let j = 0; j < a.v.length; j++) out[j] = a.v[j]! + (b.v[j]! - a.v[j]!) * e;
      return out;
    }
    // the speed through a key between two others: none if it turns back there, else between the speeds
    // either side, nearer the slower (so the curve never swings past a key)
    const speed = (m: number, j: number): number => {
      const km = k[m]!;
      if (m === 0) return this.v0?.[j] ?? 0;
      if (km.stop || m === n - 1) return 0;
      const p = k[m - 1]!, q = k[m + 1]!, h0 = Math.max(1e-6, km.t - p.t), h1 = Math.max(1e-6, q.t - km.t);
      const d0 = (km.v[j]! - p.v[j]!) / h0, d1 = (q.v[j]! - km.v[j]!) / h1;
      if (d0 * d1 <= 0) return 0;
      const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
      return (w0 + w1) / (w0 / d0 + w1 / d1);
    };
    const u3 = u * u * u, u4 = u3 * u, u5 = u4 * u;
    const e = 10 * u3 - 15 * u4 + 6 * u5, s0 = u - 6 * u3 + 8 * u4 - 3 * u5, s1 = -4 * u3 + 7 * u4 - 3 * u5;
    for (let j = 0; j < a.v.length; j++) out[j] = a.v[j]! + (b.v[j]! - a.v[j]!) * e + h * (speed(i, j) * s0 + speed(i + 1, j) * s1);
    return out;
  }
}

function copy(out: number[], v: number[]): number[] {
  for (let j = 0; j < v.length; j++) out[j] = v[j]!;
  return out;
}

const Q3 = [0, 0, 0];

/** up from 0 to 1 and back, smoothly, as u goes from 0 to 1 */
const bump = (u: number) => u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2;

/** how high a foot's lifted stepping on the flat from one place to another: a long step this high (m), a short one less */
const STEP_LIFT = 0.085;
const stepLift = (from: V3, to: V3) => 0.035 + (STEP_LIFT - 0.035) * Math.min(1, Math.hypot(to[0] - from[0], to[2] - from[2]) / 0.4);

/** a foot's moves: where it starts (and the way it points: null, as the body does), then steps (lifted in an arc, over `peak` if given) */
class FootTrack {
  readonly steps: { t0: number; t1: number; to: V3; yaw: number | null; peak?: number; path?: Track; air?: boolean }[] = [];
  /**
   * how far its heel's up at the start (caught in a stride), radians: it comes down as the foot takes its
   * first step. (Up, + : about the ball of the foot, and `start` is where the ankle would be with the foot flat
   * and the ball where it is; down, the toes up: about the ankle, where it is.)
   */
  startHeel = 0;
  constructor(readonly start: V3, readonly startYaw: number | null = null) {}

  /** A foot caught in the air comes down: on from where it is, at the pace it had, to `to`. */
  land(t0: number, t1: number, to: V3, yaw: number | null = null): this {
    this.steps.push({ t0, t1, to: [...to] as V3, yaw, air: true });
    return this;
  }

  step(t0: number, t1: number, to: V3, peak?: number, yaw: number | null = null): this {
    this.steps.push({ t0, t1, to: [...to] as V3, yaw, peak });
    return this;
  }

  /** a step by way of points on the way (each how far through it, 0 … 1, and where): a leg swung through and over a sill */
  swing(t0: number, t1: number, to: V3, yaw: number, ...by: [number, V3][]): this {
    const path = new Track("path", this.end);
    for (const [u, v] of by) path.add(u, v);
    this.steps.push({ t0, t1, to: [...to] as V3, yaw, path: path.add(1, to, true) });
    return this;
  }

  /** where the foot is planted at the end */
  get end(): V3 {
    return this.steps.length ? this.steps[this.steps.length - 1]!.to : this.start;
  }

  /** the way it points at `t` (`body`: the way the body does) and how far its heel's up */
  turn(t: number, body: number): { yaw: number; heel: number; tip: number } {
    let from = this.startYaw, was: V3 = this.start;
    // (as it was in its stride, and flat by degrees from when it goes on: flat at once, the toes went 15 cm in a frame)
    const kept = this.startHeel ? this.startHeel * (1 - ease(Math.max(0, t - (this.steps[0]?.t0 ?? 0)) / HEEL_DOWN)) : 0, tip = Math.max(0, kept), toes = Math.min(0, kept);
    for (const s of this.steps) {
      if (t < s.t0) break;
      if (t < s.t1) {
        const u = (t - s.t0) / Math.max(1e-6, s.t1 - s.t0);
        const a = from ?? body, b = s.yaw ?? body;
        if (s.air) return { yaw: a + (b - a) * ease(u), heel: toes - 0.12 * bump((u - 0.5) / 0.5) * (1 - Math.min(1, -toes / 0.12)), tip };
        // (the heel up as it leaves the ground, the toes up a touch as it comes down; a short step on the flat is
        // lifted less (`at`), and its heel comes up less with it: the toes were dipped into the ground by one that didn't)
        const k = s.path || s.peak !== undefined ? 1 : stepLift(was, s.to) / STEP_LIFT;
        return { yaw: a + (b - a) * ease((u - 0.1) / 0.8), heel: toes + Math.max(0, 0.5 * bump(u / 0.55) * k - tip) - 0.16 * bump((u - 0.6) / 0.4) * k, tip };
      }
      from = s.yaw;
      was = s.to;
    }
    return { yaw: from ?? body, heel: toes, tip };
  }

  at(t: number, out: THREE.Vector3): THREE.Vector3 {
    let from: V3 = this.start;
    for (const s of this.steps) {
      if (t < s.t0) break;
      if (t < s.t1) {
        const u = (t - s.t0) / Math.max(1e-6, s.t1 - s.t0);
        if (s.path) { s.path.at(u, Q3); return out.set(Q3[0]!, Q3[1]!, Q3[2]!); }
        if (s.air) {
          // (already going: across at the pace of a stride, slowing as it comes down; down gently at first)
          const across = 1 - (1 - u) * (1 - u), down = u * u * (3 - 2 * u);
          return out.set(from[0] + (s.to[0] - from[0]) * across, from[1] + (s.to[1] - from[1]) * down, from[2] + (s.to[2] - from[2]) * across);
        }
        if (s.peak !== undefined) {
          // over something (a sill, a seat): up as it goes across, over it at the top, then down
          const top = Math.max(s.peak, from[1] + 0.04, s.to[1] + 0.04);
          const y = u < 0.46 ? from[1] + (top - from[1]) * ease(u / 0.46) : u > 0.54 ? top + (s.to[1] - top) * ease((u - 0.54) / 0.46) : top;
          const across = ease((u - 0.02) / 0.96);
          return out.set(from[0] + (s.to[0] - from[0]) * across, y, from[2] + (s.to[2] - from[2]) * across);
        }
        // a step: lifted a little in an arc, across, down (a short one lifted less)
        const across = ease((u - 0.05) / 0.9), lift = stepLift(from, s.to);
        return out.set(from[0] + (s.to[0] - from[0]) * across, from[1] + (s.to[1] - from[1]) * ease(u) + lift * bump(u), from[2] + (s.to[2] - from[2]) * across);
      }
      from = s.to;
    }
    return out.set(from[0], from[1], from[2]);
  }
}

/** how long a heel that was up in a stride takes to come down, s */
const HEEL_DOWN = 0.26;

/** A whole getting-in or getting-out, ready to play: `sample` it at any time from 0 to `total`. */
export interface BoardScript {
  way: BoardWay;
  style: BoardStyle;
  total: number;
  phases: BoardPhase[];
  /** where the body ends up standing (out), or started from (in): ground point and facing */
  outside: { at: V3; yaw: number };
  /** taking a car from its driver: when they're pulled out (from), and for how long, s */
  pull?: { at: number; dur: number };
  /** getting in: when the engine's started, s (their finger on the button) */
  start?: number;
  sample(t: number, out?: BoardSample): BoardSample;
}

export function newSample(): BoardSample {
  return {
    phase: "", body: new THREE.Vector3(), yaw: 0, hip: new THREE.Vector3(), hipW: 0,
    foot: [new THREE.Vector3(), new THREE.Vector3()], footYaw: [0, 0], heel: [0, 0], tip: [0, 0], seatedFeet: 0, rest: [0, 0],
    tilt: new THREE.Vector2(), twist: 0, door: 0,
    hands: { lOut: 0, lIn: 0, lWheel: 0, rOut: 0, rWheel: 0, rNear: 0, rGrab: 0, rStart: 0 }, duck: 0, sit: 0,
  };
}

interface Tracks {
  /** (null: under the hips) */
  body: Track | null;
  yaw: Track; hip: Track; hipW: Track; door: Track; duck: Track; sit: Track; rest: [Track, Track];
  tilt: Track; twist: Track;
  lOut: Track; lIn: Track; lWheel: Track; rOut: Track; rWheel: Track; rNear: Track; rStart: Track;
  feet: [FootTrack, FootTrack];
  /** the ground's height by the door, m */
  ground: number;
  /** a lean laid over `tilt`: out of the open door's way (`aside`); gives the shoulders' turn that goes with it */
  lean?: (t: number, tilt: THREE.Vector2) => number;
}

function script(way: BoardWay, style: BoardStyle, phases: BoardPhase[], tr: Tracks, outside: { at: V3; yaw: number }): BoardScript {
  const total = phases[phases.length - 1]!.end;
  const tmp: number[] = [0, 0, 0];
  return {
    way, style, total, phases, outside,
    sample(t: number, s = newSample()): BoardSample {
      const time = THREE.MathUtils.clamp(t, 0, total);
      s.phase = phases.find(p => time < p.end)?.name ?? "done";
      if (t >= total) s.phase = "done";
      s.yaw = tr.yaw.at(time, tmp)[0]!;
      tr.hip.at(time, tmp); s.hip.set(tmp[0]!, tmp[1]!, tmp[2]!);
      if (tr.body) { tr.body.at(time, tmp); s.body.set(tmp[0]!, tr.ground, tmp[1]!); } else s.body.set(s.hip.x, tr.ground, s.hip.z);
      s.hipW = tr.hipW.at(time, tmp)[0]!;
      for (const i of [0, 1] as const) {
        const f = tr.feet[i], q = f.turn(time, s.yaw);
        f.at(time, s.foot[i]);
        s.footYaw[i] = q.yaw;
        s.heel[i] = q.heel;
        s.tip[i] = q.tip;
        s.rest[i] = tr.rest[i].at(time, tmp)[0]!;
      }
      s.seatedFeet = Math.min(s.rest[0], s.rest[1]);
      tr.tilt.at(time, tmp); s.tilt.set(tmp[0]!, tmp[1]!);
      s.twist = tr.twist.at(time, tmp)[0]! + (tr.lean?.(time, s.tilt) ?? 0);
      s.door = THREE.MathUtils.clamp(tr.door.at(time, tmp)[0]!, 0, 1);
      const h = s.hands;
      h.lOut = tr.lOut.at(time, tmp)[0]!;
      h.lIn = tr.lIn.at(time, tmp)[0]!;
      h.lWheel = tr.lWheel.at(time, tmp)[0]!;
      h.rOut = tr.rOut.at(time, tmp)[0]!;
      h.rWheel = tr.rWheel.at(time, tmp)[0]!;
      h.rNear = tr.rNear.at(time, tmp)[0]!;
      h.rGrab = 0;
      h.rStart = tr.rStart.at(time, tmp)[0]!;
      s.duck = tr.duck.at(time, tmp)[0]!;
      s.sit = tr.sit.at(time, tmp)[0]!;
      return s;
    },
  };
}

// ---- geometry -----------------------------------------------------------------------------------

/** A point of the door (given with it shut) with the door open `t` (0 … 1): turned about its hinge. */
export function doorPoint(d: NonNullable<Cabin["door"]>, p: V3, t: number, out = new THREE.Vector3()): THREE.Vector3 {
  const a = THREE.MathUtils.clamp(t, 0, 1) * d.angle, c = Math.cos(a), s = Math.sin(a);
  const x = p[0] - d.hinge[0], z = p[2] - d.hinge[2];
  // (three.js's turn about +y: x' = x cos + z sin, z' = −x sin + z cos)
  return out.set(d.hinge[0] + x * c + z * s, p[1], d.hinge[2] - x * s + z * c);
}

/** the heading that faces from (x, z) to (tx, tz) */
function face(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(tx - x, tz - z);
}

/** a foot planted beside a body standing at (x, z) facing `yaw`: `s` +1 left, −1 right */
function plant(p: Person, x: number, z: number, yaw: number, s: number, y = 0, fwd = 0): V3 {
  const lx = Math.cos(yaw), lz = -Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw);
  return [x + lx * p.stance * s + fx * fwd, y + p.ankle, z + lz * p.stance * s + fz * fwd];
}

/** an angle moved by whole turns to be within half a turn of `near` */
export function unwrap(a: number, near: number): number {
  return a + Math.round((near - a) / (Math.PI * 2)) * Math.PI * 2;
}

/** where the seated driver's feet rest: the left on the floor to the left, the right on the accelerator */
export function seatedFeet(cabin: Cabin, p: Person): [V3, V3] {
  const f = cabin.feet;
  if (cabin.style === "straddle") {
    const r = cabin.rests ?? 0.26;
    return [[f[0] + r, f[1] + p.ankle, f[2]], [f[0] - r, f[1] + p.ankle, f[2]]];
  }
  return [[f[0] + 0.13, f[1] + p.ankle + 0.02, f[2] - 0.06], [f[0] - 0.08, f[1] + p.ankle + 0.02, f[2]]];
}

/** The height of what's over the driver's side at `x` (the roof inside, its edge over the opening; outside, open sky from just past it), m. */
export function ceilingAt(cabin: Cabin, x: number): number {
  const o = cabin.over;
  let y: number;
  if (o && o.y.length) {
    const u = THREE.MathUtils.clamp((x - o.x0) / o.dx, 0, o.y.length - 1), i = Math.min(o.y.length - 1, Math.floor(u)), a = o.y[i]!, b = o.y[Math.min(o.y.length - 1, i + 1)]!;
    const end = o.x0 + (o.y.length - 1) * o.dx;
    y = a + (b - a) * (u - i);
    if (!Number.isFinite(y)) y = Number.isFinite(a) ? a : b;
    // (outside the last of it: rising away, slowly at first, so a head comes under it by degrees)
    const d = x - end;
    if (d > 0) y += d < 0.08 ? d * d * 12.5 : d * 2 - 0.08;
  } else {
    y = x > cabin.side - 0.1 ? Math.min(cabin.top, cabin.roof) : cabin.roof;
    if (x > cabin.side) y += (x - cabin.side) * 2;
  }
  return y;
}

/** the roof's edge over the opening: the lowest of what's over the outer half of the seat, m */
function railOf(cabin: Cabin): number {
  let y = Infinity;
  for (let x = cabin.hip[0] + 0.15; x <= cabin.side; x += 0.03) y = Math.min(y, ceilingAt(cabin, x));
  return y;
}

/** a person's leg, straight, from the hip's joint to the ankle; and how far the top of their head is over their hips */
const legOf = (p: Person) => p.leg ?? (p.pelvis - p.ankle) * 1.01;
const headOf = (p: Person) => p.head ?? p.pelvis * 0.83;
/** their arm, shoulder to wrist; and that against the arm these timelines were laid out for (someone 1.8 m: 0.56 m) */
const armOf = (p: Person) => p.arm ?? p.pelvis * 0.57;
const reachOf = (p: Person) => armOf(p) / 0.56;
/** how much less far open a door's held from the seat by an arm shorter than that (1: as far as anybody) */
const shortArm = (p: Person) => THREE.MathUtils.clamp(1 - 1.3 * (1 - reachOf(p)), 0.7, 1);

/** how far they bend down (m) to a handle lower than a hand comes to without: a saloon's */
const stoop = (cabin: Cabin, ground: number) => THREE.MathUtils.clamp(1.05 - (cabin.door!.handleOut[1] - ground), 0, 0.4);

/**
 * Where the hips can be, at `x`, for a hand still to be on the handle with the door wide open: `z`,
 * or as much nearer the handle as it takes (a long door's is a good way off).
 */
function within(cabin: Cabin, x: number, z: number, far = 0.7): number {
  const d = cabin.door!, h = doorPoint(d, d.handleOut, 1), dx = h.x - x;
  return Math.max(z, h.z - Math.sqrt(Math.max(0.04, far ** 2 - dx * dx)));
}

/** from the middle of the head to the open door, at the least (m): half a head, and a little */
const HEAD_ROOM = 0.19;

/**
 * The upper body kept clear of the open door: wherever the timeline has the head in the way of its
 * edge or its window's frame, a lean away from it, begun before it's needed and let go after, by
 * degrees. `swings` (from, to): the door going past them (they keep out beyond its edge); else it
 * stands open beside them, and they keep to its inside.
 */
function aside(tr: Tracks, cabin: Cabin, p: Person, from: number, to: number, swings: readonly [number, number], keep = HEAD_ROOM): void {
  const d = cabin.door!, e = d.edge;
  if (!e || !e.r.length) return;
  // (the middle of the head: over the hips and a little ahead of them; a lean's spread up the back, so
  // it moves it by less; and an arm held out further than it goes brings the shoulders after it)
  const H = headOf(p) - 0.115, LEVER = H * 0.78, AHEAD = 0.1, STEP = 1 / 60, n = Math.ceil(to / STEP) + 30, top = e.y0 + (e.r.length - 1) * e.dy;
  const out = new Float64Array(n), off = new Float64Array(n), ways: [number, number, number, number][] = [];
  const hip = [0, 0, 0], tilt = [0, 0], door = [0], yaw = [0], arm = [0], hand = new THREE.Vector3();
  const at = (a: number[], y: number) => { const u = THREE.MathUtils.clamp((y - e.y0) / e.dy, 0, a.length - 1), i = Math.min(a.length - 2, Math.floor(u)); return a.length < 2 ? a[0]! : a[i]! + (a[i + 1]! - a[i]!) * (u - i); };
  for (let i = 0; i < n; i++) {
    const t = i * STEP;
    tr.hip.at(t, hip); tr.tilt.at(t, tilt); tr.door.at(t, door); tr.yaw.at(t, yaw); tr.lOut.at(t, arm);
    const lean = Math.hypot(tilt[0]!, tilt[1]!), k = lean > 1e-4 ? LEVER * Math.sin(lean) / lean : LEVER, y = hip[1]! + H * Math.cos(lean) - 0.04;
    let x = hip[0]! + tilt[0]! * k + Math.sin(yaw[0]!) * AHEAD - d.hinge[0], z = hip[2]! + tilt[1]! * k + Math.cos(yaw[0]!) * AHEAD - d.hinge[2];
    if (arm[0]! > 0) {
      doorPoint(d, d.handleOut, door[0]!, hand);
      const hx = hand.x - d.hinge[0] - x, hz = hand.z - d.hinge[2] - z, way = Math.max(1e-3, Math.hypot(hx, hz)), short = Math.hypot(way, hand.y - y + 0.22) - 0.56;
      const lent = Math.min(0.24, Math.max(0, short) * 1.25) * arm[0]!;
      x += hx / way * lent; z += hz / way * lent;
    }
    const far = Math.max(1e-3, Math.hypot(x, z));
    // (the door as it stands: the way along it from its hinge, and out of its inside)
    const a = THREE.MathUtils.clamp(door[0]!, 0, 1) * d.angle, c = Math.cos(a), s = Math.sin(a), along: [number, number] = [-s, -c], inner: [number, number] = [-c, s];
    ways.push([x / far, z / far, inner[0], inner[1]]);
    if (t < from || t > to || door[0]! < 0.02) continue;
    const moving = t >= swings[0] && t <= swings[1];
    for (const dy of [-0.1, 0, 0.1]) {
      const h = Math.min(top, y + dy), D = Math.sqrt(Math.max(0, keep ** 2 - (h - y) ** 2));
      if (D < 0.01) continue;
      const r = at(e.r, h), inset = d.hinge[0] - at(e.x, h);
      const l = x * along[0] + z * along[1], w = x * inner[0] + z * inner[1] - inset, past = l - Math.sqrt(Math.max(0, r * r - inset * inset));
      if (past >= D) continue;
      const room = past > 0 ? Math.sqrt(D * D - past * past) : D;
      if (Math.abs(w) >= room && (moving || w > 0)) continue;
      if (moving) out[i] = Math.max(out[i]!, Math.min(0.4, r + D - far));
      else off[i] = Math.max(off[i]!, Math.min(0.3, room - w));
    }
  }
  const ease = (v: Float64Array): Float64Array => {
    // (the most of what's wanted a fifth of a second either way, and that smoothed over as long)
    let a = v.map((_, i) => { let m = 0; for (let j = Math.max(0, i - 12); j <= Math.min(n - 1, i + 12); j++) m = Math.max(m, v[j]!); return m; });
    for (let pass = 0; pass < 3; pass++) a = a.map((_, i) => { let sum = 0; for (let j = i - 4; j <= i + 4; j++) sum += a[THREE.MathUtils.clamp(j, 0, n - 1)]!; return sum / 9; });
    return a;
  };
  if (!out.some(v => v > 0) && !off.some(v => v > 0)) return;
  const A = ease(out), B = ease(off), X = A.map((v, i) => (v * ways[i]![0] + B[i]! * ways[i]![2]) / LEVER), Z = A.map((v, i) => (v * ways[i]![1] + B[i]! * ways[i]![3]) / LEVER);
  tr.lean = (t, q) => {
    const u = THREE.MathUtils.clamp(t / STEP, 0, n - 1), i = Math.min(n - 2, Math.floor(u)), f = u - i;
    q.x += X[i]! + (X[i + 1]! - X[i]!) * f;
    q.y += Z[i]! + (Z[i + 1]! - Z[i]!) * f;
    // (the shoulder of the hand on the door stays with it: turned that way, as the head goes from it)
    return -0.6 * (A[i]! + (A[i + 1]! - A[i]!) * f);
  };
}

/** the spots outside a door the body uses: to open it, stood back while it swings, in its opening, and where the left foot stands to go in or come out */
export function doorSpots(cabin: Cabin): { open: [number, number]; back: [number, number]; entry: [number, number]; foot: [number, number]; yawOpen: number; yawBack: number; yawEntry: number } {
  const d = cabin.door!, side = cabin.side, h = d.handleOut, hip = cabin.hip;
  // (clear of the door's end as it swings: its reach from the hinge, and half a body's depth)
  const reachEnd = Math.hypot(h[0] - d.hinge[0], h[2] - d.hinge[2]) + 0.16;
  const clear = (p: [number, number], by: number): [number, number] => {
    while (Math.hypot(p[0] - d.hinge[0], p[1] - d.hinge[2]) < reachEnd + by) p[1] -= 0.01;
    return p;
  };
  const open = clear([side + 0.47, h[2] - 0.26], 0.24);
  const back = clear([open[0] + 0.1, open[1] - 0.09], 0.36);
  const yawOpen = face(open[0], open[1], h[0], h[2]) - 0.3;
  return {
    open, back, entry: [side + 0.36, hip[2] - 0.02], foot: [side + 0.33, hip[2] + 0.06],
    yawOpen, yawBack: yawOpen + 0.06, yawEntry: Math.min(-0.85, Math.max(yawOpen + 0.12, -1.05)),
  };
}

/** where someone stands by a car whose door doesn't open, a hand to its handle */
function stepSpot(cabin: Cabin): { at: [number, number]; yaw: number } {
  const h = cabin.handle ?? [cabin.side, 0, cabin.hip[2]];
  const at: [number, number] = [cabin.side + 0.42, Math.max(h[2] - 0.24, cabin.hip[2] - 0.35)];
  return { at, yaw: face(at[0], at[1], h[0], h[2]) - 0.2 };
}

/** Where to walk up to before getting in (the timeline starts from about there), and facing which way. */
export function approachSpot(cabin: Cabin): { at: [number, number]; yaw: number } {
  if (cabin.style === "door" && cabin.door) { const s = doorSpots(cabin); return { at: s.open, yaw: s.yawOpen }; }
  if (cabin.style === "step") return stepSpot(cabin);
  if (cabin.style === "straddle") return { at: [cabin.side + 0.3, cabin.hip[2] + 0.05], yaw: -0.18 };
  return { at: [cabin.side + 0.32, cabin.hip[2] + 0.1], yaw: -0.55 };
}

/** The spots (on the ground, the vehicle's frame) a body stands on getting in or out: each needs room. */
export function roomNeeded(cabin: Cabin): [number, number][] {
  const hip = cabin.hip, side = cabin.side;
  if (cabin.style === "door" && cabin.door) { const s = doorSpots(cabin); return [s.open, s.back, s.entry, [side + 0.46, hip[2] + 0.1]]; }
  if (cabin.style === "step") return [stepSpot(cabin).at];
  if (cabin.style === "straddle") return [[side + 0.3, hip[2] + 0.05], [side + 0.62, hip[2] - 0.15]];
  return [[side + 0.32, hip[2] + 0.1], [side + 0.72, hip[2] - 0.25]];
}

/** the standing body's hips over a spot */
function standHip(p: Person, x: number, z: number): V3 {
  return [x, p.pelvis, z];
}

// ---- the timelines -------------------------------------------------------------------------------

/** where someone starts from (getting in): the ground under them, facing, each ankle and the way each foot points (as `yaw`), and how fast they're still going (m/s along x and z) */
export interface Start {
  at: V3; yaw: number; feet?: [V3, V3]; footYaw?: [number, number]; vel?: [number, number];
  /** how far each foot's heel is up as it starts (caught in the middle of a stride), radians; and how far its ball's off the ground, m */
  heel?: [number, number];
  lift?: [number, number];
  /** where the hips are as it starts (lower in the middle of a stride than standing: the legs reach from there) */
  hip?: V3;
}

/**
 * The timeline for getting in (`way` "in", starting from `from`) or out of the vehicle whose parts
 * are at `cabin`, for a person of size `p`. `short`: there's no room to do it properly (something by
 * the door): already in the seat, the hands just go to the wheel (or, out, already standing beside it).
 * `ground`: the ground's height by the door getting out (getting in, it's where `from` stands).
 */
export function boardingScript(cabin: Cabin, way: BoardWay, p: Person, from?: Start, short = false, ground = 0): BoardScript {
  if (short) return shortScript(cabin, way, p, from);
  // (a heavy body takes that bit longer over it: the same moves, slower)
  const pace = THREE.MathUtils.clamp(p.pace ?? 1, 1, 1.3), paced = (sc: BoardScript) => pace > 1.001 ? stretch(sc, pace) : sc;
  if (cabin.style === "door" && cabin.door) return paced(way === "in" ? doorIn(cabin, p, from!) : doorOut(cabin, p, ground));
  if (cabin.style === "step") return paced(way === "in" ? stepIn(cabin, p, from!) : stepOut(cabin, p, ground));
  if (cabin.style === "straddle") return stretch(way === "in" ? straddleIn(cabin, p, from!) : straddleOut(cabin, p), OVER_PACE);
  return stretch(way === "in" ? climbIn(cabin, p, from!) : climbOut(cabin, p), OVER_PACE);
}

/** climbing over (a saddle, a frame) is laid out on a quick count, played this much slower */
const OVER_PACE = 1.3;

/** the same script played `k` times slower */
function stretch(sc: BoardScript, k: number): BoardScript {
  const phases = sc.phases.map(ph => ({ name: ph.name, start: ph.start * k, end: ph.end * k }));
  return {
    ...sc, total: sc.total * k, phases, pull: sc.pull && { at: sc.pull.at * k, dur: sc.pull.dur * k }, start: sc.start === undefined ? undefined : sc.start * k,
    sample: (t, out) => { const s = sc.sample(t / k, out); if (t >= sc.total * k) s.phase = "done"; return s; },
  };
}

function tracks(body: V3 | null, yaw: number, hip: V3, feet: [V3, V3], footYaw: [number, number] | null = null, ground = 0): Tracks {
  const zero = () => new Track("ease", 0);
  return {
    body: body && new Track("path", [body[0], body[2]]), yaw: new Track("path", yaw), hip: new Track("path", hip), hipW: zero(),
    door: new Track("path", 0), duck: zero(), sit: zero(), rest: [zero(), zero()],
    tilt: new Track("path", [0, 0]), twist: new Track("path", 0),
    lOut: zero(), lIn: zero(), lWheel: zero(), rOut: zero(), rWheel: zero(), rNear: zero(), rStart: zero(),
    feet: [new FootTrack(feet[0], footYaw?.[0] ?? null), new FootTrack(feet[1], footYaw?.[1] ?? null)], ground,
  };
}

function startFeet(p: Person, from: Start): [V3, V3] {
  return from.feet ?? [plant(p, from.at[0], from.at[2], from.yaw, 1, from.at[1]), plant(p, from.at[0], from.at[2], from.yaw, -1, from.at[1])];
}

/** how far out the left foot points, resting, radians */
const LEFT_OUT = 0.12;

/** seated: the hips in the seat, feet down, hands on the wheel (the end of getting in, the start of out) */
function seatedTracks(cabin: Cabin, p: Person, ground = 0): Tracks {
  const feet = seatedFeet(cabin, p), car = cabin.style === "door" || cabin.style === "step";
  const tr = tracks(car ? null : [cabin.hip[0], 0, cabin.hip[2]], 0, cabin.hip, feet, car ? [LEFT_OUT, 0] : null, ground);
  for (const k of [tr.hipW, tr.sit, ...tr.rest, tr.lWheel, tr.rWheel]) k.keys[0]!.v[0] = 1;
  return tr;
}

/** both feet's rest (in turn) */
function resting(tr: Tracks, ...keys: [number, number][]): void {
  for (const [t, v] of keys) for (const r of tr.rest) r.add(t, v);
}

/** the first step into a car: the right foot to the floor in front of the seat (the pedals come after) */
function firstFoot(cabin: Cabin, p: Person): V3 {
  const hip = cabin.hip;
  return [hip[0] + 0.02, cabin.feet[1] + p.ankle + 0.02, hip[2] + (cabin.feet[2] - hip[2]) * 0.62];
}

/**
 * How far the body bends (radians from upright) for the top of the head to come in under the roof's
 * edge with the hips at height `hipY` there: a good deal for a saloon, less for a van.
 */
function bow(cabin: Cabin, p: Person, hipY: number): number {
  const room = railOf(cabin) - 0.08 - hipY, H = headOf(p);
  return THREE.MathUtils.clamp(Math.acos(THREE.MathUtils.clamp(room / H, -1, 1)), 0.3, 1.1);
}

/** when a planted foot has to leave the ground: the hips (`tr.hip`) gone further from it than the leg and a raised heel reach, no later than `latest`, looked for from `t0` */
function leaves(tr: Tracks, p: Person, foot: V3, s: number, t0: number, latest: number): number {
  const L = legOf(p) + 0.05, q = [0, 0, 0], y = [0];
  // (looked for finely: hips going fast drag a foot left a moment too long)
  for (let t = t0; t < latest; t += 0.005) {
    tr.hip.at(t, q);
    tr.yaw.at(t, y);
    const jx = q[0]! + Math.cos(y[0]!) * 0.09 * s, jz = q[2]! - Math.sin(y[0]!) * 0.09 * s, jy = q[1]! - 0.03;
    if (Math.hypot(jx - foot[0], jy - foot[1], jz - foot[2]) > L) return t;
  }
  return latest;
}

/** the earliest a foot can be put down at `foot` with the hips (`tr.hip`) near enough for the leg to reach, from `t0` */
function lands(tr: Tracks, p: Person, foot: V3, s: number, t0: number): number {
  const L = legOf(p) + 0.03, q = [0, 0, 0], y = [0];
  for (let t = t0; t < t0 + 0.6; t += 0.01) {
    tr.hip.at(t, q);
    tr.yaw.at(t, y);
    const jx = q[0]! + Math.cos(y[0]!) * 0.09 * s, jz = q[2]! - Math.sin(y[0]!) * 0.09 * s, jy = q[1]! - 0.03;
    if (Math.hypot(jx - foot[0], jy - foot[1], jz - foot[2]) < L) return t;
  }
  return t0 + 0.6;
}

/**
 * From where someone's stopped (or is about to) to standing at `at` facing `yaw`: a step or two, the
 * foot on the side they're turning to first; none if they're there already. Returns when they're
 * there (the hands can be on their way before that).
 */
function settle(tr: Tracks, p: Person, from: Start, at: [number, number], yaw: number): number {
  const y0 = tr.yaw.keys[0]!.v[0]!, dy = yaw - y0, g = from.at[1];
  const far = Math.hypot(at[0] - from.at[0], at[1] - from.at[2]);
  const goal = [plant(p, ...at, yaw, 1, g), plant(p, ...at, yaw, -1, g)];
  const off = tr.feet.map((f, i) => Math.hypot(f.start[0] - goal[i]![0], f.start[2] - goal[i]![2]) + 0.35 * Math.abs((f.startYaw ?? y0) - yaw));
  const rounds = Math.abs(dy) > 2 || far > 0.8 ? 2 : 1;
  // (a foot caught in the middle of a stride goes on first, and at once: in the air, it comes down; pushing
  // off, its heel up, it takes its step. Left where it was while the other took one, it hung there a third of
  // a second and then whipped through)
  const up = from.lift ?? [0, 0], air = Math.max(up[0], up[1]) > 0.045 ? (up[0] > up[1] ? 0 : 1) : -1;
  const heel = from.heel ?? [0, 0], off0 = air >= 0 ? air : Math.max(heel[0], heel[1]) > 0.3 ? (heel[0] > heel[1] ? 0 : 1) : -1;
  const first = off0 >= 0 ? off0 : Math.abs(dy) > 0.3 ? (dy > 0 ? 0 : 1) : off[0]! > off[1]! ? 0 : 1;
  let t = off0 >= 0 ? 0 : 0.02, end = 0;
  for (let r = 1; r <= rounds; r++) for (const i of [first, 1 - first]) {
    const flying = r === 1 && i === air;
    if (rounds === 1 && off[i]! < 0.1 && !flying && !(r === 1 && i === off0 && off[i]! > 0.03)) continue;
    const u = r / rounds, x = from.at[0] + (at[0] - from.at[0]) * u, z = from.at[2] + (at[1] - from.at[2]) * u, w = y0 + dy * u;
    const to = r === rounds ? goal[i]! : plant(p, x, z, w, i ? -1 : 1, g);
    // (the one left behind in a stride has most of a metre to come: in the time of a short step, 7 m/s)
    const foot = tr.feet[i as 0 | 1], takes = flying ? 0.24 : r === 1 && (i === off0 || heel[i]! > 0.3) ? THREE.MathUtils.clamp(0.14 + 0.27 * Math.hypot(to[0] - foot.start[0], to[2] - foot.start[2]), 0.28, 0.4) : 0.28;
    if (flying) foot.land(t, t + takes, to, w); else foot.step(t, t + takes, to, undefined, w);
    end = t + takes;
    // (the one behind, pushing off, goes as the one in the air comes down: as in a stride)
    t += flying ? (heel[1 - i]! > 0.3 ? 0.1 : 0.18) : 0.22;
  }
  const T = Math.max(0.16, end);
  tr.hip.v0 = from.vel ? [from.vel[0], 0, from.vel[1]] : null;
  tr.hip.add(T, [at[0], g + p.pelvis - 0.006, at[1]], true);
  tr.yaw.add(T, yaw, true);
  tr.hipW.add(Math.min(0.3, T + 0.1), 1);
  return T;
}

/** the tracks for getting into a car, from where someone's standing */
function standing(p: Person, from: Start, yaw: number): Tracks {
  const y0 = unwrap(from.yaw, yaw), g = from.at[1], fy = from.footYaw;
  const tr = heels(tracks(null, y0, from.hip ?? [from.at[0], g + p.pelvis, from.at[2]], startFeet(p, from), fy ? [unwrap(fy[0], y0), unwrap(fy[1], y0)] : [y0, y0], g), from);
  // (the hips from where they are, not from standing height over the feet: they came up 4 cm in a frame,
  // and both feet with them, up onto their toes, their legs too short for the stride they were caught in)
  if (from.hip) tr.hipW.keys[0]!.v[0] = 1;
  return tr;
}

/** (each foot as far up on its toes as it starts) */
function heels(tr: Tracks, from: Start): Tracks {
  if (from.heel) tr.feet.forEach((f, i) => { f.startHeel = THREE.MathUtils.clamp(from.heel![i]!, -0.5, 1.2); });
  return tr;
}

/** s after they're at the handle that the door, pulled well open, is let go of to swing on */
const LET_GO = 0.74;

/**
 * How far open (0 … 1) the door's pulled before it's let go of, by someone whose hips are over `at`
 * at height `hipY` by then: as far as most pull it, or less, to where the handle's no further from
 * their shoulder than the arm goes with the body leant after it.
 */
function pulledTo(cabin: Cabin, p: Person, at: readonly [number, number], hipY: number): number {
  const d = cabin.door!, h = new THREE.Vector3(), k = reachOf(p), sy = hipY + headOf(p) * 0.6;
  // (the arm, the hand's own length, and what leaning and the shoulder give: 0.56 + 0.3 for someone 1.8 m)
  const most = 0.86 * k;
  let f = 0.62;
  for (; f > 0.4; f -= 0.02) {
    doorPoint(d, d.handleOut, f, h);
    if (Math.hypot(h.x - at[0], h.z - at[1], (h.y - sy) * 0.7) <= most) break;
  }
  return f;
}

/**
 * In by the door. `pull`: someone's in the seat, to be got out first (taking their car): that long a
 * break once the door's open, stood by it while they're hauled out past (jackScript).
 */
function doorIn(cabin: Cabin, p: Person, from: Start, pull = 0): BoardScript {
  const s = doorSpots(cabin), hip = cabin.hip, side = cabin.side, g = from.at[1], P = p.pelvis + g;
  const tr = standing(p, from, s.yawOpen);
  const [seatL, seatR] = seatedFeet(cabin, p);
  const over = Math.max(cabin.sill, g) + p.ankle + 0.06;
  // (the hand's on its way to the handle as the last step comes down)
  const T = settle(tr, p, from, s.open, s.yawOpen) - 0.1;
  const Y = s.yawOpen, E = s.yawEntry, held = pull > 0;
  // (once the door's open, everything waits for the pull)
  const U = T + pull;
  // the weight: a little onto the handle's side, back with the pull, round behind the door into its
  // opening, over the left foot, in under the roof and down onto the seat
  const up = hip[1] + Math.max(0.035, 0.36 * (P - hip[1])), mid = Math.max(up, (P + up) / 2 - 0.02);
  const low = stoop(cabin, g), sink = low * 0.22;
  tr.hip.add(T + 0.24, [s.open[0] - 0.03, P - 0.016 - sink, s.open[1] + 0.02]).add(T + 0.58, [s.back[0], P - 0.04 - sink, s.back[1]]);
  tr.hip.add(U + 1.06 + low * 0.2, [side + 0.46, P - 0.025 - (pull > 0 ? 0 : sink), held ? within(cabin, side + 0.46, hip[2] - 0.08, 0.7 - low * 0.16) : within(cabin, side + 0.46, hip[2] - 0.08, 0.9 - low * 0.16)]).add(U + 1.32 + low * 0.15, [side + 0.31, P - 0.03, hip[2] + 0.03])
    .add(U + 1.56, [side + 0.1, mid, hip[2] + 0.05]).add(U + 1.8, [(side + hip[0]) / 2, up, hip[2] + 0.03]).add(U + 2.16, hip, true);
  tr.yaw.add(T + 0.58, Math.max(Y, s.yawBack)).add(U + 1.06, E).add(U + 1.5, E + 0.1).add(U + 1.9, -0.5).add(U + 2.26, -0.12).add(U + 2.52, 0);
  // the feet: the right back with the pull, the left on round to the sill, the right in, the left last
  const footL = plant(p, s.foot[0] + 0.03, s.foot[1] - 0.06, E, 1, g);
  tr.feet[1].step(T + 0.34, T + 0.62, plant(p, s.back[0], s.back[1] - 0.02, Y, -1, g), undefined, Y);
  if (pull > 0) hauling(tr, cabin, p, T + 1.1, g, E, low);
  // (through past the left leg, up over the sill, down in front of the seat)
  tr.feet[0].step(U + 0.66, U + 1.02, footL, undefined, E + 0.1);
  // (off the ground sooner if the hips have gone on from it further than it reaches: a long door's)
  const off = pull > 0 ? U + 0.96 : leaves(tr, p, tr.feet[1].end, -1, U + 0.8, U + 0.97);
  tr.feet[1].swing(off, U + 1.66, firstFoot(cabin, p), -0.35, [0.36, [side + 0.24, Math.min(over - 0.1, g + 0.36), hip[2] - 0.04]], [0.58, [side + 0.07, over, hip[2] + 0.2]], [0.7, [side - 0.1, over, hip[2] + 0.3]])
    .step(U + 2.3, U + 2.6, seatR, undefined, 0);
  // (up into a tall cab a short leg's left the ground before the hips are over the sill: looked for from as they start in)
  const lift = leaves(tr, p, footL, 1, U + 1.34, U + 1.98);
  tr.feet[0].swing(lift, lift + 0.58, seatL, LEFT_OUT, [0.44, [side + 0.07, over, hip[2] + 0.32]], [0.58, [side - 0.1, over, hip[2] + 0.44]]);
  tr.rest[1].add(U + 1.5, 0).add(U + 1.72, 0.25).add(U + 2.3, 0.25).add(U + 2.6, 1);
  tr.rest[0].add(lift + 0.34, 0).add(lift + 0.62, 1);
  // how the body leans: to the handle, back against the pull, well down and in under the roof, up as
  // it sits, out after the door, and back against the seat
  const b = bow(cabin, p, mid);
  tr.tilt.add(T + 0.24, [-0.07 - low * 0.5, 0.06 + low * 0.7]).add(T + 0.58, [0.07 + low * 0.2, -0.07 + low * 0.9]).add(T + 0.98, held ? [0.06 + low * 0.5, 0.12 + low * 1.1] : [0.01, 0.07 + low * 0.35]).add(U + 1.14, [-0.08, 0.14 + (pull > 0 ? 0 : low * 0.6)]).add(U + 1.5, [-b * 0.5, b * 0.62])
    .add(U + 1.72, [-b * 0.56, b * 0.72]).add(U + 2.0, [-b * 0.26, b * 0.46]).add(U + 2.3, [0.3, 0.32]).add(U + 2.56, [0.28, 0.3]).add(U + 2.86, [0.06, 0.08]).add(U + 3.08, [0, 0], true);
  tr.twist.add(T + 0.24, -0.14).add(T + 0.62, 0.28).add(U + 1.1, 0.12).add(U + 1.6, 0).add(U + 2.34, -0.22).add(U + 2.62, -0.16).add(U + 3.0, 0, true);
  tr.duck.add(U + 1.1, 0).add(U + 1.5, 1).add(U + 1.84, 1).add(U + 2.26, 0);
  tr.sit.add(U + 1.62, 0).add(U + 2.24, 1);
  // the door: out on the handle, all the way; the hand round to its inside as they step in, drawing it
  // after them as they sit (as far as they'll reach from the seat), and shut once the left leg's in
  const drawn = Math.min(0.72, cabin.door!.reach ?? 0.7) * shortArm(p);
  if (held) tr.lOut.add(T - 0.16, 0).add(T + 0.22, 1).add(T + 1.12, 1).add(T + 1.42, 0);
  else tr.lOut.add(T - 0.16, 0).add(T + 0.22, 1).add(T + LET_GO, 1).add(T + LET_GO + 0.34, 0);
  // (a low one's a saloon's, lighter: open that bit sooner, the arm stretched down to it no longer than it need be)
  tr.door.add(T + 0.27, 0, true);
  // (pulled as far as the arm takes it easily, then let go of: it swings on to its stop by itself)
  // (a short arm lets go sooner: at where the handle's as far from them as it reaches)
  if (!held) tr.door.add(T + LET_GO, pulledTo(cabin, p, s.back, P - 0.04 - sink));
  tr.door.add(T + 1.1 - (held ? low * 0.15 : -0.06), 1, true).add(U + 1.6, 1, true).add(U + 2.13, drawn).add(U + 2.54, drawn * 0.7).add(U + 2.94, 0, true);
  // (a short arm brings it with them from the first: going in, they're out of reach of it sooner)
  if (reachOf(p) < 0.97) tr.door.add(U + 1.82, 1 - (1 - drawn) * Math.min(0.7, 0.3 + 2.2 * (1 - reachOf(p))));
  // (and from it to the wheel in one move, the one hold let go as the other's taken: let go first, the body that
  // had leant after the door fell back against the seat and was pulled forward again, the head a hand's length there and back)
  tr.lIn.add(U + 1.26, 0).add(U + 1.6, 1).add(U + 2.96, 1).add(U + 3.32, 0);
  // the right hand to the wheel's near side to come in by, on to its own side once sat
  tr.rNear.add(U + 1.13, 0).add(U + 1.56, 1).add(U + 1.98, 1).add(U + 2.3, 0);
  tr.rWheel.add(U + 1.98, 0).add(U + 2.3, 1);
  // (the door as good as shut, over to the start button and back; a car that's been taken is running)
  if (pull <= 0) {
    tr.rWheel.add(U + 2.46, 1).add(U + 2.82, 0).add(U + 2.94, 0).add(U + 3.28, 1);
    tr.rStart.add(U + 2.46, 0).add(U + 2.82, 1).add(U + 2.94, 1).add(U + 3.28, 0);
  }
  tr.lWheel.add(U + 2.96, 0).add(U + 3.32, 1);
  const phases = [
    { name: "reach", start: 0, end: T + 0.27 }, { name: "open", start: T + 0.27, end: T + 1.1 }, { name: "step", start: U + 1.1, end: U + 1.6 },
    { name: "sit", start: U + 1.6, end: U + 2.34 }, { name: "close", start: U + 2.34, end: U + 2.96 }, { name: "grip", start: U + 2.96, end: U + 3.34 },
  ];
  if (pull > 0) phases.splice(2, 0, { name: "pull", start: T + 1.1, end: U + 1.1 });
  // (the hand's on the handle all the while, at arm's length: no more than it takes; taking it, they
  // stay close by the open door, and a saloon's low handle draws them down over its frame: a bit more)
  aside(tr, cabin, p, 0, U + 1.5, [0, T + 1.06], pull > 0 ? 0.215 : 0.175);
  const sc = script("in", "door", phases, tr, { at: from.at, yaw: from.yaw });
  if (pull > 0) sc.pull = { at: T + 1.1, dur: pull };
  else sc.start = U + 2.86;
  return sc;
}

/**
 * Once the door's open (at `t0`), before getting in: a step in to the seat, leaning
 * under the roof to take hold of whoever's in it, the weight thrown back to haul them out, two steps
 * back out of their way behind the opening as they go by, and up again.
 */
function hauling(tr: Tracks, cabin: Cabin, p: Person, t0: number, g: number, yaw: number, low: number): void {
  const side = cabin.side, z = cabin.hip[2], P = p.pelvis + g;
  // (a long door's handle is well forward: from there they lean in no further back than they can go in the time)
  const near = within(cabin, side + 0.52, z - 0.22, 0.7 - low * 0.45);
  tr.hip.add(t0 - 0.06, [side + 0.52, P - 0.03 - low * 0.22, near]).add(t0 + 0.2, [side + 0.44, P - 0.07, Math.max(z - 0.3, near - 0.5)])
    .add(t0 + 0.58, [side + 0.64, P - 0.07, z - 0.6]).add(t0 + 0.8, [side + 0.63, P - 0.03, z - 0.62]);
  tr.yaw.add(t0 - 0.05, yaw).add(t0 + 0.2, yaw + 0.12).add(t0 + 0.6, yaw - 0.1).add(t0 + 0.86, yaw - 0.05);
  tr.feet[0].step(t0 - 0.36, t0 - 0.02, plant(p, side + 0.5, z - 0.32, yaw, 1, g), undefined, yaw)
    .step(t0 + 0.42, t0 + 0.7, plant(p, side + 0.62, z - 0.58, yaw, 1, g), undefined, yaw);
  const off = leaves(tr, p, tr.feet[1].end, -1, t0 - 0.35, t0 + 0.22);
  tr.feet[1].step(off, off + 0.28, plant(p, side + 0.7, Math.max(z - 0.66, near - 0.52), yaw - 0.15, -1, g), undefined, yaw - 0.15)
    .step(t0 + 0.86, t0 + 1.12, plant(p, side + 0.56, z - 0.26, yaw, -1, g), undefined, yaw);
  tr.tilt.add(t0 + 0.02, [-0.08, 0.1]).add(t0 + 0.2, [-0.5, 0.3]).add(t0 + 0.56, [0.16, -0.16]).add(t0 + 0.9, [0, 0]);
  tr.twist.add(t0 - 0.02, 0).add(t0 + 0.2, 0.28).add(t0 + 0.58, -0.32).add(t0 + 0.92, 0);
}

function doorOut(cabin: Cabin, p: Person, g: number): BoardScript {
  const s = doorSpots(cabin), hip = cabin.hip, side = cabin.side, P = p.pelvis + g;
  const tr = seatedTracks(cabin, p, g);
  const over = Math.max(cabin.sill, g) + p.ankle + 0.06;
  const yawEnd = s.yawOpen + 0.25;
  const up = hip[1] + Math.max(0.03, 0.3 * (P - hip[1])), mid = Math.max(up, (P + up) / 2);
  const low = stoop(cabin, g), sink = low * 0.22;
  // (a long door is a longer walk back out of the way of: that much more time over it)
  const hold = within(cabin, side + 0.47, hip[2] - 0.04), K = Math.max(0, Math.hypot(s.back[0] - side - 0.47, s.back[1] - hold) / 1.3 - 0.34);
  // open it from inside: a push, and it swings on
  tr.lWheel.add(0, 1).add(0.28, 0);
  tr.lIn.add(0.06, 0).add(0.4, 1).add(0.86, 1).add(1.12, 0);
  tr.door.add(0.42, 0, true).add(0.86, THREE.MathUtils.clamp((cabin.door!.reach ?? 0.7) - 0.14, 0.51, 0.6) * shortArm(p)).add(1.28, 1, true);
  // round to the opening (the right hand on the wheel to turn by), out over the left foot, up; then
  // round to the door, and back out of its way as it comes
  tr.yaw.add(0.55, 0, true).add(1.05, 0.5).add(1.45, 0.72).add(1.9, 0.5).add(2.6 + K, -0.45).add(3.15 + K, yawEnd, true);
  tr.hip.add(0.78, hip, true).add(1.16, [hip[0] + 0.12, hip[1] + 0.02, hip[2] + 0.04]).add(1.46, [side - 0.02, up, hip[2] + 0.08])
    .add(1.72, [side + 0.22, mid, hip[2] + 0.08]).add(2.08, [side + 0.42, P - 0.02, hip[2] + 0.02])
    .add(2.32, [side + 0.47, P - 0.03 - sink, hold]).add(2.66 + K, [s.back[0], P - 0.04 - sink, s.back[1]]).add(3.04 + K, [s.open[0], P - 0.012 - sink, s.open[1]]).add(3.4 + K, [s.open[0], P, s.open[1]], true);
  const footL = plant(p, side + 0.3, hip[2] + 0.1, 0.55, 1, g);
  const footR = plant(p, side + 0.46, hip[2] - 0.04, 0.1, -1, g);
  const down = lands(tr, p, footL, 1, 1.44);
  tr.feet[0].swing(down - 0.6, down, footL, 0.5, [0.36, [side - 0.1, over, hip[2] + 0.46]], [0.52, [side + 0.07, over, hip[2] + 0.38]]).step(2.36 + K * 0.5, 2.68 + K * 0.8, plant(p, s.back[0], s.back[1] + 0.02, -0.5, 1, g), undefined, -0.5).step(2.86 + K, 3.14 + K, plant(p, ...s.open, yawEnd, 1, g), undefined, yawEnd);
  tr.feet[1].step(0.96, 1.26, [hip[0] + 0.06, cabin.feet[1] + p.ankle + 0.02, hip[2] + (cabin.feet[2] - hip[2]) * 0.66], undefined, 0.3)
    .swing(1.46, 2.04, footR, 0, [0.34, [side - 0.1, over, hip[2] + 0.34]], [0.48, [side + 0.07, over, hip[2] + 0.26]], [0.72, [side + 0.3, Math.min(over - 0.1, Math.max(g + 0.34, over - 0.22)), hip[2] + 0.02]]).step(2.12 + K * 0.4, 2.46 + K * 0.6, plant(p, s.back[0], s.back[1] - 0.02, -0.35, -1, g), undefined, -0.4).step(3.08 + K, 3.36 + K, plant(p, ...s.open, yawEnd, -1, g), undefined, yawEnd);
  tr.rest[0].add(0.8, 1).add(1.1, 0);
  tr.rest[1].add(0.92, 1).add(1.24, 0.25).add(1.58, 0.25).add(1.8, 0);
  const b = bow(cabin, p, mid);
  tr.tilt.add(0.3, [0.06, 0.12]).add(0.8, [0.3, 0.36]).add(1.12, [0.14, b * 0.55]).add(1.38, [b * 0.2, b * 0.9]).add(1.7, [b * 0.16, b * 0.84])
    .add(2.12, [0.05 + low * 0.5, 0.16 + low * 1.1]).add(2.5 + K, [0.04 + low * 0.3, 0.03 + low]).add(3.0 + K, [-0.06 - low * 0.5, 0.05 + low * 0.7]).add(3.42 + K, [0, 0], true);
  tr.twist.add(0.3, -0.06).add(0.8, -0.26).add(1.4, 0).add(2.08, -0.05).add(2.6 + K, 0.18).add(3.02 + K, -0.12).add(3.42 + K, 0, true);
  tr.duck.add(1.0, 0).add(1.44, 1).add(1.76, 1).add(2.12, 0);
  tr.sit.add(1.12, 1).add(1.78, 0);
  tr.rWheel.add(0, 1).add(1.3, 1).add(1.62, 0);
  // the handle as they turn to it, the door coming after them as they step back, and shut
  tr.lOut.add(1.84, 0).add(2.22, 1).add(3.06 + K, 1).add(3.34 + K, 0);
  tr.door.add(2.26, 1, true).add(3.06 + K, 0, true);
  tr.hipW.add(3.12 + K, 1).add(3.46 + K, 0);
  const phases = [
    { name: "open", start: 0, end: 0.86 }, { name: "legs", start: 0.86, end: 1.46 }, { name: "stand", start: 1.46, end: 2.08 },
    { name: "step", start: 2.08, end: 2.26 }, { name: "close", start: 2.26, end: 3.06 + K }, { name: "free", start: 3.06 + K, end: 3.48 + K },
  ];
  aside(tr, cabin, p, 1.56, 3.06 + K, [2.26, 3.06 + K]);
  return script("out", "door", phases, tr, { at: [s.open[0], g, s.open[1]], yaw: yawEnd });
}

/** A car whose door doesn't open: a hand to its handle, and a quick step in (the body's through the side in a quarter of a second). */
function stepIn(cabin: Cabin, p: Person, from: Start): BoardScript {
  const s = stepSpot(cabin), hip = cabin.hip, side = cabin.side, g = from.at[1], P = p.pelvis + g;
  const tr = standing(p, from, s.yaw);
  const [seatL, seatR] = seatedFeet(cabin, p);
  const T = settle(tr, p, from, s.at, s.yaw) - 0.12;
  const mid = (P + hip[1]) / 2;
  tr.hip.add(T + 0.24, [s.at[0] + 0.02, P - 0.03, s.at[1]]).add(T + 0.42, [side + 0.18, Math.min(P, mid + 0.05), (s.at[1] + hip[2]) / 2]).add(T + 0.72, hip, true);
  tr.yaw.add(T + 0.3, s.yaw + 0.05).add(T + 0.72, 0, true);
  tr.feet[1].step(T + 0.24, T + 0.6, seatR, Math.max(seatR[1] + 0.05, g + p.ankle + 0.1), 0);
  tr.feet[0].step(T + 0.32, T + 0.7, seatL, Math.max(seatL[1] + 0.05, g + p.ankle + 0.1), LEFT_OUT);
  resting(tr, [T + 0.5, 0], [T + 0.76, 1]);
  tr.tilt.add(T + 0.24, [-0.08, 0.04]).add(T + 0.46, [-0.4, 0.24]).add(T + 0.78, [0, 0], true);
  tr.duck.add(T + 0.24, 0).add(T + 0.46, 0.8).add(T + 0.74, 0);
  tr.sit.add(T + 0.36, 0).add(T + 0.72, 1);
  tr.lOut.add(T - 0.16, 0).add(T + 0.18, 1).add(T + 0.32, 1).add(T + 0.5, 0);
  tr.rWheel.add(T + 0.46, 0).add(T + 0.86, 1);
  tr.lWheel.add(T + 0.54, 0).add(T + 0.94, 1);
  const phases = [{ name: "reach", start: 0, end: T + 0.24 }, { name: "sit", start: T + 0.24, end: T + 0.72 }, { name: "grip", start: T + 0.72, end: T + 0.96 }];
  return script("in", "step", phases, tr, { at: from.at, yaw: from.yaw });
}

function stepOut(cabin: Cabin, p: Person, g: number): BoardScript {
  const s = stepSpot(cabin), hip = cabin.hip, side = cabin.side, P = p.pelvis + g;
  const tr = seatedTracks(cabin, p, g);
  const at: [number, number] = [side + 0.52, hip[2] - 0.08], yawOut = 0.6, yawEnd = s.yaw + 0.5;
  const mid = (P + hip[1]) / 2;
  tr.lWheel.add(0, 1).add(0.26, 0);
  tr.rWheel.add(0.04, 1).add(0.34, 0);
  tr.yaw.add(0.1, 0, true).add(0.55, yawOut).add(0.8, yawOut - 0.1).add(1.3, yawEnd, true);
  tr.hip.add(0.16, hip, true).add(0.44, [side + 0.12, Math.min(P, mid + 0.05), hip[2]]).add(0.74, [at[0], P - 0.035, at[1]]).add(1.2, [at[0] + 0.04, P, at[1] - 0.04], true);
  const land = (i: 1 | -1, yaw: number) => plant(p, at[0], at[1], yaw, i, g), last = (i: 1 | -1) => plant(p, at[0] + 0.04, at[1] - 0.04, yawEnd, i, g);
  tr.feet[0].step(0.14, 0.56, land(1, yawOut), Math.max(cabin.feet[1] + p.ankle + 0.07, g + p.ankle + 0.1), yawOut).step(0.8, 1.06, last(1), undefined, yawEnd);
  tr.feet[1].step(0.24, 0.66, land(-1, yawOut), Math.max(cabin.feet[1] + p.ankle + 0.07, g + p.ankle + 0.1), yawOut).step(0.98, 1.24, last(-1), undefined, yawEnd);
  resting(tr, [0.1, 1], [0.36, 0]);
  tr.tilt.add(0.1, [0, 0], true).add(0.42, [0.34, 0.24]).add(0.8, [-0.02, 0.06]).add(1.15, [0, 0], true);
  tr.duck.add(0.1, 0).add(0.4, 0.8).add(0.74, 0);
  tr.sit.add(0.16, 1).add(0.56, 0);
  tr.hipW.add(0.95, 1).add(1.28, 0);
  const phases = [{ name: "legs", start: 0, end: 0.44 }, { name: "stand", start: 0.44, end: 0.78 }, { name: "free", start: 0.78, end: 1.3 }];
  return script("out", "step", phases, tr, { at: [at[0] + 0.04, g, at[1] - 0.04], yaw: yawEnd });
}

function climbIn(cabin: Cabin, p: Person, from: Start): BoardScript {
  const hip = cabin.hip, side = cabin.side;
  const entry: [number, number] = [side + 0.32, hip[2] + 0.1], yawEntry = -0.55;
  const yaw0 = unwrap(from.yaw, yawEntry);
  const tr = heels(tracks(from.at, yaw0, standHip(p, from.at[0], from.at[2]), startFeet(p, from)), from);
  const [seatL, seatR] = seatedFeet(cabin, p);
  const over = cabin.sill + p.ankle + 0.06;
  tr.body!.add(0.45, entry, true);
  tr.yaw.add(0.45, yawEntry, true).add(1.2, -0.12).add(1.5, 0);
  tr.feet[0].step(0.04, 0.3, plant(p, entry[0] + 0.06, entry[1] - 0.05, yawEntry, 1)).step(1.15, 1.65, seatL, over);
  tr.feet[1].step(0.16, 0.42, plant(p, ...entry, yawEntry, -1))
    .step(0.45, 0.92, [hip[0] - 0.04, cabin.feet[1] + p.ankle + 0.02, hip[2] + (cabin.feet[2] - hip[2]) * 0.55], over).step(1.5, 1.78, seatR);
  tr.hip.add(0.6, standHip(p, ...entry)).add(1.0, [side - 0.04, hip[1] + 0.14, hip[2] + 0.04]).add(1.42, hip, true);
  tr.hipW.add(0.6, 0).add(0.88, 1);
  tr.duck.add(0.65, 0).add(1.0, 0.55).add(1.45, 0);
  tr.sit.add(0.66, 0).add(1.4, 1);
  resting(tr, [1.3, 0], [1.78, 1]);
  tr.rWheel.add(0.95, 0).add(1.35, 1);
  tr.lWheel.add(1.4, 0).add(1.85, 1);
  const phases = [{ name: "step", start: 0, end: 0.6 }, { name: "sit", start: 0.6, end: 1.45 }, { name: "grip", start: 1.45, end: 1.9 }];
  return script("in", "climb", phases, tr, { at: from.at, yaw: from.yaw });
}

function climbOut(cabin: Cabin, p: Person): BoardScript {
  const hip = cabin.hip, side = cabin.side;
  const entry: [number, number] = [side + 0.32, hip[2] + 0.1], away: [number, number] = [side + 0.72, hip[2] - 0.25];
  const tr = seatedTracks(cabin, p);
  const over = cabin.sill + p.ankle + 0.06;
  const exitYaw = 1.25, endYaw = 1.75;
  tr.lWheel.add(0, 1).add(0.3, 0);
  tr.rWheel.add(0.15, 1).add(0.5, 0);
  tr.yaw.add(0.2, 0, true).add(0.8, 0.85).add(1.35, exitYaw, true).add(1.95, endYaw);
  tr.feet[0].step(0.3, 0.8, plant(p, entry[0] + 0.1, entry[1] + 0.08, 0.85, 1), over).step(1.45, 1.75, plant(p, ...away, endYaw, 1));
  tr.feet[1].step(0.85, 1.3, plant(p, entry[0] - 0.04, entry[1] - 0.12, exitYaw, -1), over).step(1.62, 1.94, plant(p, ...away, endYaw, -1));
  tr.hip.add(0.6, hip, true).add(0.98, [side - 0.04, hip[1] + 0.14, hip[2] + 0.04]).add(1.36, standHip(p, ...entry), true);
  tr.hipW.add(1.15, 1).add(1.42, 0);
  tr.duck.add(0.6, 0).add(0.95, 0.5).add(1.36, 0);
  tr.sit.add(0.6, 1).add(1.3, 0);
  resting(tr, [0.25, 1], [0.75, 0]);
  tr.body!.add(0.6, entry, true).add(1.4, entry, true).add(1.95, away, true);
  const phases = [{ name: "legs", start: 0, end: 0.85 }, { name: "stand", start: 0.85, end: 1.4 }, { name: "step", start: 1.4, end: 2.0 }];
  return script("out", "climb", phases, tr, { at: [away[0], 0, away[1]], yaw: endYaw });
}

function straddleIn(cabin: Cabin, p: Person, from: Start): BoardScript {
  const hip = cabin.hip, side = cabin.side;
  const mount: [number, number] = [side + 0.3, hip[2] + 0.05], yawMount = -0.18;
  const yaw0 = unwrap(from.yaw, yawMount);
  const tr = heels(tracks(from.at, yaw0, standHip(p, from.at[0], from.at[2]), startFeet(p, from)), from);
  const [restL, restR] = seatedFeet(cabin, p);
  tr.body!.add(0.42, mount, true);
  tr.yaw.add(0.42, yawMount, true).add(1.2, 0);
  tr.feet[0].step(0.04, 0.3, plant(p, mount[0] + 0.02, mount[1], yawMount, 1)).step(1.18, 1.55, restL, restL[1] + 0.08);
  // the right leg swings up and over the seat
  tr.feet[1].step(0.14, 0.4, plant(p, ...mount, yawMount, -1)).step(0.52, 1.18, restR, hip[1] + 0.2);
  tr.hip.add(0.6, standHip(p, ...mount)).add(1.08, [hip[0] + (side - hip[0]) * 0.35, hip[1] + 0.12, hip[2]]).add(1.42, hip, true);
  tr.hipW.add(0.6, 0).add(0.85, 1);
  tr.duck.add(0.55, 0).add(0.95, 0.3).add(1.4, 0);
  tr.sit.add(0.7, 0).add(1.35, 1);
  resting(tr, [1.2, 0], [1.55, 1]);
  // the left hand steadies on its grip first, the right comes to the other once over
  tr.lWheel.add(0.18, 0).add(0.55, 1);
  tr.rWheel.add(1.05, 0).add(1.45, 1);
  const phases = [{ name: "step", start: 0, end: 0.52 }, { name: "over", start: 0.52, end: 1.2 }, { name: "sit", start: 1.2, end: 1.6 }];
  return script("in", "straddle", phases, tr, { at: from.at, yaw: from.yaw });
}

function straddleOut(cabin: Cabin, p: Person): BoardScript {
  const hip = cabin.hip, side = cabin.side;
  const mount: [number, number] = [side + 0.3, hip[2] + 0.05], away: [number, number] = [side + 0.62, hip[2] - 0.15];
  const tr = seatedTracks(cabin, p);
  tr.rWheel.add(0, 1).add(0.3, 0);
  tr.feet[0].step(0.18, 0.58, plant(p, mount[0] + 0.04, mount[1], -0.1, 1)).step(1.38, 1.66, plant(p, ...away, 0.9, 1));
  tr.feet[1].step(0.72, 1.32, plant(p, ...mount, -0.1, -1), hip[1] + 0.2).step(1.5, 1.8, plant(p, ...away, 0.9, -1));
  tr.hip.add(0.4, hip, true).add(0.78, [hip[0] + (side - hip[0]) * 0.35, hip[1] + 0.12, hip[2]]).add(1.15, standHip(p, ...mount), true);
  tr.hipW.add(0.95, 1).add(1.2, 0);
  tr.duck.add(0.4, 0).add(0.8, 0.3).add(1.15, 0);
  tr.sit.add(0.4, 1).add(1.1, 0);
  resting(tr, [0.15, 1], [0.5, 0]);
  tr.yaw.add(0.5, 0, true).add(1.1, -0.1, true).add(1.8, 0.9);
  tr.lWheel.add(0, 1).add(1.05, 1).add(1.35, 0);
  tr.body!.add(0.4, mount, true).add(1.35, mount, true).add(1.82, away, true);
  const phases = [{ name: "off", start: 0, end: 0.72 }, { name: "over", start: 0.72, end: 1.35 }, { name: "step", start: 1.35, end: 1.85 }];
  return script("out", "straddle", phases, tr, { at: [away[0], 0, away[1]], yaw: 0.9 });
}

/** no room to do it properly: in, already seated (the hands go to the wheel); out, already standing beside it */
function shortScript(cabin: Cabin, way: BoardWay, p: Person, from?: Start): BoardScript {
  if (way === "in") {
    const tr = seatedTracks(cabin, p);
    tr.lWheel.keys[0]!.v[0] = 0;
    tr.rWheel.keys[0]!.v[0] = 0;
    tr.lWheel.add(0.05, 0).add(0.45, 1);
    tr.rWheel.add(0, 0).add(0.4, 1);
    return script("in", cabin.style, [{ name: "grip", start: 0, end: 0.5 }], tr, { at: from?.at ?? [cabin.side + 0.6, 0, cabin.hip[2]], yaw: from?.yaw ?? 0 });
  }
  const at: V3 = [cabin.side + 0.6, 0, cabin.hip[2]], yaw = Math.PI / 2;
  const tr = tracks(at, yaw, standHip(p, at[0], at[2]), [plant(p, at[0], at[2], yaw, 1), plant(p, at[0], at[2], yaw, -1)]);
  return script("out", cabin.style, [{ name: "free", start: 0, end: 0.3 }], tr, { at, yaw });
}

/** The pose held while driving: seated, both hands on the wheel. */
export function seatedScript(cabin: Cabin, p: Person): BoardScript {
  const tr = seatedTracks(cabin, p);
  return script("in", cabin.style, [{ name: "seated", start: 0, end: 0.01 }], tr, { at: [cabin.side + 0.6, 0, cabin.hip[2]], yaw: 0 });
}

// ---- taking a car from its driver ------------------------------------------------------------------

/** Taking a car: how long the driver takes to be pulled out, once the door's open, s. */
export const JACK = { pull: 1.4 };

/**
 * Pulled out of the driver's seat by someone at the open door: hands torn off the wheel, hauled
 * round and up out of the seat (legs over the sill, ducking under the frame), then sent stumbling
 * out and away from the car, off balance. (Where it ends, the body is let go to its physics: it
 * staggers on or falls.) Cars only; anything else, the ordinary getting out.
 */
export function pulledOutScript(cabin: Cabin, p: Person): BoardScript {
  if (cabin.style !== "door" || !cabin.door) return boardingScript(cabin, "out", p);
  const hip = cabin.hip, side = cabin.side, P = p.pelvis;
  const tr = seatedTracks(cabin, p);
  const over = cabin.sill + p.ankle + 0.06;
  const exitYaw = 1.2, landYaw = 1.75;
  const land: [number, number] = [side + 1.35, hip[2] + 0.02];
  const out: [number, number] = [side + 0.4, hip[2] + 0.1], mid: [number, number] = [side + 0.86, hip[2] + 0.1];
  // torn off the wheel
  tr.lWheel.add(0, 1).add(0.18, 0);
  tr.rWheel.add(0, 1).add(0.14, 0);
  // hauled round to the door by the shoulder and up out of the seat, then thrown on out past it
  tr.yaw.add(0.04, 0, true).add(0.42, 0.75).add(0.8, exitYaw).add(1.45, landYaw);
  const up = hip[1] + Math.max(0.03, 0.3 * (P - hip[1])), low = Math.max(up, (P + up) / 2);
  tr.hip.add(0.08, hip, true).add(0.42, [side - 0.1, up, hip[2] + 0.08]).add(0.62, [side + 0.16, low, hip[2] + 0.1]).add(0.82, [out[0], P - 0.08, out[1]])
    .add(1.12, [mid[0], P - 0.05, mid[1]]).add(1.45, [land[0], P - 0.03, land[1]], true);
  tr.hipW.add(1.1, 1).add(1.45, 0);
  tr.sit.add(0.1, 1).add(0.62, 0);
  resting(tr, [0.08, 1], [0.36, 0]);
  const b = bow(cabin, p, low);
  tr.tilt.add(0.06, [0, 0], true).add(0.24, [0.32, -0.04]).add(0.5, [b * 0.9, b * 0.34]).add(0.8, [0.5, 0.05]).add(1.12, [0.36, -0.08]).add(1.48, [0.22, -0.04], true);
  tr.twist.add(0.04, 0, true).add(0.24, 0.4).add(0.6, 0.2).add(1.1, -0.1).add(1.48, 0, true);
  tr.duck.add(0.1, 0).add(0.38, 1).add(0.62, 0.9).add(0.95, 0.2).add(1.2, 0.35).add(1.5, 0.25);
  tr.feet[0].step(0.18, 0.62, plant(p, side + 0.34, hip[2] + 0.12, 0.9, 1), over, 0.8)
    .step(0.86, 1.12, plant(p, mid[0] + 0.12, mid[1], exitYaw + 0.2, 1), undefined, exitYaw + 0.2)
    .step(1.3, 1.5, plant(p, ...land, landYaw, 1, 0, 0.05), undefined, landYaw);
  tr.feet[1].step(0.2, 0.4, [hip[0] + 0.06, cabin.feet[1] + p.ankle + 0.02, hip[2] + (cabin.feet[2] - hip[2]) * 0.6], undefined, 0.3)
    .step(0.44, 0.88, plant(p, side + 0.44, hip[2] - 0.06, exitYaw, -1), over, exitYaw)
    .step(1.08, 1.34, plant(p, ...land, landYaw, -1, 0, -0.1), undefined, landYaw);
  const phases = [{ name: "grabbed", start: 0, end: 0.3 }, { name: "hauled", start: 0.3, end: 0.85 }, { name: "thrown", start: 0.85, end: 1.5 }];
  return script("out", "door", phases, tr, { at: [land[0], 0, land[1]], yaw: landYaw });
}

/**
 * Taking a car from its driver: getting in by the door (as `boardingScript`), with a break once the
 * door's open (the script's `pull`): the player leans in, takes hold of the driver with the right hand
 * (`hands.rGrab`; where they are, the caller says: they're being pulled out meanwhile,
 * `pulledOutScript`), hauls them out and past, letting go as they're sent on. Then in as ever: step
 * in, sit, shut the door, hands to the wheel. Not a car: just getting in.
 */
export function jackScript(cabin: Cabin, p: Person, from: Start): BoardScript {
  if (cabin.style !== "door" || !cabin.door) return boardingScript(cabin, "in", p, from);
  const base = doorIn(cabin, p, from, JACK.pull), at = base.pull!.at;
  return {
    ...base,
    sample(t: number, out = newSample()): BoardSample {
      const s = base.sample(t, out), u = THREE.MathUtils.clamp(t, 0, base.total) - at;
      // (reaching in as the door comes to rest, holding on while they come, letting go as they're thrown on out)
      s.hands.rGrab = ease(u / 0.32) * (1 - ease((u - 0.58) / 0.4));
      return s;
    },
  };
}
