/**
 * Real-size Kuwait: what a landmark's builder asks of the world round it, in a form that can be sent
 * to the worker that builds it (sitesBuilder.ts): the ground of the tiles there, and their roads.
 */
import { TILE } from "./geo";
import type { GroundGrid } from "./ground";
import type { RealTile } from "./types";

/** a tile's roads that a site asks about (not the tunnels): each one's n and width, then n × (x, z) */
export interface RoadLines { i: number; j: number; a: Float64Array }

const LINES = new WeakMap<RealTile, RoadLines>();
export function roadLines(t: RealTile): RoadLines {
  let l = LINES.get(t);
  if (!l) {
    const roads = t.roads.filter(r => !r.tunnel), a = new Float64Array(roads.reduce((n, r) => n + 2 + r.pts.length * 2, 0));
    let o = 0;
    for (const r of roads) { a[o++] = r.pts.length; a[o++] = r.width; for (const p of r.pts) { a[o++] = p[0]; a[o++] = p[1]; } }
    LINES.set(t, l = { i: t.i, j: t.j, a });
  }
  return l;
}

/** is (x, z) near enough a tile for its roads to matter, r from it? (a road runs on a little past its tile) */
export const reaches = (i: number, j: number, x: number, z: number, r: number): boolean => !(x < i * TILE - r - 60 || x > i * TILE + TILE + 60 + r || z < j * TILE - r - 60 || z > j * TILE + TILE + 60 + r);

/** is (x, z) within r of one of these tiles' streets? */
export function onRoads(tiles: Iterable<RoadLines>, x: number, z: number, r: number): boolean {
  for (const { i, j, a } of tiles) {
    if (!reaches(i, j, x, z, r)) continue;
    for (let o = 0; o < a.length;) {
      const n = a[o]!, w = a[o + 1]!;
      o += 2;
      for (let k = 0; k + 1 < n; k++) {
        const q = o + k * 2, ax = a[q]!, az = a[q + 1]!, bx = a[q + 2]!, bz = a[q + 3]!;
        if (Math.min(ax, bx) - x > r + 30 || x - Math.max(ax, bx) > r + 30 || Math.min(az, bz) - z > r + 30 || z - Math.max(az, bz) > r + 30) continue;
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        if (Math.hypot(x - ax - dx * u, z - az - dz * u) < r + w / 2) return true;
      }
      o += n * 2;
    }
  }
  return false;
}

/** the finest ground there is of some tiles (a copy: it's handed over), and the near ones' roads */
export interface SiteGround { grids: Pick<GroundGrid, "i" | "j" | "cells" | "apron" | "heights" | "coast" | "shore" | "shoreN">[]; roads: RoadLines[] }
