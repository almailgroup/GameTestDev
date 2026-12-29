/**
 * The towns' boxes for the far country (tools/build-far-buildings.mjs makes the file, FarTowns.ts draws them): every
 * building in 8 bytes. No three.js in it: the tool and the tests read it too.
 *
 * A box: x, z in its tile (12 bits each, ¼ m) · half its length and width (8 bits each, ¼ m) · its turn (7 bits, half a
 * circle) · its height (8 bits: ½ m a step up to 80 m, 4 m a step above) · its walls' and roof's colour (5 and 4 bits).
 */
export const TOWNS_MAGIC = 0x3154_4652, HEAD = 12, PALETTE = { walls: 32, roofs: 16 } as const;
const TILE = 1000;
export interface TownBox { x: number; z: number; a: number; b: number; turn: number; h: number; wall: number; roof: number }
export interface TownTile { i: number; j: number; /** how many below 15 m, then how many over it: the big ones of each first */ low: number; tall: number }
export interface Towns { walls: number[] | Uint8Array; roofs: number[] | Uint8Array; tiles: TownTile[]; boxes: TownBox[] }
/** as it's read: the boxes still packed, two words each; `first` each tile's first */
export interface PackedTowns { walls: Uint8Array; roofs: Uint8Array; tiles: (TownTile & { first: number })[]; words: Uint32Array; count: number }

const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const packHeight = (h: number): number => (h < 80 ? clamp(Math.round(h * 2), 1, 159) : clamp(160 + Math.round((h - 80) / 4), 160, 255));
export const heightOf = (v: number): number => (v < 160 ? v / 2 : 80 + (v - 160) * 4);
export function packBox(b: TownBox): [number, number] {
  const q = (v: number, top: number) => clamp(Math.round(v), 0, top), turn = ((b.turn / Math.PI) % 1 + 1) % 1, t = Math.round(turn * 128) % 128, a = q(b.a * 4, 255);
  return [(q(b.x * 4, 4095) | q(b.z * 4, 4095) << 12 | a << 24) >>> 0, (q(b.b * 4, 255) | t << 8 | packHeight(b.h) << 15 | b.wall << 23 | b.roof << 28) >>> 0];
}
export function openBox(w0: number, w1: number): TownBox {
  return { x: (w0 & 4095) / 4, z: (w0 >>> 12 & 4095) / 4, a: (w0 >>> 24) / 4, b: (w1 & 255) / 4, turn: (w1 >>> 8 & 127) / 128 * Math.PI, h: heightOf(w1 >>> 15 & 255), wall: w1 >>> 23 & 31, roof: w1 >>> 28 };
}

export function encodeTowns(t: Towns): Uint8Array {
  const n = t.boxes.length, colours = (PALETTE.walls + PALETTE.roofs) * 3, at = HEAD + colours + t.tiles.length * 8, out = new Uint8Array(at + n * 8), dv = new DataView(out.buffer);
  dv.setUint32(0, TOWNS_MAGIC, true); dv.setUint16(4, t.tiles.length, true); dv.setUint32(8, n, true); out.set(t.walls, HEAD); out.set(t.roofs, HEAD + PALETTE.walls * 3);
  t.tiles.forEach((q, k) => { const o = HEAD + colours + k * 8; dv.setInt16(o, q.i, true); dv.setInt16(o + 2, q.j, true); dv.setUint16(o + 4, q.low, true); dv.setUint16(o + 6, q.tall, true); });
  // (a plane a byte: like by like packs smaller)
  t.boxes.forEach((b, k) => { const w = packBox(b); for (let p = 0; p < 8; p++) out[at + p * n + k] = w[p >> 2]! >>> (p & 3) * 8 & 255; });
  return out;
}
export function decodeTowns(bytes: Uint8Array): PackedTowns {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); if (dv.getUint32(0, true) !== TOWNS_MAGIC) throw new Error("not the far towns");
  const m = dv.getUint16(4, true), n = dv.getUint32(8, true), W = PALETTE.walls * 3, colours = W + PALETTE.roofs * 3, tiles: PackedTowns["tiles"] = []; let first = 0;
  for (let k = 0; k < m; k++) { const o = HEAD + colours + k * 8, low = dv.getUint16(o + 4, true), tall = dv.getUint16(o + 6, true); tiles.push({ i: dv.getInt16(o, true), j: dv.getInt16(o + 2, true), low, tall, first }); first += low + tall; }
  const at = HEAD + colours + m * 8; if (first !== n || bytes.length !== at + n * 8) throw new Error("the far towns' file is cut short");
  const words = new Uint32Array(n * 2); for (let p = 0; p < 8; p++) { const from = at + p * n, s = (p & 3) * 8, w = p >> 2; for (let k = 0; k < n; k++) words[k * 2 + w]! |= bytes[from + k]! << s; }
  return { walls: bytes.slice(HEAD, HEAD + W), roofs: bytes.slice(HEAD + W, HEAD + colours), tiles, words, count: n };
}
export const townTile = TILE;
