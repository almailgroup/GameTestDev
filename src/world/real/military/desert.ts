/**
 * Where a rocket may come down (the HIMARS' targets): Kuwait's empty desert and nothing else. A map of 200 m squares worked out
 * beforehand from everything the game has (tests/desert.test.ts makes it, UPDATE_DESERT=1, and holds it to that): roads and streets,
 * buildings, farms, camps, every site and town, parks and reserves, military areas, power lines and wells, the coast and the borders,
 * each with a wide belt left round it. Pure.
 *
 * public/assets/real/desert.bin: u32 magic "DSRT" · i32 x0 · i32 z0 · u16 cell · u16 n (east) · u16 m (south) · u16 0, then for each
 * row its runs: u16 how many, then u16 lengths, by turns not-desert, desert, …
 */
export const DESERT_MAGIC = 0x54525344, CELL = 200;
export class Desert {
  /** 1: empty desert */
  constructor(readonly x0: number, readonly z0: number, readonly n: number, readonly m: number, readonly cells: Uint8Array) {}
  at(i: number, j: number): boolean { return i >= 0 && j >= 0 && i < this.n && j < this.m && this.cells[j * this.n + i] === 1; }
  /** is all of the ground within some 150 m of here empty desert? */
  has(x: number, z: number): boolean {
    for (const dx of [-150, 0, 150]) for (const dz of [-150, 0, 150]) if (!this.at(Math.floor((x + dx - this.x0) / CELL), Math.floor((z + dz - this.z0) / CELL))) return false; return true;
  }
  bytes(): Uint8Array {
    const w: number[] = []; for (let j = 0; j < this.m; j++) { const runs: number[] = []; let on = 0, k = 0; for (let i = 0; i < this.n; i++) { if (this.cells[j * this.n + i] !== on) { runs.push(k); k = 0; on ^= 1; } k++; } runs.push(k); w.push(runs.length, ...runs); }
    const b = new Uint8Array(20 + w.length * 2), v = new DataView(b.buffer); v.setUint32(0, DESERT_MAGIC, true); v.setInt32(4, this.x0, true); v.setInt32(8, this.z0, true); v.setUint16(12, CELL, true); v.setUint16(14, this.n, true); v.setUint16(16, this.m, true); w.forEach((x, i) => v.setUint16(20 + i * 2, x, true)); return b;
  }
  static read(b: ArrayBuffer | Uint8Array): Desert {
    const u = b instanceof Uint8Array ? b : new Uint8Array(b), v = new DataView(u.buffer, u.byteOffset, u.byteLength); if (v.getUint32(0, true) !== DESERT_MAGIC || v.getUint16(12, true) !== CELL) throw new Error("not a desert map");
    const n = v.getUint16(14, true), m = v.getUint16(16, true), c = new Uint8Array(n * m); let o = 20;
    for (let j = 0; j < m; j++) { const k = v.getUint16(o, true); o += 2; let i = 0; for (let q = 0; q < k; q++, o += 2) { const l = v.getUint16(o, true); if (q & 1) c.fill(1, j * n + i, j * n + i + l); i += l; } }
    return new Desert(v.getInt32(4, true), v.getInt32(8, true), n, m, c);
  }
}
