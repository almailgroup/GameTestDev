import { AIRLINER } from "./airliner";
import type { FlightModel } from "./FlightModel";
import { wrap, type FlightLaw, type Stick } from "./law";

/**
 * The autopilot: keeps a height, a heading and a speed, or flies the last miles to a runway, lands and stops. It asks the
 * law (law.ts) for a climb and a bank as a pilot asks with the stick, and has the thrust levers, so whatever it can do the
 * player can. The tests fly with it too: take-off, circuit, approach, landing.
 */
const D = Math.PI / 180, G = 9.80665;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

/** a runway to land on: its threshold (the start of it), its height, the way it goes (rad), how long and wide (m) */
export interface Strip { name: string; x: number; z: number; y: number; yaw: number; length: number; width: number }
/** flown round for another go: how high over the runway, how far to its side, and how far out before it turns in again (m) */
const ROUND = { up: 600, aside: 4600, out: 12500 } as const;
/** the glide path: how steep, and how far in from the threshold it meets the ground, m */
export const GLIDE = 3 * D, AIM = 330;
/** Where a point is against a runway: metres before its aim point (− past it), to the right of its middle, and over the glide path. */
export function onto(r: Strip, x: number, y: number, z: number, out = { out: 0, right: 0, over: 0, along: 0 }): { out: number; right: number; over: number; along: number } {
  const ux = Math.sin(r.yaw), uz = Math.cos(r.yaw), dx = x - r.x, dz = z - r.z;
  out.along = dx * ux + dz * uz; out.out = AIM - out.along; out.right = -(dx * uz - dz * ux); out.over = y - r.y - Math.max(0, out.out) * Math.tan(GLIDE);
  return out;
}
/** How it stands to the runway it's coming in to, as the needles of a landing cross show it: to the right of its line, over its slope (rad); m to go */
export interface Cue { right: number; over: number; out: number; name: string }
/** as far as the needles go to either side (rad) */
export const FULL = { right: 1.6 * D, over: 0.8 * D } as const;
/** The cross for this runway, from (x, y, z) going `track`: or null, when it isn't lined up with it, more or less. `shown`: it's up already, and stays a little longer. */
export function cueFor(r: Strip, x: number, y: number, z: number, track: number, shown: boolean, to: Cue): Cue | null {
  const o = onto(r, x, y, z, Q), k = shown ? 1.3 : 1, d = Math.max(200, o.out);
  if (o.out < -60 || o.out > 17000 * k || Math.abs(o.right) > (150 + d * 0.16) * k || Math.abs(wrap(track - r.yaw)) > 32 * D * k || o.over > (150 + d * 0.05) * k) return null;
  to.right = Math.atan2(o.right, d + 2500); to.over = Math.atan2(y - r.y, d) - GLIDE; to.out = o.out; to.name = r.name; return to;
}
const Q = { out: 0, right: 0, over: 0, along: 0 };
/** The speed to come in at (the needle's, m/s), and to lift the nose at taking off, for its weight and flaps. */
export function approachSpeed(m: FlightModel): number { return m.stallSpeed() * 1.3; }
export function rotateSpeed(m: FlightModel): number { return m.stallSpeed() * 1.14; }

/** the flap lever's place to take off with */
export const takeoffFlaps = (m: FlightModel): number => (m.spec.flaps.length < 5 ? 1 : 2);

export class AutoPilot {
  on = false;
  /** m, rad, m/s by the needle */
  height = 0;
  heading = 0;
  speed = 0;
  /** the speed it's flying to just now (landing, slower and slower) */
  asked = 0;
  /** landing on this one (null: keeping its height and heading) */
  strip: Strip | null = null;
  private sum = 0;
  private lever = 0;
  /** the spoilers are up by its hand, to slow down */
  private slowing = false;
  /** it broke off the last landing (for a word about it) */
  wentRound = false;
  /** flying round to land on this one after all: straight on and up, across, back past it, and in again. `side`: 1 to its right */
  round: { strip: Strip; side: number; leg: "up" | "across" | "back" } | null = null;

  /** Keep what it's doing now. */
  hold(m: FlightModel, law: FlightLaw): void {
    this.on = true; this.strip = null; this.round = null; this.speed = Math.max(m.cas, m.stallSpeed() * 1.3); this.sum = 0; this.lever = m.levers.thrust;
    this.heading = m.track - Math.sin(m.roll) * 0.35; this.height = m.pos.y + m.vel.y * 6;
    law.auto = { path: m.path, bank: m.roll };
  }
  land(m: FlightModel, law: FlightLaw, strip: Strip): void { if (!this.on) this.hold(m, law); this.strip = strip; this.round = null; this.wentRound = false; }
  off(law: FlightLaw): void { this.on = false; this.strip = null; this.round = null; law.auto = null; law.along = null; }

  /** Each step, before the law's: what it asks, and its hand on the levers (and, on the ground after landing, the brakes and the wheel). */
  step(dt: number, m: FlightModel, law: FlightLaw, stick: Stick): void {
    if (!this.on) return;
    const L = m.levers; law.auto ??= { path: m.path, bank: m.roll };
    const V = Math.max(40, m.speed);
    let heading = this.heading, path: number, speed = this.speed;
    if (this.round) {
      const R = this.round, r = R.strip, p = onto(r, m.pos.x, 0, m.pos.z, P);
      if (R.leg === "up" && m.above > 280 && p.along > 0) R.leg = "across";
      // (turned before it's as far out as it means to be: the turn takes the rest)
      if (R.leg === "across" && p.right * R.side > ROUND.aside - V * V / 4.6) R.leg = "back";
      if (R.leg === "back" && p.out > ROUND.out) { this.strip = r; this.round = null; }
      heading = this.heading = R.leg === "up" ? r.yaw + clamp(p.right / 1500, -0.2, 0.2) : R.leg === "across" ? r.yaw - R.side * Math.PI / 2 : r.yaw + Math.PI - clamp((p.right - R.side * ROUND.aside) / 2200, -0.5, 0.5);
      for (const f of m.spec.flaps.length < 5 ? [1] : [1, 2]) if (L.flaps < f && m.cas < m.spec.flaps[f]!.most * 0.94) L.flaps = f;
      if (L.flaps > takeoffFlaps(m) && m.above > 60) L.flaps = takeoffFlaps(m);
    }
    if (this.strip) {
      const r = this.strip, p = onto(r, m.pos.x, m.pos.y - m.spec.cg.up, m.pos.z, P);
      if (m.settled) { this.roll(m, stick, r, p.right); return; }
      // on to the middle line: from the side at up to 40°, less and less as it's neared
      heading = r.yaw + clamp(p.right / Math.max(700, V * 16), -0.7, 0.7);
      const far = p.out, want = far * Math.tan(GLIDE) + r.y, h = m.pos.y - m.spec.cg.up;
      // (level till the glide path comes down to it)
      path = h < want - 25 && far > 2500 ? clamp((Math.min(this.height, want) - h) / (V * 12), -0.05, 0.05) : -GLIDE - clamp((h - want) / (V * 7), -0.035, 0.05);
      law.along = r.yaw;
      const slow = approachSpeed(m);
      // (low, and still too fast, or not over the line, or the wheels not down: up again and round, not on to the runway like that)
      if (m.above < 130 && m.above > 12 && far > 250 && (m.cas > slow + 16 || Math.abs(p.right) > 40 + far * 0.03 || m.gear < 0.9)) { this.strip = null; this.wentRound = true; this.round = { strip: r, side: p.right < 0 ? -1 : 1, leg: "up" }; this.height = r.y + m.spec.cg.up + ROUND.up; this.heading = r.yaw; this.speed = 105; law.along = null; L.gear = false; this.brakes(m, false); law.auto.path = Math.max(0, m.path); return; }
      speed = far > 14000 ? Math.max(110, slow) : far > 9000 ? Math.max(slow + 10, 92) : slow + (m.above > 20 ? 2 : 0);
      // (each notch of flap, and the gear, once it's slow enough for them)
      const next = L.flaps + 1, all = m.spec.flaps.length; if (next < all && far < (all < 5 ? [0, 12000, 8000] : [0, 15000, 12000, 9000, 7500])[next]! && m.cas < m.spec.flaps[next]!.most * 0.97) L.flaps = next; if (far < 9500 && m.cas < m.spec.gearMost * 0.95) L.gear = true;
    } else path = clamp((this.height - (m.pos.y)) / (V * 9), -0.07, 0.12);
    // (coming down with next to no thrust it wouldn't slow: the spoilers half up till it has)
    if (m.cas > speed + 14 && this.lever < 0.12 && path < 0.02 && m.above > 90) this.brakes(m, true); else if (this.slowing && (m.cas < speed + 4 || m.above < 75 || path > 0.03)) this.brakes(m, false);
    // no steeper up than the thrust can carry without slowing down
    if (path > 0 && m.cas < speed - 4) path = Math.min(path, Math.max(0.01, (m.push - m.drag) / (m.mass * G)));
    law.auto.path = path;
    const turn = wrap(heading - m.track);
    // (+ is a turn to the left: the left wing down)
    law.auto.bank = clamp(-Math.atan(turn * V * 0.11 / G * 1.4), -25 * D, 25 * D);
    this.asked = speed;
    // the levers: enough for the drag and the climb, and a little more or less for the speed
    const off = speed - m.cas, need = (m.drag + m.mass * G * Math.sin(path)) / Math.max(1, m.spec.thrust * m.airNow.density / 1.225 * 0.86);
    this.sum = clamp(this.sum + off * dt * 0.006, -0.25, 0.4);
    let lever = clamp(leverFor(need, m.spec.idle) + off * 0.035 + this.sum, 0, 1);
    if (this.strip && m.above < 11 && law.flaring > 0.3) lever = 0;
    this.lever += clamp(lever - this.lever, -0.35 * dt, 0.3 * dt); L.thrust = this.lever; L.reverse = false; L.brake = 0;
  }
  /** The player has it: what it had put out to slow down goes in again. */
  letUp(m: FlightModel): void { this.brakes(m, false); }
  private brakes(m: FlightModel, up: boolean): void { if (up) { this.slowing = true; m.levers.spoilers = 0.7; } else if (this.slowing) { this.slowing = false; m.levers.spoilers = 0; } }
  /** Down: the spoilers up, the engines turned round, the brakes, along the middle line, till it stands. */
  private roll(m: FlightModel, stick: Stick, r: Strip, right: number): void {
    const L = m.levers, v = m.speed; L.spoilers = 1;
    L.reverse = m.spec.reverse > 0 && v > 32 && !m.legs.every(l => !l.down); L.thrust = L.reverse ? 0.75 : 0; this.lever = 0;
    L.brake = m.legs[0]!.down ? clamp((m.spec.jet?.fights ? 0.6 : 0.25) + (v < 3 ? 0.4 : 0), 0, 1) : 0;
    stick.pitch = 0; stick.roll = 0;
    const off = wrap(m.yaw - r.yaw - clamp(right / Math.max(60, v * 4), -0.25, 0.25));
    stick.yaw = Math.sign(off) * clamp(Math.abs(off) * 9, 0, 1) ** 0.625;
    if (v < 0.15) { L.brake = 1; stick.yaw = 0; }
  }
}
/** where the levers go for a share of all the thrust (the engines' own curve, undone) */
export function leverFor(share: number, idle: number = AIRLINER.idle): number { return Math.max(0, (clamp(share, 0, 1) - idle) / (1 - idle)) ** (1 / 1.55); }
const P = { out: 0, right: 0, over: 0, along: 0 };
