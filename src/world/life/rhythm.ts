/**
 * The city's day: how busy the roads are, which roads, and what people are out doing, hour by hour
 * (`hour` 0 … 24, as `Environment.timeOfDay`). Pure functions: traffic, the crowd and the social
 * pockets (cafés, picnics) all ask here, and the tests check the shape.
 *
 * Kuwait's working day: the morning run in 07:00–09:00; the government offices out at 13:30–15:00
 * (the after-work peak); the evening run 17:00–19:30; and in the summer heat a lull in between,
 * the streets near empty at midday. After dark the city comes out: the Corniche and the cafés are
 * full from sunset, families picnic on the grass, and the drive-thru and café strips are busy until
 * one or two in the morning. 02:00–05:00 the roads are almost empty.
 */

import { isRamadan, ramadanOut, ramadanTraffic, ramadanWants } from "./season";

export type P2 = [number, number];

/** A curve through (hour, value) keys, 0 … 24 (the last key should be the first again, at 24). */
export function curve(keys: readonly P2[], hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 0; i + 1 < keys.length; i++) {
    const [a, va] = keys[i]!, [b, vb] = keys[i + 1]!;
    if (h <= b) return b > a ? va + (vb - va) * (h - a) / (b - a) : vb;
  }
  return keys[keys.length - 1]![1];
}

/** Is `hour` within [from, to) (to may be past midnight: 21 … 1)? */
export function within(hour: number, from: number, to: number): boolean {
  const h = ((hour % 24) + 24) % 24;
  return from <= to ? h >= from && h < to : h >= from || h < to;
}

// ---- traffic --------------------------------------------------------------------------------------

/** how much of the fleet is out (0 … 1) */
const LEVEL: P2[] = [
  [0, 0.62], [1, 0.48], [2, 0.2], [3, 0.1], [5, 0.12], [6, 0.42], [7, 0.92], [8, 1], [9, 0.9], [10, 0.62],
  [11, 0.5], [12.5, 0.48], [13.5, 0.9], [14.25, 1], [15, 0.85], [16, 0.6], [17, 0.92], [18, 1], [19.5, 0.95],
  [20.5, 0.78], [21, 0.76], [23, 0.74], [24, 0.62],
];

/** The share of the traffic fleet on the roads at an hour (0.1 … 1). */
export function trafficLevel(hour: number): number {
  return isRamadan() ? ramadanTraffic(hour) : curve(LEVEL, hour);
}

/** Rush hour: 07:00–09:00, 13:30–15:00, 17:00–19:30. */
export function rush(hour: number): boolean {
  return within(hour, 7, 9) || within(hour, 13.5, 15) || within(hour, 17, 19.5);
}

/**
 * What a road is to the city's rhythm: a Ring Road or motorway (`artery`), the Gulf Road
 * (`gulf`: an artery by day, a place to cruise and park by the cafés at night), a commercial strip
 * of shops, cafés and drive-thrus (`strip`), or any other street (`street`).
 */
export type RoadClass = "artery" | "gulf" | "strip" | "street";

/** How much more (or less) traffic each kind of road takes at an hour, against the rest. */
export function roadBias(hour: number, cls: RoadClass): number {
  const late = within(hour, 21, 1.5), small = within(hour, 2, 5.5);
  if (rush(hour)) return cls === "artery" ? 2.6 : cls === "gulf" ? 2.2 : cls === "strip" ? 1 : 0.6;
  if (late) return cls === "strip" ? 3.2 : cls === "gulf" ? 2.4 : cls === "artery" ? 0.9 : 0.6;
  if (small) return cls === "artery" ? 1.6 : cls === "gulf" ? 1.2 : 0.5;
  // the midday heat: the main roads keep what traffic there is; the evening before the late crowd
  return within(hour, 19.5, 21) ? (cls === "strip" ? 1.8 : cls === "gulf" ? 1.6 : 1) : cls === "street" ? 0.8 : 1;
}

/** A road's class from its name and kind; `strip`: whether it's lined with shops and cafés. */
export function roadClass(road: { name?: string; kind: string }, strip = false): RoadClass {
  const n = road.name ?? "";
  if (/Gulf Street|Gulf Road/i.test(n)) return "gulf";
  if (/Co-op Street/i.test(n) || strip) return "strip";
  if (road.kind === "highway" || /Ring Road|Expressway/i.test(n)) return "artery";
  return "street";
}

/**
 * Which roads are commercial strips: those lined (both sides counted) with at least `per100` shop
 * counters, café queues and stalls per 100 m. `places` are where people queue and browse.
 */
export function stripRoads(roads: { pts: P2[]; kind: string }[], places: { x: number; z: number }[], reach = 26, per100 = 1.6): boolean[] {
  const CELL = 64, grid = new Map<number, { x: number; z: number }[]>();
  const key = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);
  for (const p of places) {
    const k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(p);
  }
  return roads.map(r => {
    if (r.kind === "highway" || r.kind === "track") return false;
    let len = 0;
    const near = new Set<{ x: number; z: number }>();
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1]!, [bx, bz] = r.pts[i]!, l = Math.hypot(bx - ax, bz - az);
      len += l;
      for (let s = 0; s <= l; s += 12) {
        const x = ax + (bx - ax) * s / (l || 1), z = az + (bz - az) * s / (l || 1);
        for (let cx = Math.floor((x - reach) / CELL); cx <= Math.floor((x + reach) / CELL); cx++) for (let cz = Math.floor((z - reach) / CELL); cz <= Math.floor((z + reach) / CELL); cz++) {
          for (const p of grid.get(key(cx, cz)) ?? []) if ((p.x - x) ** 2 + (p.z - z) ** 2 < reach * reach) near.add(p);
        }
      }
    }
    return len > 20 && near.size / Math.max(len, 60) * 100 >= per100;
  });
}

// ---- people ---------------------------------------------------------------------------------------

/**
 * What people do at the city's social pockets, each with its hours:
 * - `cafe`: at a café table with a coffee or a tea (all day, busiest in the evening and late)
 * - `picnic`: families on the grass by the sea or in a park, after sunset
 * - `promenade`: walking the Corniche in groups and sitting on its benches (morning walkers, and
 *   everyone from sunset)
 * - `souq`: browsing the old market, shopping and tea (mornings and evenings, shut in the heat)
 */
export type Activity = "cafe" | "picnic" | "promenade" | "souq";

const ACTIVITY: Record<Activity, P2[]> = {
  cafe: [[0, 1.6], [1, 1.1], [2, 0.35], [4, 0.05], [6, 0.3], [8, 0.8], [11, 0.6], [12.5, 0.35], [15.5, 0.45], [17, 0.9], [18.5, 1.6], [20, 2], [23, 2], [24, 1.6]],
  picnic: [[0, 1.2], [1, 0.6], [2, 0.1], [3, 0], [16.5, 0], [17.5, 0.5], [18.5, 2.2], [20, 2.6], [22.5, 2.4], [24, 1.2]],
  promenade: [[0, 0.9], [1, 0.4], [3, 0.05], [5, 0.3], [6, 0.9], [8, 0.6], [10, 0.25], [12, 0.08], [15.5, 0.12], [17, 0.9], [18.5, 2], [21, 2.2], [23, 1.4], [24, 0.9]],
  souq: [[0, 0.35], [1, 0.1], [7, 0.1], [9, 1], [12, 1.1], [12.5, 0.4], [15.5, 0.4], [16.5, 1.3], [21, 1.5], [23, 0.8], [24, 0.35]],
};

/**
 * How much people want to be at a pocket's kind of place at an hour (0: shut, not wanted; 1 an
 * ordinary place's pull; more at its busiest). `heat` (0 … 1): how hot the day is (the arid summer
 * 1, a winter's day 0): in winter the midday lull is shallower.
 */
export function activityWeight(a: Activity, hour: number, heat = 1): number {
  const w = curve(ACTIVITY[a], hour);
  if (isRamadan()) return ramadanWants(a, hour, w);
  // (a mild winter's day: people are out at midday too)
  if (heat < 1 && within(hour, 10, 16.5) && a !== "picnic") return w + (1 - heat) * 0.7;
  if (heat < 1 && a === "picnic" && within(hour, 12, 17)) return w + (1 - heat) * 0.9;
  return w;
}

/** The share of the crowd out on the streets at an hour: fewer in the small hours, and (on a hot day) in the midday heat; most in the evening. */
export function streetsOut(hour: number, heat = 1): number {
  if (isRamadan()) return ramadanOut(hour);
  const K: P2[] = [[0, 0.6], [1, 0.3], [5, 0.3], [7, 0.6], [9, 0.75], [11, 0.55], [12.5, 0.36], [14.5, 0.36], [16, 0.6], [17, 1], [23, 1], [24, 0.6]];
  const v = curve(K, hour);
  // (in winter the midday is no emptier than the morning)
  return within(hour, 10, 16.5) ? v + (Math.max(v, 0.6) - v) * (1 - heat) : v;
}
