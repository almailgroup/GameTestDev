/**
 * Harbour basins the coastline's data leaves out as land: Seif Palace's own, behind its breakwater. Each
 * is a closed ring in world metres laid with the land on its left (so clockwise as seen from above), with
 * the kind of shore of each of its sides, and goes in with the coastline of its home tile; the ground
 * then dips under the sea inside it, and the sea fills it (ground.ts).
 */
import { QUAY, ROCK, WALL } from "./shore";

export interface Basin { tile: string; pts: [number, number][]; kinds: number[] }

/** (the ring's own frame: x east, z south of 29.3795 N, 47.9702 E) */
const SEIF: [x: number, z: number, kind: number][] = [
  [-8, -588, ROCK], [166, -588, ROCK], [176, -583, ROCK], [266, -492, ROCK], [266, -480, ROCK], [264, -462, ROCK], [270, -446, ROCK], [276, -440, ROCK],
  [264, -417, ROCK], [235, -434, ROCK], [208, -407, WALL], [218, -384, WALL], [144, -311, WALL], [108, -346, WALL], [100, -351, WALL], [92, -339, WALL], [-19, -237, QUAY], [-25, -230, QUAY], [-4, -206, QUAY], [-5, -146, QUAY],
  [-74, -94, WALL], [-92, -92, WALL], [-110, -100, WALL], [-113, -79, WALL], [-160, -47, WALL], [-169, -41, WALL], [-157, -27, WALL], [-157, -3, WALL], [-277, 106, ROCK], [-379, 109, ROCK], [-379, 98, ROCK], [-371, -256, ROCK], [-364, -268, ROCK], [-14, -585, ROCK],
];
const OX = -543.641, OZ = -752.08;

export const BASINS: Basin[] = [
  { tile: "-1_-1", pts: [...SEIF, SEIF[0]!].map(([x, z]): [number, number] => [x + OX, z + OZ]), kinds: SEIF.map(p => p[2]) },
];
/** the coastline of a tile with any basin of its own put in, and its kinds the same way */
export function withBasins(tile: string, coast: [number, number][][], kinds: number[][] | undefined): { coast: [number, number][][]; kinds: number[][] | undefined } {
  const own = BASINS.filter(b => b.tile === tile);
  if (!own.length) return { coast, kinds };
  return { coast: [...coast, ...own.map(b => b.pts)], kinds: [...(kinds ?? coast.map(l => l.slice(1).map(() => 0))), ...own.map(b => b.kinds)] };
}
