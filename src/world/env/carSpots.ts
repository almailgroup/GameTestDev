import type * as THREE from "three";

/**
 * Where the world's still vehicles stand: every builder that parks a car, a pickup, a lorry or a
 * quad (the Kit's `vehicle`: car parks, kerbside parking, carports, the camps' 4×4s) writes it
 * down here, and the parked-car layer (traffic/ParkedCars) draws each one as the traffic's own
 * model of its kind: the full body and wheels close by, less and less further off. One look for
 * every car on the map, a few draw calls for all of them.
 */
export interface CarSpot {
  /** the vehicle kind's name (traffic/vehicles.ts) and which of its looks */
  kind: string;
  variant: number;
  /** nobody on it (a parked quad or buggy) */
  empty: boolean;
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
