/**
 * What stands on the town's pavements, and where along its road (shared by flora/plan.ts, which puts it
 * there, and blocks/life.ts in the buildings' worker, which parks the cars clear of it): the city's
 * litter bins, benches, planters, street trees in their pits, advert panels, bollards, bus shelters, the
 * electricity's cabinets, the charity water coolers, the dumpsters.
 *
 * On a quiet street the houses have the pavement, with their strips and their cars, so there it stands by
 * the corners only, where nobody parks and nobody's strip is (parking.ts CORNER); along the main streets
 * a piece at a time in the gaps between the lamps, more where the city's done the street up. Every
 * measure's along the road from its first point, on side 1 (right of the points) or −1.
 */
import { hash, KERB_W, styleOf } from "../streets/style";
import { lampStations, type LampRoad } from "./lampPlan";

export type Thing = "litter-bin" | "bench" | "planter" | "tree" | "mupi" | "bollard" | "shelter" | "power-box" | "water-cooler" | "dumpster";
/** `off`: its middle from the asphalt's edge, m; `half`: half the length of kerb it takes, m; `n`: its own number */
export interface Station { s: number; side: 1 | -1; what: Thing; off: number; half: number; n: number }

const HALF: Record<Thing, number> = { "litter-bin": 0.25, bench: 0.9, planter: 0.68, tree: 0.75, mupi: 0.15, bollard: 0.14, shelter: 2.1, "power-box": 0.7, "water-cooler": 0.9, dumpster: 0.95 };
/** nothing this near a junction on a main street, m */
const CLEAR = 15;

/** a road's length as both of streetside's callers have it to the last bit (the buildings' worker has its points in single precision: packedRoads.ts) */
export function lengthOf(pts: readonly (readonly [number, number])[]): number {
  const f = Math.fround;
  let l = 0;
  for (let k = 1; k < pts.length; k++) l += Math.hypot(f(pts[k]![0]) - f(pts[k - 1]![0]), f(pts[k]![1]) - f(pts[k - 1]![1]));
  return l;
}

/** `len`: the road's length (lengthOf); `phase`: its lamps' (roads.ts lampPhase: a number of the way's own) */
export function streetside(r: LampRoad & { flat?: boolean }, len: number, phase: number, mobile: boolean): Station[] {
  const st = styleOf(r.cls), out: Station[] = [];
  if (!r.urban || r.flat === false || r.roundabout || st.fast || st.side < 2 || r.cls.endsWith("_link") || len < 26) return out;
  phase = Math.fround(phase);
  const seed = Math.round(phase * 1e6) ^ Math.imul(Math.round(len * 4), 40503);
  const h = (k: number) => hash(seed + k * 7919);
  const add = (what: Thing, s: number, side: 1 | -1, off: number, n: number) => out.push({ s, side, what, off: KERB_W + off, half: HALF[what], n });
  const sides: (1 | -1)[] = r.oneWay ? [1] : [1, -1];
  if (st.rank >= 4) {
    // by the corners
    for (const end of [0, 1] as const) {
      if (!(end ? r.jb : r.ja)) continue;
      for (const side of [1, -1] as const) {
        const k = 1 + end * 40 + (side > 0 ? 0 : 20), q = h(k), s = 9.4 + h(k + 1) * 1.6, at = end ? len - s : s;
        if (q < 0.1) add("dumpster", at, side, 0.9, k);
        else if (q < 0.19) add("power-box", at, side, st.side - 0.4, k);
        else if (q < 0.23) add("water-cooler", at, side, st.side - 0.55, k);
        else if (q < 0.34) add("litter-bin", at, side, 0.45, k);
      }
    }
    return out;
  }
  const lamps = lampStations(r, len, phase, mobile), big = r.cls === "primary";
  // (done up a stretch at a time: planters and trees on some, on others only what has to be there)
  const PITCH = 13;
  for (const side of sides) {
    const free = (s: number, half: number): boolean => s > CLEAR + half && s < len - CLEAR - half && Math.abs(s - 40) > 1.5 + half && Math.abs(len - 40 - s) > 1.5 + half && !lamps.some(l => l.side === side && Math.abs(l.s - s) < 0.8 + half);
    const first = 100 + h(side + 3) * 220;
    const shelters: number[] = [];
    for (let s = first; s < len - 60; s += 430 + h(Math.round(s)) * 90) if (s > 60) { shelters.push(s); add("shelter", s, side, st.side * 0.5 + 0.55, Math.round(s)); }
    for (let k = 0, s = CLEAR + 3 + h(side + 9) * 6; s < len - CLEAR; s += PITCH, k++) {
      const n = 1000 + k * 4 + (side > 0 ? 0 : 2), q = h(n), done = h(5000 + Math.floor(s / 170) * 2 + (side > 0 ? 0 : 1)), at = s + (h(n + 1) - 0.5) * 3;
      const what: Thing | null = done < 0.42 ? (q < 0.5 ? "tree" : q < 0.62 ? "planter" : q < 0.72 ? "bench" : q < 0.82 ? "litter-bin" : q < 0.88 ? "mupi" : null)
        : q < 0.12 ? "litter-bin" : q < 0.17 ? "mupi" : q < 0.21 ? "bench" : q < 0.25 ? "power-box" : null;
      if (!what || !free(at, HALF[what]) || shelters.some(v => Math.abs(v - at) < 5)) continue;
      add(what, at, side, what === "bench" || what === "power-box" ? st.side - 0.55 : what === "tree" ? 0.95 : what === "mupi" ? 0.9 : 0.5, n);
    }
    // a row of bollards on some corners, where cars would cut across the pavement
    for (const end of [0, 1] as const) if ((end ? r.jb : r.ja) && len > 50 && h(70 + end * 3 + side) < (big ? 0.25 : 0.4)) for (let k = 0; k < 5; k++) { const s = CLEAR + 0.6 + k * 1.5; add("bollard", end ? len - s : s, side, 0.35, k); }
  }
  return out;
}
