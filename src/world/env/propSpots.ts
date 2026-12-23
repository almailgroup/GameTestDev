import * as THREE from "three";

/**
 * Where the world's small things stand that the prop layer (`Props`) draws as real models close by:
 * desert scrub, dry grass and rocks, camels, Bedouin tents, the camps' chairs, generators and gas
 * cylinders, old tyres, rooftop water tanks, dishes and AC condensers, dumpsters, jersey barriers,
 * traffic cones, benches, café furniture and parasols, bollards, sheep. The Kit's builders write each one down here (`Kit.prop`) as they draw its plain shape, which is what's seen from
 * afar, or everywhere if the models never load. Close by, that shape is hidden (in the shader, the
 * way the trees are: see `hideNearTrees`) wherever the layer draws the model instead.
 */

/** what a prop is (the layer picks a model of that kind by seed) */
export type PropKind =
  | "shrub" | "grass" | "rock" | "camel" | "tent" | "generator" | "gas" | "tyres" | "chair"
  | "jersey" | "ac" | "tank" | "dish" | "dumpster" | "cone"
  // (street furniture, its models made in code: env/propModels.ts)
  | "bench" | "parkbench" | "cafetable" | "cafechair" | "parasol" | "market" | "umbrella" | "ptable" | "bollard" | "lounger" | "sheep";

/**
 * Per kind: how far its model is drawn (m; the plain shape beyond), and whether it casts a
 * shadow close by (its plain shape casts one only if its level of detail does).
 */
export const PROP_KINDS: Record<PropKind, { range: number; shadow: boolean }> = {
  shrub: { range: 140, shadow: false },
  grass: { range: 90, shadow: false },
  rock: { range: 150, shadow: true },
  camel: { range: 170, shadow: true },
  tent: { range: 260, shadow: true },
  generator: { range: 120, shadow: true },
  gas: { range: 60, shadow: false },
  tyres: { range: 90, shadow: false },
  chair: { range: 70, shadow: false },
  jersey: { range: 150, shadow: true },
  ac: { range: 90, shadow: false },
  tank: { range: 150, shadow: true },
  dish: { range: 110, shadow: false },
  dumpster: { range: 110, shadow: true },
  cone: { range: 80, shadow: false },
  bench: { range: 80, shadow: true },
  parkbench: { range: 80, shadow: true },
  cafetable: { range: 60, shadow: false },
  cafechair: { range: 50, shadow: false },
  parasol: { range: 100, shadow: true },
  market: { range: 100, shadow: true },
  umbrella: { range: 100, shadow: true },
  ptable: { range: 60, shadow: false },
  bollard: { range: 60, shadow: false },
  lounger: { range: 70, shadow: false },
  sheep: { range: 90, shadow: true },
};

export interface PropSpot {
  kind: PropKind;
  /** its foot, in the world */
  x: number;
  y: number;
  z: number;
  /** its turn about the upright (its front, +z of the model, turned as three.js turns) */
  yaw: number;
  /**
   * the size to fit the model to (m): across (its x), high, deep (its z). A 0 is the model's own
   * proportion, from the sizes given (all 0: the model as it is).
   */
  w: number;
  h: number;
  d: number;
  seed: number;
  /** the colour of its painted parts, on a model that has some (none: white) */
  paint?: string;
  /** drawn only while this (and everything it's in) is visible: the builder's group */
  owner: THREE.Object3D | null;
}

/** every prop written down so far; `version` changes when one is added */
export const PROP_SPOTS = {
  list: [] as PropSpot[],
  version: 0,
};

/** Write a prop down (the Kit does, in `prop`). */
export function placeProp(spot: PropSpot): void {
  PROP_SPOTS.list.push(spot);
  PROP_SPOTS.version++;
}

/** Forget every prop (a world being built again from scratch). */
export function clearProps(): void {
  PROP_SPOTS.list.length = 0;
  PROP_SPOTS.version++;
}

/**
 * Where the layer draws models this frame: xyz the eye, w the share of each kind's range it draws
 * them to (0: none, so every plain shape is drawn). A prop's plain shape is hidden wherever its
 * foot is nearer the eye than its range × w (the range is in each of its corners' `aTree.w`).
 */
export const PROP_NEAR = { value: new THREE.Vector4(0, 0, 0, 0) };
