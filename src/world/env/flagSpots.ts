import type * as THREE from "three";

/**
 * Where the world's flags fly: every builder that puts up a flag of Kuwait (the Kit's `flag`) writes
 * it down here, and the flag layer (`Flags`) draws it waving in the wind, the same flag and the same
 * wind as the cloth flag in Safat Square.
 */
export interface FlagSpot {
  /** the pole's axis at the top of the flag's hoist, in the world */
  x: number;
  y: number;
  z: number;
  /** how far from the axis the hoist is (the pole's radius), m */
  off: number;
  /** the flag's length along the fly, m (it is half as high: a 1 : 2 flag) */
  len: number;
  /** drawn only while this (and everything it's in) is visible: the builder's group */
  owner: THREE.Object3D | null;
}

/** every flag put up so far; `version` changes when one is added */
export const FLAG_SPOTS = {
  list: [] as FlagSpot[],
  version: 0,
};

/** Write a flag down (the builders call this; see also `Kit.flag`). */
export function plantFlag(spot: FlagSpot): void {
  FLAG_SPOTS.list.push(spot);
  FLAG_SPOTS.version++;
}

/** Forget every flag (a world being built again from scratch). */
export function clearFlags(): void {
  FLAG_SPOTS.list.length = 0;
  FLAG_SPOTS.version++;
}
