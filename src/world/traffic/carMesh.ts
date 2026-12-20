import * as THREE from "three";

/**
 * A small mesh builder for the vehicles' smooth bodies: lofted skins with smooth normals and crisp
 * colour edges (each face carries its own colour, the corners their surface's normal), rounded boxes,
 * flat rounded panels, tubes and lathes. What it makes carries the Kit's attributes (position, normal,
 * color, aFx: glow and gloss) so the Kit's material can draw it, and `aPart`: what each face is
 * (paint, glass, a lamp…), which the vehicles' own material (carMaterial.ts) lights and reflects.
 *
 * Frame: the vehicle's (front +z, +x its left, ground y = 0).
 */

/** What a face is. */
export const PART = {
  /** its colour as made (trim, rubber, plastic, the underside) */
  BAKED: 0,
  /** the body's paint (a traffic instance may repaint it) */
  PAINT: 1,
  GLASS: 2,
  /** a headlamp's bulb or projector: lit when the lights are on */
  HEAD: 3,
  /** the daytime running light / position light strip */
  DRL: 4,
  /** tail lamp: dim red with the lights on, bright on the brake */
  TAIL: 5,
  /** the centre high-mounted stop lamp: brake only */
  BRAKE: 6,
  REVERSE: 7,
  /** indicators, the vehicle's left (+x) and right */
  IND_L: 8,
  IND_R: 9,
  /** polished metal: chrome, a lamp's reflector */
  CHROME: 10,
  /** the cabin's inside (dark, matt) */
  INTERIOR: 11,
  /** a lamp's clear outer lens (glossy) */
  LENS: 12,
  /** a lit sign (a taxi's roof sign, a bus's destination board): lit at night */
  SIGN: 13,
  /** brushed stainless steel, unpainted (the Cybertruck's body): metallic, blurred reflections, a fine grain along it */
  STEEL: 14,
} as const;
export type Part = (typeof PART)[keyof typeof PART];

export type V3 = [number, number, number];

/** How a face looks: colour, what it is, gloss (0 … 1; for paint, how metallic), glow at night (0 … 1). */
export interface Look { color: string; part?: Part; gloss?: number; glow?: number }

const _c = new THREE.Color();

/** A lamp, for its glow: where (model frame), which way it shines, how big, and what it is. */
export interface LampSpot { p: V3; dir: V3; size: number; part: Part }

export class CarMesh {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly fx: number[] = [];
  readonly part: number[] = [];
  readonly idx: number[] = [];
  /** lamps placed, for their glow */
  readonly lamps: LampSpot[] = [];
  private r = 1; private g = 1; private b = 1; private gl = 0; private gs = 0; private pt = 0;

  look(l: Look): this {
    _c.set(l.color);
    this.r = _c.r; this.g = _c.g; this.b = _c.b;
    this.pt = l.part ?? PART.BAKED;
    this.gs = l.gloss ?? (this.pt === PART.GLASS ? 0.95 : this.pt === PART.CHROME || this.pt === PART.LENS ? 0.8 : 0);
    this.gl = l.glow !== undefined ? 0.5 * Math.min(1, l.glow) : 0;
    return this;
  }

  /** a corner */
  v(p: V3, n: V3): number {
    this.pos.push(p[0], p[1], p[2]);
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.nor.push(n[0] / l, n[1] / l, n[2] / l);
    this.col.push(this.r, this.g, this.b);
    this.fx.push(this.gl, this.gs);
    this.part.push(this.pt);
    return this.pos.length / 3 - 1;
  }

  /** A triangle, corners anticlockwise seen from the front; flat unless normals are given. */
  tri(a: V3, b: V3, c: V3, na?: V3, nb?: V3, nc?: V3): void {
    const n = na ? null : faceNormal(a, b, c);
    const i = this.v(a, na ?? n!);
    this.v(b, nb ?? n!); this.v(c, nc ?? n!);
    this.idx.push(i, i + 1, i + 2);
  }

  /** A four-cornered face, anticlockwise seen from the front; flat unless normals are given. */
  quad(a: V3, b: V3, c: V3, d: V3, na?: V3, nb?: V3, nc?: V3, nd?: V3): void {
    const n = na ? null : faceNormal(a, b, c, d);
    const i = this.v(a, na ?? n!);
    this.v(b, nb ?? n!); this.v(c, nc ?? n!); this.v(d, nd ?? n!);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /**
   * A grid of corners P[i][j] (rows i, columns j) as a skin: smooth normals from the grid itself,
   * each cell's look chosen by `style(i, j)` (null leaves the cell out). The skin's front is the side
   * that (P[i][j+1] − P[i][j]) × (P[i+1][j] − P[i][j]) points to; `flip` turns it round.
   * `wrap`: the columns close round (j = last joins j = 0).
   */
  grid(P: V3[][], style: (i: number, j: number) => Look | null, o: { flip?: boolean; wrap?: boolean; normals?: V3[][] } = {}): void {
    const rows = P.length, cols = P[0]!.length;
    const N = o.normals ?? gridNormals(P, !!o.wrap, !!o.flip);
    const jEnd = o.wrap ? cols : cols - 1;
    for (let i = 0; i < rows - 1; i++) {
      for (let j = 0; j < jEnd; j++) {
        const s = style(i, j);
        if (!s) continue;
        const j1 = (j + 1) % cols;
        const a = P[i]![j]!, b = P[i]![j1]!, c = P[i + 1]![j1]!, d = P[i + 1]![j]!;
        if (degenerate(a, b, c, d)) continue;
        this.look(s);
        if (o.flip) this.quad(a, d, c, b, N[i]![j]!, N[i + 1]![j]!, N[i + 1]![j1]!, N[i]![j1]!);
        else this.quad(a, b, c, d, N[i]![j]!, N[i]![j1]!, N[i + 1]![j1]!, N[i + 1]![j]!);
      }
    }
  }

  /** A flat fan closing a ring of corners (an end cap), facing `n`. */
  cap(ring: V3[], n: V3, l: Look): void {
    this.look(l);
    let cx = 0, cy = 0, cz = 0;
    for (const p of ring) { cx += p[0]; cy += p[1]; cz += p[2]; }
    const c: V3 = [cx / ring.length, cy / ring.length, cz / ring.length];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-5) continue;
      const fn = faceNormal(c, a, b);
      if (fn[0] * n[0] + fn[1] * n[1] + fn[2] * n[2] >= 0) this.tri(c, a, b, n, n, n);
      else this.tri(c, b, a, n, n, n);
    }
  }

  /**
   * A box with rounded edges: centre, half sizes, the rounding's radius, turned by `yaw` (about y)
   * then `pitch` (about its own x). `k` steps round each rounded edge. `faces`: which of its faces to
   * draw (all if left out) as a mask: 1 +x, 2 −x, 4 +y, 8 −y, 16 +z, 32 −z (a face's rounded edges
   * go with it).
   */
  rbox(c: V3, h: V3, r: number, l: Look, o: { yaw?: number; pitch?: number; roll?: number; k?: number; faces?: number } = {}): void {
    const k = o.k ?? 2;
    r = Math.min(r, h[0], h[1], h[2]);
    const ix = h[0] - r, iy = h[1] - r, iz = h[2] - r;
    // latitude rows: south pole … equator (twice) … north pole; longitude columns round, each quadrant k steps, its first column twice
    const lat: [number, number][] = [];
    for (let s = 0; s <= k; s++) lat.push([-Math.PI / 2 + (s / k) * (Math.PI / 2), -1]);
    for (let s = 0; s <= k; s++) lat.push([(s / k) * (Math.PI / 2), 1]);
    const lon: [number, number, number][] = [];
    for (let q = 0; q < 4; q++) for (let s = 0; s <= k; s++) {
      const a = (q + s / k) * (Math.PI / 2);
      lon.push([a, q === 0 || q === 3 ? 1 : -1, q < 2 ? 1 : -1]);
    }
    const P: V3[][] = [], N: V3[][] = [];
    const cy = Math.cos(o.yaw ?? 0), sy = Math.sin(o.yaw ?? 0), cpch = Math.cos(o.pitch ?? 0), sp = Math.sin(o.pitch ?? 0);
    const cr = Math.cos(o.roll ?? 0), sr = Math.sin(o.roll ?? 0);
    const turn = (v: V3): V3 => {
      // roll about z, pitch about x, then yaw about y
      const x0 = v[0] * cr - v[1] * sr, y0 = v[0] * sr + v[1] * cr, z0 = v[2];
      const y1 = y0 * cpch - z0 * sp, z1 = y0 * sp + z0 * cpch;
      return [x0 * cy + z1 * sy, y1, -x0 * sy + z1 * cy];
    };
    for (const [la, ys] of lat) {
      const rowP: V3[] = [], rowN: V3[] = [];
      for (const [lo, xs, zs] of lon) {
        // (x = cos·cos, z = cos·sin: longitude 0 points +x, a quarter +z)
        const nx = Math.cos(la) * Math.cos(lo), ny = Math.sin(la), nz = Math.cos(la) * Math.sin(lo);
        const p: V3 = [xs * ix + r * nx, ys * iy + r * ny, zs * iz + r * nz];
        const tp = turn(p), tn = turn([nx, ny, nz]);
        rowP.push([c[0] + tp[0], c[1] + tp[1], c[2] + tp[2]]);
        rowN.push(tn);
      }
      P.push(rowP); N.push(rowN);
    }
    const mask = o.faces ?? 63;
    // (a cell's direction: which face it belongs to, by its middle's normal)
    this.grid(P, (i, j) => {
      if (mask === 63) return l;
      const la = (lat[i]![0] + lat[i + 1]![0]) / 2, lo = (lon[j]![0] + lon[(j + 1) % lon.length]![0]) / 2;
      const nx = Math.cos(la) * Math.cos(lo), ny = Math.sin(la), nz = Math.cos(la) * Math.sin(lo);
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      const bit = ax >= ay && ax >= az ? (nx > 0 ? 1 : 2) : ay >= az ? (ny > 0 ? 4 : 8) : (nz > 0 ? 16 : 32);
      return mask & bit ? l : null;
    }, { normals: N, wrap: true, flip: true });
  }

  /** A plain box (sharp edges): centre, half sizes. */
  box(c: V3, h: V3, l: Look): void {
    this.look(l);
    const [x, y, z] = c, [a, b, d] = h;
    const p = (i: number, j: number, k: number): V3 => [x + i * a, y + j * b, z + k * d];
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1));
    this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1));
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1));
    this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1));
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1));
    this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1));
  }

  /**
   * A flat rounded rectangle lying in a plane: centre `c`, its across and up directions `u`, `w`
   * (unit), half sizes `hu`, `hw`, corner radius `r`. Faces along u × w. `k` steps a corner.
   */
  panel(c: V3, u: V3, w: V3, hu: number, hw: number, r: number, l: Look, k = 3): void {
    const ring = roundRect(hu, hw, r, k).map(([a, b]): V3 => [c[0] + u[0] * a + w[0] * b, c[1] + u[1] * a + w[1] * b, c[2] + u[2] * a + w[2] * b]);
    this.cap(ring, cross(u, w), l);
  }

  /** A panel on a face that looks along +z or −z (`facing`), at depth z: centre x, y, half sizes, corner radius. Mirrored to −x too if `pair`. */
  zpanel(z: number, facing: 1 | -1, x: number, y: number, hx: number, hy: number, r: number, l: Look, pair = false, k = 3): void {
    for (const s of pair ? [1, -1] : [1]) {
      if (pair && x === 0 && s < 0) continue;
      this.panel([s * x, y, z], [facing, 0, 0], [0, 1, 0], hx, hy, r, l, k);
    }
  }

  /** A tube along a path of points, `rad` round with `seg` sides; `closed` loops it. */
  tube(path: V3[], rad: number, l: Look, seg = 6, closed = false): void {
    const n = path.length;
    const rings: V3[][] = [];
    let prevN: V3 | null = null;
    for (let i = 0; i < n; i++) {
      const a = path[closed ? (i - 1 + n) % n : Math.max(0, i - 1)]!, b = path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!;
      const t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      // a normal square to the path, kept from the last ring's (no twist)
      let nn: V3 = prevN ?? (Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
      const d = nn[0] * t[0] + nn[1] * t[1] + nn[2] * t[2];
      nn = norm([nn[0] - t[0] * d, nn[1] - t[1] * d, nn[2] - t[2] * d]);
      prevN = nn;
      const bn = cross(t, nn);
      const ring: V3[] = [];
      for (let s = 0; s < seg; s++) {
        const an = (s / seg) * Math.PI * 2, ca = Math.cos(an) * rad, sa = Math.sin(an) * rad;
        const p = path[i]!;
        ring.push([p[0] + nn[0] * ca + bn[0] * sa, p[1] + nn[1] * ca + bn[1] * sa, p[2] + nn[2] * ca + bn[2] * sa]);
      }
      rings.push(ring);
    }
    if (closed) rings.push(rings[0]!);
    const N = rings.map((ring, i) => ring.map(p => { const c = path[i % n]!; return norm([p[0] - c[0], p[1] - c[1], p[2] - c[2]]); }));
    this.grid(rings, () => l, { wrap: true, normals: N });
  }

  /**
   * A lathe about an axis: a profile of [radius, along] points turned round `axis` (unit) from
   * `c`, `seg` sides; `up` fixes where round it starts. Faces outwards for a profile going along +.
   */
  lathe(c: V3, axis: V3, prof: [number, number][], seg: number, l: Look | ((i: number) => Look), flip = false): void {
    const up = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] as V3 : [1, 0, 0] as V3;
    const e1 = norm(cross(axis, up)), e2 = cross(axis, e1);
    const P: V3[][] = prof.map(([rad, t]) => {
      const row: V3[] = [];
      for (let s = 0; s < seg; s++) {
        const an = (s / seg) * Math.PI * 2, ca = Math.cos(an) * rad, sa = Math.sin(an) * rad;
        row.push([c[0] + axis[0] * t + e1[0] * ca + e2[0] * sa, c[1] + axis[1] * t + e1[1] * ca + e2[1] * sa, c[2] + axis[2] * t + e1[2] * ca + e2[2] * sa]);
      }
      return row;
    });
    this.grid(P, i => (typeof l === "function" ? l(i) : l), { wrap: true, flip });
  }

  /** Mirror everything made since `from` (corner index) across x = 0. */
  mirror(fromVert: number, fromIdx: number): void {
    const nv = this.pos.length / 3, base = nv - fromVert;
    for (let i = fromVert; i < nv; i++) {
      this.pos.push(-this.pos[i * 3]!, this.pos[i * 3 + 1]!, this.pos[i * 3 + 2]!);
      this.nor.push(-this.nor[i * 3]!, this.nor[i * 3 + 1]!, this.nor[i * 3 + 2]!);
      this.col.push(this.col[i * 3]!, this.col[i * 3 + 1]!, this.col[i * 3 + 2]!);
      this.fx.push(this.fx[i * 2]!, this.fx[i * 2 + 1]!);
      // (a left indicator mirrored is the right one)
      const p = this.part[i]!;
      this.part.push(p === PART.IND_L ? PART.IND_R : p === PART.IND_R ? PART.IND_L : p);
    }
    const ni = this.idx.length;
    for (let i = fromIdx; i < ni; i += 3) this.idx.push(this.idx[i]! + base, this.idx[i + 2]! + base, this.idx[i + 1]! + base);
  }

  /** Add another mesh's triangles whose part `keep` says to (its lamps too). */
  append(o: CarMesh, keep: (part: number) => boolean = () => true): void {
    const map = new Map<number, number>();
    for (let t = 0; t < o.idx.length; t += 3) {
      if (!keep(o.part[o.idx[t]!]!)) continue;
      for (let c = 0; c < 3; c++) {
        const i = o.idx[t + c]!;
        let j = map.get(i);
        if (j === undefined) {
          j = this.pos.length / 3;
          this.pos.push(o.pos[i * 3]!, o.pos[i * 3 + 1]!, o.pos[i * 3 + 2]!);
          this.nor.push(o.nor[i * 3]!, o.nor[i * 3 + 1]!, o.nor[i * 3 + 2]!);
          this.col.push(o.col[i * 3]!, o.col[i * 3 + 1]!, o.col[i * 3 + 2]!);
          this.fx.push(o.fx[i * 2]!, o.fx[i * 2 + 1]!);
          this.part.push(o.part[i]!);
          map.set(i, j);
        }
        this.idx.push(j);
      }
    }
    this.lamps.push(...o.lamps);
  }

  /**
   * Move the triangles made since index `fromIdx` whose middle `to` sends to another mesh into that
   * mesh (and the lamps whose spot it sends there too).
   */
  split(fromIdx: number, to: (c: V3) => CarMesh | null): void {
    const kept: number[] = [], moved = new Map<CarMesh, CarMesh>();
    const pick = (t: number[]) => {
      const c: V3 = [0, 0, 0];
      for (const i of t) { c[0] += this.pos[i * 3]! / 3; c[1] += this.pos[i * 3 + 1]! / 3; c[2] += this.pos[i * 3 + 2]! / 3; }
      return to(c);
    };
    for (let t = fromIdx; t < this.idx.length; t += 3) {
      const tri = [this.idx[t]!, this.idx[t + 1]!, this.idx[t + 2]!];
      const where = pick(tri);
      if (!where || where === this) { kept.push(...tri); continue; }
      let part = moved.get(where);
      if (!part) moved.set(where, part = new CarMesh());
      part.idx.push(...tri);
    }
    for (const [where, part] of moved) {
      // (the moved triangles, read from this mesh's corners)
      const map = new Map<number, number>();
      for (const i of part.idx) {
        let j = map.get(i);
        if (j === undefined) {
          j = where.pos.length / 3;
          where.pos.push(this.pos[i * 3]!, this.pos[i * 3 + 1]!, this.pos[i * 3 + 2]!);
          where.nor.push(this.nor[i * 3]!, this.nor[i * 3 + 1]!, this.nor[i * 3 + 2]!);
          where.col.push(this.col[i * 3]!, this.col[i * 3 + 1]!, this.col[i * 3 + 2]!);
          where.fx.push(this.fx[i * 2]!, this.fx[i * 2 + 1]!);
          where.part.push(this.part[i]!);
          map.set(i, j);
        }
        where.idx.push(j);
      }
    }
    this.idx.length = fromIdx;
    this.idx.push(...kept);
    for (let i = this.lamps.length - 1; i >= 0; i--) {
      const where = to(this.lamps[i]!.p);
      if (where && where !== this) where.lamps.push(...this.lamps.splice(i, 1));
    }
  }

  get vertCount(): number { return this.pos.length / 3; }
  get triCount(): number { return this.idx.length / 3; }

  /** Move and turn everything made since `fromVert` (yaw about y, then the offset). */
  shift(fromVert: number, d: V3, yaw = 0): void {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = fromVert; i < this.pos.length / 3; i++) {
      const x = this.pos[i * 3]!, z = this.pos[i * 3 + 2]!;
      this.pos[i * 3] = x * c + z * s + d[0];
      this.pos[i * 3 + 1] = this.pos[i * 3 + 1]! + d[1];
      this.pos[i * 3 + 2] = -x * s + z * c + d[2];
      const nx = this.nor[i * 3]!, nz = this.nor[i * 3 + 2]!;
      this.nor[i * 3] = nx * c + nz * s;
      this.nor[i * 3 + 2] = -nx * s + nz * c;
    }
  }

  /** Everything made, as a geometry with the Kit's attributes and `aPart`. `groups`: glass in a group of its own (after the rest). */
  geometry(groups = false): THREE.BufferGeometry {
    const n = this.pos.length / 3;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    const nor = new Int8Array(n * 3);
    for (let i = 0; i < n * 3; i++) nor[i] = Math.round(Math.max(-1, Math.min(1, this.nor[i]!)) * 127);
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true));
    const col = new Uint8Array(n * 3);
    for (let i = 0; i < n * 3; i++) col[i] = Math.round(Math.max(0, Math.min(1, this.col[i]!)) * 255);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
    const fx = new Uint8Array(n * 2);
    for (let i = 0; i < n * 2; i++) fx[i] = Math.round(Math.max(0, Math.min(1, this.fx[i]!)) * 255);
    g.setAttribute("aFx", new THREE.BufferAttribute(fx, 2, true));
    g.setAttribute("aPart", new THREE.BufferAttribute(Uint8Array.from(this.part), 1));
    let idx = this.idx;
    if (groups) {
      const solid: number[] = [], glass: number[] = [];
      for (let i = 0; i < idx.length; i += 3) (this.part[idx[i]!] === PART.GLASS ? glass : solid).push(idx[i]!, idx[i + 1]!, idx[i + 2]!);
      idx = [...solid, ...glass];
      g.addGroup(0, solid.length, 0);
      g.addGroup(solid.length, glass.length, 1);
    }
    g.setIndex(n > 65535 ? new THREE.BufferAttribute(Uint32Array.from(idx), 1) : new THREE.BufferAttribute(Uint16Array.from(idx), 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

// ---- small vector helpers -------------------------------------------------------------------------

export function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function norm(a: V3): V3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function faceNormal(a: V3, b: V3, c: V3, d?: V3): V3 {
  // (Newell's method: right for a slightly bent four-cornered face too)
  const pts = d ? [a, b, c, d] : [a, b, c];
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!, q = pts[(i + 1) % pts.length]!;
    nx += (p[1] - q[1]) * (p[2] + q[2]);
    ny += (p[2] - q[2]) * (p[0] + q[0]);
    nz += (p[0] - q[0]) * (p[1] + q[1]);
  }
  return norm([nx, ny, nz]);
}

function degenerate(a: V3, b: V3, c: V3, d: V3): boolean {
  const n = faceNormal(a, b, c, d);
  if (!Number.isFinite(n[0])) return true;
  // (area: half the length of the sum of the diagonals' cross product)
  const p = cross([c[0] - a[0], c[1] - a[1], c[2] - a[2]], [d[0] - b[0], d[1] - b[1], d[2] - b[2]]);
  return Math.hypot(p[0], p[1], p[2]) < 1e-7;
}

/** Smooth normals of a grid: from the rows and columns either side (skipping corners that coincide). */
function gridNormals(P: V3[][], wrap: boolean, flip: boolean): V3[][] {
  const rows = P.length, cols = P[0]!.length;
  const far = (i0: number, j0: number, di: number, dj: number): V3 => {
    // the nearest neighbour that isn't the same point, that way
    const p = P[i0]![j0]!;
    for (let s = 1; s < 4; s++) {
      let i = i0 + di * s, j = j0 + dj * s;
      if (wrap) j = ((j % cols) + cols) % cols;
      if (i < 0 || i >= rows || j < 0 || j >= cols) break;
      const q = P[i]![j]!;
      if (Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) > 1e-5) return q;
    }
    return p;
  };
  return P.map((row, i) => row.map((p, j) => {
    const jp = far(i, j, 0, 1), jm = far(i, j, 0, -1), ip = far(i, j, 1, 0), im = far(i, j, -1, 0);
    const tj: V3 = [jp[0] - jm[0], jp[1] - jm[1], jp[2] - jm[2]], ti: V3 = [ip[0] - im[0], ip[1] - im[1], ip[2] - im[2]];
    let n = cross(tj, ti);
    if (Math.hypot(n[0], n[1], n[2]) < 1e-9) n = [p[0], 0, 0];
    if (flip) n = [-n[0], -n[1], -n[2]];
    return norm(n);
  }));
}

/** A rounded rectangle's outline (anticlockwise), half sizes hu × hw, corner radius r, `k` steps a corner. */
export function roundRect(hu: number, hw: number, r: number, k = 3): [number, number][] {
  r = Math.min(r, hu, hw);
  const out: [number, number][] = [];
  const corners: [number, number, number][] = [[hu - r, -hw + r, -Math.PI / 2], [hu - r, hw - r, 0], [-hu + r, hw - r, Math.PI / 2], [-hu + r, -hw + r, Math.PI]];
  for (const [cx, cy, a0] of corners) {
    if (k <= 0 || r <= 0) { out.push([cx + Math.sign(Math.cos(a0 + Math.PI / 4)) * r, cy + Math.sign(Math.sin(a0 + Math.PI / 4)) * r]); continue; }
    for (let s = 0; s <= k; s++) {
      const a = a0 + (s / k) * (Math.PI / 2);
      out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  return out;
}

/**
 * A smooth curve through points (z, value), z descending or ascending, without overshoot
 * (monotone cubic, Fritsch–Carlson): its value at z, held flat beyond the ends.
 */
export function smoothCurve(pts: readonly [number, number][]): (z: number) => number {
  const p = [...pts].sort((a, b) => a[0] - b[0]);
  const n = p.length;
  if (n === 1) return () => p[0]![1];
  const x = p.map(q => q[0]), y = p.map(q => q[1]);
  const d: number[] = [], m: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((y[i + 1]! - y[i]!) / Math.max(1e-6, x[i + 1]! - x[i]!));
  m[0] = d[0]!; m[n - 1] = d[n - 2]!;
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i]! / d[i]!, b = m[i + 1]! / d[i]!, h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]!; m[i + 1] = t * b * d[i]!; }
  }
  return (z: number) => {
    if (z <= x[0]!) return y[0]!;
    if (z >= x[n - 1]!) return y[n - 1]!;
    let i = 0;
    while (i < n - 2 && z > x[i + 1]!) i++;
    const h = x[i + 1]! - x[i]!, t = (z - x[i]!) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i]! + (t3 - 2 * t2 + t) * h * m[i]! + (-2 * t3 + 3 * t2) * y[i + 1]! + (t3 - t2) * h * m[i + 1]!;
  };
}
