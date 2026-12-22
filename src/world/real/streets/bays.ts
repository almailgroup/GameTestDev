/**
 * The car parks' painted bays: white lines on the ground (the car park itself is asphalt in the
 * ground's own land cover, cover.ts). Each mapped car park is laid out in rows of bays, 2.5 m wide and
 * 5 m deep, back to back in pairs with a 6 m aisle between the pairs, square to its aisles (its service
 * roads, where it has any; else its own longest sides). A line is kept only where it lies wholly in
 * the car park, clear of its edge, and off every road and pavement as laid, so none is painted over
 * an aisle, a street or the paving.
 */
import type { Layout } from "./layout";
import { inside, poly, type Poly, Tag } from "./poly";
import type { FragSet } from "./surface";
import { C } from "./style";

/** a bay's width and depth, the aisle between rows, the lines' width (m) */
export const BAY_W = 2.5;
export const BAY_D = 5;
export const AISLE = 6;
export const LINE_W = 0.12;
/** how far inside the car park's outline a line must stay (m) */
const INSET = 1.2;
/** car parks smaller than this aren't marked (m²) */
const MIN_AREA = 250;
/** at most this many lines a tile */
const MAX_LINES = 6000;
/** how far over the ground the paint lies (m) */
export const BAY_LIFT = 0.045;

export interface Bay { p: Poly; colour: string; w: number }

type P2 = [number, number];

function inRing(ring: P2[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** the distance from (x, z) to the ring's outline */
function edgeDist(ring: P2[], x: number, z: number): number {
  let d = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j]!, [bx, bz] = ring[i]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const ox = x - ax - dx * u, oz = z - az - dz * u;
    d = Math.min(d, ox * ox + oz * oz);
  }
  return Math.sqrt(d);
}

/**
 * The way a car park's aisles run (an angle, mod π): its service roads' if it has some inside it,
 * else its outline's (each edge's direction, doubled so opposite sides agree, weighted by length);
 * and a line the aisles are centred on (a service road's, or the outline's middle).
 */
export function bayFrame(ring: P2[], aisles: P2[][]): { theta: number; v0: number } {
  let sx = 0, sz = 0, best = 0, along: [P2, P2] | null = null;
  for (const line of aisles) for (let k = 0; k + 1 < line.length; k++) {
    const a = line[k]!, b = line[k + 1]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1 || !inRing(ring, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
    const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    sx += l * Math.cos(2 * t); sz += l * Math.sin(2 * t);
    if (l > best) { best = l; along = [a, b]; }
  }
  if (!along) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j]!, b = ring[i]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.atan2(b[1] - a[1], b[0] - a[0]);
      sx += l * l * Math.cos(2 * t); sz += l * l * Math.sin(2 * t);
    }
  }
  const theta = Math.atan2(sz, sx) / 2, c = Math.cos(theta), s = Math.sin(theta);
  const vOf = (p: P2) => -s * p[0] + c * p[1];
  if (along) return { theta, v0: (vOf(along[0]) + vOf(along[1])) / 2 };
  let lo = Infinity, hi = -Infinity;
  for (const p of ring) { const v = vOf(p); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  // (the outline's middle on a bay row's back line, so a narrow car park gets one pair of rows)
  return { theta, v0: (lo + hi) / 2 - AISLE / 2 - BAY_D };
}

/**
 * The bays' lines of a tile's car parks (tile frame), each a thin quad at the ground's height there
 * (`surface`, world x, z) plus BAY_LIFT. `avoid`: the laid surfaces (asphalt, pavements) to keep off.
 */
export function parkingBays(lay: Layout, surface: (x: number, z: number) => number, avoid: FragSet[], max = MAX_LINES): Bay[] {
  const { ox, oz, tile } = lay, out: Bay[] = [], buf: number[] = [];
  const aisles = lay.rds.filter(rd => rd.r.cls === "service").map(rd => rd.pts);
  const PERIOD = 2 * BAY_D + AISLE;
  /** is the point clear of every road and pavement (by m)? */
  const clear = (x: number, z: number, m: number) => {
    const box = { x0: x - m, z0: z - m, x1: x + m, z1: z + m };
    for (const set of avoid) for (const f of set.near(box, buf)) {
      const b = set.frags[f]!.box;
      if (b.x0 > box.x1 || b.x1 < box.x0 || b.z0 > box.z1 || b.z1 < box.z0) continue;
      if (inside(set.frags[f]!.p, x, z, -m)) return false;
    }
    return true;
  };
  for (const a of tile.areas) {
    if (a.kind !== "parking" || out.length >= max) continue;
    const ring: P2[] = a.ring.map(([x, z]) => [x - ox, z - oz]);
    let ar = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) ar += ring[j]![0] * ring[i]![1] - ring[i]![0] * ring[j]![1];
    if (Math.abs(ar) / 2 < MIN_AREA) continue;
    const { theta, v0 } = bayFrame(ring, aisles);
    const c = Math.cos(theta), s = Math.sin(theta);
    // (u along the aisles, v across them; the dividers' phase from the world's origin, so it's the same in either tile)
    let u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
    for (const [x, z] of ring) { const u = c * x + s * z, v = -s * x + c * z; u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, v); w1 = Math.max(w1, v); }
    const uw = c * ox + s * oz, P = (u: number, v: number): P2 => [c * u - s * v, s * u + c * v];
    const ok = (u: number, v: number) => { const [x, z] = P(u, v); return inRing(ring, x, z) && edgeDist(ring, x, z) > INSET && clear(x, z, 0.4); };
    const line = (ua: number, va: number, ub: number, vb: number) => {
      // (a thin quad from a to b, split every 2 m so it follows the ground)
      const L = Math.hypot(ub - ua, vb - va), n = Math.max(1, Math.ceil(L / 2)), du = (ub - ua) / L, dv = (vb - va) / L;
      const nu = -dv * LINE_W / 2, nv = du * LINE_W / 2;
      for (let q = 0; q < n; q++) {
        const f0 = q / n, f1 = (q + 1) / n;
        const pa = [ua + (ub - ua) * f0, va + (vb - va) * f0], pb = [ua + (ub - ua) * f1, va + (vb - va) * f1];
        const corners = [[pa[0]! - nu, pa[1]! - nv], [pb[0]! - nu, pb[1]! - nv], [pb[0]! + nu, pb[1]! + nv], [pa[0]! + nu, pa[1]! + nv]].map(([u, v]) => {
          const [x, z] = P(u!, v!), y = surface(x + ox, z + oz) + BAY_LIFT;
          return [x, z, y, y, 0, 0];
        });
        const p = poly(corners, [Tag.X, Tag.X, Tag.X, Tag.X]);
        if (p) out.push({ p, colour: C.white, w: 0 });
      }
    };
    // the rows: back to back pairs, [v0 + AISLE/2, + BAY_D] and [+ BAY_D, + 2 BAY_D], then the next aisle
    const k0 = Math.floor((w0 - v0) / PERIOD) - 1, k1 = Math.ceil((w1 - v0) / PERIOD) + 1;
    const i0 = Math.floor((u0 + uw) / BAY_W), i1 = Math.ceil((u1 + uw) / BAY_W);
    for (let k = k0; k <= k1 && out.length < max; k++) {
      const back = v0 + k * PERIOD + AISLE / 2 + BAY_D;
      for (const [va, vb] of [[back - BAY_D, back], [back, back + BAY_D]] as const) {
        if (vb < w0 || va > w1) continue;
        for (let i = i0; i <= i1; i++) {
          const u = i * BAY_W - uw;
          // (a divider: both its ends and its middle in the car park, clear of the roads)
          if (!ok(u, va) || !ok(u, vb) || !ok(u, (va + vb) / 2)) continue;
          line(u, va, u, vb);
          // (and the back line, from it to the next divider)
          const un = u + BAY_W;
          if (va === back - BAY_D && ok(un, back) && ok((u + un) / 2, back)) line(u, back, un, back);
        }
      }
    }
  }
  return out;
}
