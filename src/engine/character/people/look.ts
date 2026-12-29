import { fromSeed, HEIGHT, rng, skinColor, type BodyParams, type Look, type Sex } from "../params";
import type { Figure } from "./build";
import type { FabricName } from "./fabric";
import type { PatternName, SlotName } from "./material";

/**
 * Who is out in Kuwait and what they wear: all of it data, to be tuned here.
 *
 * Kuwait is about a third Kuwaiti, a quarter from other Arab countries and two fifths from South and
 * South-East Asia. Kuwaiti men mostly wear the dishdasha (white, and grey, navy, brown or camel in
 * the winter) with a ghutra or shemagh held by an agal, a gahfiya, or nothing on the head; many
 * Kuwaiti women a black abaya and a hijab, some a niqab, some neither. Everyone else, and plenty of
 * Kuwaitis, wear what people wear anywhere. The mix below is per kind of place.
 */

export type Place = "street" | "souq" | "corniche" | "mall" | "homes" | "offices" | "works" | "mosque" | "patrol";
export type Group = "gulf" | "arab" | "southAsian" | "seAsian" | "african" | "western";
type Weighted<T> = readonly (readonly [number, T])[];

/** a slot's colour, as it's put on a person */
export interface SlotPaint {
  colour: string;
  /** where the picture's mask, or the pattern, says */
  second?: string;
  pattern?: PatternName;
  /** how big the pattern repeats, m */
  size?: number;
  rough?: number;
  /** what cloth it is (none said: what is usual there, material.ts) */
  cloth?: FabricName;
}

/** everything the material needs */
export interface Paint {
  slots: Partial<Record<SlotName, SlotPaint>>;
  hair: string;
  /** how strongly each shows on the face, 0 … 1 */
  brows: number;
  /** the second of the two shapes of eyebrow there are */
  otherBrows?: boolean;
  scalp: number;
  /** what covers it, if it isn't hair: the band under a hijab */
  scalpColour?: string;
  beard: number;
  tache: number;
  lips?: string;
  lipsBy?: number;
}

/** What someone wears and the face they have: plain data, from a seed. */
export interface Wear {
  dress: DressName;
  group: Group;
  figure: Omit<Figure, "sex" | "heavy" | "thin" | "muscle">;
  paint: Paint;
}

// ---- faces ---------------------------------------------------------------------------------------

interface Folk {
  /** skin tone, 0 light … 1 dark */
  skin: [number, number];
  hair: Weighted<string>;
  /** how far their faces lean to MakeHuman's African and Asian ones */
  african: [number, number];
  asian: [number, number];
  /** a longer, higher-bridged nose (+) or a smaller one (-) */
  nose: [number, number];
  /** men: how many have a trimmed beard, a fuller one, a moustache alone, a day or two's stubble */
  beards: { trimmed: number; full: number; tache: number; stubble: number };
}

const BLACK = "#1a1614", DARK = "#211812", BROWN = "#33211a", FAIR = "#6b4a2a", GREY = "#6d6a66", WHITE = "#b9b5ae";

export const FOLK: Record<Group, Folk> = {
  gulf: { skin: [0.26, 0.52], hair: [[7, BLACK], [2, DARK]], african: [0, 0.25], asian: [0, 0.08], nose: [0.1, 0.9], beards: { trimmed: 0.46, full: 0.16, tache: 0.1, stubble: 0.14 } },
  arab: { skin: [0.2, 0.52], hair: [[6, BLACK], [4, DARK], [1, BROWN]], african: [0, 0.3], asian: [0, 0.05], nose: [0, 0.8], beards: { trimmed: 0.24, full: 0.07, tache: 0.12, stubble: 0.26 } },
  southAsian: { skin: [0.42, 0.8], hair: [[9, BLACK], [1, DARK]], african: [0.05, 0.3], asian: [0, 0.2], nose: [-0.1, 0.55], beards: { trimmed: 0.16, full: 0.07, tache: 0.32, stubble: 0.2 } },
  seAsian: { skin: [0.28, 0.5], hair: [[1, BLACK]], african: [0, 0.1], asian: [0.6, 1], nose: [-0.6, 0], beards: { trimmed: 0.03, full: 0, tache: 0.05, stubble: 0.1 } },
  african: { skin: [0.66, 0.95], hair: [[1, BLACK]], african: [0.7, 1], asian: [0, 0], nose: [-0.4, 0.2], beards: { trimmed: 0.2, full: 0.05, tache: 0.08, stubble: 0.2 } },
  western: { skin: [0.06, 0.28], hair: [[3, BROWN], [3, FAIR], [2, DARK]], african: [0, 0], asian: [0, 0], nose: [-0.3, 0.5], beards: { trimmed: 0.16, full: 0.06, tache: 0.03, stubble: 0.24 } },
};

// ---- clothes -------------------------------------------------------------------------------------

// (black cloth still gives back two or three hundredths of the light: its folds show in the sun)
const BLACKS = ["#26262a", "#29292d", "#2c2c31", "#242426"] as const;
// (white cloth gives back about four fifths of the light, not all of it: any whiter, and in the sun there's no
// room left above it for a fold, a seam or a thread to be seen)
const WHITES = ["#e7e6e3", "#e9e8e5", "#e4e1da", "#e6e4de", "#e2e1de"] as const;
const WINTER = ["#6f7378", "#8a8d90", "#23283a", "#2d3440", "#5a4636", "#7b6a55", "#a89879", "#3d3a38", "#474c42"] as const;
const DENIM = ["#33486b", "#2a3a58", "#48618a", "#22293a", "#5c7599", "#1d1f26"] as const;
const CHINO = ["#8c7a5e", "#b3a283", "#3a3f47", "#23262d", "#2b3448", "#5d5a50", "#6f6250"] as const;
const SUITING = ["#22252c", "#2b2e36", "#1e2636", "#3b3e44", "#4a4a4c"] as const;
const CASUAL = ["#e9e7e1", "#22252b", "#2e3f5c", "#5b1f24", "#39523e", "#7d8288", "#b89a62", "#3f6480", "#a23c2e", "#54575c", "#c7bfae", "#1f4d4a"] as const;
const SHIRTS = ["#e8ebf0", "#cfdbe8", "#aebfd2", "#f0eee8", "#5a7192", "#d9cfc0", "#8593a3", "#c9d6cc"] as const;
const SHOE_LEATHER = ["#15120f", "#2a1b12", "#4a2f1c", "#1a1a1c", "#6b4a2e"] as const;
const SNEAKER = ["#e6e6e4", "#2a2b2e", "#8b8f94", "#3b4a63", "#d5d2ca", "#571f22"] as const;
const SANDAL = ["#3a2416", "#1c1613", "#6a4526", "#8a6238"] as const;
const SCARVES = ["#28282c", "#2a2b33", "#54484a", "#8f7d72", "#c3b2a2", "#394a5c", "#6d5160", "#8a8f8e", "#d8cdbf", "#4b5a4c", "#7a4a4a"] as const;
const DRESSY = ["#2b3550", "#5a3a46", "#46584a", "#7b6b5c", "#8a5a50", "#3c3c44", "#66587a", "#9c8a76", "#2f5a60"] as const;
const BRIGHT = ["#a3263c", "#c0602a", "#2c7a6e", "#5b2a78", "#c49a2a", "#1f5fa0", "#b83a78", "#4c8a3a", "#8a1f2c"] as const;

interface SlotChoice {
  of: readonly string[];
  /** in the cooler months instead */
  winter?: readonly string[];
  /** the share of people in winter colours, in winter */
  winterShare?: number;
  second?: readonly string[];
  patterns?: Weighted<{ pattern: PatternName; size: [number, number] } | null>;
  rough?: number;
  cloth?: FabricName;
  /** and what the winter's is */
  winterCloth?: FabricName;
}

interface Dress {
  sex: Sex;
  groups: Weighted<Group>;
  /** always worn */
  parts: readonly string[];
  /** one from each list */
  oneOf?: readonly Weighted<readonly string[]>[];
  slots: Partial<Record<SlotName, SlotChoice>>;
  /** is the hair seen? "cap": only below a hat */
  hair: "shown" | "cap" | "covered";
}

const pat = (pattern: PatternName, a: number, b: number) => ({ pattern, size: [a, b] as [number, number] });
const TEES: SlotChoice["patterns"] = [[7, null], [1.2, pat("hoops", 0.05, 0.12)]];
const SHIRTING: SlotChoice["patterns"] = [[5, null], [2, pat("stripes", 0.012, 0.03)], [2.2, pat("plaid", 0.05, 0.1)], [0.8, pat("check", 0.02, 0.04)]];

const LEATHERS: SlotChoice = { of: SHOE_LEATHER, rough: 0.5 };
const RUNNERS: SlotChoice = { of: SNEAKER, second: SNEAKER, rough: 0.7 };
const JEANS: SlotChoice = { of: DENIM, rough: 0.9 };
const TROUSERS: SlotChoice = { of: CHINO, rough: 0.88 };
const TEE: SlotChoice = { of: CASUAL, second: CASUAL, patterns: TEES, rough: 0.9 };
const SHIRT: SlotChoice = { of: SHIRTS, second: ["#f2f2ef", "#33486b", "#5b1f24", "#2f3b34", "#54575c"], patterns: SHIRTING, rough: 0.85 };
const AGAL: SlotChoice = { of: ["#1c1c1e"], rough: 0.75 };
const HIJABS: Weighted<readonly string[]> = [[1, ["hijab_a", "underscarf"]], [1, ["hijab_b"]]];
/** men's haircuts: cropped close (painted on the scalp), or hair with a shape */
const CUTS: Record<"tight" | "young" | "older", Weighted<string>> = {
  tight: [[7, "crop"], [3, "hair_curls"]],
  young: [[4, "crop"], [2, "hair_b"], [2, "hair_quiff"], [1.6, "hair_fringe"], [0.8, "hair_curls"]],
  older: [[6, "crop"], [3, "hair_b"], [0.8, "hair_fringe"]],
};
const WOMENS_HAIR: Weighted<readonly string[]> = [[3, ["hair_pony"]], [2, ["hair_long"]], [3, ["hair_wave"]], [1.4, ["hair_braid"]]];
const WOMENS_SHOES: Weighted<readonly string[]> = [[2, ["flats_f"]], [1, ["sneakers_f"]]];
const MENS_SHOES: Weighted<readonly string[]> = [[2, ["sneakers_m"]], [1, ["shoes_m"]], [0.7, ["sandals_m"]]];

/** Everything people wear, by name. The piece names are the kit's (tools/people/outfits.py). */
export const DRESSES = {
  // ---- Kuwaiti men
  dishdasha: {
    sex: "male", groups: [[1, "gulf"]], parts: ["dishdasha"], hair: "covered",
    oneOf: [[[1, ["ghutra", "agal"]]], [[3, ["sandals_m"]], [1.4, ["shoes_m"]]]],
    slots: {
      top: { of: WHITES, winter: WINTER, winterShare: 0.4, rough: 0.86, cloth: "poplin", winterCloth: "wool" },
      // a white ghutra has no checks: its second colour is its own
      head: { of: ["#ebeae7", "#e8e6e0"], rough: 0.88 },
      gear: AGAL, shoe: { of: SANDAL, rough: 0.6 },
    },
  },
  dishdashaShemagh: {
    sex: "male", groups: [[1, "gulf"]], parts: ["dishdasha", "ghutra", "agal"], hair: "covered",
    oneOf: [[[3, ["sandals_m"]], [1.4, ["shoes_m"]]]],
    slots: {
      top: { of: WHITES, winter: WINTER, winterShare: 0.6, rough: 0.86, cloth: "poplin", winterCloth: "wool" },
      head: { of: ["#e8e5e0"], second: ["#98161e", "#a02026", "#8c141b", "#9a1b20", "#861820", "#24232a"], patterns: [[1, pat("shemagh", 0.015, 0.018)]], rough: 0.88 },
      gear: AGAL, shoe: { of: SANDAL, rough: 0.6 },
    },
  },
  dishdashaCap: {
    sex: "male", groups: [[4, "gulf"], [1, "southAsian"]], parts: ["dishdasha", "gahfiya"], hair: "cap",
    oneOf: [[[1, ["sandals_m"]]]],
    slots: {
      top: { of: WHITES, winter: WINTER, winterShare: 0.35, rough: 0.86, cloth: "poplin", winterCloth: "wool" },
      head: { of: ["#e9e7e2", "#e4e0d7"], rough: 0.9 }, shoe: { of: SANDAL, rough: 0.6 },
    },
  },
  dishdashaBare: {
    sex: "male", groups: [[1, "gulf"]], parts: ["dishdasha"], hair: "shown",
    oneOf: [[[3, ["sandals_m"]], [1, ["shoes_m"]]]],
    slots: { top: { of: WHITES, winter: WINTER, winterShare: 0.4, rough: 0.86, cloth: "poplin", winterCloth: "wool" }, shoe: { of: SANDAL, rough: 0.6 } },
  },
  // ---- everyone's clothes, men
  teeJeans: {
    sex: "male", groups: [[3, "arab"], [2.4, "southAsian"], [1.2, "seAsian"], [0.6, "african"], [0.8, "western"], [1, "gulf"]],
    parts: ["tshirt_m", "jeans_m"], hair: "shown", oneOf: [MENS_SHOES],
    slots: { top: TEE, low: JEANS, shoe: RUNNERS },
  },
  polo: {
    sex: "male", groups: [[3, "arab"], [3, "southAsian"], [1.4, "seAsian"], [0.3, "african"], [0.7, "western"], [0.5, "gulf"]],
    parts: ["polo_m"], hair: "shown", oneOf: [[[1, ["jeans_m"]], [1.3, ["chinos_m"]]], MENS_SHOES],
    slots: { top: { of: CASUAL, second: CASUAL, patterns: [[4, null], [1, pat("hoops", 0.05, 0.12)]], rough: 0.88 }, low: TROUSERS, shoe: RUNNERS },
  },
  shirt: {
    sex: "male", groups: [[3, "arab"], [3.4, "southAsian"], [0.6, "seAsian"], [0.3, "african"], [0.7, "western"]],
    parts: ["shirt_m"], hair: "shown", oneOf: [[[1.3, ["jeans_m"]], [1.4, ["chinos_m"]]], [[2, ["shoes_m"]], [1, ["sneakers_m"]], [0.7, ["sandals_m"]]]],
    slots: { top: SHIRT, low: TROUSERS, shoe: LEATHERS },
  },
  office: {
    sex: "male", groups: [[4, "arab"], [2.4, "southAsian"], [0.8, "western"], [0.5, "seAsian"]],
    parts: ["shirt_m", "chinos_m", "shoes_m"], hair: "shown",
    slots: { top: { of: SHIRTS, second: ["#f6f6f4"], patterns: [[4, null], [1.4, pat("stripes", 0.010, 0.018)]], rough: 0.8 }, low: { of: SUITING, rough: 0.82 }, shoe: LEATHERS },
  },
  suit: {
    sex: "male", groups: [[4, "arab"], [1.4, "southAsian"], [1, "western"]], parts: ["suit_m", "shoes_m"], hair: "shown",
    slots: { top: { of: ["#f0f1f3", "#dfe6ee"], rough: 0.8 }, low: { of: SUITING, rough: 0.8, cloth: "wool" }, over: { of: SUITING, rough: 0.8, cloth: "wool" }, trim: { of: ["#5b1f24", "#23345a", "#3a3f47", "#6a5a2a"], rough: 0.6 }, shoe: LEATHERS },
  },
  sweater: {
    sex: "male", groups: [[3, "arab"], [1.6, "southAsian"], [0.6, "seAsian"], [0.8, "western"], [0.8, "gulf"]],
    parts: ["sweater_m"], hair: "shown", oneOf: [[[1.3, ["jeans_m"]], [1, ["chinos_m"]]], MENS_SHOES],
    slots: { top: { of: ["#2b2f38", "#5d5a50", "#6b2a2c", "#38483c", "#8a8478", "#33486b", "#b7ad9a"], rough: 0.95, cloth: "wool" }, low: TROUSERS, shoe: RUNNERS },
  },
  sport: {
    sex: "male", groups: [[2, "arab"], [2, "gulf"], [1, "western"], [0.8, "seAsian"], [0.8, "southAsian"]],
    parts: ["tshirt_m", "shorts_m", "sneakers_m"], hair: "shown",
    slots: { top: { of: ["#1f5fa0", "#22252b", "#c8402c", "#e9e7e1", "#2c7a6e", "#d8c62e", "#54575c"], rough: 0.7 }, low: { of: ["#1d1f24", "#2b3448", "#3a3d42", "#5a5e66"], rough: 0.75 }, shoe: RUNNERS },
  },
  kameez: {
    sex: "male", groups: [[1, "southAsian"]], parts: ["kameez_m", "shalwar_m", "sandals_m"], hair: "shown",
    slots: { top: { of: ["#cfc6b4", "#e4e1d8", "#7f8a94", "#5d5a50", "#9aa79b", "#3a3f47", "#a08f78", "#c9d2d8"], rough: 0.85 }, low: { of: ["#e4e1d8"], rough: 0.85 }, shoe: { of: SANDAL, rough: 0.6 } },
  },
  coverall: {
    sex: "male", groups: [[6, "southAsian"], [1, "arab"], [0.6, "african"], [0.6, "seAsian"]], parts: ["coverall_m", "shoes_m"], hair: "cap",
    oneOf: [[[2, ["hardhat_m"]], [1.4, ["cap_m"]]]],
    slots: { top: { of: ["#2b4a78", "#3a4f63", "#b5562a", "#5c6166", "#2f5a50"], rough: 0.92 }, head: { of: ["#e8c22a", "#f0f0ee", "#2f62b0", "#d8682a"], rough: 0.45, cloth: "none" }, shoe: LEATHERS },
  },
  hiVis: {
    sex: "male", groups: [[6, "southAsian"], [1, "arab"], [0.5, "african"], [0.8, "seAsian"]], parts: ["shirt_m", "vest_m", "shoes_m"], hair: "cap",
    oneOf: [[[1, ["chinos_m"]], [1.2, ["jeans_m"]]], [[2.4, ["hardhat_m"]], [1, ["cap_m"]]]],
    slots: {
      top: { of: ["#3a4f63", "#5c6166", "#7f8a94", "#2b3448"], rough: 0.92 }, low: TROUSERS,
      over: { of: ["#c6e01c", "#ff6a1a"], second: ["#d9dcde"], rough: 0.6 }, head: { of: ["#e8c22a", "#f0f0ee", "#2f62b0"], rough: 0.45, cloth: "none" }, shoe: LEATHERS,
    },
  },
  // (a patrol's officer: plain navy, of no country's)
  officer: {
    sex: "male", groups: [[3, "gulf"], [1, "arab"]], parts: ["shirt_m", "chinos_m", "shoes_m", "cap_m"], hair: "cap",
    slots: { top: { of: ["#27324a"], rough: 0.88 }, low: { of: ["#1b2233"], rough: 0.86 }, head: { of: ["#1b2233"], rough: 0.9 }, shoe: { of: ["#141416"], rough: 0.45 } },
  },
  rider: {
    sex: "male", groups: [[6, "southAsian"], [1, "seAsian"], [0.6, "arab"]], parts: ["polo_m", "helmet_m", "sneakers_m"], hair: "covered",
    oneOf: [[[1, ["jeans_m"]], [1, ["chinos_m"]]]],
    slots: { top: { of: ["#e2571f", "#1f8f5a", "#c4232c", "#17a2a4", "#6a2c8a"], second: ["#f4f4f2"], rough: 0.8 }, low: { of: ["#1d1f24", "#23262d", "#2b3448"], rough: 0.88 }, head: { of: ["#1a1b1e", "#d9d9d7", "#b0202a"], rough: 0.3, cloth: "none" }, shoe: RUNNERS },
  },
  capTee: {
    sex: "male", groups: [[2, "southAsian"], [1.4, "seAsian"], [1.4, "arab"], [0.8, "gulf"], [0.6, "western"], [0.5, "african"]], parts: ["tshirt_m", "cap_m"], hair: "cap",
    oneOf: [[[1.3, ["jeans_m"]], [1, ["chinos_m"]]], MENS_SHOES],
    slots: { top: TEE, low: JEANS, head: { of: CASUAL, rough: 0.9 }, shoe: RUNNERS },
  },
  // ---- women
  abaya: {
    sex: "female", groups: [[4, "gulf"], [0.8, "arab"]], parts: ["abaya", "flats_f"], hair: "covered", oneOf: [HIJABS],
    slots: { over: { of: BLACKS, rough: 0.86 }, head: { of: BLACKS, rough: 0.86 }, shoe: { of: ["#141416", "#2a1b16"], rough: 0.5 } },
  },
  niqab: {
    sex: "female", groups: [[4, "gulf"], [0.6, "arab"]], parts: ["abaya", "niqab", "hijab_b", "flats_f"], hair: "covered",
    slots: { over: { of: BLACKS, rough: 0.86 }, head: { of: BLACKS, rough: 0.86 }, shoe: { of: ["#141416"], rough: 0.5 } },
  },
  abayaColour: {
    sex: "female", groups: [[4, "gulf"], [1.4, "arab"]], parts: ["abaya", "flats_f"], hair: "covered", oneOf: [HIJABS],
    slots: {
      over: { of: ["#3b3638", "#5e534c", "#2c3340", "#6f6459", "#46403c", "#7d6a62", "#8d8073"], second: ["#c9b48a", "#d8d2c6", "#8a7f74"], rough: 0.72 },
      head: { of: SCARVES, rough: 0.8 }, shoe: { of: ["#141416", "#4a3a30", "#8d7b68"], rough: 0.5 },
    },
  },
  dressHijab: {
    sex: "female", groups: [[4, "arab"], [1, "gulf"], [0.6, "southAsian"], [0.5, "seAsian"]], parts: ["dress_f", "flats_f"], hair: "covered", oneOf: [HIJABS],
    slots: { top: { of: DRESSY, second: ["#d9cfc0", "#1f2026", "#b89a62", "#8d8073"], patterns: [[4, null], [1.4, pat("print", 0.05, 0.1)], [0.6, pat("dots", 0.018, 0.03)]], rough: 0.85 }, head: { of: SCARVES, rough: 0.8 }, shoe: LEATHERS },
  },
  tunicHijab: {
    sex: "female", groups: [[4, "arab"], [1, "gulf"], [0.6, "seAsian"], [0.3, "southAsian"]], parts: ["tunic_f"], hair: "covered",
    oneOf: [HIJABS, [[1, ["jeans_f"]], [1, ["trousers_f"]]], WOMENS_SHOES],
    slots: { top: { of: [...DRESSY, "#c7bfae", "#22252b"], second: ["#d9cfc0", "#1f2026"], patterns: [[4, null], [1, pat("stripes", 0.02, 0.04)], [0.8, pat("print", 0.04, 0.08)]], rough: 0.88 }, low: { of: [...DENIM, "#1c1d21", "#3a3f47"], rough: 0.9 }, head: { of: SCARVES, rough: 0.8 }, shoe: LEATHERS },
  },
  dress: {
    sex: "female", groups: [[2, "arab"], [1, "gulf"], [1, "seAsian"], [0.8, "western"]], parts: ["dress_f"], hair: "shown", oneOf: [WOMENS_HAIR, WOMENS_SHOES],
    slots: { top: { of: DRESSY, second: ["#d9cfc0", "#1f2026", "#b89a62"], patterns: [[3, null], [1.6, pat("print", 0.05, 0.1)], [0.6, pat("dots", 0.018, 0.03)]], rough: 0.85 }, shoe: LEATHERS },
  },
  teeJeansF: {
    sex: "female", groups: [[2, "arab"], [1, "gulf"], [2.6, "seAsian"], [1, "western"], [0.7, "southAsian"], [0.4, "african"]], parts: ["tshirt_f", "jeans_f", "sneakers_f"], hair: "shown", oneOf: [WOMENS_HAIR],
    slots: { top: { of: CASUAL, second: CASUAL, patterns: TEES, rough: 0.9 }, low: JEANS, shoe: RUNNERS },
  },
  blouse: {
    sex: "female", groups: [[2.6, "arab"], [1, "gulf"], [2, "seAsian"], [1, "western"], [1, "southAsian"]], parts: ["blouse_f", "trousers_f", "flats_f"], hair: "shown", oneOf: [WOMENS_HAIR],
    slots: { top: { of: SHIRTS, second: ["#5a7192", "#8a5a50", "#22252b"], patterns: [[3, null], [1, pat("stripes", 0.012, 0.03)], [0.8, pat("print", 0.04, 0.07)]], rough: 0.8 }, low: { of: SUITING, rough: 0.85 }, shoe: LEATHERS },
  },
  blouseHijab: {
    sex: "female", groups: [[4, "arab"], [1.4, "gulf"], [0.6, "seAsian"]], parts: ["blouse_f", "trousers_f", "flats_f"], hair: "covered", oneOf: [HIJABS],
    slots: { top: { of: SHIRTS, second: ["#5a7192", "#8a5a50", "#22252b"], patterns: [[3, null], [1, pat("stripes", 0.012, 0.03)]], rough: 0.8 }, low: { of: SUITING, rough: 0.85 }, head: { of: SCARVES, rough: 0.8 }, shoe: LEATHERS },
  },
  salwar: {
    sex: "female", groups: [[1, "southAsian"]], parts: ["kameez_f", "shalwar_f", "dupatta_f", "flats_f"], hair: "shown", oneOf: [[[2, ["hair_pony"]], [1, ["hair_long"]], [2, ["hair_braid"]]]],
    slots: { top: { of: BRIGHT, second: ["#e8d9a8", "#f0e6d8", "#c49a2a"], patterns: [[2, null], [2, pat("print", 0.03, 0.06)], [0.8, pat("dots", 0.02, 0.04)]], rough: 0.8 }, low: { of: ["#efe8d8", "#1f2026", ...BRIGHT], rough: 0.82 }, over: { of: BRIGHT, second: ["#e8d9a8", "#f0e6d8"], rough: 0.75 }, shoe: LEATHERS },
  },
  saree: {
    sex: "female", groups: [[1, "southAsian"]], parts: ["saree_f", "sareeSkirt_f", "tshirt_f", "flats_f"], hair: "shown", oneOf: [[[2, ["hair_pony"]], [1, ["hair_long"]], [2, ["hair_braid"]]]],
    slots: { over: { of: BRIGHT, second: ["#d8b04a", "#f0e2c0", "#e8c96a"], patterns: [[2, null], [1.4, pat("print", 0.04, 0.08)]], rough: 0.7 }, top: { of: BRIGHT, rough: 0.8 }, shoe: LEATHERS },
  },
  sportF: {
    sex: "female", groups: [[1.6, "arab"], [1.6, "gulf"], [1, "western"], [1, "seAsian"]], parts: ["tshirt_f", "jeans_f", "sneakers_f"], hair: "shown", oneOf: [[[1, ["hair_pony"]]]],
    slots: { top: { of: ["#1f5fa0", "#22252b", "#b83a78", "#e9e7e1", "#2c7a6e"], rough: 0.7 }, low: { of: ["#17181b", "#23262d"], rough: 0.75 }, shoe: RUNNERS },
  },
} as const satisfies Record<string, Dress>;

export type DressName = keyof typeof DRESSES;

/**
 * How many of each are about, by kind of place (shares; they need not add up to 1). About a third
 * of the people out on foot are women; at the works nearly none.
 */
export const MIX: Record<Place, Partial<Record<DressName, number>>> = {
  patrol: { officer: 1 },
  street: {
    dishdasha: 9, dishdashaShemagh: 5, dishdashaCap: 1.5, dishdashaBare: 3,
    teeJeans: 10, polo: 9, shirt: 9, office: 4, suit: 1, sweater: 2, sport: 1, kameez: 4, coverall: 2, hiVis: 2, rider: 2, capTee: 4,
    abaya: 7, niqab: 2, abayaColour: 4, dressHijab: 3, tunicHijab: 4, dress: 2, teeJeansF: 4, blouse: 3, blouseHijab: 2, salwar: 2, saree: 1,
  },
  homes: {
    dishdasha: 10, dishdashaShemagh: 6, dishdashaCap: 3, dishdashaBare: 5,
    teeJeans: 7, polo: 6, shirt: 6, office: 1, sweater: 2, sport: 3, kameez: 4, coverall: 1.5, hiVis: 1, rider: 3, capTee: 3,
    abaya: 8, niqab: 2.5, abayaColour: 5, dressHijab: 3, tunicHijab: 3, dress: 2, teeJeansF: 5, blouse: 1, blouseHijab: 1, salwar: 3, saree: 1.5, sportF: 1,
  },
  souq: {
    dishdasha: 18, dishdashaShemagh: 13, dishdashaCap: 4, dishdashaBare: 4,
    teeJeans: 6, polo: 5, shirt: 7, office: 1, sweater: 1.5, kameez: 7, coverall: 1, capTee: 2,
    abaya: 13, niqab: 5, abayaColour: 6, dressHijab: 4, tunicHijab: 3, dress: 1, teeJeansF: 2, salwar: 3, saree: 2,
  },
  mosque: {
    dishdasha: 24, dishdashaShemagh: 16, dishdashaCap: 9, dishdashaBare: 6,
    teeJeans: 4, polo: 4, shirt: 8, kameez: 12, sweater: 1, abaya: 5, niqab: 2, dressHijab: 1.5, abayaColour: 1.5,
  },
  mall: {
    dishdasha: 13, dishdashaShemagh: 5, dishdashaBare: 5,
    teeJeans: 11, polo: 8, shirt: 7, office: 3, suit: 1.5, sweater: 3, capTee: 3,
    abaya: 10, niqab: 2.5, abayaColour: 8, dressHijab: 4, tunicHijab: 5, dress: 5, teeJeansF: 8, blouse: 5, blouseHijab: 3, salwar: 1.5, saree: 1,
  },
  corniche: {
    dishdasha: 7, dishdashaShemagh: 3, dishdashaBare: 4,
    teeJeans: 10, polo: 6, shirt: 5, sweater: 2, sport: 11, capTee: 5, kameez: 2,
    abaya: 6, niqab: 1, abayaColour: 5, dressHijab: 2, tunicHijab: 4, dress: 3, teeJeansF: 6, salwar: 2, saree: 1, sportF: 7,
  },
  offices: {
    dishdasha: 17, dishdashaShemagh: 6, dishdashaBare: 2,
    teeJeans: 3, polo: 5, shirt: 8, office: 16, suit: 6, sweater: 1, coverall: 1, hiVis: 1, rider: 2,
    abaya: 5, niqab: 0.7, abayaColour: 5, dressHijab: 3, tunicHijab: 3, blouse: 8, blouseHijab: 6, dress: 1, teeJeansF: 1,
  },
  works: {
    coverall: 26, hiVis: 26, teeJeans: 8, polo: 7, shirt: 9, capTee: 9, kameez: 5, rider: 2, office: 1.5, dishdasha: 2,
    // (few, and from the offices there)
    blouseHijab: 0.3, tunicHijab: 0.3, abaya: 0.3, blouse: 0.25, teeJeansF: 0.2,
  },
};

/** at the wheel: more Kuwaitis, more men, no motorcycle riders or joggers (times the street's own mix) */
const DRIVERS: Partial<Record<DressName, number>> = { rider: 0, sport: 0, sportF: 0, hiVis: 0.2, coverall: 0.3, dishdasha: 2, dishdashaShemagh: 2, dishdashaBare: 1.6, salwar: 0.2, saree: 0.1 };

/** who a person's errand makes them: a jogger is dressed for it, someone off to work mostly for work */
const JOGGERS: Partial<Record<DressName, number>> = { sport: 6, sportF: 3 };

// ---- a person from a seed ------------------------------------------------------------------------

const choose = <T>(r: () => number, list: Weighted<T>): T => {
  let sum = 0;
  for (const [w] of list) sum += w;
  let x = r() * sum;
  for (const [w, t] of list) { x -= w; if (x <= 0) return t; }
  return list[list.length - 1]![1];
};
const pickOf = <T>(r: () => number, list: readonly T[]): T => list[Math.floor(r() * list.length) % list.length]!;
const between = (r: () => number, a: readonly [number, number]) => a[0] + r() * (a[1] - a[0]);

/** a skin tone, a little less orange than the painted bodies' (the photographed skin has its own red) */
function skinTone(t: number): string {
  const n = parseInt(skinColor(t).slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255], grey = c[0]! * 0.3 + c[1]! * 0.59 + c[2]! * 0.11;
  return `#${c.map(v => Math.round(v + (grey - v) * 0.16).toString(16).padStart(2, "0")).join("")}`;
}

export interface Where {
  place?: Place;
  /** the cooler months: darker, heavier dishdashas, sweaters */
  winter?: boolean;
  jogging?: boolean;
  /** at the wheel of a car */
  driving?: boolean;
  /** getting on in years, or not (if it matters) */
  elder?: boolean;
  /** only a man or a woman */
  sex?: Sex;
  /** (the place isn't known for certain yet: it will be in a moment) */
  unsure?: boolean;
  /** in this, whatever people wear there */
  dress?: DressName;
}

/** What someone wears at a place (every dress there, weighed). */
export function mixAt(w: Where): Weighted<DressName> {
  const m = w.jogging ? JOGGERS : MIX[w.place ?? "street"];
  return (Object.entries(m) as [DressName, number][])
    .filter(([d]) => !w.sex || DRESSES[d].sex === w.sex)
    .map(([d, k]) => [(d === "sweater" ? (w.winter ? k * 2.2 : 0) : k) * (w.driving ? (DRIVERS[d] ?? 1) : 1), d] as const);
}

/** How many of the people at a place are women, 0 … 1. */
export function womenShare(w: Where): number {
  let women = 0, all = 0;
  for (const [k, d] of mixAt({ ...w, sex: undefined })) { all += k; if (DRESSES[d].sex === "female") women += k; }
  return all ? women / all : 0;
}

/** no shorts, no helmet, no hi-vis vest: what men don't go to pray in */
const NOT_TO_PRAY = new Set(["shorts_m", "helmet_m", "hardhat_m", "vest_m"]);
/** Is someone dressed for a mosque: a woman's hair covered, a man in ordinary modest clothes? (Someone without the kit's clothes is.) */
export function modest(p: BodyParams): boolean {
  const w = p.look.wear;
  if (!w) return true;
  return DRESSES[w.dress].sex === "female" ? DRESSES[w.dress].hair === "covered" : !w.figure.parts.some(n => NOT_TO_PRAY.has(n));
}

/** A person's clothes and face, from a seed: the same seed and place always give the same. */
export function wearFor(seed: number, where: Where = {}): Wear & { sex: Sex; skin: number; age: number } {
  const r = rng(seed ^ 0x3a51c7);
  const drawn = choose(r, mixAt(where)), name = where.dress ?? drawn;
  const d: Dress = DRESSES[name];
  const group = choose(r, d.groups);
  const folk = FOLK[group];
  const man = d.sex === "male";
  // most of those out are in their twenties to forties
  const years = (r() + r()) / 2;
  const age = where.elder ? 58 + Math.floor(years * 20) : 18 + Math.floor(years * (where.elder === false ? 40 : 52));
  const old = Math.min(1, Math.max(0, (age - 34) / 34));
  const grey = age > 42 ? Math.min(1, ((age - 42) / 24) * (0.5 + r())) : 0;
  const hair = grey > 0.85 ? WHITE : grey > 0.4 ? GREY : choose(r, folk.hair);
  // ---- the face
  const around = () => (r() + r() + r() - 1.5) / 1.5;
  const nose = between(r, folk.nose);
  const ways = [
    old * (0.5 + 0.5 * r()), between(r, folk.african), between(r, folk.asian),
    man ? nose : nose * 0.35, around() * 0.6 + between(r, folk.african) * 0.2,
    man ? around() * 0.8 : -0.25 + around() * 0.4, around() * 0.8, around() * 0.8, around() * 0.8,
    (man ? 0 : 0.25) + around() * 0.6, (man ? 0 : 0.15) + around() * 0.5, around() * 0.7,
  ].map(v => Math.round(v * 100) / 100);
  // which photographed skin: young, middle-aged, old, and a second young one
  const face = man ? (age > 54 ? 2 : age > 36 ? 1 : r() < 0.5 ? 0 : 3) : age > 42 ? 1 : pickOf(r, [0, 2, 3]);
  // ---- beard
  const b = folk.beards;
  const kind = man ? choose(r, [[b.trimmed, "trimmed"], [b.full, "full"], [b.tache, "tache"], [b.stubble, "stubble"], [Math.max(0.05, 1 - b.trimmed - b.full - b.tache - b.stubble), "none"]] as const) : "none";
  const beard = { trimmed: 0.86, full: 0.97, tache: 0.1, stubble: 0.36, none: 0.06 }[kind] * (man ? 1 : 0);
  const tache = { trimmed: 0.9, full: 0.95, tache: 0.96, stubble: 0.34, none: 0.06 }[kind] * (man ? 1 : 0);
  const thick = { trimmed: 0.004, full: 0.013, tache: 0, stubble: 0, none: 0 }[kind];
  // ---- hair
  const parts: string[] = [...d.parts];
  for (const list of d.oneOf ?? []) parts.push(...choose(r, list));
  let scalp = 0.92, cap = 0.004;
  if (man && d.hair === "shown") {
    const bald = age > 38 && r() < 0.25;
    if (bald) { scalp = 0.35 + r() * 0.2; cap = 0; }
    else {
      const cut = choose(r, group === "african" ? CUTS.tight : age < 40 ? CUTS.young : CUTS.older);
      if (cut === "crop") cap = 0.006 + r() * 0.006;
      else { parts.push(cut); cap = 0; scalp = 1; }
    }
  } else if (man) cap = 0;
  else { scalp = 0.95; cap = d.hair === "shown" ? 0.002 : 0; }
  // ---- glasses
  if (name !== "rider" && r() < (age > 45 ? 0.28 : 0.11)) parts.push(man ? "glasses_m" : "glasses_f");
  else if (name !== "rider" && name !== "niqab" && r() < 0.12) parts.push(man ? "shades_m" : "shades_f");
  // ---- colours
  const skin = between(r, folk.skin);
  const slots: Paint["slots"] = {};
  for (const [slot, c] of Object.entries(d.slots) as [SlotName, SlotChoice][]) {
    const wintry = where.winter && c.winter && r() < (c.winterShare ?? 0.5);
    const p = c.patterns ? choose(r, c.patterns) : null;
    slots[slot] = {
      colour: pickOf(r, wintry ? c.winter! : c.of), rough: c.rough,
      ...((wintry && c.winterCloth) || c.cloth ? { cloth: (wintry && c.winterCloth) || c.cloth } : {}),
      ...(c.second ? { second: pickOf(r, c.second) } : {}),
      ...(p ? { pattern: p.pattern, size: Math.round(between(r, p.size) * 1000) / 1000 } : {}),
    };
  }
  // a shalwar kameez is usually all one cloth
  if (name === "kameez") slots.low = { ...slots.low!, colour: slots.top!.colour };
  if (name === "coverall") slots.low = { ...slots.top! };
  slots.skin = { colour: skinTone(skin), rough: 0.56 };
  slots.hair = { colour: hair, rough: 0.8 };
  // glasses' frames and lenses, where the dress has nothing of its own there
  slots.gear ??= { colour: "#101013", rough: 0.3 };
  const madeUp = !man && r() < 0.55;
  return {
    sex: d.sex, skin, age, dress: name, group,
    figure: { parts, face, ways, hair: cap, beard: thick, tache: kind === "tache" || kind === "trimmed" || kind === "full" ? 0.0035 : 0 },
    paint: {
      slots, hair, brows: man ? 0.9 : 0.8, otherBrows: r() < 0.4, scalp, beard, tache,
      // (under a hijab, a band the colour of it)
      ...(d.hair === "covered" && !man ? { scalpColour: slots.head!.colour } : {}),
      ...(madeUp ? { lips: pickOf(r, ["#8a2f35", "#a8484a", "#7a2a3a", "#b0605a"]), lipsBy: 0.35 + r() * 0.35 } : {}),
    },
  };
}

/** how tall people are where they come from, against the average, cm */
const TALL: Record<Group, number> = { gulf: 0, arab: 0, southAsian: -4, seAsian: -8, african: 1, western: 3 };

/** Someone out at a place in Kuwait, from a seed: their body, face and clothes. */
export function personFor(seed: number, where: Where = {}): BodyParams {
  const { sex, skin, age, ...wear } = wearFor(seed, where);
  const p = fromSeed(seed, sex);
  p.height = Math.min(HEIGHT.max, Math.max(HEIGHT.min, p.height + TALL[wear.group]));
  // people fill out with the years; joggers less so
  p.weight = Math.min(1, Math.max(-1, p.weight + (age - 32) * 0.006 - (where.jogging ? 0.3 : 0)));
  const s = wear.paint.slots;
  p.look = {
    ...p.look, skin, wear,
    top: { ...p.look.top, color: (s.top ?? s.over)!.colour, color2: (s.top ?? s.over)!.second ?? p.look.top.color2 },
    bottom: { ...p.look.bottom, color: s.low?.colour ?? p.look.bottom.color },
    shoes: s.shoe?.colour ?? p.look.shoes,
  };
  return p;
}

/** The clothes to put on someone: theirs, or (someone made without any) some made up from what they are. */
export function wearOf(p: BodyParams): Wear {
  // (a man's clothes don't go on a woman, nor hers on him)
  if (p.look.wear && DRESSES[p.look.wear.dress].sex === p.sex) return p.look.wear;
  // (by what the panel's skin and colours don't change, or every step of them would be somebody else)
  const { top, bottom } = p.look, s = JSON.stringify([p.sex, top.sleeve, bottom.length, p.shoulders, p.legs, p.arms, p.head]);
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0;
  const { dress, group, figure, paint } = wearFor(h, { sex: p.sex });
  return { dress, group, figure, paint };
}

/** The colours to paint them with: their clothes' own, but the skin and colours the look asks for. */
export function paintOf(look: Look, w: Wear): Paint {
  const slots = { ...w.paint.slots, skin: { colour: skinTone(look.skin), rough: 0.56 } };
  if (look.wear === w) {
    const over = !slots.top;
    if (slots.top) slots.top = { ...slots.top, colour: look.top.color };
    else if (over && slots.over) slots.over = { ...slots.over, colour: look.top.color };
    if (slots.low) slots.low = { ...slots.low, colour: look.bottom.color };
    if (slots.shoe) slots.shoe = { ...slots.shoe, colour: look.shoes };
  }
  return { ...w.paint, slots };
}

/** The mesh of someone with this build in these clothes. */
export function figureOf(p: BodyParams, w: Wear): Figure {
  return { ...w.figure, sex: p.sex === "female" ? "f" : "m", heavy: Math.max(0, p.weight), thin: Math.max(0, -p.weight), muscle: p.muscle };
}
