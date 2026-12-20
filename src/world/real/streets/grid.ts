import type { Box } from "./poly";

/** A bucket grid over a tile (and a little past it), for finding what's near a box quickly. */
export class Grid {
  private readonly cells = new Map<number, number[]>();
  private stamp: Uint32Array = new Uint32Array(1024);
  private mark = 0;
  constructor(readonly cell = 16) {}

  private key(i: number, j: number): number { return (i + 2048) * 4096 + (j + 2048); }

  add(id: number, b: Box): void {
    const c = this.cell, i0 = Math.floor(b.x0 / c), i1 = Math.floor(b.x1 / c), j0 = Math.floor(b.z0 / c), j1 = Math.floor(b.z1 / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this.key(i, j);
      const l = this.cells.get(k);
      if (l) l.push(id); else this.cells.set(k, [id]);
    }
    if (id >= this.stamp.length) { const s = new Uint32Array(Math.max(id + 1, this.stamp.length * 2)); s.set(this.stamp); this.stamp = s; }
  }

  /** every id whose box might meet b, once each */
  query(b: Box, out: number[] = []): number[] {
    out.length = 0;
    const c = this.cell, i0 = Math.floor(b.x0 / c), i1 = Math.floor(b.x1 / c), j0 = Math.floor(b.z0 / c), j1 = Math.floor(b.z1 / c);
    const m = ++this.mark;
    if (m === 0xffffffff) { this.stamp.fill(0); this.mark = 1; }
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const l = this.cells.get(this.key(i, j));
      if (!l) continue;
      for (const id of l) if (this.stamp[id] !== this.mark) { this.stamp[id] = this.mark; out.push(id); }
    }
    return out;
  }
}
