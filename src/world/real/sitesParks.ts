/**
 * The parks and gathering places of siteParks.ts, on their real outlines (siteParksData.ts, from
 * OpenStreetMap): Boulevard Park and its shopping building in Salmiya, Murouj by the hunting and
 * equestrian club's track, Al Shaheed Park's second phase on its three plots, the Al-Qurain Martyrs
 * Museum and the Tareq Rajab Museum. Rows as in sites.ts.
 */
import type { P2, SiteDef } from "./sites";
import { BLVD_CRESCENT, BLVD_EDGE, BLVD_MALL, BLVD_QUARTER, BLVD_SOUTH, MUROUJ_EDGE, P2_EDGE, P2_GATE_EDGE, P2_WEST_EDGE, RACE_EDGE } from "./siteParksData";

/** a real outline: the footprint is its box */
function on(d: Omit<SiteDef, "foot" | "rot" | "scale">, ring: P2[]): SiteDef {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return { ...d, rot: 0, scale: 1, foot: [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2], poly: ring };
}

/** the houses' frames within their sites: the middle, and the way their front faces (their streets run on a slant) */
export const QURAIN_AT = { x: -5, z: 11.5, yaw: 0.45 }, TAREQ_AT = { x: -3.7, z: 0.5, yaw: 205.6 * Math.PI / 180 };
const turned = (o: { x: number; z: number; yaw: number }, ring: P2[]): P2[] => ring.map(([x, z]) => [o.x + x * Math.cos(o.yaw) + z * Math.sin(o.yaw), o.z - x * Math.sin(o.yaw) + z * Math.cos(o.yaw)]);

export const PARK_SITES: SiteDef[] = [
  on({ id: "boulevard", name: "Boulevard Park (Salmiya)", lat: 29.33188, lon: 48.07372, height: 12, build: "boulevard", spot: [231, 300], kind: "park" }, BLVD_EDGE),
  on({ id: "boulevardmall", name: "Boulevard Mall (Salmiya)", lat: 29.3294, lon: 48.0772, height: 16, build: "boulevardMall", spot: [58, -14], reach: 90, kind: "landmark" }, BLVD_MALL),
  // (its three outlying wings, each a site for its own outline: they'd be blocks of flats otherwise)
  on({ id: "boulevardquarter", name: "Boulevard Mall (the quarter-round wing)", lat: 29.3294, lon: 48.0772, height: 12, build: "boulevardQuarter", spot: [155, -94.5], listed: false, kind: "landmark" }, BLVD_QUARTER),
  on({ id: "boulevardcrescent", name: "Boulevard Mall (the crescent)", lat: 29.3294, lon: 48.0772, height: 10, build: "boulevardCrescent", spot: [117, -163.5], listed: false, kind: "landmark" }, BLVD_CRESCENT),
  on({ id: "boulevardsouth", name: "Boulevard Mall (the south wing)", lat: 29.3294, lon: 48.0772, height: 16, build: "boulevardSouth", spot: [45, 172], listed: false, kind: "landmark" }, BLVD_SOUTH),
  on({ id: "murouj", name: "Murouj", lat: 29.25957, lon: 48.02192, height: 10, build: "murouj", spot: [4.2, -192], reach: 90, kind: "park" }, MUROUJ_EDGE),
  on({ id: "golf", name: "Sahara Golf (the racecourse)", lat: 29.25957, lon: 48.02192, height: 8, build: "golf", spot: [194, 201], kind: "park" }, RACE_EDGE),
  on({ id: "shaheed2", name: "Al Shaheed Park (Phase 2)", lat: 29.3648, lon: 47.9895, height: 12, build: "shaheed2", spot: [-10, 48], kind: "park" }, P2_EDGE),
  on({ id: "shaheed2gate", name: "Al Shaheed Park (Shaab Gate)", lat: 29.365795, lon: 47.990994, height: 10, build: "shaheed2gate", spot: [-55, -48], listed: false, kind: "park" }, P2_GATE_EDGE),
  on({ id: "shaheed2west", name: "Al Shaheed Park (palm court)", lat: 29.362268, lon: 47.986049, height: 10, build: "shaheed2west", spot: [-5, 0], listed: false, kind: "park" }, P2_WEST_EDGE),
  on({ id: "qurain", name: "Al-Qurain Martyrs Museum", lat: 29.19708, lon: 48.07074, height: 11, build: "qurain", spot: [-26.4, 14.6], kind: "heritage" },
    [[-28.6, 5.5], [-28.8, 18.5], [-27.3, 27], [-23.6, 31.4], [-21.4, 34.2], [8.3, 19], [-2.4, -3.1], [-22.8, 6.8]]),
  on({ id: "quraintank", name: "Al-Qurain Martyrs Museum (the tank)", lat: 29.19708, lon: 48.07074, height: 3, build: "qurainTank", spot: [6.6, 33.2], listed: false, kind: "heritage" },
    [[3, 37.5], [10, 51.5], [21.5, 45.5], [14.5, 31.5]]),
  on({ id: "tareq", name: "Tareq Rajab Museum", lat: 29.31696, lon: 48.04723, height: 13, build: "tareq", spot: turned(TAREQ_AT, [[-5.4, 18.6]])[0]!, kind: "heritage" },
    turned(TAREQ_AT, [[-15.6, 20.3], [9.6, 20.3], [17, 17.9], [19, 14.3], [20.6, 4], [20.9, -5], [20, -12.4], [-15.6, -12.4]])),
];
