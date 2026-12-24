/**
 * The sea's name on the map: painted on the water, at one spot of it and at one size on the ground, so
 * it stays there as the map's moved and only grows and shrinks with the zoom, as the coast does. Pure
 * arithmetic (no DOM).
 */
import { seaLetters } from "./mapDraw";

/** how big its letters are, metres of real Kuwait; its turn (a slight climb along the coast) */
export const SEA_LETTER = 3000, SEA_TILT = -0.2;
/** letters taller than this fade as you come closer still (px): gone by the second; and smaller than the third there's none */
const FADES = 150, GONE = 300, LEAST = 5;

/** the letters' height at `scale` metres a pixel (`shrink`: the world's own metres to one of Kuwait's), px, and how strong they're drawn, 0 … 1 */
export function seaSize(scale: number, shrink = 1): { size: number; alpha: number } {
  const size = SEA_LETTER / shrink / scale;
  return { size, alpha: size < LEAST ? 0 : 1 - Math.min(1, Math.max(0, (size - FADES) / (GONE - FADES))) };
}

/** where its letters are on the ground, for a name in the middle of (x, z) */
export function seaOnGround(name: string, x: number, z: number, shrink = 1): { x: number; z: number }[] {
  return seaLetters(name, x, z, SEA_LETTER / shrink, SEA_TILT).map(l => ({ x: l.x, z: l.y }));
}

/** Whether a point's on the land, by its outline (rings of world x, z; the holes among them are water): the edges by bands of z, so that a look costs a few of them. */
export function landIn(rings: readonly (readonly number[])[], band = 250): (x: number, z: number) => boolean {
  const bands = new Map<number, number[]>();
  for (const r of rings) for (let k = 0, j = r.length - 2; k < r.length; j = k, k += 2) {
    const z0 = Math.min(r[j + 1]!, r[k + 1]!), z1 = Math.max(r[j + 1]!, r[k + 1]!);
    if (z0 !== z1) for (let b = Math.floor(z0 / band); b <= Math.floor(z1 / band); b++) { let l = bands.get(b); if (!l) bands.set(b, l = []); l.push(r[j]!, r[j + 1]!, r[k]!, r[k + 1]!); }
  }
  return (x, z) => {
    const l = bands.get(Math.floor(z / band)) ?? [];
    let inside = false;
    for (let k = 0; k < l.length; k += 4) if ((l[k + 1]! > z) !== (l[k + 3]! > z) && x < l[k]! + (l[k + 2]! - l[k]!) * (z - l[k + 1]!) / (l[k + 3]! - l[k + 1]!)) inside = !inside;
    return inside;
  };
}
