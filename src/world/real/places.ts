/**
 * Real-size Kuwait's place names: the governorates, the cities, the towns, the suburbs and areas,
 * the islands and the landmarks, as the floating names in hover mode (playground/ui/FlyLabels.ts)
 * and the map screen's names show them, as on a web map: the bigger places from further and higher
 * up, the smaller ones only closer in, and none over a more important one.
 *
 * The names are OpenStreetMap's (© OpenStreetMap contributors, ODbL 1.0), from map.json
 * (tools/kuwait/build_map.py): `name:en` and `name:ar` where they're tagged, else `name` in
 * whichever of the two scripts it's written in. Nothing is made up: a place with only an Arabic
 * name shows just that. Pure data and arithmetic (no DOM, no three.js): the tests read it.
 */
import { BASE } from "./military/base/layout";
import { RANGE } from "./military/range";
import { footCentre, type Site, type SiteKind } from "./sites";

/** one place as map.json has it: [place=*, name, name:en, name:ar, population, x, z, size] (size: half its bounds' diagonal, m; 0 for a node) */
export type RawPlace = [kind: string, name: string, en: string, ar: string, pop: number, x: number, z: number, size: number];

export interface MapData {
  places: RawPlace[];
  /** the land as rings (flat x, z, …): the mainland closed far inland, the islands */
  land: number[][];
  /** lakes and lagoons in them */
  holes: number[][];
  /** the parks, gardens and woods big enough to see, and the farms' fields: rings (flat x, z, …) */
  parks?: number[][];
  farms?: number[][];
}

/**
 * How important a name is (the lower, the more): 0 a governorate, 1 a city, 2 a town (a big
 * suburb, a big island), 3 a suburb or village, 4 a neighbourhood or locality, 5 a landmark.
 */
export type Tier = 0 | 1 | 2 | 3 | 4 | 5;

export interface PlaceName {
  /** the English name ("" if OSM has none) */
  en: string;
  /** the Arabic name ("" if OSM has none, or it's the same as the English) */
  ar: string;
  x: number;
  z: number;
  tier: Tier;
  /** OSM's place=*, or "landmark" */
  kind: string;
  pop: number;
  /** a landmark's colour (its kind's, as on the maps) */
  dot?: string;
  /** how tall it stands, m (the landmarks': the name floats over its top) */
  height?: number;
}

const ARABIC = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;
const LATIN = /[A-Za-z]/;
export const isArabic = (s: string): boolean => ARABIC.test(s);

/**
 * A place's English and Arabic names from its tags: `name:en` and `name:ar`, else `name` in
 * whichever script it's in (a `name:en` written in Arabic, as some are, counts as Arabic). Null if
 * there's neither.
 */
export function placeNames(name: string, en: string, ar: string): { en: string; ar: string } | null {
  const latin = [en, name].find(s => s && LATIN.test(s) && !isArabic(s) && s !== "NA") ?? "";
  const arabic = [ar, name, en].find(s => s && isArabic(s)) ?? "";
  if (!latin && !arabic) return null;
  return { en: latin.trim(), ar: arabic === latin ? "" : arabic.trim() };
}

/** the tier of an OSM place (null: not shown) */
export function tierOf(kind: string, size: number, pop: number, node: boolean): Tier | null {
  switch (kind) {
    case "state": return 0;
    // (a way or relation tagged city here is mostly a suburb's outline: a city only as a node)
    case "city": return node ? 1 : size > 2500 ? 2 : 3;
    case "town": return 2;
    case "suburb": return pop >= 100000 || size > 4000 ? 2 : 3;
    case "village": case "region": return 3;
    case "island": case "islet": return size >= 4000 ? 2 : size >= 500 || node ? 3 : 4;
    case "neighbourhood": case "quarter": case "hamlet": case "locality": case "field": return 4;
    default: return null;
  }
}

/** a name as compared for the same place twice (case, "al", hyphens and spaces aside) */
export function nameKey(s: string): string {
  return s.toLowerCase().replace(/\b(al|el|ad|an|ar|as|ash|az)[- ]/g, "").replace(/\b(island|city|governorate)\b/g, "").replace(/[^a-z0-9\u0600-\u06ff]+/g, "");
}

export interface PlaceOptions {
  /** over a border: only the cities and towns there are named */
  abroadAt?: (x: number, z: number) => boolean;
}

/**
 * The place names to show, from map.json's places: named, tiered, abroad only the cities and
 * towns, and each place once (OSM has some twice over, as a node and an outline, or an island in
 * pieces: the most important kept, a node's spot before an outline's middle, the biggest piece).
 */
export function buildPlaceNames(raw: readonly RawPlace[], o: PlaceOptions = {}): PlaceName[] {
  const cands: (PlaceName & { size: number; node: boolean; key: string })[] = [];
  for (const [kind, name, en0, ar0, pop, x, z, size] of raw) {
    const names = placeNames(name, en0, ar0);
    if (!names) continue;
    const node = size === 0;
    const tier = tierOf(kind, size, pop, node);
    if (tier === null) continue;
    if (o.abroadAt?.(x, z) && (tier === 0 || tier > 2)) continue;
    // (the sea has one name on this map, the Persian Gulf: two districts of Al Khafji called after it by another aren't shown)
    if (/arabian\s+gulf/i.test(en0 ?? "") || /الخليج\s+العربي/.test(name)) continue;
    // (the numbered parts of an area, "Mitla - Area 4 (N4) 3", "Khaldiya 1": not names of their own)
    if (tier === 4 && /[0-9\u0660-\u0669]/.test(names.en + names.ar)) continue;
    let { en } = names;
    if (kind === "state" && en && !/governorate/i.test(en)) en = `${en} Governorate`;
    cands.push({ en, ar: names.ar, x, z, tier, kind, pop, size, node, key: nameKey(names.en || names.ar) });
  }
  // the better first: the more important, a node, the bigger
  cands.sort((a, b) => a.tier - b.tier || Number(b.node) - Number(a.node) || b.size - a.size || b.pop - a.pop);
  const kept: typeof cands = [];
  for (const c of cands) {
    const twin = kept.find(k => k.key === c.key && Math.hypot(k.x - c.x, k.z - c.z) < (c.kind === "island" || c.kind === "islet" ? 40000 : 8000));
    if (twin) { if (!twin.ar && c.ar) twin.ar = c.ar; if (!twin.en && c.en) twin.en = c.en; continue; }
    kept.push(c);
  }
  return kept.map(({ size: _s, node: _n, key: _k, ...p }) => p);
}

/** the kinds of site named as landmarks (not the desert camps, the pens or the border posts) */
const LANDMARK_KINDS: ReadonlySet<SiteKind> = new Set(["tower", "landmark", "heritage", "park", "sport", "coast", "island", "oil"]);

/** the landmarks' names (the sites'), less any a place's name already covers */
export function landmarkNames(sites: readonly Site[], colour: Record<SiteKind, string>, places: readonly PlaceName[] = []): PlaceName[] {
  const out: PlaceName[] = [];
  for (const s of sites) {
    if (!LANDMARK_KINDS.has(s.kind) || s.listed === false || /\d$/.test(s.name)) continue;
    const [x, z] = footCentre(s), key = nameKey(s.name);
    if (places.some(p => nameKey(p.en) === key && Math.hypot(p.x - x, p.z - z) < 3000)) continue;
    // (the air base and the firing range, alone in the desert: named from as far off as a town, and in both languages)
    const ar = s.id === "airbase" ? BASE.nameAr : s.id === RANGE.id ? RANGE.nameAr : "";
    out.push({ en: s.name, ar, x, z, tier: ar ? 2 : 5, kind: "landmark", pop: 0, dot: colour[s.kind], height: s.height });
  }
  return out;
}

const ss = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

/**
 * How far off a tier's names show in hover mode, m along the ground, at a height over the ground
 * (`alt`, m): the cities from anywhere, the towns and the suburbs further the higher you are, the
 * areas and the landmarks only lower down, the governorates only from high up; a landmark the
 * further the taller it stands (`height`, m: the skyline's towers from across the city). 0: not at
 * this height.
 */
export function flyReach(tier: Tier, alt: number, height = 0): number {
  switch (tier) {
    case 0: return alt < 700 ? 0 : 90000;
    case 1: return 70000;
    case 2: return 5000 + alt * 12;
    case 3: return 2600 + alt * 4.5;
    case 4: return alt > 900 ? 0 : 1300 + alt * 2.2;
    case 5: return alt > 1300 ? 0 : 1100 + alt * 2.4 + Math.max(0, height) * 9;
  }
}

/** how much of a name shows in hover mode (0 to 1): faded towards the edge of its reach and its height's limits */
export function flyAlpha(tier: Tier, dist: number, alt: number, height = 0): number {
  const r = flyReach(tier, alt, height);
  if (r <= 0) return 0;
  let a = 1 - ss(r * 0.72, r, dist);
  if (tier === 0) a *= ss(700, 1100, alt);
  else if (tier === 4) a *= 1 - ss(650, 900, alt);
  else if (tier === 5) a *= 1 - ss(1000, 1300, alt);
  return a;
}

/** whether a tier's names show on the map screen at `scale` metres a pixel (zoomed in, the smaller places come in) */
export function mapShows(tier: Tier, scale: number): boolean {
  switch (tier) {
    case 0: return scale >= 45;
    case 1: return true;
    case 2: return scale <= 110;
    case 3: return scale <= 32;
    case 4: return scale <= 9;
    case 5: return scale <= 14;
  }
}

/** how far round its mark a place of each tier goes, m (a governorate's and a landmark's names aren't asked) */
const ROUND: Partial<Record<Tier, number>> = { 1: 1500, 2: 3500, 3: 3000, 4: 900 };

/** The area a point's in, by its English name: the place whose mark is nearest for its size; out of them all, the nearest town with "near"; "" far from anywhere. */
export function areaName(names: readonly PlaceName[], x: number, z: number): string {
  const { in: best, town } = areaAt(names, x, z);
  return best?.en || (town && `Near ${town}`);
}

/** The area a point's in (null: in none of them), and the nearest town's name. */
export function areaAt(names: readonly PlaceName[], x: number, z: number): { in: PlaceName | null; town: string } {
  let best: PlaceName | null = null, at = 1, town = "", far = 25000;
  for (const n of names) {
    const r = n.en && ROUND[n.tier];
    if (!r) continue;
    const d = Math.hypot(n.x - x, n.z - z);
    if (d / r < at) { at = d / r; best = n; }
    if (n.tier < 4 && d < far) { far = d; town = n.en; }
  }
  return { in: best, town };
}

/** a name's box on the screen, pixels (x0, y0) to (x1, y1) */
export interface LabelBox { x0: number; y0: number; x1: number; y1: number }

/**
 * Which names to draw: each box in turn (most important first) is kept if it overlaps none
 * already kept (`pad` pixels apart), up to `max`; also kept clear of `taken` (marks already drawn).
 * Returns the indices kept, in order.
 */
export function declutter(boxes: readonly LabelBox[], pad = 4, max = Infinity, taken: readonly LabelBox[] = []): number[] {
  // (a grid of 96 px cells: each box looks only at the boxes in the cells it covers)
  const C = 96, grid = new Map<number, LabelBox[]>();
  const cells = (b: LabelBox, f: (k: number) => boolean | void) => {
    for (let i = Math.floor((b.x0 - pad) / C); i <= Math.floor((b.x1 + pad) / C); i++)
      for (let j = Math.floor((b.y0 - pad) / C); j <= Math.floor((b.y1 + pad) / C); j++) if (f(i * 65536 + j) === true) return true;
    return false;
  };
  const add = (b: LabelBox) => cells(b, k => { let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(b); });
  const hits = (b: LabelBox) => cells(b, k => grid.get(k)?.some(o => b.x0 - pad < o.x1 && b.x1 + pad > o.x0 && b.y0 - pad < o.y1 && b.y1 + pad > o.y0));
  taken.forEach(add);
  const out: number[] = [];
  for (let i = 0; i < boxes.length && out.length < max; i++) {
    const b = boxes[i]!;
    if (hits(b)) continue;
    add(b);
    out.push(i);
  }
  return out;
}

/** map.json (null: not built) */
export async function loadMapData(base = `${import.meta.env?.BASE_URL ?? "/"}assets/real/`): Promise<MapData | null> {
  try {
    const r = await fetch(`${base}map.json`);
    return r.ok ? (await r.json()) as MapData : null;
  } catch {
    return null;
  }
}
