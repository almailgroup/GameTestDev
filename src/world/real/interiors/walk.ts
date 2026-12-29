/**
 * Where there's room to walk on an opened storey (docs/interiors.md): a grid over it, worked out once in the
 * worker that builds the storey, and the ways across it, asked for by whoever sends people in (visits.ts).
 */
import type { BuiltStorey } from "./build";

type P2 = [number, number];

/** a grid: its corner (world x, z), its squares each way and their size, m; and which of them are clear (0: not; else which of the floor's parts it's in, 1 … 255: there's a way between any two squares of a part) */
export interface Walk { x0: number; z0: number; n: number; h: number; c: number; free: Uint8Array }

/** a mosque's carpet, m: how far from the wall whoever leads stands, from row to row, and from one man's middle to the next's (a niche of the carpet: shoulder to shoulder) */
export const ROW = { lead: 2.5, deep: 1.2, wide: 0.6 } as const;

/** half a person's width, and a bit; the grid's cells, m */
const WIDE = 0.24, CELL = 0.2;

/** (the search's own, used again for each) */
let FROM = new Int32Array(0), QUEUE = new Int32Array(0);

/** where there's room to walk on a storey, and ways across it */
export class WalkGrid {
  private readonly x0: number;
  private readonly z0: number;
  private readonly n: number;
  private readonly h: number;
  private readonly c: number;
  private readonly free: Uint8Array;

  constructor(w: Walk) { this.x0 = w.x0; this.z0 = w.z0; this.n = w.n; this.h = w.h; this.c = w.c; this.free = w.free; }

  /** the squares whose middles are in an outline, or within `w` of it: a row at a time */
  fill(r: Float32Array, w: number): void {
    const f = this.free, n = this.n, m = r.length, X: number[] = [];
    let b0 = Infinity, b1 = -Infinity;
    for (let k = 1; k < m; k += 2) { b0 = Math.min(b0, r[k]!); b1 = Math.max(b1, r[k]!); }
    for (let j = Math.max(0, this.j(b0)); j <= Math.min(this.h - 1, this.j(b1)); j++) {
      const z = this.z(j);
      X.length = 0;
      for (let k = 0, q = m - 2; k < m; q = k, k += 2) if ((r[k + 1]! > z) !== (r[q + 1]! > z)) X.push(r[k]! + ((z - r[k + 1]!) * (r[q]! - r[k]!)) / (r[q + 1]! - r[k + 1]!));
      X.sort((a, b) => a - b);
      for (let k = 0; k + 1 < X.length; k += 2) f.fill(1, j * n + Math.max(0, Math.min(n, this.i(X[k]! + this.c / 2))), j * n + Math.max(0, Math.min(n, this.i(X[k + 1]! + this.c / 2))));
    }
    for (let k = 0, q = m - 2; k < m; q = k, k += 2) {
      const ax = r[q]!, az = r[q + 1]!, dx = r[k]! - ax, dz = r[k + 1]! - az, l2 = dx * dx + dz * dz || 1;
      for (let j = Math.max(0, this.j(Math.min(az, az + dz) - w)); j <= Math.min(this.h - 1, this.j(Math.max(az, az + dz) + w)); j++) {
        // (the bit of the edge that's within reach of this row)
        const z = this.z(j);
        let t0 = 0, t1 = 1;
        if (Math.abs(dz) > 1e-6) { const u = (z - w - az) / dz, v = (z + w - az) / dz; t0 = Math.max(0, Math.min(u, v)); t1 = Math.min(1, Math.max(u, v)); if (t1 < t0) continue; }
        const xa = ax + dx * t0, xb = ax + dx * t1;
        for (let i = Math.max(0, this.i(Math.min(xa, xb) - w)); i <= Math.min(n - 1, this.i(Math.max(xa, xb) + w)); i++) {
          if (f[j * n + i]) continue;
          const x = this.x(i), t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
          if ((ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2 < w * w) f[j * n + i] = 1;
        }
      }
    }
  }
  /** not where boxes stand (7 numbers each) that somebody between y0 and y1 would walk into */
  cut(B: Float32Array, y0: number, y1: number): void {
    const f = this.free, n = this.n, h = this.h;
    for (let q = 0; q < B.length; q += 7) {
      if (B[q + 1]! + B[q + 4]! < y0 || B[q + 1]! - B[q + 4]! > y1) continue;
      const cs = Math.cos(B[q + 6]!), sn = Math.sin(B[q + 6]!), hx = B[q + 3]! + WIDE, hz = B[q + 5]! + WIDE, ex = Math.abs(cs) * hx + Math.abs(sn) * hz, ez = Math.abs(sn) * hx + Math.abs(cs) * hz;
      for (let j = Math.max(0, this.j(B[q + 2]! - ez)); j <= Math.min(h - 1, this.j(B[q + 2]! + ez)); j++) for (let i = Math.max(0, this.i(B[q]! - ex)); i <= Math.min(n - 1, this.i(B[q]! + ex)); i++) {
        const dx = this.x(i) - B[q]!, dz = this.z(j) - B[q + 2]!;
        if (Math.abs(dx * cs - dz * sn) < hx && Math.abs(dx * sn + dz * cs) < hz) f[j * n + i] = 0;
      }
    }
  }
  /** the floor's parts numbered (what can't be got to from the door's then no question of looking for a way) */
  part(): void {
    const f = this.free, n = this.n, N = f.length, todo: number[] = [], NEW = 255;
    for (let k = 0; k < N; k++) if (f[k]) f[k] = NEW;
    let id = 0;
    for (let s = 0; s < N; s++) {
      if (f[s] !== NEW) continue;
      // (more than there are numbers for: the last lot share one, and are looked for as they come)
      if (++id >= NEW) return;
      f[s] = id; todo.push(s);
      while (todo.length) { const k = todo.pop()!; for (const q of [k - 1, k + 1, k - n, k + n]) if (f[q] === NEW) { f[q] = id; todo.push(q); } }
    }
  }
  private i(x: number): number { return Math.floor((x - this.x0) / this.c); }
  private j(z: number): number { return Math.floor((z - this.z0) / this.c); }
  private x(i: number): number { return this.x0 + (i + 0.5) * this.c; }
  private z(j: number): number { return this.z0 + (j + 0.5) * this.c; }

  /** the free square nearest (x, z), within `r` m (−1: none) */
  private near(x: number, z: number, r: number): number {
    const i0 = this.i(x), j0 = this.j(z), m = Math.ceil(r / this.c);
    let best = -1, d = r;
    // (on floor themselves: that square)
    if (i0 >= 0 && j0 >= 0 && i0 < this.n && j0 < this.h && this.free[j0 * this.n + i0]) return j0 * this.n + i0;
    for (let j = Math.max(0, j0 - m); j <= Math.min(this.h - 1, j0 + m); j++) for (let i = Math.max(0, i0 - m); i <= Math.min(this.n - 1, i0 + m); i++) {
      if (!this.free[j * this.n + i]) continue;
      const l = Math.hypot(this.x(i) - x, this.z(j) - z);
      if (l < d) { d = l; best = j * this.n + i; }
    }
    return best;
  }

  /** which part of the floor (x, z) is on, or by (0: none): there's a way between any two places on the same one (no more than a look: `way` finds it) */
  on(x: number, z: number): number {
    const k = this.near(x, z, 0.7);
    return k < 0 ? 0 : this.free[k]!;
  }
  /** is there floor at (x, z) with room to stand about on it, `r` m every way? */
  roomy(x: number, z: number, r: number): boolean {
    for (let k = 0; k < 9; k++) { const a = k * Math.PI / 4, e = k < 8 ? r : 0, px = x + Math.sin(a) * e, pz = z + Math.cos(a) * e; if (!this.has(px, pz) || !this.free[this.j(pz) * this.n + this.i(px)]) return false; }
    return true;
  }

  /** the way from a to b (where it starts, its corners, b's own nearest spot the last), or null */
  way(ax: number, az: number, bx: number, bz: number): P2[] | null {
    const n = this.n, a = this.near(ax, az, 0.7), b = this.near(bx, bz, 0.7);
    if (a < 0 || b < 0 || this.free[a] !== this.free[b]) return null;
    const h = this.h, free = this.free, N = n * h;
    if (FROM.length < N) { FROM = new Int32Array(N); QUEUE = new Int32Array(N); }
    const from = FROM.fill(-2, 0, N), q = QUEUE;
    let end = 1;
    q[0] = b; from[b] = -1;
    // (from the far end, so following it back runs the right way; the outermost squares are never floor, so there's always a next one)
    for (let e = 0; e < end && from[a] === -2; e++) {
      const k = q[e]!, L = free[k - 1]!, R = free[k + 1]!, U = free[k - n]!, D = free[k + n]!;
      if (R && from[k + 1] === -2) { from[k + 1] = k; q[end++] = k + 1; }
      if (L && from[k - 1] === -2) { from[k - 1] = k; q[end++] = k - 1; }
      if (D && from[k + n] === -2) { from[k + n] = k; q[end++] = k + n; }
      if (U && from[k - n] === -2) { from[k - n] = k; q[end++] = k - n; }
      // (not between two corners)
      if (D && R && free[k + n + 1] && from[k + n + 1] === -2) { from[k + n + 1] = k; q[end++] = k + n + 1; }
      if (D && L && free[k + n - 1] && from[k + n - 1] === -2) { from[k + n - 1] = k; q[end++] = k + n - 1; }
      if (U && R && free[k - n + 1] && from[k - n + 1] === -2) { from[k - n + 1] = k; q[end++] = k - n + 1; }
      if (U && L && free[k - n - 1] && from[k - n - 1] === -2) { from[k - n - 1] = k; q[end++] = k - n - 1; }
    }
    if (from[a] === -2) return null;
    const cells: P2[] = [];
    for (let k = a; k >= 0; k = from[k]!) cells.push([this.x(k % n), this.z(Math.floor(k / n))]);
    // straight on wherever there's nothing in the way
    const out: P2[] = [cells[0]!];
    for (let k = 0; k < cells.length - 1;) { let t = Math.min(cells.length - 1, k + 60); while (t > k + 1 && !this.straight(cells[k]!, cells[t]!)) t = t - k > 8 ? k + Math.floor((t - k) * 0.7) : t - 1; out.push(cells[t]!); k = t; }
    return out;
  }
  /** the way from a to b round somebody standing at (ox, oz), `r` m clear of their middle, or null */
  round(ax: number, az: number, bx: number, bz: number, ox: number, oz: number, r: number): P2[] | null {
    const f = this.free, n = this.n, was: [number, number][] = [];
    for (let j = Math.max(0, this.j(oz - r)); j <= Math.min(this.h - 1, this.j(oz + r)); j++) for (let i = Math.max(0, this.i(ox - r)); i <= Math.min(n - 1, this.i(ox + r)); i++) {
      const k = j * n + i;
      if (f[k] && Math.hypot(this.x(i) - ox, this.z(j) - oz) < r) { was.push([k, f[k]!]); f[k] = 0; }
    }
    const w = this.way(ax, az, bx, bz);
    for (const [k, v] of was) f[k] = v;
    return w;
  }
  /** is there room to stand at b, on ground that can be got to from (or from by) a? */
  same(ax: number, az: number, bx: number, bz: number): boolean { const p = this.on(ax, az); return p > 0 && this.has(bx, bz) && this.free[this.j(bz) * this.n + this.i(bx)] === p; }
  /** `find` something with some of the floor out of bounds: rectangles, each before (`fore`), behind and to the sides of a point somebody faces `yaw` at */
  without<T>(there: readonly { x: number; z: number; yaw: number; fore: number; back: number; side: number }[], find: () => T): T {
    const f = this.free, n = this.n, was: [number, number][] = [];
    for (const q of there) {
      const s = Math.sin(q.yaw), c = Math.cos(q.yaw), r = Math.hypot(Math.max(q.fore, q.back), q.side);
      for (let j = Math.max(0, this.j(q.z - r)); j <= Math.min(this.h - 1, this.j(q.z + r)); j++) for (let i = Math.max(0, this.i(q.x - r)); i <= Math.min(n - 1, this.i(q.x + r)); i++) {
        const k = j * n + i, dx = this.x(i) - q.x, dz = this.z(j) - q.z, on = dx * s + dz * c;
        if (f[k] && on < q.fore && on > -q.back && Math.abs(dx * c - dz * s) < q.side) { was.push([k, f[k]!]); f[k] = 0; }
      }
    }
    try { return find(); } finally { for (const [k, v] of was) f[k] = v; }
  }
  private has(x: number, z: number): boolean { const i = this.i(x), j = this.j(z); return i >= 0 && j >= 0 && i < this.n && j < this.h; }
  /** can somebody be at b, and get there straight from a (wherever they are)? */
  clear(a: P2, b: P2): boolean { return this.has(a[0], a[1]) && this.has(b[0], b[1]) && !!this.free[this.j(b[1]) * this.n + this.i(b[0])] && this.straight(a, b); }
  private straight(a: P2, b: P2): boolean {
    const m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (this.c * 0.45)));
    for (let k = 1; k < m; k++) if (!this.free[this.j(a[1] + (b[1] - a[1]) * k / m) * this.n + this.i(a[0] + (b[0] - a[0]) * k / m)]) return false;
    return true;
  }
}

/** a storey's grid */
export function walkOf(b: Pick<BuiltStorey, "rooms" | "boxes" | "clear" | "things">): Walk {
  const Y = b.rooms[0]?.y0 ?? 0, rooms = b.rooms.filter(r => r.kind !== "lift");
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const { ring: r } of rooms) for (let k = 0; k < r.length; k += 2) { x0 = Math.min(x0, r[k]!); x1 = Math.max(x1, r[k]!); z0 = Math.min(z0, r[k + 1]!); z1 = Math.max(z1, r[k + 1]!); }
  if (!(x1 > x0)) return { x0: 0, z0: 0, n: 0, h: 0, c: CELL, free: new Uint8Array(0) };
  // (a mosque's hall in bigger squares; two over all round: the outermost are never floor)
  const c = Math.max(CELL, Math.sqrt((x1 - x0) * (z1 - z0) / 40000)), n = Math.ceil((x1 - x0) / c) + 4, h = Math.ceil((z1 - z0) / c) + 4;
  const w: Walk = { x0: x0 - 2 * c, z0: z0 - 2 * c, n, h, c, free: new Uint8Array(n * h) }, g = new WalkGrid(w);
  // in a room, or in the thickness of a wall beside one (the walls themselves come out next: what's left is the doorways)
  for (const { ring } of rooms) g.fill(ring, 0.2);
  for (const B of [b.boxes, b.clear, b.things]) g.cut(B, Y + 0.3, Y + 1.8);
  g.part();
  return w;
}
