import { fair } from "../../world/real/sea/shape";

/**
 * The way aboard and off again, foot by foot: each foot goes to its place and stays there till it's its turn, the hips going on over whichever
 * has the weight. Pure numbers, in the boat's own frame (a foot that's put down ashore is kept in the world's by whoever plays it).
 */
export type V3 = [number, number, number];
export interface Foothold { at: V3; /** put down off the boat: it stays where it is there while the boat moves */ ashore?: boolean; /** seconds longer over it than a walking step */ slow?: number; /** which foot; else the other one from the last */ foot?: 0 | 1; /** the way it points; else along the way */ yaw?: number; /** how much it's crouched there, m */ low?: number; /** the last of them, and they stand up there */ stands?: boolean }
export interface Fall { foot: 0 | 1; from: Foothold; to: Foothold; t0: number; t1: number; yaw0: number; yaw1: number }
export interface Moment { hip: V3; yaw: number; feet: [V3, V3]; yaws: [number, number]; heels: [number, number]; /** which holds each foot's between, and how far: for the ones ashore */ on: [Foothold, Foothold]; to: [Foothold, Foothold]; k: [number, number]; twist: number }
const smooth = (u: number): number => { const x = Math.min(1, Math.max(0, u)); return x * x * x * (x * (x * 6 - 15) + 10); };
const turn = (a: number, b: number): number => { const d = b - a; return a + d - Math.PI * 2 * Math.round(d / (Math.PI * 2)); };

/** Ordinary steps from `a` to `b` (the middle between the feet), by `foot` first; the last one brings both to `b`. */
export function stroll(a: V3, b: V3, foot: 0 | 1, o: { stride?: number; apart?: number; ashore?: boolean } = {}): Foothold[] {
  const dx = b[0] - a[0], dz = b[2] - a[2], d = Math.hypot(dx, dz), n = Math.max(1, Math.round(d / (o.stride ?? 0.56))), out: Foothold[] = []; if (d < 0.12) return out;
  const nx = dz / d, nz = -dx / d, w = o.apart ?? 0.09; let f = foot;
  for (let i = 1; i <= n; i++) { const k = i / n, e = (f === 0 ? 1 : -1) * w; out.push({ at: [a[0] + dx * k + nx * e, a[1] + (b[1] - a[1]) * k, a[2] + dz * k + nz * e], foot: f, ashore: o.ashore, yaw: Math.atan2(dx, dz) }); f = f === 0 ? 1 : 0; }
  return out;
}

export class Steps {
  readonly falls: Fall[] = [];
  readonly total: number;
  private readonly hx: (t: number) => number; private readonly hy: (t: number) => number; private readonly hz: (t: number) => number;
  /** when the last foot's down */ private readonly down: number;
  private readonly m: Moment;

  /** `start`: both feet as they are; `yaw`: the way they face; `then`: every step after; `end`: facing so at the last; `hipUp`: how high the hips are over a foot, standing. */
  constructor(readonly start: [Foothold, Foothold], private readonly yaw0: number, then: readonly Foothold[], private readonly end: number, private readonly hipUp: number, pace = 1, hip0?: V3) {
    const now: [Foothold, Foothold] = [start[0], start[1]], yaws: [number, number] = [start[0].yaw ?? yaw0, start[1].yaw ?? yaw0]; let t = 0.12, last: 0 | 1 = 1;
    const keys: [number, V3][] = [[0, hip0 ?? this.over(now[0], now[1], 0.5, 1)]]; let face = yaw0;
    for (const [i, h] of then.entries()) {
      const foot: 0 | 1 = h.foot ?? (last === 0 ? 1 : 0), from = now[foot], hold = now[foot === 0 ? 1 : 0], far = Math.hypot(h.at[0] - from.at[0], h.at[2] - from.at[2]), rise = Math.abs(h.at[1] - hold.at[1]), want = h.yaw ?? (i === then.length - 1 ? end : face), y1 = face + Math.min(1.5, Math.max(-1.5, turn(face, want) - face));
      // (turning about takes two steps and its time)
      const dur = Math.max(0.2 + 0.36 * Math.abs(y1 - face), 0.32 + 0.12 * Math.min(2, far) + 0.16 * Math.max(0, far - 0.7) + 0.34 * rise + (h.slow ?? 0)) * pace; this.falls.push({ foot, from, to: h, t0: t, t1: t + dur, yaw0: yaws[foot], yaw1: y1 });
      // (over the foot that's down as the other goes by; between the two as it lands)
      keys.push([t + dur * 0.5, this.over(hold, hold, 0.5, rise > 0.4 ? 0.95 : 1, h.low)]); { const mid = keys[keys.length - 1]![1], to = this.over(hold, h, 0.5, 0.975, h.low); mid[0] += (to[0] - mid[0]) * 0.35; mid[2] += (to[2] - mid[2]) * 0.35; keys.push([t + dur, to]); }
      face = y1;
      now[foot] = h; yaws[foot] = this.falls[this.falls.length - 1]!.yaw1; last = foot; t += dur + 0.03;
    }
    this.down = t; this.total = t + (0.24 + 0.36 * Math.abs(turn((yaws[0] + yaws[1]) / 2, end) - (yaws[0] + yaws[1]) / 2)) * pace; { const up = this.over(now[0], now[1], 0.5, 1); if (then[then.length - 1]?.ashore || then[then.length - 1]?.stands) up[1] += 0.058; keys.push([this.total, up]); }
    const line = (k: 0 | 1 | 2) => fair(keys.map(([a, p]) => [a, p[k]] as const)); this.hx = line(0); this.hy = line(1); this.hz = line(2);
    this.m = { hip: [0, 0, 0], yaw: yaw0, feet: [[...start[0].at], [...start[1].at]], yaws: [yaw0, yaw0], heels: [0, 0], on: [start[0], start[1]], to: [start[0], start[1]], k: [0, 0], twist: 0 };
  }
  private over(a: Foothold, b: Foothold, k: number, tall: number, low = 0): V3 { const lo = Math.min(a.at[1], b.at[1]); return [a.at[0] + (b.at[0] - a.at[0]) * k, lo + this.hipUp * tall - low, a.at[2] + (b.at[2] - a.at[2]) * k]; }
  /** as it is `t` seconds in */
  at(t: number): Moment {
    const m = this.m, T = Math.min(this.total, Math.max(0, t)); m.hip[0] = this.hx(T); m.hip[1] = this.hy(T); m.hip[2] = this.hz(T); m.twist = 0;
    for (const f of [0, 1] as const) { m.on[f] = m.to[f] = this.start[f]; m.k[f] = 0; m.heels[f] = 0; const p = this.start[f].at; m.feet[f][0] = p[0]; m.feet[f][1] = p[1]; m.feet[f][2] = p[2]; m.yaws[f] = this.start[f].yaw ?? this.yaw0; }
    for (const s of this.falls) {
      if (T < s.t0) continue; const f = s.foot, u = (T - s.t0) / (s.t1 - s.t0), k = smooth(u), a = s.from.at, b = s.to.at, up = Math.max(0, b[1] - a[1]), down = Math.max(0, a[1] - b[1]);
      m.on[f] = s.from; m.to[f] = s.to; m.k[f] = Math.min(1, k);
      // (up first and then over, or over and then down: never through the rail)
      const ky = smooth(up > 0.2 ? u * 1.7 : down > 0.2 ? u * 1.7 - 0.7 : u), kk = up > 0.2 ? smooth(u * 1.35 - 0.35) : down > 0.2 ? smooth(u * 1.35) : k; m.k[f] = Math.min(1, kk);
      m.feet[f][0] = a[0] + (b[0] - a[0]) * kk; m.feet[f][2] = a[2] + (b[2] - a[2]) * kk; m.feet[f][1] = a[1] + (b[1] - a[1]) * ky + (u > 0 && u < 1 ? Math.sin(Math.PI * u) ** 1.4 * (0.09 + 0.12 * Math.min(1, up + down)) : 0); m.yaws[f] = s.yaw0 + (s.yaw1 - s.yaw0) * k;
      m.heels[f] = u > 0 && u < 1 ? 0.62 * Math.sin(Math.PI * Math.min(1, u * 1.5)) * (u < 0.667 ? 1 : 0) - 0.12 * Math.sin(Math.PI * Math.max(0, u * 1.6 - 0.6)) * (down > 0.2 ? 0 : 1) : 0; if (u > 0 && u < 1) m.twist = (f === 0 ? -1 : 1) * 0.11 * Math.sin(Math.PI * u);
    }
// (the hips face between the feet, and the last of the way round once they're both down)
    const mid = (m.yaws[0] + m.yaws[1]) / 2, k = smooth((T - this.down) / Math.max(0.05, this.total - this.down)); m.yaw = mid + (turn(mid, this.end) - mid) * k; return m;
  }
}
