/**
 * The way to Al-Bariq Air Base: a paved two-lane road from the gate to the map's own side road by the flyover on the Subiya road,
 * which ends there, pointing at the desert. It's put into the street tiles as they're read, as one more of the map's roads, so the
 * ground, the asphalt, the signs' and the maps' roads, the traffic and the cars' wheels all have it without knowing. It ends at a
 * turning place before the gate's chicane; past that the roads are the base's own (Surface.ts).
 *
 * Pure.
 */
import { TILE, tileOf } from "../../geo";
import type { RealOverview } from "../../tiles";
import type { RealIndex, RealTile, TileRoad } from "../../types";
import { rounded } from "./field";
import { BASE, GATE, STUB, toUV, toWorldUV, type P2 } from "./layout";

const NAME = "Al-Bariq Road", NAME_AR = "طريق البارق";
/** numbers of its own for its way and its nodes (none of the map's come near them) */
const WAY = 0x7c000001, NODE = 0x7c000100;
export const ROAD_WIDTH = 8;
/** the turning place's middle, in the plan: before the chicane */
export const TURNING: P2 = [GATE.u, GATE.v + 150];

/** its middle line in the world, from the map's side road to the turning place */
export const WAY_IN: P2[] = (() => {
  const [u, v] = toUV(STUB.x, STUB.z);
  return rounded([[u, v], [u + 700, v - 154], [GATE.u, v - 230], TURNING], 170, 9).map(([a, b]) => toWorldUV(a, b));
})();
/** cut where it crosses the tiles' edges: each piece with its tile */
interface Piece { i: number; j: number; pts: P2[]; first: boolean; last: boolean; n: number }
let pieces: Piece[] | null = null;
function cut(): Piece[] {
  if (pieces) return pieces;
  const all: P2[] = [WAY_IN[0]!];
  // (a point exactly on every edge it crosses)
  for (let k = 1; k < WAY_IN.length; k++) {
    const [ax, az] = WAY_IN[k - 1]!, [bx, bz] = WAY_IN[k]!, on: number[] = [];
    for (const [a, b] of [[ax, bx], [az, bz]] as const) for (let e = Math.ceil(Math.min(a, b) / TILE); e * TILE <= Math.max(a, b); e++) { const t = (e * TILE - a) / (b - a); if (t > 1e-6 && t < 1 - 1e-6) on.push(t); }
    for (const t of on.sort((p, q) => p - q)) { const x = ax + (bx - ax) * t, z = az + (bz - az) * t, s = (v: number) => (Math.abs(v - Math.round(v / TILE) * TILE) < 1e-6 ? Math.round(v / TILE) * TILE : v); all.push([s(x), s(z)]); }
    all.push([bx, bz]);
  }
  const edge = (p: P2): boolean => p[0] % TILE === 0 || p[1] % TILE === 0, out: Piece[] = [];
  let run: P2[] = [all[0]!], first = true;
  for (let k = 1; k < all.length; k++) {
    run.push(all[k]!);
    const last = k === all.length - 1;
    if (!last && !edge(all[k]!)) continue;
    const m = run[run.length >> 1]!, a = run[(run.length >> 1) - 1]!, [i, j] = tileOf((m[0] + a[0]) / 2, (m[1] + a[1]) / 2);
    out.push({ i, j, pts: run, first, last, n: out.length });
    first = false; run = [all[k]!];
  }
  return pieces = out;
}

/** the tiles the road needs that the map has none for (nothing's there): listed, so they're asked for. What's returned: which those are, so that nobody
 *  sends for a file that isn't there */
export function listBase(index: RealIndex): ReadonlySet<string> {
  const ours = new Set<string>();
  const had = new Map(index.tiles.map(t => [`${t[0]}_${t[1]}`, t]));
  for (const p of cut()) { const t = had.get(`${p.i}_${p.j}`); if (t) t[3]++; else { const n: [number, number, number, number] = [p.i, p.j, 0, 1]; index.tiles.push(n); had.set(`${p.i}_${p.j}`, n); ours.add(`${p.i}_${p.j}`); } }
  return ours;
}
/** a street tile with its share of the road (null where the map has none and the road doesn't need one) */
export function withBaseRoad(i: number, j: number, tile: RealTile | null, heightAt: (x: number, z: number) => number): RealTile | null {
  const mine = cut().filter(p => p.i === i && p.j === j);
  if (!mine.length) return tile;
  const t: RealTile = tile ? { ...tile, roads: tile.roads.slice(), nodes: tile.nodes.slice(), points: tile.points.slice() } : { i, j, ground: 1, coast: [], roads: [], nodes: [], points: [], areas: [] };
  for (const p of mine) {
    const ys = p.pts.map(([x, z]) => heightAt(x, z)), stub = p.first ? t.roads.find(r => r.way === STUB.way && Math.hypot(r.pts[0]![0] - STUB.x, r.pts[0]![1] - STUB.z) < 3) : undefined;
    let a = NODE + p.n;
    if (stub) {
      // (from the very end of the map's: a place two roads meet now, not a dead end to turn at)
      a = stub.a; p.pts[0] = [...stub.pts[0]!];
      const y = stub.ys[0]!, L = 60; let s = 0;
      ys.forEach((h, k) => { if (k) s += Math.hypot(p.pts[k]![0] - p.pts[k - 1]![0], p.pts[k]![1] - p.pts[k - 1]![1]); const q = Math.max(0, 1 - s / L); ys[k] = h + (y - h) * q; });
      const n = t.nodes.findIndex(q => q.id === a);
      if (n >= 0) t.nodes[n] = { ...t.nodes[n]!, kind: "junction", degree: 2 };
      t.points = t.points.filter(q => q.kind !== "turning_circle" || Math.hypot(q.x - STUB.x, q.z - STUB.z) > 5);
    }
    const b = NODE + p.n + 1, node = (id: number, k: number, kind: "edge" | "end", degree: number) => t.nodes.push({ id, x: p.pts[k]![0], z: p.pts[k]![1], y: ys[k]!, kind, signals: false, degree });
    if (!p.first) node(a, 0, "edge", 2);
    if (p.last) { node(b, p.pts.length - 1, "end", 1); t.points.push({ kind: "turning_circle", x: p.pts[p.pts.length - 1]![0], z: p.pts[p.pts.length - 1]![1] }); }
    else node(b, p.pts.length - 1, "edge", 2);
    t.roads.push({ way: WAY, cls: "unclassified", name: NAME, nameAr: NAME_AR, width: ROAD_WIDTH, lanes: 2, oneWay: false, speed: 60 / 3.6, bridge: false, tunnel: false, layer: 0, roundabout: false, pts: p.pts.map(q => [q[0], q[1]]), ys, a, b } satisfies TileRoad);
  }
  return t;
}
/** … and on the maps, with the avenue inside */
export function baseOverview(o: RealOverview | null): void {
  if (o) o.roads.push({ cls: "tertiary", name: NAME, pts: [...WAY_IN.filter((_, k) => k % 3 === 0 || k === WAY_IN.length - 1), toWorldUV(GATE.u, 300)] });
}
/** where one's put down coming here: on the way in, before the gate, facing it */
export const ARRIVE = ((): { x: number; z: number; heading: number } => { const [x, z] = toWorldUV(GATE.u + 7, GATE.v + 120); return { x, z, heading: BASE.yaw + Math.PI }; })();
