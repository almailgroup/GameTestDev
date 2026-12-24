/**
 * What stands in each room, by the kind of room and its seed: furniture along the walls and in the middle,
 * never over a doorway or outside the room, never so that a door (or the rest of the room) can't be walked
 * to: each thing's tried on a grid of where a person can go, and left out if it would cut the way. Also each
 * room's floor, walls and ceiling, its lamps, rugs, curtains and pictures.
 */
import { inside, rng, type P2 } from "../blocks/mesh";
import { type Plan } from "../blocks/plan";
import { Layer, OWN, PIC } from "../blocks/textures";
import { boundsOf, edgeDistance, areaOf, middleOf } from "./poly";
import { qiblaIn, type Room, type Storey } from "./layout";
import { mat, Pat, pic, type Lamp, type Mat, type Mesher } from "./mesher";
import * as I from "./items";
import type { Item, Palette, SpotKind } from "./items";

/** an inner face of a room: from a to b with the room on its left (seen from above), and what's in it */
export interface Face {
  a: P2; b: P2; len: number;
  ux: number; uz: number;
  /** into the room */
  nx: number; nz: number;
  kind: "wall" | "outer" | "open" | "end";
  /** the doorways through it and the windows in it: from, to along it; a window's sill */
  doors: { t0: number; t1: number; h: number; id: number }[];
  windows: { t0: number; t1: number; y0: number; y1: number; arch: boolean; id: number; drawn: number }[];
  /** where an open door's leaf lies against it */
  leaves: { t0: number; t1: number }[];
}
export interface Shape { pts: P2[]; faces: Face[]; area: number }

export interface Placed { item: Item; x: number; z: number; yaw: number }
export interface Spot { kind: SpotKind; x: number; y: number; z: number; yaw: number }
export interface Furnished {
  placed: Placed[];
  lamps: Lamp[];
  floor: Mat;
  wall: Mat;
  /** a wainscot (tiles up to a height), or null */
  dado: { m: Mat; h: number } | null;
  ceil: Mat;
  skirting: Mat | null;
  /** drawn last: rugs, curtains, pictures, fittings */
  extras: ((m: Mesher) => void)[];
  /** a lit cove round the ceiling; a moulding there instead */
  cove: boolean;
  crown?: boolean;
  /** a band of darker stone let into the floor, this far from its walls */
  border?: { m: Mat; in: number };
  /** a face with a surface of its own */
  accent?: { f: Face; m: Mat };
  /** a prayer hall's rows: which way they pray (a unit vector), and a point of the line the first of them's 1.7 m behind */
  rows?: { to: P2; at: P2 };
  /** what's up on the walls: on which face, its middle along it, how wide, from what height to what */
  high: readonly { f: Face; t: number; w: number; y0: number; y1: number }[];
  /** the prayer times' board: on which face, from where to where along it */
  board?: { f: Face; t0: number; t1: number };
}

const RAD = 0.37;

/** a room's floor plan as a grid: where a person can stand, and what's been put where */
class Grid {
  readonly n: number; readonly m: number; readonly c: number; readonly x0: number; readonly z0: number;
  /** 0 free; 1 a wall's too near; 2 something's there */
  readonly cell: Uint8Array;
  readonly rects: { x: number; z: number; hw: number; hd: number; yaw: number }[] = [];
  private readonly mark: Int32Array;
  private stamp = 0;
  constructor(readonly shape: Shape, readonly anchors: P2[]) {
    const b = boundsOf(shape.pts);
    this.c = shape.area > 160 ? 0.25 : shape.area > 40 ? 0.17 : 0.12;
    this.x0 = b.x0; this.z0 = b.z0;
    this.n = Math.max(1, Math.ceil((b.x1 - b.x0) / this.c)); this.m = Math.max(1, Math.ceil((b.z1 - b.z0) / this.c));
    this.cell = new Uint8Array(this.n * this.m); this.mark = new Int32Array(this.n * this.m);
    for (let j = 0; j < this.m; j++) for (let i = 0; i < this.n; i++) {
      const x = this.x0 + (i + 0.5) * this.c, z = this.z0 + (j + 0.5) * this.c;
      let near = !inside(x, z, shape.pts);
      if (!near) for (const f of shape.faces) {
        if (f.kind === "open") continue;
        const t = (x - f.a[0]) * f.ux + (z - f.a[1]) * f.uz, d = (x - f.a[0]) * f.nx + (z - f.a[1]) * f.nz;
        if (d < RAD - 0.08 && d > -0.05 && t > -0.1 && t < f.len + 0.1 && !f.doors.some(q => t > q.t0 + 0.24 && t < q.t1 - 0.24)) { near = true; break; }
      }
      this.cell[j * this.n + i] = near ? 1 : 0;
    }
  }
  at(x: number, z: number): number { const i = Math.floor((x - this.x0) / this.c), j = Math.floor((z - this.z0) / this.c); return i < 0 || j < 0 || i >= this.n || j >= this.m ? -1 : j * this.n + i; }

  /** the nearest free cell to a point */
  private near(x: number, z: number): number {
    const k = this.at(x, z);
    if (k >= 0 && !this.cell[k]) return k;
    for (let r = 1; r < 7; r++) for (let a = -r; a <= r; a++) for (const [dx, dz] of [[a, -r], [a, r], [-r, a], [r, a]] as const) { const q = this.at(x + dx * this.c, z + dz * this.c); if (q >= 0 && !this.cell[q]) return q; }
    return -1;
  }

  /** can you still walk from each door to every other (and to most of the floor)? */
  connected(): boolean {
    if (!this.anchors.length) return true;
    const s = this.near(this.anchors[0]![0], this.anchors[0]![1]);
    if (s < 0) return false;
    const st = ++this.stamp, q = [s];
    this.mark[s] = st;
    let got = 0;
    while (q.length) {
      const k = q.pop()!, i = k % this.n, j = (k - i) / this.n;
      got++;
      if (i > 0 && !this.cell[k - 1] && this.mark[k - 1] !== st) { this.mark[k - 1] = st; q.push(k - 1); }
      if (i < this.n - 1 && !this.cell[k + 1] && this.mark[k + 1] !== st) { this.mark[k + 1] = st; q.push(k + 1); }
      if (j > 0 && !this.cell[k - this.n] && this.mark[k - this.n] !== st) { this.mark[k - this.n] = st; q.push(k - this.n); }
      if (j < this.m - 1 && !this.cell[k + this.n] && this.mark[k + this.n] !== st) { this.mark[k + this.n] = st; q.push(k + this.n); }
    }
    for (const a of this.anchors) { const k = this.near(a[0], a[1]); if (k < 0 || this.mark[k] !== st || Math.hypot(this.x0 + (k % this.n + 0.5) * this.c - a[0], this.z0 + (Math.floor(k / this.n) + 0.5) * this.c - a[1]) > 0.35) return false; }
    let free = 0;
    for (let k = 0; k < this.cell.length; k++) if (!this.cell[k]) free++;
    return got > free * 0.8;
  }

  /** would a turned rectangle (its middle, its half sizes) be clear of the walls and everything put down? */
  fits(x: number, z: number, hw: number, hd: number, yaw: number, gap = 0): boolean {
    const c = Math.cos(yaw), s = Math.sin(yaw), P = this.shape.pts;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
      const px = x + a * hw * 0.99 * c + b * hd * 0.99 * s, pz = z - a * hw * 0.99 * s + b * hd * 0.99 * c;
      if (!inside(px, pz, P) && edgeDistance(px, pz, P) > 0.03) return false;
    }
    for (const r of this.rects) if (overlap(x, z, hw + gap, hd + gap, yaw, r.x, r.z, r.hw, r.hd, r.yaw)) return false;
    return true;
  }

  /** put a solid down (undo: the cells it took) */
  block(x: number, z: number, hw: number, hd: number, yaw: number): number[] {
    const c = Math.cos(yaw), s = Math.sin(yaw), R = Math.hypot(hw, hd) + RAD, took: number[] = [];
    for (let j = Math.max(0, Math.floor((z - R - this.z0) / this.c)); j <= Math.min(this.m - 1, Math.floor((z + R - this.z0) / this.c)); j++)
      for (let i = Math.max(0, Math.floor((x - R - this.x0) / this.c)); i <= Math.min(this.n - 1, Math.floor((x + R - this.x0) / this.c)); i++) {
        const k = j * this.n + i;
        if (this.cell[k]) continue;
        const dx = this.x0 + (i + 0.5) * this.c - x, dz = this.z0 + (j + 0.5) * this.c - z, u = Math.abs(dx * c - dz * s) - hw, v = Math.abs(dx * s + dz * c) - hd;
        if (Math.hypot(Math.max(0, u), Math.max(0, v)) < RAD) { this.cell[k] = 2; took.push(k); }
      }
    return took;
  }
}

/** do two turned rectangles overlap? */
function overlap(ax: number, az: number, aw: number, ad: number, ay: number, bx: number, bz: number, bw: number, bd: number, by: number): boolean {
  const dx = bx - ax, dz = bz - az, ca = Math.cos(ay), sa = Math.sin(ay), cb = Math.cos(by), sb = Math.sin(by), e = 0.012;
  const ux = [ca, -sa] as const, uz = [sa, ca] as const, vx = [cb, -sb] as const, vz = [sb, cb] as const;
  for (const n of [ux, uz, vx, vz]) {
    const d = Math.abs(dx * n[0] + dz * n[1]);
    const r = aw * Math.abs(ux[0] * n[0] + ux[1] * n[1]) + ad * Math.abs(uz[0] * n[0] + uz[1] * n[1]) + bw * Math.abs(vx[0] * n[0] + vx[1] * n[1]) + bd * Math.abs(vz[0] * n[0] + vz[1] * n[1]);
    if (d > r - e) return false;
  }
  return true;
}

class Furnisher {
  readonly placed: Placed[] = [];
  readonly lamps: Lamp[] = [];
  readonly extras: ((m: Mesher) => void)[] = [];
  /** what's up on the walls */
  readonly high: { f: Face; t: number; w: number; y0: number; y1: number }[] = [];
  readonly grid: Grid;
  readonly mid: P2;
  readonly b: ReturnType<typeof boundsOf>;
  constructor(readonly shape: Shape, readonly y: number, readonly ceil: number, readonly r: () => number, readonly pal: Palette, readonly lite: boolean) {
    // (a step inside each doorway: these must stay joined up)
    const anchors: P2[] = [];
    for (const f of shape.faces) {
      for (const d of f.doors) { const t = (d.t0 + d.t1) / 2; anchors.push([f.a[0] + f.ux * t + f.nx * 0.5, f.a[1] + f.uz * t + f.nz * 0.5]); }
      if (f.kind === "open" && f.len > 0.8) anchors.push([(f.a[0] + f.b[0]) / 2 + f.nx * 0.4, (f.a[1] + f.b[1]) / 2 + f.nz * 0.4]);
    }
    this.grid = new Grid(shape, anchors);
    this.mid = middleOf(shape.pts);
    this.b = boundsOf(shape.pts);
    // (nothing in a doorway's way in; an open side kept open)
    for (const f of shape.faces) {
      for (const d of f.doors) this.keep(f, (d.t0 + d.t1) / 2, d.t1 - d.t0 + 0.1, 0.95);
      if (f.kind === "open") this.keep(f, f.len / 2, f.len, 0.7);
      for (const l of f.leaves) this.keep(f, (l.t0 + l.t1) / 2, l.t1 - l.t0, 0.14);
    }
  }
  private keep(f: Face, t: number, w: number, d: number): void {
    this.grid.rects.push({ x: f.a[0] + f.ux * t + f.nx * d / 2, z: f.a[1] + f.uz * t + f.nz * d / 2, hw: w / 2, hd: d / 2, yaw: Math.atan2(f.nx, f.nz) });
  }

  /** put a thing with its back's middle at (x, z), facing `yaw` (false: it won't go there) */
  put(item: Item, x: number, z: number, yaw: number, gap = 0): boolean {
    const s = Math.sin(yaw), c = Math.cos(yaw), g = this.grid;
    if (!g.fits(x + s * item.d / 2, z + c * item.d / 2, item.w / 2, item.d / 2, yaw, gap)) return false;
    const solids = item.solid === undefined ? [{ x: 0, z: item.d / 2, w: item.w, d: item.d, h: item.h }] : item.solid ?? [], took: number[] = [];
    for (const q of solids) if ((q.y0 ?? 0) < 1.7) took.push(...g.block(x + q.x * c + q.z * s, z - q.x * s + q.z * c, q.w / 2, q.d / 2, yaw));
    if (took.length && !g.connected()) { for (const k of took) g.cell[k] = 0; return false; }
    g.rects.push({ x: x + s * item.d / 2, z: z + c * item.d / 2, hw: item.w / 2, hd: item.d / 2, yaw });
    this.placed.push({ item, x, z, yaw });
    if (item.lamp) this.lamps.push({ x: x + item.lamp[0] * c + item.lamp[2] * s, y: this.y + item.lamp[1], z: z - item.lamp[0] * s + item.lamp[2] * c, i: item.lamp[3], always: false });
    return true;
  }
  /** at a point of a wall's face: t along it (the thing's middle), `out` from it */
  on(item: Item, f: Face, t: number, out = 0.015, gap = 0): boolean {
    if (t - item.w / 2 < -0.01 || t + item.w / 2 > f.len + 0.01) return false;
    if (item.h > 1.0 && f.windows.some(w => w.y0 < item.h - 0.05 && t + item.w / 2 > w.t0 - 0.02 && t - item.w / 2 < w.t1 + 0.02)) return false;
    return this.put(item, f.a[0] + f.ux * t + f.nx * out, f.a[1] + f.uz * t + f.nz * out, Math.atan2(f.nx, f.nz), gap);
  }
  /** against the wall that suits it best: `like` scores a face (and a place along it) */
  wall(item: Item, like: (f: Face, t: number) => number = () => 0, step = 0.3): { f: Face; t: number } | null {
    const tries: { f: Face; t: number; s: number }[] = [];
    for (const f of this.shape.faces) {
      if (f.kind === "open" || f.len < item.w - 0.01) continue;
      const lo = item.w / 2, hi = f.len - item.w / 2, n = Math.max(0, Math.ceil((hi - lo) / step));
      for (let k = 0; k <= n; k++) { const t = n ? lo + (hi - lo) * k / n : (lo + hi) / 2; tries.push({ f, t, s: like(f, t) }); }
    }
    tries.sort((a, b) => b.s - a.s);
    for (const q of tries) if (q.s > -100 && this.on(item, q.f, q.t)) return q;
    return null;
  }
  /** along a wall's face, wherever there's room, things as wide as the gap (min … max) */
  run(f: Face, depth: number, min: number, max: number, high: number, make: (w: number) => Item): number {
    if (f.kind === "open" || f.len < min) return 0;
    const yaw = Math.atan2(f.nx, f.nz), st = 0.15, n = Math.floor(f.len / st), free: boolean[] = [];
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) * f.len / n, x = f.a[0] + f.ux * t + f.nx * (depth / 2 + 0.015), z = f.a[1] + f.uz * t + f.nz * (depth / 2 + 0.015);
      free.push(this.grid.fits(x, z, f.len / n / 2, depth / 2, yaw) && !f.windows.some(w => w.y0 < high - 0.05 && t > w.t0 - 0.05 && t < w.t1 + 0.05));
    }
    let got = 0;
    for (let k = 0; k < n;) {
      if (!free[k]) { k++; continue; }
      let e = k;
      while (e < n && free[e]) e++;
      let t = k * f.len / n + 0.02;
      const end = e * f.len / n - 0.02;
      while (end - t >= min) { const left = end - t, w = left > max ? (left - max < min ? left / 2 : max) : left; if (this.on(make(w), f, t + w / 2)) got++; t += w + 0.005; }
      k = e + 1;
    }
    return got;
  }
  /** in the middle of the room, or as near it as it'll go */
  centre(item: Item, yaw: number, at: P2 = this.mid): boolean {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (const [a, b] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]] as const) if (this.put(item, at[0] + a - s * item.d / 2, at[1] + b - c * item.d / 2, yaw)) return true;
    return false;
  }
  corner(item: Item): boolean { return !!this.wall(item, (f, t) => -Math.min(t - item.w / 2, f.len - t - item.w / 2) * 10 + this.r()); }
  /** the longest face with the fewest holes in it */
  best(like: (f: Face) => number): Face | null { let b: Face | null = null, s = -Infinity; for (const f of this.shape.faces) if (f.kind !== "open" && f.kind !== "end") { const v = like(f); if (v > s) { s = v; b = f; } } return b; }

  /** ceiling lamps over the room, spaced `gap` apart: a disc, a panel of light, a chandelier */
  light(style: "disc" | "panel" | "chandelier" | "bulb" | "highbay" | "spots", gap: number, i: number, always = false): void {
    const { b, shape } = this, w = b.x1 - b.x0, d = b.z1 - b.z0, nx = Math.max(1, Math.round(w / gap)), nz = Math.max(1, Math.round(d / gap)), Y = this.y + this.ceil, at: P2[] = [];
    for (let k = 0; k < nx; k++) for (let j = 0; j < nz; j++) { const x = b.x0 + (k + 0.5) * w / nx, z = b.z0 + (j + 0.5) * d / nz; if (inside(x, z, shape.pts) && edgeDistance(x, z, shape.pts) > 0.35) at.push([x, z]); }
    if (!at.length) at.push(this.mid);
    // (a panel fills two squares of a hung ceiling: Pat.CeilingTile)
    if (style === "panel") for (const q of at) { const x = Math.floor(q[0] / 0.6) * 0.6 + 0.3, z = Math.round(q[1] / 0.6) * 0.6; if (inside(x, z, shape.pts) && edgeDistance(x, z, shape.pts) > 0.6) { q[0] = x; q[1] = z; } }
    // (no more lamps than the light's worked out from; the rest are only drawn)
    const every = Math.max(1, Math.ceil(at.length / 9));
    at.forEach(([x, z], k) => { if (k % every === 0) this.lamps.push({ x, y: Y - (style === "chandelier" ? 0.7 : style === "highbay" ? 0.9 : 0.2), z, i: i * Math.min(every, 3), always }); });
    const glow = mat("#fff4de", Layer.Plain, 0, always ? 0.95 : 1), rim = mat("#e9e6df", Layer.Plain, 0.4), gold = mat("#c9a24a", Layer.Plain, 0.85), L = this.y;
    void L;
    this.extras.push(m => {
      for (const [x, z] of at) {
        if (style === "disc") { m.cyl(x, this.ceil - 0.07, z, 0.2, 0.22, 0.07, 14, rim, false); m.disc(x, this.ceil - 0.07, z, 0.2, 14, glow); }
        else if (style === "spots") for (const q of [[-0.5, 0], [0.5, 0]] as const) { m.cyl(x + q[0], this.ceil - 0.015, z + q[1], 0.07, 0.07, 0.015, 10, rim, false); m.disc(x + q[0], this.ceil - 0.012, z + q[1], 0.055, 10, glow); }
        else if (style === "panel") for (const [e, y, c] of [[0.03, 0.012, rim], [0, 0.017, glow]] as const) m.quad([x - 0.3 - e, this.ceil - y, z - 0.6 - e], [x + 0.3 + e, this.ceil - y, z - 0.6 - e], [x + 0.3 + e, this.ceil - y, z + 0.6 + e], [x - 0.3 - e, this.ceil - y, z + 0.6 + e], c);
        else if (style === "bulb") { m.bar([x, this.ceil, z], [x, this.ceil - 0.35, z], 0.012, rim); m.ball(x, this.ceil - 0.4, z, 0.07, glow, 8); }
        else if (style === "highbay") { m.bar([x, this.ceil, z], [x, this.ceil - 0.7, z], 0.03, rim); m.cyl(x, this.ceil - 1.05, z, 0.28, 0.1, 0.32, 12, rim, false); m.disc(x, this.ceil - 1.04, z, 0.26, 12, glow); }
        else { const h = this.ceil - 0.75; m.bar([x, this.ceil, z], [x, h + 0.2, z], 0.02, gold); m.cyl(x, h + 0.05, z, 0.05, 0.08, 0.2, 8, gold); for (let q = 0; q < 6; q++) { const a = q * Math.PI / 3, c = Math.cos(a), s = Math.sin(a); m.bar([x, h + 0.1, z], [x + c * 0.36, h + 0.02, z + s * 0.36], 0.018, gold); m.cyl(x + c * 0.36, h + 0.02, z + s * 0.36, 0.05, 0.03, 0.03, 6, gold); m.cyl(x + c * 0.36, h + 0.05, z + s * 0.36, 0.022, 0.034, 0.11, 6, glow); } }
      }
    });
  }
  /** a carpet, unless it'd lie over another or out of the room */
  rug(x: number, z: number, w: number, d: number, yaw: number, l: Layer = Layer.Rug): void {
    if (this.rugs.some(q => overlap(x, z, w / 2, d / 2, yaw, ...q))) return;
    this.rugs.push([x, z, w / 2, d / 2, yaw]);
    this.extras.push(m => I.rugAt(m, x, z, w, d, yaw, l));
  }
  private readonly rugs: [number, number, number, number, number][] = [];

  /** the best clear stretch of wall `w` wide from y0 to y1 (no doorway in it, no window, nothing standing before it), if there's one: its face, its middle along it */
  clear(w: number, y0: number, y1: number, like: (f: Face, t: number) => number): { f: Face; t: number } | null {
    let best: { f: Face; t: number } | null = null, s = -Infinity;
    for (const f of this.shape.faces) {
      if (f.kind === "open" || f.kind === "end" || f.len < w + 0.1) continue;
      const lo = w / 2 + 0.05, n = Math.max(1, Math.ceil((f.len - 2 * lo) / 0.2));
      for (let k = 0; k <= n; k++) {
        const t = lo + (f.len - 2 * lo) * k / n, v = like(f, t);
        if (v <= s || f.doors.some(d => t + w / 2 > d.t0 - 0.12 && t - w / 2 < d.t1 + 0.12) || f.windows.some(q => q.y1 > y0 && q.y0 < y1 && t + w / 2 > q.t0 - 0.08 && t - w / 2 < q.t1 + 0.08)) continue;
        const x = f.a[0] + f.ux * t + f.nx * 0.1, z = f.a[1] + f.uz * t + f.nz * 0.1;
        if (this.high.some(q => q.f === f && y1 > q.y0 && y0 < q.y1 && Math.abs(q.t - t) < (q.w + w) / 2)) continue;
        if (this.placed.some(p => { if (p.item.h < y0) return false; const c = Math.cos(p.yaw), q = Math.sin(p.yaw), dx = x - p.x, dz = z - p.z, a = dx * c - dz * q, b = dx * q + dz * c; return Math.hypot(Math.max(0, Math.abs(a) - p.item.w / 2), Math.max(0, -b, b - p.item.d)) < w / 2 + 0.05; })) continue;
        s = v; best = { f, t };
      }
    }
    return best;
  }

  /** pictures on the bare stretches of wall */
  art(n: number, cells: readonly number[]): void {
    let left = n;
    for (const f of [...this.shape.faces].sort((a, b) => b.len - a.len)) {
      if (left <= 0) break;
      if (f.kind === "open" || f.kind === "end" || f.len < 1.6) continue;
      const w = 0.75 + this.r() * 0.35, h = w * (0.7 + this.r() * 0.2), y0 = 1.45;
      for (const t of [f.len / 2, f.len * 0.3, f.len * 0.7]) {
        if (f.doors.some(d => t + w / 2 > d.t0 - 0.12 && t - w / 2 < d.t1 + 0.12) || f.windows.some(q => t + w / 2 > q.t0 - 0.35 && t - w / 2 < q.t1 + 0.35)) continue;
        const px = f.a[0] + f.ux * t, pz = f.a[1] + f.uz * t;
        if (this.high.some(q => q.f === f && q.y1 > y0 - 0.05 && q.y0 < y0 + h + 0.05 && Math.abs(q.t - t) < (q.w + w) / 2 + 0.1)) continue;
        if (this.placed.some(p => p.item.h > y0 - 0.1 && Math.hypot(p.x - px, p.z - pz) < p.item.w / 2 + w / 2 + 0.1)) continue;
        const k = cells[Math.floor(this.r() * cells.length)]!, yaw = Math.atan2(f.nx, f.nz), frame = this.r() < 0.5 ? mat("#c9a24a", Layer.Plain, 0.7) : mat("#2a211b", Layer.Wood, 0.3);
        this.extras.push(m => m.at(px + f.nx * 0.004, 0, pz + f.nz * 0.004, yaw, () => { m.box(0, y0 - 0.04, 0.015, w + 0.08, h + 0.08, 0.03, frame, { under: true }); I.picture(m, k, 0, y0, 0.032, w, h, 0, 0.3); }));
        this.high.push({ f, t, w: w + 0.08, y0: y0 - 0.04, y1: y0 + h + 0.04 });
        left--;
        break;
      }
    }
  }

  /** something fixed to a wall, drawn in the wall's own frame (X along it, +z into the room), where `clear` finds room for it */
  fix(w: number, y0: number, y1: number, like: (f: Face, t: number) => number, draw: (m: Mesher) => void): { f: Face; t: number } | null {
    const q = this.clear(w, y0, y1, like);
    if (q) { this.high.push({ ...q, w, y0, y1 }); this.extras.push(m => m.at(q.f.a[0] + q.f.ux * q.t + q.f.nx * 0.006, 0, q.f.a[1] + q.f.uz * q.t + q.f.nz * 0.006, Math.atan2(q.f.nx, q.f.nz), () => draw(m))); }
    return q;
  }
  /** split units up on the walls, as in every room in Kuwait that's lived in */
  cooled(n = 1): void {
    if (this.ceil < 2.6) return;
    const y = Math.min(2.55, this.ceil - 0.52);
    for (let k = 0; k < n; k++) this.fix(1.3, y, y + 0.32, (f, t) => f.windows.length * 0.6 - Math.abs(t - f.len / 2) * 0.1 - (this.high.some(q => q.f === f) ? 5 : 0), m => {
      m.box(0, y, 0.1, 0.92, 0.29, 0.19, UNIT, { under: true }); m.quad([-0.42, y + 0.012, 0.194], [0.42, y + 0.012, 0.194], [0.42, y + 0.06, 0.197], [-0.42, y + 0.06, 0.197], DARK);
      m.box(0, y + 0.075, 0.196, 0.86, 0.006, 0.004, DARK); m.box(0.36, y + 0.12, 0.196, 0.03, 0.012, 0.004, mat("#62d08a", Layer.Plain, 0, 0.8));
    });
  }
  /** lights on the walls, a pair on each long bare face: their glow goes up it and down */
  sconces(n: number): void {
    if (this.lite) return;
    for (let k = 0; k < n; k++) { const q = this.fix(0.5, 1.6, 2.1, f => f.len * 0.2 - (this.high.some(e => e.f === f) ? 3 : 0), m => { m.box(0, 1.72, 0.012, 0.09, 0.26, 0.02, GILT); m.bar([0, 1.78, 0.02], [0, 1.78, 0.1], 0.02, GILT); m.cyl(0, 1.76, 0.1, 0.045, 0.07, 0.17, 10, LAMP, false); }); if (q) this.lamps.push({ x: q.f.a[0] + q.f.ux * q.t + q.f.nx * 0.22, y: this.y + 1.95, z: q.f.a[1] + q.f.uz * q.t + q.f.nz * 0.22, i: 0.28, always: false }); }
  }
  /** a round clock */
  time(): void { this.fix(0.5, 1.95, 2.4, f => -f.windows.length, m => { m.at(0, 2.17, 0.02, 0, () => { const n = 16; for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, b = (k + 1) / n * Math.PI * 2; m.quad([0, 0, 0], [Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0], [Math.cos(b) * 0.17, Math.sin(b) * 0.17, 0], [0, 0, 0], FACE); m.quad([Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.01], [Math.cos(a) * 0.195, Math.sin(a) * 0.195, 0.01], [Math.cos(b) * 0.195, Math.sin(b) * 0.195, 0.01], [Math.cos(b) * 0.17, Math.sin(b) * 0.17, 0.01], DARK); } m.bar([0, 0, 0.008], [0.06, 0.06, 0.008], 0.012, DARK); m.bar([0, 0, 0.008], [-0.03, 0.13, 0.008], 0.009, DARK); }); }); }
  /** a switch by each doorway */
  switches(): void {
    for (const f of this.shape.faces) for (const d of f.doors) for (const t of [d.t1 + 0.24, d.t0 - 0.24]) {
      if (t < 0.12 || t > f.len - 0.12 || f.doors.some(q => t > q.t0 - 0.1 && t < q.t1 + 0.1) || f.windows.some(q => t > q.t0 - 0.1 && t < q.t1 + 0.1) || f.leaves.some(q => t > q.t0 - 0.05 && t < q.t1 + 0.05)) continue;
      this.extras.push(m => m.at(f.a[0] + f.ux * t, 1.16, f.a[1] + f.uz * t, Math.atan2(f.nx, f.nz), () => { m.box(0, 0, 0.006, 0.085, 0.085, 0.012, UNIT); m.quad([-0.022, 0.018, 0.0135], [0.022, 0.018, 0.0135], [0.022, 0.068, 0.0135], [-0.022, 0.068, 0.0135], FACE); }));
      break;
    }
  }
  /** small lights let into the ceiling, a little way in from the walls */
  downlights(gap = 1.7, inn = 0.7): void {
    const Y = this.ceil - 0.004, n = this.lite ? 6 : 8;
    let left = this.lite ? 8 : 22;
    for (const f of this.shape.faces) {
      if (f.kind === "end" || f.len < 1.6) continue;
      const c = Math.max(1, Math.round((f.len - 2 * inn) / gap));
      for (let k = 0; k < c && left > 0; k++) {
        const t = c === 1 ? f.len / 2 : inn + (f.len - 2 * inn) * k / c + (f.len - 2 * inn) / c / 2, x = f.a[0] + f.ux * t + f.nx * inn, z = f.a[1] + f.uz * t + f.nz * inn;
        if (!inside(x, z, this.shape.pts) || edgeDistance(x, z, this.shape.pts) < inn - 0.05) continue;
        left--; this.extras.push(m => { m.disc(x, Y - 0.002, z, 0.075, n, UNIT); m.disc(x, Y - 0.006, z, 0.05, n, LAMP); });
      }
    }
  }
  /** sheets pinned up side by side: a class's drawings, an office's notices */
  posters(n: number): void {
    const C = ["#e9c84a", "#6fb0d8", "#e58a6a", "#8fc27a", "#f2efe6", "#c79ad0"];
    for (let k = 0; k < n; k++) this.fix(1.9, 1.2, 2.0, f => f.len * 0.1 - (this.high.some(q => q.f === f) ? 2 : 0), m => { m.box(0, 1.2, 0.01, 1.8, 0.8, 0.02, mat("#b98f62", Layer.Weave)); for (let q = 0; q < 10; q++) { const x = -0.72 + (q % 5) * 0.36, y = 1.25 + Math.floor(q / 5) * 0.38, a = mat(C[(q * 5 + k) % 6]!, Layer.Plain, 0.1); m.quad([x - 0.13, y, 0.022], [x + 0.13, y, 0.022], [x + 0.13, y + 0.33, 0.022], [x - 0.13, y + 0.33, 0.022], a); m.quad([x - 0.07, y + 0.1, 0.024], [x + 0.07, y + 0.1, 0.024], [x + 0.05, y + 0.22, 0.024], [x - 0.04, y + 0.24, 0.024], mat(C[(q * 5 + k + 2) % 6]!)); } });
  }
  /** pillars down a wide floor, seven metres or so apart, where nothing's in their way */
  pillars(): void {
    const { b } = this, w = b.x1 - b.x0, d = b.z1 - b.z0, nx = Math.floor(w / 7), nz = Math.floor(d / 7);
    for (let i = 1; i < nx + 1; i++) for (let j = 1; j < nz + 1; j++) { const x = b.x0 + i * w / (nx + 1), z = b.z0 + j * d / (nz + 1); if (inside(x, z, this.shape.pts) && edgeDistance(x, z, this.shape.pts) > 1.6) this.put(I.pillar(this.ceil), x, z - 0.31, 0); }
  }
  /** somewhere to sit in the middle of a wide floor: two sofas across a low table on a rug, chairs at its ends */
  group(x: number, z: number, yaw: number, best = false, rug: Layer = Layer.Rug): boolean {
    const c = Math.cos(yaw), s = Math.sin(yaw), P = this.pal, at = (u: number, v: number): P2 => [x + u * c + v * s, z - u * s + v * c], a = at(0, -1.95), b = at(0, 1.95), t = at(0, -0.3);
    if (!this.put(I.sofa(P, 3, this.r, best), a[0], a[1], yaw, 0.1)) return false;
    this.put(I.sofa(P, 3, this.r, best), b[0], b[1], yaw + Math.PI, 0.1); this.put(I.coffeeTable(P), t[0], t[1], yaw);
    for (const e of [-1, 1]) { const q = at(e * 2.35, 0); this.put(I.armchair(P, best), q[0], q[1], yaw - e * Math.PI / 2, 0.05); }
    this.rug(x, z, 3.4, 2.5, yaw, rug);
    return true;
  }

  /** curtains at the windows: a rod, a drape each side drawn as far as somebody left it (as far as they look from outside) */
  curtains(c: Mat): void {
    for (const f of this.shape.faces) for (const w of f.windows) {
      const W = w.t1 - w.t0;
      if (W < 0.6 || w.y0 > 1.3) continue;
      const top = Math.min(this.ceil - 0.06, w.y1 + 0.22), low = w.y0 < 0.4 || this.r() < 0.5 ? 0.03 : w.y0 - 0.2, yaw = Math.atan2(f.nx, f.nz), rod = mat("#8a6a3a", Layer.Plain, 0.6);
      // (the wall's own frame looks into the room, so along it runs backwards: from its end)
      const e0 = f.len - w.t1, e1 = f.len - w.t0, x0 = Math.max(0.05, e0 - 0.2), x1 = Math.min(f.len - 0.05, e1 + 0.2), d = Math.max(0.16, w.drawn * W / 2);
      this.extras.push(m => m.at(f.b[0], 0, f.b[1], yaw, () => {
        m.bar([x0, top, 0.1], [x1, top, 0.1], 0.03, rod);
        for (const [a, b] of [[x0, Math.min(e0 + d, (x0 + x1) / 2)], [Math.max(e1 - d, (x0 + x1) / 2), x1]] as const) {
          const n = Math.max(3, Math.round((b - a) / 0.09)), u = (b - a) / n;
          for (let k = 0; k < n; k++) { const z0 = k % 2 ? 0.13 : 0.06, z1 = k % 2 ? 0.06 : 0.13, p = a + k * u, q = p + u, h = [k / n * 0.8, low, (k + 1) / n * 0.8, low, (k + 1) / n * 0.8, top, k / n * 0.8, top]; m.quad([p, low, z0], [q, low, z1], [q, top, z1], [p, top, z0], c, h); m.quad([q, low, z1 - 0.004], [p, low, z0 - 0.004], [p, top, z0 - 0.004], [q, top, z1 - 0.004], c, h); }
        }
      }));
    }
  }
}

const UNIT = mat("#f4f3ef", Layer.Plain, 0.4), DARK = mat("#1d1e20", Layer.Plain, 0.3), FACE = mat("#fbfaf6", Layer.Plain, 0.2), GILT = mat("#c9a24a", Layer.Plain, 0.85), LAMP = mat("#fff4de", Layer.Plain, 0, 1);
/** an office's, a shop's, a school's hung ceiling */
const HUNG = mat("#efeee9", Layer.Plain, 0, 0, Pat.CeilingTile);
const WHITE = mat("#efece4", Layer.Stucco), CEIL = mat("#f3f1ea", Layer.Stucco);
const TILE = ["#e9e4da", "#dfe5e4", "#e4dccb", "#c9d3d0"] as const;
const pick = <T>(r: () => number, l: readonly T[]): T => l[Math.floor(r() * l.length) % l.length]!;

/** a home's own colours and floors, the same in every room of it */
export interface Home { pal: Palette; wall: Mat; floor: Mat; soft: Mat; seed: number; /** the band let into its floors; its best room's paper; the kitchen's floor */ band: Mat; paper: Mat; hard: Mat }
export function homeOf(seed: number): Home {
  const r = rng(seed * 48271 + 11), pal = I.palette(r);
  const wall = mat(pick(r, ["#f0e4cc", "#ecdcc0", "#efe9dc", "#e6d6b8", "#e5e3d6", "#efdcc2", "#dfe0d2"]), Layer.Stucco);
  // (stone in slabs, veined, or the older 60 cm marble with a dark lozenge at its corners, or terrazzo)
  const floor = pick(r, [mat("#dccdb2", Layer.Marble, 0.72), mat("#d6c3a4", Layer.Plain, 0.72, 0, Pat.Slab), mat("#cfc9bd", Layer.Plain, 0.75, 0, Pat.Slab), mat("#e2d8c6", Layer.Marble, 0.6, 0, Pat.Cabochon), mat("#d5cab6", Layer.Plain, 0.5, 0, Pat.Terrazzo)]);
  const soft = pick(r, [mat("#b98f62", Layer.Planks, 0.3), mat("#a8794e", Layer.Plain, 0.35, 0, Pat.Herringbone), mat("#8f6a45", Layer.Planks, 0.3), mat("#c9a273", Layer.Plain, 0.3, 0, Pat.Herringbone), mat("#a6a095", Layer.Weave)]);
  return {
    pal, seed, wall, floor, soft, band: mat(pick(r, ["#5a3a2a", "#3c3a38", "#8a6a45", "#54604f"]), Layer.Marble, 0.7),
    paper: pick(r, [mat("#d9c9a6", Layer.Plain, 0.1, 0, Pat.Damask), mat("#b9c2b4", Layer.Plain, 0.1, 0, Pat.Damask), mat("#d6bfa8", Layer.Plain, 0.1, 0, Pat.Stripe), mat("#c7b08a", Layer.Plain, 0.12, 0, Pat.Damask), mat("#c9d0d0", Layer.Plain, 0.1, 0, Pat.Stripe)]),
    hard: pick(r, [mat("#d9d4c8", Layer.Plain, 0.5, 0, Pat.Terrazzo), mat("#e6e2d8", Layer.Plain, 0.5, 0, Pat.Checker), mat("#d8d2c4", Layer.FloorTile, 0.45), mat("#c9c4b8", Layer.Plain, 0.55, 0, Pat.Slab)]),
  };
}
/** panels below a rail, papered or plain above */
const PANELLED = { m: mat("#efebe0", Layer.Plain, 0.25, 0, Pat.Wainscot), h: 0.92 };

/** what's in a room */
export function furnish(p: Plan, st: Storey, room: Room, shape: Shape, home: Home, lite: boolean): Furnished {
  // (what's chosen for looks alone, thrown apart: the furniture stays where it was)
  const r2 = rng(room.seed * 7 + 3), homely = p.kind === "villa" || p.kind === "farm" || (p.kind === "apartment" && room.unit !== 0);
  const r = rng(room.seed), f = new Furnisher(shape, st.y, st.ceil, r, home.pal, lite), P = home.pal, A = shape.area;
  const out: Furnished = { placed: f.placed, lamps: f.lamps, floor: home.floor, wall: home.wall, dado: null, ceil: CEIL, skirting: P.white, extras: f.extras, cove: false, high: f.high };
  const away = (q: Face): number => { const c: P2 = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]; return Math.min(...f.grid.anchors.map(a => Math.hypot(a[0] - c[0], a[1] - c[1])), 9); };
  const bare = (q: Face): number => q.len - q.windows.reduce((s, w) => s + (w.t1 - w.t0), 0) * 0.7 - q.doors.reduce((s, d) => s + d.t1 - d.t0, 0);
  const longYaw = f.b.x1 - f.b.x0 > f.b.z1 - f.b.z0 ? 0 : Math.PI / 2, long = Math.max(f.b.x1 - f.b.x0, f.b.z1 - f.b.z0), short = Math.min(f.b.x1 - f.b.x0, f.b.z1 - f.b.z0);
  const art = [PIC.calligraphy, PIC.desert, PIC.tower, PIC.sea, PIC.dallah, PIC.map];

  switch (room.kind) {
    case "majlis": {
      // a diwaniya: seats low along the walls, Sadu or plain; or the salon, its sofas gilt
      const sadu = r() < 0.45, sofas = !sadu && r() < 0.62 && short > 4;
      out.cove = A > 12; out.border = A > 12 ? { m: home.band, in: 0.62 } : undefined;
      out.wall = sofas ? home.paper : pick(r2, [mat("#dccaa8", Layer.Stucco), mat("#cdb995", Layer.Stucco), home.paper]); out.dado = sofas || r2() < 0.4 ? PANELLED : null;
      const faces = [...shape.faces].filter(q => q.kind !== "open").sort((a, b) => (away(b) + b.len * 0.5) - (away(a) + a.len * 0.5));
      const tv = A > 18 && !sofas ? f.best(q => (q.windows.length ? -20 : 0) - Math.abs(q.len - short) * 2 - q.doors.length * 3 - away(q)) : null;
      if (tv) f.on(I.tv(P, Math.min(2.1, tv.len - 1.2)), tv, tv.len / 2);
      for (const q of faces) {
        if (sofas) f.run(q, 0.94, 1.5, 2.6, 0.6, w => I.sofa(P, Math.max(1, Math.floor((w - 0.4) / 0.72)), r, true));
        else f.run(q, 0.84, 0.9, 3.6, 0.6, w => I.jalsa(P, w, sadu));
      }
      // carpets down the room, tables on them; water and tissues in reach of the seats
      const L = long - 2.3, rd = Math.min(short - 2.3, 3.4), nr = Math.max(1, Math.round(L / 5.6)), rw = Math.min(L / nr - 0.25, 5.5), c = Math.cos(longYaw), s = -Math.sin(longYaw);
      if (rw > 1.2 && rd > 0.9) for (let k = 0; k < nr; k++) { const t = (k - (nr - 1) / 2) * (L / nr), x = f.mid[0] + c * t, z = f.mid[1] + s * t; if (inside(x, z, shape.pts)) f.rug(x, z, rw, rd, longYaw, sadu ? Layer.Sadu : Layer.Rug); }
      const n = Math.max(1, Math.min(lite ? 3 : 6, Math.floor(L / 1.9)));
      if (short > 3.3) for (let k = 0; k < n; k++) { const t = (k - (n - 1) / 2) * (L / n); f.centre(I.coffeeTable(P, 1.0, 0.6), longYaw, [f.mid[0] + c * t, f.mid[1] + s * t]); }
      if (short > 3.6) { let left = lite ? 2 : 5; for (const q of [...f.placed]) if (left > 0 && q.item.w > 2 && q.item.d < 1) { const u = q.item.w * 0.27, cy = Math.cos(q.yaw), sy = Math.sin(q.yaw); if (f.put(I.teaTable(P), q.x + u * cy + (q.item.d + 0.12) * sy, q.z - u * sy + (q.item.d + 0.12) * cy, q.yaw)) left--; } }
      f.corner(I.plant(r, 1.5)); f.corner(I.floorLamp());
      f.cooled(A > 30 ? 2 : 1); f.curtains(sofas ? { ...P.silk, layer: Layer.Curtain } : P.curtain); f.art(sofas ? 2 : 3, art); f.sconces(A > 22 ? 4 : 2); f.light(A > 22 ? "chandelier" : "disc", 4.4, 1.5); if (A > 14) f.downlights();
      break;
    }
    case "living": case "family": case "landing": {
      if (room.kind === "landing" && short < 2.6) { f.wall(I.console_(P), q => q.len); f.light("disc", 3.6, 1.0); f.art(2, art); f.sconces(2); break; }
      out.cove = A > 20; out.border = A > 16 && r2() < 0.6 ? { m: home.band, in: 0.35 } : undefined;
      if (r2() < 0.3) out.dado = PANELLED;
      const back = f.best(q => (q.len >= 2.4 ? 0 : -50) + bare(q) * 0.6 + away(q));
      let fx = f.mid, fy = 0;
      if (back) {
        const seats = Math.max(2, Math.min(4, Math.floor((Math.min(back.len, 4) - 0.6) / 0.72))), sf = I.sofa(P, seats, r), yaw = Math.atan2(back.nx, back.nz);
        let at = -1;
        for (const o of [0, 0.3, -0.3, 0.7, -0.7, 1.2, -1.2, 2, -2]) if (f.on(sf, back, back.len / 2 + o, 0.05)) { at = back.len / 2 + o; break; }
        if (at >= 0) {
          const cx = back.a[0] + back.ux * at, cz = back.a[1] + back.uz * at;
          fx = [cx + back.nx * 1.75, cz + back.nz * 1.75]; fy = yaw;
          if (short > 3.2) { f.rug(cx + back.nx * 1.8, cz + back.nz * 1.8, 2.6, 1.9, yaw); f.put(I.coffeeTable(P), cx + back.nx * 1.45, cz + back.nz * 1.45, yaw); }
          for (const s of [-1, 1]) { f.on(I.sideTable(P), back, at + s * (sf.w / 2 + 0.28), 0.1); }
          // the television on the wall it looks at
          const set = f.wall(I.tv(P, Math.min(2.1, short * 0.5), !out.dado && r2() < 0.7), (q, t) => { const px = q.a[0] + q.ux * t, pz = q.a[1] + q.uz * t, face = q.nx * back.nx + q.nz * back.nz, side = Math.abs((px - cx) * back.ux + (pz - cz) * back.uz); return face < -0.7 ? 10 - side * 2 : -200; });
          if (set && !out.dado) out.accent = { f: set.f, m: mat(pick(r2, ["#b9a88c", "#8f9a8f", "#a8a49c", "#c2a184"]), Layer.Stucco) };
          for (const s of [-1, 1]) if (short > 3.4) f.put(I.armchair(P), cx + back.ux * s * (sf.w / 2 + 0.55) + back.nx * 2.3, cz + back.uz * s * (sf.w / 2 + 0.55) + back.nz * 2.3, yaw + Math.PI + s * 0.5 * Math.PI + (s > 0 ? 0.35 : -0.35));
        }
      }
      // (a long room: a second place to sit in the rest of it, or a table to eat at)
      if (A > 32 && back) {
        const far = f.wall(I.sofa(P, 3, r), (q, t) => { const x = q.a[0] + q.ux * t, z = q.a[1] + q.uz * t; return Math.min(...f.placed.map(e => Math.hypot(e.x - x, e.z - z))) + (q === back ? 1 : 0) + Math.min(0, away(q) - 1.5) * 2; });
        if (far) {
          const x = far.f.a[0] + far.f.ux * far.t, z = far.f.a[1] + far.f.uz * far.t, n = far.f, yaw = Math.atan2(n.nx, n.nz);
          if (f.put(I.coffeeTable(P), x + n.nx * 1.45, z + n.nz * 1.45, yaw)) f.rug(x + n.nx * 1.75, z + n.nz * 1.75, 2.8, 2.0, yaw);
          for (const e of [-1, 1]) f.put(I.armchair(P), x + n.ux * e * 1.75 + n.nx * 1.5, z + n.uz * e * 1.75 + n.nz * 1.5, yaw - e * (Math.PI / 2 + 0.25));
          f.on(I.floorLamp(), n, far.t + 1.6, 0.06) || f.on(I.floorLamp(), n, far.t - 1.6, 0.06);
        }
        if (A > 60) for (let k = 0; k < (lite ? 1 : 2); k++) { const t = ((k + 0.5) / 2 - 0.5) * (long - 3); f.group(f.mid[0] + Math.cos(longYaw) * t, f.mid[1] - Math.sin(longYaw) * t, longYaw, room.kind !== "family"); }
      } else if (A > 15) f.corner(I.floorLamp());
      if (A > 18 && short > 3.4) f.put(I.pouffe(P), fx[0] + Math.cos(fy) * 1.2, fx[1] - Math.sin(fy) * 1.2, fy);
      if (A > 26) f.wall(I.bookcase(P, 1.4), q => away(q) + r());
      if (A > 34) f.wall(I.cabinet(P), q => bare(q));
      if (A > 45) { f.wall(I.console_(P), q => bare(q) + r2() * 3); f.corner(I.plant(r2, 1.6)); f.corner(I.plant(r2, 1.4)); }
      f.corner(I.plant(r)); f.cooled(A > 34 ? 2 : 1); f.curtains(P.curtain); f.art(room.kind === "landing" ? 2 : A > 40 ? 5 : 3, art); if (out.dado) f.sconces(2); f.light(A > 30 ? "chandelier" : "disc", 4.2, 1.4); if (A > 18) f.downlights(1.9);
      break;
    }
    case "dining": {
      const great = A > 30 && long > 8 && short > 3.4, seats = great ? 12 : A > 18 && long > 4.6 ? 8 : A > 10 && long > 3.8 ? 6 : 4, tb = great ? I.table(P, 3.8, 1.1, 12) : seats === 8 ? I.table(P, 2.2, 1.0, 8) : seats === 6 ? I.table(P, 1.6, 0.95, 6) : I.table(P, 1.1, 0.8, 4);
      f.centre(tb, longYaw) || f.centre(tb, longYaw + Math.PI / 2) || f.centre(I.table(P, 0.8, 0.8, 2), longYaw);
      f.wall(I.cabinet(P, 1.6), q => bare(q) + away(q)); f.corner(I.plant(r, 1.1));
      if (A > 12) { out.dado = PANELLED; out.wall = home.paper; out.cove = short > 3; out.border = { m: home.band, in: 0.35 }; if (r2() < 0.7) f.rug(f.mid[0], f.mid[1], great ? 5.4 : seats === 8 ? 3.6 : 3.0, 2.4, longYaw); f.wall(I.console_(P), q => bare(q)); }
      // (what's left of a long one: somewhere to sit after)
      if (great && long > 12) for (const e of [-1, 1]) { const t = e * (long / 2 - 3.4); f.group(f.mid[0] + Math.cos(longYaw) * t, f.mid[1] - Math.sin(longYaw) * t, longYaw + Math.PI / 2, true); }
      f.cooled(great ? 2 : 1); f.curtains(P.curtain); f.art(great ? 5 : 2, art); f.sconces(2); f.light(A > 14 ? "chandelier" : "disc", 4.5, 1.4);
      break;
    }
    case "hall": case "entry": case "corridor": case "passage": {
      if (room.kind === "hall" && A > 10) { f.wall(I.console_(P), q => bare(q) + r()); if (r() < 0.8) f.wall(I.shoeRack(P), q => -away(q)); f.corner(I.plant(r, 1.3)); f.wall(I.bench(P, 1.3), q => bare(q) + r2()); f.art(3, art); out.cove = short > 2.4; out.border = short > 2.2 ? { m: home.band, in: 0.3 } : undefined; f.sconces(2); if (short > 1.9 && long > 3.4) f.rug(f.mid[0], f.mid[1], Math.min(long - 1.6, 3.6), Math.min(1.3, short - 1), longYaw); }
      if (room.kind === "entry") { f.wall(I.shoeRack(P, 0.9), () => r()); f.art(1, art); }
      if (room.kind === "corridor" && room.unit === 0 && p.core?.cross) {
        out.floor = p.seed % 2 ? mat("#cfc6b4", Layer.Plain, 0.55, 0, Pat.Terrazzo) : mat("#d9d2c4", Layer.Marble, 0.7); out.wall = mat("#e6dfd1", Layer.Stucco); out.dado = { m: mat("#cfc4b0", Layer.Marble, 0.6), h: 1.1 };
        f.light("disc", 3.4, 1.2, true);
        break;
      }
      f.light("disc", 3.4, room.kind === "passage" ? 0.9 : 1.1, st.windows.every(w => w.room !== room.id));
      break;
    }
    case "kitchen": {
      pick(r, TILE); out.floor = home.hard; out.wall = mat("#ece8de", Layer.Stucco); out.dado = { m: mat(pick(r, TILE), Layer.WallTile, 0.6), h: 1.45 };
      const w = Math.min(3.6, Math.max(1.8, long - 0.9));
      let got = null as { f: Face; t: number } | null;
      for (const q of [w, w * 0.8, 1.8, 1.4]) { got = f.wall(I.kitchen(P, q, r), (e, t) => bare(e) * 2 - Math.abs(t - e.len / 2)); if (got) break; }
      f.wall(I.fridge(r() < 0.5), (e, t) => (got && e === got.f ? 6 : 0) - Math.abs(t - (got?.t ?? 0)) * 0.5 + r());
      if (A > 11) f.centre(I.table(P, 1.1, 0.75, 4, P.stone), longYaw);
      if (A > 8) f.wall(I.washer(), () => r());
      if (A > 13) f.wall(I.cabinet(P, 1.2, 2.1), q => bare(q)); f.time(); f.curtains(P.curtain);
      f.light("panel", 3.2, 1.3, st.windows.every(q => q.room !== room.id));
      break;
    }
    case "bath": {
      out.floor = mat(pick(r, ["#cfd6d4", "#b9b2a4", "#8f9896"]), Layer.FloorTile, 0.5); out.dado = { m: mat(pick(r, TILE), Layer.WallTile, 0.7), h: 2.1 }; out.wall = WHITE; out.skirting = null;
      // (no room for a toilet: it's somewhere to keep the mops)
      if (!f.wall(I.toilet(), q => away(q) + r(), 0.15)) { room.kind = "store"; return furnish(p, st, room, shape, home, lite); }
      const by = r();
      for (const w of [short > 1.7 ? 0.9 : 0.6, 0.6, 0.45]) if (f.wall(I.basin(P, w), (q, t) => -away(q) * 0.2 - Math.abs(t - q.len / 2) * 0.2 + by)) break;
      if (A > 5.5) f.wall(I.bath(), q => away(q)) || f.corner(I.shower()); else f.corner(I.shower());
      { const q = f.placed.find(e => e.item.spots?.[0]?.kind === "tap"); if (q && A > 3.6) f.rug(q.x + Math.sin(q.yaw) * 0.95, q.z + Math.cos(q.yaw) * 0.95, 0.75, 0.48, q.yaw, Layer.Weave); }
      if (r2() < 0.5) out.floor = home.hard;
      f.light("disc", 3, 1.1, st.windows.every(q => q.room !== room.id));
      break;
    }
    case "bedroom": case "master": case "maid": {
      out.floor = home.soft;
      const best = room.kind === "master" ? 1.8 : room.kind === "maid" ? 0.95 : r() < 0.5 ? 1.4 : 1.0, n = room.kind === "bedroom" && best === 1.0 && A > 14 ? 2 : 1;
      let w = best;
      // (the widest bed there's room for; none at all: it's no bedroom)
      const like = (q: Face, t: number): number => away(q) * 0.7 - q.windows.length * 1.5 + (w > 1.2 ? -Math.abs(t - q.len / 2) * 0.6 : Math.abs(t - q.len / 2) * 0.3);
      let bed = f.wall(I.bed(P, w, r), like);
      for (const e of [1.4, 1.0, 0.95]) if (!bed && e < best) { w = e; bed = f.wall(I.bed(P, w, r), like, 0.12); }
      if (!bed) { room.kind = A > 6 ? "study" : "store"; return furnish(p, st, room, shape, home, lite); }
      for (let k = 0; k < n; k++) {
        const b = k === 0 ? bed : f.wall(I.bed(P, w, r), like);
        if (b) { for (const s of [-1, 1]) f.on(I.sideTable(P, s > 0 || w > 1.2), b.f, b.t + s * (w / 2 + 0.27), 0.03); if (w > 1.2 && k === 0) f.rug(b.f.a[0] + b.f.ux * b.t + b.f.nx * 1.75, b.f.a[1] + b.f.uz * b.t + b.f.nz * 1.75, w + 1.3, 1.7, Math.atan2(b.f.nx, b.f.nz)); }
      }
      f.wall(I.wardrobe(P, Math.min(2.6, Math.max(1.1, long * 0.42)), r), q => bare(q) + r());
      if (A > 11) f.wall(I.desk(P, 1.1), q => q.windows.length * 2 + r());
      out.crown = true; out.accent = { f: bed.f, m: r2() < 0.5 ? home.paper : mat(pick(r2, ["#a9b0a2", "#b9a08a", "#9aa6ae", "#c4b08f"]), Layer.Stucco) };
      if (room.kind === "master" && A > 20) { f.corner(I.armchair(P)); f.wall(I.console_(P), () => r()); f.wall(I.tv(P, 1.5), () => r()); f.corner(I.plant(r2, 1.2)); if (A > 30) { f.corner(I.floorLamp()); f.wall(I.sofa(P, 2, r2), q => bare(q)); } out.cove = true; f.downlights(1.9); }
      f.cooled(); f.curtains(P.curtain); f.art(2, art); f.light("disc", 4, 1.15);
      break;
    }
    case "dressing": out.floor = home.soft; for (const q of [...shape.faces].sort((a, b) => b.len - a.len).slice(0, short > 2.5 ? 2 : 1)) f.run(q, 0.62, 1, 2.4, 2.2, w => I.wardrobe(P, w, r)); if (!f.placed.length && !f.wall(I.wardrobe(P, 1, r), q => bare(q)) && !f.wall(I.console_(P), q => bare(q))) f.corner(I.plant(r)); f.light("disc", 3, 1, st.windows.every(q => q.room !== room.id)); break;
    case "study": case "meeting": case "teachers": {
      if (room.kind === "study") { out.floor = home.soft; f.wall(I.desk(P, 1.5), q => away(q)); f.wall(I.bookcase(P, 1.6), q => bare(q)); f.wall(I.bookcase(P, 1.0), q => bare(q) + r()); if (A > 12) f.wall(I.sofa(P, 2, r), () => r()); f.corner(I.plant(r)); f.corner(I.floorLamp()); f.cooled(); f.curtains(P.curtain); f.art(2, art); f.light("disc", 3.8, 1.3); break; }
      out.ceil = HUNG; out.floor = mat("#8d9296", Layer.Plain, 0, 0, Pat.CarpetTile); out.wall = mat("#e9e7e1", Layer.Stucco);
      if (room.kind === "teachers") { f.centre(I.deskGroup(P, 2), longYaw); f.wall(I.bookcase(P, 1.6), q => bare(q)); f.wall(I.lockers(1.6), q => bare(q) + r()); f.wall(I.waterCooler(), () => r()); f.wall(I.copier(), () => r2()); f.wall(I.sofa(P, 3, r2), q => bare(q)); f.posters(1); f.time(); }
      else { out.accent = { f: f.best(q => bare(q) - q.len * 0.5) ?? shape.faces[0]!, m: { ...P.wood, pat: Pat.Slats } }; const w = Math.min(5.4, long - 2.6); if (w > 1.4 && short > 3.2) f.centre(I.meetingTable(P, w), longYaw); else f.centre(I.table(P, 1.0, 0.8, 4), longYaw); f.wall(I.board(Math.min(2.4, short - 0.6)), q => bare(q)); f.corner(I.plant(r)); }
      f.light("panel", 3.2, 1.4, true);
      break;
    }
    case "laundry": out.floor = mat(TILE[0], Layer.FloorTile, 0.4); for (let k = 0; k < 2; k++) f.wall(I.washer(), (_, t) => -t); if (A > 5) f.wall(I.ironing(P), () => r()); f.wall(I.cabinet(P, 1.1, 1.9), q => bare(q)); f.light("disc", 3.4, 1.1, st.windows.every(q => q.room !== room.id)); break;
    case "store": case "stock": out.floor = mat("#bdb8ae", Layer.Concrete, 0.1); out.wall = WHITE; for (const q of [...shape.faces].sort((a, b) => b.len - a.len).slice(0, short > 2.3 ? 2 : 1)) f.run(q, 0.45, 0.9, 2.2, 2, w => I.wallShelf(room.kind === "stock" ? Layer.Groceries : pick(r, [Layer.Groceries, Layer.Books]), w, 2.0, r, mat("#8d9296", Layer.Plain, 0.3))); f.wall(I.boxes(r, Math.min(1.4, short * 0.6)), () => r()); f.light("bulb", 4, 1.0, true); break;
    case "pantry": out.ceil = HUNG; out.floor = mat("#cfcac0", Layer.Plain, 0.45, 0, Pat.Terrazzo); f.time(); f.wall(I.kitchen(P, Math.min(2.4, Math.max(1.4, long - 1.2)), r), q => bare(q)); f.wall(I.fridge(true), () => r()); if (A > 9) f.centre(I.cafeTable(P, 3, r), 0); f.wall(I.waterCooler(), () => r()); f.light("panel", 3.2, 1.2, true); break;
    case "stairs": out.floor = p.kind === "villa" || p.kind === "farm" ? home.floor : mat("#cfc7b8", Layer.Marble, 0.6); if (p.core?.cross) out.wall = mat("#e6dfd1", Layer.Stucco); f.light("disc", 9, 1.2, st.windows.every(q => q.room !== room.id) && st.s < p.levels); break;
    case "lobby": {
      out.floor = mat("#ddd5c6", Layer.Marble, 0.8); out.wall = mat("#e9e0cf", Layer.Stucco); out.dado = { m: mat("#b9a88c", Layer.Marble, 0.7), h: 2.2 }; out.cove = short > 2.2;
      f.wall(I.mailboxes(), q => bare(q) - away(q)); if (A > 12 && short > 2.6) f.wall(I.sofa(P, 2, r), q => bare(q)); if (p.kind !== "apartment" && short > 3.4) f.wall(I.reception(P, Math.min(2.6, short - 1)), q => away(q) + bare(q)); f.corner(I.plant(r, 1.4)); f.corner(I.plant(r, 1.4)); out.border = short > 2.4 ? { m: mat("#6b5138", Layer.Marble, 0.75), in: 0.35 } : undefined; if (short > 3 && long > 4) f.rug(f.mid[0], f.mid[1], Math.min(2.8, long - 1.6), Math.min(1.8, short - 1.4), longYaw); f.wall(I.console_(P), q => bare(q)); if (A > 60) { f.pillars(); f.group(f.mid[0], f.mid[1], longYaw); }
      f.art(2, [PIC.sea, PIC.desert, PIC.tower, PIC.notice]);
      f.light("spots", 2.2, 0.9, true);
      break;
    }
    case "reception": {
      out.floor = pick(r2, [mat("#c2b6a0", Layer.Plain, 0.8, 0, Pat.Slab), mat("#cfc6b6", Layer.Marble, 0.8), mat("#b3ab9d", Layer.Plain, 0.8, 0, Pat.Slab)]); out.wall = mat("#ded6c6", Layer.Stucco); out.cove = true; out.border = { m: mat("#4e4a45", Layer.Marble, 0.8), in: 0.6 };
      { const q = f.wall(I.reception(P, Math.min(3.2, short - 1.2)), e => away(e) * 2 + bare(e)); if (q) out.accent = { f: q.f, m: { ...P.wood, pat: Pat.Slats } }; }
      // (a great hall: pillars, and places to wait down the middle of it)
      if (A > 90) { f.pillars(); const n = Math.min(lite ? 1 : 3, Math.floor(A / 60)), m = Math.max(1, Math.round(n * short / long)), k = Math.ceil(n / m); for (let i = 0; i < k; i++) for (let j = 0; j < m; j++) { const u = ((i + 0.5) / k - 0.5) * (long - 2), v = ((j + 0.5) / m - 0.5) * (short - 1), c = Math.cos(longYaw), s = Math.sin(longYaw); f.group(f.mid[0] + u * c + v * s, f.mid[1] - u * s + v * c, longYaw, false, Layer.Weave); } } for (let k = 0; k < 3; k++) f.wall(I.sofa(P, 2 + (k % 2), r), q => bare(q) + r() * 3); if (A > 30) { f.rug(f.mid[0], f.mid[1], 2.8, 2, longYaw); f.centre(I.coffeeTable(P), longYaw); }
      for (let k = 0; k < 3; k++) f.corner(I.plant(r, 1.5)); f.wall(I.waterCooler(), () => r()); f.art(4, [PIC.sea, PIC.desert, PIC.tower, PIC.map]); f.light("spots", 2.6, 1.0, true);
      break;
    }
    case "clinic": {
      out.ceil = HUNG; out.floor = mat("#b9c3c2", Layer.Plain, 0.55, 0, Pat.Slab); out.wall = mat("#dfe2dc", Layer.Stucco); out.dado = { m: mat("#a9c7c4", Layer.Plain, 0.3), h: 1.1 };
      const seat = mat("#4f7f8c", Layer.Plain, 0.3);
      f.wall(I.reception(P, 2.2), q => away(q)); for (let k = 0; k < (A > 60 ? 7 : 3); k++) f.wall(I.waitingSeats(4, seat), q => bare(q) + r() * 2); if (A > 60) { const q = f.best(e => bare(e) + away(e) * 0.5); if (q) f.run(q, 2.15, 2.3, 2.6, 2, w => I.bay(w)); } else f.wall(I.couch(), q => away(q) + r()); f.wall(I.desk(P, 1.3), q => away(q) + r()); f.wall(I.basin(P, 0.6), () => r()); f.wall(I.files(0.92), () => r()); f.wall(I.waterCooler(), () => r());
      if (A > 90) { f.pillars(); const n = Math.min(lite ? 2 : 5, Math.floor(long / 5)); for (let k = 0; k < n; k++) { const t = ((k + 0.5) / n - 0.5) * (long - 3), c = Math.cos(longYaw), s = Math.sin(longYaw); for (const l of short > 13 && !lite ? [-2.6, 2.6] : [0]) for (const e of [0, 1]) f.put(I.waitingSeats(4, seat), f.mid[0] + c * t + s * l, f.mid[1] - s * t + c * l, longYaw + e * Math.PI, 0.02); } }
      f.corner(I.plant(r2, 1.4)); f.posters(1); f.time(); f.cooled(); f.art(4, [PIC.notice, PIC.sea, PIC.notice]); f.light("panel", 3, 1.4, true);
      break;
    }
    case "open": {
      out.ceil = HUNG; out.floor = mat(pick(r2, ["#83898d", "#7d8794", "#8d877c"]), Layer.Plain, 0, 0, Pat.CarpetTile); out.wall = mat("#dedbd2", Layer.Stucco); if (A > 110) f.pillars();
      // desks in fours, row by row, walkways between
      const g = I.deskGroup(P, 2), sx = g.w + 1.5, sz = g.d + 0.5, w = f.b.x1 - f.b.x0, d = f.b.z1 - f.b.z0, nx = Math.max(1, Math.floor((w - 1.2) / sx)), nz = Math.max(1, Math.floor((d - 1.0) / sz)), cap = lite ? 4 : 9;
      let n = 0;
      for (let i = 0; i < nx && n < cap; i++) for (let j = 0; j < nz && n < cap; j++) if (r() < 0.92 && f.put(I.deskGroup(P, 2), f.b.x0 + (i + 0.5) * w / nx, f.b.z0 + (j + 0.5) * d / nz - g.d / 2, 0)) n++;
      if (!n) f.wall(I.desk(P, 1.4), q => away(q));
      for (let k = 0; k < 3; k++) f.wall(I.bookcase(P, 1.4, 1.5), q => bare(q) + r() * 3); f.wall(I.waterCooler(), () => r()); f.wall(I.copier(), () => r2()); for (let k = 0; k < (A > 60 ? 3 : 1); k++) f.wall(I.files(1.4), q => bare(q) + r2() * 3); if (A > 80) f.wall(I.sofa(P, 3, r2), q => bare(q) + r2() * 4); f.time(); if (A < 90) f.cooled();
      { const q = f.best(e => bare(e) - e.windows.length * 4 - e.len * 0.6); if (q) out.accent = { f: q, m: mat(pick(r2, ["#5f7f8f", "#7d8f7a", "#a8825f", "#5d6470"]), Layer.Stucco) }; }
      f.corner(I.plant(r)); f.corner(I.plant(r)); f.art(2, [PIC.map, PIC.notice, PIC.tower]); f.light("panel", 3.0, 1.35, true);
      break;
    }
    case "classroom": {
      out.ceil = HUNG; out.floor = mat("#bfb7a7", Layer.Plain, 0.45, 0, Pat.Terrazzo); out.wall = mat("#e2dcca", Layer.Stucco); out.dado = { m: mat("#8fb0c4", Layer.Plain, 0.3), h: 1.2 };
      const b = f.best(q => bare(q) - q.windows.length * 3 + (q.len < long - 0.5 ? 2 : 0));
      if (b) {
        f.on(I.board(Math.min(3.6, b.len - 1.2)), b, b.len / 2, 0.005) || f.wall(I.board(2.2), q => bare(q));
        const yaw = Math.atan2(b.nx, b.nz), deep = Math.abs(b.nx) > 0.7 ? f.b.x1 - f.b.x0 : f.b.z1 - f.b.z0;
        const rows = Math.min(4, Math.floor((deep - 3.4) / 1.35)), cols = Math.min(5, Math.floor((b.len - 1.4) / 1.35)), cx = b.a[0] + b.ux * b.len / 2, cz = b.a[1] + b.uz * b.len / 2;
        for (const [c, n] of [[cols, rows], [cols - 1, rows], [cols - 1, rows - 1], [cols - 2, rows - 1], [2, 2]] as const) if (c > 0 && n > 0 && f.put(I.classroom(c, n, P), cx + b.nx * (2.5 + n * 1.35), cz + b.nz * (2.5 + n * 1.35), yaw + Math.PI)) break;
        if (!f.placed.some(q => q.item.d > 2)) for (let k = 0; k < 4; k++) f.wall(I.desk(P, 1.1), q => (q === b ? -5 : bare(q)) + r());
        f.put(I.desk(P, 1.4), cx + b.ux * (b.len / 2 - 1.3) + b.nx * 0.35, cz + b.uz * (b.len / 2 - 1.3) + b.nz * 0.35, yaw) || f.wall(I.desk(P, 1.2), q => (q === b ? 2 : 0));
      }
      f.wall(I.bookcase(P, 1.2, 1.2), q => bare(q) + r()); f.wall(I.lockers(1.52), q => bare(q) + r2()); f.posters(2); f.time(); f.cooled(); f.art(3, [PIC.map, PIC.notice, PIC.calligraphy]); f.light("panel", 3, 1.4, true);
      break;
    }
    case "schoolhall": out.ceil = HUNG; out.wall = mat("#e2dcca", Layer.Stucco); out.floor = mat("#b9ad98", Layer.Plain, 0.6, 0, Pat.Terrazzo); out.border = { m: mat("#5f86a8", Layer.Marble, 0.6), in: 0.5 }; if (A > 90) f.pillars(); for (let k = 0; k < 3; k++) f.wall(I.bench(P, 2.0), q => bare(q) + r2() * 4); out.dado = { m: mat("#8fb0c4", Layer.Plain, 0.3), h: 1.2 }; f.wall(I.lockers(2.6), q => bare(q)); f.wall(I.lockers(2.6), q => bare(q)); f.corner(I.plant(r, 1.4)); f.posters(3); f.time(); f.art(5, [PIC.notice, PIC.map, PIC.calligraphy, PIC.tower]); f.light("panel", 3.2, 1.4, true); break;
    case "warehouse": case "garage": hallOf(f, room, out, r, P, long, short, lite); break;
    case "vestibule": out.floor = mat("#d9d2c2", Layer.Marble, 0.6); out.dado = { m: mat("#c9dcd4", Layer.SmallTile, 0.5), h: 1.6 }; for (const q of shape.faces) f.run(q, 0.36, 0.9, 2.2, 0.9, w => I.shoeRack(P, w)); clock(f, out, (q, t) => away(q) - Math.abs(t - q.len / 2) * 0.1); f.light("disc", 3, 1.2, true); break;
    case "ablution": out.floor = mat("#b9c4c0", Layer.FloorTile, 0.5); out.dado = { m: mat("#cfe0da", Layer.WallTile, 0.6), h: 2.2 }; out.wall = WHITE; out.skirting = null; { const q = f.best(bare); if (q) f.run(q, 1.18, 1.6, 6.4, 1.1, w => I.taps(Math.max(2, Math.floor(w / 0.8)))); } f.light("panel", 3, 1.2, true); break;
    case "prayer": prayer(f, p, out, P); break;
    case "shop": shop(f, room, out, r, P, away, bare, short, longYaw, lite); break;
    default: f.light("disc", 4, 1.1, true);
  }
  if (homely && !out.cove && !["bath", "kitchen", "store", "laundry", "stairs", "passage"].includes(room.kind)) out.crown = true;
  if (!lite && !["warehouse", "garage", "prayer", "stairs", "store", "stock"].includes(room.kind)) f.switches();
  return out;
}

/** the prayer times, on a clear stretch of wall (none: no board) */
function clock(f: Furnisher, out: Furnished, like: (f: Face, t: number) => number): void {
  const q = f.clear(1.04, 1.7, 2.8, like);
  if (!q) return;
  out.board = { f: q.f, t0: q.t - 0.5, t1: q.t + 0.5 };
  f.extras.push(m => m.at(q.f.a[0] + q.f.ux * q.t + q.f.nx * 0.01, 0, q.f.a[1] + q.f.uz * q.t + q.f.nz * 0.01, Math.atan2(q.f.nx, q.f.nz), () => { m.box(0, 1.75, 0.02, 1.0, 1.0, 0.05, mat("#1b1b1b", Layer.Plain, 0.4)); I.picture(m, PIC.prayerTimes, 0, 1.79, 0.048, 0.92, 0.92, 0.5); }));
}

/** how far off a hall's wall may look from Mecca and still be prayed towards as it is, radians: a mosque's built to it; one on a lot that isn't has its rows and its mihrab turned across the hall */
const SQUARE = 8 * Math.PI / 180;

/** the prayer hall: its carpet in rows towards Mecca, the mihrab and the minbar at the front of them, columns, shelves of Qur'ans */
function prayer(f: Furnisher, p: Plan, out: Furnished, P: Palette): void {
  const q = qiblaIn(p), wood = P;
  out.wall = mat("#efe8d8", Layer.Stucco); out.dado = { m: mat("#d9cdb4", Layer.Marble, 0.6), h: 1.5 }; out.skirting = null; out.cove = true;
  out.floor = pic(Layer.PrayerCarpet);
  // the wall you face praying, and which way that is: square to it, if that's near enough to Mecca
  const w = f.best(e => -(e.nx * q[0] + e.nz * q[1]) * 20 + Math.min(e.len, 12) * 0.5 - e.doors.length * 6);
  const square = !!w && -(w.nx * q[0] + w.nz * q[1]) > Math.cos(SQUARE), to: P2 = square ? [-w!.nx, -w!.nz] : q;
  // (looking back at the rows; and to the right of somebody praying, where the minbar is)
  const yaw = Math.atan2(-to[0], -to[1]), rx = -to[1], rz = to[0], mih = I.mihrab(f.ceil, mat("#ded2b8", Layer.Marble, 0.5), square ? 0 : 0.5), bar = I.minbar(wood);
  let at: P2 | null = null;
  if (square) {
    // (the mihrab in the wall's middle, clear of its windows if it can be)
    const e = w!;
    let t0 = -1;
    for (const low of [false, true]) for (let o = 0; o < e.len / 2 - 1.6 && t0 < 0; o += 0.25) for (const t of [e.len / 2 + o, e.len / 2 - o]) if (t0 < 0 && (low || !e.windows.some(v => t + 1.45 > v.t0 && t - 1.45 < v.t1)) && f.on(low ? { ...mih, h: 0.9 } : mih, e, t)) t0 = t;
    // (along the face runs to the left of somebody facing it)
    if (t0 >= 0) for (const t of [t0 - 2.4, t0 + 2.4]) if (f.on({ ...bar, h: 0.95 }, e, t, 0.05)) break;
    at = [e.a[0] + e.ux * e.len / 2, e.a[1] + e.uz * e.len / 2];
  } else {
    // on its own pier, as far forward as it goes and near the middle of the hall
    const tries: [number, number, number][] = [], R = Math.hypot(f.b.x1 - f.b.x0, f.b.z1 - f.b.z0);
    for (let o = -9; o <= 9; o += 0.6) for (let t = 0; t < R; t += 0.3) { const x = f.mid[0] + rx * o + to[0] * t, z = f.mid[1] + rz * o + to[1] * t; if (inside(x, z, f.shape.pts)) tries.push([t - Math.abs(o) * 0.8, x, z]); }
    tries.sort((a, b) => b[0] - a[0]);
    const m = tries.find(([, x, z]) => f.put(mih, x, z, yaw));
    if (m) {
      at = [m[1] - to[0] * mih.d, m[2] - to[1] * mih.d];
      side: for (const s of [1, -1]) for (let t = 0; t < 5; t += 0.3) if (f.put(bar, m[1] + rx * s * 2.3 - to[0] * t, m[2] + rz * s * 2.3 - to[1] * t, yaw)) break side;
    } else at = [f.mid[0] + to[0] * 4, f.mid[1] + to[1] * 4];
  }
  for (const e of f.shape.faces) if ((!square || e !== w) && e.kind !== "open") f.run(e, 0.36, 1.2, 2.0, 1.3, x => I.quranShelf(wood, x));
  out.rows = { to, at };
  // columns in the big halls, on a grid square to the walls, clear of the dome's middle
  if (f.shape.area > 190) {
    const m = f.mid, ux = w?.ux ?? 1, uz = w?.uz ?? 0, st = 6.4, col = mat("#efe7d6", Layer.Marble, 0.6), H = f.ceil;
    const one: Item = { w: 0.62, d: 0.62, h: H, draw: e => { e.cyl(0, 0.6, 0.31, 0.22, 0.2, H - 1.3, 12, col, false); e.box(0, 0, 0.31, 0.6, 0.6, 0.6, mat("#8a6a45", Layer.Marble, 0.6)); e.box(0, H - 0.7, 0.31, 0.62, 0.7, 0.62, mat("#e6dac0", Layer.Marble, 0.4)); } };
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { if (!(i % 2) || !(j % 2)) continue; const x = m[0] + ux * i * st / 2 - uz * j * st / 2, z = m[1] + uz * i * st / 2 + ux * j * st / 2; if (inside(x, z, f.shape.pts) && edgeDistance(x, z, f.shape.pts) > 1.3) f.put(one, x, z - 0.31, 0); }
  }
  // the rows, as spots to stand in: every 1.2 m back, clear of the columns
  const spots: NonNullable<Item["spots"]> = [], cx = at[0], cz = at[1];
  for (let j = 0; j < (square ? 8 : 12); j++) for (let k = -8; k <= 8; k++) {
    const x = cx + rx * k * 0.75 - to[0] * (1.7 + j * 1.2), z = cz + rz * k * 0.75 - to[1] * (1.7 + j * 1.2), c = f.grid.at(x, z);
    if (spots.length < 130 && c >= 0 && f.grid.cell[c] !== 2 && inside(x, z, f.shape.pts) && edgeDistance(x, z, f.shape.pts) > 0.5) spots.push({ kind: "prayer", x, z, yaw: yaw + Math.PI });
  }
  f.placed.push({ item: { w: 0, d: 0, h: 0, solid: null, draw: () => {}, spots }, x: 0, z: 0, yaw: 0 });
  // (the prayer times where everybody sees them as they stand: beside the mihrab, if there's room)
  clock(f, out, (e, t) => -(e.nx * to[0] + e.nz * to[1]) * 8 - Math.hypot(e.a[0] + e.ux * t - cx, e.a[1] + e.uz * t - cz) * 0.3);
  // (in a great hall further apart: three dozen of them at most)
  f.light("chandelier", Math.max(f.shape.area > 200 ? 6.4 : 4.6, Math.sqrt(f.shape.area / 36)), 2.2, true);
}

/** a warehouse's racks and pallets, a workshop's lifts and benches */
function hallOf(f: Furnisher, room: Room, out: Furnished, r: () => number, P: Palette, long: number, short: number, lite: boolean): void {
  out.floor = mat("#a9a59c", Layer.Concrete, 0.25); out.wall = mat(room.kind === "garage" ? "#d9d5ca" : "#c3c6c7", room.kind === "garage" ? Layer.Stucco : Layer.Metal, 0.1); out.ceil = mat("#aeb3b5", Layer.Metal, 0.1); out.skirting = null;
  const H = f.ceil;
  if (room.kind === "garage") {
    const n = lite ? 2 : Math.min(4, Math.floor(f.shape.area / 60));
    for (let k = 0; k < n; k++) { const w = f.b.x1 - f.b.x0; f.put(I.carLift(r), f.b.x0 + (k + 0.5) * w / n, f.b.z0 + Math.max(1.6, (f.b.z1 - f.b.z0) * 0.3), 0); }
    // (a deep one: a second row across the lane, each place painted out on the floor)
    const deep = f.b.z1 - f.b.z0, w = f.b.x1 - f.b.x0, line = mat("#d8b32c", Layer.Concrete, 0.1);
    if (deep > 24 && !lite) for (let k = 0; k < n; k++) f.put(I.carLift(r), f.b.x0 + (k + 0.5) * w / n, f.b.z0 + deep * 0.86, Math.PI);
    f.extras.push(m => { for (const q of f.placed) if (q.item.d === 5.2) m.at(q.x, 0.006, q.z, q.yaw, () => { for (const s of [-1, 1]) m.quad([s * 2.1 - 0.05, 0, 5.6], [s * 2.1 + 0.05, 0, 5.6], [s * 2.1 + 0.05, 0, -0.3], [s * 2.1 - 0.05, 0, -0.3], line); }); });
    for (let k = 0; k < (lite ? 2 : 5); k++) f.wall(k % 2 ? I.boxes(r, 1.4) : I.tyres(r), () => r());
    for (let k = 0; k < 4; k++) f.wall(I.workbench(P, 2.2), q => q.len - q.doors.length * 3 + r() * 5);
    for (let k = 0; k < 4; k++) f.wall(r() < 0.6 ? I.tyres(r) : I.drums(), () => r()); f.wall(I.bookcase(P, 1.6, 2, Layer.Cans), () => r());
    f.art(3, [PIC.notice, PIC.map]);
  } else {
    const h = Math.min(5.4, H - 1.4);
    let left = lite ? 6 : 14;
    // racks along the long walls, then in rows across the floor
    for (const q of [...f.shape.faces].sort((a, b) => b.len - a.len)) if (left > 0 && q.kind !== "open") left -= f.run(q, 1.15, 2.4, 5.2, Math.min(h, 2), w => I.rack(r, w, h));
    if (short > 12) { const along = f.b.x1 - f.b.x0 > f.b.z1 - f.b.z0, lines = Math.floor((short - 8) / 5); for (let k = 0; k < lines && left > 0; k++) for (let s = 0; s < Math.floor((long - 9) / 5.6) && left > 0; s++) { const u = -(Math.floor((long - 9) / 5.6) - 1) / 2 * 5.6 + s * 5.6, v = (k - (lines - 1) / 2) * 5; if (f.put(I.rack(r, 5.2, h), f.mid[0] + (along ? u : v), f.mid[1] + (along ? v : u), along ? 0 : Math.PI / 2, 0.5)) left--; } }
    for (let k = 0; k < (lite ? 3 : 8); k++) f.put(I.pallet(r), f.b.x0 + (0.15 + r() * 0.7) * (f.b.x1 - f.b.x0), f.b.z0 + (0.15 + r() * 0.7) * (f.b.z1 - f.b.z0), r() * 0.3, 0.7);
    f.wall(I.drums(), () => r()); f.wall(I.desk(P, 1.4), q => -Math.min(...f.grid.anchors.map(a => Math.hypot(a[0] - q.a[0], a[1] - q.a[1])), 50)); f.art(2, [PIC.notice]);
  }
  f.light("highbay", Math.max(6, long / 5), 3.4, true);
}

/** what's in a shop, by what it sells */
function shop(f: Furnisher, room: Room, out: Furnished, r: () => number, P: Palette, away: (q: Face) => number, bare: (q: Face) => number, short: number, longYaw: number, lite: boolean): void {
  const type = room.shop?.type ?? "baqala", A = f.shape.area, S = f.shape, door = f.grid.anchors[0] ?? f.mid;
  const nearDoor = (q: Face, t: number): number => -Math.hypot(q.a[0] + q.ux * t - door[0], q.a[1] + q.uz * t - door[1]);
  const faces = [...S.faces].filter(q => q.kind !== "open" && q.kind !== "end").sort((a, b) => b.len - a.len);
  const shelves = (l: readonly Layer[], h = 2.1, max = 2.4, frame?: Mat) => { for (const q of faces) f.run(q, 0.46, 0.8, max, h, w => I.wallShelf(l[Math.floor(r() * l.length)]!, w, h, r, frame)); };
  out.wall = mat(["#e4dfd2", "#dfdcd2", "#e2d8c4", "#d8dcd8"][room.seed % 4]!, Layer.Stucco); out.floor = room.seed % 3 ? mat("#c6bdac", Layer.Plain, 0.65, 0, Pat.Slab) : mat("#c4bcae", Layer.Plain, 0.55, 0, Pat.Terrazzo); out.skirting = mat("#9a958b", Layer.Plain, 0.2); out.ceil = HUNG;
  const lit = (gap = 2.8, i = 1.3) => f.light("panel", gap, i, true);
  switch (type) {
    case "baqala": {
      f.wall(I.till(P, Math.min(1.9, short * 0.4), mat("#c9a878", Layer.Wood, 0.3)), (q, t) => nearDoor(q, t) - (q.windows.length ? 3 : 0) + (q.nx * (door[0] - f.mid[0]) + q.nz * (door[1] - f.mid[1]) > 0.5 ? -4 : 0));
      f.wall(I.freezer(1.5), (q, t) => nearDoor(q, t) * 0.7);
      const back = f.best(q => away(q) * 2 + bare(q)); if (back) f.run(back, 0.75, 1.4, 3.0, 2.1, w => I.coolers(w, r));
      if (A > 24) f.wall(I.crates(r), (q, t) => nearDoor(q, t));
      shelves([Layer.Groceries, Layer.Cans, Layer.Groceries]);
      f.wall(I.baskets(), (q, t) => nearDoor(q, t)); aisles(f, [Layer.Groceries, Layer.Cans], r, lite ? 2 : 6, 1.5); f.wall(I.waterPacks(r), () => r());
      f.wall(I.waterPacks(r), (q, t) => nearDoor(q, t)); f.art(2, [PIC.notice, PIC.calligraphy]); lit();
      break;
    }
    case "coop": {
      // the tills in a row inside the doors, produce, long aisles, the cold wall at the back
      out.floor = mat("#c8c1b2", Layer.Plain, 0.75, 0, Pat.Slab); out.dado = { m: mat("#5f9a72", Layer.Plain, 0.3), h: 0.35 };
      const front = f.best(q => (q.doors.length ? 20 : 0) + q.len), white = mat("#e8eaea", Layer.Plain, 0.4);
      if (front) { const n = Math.min(lite ? 3 : 7, Math.floor((front.len - 5) / 2.4)), dt = front.doors[0] ? (front.doors[0].t0 + front.doors[0].t1) / 2 : front.len / 2; for (let k = 0; k < n + 4; k++) { const t = 2 + k * 2.4; if (t > front.len - 1.5 || Math.abs(t - dt) < 1.7) continue; const it = checkout(white), out2 = 4.0; f.put(it, front.a[0] + front.ux * t + front.nx * out2, front.a[1] + front.uz * t + front.nz * out2, Math.atan2(front.nx, front.nz)); } }
      const back = f.best(q => away(q) * 2 + q.len); if (back) f.run(back, 0.75, 1.5, 3.0, 2.1, w => I.coolers(w, r));
      for (let k = 0; k < 4; k++) f.wall(I.crates(r, 2.2), (q, t) => nearDoor(q, t) * 0.5 + r() * 2);
      // (what's on offer, in heaps between the tills and the aisles)
      if (front) for (let k = 0; k < (lite ? 4 : 12); k++) { const t = 2.2 + k * 3.1, d = 8.2 + (k % 2) * 1.6; if (t < front.len - 2) f.put(k % 4 === 1 ? I.crates(r, 1.8) : k % 4 === 3 ? I.waterPacks(r) : I.offer(r, k), front.a[0] + front.ux * t + front.nx * d, front.a[1] + front.uz * t + front.nz * d, Math.atan2(-front.nx, -front.nz), 0.5); }
      f.wall(I.baskets(), (q, t) => nearDoor(q, t)); f.wall(I.baskets(), (q, t) => nearDoor(q, t));
      aisles(f, [Layer.Groceries, Layer.Cans, Layer.Produce, Layer.Groceries], r, lite ? 6 : 22, 1.7);
      shelves([Layer.Groceries, Layer.Cans], 2.1, 3.0); lit(3.6, 1.5);
      break;
    }
    case "pharmacy": {
      const w = mat("#f4f6f6", Layer.Plain, 0.4);
      f.wall(I.counter({ ...P, wood: w }, Math.min(3.0, short - 1.6), { glass: Layer.Pharmacy, stone: w }), q => away(q) * 2 + bare(q));
      shelves([Layer.Pharmacy], 2.2, 2.2, w); aisles(f, [Layer.Pharmacy, Layer.Pharmacy], r, 2, 1.35);
      out.floor = mat("#c3ccca", Layer.Plain, 0.75, 0, Pat.Slab); out.dado = { m: mat("#bfe0cf", Layer.Plain, 0.3), h: 0.5 }; f.art(2, [PIC.notice]); lit(2.6, 1.5);
      break;
    }
    case "bakery": f.wall(I.oven(), q => away(q) * 2 + bare(q)); f.wall(I.counter(P, Math.min(2.2, short * 0.5), { glass: Layer.Produce }), (q, t) => nearDoor(q, t) * 0.5 + bare(q)); for (const q of faces) f.run(q, 0.52, 0.9, 1.6, 1.9, w => I.breadRack(r, w)); out.floor = mat("#d9c8a6", Layer.Plain, 0.45, 0, Pat.Checker); out.dado = { m: mat("#e9dcc0", Layer.WallTile, 0.5), h: 1.6 }; f.art(1, [PIC.menu]); lit(2.8, 1.2); break;
    case "laundry": f.wall(I.counter(P, Math.min(2.4, short - 1.6), { stone: mat("#dfe6ea", Layer.Plain, 0.4) }), (q, t) => nearDoor(q, t) * 0.3 + bare(q) * 0.5); f.wall(I.washers(Math.max(2, Math.min(5, Math.floor(short / 1.1)))), q => away(q) + bare(q)); for (const q of faces.slice(0, 3)) f.run(q, 0.6, 1.4, 2.6, 2.3, w => I.hangingClothes(r, w)); f.wall(I.ironing(P), () => r()); f.wall(I.ironing(P), () => r()); f.wall(I.washers(2), () => r()); out.floor = mat("#d3dadc", Layer.FloorTile, 0.5); f.art(1, [PIC.notice]); lit(); break;
    case "barber": { const q = f.best(e => bare(e)); if (q) f.run(q, 1.95, 1.3, 1.3, 2.05, () => I.barberChair(P)); for (const e of faces) if (e !== q) f.run(e, 0.94, 1.6, 2.4, 0.8, w => I.sofa(P, Math.max(1, Math.floor((w - 0.4) / 0.72)), r)); f.wall(I.till(P, 1.2), (e, t) => nearDoor(e, t)); f.corner(I.plant(r)); out.floor = mat("#e6e2da", Layer.Plain, 0.65, 0, Pat.Checker); out.wall = mat("#e4ddd0", Layer.Stucco); f.art(3, [PIC.tower, PIC.calligraphy, PIC.sea, PIC.tv]); lit(2.6, 1.2); break; }
    case "phones": case "electronics": {
      const g = type === "phones"; f.wall(I.counter({ ...P, wood: mat("#f2f3f4", Layer.Plain, 0.5) }, Math.min(2.6, short - 1.6), { glass: Layer.Gadgets }), q => away(q) * 1.5 + bare(q));
      if (!g) for (const q of faces) f.run(q, 0.44, 1.6, 2.1, 1.6, w => I.tv(P, w));
      shelves([Layer.Gadgets], 2.1, 2.0, mat("#f2f3f4", Layer.Plain, 0.5)); for (let k = 0; k < (A > 40 ? 4 : 2); k++) { const u = (k - (A > 40 ? 1.5 : 0.5)) * 2.1; f.put(I.displayTable(r, g ? Layer.Gadgets : Layer.Gadgets), f.mid[0] + (longYaw ? 0 : u), f.mid[1] + (longYaw ? u : 0), longYaw, 0.35); }
      if (!g) for (let k = 0; k < 3; k++) f.wall(r() < 0.5 ? I.fridge(true) : I.washer(), () => r()); out.floor = mat("#b9bdbf", Layer.Plain, 0.8, 0, Pat.Slab); out.accent = { f: f.best(q => bare(q))!, m: mat(["#33556f", "#7a3440", "#3d6457", "#c98a3a"][room.seed % 4]!, Layer.Stucco) }; lit(2.4, 1.5);
      break;
    }
    case "restaurant": case "cafe": {
      const cafe = type === "cafe"; out.ceil = CEIL; out.floor = pick(r, [mat("#8f6a45", Layer.Planks, 0.35), mat("#a3764c", Layer.Plain, 0.4, 0, Pat.Herringbone), mat("#6d5a48", Layer.Planks, 0.3)]); out.wall = pick(r, [mat("#d9cbb4", Layer.Stucco), mat("#a8856a", Layer.Split), mat("#5f6f66", Layer.Stucco), mat("#e6ddcc", Layer.Stucco)]);
      const back = f.wall(I.counter(P, Math.min(cafe ? 3.2 : 3.6, short - 1.4), { glass: Layer.Produce, machine: cafe, stools: cafe ? 3 : 0 }), q => away(q) * 2 + bare(q));
      const wide = back ? Math.min(1.14, back.t - 0.03, back.f.len - back.t - 0.03) : 0;
      if (back) f.high.push({ ...back, w: wide * 2, y0: 1.7, y1: 2.75 });
      if (back) f.extras.push(m => m.at(back.f.a[0] + back.f.ux * back.t + back.f.nx * 0.02, 0, back.f.a[1] + back.f.uz * back.t + back.f.nz * 0.02, Math.atan2(back.f.nx, back.f.nz), () => { for (const s of [-1, 1]) { m.box(s * wide * 0.52, 1.75, 0.02, wide * 0.92, 0.95, 0.04, mat("#1b1a18", Layer.Plain, 0.3), { under: true }); I.picture(m, PIC.menu, s * wide * 0.52, 1.78, 0.044, wide * 0.88, 0.9, 0.35); } }));
      for (const q of faces) if (q !== back?.f) f.run(q, 0.94, 2.0, 2.9, 0.8, w => (r() < (cafe ? 0.35 : 0.2) ? I.sofa(P, Math.max(2, Math.floor((w - 0.4) / 0.72)), r) : { ...I.table(P, 0.7, 0.62, 2, P.wood), w: 1.0 }));
      const w = f.b.x1 - f.b.x0, d = f.b.z1 - f.b.z0, nx = Math.max(1, Math.floor((w - 0.8) / 2.0)), nz = Math.max(1, Math.floor((d - 0.8) / 2.0)); let n = 0;
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx && n < (lite ? 5 : 10); i++) { const it = cafe || r() < 0.4 ? I.cafeTable(P, 2 + Math.floor(r() * 3), r) : I.table(P, 1.0, 0.75, 4); if (f.put(it, f.b.x0 + (i + 0.5) * w / nx, f.b.z0 + (j + 0.5) * d / nz - it.d / 2, 0)) n++; }
      f.corner(I.plant(r, 1.4)); f.corner(I.plant(r, 1.2)); f.art(3, [PIC.dallah, PIC.desert, PIC.sea, PIC.tower]); f.light(cafe ? "bulb" : "disc", 2.3, 0.8, true);
      break;
    }
    case "clothes": { f.wall(I.till(P, 1.5), q => away(q) + bare(q)); for (const q of faces) f.run(q, 0.52, 1.0, 2.2, 2.2, w => I.clothesWall(r, w)); for (const q of S.faces) for (const w of q.windows) if (w.y0 < 0.5) for (const t of [w.t0 + 0.5, w.t1 - 0.5]) f.on(I.mannequin(r), { ...q, windows: [] }, t, 0.05); const n = A > 34 ? 4 : 2; for (let k = 0; k < n; k++) { const u = (k - (n - 1) / 2) * 1.9, it = k % 2 ? I.displayTable(r, Layer.Weave, 1.3) : I.clothesRail(r, 1.4); f.put(it, f.mid[0] + (longYaw ? 0 : u), f.mid[1] + (longYaw ? u : 0), longYaw, 0.3); } out.ceil = CEIL; out.floor = mat("#b98f62", Layer.Plain, 0.4, 0, Pat.Herringbone); f.light("spots", 1.8, 0.8, true); break; }
    case "perfume": f.wall(I.counter({ ...P, wood: mat("#3a2418", Layer.Wood, 0.4) }, Math.min(2.4, short - 1.5), { glass: Layer.Pharmacy }), q => away(q) * 1.5); for (const q of faces) f.run(q, 0.52, 0.9, 1.5, 2.0, w => I.perfumeCase(P, w)); f.wall(I.sofa(P, 2, r), () => r()); f.centre(I.displayTable(r, Layer.Weave, 1.2), longYaw); out.ceil = CEIL; out.floor = mat("#d0bf9f", Layer.Plain, 0.85, 0, Pat.Slab); out.border = { m: mat("#3a2418", Layer.Marble, 0.85), in: 0.6 }; out.wall = mat("#c9b083", Layer.Plain, 0.15, 0, Pat.Damask); out.cove = true; f.art(2, [PIC.calligraphy, PIC.dallah]); f.light("chandelier", 3.6, 1.2, true); break;
  }
  if (type !== "coop") f.cooled(A > 50 ? 2 : 1);
}

/** a supermarket's till: a belt, a cashier's seat */
function checkout(c: Mat): Item {
  return { w: 1.5, d: 2.4, h: 1.3, solid: [{ x: -0.2, z: 1.2, w: 0.6, d: 2.3, h: 0.95 }], spots: [{ kind: "till", x: 0.45, z: 1.2, yaw: -Math.PI / 2 }, { kind: "counter", x: -0.95, z: 1.2, yaw: Math.PI / 2 }], draw: m => { m.box(-0.2, 0, 1.2, 0.58, 0.86, 2.3, c); m.box(-0.2, 0.86, 1.55, 0.46, 0.03, 1.4, mat("#1d1f22", Layer.Plain, 0.2)); m.box(-0.2, 0.86, 0.45, 0.5, 0.05, 0.7, mat("#a9aeb2", Layer.Plain, 0.7)); m.bar([0.0, 0.86, 0.75], [0.0, 1.2, 0.75], 0.04, mat("#2b2f33")); m.at(0.02, 1.14, 0.75, Math.PI / 2, () => { m.box(0, 0, 0, 0.36, 0.27, 0.03, mat("#17181b", Layer.Plain, 0.4)); I.picture(m, PIC.till, 0, 0.01, 0.017, 0.34, 0.25, 0.4); }); m.bar([-0.42, 0.86, 2.3], [-0.42, 2.2, 2.3], 0.03, mat("#2b2f33")); m.box(-0.42, 2.0, 2.3, 0.3, 0.3, 0.1, mat("#2f8f52", Layer.Plain, 0, 0.7)); I.officeChair(m, 0.45, 1.0, -Math.PI / 2); } };
}

/** rows of gondolas down the middle of a shop, a trolley's width between */
function aisles(f: Furnisher, l: readonly Layer[], r: () => number, most: number, h: number): void {
  const b = f.b, w = b.x1 - b.x0, d = b.z1 - b.z0, along = d >= w, L = along ? d : w, W = along ? w : d;
  const gap = L > 15 ? 1.9 : 1.45, lines = Math.floor((W - 0.9 * 2 - gap) / (0.9 + gap)), len = Math.min(5.4, L - (L > 15 ? 9 : 4.2));
  if (lines < 1 || len < 1.2) return;
  const each = Math.max(1, Math.floor((L - (L > 15 ? 8 : 3.6)) / (len + 1.7)));
  let n = 0;
  for (let k = 0; k < lines && n < most; k++) for (let s = 0; s < each && n < most; s++) {
    const v = (k - (lines - 1) / 2) * (0.9 + gap), u = (s - (each - 1) / 2) * (len + 1.7) + (L > 15 ? (along ? -1.4 : 0) : 0), x = (b.x0 + b.x1) / 2 + (along ? v : u), z = (b.z0 + b.z1) / 2 + (along ? u : v), yaw = along ? Math.PI / 2 : 0;
    for (const q of [len, len * 0.7, 1.4]) if (f.put(I.gondola(l[Math.floor(r() * l.length)]!, l[Math.floor(r() * l.length)]!, q, r, h), x - Math.sin(yaw) * 0.45, z - Math.cos(yaw) * 0.45, yaw, 0.62)) { n++; break; }
  }
}
export { OWN, areaOf };
