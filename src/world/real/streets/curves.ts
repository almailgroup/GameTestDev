/**
 * A line's corners made curves: a junction's outline (junctions.ts), the tip of ground left where two
 * roads part (sides.ts). A curve starts and ends along the line either side of its corner, and is drawn
 * by as few straight pieces as look round.
 */
import type { Rd } from "./layout";

/** a point of a line: where it is, and the stretch that leaves it (a kerb, or across a road where its own ribbon goes on; whose edge it is) */
export interface V { x: number; z: number; y: number; across: boolean; rd: Rd | null }

/** how long (x, z) is (Math.hypot, but quick) */
export const len2 = (x: number, z: number): number => Math.sqrt(x * x + z * z);
/** what turns more than this at one point is a corner, to be curved */
const SHARP = 11.5 * Math.PI / 180;
/** how many points curves get: near, far off, near on a phone */
export type Fine = 0 | 1 | 2;
/** by that: the most a curve turns at one of its points (a small one, a kerb's nose, half as much again), and how far it may be from the true one, m */
const STEP = [18 * Math.PI / 180, 30 * Math.PI / 180, 22 * Math.PI / 180] as const, SMALL = 1.5, SAG = [0.035, 0.25, 0.08] as const;

/** points on top of each other, or in the way of a straight line, taken out */
export function clean(v: V[]): V[] {
  let done = false;
  while (!done && v.length > 2) {
    done = true;
    const n = v.length, keep = new Uint8Array(n).fill(1);
    for (let i = 0; i < n; i++) {
      const a = v[(i + n - 1) % n]!, b = v[i]!, c = v[(i + 1) % n]!;
      if (!keep[(i + n - 1) % n]) continue;
      const lab = len2(b.x - a.x, b.z - a.z), lbc = len2(c.x - b.x, c.z - b.z);
      // (the edge out of the pair that stays is the later one's)
      if (lab < 0.015) { a.across = b.across; a.rd = b.rd; keep[i] = 0; done = false; continue; }
      if (a.across !== b.across) continue;
      const cr = Math.abs((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)), dot = (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z);
      if (cr < 0.0015 * Math.max(1, lab * lbc) && dot > 0 && Math.abs(b.y - (a.y + (c.y - a.y) * lab / (lab + lbc))) < 0.01) { keep[i] = 0; done = false; }
    }
    if (!done) v = v.filter((_, i) => keep[i]);
  }
  return v;
}

/**
 * An outline with its corners curved. A corner's curve starts and ends along the kerbs either side of it,
 * as far from it as its radius asks or there's room for (two corners share what's between them; where a
 * road's own ribbon goes on, its edge is left as that has it). A step (where a wider road runs on into a
 * narrower one) is one long curve across. (A line that isn't closed: its last point's stretch is `across`.)
 * `radius`: a corner's, from the roads either side of it and how it turns, 0 to leave it as it is, less than that if it's a bend's and no corner; `i`, which point it is; `off`: gets
 * the ground between each corner and its curve (the line's own points, then the curve back).
 */
export function roundOff(v: V[], fine: Fine, radius: (a: Rd | null, b: Rd | null, turn: number, i: number) => number, off?: V[][]): V[] {
  const n = v.length, len = [0];
  for (let i = 0; i < n; i++) len.push(len[i]! + len2(v[(i + 1) % n]!.x - v[i]!.x, v[(i + 1) % n]!.z - v[i]!.z));
  const L = len[n]!, dir = v.map((p, i): [number, number] => { const q = v[(i + 1) % n]!, l = len[i + 1]! - len[i]! || 1; return [(q.x - p.x) / l, (q.z - p.z) / l]; });
  const turnAt = (i: number) => { const u = dir[(i + n - 1) % n]!, w = dir[i]!; return Math.atan2(u[0] * w[1] - u[1] * w[0], u[0] * w[0] + u[1] * w[1]); };
  // the corners, and the points a curve can't run past (where the outline crosses a road)
  const stops: { i: number; s: number; a: number; T: number; free: boolean }[] = [];
  for (let i = 0; i < n; i++) {
    const free = !v[i]!.across && !v[(i + n - 1) % n]!.across, a = turnAt(i);
    if (free && Math.abs(a) < SHARP) continue;
    if (!free && v[i]!.across && v[(i + n - 1) % n]!.across) continue;
    const R = free ? radius(v[(i + n - 1) % n]!.rd, v[i]!.rd, a, i) : 0;
    if (R < 0) continue;
    if (free && !R) { stops.push({ i, s: len[i]!, a, T: 0, free: false }); continue; }
    stops.push({ i, s: len[i]!, a, T: free ? Math.min(30, R * Math.tan(Math.min(2.7, Math.abs(a)) / 2)) : 0, free });
  }
  const m = stops.length;
  if (!stops.some(c => c.free)) return v;
  const gap = (k: number) => { const a = stops[k]!, b = stops[(k + 1) % m]!; return m === 1 ? L : (b.s - a.s + L) % L || L; };
  /** each curve: from s to s along the outline */
  const cuts: { s0: number; s1: number; step: boolean; R: number }[] = [];
  const inStep = new Set<number>();
  for (let k = 0; k < m; k++) {
    const a = stops[k]!, b = stops[(k + 1) % m]!, g = gap(k);
    if (m < 3 || !a.free || !b.free || a.a * b.a > 0 || g > 4 || inStep.has(k) || inStep.has((k + 1) % m) || Math.abs(Math.abs(a.a) - Math.abs(b.a)) > 0.9) continue;
    const before = gap((k + m - 1) % m), after = gap((k + 1) % m), room = (r: number, c: { free: boolean }) => c.free ? r / 2 : r;
    const x = Math.min(g * 2.5 + 1, room(before, stops[(k + m - 1) % m]!)), y = Math.min(g * 2.5 + 1, room(after, stops[(k + 2) % m]!));
    cuts.push({ s0: a.s - x, s1: a.s + g + y, step: true, R: 6 });
    inStep.add(k); inStep.add((k + 1) % m);
  }
  for (let k = 0; k < m; k++) {
    const c = stops[k]!;
    if (!c.free || inStep.has(k)) continue;
    // (what there is on each side, shared with the next corner as each wants it)
    const share = (g: number, o: { T: number; free: boolean }, step: boolean) => !o.free ? g : step ? g / 2 : g * Math.max(0.15, c.T / (c.T + o.T || 1));
    const T = Math.min(c.T, share(gap((k + m - 1) % m), stops[(k + m - 1) % m]!, inStep.has((k + m - 1) % m)), share(gap(k), stops[(k + 1) % m]!, inStep.has((k + 1) % m)));
    if (T < 0.05) continue;
    cuts.push({ s0: c.s - T, s1: c.s + T, step: false, R: T / Math.tan(Math.min(2.7, Math.abs(c.a)) / 2) });
  }
  if (!cuts.length) return v;
  const wrap = (s: number) => ((s % L) + L) % L;
  const at = (s0: number): { x: number; z: number; y: number; i: number } => {
    const s = wrap(s0);
    let lo = 0, hi = n - 1;
    while (lo < hi) { const q = (lo + hi + 1) >> 1; if (len[q]! <= s) lo = q; else hi = q - 1; }
    const a = v[lo]!, b = v[(lo + 1) % n]!, f = (s - len[lo]!) / (len[lo + 1]! - len[lo]! || 1);
    return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, y: a.y + (b.y - a.y) * f, i: lo };
  };
  cuts.sort((a, b) => a.s0 - b.s0);
  const out: V[] = [];
  const covered = (s: number) => cuts.some(c => { const d = wrap(s - c.s0); return d > 1e-6 && d < c.s1 - c.s0 - 1e-6; });
  const items: { s: number; v: V[] }[] = [];
  for (let i = 0; i < n; i++) if (!covered(len[i]!)) items.push({ s: len[i]!, v: [v[i]!] });
  for (const c of cuts) {
    const P = at(c.s0 + 1e-4), Q = at(c.s1 - 1e-4), u = dir[P.i]!, w = dir[Q.i]!, rd = v[P.i]!.rd, last = v[Q.i]!;
    const th = Math.atan2(u[0] * w[1] - u[1] * w[0], u[0] * w[0] + u[1] * w[1]), px = Q.x - P.x, pz = Q.z - P.z, D = len2(px, pz), den = u[0] * w[1] - u[1] * w[0];
    // (a cubic along the way in and the way out; where those meet ahead, as near a circle's arc as one comes)
    let hp = D / 3, hq = D / 3;
    if (!c.step && Math.abs(den) > 0.02) {
      const a = (px * w[1] - pz * w[0]) / den, b = (px * u[1] - pz * u[0]) / -den, k = 4 / 3 * Math.tan(Math.abs(th) / 4) / Math.tan(Math.abs(th) / 2);
      if (a > 0 && b > 0 && a < D * 3 && b < D * 3) { hp = a * k; hq = b * k; }
    }
    const k = c.step ? (fine === 1 ? 3 : 6) : Math.max(1, Math.ceil(Math.abs(th) / Math.min(STEP[fine] * (c.R < SMALL ? 1.5 : 1), Math.sqrt(8 * SAG[fine] / Math.max(0.3, c.R)))));
    const pts: V[] = [];
    for (let q = 0; q <= k; q++) {
      const t = q / k, e = 1 - t, b0 = e * e * e, b1 = 3 * e * e * t, b2 = 3 * e * t * t, b3 = t * t * t;
      pts.push({ x: b0 * P.x + b1 * (P.x + u[0] * hp) + b2 * (Q.x - w[0] * hq) + b3 * Q.x, z: b0 * P.z + b1 * (P.z + u[1] * hp) + b2 * (Q.z - w[1] * hq) + b3 * Q.z, y: P.y + (Q.y - P.y) * t, across: false, rd: q < k ? rd : last.rd });
    }
    // (after a point right at its start)
    items.push({ s: wrap(c.s0 + 2e-6), v: pts });
    if (off) {
      const was = v.map((p, i) => ({ p, d: wrap(len[i]! - c.s0) })).filter(q => q.d > 1e-3 && q.d < c.s1 - c.s0 - 1e-3).sort((a, b) => a.d - b.d).map(q => q.p);
      off.push([...was, ...pts.slice().reverse()]);
    }
  }
  items.sort((a, b) => a.s - b.s);
  for (const it of items) out.push(...it.v);
  return clean(out);
}


type P3 = [number, number, number];

/** the points a line (x, z, y) needs to stay within `tol` of itself (and 2 cm of its height), no piece over 60 m; `keep`: ones it can't do without */
export function thinned(p: P3[], closed: boolean, tol: number, keep?: (k: number) => boolean): number[] {
  const n = p.length, m = closed ? n : n - 1, on = new Uint8Array(m + 1), stack: number[] = [];
  const from = (a: number, b: number) => { on[a] = on[b] = 1; if (b - a > 1) stack.push(a, b); };
  // (a ring from its first point round, by way of the one half way)
  if (closed && n > 3) { from(0, n >> 1); from(n >> 1, n); } else from(0, m);
  while (stack.length) {
    const b = stack.pop()!, a = stack.pop()!, A = p[a]!, B = p[b % n]!, dx = B[0] - A[0], dz = B[1] - A[1], l2 = dx * dx + dz * dz || 1e-12;
    let worst = l2 > 3600 ? 0 : 1, at = -1;
    for (let k = a + 1; k < b; k++) {
      if (keep?.(k)) { at = k; break; }
      const C = p[k]!, t = Math.max(0, Math.min(1, ((C[0] - A[0]) * dx + (C[1] - A[1]) * dz) / l2));
      const e = Math.max(len2(A[0] + dx * t - C[0], A[1] + dz * t - C[1]) / tol, Math.abs(A[2] + (B[2] - A[2]) * t - C[2]) / 0.02, l2 > 3600 ? Math.min(t, 1 - t) * 1e-3 : 0);
      if (e > worst) { worst = e; at = k; }
    }
    if (at >= 0) { from(a, at); from(at, b); }
  }
  const out: number[] = [];
  for (let k = 0; k < n; k++) if (on[k]) out.push(k);
  return out;
}

/** a line's outward direction at each of its points (to its right going along), mitred: a metre out along it is a metre from both the stretches there */
export function mitres(p: P3[], closed: boolean): [number, number][] {
  const n = p.length, m = closed ? n : n - 1, seg: [number, number][] = [];
  for (let k = 0; k < m; k++) { const a = p[k]!, b = p[(k + 1) % n]!, l = len2(b[0] - a[0], b[1] - a[1]) || 1; seg.push([(b[1] - a[1]) / l, -(b[0] - a[0]) / l]); }
  return p.map((_, k) => {
    const a = seg[closed ? (k + m - 1) % m : Math.max(0, k - 1)]!, b = seg[closed ? k : Math.min(m - 1, k)]!;
    let x = a[0] + b[0], z = a[1] + b[1];
    const l = len2(x, z);
    if (l < 1e-6) { x = b[0]; z = b[1]; } else { x /= l; z /= l; }
    const q = Math.max(0.5, x * b[0] + z * b[1]);
    return [x / q, z / q];
  });
}
