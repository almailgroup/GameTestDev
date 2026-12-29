/**
 * Where along a road its street lamps stand (shared by life/roads.ts, which puts them up, and
 * blocks/life.ts in the buildings' worker, which parks the cars along the kerbs clear of them).
 */
import { hash, styleOf } from "../streets/style";
import type { RoadClass } from "../types";

export interface LampRoad {
  cls: RoadClass;
  oneWay: boolean;
  roundabout: boolean;
  width: number;
  /** in town (streets/layout.ts) */
  urban: boolean;
  /** its start, its end, is a junction */
  ja: boolean;
  jb: boolean;
}

/** where a way's lamps start, 0 … 1 of a gap (the same for every piece of it) */
export const lampPhase = (way: number): number => hash(way * 7 + 3);

/** a lamp's place: s along the road, and its side (1: right of the points, −1: left) */
export interface LampStation { s: number; side: number }

/**
 * The lamps along a road `len` long (none if it isn't lit: the desert's lanes, a town's slip roads):
 * every 32–45 m from a whole number of gaps along (`phase`, 0 … 1, the same for every piece of its
 * way), none within 14 m of a junction; both sides of a big road, a street's one side then the other.
 */
export function lampStations(r: LampRoad, len: number, phase: number, sparse: boolean): LampStation[] {
  const fast = styleOf(r.cls).fast, big = fast || r.cls === "primary" || r.cls === "secondary";
  if (!fast && !big && !r.urban) return [];
  if (r.cls.endsWith("_link") && !fast) return [];
  const gap = (fast ? 45 : big ? 36 : 32) * (sparse ? 1.5 : 1);
  const cut0 = r.ja ? 14 : 0, cut1 = r.jb ? 14 : 0;
  const twoSides = !r.oneWay && !r.roundabout && (big || r.width >= 12);
  const out: LampStation[] = [];
  let n = 0;
  for (let s = cut0 + phase * gap; s <= len - cut1; s += gap, n++) {
    const sides: number[] = r.roundabout ? [-1] : r.oneWay ? (fast ? [-1] : [1]) : twoSides ? [1, -1] : [n % 2 ? 1 : -1];
    for (const side of sides) out.push({ s, side });
  }
  return out;
}
