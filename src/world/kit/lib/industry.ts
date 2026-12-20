import { Kit, rng, type Col, type Shape } from "../Kit";

/**
 * Kuwait's industrial zones (Shuwaikh, Al-Rai): garage rows, tyre shops, wholesale sheds, lumber
 * yards, dusty empty lots, building sites, and the heavy equipment that stands around them.
 * Lots are centred on the origin with the street on +z.
 */

type V3 = [number, number, number];
type P2 = readonly [number, number];
type Lod = 0 | 1 | 2;
type Rnd = () => number;

const TYRE = "#2a2a2d", STEEL = "#8d9498", GLASS = "#27323a", CONC = "#b9b2a4", TIN = "#aab0b4", DARK = "#35363a";
const YELLOW = "#d2aa42", ORANGE = "#c98848";

const pick = <T>(r: Rnd, a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
const span = (r: Rnd, a: number, b: number): number => a + (b - a) * r();
const atLeast = (lo: Lod, l: Lod): Lod => (l > lo ? l : lo);
/** A colour made darker (f < 1) or lighter (f > 1). */
const shade = (hex: string, f: number): string => "#" + [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * f))).toString(16).padStart(2, "0")).join("");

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
function cone(k: Kit, x: number, y: number, z: number, r: number, h: number, col: Col, n = 6, o?: Shape): void {
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    k.tri([x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], [x, y + h, z], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], col, o);
  }
}

/** A heap of sand or rubble, uneven: centre x, z; radius, height. */
function heap(k: Kit, r: Rnd, x: number, z: number, rad: number, h: number, col: Col, n = 7): void {
  const ax = x + span(r, -0.25, 0.25) * rad, az = z + span(r, -0.25, 0.25) * rad;
  const ring = Array.from({ length: n }, (_, i): V3 => { const a = (i / n) * Math.PI * 2, q = rad * span(r, 0.72, 1.1); return [x + Math.cos(a) * q, 0, z + Math.sin(a) * q]; });
  for (let i = 0; i < n; i++) k.tri(ring[i]!, [ax, h, az], ring[(i + 1) % n]!, col);
}

/** A dry weed. */
function weed(k: Kit, r: Rnd, x: number, z: number): void {
  const h = span(r, 0.3, 0.7), col = pick(r, ["#9a9a6a", "#8a8f62", "#b0a878"]), t = r() * 3;
  for (const a of [t, t + 1.1, t + 2.2]) {
    const c = Math.cos(a) * h * 0.6, s = Math.sin(a) * h * 0.6;
    k.tri([x - c, 0, z - s], [x + c, 0, z + s], [x + s * 0.4, h, z - c * 0.4], col, { both: true });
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

/** A wheel standing across x: centre x, axle height (its radius), z; how wide. */
function wheel(k: Kit, x: number, z: number, r: number, wide: number, seg = 8, hub?: Col): void {
  cylX(k, x - wide / 2, r, z, r, wide, TYRE, { seg });
  if (!hub) return;
  if (x > 0) cylX(k, x + wide / 2, r, z, r * 0.58, 0.06, hub, { seg: 6, top: 0, caps: false });
  else cylX(k, x - wide / 2 - 0.06, r, z, 0, 0.06, hub, { seg: 6, top: r * 0.58, caps: false });
}

/** A stack of `n` tyres lying flat. */
function tyreStack(k: Kit, x: number, z: number, n: number, col: Col = TYRE): void {
  k.cyl(x, 0, z, 0.33, n * 0.22, col, { seg: 8 });
  cone(k, x, n * 0.22 + 0.012, z, 0.17, 0, "#4b4640", 6);
}

/** A chain-link fence run between two points: posts, rails and strands; `lean` tips its top over sideways (m). */
function chainLink(k: Kit, x0: number, z0: number, x1: number, z1: number, h: number, lean = 0): void {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 3));
  const px = (-(z1 - z0) / L) * lean, pz = ((x1 - x0) / L) * lean, col = "#959b9f";
  k.lod(1);
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    tube(k, [x, 0, z], [x + px, h, z + pz], 0.07, col);
  }
  for (const f of [1, 0.03]) tube(k, [x0 + px * f, h * f, z0 + pz * f], [x1 + px * f, h * f, z1 + pz * f], 0.05, col);
  k.lod(2);
  for (const f of [0.25, 0.5, 0.75]) tube(k, [x0 + px * f, h * f, z0 + pz * f], [x1 + px * f, h * f, z1 + pz * f], 0.03, col);
}

/** A plain car, nose to +z, about 4.4 m long; without `wheels` it is a shell sitting on the ground. */
function car(k: Kit, col: Col, wheels = true, glass: Col = GLASS): void {
  const y = wheels ? 0.28 : 0;
  k.box(0, y, 0, 1.72, 0.6, 4.4, col);
  prism(k, "x", -0.8, 0.8, [[-1.6, y + 0.6], [0.9, y + 0.6], [0.35, y + 1.15], [-1.2, y + 1.15]], glass);
  flat(k, 0, y + 1.17, -0.42, 1.62, 1.6, col);
  if (wheels) for (const z of [-1.35, 1.35]) cylX(k, -0.88, 0.31, z, 0.31, 1.76, TYRE, { seg: 6 });
}

/** A goods pallet with its load: 0 shrink-wrapped, 1 cartons, 2 sacks, 3 drums. */
function pallet(k: Kit, x: number, y: number, z: number, kind: number, h: number, yaw = 0): void {
  k.place(x, y, z, yaw, () => {
    k.box(0, 0, 0, 1.2, 0.14, 1, "#a98a5c");
    if (kind === 3) { for (const [dx, dz] of [[-0.3, -0.24], [0.3, -0.24], [-0.3, 0.24], [0.3, 0.24]] as const) k.cyl(dx, 0.14, dz, 0.27, 0.86, "#3f6b8c", { seg: 6 }); return; }
    const col = ["#dfe7ec", "#b8935f", "#e9e4d4"][kind] ?? "#dfe7ec";
    k.box(0, 0.14, 0, 1.12, h, 0.94, col, kind === 0 ? { gloss: 0.35 } : undefined);
  });
}

/**
 * A lorry's cab, chassis and wheels, nose to +z with the back of the cab at z = 0 and the
 * chassis running `len` behind it; the load deck is at y = 1.05.
 */
function lorry(k: Kit, col: Col, len: number, lo: Lod, seg: number): void {
  k.lod(lo);
  prism(k, "x", -1.2, 1.2, [[0, 0.85], [2.1, 0.85], [2.1, 1.9], [1.75, 2.85], [0, 2.85]], col);
  k.lod(atLeast(lo, 1));
  k.box(0, 0.7, -len / 2 + 0.1, 0.95, 0.35, len + 0.2, DARK);
  k.quad([-1.05, 1.98, 2.09], [1.05, 1.98, 2.09], [1.05, 2.75, 1.81], [-1.05, 2.75, 1.81], GLASS, { gloss: 0.7 });
  k.quad([1.21, 1.95, 1.6], [1.21, 1.95, 0.5], [1.21, 2.7, 0.5], [1.21, 2.7, 1.5], GLASS, { gloss: 0.7 });
  k.quad([-1.21, 1.95, 0.5], [-1.21, 1.95, 1.6], [-1.21, 2.7, 1.5], [-1.21, 2.7, 0.5], GLASS, { gloss: 0.7 });
  const hub = seg >= 8 ? "#c9c4b8" : undefined;
  for (const x of [-1.04, 1.04]) wheel(k, x, 1.3, 0.5, 0.32, seg, hub);
  for (const z of [-len + 1.05, -len + 2.25]) for (const x of [-0.92, 0.92]) wheel(k, x, z, 0.5, 0.56, seg, hub);
  k.lod(2);
  k.box(0, 0.45, 2.14, 2.4, 0.36, 0.16, DARK);
  for (const x of [-0.85, 0.85]) face(k, x, 0.9, 2.115, 0.34, 0.2, "#f3ecd2", { night: 0.15 });
}

// ---- equipment --------------------------------------------------------------------------------------

function forkliftAt(k: Kit, lo: Lod, load: 0 | 1 | 2 = 0): void {
  const col = "#d39a2a", up = load ? 1.3 : 0.1;
  k.lod(lo);
  k.box(0, 0.25, -0.45, 1.15, 0.9, 1.6, col);
  for (const x of [-0.4, 0.4]) tube(k, [x, 0.1, 0.52], [x, 2.35, 0.52], 0.14, DARK, 4);
  k.lod(atLeast(lo, 1));
  k.box(0, 0.3, -1.3, 1.15, 0.8, 0.3, "#3a3b3e");
  k.box(0, up + 0.1, 0.63, 1, 0.5, 0.06, DARK);
  for (const x of [-0.3, 0.3]) k.box(x, up, 1.2, 0.12, 0.05, 1.1, DARK);
  for (const [x, z] of [[-0.5, 0.3], [0.5, 0.3], [-0.5, -1.05], [0.5, -1.05]] as const) tube(k, [x, 1.15, z], [x, 2.15, z * 0.85 - 0.05], 0.06, DARK);
  flat(k, 0, 2.16, -0.36, 1.1, 1.3, DARK, { both: true });
  for (const x of [-0.5, 0.5]) { wheel(k, x, 0.4, 0.33, 0.26, 6); wheel(k, x, -0.95, 0.27, 0.22, 6); }
  if (load === 1) pallet(k, 0, up + 0.05, 1.25, 0, 0.9);
  if (load === 2) k.box(0, up + 0.05, 1.2, 3.6, 0.5, 1, "#c9a36b");
  k.lod(2);
  k.box(0, 1.15, -0.55, 0.5, 0.12, 0.5, "#2c2c2e");
  k.box(0, 1.2, -0.85, 0.5, 0.5, 0.1, "#2c2c2e");
  k.solid(0, 0, 1.2, 2.6, 0, 2.2);
}

/** A forklift truck (2.6 m long, mast to 2.4 m), forks to +z. */
export function forklift(k: Kit): void { forkliftAt(k, 0); }

/** A tracked excavator (yellow or orange, dusty): the seed turns its house and bends its arm. */
export function excavator(k: Kit, seed: number): void {
  const r = rng(seed), col = pick(r, [YELLOW, "#cf9d2c", ORANGE, "#d8ae3c"]);
  const turn = span(r, -1.1, 1.1), reach = span(r, 0, 1);
  k.lod(1);
  for (const x of [-1.15, 1.15]) prism(k, "x", x - 0.28, x + 0.28, [[-1.95, 0.2], [-1.6, 0], [1.6, 0], [1.95, 0.2], [1.95, 0.6], [1.6, 0.8], [-1.6, 0.8], [-1.95, 0.6]], DARK);
  k.box(0, 0.4, 0, 1.9, 0.5, 2.2, "#3a3b3e");
  k.place(0, 0.95, 0, turn, () => {
    const p0: V3 = [0.35, 1.0, 1.2], knee: V3 = [0.35, 4.2 - reach * 0.6, 3.3 + reach * 0.3], tip: V3 = [0.35, 3.9 - reach * 1.5, 5.7 + reach * 0.5];
    const hand: V3 = [0.35, 0.05, tip[2] + 0.9 + reach * 0.9];
    k.lod(0);
    k.box(0, 0, -0.55, 2.6, 1.15, 3.5, col);
    tube(k, p0, knee, 0.5, col, 4);
    tube(k, knee, tip, 0.46, col, 4);
    k.lod(1);
    k.box(0, 0.05, -2.45, 2.6, 0.95, 0.5, "#3a3b3e");
    k.box(-0.78, 1.15, 0.45, 1, 1.4, 1.5, col);
    face(k, -0.78, 1.35, 1.21, 0.86, 1.1, GLASS, { gloss: 0.7 });
    k.quad([-1.29, 1.5, -0.2], [-1.29, 1.5, 1.1], [-1.29, 2.45, 1.1], [-1.29, 2.45, -0.2], GLASS, { gloss: 0.7 });
    k.quad([-0.27, 1.5, 1.1], [-0.27, 1.5, -0.2], [-0.27, 2.45, -0.2], [-0.27, 2.45, 1.1], GLASS, { gloss: 0.7 });
    k.beam(tip[0], tip[1], tip[2], hand[0], hand[1], hand[2], 0.34, col);
    const bz = hand[2], by = hand[1];
    prism(k, "x", -0.25, 0.95, [[bz + 0.2, by + 0.35], [bz - 0.75, by + 0.3], [bz - 1.05, by - 0.3], [bz - 0.5, by - 0.7], [bz + 0.25, by - 0.35]], "#4a4b4e");
    k.lod(2);
    tube(k, [0.35, 1.3, 2.0], [0.35, knee[1] - 0.9, knee[2] - 0.9], 0.16, STEEL, 4);
    tube(k, [0.35, knee[1] + 0.34, knee[2] + 0.5], [0.35, tip[1] + 0.36, tip[2] - 0.3], 0.14, STEEL, 4);
    tube(k, [0.6, 1.15, -1.6], [0.6, 1.9, -1.6], 0.12, DARK, 4);
    k.box(0.5, 1.15, -0.9, 1.3, 0.25, 1.6, "#3a3b3e");
    k.solid(0, hand[2] - 0.4, 1.3, 1.3, -0.95, 0.3);
  });
  k.solid(0, 0, 3, 4, 0, 2.2);
}

/** A wheel loader with its bucket carried low or raised (by seed), nose to +z. */
export function wheelLoader(k: Kit, seed: number): void {
  const r = rng(seed), col = pick(r, [YELLOW, "#cf9d2c", ORANGE]);
  const steer = span(r, -0.32, 0.32), lift = r() < 0.4 ? span(r, 1.4, 2.6) : span(r, 0, 0.3);
  k.lod(0);
  k.box(0, 0.75, -1.85, 2.2, 1.35, 2.5, col);
  k.box(0, 1.5, -0.3, 1.7, 1.75, 1.5, col);
  k.lod(1);
  face(k, 0, 2.1, 0.46, 1.5, 1.05, GLASS, { gloss: 0.7 });
  k.quad([0.86, 2.1, 0.35], [0.86, 2.1, -0.95], [0.86, 3.15, -0.95], [0.86, 3.15, 0.35], GLASS, { gloss: 0.7 });
  k.quad([-0.86, 2.1, -0.95], [-0.86, 2.1, 0.35], [-0.86, 3.15, 0.35], [-0.86, 3.15, -0.95], GLASS, { gloss: 0.7 });
  k.quad([0.75, 2.1, -1.06], [-0.75, 2.1, -1.06], [-0.75, 3.15, -1.06], [0.75, 3.15, -1.06], GLASS, { gloss: 0.7 });
  k.quad([0.9, 0.95, -3.11], [-0.9, 0.95, -3.11], [-0.9, 1.9, -3.11], [0.9, 1.9, -3.11], "#3a3b3e");
  for (const x of [-1.12, 1.12]) wheel(k, x, -1.75, 0.8, 0.62, 8, col);
  k.lod(2);
  tube(k, [0.7, 2.1, -2.3], [0.7, 2.9, -2.3], 0.12, DARK, 4);
  for (const x of [-1.12, 1.12]) k.box(x, 1.62, -1.75, 0.66, 0.08, 1.7, col);
  k.place(0, 0, 0.55, steer, () => {
    k.lod(1);
    k.box(0, 0.7, 1.0, 1.5, 1, 1.9, col);
    for (const x of [-1.12, 1.12]) wheel(k, x, 1.2, 0.8, 0.62, 8, col);
    const ey = 0.55 + lift, ez = 3.0 - lift * 0.25;
    for (const x of [-0.6, 0.6]) k.beam(x, 1.65, 0.7, x, ey, ez, 0.16, col, { tall: 0.32 });
    prism(k, "x", -1.4, 1.4, [[ez - 0.1, ey + 0.75], [ez - 0.3, ey - 0.35], [ez + 1.15, ey - 0.4], [ez + 0.5, ey + 0.3]], "#4a4b4e");
    k.lod(2);
    tube(k, [0, 1.5, 1.2], [0, ey + 0.6, ez - 0.25], 0.14, STEEL, 4);
    k.solid(0, ez + 0.4, 2.8, 1.5, Math.max(0, ey - 0.4), ey + 0.8);
  });
  k.solid(0, -0.5, 2.6, 5.4, 0, 3.2);
}

/** A tower crane: `jib` its reach, `lean` leaves half the mast legs for closer up, `fine` 0 … 1 how much lacing. */
function craneAt(k: Kit, height: number, jib: number, lean: boolean, fine: number): void {
  const H = height, col = "#d8aa28", m = 0.9, back = jib * 0.32;
  const legs: [number, number][] = [[-m, -m], [m, m], [m, -m], [-m, m]];
  k.lod(0);
  legs.forEach(([x, z], i) => { if (lean && i > 1) k.lod(1); tube(k, [x, 0, z], [x, H, z], 0.16, col); });
  k.lod(0);
  tube(k, [-back, H + 1, -0.6], [jib, H + 1, -0.6], 0.2, col);
  k.lod(1);
  tube(k, [-back, H + 1, 0.6], [jib, H + 1, 0.6], 0.2, col);
  tube(k, [1.2, H + 2.3, 0], [jib, H + 2.3, 0], 0.18, col);
  const secs = Math.max(4, Math.round((H / 6) * (0.6 + fine * 0.4)));
  for (let i = 0; i < secs; i++) {
    const y0 = (i / secs) * H, y1 = ((i + 1) / secs) * H, f = i % 2 ? 1 : -1;
    tube(k, [-m * f, y0, m], [m * f, y1, m], 0.09, col);
    tube(k, [m * f, y0, -m], [-m * f, y1, -m], 0.09, col);
    tube(k, [m, y0, m * f], [m, y1, -m * f], 0.09, col);
    tube(k, [-m, y0, -m * f], [-m, y1, m * f], 0.09, col);
  }
  const bays = Math.max(3, Math.round((jib / 6.5) * (0.6 + fine * 0.4)));
  for (let i = 0; i < bays; i++) {
    const x0 = 1.2 + ((jib - 1.2) * i) / bays, x1 = 1.2 + ((jib - 1.2) * (i + 1)) / bays, xm = (x0 + x1) / 2;
    for (const z of [-0.6, 0.6]) { tube(k, [x0, H + 1, z], [xm, H + 2.3, 0], 0.07, col); tube(k, [xm, H + 2.3, 0], [x1, H + 1, z], 0.07, col); }
  }
  // the cat head, its ties, the cab and the ballast
  for (const z of [-0.6, 0.6]) { tube(k, [-0.9, H + 1, z], [0, H + 7, 0], 0.16, col); tube(k, [0.9, H + 1, z], [0, H + 7, 0], 0.16, col); }
  tube(k, [0, H + 7, 0], [jib * 0.62, H + 2.3, 0], 0.07, DARK);
  tube(k, [0, H + 7, 0], [-back + 0.6, H + 1.1, 0], 0.07, DARK);
  flat(k, -back / 2, H + 1.1, 0, back, 1.3, "#a79d6c", { both: true });
  k.box(-back + 1.3, H + 1.1, 0, 2.2, 1.6, 1.3, "#a8a195");
  k.box(1.1, H - 1.3, 1.25, 1.3, 2, 1.3, "#e6e2d6");
  face(k, 1.1, H - 0.7, 1.91, 1.1, 1.1, GLASS, { gloss: 0.7 });
  k.box(0, H - 0.3, 0, 2.2, 1.3, 2.2, col);
  k.box(0, 0, 0, 4.2, 0.9, 4.2, "#a8a195");
  const tx = jib * span(rng(Math.round(H * 7 + jib)), 0.35, 0.85), drop = H * 0.45;
  k.box(tx, H + 0.6, 0, 1.2, 0.3, 1, DARK);
  tube(k, [tx, H + 0.6, 0], [tx, H - drop, 0], 0.05, DARK);
  k.lod(2);
  k.box(tx, H - drop - 0.7, 0, 0.5, 0.7, 0.3, "#c8a02a");
  tube(k, [m + 0.12, 0.9, 0.3], [m + 0.12, H - 1, 0.3], 0.3, STEEL, 3);
  k.solid(0, 0, 4.2, 4.2, 0, 0.9);
  k.solid(0, 0, 1.9, 1.9, 0.9, H);
}

/** A tower crane with its jib along +x: mast `height` m to the jib, the jib about as long as it is tall. */
export function towerCrane(k: Kit, height: number): void {
  craneAt(k, height, Math.max(24, Math.min(55, height * 0.95)), false, 1);
}

/** A three-axle tipper lorry, nose to +z: some seeds are loaded with sand, some have the body raised. */
export function dumpTruck(k: Kit, seed: number): void {
  const r = rng(seed), cab = pick(r, ["#e9e6dc", YELLOW, ORANGE, "#e9e6dc"]), body = pick(r, [ORANGE, "#cf9d2c", "#8f9498", "#b5633a"]);
  const raised = r() < 0.3, a = raised ? 0.62 : 0, len = 6.6, pz = -len + 0.5, py = 1.15;
  const rot = (z: number, y: number): [number, number] => [pz + (z - pz) * Math.cos(a) - (y - py) * Math.sin(a), py + (z - pz) * Math.sin(a) + (y - py) * Math.cos(a)];
  lorry(k, cab, len, 0, 8);
  k.lod(0);
  prism(k, "x", -1.25, 1.25, [rot(-len - 0.1, 1.15), rot(-0.5, 1.15), rot(-0.2, 2.55), rot(-len - 0.35, 2.55)], body);
  k.lod(1);
  prism(k, "x", -1.25, 1.25, [rot(-0.3, 2.55), rot(1.3, 2.95), rot(1.3, 3.07), rot(-0.3, 2.67)], body);
  const t0 = rot(-len - 0.15, 2.6), t1 = rot(-0.45, 2.6);
  k.quad([-1.1, t0[1], t0[0]], [1.1, t0[1], t0[0]], [1.1, t1[1], t1[0]], [-1.1, t1[1], t1[0]], raised ? "#55504a" : "#d2bb8a", { both: true });
  if (!raised && r() < 0.7) for (const z of [-len + 1.6, -len / 2 - 0.2, -1.9]) cone(k, 0, 2.6, z, 1.05, 0.55, "#d2bb8a", 6);
  k.lod(2);
  if (raised) tube(k, [0, 1.1, -1.4], [0, rot(-1.6, 1.15)[1], rot(-1.6, 1.15)[0]], 0.2, STEEL, 4);
  k.cyl(-1.2, 0.8, -1.3, 0.3, 0.9, "#6c7175", { axis: "z", seg: 6 });
  tube(k, [1.1, 0.9, -0.2], [1.1, 3.1, -0.2], 0.13, DARK, 4);
  for (const z of [-len + 1.2, -len / 2 - 0.3, -1.6]) {
    const p = rot(z, 1.2), q = rot(z, 2.5);
    k.quad([1.27, p[1], p[0] - 0.08], [1.27, p[1], p[0] + 0.08], [1.33, q[1], q[0] + 0.08], [1.33, q[1], q[0] - 0.08], body, { both: true });
    k.quad([-1.27, p[1], p[0] + 0.08], [-1.27, p[1], p[0] - 0.08], [-1.33, q[1], q[0] - 0.08], [-1.33, q[1], q[0] + 0.08], body, { both: true });
  }
  k.solid(0, -len / 2 + 1.05, 2.5, len + 2.2, 0, raised ? 3.4 : 2.9);
}

const BOX_COLOURS = ["#8c4a3a", "#3f6b8c", "#4f7a5c", "#c26a3a", "#8f9498", "#d9d4c6", "#b8a13a", "#7a3a34"] as const;

/** One shipping container's small detail: the door end at +x and the ribs of its +z side. */
function containerDetail(k: Kit, col: string, len: number, y: number, z: number, x: number, wide: number): void {
  k.lod(2);
  for (const dz of [-0.6, -0.15, 0.15, 0.6]) tube(k, [x + len / 2 + 0.07, y + 0.15, z + dz], [x + len / 2 + 0.07, y + 2.45, z + dz], 0.05, STEEL);
  const n = len > 8 ? 9 : 5;
  for (let i = 0; i < n; i++) face(k, x - len / 2 + (len * (i + 0.5)) / n, y + 0.2, z + wide / 2 + 0.03, 0.14, 2.2, shade(col, 0.8));
}

/** A stack of shipping containers, their long side to +z: 1–3 rows, each 1–3 high, in faded colours. */
export function containerStack(k: Kit, seed: number): void {
  const r = rng(seed), len = r() < 0.55 ? 12.19 : 6.06, W = 2.44, Hc = 2.59;
  const rows = 1 + Math.floor(r() * 2.6);
  for (let c = 0; c < rows; c++) {
    const z = (c - (rows - 1) / 2) * (W + 0.25), x = span(r, -0.35, 0.35), high = 1 + Math.floor(r() * (c === 0 ? 2.2 : 3));
    const base = pick(r, BOX_COLOURS);
    k.lod(0);
    k.box(x, 0, z, len, Hc * high, W, base);
    for (let l = 0; l < high; l++) {
      const col = l > 0 ? pick(r, BOX_COLOURS) : base;
      if (l > 0) {
        const y0 = Hc * l, y1 = y0 + Hc, x0 = x - len / 2 - 0.06, x1 = x + len / 2 + 0.06, z0 = z - W / 2 - 0.06, z1 = z + W / 2 + 0.06;
        k.lod(1);
        k.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col);
        k.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col);
        k.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col);
        k.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col);
        if (l === high - 1) flat(k, x, y1 + 0.03, z, len + 0.12, W + 0.12, col);
      }
      if (c === rows - 1) containerDetail(k, col, len, Hc * l, z + (l > 0 ? 0.06 : 0), x + (l > 0 ? 0.06 : 0), W);
    }
    k.solid(x, z, len, W, 0, Hc * high);
  }
}

// ---- garages and shops --------------------------------------------------------------------------------

const GARAGE_SIGNS = [
  { ar: "كراج", en: "Garage", bg: "#b3261e", fg: "#fff6d8" },
  { ar: "ميكانيك وكهرباء", en: "Mechanic & Electric", bg: "#f2d64b", fg: "#1d3f8a" },
  { ar: "تبديل زيوت", en: "Oil Change", bg: "#1d5a8a", fg: "#ffe45c" },
  { ar: "صبغ وحدادة", en: "Paint & Body", bg: "#f4efe2", fg: "#b3261e" },
] as const;
const SHUTTERS = [["#9aa0a4", "#858b8f"], ["#6f8fa6", "#5f7d93"], ["#8a9a7a", "#77866a"], ["#a08a6a", "#8c785b"], ["#9aa0a4", "#858b8f"]] as const;
const CAR_PAINT = ["#e9e6dc", "#c9c4b8", "#8f9498", "#6e2a26", "#2f4a6b", "#b8a988", "#3a3b3e"] as const;

/** A roll-up shutter, ribbed: from y0 up to y1. */
function shutter(k: Kit, x: number, z: number, w: number, y0: number, y1: number, cols: readonly [string, string]): void {
  const n = Math.max(1, Math.round((y1 - y0) / 0.45)), s = (y1 - y0) / n;
  for (let j = 0; j < n; j++) face(k, x, y0 + j * s, z, w, s, cols[j % 2]!);
}

/** Dark oily patches on the ground of a lot: within x0 … x1, z0 … z1. */
function stains(k: Kit, r: Rnd, x0: number, x1: number, z0: number, z1: number, n: number, y = 0.09): void {
  for (let i = 0; i < n; i++) {
    const x = span(r, x0 + 1, x1 - 1), z = span(r, z0 + 0.8, z1 - 0.8), a = span(r, 0.35, 1), b = span(r, 0.3, 0.8);
    k.quad([x - a, y, z + b * span(r, 0.3, 1)], [x + a * span(r, 0.4, 1), y, z + b], [x + a, y, z - b * span(r, 0.3, 1)], [x - a * span(r, 0.4, 1), y, z - b], pick(r, ["#7d776c", "#878175", "#6b665d"]));
  }
}

/** An engine out of a car, on a stand. */
function engineStand(k: Kit): void {
  for (const [x, z] of [[-0.4, -0.3], [0.4, -0.3], [-0.4, 0.3], [0.4, 0.3]] as const) tube(k, [x, 0, z], [x * 0.5, 0.7, z * 0.6], 0.06, "#b3261e");
  k.box(0, 0.68, 0, 0.5, 0.42, 0.72, "#5a5f63");
  k.box(0, 1.1, 0, 0.42, 0.16, 0.66, STEEL);
  k.box(0, 0.8, 0.38, 0.36, 0.3, 0.06, DARK);
}

/** A triangle allowance for a lot's optional clutter: the function it returns says whether `n` more fit, and takes them. */
function allowance(limit: number): (n: number) => boolean {
  let left = limit;
  return n => (n <= left ? ((left -= n), true) : false);
}

/** Cars left waiting along the street edge of a deep apron, some of them stripped of their wheels. */
function waiting(k: Kit, r: Rnd, w: number, d: number, zf: number, most: number, room: (n: number) => boolean): void {
  if (d / 2 - zf < 9) return;
  const n = Math.min(most, Math.floor(w / 13));
  k.lod(1);
  for (let i = 0; i < n; i++) {
    if (r() < 0.25 || !room(100)) continue;
    const x = -w / 2 + (w * (i + 0.5)) / n + span(r, -2, 2), paint = pick(r, CAR_PAINT), whole = r() < 0.7;
    k.place(x, 0, d / 2 - 3 - span(r, 0, 1.6), (r() < 0.5 ? 1 : -1) * Math.PI / 2 + span(r, -0.3, 0.3), () => {
      car(k, paint, whole);
      if (!whole) for (const z of [-1.5, 1.5]) k.box(0, 0, z, 1.5, 0.2, 0.3, CONC);
      k.solid(0, 0, 1.8, 4.4, 0, 1.4);
    });
  }
}

/**
 * A row of garage bays behind an oil-stained apron: shutters up or down, hand-painted boards,
 * tyres, drums and an engine on a stand. The block fills the back of the lot.
 */
export function garage(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed);
  const bw = Math.min(w - 0.6, 58), bd = Math.max(7, Math.min(12, d * 0.58)), zb = -d / 2 + 0.3, zf = zb + bd;
  const H = 4.6, top = 3.6, deep = Math.min(4.8, bd - 3);
  // 3–5 bays on a lot of the usual size; a long lot gets up to 8, more of them shut
  const bays = Math.max(3, Math.min(8, Math.round(bw / 5))), bayW = (bw - 0.8) / bays, shut = bays > 5 ? 0.4 : 0.62;
  const wall = pick(r, ["#d9cfb8", "#cfc6b2", "#d6d0c4", "#c9bea6"]);
  // what the walls, shutters, boards and yard clutter always cost; the rest is shared out as it comes
  const room = allowance(1600 - 280 - bays * (bays > 5 ? 42 : 54));
  waiting(k, r, w, d, zf, bays > 5 ? 2 : 3, room);
  k.lod(0);
  k.box(0, 0, (zb + zf - deep) / 2, bw, H, bd - deep, wall);
  for (const s of [-1, 1]) k.box(s * (bw / 2 - 0.2), 0, zf - deep / 2, 0.4, H, deep, wall);
  k.box(0, top, zf - 0.15, bw - 0.8, H - top, 0.3, wall);
  k.roof(0, H, (zb + zf) / 2 + 0.25, bd + 0.5, 0.5, bw + 0.3, TIN, { lean: 1, yaw: -Math.PI / 2 });
  k.solid(0, (zb + zf - deep) / 2, bw, bd - deep, 0, H + 0.2);
  for (const s of [-1, 1]) k.solid(s * (bw / 2 - 0.2), zf - deep / 2, 0.4, deep, 0, H);
  k.solid(0, zf - deep / 2, bw, deep, top, H + 0.4);
  k.lod(1);
  flat(k, 0, 0.06, (zf + d / 2) / 2, w, d / 2 - zf, "#a8a195");
  flat(k, 0, 0.07, zf - deep / 2, bw - 0.8, deep, "#6b675f");
  face(k, 0, 0, zf - deep + 0.05, bw - 0.8, top, "#4a4743");
  const order = [0, ...[1, 2, 3].sort(() => r() - 0.5)];
  let shutAt = NaN;
  for (let i = 0; i < bays; i++) {
    const bx = -bw / 2 + 0.4 + bayW * (i + 0.5), ow = bayW - 0.3, state = r();
    k.lod(1);
    if (i > 0) { k.box(bx - bayW / 2, 0, zf - deep / 2, 0.3, top, deep, wall); k.solid(bx - bayW / 2, zf - deep / 2, 0.3, deep, 0, top); }
    const cols = pick(r, SHUTTERS), what = r();
    if (state > shut || !room(what < 0.8 ? 126 : 70)) { shutter(k, bx, zf - 0.12, ow, 0, top, cols); k.solid(bx, zf - 0.12, ow, 0.2, 0, top); if (Number.isNaN(shutAt)) shutAt = bx; }
    else {
      if (state > shut - 0.2) shutter(k, bx, zf - 0.12, ow, span(r, 1.9, 2.7), top, cols);
      const cz = zf - deep / 2 - 0.1, paint = pick(r, CAR_PAINT);
      if (what < 0.45) {
        k.place(bx, 1.3, cz, r() < 0.5 ? 0 : Math.PI, () => car(k, paint));
        k.solid(bx, cz, 1.8, 4.4, 1.5, 2.8);
        k.lod(2);
        for (const s of [-1, 1]) { k.box(bx + s * 1.22, 0, cz, 0.22, 2.7, 0.3, "#2f5d8a"); k.box(bx + s * 0.62, 1.42, cz, 1.1, 0.1, 0.14, "#2f5d8a"); }
      } else if (what < 0.8) {
        k.place(bx, 0, cz, 0, () => car(k, paint));
        k.quad([bx - 0.8, 0.9, cz + 0.95], [bx + 0.8, 0.9, cz + 0.95], [bx + 0.8, 1.75, cz + 1.9], [bx - 0.8, 1.75, cz + 1.9], paint, { both: true });
        k.solid(bx, cz, 1.8, 4.4, 0, 1.4);
      } else {
        k.lod(2);
        k.box(bx, 0, zf - deep + 0.45, 2.2, 0.9, 0.7, "#6a5a48");
        k.box(bx + 1.5, 0, zf - deep + 0.4, 0.7, 1.3, 0.5, "#b3261e");
        tyreStack(k, bx - 1.4, zf - deep + 0.6, 3);
      }
    }
    k.lod(1);
    k.sign(bx, top + 0.06, zf + 0.06, 3.6, 0.9, { ...GARAGE_SIGNS[order[i % 4]!]!, style: "shop" }, { night: 0.3 });
    k.lod(2);
    if (bays <= 5) k.box(bx, top - 0.3, zf - 0.2, ow, 0.3, 0.3, "#7d8286");
    if (i > 0 && (bays <= 5 || i % 2)) {
      const px = bx - bayW / 2, kind = r();
      if (kind < 0.4 && room(76)) { tyreStack(k, px, zf + 0.55, 3 + Math.floor(r() * 3)); if (r() < 0.6) tyreStack(k, px + 0.5, zf + 1.1, 2); }
      else if (kind < 0.8 && room(96)) for (let j = 0; j < 2 + Math.floor(r() * 2); j++) k.cyl(px - 0.3 + j * 0.62, 0, zf + 0.5 + (j % 2) * 0.3, 0.29, 0.88, pick(r, ["#2f5d8a", "#8a3a2c", "#3f6b4f", "#5a5f63"]), { seg: 8 });
      if (r() < 0.55 && room(14)) { k.box(px, top + 0.25, zf + 0.3, 0.72, 0.46, 0.5, "#d9d6cc"); face(k, px, top + 0.3, zf + 0.56, 0.6, 0.36, "#8f9498"); }
    }
  }
  k.lod(2);
  stains(k, r, -w / 2, w / 2, zf, d / 2, 7 + Math.floor(w / 12));
  const ex = (r() < 0.5 ? -1 : 1) * (bw / 2 - 1.3);
  k.place(ex, 0, zf + 1.4, span(r, -0.6, 0.6), () => engineStand(k));
  for (let j = 0; j < 3; j++) tyreStack(k, -ex + span(r, -0.6, 0.6), d / 2 - 1 - j * 0.8, 1 + Math.floor(r() * 4));
  if (!Number.isNaN(shutAt) && d / 2 - zf > 5.5 && room(76)) {
    const paint = pick(r, CAR_PAINT), cz = zf + 3;
    k.lod(1);
    k.place(shutAt, 0, cz, span(r, -0.15, 0.15), () => {
      car(k, paint);
      k.quad([-0.8, 0.9, 0.95], [0.8, 0.9, 0.95], [0.8, 1.75, 1.9], [-0.8, 1.75, 1.9], paint, { both: true });
      k.solid(0, 0, 1.8, 4.4, 0, 1.4);
    });
  }
}

/** A steel rack with rows of tyres standing in it, facing +z: 2.6 m wide. */
function tyreRack(k: Kit, tiers: number): void {
  k.lod(1);
  for (let t = 0; t < tiers; t++) cylX(k, -1.2, 0.5 + t * 0.72, 0, 0.32, 2.4, TYRE, { seg: 8 });
  k.lod(2);
  for (const x of [-1.28, 1.28]) for (const z of [-0.3, 0.3]) tube(k, [x, 0, z], [x, tiers * 0.72 + 0.25, z], 0.06, "#6a7074");
  for (let t = 0; t < tiers; t++) tube(k, [-1.28, 0.16 + t * 0.72, 0.3], [1.28, 0.16 + t * 0.72, 0.3], 0.05, "#6a7074");
  k.solid(0, 0, 2.6, 0.7, 0, tiers * 0.72 + 0.2);
}

/**
 * A tyre and puncture shop: open bays under a tin shade, racks and stacks of tyres on the apron,
 * a wheel balancer, a compressor and a totem of painted tyres by the street.
 */
export function tireShop(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed);
  const bw = w - 0.6, bd = Math.max(5, Math.min(10, d * 0.5)), zb = -d / 2 + 0.3, zf = zb + bd, H = 4.2, top = 3.3, deep = 3;
  const wall = pick(r, ["#d9cfb8", "#d6d0c4", "#e3dccb", "#c9bea6"]), office = bw > 11 ? 4 : 0, side = r() < 0.5 ? -1 : 1;
  k.lod(0);
  k.box(0, 0, (zb + zf - deep) / 2, bw, H, bd - deep, wall);
  for (const s of [-1, 1]) k.box(s * (bw / 2 - 0.2), 0, zf - deep / 2, 0.4, H, deep, wall);
  k.box(0, top, zf - 0.15, bw - 0.8, H - top, 0.3, wall);
  k.box(0, H, (zb + zf) / 2 + 0.1, bw + 0.2, 0.18, bd + 0.4, "#c9c2b0");
  k.solid(0, (zb + zf - deep) / 2, bw, bd - deep, 0, H + 0.18);
  for (const s of [-1, 1]) k.solid(s * (bw / 2 - 0.2), zf - deep / 2, 0.4, deep, 0, H);
  k.solid(0, zf - deep / 2, bw, deep, top, H + 0.18);
  k.lod(1);
  flat(k, 0, 0.06, (zf + d / 2) / 2, w, d / 2 - zf, "#a8a195");
  flat(k, 0, 0.07, zf - deep / 2, bw - 0.8, deep, "#6b675f");
  face(k, 0, 0, zf - deep + 0.05, bw - 0.8, top, "#4a4743");
  // the open bays are 13 m at most; on a long lot the rest of the front is a row of shuttered lock-ups
  const ox = side * (bw / 2 - 0.4 - office / 2), openW = Math.min(bw - 0.8 - office, 13), rest = bw - 0.8 - office - openW;
  const open0 = side > 0 ? bw / 2 - 0.4 - office - openW : -bw / 2 + 0.4 + office;
  if (rest > 3) {
    const u0 = side > 0 ? -bw / 2 + 0.4 : open0 + openW, nu = Math.max(1, Math.round(rest / 5.5)), uw = rest / nu, edge = side > 0 ? open0 : open0 + openW;
    k.box(u0 + rest / 2, 0, zf - 0.15, rest, top, 0.3, wall);
    k.box(edge, 0, zf - deep / 2, 0.25, top, deep, wall);
    k.solid(u0 + rest / 2, zf - 0.15, rest, 0.3, 0, top);
    for (let i = 0; i < nu; i++) {
      const ux = u0 + uw * (i + 0.5);
      const cols = pick(r, SHUTTERS);
      for (let j = 0; j < 3; j++) face(k, ux, j * 0.97, zf + 0.06, Math.min(4.2, uw - 1), 0.97, cols[j % 2]!);
      if (i % 2 === 0) k.sign(ux, top + 0.02, zf + 0.06, 3.6, 0.9, { ...GARAGE_SIGNS[(i + 2) % 4]!, style: "shop" }, { night: 0.3 });
    }
  }
  if (office) {
    k.box(ox, 0, zf - 0.15, office, top, 0.3, wall);
    k.box(ox - side * office / 2, 0, zf - deep / 2, 0.25, top, deep, wall);
    k.solid(ox, zf - 0.15, office, 0.3, 0, top);
    face(k, ox - 0.9, 0, zf + 0.06, 1, 2.2, "#7fb4c9", { night: 0.5, gloss: 0.8 });
    face(k, ox + 0.75, 0.9, zf + 0.06, 1.5, 1.3, "#7fb4c9", { night: r() < 0.6 ? 0.5 : 0, gloss: 0.8 });
    k.sign(ox, top + 0.05, zf + 0.06, 2.4, 0.8, { ar: "بنشر", en: "Puncture", style: "shop", bg: "#f4efe2", fg: "#b3261e" }, { night: 0.5 });
  }
  // tyres on shelves at the back of the bays
  for (let t = 0; t < 3; t++) cylX(k, open0 + 0.4, 0.5 + t * 0.85, zf - deep + 0.45, 0.32, openW - 0.8, TYRE, { seg: 8 });
  k.sign(open0 + openW / 2, H + 0.25, zf + 0.1, 6, 1.2, { ar: "إطارات", en: "Tires", style: "shop", bg: "#15171a", fg: "#f2c62a" }, { night: 0.8 });
  // the tin shade over the apron
  const sz = Math.min(zf + 4, d / 2 - 1.2), sx0 = open0 + 0.2, sx1 = open0 + openW - 0.2;
  k.quad([sx0, 3.05, sz], [sx1, 3.05, sz], [sx1, top + 0.15, zf + 0.02], [sx0, top + 0.15, zf + 0.02], TIN, { both: true });
  for (const x of [sx0 + 0.15, (sx0 + sx1) / 2, sx1 - 0.15]) tube(k, [x, 0, sz - 0.1], [x, 3.03, sz - 0.1], 0.09, "#6a7074", 4);
  k.lod(2);
  for (const x of [open0 + openW / 2 - 2.6, open0 + openW / 2 + 2.6]) tube(k, [x, H + 0.18, zf - 0.6], [x, H + 1.2, zf + 0.02], 0.06, "#6a7074");
  stains(k, r, -w / 2, w / 2, zf, d / 2, 4 + Math.floor(w / 12));
  // a car up on a jack with a wheel off
  const paint = pick(r, CAR_PAINT), cx = open0 + openW * span(r, 0.3, 0.7);
  k.lod(1);
  k.place(cx, 0.12, zf + 1.9, Math.PI / 2 + span(r, -0.1, 0.1), () => { car(k, paint); k.solid(0, 0, 1.8, 4.4, 0, 1.4); });
  k.lod(2);
  k.box(cx + 1.2, 0, zf + 1.2, 0.3, 0.35, 0.3, "#b3261e");
  k.cyl(cx + 1.6, 0.31, zf + 0.5, 0.31, 0.22, TYRE, { axis: "z", seg: 8 });
  // racks at the sides of the apron, stacks in front
  const rz = zf + 1.2 + Math.min(2.2, (d / 2 - zf - 2.4) / 2);
  k.place(Math.max(-w / 2 + 0.6, open0 - 0.3), 0, rz, Math.PI / 2, () => tyreRack(k, 3));
  if (!office || side < 0) k.place(Math.min(w / 2 - 0.6, open0 + openW + 0.3), 0, rz, -Math.PI / 2, () => tyreRack(k, 2 + Math.floor(r() * 2)));
  k.lod(2);
  const stacks = rest > 3 ? 4 + Math.floor(r() * 2) : 5 + Math.floor(r() * 4);
  for (let i = 0; i < stacks; i++) tyreStack(k, -side * (w / 2 - 1.6 - (i % 4) * 0.75) + span(r, -0.1, 0.1), d / 2 - 0.9 - Math.floor(i / 4) * 0.8 - span(r, 0, 0.15), 2 + Math.floor(r() * 5));
  // the wheel balancer and the compressor, under the shade
  k.place(open0 + 1.1, 0, zf + 0.9, 0, () => {
    k.box(0, 0, 0, 0.9, 1, 0.55, "#2f5d8a");
    k.box(-0.3, 1, -0.1, 0.3, 0.3, 0.25, "#d9d6cc");
    cylX(k, 0.45, 0.8, 0, 0.04, 0.4, STEEL, { seg: 4 });
    cylX(k, 0.6, 0.8, 0, 0.33, 0.2, TYRE, { seg: 8 });
    k.quad([0.5, 1.25, -0.4], [0.95, 1.25, -0.4], [0.95, 1.25, 0.4], [0.5, 1.25, 0.4], "#3a3b3e", { both: true });
  });
  k.place(open0 + openW - 1.2, 0, zf + 0.8, span(r, -0.4, 0.4), () => {
    cylX(k, -0.6, 0.55, 0, 0.3, 1.2, "#b3261e", { seg: 8 });
    k.box(-0.15, 0.85, 0, 0.5, 0.35, 0.4, "#3a3b3e");
    k.box(0.3, 0.85, 0, 0.3, 0.3, 0.3, "#8d9498");
    for (const s of [-1, 1]) k.cyl(-0.45, 0.14, s * 0.3, 0.14, 0.08, TYRE, { axis: "z", seg: 6 });
    tube(k, [0.6, 0.2, 0], [0.6, 0.02, 0], 0.08, DARK);
    tube(k, [0.55, 0.85, 0], [0.95, 1, 0], 0.04, DARK);
  });
  // the totem of painted tyres by the street
  const tx = side * (w / 2 - 1), tz = d / 2 - 0.9;
  k.lod(1);
  const paints = ["#c8102e", "#f4f1e8", "#f2c62a", "#1d5a8a", "#f4f1e8", "#c8102e", "#2f7d4f"];
  const n = 5 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) k.cyl(tx, i * 0.24, tz, 0.34, 0.24, paints[i % paints.length]!, { seg: 8, caps: i === n - 1 });
  tube(k, [tx, n * 0.24, tz], [tx, n * 0.24 + 0.9, tz], 0.07, "#6a7074", 4);
  k.sign(tx, n * 0.24 + 0.45, tz, 1.5, 0.5, { ar: "بنشر", en: "Puncture", style: "shop", bg: "#f4efe2", fg: "#b3261e" }, { double: true, night: 0.5 });
  k.solid(tx, tz, 0.7, 0.7, 0, n * 0.24);
  if (w > 26) waiting(k, r, w - 8, d, zf, w > 60 ? 1 : 2, () => true);
}

// ---- sheds and yards ----------------------------------------------------------------------------------

const STORE_NAMES = [
  { ar: "مخازن الواحة", en: "Al Waha Stores" },
  { ar: "شركة النخيل للتجارة", en: "Al Nakheel Trading Co." },
  { ar: "مستودعات الخليج", en: "Gulf Warehouses" },
  { ar: "مؤسسة الدانة للمواد الغذائية", en: "Al Dana Foodstuff Est." },
] as const;

/**
 * A wholesale warehouse: a corrugated steel shed with a shallow pitched roof and its gable to the
 * street, sliding doors, a loading dock with pallets, a forklift in the yard in front.
 */
export function warehouse(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed);
  const sw = w - 2, yard = Math.min(9, d * 0.32), zb = -d / 2 + 1, zf = d / 2 - yard, sd = zf - zb, zc = (zb + zf) / 2, E = 7, R = 2;
  const wall = pick(r, ["#b9bdc0", "#c9c6b8", "#aeb6b9", "#cfc9b6"]), roofCol = pick(r, ["#9aa3a8", "#a8a79c", "#8f9aa0"]);
  const trim = pick(r, ["#5f86a3", "#6f9a7c", "#a8625a", "#c9a04a", "#5a6f86"]);
  const xa = -sw / 4, xb = sw / 4, dockW = Math.min(12, sw * 0.36), dockD = Math.min(3.5, yard - 4.5);
  k.lod(0);
  k.box(0, 0, zc, sw, E, sd, wall);
  k.roof(0, E, zc, sw + 0.6, R, sd + 0.6, roofCol, { gable: wall });
  k.box(xa, 0, zf + dockD / 2, dockW, 1.2, dockD, CONC);
  k.solid(0, zc, sw, sd, 0, E + R * 0.5);
  k.solid(xa, zf + dockD / 2, dockW, dockD, 0, 1.2);
  k.lod(1);
  flat(k, 0, 0.06, zf + yard / 2, w, yard, "#a8a195");
  // the block plinth and the painted band under the eaves
  for (const [y, h, col, out] of [[0, 1.4, CONC, 0.06], [E - 0.7, 0.7, trim, 0.05]] as const) {
    face(k, 0, y, zf + out, sw + out * 2, h, col);
    k.quad([sw / 2 + out, y, zf], [sw / 2 + out, y, zb], [sw / 2 + out, y + h, zb], [sw / 2 + out, y + h, zf], col);
    k.quad([-sw / 2 - out, y, zb], [-sw / 2 - out, y, zf], [-sw / 2 - out, y + h, zf], [-sw / 2 - out, y + h, zb], col);
  }
  // the dock door (half open) and the yard door (shut), sliding leaves
  face(k, xa, 1.2, zf + 0.07, 4.6, 4.2, "#1c1c1e");
  face(k, xa - 1.2 - span(r, 0.3, 1.6), 1.2, zf + 0.12, 2.3, 4.2, trim);
  face(k, xa + 2.9, 1.2, zf + 0.12, 2.3, 4.2, trim);
  const open = r() < 0.5;
  face(k, xb, 0, zf + 0.07, 5, 5.4, "#1c1c1e");
  for (const s of [-1, 1]) face(k, xb + s * (open ? 3.6 : 1.25), 0, zf + 0.12, 2.5, 5.4, trim);
  k.box(xa, 5.42, zf + 0.12, 9.6, 0.14, 0.14, DARK);
  k.box(xb, 5.42, zf + 0.12, 10, 0.14, 0.14, DARK);
  // office windows between the doors, on two floors
  for (let j = 0; j < 2; j++) for (let i = -1; i <= 1; i++) face(k, i * 1.7, 1.6 + j * 2.6, zf + 0.07, 1.2, 1, "#7fa6b8", { night: r() < 0.45 ? 0.55 : 0, gloss: 0.7 });
  k.sign(0, E + 0.05, zf + 0.33, 8, 1.6, { ...pick(r, STORE_NAMES), style: "shop", bg: "#f4f1e8", fg: trim }, { night: 0.6 });
  // the canopy over the dock, roof vents and roof lights
  k.quad([xa - dockW / 2, 5.5, zf + dockD + 0.4], [xa + dockW / 2, 5.5, zf + dockD + 0.4], [xa + dockW / 2, 6.1, zf + 0.05], [xa - dockW / 2, 6.1, zf + 0.05], TIN, { both: true });
  const vents = Math.max(2, Math.round(sd / 5));
  for (let i = 0; i < vents; i++) {
    const z = zb + (sd * (i + 0.5)) / vents;
    k.cyl(0, E + R - 0.15, z, 0.45, 0.6, "#c2c8cb", { seg: 6, caps: false });
    cone(k, 0, E + R + 0.45, z, 0.55, 0.3, "#c2c8cb", 6);
  }
  const slope = R / (sw / 2 + 0.3);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const z = zb + (sd * (i + 0.5)) / 3, x0 = s * sw * 0.16, x1 = s * sw * 0.36, y0 = E + R - Math.abs(x0) * slope + 0.07, y1 = E + R - Math.abs(x1) * slope + 0.07;
    if (s > 0) k.quad([x0, y0, z + 0.6], [x1, y1, z + 0.6], [x1, y1, z - 0.6], [x0, y0, z - 0.6], "#dbe3da");
    else k.quad([x1, y1, z + 0.6], [x0, y0, z + 0.6], [x0, y0, z - 0.6], [x1, y1, z - 0.6], "#dbe3da");
  }
  // goods on the dock and in the yard
  const np = 3 + Math.floor(r() * 3);
  for (let i = 0; i < np; i++) {
    const px = xa - dockW / 2 + 1 + i * 1.45 + (i > 1 ? 2.2 : 0), pz = zf + span(r, 0.8, dockD - 0.7), kind = Math.floor(r() * 4), h = span(r, 0.8, 1.4);
    if (px > xa + dockW / 2 - 0.8) break;
    pallet(k, px, 1.2, pz, kind, h, span(r, -0.12, 0.12));
    if (kind < 2 && r() < 0.35) pallet(k, px, 1.34 + h, pz, kind, h * 0.8, span(r, -0.12, 0.12));
    k.solid(px, pz, 1.2, 1, 1.2, 2.3 + h);
  }
  const ny = 2 + Math.floor(r() * 3);
  for (let i = 0; i < ny; i++) {
    const px = xb + 3.6 + (i % 2) * 1.5, pz = zf + 1 + Math.floor(i / 2) * 1.4, h = span(r, 0.8, 1.5);
    if (px > w / 2 - 1) continue;
    pallet(k, px, 0, pz, Math.floor(r() * 4), h, span(r, -0.15, 0.15));
    k.solid(px, pz, 1.2, 1, 0, 0.2 + h);
  }
  k.place(xa + dockW / 2 + 2.2 + span(r, 0, 1.5), 0, zf + dockD + 1.6, span(r, -2.2, -0.9), () => forkliftAt(k, 1, r() < 0.7 ? 1 : 0));
  k.lod(2);
  // steps up to the dock, bumpers, lamps, downpipes, the office door and its air conditioner
  for (let i = 0; i < 3; i++) k.box(xa - dockW / 2 - 0.5, 0, zf + 0.5 + i * 0.45, 1, 0.9 - i * 0.3, 0.45, CONC);
  k.solid(xa - dockW / 2 - 0.5, zf + 0.95, 1, 1.35, 0, 0.5);
  for (const dx of [-1.6, 0, 1.6]) k.box(xa + dx, 0.75, zf + dockD + 0.06, 0.3, 0.4, 0.12, DARK);
  for (const x of [xa, xb]) k.box(x, 5.75, zf + 0.15, 0.5, 0.16, 0.22, "#ffe2a8", { night: 1 });
  for (const s of [-1, 1]) tube(k, [s * (sw / 2 - 0.2), 0, zf + 0.12], [s * (sw / 2 - 0.2), E, zf + 0.12], 0.12, "#7d8286", 4);
  face(k, -3.2, 0, zf + 0.07, 1, 2.1, "#5a4a3a");
  k.box(3.3, 2.9, zf + 0.25, 0.8, 0.5, 0.45, "#d9d6cc");
  for (const s of [-1, 1]) tube(k, [xb + s * 2.9, 0, zf + 0.6], [xb + s * 2.9, 1, zf + 0.6], 0.14, "#d6a424", 4);
}

const WOOD = ["#c9a36b", "#b98d55", "#d8b983", "#c2a070"] as const;

/** A flatbed lorry with stakes, nose to +z; `load` puts packs of timber on it. */
function flatbed(k: Kit, col: Col, load: number): void {
  const len = 6.4;
  lorry(k, col, len, 1, 6);
  k.lod(1);
  k.box(0, 1.05, -len / 2 - 0.1, 2.4, 0.16, len - 0.2, "#6a5a48");
  k.box(0, 1.2, -0.3, 2.4, 1.2, 0.1, col);
  for (let i = 0; i < load; i++) k.box(i % 2 ? 0.55 : -0.55, 1.22 + Math.floor(i / 2) * 0.62, -len / 2 - 0.2 + (i % 2) * 0.3, 1.05, 0.55, 4.6, WOOD[i % 4]!);
  k.lod(2);
  for (const z of [-1.2, -len / 2, -len + 0.4]) for (const s of [-1, 1]) tube(k, [s * 1.17, 1.2, z], [s * 1.17, 2, z], 0.07, DARK, 4);
  k.solid(0, -len / 2 + 1, 2.5, len + 2.3, 0, 2.6);
}

/**
 * A lumber yard: a long steel-roofed rack shed across the back holding packs of timber and
 * plywood, steel rebar bundles in the yard, an office cabin and a flatbed being loaded.
 */
export function lumberYard(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed);
  const zb = -d / 2 + 0.4, rd = Math.min(6, d * 0.3), sl = w - 1, zr = zb + rd;
  const tin = pick(r, ["#aab0b4", "#9da5a9", "#b5b2a4"]), cabinX = (r() < 0.5 ? -1 : 1) * (w / 2 - 4);
  k.lod(0);
  k.quad([-sl / 2, 5.6, zr + 0.9], [sl / 2, 5.6, zr + 0.9], [sl / 2, 4.5, zb - 0.1], [-sl / 2, 4.5, zb - 0.1], tin, { both: true });
  k.box(0, 0, zb, sl, 4.4, 0.14, tin);
  for (const s of [-1, 1]) k.box(s * (w / 2 - 0.25), 0, 0.2, 0.14, 2.4, d - 1.2, "#a3a9ac");
  k.box(cabinX, 0.2, d / 2 - 2, 6, 2.5, 2.6, "#e9e6dc");
  k.solid(0, zb, sl, 0.3, 0, 4.4);
  for (const s of [-1, 1]) k.solid(s * (w / 2 - 0.25), 0.2, 0.3, d - 1.2, 0, 2.4);
  k.solid(cabinX, d / 2 - 2, 6, 2.6, 0, 2.7);
  k.lod(1);
  const nb = Math.max(2, Math.min(8, Math.round(sl / 5))), bayW = sl / nb;
  for (let i = 0; i <= nb; i++) {
    const x = -sl / 2 + 0.1 + (sl - 0.2) * (i / nb);
    tube(k, [x, 0, zr], [x, 5.5, zr], 0.16, "#6a7074", 4);
    tube(k, [x, 5.48, zr + 0.8], [x, 4.48, zb], 0.12, "#6a7074", 4);
  }
  tube(k, [-sl / 2, 5.55, zr + 0.85], [sl / 2, 5.55, zr + 0.85], 0.14, "#6a7074", 4);
  // what's on the racks, bay by bay
  let packs = 30;
  for (let i = 0; i < nb; i++) {
    const bx = -sl / 2 + bayW * (i + 0.5), what = r();
    if (what < 0.62) {
      const cols = bayW > 4.4 ? 3 : 2;
      for (let c = 0; c < cols; c++) {
        const x = bx + (c - (cols - 1) / 2) * 1.3, high = Math.min(packs, 1 + Math.floor(r() * 4)), len = span(r, 3.6, rd - 0.9);
        packs -= high;
        for (let l = 0; l < high; l++) {
          const col = pick(r, WOOD);
          k.box(x, 0.15 + l * 0.68, zr - 0.2 - len / 2, 1.08, 0.56, len, col);
          face(k, x, 0.2 + l * 0.68, zr - 0.2 + 0.03, 0.98, 0.46, "#e6d2a4");
        }
        k.solid(x, zr - 0.2 - len / 2, 1.1, len, 0, 0.15 + high * 0.68);
      }
    } else if (what < 0.88) {
      for (const s of [-1, 1]) {
        const h = span(r, 0.5, 1.6), z = zb + 1.1 + (s > 0 ? 2.7 : 0);
        k.box(bx + s * 0.2, 0.12, z + 1.2, 2.44, h, 1.22 * 2, pick(r, ["#d6bd8a", "#cdb27c", "#dcc79a"]));
        k.solid(bx + s * 0.2, z + 1.2, 2.44, 2.44, 0, h + 0.12);
        if (rd < 5.6) break;
      }
    }
  }
  // rebar bundles on bearers in the yard
  const rx = -cabinX * 0.35, rz = zr + 2.2, bundles = 2 + Math.floor(r() * 3);
  for (let i = 0; i < bundles; i++) {
    const len = Math.min(11.5, w * 0.4), z = rz + i * 0.6;
    k.box(rx, 0.2 + (i === bundles - 1 && i > 1 ? 0.3 : 0), i === bundles - 1 && i > 1 ? rz + 0.3 : z, len, 0.28, 0.46, pick(r, ["#5e4638", "#6b4a3a", "#55463e"]));
  }
  k.solid(rx, rz + 0.5, Math.min(11.5, w * 0.4), 1.6, 0, 0.5);
  // the cabin's door, window and cooler
  face(k, cabinX - 1.8, 0.2, d / 2 - 0.64, 0.9, 2.05, "#3f6b8c");
  face(k, cabinX + 1, 1.1, d / 2 - 0.64, 1.6, 0.9, "#7fa6b8", { night: r() < 0.6 ? 0.55 : 0, gloss: 0.7 });
  face(k, cabinX, 2.45, d / 2 - 0.64, 6, 0.25, "#3f6b8c");
  // the flatbed being loaded, and the forklift at its side
  const tz = Math.min(d / 2 - 5.5, zr + 6.5), tx = -cabinX * 0.25;
  k.place(tx - 2.2, 0, tz, Math.PI / 2, () => flatbed(k, pick(r, ["#e9e6dc", "#3f6b8c", "#a8483a"]), 1 + Math.floor(r() * 3)));
  k.place(tx - 4.5 + span(r, -1, 1), 0, tz + 4.4, Math.PI + span(r, -0.2, 0.2), () => forkliftAt(k, 1, 2));
  // the board at the street
  const sx = -cabinX * 0.8;
  k.sign(sx, 2.3, d / 2 - 0.5, 6, 1.2, { ar: "أخشاب ومواد بناء", en: "Timber & Building Materials", style: "shop", bg: "#f2d64b", fg: "#7a2a1c" }, { double: true, night: 0.5 });
  for (const s of [-1, 1]) tube(k, [sx + s * 2.6, 0, d / 2 - 0.55], [sx + s * 2.6, 2.3, d / 2 - 0.55], 0.12, "#6a7074", 4);
  k.lod(2);
  for (let i = 0; i < 4; i++) k.box(rx - 4.5 + i * 3, 0, rz + 0.5, 0.2, 0.2, 2, "#8a744f");
  k.box(cabinX + 2.4, 1.5, d / 2 - 0.5, 0.8, 0.5, 0.4, "#d9d6cc");
  k.box(cabinX - 1.8, 0, d / 2 - 0.45, 1.2, 0.2, 0.5, CONC);
  // offcuts and a loose stack by the fence
  for (let i = 0; i < 3; i++) k.box(cabinX + span(r, -2, 2), 0.05 + i * 0.12, zr + 2 + span(r, 0, 0.3), span(r, 1.5, 3), 0.1, 0.9, pick(r, WOOD), { yaw: span(r, -0.2, 0.2) });
}

/**
 * A dusty vacant lot: rubble heaps, a wrecked car on blocks, an old shipping container, dumped
 * tyres, a leaning length of chain-link and a "For Rent" board at the street.
 */
export function vacantLot(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), hw = w / 2, hd = d / 2, side = r() < 0.5 ? -1 : 1;
  // the container, at the back
  const cc = pick(r, BOX_COLOURS), cx = side * (hw - 4.6), cz = -hd + 2.4, cyaw = span(r, -0.12, 0.12);
  k.place(cx, 0, cz, cyaw, () => {
    k.lod(0);
    k.box(0, 0, 0, 6.06, 2.59, 2.44, cc);
    containerDetail(k, cc, 6.06, 0, 0, 0, 2.44);
    k.solid(0, 0, 6.06, 2.44, 0, 2.59);
  });
  // rubble heaps with lumps of concrete
  const heaps = 3 + Math.floor(r() * 2);
  for (let i = 0; i < heaps; i++) {
    const x = -side * span(r, 1, hw - 3.5) + (i === 0 ? 0 : span(r, -2, 2)), z = span(r, -hd + 3.5, hd - 5), rad = span(r, 1.8, 3.4), h = rad * span(r, 0.22, 0.38);
    k.lod(0);
    heap(k, r, x, z, rad, h, pick(r, ["#b9a985", "#ada08a", "#c2b08a", "#a59a88"]), 6);
    k.solid(x, z, rad, rad, 0, h * 0.6);
    k.lod(2);
    for (let j = 0; j < 4; j++) {
      const a = r() * 6.28, q = rad * span(r, 0.35, 1.05), s = span(r, 0.35, 0.9);
      k.box(x + Math.cos(a) * q, Math.max(0, h * (1 - q / rad) - 0.1), z + Math.sin(a) * q, s, s * span(r, 0.3, 0.6), s * span(r, 0.5, 1), pick(r, [CONC, "#a9a59c", "#c4bdae"]), { yaw: r() * 3 });
    }
    if (r() < 0.6) for (let j = 0; j < 2; j++) tube(k, [x + j * 0.3, h * 0.6, z], [x + j * 0.3 + span(r, -0.6, 0.6), h + span(r, 0.3, 0.9), z + span(r, -0.6, 0.6)], 0.04, "#6b4a3a");
  }
  // the wreck, up on blocks
  const wx = side * span(r, 0, hw - 5), wz = span(r, -1, hd - 6), paint = pick(r, ["#8a5a44", "#9c9483", "#6e6a62", "#a8866a", "#7d8a8c"]);
  k.lod(1);
  k.place(wx, 0, wz, r() * 6.28, () => {
    k.place(0, 0.4, 0, 0, () => car(k, paint, false, "#1c1c1e"));
    k.quad([-0.8, 1.02, 1.0], [0.8, 1.02, 1.0], [0.8, 1.02, 2.15], [-0.8, 1.02, 2.15], "#2a2622", { both: true });
    k.lod(2);
    for (const x of [-0.6, 0.6]) for (const z of [-1.4, 1.4]) k.box(x, 0, z, 0.4, 0.4, 0.2, CONC);
    k.solid(0, 0, 1.8, 4.4, 0, 1.5);
  });
  // tyres, broken blocks, an old sofa
  k.lod(2);
  const tyres = 6 + Math.floor(r() * 4), tx = -side * span(r, 2, hw - 3), tz = span(r, 2, hd - 3);
  for (let i = 0; i < tyres; i++) {
    const a = r() * 6.28, q = span(r, 0, 2.2);
    k.cyl(tx + Math.cos(a) * q, i % 3 === 0 ? 0.2 : 0, tz + Math.sin(a) * q * 0.7, 0.33, 0.21, TYRE, { seg: 6 });
  }
  for (let i = 0; i < 7; i++) k.box(span(r, -hw + 2, hw - 2), 0, span(r, -hd + 2, hd - 2), 0.4, 0.2, 0.2, pick(r, [CONC, "#a9a59c"]), { yaw: r() * 3 });
  k.place(side * span(r, 2, hw - 3), 0, span(r, -hd + 5, -2), r() * 6.28, () => {
    k.box(0, 0, 0, 1.9, 0.42, 0.85, "#7a5c4a");
    k.box(0, 0.42, -0.32, 1.9, 0.45, 0.22, "#6e5242");
  });
  for (let i = 0; i < 8; i++) weed(k, r, span(r, -hw + 1, hw - 1), span(r, -hd + 1, hd - 1));
  // the fence along one side, leaning, and a short run at the front
  const fx = -side * (hw - 0.5), run = span(r, d * 0.4, d * 0.7);
  chainLink(k, fx, -hd + 1, fx, -hd + 1 + run, 2, side * span(r, 0.35, 0.8));
  chainLink(k, side * (hw - 0.5), hd - 0.6, side * (hw - 0.5 - span(r, 5, w * 0.35)), hd - 0.6, 2, span(r, -0.5, -0.15));
  // the board
  const bx = -side * span(r, 1, hw - 3);
  k.lod(1);
  k.sign(bx, 1.5, hd - 0.9, 2.4, 1.2, { ar: "للإيجار", en: "For Rent", style: "shop", bg: "#f4f1e8", fg: "#b3261e" }, { double: true, night: 0 });
  for (const s of [-1, 1]) tube(k, [bx + s * 1.05, 0, hd - 0.95], [bx + s * 1.05, 1.5, hd - 0.95], 0.08, "#6a7074", 4);
}

// ---- building site --------------------------------------------------------------------------------------

/** A portable site cabin, 6 × 2.5 m, door on +z. */
function cabin(k: Kit, lit: boolean): void {
  k.lod(1);
  k.box(0, 0.15, 0, 6, 2.5, 2.5, "#e9e6dc");
  face(k, -1.7, 0.15, 1.31, 0.9, 2, "#3f6b8c");
  face(k, 1.1, 1.05, 1.31, 1.5, 0.9, "#7fa6b8", { night: lit ? 0.55 : 0, gloss: 0.7 });
  k.lod(2);
  k.box(2.5, 1.6, 1.45, 0.75, 0.45, 0.4, "#d9d6cc");
  k.solid(0, 0, 6, 2.5, 0, 2.65);
}

/** A cement mixer lorry, nose to +z. */
function mixer(k: Kit, drum: Col): void {
  const len = 6.2;
  lorry(k, "#e9e6dc", len, 1, 6);
  k.lod(1);
  k.cyl(0, 2.2, -len + 0.3, 0.62, 2.3, drum, { axis: "z", top: 1.2, seg: 8, caps: false });
  k.cyl(0, 2.2, -len + 2.6, 1.2, 3, drum, { axis: "z", top: 0.8, seg: 8, caps: false });
  k.box(0, 1.05, -0.5, 1.9, 1.7, 0.5, "#d9d6cc");
  k.box(0, 2.3, -len + 0.1, 1.1, 1.1, 0.5, "#8d9498");
  k.lod(2);
  tube(k, [0, 2.3, -len - 0.1], [0.5, 1, -len - 1.1], 0.3, "#8d9498", 4);
  k.solid(0, -len / 2 + 1, 2.5, len + 2.3, 0, 3.3);
}

/**
 * A building going up: an open concrete frame of 3–6 floors with rebar standing out of its
 * columns, scaffolding on the street face, a tower crane, a hoarding with a gate, sand and gravel,
 * a cement mixer and site cabins.
 */
export function constructionSite(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), hw = w / 2, hd = d / 2;
  const floors = 3 + Math.floor(r() * 4), F = 3.4;
  const fw = Math.max(12, Math.min(24, w * 0.5)), fd = Math.max(10, Math.min(18, d * 0.45));
  const bx = -hw + 3.5 + fw / 2, bz = -hd + 3 + fd / 2, x0 = bx - fw / 2, x1 = bx + fw / 2, z0 = bz - fd / 2, z1 = bz + fd / 2;
  const conc = "#b5aea0", topY = (floors - 1) * F;
  // the slabs: edges from afar, faces closer up
  for (let l = 1; l < floors; l++) {
    const ya = l * F - 0.26, yb = l * F;
    k.lod(0);
    k.quad([x0, ya, z1], [x1, ya, z1], [x1, yb, z1], [x0, yb, z1], conc);
    k.quad([x1, ya, z0], [x0, ya, z0], [x0, yb, z0], [x1, yb, z0], conc);
    k.quad([x1, ya, z1], [x1, ya, z0], [x1, yb, z0], [x1, yb, z1], conc);
    k.quad([x0, ya, z0], [x0, ya, z1], [x0, yb, z1], [x0, yb, z0], conc);
    if (l === floors - 1) flat(k, bx, yb, bz, fw, fd, conc);
    k.lod(1);
    if (l < floors - 1) flat(k, bx, yb, bz, fw, fd, conc);
    k.quad([x0, ya, z0], [x1, ya, z0], [x1, ya, z1], [x0, ya, z1], "#9d978b");
    k.solid(bx, bz, fw, fd, ya, yb);
  }
  k.lod(1);
  flat(k, bx, 0.06, bz, fw + 1, fd + 1, "#aaa397");
  const nx = fw > 17 ? 4 : 3, nz = 3, colTop = floors * F - 0.5;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = x0 + 0.4 + ((fw - 0.8) * i) / (nx - 1), z = z0 + 0.4 + ((fd - 0.8) * j) / (nz - 1);
    k.lod(1);
    tube(k, [x, 0, z], [x, colTop, z], 0.45, conc, 4);
    k.lod(2);
    for (const [dx, dz] of [[-0.14, -0.14], [0.14, 0.14]] as const) tube(k, [x + dx, colTop, z + dz], [x + dx, colTop + span(r, 0.7, 1.3), z + dz], 0.035, "#6b4a3a");
  }
  // the stair core and some blockwork already up
  k.lod(1);
  k.box(x0 + 2, 0, z0 + 2.6, 3, topY + 2.6, 4.2, "#a9a295");
  k.solid(x0 + 2, z0 + 2.6, 3, 4.2, 0, topY + 2.6);
  const walled = Math.floor(r() * Math.min(3, floors - 1));
  for (let l = 0; l < walled; l++) {
    k.box(bx + 1.5, l * F, z0 + 0.25, fw - 4, F - 0.26, 0.2, "#a9a59c");
    k.box(x1 - 0.25, l * F, bz - fd * 0.15, 0.2, F - 0.26, fd * 0.6, "#a9a59c");
  }
  // scaffolding on the street face, with a net over part of it
  const sz = z1 + 1.1, sTop = topY + 1.4, ns = Math.round(fw / 2.6), steel = "#8a8f93";
  for (let i = 0; i <= ns; i++) { const x = x0 + (fw * i) / ns; tube(k, [x, 0, sz], [x, sTop, sz], 0.07, steel); }
  for (let l = 1; l <= floors - 1; l++) {
    tube(k, [x0, l * F + 1, sz], [x1, l * F + 1, sz], 0.06, steel);
    k.quad([x0, l * F - 0.1, sz], [x1, l * F - 0.1, sz], [x1, l * F - 0.1, z1], [x0, l * F - 0.1, z1], "#b59a6c", { both: true });
  }
  k.lod(2);
  for (let i = 0; i < ns; i += 2) { const xa = x0 + (fw * i) / ns, xb = x0 + (fw * (i + 1)) / ns; tube(k, [xa, 0, sz], [xb, Math.min(sTop, F * 2), sz], 0.05, steel); }
  if (r() < 0.6) {
    const na = x0 + fw * span(r, 0.1, 0.4), nb = Math.min(x1, na + fw * 0.5);
    k.lod(1);
    k.quad([na, F * 0.9, sz + 0.06], [nb, F * 0.9, sz + 0.06], [nb, sTop, sz + 0.06], [na, sTop, sz + 0.06], pick(r, ["#6f9a7c", "#5f86a3", "#6f9a7c"]), { both: true });
  }
  // the crane, behind and beside the frame
  const H = floors * F + 12;
  k.place(Math.min(hw - 3, x1 + 3.6), 0, bz - fd * 0.2, Math.PI + span(r, -0.9, 0.5), () => craneAt(k, H, Math.min(H * 0.9, w * 0.48), true, 0));
  // the hoarding, with its gate open at the street
  const hc = pick(r, ["#3f6b8c", "#d9d6cc", "#aab0b4", "#4f7a5c"]), gx = hw - 9, m = 0.3;
  k.lod(1);
  const run = (cx: number, cz: number, lx: number, lz: number) => { k.box(cx, 0, cz, lx, 2.2, lz, hc); k.solid(cx, cz, Math.max(lx, 0.3), Math.max(lz, 0.3), 0, 2.2); };
  run(0, -hd + m, w - m * 2, 0.08);
  run(-hw + m, 0, 0.08, d - m * 2);
  run(hw - m, 0, 0.08, d - m * 2);
  run((-hw + m + gx - 3) / 2, hd - m, gx - 3 + hw - m, 0.08);
  run((gx + 3 + hw - m) / 2, hd - m, hw - m - gx - 3, 0.08);
  for (const s of [-1, 1]) k.box(gx + s * 3, 0, hd - m - 1.5, 0.08, 2, 3, "#8a8f93");
  k.sign(gx - 6.5, 2.3, hd - m + 0.02, 4, 1.6, { ar: "مشروع بناية سكنية", en: "Residential Building Project", style: "shop", bg: "#f4f1e8", fg: "#1d3f8a" }, { night: 0.2 });
  k.sign(gx - 10, 0.9, hd - m + 0.1, 2.4, 0.8, { ar: "خطر - منطقة عمل", en: "Danger - Work Zone", style: "plate" });
  // traffic cones just inside the gate (models only: too small to draw from afar)
  for (let i = 0; i < 4; i++) k.prop("cone", gx - 2.4 + i * 1.6, 0, hd - m - 1.4 - (i % 2) * 0.3, i * 0.7, 0.72, i, null);
  // sand, gravel, the mixer, cabins, blocks on pallets
  const clear = hd - 0.8 - (z1 + 1.4), pz = Math.min(hd - 4, z1 + 5.5, z1 + 1.4 + clear / 2);
  for (const [i, col] of ["#d9c08a", "#9a958c"].entries()) {
    const rad = Math.min(span(r, 2.2, 3.2), clear / 2), px = -hw + 4 + i * 6.5;
    k.lod(1);
    heap(k, r, px, pz, rad, rad * 0.5, col, 7);
    k.solid(px, pz, rad, rad, 0, rad * 0.35);
  }
  // on a shallow lot there is no room in front of the frame, so the mixer waits in the side yard
  const tight = hd - z1 < 6.2;
  k.place(tight ? Math.min(hw - 5.5, x1 + 7.5) : Math.min(gx - 1, x1 + 1), 0, tight ? hd - 3.2 : Math.min(hd - 2, Math.max(z1 + 2.8, Math.min(hd - 6, z1 + 6))), tight ? 0 : -Math.PI / 2 + span(r, -0.3, 0.3), () => mixer(k, pick(r, ["#d9d4c6", "#c9762c", "#b3423a"])));
  const cabX = hw - 2.2, cabZ = Math.min(hd - 7.5, bz + 6);
  k.place(cabX, 0, cabZ, -Math.PI / 2, () => cabin(k, r() < 0.6));
  if (r() < 0.6) k.place(cabX, 2.65, cabZ, -Math.PI / 2, () => cabin(k, r() < 0.4));
  k.lod(2);
  for (let i = 0; i < 3; i++) {
    const px = x0 + 2 + i * 1.6, pzz = z1 + 2.6;
    pallet(k, px, 0, pzz, 1, span(r, 0.6, 1.2), span(r, -0.1, 0.1));
    k.box(px, 0.15, pzz, 1.1, 0.01, 0.9, "#a9a59c");
  }
  k.box(bx, 0.1, z1 + 4, Math.min(11, fw * 0.6), 0.25, 0.5, "#5e4638");
}

export const CATALOG: Record<string, (k: Kit) => void> = {
  garage: k => garage(k, 24, 16, 1),
  garage2: k => garage(k, 18, 15, 7),
  tireShop: k => tireShop(k, 14, 13, 2),
  tireShop2: k => tireShop(k, 10, 12, 5),
  warehouse: k => warehouse(k, 40, 28, 3),
  warehouse2: k => warehouse(k, 34, 26, 8),
  lumberYard: k => lumberYard(k, 30, 24, 4),
  vacantLot: k => vacantLot(k, 30, 24, 5),
  vacantLot2: k => vacantLot(k, 24, 20, 11),
  constructionSite: k => constructionSite(k, 40, 36, 6),
  constructionSite2: k => constructionSite(k, 36, 32, 9),
  garageWide: k => garage(k, 52, 28, 1521),
  tireShopWide: k => tireShop(k, 44, 28, 2037),
  warehouseWide: k => warehouse(k, 60, 28, 3044),
  warehouseDeep: k => warehouse(k, 36, 40, 3051),
  lumberYardWide: k => lumberYard(k, 55, 28, 4081),
  vacantLotWide: k => vacantLot(k, 60, 28, 5118),
  constructionSiteWide: k => constructionSite(k, 56, 46, 57),
  constructionSiteLong: k => constructionSite(k, 68, 24, 6500),
  excavator: k => excavator(k, 1),
  wheelLoader: k => wheelLoader(k, 2),
  wheelLoader2: k => wheelLoader(k, 5),
  towerCrane: k => towerCrane(k, 40),
  dumpTruck: k => dumpTruck(k, 1),
  dumpTruck2: k => dumpTruck(k, 4),
  forklift: k => forklift(k),
  containerStack: k => containerStack(k, 3),
  containerStack2: k => containerStack(k, 8),
};
