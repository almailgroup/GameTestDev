import { loft, shapeOf, surfaceX, surfaceY, surfaceZ, surfaceZOr, wellLiners, GLASS_TINT, type BodyDesign, type Lod, type Shape, type Zone } from "./carBody";
import { CarMesh, PART, cross, norm, type LampSpot, type Look, type Part, type V3 } from "./carMesh";
import { RIM_FACE, type WheelSpot, type WheelStyle } from "./wheels";

/**
 * The road vehicles of Kuwait as smooth bodies (carBody.ts), sized off the real ones:
 *
 * - the full-size 4×4 wagon (Land Cruiser 300 / Patrol Y62 class: 5.0 m long, 1.98 m wide, 1.9 m
 *   high, 2.97 m between the axles, the nose high and square, slim LED headlamps with projectors and
 *   a strip of daytime light, wide tail lamps wrapping round the corners, roof rails, side steps);
 * - the old square one (Land Cruiser 80 class: 4.8 m, upright glass, bar bumpers, spare on the back);
 * - the full-size crew-cab pickup (5.7 m, the cab over 3.4 m of wheelbase, a 1.6 m bed, tall
 *   vertical tail lamps on the bed's corners) and the single-cab work pickup (HiLux class, 5.1 m);
 * - the mid-size saloon (Camry / Accord class: 4.86 m, 1.84 m wide, 1.45 m high, 2.9 m wheelbase,
 *   the windscreen raked at about 30°, swept headlamps with a J of daytime light, wide tail lamps);
 * - the taxis (the saloon with a lit roof sign), the high-roof van (HiAce class) and the 12 m bus.
 *
 * No badges, no makers' grilles: the shapes are the classes', not any one maker's.
 */

export const WHITE = "#f0eee8", PEARL = "#e6dfcd", SILVER = "#b2b7bb", GREY = "#777c81", BLACK = "#1d1e21", SAND = "#c8b68f";
export const NAVY = "#1f2e4b", CHAMPAGNE = "#c9b78f", RED = "#a52520";
const TRIM = "#232427", CHROME = "#c9ced2", DARKCHROME = "#4a4e53", RUBBER = "#18191b";

/** a wheel spot under a body (as the old flat models had them: their rims' faces just proud of the body's side) */
function axle(out: WheelSpot[], z: number, r: number, half: number, body: number, w = 0.26, style: WheelStyle = "alloy", shade = 1): void {
  const deep = style === "truck" ? 0.036 : 0.022;
  const x = Math.max(half - w / 2, body + deep - RIM_FACE * w);
  for (const s of [1, -1]) out.push({ x: s * x, z, radius: r, width: w, front: false, style, side: s, shade });
}

/** What a designed vehicle is: its body, its bits, its wheels. */
export interface CarPlan {
  /** the shape (variants that differ only in their paint share it) */
  key: string;
  paint: string;
  /** how metallic its paint is */
  metal: number;
  body: BodyDesign;
  /** a pickup's bed, lofted on its own */
  bed?: BodyDesign;
  wheels: WheelSpot[];
  /** the rest: lamps, grille, plates, mirrors, handles… (`s` the body's shape, `b` the bed's) */
  extras(m: CarMesh, s: Shape, lod: Lod, b?: Shape): void;
  /** what's big enough to be seen from afar but isn't the loft (a lorry's chassis, deck, tank): made at every level, even the plainest */
  mass?(m: CarMesh, s: Shape, lod: Lod): void;
  /** the driver's door, for a rig: its front and back edges (z) and its bottom (y), on the left (+x); its outside handle (z, y) */
  door?: { z0: number; z1: number; y0: number; handle?: [number, number] };
}

// ---- the bits ------------------------------------------------------------------------------------

const lens = (color: string, part: Part, gloss = 0.85): Look => ({ color, part, gloss });

/** Transform lamp spots made in a unit's frame (yaw, then the offset), mirrored to −x too if `pair`. */
function placeLamps(m: CarMesh, spots: LampSpot[], at: V3, yaw: number, pair: boolean): void {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const l of spots) {
    const p: V3 = [l.p[0] * c + l.p[2] * s + at[0], l.p[1] + at[1], -l.p[0] * s + l.p[2] * c + at[2]];
    const d: V3 = [l.dir[0] * c + l.dir[2] * s, l.dir[1], -l.dir[0] * s + l.dir[2] * c];
    m.lamps.push({ ...l, p, dir: d });
    if (pair) m.lamps.push({ ...l, p: [-p[0], p[1], p[2]], dir: [-d[0], d[1], d[2]], part: l.part === PART.IND_L ? PART.IND_R : l.part });
  }
}

/** Build something in its own frame and put it at `at`, turned by `yaw`, mirrored to −x if `pair`. */
function unit(m: CarMesh, at: V3, yaw: number, pair: boolean, build: (spots: LampSpot[]) => void): void {
  const v0 = m.vertCount, i0 = m.idx.length, spots: LampSpot[] = [];
  build(spots);
  m.shift(v0, at, yaw);
  if (pair) m.mirror(v0, i0);
  placeLamps(m, spots, at, yaw, pair);
}

/** A point on the body's surface, and which way the body faces there (level). */
interface SurfPt { p: V3; n: V3 }

/**
 * Where a lamp lies on the body: round a corner at the nose (`end` 1) or the tail (−1), from `x0`
 * across the end to the corner and on along the side for `wrap` m; between heights y0 and y1 at its
 * inner end, `y0o` and `y1o` at its outer end. u (0 … 1) runs along it, by length; v (0 … 1) up it.
 */
export interface LampArea { end: 1 | -1; x0: number; wrap: number; y0: number; y1: number; y0o?: number; y1o?: number }

const surfaces = new WeakMap<Shape, Map<string, Surface>>();

class Surface {
  private readonly paths = new Map<number, { pts: [number, number][]; L: number[] }>();
  constructor(private readonly s: Shape, private readonly a: LampArea) {}

  /** the one for this shape and area (their paths kept) */
  static of(s: Shape, a: LampArea): Surface {
    let m = surfaces.get(s);
    if (!m) surfaces.set(s, m = new Map());
    const key = JSON.stringify(a);
    let f = m.get(key);
    if (!f) m.set(key, f = new Surface(s, a));
    return f;
  }

  /** the path at a height (whole centimetres: between them, `flat` goes between the two either side) */
  private level(y: number): { pts: [number, number][]; L: number[] } {
    const key = Math.round(y * 1000);
    let c = this.paths.get(key);
    if (c) return c;
    const { s, a } = this, z0 = a.end > 0 ? s.d.zf : s.d.zr;
    const pts: [number, number][] = [];
    // across the end, following its surface at this height, to the corner (where it turns steeper than 50° back)
    let last: number | null = null, x = a.x0;
    for (; x < 3; x += 0.015) {
      const z = surfaceZOr(s, x, y, a.end, 0.7);
      if (z === null || (last !== null && Math.abs(z - last) > 0.018)) break;
      pts.push([x, z]);
      last = z;
    }
    // and on along the side
    const zc = last ?? z0;
    for (let t = 0.008; t <= a.wrap + 1e-6; t += 0.008) {
      const z = zc - a.end * t, xx = surfaceX(s, y, z);
      if (xx >= a.x0 - 1e-4 && (!pts.length || Math.hypot(xx - pts[pts.length - 1]![0], z - pts[pts.length - 1]![1]) > 0.002)) pts.push([xx, z]);
    }
    if (pts.length < 2) pts.push([a.x0, z0], [a.x0 + 0.01, z0]);
    const L = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
    this.paths.set(key, c = { pts, L });
    return c;
  }

  /** the point at height y, u along: x, z, and the level outward normal */
  private flat(u: number, y: number): [number, number, number, number] {
    const y0 = Math.floor(y * 100) / 100, t = (y - y0) * 100;
    const a = this.flatAt(u, y0), b = t > 1e-3 ? this.flatAt(u, y0 + 0.01) : a;
    const nx = a[2] + (b[2] - a[2]) * t, nz = a[3] + (b[3] - a[3]) * t, l = Math.hypot(nx, nz) || 1;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, nx / l, nz / l];
  }

  private flatAt(u: number, y: number): [number, number, number, number] {
    const { pts, L } = this.level(y), total = L[L.length - 1]!, at = Math.max(0, Math.min(1, u)) * total;
    let i = 0;
    while (i < pts.length - 2 && L[i + 1]! < at) i++;
    const t = (at - L[i]!) / Math.max(1e-6, L[i + 1]! - L[i]!);
    const x = pts[i]![0] + (pts[i + 1]![0] - pts[i]![0]) * t, z = pts[i]![1] + (pts[i + 1]![1] - pts[i]![1]) * t;
    const dx = pts[i + 1]![0] - pts[i]![0], dz = pts[i + 1]![1] - pts[i]![1], l = Math.hypot(dx, dz) || 1;
    return [x, z, this.a.end * (-dz / l), this.a.end * (dx / l)];
  }

  at(u: number, v: number, lift = 0.004): SurfPt {
    const a = this.a;
    const y0 = a.y0 + ((a.y0o ?? a.y0) - a.y0) * u, y1 = a.y1 + ((a.y1o ?? a.y1) - a.y1) * u;
    const y = y0 + (y1 - y0) * v;
    const [x, z, nx, nz] = this.flat(u, y);
    // (the surface's own normal: level along the lamp, tilted by how the body slopes there, up and down)
    const e = 0.01, up = this.flat(u, y + e), dn = this.flat(u, y - e);
    const tv: V3 = [up[0] - dn[0], 2 * e, up[1] - dn[1]], th: V3 = [-nz, 0, nx];
    let n = norm(cross(th, tv));
    if (n[0] * nx + n[2] * nz < 0) n = [-n[0], -n[1], -n[2]];
    return { p: [x + n[0] * lift, y + n[1] * lift, z + n[2] * lift], n };
  }

  /** A patch of it, both sides (u0 … u1 along, v0 … v1 up), `lift` proud of the body. */
  patch(m: CarMesh, u0: number, u1: number, v0: number, v1: number, lift: number, l: Look, nu: number, nv: number): void {
    const P: V3[][] = [];
    for (let i = 0; i <= nv; i++) {
      const row: V3[] = [];
      for (let j = 0; j <= nu; j++) row.push(this.at(u0 + ((u1 - u0) * j) / nu, v0 + ((v1 - v0) * i) / nv, lift).p);
      P.push(row);
    }
    const v = m.vertCount, k = m.idx.length;
    m.grid(P, () => l, { flip: this.a.end < 0 });
    m.mirror(v, k);
  }

  /** a lamp spot at (u, v), both sides */
  spot(m: CarMesh, u: number, v: number, size: number, part: Part): void {
    const { p, n } = this.at(u, v, 0.02), e = this.a.end;
    const d = norm([n[0], 0.02, n[2] + e * 0.8]);
    m.lamps.push({ p, dir: d, size, part });
    m.lamps.push({ p: [-p[0], p[1], p[2]], dir: [-d[0], d[1], d[2]], size, part: part === PART.IND_L ? PART.IND_R : part });
  }

  /** build something at (u, v) facing out of the body there, both sides (its own frame: +z out of the body) */
  place(m: CarMesh, u: number, v: number, lift: number, build: () => void): void {
    const { p, n } = this.at(u, v, lift);
    const yaw = Math.atan2(n[0], n[2]);
    const v0 = m.vertCount, i0 = m.idx.length;
    build();
    m.shift(v0, p, yaw);
    m.mirror(v0, i0);
  }
}

export interface HeadOpts extends Omit<LampArea, "end"> {
  /** projectors (LED modules) in a dark chrome housing, round reflector lamps in a bright bowl, or a plain reflector behind a clear lens */
  style: "projector" | "round" | "rect";
  /** how many projectors or bowls */
  n?: number;
  /** the daytime running light: a strip along the top, an L (up the outer end too), a J (along the bottom and up the inner end), or none */
  drl?: "top" | "L" | "J" | "none";
}

/** A pair of headlamps, flush with the nose and wrapping round its corners. */
export function headlamps(m: CarMesh, s: Shape, o: HeadOpts, lod: Lod): void {
  const S = Surface.of(s, { ...o, end: 1 });
  const nu = lod === 0 ? 12 : lod === 1 ? 5 : lod === 2 ? 2 : 1, nv = lod === 0 ? 5 : lod < 3 ? 2 : 1;
  const H = Math.max(o.y1 - o.y0, (o.y1o ?? o.y1) - (o.y0o ?? o.y0));
  if (lod >= 2) {
    S.patch(m, 0, 1, 0, 1, 0.01, lens("#e9e6dd", PART.HEAD), nu, nv);
    S.spot(m, 0.45, 0.5, Math.max(0.28, H * 1.6), PART.HEAD);
    return;
  }
  // the lens over a dark (or bright) chrome housing; a thin frame round it
  const house = o.style === "projector" ? lens("#1c2024", PART.LENS, 0.95) : lens(o.style === "round" ? "#c9cdd0" : "#b4b9bd", PART.CHROME, 0.9);
  S.patch(m, 0, 1, 0, 1, 0.008, house, nu, nv);
  const n = o.n ?? 2;
  const span = o.style === "projector" ? 0.5 : 0.62, c0 = o.style === "projector" ? 0.12 : 0.18;
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0.35 : c0 + (span * i) / (n - 1);
    const v = o.style === "projector" ? 0.42 : 0.5;
    const r = o.style === "projector" ? Math.min(H * 0.2, 0.03) : Math.min(H * 0.4, 0.075);
    S.place(m, u, v, 0.008, () => {
      if (lod === 0) m.lathe([0, 0, 0], [0, 0, 1], o.style === "projector"
        ? [[r * 1.5, 0.0], [r * 1.25, 0.008], [r, 0.01], [r * 0.7, 0.016], [r * 0.25, 0.019], [0, 0.0195]]
        : [[r * 1.05, 0.0], [r, 0.005], [r * 0.8, 0.01], [r * 0.35, 0.016], [0, 0.018]], 12,
      i2 => (i2 < 2 ? lens("#8f969c", PART.CHROME, 0.95) : lens("#f6f4ec", PART.HEAD, 0.9)));
      else m.zpanel(0.006, 1, 0, 0, r, r, r * 0.9, lens("#f6f4ec", PART.HEAD, 0.9), false, 1);
    });
  }
  S.spot(m, c0 + span / 2, 0.45, Math.max(0.28, H * 1.7), PART.HEAD);
  // the daytime light: a strip of LEDs behind the lens
  const drl = o.drl ?? "top", strip = lens("#f4f7ff", PART.DRL, 0.9), lift = 0.012;
  if (drl === "top" || drl === "L") S.patch(m, 0.04, 0.9, 0.8, 0.9, lift, strip, nu, 1);
  if (drl === "L") S.patch(m, 0.82, 0.9, 0.12, 0.8, lift, strip, 1, 2);
  if (drl === "J") { S.patch(m, 0.08, 0.92, 0.1, 0.2, lift, strip, nu, 1); S.patch(m, 0.03, 0.1, 0.1, 0.85, lift, strip, 1, 2); }
  // the indicator, at the outer end
  S.patch(m, 0.9, 0.985, 0.15, 0.7, lift, lens("#e8a64a", PART.IND_L, 0.9), 2, 1);
  S.spot(m, 0.94, 0.45, 0.14, PART.IND_L);
}

export interface TailOpts extends Omit<LampArea, "end"> {
  /** how the light guide inside runs: a C (top, outer end, bottom), two bars, a ring, or the whole lamp */
  guide?: "C" | "bars" | "ring" | "plain";
  /** the reverse lamp: the inner part (`inner`), a strip along the bottom (`below`), or none here */
  reverse?: "inner" | "below" | "none";
  /** the lamp on a shape of its own (a pickup's bed) */
}

/** A pair of tail lamps, flush with the tail and wrapping round its corners. */
export function taillamps(m: CarMesh, s: Shape, o: TailOpts, lod: Lod): void {
  const S = Surface.of(s, { ...o, end: -1 });
  const nu = lod === 0 ? 12 : lod === 1 ? 5 : lod === 2 ? 2 : 1, nv = lod === 0 ? 4 : lod < 3 ? 2 : 1;
  const H = Math.max(o.y1 - o.y0, (o.y1o ?? o.y1) - (o.y0o ?? o.y0));
  const W = o.wrap + Math.max(0, surfaceX(s, (o.y0 + o.y1) / 2, s.d.zr) - o.x0);
  if (lod >= 2) {
    S.patch(m, 0, 1, 0, 1, 0.01, lens("#8a0d10", PART.TAIL), nu, nv);
    S.spot(m, 0.4, 0.5, Math.max(0.3, Math.max(W, H) * 0.7), PART.TAIL);
    return;
  }
  S.patch(m, 0, 1, 0, 1, 0.008, lens("#5e080b", PART.TAIL, 0.95), nu, nv);
  const rev = o.reverse ?? "inner", g = o.guide ?? "C", bright = lens("#c4161c", PART.TAIL, 0.9), lift = 0.012;
  const r0 = rev === "inner" ? 0.32 : 0.04;
  if (g === "C" || g === "bars") {
    S.patch(m, r0 + 0.03, 0.95, 0.74, 0.86, lift, bright, nu, 1);
    S.patch(m, r0 + 0.03, 0.95, 0.14, 0.26, lift, bright, nu, 1);
  }
  if (g === "C") S.patch(m, 0.88, 0.95, 0.26, 0.74, lift, bright, 1, 2);
  if (g === "ring") S.patch(m, r0 + 0.1, 0.9, 0.3, 0.7, lift, bright, nu, 2);
  if (g === "plain") S.patch(m, r0 + 0.02, 0.97, rev === "below" ? 0.32 : 0.08, 0.92, lift, bright, nu, 2);
  if (rev === "inner") S.patch(m, 0.03, r0, 0.2, 0.8, lift, lens("#d6d3cc", PART.REVERSE, 0.9), 2, 1);
  if (rev === "below") S.patch(m, 0.05, 0.95, 0.06, 0.26, lift, lens("#d6d3cc", PART.REVERSE, 0.9), nu, 1);
  // the indicator: amber, at the outer end's middle (or the lamp's middle, on a tall one)
  if (rev === "below") S.patch(m, 0.08, 0.92, 0.3, 0.5, lift + 0.001, lens("#c9761d", PART.IND_L, 0.9), nu, 1);
  else S.patch(m, 0.93, 0.99, 0.3, 0.7, lift, lens("#c9761d", PART.IND_L, 0.9), 1, 1);
  S.spot(m, (r0 + 1) / 2, 0.5, Math.max(0.3, Math.max(W, H) * 0.75), PART.TAIL);
  if (rev !== "none") S.spot(m, rev === "inner" ? r0 / 2 : 0.5, rev === "inner" ? 0.5 : 0.16, 0.2, PART.REVERSE);
  S.spot(m, rev === "below" ? 0.5 : 0.96, rev === "below" ? 0.4 : 0.5, 0.15, PART.IND_L);
}

/** The centre high-mounted stop lamp: a strip at (y, z), `w` wide, facing back (tilted `pitch` up). */
export function chmsl(m: CarMesh, y: number, z: number, w: number, lod: Lod, pitch = 0): void {
  if (lod === 2) return;
  unit(m, [0, y, z], 0, false, spots => {
    m.rbox([0, 0, 0], [w / 2, 0.012, 0.012], 0.01, lens("#4a080a", PART.BRAKE, 0.9), { k: 1, pitch });
    m.zpanel(-0.013, -1, 0, 0, w / 2 - 0.01, 0.006, 0.005, lens("#a8121a", PART.BRAKE, 0.9), false, 1);
    spots.push({ p: [0, 0, -0.02], dir: [0, 0.15, -1], size: 0.2, part: PART.BRAKE });
  });
}

/** A number plate on the nose (1) or the tail (−1): blank white with dark made-up marks (no real plate). */
export function plate(m: CarMesh, s: Shape, end: 1 | -1, y: number, lod: Lod, zOver?: number): void {
  const z = (zOver ?? surfaceZ(s, 0, y, end)) + end * 0.008;
  const hw = 0.26, hh = 0.058;
  if (lod === 2) { m.zpanel(z, end, 0, y, hw, hh, 0, { color: "#e9e8e2" }, false, 0); return; }
  m.rbox([0, y, z - end * 0.01], [hw + 0.012, hh + 0.012, 0.01], 0.008, { color: RUBBER }, { k: 1 });
  m.zpanel(z + end * 0.002, end, 0, y, hw, hh, 0.008, { color: "#efeee8", gloss: 0.3 }, false, 1);
  if (lod !== 0) return;
  // (the marks: a block at one side for the country's name, a rule, then the "number": none of it legible)
  const zz = z + end * 0.004, dir = end;
  const at = (u: number) => dir * u;
  m.zpanel(zz, end, at(-hw + 0.05), y + 0.018, 0.035, 0.008, 0.002, { color: "#2a2c30" }, false, 0);
  m.zpanel(zz, end, at(-hw + 0.05), y - 0.016, 0.03, 0.01, 0.002, { color: "#2a2c30" }, false, 0);
  m.zpanel(zz, end, at(-hw + 0.105), y, 0.002, hh - 0.01, 0, { color: "#2a2c30" }, false, 0);
  for (let i = 0; i < 5; i++) m.zpanel(zz, end, at(-hw + 0.16 + i * 0.07), y, 0.016, 0.03, 0.006, { color: "#3a3c40" }, false, 1);
}

/** Door mirrors, both sides: the head at (z, y), painted `paint` (or black). */
export function mirrors(m: CarMesh, s: Shape, z: number, y: number, paint: Look, lod: Lod, size = 1): void {
  const x = surfaceX(s, y - 0.06, z);
  if (lod === 2) {
    m.look(paint);
    for (const sd of [1, -1]) m.quad([sd * x, y - 0.05, z], [sd * x, y + 0.06, z], [sd * (x + 0.2 * size), y + 0.06, z - 0.03], [sd * (x + 0.2 * size), y - 0.05, z - 0.03]);
    return;
  }
  unit(m, [x, y, z], 0, true, spots => {
    const k = lod === 0 ? 2 : 1;
    // the arm, from the door
    m.rbox([0.05 * size, -0.045, -0.01], [0.05 * size, 0.022, 0.035], 0.015, { color: TRIM, gloss: 0.3 }, { k: 1 });
    // the head (painted), its glass facing back, a repeater on its front
    m.rbox([0.15 * size, 0.01, 0], [0.1 * size, 0.075 * size, 0.045 * size], 0.035 * size, paint, { k, yaw: -0.12 });
    m.panel([0.15 * size, 0.01, -0.047 * size], [-1, 0, 0], [0, 1, 0], 0.088 * size, 0.064 * size, 0.03 * size, { color: "#9fb0bd", part: PART.CHROME, gloss: 0.98 }, k);
    if (lod === 0) m.rbox([0.18 * size, -0.04 * size, 0.04 * size], [0.05 * size, 0.008, 0.006], 0.006, lens("#d9822a", PART.IND_L, 0.9), { k: 1, yaw: -0.12 });
    spots.push({ p: [0.2 * size, -0.04 * size, 0.045 * size], dir: [0.6, 0, 0.8], size: 0.1, part: PART.IND_L });
  });
}

/** Door handles on both sides at height y, one for each z. */
export function handles(m: CarMesh, s: Shape, zs: number[], y: number, l: Look, lod: Lod): void {
  if (lod !== 0) return;
  for (const z of zs) {
    const x = surfaceX(s, y, z);
    for (const sd of [1, -1]) {
      m.rbox([sd * (x + 0.006), y, z], [0.012, 0.016, 0.075], 0.011, l, { k: 1 });
      m.rbox([sd * (x - 0.002), y, z], [0.008, 0.026, 0.09], 0.012, { color: "#0d0e10" }, { k: 1 });
    }
  }
}

/** Wipers on the windscreen's foot. */
export function wipers(m: CarMesh, s: Shape, lod: Lod): void {
  if (lod !== 0) return;
  const [z0, z1] = s.d.windshield, len = z1 - z0;
  for (const [x0, x1] of [[-0.06, 0.62], [-0.7, -0.08]] as const) {
    const pts: V3[] = [];
    for (let i = 0; i <= 4; i++) {
      const x = x0 + ((x1 - x0) * i) / 4, z = z1 - 0.1 - len * 0.05 * (i / 4);
      pts.push([x, surfaceY(s, x, z) + 0.012, z]);
    }
    m.tube(pts, 0.008, { color: "#0f1012", gloss: 0.3 }, 4);
  }
}

/** Roof rails, both sides: tubes `h` above the roof at x, from z0 to z1, on feet. */
export function roofRails(m: CarMesh, s: Shape, x: number, h: number, z0: number, z1: number, l: Look, lod: Lod): void {
  if (lod === 2) return;
  for (const sd of [1, -1]) {
    const pts: V3[] = [];
    const n = lod === 0 ? 10 : 4;
    for (let i = 0; i <= n; i++) {
      const z = z0 + ((z1 - z0) * i) / n, t = i / n;
      const lift = h * Math.min(1, Math.min(t, 1 - t) * 7);
      pts.push([sd * x, surfaceY(s, x, z) + 0.01 + lift, z]);
    }
    m.tube(pts, 0.022, l, lod === 0 ? 8 : 4);
  }
}

/** A side step between the arches: (z0, z1) at height y. */
export function sideSteps(m: CarMesh, s: Shape, z0: number, z1: number, y: number, lod: Lod): void {
  if (lod === 2) return;
  const x = surfaceX(s, y + 0.08, (z0 + z1) / 2);
  for (const sd of [1, -1]) {
    m.rbox([sd * (x + 0.02), y, (z0 + z1) / 2], [0.1, 0.025, (z0 - z1) / 2], 0.02, { color: "#2c2e31", gloss: 0.3 }, { k: lod === 0 ? 2 : 1 });
    if (lod === 0) m.rbox([sd * (x + 0.115), y + 0.012, (z0 + z1) / 2], [0.008, 0.014, (z0 - z1) / 2 - 0.03], 0.006, { color: CHROME, part: PART.CHROME }, { k: 1 });
  }
}

/** A grille on the nose: a frame and what's behind it. */
export function grille(m: CarMesh, s: Shape, o: { y: number; w: number; h: number; frame: Look; bars: number; vertical?: boolean; r?: number; depth?: number }, lod: Lod): void {
  const z = surfaceZ(s, 0, o.y, 1) + 0.006;
  const r = o.r ?? 0.04;
  if (lod === 2) { m.zpanel(z, 1, 0, o.y, o.w / 2, o.h / 2, 0, { color: "#141517" }, false, 0); return; }
  const k = lod === 0 ? 2 : 1;
  m.rbox([0, o.y, z - 0.02], [o.w / 2, o.h / 2, 0.03], r, o.frame, { k });
  m.zpanel(z + 0.011, 1, 0, o.y, o.w / 2 - 0.035, o.h / 2 - 0.03, Math.max(0.005, r - 0.025), { color: "#0d0e10" }, false, k);
  if (lod !== 0) return;
  const n = o.bars;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5;
    if (o.vertical) m.rbox([t * (o.w - 0.08), o.y, z + 0.006], [0.009, o.h / 2 - 0.035, 0.008], 0.007, o.frame, { k: 1 });
    else m.rbox([0, o.y + t * (o.h - 0.07), z + 0.006], [o.w / 2 - 0.04, 0.011, 0.008], 0.008, o.frame, { k: 1 });
  }
}

/** A dark panel on an end (lower bumper, an intake): centre y, half sizes. */
function endPanel(m: CarMesh, s: Shape, end: 1 | -1, x: number, y: number, hw: number, hh: number, l: Look, r: number, lod: Lod, pair = false): void {
  const z = surfaceZ(s, x, y, end) + end * 0.004;
  m.zpanel(z, end, x, y, hw, hh, r, l, pair, lod === 0 ? 3 : 1);
}

// ---- the designs ----------------------------------------------------------------------------------

const SUV_PAINT = [WHITE, WHITE, PEARL, SILVER, BLACK, SAND];
const METAL: Record<string, number> = { [WHITE]: 0.05, [PEARL]: 0.35, [SILVER]: 0.8, [GREY]: 0.75, [BLACK]: 0.25, [SAND]: 0.55, [NAVY]: 0.6, [CHAMPAGNE]: 0.7, [RED]: 0.3 };
const metalOf = (c: string) => METAL[c] ?? 0.2;

function suvModern(paint: string): CarPlan {
  const dark = paint === BLACK, wheels: WheelSpot[] = [];
  axle(wheels, 1.52, 0.4, 1.0, 0.99, 0.26, "alloy", dark ? 0.42 : 1);
  axle(wheels, -1.45, 0.4, 1.0, 0.99, 0.26, "alloy", dark ? 0.42 : 1);
  const inner = wheels[0]!.x - 0.13 - 0.045;
  const body: BodyDesign = {
    zf: 2.5, zr: -2.5,
    top: [[2.5, 0.98], [2.46, 1.05], [2.36, 1.09], [2.0, 1.115], [1.5, 1.15], [1.24, 1.165], [1.2, 1.18], [0.98, 1.38], [0.72, 1.62], [0.44, 1.82], [0.28, 1.87], [-0.4, 1.89], [-1.8, 1.885], [-2.24, 1.87], [-2.31, 1.82], [-2.4, 1.4], [-2.44, 1.24], [-2.5, 1.18]],
    belt: [[2.5, 0.99], [2.0, 1.08], [1.2, 1.14], [0.4, 1.16], [-1.0, 1.18], [-2.1, 1.21], [-2.5, 1.19]],
    sill: [[2.5, 0.5], [2.25, 0.42], [1.95, 0.37], [-1.9, 0.37], [-2.2, 0.42], [-2.5, 0.5]],
    half: [[2.5, 0.86], [2.44, 0.92], [2.3, 0.965], [2.0, 0.985], [1.52, 0.99], [0, 0.985], [-1.45, 0.99], [-2.2, 0.978], [-2.44, 0.95], [-2.5, 0.92]],
    roofHalf: [[2.5, 0.8], [1.6, 0.875], [1.2, 0.875], [0.44, 0.8], [-1.0, 0.805], [-2.3, 0.79], [-2.5, 0.86]],
    shoulder: 0.17, tuck: 0.035, rr: 0.085, crown: 0.03, round: [0.1, 0.08],
    arches: [{ z: 1.52, r: 0.4, open: 0.47, inner }, { z: -1.45, r: 0.4, open: 0.47, inner }],
    windshield: [0.4, 1.2], rearGlass: [-2.27, -2.43],
    windows: [[1.18, 0.06], [-0.06, -1.06], [-1.16, -2.18]],
    seams: [1.13, 0.0, -1.11],
    paint, metal: metalOf(paint), pillar: "", cladding: 0.5, bumpers: { front: 0.66, rear: 0.62, reach: 0.44 },
  };
  return {
    key: `suv/modern/${dark ? "dark" : "light"}`, paint, metal: metalOf(paint), body, wheels,
    door: { z0: 1.13, z1: 0.0, y0: 0.5, handle: [0.2, 1.06] },
    extras(m, s, lod) {
      headlamps(m, s, { x0: 0.5, wrap: 0.2, y0: 0.9, y1: 1.03, y0o: 0.93, y1o: 1.05, style: "projector", n: 3, drl: "L" }, lod);
      grille(m, s, { y: 0.83, w: 0.98, h: 0.36, frame: dark ? { color: DARKCHROME, part: PART.CHROME } : { color: CHROME, part: PART.CHROME }, bars: 4 }, lod);
      // the lower bumper: an intake, a silver skid plate, fog lamps at its corners
      endPanel(m, s, 1, 0, 0.6, 0.62, 0.07, { color: "#141517" }, 0.03, lod);
      if (lod < 2) {
        endPanel(m, s, 1, 0, 0.47, 0.42, 0.04, { color: "#a7abaf", gloss: 0.4 }, 0.02, lod);
        endPanel(m, s, 1, 0.76, 0.6, 0.07, 0.035, lens("#e8e6df", PART.LENS), 0.03, lod, true);
      }
      plate(m, s, 1, 0.6, lod);
      // the tail: lamps wrapping round the corners, a strip between on the tailgate, the plate, a spoiler with the stop lamp
      taillamps(m, s, { x0: 0.6, wrap: 0.3, y0: 1.0, y1: 1.17, y0o: 1.02, y1o: 1.19, guide: "C", reverse: "inner" }, lod);
      if (lod < 2) endPanel(m, s, -1, 0, 1.08, 0.48, 0.022, { color: CHROME, part: PART.CHROME }, 0.01, lod);
      plate(m, s, -1, 0.86, lod);
      endPanel(m, s, -1, 0, 0.56, 0.86, 0.07, { color: "#18191b" }, 0.03, lod);
      if (lod < 2) endPanel(m, s, -1, 0.62, 0.5, 0.12, 0.02, lens("#5a080b", PART.TAIL), 0.01, lod, true);
      m.rbox([0, 1.86, -2.3], [0.72, 0.022, 0.1], 0.02, { color: paint, part: PART.PAINT, gloss: metalOf(paint) }, { k: lod === 0 ? 2 : 1, pitch: 0.12 });
      chmsl(m, 1.84, -2.39, 0.36, lod, 0.2);
      mirrors(m, s, 1.04, 1.24, { color: paint, part: PART.PAINT, gloss: metalOf(paint) }, lod, 1.1);
      handles(m, s, [0.2, -0.9], 1.06, dark ? { color: paint, part: PART.PAINT } : { color: CHROME, part: PART.CHROME }, lod);
      wipers(m, s, lod);
      roofRails(m, s, 0.69, 0.05, 0.25, -2.1, { color: dark ? "#2a2c2f" : "#aeb2b6", gloss: 0.5 }, lod);
      sideSteps(m, s, 1.0, -0.98, 0.33, lod);
      if (lod === 0) m.rbox([0, 1.915, -1.95], [0.035, 0.03, 0.09], 0.03, { color: paint, part: PART.PAINT }, { k: 2 });
    },
  };
}

function suvOld(paint: string): CarPlan {
  const wheels: WheelSpot[] = [];
  axle(wheels, 1.5, 0.41, 0.97, 0.95, 0.26, "steel", paint === BLACK ? 0.5 : 1);
  axle(wheels, -1.4, 0.41, 0.97, 0.95, 0.26, "steel", paint === BLACK ? 0.5 : 1);
  const inner = wheels[0]!.x - 0.13 - 0.045;
  const stripe = paint === SAND ? "#7b5a34" : paint === BLACK ? "#8a8d91" : "#b08d5a";
  const body: BodyDesign = {
    zf: 2.38, zr: -2.3,
    top: [[2.38, 1.0], [2.34, 1.07], [2.2, 1.1], [1.6, 1.12], [1.06, 1.14], [1.02, 1.16], [0.84, 1.72], [0.76, 1.8], [0.6, 1.815], [-2.12, 1.82], [-2.2, 1.8], [-2.25, 1.6], [-2.28, 1.22], [-2.3, 1.14]],
    belt: [[2.38, 0.98], [1.6, 1.1], [1.0, 1.13], [-2.3, 1.13]],
    sill: [[2.38, 0.46], [2.1, 0.42], [-1.95, 0.42], [-2.3, 0.46]],
    half: [[2.38, 0.925], [2.25, 0.95], [-2.2, 0.95], [-2.3, 0.94]],
    roofHalf: [[2.38, 0.86], [1.02, 0.88], [0.76, 0.86], [-2.2, 0.865], [-2.3, 0.88]],
    shoulder: 0.14, tuck: 0.02, rr: 0.05, crown: 0.016, round: [0.06, 0.05],
    arches: [{ z: 1.5, r: 0.41, open: 0.48, inner }, { z: -1.4, r: 0.41, open: 0.48, inner }],
    windshield: [0.78, 1.02], rearGlass: [-2.2, -2.28],
    windows: [[0.98, -0.06], [-0.16, -1.14], [-1.24, -2.14]],
    seams: [1.02, -0.11, -1.19],
    paint, metal: metalOf(paint), pillar: paint, sideSplits: [0.86, 0.98],
    zone: (zone, _z, y) => (zone === "side" || zone === "shoulder") && y > 0.86 && y < 0.98 ? { color: stripe, gloss: 0.2 } : undefined,
  };
  return {
    key: `suv/old/${paint === BLACK ? "dark" : paint === SAND ? "sand" : "light"}`, paint, metal: metalOf(paint), body, wheels,
    door: { z0: 1.02, z1: -0.11, y0: 0.5, handle: [0.08, 1.02] },
    extras(m, s, lod) {
      const bar: Look = paint === BLACK ? { color: TRIM, gloss: 0.3 } : { color: CHROME, part: PART.CHROME };
      // twin round lamps in a bright bezel each side, a black grille of slats between
      headlamps(m, s, { x0: 0.46, wrap: 0.03, y0: 0.77, y1: 0.96, style: "round", n: 2, drl: "none" }, lod);
      grille(m, s, { y: 0.86, w: 0.86, h: 0.24, frame: { color: paint === BLACK ? TRIM : "#8b8f93", part: PART.CHROME }, bars: 9, vertical: true, r: 0.02 }, lod);
      // bar bumpers
      m.rbox([0, 0.5, 2.43], [0.98, 0.1, 0.07], 0.05, bar, { k: lod === 0 ? 2 : 1 });
      m.rbox([0, 0.5, -2.35], [0.98, 0.1, 0.07], 0.05, bar, { k: lod === 0 ? 2 : 1 });
      plate(m, s, 1, 0.5, lod, 2.5);
      taillamps(m, s, { x0: 0.74, wrap: 0.08, y0: 0.7, y1: 1.06, guide: "plain", reverse: "below" }, lod);
      plate(m, s, -1, 0.74, lod);
      chmsl(m, 1.74, -2.27, 0.3, lod);
      // the spare on the back door
      if (lod < 2) {
        m.lathe([0.2, 1.02, -2.33], [0, 0, -1], [[0.34, 0], [0.37, 0.04], [0.37, 0.17], [0.34, 0.21], [0.2, 0.215], [0, 0.22]], lod === 0 ? 16 : 8, i => (i < 4 ? { color: "#191a1c" } : { color: paint, part: PART.PAINT, gloss: metalOf(paint) }));
      } else m.zpanel(-2.5, -1, 0.2, 1.02, 0.36, 0.36, 0.2, { color: "#191a1c" }, false, 1);
      mirrors(m, s, 0.92, 1.2, { color: TRIM, gloss: 0.3 }, lod, 1.1);
      handles(m, s, [0.08, -0.98], 1.02, { color: CHROME, part: PART.CHROME }, lod);
      wipers(m, s, lod);
      // a roof rack
      if (lod < 2) {
        for (const sd of [1, -1]) m.tube([[sd * 0.74, 1.9, 0.5], [sd * 0.74, 1.9, -1.9]], 0.022, { color: TRIM }, 4);
        for (const z of [0.4, -0.7, -1.8]) m.tube([[-0.74, 1.9, z], [0.74, 1.9, z]], 0.018, { color: TRIM }, 4);
        for (const z of [0.5, -1.9]) for (const sd of [1, -1]) m.rbox([sd * 0.74, 1.86, z], [0.02, 0.04, 0.02], 0.01, { color: TRIM }, { k: 1 });
      }
    },
  };
}

function crewPickup(paint: string): CarPlan {
  const dark = paint === BLACK, wheels: WheelSpot[] = [];
  axle(wheels, 1.82, 0.41, 1.01, 1.0, 0.26, "alloy", dark ? 0.42 : 1);
  axle(wheels, -1.62, 0.41, 1.01, 1.0, 0.26, "alloy", dark ? 0.42 : 1);
  const inner = wheels[0]!.x - 0.13 - 0.045;
  const common = { half: [[2.85, 0.86], [2.78, 0.93], [2.6, 0.98], [1.82, 1.0], [-2.85, 1.0]] as [number, number][], shoulder: 0.2, tuck: 0.03, rr: 0.08, crown: 0.025, paint, metal: metalOf(paint), cladding: 0.48, flares: true };
  const body: BodyDesign = {
    ...common, zf: 2.85, zr: -0.6,
    top: [[2.85, 1.02], [2.8, 1.11], [2.6, 1.16], [1.9, 1.2], [1.56, 1.215], [1.52, 1.23], [1.25, 1.5], [1.0, 1.77], [0.86, 1.85], [0.6, 1.875], [-0.45, 1.875], [-0.6, 1.86]],
    belt: [[2.85, 1.02], [1.52, 1.18], [-0.6, 1.22]],
    sill: [[2.85, 0.52], [2.55, 0.43], [2.25, 0.4], [-0.6, 0.4]],
    roofHalf: [[2.85, 0.8], [1.6, 0.87], [0.9, 0.8], [-0.6, 0.8]],
    round: [0.1, 0.04],
    arches: [{ z: 1.82, r: 0.41, open: 0.48, inner }],
    windshield: [0.9, 1.52], rearGlass: null,
    windows: [[1.5, 0.43], [0.29, -0.48]],
    seams: [1.5, 0.36, -0.56],
    pillar: "", cabBack: true, bumpers: { front: 0.66, rear: 0, reach: 0.4 },
  };
  const bed: BodyDesign = {
    ...common, zf: -0.64, zr: -2.85,
    top: [[-0.64, 1.22], [-2.85, 1.22]], belt: [[-0.64, 1.22], [-2.85, 1.22]],
    sill: [[-0.64, 0.4], [-2.5, 0.42], [-2.85, 0.5]],
    roofHalf: [[-0.64, 0.95], [-2.85, 0.95]],
    round: [0.01, 0.04],
    arches: [{ z: -1.62, r: 0.41, open: 0.48, inner }],
    windshield: [-9, -9], rearGlass: null, windows: [], seams: [-2.8],
    bed: { floor: 0.82, wall: 0.06, liner: "#2a2b2d" },
  };
  return {
    key: `pickup/crew/${dark ? "dark" : "light"}`, paint, metal: metalOf(paint), body, bed, wheels,
    door: { z0: 1.5, z1: 0.36, y0: 0.5, handle: [0.6, 1.1] },
    extras(m, s, lod, b) {
      headlamps(m, s, { x0: 0.56, wrap: 0.22, y0: 0.9, y1: 1.06, y0o: 0.94, y1o: 1.08, style: "projector", n: 2, drl: "L" }, lod);
      grille(m, s, { y: 0.84, w: 1.06, h: 0.42, frame: dark ? { color: DARKCHROME, part: PART.CHROME } : { color: CHROME, part: PART.CHROME }, bars: 2 }, lod);
      if (lod < 2) m.rbox([0, 0.84, surfaceZ(s, 0, 0.84, 1) + 0.03], [0.5, 0.05, 0.02], 0.02, dark ? { color: DARKCHROME, part: PART.CHROME } : { color: CHROME, part: PART.CHROME }, { k: lod === 0 ? 2 : 1 });
      endPanel(m, s, 1, 0, 0.58, 0.8, 0.07, { color: "#141517" }, 0.03, lod);
      plate(m, s, 1, 0.58, lod);
      // the cab's back window, and the stop lamp over it
      const zb = -0.6 - 0.004;
      m.zpanel(zb, -1, 0, 1.53, 0.62, 0.2, 0.05, { color: GLASS_TINT, part: PART.GLASS }, false, lod === 0 ? 3 : 1);
      chmsl(m, 1.8, zb - 0.01, 0.26, lod);
      if (b) {
        // the tail lamps, tall on the bed's corners; the tailgate's handle; the bumper with the plate
        taillamps(m, b, { x0: 0.84, wrap: 0.06, y0: 0.78, y1: 1.18, guide: "C", reverse: "inner" }, lod);
        if (lod === 0) m.rbox([0, 1.12, -2.86], [0.12, 0.02, 0.012], 0.01, { color: "#111214" }, { k: 1 });
        const bump: Look = dark ? { color: TRIM, gloss: 0.3 } : { color: CHROME, part: PART.CHROME };
        m.rbox([0, 0.52, -2.88], [0.99, 0.1, 0.08], 0.05, bump, { k: lod === 0 ? 2 : 1 });
        plate(m, b, -1, 0.53, lod, -2.97);
      }
      mirrors(m, s, 1.38, 1.27, dark ? { color: paint, part: PART.PAINT } : { color: TRIM, gloss: 0.3 }, lod, 1.25);
      handles(m, s, [0.6, -0.35], 1.1, dark ? { color: paint, part: PART.PAINT } : { color: CHROME, part: PART.CHROME }, lod);
      wipers(m, s, lod);
      sideSteps(m, s, 1.28, -1.08, 0.35, lod);
    },
  };
}

function workPickup(paint: string, frame: boolean): CarPlan {
  const wheels: WheelSpot[] = [];
  axle(wheels, 1.6, 0.35, 0.87, 0.86, 0.26, "steel");
  axle(wheels, -1.5, 0.35, 0.87, 0.86, 0.26, "steel");
  const inner = wheels[0]!.x - 0.13 - 0.04;
  const common = { half: [[2.5, 0.74], [2.44, 0.8], [2.3, 0.845], [1.6, 0.86], [-2.56, 0.86]] as [number, number][], shoulder: 0.16, tuck: 0.025, rr: 0.07, crown: 0.02, paint, metal: metalOf(paint) };
  const body: BodyDesign = {
    ...common, zf: 2.5, zr: 0.12,
    top: [[2.5, 0.84], [2.45, 0.92], [2.2, 0.97], [1.5, 1.01], [1.34, 1.02], [1.3, 1.04], [1.1, 1.33], [0.9, 1.56], [0.74, 1.615], [0.24, 1.62], [0.12, 1.6]],
    belt: [[2.5, 0.85], [1.3, 1.0], [0.12, 1.04]],
    sill: [[2.5, 0.42], [2.2, 0.36], [0.12, 0.36]],
    roofHalf: [[2.5, 0.72], [1.3, 0.77], [0.8, 0.72], [0.12, 0.72]],
    round: [0.09, 0.03],
    arches: [{ z: 1.6, r: 0.35, open: 0.41, inner }],
    windshield: [0.8, 1.3], rearGlass: null,
    windows: [[1.27, 0.21]],
    seams: [1.28, 0.16],
    pillar: paint, cabBack: true, bumpers: { front: 0.52, rear: 0, reach: 0.3 },
  };
  const bed: BodyDesign = {
    ...common, zf: 0.1, zr: -2.56,
    top: [[0.1, 1.0], [-2.56, 1.0]], belt: [[0.1, 1.0], [-2.56, 1.0]],
    sill: [[0.1, 0.36], [-2.3, 0.37], [-2.56, 0.42]],
    roofHalf: [[0.1, 0.8], [-2.56, 0.8]],
    round: [0.01, 0.03],
    arches: [{ z: -1.5, r: 0.35, open: 0.41, inner }],
    windshield: [-9, -9], rearGlass: null, windows: [], seams: [-2.52],
    bed: { floor: 0.7, wall: 0.05, liner: "#4a4a48" },
  };
  return {
    key: `pickup/work/${paint}/${frame ? 1 : 0}`, paint, metal: metalOf(paint), body, bed, wheels,
    door: { z0: 1.28, z1: 0.16, y0: 0.42, handle: [0.32, 0.92] },
    extras(m, s, lod, b) {
      headlamps(m, s, { x0: 0.46, wrap: 0.16, y0: 0.68, y1: 0.82, y0o: 0.7, y1o: 0.84, style: "rect", n: 1, drl: "none" }, lod);
      grille(m, s, { y: 0.72, w: 0.72, h: 0.2, frame: { color: "#2a2b2e", gloss: 0.3 }, bars: 3, r: 0.03 }, lod);
      endPanel(m, s, 1, 0, 0.5, 0.78, 0.06, { color: "#5d6165" }, 0.03, lod);
      plate(m, s, 1, 0.5, lod);
      const zb = 0.12 - 0.004;
      m.zpanel(zb, -1, 0, 1.36, 0.58, 0.17, 0.04, { color: GLASS_TINT, part: PART.GLASS }, false, lod === 0 ? 3 : 1);
      if (b) {
        taillamps(m, b, { x0: 0.72, wrap: 0.05, y0: 0.66, y1: 0.97, guide: "plain", reverse: "below" }, lod);
        m.rbox([0, 0.45, -2.6], [0.86, 0.08, 0.06], 0.04, { color: "#6a6e72" }, { k: lod === 0 ? 2 : 1 });
        plate(m, b, -1, 0.62, lod);
        if (frame && lod < 2) {
          const steel: Look = { color: "#5d6368", gloss: 0.3 };
          for (const z of [-0.02, -2.44]) {
            m.tube([[0.8, 1.0, z], [0.8, 1.78, z], [-0.8, 1.78, z], [-0.8, 1.0, z]], 0.03, steel, 4);
          }
          for (const sd of [1, -1]) m.tube([[sd * 0.8, 1.78, -0.02], [sd * 0.8, 1.78, -2.44]], 0.03, steel, 4);
        }
      }
      mirrors(m, s, 1.18, 1.08, { color: TRIM, gloss: 0.3 }, lod);
      handles(m, s, [0.32], 0.92, { color: TRIM }, lod);
      wipers(m, s, lod);
    },
  };
}

/** The saloon: `doors` paints its doors (a taxi's), `sign` puts a lit box on the roof. */
function saloon(paint: string, key: string, doors?: string, sign?: string): CarPlan {
  const wheels: WheelSpot[] = [];
  axle(wheels, 1.48, 0.33, 0.925, 0.91, 0.22, "alloy");
  axle(wheels, -1.42, 0.33, 0.925, 0.91, 0.22, "alloy");
  const inner = wheels[0]!.x - 0.11 - 0.04;
  const body: BodyDesign = {
    zf: 2.43, zr: -2.43,
    top: [[2.43, 0.7], [2.38, 0.765], [2.24, 0.805], [1.7, 0.86], [1.1, 0.915], [1.04, 0.93], [0.7, 1.13], [0.36, 1.35], [0.2, 1.415], [0.0, 1.44], [-0.4, 1.448], [-0.82, 1.42], [-1.0, 1.37], [-1.4, 1.14], [-1.72, 1.0], [-1.85, 0.985], [-2.2, 0.975], [-2.36, 0.95], [-2.43, 0.89]],
    belt: [[2.43, 0.68], [2.2, 0.77], [1.04, 0.885], [0.4, 0.93], [-1.0, 0.975], [-1.8, 0.985], [-2.43, 0.9]],
    sill: [[2.43, 0.32], [2.1, 0.27], [-2.05, 0.28], [-2.43, 0.34]],
    half: [[2.43, 0.74], [2.39, 0.8], [2.3, 0.86], [2.1, 0.9], [1.48, 0.925], [0.3, 0.915], [-1.42, 0.925], [-2.1, 0.91], [-2.33, 0.86], [-2.43, 0.78]],
    roofHalf: [[2.43, 0.66], [1.6, 0.79], [1.05, 0.8], [0.2, 0.655], [-0.5, 0.67], [-1.0, 0.65], [-1.72, 0.8], [-2.43, 0.74]],
    shoulder: 0.13, tuck: 0.05, rr: 0.07, crown: 0.035, round: [0.13, 0.12],
    arches: [{ z: 1.48, r: 0.33, open: 0.385, inner }, { z: -1.42, r: 0.33, open: 0.385, inner }],
    windshield: [0.18, 1.04], rearGlass: [-0.95, -1.74],
    windows: [[0.98, -0.32], [-0.42, -1.3]],
    seams: [1.04, -0.37, -1.03],
    paint, metal: metalOf(paint), pillar: "", bumpers: { front: 0.42, rear: 0.38, reach: 0.3 },
    zone: doors ? (zone, z, y) => (zone === "side" || zone === "shoulder") && z < 1.03 && z > -1.02 && y > 0.36 ? { color: doors, gloss: 0.2 } : undefined : undefined,
  };
  return {
    key, paint, metal: metalOf(paint), body, wheels,
    door: { z0: 1.04, z1: -0.37, y0: 0.34, handle: [0.12, 0.84] },
    extras(m, s, lod) {
      headlamps(m, s, { x0: 0.42, wrap: 0.3, y0: 0.62, y1: 0.72, y0o: 0.68, y1o: 0.76, style: "projector", n: 2, drl: "J" }, lod);
      // a slim upper grille between the lamps, a wide lower one under
      grille(m, s, { y: 0.66, w: 0.66, h: 0.09, frame: { color: "#1b1c1f", gloss: 0.8 }, bars: 1, r: 0.03 }, lod);
      grille(m, s, { y: 0.42, w: 1.12, h: 0.2, frame: { color: "#1b1c1f", gloss: 0.5 }, bars: 4, r: 0.05 }, lod);
      if (lod < 2) endPanel(m, s, 1, 0.72, 0.4, 0.06, 0.04, { color: "#111214" }, 0.03, lod, true);
      plate(m, s, 1, 0.42, lod);
      taillamps(m, s, { x0: 0.36, wrap: 0.28, y0: 0.8, y1: 0.93, y0o: 0.82, y1o: 0.92, guide: "C", reverse: "inner" }, lod);
      if (lod < 2) endPanel(m, s, -1, 0, 0.85, 0.3, 0.012, { color: CHROME, part: PART.CHROME }, 0.006, lod);
      plate(m, s, -1, 0.66, lod);
      endPanel(m, s, -1, 0, 0.36, 0.78, 0.05, { color: "#18191b" }, 0.02, lod);
      chmsl(m, 1.355, -1.005, 0.4, lod, 0.6);
      mirrors(m, s, 0.86, 0.98, { color: paint, part: PART.PAINT, gloss: metalOf(paint) }, lod);
      handles(m, s, [0.12, -0.92], 0.84, { color: paint, part: PART.PAINT, gloss: metalOf(paint) }, lod);
      wipers(m, s, lod);
      if (lod === 0) m.rbox([0, 1.47, -0.72], [0.03, 0.03, 0.08], 0.03, { color: TRIM, gloss: 0.5 }, { k: 2 });
      if (sign) {
        m.rbox([0, 1.47, -0.3], [0.33, 0.012, 0.13], 0.01, { color: TRIM }, { k: 1 });
        if (lod < 2) m.rbox([0, 1.565, -0.3], [0.29, 0.085, 0.1], 0.04, { color: sign, part: PART.SIGN, glow: 1 }, { k: lod === 0 ? 2 : 1 });
        else m.box([0, 1.565, -0.3], [0.29, 0.085, 0.1], { color: sign, part: PART.SIGN, glow: 1 });
      }
    },
  };
}

const VAN_STRIPE = ["", "#1f5fa8", "#d2402a"];

function van(variant: number): CarPlan {
  const stripe = VAN_STRIPE[variant % 3]!, wheels: WheelSpot[] = [];
  axle(wheels, 1.5, 0.33, 0.865, 0.85, 0.21, "steel");
  axle(wheels, -1.3, 0.33, 0.865, 0.85, 0.21, "steel");
  const inner = wheels[0]!.x - 0.105 - 0.04;
  const body: BodyDesign = {
    zf: 2.35, zr: -2.35,
    top: [[2.35, 0.9], [2.3, 1.0], [2.25, 1.06], [2.2, 1.1], [1.95, 1.6], [1.76, 1.88], [1.6, 1.95], [1.2, 1.975], [-2.25, 1.975], [-2.33, 1.94], [-2.35, 1.86]],
    belt: [[2.35, 0.9], [2.2, 1.07], [1.0, 1.1], [-2.35, 1.12]],
    sill: [[2.35, 0.32], [2.1, 0.3], [-2.0, 0.3], [-2.35, 0.34]],
    half: [[2.35, 0.8], [2.2, 0.845], [1.5, 0.85], [-2.35, 0.85]],
    roofHalf: [[2.35, 0.74], [2.2, 0.74], [1.7, 0.76], [-2.35, 0.78]],
    shoulder: 0.14, tuck: 0.02, rr: 0.1, crown: 0.02, round: [0.08, 0.06],
    arches: [{ z: 1.5, r: 0.33, open: 0.39, inner }, { z: -1.3, r: 0.33, open: 0.39, inner }],
    windshield: [1.7, 2.2], rearGlass: null,
    windows: [[2.0, 0.95]],
    seams: [2.02, 0.92, -0.12],
    paint: WHITE, metal: 0.05, pillar: "", sideSplits: [0.78, 1.0], bandSplits: [1.25, 1.7], bumpers: { front: 0.5, rear: 0.48, reach: 0.25 },
    zone: stripe ? (zone, z, y) => ((zone === "side" || zone === "shoulder") && y > 0.78 && y < 1.0) || (zone === "glass" && y > 1.25 && y < 1.7 && z < 0.6 && z > -2.0) ? { color: stripe } : undefined : undefined,
  };
  return {
    key: `van/${variant % 3}`, paint: WHITE, metal: 0.05, body, wheels,
    extras(m, s, lod) {
      headlamps(m, s, { x0: 0.42, wrap: 0.12, y0: 0.76, y1: 0.92, style: "rect", n: 2, drl: "none" }, lod);
      grille(m, s, { y: 0.8, w: 0.7, h: 0.12, frame: { color: TRIM, gloss: 0.3 }, bars: 2, r: 0.02 }, lod);
      endPanel(m, s, 1, 0, 0.42, 0.8, 0.09, { color: "#5d6165" }, 0.03, lod);
      plate(m, s, 1, 0.44, lod);
      taillamps(m, s, { x0: 0.68, wrap: 0.06, y0: 0.64, y1: 1.1, guide: "plain", reverse: "below" }, lod);
      // the back doors' windows, their seam, the plate
      m.zpanel(surfaceZ(s, 0.3, 1.5, -1) - 0.006, -1, 0.34, 1.5, 0.3, 0.24, 0.04, { color: GLASS_TINT, part: PART.GLASS }, true, lod === 0 ? 3 : 1);
      if (lod === 0) m.zpanel(surfaceZ(s, 0, 1.1, -1) - 0.006, -1, 0, 1.1, 0.006, 0.72, 0, { color: "#2a2b2f" }, false, 0);
      plate(m, s, -1, 0.72, lod);
      endPanel(m, s, -1, 0, 0.42, 0.82, 0.08, { color: "#5d6165" }, 0.03, lod);
      chmsl(m, 1.92, -2.36, 0.3, lod);
      mirrors(m, s, 1.86, 1.2, { color: TRIM, gloss: 0.3 }, lod, 1.3);
      handles(m, s, [1.05, -0.05], 1.0, { color: TRIM }, lod);
      wipers(m, s, lod);
    },
  };
}

const BUS_LIVERY = ["#1c4f9c", "#c8202a", "#ec7a1c"];

function bus(variant: number): CarPlan {
  const v = variant % 3, wheels: WheelSpot[] = [];
  axle(wheels, 3.35, 0.5, 1.28, 1.275, 0.3, "truck");
  axle(wheels, -2.95, 0.5, 1.28, 1.275, 0.3, "truck");
  const inner = wheels[0]!.x - 0.15 - 0.04;
  // the windows (z ranges) on the left; the right has two doors where the 1st and 4th windows are
  const panes: [number, number][] = [];
  for (let i = 0; i < 7; i++) panes.push([4.62 - i * 1.5, 4.62 - i * 1.5 - 1.3]);
  const doorsAt: [number, number][] = [[4.62, 3.32], [0.12, -1.18]];
  const livery = (z: number, y: number): string | undefined => {
    if (v === 0) return y > 0.74 && y < 0.98 ? "#6fb3e0" : y >= 0.98 && y < 1.36 ? BUS_LIVERY[0] : undefined;
    if (v === 1) { const t = (z - 4.0) / 10, cut = 0.44 + (1.36 - 0.44) * Math.max(0, Math.min(1, -t)); return y < 1.36 && y < cut + 0.3 && z < 4.0 ? (y > cut - 0.2 ? "#1e8a4c" : "#c8202a") : undefined; }
    return y > 0.42 && y < 0.96 ? "#ec7a1c" : y >= 0.96 && y < 1.14 ? "#f5c518" : y > 2.66 && y < 2.92 ? "#ec7a1c" : undefined;
  };
  const body: BodyDesign = {
    zf: 6.0, zr: -6.0,
    top: [[6.0, 1.26], [5.98, 1.32], [5.92, 2.6], [5.86, 2.94], [5.7, 3.08], [5.4, 3.1], [-5.8, 3.1], [-5.95, 3.04], [-6.0, 2.9]],
    belt: [[6.0, 1.26], [5.9, 1.36], [-6.0, 1.36]],
    sill: [[6.0, 0.4], [5.6, 0.36], [-5.4, 0.38], [-6.0, 0.42]],
    half: [[6.0, 1.24], [5.8, 1.275], [-6.0, 1.275]],
    roofHalf: [[6.0, 1.1], [5.8, 1.12], [-6.0, 1.12]],
    shoulder: 0.5, tuck: 0.02, rr: 0.16, crown: 0.03, round: [0.1, 0.1],
    arches: [{ z: 3.35, r: 0.5, open: 0.6, inner }, { z: -2.95, r: 0.5, open: 0.6, inner }],
    windshield: [5.85, 5.99], rearGlass: null,
    windows: [], seams: [],
    paint: WHITE, metal: 0.05, sideSplits: [0.42, 0.74, 0.96, 0.98, 1.14], bandSplits: [1.46, 2.56, 2.66, 2.92],
    zone: (zone, z, y, side) => {
      const door = side < 0 && doorsAt.some(([a, b]) => z < a && z > b);
      if (door && y > 0.42 && (zone === "side" || zone === "shoulder" || zone === "trim" || zone === "glass")) return { color: "#2c363c", part: PART.GLASS };
      if (zone === "glass" && y > 1.46 && y < 2.56) {
        const pane = panes.some(([a, b]) => z < a && z > b) || z > 4.8;
        return pane ? { color: "#46565f", part: PART.GLASS, glow: 0.5 } : { color: "#2a2c2f" };
      }
      if (zone === "side" || zone === "shoulder" || zone === "trim" || zone === "glass") { const c = livery(z, y); if (c) return { color: c, gloss: 0.3 }; }
      return undefined;
    },
  };
  return {
    key: `bus/${v}`, paint: WHITE, metal: 0.05, body, wheels,
    extras(m, s, lod) {
      // the destination board over the windscreen
      m.zpanel(5.92, 1, 0, 2.78, 0.95, 0.11, 0.02, { color: "#ffab2e", part: PART.SIGN, glow: 1 }, false, 1);
      headlamps(m, s, { x0: 0.78, wrap: 0.05, y0: 0.64, y1: 0.82, style: "rect", n: 2, drl: "top" }, lod);
      endPanel(m, s, 1, 0, 0.5, 1.2, 0.1, { color: TRIM }, 0.04, lod);
      plate(m, s, 1, 0.98, lod);
      taillamps(m, s, { x0: 0.98, wrap: 0.06, y0: 0.95, y1: 1.5, guide: "plain", reverse: "below" }, lod);
      m.zpanel(surfaceZ(s, 0, 2.15, -1) - 0.006, -1, 0, 2.15, 0.9, 0.45, 0.06, { color: GLASS_TINT, part: PART.GLASS }, false, lod === 0 ? 3 : 1);
      chmsl(m, 2.7, -6.01, 0.5, lod);
      plate(m, s, -1, 0.9, lod);
      endPanel(m, s, -1, 0, 0.5, 1.2, 0.1, { color: TRIM }, 0.04, lod);
      // the air conditioning on the roof
      m.rbox([0, 3.2, -1.2], [0.95, 0.12, 1.6], 0.1, { color: "#dcdad3" }, { k: lod === 0 ? 2 : 1 });
      // mirrors on stalks
      if (lod < 2) for (const sd of [1, -1]) {
        m.tube([[sd * 1.22, 2.86, 5.9], [sd * 1.45, 2.8, 6.1], [sd * 1.5, 2.55, 6.15]], 0.03, { color: TRIM }, 4);
        m.rbox([sd * 1.5, 2.3, 6.15], [0.1, 0.24, 0.04], 0.04, { color: TRIM, gloss: 0.3 }, { k: 1 });
      }
    },
  };
}

// ---- the lorries -----------------------------------------------------------------------------------

/**
 * A cab-over lorry's cab (Isuzu NPR / Mitsubishi Canter class, and the bigger ones the water tankers
 * are built on): the flat, nearly upright face with the big windscreen over the grille, the doors over
 * the front wheels, the roof's rounded edges; it ends at the cab's back (`zb`), the chassis behind.
 */
function cabOver(o: { zf: number; zb: number; hw: number; roof: number; sill: number; axle: number; r: number; inner: number; paint: string }): BodyDesign {
  const { zf, zb, hw, roof: H, sill } = o, foot = H * 0.55, wsTop = H * 0.91;
  return {
    zf, zr: zb,
    top: [[zf, foot - 0.07], [zf - 0.03, foot], [zf - 0.2, wsTop], [zf - 0.3, H - 0.025], [zf - 0.5, H], [zb + 0.08, H], [zb, H - 0.04]],
    belt: [[zf, foot - 0.03], [zf - 0.3, foot + 0.06], [zb, foot + 0.09]],
    sill: [[zf, sill + 0.03], [zf - 0.3, sill], [zb, sill]],
    half: [[zf, hw - 0.05], [zf - 0.2, hw - 0.01], [zb, hw]],
    roofHalf: [[zf, hw - 0.13], [zf - 0.3, hw - 0.1], [zb, hw - 0.1]],
    shoulder: 0.14, tuck: 0.02, rr: 0.09, crown: 0.025, round: [0.1, 0.03],
    arches: [{ z: o.axle, r: o.r, open: o.r + 0.09, inner: o.inner }],
    windshield: [zf - 0.24, zf - 0.035], rearGlass: null,
    windows: [[zf - 0.32, zb + 0.42]],
    seams: [zf - 0.27, zb + 0.32],
    paint: o.paint, metal: metalOf(o.paint), pillar: "", cabBack: true, sideSplits: [foot - 0.5],
    bumpers: { front: foot * 0.5, rear: 0, reach: 0.22 },
  };
}

/** A cab-over's lamps, grille, plate, mirrors on stalks, handles and wipers (its face at `zf`, `foot` the windscreen's). */
function cabBits(m: CarMesh, s: Shape, lod: Lod, hw: number, foot: number, zf: number): void {
  headlamps(m, s, { x0: hw - 0.42, wrap: 0.05, y0: foot * 0.5, y1: foot * 0.5 + 0.17, style: "rect", n: 2, drl: "none" }, lod);
  grille(m, s, { y: foot * 0.78, w: hw * 1.1, h: 0.16, frame: { color: TRIM, gloss: 0.3 }, bars: 3, r: 0.03 }, lod);
  endPanel(m, s, 1, 0, foot * 0.28, hw - 0.05, 0.12, { color: "#3a3c40" }, 0.03, lod);
  plate(m, s, 1, foot * 0.28, lod);
  if (lod < 2) for (const sd of [1, -1]) {
    // the big mirrors on their stalks, by the windscreen's pillars
    const x = surfaceX(s, foot + 0.3, zf - 0.2);
    m.tube([[sd * x, foot + 0.25, zf - 0.22], [sd * (x + 0.2), foot + 0.3, zf - 0.12], [sd * (x + 0.24), foot + 0.55, zf - 0.1]], 0.02, { color: TRIM }, 4);
    m.rbox([sd * (x + 0.25), foot + 0.62, zf - 0.1], [0.05, 0.19, 0.03], 0.02, { color: TRIM, gloss: 0.3 }, { k: 1 });
    m.zpanel(zf - 0.135, -1, sd * (x + 0.25), foot + 0.62, 0.04, 0.17, 0.015, { color: "#9fb0bd", part: PART.CHROME, gloss: 0.98 }, false, 1);
  }
  handles(m, s, [zf - 0.45], foot + 0.02, { color: TRIM }, lod);
  wipers(m, s, lod);
}

/** a lorry's rear lamps on its back cross-member at z (x out from the middle, y high), with their glow */
function lorryTail(m: CarMesh, z: number, x: number, y: number, lod: Lod): void {
  const k = lod === 0 ? 2 : 1;
  for (const sd of [1, -1]) {
    m.rbox([sd * x, y, z], [0.16, 0.06, 0.03], 0.02, lens("#6a0a0d", PART.TAIL, 0.9), { k });
    if (lod < 2) m.rbox([sd * (x - 0.22), y, z], [0.05, 0.05, 0.025], 0.02, lens("#c9761d", sd > 0 ? PART.IND_L : PART.IND_R, 0.9), { k: 1 });
    m.lamps.push({ p: [sd * x, y, z - 0.04], dir: [0, 0, -1], size: 0.34, part: PART.TAIL });
    m.lamps.push({ p: [sd * (x - 0.22), y, z - 0.03], dir: [0, 0, -1], size: 0.14, part: sd > 0 ? PART.IND_L : PART.IND_R });
  }
}

/** A tank lying along z from z0 back to z1, its middle at height cy: rx across, ry high, its ends dished (or, `ends` false, a band round one). */
function tank(m: CarMesh, z0: number, z1: number, cy: number, rx: number, ry: number, l: Look, seg: number, ends = true): void {
  const L = z0 - z1, v0 = m.vertCount;
  const prof: [number, number][] = ends
    ? [[0, -0.001], [rx * 0.55, 0.035], [rx * 0.86, 0.11], [rx * 0.98, 0.22], [rx, 0.32], [rx, L - 0.32], [rx * 0.98, L - 0.22], [rx * 0.86, L - 0.11], [rx * 0.55, L - 0.035], [0, L + 0.001]]
    : [[rx, 0], [rx, L]];
  m.lathe([0, cy, z1], [0, 0, 1], prof, seg, l);
  // (round, then squashed: wider than it's tall)
  const k = ry / rx;
  for (let i = v0; i < m.vertCount; i++) {
    m.pos[i * 3 + 1] = cy + (m.pos[i * 3 + 1]! - cy) * k;
    const nx = m.nor[i * 3]!, ny = m.nor[i * 3 + 1]! / k, nz = m.nor[i * 3 + 2]!, n = Math.hypot(nx, ny, nz) || 1;
    m.nor[i * 3] = nx / n; m.nor[i * 3 + 1] = ny / n; m.nor[i * 3 + 2] = nz / n;
  }
}

/** a lorry's back axle: its wheels doubled up (an outer and an inner each side) */
function duals(out: WheelSpot[], z: number, r: number, outer: number, w: number): void {
  for (const s of [1, -1]) for (const x of [outer - w / 2, outer - w * 1.55]) out.push({ x: s * x, z, radius: r, width: w, front: false, style: "truck", side: s, shade: 1 });
}

const FLATBED_PAINT = [WHITE, WHITE, "#2a5d8f"];

/** The medium truck with a flat dropside bed: empty, under a blue tarpaulin, or stacked with sacks and blocks. */
function flatbedTruck(variant: number): CarPlan {
  const v = variant % 3, paint = FLATBED_PAINT[v]!, wheels: WheelSpot[] = [];
  axle(wheels, 2.35, 0.42, 1.06, 1.02, 0.28, "truck");
  duals(wheels, -1.75, 0.42, 1.1, 0.26);
  const inner = wheels[0]!.x - 0.14 - 0.04;
  const zf = 3.36, zb = 1.78, hw = 1.02, H = 2.42, foot = H * 0.55;
  const body = cabOver({ zf, zb, hw, roof: H, sill: 0.5, axle: 2.35, r: 0.42, inner, paint });
  const steel: Look = { color: "#a6a9a4", gloss: 0.25 }, deck: Look = { color: "#8c8f8a" }, dark: Look = { color: "#232427" };
  return {
    key: `flatbed/${v}`, paint, metal: metalOf(paint), body, wheels,
    mass(m, _s, lod) {
      const k = lod === 0 ? 2 : 1;
      // the chassis rails, the deck on its bearers, the headboard, the dropsides and the tailgate
      m.rbox([0, 0.62, -0.85], [0.46, 0.13, 2.55], 0.03, dark, { k: 1 });
      m.rbox([0, 1.04, -0.87], [1.1, 0.07, 2.49], 0.02, deck, { k });
      m.rbox([0, 1.6, 1.58], [1.1, 0.47, 0.04], 0.02, steel, { k });
      for (const sd of [1, -1]) m.rbox([sd * 1.075, 1.33, -0.9], [0.028, 0.21, 2.43], 0.012, steel, { k });
      m.rbox([0, 1.33, -3.33], [1.1, 0.21, 0.028], 0.012, steel, { k });
      m.rbox([0, 0.62, -3.34], [1.02, 0.07, 0.05], 0.02, { color: "#3a3c40" }, { k: 1 });
      if (v === 1) m.rbox([0, 1.66, -0.82], [1.06, 0.52, 2.3], lod === 0 ? 0.3 : 0.2, { color: "#2f66ad", gloss: 0.15 }, { k: lod === 0 ? 3 : k });
      else if (v === 2) {
        m.rbox([0, 1.52, 0.55], [0.95, 0.4, 0.8], 0.06, { color: "#b9b2a4" }, { k: 1 });
        m.rbox([0.1, 1.64, -1.15], [0.9, 0.52, 0.75], 0.08, { color: "#cdb88c" }, { k: 1 });
        m.rbox([-0.3, 1.42, -2.55], [0.6, 0.3, 0.55], 0.05, { color: "#b9b2a4" }, { k: 1 });
      }
    },
    extras(m, s, lod) {
      cabBits(m, s, lod, hw, foot, zf);
      const k = lod === 0 ? 2 : 1;
      // the mudguards over the back wheels, the fuel tank, the bumper under the tail lamps
      if (lod < 3) for (const sd of [1, -1]) {
        m.rbox([sd * 0.86, 0.9, -1.75], [0.24, 0.025, 0.55], 0.02, { color: "#1b1c1e" }, { k: 1 });
        m.rbox([sd * 0.7, 0.62, 0.8], [0.2, 0.18, 0.4], 0.08, { color: "#9aa0a4", gloss: 0.4 }, { k });
      }
      lorryTail(m, -3.38, 0.78, 0.83, lod);
      if (lod < 2) m.zpanel(-3.39, -1, 0, 0.58, 0.26, 0.058, 0.008, { color: "#efeee8", gloss: 0.3 }, false, 1);
    },
  };
}

const TANK_COLOUR = ["#c4cbd0", "#2c67a8", "#e9e7e0"];
/** how many sides the tank has round, at each level of detail */
const TANK_SEG = [32, 18, 12, 8];

/** The water tanker: a white cab-over and an oval tank, polished, blue or white, on three axles. */
function waterTanker(variant: number): CarPlan {
  const v = variant % 3, wheels: WheelSpot[] = [];
  axle(wheels, 3.2, 0.52, 1.22, 1.2, 0.3, "truck");
  duals(wheels, -1.85, 0.52, 1.24, 0.28);
  duals(wheels, -3.15, 0.52, 1.24, 0.28);
  const inner = wheels[0]!.x - 0.15 - 0.04;
  const zf = 4.3, zb = 2.5, hw = 1.2, H = 2.92, foot = H * 0.55;
  const body = cabOver({ zf, zb, hw, roof: H, sill: 0.56, axle: 3.2, r: 0.52, inner, paint: WHITE });
  if (v === 1) body.zone = (zone, _z, y) => (zone === "side" || zone === "shoulder") && y > 1.2 && y < 1.44 ? { color: TANK_COLOUR[1]! } : undefined;
  const shell: Look = { color: TANK_COLOUR[v]!, gloss: v === 0 ? 0.85 : 0.3, part: v === 0 ? PART.CHROME : PART.BAKED };
  const dark: Look = { color: "#232427" };
  return {
    key: `tanker/${v}`, paint: WHITE, metal: 0.05, body, wheels,
    mass(m, _s, lod) {
      m.rbox([0, 0.68, -0.9], [0.52, 0.16, 3.4], 0.03, dark, { k: 1 });
      tank(m, 2.28, -4.2, 2.07, 1.2, 0.94, shell, TANK_SEG[lod]!);
      // its cradle on the chassis, and the bumper across the back
      m.rbox([0, 1.0, -0.95], [0.6, 0.17, 3.1], 0.05, { color: "#3a3c40" }, { k: 1 });
      m.rbox([0, 0.72, -4.26], [1.15, 0.1, 0.06], 0.03, { color: "#3a3c40" }, { k: lod === 0 ? 2 : 1 });
    },
    extras(m, s, lod) {
      cabBits(m, s, lod, hw, foot, zf);
      // the bands round the tank (as many sides as it has, a little proud of it), the hatch on top, the walkway, the ladder
      if (lod < 3) for (const z of [1.2, -0.9, -3.0]) tank(m, z + 0.05, z - 0.05, 2.07, 1.225, 0.96, { color: "#8d9499", gloss: 0.5 }, TANK_SEG[lod]!, false);
      if (lod < 3) {
        m.lathe([0, 2.98, -0.9], [0, 1, 0], [[0.34, -0.04], [0.34, 0.1], [0.3, 0.14], [0, 0.15]], lod === 0 ? 16 : 8, { color: "#8d9499", gloss: 0.5 });
        for (const sd of [1, -1]) m.rbox([sd * 1.05, 1.12, -2.5], [0.2, 0.03, 1.35], 0.015, dark, { k: 1 });
      }
      if (lod < 2) {
        for (const x of [-0.25, 0.25]) m.tube([[x, 1.15, -4.32], [x, 2.75, -4.32], [x, 2.98, -4.1]], 0.02, { color: "#b8bdc0", gloss: 0.5 }, 4);
        for (let i = 0; i < 6; i++) m.tube([[-0.25, 1.3 + i * 0.25, -4.32], [0.25, 1.3 + i * 0.25, -4.32]], 0.015, { color: "#b8bdc0", gloss: 0.5 }, 4);
        // the outlet and its hose
        m.tube([[0.5, 1.12, -4.15], [0.5, 1.0, -4.36], [0.5, 0.82, -4.4]], 0.07, { color: "#8d9499", gloss: 0.4 }, 6);
        m.rbox([0.5, 0.74, -4.4], [0.11, 0.08, 0.08], 0.03, { color: "#b3261e" }, { k: 1 });
        for (const sd of [1, -1]) m.tube([[sd * 1.08, 1.24, -3.6], [sd * 1.08, 1.24, -1.4]], 0.08, { color: "#2c5a44" }, 6);
      }
      if (lod < 3) for (const z of [-1.85, -3.15]) for (const sd of [1, -1]) m.rbox([sd * 0.98, 1.1, z], [0.27, 0.025, 0.6], 0.02, { color: "#1b1c1e" }, { k: 1 });
      lorryTail(m, -4.33, 0.95, 0.82, lod);
    },
  };
}

/** The design of a kind's variant, or null for the kinds made another way (scooter, quad, buggy: openVehicles.ts; the Cybertruck). */
export function carPlan(kind: string, variant: number): CarPlan | null {
  switch (kind) {
    case "suv": {
      const paint = SUV_PAINT[variant % SUV_PAINT.length]!;
      return variant % 2 === 0 ? suvModern(paint) : suvOld(paint);
    }
    case "pickup": {
      const v = variant % 6;
      if (v === 0 || v === 2 || v === 5) return crewPickup(v === 2 ? SILVER : v === 5 ? BLACK : WHITE);
      return workPickup(v === 4 ? RED : WHITE, v !== 4);
    }
    case "sedan": {
      const paint = [WHITE, SILVER, GREY, NAVY, CHAMPAGNE][variant % 5]!;
      return saloon(paint, "sedan");
    }
    case "taxi": {
      const v = variant % 3;
      if (v === 0) return saloon("#f0c21c", "taxi/0", undefined, "#fff3b0");
      if (v === 1) return saloon(WHITE, "taxi/1", "#1d6f9f", "#ffe9a0");
      return saloon("#e8791e", "taxi/2", undefined, "#fff3b0");
    }
    case "van": return van(variant);
    case "bus": return bus(variant);
    case "flatbed": return flatbedTruck(variant);
    case "tanker": return waterTanker(variant);
    default: return null;
  }
}

/**
 * Build a plan's body at a level of detail. `into`: send some of the skin's faces elsewhere (a rig's
 * door); `bits`: and some of the bits' triangles (by their middle: the door's mirror and handle).
 */
export function buildBody(plan: CarPlan, lod: Lod, o: { into?: (zone: Zone, z: number, y: number, side: number) => CarMesh | null; bits?: (c: V3) => CarMesh | null } = {}): CarMesh {
  const m = new CarMesh();
  const s = shapeOf(plan.body);
  loft(m, s, lod, { into: o.into });
  wellLiners(m, s, lod);
  let b: Shape | undefined;
  if (plan.bed) {
    b = shapeOf(plan.bed);
    loft(m, b, lod);
    wellLiners(m, b, lod);
  }
  plan.mass?.(m, s, lod);
  if (lod === 3) {
    // (the plainest: of the bits, only the lamps and a lit sign)
    const t = new CarMesh();
    plan.extras(t, s, lod, b);
    m.append(t, p => p === PART.HEAD || p === PART.TAIL || p === PART.SIGN);
  } else {
    const i0 = m.idx.length;
    plan.extras(m, s, lod, b);
    if (o.bits) m.split(i0, o.bits);
  }
  return m;
}
