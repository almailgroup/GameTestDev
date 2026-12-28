import { AIRLINER } from "./airliner";
import type { FlightModel } from "./FlightModel";

/**
 * The hands on the airliner: what a thumb on a stick asks for, made into where the elevator, the ailerons and the rudder
 * are, as an airliner's own computers do it. They know how the air turns the plane just now (FlightModel's `turning`), so
 * each surface goes exactly as far as it needs to and the plane answers the same light or heavy, slow or fast: steadily.
 *
 * Full help: the stick changes the way it's climbing, and let go of, it goes on that way (level, if it's nearly level);
 * the trim, the rudder and the extra pull a turn needs are seen to; it banks no more than a passenger would like; it lowers
 * its nose by itself before it can stall, and lifts it a little as the runway comes up. Less help: the stick turns the nose
 * and the wings and they stay where they're put; no speed, no bank, no stall is guarded against. The rudder still damps
 * the yaw, as on any airliner.
 */
export type Help = "full" | "less";
export interface Stick { /** −1 … 1: pulled back (nose up), right wing down, nose right */ pitch: number; roll: number; yaw: number }

const D = Math.PI / 180, G = 9.80665;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** a stick's reading, finer about the middle */
const fine = (v: number): number => Math.sign(v) * Math.abs(v) ** 1.6;

/** with full help: the steepest bank, and near the ground; how fast it banks; nose up and down no further than */
export const LIMITS = { bank: 33 * D, bankLow: 14 * D, rollRate: 15 * D, up: 13 * D, down: -12 * D, /** and with less */ freeBank: 67 * D, freeRoll: 18 * D };
/** the wings are put level, and the climb flat, when they're let go of this near to it */
const LEVEL = { wings: 3.2 * D, path: 0.7 * D };

export class FlightLaw {
  help: Help = "full";
  /** the climb, the bank and (less help) the nose it's keeping, rad; the heading it keeps with its wings level (null: turning) */
  path = 0;
  bank = 0;
  private nose = 0;
  /** what's just been asked, eased: a thumb's jump isn't the plane's */
  private readonly eased: Stick = { pitch: 0, roll: 0, yaw: 0 };
  private flying = false;
  private climbing = 0;
  private yawing = 0;
  /** it's holding the plane back from stalling, from going too fast; it's flaring: 0 … 1 */
  guarding = 0;
  fast = 0;
  flaring = 0;
  /** the autopilot has it: the climb and the bank it's to come to (rad); a push at the stick is the player's to act on (pilot.ts) */
  auto: { path: number; bank: number } | null = null;
  /** the runway it's over, the way it's going to land along it (rad; null: none): with help, its nose comes round to that as it flares */
  along: number | null = null;
  /** close to the line of a runway it's come to land on, nobody's thumb on it: the small bank that keeps it there (rad) */
  lean: number | null = null;
  /** the ground point's heading kept rolling along the ground */
  private line: number | null = null;

  /** Take it as it is now (just got in, put somewhere else, or the help changed). */
  take(m: FlightModel): void {
    this.path = m.path; this.bank = m.roll; this.nose = m.pitch; this.flying = !m.grounded; this.climbing = 0; this.line = null;
    this.eased.pitch = this.eased.roll = this.eased.yaw = 0; this.guarding = this.fast = this.flaring = 0; this.yawing = 0;
  }

  /** The angle the wing needs to carry the plane along its path at this speed and bank (rad), and how fast the path bends for each radian more. */
  private needs(m: FlightModel, q: number, bank: number): { angle: number; bends: number } {
    const s = AIRLINER, a = q * s.area, slope = m.slope(), f = m.flapNow();
    N.angle = (m.mass * G * Math.cos(this.path) / Math.max(0.5, Math.cos(bank)) / Math.max(1, a) - s.lift.zero - f.lift) / slope / Math.max(0.5, 1 - 0.32 * m.spoilers);
    N.bends = a * slope / (m.mass * Math.max(30, m.air));
    return N;
  }

  /** Before each step of the model: the surfaces, from the stick. `dt` the step. */
  step(dt: number, m: FlightModel, stick: Stick): void {
    const q = m.sense(), e = this.eased, w = m.spin, full = this.help === "full" || !!this.auto;
    const ease = (v: number, to: number, t: number) => v + (to - v) * (1 - Math.exp(-dt / t));
    e.pitch = ease(e.pitch, fine(clamp(stick.pitch, -1, 1)), 0.16); e.roll = ease(e.roll, fine(clamp(stick.roll, -1, 1)), 0.13); e.yaw = ease(e.yaw, fine(clamp(stick.yaw, -1, 1)), 0.18);
    const pitch = m.pitch, roll = m.roll, right = -w.y, V = Math.max(35, m.air);
    const idleX = Math.abs(stick.roll) < 0.02, idleY = Math.abs(stick.pitch) < 0.02;
    const grounded = m.grounded, air = !grounded;
    if (air && !this.flying) {
      // off the ground: from here the stick has the climb (it goes on up, not flat a metre over the runway)
      this.flying = true; this.path = Math.max(m.path, 0.5 * D); this.bank = 0; this.nose = pitch; this.climbing = 1;
    }
    if (m.settled) { this.flying = false; this.flaring = 0; }
    let wantUp = 0, wantOver = 0, wantRight = 0;
    if (this.flying) {
      const n = this.needs(m, q, roll);
      // ---- the bank ----
      const low = smooth(12, 75, m.above), most = full ? LIMITS.bankLow + (LIMITS.bank - LIMITS.bankLow) * low : LIMITS.freeBank, rate = (full ? LIMITS.rollRate : LIMITS.freeRoll) * smooth(28, 55, m.air);
      const wasBank = this.bank;
      this.bank = clamp(this.bank + e.roll * rate * dt, -most, most);
      if (this.auto) { const by = 5.5 * D * dt, off = this.auto.bank - this.bank; this.bank += clamp(off * Math.min(1, dt * 1.4), -by, by); }
      else if (idleX && this.lean !== null) { const by = 3 * D * dt; this.bank += clamp((this.lean - this.bank) * Math.min(1, dt * 1.6), -by, by); }
      else if (idleX && Math.abs(this.bank) < LEVEL.wings) this.bank = ease(this.bank, 0, 0.7);
      // (no further ahead of the wings than they can follow: a hard stop at the end is no stop at all)
      this.bank = clamp(this.bank, roll - 0.3, roll + 0.3);
      wantOver = clamp((this.bank - roll) * 1.5 + (this.bank - wasBank) / dt * 0.75, -rate * 1.15, rate * 1.15);
      // ---- the climb ----
      if (full) {
        // (so much more or less than its weight at full stick: the faster it goes, the more gently it bends)
        const pull = e.pitch > 0 ? 0.5 : 0.34, bend = clamp(e.pitch * pull * G / V, -3.4 * D, 3.4 * D);
        let to = this.path + bend * dt;
        if (this.auto) { const by = Math.min(1.6 * D, 0.16 * G / V) * dt; to += clamp((this.auto.path - to) * Math.min(1, dt * 1.2), -by, by); this.climbing = 0; }
        else if (idleY && Math.abs(to) < LEVEL.path && !this.flaring && this.climbing < 0.5) to = ease(to, 0, 0.9);
        // just off the ground with the power on: it climbs, unless it's pushed down
        if (this.climbing > 0) { this.climbing = m.above > 140 || m.levers.thrust < 0.55 || stick.pitch < -0.3 ? 0 : 1; if (this.climbing && idleY && to < 5.5 * D) to = Math.min(5.5 * D, to + 1.1 * D * dt); }
        // too slow for its weight: nose gently down before the wing lets go; too fast: gently up
        const room = m.stall - 3.6 * D, short = n.angle + Math.max(0, bend) / Math.max(0.25, n.bends) - room;
        this.guarding = ease(this.guarding, smooth(-0.6 * D, 1.2 * D, short), 0.4);
        if (short > 0 && m.above > 18) {
          // (down to the climb its engines can carry without losing more, and a little under)
          const goal = clamp((m.push - m.drag) / (m.mass * G) - short * 1.3 - 0.4 * D, -9 * D, 12 * D); if (goal < to) to = Math.max(goal, to - (2.5 * D + short) * dt);
        }
        const fastBy = Math.max(m.cas / AIRLINER.most, m.mach / AIRLINER.mach) - 1.0;
        this.fast = ease(this.fast, smooth(-0.01, 0.03, fastBy), 0.5);
        if (fastBy > 0 && to < 4 * D) to += Math.min(1, fastBy * 30) * 0.7 * D * dt;
        // the flare: gear down, the runway coming up: down ever more slowly, by itself
        const ready = m.gear > 0.9 && m.levers.gear && m.vel.y < 0.4 && m.levers.thrust < 0.75 && m.flapDeg > 10, h = m.above;
        this.flaring = ready && h < 17 ? ease(this.flaring, 1, 0.5) : ease(this.flaring, 0, 0.3);
        if (this.flaring > 0.02) {
          const down = -(0.55 + 0.235 * Math.max(0, h - 0.5)), least = Math.atan2(down, V);
          if (to < least) to += (least - to) * Math.min(1, dt * 4.5) * this.flaring;
          // (and not up again: it's come to land)
          else if (!this.auto && idleY && to > least + 0.35 * D) to -= (to - least) * Math.min(1, dt * 1.6) * this.flaring;
        }
        this.path = clamp(to, m.path - 9 * D, m.path + 9 * D);
        this.path = clamp(this.path, LIMITS.down, LIMITS.up);
        const bending = (this.path - this.was) / dt; this.was = this.path;
        const lead = clamp(bending / Math.max(0.25, n.bends), -4 * D, 4 * D);
        // the nose goes where the path wants it, and no nearer the stall than it's safe
        const angle = Math.min(n.angle + lead, m.stall - 2.4 * D), turnUp = G / V * Math.sin(roll) * Math.tan(clamp(roll, -1.1, 1.1));
        const nose = clamp(this.path * Math.cos(roll) + angle, -14 * D, 24 * D);
        this.nose = nose;
        // (in a bank, its nose is over the path by less than the wing's angle)
        const is = pitch + (1 - Math.cos(roll)) * m.alpha;
        wantUp = clamp((nose - is) * 1.35 + bending * 0.85 + turnUp + (this.path - m.path) * 0.22, -5 * D, 5.5 * D);
      } else {
        const rateUp = clamp(e.pitch * 5 * D, -5 * D, 5 * D);
        this.nose = clamp(this.nose + rateUp * dt, pitch - 5 * D, pitch + 5 * D);
        wantUp = (this.nose - pitch) * 1.3 + rateUp + G / V * Math.sin(roll) * Math.tan(clamp(roll, -1.1, 1.1)) * 0.6;
        this.path = m.path; this.was = this.path; this.guarding = this.fast = this.flaring = 0;
      }
      // ---- the rudder: into the turn, no slipping; and what the player asks ----
      this.yawing = ease(this.yawing, e.yaw * 5.5 * D, 0.25);
      // (over the runway in a wind from the side, it's come pointing into it: straightened out just before the wheels touch)
      const kick = full && this.along !== null && this.flaring > 0.5 && m.above < 6 && Math.abs(stick.yaw) < 0.02 ? clamp(wrap(m.yaw - this.along) * 0.9, -4.5 * D, 4.5 * D) * this.flaring : 0;
      const turn = G / V * Math.sin(roll) * Math.cos(pitch);
      wantRight = kick ? turn + kick : turn + m.beta * 0.55 + this.yawing + (full ? e.yaw * -m.beta * 0.2 : 0);
      this.line = null;
      this.put(dt, m, wantUp, wantOver, wantRight);
      m.levers.steer = 0;
      return;
    }
    // ---- on the ground ----
    this.was = this.path = m.path; this.nose = pitch; this.bank = 0;
    const fast = smooth(18, 45, m.air), v = m.speed;
    // the nose: lifted by the stick once there's air enough (and no further than the tail allows), let down softly after landing
    const lift = e.pitch > 0.02, sitting = m.legs[0]!.down;
    if (m.settled) {
      const top = 10.2 * D, rise = lift ? e.pitch * 3.1 * D * smooth(top, top - 3 * D, pitch) : sitting ? 0 : -(0.9 + 0.7 * smooth(0.5, -0.5, e.pitch)) * D;
      if (lift && !sitting && pitch > top) wantUp = -(pitch - top) * 2; else wantUp = rise;
    } else wantUp = 0;
    if (sitting && !lift) { m.asked.elevator = clamp(e.pitch * 0.4 - 0.04 * fast, -1, 1); m.asked.aileron = clamp(e.roll * 0.5, -1, 1) * fast; }
    else this.put(dt, m, wantUp, clamp(-roll * 1.2 + e.roll * 3 * D, -8 * D, 8 * D), 0, true);
    // the wheels: the thumb's; and let alone, straight on the way it's pointing
    const by = clamp(Math.abs(stick.yaw) > Math.abs(stick.roll) ? e.yaw : e.yaw + e.roll, -1, 1), hands = Math.abs(stick.yaw) > 0.02 || Math.abs(stick.roll) > 0.02;
    if (v < 0.4 || hands || Math.abs(right) > 1.2 * D) this.line = null; else this.line ??= m.yaw;
    const off = this.line === null ? 0 : wrap(this.line - m.yaw), keep = full || !hands ? clamp(-off * 6 - right * 1.6, -0.5, 0.5) * smooth(1, 14, v) : 0;
    m.levers.steer = clamp(by + (hands ? 0 : keep), -1, 1);
    m.asked.rudder = clamp(by * 0.75 + (hands ? -right * 1.2 : keep * 1.6), -1, 1) * fast;
  }
  private was = 0;

  /** The surfaces that turn it as fast as asked (rad/s: nose up, over to the right, nose right). */
  private put(dt: number, m: FlightModel, up: number, over: number, right: number, ground = false): void {
    const t = m.turning, w = m.spin, [ix, iy, iz] = m.inertia, a = m.asked;
    // (how hard to turn: enough to be there in about half a second)
    const x = ix * (-up - w.x) * 2.1 + (iz - iy) * w.y * w.z, z = iz * (over - w.z) * 2.6 + (iy - ix) * w.x * w.y, y = iy * (-right - w.y) * 1.5 + (ix - iz) * w.z * w.x;
    if (ground) this.legs += (t.legs - this.legs) * Math.min(1, dt * 5); else this.legs = 0;
    const by = (want: number, has: number, gives: number) => (Math.abs(gives) < 1e4 ? 0 : clamp((want - has) / gives, -1, 1));
    // (the tailplane's trim takes the steady part of it: the elevator's own is counted from there)
    a.elevator = by(x, t.x + this.legs, t.elevator); a.aileron = by(z, t.z, t.aileron); if (!ground) a.rudder = by(y, t.y, t.rudder);
  }
  private legs = 0;
  /** nose up it's holding, rad (for the instruments) */
  get noseWant(): number { return this.nose; }
}
export const wrap = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const N = { angle: 0, bends: 1 };
