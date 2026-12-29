import type { BoatSpec } from "../../engine/boat/boats";
import type { Lane, Round } from "../../world/real/sea/lanes";

/**
 * Whoever steers a boat that goes about by itself: along its round, lying where it lies, and out of everybody's way. A few times a second they
 * look at the ways they might go on (so much to either side, as fast, slower, or not at all), see how near each would bring them to whatever's
 * about over the next while, going as it's going, and take the easiest that keeps well clear; to the right, all else being even. Plain numbers.
 */
export interface Thing { x: number; z: number; vx: number; vz: number; /** half its length, or how near it's not to be come, m */ r: number }
export interface Self { x: number; z: number; yaw: number; v: number; r: number; /** how fast it can be put round, rad/s, and its pace taken off or put on, m/s² */ turn: number; slow: number }
export interface Course { yaw: number; speed: number; /** which of the ways it was */ pick: number }

const WAYS = [0, -0.24, 0.24, -0.5, 0.5, -0.85, 0.85, -1.35, 1.35, -2.1, 2.1] as const, PACES = [1, 0.5, 0] as const, WHEN = [1, 2.2, 3.6, 5.5, 8, 11, 15] as const;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
/** how much room it leaves, past the two of them's own lengths, m: more the faster it goes */
export const roomFor = (v: number): number => 9 + 1.3 * v;

/** The way to go on: `want` is the round's own, `last` what was picked before; `aside(x, z)`: how far off its round that is, m, and `reach` how far it may go. */
export function course(me: Self, want: { yaw: number; speed: number }, last: number, things: readonly Thing[], aside: (x: number, z: number, t: number) => number, reach: number, out: Course): Course {
  out.yaw = want.yaw; out.speed = want.speed; out.pick = 0; if (!things.length) return out;
  let best = Infinity; const room = roomFor(Math.max(me.v, want.speed));
  for (let p = 0; p < PACES.length; p++) for (let w = 0; w < WAYS.length; w++) {
    if (PACES[p] === 0 && w > 0) break;
    const yaw = want.yaw + WAYS[w]!, v1 = want.speed * PACES[p]!, id = p * WAYS.length + w; let cost = Math.abs(WAYS[w]!) * 1.1 + (WAYS[w]! > 0 ? 0.12 : 0) + (1 - PACES[p]!) * 1.5 - (id === last ? 0.35 : 0);
    // (where that would have it in a while: it comes round as fast as it can, no faster)
    let x = me.x, z = me.z, h = me.yaw, v = me.v, t = 0; for (const at of WHEN) {
      while (t < at - 1e-6) { const dt = Math.min(0.5, at - t); h += clamp(wrap(yaw - h), -me.turn * dt, me.turn * dt); v += clamp(v1 - v, -me.slow * dt, me.slow * dt); x += Math.sin(h) * v * dt; z += Math.cos(h) * v * dt; t += dt; }
      const soon = 1 - at / 19; for (const q of things) { const d = Math.hypot(q.x + q.vx * at - x, q.z + q.vz * at - z) - me.r - q.r; if (d < 0) cost += (14 - d) * soon; else if (d < room) cost += 5 * (1 - d / room) ** 2 * soon; }
      if (cost > best) break; if (at === 3.6 || at === 8) { const off = aside(x, z, at); if (off > reach) cost += ((off - reach) / 12) ** 2; }
    }
    if (cost < best) { best = cost; out.yaw = yaw; out.speed = v1; out.pick = id; }
  }
  return out;
}

/** about how far its throttle's open going steadily that fast */
export const holdFor = (s: BoatSpec, v: number): number => clamp(0.2 * Math.min(1, v / 2) + (0.5 * v) / s.top, 0, 0.8);

/** Where it is on its round and what it's at. */
export class Pilot {
  /** how far round, m; how far off it it has been taken */ s: number; readonly off = { d: 0 };
  /** lying a while: how long yet, s (0: under way) */ lies = 0;
  /** the way and the pace asked for now */ yaw = 0; speed = 0;
  private stop = 0; private wait = 0; private pick = 0; private readonly ahead = { x: 0, z: 0, yaw: 0 }; private readonly far = { x: 0, z: 0, yaw: 0 }; private readonly to: Course = { yaw: 0, speed: 0, pick: 0 }; private readonly want = { yaw: 0, speed: 0 };
  constructor(readonly lane: Lane, readonly round: Round, private readonly spec: BoatSpec, start: number) { this.s = start * round.length; this.wait = start * 0.3; if (!round.length) this.lies = Infinity; const st = lane.stops; if (st?.length) { this.stop = st.findIndex(q => q[0] > start); if (this.stop < 0) this.stop = 0; } }
  get lying(): boolean { return this.lies > 0; }
  /** how fast it's put round at this pace, rad/s */
  turnAt(v: number): number { return Math.min(this.spec.turn[0] * 0.8, (this.spec.turn[1] * 9.81 * 0.62) / Math.max(1, v)); }
  /** Nobody can see it: it only goes on along its round. */
  drift(dt: number, out: { x: number; z: number; yaw: number }): void { this.pace(dt); if (!this.lying) this.s += this.lane.pace * dt; this.yaw = out.yaw; if (this.round.length) { this.round.at(this.s, out); this.off.d = 0; } }
  private pace(dt: number): void {
    if (this.lies > 0) { this.lies -= dt; if (this.lies <= 0) { this.lies = 0; const n = this.lane.stops!.length; this.stop = (this.stop + 1) % n; } return; }
    const st = this.lane.stops; if (!st?.length) return; const L = this.round.length, left = ((st[this.stop]![0] * L - this.s) % L + L) % L; if (left < Math.max(4, this.lane.pace * 0.4) || left > L - 12) this.lies = st[this.stop]![1];
  }
  /** Seen, or nearly: from where it really is, the way it should go on now (`yaw`, `speed`). */
  steer(dt: number, x: number, z: number, yaw: number, v: number, about: () => readonly Thing[]): void {
    this.pace(dt); if (!this.round.length) { this.speed = 0; return; } this.s = this.round.along(x, z, this.s, this.off); if (this.lying) { this.speed = 0; this.yaw = yaw; return; }
    if ((this.wait -= dt) > 0) return; this.wait = 0.28; const r = this.round, a = this.ahead, b = this.far;
    r.at(this.s + Math.max(14, 6 + v * 1.9), a); this.want.yaw = Math.atan2(a.x - x, a.z - z);
    // (easing off for the bends ahead)
    r.at(this.s + 4, a); const on = Math.max(16, v * 2.4); r.at(this.s + 4 + on, b); const bend = Math.abs(wrap(b.yaw - a.yaw)) / on; this.want.speed = Math.min(this.lane.pace, bend > 1e-4 ? Math.sqrt((this.spec.turn[1] * (this.lane.errand === "ski" ? 6.6 : 4.4)) / bend) : 99);
    const n = this.spec.length / 2; this.self.x = x; this.self.z = z; this.self.yaw = yaw; this.self.v = v; this.self.r = n; this.self.turn = this.turnAt(Math.max(v, 1)); this.self.slow = this.spec.top * 0.12;
    course(this.self, this.want, this.pick, about(), (px, pz, t) => { r.along(px, pz, this.s + v * t * 0.8, AWAY); return AWAY.d; }, this.lane.errand === "ski" ? 22 : 34, this.to); this.pick = this.to.pick; this.yaw = this.to.yaw; this.speed = this.to.speed;
  }
  private readonly self: Self = { x: 0, z: 0, yaw: 0, v: 0, r: 0, turn: 1, slow: 1 };
  private hold = 0;
  /** Its engine and its wheel for that, the boat as it's going (`turning`, rad/s, + to port). */
  helm(dt: number, yaw: number, v: number, turning: number, out: { throttle: number; steer: number }): void {
    const top = this.spec.top, go = this.speed; if (go < 0.1) { this.hold = 0; out.throttle = v > 0.7 ? clamp(-v * 0.16, -0.5, 0) : 0; out.steer = 0; return; }
    const err = go - v; this.hold = clamp(this.hold + err * dt * (1.6 / top), 0, 0.9); out.throttle = clamp(this.hold + (err * 3.4) / top, -0.3, 0.95); const w = this.turnAt(v), d = wrap(this.yaw - yaw); out.steer = clamp((clamp(d * 1.1, -w, w) - turning * 0.35) / Math.max(0.05, w * 1.5), -0.85, 0.85);
  }
  /** how far on the hold on its throttle is when it's taken over already going */
  takeOver(v: number): void { this.hold = holdFor(this.spec, v); }
}
const AWAY = { d: 0 };
