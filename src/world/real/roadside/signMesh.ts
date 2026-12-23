/**
 * The shapes the roadside's signs and speed cameras are made of. A thing (a post with its signs, a
 * gantry, a camera) is a `Part`: plain arrays in its own frame (+x right, +y up, +z its front, the
 * ground at 0), made once for each kind of it (`PartMaker`) and stamped wherever one stands, into one
 * mesh a patch of ground (`Batch`). No three.js here: the tests measure the parts too.
 *
 * A corner carries, besides its place and normal:
 * - `col`: its colour (sRGB) and, once stamped, a number of its sign's own (how it has weathered);
 * - `uv`: on a sign's face, where it is in the picture: the signs' fields, or the tile's lettering
 *   (0 … 1 of its own face in the part; made its place in the tile's picture as it's stamped);
 * - `sg`: what it is (`Kind`), how rough, how much metal, how brightly lit at night (0 … 255).
 * signMaterial.ts draws them all in one.
 */
export type V3 = readonly [number, number, number];
export type V2 = readonly [number, number];

/** what a corner's of: a plain surface; a face out of the signs' fields (its second ink black, or green); a lettered face; glass; a lamp */
export const Kind = { Plain: 0, Field: 1, FieldGreen: 2, Letter: 3, Glass: 4, Lamp: 5 } as const;

export interface Part {
  n: number;
  pos: Float32Array;
  nor: Int8Array;
  col: Uint8Array;
  uv: Float32Array;
  sg: Uint8Array;
  idx: Uint16Array;
  /** its lettered faces take one place each in the tile's picture, by their number here (255: none) */
  slot: Uint8Array;
}

export interface Look {
  /** "#rrggbb" */
  col: string;
  rough?: number;
  metal?: number;
  /** 0 … 1: lit at night */
  glow?: number;
  kind?: number;
}

const sn = (v: number): number => Math.round(Math.max(-1, Math.min(1, v)) * 127);
const un = (v: number): number => Math.round(Math.max(0, Math.min(1, v)) * 255);
const RGB = new Map<string, V3>();
const rgb = (c: string): V3 => {
  let v = RGB.get(c);
  if (!v) RGB.set(c, v = [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
  return v;
};
const TAU = Math.PI * 2;

export class PartMaker {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly uv: number[] = [];
  private readonly sg: number[] = [];
  private readonly idx: number[] = [];
  private readonly slot: number[] = [];
  /** the frame what follows is made in: moved, then turned about y */
  private ox = 0; private oy = 0; private oz = 0; private c = 1; private s = 0;

  in(x: number, y: number, z: number, yaw: number, make: () => void): void {
    const { ox, oy, oz, c, s } = this;
    this.ox = ox + x * c + z * s; this.oy = oy + y; this.oz = oz - x * s + z * c;
    this.c = c * Math.cos(yaw) - s * Math.sin(yaw); this.s = s * Math.cos(yaw) + c * Math.sin(yaw);
    try { make(); } finally { this.ox = ox; this.oy = oy; this.oz = oz; this.c = c; this.s = s; }
  }

  /** a corner; its number */
  v(p: V3, n: V3, l: Look, u = 0, v = 0, slot = 255): number {
    const { c, s } = this;
    this.pos.push(this.ox + p[0] * c + p[2] * s, this.oy + p[1], this.oz - p[0] * s + p[2] * c);
    this.nor.push(sn(n[0] * c + n[2] * s), sn(n[1]), sn(-n[0] * s + n[2] * c));
    const k = rgb(l.col);
    this.col.push(k[0], k[1], k[2]);
    this.uv.push(u, v);
    this.sg.push((l.kind ?? Kind.Plain) * 16, un(l.rough ?? 0.6), un(l.metal ?? 0), un(l.glow ?? 0));
    this.slot.push(slot);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }

  /** a flat face through four corners, anticlockwise from its front */
  quad(a: V3, b: V3, c: V3, d: V3, l: Look): void {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
    const n: V3 = unit([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
    const i = this.v(a, n, l); this.v(b, n, l); this.v(c, n, l); this.v(d, n, l);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** a box: its middle across, its foot, its middle deep; `open`: faces left out ("b" its foot, "t" its top, "k" its back) */
  box(x: number, y: number, z: number, w: number, h: number, d: number, l: Look, open = ""): void {
    const a = x - w / 2, b = x + w / 2, y1 = y + h, p = z - d / 2, q = z + d / 2;
    this.quad([a, y, q], [b, y, q], [b, y1, q], [a, y1, q], l);
    if (!open.includes("k")) this.quad([b, y, p], [a, y, p], [a, y1, p], [b, y1, p], l);
    this.quad([b, y, q], [b, y, p], [b, y1, p], [b, y1, q], l);
    this.quad([a, y, p], [a, y, q], [a, y1, q], [a, y1, p], l);
    if (!open.includes("t")) this.quad([a, y1, q], [b, y1, q], [b, y1, p], [a, y1, p], l);
    if (!open.includes("b")) this.quad([a, y, p], [b, y, p], [b, y, q], [a, y, q], l);
  }

  /** a square bar from a to b, `t` across (`tall`: the other way, if not the same), without its ends */
  bar(a: V3, b: V3, t: number, l: Look, tall = t, ends = false): void {
    const u = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    let sx = -u[2], sz = u[0];
    const k = Math.hypot(sx, sz);
    if (k < 1e-4) { sx = 1; sz = 0; } else { sx /= k; sz /= k; }
    const tx = u[1] * sz, ty = u[2] * sx - u[0] * sz, tz = -u[1] * sx, hw = t / 2, ht = tall / 2;
    const p = (e: V3, i: number, j: number): V3 => [e[0] + sx * hw * i + tx * ht * j, e[1] + ty * ht * j, e[2] + sz * hw * i + tz * ht * j];
    this.quad(p(a, -1, -1), p(b, -1, -1), p(b, -1, 1), p(a, -1, 1), l);
    this.quad(p(a, 1, 1), p(b, 1, 1), p(b, 1, -1), p(a, 1, -1), l);
    this.quad(p(a, -1, 1), p(b, -1, 1), p(b, 1, 1), p(a, 1, 1), l);
    this.quad(p(a, 1, -1), p(b, 1, -1), p(b, -1, -1), p(a, -1, -1), l);
    if (ends) { this.quad(p(a, -1, -1), p(a, -1, 1), p(a, 1, 1), p(a, 1, -1), l); this.quad(p(b, -1, 1), p(b, -1, -1), p(b, 1, -1), p(b, 1, 1), l); }
  }

  /** a round tube along y, z or x: (x, y, z) the middle of its first end, its radius there and at the other, its length; capped at the far end (`caps` 2: both) */
  tube(x: number, y: number, z: number, r0: number, r1: number, h: number, seg: number, l: Look, o: { axis?: "x" | "y" | "z"; caps?: 0 | 1 | 2; from?: number; to?: number } = {}): void {
    const ax = o.axis ?? "y", a0 = o.from ?? 0, a1 = o.to ?? TAU, slope = (r0 - r1) / (h || 1), k = 1 / Math.hypot(1, slope);
    const put = (c: number, s: number, up: number): V3 => ax === "y" ? [x + c, y + up, z - s] : ax === "z" ? [x + c, y + s, z + up] : [x + up, y + c, z + s];
    const dir = (c: number, s: number, up: number): V3 => ax === "y" ? [c, up, -s] : ax === "z" ? [c, s, up] : [up, c, s];
    let was = -1;
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (a1 - a0) * i / seg, c = Math.cos(a), s = Math.sin(a), n = dir(c * k, s * k, slope * k);
      const v = this.v(put(c * r0, s * r0, 0), n, l);
      this.v(put(c * r1, s * r1, h), n, l);
      if (was >= 0) this.idx.push(was, v, v + 1, was, v + 1, was + 1);
      was = v;
    }
    for (const [on, up, r, f] of [[o.caps !== 0, h, r1, 1], [o.caps === 2, 0, r0, -1]] as const) {
      if (!on || r < 1e-4) continue;
      const n = dir(0, 0, f), m = this.v(put(0, 0, up), n, l);
      for (let i = 0; i <= seg; i++) { const a = i / seg * TAU; this.v(put(Math.cos(a) * r, Math.sin(a) * r, up), n, l); }
      for (let i = 0; i < seg; i++) if (f > 0) this.idx.push(m, m + 1 + i, m + 2 + i); else this.idx.push(m, m + 2 + i, m + 1 + i);
    }
  }

  /** a dome on a tube's end (a post's cap) */
  dome(x: number, y: number, z: number, r: number, h: number, seg: number, l: Look): void {
    this.tube(x, y, z, r, r * 0.72, h * 0.62, seg, l, { caps: 0 });
    this.tube(x, y + h * 0.62, z, r * 0.72, 0, h * 0.38, seg, l, { caps: 0 });
  }

  /**
   * A flat outline (anticlockwise from its front) filled, facing +z or (`back`) −z. `at`: where each
   * corner is in its picture; `slot`: of the lettered faces, which.
   */
  sheet(out: readonly V2[], z: number, l: Look, back = false, at?: (x: number, y: number) => V2, slot = 255): void {
    let cx = 0, cy = 0;
    for (const p of out) { cx += p[0] / out.length; cy += p[1] / out.length; }
    const n: V3 = [0, 0, back ? -1 : 1], put = (x: number, y: number) => { const t = at?.(x, y); return this.v([x, y, z], n, l, t?.[0], t?.[1], slot); };
    const m = put(cx, cy), k = out.length;
    for (const p of out) put(p[0], p[1]);
    for (let i = 0; i < k; i++) { const a = m + 1 + i, b = m + 1 + (i + 1) % k; if (back) this.idx.push(m, b, a); else this.idx.push(m, a, b); }
  }

  /** a band round an outline from one depth to another (`in0`, `in1`: drawn in by so much at each), its normals outwards (`inside`: inwards); smooth where the outline bends gently */
  band(out: readonly V2[], z0: number, in0: number, z1: number, in1: number, l: Look, inside = false): void {
    const k = out.length, A = in0 ? inset(out, in0) : out, B = in1 ? inset(out, in1) : out, f = inside ? -1 : 1;
    const dz = z1 - z0, din = in1 - in0;
    for (let i = 0; i < k; i++) {
      const j = (i + 1) % k;
      const nOf = (at: number): V3 => {
        const p = out[(at + k - 1) % k]!, q = out[at]!, r = out[(at + 1) % k]!, e0 = unit2(q[0] - p[0], q[1] - p[1]), e1 = unit2(r[0] - q[0], r[1] - q[1]), own = unit2(out[j]![0] - out[i]![0], out[j]![1] - out[i]![1]);
        // (a sharp corner keeps each side's own)
        const e = e0[0] * e1[0] + e0[1] * e1[1] > 0.8 ? unit2(e0[0] + e1[0], e0[1] + e1[1]) : own;
        // (out of the band's own slope: dz back for din inwards)
        const u = unit([e[1] * Math.abs(dz), -e[0] * Math.abs(dz), dz < 0 ? -din : din]);
        return dz === 0 ? [0, 0, din > 0 === inside ? 1 : -1] : [u[0] * f, u[1] * f, u[2] * f];
      };
      const na = nOf(i), nb = nOf(j);
      const a = this.v([A[i]![0], A[i]![1], z0], na, l), b = this.v([A[j]![0], A[j]![1], z0], nb, l), c = this.v([B[j]![0], B[j]![1], z1], nb, l), d = this.v([B[i]![0], B[i]![1], z1], na, l);
      // (whichever way round faces the way its normal does)
      const P = this.pos, at = (q: number, e: number) => P[q * 3 + e]! - P[a * 3 + e]!;
      const nx = at(b, 1) * at(c, 2) - at(b, 2) * at(c, 1), ny = at(b, 2) * at(c, 0) - at(b, 0) * at(c, 2), nz = at(b, 0) * at(c, 1) - at(b, 1) * at(c, 0), N = this.nor;
      if (nx * N[a * 3]! + ny * N[a * 3 + 1]! + nz * N[a * 3 + 2]! > 0) this.idx.push(a, b, c, a, c, d); else this.idx.push(a, d, c, a, c, b);
    }
  }

  done(): Part {
    const n = this.pos.length / 3;
    return { n, pos: new Float32Array(this.pos), nor: new Int8Array(this.nor), col: new Uint8Array(this.col), uv: new Float32Array(this.uv), sg: new Uint8Array(this.sg), idx: new Uint16Array(this.idx), slot: new Uint8Array(this.slot) };
  }
}

const unit = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const unit2 = (x: number, y: number): V2 => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

/** an outline drawn in by d all round */
export function inset(out: readonly V2[], d: number): V2[] {
  const k = out.length;
  return out.map((q, i) => {
    const p = out[(i + k - 1) % k]!, r = out[(i + 1) % k]!, a = unit2(q[0] - p[0], q[1] - p[1]), b = unit2(r[0] - q[0], r[1] - q[1]);
    // (inwards of an anticlockwise edge: to its left)
    const nx = -a[1] - b[1], ny = a[0] + b[0], l2 = nx * nx + ny * ny || 1, k2 = 2 * d / l2;
    return [q[0] + nx * k2, q[1] + ny * k2];
  });
}

/** a polygon with its corners rounded by r (`n` pieces each) */
export function rounded(pts: readonly V2[], r: number, n: number): V2[] {
  const out: V2[] = [], k = pts.length;
  pts.forEach((q, i) => {
    const p = pts[(i + k - 1) % k]!, s = pts[(i + 1) % k]!, a = unit2(p[0] - q[0], p[1] - q[1]), b = unit2(s[0] - q[0], s[1] - q[1]);
    const half = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) / 2, t = r / Math.tan(half), m = unit2(a[0] + b[0], a[1] + b[1]), c: V2 = [q[0] + m[0] * r / Math.sin(half), q[1] + m[1] * r / Math.sin(half)];
    const a0 = Math.atan2(q[1] + a[1] * t - c[1], q[0] + a[0] * t - c[0]);
    let da = Math.atan2(q[1] + b[1] * t - c[1], q[0] + b[0] * t - c[0]) - a0;
    while (da < -Math.PI) da += TAU;
    while (da > Math.PI) da -= TAU;
    for (let j = 0; j <= n; j++) { const g = a0 + da * j / n; out.push([c[0] + Math.cos(g) * r, c[1] + Math.sin(g) * r]); }
  });
  return out;
}

/** where a part's put: its place and turn, a number of its own (0 … 255), and where its lettered faces' pictures are (u0, v0, u1, v1), by slot */
export interface Stamp { part: Part; x: number; y: number; z: number; yaw: number; seed: number; rects?: readonly (readonly [number, number, number, number])[] }

/** a batch's corners, ready for the graphics card (`uv` 0 … 65535 of the picture; places from the batch's origin) */
export interface BatchArrays { pos: Float32Array; nor: Int8Array; col: Uint8Array; uv: Uint16Array; sg: Uint8Array; idx: Uint16Array | Uint32Array }

/** The stamps joined into one mesh's arrays, places from `origin`. */
export function join(stamps: readonly Stamp[], origin: V2): BatchArrays | null {
  const steps = joining(stamps, origin);
  for (;;) { const r = steps.next(); if (r.done) return r.value; }
}

/** The same, a stamp a step, so that it can be spread over frames. */
export function* joining(stamps: readonly Stamp[], origin: V2): Generator<void, BatchArrays | null, unknown> {
  let n = 0, m = 0;
  for (const s of stamps) { n += s.part.n; m += s.part.idx.length; }
  if (!m) return null;
  const out: BatchArrays = { pos: new Float32Array(n * 3), nor: new Int8Array(n * 4), col: new Uint8Array(n * 4), uv: new Uint16Array(n * 2), sg: new Uint8Array(n * 4), idx: n > 65535 ? new Uint32Array(m) : new Uint16Array(m) };
  let at = 0, i = 0;
  for (const t of stamps) {
    const p = t.part, c = Math.cos(t.yaw), s = Math.sin(t.yaw), x = t.x - origin[0], z = t.z - origin[1];
    for (let q = 0; q < p.idx.length; q++) out.idx[i++] = p.idx[q]! + at;
    for (let v = 0; v < p.n; v++) {
      const a = v * 3, b = (at + v) * 3, d = (at + v) * 4, px = p.pos[a]!, pz = p.pos[a + 2]!, nx = p.nor[a]!, nz = p.nor[a + 2]!;
      out.pos[b] = x + px * c + pz * s; out.pos[b + 1] = t.y + p.pos[a + 1]!; out.pos[b + 2] = z - px * s + pz * c;
      out.nor[d] = nx * c + nz * s; out.nor[d + 1] = p.nor[a + 1]!; out.nor[d + 2] = -nx * s + nz * c;
      out.col[d] = p.col[a]!; out.col[d + 1] = p.col[a + 1]!; out.col[d + 2] = p.col[a + 2]!; out.col[d + 3] = t.seed;
      let u = p.uv[v * 2]!, w = p.uv[v * 2 + 1]!;
      const r = p.slot[v]! < 255 ? t.rects?.[p.slot[v]!] : undefined;
      if (r) { u = r[0] + (r[2] - r[0]) * u; w = r[1] + (r[3] - r[1]) * w; }
      out.uv[(at + v) * 2] = Math.round(u * 65535); out.uv[(at + v) * 2 + 1] = Math.round(w * 65535);
      out.sg[d] = p.sg[v * 4]!; out.sg[d + 1] = p.sg[v * 4 + 1]!; out.sg[d + 2] = p.sg[v * 4 + 2]!; out.sg[d + 3] = p.sg[v * 4 + 3]!;
    }
    at += p.n;
    yield;
  }
  return out;
}
