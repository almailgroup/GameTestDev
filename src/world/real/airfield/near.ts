/**
 * How far a point is from Kuwait International Airport's pavement (runways, taxiways, aprons, and the
 * terminals and hangars on them), and what follows from it: the ground's laid smooth under the pavement
 * (ground.ts), no building or plant stands on it, and the town's streets stop at its edge.
 *
 * The distances are a grid of 16 m made by tools/kuwait/build_airport.py (near.json).
 *
 * Pure (no three.js): the ground's worker reads it.
 */
import type { RealOverview } from "../tiles";
import type { RealTile, TileRoad } from "../types";
import { TILE } from "../geo";
import DATA from "./near.json";

const { x0, z0, cell, n, m, half } = DATA;
/** further than this isn't told apart, m */
export const FIELD_FAR = 36;
const GRID = ((): Uint8Array => {
  const s = atob(DATA.rle), g = new Uint8Array(n * m).fill(half + FIELD_FAR * 2);
  let o = 0;
  for (let k = 0; k + 1 < s.length; k += 2) { const c = s.charCodeAt(k + 1); g.fill(s.charCodeAt(k), o, o += c); }
  return g;
})();
/** the airfield's box in the world */
export const FIELD_BOX = { x0, z0, x1: x0 + (n - 1) * cell, z1: z0 + (m - 1) * cell } as const;

/** metres from the airfield's pavement (or a building on it): below 0 on it (to −8), FIELD_FAR well away from it */
export function airfieldDist(x: number, z: number): number {
  const u = (x - x0) / cell, v = (z - z0) / cell;
  if (!(u >= 0 && v >= 0 && u < n - 1 && v < m - 1)) return FIELD_FAR;
  const a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b, k = b * n + a;
  return ((GRID[k]! * (1 - s) + GRID[k + 1]! * s) * (1 - t) + (GRID[k + n]! * (1 - s) + GRID[k + n + 1]! * s) * t - half) / 2;
}

/** the ground tile (i, j)'s part of the pavement and 4 m round it, as boxes a row of the grid high: where none of the map's buildings or plants stand */
export function fieldRects(i: number, j: number, margin = 250): [number, number][][] {
  const out: [number, number][][] = [], A = i * TILE - margin, B = (i + 1) * TILE + margin, C = j * TILE - margin, D = (j + 1) * TILE + margin;
  if (B < x0 || A > FIELD_BOX.x1 || D < z0 || C > FIELD_BOX.z1) return out;
  const open = new Map<string, [number, number][]>();
  for (let r = Math.max(0, Math.floor((C - z0) / cell)); r < m && z0 + r * cell <= D; r++) {
    const z = z0 + r * cell, seen = new Set<string>();
    for (let c = Math.max(0, Math.floor((A - x0) / cell)); c < n && x0 + c * cell <= B; c++) {
      if (GRID[r * n + c]! - half >= 8) continue;
      let e = c;
      while (e + 1 < n && x0 + (e + 1) * cell <= B && GRID[r * n + e + 1]! - half < 8) e++;
      const xa = x0 + (c - 0.5) * cell, xb = x0 + (e + 0.5) * cell, key = `${c},${e}`, had = open.get(key);
      seen.add(key);
      // (the same stretch as the row before's: one box)
      if (had) { had[0]![1] = had[1]![1] = z + cell / 2; }
      else { const p: [number, number][] = [[xa, z + cell / 2], [xb, z + cell / 2], [xb, z - cell / 2], [xa, z - cell / 2]]; open.set(key, p); out.push(p); }
      c = e;
    }
    for (const k of open.keys()) if (!seen.has(k)) open.delete(k);
  }
  return out;
}

/** the pavement (and what stands on it) as strips a row of the grid high, [x, z, width, depth]: the maps' */
export function fieldRows(): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (let r = 0; r < m; r++) for (let c = 0; c < n; c++) {
    if (GRID[r * n + c]! >= half) continue;
    let e = c;
    while (e + 1 < n && GRID[r * n + e + 1]! < half) e++;
    out.push([x0 + (c - 0.5) * cell, z0 + (r - 0.5) * cell, (e - c + 1) * cell, cell + 0.5]);
    c = e;
  }
  return out;
}

/** is a road `w` wide, going (dx, dz), on the pavement here? (one that meets its edge head on goes right up to it, one beside it stays clear) */
function onField(x: number, z: number, dx: number, dz: number, w: number): boolean {
  const d = airfieldDist(x, z);
  if (d > w / 2) return false;
  if (d < 0) return true;
  const gx = airfieldDist(x + 4, z) - airfieldDist(x - 4, z), gz = airfieldDist(x, z + 4) - airfieldDist(x, z - 4), g = Math.hypot(gx, gz) || 1;
  return d < w / 2 * Math.sqrt(Math.max(0, 1 - ((gx * dx + gz * dz) / g) ** 2));
}

/** the stretches of a line that are off the airfield, each as its points and where its ends are cut (null: all of it is) */
function offField(pts: readonly (readonly [number, number])[], ys: readonly number[] | null, w: number): { pts: [number, number][]; ys: number[]; first: boolean; last: boolean }[] | null {
  if (!pts.some(([x, z], k) => { const [a, b] = pts[k + 1] ?? [x, z]; return Math.max(x, a) > x0 && Math.min(x, a) < FIELD_BOX.x1 && Math.max(z, b) > z0 && Math.min(z, b) < FIELD_BOX.z1; })) return null;
  const at: { x: number; z: number; y: number; own: boolean; on: boolean }[] = [];
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, az] = pts[k]!, [bx, bz] = pts[k + 1]!, L = Math.hypot(bx - ax, bz - az) || 1, q = Math.max(1, Math.ceil(L)), dx = (bx - ax) / L, dz = (bz - az) / L;
    for (let s = 0; s < q + (k + 2 === pts.length ? 1 : 0); s++) {
      const t = s / q, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      at.push({ x, z, y: ys ? ys[k]! + (ys[k + 1]! - ys[k]!) * t : 0, own: s === 0 || s === q, on: onField(x, z, dx, dz, w) });
    }
  }
  if (!at.some(p => p.on)) return null;
  const out: ReturnType<typeof offField> & object = [];
  for (let k = 0; k < at.length; k++) {
    if (at[k]!.on) continue;
    let e = k;
    while (e + 1 < at.length && !at[e + 1]!.on) e++;
    const run = at.slice(k, e + 1).filter((p, q, a) => p.own || q === 0 || q === a.length - 1);
    if (e - k >= 6) out.push({ pts: run.map(p => [p.x, p.z]), ys: run.map(p => p.y), first: k === 0, last: e === at.length - 1 });
    k = e;
  }
  return out;
}

/** a tile's streets cut back to the pavement's edge (in place; the same tile back): the pieces wholly on it go, the rest end there */
export function trimFieldRoads(tile: RealTile): RealTile {
  if ((tile.i + 1) * TILE < x0 || tile.i * TILE > FIELD_BOX.x1 || (tile.j + 1) * TILE < z0 || tile.j * TILE > FIELD_BOX.z1) return tile;
  const out: TileRoad[] = [];
  let fresh = 0;
  for (const r of tile.roads) {
    // (a tunnel goes under it; what's left of a road between two cuts isn't joined to anything)
    const runs = r.tunnel ? null : offField(r.pts, r.ys, r.width);
    if (!runs) { out.push(r); continue; }
    for (const q of runs) {
      if (!q.first && !q.last) continue;
      const id = 0x7e000000 + ((r.way * 7 + fresh++) & 0xffffff);
      out.push({ ...r, pts: q.pts, ys: q.ys, a: q.first ? r.a : id, b: q.last ? r.b : id });
    }
  }
  tile.roads = out;
  return tile;
}

/** the same for the overview's roads (the maps') */
export function trimFieldOverview(o: RealOverview | null): void {
  if (!o) return;
  o.roads = o.roads.flatMap(r => { const runs = offField(r.pts, null, 12); return runs ? runs.filter(q => q.first || q.last).map(q => ({ ...r, pts: q.pts })) : [r]; });
}
