/**
 * The boats that can be taken out: how each floats, pushes, drags, slides and turns. All in the boat's own frame: +z the bow,
 * +x its left hand (port), y up from the waterline it lies at when it's still. Pure numbers (no three.js): BoatModel.ts flies by them,
 * the drawn boats (world/real/sea) are built to them.
 */
export type BoatKind = "speedboat" | "jetski" | "skiff" | "dhow";
export const BOAT_KINDS: readonly BoatKind[] = ["speedboat", "skiff", "jetski", "dhow"];

export interface BoatSpec {
  kind: BoatKind;
  /** as it's called on the screen */
  name: { en: string; ar: string };
  length: number; beam: number;
  /** kg, with somebody aboard */
  mass: number;
  /** how deep the keel lies, still, and how far the rail stands out of the water, m */
  draft: number; rail: number;
  /** its fastest, m/s, on flat water; and where its bow stands highest before it's up and planing (0: it never planes) */
  top: number; hump: number;
  /** the push from standing, times its weight (it falls off toward the top speed by `fade`), and what share of it there is astern */
  push: number; fade: number; astern: number;
  /** how quickly the engine takes up what's asked, s */
  spool: number;
  /** the engine: revolutions a minute ticking over and flat out */
  rpm: [number, number];
  /** where the water's pushed from (z), and how far below the waterline; how far the drive (or the rudder) swings, rad */
  drive: { z: number; y: number; swing: number };
  /** what the rudder does by itself with the boat's way on it (next to nothing on a jet: it only steers under power) */
  rudder: number;
  /** how it turns: the fastest it's put round slowly, rad/s; the hardest fast, g; how quickly it gets there, rad/s² */
  turn: [number, number, number];
  /** how hard it holds its line sideways (a second, per m/s of way), and the most it holds with, times its weight: past it, it slides */
  grip: number; hold: number;
  /** how it keeps from spinning, a second, and per m/s of way */
  steady: [number, number];
  /** how it leans in a turn, rad per g (+ into it; − out of it, as a heavy hull does) */
  lean: number;
  /** how much of its weight the water carries by its speed alone at the top, and how far its bow comes up over the hump, rad */
  plane: number; squat: number;
  /** how much of a short sea it goes through and not over, at speed, 0 … 1 */
  cuts: number;
  /** how far under its drawn waterline it sits with somebody on it, m (none: right at it) */
  sits?: number;
  /** its bottom as it's drawn, over that waterline: along the keel at five places from its stern to its bow, and out to the side there, m (none: as it floats) */
  floor?: [keel: readonly number[], side: readonly number[]];
  /** where whoever's at the helm has their hips or feet (y over the still waterline), and how they are: sat, standing, astride */
  helm: { at: [number, number, number]; way: "sit" | "stand" | "astride" };
}

export const BOATS: Record<BoatKind, BoatSpec> = {
  speedboat: {
    kind: "speedboat", name: { en: "Speedboat", ar: "طرّاد سريع" }, length: 7.4, beam: 2.45, mass: 1750, draft: 0.42, rail: 0.86, top: 23.5, hump: 4.3,
    push: 0.4, fade: 0.42, astern: 0.3, spool: 0.55, rpm: [750, 5400], drive: { z: -3.75, y: -0.5, swing: 0.5 }, rudder: 0.8, turn: [0.62, 0.72, 1.5], grip: 0.17, hold: 1, steady: [0.5, 0.02],
    lean: 0.42, plane: 0.8, squat: 0.05, cuts: 0.72, floor: [[-0.42, -0.43, -0.43, -0.32, 0.29], [-0.17, -0.15, -0.1, 0.13, 0.65]], helm: { at: [-0.52, 0.72, -0.36], way: "sit" },
  },
  jetski: {
    kind: "jetski", name: { en: "Jet Ski", ar: "جت سكي" }, length: 3.3, beam: 1.2, mass: 430, draft: 0.26, rail: 0.42, top: 27, hump: 3.1,
    push: 0.62, fade: 0.46, astern: 0.2, spool: 0.28, rpm: [1300, 7600], drive: { z: -1.55, y: -0.3, swing: 0.42 }, rudder: 0.12, turn: [1.25, 0.95, 3.4], grip: 0.2, hold: 1.2, steady: [0.9, 0.02],
    lean: 0.5, plane: 0.78, squat: 0.06, cuts: 0.86, sits: 0.08, floor: [[-0.24, -0.27, -0.26, -0.12, 0.22], [-0.1, -0.1, -0.05, 0.1, 0.35]], helm: { at: [0, 0.62, -0.32], way: "astride" },
  },
  skiff: {
    kind: "skiff", name: { en: "Fishing Boat", ar: "طرّاد صيد" }, length: 6.4, beam: 2.05, mass: 980, draft: 0.3, rail: 0.7, top: 14, hump: 3.9,
    push: 0.27, fade: 0.4, astern: 0.32, spool: 0.7, rpm: [800, 5000], drive: { z: -3.3, y: -0.42, swing: 0.55 }, rudder: 0.6, turn: [0.6, 0.5, 1.1], grip: 0.21, hold: 0.8, steady: [0.5, 0.03],
    lean: 0.24, plane: 0.7, squat: 0.05, cuts: 0.6, floor: [[-0.3, -0.32, -0.31, -0.23, 0.37], [-0.12, -0.12, -0.06, 0.13, 0.65]], helm: { at: [0, 0.02, -0.72], way: "stand" },
  },
  dhow: {
    kind: "dhow", name: { en: "Wooden Dhow", ar: "بوم خشبي" }, length: 14.5, beam: 4.3, mass: 21000, draft: 1.15, rail: 1.45, top: 5.4, hump: 0,
    push: 0.07, fade: 0.35, astern: 0.5, spool: 1.3, rpm: [420, 1500], drive: { z: -5.9, y: -0.7, swing: 0.62 }, rudder: 1.5, turn: [0.19, 0.1, 0.6], grip: 0.4, hold: 0.3, steady: [0.35, 0.12],
    lean: -0.32, plane: 0, squat: 0, cuts: 0.12, helm: { at: [0, 1.62, -5.35], way: "stand" },
  },
};
