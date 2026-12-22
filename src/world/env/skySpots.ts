import type * as THREE from "three";

/**
 * The towers' lights against the night sky: every builder that puts an aviation beacon on a roof or
 * a spire (the Kit's `beacon`), or a glow round a lit crown (the Kit's `halo`), writes it down here,
 * and the sky-lights layer (`SkyLights`) draws them all, after dark, in one draw: the beacons
 * each blinking or breathing in its own colour and time, the halos a soft bloom round the crowns.
 */
export interface SkySpot {
  /** in the world */
  x: number;
  y: number;
  z: number;
  /** 0: a blinking aviation beacon; 1: a steady halo round a lit crown; 2: a halo shifting through the city's colours; 3: a facade's sparkle strobe (real/sparkle.ts); 4: a lighthouse: two flashes close together every `period` seconds, then dark */
  kind: 0 | 1 | 2 | 3 | 4;
  /** how big the glow is (its radius), m */
  size: number;
  /** its colour (linear, 0 … 1) and how bright */
  r: number;
  g: number;
  b: number;
  /** (a beacon) seconds between its flashes, or (negative) between the peaks of a slow breathing glow */
  period?: number;
  /** (a beacon) where in its cycle it starts; (a sparkle) its seed, 0 … 1 */
  phase?: number;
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
