/**
 * The insides' geometry: one growing set of typed arrays that a storey's walls, floors and furniture are
 * written into (joined, so a storey draws in one call), each corner with its surface (a layer of the
 * buildings' texture, ../blocks/textures.ts), its colour, its gloss and glow, and the light that falls on
 * it, worked out here once from the room's windows and lamps (`RoomLight`) with the corners a little dark.
 * No three.js objects: it runs in the buildings' worker.
 */
import { rgb, type P2 } from "../blocks/mesh";
import { Layer, OWN } from "../blocks/textures";

/** what the shader lays over a surface's texture (./material.ts): floors, then walls and cloth, then ceilings */
export const enum Pat {
  None = 0,
  /** stone chips; two colours of tile; big tiles with a dark lozenge at the corners; parquet in a zigzag; one great slab after another; squares of carpet */
  Terrazzo = 1, Checker = 2, Cabochon = 3, Herringbone = 4, Slab = 5, CarpetTile = 6,
  /** tiles: eight-pointed stars and crosses; six-sided; patterned cement; bricks in courses; small squares */
  Star = 7, Hex = 8, Encaustic = 9, Brick = 15, Mosaic = 16,
  /** a picture layer (a carpet, a shelf of goods) dyed: its reds gone blue, green, teal, or all of it sand */
  Blue = 18, Green = 19, Teal = 21, Sand = 22,
  /** a wallpaper's leaves; its flowers, or a brocade's; stripes; panels between mouldings; upright slats of timber; a quilted back */
  Leaf = 17, Damask = 10, Stripe = 11, Wainscot = 12, Slats = 13, Quilt = 14,
  /** an office's hung ceiling */
  CeilingTile = 20,
}
/** a surface: colour, texture, how glossy (0 … 1), how much light it gives (0 … 1), and when: 0 always, 1 with the lamps; a pattern over it */
export interface Mat { c: [number, number, number]; layer: number; gloss: number; glow: number; own: boolean; pat?: Pat }

const MATS = new Map<string, Mat>();
export function mat(col: string, layer: Layer = Layer.Plain, gloss = 0, glow = 0, pat: Pat = Pat.None): Mat {
  const key = `${col}|${layer}|${gloss}|${glow}|${pat}`;
  let m = MATS.get(key);
  if (!m) MATS.set(key, m = { c: rgb(col), layer, gloss, glow, own: false, pat });
  return m;
}
/** a picture in its own colours */
export const pic = (layer: Layer, gloss = 0, glow = 0): Mat => mat(OWN, layer, gloss, glow);

/** the arrays a mesh is made from */
export interface InteriorArrays {
  pos: Float32Array; nor: Int8Array; col: Uint8Array; uv: Float32Array;
  /** the surface's layer, its gloss, its glow, its pattern */
  surf: Uint8Array;
  /** the light on it: from the windows, from the lamps that are lit after dark, from the lamps that are always lit; 255 if the evening's lamps are on before anybody comes in */
  lit: Uint8Array;
  idx: Uint32Array | Uint16Array;
  box: number[];
}

/** a lamp: where, how bright, and whether it's lit by day too (a shop's, a windowless room's) */
export interface Lamp { x: number; y: number; z: number; i: number; always: boolean }
/** a window as a room sees it: its middle, which way in, how big */
export interface Pane { x: number; y: number; z: number; nx: number; nz: number; area: number }

/** what lights a room */
export class RoomLight {
  private readonly dayAmb: number;
  private readonly lampAmb: [number, number];
  constructor(readonly panes: readonly Pane[], readonly lamps: readonly Lamp[], size: number) {
    const glass = panes.reduce((a, p) => a + p.area, 0);
    this.dayAmb = Math.min(0.42, 0.05 + 1.9 * glass / (size * 4 + 12));
    const sum = [0, 0];
    for (const l of lamps) sum[l.always ? 1 : 0]! += l.i;
    this.lampAmb = [Math.min(0.5, 0.11 * sum[0]! / Math.sqrt(size + 6) * 2.2), Math.min(0.5, 0.11 * sum[1]! / Math.sqrt(size + 6) * 2.2)];
  }
  /** the light at a point facing (nx, ny, nz): from outside, from the evening's lamps, from the lamps always lit */
  at(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: number[]): void {
    let day = this.dayAmb * (0.86 + 0.14 * ny), a = this.lampAmb[0], b = this.lampAmb[1];
    for (const p of this.panes) {
      const dx = p.x - x, dy = p.y - y, dz = p.z - z, d2 = dx * dx + dy * dy + dz * dz + 0.05, d = Math.sqrt(d2);
      const on = Math.max(0, -(dx * p.nx + dz * p.nz) / d), to = Math.max(0, 0.18 + 0.82 * (dx * nx + dy * ny + dz * nz) / d);
      day += 0.62 * p.area * on * to / (1.1 + d2);
    }
    for (const l of this.lamps) {
      const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz + 0.04, d = Math.sqrt(d2);
      const v = l.i * Math.max(0, 0.12 + 0.88 * (dx * nx + dy * ny + dz * nz) / d) * 1.25 / (0.9 + d2 * 0.55);
      if (l.always) b += v; else a += v;
    }
    out[0] = day; out[1] = a; out[2] = b;
  }
}

const NIGHT = new RoomLight([], [], 10);
const _l = [0, 0, 0];

export class Mesher {
  pos: Float32Array; nor: Int8Array; col: Uint8Array; uv: Float32Array; surf: Uint8Array; lit: Uint8Array; idx: Uint32Array;
  nv = 0;
  ni = 0;
  light: RoomLight = NIGHT;
  /** a factor on the light of what's written next (a shelf's inside, the shade under a table) */
  shade = 1;
  /** whether this room's lamps are on when it's seen from outside after dark (255), or only once somebody comes in (0) */
  seen = 0;
  // the frame things are placed in: where its origin is and how it's turned (the building's own frame on top of that)
  private px = 0; private py = 0; private pz = 0; private pc = 1; private ps = 0;

  /** a phone's: cushions are plain boxes with their edges off, and what's round has fewer sides (a 12-sided leg has 7, a thin bar three faces) */
  lite = false;
  /** how many sides something round is drawn with */
  private sides(seg: number): number { return !this.lite ? seg : seg >= 10 ? Math.round(seg * 0.6) : seg >= 7 ? seg - 2 : seg; }

  /** the building's frame in the tile: where its origin is, its X axis (the mesh is in the tile's coordinates); `y0`: the ground floor's level */
  constructor(private readonly ox: number, private readonly oz: number, private readonly ux: number, private readonly uz: number, private readonly y0: number, cap = 8192) {
    this.pos = new Float32Array(cap * 3); this.nor = new Int8Array(cap * 3); this.col = new Uint8Array(cap * 3); this.uv = new Float32Array(cap * 2);
    this.surf = new Uint8Array(cap * 4); this.lit = new Uint8Array(cap * 4); this.idx = new Uint32Array(cap * 2);
  }

  get triangles(): number { return this.ni / 3; }

  private grow(nv: number, ni: number): void {
    if (this.nv + nv > this.pos.length / 3) {
      const cap = Math.max((this.pos.length / 3) * 2, this.nv + nv);
      const f = (a: Float32Array, k: number) => { const b = new Float32Array(cap * k); b.set(a); return b; }, u = (a: Uint8Array, k: number) => { const b = new Uint8Array(cap * k); b.set(a); return b; };
      this.pos = f(this.pos, 3); this.uv = f(this.uv, 2); this.col = u(this.col, 3); this.surf = u(this.surf, 4); this.lit = u(this.lit, 4);
      const n = new Int8Array(cap * 3); n.set(this.nor); this.nor = n;
    }
    if (this.ni + ni > this.idx.length) { const i = new Uint32Array(Math.max(this.idx.length * 2, this.ni + ni)); i.set(this.idx); this.idx = i; }
  }

  /** write inside a frame at (x, y, z) of the building's, turned `yaw` (three.js's way: its +z towards +x) */
  at(x: number, y: number, z: number, yaw: number, f: () => void): void {
    const was = [this.px, this.py, this.pz, this.pc, this.ps] as const;
    const wx = was[0] + x * was[3] + z * was[4], wz = was[2] - x * was[4] + z * was[3], c = Math.cos(yaw), s = Math.sin(yaw);
    this.px = wx; this.py = was[1] + y; this.pz = wz;
    this.pc = was[3] * c - was[4] * s; this.ps = was[4] * c + was[3] * s;
    f();
    [this.px, this.py, this.pz, this.pc, this.ps] = was;
  }

  /** a corner: its place and normal in the current frame, its place on the surface (m, or 0 … 1 on a picture), darkened by `ao` */
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, m: Mat, ao = 1): number {
    const X = this.px + x * this.pc + z * this.ps, Y = this.py + y, Z = this.pz - x * this.ps + z * this.pc;
    const NX = nx * this.pc + nz * this.ps, NZ = -nx * this.ps + nz * this.pc;
    const k = this.nv++, k3 = k * 3, k2 = k * 2, k4 = k * 4, L = _l;
    // (the building's frame into the tile's: +Z of the frame is out of the front)
    this.pos[k3] = this.ox + X * this.ux - Z * this.uz; this.pos[k3 + 1] = this.y0 + Y; this.pos[k3 + 2] = this.oz + X * this.uz + Z * this.ux;
    this.nor[k3] = (NX * this.ux - NZ * this.uz) * 127; this.nor[k3 + 1] = ny * 127; this.nor[k3 + 2] = (NX * this.uz + NZ * this.ux) * 127;
    this.col[k3] = m.c[0]; this.col[k3 + 1] = m.c[1]; this.col[k3 + 2] = m.c[2];
    this.uv[k2] = u; this.uv[k2 + 1] = w;
    this.surf[k4] = m.layer; this.surf[k4 + 1] = m.gloss * 255; this.surf[k4 + 2] = m.glow * 255; this.surf[k4 + 3] = m.pat ?? 0;
    this.light.at(X, Y, Z, NX, ny, NZ, L);
    const s = this.shade * ao * 127;
    this.lit[k4] = Math.min(255, L[0]! * s); this.lit[k4 + 1] = Math.min(255, L[1]! * s); this.lit[k4 + 2] = Math.min(255, L[2]! * s); this.lit[k4 + 3] = this.seen;
    return k;
  }

  tri(a: number, b: number, c: number): void { this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c; }
  room(nv: number, ni: number): void { this.grow(nv, ni); }

  /** a flat four-sided face, its corners anticlockwise seen from its front, with where each is on the surface */
  quad(a: readonly number[], b: readonly number[], c: readonly number[], d: readonly number[], m: Mat, uv: readonly number[] | null = null, ao = 1): void {
    const ux = c[0]! - a[0]!, uy = c[1]! - a[1]!, uz = c[2]! - a[2]!, vx = d[0]! - b[0]!, vy = d[1]! - b[1]!, vz = d[2]! - b[2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    let t = uv;
    if (!t) { const w = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!), h = Math.hypot(d[0]! - a[0]!, d[1]! - a[1]!, d[2]! - a[2]!); t = [0, 0, w, 0, w, h, 0, h]; }
    // (two of its corners in one place: a triangle)
    const same = (p: readonly number[], q: readonly number[]): boolean => p[0] === q[0] && p[1] === q[1] && p[2] === q[2];
    this.grow(4, 6);
    if (same(a, b)) { const i = this.v(a[0]!, a[1]!, a[2]!, nx, ny, nz, t[0]!, t[1]!, m, ao); this.v(c[0]!, c[1]!, c[2]!, nx, ny, nz, t[4]!, t[5]!, m, ao); this.v(d[0]!, d[1]!, d[2]!, nx, ny, nz, t[6]!, t[7]!, m, ao); this.tri(i, i + 1, i + 2); return; }
    if (same(a, d) || same(c, d) || same(b, c)) { const e = same(b, c) ? d : c, k = e === d ? 6 : 4, i = this.v(a[0]!, a[1]!, a[2]!, nx, ny, nz, t[0]!, t[1]!, m, ao); this.v(b[0]!, b[1]!, b[2]!, nx, ny, nz, t[2]!, t[3]!, m, ao); this.v(e[0]!, e[1]!, e[2]!, nx, ny, nz, t[k]!, t[k + 1]!, m, ao); this.tri(i, i + 1, i + 2); return; }
    const i = this.v(a[0]!, a[1]!, a[2]!, nx, ny, nz, t[0]!, t[1]!, m, ao);
    this.v(b[0]!, b[1]!, b[2]!, nx, ny, nz, t[2]!, t[3]!, m, ao); this.v(c[0]!, c[1]!, c[2]!, nx, ny, nz, t[4]!, t[5]!, m, ao); this.v(d[0]!, d[1]!, d[2]!, nx, ny, nz, t[6]!, t[7]!, m, ao);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
  }

  /**
   * A box standing on (x, y, z): w across, h high, d deep. `skip`: faces left out, by letter (b its back −z,
   * f its front, l, r its left and right, t its top, u its underside: left out anyway unless `under`).
   */
  box(x: number, y: number, z: number, w: number, h: number, d: number, m: Mat, o: { skip?: string; under?: boolean; top?: Mat; front?: Mat; pic?: boolean } = {}): void {
    const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2, s = o.skip ?? "", F = o.front ?? m;
    if (!s.includes("f")) this.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], F, o.pic ? [0, 0, 1, 0, 1, 1, 0, 1] : null);
    if (!s.includes("b")) this.quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], m);
    if (!s.includes("r")) this.quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], m);
    if (!s.includes("l")) this.quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], m);
    if (!s.includes("t")) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], o.top ?? m);
    if (o.under) this.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], m);
  }

  /** a box with its top edges rounded off (a cushion, a mattress, an armrest) */
  soft(x: number, y: number, z: number, w: number, h: number, d: number, m: Mat, r = 0.05): void {
    r = Math.min(r, h / 2, w / 3, d / 3);
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, yb = y + h - r, y1 = y + h;
    this.quad([x0, y, z1], [x1, y, z1], [x1, yb, z1], [x0, yb, z1], m); this.quad([x1, y, z0], [x0, y, z0], [x0, yb, z0], [x1, yb, z0], m);
    this.quad([x1, y, z1], [x1, y, z0], [x1, yb, z0], [x1, yb, z1], m); this.quad([x0, y, z0], [x0, y, z1], [x0, yb, z1], [x0, yb, z0], m);
    this.quad([x0, yb, z1], [x1, yb, z1], [x1 - r, y1, z1 - r], [x0 + r, y1, z1 - r], m); this.quad([x1, yb, z0], [x0, yb, z0], [x0 + r, y1, z0 + r], [x1 - r, y1, z0 + r], m);
    this.quad([x1, yb, z1], [x1, yb, z0], [x1 - r, y1, z0 + r], [x1 - r, y1, z1 - r], m); this.quad([x0, yb, z0], [x0, yb, z1], [x0 + r, y1, z1 - r], [x0 + r, y1, z0 + r], m);
    this.quad([x0 + r, y1, z1 - r], [x1 - r, y1, z1 - r], [x1 - r, y1, z0 + r], [x0 + r, y1, z0 + r], m);
  }

  /** a stuffed thing (a cushion, a pillow, a bolster): rounded all over, `e` from 1 (an egg) down to 0 (a box); drawn smooth */
  puff(x: number, y: number, z: number, w: number, h: number, d: number, m: Mat, e = 0.35): void {
    if (this.lite) return this.soft(x, y, z, w, h, d, m, Math.min(w, h, d) * 0.3);
    const seg = 10, rows = 4, b = this.nv, P = (v: number, q: number) => Math.sign(v) * Math.pow(Math.abs(v), q);
    this.grow((rows + 1) * (seg + 1), rows * seg * 6);
    for (let j = 0; j <= rows; j++) {
      const t = (j / rows - 0.5) * Math.PI, ct = Math.max(0, Math.cos(t)), st = Math.sin(t), py = P(st, e), pr = P(ct, e);
      for (let k = 0; k <= seg; k++) {
        const a = (k + 0.5) / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), X = pr * P(c, e), Z = pr * P(s, e);
        let nx = P(ct, 2 - e) * P(c, 2 - e) / w, ny = P(st, 2 - e) / h, nz = P(ct, 2 - e) * P(s, 2 - e) / d;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l; ny /= l; nz /= l;
        // (its cloth laid from above, and from the front on its upright sides)
        const up = Math.abs(ny) > 0.6;
        this.v(x + X * w / 2, y + h / 2 + py * h / 2, z + Z * d / 2, nx, ny, nz, Math.abs(nx) > 0.8 ? Z * d / 2 : X * w / 2, up ? Z * d / 2 : py * h / 2, m);
      }
    }
    // (its underside's never seen: it lies on something)
    for (let j = 1; j < rows; j++) for (let k = 0; k < seg; k++) { const i = b + j * (seg + 1) + k, n = i + seg + 1; this.tri(i, n, i + 1); if (j < rows - 1) this.tri(i + 1, n, n + 1); }
  }

  /** a roll lying along z, from z0 to z1 (a sofa's arm), its ends shut */
  roll(x: number, y: number, z0: number, z1: number, r: number, m: Mat, seg = 10): void {
    seg = this.sides(seg);
    this.grow((seg + 1) * 2 + (seg + 1) * 2, seg * 12);
    const b = this.nv;
    for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); this.v(x + c * r, y + s * r, z0, c, s, 0, a * r, z0, m); this.v(x + c * r, y + s * r, z1, c, s, 0, a * r, z1, m); }
    for (let k = 0; k < seg; k++) { const i = b + k * 2; this.tri(i, i + 2, i + 3); this.tri(i, i + 3, i + 1); }
    const o = this.v(x, y, z1, 0, 0, 1, 0, 0, m);
    for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2; this.v(x + Math.cos(a) * r, y + Math.sin(a) * r, z1, 0, 0, 1, Math.cos(a) * r, Math.sin(a) * r, m); }
    for (let k = 0; k < seg; k++) this.tri(o, o + 1 + k, o + 2 + k);
  }

  /** an upright cylinder or cone on (x, y, z) */
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, seg: number, m: Mat, cap = true): void {
    seg = this.sides(seg);
    this.grow(seg * 2 + 2 + (cap ? seg + 1 : 0), seg * 6 + (cap ? seg * 3 : 0));
    const b = this.nv, sl = (r0 - r1) / Math.max(h, 1e-3), nl = Math.hypot(1, sl);
    for (let k = 0; k <= seg; k++) {
      const a = k / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), u = a * Math.max(r0, r1);
      this.v(x + c * r0, y, z + s * r0, c / nl, sl / nl, s / nl, u, 0, m); this.v(x + c * r1, y + h, z + s * r1, c / nl, sl / nl, s / nl, u, h, m);
    }
    for (let k = 0; k < seg; k++) { const i = b + k * 2; this.tri(i, i + 1, i + 3); this.tri(i, i + 3, i + 2); }
    if (cap && r1 > 0.005) {
      const c0 = this.v(x, y + h, z, 0, 1, 0, 0, 0, m);
      for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2; this.v(x + Math.cos(a) * r1, y + h, z + Math.sin(a) * r1, 0, 1, 0, Math.cos(a) * r1, Math.sin(a) * r1, m); }
      for (let k = 0; k < seg; k++) this.tri(c0, c0 + 1 + (k + 1) % seg, c0 + 1 + k);
    }
  }

  /** a disc looking down (a lamp's face) */
  disc(x: number, y: number, z: number, r: number, seg: number, m: Mat): void {
    seg = this.sides(seg);
    this.grow(seg + 1, seg * 3);
    const c0 = this.v(x, y, z, 0, -1, 0, 0, 0, m);
    for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2; this.v(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, -1, 0, 0, 0, m); }
    for (let k = 0; k < seg; k++) this.tri(c0, c0 + 1 + k, c0 + 1 + (k + 1) % seg);
  }

  /** a ball (or, `lo` over −1, the part of it over that height) */
  ball(x: number, y: number, z: number, r: number, m: Mat, seg = 8, squash = 1, lo = -1): void {
    seg = this.sides(seg);
    const rows = Math.max(3, Math.round(seg * 0.6)), b0 = this.nv, t0 = Math.asin(Math.max(-1, lo)), dt = (Math.PI / 2 - t0) / rows;
    this.grow((rows + 1) * (seg + 1), rows * seg * 6);
    for (let j = 0; j <= rows; j++) { const t = t0 + dt * j, c = Math.cos(t), s = Math.sin(t); for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2; this.v(x + Math.cos(a) * c * r, y + s * r * squash, z + Math.sin(a) * c * r, Math.cos(a) * c, s, Math.sin(a) * c, a * r, t * r, m); } }
    for (let j = 0; j < rows; j++) for (let k = 0; k < seg; k++) { const i = b0 + j * (seg + 1) + k, n = i + seg + 1; if (j < rows - 1) this.tri(i, n, n + 1); if (j || lo > -1) this.tri(i, n + 1, i + 1); }
  }

  /** a bar from one point to another, square, `t` thick */
  bar(a: readonly [number, number, number], b: readonly [number, number, number], t: number, m: Mat): void {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1, u = [dx / L, dy / L, dz / L] as const;
    let s: [number, number, number] = [-u[2], 0, u[0]];
    const sl = Math.hypot(s[0], s[2]);
    s = sl < 1e-3 ? [1, 0, 0] : [s[0] / sl, 0, s[2] / sl];
    const w = [u[1] * s[2] - u[2] * s[1], u[2] * s[0] - u[0] * s[2], u[0] * s[1] - u[1] * s[0]] as const, h = t / 2;
    const p = (q: readonly number[], i: number, j: number) => [q[0]! + s[0] * h * i + w[0] * h * j, q[1]! + s[1] * h * i + w[1] * h * j, q[2]! + s[2] * h * i + w[2] * h * j];
    // (a phone's thin ones have three faces: one up or out, two meeting behind it)
    if (this.lite && t < 0.05) { this.quad(p(a, -1, 1), p(b, -1, 1), p(b, 1, 1), p(a, 1, 1), m); this.quad(p(a, 1, 1), p(b, 1, 1), p(b, 0, -1), p(a, 0, -1), m); this.quad(p(a, 0, -1), p(b, 0, -1), p(b, -1, 1), p(a, -1, 1), m); return; }
    this.quad(p(a, -1, 1), p(b, -1, 1), p(b, 1, 1), p(a, 1, 1), m); this.quad(p(a, 1, -1), p(b, 1, -1), p(b, -1, -1), p(a, -1, -1), m);
    this.quad(p(a, 1, 1), p(b, 1, 1), p(b, 1, -1), p(a, 1, -1), m); this.quad(p(a, -1, -1), p(b, -1, -1), p(b, -1, 1), p(a, -1, 1), m);
  }

  /** a level polygon at y, looking up or down, its corners dark by their distance from the room's walls */
  flat(poly: P2[], tris: number[], y: number, up: boolean, m: Mat, ao: (x: number, z: number) => number, uv?: (x: number, z: number) => P2): void {
    this.grow(poly.length, tris.length);
    const b = this.nv, n = up ? 1 : -1;
    for (const [x, z] of poly) { const t = uv ? uv(x, z) : [x, z] as P2; this.v(x, y, z, 0, n, 0, t[0], t[1], m, ao(x, z)); }
    for (let k = 0; k < tris.length; k += 3) {
      const p = poly[tris[k]!]!, q = poly[tris[k + 1]!]!, r = poly[tris[k + 2]!]!, ccw = (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]) > 0;
      if (ccw === up) this.tri(b + tris[k]!, b + tris[k + 1]!, b + tris[k + 2]!); else this.tri(b + tris[k]!, b + tris[k + 2]!, b + tris[k + 1]!);
    }
  }

  /** what's been written, copied out (null: nothing) */
  arrays(): InteriorArrays | null {
    if (!this.ni) return null;
    const n = this.nv, p = this.pos, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = 0; k < n; k++) for (let q = 0; q < 3; q++) { const v = p[k * 3 + q]!; if (v < b[q]!) b[q] = v; if (v > b[q + 3]!) b[q + 3] = v; }
    return {
      pos: p.slice(0, n * 3), nor: this.nor.slice(0, n * 3), col: this.col.slice(0, n * 3), uv: this.uv.slice(0, n * 2), surf: this.surf.slice(0, n * 4), lit: this.lit.slice(0, n * 4),
      idx: n > 65535 ? this.idx.slice(0, this.ni) : Uint16Array.from(this.idx.subarray(0, this.ni)), box: b,
    };
  }
}
