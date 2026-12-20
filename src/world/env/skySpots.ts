import type * as THREE from "three";

/**
 * The towers' lights against the night sky: every builder that puts an aviation beacon on a roof or
 * a spire (the Kit's `beacon`), or a glow round a lit crown (the Kit's `halo`), writes it down here,
 * and the sky-lights layer (`SkyLights`) draws them all, after dark, in one draw: the beacons
 * blinking red together, the halos a soft steady bloom round the crowns.
 */
export interface SkySpot {
  /** in the world */
  x: number;
  y: number;
  z: number;
  /** 0: a blinking red aviation beacon; 1: a steady halo round a lit crown */
  kind: 0 | 1;
  /** how big the glow is (its radius), m */
  size: number;
  /** its colour (linear, 0 … 1) and how bright */
  r: number;
  g: number;
  b: number;
  /** the builder's group (not used to hide it: the towers are seen from everywhere) */
  owner: THREE.Object3D | null;
}

/** every light put up so far; `version` changes when one is added */
export const SKY_SPOTS = {
  list: [] as SkySpot[],
  version: 0,
};

/** Write a light down (the builders call this; see also `Kit.beacon` and `Kit.halo`). */
export function plantSkyLight(spot: SkySpot): void {
  SKY_SPOTS.list.push(spot);
  SKY_SPOTS.version++;
}

/** Forget every light (a world being built again from scratch). */
export function clearSkyLights(): void {
  SKY_SPOTS.list.length = 0;
  SKY_SPOTS.version++;
}
