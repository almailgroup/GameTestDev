import type { Box } from "./poly";

const LO = -256, HI = 1256;

/**
 * A bucket grid over a tile (and a little past it; anything further is in the edge cells), for
 * finding what's near a box quickly.
 */
export class Grid {
  private readonly n: number;
  private readonly cells: (number[] | undefined)[];
  private stamp: Uint32Array = new Uint32Array(1024);
  private mark = 0;
  constructor(readonly cell = 16) {
    this.n = Math.ceil((HI - LO) / cell);
    this.cells = new Array(this.n * this.n);
  }

  private ix(v: number): number { const i = Math.floor((v - LO) / this.cell); return i < 0 ? 0 : i >= this.n ? this.n - 1 : i; }

  add(id: number, b: Box): void {
    const i0 = this.ix(b.x0), i1 = this.ix(b.x1), j0 = this.ix(b.z0), j1 = this.ix(b.z1), n = this.n, cells = this.cells;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * n + i, l = cells[k];
      if (l) l.push(id); else cells[k] = [id];
    }
    if (id >= this.stamp.length) { const s = new Uint32Array(Math.max(id + 1, this.stamp.length * 2)); s.set(this.stamp); this.stamp = s; }
  }

  /** every id whose box might meet b, once each */
  query(b: Box, out: number[] = []): number[] {
    out.length = 0;
    const i0 = this.ix(b.x0), i1 = this.ix(b.x1), j0 = this.ix(b.z0), j1 = this.ix(b.z1), n = this.n, cells = this.cells, stamp = this.stamp;
    const m = ++this.mark;
    if (m === 0xffffffff) { stamp.fill(0); this.mark = 1; }
    const mk = this.mark;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const l = cells[j * n + i];
      if (!l) continue;
      for (let q = 0; q < l.length; q++) { const id = l[q]!; if (stamp[id] !== mk) { stamp[id] = mk; out.push(id); } }
    }
    return out;
  }
}
