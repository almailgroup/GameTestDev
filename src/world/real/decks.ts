/**
 * Real-size Kuwait: the surfaces above the ground (bridge decks, from the street builder's
 * `deckTris`), for asking what's underfoot without the physics: the camera, parking, feet.
 */

const BIN = 16;

export class Decks {
  private readonly bins = new Map<number, number[]>();
  constructor(readonly tris: Float32Array) {
    const n = Math.floor(tris.length / 9);
    for (let t = 0; t < n; t++) {
      const o = t * 9;
      const x0 = Math.min(tris[o]!, tris[o + 3]!, tris[o + 6]!), x1 = Math.max(tris[o]!, tris[o + 3]!, tris[o + 6]!);
      const z0 = Math.min(tris[o + 2]!, tris[o + 5]!, tris[o + 8]!), z1 = Math.max(tris[o + 2]!, tris[o + 5]!, tris[o + 8]!);
      for (let j = Math.floor(z0 / BIN); j <= Math.floor(z1 / BIN); j++) for (let i = Math.floor(x0 / BIN); i <= Math.floor(x1 / BIN); i++) {
        const k = Decks.key(i, j);
        (this.bins.get(k) ?? this.bins.set(k, []).get(k)!).push(t);
      }
    }
  }
  private static key(i: number, j: number): number { return (i + 32768) * 65536 + (j + 32768); }

  get empty(): boolean { return this.tris.length === 0; }

  /** the highest surface at (x, z) no higher than `below` (null: none) */
  top(x: number, z: number, below = Infinity): number | null {
    const list = this.bins.get(Decks.key(Math.floor(x / BIN), Math.floor(z / BIN)));
    if (!list) return null;
    const T = this.tris;
    let best: number | null = null;
    for (const t of list) {
      const o = t * 9, ax = T[o]!, ay = T[o + 1]!, az = T[o + 2]!, bx = T[o + 3]!, by = T[o + 4]!, bz = T[o + 5]!, cx = T[o + 6]!, cy = T[o + 7]!, cz = T[o + 8]!;
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v;
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
      const y = u * ay + v * by + w * cy;
      if (y <= below && (best === null || y > best)) best = y;
    }
    return best;
  }
}
