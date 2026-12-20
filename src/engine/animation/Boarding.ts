import * as THREE from "three";

/**
 * Getting into a vehicle and out of it, as a timeline: where the body stands and which way it faces,
 * where the hips and each foot go, what each hand holds, how far the door is open, how far the body
 * ducks and how far it's sat down, second by second. Pure numbers in the vehicle's own frame (front
 * +z, the ground y = 0, +x its left: the driver's side, Kuwait driving on the right); the driver's
 * body is posed from it (playground/drive/DriverBody.ts).
 *
 * With a door (saloons, 4×4s, pickups), in: walk up beside the door, face it, reach for the handle,
 * pull it open (stepping back as it swings, the hand on the handle the whole way), step into the
 * opening facing forward, right foot in first, duck under the roof and lower onto the seat, swing the
 * left leg in, reach out to the inside pull and shut the door, both hands to the wheel. Out is the
 * same backwards: open it from inside (a push, then it swings on), left leg out, stand up ducking
 * under the roof, step clear and push the door shut from outside.
 *
 * Without one: a buggy is climbed into over its side (right leg in, sit, left leg in); a quad is
 * straddled from its left (right leg over the seat, sit, feet to the footrests), hands to the bars.
 *
 * Timing is a person's: about 3.5–3.9 s in or out of a car, under 2 s for a quad or a buggy, each
 * move easing in and out (smootherstep between keys, smooth paths through them).
 */

export type BoardStyle = "door" | "climb" | "straddle";
export type BoardWay = "in" | "out";
export type V3 = [number, number, number];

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
  /** the footrests' half spread either side of `feet` (quad), m */
  rests?: number;
  door?: {
    /** the hinge (a vertical axis through this point) */
    hinge: V3;
    /** the door turned this far about +y (radians, signed) is fully open */
    angle: number;
    /** the outside handle, and where the hand holds the door from inside to shut it (both with the door shut) */
    handleOut: V3;
    gripIn: V3;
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
}

export interface BoardPhase { name: string; start: number; end: number }

/** one moment of the timeline */
export interface BoardSample {
  phase: string;
  /** the middle of the feet on the ground, and the way the body faces (0 along +z, + toward +x) */
  body: THREE.Vector3;
  yaw: number;
  /** where the hips go, and how much (0: where the standing animation has them) */
  hip: THREE.Vector3;
  hipW: number;
  /** the ankles, left and right */
  foot: [THREE.Vector3, THREE.Vector3];
  /** how much each foot rests on the floor or a pedal seated (toes up), 0 … 1 */
  seatedFeet: number;
  /** the door, 0 shut … 1 open */
  door: number;
  /** what the hands hold, 0 … 1 each: the outside handle, the inside grip, the wheel (or bars); and the right on someone in the seat (taking a car: the caller says where they are) */
  hands: { lOut: number; lIn: number; lWheel: number; rOut: number; rWheel: number; rGrab: number };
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
 * last and keys marked `stop`.
 */
class Track {
  readonly keys: Key[] = [];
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
    // Hermite: tangents through the neighbours (Catmull–Rom over uneven times), none at stops
    const tan = (m: number, j: number): number => {
      const km = k[m]!;
      if (km.stop || m === 0 || m === n - 1) return 0;
      const p = k[m - 1]!, q = k[m + 1]!;
      return (q.v[j]! - p.v[j]!) / Math.max(1e-6, q.t - p.t);
    };
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    for (let j = 0; j < a.v.length; j++) out[j] = h00 * a.v[j]! + h10 * h * tan(i, j) + h01 * b.v[j]! + h11 * h * tan(i + 1, j);
    return out;
  }
}

function copy(out: number[], v: number[]): number[] {
  for (let j = 0; j < v.length; j++) out[j] = v[j]!;
  return out;
}

/** a foot's moves: where it starts, then steps (lifted in an arc, over `peak` if given) */
class FootTrack {
  readonly steps: { t0: number; t1: number; to: V3; peak?: number }[] = [];
  constructor(readonly start: V3) {}

  step(t0: number, t1: number, to: V3, peak?: number): this {
    this.steps.push({ t0, t1, to: [...to] as V3, peak });
    return this;
  }

  /** where the foot is planted at the end */
  get end(): V3 {
    return this.steps.length ? this.steps[this.steps.length - 1]!.to : this.start;
  }

  at(t: number, out: THREE.Vector3): THREE.Vector3 {
    let from: V3 = this.start;
    for (const s of this.steps) {
      if (t < s.t0) break;
      if (t < s.t1) {
        const u = (t - s.t0) / Math.max(1e-6, s.t1 - s.t0);
        if (s.peak !== undefined) {
          // over something (a sill, a seat): up to clear it first, across while up there, then down
          const top = Math.max(s.peak, from[1] + 0.04, s.to[1] + 0.04);
          const y = u < 0.45 ? from[1] + (top - from[1]) * ease(u / 0.45) : u > 0.55 ? top + (s.to[1] - top) * ease((u - 0.55) / 0.45) : top;
          const across = ease((u - 0.12) / 0.76);
          return out.set(from[0] + (s.to[0] - from[0]) * across, y, from[2] + (s.to[2] - from[2]) * across);
        }
        // a step: lifted a little in an arc, across, down
        const across = ease((u - 0.05) / 0.9);
        const arc = Math.sin(Math.PI * u) ** 0.8;
        out.set(from[0] + (s.to[0] - from[0]) * across, from[1] + (s.to[1] - from[1]) * ease(u) + 0.07 * arc, from[2] + (s.to[2] - from[2]) * across);
        return out;
      }
      from = s.to;
    }
    return out.set(from[0], from[1], from[2]);
  }
}

/** A whole getting-in or getting-out, ready to play: `sample` it at any time from 0 to `total`. */
export interface BoardScript {
  way: BoardWay;
  style: BoardStyle;
  total: number;
  phases: BoardPhase[];
  /** where the body ends up standing (out), or started from (in): ground point and facing */
  outside: { at: V3; yaw: number };
  sample(t: number, out?: BoardSample): BoardSample;
}

export function newSample(): BoardSample {
  return {
    phase: "", body: new THREE.Vector3(), yaw: 0, hip: new THREE.Vector3(), hipW: 0,
    foot: [new THREE.Vector3(), new THREE.Vector3()], seatedFeet: 0, door: 0,
    hands: { lOut: 0, lIn: 0, lWheel: 0, rOut: 0, rWheel: 0, rGrab: 0 }, duck: 0, sit: 0,
  };
}

interface Tracks {
  body: Track; yaw: Track; hip: Track; hipW: Track; door: Track; duck: Track; sit: Track; seatedFeet: Track;
  lOut: Track; lIn: Track; lWheel: Track; rOut: Track; rWheel: Track;
  feet: [FootTrack, FootTrack];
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
      tr.body.at(time, tmp); s.body.set(tmp[0]!, 0, tmp[1]!);
      s.yaw = tr.yaw.at(time, tmp)[0]!;
      tr.hip.at(time, tmp); s.hip.set(tmp[0]!, tmp[1]!, tmp[2]!);
      s.hipW = tr.hipW.at(time, tmp)[0]!;
      tr.feet[0].at(time, s.foot[0]);
      tr.feet[1].at(time, s.foot[1]);
      s.seatedFeet = tr.seatedFeet.at(time, tmp)[0]!;
      s.door = THREE.MathUtils.clamp(tr.door.at(time, tmp)[0]!, 0, 1);
      const h = s.hands;
      h.lOut = tr.lOut.at(time, tmp)[0]!;
      h.lIn = tr.lIn.at(time, tmp)[0]!;
      h.lWheel = tr.lWheel.at(time, tmp)[0]!;
      h.rOut = tr.rOut.at(time, tmp)[0]!;
      h.rWheel = tr.rWheel.at(time, tmp)[0]!;
      h.rGrab = 0;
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

/** the spots outside a door the body uses: to open it, stepped back while it swings, in its opening */
export function doorSpots(cabin: Cabin): { open: [number, number]; back: [number, number]; entry: [number, number]; pull: [number, number]; yawOpen: number; yawBack: number; yawPull: number } {
  const d = cabin.door!, side = cabin.side, h = d.handleOut, hip = cabin.hip;
  const open: [number, number] = [side + 0.5, h[2] - 0.3];
  const yawOpen = face(open[0], open[1], h[0], h[2]) - 0.32;
  // (clear of the door's end as it swings: its reach from the hinge, and a body's width)
  const reachEnd = Math.hypot(h[0] - d.hinge[0], h[2] - d.hinge[2]) + 0.18;
  const back: [number, number] = [side + 0.66, h[2] - 0.62];
  while (Math.hypot(back[0] - d.hinge[0], back[1] - d.hinge[2]) < reachEnd + 0.38) back[1] -= 0.05;
  const entry: [number, number] = [side + 0.36, hip[2] + 0.12];
  // to shut it from outside: beyond its end as it stands open, facing the handle (taken in the right hand)
  const end: V3 = [h[0], h[1], h[2] - 0.12];
  const e1 = doorPoint(d, end, 1), h1 = doorPoint(d, h, 1);
  const along = new THREE.Vector3(e1.x - d.hinge[0], 0, e1.z - d.hinge[2]).normalize();
  const pull: [number, number] = [e1.x + along.x * 0.32, e1.z + along.z * 0.32 - 0.3];
  const yawPull = face(pull[0], pull[1], h1.x, h1.z) + 0.3;
  return { open, back, entry, pull, yawOpen, yawBack: yawOpen + 0.22, yawPull };
}

/** Where to walk up to before getting in (the timeline starts from about there), and facing which way. */
export function approachSpot(cabin: Cabin): { at: [number, number]; yaw: number } {
  if (cabin.style === "door" && cabin.door) { const s = doorSpots(cabin); return { at: s.open, yaw: s.yawOpen }; }
  if (cabin.style === "straddle") return { at: [cabin.side + 0.3, cabin.hip[2] + 0.05], yaw: -0.18 };
  return { at: [cabin.side + 0.32, cabin.hip[2] + 0.1], yaw: -0.55 };
}

/** The spots (on the ground, the vehicle's frame) a body stands on getting in or out: each needs room. */
export function roomNeeded(cabin: Cabin): [number, number][] {
  const hip = cabin.hip, side = cabin.side;
  if (cabin.style === "door" && cabin.door) { const s = doorSpots(cabin); return [s.open, s.back, s.entry, s.pull]; }
  if (cabin.style === "straddle") return [[side + 0.3, hip[2] + 0.05], [side + 0.62, hip[2] - 0.15]];
  return [[side + 0.32, hip[2] + 0.1], [side + 0.72, hip[2] - 0.25]];
}

/** the standing body's hips over a spot */
function standHip(p: Person, x: number, z: number): V3 {
  return [x, p.pelvis, z];
}

// ---- the timelines -------------------------------------------------------------------------------

/** where someone starts from (getting in): the middle of their feet on the ground, facing, and each ankle */
export interface Start { at: V3; yaw: number; feet?: [V3, V3] }

/**
 * The timeline for getting in (`way` "in", starting from `from`) or out of the vehicle whose parts
 * are at `cabin`, for a person of size `p`. `short`: there's no room to do it properly (something by
 * the door): already in the seat, the hands just go to the wheel (or, out, already standing beside it).
 */
export function boardingScript(cabin: Cabin, way: BoardWay, p: Person, from?: Start, short = false): BoardScript {
  if (short) return shortScript(cabin, way, p, from);
  if (cabin.style === "door" && cabin.door) return way === "in" ? doorIn(cabin, p, from!) : doorOut(cabin, p);
  if (cabin.style === "straddle") return stretch(way === "in" ? straddleIn(cabin, p, from!) : straddleOut(cabin, p), OVER_PACE);
  return stretch(way === "in" ? climbIn(cabin, p, from!) : climbOut(cabin, p), OVER_PACE);
}

/** climbing over (a saddle, a frame) is laid out on a quick count, played this much slower */
const OVER_PACE = 1.3;

/** the same script played `k` times slower */
function stretch(sc: BoardScript, k: number): BoardScript {
  const phases = sc.phases.map(ph => ({ name: ph.name, start: ph.start * k, end: ph.end * k }));
  return { ...sc, total: sc.total * k, phases, sample: (t, out) => { const s = sc.sample(t / k, out); if (t >= sc.total * k) s.phase = "done"; return s; } };
}

function tracks(body: V3, yaw: number, hip: V3, feet: [V3, V3]): Tracks {
  return {
    body: new Track("path", [body[0], body[2]]), yaw: new Track("path", yaw), hip: new Track("path", hip), hipW: new Track("ease", 0),
    door: new Track("path", 0), duck: new Track("ease", 0), sit: new Track("ease", 0), seatedFeet: new Track("ease", 0),
    lOut: new Track("ease", 0), lIn: new Track("ease", 0), lWheel: new Track("ease", 0), rOut: new Track("ease", 0), rWheel: new Track("ease", 0),
    feet: [new FootTrack(feet[0]), new FootTrack(feet[1])],
  };
}

function startFeet(p: Person, from: Start): [V3, V3] {
  return from.feet ?? [plant(p, from.at[0], from.at[2], from.yaw, 1, from.at[1]), plant(p, from.at[0], from.at[2], from.yaw, -1, from.at[1])];
}

/** seated: the hips in the seat, feet down, hands on the wheel (the end of getting in, the start of out) */
function seatedTracks(cabin: Cabin, p: Person): Tracks {
  const feet = seatedFeet(cabin, p);
  const tr = tracks([cabin.hip[0], 0, cabin.hip[2]], 0, cabin.hip, feet);
  for (const k of [tr.hipW, tr.sit, tr.seatedFeet, tr.lWheel, tr.rWheel]) k.keys[0]!.v[0] = 1;
  return tr;
}

function doorIn(cabin: Cabin, p: Person, from: Start): BoardScript {
  const d = cabin.door!, s = doorSpots(cabin), hip = cabin.hip, side = cabin.side;
  const yaw0 = unwrap(from.yaw, s.yawOpen);
  const tr = tracks(from.at, yaw0, standHip(p, from.at[0], from.at[2]), startFeet(p, from));
  const [seatL, seatR] = seatedFeet(cabin, p);
  const over = cabin.sill + p.ankle + 0.1;
  const yawEntry = -0.55;
  // walk-up's end: settle at the handle, facing it
  tr.body.add(0.42, s.open, true).add(0.75, s.open, true).add(1.25, s.back, true).add(1.85, s.entry, true);
  tr.yaw.add(0.42, s.yawOpen, true).add(0.75, s.yawOpen, true).add(1.25, s.yawBack, true).add(1.85, yawEntry).add(2.42, -0.14).add(2.78, 0);
  // stepping back as the door comes, then forward into its opening; the right foot in first, the left last
  tr.feet[0].step(0.04, 0.3, plant(p, ...s.open, s.yawOpen, 1)).step(0.98, 1.25, plant(p, ...s.back, s.yawBack, 1))
    .step(1.58, 1.92, plant(p, s.entry[0] + 0.06, s.entry[1] - 0.05, yawEntry, 1)).step(2.35, 2.92, seatL, over);
  tr.feet[1].step(0.16, 0.42, plant(p, ...s.open, s.yawOpen, -1)).step(0.78, 1.05, plant(p, ...s.back, s.yawBack, -1))
    .step(1.22, 1.62, plant(p, s.entry[0] - 0.02, s.entry[1] + 0.06, yawEntry, -1))
    .step(1.9, 2.4, [hip[0] - 0.04, cabin.feet[1] + p.ankle + 0.02, hip[2] + (cabin.feet[2] - hip[2]) * 0.55], over)
    .step(2.8, 3.08, seatR);
  // in under the roof and down onto the seat
  tr.hip.add(1.85, standHip(p, ...s.entry)).add(2.28, [side - 0.06, hip[1] + 0.15, hip[2] + 0.06]).add(2.75, hip, true);
  tr.hipW.add(1.85, 0).add(2.12, 1);
  tr.duck.add(1.9, 0).add(2.28, 1).add(2.7, 0.35).add(3.0, 0);
  tr.sit.add(1.92, 0).add(2.7, 1);
  tr.seatedFeet.add(2.55, 0).add(3.05, 1);
  // the door: out on the handle, shut on the inside grip
  tr.lOut.add(0.1, 0).add(0.5, 1).add(1.3, 1).add(1.5, 0);
  tr.door.add(0.55, 0, true).add(1.3, 1, true).add(2.95, 1, true).add(3.55, 0, true);
  tr.lIn.add(2.62, 0).add(2.95, 1).add(3.55, 1).add(3.7, 0);
  // hands to the wheel: the right takes it to pull in, the left once the door's shut
  tr.rWheel.add(2.12, 0).add(2.55, 1);
  tr.lWheel.add(3.55, 0).add(3.95, 1);
  void d;
  const phases = [
    { name: "reach", start: 0, end: 0.55 }, { name: "open", start: 0.55, end: 1.3 }, { name: "step", start: 1.3, end: 1.85 },
    { name: "sit", start: 1.85, end: 2.95 }, { name: "close", start: 2.95, end: 3.55 }, { name: "grip", start: 3.55, end: 3.95 },
  ];
  return script("in", "door", phases, tr, { at: from.at, yaw: from.yaw });
}

function doorOut(cabin: Cabin, p: Person): BoardScript {
  const s = doorSpots(cabin), hip = cabin.hip, side = cabin.side;
  const tr = seatedTracks(cabin, p);
  const over = cabin.sill + p.ankle + 0.1;
  const exitYaw = 1.3, yawPull = unwrap(s.yawPull, exitYaw), yawEnd = unwrap(s.yawOpen + 0.2, yawPull);
  // (following the door in as it shuts: two steps)
  const mid: [number, number] = [(s.pull[0] + s.open[0]) / 2, (s.pull[1] + s.open[1]) / 2], yawMid = (yawPull + yawEnd) / 2;
  // open it from inside: a push, and it swings on
  tr.lWheel.add(0, 1).add(0.32, 0);
  tr.lIn.add(0.04, 0).add(0.36, 1).add(0.86, 1).add(1.06, 0);
  tr.door.add(0.36, 0, true).add(0.86, 0.55).add(1.3, 1, true).add(2.78, 1, true).add(3.36, 0, true);
  tr.rWheel.add(0, 1).add(0.55, 1).add(0.95, 0);
  // turn, legs out, up out of the seat
  tr.yaw.add(0.8, 0, true).add(1.45, 0.8).add(2.0, exitYaw, true).add(2.72, yawPull, true).add(3.7, yawEnd);
  tr.feet[0].step(0.86, 1.48, plant(p, s.entry[0] + 0.12, s.entry[1] + 0.1, 0.8, 1), over)
    .step(1.98, 2.42, plant(p, s.pull[0], s.pull[1] + 0.05, yawPull, 1))
    .step(3.1, 3.56, plant(p, ...s.open, yawEnd, 1));
  tr.feet[1].step(1.0, 1.3, [hip[0] - 0.04, cabin.feet[1] + p.ankle + 0.02, hip[2] + (cabin.feet[2] - hip[2]) * 0.55])
    .step(1.42, 1.98, plant(p, s.entry[0] - 0.05, s.entry[1] - 0.12, exitYaw, -1), over)
    .step(2.36, 2.82, plant(p, s.pull[0], s.pull[1] + 0.05, yawPull, -1))
    .step(2.84, 3.14, plant(p, mid[0], mid[1], yawMid, -1)).step(3.5, 3.82, plant(p, ...s.open, yawEnd, -1));
  tr.hip.add(1.2, hip, true).add(1.62, [side - 0.06, hip[1] + 0.16, hip[2] + 0.06]).add(2.02, standHip(p, ...s.entry), true);
  tr.hipW.add(1.82, 1).add(2.12, 0);
  tr.duck.add(1.2, 0).add(1.56, 1).add(2.02, 0);
  tr.sit.add(1.15, 1).add(1.95, 0);
  tr.seatedFeet.add(0.85, 1).add(1.4, 0);
  tr.body.add(1.2, s.entry, true).add(2.05, s.entry, true).add(2.72, s.pull, true).add(3.75, s.open, true);
  // shut it from outside with the right hand
  tr.rOut.add(2.46, 0).add(2.76, 1).add(3.36, 1).add(3.58, 0);
  const phases = [
    { name: "open", start: 0, end: 0.9 }, { name: "legs", start: 0.9, end: 1.45 }, { name: "stand", start: 1.45, end: 2.05 },
    { name: "step", start: 2.05, end: 2.78 }, { name: "close", start: 2.78, end: 3.36 }, { name: "free", start: 3.36, end: 3.88 },
  ];
  return script("out", "door", phases, tr, { at: [s.open[0], 0, s.open[1]], yaw: yawEnd });
}

function climbIn(cabin: Cabin, p: Person, from: Start): BoardScript {
  const hip = cabin.hip, side = cabin.side;
  const entry: [number, number] = [side + 0.32, hip[2] + 0.1], yawEntry = -0.55;
  const yaw0 = unwrap(from.yaw, yawEntry);
  const tr = tracks(from.at, yaw0, standHip(p, from.at[0], from.at[2]), startFeet(p, from));
  const [seatL, seatR] = seatedFeet(cabin, p);
  const over = cabin.sill + p.ankle + 0.1;
  tr.body.add(0.45, entry, true);
  tr.yaw.add(0.45, yawEntry, true).add(1.2, -0.12).add(1.5, 0);
  tr.feet[0].step(0.04, 0.3, plant(p, entry[0] + 0.06, entry[1] - 0.05, yawEntry, 1)).step(1.15, 1.65, seatL, over);
  tr.feet[1].step(0.16, 0.42, plant(p, ...entry, yawEntry, -1))
    .step(0.45, 0.92, [hip[0] - 0.04, cabin.feet[1] + p.ankle + 0.02, hip[2] + (cabin.feet[2] - hip[2]) * 0.55], over).step(1.5, 1.78, seatR);
  tr.hip.add(0.6, standHip(p, ...entry)).add(1.0, [side - 0.04, hip[1] + 0.14, hip[2] + 0.04]).add(1.42, hip, true);
  tr.hipW.add(0.6, 0).add(0.88, 1);
  tr.duck.add(0.65, 0).add(1.0, 0.55).add(1.45, 0);
  tr.sit.add(0.66, 0).add(1.4, 1);
  tr.seatedFeet.add(1.3, 0).add(1.78, 1);
  tr.rWheel.add(0.95, 0).add(1.35, 1);
  tr.lWheel.add(1.4, 0).add(1.85, 1);
  const phases = [{ name: "step", start: 0, end: 0.6 }, { name: "sit", start: 0.6, end: 1.45 }, { name: "grip", start: 1.45, end: 1.9 }];
  return script("in", "climb", phases, tr, { at: from.at, yaw: from.yaw });
}

function climbOut(cabin: Cabin, p: Person): BoardScript {
  const hip = cabin.hip, side = cabin.side;
  const entry: [number, number] = [side + 0.32, hip[2] + 0.1], away: [number, number] = [side + 0.72, hip[2] - 0.25];
  const tr = seatedTracks(cabin, p);
  const over = cabin.sill + p.ankle + 0.1;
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
  tr.seatedFeet.add(0.25, 1).add(0.75, 0);
  tr.body.add(0.6, entry, true).add(1.4, entry, true).add(1.95, away, true);
  const phases = [{ name: "legs", start: 0, end: 0.85 }, { name: "stand", start: 0.85, end: 1.4 }, { name: "step", start: 1.4, end: 2.0 }];
  return script("out", "climb", phases, tr, { at: [away[0], 0, away[1]], yaw: endYaw });
}

function straddleIn(cabin: Cabin, p: Person, from: Start): BoardScript {
  const hip = cabin.hip, side = cabin.side;
  const mount: [number, number] = [side + 0.3, hip[2] + 0.05], yawMount = -0.18;
  const yaw0 = unwrap(from.yaw, yawMount);
  const tr = tracks(from.at, yaw0, standHip(p, from.at[0], from.at[2]), startFeet(p, from));
  const [restL, restR] = seatedFeet(cabin, p);
  tr.body.add(0.42, mount, true);
  tr.yaw.add(0.42, yawMount, true).add(1.2, 0);
  tr.feet[0].step(0.04, 0.3, plant(p, mount[0] + 0.02, mount[1], yawMount, 1)).step(1.18, 1.55, restL, restL[1] + 0.08);
  // the right leg swings up and over the seat
  tr.feet[1].step(0.14, 0.4, plant(p, ...mount, yawMount, -1)).step(0.52, 1.18, restR, hip[1] + 0.2);
  tr.hip.add(0.6, standHip(p, ...mount)).add(1.08, [hip[0] + (side - hip[0]) * 0.35, hip[1] + 0.12, hip[2]]).add(1.42, hip, true);
  tr.hipW.add(0.6, 0).add(0.85, 1);
  tr.duck.add(0.55, 0).add(0.95, 0.3).add(1.4, 0);
  tr.sit.add(0.7, 0).add(1.35, 1);
  tr.seatedFeet.add(1.2, 0).add(1.55, 1);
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
  tr.seatedFeet.add(0.15, 1).add(0.5, 0);
  tr.yaw.add(0.5, 0, true).add(1.1, -0.1, true).add(1.8, 0.9);
  tr.lWheel.add(0, 1).add(1.05, 1).add(1.35, 0);
  tr.body.add(0.4, mount, true).add(1.35, mount, true).add(1.82, away, true);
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

/** Taking a car: the door's open this far into getting in (`doorIn`), and the driver is pulled out for this long, s. */
export const JACK = { open: 1.3, pull: 1.35 };

/**
 * Pulled out of the driver's seat by someone at the open door: hands torn off the wheel, hauled
 * round and up out of the seat (legs over the sill, ducking under the frame), then sent stumbling
 * out and away from the car, off balance. (Where it ends, the body is let go to its physics: it
 * staggers on or falls.) Cars only; anything else, the ordinary getting out.
 */
export function pulledOutScript(cabin: Cabin, p: Person): BoardScript {
  if (cabin.style !== "door" || !cabin.door) return boardingScript(cabin, "out", p);
  const s = doorSpots(cabin), hip = cabin.hip, side = cabin.side;
  const tr = seatedTracks(cabin, p);
  const over = cabin.sill + p.ankle + 0.1;
  const exitYaw = 1.35, landYaw = 1.8;
  const land: [number, number] = [side + 1.35, hip[2] - 0.05];
  const mid: [number, number] = [(s.entry[0] + land[0]) / 2, (s.entry[1] + land[1]) / 2 + 0.05];
  // torn off the wheel
  tr.lWheel.add(0, 1).add(0.18, 0);
  tr.rWheel.add(0, 1).add(0.14, 0);
  // hauled round to the door and up out of the seat, then thrown on out past it
  tr.yaw.add(0.06, 0, true).add(0.45, 0.85).add(0.8, exitYaw).add(1.45, landYaw);
  tr.hip.add(0.08, hip, true).add(0.42, [side - 0.06, hip[1] + 0.14, hip[2] + 0.06]).add(0.78, standHip(p, ...s.entry), true);
  tr.hipW.add(0.58, 1).add(0.82, 0);
  tr.sit.add(0.1, 1).add(0.66, 0);
  tr.seatedFeet.add(0.08, 1).add(0.36, 0);
  tr.duck.add(0.1, 0).add(0.38, 1).add(0.8, 0.25).add(1.15, 0.5).add(1.5, 0.35);
  tr.body.add(0.42, s.entry, true).add(0.82, s.entry).add(1.12, mid).add(1.5, land, true);
  tr.feet[0].step(0.2, 0.56, plant(p, s.entry[0] + 0.12, s.entry[1] + 0.1, 0.8, 1), over)
    .step(0.9, 1.14, plant(p, ...mid, exitYaw + 0.2, 1))
    .step(1.3, 1.5, plant(p, ...land, landYaw, 1, 0, 0.05));
  tr.feet[1].step(0.22, 0.4, [hip[0] - 0.04, cabin.feet[1] + p.ankle + 0.02, hip[2] + (cabin.feet[2] - hip[2]) * 0.55])
    .step(0.42, 0.8, plant(p, s.entry[0] - 0.05, s.entry[1] - 0.12, exitYaw, -1), over)
    .step(1.08, 1.34, plant(p, ...land, landYaw, -1, 0, -0.1));
  const phases = [{ name: "grabbed", start: 0, end: 0.3 }, { name: "hauled", start: 0.3, end: 0.85 }, { name: "thrown", start: 0.85, end: 1.5 }];
  return script("out", "door", phases, tr, { at: [land[0], 0, land[1]], yaw: landYaw });
}

/**
 * Taking a car from its driver: getting in by the door (as `boardingScript`), with a pause once the
 * door's open (`JACK.open`): "pull", `JACK.pull` s, the left hand holding the door, the body turned
 * to the opening, the right hand reaching in for the driver (`hands.rGrab`; where they are, the
 * caller says: they're being pulled out meanwhile, `pulledOutScript`) and letting go as they're sent
 * on out. Then in as ever: step in, sit, shut the door, hands to the wheel. Not a car: just getting in.
 */
export function jackScript(cabin: Cabin, p: Person, from: Start): BoardScript {
  const base = boardingScript(cabin, "in", p, from);
  if (base.style !== "door" || !cabin.door) return base;
  const T0 = JACK.open, P = JACK.pull, total = base.total + P;
  const phases: BoardPhase[] = [];
  for (const ph of base.phases) {
    if (ph.end <= T0 + 1e-9) phases.push({ ...ph });
    else {
      if (!phases.some(q => q.name === "pull")) phases.push({ name: "pull", start: T0, end: T0 + P });
      phases.push({ name: ph.name, start: Math.max(ph.start, T0) + P, end: ph.end + P });
    }
  }
  const sp = doorSpots(cabin), turn = THREE.MathUtils.clamp(unwrap(face(sp.back[0], sp.back[1], sp.entry[0], sp.entry[1]), sp.yawBack) - sp.yawBack, -0.6, 0.6);
  return {
    way: "in", style: base.style, total, phases, outside: base.outside,
    sample(t: number, out = newSample()): BoardSample {
      const time = THREE.MathUtils.clamp(t, 0, total);
      let s: BoardSample;
      if (time < T0) s = base.sample(time, out);
      else if (time < T0 + P) {
        s = base.sample(T0, out);
        const u = (time - T0) / P;
        s.phase = "pull";
        // (reaching in, holding on while they come, letting go as they're thrown on out)
        s.hands.rGrab = u < 0.7 ? ease(u / 0.2) : 1 - ease((u - 0.7) / 0.16);
        s.yaw += turn * ease(u / 0.25) * (1 - ease((u - 0.78) / 0.22));
      } else s = base.sample(time - P, out);
      if (t >= total) s.phase = "done";
      return s;
    },
  };
}
