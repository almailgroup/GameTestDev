/**
 * Moving with weight: how a body speeds up, slows down, turns and leans. Pure maths (no three.js, no
 * physics engine), so it can be tested and tuned on its own.
 *
 * The feel aimed for is the weighty third-person movement of big open-world games: you respond at
 * once, but a body has momentum. Speeding up and stopping take a moment, heavier people take longer,
 * a sprint turns wide, and the body leans into turns and into speeding up.
 *
 * Directions are on the ground plane: x and z in world space. Heading 0 faces +z, like the models.
 */

export type Gait = "idle" | "walk" | "jog" | "sprint";

/** How fast (m/s) this body covers ground in each gait's animation, so feet don't slide. */
export interface GaitSpeeds { walk: number; jog: number; sprint: number }

export interface BodyFeel {
  /** kg */
  mass: number;
  /** build, -1 thin … 1 heavy (heavy people are a little slower) */
  weight: number;
}

export interface Tuning {
  /** m/s² speeding up on the ground, for a 75 kg body */
  accel: number;
  /** m/s² slowing down on the ground, for a 75 kg body */
  decel: number;
  /** share of ground control kept in the air */
  airControl: number;
  /** rad/s turning at walking pace, and at a full sprint */
  turnWalk: number;
  turnSprint: number;
  /** how far the body leans for its acceleration (1 = like a free pendulum) */
  lean: number;
  /** largest lean, radians */
  maxLean: number;
  /** how high a 75 kg body jumps, metres */
  jumpHeight: number;
  /**
   * Each gait's speed as a share of its animation's own pace (1 = exactly the speed its planted
   * foot moves). The animation plays at the same share, so feet still don't slide.
   */
  walkPace: number;
  jogPace: number;
  sprintPace: number;
}

export const TUNING: Tuning = {
  accel: 6,
  decel: 12,
  airControl: 0.25,
  turnWalk: 11,
  turnSprint: 4.2,
  lean: 0.55,
  maxLean: 0.24,
  jumpHeight: 0.5,
  walkPace: 1,
  jogPace: 0.72,
  sprintPace: 0.85,
};

/** The game speeds of the gaits: each animation's own pace, times its share in the tuning. */
export function gaitSpeeds(natural: GaitSpeeds, t: Tuning = TUNING): GaitSpeeds {
  return { walk: natural.walk * t.walkPace, jog: natural.jog * t.jogPace, sprint: natural.sprint * t.sprintPace };
}

export interface MoveState {
  /** velocity on the ground plane, m/s */
  vx: number;
  vz: number;
  /** which way the body faces, radians */
  heading: number;
  /** lean forward (+) and to the body's left (+), radians, smoothed */
  leanFwd: number;
  leanSide: number;
}

export const newMoveState = (heading = 0): MoveState => ({ vx: 0, vz: 0, heading, leanFwd: 0, leanSide: 0 });

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** How much quicker (>1) or slower (<1) than an average 75 kg body this one changes speed. */
export function agility(mass: number): number {
  return clamp(Math.sqrt(75 / mass), 0.78, 1.22);
}

/**
 * The speed a body wants for this stick or keys: `amount` is how far the stick is pushed (0 … 1).
 * Keys are a full push; holding walk caps it at a walk, sprint asks for a sprint.
 */
export function wantedSpeed(amount: number, mode: "walk" | "run" | "sprint" | "dash", gaits: GaitSpeeds, body: BodyFeel): number {
  if (amount < 0.05) return 0;
  const heavy = 1 - 0.1 * Math.max(0, body.weight);
  let speed: number;
  if (mode === "sprint" || mode === "dash") speed = gaits.sprint;
  else if (mode === "walk") speed = gaits.walk * clamp(amount / 0.5, 0.4, 1);
  // a stick pushed halfway walks; further jogs
  else speed = amount < 0.6 ? gaits.walk * clamp(amount / 0.5, 0.4, 1) : gaits.walk + (gaits.jog - gaits.walk) * clamp((amount - 0.6) / 0.3, 0, 1);
  return speed * heavy;
}

/**
 * One step of moving: velocity goes towards (wantX, wantZ) as fast as the body can change it, and
 * the body turns towards where it's asked to go. Returns the acceleration used (for leaning).
 */
export function moveStep(
  s: MoveState, wantX: number, wantZ: number, dt: number, body: BodyFeel, gaits: GaitSpeeds,
  grounded: boolean, t: Tuning = TUNING,
): { ax: number; az: number } {
  const k = agility(body.mass);
  const speed = Math.hypot(s.vx, s.vz);
  const wantSpeed = Math.hypot(wantX, wantZ);
  // speeding up (or turning) uses accel; asking for less speed than you have uses decel
  const along = speed > 1e-4 ? (wantX * s.vx + wantZ * s.vz) / speed : 0;
  const rate = (along >= speed - 1e-6 && wantSpeed > 0 ? t.accel : t.decel) * k * (grounded ? 1 : t.airControl);
  const dx = wantX - s.vx, dz = wantZ - s.vz;
  const dv = Math.hypot(dx, dz);
  const step = Math.min(dv, rate * dt);
  const ax = dv > 1e-6 ? (dx / dv) * step / dt : 0;
  const az = dv > 1e-6 ? (dz / dv) * step / dt : 0;
  s.vx += ax * dt;
  s.vz += az * dt;

  // face where we're asked to go; slower to turn the faster we're going
  if (wantSpeed > 0.05 && grounded) {
    const sprintiness = clamp((speed - gaits.jog) / Math.max(0.1, gaits.sprint - gaits.jog), 0, 1);
    const turn = (t.turnWalk + (t.turnSprint - t.turnWalk) * sprintiness) * k;
    const d = wrap(Math.atan2(wantX, wantZ) - s.heading);
    s.heading = wrap(s.heading + Math.sign(d) * Math.min(Math.abs(d), turn * dt));
  }
  return { ax, az };
}

/**
 * Lean into the acceleration, like a body keeping its balance: forward when speeding up, back when
 * stopping, into a turn. Plus a little forward lean that grows with speed.
 */
export function leanStep(s: MoveState, ax: number, az: number, dt: number, gaits: GaitSpeeds, g: number, t: Tuning = TUNING): void {
  // the acceleration in the body's own frame: forward is (sin h, cos h), left is (cos h, -sin h)
  const sin = Math.sin(s.heading), cos = Math.cos(s.heading);
  const fwd = ax * sin + az * cos;
  const left = ax * cos - az * sin;
  const speed = Math.hypot(s.vx, s.vz);
  const wantFwd = clamp(Math.atan(fwd / g) * t.lean + 0.06 * clamp(speed / gaits.sprint, 0, 1), -t.maxLean, t.maxLean);
  const wantSide = clamp(Math.atan(left / g) * t.lean, -t.maxLean, t.maxLean);
  const f = 1 - Math.exp(-dt / 0.14);
  s.leanFwd += (wantFwd - s.leanFwd) * f;
  s.leanSide += (wantSide - s.leanSide) * f;
}

/** The upward speed that lifts this body `t.jumpHeight` (heavier bodies jump a little lower). */
export function jumpSpeed(mass: number, g: number, t: Tuning = TUNING): number {
  const h = t.jumpHeight * clamp(Math.pow(75 / mass, 0.35), 0.8, 1.15);
  return Math.sqrt(2 * g * h);
}

/**
 * Which animation suits this speed, keeping the current one near the boundaries so it doesn't
 * flicker between two.
 */
export function gaitFor(speed: number, gaits: GaitSpeeds, current: Gait, jog = true): Gait {
  const hold = 0.15;
  const toWalk = 0.12;
  // without a jog, walking turns straight into running halfway between the two speeds
  const walkJog = jog ? (gaits.walk + gaits.jog) / 2 : (gaits.walk + gaits.sprint) / 2;
  const jogSprint = jog ? (gaits.jog + gaits.sprint) / 2 : walkJog;
  const band = (g: Gait) => (g === "idle" ? 0 : g === "walk" ? 1 : g === "jog" ? 2 : 3);
  const raw: Gait = speed < toWalk ? "idle" : speed < walkJog ? "walk" : speed < jogSprint ? "jog" : "sprint";
  if (!jog && current === "jog") return raw;
  if (raw === current) return raw;
  const edges = [toWalk, walkJog, jogSprint];
  const a = band(raw), b = band(current);
  // the edge between the two bands: only switch once clearly past it
  const edge = edges[Math.min(a, b)]!;
  const next = jog ? Math.abs(a - b) === 1 : Math.abs(a - b) === 1 || (Math.min(a, b) === 1 && Math.max(a, b) === 3);
  if (Math.abs(speed - edge) < (a === 0 || b === 0 ? 0.05 : hold) && next) return current;
  return raw;
}

/**
 * How fast to play a gait's animation so its feet keep pace with the ground: `natural` is how fast
 * each animation moves at normal speed.
 */
export function playRate(speed: number, gait: Gait, natural: GaitSpeeds): number {
  if (gait === "idle") return 1;
  return clamp(speed / natural[gait], 0.4, 1.8);
}
