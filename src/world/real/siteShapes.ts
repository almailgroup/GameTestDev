/**
 * Shapes the wild landmarks share (siteNature.ts): sheets laid over the lie of the land with their own
 * outline (a pool, a sandbank, a reef), bands along a line, buildings raised from their real plans.
 */
import * as THREE from "three";
import type { Kit, Shape } from "../kit/Kit";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";

export type V3 = [number, number, number];

const _c = new THREE.Color();
const LIN = new Map<string, V3>();
/** a colour as the Kit's `mesh` takes it (linear) */
export function linear(col: string): V3 {
  let v = LIN.get(col);
  if (!v) { _c.set(col); LIN.set(col, v = [_c.r, _c.g, _c.b]); }
  return v;
}
export const blend = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** a ring's area, + when it runs from +x to +z (clockwise seen from above) */
export function area2(r: readonly P2[]): number {
  let s = 0;
  for (let i = 0; i < r.length; i++) { const a = r[i]!, b = r[(i + 1) % r.length]!; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}

/** an outline (with holes in it) as triangles, facing up: the corners, and three of them each */
export function tiles(ring: readonly P2[], holes: readonly (readonly P2[])[] = []): { pts: P2[]; tri: [number, number, number][] } {
  const v = (r: readonly P2[]) => r.map(p => new THREE.Vector2(p[0], p[1]));
  const pts = [...ring, ...holes.flat()] as P2[];
  const tri = THREE.ShapeUtils.triangulateShape(v(ring), holes.map(v)).map(t => {
    const [a, b, c] = t as [number, number, number], A = pts[a]!, B = pts[b]!, C = pts[c]!;
    // (from above, x right and z down: turned the way that faces up)
    return (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0 ? [a, c, b] : [a, b, c];
  }) as [number, number, number][];
  return { pts, tri };
}

/** a point of a sheet: its height, its colour (linear) and gloss */
export interface Look { y: number; col: V3; gloss?: number }

/**
 * A sheet over the ground in an outline (with holes), cut into triangles no side of which is longer than
 * `side` m, each corner's height and colour as `at` says; lit as if it were level, so it reads as water
 * or sand and not as facets.
 */
export function sheet(k: Kit, ring: readonly P2[], holes: readonly (readonly P2[])[], side: number, at: (x: number, z: number) => Look): void {
  const steps = sheetSteps(k, ring, holes, side, at);
  while (!steps.next().done);
}
/** a big sheet, a part at a time (its corners' looks are what take long): it's drawn when it's done */
export function* sheetSteps(k: Kit, ring: readonly P2[], holes: readonly (readonly P2[])[], side: number, at: (x: number, z: number) => Look): Generator<void, void, unknown> {
  const { pts, tri } = tiles(ring, holes), mid = new Map<number, number>(), P: P2[] = [...pts], out: number[] = [];
  const len = (a: number, b: number) => Math.hypot(P[a]![0] - P[b]![0], P[a]![1] - P[b]![1]);
  const half = (a: number, b: number) => {
    const key = Math.min(a, b) * 65536 + Math.max(a, b);
    let m = mid.get(key);
    if (m === undefined) { m = P.length; P.push([(P[a]![0] + P[b]![0]) / 2, (P[a]![1] + P[b]![1]) / 2]); mid.set(key, m); }
    return m;
  };
  // (the longest side halved until none is too long: both the triangles on a side cut it at the same points)
  const todo = tri.map(t => [...t] as [number, number, number]);
  for (let turn = 1; todo.length; turn++) {
    if (turn % 1500 === 0) yield;
    const [a, b, c] = todo.pop()!, ab = len(a, b), bc = len(b, c), ca = len(c, a), m = Math.max(ab, bc, ca);
    if (m <= side) { out.push(a, b, c); continue; }
    if (m === ab) { const h = half(a, b); todo.push([a, h, c], [h, b, c]); }
    else if (m === bc) { const h = half(b, c); todo.push([a, b, h], [a, h, c]); }
    else { const h = half(c, a); todo.push([a, b, h], [h, b, c]); }
  }
  const pos: number[] = [], nor: number[] = [], col: number[] = [], fx: number[] = [];
  for (const [i, [x, z]] of P.entries()) { if (i % 160 === 159) yield; const l = at(x, z); pos.push(x, l.y, z); nor.push(0, 1, 0); col.push(...l.col); fx.push(0, l.gloss ?? 0); }
  k.mesh(pos, nor, col, fx, out);
}

/**
 * A band along a line (closed or not), from `a` to `b` m to its left (looking along it, from above; − to
 * its right), each side's height and colour as `at` says (`t`: 0 at a, 1 at b; `s`: how far along).
 * `wide`: how much of the way out to b it goes, by how far along (a ragged outer edge).
 */
export function band(k: Kit, line: readonly P2[], closed: boolean, a: number, b: number, at: (x: number, z: number, t: number, s: number) => Look, wide?: (s: number) => number): void {
  const n = line.length, pos: number[] = [], nor: number[] = [], col: number[] = [], fx: number[] = [], idx: number[] = [];
  let s = 0;
  for (let i = 0; i < n + (closed ? 1 : 0); i++) {
    const p = line[i % n]!, q = line[closed ? (i + n - 1) % n : Math.max(0, i - 1)]!, r = line[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!;
    let dx = r[0] - q[0], dz = r[1] - q[1];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    if (i) { const o = line[(i - 1) % n]!; s += Math.hypot(p[0] - o[0], p[1] - o[1]); }
    for (const [t, d] of [[0, a], [1, wide ? a + (b - a) * wide(s) : b]] as const) {
      const x = p[0] + dz * d, z = p[1] - dx * d, o = at(x, z, t, s);
      pos.push(x, o.y, z); nor.push(0, 1, 0); col.push(...o.col); fx.push(0, o.gloss ?? 0);
    }
    if (i) { const e = i * 2; if (b > a) idx.push(e - 2, e, e - 1, e, e + 1, e - 1); else idx.push(e - 2, e - 1, e, e, e - 1, e + 1); }
  }
  k.mesh(pos, nor, col, fx, idx);
}

/** a path of trodden sand (or tarmac) along a line, `w` wide, over the lie of the land, its edges running out into the ground's own colour */
export function track(k: Kit, c: SiteCtx, line: readonly P2[], w: number, col: string, edge: string, lift = 0.06, gloss = 0): void {
  const fine: P2[] = [];
  line.forEach((p, i) => {
    if (!i) { fine.push(p); return; }
    const o = line[i - 1]!, n = Math.max(1, Math.ceil(Math.hypot(p[0] - o[0], p[1] - o[1]) / 5));
    for (let j = 1; j <= n; j++) fine.push([o[0] + (p[0] - o[0]) * j / n, o[1] + (p[1] - o[1]) * j / n]);
  });
  const A = linear(col), B = linear(edge), h = w / 2;
  for (const [a, b, p, q] of [[-h, -h * 0.55, B, A], [-h * 0.55, h * 0.55, A, A], [h * 0.55, h, A, B]] as const) {
    band(k, fine, false, a, b, (x, z, t) => ({ y: c.ground(x, z) + (t === 0 ? (p === B ? lift * 0.3 : lift) : q === B ? lift * 0.3 : lift), col: t ? q : p, gloss }));
  }
}

/** a building raised from its plan: its walls `h` high from y in `col`, its flat roof in `top` (`parapet`: the walls going up past it) */
export function raise(k: Kit, ring: readonly P2[], y: number, h: number, col: string, top: string, parapet = 0, o?: Shape): void {
  const cw = area2(ring) > 0, t = 0.25;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!, [a, b] = cw ? [q, p] : [p, q];
    k.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], y + h + parapet, b[1]], [a[0], y + h + parapet, a[1]], col, o);
    if (parapet > 0) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.4) return;
      const nx = (b[1] - a[1]) / L * t, nz = -(b[0] - a[0]) / L * t, hi = y + h + parapet;
      // (a, b run with the outside on the right: the inner face and the coping)
      k.quad([b[0] + nx, y + h, b[1] + nz], [a[0] + nx, y + h, a[1] + nz], [a[0] + nx, hi, a[1] + nz], [b[0] + nx, hi, b[1] + nz], col, o);
      k.quad([a[0], hi, a[1]], [b[0], hi, b[1]], [b[0] + nx, hi, b[1] + nz], [a[0] + nx, hi, a[1] + nz], col, o);
    }
  });
  const { pts, tri } = tiles(ring);
  for (const [a, b, c] of tri) k.tri([pts[a]![0], y + h, pts[a]![1]], [pts[b]![0], y + h, pts[b]![1]], [pts[c]![0], y + h, pts[c]![1]], top);
}

/** a building's plan made solid: boxes along strips `step` m deep (its walls' crooked lines followed to within that) */
export function solidPlan(k: Kit, ring: readonly P2[], y0: number, y1: number, step = 2): void {
  const zs = ring.map(p => p[1]), z0 = Math.min(...zs), z1 = Math.max(...zs), n = Math.max(1, Math.ceil((z1 - z0) / step)), d = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const z = z0 + (i + 0.5) * d, xs: number[] = [];
    ring.forEach((p, j) => { const q = ring[(j + 1) % ring.length]!; if ((p[1] > z) !== (q[1] > z)) xs.push(p[0] + (q[0] - p[0]) * (z - p[1]) / (q[1] - p[1])); });
    xs.sort((a, b) => a - b);
    for (let j = 0; j + 1 < xs.length; j += 2) if (xs[j + 1]! - xs[j]! > 0.2) k.solid((xs[j]! + xs[j + 1]!) / 2, z, xs[j + 1]! - xs[j]!, d, y0, y1);
  }
}
