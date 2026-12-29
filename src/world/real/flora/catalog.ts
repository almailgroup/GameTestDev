/**
 * Real-size Kuwait's trees, shrubs and small things: the models it draws (public/assets/trees/ and
 * public/assets/props/, made from Sketchfab models under CC BY 4.0: see the CREDITS.md in each), and
 * how far each is drawn at each level of detail. No three.js here: the planner (plan.ts) runs in a worker.
 *
 * Every model is drawn three ways: in full (lod0) close by, lighter (lod1) farther, and beyond that,
 * out to `far`, as an impostor: a picture of it baked once from the side (two ways, crossed) and from
 * above, that fades from one to the other with the angle it's seen at. (`far` 0: not drawn beyond lod1.)
 */

export interface FloraModel {
  file: string;
  dir: "trees" | "props";
  /** the full model within this (m), the lighter one within `lod1`, the impostor within `far` */
  lod0: number;
  lod1: number;
  far: number;
  /** close by it casts a shadow */
  shadow: boolean;
  /** palms: the height of the trunk to the crown in the model (m): a palm grows its trunk, not its crown */
  crown?: number;
  /** a solid trunk (or body) in the physics: its half width (m) and how much of its height (share) */
  solid?: [number, number];
  /** where the impostor's picture from above lies, as a share of the model's height (default 0.6) */
  topAt?: number;
  /** grows in beds: its colour drifts from place to place (olive to rust), so a bed of it isn't one flat green */
  bed?: boolean;
}

/** every model, in a fixed order (a plan's arrays are by this index) */
export const FLORA: readonly FloraModel[] = [
  // the palms
  { file: "date-palm-juvenile", dir: "trees", lod0: 40, lod1: 140, far: 700, shadow: true, crown: 1.1, topAt: 0.75 },
  { file: "date-palm-adult", dir: "trees", lod0: 50, lod1: 170, far: 1500, shadow: true, crown: 5.2, solid: [0.22, 0.6], topAt: 0.8 },
  { file: "date-palm-old", dir: "trees", lod0: 50, lod1: 170, far: 1500, shadow: true, crown: 14.5, solid: [0.24, 0.8], topAt: 0.88 },
  { file: "date-palm-dead", dir: "trees", lod0: 40, lod1: 150, far: 900, shadow: true, crown: 5.5, solid: [0.2, 0.9], topAt: 0.9 },
  { file: "fan-palm-adult", dir: "trees", lod0: 50, lod1: 170, far: 1500, shadow: true, crown: 7.7, solid: [0.25, 0.7], topAt: 0.82 },
  { file: "fan-palm-old", dir: "trees", lod0: 50, lod1: 170, far: 1500, shadow: true, crown: 12, solid: [0.25, 0.8], topAt: 0.88 },
  { file: "canary-palm", dir: "trees", lod0: 50, lod1: 170, far: 1500, shadow: true, crown: 7, solid: [0.45, 0.55], topAt: 0.75 },
  // the other trees and the shrubs
  { file: "tamarisk-adult", dir: "trees", lod0: 35, lod1: 120, far: 600, shadow: true },
  { file: "tamarisk-old", dir: "trees", lod0: 40, lod1: 150, far: 1000, shadow: true, solid: [0.25, 0.4] },
  { file: "fig", dir: "trees", lod0: 40, lod1: 140, far: 800, shadow: true, solid: [0.15, 0.4] },
  { file: "bauhinia", dir: "trees", lod0: 40, lod1: 150, far: 1000, shadow: true, solid: [0.15, 0.4] },
  { file: "frangipani", dir: "trees", lod0: 35, lod1: 120, far: 500, shadow: true },
  /** (a narrow-leaved, dense bush: Kuwait's clipped conocarpus hedges and small trees) */
  { file: "willow-hedge", dir: "trees", lod0: 35, lod1: 120, far: 700, shadow: true },
  { file: "duranta", dir: "trees", lod0: 25, lod1: 80, far: 320, shadow: false },
  { file: "hibiscus", dir: "trees", lod0: 25, lod1: 80, far: 320, shadow: false },
  { file: "bottlebrush", dir: "trees", lod0: 20, lod1: 60, far: 200, shadow: false },
  // the desert
  { file: "scrub-dry", dir: "props", lod0: 40, lod1: 110, far: 320, shadow: false },
  { file: "grass-dry", dir: "props", lod0: 30, lod1: 80, far: 0, shadow: false },
  { file: "rock-tan", dir: "props", lod0: 40, lod1: 130, far: 300, shadow: true },
  { file: "rock-red", dir: "props", lod0: 40, lod1: 130, far: 300, shadow: true },
  { file: "rock-pale", dir: "props", lod0: 40, lod1: 130, far: 300, shadow: true },
  { file: "camel", dir: "props", lod0: 40, lod1: 170, far: 500, shadow: true },
  { file: "camel-dark", dir: "props", lod0: 40, lod1: 170, far: 500, shadow: true },
  { file: "bedouin-tent", dir: "props", lod0: 60, lod1: 260, far: 1000, shadow: true, solid: [1.6, 0.6] },
  { file: "generator", dir: "props", lod0: 30, lod1: 120, far: 300, shadow: true },
  // the town
  { file: "ac-unit", dir: "props", lod0: 25, lod1: 90, far: 260, shadow: false },
  { file: "water-tank", dir: "props", lod0: 30, lod1: 120, far: 420, shadow: true },
  { file: "dish", dir: "props", lod0: 25, lod1: 100, far: 260, shadow: false },
  { file: "dumpster", dir: "props", lod0: 30, lod1: 110, far: 300, shadow: true, solid: [0.8, 1] },
  { file: "plastic-chair", dir: "props", lod0: 20, lod1: 70, far: 150, shadow: false },
  { file: "gas-cylinder", dir: "props", lod0: 20, lod1: 60, far: 150, shadow: false },
  { file: "tyres", dir: "props", lod0: 25, lod1: 90, far: 200, shadow: false },
  { file: "traffic-cone", dir: "props", lod0: 20, lod1: 80, far: 200, shadow: false },
  { file: "jersey", dir: "props", lod0: 30, lod1: 150, far: 420, shadow: true, solid: [0.3, 1] },
  { file: "bench", dir: "props", lod0: 25, lod1: 100, far: 250, shadow: true },
  { file: "bus-shelter", dir: "props", lod0: 40, lod1: 160, far: 600, shadow: true },
  // the streets' own (ours: tools/build-street-props.mjs); the little ones drawn close by only
  { file: "litter-bin", dir: "props", lod0: 25, lod1: 90, far: 0, shadow: true },
  { file: "power-box", dir: "props", lod0: 25, lod1: 130, far: 0, shadow: true, solid: [0.45, 1] },
  { file: "planter", dir: "props", lod0: 110, lod1: 110, far: 0, shadow: true, solid: [0.4, 1] },
  { file: "bollard", dir: "props", lod0: 25, lod1: 80, far: 0, shadow: true, solid: [0.12, 1] },
  { file: "water-cooler", dir: "props", lod0: 25, lod1: 120, far: 0, shadow: true, solid: [0.5, 0.65] },
  { file: "skip", dir: "props", lod0: 30, lod1: 170, far: 0, shadow: true, solid: [1, 1] },
  { file: "tree-pit", dir: "props", lod0: 80, lod1: 80, far: 0, shadow: false },
  { file: "end-board", dir: "props", lod0: 160, lod1: 160, far: 0, shadow: true, solid: [0.1, 1] },
  { file: "mupi-a", dir: "props", lod0: 180, lod1: 180, far: 0, shadow: true, solid: [0.12, 1] },
  { file: "mupi-b", dir: "props", lod0: 180, lod1: 180, far: 0, shadow: true, solid: [0.12, 1] },
  { file: "billboard-a", dir: "props", lod0: 90, lod1: 450, far: 1200, shadow: true, solid: [0.3, 0.6] },
  { file: "billboard-b", dir: "props", lod0: 90, lod1: 450, far: 1200, shadow: true, solid: [0.3, 0.6] },
  // the shore
  { file: "beach-umbrella", dir: "props", lod0: 40, lod1: 150, far: 600, shadow: true, topAt: 0.85 },
  { file: "fishing-boat", dir: "props", lod0: 60, lod1: 250, far: 1200, shadow: true },
  // the marsh (ours: tools/build-reeds.mjs): a stand of common reed some 8 m across
  { file: "reeds", dir: "trees", lod0: 45, lod1: 150, far: 1100, shadow: false, topAt: 0.7, bed: true },
];

export type FloraName =
  | "date-palm-juvenile" | "date-palm-adult" | "date-palm-old" | "date-palm-dead" | "fan-palm-adult" | "fan-palm-old" | "canary-palm"
  | "tamarisk-adult" | "tamarisk-old" | "fig" | "bauhinia" | "frangipani" | "willow-hedge" | "duranta" | "hibiscus" | "bottlebrush"
  | "scrub-dry" | "grass-dry" | "rock-tan" | "rock-red" | "rock-pale" | "camel" | "camel-dark" | "bedouin-tent" | "generator"
  | "ac-unit" | "water-tank" | "dish" | "dumpster" | "plastic-chair" | "gas-cylinder" | "tyres" | "traffic-cone" | "jersey" | "bench" | "bus-shelter"
  | "litter-bin" | "power-box" | "planter" | "bollard" | "water-cooler" | "skip" | "tree-pit" | "end-board" | "mupi-a" | "mupi-b" | "billboard-a" | "billboard-b"
  | "beach-umbrella" | "fishing-boat" | "reeds";

/** a model's index by its name */
export const F = Object.fromEntries(FLORA.map((m, i) => [m.file, i])) as Record<FloraName, number>;

/** the numbers each instance takes in a plan's arrays: x, y, z (world), yaw, scale across, scale up */
export const STRIDE = 6;

/** a phone draws each level this much nearer (and plants fewer: see plan.ts) */
export const PHONE_RANGE = 0.6;

/** the most a tile may hold (a test keeps every real tile within it) */
export const TILE_MAX = { desktop: 16000, phone: 8000 };

/** the heights the models are made at (m): what a plan's scales are of (palms: see `crown`) */
export const MODEL_H: Record<FloraName, number> = {
  "date-palm-juvenile": 2.96, "date-palm-adult": 8.43, "date-palm-old": 17.98, "date-palm-dead": 5.73, "fan-palm-adult": 10.48, "fan-palm-old": 14.7,
  "canary-palm": 12.18, "tamarisk-adult": 2.97, "tamarisk-old": 4.16, fig: 3.48, bauhinia: 5.07, frangipani: 2.98, "willow-hedge": 1.55, duranta: 1.79,
  hibiscus: 2.51, bottlebrush: 0.93, "scrub-dry": 0.9, "grass-dry": 0.7, "rock-tan": 0.7, "rock-red": 0.55, "rock-pale": 0.6, camel: 2.1, "camel-dark": 2.2,
  "bedouin-tent": 4.1, generator: 1.55, "ac-unit": 0.66, "water-tank": 1.6, dish: 1, dumpster: 1.3, "plastic-chair": 0.83, "gas-cylinder": 0.62, tyres: 0.24,
  "traffic-cone": 0.72, jersey: 0.81, bench: 0.9, "bus-shelter": 2.9,
  "litter-bin": 1.1, "power-box": 1.42, planter: 0.5, bollard: 0.8, "water-cooler": 2.17, skip: 1.25, "tree-pit": 0.07, "end-board": 1.2, "mupi-a": 2.5, "mupi-b": 2.5, "billboard-a": 10.2, "billboard-b": 10.2,
  "beach-umbrella": 2.5, "fishing-boat": 6.5, reeds: 3.2,
};
