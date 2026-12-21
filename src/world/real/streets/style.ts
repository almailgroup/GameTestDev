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
  gravel: "#b9a27a",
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

/** a residential street has a centre line about half the time (the same street the same everywhere) */
export function painted(r: TileRoad): boolean {
  const st = styleOf(r.cls);
  if (st.paint === "none") return false;
  if (r.cls === "residential" || r.cls === "unclassified") return r.width >= 6.5 && hash(r.way) < 0.5;
  return true;
}

/** which areas count as town (kerbs and pavements, not sand shoulders) */
export const TOWN = new Set(["residential", "commercial", "retail", "industrial", "mall", "school", "hospital", "mosque", "market", "parking", "supermarket", "fuel", "stadium", "park", "cemetery"]);
