/**
 * A tile and what reaches over its edges. A road that runs along a tile's edge has part of its width in
 * the next tile, a junction just past it a corner here: each tile lays all that's in its own square,
 * whichever tile's road it is, so the streets it lays run on into its neighbours' as if there were no
 * edge. The roads near a tile are put in with its own, always in the same order: both tiles come to the
 * same plan where they meet.
 */
import { TILE } from "../geo";
import type { RealTile, TileNode, TileRoad } from "../types";

/** how far past a tile's edge its streets are worked out before they're cut to it, m: a pavement and its kerb, and some */
export const PAD = 6;
/** roads this near the tile are planned with it, m; and those a cluster of junctions joins to them, up to so far */
const NEAR = 30, JOINED = 90;
/** a piece this short may be the inside of a cluster of junctions, m */
const SHORT = 60;

export interface Beside { tile: RealTile; /** which tile each road is of (0: its own) */ from: RealTile[] }

/** the tile with the roads round it that reach into it, or about (`near`: its neighbours, those there are) */
export function withBeside(tile: RealTile, near: readonly RealTile[]): Beside {
  const x0 = tile.i * TILE, z0 = tile.j * TILE;
  const off = (r: TileRoad): number => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const [x, z] of r.pts) { if (x < a) a = x; if (x > c) c = x; if (z < b) b = z; if (z > d) d = z; }
    return Math.max(x0 - c, a - x0 - TILE, z0 - d, b - z0 - TILE);
  };
  const roads: TileRoad[] = [], from: RealTile[] = [], nodes = new Map<number, TileNode>(), points = tile.points.slice();
  for (const n of tile.nodes) nodes.set(n.id, n);
  const all = [tile, ...near].sort((a, b) => a.j - b.j || a.i - b.i);
  for (const t of all) {
    if (t === tile) { for (const r of t.roads) { roads.push(r); from.push(t); } continue; }
    const d = t.roads.map(off), take = new Uint8Array(t.roads.length), at = new Map<number, number[]>(), todo: number[] = [];
    t.roads.forEach((r, k) => { if (d[k]! < JOINED) for (const id of [r.a, r.b]) (at.get(id) ?? at.set(id, []).get(id)!).push(k); });
    const add = (k: number) => { if (!take[k]) { take[k] = 1; todo.push(k); } };
    d.forEach((v, k) => { if (v < NEAR) add(k); });
    if (!todo.length) continue;
    while (todo.length) {
      const r = t.roads[todo.pop()!]!;
      let l = 0;
      for (let k = 1; k < r.pts.length && l < SHORT; k++) l += Math.hypot(r.pts[k]![0] - r.pts[k - 1]![0], r.pts[k]![1] - r.pts[k - 1]![1]);
      if (l < SHORT || r.roundabout) for (const id of [r.a, r.b]) for (const k of at.get(id) ?? []) add(k);
    }
    const ends = new Set<number>();
    t.roads.forEach((r, k) => { if (take[k]) { roads.push(r); from.push(t); ends.add(r.a); ends.add(r.b); } });
    for (const n of t.nodes) if (ends.has(n.id) && !nodes.has(n.id)) nodes.set(n.id, n);
    for (const p of t.points) if (p.x > x0 - NEAR && p.z > z0 - NEAR && p.x < x0 + TILE + NEAR && p.z < z0 + TILE + NEAR) points.push(p);
  }
  return { tile: { ...tile, roads, nodes: [...nodes.values()], points }, from };
}
