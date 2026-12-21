import type { Store } from "../challenges/run";
import { mutlaCrest, type ChallengeWorld } from "../challenges/routes";

/**
 * Viewpoints: places with a view, found by going there (a marker on the ground: walk or drive
 * to it), and once found, there to go back to from the menu, with the camera set up for the view.
 *
 * - Kuwait Towers: the main tower's viewing sphere, 85 m up, looking over the city to Al Hamra.
 * - Liberation Tower: the observation decks of its pod, 160 m up, looking along the old town to the towers.
 * - Al Shaheed Park: on the park's lawns, looking up at Al Hamra. (Where the park really is: south of
 *   Al Hamra and east of the Liberation Tower, at 29.370° N, 47.994° E, on the First Ring Road's edge.)
 * - Mutla Ridge overlook: on Jal Az-Zor's crest, looking out over Kuwait Bay to the city.
 */

export interface Viewpoint {
  id: string;
  name: string;
  /** where to find it, for the menu before it's found */
  hint: string;
  /** the marker on the ground: get within `radius` m of it to find it */
  marker: { x: number; y: number; z: number };
  radius: number;
  /** the camera there: where it is, what it looks at, its field of view (degrees) */
  eye: [number, number, number];
  look: [number, number, number];
  fov: number;
  /** raise the eye, when it's there, until nothing stands between it and what it looks at */
  clear?: boolean;
}

/** where the landmarks' pieces stand (their origins), as the old town settled them */
export type Sites = Record<string, { x: number; z: number; yaw?: number }>;

/** Al Shaheed Park's middle, in the game's old town (from 29.370° N, 47.994° E; the old town is drawn 4 times smaller than real) */
export const SHAHEED_PARK: [number, number] = [15200, 192];

/** a point `d` m from (x, z) towards (tx, tz) */
const toward = (x: number, z: number, tx: number, tz: number, d: number): [number, number] => {
  const l = Math.hypot(tx - x, tz - z) || 1;
  return [x + (tx - x) / l * d, z + (tz - z) / l * d];
};

/**
 * What another world's viewpoints are laid differently by (real-size Kuwait's: world/real/realActivities.ts):
 * `scale`, how much bigger its landmarks are drawn than the small world's (1 / 0.6 at real size);
 * `shaheed`, Al Shaheed Park's middle; `city`, what the Mutla overlook looks at; `base`, the
 * landmarks' plinth.
 */
export interface ViewpointWorld { scale: number; shaheed: [number, number]; city: [number, number]; base: number }

export function buildViewpoints(w: ChallengeWorld, sites: Sites, ground: (x: number, z: number) => number, vw: ViewpointWorld | null = null): Viewpoint[] {
  const out: Viewpoint[] = [];
  const spot = (name: string) => w.spots.find(s => s.name === name);
  // the landmarks stand on a plinth this far up (see Metro.oldTown)
  const BASE = vw?.base ?? 0.16, K = vw?.scale ?? 1;
  const towers = sites.towers, hamra = sites.hamra, lib = sites.liberation;
  const towersSpot = spot("Kuwait Towers");
  if (towers && towersSpot) {
    const g = ground(towers.x, towers.z) + BASE;
    const at = hamra ?? { x: towers.x - 250, z: towers.z + 290 };
    // Just outside the viewing sphere's glass (it's 6.8 m round, 85 m up), looking towards Al Hamra,
    // but turned aside of the other two towers if they stand in the way: the water tower and the
    // floodlight needle stand at (−38, 14) and (22, 30) of the plaza, turned with it (from the main
    // tower, the water tower is right in line with Al Hamra, and its spire would split the picture).
    const yaw = towers.yaw ?? 0, c = Math.cos(yaw), sn = Math.sin(yaw);
    const dirTo = (x: number, z: number) => Math.atan2(x - towers.x, z - towers.z);
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    const CLEAR = 0.55;
    let aim = dirTo(at.x, at.z);
    for (const [lx, lz] of ([[-38, 14], [22, 30]] as const).map(([a, b]) => [a * K, b * K] as const)) {
      const o = dirTo(towers.x + lx * c + lz * sn, towers.z - lx * sn + lz * c), d = wrap(o - aim);
      if (Math.abs(d) < CLEAR) aim = o - Math.sign(d || 1) * CLEAR;
    }
    const ex = towers.x + Math.sin(aim) * 10 * K, ez = towers.z + Math.cos(aim) * 10 * K;
    const lookAt: [number, number, number] = [ex + Math.sin(aim) * 400 * K, g + 64 * K, ez + Math.cos(aim) * 400 * K];
    out.push({
      id: "towers", name: "Kuwait Towers viewing sphere", hint: "At the foot of Kuwait Towers, on the Gulf Road",
      marker: { x: towersSpot.x, y: towersSpot.y, z: towersSpot.z }, radius: 14,
      eye: [ex, g + 86 * K, ez], look: lookAt, fov: 58,
    });
  }
  const libSpot = spot("Liberation Tower");
  if (lib && libSpot) {
    const g = ground(lib.x, lib.z) + BASE;
    const at = towers ?? { x: lib.x + 690, z: lib.z - 600 };
    // (beside the pod's widest deck, 21.5 m round at 166 m)
    const [ex, ez] = toward(lib.x, lib.z, at.x, at.z, 25 * K);
    out.push({
      id: "liberation", name: "Liberation Tower observation deck", hint: "At the foot of the Liberation Tower, by Safat Square",
      marker: { x: libSpot.x, y: libSpot.y, z: libSpot.z }, radius: 14,
      eye: [ex, g + 162 * K, ez], look: [at.x, g + 40 * K, at.z], fov: 55,
    });
  }
  {
    const [px, pz] = vw?.shaheed ?? SHAHEED_PARK, g = ground(px, pz);
    const at = hamra ?? { x: 15171, z: -60 };
    // (on the park's south side, the tower framed up the length of it; raised over whatever stands
    // in the way, while the park isn't laid out: see `clear`)
    const [ex, ez] = toward(px, pz, at.x, at.z, -30);
    out.push({
      id: "shaheed", name: "Al Shaheed Park", hint: "In the park south of Al Hamra Tower, on the First Ring Road",
      marker: { x: px, y: g, z: pz }, radius: 22,
      eye: [ex, g + 4, ez], look: [at.x, g + 95 * K, at.z], fov: 62, clear: true,
    });
  }
  try {
    const [cx, cz] = mutlaCrest(w), g = ground(cx, cz);
    // looking out towards Kuwait City over the bay, from just over the crest's edge
    const city: [number, number] = vw?.city ?? [14950, 100];
    const [ex, ez] = toward(cx, cz, city[0], city[1], 25);
    out.push({
      id: "mutla", name: "Mutla Ridge overlook", hint: "On the crest of Jal Az-Zor, above the desert camp",
      marker: { x: cx, y: g, z: cz }, radius: 30,
      eye: [ex, ground(ex, ez) + 6, ez], look: [city[0], 0, city[1]], fov: 32,
    });
  } catch { /* (no ridge on this map) */ }
  return out;
}

/** Which viewpoints have been found, kept. */
export class ViewpointLog {
  static readonly KEY = "nation965.viewpoints.found";
  private readonly found: Set<string>;
  constructor(private readonly store: Store) {
    let list: unknown = [];
    try { list = JSON.parse(store.getItem(ViewpointLog.KEY) ?? "[]"); } catch { /* (spoilt: start again) */ }
    this.found = new Set(Array.isArray(list) ? list.filter((v): v is string => typeof v === "string") : []);
  }
  has(id: string): boolean { return this.found.has(id); }
  get count(): number { return this.found.size; }
  /** Mark it found; true if it's the first time. */
  discover(id: string): boolean {
    if (this.found.has(id)) return false;
    this.found.add(id);
    try { this.store.setItem(ViewpointLog.KEY, JSON.stringify([...this.found])); } catch { /* (full, or not allowed) */ }
    return true;
  }
  /** The viewpoints found by someone at (x, z) (on foot or at the wheel) this moment: the ones newly found. */
  visit(list: Viewpoint[], x: number, y: number, z: number): Viewpoint[] {
    const out: Viewpoint[] = [];
    for (const v of list) {
      if (Math.hypot(v.marker.x - x, v.marker.z - z) <= v.radius && Math.abs(v.marker.y - y) < 12 && this.discover(v.id)) out.push(v);
    }
    return out;
  }
}
