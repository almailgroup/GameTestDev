/**
 * Terminal 2's own frame, that its inside is laid out in: `u` along its landward front (east, then a little
 * north), `v` out of that front towards the car park, metres from the building's middle; and its glass walls
 * in that frame, as the outside has them (../siteAirport.ts). Pure (no three.js).
 */
import { T2_MID } from "../sitesAirport";
import { shells, T2_GLASS, type Shell } from "../siteAirport";

export type P2 = [number, number];
export const TURN = 29 * Math.PI / 180;
const C = Math.cos(TURN), S = Math.sin(TURN);
export const MID = T2_MID;
/** the floors: the ground floor (halls on the town's side, the baggage hall), the upper one (level with the bridges to the planes), and what the outside's heights are counted from */
export const F0 = 35.41, G = 34.66, U = F0 + 5.2;
export const toWorld = (u: number, v: number): P2 => [MID[0] + u * C + v * S, MID[1] - u * S + v * C];
export const toLocal = (x: number, z: number): P2 => { const a = x - MID[0], b = z - MID[1]; return [a * C - b * S, a * S + b * C]; };

const lerp = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const local = (p: readonly number[]): P2 => [p[0]! * C - p[1]! * S, p[0]! * S + p[1]! * C];

/** a line with its length told off along it */
export class Line {
  readonly at: number[] = [0];
  constructor(readonly pts: readonly P2[]) { for (let k = 1; k < pts.length; k++) this.at.push(this.at[k - 1]! + Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1])); }
  get length(): number { return this.at[this.at.length - 1]!; }
  private seg(a: number): number { let k = 1; while (k < this.pts.length - 1 && this.at[k]! < a) k++; return k; }
  p(a: number): P2 { const k = this.seg(a), t = (a - this.at[k - 1]!) / (this.at[k]! - this.at[k - 1]! || 1); return lerp(this.pts[k - 1]!, this.pts[k]!, t); }
  /** which way it runs there (unit), rounded over a few metres */
  dir(a: number): P2 { const p = this.p(Math.max(0, a - 6)), q = this.p(Math.min(this.length, a + 6)), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; }
  /** `d` m to its right (looking along it, u right and v down: the right is [-dir v, dir u]) */
  off(a: number, d: number): P2 { const p = this.p(a), t = this.dir(a); return [p[0] - t[1] * d, p[1] + t[0] * d]; }
  near(p: P2): { a: number; d: number } {
    let best = { a: 0, d: Infinity };
    for (let k = 1; k < this.pts.length; k++) {
      const a = this.pts[k - 1]!, b = this.pts[k]!, dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
      if (d < best.d) best = { a: this.at[k - 1]! + (this.at[k]! - this.at[k - 1]!) * t, d };
    }
    return best;
  }
}

const secs = shells();
export const SHELLS: readonly Shell[] = secs;
/** the glass of a front (0 the north-east's, 1 the town's, 2 the west's), its panes' corners in order, and how high over F0 it goes */
export function glassOf(sector: 0 | 1 | 2): { line: Line; tops: number[] } {
  const sh = secs[sector]!, pts: P2[] = [], tops: number[] = [];
  for (let i = 0; i <= T2_GLASS.panes; i++) { const t = T2_GLASS.t0 + (1 - 2 * T2_GLASS.t0) * i / T2_GLASS.panes, s = sh.inset(t, T2_GLASS.back); pts.push(local(sh.plan(t, s))); tops.push(sh.at(t, s)[1] - 0.9); }
  return { line: new Line(pts), tops };
}
/** the part of a line between two places along it */
export function cut(l: Line, a: number, b: number, step = 6): Line {
  const n = Math.max(2, Math.ceil((b - a) / step)), pts: P2[] = [];
  for (let k = 0; k <= n; k++) pts.push(l.p(a + (b - a) * k / n));
  return new Line(pts);
}
/** a shell's underside at (t, s), in this frame: u, height over F0, v */
export function under(sector: number, t: number, s: number): [number, number, number] { const p = secs[sector]!.at(t, s), q = local([p[0], p[2]]); return [q[0], p[1] - 1.35, q[1]]; }
/** where along a front (0 … 1) and how far in it is, about */
export function shellAt(sector: number, u: number, v: number): { t: number; s: number } {
  const sh = secs[sector]!;
  let b = { t: 0.5, s: 0.5 }, bd = Infinity;
  const look = (t0: number, t1: number, s0: number, s1: number, n: number, m: number): void => { for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const t = t0 + (t1 - t0) * i / n, s = s0 + (s1 - s0) * j / m, q = local(sh.plan(t, s)), d = (q[0] - u) ** 2 + (q[1] - v) ** 2; if (d < bd) { bd = d; b = { t, s }; } } };
  look(0, 1, 0, 1, 52, 10);
  for (let r = 0, w = 0.02; r < 4; r++, w /= 4) look(Math.max(0, b.t - w), Math.min(1, b.t + w), Math.max(0, b.s - w * 5), Math.min(1, b.s + w * 5), 8, 8);
  return b;
}
/** how high the shell's underside is over a place, m over F0 */
export function roofOver(sector: number, u: number, v: number): number { const { t, s } = shellAt(sector, u, v); return under(sector, t, s)[1]; }

/** how high the paving before the town's doors is over the ground floor, `q` m out from the glass by `u`: 1 in 20 down, till it's a kerb's height over the road (which lies lower the further east) */
export const fall = (q: number, u: number): number => Math.max(-0.01 - 0.05 * Math.max(0, q), Math.min(-0.012, -0.248 - 0.0018 * u));
