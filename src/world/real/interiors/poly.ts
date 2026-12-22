/**
 * The insides' plane geometry: an outline cut by straight walls into rooms (each cut leaves nothing over
 * and nothing twice, so the rooms always fill the outline and never overlap), and a room's own outline
 * drawn in from its walls. Coordinates: a building's frame (../blocks/plan.ts): [X along the front, Z out].
 */
import { inside, ringArea, shoelace, type P2 } from "../blocks/mesh";

export type Axis = "x" | "z";
const EPS = 1e-4;

/** a polygon cut by the line X = at (or Z = at): the pieces on its low side and on its high side */
export function splitPoly(poly: P2[], axis: Axis, at: number): { lo: P2[][]; hi: P2[][] } {
  const q = axis === "x" ? 0 : 1, o = 1 - q;
  const d = poly.map(p => { const v = p[q]! - at; return Math.abs(v) < EPS ? EPS : v; });
  if (d.every(v => v < 0)) return { lo: [poly], hi: [] };
  if (d.every(v => v > 0)) return { lo: [], hi: [poly] };
  // the outline with the crossings put in
  const pts: P2[] = [], side: number[] = [], cross: number[] = [];
  for (let k = 0, n = poly.length; k < n; k++) {
    const a = poly[k]!, b = poly[(k + 1) % n]!, da = d[k]!, db = d[(k + 1) % n]!;
    pts.push(a); side.push(Math.sign(da));
    if (da > 0 !== db > 0) {
      const t = da / (da - db), p: P2 = [0, 0];
      p[q] = at; p[o] = a[o]! + (b[o]! - a[o]!) * t;
      cross.push(pts.length); pts.push(p); side.push(0);
    }
  }
  // the crossings in order along the line pair up: between the two of a pair is inside
  const order = [...cross].sort((i, j) => pts[i]![o]! - pts[j]![o]!), mate = new Map<number, number>();
  for (let k = 0; k + 1 < order.length; k += 2) { mate.set(order[k]!, order[k + 1]!); mate.set(order[k + 1]!, order[k]!); }
  const walk = (s: number): P2[][] => {
    const out: P2[][] = [], done = new Set<number>();
    for (let k = 0; k < pts.length; k++) {
      if (side[k] !== s || done.has(k)) continue;
      const r: P2[] = [];
      let i = k, guard = 0;
      do {
        if (side[i] === s) { done.add(i); r.push(pts[i]!); i = (i + 1) % pts.length; }
        else if (side[i] === 0) {
          // (at the line: along it to the other end of the pair, and on from there)
          const m = mate.get(i)!;
          r.push(pts[i]!, pts[m]!);
          i = (m + 1) % pts.length;
        } else break;
      } while (i !== k && guard++ < 4 * pts.length);
      const c = tidy(r);
      if (c.length >= 3 && ringArea(c) > 0.01) out.push(c);
    }
    return out;
  };
  return { lo: walk(-1), hi: walk(1) };
}

/** without its doubled points and the points in the middle of a straight side */
export function tidy(r: P2[], tol = 2e-3): P2[] {
  let out = r.filter((p, k) => { const b = r[(k + 1) % r.length]!; return Math.hypot(p[0] - b[0], p[1] - b[1]) > 1e-3; });
  out = out.filter((p, k) => {
    const a = out[(k + out.length - 1) % out.length]!, b = out[(k + 1) % out.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / L > tol;
  });
  return out;
}

export interface Bounds { x0: number; x1: number; z0: number; z1: number }
export function boundsOf(r: readonly P2[]): Bounds {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return { x0, x1, z0, z1 };
}

export const areaOf = ringArea;

/** how far a point is from a polygon's edges */
export function edgeDistance(x: number, z: number, r: readonly P2[]): number {
  let best = Infinity;
  for (let k = 0, n = r.length; k < n; k++) {
    const a = r[k]!, b = r[(k + 1) % n]!, dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
    best = Math.min(best, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z));
  }
  return best;
}

/** a point well inside a polygon (as far from its edges as a coarse search finds) */
export function middleOf(r: P2[]): P2 {
  const b = boundsOf(r), n = 9;
  let best: P2 = r[0]!, d = -1;
  for (let i = 1; i < n; i++) for (let j = 1; j < n; j++) {
    const x = b.x0 + (b.x1 - b.x0) * i / n, z = b.z0 + (b.z1 - b.z0) * j / n;
    if (!inside(x, z, r)) continue;
    const e = edgeDistance(x, z, r) - 0.02 * Math.hypot(x - (b.x0 + b.x1) / 2, z - (b.z0 + b.z1) / 2);
    if (e > d) { d = e; best = [x, z]; }
  }
  return best;
}

/** a stretch of a room's edge and how far in its face stands from it (0: open) */
export interface Side { a: P2; b: P2; inset: number }

/**
 * A room's outline drawn in: every stretch of its edge moved in by its own distance; where a wall meets an
 * opening along the same line, the wall's end is a side of its own (`from`: which stretch each side of the
 * result comes from, −1 for a wall's end). The outline runs as the building's do: its inside on the left
 * seen from above (x east, z south: a negative shoelace sum).
 */
export function drawIn(sides: Side[]): { pts: P2[]; from: number[] } {
  const n = sides.length, pts: P2[] = [], from: number[] = [];
  const nor = sides.map(s => { const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], L = Math.hypot(dx, dz) || 1; return [dz / L, -dx / L, dx / L, dz / L] as const; });
  for (let k = 0; k < n; k++) {
    // the corner between side k−1 and side k
    const p = (k + n - 1) % n, A = nor[p]!, B = nor[k]!, ia = sides[p]!.inset, ib = sides[k]!.inset, c = sides[k]!.a;
    const cr = A[2] * B[3] - A[3] * B[2];
    if (Math.abs(cr) < 0.02) {
      const a: P2 = [c[0] + A[0] * ia, c[1] + A[1] * ia], b: P2 = [c[0] + B[0] * ib, c[1] + B[1] * ib];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-3) { pts.push(a); from.push(-1); }
      pts.push(b); from.push(k);
      continue;
    }
    // (where the two moved lines meet; a very sharp corner is cut off)
    const ax = c[0] + A[0] * ia, az = c[1] + A[1] * ia, bx = c[0] + B[0] * ib, bz = c[1] + B[1] * ib;
    const t = ((bx - ax) * B[3] - (bz - az) * B[2]) / cr, x = ax + A[2] * t, z = az + A[3] * t, far = Math.hypot(x - c[0], z - c[1]);
    const cap = 5 * Math.max(ia, ib, 0.05), f = far > cap ? cap / far : 1;
    pts.push([c[0] + (x - c[0]) * f, c[1] + (z - c[1]) * f]); from.push(k);
  }
  return { pts, from };
}

/** is a ring the way round the building's are (its inside on the left seen from above)? */
export const facesIn = (r: P2[]): boolean => shoelace(r) < 0;
