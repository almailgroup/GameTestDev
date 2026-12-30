import { KINDS } from "../../world/real/blocks/decode";
import { DOOR, HOME } from "../../world/real/blocks/draw";
import { fullness, keeperOf, TODAY, type Keeper } from "../../world/real/diwaniyas/keepers";

/** a house's way in: its middle at the sill, the way out of it, how wide and high */
export interface Way { x: number; y: number; z: number; nx: number; nz: number; w: number; h: number }
/** A house that keeps a diwaniya, near enough for its tile to be drawn in full. */
export interface House {
  /** its building's key (interiors/RealInteriors) */
  key: string;
  /** the same for good, whatever's loaded: what it's remembered by */
  id: string;
  keeper: Keeper;
  /** the door to the room, or to the house it's in; and the gate its people come in by, where that's behind one */
  door: Way; gate: Way | null;
  /** a room of its own on the street, or the majlis in the house? */
  own: boolean;
  /** its middle, its ground floor */
  x: number; z: number; y: number;
}
export interface HomeTile { i: number; j: number; homes: Float32Array; doors: Float32Array }

const read = new WeakMap<Float32Array, House[]>(), DIWANIYA = KINDS.indexOf("diwaniya");
/** a tile's houses that keep one (looked for once while it's loaded) */
export function housesOf(t: HomeTile): House[] {
  let l = read.get(t.homes);
  if (l) return l;
  read.set(t.homes, l = []);
  const H = t.homes, D = t.doors, at = new Map<number, House>();
  for (let row = 0; row * HOME.SIZE < H.length; row++) {
    const a = row * HOME.SIZE, keeper = keeperOf(H[a + HOME.keeps]!);
    if (!keeper) continue;
    const h: House = { key: `${t.i}_${t.j}_${row}`, id: `${t.i}_${t.j}_${keeper.keeps}`, keeper, door: null as never, gate: null, own: H[a + HOME.kind] === DIWANIYA, x: H[a + HOME.x]!, z: H[a + HOME.z]!, y: H[a + HOME.y]! };
    at.set(row, h);
  }
  for (let k = 0; k < D.length; k += DOOR.SIZE) {
    const h = at.get(D[k + DOOR.home]!), kind = D[k + DOOR.kind]!;
    if (!h) continue;
    const way: Way = { x: D[k + DOOR.x]!, y: D[k + DOOR.y]!, z: D[k + DOOR.z]!, nx: D[k + DOOR.nx]!, nz: D[k + DOOR.nz]!, w: D[k + DOOR.w]!, h: D[k + DOOR.h]! };
    if (kind === -1) h.gate = way; else if (kind >= 0 && !h.door) h.door = way;
  }
  for (const h of at.values()) if (h.door) l.push(h);
  return l;
}

export interface Tonight { house: House; /** how full it is now, 0 … 1 */ full: number; /** how far its door is from you, m */ d: number }
/** The gatherings on now within `r` m of (x, z), nearest first. */
export function tonight(tiles: Iterable<HomeTile>, x: number, z: number, r: number, hour: number, into: Tonight[] = []): Tonight[] {
  into.length = 0;
  for (const t of tiles) for (const house of housesOf(t)) {
    const d = Math.hypot(house.door.x - x, house.door.z - z);
    if (d > r) continue;
    const full = fullness(house.keeper, TODAY.weekday, hour);
    if (full > 0) into.push({ house, full, d });
  }
  return into.sort((a, b) => a.d - b.d);
}
