import type { Activity } from "./rhythm";

/**
 * The named places the city's life gathers at: its social pockets (where people sit at cafés,
 * picnic, walk in groups) and where its wildlife lives (gulls' colonies). Each is keyed by the
 * place's name; whoever builds a place registers it (`addLifeSite`) and the life layer fills it,
 * so a park builder that lays out Al Shaheed Park or Green Island only has to say where its lawns
 * are. Until a place is registered, the life layer stands in its own version at the place's real
 * position (for the old town, which is mapped at a quarter of real size: `fromLatLon`), on whatever
 * open ground is there.
 */

/** The places, by name (a builder registering one uses the same name). */
export const PLACE = {
  souq: "Souk Al-Mubarakiya",
  corniche: "Gulf Road Corniche",
  shaheed: "Al Shaheed Park",
  marina: "Marina Crescent",
  sharq: "Souq Sharq",
  green: "Green Island",
} as const;
export type PlaceName = (typeof PLACE)[keyof typeof PLACE] | (string & {});

export interface LifeSite {
  name: PlaceName;
  /** the middle of it, and how far round that it reaches (m) */
  x: number;
  z: number;
  r: number;
  /** which way is "in front" (radians, three.js yaw): a café terrace faces this way, the sea is behind a sea wall */
  yaw?: number;
  /** what goes on there (several, by weight); with none, the place's own default */
  does?: Partial<Record<Activity, number>>;
  /** it has lawns of its own (no grass patches are laid for the picnics) */
  lawn?: boolean;
  /** gulls nest and stand about here */
  gulls?: boolean;
  /** registered by the place's builder (false: the life layer's own stand-in) */
  built?: boolean;
}

const SITES: LifeSite[] = [];
const listeners: ((s: LifeSite) => void)[] = [];

/** Register a place (a builder that lays one out calls this, before or after the life layer is made). */
export function addLifeSite(site: LifeSite): void {
  const s = { built: true, ...site };
  SITES.push(s);
  for (const f of listeners) f(s);
}

/** Every place registered so far, and each one registered from now on. */
export function onLifeSite(f: (s: LifeSite) => void): () => void {
  for (const s of SITES) f(s);
  listeners.push(f);
  return () => { const i = listeners.indexOf(f); if (i >= 0) listeners.splice(i, 1); };
}

/** The places registered by their builders under a name. */
export function lifeSites(name: PlaceName): LifeSite[] {
  return SITES.filter(s => s.name === name);
}

/** Forget them all (a world built again; tests). */
export function clearLifeSites(): void {
  SITES.length = 0;
}

/**
 * A real position in the old town (latitude, longitude) to the game's ground: the city's core
 * (x 14375 … 15625, z −550 … 550) is OpenStreetMap at a quarter of real size (tools/kuwait/build_city.py).
 * Outside the core the city is laid out compressed and this doesn't hold.
 */
export function fromLatLon(lat: number, lon: number): [number, number] {
  const KX = 97078.75140714366, KY = 110600;
  return [14375 + ((lon - 47.985) * KX + 2400) / 4, -550 + ((29.36 - lat) * KY + 4100) / 4];
}

/** Whether a point is in the old town's core, where `fromLatLon` holds. */
export function inCore(x: number, z: number): boolean {
  return x > 14375 && x < 15625 && z > -550 && z < 550;
}

/** Where the places really are (OpenStreetMap; Al Shaheed Park from its own survey). */
export const REAL: Record<string, [number, number]> = {
  [PLACE.souq]: [29.373884, 47.973626],
  [PLACE.sharq]: [29.386673, 47.97897],
  [PLACE.shaheed]: [29.3697, 47.9869],
  [PLACE.green]: [29.365001, 48.02747],
};
