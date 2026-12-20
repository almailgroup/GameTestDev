/**
 * A vehicle's suspension, as numbers: the springs, bump stops, dampers, anti-roll bars and tyres of
 * each axle, worked out from real-world data (ride frequencies, damping ratios, travel, roll
 * gradient; see docs/suspension.md for where each number comes from), and the forces they make.
 * No physics engine in here: Vehicle.ts asks it, every step, what force each wheel's suspension
 * pushes with and how stiff and how damped it is just there, and hands that to Jolt (which then
 * solves it implicitly: stable at any stiffness). Tested on its own, and drawn by the report.
 *
 * Two travels are counted here, both up from the wheel hanging at full droop:
 * - `x`, the suspension's own compression (the spring, the damper and the bump stop see this);
 * - `X`, the compression Jolt sees: the suspension's plus the tyre's squash (its wheel is rigid, so
 *   the tyre's give is folded into its spring, in series, as a real tyre's is).
 */

/** What an axle's suspension is (the real-world inputs). Lengths m, rates N/m, damping as ratios of critical. */
export interface AxleData {
  /** coil springs, leaf springs (stiffer, progressive, with friction between the leaves), long-travel coilovers (dual-rate, position-sensitive damping), or air springs (progressive: the bag's pressure rises as it's squashed) */
  kind: "coil" | "leaf" | "coilover" | "air";
  /** the ride frequency it's tuned to: the body bouncing on this axle's springs and tyres, Hz */
  hz: number;
  /** a real one's unsprung mass per corner (wheel, tyre, brake, half the arms and the axle), kg: for the real wheel rate */
  unsprung: number;
  /** wheel travel from standing to full droop (the top-out stop), and from standing to touching the bump stop, m */
  droop: number;
  bump: number;
  /** the bump stop: how far it squashes, m, and how hard it pushes fully squashed (× the corner's static load) */
  stop: number;
  stopForce: number;
  /** a progressive spring: its rate at the end of its travel over its rate standing (1 linear), the second stage coming in this far into the bump travel, m */
  rise: number;
  riseAt: number;
  /** the damper at low speed (body motions): damping ratios in bump and rebound; the knee (m/s) past which its slope falls to `digress` of that (digressive valving) */
  bumpZeta: number;
  reboundZeta: number;
  knee: number;
  digress: number;
  /** position-sensitive damping: × this much bump damping in the last quarter of the bump travel (bypass shocks; 1 none) */
  bypass: number;
  /** Coulomb friction (between a leaf spring's leaves), × the corner's static load */
  friction: number;
  /**
   * how far apart its springs are, as a share of its track: 1 on independent suspension (the rates
   * are at the wheel); less on a live axle, whose springs sit inboard under the frame (they resist
   * roll by the square of that: a beam axle rolls more on the same springs)
   */
  springBase: number;
  /** the roll centre's height (where its tyres' sideways forces reach the body), m */
  rc: number;
  /**
   * its anti-dive (front) or anti-lift and anti-squat (back): the share of the pitch its tyres'
   * braking and driving forces would make that its geometry takes straight into the body instead
   * (0 none … 1 all; road cars about 0.1–0.5). Those forces reach the body at this share of the
   * centre of mass's height.
   */
  anti: number;
  /** the tyre: its vertical rate, N/m, and how far it squashes before the rim takes it, m */
  tyre: number;
  tyreTravel: number;
}

/** An axle's suspension worked out for one vehicle (its weight on it, its track). */
export interface Axle extends AxleData {
  /** share of the vehicle's weight on this axle, and the mass over each of its wheels (all of it: the game's body carries the unsprung mass too), kg */
  share: number;
  corner: number;
  /** a wheel's static load, N (at `G`) */
  load: number;
  /** the track (between its wheels' centres), m */
  track: number;
  /** the ride rate (spring and tyre in series) that gives `hz`, N/m; the spring's rate at the wheel standing, N/m */
  ride: number;
  spring: number;
  /** the real car's wheel rate (only its sprung mass on it), N/m: for comparing with published rates */
  realSpring: number;
  /** the spring's push at full droop (its preload), N; a soft tender spring takes the first part of the droop when that's small */
  preload: number;
  tender: number;
  /** critical damping, N·s/m */
  critical: number;
  /** the anti-roll bar's rate at the wheel, N/m (force at each wheel per metre one is up on the other) */
  bar: number;
  /** what couples one wheel to the other across the axle, N/m: the bar, less what inboard springs on a live axle don't resist (negative then) */
  coupling: number;
  /** Jolt's travel `X` standing and at the hard stop, m; and its suspension lengths: shortest, longest, standing */
  X0: number;
  Xhard: number;
  min: number;
  max: number;
  rest: number;
}

/** the gravity the springs are designed for, m/s² (in another, the vehicle just sits higher or lower on them) */
export const G = 9.81;
/** the shortest suspension length Jolt is given, m (the hard stop: everything else is measured from it) */
export const MIN_LENGTH = 0.05;
/** a tyre past its travel: the rim's rate, × the tyre's */
const RIM = 8;
/** a quarter of the bump travel: where position-sensitive damping comes in */
const BYPASS_ZONE = 0.25;
/** the speed a leaf spring's friction takes to build, m/s */
const STICK = 0.02;

/**
 * Work out an axle: the spring rate from the ride frequency (in series with the tyre), the preload
 * that holds the car up with `droop` of travel below it, the damping from the ratios, and Jolt's
 * lengths. `share` of `mass` is on this axle.
 */
export function axle(d: AxleData, mass: number, share: number, track: number): Axle {
  const corner = (mass * share) / 2, load = corner * G, w = 2 * Math.PI * d.hz;
  const ride = corner * w * w;
  // (spring and tyre in series make the ride rate)
  const spring = (ride * d.tyre) / (d.tyre - ride);
  // (a real one's spring carries only the sprung mass: the same frequency from a softer spring)
  const realRide = (corner - d.unsprung) * w * w, realSpring = (realRide * d.tyre) / (d.tyre - realRide);
  let preload = load - spring * d.droop, tender = 0;
  // (a long droop on a soft spring would leave it loose: a tender spring keeps it seated, as on a dual-rate coilover)
  if (preload < 0.1 * load) { preload = 0.1 * load; tender = 0.25; }
  const a: Axle = {
    ...d, share, corner, load, track, ride, spring, realSpring, preload, tender, critical: 2 * Math.sqrt(ride * corner), bar: 0, coupling: 0,
    X0: 0, Xhard: 0, min: MIN_LENGTH, max: 0, rest: 0,
  };
  a.preload = springForce(a, 0).f;
  setBar(a, 0);
  a.X0 = compressionFor(a, load);
  // (the hard stop: the bump stop squashed a little past fully, the tyre with it)
  const xEnd = d.droop + d.bump + d.stop * 1.15;
  a.Xhard = xEnd + tyreSquash(a, springForce(a, xEnd).f);
  a.max = MIN_LENGTH + a.Xhard;
  a.rest = a.max - a.X0;
  return a;
}

/** smooth ramp: 0 below -w/2, x above w/2, a parabola between (and its slope) */
function ramp(x: number, w: number): [number, number] {
  if (x <= -w / 2) return [0, 0];
  if (x >= w / 2) return [x, 1];
  const u = x + w / 2;
  return [(u * u) / (2 * w), u / w];
}

/**
 * The suspension's own push at compression `x` (m up from full droop): the spring (with its tender
 * stage and its progressive second stage) and the bump stop. `f` N and its slope `k` N/m.
 */
export function springForce(a: Axle, x: number): { f: number; k: number } {
  // the main spring, through the static load at `droop`
  let f = a.load + a.spring * (x - a.droop), k = a.spring;
  if (a.tender > 0) {
    // (the tender spring alone near full droop, until the main one takes over: a smooth max of the two)
    const ft = 0.1 * a.load + a.spring * a.tender * x, kt = a.spring * a.tender, w = 0.3 * a.load, d = f - ft;
    if (d <= -w) { f = ft; k = kt; }
    else if (d < w) { f = (f + ft) / 2 + w / 4 + (d * d) / (4 * w); k = (k + kt) / 2 + (d * (k - kt)) / (2 * w); }
  }
  // a second stage (leaf: the helper leaves; coilover: past the crossover)
  const [r, dr] = ramp(x - a.droop - a.riseAt, 0.04);
  f += a.spring * (a.rise - 1) * r;
  k += a.spring * (a.rise - 1) * dr;
  // the bump stop: soft as it touches, stiffening fast (microcellular foam), to `stopForce` × the load fully squashed
  const d = x - a.droop - a.bump;
  if (d > 0) {
    const u = d / a.stop, A = a.stopForce * a.load;
    f += (A * (u + 3 * u * u * u)) / 4;
    k += (A * (1 + 9 * u * u)) / (4 * a.stop);
  }
  return { f, k };
}

/** How far the tyre squashes under `f` N (the rim takes over past its travel), m. */
export function tyreSquash(a: Axle, f: number): number {
  if (f <= 0) return 0;
  const fb = a.tyre * a.tyreTravel;
  return f <= fb ? f / a.tyre : a.tyreTravel + (f - fb) / (a.tyre * RIM);
}

/** The tyre's push squashed by `d` m, N. */
export function tyreForce(a: Axle, d: number): number {
  if (d <= 0) return 0;
  return d <= a.tyreTravel ? a.tyre * d : a.tyre * a.tyreTravel + (d - a.tyreTravel) * a.tyre * RIM;
}

function tyreRate(a: Axle, f: number): number {
  return f <= a.tyre * a.tyreTravel ? a.tyre : a.tyre * RIM;
}

/** Jolt's travel `X` at which the corner pushes with `f` N (no roll bar), m. */
export function compressionFor(a: Axle, f: number): number {
  if (f <= springForce(a, 0).f) return tyreSquash(a, f);
  let lo = 0, hi = a.droop + a.bump + a.stop * 2;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (springForce(a, m).f < f) lo = m; else hi = m;
  }
  const x = (lo + hi) / 2;
  return x + tyreSquash(a, f);
}

/** A corner's state, as `corner` works it out. */
export interface CornerState {
  /** the suspension's compression (from full droop), m */
  x: number;
  /** the push on the ground, N, and its slope over Jolt's travel `X`, N/m */
  f: number;
  k: number;
  /** how much of a change in `X` is the suspension's (the rest is the tyre's) */
  share: number;
}

/**
 * One corner at Jolt's travel `X`: the suspension and the tyre in series, and the anti-roll bar
 * pushing by how far this wheel is up on the other one (`other`: its suspension compression; 0 if
 * it's in the air, hanging at full droop). `x` is a first guess (the last step's).
 */
export function corner(a: Axle, X: number, other: number, guess: number, out: CornerState): CornerState {
  const kb = a.coupling;
  const push = (x: number) => { const s = springForce(a, x); return { f: s.f + kb * (x - other), k: s.k + kb }; };
  out.share = 0;
  if (X <= 0) { out.x = 0; out.f = 0; out.k = a.tyre; return out; }
  // on its top-out stop: only the tyre squashes until the tyre pushes harder than the spring's preload
  const top = push(0).f;
  if (X <= tyreSquash(a, top)) {
    const f = tyreForce(a, X);
    out.x = 0; out.f = f; out.k = tyreRate(a, f); return out;
  }
  // otherwise: x + tyreSquash(push(x)) = X (one root: both sides only rise), Newton's method kept inside a bracket
  const h = (x: number) => { const p = push(x); return x + tyreSquash(a, Math.max(0, p.f)) - X; };
  let lo = 0, hi = X;
  if (h(hi) < 0) { out.x = X; out.f = 0; out.k = 100; return out; }
  let x = Math.min(hi, Math.max(lo, guess));
  for (let i = 0; i < 24; i++) {
    const p = push(x), g = x + tyreSquash(a, Math.max(0, p.f)) - X;
    if (Math.abs(g) < 1e-7) break;
    if (g > 0) hi = x; else lo = x;
    const slope = 1 + (p.f > 0 ? p.k / tyreRate(a, p.f) : 0);
    let next = x - g / slope;
    if (!(next > lo && next < hi)) next = (lo + hi) / 2;
    x = next;
  }
  const p = push(x), f = Math.max(0, p.f), kt = tyreRate(a, f);
  out.x = x;
  out.f = f;
  out.share = f > 0 ? 1 / (1 + p.k / kt) : 1;
  out.k = f > 0 ? p.k * out.share : 100;
  return out;
}

/**
 * The damper's force at suspension speed `v` (m/s, + compressing): digressive, rebound stiffer than
 * bump, harder deep in the bump travel where it has bypass zones, and a leaf spring's friction.
 * `x` is the suspension's compression (from full droop). N, + pushing the body up.
 */
export function damperForce(a: Axle, v: number, x = a.droop): number {
  const bumpSide = v >= 0, c = (bumpSide ? a.bumpZeta : a.reboundZeta) * a.critical, s = Math.abs(v);
  let f = s <= a.knee ? c * s : c * a.knee + c * a.digress * (s - a.knee);
  if (bumpSide && a.bypass > 1) {
    const zone = a.droop + a.bump * (1 - BYPASS_ZONE), deep = Math.max(0, Math.min(1, (x - zone) / (a.bump * BYPASS_ZONE)));
    f *= 1 + (a.bypass - 1) * deep * deep * (3 - 2 * deep);
  }
  f = bumpSide ? f : -f;
  return f + a.friction * a.load * Math.tanh(v / STICK);
}

/** The damper's slope at standstill (the mean of bump and rebound, and the friction's), N·s/m. */
export function damperSlope0(a: Axle): number {
  return ((a.bumpZeta + a.reboundZeta) / 2) * a.critical + (a.friction * a.load) / STICK;
}

/** a tyre's own damping, N·s/m per kg over it */
export const TYRE_DAMPING = 0.4;

// ---- roll ------------------------------------------------------------------------------------

/**
 * Body roll per g, deg/g, from an axle pair's rates (springs, bars and tyres) and the centre of
 * mass's height over the roll axis (`arm`, m), for `mass` kg: a moment of m·g·arm per g turns the
 * body, less what its own weight leaning helps it over (OptimumG / Milliken).
 */
export function rollGradient(front: Axle, rear: Axle, mass: number, arm: number, gravity = 9.81): number {
  const K = rollStiffness(front) + rollStiffness(rear), m = mass * gravity * arm;
  return (m / (K - m)) * (180 / Math.PI);
}

/** An axle's roll stiffness, N·m/rad: springs and bar, in series with the tyres. */
export function rollStiffness(a: Axle): number {
  const t2 = (a.track * a.track) / 2, susp = (a.spring + 2 * a.coupling) * t2, tyre = a.tyre * t2;
  return (susp * tyre) / (susp + tyre);
}

/**
 * Set the anti-roll bars for a wanted roll gradient (deg/g), `front` of the roll stiffness at the
 * front (OptimumG's "magic number": a little more than the front's share of the weight, for a
 * steady understeer). A bar can't push the wrong way: when an axle's springs alone are already
 * stiffer than its share, it gets no bar and the other axle's bar keeps the share, so it rolls a
 * little less than wanted. Returns the roll gradient it ends up with, deg/g.
 */
export function setBars(front: Axle, rear: Axle, mass: number, arm: number, gradient: number, frontShare: number, gravity = G): number {
  const m = mass * gravity * arm;
  let K = m + m / (gradient * Math.PI / 180);
  const springsOnly = (a: Axle) => { const b = a.bar; setBar(a, 0); const k = rollStiffness(a); setBar(a, b); return k; };
  // (an axle stiffer on its springs than its share sets the total)
  K = Math.max(K, springsOnly(front) / frontShare, springsOnly(rear) / (1 - frontShare));
  for (const [a, want] of [[front, K * frontShare], [rear, K * (1 - frontShare)]] as const) {
    const t2 = (a.track * a.track) / 2, tyre = a.tyre * t2;
    const susp = (want * tyre) / Math.max(1, tyre - want);
    setBar(a, Math.max(0, (susp / t2 - a.spring * a.springBase ** 2) / 2));
  }
  return rollGradient(front, rear, mass, arm, gravity);
}

/** Give an axle an anti-roll bar (N/m at the wheel). */
export function setBar(a: Axle, bar: number): void {
  a.bar = bar;
  a.coupling = bar - (a.spring * (1 - a.springBase ** 2)) / 2;
}

/** The roll axis's height under the centre of mass, m: between the axles' roll centres, by where it is along. */
export function rollAxisHeight(front: Axle, rear: Axle): number {
  // (the centre of mass is nearer the axle carrying more)
  return rear.rc + (front.rc - rear.rc) * front.share;
}
