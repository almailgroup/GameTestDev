import { BUILD_STEP, type Laid } from "./laid";

/**
 * How the men of the Gulf dress their heads, and the robe that goes with it: Kuwait, Saudi Arabia, Qatar, the Emirates,
 * Bahrain and Oman each have a way of their own, and within it every man his. A man is from one country first; his robe,
 * his cloth, his cord and how he lays it are all from there, never a bit of each.
 *
 * Kuwait: centred over the forehead with a soft point, a plain heavy cord, a collar with one button. Saudi Arabia: a
 * sharper crease, ends thrown back or folded up over the cord, red checks as often as white, a stiff turned-down collar
 * and cuffs with links. Qatar: starched, its sides pressed out like a cobra's hood, two long cords down the back from the
 * agal. The Emirates: white or pale, under a plain cord or wound as a turban without one; a robe without a collar, a long
 * tassel at the neck. Bahrain: near to Kuwait's and Saudi Arabia's, softer. Oman: never a cord: a worked turban, or the
 * embroidered cap alone; a robe without a collar, a short tassel to one side of the neck.
 *
 * (General knowledge of the countries, not a count. A black check is worn in the Levant far more than here: hardly ever.)
 */
export const COUNTRIES = ["kuwait", "saudi", "qatar", "uae", "bahrain", "oman"] as const;
export type Country = (typeof COUNTRIES)[number];

/** the ways it's worn (the kit's pieces, and how they're laid) */
export const HEADWAYS = ["front", "soft", "sharp", "flat", "back", "side", "over", "up", "cross", "wrap", "cobra", "loose", "turban", "cap"] as const;
export type Headway = (typeof HEADWAYS)[number];

type Range = readonly [number, number];
/** the piece (the last is in every kit there's been), and what's particular about how it's laid */
const WORN: Record<Headway, { piece: string; peak?: Range; pinch?: Range; hood?: Range; brow?: Range; loose?: boolean }> = {
  // both ends in front, evenly
  front: { piece: "ghutra", peak: [0, 0.004] },
  // the same with a soft point pinched over the forehead
  soft: { piece: "ghutra", peak: [0.008, 0.013], pinch: [0.055, 0.07] },
  // pressed to a hard crease, ends behind
  sharp: { piece: "ghutra_peak|ghutra", peak: [0.004, 0.011], pinch: [0.03, 0.042] },
  // straight across the forehead, lower, ends behind
  flat: { piece: "ghutra_back|ghutra", brow: [0.004, 0.009] },
  back: { piece: "ghutra_back|ghutra", peak: [0.003, 0.008], pinch: [0.045, 0.06] },
  // one end in front, one behind
  side: { piece: "ghutra_side|ghutra_over|ghutra", peak: [0, 0.006] },
  // one end across the chest and over the other shoulder
  over: { piece: "ghutra_over|ghutra", peak: [0, 0.005] },
  // one end folded up over the cord; both, crossed on the crown
  up: { piece: "ghutra_up|ghutra_back|ghutra", peak: [0, 0.006] },
  cross: { piece: "ghutra_cross|ghutra_back|ghutra", peak: [0.002, 0.008] },
  // round the neck, against dust and cold
  wrap: { piece: "ghutra_wrap|ghutra_over|ghutra", brow: [0.001, 0.008] },
  // starched: a high point, the sides standing out
  cobra: { piece: "ghutra_peak|ghutra", peak: [0.002, 0.008], pinch: [0.035, 0.05], hood: [0.7, 1] },
  // laid on, no cord
  loose: { piece: "ghutra_side|ghutra", loose: true, brow: [-0.002, 0.005] },
  turban: { piece: "gahfiya_turban|ghutra_back|ghutra" },
  cap: { piece: "gahfiya" },
};
/** worn alike on the left and the right as made: the others are as often the other way round */
const EVEN = new Set<Headway>(["turban", "cap"]);

/** how many men of each country wear it which way */
const WAYS_OF: Record<Country, Partial<Record<Headway, number>>> = {
  kuwait: { front: 2.6, soft: 3, sharp: 1.2, flat: 0.8, back: 2.2, side: 1.6, over: 1.1, up: 1.1, cross: 0.7, wrap: 0.3, cobra: 0.2, loose: 0.35 },
  saudi: { front: 1.2, soft: 0.8, sharp: 2.8, flat: 0.8, back: 2, side: 1.2, over: 0.6, up: 1.8, cross: 1.8, wrap: 0.35, cobra: 0.9, loose: 0.2 },
  qatar: { cobra: 4.5, back: 1.6, sharp: 1.2, soft: 0.5, side: 0.5, cross: 0.5 },
  uae: { turban: 3.6, back: 1.8, soft: 1.4, flat: 1.4, front: 0.9, side: 0.7, loose: 0.7, up: 0.4 },
  bahrain: { front: 2.4, soft: 2, back: 1.8, side: 1.1, flat: 1.1, over: 0.6, up: 0.6, cross: 0.3, wrap: 0.2 },
  oman: { turban: 5, cap: 3.6 },
};
/** what's a young man's way, what an old man's: times this under thirty-two, from there, and from fifty-two */
const BY_AGE: Partial<Record<Headway, readonly [number, number, number]>> = {
  sharp: [1.7, 1, 0.3], cobra: [1.5, 1, 0.35], cross: [1.7, 0.9, 0.3], up: [1.4, 1, 0.5], back: [1.2, 1.1, 0.7],
  front: [0.6, 1, 1.5], soft: [0.9, 1.1, 1], flat: [0.6, 1, 1.7], over: [0.6, 1, 1.5], loose: [0.4, 0.8, 2.2], wrap: [0.8, 1, 1.4], side: [1.1, 1, 0.9],
};

/** how many are from each: Kuwaitis, and the Gulf's visitors and residents among them; and where visitors are more */
const FROM: Record<Country, number> = { kuwait: 80, saudi: 8, bahrain: 3.4, qatar: 3, uae: 3, oman: 2.6 };
const VISITORS: Partial<Record<string, number>> = { souq: 1.9, mall: 1.7, corniche: 1.4, homes: 0.5, offices: 0.6, works: 0.5, mosque: 0.8 };
/** at an airport or in a hotel */
const TRAVELLERS = 4;

/** a cloth: its colour, the other one and how that's laid out ("colour/second:pattern"), as dresses.ts writes them */
const VOILE = ["#ebeae7", "#e8e6e0", "#e9e8e6"], SELF = ["#ebeae6/#dcdad4:selfCheck", "#e8e6e0/#d9d5ca:selfCheck", "#ebeae7/#dad9d5:selfStripe", "#e6e2d6/#d8d2c3:selfStripe"];
const PALE = ["#e3dccb", "#ddd2bb", "#cfd8df", "#d3d4d2", "#dcd0c8", "#cfd6ca"];
const REDS = ["#98161e", "#a02026", "#8c141b", "#9a1b20", "#861820"], LAID_OUT = [[4, "shemagh"], [1.7, "shemaghBold"], [1.7, "shemaghBorder"], [1.4, "shemaghWorked"]] as const;
const WOOLS = ["#5e4634/#b99f6c", "#6b6d70/#c4beb0", "#272f45/#a59a7c", "#50543d/#b9ab7e", "#b19c7a/#5c4530", "#4c2527/#bfa06e", "#d6cbb3/#8a5732", "#3a3836/#a08a5e"];
const MASSARS = ["#e4dccb/#a24d2e", "#7a312b/#d6b566", "#3d516d/#dac99e", "#c48a40/#6a2f24", "#5f6b4b/#d9cba2", "#75466a/#dfc992", "#316866/#dfc88c", "#d9d3c6/#4b5d78", "#8c4a2c/#e2d3ac"];
const KUMMAS = ["#eae5d9/#a5632f", "#e6e2d8/#50708c", "#e9e6de/#7a8a5a", "#e4dac6/#7a2f2b", "#ece9e1/#b59a5a", "#d9cdb6/#5a4632"];
/** what an Emirati winds: white, pale, sand, or the red check */
const HAMDANIYA = ["#ebeae7", "#e8e6e0", "#e3dccb", "#cdb893", "#cfd8df", "#d3d4d2"];

/** robes without a collar, by country, in the heat and the cold; and the thread their neck is worked in */
const KANDURAS = { uae: { warm: ["#e9e8e5", "#e6e4de", "#e7e6e3", "#dcd3c0", "#cdd3d6", "#d9d0c2"], cold: ["#a08a6a", "#6d7175", "#4d4238", "#2c3342", "#d6cdb9"] }, oman: { warm: ["#e9e8e5", "#e7e6e3", "#d8d0bd", "#c5cdd8", "#cfc4d2", "#cfd3c2"], cold: ["#9a8a70", "#6f6a62", "#48506a", "#7a6a58", "#d8d0bd"] } } as const;
const THREAD = ["#a5632f", "#7a2f2b", "#50708c", "#8a7a4a", "#5a4632"];

/** what a man's head and robe come to */
export interface GulfDress {
  country: Country;
  way: Headway;
  /** the pieces, instead of the dress's own headcloth and cord */
  parts: string[];
  /** the headcloth ("#colour/#second:pattern") and how large the pattern repeats, m (less than 0: its edge is left in tufts) */
  head: string;
  size?: number;
  gear: string;
  /** a robe's colour, where the country's isn't the dress's own; the thread at its neck */
  robe?: string;
  trim?: string;
  laid: Laid;
}

const choose = <T>(r: () => number, list: readonly (readonly [number, T])[]): T => {
  let t = r() * list.reduce((a, [k]) => a + Math.max(0, k), 0);
  for (const [k, v] of list) { t -= Math.max(0, k); if (t < 0) return v; }
  return list[list.length - 1]![1];
};
const mix = (r: () => number, [a, b]: Range): number => a + r() * (b - a);
export const deeper = (hex: string): string => "#" + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.86).toString(16).padStart(2, "0")).join("");
const round = (v: number): number => Math.round(v / BUILD_STEP) * BUILD_STEP;

/** the shares of the countries at a place */
export function countriesAt(place: string, travellers = false): (readonly [number, Country])[] {
  const by = travellers ? TRAVELLERS : VISITORS[place] ?? 1;
  return COUNTRIES.map(c => [c === "kuwait" ? FROM[c] : FROM[c] * by, c] as const);
}

export interface GulfAsk {
  years: number;
  place: string;
  /** it's the cooler months; he's in one of his winter robes */
  winter: boolean;
  wintry: boolean;
  /** dust in the air: more men wrap up */
  dusty?: boolean;
  travellers?: boolean;
  /** the dress he's in: a red check or a wool rather than a white; only a cap */
  shemagh: boolean;
  cap: boolean;
  country?: Country;
  headway?: Headway;
}

/** a man's way of dressing his head, from a stream of numbers that is only his (it draws the same many, whatever comes out) */
export function gulfDress(r: () => number, o: GulfAsk): GulfDress {
  const drawn = choose(r, countriesAt(o.place, o.travellers)), country = o.country ?? drawn;
  const age = o.years < 32 ? 0 : o.years < 52 ? 1 : 2;
  const ways = Object.entries(WAYS_OF[country]).map(([w, k]) => [k * (BY_AGE[w as Headway]?.[age] ?? 1) * (o.dusty && w === "wrap" ? 14 : o.dusty && (w === "over" || w === "side") ? 1.5 : o.winter && w === "wrap" ? 2 : 1), w as Headway] as const);
  const free = choose(r, ways), way = o.headway ?? (o.cap ? "cap" : free), how = WORN[way];
  // ---- his own hand in it: the young crisp, the old easy
  const neat = Math.min(1, Math.max(0, 0.95 - (o.years - 18) / 70 + (r() - 0.5) * 0.5)), easy = 1 - neat;
  const a = r(), b = r(), c = r(), d = r(), e = r(), g = r(), h = r(), i = r(), j = r(), k = r(), l = r();
  const rnd = (v: number) => () => v;
  const laid: Laid = {};
  if (!EVEN.has(way)) {
    if (a < 0.5) laid.flip = true;
    if (how.peak) laid.peak = round(mix(rnd(b), how.peak));
    if (how.pinch) laid.pinch = round(mix(rnd(c), how.pinch));
    if (how.hood) laid.hood = Math.round(mix(rnd(d), how.hood) * 20) / 20;
    laid.brow = round(mix(rnd(e), how.brow ?? [-0.004, 0.003 + 0.004 * easy]));
    laid.uneven = Math.round((g - 0.5) * (0.08 + 0.30 * easy) * 100) / 100;
    laid.wide = Math.round((h - 0.5) * (0.10 + 0.14 * easy) * 100) / 100;
    if (how.loose) laid.loose = true;
  }
  const parts: string[] = [];
  let gear = "#1c1c1e";
  const corded = !how.loose && way !== "turban" && way !== "cap";
  if (corded) {
    // (thin and hard, usual, or an older man's heavy one; and how he has it on his head)
    const thick = country === "uae" ? 0.82 + 0.2 * i : country === "qatar" ? 1 + 0.25 * i : i < 0.22 ? 0.80 + 0.5 * i : i > (age === 2 ? 0.55 : 0.82) ? 1.22 + 0.25 * (1 - i) : 0.94 + 0.14 * i;
    laid.cord = [round((j - 0.5) * 0.009), Math.round((k - 0.45) * 0.06 * 100) / 100, Math.round((l - 0.5) * (0.03 + 0.05 * easy) * 100) / 100, Math.round(thick * 50) / 50];
    const tilt = r();
    parts.push(tilt < 0.14 + 0.1 * neat ? "agal_back|agal" : tilt > (age === 0 ? 0.86 : 0.94) ? "agal_askew|agal" : "agal");
    // (wound with gold thread: a grandfather's, for best)
    if (r() < (age === 2 && (country === "kuwait" || country === "saudi") ? 0.03 : 0.002)) gear = "#1c1c1e/#b8943c";
    if (country === "qatar") parts.push("agal_tail?agal_tail");
  } else { r(); r(); }
  parts.unshift(way === "cap" && country === "oman" ? "gahfiya_kumma|gahfiya" : how.piece);
  // ---- the cloth
  const s = r(), t = r(), u = r(), v = r();
  let head: string, size: number | undefined;
  const pick = <T>(x: number, list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(x * list.length))]!;
  if (country === "oman") {
    head = way === "cap" ? `${pick(s, KUMMAS)}:kumma` : `${pick(s, MASSARS)}:massar`;
    size = way === "cap" ? 0.013 + 0.004 * t : 0.034 + 0.012 * t;
  } else if (way === "cap") head = pick(s, ["#e9e7e2", "#e4e0d7"]);
  else if (o.shemagh) {
    if (o.winter && t < (country === "kuwait" ? 0.36 : 0.26)) { head = `${pick(s, WOOLS)}:wool`; size = u < 0.55 ? -0.05 : 0.05; }
    else {
      const layout = way === "turban" ? "shemagh" : choose(rnd(u), LAID_OUT), black = s > 0.985 && o.winter;
      head = `${pick(t, ["#e8e5e0", "#ebe9e5", "#e6e1d8"])}/${black ? "#24232a" : pick(s, REDS)}:${layout}`;
      size = { shemagh: 0.0148 + 0.004 * v, shemaghBold: 0.026 + 0.006 * v, shemaghBorder: 0.0135 + 0.003 * v, shemaghWorked: 0.020 + 0.005 * v }[layout] * (v * 7 % 1 < 0.3 ? -1 : 1);
    }
  } else if (way === "turban") head = pick(s, HAMDANIYA);
  else if (t < (country === "qatar" ? 0.45 : 0.28)) { head = pick(s, SELF); size = head.endsWith("Check") ? 0.011 + 0.012 * u : 0.016 + 0.014 * u; }
  else head = t > (country === "uae" ? 0.72 : 0.91) ? pick(s, PALE) : pick(s, VOILE);
  // ---- the robe
  const w = r(), x = r();
  const out: GulfDress = { country, way, parts, head, gear, laid, ...(size ? { size: Math.round(size * 1e4) / 1e4 } : {}) };
  if (country === "uae" || country === "oman") {
    out.robe = pick(w, KANDURAS[country][o.wintry ? "cold" : "warm"]);
    // (the Emirati's neck is worked in the robe's own colour, the silk of it a shade deeper)
    out.trim = country === "uae" ? deeper(out.robe) : x < 0.35 ? out.robe : pick(x, THREAD);
    parts.push(country === "uae" ? "neck_ae?neck_ae" : "neck_om?neck_om");
  } else if (country === "saudi" || country === "qatar") parts.push("collar_sa?collar_sa");
  return out;
}

/** for the wardrobe's menu (player.ts): an Omani's embroidered cap, his turban, and the thread round his robe's neck */
export const OMANI = { kumma: `${KUMMAS[1]}:kumma`, massar: `${MASSARS[0]}:massar`, thread: THREAD[2]! };
/** for the wardrobe's menu (player.ts): a headcloth's design, and a way of laying it as it's mostly laid */
export const DESIGNS = { white: "#ebeae7", selfCheck: SELF[0]!, selfStripe: SELF[2]!, cream: PALE[0]!, ...Object.fromEntries(LAID_OUT.map(([, n]) => [n, `#e8e5e0/${REDS[0]}:${n}`])), ...Object.fromEntries(["brown", "grey", "navy", "olive", "beige"].map((n, k) => [`wool_${n}`, `${WOOLS[k]}:wool`])) } as const;
export const laidAs = (way: Headway): { piece: string; laid: Laid } => {
  const h = WORN[way], mid = (q?: Range) => (q ? (q[0] + q[1]) / 2 : undefined);
  return { piece: h.piece, laid: { ...(h.peak ? { peak: mid(h.peak)! } : {}), ...(h.pinch ? { pinch: mid(h.pinch)! } : {}), ...(h.hood ? { hood: mid(h.hood)! } : {}), ...(h.brow ? { brow: mid(h.brow)! } : {}), ...(h.loose ? { loose: true } : {}) } };
};
