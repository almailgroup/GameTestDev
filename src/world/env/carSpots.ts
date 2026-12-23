import type * as THREE from "three";

/**
 * Where the world's still vehicles stand: every builder that parks a car, a pickup, a van or a
 * lorry (the Kit's `vehicle`: car parks, kerbside parking, carports, the camps' 4×4s, the yards)
 * writes it down here, and the parked-car layer (traffic/ParkedCars) draws each one as the
 * traffic's own model: the full body and wheels close by, less and less further off. One look for
 * every car on the map, a few draw calls for all of them.
 */
export interface CarSpot {
  /** the model's id (traffic/catalog.ts) and which of its looks */
  kind: string;
  variant: number;
  /** its paint instead of the variant's own (a garage's customers, a dusty wreck), or null */
  paint: string | null;
  /** its wheels off (up on blocks in a garage's yard) */
  bare: boolean;
  /** the middle of its footprint, wheels on the ground, in the world */
  x: number;
  y: number;
  z: number;
  /** its turn about the upright (its nose, +z of the model, turned as three.js turns) */
  yaw: number;
  /** on the bare ground or a street (its height may be out by a slope or a kerb): stood on what's drawn there, wheel by wheel (ParkedCars.ts). Not given: on a floor its builder made, as placed */
  ground?: boolean;
  /** its front wheels left turned this much, radians (+ to its left, as the driven cars' `steer`) */
  steer?: number;
  /** drawn only while this (and everything it's in) is visible: the builder's group */
  owner: THREE.Object3D | null;
}

/** every vehicle parked so far; `version` changes when one is added */
export const CAR_SPOTS = {
  list: [] as CarSpot[],
  version: 0,
};

/** Write a parked vehicle down (the Kit does, in `vehicle`). */
export function parkCar(spot: CarSpot): void {
  CAR_SPOTS.list.push(spot);
  CAR_SPOTS.version++;
}

/** Forget every parked vehicle (a world being built again from scratch). */
export function clearCars(): void {
  CAR_SPOTS.list.length = 0;
  CAR_SPOTS.version++;
}

/** Forget the parked vehicles `which` picks (a streamed tile's, as it goes). */
export function unparkCars(which: (s: CarSpot) => boolean): void {
  const L = CAR_SPOTS.list;
  let k = 0;
  for (const s of L) if (!which(s)) L[k++] = s;
  if (k === L.length) return;
  L.length = k;
  CAR_SPOTS.version++;
}
