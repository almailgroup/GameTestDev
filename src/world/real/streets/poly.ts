/**
 * Convex polygons for the street builder: every flat surface (a ribbon's quad, a junction's piece,
 * a pavement's strip, a dash of paint) is one, so two of them can be cut against each other exactly.
 *
 * A polygon keeps, at each corner, its place and what's laid there: x, z (in the tile's own frame),
 * y (the surface's height), yb (the height of what it stands on: a raised kerb's foot), s and u (its
 * place along and across the band it's part of, for the road shader). Its corners run anticlockwise
 * seen with x to the right and z up (the maths way round: from above, with z south, that's clockwise),
 * and each edge carries a tag saying what it was made as (a road's left edge, a cut …).
 */

/** numbers per corner: x, z, y, yb, s, u */
export const S = 6;

/** what an edge was made as */
export const Tag = {
  /** a cross-section (a ribbon's joint, a junction's inside): never a kerb */
  X: 0,
  /** a road's left edge (left of the way its points run) */
  L: 1,
  /** its right edge */
  R: 2,
  /** a junction's own outline (a corner's curve, a stub's side, a dead end) */
  K: 3,
  /** made by cutting one polygon against another */
  C: 4,
  /** the tile's edge */
  E: 5,
  /** a strip's outer edge (a pavement's back) */
  O: 6,
} as const;
export type Tag = (typeof Tag)[keyof typeof Tag];

export interface Poly {
  /** corners, S numbers each */
  v: number[];
  /** each edge's tag: edge i runs from corner i to corner i + 1 */
  t: number[];
  /** (its edges' lines, a·x + b·z + c ≥ 0 inside, made when first needed: a polygon never changes) */
  e?: number[];
}

/** polygons smaller than this are dropped (m²) */
export const TINY = 2e-4;

export const count = (p: Poly): number => p.v.length / S;

/** its area (positive anticlockwise) */
export function area(p: Poly): number {
  const v = p.v, n = v.length / S;
  let a = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) a += v[j * S]! * v[i * S + 1]! - v[i * S]! * v[j * S + 1]!;
  return a / 2;
}

export interface Box { x0: number; z0: number; x1: number; z1: number }
export function boxOf(p: Poly): Box {
  const v = p.v;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < v.length; i += S) {
    const x = v[i]!, z = v[i + 1]!;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  return { x0, z0, x1, z1 };
}
export function yRange(p: Poly): [number, number] {
  let a = Infinity, b = -Infinity;
  for (let i = 2; i < p.v.length; i += S) { const y = p.v[i]!; if (y < a) a = y; if (y > b) b = y; }
  return [a, b];
}

/** turn it anticlockwise if it isn't (tags kept with their edges) */
export function orient(p: Poly): Poly {
  if (area(p) >= 0) return p;
  const n = count(p), v: number[] = [], t: number[] = [];
  for (let i = n - 1; i >= 0; i--) { for (let k = 0; k < S; k++) v.push(p.v[i * S + k]!); }
  // (edge i → i+1 becomes edge (n-2-i) → (n-1-i) … reversed: the edge from new corner k to k+1 is old edge n-2-k)
  for (let k = 0; k < n; k++) t.push(p.t[(2 * n - 2 - k) % n]!);
  return { v, t };
}

let D = new Float64Array(256);
/**
 * The part of a polygon where a·x + b·z + c ≥ 0. The new edge along the line gets `tag`.
 * Every number of a corner is interpolated along the edge it's cut from.
 */
export function clipHalf(p: Poly, a: number, b: number, c: number, tag: number): Poly | null {
  const v = p.v, n = v.length / S;
  let allIn = true, allOut = true;
  if (n > D.length) D = new Float64Array(n * 2);
  const d = D;
  for (let i = 0; i < n; i++) {
    const di = a * v[i * S]! + b * v[i * S + 1]! + c;
    d[i] = di;
    if (di < -1e-9) allIn = false; else allOut = false;
  }
  if (allIn) return p;
  if (allOut) return null;
  const ov: number[] = [], ot: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1, di = d[i]!, dj = d[j]!, iIn = di >= -1e-9, jIn = dj >= -1e-9;
    if (iIn) {
      for (let k = 0; k < S; k++) ov.push(v[i * S + k]!);
      ot.push(p.t[i]!);
      if (!jIn) {
        const f = di / (di - dj);
        for (let k = 0; k < S; k++) ov.push(v[i * S + k]! + (v[j * S + k]! - v[i * S + k]!) * f);
        ot.push(tag);
      }
    } else if (jIn) {
      const f = di / (di - dj);
      for (let k = 0; k < S; k++) ov.push(v[i * S + k]! + (v[j * S + k]! - v[i * S + k]!) * f);
      ot.push(p.t[i]!);
    }
  }
  return clean({ v: ov, t: ot });
}

/** drop corners that sit on the one before (cutting leaves them) */
export function clean(p: Poly): Poly | null {
  const v = p.v, n = v.length / S;
  if (n < 3) return null;
  let dup = false;
  for (let i = 0; i < n && !dup; i++) {
    const j = (i + 1) % n;
    if (Math.abs(v[i * S]! - v[j * S]!) < 1e-7 && Math.abs(v[i * S + 1]! - v[j * S + 1]!) < 1e-7) dup = true;
  }
  if (!dup) return Math.abs(area(p)) > TINY ? p : null;
  const ov: number[] = [], ot: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (Math.abs(v[i * S]! - v[j * S]!) < 1e-7 && Math.abs(v[i * S + 1]! - v[j * S + 1]!) < 1e-7) continue;
    for (let k = 0; k < S; k++) ov.push(v[i * S + k]!);
    ot.push(p.t[i]!);
  }
  if (ov.length < 3 * S) return null;
  const q = { v: ov, t: ot };
  return Math.abs(area(q)) > TINY ? q : null;
}

/** the edge lines of a convex polygon, as a·x + b·z + c ≥ 0 inside (a, b of unit length), three numbers an edge */
export function lines(q: Poly): number[] {
  if (q.e) return q.e;
  const v = q.v, n = v.length / S, e: number[] = new Array(n * 3);
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const x0 = v[i * S]!, z0 = v[i * S + 1]!, dx = v[j * S]! - x0, dz = v[j * S + 1]! - z0, l = Math.sqrt(dx * dx + dz * dz);
    // (two corners all but on each other: which way that edge runs is anyone's guess, and nothing's cut by it)
    if (l < 1e-4) { e[i * 3] = 0; e[i * 3 + 1] = 0; e[i * 3 + 2] = 1; continue; }
    // (anticlockwise: the inside is on the left of each edge)
    const a = -dz / l, b = dx / l;
    e[i * 3] = a; e[i * 3 + 1] = b; e[i * 3 + 2] = -(a * x0 + b * z0);
  }
  return q.e = e;
}

/**
 * Do two convex polygons overlap by more than `tol` metres (separating axes)? Touching edges don't
 * count.
 */
export function overlaps(p: Poly, q: Poly, tol = 1e-3): boolean {
  return !separates(p, q, tol) && !separates(q, p, tol);
}
function separates(A: Poly, B: Poly, tol: number): boolean {
  const e = lines(A), n = e.length / 3, bv = B.v, m = bv.length;
  for (let i = 0; i < n; i++) {
    const a = e[i * 3]!, b = e[i * 3 + 1]!, c = e[i * 3 + 2]!;
    let maxIn = -Infinity;
    for (let k = 0; k < m; k += S) { const d = a * bv[k]! + b * bv[k + 1]! + c; if (d > maxIn) { maxIn = d; if (maxIn > tol) break; } }
    if (maxIn <= tol) return true;
  }
  return false;
}

/** p ∩ q (q convex); the new edges are tagged `tag` */
export function intersect(p: Poly, q: Poly, tag: number = Tag.C): Poly | null {
  let cur: Poly | null = p;
  const e = lines(q), n = e.length / 3;
  for (let i = 0; i < n && cur; i++) cur = clipHalf(cur, e[i * 3]!, e[i * 3 + 1]!, e[i * 3 + 2]!, tag);
  return cur;
}

/** p − q (q convex), as convex pieces; the new edges are tagged `tag` */
export function subtract(p: Poly, q: Poly, tag: number = Tag.C): Poly[] {
  const out: Poly[] = [];
  let cur: Poly | null = p;
  const e = lines(q), n = e.length / 3;
  for (let i = 0; i < n && cur; i++) {
    const a = e[i * 3]!, b = e[i * 3 + 1]!, c = e[i * 3 + 2]!;
    const outside = clipHalf(cur, -a, -b, -c, tag);
    if (outside) out.push(outside);
    cur = clipHalf(cur, a, b, c, tag);
  }
  return out;
}

/** is (x, z) inside a convex polygon, by at least `m` metres (m < 0: within -m of it)? */
export function inside(q: Poly, x: number, z: number, m = 0): boolean {
  const e = lines(q), n = e.length / 3;
  for (let i = 0; i < n; i++) if (e[i * 3]! * x + e[i * 3 + 1]! * z + e[i * 3 + 2]! < m) return false;
  return true;
}

/**
 * Where a segment runs inside a convex polygon (by more than `m`): its parameter range [t0, t1] on
 * 0 … 1, or null.
 */
export function segmentInside(q: Poly, x0: number, z0: number, x1: number, z1: number, m = 0): [number, number] | null {
  let t0 = 0, t1 = 1;
  const e = lines(q), n = e.length / 3, dx = x1 - x0, dz = z1 - z0;
  for (let i = 0; i < n; i++) {
    const a = e[i * 3]!, b = e[i * 3 + 1]!, c = e[i * 3 + 2]!;
    const f0 = a * x0 + b * z0 + c - m, df = a * dx + b * dz;
    if (Math.abs(df) < 1e-12) { if (f0 < 0) return null; continue; }
    const t = -f0 / df;
    if (df > 0) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
    if (t0 >= t1) return null;
  }
  return [t0, t1];
}

/** a polygon from corners (x, z, y, yb, s, u each) and edge tags; turned anticlockwise */
export function poly(corners: number[][], tags: number[]): Poly | null {
  const v: number[] = [];
  for (const c of corners) for (let k = 0; k < S; k++) v.push(c[k] ?? 0);
  const p = clean({ v, t: tags.slice() });
  return p ? orient(p) : null;
}

/** the height (and the rest) at a point inside a polygon: by the triangle of its fan it falls in */
export function sampleAt(p: Poly, x: number, z: number, k: number): number {
  const v = p.v, n = v.length / S;
  for (let i = 1; i + 1 < n; i++) {
    const ax = v[0]!, az = v[1]!, bx = v[i * S]!, bz = v[i * S + 1]!, cx = v[(i + 1) * S]!, cz = v[(i + 1) * S + 1]!;
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
    if (l1 >= -1e-6 && l2 >= -1e-6 && l3 >= -1e-6) return l1 * v[k]! + l2 * v[i * S + k]! + l3 * v[(i + 1) * S + k]!;
  }
  // (outside, if only by a hair: the nearest place on its outline's)
  let at = v[k]!, bd = Infinity;
  for (let i = 0; i < n; i++) {
    const a = i * S, b = (i + 1) % n * S, dx = v[b]! - v[a]!, dz = v[b + 1]! - v[a + 1]!, t = Math.max(0, Math.min(1, ((x - v[a]!) * dx + (z - v[a + 1]!) * dz) / (dx * dx + dz * dz || 1)));
    const d = (v[a]! + dx * t - x) ** 2 + (v[a + 1]! + dz * t - z) ** 2;
    if (d < bd) { bd = d; at = v[a + k]! + (v[b + k]! - v[a + k]!) * t; }
  }
  return at;
}

/** whether a polygon's corners all turn the same way (anticlockwise), within a sliver */
export function isConvex(p: Poly): boolean {
  const v = p.v, n = v.length / S;
  for (let i = 0; i < n; i++) {
    const b = (i + 1) % n, c = (i + 2) % n;
    const ux = v[b * S]! - v[i * S]!, uz = v[b * S + 1]! - v[i * S + 1]!, wx = v[c * S]! - v[b * S]!, wz = v[c * S + 1]! - v[b * S + 1]!;
    const t = ux * wz - uz * wx;
    // (its sine only where it might turn right)
    if (t < 0 && t < -1e-5 * (Math.sqrt((ux * ux + uz * uz) * (wx * wx + wz * wz)) + 1e-9)) return false;
  }
  return true;
}

/** a polygon that isn't convex (a quad on the inside of a sharp bend …) as convex pieces: its ears */
export function convexParts(p: Poly): Poly[] {
  if (isConvex(p)) return [p];
  const v = p.v, idx = Array.from({ length: v.length / S }, (_, i) => i), out: Poly[] = [];
  const X = (i: number) => v[i * S]!, Z = (i: number) => v[i * S + 1]!;
  const cross = (a: number, b: number, c: number) => (X(b) - X(a)) * (Z(c) - Z(a)) - (Z(b) - Z(a)) * (X(c) - X(a));
  const n0 = idx.length;
  // (each corner's original next corner: an ear's edge keeps its tag only where it was the polygon's own)
  const tagOf = (a: number, b: number) => (b === (a + 1) % n0 ? p.t[a]! : Tag.C);
  let guard = 0;
  while (idx.length > 3 && guard++ < 200) {
    let cut = -1;
    for (let k = 0; k < idx.length; k++) {
      const a = idx[(k + idx.length - 1) % idx.length]!, b = idx[k]!, c = idx[(k + 1) % idx.length]!;
      if (cross(a, b, c) <= 1e-9) continue;
      let ok = true;
      for (const q of idx) {
        if (q === a || q === b || q === c) continue;
        if (cross(a, b, q) >= -1e-9 && cross(b, c, q) >= -1e-9 && cross(c, a, q) >= -1e-9) { ok = false; break; }
      }
      if (ok) { cut = k; break; }
    }
    if (cut < 0) break;
    const a = idx[(cut + idx.length - 1) % idx.length]!, b = idx[cut]!, c = idx[(cut + 1) % idx.length]!;
    const tri = poly([a, b, c].map(i => v.slice(i * S, i * S + S)), [tagOf(a, b), tagOf(b, c), Tag.C]);
    if (tri) out.push(tri);
    idx.splice(cut, 1);
  }
  if (idx.length === 3) {
    const [a, b, c] = idx as [number, number, number];
    if (cross(a, b, c) > 1e-9) { const tri = poly([a, b, c].map(i => v.slice(i * S, i * S + S)), [tagOf(a, b), tagOf(b, c), tagOf(c, a)]); if (tri) out.push(tri); }
  }
  return out;
}
