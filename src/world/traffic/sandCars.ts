import * as THREE from "three";
import { CarMesh, PART, type LampSpot, type Look, type V3 } from "./carMesh";
import type { WheelSpot } from "./wheels";
import { setWheelShapes, type WheelLevel } from "./wheelShapes";
import { BUGGY, isSandKind, QUAD } from "./sandKinds";
import { catalogModel } from "./catalog";

/**
 * The camps' buggy and quad bike, drawn in code: shapes of this game's own, no maker's. The buggy is a two-seat sand car, a
 * welded tube frame with a cage over it, long arms and springs out to its wheels, its engine open behind the seats, and a whip
 * with a pennant so that it's seen over a crest; the quad a plain sturdy one, racks before and behind.
 *
 * Each is made three times over, fewer sides to its tubes each time (near: its rig, for driving and close by; further off; far).
 * Frame: front +z, +x its left, wheels on y = 0, as every vehicle's.
 */

const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const flipX = (p: V3): V3 => [-p[0], p[1], p[2]];

/** a path's corners rounded: each bent over `r` m of it, as a tube bender leaves it */
function bent(p: readonly V3[], r: number, k: number): V3[] {
  if (k < 2 || p.length < 3) return [...p];
  const out: V3[] = [p[0]!];
  for (let i = 1; i + 1 < p.length; i++) {
    const a = p[i - 1]!, b = p[i]!, c = p[i + 1]!, la = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), lc = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]);
    const q = mix(b, a, Math.min(0.45, r / la)), s = mix(b, c, Math.min(0.45, r / lc));
    for (let j = 0; j <= k; j++) { const t = j / k; out.push(mix(mix(q, b, t), mix(b, s, t), t)); }
  }
  out.push(p[p.length - 1]!);
  return out;
}

/** how finely it's made: 0 near, 1 further off, 2 far */
type Fine = 0 | 1 | 2;
class Shop {
  readonly m = new CarMesh();
  constructor(readonly fine: Fine) {}
  private get sides(): number { return [8, 5, 3][this.fine]!; }
  tube(p: readonly V3[], r: number, l: Look, bend = 0.07): void { this.m.tube(bent(p, bend, this.fine === 0 ? 4 : this.fine === 1 ? 2 : 0), r, l, this.sides); }
  /** on both sides */
  pair(p: readonly V3[], r: number, l: Look, bend = 0.07): void { this.tube(p, r, l, bend); this.tube(p.map(flipX), r, l, bend); }
  rod(a: V3, b: V3, r: number, l: Look): void { this.m.tube([a, b], r, l, this.sides); }
  box(c: V3, h: V3, r: number, l: Look, o: { yaw?: number; pitch?: number; roll?: number } = {}): void { this.m.rbox(c, h, r, l, { ...o, k: this.fine === 0 ? 3 : 1 }); }
  /** A sheet of corners, its front the side away from `from`; `both`: a back to it as well. */
  sheet(P: V3[][], l: Look | ((i: number, j: number) => Look | null), from: V3, both = false): void {
    let out = 0;
    for (let i = 0; i + 1 < P.length; i++) for (let j = 0; j + 1 < P[0]!.length; j++) {
      const a = P[i]![j]!, b = P[i]![j + 1]!, d = P[i + 1]![j]!, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      out += (u[1]! * v[2]! - u[2]! * v[1]!) * (a[0] - from[0]) + (u[2]! * v[0]! - u[0]! * v[2]!) * (a[1] - from[1]) + (u[0]! * v[1]! - u[1]! * v[0]!) * (a[2] - from[2]);
    }
    const s = typeof l === "function" ? l : () => l;
    this.m.grid(P, s, { flip: out < 0 });
    if (both) this.m.grid(P, s, { flip: out >= 0 });
  }
  /** A round lamp facing along `dir`. */
  lamp(c: V3, r: number, part: typeof PART[keyof typeof PART], dir: V3 = [0, 0, 1], rim = "#1b1c1e"): void {
    const n = [16, 9, 6][this.fine]!, red = part === PART.TAIL || part === PART.BRAKE;
    this.m.lathe(c, dir, [[r * 0.5, -r * 0.9], [r * 1.08, -r * 0.25], [r * 1.12, 0.012], [r, 0.014]], n, { color: rim, gloss: 0.4 });
    this.m.lathe(c, dir, [[r, 0.006], [r * 0.6, 0.02], [0.0005, 0.026]], n, { color: red ? "#7c1210" : "#e9edf0", part, gloss: 0.7 });
    this.m.lamps.push({ p: [c[0] + dir[0] * 0.03, c[1] + dir[1] * 0.03, c[2] + dir[2] * 0.03], dir, size: r * 1.6, part });
  }
}

const FRAME: Look = { color: "#1e2022", gloss: 0.45 }, PAINT: Look = { color: "#ffffff", part: PART.PAINT, gloss: 0.35 }, BLACK: Look = { color: "#17181a", gloss: 0.18 }, METAL: Look = { color: "#9aa0a4", gloss: 0.6 },
  DARK: Look = { color: "#2b2d30", gloss: 0.3 }, VINYL: Look = { color: "#222327", gloss: 0.22, part: PART.INTERIOR }, FLOOR: Look = { color: "#36383a", gloss: 0.3, part: PART.INTERIOR }, SPRING: Look = { color: "#d6cf3a", gloss: 0.4 };

/** the whip: a springy pole with a pennant, a lamp at its tip */
function whip(s: Shop, at: V3, tall: number): void {
  const lean = 0.09;
  s.rod(at, [at[0], at[1] + 0.12, at[2]], 0.014, METAL);
  s.tube([[at[0], at[1] + 0.12, at[2]], [at[0], at[1] + tall * 0.55, at[2] - lean * tall * 0.3], [at[0], at[1] + tall, at[2] - lean * tall]], 0.0065, { color: "#e8e6df", gloss: 0.3 }, 0.4);
  const top: V3 = [at[0], at[1] + tall - 0.03, at[2] - lean * tall], n = s.fine === 0 ? 7 : 3, P: V3[][] = [];
  for (let i = 0; i <= 1; i++) { const row: V3[] = []; for (let j = 0; j <= n; j++) { const t = j / n; row.push([top[0] + Math.sin(t * 5.2) * 0.035 * t, top[1] - 0.12 * t - i * 0.27 * (1 - t), top[2] - 0.02 - t * 0.4]); } P.push(row); }
  s.sheet(P, { color: "#ef6a12", gloss: 0.1 }, [at[0] - 1, top[1], top[2]], true);
}

/** a bucket seat: its base, its back leant to `lean`, wings to both, a headrest, a four-point harness */
function seat(s: Shop, x: number, y: number, z: number, lean: number, trim: string): void {
  const up = (h: number, out: number): V3 => [x, y + 0.06 + h * Math.cos(lean) + out * Math.sin(lean), z - 0.19 - h * Math.sin(lean) + out * Math.cos(lean)];
  s.box([x, y - 0.03, z + 0.05], [0.2, 0.07, 0.245], 0.05, VINYL, { pitch: -0.1 });
  for (const e of [-1, 1]) s.box([x + e * 0.205, y + 0.025, z + 0.06], [0.045, 0.075, 0.22], 0.04, VINYL, { pitch: -0.1 });
  const b = up(0.29, -0.07);
  s.box(b, [0.19, 0.3, 0.055], 0.05, VINYL, { pitch: -lean });
  for (const e of [-1, 1]) s.box([x + e * 0.2, b[1] - 0.03, b[2] + 0.045], [0.045, 0.23, 0.075], 0.04, VINYL, { pitch: -lean });
  const h = up(0.665, -0.06);
  s.box(h, [0.12, 0.085, 0.05], 0.04, VINYL, { pitch: -lean });
  if (s.fine > 1) return;
  // (its middle in the trim's colour, stitched panels)
  const T: Look = { color: trim, gloss: 0.15, part: PART.INTERIOR };
  for (let i = 0; i < 3; i++) s.box(up(0.13 + i * 0.155, -0.022), [0.115, 0.066, 0.012], 0.011, T, { pitch: -lean });
  s.box([x, y + 0.043, z + 0.08], [0.125, 0.01, 0.15], 0.009, T, { pitch: -0.1 });
  if (s.fine > 0) return;
  for (const e of [-1, 1]) {
    const p = [up(0.55, 0.0), up(0.4, 0.012), up(0.12, 0.012), [x, y + 0.075, z - 0.02] as V3].map((q, i): V3 => [x + e * [0.085, 0.1, 0.075, 0.03][i]!, q[1], q[2]]);
    const P: V3[][] = [-1, 1].map(w => p.map((q): V3 => [q[0] + w * 0.021, q[1], q[2]]));
    s.sheet(P, { color: "#b52a20", gloss: 0.1, part: PART.INTERIOR }, [x, y - 1, z - 1]);
  }
}

// ---- the buggy ---------------------------------------------------------------------------------------

const B = { x: 0.74, zf: 1.2, zb: -1.06, r: 0.37 };
function buggy(fine: Fine, links: boolean): CarMesh {
  const s = new Shop(fine), m = s.m, T = 0.021;
  // the frame: rails along the floor and at the hip, drawn in to the nose; the cage over the seats
  s.pair([[0.36, 0.36, -1.34], [0.44, 0.33, -0.86], [0.47, 0.33, 0.78], [0.25, 0.42, 1.44]], T, FRAME);
  s.pair([[0.33, 0.8, -1.4], [0.6, 0.68, -0.72], [0.66, 0.6, -0.1], [0.62, 0.64, 0.62], [0.27, 0.585, 1.42]], T, FRAME, 0.05);
  s.pair([[0.6, 0.65, 0.68], [0.55, 1.1, 0.5], [0.5, 1.66, -0.02], [0.49, 1.75, -0.5], [0.53, 1.62, -0.78], [0.58, 0.7, -0.76]], 0.024, PAINT, 0.12);
  s.pair([[0.5, 1.68, -0.72], [0.36, 1.05, -1.3], [0.33, 0.8, -1.4]], T, PAINT);
  for (const [y, z, x] of [[1.665, -0.04, 0.5], [1.745, -0.5, 0.49], [1.56, -0.77, 0.535], [1.02, 0.53, 0.56], [0.33, 0.76, 0.47], [0.33, -0.84, 0.44], [0.33, -0.1, 0.47], [0.42, 1.44, 0.25], [0.585, 1.42, 0.27], [0.8, -1.4, 0.33], [0.36, -1.34, 0.36]] as const) s.rod([x, y, z], [-x, y, z], T * 0.95, y > 1 ? PAINT : FRAME);
  s.pair([[0.47, 0.33, 0.1], [0.655, 0.6, 0.0]], T, FRAME); s.pair([[0.45, 0.33, -0.62], [0.6, 0.68, -0.7]], T, FRAME); s.pair([[0.46, 0.33, 0.7], [0.6, 0.64, 0.66]], T, FRAME);
  s.pair([[0.26, 0.42, 1.43], [0.27, 0.585, 1.42]], T, FRAME); s.pair([[0.36, 0.36, -1.32], [0.33, 0.8, -1.4]], T, FRAME); s.pair([[0.53, 1.5, -0.77], [0.0, 0.92, -0.78]], T * 0.8, PAINT);
  // before and behind: hoops for whatever it meets
  s.tube([[0.25, 0.44, 1.42], [0.23, 0.46, 1.62], [-0.23, 0.46, 1.62], [-0.25, 0.44, 1.42]], 0.024, FRAME); s.tube([[0.27, 0.585, 1.41], [0.23, 0.64, 1.6], [-0.23, 0.64, 1.6], [-0.27, 0.585, 1.41]], 0.02, FRAME);
  s.pair([[0.16, 0.46, 1.62], [0.15, 0.64, 1.6]], 0.016, FRAME);
  s.tube([[0.34, 0.42, -1.36], [0.31, 0.44, -1.62], [-0.31, 0.44, -1.62], [-0.34, 0.42, -1.36]], 0.024, FRAME); s.tube([[0.31, 0.44, -1.6], [0.29, 0.76, -1.56], [-0.29, 0.76, -1.56], [-0.31, 0.44, -1.6]], 0.02, FRAME);
  // the nose: a smooth cowl from the bumper to the dash, a raised rib down its middle
  const nz = fine === 0 ? 12 : fine === 1 ? 6 : 3, nx = fine === 0 ? 14 : fine === 1 ? 8 : 4, cowl: V3[][] = [];
  for (let i = 0; i <= nz; i++) {
    const t = i / nz, z = 1.41 - t * 0.79, w = 0.3 + 0.31 * Math.sin(t * 1.35), y = 0.605 + 0.26 * Math.pow(t, 0.72), row: V3[] = [];
    for (let j = 0; j <= nx; j++) { const a = (j / nx) * 2 - 1, e = Math.abs(a); row.push([a * w, y + (0.075 + 0.05 * t) * (1 - Math.pow(e, 2.6 + 1.6 * t)) + 0.022 * Math.exp(-((a / 0.2) ** 2)) - (e > 0.85 ? (e - 0.85) * (0.5 + 0.8 * t) : 0), z + 0.11 * (1 - e * e) * (1 - t)]); }
    cowl.push(row);
  }
  s.sheet(cowl, (_i, j) => { const a = Math.abs(((j + 0.5) / nx) * 2 - 1); return a > 0.36 && a < 0.5 ? { color: "#17181a", gloss: 0.4 } : PAINT; }, [0, 0.2, 1], fine === 0);
  // (the nose's own face, its grille and its lamps)
  s.box([0, 0.535, 1.475], [0.235, 0.085, 0.03], 0.028, DARK);
  if (fine < 2) for (let i = -2; i <= 2; i++) s.box([0, 0.535 + i * 0.027, 1.506], [0.085, 0.0055, 0.004], 0.004, METAL);
  for (const e of [-1, 1]) s.lamp([e * 0.165, 0.542, 1.512], 0.052, PART.HEAD);
  // the sides: a panel between the rails, cut away low to climb in over
  for (const e of [-1, 1]) {
    const P: V3[][] = [], n = fine === 2 ? 3 : 9;
    for (let i = 0; i <= 2; i++) { const row: V3[] = []; for (let j = 0; j <= n; j++) { const t = j / n, z = 0.64 - t * 1.34, [rx, top] = z > -0.1 ? [0.62 + (0.62 - z) * 0.0555, 0.64 - (0.62 - z) * 0.0555] : [0.66 + (z + 0.1) * 0.097, 0.6 - (z + 0.1) * 0.129], k = i / 2, bulge = Math.sin(k * Math.PI) * 0.03; row.push([e * (0.475 + (rx - 0.475) * k + bulge), 0.35 + (top - 0.35) * k, z]); } P.push(row); }
    s.sheet(P, (i, _j) => i === 0 ? { color: "#1c1d1f", gloss: 0.35 } : PAINT, [0, 0.5, 0], fine === 0);
    // (a wing behind it, up over the hip of the seat)
    const Q: V3[][] = []; for (let i = 0; i <= 2; i++) { const row: V3[] = []; for (let j = 0; j <= 4; j++) { const t = j / 4; const z = -0.46 - t * 0.42, [rx, ry] = z > -0.72 ? [0.66 + (z + 0.1) * 0.097, 0.6 - (z + 0.1) * 0.129] : [0.6 + (z + 0.72) * 0.397, 0.68 - (z + 0.72) * 0.176]; row.push([e * (rx + 0.02 * Math.sin((i / 2) * Math.PI) - i * 0.012), ry + (i / 2) * (0.1 + 0.16 * Math.sin(t * 2.6)), z]); } Q.push(row); }
    s.sheet(Q, PAINT, [0, 0.7, -0.6], fine === 0);
  }
  // the floor, the footwell, the wall behind the seats
  s.sheet([[[-0.46, 0.345, 0.76], [0.46, 0.345, 0.76]], [[-0.46, 0.345, -0.8], [0.46, 0.345, -0.8]]], FLOOR, [0, -1, 0], true);
  s.sheet([[[-0.45, 0.345, 0.76], [0.45, 0.345, 0.76]], [[-0.36, 0.44, 1.1], [0.36, 0.44, 1.1]], [[-0.34, 0.68, 1.16], [0.34, 0.68, 1.16]]], FLOOR, [0, 0.6, 2], fine === 0);
  s.sheet([[[-0.45, 0.35, -0.8], [0.45, 0.35, -0.8]], [[-0.55, 0.98, -0.83], [0.55, 0.98, -0.83]]], { ...FLOOR, color: "#2a2c2e" }, [0, 0.6, -2], true);
  // the dash, its clock pod and switches; a lever between the seats
  s.box([0, 0.872, 0.61], [0.46, 0.066, 0.08], 0.045, { color: "#202225", gloss: 0.25, part: PART.INTERIOR }, { pitch: 0.2 });
  s.box([0.35, 0.985, 0.6], [0.1, 0.045, 0.04], 0.03, DARK, { pitch: 0.35 });
  if (fine === 0) {
    m.lathe([0.35, 0.99, 0.556], [0, 0.34, -0.94], [[0.036, 0], [0.036, 0.006], [0.0005, 0.006]], 18, { color: "#dfe5e2", part: PART.INTERIOR, gloss: 0.5, glow: 0.12 });
    for (let i = 0; i < 5; i++) s.box([0.02 + i * 0.034, 0.905, 0.53], [0.01, 0.016, 0.006], 0.004, { color: i === 1 ? "#a8201c" : "#4b4e52", gloss: 0.4, part: PART.INTERIOR });
    s.tube([[-0.18, 0.99, 0.56], [-0.18, 1.03, 0.5], [-0.42, 1.03, 0.5], [-0.42, 0.99, 0.56]], 0.013, BLACK, 0.03);
  }
  // (its steering column)
  s.rod([0.35, 0.86, 0.6], [0.35, 1.005, 0.255], 0.016, DARK);
  s.box([0, 0.46, -0.05], [0.055, 0.12, 0.33], 0.03, { color: "#232528", gloss: 0.25, part: PART.INTERIOR });
  s.rod([0.0, 0.56, 0.12], [0.012, 0.73, 0.07], 0.008, METAL); s.box([0.012, 0.745, 0.066], [0.02, 0.028, 0.02], 0.019, BLACK);
  if (fine === 0) for (const [x, z] of [[0.24, 0.9], [0.36, 0.92], [0.45, 0.93]] as const) { s.rod([x, 0.62, z], [x, 0.48, z - 0.02], 0.007, METAL); s.box([x, 0.47, z - 0.03], [0.028, 0.038, 0.007], 0.006, METAL, { pitch: 0.5 }); }
  for (const e of [1, -1]) seat(s, e * 0.35, 0.555, -0.3, 0.3, "#8f3a22");
  // the engine, open behind them: its block, the head's fins, its pipes, the air box, a silencer; a radiator each side; the fuel can
  s.box([0, 0.56, -1.13], [0.19, 0.17, 0.19], 0.03, { color: "#5b5f62", gloss: 0.45 }); s.box([0, 0.78, -1.1], [0.14, 0.055, 0.15], 0.02, { color: "#34373a", gloss: 0.4 });
  s.box([0, 0.42, -1.0], [0.13, 0.08, 0.24], 0.04, { color: "#6e7275", gloss: 0.5 });
  if (fine < 2) for (let i = 0; i < 5; i++) s.box([0, 0.665 + i * 0.02, -1.13], [0.165, 0.005, 0.165], 0.004, METAL);
  s.box([0.2, 0.97, -0.99], [0.12, 0.075, 0.1], 0.03, BLACK); s.tube([[0.12, 0.93, -1.02], [0.04, 0.88, -1.06], [0, 0.84, -1.08]], 0.034, { color: "#101113", gloss: 0.1 });
  s.tube([[-0.1, 0.7, -1.26], [-0.15, 0.62, -1.4], [0.02, 0.6, -1.44], [0.04, 0.66, -1.45]], 0.024, { color: "#8d7f6d", gloss: 0.5 });
  m.lathe([-0.24, 0.665, -1.47], [1, 0, 0], [[0.02, -0.01], [0.066, 0], [0.07, 0.02], [0.07, 0.4], [0.066, 0.42], [0.02, 0.43]], fine === 0 ? 14 : 7, { color: "#b9bdbf", part: PART.CHROME, gloss: 0.7 });
  s.rod([-0.25, 0.665, -1.47], [-0.33, 0.68, -1.53], 0.021, METAL);
  for (const e of [-1, 1]) { s.box([e * 0.4, 0.95, -0.93], [0.115, 0.12, 0.022], 0.012, { color: "#26282a", gloss: 0.3 }, { yaw: e * 0.25 }); if (fine === 0) for (let i = -3; i <= 3; i++) s.box([e * 0.4, 0.95 + i * 0.031, -0.957], [0.1, 0.003, 0.004], 0.003, METAL, { yaw: e * 0.25 }); }
  s.box([-0.2, 1.0, -1.02], [0.085, 0.1, 0.05], 0.02, { color: "#a5241c", gloss: 0.3 });
  // the roof: a pressed sheet between the rails; a bar of lamps on its front edge
  const roof: V3[][] = []; for (let i = 0; i <= 4; i++) { const t = i / 4, z = -0.03 - t * 0.5, y = 1.684 + 0.09 * t, row: V3[] = []; for (let j = 0; j <= 12; j++) { const a = (j / 12) * 2 - 1; row.push([a * 0.5, y + 0.02 * (1 - a * a) - (j % 2 && fine === 0 ? 0.006 : 0), z]); } roof.push(row); }
  s.sheet(roof, PAINT, [0, 1, -0.3], true);
  s.box([0, 1.745, 0.0], [0.36, 0.034, 0.028], 0.014, BLACK); s.pair([[0.3, 1.67, -0.02], [0.3, 1.74, 0]], 0.009, FRAME);
  for (let i = 0; i < 6; i++) { const x = -0.29 + i * 0.116; m.lathe([x, 1.745, 0.0285], [0, 0, 1], [[0.043, 0], [0.0005, 0.008]], fine === 0 ? 12 : 6, { color: "#eef2f4", part: PART.HEAD, gloss: 0.7 }); }
  m.lamps.push({ p: [0.17, 1.745, 0.05], dir: [0, 0, 1], size: 0.1, part: PART.HEAD }, { p: [-0.17, 1.745, 0.05], dir: [0, 0, 1], size: 0.1, part: PART.HEAD });
  for (const e of [-1, 1]) s.lamp([e * 0.44, 1.2, -1.155], 0.036, PART.TAIL, [0, 0.2, -0.98]);
  s.box([0, 1.665, -0.745], [0.12, 0.014, 0.012], 0.01, { color: "#8a1512", part: PART.BRAKE, gloss: 0.5 }); m.lamps.push({ p: [0, 1.665, -0.77], dir: [0, 0, -1], size: 0.1, part: PART.BRAKE });
  // (a mirror on the driver's pillar, a grab handle)
  s.tube([[0.52, 1.24, 0.4], [0.6, 1.27, 0.42], [0.63, 1.3, 0.42]], 0.008, FRAME); s.box([0.66, 1.31, 0.42], [0.075, 0.045, 0.018], 0.017, BLACK);
  whip(s, [-0.4, 0.82, -1.36], 2.15);
  // the towers its springs hang from; and, where they aren't its rig's to move, the arms and springs themselves
  for (const z of [B.zf, B.zb]) s.pair([[0.34, 0.62, z + 0.1], [0.36, 0.86, z], [0.34, 0.62, z - 0.1]], T * 0.9, FRAME, 0.03);
  if (!links) for (const l of LINKS[BUGGY]!) {
    for (const [i, [x, z]] of [[B.x, B.zf], [-B.x, B.zf], [B.x, B.zb], [-B.x, B.zb]].entries()) { void i; const e = Math.sign(x!); s.rod([l.from[0] * e, l.from[1], z! + l.from[2]], [x! + l.to[0] * e, B.r + l.to[1], z! + l.to[2]], l.spring ? 0.04 : l.r, l.spring ? SPRING : FRAME); }
  }
  return m;
}

// ---- the quad ----------------------------------------------------------------------------------------

const Q = { x: 0.46, zf: 0.65, zb: -0.62, r: 0.285 };
function quad(fine: Fine, links: boolean): CarMesh {
  const s = new Shop(fine), m = s.m;
  /** a body lofted along z: each section's half width at the bottom and at its widest, its bottom and its top */
  const loft = (sec: readonly (readonly [z: number, w: number, y0: number, y1: number, square: number])[], l: Look): void => {
    const n = fine === 0 ? 16 : fine === 1 ? 9 : 5, k = fine === 0 ? 3 : 1, P: V3[][] = [];
    for (let i = 0; i + 1 < sec.length; i++) for (let q = 0; q < k + (i + 2 === sec.length ? 1 : 0); q++) {
      const t = q / k, u = t * t * (3 - 2 * t), a = sec[i]!, b = sec[i + 1]!, at = (c: number) => a[c]! + (b[c]! - a[c]!) * (c ? u : t), row: V3[] = [];
      for (let j = 0; j <= n; j++) { const g = Math.PI * (1 - j / n), c = Math.cos(g), si = Math.sin(g), p = at(4); row.push([at(1) * Math.sign(c) * Math.pow(Math.abs(c), p), at(2) + (at(3) - at(2)) * Math.pow(Math.max(0, si), p), at(0)]); }
      P.push(row);
    }
    s.sheet(P, l, [0, 0.55, 0]);
    s.m.cap(P[0]!, [0, 0, Math.sign(sec[0]![0] - sec[1]![0])], l); s.m.cap(P[P.length - 1]!, [0, 0, Math.sign(sec[sec.length - 1]![0] - sec[0]![0])], l);
  };
  // the frame's rails, the engine in it, its pipe
  s.pair([[0.12, 0.36, 0.82], [0.17, 0.33, 0.35], [0.17, 0.33, -0.4], [0.13, 0.52, -0.82]], 0.019, FRAME);
  s.box([0, 0.46, 0.0], [0.14, 0.14, 0.22], 0.04, { color: "#55595c", gloss: 0.45 }); s.box([0.135, 0.44, 0.03], [0.03, 0.09, 0.1], 0.028, { color: "#7d8184", gloss: 0.55 }); s.box([-0.135, 0.44, -0.02], [0.03, 0.09, 0.12], 0.028, { color: "#34373a", gloss: 0.4 });
  s.tube([[-0.1, 0.55, 0.2], [-0.19, 0.5, 0.16], [-0.2, 0.47, -0.25], [-0.2, 0.55, -0.5]], 0.02, { color: "#8d7f6d", gloss: 0.5 });
  m.lathe([-0.2, 0.56, -0.5], [0, 0.14, -0.99], [[0.02, 0], [0.052, 0.02], [0.056, 0.05], [0.056, 0.36], [0.05, 0.39], [0.018, 0.4]], fine === 0 ? 14 : 7, { color: "#2c2e30", gloss: 0.4 });
  // the tank and the nose in its paint, the long seat behind
  loft([[0.84, 0.13, 0.52, 0.72, 0.7], [0.7, 0.2, 0.5, 0.86, 0.72], [0.45, 0.21, 0.52, 0.93, 0.75], [0.2, 0.18, 0.55, 0.955, 0.75], [0.04, 0.13, 0.56, 0.9, 0.8]], PAINT);
  loft([[0.1, 0.1, 0.62, 0.9, 0.7], [-0.02, 0.145, 0.6, 0.875, 0.62], [-0.25, 0.175, 0.6, 0.86, 0.55], [-0.5, 0.185, 0.62, 0.885, 0.55], [-0.66, 0.165, 0.64, 0.905, 0.6], [-0.72, 0.1, 0.66, 0.86, 0.7]], VINYL);
  loft([[0.0, 0.13, 0.5, 0.64, 0.7], [-0.35, 0.2, 0.52, 0.66, 0.6], [-0.86, 0.19, 0.58, 0.72, 0.6], [-0.93, 0.13, 0.6, 0.69, 0.7]], PAINT);
  m.lathe([0, 0.95, 0.36], [0, 1, 0.05], [[0.045, -0.01], [0.045, 0.02], [0.036, 0.026], [0.0005, 0.026]], fine === 0 ? 14 : 7, BLACK);
  // the mudguards: each a curved sheet over its wheel with a turned-down lip, clear of it at full bump
  for (const front of [true, false]) for (const e of [-1, 1]) {
    const zc = front ? Q.zf : Q.zb, R = Q.r + 0.165, n = fine === 0 ? 12 : fine === 1 ? 7 : 4, P: V3[][] = [], from = front ? -0.25 : 0.32, to = front ? 2.3 : 2.75;
    for (let i = 0; i <= 5; i++) {
      const k = i / 5, x = e * (0.15 + k * 0.42), row: V3[] = [];
      for (let j = 0; j <= n; j++) { const a = from + (to - from) * (j / n), r = R + 0.03 * Math.sin(k * 2.4) - (i === 5 ? 0.035 : 0), flat = 0.86; row.push([x, Q.r + 0.055 + Math.sin(a) * r * flat, zc + Math.cos(a) * r * (front ? 1 : 1.02)]); }
      P.push(row);
    }
    s.sheet(P, i => i >= 4 ? { color: "#1c1d1f", gloss: 0.3 } : PAINT, [0.3 * e, Q.r, zc], true);
  }
  // footboards between them, with a peg to each
  for (const e of [-1, 1]) { s.box([e * 0.32, 0.345, 0.03], [0.125, 0.014, 0.25], 0.012, { color: "#242628", gloss: 0.3 }); if (fine < 2) for (let i = -3; i <= 3; i++) s.box([e * 0.32, 0.362, 0.03 + i * 0.062], [0.1, 0.005, 0.008], 0.004, METAL); s.rod([e * 0.44, 0.345, 0.26], [e * 0.44, 0.345, -0.2], 0.016, FRAME); s.rod([e * 0.17, 0.335, 0.1], [e * 0.44, 0.345, 0.1], 0.014, FRAME); }
  // racks before and behind, a bumper with its lamps
  const rack = (z0: number, z1: number, y: number, w: number): void => {
    s.tube([[w, y, z0], [w, y + 0.01, z1], [-w, y + 0.01, z1], [-w, y, z0], [w, y, z0]], 0.012, FRAME, 0.05);
    for (let i = 1; i < 5; i++) { const x = -w + (i / 5) * 2 * w; s.rod([x, y, z0], [x, y + 0.01, z1], 0.008, FRAME); }
    for (const x of [-w * 0.55, w * 0.55]) for (const z of [z0 * 0.8 + z1 * 0.2, z0 * 0.2 + z1 * 0.8]) s.rod([x, y, z], [x * 0.7, y - 0.2, z * 0.94], 0.01, FRAME);
  };
  rack(0.53, 0.93, 0.925, 0.35); rack(-0.74, -1.0, 0.915, 0.33);
  s.tube([[0.15, 0.4, 0.8], [0.21, 0.46, 0.98], [-0.21, 0.46, 0.98], [-0.15, 0.4, 0.8]], 0.02, FRAME); s.tube([[0.2, 0.47, 0.97], [0.22, 0.72, 0.965], [-0.22, 0.72, 0.965], [-0.2, 0.47, 0.97]], 0.016, FRAME);
  for (const e of [-1, 1]) s.lamp([e * 0.115, 0.66, 0.885], 0.047, PART.HEAD);
  s.box([0, 0.63, 0.84], [0.19, 0.075, 0.03], 0.028, DARK);
  s.lamp([0, 0.735, -0.95], 0.04, PART.TAIL, [0, 0, -1]); m.lamps.push({ p: [0, 0.735, -0.98], dir: [0, 0, -1], size: 0.08, part: PART.BRAKE });
  whip(s, [-0.29, 0.92, -0.95], 1.75);
  for (const z of [Q.zf, Q.zb]) s.pair([[0.13, 0.5, z + 0.05], [0.2, 0.68, z]], 0.016, FRAME);
  if (!links) for (const l of LINKS[QUAD]!) for (const [x, z] of [[Q.x, Q.zf], [-Q.x, Q.zf], [Q.x, Q.zb], [-Q.x, Q.zb]]) { const e = Math.sign(x!); s.rod([l.from[0] * e, l.from[1], z! + l.from[2]], [x! + l.to[0] * e, Q.r + l.to[1], z! + l.to[2]], l.spring ? 0.03 : l.r, l.spring ? SPRING : FRAME); }
  return m;
}

// ---- the arms and springs, which go up and down with the wheels ------------------------------------------

/**
 * A wheel's arm, or its spring: from a point on the frame (x out from the middle, y; z from the axle) to a point by the wheel's
 * middle (x in from it, y and z from it), turned and stretched to reach it wherever the wheel is.
 */
export interface Link { from: V3; to: V3; r: number; spring?: boolean }
const LINKS: Record<string, readonly Link[]> = {
  [BUGGY]: [
    { from: [0.4, 0.4, 0.2], to: [-0.17, -0.06, 0.02], r: 0.018 }, { from: [0.4, 0.4, -0.2], to: [-0.17, -0.06, -0.02], r: 0.018 },
    { from: [0.4, 0.6, 0.12], to: [-0.17, 0.1, 0.02], r: 0.015 }, { from: [0.4, 0.6, -0.12], to: [-0.17, 0.1, -0.02], r: 0.015 },
    { from: [0.3, 0.44, 0.05], to: [-0.15, 0, 0], r: 0.021 },
    { from: [0.36, 0.86, 0], to: [-0.27, -0.05, 0], r: 0.045, spring: true },
  ],
  [QUAD]: [
    { from: [0.16, 0.37, 0.11], to: [-0.13, -0.05, 0.015], r: 0.013 }, { from: [0.16, 0.37, -0.11], to: [-0.13, -0.05, -0.015], r: 0.013 },
    { from: [0.17, 0.5, 0.07], to: [-0.13, 0.07, 0], r: 0.011 }, { from: [0.12, 0.42, 0], to: [-0.12, 0, 0], r: 0.016 },
    { from: [0.2, 0.68, 0], to: [-0.19, -0.03, 0], r: 0.032, spring: true },
  ],
};
/** one arm a metre long up from the origin; and one spring over its damper */
function linkShapes(): { arm: THREE.BufferGeometry; spring: THREE.BufferGeometry } {
  const a = new CarMesh(); a.tube([[0, 0, 0], [0, 1, 0]], 1, FRAME, 7);
  const b = new CarMesh(), turns = 7, coil: V3[] = [];
  b.tube([[0, 0, 0], [0, 0.55, 0]], 0.34, METAL, 8); b.tube([[0, 0.5, 0], [0, 1, 0]], 0.5, { color: "#24262a", gloss: 0.4 }, 8);
  for (let i = 0; i <= turns * 9; i++) { const t = i / (turns * 9), an = t * turns * Math.PI * 2; coil.push([Math.cos(an) * 0.84, 0.12 + 0.76 * t, Math.sin(an) * 0.84]); }
  b.tube(coil, 0.17, SPRING, 5);
  for (const y of [0.1, 0.9]) b.lathe([0, y, 0], [0, 1, 0], [[0.3, -0.012], [1.02, -0.012], [1.02, 0.012], [0.3, 0.012]], 12, METAL);
  return { arm: a.geometry(), spring: b.geometry() };
}

const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
/** Where a wheel's link is (its matrix), the wheel's middle at (wx, wy, wz) in the vehicle's frame. */
export function linkMatrix(l: Link, side: number, axle: number, wx: number, wy: number, wz: number, out: THREE.Matrix4): THREE.Matrix4 {
  _p.set(l.from[0] * side, l.from[1], axle + l.from[2]);
  _d.set(wx + l.to[0] * side, wy + l.to[1], wz + l.to[2]).sub(_p);
  const L = Math.max(0.05, _d.length());
  return out.compose(_p, _q.setFromUnitVectors(Y, _d.divideScalar(L)), _s.set(l.r, L, l.r));
}

// ---- wheels ------------------------------------------------------------------------------------------

/**
 * A soft sand tyre on a dished alloy rim, `lugs` rows of blocks round it: its axle along x, its outside towards +x.
 */
function sandWheel(r: number, w: number, level: WheelLevel, paint: string, spokes: number): THREE.BufferGeometry {
  const m = new CarMesh(), near = level === "near", n = near ? 26 : level === "mid" ? 14 : 9, hw = w / 2, rim = r * 0.52, X: V3 = [1, 0, 0], RUB: Look = { color: "#1b1b1c", gloss: 0.12 };
  const prof: [number, number][] = near ? [[rim, -hw * 0.72], [r * 0.7, -hw * 0.98], [r * 0.87, -hw * 0.96], [r * 0.955, -hw * 0.7], [r * 0.965, 0], [r * 0.955, hw * 0.7], [r * 0.87, hw * 0.96], [r * 0.7, hw * 0.98], [rim, hw * 0.72]]
    : level === "far" ? [[r * 0.9, -hw], [r * 0.99, 0], [r * 0.9, hw], [rim, hw * 0.75]]
    : [[rim, -hw * 0.75], [r * 0.85, -hw], [r * 0.97, -hw * 0.6], [r * 0.97, hw * 0.6], [r * 0.85, hw], [rim, hw * 0.75]];
  m.lathe([0, 0, 0], X, prof, n, RUB, true);
  if (near) {
    // (blocks in chevrons, high enough to bite: no more than the picture has room for)
    const rows = 22;
    for (let i = 0; i < rows; i++) for (const e of [-1, 1]) {
      const a = ((i + (e > 0 ? 0.5 : 0)) / rows) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), R = r * 0.985, at = (x: number, along: number, up: number): V3 => { const y = R + up, t = along + (Math.abs(x) / hw) * 0.035; return [x, c * y - q * t, q * y + c * t]; };
      const x0 = e * hw * 0.06, x1 = e * hw * 0.86, h = r * 0.03, k = 0.017, A = at(x0, -k, h - r * 0.018), D = at(x0, k, h - r * 0.018), Bb = at(x1, -k, h * 0.25 - r * 0.018), C = at(x1, k, h * 0.25 - r * 0.018), low = -r * 0.045;
      m.look({ color: "#232324", gloss: 0.1 });
      const face = (p: V3, u: V3, v: V3, g: V3): void => { const nx = (u[1] - p[1]) * (v[2] - p[2]) - (u[2] - p[2]) * (v[1] - p[1]), ny = (u[2] - p[2]) * (v[0] - p[0]) - (u[0] - p[0]) * (v[2] - p[2]), nz = (u[0] - p[0]) * (v[1] - p[1]) - (u[1] - p[1]) * (v[0] - p[0]), o: V3 = [(p[0] + v[0]) / 2 - (x0 + x1) / 2, (p[1] + v[1]) / 2 - c * r * 0.93, (p[2] + v[2]) / 2 - q * r * 0.93]; if (nx * o[0] + ny * o[1] + nz * o[2] > 0) m.quad(p, u, v, g); else m.quad(p, g, v, u); };
      face(A, Bb, C, D); face(A, at(x0, -k, low), at(x1, -k, low * 1.4), Bb); face(D, C, at(x1, k, low * 1.4), at(x0, k, low)); face(Bb, at(x1, -k, low * 1.4), at(x1, k, low * 1.4), C);
    }
  }
  // the rim: a barrel, a beadlock ring in its colour, spokes in a dish, the hub
  const AL: Look = { color: "#8c9194", gloss: 0.65 }, DISH: Look = { color: "#2a2c2f", gloss: 0.4 };
  if (level === "far") {
    // (from afar: the tyre, its bright ring and a dark dish)
    m.lathe([0, 0, 0], X, [[rim * 1.03, hw * 0.78], [rim * 0.8, hw * 0.7], [0.0005, hw * 0.4]], n, { color: paint, gloss: 0.4 }, true);
    return m.geometry();
  }
  m.lathe([0, 0, 0], X, [[rim, -hw * 0.72], [rim * 0.93, -hw * 0.5], [rim * 0.93, hw * 0.45]], near ? 18 : n, DISH, false);
  m.lathe([0, 0, 0], X, [[rim * 1.03, hw * 0.7], [rim * 1.03, hw * 0.8], [rim * 0.88, hw * 0.8], [rim * 0.88, hw * 0.55]], near ? 22 : n, { color: paint, gloss: 0.5 }, true);
  m.lathe([0, 0, 0], X, [[rim * 0.93, hw * 0.1], [0.0005, hw * 0.08]], near ? 18 : n, DISH, true);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), P = (x: number, y: number, t: number): V3 => [x, c * y - q * t, q * y + c * t], o = rim * 0.92, k = r * 0.1;
    m.look(AL);
    m.quad(P(hw * 0.42, rim * 0.2, -k * 0.6), P(hw * 0.42, rim * 0.2, k * 0.6), P(hw * 0.62, o, k), P(hw * 0.62, o, -k));
    if (near) { m.quad(P(hw * 0.42, rim * 0.2, k * 0.6), P(hw * 0.12, rim * 0.2, k * 0.6), P(hw * 0.12, o, k), P(hw * 0.62, o, k)); m.quad(P(hw * 0.12, rim * 0.2, -k * 0.6), P(hw * 0.42, rim * 0.2, -k * 0.6), P(hw * 0.62, o, -k), P(hw * 0.12, o, -k)); }
  }
  m.lathe([0, 0, 0], X, [[rim * 0.27, hw * 0.1], [rim * 0.27, hw * 0.5], [rim * 0.2, hw * 0.58], [0.0005, hw * 0.58]], near ? 12 : 6, AL, true);
  return m.geometry();
}

// ---- the steering wheel, the bars ---------------------------------------------------------------------------

function steerWheel(r: number): THREE.BufferGeometry {
  const m = new CarMesh(), rim: V3[] = [];
  for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; rim.push([Math.cos(a) * r, Math.sin(a) * r, 0]); }
  m.tube(rim, 0.0155, { color: "#151618", part: PART.INTERIOR, gloss: 0.2 }, 8, true);
  for (const a of [0, 1, 2]) { const t = a * 2.094 + Math.PI / 2 + Math.PI; m.tube([[Math.cos(t) * 0.03, Math.sin(t) * 0.03, -0.045], [Math.cos(t) * r * 0.97, Math.sin(t) * r * 0.97, 0]], 0.009, { color: "#a9aeb1", part: PART.CHROME, gloss: 0.6 }, 6); }
  m.lathe([0, 0, -0.055], [0, 0, 1], [[0.042, 0], [0.042, 0.018], [0.03, 0.026], [0.0005, 0.028]], 14, { color: "#1c1d20", part: PART.INTERIOR, gloss: 0.3 });
  m.lathe([0, 0, -0.027], [0, 0, 1], [[0.018, 0], [0.0005, 0.002]], 12, { color: "#c4401c", part: PART.INTERIOR, gloss: 0.4 });
  return m.geometry();
}
/** the quad's bars, about their stem: across to each grip, a lever before it, a pad on the middle with its clock */
function bars(r: number): THREE.BufferGeometry {
  const s = new Shop(0), T = 0.0115;
  s.tube([[r + 0.055, 0, 0], [r - 0.09, 0, 0], [0.09, -0.065, -0.045], [-0.09, -0.065, -0.045], [-r + 0.09, 0, 0], [-r - 0.055, 0, 0]], T, { color: "#2b2d30", gloss: 0.5 }, 0.05);
  for (const e of [-1, 1]) {
    s.rod([e * (r - 0.062), 0, 0], [e * (r + 0.062), 0, 0], 0.0172, { color: "#141516", gloss: 0.12 });
    s.m.lathe([e * (r + 0.062), 0, 0], [e, 0, 0], [[0.02, -0.004], [0.02, 0.004], [0.0005, 0.005]], 10, { color: "#141516", gloss: 0.12 });
    s.box([e * (r - 0.095), 0.0, 0], [0.022, 0.024, 0.026], 0.014, DARK);
    s.tube([[e * (r - 0.09), 0.03, -0.005], [e * (r - 0.05), 0.058, 0.002], [e * (r + 0.05), 0.06, 0.004]], 0.0055, METAL, 0.03);
  }
  s.box([0, -0.05, -0.02], [0.075, 0.045, 0.026], 0.022, BLACK);
  s.m.lathe([0, -0.045, 0.004], [0, 0, 1], [[0.033, 0], [0.033, 0.006], [0.0005, 0.006]], 16, { color: "#dfe5e2", part: PART.INTERIOR, gloss: 0.5, glow: 0.12 });
  s.rod([0, -0.07, -0.05], [0, -0.09, -0.3], 0.02, FRAME);
  return s.m.geometry();
}

// ---- all there is to one --------------------------------------------------------------------------------------

export interface SandMade {
  body: THREE.BufferGeometry; steer: THREE.BufferGeometry; wheel: THREE.BufferGeometry;
  lods: THREE.BufferGeometry[]; lamps: LampSpot[]; spots: WheelSpot[];
  links: { list: readonly Link[]; arm: THREE.BufferGeometry; spring: THREE.BufferGeometry };
  wheelAt: V3; r: number; tilt: number; lock: number; hip: V3; feet: V3; standAt: V3; saddle: boolean; tris: number;
}
const made = new Map<string, SandMade>();

/** The buggy's or the quad's shapes (made the first time they're wanted; null: neither). */
export function sandMade(id: string): SandMade | null {
  const had = made.get(id), info = catalogModel(id);
  if (had || !info || !isSandKind(id)) return had ?? null;
  const q = id === QUAD, build = q ? quad : buggy, near = build(0, true), { radius, width } = info.wheel;
  // (the rims: the buggy's painted ring white, the quad's plain)
  const wheel = (l: WheelLevel) => sandWheel(radius, width, l, q ? "#6f7477" : "#d8d5cc", q ? 5 : 6);
  const shapes = { near: wheel("near"), mid: wheel("mid"), far: wheel("far") };
  setWheelShapes(id, shapes);
  const front = Math.max(...info.wheels.map(w => w[1])), at = info.steer.at;
  const k: SandMade = {
    body: near.geometry(), steer: q ? bars(0.33) : steerWheel(0.165), wheel: shapes.near,
    lods: [build(0, false).geometry(), build(1, false).geometry(), build(2, false).geometry()], lamps: near.lamps,
    spots: info.wheels.map(([x, z]) => ({ x, z, radius, width, front: z > front - 0.3, style: id, side: x > 0 ? 1 : -1, shade: 1 })),
    links: { list: LINKS[id]!, ...linkShapes() },
    wheelAt: [...at], r: q ? 0.33 : 0.165, tilt: q ? 1.05 : 0.42, lock: q ? 0.62 : 2.1,
    hip: q ? [0, 0.875, -0.3] : [0.35, 0.665, -0.41], feet: q ? [0, 0.375, 0.06] : [0.35, 0.4, 0.62], standAt: q ? [0.85, 0, -0.2] : [1.25, 0, 0.0], saddle: q, tris: near.triCount,
  };
  made.set(id, k);
  return k;
}
