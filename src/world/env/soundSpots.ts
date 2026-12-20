/**
 * Where the world makes its sounds: the builders write down what's heard where as they draw it (the
 * Kit's `sound`), the way they write down flags and props, and the soundscape (src/engine/audio)
 * plays the nearest of each kind from there.
 *
 * - `chatter`: people talking, buying and selling (Souq Al-Mubarakiya's alleys)
 * - `grill`: meat sizzling on charcoal (the souq's grill restaurant)
 * - `fire`: a fire pit crackling (the winter camps)
 * - `generator`: a diesel generator humming (outside each camp's fence)
 */
export type SoundKind = "chatter" | "grill" | "fire" | "generator";

export interface SoundSpot {
  kind: SoundKind;
  /** in the world */
  x: number;
  y: number;
  z: number;
}

/** every sound written down so far; `version` changes when one is added */
export const SOUND_SPOTS = {
  list: [] as SoundSpot[],
  version: 0,
};

/** Write a sound down (the builders call this; see also `Kit.sound`). */
export function placeSound(spot: SoundSpot): void {
  SOUND_SPOTS.list.push(spot);
  SOUND_SPOTS.version++;
}

/** Forget every sound (a world being built again from scratch). */
export function clearSounds(): void {
  SOUND_SPOTS.list.length = 0;
  SOUND_SPOTS.version++;
}
