import * as THREE from "three";
import { roadAttributes, roadMaterial, surfaceOf } from "../roadLook";

export type P2 = [number, number];
const CELL = 192;

/** How far along a line each of its points is, m. */
export function lengths(pts: P2[]): number[] {
  const out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return out;
}

/** The point `s` metres along a line, and which way the line's going there: x, z, dx, dz. */
export function along(pts: P2[], len: number[], s: number): [number, number, number, number] {
  s = Math.max(0, Math.min(len[len.length - 1]!, s));
  let i = 1;
  while (i < pts.length - 1 && len[i]! < s) i++;
  const a = pts[i - 1]!, b = pts[i]!, l = len[i]! - len[i - 1]! || 1, t = (s - len[i - 1]!) / l;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

/** The same line, with a point every `step` metres or so. */
export function resample(pts: P2[], step: number): P2[] {
  const len = lengths(pts), total = len[len.length - 1]!, n = Math.max(1, Math.round(total / step));
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) { const p = along(pts, len, total * i / n); out.push([p[0], p[1]]); }
  return out;
}

/** The part of a line from `from` to `to` metres along it. */
export function slice(pts: P2[], from: number, to: number): P2[] {
  const len = lengths(pts), out: P2[] = [];
  const a = along(pts, len, from), b = along(pts, len, to);
  out.push([a[0], a[1]]);
  for (let i = 0; i < pts.length; i++) if (len[i]! > from + 0.5 && len[i]! < to - 0.5) out.push(pts[i]!);
  out.push([b[0], b[1]]);
  return out;
}

/** Where two lines cross: how far along the first, for each crossing. */
export function crossings(a: P2[], b: P2[]): number[] {
  const la = lengths(a), out: number[] = [];
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    const [x1, z1] = a[i - 1]!, [x2, z2] = a[i]!, [x3, z3] = b[j - 1]!, [x4, z4] = b[j]!;
    const d = (x2 - x1) * (z4 - z3) - (z2 - z1) * (x4 - x3);
    if (Math.abs(d) < 1e-9) continue;
    const t = ((x3 - x1) * (z4 - z3) - (z3 - z1) * (x4 - x3)) / d, u = ((x3 - x1) * (z2 - z1) - (z3 - z1) * (x2 - x1)) / d;
    // (a line that ends exactly on the other counts as crossing it)
    if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) continue;
    const s = la[i - 1]! + t * (la[i]! - la[i - 1]!);
    if (!out.some(o => Math.abs(o - s) < 0.5)) out.push(s);
  }
  return out;
}

/** How far a point is from a line, m. */
export function distanceTo(pts: P2[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!, dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/**
 * (`ys`: each patch's height, in the order they were made; `s`, `u`: each corner's place along and
 * across its band; `kind`, `w`: each patch's surface and its band's width, 0 if not on a band)
 */
class Bucket { pos: number[] = []; col: number[] = []; ys: number[] = []; flip: boolean[] = []; s: number[] = []; u: number[] = []; kind: number[] = []; w: number[] = []; }
const _c = new THREE.Color();

/**
 * The flat things laid on the ground: asphalt, paint, paving, sand shoulders. Flat coloured shapes
 * a few centimetres over the terrain, joined into one mesh per patch of ground, in the road material
 * (`roadLook.ts`: real asphalt with wheel tracks and repairs, worn paint, paving stones, sand, told
 * apart by their colours) that darkens and shines in the rain, takes blown dust, and shimmers in the heat.
 */
export class Ground {
  readonly group = new THREE.Group();
  triangles = 0;
  /** every patch laid, kept for the layout checker (when asked for) */
  readonly made: { y: number; color: string; pts: P2[] }[] | null;
  private readonly buckets = new Map<string, Bucket>();

  constructor(name: string, keep = false) { this.group.name = name; this.made = keep ? [] : null; }

  private bucket(x: number, z: number): Bucket {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, b = new Bucket());
    return b;
  }

  /**
   * A four-cornered patch at height y (corners in order round it). On a band (`band`: its width,
   * and each corner's distance along it and across it from its left edge), the road's surface knows
   * where its lanes and edges are.
   */
  quad(a: P2, b: P2, c: P2, d: P2, y: number, color: THREE.ColorRepresentation, band?: { w: number; s: number[]; u: number[] }): void {
    const B = this.bucket((a[0] + c[0]) / 2, (a[1] + c[1]) / 2);
    _c.set(color);
    for (const p of [a, b, c, d]) { B.pos.push(p[0], y, p[1]); B.col.push(_c.r, _c.g, _c.b); }
    B.kind.push(surfaceOf(_c));
    B.w.push(band ? band.w : 0);
    if (band) { B.s.push(...band.s); B.u.push(...band.u); } else { B.s.push(0, 0, 0, 0); B.u.push(0, 0, 0, 0); }
    // (facing up, whichever way round the corners came)
    B.ys.push(y);
    B.flip.push(!((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0));
    this.made?.push({ y, color: `#${_c.getHexString()}`, pts: [a, b, c, d] });
  }

  /** A box-shaped patch: centre, size, turned by yaw (as three.js turns). */
  rect(x: number, z: number, w: number, d: number, yaw: number, y: number, color: THREE.ColorRepresentation): void {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const p = (lx: number, lz: number): P2 => [x + lx * c + lz * s, z - lx * s + lz * c];
    this.quad(p(-w / 2, -d / 2), p(w / 2, -d / 2), p(w / 2, d / 2), p(-w / 2, d / 2), y, color);
  }

  /**
   * A band along a line: `width` wide, its middle `offset` metres to the line's right, from `from`
   * to `to` metres along it (the whole line unless given).
   */
  ribbon(pts: P2[], width: number, y: number, color: THREE.ColorRepresentation, offset = 0, from = 0, to = Infinity): void {
    const len = lengths(pts), total = len[len.length - 1]!;
    to = Math.min(to, total);
    if (to - from < 0.05) return;
    const stops = [from, ...len.filter(l => l > from + 0.5 && l < to - 0.5), to];
    let prev: [P2, P2] | null = null, prevS = 0;
    for (const s of stops) {
      const [x, z, dx, dz] = along(pts, len, s);
      // (the right of the way it's going)
      const rx = -dz, rz = dx;
      const l: P2 = [x + rx * (offset - width / 2), z + rz * (offset - width / 2)], r: P2 = [x + rx * (offset + width / 2), z + rz * (offset + width / 2)];
      if (prev) this.quad(prev[0], prev[1], r, l, y, color, { w: width, s: [prevS, prevS, s, s], u: [0, width, width, 0] });
      prev = [l, r]; prevS = s;
    }
  }

  /** Painted dashes along a line (a solid line if `gap` is 0), skipping the stretches in `skip`. */
  dashes(pts: P2[], offset: number, y: number, dash: number, gap: number, width: number, color: THREE.ColorRepresentation, skip: [number, number][] = []): void {
    const len = lengths(pts), total = len[len.length - 1]!;
    const step = gap > 0 ? dash + gap : 12;
    for (let s = 0; s < total; s += step) {
      const e = Math.min(total, s + (gap > 0 ? dash : step));
      if (skip.some(([a, b]) => e > a && s < b)) continue;
      this.ribbon(pts, width, y, color, offset, s, e);
    }
  }

  /** A disc, or a ring (with r0). */
  disc(x: number, z: number, r: number, y: number, color: THREE.ColorRepresentation, r0 = 0, seg = 20): void {
    for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2;
      this.quad([x + Math.cos(a) * r0, z + Math.sin(a) * r0], [x + Math.cos(a) * r, z + Math.sin(a) * r], [x + Math.cos(b) * r, z + Math.sin(b) * r], [x + Math.cos(b) * r0, z + Math.sin(b) * r0], y, color);
    }
  }

  build(): THREE.Group {
    // (painted lines lie a centimetre over the asphalt: the offset keeps them from flickering through it far off)
    const material = roadMaterial({ offset: [-1, -1] });
    for (const [key, b] of this.buckets) {
      const n = b.pos.length / 3;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(b.pos), 3));
      const nor = new Int8Array(n * 3);
      for (let i = 0; i < n; i++) nor[i * 3 + 1] = 127;
      g.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true));
      const col = new Uint8Array(n * 3);
      for (let i = 0; i < n * 3; i++) col[i] = Math.round(Math.min(1, b.col[i]!) * 255);
      g.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
      roadAttributes(g, b.s, b.u, b.kind, b.w);
      // Lower patches are drawn first. Far off, two patches a centimetre apart come out at the same
      // depth; the one drawn later then wins, so paint always shows on asphalt and paving on sand.
      const order = b.ys.map((_, q) => q).sort((p, q) => b.ys[p]! - b.ys[q]! || p - q), idx: number[] = [];
      for (const q of order) { const i = q * 4; if (b.flip[q]) idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else idx.push(i, i + 1, i + 2, i, i + 2, i + 3); }
      g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : new THREE.BufferAttribute(new Uint16Array(idx), 1));
      g.computeBoundingSphere();
      this.triangles += idx.length / 3;
      const m = new THREE.Mesh(g, material);
      m.receiveShadow = true;
      m.name = `${this.group.name} ${key}`;
      this.group.add(m);
    }
    this.buckets.clear();
    return this.group;
  }
}
