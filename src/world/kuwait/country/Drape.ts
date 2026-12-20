import * as THREE from "three";
import { along, lengths, type P2 } from "../metro/Ground";
import { roadAttributes, roadMaterial, surfaceOf } from "../roadLook";

const CELL = 384;
/** layers from this one up are fine detail (paint), drawn only within `NEAR` of the camera, m */
const FINE = 5, NEAR = 1100;
/** how far the lowest layer lies over the ground, and each layer over the one under it, m */
const LIFT = 0.05, LAYER = 0.006;
/** (`s`, `u`: each corner's place along and across its band; `kind`, `w`: each patch's surface, its band's width or 0) */
class Bucket { pos: number[] = []; col: number[] = []; layer: number[] = []; flip: boolean[] = []; s: number[] = []; u: number[] = []; kind: number[] = []; w: number[] = []; }
const _c = new THREE.Color();

/**
 * Roads laid over open country: asphalt, paint and paving as bands that follow the ground's rise
 * and fall (the city's are flat). Each band is cut into short pieces along and across, every
 * corner set a few centimetres over the ground under it; where bands overlap, the higher layer
 * shows (they're drawn lowest first, so far off the later one still wins).
 */
export class Drape {
  readonly group = new THREE.Group();
  triangles = 0;
  /** every patch laid, kept for the layout checker (when asked for) */
  readonly made: { y: number; color: string; pts: P2[] }[] | null;
  private readonly buckets = new Map<string, Bucket>();
  private readonly fine: THREE.Mesh[] = [];

  constructor(name: string, private readonly ground: (x: number, z: number) => number, keep = false) {
    this.group.name = name;
    this.made = keep ? [] : null;
  }

  private quad(a: P2, b: P2, c: P2, d: P2, layer: number, color: THREE.ColorRepresentation, ys?: [number, number, number, number], band?: { w: number; s: number[]; u: number[] }): void {
    const key = `${Math.floor((a[0] + c[0]) / 2 / CELL)},${Math.floor((a[1] + c[1]) / 2 / CELL)}${layer >= FINE ? "f" : ""}`;
    let B = this.buckets.get(key);
    if (!B) this.buckets.set(key, B = new Bucket());
    _c.set(color);
    const lift = LIFT + layer * LAYER;
    [a, b, c, d].forEach((p, i) => { B!.pos.push(p[0], ys ? ys[i]! : this.ground(p[0], p[1]) + lift, p[1]); B!.col.push(_c.r, _c.g, _c.b); });
    B.layer.push(layer);
    B.kind.push(surfaceOf(_c));
    B.w.push(band ? band.w : 0);
    if (band) { B.s.push(...band.s); B.u.push(...band.u); } else { B.s.push(0, 0, 0, 0); B.u.push(0, 0, 0, 0); }
    B.flip.push(!((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0));
    this.made?.push({ y: layer, color: `#${_c.getHexString()}`, pts: [a, b, c, d] });
  }

  /**
   * A band along a line: `width` wide (or as wide as `widthAt` says, at each distance along), its
   * middle `offset` metres to the line's right, from `from` to `to` metres along it. With `heights`
   * it lies at those heights (one for each point of the line) rather than on the ground: a bridge's deck.
   */
  ribbon(pts: P2[], width: number | ((s: number) => number), layer: number, color: THREE.ColorRepresentation, offset = 0, from = 0, to = Infinity, heights?: number[]): void {
    const len = lengths(pts), total = len[len.length - 1]!;
    from = Math.max(0, from);
    to = Math.min(to, total);
    if (to - from < 0.05) return;
    const stops = [from];
    for (const l of len) if (l > from + 0.5 && l < to - 0.5) stops.push(l);
    stops.push(to);
    // (no piece longer than 9 m, so it follows the ground)
    const fine: number[] = [];
    for (let i = 0; i < stops.length; i++) {
      if (i) { const gap = stops[i]! - stops[i - 1]!, n = Math.ceil(gap / 9); for (let q = 1; q < n; q++) fine.push(stops[i - 1]! + gap * q / n); }
      fine.push(stops[i]!);
    }
    const wAt = typeof width === "number" ? () => width : width;
    const across = Math.max(1, Math.ceil((typeof width === "number" ? width : Math.max(wAt(from), wAt(to))) / 8));
    const hAt = (s: number): number => {
      let i = 1;
      while (i < len.length - 1 && len[i]! < s) i++;
      const t = (s - len[i - 1]!) / (len[i]! - len[i - 1]! || 1);
      return heights![i - 1]! + (heights![i]! - heights![i - 1]!) * Math.max(0, Math.min(1, t));
    };
    let prev: P2[] | null = null, prevY = 0, prevS = 0, prevW = 0;
    for (const s of fine) {
      const [x, z, dx, dz] = along(pts, len, s), w = wAt(s);
      // (the right of the way it's going)
      const rx = -dz, rz = dx, row: P2[] = [];
      for (let q = 0; q <= across; q++) { const o = offset - w / 2 + w * q / across; row.push([x + rx * o, z + rz * o]); }
      const y = heights ? hAt(s) + layer * LAYER : 0;
      // (a band whose width changes along it: each piece takes the middle of its two widths)
      const bw = (prevW + w) / 2, ua = (q: number) => prevW * q / across, ub = (q: number) => w * q / across;
      if (prev) for (let q = 0; q < across; q++) this.quad(prev[q]!, prev[q + 1]!, row[q + 1]!, row[q]!, layer, color, heights ? [prevY, prevY, y, y] : undefined, { w: bw, s: [prevS, prevS, s, s], u: [ua(q), ua(q + 1), ub(q + 1), ub(q)] });
      prev = row; prevY = y; prevS = s; prevW = w;
    }
  }

  /** Painted dashes along a line, between `from` and `to`. */
  dashes(pts: P2[], offset: number, layer: number, dash: number, gap: number, width: number, color: THREE.ColorRepresentation, from = 0, to = Infinity, heights?: number[]): void {
    const len = lengths(pts);
    to = Math.min(to, len[len.length - 1]!);
    // (in step along the whole line, so a line broken by a junction picks its rhythm up again)
    for (let s = Math.ceil(from / (dash + gap)) * (dash + gap); s + dash <= to; s += dash + gap) this.ribbon(pts, width, layer, color, offset, s, s + dash, heights);
  }

  /** A disc, or a ring (with r0), on the ground. */
  disc(x: number, z: number, r: number, layer: number, color: THREE.ColorRepresentation, r0 = 0, seg = 24): void {
    const rings = Math.max(1, Math.ceil((r - r0) / 8));
    for (let q = 0; q < rings; q++) {
      const ra = r0 + (r - r0) * q / rings, rb = r0 + (r - r0) * (q + 1) / rings;
      for (let i = 0; i < seg; i++) {
        const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2;
        this.quad([x + Math.cos(a) * ra, z + Math.sin(a) * ra], [x + Math.cos(a) * rb, z + Math.sin(a) * rb], [x + Math.cos(b) * rb, z + Math.sin(b) * rb], [x + Math.cos(b) * ra, z + Math.sin(b) * ra], layer, color);
      }
    }
  }

  /** A box-shaped patch on the ground: centre, size, turned by yaw (as three.js turns). */
  rect(x: number, z: number, w: number, d: number, yaw: number, layer: number, color: THREE.ColorRepresentation): void {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const p = (lx: number, lz: number): P2 => [x + lx * c + lz * s, z - lx * s + lz * c];
    this.ribbon([p(0, -d / 2), p(0, d / 2)], w, layer, color);
  }

  build(): THREE.Group {
    // (it lies centimetres over the sand: the offset keeps the two from flickering through each other far off)
    const material = roadMaterial({ offset: [-2, -4] });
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
      const order = b.layer.map((_, q) => q).sort((p, q) => b.layer[p]! - b.layer[q]! || p - q), idx: number[] = [];
      for (const q of order) { const i = q * 4; if (b.flip[q]) idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else idx.push(i, i + 1, i + 2, i, i + 2, i + 3); }
      g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : new THREE.BufferAttribute(new Uint16Array(idx), 1));
      g.computeBoundingSphere();
      this.triangles += idx.length / 3;
      const m = new THREE.Mesh(g, material);
      m.receiveShadow = true;
      m.renderOrder = 1;
      m.name = `${this.group.name} ${key}`;
      this.group.add(m);
      if (key.endsWith("f")) this.fine.push(m);
    }
    this.buckets.clear();
    return this.group;
  }

  /** Draw the paint only near the camera (call each frame). */
  update(eye: THREE.Vector3): void {
    for (const m of this.fine) {
      const c = m.geometry.boundingSphere!, far = NEAR + c.radius;
      m.visible = (c.center.x - eye.x) ** 2 + (c.center.z - eye.z) ** 2 < far * far;
    }
  }
}
