/**
 * Who keeps a diwaniya in real-size Kuwait, on which evenings, and in what sort of room. No three.js and nothing
 * looked up: the worker that draws the houses and furnishes the rooms (blocks/draw.ts, interiors/furnish.ts), the
 * cars left along the walls (blocks/life.ts, life/parked.ts) and the game (game/diwaniya) all work it out alike from
 * one number, a house's own `keeps`, which is written down with its doors (blocks/draw.ts HOME.keeps). So a house has
 * the same diwaniya for good, whoever asks and however often its tile comes and goes.
 *
 * Every house that built a room for it with a street door of its own (a "diwaniya" in the files) keeps one, and of
 * the other villas about one in twenty, in the majlis off the hall: the older districts, whose outlines are the
 * map's own, have few of the first. Most keep to evenings of their own in the week, Thursday the fullest; a few
 * are open every night. Now and then it's the women's.
 */
import { rng } from "../blocks/mesh";

/** the sorts of room there are, the walls and the furniture going by it (interiors/gatherings.ts) */
export const SORTS = ["sadu", "grand", "young", "books", "sea", "hunt", "oud", "club", "elders", "tent"] as const;
export type Sort = (typeof SORTS)[number];

/** a house's sort by the number none of its neighbours has (0 … 23): two near one another aren't of a sort, or are far down the list from one another */
const TURN: readonly Sort[] = ["sadu", "grand", "young", "sea", "books", "elders", "club", "hunt", "grand", "oud", "sadu", "young", "elders", "books", "grand", "sea", "sadu", "club", "hunt", "young", "oud", "elders", "books", "sea"];

/** a villa in this many keeps one in its own majlis (of a thousand); and one of those in so many is the women's */
const VILLAS = 46, WOMEN = 6;

/** the number a house's diwaniya goes by: its own luck, whose it is, its sort (24 bits: whole in a float) */
export function keepsFrom(seed: number, nth: number, own: boolean, area: number): number {
  let h = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h = (h ^ (h >>> 15)) >>> 0;
  if (!own && h % 1000 >= VILLAS) return 0;
  const luck = (Math.imul(h, 0x9e3779b1) >>> 13) & 0x7ffff, women = !own && luck % WOMEN === 0;
  let sort = TURN[nth % TURN.length]!;
  // (a chandelier and a ring of sofas want room; the women's isn't the hunters' or the football team's)
  if (area < 26 && sort === "grand") sort = "elders";
  if (women && (sort === "hunt" || sort === "club" || sort === "young" || sort === "elders")) sort = luck & 64 ? "grand" : "books";
  return (luck << 5) | (women ? 16 : 0) | SORTS.indexOf(sort);
}
/** would this villa have one at all? (before anybody goes to the trouble of laying its rooms out) */
export const mayKeep = (seed: number, nth: number): boolean => keepsFrom(seed, nth, false, 99) > 0;

export interface Keeper {
  keeps: number;
  /** a number for everything else about it */
  seed: number;
  sort: Sort;
  women: boolean;
  /** which evenings of the week (bit 0 Sunday … 6 Saturday) */
  nights: number;
  /** from when till when, in hours (past 24: after midnight) */
  from: number;
  to: number;
  /** how many come on a good evening, the host among them */
  guests: number;
}

const known = new Map<number, Keeper>();
/** All about a house's diwaniya, from its number (null: it keeps none). */
export function keeperOf(keeps: number): Keeper | null {
  if (!(keeps > 0)) return null;
  let k = known.get(keeps);
  if (!k) {
    const seed = keeps >>> 5, r = rng(seed * 31 + 7), sort = SORTS[keeps & 15] ?? "sadu", women = (keeps & 16) !== 0;
    for (let q = 0; q < 3; q++) r();
    const nights = nightsOf(r, sort), young = sort === "young" || sort === "club";
    // (from after Isha: the old men's early and home by eleven, the young ones' late)
    const from = 19.5 + r() * (young ? 1.1 : 0.7), to = women ? 22.4 + r() * 0.9 : sort === "elders" ? 22.5 + r() * 0.8 : young ? 23.9 + r() * 0.6 : 23 + r() * 1.2;
    if (known.size > 4000) known.clear();
    known.set(keeps, k = { keeps, seed, sort, women, nights, from, to: Math.min(24.5, to), guests: 5 + Math.floor(r() * (sort === "grand" || sort === "sadu" ? 9 : 7)) });
  }
  return k;
}

/** Sunday … Saturday: how likely an evening is somebody's own */
const LIKED = [1.2, 1.1, 1.3, 1.3, 2.6, 2.1, 1.9];
function nightsOf(r: () => number, sort: Sort): number {
  const q = r();
  if (q < (sort === "young" ? 0.34 : 0.22)) return 127;
  if (q < 0.38) return 0b1110000;
  let mask = 0;
  for (let n = 1 + Math.floor(r() * 3); n > 0; n--) {
    let t = r() * LIKED.reduce((a, b) => a + b, 0);
    for (let d = 0; d < 7; d++) if ((t -= LIKED[d]!) <= 0) { mask |= 1 << d; break; }
  }
  return mask || 16;
}

/** the day of the week it is (0 Sunday … 6 Saturday), as the game's clock has it (game/services/clock.ts says so each frame): the one thing about tonight that everybody here goes by */
export const TODAY = { weekday: 0 };

/** which evening an hour belongs to: after midnight it's still last night's */
export function eveningOf(weekday: number, hour: number): { day: number; hour: number } {
  const h = ((hour % 24) + 24) % 24;
  return h < 5 ? { day: (weekday + 6) % 7, hour: h + 24 } : { day: weekday, hour: h };
}
export const keepsNight = (nights: number, day: number): boolean => ((nights >> day) & 1) === 1;

/** how full it is at an hour of a day: 0 shut … 1 everybody's there (they come over the first three quarters of an hour, and go in the last) */
export function fullness(k: Pick<Keeper, "nights" | "from" | "to">, weekday: number, hour: number): number {
  const e = eveningOf(weekday, hour);
  if (!keepsNight(k.nights, e.day) || e.hour < k.from || e.hour > k.to) return 0;
  return Math.max(0.12, Math.min(1, 0.12 + (e.hour - k.from) / 0.75, 0.12 + (k.to - e.hour) / 0.75));
}
