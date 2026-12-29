import type { Sex } from "../params";
import type { Kin } from "./face";
import { MORE } from "./dressesMore";
import type { FabricName } from "./fabric";

/**
 * Everything people wear, by name: the pieces (the kit's, tools/people/outfits.py), who wears it, and the
 * sets of colours it comes in. A set is chosen as a whole (top, bottoms, shoes and what's on the head go
 * together, as someone dressing in the morning makes them), written
 *
 *   "top #e9e7e1/#2e3f5c:hoops ; low #48618a jeans_m ; shoe #e6e6e4/#d5d2ca sneakers_m"
 *
 * slot, colour, a second colour (where the piece's mask or a pattern says), a pattern; then any pieces that
 * go with that choice. A piece written "new|old" is the first of them the kit has (the last is always there);
 * "piece?other" is worn only if the kit has `other`.
 */

type Weighted<T> = readonly (readonly [number, T])[];
export type Slot = "top" | "low" | "shoe" | "head" | "over" | "trim" | "gear" | "sole" | "detail" | "lens" | "carry";
/** what somebody does all day, as far as their clothes say */
export type Trade = "none" | "office" | "labour" | "rider" | "guard" | "service" | "care" | "kitchen" | "sport";

export interface Dress {
  sex: Sex;
  /** how well it suits people of each origin, 0 … 1 (not named: never) */
  groups: Partial<Record<Kin, number>>;
  /** and of each age: the young, the grown, the middle-aged, the old (none: all alike) */
  ages?: readonly [number, number, number, number];
  /** always worn */
  parts: readonly string[];
  /** one from each list */
  oneOf?: readonly Weighted<readonly string[]>[];
  /** the sets of colours it comes in (one written twice is twice as common) */
  ways: readonly string[];
  /** in the cooler months instead, for this share of people */
  winter?: readonly string[];
  winterShare?: number;
  /** each slot's cloth and how rough it is, where that isn't the usual */
  cloth?: Partial<Record<Slot, { rough?: number; cloth?: FabricName; winterCloth?: FabricName }>>;
  /** is the hair seen? "cap": only below a hat */
  hair: "shown" | "cap" | "covered";
  trade?: Trade;
  /** how dusty from the ground up: from, to (0 … 1) */
  dust?: readonly [number, number];
}

// ---- pieces that come in kinds ---------------------------------------------------------------------

// (four ways to wear a scarf, an even share of each; the wrapped one, `hijab_b`, a little fewer: on a broad jaw or a full
// cheek its edge lies close to the eye's corner)
const WRAPPED = 0.7;
const HIJABS: Weighted<readonly string[]> = [[1, ["hijab_a", "underscarf"]], [WRAPPED, ["hijab_b"]], [1, ["hijab_c?hijab_c"]], [0.8, ["shayla|hijab_a", "underscarf"]]];
/** with an abaya: the shayla first, over an underscarf or, as loosely as many wear it, over her hair combed back */
const SHAYLAS: Weighted<readonly string[]> = [[0.9, ["shayla|hijab_a", "underscarf"]], [0.8, ["shayla", "hair_under"]], [1, ["hijab_a", "underscarf"]], [WRAPPED, ["hijab_b"]], [0.8, ["hijab_c|hijab_b"]]];
const BUNS: Weighted<readonly string[]> = [[3, ["hair_bun"]], [2, ["hair_pony"]], [1, ["hair_braid"]]];
const LONG: Weighted<readonly string[]> = [[1.6, ["hair_pony"]], [2.8, ["hair_long"]], [3.4, ["hair_wave"]], [1, ["hair_braid"]], [2.2, ["hair_bob"]], [0.8, ["hair_bun"]], [0.4, ["hair_pixie|hair_bob"]], [0.7, ["hair_ringlets"]], [0.4, ["hair_cloud|hair_wave"]]];
const PLAITS: Weighted<readonly string[]> = [[1.5, ["hair_pony"]], [2, ["hair_long"]], [2.2, ["hair_braid"]], [1.2, ["hair_bun"]], [1, ["hair_wave"]]];
/** a ghutra is laid on four ways: its ends forward over the chest, back behind the shoulders, one thrown across, or pressed to a peak */
const DRAPES: Weighted<readonly string[]> = [[4.5, ["ghutra"]], [2.5, ["ghutra_back|ghutra"]], [1.5, ["ghutra_over|ghutra"]], [1.5, ["ghutra_peak|ghutra"]]];
/** the agal level, pushed back off the forehead, or tilted */
const AGALS: Weighted<readonly string[]> = [[7, ["agal"]], [2, ["agal_back|agal"]], [1, ["agal_askew|agal"]]];
const HARD: Weighted<readonly string[]> = [[2.2, ["hardhat_m"]], [1.2, ["cap_m"]]];

// ---- colours that go together ----------------------------------------------------------------------

// (white cloth gives back about four fifths of the light, not all of it: any whiter, and in the sun there's no
// room left above it for a fold, a seam or a thread to be seen; black cloth still gives back two or three hundredths)
const WHITES = ["#e7e6e3", "#e9e8e5", "#e4e1da", "#e6e4de", "#e2e1de"] as const;
const CREAMS = ["#dcd7c9", "#d6d0c1", "#e0dccf"] as const;
// (summer's others, all pale: sand, grey, blue, stone, sage; still most men are in white)
const PALE = ["#dacfba", "#ccd0d4", "#c6d0da", "#d2cec5", "#cdd1c6"] as const;
const SUMMER = [...WHITES, ...CREAMS.slice(0, 2), ...PALE] as const;
const WINTER = ["#6f7378", "#8a8d90", "#23283a", "#2d3440", "#5a4636", "#7b6a55", "#a89879", "#3d3a38", "#474c42"] as const;
const AGAL = "gear #1c1c1e";
/** what a robe is worn with on the feet: sandals mostly, shoes in the cold */
const UNDER_ROBE = ["shoe #3a2416 sandals_m", "shoe #1c1613 sandals_m", "shoe #6a4526 sandals_m", "shoe #8a6238 sandals_m", "shoe #15120f oxford_m|shoes_m", "shoe #2a1b12 oxford_m|shoes_m"] as const;
const IN_COLD = ["shoe #15120f oxford_m|shoes_m", "shoe #2a1b12 oxford_m|shoes_m", "shoe #1c1613 sandals_m", "shoe #3a2416 sandals_m", "shoe #1a1a1c monk_m|shoes_m"] as const;
/** a robe in each of these colours, with what's on the head and the feet */
const robes = (colours: readonly string[], head: readonly string[], feet: readonly string[], more = ""): string[] =>
  colours.flatMap((c, i) => head.map((h, j) => `top ${c} ; ${h}${h ? " ; " : ""}${feet[(i * 2 + j) % feet.length]!}${more}`));
const WHITE_GHUTRA = ["head #ebeae7", "head #e8e6e0"] as const;
const SHEMAGH = ["head #e8e5e0/#98161e:shemagh", "head #e8e5e0/#a02026:shemagh", "head #e8e5e0/#8c141b:shemagh", "head #e8e5e0/#9a1b20:shemagh", "head #e8e5e0/#861820:shemagh", "head #e8e5e0/#24232a:shemagh"] as const;

// ---- everyday clothes: tops, bottoms and shoes, and which go together ----------------------------------
//
// Nobody buys an outfit: they own some tops and fewer bottoms, and put on a pair that goes. So everyday
// clothes are written as what's in the wardrobe (tops, bottoms, shoes), and the sets of colours are every
// pair that goes together: bottoms are quiet (denim, khaki, grey, navy, black), a top is never the colour of
// its bottoms, and a strong colour is worn over a quiet one.

const rgbOf = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
/** how far apart two colours are (0 the same … 441 black and white), and how strong a colour is (0 grey … 255) */
const apart = (a: string, b: string): number => { const x = rgbOf(a), y = rgbOf(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
const strong = (hex: string): number => { const c = rgbOf(hex); return Math.max(...c) - Math.min(...c); };

/**
 * Every set of colours a wardrobe makes: each top ("#colour", "#colour/#second:pattern") with each of the
 * bottoms ("#colour piece") it goes with, and a pair of the shoes ("#colour[/#sole] piece") that go with those.
 * In an order that walks through all the tops before it comes back to one, so the first few differ in everything.
 */
function outfits(tops: readonly string[], lows: readonly string[], shoes: readonly string[], more: (i: number, j: number, top: string) => string = () => ""): string[] {
  const all: string[] = [];
  tops.forEach((top, i) => lows.forEach((low, j) => {
    const t = top.slice(0, 7), l = low.slice(0, 7);
    // (not one colour head to foot; not two strong colours at once)
    if (apart(t, l) < 70 || (strong(t) > 70 && strong(l) > 70 && apart(t, l) > 120)) return;
    all.push(`top ${top} ; low ${low} ; shoe ${shoes[(i * 5 + j * 3) % shoes.length]!}${more(i, j, t)}`);
  }));
  // (a stride through the list that has no factor in common with its length)
  const n = all.length, step = [97, 89, 83, 79, 73, 71, 67, 61, 59, 53].find(k => n % k !== 0 && k < n) ?? 1;
  return all.map((_, k) => all[(k * step) % n]!);
}

const JEANS_M = ["#5c7599 jeans_m", "#48618a jeans_m", "#33486b jeans_m", "#2a3a58 jeans_m", "#22293a jeans_m", "#1d1f26 jeans_m", "#54575c jeans_m", "#8a9bb0 jeans_m"] as const;
const CHINOS_M = ["#b3a283 chinos_m", "#c7bfae chinos_m", "#8c7a5e chinos_m", "#6f6250 chinos_m", "#5d5a50 chinos_m", "#2b3448 chinos_m", "#3a3f47 chinos_m", "#23262d chinos_m", "#7d8288 chinos_m", "#4a5236 chinos_m"] as const;
const TRAINERS_M = ["#e6e6e4/#d5d2ca sneakers_m", "#2a2b2e/#e6e6e4 sneakers_m", "#e6e6e4/#8b8f94 sneakers_m", "#8b8f94/#e6e6e4 sneakers_m", "#3b4a63/#e6e6e4 sneakers_m", "#d5d2ca/#8b8f94 sneakers_m", "#2a2b2e/#2a2b2e sneakers_m", "#e6e6e4/#2a2b2e sneakers_m"] as const;
const LEATHER_M = ["#6b4a2e shoes_m", "#4a2f1c shoes_m", "#2a1b12 shoes_m", "#15120f shoes_m"] as const;
const OPEN_M = ["#3a2416 sandals_m", "#6a4526 sandals_m", "#1c1613 slides_m|sandals_m"] as const;
// men's everyday clothes: a T-shirt, plain or hooped
const TEES_M = [
  "#e9e7e1", "#22252b", "#2e3f5c", "#5b1f24", "#39523e", "#7d8288", "#c7bfae", "#1f4d4a", "#3f6480", "#a23c2e", "#b89a62", "#54575c",
  "#d9d2c2", "#8fa3b5", "#6b5a7a", "#4a5236", "#b56a3a", "#3a3d42", "#9c4a4a", "#c9b458", "#2c5a7a", "#7a8a6a", "#f0eee8", "#31343c",
  "#e9e7e1/#2e3f5c:hoops", "#22252b/#7d8288:hoops", "#39523e/#e9e7e1:hoops", "#c7bfae/#5b1f24:hoops", "#2e3f5c/#b89a62:hoops", "#7d8288/#22252b:hoops",
] as const;
const CASUAL_M = outfits(TEES_M, [...JEANS_M, ...CHINOS_M.slice(0, 7)], [...TRAINERS_M, ...TRAINERS_M.slice(0, 4), ...OPEN_M, LEATHER_M[0]]);
// a shirt with a collar: plain, striped, checked
const SHIRT_TOPS = [
  "#e8ebf0", "#cfdbe8", "#aebfd2", "#f0eee8", "#5a7192", "#d9cfc0", "#8593a3", "#c9d6cc", "#e6d3d0", "#d8d0e0", "#2e3f5c", "#6f7f6a", "#b9a98a", "#4a4f58", "#93a8bf", "#e9dfc8",
  "#e8ebf0/#33486b:stripes", "#cfdbe8/#f2f2ef:stripes", "#f0eee8/#5b1f24:stripes", "#d9cfc0/#6f6250:stripes", "#f0eee8/#39523e:stripes",
  "#5a7192/#f2f2ef:plaid", "#8a3a34/#22252b:plaid", "#d9cfc0/#2f3b34:plaid", "#39523e/#c7bfae:plaid", "#2e3f5c/#a23c2e:plaid",
  "#aebfd2/#f2f2ef:check", "#e8ebf0/#54575c:check", "#e6d3d0/#f2f2ef:check",
] as const;
const SHIRTS_M = outfits(SHIRT_TOPS, [...CHINOS_M, ...JEANS_M.slice(1, 6)], [...LEATHER_M, ...LEATHER_M, ...TRAINERS_M.slice(0, 3), OPEN_M[0]]);
const POLO_TOPS = [
  "#2e3f5c", "#e9e7e1", "#5b1f24", "#39523e", "#22252b", "#3f6480", "#c7bfae", "#1f4d4a", "#a23c2e", "#7d8288", "#b89a62", "#8fa3b5", "#4a5236", "#d9d2c2", "#6b5a7a", "#c9b458", "#3a3d42", "#b56a3a",
  "#e9e7e1/#2e3f5c:hoops", "#2e3f5c/#c7bfae:hoops", "#5b1f24/#e9e7e1:hoops", "#7d8288/#2e3f5c:hoops",
] as const;
const POLOS = outfits(POLO_TOPS, [...CHINOS_M, ...JEANS_M.slice(1, 6)], [...TRAINERS_M, ...LEATHER_M.slice(0, 3), ...OPEN_M.slice(0, 2)]);
// the office: a pale shirt, dark or sand trousers (they come with the dress), leather shoes
const TROUSERS_M = ["#22252c", "#1e2636", "#3b3e44", "#2b2e36", "#4a4a4c", "#5e5a52", "#8c7f68", "#3a332e", "#6a6e74"] as const;
const DRESS_SHOES = ["#15120f oxford_m|shoes_m", "#2a1b12 oxford_m|shoes_m", "#15120f monk_m|shoes_m", "#1a1a1c oxford_m|shoes_m", "#4a2f1c oxford_m|shoes_m", "#2a1b12 monk_m|shoes_m"] as const;
const OFFICE_M = outfits(
  ["#e8ebf0", "#cfdbe8", "#f0eee8", "#aebfd2", "#d9cfc0", "#c9d6cc", "#e6d3d0", "#d8d0e0", "#e9dfc8", "#93a8bf", "#b8c0c8", "#e8ebf0/#aebfd2:stripes", "#cfdbe8/#f6f6f4:stripes", "#f0eee8/#8593a3:stripes", "#e6d3d0/#f6f6f4:stripes", "#aebfd2/#f2f2ef:check"],
  TROUSERS_M, DRESS_SHOES,
);
const SUITS = [
  "over #22252c ; low #22252c ; top #f0f1f3 ; trim #5b1f24 ; shoe #15120f oxford_m|shoes_m",
  "over #1e2636 ; low #1e2636 ; top #dfe6ee ; trim #6a5a2a ; shoe #4a2f1c oxford_m|shoes_m",
  "over #3b3e44 ; low #3b3e44 ; top #f0f1f3 ; trim #23345a ; shoe #15120f oxford_m|shoes_m",
  "over #2b2e36 ; low #2b2e36 ; top #f0f1f3 ; trim #3a3f47 ; shoe #1a1a1c monk_m|shoes_m",
  "over #4a4a4c ; low #4a4a4c ; top #dfe6ee ; trim #5b1f24 ; shoe #2a1b12 oxford_m|shoes_m",
  "over #1e2636 ; low #1e2636 ; top #f0f1f3 ; trim #5b1f24 ; shoe #4a2f1c oxford_m|shoes_m",
  "over #1f2024 ; low #1f2024 ; top #f0f1f3 ; trim #1a1a1c ; shoe #15120f oxford_m|shoes_m",
  "over #3a332e ; low #3a332e ; top #ece6d8 ; trim #4a5236 ; shoe #4a2f1c oxford_m|shoes_m",
  "over #23283a/#8a92a6:pinstripe ; low #23283a/#8a92a6:pinstripe ; top #f0f1f3 ; trim #5b1f24 ; shoe #15120f oxford_m|shoes_m",
  "over #2e3035/#8d9096:pinstripe ; low #2e3035/#8d9096:pinstripe ; top #dfe6ee ; trim #23345a ; shoe #15120f monk_m|shoes_m",
  "over #5c5f64/#83868b:microcheck ; low #5c5f64/#83868b:microcheck ; top #f0f1f3 ; trim #23345a ; shoe #2a1b12 oxford_m|shoes_m",
  "over #4e4338/#75685a:microcheck ; low #4e4338/#75685a:microcheck ; top #ece6d8 ; trim #38483c ; shoe #4a2f1c oxford_m|shoes_m",
] as const;
const SWEATERS = outfits(
  ["#2b2f38", "#5d5a50", "#6b2a2c", "#38483c", "#8a8478", "#33486b", "#b7ad9a", "#4a3a30", "#7a5a3a", "#5a6a7a", "#3a3d42", "#9a8a6a", "#2e3f5c/#b7ad9a:hoops", "#8a8478/#2b2f38:hoops", "#6f7378/#a7abb0:melange", "#6a5a48/#97866e:melange", "#3b4a5c/#6d7d90:melange"],
  [...CHINOS_M, ...JEANS_M.slice(1, 6)], [...LEATHER_M, ...TRAINERS_M.slice(0, 4)],
);
// out for a run: one bright thing, the rest quiet; the shoes pick the bright up
const SPORT_M = [
  "top #1f5fa0 ; low #1d1f24 ; shoe #e6e6e4/#1f5fa0",
  "top #22252b ; low #2b3448 ; shoe #2a2b2e/#c8402c",
  "top #c8402c ; low #1d1f24 ; shoe #e6e6e4/#2a2b2e",
  "top #e9e7e1 ; low #3a3d42 ; shoe #8b8f94/#2c7a6e",
  "top #2c7a6e ; low #1d1f24 ; shoe #2a2b2e/#e6e6e4",
  "top #d8c62e ; low #2b3448 ; shoe #e6e6e4/#3b4a63",
  "top #54575c ; low #1d1f24 ; shoe #d5d2ca/#d8682a",
  "top #e9e7e1/#1f5fa0:hoops ; low #2b3448 ; shoe #e6e6e4/#1f5fa0",
  // (football shirts, of nobody's club: the sleeves another colour)
  "top #1f4f8a/#d8c62e:block ; low #22252b ; shoe #2a2b2e/#d8c62e",
  "top #e9e7e1/#7a1f2a:block ; low #7a1f2a ; shoe #e6e6e4/#2a2b2e",
  "top #1f6a4e/#e9e7e1:block ; low #e9e7e1 ; shoe #2a2b2e/#e6e6e4",
  "top #2a2c33/#d8682a:block ; low #22252b ; shoe #d5d2ca/#d8682a",
] as const;
// a kameez and its shalwar: one cloth for both, or a white or cream shalwar under a coloured kameez
const KAMEEZ = ["#cfc6b4", "#e4e1d8", "#7f8a94", "#5d5a50", "#9aa79b", "#3a3f47", "#a08f78", "#c9d2d8", "#4a5a6a", "#6a5a4a", "#b8b0a0", "#8a9aa8", "#5a6a5a", "#d8d0c0", "#70685c", "#2f3a4a", "#a8a090", "#8c7a6a", "#c0c8c0", "#4a4a52"]
  .flatMap((c, i) => { const pale = i % 2 ? "#e4e1d8" : "#d8d2c2"; return apart(c, pale) > 70 ? [`top ${c} ; low ${c}`, `top ${c} ; low ${pale}`] : [`top ${c} ; low ${c}`]; })
  .map((w, i) => `${w} ; shoe ${["#3a2416", "#6a4526", "#1c1613", "#8a6238"][i % 4]!}`);
const COVERALLS = ["top #2b4a78 ; head #e8c22a ; shoe #15120f", "top #3a4f63 ; head #f0f0ee ; shoe #2a1b12", "top #b5562a ; head #f0f0ee ; shoe #15120f", "top #5c6166 ; head #2f62b0 ; shoe #2a1b12", "top #2f5a50 ; head #e8c22a ; shoe #15120f", "top #2b4a78 ; head #d8682a ; shoe #1a1a1c"] as const;
const HI_VIS = [
  "top #3a4f63 ; low #6f6250 chinos_m ; over #c6e01c/#d9dcde ; head #e8c22a ; shoe #15120f", "top #5c6166 ; low #22293a jeans_m ; over #ff6a1a/#d9dcde ; head #f0f0ee ; shoe #2a1b12",
  "top #7f8a94 ; low #3a3f47 chinos_m ; over #c6e01c/#d9dcde ; head #f0f0ee ; shoe #15120f", "top #2b3448 ; low #2a3a58 jeans_m ; over #ff6a1a/#d9dcde ; head #2f62b0 ; shoe #1a1a1c",
  "top #5c6166 ; low #5d5a50 chinos_m ; over #c6e01c/#d9dcde ; head #e8c22a ; shoe #2a1b12",
] as const;
// (the delivery firms are made up: a colour each, top and helmet)
const RIDERS = [
  "top #e2571f/#f4f4f2 ; low #1d1f24 jeans_m ; head #e2571f ; shoe #2a2b2e/#e6e6e4", "top #1f8f5a/#f4f4f2 ; low #23262d chinos_m ; head #1a1b1e ; shoe #2a2b2e/#2a2b2e",
  "top #c4232c/#f4f4f2 ; low #2b3448 jeans_m ; head #b0202a ; shoe #8b8f94/#e6e6e4", "top #17a2a4/#f4f4f2 ; low #1d1f24 chinos_m ; head #d9d9d7 ; shoe #2a2b2e/#e6e6e4",
  "top #6a2c8a/#f4f4f2 ; low #23262d jeans_m ; head #1a1b1e ; shoe #3b4a63/#e6e6e4", "top #d8a81e/#22252b ; low #1d1f24 jeans_m ; head #d8a81e ; shoe #2a2b2e/#2a2b2e",
] as const;
const GUARDS = [
  "top #cfdbe8 ; low #1e2636 ; head #1e2636 ; shoe #15120f", "top #e8ebf0 ; low #22252c ; head #22252c ; shoe #15120f",
  "top #b9b08f ; low #4a4636 ; head #4a4636 ; shoe #2a1b12", "top #5a7192 ; low #1e2636 ; head #1e2636 ; shoe #15120f",
] as const;
// (the air base's, made up as it is: sand and drab, of no country's; its pilots' flying suits, its ground crew's overalls)
const SOLDIERS = ["top #a8946c/#8f7d5a ; low #9c8862 ; head #9c8862 ; shoe #6f5638", "top #ab9871/#94825d ; low #9a8763 ; head #8f7d5a ; shoe #6f5638", "top #a08c66/#8a7853 ; low #97835e ; head #97835e ; shoe #5f4a32"] as const;
const PILOTS = ["top #5d6649 ; shoe #1a1714", "top #626b4e ; shoe #1a1714", "top #586145 ; shoe #211b16"] as const;
const GROUND_CREW = ["top #6f7057 ; head #5b5d47 ; shoe #211b16", "top #77775c ; head #5b5d47 ; shoe #1a1714", "top #6a6c55 ; head #2f3a4a ; shoe #211b16"] as const;
const OFFICERS = ["top #27324a ; low #1b2233 ; head #1b2233 ; shoe #141416"] as const;
// (and the fuel stations, car washes and supermarkets: made up too)
const ATTENDANTS = [
  "top #1f7a4a/#e8c22a:hoops ; low #23262d ; head #1f7a4a ; shoe #2a2b2e/#2a2b2e", "top #1f5fa0/#f0f0ee ; low #2b3448 ; head #1f5fa0 ; shoe #15120f",
  "top #c4232c/#f0f0ee ; low #1d1f24 ; head #c4232c ; shoe #2a2b2e/#e6e6e4", "top #d8682a/#22252b ; low #3a3f47 ; head #22252b ; shoe #2a1b12",
] as const;
const CLEANERS = ["top #d8a21a ; head #d8a21a ; shoe #2a1b12", "top #3f7f4f ; head #3f7f4f ; shoe #15120f", "top #d0601e ; head #2b3448 ; shoe #2a1b12", "top #4a6a8a ; head #4a6a8a ; shoe #15120f"] as const;
const RETAIL = [
  "top #22252b ; low #1d1f24 ; shoe #15120f shoes_m", "top #2e3f5c/#e9e7e1:chest ; low #23262d ; shoe #2a2b2e/#2a2b2e sneakers_m", "top #5b1f24/#d8c9a0:chest ; low #1d1f24 ; shoe #15120f shoes_m",
  "top #e9e7e1 ; low #2b3448 ; shoe #2a1b12 shoes_m", "top #1f4d4a ; low #23262d ; shoe #2a2b2e/#e6e6e4 sneakers_m", "top #b89a62 ; low #3a3f47 ; shoe #4a2f1c shoes_m",
] as const;
const SCRUBS = ["top #2f8a8a ; low #2f8a8a ; shoe #e6e6e4/#d5d2ca", "top #3f6fa8 ; low #3f6fa8 ; shoe #e6e6e4/#8b8f94", "top #6a9a7a ; low #6a9a7a ; shoe #e6e6e4/#d5d2ca", "top #2b3f6a ; low #2b3f6a ; shoe #2a2b2e/#e6e6e4", "top #b0606e ; low #b0606e ; shoe #e6e6e4/#d5d2ca"] as const;
const KITCHEN = ["top #e9e7e1 ; low #3a3f47/#e9e7e1:check ; head #e9e7e1 ; shoe #15120f", "top #e9e7e1 ; low #22252b ; head #e9e7e1 ; shoe #2a2b2e/#2a2b2e", "top #e4e1da ; low #5d5a50 ; head #e4e1da ; shoe #2a1b12",
  "top #22252b ; low #22252b ; head #22252b ; shoe #15120f", "top #e9e7e1 ; low #2b3448/#e9e7e1:check ; head #2b3448 ; shoe #2a2b2e/#e6e6e4", "top #5b1f24 ; low #1d1f24 ; head #5b1f24 ; shoe #15120f"] as const;
const GALABEYAS = ["#8a8478", "#6f7378", "#a89879", "#5d6a78", "#cfc6b4", "#7b6a55", "#e4e1da", "#4a5a52"] as const;

// women's
const BLACKS = ["#26262a", "#29292d", "#2c2c31", "#242426"] as const;
const ABAYAS = BLACKS.flatMap((b, i) => [`over ${b} ; head ${BLACKS[(i + 1) % 4]!} ; shoe #141416 flats_f`, `over ${b} ; head ${b} ; shoe #2a1b16 flats_f`, `over ${b} ; head ${BLACKS[(i + 2) % 4]!} ; shoe #e6e6e4/#d5d2ca sneakers_f`]);
const SCARVES = ["#28282c", "#c3b2a2", "#54484a", "#d8cdbf", "#394a5c", "#8f7d72", "#6d5160", "#8a8f8e", "#4b5a4c", "#2a2b33", "#7a4a4a", "#b8a898", "#3a3540", "#9a8a94", "#5a6a70", "#c8b8b0"] as const;
/** a scarf that goes with a top: not its colour, and quiet where the top is strong */
const scarfFor = (top: string, k: number): string => { for (let n = 0; n < SCARVES.length; n++) { const sc = SCARVES[(k + n) % SCARVES.length]!; if (apart(sc, top) > 60 && !(strong(top) > 70 && strong(sc) > 50)) return sc; } return SCARVES[0]; };
/** a black abaya as most wear it: all in black, or its cuffs and front edged, or under a scarf with a colour of its own */
const EDGES = ["#b8a06a", "#8a8f8e", "#c8bfae", "#5a3a46", "#394a5c", "#6f6459"] as const;
const ABAYAS_WORN = [
  ...ABAYAS,
  ...SCARVES.filter(sc => apart(sc, BLACKS[0]) > 40).flatMap((sc, i) => [
    `over ${BLACKS[i % 4]!} ; head ${sc} ; shoe ${["#141416 flats_f", "#4a3a30 flats_f", "#e6e6e4/#d5d2ca sneakers_f"][i % 3]!}`,
    ...(i % 2 ? [`over ${BLACKS[(i + 1) % 4]!}/${EDGES[(i >> 1) % EDGES.length]!} ; head ${BLACKS[i % 4]!} ; shoe #141416 flats_f`] : []),
  ]),
];
// (coloured abayas are quiet colours: charcoal, navy, olive, taupe, mocha, plum, sand; each with a trim, under a scarf
// of its own colour, a black one, or one that goes)
const ABAYA_CLOTHS = [
  "#3b3638/#c9b48a", "#5e534c/#d8d2c6", "#2c3340/#8a7f74", "#6f6459/#d8d2c6", "#46403c/#c9b48a", "#7d6a62/#d8d2c6", "#8d8073/#8a7f74", "#3d4a44/#c9b48a", "#4a3a44/#d8d2c6", "#2c3340/#c9b48a",
  "#5a6068/#d8d2c6", "#3a4452/#b8c0c8", "#6a5a4a/#c9b48a", "#a09080/#6f6459", "#544a5c/#c9b48a", "#2f3a36/#8a7f74",
  "#9a7f7c/#d8d2c6", "#7a8474/#c9b48a", "#b3a48f/#6f6459", "#54657a/#b8c0c8", "#4d2a32/#c9b48a", "#9a9c9e/#5a6068", "#8f744f/#d8d2c6", "#2f4a50/#b8c0c8",
] as const;
const ABAYAS_COLOUR = ABAYA_CLOTHS.flatMap((cloth, i) => {
  const own = cloth.slice(0, 7), shoe = ["#141416 flats_f", "#4a3a30 flats_f", "#8d7b68 flats_f", "#2a1b16 flats_f", "#e6e6e4/#d5d2ca sneakers_f"];
  return [own, BLACKS[i % 4]!, scarfFor(own, i * 5 + 1), scarfFor(own, i * 5 + 9)].filter((h, k, all) => all.indexOf(h) === k).map((head, k) => `over ${cloth} ; head ${head} ; shoe ${shoe[(i + k * 2) % 5]!}`);
});
const FROCK_TOPS = [
  "#2b3550", "#5a3a46", "#46584a", "#7b6b5c", "#8a5a50", "#3c3c44", "#66587a", "#9c8a76", "#2f5a60", "#4a3a52", "#6a7a8a", "#a8988a", "#3a4a3a", "#8a6a7a", "#525a6a", "#b0a090",
  "#2b3550/#d9cfc0:print", "#5a3a46/#b89a62:print", "#46584a/#d9cfc0:dots", "#3c3c44/#8d8073:print", "#9c8a76/#1f2026:print", "#66587a/#d9cfc0:dots", "#2f5a60/#d8cdbf:print", "#7b6b5c/#28282c:stripes",
] as const;
const FLATS = ["#2a1b12", "#4a2f1c", "#15120f", "#6b4a2e", "#141416", "#8d7b68"] as const;
const DRESSES_HIJAB = FROCK_TOPS.flatMap((t, i) => [0, 5, 9].map(k => `top ${t} ; head ${scarfFor(t.slice(0, 7), i * 3 + k)} ; shoe ${FLATS[(i + k) % FLATS.length]!}`));
const JEANS_F = ["#5c7599 jeans_f", "#48618a jeans_f", "#33486b jeans_f", "#22293a jeans_f", "#1d1f26 jeans_f", "#8a9bb0 jeans_f"] as const;
const TROUSERS_F = ["#1c1d21 trousers_f", "#3a3f47 trousers_f", "#2b2e36 trousers_f", "#5e5a52 trousers_f", "#8c7f68 trousers_f", "#2b3448 trousers_f"] as const;
const SHOES_F = ["#e6e6e4/#d5d2ca sneakers_f", "#141416 flats_f", "#4a3a30 flats_f", "#e6e6e4/#8b8f94 sneakers_f", "#2a1b16 flats_f", "#8b8f94/#e6e6e4 sneakers_f", "#e6e6e4/#2a2b2e sneakers_f", "#8d7b68 flats_f"] as const;
const TUNICS_HIJAB = outfits(
  ["#2b3550", "#5a3a46", "#46584a", "#c7bfae", "#22252b", "#8a5a50", "#66587a", "#2f5a60", "#7b6b5c", "#a8988a", "#525a6a", "#d8d0c0", "#6a4a5a", "#3a4a3a", "#9c8a76/#1f2026:stripes", "#2b3550/#d9cfc0:print", "#3c3c44/#d9cfc0:stripes", "#5a3a46/#d8cdbf:print"],
  [...JEANS_F, ...TROUSERS_F], SHOES_F, (i, j, top) => ` ; head ${scarfFor(top, i * 3 + j)}`,
);
const FROCKS = FROCK_TOPS.flatMap((t, i) => [0, 1].map(k => `top ${t} ; shoe ${["#2a1b12 flats_f", "#141416 flats_f", "#4a2f1c flats_f", "#e6e6e4/#d5d2ca sneakers_f", "#e6e6e4/#8b8f94 sneakers_f", "#8d7b68 flats_f"][(i * 2 + k * 3) % 6]!}`));
// (a T-shirt and the dress's own jeans and trainers)
const CASUAL_F = outfits(
  ["#e9e7e1", "#22252b", "#2e3f5c", "#5b1f24", "#c7bfae", "#1f4d4a", "#7d8288", "#b89a62", "#a23c2e", "#39523e", "#d8c0c0", "#8fa3b5", "#6b5a7a", "#d9d2c2", "#b56a3a", "#3a3d42", "#c9b458", "#9aa890", "#e9e7e1/#2e3f5c:hoops", "#22252b/#c7bfae:hoops", "#c7bfae/#5b1f24:hoops", "#2e3f5c/#e9e7e1:hoops"],
  ["#5c7599", "#48618a", "#33486b", "#2a3a58", "#22293a", "#1d1f26", "#8a9bb0", "#54575c"],
  ["#e6e6e4/#d5d2ca", "#2a2b2e/#e6e6e4", "#e6e6e4/#8b8f94", "#d5d2ca/#8b8f94", "#e6e6e4/#2a2b2e", "#571f22/#e6e6e4", "#e6e6e4/#3b4a63", "#8b8f94/#e6e6e4"],
);
// (a blouse and the dress's own trousers and flats)
const BLOUSES = outfits(
  ["#e8ebf0", "#cfdbe8", "#f0eee8", "#d9cfc0", "#c9d6cc", "#aebfd2", "#8593a3", "#e6d3d0", "#d8d0e0", "#2b3550", "#5a3a46", "#b8a898", "#46584a", "#e9dfc8", "#e8ebf0/#5a7192:stripes", "#f0eee8/#8a5a50:print", "#cfdbe8/#f6f6f4:stripes", "#d9cfc0/#3c3c44:dots"],
  ["#22252c", "#1e2636", "#3b3e44", "#2b2e36", "#4a4a4c", "#5e5a52", "#8c7f68", "#3a332e"], ["#141416", "#2a1b12", "#4a2f1c", "#8d7b68", "#1a1a1c"],
);
/** the same, with a scarf that goes */
const scarved = (ways: readonly string[], scarves: readonly string[]): string[] => ways.map((w, i) => {
  const top = /top (#[0-9a-f]{6})/.exec(w)?.[1] ?? "#808080";
  let k = 0;
  while (k < scarves.length - 1 && apart(scarves[(i + k) % scarves.length]!, top) <= 60) k++;
  return `${w} ; head ${scarves[(i + k) % scarves.length]!}`;
});
// a kameez, its shalwar (the same, or cream) and a dupatta that sets it off; a saree, its border and its blouse
const SALWARS = [
  "top #a3263c/#e8d9a8:print ; low #a3263c ; over #c49a2a/#f0e6d8", "top #2c7a6e ; low #efe8d8 ; over #c0602a/#e8d9a8", "top #5b2a78/#e8d9a8:dots ; low #5b2a78 ; over #b83a78/#f0e6d8",
  "top #1f5fa0 ; low #efe8d8 ; over #c49a2a/#e8d9a8", "top #c0602a/#f0e6d8:print ; low #efe8d8 ; over #2c7a6e/#e8d9a8", "top #b83a78 ; low #1f2026 ; over #5b2a78/#f0e6d8",
  "top #4c8a3a/#e8d9a8:print ; low #4c8a3a ; over #c49a2a/#f0e6d8", "top #8a1f2c ; low #8a1f2c ; over #e0c9a0/#c49a2a", "top #c49a2a/#8a1f2c:dots ; low #efe8d8 ; over #8a1f2c/#e8d9a8",
  "top #2f6a8a ; low #2f6a8a ; over #d8cdbf/#b83a78", "top #6a4a8a/#f0e6d8:print ; low #efe8d8 ; over #2c7a6e/#f0e6d8", "top #9a4a2a ; low #9a4a2a ; over #d9c08a/#4c8a3a",
] as const;
const SAREES = [
  "over #a3263c/#d8b04a ; top #a3263c", "over #2c7a6e/#e8c96a ; top #8a1f2c", "over #5b2a78/#d8b04a:print ; top #5b2a78", "over #1f5fa0/#f0e2c0 ; top #1f5fa0", "over #c0602a/#d8b04a ; top #4c8a3a",
  "over #b83a78/#e8c96a:print ; top #b83a78", "over #4c8a3a/#d8b04a ; top #c49a2a", "over #8a1f2c/#f0e2c0 ; top #8a1f2c", "over #c49a2a/#8a1f2c ; top #8a1f2c", "over #2f6a8a/#e8c96a:print ; top #2f6a8a",
  "over #d8cdbf/#a3263c ; top #a3263c", "over #6a4a8a/#d8b04a ; top #6a4a8a",
] as const;
const SPORT_F = ["top #1f5fa0 ; low #17181b ; shoe #e6e6e4/#1f5fa0", "top #22252b ; low #23262d ; shoe #2a2b2e/#9c4a70", "top #9c4a70 ; low #17181b ; shoe #e6e6e4/#d5d2ca", "top #e9e7e1 ; low #23262d ; shoe #8b8f94/#2c7a6e", "top #2c7a6e ; low #17181b ; shoe #e6e6e4/#2a2b2e", "top #6a5a9a ; low #23262d ; shoe #d5d2ca/#6a5a9a"] as const;
// (a household's or an agency's uniform: one soft colour, top and bottom)
const UNIFORMS = ["top #9ab8c8 ; low #9ab8c8", "top #c8a8b0 ; low #c8a8b0", "top #a8c0a0 ; low #a8c0a0", "top #c8c0a0 ; low #c8c0a0", "top #a8a8c8 ; low #a8a8c8", "top #8aa0b0 ; low #2b3448", "top #c0b0a0 ; low #3a3f47"].map((w, i) => `${w} ; shoe ${["#e6e6e4/#d5d2ca sneakers_f", "#141416 flats_f", "#d5d2ca/#8b8f94 sneakers_f"][i % 3]!}`);
// the long house dress of the Gulf, worn out to the shops near home: bright, printed
const DARAAS = [
  "top #7a2a4a/#d8b04a:print ; head #28282c ; shoe #141416", "top #2f5a60/#e8d9a8:print ; head #2a2b33 ; shoe #4a3a30", "top #5b2a78/#d9cfc0:print ; head #28282c ; shoe #141416",
  "top #8a4a2a/#e8c96a:print ; head #54484a ; shoe #2a1b16", "top #2b3f6a/#d8b04a:dots ; head #28282c ; shoe #141416", "top #4a6a4a/#e8d9a8:print ; head #2a2b33 ; shoe #4a3a30", "top #8a1f2c/#e8c96a:print ; head #28282c ; shoe #141416",
] as const;

// ---- the dresses -----------------------------------------------------------------------------------

const ROBE = { top: { rough: 0.86, cloth: "poplin", winterCloth: "wool" }, head: { rough: 0.88 }, gear: { rough: 0.75 }, shoe: { rough: 0.6 } } as const;
const SMOOTH = { head: { rough: 0.45, cloth: "none" } } as const;

export const DRESSES = {
  // ---- Kuwaiti men
  dishdasha: {
    sex: "male", groups: { gulf: 1, arab: 0.04 }, ages: [0.6, 1, 1.3, 1.5], parts: ["dishdasha"], oneOf: [DRAPES, AGALS, [[1, ["gahfiya_rim?gahfiya_rim"]], [1.4, []]]], hair: "covered", cloth: ROBE, dust: [0, 0.1],
    ways: [...robes(WHITES, WHITE_GHUTRA, UNDER_ROBE, ` ; ${AGAL}`), ...robes(SUMMER, WHITE_GHUTRA, UNDER_ROBE.slice(2), ` ; ${AGAL}`)], winter: robes(WINTER, WHITE_GHUTRA, IN_COLD, ` ; ${AGAL}`), winterShare: 0.4,
  },
  dishdashaShemagh: {
    sex: "male", groups: { gulf: 1, arab: 0.05 }, ages: [0.5, 1, 1.4, 1.7], parts: ["dishdasha"], oneOf: [DRAPES, AGALS], hair: "covered", cloth: ROBE, dust: [0, 0.1],
    // (never on summer's white: cream, the few who wear one in the heat)
    ways: robes(CREAMS, SHEMAGH, UNDER_ROBE, ` ; ${AGAL}`), winter: robes(WINTER, SHEMAGH, IN_COLD, ` ; ${AGAL}`), winterShare: 0.92,
  },
  dishdashaCap: {
    sex: "male", groups: { gulf: 0.8, arab: 0.05, southAsian: 0.03 }, ages: [0.8, 1, 1.2, 1.3], parts: ["dishdasha", "gahfiya"], hair: "cap", cloth: { ...ROBE, head: { rough: 0.9 } }, dust: [0, 0.1],
    ways: robes(SUMMER, ["head #e9e7e2", "head #e4e0d7"], UNDER_ROBE.slice(0, 4)), winter: robes(WINTER, ["head #e9e7e2", "head #e4e0d7"], IN_COLD), winterShare: 0.35,
  },
  dishdashaBare: {
    sex: "male", groups: { gulf: 1, arab: 0.05 }, ages: [1.5, 1, 0.5, 0.3], parts: ["dishdasha"], hair: "shown", cloth: ROBE, dust: [0, 0.1],
    ways: robes(SUMMER, [""], UNDER_ROBE), winter: robes(WINTER, [""], IN_COLD), winterShare: 0.4,
  },
  // a long plain robe with a skullcap or nothing: the men from the Nile who keep the buildings
  galabeya: {
    sex: "male", groups: { arab: 0.2, african: 0.3 }, ages: [0.15, 0.8, 1.5, 1.8], parts: ["dishdasha"], oneOf: [[[2, ["gahfiya"]], [1, ["kufi|gahfiya"]], [1.4, []]]], hair: "cap", dust: [0.05, 0.3],
    cloth: { top: { rough: 0.9, cloth: "cotton" }, head: { rough: 0.9 }, shoe: { rough: 0.6 } }, ways: robes(GALABEYAS, ["head #e4e0d7", "head #d8d2c2"], ["shoe #3a2416 sandals_m", "shoe #1c1613 slides_m|sandals_m", "shoe #6a4526 sandals_m"]),
  },
  // ---- everyone's clothes, men
  teeJeans: { sex: "male", groups: { arab: 0.9, southAsian: 0.75, seAsian: 1, african: 0.9, western: 1, gulf: 0.32 }, ages: [1.7, 1, 0.5, 0.2], parts: ["tshirt_m"], hair: "shown", ways: CASUAL_M, cloth: { top: { rough: 0.9 }, low: { rough: 0.9 }, shoe: { rough: 0.7 } } },
  polo: { sex: "male", groups: { arab: 0.9, southAsian: 0.9, seAsian: 1, african: 0.6, western: 0.9, gulf: 0.18 }, ages: [0.8, 1.1, 1.2, 0.8], parts: [], hair: "shown", oneOf: [[[1, ["polo_m"]], [1, ["polo_m_tucked|polo_m", "belt_m?belt_m"]]]], ways: POLOS, cloth: { shoe: { rough: 0.65 } } },
  shirt: { sex: "male", groups: { arab: 1, southAsian: 1, seAsian: 0.6, african: 0.7, western: 0.9, gulf: 0.06 }, ages: [0.6, 1, 1.3, 1.4], parts: [], hair: "shown", oneOf: [[[1, ["shirt_m"]], [1.5, ["shirt_m_tucked|shirt_m", "belt_m?belt_m"]]]], ways: SHIRTS_M, cloth: { top: { rough: 0.85 }, shoe: { rough: 0.5 } } },
  office: { sex: "male", groups: { arab: 1, southAsian: 0.7, western: 1, seAsian: 0.5, african: 0.4, gulf: 0.05 }, ages: [0.6, 1.2, 1.2, 0.4], parts: ["shirt_m_tucked|shirt_m", "belt_m?belt_m", "trousers_m|chinos_m"], hair: "shown", oneOf: [[[2, []], [1, ["tie_m?tie_m"]]]], trade: "office", ways: OFFICE_M, cloth: { top: { rough: 0.8 }, low: { rough: 0.82 }, shoe: { rough: 0.5 } } },
  suit: { sex: "male", groups: { arab: 1, southAsian: 0.4, western: 1, gulf: 0.05, african: 0.3 }, ages: [0.3, 1, 1.4, 0.8], parts: ["suit_m"], hair: "shown", trade: "office", ways: SUITS, cloth: { top: { rough: 0.8 }, low: { rough: 0.8, cloth: "wool" }, over: { rough: 0.8, cloth: "wool" }, trim: { rough: 0.6 }, shoe: { rough: 0.45 } } },
  sweater: { sex: "male", groups: { arab: 1, southAsian: 0.6, seAsian: 0.6, western: 0.9, gulf: 0.3, african: 0.6 }, parts: ["sweater_m"], hair: "shown", ways: SWEATERS, cloth: { top: { rough: 0.95, cloth: "wool" } } },
  sport: { sex: "male", groups: { arab: 0.8, gulf: 0.8, western: 1, seAsian: 0.6, southAsian: 0.35, african: 0.6 }, ages: [1.6, 1, 0.6, 0.2], parts: ["tshirt_m", "shorts_m", "sneakers_m"], hair: "shown", trade: "sport", ways: SPORT_M, cloth: { top: { rough: 0.7, cloth: "sport" }, low: { rough: 0.75, cloth: "sport" }, shoe: { rough: 0.7 } } },
  kameez: { sex: "male", groups: { southAsian: 1 }, ages: [0.5, 1, 1.4, 1.8], parts: ["kameez_m", "shalwar_m", "sandals_m"], oneOf: [[[3, []], [1, ["kufi|gahfiya"]]]], hair: "shown", ways: KAMEEZ, cloth: { top: { rough: 0.85 }, low: { rough: 0.85 }, head: { rough: 0.9 }, shoe: { rough: 0.6 } }, dust: [0, 0.25] },
  coverall: { sex: "male", groups: { southAsian: 1, arab: 0.25, african: 0.6, seAsian: 0.5 }, ages: [1, 1, 0.7, 0.1], parts: ["boots_m|shoes_m"], oneOf: [HARD, [[1.4, ["coverall_m_tape|coverall_m"]], [1, ["coverall_m"]]]], hair: "cap", trade: "labour", ways: COVERALLS, cloth: { top: { rough: 0.92 }, ...SMOOTH, shoe: { rough: 0.6 } }, dust: [0.4, 0.9] },
  hiVis: { sex: "male", groups: { southAsian: 1, arab: 0.25, african: 0.6, seAsian: 0.6 }, ages: [1, 1, 0.7, 0.1], parts: ["shirt_m", "vest_m", "boots_m|shoes_m"], oneOf: [HARD], hair: "cap", trade: "labour", ways: HI_VIS, cloth: { top: { rough: 0.92 }, over: { rough: 0.6 }, ...SMOOTH, shoe: { rough: 0.6 } }, dust: [0.4, 0.9] },
  rider: { sex: "male", groups: { southAsian: 1, seAsian: 0.4, arab: 0.25, african: 0.4 }, ages: [1.4, 1, 0.3, 0], parts: ["helmet_m", "sneakers_m"], oneOf: [[[2, ["rider_m|polo_m", "collar_m?rider_m"]], [1, ["polo_m"]]]], hair: "covered", trade: "rider", ways: RIDERS, cloth: { top: { rough: 0.8 }, low: { rough: 0.88 }, head: { rough: 0.3, cloth: "none" }, shoe: { rough: 0.7 } }, dust: [0.1, 0.4] },
  capTee: { sex: "male", groups: { southAsian: 0.6, seAsian: 1, arab: 0.5, gulf: 0.2, western: 0.8, african: 0.7 }, ages: [1.6, 1, 0.6, 0.3], parts: ["tshirt_m", "cap_m"], hair: "cap", ways: CASUAL_M.map((w, i) => `${w} ; head ${["#22252b", "#2e3f5c", "#e9e7e1", "#5b1f24", "#54575c", "#39523e", "#c7bfae"][i % 7]!}`), cloth: { top: { rough: 0.9 }, low: { rough: 0.9 }, head: { rough: 0.9 }, shoe: { rough: 0.7 } } },
  // ---- men at their work
  guard: { sex: "male", groups: { southAsian: 0.5, arab: 0.5, african: 1 }, ages: [0.8, 1.2, 1, 0.2], parts: ["guard_m|shirt_m", "chinos_m", "cap_m", "belt_m?guard_m", "boots_m|shoes_m", "lanyard_m?lanyard_m"], hair: "cap", trade: "guard", ways: GUARDS, cloth: { top: { rough: 0.85 }, low: { rough: 0.85 }, head: { rough: 0.9 }, shoe: { rough: 0.5 } } },
  // (a patrol's officer: plain navy, of no country's)
  officer: { sex: "male", groups: { gulf: 1, arab: 0.33 }, ages: [1, 1.2, 0.5, 0], parts: ["guard_m|shirt_m", "chinos_m", "cap_m", "belt_m?guard_m", "boots_m|shoes_m"], hair: "cap", trade: "guard", ways: OFFICERS, cloth: { top: { rough: 0.88 }, low: { rough: 0.86 }, head: { rough: 0.9 }, shoe: { rough: 0.45 } } },
  soldier: { sex: "male", groups: { gulf: 1, arab: 0.25 }, ages: [1.3, 1.1, 0.35, 0], parts: ["guard_m|shirt_m", "chinos_m", "cap_m", "belt_m?guard_m", "boots_m|shoes_m"], hair: "cap", trade: "guard", ways: SOLDIERS, cloth: { top: { rough: 0.92 }, low: { rough: 0.92 }, head: { rough: 0.94 }, shoe: { rough: 0.85 } }, dust: [0.15, 0.45] },
  pilot: { sex: "male", groups: { gulf: 1, arab: 0.2 }, ages: [0.8, 1.3, 0.6, 0], parts: ["coverall_m", "boots_m|shoes_m"], hair: "shown", trade: "guard", ways: PILOTS, cloth: { top: { rough: 0.9 }, shoe: { rough: 0.5 } }, dust: [0, 0.15] },
  groundCrew: { sex: "male", groups: { gulf: 1, arab: 0.5, southAsian: 0.15 }, ages: [1.1, 1.2, 0.7, 0], parts: ["coverall_m", "cap_m", "boots_m|shoes_m"], hair: "cap", trade: "guard", ways: GROUND_CREW, cloth: { top: { rough: 0.92 }, head: { rough: 0.92 }, shoe: { rough: 0.6 } }, dust: [0.2, 0.5] },
  attendant: { sex: "male", groups: { southAsian: 1, seAsian: 0.8, arab: 0.2, african: 0.5 }, ages: [1.3, 1, 0.5, 0.05], parts: ["station_m|polo_m", "chinos_m", "cap_m", "belt_m?station_m", "sneakers_m"], hair: "cap", trade: "service", ways: ATTENDANTS, cloth: { top: { rough: 0.85 }, head: { rough: 0.9 }, shoe: { rough: 0.7 } }, dust: [0.1, 0.4] },
  cleaner: { sex: "male", groups: { southAsian: 1, african: 0.15 }, ages: [1, 1.1, 0.8, 0.1], parts: ["coverall_m", "cap_m", "boots_m|shoes_m"], hair: "cap", trade: "labour", ways: CLEANERS, cloth: { top: { rough: 0.92 }, head: { rough: 0.9 }, shoe: { rough: 0.6 } }, dust: [0.3, 0.8] },
  retail: { sex: "male", groups: { southAsian: 1, seAsian: 1, arab: 0.8, african: 0.5 }, ages: [1.4, 1, 0.5, 0.1], parts: ["polo_m", "chinos_m", "lanyard_m?lanyard_m"], hair: "shown", trade: "service", ways: RETAIL, cloth: { top: { rough: 0.85 }, shoe: { rough: 0.6 } } },
  scrubsM: { sex: "male", groups: { southAsian: 1, seAsian: 0.8, arab: 0.6 }, ages: [0.9, 1.2, 0.8, 0.1], parts: ["scrubs_m|tshirt_m", "chinos_m", "sneakers_m", "lanyard_m?lanyard_m"], hair: "shown", trade: "care", ways: SCRUBS, cloth: { top: { rough: 0.85 }, low: { rough: 0.85, cloth: "cotton" }, shoe: { rough: 0.7 } } },
  kitchen: { sex: "male", groups: { southAsian: 1, arab: 0.9, seAsian: 0.6 }, ages: [1, 1.1, 0.8, 0.2], parts: ["chinos_m", "cap_m", "sneakers_m|shoes_m"], oneOf: [[[2, ["chef_m|tshirt_m", "collar_m?chef_m"]], [1, ["tshirt_m"]]]], hair: "cap", trade: "kitchen", ways: KITCHEN, cloth: { top: { rough: 0.9 }, low: { rough: 0.88, cloth: "cotton" }, head: { rough: 0.9 }, shoe: { rough: 0.6 } } },
  // ---- women
  abaya: { sex: "female", groups: { gulf: 1, arab: 0.14 }, ages: [0.8, 1, 1.2, 1.4], parts: ["abaya"], hair: "covered", oneOf: [SHAYLAS], ways: ABAYAS_WORN, cloth: { over: { rough: 0.86 }, head: { rough: 0.86 }, shoe: { rough: 0.5 } } },
  niqab: { sex: "female", groups: { gulf: 1, arab: 0.1 }, ages: [0.6, 1, 1.3, 1.6], parts: ["abaya", "niqab", "hijab_c|hijab_b"], hair: "covered", ways: ABAYAS.filter(w => w.includes("flats")), cloth: { over: { rough: 0.86 }, head: { rough: 0.86 }, shoe: { rough: 0.5 } } },
  abayaColour: { sex: "female", groups: { gulf: 1, arab: 0.25 }, ages: [1.3, 1.1, 0.7, 0.4], parts: ["abaya_wide|abaya"], hair: "covered", oneOf: [SHAYLAS], ways: ABAYAS_COLOUR, cloth: { over: { rough: 0.72 }, head: { rough: 0.8 }, shoe: { rough: 0.5 } } },
  // worn open over her clothes (until the kit has it: closed, as the others)
  // (no tunic under it: its own wide sleeves come out through these)
  abayaOpen: { sex: "female", groups: { gulf: 1, arab: 0.15 }, ages: [1.6, 1.1, 0.5, 0.2], parts: ["abaya_open|abaya"], hair: "covered", oneOf: [SHAYLAS, [[1.4, ["dress_f_shirt?abaya_open"]], [1, ["blouse_f_long?abaya_open", "jeans_f?abaya_open"]], [0.8, ["blouse_f_long?abaya_open", "trousers_f?abaya_open"]]]], ways: ABAYAS_WORN.map((w, i) => `${w} ; top ${["#e9e7e1", "#c7bfae", "#8a5a50", "#2b3550"][i % 4]!} ; low ${["#48618a", "#22293a", "#5c7599"][i % 3]!}`), cloth: { over: { rough: 0.8 }, head: { rough: 0.86 }, shoe: { rough: 0.5 } } },
  dressHijab: { sex: "female", groups: { arab: 1, gulf: 0.3, southAsian: 0.2, seAsian: 0.2, african: 0.5 }, parts: ["dress_f", "flats_f"], hair: "covered", oneOf: [HIJABS], ways: DRESSES_HIJAB, cloth: { top: { rough: 0.85 }, head: { rough: 0.8 }, shoe: { rough: 0.5 } } },
  tunicHijab: { sex: "female", groups: { arab: 1, gulf: 0.35, seAsian: 0.25, southAsian: 0.12, african: 0.4 }, ages: [1.4, 1, 0.7, 0.4], parts: ["tunic_f"], hair: "covered", oneOf: [HIJABS], ways: TUNICS_HIJAB, cloth: { top: { rough: 0.88 }, low: { rough: 0.9 }, head: { rough: 0.8 }, shoe: { rough: 0.55 } } },
  dress: { sex: "female", groups: { arab: 0.4, gulf: 0.15, seAsian: 0.5, western: 1, african: 0.4, southAsian: 0.1 }, ages: [1.2, 1, 0.8, 0.6], parts: ["dress_f"], hair: "shown", oneOf: [LONG], ways: FROCKS, cloth: { top: { rough: 0.85 }, shoe: { rough: 0.55 } } },
  teeJeansF: { sex: "female", groups: { arab: 0.4, gulf: 0.15, seAsian: 1, western: 1, southAsian: 0.25, african: 0.6 }, ages: [1.6, 1, 0.5, 0.2], parts: ["tshirt_f", "jeans_f", "sneakers_f"], hair: "shown", oneOf: [LONG], ways: CASUAL_F, cloth: { top: { rough: 0.9 }, low: { rough: 0.9 }, shoe: { rough: 0.7 } } },
  blouse: { sex: "female", groups: { arab: 0.6, gulf: 0.2, seAsian: 0.9, western: 1, southAsian: 0.4, african: 0.4 }, ages: [0.8, 1.2, 1, 0.5], parts: ["blouse_f", "trousers_f", "flats_f"], hair: "shown", oneOf: [LONG], trade: "office", ways: BLOUSES, cloth: { top: { rough: 0.8 }, low: { rough: 0.85 }, shoe: { rough: 0.5 } } },
  blouseHijab: { sex: "female", groups: { arab: 1, gulf: 0.4, seAsian: 0.2, african: 0.3 }, ages: [0.8, 1.2, 1, 0.5], parts: ["blouse_f", "trousers_f", "flats_f"], hair: "covered", oneOf: [HIJABS], trade: "office", ways: scarved(BLOUSES, SCARVES), cloth: { top: { rough: 0.8 }, low: { rough: 0.85 }, head: { rough: 0.8 }, shoe: { rough: 0.5 } } },
  salwar: { sex: "female", groups: { southAsian: 1 }, parts: ["kameez_f", "shalwar_f", "dupatta_f", "flats_f"], hair: "shown", oneOf: [PLAITS], ways: SALWARS.map((w, i) => `${w} ; shoe ${["#2a1b12", "#4a2f1c", "#15120f", "#6b4a2e"][i % 4]!}`), cloth: { top: { rough: 0.8 }, low: { rough: 0.82 }, over: { rough: 0.75 }, shoe: { rough: 0.5 } } },
  saree: { sex: "female", groups: { southAsian: 0.55 }, ages: [0.5, 1, 1.4, 1.6], parts: ["saree_f", "sareeSkirt_f", "tshirt_f", "flats_f"], hair: "shown", oneOf: [PLAITS], ways: SAREES.map((w, i) => `${w} ; shoe ${["#2a1b12", "#4a2f1c", "#15120f"][i % 3]!}`), cloth: { over: { rough: 0.7 }, top: { rough: 0.8 }, shoe: { rough: 0.5 } } },
  sportF: { sex: "female", groups: { arab: 0.5, gulf: 0.2, western: 1, seAsian: 0.8, african: 0.4 }, ages: [1.5, 1, 0.6, 0.2], parts: ["tshirt_f", "jeans_f", "sneakers_f"], hair: "shown", oneOf: [[[1, ["hair_pony"]], [0.4, ["hair_bun"]], [0.3, ["hair_braid"]]]], trade: "sport", ways: SPORT_F, cloth: { top: { rough: 0.7 }, low: { rough: 0.75 }, shoe: { rough: 0.7 } } },
  // out to walk by the sea, covered
  sportHijab: { sex: "female", groups: { gulf: 1, arab: 1, seAsian: 0.2, african: 0.3 }, ages: [1.2, 1.2, 0.9, 0.4], parts: ["tunic_f", "trousers_f", "sneakers_f"], hair: "covered", oneOf: [[[WRAPPED, ["hijab_b"]], [1, ["hijab_a", "underscarf"]]]], trade: "sport", ways: scarved(SPORT_F, ["#22252b", "#2a2b33", "#54575c", "#394a5c", "#28282c", "#4b5a4c"]), cloth: { top: { rough: 0.75 }, low: { rough: 0.78, cloth: "cotton" }, head: { rough: 0.8 }, shoe: { rough: 0.7 } } },
  // ---- women at their work
  uniformF: { sex: "female", groups: { seAsian: 1, southAsian: 0.45, african: 0.7 }, ages: [1.2, 1.2, 0.6, 0.05], parts: ["tunic_f", "trousers_f"], hair: "shown", oneOf: [BUNS], trade: "care", ways: UNIFORMS, cloth: { top: { rough: 0.88 }, low: { rough: 0.88, cloth: "cotton" }, shoe: { rough: 0.65 } } },
  uniformHijab: { sex: "female", groups: { seAsian: 0.45, southAsian: 0.15, african: 0.8, arab: 0.06 }, ages: [1.2, 1.2, 0.6, 0.05], parts: ["tunic_f", "trousers_f"], hair: "covered", oneOf: [[[WRAPPED, ["hijab_b"]], [1, ["hijab_a", "underscarf"]]]], trade: "care", ways: scarved(UNIFORMS, ["#28282c", "#d8cdbf", "#54484a", "#c3b2a2", "#394a5c"]), cloth: { top: { rough: 0.88 }, low: { rough: 0.88, cloth: "cotton" }, head: { rough: 0.8 }, shoe: { rough: 0.65 } } },
  scrubsF: { sex: "female", groups: { southAsian: 1, seAsian: 1, arab: 0.4, african: 0.3 }, ages: [1, 1.2, 0.8, 0.1], parts: ["scrubs_f|tunic_f", "trousers_f", "sneakers_f", "lanyard_f?lanyard_f"], hair: "shown", oneOf: [BUNS], trade: "care", ways: SCRUBS, cloth: { top: { rough: 0.85 }, low: { rough: 0.85, cloth: "cotton" }, shoe: { rough: 0.7 } } },
  daraa: { sex: "female", groups: { gulf: 0.5, arab: 0.15 }, ages: [0.15, 0.6, 1.4, 2], parts: ["dress_f", "flats_f"], oneOf: [HIJABS], hair: "covered", ways: DARAAS, cloth: { top: { rough: 0.8 }, head: { rough: 0.85 }, shoe: { rough: 0.5 } } },
  ...MORE,
} as const satisfies Record<string, Dress>;

export type DressName = keyof typeof DRESSES;
