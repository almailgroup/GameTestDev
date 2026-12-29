/**
 * Real-size Kuwait: a tile's roads as the buildings' worker has them (blocksBuilder.ts): enough to face
 * the shops and to park the cars along the kerbs. Packed by the streets' worker (streetsBuilder.ts),
 * which has the tile's layout.
 */
import { lampPhase } from "./life/roads";
import { turningRadius, urbanRoads } from "./streets/layout";
import type { RealTile, RoadClass } from "./types";

/** the road classes, by their number in a packed road */
const CLASSES: RoadClass[] = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street", "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link", "service"];

/** a tile's road as the worker has it (enough to face the shops and park the cars along the kerbs) */
export interface PackedRoad {
  pts: [number, number][];
  ys: number[];
  width: number;
  cls: RoadClass;
  oneWay: boolean;
  /** on the ground (not a bridge, a tunnel, a flyover or an underpass) */
  flat: boolean;
  roundabout: boolean;
  /** in town: kerbs and pavements beside it (streets/layout.ts) */
  urban: boolean;
  /** its start, its end, is a junction (three or more roads meet there) */
  ja: boolean;
  jb: boolean;
  /** the turning circle's radius where it starts, where it ends (0: none) */
  ca: number;
  cb: number;
  /** where its street lamps start (life/roads.ts lampPhase) */
  phase: number;
}

/** a tile's roads, flat (count, then each road's n, width, flags, lamp phase and n × (x, z, y)): cheap to send */
export function packRoads(tile: RealTile): Float32Array {
  const urban = urbanRoads(tile), deg = new Map<number, number>();
  for (const nd of tile.nodes) deg.set(nd.id, nd.kind === "edge" ? 0 : nd.degree);
  const turning = tile.points.filter(p => p.kind === "turning_circle"), dead = new Set(tile.nodes.filter(nd => nd.kind !== "edge" && nd.degree <= 1).map(nd => nd.id));
  // (as streets/layout.ts has them)
  const circle = (id: number, p: readonly number[]): boolean => dead.has(id) && turning.some(t => Math.hypot(t.x - p[0]!, t.z - p[1]!) < 6);
  let n = 1;
  for (const r of tile.roads) n += 4 + r.pts.length * 3;
  const a = new Float32Array(n);
  let o = 0;
  a[o++] = tile.roads.length;
  tile.roads.forEach((r, k) => {
    a[o++] = r.pts.length;
    a[o++] = r.width;
    a[o++] = Math.max(0, CLASSES.indexOf(r.cls)) | (r.oneWay ? 16 : 0) | (!r.bridge && !r.tunnel && r.layer === 0 ? 32 : 0) | (r.roundabout ? 64 : 0)
      | (urban[k] ? 128 : 0) | ((deg.get(r.a) ?? 0) >= 3 ? 256 : 0) | ((deg.get(r.b) ?? 0) >= 3 ? 512 : 0)
      | (circle(r.a, r.pts[0]!) ? 1024 : 0) | (circle(r.b, r.pts[r.pts.length - 1]!) ? 2048 : 0);
    a[o++] = lampPhase(r.way);
    r.pts.forEach(([x, z], q) => { a[o++] = x; a[o++] = z; a[o++] = r.ys[q] ?? 0; });
  });
  return a;
}

export function unpackRoads(a: Float32Array): PackedRoad[] {
  const out: PackedRoad[] = [];
  let o = 1;
  for (let k = 0, n = a[0]!; k < n; k++) {
    const m = a[o++]!, width = a[o++]!, f = a[o++]!, phase = a[o++]!, pts: [number, number][] = new Array(m), ys: number[] = new Array(m);
    for (let q = 0; q < m; q++, o += 3) { pts[q] = [a[o]!, a[o + 1]!]; ys[q] = a[o + 2]!; }
    const round = turningRadius(width);
    out.push({ pts, ys, width, cls: CLASSES[f & 15] ?? "residential", oneWay: !!(f & 16), flat: !!(f & 32), roundabout: !!(f & 64), urban: !!(f & 128), ja: !!(f & 256), jb: !!(f & 512), ca: f & 1024 ? round : 0, cb: f & 2048 ? round : 0, phase });
  }
  return out;
}
