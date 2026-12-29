import type { Character } from "./Character";

/**
 * Sitting down on something and getting up off it: the sample's clips, and the way each goes over the ground.
 * People in the street do it through `Crowd.sit`; you, through `SeatMove`.
 */

/** sitting on a bench */
export const SEAT = "M_interaction_bench_idle_loop";
/** Sitting down, ten ways (each a walk up to the bench and then down onto it), and how far in each they start to lower themselves, s. */
export const SIT: readonly (readonly [string, number])[] = ([
  ["BL_LFoot", 4.03], ["BL_RFoot", 4], ["BR_LFoot", 4.47], ["BR_RFoot", 3.93], ["F_Lfoot", 3.4], ["F_Rfoot", 3.37],
  ["L_090_Lfoot", 3.6], ["L_090_Rfoot", 3.9], ["R_090_Lfoot", 3.57], ["R_090_Rfoot", 3.27],
] as const).map(([n, t]) => [`M_interaction_bench_into_${n}`, t] as const);
/** getting up to stand, and to walk straight off */
export const RISE = "M_interaction_bench_out_to_stand", RISE_GO = "M_interaction_bench_out_to_walk";
/** how far in front of the hips (over the seat) the clip's own origin is, m, for someone 1.75 m tall */
export const SEAT_FWD = 0.16;
/** how finely a clip's way over the ground is kept, a second */
export const SEAT_HZ = 15;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * A sitting-down (or getting-up) clip's own path over the ground, as the seat sees it: [to the sitter's left,
 * ahead of them, turned from how they'll sit] `SEAT_HZ` times a second, in metres for somebody of the rig's own
 * height and radians. A sitting-down clip's is from where it ends; a getting-up clip's from where it begins.
 */
export function seatPath(c: Character, name: string, up = false): Float32Array | null {
  const clip = c.clip(name), u = clip?.userData as { root?: { p: ArrayLike<number>; yaw: ArrayLike<number> }; fps?: number } | undefined;
  if (!clip || !u?.root || u.root.yaw.length < 2) return null;
  const { p, yaw } = u.root, fps = u.fps ?? 30, last = yaw.length - 1, o = up ? 0 : last, n = Math.floor(clip.duration * SEAT_HZ) + 1;
  const cs = Math.cos(yaw[o]!), sn = Math.sin(yaw[o]!), path = new Float32Array(n * 3);
  let turn = 0;
  // (from the end it's measured from, so the turn's counted on round and never jumps by a whole one)
  for (let j = 0; j < n; j++) {
    const i = up ? j : n - 1 - j, f = Math.min(last, Math.round(i / SEAT_HZ * fps)), x = p[f * 3]! - p[o * 3]!, z = p[f * 3 + 2]! - p[o * 3 + 2]!;
    turn += wrap(yaw[f]! - yaw[o]! - turn);
    path[i * 3] = x * cs - z * sn; path[i * 3 + 1] = x * sn + z * cs; path[i * 3 + 2] = turn;
  }
  return path;
}

/** somewhere to sit: where the hips go, on the floor under them, and which way it faces; `tight`: a chair at a table, no room to walk up in front */
export interface SeatAt { x: number; y: number; z: number; yaw: number; tight?: boolean; /** a bench drawn up to a table: getting up, this far back over it, m, to where there's room to stand */ back?: number; /** a cushion on the ground, its top this far above the floor, m: sat on with the legs folded (engine/animation/FloorSit) */ low?: number; /** and what the folded legs lie on (a mattress as deep as they are), as far above it (default: the floor) */ legs?: number }

/** One person sitting down, sat, and getting up: which clip they're in, and where it has them. */
export class SeatMove {
  state: "down" | "sat" | "up" = "sat";
  /** where the clip has them */
  x: number; y: number; z: number; heading: number;
  private clip = SEAT;
  private from = 0;
  private lowers = 0;
  private t = 0;
  private path: Float32Array | null = null;
  private off = [0, 0, 0];
  private done = 1;
  private readonly at: { x: number; z: number };
  private readonly y0: number;

  constructor(private readonly c: Character, readonly seat: SeatAt, from: { x: number; y: number; z: number; heading: number }) {
    const f = SEAT_FWD * c.scale;
    this.at = { x: seat.x + Math.sin(seat.yaw) * f, z: seat.z + Math.cos(seat.yaw) * f };
    this.x = from.x; this.y = this.y0 = from.y; this.z = from.z; this.heading = from.heading;
    const dx = from.x - this.at.x, dz = from.z - this.at.z, cs = Math.cos(seat.yaw), sn = Math.sin(seat.yaw), k = c.scale;
    const lx = (dx * cs - dz * sn) / k, lz = (dx * sn + dz * cs) / k, ly = wrap(from.heading - seat.yaw);
    let best = 1.1, pick = "";
    for (const [one, lowers] of SIT) {
      const path = seatPath(c, one);
      if (!path) continue;
      for (let i = Math.max(0, Math.round((lowers - 1.9) * SEAT_HZ)), end = Math.min(path.length / 3 - 1, Math.round((lowers - 0.35) * SEAT_HZ)); i <= end; i++) {
        const cost = Math.hypot(lx - path[i * 3]!, lz - path[i * 3 + 1]!) + 0.22 * Math.abs(wrap(ly - path[i * 3 + 2]!));
        if (cost < best) { best = cost; pick = one; this.lowers = lowers; this.path = path; this.from = i / SEAT_HZ; this.off = [lx - path[i * 3]!, lz - path[i * 3 + 1]!, wrap(ly - path[i * 3 + 2]!)]; }
      }
    }
    if (!pick) {
      // (none of them comes up to it from here: turned and lowered onto it)
      const [one, lowers] = SIT[4]!;
      if (c.clipLength(one) > 0) { pick = one; this.lowers = lowers; this.from = lowers - 0.75; this.off = [lx, lz, ly]; }
    }
    if (pick) { this.clip = pick; this.state = "down"; this.done = 0; }
  }

  /** its clip: play it (`from` seconds in) when it's changed */
  get playing(): { name: string; from: number; fade: number } { return { name: this.clip, from: this.state === "down" ? this.from : 0, fade: this.state === "sat" ? 0.45 : 0.3 }; }
  /** all the way down (the clip goes on a good while after, settling) */
  get sat(): boolean { return this.state === "sat" || (this.state === "down" && this.from + this.t > this.lowers + 1.2); }

  /** Up, and off (`go`: straight into a walk). */
  rise(go = false): void {
    if (this.state === "up") return;
    const up = go && !this.seat.back && this.c.clipLength(RISE_GO) > 0 ? RISE_GO : RISE;
    if (!(this.c.clipLength(up) > 0)) { this.state = "up"; this.clip = SEAT; this.t = 1e3; return; }
    this.state = "up"; this.clip = up; this.t = this.from = 0; this.path = this.seat.tight ? null : seatPath(this.c, up, true);
  }

  /** `dt` on. False once they're up, and on their own feet again. */
  step(dt: number): boolean {
    this.t += dt;
    const c = this.c, { seat } = this;
    let x = 0, z = 0, turn = 0;
    if (this.state !== "sat" && this.path) {
      const path = this.path, f = Math.min(path.length / 3 - 1.001, Math.max(0, (this.from + this.t) * SEAT_HZ)), i = Math.floor(f), k = f - i, a = i * 3;
      x = path[a]! + (path[a + 3]! - path[a]!) * k; z = path[a + 1]! + (path[a + 4]! - path[a + 1]!) * k; turn = path[a + 2]! + (path[a + 5]! - path[a + 2]!) * k;
    }
    if (this.state === "down") {
      // what he was off its path by is made up as it brings him in
      this.done = Math.max(this.done, Math.min(1, this.t / (this.path ? 1.3 : 0.7)));
      const left = 1 - this.done * this.done * (3 - 2 * this.done);
      x += this.off[0]! * left; z += this.off[1]! * left; turn += this.off[2]! * left;
      if (this.from + this.t > c.clipLength(this.clip) - 0.45) { this.state = "sat"; this.clip = SEAT; }
    }
    // (on his feet first, near enough, then back over the bench)
    if (this.state === "up" && seat.back) { const q = Math.min(1, Math.max(0, (this.t - 0.7) / 1.15)); z -= seat.back / c.scale * q * q * (3 - 2 * q); }
    const k = c.scale, cs = Math.cos(seat.yaw), sn = Math.sin(seat.yaw);
    this.x = this.at.x + (x * cs + z * sn) * k;
    this.z = this.at.z + (z * cs - x * sn) * k;
    this.y = this.y0 + (seat.y - this.y0) * (this.state === "down" ? this.done : 1);
    this.heading = wrap(seat.yaw + turn);
    return !(this.state === "up" && this.t > (this.clip === RISE_GO ? 1.3 : this.clip === RISE ? 1.9 : 0));
  }
}
