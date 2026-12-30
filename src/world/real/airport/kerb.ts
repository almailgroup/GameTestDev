/**
 * Terminal 2's kerb: where the taxis wait for whoever has landed, before the arrivals' doors, and a few cars
 * putting people down before the departures' (filled by bayCars.ts, as the farms' and stations' places are).
 */
import { T2_LOOP } from "../airfield/townRoads";
import { localOf } from "./frame";

export interface KerbSpot { x: number; z: number; heading: number; category: "taxi" | "car" }
/** how far in from the loop's middle they stand: clear of its lanes, against the paving, m */
const IN = 6.7;
let spots: KerbSpot[] | null = null;
export function kerbSpots(): readonly KerbSpot[] {
  if (spots) return spots;
  spots = [];
  let gap = 0;
  for (let k = 0; k + 1 < T2_LOOP.length; k++) {
    const a = T2_LOOP[k]!, b = T2_LOOP[k + 1]!, l = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!), dx = (b[0]! - a[0]!) / l, dz = (b[1]! - a[1]!) / l;
    for (let s = 0; s < l; s += 0.5, gap -= 0.5) {
      if (gap > 0) continue;
      const x = a[0]! + dx * s, z = a[1]! + dz * s, [u, v] = localOf("t2", x, z), taxis = u < -56 && u > -104, cars = u < 98 && u > 2;
      if (v > 240 || !(taxis || cars)) continue;
      // (to the right of the way they came, which is the terminal's side)
      const px = x - dz * IN, pz = z + dx * IN; spots.push({ x: px, z: pz, heading: Math.atan2(dx, dz), category: taxis ? "taxi" : "car" }); gap = taxis ? 9 : 12;
    }
  }
  return spots;
}
/** those within `r` of a place, with whatever else there is */
export const withKerb = <T extends { spots(x?: number, z?: number, r?: number): unknown[] }>(o: T | null) => ({ spots: (x = 0, z = 0, r = 1e9) => [...((o?.spots(x, z, r) ?? []) as KerbSpot[]), ...kerbSpots().filter(q => Math.hypot(q.x - x, q.z - z) < r)] });
