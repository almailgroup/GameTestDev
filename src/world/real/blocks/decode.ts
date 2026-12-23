/**
 * Real-size Kuwait's buildings: a tile's file read back (the format: blocks.ts), and what the drawing
 * needs to know. No three.js here: a worker reads the files too.
 */
import { TILE } from "../geo";

/** what a building is (the files' numbers: the same list as tools/kuwait/build_buildings.py KINDS) */
export const KINDS = [
  "villa", "apartment", "commercial", "tower", "mosque", "school", "hospital", "warehouse", "workshop",
  "fuel", "mall", "coop", "baqala", "park", "farm", "greenhouse", "canopy", "tank", "civic", "hangar",
  "shed", "stadium", "diwaniya", "yard",
] as const;
export type BuildingKind = (typeof KINDS)[number];

/** a building's flags */
export const FLAG = {
  /** an OpenStreetMap outline (else generated) */
  REAL: 1,
  /** a corner lot (a street past one of its ends) */
  CORNER: 2,
  /** a villa with a diwaniya of its own (its own record, kind "diwaniya") */
  DIWANIYA: 4,
  /** a mazalla (carport) in its front yard */
  CARPORT: 8,
  /** shops on the ground floor */
  SHOPS: 16,
  /** its lot is walled */
  WALLED: 32,
  /** a tree in its yard (palms on a farm) */
  TREE: 64,
  /** being built */
  SITE: 128,
  /** left empty and falling down (never in the files: `forsaken` says so as they're read) */
  EMPTY: 256,
} as const;

export const BUILDINGS_MAGIC = 0x31424b52;

export interface RealBuilding {
  kind: BuildingKind;
  /** storeys (0: none, a park) */
  levels: number;
  /** its height to the roof, m (0: from its storeys) */
  height: number;
  flags: number;
  /** its lot's edge with the gate (from lot[gate] to lot[gate + 1]), -1 none */
  gate: number;
  name?: string;
  /** OSM's way id for a real outline, else a hash: the same building looks the same every time */
  seed: number;
  /** its block group (0: none) */
  group: number;
  /** its outline (world x, z), anticlockwise from above; empty for a park */
  ring: [number, number][];
  /** the lot its walls ring (world x, z), or null */
  lot: [number, number][] | null;
}

export interface BuildingTile {
  i: number;
  j: number;
  buildings: RealBuilding[];
}

/** Failaka (world x, z): its people were moved off in 1990 and never came back; most of its houses stand as they were left */
const FAILAKA = { x0: 26600, z0: -10900, x1: 43200, z1: -700 } as const;
/**
 * A building as it is now, where the files (made from the map, its gaps filled with new houses) don't know:
 * on Failaka the houses, one in nine kept up by a family for weekends, are empty and low; the map's own
 * outlines there (the mosques, the hotel, the stores) stay as they are.
 */
function forsaken(b: RealBuilding): RealBuilding {
  const at = b.ring[0] ?? b.lot?.[0];
  if (!at || at[0] < FAILAKA.x0 || at[0] > FAILAKA.x1 || at[1] < FAILAKA.z0 || at[1] > FAILAKA.z1) return b;
  const made = !(b.flags & FLAG.REAL), house = b.kind === "villa" || b.kind === "diwaniya", low = Math.min(b.levels, b.seed % 100 < 55 ? 1 : 2);
  // (a park has no outline of its own, a yard does: its lot's)
  if (made && b.kind === "park" && (b.lot?.length ?? 0) >= 3) return { ...b, kind: "yard", ring: b.lot! };
  if (!house && !(made && b.kind === "commercial")) return b;
  if (house && b.seed % 9 === 4) return { ...b, levels: Math.min(b.levels, 2), flags: b.flags & ~FLAG.SITE };
  return { ...b, kind: b.kind === "diwaniya" ? "diwaniya" : "villa", levels: low, height: 0, flags: (b.flags & (FLAG.REAL | FLAG.CORNER | FLAG.WALLED | (b.seed % 3 ? 0 : FLAG.TREE))) | FLAG.EMPTY };
}

function view(bytes: ArrayBuffer | ArrayBufferView): DataView {
  return bytes instanceof ArrayBuffer ? new DataView(bytes) : new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}
const utf8 = new TextDecoder();

/** a tile's buildings from its file's bytes (pure: no fetching) */
export function decodeBuildings(bytes: ArrayBuffer | ArrayBufferView): BuildingTile {
  const dv = view(bytes);
  if (dv.getUint32(0, true) !== BUILDINGS_MAGIC) throw new Error("not a buildings tile");
  if (dv.getUint16(4, true) !== 1) throw new Error("unknown buildings tile version");
  const i = dv.getInt16(6, true), j = dv.getInt16(8, true), ns = dv.getUint16(10, true);
  const nb = dv.getUint32(12, true), np = dv.getUint32(16, true);
  const ox = i * TILE, oz = j * TILE;
  const str: (string | undefined)[] = [undefined];
  let off = 32;
  for (let k = 0; k < ns; k++) {
    const len = dv.getUint16(off, true);
    str.push(utf8.decode(new Uint8Array(dv.buffer, dv.byteOffset + off + 2, len)));
    off += 2 + len;
  }
  let p = off + nb * 20;
  const out: RealBuilding[] = new Array(nb);
  const pt = (): [number, number] => {
    const v: [number, number] = [ox + dv.getInt16(p, true) / 16, oz + dv.getInt16(p + 2, true) / 16];
    p += 4;
    return v;
  };
  for (let k = 0; k < nb; k++, off += 20) {
    const kind = KINDS[dv.getUint8(off)];
    if (!kind) throw new Error(`buildings tile ${i}_${j}: unknown kind ${dv.getUint8(off)}`);
    const n = dv.getUint8(off + 6), m = dv.getUint8(off + 7), gate = dv.getUint8(off + 5);
    const ring: [number, number][] = new Array(n);
    for (let q = 0; q < n; q++) ring[q] = pt();
    let lot: [number, number][] | null = null;
    if (m) { lot = new Array(m); for (let q = 0; q < m; q++) lot[q] = pt(); }
    const b: RealBuilding = {
      kind, levels: dv.getUint8(off + 1), height: dv.getUint16(off + 2, true) / 10, flags: dv.getUint8(off + 4),
      gate: gate === 255 || !lot ? -1 : gate, seed: dv.getUint32(off + 12, true), group: dv.getUint32(off + 16, true), ring, lot,
    };
    const name = str[dv.getUint16(off + 8, true)];
    if (name !== undefined) b.name = name;
    out[k] = forsaken(b);
  }
  if (p !== dv.byteLength || np * 4 !== p - (off)) throw new Error(`buildings tile ${i}_${j}: ${dv.byteLength - p} bytes left over`);
  return { i, j, buildings: out };
}

/** what the buildings need to know about the ground (the streets' StreetEnv will do) */
export interface BlockEnv {
  /** the bare ground's height (TerrainGrid.heightAt) */
  ground(x: number, z: number): number;
  mobile: boolean;
  /** how far each building's foundations go below the lowest ground round it, m (default 0.15) */
  sink?: number;
  /** draw the trees (palms in yards, on farms, in parks) as plain shapes too (default true: until a tree layer draws BlockSpots.trees) */
  trees?: boolean;
  /** is (x, z) on a landmark's own ground (nobody parks there)? */
  clear?(x: number, z: number): boolean;
}

