import { CAST, castOut, type Member } from "../../engine/character/people/cast";
import type { District, Where } from "../../engine/character/people/look";
import { toWorld } from "./geo";

/**
 * Who lives where, on top of what kind of place a spot is (streetPeople.ts): what the neighbourhood is like
 * (who's about differs between Kaifan and Jleeb as it does in the country), what hour it is, and the people
 * with names (engine/character/people/cast.ts), each of whom is at their own place at their own hours, once.
 */

/** the neighbourhoods that aren't like the country as a whole: latitude, longitude, how far round (m), what they're like */
const DISTRICTS: readonly (readonly [number, number, number, District])[] = [
  // where Kuwaiti families live: the suburbs of villas
  [29.336, 47.957, 1500, "kuwaiti"], [29.314, 48.005, 1700, "kuwaiti"], [29.312, 47.983, 1300, "kuwaiti"], [29.277, 48.066, 1800, "kuwaiti"], [29.3136, 48.0744, 1700, "kuwaiti"],
  [29.296, 48.078, 2000, "kuwaiti"], [29.3465, 47.989, 1300, "kuwaiti"], [29.335, 47.99, 1300, "kuwaiti"], [29.3247, 47.985, 1200, "kuwaiti"], [29.356, 48.02, 1200, "kuwaiti"],
  [29.365, 48.001, 1100, "kuwaiti"], [29.27, 48.03, 2600, "kuwaiti"], [29.3, 48.03, 2200, "kuwaiti"], [29.31, 47.93, 1800, "kuwaiti"], [29.26, 48.0, 2600, "kuwaiti"],
  [29.19, 48.09, 3500, "kuwaiti"], [29.2, 48.02, 3500, "kuwaiti"], [29.3375, 47.6581, 4500, "kuwaiti"], [29.32, 47.9, 2500, "kuwaiti"], [29.14, 48.11, 2500, "kuwaiti"],
  // where Arab families rent: the blocks of flats
  [29.3328, 48.0286, 1700, "arab"], [29.3394, 48.07, 2300, "arab"], [29.3247, 48.037, 1300, "arab"],
  // where South Asian families and bachelors rent
  [29.2775, 47.9586, 2200, "asian"], [29.2817, 47.9781, 1500, "asian"], [29.2556, 47.9358, 2600, "asian"], [29.145, 48.13, 2000, "asian"], [29.0825, 48.134, 2200, "asian"],
  [29.1, 48.1, 2500, "asian"], [29.37, 47.972, 700, "asian"],
  // where labour is housed and works
  [29.3275, 47.94, 2400, "labour"], [29.352, 47.928, 1800, "labour"], [29.27, 47.9, 2500, "labour"], [29.02, 48.13, 4000, "labour"], [29.25, 48.06, 1500, "labour"], [29.31, 47.86, 3000, "labour"],
  // the towers and the old city
  [29.3792, 47.9933, 1300, "city"], [29.3777, 47.979, 900, "city"], [29.369, 47.983, 800, "city"],
];
const districts = DISTRICTS.map(([lat, lon, r, kind]) => { const [x, z] = toWorld(lat, lon); return { x, z, r, kind }; });

/** What the neighbourhood at a spot is like (the nearest named one that reaches it), if it isn't like everywhere. */
export function districtAt(x: number, z: number): District | undefined {
  let best: District | undefined, by = 1;
  for (const d of districts) { const k = Math.hypot(d.x - x, d.z - z) / d.r; if (k < by) { by = k; best = d.kind; } }
  return best;
}

interface Stand { m: Member; x: number; z: number; from: number; to: number; r: number }
const stands: Stand[] = CAST.flatMap(m => m.at.map(([lat, lon, from, to, within]) => { const [x, z] = toWorld(lat, lon); return { m, x, z, from, to, r: within ?? 120 }; }));

/** Which of the people with names is due at a spot at an hour and isn't out already (`out`: the names of those who are). */
export function residentAt(x: number, z: number, hour: number, out: ReadonlySet<string>): Member | null {
  let best: Member | null = null, by = 1;
  for (const s of stands) {
    const k = Math.hypot(s.x - x, s.z - z) / s.r;
    if (k < by && !out.has(s.m.id) && castOut([0, 0, s.from, s.to], hour)) { by = k; best = s.m; }
  }
  return best;
}

/** Where one of them belongs at an hour: the middle of their place and how far round it they keep, m (null: not out then). */
export function homeOf(id: string, hour: number): { x: number; z: number; r: number } | null {
  const s = stands.find(o => o.m.id === id && castOut([0, 0, o.from, o.to], hour));
  return s ? { x: s.x, z: s.z, r: s.r } : null;
}

export interface Residents {
  /** the hour of the day, 0 … 24 */
  hour(): number;
  /** the looks of those who are out now, or in somewhere and coming back out as themselves (`themselves`) */
  out(): Iterable<{ look: { wear?: { cast?: string } } }>;
}

/**
 * Is somebody still who they are: out on the pavement, or gone in at a door to come back out as themselves
 * (CityLife's `self`)? Somebody away for good is nobody yet: the next to turn up there may take their name.
 */
export const themselves = (w: { away?: boolean; task?: unknown }): boolean => !w.away || !!(w.task as { self?: boolean } | undefined)?.self;

/** Where someone is, with who lives there: the neighbourhood, the hour, and whoever with a name is due there. */
export function residentsAt(where: (x: number, z: number) => Where, live: Residents): (x: number, z: number) => Where {
  const out = new Set<string>();
  return (x, z) => {
    const at: Where = { ...where(x, z), hour: live.hour() }, district = districtAt(x, z);
    if (district) at.district = district;
    out.clear();
    for (const p of live.out()) if (p.look.wear?.cast) out.add(p.look.wear.cast);
    const one = residentAt(x, z, live.hour(), out);
    if (one) at.cast = one.id;
    return at;
  };
}
