import type { Sex } from "../params";
import type { Kin } from "./face";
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

const HIJABS: Weighted<readonly string[]> = [[1, ["hijab_a", "underscarf"]], [1, ["hijab_b"]], [0.5, ["shayla|hijab_a", "underscarf"]]];
const BUNS: Weighted<readonly string[]> = [[3, ["hair_bun"]], [2, ["hair_pony"]], [1, ["hair_braid"]]];
const LONG: Weighted<readonly string[]> = [[2.4, ["hair_pony"]], [2, ["hair_long"]], [3, ["hair_wave"]], [1.4, ["hair_braid"]], [1.6, ["hair_bob"]], [1.2, ["hair_bun"]], [0.7, ["hair_pixie|hair_bob"]], [0.4, ["hair_cloud|hair_wave"]]];
const PLAITS: Weighted<readonly string[]> = [[2, ["hair_pony"]], [1, ["hair_long"]], [2.4, ["hair_braid"]], [1.4, ["hair_bun"]]];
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

// men's everyday clothes: a top, bottoms and shoes that go
const CASUAL_M = [
  "top #e9e7e1 ; low #48618a jeans_m ; shoe #e6e6e4/#d5d2ca sneakers_m",
  "top #22252b ; low #22293a jeans_m ; shoe #2a2b2e/#e6e6e4 sneakers_m",
  "top #2e3f5c ; low #b3a283 chinos_m ; shoe #e6e6e4/#8b8f94 sneakers_m",
  "top #5b1f24 ; low #1d1f26 jeans_m ; shoe #8b8f94/#e6e6e4 sneakers_m",
  "top #39523e ; low #8c7a5e chinos_m ; shoe #6b4a2e/#d5d2ca shoes_m",
  "top #7d8288 ; low #33486b jeans_m ; shoe #3b4a63/#e6e6e4 sneakers_m",
  "top #c7bfae ; low #5d5a50 chinos_m ; shoe #e6e6e4/#d5d2ca sneakers_m",
  "top #1f4d4a ; low #1d1f26 jeans_m ; shoe #e6e6e4/#2a2b2e sneakers_m",
  "top #3f6480 ; low #b3a283 chinos_m ; shoe #3b4a63/#d5d2ca sneakers_m",
  "top #a23c2e ; low #2a3a58 jeans_m ; shoe #d5d2ca/#8b8f94 sneakers_m",
  "top #b89a62 ; low #2b3448 chinos_m ; shoe #e6e6e4/#d5d2ca sneakers_m",
  "top #54575c ; low #5c7599 jeans_m ; shoe #2a2b2e/#2a2b2e sneakers_m",
  "top #e9e7e1/#2e3f5c:hoops ; low #2a3a58 jeans_m ; shoe #e6e6e4/#3b4a63 sneakers_m",
  "top #22252b/#7d8288:hoops ; low #3a3f47 chinos_m ; shoe #2a2b2e/#e6e6e4 sneakers_m",
  "top #39523e/#e9e7e1:hoops ; low #6f6250 chinos_m ; shoe #3a2416 sandals_m",
  "top #7d8288 ; low #23262d chinos_m ; shoe #1c1613 slides_m|sandals_m",
  "top #2e3f5c ; low #5c7599 jeans_m ; shoe #6a4526 sandals_m",
] as const;
// a shirt with a collar: plain, striped, checked
const SHIRTS_M = [
  "top #e8ebf0 ; low #2b3448 chinos_m ; shoe #2a1b12 oxford_m|shoes_m",
  "top #cfdbe8 ; low #3a3f47 chinos_m ; shoe #15120f oxford_m|shoes_m",
  "top #aebfd2 ; low #8c7a5e chinos_m ; shoe #4a2f1c shoes_m",
  "top #f0eee8 ; low #33486b jeans_m ; shoe #4a2f1c shoes_m",
  "top #5a7192 ; low #b3a283 chinos_m ; shoe #6b4a2e shoes_m",
  "top #d9cfc0 ; low #5d5a50 chinos_m ; shoe #2a1b12 shoes_m",
  "top #8593a3 ; low #23262d chinos_m ; shoe #15120f shoes_m",
  "top #c9d6cc ; low #2a3a58 jeans_m ; shoe #e6e6e4/#d5d2ca sneakers_m",
  "top #e8ebf0/#33486b:stripes ; low #2b3448 chinos_m ; shoe #2a1b12 shoes_m",
  "top #cfdbe8/#f2f2ef:stripes ; low #3a3f47 chinos_m ; shoe #15120f shoes_m",
  "top #f0eee8/#5b1f24:stripes ; low #22293a jeans_m ; shoe #4a2f1c shoes_m",
  "top #5a7192/#f2f2ef:plaid ; low #1d1f26 jeans_m ; shoe #2a2b2e/#e6e6e4 sneakers_m",
  "top #8a3a34/#22252b:plaid ; low #33486b jeans_m ; shoe #6b4a2e shoes_m",
  "top #d9cfc0/#2f3b34:plaid ; low #5d5a50 chinos_m ; shoe #3a2416 sandals_m",
  "top #aebfd2/#f2f2ef:check ; low #2b3448 chinos_m ; shoe #2a1b12 shoes_m",
  "top #e8ebf0/#54575c:check ; low #6f6250 chinos_m ; shoe #4a2f1c shoes_m",
] as const;
const POLOS = [
  "top #2e3f5c ; low #b3a283 chinos_m ; shoe #e6e6e4/#d5d2ca sneakers_m",
  "top #e9e7e1 ; low #2b3448 chinos_m ; shoe #3b4a63/#e6e6e4 sneakers_m",
  "top #5b1f24 ; low #8c7a5e chinos_m ; shoe #4a2f1c shoes_m",
  "top #39523e ; low #5d5a50 chinos_m ; shoe #6b4a2e shoes_m",
  "top #22252b ; low #33486b jeans_m ; shoe #2a2b2e/#e6e6e4 sneakers_m",
  "top #3f6480 ; low #23262d chinos_m ; shoe #e6e6e4/#8b8f94 sneakers_m",
  "top #c7bfae ; low #2a3a58 jeans_m ; shoe #6b4a2e shoes_m",
  "top #1f4d4a ; low #b3a283 chinos_m ; shoe #d5d2ca/#8b8f94 sneakers_m",
  "top #e9e7e1/#2e3f5c:hoops ; low #2b3448 chinos_m ; shoe #e6e6e4/#3b4a63 sneakers_m",
  "top #2e3f5c/#c7bfae:hoops ; low #6f6250 chinos_m ; shoe #3a2416 sandals_m",
  "top #a23c2e ; low #3a3f47 chinos_m ; shoe #2a2b2e/#2a2b2e sneakers_m",
  "top #7d8288 ; low #22293a jeans_m ; shoe #1c1613 sandals_m",
] as const;
const OFFICE_M = [
  "top #e8ebf0 ; low #22252c ; shoe #15120f oxford_m|shoes_m",
  "top #cfdbe8 ; low #1e2636 ; shoe #2a1b12 oxford_m|shoes_m",
  "top #f0eee8 ; low #3b3e44 ; shoe #15120f monk_m|shoes_m",
  "top #aebfd2 ; low #2b2e36 ; shoe #1a1a1c oxford_m|shoes_m",
  "top #e8ebf0/#aebfd2:stripes ; low #1e2636 ; shoe #2a1b12 oxford_m|shoes_m",
  "top #cfdbe8/#f6f6f4:stripes ; low #22252c ; shoe #15120f oxford_m|shoes_m",
  "top #d9cfc0 ; low #4a4a4c ; shoe #4a2f1c oxford_m|shoes_m",
  "top #c9d6cc ; low #2b2e36 ; shoe #2a1b12 monk_m|shoes_m",
] as const;
const SUITS = [
  "over #22252c ; low #22252c ; top #f0f1f3 ; trim #5b1f24 ; shoe #15120f oxford_m|shoes_m",
  "over #1e2636 ; low #1e2636 ; top #dfe6ee ; trim #6a5a2a ; shoe #4a2f1c oxford_m|shoes_m",
  "over #3b3e44 ; low #3b3e44 ; top #f0f1f3 ; trim #23345a ; shoe #15120f oxford_m|shoes_m",
  "over #2b2e36 ; low #2b2e36 ; top #f0f1f3 ; trim #3a3f47 ; shoe #1a1a1c monk_m|shoes_m",
  "over #4a4a4c ; low #4a4a4c ; top #dfe6ee ; trim #5b1f24 ; shoe #2a1b12 oxford_m|shoes_m",
  "over #1e2636 ; low #1e2636 ; top #f0f1f3 ; trim #5b1f24 ; shoe #4a2f1c oxford_m|shoes_m",
  "over #1f2024 ; low #1f2024 ; top #f0f1f3 ; trim #1a1a1c ; shoe #15120f oxford_m|shoes_m",
  "over #3a332e ; low #3a332e ; top #ece6d8 ; trim #4a5236 ; shoe #4a2f1c oxford_m|shoes_m",
] as const;
const SWEATERS = [
  "top #2b2f38 ; low #8c7a5e chinos_m ; shoe #4a2f1c shoes_m",
  "top #5d5a50 ; low #33486b jeans_m ; shoe #2a2b2e/#e6e6e4 sneakers_m",
  "top #6b2a2c ; low #23262d chinos_m ; shoe #15120f shoes_m",
  "top #38483c ; low #b3a283 chinos_m ; shoe #6b4a2e shoes_m",
  "top #8a8478 ; low #2a3a58 jeans_m ; shoe #e6e6e4/#d5d2ca sneakers_m",
  "top #33486b ; low #5d5a50 chinos_m ; shoe #4a2f1c shoes_m",
  "top #b7ad9a ; low #22293a jeans_m ; shoe #6b4a2e shoes_m",
] as const;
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
] as const;
const KAMEEZ = [
  "top #cfc6b4 ; low #cfc6b4 ; shoe #3a2416", "top #e4e1d8 ; low #e4e1d8 ; shoe #6a4526", "top #7f8a94 ; low #7f8a94 ; shoe #1c1613",
  "top #5d5a50 ; low #5d5a50 ; shoe #3a2416", "top #9aa79b ; low #e4e1d8 ; shoe #6a4526", "top #3a3f47 ; low #3a3f47 ; shoe #1c1613",
  "top #a08f78 ; low #a08f78 ; shoe #8a6238", "top #c9d2d8 ; low #e4e1d8 ; shoe #3a2416", "top #4a5a6a ; low #4a5a6a ; shoe #1c1613", "top #6a5a4a ; low #e4e1d8 ; shoe #6a4526",
] as const;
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
// (and the fuel stations, car washes and supermarkets: made up too)
const ATTENDANTS = [
  "top #1f7a4a/#e8c22a:hoops ; low #23262d ; head #1f7a4a ; shoe #2a2b2e/#2a2b2e", "top #1f5fa0/#f0f0ee ; low #2b3448 ; head #1f5fa0 ; shoe #15120f",
  "top #c4232c/#f0f0ee ; low #1d1f24 ; head #c4232c ; shoe #2a2b2e/#e6e6e4", "top #d8682a/#22252b ; low #3a3f47 ; head #22252b ; shoe #2a1b12",
] as const;
const CLEANERS = ["top #d8a21a ; head #d8a21a ; shoe #2a1b12", "top #3f7f4f ; head #3f7f4f ; shoe #15120f", "top #d0601e ; head #2b3448 ; shoe #2a1b12", "top #4a6a8a ; head #4a6a8a ; shoe #15120f"] as const;
const RETAIL = [
  "top #22252b ; low #1d1f24 ; shoe #15120f shoes_m", "top #2e3f5c ; low #23262d ; shoe #2a2b2e/#2a2b2e sneakers_m", "top #5b1f24 ; low #1d1f24 ; shoe #15120f shoes_m",
  "top #e9e7e1 ; low #2b3448 ; shoe #2a1b12 shoes_m", "top #1f4d4a ; low #23262d ; shoe #2a2b2e/#e6e6e4 sneakers_m", "top #b89a62 ; low #3a3f47 ; shoe #4a2f1c shoes_m",
] as const;
const SCRUBS = ["top #2f8a8a ; low #2f8a8a ; shoe #e6e6e4/#d5d2ca", "top #3f6fa8 ; low #3f6fa8 ; shoe #e6e6e4/#8b8f94", "top #6a9a7a ; low #6a9a7a ; shoe #e6e6e4/#d5d2ca", "top #2b3f6a ; low #2b3f6a ; shoe #2a2b2e/#e6e6e4", "top #b0606e ; low #b0606e ; shoe #e6e6e4/#d5d2ca"] as const;
const KITCHEN = ["top #e9e7e1 ; low #3a3f47/#e9e7e1:check ; head #e9e7e1 ; shoe #15120f", "top #e9e7e1 ; low #22252b ; head #e9e7e1 ; shoe #2a2b2e/#2a2b2e", "top #e4e1da ; low #5d5a50 ; head #e4e1da ; shoe #2a1b12",
  "top #22252b ; low #22252b ; head #22252b ; shoe #15120f", "top #e9e7e1 ; low #2b3448/#e9e7e1:check ; head #2b3448 ; shoe #2a2b2e/#e6e6e4", "top #5b1f24 ; low #1d1f24 ; head #5b1f24 ; shoe #15120f"] as const;
const GALABEYAS = ["#8a8478", "#6f7378", "#a89879", "#5d6a78", "#cfc6b4", "#7b6a55", "#e4e1da", "#4a5a52"] as const;

// women's
const BLACKS = ["#26262a", "#29292d", "#2c2c31", "#242426"] as const;
const ABAYAS = BLACKS.flatMap((b, i) => [`over ${b} ; head ${BLACKS[(i + 1) % 4]!} ; shoe #141416 flats_f`, `over ${b} ; head ${b} ; shoe #2a1b16 flats_f`, `over ${b} ; head ${BLACKS[(i + 2) % 4]!} ; shoe #e6e6e4/#d5d2ca sneakers_f`]);
const ABAYAS_COLOUR = [
  "over #3b3638/#c9b48a ; head #54484a ; shoe #141416 flats_f", "over #5e534c/#d8d2c6 ; head #8f7d72 ; shoe #4a3a30 flats_f", "over #2c3340/#8a7f74 ; head #394a5c ; shoe #141416 flats_f",
  "over #6f6459/#d8d2c6 ; head #c3b2a2 ; shoe #8d7b68 flats_f", "over #46403c/#c9b48a ; head #28282c ; shoe #141416 flats_f", "over #7d6a62/#d8d2c6 ; head #d8cdbf ; shoe #8d7b68 flats_f",
  "over #8d8073/#8a7f74 ; head #c3b2a2 ; shoe #4a3a30 flats_f", "over #3d4a44/#c9b48a ; head #4b5a4c ; shoe #141416 flats_f", "over #4a3a44/#d8d2c6 ; head #6d5160 ; shoe #2a1b16 flats_f",
  "over #2c3340/#c9b48a ; head #8a8f8e ; shoe #e6e6e4/#d5d2ca sneakers_f",
] as const;
const DRESSES_HIJAB = [
  "top #2b3550 ; head #c3b2a2 ; shoe #2a1b12", "top #5a3a46 ; head #d8cdbf ; shoe #4a2f1c", "top #46584a ; head #8f7d72 ; shoe #2a1b12", "top #7b6b5c ; head #28282c ; shoe #15120f",
  "top #8a5a50 ; head #d8cdbf ; shoe #6b4a2e", "top #3c3c44 ; head #6d5160 ; shoe #15120f", "top #66587a ; head #c3b2a2 ; shoe #2a1b12", "top #9c8a76 ; head #54484a ; shoe #4a2f1c",
  "top #2f5a60 ; head #d8cdbf ; shoe #15120f", "top #2b3550/#d9cfc0:print ; head #394a5c ; shoe #2a1b12", "top #5a3a46/#b89a62:print ; head #7a4a4a ; shoe #4a2f1c",
  "top #46584a/#d9cfc0:dots ; head #4b5a4c ; shoe #2a1b12", "top #3c3c44/#8d8073:print ; head #8a8f8e ; shoe #15120f",
] as const;
const TUNICS_HIJAB = [
  "top #2b3550 ; low #5c7599 jeans_f ; head #c3b2a2 ; shoe #e6e6e4/#d5d2ca sneakers_f", "top #5a3a46 ; low #1c1d21 trousers_f ; head #d8cdbf ; shoe #141416 flats_f",
  "top #46584a ; low #22293a jeans_f ; head #8f7d72 ; shoe #4a3a30 flats_f", "top #c7bfae ; low #33486b jeans_f ; head #54484a ; shoe #e6e6e4/#8b8f94 sneakers_f",
  "top #22252b ; low #3a3f47 trousers_f ; head #8a8f8e ; shoe #141416 flats_f", "top #8a5a50 ; low #2a3a58 jeans_f ; head #d8cdbf ; shoe #e6e6e4/#d5d2ca sneakers_f",
  "top #66587a ; low #1c1d21 trousers_f ; head #c3b2a2 ; shoe #2a1b16 flats_f", "top #2f5a60 ; low #48618a jeans_f ; head #28282c ; shoe #e6e6e4/#2a2b2e sneakers_f",
  "top #9c8a76/#1f2026:stripes ; low #1d1f26 jeans_f ; head #54484a ; shoe #141416 flats_f", "top #2b3550/#d9cfc0:print ; low #3a3f47 trousers_f ; head #394a5c ; shoe #4a3a30 flats_f",
  "top #7b6b5c ; low #22293a jeans_f ; head #d8cdbf ; shoe #8b8f94/#e6e6e4 sneakers_f", "top #3c3c44/#d9cfc0:stripes ; low #5c7599 jeans_f ; head #6d5160 ; shoe #e6e6e4/#d5d2ca sneakers_f",
] as const;
const FROCKS = [
  "top #2b3550 ; shoe #2a1b12 flats_f", "top #5a3a46 ; shoe #141416 flats_f", "top #46584a ; shoe #4a2f1c flats_f", "top #8a5a50 ; shoe #e6e6e4/#d5d2ca sneakers_f",
  "top #2f5a60 ; shoe #141416 flats_f", "top #66587a ; shoe #2a1b12 flats_f", "top #2b3550/#d9cfc0:print ; shoe #141416 flats_f", "top #5a3a46/#b89a62:print ; shoe #4a2f1c flats_f",
  "top #3c3c44/#d9cfc0:dots ; shoe #e6e6e4/#8b8f94 sneakers_f", "top #9c8a76/#1f2026:print ; shoe #2a1b12 flats_f", "top #7b6b5c ; shoe #e6e6e4/#d5d2ca sneakers_f",
] as const;
const CASUAL_F = [
  "top #e9e7e1 ; low #48618a ; shoe #e6e6e4/#d5d2ca", "top #22252b ; low #22293a ; shoe #2a2b2e/#e6e6e4", "top #2e3f5c ; low #5c7599 ; shoe #e6e6e4/#8b8f94", "top #5b1f24 ; low #1d1f26 ; shoe #d5d2ca/#8b8f94",
  "top #c7bfae ; low #33486b ; shoe #e6e6e4/#d5d2ca", "top #1f4d4a ; low #2a3a58 ; shoe #e6e6e4/#2a2b2e", "top #7d8288 ; low #1d1f26 ; shoe #571f22/#e6e6e4", "top #b89a62 ; low #22293a ; shoe #e6e6e4/#d5d2ca",
  "top #e9e7e1/#2e3f5c:hoops ; low #48618a ; shoe #e6e6e4/#3b4a63", "top #a23c2e ; low #33486b ; shoe #d5d2ca/#8b8f94", "top #39523e ; low #5c7599 ; shoe #e6e6e4/#d5d2ca", "top #22252b/#c7bfae:hoops ; low #1d1f26 ; shoe #2a2b2e/#e6e6e4",
] as const;
const BLOUSES = [
  "top #e8ebf0 ; low #22252c ; shoe #141416", "top #cfdbe8 ; low #1e2636 ; shoe #2a1b12", "top #f0eee8 ; low #3b3e44 ; shoe #4a2f1c", "top #d9cfc0 ; low #2b2e36 ; shoe #2a1b12",
  "top #c9d6cc ; low #22252c ; shoe #141416", "top #e8ebf0/#5a7192:stripes ; low #1e2636 ; shoe #141416", "top #f0eee8/#8a5a50:print ; low #3b3e44 ; shoe #4a2f1c", "top #aebfd2 ; low #4a4a4c ; shoe #2a1b12",
  "top #8593a3 ; low #22252c ; shoe #141416",
] as const;
/** the same, with a scarf that goes */
const scarved = (ways: readonly string[], scarves: readonly string[]): string[] => ways.map((w, i) => `${w} ; head ${scarves[i % scarves.length]!}`);
const SCARVES = ["#28282c", "#c3b2a2", "#54484a", "#d8cdbf", "#394a5c", "#8f7d72", "#6d5160", "#8a8f8e", "#4b5a4c", "#2a2b33", "#7a4a4a"] as const;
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
const SPORT_F = ["top #1f5fa0 ; low #17181b ; shoe #e6e6e4/#1f5fa0", "top #22252b ; low #23262d ; shoe #2a2b2e/#b83a78", "top #b83a78 ; low #17181b ; shoe #e6e6e4/#d5d2ca", "top #e9e7e1 ; low #23262d ; shoe #8b8f94/#2c7a6e", "top #2c7a6e ; low #17181b ; shoe #e6e6e4/#2a2b2e", "top #6a5a9a ; low #23262d ; shoe #d5d2ca/#6a5a9a"] as const;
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
    sex: "male", groups: { gulf: 1, arab: 0.04 }, ages: [0.6, 1, 1.3, 1.5], parts: ["dishdasha"], oneOf: [DRAPES, AGALS], hair: "covered", cloth: ROBE, dust: [0, 0.1],
    ways: robes(WHITES, WHITE_GHUTRA, UNDER_ROBE, ` ; ${AGAL}`), winter: robes(WINTER, WHITE_GHUTRA, IN_COLD, ` ; ${AGAL}`), winterShare: 0.4,
  },
  dishdashaShemagh: {
    sex: "male", groups: { gulf: 1, arab: 0.05 }, ages: [0.5, 1, 1.4, 1.7], parts: ["dishdasha"], oneOf: [DRAPES, AGALS], hair: "covered", cloth: ROBE, dust: [0, 0.1],
    // (never on summer's white: cream, the few who wear one in the heat)
    ways: robes(CREAMS, SHEMAGH, UNDER_ROBE, ` ; ${AGAL}`), winter: robes(WINTER, SHEMAGH, IN_COLD, ` ; ${AGAL}`), winterShare: 0.92,
  },
  dishdashaCap: {
    sex: "male", groups: { gulf: 0.8, arab: 0.05, southAsian: 0.03 }, ages: [0.8, 1, 1.2, 1.3], parts: ["dishdasha", "gahfiya"], hair: "cap", cloth: { ...ROBE, head: { rough: 0.9 } }, dust: [0, 0.1],
    ways: robes(WHITES, ["head #e9e7e2", "head #e4e0d7"], UNDER_ROBE.slice(0, 4)), winter: robes(WINTER, ["head #e9e7e2", "head #e4e0d7"], IN_COLD), winterShare: 0.35,
  },
  dishdashaBare: {
    sex: "male", groups: { gulf: 1, arab: 0.05 }, ages: [1.5, 1, 0.5, 0.3], parts: ["dishdasha"], hair: "shown", cloth: ROBE, dust: [0, 0.1],
    ways: robes(WHITES, [""], UNDER_ROBE), winter: robes(WINTER, [""], IN_COLD), winterShare: 0.4,
  },
  // a long plain robe with a skullcap or nothing: the men from the Nile who keep the buildings
  galabeya: {
    sex: "male", groups: { arab: 0.2, african: 0.3 }, ages: [0.15, 0.8, 1.5, 1.8], parts: ["dishdasha"], oneOf: [[[2, ["gahfiya"]], [1, ["kufi|gahfiya"]], [1.4, []]]], hair: "cap", dust: [0.05, 0.3],
    cloth: { top: { rough: 0.9, cloth: "cotton" }, head: { rough: 0.9 }, shoe: { rough: 0.6 } }, ways: robes(GALABEYAS, ["head #e4e0d7", "head #d8d2c2"], ["shoe #3a2416 sandals_m", "shoe #1c1613 slides_m|sandals_m", "shoe #6a4526 sandals_m"]),
  },
  // ---- everyone's clothes, men
  teeJeans: { sex: "male", groups: { arab: 0.9, southAsian: 0.75, seAsian: 1, african: 0.9, western: 1, gulf: 0.32 }, ages: [1.7, 1, 0.5, 0.2], parts: ["tshirt_m"], hair: "shown", ways: CASUAL_M, cloth: { top: { rough: 0.9 }, low: { rough: 0.9 }, shoe: { rough: 0.7 } } },
  polo: { sex: "male", groups: { arab: 0.9, southAsian: 0.9, seAsian: 1, african: 0.6, western: 0.9, gulf: 0.18 }, ages: [0.8, 1.1, 1.2, 0.8], parts: ["polo_m"], hair: "shown", ways: POLOS, cloth: { shoe: { rough: 0.65 } } },
  shirt: { sex: "male", groups: { arab: 1, southAsian: 1, seAsian: 0.6, african: 0.7, western: 0.9, gulf: 0.06 }, ages: [0.6, 1, 1.3, 1.4], parts: ["shirt_m"], hair: "shown", ways: SHIRTS_M, cloth: { top: { rough: 0.85 }, shoe: { rough: 0.5 } } },
  office: { sex: "male", groups: { arab: 1, southAsian: 0.7, western: 1, seAsian: 0.5, african: 0.4, gulf: 0.05 }, ages: [0.6, 1.2, 1.2, 0.4], parts: ["shirt_m", "chinos_m"], hair: "shown", trade: "office", ways: OFFICE_M, cloth: { top: { rough: 0.8 }, low: { rough: 0.82 }, shoe: { rough: 0.5 } } },
  suit: { sex: "male", groups: { arab: 1, southAsian: 0.4, western: 1, gulf: 0.05, african: 0.3 }, ages: [0.3, 1, 1.4, 0.8], parts: ["suit_m"], hair: "shown", trade: "office", ways: SUITS, cloth: { top: { rough: 0.8 }, low: { rough: 0.8, cloth: "wool" }, over: { rough: 0.8, cloth: "wool" }, trim: { rough: 0.6 }, shoe: { rough: 0.45 } } },
  sweater: { sex: "male", groups: { arab: 1, southAsian: 0.6, seAsian: 0.6, western: 0.9, gulf: 0.3, african: 0.6 }, parts: ["sweater_m"], hair: "shown", ways: SWEATERS, cloth: { top: { rough: 0.95, cloth: "wool" } } },
  sport: { sex: "male", groups: { arab: 0.8, gulf: 0.8, western: 1, seAsian: 0.6, southAsian: 0.35, african: 0.6 }, ages: [1.6, 1, 0.6, 0.2], parts: ["tshirt_m", "shorts_m", "sneakers_m"], hair: "shown", trade: "sport", ways: SPORT_M, cloth: { top: { rough: 0.7 }, low: { rough: 0.75 }, shoe: { rough: 0.7 } } },
  kameez: { sex: "male", groups: { southAsian: 1 }, ages: [0.5, 1, 1.4, 1.8], parts: ["kameez_m", "shalwar_m", "sandals_m"], oneOf: [[[3, []], [1, ["kufi|gahfiya"]]]], hair: "shown", ways: KAMEEZ, cloth: { top: { rough: 0.85 }, low: { rough: 0.85 }, head: { rough: 0.9 }, shoe: { rough: 0.6 } }, dust: [0, 0.25] },
  coverall: { sex: "male", groups: { southAsian: 1, arab: 0.25, african: 0.6, seAsian: 0.5 }, ages: [1, 1, 0.7, 0.1], parts: ["coverall_m", "boots_m|shoes_m"], oneOf: [HARD], hair: "cap", trade: "labour", ways: COVERALLS, cloth: { top: { rough: 0.92 }, ...SMOOTH, shoe: { rough: 0.6 } }, dust: [0.4, 0.9] },
  hiVis: { sex: "male", groups: { southAsian: 1, arab: 0.25, african: 0.6, seAsian: 0.6 }, ages: [1, 1, 0.7, 0.1], parts: ["shirt_m", "vest_m", "boots_m|shoes_m"], oneOf: [HARD], hair: "cap", trade: "labour", ways: HI_VIS, cloth: { top: { rough: 0.92 }, over: { rough: 0.6 }, ...SMOOTH, shoe: { rough: 0.6 } }, dust: [0.4, 0.9] },
  rider: { sex: "male", groups: { southAsian: 1, seAsian: 0.4, arab: 0.25, african: 0.4 }, ages: [1.4, 1, 0.3, 0], parts: ["polo_m", "helmet_m", "sneakers_m"], hair: "covered", trade: "rider", ways: RIDERS, cloth: { top: { rough: 0.8 }, low: { rough: 0.88 }, head: { rough: 0.3, cloth: "none" }, shoe: { rough: 0.7 } }, dust: [0.1, 0.4] },
  capTee: { sex: "male", groups: { southAsian: 0.6, seAsian: 1, arab: 0.5, gulf: 0.2, western: 0.8, african: 0.7 }, ages: [1.6, 1, 0.6, 0.3], parts: ["tshirt_m", "cap_m"], hair: "cap", ways: CASUAL_M.map((w, i) => `${w} ; head ${["#22252b", "#2e3f5c", "#e9e7e1", "#5b1f24", "#54575c", "#39523e", "#c7bfae"][i % 7]!}`), cloth: { top: { rough: 0.9 }, low: { rough: 0.9 }, head: { rough: 0.9 }, shoe: { rough: 0.7 } } },
  // ---- men at their work
  guard: { sex: "male", groups: { southAsian: 0.5, arab: 0.5, african: 1 }, ages: [0.8, 1.2, 1, 0.2], parts: ["shirt_m", "chinos_m", "cap_m", "boots_m|shoes_m", "lanyard_m?lanyard_m"], hair: "cap", trade: "guard", ways: GUARDS, cloth: { top: { rough: 0.85 }, low: { rough: 0.85 }, head: { rough: 0.9 }, shoe: { rough: 0.5 } } },
  attendant: { sex: "male", groups: { southAsian: 1, seAsian: 0.8, arab: 0.2, african: 0.5 }, ages: [1.3, 1, 0.5, 0.05], parts: ["polo_m", "chinos_m", "cap_m", "sneakers_m"], hair: "cap", trade: "service", ways: ATTENDANTS, cloth: { top: { rough: 0.85 }, head: { rough: 0.9 }, shoe: { rough: 0.7 } }, dust: [0.1, 0.4] },
  cleaner: { sex: "male", groups: { southAsian: 1, african: 0.15 }, ages: [1, 1.1, 0.8, 0.1], parts: ["coverall_m", "cap_m", "boots_m|shoes_m"], hair: "cap", trade: "labour", ways: CLEANERS, cloth: { top: { rough: 0.92 }, head: { rough: 0.9 }, shoe: { rough: 0.6 } }, dust: [0.3, 0.8] },
  retail: { sex: "male", groups: { southAsian: 1, seAsian: 1, arab: 0.8, african: 0.5 }, ages: [1.4, 1, 0.5, 0.1], parts: ["polo_m", "chinos_m", "lanyard_m?lanyard_m"], hair: "shown", trade: "service", ways: RETAIL, cloth: { top: { rough: 0.85 }, shoe: { rough: 0.6 } } },
  scrubsM: { sex: "male", groups: { southAsian: 1, seAsian: 0.8, arab: 0.6 }, ages: [0.9, 1.2, 0.8, 0.1], parts: ["tshirt_m", "chinos_m", "sneakers_m", "lanyard_m?lanyard_m"], hair: "shown", trade: "care", ways: SCRUBS, cloth: { top: { rough: 0.85 }, low: { rough: 0.85, cloth: "cotton" }, shoe: { rough: 0.7 } } },
  kitchen: { sex: "male", groups: { southAsian: 1, arab: 0.9, seAsian: 0.6 }, ages: [1, 1.1, 0.8, 0.2], parts: ["tshirt_m", "chinos_m", "cap_m", "sneakers_m|shoes_m"], hair: "cap", trade: "kitchen", ways: KITCHEN, cloth: { top: { rough: 0.9 }, low: { rough: 0.88, cloth: "cotton" }, head: { rough: 0.9 }, shoe: { rough: 0.6 } } },
  // ---- women
  abaya: { sex: "female", groups: { gulf: 1, arab: 0.14 }, ages: [0.8, 1, 1.2, 1.4], parts: ["abaya"], hair: "covered", oneOf: [HIJABS], ways: ABAYAS, cloth: { over: { rough: 0.86 }, head: { rough: 0.86 }, shoe: { rough: 0.5 } } },
  niqab: { sex: "female", groups: { gulf: 1, arab: 0.1 }, ages: [0.6, 1, 1.3, 1.6], parts: ["abaya", "niqab", "hijab_b"], hair: "covered", ways: ABAYAS.filter(w => w.includes("flats")), cloth: { over: { rough: 0.86 }, head: { rough: 0.86 }, shoe: { rough: 0.5 } } },
  abayaColour: { sex: "female", groups: { gulf: 1, arab: 0.25 }, ages: [1.3, 1.1, 0.7, 0.4], parts: ["abaya_wide|abaya"], hair: "covered", oneOf: [HIJABS], ways: ABAYAS_COLOUR, cloth: { over: { rough: 0.72 }, head: { rough: 0.8 }, shoe: { rough: 0.5 } } },
  // worn open over her clothes (until the kit has it: closed, as the others)
  abayaOpen: { sex: "female", groups: { gulf: 1, arab: 0.15 }, ages: [1.6, 1.1, 0.5, 0.2], parts: ["abaya_open|abaya", "tunic_f?abaya_open", "jeans_f?abaya_open"], hair: "covered", oneOf: [HIJABS], ways: ABAYAS.map((w, i) => `${w} ; top ${["#e9e7e1", "#c7bfae", "#8a5a50", "#2b3550"][i % 4]!} ; low ${["#48618a", "#22293a", "#5c7599"][i % 3]!}`), cloth: { over: { rough: 0.8 }, head: { rough: 0.86 }, shoe: { rough: 0.5 } } },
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
  sportHijab: { sex: "female", groups: { gulf: 1, arab: 1, seAsian: 0.2, african: 0.3 }, ages: [1.2, 1.2, 0.9, 0.4], parts: ["tunic_f", "trousers_f", "sneakers_f"], hair: "covered", oneOf: [[[1, ["hijab_b"]], [0.6, ["hijab_a", "underscarf"]]]], trade: "sport", ways: scarved(SPORT_F, ["#22252b", "#2a2b33", "#54575c", "#394a5c", "#28282c", "#4b5a4c"]), cloth: { top: { rough: 0.75 }, low: { rough: 0.78, cloth: "cotton" }, head: { rough: 0.8 }, shoe: { rough: 0.7 } } },
  // ---- women at their work
  uniformF: { sex: "female", groups: { seAsian: 1, southAsian: 0.45, african: 0.7 }, ages: [1.2, 1.2, 0.6, 0.05], parts: ["tunic_f", "trousers_f"], hair: "shown", oneOf: [BUNS], trade: "care", ways: UNIFORMS, cloth: { top: { rough: 0.88 }, low: { rough: 0.88, cloth: "cotton" }, shoe: { rough: 0.65 } } },
  uniformHijab: { sex: "female", groups: { seAsian: 0.45, southAsian: 0.15, african: 0.8, arab: 0.06 }, ages: [1.2, 1.2, 0.6, 0.05], parts: ["tunic_f", "trousers_f"], hair: "covered", oneOf: [[[1, ["hijab_b"]], [1, ["hijab_a", "underscarf"]]]], trade: "care", ways: scarved(UNIFORMS, ["#28282c", "#d8cdbf", "#54484a", "#c3b2a2", "#394a5c"]), cloth: { top: { rough: 0.88 }, low: { rough: 0.88, cloth: "cotton" }, head: { rough: 0.8 }, shoe: { rough: 0.65 } } },
  scrubsF: { sex: "female", groups: { southAsian: 1, seAsian: 1, arab: 0.4, african: 0.3 }, ages: [1, 1.2, 0.8, 0.1], parts: ["tunic_f", "trousers_f", "sneakers_f", "lanyard_f?lanyard_f"], hair: "shown", oneOf: [BUNS], trade: "care", ways: SCRUBS, cloth: { top: { rough: 0.85 }, low: { rough: 0.85, cloth: "cotton" }, shoe: { rough: 0.7 } } },
  daraa: { sex: "female", groups: { gulf: 0.5, arab: 0.15 }, ages: [0.15, 0.6, 1.4, 2], parts: ["dress_f", "flats_f", "hijab_b"], hair: "covered", ways: DARAAS, cloth: { top: { rough: 0.8 }, head: { rough: 0.85 }, shoe: { rough: 0.5 } } },
} as const satisfies Record<string, Dress>;

export type DressName = keyof typeof DRESSES;
