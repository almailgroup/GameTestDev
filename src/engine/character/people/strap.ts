/**
 * Straps, drawn tight round whoever wears them. A strap under load doesn't follow every fold: it runs straight from one
 * high place to the next, and that's the outline (the convex hull) of what it goes round, cut along the strap. So each
 * is made here as one clean ribbon on the clothes and the neck this person has, at whatever distance they're drawn, and
 * as they stand with their arms down: laid with the arms straight out, as bodies are kept, the shoulder's cloth moved
 * out through it as soon as an arm hung.
 */
import type { Sexed } from "./kit";

type V3 = [number, number, number];
type V2 = [number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** the pieces whose straps are made here (a tool belt's is the kit's own) */
export const TAUT = /^(backpack|crossbag|shoulderbag|lanyard)_/;
/** how far off the cloth its face is, m: close by, and where the cloth and the strap both have few points to bend at */
const LIES = 0.004, LIES_FAR = 0.010;
/** how far from the body an arm hangs, radians */
const HANGS_AT = (9 * Math.PI) / 180;

// ---- as they stand

/** The arms let down, from straight out to the sides, and back up again. */
export class Stance {
  private readonly turn: { j: V3; s: number; c: number; bones: Set<number> }[];
  constructor(bones: readonly string[], at: readonly V3[]) {
    this.turn = (["l", "r"] as const).map(side => {
      const j = at[bones.indexOf(`upperarm_${side}`)]!, e = at[bones.indexOf(`lowerarm_${side}`)]!, out = side === "l" ? 1 : -1;
      const by = Math.atan2(-Math.cos(HANGS_AT), Math.sin(HANGS_AT) * out) - Math.atan2(e[1] - j[1], e[0] - j[0]);
      const turned = Math.atan2(Math.sin(by), Math.cos(by));
      return { j, s: Math.sin(turned), c: Math.cos(turned), bones: new Set(bones.flatMap((b, i) => (new RegExp(`^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky).*_${side}$`).test(b) ? [i] : []))) };
    });
  }
  /** how much of a point goes with each arm */
  shares(bone: ArrayLike<number>, wgt: ArrayLike<number>, i: number): V2 {
    const s: V2 = [0, 0];
    for (let c = 0; c < 4; c++) for (const k of [0, 1] as const) if (this.turn[k]!.bones.has(bone[i * 4 + c]!)) s[k] += wgt[i * 4 + c]! / 255;
    return s;
  }
  private matrix(s: V2): { a: number; b: number; x: number; y: number } {
    // (about z alone, so what's mixed is a plain 2 by 2 and a shift)
    let a = 1, b = 0, x = 0, y = 0;
    for (const k of [0, 1] as const) {
      const { j, s: sn, c } = this.turn[k]!, w = s[k];
      a += w * (c - 1); b += w * sn;
      x += w * (j[0] - c * j[0] + sn * j[1]); y += w * (j[1] - sn * j[0] - c * j[1]);
    }
    return { a, b, x, y };
  }
  down(p: V3, s: V2): V3 { if (!s[0] && !s[1]) return p; const m = this.matrix(s); return [m.a * p[0] - m.b * p[1] + m.x, m.b * p[0] + m.a * p[1] + m.y, p[2]]; }
  up(p: V3, s: V2): V3 { if (!s[0] && !s[1]) return p; const m = this.matrix(s), x = p[0] - m.x, y = p[1] - m.y, d = m.a * m.a + m.b * m.b; return [(m.a * x + m.b * y) / d, (m.a * y - m.b * x) / d, p[2]]; }
  /** a direction, the same way back */
  upTurn(n: V3, s: V2): V3 { if (!s[0] && !s[1]) return n; const m = this.matrix(s); return unit([m.a * n[0] + m.b * n[1], m.a * n[1] - m.b * n[0], n[2] * Math.hypot(m.a, m.b)]); }
}

/** What there is to lie on: triangles, and what each corner goes with. */
export interface Ground { at: Float32Array; tris: ArrayLike<number> }

// ---- a cut through it

/** the outline of `pts`, one way round */
function hull(pts: V2[]): V2[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: V2, a: V2, b: V2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: V2[]) => { const h: V2[] = []; for (const q of list) { while (h.length > 1 && turn(h[h.length - 2]!, h[h.length - 1]!, q) <= 1e-12) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(p), ...half(p.reverse())];
}

/** A plane a strap lies in: a place in it and its two directions; `keep` says what of the cut counts. */
interface Plane { o: V3; u: V3; v: V3; keep?: (p: V3) => boolean; ends?: V3[] }

/** where the ground crosses the plane, moved `by` to the side */
function cut(g: Ground, P: Plane, n: V3, by: number): V2[] {
  const out: V2[] = [], A = g.at, o = add(P.o, n, by), d = [0, 0, 0];
  for (let t = 0; t < g.tris.length; t += 3) {
    let above = 0;
    for (let c = 0; c < 3; c++) { const i = g.tris[t + c]! * 3; d[c] = (A[i]! - o[0]) * n[0] + (A[i + 1]! - o[1]) * n[1] + (A[i + 2]! - o[2]) * n[2]; if (d[c]! > 0) above++; }
    if (above === 0 || above === 3) continue;
    for (let c = 0; c < 3; c++) {
      const e = (c + 1) % 3, a = d[c]!, b = d[e]!;
      if (a > 0 === b > 0) continue;
      const k = a / (a - b), i = g.tris[t + c]! * 3, j = g.tris[t + e]! * 3;
      const p: V3 = [A[i]! + (A[j]! - A[i]!) * k, A[i + 1]! + (A[j + 1]! - A[i + 1]!) * k, A[i + 2]! + (A[j + 2]! - A[i + 2]!) * k];
      if (P.keep && !P.keep(p)) continue;
      out.push([dot(sub(p, o), P.u), dot(sub(p, o), P.v)]);
    }
  }
  return out;
}

/** a strap's middle, point by point, with the way it faces and how far out its two edges are from there */
export interface Line { p: V3[]; n: V3[]; side: V3; edge: [number, number][]; loop: boolean }

/** `count` points round `pts` (a loop, or from its first to its last), closer together where it bends */
function spaced(pts: V2[], count: number, loop: boolean): V2[] {
  const n = pts.length, to = loop ? n : n - 1, at = [0];
  let all = 0;
  for (let i = 0; i < to; i++) all += Math.hypot(pts[(i + 1) % n]![0] - pts[i]![0], pts[(i + 1) % n]![1] - pts[i]![1]);
  const way = (i: number) => Math.atan2(pts[(i + 1) % n]![1] - pts[i % n]![1], pts[(i + 1) % n]![0] - pts[i % n]![0]);
  const bend = (i: number) => { if (!loop && (i === 0 || i >= to)) return 0; const d = way(i) - way((i + n - 1) % n); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
  // (each corner's bend is spread over the two sides that meet there)
  for (let i = 0; i < to; i++) at.push(at[i]! + (2 * Math.hypot(pts[(i + 1) % n]![0] - pts[i]![0], pts[(i + 1) % n]![1] - pts[i]![1])) / all + (bend(i) + bend((i + 1) % n)) / (2 * Math.PI) / 2 * (loop ? 1 : 1.3));
  const out: V2[] = [], end = at[to]!;
  for (let k = 0, i = 0; k < count; k++) {
    const s = (end * k) / (loop ? count : count - 1);
    while (i < to - 1 && at[i + 1]! < s) i++;
    const f = Math.min(1, (s - at[i]!) / (at[i + 1]! - at[i]! || 1)), a = pts[i]!, b = pts[(i + 1) % n]!;
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}

/** how far along `d` from `p` the outline is left behind (negative: it's all behind `p` already) */
function leaves(h: V2[], p: V2, d: V2): number {
  let most = -Infinity;
  for (let i = 0; i < h.length; i++) {
    const a = h[i]!, b = h[(i + 1) % h.length]!, ex = b[0] - a[0], ey = b[1] - a[1], det = d[0] * ey - d[1] * ex;
    if (Math.abs(det) < 1e-9) continue;
    const ax = a[0] - p[0], ay = a[1] - p[1], t = (ax * ey - ay * ex) / det, s = (ax * d[1] - ay * d[0]) / det;
    if (s >= -1e-6 && s <= 1 + 1e-6 && t > most) most = t;
  }
  return most;
}

/**
 * A strap drawn tight in a plane, `wide` across, in `count` steps: right round, or (`from`, `to`) from one place to
 * another by way of `over`.
 */
export function taut(g: Ground, P: Plane, wide: number, count: number, lies: number, open?: { from: V3; to: V3; over: V3 }): Line | null {
  const side = unit(cross(P.u, P.v)), flat = (p: V3): V2 => [dot(sub(p, P.o), P.u), dot(sub(p, P.o), P.v)];
  const ends = open ? [flat(open.from), flat(open.to)] : [];
  const rows = [-1, 0, 1].map(k => hull([...cut(g, P, side, (k * wide) / 2), ...ends]));
  if (rows.some(r => r.length < 3)) return null;
  const mid = rows[1]!;
  let path = mid, loop = true;
  if (open) {
    // the way round that passes nearest to `over`
    const near = (q: V2) => mid.reduce((a, b, i) => (Math.hypot(b[0] - q[0], b[1] - q[1]) < Math.hypot(mid[a]![0] - q[0], mid[a]![1] - q[1]) ? i : a), 0);
    const i = near(ends[0]!), j = near(ends[1]!), one: V2[] = [], other: V2[] = [];
    for (let k = i; ; k = (k + 1) % mid.length) { one.push(mid[k]!); if (k === j) break; }
    for (let k = i; ; k = (k + mid.length - 1) % mid.length) { other.push(mid[k]!); if (k === j) break; }
    const o = flat(open.over), far = (l: V2[]) => { let d = Infinity; for (let k = 1; k < l.length; k++) for (const f of [0, 0.25, 0.5, 0.75, 1]) d = Math.min(d, Math.hypot(l[k - 1]![0] * (1 - f) + l[k]![0] * f - o[0], l[k - 1]![1] * (1 - f) + l[k]![1] * f - o[1])); return d; };
    path = far(one) < far(other) ? one : other; loop = false;
    if (path.length < 2) return null;
  }
  const c: V2 = [mid.reduce((a, q) => a + q[0], 0) / mid.length, mid.reduce((a, q) => a + q[1], 0) / mid.length];
  let pts = spaced(path, count, loop);
  const facing = pts.map((p, i): V2 => {
    const a = pts[loop ? (i + count - 1) % count : Math.max(0, i - 1)]!, b = pts[loop ? (i + 1) % count : Math.min(count - 1, i + 1)]!;
    const x = b[1] - a[1], y = -(b[0] - a[0]), l = (Math.hypot(x, y) || 1) * ((p[0] - c[0]) * x + (p[1] - c[1]) * y < 0 ? -1 : 1);
    return [x / l, y / l];
  });
  // (its straight runs cut the corners of what it goes round: out by the most of what's missing at either end)
  const miss = pts.map(() => 0);
  for (let i = 0; i < (loop ? count : count - 1); i++) {
    const j = (i + 1) % count, a = pts[i]!, b = pts[j]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = facing[i]![0] + facing[j]![0], ny = facing[i]![1] + facing[j]![1], m = Math.hypot(nx, ny) || 1;
    for (const q of path) {
      const s = ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / l;
      if (s <= 0 || s >= l) continue;
      const out = ((q[0] - a[0]) * nx + (q[1] - a[1]) * ny) / m;
      if (out > 0 && out < 0.05) { miss[i] = Math.max(miss[i]!, out); miss[j] = Math.max(miss[j]!, out); }
    }
  }
  pts = pts.map((p, i): V2 => [p[0] + facing[i]![0] * (miss[i]! + lies), p[1] + facing[i]![1] * (miss[i]! + lies)]);
  // its edges: each on what's under it, but no more bent across than a strap bends
  const half = wide / 2;
  let edge = pts.map((p, i): [number, number] => {
    const at = [0, 2].map(k => { const t = leaves(rows[k]!, p, facing[i]!); return Number.isFinite(t) ? Math.max(-0.7 * half, Math.min(1.2 * half, t + lies)) : 0; }) as [number, number];
    const mean = (at[0] + at[1]) / 2, up = Math.max(0, -0.12 * half - mean);
    return [at[0] + up, at[1] + up];
  });
  // (and between one step and the next, as its middle does)
  for (const k of [0, 1] as const) {
    const more = pts.map(() => 0);
    for (let i = 0; i < (loop ? count : count - 1); i++) {
      const j = (i + 1) % count, at = (m: number): V2 => [pts[m]![0] + facing[m]![0] * edge[m]![k], pts[m]![1] + facing[m]![1] * edge[m]![k]], a = at(i), b = at(j);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = facing[i]![0] + facing[j]![0], ny = facing[i]![1] + facing[j]![1], m = Math.hypot(nx, ny) || 1;
      for (const q of rows[k * 2]!) {
        const s = ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / l, out = ((q[0] - a[0]) * nx + (q[1] - a[1]) * ny) / m + lies * 0.6;
        if (s > 0 && s < l && out > 0 && out < 0.05) { more[i] = Math.max(more[i]!, out); more[j] = Math.max(more[j]!, out); }
      }
    }
    edge.forEach((e, i) => { e[k] += more[i]!; });
  }
  for (let again = 0; again < 2; again++) edge = edge.map((e, i) => [0, 1].map(k => {
    const a = edge[loop ? (i + count - 1) % count : Math.max(0, i - 1)]![k]!, b = edge[loop ? (i + 1) % count : Math.min(count - 1, i + 1)]![k]!;
    return Math.max(e[k]!, (a + 2 * e[k]! + b) / 4);
  }) as [number, number]);
  const solid = (p: V2): V3 => add(add(P.o, P.u, p[0]), P.v, p[1]);
  return { p: pts.map(solid), n: facing.map(f => unit(add([P.u[0] * f[0], P.u[1] * f[0], P.u[2] * f[0]], P.v, f[1]))), side, edge, loop };
}

// ---- where each kind goes

/** of the body the kit's bags are made on: the tops of the shoulders, the fork of the legs */
const HIGH: Record<Sexed, { top: number; fork: number }> = { m: { top: 1.470, fork: 0.787 }, f: { top: 1.499, fork: 0.784 } };

/** the box round the bag (or the card) they carry, as it's come to lie */
export interface Held { lo: V3; hi: V3 }

/** Every strap of a piece: how wide and how thick each is, m. */
export function strapsOf(piece: string, sex: Sexed, g: Ground, held: Held, near: boolean): { line: Line; wide: number; thick: number }[] {
  // (not up its side: what a strap goes over is the shoulder)
  const { top, fork } = HIGH[sex], neck = HIGH[sex].top + 0.04, kind = piece.slice(0, piece.indexOf("_")), out: { line: Line; wide: number; thick: number }[] = [];
  const Z: V3 = [0, 0, 1], X: V3 = [1, 0, 0], many = (n: number) => (near ? n : Math.ceil(n * 0.85)), off = near ? LIES : LIES_FAR;
  const put = (line: Line | null, wide: number, thick: number) => { if (line) out.push({ line, wide, thick }); };
  if (kind === "crossbag") {
    const S: V3 = [-0.085, top - 0.005, 0], H: V3 = [0.15, fork + 0.15, 0], wide = near ? 0.032 : 0.036;
    // (not a wide skirt's hem, further down the same way)
    put(taut(g, { o: [(S[0] + H[0]) / 2, (S[1] + H[1]) / 2, 0], u: unit(sub(S, H)), v: Z, keep: p => p[1] > fork - 0.08 }, wide, many(34), off), wide, 0.003);
  } else if (kind === "shoulderbag") {
    const y = held.hi[1] - 0.008, x = held.lo[0] * 0.5 + held.hi[0] * 0.5, long = (held.hi[2] - held.lo[2]) * 0.41, z = (held.hi[2] + held.lo[2]) / 2, wide = near ? 0.014 : 0.018;
    const u = unit([-0.108 - x, top - y, 0]);
    put(taut(g, { o: [x, y, 0], u, v: Z, keep: p => p[1] > y && p[1] < neck }, wide, many(30), off, { from: [x, y, z + long], to: [x, y, z - long], over: [-0.108, top + 0.05, 0] }), wide, 0.003);
  } else if (kind === "backpack") {
    const k = sex === "m" ? 1 : 0.92, wide = 0.042 * k, thin = 0.022 * k, my = (held.lo[1] + held.hi[1]) / 2, hy = (held.hi[1] - held.lo[1]) / 2;
    for (const s of [1, -1] as const) {
      // the padded one, from the pack's top over the shoulder and down the chest; and the webbing from there back under the arm
      const over: V3 = [s * 0.1 * k, top, 0], low: V3 = [s * 0.142 * k, top - 0.29, 0], down = unit(sub(low, over)), y = my + hy * 0.8;
      const from: V3 = [over[0] + ((over[1] - y) * down[0]) / -down[1], y, held.hi[2] - 0.02];
      const front = Math.max(0.05, ...cut(g, { o: low, u: X, v: Z, keep: p => Math.abs(p[0] - low[0]) < 0.02 && p[2] > 0 }, [0, 1, 0], 0).map(q => q[1]));
      const F: V3 = [low[0], low[1], front + 0.002];
      put(taut(g, { o: over, u: down, v: Z, keep: p => p[1] > low[1] - 0.001 && p[1] < neck && (p[2] > from[2] || p[1] > y) }, wide, many(20), off, { from, to: F, over: [over[0], top + 0.03, 0] }), wide, 0.006);
      const E: V3 = [s * 0.133 * k, my - hy * 0.72, held.hi[2] - 0.03];
      put(taut(g, { o: F, u: X, v: unit(sub(E, F)), keep: p => p[2] > E[2] && p[0] * s > 0 }, thin, many(16), off, { from: [F[0], F[1], F[2]], to: E, over: [s * 0.3, (F[1] + E[1]) / 2, 0] }), thin, 0.0025);
    }
  } else if (kind === "lanyard") {
    const wide = near ? 0.011 : 0.014, K: V3 = [0, held.hi[1] - 0.004, (held.lo[2] + held.hi[2]) / 2], at: V3 = [0.062, top + 0.03, 0];
    // over the shoulders beside the neck, each side to the card; and round behind
    const behind: V3[] = [];
    for (const s of [1, -1] as const) {
      const N: V3 = [s * at[0], at[1], 0], u = unit(sub(N, [K[0], K[1], 0]));
      const back = Math.min(-0.01, ...cut(g, { o: N, u: [0, 1, 0], v: Z, keep: p => Math.abs(p[1] - top - 0.005) < 0.02 && Math.abs(p[2]) < 0.12 }, X, 0).map(q => q[1]));
      const B: V3 = [s * (at[0] - 0.004), top + 0.012, Math.max(back, -0.055)];
      behind.push(B);
      put(taut(g, { o: [K[0], K[1], 0], u, v: Z, keep: p => p[1] > K[1] && Math.abs(p[0]) < 0.115 && p[1] < top + 0.055 && p[2] > B[2] - 0.004 }, wide, many(18), off, { from: K, to: B, over: [N[0], N[1], 0.05] }), wide, 0.0012);
    }
    const [L, R] = behind as [V3, V3];
    put(taut(g, { o: [0, L[1], L[2]], u: X, v: unit([0, 0.18, -1]), keep: p => Math.abs(p[0]) < 0.075 && p[2] < L[2] + 0.01 }, wide, many(10), off, { from: L, to: R, over: [0, L[1] + 0.02, -0.14] }), wide, 0.0012);
  }
  return out;
}

/** how far forward the ground comes behind a card that hangs there */
export function front(g: Ground, lo: V3, hi: V3): number {
  let most = -Infinity;
  for (const f of [0, 0.25, 0.5, 0.75, 1]) for (const q of cut(g, { o: [lo[0] + (hi[0] - lo[0]) * f, 0, 0], u: [0, 1, 0], v: [0, 0, 1], keep: p => p[1] > lo[1] - 0.01 && p[1] < hi[1] + 0.01 }, [1, 0, 0], 0)) most = Math.max(most, q[1]);
  for (const f of [0, 0.5, 1]) for (const q of cut(g, { o: [0, lo[1] + (hi[1] - lo[1]) * f, 0], u: [1, 0, 0], v: [0, 0, 1], keep: p => p[0] > lo[0] && p[0] < hi[0] }, [0, 1, 0], 0)) most = Math.max(most, q[1]);
  for (let t = 0; t < g.tris.length; t++) { const i = g.tris[t]! * 3, x = g.at[i]!, y = g.at[i + 1]!; if (x > lo[0] && x < hi[0] && y > lo[1] - 0.01 && y < hi[1] + 0.01) most = Math.max(most, g.at[i + 2]!); }
  return most;
}

/** the triangle of the ground nearest to a place, how much of each corner, and how far that is */
export function nearest(g: Ground, p: V3): { t: number; k: V3; far: number } {
  const A = g.at, at = (i: number): V3 => [A[i * 3]!, A[i * 3 + 1]!, A[i * 3 + 2]!];
  let best = { t: 0, k: [1, 0, 0] as V3, far: Infinity };
  for (let t = 0; t < g.tris.length; t += 3) {
    const a = at(g.tris[t]!);
    if (Math.abs(a[0] - p[0]) + Math.abs(a[1] - p[1]) + Math.abs(a[2] - p[2]) > best.far * 1.8 + 0.3) continue;
    const u = sub(at(g.tris[t + 1]!), a), v = sub(at(g.tris[t + 2]!), a), w = sub(p, a), uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), wu = dot(w, u), wv = dot(w, v), d = uu * vv - uv * uv || 1e-12;
    let y = (vv * wu - uv * wv) / d, z = (uu * wv - uv * wu) / d;
    // (outside it: the nearest of its sides, near enough)
    y = Math.max(0, y); z = Math.max(0, z);
    if (y + z > 1) { const s = y + z; y /= s; z /= s; }
    const far = Math.hypot(w[0] - u[0] * y - v[0] * z, w[1] - u[1] * y - v[1] * z, w[2] - u[2] * y - v[2] * z);
    if (far < best.far) best = { t, k: [1 - y - z, y, z], far };
  }
  return best;
}

// ---- the ribbon

/** A ribbon's points, as they stand: where, which way each faces, and which step along it's from; and its triangles. */
export interface Ribbon { at: V3[]; n: V3[]; step: number[]; tris: number[] }
export function ribbon(l: Line, wide: number, thick: number, near: boolean, shown: (step: number) => boolean): Ribbon {
  const r: Ribbon = { at: [], n: [], step: [], tris: [] }, count = l.p.length, half = wide / 2;
  const spine = l.p.map((p, i) => {
    const face = l.n[i]!, [a, b] = l.edge[i]!, tilt = unit(add(face, l.side, -(b - a) / wide));
    return { p, face, tilt, a: add(add(p, l.side, -half), face, a), b: add(add(p, l.side, half), face, b) };
  });
  // (flat, its two edges rounded off by how they're lit; close by it has a middle and a thickness)
  const lift = near ? thick : thick * 0.5;
  for (let i = 0; i < count; i++) {
    const { p, tilt, face, a, b } = spine[i]!, push = (q: V3, n: V3) => { r.at.push(q); r.n.push(unit(n)); r.step.push(i); };
    if (near) {
      const mid = add(p, face, Math.max(0, (l.edge[i]![0] + l.edge[i]![1]) / 2));
      push(add(a, tilt, lift * 0.82), add(tilt, l.side, -0.5)); push(add(mid, tilt, lift), tilt); push(add(b, tilt, lift * 0.82), add(tilt, l.side, 0.5));
      push(add(a, tilt, -0.0035), add(tilt, l.side, -2.5)); push(add(b, tilt, -0.0035), add(tilt, l.side, 2.5));
    } else {
      const up = lift + Math.max(0, -(l.edge[i]![0] + l.edge[i]![1]) / 2);
      push(add(a, tilt, up), add(tilt, l.side, -0.4)); push(add(b, tilt, up), add(tilt, l.side, 0.4));
    }
  }
  const row = near ? 5 : 2, strips = near ? [[3, 0], [0, 1], [1, 2], [2, 4]] : [[0, 1]];
  for (let i = 0; i < (l.loop ? count : count - 1); i++) {
    const j = (i + 1) % count;
    if (!shown(i) && !shown(j)) continue;
    for (const [a, b] of strips as [number, number][]) {
      const q = [i * row + a, i * row + b, j * row + b, j * row + a] as const, w = cross(sub(r.at[q[1]]!, r.at[q[0]]!), sub(r.at[q[3]]!, r.at[q[0]]!)), out = add(r.n[q[0]]!, r.n[q[1]]!);
      if (dot(w, out) > 0) r.tris.push(q[0], q[1], q[2], q[0], q[2], q[3]); else r.tris.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  return r;
}

/** how many points the ribbons of a piece can come to at most */
export const ROOM: Record<string, number> = { crossbag: 170, shoulderbag: 150, backpack: 360, lanyard: 230 };
