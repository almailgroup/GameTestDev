import { withCoasts } from "../../../../world/real/mapBeyond";
import type { Ground, MapName } from "../../kit/index";
import { both } from "../../kit/words";

/**
 * The country as the phone's maps show it: the coast, the parks and farms, the main roads by their
 * class, and close in every street. The game gives what it's drawn from (its own map's data); each
 * tile of it is drawn once (kit/map.ts), so a map that's only looked at costs nothing.
 * © OpenStreetMap contributors: the maps app says so.
 */
export interface Country {
  /** rings, x and z in turn */
  land: readonly (readonly number[])[]; holes?: readonly (readonly number[])[]; parks?: readonly (readonly number[])[]; farms?: readonly (readonly number[])[];
  roads: readonly { cls: string; pts: readonly (readonly [number, number])[] }[];
  /** the places' names, the most important first (tier 0 a governorate … 5 a landmark) */
  names: readonly { en: string; ar: string; x: number; z: number; tier: number; kind: string }[];
  /** the speed cameras about there */
  cameras?: (x: number, z: number, r: number) => readonly { x: number; z: number }[];
}
/** the streets in a box, each as a line (x and z in turn): the services' own, once they've been fetched */
export type Streets = (x0: number, z0: number, x1: number, z1: number, each: (line: readonly number[], small: boolean) => void) => void;

/** (light, night) */
const SEA = ["#b5dcee", "#14283a"], LAND = ["#f4f1ea", "#22262d"], PARK = ["#cde8c4", "#24392e"], FARM = ["#e2ebcd", "#28332a"], STREET = ["#ffffff", "#353b45"], EDGE = ["#ddd6c9", "#191c21"];
/** each class of road: how wide it is, m; no thinner than, px of a tile; till how many metres a tile it's drawn; its colours */
const ROADS: Record<string, [m: number, px: number, upTo: number, light: string, night: string]> = {
  tertiary: [10, 2, 9000, "#ffffff", "#3b424d"], secondary: [13, 2.4, 33000, "#ffffff", "#434b57"], primary_link: [8, 2, 9000, "#fbe3a1", "#5c5439"], primary: [16, 2.6, 140000, "#fbe3a1", "#5c5439"],
  trunk_link: [9, 2, 17000, "#f8cf7b", "#6d5f38"], trunk: [22, 3.2, 1e9, "#f8cf7b", "#6d5f38"], motorway_link: [9, 2, 17000, "#f5b866", "#7c6438"], motorway: [28, 3.8, 1e9, "#f5b866", "#7c6438"],
};
const ORDER = Object.keys(ROADS);

interface Shape { p: readonly number[]; x0: number; z0: number; x1: number; z1: number }
const shape = (p: readonly number[]): Shape => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { const x = p[i]!, z = p[i + 1]!; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return { p, x0, z0, x1, z1 };
};

export function groundOf(c: Country, streets?: () => Streets | null): Ground {
  let made: { land: Shape[]; holes: Shape[]; parks: Shape[]; farms: Shape[]; roads: Map<string, Shape[]> } | null = null;
  const make = function* (): Generator<undefined, NonNullable<typeof made>> {
    const all = (r?: readonly (readonly number[])[]) => (r ?? []).map(shape), roads = new Map<string, Shape[]>(ORDER.map(k => [k, []]));
    let n = 0;
    for (const r of c.roads) if (r.pts.length > 1) { roads.get(r.cls)?.push(shape(r.pts.flat())); if (++n % 60 === 0) yield; }
    const land = all(withCoasts(c.land)); yield;
    return { land, holes: all(c.holes), parks: all(c.parks), farms: all(c.farms), roads };
  };
  // (in short pieces, so that no frame waits for a whole tile: kit/map.ts)
  return function* (g, x0, z0, x1, z1, px, dark) {
    const m = (made ??= yield* make()), size = x1 - x0, k = px / size, d = dark ? 1 : 0, by = 40 / k;
    const seen = (s: Shape) => s.x1 > x0 - by && s.x0 < x1 + by && s.z1 > z0 - by && s.z0 < z1 + by;
    /** a line in the tile's own pixels, without the points too near each other to be told apart */
    const trace = (p: readonly number[], least: number) => {
      let a = (p[0]! - x0) * k, b = (p[1]! - z0) * k;
      g.moveTo(a, b);
      for (let i = 2; i < p.length; i += 2) { const x = (p[i]! - x0) * k, y = (p[i + 1]! - z0) * k; if (i < p.length - 2 && Math.abs(x - a) + Math.abs(y - b) < least) continue; g.lineTo(x, y); a = x; b = y; }
    };
    const fill = function* (list: Shape[], ink: string, least = 0) {
      g.fillStyle = ink; g.beginPath();
      let n = 0;
      for (const s of list) if (seen(s) && (s.x1 - s.x0) * k >= least) { trace(s.p, 0.7); g.closePath(); if (++n % 12 === 0) yield; }
      g.fill(); yield;
    };
    g.fillStyle = SEA[d]!; g.fillRect(0, 0, px, px);
    yield* fill(m.land, LAND[d]!); yield* fill(m.holes, SEA[d]!); yield* fill(m.farms, FARM[d]!, 3); yield* fill(m.parks, PARK[d]!, 3);
    g.lineJoin = g.lineCap = "round";
    // (close in: every street, under the bigger ones)
    const all = size <= 4200 ? streets?.() : null;
    if (all) for (const small of [true, false]) {
      const w = Math.max(small ? 1.3 : 2, (small ? 7 : 10) * k);
      g.beginPath();
      all(x0 - by, z0 - by, x1 + by, z1 + by, (line, s) => { if (s === small) trace(line, 1); });
      if (w > 3) { g.strokeStyle = EDGE[d]!; g.lineWidth = w + 2; g.stroke(); }
      g.strokeStyle = STREET[d]!; g.lineWidth = w; g.stroke(); yield;
    }
    const shown = ORDER.filter(n => size <= ROADS[n]![2]).map(n => ({ n, list: m.roads.get(n)!.filter(seen) })).filter(o => o.list.length);
    for (const edge of [true, false]) for (const { n, list } of shown) {
      const [wide, least, , light, night] = ROADS[n]!, w = Math.max(least * (size > 40000 ? 0.7 : 1), wide * k);
      if (edge && w < 2.4) continue;
      g.beginPath();
      let i = 0;
      for (const s of list) { trace(s.p, 1.2); if (++i % 40 === 0) yield; }
      g.strokeStyle = edge ? EDGE[d]! : dark ? night : light; g.lineWidth = edge ? w + 2 : w;
      g.stroke(); yield;
    }
  };
}

/** from how near a place's name is there, metres across the screen, by its tier */
const FROM = [0, 130_000, 60_000, 14_000, 5_000, 0] as const;
export function namesOf(c: Country): MapName[] {
  const out: MapName[] = [{ x: 52000, z: 13000, text: both("Persian Gulf", "الخليج الفارسي"), far: 1e9, near: 14_000, sea: true }, { x: -24000, z: 26000, text: both("Kuwait", "الكويت"), far: 1e9, near: 130_000 }];
  // (two neighbourhoods down the coast are called after the gulf by another name than the map's: not written)
  for (const n of c.names) { if (/arabian gulf/i.test(n.en)) continue; const far = FROM[n.tier] ?? 0; if (far && (n.en || n.ar) && n.kind !== "landmark") out.push({ x: n.x, z: n.z, text: both(n.en || n.ar, n.ar || n.en), far }); }
  return out;
}
