/**
 * The streets about the airport as the town's traffic drives them: a tile's own as far as the airfield's
 * fence (airside.ts), and the one-way loop past Terminal 2's doors, which OpenStreetMap hasn't drawn yet
 * (tools/kuwait/build_airport.py `landside` lays its asphalt; loop.json is its middle line and the ground's
 * height along it), joined to the dual road it leaves and comes back to.
 *
 * Pure (no three.js).
 */
import type { Road } from "../../traffic/roads";
import { trafficRoads, type TrafficRoads } from "../life/roads";
import type { RealTile, TileRoad } from "../types";
import { townOf } from "./airside";
import LOOP from "./loop.json";

/** the tile the loop's streamed with, and the dual road's way */
const AT = [1, 18] as const, WAY = 334124366;
const IN = 0x7e000001, ROUND = 0x7e000002, BACK = 0x7e000003;
/** the loop's middle line, x, z and the ground's height, from the road round past the doors and back */
export const T2_LOOP: readonly (readonly number[])[] = LOOP.loop;

export function townRoads(tile: RealTile): TrafficRoads {
  const t = trafficRoads(townOf(tile));
  if (tile.i !== AT[0] || tile.j !== AT[1]) return t;
  const x = LOOP.in[0]![0]!, z = LOOP.in[0]![1]!, end = LOOP.out[LOOP.out.length - 1]!;
  // (the piece of the dual road it leaves, in two there)
  let k = -1, v = 0, near = 12;
  t.from.forEach((r, i) => { if (r.way === WAY) for (let q = 1; q + 1 < r.pts.length; q++) { const d = Math.hypot(r.pts[q]![0] - x, r.pts[q]![1] - z); if (d < near) { near = d; k = i; v = q; } } });
  if (k < 0) return t;
  const main = t.roads[k]!, from = t.from[k]!, node = main.b!;
  const p = main.pts[main.pts.length - 1]!;
  if (Math.hypot(p[0] - end[0]!, p[1] - end[1]!) > 12) return t;
  const cut = (a: number, b: number, more: Partial<Road>): Road => ({ ...main, pts: main.pts.slice(a, b), ys: main.ys!.slice(a, b), ...more });
  const roads = t.roads.slice(), froms = t.from.slice();
  roads.splice(k, 1, cut(0, v + 1, { b: IN, open: [main.open![0]!, false] }), cut(v, main.pts.length, { a: IN, open: [false, main.open![1]!] }));
  froms.splice(k, 1, from, from);
  const add = (list: number[][], a: number, b: number, width: number, lanes: number, speed: number): void => {
    const pts = list.map(q => [q[0]!, q[1]!] as [number, number]), ys = list.map(q => q[2]! + 0.03);
    // (its ends where the dual road's are)
    if (a === IN) { pts[0] = main.pts[v]!; ys[0] = main.ys![v]!; }
    if (b === node) { pts[pts.length - 1] = p; ys[ys.length - 1] = main.ys![main.pts.length - 1]!; }
    roads.push({ pts, ys, width, lanes, oneWay: true, kind: "street", speed, name: LOOP_NAME, a, b, open: [false, false] });
    froms.push({ ...from, way: a, name: LOOP_NAME, cls: "unclassified", oneWay: true, pts, ys, width, lanes, a, b } satisfies TileRoad);
  };
  add(LOOP.in, IN, ROUND, 5.4, 1, 8);
  add(LOOP.loop, ROUND, BACK, 11, 2, 9);
  add(LOOP.out, BACK, node, 5.4, 1, 8);
  return { roads, from: froms, signals: t.signals };
}
const LOOP_NAME = "مبنى الركاب 2";
