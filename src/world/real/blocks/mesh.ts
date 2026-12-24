/**
 * Real-size Kuwait's buildings: the geometry they're written into (one growing set of typed arrays a
 * tile, joined into one mesh) and the plane geometry they're made of (polygons: area, centroid, inset,
 * triangulation, their smallest rectangle, points inside).
 *
 * A vertex: position (float), normal (int8), colour (uint8 sRGB), the Kit's glow and gloss (aFx, uint8:
 * see env/shared `lit`), and the facade, which the shader draws the windows and the surface from
 * (material.ts): aWin (the wall's spec, or a sign's cell from SIGN_BASE; its lowest storey's floor; the top
 * of its highest storey), aWall (how far along the wall, the wall's length, its storeys' height, all cm;
 * its door's kind + 16 × the storey its lowest one is), aMat (the surface's layer, a seed, how many bays,
 * which bay's the door + 64 if it has balconies). Positions are relative to the tile's corner.
 */
import * as THREE from "three";
import { Layer } from "./textures";
import { NO_DOOR } from "./specs";
import { SIGN_BASE } from "./signs";

export type P2 = [number, number];

const _c = new THREE.Color();
const SRGB = new Map<string, [number, number, number]>();
/** a colour's bytes, in the renderer's working (linear) space as the Kit writes them (cached: a few dozen colours are used) */
export function rgb(c: string): [number, number, number] {
  let v = SRGB.get(c);
  if (!v) {
    _c.set(c);
    v = [Math.round(_c.r * 255), Math.round(_c.g * 255), Math.round(_c.b * 255)];
    SRGB.set(c, v);
  }
  return v;
}

/** a wall's facade: what the shader needs to lay its windows out (specs.ts) */
export interface Facade {
  /** the spec's number (specs.ts SPEC) */
  spec: number;
  /** the floor of its lowest storey and the top of its highest, m, absolute */
  y0: number;
  y1: number;
  /** its storeys' height, m */
  sh: number;
  /** how many bays, which is the door (NO_DOOR: none), the door's kind (DOOR_NAMES) */
  n: number;
  door: number;
  doorKind: number;
  /** balconies on it */
  balcony: boolean;
  /** its door's on its lowest storey though that's not the building's (a terrace's) */
  high?: boolean;
  /** which storey of the building its lowest is */
  up: number;
}

export interface Paint {
  col: [number, number, number];
  /** glow at night (0 … 0.5), or always (over 0.5): the Kit's aFx.x */
  glow?: number;
  gloss?: number;
  /** the surface's texture (textures.ts) */
  layer?: Layer;
  /** the building's own number (0 … 255): its rooms' lights and curtains, its door's timber */
  seed?: number;
}

export class Geo {
  pos: Float32Array;
  nor: Int8Array;
  col: Uint8Array;
  fx: Uint8Array;
  win: Float32Array;
  wal: Uint16Array;
  mat: Uint8Array;
  idx: Uint32Array;
  nv = 0;
  ni = 0;
  /** the facade the next walls show (null: none), and the wall the next corners are on: how far along it, its length, m */
  private fac: Facade | null = null;
  private sign = 0;
  private wu = 0;
  private wl = 0;
  /** a gate's leaf (its picture once over it): how far up it, 0 … 1 (−1: not one; −2: it's paving, `floor`) */
  private up = -1;
  /** a plain wall's foot and top (the shader's weather on it: 0, 0 none), and a lot's wall's number (0: not one) */
  private y0 = 0;
  private y1 = 0;
  private lot = 0;

  constructor(cap = 4096) {
    this.pos = new Float32Array(cap * 3);
    this.nor = new Int8Array(cap * 3);
    this.col = new Uint8Array(cap * 3);
    this.fx = new Uint8Array(cap * 2);
    this.win = new Float32Array(cap * 3);
    this.wal = new Uint16Array(cap * 4);
    this.mat = new Uint8Array(cap * 4);
    this.idx = new Uint32Array(cap * 2);
  }

  get triangles(): number { return this.ni / 3; }

  /** empty it to be written again (its arrays kept: a tile's build reuses the last one's) */
  reset(): this { this.nv = 0; this.ni = 0; this.fac = null; this.sign = 0; return this; }

  private grow(nv: number, ni: number): void {
    if (this.nv + nv > this.pos.length / 3) {
      const cap = Math.max((this.pos.length / 3) * 2, this.nv + nv);
      const p = new Float32Array(cap * 3); p.set(this.pos); this.pos = p;
      const n = new Int8Array(cap * 3); n.set(this.nor); this.nor = n;
      const c = new Uint8Array(cap * 3); c.set(this.col); this.col = c;
      const f = new Uint8Array(cap * 2); f.set(this.fx); this.fx = f;
      const w = new Float32Array(cap * 3); w.set(this.win); this.win = w;
      const l = new Uint16Array(cap * 4); l.set(this.wal); this.wal = l;
      const m = new Uint8Array(cap * 4); m.set(this.mat); this.mat = m;
    }
    if (this.ni + ni > this.idx.length) {
      const i = new Uint32Array(Math.max(this.idx.length * 2, this.ni + ni)); i.set(this.idx); this.idx = i;
    }
  }

  private v(x: number, y: number, z: number, nx: number, ny: number, nz: number, p: Paint): number {
    const k = this.nv++, k3 = k * 3, k2 = k * 2, pos = this.pos, nor = this.nor, col = this.col, win = this.win, c = p.col;
    pos[k3] = x; pos[k3 + 1] = y; pos[k3 + 2] = z;
    nor[k3] = nx * 127; nor[k3 + 1] = ny * 127; nor[k3 + 2] = nz * 127;
    col[k3] = c[0]; col[k3 + 1] = c[1]; col[k3 + 2] = c[2];
    this.fx[k2] = (p.glow ?? 0) * 255; this.fx[k2 + 1] = (p.gloss ?? 0) * 255;
    const k4 = k * 4, F = this.fac, wal = this.wal, mat = this.mat;
    mat[k4] = p.layer ?? 0; mat[k4 + 1] = p.seed ?? 0;
    wal[k4] = this.wu * 100 + 0.5; wal[k4 + 1] = this.wl * 100 + 0.5;
    if (F) {
      win[k3] = F.spec; win[k3 + 1] = F.y0; win[k3 + 2] = F.y1;
      wal[k4 + 2] = F.sh * 100 + 0.5; wal[k4 + 3] = F.doorKind + 16 * F.up;
      mat[k4 + 2] = F.n; mat[k4 + 3] = F.door + (F.balcony ? 64 : 0) + (F.high ? 128 : 0);
    } else if (this.up === -2) {
      win[k3] = 0; win[k3 + 1] = this.bay0; win[k3 + 2] = this.bay1;
      wal[k4 + 2] = 0; wal[k4 + 3] = 0; mat[k4 + 2] = 2; mat[k4 + 3] = NO_DOOR;
    } else {
      win[k3] = this.lot ? -1 : this.sign; win[k3 + 1] = this.sign ? this.sy0 : this.y0; win[k3 + 2] = this.sign ? this.sy1 : this.y1;
      wal[k4 + 2] = this.up < 0 ? 340 : this.up * 100 + 0.5; wal[k4 + 3] = 0;
      mat[k4 + 2] = this.up < 0 ? 0 : 1; mat[k4 + 3] = NO_DOOR;
    }
    return k;
  }

  /** an upright quad from (x0, z0) to (x1, z1), from y0 to y1 (each end its own), facing right of the way (x east, z south: outwards of an anticlockwise ring) */
  wall(x0: number, z0: number, x1: number, z1: number, b0: number, b1: number, t0: number, t1: number, p: Paint): void {
    const dx = x1 - x0, dz = z1 - z0, L = Math.sqrt(dx * dx + dz * dz);
    if (L < 1e-4) return;
    // (the outward normal of an anticlockwise-from-above ring in x east, z south: (dz, -dx)… see ringSign)
    const nx = -dz / L, nz = dx / L;
    this.grow(4, 6);
    this.wl = Math.min(L, 650);
    this.wu = 0; this.y0 = (b0 + b1) / 2; this.y1 = (t0 + t1) / 2;
    const a = this.v(x0, b0, z0, nx, 0, nz, p), d = this.v(x0, t0, z0, nx, 0, nz, p);
    this.wu = this.wl;
    const b = this.v(x1, b1, z1, nx, 0, nz, p), c = this.v(x1, t1, z1, nx, 0, nz, p);
    this.y0 = this.y1 = 0;
    this.tri(a, b, c); this.tri(a, c, d);
  }

  /** a piece of a lot's wall, dressed by its paint's seed (material.ts) */
  lotWall(x0: number, z0: number, x1: number, z1: number, b0: number, b1: number, t0: number, t1: number, p: Paint): void {
    this.lot = 1; this.wall(x0, z0, x1, z1, b0, b1, t0, t1, p); this.lot = 0;
  }

  /** what hangs on a wall, drawn by the shader on one upright piece: `spec` one of railGlass … awning (specs.ts), the lowest `edge` m of it the plain edge of what it stands on */
  panel(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, spec: number, p: Paint, edge = 0): void {
    this.fac = { spec, y0, y1, sh: edge, n: 0, door: NO_DOOR, doorKind: 0, balcony: false, up: 0 };
    this.wall(x0, z0, x1, z1, y0, y0, y1, y1, p);
    this.fac = null;
  }

  /** a sloping piece of the same (an awning): from a to b along its top, d to c along its foot */
  slope(a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number], n: [number, number, number], spec: number, p: Paint): void {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    this.grow(4, 6);
    this.fac = { spec, y0: d[1], y1: a[1], sh: 0, n: 0, door: NO_DOOR, doorKind: 0, balcony: false, up: 0 };
    this.wl = Math.min(L, 650); this.wu = 0;
    const i = this.v(a[0], a[1], a[2], n[0], n[1], n[2], p), l = this.v(d[0], d[1], d[2], n[0], n[1], n[2], p);
    this.wu = this.wl;
    const j = this.v(b[0], b[1], b[2], n[0], n[1], n[2], p), k = this.v(c[0], c[1], c[2], n[0], n[1], n[2], p);
    this.fac = null; this.wu = this.wl = 0;
    this.tri(i, l, k); this.tri(i, k, j);
  }

  /** a shut gate on the line from (x0, z0) to (x1, z1), as its real leaves look when it's opened (../interiors/doors.ts): one, or two that meet in the middle; its surface's picture once over each */
  gate(x0: number, z0: number, x1: number, z1: number, b0: number, b1: number, t0: number, t1: number, pair: boolean, p: Paint): void {
    const L = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / (L || 1), nz = (x1 - x0) / (L || 1), n = pair ? 2 : 1;
    if (L < 1e-4) return;
    this.grow(4 * n, 6 * n);
    const at = (t: number, up: number, u: number): number => { this.wu = u; this.up = up; return this.v(x0 + (x1 - x0) * t, up ? t0 + (t1 - t0) * t : b0 + (b1 - b0) * t, z0 + (z1 - z0) * t, nx, 0, nz, p); };
    for (let k = 0; k < n; k++) {
      const s = k / n, e = (k + 1) / n, us = k, ue = 1 - k, a = at(s, 0, us), b = at(e, 0, ue), c = at(e, 1, ue), d = at(s, 1, us);
      this.tri(a, b, c); this.tri(a, c, d);
    }
    this.up = -1; this.wu = 0;
  }

  /**
   * A piece of a facade: of the wall from a to b (its own length L), the part from u0 to u1 along it and
   * from y0 to y1; the shader draws the windows that fall in it.
   */
  facade(a: P2, b: P2, u0: number, u1: number, y0: number, y1: number, F: Facade | null, p: Paint, out = 0): void {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.sqrt(dx * dx + dz * dz);
    if (L < 1e-4 || u1 - u0 < 1e-4 || y1 - y0 < 1e-4) return;
    const ux = dx / L, uz = dz / L, nx = -uz, nz = ux;
    this.grow(4, 6);
    this.fac = F;
    this.wl = Math.min(L, 650);
    const X = (u: number) => a[0] + ux * u + nx * out, Z = (u: number) => a[1] + uz * u + nz * out;
    this.wu = Math.min(u0, 650);
    const i = this.v(X(u0), y0, Z(u0), nx, 0, nz, p), l = this.v(X(u0), y1, Z(u0), nx, 0, nz, p);
    this.wu = Math.min(u1, 650);
    const j = this.v(X(u1), y0, Z(u1), nx, 0, nz, p), k = this.v(X(u1), y1, Z(u1), nx, 0, nz, p);
    this.tri(i, j, k); this.tri(i, k, l);
    this.fac = null;
    this.wu = this.wl = 0;
  }

  /** the same for any flat shape on the wall: its corners (along it, up), a convex polygon anticlockwise seen from outside */
  facadePoly(a: P2, b: P2, pts: readonly (readonly [number, number])[], F: Facade | null, p: Paint): void {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.sqrt(dx * dx + dz * dz);
    if (L < 1e-4 || pts.length < 3) return;
    const ux = dx / L, uz = dz / L;
    this.grow(pts.length, (pts.length - 2) * 3);
    this.fac = F;
    this.wl = Math.min(L, 650);
    const first = this.nv;
    for (const [u, y] of pts) { this.wu = Math.max(0, Math.min(u, 650)); this.v(a[0] + ux * u, y, a[1] + uz * u, -uz, 0, ux, p); }
    for (let k = 2; k < pts.length; k++) this.tri(first, first + k - 1, first + k);
    this.fac = null;
    this.wu = this.wl = 0;
  }

  private sy0 = 0;
  private sy1 = 0;
  /** a sign's face: cell `cell` of the signs' picture (signs.ts) on its board on an upright quad from (x0, z0) to (x1, z1), y0 to y1 */
  signFace(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, cell: number, glow: number, board: { col: string; ink: number }): void {
    this.sign = SIGN_BASE + cell; this.sy0 = y0; this.sy1 = y1;
    this.wall(x0, z0, x1, z1, y0, y0, y1, y1, { col: rgb(board.col), glow, seed: board.ink });
    this.sign = 0;
  }

  /** a quad by its four corners (anticlockwise seen from its front), its normal given */
  quad(a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number], n: [number, number, number], p: Paint): void {
    this.grow(4, 6);
    const i = this.v(a[0], a[1], a[2], n[0], n[1], n[2], p), j = this.v(b[0], b[1], b[2], n[0], n[1], n[2], p);
    const k = this.v(c[0], c[1], c[2], n[0], n[1], n[2], p), l = this.v(d[0], d[1], d[2], n[0], n[1], n[2], p);
    // (wound to face the way it's said to, whichever way round its corners were given: its other side's lit as if turned from the sun)
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0) { this.tri(i, l, k); this.tri(i, k, j); }
    else { this.tri(i, j, k); this.tri(i, k, l); }
  }

  /**
   * A piece of paved ground cars stand on, `a` to `b` along the wall and `d` to `c` further out: `p0` and `p1` its first and third corners' places
   * on the paving (along the wall, out from it, m), so its tiles lie along the wall. The shader puts the
   * tyres' marks and the oil in the bays, `pitch` m wide from `off` along (0: none).
   */
  floor(a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number], p0: P2, p1: P2, n: [number, number, number], p: Paint, off: number, pitch: number): void {
    this.grow(4, 6);
    this.bay0 = off; this.bay1 = pitch; this.up = -2;
    const at = (q: [number, number, number], s: number, m: number): number => { this.wu = Math.max(0, s); this.wl = Math.max(0, m); return this.v(q[0], q[1], q[2], n[0], n[1], n[2], p); };
    const i = at(a, p0[0], p0[1]), j = at(b, p1[0], p0[1]), k = at(c, p1[0], p1[1]), l = at(d, p0[0], p1[1]);
    this.up = -1; this.wu = this.wl = 0;
    this.tri(i, l, k); this.tri(i, k, j);
  }
  private bay0 = 0;
  private bay1 = 0;

  private tri(a: number, b: number, c: number): void {
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }

  /** a level polygon looking up (its triangles from `triangulate`) */
  flat(ring: P2[], tris: number[], y: number, p: Paint, ox = 0, oz = 0): void {
    this.grow(ring.length, tris.length);
    const b = this.nv;
    for (const [x, z] of ring) this.v(x - ox, y, z - oz, 0, 1, 0, p);
    for (let k = 0; k < tris.length; k += 3) {
      const a = ring[tris[k]!]!, c = ring[tris[k + 1]!]!, d = ring[tris[k + 2]!]!;
      // (facing up: (c - a) x (d - a) has +y)
      const up = (c[1] - a[1]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[1] - a[1]) > 0;
      if (up) this.tri(b + tris[k]!, b + tris[k + 1]!, b + tris[k + 2]!);
      else this.tri(b + tris[k]!, b + tris[k + 2]!, b + tris[k + 1]!);
    }
  }

  /** a box: centre x, z, base y, size w (along the turn's x), h, d, turned `yaw` (radians, as three.js turns); `top` false leaves the lid off */
  box(x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, p: Paint, top = true, sides = true): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), hw = w / 2, hd = d / 2;
    // corners: local (±hw, ±hd) -> world (x + lx c + lz s, z - lx s + lz c)
    const P = (lx: number, lz: number): P2 => [x + lx * c + lz * s, z - lx * s + lz * c];
    const q = [P(-hw, hd), P(hw, hd), P(hw, -hd), P(-hw, -hd)];
    if (sides) {
      for (let k = 0; k < 4; k++) {
        const [x0, z0] = q[k]!, [x1, z1] = q[(k + 1) % 4]!;
        this.wallOut(x0, z0, x1, z1, y, y + h, p, x, z);
      }
    }
    if (top) {
      const t = y + h;
      this.quad([q[0]![0], t, q[0]![1]], [q[1]![0], t, q[1]![1]], [q[2]![0], t, q[2]![1]], [q[3]![0], t, q[3]![1]], [0, 1, 0], p);
    }
  }

  /** an upright quad facing away from (cx, cz) */
  wallOut(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, p: Paint, cx: number, cz: number): void {
    const dx = x1 - x0, dz = z1 - z0, nx = -dz, nz = dx;
    if ((x0 - cx) * nx + (z0 - cz) * nz < 0) this.wall(x1, z1, x0, z0, y0, y0, y1, y1, p);
    else this.wall(x0, z0, x1, z1, y0, y0, y1, y1, p);
  }

  /** an upright cylinder (or cone, `r1` its top's radius), `seg` sides, a lid if `cap` */
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, seg: number, p: Paint, cap = true): void {
    this.grow(seg * 4 + seg, seg * 6 + seg * 3);
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const slope = (r0 - r1) / Math.max(h, 1e-3), nl = Math.hypot(1, slope);
      const nx = Math.cos(am) / nl, nz = Math.sin(am) / nl, ny = slope / nl;
      const a = this.v(x + c0 * r0, y, z + s0 * r0, nx, ny, nz, p), b = this.v(x + c1 * r0, y, z + s1 * r0, nx, ny, nz, p);
      const c = this.v(x + c1 * r1, y + h, z + s1 * r1, nx, ny, nz, p), d = this.v(x + c0 * r1, y + h, z + s0 * r1, nx, ny, nz, p);
      this.tri(a, c, b); this.tri(a, d, c);
    }
    if (cap && r1 > 0.01) {
      const m = this.v(x, y + h, z, 0, 1, 0, p), b0 = this.nv;
      for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2; this.v(x + Math.cos(a) * r1, y + h, z + Math.sin(a) * r1, 0, 1, 0, p); }
      for (let k = 0; k < seg; k++) this.tri(m, b0 + ((k + 1) % seg), b0 + k);
    }
  }

  /** a dome: half a sphere (squashed by `squash`), `seg` round, `rings` up */
  dome(x: number, y: number, z: number, r: number, squash: number, seg: number, rings: number, p: Paint): void {
    this.grow((seg + 1) * (rings + 1), seg * rings * 6);
    const b = this.nv;
    for (let i = 0; i <= rings; i++) {
      const t = (i / rings) * Math.PI / 2, cr = Math.cos(t) * r, y1 = y + Math.sin(t) * r * squash;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const nx = c * Math.cos(t), ny = Math.sin(t) / Math.max(squash, 0.2), nz = s * Math.cos(t), nl = Math.hypot(nx, ny, nz);
        this.v(x + c * cr, y1, z + s * cr, nx / nl, ny / nl, nz / nl, p);
      }
    }
    for (let i = 0; i < rings; i++) for (let k = 0; k < seg; k++) {
      const a = b + i * (seg + 1) + k, c = a + seg + 1;
      this.tri(a, c, a + 1); this.tri(a + 1, c, c + 1);
    }
  }

  /** a tunnel: half a cylinder lying along the turn's x (a greenhouse), w long, r its radius */
  tunnel(x: number, y: number, z: number, w: number, r: number, yaw: number, seg: number, p: Paint): void {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    this.grow((seg + 1) * 2 + seg * 2 + 4, seg * 6 + seg * 6);
    const W = (lx: number, lz: number): P2 => [x + lx * c + lz * s, z - lx * s + lz * c];
    const b = this.nv;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI, lz = Math.cos(a) * r, ly = Math.sin(a) * r;
      const nxL = 0, nzL = Math.cos(a);
      const nx = nxL * c + nzL * s, nz = -nxL * s + nzL * c;
      const [ax, az] = W(-w / 2, lz), [bx, bz] = W(w / 2, lz);
      this.v(ax, y + ly, az, nx, Math.sin(a), nz, p);
      this.v(bx, y + ly, bz, nx, Math.sin(a), nz, p);
    }
    for (let k = 0; k < seg; k++) { const a = b + k * 2; this.tri(a, a + 1, a + 3); this.tri(a, a + 3, a + 2); }
    // the ends
    for (const e of [-1, 1]) {
      const m0 = this.nv, [mx, mz] = W(e * w / 2, 0), nx = e * c, nz = -e * s;
      this.v(mx, y, mz, nx, 0, nz, p);
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI, [px, pz] = W(e * w / 2, Math.cos(a) * r);
        this.v(px, y + Math.sin(a) * r, pz, nx, 0, nz, p);
      }
      for (let k = 0; k < seg; k++) e > 0 ? this.tri(m0, m0 + 1 + k, m0 + 2 + k) : this.tri(m0, m0 + 2 + k, m0 + 1 + k);
    }
  }

  /** what's been written, copied out (null: nothing) */
  arrays(): GeoArrays | null {
    if (!this.ni) return null;
    const n = this.nv, p = this.pos;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < n * 3; k += 3) {
      const x = p[k]!, y = p[k + 1]!, z = p[k + 2]!;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    return {
      pos: this.pos.slice(0, n * 3), nor: this.nor.slice(0, n * 3), col: this.col.slice(0, n * 3), fx: this.fx.slice(0, n * 2), win: this.win.slice(0, n * 3), wal: this.wal.slice(0, n * 4), mat: this.mat.slice(0, n * 4),
      idx: n > 65535 ? this.idx.slice(0, this.ni) : Uint16Array.from(this.idx.subarray(0, this.ni)), box: [x0, y0, z0, x1, y1, z1],
    };
  }

  /** the joined mesh's geometry (null: nothing in it) */
  geometry(): THREE.BufferGeometry | null {
    const a = this.arrays();
    return a ? geometryOf(a) : null;
  }
}

/** a Geo's arrays, as a worker can send them */
export interface GeoArrays {
  pos: Float32Array; nor: Int8Array; col: Uint8Array; fx: Uint8Array; win: Float32Array; wal: Uint16Array; mat: Uint8Array; idx: Uint32Array | Uint16Array;
  /** the bounds: x0, y0, z0, x1, y1, z1 */
  box: number[];
  /** the triangles' blocks, where they stand (a tile's buildings: parts.ts) */
  parts?: Float32Array;
}

/** a mesh's geometry from a Geo's arrays (taken as they are: not copied) */
export function geometryOf(a: GeoArrays): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(a.pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(a.nor, 3, true));
  g.setAttribute("color", new THREE.BufferAttribute(a.col, 3, true));
  g.setAttribute("aFx", new THREE.BufferAttribute(a.fx, 2, true));
  g.setAttribute("aWin", new THREE.BufferAttribute(a.win, 3));
  g.setAttribute("aWall", new THREE.BufferAttribute(a.wal, 4));
  g.setAttribute("aMat", new THREE.BufferAttribute(a.mat, 4));
  g.setIndex(new THREE.BufferAttribute(a.idx, 1));
  // (the bounds by hand: three's walk every vertex through their accessors, several times slower)
  const b = a.box;
  g.boundingBox = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5]));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  return g;
}

// ---- polygons ---------------------------------------------------------------------------------------

/** twice the shoelace sum (x east, z south): negative for a ring anticlockwise seen from above */
export function shoelace(r: P2[]): number {
  let s = 0;
  for (let k = 0, n = r.length; k < n; k++) { const a = r[k]!, b = r[(k + 1) % n]!; s += a[0] * b[1] - b[0] * a[1]; }
  return s;
}
export const ringArea = (r: P2[]): number => Math.abs(shoelace(r)) / 2;

export function centroidOf(r: P2[]): P2 {
  let a = 0, cx = 0, cz = 0;
  for (let k = 0, n = r.length; k < n; k++) {
    const p = r[k]!, q = r[(k + 1) % n]!, c = p[0] * q[1] - q[0] * p[1];
    a += c; cx += (p[0] + q[0]) * c; cz += (p[1] + q[1]) * c;
  }
  if (Math.abs(a) < 1e-9) { let x = 0, z = 0; for (const p of r) { x += p[0]; z += p[1]; } return [x / r.length, z / r.length]; }
  return [cx / (3 * a), cz / (3 * a)];
}

/** a point in a polygon (even-odd) */
export function inside(x: number, z: number, r: P2[]): boolean {
  let c = false;
  for (let k = 0, n = r.length, m = n - 1; k < n; m = k++) {
    const a = r[k]!, b = r[m]!;
    if ((a[1] > z) !== (b[1] > z) && x < a[0] + ((z - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) c = !c;
  }
  return c;
}

/** the polygon moved in by `d` at every edge (out, if it's negative; mitred, the mitres capped): for a parapet's inner face, a cornice */
export function inset(r: P2[], d: number): P2[] {
  const n = r.length, out: P2[] = new Array(n);
  const sgn = shoelace(r) < 0 ? 1 : -1;
  for (let k = 0; k < n; k++) {
    const p = r[(k + n - 1) % n]!, c = r[k]!, q = r[(k + 1) % n]!;
    let ax = c[0] - p[0], az = c[1] - p[1], bx = q[0] - c[0], bz = q[1] - c[1];
    const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1;
    ax /= la; az /= la; bx /= lb; bz /= lb;
    // (the edges' outward normals: c - m·f moves the corner in)
    const n1x = -az * sgn, n1z = ax * sgn, n2x = -bz * sgn, n2z = bx * sgn;
    let mx = n1x + n2x, mz = n1z + n2z;
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-6) { mx = n1x; mz = n1z; } else { mx /= ml; mz /= ml; }
    const cos = mx * n1x + mz * n1z, f = d / Math.max(cos, 1 / 3);
    out[k] = [c[0] - mx * f, c[1] - mz * f];
  }
  return out;
}

/** a polygon's triangles (indices into it) */
/** (`holes`: rings inside it left open; their corners follow its own in the numbers returned) */
export function triangulate(r: P2[], holes: P2[][] = []): number[] {
  if (holes.length) { const v = (q: P2[]) => q.map(([x, z]) => new THREE.Vector2(x, z)); return THREE.ShapeUtils.triangulateShape(v(r), holes.map(v)).flat(); }
  if (r.length === 3) return [0, 1, 2];
  if (r.length === 4 && convex4(r)) return [0, 1, 2, 0, 2, 3];
  const pts = r.map(([x, z]) => new THREE.Vector2(x, z));
  return THREE.ShapeUtils.triangulateShape(pts, []).flat();
}

function convex4(r: P2[]): boolean {
  let sign = 0;
  for (let k = 0; k < 4; k++) {
    const a = r[k]!, b = r[(k + 1) % 4]!, c = r[(k + 2) % 4]!;
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const s = Math.sign(cr);
    if (s === 0) continue;
    if (sign === 0) sign = s; else if (s !== sign) return false;
  }
  return true;
}

export interface Rect {
  /** centre */
  x: number;
  z: number;
  /** unit axis of the long side */
  ux: number;
  uz: number;
  /** half sizes along u and across */
  a: number;
  b: number;
}

/** a polygon's smallest bounding rectangle (rotating calipers over its edges: fine for the few points a building has) */
export function minRect(r: P2[]): Rect {
  let best: Rect | null = null, bestA = Infinity;
  for (let k = 0, n = r.length; k < n; k++) {
    const p = r[k]!, q = r[(k + 1) % n]!;
    let ux = q[0] - p[0], uz = q[1] - p[1];
    const L = Math.hypot(ux, uz);
    if (L < 1e-6) continue;
    ux /= L; uz /= L;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of r) {
      const u = x * ux + z * uz, v = -x * uz + z * ux;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    const A = (u1 - u0) * (v1 - v0);
    if (A < bestA - 1e-9) {
      bestA = A;
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      best = { x: cu * ux - cv * uz, z: cu * uz + cv * ux, ux, uz, a: (u1 - u0) / 2, b: (v1 - v0) / 2 };
    }
  }
  best ??= { x: r[0]![0], z: r[0]![1], ux: 1, uz: 0, a: 0.5, b: 0.5 };
  if (best.b > best.a) best = { x: best.x, z: best.z, ux: -best.uz, uz: best.ux, a: best.b, b: best.a };
  return best;
}

/** a rectangle's point: (s, t) in [-1, 1] along and across */
export const rectAt = (q: Rect, s: number, t: number): P2 => [q.x + q.ux * q.a * s - q.uz * q.b * t, q.z + q.uz * q.a * s + q.ux * q.b * t];
/** a rectangle's turn (three.js yaw: its long axis is the turned x) */
export const rectYaw = (q: Rect): number => Math.atan2(-q.uz, q.ux);

/** a small repeatable random source */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
