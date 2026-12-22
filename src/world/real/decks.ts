/**
 * Real-size Kuwait: the surfaces above the ground (bridge decks, kerbs and pavements, from the street builder's
 * `deckTris`), for asking what's underfoot without the physics: the camera, parking, feet.
 */

const BIN = 16;

export class Decks {
  /** the triangles by bin, row by row over their own box: `items[start[b] … start[b + 1])` */
  readonly start: Uint32Array;
  readonly items: Uint32Array;
  private readonly i0: number;
  private readonly j0: number;
  private readonly w: number;
  private readonly d: number;

  /** filed already, in a worker (streetsBuilder.ts): what came over of it made whole again */
  static from(d: Decks): Decks { return Object.assign(Object.create(Decks.prototype) as Decks, d); }

  constructor(readonly tris: Float32Array) {
    const n = Math.floor(tris.length / 9), box = new Int32Array(n * 4);
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (let t = 0, o = 0, q = 0; t < n; t++, o += 9, q += 4) {
      const ax = tris[o]!, az = tris[o + 2]!, bx = tris[o + 3]!, bz = tris[o + 5]!, cx = tris[o + 6]!, cz = tris[o + 8]!;
      const a = (box[q] = Math.floor(Math.min(ax, bx, cx) / BIN)), b = (box[q + 1] = Math.floor(Math.min(az, bz, cz) / BIN));
      const c = (box[q + 2] = Math.floor(Math.max(ax, bx, cx) / BIN)), e = (box[q + 3] = Math.floor(Math.max(az, bz, cz) / BIN));
      if (a < i0) i0 = a;
      if (b < j0) j0 = b;
      if (c > i1) i1 = c;
      if (e > j1) j1 = e;
    }
    this.i0 = n ? i0 : 0;
    this.j0 = n ? j0 : 0;
    this.w = n ? i1 - i0 + 1 : 0;
    this.d = n ? j1 - j0 + 1 : 0;
    // (counted, then filed)
    const start = (this.start = new Uint32Array(this.w * this.d + 1));
    const each = (f: (bin: number, t: number) => void) => {
      for (let t = 0, q = 0; t < n; t++, q += 4) for (let j = box[q + 1]!; j <= box[q + 3]!; j++) for (let i = box[q]!; i <= box[q + 2]!; i++) f((j - j0) * this.w + i - i0, t);
    };
    each(b => { start[b + 1]!++; });
    for (let b = 1; b < start.length; b++) start[b]! += start[b - 1]!;
    const items = (this.items = new Uint32Array(start[start.length - 1]!)), next = start.slice();
    each((b, t) => { items[next[b]!++] = t; });
  }

  get empty(): boolean { return this.tris.length === 0; }

  /** the highest surface at (x, z) no higher than `below` (null: none) */
  top(x: number, z: number, below = Infinity): number | null {
    const bi = Math.floor(x / BIN) - this.i0, bj = Math.floor(z / BIN) - this.j0;
    if (bi < 0 || bj < 0 || bi >= this.w || bj >= this.d) return null;
    const bin = bj * this.w + bi;
    const T = this.tris;
    let best: number | null = null;
    for (let k = this.start[bin]!, e = this.start[bin + 1]!; k < e; k++) {
      const o = this.items[k]! * 9, ax = T[o]!, ay = T[o + 1]!, az = T[o + 2]!, bx = T[o + 3]!, by = T[o + 4]!, bz = T[o + 5]!, cx = T[o + 6]!, cy = T[o + 7]!, cz = T[o + 8]!;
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
