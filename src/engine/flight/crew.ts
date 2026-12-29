import { AIRLINER, FLAP_PLACES } from "./airliner";
import { FLIGHT_STEP, FlightModel, type Ground, type Wind } from "./FlightModel";
import { FlightLaw, wrap, type Help, type Stick } from "./law";
import { AutoPilot, approachSpeed, onto, rotateSpeed, type Strip } from "./pilot";

/**
 * Everybody up front but the player: takes the thumbs and the triggers and flies the plane with them. Two triggers do for
 * thrust, brakes, reverse and the push off the stand, as a car's do; the spoilers come up as it lands; with full help the
 * thrust keeps the speed on the way in, the flaps come in before they'd be torn off, and it turns back before it's off the
 * map. It says how things stand (`told`), for the display and the hints. No drawing in it: the tests fly it.
 */
export interface Hands extends Stick { /** the triggers, 0 … 1 */ up: number; down: number; /** held: the wheels' brakes */ brake: boolean }
export type Told = "" | "slow" | "sink" | "fast" | "gear" | "flaps" | "edge";
const D = Math.PI / 180;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export class Crew {
  readonly model: FlightModel;
  readonly law = new FlightLaw();
  readonly pilot = new AutoPilot();
  /** where it can land */
  strips: readonly Strip[] = [];
  /** no further than this (m, the world's): it's turned round there */
  bounds: { x0: number; x1: number; z0: number; z1: number } | null = null;
  readonly hands: Hands = { pitch: 0, roll: 0, yaw: 0, up: 0, down: 0, brake: false };
  /** set by the player: stays on till it's moved off */
  parked = true;
  told: Told = "";
  /** the thrust sees to the speed (coming in to land, nobody at the triggers) */
  autoThrust = false;
  turningBack = false;
  /** pushed back off its stand */
  pushed = false;
  private stick: Stick = { pitch: 0, roll: 0, yaw: 0 };
  private idle = 9;
  private back = 0;
  private sum = 0;
  private spare = 0;
  private landed = false;

  constructor(ground: Ground, wind: Wind | null = null) { this.model = new FlightModel(ground, wind); }

  get help(): Help { return this.law.help; }
  set help(h: Help) { if (h !== this.law.help) { this.law.help = h; this.law.take(this.model); } }

  /** Everything taken up afresh: just got in, or put somewhere else. */
  take(): void {
    this.law.take(this.model); this.pilot.off(this.law); this.told = ""; this.autoThrust = false; this.turningBack = false; this.pushed = false; this.back = 0; this.sum = 0; this.idle = 9; this.landed = false; this.spare = 0;
    Object.assign(this.hands, { pitch: 0, roll: 0, yaw: 0, up: 0, down: 0, brake: false }); this.model.shove = 0;
  }

  /** On by `dt`, in the model's own steps. Returns how far on it is between the last two (0 … 1). */
  update(dt: number): number {
    this.spare += Math.min(dt, 0.12);
    while (this.spare >= FLIGHT_STEP) { this.spare -= FLIGHT_STEP; this.before?.(); this.step(FLIGHT_STEP); }
    return this.spare / FLIGHT_STEP;
  }
  /** called before each step: where it was is kept, to draw between */
  before: (() => void) | null = null;

  step(dt: number): void {
    const m = this.model, h = this.hands, L = m.levers, law = this.law, p = this.pilot, s = this.stick, full = law.help === "full";
    s.pitch = h.pitch; s.roll = h.roll; s.yaw = h.yaw;
    if (p.on) {
      // (a push at the stick, and it's the player's; the triggers change the speed it keeps)
      if (Math.abs(h.pitch) > 0.3 || Math.abs(h.roll) > 0.3 || m.broke) this.release();
      else {
        if (h.up > 0.05 || h.down > 0.05) p.speed = clamp(p.speed + (h.up - h.down) * 9 * dt, m.stallSpeed() * 1.25, AIRLINER.most * 0.97);
        s.pitch = s.roll = s.yaw = 0; p.step(dt, m, law, s);
        if (p.strip && m.settled && m.speed < 0.2) { this.release(); this.parked = true; }
      }
    }
    this.edge(dt);
    if (!p.on) { p.letUp(m); this.levers(dt, h); }
    // on its wheels after flying: the spoilers up by themselves, and down again when it's slow or going again
    if (m.settled && !this.landed && m.touch && m.speed > 25 && L.thrust < 0.5) { this.landed = true; L.spoilers = 1; }
    if (this.landed && (m.speed < 14 || L.thrust > 0.6 && !L.reverse)) { this.landed = false; L.spoilers = 0; }
    if (!m.settled && this.landed && m.above > 6) { this.landed = false; L.spoilers = 0; }
    if (full && !m.grounded) {
      // the flaps in a place before they'd be torn, the spoilers in when there's thrust on
      if (L.flaps > 0 && m.cas > AIRLINER.flaps[L.flaps]!.most * 1.0) L.flaps--;
      if (L.spoilers > 0 && L.thrust > 0.75 && !p.on) L.spoilers = 0;
    }
    if (!p.strip) law.along = this.under();
    law.lean = full && !p.on ? this.lining() : null;
    // (its engines held back before it's faster than it may go)
    if (full && !m.grounded) { const by = Math.max(m.cas / AIRLINER.most, m.mach / AIRLINER.mach) - 0.975; if (by > 0) L.thrust = Math.max(0.1, L.thrust - by * 22 * dt); }
    law.step(dt, m, s);
    m.step(dt);
    this.tell();
  }

  /** The autopilot on (keeping what it's doing, or landing if it's before a runway) or off. */
  toggle(): void {
    const m = this.model; if (this.pilot.on) { this.release(); return; }
    if (m.grounded || m.above < 60) return;
    this.pilot.hold(m, this.law);
    const s = this.ahead4landing(); if (s) this.pilot.land(m, this.law, s);
  }
  private release(): void { const on = this.pilot.on; this.pilot.off(this.law); this.idle = 9; if (on && !this.model.grounded) { this.law.bank = this.model.roll; this.law.path = this.model.path; } }

  /** the runway it's coming to: near enough in front of it, pointing more or less along it */
  ahead4landing(): Strip | null {
    const m = this.model; let best: Strip | null = null, least = 1e9;
    for (const s of this.strips) {
      const p = onto(s, m.pos.x, m.pos.y - AIRLINER.cg.up, m.pos.z, P), off = Math.abs(wrap(m.track - s.yaw));
      if (p.out < 2500 || p.out > 26000 || off > 75 * D || Math.abs(p.right) > 500 + p.out * 0.45 || p.over > 350 + p.out * 0.1) continue;
      const score = Math.abs(p.right) + off * 3000; if (score < least) { least = score; best = s; }
    }
    return best;
  }
  /** the way along the runway it's over the start of, or none */
  private under(): number | null {
    const m = this.model; if (m.above > 40 || m.grounded) return null;
    for (const s of this.strips) { const p = onto(s, m.pos.x, 0, m.pos.z, P); if (p.along > -400 && p.along < s.length && Math.abs(p.right) < s.width && Math.abs(wrap(m.track - s.yaw)) < 14 * D) return s.yaw; }
    return null;
  }

  /** near enough to the middle line of the runway it's coming to, gear down: how to bank to stay on it, or null */
  private lining(): number | null {
    const m = this.model; if (m.grounded || !m.levers.gear || m.above > 700) return null;
    for (const s of this.strips) {
      const p = onto(s, m.pos.x, 0, m.pos.z, P), off = wrap(m.track - s.yaw); if (p.out > 9000 || p.along > s.length || Math.abs(off) > 7 * D || Math.abs(p.right) > 45 + Math.max(0, p.out) * 0.03) continue;
      return clamp(-(p.right * 0.0011 - Math.sin(off) * m.speed * 0.017), -6 * D, 6 * D);
    }
    return null;
  }

  /** The two triggers. */
  private levers(dt: number, h: Hands): void {
    const m = this.model, L = m.levers, full = this.law.help === "full", v = m.speed, ground = m.settled, along = m.vel.x * Math.sin(m.yaw) + m.vel.z * Math.cos(m.yaw);
    this.idle = h.up > 0.03 || h.down > 0.03 ? 0 : this.idle + dt;
    this.autoThrust = false; m.shove = 0; this.pushed = false;
    if (!ground) {
      // in the air the levers stay where they're left
      L.reverse = false; L.brake = 0; this.back = 0;
      L.thrust = clamp(L.thrust + (h.up * 0.42 - h.down * 0.5) * dt, 0, 1);
      if (full && m.levers.gear && L.flaps >= 3 && L.thrust < 0.8 && this.idle > 0.6) {
        this.autoThrust = true;
        const off = approachSpeed(m) + 2 - m.cas; this.sum = clamp(this.sum + off * dt * 0.005, -0.2, 0.3);
        const need = (m.drag + m.mass * 9.81 * Math.sin(this.law.path)) / (AIRLINER.thrust * 0.86);
        const want = this.law.flaring > 0.4 && m.above < 11 ? 0 : clamp(Math.max(0, (need - AIRLINER.idle) / (1 - AIRLINER.idle)) ** (1 / 1.55) + off * 0.03 + this.sum, 0, 0.78);
        L.thrust += clamp(want - L.thrust, -0.3 * dt, 0.22 * dt);
      } else this.sum = 0;
      return;
    }
    // on its wheels they go with the triggers till it's fast: a little for a little, all of it to take off
    if (h.down > 0.03) {
      this.parked = false;
      const quick = along > 32;
      // (still, and still held: a tug pushes it back)
      this.back = along < 0.6 ? this.back + dt : 0;
      if (this.back > 0.55 || along < -0.15) {
        L.reverse = false; L.thrust = clamp(L.thrust - dt, 0, 1); L.brake = 0; this.pushed = true;
        m.shove = -clamp((h.down * 2.6 + along) * 1.1, 0, 1) * m.mass * 0.42 - m.push - m.mass * 9.81 * 0.013;
      } else { L.reverse = quick && (L.thrust < 0.3 || L.reverse); L.thrust = L.reverse ? clamp(L.thrust + dt * 0.8, 0, 0.75 * h.down + 0.1) : clamp(L.thrust - dt * 0.9, 0, 1); L.brake = h.down * (0.35 + 0.65 * h.down); }
    } else {
      this.back = 0;
      if (L.reverse) { L.reverse = false; L.thrust = 0; }
      if (h.up > 0.03) { this.parked = false; L.thrust += clamp(h.up - L.thrust, -0.5 * dt, 0.5 * dt); L.brake = along < -0.3 ? 0.6 : 0; }
      else { if (v < 38 || this.landed) L.thrust = Math.max(0, L.thrust - 0.55 * dt); L.brake = v < 0.6 ? 1 : v < 12 ? 0.05 : 0; }
      // (landed, and nothing asked: it slows of itself)
      if (full && this.landed && h.up < 0.03) L.brake = Math.max(L.brake, 0.16);
    }
    if (h.brake) L.brake = 1;
    if (this.parked) { L.brake = 1; if (h.up < 0.03) L.thrust = Math.max(0, L.thrust - dt); }
  }

  /** Off the map: gently round and back, and then it's the player's again. */
  private edge(dt: number): void {
    const b = this.bounds, m = this.model; if (!b || m.grounded) { this.turningBack = false; return; }
    const V = Math.max(60, m.speed), ahead = 2500 + V * V / 4; // (what the turn takes)
    const out = Math.max(b.x0 - m.pos.x, m.pos.x - b.x1, b.z0 - m.pos.z, m.pos.z - b.z1), home = Math.atan2(clamp(m.pos.x, b.x0 + 2 * ahead, b.x1 - 2 * ahead) - m.pos.x, clamp(m.pos.z, b.z0 + 2 * ahead, b.z1 - 2 * ahead) - m.pos.z), off = wrap(m.track - home);
    if (!this.turningBack && out > 0 && Math.abs(off) > 60 * D) { this.turningBack = true; this.pilot.off(this.law); this.side = off >= 0 ? 1 : -1; this.law.auto = { path: Math.max(0, m.path * 0.5), bank: m.roll }; }
    if (!this.turningBack) return;
    if (Math.abs(off) < 20 * D) { this.turningBack = false; this.law.auto = null; return; }
    if (Math.abs(off) < 140 * D) this.side = off >= 0 ? 1 : -1;
    // (+ off: it points left of home… round to the right)
    this.law.auto = { path: m.above < 500 ? 2 * D : 0, bank: this.side * 30 * D }; void dt;
    this.stick.pitch = this.stick.roll = this.stick.yaw = 0;
  }
  private side = 1;

  /** What's worth a word just now, the gravest first. */
  private tell(): void {
    const m = this.model, L = m.levers, V = m.vel.y;
    if (this.turningBack) { this.told = "edge"; return; }
    if (m.grounded) { this.told = ""; return; }
    if (m.cas < m.stallSpeed(Math.max(0.6, m.g)) * 1.09 || m.alpha > m.stall - 2.5 * D) { if (m.above > 12) { this.told = "slow"; return; } }
    const coming = !L.gear || m.gear < 0.5, near = this.strips.some(s => { const p = onto(s, m.pos.x, 0, m.pos.z, P); return p.out > -s.length && p.out < 5000 && Math.abs(p.right) < 400 && Math.abs(wrap(m.track - s.yaw)) < 30 * D; });
    if (V < -3 && m.above < -V * 9 && m.above < 400 && !(near && V > -9)) { this.told = "sink"; return; }
    if (near && coming && !this.pilot.round && V < -1.5 && m.above < 350 && !L.gear) { this.told = "gear"; return; }
    if (m.cas > AIRLINER.most * 0.99 || m.mach > AIRLINER.mach - 0.005 || L.gear && m.cas > AIRLINER.gearMost * 1.03) { this.told = "fast"; return; }
    this.told = L.flaps > 0 && m.cas > AIRLINER.flaps[L.flaps]!.most ? "flaps" : "";
  }
  /** the speed to lift the nose at, and to come in at (the needle's, m/s) */
  get rotate(): number { return rotateSpeed(this.model); }
  get approach(): number { return approachSpeed(this.model); }
  flaps(by: number): void { const L = this.model.levers; L.flaps = clamp(L.flaps + by, 0, FLAP_PLACES - 1); }
}
const P = { out: 0, right: 0, over: 0, along: 0 };
