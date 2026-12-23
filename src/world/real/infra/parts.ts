/**
 * Real-size Kuwait's outskirts' infrastructure: the models, made here from boxes, beams and cylinders
 * (vertex-coloured, flat-shaded; two or three levels of detail each), one instanced draw per model and
 * level (RealInfra.ts). Each is drawn in its own frame: its foot at 0, its front along +z; a pylon's
 * line along z, its arms along x.
 */
import * as THREE from "three";
import { attachPoints, PYLON_H, PylonKind, PropKind } from "./data";

type V3 = [number, number, number];
const _c = new THREE.Color();

/** a growing set of triangles (positions, flat normals, colours) */
export class Mesher {
  /** positions, normals (3 a vertex) and colours (4: rgb and alpha), grown as they're written */
  private pos: Float32Array<ArrayBuffer> = new Float32Array(3 * 768);
  private nor: Float32Array<ArrayBuffer> = new Float32Array(3 * 768);
  private col: Float32Array<ArrayBuffer> = new Float32Array(4 * 768);
  private n = 0;

  /** the alpha of what's written next (1: solid; under 1, see-through: the chain-link's mesh) */
  alpha = 1;

  private room(k: number): void {
    if ((this.n + k) * 3 <= this.pos.length) return;
    const grow = (a: Float32Array<ArrayBuffer>, w: number): Float32Array<ArrayBuffer> => { const b = new Float32Array(Math.max(a.length * 2, (this.n + k) * w)); b.set(a); return b; };
    this.pos = grow(this.pos, 3); this.nor = grow(this.nor, 3); this.col = grow(this.col, 4);
  }

  tri(a: V3, b: V3, c: V3, rgb: V3): void {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    this.room(3);
    const P = this.pos, N = this.nor, C = this.col;
    for (let q = 0; q < 3; q++) {
      const p = q === 0 ? a : q === 1 ? b : c, i = this.n * 3, j = this.n * 4;
      P[i] = p[0]; P[i + 1] = p[1]; P[i + 2] = p[2];
      N[i] = nx; N[i + 1] = ny; N[i + 2] = nz;
      C[j] = rgb[0]; C[j + 1] = rgb[1]; C[j + 2] = rgb[2]; C[j + 3] = this.alpha;
      this.n++;
    }
  }

  /** a quad a b c d (anticlockwise seen from its front) */
  quad(a: V3, b: V3, c: V3, d: V3, col: string, both = false): void {
    const rgb = colour(col);
    this.tri(a, b, c, rgb); this.tri(a, c, d, rgb);
    if (both) { this.tri(a, c, b, rgb); this.tri(a, d, c, rgb); }
  }

  /** a box: its foot's middle (x, y, z), sizes, turned `yaw` about y */
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: string, yaw = 0, bottom = false): void {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (u: number, v: number, t: number): V3 => [x + u * c + t * s, y + v, z - u * s + t * c];
    const a = w / 2, b = d / 2;
    const p = [P(-a, 0, b), P(a, 0, b), P(a, 0, -b), P(-a, 0, -b), P(-a, h, b), P(a, h, b), P(a, h, -b), P(-a, h, -b)];
    this.quad(p[0]!, p[1]!, p[5]!, p[4]!, col);
    this.quad(p[1]!, p[2]!, p[6]!, p[5]!, col);
    this.quad(p[2]!, p[3]!, p[7]!, p[6]!, col);
    this.quad(p[3]!, p[0]!, p[4]!, p[7]!, col);
    this.quad(p[4]!, p[5]!, p[6]!, p[7]!, col);
    if (bottom) this.quad(p[3]!, p[2]!, p[1]!, p[0]!, col);
  }

  /** a square-section member from a to b, `t` thick (a lattice's angle iron, a rail) */
  beam(a: V3, b: V3, t: number, col: string, sides = 4): void {
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d);
    if (L < 1e-6) return;
    const dn: V3 = [d[0] / L, d[1] / L, d[2] / L];
    // (two directions square to it)
    const up: V3 = Math.abs(dn[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let u: V3 = [dn[1] * up[2] - dn[2] * up[1], dn[2] * up[0] - dn[0] * up[2], dn[0] * up[1] - dn[1] * up[0]];
    const ul = Math.hypot(...u); u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const v: V3 = [dn[1] * u[2] - dn[2] * u[1], dn[2] * u[0] - dn[0] * u[2], dn[0] * u[1] - dn[1] * u[0]];
    const r = t / 2, ring = (p: V3): V3[] => Array.from({ length: sides }, (_, k) => {
      const an = (k + 0.5) / sides * Math.PI * 2, cu = Math.cos(an) * r * 1.41, cv = Math.sin(an) * r * 1.41;
      return [p[0] + u[0] * cu + v[0] * cv, p[1] + u[1] * cu + v[1] * cv, p[2] + u[2] * cu + v[2] * cv] as V3;
    });
    const ra = ring(a), rb = ring(b);
    for (let k = 0; k < sides; k++) { const k1 = (k + 1) % sides; this.quad(ra[k]!, ra[k1]!, rb[k1]!, rb[k]!, col); }
  }

  /** an upright cylinder (or cone, r1 ≠ r0) from y to y + h */
  cyl(x: number, y: number, z: number, r0: number, r1: number, h: number, seg: number, col: string, cap = true): void {
    for (let k = 0; k < seg; k++) {
      const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2;
      const p0: V3 = [x + Math.sin(a0) * r0, y, z + Math.cos(a0) * r0], p1: V3 = [x + Math.sin(a1) * r0, y, z + Math.cos(a1) * r0];
      const q0: V3 = [x + Math.sin(a0) * r1, y + h, z + Math.cos(a0) * r1], q1: V3 = [x + Math.sin(a1) * r1, y + h, z + Math.cos(a1) * r1];
      this.quad(p0, p1, q1, q0, col);
      if (cap && r1 > 0) this.tri([x, y + h, z], q0, q1, colour(col));
    }
  }

  /** a cylinder lying along x, from x0 to x1, its axis at (y, z) */
  cylX(x0: number, x1: number, y: number, z: number, r: number, seg: number, col: string): void {
    for (let k = 0; k < seg; k++) {
      const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2;
      const p = (x: number, a: number): V3 => [x, y + Math.sin(a) * r, z + Math.cos(a) * r];
      this.quad(p(x0, a1), p(x0, a0), p(x1, a0), p(x1, a1), col);
    }
  }

  /** its triangles as a geometry (`bounds`: its bounding sphere, if known: else it's measured) */
  geometry(bounds?: THREE.Sphere): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos.slice(0, this.n * 3), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(this.nor.slice(0, this.n * 3), 3));
    g.setAttribute("color", new THREE.BufferAttribute(this.col.slice(0, this.n * 4), 4));
    if (bounds) g.boundingSphere = bounds; else g.computeBoundingSphere();
    return g;
  }

  get triangles(): number { return this.n / 3; }
}

const RGB = new Map<string, V3>();
function colour(c: string): V3 {
  let v = RGB.get(c);
  if (!v) { _c.set(c); v = [_c.r, _c.g, _c.b]; RGB.set(c, v); }
  return v;
}

// ---- the pylons ---------------------------------------------------------------------------------------

const STEEL = "#9ba3a6", STEEL_D = "#7f878a", GLASS = "#6f8f8a", CONC = "#c9c3b6";

/** a steel lattice pylon of height H: its legs, its bracing (`panels` of it), its arms; insulators near */
function lattice(m: Mesher, H: number, lod: 0 | 1 | 2): void {
  const b = H * 0.085, t = H * 0.03, waist = 0.58 * H, hw = (y: number) => (y < waist ? b + (t * 1.6 - b) * (y / waist) : t * 1.6 + (t - t * 1.6) * ((y - waist) / (H - waist)));
  const leg = lod === 2 ? 0.7 : 0.32;
  const levels = lod === 0 ? [0, 0.12, 0.24, 0.36, 0.48, 0.58, 0.68, 0.78, 0.88, 1] : lod === 1 ? [0, 0.2, 0.4, 0.58, 0.78, 1] : [0, 0.58, 1];
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    for (let q = 0; q + 1 < levels.length; q++) {
      const y0 = levels[q]! * H, y1 = levels[q + 1]! * H;
      m.beam([sx * hw(y0), y0, sz * hw(y0)], [sx * hw(y1), y1, sz * hw(y1)], leg, STEEL);
    }
  }
  if (lod < 2) {
    // the bracing, a cross in each panel of each face, and a ring at each level
    for (let q = 0; q + 1 < levels.length; q++) {
      const y0 = levels[q]! * H, y1 = levels[q + 1]! * H, a = hw(y0), c = hw(y1), th = lod === 0 ? 0.13 : 0.2;
      for (const s of [-1, 1]) {
        m.beam([-a, y0, s * a], [c, y1, s * c], th, STEEL); m.beam([a, y0, s * a], [-c, y1, s * c], th, STEEL);
        m.beam([s * a, y0, -a], [s * c, y1, c], th, STEEL); m.beam([s * a, y0, a], [s * c, y1, -c], th, STEEL);
      }
      if (lod === 0 && q > 0) for (const s of [-1, 1]) { m.beam([-a, y0, s * a], [a, y0, s * a], 0.1, STEEL); m.beam([s * a, y0, -a], [s * a, y0, a], 0.1, STEEL); }
    }
  }
  // the arms: a truss out each side at each level, the insulator strings hanging off their tips
  const { wires, earth } = attachPoints(PylonKind.L132, H);
  for (let k = 0; k < wires.length; k += 2) {
    const [x, yw] = wires[k + 1]!, y = yw + 0.06 * H, w = hw(y), drop = 0.06 * H;
    for (const s of [-1, 1]) {
      m.beam([s * w, y, -w * 0.9], [s * x, y, 0], lod === 2 ? 0.5 : 0.22, STEEL);
      m.beam([s * w, y, w * 0.9], [s * x, y, 0], lod === 2 ? 0.5 : 0.22, STEEL);
      if (lod < 2) m.beam([s * w, y + H * 0.05, 0], [s * x, y, 0], 0.14, STEEL);
      if (lod === 0) {
        m.beam([s * x, y, 0], [s * x, y - drop, 0], 0.3, GLASS, 6);
        for (let r = 1; r < 6; r++) m.box(s * x, y - drop * r / 6 - 0.05, 0, 0.55, 0.1, 0.55, GLASS);
      } else if (lod === 1) m.beam([s * x, y, 0], [s * x, y - drop, 0], 0.35, GLASS);
    }
  }
  if (earth) {
    const w = hw(H * 0.97);
    m.beam([-w, H * 0.97, 0], [0, H, 0], 0.18, STEEL); m.beam([w, H * 0.97, 0], [0, H, 0], 0.18, STEEL);
  }
  if (lod === 0) for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) m.box(sx * b, -1, sz * b, 1.4, 1.3, 1.4, CONC);
}

function pole(m: Mesher, H: number, lod: 0 | 1 | 2): void {
  m.cyl(0, -0.5, 0, 0.2, 0.12, H + 0.5, lod === 0 ? 8 : 5, "#b9b4a8", false);
  m.beam([-1.6, H - 0.6, 0], [1.6, H - 0.6, 0], 0.14, STEEL_D);
  if (lod < 2) for (const [x, y] of [[-1.3, H - 0.6], [1.3, H - 0.6], [0, H - 0.05]] as const) m.cyl(x, y, 0, 0.1, 0.06, 0.32, 5, "#c9d3cf");
}

function gantry(m: Mesher, H: number, lod: 0 | 1 | 2): void {
  for (const s of [-1, 1]) {
    for (const z of [-0.6, 0.6]) m.beam([s * 6, 0, z], [s * 6, H, z * 0.6], lod === 2 ? 0.6 : 0.3, STEEL);
    if (lod < 2) for (let y = 2; y < H; y += 3) m.beam([s * 6, y, -0.55], [s * 6, y + 2.5, 0.5], 0.1, STEEL);
  }
  m.beam([-6.4, H, 0], [6.4, H, 0], 0.7, STEEL);
  m.beam([-6.4, H - 1, 0], [6.4, H - 1, 0], 0.3, STEEL);
  if (lod < 2) for (const x of [-5, -3, -1, 1, 3, 5]) m.beam([x, H - 1, 0], [x, H - 1.5, 0], 0.25, GLASS);
  m.beam([0, H, 0], [0, H + 1, 0], 0.2, STEEL);
}

/** a pylon kind's model at a level of detail, at its standard height */
export function pylonModel(kind: PylonKind, lod: 0 | 1 | 2): THREE.BufferGeometry {
  const m = new Mesher(), H = PYLON_H[kind];
  if (kind <= PylonKind.L132) lattice(m, H, lod);
  else if (kind === PylonKind.Pole) pole(m, H, lod);
  else gantry(m, H, lod);
  return m.geometry();
}

// ---- the props ------------------------------------------------------------------------------------------

const RED = "#b3423a", YEL = "#c9a53a", GREY = "#8d9498", SAND = "#d7c7a2";

/** a chain-link run's posts and rails (the mesh itself is the walls' see-through panel) */
function chainRuns(m: Mesher, pts: [number, number, number, number][], h: number, lod: 0 | 1 | 2): void {
  for (const [x0, z0, x1, z1] of pts) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 3));
    if (lod === 0) for (let i = 0; i <= n; i++) { const t = i / n; m.beam([x0 + (x1 - x0) * t, -1, z0 + (z1 - z0) * t], [x0 + (x1 - x0) * t, h, z0 + (z1 - z0) * t], 0.08, "#959b9f"); }
    m.beam([x0, h, z0], [x1, h, z1], lod === 0 ? 0.06 : 0.12, "#959b9f");
    // (the mesh: see-through)
    m.alpha = 0.2;
    m.quad([x0, -0.9, z0], [x1, -0.9, z1], [x1, h, z1], [x0, h, z0], "#a3a9ab", true);
    m.alpha = 1;
  }
}

function wellhead(m: Mesher, lod: 0 | 1 | 2): void {
  m.box(0, -0.9, 0, 3.4, 1.02, 3.4, CONC);
  if (lod === 2) { m.box(0, 0, 0, 0.8, 2.7, 0.8, RED); return; }
  m.cyl(0, 0, 0, 0.36, 0.36, 0.7, 8, GREY);
  m.box(0, 0.7, 0, 0.62, 0.55, 0.62, RED);
  m.box(0, 1.35, 0, 0.56, 0.5, 0.56, RED);
  m.box(0, 1.9, 0, 0.5, 0.5, 0.5, GREY);
  m.cylX(-1.3, 1.3, 2.15, 0, 0.17, 6, GREY);
  for (const s of [-1, 1]) m.box(s * 0.78, 1.95, 0, 0.36, 0.42, 0.42, YEL);
  m.box(1.3, 0.45, 0, 0.3, 1.7, 0.3, "#b9bec2");
  m.cylX(1.3, 7.5, 0.45, 0, 0.15, 6, "#b9bec2");
  m.cyl(0, 2.4, 0, 0.12, 0.12, 0.6, 6, GREY);
  if (lod === 0) for (const s of [-1, 1]) m.cyl(s * 0.78, 2.4, 0, 0.22, 0, 0.3, 6, "#b3261e");
  // (the fence: 12 × 12 m, its gate on +z ajar)
  const e = 6;
  chainRuns(m, [[-e, -e, e, -e], [-e, -e, -e, e], [e, -e, e, e], [-e, e, -1.5, e], [1.5, e, e, e]], 2.2, lod);
  if (lod === 0) { m.box(-1.6, 0.9, e + 0.05, 1.2, 0.6, 0.04, "#d8d2c0"); m.beam([-1.5, 2.1, e], [1.2, 2.1, e + 0.7], 0.06, "#959b9f"); }
}

function pumpjack(m: Mesher, lod: 0 | 1 | 2): void {
  const col = "#4d5b4a", acc = YEL;
  m.box(0, -0.9, -1.6, 2, 1.2, 9.4, "#5a5f63");
  for (const s of [-1, 1]) { m.beam([s * 0.95, 0.3, 0.9], [s * 0.3, 5.1, -0.5], 0.24, col); if (lod < 2) m.beam([s * 0.95, 0.3, -2], [s * 0.3, 5.1, -0.5], 0.2, col); }
  m.beam([0, 5.6, -4.3], [0, 5.0, 4.0], 0.5, col);
  m.box(0, 4.0, 4.0, 0.44, 2.2, 1.2, acc);
  m.box(0, 0.3, -3.9, 1.1, 2.7, 1.4, col);
  if (lod < 2) { m.box(0, 1.6, -3.9, 1.9, 1.6, 0.5, acc); m.beam([0, 2.5, -3.9], [0, 5.5, -4.2], 0.25, col); m.beam([0, 0, 4.8], [0, 4.0, 4.8], 0.06, "#c9ccce"); m.box(0, 0, 4.8, 0.5, 1.2, 0.5, RED); }
  const e = 7;
  if (lod < 2) chainRuns(m, [[-4, -e, 4, -e], [-4, -e, -4, e], [4, -e, 4, e], [-4, e, -1.5, e], [1.5, e, 4, e]], 2, lod);
}

function tank(m: Mesher, lod: 0 | 1 | 2): void {
  // (unit: 1 its radius, 1 high)
  const seg = lod === 0 ? 32 : lod === 1 ? 16 : 8;
  m.cyl(0, -0.18, 0, 1.05, 1.05, 0.2, seg, CONC, lod < 2);
  // (its plates in courses, a hair's difference between one and the next)
  if (lod === 0) for (let k = 0; k < 6; k++) m.cyl(0, k * 0.16, 0, 1, 1, 0.16, seg, k % 2 ? "#e4e2da" : "#dedcd3", false);
  else m.cyl(0, 0, 0, 1, 1, 0.96, seg, "#e2e0d8", false);
  m.cyl(0, 0.96, 0, 1.012, 1.012, 0.04, seg, "#9aa9b0", false);
  m.cyl(0, 1, 0, 1.012, 0.12, 0.07, seg, "#c9c6ba", true);
  if (lod) return;
  // the stair winding up its side with its rail, the rail round the top, the way in at its foot and the pipe out of it
  const at = (a: number, r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r], N = 26, turn = (k: number) => 0.5 + k / N * 2.1;
  for (let k = 0; k < N; k++) {
    const a = turn(k), a1 = turn(k + 1), y = 0.02 + k / N * 0.96, y1 = 0.02 + (k + 1) / N * 0.96;
    m.quad(at(a, 1.005, y1), at(a, 1.085, y1), at(a1, 1.085, y1), at(a1, 1.005, y1), "#8b9296", true);
    m.beam(at(a, 1.085, y), at(a1, 1.085, y1), 0.018, "#7f878a"); m.beam(at(a, 1.085, y + 0.11), at(a1, 1.085, y1 + 0.11), 0.007, "#c9a53a");
    if (k % 3 === 0) m.beam(at(a, 1.085, y), at(a, 1.085, y + 0.11), 0.006, "#c9a53a");
  }
  for (let k = 0; k < 20; k++) {
    const a = k / 20 * Math.PI * 2, b = (k + 1) / 20 * Math.PI * 2;
    m.beam(at(a, 0.99, 1), at(a, 0.99, 1.11), 0.006, "#c9a53a");
    for (const y of [1.055, 1.11]) m.beam(at(a, 0.99, y), at(b, 0.99, y), 0.006, "#c9a53a");
  }
  m.cyl(0, 1.07, 0, 0.1, 0.1, 0.05, 10, "#9aa9b0");
  for (const a of [-0.4, -2]) { m.beam(at(a, 0.98, 0.1), at(a, 1.04, 0.1), 0.13, "#9aa9b0", 10); m.beam(at(a, 1.03, 0.1), at(a, 1.045, 0.1), 0.16, "#7f878a", 10); }
  m.beam(at(-0.9, 0.98, 0.07), at(-0.9, 1.22, 0.07), 0.055, "#b9bfc0", 8); m.beam(at(-0.9, 1.12, 0.07), at(-0.9, 1.12, 0.17), 0.02, RED, 6);
}

function stack(m: Mesher, lod: 0 | 1 | 2): void {
  const seg = lod === 0 ? 20 : 8;
  m.cyl(0, 0, 0, 1.6, 1.6, 0.02, seg, CONC, lod < 2);
  m.cyl(0, 0, 0, 1.25, 1, 0.84, seg, "#d9d6ce", false);
  // (red and white bands at the top, as the aviation rules want)
  for (let k = 0; k < 4; k++) m.cyl(0, 0.84 + k * 0.04, 0, 1, 1, 0.04, seg, k % 2 ? "#eeeeea" : "#c0392b", false);
  m.cyl(0, 1, 0, 1, 0.7, 0.002, seg, "#2c2a28", true);
  if (lod) return;
  // the galleries round it, their rails, and the ladder up to them
  for (const y of [0.5, 0.82]) {
    const r = 1.25 - 0.25 * y / 0.84;
    m.cyl(0, y - 0.004, 0, r, r + 0.42, 0.004, 16, "#7f878a", true);
    m.cyl(0, y + 0.02, 0, r + 0.42, r + 0.42, 0.0025, 16, "#c9a53a", false);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; m.box(Math.sin(a) * (r + 0.41), y, Math.cos(a) * (r + 0.41), 0.025, 0.022, 0.025, "#c9a53a"); }
  }
  for (const x of [-0.09, 0.09]) m.beam([x, 0.02, 1.31], [x, 0.83, 1.07], 0.02, "#7f878a");
}

/** a flare stack's standard height (the instance's y scale stretches it to its own) */
export const FLARE_H = 50;

function flareStack(m: Mesher, lod: 0 | 1 | 2): void {
  const H = FLARE_H;
  m.cyl(0, 0, 0, 0.6, 0.45, H, lod === 0 ? 8 : 5, "#9aa0a4", false);
  m.cyl(0, H - 1.4, 0, 0.62, 0.62, 1.4, 6, "#3a3632", false);
  if (lod === 0) {
    m.box(0, 0, 0, 3, 0.4, 3, CONC);
    for (let i = 0; i < 3; i++) { const an = i / 3 * Math.PI * 2 + 0.4; for (const t of [0.55, 0.86]) { const r = 16 + 32 / (H * t); m.beam([0, H * t, 0], [Math.cos(an) * r, -2, Math.sin(an) * r], 0.08, "#5a5f63"); } m.box(Math.cos(an) * 16, -1.2, Math.sin(an) * 16, 1, 1.4, 1, CONC); }
  }
}

function transformer(m: Mesher, lod: 0 | 1 | 2): void {
  m.box(0, -0.9, 0, 4.4, 1.3, 7, CONC);
  m.box(0, 0.4, 0, 3, 3, 5, "#8d9a8f");
  if (lod === 2) return;
  for (const s of [-1, 1]) for (let k = -2; k <= 2; k++) m.box(s * 1.75, 0.6, k * 0.9, 0.5, 2.4, 0.12, "#7f8c82");
  m.cylX(-1, 1, 3.8, -1.8, 0.45, 8, "#8d9a8f");
  for (const x of [-0.9, 0, 0.9]) m.cyl(x, 3.4, 1.2, 0.14, 0.08, lod === 0 ? 1.4 : 1, 6, "#b56b45");
}

function gantryRow(m: Mesher, lod: 0 | 1 | 2): void {
  for (const x of [-8, 0, 8]) {
    m.beam([x, -1, -3], [x, 12, -3], lod === 2 ? 0.6 : 0.35, STEEL);
    m.beam([x, -1, 3], [x, 12, 3], lod === 2 ? 0.6 : 0.35, STEEL);
  }
  m.beam([-8, 12, -3], [8, 12, -3], 0.4, STEEL); m.beam([-8, 12, 3], [8, 12, 3], 0.4, STEEL);
  if (lod === 0) for (const x of [-6, -2, 2, 6]) for (const z of [-3, 3]) m.beam([x, 12, z], [x, 10.8, z], 0.25, GLASS);
  if (lod < 2) for (const x of [-6, -2, 2, 6]) m.box(x, 0, 0, 0.6, 3.2, 0.6, "#c9d3cf");
}

/** a window in a wall facing +z at (x, y), or turned `yaw` about the building's middle: its frame, its glass set back in it, its sill */
function opening(m: Mesher, x: number, y: number, z: number, w: number, h: number, yaw: number, glass = "#40545f"): void {
  const c = Math.cos(yaw), n = Math.sin(yaw), box = (u: number, v: number, t: number, a: number, b: number, d: number, col: string) => m.box(u * c + t * n, v, -u * n + t * c, a, b, d, col, yaw);
  box(x, y, z + 0.005, w, h, 0.02, glass);
  for (const s of [-1, 1]) box(x + s * (w / 2 + 0.04), y - 0.06, z + 0.04, 0.09, h + 0.12, 0.1, "#efece4");
  box(x, y + h, z + 0.04, w + 0.16, 0.08, 0.1, "#efece4"); box(x, y - 0.09, z + 0.07, w + 0.24, 0.09, 0.18, "#efece4"); box(x, y, z + 0.025, 0.05, h, 0.03, "#efece4");
}
/** a flat roof's parapet: a low wall round it with a coping, the roof sunk behind it */
function parapet(m: Mesher, w: number, d: number, y: number, h: number, col: string, cope: string): void {
  for (const s of [-1, 1]) {
    m.box(s * (w / 2 - 0.12), y, 0, 0.24, h, d, col); m.box(0, y, s * (d / 2 - 0.12), w - 0.48, h, 0.24, col);
    m.box(s * (w / 2 - 0.12), y + h, 0, 0.34, 0.08, d + 0.1, cope); m.box(0, y + h, s * (d / 2 - 0.12), w - 0.58, 0.08, 0.34, cope);
  }
}
/** an air conditioner's outside unit on a roof or a slab */
function condenser(m: Mesher, x: number, y: number, z: number, yaw = 0): void {
  m.box(x, y + 0.12, z, 1.1, 0.85, 0.5, "#d9d7cf", yaw); m.box(x, y, z, 0.9, 0.12, 0.4, "#6d7378", yaw);
  const c = Math.cos(yaw), n = Math.sin(yaw); m.beam([x + n * 0.24, y + 0.54, z + c * 0.24], [x + n * 0.262, y + 0.54, z + c * 0.262], 0.46, "#3f454a", 10);
}

function hall(m: Mesher, lod: 0 | 1 | 2): void {
  // (unit: 1 long × 1 wide × 1 high, scaled to a hall some 40 m wide, 140 long and 34 high; its long side along z)
  m.box(0, -0.06, 0, 1.01, 0.1, 1.003, CONC);
  m.box(0, 0, 0, 1, 1, 1, "#dcd9d0");
  m.box(0, 0.82, 0, 1.004, 0.05, 1.001, "#2f6aa0");
  if (lod === 2) return;
  // the roof stood back behind its edge, the row of fans down its ridge
  for (const s of [-1, 1]) { m.box(s * 0.494, 1, 0, 0.012, 0.03, 1, "#c4c1b8"); m.box(0, 1, s * 0.4982, 0.98, 0.03, 0.0036, "#c4c1b8"); }
  m.box(0, 1, 0, 0.3, 0.07, 0.9, "#a9aaa4"); m.box(0, 1.07, 0, 0.34, 0.012, 0.91, "#8f9290");
  for (let k = 0; k < 12; k++) for (const s of [-1, 1]) m.cyl(s * 0.33, 1, -0.44 + k * 0.08, 0.045, 0.045, 0.045, lod === 0 ? 10 : 6, "#8f9290");
  // the frames showing down its long sides, the louvres low down and the strip of windows high up between them
  const n = 18;
  for (const s of [-1, 1]) {
    m.box(s * 0.501, 0.62, 0, 0.004, 0.1, 0.97, "#4c5f6b"); m.box(s * 0.501, 0.06, 0, 0.004, 0.12, 0.97, "#8d9291");
    for (let k = 0; k <= n; k++) m.box(s * 0.504, -0.02, -0.496 + 0.992 * k / n, 0.014, 0.84, 0.005, "#c4c1b8");
    if (lod === 0) for (let j = 1; j < 6; j++) m.box(s * 0.503, 0.06 + j * 0.02, 0, 0.006, 0.004, 0.97, "#6f7575");
  }
  // the ends: the great roller door a turbine goes in by, a small one beside it, the strip of windows round the corner
  for (const s of [-1, 1]) {
    m.box(0, 0.62, s * 0.5004, 0.94, 0.1, 0.001, "#4c5f6b");
    m.box(-0.12, 0, s * 0.5006, 0.3, 0.36, 0.0014, "#6d8aa0"); m.box(-0.12, 0.36, s * 0.501, 0.33, 0.025, 0.003, "#9aa0a4");
    if (lod === 0) for (let j = 1; j < 14; j++) m.box(-0.12, j * 0.0255, s * 0.501, 0.3, 0.0035, 0.0012, "#5b7588");
    m.box(0.2, 0, s * 0.5006, 0.03, 0.07, 0.0014, "#4a4f55");
    for (let k = 0; k <= 5; k++) m.box(-0.496 + 0.992 * k / 5, -0.02, s * 0.501, 0.016, 0.84, 0.003, "#c4c1b8");
  }
}

function greenhouse(m: Mesher, lod: 0 | 1 | 2): void {
  // (unit: along z 1 long, across x 1 wide, 1 high: a half-round tunnel)
  const seg = lod === 0 ? 8 : 4, col = "#e7ece6";
  for (let k = 0; k < seg; k++) {
    const a0 = k / seg * Math.PI, a1 = (k + 1) / seg * Math.PI;
    const p = (a: number, z: number): [number, number, number] => [Math.cos(a) * 0.5, Math.sin(a), z];
    m.quad(p(a1, 0.5), p(a0, 0.5), p(a0, -0.5), p(a1, -0.5), col);
  }
  for (const z of [-0.5, 0.5]) for (let k = 0; k < seg; k++) {
    const a0 = k / seg * Math.PI, a1 = (k + 1) / seg * Math.PI;
    const pts: [number, number, number][] = [[0, 0, z], [Math.cos(a0) * 0.5, Math.sin(a0), z], [Math.cos(a1) * 0.5, Math.sin(a1), z]];
    if (z > 0) m.quad(pts[0]!, pts[1]!, pts[2]!, pts[2]!, "#d6ddd5"); else m.quad(pts[0]!, pts[2]!, pts[1]!, pts[1]!, "#d6ddd5");
  }
  // (the boards along its foot, down into the ground where that falls away)
  for (const t of [-1, 1]) m.box(t * 0.5, -0.28, 0, 0.008, 0.36, 1.002, "#a39c88");
  for (const t of [-1, 1]) m.box(0, -0.28, t * 0.5, 1, 0.31, 0.002, "#a39c88");
  if (lod === 0) for (const t of [-1, 1]) { m.box(0, 0, t * 0.5012, 0.26, 0.62, 0.0014, "#b9c4ba"); for (const u of [-0.13, 0, 0.13]) m.box(u, 0, t * 0.502, 0.012, 0.64, 0.0014, "#8f979a"); m.box(0, 0.62, t * 0.502, 0.28, 0.018, 0.0014, "#8f979a"); }
  if (lod === 0) for (let z = -0.5; z <= 0.5; z += 0.125) for (let k = 0; k < seg; k++) {
    const a0 = k / seg * Math.PI, a1 = (k + 1) / seg * Math.PI;
    m.beam([Math.cos(a0) * 0.505, Math.sin(a0) * 1.005, z], [Math.cos(a1) * 0.505, Math.sin(a1) * 1.005, z], 0.012, "#b9bfc0");
  }
}

function shed(m: Mesher, lod: 0 | 1 | 2): void {
  // (unit 1 × 1 × 1, some 12 × 9 m and 4.5 high; ribbed sheet on a frame, its roof falling to the front)
  const wall = "#c8ccce", rib = "#b7bcbf", top = (z: number) => 0.92 - z * 0.14;
  m.box(0, -0.35, 0, 1.03, 0.37, 1.04, CONC);
  if (lod === 0) {
    // (the sheet's ribs: standing in and out by a few centimetres)
    const side = (n: number, p: (t: number, o: number, y: number) => V3, h: (t: number) => number) => { for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n, a = k % 4 === 1 ? 0.004 : k % 4 === 2 ? 0.004 : 0, b = k % 4 === 0 || k % 4 === 1 ? 0.004 : 0; m.quad(p(t0, a, 0), p(t1, b, 0), p(t1, b, h(t1)), p(t0, a, h(t0)), k % 4 === 1 ? wall : rib); } };
    side(48, (t, o, y) => [t - 0.5, y, 0.496 + o], () => top(0.5)); side(48, (t, o, y) => [0.5 - t, y, -0.496 - o], () => top(-0.5));
    side(36, (t, o, y) => [0.496 + o, y, 0.5 - t], t => top(0.5 - t)); side(36, (t, o, y) => [-0.496 - o, y, t - 0.5], t => top(t - 0.5));
  } else {
    m.quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, top(0.5), 0.5], [-0.5, top(0.5), 0.5], wall); m.quad([0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, top(-0.5), -0.5], [0.5, top(-0.5), -0.5], wall);
    m.quad([0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, top(-0.5), -0.5], [0.5, top(0.5), 0.5], wall); m.quad([-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, top(0.5), 0.5], [-0.5, top(-0.5), -0.5], wall);
  }
  // the roof: a sheet with some thickness to it, out over the walls
  const y0 = top(0.55), y1 = top(-0.54), T = 0.022;
  m.quad([-0.53, y0 + T, 0.55], [0.53, y0 + T, 0.55], [0.53, y1 + T, -0.54], [-0.53, y1 + T, -0.54], "#a9b9c4"); m.quad([-0.53, y1, -0.54], [0.53, y1, -0.54], [0.53, y0, 0.55], [-0.53, y0, 0.55], "#8b979f");
  m.quad([-0.53, y0, 0.55], [0.53, y0, 0.55], [0.53, y0 + T, 0.55], [-0.53, y0 + T, 0.55], "#8b979f"); m.quad([0.53, y1, -0.54], [-0.53, y1, -0.54], [-0.53, y1 + T, -0.54], [0.53, y1 + T, -0.54], "#8b979f");
  m.quad([0.53, y0, 0.55], [0.53, y1, -0.54], [0.53, y1 + T, -0.54], [0.53, y0 + T, 0.55], "#8b979f"); m.quad([-0.53, y1, -0.54], [-0.53, y0, 0.55], [-0.53, y0 + T, 0.55], [-0.53, y1 + T, -0.54], "#8b979f");
  // the sliding doors on their rail, one a little open on the dark inside
  if (lod < 2) { m.box(0.02, 0, 0.503, 0.46, 0.66, 0.006, "#23272a"); m.box(-0.13, 0.01, 0.514, 0.24, 0.66, 0.012, "#6d7f8a"); m.box(0.17, 0.01, 0.52, 0.22, 0.66, 0.012, "#647580"); }
  if (lod) return;
  m.box(0.02, 0.67, 0.518, 0.62, 0.02, 0.02, "#7f878a");
  for (const [x, z] of [[-0.13, 0.521], [0.17, 0.527]] as const) { for (const u of [-0.105, 0, 0.105]) m.box(x + u * (x > 0 ? 0.92 : 1), 0.01, z, 0.01, 0.66, 0.006, "#54646e"); m.box(x, 0.33, z, 0.22, 0.016, 0.006, "#54646e"); }
  for (const x of [-0.42, 0.42]) m.box(x, 0.45, 0.503, 0.08, 0.16, 0.006, "#40545f");
  for (let k = -2; k <= 2; k++) m.box(k * 0.2, top(-0.2) + T, -0.2, 0.07, 0.012, 0.3, "#d5dcd8");
}

function farmhouse(m: Mesher, lod: 0 | 1 | 2): void {
  // a farm's rest house: one floor on a plinth, a deep shaded porch on pillars along the front, a flat roof behind a parapet
  const cream = "#cfc2a6";
  m.box(0, -1.4, 0, 14.5, 1.7, 12.5, CONC);
  m.box(0, 0.3, -1.3, 14, 3.7, 9.4, SAND);
  m.box(0, 4, 0, 14.2, 0.3, 12.2, cream, 0, true);
  if (lod === 2) { m.box(-4, 4.3, -2.6, 3, 2.3, 3, SAND); return; }
  for (let k = 0; k < 5; k++) { const x = -6.7 + k * 3.35; m.box(x, 0.3, 5.7, 0.42, 3.7, 0.42, cream); if (lod === 0) { m.box(x, 0.3, 5.7, 0.58, 0.3, 0.58, "#b9ad92"); m.box(x, 3.7, 5.7, 0.62, 0.3, 0.62, "#b9ad92"); } }
  parapet(m, 14, 12, 4.3, 0.75, SAND, cream);
  // (the stair up to the roof, the water tank on its stand, the air conditioning)
  m.box(-4, 4.3, -2.6, 3, 2.3, 3, SAND); m.box(-4, 6.6, -2.6, 3.3, 0.16, 3.3, cream); m.box(-4, 4.3, -1.08, 0.95, 2, 0.06, "#6b5138");
  m.cyl(3.6, 5.1, -3, 0.85, 0.85, 1.3, lod === 0 ? 14 : 8, "#ece9e0"); m.cyl(3.6, 6.4, -3, 0.85, 0.25, 0.2, lod === 0 ? 14 : 8, "#dedbd1");
  if (lod) return;
  m.box(3.6, 5, -3, 1.8, 0.1, 1.8, "#7f878a", 0, true); for (const u of [-0.8, 0.8]) for (const v of [-0.8, 0.8]) m.box(3.6 + u, 4.3, -3 + v, 0.09, 0.7, 0.09, "#7f878a");
  for (const x of [0.2, 1.7]) condenser(m, x, 4.3, -4.6);
  // the way in: two steps, a timber door in its frame, a lamp each side of it
  m.box(0, -1.2, 6.45, 3.4, 1.35, 0.42, CONC); m.box(0, -1.2, 6.85, 3.4, 1.2, 0.42, CONC);
  m.box(0, 0.3, 3.43, 1.7, 2.6, 0.12, "#efece4"); for (const s of [-1, 1]) { m.box(s * 0.36, 0.32, 3.5, 0.66, 2.35, 0.05, "#6b4a30"); m.box(s * 0.36, 1.5, 3.53, 0.42, 0.9, 0.03, "#7d5a3c"); m.box(s * 1.35, 2.1, 3.48, 0.16, 0.32, 0.16, "#3a3d3f"); }
  for (const x of [-4.8, -2.6, 2.6, 4.8]) opening(m, x, 1.3, 3.4, 1.3, 1.35, 0);
  for (const s of [-1, 1]) for (const z of [-3.8, -0.6]) opening(m, z, 1.4, 7, 1.2, 1.2, s * Math.PI / 2);
  for (const x of [-4.2, 0, 4.2]) opening(m, x, 1.6, 6, 1.1, 1, Math.PI);
}

function gate(m: Mesher, lod: 0 | 1 | 2): void {
  // (unit: 6 m wide (x), its posts capped, the leaves ajar: sheet steel in a frame)
  for (const s of [-1, 1]) { m.box(s * 3.3, -1, 0, 0.6, 3.7, 0.6, "#cfc2a6"); m.box(s * 3.3, 2.7, 0, 0.78, 0.14, 0.78, "#b9ad92"); if (lod === 0) { m.box(s * 3.3, 2.84, 0, 0.3, 0.32, 0.3, "#f3ead0"); m.box(s * 3.3, 3.16, 0, 0.4, 0.06, 0.4, "#3c4045"); } }
  if (lod === 2) return;
  for (const [s, a] of [[-1, 0.21], [1, 0.49]] as const) {
    const L = 2.86, c = Math.cos(a), n = Math.sin(a), at = (u: number, t = 0): [number, number] => [s * (3 - u * c + t * n), u * n + t * c], yaw = s * a;
    const bar = (u: number, y: number, w: number, h: number, d: number, col: string, t = 0) => { const [x, z] = at(u, t); m.box(x, y, z, w, h, d, col, yaw, true); };
    bar(L / 2, 0.12, L, 2.05, 0.05, "#46525a");
    if (lod) continue;
    for (const y of [0.1, 1.1, 2.12]) bar(L / 2, y, L + 0.06, 0.09, 0.11, "#2f363b");
    for (const u of [0.04, L / 2, L - 0.04]) bar(u, 0.1, 0.09, 2.1, 0.11, "#2f363b");
    for (let k = 1; k < 9; k++) bar(k * L / 9, 2.2, 0.03, 0.26, 0.03, "#2f363b");
  }
}

/** the two faces of a wheel `half` either side of (x, y, z), its axle along x */
function disc(m: Mesher, x: number, y: number, z: number, half: number, r: number, col: string): void {
  const rgb = colour(col);
  for (let k = 0; k < 12; k++) { const p = (s: number, i: number): V3 => [x + s * half, y + Math.sin(i / 12 * Math.PI * 2) * r, z + Math.cos(i / 12 * Math.PI * 2) * r]; m.tri([x + half, y, z], p(1, k + 1), p(1, k), rgb); m.tri([x - half, y, z], p(-1, k), p(-1, k + 1), rgb); }
}

function pivot(m: Mesher, lod: 0 | 1 | 2): void {
  // (unit reach 100 m along +x; its towers on wheels every 25 m, the truss over them)
  m.cyl(0, 0, 0, 0.6, 0.4, 4.2, 6, "#9aa0a4");
  for (let x = 0; x < 100; x += 25) {
    const x1 = x + 25;
    m.beam([x, 4, 0], [x1, 4, 0], 0.22, "#c9ccce");
    if (lod < 2) { m.beam([x, 4, 0], [x + 12.5, 2.3, 0], 0.06, "#c9ccce"); m.beam([x + 12.5, 2.3, 0], [x1, 4, 0], 0.06, "#c9ccce"); }
    m.beam([x1, 0.6, -2], [x1, 4, 0], 0.16, "#9aa0a4"); m.beam([x1, 0.6, 2], [x1, 4, 0], 0.16, "#9aa0a4");
    if (lod < 2) m.beam([x1, 0.6, -2], [x1, 0.6, 2], 0.14, "#9aa0a4");
    if (lod === 0) for (const z of [-2, 2]) { m.beam([x1 - 0.17, 0.6, z], [x1 + 0.17, 0.6, z], 0.85, "#3a3b3e", 12); for (const s of [-1, 1]) m.beam([x1 + s * 0.16, 0.6, z], [x1 + s * 0.19, 0.6, z], 0.4, "#c9ccce", 8); disc(m, x1, 0.6, z, 0.17, 0.6, "#2c2d2f"); }
    if (lod === 0) for (let s = x + 3; s < x1; s += 4) m.beam([s, 4, 0], [s, 2.6, 0], 0.04, "#7c8386");
  }
}

function sprinkler(m: Mesher, lod: 0 | 1 | 2): void {
  // (unit length 100 along x)
  m.cylX(-50, 50, 0.15, 0, 0.06, 4, "#cfd3d2");
  if (lod < 2) for (let x = -48; x <= 48; x += 8) { m.beam([x, 0.1, 0], [x, 1.3, 0], 0.04, "#9aa0a4"); if (lod === 0) m.box(x, 1.3, 0, 0.12, 0.1, 0.12, "#c9a53a"); }
}

function solar(m: Mesher, lod: 0 | 1 | 2): void {
  // (unit length 1 along x; 4 m of panels tilted to face south, +z)
  m.quad([-0.5, 2.2, -2], [-0.5, 0.6, 1.6], [0.5, 0.6, 1.6], [0.5, 2.2, -2], "#1f3550");
  m.quad([-0.5, 2.18, -2], [0.5, 2.18, -2], [0.5, 0.58, 1.6], [-0.5, 0.58, 1.6], "#9aa0a4");
  if (lod === 2) return;
  // (it's stretched along x to some 40 m: a post every few metres, a thin sheet's edge, the joints between the panels)
  const n = lod === 0 ? 8 : 4;
  for (let k = 0; k < n; k++) { const x = -0.47 + k * 0.94 / (n - 1); m.box(x, -0.7, -1.5, 0.003, 2.66, 0.12, "#9aa0a4"); m.box(x, -0.7, 1.1, 0.003, 1.5, 0.12, "#9aa0a4"); if (lod === 0) m.quad([x - 0.0015, 0.05, 1.05], [x + 0.0015, 0.05, 1.05], [x + 0.0015, 1.7, -1.4], [x - 0.0015, 1.7, -1.4], "#7f878a", true); }
  m.quad([-0.5, 0.53, 1.6], [0.5, 0.53, 1.6], [0.5, 0.6, 1.6], [-0.5, 0.6, 1.6], "#b9bfc0"); m.quad([0.5, 2.13, -2], [-0.5, 2.13, -2], [-0.5, 2.2, -2], [0.5, 2.2, -2], "#b9bfc0");
  if (lod) return;
  const on = (t: number): [number, number] => [2.2 - 1.6 * t + 0.006, -2 + 3.6 * t];
  for (const t of [1 / 3, 2 / 3]) { const [y0, z0] = on(t - 0.005), [y1, z1] = on(t + 0.005); m.quad([-0.5, y0, z0], [-0.5, y1, z1], [0.5, y1, z1], [0.5, y0, z0], "#8fa0ad"); }
  for (let k = 1; k < 20; k++) { const x = -0.5 + k / 20, [y0, z0] = on(0), [y1, z1] = on(1); m.quad([x - 0.0005, y0, z0], [x - 0.0005, y1, z1], [x + 0.0005, y1, z1], [x + 0.0005, y0, z0], "#8fa0ad"); }
}

function vessel(m: Mesher, lod: 0 | 1 | 2): void {
  const seg = lod === 0 ? 16 : 8, col = "#d8d6cf";
  m.cylX(-6.4, 6.4, 3, 0, 2, seg, col);
  // (its ends: dished, as a pressure vessel's are)
  const dish = lod === 0 ? [[0, 2], [0.45, 1.75], [0.8, 1.15], [0.95, 0]] : [[0, 2], [0.7, 1.4], [0.95, 0]];
  for (const s of [-1, 1]) {
    for (let j = 0; j + 1 < dish.length; j++) for (let k = 0; k < seg; k++) {
      const p = (q: number[], i: number): V3 => { const a = i / seg * Math.PI * 2; return [s * (6.4 + q[0]!), 3 + Math.sin(a) * q[1]!, Math.cos(a) * q[1]!]; }, A = p(dish[j]!, k), B = p(dish[j]!, k + 1), C = p(dish[j + 1]!, k + 1), D = p(dish[j + 1]!, k);
      if (s > 0) m.quad(B, A, D, C, col); else m.quad(A, B, C, D, col);
    }
    m.box(s * 4, -0.9, 0, 0.9, 1.3, 3.6, CONC); m.box(s * 4, 0.4, 0, 0.5, 1.3, 2.8, CONC);
  }
  if (lod) return;
  m.beam([-3, 4.9, 0], [-3, 6.5, 0], 0.32, GREY, 8); m.beam([-3, 6.5, 0], [8.4, 6.5, 0], 0.3, GREY, 8); m.beam([8.4, 6.6, 0], [8.4, -0.4, 0], 0.3, GREY, 8);
  for (const x of [-3, 8.4]) m.beam([x, 5.2, 0], [x, 5.32, 0], 0.5, STEEL_D, 10);
  // (the walkway along its top, its rail and ladder; the manhole)
  m.box(1.2, 5.02, 0, 6, 0.08, 1.2, STEEL_D, 0, true);
  for (const z of [-0.58, 0.58]) { m.beam([-1.8, 6.1, z], [4.2, 6.1, z], 0.05, "#c9a53a"); for (let x = -1.8; x < 4.3; x += 1.5) m.beam([x, 5.05, z], [x, 6.1, z], 0.05, "#c9a53a"); }
  for (const x of [1, 1.5]) m.beam([x, 0, 2.15], [x, 6.1, 2.05], 0.05, STEEL_D); for (let y = 0.4; y < 5.6; y += 0.45) m.beam([1, y, 2.14], [1.5, y, 2.14], 0.035, STEEL_D);
  m.beam([1.25, 5.06, 0.6], [1.25, 5.06, 2.1], 0.5, STEEL_D);
}

function control(m: Mesher, lod: 0 | 1 | 2): void {
  // a substation's control room: rendered walls on a plinth, a parapet, steel doors under a canopy, louvres, its air conditioning beside it
  const wall = "#e2dccd";
  m.box(0, -1.2, 0, 12.4, 1.5, 8.4, CONC);
  m.box(0, 0.3, 0, 12, 4.3, 8, wall); m.box(0, 4.55, 0, 12.1, 0.12, 8.1, "#b9b2a0");
  if (lod === 2) return;
  parapet(m, 12, 8, 4.6, 0.6, wall, "#b9b2a0");
  for (const x of [-3.6, 3.6]) { m.box(x, 0.3, 4.03, 1.9, 2.5, 0.07, "#8d9a8f"); m.box(x, 0.3, 4.07, 0.04, 2.45, 0.03, "#4a4f55"); m.box(x, 3, 4.6, 2.7, 0.14, 1.3, "#b9b2a0", 0, true); }
  if (lod) return;
  m.box(0, 0.05, 4.75, 11, 0.2, 1.1, CONC);
  for (const x of [-1.2, 1.2]) opening(m, x, 1.7, 4, 1.5, 1, 0);
  for (const s of [-1, 1]) { for (const z of [-2, 2]) { m.box(s * 6.03, 2.9, z, 0.06, 0.9, 1.4, "#6d7378"); for (let j = 0; j < 5; j++) m.box(s * 6.06, 2.95 + j * 0.17, z, 0.05, 0.05, 1.4, "#9aa0a4"); } }
  for (const x of [-3, 0, 3]) opening(m, x, 2.4, 4, 1.3, 0.8, Math.PI);
  for (const x of [-3.5, -1.8, 1.8, 3.5]) condenser(m, x, 4.67, -1.5);
  m.box(3.6, 1.6, 4.13, 0.5, 0.4, 0.02, "#e0b93a");
}

/** a prop kind's model at a level of detail (null: it isn't drawn as a model) */
export function propModel(kind: PropKind, lod: 0 | 1 | 2): THREE.BufferGeometry | null {
  const m = new Mesher();
  switch (kind) {
    case PropKind.Well: wellhead(m, lod); break;
    case PropKind.Pump: pumpjack(m, lod); break;
    case PropKind.Tank: tank(m, lod); break;
    case PropKind.Flare: flareStack(m, lod); break;
    case PropKind.Transformer: transformer(m, lod); break;
    case PropKind.GantryRow: gantryRow(m, lod); break;
    case PropKind.Control: control(m, lod); break;
    case PropKind.Hall: hall(m, lod); break;
    case PropKind.Stack: stack(m, lod); break;
    case PropKind.Greenhouse: greenhouse(m, lod); break;
    case PropKind.Shed: shed(m, lod); break;
    case PropKind.Farmhouse: farmhouse(m, lod); break;
    case PropKind.Gate: gate(m, lod); break;
    case PropKind.Pivot: pivot(m, lod); break;
    case PropKind.Sprinkler: sprinkler(m, lod); break;
    case PropKind.Solar: solar(m, lod); break;
    case PropKind.Vessel: vessel(m, lod); break;
    default: return null;
  }
  return m.triangles ? m.geometry() : null;
}

/**
 * How a prop's model is scaled to its sizes (x across, y up, z along): most are drawn to size; the
 * tanks, stacks, halls, greenhouses, sheds, control buildings, pivots, sprinkler lines and panel rows
 * are drawn to a unit and stretched.
 */
export function propScale(kind: PropKind, a: number, b: number, c: number): [number, number, number] {
  switch (kind) {
    case PropKind.Tank: return [a, c, a];
    case PropKind.Stack: return [a, c, a];
    case PropKind.Flare: return [1, c / FLARE_H, 1];
    case PropKind.Hall: return [b, c, a];
    case PropKind.Greenhouse: return [b, c, a];
    case PropKind.Shed: return [a, c, b];
    case PropKind.Control: return [a / 12, c / 5, b / 8];
    case PropKind.Pivot: return [a / 100, 1, 1];
    case PropKind.Sprinkler: return [a / 100, 1, 1];
    case PropKind.Solar: return [a, 1, 1];
    case PropKind.Gate: return [a / 6, 1, 1];
    default: return [1, 1, 1];
  }
}

/** a prop's height (for its bounds and how far it's seen), m */
export function propHeight(kind: PropKind, c: number): number {
  switch (kind) {
    case PropKind.Tank: case PropKind.Stack: case PropKind.Hall: case PropKind.Greenhouse: case PropKind.Shed: case PropKind.Control: return c;
    case PropKind.Flare: return c + 8;
    case PropKind.GantryRow: return 13;
    case PropKind.Farmhouse: return 7;
    case PropKind.Vessel: return 7;
    case PropKind.Transformer: return 5;
    case PropKind.Pump: return 7;
    default: return 3;
  }
}
