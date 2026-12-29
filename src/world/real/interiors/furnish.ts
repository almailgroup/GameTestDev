/**
 * What stands in each room, by the kind of room and its seed: furniture along the walls and in the middle,
 * never over a doorway or outside the room, never so that a door (or the rest of the room) can't be walked
 * to: each thing's tried on a grid of where a person can go, and left out if it would cut the way. Also each
 * room's floor, walls and ceiling, its lamps, rugs, curtains and pictures.
 */
import { inside, rng, type P2 } from "../blocks/mesh";
import { keepsOf } from "../blocks/keeps";
import { type Plan } from "../blocks/plan";
import { Layer, OWN, PIC } from "../blocks/textures";
import { keeperOf } from "../diwaniyas/keepers";
import { boundsOf, edgeDistance, areaOf, middleOf } from "./poly";
import { qiblaIn, type Room, type Storey } from "./layout";
import { mat, Pat, pic, type Lamp, type Mat, type Mesher } from "./mesher";
import { boardFor } from "../blocks/signs";
import { Ceil, homeOf, type Hang, type Home, type LampKind, type Setting } from "./homes";
import * as I from "./items";
import type { Item, Palette, SpotKind } from "./items";
import * as X from "./pieces";
import { gatherHome, gathering } from "./gatherings";
import { ROW } from "./walk";
import { shop, shopTaste } from "./stores";
import { clinicOf, classOf, common, corridorOf, lobbyOf, mosqueOf, officeOf, receptionOf, shedOf } from "./works";
export { homeFor, homeOf, type Home } from "./homes";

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
  /** whose taste it's furnished in: the home's, or a shop's or an office's own */
  home: Home;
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
  /** what else is overhead: beams, boards, a rose */
  over?: Ceil;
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
/** a gap between two things from … to … wide: neither shut nor a way */
const PINCH = [0.47, 0.67] as const;

/** a room's floor plan as a grid: where a person can stand, and what's been put where */
class Grid {
  readonly n: number; readonly m: number; readonly c: number; readonly x0: number; readonly z0: number;
  /** 0 free; 1 a wall's too near; 2 something's there */
  readonly cell: Uint8Array;
  readonly rects: { x: number; z: number; hw: number; hd: number; yaw: number }[] = [];
  /** what's solid of what's been put down, below a person's head */
  readonly solids: { x: number; z: number; hw: number; hd: number; yaw: number }[] = [];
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

export class Furnisher {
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
    const low = solids.filter(q => (q.y0 ?? 0) < 1.7).map(q => ({ x: x + q.x * c + q.z * s, z: z - q.x * s + q.z * c, hw: q.w / 2, hd: q.d / 2, yaw }));
    // (no gap left between two things that looks like a way through and isn't one: wide enough for the map of where you can walk, too tight for shoulders)
    for (const q of low) for (const r of g.solids) if (overlap(q.x, q.z, q.hw + PINCH[1], q.hd + PINCH[1], yaw, r.x, r.z, r.hw, r.hd, r.yaw) && !overlap(q.x, q.z, q.hw + PINCH[0], q.hd + PINCH[0], yaw, r.x, r.z, r.hw, r.hd, r.yaw)) return false;
    for (const q of low) took.push(...g.block(q.x, q.z, q.hw, q.hd, yaw));
    if (took.length && !g.connected()) { for (const k of took) g.cell[k] = 0; return false; }
    g.solids.push(...low);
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
  centre(item: Item, yaw: number, at: P2 = this.mid, gap = 0): boolean {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (const [a, b] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]] as const) if (this.put(item, at[0] + a - s * item.d / 2, at[1] + b - c * item.d / 2, yaw, gap)) return true;
    return false;
  }
  corner(item: Item): boolean { return !!this.wall(item, (f, t) => -Math.min(t - item.w / 2, f.len - t - item.w / 2) * 10 + this.r()); }
  /** the longest face with the fewest holes in it */
  best(like: (f: Face) => number): Face | null { let b: Face | null = null, s = -Infinity; for (const f of this.shape.faces) if (f.kind !== "open" && f.kind !== "end") { const v = like(f); if (v > s) { s = v; b = f; } } return b; }

  /** ceiling lamps over the room, spaced `gap` apart */
  light(style: LampKind, gap: number, i: number, always = false): void {
    const { b, shape } = this, w = b.x1 - b.x0, d = b.z1 - b.z0, hangs = style !== "panel" && style !== "spots" && style !== "tube" && style !== "highbay" && style !== "disc", Y = this.y + this.ceil, at: P2[] = [];
    // (a great room has its few big lamps further apart, not a forest of them)
    if (hangs && gap < 5) gap = Math.max(gap, Math.sqrt(w * d / 6));
    const nx = Math.max(1, Math.round(w / gap)), nz = Math.max(1, Math.round(d / gap));
    for (let k = 0; k < nx; k++) for (let j = 0; j < nz; j++) { const x = b.x0 + (k + 0.5) * w / nx, z = b.z0 + (j + 0.5) * d / nz; if (inside(x, z, shape.pts) && edgeDistance(x, z, shape.pts) > 0.35) at.push([x, z]); }
    if (!at.length) at.push(this.mid);
    // (a panel fills two squares of a hung ceiling: Pat.CeilingTile)
    if (style === "panel") for (const q of at) { const x = Math.floor(q[0] / 0.6) * 0.6 + 0.3, z = Math.round(q[1] / 0.6) * 0.6; if (inside(x, z, shape.pts) && edgeDistance(x, z, shape.pts) > 0.6) { q[0] = x; q[1] = z; } }
    // (no more lamps than the light's worked out from; the rest are only drawn)
    const every = Math.max(1, Math.ceil(at.length / 9));
    at.forEach(([x, z], k) => { if (k % every === 0) this.lamps.push({ x, y: Y - (DROP[style] ?? 0.2), z, i: i * Math.min(every, 3), always }); });
    const glow = mat("#fff4de", Layer.Plain, 0, always ? 0.95 : 1), rim = mat("#e9e6df", Layer.Plain, 0.4), gold = this.pal.trim, hung = Math.min(0.72, Math.max(0.25, this.ceil - 2.15)), n = this.lite ? 8 : 12;
    this.over.push(...at.map(([x, z]): [number, number, number] => [x, z, style === "fan" ? 0.75 : style === "track" || style === "tube" ? 0.75 : 0.45]));
    this.extras.push(m => {
      for (const [x, z] of at) {
        // (on a phone the lamps let into a ceiling are their lit faces, flush with it)
        if (style === "disc") { if (m.lite) m.disc(x, this.ceil - 0.012, z, 0.2, 10, glow); else { m.cyl(x, this.ceil - 0.07, z, 0.2, 0.22, 0.07, 10, rim, false); m.disc(x, this.ceil - 0.07, z, 0.2, 10, glow); } }
        else if (style === "spots") for (const q of [[-0.5, 0], [0.5, 0]] as const) { if (!m.lite) m.cyl(x + q[0], this.ceil - 0.015, z + q[1], 0.07, 0.07, 0.015, 7, rim, false); m.disc(x + q[0], this.ceil - 0.012, z + q[1], 0.055, 7, glow); }
        else if (style === "panel") for (const [e, y, c] of [[0.03, 0.012, rim], [0, 0.017, glow]] as const) { if (!m.lite || !e) m.quad([x - 0.3 - e, this.ceil - y, z - 0.6 - e], [x + 0.3 + e, this.ceil - y, z - 0.6 - e], [x + 0.3 + e, this.ceil - y, z + 0.6 + e], [x - 0.3 - e, this.ceil - y, z + 0.6 + e], c); }
        else if (style === "bulb") { m.bar([x, this.ceil, z], [x, this.ceil - 0.35, z], 0.012, rim); m.ball(x, this.ceil - 0.4, z, 0.07, glow, 8); }
        else if (style === "highbay") { m.bar([x, this.ceil, z], [x, this.ceil - 0.7, z], 0.03, rim); m.cyl(x, this.ceil - 1.05, z, 0.28, 0.1, 0.32, 12, rim, false); m.disc(x, this.ceil - 1.04, z, 0.26, 12, glow); }
        else if (style === "ring") { const h = this.ceil - hung, r = 0.42; for (let q = 0; q < 3; q++) { const a = q * 2.094; m.bar([x, this.ceil, z], [x + Math.cos(a) * r, h + 0.03, z + Math.sin(a) * r], 0.006, gold); } for (const [R, y, H, c] of [[r + 0.02, h, 0.05, gold], [r - 0.02, h, 0.05, glow]] as const) m.cyl(x, y, z, R, R, H, n + 4, c, false); for (let q = 0; q < n + 4; q++) { const a = q / (n + 4) * Math.PI * 2, b = (q + 1) / (n + 4) * Math.PI * 2; m.quad([x + Math.cos(a) * (r - 0.02), h, z + Math.sin(a) * (r - 0.02)], [x + Math.cos(b) * (r - 0.02), h, z + Math.sin(b) * (r - 0.02)], [x + Math.cos(b) * (r + 0.02), h, z + Math.sin(b) * (r + 0.02)], [x + Math.cos(a) * (r + 0.02), h, z + Math.sin(a) * (r + 0.02)], glow); } }
        else if (style === "lantern") { const h = this.ceil - hung - 0.1; m.bar([x, this.ceil, z], [x, h + 0.4, z], 0.012, gold); m.cyl(x, h + 0.3, z, 0.13, 0.03, 0.12, 6, gold, false); m.cyl(x, h, z, 0.1, 0.13, 0.3, 6, glow, false); m.cyl(x, h - 0.02, z, 0.11, 0.11, 0.025, 6, gold); m.disc(x, h - 0.02, z, 0.11, 6, gold); for (let q = 0; q < 6; q++) { const a = q * Math.PI / 3; m.bar([x + Math.cos(a) * 0.105, h, z + Math.sin(a) * 0.105], [x + Math.cos(a) * 0.135, h + 0.3, z + Math.sin(a) * 0.135], 0.016, gold); } }
        else if (style === "globe") { const h = this.ceil - hung * 0.75; m.bar([x, this.ceil, z], [x, h, z], 0.01, rim); m.ball(x, h - 0.1, z, 0.21, PAPERY, this.lite ? 7 : 10, 0.88); }
        else if (style === "tube") { m.box(x, this.ceil - 0.05, z, 1.25, 0.05, 0.1, rim); m.box(x, this.ceil - 0.085, z, 1.18, 0.035, 0.035, glow, { under: true }); }
        else if (style === "fan") { const h = this.ceil - Math.min(0.42, hung); m.bar([x, this.ceil, z], [x, h, z], 0.03, gold); m.cyl(x, h - 0.12, z, 0.1, 0.12, 0.13, 10, gold); m.ball(x, h - 0.14, z, 0.1, glow, 8, 0.7); for (let q = 0; q < 5; q++) { const a = q * 1.2566 + 0.3, c = Math.cos(a), t = Math.sin(a), y = h - 0.05, p = (r: number, w: number): number[] => [x + c * r - t * w, y, z + t * r + c * w]; m.quad(p(0.1, 0.03), p(0.62, 0.075), p(0.62, -0.075), p(0.1, -0.03), this.pal.wood); m.quad(p(0.1, -0.03), p(0.62, -0.075), p(0.62, 0.075), p(0.1, 0.03), this.pal.wood); } }
        else if (style === "cluster") { m.cyl(x, this.ceil - 0.02, z, 0.16, 0.16, 0.02, 10, gold, false); m.disc(x, this.ceil - 0.02, z, 0.16, 10, gold); for (const [a, b, d] of [[-0.09, 0.03, 0.9], [0.09, 0.06, 0.6], [0.01, -0.1, 0.75]] as const) { const h = this.ceil - hung * d; m.bar([x + a, this.ceil, z + b], [x + a * 1.6, h, z + b * 1.6], 0.007, rim); m.cyl(x + a * 1.6, h - 0.13, z + b * 1.6, 0.085, 0.03, 0.14, 8, gold, false); m.ball(x + a * 1.6, h - 0.12, z + b * 1.6, 0.045, glow, 5); } }
        else if (style === "track") { m.box(x, this.ceil - 0.03, z, 1.5, 0.03, 0.035, gold, { under: true }); for (let q = 0; q < 3; q++) { const X = x - 0.55 + q * 0.55, e = q % 2 ? 0.05 : -0.05; m.bar([X, this.ceil - 0.02, z], [X, this.ceil - 0.1, z], 0.015, gold); m.cyl(X + e * 0.4, this.ceil - 0.22, z + e, 0.04, 0.04, 0.12, 9, gold, false); m.disc(X + e * 0.4, this.ceil - 0.219, z + e, 0.037, 9, glow); } }
        else { const h = this.ceil - 0.75; m.bar([x, this.ceil, z], [x, h + 0.2, z], 0.02, gold); m.cyl(x, h + 0.05, z, 0.05, 0.08, 0.2, 8, gold); for (let q = 0; q < 6; q++) { const a = q * Math.PI / 3, c = Math.cos(a), s = Math.sin(a); m.bar([x, h + 0.1, z], [x + c * 0.36, h + 0.02, z + s * 0.36], 0.018, gold); m.cyl(x + c * 0.36, h + 0.02, z + s * 0.36, 0.05, 0.03, 0.03, 5, gold, false); m.cyl(x + c * 0.36, h + 0.05, z + s * 0.36, 0.022, 0.034, 0.11, 5, glow, false); } }
      }
    });
  }
  /** a carpet, unless it'd lie over another or out of the room; `disc`: a round one */
  rug(x: number, z: number, w: number, d: number, yaw: number, of: Layer | Mat = Layer.Rug, disc = false): void {
    if (disc) w = d = Math.min(w, d);
    if (this.rugs.some(q => overlap(x, z, w / 2, d / 2, yaw, ...q))) return;
    this.rugs.push([x, z, w / 2, d / 2, yaw]);
    this.extras.push(m => I.rugAt(m, x, z, w, d, yaw, of, disc, this.pal.cloth2));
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
        if (t - w / 2 < 0.06 || t + w / 2 > f.len - 0.06 || f.doors.some(d => t + w / 2 > d.t0 - 0.12 && t - w / 2 < d.t1 + 0.12) || f.windows.some(q => t + w / 2 > q.t0 - 0.35 && t - w / 2 < q.t1 + 0.35)) continue;
        const px = f.a[0] + f.ux * t, pz = f.a[1] + f.uz * t;
        if (this.high.some(q => q.f === f && q.y1 > y0 - 0.05 && q.y0 < y0 + h + 0.05 && Math.abs(q.t - t) < (q.w + w) / 2 + 0.1)) continue;
        if (this.placed.some(p => p.item.h > y0 - 0.1 && Math.hypot(p.x - px, p.z - pz) < p.item.w / 2 + w / 2 + 0.1)) continue;
        const k = cells[Math.floor(this.r() * cells.length)]!, yaw = Math.atan2(f.nx, f.nz), frame = this.r() < 0.5 ? mat("#c9a24a", Layer.Plain, 0.7) : mat("#2a211b", Layer.Wood, 0.3), dye = k === PIC.calligraphy || k === PIC.map || k === PIC.stars ? Pat.None : PRINT[Math.floor(w * 977 + k) % PRINT.length]!;
        this.extras.push(m => m.at(px + f.nx * 0.004, 0, pz + f.nz * 0.004, yaw, () => { m.box(0, y0 - 0.04, 0.015, w + 0.08, h + 0.08, 0.03, frame, { under: true }); I.picture(m, k, 0, y0, 0.032, w, h, 0, 0.3, dye); }));
        this.high.push({ f, t, w: w + 0.08, y0: y0 - 0.04, y1: y0 + h + 0.04 });
        left--;
        break;
      }
    }
  }

  /** where hung lamps are, and how much room each needs under the ceiling */
  private readonly over: [number, number, number][] = [];
  /** timbers across the ceiling, the short way, clear of its lamps */
  beams(c: Mat, gap = 0.95): void {
    const { b, shape } = this, along = b.x1 - b.x0 > b.z1 - b.z0, L = along ? b.x1 - b.x0 : b.z1 - b.z0, n = Math.min(this.lite ? 8 : 16, Math.round(L / gap)), P = shape.pts;
    for (let k = 1; k < n; k++) {
      const u = (along ? b.x0 : b.z0) + L * k / n, cut: number[] = [];
      for (let i = 0; i < P.length; i++) { const p = P[i]!, q = P[(i + 1) % P.length]!, a0 = along ? p[0] : p[1], a1 = along ? q[0] : q[1], v0 = along ? p[1] : p[0], v1 = along ? q[1] : q[0]; if (a0 > u !== a1 > u) cut.push(v0 + (v1 - v0) * (u - a0) / (a1 - a0)); }
      cut.sort((p, q) => p - q);
      for (let i = 0; i + 1 < cut.length; i += 2) {
        const v0 = cut[i]!, v1 = cut[i + 1]!, hit = this.over.some(([x, z, r]) => Math.abs((along ? x : z) - u) < r * 0.4 + 0.08 && (along ? z : x) > v0 && (along ? z : x) < v1);
        if (hit || v1 - v0 < 0.8) continue;
        const m0 = (v0 + v1) / 2; this.extras.push(m => m.box(along ? u : m0, this.ceil - 0.13, along ? m0 : u, along ? 0.12 : v1 - v0, 0.13, along ? v1 - v0 : 0.12, c, { skip: "t", under: true }));
      }
    }
  }
  /** a plaster rose round each hung lamp, a moulded panel round the ceiling */
  rose(c: Mat, trim: Mat): void {
    const Y = this.ceil, n = this.lite ? 12 : 20;
    for (const [x, z] of this.over.slice(0, 4)) this.extras.push(m => { for (const [r, h, t] of [[0.46, 0.02, c], [0.34, 0.035, trim], [0.3, 0.045, c]] as const) { m.cyl(x, Y - h, z, r * 0.94, r, h, n, t, false); m.disc(x, Y - h, z, r * 0.94, n, t); } });
    const { b } = this, i = 0.75;
    if (Math.abs(areaOf(this.shape.pts) - (b.x1 - b.x0) * (b.z1 - b.z0)) > 0.6 || b.x1 - b.x0 < 3 || b.z1 - b.z0 < 3) return;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, w = b.x1 - b.x0 - 2 * i, d = b.z1 - b.z0 - 2 * i;
    this.extras.push(m => { for (const s of [-1, 1]) { m.box(cx, Y - 0.025, cz + s * d / 2, w + 0.06, 0.025, 0.06, trim, { skip: "t", under: true }); m.box(cx + s * w / 2, Y - 0.025, cz, 0.06, 0.025, d - 0.06, trim, { skip: "t", under: true }); } });
  }

  /** what a home hangs on its walls: `n` things, the first where you see it from the door */
  hang(kinds: readonly Hang[], n: number, k0: number, cells: readonly number[]): void {
    const P = this.pal, door = this.grid.anchors[0] ?? this.mid, dx = this.mid[0] - door[0], dz = this.mid[1] - door[1], q = Math.hypot(dx, dz) || 1, seen = (f: Face, t: number): number => -(f.nx * dx + f.nz * dz) / q * 3 - Math.abs(t - f.len / 2) * 0.3, C = [P.cloth, P.pillow, P.cloth2, P.silk, P.wood], Y = Math.min(1, (this.ceil - 0.35) / 2.45);
    if (this.lite) n = Math.ceil(n / 2);
    for (let i = 0, done = 0; i < n + 3 && done < n; i++) {
      const kind = kinds[(k0 + i) % kinds.length]!, k = k0 * 3 + i * 5, like = (f: Face, t: number): number => (done ? f.len * 0.2 - Math.max(0, (f.nx * dx + f.nz * dz) / q) * 1.6 - (this.high.some(e => e.f === f) ? 2.5 : 0) + ((k * 7 + Math.round(t * 3)) % 5) * 0.1 : seen(f, t));
      const at = (w: number, y0: number, y1: number, draw: (m: Mesher) => void): boolean => !!this.fix(w, y0 * Y, y1 * Y, like, draw);
      let ok = false;
      switch (kind) {
        case "picture": { const h = this.high.length; this.art(1, cells); ok = this.high.length > h; break; }
        case "abstract": { const w = 0.85 + (k % 3) * 0.25, h = 0.95 - (k % 2) * 0.25; ok = at(w + 0.06, 1.3, 1.34 + h, m => X.canvas(m, 1.32 * Y, w, h * Y, k % 2 ? P.trim : P.dark, C, k)); break; }
        case "gallery": ok = at(1.7, 1.2, 2.2, m => { for (const [j, [x, y, w, h]] of ([[-0.58, 1.5, 0.46, 0.6], [-0.12, 1.24, 0.36, 0.36], [-0.12, 1.68, 0.36, 0.46], [0.34, 1.42, 0.46, 0.34], [0.3, 1.84, 0.32, 0.32], [0.7, 1.3, 0.2, 0.62]] as const).entries()) if (!this.lite || j < 4) m.at(x, 0, 0, 0, () => X.canvas(m, y * Y, w, h * Y, j % 2 ? P.dark : P.trim, C, j + k)); }); break;
        case "sadu": ok = at(0.95, 1.05, 2.3, m => { const y0 = 1.15 * Y, y1 = 2.24 * Y; m.bar([-0.45, y1, 0.03], [0.45, y1, 0.03], 0.03, P.wood); m.quad([-0.4, y0, 0.016], [0.4, y0, 0.016], [0.4, y1, 0.02], [-0.4, y1, 0.02], pic(Layer.Sadu), [y0, 0, y0, 0.8, y1, 0.8, y1, 0]); for (let j = 0; j < 9; j++) m.bar([-0.38 + j * 0.095, y0 - 0.08, 0.014], [-0.38 + j * 0.095, y0, 0.014], 0.014, P.dark); }); break;
        case "plates": ok = at(1.3, 1.35, 2.2, m => { for (const [j, [x, y, r]] of ([[0, 1.78, 0.19], [-0.38, 1.88, 0.13], [0.38, 1.88, 0.13], [-0.3, 1.55, 0.11], [0.3, 1.55, 0.11]] as const).entries()) { X.wheel(m, x, y * Y, 0.018, r * 0.7, r, 10, j % 2 ? P.pillow : P.trim, j % 2 ? CREAM : P.pillow); X.wheel(m, x, y * Y, 0.012, 0, r * 0.72, 9, CREAM); X.wheel(m, x, y * Y, 0.014, 0, r * 0.26, 6, P.pillow); } }); break;
        case "shelf": ok = at(1.25, 1.42, 1.95, m => X.shelf(m, 1.55 * Y, 1.15, P, k)); break;
        case "star": ok = at(1.0, 1.1, 2.3, m => X.lattice(m, 1.16 * Y, 0.86, 1.06 * Y, P.wood)); break;
        case "mirror": ok = at(1.05, 1.1, 2.2, m => { if (k % 2) { X.wheel(m, 0, 1.65 * Y, 0.016, 0, 0.44, 18, GLASS); X.wheel(m, 0, 1.65 * Y, 0.02, 0.42, 0.5, 18, P.trim); } else { m.box(0, 1.15 * Y, 0.014, 0.8, 0.98 * Y, 0.028, P.trim, { under: true }); m.quad([-0.33, 1.22 * Y, 0.03], [0.33, 1.22 * Y, 0.03], [0.33, 2.06 * Y, 0.03], [-0.33, 2.06 * Y, 0.03], GLASS); m.puff(0, 2.1 * Y, 0.02, 0.4, 0.14, 0.04, P.trim, 0.7); } }); break;
        case "drawings": ok = at(1.6, 1.0, 1.8, m => { m.bar([-0.75, 1.72, 0.012], [0.75, 1.68, 0.012], 0.006, P.dark); for (let j = 0; j < 5; j++) { const x = -0.6 + j * 0.3, y = 1.36 - (j % 2) * 0.04, c = (q: number): Mat => mat(GAY[(j * 2 + q + k) % 6]!, Layer.Plain, 0.05); m.quad([x - 0.12, y, 0.014], [x + 0.12, y, 0.014], [x + 0.12, y + 0.32, 0.014], [x - 0.12, y + 0.32, 0.014], FACE); if (j % 2) { X.wheel(m, x + 0.05, y + 0.24, 0.016, 0, 0.04, 8, c(0)); m.quad([x - 0.08, y + 0.05, 0.016], [x + 0.06, y + 0.05, 0.016], [x + 0.06, y + 0.15, 0.016], [x - 0.08, y + 0.15, 0.016], c(1)); m.quad([x - 0.1, y + 0.15, 0.017], [x + 0.08, y + 0.15, 0.017], [x - 0.01, y + 0.23, 0.017], [x - 0.01, y + 0.23, 0.017], c(2)); } else { X.wheel(m, x, y + 0.2, 0.016, 0.02, 0.07, 7, c(0), c(3)); m.bar([x, y + 0.03, 0.016], [x, y + 0.14, 0.016], 0.012, c(4)); } } }); break;
        case "oud": ok = at(0.5, 1.15, 2.25, m => X.oud(m, 1.25 * Y)); break;
        case "swords": ok = at(0.95, 1.35, 2.15, m => X.swords(m, 1.72 * Y)); break;
        case "stripes": ok = at(1.35, 1.15, 2.05, m => { for (let j = 0; j < 3; j++) m.at((j - 1) * 0.43, 0, 0, 0, () => X.canvas(m, 1.2 * Y, 0.38, 0.8 * Y, j % 2 ? P.dark : UNIT, C, k + j * 3)); }); break;
        case "hangers": ok = at(1.35, 0.95, 1.8, m => X.hooks(m, 1.68, 1.25, k)); break;
        case "calendar": ok = at(0.42, 1.3, 1.95, m => { m.quad([-0.17, 1.36, 0.008], [0.17, 1.36, 0.008], [0.17, 1.88, 0.008], [-0.17, 1.88, 0.008], FACE); m.quad([-0.17, 1.64, 0.01], [0.17, 1.64, 0.01], [0.17, 1.88, 0.01], [-0.17, 1.88, 0.01], P.pillow); for (let j = 0; j < 4; j++) m.quad([-0.14, 1.4 + j * 0.055, 0.01], [0.14, 1.4 + j * 0.055, 0.01], [0.14, 1.42 + j * 0.055, 0.01], [-0.14, 1.42 + j * 0.055, 0.01], j === 2 ? P.pillow : UNIT); }); break;
        case "sun": ok = at(1.0, 1.2, 2.2, m => X.sunburst(m, 1.68 * Y, 0.44, k % 2 ? P.trim : P.wood)); break;
      }
      if (ok) done++;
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
  group(x: number, z: number, yaw: number, best = false, rug: Layer | Mat = Layer.Rug, disc = false): boolean {
    const c = Math.cos(yaw), s = Math.sin(yaw), P = this.pal, at = (u: number, v: number): P2 => [x + u * c + v * s, z - u * s + v * c], a = at(0, -1.95), b = at(0, 1.95), t = at(0, -0.3);
    if (!this.put(I.sofa(P, 3, this.r, best), a[0], a[1], yaw, 0.1)) return false;
    this.put(I.sofa(P, 3, this.r, best), b[0], b[1], yaw + Math.PI, 0.1); this.put(I.coffeeTable(P), t[0], t[1], yaw);
    for (const e of [-1, 1]) { const q = at(e * 2.35, 0); this.put(I.armchair(P, best), q[0], q[1], yaw - e * Math.PI / 2, 0.05); }
    this.rug(x, z, disc ? 3 : 3.4, disc ? 3 : 2.5, yaw, rug, disc);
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
          const n = Math.max(3, Math.round((b - a) / 0.115)), u = (b - a) / n;
          for (let k = 0; k < n; k++) { const z0 = k % 2 ? 0.13 : 0.06, z1 = k % 2 ? 0.06 : 0.13, p = a + k * u, q = p + u, h = [k / n * 0.8, low, (k + 1) / n * 0.8, low, (k + 1) / n * 0.8, top, k / n * 0.8, top]; m.quad([p, low, z0], [q, low, z1], [q, top, z1], [p, top, z0], c, h); m.quad([q, low, z1 - 0.004], [p, low, z0 - 0.004], [p, top, z0 - 0.004], [q, top, z1 - 0.004], c, h); }
        }
      }));
    }
  }
}

const UNIT = mat("#f4f3ef", Layer.Plain, 0.4), DARK = mat("#1d1e20", Layer.Plain, 0.3), FACE = mat("#fbfaf6", Layer.Plain, 0.2), GILT = mat("#c9a24a", Layer.Plain, 0.85), PAPERY = mat("#ffedc8", Layer.Weave, 0, 0.99), GLASS = mat("#b9c8ce", Layer.Plain, 1), CREAM = mat("#f4efe2", Layer.Plain, 0.6), LAMP = mat("#fff4de", Layer.Plain, 0, 1);
const GAY = ["#d9453a", "#e9b52f", "#3f8ac4", "#57a35a", "#e07f35", "#9a6cc0"] as const;
/** how far under the ceiling each kind of lamp's light is */
const DROP: Partial<Record<LampKind, number>> = { chandelier: 0.7, highbay: 0.9, ring: 0.6, lantern: 0.65, globe: 0.6, cluster: 0.6, fan: 0.5 };
const WHITE = mat("#efece4", Layer.Stucco);
const pick = <T>(r: () => number, l: readonly T[]): T => l[Math.floor(r() * l.length) % l.length]!;

/** panels below a rail, papered or plain above */
export const panels = (h: Home): { m: Mat; h: number } => ({ m: { ...(h.who === "scholar" || h.who === "hotel" ? h.pal.wood : mat("#efebe0", Layer.Plain, 0.25)), layer: Layer.Plain, pat: Pat.Wainscot }, h: h.who === "scholar" ? 1.2 : 0.92 });

/** a room being furnished, and what everything in it goes by */
export interface Fit {
  f: Furnisher; out: Furnished; p: Plan; st: Storey; room: Room; home: Home; P: Palette; r: () => number; r2: () => number; lite: boolean;
  /** its floor, m²; its two sides; the way its long one runs */
  A: number; long: number; short: number; longYaw: number;
  /** how far a wall is from the doors; how much of it's bare */
  away(q: Face): number; bare(q: Face): number;
  /** how much a wall's the one you see as you come in */
  facing(q: Face): number;
}
/** rooms that aren't a home's: whose taste they're done to */
const TASTE: Partial<Record<Room["kind"], readonly Home["who"][]>> = {
  lobby: ["hotel", "oldflat", "coast", "modern", "salon", "green", "plain", "scholar"], reception: ["hotel", "modern", "plain", "green", "coast", "salon", "scholar"],
  open: ["modern", "plain", "student", "coast", "green", "hotel", "scholar"], meeting: ["hotel", "modern", "scholar", "green", "plain", "coast"], pantry: ["student", "modern", "green", "coast", "family", "plain"],
  clinic: ["coast", "green", "plain", "modern", "family"], classroom: ["family", "student", "coast", "green", "plain"], schoolhall: ["coast", "family", "green", "plain"], teachers: ["plain", "scholar", "student", "green"], prayer: ["heritage", "plain", "salon", "scholar"],
};
const ART = [PIC.calligraphy, PIC.desert, PIC.tower, PIC.sea, PIC.dallah, PIC.map, PIC.dhow, PIC.palms, PIC.falcon, PIC.stars, PIC.door, PIC.peaks] as const;
/** a print of one of them: as it is, or in sepia, or in blues (one in three) */
const PRINT = [Pat.None, Pat.Sand, Pat.None, Pat.None, Pat.Teal, Pat.None, Pat.Sand, Pat.None, Pat.Blue] as const;

/** what's in a room */
export function furnish(p: Plan, st: Storey, room: Room, shape: Shape, home: Home, lite: boolean, plainly = false): Furnished {
  const own = room.kind === "shop" ? shopTaste(room.shop?.type ?? "baqala") : TASTE[room.kind], n0 = p.nth + st.s * 3 + (room.shop?.bay ?? 0) * 2;
  if (own) home = homeOf((room.shop?.seed ?? p.b.seed) * 5 + st.s * 131 + n0 * 17 + 3, own[(n0 + (room.shop ? room.shop.seed : p.seed) % 2) % own.length]!);
  // (the room its evenings are held in is done up for them)
  const keeper = room.kind === "majlis" && st.s === 0 ? keeperOf(keepsOf(p)) : null; if (keeper) home = gatherHome(keeper);
  const P = home.pal;
  if (room.shop) {
    // (a black sign's colour on a whole wall reads as no wall at all: a dark grey of its hue)
    const m = mat(boardFor(room.shop.type, room.shop.board).col, Layer.Plain, 0.35), up = Math.max(0, 16 - (0.3 * m.c[0]! + 0.59 * m.c[1]! + 0.11 * m.c[2]!));
    P.accent = { ...m, c: m.c.map(v => Math.min(255, Math.round(v + up))) as typeof m.c };
  }
  // (what's chosen for looks alone, thrown apart)
  const r = rng(room.seed), r2 = rng(room.seed * 7 + 3), f = new Furnisher(shape, st.y, st.ceil, r, P, lite), A = shape.area, homely = p.kind === "villa" || p.kind === "farm" || p.kind === "diwaniya" || (p.kind === "apartment" && room.unit !== 0);
  const out: Furnished = { home, placed: f.placed, lamps: f.lamps, floor: home.floor, wall: home.wall, dado: null, ceil: home.ceil, skirting: P.white, extras: f.extras, cove: false, high: f.high };
  const away = (q: Face): number => { const c: P2 = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]; return Math.min(...f.grid.anchors.map(a => Math.hypot(a[0] - c[0], a[1] - c[1])), 9); };
  const bare = (q: Face): number => q.len - q.windows.reduce((s, w) => s + (w.t1 - w.t0), 0) * 0.7 - q.doors.reduce((s, d) => s + d.t1 - d.t0, 0);
  const longYaw = f.b.x1 - f.b.x0 > f.b.z1 - f.b.z0 ? 0 : Math.PI / 2, long = Math.max(f.b.x1 - f.b.x0, f.b.z1 - f.b.z0), short = Math.min(f.b.x1 - f.b.x0, f.b.z1 - f.b.z0);
  const door = f.grid.anchors[0] ?? f.mid, dx = f.mid[0] - door[0], dz = f.mid[1] - door[1], dq = Math.hypot(dx, dz) || 1, facing = (q: Face): number => -(q.nx * dx + q.nz * dz) / dq;
  const F: Fit = { f, out, p, st, room, home, P, r, r2, lite, A, long, short, longYaw, away, bare, facing };
  const dark = st.windows.every(w => w.room !== room.id), who = home.who, hang = (n: number, k = 0): void => f.hang(home.hang, n, room.seed % 7 + k, ART);
  // (a room that turns out not to be what it was meant for: done again as something else)
  const instead = (kind: Room["kind"]): Furnished => { room.kind = kind; return furnish(p, st, room, shape, home, lite); };

  switch (room.kind) {
    case "majlis": if (keeper) gathering(F, keeper, plainly); else majlis(F); break;
    case "living": case "family": case "landing": living(F); break;
    case "dining": {
      const great = A > 30 && long > 8 && short > 3.4, ring = !great && (home.round || home.seed % 3 === 0) && short > 3, seats = great ? 12 : A > 18 && long > 4.6 ? 8 : A > 10 && long > 3.8 ? 6 : 4;
      const tb = great ? I.table(P, 3.8, 1.1, 12) : ring ? X.roundTable(P, seats > 6 ? 6 : seats) : seats === 8 ? I.table(P, 2.2, 1.0, 8) : seats === 6 ? I.table(P, 1.6, 0.95, 6) : I.table(P, 1.1, 0.8, 4);
      f.centre(tb, longYaw) || f.centre(tb, longYaw + Math.PI / 2) || f.centre(I.table(P, 0.8, 0.8, 2), longYaw);
      f.wall(home.books > 1 ? I.bookcase(P, 1.5) : I.cabinet(P, 1.6), q => bare(q) + away(q) + facing(q) * 2);
      if (home.plants) f.corner(home.plants > 1 ? X.broad(home.seed, 1.4) : I.plant(r, 1.1));
      if (home.panelled) out.dado = panels(home);
      if (A > 12) { out.wall = home.seed % 3 ? home.paper : home.wall2; out.border = stony(home.floor) ? { m: home.band, in: 0.35 } : undefined; if (r2() < 0.75) f.rug(f.mid[0], f.mid[1], great ? 5.4 : seats === 8 ? 3.6 : 3.0, 2.4, longYaw, home.rug, ring); if (who !== "modern") f.wall(I.console_(P), q => bare(q)); }
      // (what's left of a long one: somewhere to sit after)
      if (great && long > 12) for (const e of [-1, 1]) { const t = e * (long / 2 - 3.4); f.group(f.mid[0] + Math.cos(longYaw) * t, f.mid[1] - Math.sin(longYaw) * t, longYaw + Math.PI / 2, who === "salon", home.rug); }
      f.cooled(great ? 2 : 1); f.curtains(P.curtain); hang(great ? 5 : 2); f.sconces(2); f.light(A > 9 && home.lamp !== "fan" ? home.lamp : home.lamp2, great ? 4.5 : 9, great ? 1.4 : 1.8); overhead(F, home.best);
      break;
    }
    case "hall": case "entry": case "corridor": case "passage": {
      if (room.kind === "corridor" && room.unit === 0 && (p.core?.cross || p.kind === "school")) { corridorOf(F); break; }
      if (room.kind === "hall" && A > 10) {
        // what stands across from the front door: a console and its glass, a chest, plants, a bench
        const show = [() => f.wall(I.console_(P), q => facing(q) * 3 + bare(q)), () => f.wall(who === "heritage" ? X.chest(P) : I.cabinet(P, 1.3), q => facing(q) * 3 + bare(q)), () => f.wall(home.plants ? X.plantStand(P) : I.console_(P), q => facing(q) * 3 + bare(q)), () => f.wall(I.bench(P, 1.5), q => facing(q) * 3 + bare(q)),
          () => f.wall(X.tallMirror(P), q => facing(q) * 3 + bare(q)), () => f.wall(home.books ? I.bookcase(P, 1.2, 1.6) : I.cabinet(P, 1.1, 1.2), q => facing(q) * 3 + bare(q)), () => f.wall(X.records(P), q => facing(q) * 3 + bare(q)), () => f.wall(I.sideTable(P), q => facing(q) * 3 + bare(q))][home.seed % 8]!;
        show(); f.wall(I.shoeRack(P), q => -away(q)); f.corner(home.seed % 2 ? X.broad(home.seed, 1.5) : I.plant(r, 1.3)); if (A > 16) { f.wall(I.bench(P, 1.3), q => bare(q) + r2()); f.corner(X.broad(home.seed + 1, 1.3)); } if (who === "family" && home.seed % 3) f.wall(home.seed % 3 === 1 ? X.toys(home.seed) : X.playTable(home.seed), q => away(q));
        hang(4); out.border = short > 2.2 && stony(home.floor) ? { m: home.band, in: 0.3 } : undefined; f.sconces(2); if (home.panelled) out.dado = panels(home);
        else if (home.dress === 2) out.dado = { m: home.accent, h: 1.15 };
        else { const q = f.best(e => bare(e) + facing(e) * (home.dress === 1 ? -2 : 1)); if (home.dress === 3) out.wall = home.paper; if (q) out.accent = { f: q, m: home.dress === 4 ? home.paper : home.accent }; }
        // (a runner down it, a square one before the stairs, a round one, or the bare floor)
        if (short > 1.9 && long > 3.4 && home.seed % 5) { const run = home.seed % 5 < 3; f.rug(f.mid[0], f.mid[1], run ? Math.min(long - 1.6, 3.6) : Math.min(short - 0.9, 2), run ? Math.min(1.3, short - 1) : Math.min(short - 0.9, 2), longYaw, home.seed % 5 === 2 ? home.rug : home.rugs, home.round || home.seed % 5 === 4); }
        f.light(home.lamp, 3.6, 1.2, dark); overhead(F, home.best);
        break;
      }
      if (room.kind === "entry") { if (who === "labourers") f.wall(X.locker(2, "#7d8a92"), () => r()); else f.wall(I.shoeRack(P, 0.9), () => r()); hang(1); }
      else if (room.kind !== "passage") hang(1);
      f.light(home.lamp2 === "fan" ? "disc" : home.lamp2, 3.4, room.kind === "passage" ? 0.9 : 1.1, dark);
      break;
    }
    case "kitchen": {
      out.floor = home.hard; out.wall = home.wall2; if (who !== "modern" && who !== "hotel") out.dado = { m: home.tile, h: 1.45 };
      const w = Math.min(3.8, Math.max(1.8, long - 0.9));
      let got = null as { f: Face; t: number } | null;
      for (const q of [w, w * 0.8, 1.8, 1.4]) { got = f.wall(I.kitchen(P, q, r), (e, t) => bare(e) * 2 - Math.abs(t - e.len / 2) + facing(e) * (home.seed % 2 ? 1.5 : 0)); if (got) break; }
      f.wall(I.fridge(P.kit !== 1), (e, t) => (got && e === got.f ? 6 : 0) - Math.abs(t - (got?.t ?? 0)) * 0.5 + r());
      // (a second run round the corner; a block to stand at; a table; a round one)
      if (A > 11) { if (home.seed % 3 === 0 && got) f.wall(I.cabinet(P, 1.6), e => (e === got!.f ? -9 : bare(e))); (P.kit === 0 || P.kit === 2) && short > 3.1 ? f.centre(X.island(P, Math.min(2.2, long - 2.6)), longYaw) || f.centre(I.table(P, 1.1, 0.75, 4), longYaw) : f.centre(home.round ? X.roundTable(P, 4) : I.table(P, 1.1, 0.75, 4, home.seed % 2 ? P.stone : P.wood), longYaw); }
      if (A > 8) f.wall(I.washer(), () => r());
      if (A > 13) f.wall(home.books ? I.cabinet(P, 1.2, 2.1) : I.bookcase(P, 1.0, 1.9, Layer.Cans), q => bare(q)); if (home.plants > 1) f.corner(X.broad(home.seed, 1.2)); f.time(); if (who === "family" || who === "green") hang(1); f.curtains(P.curtain);
      f.light(who === "labourers" || who === "oldflat" ? "tube" : home.seed % 3 ? "panel" : home.lamp2, 3.2, 1.4, dark);
      break;
    }
    case "bath": {
      out.floor = home.wet; out.dado = { m: home.tile, h: Math.min(home.tiled, st.ceil - 0.3) }; out.wall = home.wall2; out.skirting = null;
      // (no room for a toilet: it's somewhere to keep the mops)
      if (!f.wall(I.toilet(), q => away(q) + r(), 0.15)) return instead("store");
      const by = r();
      for (const w of [short > 1.7 ? 0.9 : 0.6, 0.6, 0.45]) if (f.wall(I.basin(P, w), (q, t) => facing(q) - away(q) * 0.2 - Math.abs(t - q.len / 2) * 0.2 + by)) break;
      const tub = home.seed % 3 !== 1 && who !== "labourers"; if (A > 5.5 && tub) f.wall(I.bath(), q => away(q)) || f.corner(I.shower()); else f.corner(I.shower());
      { const q = f.placed.find(e => e.item.spots?.[0]?.kind === "tap"); if (q && A > 3.6) f.rug(q.x + Math.sin(q.yaw) * 0.95, q.z + Math.cos(q.yaw) * 0.95, 0.75, 0.48, q.yaw, { ...P.pillow, pat: Pat.None }); }
      if (A > 6 && home.plants > 1) f.corner(X.broad(home.seed, 0.9)); if (who === "labourers") f.hang(["hangers"], 1, 0, ART);
      f.light(who === "modern" || who === "hotel" ? "spots" : "disc", 3, 1.2, dark);
      break;
    }
    case "bedroom": case "master": case "maid": if (!bedroom(F)) return instead(A > 6 && room.kind !== "maid" ? "study" : "store"); break;
    case "dressing": out.floor = home.soft; out.wall = home.wall2; for (const q of [...shape.faces].sort((a, b) => b.len - a.len).slice(0, short > 2.5 ? 2 : 1)) f.run(q, 0.62, 1, 2.4, 2.2, w => I.wardrobe(P, w, r)); if (!f.placed.length && !f.wall(I.wardrobe(P, 1, r), q => bare(q)) && !f.wall(I.console_(P), q => bare(q))) f.corner(I.plant(r)); if (A > 5) f.corner(X.tallMirror(P)); f.light(home.lamp2, 3, 1.1, dark); break;
    case "study": {
      out.floor = home.soft; out.wall = home.seed % 2 ? home.wall2 : home.paper;
      const seen = f.wall(home.books > 1 || home.seed % 2 ? I.bookcase(P, 1.6) : I.cabinet(P, 1.6), q => bare(q) + facing(q) * 3);
      if (home.seed % 3 === 0 && A > 11) { const d = I.desk(P, 1.5); f.centre({ ...d }, longYaw) || f.wall(d, q => away(q)); } else f.wall(who === "bachelor" || who === "student" ? X.gaming() : I.desk(P, 1.5), q => away(q));
      if (seen) out.accent = { f: seen.f, m: home.accent };
      f.wall(I.bookcase(P, 1.0), q => bare(q) + r()); if (A > 12) f.wall(I.sofa(P, 2, r), () => r()); if (who === "scholar" || A > 16) f.corner(I.armchair(P)); if (who === "bachelor") f.wall(X.weights(), () => r()); if (who === "family") f.wall(X.playTable(home.seed), () => r()); f.corner(home.plants > 1 ? X.broad(home.seed, 1.4) : I.plant(r)); f.corner(I.floorLamp());
      if (A > 9) f.rug(f.mid[0], f.mid[1], 2.2, 1.5, longYaw, home.rugs, home.round); f.cooled(); f.curtains(P.curtain); hang(2, 1); f.light(home.lamp2, 3.8, 1.5); overhead(F, home.rest);
      break;
    }
    case "laundry": out.floor = home.wet; out.dado = { m: home.tile, h: 1.2 }; for (let k = 0; k < 2; k++) f.wall(I.washer(), (_, t) => -t); if (A > 5) f.wall(I.ironing(P), () => r()); f.wall(I.cabinet(P, 1.1, 1.9), q => bare(q)); if (A > 7) f.wall(I.bookcase(P, 0.9, 1.8, Layer.Cans), q => bare(q)); f.hang(["hangers", "shelf"], 2, home.seed, ART); f.light("disc", 3.4, 1.2, dark); break;
    case "store": case "stock": out.floor = mat("#bdb8ae", Layer.Concrete, 0.1); out.wall = WHITE; for (const q of [...shape.faces].sort((a, b) => b.len - a.len).slice(0, short > 2.3 ? 2 : 1)) f.run(q, 0.45, 0.9, 2.2, 2, w => I.wallShelf(room.kind === "stock" ? Layer.Groceries : pick(r, [Layer.Groceries, Layer.Books, Layer.Cans]), w, 2.0, r, mat("#8d9296", Layer.Plain, 0.3))); f.wall(I.boxes(r, Math.min(1.4, short * 0.6)), () => r()); f.light("bulb", 4, 1.0, true); break;
    case "stairs": out.floor = p.kind === "villa" || p.kind === "farm" ? home.floor : mat(["#cfc7b8", "#b9b2a6", "#d9cdb8", "#a9a49b"][p.nth % 4]!, Layer.Marble, 0.6); if (p.core?.cross) { const c = common(p); out.wall = c.wall; } f.light("disc", 9, 1.2, dark && st.s < p.levels); break;
    case "lobby": lobbyOf(F); break;
    case "reception": receptionOf(F); break;
    case "clinic": clinicOf(F); break;
    case "open": case "meeting": case "pantry": case "teachers": officeOf(F); break;
    case "classroom": case "schoolhall": classOf(F); break;
    case "warehouse": case "garage": shedOf(F); break;
    case "vestibule": { const m = mosqueOf(p); out.wall = m.wall; out.floor = m.stone; out.dado = { m: m.tile, h: 1.6 }; for (const q of shape.faces) f.run(q, 0.36, 0.9, 2.2, 0.9, w => I.shoeRack(P, w)); clock(f, out, (q, t) => away(q) - Math.abs(t - q.len / 2) * 0.1); f.light(m.lamp === "ring" ? "disc" : "lantern", 3, 1.2, true); break; }
    case "ablution": { const m = mosqueOf(p); out.floor = m.wet; out.dado = { m: m.tile, h: 2.2 }; out.wall = WHITE; out.skirting = null; const q = f.best(bare); if (q) f.run(q, 1.18, 1.6, 6.4, 1.1, w => I.taps(Math.max(2, Math.floor(w / 0.8)))); f.light("panel", 3, 1.2, true); break; }
    case "prayer": prayer(f, p, out, P); break;
    case "shop": shop(F); break;
    default: f.light("disc", 4, 1.1, true);
  }
  if (homely && !out.cove && home.rest !== Ceil.Plain && !["bath", "kitchen", "store", "laundry", "stairs", "passage"].includes(room.kind)) out.crown = true;
  if (!lite && !["warehouse", "garage", "prayer", "stairs", "store", "stock"].includes(room.kind)) f.switches();
  return out;
}

/** a floor of stone, that a darker band can be let into */
export const stony = (m: Mat): boolean => m.layer === Layer.Marble || m.pat === Pat.Slab || m.pat === Pat.Cabochon || m.pat === Pat.Terrazzo;

/** a room's ceiling, once its lamps are up: a cove, beams, boards of timber, a plaster rose */
export function overhead(F: Fit, kind: Ceil): void {
  const { f, out, P, A, short, home } = F; out.over = kind;
  if (kind === Ceil.Cove && short > 2.4) { out.cove = true; if (A > 14) f.downlights(1.9); }
  else if (kind === Ceil.Beams) f.beams({ ...P.wood });
  else if (kind === Ceil.Slats) { out.ceil = { ...P.wood, pat: Pat.Slats }; if (A > 14) f.downlights(2.1); }
  else if (kind === Ceil.Rose) { f.rose(mat("#f6f1e4", Layer.Stucco), P.trim); out.crown = true; }
  else if (kind === Ceil.Crown) out.crown = true;
  else if (A > 20 && home.lamp2 === "spots") f.downlights(2.2);
}

/** where the men of the house, or of the street, sit: low seats down the walls; or a salon's gilt; or what this home has */
function majlis(F: Fit): void {
  const { f, out, room, home, P, r, lite, A, short, long, longYaw, away, facing } = F, sh = f.shape, who = home.who;
  const gilt = who === "salon" || who === "bride" || who === "plain" && home.seed % 2 > 0, low = !gilt && !["modern", "hotel", "scholar", "bachelor", "coast"].includes(who), sadu = who === "heritage" || low && home.seed % 3 === 0;
  out.border = A > 12 && stony(home.floor) ? { m: home.band, in: 0.62 } : undefined; out.wall = gilt || who === "scholar" ? home.paper : home.wall; if (home.panelled) out.dado = panels(home);
  const faces = [...sh.faces].filter(q => q.kind !== "open").sort((a, b) => (away(b) + b.len * 0.5) - (away(a) + a.len * 0.5));
  // the hearth, the television or the best picture where you look as you come in
  let shown: { f: Face; t: number } | null = null;
  if (who === "heritage" && A > 14) shown = f.wall(X.hearth(P), (q, t) => facing(q) * 4 - q.windows.length * 2 - Math.abs(t - q.len / 2));
  else if (A > 18 && !gilt && home.seed % 4) shown = f.wall(I.tv(P, Math.min(2.1, short - 1.6), true), (q, t) => facing(q) * 4 - q.windows.length * 3 - Math.abs(t - q.len / 2) - q.doors.length * 2);
  if (shown && !out.dado) out.accent = { f: shown.f, m: home.accent };
  const block = !low && !gilt, runs = block && home.seed % 2 ? 2 : 9; let k = 0;
  for (const q of faces) { if (k >= runs) break; k += low ? f.run(q, 0.84, 0.9, 3.6, 0.6, w => I.jalsa(P, w, sadu)) && 1 : f.run(q, P.sofa === 4 ? 1.04 : 0.94, 1.5, gilt ? 2.6 : 3.2, 0.6, w => I.sofa(P, Math.max(1, Math.floor((w - 0.5) / 0.72)), r, gilt)) && 1; }
  if (runs === 2) for (const s of [-1, 1]) f.put(I.armchair(P), f.mid[0] + Math.cos(longYaw) * s * 1.6, f.mid[1] - Math.sin(longYaw) * s * 1.6, longYaw - s * Math.PI / 2, 0.1);
  // carpets down the room, tables on them; water and tissues in reach of the seats
  const L = long - 2.3, rd = Math.min(short - 2.3, 3.4), nr = Math.max(1, Math.round(L / 5.6)), rw = Math.min(L / nr - 0.25, 5.5), c = Math.cos(longYaw), s = -Math.sin(longYaw);
  if (rw > 1.2 && rd > 0.9) for (let q = 0; q < nr; q++) { const t = (q - (nr - 1) / 2) * (L / nr), x = f.mid[0] + c * t, z = f.mid[1] + s * t; if (inside(x, z, sh.pts)) f.rug(x, z, rw, rd, longYaw, sadu ? Layer.Sadu : home.rug); }
  const n = Math.max(1, Math.min(lite ? 3 : 6, Math.floor(L / (home.seed % 2 ? 1.9 : 2.7))));
  if (short > 3.3) for (let q = 0; q < n; q++) { const t = (q - (n - 1) / 2) * (L / n); f.centre(I.coffeeTable(P, 1.0, 0.6), longYaw, [f.mid[0] + c * t, f.mid[1] + s * t]); }
  if (short > 3.6) { let left = lite ? 2 : 5; for (const q of [...f.placed]) if (left > 0 && q.item.w > 2 && q.item.d < 1.05 && q.item.spots?.[0]?.kind === "seat") { const u = q.item.w * 0.27, cy = Math.cos(q.yaw), sy = Math.sin(q.yaw); if (f.put(I.teaTable(P), q.x + u * cy + (q.item.d + 0.12) * sy, q.z - u * sy + (q.item.d + 0.12) * cy, q.yaw)) left--; } }
  if (who === "heritage" && A > 20) f.wall(X.chest(P), q => q.len - q.doors.length); if (who === "scholar") for (let q = 0; q < 2; q++) f.wall(I.bookcase(P, 1.4), e => e.len);
  f.corner(home.plants > 1 || home.seed % 2 ? X.broad(home.seed, 1.5) : I.plant(r, 1.5)); f.corner(I.floorLamp());
  f.cooled(A > 30 ? 2 : 1); f.curtains(gilt ? { ...P.silk, layer: Layer.Curtain } : P.curtain); f.hang(home.hang, gilt ? 3 : 4, room.seed % 7, ART); f.sconces(A > 22 ? 4 : 2); f.light(home.lamp === "fan" && A < 14 ? "disc" : home.lamp, 4.4, 1.6); overhead(F, home.best);
}

/** where the home lives: its seats set out its own way, the television or something else to look at, and whatever its people keep about them */
function living(F: Fit): void {
  const { f, out, room, home, P, r, r2, lite, A, short, long, longYaw, away, bare, facing } = F, who = home.who, sh = f.shape, landing = room.kind === "landing";
  if (landing && short < 2.6) { f.wall(home.plants > 1 ? X.plantStand(P) : I.console_(P), q => q.len); f.light(home.lamp2, 3.6, 1.1); f.hang(home.hang, 2, room.seed % 7, ART); f.sconces(2); return; }
  out.border = A > 16 && stony(home.floor) && home.seed % 2 ? { m: home.band, in: 0.35 } : undefined; if (home.panelled) out.dado = panels(home);
  if (["oldflat", "salon", "bride"].includes(who) && home.seed % 3) out.wall = home.paper; else if (room.kind !== "living") out.wall = home.wall2;
  const seatsFor = (len: number, most = 4): number => Math.max(2, Math.min(most, Math.floor((len - 0.7) / 0.72))), sat = (): boolean => f.placed.some(q => q.item.spots?.[0]?.kind === "seat");
  let fx: P2 = f.mid, fy = longYaw, shown: { f: Face; t: number } | null = null;
  const set = (like: (q: Face, t: number) => number): void => { shown = f.wall(I.tv(P, Math.min(2.1, Math.max(1.3, short * 0.5)), !out.dado && home.seed % 3 > 0), like); };
  const rug = (x: number, z: number, w: number, d: number, yaw: number): void => f.rug(x, z, w, d, yaw, home.rug, home.round);
  const at = (q: Face, t: number, o: number): P2 => [q.a[0] + q.ux * t + q.nx * o, q.a[1] + q.uz * t + q.nz * o];

  const ways: Record<Setting, () => boolean> = {
    // a sofa along the best wall, the television across from it, chairs between
    facing: () => {
      const back = f.best(q => (q.len >= 2.4 ? 0 : -50) + bare(q) * 0.6 + away(q));
      if (!back) return false;
      const sf = I.sofa(P, seatsFor(Math.min(back.len, 4)), r), yaw = Math.atan2(back.nx, back.nz);
      let t = -1;
      for (const o of [0, 0.3, -0.3, 0.7, -0.7, 1.2, -1.2, 2, -2]) if (f.on(sf, back, back.len / 2 + o, 0.05)) { t = back.len / 2 + o; break; }
      if (t < 0) return false;
      const c = at(back, t, 0); fx = at(back, t, 1.75); fy = yaw;
      if (short > 3.2) { rug(...at(back, t, 1.8), 2.6, 1.9, yaw); f.put(I.coffeeTable(P), ...at(back, t, 1.45), yaw); }
      for (const s of [-1, 1]) f.on(I.sideTable(P, s > 0 || home.seed % 2 > 0), back, t + s * (sf.w / 2 + 0.28), 0.1);
      set((q, u) => { const [px, pz] = at(q, u, 0), side = Math.abs((px - c[0]) * back.ux + (pz - c[1]) * back.uz); return q.nx * back.nx + q.nz * back.nz < -0.7 ? 10 - side * 2 : -200; });
      if (short > 3.4) for (const s of home.seed % 3 === 1 ? [1] : [-1, 1]) f.put(I.armchair(P), c[0] + back.ux * s * (sf.w / 2 + 0.55) + back.nx * 2.3, c[1] + back.uz * s * (sf.w / 2 + 0.55) + back.nz * 2.3, yaw + Math.PI + s * 0.5 * Math.PI + (s > 0 ? 0.35 : -0.35));
      return true;
    },
    // two sofas in a corner, end to end
    corner: () => {
      const N = sh.faces.length, pairs: { e: Face; q: Face; end: boolean; s: number }[] = [];
      sh.faces.forEach((e, i) => { for (const end of [true, false]) { const q = sh.faces[(i + (end ? 1 : N - 1)) % N]!, g = end ? Math.hypot(e.b[0] - q.a[0], e.b[1] - q.a[1]) : Math.hypot(e.a[0] - q.b[0], e.a[1] - q.b[1]); if (e.kind !== "open" && q.kind !== "open" && g < 0.12 && Math.abs(e.nx * q.nx + e.nz * q.nz) < 0.2 && e.len > 2.9 && q.len > 1.9) pairs.push({ e, q, end, s: away(e) + away(q) + bare(e) * 0.4 }); } });
      pairs.sort((a, b) => b.s - a.s);
      for (const { e, q, end } of pairs) {
        const D = P.sofa === 4 ? 1.02 : 0.92, s1 = I.sofa(P, seatsFor(e.len - D - 0.1, 3), r), s2 = I.sofa(P, 2, r), t1 = end ? e.len - D - 0.1 - s1.w / 2 : D + 0.1 + s1.w / 2, t2 = end ? s2.w / 2 + 0.05 : q.len - s2.w / 2 - 0.05;
        if (!f.on(s1, e, t1, 0.05)) continue;
        f.on(s2, q, t2, 0.05); const c = at(e, end ? e.len - 1.95 : 1.95, 1.75); fx = c; fy = Math.atan2(e.nx, e.nz);
        rug(c[0], c[1], 2.5, 1.9, fy); f.put(I.coffeeTable(P), ...at(e, end ? e.len - 1.95 : 1.95, 1.4), fy);
        set((w, u) => { const [px, pz] = at(w, u, 0); return (w.nx * e.nx + w.nz * e.nz < -0.7 ? 6 : w.nx * q.nx + w.nz * q.nz < -0.7 ? 5 : -200) - Math.hypot(px - c[0], pz - c[1]) * 0.6; });
        if (home.seed % 2) f.put(I.armchair(P), c[0] + e.ux * (end ? -1.7 : 1.7), c[1] + e.uz * (end ? -1.7 : 1.7), Math.atan2(q.nx, q.nz) + Math.PI + (end ? -0.3 : 0.3)); f.on(I.floorLamp(), e, end ? t1 - s1.w / 2 - 0.3 : t1 + s1.w / 2 + 0.3, 0.08);
        return true;
      }
      return false;
    },
    // two sofas looking at each other across a table
    across: () => { if (!f.group(f.mid[0], f.mid[1], longYaw, who === "salon" || who === "bride" && home.seed % 2 > 0, home.rug, home.round)) return false; if (home.seed % 3) set((q, t) => facing(q) * 4 + bare(q) * 0.4 - Math.abs(t - q.len / 2)); else shown = f.wall(home.books > 1 ? I.bookcase(P, 1.8) : I.cabinet(P, 1.8), (q, t) => facing(q) * 4 - Math.abs(t - q.len / 2)); return true; },
    // seats down three walls, the middle left clear
    round: () => {
      const l = [...sh.faces].filter(q => q.kind !== "open" && q.kind !== "end").sort((a, b) => away(b) + b.len * 0.4 - away(a) - a.len * 0.4); let n = 0;
      set((q, t) => (q === l[0] ? -200 : 0) - q.windows.length * 3 - away(q) * 0.3 - Math.abs(t - q.len / 2));
      for (const q of l) if (n < 3) n += f.run(q, P.sofa === 4 ? 1.04 : 0.94, 1.5, 2.9, 0.6, w => I.sofa(P, Math.max(1, Math.floor((w - 0.5) / 0.72)), r)) ? 1 : 0;
      if (!n) return false;
      rug(f.mid[0], f.mid[1], Math.min(long - 2.4, 3.2), Math.min(short - 2.1, 2.1), longYaw); f.centre(I.coffeeTable(P), longYaw); return true;
    },
    // cushions on the floor along two walls, a low table
    floor: () => {
      const l = [...sh.faces].filter(q => q.kind !== "open" && q.kind !== "end").sort((a, b) => away(b) + bare(b) * 0.4 - away(a) - bare(a) * 0.4); let n = 0;
      set((q, t) => (q === l[0] ? -200 : 0) + facing(q) * 2 - q.windows.length * 3 - Math.abs(t - q.len / 2));
      for (const q of l) if (n < 2) n += f.run(q, 0.84, 1.4, 3.4, 0.6, w => I.jalsa(P, w, who === "heritage")) ? 1 : 0;
      if (!n) return false;
      rug(f.mid[0], f.mid[1], Math.min(long - 1.9, 3.4), Math.min(short - 1.7, 2.3), longYaw); f.centre(I.coffeeTable(P, 0.8, 0.55), longYaw); return true;
    },
    // easy chairs in a ring, a sofa against the wall behind
    chairs: () => {
      const n = A > 18 ? 4 : 3, c = f.mid, put: boolean[] = []; fx = c;
      rug(c[0], c[1], 2.6, 2.2, longYaw); f.centre(I.coffeeTable(P, 0.9, 0.6), longYaw);
      for (let k = 0; k < n; k++) { const a = longYaw + k * Math.PI * 2 / n + 0.5; put.push(f.put(I.armchair(P), c[0] + Math.sin(a) * 1.95, c[1] + Math.cos(a) * 1.95, a + Math.PI, 0.05)); }
      f.wall(I.sofa(P, 3, r), q => bare(q) + away(q)); shown = f.wall(home.books ? I.bookcase(P, 1.6) : I.cabinet(P, 1.6), (q, t) => facing(q) * 3 + bare(q) * 0.5 - Math.abs(t - q.len / 2) * 0.5); if (A > 20) set(q => bare(q)); return sat();
    },
    // the sofa out in the room with its back to the way in, a long low cupboard behind it
    island: () => {
      const w = f.best(q => (q.len > 2.6 ? 0 : -50) + facing(q) * 4 + bare(q) * 0.6 - q.windows.length * 2);
      if (!w) return false;
      const yaw = Math.atan2(-w.nx, -w.nz);
      for (const D of [4.3, 3.8, 3.4]) { const sf = I.sofa(P, seatsFor(w.len - 1.6, 4), r); if (!f.put(sf, ...at(w, w.len / 2, D), yaw, 0.02)) continue; set((q, t) => (q === w ? 9 : -200) - Math.abs(t - q.len / 2) * 2); fx = at(w, w.len / 2, D - 1.6); fy = yaw; rug(...at(w, w.len / 2, D - 1.75), 2.8, 2.1, yaw); f.put(I.coffeeTable(P, 1.2, 0.65), ...at(w, w.len / 2, D - 1.4), yaw); f.put(I.cabinet(P, Math.min(1.8, sf.w - 0.3), 0.7), ...at(w, w.len / 2, D + 0.03), yaw + Math.PI); for (const s of [-1, 1]) f.put(I.armchair(P), ...at(w, w.len / 2 + s * (sf.w / 2 + 0.55), D - 1.7), yaw + s * (Math.PI / 2 - 0.2)); return true; }
      return false;
    },
  };
  const fits: Record<Setting, boolean> = { facing: true, corner: short > 3.1 && A > 11, across: short > 4.4 && A > 20, round: short > 3.3 && A > 13, floor: short > 2.7, chairs: short > 3.9 && A > 15, island: short > 4.5 && A > 21 };
  const l = home.settings.filter(q => fits[q]), way = l.length ? l[(home.seed + (room.kind === "family" ? 1 : 0) + F.st.s) % l.length]! : "facing";
  if (!ways[way]() || !sat()) ways.facing();
  const S = shown as { f: Face; t: number } | null, seen = S?.f ?? f.best(q => facing(q) * 3 + bare(q) * 0.3);
  if (seen && !out.dado) out.accent = { f: seen, m: home.accent };

  // (a long room: a second place to sit in the rest of it)
  if (A > 32 && way !== "round") {
    const far = f.wall(I.sofa(P, 3, r), (q, t) => { const [x, z] = at(q, t, 0); return Math.min(9, ...f.placed.map(e => Math.hypot(e.x - x, e.z - z))) + Math.min(0, away(q) - 1.5) * 2; });
    if (far) { const yaw = Math.atan2(far.f.nx, far.f.nz); if (f.put(I.coffeeTable(P), ...at(far.f, far.t, 1.45), yaw)) f.rug(...at(far.f, far.t, 1.75), 2.8, 2.0, yaw, home.rugs); for (const e of [-1, 1]) f.put(I.armchair(P), ...at(far.f, far.t + e * 1.75, 1.5), yaw - e * (Math.PI / 2 + 0.25)); f.on(I.floorLamp(), far.f, far.t + 1.6, 0.06) || f.on(I.floorLamp(), far.f, far.t - 1.6, 0.06); }
    if (A > 60) for (let k = 0; k < (lite ? 1 : 2); k++) { const t = ((k + 0.5) / 2 - 0.5) * (long - 3); f.group(f.mid[0] + Math.cos(longYaw) * t, f.mid[1] - Math.sin(longYaw) * t, longYaw, room.kind !== "family" && who === "salon", home.rugs); }
  }
  // whose it is
  const corner = (n: number): void => { for (let k = 0; k < n; k++) f.corner(k % 2 === home.seed % 2 ? X.broad(home.seed + k, 1.3 + (k % 3) * 0.2) : I.plant(r, 1.2 + (k % 2) * 0.3)); };
  // (what the children have out in the living room: one home's isn't the next's)
  if (who === "family") { const k = home.seed >>> 2; if (k % 4) f.wall(X.toys(home.seed), q => away(q) + r()); if (A > 18 && k % 3 === 0) f.wall(X.tent(home.seed), q => away(q) + r()); if (A > 14 && k % 3 === 1) f.wall(X.playTable(home.seed), () => r()); if (A > 16 && k % 3 === 2) f.wall(X.cot(P), () => r()); }
  if (who === "bachelor") { f.wall(X.records(P), q => bare(q)); if (A > 17) f.wall(X.weights(), () => r()); if (A > 22) f.wall(X.gaming(), q => away(q)); }
  if (who === "student") { f.wall(X.gaming(), q => away(q)); f.wall(X.records(P), () => r()); }
  if (who === "heritage") f.wall(X.chest(P), q => bare(q));
  if (who === "labourers") { f.wall(X.locker(3, "#7d8a92"), q => bare(q)); f.wall(I.fridge(false), () => r()); if (A > 16) f.wall(X.bunk(home.seed), q => away(q)); }
  if (who === "green") f.wall(X.plantStand(P), q => q.windows.length * 2 + r());
  for (let k = 0; k < home.books && A > 14; k++) f.wall(I.bookcase(P, k ? 1.0 : 1.5), q => bare(q) + away(q) * 0.3 + r2());
  if (A > 30 && who !== "modern") f.wall(I.cabinet(P), q => bare(q)); if (A > 42) f.wall(I.console_(P), q => bare(q) + r2() * 3);
  if (A > 18 && short > 3.4 && who !== "labourers") f.put(I.pouffe(P), fx[0] + Math.cos(fy) * 1.25, fx[1] - Math.sin(fy) * 1.25, fy);
  if (A > 13 && who !== "labourers") f.corner(I.floorLamp()); corner(Math.min(A > 40 ? 4 : 2, home.plants + (A > 30 ? 1 : 0)));
  f.cooled(A > 34 ? 2 : 1); f.curtains(P.curtain); f.hang(home.hang, landing ? 2 : A > 40 ? 5 : who === "modern" ? 2 : 3, room.seed % 7, ART); if (out.dado || who === "hotel") f.sconces(2);
  f.light(home.lamp === "chandelier" && A < 16 ? home.lamp2 : home.lamp, home.lamp === "tube" || home.lamp === "track" ? 3.2 : 4.4, 1.6); overhead(F, A > 12 ? home.best : home.rest);
}

/** a room to sleep in, whoever does (false: no bed goes in it) */
function bedroom(F: Fit): boolean {
  const { f, out, room, home, P, r, r2, A, short, away, bare, facing } = F, who = home.who;
  out.floor = home.soft; out.wall = room.seed % 3 ? home.wall2 : home.paper;
  if (who === "labourers" && room.kind !== "maid") {
    // bunks down the walls, a locker each, a line of clothes
    const n = Math.max(1, Math.min(4, Math.floor(A / 4.5))); let got = 0;
    for (let k = 0; k < n; k++) if (f.wall(X.bunk(home.seed + k), (q, t) => away(q) * 0.7 + Math.abs(t - q.len / 2) * 0.5 - q.windows.length)) got++;
    if (got) { f.wall(X.locker(Math.min(4, got * 2), ["#7d8a92", "#8a9a7a", "#6f7f9a"][home.seed % 3]!), q => bare(q)); f.corner(X.locker(1, "#9a8f7a")); if (A > 10) f.centre(I.table(P, 0.8, 0.6, 2), 0); f.rug(f.mid[0], f.mid[1], 1.6, 1.0, F.longYaw, home.rugs); f.cooled(); f.curtains(P.curtain); f.hang(home.hang, 2, room.seed % 7, ART); f.light("tube", 3, 1.6); return true; }
  }
  const best = room.kind === "master" ? 1.8 : room.kind === "maid" ? 0.95 : r() < 0.5 ? 1.4 : 1.0, n = room.kind === "bedroom" && best === 1.0 && A > 14 ? 2 : 1;
  let w = best;
  // (the widest bed there's room for; its head across from the door, or under the window, or in a corner)
  const over = home.seed % 3, like = (q: Face, t: number): number => away(q) * 0.7 + (over === 1 ? facing(q) * 1.5 : 0) + (over === 2 ? q.windows.length * 0.6 : -q.windows.length * 1.5) + (w > 1.2 ? -Math.abs(t - q.len / 2) * 0.6 : Math.abs(t - q.len / 2) * 0.3);
  let bed = f.wall(I.bed(P, w, r), like);
  for (const e of [1.4, 1.0, 0.95]) if (!bed && e < best) { w = e; bed = f.wall(I.bed(P, w, r), like, 0.12); }
  if (!bed) return false;
  if (!room.seed || room.seed % 3) out.accent = { f: bed.f, m: home.accent };
  for (let k = 0; k < n; k++) {
    const b = k === 0 ? bed : f.wall(I.bed(P, w, r), like);
    if (b) { for (const s of [-1, 1]) f.on(I.sideTable(P, s > 0 || w > 1.2), b.f, b.t + s * (w / 2 + 0.27), 0.03); if (w > 1.2 && k === 0) f.rug(b.f.a[0] + b.f.ux * b.t + b.f.nx * 1.75, b.f.a[1] + b.f.uz * b.t + b.f.nz * 1.75, w + 1.3, 1.7, Math.atan2(b.f.nx, b.f.nz), home.rugs, home.round && A > 14); }
  }
  f.wall(I.wardrobe(P, Math.min(2.4, Math.max(1, short - 1.2)), r), q => bare(q) - q.windows.length) || f.wall(I.wardrobe(P, 1, r), q => bare(q));
  // whose room: a child's, a student's, theirs with the baby's cot
  if (room.kind === "bedroom") {
    if (who === "family") { f.wall(X.toys(room.seed), () => r()); f.wall(room.seed % 2 ? X.playTable(room.seed) : X.tent(room.seed), () => r()); f.rug(f.mid[0], f.mid[1], 1.5, 1.5, 0, { ...P.pillow, pat: room.seed % 2 ? Pat.Stripe : Pat.None }, true); }
    else if (who === "student" || who === "bachelor") f.wall(X.gaming(), q => away(q) + r());
    else if (A > 10) f.wall(I.desk(P, 1.2), q => away(q) + r());
    if (home.books > 1) f.wall(I.bookcase(P, 1.0), q => bare(q));
  }
  if (room.kind === "master") {
    if (who === "family" || who === "bride" && home.seed % 2) f.wall(X.cot(P), q => away(q)); if (who === "bachelor" && A > 16) f.wall(X.weights(), () => r());
    if (A > 14) f.corner(home.seed % 2 ? X.tallMirror(P) : I.armchair(P)); if (A > 18) f.wall(I.console_(P), () => r());
    if (A > 20) { f.corner(I.armchair(P)); f.wall(I.tv(P, 1.5), q => (q.nx * bed!.f.nx + q.nz * bed!.f.nz < -0.7 ? 5 : 0) + r()); f.corner(X.broad(home.seed, 1.4)); if (A > 30) { f.corner(I.floorLamp()); f.wall(I.sofa(P, 2, r2), q => bare(q)); } }
  }
  if (who === "heritage") f.wall(X.chest(P), q => bare(q)); if (home.plants > 1) f.corner(X.broad(home.seed + 1, 1.2));
  f.cooled(); f.curtains(P.curtain); f.hang(home.hang, 2, room.seed % 7 + 2, ART); f.light(home.lamp === "chandelier" && room.kind === "master" ? "chandelier" : home.lamp2, 4, 1.75); overhead(F, room.kind === "master" ? home.best === Ceil.Slats ? home.rest : home.best : home.rest);
  return true;
}

/** the prayer times, on a clear stretch of wall (none: no board) */
export function clock(f: Furnisher, out: Furnished, like: (f: Face, t: number) => number): void {
  const q = f.clear(1.04, 1.7, 2.8, like);
  if (!q) return;
  out.board = { f: q.f, t0: q.t - 0.5, t1: q.t + 0.5 };
  f.extras.push(m => m.at(q.f.a[0] + q.f.ux * q.t + q.f.nx * 0.01, 0, q.f.a[1] + q.f.uz * q.t + q.f.nz * 0.01, Math.atan2(q.f.nx, q.f.nz), () => { m.box(0, 1.75, 0.02, 1.0, 1.0, 0.05, mat("#1b1b1b", Layer.Plain, 0.4)); I.picture(m, PIC.prayerTimes, 0, 1.79, 0.048, 0.92, 0.92, 0.5); }));
}

/** how far off a hall's wall may look from Mecca and still be prayed towards as it is, radians: a mosque's built to it; one on a lot that isn't has its rows and its mihrab turned across the hall */
const SQUARE = 8 * Math.PI / 180;

/** the prayer hall: its carpet in rows towards Mecca, the mihrab and the minbar at the front of them, columns, shelves of Qur'ans */
function prayer(f: Furnisher, p: Plan, out: Furnished, P: Palette): void {
  const q = qiblaIn(p), wood = P, L = mosqueOf(p);
  out.wall = L.wall; out.dado = { m: L.tile, h: p.nth % 2 ? 1.5 : 2.1 }; out.skirting = null; out.cove = L.ceil !== "beams";
  out.floor = L.carpet;
  // the wall you face praying, and which way that is: square to it, if that's near enough to Mecca
  const w = f.best(e => -(e.nx * q[0] + e.nz * q[1]) * 20 + Math.min(e.len, 12) * 0.5 - e.doors.length * 6);
  const square = !!w && -(w.nx * q[0] + w.nz * q[1]) > Math.cos(SQUARE), to: P2 = square ? [-w!.nx, -w!.nz] : q;
  // (looking back at the rows; and to the right of somebody praying, where the minbar is)
  const yaw = Math.atan2(-to[0], -to[1]), rx = -to[1], rz = to[0], mih = I.mihrab(f.ceil, L.arch, square ? 0 : 0.5, L.niche), bar = I.minbar(wood);
  let at: P2 | null = null;
  if (square) {
    // (the mihrab in the wall's middle, clear of its windows if it can be)
    const e = w!;
    let t0 = -1;
    for (const low of [false, true]) for (let o = 0; o < e.len / 2 - 1.6 && t0 < 0; o += 0.25) for (const t of [e.len / 2 + o, e.len / 2 - o]) if (t0 < 0 && (low || !e.windows.some(v => t + 1.45 > v.t0 && t - 1.45 < v.t1)) && f.on(low ? { ...mih, h: 0.9 } : mih, e, t)) t0 = t;
    // (along the face runs to the left of somebody facing it)
    if (t0 >= 0) for (const t of [t0 - 2.4, t0 + 2.4]) if (f.on({ ...bar, h: 0.95 }, e, t, 0.05)) break;
    const t = t0 < 0 ? e.len / 2 : t0;
    at = [e.a[0] + e.ux * t, e.a[1] + e.uz * t];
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
    const m = f.mid, ux = w?.ux ?? 1, uz = w?.uz ?? 0, st = 6.4, col = L.col, H = f.ceil;
    const one: Item = { w: 0.62, d: 0.62, h: H, draw: e => { e.cyl(0, 0.6, 0.31, 0.22, 0.2, H - 1.3, 12, col, false); e.box(0, 0, 0.31, 0.6, 0.6, 0.6, L.foot); e.box(0, H - 0.7, 0.31, 0.62, 0.7, 0.62, mat("#e6dac0", Layer.Marble, 0.4)); } };
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { if (!(i % 2) || !(j % 2)) continue; const x = m[0] + ux * i * st / 2 - uz * j * st / 2, z = m[1] + uz * i * st / 2 + ux * j * st / 2; if (inside(x, z, f.shape.pts) && edgeDistance(x, z, f.shape.pts) > 1.3) f.put(one, x, z - 0.31, 0); }
  }
  // the rows, as spots to stand in, one to a niche of the carpet: whoever leads by himself before the mihrab, then
  // row after row behind him, clear of the minbar and the columns
  const spots: NonNullable<Item["spots"]> = [], cx = at[0], cz = at[1];
  const place = (j: number, k: number): void => {
    const x = cx + rx * k * ROW.wide - to[0] * (ROW.lead + j * ROW.deep), z = cz + rz * k * ROW.wide - to[1] * (ROW.lead + j * ROW.deep), c = f.grid.at(x, z);
    if (spots.length < 170 && c >= 0 && f.grid.cell[c] !== 2 && inside(x, z, f.shape.pts) && edgeDistance(x, z, f.shape.pts) > 0.5) spots.push({ kind: "prayer", x, z, yaw: yaw + Math.PI });
  };
  place(0, 0);
  for (let j = 1; j < (square ? 9 : 13); j++) for (let k = -14; k <= 14; k++) place(j, k);
  f.placed.push({ item: { w: 0, d: 0, h: 0, solid: null, draw: () => {}, spots }, x: 0, z: 0, yaw: 0 });
  // (the prayer times where everybody sees them as they stand: beside the mihrab, if there's room)
  clock(f, out, (e, t) => -(e.nx * to[0] + e.nz * to[1]) * 8 - Math.hypot(e.a[0] + e.ux * t - cx, e.a[1] + e.uz * t - cz) * 0.3);
  // (in a great hall further apart: three dozen of them at most)
  f.light(L.lamp, Math.max(f.shape.area > 200 ? 6.4 : 4.6, Math.sqrt(f.shape.area / 36)), 2.2, true);
  if (L.ceil === "beams") f.beams(P.wood, 1.2); else if (L.ceil === "rose") f.rose(mat("#f6f1e4", Layer.Stucco), P.trim);
}

export { OWN, areaOf };
