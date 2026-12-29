import type { RoadClass, TileRoad } from "../types";

/** The look of Kuwait's roads, by class: colours (sRGB, as the road material reads them) and sizes. */
export const C = {
  asphalt: "#47474a",
  asphaltOld: "#525150",
  white: "#e9e7df",
  yellow: "#e0b526",
  paving: "#c9c1b0",
  pavingGrey: "#b4b0a8",
  sand: "#c2ab80",
  gravel: "#b3a287",
  grass: "#5d6e34",
  /** kerbs, painted yellow and black, or plain */
  kerbYellow: "#d9b62c",
  kerbBlack: "#26282b",
  kerbPlain: "#aaa497",
  concrete: "#bdb6a8",
  concreteDark: "#8f897e",
  barrier: "#b8b1a3",
  wall: "#c2b9a6",
} as const;

/** heights over the road's own surface height (ys), m */
export const H = {
  /** the asphalt over the ground under it */
  road: 0.05,
  /** paint over the asphalt */
  paint: 0.014,
  /** a kerb's top over the asphalt */
  kerb: 0.15,
  /** a pavement's, a median's, an island's top over the asphalt */
  raised: 0.13,
  /** a bridge deck's depth under its surface */
  deck: 1.6,
  /** a parapet's height over the deck */
  parapet: 0.9,
} as const;

/** a kerb's width, m */
export const KERB_W = 0.3;

export interface Style {
  /** lower is more important (wins where two overlap) */
  rank: number;
  /** a motorway-like road: no kerbs, gravel shoulders, edge lines */
  fast: boolean;
  /** the corner radius where it meets another road, m */
  radius: number;
  /** painted: "full" (edge and lane lines), "lanes" (lane and centre lines only), "centre", "none" */
  paint: "full" | "lanes" | "centre" | "none";
  /** the pavement (urban) or verge (country) beside it, m */
  side: number;
}

const BASE: Record<RoadClass, Style> = {
  motorway: { rank: 0, fast: true, radius: 2, paint: "full", side: 3 },
  motorway_link: { rank: 0.5, fast: true, radius: 2, paint: "full", side: 2.5 },
  trunk: { rank: 1, fast: true, radius: 6, paint: "full", side: 3 },
  trunk_link: { rank: 1.5, fast: true, radius: 4, paint: "full", side: 2.5 },
  primary: { rank: 2, fast: false, radius: 12, paint: "full", side: 3 },
  primary_link: { rank: 2.5, fast: false, radius: 8, paint: "full", side: 2 },
  secondary: { rank: 3, fast: false, radius: 10, paint: "lanes", side: 3 },
  secondary_link: { rank: 3.5, fast: false, radius: 8, paint: "lanes", side: 2 },
  tertiary: { rank: 4, fast: false, radius: 8, paint: "lanes", side: 2.5 },
  tertiary_link: { rank: 4.5, fast: false, radius: 6, paint: "lanes", side: 2 },
  unclassified: { rank: 5, fast: false, radius: 6, paint: "centre", side: 2.5 },
  residential: { rank: 6, fast: false, radius: 5, paint: "centre", side: 2.5 },
  living_street: { rank: 7, fast: false, radius: 4, paint: "none", side: 2 },
  service: { rank: 8, fast: false, radius: 2.5, paint: "none", side: 0 },
};

export const styleOf = (cls: RoadClass): Style => BASE[cls] ?? BASE.residential;

/** a small whole-number hash, the same in every tile */
export function hash(n: number): number {
  let h = (n | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** a street's own number: the same all along it (its name's, or its way's where it has none) */
export function streetHash(r: TileRoad): number {
  if (!r.name) return hash(r.way);
  let h = 7;
  for (let i = 0; i < r.name.length; i++) h = (Math.imul(h, 31) + r.name.charCodeAt(i)) | 0;
  return hash(h);
}

/** how old a street's asphalt looks, 1 (just laid) to 14; 15: broken away at its edges (nobody keeps it up). The main roads are relaid more often */
export function ageOf(r: TileRoad, urban: boolean): number {
  const st = styleOf(r.cls), h = streetHash(r);
  if (r.cls === "service") return urban ? 5 + Math.floor(h * 8.9) : 15;
  if (!urban && !st.fast && st.rank >= 5) return h < 0.6 ? 15 : 11;
  const [lo, hi] = st.fast ? [2, 7] : st.rank < 4 ? [2, 9] : st.rank < 5 ? [3, 11] : [2, 13];
  return lo + Math.floor(h * (hi - lo + 0.99));
}

/**
 * How the blocks of a pavement are laid (roadLook.ts): 1 … 7 plain with a border, 8 … 15 with a band across it
 * every few metres; odd ones in herringbone, even in rows; and by pairs grey, buff with red, grey with red, sand with dark grey.
 */
export function pavingOf(n: number): number {
  const h = hash(n ^ 0x51ab), way = h < 0.4 ? 0 : h < 0.62 ? 1 : h < 0.82 ? 2 : 3, look = way * 2 + (hash(n + 77) < 0.55 ? 1 : 0) + (hash(n + 191) < 0.3 ? 8 : 0);
  return look || 2;
}
/** what's planted in a bed: 1 … 5 grass, 6 … 10 gravel, 11 … 15 watered soil */
export function bedOf(n: number): number {
  const h = hash(n ^ 0x3c5e);
  return h < 0.42 ? 3 : h < 0.55 ? 7 : h < 0.68 ? 9 : 13;
}

/** a residential street has a centre line about half the time (the same street the same everywhere) */
export function painted(r: TileRoad): boolean {
  const st = styleOf(r.cls);
  if (st.paint === "none") return false;
  if (r.cls === "residential" || r.cls === "unclassified") return r.width >= 6.5 && hash(r.way) < 0.5;
  return true;
}

/** which areas count as town (kerbs and pavements, not sand shoulders) */
export const TOWN = new Set(["residential", "commercial", "retail", "industrial", "mall", "school", "hospital", "mosque", "market", "parking", "supermarket", "fuel", "stadium", "park", "cemetery"]);
