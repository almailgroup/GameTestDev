import { Kit, rng, type Col, type Shape } from "../Kit";

/**
 * The desert, the coast and the outskirts: winter camps, Wafra-style farms, camel and sheep pens,
 * pylons and pipelines, the oil fields' wellheads, gathering centres and flares, beach chalets,
 * scrub, rocks and the things people drive out there.
 * Lots are centred on the origin with the track on +z.
 */

type V3 = [number, number, number];
type P2 = readonly [number, number];
type Rnd = () => number;

const TYRE = "#2a2a2d", STEEL = "#8d9498", GLASS = "#27323a", CONC = "#b9b2a4", TIN = "#aab0b4", DARK = "#35363a";
const CANVAS = "#efe9da", WOOD = "#8a6f4d", POST = "#6a7074", WARM = "#ffd27a";
const SADU_BLACK = "#2b2522", SADU_RED = "#a5281f", SADU_WHITE = "#efe6d2";
const KEEP_OUT = { ar: "خطر - ممنوع الاقتراب", en: "Danger - Keep Out", style: "plate" } as const;

const pick = <T>(r: Rnd, a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
const span = (r: Rnd, a: number, b: number): number => a + (b - a) * r();

/** A strut with `n` sides between two points, open at the ends (3: the cheapest rod or cable). */
function tube(k: Kit, a: V3, b: V3, thick: number, col: Col, n = 3, o?: Shape): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz);
  if (L < 1e-5) return;
  const ux = dx / L, uy = dy / L, uz = dz / L;
  let sx = -uz, sz = ux;
  const sl = Math.hypot(sx, sz);
  if (sl < 1e-4) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; }
  const tx = uy * sz, ty = uz * sx - ux * sz, tz = -uy * sx;
  const r = n === 3 ? thick * 0.6 : thick / 2 / Math.cos(Math.PI / n);
  const ring = (p: V3, i: number): V3 => {
    const an = ((i + 0.5) / n) * Math.PI * 2, c = Math.cos(an) * r, s = Math.sin(an) * r;
    return [p[0] + sx * c + tx * s, p[1] + ty * s, p[2] + sz * c + tz * s];
  };
  for (let i = 0; i < n; i++) k.quad(ring(a, i), ring(a, i + 1), ring(b, i + 1), ring(b, i), col, o);
}

/** A cable hanging between two points, `drop` m low in the middle, in `n` straight lengths; `from` … `to` keeps part of it. */
function cable(k: Kit, a: V3, b: V3, drop: number, n: number, thick: number, col: Col, from = 0, to = 1): void {
  const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - drop * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < n; i++) tube(k, at(from + ((to - from) * i) / n), at(from + ((to - from) * (i + 1)) / n), thick, col);
}

/** A cylinder lying along x, the middle of its −x end at x, y, z (the Kit's own "x" cylinders come out inside-out). */
function cylX(k: Kit, x: number, y: number, z: number, r: number, h: number, col: Col, o?: Shape & { top?: number; seg?: number; caps?: boolean; smooth?: boolean }): void {
  k.place(x, y, z, Math.PI / 2, () => k.cyl(0, 0, 0, r, h, col, { ...o, axis: "z" }));
}

/** A shape with the outline `pts` pushed along x (outline in z, y) or along z (outline in x, y), from t0 to t1. */
function prism(k: Kit, axis: "x" | "z", t0: number, t1: number, pts: readonly P2[], col: Col, o?: Shape): void {
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const p = pts[i]!, q = pts[(i + 1) % n]!; area += p[0] * q[1] - q[0] * p[1]; }
  const ps = (area > 0) === (axis === "x") ? pts : [...pts].reverse();
  const P = (p: P2, t: number): V3 => axis === "x" ? [t, p[1], p[0]] : [p[0], p[1], t];
  for (let i = 0; i < n; i++) { const p = ps[i]!, q = ps[(i + 1) % n]!; k.quad(P(p, t0), P(p, t1), P(q, t1), P(q, t0), col, o); }
  for (let i = 1; i < n - 1; i++) {
    k.tri(P(ps[0]!, t1), P(ps[i + 1]!, t1), P(ps[i]!, t1), col, o);
    k.tri(P(ps[0]!, t0), P(ps[i]!, t0), P(ps[i + 1]!, t0), col, o);
  }
}

/** A cone with `n` sides (a flat disc when `h` is 0): centre x, base y, centre z; radius, height. */
function cone(k: Kit, x: number, y: number, z: number, r: number, h: number, col: Col, n = 6, o?: Shape & { both?: boolean }): void {
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    k.tri([x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], [x, y + h, z], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], col, o);
  }
}

/** A level face looking up: centre x, height y, centre z; width, depth. */
function flat(k: Kit, x: number, y: number, z: number, w: number, d: number, col: Col, o?: Shape & { both?: boolean }): void {
  k.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], col, o);
}

/** An upright face looking to +z: centre x, base y, z; width, height. */
function face(k: Kit, x: number, y: number, z: number, w: number, h: number, col: Col, o?: Shape & { both?: boolean }): void {
  k.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], col, o);
}

/** A box without its underside: centre x, base y, centre z; width, height, depth. */
function block(k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, col: Col, o?: Shape): void {
  const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
  k.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], col, o);
  k.quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], col, o);
  k.quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], col, o);
  k.quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], col, o);
  k.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col, o);
}

/** A flame: a pointed lick, fattest low down, its tip blown `lean` m along x. */
function flame(k: Kit, x: number, y: number, z: number, r: number, h: number, lean: number, col: Col, n: number): void {
  const yb = y + h * 0.3, cx = x + lean * 0.25, o = { always: 1 };
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const p0: V3 = [cx + Math.cos(a0) * r, yb, z + Math.sin(a0) * r], p1: V3 = [cx + Math.cos(a1) * r, yb, z + Math.sin(a1) * r];
    k.tri(p0, [x + lean, y + h, z], p1, col, o);
    k.tri(p1, [x, y, z], p0, col, o);
  }
}

/** A chain-link fence run between two points: posts every `every` m, rails and strands. */
function chainLink(k: Kit, x0: number, z0: number, x1: number, z1: number, h: number, every = 3): void {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / every)), col = "#959b9f";
  k.lod(every > 4 ? 2 : 1);
  for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; tube(k, [x, 0, z], [x, h, z], 0.07, col); }
  k.lod(1);
  for (const f of [1, 0.03]) tube(k, [x0, h * f, z0], [x1, h * f, z1], 0.06, col);
  k.lod(2);
  for (const f of [0.35, 0.68]) tube(k, [x0, h * f, z0], [x1, h * f, z1], 0.03, col);
}

/** The sides of a rectangle as runs, leaving a gap `gap` wide at `gx` on the +z side. */
function ring(x0: number, x1: number, z0: number, z1: number, gx: number, gap: number): [number, number, number, number][] {
  return [[x0, z0, x1, z0], [x0, z0, x0, z1], [x1, z0, x1, z1], [x0, z1, gx - gap / 2, z1], [gx + gap / 2, z1, x1, z1]];
}

/** A solid along a fence run. */
function runSolid(k: Kit, [x0, z0, x1, z1]: [number, number, number, number], h: number, thick = 0.2): void {
  k.solid((x0 + x1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0) + thick, Math.abs(z1 - z0) + thick, 0, h);
}

// ---- things on wheels -----------------------------------------------------------------------------------

/** A parked four-wheel-drive, drawn simply, nose to +z. */
function suv(k: Kit, col: Col): void {
  k.box(0, 0.36, 0, 1.9, 0.76, 4.9, col);
  prism(k, "x", -0.9, 0.9, [[-2.35, 1.12], [1.1, 1.12], [0.6, 1.82], [-2.2, 1.82]], GLASS);
  flat(k, 0, 1.84, -0.8, 1.84, 2.85, col);
  for (const z of [-1.5, 1.55]) cylX(k, -0.97, 0.38, z, 0.38, 1.94, TYRE, { seg: 6 });
  k.solid(0, 0, 1.9, 4.9, 0, 1.8);
}

/** A parked pickup, drawn simply, nose to +z. */
function pickup(k: Kit, col: Col): void {
  k.box(0, 0.36, 0, 1.85, 0.72, 5.2, col);
  prism(k, "x", -0.88, 0.88, [[-0.45, 1.08], [1.25, 1.08], [0.75, 1.76], [-0.35, 1.76]], GLASS);
  flat(k, 0, 1.78, 0.2, 1.8, 1.12, col);
  flat(k, 0, 1.1, -1.6, 1.6, 1.9, "#3d3a36");
  for (const z of [-1.6, 1.65]) cylX(k, -0.95, 0.38, z, 0.38, 1.9, TYRE, { seg: 6 });
  k.solid(0, 0, 1.85, 5.2, 0, 1.4);
}

/** A small flatbed lorry, nose to +z, 7 m long; `hay` loads it with bales. */
function flatbed(k: Kit, col: Col, hay: number): void {
  k.box(0, 0.6, 2.35, 2.2, 1.9, 1.9, col);
  k.box(0, 0.55, -0.6, 1, 0.35, 6, DARK);
  k.box(0, 0.95, -1.1, 2.3, 0.14, 4.8, "#6a5a48");
  face(k, 0, 1.6, 3.31, 1.9, 0.7, GLASS, { gloss: 0.7 });
  k.quad([1.11, 1.6, 3.1], [1.11, 1.6, 2.1], [1.11, 2.3, 2.1], [1.11, 2.3, 3.1], GLASS);
  k.quad([-1.11, 1.6, 2.1], [-1.11, 1.6, 3.1], [-1.11, 2.3, 3.1], [-1.11, 2.3, 2.1], GLASS);
  k.box(0, 1.09, 1.25, 2.3, 1, 0.1, col);
  for (const z of [-2.2, 2.4]) cylX(k, -1.1, 0.45, z, 0.45, 2.2, TYRE, { seg: 6 });
  for (let i = 0; i < hay; i++) k.box(i % 2 ? 0.5 : -0.5, 1.09 + Math.floor(i / 4) * 0.5, -0.1 - (Math.floor(i / 2) % 2) * 1.6, 0.95, 0.48, 1.5, i % 3 ? "#d6b85a" : "#c9a94e");
  k.solid(0, -0.2, 2.3, 7, 0, 2.5);
}

/** A parked quad bike (ATV), nose to +z, in the colour given. */
export function quadBike(k: Kit, colour: string): void {
  k.lod(1);
  prism(k, "x", -0.24, 0.24, [[-0.88, 0.42], [0.8, 0.38], [0.88, 0.7], [0.32, 0.98], [-0.82, 0.74]], colour);
  for (const z of [-0.6, 0.6]) for (const x of [-0.46, 0.46]) cylX(k, x - 0.13, 0.29, z, 0.29, 0.26, TYRE, { seg: 6 });
  k.box(0, 0.76, -0.32, 0.38, 0.14, 0.78, "#1f1f22");
  k.lod(2);
  for (const z of [-0.6, 0.6]) for (const x of [-0.46, 0.46]) k.box(x, 0.62, z, 0.34, 0.06, 0.66, colour);
  tube(k, [0, 0.9, 0.36], [0, 1.16, 0.22], 0.06, DARK);
  tube(k, [-0.4, 1.16, 0.2], [0.4, 1.16, 0.2], 0.05, DARK);
  flat(k, 0, 0.82, 0.7, 0.6, 0.4, DARK, { both: true });
  flat(k, 0, 0.82, -0.82, 0.7, 0.4, DARK, { both: true });
  face(k, 0, 0.72, 0.9, 0.22, 0.14, "#f3ecd2", { night: 0.1 });
  tube(k, [-0.3, 0.45, 0.95], [0.3, 0.45, 0.95], 0.06, DARK);
  k.solid(0, 0, 1.15, 1.9, 0, 1);
}

/** A parked side-by-side dune buggy with a roll cage and a whip flag, nose to +z, in the colour given. */
export function buggy(k: Kit, colour: string): void {
  k.lod(1);
  prism(k, "x", -0.7, 0.7, [[-1.45, 0.4], [1.5, 0.4], [1.5, 0.72], [0.55, 0.98], [-1.45, 0.98]], colour);
  for (const z of [-1, 1.05]) for (const x of [-0.72, 0.72]) cylX(k, x - 0.14, 0.37, z, 0.37, 0.28, TYRE, { seg: 6 });
  const cage: [V3, V3][] = [];
  for (const s of [-1, 1]) cage.push([[s * 0.66, 0.98, 0.5], [s * 0.6, 1.92, 0.05]], [[s * 0.6, 1.92, 0.05], [s * 0.6, 1.92, -0.8]], [[s * 0.6, 1.92, -0.8], [s * 0.66, 0.98, -1.05]]);
  cage.push([[-0.6, 1.92, 0.05], [0.6, 1.92, 0.05]], [[-0.6, 1.92, -0.8], [0.6, 1.92, -0.8]]);
  for (const [a, b] of cage) tube(k, a, b, 0.07, DARK);
  flat(k, 0, 1.95, -0.38, 1.24, 0.9, colour, { both: true });
  k.lod(2);
  k.box(0, 0.98, -0.3, 1.2, 0.16, 0.5, "#1f1f22");
  k.box(0, 1.14, -0.6, 1.2, 0.6, 0.12, "#1f1f22");
  k.box(0, 0.98, -1.15, 1.3, 0.28, 0.56, DARK);
  tube(k, [-0.6, 0.55, 1.56], [0.6, 0.55, 1.56], 0.07, DARK);
  tube(k, [0.62, 0.98, -1.4], [0.62, 3.2, -1.48], 0.025, "#c9c4b8");
  k.tri([0.62, 3.2, -1.48], [0.62, 2.95, -1.47], [0.62, 3.07, -1.85], "#e2542a", { both: true });
  k.solid(0, 0, 1.6, 3.1, 0, 1.9);
}

/** A parked water tanker lorry: white cab, oval tank, hoses along its side; nose to +z. */
export function waterTanker(k: Kit): void {
  const len = 6.2, white = "#e9e6dc", tank = "#dfe2e0";
  k.lod(0);
  prism(k, "x", -1.2, 1.2, [[0, 0.85], [2.1, 0.85], [2.1, 1.9], [1.75, 2.85], [0, 2.85]], white);
  prism(k, "z", -len - 0.2, -0.25, [[-1.15, 2.05], [-0.8, 1.3], [0.8, 1.3], [1.15, 2.05], [0.8, 2.85], [-0.8, 2.85]], tank);
  k.lod(1);
  k.box(0, 0.7, -len / 2 + 0.1, 0.95, 0.5, len + 0.2, DARK);
  k.quad([-1.05, 1.98, 2.09], [1.05, 1.98, 2.09], [1.05, 2.75, 1.81], [-1.05, 2.75, 1.81], GLASS, { gloss: 0.7 });
  k.quad([1.21, 1.95, 1.6], [1.21, 1.95, 0.5], [1.21, 2.7, 0.5], [1.21, 2.7, 1.5], GLASS, { gloss: 0.7 });
  k.quad([-1.21, 1.95, 0.5], [-1.21, 1.95, 1.6], [-1.21, 2.7, 1.5], [-1.21, 2.7, 0.5], GLASS, { gloss: 0.7 });
  for (const x of [-1.04, 1.04]) cylX(k, x - 0.16, 0.5, 1.3, 0.5, 0.32, TYRE, { seg: 6 });
  for (const z of [-len + 1.05, -len + 2.25]) for (const x of [-0.92, 0.92]) cylX(k, x - 0.28, 0.5, z, 0.5, 0.56, TYRE, { seg: 6 });
  for (const s of [-1, 1]) k.sign(s * 1.165, 1.75, -len / 2 - 0.2, 2.8, 0.7, { ar: "مياه عذبة", en: "Fresh Water", style: "shop", bg: "#e9eef0", fg: "#1d5a8a" }, { yaw: s * Math.PI / 2, night: 0, thick: 0.02 });
  k.lod(2);
  k.box(0, 0.45, 2.14, 2.4, 0.36, 0.16, DARK);
  k.cyl(0, 2.85, -len / 2, 0.35, 0.2, STEEL, { seg: 6 });
  for (const s of [-1, 1]) k.box(s * 1.05, 1.02, -len / 2 - 0.3, 0.3, 0.06, 4.6, "#4a4b4e");
  for (const s of [-1, 1]) tube(k, [s * 1.05, 1.17, -len + 0.6], [s * 1.05, 1.17, -1.2], 0.16, "#2c5a44", 4);
  tube(k, [0, 1.2, -len - 0.2], [0, 0.75, -len - 0.5], 0.14, STEEL, 4);
  k.box(0, 0.6, -len - 0.5, 0.3, 0.3, 0.2, "#b3261e");
  for (const x of [-0.2, 0.2]) tube(k, [x, 1.2, -len - 0.22], [x, 2.85, -len - 0.22], 0.04, STEEL);
  k.solid(0, -len / 2 + 1, 2.5, len + 2.4, 0, 2.9);
}

// ---- animals -----------------------------------------------------------------------------------------------

const CAMEL_COATS = ["#c9a877", "#b8935f", "#d8bf94", "#c2a070", "#8a6a48", "#e3d8c0"] as const;

/** A one-humped camel, about 2 m at the hump, nose to +z: standing or (some seeds) sitting, some with a Sadu saddle cloth. */
export function camel(k: Kit, seed: number): void {
  const r = rng(seed * 7 + 3), col = pick(r, CAMEL_COATS), sit = r() < 0.3, s = span(r, 0.9, 1.08), turn = span(r, -0.5, 0.5);
  const leg = "#" + col.slice(1).replace(/../g, h => Math.round(parseInt(h, 16) * 0.88).toString(16).padStart(2, "0"));
  const y0 = sit ? -0.88 : 0;
  // (a standing one is a real camel close by: see env/Props)
  if (!sit) { k.prop("camel", 0, 0, 0, turn * 0.3, 2.15 * s, seed, () => camelShape(k, r, col, leg, s, turn, y0, sit)); return; }
  camelShape(k, r, col, leg, s, turn, y0, sit);
}

function camelShape(k: Kit, r: Rnd, col: Col, leg: Col, s: number, turn: number, y0: number, sit: boolean): void {
  k.lod(1);
  const P = (z: number, y: number): [number, number] => [z * s, (y + y0) * s];
  prism(k, "x", -0.3 * s, 0.3 * s, [P(-0.95, 1.2), P(0.75, 1.15), P(0.98, 1.5), P(0.6, 1.8), P(0, 2.06), P(-0.55, 1.86), P(-1.05, 1.55)], col);
  const nx = Math.sin(turn) * 0.5 * s, nz = Math.cos(turn) * 0.5 * s;
  k.beam(0, (1.5 + y0) * s, 0.85 * s, nx * 0.5, (2.32 + y0) * s, 0.95 * s + nz, 0.2 * s, col, { tall: 0.27 * s });
  k.beam(nx * 0.4, (2.36 + y0) * s, 0.9 * s + nz, nx * 1.3, (2.24 + y0) * s, 0.92 * s + nz * 2, 0.17 * s, col, { tall: 0.2 * s });
  tube(k, [0, (1.58 + y0) * s, -1.04 * s], [0, (0.95 + y0) * s, -1.14 * s], 0.06 * s, leg);
  if (sit) for (const x of [-0.36, 0.36]) k.box(x * s, 0, 0.05 * s, 0.17 * s, 0.3 * s, 1.55 * s, leg);
  else for (const z of [0.62, -0.82]) for (const x of [-0.2, 0.2]) {
    const kz = z + (z > 0 ? 0.05 : -0.08);
    tube(k, [x * s, 1.3 * s, z * s], [x * s, 0.66 * s, kz * s], 0.17 * s, col);
    tube(k, [x * s, 0.66 * s, kz * s], [x * s, 0, (z + 0.02) * s], 0.12 * s, leg);
  }
  if (r() < 0.25) {
    const a = P(0.45, 1.86), b = P(0, 2.09), c = P(-0.42, 1.9), e = 0.31 * s;
    for (const [p, q] of [[a, b], [b, c]] as const) k.quad([-e, p[1], p[0]], [e, p[1], p[0]], [e, q[1], q[0]], [-e, q[1], q[0]], SADU_RED, { both: true });
    for (const sx of [-1, 1]) k.quad([sx * e, a[1], a[0]], [sx * e, c[1], c[0]], [sx * e, c[1] - 0.4 * s, c[0]], [sx * e, a[1] - 0.4 * s, a[0]], SADU_RED, { both: true });
  }
}

/** A sheep, nose to +z: Naeemi and Najdi colours by seed. */
export function sheep(k: Kit, seed: number): void {
  const r = rng(seed * 5 + 1), [wool, head] = pick(r, [["#e6dfcc", "#6a4a34"], ["#ddd4bd", "#2c2623"], ["#2c2623", "#e6dfcc"], ["#8a6a4c", "#6a4a34"], ["#e9e3d2", "#3a2e28"]] as const);
  const s = span(r, 0.85, 1.1), down = r() < 0.3;
  k.lod(1);
  k.box(0, 0.36 * s, 0, 0.44 * s, 0.44 * s, 0.92 * s, wool);
  k.box(0, (down ? 0.2 : 0.62) * s, 0.56 * s, 0.2 * s, 0.24 * s, 0.32 * s, head);
  for (const z of [-0.34, 0.34]) for (const x of [-0.14, 0.14]) tube(k, [x * s, 0.38 * s, z * s], [x * s, 0, z * s], 0.07 * s, "#3a2e28");
}

// ---- small desert things ----------------------------------------------------------------------------------

/** A desert scrub bush (arfaj): a low grey-green tussock, 0.4–0.9 m. */
export function scrub(k: Kit, seed: number): void {
  const r = rng(seed * 3 + 11), h = span(r, 0.4, 0.9), w = h * span(r, 0.9, 1.5);
  const cols = ["#9a9a6e", "#a8a47a", "#8a8c66", "#b5aa78", "#7d8060", "#a39c72"] as const;
  // (close by, a real dry bush, or now and then a tuft of dry grass: see env/Props)
  const grass = seed % 4 === 1;
  k.prop(grass ? "grass" : "shrub", 0, 0, 0, (seed % 628) / 100, grass ? [w * 1.3, h * 0.9, 0] : [w * 1.1, h * 1.25, w * 1.1], seed, () => scrubShape(k, r, h, w, cols));
}

function scrubShape(k: Kit, r: Rnd, h: number, w: number, cols: readonly Col[]): void {
  k.lod(1);
  cone(k, 0, 0, 0, w * 0.55, h * 0.75, pick(r, cols), 5);
  for (let i = 0; i < 2; i++) { const a = r() * 6.28, q = w * span(r, 0.3, 0.5); cone(k, Math.cos(a) * q, 0, Math.sin(a) * q, w * span(r, 0.28, 0.42), h * span(r, 0.5, 1), pick(r, cols), 4); }
  for (let i = 0; i < 3; i++) {
    const a = r() * 6.28, c = Math.cos(a), s = Math.sin(a), q = w * 0.3;
    k.tri([c * q - s * 0.12, 0, s * q + c * 0.12], [c * q + s * 0.12, 0, s * q - c * 0.12], [c * q * 2.6, h * span(r, 0.8, 1.15), s * q * 2.6], pick(r, cols), { both: true });
  }
}

/** One rock: a lumpy block, its top smaller than its foot. */
function rock(k: Kit, r: Rnd, x: number, z: number, rad: number, h: number, col: Col): void {
  const n = 5, t0 = r() * 6.28, ox = span(r, -0.2, 0.2) * rad, oz = span(r, -0.2, 0.2) * rad;
  // (close by, a real rock about its size: see env/Props)
  k.prop("rock", x, 0, z, t0, [rad * 2.1, 0, rad * 2.1], Math.round(t0 * 1000), () => rockShape(k, r, x, z, rad, h, col, n, t0, ox, oz));
}

function rockShape(k: Kit, r: Rnd, x: number, z: number, rad: number, h: number, col: Col, n: number, t0: number, ox: number, oz: number): void {
  const foot: V3[] = [], top: V3[] = [];
  for (let i = 0; i < n; i++) {
    const a = t0 + (i / n) * Math.PI * 2, q = rad * span(r, 0.75, 1.15), u = rad * span(r, 0.4, 0.7);
    foot.push([x + Math.cos(a) * q, 0, z + Math.sin(a) * q]);
    top.push([x + ox + Math.cos(a) * u, h * span(r, 0.8, 1.1), z + oz + Math.sin(a) * u]);
  }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; k.quad(foot[i]!, top[i]!, top[j]!, foot[j]!, col); }
  for (let i = 1; i < n - 1; i++) k.tri(top[0]!, top[i + 1]!, top[i]!, col);
}

/** A few sandstone rocks: one big (0.6–1.4 m across), two smaller. */
export function rocks(k: Kit, seed: number): void {
  const r = rng(seed * 3 + 5), cols = ["#c2a878", "#b59a6c", "#a88f66", "#cdb68a", "#b8a27a"] as const;
  k.lod(1);
  const big = span(r, 0.35, 0.75);
  rock(k, r, 0, 0, big, big * span(r, 0.8, 1.3), pick(r, cols));
  for (let i = 0; i < 2; i++) { const a = r() * 6.28, q = big + span(r, 0.2, 0.9), s = span(r, 0.18, 0.4); rock(k, r, Math.cos(a) * q, Math.sin(a) * q, s, s * span(r, 0.7, 1.2), pick(r, cols)); }
  if (big > 0.45) k.solid(0, 0, big * 1.5, big * 1.5, 0, big * 0.9);
}

/** A date palm: `far` adds the tuft seen from kilometres. (Close by: a real palm of `kind`.) */
function palm(k: Kit, r: Rnd, x: number, z: number, h: number, far: boolean, kind: "date" | "fan" | "dead" = "date"): void {
  k.tree(kind, x, z, h, far ? 1 : 0, () => palmShape(k, r, x, z, h, far));
}

function palmShape(k: Kit, r: Rnd, x: number, z: number, h: number, far: boolean): void {
  const lx = span(r, -0.5, 0.5), lz = span(r, -0.5, 0.5), tx = x + lx, tz = z + lz;
  if (far) { k.lod(0); cone(k, tx, h - 0.4, tz, 2.3, 1.1, "#5f7a45", 3); }
  k.lod(1);
  tube(k, [x, 0, z], [tx, h, tz], 0.36, "#8a6f4d", 4);
  const t0 = r() * 6.28;
  for (let i = 0; i < 6; i++) {
    const a = t0 + (i / 6) * Math.PI * 2 + span(r, -0.2, 0.2), c = Math.cos(a), s = Math.sin(a), col = r() < 0.12 ? "#a89a5a" : pick(r, ["#6a8a4a", "#5f7a45", "#74904f"]);
    const m: V3 = [tx + c * 1.7, h + 0.55, tz + s * 1.7], e = 0.34;
    const ma: V3 = [m[0] - s * e, m[1], m[2] + c * e], mb: V3 = [m[0] + s * e, m[1], m[2] - c * e];
    k.tri([tx, h, tz], ma, mb, col, { both: true });
    k.tri(ma, [tx + c * 3.1, h - span(r, 0.3, 1.1), tz + s * 3.1], mb, col, { both: true });
  }
}

// ---- the camp -------------------------------------------------------------------------------------------------

/** A white canvas ridge tent, its ridge along x and its door on +z; `lit` makes the canvas glow from inside at night. */
function ridgeTent(k: Kit, L: number, W: number, wall: number, top: number, trim: Col, lit: boolean): void {
  const x0 = -L / 2, x1 = L / 2, z0 = -W / 2, z1 = W / 2, o = lit ? { night: 0.3 } : undefined;
  k.lod(0);
  k.quad([x0, wall, z1], [x1, wall, z1], [x1, top, 0], [x0, top, 0], CANVAS, o);
  k.quad([x1, wall, z0], [x0, wall, z0], [x0, top, 0], [x1, top, 0], CANVAS, o);
  k.quad([x0, 0, z1], [x1, 0, z1], [x1, wall, z1], [x0, wall, z1], CANVAS, o);
  k.quad([x1, 0, z0], [x0, 0, z0], [x0, wall, z0], [x1, wall, z0], CANVAS, o);
  for (const [x, s] of [[x1, 1], [x0, -1]] as const) {
    k.quad([x, 0, s * z1], [x, 0, s * z0], [x, wall, s * z0], [x, wall, s * z1], CANVAS, o);
    k.tri([x, wall, s * z1], [x, wall, s * z0], [x, top, 0], CANVAS, o);
  }
  k.lod(1);
  face(k, 0, 0, z1 + 0.05, 1.3, wall - 0.1, lit ? "#ffd9a0" : "#4a4238", lit ? { night: 0.7 } : undefined);
  face(k, -L / 4 - 0.5, wall - 0.3, z1 + 0.05, L / 2 - 1.2, 0.3, trim);
  face(k, L / 4 + 0.5, wall - 0.3, z1 + 0.05, L / 2 - 1.2, 0.3, trim);
  k.quad([x1, wall - 0.3, z0 - 0.05], [x0, wall - 0.3, z0 - 0.05], [x0, wall, z0 - 0.05], [x1, wall, z0 - 0.05], trim);
  k.lod(2);
  const n = Math.max(2, Math.round(L / 2.5));
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) { const x = x0 + (L * i) / n; tube(k, [x, wall, s * z1], [x, 0, s * (z1 + 1.4)], 0.03, "#d9d0b8"); }
  k.solid(0, 0, L, W, 0, wall + 0.4);
}

/** A white canvas bell tent with its guy ropes, door to +z. */
function bellTent(k: Kit, rad: number, top: number, lit: boolean): void {
  const o = lit ? { night: 0.3 } : undefined;
  k.lod(0);
  k.cyl(0, 0, 0, rad, 1.3, CANVAS, { seg: 8, caps: false, smooth: false, ...o });
  cone(k, 0, 1.3, 0, rad + 0.12, top - 1.3, CANVAS, 8, o);
  k.lod(1);
  face(k, 0, 0, rad * 0.93 + 0.04, 0.9, 1.25, lit ? "#ffd9a0" : "#4a4238", lit ? { night: 0.7 } : undefined);
  k.lod(2);
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); tube(k, [c * rad, 1.3, s * rad], [c * (rad + 1.5), 0, s * (rad + 1.5)], 0.03, "#d9d0b8"); }
  tube(k, [0, top, 0], [0, top + 0.35, 0], 0.06, WOOD);
  k.solid(0, 0, rad * 1.7, rad * 1.7, 0, 1.6);
}

/** A black goat-hair Sadu tent: long, low, open to +z, with red and white bands, carpets and cushions inside. */
function saduTent(k: Kit, L: number, r: Rnd): void {
  const D = 5, hb = 1.7, hm = 2.6, hf = 2.15, x0 = -L / 2, x1 = L / 2, zb = -D / 2, zf = D / 2;
  k.lod(0);
  k.quad([x0, hf, zf], [x1, hf, zf], [x1, hm, 0], [x0, hm, 0], SADU_BLACK, { both: true });
  k.quad([x1, hb, zb], [x0, hb, zb], [x0, hm, 0], [x1, hm, 0], SADU_BLACK, { both: true });
  k.quad([x1, 0, zb - 0.3], [x0, 0, zb - 0.3], [x0, hb, zb], [x1, hb, zb], SADU_BLACK, { both: true });
  k.lod(1);
  for (const x of [x0, x1]) k.quad([x, 0, zb - 0.3], [x, 0, 0.2], [x, hm, 0], [x, hb, zb], SADU_BLACK, { both: true });
  // bands woven into the roof
  const front = (t: number): [number, number] => [hf + (hm - hf) * t + 0.04, zf * (1 - t)], back = (t: number): [number, number] => [hb + (hm - hb) * t + 0.04, zb * (1 - t)];
  for (const [t0, t1, col] of [[0.06, 0.2, SADU_RED], [0.24, 0.29, SADU_WHITE], [0.58, 0.7, SADU_RED], [0.74, 0.79, SADU_WHITE]] as const) {
    const a = front(t0), b = front(t1), c = back(t0), e = back(t1);
    k.quad([x0, a[0], a[1]], [x1, a[0], a[1]], [x1, b[0], b[1]], [x0, b[0], b[1]], col);
    k.quad([x1, c[0], c[1]], [x0, c[0], c[1]], [x0, e[0], e[1]], [x1, e[0], e[1]], col);
  }
  // the patterned valance along the open front
  const nv = Math.round(L / 1.2), vw = L / nv;
  for (let i = 0; i < nv; i++) face(k, x0 + vw * (i + 0.5), hf - 0.42, zf + 0.02, vw, 0.42, [SADU_RED, SADU_WHITE, SADU_RED, SADU_BLACK][i % 4]!, { both: true });
  // the woven hanging on the back wall: red, with white diamonds between black edges
  face(k, 0, 0.5, zb + 0.08, L - 0.4, 1.1, SADU_RED, { night: 0.18 });
  for (const s of [-1, 1]) k.box(s * L * 0.25, hm - 0.75, 0.3, 0.2, 0.3, 0.2, "#ffd9a0", { night: 1 });
  for (const y of [0.5, 1.5]) face(k, 0, y, zb + 0.11, L - 0.4, 0.1, SADU_BLACK);
  const nd = Math.round(L / 1.5);
  for (let i = 0; i < nd; i++) {
    const x = x0 + 0.2 + ((L - 0.4) * (i + 0.5)) / nd, z = zb + 0.11;
    k.quad([x - 0.4, 1.05, z], [x, 0.7, z], [x + 0.4, 1.05, z], [x, 1.4, z], i % 2 ? SADU_WHITE : SADU_BLACK);
  }
  // carpets
  for (const [cx, col] of [[-L / 4, "#8f2a22"], [L / 4, "#7a2420"]] as const) {
    flat(k, cx, 0.05, 0.1, L / 2 - 0.5, D - 1.1, col);
    flat(k, cx, 0.08, 0.1, L / 2 - 1.5, D - 2.1, pick(r, ["#b8483a", "#9c3a30", "#c9a36b"]));
  }
  k.lod(2);
  // cushions to sit on along the back, bolsters to lean on
  k.box(0, 0.05, zb + 0.75, L - 1, 0.16, 0.8, "#a5281f");
  k.box(0, 0.21, zb + 0.4, L - 1, 0.42, 0.22, "#8f2a22");
  for (const s of [-1, 1]) k.box(s * (L / 2 - 0.75), 0.05, 0.4, 0.8, 0.16, 2.4, "#a5281f");
  const nb = Math.round(L / 2.8);
  for (let i = 0; i < nb; i++) k.box(x0 + 0.9 + ((L - 1.8) * (i + 0.5)) / nb, 0.21, zb + 0.8, 0.3, 0.3, 0.6, i % 2 ? SADU_WHITE : SADU_BLACK);
  // poles and ropes
  const np = Math.max(3, Math.round(L / 3.5));
  for (let i = 0; i <= np; i++) {
    const x = x0 + (L * i) / np;
    tube(k, [x, 0, zf - 0.05], [x, hf, zf - 0.05], 0.08, WOOD);
    if (i % 2 === 0) tube(k, [x, 0, 0], [x, hm, 0], 0.08, WOOD);
    tube(k, [x, hf, zf], [x, 0, zf + 2], 0.03, "#5a4a3a");
    if (i % 2 === 0) tube(k, [x, hb, zb], [x, 0, zb - 1.7], 0.03, "#5a4a3a");
  }
  k.solid(0, zb - 0.15, L, 0.35, 0, hb);
  for (const x of [x0, x1]) k.solid(x, zb / 2, 0.3, D / 2, 0, hb);
}

/** A white plastic chair, facing +z. */
function chair(k: Kit): void {
  k.prop("chair", 0, 0, 0, 0, 0.86, 0, () => chairShape(k));
}

function chairShape(k: Kit): void {
  k.box(0, 0.4, 0, 0.5, 0.05, 0.48, "#eeece4");
  face(k, 0, 0.45, -0.24, 0.5, 0.45, "#eeece4", { both: true });
  for (const x of [-0.22, 0.22]) for (const z of [-0.2, 0.2]) tube(k, [x, 0.4, z], [x * 1.1, 0, z * 1.15], 0.04, "#e2e0d8");
}

/** A raised water tank on a steel stand. */
function waterTank(k: Kit, rad: number, h: number, stand: number, col: Col): void {
  // (close by, a real ribbed plastic tank: see env/Props)
  k.prop("tank", 0, stand, 0, 0, [rad * 2, h + rad * 0.25, rad * 2], 0, () => {
    k.lod(0);
    k.cyl(0, stand, 0, rad, h, col, { seg: 6, caps: false, smooth: false });
    cone(k, 0, stand + h, 0, rad, rad * 0.25, col, 6);
  });
  k.lod(1);
  flat(k, 0, stand - 0.02, 0, rad * 2, rad * 2, POST, { both: true });
  const e = rad * 0.8;
  for (const x of [-e, e]) for (const z of [-e, e]) tube(k, [x * 1.15, 0, z * 1.15], [x, stand, z], 0.1, POST);
  k.lod(2);
  for (const s of [-1, 1]) { tube(k, [s * e * 1.15, 0, -e * 1.15], [s * e, stand, e], 0.05, POST); tube(k, [-e * 1.15, 0, s * e * 1.15], [e, stand, s * e], 0.05, POST); }
  tube(k, [rad + 0.05, stand + h * 0.2, 0], [rad + 0.05, 0.3, 0], 0.07, "#d9d6cc");
  k.solid(0, 0, rad * 1.7, rad * 1.7, 0, stand + h);
}

/** A portable diesel generator on its trailer, tow bar to +z. */
function generator(k: Kit, col: Col): void {
  // (close by, a real canopied generator set, its long side along the trailer: see env/Props)
  k.prop("generator", 0, 0, 0, Math.PI / 2, [2.4, 1.55, 1.2], 0, () => generatorShape(k, col));
  k.sound("generator", 0, 1, 0);
}

function generatorShape(k: Kit, col: Col): void {
  k.lod(1);
  k.box(0, 0.5, 0, 1.2, 1.15, 2.3, col);
  cylX(k, -0.72, 0.3, -0.2, 0.3, 1.44, TYRE, { seg: 6 });
  k.lod(2);
  tube(k, [0, 0.55, 1.15], [0, 0.4, 2.2], 0.08, DARK);
  tube(k, [0.35, 1.65, -0.8], [0.35, 2.1, -0.8], 0.1, DARK, 4);
  face(k, 0, 0.75, 1.17, 0.8, 0.6, "#3a3b3e");
  k.quad([0.61, 0.7, 0.8], [0.61, 0.7, -0.8], [0.61, 1.45, -0.8], [0.61, 1.45, 0.8], "#3a3b3e");
  for (const z of [-1.5, -1.85]) k.box(0.3, 0, z, 0.2, 0.46, 0.34, "#b3261e");
  k.solid(0, 0, 1.3, 2.4, 0, 1.65);
}

/** A gas cylinder (for the camp's stove), 0.6 m. */
function gasCylinder(k: Kit): void {
  k.prop("gas", 0, 0, 0, 0, 0.62, 0, () => {
    k.lod(2);
    k.cyl(0, 0, 0, 0.15, 0.55, "#3a3d42", { seg: 6 });
    k.cyl(0, 0.55, 0, 0.06, 0.07, "#6a7074", { seg: 4 });
  });
}

/** Old tyres dumped on the sand, lying about (a few metres of them, along z). */
function tyres(k: Kit): void {
  k.prop("tyres", 0, 0, 0, 0, 0.24, 0, () => {
    k.lod(2);
    for (const [x, z] of [[-0.5, -1.2], [0.4, -0.3], [-0.3, 0.6], [0.5, 1.3]] as const) k.cyl(x, 0, z, 0.33, 0.22, TYRE, { seg: 6 });
  });
}

/**
 * A lone Bedouin tent (bait al-sha'ar, black goat hair with pale bands) pitched out on the sand for
 * the winter, its guy ropes staked round it: about 15 × 11 m with them, 4 m high, door to +z.
 */
export function bedouinTent(k: Kit): void {
  k.prop("tent", 0, 0, 0, 0, [15.3, 4.1, 11], 0, () => {
    k.lod(0);
    k.box(0, 0, 0, 11.6, 2.3, 7.4, SADU_BLACK);
    k.roof(0, 2.3, 0, 11.6, 1.7, 7.4, SADU_BLACK, { yaw: Math.PI / 2 });
    k.lod(1);
    for (const y of [0.7, 1.5]) for (const s of [-1, 1]) face(k, 0, y, s * 3.72, 11.6, 0.12, SADU_WHITE, { both: true });
  });
  k.solid(0, 0, 11.6, 7.4, 0, 3.4);
}

/**
 * A winter desert camp (mukhayam): white ridge and bell tents and a black-and-red Sadu tent round a
 * fire pit strung with bare bulbs, inside a fence (tin sheet, chain-link or a sand berm by seed)
 * with its generator humming outside, a raised water tank, a toilet cabin, a net or goalposts and
 * the family's cars.
 */
export function camp(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), sx = w / 50, sz = d / 40;
  const kind = ((seed % 3) + 3) % 3, m = kind === 2 ? 1.6 : 0;
  const x0 = -w / 2 + 1 + m, x1 = w / 2 - 5.5 - m / 2, z0 = -d / 2 + 1 + m, z1 = d / 2 - 1.5 - m / 2, gx = 6 * sx;
  const X = (x: number) => x * sx, Z = (z: number) => z * sz;
  // the fence
  const runs = ring(x0, x1, z0, z1, gx, 4.5);
  for (const run of runs) {
    const [ax, az, bx, bz] = run, len = Math.hypot(bx - ax, bz - az);
    if (kind === 0) {
      k.lod(0);
      k.quad([ax, 0, az], [bx, 0, bz], [bx, 2, bz], [ax, 2, az], TIN, { both: true });
      k.lod(2);
      const n = Math.max(1, Math.round(len / 6));
      for (let i = 0; i <= n; i++) { const t = i / n; tube(k, [ax + (bx - ax) * t, 0, az + (bz - az) * t], [ax + (bx - ax) * t, 2.1, az + (bz - az) * t], 0.09, POST); }
      runSolid(k, run, 2);
    } else if (kind === 1) { chainLink(k, ax, az, bx, bz, 2); runSolid(k, run, 2); }
    else {
      const px = (-(bz - az) / len) * 1.5, pz = ((bx - ax) / len) * 1.5, col = "#c4ae82";
      k.lod(0);
      k.quad([bx - px, 0, bz - pz], [ax - px, 0, az - pz], [ax, 1, az], [bx, 1, bz], col);
      k.quad([ax + px, 0, az + pz], [bx + px, 0, bz + pz], [bx, 1, bz], [ax, 1, az], col);
      k.lod(1);
      for (const [ex, ez] of [[ax, az], [bx, bz]] as const) { k.tri([ex - px, 0, ez - pz], [ex, 1, ez], [ex + px, 0, ez + pz], col, { both: true }); }
      for (const [wd, h] of [[3, 0.33], [2, 0.66], [1, 1]] as const) k.solid((ax + bx) / 2, (az + bz) / 2, Math.abs(bx - ax) + wd, Math.abs(bz - az) + wd, 0, h);
    }
  }
  // the gate
  k.lod(1);
  for (const s of [-1, 1]) {
    const hx = gx + s * 2.25;
    if (kind === 2) k.cyl(hx, 0, z1, 0.29, 0.88, s > 0 ? "#b3261e" : "#e9e6dc", { seg: 8 });
    else {
      tube(k, [hx, 0, z1], [hx, 2.3, z1], 0.14, POST, 4);
      k.quad([hx, 0.1, z1], [hx - s * 0.7, 0.1, z1 - 2.1], [hx - s * 0.7, 1.95, z1 - 2.1], [hx, 1.95, z1], kind === 0 ? "#9aa0a4" : "#b0b5b8", { both: true });
    }
  }
  // the tents: lit ones glow through the canvas after dark
  const trim = pick(r, ["#3f6b8c", "#a8483a", "#4f7a5c", "#3f6b8c"]);
  k.place(X(-8), 0, Z(-13), 0, () => saduTent(k, 14, r));
  k.place(X(11), 0, Z(-12), 0, () => ridgeTent(k, 9, 5, 1.9, 3.3, trim, r() < 0.75));
  k.place(X(-19), 0, Z(2), Math.PI / 2, () => ridgeTent(k, 6, 4, 1.7, 2.9, trim, r() < 0.5));
  const two = r() < 0.5;
  if (two) k.place(X(13), 0, Z(-2.5), -Math.PI / 2, () => bellTent(k, 2.3, 3.1, r() < 0.5));
  else k.place(X(13), 0, Z(-2.5), -Math.PI / 2, () => ridgeTent(k, 6, 4, 1.7, 2.9, trim, r() < 0.5));
  k.place(X(-20), 0, Z(-13.5), Math.PI / 4, () => bellTent(k, 2.4, 3.2, r() < 0.6));
  // the fire pit and its ring of chairs
  const cx = X(-3), cz = Z(2);
  k.lod(1);
  k.cyl(cx, 0, cz, 0.75, 0.32, "#9a5a44", { seg: 8, caps: false, smooth: false });
  k.sound("fire", cx, 0.4, cz);
  cone(k, cx, 0.2, cz, 0.7, 0, "#2a2420", 8);
  cone(k, cx, 0.2, cz, 0.42, 0.14, "#ff5a1a", 5, { always: 0.5 });
  if (seed % 2 === 0) { flame(k, cx, 0.28, cz, 0.24, 0.9, 0.1, "#ff8a1a", 4); flame(k, cx + 0.08, 0.28, cz + 0.05, 0.13, 1.15, 0.16, "#ffc23a", 3); }
  k.lod(2);
  for (const a of [0.4, 2.1]) tube(k, [cx - Math.cos(a) * 0.5, 0.26, cz - Math.sin(a) * 0.5], [cx + Math.cos(a) * 0.5, 0.3, cz + Math.sin(a) * 0.5], 0.1, "#3a2e26", 4);
  const chairs = 5 + Math.floor(r() * 3);
  for (let i = 0; i < chairs; i++) {
    const a = (i / chairs) * Math.PI * 2 + r() * 0.3, q = span(r, 2, 2.6);
    k.place(cx + Math.sin(a) * q, 0, cz + Math.cos(a) * q, a + Math.PI + span(r, -0.3, 0.3), () => chair(k));
  }
  k.box(cx + 3.4, 0, cz - 2.2, 1.6, 0.5, 0.8, "#6a5038");
  // bulbs strung between poles around the court, fed from the generator outside the fence
  const poles: V3[] = [];
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.5; poles.push([cx + Math.sin(a) * X(8.5), 3.3, cz + Math.cos(a) * Z(8)]); }
  k.lod(1);
  for (const p of poles) tube(k, [p[0], 0, p[2]], p, 0.08, POST);
  const feed: V3 = [x1 - 1, 3.6, Z(8)], gen: V3 = [w / 2 - 1.7, 0, Z(9)];
  tube(k, [feed[0], 0, feed[2]], feed, 0.09, POST);
  k.box(feed[0], 3.2, feed[2] + 0.2, 0.6, 0.25, 0.35, "#fff0c8", { night: 1 });
  k.place(gen[0], 0, gen[2], span(r, -0.3, 0.3), () => generator(k, pick(r, ["#c9a53a", "#3f6b8c", "#8d9498"])));
  k.lod(2);
  tube(k, [gen[0] - 0.6, 0.6, gen[2]], [gen[0] - 1.5, 0.05, gen[2] - 0.4], 0.05, "#1f1f22");
  tube(k, [gen[0] - 1.5, 0.05, gen[2] - 0.4], [feed[0] + 0.1, 0.05, feed[2]], 0.05, "#1f1f22");
  tube(k, [feed[0] + 0.1, 0.05, feed[2]], [feed[0] + 0.1, 3.5, feed[2]], 0.05, "#1f1f22");
  let near = poles[0]!;
  for (const p of poles) if (Math.hypot(p[0] - feed[0], p[2] - feed[2]) < Math.hypot(near[0] - feed[0], near[2] - feed[2])) near = p;
  cable(k, feed, near, 0.9, 5, 0.035, "#1f1f22");
  for (let i = 0; i < 6; i++) {
    const a = poles[i]!, b = poles[(i + 1) % 6]!, n = 7;
    cable(k, a, b, 0.55, 6, 0.03, "#1f1f22");
    for (let j = 1; j < n; j++) {
      const t = j / n, bx = a[0] + (b[0] - a[0]) * t, by = a[1] - 0.55 * 4 * t * (1 - t) - 0.1, bz = a[2] + (b[2] - a[2]) * t;
      cone(k, bx, by, bz, 0.06, 0.07, WARM, 4, { night: 1 });
      cone(k, bx, by, bz, 0.06, -0.08, WARM, 4, { night: 1, both: true });
    }
  }
  // water tank, toilet cabin
  k.place(X(17.3), 0, Z(-16.5), 0, () => waterTank(k, 1.15, 1.7, 2.6, "#e9e6dc"));
  k.lod(1);
  k.box(X(12.5), 0, Z(-17.2), 1.2, 2.3, 1.2, pick(r, ["#4f8fa6", "#5f9a7c", "#d9d6cc"]));
  k.box(X(12.5), 2.3, Z(-17.2), 1.3, 0.08, 1.3, "#e9e6dc");
  face(k, X(12.5), 0.1, Z(-17.2) + 0.63, 0.7, 1.9, "#e9e6dc");
  k.solid(X(12.5), Z(-17.2), 1.2, 1.2, 0, 2.3);
  // a volleyball net, or goalposts
  const px = X(-13), pz = Z(12);
  if (r() < 0.55) {
    for (const s of [-1, 1]) tube(k, [px + s * 4.6, 0, pz], [px + s * 4.6, 2.5, pz], 0.09, POST, 4);
    face(k, px, 1.5, pz, 9.2, 0.9, "#d9d6cc", { both: true });
    k.lod(2);
    tube(k, [px - 4.6, 2.42, pz], [px + 4.6, 2.42, pz], 0.05, "#f4f1e8");
  } else for (const s of [-1, 1]) {
    const gx2 = px + s * 7;
    for (const z of [-1.5, 1.5]) tube(k, [gx2, 0, pz + z], [gx2, 2, pz + z], 0.09, "#f4f1e8", 4);
    tube(k, [gx2, 2, pz - 1.5], [gx2, 2, pz + 1.5], 0.09, "#f4f1e8", 4);
  }
  // the cars, inside by the gate
  k.lod(1);
  k.place(X(13), 0, Z(11.5), span(r, -0.2, 0.2), () => suv(k, "#eceae2"));
  k.place(X(16.4), 0, Z(11), span(r, -0.2, 0.2) + (r() < 0.5 ? Math.PI : 0), () => pickup(k, "#e9e6dc"));
  if (r() < 0.6) k.place(X(13.5), 0, Z(5.5), Math.PI / 2 + span(r, -0.2, 0.2), () => suv(k, pick(r, ["#3a3b3e", "#b8a988", "#8f9498"])));
  // firewood by the Sadu tent
  k.lod(2);
  for (let i = 0; i < 3; i++) k.box(X(0.8), i * 0.16, Z(-9) + i * 0.05, 1.3 - i * 0.3, 0.16, 0.5, "#6a5038");
  // the gas for the stove, by the cooking box
  for (let i = 0; i < 2 + (seed % 2); i++) k.place(cx + 4.5 + i * 0.38, 0, cz - 2.5 + (i % 2) * 0.3, 0, () => gasCylinder(k));
}

// ---- the farm --------------------------------------------------------------------------------------------------

/** A tractor, nose to +z. */
function tractor(k: Kit, col: Col): void {
  k.lod(1);
  for (const x of [-0.85, 0.85]) { cylX(k, x - 0.22, 0.8, -0.6, 0.8, 0.44, TYRE, { seg: 8 }); cylX(k, x - 0.12, 0.45, 1.5, 0.45, 0.24, TYRE, { seg: 6 }); }
  k.box(0, 0.75, 0.95, 0.75, 0.65, 1.9, col);
  k.box(0, 0.5, -0.5, 0.8, 0.6, 1.4, DARK);
  k.box(0, 2.35, -0.55, 1.4, 0.08, 1.5, col);
  for (const x of [-0.65, 0.65]) for (const z of [-1.2, 0.1]) tube(k, [x, 1.1, z], [x, 2.35, z], 0.06, DARK);
  k.lod(2);
  k.box(0, 1.1, -0.75, 0.5, 0.5, 0.45, "#1f1f22");
  for (const x of [-0.85, 0.85]) k.box(x, 1.62, -0.6, 0.5, 0.06, 1.3, col);
  tube(k, [0.3, 1.4, 1.5], [0.3, 2.2, 1.5], 0.08, DARK, 4);
  k.box(0, 0.35, -1.9, 2.2, 0.12, 0.2, "#6a7074");
  for (const x of [-0.8, 0, 0.8]) tube(k, [x, 0.4, -1.9], [x, 0, -2.2], 0.07, "#6a7074");
  k.solid(0, -0.2, 2, 3.8, 0, 2.4);
}

/** A plastic tunnel greenhouse along z; `torn` leaves the front part as bare hoops. */
function tunnel(k: Kit, x: number, z0: number, z1: number, wide: number, col: Col, torn: boolean): void {
  const hw = wide / 2, arch: P2[] = [[-hw, 0], [-hw * 0.72, 2.2], [0, 3.1], [hw * 0.72, 2.2], [hw, 0]];
  const zc = torn ? z0 + (z1 - z0) * 0.62 : z1;
  k.lod(0);
  for (let i = 0; i < 4; i++) { const p = arch[i]!, q = arch[i + 1]!; k.quad([x + p[0], p[1], zc], [x + q[0], q[1], zc], [x + q[0], q[1], z0], [x + p[0], p[1], z0], col, { gloss: 0.25 }); }
  const end = (z: number, s: number) => { for (let i = 1; i < 4; i++) { const p = arch[i]!, q = arch[i + 1]!; if (s > 0) k.tri([x - hw, 0, z], [x + q[0], q[1], z], [x + p[0], p[1], z], col); else k.tri([x - hw, 0, z], [x + p[0], p[1], z], [x + q[0], q[1], z], col); } };
  end(z0, -1);
  if (!torn) end(z1, 1);
  k.lod(1);
  if (torn) {
    for (let j = 1; j <= 4; j++) { const z = zc + ((z1 - zc) * j) / 4; for (let i = 0; i < 4; i++) { const p = arch[i]!, q = arch[i + 1]!; tube(k, [x + p[0], p[1], z], [x + q[0], q[1], z], 0.06, "#9aa0a4"); } }
    tube(k, [x, 3.1, zc], [x, 3.1, z1], 0.05, "#9aa0a4");
    k.quad([x + arch[0]![0], 0, zc], [x + arch[1]![0], 2.2, zc], [x + arch[1]![0] - 0.2, 1.4, zc + 3], [x + arch[0]![0], 0, zc + 4.5], col, { both: true });
    k.tri([x + arch[3]![0], 2.2, zc], [x, 3.1, zc], [x + 1.2, 2.3, zc + 2.6], col, { both: true });
  }
  k.lod(2);
  face(k, x, 0, (torn ? zc : z1) + 0.04, 1.6, 2, "#5a5f52");
}

/**
 * A walled farm plot (mazra'a) in the Wafra and Abdali manner: plastic tunnel greenhouses, a date
 * palm grove with irrigation basins, crop strips, a centre-pivot arm over its green circle, a
 * farmhouse with a water tower, a pump house with its reservoir and a tractor.
 */
export function farm(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), sx = w / 120, sz = d / 90, X = (x: number) => x * sx, Z = (z: number) => z * sz;
  const hw = w / 2 - 0.5, hd = d / 2 - 0.5, gx = X(15), wall = pick(r, ["#d8c8a8", "#cfc3a6", "#dcd0b4"]);
  // the wall and the gate
  for (const run of ring(-hw, hw, -hd, hd, gx, 6)) {
    const [ax, az, bx, bz] = run;
    k.lod(0);
    block(k, (ax + bx) / 2, 0, (az + bz) / 2, Math.abs(bx - ax) + 0.22, 1.7, Math.abs(bz - az) + 0.22, wall);
    runSolid(k, run, 1.7, 0.25);
  }
  k.lod(1);
  for (const s of [-1, 1]) {
    k.box(gx + s * 3.2, 0, hd, 0.6, 2.3, 0.6, wall);
    k.quad([gx + s * 3, 0.1, hd - 0.3], [gx + s * 3.9, 0.1, hd - 3.1], [gx + s * 3.9, 1.9, hd - 3.1], [gx + s * 3, 1.9, hd - 0.3], "#5a6f58", { both: true });
  }
  flat(k, gx, 0.05, hd - Z(14), 5, Z(28), "#bca67c");
  // the tunnels: back left
  const nt = 6, tw = Math.min(8, X(8.4)), plastic = ["#e8ebe6", "#dedfd6", "#e3e6e0"] as const;
  for (let i = 0; i < nt; i++) tunnel(k, X(-49.5 + i * 9), Z(-41), Z(-7), tw, plastic[i % 3]!, r() < 0.3);
  // the palm grove with its basins: front left
  for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) {
    const px = X(-50 + i * 8.2) + span(r, -0.6, 0.6), pz = Z(8 + j * 7.2) + span(r, -0.6, 0.6);
    // (now and then one has died, and stands with its fronds cut)
    palm(k, r, px, pz, span(r, 6.5, 10), true, (i * 5 + j + seed) % 9 === 4 ? "dead" : "date");
    k.lod(1);
    cone(k, px, 0.05, pz, 1.9, 0, "#8f7c58", 6);
  }
  // palms along the front wall, by the gate
  for (let i = 0; i < 6; i++) { const px = X(-14 + i * 5); if (Math.abs(px - gx) > 5) palm(k, r, px, hd - 3, span(r, 5, 8), false); }
  // crop strips
  k.lod(0);
  const greens = ["#6f8a4a", "#7d9a52", "#8a9a5a", "#668048"] as const;
  for (let i = 0; i < 3; i++) flat(k, X(-10 + i * 7.5), 0.06, Z(22), X(6), Z(30), greens[(i + seed) % 4]!);
  k.lod(2);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) flat(k, X(-10 + i * 7.5 - 2.25 + j * 1.5), 0.09, Z(22), 0.35, Z(30), "#8a7650");
  // the centre pivot: a green circle, and the arm that waters it
  const px = X(32), pz = Z(-14), R = Math.min(X(24), Z(26));
  k.lod(0);
  cone(k, px, 0.05, pz, R + 1, 0, greens[seed % 4]!, 16);
  k.lod(1);
  const a0 = r() * 6.28;
  for (let i = 0; i < 3; i++) { const a = a0 + i * 0.3, b = a + 0.3; k.tri([px, 0.1, pz], [px + Math.cos(b) * R, 0.1, pz + Math.sin(b) * R], [px + Math.cos(a) * R, 0.1, pz + Math.sin(a) * R], "#9aa05a"); }
  k.place(px, 0, pz, r() * 6.28, () => {
    const spans = 3, L = R / spans, y = 3.5;
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) tube(k, [x * 1.3, 0, z * 1.3], [0, y, 0], 0.1, TIN);
    k.box(0.8, 0, 0.8, 0.5, 1.2, 0.3, "#8d9498");
    for (let i = 0; i < spans; i++) {
      const xa = i * L, xb = xa + L, xm = (xa + xb) / 2;
      k.lod(1);
      tube(k, [xa, y, 0], [xm, y + 0.35, 0], 0.17, TIN, 4);
      tube(k, [xm, y + 0.35, 0], [xb, y, 0], 0.17, TIN, 4);
      for (const s of [-1, 1]) { tube(k, [xb, y, 0], [xb, 0.55, s * 1.5], 0.09, TIN); }
      tube(k, [xb, 0.55, -1.6], [xb, 0.55, 1.6], 0.1, TIN);
      for (const s of [-1, 1]) cylX(k, xb - 0.15, 0.5, s * 1.6, 0.5, 0.3, TYRE, { seg: 6 });
      k.lod(2);
      for (const s of [-1, 1]) {
        const pts: V3[] = [[xa, y, 0], [xa + L * 0.25, y - 0.75, s * 0.5], [xb - L * 0.25, y - 0.75, s * 0.5], [xb, y, 0]];
        for (let j = 0; j < 3; j++) tube(k, pts[j]!, pts[j + 1]!, 0.04, TIN);
        tube(k, pts[1]!, [xa + L * 0.25, y + 0.2, 0], 0.04, TIN);
        tube(k, pts[2]!, [xb - L * 0.25, y + 0.2, 0], 0.04, TIN);
      }
      for (let j = 1; j <= 3; j++) tube(k, [xa + (L * j) / 4, y + 0.2, 0], [xa + (L * j) / 4, 1.6, 0], 0.03, DARK);
    }
    k.solid(0, 0, 2.6, 2.6, 0, 1.5);
  });
  // the farmhouse with its veranda, and the water tower beside it
  const hx = X(38), hz = Z(30), hcol = pick(r, ["#efe6d2", "#e6d8bd", "#f1ece0"]), htrim = pick(r, ["#c98a63", "#7a9a8a", "#b59a6c"]);
  k.lod(0);
  block(k, hx, 0, hz, 13, 3.7, 9, hcol);
  block(k, hx + 3, 3.7, hz - 1.5, 5, 2.9, 5, hcol);
  k.solid(hx, hz, 13, 9, 0, 3.7);
  k.solid(hx + 3, hz - 1.5, 5, 5, 3.7, 6.6);
  k.lod(1);
  k.box(hx - 1, 3.1, hz - 6, 9, 0.18, 3.2, htrim);
  for (let i = 0; i < 4; i++) tube(k, [hx - 5.2 + i * 2.8, 0, hz - 7.4], [hx - 5.2 + i * 2.8, 3.1, hz - 7.4], 0.22, hcol, 4);
  for (let i = 0; i < 4; i++) k.quad([hx - 5.2 + i * 2.9 + 0.7, 1, hz - 4.56], [hx - 5.2 + i * 2.9 - 0.7, 1, hz - 4.56], [hx - 5.2 + i * 2.9 - 0.7, 2.4, hz - 4.56], [hx - 5.2 + i * 2.9 + 0.7, 2.4, hz - 4.56], "#7fa6b8", { night: r() < 0.5 ? 0.55 : 0, gloss: 0.6 });
  k.quad([hx + 5.4, 0, hz - 4.56], [hx + 4.3, 0, hz - 4.56], [hx + 4.3, 2.2, hz - 4.56], [hx + 5.4, 2.2, hz - 4.56], "#6a4a34");
  for (let i = 0; i < 3; i++) face(k, hx - 4 + i * 4, 1.1, hz + 4.56, 1.3, 1.3, "#7fa6b8", { night: r() < 0.4 ? 0.55 : 0, gloss: 0.6 });
  face(k, hx, 3.35, hz + 4.56, 13.1, 0.35, htrim);
  k.quad([hx + 6.5, 3.35, hz - 4.56], [hx - 6.5, 3.35, hz - 4.56], [hx - 6.5, 3.7, hz - 4.56], [hx + 6.5, 3.7, hz - 4.56], htrim);
  k.lod(2);
  for (let i = 0; i < 3; i++) k.box(hx - 5 + i * 3.2, 3.7, hz + 2.5, 0.9, 0.6, 0.7, "#d9d6cc");
  k.place(X(50), 0, Z(31), 0, () => {
    waterTank(k, 1.7, 2.3, 7, "#d9d6cc");
    k.lod(2);
    for (const s of [-1, 1]) tube(k, [s * 1.45, 3.5, -1.45], [s * 1.45, 3.5, 1.45], 0.06, POST);
    for (const s of [-1, 1]) tube(k, [-1.45, 3.5, s * 1.45], [1.45, 3.5, s * 1.45], 0.06, POST);
  });
  k.lod(1);
  k.place(hx - 9, 0, hz - 9, span(r, -0.4, 0.4), () => pickup(k, "#e9e6dc"));
  // the pump house, its reservoir, the tractor
  const qx = X(6), qz = Z(-2);
  k.lod(1);
  k.box(qx, 0, qz, 3.4, 2.6, 3, "#cfc3a6");
  k.box(qx, 2.6, qz, 3.8, 0.12, 3.4, TIN);
  face(k, qx, 0, qz + 1.56, 0.9, 2, "#5a6f58");
  k.box(qx - 7.5, 0, qz, 10, 1.1, 7, CONC);
  flat(k, qx - 7.5, 1.13, qz, 9.4, 6.4, "#4f8fa6", { gloss: 0.6 });
  k.solid(qx, qz, 3.4, 3, 0, 2.7);
  k.solid(qx - 7.5, qz, 10, 7, 0, 1.1);
  k.lod(2);
  tube(k, [qx - 1.7, 0.5, qz + 0.6], [qx - 2.6, 1.3, qz + 0.6], 0.16, "#3f6b8c", 4);
  tube(k, [qx + 1.7, 0.3, qz], [px, 0.3, pz], 0.14, "#3f6b8c", 4);
  k.place(X(1), 0, Z(4), span(r, 0, 6.28), () => tractor(k, pick(r, ["#b3423a", "#3f6b8c", "#4f7a4a"])));
  // a windbreak of athel tamarisks along the back wall, behind the pivot (its own random numbers,
  // so the rest of the farm is as it was)
  const rt = rng(seed * 7 + 11);
  for (let x = X(6) + span(rt, 0, 2); x < hw - 3; x += span(rt, 5.5, 7.5)) tamarisk(k, rt, x, -hd + 2, span(rt, 4.5, 6.5));
}

/** An athel tamarisk (Tamarix aphylla), `h` tall: a short trunk, a grey-green crown of fine twigs. */
function tamarisk(k: Kit, r: Rnd, x: number, z: number, h: number): void {
  k.tree("tamarisk", x, z, h, 3, () => {
    k.lod(1);
    tube(k, [x, 0, z], [x, h * 0.35, z], 0.22, "#6e5a45", 4);
    const cols = ["#7d8a66", "#73805e", "#86906c"] as const;
    k.ball(x, h * 0.62, z, h * 0.36, pick(r, cols), { seg: 7, squash: 1.05 });
    k.ball(x + span(r, -0.6, 0.6), h * 0.5, z + span(r, -0.6, 0.6), h * 0.28, pick(r, cols), { seg: 6 });
  });
}

// ---- the pens ----------------------------------------------------------------------------------------------------

/** A pipe-rail run between two points: posts and three rails. */
function pipeRail(k: Kit, x0: number, z0: number, x1: number, z1: number): void {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 2.6)), col = "#8a8f93";
  k.lod(1);
  for (let i = 0; i <= n; i++) { const t = i / n; tube(k, [x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t], [x0 + (x1 - x0) * t, 1.6, z0 + (z1 - z0) * t], 0.09, col); }
  for (const y of [0.5, 1.05, 1.58]) tube(k, [x0, y, z0], [x1, y, z1], 0.07, col);
  k.solid((x0 + x1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0) + 0.15, Math.abs(z1 - z0) + 0.15, 0, 1.6);
}

/** A corrugated tin shade on poles: its high edge to +z. */
function shade(k: Kit, x: number, z: number, wide: number, deep: number): void {
  k.lod(0);
  k.quad([x - wide / 2, 3.2, z + deep / 2], [x + wide / 2, 3.2, z + deep / 2], [x + wide / 2, 2.7, z - deep / 2], [x - wide / 2, 2.7, z - deep / 2], TIN, { both: true });
  k.lod(1);
  const n = Math.max(1, Math.round(wide / 4.5));
  for (let i = 0; i <= n; i++) { const px = x - wide / 2 + 0.2 + ((wide - 0.4) * i) / n; tube(k, [px, 0, z + deep / 2 - 0.2], [px, 3.18, z + deep / 2 - 0.2], 0.09, POST); tube(k, [px, 0, z - deep / 2 + 0.2], [px, 2.7, z - deep / 2 + 0.2], 0.09, POST); }
  k.lod(2);
  for (const s of [-1, 1]) tube(k, [x - wide / 2, s > 0 ? 3.16 : 2.7, z + s * (deep / 2 - 0.2)], [x + wide / 2, s > 0 ? 3.16 : 2.7, z + s * (deep / 2 - 0.2)], 0.08, POST);
}

/**
 * A camel and sheep pen compound (ezba, jakhoor): chain-link round it, pipe-rail pens under tin
 * shades, troughs, hay and feed sacks, the caretaker's cabin, a water tank and a flatbed; camels,
 * sheep or both by seed.
 */
export function ezba(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), sx = w / 45, sz = d / 35, X = (x: number) => x * sx, Z = (z: number) => z * sz;
  const hw = w / 2 - 0.5, hd = d / 2 - 0.5, gx = X(9), kind = seed % 3;
  for (const run of ring(-hw, hw, -hd, hd, gx, 4.5)) { chainLink(k, run[0], run[1], run[2], run[3], 2); runSolid(k, run, 2); }
  k.lod(1);
  for (const s of [-1, 1]) tube(k, [gx + s * 2.25, 0, hd], [gx + s * 2.25, 2.3, hd], 0.14, POST, 4);
  // the pens: A to the left, B to the right, a lane between
  const az = Z(-2), ax = X(-2), bx0 = X(1), bz = Z(-4);
  flat(k, (-hw + ax) / 2, 0.05, (-hd + az) / 2, ax + hw, az + hd, "#bca67c");
  flat(k, (bx0 + hw) / 2, 0.05, (-hd + bz) / 2, hw - bx0, bz + hd, "#bca67c");
  pipeRail(k, -hw, az, ax - 3.5, az);
  pipeRail(k, ax, az, ax, -hd);
  pipeRail(k, bx0, bz, bx0, -hd);
  pipeRail(k, bx0 + 3.5, bz, hw, bz);
  shade(k, (-hw + ax) / 2, -hd + 3.4, Math.min(13, ax + hw - 2), 5);
  shade(k, (bx0 + hw) / 2, -hd + 3, Math.min(10, hw - bx0 - 2), 4.4);
  // troughs
  k.lod(1);
  const trough = (x: number, z: number, len: number, yaw: number) => k.place(x, 0, z, yaw, () => { k.box(0, 0, 0, len, 0.5, 0.65, "#8d9498"); flat(k, 0, 0.52, 0, len - 0.14, 0.5, "#4f8fa6", { gloss: 0.6 }); k.solid(0, 0, len, 0.65, 0, 0.5); });
  trough(-hw + 1, az - 5, 3, Math.PI / 2);
  trough(hw - 1, bz - 4, 2.6, Math.PI / 2);
  trough(ax - 6, az - 0.8, 3, 0);
  // the animals
  const camels = kind === 1 ? 0 : kind === 0 ? 6 + Math.floor(r() * 3) : 4 + Math.floor(r() * 2);
  const sheepN = kind === 0 ? 0 : kind === 1 ? 11 + Math.floor(r() * 4) : 8 + Math.floor(r() * 3);
  const spots: [number, number][] = [];
  const spot = (xa: number, xb: number, za: number, zb: number, gap: number): [number, number] => {
    let p: [number, number] = [0, 0];
    for (let t = 0; t < 12; t++) { p = [span(r, xa, xb), span(r, za, zb)]; if (spots.every(q => Math.hypot(q[0] - p[0], q[1] - p[1]) > gap)) break; }
    spots.push(p);
    return p;
  };
  for (let i = 0; i < camels; i++) {
    const inA = kind === 0 ? i < 5 : true, p = inA ? spot(-hw + 2, ax - 2, -hd + 2, az - 2, 2.6) : spot(bx0 + 2, hw - 2, -hd + 2, bz - 2, 2.6);
    k.place(p[0], 0, p[1], r() * 6.28, () => { camel(k, seed * 13 + i); k.solid(0, 0, 0.7, 2.2, 0, 1.9); });
  }
  for (let i = 0; i < sheepN; i++) {
    const inB = kind === 1 ? i < 8 : true, p = inB ? spot(bx0 + 1.5, hw - 1.5, -hd + 1.5, bz - 1.5, 1.1) : spot(-hw + 2, ax - 2, -hd + 2, az - 2, 1.1);
    k.place(p[0], 0, p[1], r() * 6.28, () => sheep(k, seed * 17 + i));
  }
  // the caretaker's cabin, with its cooler and dish
  const cx = X(-16), cz = Z(12);
  k.lod(0);
  block(k, cx, 0.15, cz, 5.5, 2.5, 3, pick(r, ["#e9e6dc", "#d9d6cc", "#dcd3bd"]));
  k.solid(cx, cz, 5.5, 3, 0, 2.65);
  k.lod(1);
  k.quad([cx + 2.76, 0.15, cz + 0.9], [cx + 2.76, 0.15, cz], [cx + 2.76, 2.2, cz], [cx + 2.76, 2.2, cz + 0.9], "#6a4a34");
  face(k, cx - 0.8, 1.05, cz + 1.52, 1.4, 0.9, "#7fa6b8", { night: 0.6, gloss: 0.6 });
  k.box(cx, 2.65, cz, 5.9, 0.08, 3.4, TIN);
  k.lod(2);
  k.box(cx + 1.6, 1.5, cz + 1.7, 0.75, 0.48, 0.45, "#d9d6cc");
  tube(k, [cx - 2, 2.7, cz - 0.8], [cx - 2, 3.3, cz - 0.8], 0.06, POST);
  cone(k, cx - 2, 3.3, cz - 0.8, 0.45, 0.16, "#d9d6cc", 6, { both: true });
  k.box(cx + 2.95, 2.3, cz + 0.45, 0.2, 0.14, 0.2, "#fff0c8", { night: 1 });
  // old tyres behind it
  k.place(cx - 4.6, 0, cz - 0.5, 0.3, () => tyres(k));
  // the water tank, hay, feed sacks
  k.place(X(-8.5), 0, Z(13), 0, () => waterTank(k, 1.1, 1.7, 2.4, "#e9e6dc"));
  const hx = X(-3), hz = Z(6);
  k.lod(0);
  block(k, hx, 0, hz, 4, 0.96, 3, "#d6b85a");
  k.lod(1);
  k.box(hx - 0.5, 0.96, hz, 3, 0.48, 2, "#c9a94e");
  k.box(hx - 1, 1.44, hz, 2, 0.48, 1, "#d6b85a");
  k.solid(hx, hz, 4, 3, 0, 0.96);
  k.lod(2);
  for (let i = 0; i < 2; i++) k.box(hx + 3 + i * 1.3, 0, hz + span(r, -0.6, 0.6), 1, 0.46, 0.5, "#d6b85a", { yaw: span(r, -0.6, 0.6) });
  for (let i = 0; i < 6; i++) k.box(X(-19.5) + (i % 2) * 0.55, Math.floor(i / 2) * 0.2, Z(7.5) + span(r, -0.08, 0.08), 0.5, 0.2, 0.85, i % 3 ? "#e6e2d2" : "#c9d2dc", { yaw: span(r, -0.15, 0.15) });
  // the flatbed, and a floodlight on a pole
  k.lod(1);
  k.place(X(14.5), 0, Z(9), span(r, -0.25, 0.25) + (r() < 0.5 ? Math.PI : 0), () => flatbed(k, pick(r, ["#e9e6dc", "#3f6b8c", "#c9a53a"]), kind === 0 ? 4 : Math.floor(r() * 7)));
  tube(k, [X(1), 0, Z(1.5)], [X(1), 5.5, Z(1.5)], 0.1, POST);
  k.box(X(1), 5.4, Z(1.5), 0.6, 0.22, 0.4, "#fff0c8", { night: 1 });
}

// ---- pylons, pipes --------------------------------------------------------------------------------------------------

/** where a pylon's cross-arms are: height and half-length */
function arms(H: number): [number, number][] { return [[H * 0.62, H * 0.17], [H * 0.75, H * 0.21], [H * 0.88, H * 0.15]]; }

/** A high-voltage steel lattice pylon, `height` m tall, its cross-arms along x (so the line runs along z). */
export function pylon(k: Kit, height: number): void {
  const H = height, b = H * 0.09, t = 0.35, col = "#9ba1a4", hwAt = (y: number) => b + (t - b) * (y / H);
  k.lod(0);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    tube(k, [x * b, 0, z * b], [x * t, H, z * t], 0.3, col);
    k.solid(x * (b - 0.1), z * (b - 0.1), 0.7, 0.7, 0, 3);
  }
  for (const [y, half] of arms(H)) k.beam(-half, y, 0, half, y, 0, 0.3, col);
  k.lod(1);
  const levels = [0, 0.3, 0.6].map(f => f * H);
  for (let i = 0; i < 2; i++) {
    const y0 = levels[i]!, y1 = levels[i + 1]!, a = hwAt(y0), c = hwAt(y1);
    for (const s of [-1, 1]) {
      tube(k, [-a, y0, s * a], [c, y1, s * c], 0.12, col); tube(k, [a, y0, s * a], [-c, y1, s * c], 0.12, col);
      tube(k, [s * a, y0, -a], [s * c, y1, c], 0.12, col); tube(k, [s * a, y0, a], [s * c, y1, -c], 0.12, col);
    }
  }
  for (const y of [H * 0.3, H * 0.6]) { const a = hwAt(y); for (const s of [-1, 1]) { tube(k, [-a, y, s * a], [a, y, s * a], 0.12, col); tube(k, [s * a, y, -a], [s * a, y, a], 0.12, col); } }
  for (const [y, half] of arms(H)) for (const s of [-1, 1]) {
    tube(k, [s * half, y, 0], [s * hwAt(y + H * 0.07), y + H * 0.07, 0], 0.1, col);
    tube(k, [s * half, y, 0], [s * half, y - H * 0.06, 0], 0.22, "#7d8f88");
  }
}

/**
 * A power line along x: `n` pylons `length / n` apart (the first half a spacing in from −length/2,
 * so lengths laid end to end carry on evenly) with six sagging conductors and an earth wire from
 * end to end.
 */
export function powerLine(k: Kit, length: number, n: number, height: number): void {
  const H = height, step = length / n, sag = Math.min(step * 0.035, H * 0.22);
  for (let i = 0; i < n; i++) k.place(-length / 2 + step * (i + 0.5), 0, 0, Math.PI / 2, () => pylon(k, H));
  k.lod(1);
  const wires: [number, number, number][] = [[H, 0, 0.09]];
  for (const [y, half] of arms(H)) for (const s of [-1, 1]) wires.push([y - H * 0.06, s * half, 0.12]);
  for (let i = -1; i < n; i++) {
    const xa = -length / 2 + step * (i + 0.5), xb = xa + step, from = i < 0 ? 0.5 : 0, to = i === n - 1 ? 0.5 : 1;
    for (const [y, z, thick] of wires) cable(k, [xa, y, z], [xb, y, z], sag, from > 0 || to < 1 ? 3 : 5, thick, "#4a4d50", from, to);
  }
}

const PIPE_COLOURS = ["#b9bec2", "#9a4a3c", "#c2b59a", "#b9bec2", "#8d857a"] as const;

/**
 * A surface oil pipeline corridor along x: 2–4 pipes on concrete sleepers with expansion loops.
 * The bundle (how many, how thick, what colour) comes from ⌊seed / 100⌋, so pieces laid end to end
 * with seeds in the same hundred join up; the seed itself decides the rest: a road crossing at the
 * middle where the pipes dip under a gravel ramp (seed divisible by 3), a valve station with a
 * walkway over the pipes (odd seeds).
 */
export function pipeline(k: Kit, length: number, seed: number): void {
  const rb = rng(Math.floor(seed / 100) * 31 + 7), r = rng(seed), hl = length / 2, np = 2 + Math.floor(rb() * 3), gap = 1.5;
  const pipes = Array.from({ length: np }, (_, i) => { const rad = pick(rb, [0.25, 0.3, 0.38, 0.45]); return { z: (i - (np - 1) / 2) * gap, rad, y: 0.4 + rad, col: pick(rb, PIPE_COLOURS) }; });
  const zs = ((np - 1) / 2) * gap + 0.45, top = 0.4 + 2 * Math.max(...pipes.map(p => p.rad));
  const side = r() < 0.5 ? -1 : 1, crossing = length >= 60 && seed % 3 === 0, station = length >= 100 && seed % 2 === 1;
  const loops: number[] = [];
  if (crossing) for (let x = 60; x < hl - 15; x += 120) loops.push(-x, x);
  else { loops.push(0); for (let x = 120; x < hl - 15; x += 120) loops.push(-x, x); }
  if (length < 40) loops.length = 0;
  const reach = (i: number) => 4 + 1.5 * (side < 0 ? np - 1 - i : i), aMax = 4 + 1.5 * (np - 1), far = 7;
  // the straight runs, pipe by pipe
  pipes.forEach((p, i) => {
    const cuts: [number, number][] = loops.map(x => [x - reach(i), x + reach(i)]);
    if (crossing) cuts.push([-11, 11]);
    cuts.sort((a, b) => a[0] - b[0]);
    let x = -hl;
    k.lod(0);
    for (const [a, b] of [...cuts, [hl, hl] as [number, number]]) { if (a > x) cylX(k, x, p.y, p.z, p.rad, a - x, p.col, { seg: 6, caps: false, gloss: p.col === "#b9bec2" ? 0.3 : 0 }); x = b; }
    // the loops: out to one side, along, and back
    for (const xc of loops) {
      const a = reach(i), zf = p.z + side * far, zlo = Math.min(p.z, zf) - p.rad;
      for (const s of [-1, 1]) k.cyl(xc + s * a, p.y, zlo, p.rad, far + 2 * p.rad, p.col, { axis: "z", seg: 6 });
      cylX(k, xc - a - p.rad, p.y, zf, p.rad, 2 * a + 2 * p.rad, p.col, { seg: 6 });
    }
    if (crossing) for (const s of [-1, 1]) tube(k, [s * 11, p.y, p.z], [s * 6.4, -0.4, p.z], p.rad * 2, p.col, 6);
  });
  // sleepers, and what you bump into
  k.lod(1);
  const zones: [number, number][] = loops.map(x => [x - aMax - 0.5, x + aMax + 0.5]);
  if (crossing) zones.push([-11.5, 11.5]);
  zones.sort((a, b) => a[0] - b[0]);
  for (let x = -hl + 4; x < hl; x += 8) if (zones.every(([a, b]) => x < a || x > b)) k.box(x, 0, 0, 0.4, 0.4, zs * 2 + 0.5, CONC);
  let x = -hl;
  for (const [a, b] of [...zones, [hl, hl] as [number, number]]) { if (a > x) k.solid((x + a) / 2, 0, a - x, zs * 2, 0, top); x = b; }
  for (const xc of loops) {
    const za = side * (zs + far), zm = side * (far / 2 + zs / 2);
    for (const s of [-1, 1]) {
      k.box(xc + s * (aMax / 2 + 2), 0, side * far, 0.4, 0.4, zs * 2 + 0.5, CONC);
      k.solid(xc + s * (aMax + 4) / 2, zm, aMax - 4 + 1, far + zs, 0, top);
    }
    k.solid(xc, za - side * zs, aMax * 2 + 1, zs * 2, 0, top);
  }
  // the road crossing: a gravel hump over the dipped pipes
  if (crossing) {
    const bx = 7.5, bz = zs + 6.5, tx = 4.5, tz = zs + 1, h = 0.9, grav = "#b3a584";
    k.lod(0);
    k.quad([-bx, 0, bz], [bx, 0, bz], [tx, h, tz], [-tx, h, tz], grav);
    k.quad([bx, 0, -bz], [-bx, 0, -bz], [-tx, h, -tz], [tx, h, -tz], grav);
    k.quad([bx, 0, bz], [bx, 0, -bz], [tx, h, -tz], [tx, h, tz], grav);
    k.quad([-bx, 0, -bz], [-bx, 0, bz], [-tx, h, tz], [-tx, h, -tz], grav);
    flat(k, 0, h, 0, tx * 2, tz * 2, grav);
    k.lod(1);
    const road = "#a08f6e";
    flat(k, 0, h + 0.04, 0, 6, tz * 2, road);
    k.quad([-3, 0.04, bz], [3, 0.04, bz], [3, h + 0.04, tz], [-3, h + 0.04, tz], road);
    k.quad([3, 0.04, -bz], [-3, 0.04, -bz], [-3, h + 0.04, -tz], [3, h + 0.04, -tz], road);
    k.lod(2);
    for (const sx2 of [-1, 1]) for (const s of [-1, 1]) { tube(k, [sx2 * 4.2, h, s * tz], [sx2 * 4.2, h + 0.5, s * tz], 0.12, "#e9e6dc", 4); tube(k, [sx2 * 4.2, h + 0.5, s * tz], [sx2 * 4.2, h + 1, s * tz], 0.12, "#b3261e", 4); }
    k.solid(0, 0, 10, tz * 2, 0, h);
    for (const s of [-1, 1]) { k.solid(0, s * (tz + 0.92), 10, 1.84, 0, 0.6); k.solid(0, s * (tz + 2.75), 10, 1.84, 0, 0.3); }
  }
  // the valve station and the walkway over the pipes
  if (station) {
    const xv = side * 30, xs = xv + side * 5.5, yd = top + 0.4;
    k.lod(1);
    flat(k, xv, 0.05, 0, 5, zs * 2 + 2.4, CONC);
    for (const p of pipes) {
      const vc = pick(r, ["#b3423a", "#c9a53a"]);
      k.lod(1);
      k.box(xv, p.y - p.rad * 1.25, p.z, 0.7, p.rad * 2.5, p.rad * 2.5, vc);
      tube(k, [xv, p.y + p.rad, p.z], [xv, p.y + p.rad + 0.85, p.z], 0.1, STEEL, 4);
      k.lod(2);
      for (const s of [-1, 1]) cylX(k, xv + s * 0.47 - 0.06, p.y, p.z, p.rad * 1.5, 0.12, STEEL, { seg: 6 });
      cone(k, xv, p.y + p.rad + 0.85, p.z, 0.34, 0, "#b3261e", 6, { both: true });
      k.solid(xv, p.z, 0.8, p.rad * 2.5, 0, p.y + p.rad + 0.9);
    }
    k.lod(1);
    k.box(xs, yd - 0.1, 0, 1.2, 0.1, zs * 2 + 0.6, STEEL);
    const run = yd * 1.15, ze = zs + 0.3;
    for (const s of [-1, 1]) prism(k, "x", xs - 0.5, xs + 0.5, [[s * ze, yd], [s * (ze + run), 0], [s * ze, 0], [s * ze, yd - 0.1]], STEEL);
    k.lod(2);
    for (const e of [-0.56, 0.56]) {
      tube(k, [xs + e, yd + 1, -ze], [xs + e, yd + 1, ze], 0.05, "#c9a53a");
      for (const s of [-1, 1]) { tube(k, [xs + e, yd, s * ze], [xs + e, yd + 1, s * ze], 0.05, "#c9a53a"); tube(k, [xs + e, yd + 1, s * ze], [xs + e, 1, s * (ze + run)], 0.05, "#c9a53a"); }
    }
    k.solid(xs, 0, 1.2, ze * 2, yd - 0.1, yd);
    const steps = Math.ceil(yd / 0.3);
    for (const s of [-1, 1]) for (let j = 0; j < steps; j++) k.solid(xs, s * (ze + (run * (j + 0.5)) / steps), 1.2, run / steps, 0, yd * (1 - (j + 0.5) / steps));
    k.lod(1);
    tube(k, [xv - side * 3, 0, zs + 1.4], [xv - side * 3, 1.1, zs + 1.4], 0.07, POST, 4);
    k.sign(xv - side * 3, 1.1, zs + 1.4, 1.2, 0.6, KEEP_OUT, { double: true });
  }
}

// ---- the oil field ---------------------------------------------------------------------------------------------------

/** The swept ground inside a plant; lamp pools are drawn in it so they only show after dark. */
const YARD = "#c6ba9a";
const WELLS = ["BG-112", "BG-247", "MG-071", "RA-305"] as const;

/**
 * A fenced oil wellhead: the valve stack (Christmas tree) on its pad with a flowline running out
 * to +x, inside 12 × 12 m of chain-link with a gate on +z, a warning plate and the well's number.
 */
export function wellhead(k: Kit, seed: number): void {
  const r = rng(seed), red = "#b3423a", yel = "#c9a53a", grey = "#8d9498";
  k.lod(0);
  tube(k, [0, 0, 0], [0, 2.7, 0], 0.4, grey, 4);
  k.lod(1);
  flat(k, 0, 0.05, 0, 3.4, 3.4, CONC);
  k.cyl(0, 0, 0, 0.36, 0.7, grey, { seg: 8, caps: false });
  k.cyl(0, 0.7, 0, 0.5, 0.14, grey, { seg: 6 });
  k.box(0, 0.84, 0, 0.62, 0.55, 0.62, red);
  k.box(0, 1.5, 0, 0.56, 0.5, 0.56, red);
  k.box(0, 2.1, 0, 0.5, 0.46, 0.5, grey);
  cylX(k, -1.3, 2.33, 0, 0.17, 2.6, grey, { seg: 6 });
  for (const s of [-1, 1]) k.box(s * 0.78, 2.1, 0, 0.36, 0.46, 0.42, yel);
  const fl = pick(r, ["#b9bec2", "#9a4a3c", "#c2b59a"]);
  tube(k, [1.3, 2.33, 0], [1.3, 0.45, 0], 0.3, fl, 6);
  tube(k, [1.15, 0.45, 0], [7.5, 0.45, 0], 0.3, fl, 6);
  k.lod(2);
  for (const y of [1.1, 1.75]) cone(k, 0, y, 0.5, 0.3, 0, red, 6, { both: true });
  for (const s of [-1, 1]) cone(k, s * 0.78, 2.72, 0, 0.26, 0, "#b3261e", 6);
  for (const s of [-1, 1]) tube(k, [s * 0.78, 2.5, 0], [s * 0.78, 2.72, 0], 0.06, grey);
  tube(k, [0, 2.56, 0], [0, 3.05, 0], 0.12, grey, 4);
  k.box(3.6, 0, 0, 0.4, 0.3, 0.6, CONC);
  k.solid(0, 0, 2.8, 0.8, 0, 2.7);
  // the fence, its gate ajar
  const e = 6;
  for (const run of ring(-e, e, -e, e, 0, 3)) { chainLink(k, run[0], run[1], run[2], run[3], 2.2, 4); runSolid(k, run, 2.2); }
  k.lod(1);
  tube(k, [-1.5, 0.1, e], [-1.5, 2.1, e], 0.08, POST, 4);
  tube(k, [-1.5, 2.1, e], [1.2, 2.1, e + 0.7], 0.06, POST);
  tube(k, [-1.5, 0.15, e], [1.2, 0.15, e + 0.7], 0.06, POST);
  tube(k, [1.2, 0.15, e + 0.7], [1.2, 2.1, e + 0.7], 0.06, POST);
  k.solid(-0.2, e + 0.35, 2.8, 0.3, 0, 2.1, -0.25);
  k.sign(-3.6, 1, e + 0.06, 1.2, 0.6, KEEP_OUT);
  k.sign(3.6, 1, e + 0.06, 0.9, 0.6, { ar: "بئر", en: WELLS[((seed % 4) + 4) % 4]!, style: "shop", bg: "#f4f1e8", fg: "#1c2733" }, { night: 0 });
}

/** A nodding-donkey beam pump, stopped at an angle the seed picks; its horse head and the well at +z. */
export function pumpjack(k: Kit, seed: number): void {
  const r = rng(seed * 11 + 2), [col, acc] = pick(r, [["#4d5b4a", "#c9a53a"], ["#3a3b3e", "#c9a53a"], ["#b5633a", "#3a3b3e"], ["#566a7a", "#c9a53a"]] as const);
  const a = span(r, -0.28, 0.28), py = 5.4, pz = -0.5, cs = Math.cos(a), sn = Math.sin(a);
  const on = (t: number, up = 0): V3 => [0, py - sn * t + cs * up, pz + cs * t + sn * up];
  const F = on(4.2), B = on(-3.4);
  k.lod(0);
  k.beam(B[0], B[1], B[2], F[0], F[1], F[2], 0.36, col, { tall: 0.6 });
  const head = ([[0, 0.55], [0.7, 0.95], [1, 0], [0.75, -1.25], [0, -0.55]] as const).map(([t, u]): [number, number] => { const p = on(4.2 + t, u); return [p[2], p[1]]; });
  prism(k, "x", -0.22, 0.22, head, acc);
  for (const s of [-1, 1]) tube(k, [s * 0.95, 0.3, 0.9], [s * 0.3, py - 0.3, pz], 0.24, col, 4);
  k.lod(1);
  for (const s of [-1, 1]) tube(k, [s * 0.95, 0.3, -2], [s * 0.3, py - 0.3, pz], 0.2, col, 4);
  k.box(0, py - 0.35, pz, 0.9, 0.3, 0.5, DARK);
  k.box(0, 0, -1.6, 2, 0.3, 9.4, "#5a5f63");
  // the crank, its counterweights, the pitman arms up to the beam's tail
  const cy = 2.5, cz = -3.9, ph = span(r, 0, 6.28), pin: V3 = [0, cy + Math.sin(ph) * 1.1, cz + Math.cos(ph) * 1.1];
  k.box(0, 0.3, cz, 1.1, 2.7, 1.4, col);
  cylX(k, -0.85, cy, cz, 0.13, 1.7, DARK, { seg: 6, caps: false });
  for (const s of [-1, 1]) {
    k.beam(s * 0.78, cy - Math.sin(ph) * 0.3, cz - Math.cos(ph) * 0.3, s * 0.78, cy + Math.sin(ph) * 1.7, cz + Math.cos(ph) * 1.7, 0.2, col, { tall: 0.5 });
    k.beam(s * 0.92, cy + Math.sin(ph) * 1.0, cz + Math.cos(ph) * 1.0, s * 0.92, cy + Math.sin(ph) * 1.9, cz + Math.cos(ph) * 1.9, 0.18, acc, { tall: 0.95 });
    tube(k, [s * 1.08, pin[1], pin[2]], [s * 1.08, B[1], B[2] + 0.25], 0.13, col, 4);
  }
  k.beam(-1.1, B[1], B[2] + 0.25, 1.1, B[1], B[2] + 0.25, 0.2, col);
  k.box(0, 0.3, -5.9, 0.8, 0.8, 1, "#3f6b4f");
  k.box(-0.62, 0.5, -4.9, 0.14, 1.3, 2.3, acc);
  // the bridle and rod down to the well
  const wz = on(5.2 - 0.02, 0)[2] + 0.02, hy = on(5.2, -1.25)[1];
  tube(k, [0, hy, wz], [0, 1.3, wz], 0.05, "#c9ccce");
  k.cyl(0, 0, wz, 0.2, 1.1, STEEL, { seg: 6, caps: false });
  k.box(0, 1.05, wz, 0.4, 0.3, 0.4, "#b3423a");
  tube(k, [0.2, 0.9, wz], [3.2, 0.3, wz], 0.16, "#b9bec2", 4);
  k.lod(2);
  for (const s of [-1, 1]) for (const z of [-2.6, -5.2]) tube(k, [s * 1.5, 0.3, z], [s * 1.5, 1.4, z], 0.06, "#c9a53a");
  for (const s of [-1, 1]) for (const y of [0.85, 1.4]) tube(k, [s * 1.5, y, -2.6], [s * 1.5, y, -5.2], 0.05, "#c9a53a");
  for (const x of [-0.2, 0.2]) tube(k, [x, 0.3, 1.05], [x * 0.4, py - 0.4, pz + 0.25], 0.04, STEEL);
  k.solid(0, -1.6, 2.2, 9.4, 0, 2.2);
  k.solid(0, wz, 0.6, 0.6, 0, 1.3);
}

/** A flare: `lean` draws the thrifty version used inside a bigger plant; `guys` is how far out its stays are pegged. */
function flareAt(k: Kit, H: number, lean: boolean, guys: number): void {
  const steel = "#9aa0a4";
  k.lod(0);
  if (lean) tube(k, [0, 0, 0], [0, H, 0], 0.8, steel);
  else {
    k.cyl(0, 0, 0, 0.55, H, steel, { seg: 6, caps: false, top: 0.4 });
    k.cyl(0, H, 0, 0.6, 1.6, "#3a3632", { seg: 6, caps: false });
  }
  // the flame, leaning with the wind
  const y = H + (lean ? 0 : 1.4), n = lean ? 4 : 6;
  flame(k, 0, y, 0, 2.1, 5.6, 1.6, "#ff6a14", n);
  flame(k, 0.5, y + 0.6, 0.2, 1.45, 7.4, 2.6, "#ff9a22", lean ? 4 : 5);
  flame(k, 0.3, y + 0.3, -0.25, 0.85, 8.6, 2.2, "#ffd45a", lean ? 4 : 5);
  if (!lean) flame(k, 1.5, y + 1.2, -0.4, 0.9, 4.4, 3.2, "#ff5a14", 4);
  k.lod(1);
  if (lean) k.cyl(0, H - 1.6, 0, 0.6, 1.6, "#3a3632", { seg: 6, caps: false });
  k.box(0, 0, 0, 3, 0.4, 3, CONC);
  for (let i = 0; i < 3; i++) {
    const an = (i / 3) * Math.PI * 2 + 0.4, c = Math.cos(an) * guys, s = Math.sin(an) * guys;
    tube(k, [0, H * 0.55, 0], [c, 0, s], 0.08, "#5a5f63");
    tube(k, [0, H * 0.86, 0], [c, 0, s], 0.08, "#5a5f63");
    k.lod(2);
    k.box(c, 0, s, 0.9, 0.5, 0.9, CONC);
    k.lod(1);
  }
  // the knock-out drum at its foot
  cylX(k, 2.4, 1.5, -3, 0.9, 4, steel, { seg: 6 });
  for (const x of [3.2, 5.6]) k.box(x, 0, -3, 0.4, 0.75, 1.5, CONC);
  tube(k, [2.4, 1.5, -3], [0.3, 1.5, -0.3], 0.3, steel, 4);
  k.lod(2);
  for (const x of [-0.2, 0.2]) tube(k, [x, 0.4, 0.62], [x, H * 0.6, 0.55], 0.04, "#c9a53a");
  cone(k, 0, H * 0.6, 0, 1.3, 0, "#6a7074", 6, { both: true });
  k.solid(0, 0, 1.2, 1.2, 0, H);
  k.solid(4.4, -3, 4, 1.8, 0, 2.4);
}

/** An industrial flare stack, `height` m (40–80), guyed, with a flame at its tip that shows from far off, day and night. */
export function flareStack(k: Kit, height: number): void { flareAt(k, height, false, height * 0.32); }

/** A big storage tank with a stair winding up it: radius, height, sides. */
function oilTank(k: Kit, rad: number, h: number, seg: number, col: Col, r: Rnd): void {
  k.lod(0);
  k.cyl(0, 0, 0, rad, h, col, { seg, caps: false, smooth: true });
  cone(k, 0, h, 0, rad, rad * 0.12, "#c9c6ba", seg);
  // the stair: a strip winding up the shell
  const a0 = r() * 6.28, turn = h / rad, n = 7, out = rad + 0.95, inn = rad + 0.03;
  for (let i = 0; i < n; i++) {
    const a = a0 + (turn * i) / n, b = a0 + (turn * (i + 1)) / n, ya = (h * i) / n, yb = (h * (i + 1)) / n;
    k.lod(1);
    k.quad([Math.cos(a) * inn, ya, Math.sin(a) * inn], [Math.cos(a) * out, ya, Math.sin(a) * out], [Math.cos(b) * out, yb, Math.sin(b) * out], [Math.cos(b) * inn, yb, Math.sin(b) * inn], "#7d8286", { both: true });
    k.lod(2);
    tube(k, [Math.cos(a) * out, ya + 1, Math.sin(a) * out], [Math.cos(b) * out, yb + 1, Math.sin(b) * out], 0.05, "#c9a53a");
  }
  const at = a0 + turn;
  k.lod(1);
  k.box(Math.cos(at) * (rad - 0.6), h, Math.sin(at) * (rad - 0.6), 1.6, 0.12, 1.6, "#7d8286", { yaw: -at });
  tube(k, [Math.cos(at) * (rad - 0.2), h, Math.sin(at) * (rad - 0.2)], [Math.cos(at) * (rad - 0.2), h + 2.4, Math.sin(at) * (rad - 0.2)], 0.1, POST);
  k.box(Math.cos(at) * (rad - 0.2), h + 2.3, Math.sin(at) * (rad - 0.2), 0.6, 0.25, 0.6, "#fff0c8", { night: 1 });
  // the band round the top, and the pipe out at the foot
  k.cyl(0, h - 0.9, 0, rad + 0.06, 0.5, "#8a9aa3", { seg, caps: false, smooth: true });
  k.lod(2);
  k.box(Math.cos(a0 + 2) * (rad + 0.5), 0.2, Math.sin(a0 + 2) * (rad + 0.5), 1.2, 0.8, 0.8, "#b3423a", { yaw: -(a0 + 2) });
  k.solid(0, 0, rad * 1.6, rad * 1.6, 0, h);
  k.solid(0, 0, rad * 1.6, rad * 1.6, 0, h, Math.PI / 4);
}

/** A horizontal separator vessel on saddles, along x. */
function vessel(k: Kit, len: number, rad: number, col: Col): void {
  k.lod(1);
  cylX(k, -len / 2, rad + 1, 0, rad, len, col, { seg: 8 });
  for (const s of [-1, 1]) k.box(s * len * 0.3, 0, 0, 0.6, 1.2, rad * 1.7, CONC);
  tube(k, [-len * 0.25, rad * 2 + 0.9, 0], [-len * 0.25, rad * 2 + 2.2, 0], 0.3, STEEL, 4);
  tube(k, [-len * 0.25, rad * 2 + 2.1, 0], [len * 0.3, rad * 2 + 2.1, 0], 0.26, STEEL, 4);
  tube(k, [len * 0.3, rad * 2 + 2.1, 0], [len * 0.3, rad * 2 + 0.9, 0], 0.3, STEEL, 4);
  k.lod(2);
  cone(k, 0, rad * 2 + 1, 0, 0.5, 0.25, STEEL, 6);
  for (const x of [-0.2, 0.2]) tube(k, [len * 0.42 + x, 0, rad + 0.1], [len * 0.42 + x, rad * 2 + 1, rad * 0.5], 0.04, "#c9a53a");
  k.solid(0, 0, len, rad * 2, 0, rad * 2 + 1);
}

/**
 * An oil gathering centre: a bunded farm of 3–6 big tanks, separator vessels, a pipe rack, pumps,
 * a control building by the gate, lamps on poles round the fence and one or two flares.
 */
export function gatheringCentre(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), sx = w / 160, sz = d / 110, X = (x: number) => x * sx, Z = (z: number) => z * sz, sc = Math.min(sx, sz);
  const hw = w / 2 - 1.5, hd = d / 2 - 1.5, gx = X(32), nt = 3 + Math.floor(r() * 4), nf = nt === 6 ? 1 : 1 + Math.floor(r() * 2);
  k.lod(1);
  flat(k, 0, 0.04, 0, hw * 2, hd * 2, YARD);
  flat(k, gx, 0.07, hd - Z(20), 7, Z(40), "#8d8a80");
  flat(k, X(20), 0.07, Z(15), X(88), 7, "#8d8a80");
  // the fence, the gate, the lamps
  const runs = ring(-hw, hw, -hd, hd, gx, 8);
  for (const run of runs) {
    chainLink(k, run[0], run[1], run[2], run[3], 2.6, 6);
    runSolid(k, run, 2.6);
    const [ax, az, bx, bz] = run, len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 30)), ix = Math.sign(-(ax + bx)) * (az === bz ? 0 : 1.2), iz = Math.sign(-(az + bz)) * (az === bz ? 1.2 : 0);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, lx = ax + (bx - ax) * t + ix, lz = az + (bz - az) * t + iz;
      k.lod(1);
      tube(k, [lx, 0, lz], [lx, 9, lz], 0.16, POST);
      k.box(lx + ix * 0.6, 8.9, lz + iz * 0.6, 0.8, 0.25, 0.8, "#fff0c8", { night: 1 });
      cone(k, lx + ix * 4.4, 0.09, lz + iz * 4.4, 5.2, 0, YARD, 8, { night: 0.22 });
    }
  }
  k.lod(1);
  for (const s of [-1, 1]) tube(k, [gx + s * 4, 0, hd], [gx + s * 4, 3, hd], 0.2, POST, 4);
  k.box(gx + 6.5, 0, hd - 3, 3, 2.7, 3, "#e3dccb");
  face(k, gx + 6.5, 1.1, hd - 1.44, 1.6, 0.9, "#cfe6ff", { night: 0.6, gloss: 0.6 });
  k.solid(gx + 6.5, hd - 3, 3, 3, 0, 2.7);
  k.sign(gx - 9, 1.4, hd + 0.1, 5, 1.25, { ar: pick(r, ["مركز تجميع رقم ٧", "مركز تجميع رقم ١٢", "مركز تجميع رقم ١٩"]), en: "Oil Gathering Centre", style: "shop", bg: "#f4f1e8", fg: "#1d5a3a" }, { night: 0.4 });
  k.sign(gx + 12, 1.2, hd + 0.1, 1.2, 0.6, KEEP_OUT);
  // the tank farm inside its earth bund
  const cols = Math.ceil(nt / 2), rad = (nt <= 3 ? 13 : nt === 4 ? 11.5 : 10) * sc, seg = nt <= 3 ? 12 : nt === 4 ? 10 : 8;
  const fx0 = -hw + 5, fx1 = X(-3), fz0 = -hd + 5, fz1 = hd - Z(14), tcol = pick(r, ["#e3dfd2", "#d6d2c4", "#cfd3d2"]);
  for (let i = 0; i < cols * 2; i++) {
    const c = Math.floor(i / 2), row = i % 2, tx = fx0 + ((fx1 - fx0) * (c + 0.5)) / cols, tz = row ? Z(16) : Z(-27);
    if (i < nt) k.place(tx, 0, tz, 0, () => oilTank(k, rad * span(r, 0.9, 1), span(r, 11, 14.5), seg, tcol, r));
    else for (const s of [-1, 1]) k.place(tx + s * 5, 0, tz, 0, () => { k.lod(1); k.cyl(0, 0, 0, 3, 6, "#cfd3d2", { seg: 8 }); k.solid(0, 0, 5, 5, 0, 6); });
  }
  k.lod(1);
  const bund = "#bfae86";
  for (const [ax, az, bx, bz] of [[fx0, fz0, fx1, fz0], [fx0, fz1, fx1, fz1], [fx0, fz0, fx0, fz1], [fx1, fz0, fx1, fz1]] as const) {
    const along = az === bz, px = along ? 0 : 1.6, pz = along ? 1.6 : 0;
    k.quad([ax - px, 0, az + pz], [bx - px, 0, bz + pz], [bx, 1.1, bz], [ax, 1.1, az], bund, { both: true });
    k.quad([bx + px, 0, bz - pz], [ax + px, 0, az - pz], [ax, 1.1, az], [bx, 1.1, bz], bund, { both: true });
    for (const [wd, h] of [[3.2, 0.35], [2, 0.7], [0.9, 1.1]] as const) k.solid((ax + bx) / 2, (az + bz) / 2, Math.abs(bx - ax) + wd, Math.abs(bz - az) + wd, 0, h);
  }
  // separators, pumps, the pipe rack
  const nv = 3 + Math.floor(r() * 2), vcol = pick(r, ["#b9bec2", "#cfd3d2", "#c2b59a"]);
  for (let i = 0; i < nv; i++) k.place(X(32), 0, Z(-34) + i * 6.2, 0, () => vessel(k, 12, 1.6, vcol));
  const ry = 4.6, rz = Z(-6), rx0 = fx1 - 4, rx1 = X(60), nfr = Math.round((rx1 - rx0) / 7.5);
  k.lod(1);
  for (let i = 0; i <= nfr; i++) {
    const x = rx0 + ((rx1 - rx0) * i) / nfr;
    for (const s of [-1, 1]) tube(k, [x, 0, rz + s * 1.8], [x, ry, rz + s * 1.8], 0.2, POST);
    tube(k, [x, ry, rz - 2.1], [x, ry, rz + 2.1], 0.2, POST);
    if (i % 2 === 0) k.box(x, ry - 0.5, rz + 2.3, 0.5, 0.2, 0.7, "#fff0c8", { night: 1 });
  }
  for (const [dz, col, th] of [[-1.5, "#b9bec2", 0.4], [-0.7, "#9a4a3c", 0.3], [0.2, "#b9bec2", 0.5], [1.2, "#c2b59a", 0.36]] as const) tube(k, [rx0, ry + th / 2 + 0.1, rz + dz], [rx1, ry + th / 2 + 0.1, rz + dz], th, col, 4);
  tube(k, [X(24), ry + 0.3, rz], [X(24), ry + 0.3, Z(-34) + nv * 6.2 - 4], 0.36, "#b9bec2", 4);
  tube(k, [X(24), ry + 0.3, Z(-34) + nv * 6.2 - 4], [X(24), 2, Z(-34) + nv * 6.2 - 4], 0.36, "#b9bec2", 4);
  k.lod(2);
  for (let i = 0; i < 4; i++) k.place(X(10) + i * 5, 0, rz + 6, 0, () => {
    k.box(0, 0, 0, 2.6, 0.25, 1.1, CONC);
    cylX(k, -1.1, 0.65, 0, 0.36, 1.1, "#3f6b8c", { seg: 6 });
    k.box(0.6, 0.25, 0, 0.8, 0.8, 0.8, "#5a5f63");
    tube(k, [0.6, 1, 0], [0.6, 1.2, -6], 0.2, "#b9bec2", 4);
  });
  // the control building
  const cx = X(58), cz = Z(33);
  k.lod(0);
  block(k, cx, 0, cz, 22, 4.4, 9, "#e3dccb");
  k.solid(cx, cz, 22, 9, 0, 4.4);
  k.lod(1);
  for (let i = 0; i < 6; i++) k.quad([cx - 9 + i * 3.4 + 1.1, 1.2, cz - 4.56], [cx - 9 + i * 3.4 - 1.1, 1.2, cz - 4.56], [cx - 9 + i * 3.4 - 1.1, 2.6, cz - 4.56], [cx - 9 + i * 3.4 + 1.1, 2.6, cz - 4.56], "#cfe6ff", { night: r() < 0.7 ? 0.6 : 0, gloss: 0.6 });
  for (let i = 0; i < 6; i++) face(k, cx - 9 + i * 3.4, 1.2, cz + 4.56, 2.2, 1.4, "#cfe6ff", { night: r() < 0.5 ? 0.6 : 0, gloss: 0.6 });
  k.quad([cx + 10.4, 0, cz - 4.56], [cx + 9.2, 0, cz - 4.56], [cx + 9.2, 2.2, cz - 4.56], [cx + 10.4, 2.2, cz - 4.56], "#5a6f86");
  k.lod(2);
  for (let i = 0; i < 4; i++) k.box(cx - 7 + i * 4.6, 4.4, cz + 1.5, 1.4, 0.9, 1.1, "#d9d6cc");
  k.lod(1);
  k.place(cx - 6, 0, cz - 9, Math.PI / 2 + span(r, -0.1, 0.1), () => pickup(k, "#e9e6dc"));
  k.place(cx + 1, 0, cz - 9, Math.PI / 2 + span(r, -0.1, 0.1), () => suv(k, "#eceae2"));
  // the flares, far from the tanks
  k.place(hw - 14, 0, -hd + 14, 0, () => flareAt(k, span(r, 48, 62), true, 11));
  if (nf > 1) k.place(hw - 15, 0, Z(4), 0, () => flareAt(k, span(r, 40, 50), true, 11));
}

// ---- the chalets ---------------------------------------------------------------------------------------------------

/** A jet-ski on its trailer, nose to +z. */
function jetSki(k: Kit, col: Col): void {
  k.lod(1);
  prism(k, "x", -0.5, 0.5, [[-1.4, 0.55], [1.2, 0.55], [1.6, 0.95], [0.5, 1.2], [-1.4, 0.95]], "#f1efe8");
  k.box(0, 0.95, -0.5, 0.5, 0.3, 1.5, col);
  cylX(k, -0.75, 0.28, -0.4, 0.28, 1.5, TYRE, { seg: 6 });
  k.lod(2);
  tube(k, [0, 1.2, 0.4], [0, 1.45, 0.25], 0.07, DARK);
  tube(k, [-0.4, 1.45, 0.25], [0.4, 1.45, 0.25], 0.05, DARK);
  tube(k, [0, 0.45, -1.3], [0, 0.45, 2.4], 0.1, STEEL, 4);
  k.solid(0, 0, 1.2, 3.2, 0, 1.3);
}

/** A small open boat on its trailer, bow to +z. */
function boat(k: Kit, stripe: Col): void {
  const hull = "#f1efe8", ring5: P2[] = [[-1, 1.45], [-0.8, 0.85], [0, 0.6], [0.8, 0.85], [1, 1.45]];
  k.lod(1);
  prism(k, "z", -2.6, 1.3, ring5, hull);
  const bow: V3 = [0, 1.5, 3.1];
  for (let i = 0; i < 4; i++) { const p = ring5[i]!, q = ring5[i + 1]!; k.tri([p[0], p[1], 1.3], bow, [q[0], q[1], 1.3], hull); }
  k.tri([1, 1.45, 1.3], bow, [-1, 1.45, 1.3], hull);
  flat(k, 0, 1.47, -0.65, 1.7, 3.7, stripe);
  k.box(0, 1.45, -0.3, 0.8, 0.6, 0.7, hull);
  k.box(0, 1.2, -2.85, 0.4, 0.9, 0.5, "#2c2c2e");
  cylX(k, -0.95, 0.32, -1, 0.32, 1.9, TYRE, { seg: 6 });
  k.lod(2);
  face(k, 0, 2.05, -0.02, 0.8, 0.4, "#9ab8c4", { both: true, gloss: 0.7 });
  tube(k, [0, 0.5, -2.4], [0, 0.5, 4.2], 0.12, STEEL, 4);
  k.solid(0, 0.2, 2, 5.8, 0, 2);
}

/** A parasol with a lounger either side. */
function parasol(k: Kit, col: Col, loungers: number): void {
  k.lod(1);
  cone(k, 0, 2, 0, 1.5, 0.5, col, 8, { both: true });
  k.lod(2);
  tube(k, [0, 0, 0], [0, 2.45, 0], 0.06, "#e9e6dc");
  for (let i = 0; i < loungers; i++) {
    const x = i ? 1.1 : -1.1;
    k.box(x, 0.2, 0.2, 0.65, 0.1, 1.5, "#f1efe8");
    k.quad([x - 0.32, 0.3, -0.5], [x + 0.32, 0.3, -0.5], [x + 0.32, 0.8, -1], [x - 0.32, 0.8, -1], "#f1efe8", { both: true });
  }
}

/**
 * A beach chalet (shaleyh) on the southern coast, road on +z and the sea on −z: a walled plot with a
 * flat-roofed beach house and its shaded terrace, open sand down to the water and a wooden dock on
 * posts running 14 m out past the lot's sea edge. Four kinds by seed % 4: a low wide house with a
 * boat, a two-storey one with a balcony and jet-skis, one with a roof terrace and a T-head dock,
 * one with a diwaniya wing and an awning.
 */
export function chalet(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), v = ((seed % 4) + 4) % 4, hw = w / 2, hd = d / 2, side = r() < 0.5 ? -1 : 1;
  const [wall, trim] = ([["#e6dcc4", "#4f8f9a"], ["#f4f0e6", "#3f6b9c"], ["#e3d2b0", "#c98a63"], ["#f1ece0", "#6a8a6a"]] as const)[v]!;
  const zs = -d * 0.12, wallH = 2.4;
  // the plot's wall: road side and both flanks, open to the sea
  k.lod(0);
  block(k, 0, 0, hd - 0.12, w, wallH, 0.24, wall);
  for (const s of [-1, 1]) block(k, s * (hw - 0.12), 0, (hd + zs) / 2, 0.24, wallH, hd - zs, wall);
  k.solid(0, hd - 0.12, w, 0.3, 0, wallH);
  for (const s of [-1, 1]) k.solid(s * (hw - 0.12), (hd + zs) / 2, 0.3, hd - zs, 0, wallH);
  flat(k, 0, 0.04, (zs - hd) / 2 - 2, w, zs + hd + 4, "#e9dcb8");
  // the house
  const storeys = v === 0 || v === 3 ? 1 : 2, F = 3.5, vw = Math.min(w - 6.5, 15), vd = 9.5, vx = side * (hw - 2.2 - vw / 2) * 0.35, vz = hd - 5 - vd / 2;
  const upD = v === 2 ? vd * 0.6 : vd, upZ = vz + (vd - upD) / 2, zt = vz - vd / 2, terr = 4.2;
  block(k, vx, 0, vz, vw, F, vd, wall);
  if (storeys === 2) block(k, vx, F, upZ, vw, F - 0.2, upD, wall);
  k.solid(vx, vz, vw, vd, 0, F);
  if (storeys === 2) k.solid(vx, upZ, vw, upD, F, F * 2 - 0.2);
  const top = storeys * F - (storeys === 2 ? 0.2 : 0);
  // the terrace facing the sea, and what shades it
  if (v !== 3) { block(k, vx, 3.05, zt - terr / 2, vw, 0.2, terr, v === 2 ? trim : wall); k.solid(vx, zt - terr / 2, vw, terr, 3.05, 3.25); }
  else {
    k.lod(1);
    for (let i = 0; i < 4; i++) k.quad([vx - vw / 2 + (vw * i) / 4, 2.4, zt - terr], [vx - vw / 2 + (vw * (i + 1)) / 4, 2.4, zt - terr], [vx - vw / 2 + (vw * (i + 1)) / 4, 3.1, zt], [vx - vw / 2 + (vw * i) / 4, 3.1, zt], i % 2 ? "#f1efe8" : trim, { both: true });
  }
  k.lod(1);
  flat(k, vx, 0.08, zt - terr / 2, vw, terr, "#cdb89a");
  for (let i = 0; i < 4; i++) tube(k, [vx - vw / 2 + 0.2 + ((vw - 0.4) * i) / 3, 0, zt - terr + 0.2], [vx - vw / 2 + 0.2 + ((vw - 0.4) * i) / 3, v === 3 ? 2.4 : 3.05, zt - terr + 0.2], v === 3 ? 0.08 : 0.24, v === 3 ? "#e9e6dc" : wall, 4);
  // glass to the sea, small windows to the road, the trim band
  const back = (x: number, y: number, ww: number, hh: number, z: number, col: Col, o?: Shape) => k.quad([x + ww / 2, y, z], [x - ww / 2, y, z], [x - ww / 2, y + hh, z], [x + ww / 2, y + hh, z], col, o);
  for (let i = 0; i < 3; i++) back(vx - vw / 3 + (vw * i) / 3, 0.1, vw / 3 - 1.2, 2.4, zt - 0.06, "#7fb4c9", { night: r() < 0.6 ? 0.6 : 0, gloss: 0.8 });
  if (storeys === 2) {
    const uz = upZ - upD / 2;
    for (let i = 0; i < 3; i++) back(vx - vw / 3 + (vw * i) / 3, F + 0.4, vw / 3 - 1.6, 1.9, uz - 0.06, "#7fb4c9", { night: r() < 0.5 ? 0.6 : 0, gloss: 0.8 });
    if (v === 1) { back(vx, 3.25, vw, 0.9, zt - terr + 0.1, "#9ab8c4", { gloss: 0.8 }); face(k, vx, 3.25, zt - terr + 0.08, vw, 0.9, "#9ab8c4", { gloss: 0.8 }); }
    if (v === 2) for (let i = 0; i < 5; i++) tube(k, [vx - vw / 2 + 0.3 + ((vw - 0.6) * i) / 4, F + 2.6, uz], [vx - vw / 2 + 0.3 + ((vw - 0.6) * i) / 4, F + 2.6, zt - 0.3], 0.14, "#8a6a48", 4);
    if (v === 2) for (const s of [-1, 1]) tube(k, [vx + s * (vw / 2 - 0.3), F, zt - 0.3], [vx + s * (vw / 2 - 0.3), F + 2.6, zt - 0.3], 0.14, "#8a6a48", 4);
  }
  for (let j = 0; j < storeys; j++) for (let i = 0; i < 3; i++) face(k, vx - vw / 3 + (vw * i) / 3 + 0.6, j * F + 1.3, vz + vd / 2 + 0.06, 1.1, 1.1, "#7fa6b8", { night: r() < 0.35 ? 0.55 : 0, gloss: 0.6 });
  face(k, vx - vw / 2 + 1.2, 0, vz + vd / 2 + 0.06, 1.1, 2.2, "#6a4a34");
  face(k, vx, top - 0.4, vz + vd / 2 + 0.05, vw + 0.1, 0.4, trim);
  back(vx, top - 0.4, vw + 0.1, 0.4, (storeys === 2 ? upZ - upD / 2 : zt) - 0.05, trim);
  // the gate in the road wall, lamps on its posts
  const gx = -side * (hw - 4.2);
  face(k, gx, 0, hd + 0.06, 4.4, 2.15, pick(r, ["#6a5038", "#4a5f58", "#5a5f63", "#7a5a3c"]));
  face(k, -gx * 0.2, 0, hd + 0.06, 1, 2.1, trim);
  for (const s of [-1, 1]) k.box(gx + s * 2.5, 0, hd - 0.12, 0.5, 2.8, 0.5, wall);
  k.lod(2);
  for (const s of [-1, 1]) k.box(gx + s * 2.5, 2.8, hd - 0.12, 0.26, 0.26, 0.26, "#ffe2a8", { night: 1 });
  // on the roof: a tank, coolers, a dish
  k.lod(1);
  k.cyl(vx + side * (vw / 2 - 1.6), top, vz + 2.6, 0.8, 1.4, "#f1efe8", { seg: 6 });
  k.lod(2);
  for (let i = 0; i < 2; i++) k.box(vx - side * (1 + i * 1.6), top, vz + 3, 1, 0.7, 0.8, "#d9d6cc");
  tube(k, [vx - side * (vw / 2 - 1), top, vz - 1], [vx - side * (vw / 2 - 1), top + 0.8, vz - 1], 0.06, POST);
  cone(k, vx - side * (vw / 2 - 1), top + 0.8, vz - 1, 0.5, 0.18, "#d9d6cc", 6, { both: true });
  // the diwaniya wing of the fourth kind
  if (v === 3) {
    const ax = -side * (hw - 3.2), az = zt - 2.2;
    k.lod(1);
    k.box(ax, 0, az, 5, 3, 6, wall);
    k.quad([ax + side * 2.56, 0.9, az + 2], [ax + side * 2.56, 0.9, az - 2], [ax + side * 2.56, 2.2, az - 2], [ax + side * 2.56, 2.2, az + 2], "#7fb4c9", { night: 0.6, gloss: 0.8, both: true });
    k.solid(ax, az, 5, 6, 0, 3);
  }
  // in the yard: the car, the toys
  k.lod(1);
  k.place(gx, 0, hd - 4.2, span(r, -0.15, 0.15), () => suv(k, pick(r, ["#eceae2", "#3a3b3e", "#b8a988"])));
  const toyX = side * (hw - 2.4), toyZ = zs + 3;
  if (v === 0 || v === 3) k.place(toyX, 0, toyZ + 2.5, Math.PI + span(r, -0.2, 0.2), () => boat(k, trim));
  if (v === 1 || v === 2) k.place(toyX, 0, toyZ + 1, Math.PI + span(r, -0.3, 0.3), () => jetSki(k, pick(r, ["#c8102e", "#f2c62a", "#1d6fb8"])));
  if (v === 1) k.place(toyX - side * 2.2, 0, toyZ + 1.4, Math.PI + span(r, -0.3, 0.3), () => jetSki(k, pick(r, ["#2f8f4e", "#1d6fb8", "#f28c28"])));
  if (v === 0 || v === 2) k.place(-toyX, 0, toyZ, span(r, -0.3, 0.3), () => jetSki(k, pick(r, ["#c8102e", "#f28c28", "#1d6fb8"])));
  // a kayak on the sand
  k.place(-side * span(r, 2, hw - 3), 0, zs - span(r, 2, 5), span(r, 0, 3), () => {
    const kc = pick(r, ["#f28c28", "#f2c62a", "#c8102e", "#7ab648"]), e: V3[] = [[-0.34, 0.2, 0], [0, 0.36, 0], [0.34, 0.2, 0], [0, 0.02, 0]];
    for (let i = 0; i < 4; i++) { const p = e[i]!, q = e[(i + 1) % 4]!; k.tri(p, [0, 0.22, 2.1], q, kc); k.tri(q, [0, 0.22, -2.1], p, kc); }
  });
  // parasols and loungers down the beach, a low wall or palms at the edge of the terrace
  const np = 2 + Math.floor(r() * 2);
  for (let i = 0; i < np; i++) k.place(-hw + 3 + ((w - 6) * (i + 0.5)) / np + span(r, -1, 1), 0, -hd + span(r, 3.5, 7), span(r, -0.4, 0.4), () => parasol(k, pick(r, ["#f1efe8", trim, "#e2b84a", "#c8553a"]), 1 + Math.floor(r() * 2)));
  for (let i = 0; i < 2; i++) palm(k, r, (i ? 1 : -1) * (hw - 1.6), zs - 1.5 - i * 2, span(r, 5, 7.5), false, "fan");
  // the dock
  const dx = side * span(r, 0, hw - 4), dz0 = -hd + 3.5, dz1 = -hd - 14, deck = "#8a6a48";
  k.lod(0);
  block(k, dx, 0.75, (dz0 + dz1) / 2, 1.8, 0.18, dz0 - dz1, deck);
  k.solid(dx, (dz0 + dz1) / 2, 1.8, dz0 - dz1, 0.75, 0.93);
  k.lod(1);
  if (v === 2) { k.box(dx, 0.75, dz1 + 1.3, 5.4, 0.18, 2.6, deck); k.solid(dx, dz1 + 1.3, 5.4, 2.6, 0.75, 0.93); }
  for (let z = dz0 - 1; z > dz1; z -= 3.3) for (const s of [-1, 1]) tube(k, [dx + s * 0.8, -2.6, z], [dx + s * 0.8, 1.15, z], 0.17, "#6f5438", 4);
  k.quad([dx - 0.9, 0, dz0 + 1.6], [dx + 0.9, 0, dz0 + 1.6], [dx + 0.9, 0.93, dz0], [dx - 0.9, 0.93, dz0], deck, { both: true });
  for (let j = 0; j < 3; j++) k.solid(dx, dz0 + 0.27 + j * 0.53, 1.8, 0.53, 0, 0.75 - j * 0.26);
  k.lod(2);
  for (const s of [-1, 1]) tube(k, [dx + s * 0.3, -1.5, dz1 - 0.08], [dx + s * 0.3, 1.6, dz1 - 0.08], 0.05, STEEL);
  for (let j = 0; j < 3; j++) tube(k, [dx - 0.3, -0.6 + j * 0.5, dz1 - 0.08], [dx + 0.3, -0.6 + j * 0.5, dz1 - 0.08], 0.04, STEEL);
  k.box(dx + 0.55, 0.93, dz1 + 3, 0.4, 0.45, 1.4, "#a8845c");
}

export const CATALOG: Record<string, (k: Kit) => void> = {
  camp: k => camp(k, 50, 40, 0),
  camp2: k => camp(k, 50, 40, 1),
  camp3: k => camp(k, 50, 40, 5),
  farm: k => farm(k, 120, 90, 1),
  ezba: k => ezba(k, 45, 35, 0),
  ezba2: k => ezba(k, 45, 35, 1),
  ezba3: k => ezba(k, 45, 35, 2),
  camel: k => camel(k, 1),
  camels: k => { for (let i = 0; i < 6; i++) k.place(i * 2.2 - 5.5, 0, 0, 0, () => camel(k, i + 2)); },
  sheep: k => { for (let i = 0; i < 5; i++) k.place(i * 1 - 2, 0, 0, 0, () => sheep(k, i)); },
  pylon: k => pylon(k, 40),
  powerLine: k => powerLine(k, 330, 3, 34),
  pipeline: k => pipeline(k, 160, 503),
  pipeline2: k => pipeline(k, 160, 504),
  pipeline3: k => pipeline(k, 160, 241),
  wellhead: k => wellhead(k, 1),
  pumpjack: k => pumpjack(k, 3),
  gatheringCentre: k => gatheringCentre(k, 160, 110, 2),
  gatheringCentre2: k => gatheringCentre(k, 160, 110, 5),
  flareStack: k => flareStack(k, 55),
  chalet1: k => chalet(k, 22, 40, 0),
  chalet2: k => chalet(k, 22, 40, 1),
  chalet3: k => chalet(k, 22, 40, 2),
  chalet4: k => chalet(k, 22, 40, 3),
  scrub: k => { for (let i = 0; i < 6; i++) k.place(i * 1.6 - 4, 0, 0, 0, () => scrub(k, i)); },
  rocks: k => { for (let i = 0; i < 4; i++) k.place(i * 3.4 - 5, 0, 0, 0, () => rocks(k, i)); },
  bedouinTent: k => bedouinTent(k),
  gasCylinders: k => { for (let i = 0; i < 3; i++) k.place(i * 0.4, 0, 0, 0, () => gasCylinder(k)); },
  tyres: k => tyres(k),
  quadBike: k => quadBike(k, "#c8102e"),
  buggy: k => buggy(k, "#f28c28"),
  waterTanker: k => waterTanker(k),
};
