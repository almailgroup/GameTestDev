import type { Place, Where } from "../../engine/character/people/look";
import type { RealTile } from "./types";

/**
 * What kind of place a spot in real-size Kuwait is, for who's about there and how they're dressed
 * (engine/character/people/look.ts, MIX): from the map's own areas, the named sites, the shore, and
 * where the map marks nothing out, what's built there.
 */

/** the map's areas, by what they make a place; the first that holds the spot, in this order */
const AREAS: readonly (readonly [Place, readonly string[]])[] = [
  ["mosque", ["mosque"]],
  ["souq", ["market"]],
  ["works", ["industrial"]],
  ["mall", ["mall", "supermarket", "retail"]],
  ["corniche", ["park", "stadium"]],
  ["offices", ["commercial", "hospital", "school"]],
  ["homes", ["residential"]],
];
/** walks this near the sea are the corniche's, m (it has to be under the 150 m the world's own measure stops at) */
const SHORE = 135;

const inside = (ring: readonly (readonly [number, number])[], x: number, z: number): boolean => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};

export interface PeopleWorld {
  nearTiles(): Iterable<Pick<RealTile, "i" | "j" | "areas">>;
  /** how far inland, m (negative out at sea; ±150 means at least that: RealWorld.coastAt) */
  coastAt(x: number, z: number): number;
  /** what's mostly built there (undefined: not known yet) */
  usedFor?(x: number, z: number): "homes" | "works" | null | undefined;
}
/** a named site: a souq, a mosque, a tower ... */
export interface PeopleSite {
  id: string;
  name: string;
  kind: string;
  x: number;
  z: number;
  /** the ground it covers: how wide, how deep, m */
  foot: readonly [number, number, ...(number | undefined)[]];
}

/** the place a named site makes round it, if any */
function placeOfSite(s: PeopleSite): Place | null {
  const n = `${s.id} ${s.name}`.toLowerCase();
  if (/souq|mubarak?iya/.test(n)) return "souq";
  if (/mosque/.test(n)) return "mosque";
  if (/mall|avenues|marina|360/.test(n)) return "mall";
  if (s.kind === "tower") return "offices";
  if (s.kind === "park" || s.kind === "coast") return "corniche";
  return null;
}

/** an airport, a hotel: round them more of the Gulf's visitors are about */
const travelled = (s: PeopleSite): boolean => /airport|terminal|hotel/.test(`${s.id} ${s.name} ${s.kind}`.toLowerCase());

/** Where someone is, to dress them for it (`winter`: is it, by the weather there now? `isDusty`: is dust blowing?). */
export function peopleAt(world: PeopleWorld, sites: readonly PeopleSite[], isWinter: () => boolean = () => false, isDusty: () => boolean = () => false): (x: number, z: number) => Where {
  const stays = sites.filter(travelled), near = (s: PeopleSite, x: number, z: number) => Math.hypot(s.x - x, s.z - z) < Math.max(s.foot[0], s.foot[1]) / 2 + 45;
  const on = placesAt(world, sites, isWinter);
  return (x, z) => ({ ...on(x, z), ...(isDusty() ? { dusty: true } : {}), ...(stays.some(s => near(s, x, z)) ? { travellers: true } : {}) });
}

function placesAt(world: PeopleWorld, sites: readonly PeopleSite[], isWinter: () => boolean): (x: number, z: number) => Where {
  const named = sites.map(s => ({ s, place: placeOfSite(s) })).filter((o): o is { s: PeopleSite; place: Place } => o.place !== null);
  return (x, z) => {
    const winter = isWinter();
    for (const { s, place } of named) {
      if (Math.hypot(s.x - x, s.z - z) < Math.max(s.foot[0], s.foot[1]) / 2 + 45) return { place, winter };
    }
    const i = Math.floor(x / 1000), j = Math.floor(z / 1000);
    let at: Place | null = null, rank = AREAS.length;
    for (const t of world.nearTiles()) {
      if (t.i !== i || t.j !== j) continue;
      for (const a of t.areas) {
        const k = AREAS.findIndex(([, kinds]) => kinds.includes(a.kind));
        if (k >= 0 && k < rank && inside(a.ring, x, z)) { rank = k; at = AREAS[k]![0]; }
      }
    }
    let unsure = false;
    if (!at && world.usedFor) { const u = world.usedFor(x, z); at = u ?? null; unsure = u === undefined; }
    if (at !== "works" && at !== "souq" && at !== "mosque" && Math.abs(world.coastAt(x, z)) < SHORE) at = "corniche";
    return { place: at ?? "street", winter, ...(unsure && !at ? { unsure } : {}) };
  };
}
