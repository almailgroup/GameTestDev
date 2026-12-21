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

const RED = "#b3423a", YEL = "#c9a53a", GREY = "#8d9498", SAND = "#d7c7a2", ROOF = "#b8b2a5";

/** a chain-link run's posts and rails (the mesh itself is the walls' see-through panel) */
function chainRuns(m: Mesher, pts: [number, number, number, number][], h: number, lod: 0 | 1 | 2): void {
  for (const [x0, z0, x1, z1] of pts) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 3));
    if (lod === 0) for (let i = 0; i <= n; i++) { const t = i / n; m.beam([x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t], [x0 + (x1 - x0) * t, h, z0 + (z1 - z0) * t], 0.08, "#959b9f"); }
    m.beam([x0, h, z0], [x1, h, z1], lod === 0 ? 0.06 : 0.12, "#959b9f");
    // (the mesh: see-through)
    m.alpha = 0.2;
    m.quad([x0, 0.05, z0], [x1, 0.05, z1], [x1, h, z1], [x0, h, z0], "#a3a9ab", true);
    m.alpha = 1;
  }
}

function wellhead(m: Mesher, lod: 0 | 1 | 2): void {
  m.box(0, 0, 0, 3.4, 0.12, 3.4, CONC);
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
  m.box(0, 0, -1.6, 2, 0.3, 9.4, "#5a5f63");
  for (const s of [-1, 1]) { m.beam([s * 0.95, 0.3, 0.9], [s * 0.3, 5.1, -0.5], 0.24, col); if (lod < 2) m.beam([s * 0.95, 0.3, -2], [s * 0.3, 5.1, -0.5], 0.2, col); }
  m.beam([0, 5.6, -4.3], [0, 5.0, 4.0], 0.5, col);
  m.box(0, 4.0, 4.0, 0.44, 2.2, 1.2, acc);
  m.box(0, 0.3, -3.9, 1.1, 2.7, 1.4, col);
  if (lod < 2) { m.box(0, 1.6, -3.9, 1.9, 1.6, 0.5, acc); m.beam([0, 2.5, -3.9], [0, 5.5, -4.2], 0.25, col); m.beam([0, 0, 4.8], [0, 4.0, 4.8], 0.06, "#c9ccce"); m.box(0, 0, 4.8, 0.5, 1.2, 0.5, RED); }
  const e = 7;
  if (lod < 2) chainRuns(m, [[-4, -e, 4, -e], [-4, -e, -4, e], [4, -e, 4, e], [-4, e, -1.5, e], [1.5, e, 4, e]], 2, lod);
}

function tank(m: Mesher, lod: 0 | 1 | 2): void {
  const seg = lod === 0 ? 24 : lod === 1 ? 14 : 8;
  m.cyl(0, 0, 0, 1, 1, 0.96, seg, "#e4e2da", false);
  m.cyl(0, 0.96, 0, 1.005, 1.005, 0.04, seg, "#9aa9b0", false);
  m.cyl(0, 1, 0, 1, 0.12, 0.08, seg, "#c9c6ba", true);
}

function stack(m: Mesher, lod: 0 | 1 | 2): void {
  const seg = lod === 0 ? 14 : 8;
  m.cyl(0, 0, 0, 1.25, 1, 0.84, seg, "#d9d6ce", false);
  // (red and white bands at the top, as the aviation rules want)
  for (let k = 0; k < 4; k++) m.cyl(0, 0.84 + k * 0.04, 0, 1, 1, 0.04, seg, k % 2 ? "#eeeeea" : "#c0392b", false);
  m.cyl(0, 1, 0, 1, 0.7, 0.002, seg, "#2c2a28", true);
}

/** a flare stack's standard height (the instance's y scale stretches it to its own) */
export const FLARE_H = 50;

function flareStack(m: Mesher, lod: 0 | 1 | 2): void {
  const H = FLARE_H;
  m.cyl(0, 0, 0, 0.6, 0.45, H, lod === 0 ? 8 : 5, "#9aa0a4", false);
  m.cyl(0, H - 1.4, 0, 0.62, 0.62, 1.4, 6, "#3a3632", false);
  if (lod === 0) {
    m.box(0, 0, 0, 3, 0.4, 3, CONC);
    for (let i = 0; i < 3; i++) { const an = i / 3 * Math.PI * 2 + 0.4; m.beam([0, H * 0.55, 0], [Math.cos(an) * 16, 0, Math.sin(an) * 16], 0.08, "#5a5f63"); m.beam([0, H * 0.86, 0], [Math.cos(an) * 16, 0, Math.sin(an) * 16], 0.08, "#5a5f63"); }
  }
}

function transformer(m: Mesher, lod: 0 | 1 | 2): void {
  m.box(0, 0, 0, 4.4, 0.4, 7, CONC);
  m.box(0, 0.4, 0, 3, 3, 5, "#8d9a8f");
  if (lod === 2) return;
  for (const s of [-1, 1]) for (let k = -2; k <= 2; k++) m.box(s * 1.75, 0.6, k * 0.9, 0.5, 2.4, 0.12, "#7f8c82");
  m.cylX(-1, 1, 3.8, -1.8, 0.45, 8, "#8d9a8f");
  for (const x of [-0.9, 0, 0.9]) m.cyl(x, 3.4, 1.2, 0.14, 0.08, lod === 0 ? 1.4 : 1, 6, "#b56b45");
}

function gantryRow(m: Mesher, lod: 0 | 1 | 2): void {
  for (const x of [-8, 0, 8]) {
    m.beam([x, 0, -3], [x, 12, -3], lod === 2 ? 0.6 : 0.35, STEEL);
    m.beam([x, 0, 3], [x, 12, 3], lod === 2 ? 0.6 : 0.35, STEEL);
  }
  m.beam([-8, 12, -3], [8, 12, -3], 0.4, STEEL); m.beam([-8, 12, 3], [8, 12, 3], 0.4, STEEL);
  if (lod === 0) for (const x of [-6, -2, 2, 6]) for (const z of [-3, 3]) m.beam([x, 12, z], [x, 10.8, z], 0.25, GLASS);
  if (lod < 2) for (const x of [-6, -2, 2, 6]) m.box(x, 0, 0, 0.6, 3.2, 0.6, "#c9d3cf");
}

function building(m: Mesher, w: number, d: number, h: number, wall: string, roof: string, lod: 0 | 1 | 2, door = true): void {
  m.box(0, 0, 0, w, h, d, wall);
  m.box(0, h, 0, w + 0.3, 0.4, d + 0.3, roof);
  if (lod === 0) {
    if (door) m.box(0, 0, d / 2 + 0.01, 1.6, 2.4, 0.05, "#4a4f55");
    for (let x = -w / 2 + 2; x < w / 2 - 1.5; x += 3.2) if (Math.abs(x) > 1.5) m.box(x, h * 0.45, d / 2 + 0.01, 1.2, 1.1, 0.05, "#5b7280");
  }
}

function hall(m: Mesher, lod: 0 | 1 | 2): void {
  // (unit: 1 long × 1 wide × 1 high, scaled; its long side along z)
  m.box(0, 0, 0, 1, 1, 1, "#dcd9d0");
  m.box(0, 0.82, 0, 1.004, 0.05, 1.004, "#2f6aa0");
  if (lod < 2) m.box(0, 1, 0, 0.9, 0.06, 0.96, "#a9aaa4");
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
  if (lod === 0) for (let z = -0.5; z <= 0.5; z += 0.125) for (let k = 0; k < seg; k++) {
    const a0 = k / seg * Math.PI, a1 = (k + 1) / seg * Math.PI;
    m.beam([Math.cos(a0) * 0.505, Math.sin(a0) * 1.005, z], [Math.cos(a1) * 0.505, Math.sin(a1) * 1.005, z], 0.012, "#b9bfc0");
  }
}

function shed(m: Mesher, lod: 0 | 1 | 2): void {
  // (unit 1 × 1 × 1; a corrugated roof sloping one way)
  m.box(0, 0, 0, 1, 0.85, 1, "#c8ccce");
  m.quad([-0.52, 0.85, 0.52], [0.52, 0.85, 0.52], [0.52, 1, -0.52], [-0.52, 1, -0.52], "#a9b9c4");
  m.quad([0.5, 0.85, 0.5], [0.5, 0.85, -0.5], [0.5, 1, -0.5], [0.5, 0.85, 0.5], "#c8ccce");
  m.quad([-0.5, 0.85, -0.5], [-0.5, 0.85, 0.5], [-0.5, 0.85, 0.5], [-0.5, 1, -0.5], "#c8ccce");
  if (lod === 0) m.box(0, 0, 0.505, 0.5, 0.7, 0.01, "#6d7378");
}

function farmhouse(m: Mesher, lod: 0 | 1 | 2): void {
  building(m, 14, 12, 4.2, SAND, "#cfc2a6", lod);
  if (lod < 2) { m.box(3, 4.6, -2, 1.6, 1.2, 1.6, "#e9e7e0"); m.box(-4, 4.6, 2, 3, 2.4, 3, "#9b8a6a"); }
}

function gate(m: Mesher, lod: 0 | 1 | 2): void {
  // (unit: 6 m wide (x), its posts, the leaves ajar)
  for (const s of [-1, 1]) m.box(s * 3.25, 0, 0, 0.5, 2.8, 0.5, "#cfc2a6");
  if (lod < 2) {
    m.quad([-3, 0.1, 0], [-0.2, 0.1, 0.6], [-0.2, 2.1, 0.6], [-3, 2.1, 0], "#3c4045", true);
    m.quad([3, 0.1, 0], [0.4, 0.1, 1.4], [0.4, 2.1, 1.4], [3, 2.1, 0], "#3c4045", true);
  }
}

function pivot(m: Mesher, lod: 0 | 1 | 2): void {
  // (unit reach 100 m along +x; its towers on wheels every 25 m, the truss over them)
  m.cyl(0, 0, 0, 0.6, 0.4, 4.2, 6, "#9aa0a4");
  for (let x = 0; x < 100; x += 25) {
    const x1 = x + 25;
    m.beam([x, 4, 0], [x1, 4, 0], 0.22, "#c9ccce");
    if (lod < 2) { m.beam([x, 4, 0], [x + 12.5, 2.3, 0], 0.06, "#c9ccce"); m.beam([x + 12.5, 2.3, 0], [x1, 4, 0], 0.06, "#c9ccce"); }
    m.beam([x1, 0.6, -2], [x1, 4, 0], 0.16, "#9aa0a4"); m.beam([x1, 0.6, 2], [x1, 4, 0], 0.16, "#9aa0a4");
    if (lod === 0) for (const z of [-2, 2]) m.cyl(x1, 0, z, 0.6, 0.6, 0.5, 8, "#3a3b3e");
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
  if (lod === 0) for (const x of [-0.45, 0, 0.45]) { m.beam([x, 0, -1.6], [x, 1.98, -1.6], 0.006, "#9aa0a4"); m.beam([x, 0, 1.2], [x, 0.76, 1.2], 0.006, "#9aa0a4"); }
}

function vessel(m: Mesher, lod: 0 | 1 | 2): void {
  m.cylX(-7, 7, 3, 0, 2, lod === 0 ? 12 : 6, "#d8d6cf");
  for (const s of [-1, 1]) { m.box(s * 4, 0, 0, 0.6, 1.6, 3, CONC); m.cyl(s * 7, 1.5, 0, 0.1, 1.6, 0.01, 6, "#d8d6cf"); }
  if (lod === 0) { m.beam([-3, 5, 0], [-3, 6.5, 0], 0.4, GREY); m.beam([-3, 6.5, 0], [8, 6.5, 0], 0.35, GREY); m.beam([8, 6.5, 0], [8, 0.5, 0], 0.35, GREY); }
}

function control(m: Mesher, lod: 0 | 1 | 2): void { building(m, 12, 8, 5, "#e2dccd", ROOF, lod); }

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
