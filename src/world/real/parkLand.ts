/**
 * The ground of real Kuwait's big parks (siteParks.ts): a sheet of lawn over a park's real outline,
 * on the terrain, raised into hills, banks and lake shores where the park has them, and what lies on
 * it (paths, sand, water with its shore, planting). Everything's in the site's own frame, metres.
 *
 * - The terrain can't be dug, so a lake's water is laid just over the highest ground under it and the
 *   lawn round it is brought up to its rim in a gentle bank: from the shore it looks like a lake in
 *   the lawn, and it's a wade deep.
 * - What's raised (and the paths) is walked on as it's drawn: its triangles go in `SiteCtx.floor`,
 *   which RealSites hands to the physics as ground.
 * - `Land.at` is the height of the sheet as it's drawn (between its corners, not the formula it was
 *   made from), so whatever's laid on it lies on it.
 */
import * as THREE from "three";
import { rng, type Grain, type Kit, type Shape } from "../kit/Kit";
import { inPoly, type P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import type { TreeKind } from "../env/treeSpots";
import { upQuad, upTri } from "./siteBuildersExtra";

export type V3 = [number, number, number];
export const TAU = Math.PI * 2;

/** how far (x, z) is from a line of points */
export function lineDist(x: number, z: number, l: readonly P2[]): number {
  let m = Infinity;
  for (let i = 0; i + 1 < l.length; i++) {
    const [ax, az] = l[i]!, dx = l[i + 1]![0] - ax, dz = l[i + 1]![1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return m;
}

/** a polygon's edge, near a point: how far (+ outside, − inside) */
export function polyDist(x: number, z: number, r: readonly P2[]): number {
  let d = Infinity, c = false;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
    const [xb, zb] = r[b]!, [xa, za] = r[a]!, ex = xa - xb, ez = za - zb, L2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - xb) * ex + (z - zb) * ez) / L2)), px = x - xb - ex * t, pz = z - zb - ez * t;
    d = Math.min(d, px * px + pz * pz);
    if ((za > z) !== (zb > z) && x < (xb - xa) * (z - za) / (zb - za) + xa) c = !c;
  }
  return (c ? -1 : 1) * Math.sqrt(d);
}

export function boxOf(r: readonly P2[]): [number, number, number, number] {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return [x0, z0, x1, z1];
}

/** flat [x, z, x, z, …] as points */
export function pts(a: readonly number[]): P2[] {
  const out: P2[] = [];
  for (let i = 0; i + 1 < a.length; i += 2) out.push([a[i]!, a[i + 1]!]);
  return out;
}

/** a line (or a ring) through the same points, its corners rounded (Chaikin's, `n` times) */
export function rounded(p: readonly P2[], closed = false, n = 1): P2[] {
  let q = p.slice();
  for (let k = 0; k < n; k++) {
    const out: P2[] = [], m = q.length;
    if (!closed) out.push(q[0]!);
    for (let i = 0; i < (closed ? m : m - 1); i++) {
      const a = q[i]!, b = q[(i + 1) % m]!;
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    if (!closed) out.push(q[m - 1]!);
    q = out;
  }
  return q;
}

/** a ring of `n` points round (x, z), radii `rx`, `rz`, turned by `a` */
export function ellipse(x: number, z: number, rx: number, rz = rx, n = 24, a = 0): P2[] {
  const c = Math.cos(a), s = Math.sin(a);
  // (anticlockwise from above, as the outlines go)
  return Array.from({ length: n }, (_, i) => { const t = -i / n * TAU, p = Math.cos(t) * rx, q = Math.sin(t) * rz; return [x + p * c - q * s, z + p * s + q * c] as P2; });
}

/** the way a ring's points go: +1 anticlockwise from above (x east, z south) */
function turnOf(r: readonly P2[]): number {
  let s = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j]![0] * r[i]![1] - r[i]![0] * r[j]![1];
  return s < 0 ? 1 : -1;
}

/** a ring grown by `by` m (in, if less than nothing), its corners mitred */
export function offsetRing(r: readonly P2[], by: number): P2[] {
  const n = r.length, s = turnOf(r);
  return r.map((p, i) => {
    const a = r[(i + n - 1) % n]!, b = r[(i + 1) % n]!;
    const l0 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l1 = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    // (outward of an edge going anticlockwise from above: to its right)
    const n0: P2 = [-(p[1] - a[1]) / l0 * s, (p[0] - a[0]) / l0 * s], n1: P2 = [-(b[1] - p[1]) / l1 * s, (b[0] - p[0]) / l1 * s];
    let mx = n0[0] + n1[0], mz = n0[1] + n1[1];
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml; mz /= ml;
    const k = Math.min(1.8, 1 / Math.max(0.3, mx * n0[0] + mz * n0[1]));
    return [p[0] + mx * by * k, p[1] + mz * by * k] as P2;
  });
}

/** still water in the ground: its edge, its height (default: just over the highest ground under it), how far its shore stands over it, how wide the shore's level and how steeply the bank falls away beyond that */
export interface Water { ring: P2[]; y?: number; rim?: number; flat?: number; slope?: number }

export interface LandOptions {
  edge: P2[];
  /** how far apart the sheet's corners are, m */
  cell: number;
  /** how much higher than the terrain it's made at a point (hills), m */
  bump?: (x: number, z: number) => number;
  waters?: Water[];
  /** the ground left out of the sheet (a building's own floor, a car park) */
  holes?: P2[][];
  /** how far over the terrain it lies where it's level with it */
  lift?: number;
}

export class Land {
  readonly x0: number; readonly z0: number; readonly nx: number; readonly nz: number; readonly cell: number;
  /** its corners' heights, and how far in from its edges they are (less than nothing: out of it) */
  private readonly H: Float32Array;
  private readonly F: Float32Array;
  /** …and from its outer edge alone */
  private readonly E: Float32Array;
  readonly waters: (Water & { y: number; rim: number; flat: number; slope: number })[];
  private readonly lift: number;

  constructor(readonly c: SiteCtx, private readonly o: LandOptions) {
    const [x0, z0, x1, z1] = boxOf(o.edge), g = this.cell = o.cell;
    this.x0 = Math.floor(x0 / g) * g; this.z0 = Math.floor(z0 / g) * g;
    this.nx = Math.ceil((x1 - this.x0) / g) + 1; this.nz = Math.ceil((z1 - this.z0) / g) + 1;
    this.H = new Float32Array(this.nx * this.nz); this.F = new Float32Array(this.nx * this.nz); this.E = new Float32Array(this.nx * this.nz);
    this.lift = o.lift ?? 0.05;
    this.waters = (o.waters ?? []).map(w => ({ rim: 0.32, flat: 6, slope: 0.09, ...w, y: w.y ?? this.over(w.ring) + 0.1 }));
  }

  /** the highest ground under a ring */
  over(ring: readonly P2[]): number {
    let h = -Infinity;
    for (const [x, z] of ring) h = Math.max(h, this.c.ground(x, z));
    return h;
  }

  /** its corners' heights, a few rows at a time */
  *make(): Generator<void, void, unknown> {
    const { o, nx, nz, cell, H, F, c } = this, boxes = this.waters.map(w => boxOf(w.ring)), holes = o.holes ?? [], hb = holes.map(boxOf);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = this.x0 + i * cell, z = this.z0 + j * cell, k = j * nx + i;
        let f = this.E[k] = -polyDist(x, z, o.edge), g = c.ground(x, z);
        // (near its edge a street's bank may stand up between two corners: over it there)
        if (f > -cell * 1.5 && f < cell * 2) for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]] as const) g = Math.max(g, Math.min(g + 0.25, c.ground(x + dx * cell, z + dz * cell)));
        let h = g + this.lift + (f > -cell * 1.5 ? o.bump?.(x, z) ?? 0 : 0);
        this.waters.forEach((w, q) => {
          const b = boxes[q]!, far = Math.max(b[0] - x, x - b[2], b[1] - z, z - b[3]);
          if (far > 40) { f = Math.min(f, far); return; }
          const d = polyDist(x, z, w.ring);
          h = Math.max(h, w.y + w.rim - Math.max(0, d - w.flat) * w.slope);
          // (the sheet runs half a metre short of the water's edge: its coping covers the rest)
          f = Math.min(f, d - 0.3);
        });
        holes.forEach((r, q) => {
          const b = hb[q]!, far = Math.max(b[0] - x, x - b[2], b[1] - z, z - b[3]);
          f = Math.min(f, far > cell * 2 ? far : polyDist(x, z, r));
        });
        H[k] = h; F[k] = f;
      }
      if (j % 4 === 3) yield;
    }
  }

  /** the sheet's height at a point (off its grid: the terrain's) */
  at(x: number, z: number): number {
    const fx = (x - this.x0) / this.cell, fz = (z - this.z0) / this.cell, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= this.nx - 1 || j >= this.nz - 1) return this.c.ground(x, z) + this.lift;
    const a = fx - i, b = fz - j, k = j * this.nx + i, H = this.H, h00 = H[k]!, h11 = H[k + this.nx + 1]!;
    // (two triangles a cell, split from its (0, 0) corner to its (1, 1))
    return a >= b ? h00 + (H[k + 1]! - h00) * a + (h11 - H[k + 1]!) * b : h00 + (H[k + this.nx]! - h00) * b + (h11 - H[k + this.nx]!) * a;
  }

  /** how far in from the sheet's edges a point is (about) */
  inside(x: number, z: number): number {
    const fx = (x - this.x0) / this.cell, fz = (z - this.z0) / this.cell, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= this.nx - 1 || j >= this.nz - 1) return -Infinity;
    const a = fx - i, b = fz - j, k = j * this.nx + i, F = this.F;
    return (F[k]! * (1 - a) + F[k + 1]! * a) * (1 - b) + (F[k + this.nx]! * (1 - a) + F[k + this.nx + 1]! * a) * b;
  }

  private normal(i: number, j: number): V3 {
    const { nx, nz, H, cell } = this, i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz - 1, j + 1);
    const dx = (H[j * nx + i1]! - H[j * nx + i0]!) / ((i1 - i0) * cell), dz = (H[j1 * nx + i]! - H[j0 * nx + i]!) / ((j1 - j0) * cell), l = Math.hypot(dx, 1, dz);
    return [-dx / l, 1 / l, -dz / l];
  }

  /** draw it, `paint` its colour at a point (a hex, from a few), what's raised off the terrain made ground to walk on; `glow`: how brightly it's floodlit at a point at night (0 … 1) */
  *draw(k: Kit, paint: (x: number, z: number) => string, look: Grain | undefined = lookOf(paint(this.x0, this.z0)), glow?: (x: number, z: number) => number): Generator<void, void, unknown> {
    const { nx, nz, cell, H, F, c } = this, B = Math.max(4, Math.round(96 / cell)), cols = new Map<string, V3>(), _c = new THREE.Color();
    const colour = (hex: string): V3 => { let q = cols.get(hex); if (!q) { _c.set(hex); cols.set(hex, q = [_c.r, _c.g, _c.b]); } return q; };
    type C = { p: V3; n: V3; f: number; t: V3 };
    // (by a lake's edge or a building's, how far out of it a point is is measured there: straight lines between the
    // corners' distances, a cell apart, would leave lawn over the water in the bays of its shore)
    const shores = [...this.waters.map(w => ({ r: w.ring, by: 0.3 })), ...(this.o.holes ?? []).map(r => ({ r, by: 0 }))].map(q => ({ ...q, b: boxOf(q.r) }));
    k.lod(0);
    let made = 0, cuts = 0;
    for (let bj = 0; bj < nz - 1; bj += B) for (let bi = 0; bi < nx - 1; bi += B) {
      const pos: number[] = [], nor: number[] = [], col: number[] = [], fx: number[] = [], idx: number[] = [];
      for (let j = bj; j < Math.min(nz - 1, bj + B); j++) for (let i = bi; i < Math.min(nx - 1, bi + B); i++) {
        const K = j * nx + i;
        if (F[K]! <= 0 && F[K + 1]! <= 0 && F[K + nx]! <= 0 && F[K + nx + 1]! <= 0) continue;
        const v = (a: number, b: number): C => { const q = (j + b) * nx + i + a; return { p: [this.x0 + (i + a) * cell, H[q]!, this.z0 + (j + b) * cell], n: this.normal(i + a, j + b), f: F[q]!, t: colour(paint(this.x0 + (i + a) * cell, this.z0 + (j + b) * cell)) }; };
        const v00 = v(0, 0), v10 = v(1, 0), v01 = v(0, 1), v11 = v(1, 1);
        // (one that reaches the shore is cut smaller where it needs it, on the same two planes, each piece by its own corners' distances)
        const parts: C[][] = [];
        const by = Math.min(v00.f, v10.f, v01.f, v11.f) < cell * 1.5 ? shores.filter(({ b }) => v00.p[0] > b[0] - cell && v00.p[0] < b[2] && v00.p[2] > b[1] - cell && v00.p[2] < b[3]) : [];
        if (by.length) {
          const E = [this.E[K]!, this.E[K + 1]!, this.E[K + nx]!, this.E[K + nx + 1]!] as const, near = new Map<number, C>(), N = 8, on = (a: number, b: number): C => {
            let q = near.get(a * 16 + b);
            if (q) return q;
            const u = a / N, w = b / N, [m, U, W] = u >= w ? [v10, u - w, w] : [v01, w - u, u], mix = (o: V3, x: V3, y: V3): V3 => [0, 1, 2].map(e => o[e]! * (1 - U - W) + x[e]! * U + y[e]! * W) as V3;
            const p = mix(v00.p, m.p, v11.p);
            near.set(a * 16 + b, q = { p, n: mix(v00.n, m.n, v11.n), f: by.reduce((f, q) => Math.min(f, polyDist(p[0], p[2], q.r) - q.by), (E[0] * (1 - u) + E[1] * u) * (1 - w) + (E[2] * (1 - u) + E[3] * u) * w), t: mix(v00.t, m.t, v11.t) });
            return q;
          };
          const cut = (a: number, b: number, s: number): void => {
            const c0 = on(a, b), c1 = on(a + s, b), c2 = on(a, b + s), c3 = on(a + s, b + s), m = on(a + s / 2, b + s / 2), r = s / N * cell * 0.71;
            if (m.f < -r) return;
            const off = Math.max(Math.abs(m.f - (c0.f + c3.f) / 2), ...([[s / 2, 0, c0, c1], [0, s / 2, c0, c2], [s, s / 2, c1, c3], [s / 2, s, c2, c3]] as const).map(([i2, j2, x, y]) => s > 1 ? Math.abs(on(a + i2, b + j2).f - (x.f + y.f) / 2) : 0));
            if (m.f < r && off > 0.12 && s > 2) for (const [i2, j2] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) cut(a + i2 * s / 2, b + j2 * s / 2, s / 2);
            else parts.push([c0, c2, c3], [c0, c3, c1]);
          };
          cut(0, 0, N);
          if (++cuts % 12 === 0) yield;
        } else parts.push([v00, v01, v11], [v00, v11, v10]);
        for (const t of parts) {
          // (the part of it that's in)
          const q: C[] = [];
          for (let e = 0; e < 3; e++) {
            const a = t[e]!, b = t[(e + 1) % 3]!;
            if (a.f > 0) q.push(a);
            if ((a.f > 0) !== (b.f > 0)) { const s = a.f / (a.f - b.f), m = (x: V3, y: V3): V3 => [x[0] + (y[0] - x[0]) * s, x[1] + (y[1] - x[1]) * s, x[2] + (y[2] - x[2]) * s]; q.push({ p: m(a.p, b.p), n: m(a.n, b.n), f: 0, t: a.f > 0 ? a.t : b.t }); }
          }
          if (q.length < 3) continue;
          const i0 = pos.length / 3;
          let raised = false;
          for (const { p, n, t: rgb } of q) { pos.push(...p); nor.push(...n); col.push(...rgb); fx.push(glow ? 0.5 * Math.min(1, glow(p[0], p[2])) : 0, 0); if (p[1] - c.ground(p[0], p[2]) > 0.13) raised = true; }
          for (let e = 1; e + 1 < q.length; e++) { idx.push(i0, i0 + e, i0 + e + 1); if (raised) floor(k, c, q[0]!.p, q[e]!.p, q[e + 1]!.p); }
        }
      }
      if (idx.length) { k.patch(this.x0 + (bi + B / 2) * cell, this.z0 + (bj + B / 2) * cell); k.mesh(pos, nor, col, fx, idx, look); }
      if (++made % 2 === 0 || shores.length) yield;
    }
  }
}

const _w = new THREE.Vector3();
/** a triangle to walk on (drawn by somebody else), its corners in the current frame */
export function floor(k: Kit, c: SiteCtx, a: V3, b: V3, d: V3): void {
  if (!c.floor) return;
  for (const p of [a, b, d]) { k.toWorld(p[0], p[1], p[2], _w); c.floor.push(_w.x, _w.y, _w.z); }
}
/** a four-sided face drawn, facing up, and walked on: a ramp, a bridge's deck */
export function deck(k: Kit, c: SiteCtx, a: V3, b: V3, d: V3, e: V3, col: string, o?: Shape): void {
  upQuad(k, a, b, d, e, col, o);
  floor(k, c, a, b, d); floor(k, c, a, d, e);
}

export interface RibbonOptions { /** how far it may stand off the ground's own bends, metres (2 cm) */ close?: number; /** what it's made of, if its colour doesn't say (lookOf) */ grain?: Grain; /** how finely it may be cut to follow the ground: halved that many times */ fine?: number; lift?: number; closed?: boolean; /** walked on as drawn (default) */ walk?: boolean; /** a border each side, its colour (drawn near) */ border?: string; gloss?: number }

/** the two sides of a line `w` wide, mitred at its corners */
function sides(p: readonly P2[], w: number, closed: boolean): [P2[], P2[]] {
  const n = p.length, L: P2[] = [], R: P2[] = [];
  for (let i = 0; i < n; i++) {
    const a = closed ? p[(i + n - 1) % n]! : p[Math.max(0, i - 1)]!, q = p[i]!, b = closed ? p[(i + 1) % n]! : p[Math.min(n - 1, i + 1)]!;
    let ux = q[0] - a[0], uz = q[1] - a[1], vx = b[0] - q[0], vz = b[1] - q[1];
    const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
    if (lu < 1e-6) { ux = vx / (lv || 1); uz = vz / (lv || 1); } else { ux /= lu; uz /= lu; }
    if (lv < 1e-6) { vx = ux; vz = uz; } else { vx /= lv; vz /= lv; }
    let mx = -(uz + vz), mz = ux + vx;
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml; mz /= ml;
    const s = Math.min(1.7, 1 / Math.max(0.35, mx * -uz + mz * ux)) * w / 2;
    L.push([q[0] + mx * s, q[1] + mz * s]); R.push([q[0] - mx * s, q[1] - mz * s]);
  }
  return [L, R];
}

/** a way laid on the ground: a path, a promenade, a jogging track, `w` wide along a line, following the ground as closely as it needs to */
export function ribbon(k: Kit, land: Land, line: readonly P2[], w: number, col: string, o: RibbonOptions = {}): void {
  const lift = o.lift ?? 0.045, p = line.filter((q, i) => i === 0 || Math.hypot(q[0] - line[i - 1]![0], q[1] - line[i - 1]![1]) > 0.05), look = o.grain ?? (o.walk === false || o.gloss ? undefined : lookOf(col)), sh = o.gloss ? { gloss: o.gloss } : look ? { grain: look } : undefined;
  if (p.length < 2) return;
  const [L, R] = sides(p, w, !!o.closed), at = (q: P2, up = lift): V3 => [q[0], land.at(q[0], q[1]) + up, q[1]], mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const laid: [V3, V3, V3, V3][] = [];
  const strip = (l0: P2, r0: P2, l1: P2, r1: P2, depth: number, across = 3): void => {
    const lm = mid(l0, l1), rm = mid(r0, r1), a = at(l0), b = at(r0), d = at(r1), e = at(l1);
    let off = Math.max(Math.abs(at(lm)[1] - (a[1] + e[1]) / 2), Math.abs(at(rm)[1] - (b[1] + d[1]) / 2), Math.abs(at(mid(lm, rm))[1] - (a[1] + b[1] + d[1] + e[1]) / 4));
    const len = Math.hypot(l1[0] + r1[0] - l0[0] - r0[0], l1[1] + r1[1] - l0[1] - r0[1]) / 2;
    // (a bend may come between: at the quarters too)
    if (off <= (o.close ?? 0.02) && len > 2.4) for (const [u, v, f, g] of [[l0, l1, a, e], [r0, r1, b, d]] as const) for (const t of [0.25, 0.75]) off = Math.max(off, Math.abs(at([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t])[1] - f[1] - (g[1] - f[1]) * t));
    if (depth > 0 && (off > (o.close ?? 0.02) || len > 30) && len > 1.2) { strip(l0, r0, lm, rm, depth - 1, across); strip(lm, rm, l1, r1, depth - 1, across); return; }
    // (where the ground bends across it, it's laid in two halves, then four, then eight)
    if (across > 0 && !o.border) {
      const c0 = mid(l0, r0), c1 = mid(l1, r1);
      if (Math.max(Math.abs(at(c0)[1] - (a[1] + b[1]) / 2), Math.abs(at(c1)[1] - (d[1] + e[1]) / 2), Math.abs(at(mid(lm, rm))[1] - (a[1] + b[1] + d[1] + e[1]) / 4)) > 0.02) { strip(l0, c0, l1, c1, Math.max(depth, 1), across - 1); strip(c0, r0, c1, r1, Math.max(depth, 1), across - 1); return; }
    }
    if (o.walk === false) upQuad(k, a, b, d, e, col, sh); else deck(k, land.c, a, b, d, e, col, sh);
    if (o.border) laid.push([a, b, d, e]);
  };
  const n = p.length, m = o.closed ? n : n - 1;
  k.lod(0);
  for (let i = 0; i < m; i++) { const j = (i + 1) % n; strip(L[i]!, R[i]!, L[j]!, R[j]!, o.fine ?? 5); }
  if (o.border) {
    // (along both its edges, a hand wide, on the way itself: it can't come through it)
    k.lod(1);
    const on = (u: V3, v: V3, t: number): V3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t + 0.02, u[2] + (v[2] - u[2]) * t], t = Math.min(0.4, 0.28 / w);
    for (const [a, b, d, e] of laid) { upQuad(k, on(a, b, 0), on(e, d, 0), on(e, d, t), on(a, b, t), o.border); upQuad(k, on(b, a, 0), on(d, e, 0), on(d, e, t), on(b, a, t), o.border); }
  }
}

const looks = new Map<string, Grain | undefined>();
/** what ground of a colour is made of: greens are grass, deep yellows sand, the paler earth colours pavers; the rest (a court's paint, rubber) plain */
export function lookOf(col: string): Grain | undefined {
  if (looks.has(col)) return looks.get(col);
  const { h, s, l } = new THREE.Color(col).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace), d = h * 360;
  const look: Grain | undefined = d > 62 && d < 150 && s > 0.16 && l < 0.55 ? "grass" : d > 32 && d < 62 && s > 0.44 && l > 0.6 ? "sand" : d > 8 && d < 62 && l > 0.42 ? "pave" : undefined;
  looks.set(col, look);
  return look;
}

/** a line's runs that lie on the land, `m` m in from its edges: its own corners, and where it comes in and goes out */
export function onLand(land: Land, line: readonly P2[], m: number): P2[][] {
  const out: P2[][] = [];
  let run: P2[] = [], last: P2 | null = null;
  const add = (p: P2) => { const q = run[run.length - 1]; if (!q || Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.2) run.push(p); };
  const end = () => { if (last && run.length) add(last); if (run.length > 1) out.push(run); run = []; last = null; };
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
    for (let j = 0; j <= n; j++) {
      const p: P2 = [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n];
      if (land.inside(...p) < m) { end(); continue; }
      if (!last || j === 0 || j === n) add(p);
      last = p;
    }
  }
  end();
  return out;
}

/** a shape filled in, whatever its outline, each corner at `y` (a height, or the height at a point), facing up (or `down`: a ceiling, the underside of a roof) */
export function fill(k: Kit, ring: readonly P2[], y: number | ((x: number, z: number) => number), col: string, o?: Shape & { walk?: SiteCtx; down?: boolean }, holes: readonly P2[][] = []): void {
  const look = o?.walk && !o.gloss && !o.night ? lookOf(col) : undefined, sh = look ? { ...o, grain: look } : o;
  const all = [ring, ...holes].flat(), v = (r: readonly P2[]) => r.map(([a, b]) => new THREE.Vector2(a, b)), Y = (p: P2) => typeof y === "number" ? y : y(p[0], p[1]);
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v(ring), holes.map(v)) as [number, number, number][]) {
    const [p, q, r] = [all[a]!, all[b]!, all[c]!].map(t => [t[0], Y(t), t[1]] as V3) as [V3, V3, V3];
    if (!o?.down) upTri(k, p, q, r, col, sh);
    else if ((q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]) > 0) k.tri(p, r, q, col, sh);
    else k.tri(p, q, r, col, sh);
    if (o?.walk) floor(k, o.walk, p, q, r);
  }
}

/** what of a ring lies in a triangle of the land (cut against its sides, one after another) */
function clipTo(ring: readonly P2[], t: readonly P2[]): P2[] {
  let q: P2[] = ring.slice();
  const s = (t[1]![0] - t[0]![0]) * (t[2]![1] - t[0]![1]) - (t[1]![1] - t[0]![1]) * (t[2]![0] - t[0]![0]) > 0 ? 1 : -1;
  for (let e = 0; e < 3 && q.length; e++) {
    const a = t[e]!, b = t[(e + 1) % 3]!, side = (p: P2) => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) * s, out: P2[] = [];
    for (let i = 0; i < q.length; i++) {
      const p = q[i]!, r = q[(i + 1) % q.length]!, dp = side(p), dr = side(r);
      if (dp >= 0) out.push(p);
      if ((dp >= 0) !== (dr >= 0)) { const f = dp / (dp - dr); out.push([p[0] + (r[0] - p[0]) * f, p[1] + (r[1] - p[1]) * f]); }
    }
    q = out;
  }
  // (points that fell on one another)
  return q.filter((p, i) => { const r = q[(i + 1) % q.length]!; return Math.hypot(p[0] - r[0], p[1] - r[1]) > 1e-3; });
}

/** a shape laid on the land (sand, a plaza, a pitch, a flower bed): cut along the land's own triangles, so it lies on its banks as it does on its flats */
export function drape(k: Kit, land: Land, ring: readonly P2[], col: string | ((x: number, z: number) => string), lift = 0.045, walk = true, glow?: (x: number, z: number) => number): void {
  for (const _ of draping(k, land, ring, col, lift, walk, glow)) { /* (all of it, now) */ }
}

/** `drape` for a big one, a few metres' width at a time */
export function* draping(k: Kit, land: Land, ring: readonly P2[], col: string | ((x: number, z: number) => string), lift = 0.045, walk = true, glow?: (x: number, z: number) => number): Generator<void, void, unknown> {
  const [bx0, bz0, bx1, bz1] = boxOf(ring), S = land.cell, at = (p: P2): V3 => [p[0], land.at(p[0], p[1]) + lift, p[1]];
  const tint = (x: number, z: number) => typeof col === "string" ? col : col(x, z);
  const look = typeof col === "string" ? lookOf(col) : undefined, sh = look ? { grain: look } : undefined;
  // (a lawn, coloured from place to place: its colours run into one another, a corner at a time)
  const _c = new THREE.Color(), lawn = { pos: [] as number[], nor: [] as number[], rgb: [] as number[], fx: [] as number[], idx: [] as number[] };
  const lay = (): void => { if (lawn.idx.length) k.mesh(lawn.pos, lawn.nor, lawn.rgb, lawn.fx, lawn.idx, lookOf(tint(bx0, bz0))); for (const l of Object.values(lawn)) l.length = 0; };
  const put = (a: P2, b: P2, c: P2, C: string): void => {
    const p = at(a), q = at(b), r = at(c);
    if (walk) floor(k, land.c, p, q, r);
    if (typeof col === "string") { upTri(k, p, q, r, C, glow ? { ...sh, night: glow((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3) } : sh); return; }
    const up = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]) > 0, i0 = lawn.pos.length / 3;
    for (const [x, y, z] of up ? [p, q, r] : [p, r, q]) {
      const nx = land.at(x - 1, z) - land.at(x + 1, z), nz = land.at(x, z - 1) - land.at(x, z + 1), l = Math.hypot(nx, 2, nz);
      lawn.pos.push(x, y, z); lawn.nor.push(nx / l, 2 / l, nz / l); lawn.fx.push(glow ? 0.5 * Math.min(1, glow(x, z)) : 0, 0); _c.set(col(x, z)); lawn.rgb.push(_c.r, _c.g, _c.b);
    }
    lawn.idx.push(i0, i0 + 1, i0 + 2);
  };
  k.lod(0);
  for (let x = land.x0 + Math.floor((bx0 - land.x0) / S) * S, n = 1; x < bx1; x += S, n++) {
   if (n % 5 === 0) { lay(); yield; k.patch((bx0 + bx1) / 2, (bz0 + bz1) / 2); k.lod(0); }
   for (let z = land.z0 + Math.floor((bz0 - land.z0) / S) * S; z < bz1; z += S) {
    const d = polyDist(x + S / 2, z + S / 2, ring);
    if (d > S * 0.72) continue;
    const c: P2[] = [[x, z], [x, z + S], [x + S, z + S], [x + S, z]], C = tint(x + S / 2, z + S / 2);
    for (const t of [[c[0]!, c[1]!, c[2]!], [c[0]!, c[2]!, c[3]!]]) {
      if (d < -S * 0.72) { put(t[0]!, t[1]!, t[2]!, C); continue; }
      const q = clipTo(ring, t);
      if (q.length < 3) continue;
      if (q.length === 3) { put(q[0]!, q[1]!, q[2]!, C); continue; }
      for (const [i, j, m] of THREE.ShapeUtils.triangulateShape(q.map(p => new THREE.Vector2(p[0], p[1])), []) as [number, number, number][]) put(q[i]!, q[j]!, q[m]!, C);
    }
   }
  }
  lay();
}

/** still water over a ring, at `y`: paler by its shore, its faces tilted a hair this way and that, so the sky moves in it */
export function* sheet(k: Kit, ring: readonly P2[], y: number, deep: string, shallow: string, cell = 6): Generator<void, void, unknown> {
  const [x0, z0, x1, z1] = boxOf(ring), pos: number[] = [], nor: number[] = [], col: number[] = [], fx: number[] = [], idx: number[] = [], D = new THREE.Color(deep), S = new THREE.Color(shallow);
  const put = (p: P2): void => {
    const [x, z] = p, d = Math.min(1, Math.max(0, -polyDist(x, z, ring)) / 9), t = 0.62 * d + 0.38 * d * (0.5 + 0.5 * Math.sin(x * 0.21 + Math.sin(z * 0.17) * 1.7));
    const a = 0.05 * Math.sin(x * 0.9 + z * 0.35), b = 0.05 * Math.cos(z * 0.8 - x * 0.4), l = Math.hypot(a, 1, b);
    pos.push(x, y, z); nor.push(a / l, 1 / l, b / l); fx.push(0, 0.9);
    col.push(S.r + (D.r - S.r) * t, S.g + (D.g - S.g) * t, S.b + (D.b - S.b) * t);
  };
  let n = 0;
  for (let x = Math.floor(x0 / cell) * cell; x < x1; x += cell) {
    for (let z = Math.floor(z0 / cell) * cell; z < z1; z += cell) {
      const d = polyDist(x + cell / 2, z + cell / 2, ring);
      if (d > cell * 0.72) continue;
      const c: P2[] = [[x, z], [x, z + cell], [x + cell, z + cell], [x + cell, z]];
      for (const t of [[c[0]!, c[1]!, c[2]!], [c[0]!, c[2]!, c[3]!]]) {
        const q = d < -cell * 0.72 ? t : clipTo(ring, t);
        if (q.length < 3) continue;
        const i0 = pos.length / 3;
        for (const p of q) put(p);
        // (wound to face up: anticlockwise from above, whichever way the ring went)
        const up = (u: number, v: number, w: number) => { const [a, b, e] = [q[u]!, q[v]!, q[w]!]; if ((b[0] - a[0]) * (e[1] - a[1]) - (b[1] - a[1]) * (e[0] - a[0]) < 0) idx.push(i0 + u, i0 + v, i0 + w); else idx.push(i0 + u, i0 + w, i0 + v); };
        if (q.length === 3) up(0, 1, 2);
        else for (const [u, v, w] of THREE.ShapeUtils.triangulateShape(q.map(p => new THREE.Vector2(p[0], p[1])), []) as [number, number, number][]) up(u, v, w);
      }
    }
    if (++n % 2 === 0) yield;
  }
  k.patch((x0 + x1) / 2, (z0 + z1) / 2);
  k.lod(0);
  if (idx.length) k.mesh(pos, nor, col, fx, idx);
}

/** a lake of a park's land: its water, its wall down from the rim, and its shore (a coping of `shore`; `rocks`: boulders along it, that far apart) */
export function* water(k: Kit, land: Land, w: Land["waters"][number], o: { deep?: string; shallow?: string; shore?: string; wide?: number; rocks?: number } = {}): Generator<void, void, unknown> {
  const r = w.ring, y = w.y, top = (p: P2) => land.at(p[0], p[1]) + 0.08, out = offsetRing(r, o.wide ?? 0.9);
  yield* sheet(k, r, y, o.deep ?? "#2c6d62", o.shallow ?? "#4c9184");
  yield;
  k.patch(r[0]![0], r[0]![1]);
  k.lod(0);
  for (let i = 0; i < r.length; i++) {
    const j = (i + 1) % r.length, a = r[i]!, b = r[j]!, oa = out[i]!, ob = out[j]!;
    k.quad([a[0], y - 0.25, a[1]], [b[0], y - 0.25, b[1]], [b[0], top(b), b[1]], [a[0], top(a), a[1]], "#9a9483", { both: true });
    deck(k, land.c, [a[0], top(a), a[1]], [b[0], top(b), b[1]], [ob[0], top(ob), ob[1]], [oa[0], top(oa), oa[1]], o.shore ?? "#d8ccb4");
  }
  if (o.rocks) {
    const rnd = rng(Math.round(r[0]![0] * 7 + r[0]![1])), tones = ["#b9b0a0", "#a79d8c", "#cbc3b4", "#8f8778"];
    k.lod(1);
    for (let i = 0; i < r.length; i++) {
      const a = r[i]!, b = r[(i + 1) % r.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = rnd() * o.rocks; s < L; s += o.rocks * (0.7 + rnd() * 0.9)) {
        const q = 0.4 + rnd() * 0.65, x = a[0] + (b[0] - a[0]) * s / L, z = a[1] + (b[1] - a[1]) * s / L;
        k.ball(x + (rnd() - 0.5) * 0.7, y - 0.1, z + (rnd() - 0.5) * 0.7, q, tones[Math.floor(rnd() * 4)]!, { seg: 5, from: 0, to: 0.62, squash: 0.75 });
      }
    }
  }
}

/** a fountain's jet: a thin plume `h` high, streams of it bending over and falling round it */
export function jet(k: Kit, x: number, y: number, z: number, h: number, r = 0.28): void {
  const w = Math.max(0.05, r * 0.26), n = r > 0.35 ? 6 : 4, R = Math.min(h * 0.36, r * 5);
  k.cyl(x, y, z, r * 0.6, h, "#eef7f9", { seg: 5, top: r * 0.16, night: 0.4, caps: false });
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + x, c = Math.cos(a), s = Math.sin(a), at = (t: number): V3 => [x + c * R * t, y + h * (0.62 + 1.15 * t - 1.77 * t * t), z + s * R * t];
    let p = at(0.05);
    for (let j = 1; j <= 2; j++) { const q = at(j === 1 ? 0.5 : 1), v = w * (0.7 + j * 0.35); k.quad([p[0] - s * w, p[1], p[2] + c * w], [p[0] + s * w, p[1], p[2] - c * w], [q[0] + s * v, q[1], q[2] - c * v], [q[0] - s * v, q[1], q[2] + c * v], j < 2 ? "#eef7f9" : "#dcebef", { both: true, night: 0.35 }); p = q; }
  }
  k.cyl(x, y, z, R * 1.15, 0.05, "#d3e8ec", { seg: 6, top: R, night: 0.2, caps: true });
}

/** a line moved `by` to its right, corner by corner */
export function aside(l: readonly P2[], by: number): P2[] {
  return l.map((p, i) => { const a = l[Math.max(0, i - 1)]!, b = l[Math.min(l.length - 1, i + 1)]!, d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / d * by, p[1] + (b[0] - a[0]) / d * by]; });
}

/** loose slabs of other colours over a paved line or shape, so its stone isn't one sheet: each `w` × `d`, about `share` of them */
export function* slabs(k: Kit, land: Land, where: { line: readonly P2[]; wide: number; /** but not here */ not?: (x: number, z: number) => boolean } | { ring: readonly P2[]; yaw?: number }, cols: readonly string[], lift: number, w = 1.2, d = 1.9, share = 0.45): Generator<void, void, unknown> {
  const rnd = rng(where && "line" in where ? 71 : 72);
  let n = 0;
  const one = (x: number, z: number, a: number): void => {
    const c = Math.cos(a), s = Math.sin(a), q = ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([i, j]) => { const u = i * (w / 2 - 0.03), v = j * (d / 2 - 0.03), X = x + u * c + v * s, Z = z - u * s + v * c; return [X, land.at(X, Z) + lift, Z] as V3; });
    // (where the ground bends under one, it would show through)
    const flat = (u: V3, v: V3): boolean => Math.abs(land.at((u[0] + v[0]) / 2, (u[2] + v[2]) / 2) + lift - (u[1] + v[1]) / 2) < 0.008;
    if (![0, 1, 2, 3].every(i => flat(q[i]!, q[(i + 1) % 4]!)) || !flat(q[0]!, q[2]!) || !flat(q[1]!, q[3]!)) return;
    if (n % 40 === 0) k.patch(x, z);
    k.lod(1);
    upQuad(k, q[0]!, q[1]!, q[2]!, q[3]!, cols[Math.floor(rnd() * cols.length)]!, { grain: "sand" });
  };
  if ("line" in where) {
    const m = Math.floor(where.wide / w);
    for (const q of along(where.line, d)) for (let i = 0; i < m; i++) if (rnd() < share) { const t = (i - (m - 1) / 2) * w, x = q.x + Math.cos(q.a) * t, z = q.z - Math.sin(q.a) * t; if (where.not?.(x, z)) continue; one(x, z, q.a); if (++n % 120 === 0) yield; }
    return;
  }
  const [x0, z0, x1, z1] = boxOf(where.ring), a = where.yaw ?? 0, c = Math.cos(a), s = Math.sin(a), R = Math.hypot(x1 - x0, z1 - z0) / 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  for (let u = -R; u < R; u += w) for (let v = -R; v < R; v += d) {
    if (rnd() > share) continue;
    const x = cx + u * c + v * s, z = cz - u * s + v * c;
    if (x < x0 || x > x1 || z < z0 || z > z1 || polyDist(x, z, where.ring) > -d * 0.6) continue;
    one(x, z, a);
    if (++n % 120 === 0) yield;
  }
}

/** a low clump: five-sided, its top drawn in (a shrub), or straight to a point (a tuft of grass) */
export function clump(k: Kit, x: number, y: number, z: number, r: number, h: number, col: string, top = col, pointed = false): void {
  const N = 5, a0 = x * 1.7 + z * 2.3, p = (i: number, q: number, e: number): V3 => [x + Math.cos(a0 + i * TAU / N) * q, y + e, z + Math.sin(a0 + i * TAU / N) * q];
  const sh: Shape | undefined = pointed ? undefined : { grain: "leaf" };
  for (let i = 0; i < N; i++) {
    if (!pointed) k.quad(p(i + 1, r * 0.86, -0.1), p(i, r * 0.86, -0.1), p(i, r, h * 0.55), p(i + 1, r, h * 0.55), col, sh);
    const e = pointed ? -0.1 : h * 0.55;
    k.tri(p(i + 1, r, e), p(i, r, e), [x + r * 0.12, y + h, z], pointed ? (i % 2 ? col : top) : top, sh);
  }
}

/** a planted bed: dark soil, clumps all over it, `gap` m apart, of the colours given */
export function* bed(k: Kit, land: Land, ring: readonly P2[], cols: readonly string[], o: { gap?: number; h?: number; soil?: string; lift?: number; grass?: boolean; lod?: 0 | 1 | 2 } = {}): Generator<void, void, unknown> {
  const [x0, z0, x1, z1] = boxOf(ring), g = o.gap ?? 1.5, h = o.h ?? 0.55, rnd = rng(Math.round(Math.abs(x0 * 31 + z0 * 17)));
  k.patch((x0 + x1) / 2, (z0 + z1) / 2);
  drape(k, land, ring, o.soil ?? "#7d7350", o.lift ?? 0.04);
  let n = 0;
  for (let x = x0; x < x1; x += g) for (let z = z0; z < z1; z += g) {
    const X = x + (0.2 + rnd() * 0.7) * g, Z = z + (0.2 + rnd() * 0.7) * g, c = Math.floor((Math.sin(X * 0.21 + z0) + Math.sin(Z * 0.17 + x0) + 2 + rnd() * 0.9) / 4.9 * cols.length);
    if (polyDist(X, Z, ring) > -0.35) continue;
    if (n % 40 === 0) k.patch(X, Z);
    k.lod(o.lod ?? 1);
    const col = cols[Math.max(0, Math.min(cols.length - 1, c))]!;
    clump(k, X, land.at(X, Z), Z, g * (0.42 + rnd() * 0.2), h * (0.7 + rnd() * 0.6), col, shade(col, 1.12), o.grass);
    if (++n % 40 === 0) yield;
  }
}
const shades = new Map<string, string>();
/** a colour made lighter (or darker) */
function shade(c: string, by: number): string {
  const key = c + by;
  let s = shades.get(key);
  if (!s) shades.set(key, s = `#${[1, 3, 5].map(i => Math.min(255, Math.round(parseInt(c.slice(i, i + 2), 16) * by)).toString(16).padStart(2, "0")).join("")}`);
  return s;
}

// ---- planting --------------------------------------------------------------------------------------

/** a tree with a plain shape a third of the shared ones' (a park has hundreds; near ones are the tree layer's real models either way) */
export function plant(k: Kit, x: number, z: number, y: number, kind: TreeKind, h: number, seed: number): void {
  const r = rng(seed);
  k.place(x, y, z, 0, () => {
    const lean = (r() - 0.5) * 0.1 * h, a0 = r() * TAU;
    if (kind === "date" || kind === "fan") k.tree(kind, 0, 0, h, seed, () => {
      const R = kind === "fan" ? 1.9 : 2.2 + h * 0.12, g = ["#647f3c", "#6f8a45", "#5a7437"];
      k.lod(0);
      k.cyl(0, 0, 0, 0.24, h, "#80694a", { seg: 3, top: 0.17, caps: false });
      for (let i = 0; i < 6; i++) {
        const a = a0 + i * TAU / 6, up = i % 2 ? 0.75 : 0.15, c = Math.cos(a), s = Math.sin(a), w = R * 0.2, m: V3 = [c * R * 0.55, h + up * R * 0.4, s * R * 0.55], t: V3 = [c * R, h - R * (i % 2 ? 0.1 : 0.42), s * R];
        k.quad([0, h, 0], [m[0] + s * w, m[1], m[2] - c * w], t, [m[0] - s * w, m[1], m[2] + c * w], g[i % 3]!, { both: true });
      }
    });
    else k.tree(kind, 0, 0, h, seed, () => {
      const R = h * (0.4 + r() * 0.1), leaf = ["#66794a", "#72844f", "#5d7043", "#7d8c58"], c1 = leaf[Math.floor(r() * 4)]!, c2 = leaf[Math.floor(r() * 4)]!, tall = kind === "tamarisk" ? 1.35 : 0.92;
      k.lod(0);
      k.cyl(0, 0, 0, 0.2, h * 0.5, "#6e5a45", { seg: 3, top: 0.13, caps: false });
      k.ball(lean, h * 0.66, 0, R, c1, { seg: 5, squash: tall });
      k.lod(1);
      k.ball(lean + Math.cos(a0) * R * 0.6, h * 0.58, Math.sin(a0) * R * 0.6, R * 0.68, c2, { seg: 4, squash: tall });
    });
  });
}

/** what's in the way of the planting, and the planting: paths, buildings, water, whatever's been put in already */
export class Planting {
  private readonly cells = new Map<string, [number, number, number][]>();
  private readonly shapes: { r: readonly P2[]; b: [number, number, number, number]; by: number }[] = [];
  count = 0;
  /** which patch what stands at (x, z) is drawn with (its own place's, unless a builder says otherwise) */
  patch = (x: number, z: number): void => this.k.patch(x, z);
  constructor(private readonly k: Kit, private readonly land: Land, private readonly seed: number) {}
  private put(x: number, z: number, r: number): void { const key = `${Math.floor(x / 10)},${Math.floor(z / 10)}`; let c = this.cells.get(key); if (!c) this.cells.set(key, c = []); c.push([x, z, r]); }
  /** keep off a line `w` wide */
  line(p: readonly P2[], w: number, closed = false): this {
    for (let i = 0; i + (closed ? 0 : 1) < p.length; i++) {
      const [ax, az] = p[i]!, [bx, bz] = p[(i + 1) % p.length]!, L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 2.5));
      for (let j = 0; j <= n; j++) this.put(ax + (bx - ax) * j / n, az + (bz - az) * j / n, w / 2);
    }
    return this;
  }
  /** keep off a shape, and `by` m round it */
  shape(r: readonly P2[], by = 1.5): this { const [a, b, c, d] = boxOf(r); this.shapes.push({ r, b: [a - by, b - by, c + by, d + by], by }); return this; }
  disc(x: number, z: number, r: number): this { return this.shape(ellipse(x, z, r, r, 12), 0.5); }
  /** may something `r` m round stand at (x, z)? */
  ok(x: number, z: number, r: number): boolean {
    if (this.land.inside(x, z) < Math.min(r + 0.6, 3)) return false;
    const i0 = Math.floor(x / 10), j0 = Math.floor(z / 10);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [a, b, q] of this.cells.get(`${i0 + i},${j0 + j}`) ?? []) if ((a - x) ** 2 + (b - z) ** 2 < (r + q) ** 2) return false;
    return !this.shapes.some(({ r: s, b, by }) => x > b[0] && x < b[2] && z > b[1] && z < b[3] && polyDist(x, z, s) < by + r * 0.5);
  }
  /** one, if there's room: did it go in? (`r`: the ground its trunk wants to itself; `apart`: what it keeps from the next) */
  one(x: number, z: number, kind: TreeKind, h: number, r = 1.1, apart = 2): boolean {
    if (!this.ok(x, z, r)) return false;
    const n = ++this.count;
    this.patch(x, z);
    plant(this.k, x, z, this.land.at(x, z) - 0.05, kind, h, this.seed + n * 31);
    this.k.solid(x, z, 0.5, 0.5, this.land.at(x, z), this.land.at(x, z) + 3);
    this.put(x, z, apart);
    return true;
  }
  /** a wood: `n` trees over a shape (the whole of the land, if none), each `apart` m from the next */
  *wood(n: number, apart: number, kinds: readonly TreeKind[], heights: readonly [number, number], ring?: readonly P2[]): Generator<void, void, unknown> {
    const rnd = rng(this.seed + n * 7 + Math.round(apart * 10)), [x0, z0, x1, z1] = ring ? boxOf(ring) : [this.land.x0, this.land.z0, this.land.x0 + this.land.nx * this.land.cell, this.land.z0 + this.land.nz * this.land.cell];
    let put = 0;
    for (let t = 0; t < n * 14 && put < n; t++) {
      const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), kind = kinds[Math.floor(rnd() * kinds.length)]!, h = heights[0] + rnd() * (heights[1] - heights[0]);
      if (ring && !inPoly(x, z, ring)) continue;
      if (this.one(x, z, kind, kind === "date" ? h + 2 : h, 1.4, apart / 2) && ++put % 10 === 0) yield;
      else if (t % 60 === 59) yield;
    }
  }
  /** a row along a line, every `gap` m */
  *row(p: readonly P2[], gap: number, kind: TreeKind, h: number, vary = 0.8): Generator<void, void, unknown> {
    const rnd = rng(this.seed + Math.round(p[0]![0] * 13 + p[0]![1]));
    let left = gap / 2, n = 0;
    for (let i = 0; i + 1 < p.length; i++) {
      const [ax, az] = p[i]!, [bx, bz] = p[i + 1]!, L = Math.hypot(bx - ax, bz - az);
      let s = left;
      for (; s < L; s += gap) if (this.one(ax + (bx - ax) * s / L, az + (bz - az) * s / L, kind, h + (rnd() - 0.5) * vary * 2, 0.6, Math.min(2, gap / 3)) && ++n % 10 === 0) yield;
      left = s - L;
    }
  }
}

/** points along a line every `gap` m: where, and the way it's going there (`side` m to its right) */
export function along(p: readonly P2[], gap: number, side = 0, first = gap / 2): { x: number; z: number; a: number }[] {
  const out: { x: number; z: number; a: number }[] = [];
  let left = first;
  for (let i = 0; i + 1 < p.length; i++) {
    const [ax, az] = p[i]!, [bx, bz] = p[i + 1]!, L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    let s = left;
    // (its yaw: the Kit's, +z along the way)
    for (; s < L; s += gap) out.push({ x: ax + ux * s - uz * side, z: az + uz * s + ux * side, a: Math.atan2(ux, uz) });
    left = s - L;
  }
  return out;
}
