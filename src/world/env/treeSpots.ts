import * as THREE from "three";
import { PROP_NEAR } from "./propSpots";

/**
 * Where the world's trees stand: every builder that plants a tree (the Kit's `tree`, the old town's
 * palms) writes it down here, and the tree layer (`Trees`) draws the real tree models over the
 * nearest of them. Far off, each tree is still the plain shape its builder drew; close by, that
 * shape is hidden (by `hideNearTrees`, in the shader) wherever the layer draws a model instead. If
 * the models never load, the plain shapes are drawn everywhere, as before.
 */

/**
 * What grows there (the layer picks a model by kind, height and seed):
 * - `date`: a date palm (streets, medians, parks, farms, villas, mosques)
 * - `fan`: a Washingtonia fan palm (boulevards, the corniche, hotels)
 * - `dead`: a dead date palm, its fronds cut (abandoned farms, the desert)
 * - `tamarisk`: an athel tamarisk (desert camps, farm windbreaks, roadsides)
 * - `garden`: a garden tree (frangipani, orchid tree, fig, bottlebrush) in villa gardens and parks
 * - `shade`: a street shade tree with a round crown
 * - `bush`: a flowering bush in a planted bed
 * - `orchid`: an orchid tree in violet blossom (a park's walks)
 */
export type TreeKind = "date" | "fan" | "dead" | "tamarisk" | "garden" | "shade" | "orchid" | "bush";

export interface TreeSpot {
  kind: TreeKind;
  /** the foot of the trunk, in the world */
  x: number;
  y: number;
  z: number;
  /** palms: height to the crown; other trees: overall height (m) */
  h: number;
  /** its turn about the upright, radians */
  yaw: number;
  seed: number;
  /** drawn only while this (and everything it's in) is visible: the builder's group */
  owner: THREE.Object3D | null;
}

/** every tree planted so far; `version` changes when one is added */
export const TREE_SPOTS = {
  list: [] as TreeSpot[],
  version: 0,
};

/** Write a tree down (the builders call this; see also `Kit.tree`). */
export function plantTree(spot: TreeSpot): void {
  TREE_SPOTS.list.push(spot);
  TREE_SPOTS.version++;
}

/** Forget every tree (a world being built again from scratch). */
export function clearTrees(): void {
  TREE_SPOTS.list.length = 0;
  TREE_SPOTS.version++;
}

/**
 * Where the layer draws models this frame: xyz the eye, w how far (0: nowhere, so every plain
 * tree is drawn). A tree whose foot is nearer the eye than that is hidden in its plain shape.
 */
export const TREE_NEAR = { value: new THREE.Vector4(0, 0, 0, 0) };

/** the scale of the Kit's `aTree` attribute: metres × this, in 16 bits (±128 m) */
export const TREE_OFFSET_SCALE = 256;

/**
 * Hide a plain tree's shape where the tree layer draws its model. `kit`: the Kit's meshes holding
 * trees, whose corners all carry `aTree` (a tree's: the offset to its foot, and 0; a prop's: the
 * offset to its foot, and its range, hidden where the prop layer draws its model; any other: 0, 0,
 * 0, 1). Only for meshes that have the attribute: a missing attribute's value is whatever WebGL
 * last left there. `base`: instanced trees
 * carrying their foot as the instanced attribute `aTreeBase`.
 */
export function hideNearTrees<T extends THREE.Material>(m: T, mode: "kit" | "base"): T {
  if (m.userData.treeHide) return m;
  m.userData.treeHide = mode;
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.uniforms.uTreeNear = TREE_NEAR;
    sh.uniforms.uPropNear = PROP_NEAR;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
        uniform vec4 uTreeNear;
        uniform vec4 uPropNear;
        ${mode === "kit" ? "attribute vec4 aTree;" : "attribute vec3 aTreeBase;"}`)
      .replace("#include <project_vertex>", `#include <project_vertex>
        {
          ${mode === "kit"
            // (a prop's corners carry its range in w, 2 m or more: see propSpots)
            ? `bool isTree = aTree.w < 0.5, isProp = aTree.w > 1.5; vec3 foot = (modelMatrix * vec4(position, 1.0)).xyz + aTree.xyz / ${TREE_OFFSET_SCALE.toFixed(1)};
               vec4 hideAt = isProp ? vec4(uPropNear.xyz, aTree.w * uPropNear.w) : uTreeNear;`
            : "bool isTree = true, isProp = false; vec3 foot = (modelMatrix * vec4(aTreeBase, 1.0)).xyz; vec4 hideAt = uTreeNear;"}
          // (every corner of a hidden tree or prop goes past the far plane: its triangles are dropped)
          if ((isTree || isProp) && hideAt.w > 0.0 && distance(foot, hideAt.xyz) < hideAt.w) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
        }`);
  };
  m.customProgramCacheKey = () => `${key.call(m)}|tree${mode}`;
  m.needsUpdate = true;
  return m;
}
