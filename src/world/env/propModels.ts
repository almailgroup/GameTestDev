import * as THREE from "three";
import { lit } from "./shared";
import type { PropKind } from "./propSpots";

/**
 * The street furniture's close-up models, made here rather than loaded: benches, café tables and
 * chairs, parasols, bollards, loungers, the pens' sheep. Each is built once, in metres, its foot at 0
 * and its front +z, out of bevelled boxes, swept tubes and turned shapes, at two levels of detail, and
 * drawn instanced by the prop layer (`Props`) like the loaded models. The parts that come in a
 * colour of their own (a parasol's cloth, a bench's slats) take each spot's `paint`.
 */

type V = [number, number, number];
/** how a part is finished: its colour, whether it takes the spot's paint (0 … 1), how polished it is (0 … 1) */
interface Skin { col: string; paint?: number; gloss?: number }

const _c = new THREE.Color(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();

/** gathers a model's parts into one geometry: position, normal, colour, and `aSkin` (paint, gloss) */
class Shaper {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly skin: number[] = [];
  private readonly idx: number[] = [];
  private readonly m = new THREE.Matrix4();
  constructor(readonly fine: boolean) {}

  /** builds in a frame moved to (x, y, z), turned `yaw` about the upright after `tilt` about its x */
  at(x: number, y: number, z: number, yaw: number, tilt: number, build: () => void): void {
    const was = this.m.clone();
    this.m.multiply(new THREE.Matrix4().makeTranslation(x, y, z)).multiply(new THREE.Matrix4().makeRotationY(yaw)).multiply(new THREE.Matrix4().makeRotationX(tilt));
    build();
    this.m.copy(was);
  }

  private vert(p: V, n: V, s: Skin, shade = 1): number {
    _v.set(...p).applyMatrix4(this.m); _n.set(...n).transformDirection(this.m); _c.set(s.col).multiplyScalar(shade);
    this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z); this.col.push(_c.r, _c.g, _c.b); this.skin.push(s.paint ?? 0, s.gloss ?? 0.2);
    return this.pos.length / 3 - 1;
  }
  private tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }

  /** a box, its foot's middle at (x, y, z), its edges eased by `e` (each face keeps its own light, the edge turns between them) */
  box(x: number, y: number, z: number, w: number, h: number, d: number, s: Skin, e = 0.006): void {
    const H: V = [w / 2, h / 2, d / 2], E = this.fine ? Math.min(e, w * 0.45, h * 0.45, d * 0.45) : 0, at = new Map<string, number>();
    // (each corner three times over: once for each of the faces that meet there)
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (let f = 0; f < 3; f++) {
      const g: V = [sx, sy, sz], p = H.map((h, i) => g[i]! * (h - (i === f ? 0 : E))) as V, n: V = [0, 0, 0];
      n[f] = g[f]!;
      at.set(`${sx}${sy}${sz}${f}`, this.vert([x + p[0], y + h / 2 + p[1], z + p[2]], n, s));
    }
    const id = (g: number[], f: number) => at.get(`${g[0]}${g[1]}${g[2]}${f}`)!;
    const quad = (a: number, b: number, c: number, q: number, out: V) => {
      const P = (i: number, t: THREE.Vector3) => t.fromArray(this.pos, i * 3), o = P(a, _v).clone();
      _n.crossVectors(P(b, _a).sub(o), P(c, _b).sub(o));
      const flip = _n.dot(_a.set(...out).transformDirection(this.m)) < 0;
      if (flip) { this.tri(a, c, b); this.tri(a, q, c); } else { this.tri(a, b, c); this.tri(a, c, q); }
    };
    for (let f = 0; f < 3; f++) for (const s1 of [-1, 1]) {
      const u = (f + 1) % 3, v = (f + 2) % 3, g = (a: number, b: number) => { const r = [0, 0, 0]; r[f] = s1; r[u] = a; r[v] = b; return r; }, out: V = [0, 0, 0];
      out[f] = s1;
      quad(id(g(-1, -1), f), id(g(1, -1), f), id(g(1, 1), f), id(g(-1, 1), f), out);
      if (!E) continue;
      for (const s2 of [-1, 1]) {
        // (the eased edge between this face and the next one round)
        const e0 = [0, 0, 0], e1 = [0, 0, 0], o2: V = [0, 0, 0];
        e0[f] = e1[f] = s1; e0[u] = e1[u] = s2; e0[v] = -1; e1[v] = 1; o2[f] = s1; o2[u] = s2;
        quad(id(e0, f), id(e1, f), id(e1, u), id(e0, u), o2);
      }
    }
    if (E) for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const g = [sx, sy, sz], odd = sx * sy * sz > 0;
      this.tri(id(g, 0), id(g, odd ? 1 : 2), id(g, odd ? 2 : 1));
    }
  }

  /** a round bar of radius `r` along the points (its ends closed) */
  bar(pts: readonly V[], r: number, s: Skin, sides = this.fine ? 8 : 4): void {
    const T: THREE.Vector3[] = pts.map((_, i) => new THREE.Vector3(...pts[Math.min(i + 1, pts.length - 1)]!).sub(_v.set(...pts[Math.max(i - 1, 0)]!)).normalize());
    const side = new THREE.Vector3(), up = new THREE.Vector3(), rows: number[][] = [];
    side.crossVectors(T[0]!, Math.abs(T[0]!.y) > 0.9 ? _a.set(1, 0, 0) : _a.set(0, 1, 0)).normalize();
    pts.forEach((p, i) => {
      up.crossVectors(side, T[i]!).normalize(); side.crossVectors(T[i]!, up).normalize();
      const row: number[] = [];
      for (let j = 0; j < sides; j++) {
        const a = j / sides * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), n: V = [side.x * c + up.x * q, side.y * c + up.y * q, side.z * c + up.z * q];
        row.push(this.vert([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n, s));
      }
      rows.push(row);
    });
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < sides; j++) {
      const a = rows[i]![j]!, b = rows[i]![(j + 1) % sides]!, c = rows[i + 1]![(j + 1) % sides]!, d = rows[i + 1]![j]!;
      this.tri(a, c, b); this.tri(a, d, c);
    }
    for (const [i, g] of [[0, -1], [rows.length - 1, 1]] as const) {
      const t = T[i]!, n: V = [t.x * g, t.y * g, t.z * g], m = this.vert(pts[i]!, n, s), ring = rows[i]!.map(v => this.copy(v, n));
      for (let j = 0; j < sides; j++) { const a = ring[j]!, b = ring[(j + 1) % sides]!; if (g > 0) this.tri(m, b, a); else this.tri(m, a, b); }
    }
  }
  /** a corner again, looking another way (its normal in the frame's own terms) */
  private copy(i: number, n: V): number {
    _n.set(...n).transformDirection(this.m);
    this.pos.push(this.pos[i * 3]!, this.pos[i * 3 + 1]!, this.pos[i * 3 + 2]!); this.nor.push(_n.x, _n.y, _n.z);
    this.col.push(this.col[i * 3]!, this.col[i * 3 + 1]!, this.col[i * 3 + 2]!); this.skin.push(this.skin[i * 2]!, this.skin[i * 2 + 1]!);
    return this.pos.length / 3 - 1;
  }

  /** a turned shape about the upright through (x, z): radius and height up its outline, from the foot; sharp where the outline turns by much */
  turned(x: number, y: number, z: number, line: readonly [r: number, y: number][], s: Skin, sides: number): void {
    for (let i = 0; i + 1 < line.length; i++) {
      const [r0, y0] = line[i]!, [r1, y1] = line[i + 1]!, l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = -(r1 - r0) / l;
      const row = (r: number, h: number) => Array.from({ length: sides + 1 }, (_, j) => { const a = j / sides * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); return this.vert([x + c * r, y + h, z + q * r], [c * nr, ny, q * nr], s); });
      const a = row(r0, y0), b = row(r1, y1);
      for (let j = 0; j < sides; j++) { if (r1 > 1e-4) this.tri(a[j]!, b[j]!, b[j + 1]!); if (r0 > 1e-4) this.tri(a[j]!, b[j + 1]!, a[j + 1]!); }
    }
  }

  /** a piece of cloth or sheet, seen from both sides: a grid of points, `s` per panel (its underside a little darker) */
  sheet(grid: readonly (readonly V[])[], s: (i: number, j: number) => Skin, under = 0.72): void {
    for (let i = 0; i + 1 < grid.length; i++) for (let j = 0; j + 1 < grid[i]!.length; j++) {
      const p = [grid[i]![j]!, grid[i]![j + 1]!, grid[i + 1]![j + 1]!, grid[i + 1]![j]!], k = s(i, j);
      _n.crossVectors(_a.set(...p[2]!).sub(_v.set(...p[0]!)), _b.set(...p[3]!).sub(_v.set(...p[1]!))).normalize();
      const n: V = [_n.x, _n.y, _n.z], u = p.map(q => this.vert(q, n, k)), b = p.map(q => this.vert(q, [-n[0], -n[1], -n[2]], k, under));
      this.tri(u[0]!, u[1]!, u[2]!); this.tri(u[0]!, u[2]!, u[3]!); this.tri(b[0]!, b[2]!, b[1]!); this.tri(b[0]!, b[3]!, b[2]!);
    }
  }

  /** a lump: a ball at (x, y, z) stretched to `r`, its skin moved out and in by `rough` (a fleece, a head) */
  lump(x: number, y: number, z: number, r: V, s: Skin, rough = 0, seg = this.fine ? 12 : 7): void {
    const rows = Math.max(4, Math.round(seg * 0.66)), at: number[][] = [];
    for (let i = 0; i <= rows; i++) {
      const row: number[] = [], f = i / rows * Math.PI;
      for (let j = 0; j <= seg; j++) {
        const a = j / seg * Math.PI * 2, d: V = [Math.sin(f) * Math.cos(a), Math.cos(f), Math.sin(f) * Math.sin(a)];
        const g = 1 + rough * (Math.sin(d[0] * 9 + d[1] * 7) * Math.sin(d[2] * 8 - d[1] * 5) + 0.6 * Math.sin(d[0] * 17 - d[2] * 13));
        row.push(this.vert([x + d[0] * r[0] * g, y + d[1] * r[1] * g, z + d[2] * r[2] * g], [d[0] / r[0], d[1] / r[1], d[2] / r[2]], s, 0.78 + 0.22 * (d[1] * 0.5 + 0.5) + (g - 1) * 1.6));
      }
      at.push(row);
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) {
      const a = at[i]![j]!, b = at[i]![j + 1]!, c = at[i + 1]![j + 1]!, d = at[i + 1]![j]!;
      if (i) this.tri(a, b, c); if (i < rows - 1) this.tri(a, c, d);
    }
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aSkin", new THREE.Float32BufferAttribute(this.skin, 2));
    g.setIndex(this.idx);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

const STEEL: Skin = { col: "#8d9397", gloss: 0.7 }, IRON: Skin = { col: "#26292b", gloss: 0.5 }, CONCRETE: Skin = { col: "#b9b3a6", gloss: 0.05 };
/** white, but painted the spot's colour */
const PAINT: Skin = { col: "#ffffff", paint: 1, gloss: 0.3 }, CLOTH: Skin = { col: "#ffffff", paint: 1, gloss: 0 };
const TAU = Math.PI * 2;

/** a park bench on concrete ends: five oiled slats to sit on and three to lean back on */
function bench(m: Shaper): void {
  const wood = ["#a2835a", "#ad8f66", "#9b7c55", "#a88a62", "#a18158"];
  for (const s of [-1, 1]) {
    m.box(s * 0.72, 0, 0.0, 0.13, 0.07, 0.52, CONCRETE, 0.015);
    m.box(s * 0.72, 0.06, 0.02, 0.1, 0.3, 0.3, CONCRETE, 0.02);
    m.box(s * 0.72, 0.35, 0.01, 0.11, 0.07, 0.48, CONCRETE, 0.015);
    m.at(s * 0.72, 0.38, -0.225, 0, -0.2, () => m.box(0, 0, 0, 0.055, 0.52, 0.03, IRON, 0.005));
  }
  for (let i = 0; i < 5; i++) m.box(0, 0.42, -0.17 + i * 0.092, 1.8, 0.035, 0.078, { col: wood[i]!, gloss: 0.25 }, 0.007);
  m.at(0, 0.42, -0.205, 0, -0.2, () => { for (let i = 0; i < 3; i++) m.box(0, 0.12 + i * 0.125, 0, 1.8, 0.098, 0.03, { col: wood[(i * 2 + 1) % 5]!, gloss: 0.25 }, 0.007); });
}

/** a garden bench: painted slats that curve from the seat up the back, on cast-iron ends with arms */
function parkBench(m: Shaper): void {
  // (the ends' line, from the front of the seat round to the top of the back: z, y, and how the slat on it leans)
  const line: [number, number, number][] = [[0.235, 0.425, 0.25], [0.155, 0.442, 0.06], [0.065, 0.44, -0.04], [-0.025, 0.434, -0.06], [-0.11, 0.436, 0.1], [-0.215, 0.52, 1.32], [-0.243, 0.615, 1.3], [-0.27, 0.71, 1.28], [-0.302, 0.805, 1.22]];
  for (const [i, [z, y, a]] of line.entries()) m.at(0, y, z, 0, a, () => m.box(0, -0.014, 0, 1.66, 0.028, 0.07, { ...PAINT, col: i % 2 ? "#f4f4f4" : "#e9e9e9" }, 0.006));
  for (const s of [-1, 1]) {
    const x = s * 0.7, q = (z: number, y: number): V => [x, y, z];
    m.bar([q(0.26, 0.405), q(0.1, 0.42), q(-0.1, 0.415), q(-0.19, 0.47), q(-0.25, 0.65), q(-0.325, 0.86)], 0.019, IRON);
    m.bar([q(0.2, 0.41), q(0.18, 0.26), q(0.21, 0.12), q(0.27, 0.012)], 0.021, IRON);
    m.bar([q(-0.17, 0.43), q(-0.15, 0.25), q(-0.2, 0.1), q(-0.29, 0.012)], 0.021, IRON);
    if (m.fine) {
      m.bar([q(0.19, 0.2), q(0.06, 0.28), q(-0.06, 0.28), q(-0.155, 0.2)], 0.012, IRON, 6);
      for (const z of [0.27, -0.29]) m.box(x, 0, z, 0.06, 0.02, 0.09, IRON, 0.004);
    }
    m.bar([q(0.2, 0.42), q(0.235, 0.56), q(0.2, 0.635), q(0.02, 0.65), q(-0.255, 0.64)], 0.017, IRON);
  }
}

/** a round café table: its top's eased edge, its column, its cast foot */
function cafeTable(m: Shaper): void {
  const n = m.fine ? 24 : 10;
  m.turned(0, 0, 0, [[0.235, 0], [0.24, 0.012], [0.2, 0.03], [0.05, 0.055], [0.034, 0.08], [0.028, 0.66], [0.09, 0.7], [0.09, 0.712]], IRON, m.fine ? 16 : 6);
  m.turned(0, 0, 0, [[0, 0.711], [0.43, 0.711], [0.45, 0.722], [0.45, 0.738], [0.44, 0.75], [0, 0.75]], { ...PAINT, gloss: 0.5 }, n);
}

/** a café chair: a bent steel frame, a shaped seat, a back of three slats */
function cafeChair(m: Shaper): void {
  for (const s of [-1, 1]) {
    m.bar([[s * 0.215, 0, 0.225], [s * 0.19, 0.43, 0.185], [s * 0.185, 0.445, 0.1], [s * 0.18, 0.445, -0.17]], 0.0125, IRON);
    m.bar([[s * 0.215, 0, -0.25], [s * 0.19, 0.42, -0.18], [s * 0.185, 0.64, -0.2], [s * 0.17, 0.82, -0.245], ...(s > 0 ? [[0.12, 0.865, -0.255] as V, [0, 0.878, -0.258] as V] : [[-0.12, 0.865, -0.255] as V, [0, 0.878, -0.258] as V])], 0.0125, IRON);
  }
  m.box(0, 0.45, 0.005, 0.42, 0.028, 0.4, PAINT, 0.012);
  for (let i = 0; i < 3; i++) m.at(0, 0.58 + i * 0.085, -0.196 - i * 0.018, 0, -0.2, () => m.box(0, 0, 0, 0.36, 0.055, 0.014, PAINT, 0.005));
}

/** a parasol's cloth on its ribs: `n` panels that sag between them, a valance round the edge, a cap on top; every other panel white with `striped` */
function cloth(m: Shaper, n: number, R: number, eave: number, top: number, drop: number, striped: boolean, turn: number): void {
  const across = m.fine ? 4 : 1, down = m.fine ? 4 : 1;
  const at = (i: number, u: number, t: number): V => {
    // (between two ribs a panel's edge runs straight and its middle hangs a little)
    const a = (i / n) * TAU + turn, b = ((i + 1) / n) * TAU + turn, r = 0.06 + (R - 0.06) * t, y = top - (top - eave) * (t * 0.92 + 0.08 * t * t) - Math.sin(u * Math.PI) * 0.045 * R * t * (1 - t * 0.55);
    return [(Math.cos(a) * (1 - u) + Math.cos(b) * u) * r, y, (Math.sin(a) * (1 - u) + Math.sin(b) * u) * r];
  };
  for (let i = 0; i < n; i++) {
    const s: Skin = striped && i % 2 ? { col: "#f1efe8", gloss: 0 } : CLOTH, grid: V[][] = [];
    for (let d = 0; d <= down; d++) grid.push(Array.from({ length: across + 1 }, (_, u) => at(i, 1 - u / across, d / down)).reverse());
    m.sheet(grid, () => s);
    const edge = Array.from({ length: across + 1 }, (_, u) => at(i, u / across, 1));
    m.sheet([edge, edge.map(([x, y, z], u): V => [x * 1.004, y - drop * (m.fine ? 0.78 + 0.22 * Math.abs(Math.cos(u / across * Math.PI * 2)) : 1), z * 1.004])], () => s);
    if (m.fine) { const o = at(i, 0, 1), h = at(i, 0, 0.5), t = at(i, 0, 0); m.bar([[t[0], t[1] - 0.03, t[2]], [h[0], h[1] - 0.02, h[2]], [o[0] * 0.99, o[1] - 0.012, o[2] * 0.99]], 0.009, STEEL, 4); m.bar([[0.03 * Math.cos((i / n) * TAU + turn), eave - 0.12, 0.03 * Math.sin((i / n) * TAU + turn)], [h[0], h[1] - 0.025, h[2]]], 0.007, STEEL, 4); }
  }
  m.turned(0, top - 0.03, 0, [[0.13, 0], [0.05, 0.05], [0, 0.06]], CLOTH, n);
  m.turned(0, top + 0.02, 0, [[0.018, 0], [0.028, 0.03], [0.018, 0.065], [0, 0.075]], STEEL, m.fine ? 8 : 4);
}

/** a round café parasol, eight panels, on a weighted foot (2.9 m across, 2.75 high) */
function parasol(m: Shaper): void {
  cloth(m, 8, 1.45, 2.22, 2.68, 0.17, false, 0);
  m.bar([[0, 0.05, 0], [0, 2.68, 0]], 0.022, { col: "#c9c3b4", gloss: 0.5 });
  m.turned(0, 0, 0, [[0.27, 0], [0.28, 0.03], [0.24, 0.075], [0.05, 0.095], [0.036, 0.1], [0.036, 0.36], [0.024, 0.38]], { col: "#5a5d5f", gloss: 0.2 }, m.fine ? 18 : 6);
}
/** a square one on a timber pole (3.1 m a side, 3.1 high) */
function market(m: Shaper): void {
  cloth(m, 4, 1.55 * Math.SQRT2, 2.45, 3.03, 0.2, false, Math.PI / 4);
  m.bar([[0, 0.05, 0], [0, 3.03, 0]], 0.027, { col: "#7a5a3a", gloss: 0.3 });
  m.box(0, 0, 0, 0.62, 0.07, 0.62, { col: "#6b6e70", gloss: 0.15 }, 0.014);
  m.turned(0, 0.065, 0, [[0.05, 0], [0.042, 0.3], [0.03, 0.31]], STEEL, m.fine ? 10 : 5);
}
/** a beach umbrella, its panels by turns white and its own colour (2.6 m across, 2.6 high) */
function umbrella(m: Shaper): void {
  cloth(m, 8, 1.3, 2.1, 2.5, 0.15, true, 0);
  m.bar([[0, 0.02, 0], [0, 2.5, 0]], 0.019, { col: "#ecebe5", gloss: 0.5 });
  m.turned(0, 0, 0, [[0.25, 0], [0.26, 0.05], [0.23, 0.09], [0.04, 0.12], [0.03, 0.3], [0.019, 0.31]], { col: "#e1dccf", gloss: 0.15 }, m.fine ? 16 : 6);
}

/** a white plastic garden table, its ribbed legs splayed */
function plasticTable(m: Shaper): void {
  m.box(0, 0.69, 0, 0.86, 0.022, 0.86, PAINT, 0.01);
  for (const s of [-1, 1]) { m.box(s * 0.405, 0.645, 0, 0.02, 0.05, 0.8, PAINT, 0.004); m.box(0, 0.645, s * 0.405, 0.8, 0.05, 0.02, PAINT, 0.004); }
  for (const x of [-1, 1]) for (const z of [-1, 1]) m.bar([[x * 0.385, 0, z * 0.385], [x * 0.35, 0.68, z * 0.35]], 0.026, PAINT, m.fine ? 8 : 4);
}

/** a steel bollard: domed top, two dark bands, a bolted plate at its foot */
function bollard(m: Shaper): void {
  const n = m.fine ? 16 : 7, band: Skin = { col: "#22252a", gloss: 0.4 };
  m.turned(0, 0, 0, [[0.08, 0], [0.08, 0.84], [0.074, 0.872], [0.055, 0.894], [0.028, 0.905], [0, 0.908]], { ...PAINT, gloss: 0.45 }, n);
  for (const y of [0.45, 0.68]) m.turned(0, y, 0, [[0.08, 0], [0.083, 0.004], [0.083, 0.106], [0.08, 0.11]], band, n);
  m.box(0, 0, 0, 0.24, 0.014, 0.24, STEEL, 0.003);
  if (m.fine) for (const x of [-1, 1]) for (const z of [-1, 1]) m.turned(x * 0.092, 0.013, z * 0.092, [[0.013, 0], [0.013, 0.012], [0, 0.014]], STEEL, 6);
}

/** a beach lounger, its back up: a white frame, the straps' cloth across it */
function lounger(m: Shaper): void {
  const frame: Skin = { col: "#efeee8", gloss: 0.45 };
  for (const s of [-1, 1]) {
    m.bar([[s * 0.31, 0.31, 0.95], [s * 0.31, 0.31, -0.35], [s * 0.3, 0.72, -0.92]], 0.02, frame);
    for (const z of [0.72, -0.3]) m.bar([[s * 0.31, 0.31, z], [s * 0.33, 0, z + 0.05]], 0.018, frame);
    m.bar([[s * 0.3, 0.6, -0.76], [s * 0.31, 0.02, -0.86]], 0.014, frame);
  }
  m.bar([[-0.31, 0.31, 0.95], [0.31, 0.31, 0.95]], 0.02, frame); m.bar([[-0.3, 0.72, -0.92], [0.3, 0.72, -0.92]], 0.02, frame);
  m.box(0, 0.312, 0.31, 0.58, 0.035, 1.26, { ...CLOTH, gloss: 0.1 }, 0.014);
  m.at(0, 0.312, -0.33, 0, 0.62, () => m.box(0, 0, -0.34, 0.58, 0.035, 0.68, { ...CLOTH, gloss: 0.1 }, 0.014));
}

/** a Naeemi sheep, nose to +z: a thick fleece over thin legs, a broad fat tail, a brown face with hanging ears */
function sheep(m: Shaper): void {
  const wool: Skin = { col: "#ffffff", paint: 1, gloss: 0 }, face: Skin = { col: "#6b4a33", gloss: 0.1 }, leg: Skin = { col: "#7d5d45", gloss: 0.1 };
  m.lump(0, 0.6, -0.04, [0.235, 0.25, 0.46], wool, m.fine ? 0.045 : 0, m.fine ? 16 : 8);
  m.lump(0, 0.72, 0.34, [0.15, 0.2, 0.2], wool, m.fine ? 0.04 : 0);
  m.lump(0, 0.52, -0.5, [0.15, 0.2, 0.09], wool, m.fine ? 0.04 : 0);
  m.at(0, 0.86, 0.5, 0, 0.55, () => { m.lump(0, 0, 0.05, [0.075, 0.085, 0.17], face); m.lump(0, -0.012, 0.18, [0.05, 0.052, 0.065], { col: "#4d3424", gloss: 0.2 }, 0, 8); });
  for (const s of [-1, 1]) {
    m.at(s * 0.1, 0.87, 0.45, 0, 0, () => m.lump(s * 0.035, -0.055, 0, [0.022, 0.085, 0.04], face, 0, m.fine ? 8 : 5));
    for (const z of [0.24, -0.3]) m.bar([[s * 0.12, 0.45, z], [s * 0.115, 0.24, z + (z > 0 ? 0.01 : -0.03)], [s * 0.115, 0.05, z], [s * 0.115, 0, z + 0.015]], 0.028, leg, m.fine ? 7 : 4);
  }
}

/** the models made here, by kind; each at full (`fine`) and lighter detail */
export const MADE: Partial<Record<PropKind, (m: Shaper) => void>> = { bench, parkbench: parkBench, cafetable: cafeTable, cafechair: cafeChair, parasol, market, umbrella, ptable: plasticTable, bollard, lounger, sheep };

/** a kind's made model, at full or lighter detail */
export function made(kind: PropKind, fine: boolean): THREE.BufferGeometry {
  const m = new Shaper(fine);
  MADE[kind]!(m);
  return m.done();
}

/** what they're drawn with: each corner's own colour, the painted parts in their spot's (the instance's colour), polished as its part is */
export function madeMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  mat.name = "made props";
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aSkin; varying float vGloss;")
      .replace("#include <color_vertex>", "#include <color_vertex>\nvGloss = aSkin.y;\n#ifdef USE_INSTANCING_COLOR\nvColor.rgb = color.rgb * mix(vec3(1.0), instanceColor.rgb, aSkin.x);\n#endif");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vGloss;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(0.92, 0.25, vGloss);");
  };
  mat.customProgramCacheKey = () => "made-props";
  return lit(mat);
}
