import type { Cabin } from "../../engine/animation/Boarding";
import type { LampSpot, V3 } from "./carMesh";
import type { PlateShape } from "./plates";
import type { RimLook } from "./rimBlur";
import { MEASURED } from "./measured";

/**
 * What's measured on a model's own shape for its rig: where its door hinges and its handles are, its
 * lamps, its number plates, the roof and the floor round its driver, the look of its rims. Going over
 * a model's 200,000 faces for it takes a phone a good part of a second, in the frame one first comes
 * close; so it's done once, when the models are built (`npm run car-measures` writes measured.ts), and
 * the files the game loads come with it. tests/carmeasures.test.ts checks that they're still true.
 */
export interface Measures {
  hinge: V3; handleOut: V3; handleIn: V3; standAt: V3;
  doorTop?: number;
  lamps: LampSpot[];
  /** each number plate: which end, where its middle is, how it leans */
  plates: { shape: PlateShape; end: 1 | -1; x: number; y: number; z: number; tilt: number }[];
  rim: RimLook;
  /** the parts getting in and sitting need (playground/drive/DriverBody.ts `cabinOf`) */
  cabin: { cabin: Cabin; handleOut: V3 | null; gripIn: V3 | null };
}

/** A model's measures, or null (one that hasn't been measured: it's done as its rig is made). */
export function measuresOf(id: string): Measures | null {
  return MEASURED[id] ?? null;
}
