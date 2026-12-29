import * as THREE from "three";
import type { Kit } from "../../kit/Kit";

/** Smooth shapes for the boats, put into a Kit as triangles: curved skins from a formula, tubes, cushions, turned pieces. Bow +z, port +x. */
export type P3 = [number, number, number];
export interface Look { gloss?: number; /** lit at night, always lit: 0 … 1 */ night?: number; always?: number }
type Paint = string | ((u: number, v: number) => string);
const COLOR = new Map<string, THREE.Color>();
const colour = (c: string): THREE.Color => { let q = COLOR.get(c); if (!q) COLOR.set(c, q = new THREE.Color(c)); return q; };
const glow = (o: Look): number => (o.always ? 0.5 + 0.5 * o.always : o.night ? 0.5 * o.night : 0);

export class Shapes {
  /** `fine`: 1 close by; less, and the curves have fewer sides */
  constructor(readonly k: Kit, readonly fine = 1) {}
  /** pieces put by to be made after, one at a time (null: made at once); a big one's a few steps of its own */
  later: (() => Generator<void, void, void> | void)[] | null = null;
  private n(count: number, least = 1): number { return Math.max(least, Math.round(count * this.fine)); }

  /** A curved skin: `f(u, v)`, both 0 … 1, in nu × nv pieces, its normals smooth across it. Its front is where u × v points (`flip`: the other). `exact`: as many pieces as said, however far off. */
  skin(f: (u: number, v: number) => P3, nu: number, nv: number, paint: Paint, o: Look & { flip?: boolean; both?: boolean; exact?: boolean } = {}): void {
    if (this.later) { this.later.push(() => this.skinning(f, nu, nv, paint, o)); return; }
    const run = this.skinning(f, nu, nv, paint, o); while (!run.next().done);
  }
  private *skinning(f: (u: number, v: number) => P3, nu: number, nv: number, paint: Paint, o: Look & { flip?: boolean; both?: boolean; exact?: boolean }): Generator<void, void, void> {
    if (!o.exact) { nu = this.n(nu); nv = this.n(nv); }
    const W = nu + 1, pos: number[] = [], nor: number[] = [], col: number[] = [], fx: number[] = [], idx: number[] = [], g = glow(o), s = o.gloss ?? 0, e = 1e-3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      if ((j * W + i) % 90 === 89) yield;
      const u = i / nu, v = j / nv, p = f(u, v), a = f(Math.max(0, u - e), v), b = f(Math.min(1, u + e), v), c = f(u, Math.max(0, v - e)), d = f(u, Math.min(1, v + e));
      let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      // (run to a point: the way it goes just beside it)
      if (Math.hypot(ux, uy, uz) < 1e-7) { const q = v < 0.5 ? v + 0.02 : v - 0.02, a2 = f(Math.max(0, u - e), q), b2 = f(Math.min(1, u + e), q); ux = b2[0] - a2[0]; uy = b2[1] - a2[1]; uz = b2[2] - a2[2]; }
      if (Math.hypot(vx, vy, vz) < 1e-7) { const q = u < 0.5 ? u + 0.02 : u - 0.02, c2 = f(q, Math.max(0, v - e)), d2 = f(q, Math.min(1, v + e)); vx = d2[0] - c2[0]; vy = d2[1] - c2[1]; vz = d2[2] - c2[2]; }
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = (Math.hypot(nx, ny, nz) || 1) * (o.flip ? -1 : 1); nx /= l; ny /= l; nz /= l;
      const q = colour(typeof paint === "string" ? paint : paint(u, v)); pos.push(...p); nor.push(nx, ny, nz); col.push(q.r, q.g, q.b); fx.push(g, s);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i, b = a + 1, c = a + W + 1, d = a + W; if (o.flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); }
    // (its own lists, if they're to be turned round after: the Kit may only be told of them now, and read them later)
    if (o.both) this.k.mesh(pos.slice(), nor.slice(), col, fx, idx.slice()); else this.k.mesh(pos, nor, col, fx, idx);
    // (the other face a finger's breadth off, so neither shades the other in patches)
    if (o.both) { for (let i = 0; i < nor.length; i++) { nor[i] = -nor[i]!; pos[i] = pos[i]! + nor[i]! * 0.02; } for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]!; idx[i + 1] = idx[i + 2]!; idx[i + 2] = t; } this.k.mesh(pos, nor, col, fx, idx); }
  }
  /** The same on both sides of the boat: `f` gives the port one. */
  sides(f: (u: number, v: number) => P3, nu: number, nv: number, paint: Paint, o: Look & { flip?: boolean; both?: boolean; exact?: boolean } = {}): void {
    this.skin(f, nu, nv, paint, o); this.skin((u, v) => { const p = f(u, v); return [-p[0], p[1], p[2]]; }, nu, nv, paint, { ...o, flip: !o.flip });
  }
  /** A round bar along a line of points (rounded through them), `r` thick (or from one end's to the other's). */
  tube(line: readonly P3[], r: number | [number, number], paint: Paint, o: Look & { seg?: number; along?: number; ends?: boolean } = {}): void {
    if (this.later) { this.later.push(() => this.tube(line, r, paint, o)); return; }
    if (line.length < 2) return;
    const curve = line.length > 2 ? new THREE.CatmullRomCurve3(line.map(p => new THREE.Vector3(...p)), false, "centripetal") : new THREE.LineCurve3(new THREE.Vector3(...line[0]!), new THREE.Vector3(...line[1]!));
    const n = line.length > 2 ? this.n(o.along ?? (line.length - 1) * 5, line.length - 1) : 1, seg = Math.max(4, this.n(o.seg ?? 8, 4)), at: THREE.Vector3[] = [], X: THREE.Vector3[] = [], Y: THREE.Vector3[] = [];
    const t = new THREE.Vector3(), up = new THREE.Vector3();
    for (let i = 0; i <= n; i++) { at.push(curve.getPoint(i / n)); curve.getTangent(i / n, t); if (i === 0) up.set(0, 1, 0).addScaledVector(t, -t.y); else up.copy(Y[i - 1]!).addScaledVector(t, -Y[i - 1]!.dot(t)); if (up.lengthSq() < 1e-4) up.set(0, 0, 1).addScaledVector(t, -t.z); up.normalize(); Y.push(up.clone()); X.push(new THREE.Vector3().crossVectors(up, t).normalize()); }
    const pos: number[] = [], nor: number[] = [], col: number[] = [], fx: number[] = [], idx: number[] = [], [ra, rb] = typeof r === "number" ? [r, r] : r, g = glow(o), s = o.gloss ?? 0;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), R = ra + ((rb - ra) * i) / n, x = X[i]!, y = Y[i]!, p = at[i]!, nx = x.x * c + y.x * d, ny = x.y * c + y.y * d, nz = x.z * c + y.z * d, q = colour(typeof paint === "string" ? paint : paint(i / n, j / seg));
      pos.push(p.x + nx * R, p.y + ny * R, p.z + nz * R); nor.push(nx, ny, nz); col.push(q.r, q.g, q.b); fx.push(g, s);
    }
    const W = seg + 1; for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = i * W + j, b = a + 1, c = a + W + 1, d = a + W; idx.push(a, b, c, a, c, d); }
    if (o.ends !== false) for (const [i, w] of [[0, -1], [n, 1]] as const) {
      const p = at[i]!, tan = curve.getTangent(i / n, new THREE.Vector3()).multiplyScalar(w), base = pos.length / 3, q = colour(typeof paint === "string" ? paint : paint(i / n, 0)); pos.push(p.x, p.y, p.z); nor.push(tan.x, tan.y, tan.z); col.push(q.r, q.g, q.b); fx.push(g, s);
      for (let j = 0; j <= seg; j++) { const k = (i * W + j) * 3; pos.push(pos[k]!, pos[k + 1]!, pos[k + 2]!); nor.push(tan.x, tan.y, tan.z); col.push(q.r, q.g, q.b); fx.push(g, s); if (j) { if (w > 0) idx.push(base, base + j, base + j + 1); else idx.push(base, base + j + 1, base + j); } }
    }
    this.k.mesh(pos, nor, col, fx, idx);
  }
  /** A box with soft corners (a cushion, a cowling): its middle, its size; `hard` 2 an egg … 12 nearly a box; `bend(p)` for what isn't straight. */
  pad(x: number, y: number, z: number, w: number, h: number, d: number, paint: Paint, o: Look & { hard?: number; yaw?: number; tilt?: number; bend?: (p: P3) => P3; nu?: number; nv?: number } = {}): void {
    const m = 2 / (o.hard ?? 6), cy = Math.cos(o.yaw ?? 0), sy = Math.sin(o.yaw ?? 0), ct = Math.cos(o.tilt ?? 0), st = Math.sin(o.tilt ?? 0), pw = (v: number) => Math.sign(v) * Math.abs(v) ** m;
    this.skin((u, v) => {
      const a = -u * Math.PI * 2, b = (v - 0.5) * Math.PI, cb = pw(Math.cos(b)); let p: P3 = [(w / 2) * cb * pw(Math.cos(a)), (h / 2) * pw(Math.sin(b)), (d / 2) * cb * pw(Math.sin(a))];
      if (o.bend) p = o.bend(p);
      const Y = p[1] * ct - p[2] * st, Z = p[1] * st + p[2] * ct; return [x + p[0] * cy + Z * sy, y + Y, z - p[0] * sy + Z * cy];
    }, o.nu ?? 20, o.nv ?? 10, paint, o);
  }
  /** Turned on a lathe: [radius, height] from the bottom up, about the upright at (x, z) (or along +z: `lie`). */
  turned(x: number, y: number, z: number, line: readonly (readonly [number, number])[], paint: Paint, o: Look & { seg?: number; lie?: boolean } = {}): void {
    const n = line.length - 1;
    this.skin((u, v) => { const a = -u * Math.PI * 2, s = Math.min(n - 1e-9, v * n), i = Math.floor(s), t = s - i, r = line[i]![0] + (line[i + 1]![0] - line[i]![0]) * t, h = line[i]![1] + (line[i + 1]![1] - line[i]![1]) * t; return o.lie ? [x + Math.cos(a) * r, y - Math.sin(a) * r, z + h] : [x + Math.cos(a) * r, y + h, z + Math.sin(a) * r]; },
      Math.max(6, this.n(o.seg ?? 14, 6)), n, paint, { ...o, exact: true });
  }
  /** A steering wheel in its own frame: the middle at 0, turning about +z (the way to whoever's steering is −z). */
  wheel(R: number, rim: string, spokes: number, o: { handles?: boolean; hub: string; spoke: string; thick?: number; gloss?: number }): void {
    const t = o.thick ?? 0.016, ring: P3[] = []; const N = 24;
    for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2; ring.push([Math.cos(a) * R, Math.sin(a) * R, 0]); }
    this.skin((u, v) => { const a = u * Math.PI * 2, b = v * Math.PI * 2, r = R + Math.cos(b) * t; return [Math.cos(a) * r, Math.sin(a) * r, Math.sin(b) * t]; }, 30, 8, rim, { gloss: o.gloss ?? 0.3 });
    for (let i = 0; i < spokes; i++) { const a = Math.PI / 2 + (i / spokes) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), far = o.handles ? R * 1.28 : R; this.tube([[0, 0, 0.03], [c * R, s * R, 0]], o.handles ? [0.022, 0.017] : [0.017, 0.012], o.spoke, { gloss: 0.4, seg: 6 }); if (o.handles) this.tube([[c * R, s * R, 0], [c * R * 1.12, s * R * 1.12, 0], [c * far, s * far, 0]], [0.013, 0.02], o.spoke, { gloss: 0.3, seg: 6, along: 4 }); }
    this.pad(0, 0, 0.02, R * 0.36, R * 0.36, 0.06, o.hub, { hard: 3, gloss: 0.4, nu: 12, nv: 6 });
  }
}
/** `a … b` as t goes 0 … 1 */
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 0 before a, 1 past b, eased between */
export const rise = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** a line through [x, y] points, smooth, for hull lines */
export function fair(pts: readonly (readonly [number, number])[]): (x: number) => number {
  const n = pts.length, d = pts.map((_, i) => { const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(n - 1, i + 1)]!; return (b[1] - a[1]) / (b[0] - a[0]); });
  return x => { let i = 0; while (i < n - 2 && x > pts[i + 1]![0]) i++; const [x0, y0] = pts[i]!, [x1, y1] = pts[i + 1]!, h = x1 - x0, t = Math.min(1, Math.max(0, (x - x0) / h)), t2 = t * t, t3 = t2 * t; return y0 * (2 * t3 - 3 * t2 + 1) + d[i]! * h * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + d[i + 1]! * h * (t3 - t2); };
}
