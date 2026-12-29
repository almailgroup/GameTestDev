/** The room a house's gathering is in, and which of its seats are the company's (../interiors builds it; game/diwaniya has it lived in). */
import type { BuiltRoom, BuiltSpot, BuiltStorey } from "../interiors/build";
import { WalkGrid } from "../interiors/walk";
import { byLeaf, goodPlace } from "./company";

export interface StreetDoor { x: number; z: number; nx: number; nz: number; w: number }
/** a gathering has this many places at least */
export const FEWEST = 5;

const far = (r: Float32Array, d: { x: number; z: number }): number => { let m = Infinity; for (let k = 0; k < r.length; k += 2) m = Math.min(m, Math.hypot(r[k]! - d.x, r[k + 1]! - d.z)); return m; };
export function inRing(x: number, z: number, r: ArrayLike<number>): boolean { let on = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1]! > z !== r[j + 1]! > z && x < ((r[j]! - r[i]!) * (z - r[i + 1]!)) / (r[j + 1]! - r[i + 1]!) + r[i]!) on = !on; return on; }

/**
 * Its room, just inside its street door (`mat`), its seats (`all`), and those of them that anybody sits in while there's company
 * (`good`): each can be walked to from the door, got up from, and handed a cup in; none is behind the door's open leaf.
 */
export function placesIn(st: Pick<BuiltStorey, "rooms" | "spots" | "walk">, d: StreetDoor, grid = new WalkGrid(st.walk)): { room: BuiltRoom; mat: [number, number]; all: BuiltSpot[]; good: BuiltSpot[] } {
  const room = st.rooms.filter(r => r.kind === "majlis").sort((a, b) => far(a.ring, d) - far(b.ring, d))[0] ?? st.rooms[0]!, mat: [number, number] = [d.x - d.nx * 0.95, d.z - d.nz * 0.95];
  const all = st.spots.filter(s => (s.kind === "seat" || s.kind === "table") && inRing(s.x, s.z, room.ring));
  return { room, mat, all, good: all.filter(s => !byLeaf(d, s) && goodPlace(grid, { x: mat[0], z: mat[1] }, { x: s.x, z: s.z, yaw: s.yaw, low: !!s.low })) };
}
