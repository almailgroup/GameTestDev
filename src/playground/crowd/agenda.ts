import { activityWeight, curve, type P2 } from "../../world/life/rhythm";
import { isRamadan, ramadanWants } from "../../world/life/season";
import type { Hangout, What } from "../../world/kuwait/metro/hangouts";

/**
 * What people go out for, and when: how much each sort of place draws each sort of person at an
 * hour. Kuwait's day: offices and schools fill from seven and empty at two; the shops open through
 * the morning, shut in the heat, and are busiest after dark; the cafés and the Corniche are full late;
 * the baqala and the co-op do a trade all day; the mosques fill at each of the five prayers
 * (world/life/prayer.ts). Pure sums: the director (CityLife.ts) picks with them, the tests check them.
 */

/** Who's asking: how they are (Crowd's Persona), and whether they're a woman, and getting on. */
export interface Who {
  kind: "stroller" | "commuter" | "loiterer" | "jogger" | "nervous";
  woman: boolean;
  elder: boolean;
  /** not dressed for a mosque (them, or somebody with them) */
  immodest?: boolean;
}

/** how much each place is wanted through the day */
const DAY: Record<Exclude<What, "mosque" | "souq" | "corniche">, P2[]> = {
  shop: [[0, 0.3], [1, 0.05], [8, 0.1], [9.5, 0.7], [12, 0.8], [13, 0.3], [16, 0.4], [17, 1.1], [21, 1.4], [23, 0.7], [24, 0.3]],
  baqala: [[0, 0.7], [2, 0.3], [5, 0.3], [7, 1], [12, 0.8], [15, 0.7], [18, 1.1], [23, 1], [24, 0.7]],
  coop: [[0, 0.1], [7, 0.1], [9, 1], [12.5, 0.9], [15, 0.6], [17, 1.3], [21, 1.4], [23, 0.4], [24, 0.1]],
  mall: [[0, 0.2], [1, 0], [9, 0], [10.5, 0.8], [14, 1], [17, 1.3], [21, 1.7], [23, 0.7], [24, 0.2]],
  cafe: [[0, 1.1], [2, 0.3], [5, 0.15], [7, 1], [10, 0.9], [13, 0.5], [16, 0.8], [18, 1.4], [23, 1.6], [24, 1.1]],
  eat: [[0, 0.8], [2, 0.2], [6, 0.2], [8, 0.6], [11, 0.4], [13, 1.2], [15, 0.8], [17, 0.6], [20, 1.6], [23, 1.3], [24, 0.8]],
  work: [[0, 0.03], [6, 0.2], [7, 2.2], [9, 1.8], [10, 0.6], [13, 0.4], [16, 0.6], [17.5, 0.7], [19, 0.2], [24, 0.03]],
  school: [[0, 0], [6, 0], [6.7, 1.6], [7.6, 1.2], [8.3, 0.1], [12.6, 0.3], [13.4, 0.9], [14.2, 0.2], [15, 0], [24, 0]],
  clinic: [[0, 0.15], [7, 0.2], [9, 0.7], [13, 0.5], [17, 0.6], [21, 0.4], [24, 0.15]],
  bus: [[0, 0.2], [4, 0.1], [6, 1.2], [8.5, 1.2], [10, 0.6], [13, 1], [15, 1.1], [18, 1.1], [21, 0.7], [24, 0.2]],
  park: [[0, 0.4], [2, 0], [5, 0.3], [7, 0.8], [10, 0.4], [12, 0.15], [15.5, 0.2], [17, 1.2], [21, 1.5], [23, 0.9], [24, 0.4]],
  home: [[0, 1.8], [3, 2], [6, 0.5], [9, 0.45], [12, 0.9], [14.5, 1.5], [16, 0.7], [18, 0.5], [21, 0.7], [23, 1.3], [24, 1.8]],
};
/** what each sort of person has more, or less, use for */
const KIND: Record<Who["kind"], Partial<Record<What, number>>> = {
  stroller: { shop: 1.2, mall: 1.2, souq: 1.4, park: 1.3, corniche: 1.4, work: 0.3, bus: 0.6 },
  commuter: { work: 2.4, bus: 2, eat: 1.1, shop: 0.5, mall: 0.5, park: 0.2, corniche: 0.2, souq: 0.5, baqala: 1.1 },
  loiterer: { cafe: 1.8, baqala: 1.4, park: 1.2, corniche: 1.1, work: 0.2, souq: 1.2 },
  jogger: { corniche: 3, park: 2.6, shop: 0.1, mall: 0.05, work: 0.1, cafe: 0.4, souq: 0.05, eat: 0.2, bus: 0.05, coop: 0.2, clinic: 0.05 },
  nervous: { home: 1.4, coop: 1.2, shop: 0.9 },
};

/** What somebody would go to a place for, from what it is (null: only to stand and talk). */
export function whatOf(h: Pick<Hangout, "kind" | "what" | "does" | "cup">): What | null {
  if (h.what) return h.what;
  if (h.does) return h.does === "cafe" ? "cafe" : h.does === "souq" ? "souq" : "corniche";
  switch (h.kind) {
    case "wait": return "bus";
    case "stroll": return "park";
    case "queue": return "eat";
    case "browse": return "shop";
    case "sit": return h.cup ? "cafe" : "park";
    case "enter": return "shop";
    default: return null;
  }
}

/**
 * How much `who` wants to go somewhere for `what` at an hour (0: not at all; 1 is ordinary). `heat`:
 * how hot the day is (0 … 1: fewer out for the pleasure of it at midday); `pull`: how much the next
 * prayer is calling (prayer.ts `prayerPull().go`): most of the men near a mosque then, some women.
 */
export function wants(what: What | null, who: Who, hour: number, heat = 1, pull = 0): number {
  if (what === "mosque") return who.immodest ? 0 : pull * (who.woman ? 0.8 : who.kind === "jogger" ? 1.5 : who.elder ? 9 : 6.5);
  // (while the call's out, less of everything else)
  const calm = 1 - pull * (who.woman ? 0.15 : 0.45);
  const base = what === null ? 0.5 * activityWeight("promenade", hour, heat) + 0.25
    : what === "souq" ? activityWeight("souq", hour, heat) : what === "corniche" ? activityWeight("promenade", hour, heat) : isRamadan() ? ramadanWants(what, hour, curve(DAY[what], hour)) : curve(DAY[what], hour);
  const noon = heat > 0 && hour > 11 && hour < 15.5 && (what === "park" || what === "corniche" || what === null) ? 1 - 0.7 * heat : 1;
  const elder = who.elder ? (what === "work" || what === "school" ? 0.1 : what === "mall" ? 0.6 : what === "park" || what === "cafe" ? 1.4 : 1) : 1;
  return Math.max(0, base) * (what ? KIND[who.kind][what] ?? 1 : 1) * calm * noon * elder;
}

/** the small shops: many a man who keeps one goes to pray himself */
const SMALL = new Set<What | null>(["shop", "baqala", "souq"]);
/** Has a small shop nobody going in just now, its keeper at his prayers? Some do each time, not always the same ones: `seed` the shop's own, `prayer` which one it is (0 … 4). */
export function atPrayer(what: What | null, seed: number, prayer: number, pull: { go: number; pray: boolean }): boolean {
  if (!SMALL.has(what) || (pull.go < 0.95 && !pull.pray)) return false;
  const x = Math.sin((seed + prayer * 17.3) * 12.9898) * 43758.5453;
  return x - Math.floor(x) < 0.45;
}

/** How long somebody's in there (or at it), s: a word at the baqala is quick, a film at the mall isn't (nor do you wait to see). */
export function staysFor(what: What | null, rnd: () => number): number {
  const [a, b] = what === "baqala" ? [8, 22] : what === "shop" ? [12, 40] : what === "home" ? [25, 90] : what === "cafe" || what === "eat" ? [15, 45] : what === "coop" ? [20, 55] : what === "mosque" ? [6, 14] : [25, 80];
  return a + rnd() * (b - a);
}

/** What somebody comes out of there with, now and then. */
export function carries(what: What | null, rnd: () => number): "bag" | "coffee" | null {
  const r = rnd();
  if (what === "shop" || what === "mall" || what === "souq") return r < 0.55 ? "bag" : null;
  if (what === "coop") return r < 0.85 ? "bag" : null;
  if (what === "baqala") return r < 0.6 ? "bag" : null;
  if (what === "cafe") return r < 0.7 ? "coffee" : null;
  if (what === "eat") return r < 0.4 ? "bag" : r < 0.55 ? "coffee" : null;
  return null;
}

/** How likely somebody setting out has company at an hour (more in the evening), and of how many altogether. */
export function company(who: Who, hour: number, rnd: () => number): number {
  if (who.kind === "commuter" || who.kind === "jogger") return rnd() < 0.08 ? 2 : 1;
  const p = curve([[0, 0.45], [3, 0.1], [7, 0.12], [12, 0.2], [16, 0.3], [18, 0.5], [23, 0.55], [24, 0.45]], hour) * (who.kind === "nervous" ? 0.6 : 1);
  if (rnd() >= p) return 1;
  const r = rnd();
  return r < 0.62 ? 2 : r < 0.9 ? 3 : 4;
}
