import { Kit, rng, type Col, type Shape, type SignText } from "../Kit";
import { ROAD_SIGNS, type RoadSignId } from "../roadSigns";

/**
 * Kuwait's street furniture and small props: what stands on and beside the roads (gantries, lamps,
 * kerbs, footbridges, bus shelters, the middles of roundabouts), what clutters roofs and walls
 * (water tanks, dishes, AC), what lines sidewalks and alleys (dumpsters, carport shades, palms,
 * cabinets, plastic chairs) and what lies along the beach (tetrapods, umbrellas, boats, a dhow).
 *
 * Every piece builds at the origin of the frame it is called in, on the ground (y = 0), front to +z.
 */

type P = [number, number, number];
type Opt = Shape & { both?: boolean };

const TAU = Math.PI * 2;
const STEEL = "#8d9499", GALV = "#aab0b4", DARK = "#2b2e32", CONC = "#b9b2a4", WHITE = "#eeeae0";
const LAMP = "#ffdfa6", GREEN = "#12683a", GLASS = "#9cc3d2", HEAD = "#737a80";

// ---- shapes the kit doesn't have ------------------------------------------------------------------

/** A flat face through 3 or 4 corners, turned to face away from the point `from`. */
function face(k: Kit, pts: P[], from: P, col: Col, o?: Opt): void {
  const q = pts.filter((p, i) => { const n = pts[(i + 1) % pts.length]!; return Math.abs(p[0] - n[0]) + Math.abs(p[1] - n[1]) + Math.abs(p[2] - n[2]) > 1e-4; });
  if (q.length < 3) return;
  const a = q[0]!, b = q[1]!, c = q[2]!, d = q[3];
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const out = (uy * vz - uz * vy) * (a[0] + c[0] - 2 * from[0]) + (uz * vx - ux * vz) * (a[1] + c[1] - 2 * from[1]) + (ux * vy - uy * vx) * (a[2] + c[2] - 2 * from[2]) >= 0;
  if (!d) { if (out) k.tri(a, b, c, col, o); else k.tri(a, c, b, col, o); }
  else if (out) k.quad(a, b, c, d, col, o); else k.quad(a, d, c, b, col, o);
}

/** A skin over a row of rings (each with the same number of points), facing outwards. */
function loft(k: Kit, rings: P[][], col: Col | ((span: number, strip: number) => Col), o?: Opt): void {
  for (let i = 0; i + 1 < rings.length; i++) {
    const r0 = rings[i]!, r1 = rings[i + 1]!, m: P = [0, 0, 0], n = r0.length * 2;
    for (const p of [...r0, ...r1]) { m[0] += p[0] / n; m[1] += p[1] / n; m[2] += p[2] / n; }
    for (let j = 0; j + 1 < r0.length; j++) face(k, [r0[j]!, r0[j + 1]!, r1[j + 1]!, r1[j]!], m, typeof col === "function" ? col(i, j) : col, o);
  }
}

/** A beam from a to b without its ends (they're hidden, or too small to matter). */
function bar(k: Kit, a: P, b: P, thick: number, col: Col, o?: Shape & { tall?: number }): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz);
  if (L < 1e-5) return;
  const ux = dx / L, uy = dy / L, uz = dz / L;
  let sx = -uz, sz = ux;
  const sl = Math.hypot(sx, sz);
  if (sl < 1e-4) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; }
  const tx = uy * sz, ty = uz * sx - ux * sz, tz = -uy * sx, hw = thick / 2, ht = (o?.tall ?? thick) / 2;
  const p = (e: number, i: number, j: number): P => [a[0] + dx * e + sx * hw * i + tx * ht * j, a[1] + dy * e + ty * ht * j, a[2] + dz * e + sz * hw * i + tz * ht * j];
  k.quad(p(0, -1, -1), p(1, -1, -1), p(1, -1, 1), p(0, -1, 1), col, o);
  k.quad(p(0, 1, 1), p(1, 1, 1), p(1, 1, -1), p(0, 1, -1), col, o);
  k.quad(p(0, -1, 1), p(1, -1, 1), p(1, 1, 1), p(0, 1, 1), col, o);
  k.quad(p(0, 1, -1), p(1, 1, -1), p(1, -1, -1), p(0, -1, -1), col, o);
}

/** An upright box without top or bottom: centre x, base y, centre z; width, height, depth. */
function post(k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, col: Col, o?: Shape): void {
  const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
  k.quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], col, o);
  k.quad([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], col, o);
  k.quad([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], col, o);
  k.quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], col, o);
}

/** A round pole between two points at different heights, which may lean (its rings stay level). */
function tube(k: Kit, a: P, ra: number, b: P, rb: number, col: Col, seg = 5, o?: Opt): void {
  const m: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  for (let i = 0; i < seg; i++) {
    const c0 = Math.cos(i / seg * TAU), s0 = Math.sin(i / seg * TAU), c1 = Math.cos((i + 1) / seg * TAU), s1 = Math.sin((i + 1) / seg * TAU);
    face(k, [[a[0] + c0 * ra, a[1], a[2] + s0 * ra], [a[0] + c1 * ra, a[1], a[2] + s1 * ra], [b[0] + c1 * rb, b[1], b[2] + s1 * rb], [b[0] + c0 * rb, b[1], b[2] + s0 * rb]], m, col, o);
  }
}

/** A flat round plate, facing up (or +z). */
function disc(k: Kit, x: number, y: number, z: number, r: number, col: Col, seg = 8, o?: Opt & { facing?: "y" | "z" }): void {
  const up = o?.facing !== "z";
  const p = (i: number): P => { const a = i / seg * TAU; return up ? [x + Math.cos(a) * r, y, z + Math.sin(a) * r] : [x + Math.cos(a) * r, y + Math.sin(a) * r, z]; };
  for (let i = 0; i < seg; i++) { if (up) k.tri([x, y, z], p(i + 1), p(i), col, o); else k.tri([x, y, z], p(i), p(i + 1), col, o); }
}

/** A flat ring on the ground, facing up: from radius r0 out to r1. */
function ring(k: Kit, y: number, r0: number, r1: number, col: Col | ((i: number) => Col), seg: number, o?: Opt): void {
  const p = (i: number, r: number): P => [Math.cos(i / seg * TAU) * r, y, Math.sin(i / seg * TAU) * r];
  for (let i = 0; i < seg; i++) k.quad(p(i, r0), p(i + 1, r0), p(i + 1, r1), p(i, r1), typeof col === "function" ? col(i) : col, o);
}

/** A flat strap from a to b (seen from both sides), lying square to the axis `flat`. */
function strap(k: Kit, a: P, b: P, w: number, col: Col, flat: "x" | "y" | "z" = "z", o?: Shape): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  let px = flat === "z" ? -dy : flat === "y" ? dz : 0, py = flat === "z" ? dx : flat === "y" ? 0 : -dz, pz = flat === "z" ? 0 : flat === "y" ? -dx : dy;
  const l = (Math.hypot(px, py, pz) || 1) * 2 / w;
  px /= l; py /= l; pz /= l;
  k.quad([a[0] - px, a[1] - py, a[2] - pz], [b[0] - px, b[1] - py, b[2] - pz], [b[0] + px, b[1] + py, b[2] + pz], [a[0] + px, a[1] + py, a[2] + pz], col, { ...o, both: true });
}

/** A box put through a turn or a tilt (`t` moves each corner). */
function tbox(k: Kit, t: (p: P) => P, x: number, y: number, z: number, w: number, h: number, d: number, col: Col, o?: Opt): void {
  const c = (i: number, j: number, l: number): P => t([x + w / 2 * i, y + (j > 0 ? h : 0), z + d / 2 * l]);
  const m = t([x, y + h / 2, z]);
  for (const s of [-1, 1]) {
    face(k, [c(-1, -1, s), c(1, -1, s), c(1, 1, s), c(-1, 1, s)], m, col, o);
    face(k, [c(s, -1, -1), c(s, -1, 1), c(s, 1, 1), c(s, 1, -1)], m, col, o);
    face(k, [c(-1, s, -1), c(1, s, -1), c(1, s, 1), c(-1, s, 1)], m, col, o);
  }
}

/** A three-sided beam from a to b, capped at b (a tetrapod's leg, a rock's edge). */
function prism3(k: Kit, a: P, b: P, ra: number, rb: number, col: Col): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1;
  const d: P = [dx / L, dy / L, dz / L], n: P = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u: P = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]];
  const ul = Math.hypot(...u);
  u = [u[0] / ul, u[1] / ul, u[2] / ul];
  const v: P = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const at = (o: P, r: number, i: number): P => { const c = Math.cos(i * TAU / 3) * r, s = Math.sin(i * TAU / 3) * r; return [o[0] + u[0] * c + v[0] * s, o[1] + u[1] * c + v[1] * s, o[2] + u[2] * c + v[2] * s]; };
  const m: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  for (let i = 0; i < 3; i++) face(k, [at(a, ra, i), at(a, ra, i + 1), at(b, rb, i + 1), at(b, rb, i)], m, col);
  face(k, [at(b, rb, 0), at(b, rb, 1), at(b, rb, 2)], a, col);
}

/** A faceted lump (a tree's canopy, a bush): centre, radius, height; `r` nudges its corners and picks each facet's colour. */
function blob(k: Kit, c: P, rad: number, h: number, cols: Col[], r: () => number): void {
  const n = 6, rings = ([[0.62, 0.3], [1, -0.05], [0.66, -0.42]] as const).map(([f, y], j) => Array.from({ length: n }, (_, i): P => {
    const a = (i + j * 0.5) / n * TAU, rr = rad * f * (0.85 + r() * 0.3);
    return [c[0] + Math.cos(a) * rr, c[1] + h * (y + (r() - 0.5) * 0.12), c[2] + Math.sin(a) * rr];
  }));
  const top: P = [c[0], c[1] + h * 0.5, c[2]], bot: P = [c[0], c[1] - h * 0.5, c[2]];
  const tri = (a: P, b: P, d: P) => face(k, [a, b, d], c, cols[Math.floor(r() * cols.length)]!);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(top, rings[0]![i]!, rings[0]![j]!);
    for (let s = 0; s < 2; s++) { tri(rings[s]![i]!, rings[s]![j]!, rings[s + 1]![i]!); tri(rings[s]![j]!, rings[s + 1]![j]!, rings[s + 1]![i]!); }
    tri(bot, rings[2]![i]!, rings[2]![j]!);
  }
}

/** Two colours ("#rrggbb") mixed: t = 0 gives a, 1 gives b. */
function mix(a: string, b: string, t: number): string {
  const ch = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
  return "#" + [0, 1, 2].map(i => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, "0")).join("");
}

// ---- road furniture -------------------------------------------------------------------------------

/**
 * An overhead sign gantry over a road that runs along z: a steel truss on two legs at x = ±span/2,
 * 6.5 m clear, with green two-language panels side by side facing +z (the first panel is on the
 * left as a driver reads them), each with lane arrows under it.
 */
export function gantry(k: Kit, span: number, panels: { ar: string; en: string }[]): void {
  const hx = span / 2, lo = 6.9, hi = 8.5, zf = 0.45;
  for (const s of [-1, 1]) {
    k.lod(0);
    for (const z of [-zf, zf]) post(k, s * hx, 0, z, 0.26, hi + 0.12, 0.26, STEEL);
    k.lod(1);
    k.box(s * hx, 0, 0, 0.8, 0.6, 1.7, CONC);
    for (let i = 0; i < 6; i++) strap(k, [s * hx, 0.7 + i * 1.03, i % 2 ? zf : -zf], [s * hx, 0.7 + (i + 1) * 1.03, i % 2 ? -zf : zf], 0.1, STEEL, "x");
    k.solid(s * hx, 0, 0.8, 1.7, 0, hi);
  }
  k.lod(0);
  for (const y of [lo, hi]) for (const z of [-zf, zf]) bar(k, [-hx, y, z], [hx, y, z], 0.18, STEEL);
  k.lod(1);
  const n = Math.max(2, Math.round(span / 2.2)), at = (i: number) => -hx + i * span / n;
  for (const z of [-zf, zf]) for (let i = 0; i <= n; i++) {
    strap(k, [at(i), lo, z], [at(i), hi, z], 0.08, STEEL, "z");
    if (i < n) strap(k, [at(i), i % 2 ? hi : lo, z], [at(i + 1), i % 2 ? lo : hi, z], 0.08, STEEL, "z");
  }
  for (const y of [lo, hi]) for (let i = 0; i <= n; i++) strap(k, [at(i), y, -zf], [at(i), y, zf], 0.08, STEEL, "y");
  if (!panels.length) return;
  const gap = 0.3, pw = Math.min(5.4, (span - 1.2) / panels.length - gap), strip = 0.7, ph = 2.5, y0 = 6.5, z = zf + 0.24;
  panels.forEach((t, i) => {
    const x = (i - (panels.length - 1) / 2) * (pw + gap);
    const xa = x - pw / 2, xb = x + pw / 2, yt = y0 + strip + ph;
    k.lod(0);
    k.quad([xa, y0, z], [xb, y0, z], [xb, yt, z], [xa, yt, z], GREEN, { night: 0.25 });
    k.quad([xb, y0, z - 0.1], [xa, y0, z - 0.1], [xa, yt, z - 0.1], [xb, yt, z - 0.1], "#5c6468");
    k.lod(1);
    bar(k, [x, (y0 + yt) / 2, z - 0.1], [x, (y0 + yt) / 2, z], pw, "#5c6468", { tall: strip + ph });
    k.sign(x, y0 + strip, z + 0.06, pw, ph, { ar: t.ar, en: t.en, style: "highway" }, { thick: 0.05, night: 0.25 });
    for (const ax of pw > 3.6 ? [-pw / 4, pw / 4] : [0]) {
      const zz = z + 0.03, cx = x + ax;
      k.quad([cx - 0.07, y0 + 0.34, zz], [cx + 0.07, y0 + 0.34, zz], [cx + 0.07, y0 + 0.6, zz], [cx - 0.07, y0 + 0.6, zz], "#ffffff", { night: 0.3 });
      k.tri([cx, y0 + 0.1, zz], [cx + 0.2, y0 + 0.36, zz], [cx - 0.2, y0 + 0.36, zz], "#ffffff", { night: 0.3 });
    }
  });
}

/** A street-name plate on the corner: a 2.6 m pole with a two-sided plate flagged out towards +x. */
export function streetSign(k: Kit, text: SignText, colour: "green" | "blue" = "blue"): void {
  k.lod(2);
  tube(k, [0, 0, 0], 0.04, [0, 2.6, 0], 0.04, GALV, 5);
  disc(k, 0, 2.6, 0, 0.04, GALV, 5);
  k.sign(0.62, 2.12, 0.025, 1.12, 0.45, { ...text, style: "street", bg: colour === "green" ? GREEN : text.bg }, { double: true, thick: 0.04 });
  for (const y of [2.2, 2.46]) k.box(0.05, y, 0, 0.1, 0.04, 0.07, STEEL);
}

/** A tall highway lamp for the median: 12 m, two arms along ±x. `lights`: where its two bulbs are written for the night lights. */
export function highwayLamp(k: Kit, lights?: [number, number, number][]): void {
  k.lod(1);
  tube(k, [0, 0.4, 0], 0.15, [0, 11.4, 0], 0.08, GALV, 6);
  for (const s of [-1, 1]) {
    bar(k, [0, 11.3, 0], [s * 1.7, 11.95, 0], 0.11, GALV);
    k.box(s * 2.15, 11.88, 0, 1.0, 0.14, 0.38, HEAD);
    k.box(s * 2.2, 11.84, 0, 0.72, 0.05, 0.28, LAMP, { night: 1 });
    k.lampLight(lights, s * 2.2, 11.84, 0);
  }
  k.lod(2);
  k.box(0, 0, 0, 0.55, 0.4, 0.55, CONC);
  k.box(0, 11.4, 0, 0.2, 0.22, 0.2, HEAD);
}

/** A street lamp: 8 m, one arm reaching out towards +z. `lights`: where its bulb is written for the night lights. */
export function streetLamp(k: Kit, lights?: [number, number, number][]): void {
  k.lod(1);
  tube(k, [0, 0.3, 0], 0.1, [0, 7.6, 0], 0.06, GALV, 6);
  bar(k, [0, 7.5, 0], [0, 8.0, 1.3], 0.09, GALV);
  k.box(0, 7.94, 1.65, 0.3, 0.12, 0.8, HEAD);
  k.box(0, 7.9, 1.7, 0.22, 0.05, 0.55, "#fff0cf", { night: 1 });
  k.lampLight(lights, 0, 7.9, 1.7);
  k.lod(2);
  k.box(0, 0, 0, 0.4, 0.3, 0.4, CONC);
}

/**
 * Where a traffic signal's lamps are, in its own frame: the foot of each of its three heads (x, y,
 * and z of its back plate), and on a head the lamps' heights above its foot (red, amber, green),
 * how far out from the back plate their glass is, and their radius. The lamp that's lit is drawn
 * live over the dark glass (see traffic/SignalLamps.ts).
 */
export const SIGNAL_HEADS: readonly (readonly [number, number, number])[] = [[-3.0, 5.4, 0.1], [-5.6, 5.5, 0.1], [0, 2.5, 0.14]];
export const SIGNAL_LAMPS = { up: [1.06, 0.69, 0.32], out: 0.205, r: 0.115 } as const;

/**
 * A traffic signal: a pole on the right-hand kerb with a mast arm reaching 6 m out over the road
 * towards -x, two heads on the arm and one on the pole, all facing +z (the traffic coming at it).
 * Its lamps are dark glass: which one's lit changes, so that's drawn apart.
 */
export function trafficLight(k: Kit): void {
  const dark = ["#4a1512", "#4a3a10", "#103d1e"];
  for (const [x, y, z] of SIGNAL_HEADS) {
    k.lod(1);
    k.box(x, y, z, 0.56, 1.36, 0.04, "#1b1d20");
    k.box(x, y + 0.1, z + 0.11, 0.32, 1.16, 0.18, "#24272b");
    k.lod(2);
    SIGNAL_LAMPS.up.forEach((up, i) => {
      const cy = y + up;
      disc(k, x, cy, z + SIGNAL_LAMPS.out, SIGNAL_LAMPS.r, dark[i]!, 6, { facing: "z" });
      k.quad([x - 0.14, cy + 0.13, z + 0.2], [x + 0.14, cy + 0.13, z + 0.2], [x + 0.14, cy + 0.1, z + 0.35], [x - 0.14, cy + 0.1, z + 0.35], "#1b1d20", { both: true });
    });
  }
  k.lod(1);
  tube(k, [0, 0, 0], 0.11, [0, 6.3, 0], 0.09, GALV, 6);
  bar(k, [0, 5.9, 0], [-6.2, 6.15, 0], 0.14, GALV);
  k.lod(2);
  for (let i = 0; i < 4; i++) tube(k, [0, i * 0.22, 0], 0.125, [0, (i + 1) * 0.22, 0], 0.125, i % 2 ? "#d9b62c" : DARK, 6);
}

/**
 * A post carrying Kuwait's real road signs (kit/roadSigns), facing +z: `signs` stacked from the top
 * down with the lowest one's bottom edge `clear` m up (2.1: headroom over a pavement); `rear`, signs
 * back to back with those, facing −z (null where there's none). `scale`: the signs' size (1, the
 * city's; about 1.5 on the highways, where the post is stouter). Draws at the level of detail it's
 * called at.
 */
export function signPost(k: Kit, signs: RoadSignId[], o: { scale?: number; clear?: number; rear?: (RoadSignId | null)[] } = {}): void {
  const sc = o.scale ?? 1, gap = 0.08, r = sc > 1.2 ? 0.05 : 0.038, z = r + 0.03;
  const hs = signs.map((id, i) => Math.max(ROAD_SIGNS[id].h, o.rear?.[i] ? ROAD_SIGNS[o.rear[i]!].h : 0) * sc);
  let y = (o.clear ?? 2.1) + hs.reduce((a, b) => a + b, 0) + gap * (signs.length - 1);
  tube(k, [0, 0, 0], r, [0, y + 0.04, 0], r, GALV, 6);
  disc(k, 0, y + 0.04, 0, r, GALV, 6);
  signs.forEach((id, i) => {
    const h = hs[i]!, b = y - h;
    k.roadSign(id, 0, b + (h - ROAD_SIGNS[id].h * sc) / 2, z, { scale: sc });
    const back = o.rear?.[i];
    if (back) k.place(0, b + (h - ROAD_SIGNS[back].h * sc) / 2, -z, Math.PI, () => k.roadSign(back, 0, 0, 0, { scale: sc }));
    // (the clamps that hold it)
    for (const f of [0.22, 0.78]) k.box(0, b + h * f - 0.02, 0, r * 2 + 0.03, 0.04, z * 2 - 0.04, STEEL);
    y = b - gap;
  });
}

/**
 * The sign at an opening in a highway's median, on the nose of the median before it: "U-turn" to
 * the traffic coming up to the opening (facing +z), and "keep right" on its back to the traffic
 * that's come past the opening the other way.
 */
export function uTurnSign(k: Kit, scale = 1.2): void {
  k.lod(1);
  signPost(k, ["u-turn"], { scale, clear: 1.4, rear: ["keep-right"] });
  k.lod(2);
  k.box(0, 0, 0, 0.3, 0.12, 0.3, CONC);
}

/** A fixed speed camera, Kuwait style: a grey cabinet with a hood on a 5 m pole, a flash unit under it, looking towards +z. */
export function speedCamera(k: Kit): void {
  k.lod(1);
  tube(k, [0, 0, 0], 0.11, [0, 5, 0], 0.1, "#9aa0a3", 6);
  k.box(0, 5, 0.05, 0.6, 0.78, 0.66, "#a9aeb0");
  k.lod(2);
  k.box(0, 5.78, 0.14, 0.68, 0.05, 0.9, "#8e9396");
  k.quad([-0.2, 5.3, 0.385], [0.2, 5.3, 0.385], [0.2, 5.66, 0.385], [-0.2, 5.66, 0.385], "#14181c", { gloss: 0.9 });
  k.quad([-0.2, 5.08, 0.385], [0.2, 5.08, 0.385], [0.2, 5.24, 0.385], [-0.2, 5.24, 0.385], "#3a1512", { gloss: 0.9, night: 0.25 });
  k.box(0, 4.2, 0.26, 0.36, 0.3, 0.3, "#a9aeb0");
  k.quad([-0.13, 4.25, 0.415], [0.13, 4.25, 0.415], [0.13, 4.45, 0.415], [-0.13, 4.45, 0.415], "#e9eef2", { gloss: 0.8, night: 0.2 });
  bar(k, [0, 4.3, 0], [0, 4.3, 0.2], 0.08, STEEL);
  k.box(0, 0, 0, 0.6, 0.25, 0.6, CONC);
  for (let i = 0; i < 4; i++) tube(k, [0, 0.25 + i * 0.25, 0], 0.125, [0, 0.5 + i * 0.25, 0], 0.125, i % 2 ? DARK : "#d9b62c", 6);
}

/** A run of concrete jersey barrier along x, centred on the origin (0.6 m wide, 0.81 m high). */
export function jersey(k: Kit, length: number): void {
  const prof: [number, number][] = [[0.3, 0], [0.3, 0.08], [0.13, 0.33], [0.08, 0.81], [-0.08, 0.81], [-0.13, 0.33], [-0.3, 0.08], [-0.3, 0]];
  const at = (x: number, grow = 0): P[] => prof.map(([z, y]) => [x, y + grow, z + Math.sign(z) * grow] as P);
  // (block by block, each a model up close: blocks of about 2 m, the plain run drawn per block under them)
  const n = Math.max(1, Math.round(length / 2)), seg = length / n;
  for (let i = 0; i < n; i++) {
    const x0 = -length / 2 + i * seg, x1 = x0 + seg;
    k.prop("jersey", x0 + seg / 2, 0, 0, 0, [seg, 0.81, 0.6], i, () => {
      k.lod(1);
      loft(k, [at(x0), at(x1)], "#b5aea0");
      for (const s of i === 0 && i === n - 1 ? [-1, 1] : i === 0 ? [-1] : i === n - 1 ? [1] : []) {
        const e = at(s * length / 2), from: P = [0, 0.4, 0];
        for (let j = 0; j < 3; j++) face(k, [e[j]!, e[j + 1]!, e[6 - j]!, e[7 - j]!], from, "#aaa396");
      }
      if (i % 2 === 1) {
        k.lod(2);
        loft(k, [at(x0 - 0.02, 0.004).slice(1, 7), at(x0 + 0.02, 0.004).slice(1, 7)], "#7f796e");
      }
    });
  }
  k.solid(0, 0, length, 0.6, 0, 0.81);
}

/** A painted kerb along x, centred on the origin: 0.17 m high, 0.3 m wide, in 1 m blocks of two colours. */
export function kerb(k: Kit, length: number, scheme: "yellow-black" | "red-white" | "plain"): void {
  const [a, b] = scheme === "yellow-black" ? ["#d9b62c", "#26282b"] : scheme === "red-white" ? ["#b8402f", "#e9e5da"] : ["#aaa497", "#aaa497"];
  k.lod(1);
  post(k, 0, 0, 0, length, 0.17, 0.3, a!);
  k.quad([-length / 2, 0.17, 0.15], [length / 2, 0.17, 0.15], [length / 2, 0.17, -0.15], [-length / 2, 0.17, -0.15], a!);
  if (scheme === "plain") return;
  k.lod(2);
  const n = Math.max(2, Math.round(length)), w = length / n, y = 0.174, z = 0.154;
  for (let i = 1; i < n; i += 2) {
    const x0 = -length / 2 + i * w, x1 = x0 + w;
    k.quad([x0, y, z], [x1, y, z], [x1, y, -z], [x0, y, -z], b!);
    k.quad([x0, 0, z], [x1, 0, z], [x1, y, z], [x0, y, z], b!);
    k.quad([x1, 0, -z], [x0, 0, -z], [x0, y, -z], [x1, y, -z], b!);
  }
}

/**
 * A pedestrian footbridge crossing along x over a road that runs along z: a roofed deck 5.5 m up
 * with glass sides, a landing past each end of the span, and a covered stair down from each landing
 * towards +z (20 risers with a half landing; the foot of the stair is at z = 8.1).
 */
export function footbridge(k: Kit, span: number): void {
  const hx = span / 2, deck = 5.5, wz = 1.2, land = 2.4, len = span + land * 2, roofY = deck + 2.5, sw = 2.0;
  const paint = "#e6e9ea", blue = "#2f6f9f", slab = "#c6c8c4", rise = deck / 20, run = 0.3, flat = 1.5;
  k.lod(0);
  k.box(0, deck - 0.4, 0, len, 0.4, wz * 2, slab);
  const arch: [number, number][] = [[-1.5, 0], [-0.8, 0.32], [0, 0.42], [0.8, 0.32], [1.5, 0]];
  for (let i = 0; i < 4; i++) {
    const [z0, h0] = arch[i]!, [z1, h1] = arch[i + 1]!;
    k.quad([-len / 2, roofY + h0, z0], [-len / 2, roofY + h1, z1], [len / 2, roofY + h1, z1], [len / 2, roofY + h0, z0], "#dfe6ea", { both: true });
  }
  k.lod(1);
  // the deck's sides: posts, glass, rails
  const n = Math.max(2, Math.round(len / 3)), at = (i: number) => -len / 2 + 0.06 + i * (len - 0.12) / n;
  for (const s of [-1, 1]) {
    for (let i = 0; i <= n; i++) {
      post(k, at(i), deck, s * wz, 0.12, 2.5, 0.12, paint);
      if (i < n) strap(k, [at(i), i % 2 ? roofY : deck + 1.15, s * wz], [at(i + 1), i % 2 ? deck + 1.15 : roofY, s * wz], 0.07, paint, "z");
    }
    bar(k, [-len / 2, deck + 1.15, s * wz], [len / 2, deck + 1.15, s * wz], 0.08, paint);
    bar(k, [-len / 2, roofY - 0.06, s * wz], [len / 2, roofY - 0.06, s * wz], 0.12, paint);
    const g0 = s > 0 ? -hx : -len / 2, g1 = s > 0 ? hx : len / 2;
    k.quad([g0, deck, s * wz], [g1, deck, s * wz], [g1, deck + 1.1, s * wz], [g0, deck + 1.1, s * wz], GLASS, { both: true, gloss: 0.7 });
    k.quad([-len / 2, deck - 0.42, s * (wz + 0.01)], [len / 2, deck - 0.42, s * (wz + 0.01)], [len / 2, deck + 0.12, s * (wz + 0.01)], [-len / 2, deck + 0.12, s * (wz + 0.01)], blue, { both: true });
    k.solid(0, s * wz, s > 0 ? span : len, 0.1, deck, deck + 1.15);
  }
  bar(k, [-len / 2 + 0.3, roofY - 0.22, 0], [len / 2 - 0.3, roofY - 0.22, 0], 0.1, LAMP, { night: 1 });
  k.solid(0, 0, len, wz * 2, deck - 0.4, deck);
  // the line of the stair: z, then the height of the steps' inner corners
  const z0 = wz, zA = z0 + 9 * run, zB = zA + flat, zC = zB + 9 * run;
  const line: [number, number][] = [[z0, deck - rise], [zA, deck / 2], [zB, deck / 2 - 0.1], [zC, 0]];
  const roofLine: [number, number][] = [[1.3, roofY], [zA, deck / 2 + 2.75], [zB, deck / 2 + 2.65], [zC + 0.3, 2.7]];
  for (const s of [-1, 1]) {
    const sx = s * (hx + land / 2), xa = sx - sw / 2, xb = sx + sw / 2;
    k.lod(0);
    k.box(s * (hx + 0.5), 0, 0, 0.6, deck - 0.4, 0.8, CONC);
    k.solid(s * (hx + 0.5), 0, 0.6, 0.8, 0, deck - 0.4);
    for (let i = 0; i < 3; i++) {
      const [za, ya] = line[i]!, [zb, yb] = line[i + 1]!, [ra, rya] = roofLine[i]!, [rb, ryb] = roofLine[i + 1]!;
      const la = Math.max(0, ya - 0.35), lb = Math.max(0, yb - 0.35);
      for (const x of [xa, xb]) k.quad([x, la, za], [x, lb, zb], [x, yb + 0.45, zb], [x, ya + 0.45, za], blue, { both: true });
      k.quad([xa, la, za], [xb, la, za], [xb, lb, zb], [xa, lb, zb], slab, { both: true });
      k.quad([xa - 0.2, rya, ra], [xa - 0.2, ryb, rb], [xb + 0.2, ryb, rb], [xb + 0.2, rya, ra], "#dfe6ea", { both: true });
    }
    k.lod(1);
    k.box(sx, 0, (zA + zB) / 2, 0.4, deck / 2 - 0.4, 0.4, CONC);
    for (const [z, y] of line.slice(1)) for (const x of [xa, xb]) {
      const top = roofLine[line.findIndex(l => l[0] === z)]![1];
      post(k, x, y + 0.45, z - 0.05, 0.1, top - y - 0.45, 0.1, paint);
    }
    // end rail of the landing
    const ex = s * len / 2;
    k.quad([ex, deck, -wz], [ex, deck, wz], [ex, deck + 1.1, wz], [ex, deck + 1.1, -wz], GLASS, { both: true, gloss: 0.7 });
    k.solid(ex, 0, 0.1, wz * 2, deck, deck + 1.15);
    for (let i = 1; i < 20; i++) {
      const y = deck - i * rise, d = i === 10 ? flat : run, za = i <= 10 ? z0 + (i - 1) * run : zB + (i - 11) * run, zb = za + d;
      k.lod(1);
      k.quad([xa, y, zb], [xb, y, zb], [xb, y, za], [xa, y, za], i === 10 ? slab : "#d2d4d0");
      k.quad([xa, y - rise, zb], [xb, y - rise, zb], [xb, y, zb], [xa, y, zb], "#9da19f");
      k.solid(sx, (za + zb) / 2, sw, d, 0, y);
    }
    k.lod(2);
    for (let i = 0; i < 3; i++) {
      const [za, ya] = line[i]!, [zb, yb] = line[i + 1]!;
      for (const x of [xa, xb]) {
        bar(k, [x, ya + 1.2, za], [x, yb + 1.2, zb], 0.07, paint);
        k.quad([x, ya + 0.45, za], [x, yb + 0.45, zb], [x, yb + 1.17, zb], [x, ya + 1.17, za], GLASS, { both: true, gloss: 0.7 });
      }
    }
  }
}

const ADS: SignText[] = [
  { ar: "مرطبات الواحة", en: "Al Waha Drinks", style: "shop", bg: "#c8322a", fg: "#ffffff" },
  { ar: "نسيم للاتصالات", en: "Naseem Telecom", style: "shop", bg: "#5b2a86", fg: "#ffffff" },
  { ar: "مشويات الديرة", en: "Al Deira Grills", style: "shop", bg: "#f2b632", fg: "#2a1c10" },
];

/**
 * A shaded bus shelter, 4.4 m wide and 2 m deep, open to +z: glass back, bench, a lit advert on
 * the -x end (one of three, by seed) and the stop's flag on a pole at the +x end.
 */
export function busShelter(k: Kit, seed = 0): void {
  const frame = "#5b6870", ad = ADS[Math.floor(rng(seed + 11)() * ADS.length)]!;
  k.lod(1);
  k.box(0, 2.45, 0.1, 4.5, 0.1, 2.1, "#e3e6e4");
  k.quad([-2.25, 2.44, 1.151], [2.25, 2.44, 1.151], [2.25, 2.56, 1.151], [-2.25, 2.56, 1.151], "#2f6f9f");
  for (const [x, z] of [[-2.05, -0.8], [2.05, -0.8], [2.05, 0.8]] as const) post(k, x, 0, z, 0.1, 2.45, 0.1, frame);
  k.quad([-2, 0.25, -0.8], [2, 0.25, -0.8], [2, 2.25, -0.8], [-2, 2.25, -0.8], GLASS, { both: true, gloss: 0.7 });
  for (const y of [0.25, 2.25]) bar(k, [-2.05, y, -0.8], [2.05, y, -0.8], 0.07, frame);
  // the advert: a light box across the -x end
  k.box(-2.05, 0.3, 0, 0.14, 1.9, 1.5, "#2b2f33");
  for (const s of [-1, 1]) {
    const x = -2.05 + s * 0.075;
    k.quad([x, 0.38, s * 0.68], [x, 0.38, -s * 0.68], [x, 2.12, -s * 0.68], [x, 2.12, s * 0.68], ad.bg!, { night: 0.8 });
    k.sign(x + s * 0.004, 1.0, 0, 1.3, 0.54, ad, { yaw: s * Math.PI / 2, thick: 0.004, night: 0.8 });
    for (const y of [0.62, 1.74]) k.quad([x + s * 0.004, y, s * 0.5], [x + s * 0.004, y, -s * 0.5], [x + s * 0.004, y + 0.12, -s * 0.5], [x + s * 0.004, y + 0.12, s * 0.5], ad.fg!, { night: 0.8 });
  }
  k.solid(0, -0.8, 4.2, 0.1, 0, 2.45);
  k.solid(-2.05, 0, 0.14, 1.5, 0, 2.2);
  k.solid(0, 0.1, 4.5, 2.1, 2.45, 2.55);
  k.lod(2);
  k.quad([-1.8, 2.44, 0.3], [1.8, 2.44, 0.3], [1.8, 2.44, 0.5], [-1.8, 2.44, 0.5], "#f4f1e4", { night: 1 });
  k.box(0.3, 0.42, -0.5, 2.8, 0.06, 0.42, "#7d8b93");
  for (const x of [-0.9, 1.5]) k.box(x, 0, -0.5, 0.08, 0.42, 0.36, frame);
  k.solid(0.3, -0.5, 2.8, 0.42, 0, 0.48);
  // the stop's flag, and a bin
  tube(k, [2.6, 0, 0.75], 0.04, [2.6, 2.9, 0.75], 0.04, GALV, 5);
  k.sign(2.6, 2.35, 0.75, 0.8, 0.5, { ar: "موقف باص", en: "Bus Stop", style: "street" }, { yaw: Math.PI / 2, double: true, thick: 0.03 });
  k.box(2.6, 1.3, 0.75, 0.05, 0.5, 0.36, "#e9e5da");
  k.cyl(1.75, 0, 0.6, 0.2, 0.75, "#4f6a58", { seg: 6 });
}

/** A bollard: a yellow steel post with black bands, 0.9 m. */
export function bollard(k: Kit): void {
  k.lod(2);
  k.prop("bollard", 0, 0, 0, 0, 0.91, 0, () => {
    tube(k, [0, 0, 0], 0.08, [0, 0.9, 0], 0.08, "#d4b02a", 6);
    disc(k, 0, 0.9, 0, 0.08, "#d4b02a", 6);
    for (const y of [0.45, 0.7]) tube(k, [0, y, 0], 0.086, [0, y + 0.1, 0], 0.086, DARK, 6);
  }, "#d4b02a");
}

/** A park bench, 1.8 m along x, facing +z: concrete ends and sun-bleached wooden slats. */
export function bench(k: Kit): void {
  k.lod(2);
  k.prop("bench", 0, 0, 0, 0, 0.89, 0, () => {
    for (const x of [-0.72, 0.72]) {
      k.box(x, 0, 0, 0.11, 0.42, 0.42, CONC);
      k.quad([x - 0.03, 0.42, -0.215], [x + 0.03, 0.42, -0.215], [x + 0.03, 0.88, -0.31], [x - 0.03, 0.88, -0.31], DARK, { both: true });
    }
    k.box(0, 0.42, 0.015, 1.8, 0.035, 0.45, "#a4855d");
    k.quad([-0.9, 0.53, -0.21], [0.9, 0.53, -0.21], [0.9, 0.88, -0.285], [-0.9, 0.88, -0.285], "#a08058", { both: true });
  });
  k.solid(0, 0, 1.8, 0.5, 0, 0.47);
}

/** A flagpole `h` metres tall flying Kuwait's flag, waving downwind (the flag layer draws it). */
export function flagpole(k: Kit, h: number): void {
  const r0 = 0.05 + h * 0.006, L = Math.max(1.2, Math.min(9, h * 0.3));
  k.lod(1);
  tube(k, [0, 0, 0], r0, [0, h, 0], r0 * 0.55, "#d9dcdc", 6);
  k.flag(0, h - 0.15, 0, L, r0 * 0.6 + 0.03);
  k.lod(2);
  tube(k, [0, h, 0], r0 * 0.9, [0, h + r0 * 3, 0], 0, "#c9a24a", 6, { gloss: 0.6 });
  k.box(0, 0, 0, r0 * 6, 0.3, r0 * 6, CONC);
}

// ---- the middle of a roundabout -------------------------------------------------------------------

const PETUNIA = ["#c7438a", "#f0eee6", "#6a4fa3", "#d5484a"];

/** White sails of a dhow, standing as three bellied fins. */
function sculptSails(k: Kit, s: number): void {
  const sail = (x0: number, x1: number, xp: number, h: number, z: number) => {
    const t = 0.1 * s, pts: [number, number][] = [[x0, 0], [x1, 0], [xp, h], [(x0 + xp) / 2 - 0.8, h * 0.45]];
    const at = (i: number, d: number): P => [pts[i]![0] * s, 0.5 + pts[i]![1] * s, z * s + d * t], mid: P = [(x0 + x1) / 2 * s, 0.5 + h * 0.3 * s, z * s];
    for (const d of [-1, 1]) face(k, [at(0, d), at(1, d), at(2, d), at(3, d)], mid, "#f3efe4", { night: 0.12 });
    for (const [u, v] of [[1, 2], [2, 3], [3, 0]] as const) face(k, [at(u, -1), at(v, -1), at(v, 1), at(u, 1)], mid, "#dcd6c8");
  };
  sail(-2.2, 1.5, 1.3, 4.6, 0);
  sail(-3.1, -0.3, -0.5, 3.3, 0.6);
  sail(-0.2, 2.9, 2.7, 2.7, -0.6);
  k.box(-0.1 * s, 0.5, 0, 6.4 * s, 0.16 * s, 1.9 * s, "#d6cdb9");
}

/** An open pearl shell with its pearl: sandy outside, mother-of-pearl inside. */
function sculptShell(k: Kit, s: number): void {
  const half = (tilt: number, bulge: number) => {
    const ct = Math.cos(tilt), st = Math.sin(tilt), seg = 8, R = 2.3 * s;
    const pt = (i: number, f: number): P => {
      const a = (i / seg - 0.5) * 2.5, rr = R * f * (f === 1 && i % 2 ? 0.93 : 1), x = Math.cos(a) * rr, w = bulge * Math.sin(f * Math.PI * 0.85) * 0.55 * s;
      return [-1.1 * s + x * ct - w * st, 0.75 + x * st + w * ct, Math.sin(a) * rr];
    };
    // (a point far off on the shell's outer side, and one on its inner side)
    const far = (d: number): P => [-1.1 * s + st * 100 * bulge * d, 0.75 - ct * 100 * bulge * d, 0];
    for (let i = 0; i < seg; i++) for (const d of [-1, 1]) {
      const col = d < 0 ? (i % 2 ? "#e9dfca" : "#dfd4bc") : (i % 2 ? "#f6ece6" : "#f1e2dc");
      face(k, [pt(0, 0), pt(i, 0.55), pt(i + 1, 0.55)], far(d), col, d > 0 ? { gloss: 0.5 } : undefined);
      face(k, [pt(i, 0.55), pt(i, 1), pt(i + 1, 1), pt(i + 1, 0.55)], far(d), col, d > 0 ? { gloss: 0.5 } : undefined);
    }
  };
  half(0.3, -1);
  half(1.15, 1);
  k.ball(0.1 * s, 0.75 + 0.7 * s, 0, 0.5 * s, "#fbf8f0", { seg: 8, gloss: 0.8, night: 0.3 });
}

/** A dallah, the brass coffee pot. */
function sculptDallah(k: Kit, s: number): void {
  const brass = "#c7a14a", o = { gloss: 0.65, night: 0.1 };
  // radius and height of each ring of the pot's outline, from the foot up
  const prof: [number, number][] = [[0.6, 0], [0.38, 0.25], [0.85, 0.8], [0.8, 1.1], [0.42, 1.9], [0.36, 2.35], [0.62, 2.9], [0.14, 3.45]];
  for (let i = 0; i + 1 < prof.length; i++) {
    const [r0, y0] = prof[i]!, [r1, y1] = prof[i + 1]!;
    tube(k, [0, 0.5 + y0 * s, 0], r0 * s, [0, 0.5 + y1 * s, 0], r1 * s, i === 6 ? "#b8923e" : brass, 10, o);
  }
  tube(k, [0, 0.5 + 3.45 * s, 0], 0.07 * s, [0, 0.5 + 3.75 * s, 0], 0.07 * s, brass, 5, o);
  k.ball(0, 0.5 + 3.85 * s, 0, 0.14 * s, brass, { seg: 6, ...o });
  // the beak
  const y = 0.5 + 2.9 * s, tip: P = [1.75 * s, y + 0.25 * s, 0];
  for (const d of [-1, 1]) k.tri([0.5 * s, y, d * 0.22 * s], [0.38 * s, y - 0.55 * s, d * 0.1 * s], tip, brass, { both: true, ...o });
  k.tri([0.5 * s, y, -0.22 * s], [0.5 * s, y, 0.22 * s], tip, "#b8923e", { both: true, ...o });
  // the handle
  const hp: P[] = [[-0.55 * s, y - 0.1 * s, 0], [-1.3 * s, y - 0.25 * s, 0], [-1.35 * s, 0.5 + 1.5 * s, 0], [-0.78 * s, 0.5 + 1.15 * s, 0]];
  for (let i = 0; i < 3; i++) bar(k, hp[i]!, hp[i + 1]!, 0.12 * s, brass, o);
}

/** A falcon with its wings displayed, as on the state's emblem: fans of tapering bronze feathers. */
function sculptFalcon(k: Kit, s: number): void {
  const o = { gloss: 0.5, night: 0.1 }, t = 0.07 * s;
  const feather = (ax: number, ay: number, bx: number, by: number, w0: number, w1: number, col: string) => {
    const L = Math.hypot(bx - ax, by - ay), px = -(by - ay) / L, py = (bx - ax) / L;
    const c = (e: number, side: number, d: number): P => [(e ? bx : ax) + px * side * (e ? w1 : w0) / 2, (e ? by : ay) + py * side * (e ? w1 : w0) / 2, d * t];
    const mid: P = [(ax + bx) / 2, (ay + by) / 2, 0];
    for (const d of [-1, 1]) face(k, [c(0, -1, d), c(0, 1, d), c(1, 1, d), c(1, -1, d)], mid, col, o);
    for (const side of [-1, 1]) face(k, [c(0, side, -1), c(1, side, -1), c(1, side, 1), c(0, side, 1)], mid, col, o);
    face(k, [c(1, -1, -1), c(1, 1, -1), c(1, 1, 1), c(1, -1, 1)], mid, col, o);
  };
  const sy = 0.5 + 1.5 * s;
  for (const d of [-1, 1]) for (let i = 0; i < 6; i++) {
    const a = 0.38 + i * 0.22, len = (4.8 - i * 0.5) * s;
    feather(d * 0.25 * s, sy, d * (0.25 * s + Math.sin(a) * len), sy + Math.cos(a) * len, 0.95 * s, 0.14 * s, i % 2 ? "#a98444" : "#b8934e");
  }
  tube(k, [0, 0.5, 0], 0.5 * s, [0, 0.5 + 2.3 * s, 0], 0.3 * s, "#b08a48", 6, o);
  k.ball(0, 0.5 + 2.55 * s, 0, 0.36 * s, "#c9a252", { seg: 6, ...o });
  k.tri([0, 0.5 + 2.6 * s, 0.3 * s], [0, 0.5 + 2.2 * s, 0.5 * s], [0, 0.5 + 2.4 * s, 0.25 * s], "#3a3020", { both: true });
}

/**
 * The middle of a roundabout (a dawar) of radius r: a kerb ring painted yellow and black, grass and
 * flower beds, and at the centre a tiered fountain, a sculpture (seed % 4: dhow sails, pearl shell,
 * dallah coffee pot, falcon wings) or just lawn, petunias and a few date palms.
 */
export function roundaboutIsland(k: Kit, r: number, kind: "fountain" | "sculpture" | "grass", seed: number): void {
  const rnd = rng(seed), n = Math.max(12, Math.min(48, Math.round(Math.PI * r / 2.2) * 2));
  const p = (i: number, rad: number, y: number): P => [Math.cos(i / n * TAU) * rad, y, Math.sin(i / n * TAU) * rad];
  k.lod(0);
  disc(k, 0, 0.15, 0, r - 0.02, "#7c9656", n > 24 ? n / 2 : n);
  k.lod(1);
  for (let i = 0; i < n; i++) {
    const col = i % 2 ? "#26282b" : "#d9b62c";
    k.quad(p(i, r - 0.3, 0.17), p(i + 1, r - 0.3, 0.17), p(i + 1, r, 0.17), p(i, r, 0.17), col);
    k.quad(p(i + 1, r, 0), p(i, r, 0), p(i, r, 0.17), p(i + 1, r, 0.17), col);
  }
  const pick = Math.floor(rnd() * PETUNIA.length);
  if (kind === "grass") {
    ring(k, 0.17, r * 0.52, r * 0.68, i => PETUNIA[(pick + i % 2 * 2) % 4]!, 18);
    disc(k, 0, 0.18, 0, r * 0.16, PETUNIA[(pick + 1) % 4]!, 8);
    const np = 3 + Math.floor(rnd() * 3), a0 = rnd() * TAU;
    for (let i = 0; i < np; i++) {
      const a = a0 + i / np * TAU, rr = r * 0.34;
      k.place(Math.cos(a) * rr, 0.15, Math.sin(a) * rr, rnd() * TAU, () => datePalm(k, 6 + rnd() * 3.5, seed * 13 + i));
    }
    for (let i = 0; i < 6; i++) {
      const a = a0 + (i + 0.5) / 6 * TAU, rr = r * 0.82;
      k.place(Math.cos(a) * rr, 0.15, Math.sin(a) * rr, 0, () => shrub(k, seed * 7 + i * 4));
    }
    return;
  }
  const R = kind === "fountain" ? Math.max(2, Math.min(6, r * 0.42)) : Math.max(1.6, Math.min(4.5, r * 0.3));
  if (r > R + 3.4) ring(k, 0.17, r * 0.77, r * 0.86, i => PETUNIA[(pick + i % 2) % 4]!, 24);
  ring(k, 0.16, R, R + 1.4, i => i % 2 ? "#d9cdb4" : "#cfc2a6", 16);
  for (const yaw of [0, Math.PI / 4]) k.solid(0, 0, R * 1.55, R * 1.55, 0, kind === "fountain" ? 0.65 : 0.5, yaw);
  if (kind === "sculpture") {
    const s = Math.max(0.9, Math.min(2.4, r * 0.16));
    k.cyl(0, 0, 0, R, 0.5, "#e6dfcf", { seg: 12, caps: false });
    disc(k, 0, 0.5, 0, R, "#efe9dc", 12);
    const which = Math.abs(Math.floor(seed)) % 4;
    k.place(0, 0, 0, which === 1 ? -Math.PI / 2 : 0, () => [sculptSails, sculptShell, sculptDallah, sculptFalcon][which]!(k, s));
    k.solid(0, 0, s * 1.2, s * 1.2, 0.5, 0.5 + s * 3);
    return;
  }
  // the fountain: a tiled basin, two bowls on a stem, water falling between them
  const t = R / 4, water = "#7fc4dc", spray = "#c3e6f1", stone = "#efe9dc", wet = { gloss: 0.6, night: 0.15 };
  k.cyl(0, 0, 0, R, 0.65, "#e9e3d4", { seg: 16, caps: false });
  ring(k, 0.65, R - 0.3, R, "#f1ece0", 16);
  disc(k, 0, 0.6, 0, R - 0.3, water, 16, wet);
  const y1 = 0.6 + 1.3 * t, y2 = y1 + 1.5 * t;
  k.cyl(0, 0.6, 0, 0.36 * t, 1.4 * t, "#e3dccb", { caps: false });
  k.cyl(0, y1, 0, 0.4 * t, 0.5 * t, stone, { top: 1.7 * t, seg: 12, caps: false });
  ring(k, y1 + 0.5 * t, 1.45 * t, 1.7 * t, stone, 12);
  disc(k, 0, y1 + 0.47 * t, 0, 1.45 * t, water, 12, wet);
  k.cyl(0, y1 + 0.4 * t, 0, 0.22 * t, 1.2 * t, "#e3dccb", { caps: false });
  k.cyl(0, y2, 0, 0.25 * t, 0.34 * t, stone, { top: 0.95 * t, seg: 10, caps: false });
  ring(k, y2 + 0.34 * t, 0.78 * t, 0.95 * t, stone, 10);
  disc(k, 0, y2 + 0.31 * t, 0, 0.78 * t, water, 10, wet);
  tube(k, [0, y2 + 0.3 * t, 0], 0.1 * t, [0, y2 + 1.5 * t, 0], 0.02, spray, 5, { night: 0.3 });
  // (threads of water over each bowl's lip)
  const fall = (count: number, ra: number, ya: number, rb: number, yb: number, w: number) => {
    for (let i = 0; i < count; i++) {
      const a = (i + 0.5) / count * TAU, c = Math.cos(a), s = Math.sin(a), wx = -s * w, wz = c * w, rm = ra + (rb - ra) * 0.3, ym = ya + 0.12 * t;
      k.quad([c * ra - wx, ya, s * ra - wz], [c * rm - wx, ym, s * rm - wz], [c * rm + wx, ym, s * rm + wz], [c * ra + wx, ya, s * ra + wz], spray, { both: true, night: 0.25 });
      k.quad([c * rm - wx, ym, s * rm - wz], [c * rb - wx * 0.5, yb, s * rb - wz * 0.5], [c * rb + wx * 0.5, yb, s * rb + wz * 0.5], [c * rm + wx, ym, s * rm + wz], spray, { both: true, night: 0.25 });
    }
  };
  fall(10, 1.62 * t, y1 + 0.5 * t, 2.2 * t, 0.6, 0.09 * t);
  fall(6, 0.9 * t, y2 + 0.34 * t, 1.3 * t, y1 + 0.47 * t, 0.07 * t);
  k.solid(0, 0, 0.8 * t, 0.8 * t, 0.65, y2 + 0.3 * t);
  k.lod(2);
  k.cyl(0, 0.2, 0, R + 0.012, 0.25, "#2f7fa6", { seg: 16, caps: false });
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU, c = Math.cos(a), s = Math.sin(a), ra = R - 0.6, rb = R * 0.66, w = 0.06;
    k.tri([c * ra + s * w, 0.6, s * ra - c * w], [c * ra - s * w, 0.6, s * ra + c * w], [c * rb, 0.6 + 1.1 * t, s * rb], spray, { both: true, night: 0.25 });
  }
}

// ---- rooftop and wall clutter ---------------------------------------------------------------------

/** A white fibreglass water tank on a low steel stand (1.5 m across, 1.9 m high). */
export function roofTank(k: Kit): void {
  k.lod(1);
  k.cyl(0, 0.42, 0, 0.75, 1.2, "#efece2", { seg: 10, caps: false });
  k.cyl(0, 1.62, 0, 0.75, 0.2, "#e6e2d6", { seg: 10, top: 0.22, caps: false });
  k.lod(2);
  k.cyl(0, 1.82, 0, 0.22, 0.07, "#cfcabb", { seg: 6 });
  k.cyl(0, 1.0, 0, 0.765, 0.05, "#dcd8cb", { seg: 10, caps: false });
  k.box(0, 0.36, 0, 1.5, 0.06, 1.5, STEEL);
  for (const [x, z] of [[-0.68, -0.68], [0.68, -0.68], [-0.68, 0.68], [0.68, 0.68]] as const) post(k, x, 0, z, 0.07, 0.36, 0.07, STEEL);
  bar(k, [0.78, 0.55, 0], [0.78, 0, 0], 0.05, "#9a8f84");
}

/** A cluster of n satellite dishes on poles along a rail (along x), all looking the same way across town. */
export function satDishes(k: Kit, n: number, seed: number): void {
  const rnd = rng(seed), c = Math.cos(k.yaw), s = Math.sin(k.yaw), wx = -0.34, wz = 0.94;
  // (the same satellites for everyone: the way to them, in this frame)
  const lx = wx * c - wz * s, lz = wx * s + wz * c;
  k.lod(2);
  if (n > 1) bar(k, [-(n - 1) * 0.6 - 0.2, 0.05, 0], [(n - 1) * 0.6 + 0.2, 0.05, 0], 0.07, STEEL);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 1.2 + (rnd() - 0.5) * 0.2, z = (rnd() - 0.5) * 0.3, R = 0.34 + rnd() * 0.26, h = 0.6 + rnd() * 0.9;
    const col = ["#d9d9d2", "#c9c5b8", "#b8b2a2", "#b9a08a"][Math.floor(rnd() * 4)]!;
    const az = Math.atan2(lx, lz) + (rnd() - 0.5) * 0.25, el = 0.7 + rnd() * 0.25;
    const A: P = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)], U: P = [Math.cos(az), 0, -Math.sin(az)];
    const V: P = [A[1] * U[2] - A[2] * U[1], A[2] * U[0] - A[0] * U[2], A[0] * U[1] - A[1] * U[0]];
    const C: P = [x + A[0] * 0.15, h + R * 0.75, z + A[2] * 0.15];
    const rim = (j: number): P => { const a = j / 8 * TAU, cu = Math.cos(a) * R, cv = Math.sin(a) * R; return [C[0] + U[0] * cu + V[0] * cv, C[1] + U[1] * cu + V[1] * cv, C[2] + U[2] * cu + V[2] * cv]; };
    const apex: P = [C[0] - A[0] * R * 0.14, C[1] - A[1] * R * 0.14, C[2] - A[2] * R * 0.14], F: P = [C[0] + A[0] * R * 0.7, C[1] + A[1] * R * 0.7, C[2] + A[2] * R * 0.7];
    bar(k, [x, 0, z], [x, h + R * 0.7, z], 0.05, STEEL);
    for (let j = 0; j < 8; j++) {
      face(k, [apex, rim(j), rim(j + 1)], F, mix(col, "#6f6a60", 0.25));
      face(k, [apex, rim(j), rim(j + 1)], [C[0] - A[0] * 9, C[1] - A[1] * 9, C[2] - A[2] * 9], col);
    }
    strap(k, rim(6), F, 0.03, STEEL, "x");
    strap(k, F, [F[0] - A[0] * 0.16, F[1] - A[1] * 0.16, F[2] - A[2] * 0.16], 0.09, "#4a4e52", "x");
  }
}

/** A galvanised AC duct run along x on a roof (centred on the origin), with its package unit at the -x end. */
export function acDuct(k: Kit, length: number): void {
  const x0 = -length / 2, ux = Math.min(1.7, length * 0.45), dl = length - ux, dx = x0 + ux + dl / 2;
  k.lod(1);
  k.box(x0 + ux / 2, 0.12, 0, ux, 1.1, 1.3, "#c4c6c2");
  k.box(dx, 0.32, 0, dl, 0.45, 0.6, GALV, { gloss: 0.25 });
  k.lod(2);
  k.box(x0 + ux / 2, 0, 0, ux - 0.2, 0.12, 1.1, "#5b5f62");
  disc(k, x0 + ux / 2, 1.225, 0, 0.42, "#3a3e42", 8);
  k.quad([x0 + 0.15, 0.3, 0.652], [x0 + ux - 0.15, 0.3, 0.652], [x0 + ux - 0.15, 1.0, 0.652], [x0 + 0.15, 1.0, 0.652], "#8f9496");
  const nf = Math.max(1, Math.round(dl / 1.2));
  for (let i = 1; i <= nf; i++) {
    const x = x0 + ux + i * dl / nf - 0.03;
    post(k, x, 0.3, 0, 0.05, 0.49, 0.66, "#9aa0a3");
    if (i % 2) post(k, x - 0.1, 0, 0, 0.06, 0.32, 0.5, "#7d8386");
  }
  k.box(length / 2 - 0.3, 0, 0, 0.5, 0.32, 0.5, GALV);
}

/**
 * A row of n split-AC condensers along x (1.2 m apart, centred on the origin) hung on a wall that
 * stands at z = 0 and faces +z, 2.2 m above the frame's floor, with a drip stain down the wall under
 * each. `wall` is the wall's colour, which the stains darken.
 */
export function acUnits(k: Kit, n: number, wall = "#e6d8bd"): void {
  const stain = mix(wall, "#5a4a3a", 0.13), streak = mix(wall, "#5a4a3a", 0.24);
  k.lod(2);
  for (let i = 0; i < n; i++) {
    const r = rng(n * 31 + i * 7), x = (i - (n - 1) / 2) * 1.2, y = 2.2, w = 0.78, col = ["#e4e2da", "#d8d4c6", "#cfc9b6"][Math.floor(r() * 3)]!;
    k.box(x, y, 0.2, w, 0.54, 0.28, col);
    disc(k, x - 0.1, y + 0.27, 0.342, 0.19, "#4a4f53", 8, { facing: "z" });
    const px = x + w / 2 + 0.06, ph = 0.4 + r() * 0.5;
    strap(k, [x + w / 2, y + 0.2, 0.02], [px, y + 0.2, 0.02], 0.035, "#d9d6cc", "z");
    strap(k, [px, y + 0.2, 0.02], [px, y + 0.2 + ph, 0.02], 0.035, "#d9d6cc", "z");
    const l = 0.8 + r() * 0.7, sx = x + (r() - 0.5) * 0.3;
    k.quad([sx - 0.07, y - l, 0.006], [sx + 0.08, y - l, 0.006], [sx + 0.15, y - 0.2, 0.006], [sx - 0.13, y - 0.2, 0.006], stain);
    k.quad([sx - 0.02, y - l - 0.3, 0.009], [sx + 0.03, y - l - 0.3, 0.009], [sx + 0.06, y - 0.2, 0.009], [sx - 0.03, y - 0.2, 0.009], streak);
  }
}

// ---- sidewalks and alleys -------------------------------------------------------------------------

/** A municipal dumpster on wheels, paint faded, one lid left ajar (1.8 × 1.2 m, 1.35 m high). */
export function dumpster(k: Kit, colour: "green" | "yellow"): void {
  const body = colour === "green" ? "#5f8a68" : "#d4b548", lid = colour === "green" ? "#527a5a" : "#bfa040", y0 = 0.2, y1 = 1.15;
  k.prop("dumpster", 0, 0, 0, 0, [1.7, 1.3, 1.3], 0, () => dumpsterShape(k, body, lid, y0, y1));
  k.solid(0, 0, 1.8, 1.2, 0, 1.2);
}

function dumpsterShape(k: Kit, body: string, lid: string, y0: number, y1: number): void {
  const base: P[] = [[-0.75, y0, -0.5], [0.75, y0, -0.5], [0.75, y0, 0.5], [-0.75, y0, 0.5], [-0.75, y0, -0.5]];
  const top: P[] = [[-0.9, y1, -0.6], [0.9, y1, -0.6], [0.9, y1, 0.6], [-0.9, y1, 0.6], [-0.9, y1, -0.6]];
  k.lod(2);
  loft(k, [base, top], body);
  k.quad(base[0]!, base[1]!, base[2]!, base[3]!, "#3a3d3f");
  // (two lids, a few centimetres thick, hinged along the back edge: one shut, one propped up)
  const flap = (x0: number, x1: number, rise: number): void => {
    const c = Math.cos(rise), n = Math.sin(rise), L = 1.26, T = 0.05, at = (x: number, d: number, t: number): P => [x, y1 + 0.03 + d * n + t * c, -0.62 + d * c - t * n];
    k.quad(at(x0, L, T), at(x1, L, T), at(x1, 0, T), at(x0, 0, T), lid); k.quad(at(x0, 0, 0), at(x1, 0, 0), at(x1, L, 0), at(x0, L, 0), "#33403a");
    k.quad(at(x0, L, 0), at(x1, L, 0), at(x1, L, T), at(x0, L, T), lid); k.quad(at(x1, 0, 0), at(x0, 0, 0), at(x0, 0, T), at(x1, 0, T), lid);
    k.quad(at(x1, L, 0), at(x1, 0, 0), at(x1, 0, T), at(x1, L, T), lid); k.quad(at(x0, 0, 0), at(x0, L, 0), at(x0, L, T), at(x0, 0, T), lid);
  };
  flap(-0.93, -0.01, 0); flap(0.01, 0.93, 0.3);
  bar(k, [-0.93, y1 + 0.03, -0.64], [0.93, y1 + 0.03, -0.64], 0.05, "#3a3d3f");
  bar(k, [0.86, y1, 0.3], [0.86, y1 + 0.29, 0.26], 0.03, "#3a3d3f");
  k.quad([-0.9, y1, -0.6], [-0.9, y1, 0.6], [0.9, y1, 0.6], [0.9, y1, -0.6], "#1d1f20");
  for (const x of [-0.6, 0.6]) for (const z of [-0.38, 0.38]) post(k, x, 0, z, 0.07, 0.2, 0.2, "#2a2c2e");
  for (const s of [-1, 1]) bar(k, [s * 0.86, 0.85, -0.15], [s * 1.02, 0.85, -0.15], 0.07, "#3a3d3f");
  for (const x of [-0.45, 0.45]) k.quad([x - 0.04, y0 + 0.05, 0.517], [x + 0.04, y0 + 0.05, 0.517], [x + 0.04, y1 - 0.05, 0.607], [x - 0.04, y1 - 0.05, 0.607], lid);
}

/**
 * A mazalla: the shade over the cars outside a villa. Steel posts along the back (-z) edge of a
 * w × d patch, arms cantilevered out towards the street, striped cloth sagging between them.
 */
export function carport(k: Kit, w: number, d: number): void {
  const nb = Math.max(1, Math.round(w / 3.2)), zb = -d / 2 + 0.2, zf = d / 2, zm = zb + (zf - zb) * 0.45, frame = "#e3e0d6";
  const xs = Array.from({ length: nb + 1 }, (_, i) => -w / 2 + 0.15 + i * (w - 0.3) / nb);
  const arm: [number, number][] = [[zb, 2.5], [zm, 2.95], [zf, 2.82]];
  k.lod(1);
  for (const x of xs) {
    post(k, x, 0, zb, 0.14, 3.5, 0.14, frame);
    bar(k, [x, arm[0]![1], zb], [x, arm[1]![1], zm], 0.1, frame);
    bar(k, [x, arm[1]![1], zm], [x, arm[2]![1], zf], 0.09, frame);
    strap(k, [x, 3.45, zb], [x, arm[1]![1] + 0.04, zm], 0.04, frame, "x");
  }
  for (let i = 0; i < nb; i++) {
    const xa = xs[i]!, xb = xs[i + 1]!, xm = (xa + xb) / 2, sag = 0.26;
    for (let j = 0; j < 2; j++) {
      const [z0, y0] = arm[j]!, [z1, y1] = arm[j + 1]!, za = j ? z0 : z0 + 0.05, ya = y0 - 0.05, yb = y1 - 0.05;
      k.quad([xa, ya, za], [xm, ya - sag, za], [xm, yb - sag, z1], [xa, yb, z1], "#e3d6b8", { both: true });
      k.quad([xm, ya - sag, za], [xb, ya, za], [xb, yb, z1], [xm, yb - sag, z1], i % 2 ? "#7c9ab0" : "#5d8a6c", { both: true });
    }
    k.lod(2);
    const yf = arm[2]![1] - 0.05;
    k.quad([xa, yf - 0.16, zf], [xm, yf - sag - 0.16, zf], [xm, yf - sag, zf], [xa, yf, zf], "#cfc2a2", { both: true });
    k.quad([xm, yf - sag - 0.16, zf], [xb, yf - 0.16, zf], [xb, yf, zf], [xm, yf - sag, zf], "#cfc2a2", { both: true });
    k.lod(1);
  }
}

/** A palm frond as one folded leaf from `o`: heading `a`, climbing at `pitch`, `len` long. */
function frond(k: Kit, o: P, a: number, pitch: number, len: number, w: number, col: Col): void {
  const cx = Math.cos(a), cz = Math.sin(a), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const tip: P = [o[0] + cx * cp * len, o[1] + sp * len - len * 0.12, o[2] + cz * cp * len], f = 0.45, drop = w * 0.55;
  const m = (s: number): P => [o[0] + cx * cp * len * f - cz * w * s, o[1] + sp * len * f - drop, o[2] + cz * cp * len * f + cx * w * s];
  k.quad(o, m(1), tip, m(-1), col, { both: true });
}

/** A frond that arches out and droops: a folded stem and a hanging tip. */
function droop(k: Kit, o: P, a: number, len: number, w: number, fall: number, col: Col): void {
  const cx = Math.cos(a), cz = Math.sin(a);
  const p1: P = [o[0] + cx * len * 0.55, o[1] + len * 0.2, o[2] + cz * len * 0.55], p2: P = [o[0] + cx * len * 0.98, o[1] - len * fall, o[2] + cz * len * 0.98];
  const e = (p: P, s: number, ww: number, d: number): P => [p[0] - cz * ww * s, p[1] - d, p[2] + cx * ww * s];
  for (const s of [-1, 1]) {
    k.quad(o, p1, e(p1, s, w, w * 0.6), e(o, s, w * 0.25, 0), col, { both: true });
    k.tri(p1, p2, e(p1, s, w, w * 0.6), col, { both: true });
  }
}

/** A palm in a pot, about 1.6 m, for doorways and lobbies. */
export function pottedPalm(k: Kit, seed: number): void {
  const r = rng(seed), pot = ["#b9714d", "#e9e5da", "#5b5f62", "#c9b48b"][Math.floor(r() * 4)]!, h = 0.75 + r() * 0.4;
  k.lod(2);
  k.cyl(0, 0, 0, 0.2, 0.42, pot, { top: 0.29, seg: 6, caps: false });
  disc(k, 0, 0.38, 0, 0.27, "#4a3a2a", 6);
  tube(k, [0, 0.38, 0], 0.05, [0, h, 0], 0.04, "#7b6044", 4);
  const a0 = r() * TAU;
  for (let i = 0; i < 7; i++) frond(k, [0, h, 0], a0 + i * 0.9 + r() * 0.3, 0.25 + (i % 3) * 0.4, 0.7 + r() * 0.35, 0.13, i % 2 ? "#5f7f3f" : "#6f8a45");
}

/** A small solar garden light on a stake. */
export function solarLight(k: Kit): void {
  k.lod(2);
  post(k, 0, 0, 0, 0.03, 0.42, 0.03, "#4a4e52");
  k.box(0, 0.42, 0, 0.09, 0.1, 0.09, "#fff3cf", { night: 1 });
  k.box(0, 0.52, 0, 0.13, 0.025, 0.13, "#2b2e32");
}

/** An electrical junction box on a plinth: blue-grey, sloped cap, danger plate. */
export function junctionBox(k: Kit): void {
  k.lod(2);
  k.box(0, 0, 0, 1.0, 0.2, 0.55, CONC);
  k.box(0, 0.2, 0, 0.86, 1.05, 0.42, "#5f7f97");
  k.roof(0, 1.25, 0, 0.5, 0.1, 0.92, "#53707f", { yaw: Math.PI / 2, lean: -1 });
  k.quad([-0.005, 0.26, 0.212], [0.005, 0.26, 0.212], [0.005, 1.2, 0.212], [-0.005, 1.2, 0.212], "#33485a");
  k.sign(-0.21, 0.82, 0.215, 0.3, 0.2, { ar: "خطر كهرباء", en: "Danger", style: "plate" }, { thick: 0.004 });
  k.box(0.08, 0.68, 0.215, 0.03, 0.14, 0.02, "#2b2e32");
  k.solid(0, 0, 0.9, 0.5, 0, 1.3);
}

/** A grey telecom street cabinet with two doors and vents. */
export function telecomCabinet(k: Kit): void {
  k.lod(2);
  k.box(0, 0, 0, 1.4, 0.15, 0.5, CONC);
  k.box(0, 0.15, 0, 1.3, 1.3, 0.42, "#c3c6c3");
  k.box(0, 1.45, 0, 1.38, 0.06, 0.5, "#a9adab");
  k.quad([-0.006, 0.2, 0.212], [0.006, 0.2, 0.212], [0.006, 1.4, 0.212], [-0.006, 1.4, 0.212], "#6f7477");
  for (const x of [-0.33, 0.33]) for (let i = 0; i < 3; i++) {
    const y = 1.05 + i * 0.09;
    k.quad([x - 0.2, y, 0.212], [x + 0.2, y, 0.212], [x + 0.2, y + 0.045, 0.212], [x - 0.2, y + 0.045, 0.212], "#6f7477");
  }
  for (const x of [-0.08, 0.08]) k.box(x, 0.7, 0.215, 0.03, 0.14, 0.02, "#4a4e52");
  k.solid(0, 0, 1.3, 0.45, 0, 1.5);
}

/**
 * A date palm of the given height (to the base of its crown): a rough trunk with a slight lean, a
 * crown of fronds that arch and droop, bunches of dates under it. The crown spreads about
 * 2.2 + height × 0.12 m around the top of the trunk. Close by, the tree layer draws a real palm of
 * `kind` in its place (a date palm; or a Washingtonia fan palm, or a dead palm).
 */
export function datePalm(k: Kit, height: number, seed: number, kind: "date" | "fan" | "dead" = "date"): void {
  k.tree(kind, 0, 0, height, seed, () => palmShape(k, height, seed));
}

function palmShape(k: Kit, height: number, seed: number): void {
  const r = rng(seed), lean = (r() - 0.5) * 0.16 * height, la = r() * TAU, tr = 0.19 + height * 0.011;
  const top: P = [Math.cos(la) * lean, height, Math.sin(la) * lean], mid: P = [top[0] * 0.3, height * 0.5, top[2] * 0.3];
  const R = 2.2 + height * 0.12, a0 = r() * TAU, greens = ["#647f3c", "#6f8a45", "#5a7437"];
  k.lod(0);
  tube(k, [0, 0, 0], tr * 1.3, mid, tr, "#8a6d4c", 4);
  tube(k, mid, tr, top, tr * 0.95, "#7b6044", 4);
  for (let i = 0; i < 6; i++) frond(k, top, a0 + i * TAU / 6 + (r() - 0.5) * 0.3, i % 2 ? 0.85 : 0.4, R * (i % 2 ? 0.8 : 1), R * 0.21, greens[i % 3]!);
  k.lod(1);
  tube(k, [top[0], height - 0.7, top[2]], tr * 1.05, [top[0], height + 0.15, top[2]], tr * 1.7, "#6e563c", 5);
  for (let i = 0; i < 6; i++) {
    const old = r() < 0.22;
    droop(k, top, a0 + (i + 0.5) * TAU / 6 + (r() - 0.5) * 0.3, R * (0.9 + r() * 0.2), R * 0.2, old ? 0.6 : 0.2 + r() * 0.25, old ? "#a39258" : greens[(i + 1) % 3]!);
  }
  const dates = ["#c98a2e", "#d9a13a", "#8c4a2a"][Math.floor(r() * 3)]!;
  for (let i = 0; i < 3; i++) {
    const a = a0 + i * 2.2 + r(), d = tr + 0.3;
    k.cyl(top[0] + Math.cos(a) * d, height - 1.25, top[2] + Math.sin(a) * d, 0.2, 0.65, dates, { top: 0.03, seg: 4, caps: false });
  }
}

/**
 * A shade tree with a round, dusty canopy (a sidr or a ghaf): about 6 m tall and 6–7 m across.
 * Close by, the tree layer draws a real tree of `kind` in its place.
 */
export function shadeTree(k: Kit, seed: number, kind: "shade" | "garden" | "tamarisk" = "shade"): void {
  k.tree(kind, 0, 0, 6, seed, () => shadeShape(k, seed));
}

function shadeShape(k: Kit, seed: number): void {
  const r = rng(seed), R = 2.5 + r() * 0.8, hy = 3.8 + r() * 0.8, lx = (r() - 0.5) * 0.8, lz = (r() - 0.5) * 0.8;
  const leaf = ["#6f7f4f", "#7b8a55", "#657548"], bark = "#6e5a45";
  k.lod(0);
  tube(k, [0, 0, 0], 0.28, [lx, hy - R * 0.3, lz], 0.16, bark, 4);
  blob(k, [lx, hy, lz], R, R * 1.25, leaf, r);
  k.lod(1);
  for (let i = 0; i < 2; i++) {
    const a = r() * TAU + i * 2.6, d = R * 0.66, rr = R * (0.6 + r() * 0.15);
    blob(k, [lx + Math.cos(a) * d, hy - 0.3 + r() * 0.7, lz + Math.sin(a) * d], rr, rr * 1.2, leaf, r);
    bar(k, [lx * 0.6, hy * 0.55, lz * 0.6], [lx + Math.cos(a) * d * 0.8, hy - 0.5, lz + Math.sin(a) * d * 0.8], 0.12, bark);
  }
}

/** A shrub about a metre across; one in three is a bougainvillea in flower. */
export function shrub(k: Kit, seed: number): void {
  const r = rng(seed), R = 0.45 + r() * 0.3, bloom = r() < 0.34, a = r() * TAU;
  k.lod(2);
  blob(k, [0, R * 0.62, 0], R, R * 1.3, bloom ? ["#66783f", "#5d7040", "#c2477a", "#74844c", "#b23a8a"] : ["#66783f", "#5d7040", "#74844c"], r);
  // (the flowers in among the leaves, not a ball of them at its side)
  blob(k, [Math.cos(a) * R * 0.6, R * 0.55, Math.sin(a) * R * 0.6], R * 0.7, R * 0.95, bloom ? ["#6c7d45", "#c2477a", "#778a4e", "#d8648f"] : ["#6c7d45", "#778a4e"], r);
}

/** A clipped hedge along x, centred on the origin: 0.7 m wide, 1 m high. */
export function hedge(k: Kit, length: number): void {
  k.lod(1);
  k.box(0, 0, 0, length, 1, 0.7, "#5f7742", { grain: "leaf" });
  k.lod(2);
  // (new growth since the shears were last here)
  const n = Math.max(1, Math.round(length / 1.6)), r = rng(Math.round(length * 10));
  for (let i = 0; i < n; i++) k.box(-length / 2 + (i + 0.3 + r() * 0.4) * length / n, 0.7, (r() - 0.5) * 0.1, 0.5 + r() * 0.5, 0.34 + r() * 0.07, 0.6, r() < 0.5 ? "#718a4e" : "#587040", { grain: "leaf" });
  k.solid(0, 0, length, 0.7, 0, 1);
}

/** A one-piece plastic garden chair, facing +z. */
export function plasticChair(k: Kit, colour: string): void {
  const shade = mix(colour, "#000000", 0.12);
  k.lod(2);
  k.prop("chair", 0, 0, 0, 0, 0.86, 0, () => {
    for (const x of [-1, 1]) {
      bar(k, [x * 0.24, 0, 0.23], [x * 0.2, 0.43, 0.19], 0.04, colour);
      bar(k, [x * 0.24, 0, -0.25], [x * 0.2, 0.66, -0.2], 0.04, colour);
      bar(k, [x * 0.24, 0.64, -0.2], [x * 0.24, 0.64, 0.2], 0.045, colour);
      bar(k, [x * 0.24, 0.64, 0.18], [x * 0.21, 0.44, 0.2], 0.035, colour);
    }
    k.box(0, 0.42, 0, 0.44, 0.03, 0.44, colour);
    k.quad([-0.21, 0.45, -0.2], [0.21, 0.45, -0.2], [0.19, 0.86, -0.28], [-0.19, 0.86, -0.28], shade, { both: true });
  }, colour);
}

/** A white plastic garden table, 0.85 m square. */
export function plasticTable(k: Kit): void {
  k.lod(2);
  k.prop("ptable", 0, 0, 0, 0, 0.712, 0, () => {
    k.box(0, 0.69, 0, 0.85, 0.035, 0.85, WHITE);
    for (const x of [-1, 1]) for (const z of [-1, 1]) bar(k, [x * 0.38, 0, z * 0.38], [x * 0.32, 0.69, z * 0.32], 0.05, "#e2ddd0");
  }, WHITE);
}

// ---- beachfront and coast -------------------------------------------------------------------------

/**
 * A breakwater strip along x, centred on the origin: a rubble bank 4 m deep and half a metre high
 * with concrete tetrapods and rocks jumbled over it, to about 1.6 m.
 */
export function tetrapods(k: Kit, length: number, seed: number): void {
  const r = rng(seed), hx = length / 2, top = 0.55, bank: [number, number][] = [[-2, 0], [-0.9, top], [0.9, top], [2, 0]];
  k.lod(1);
  loft(k, [bank.map(([z, y]) => [-hx, y, z] as P), bank.map(([z, y]) => [hx, y, z] as P)], "#8f8a80");
  for (const s of [-1, 1]) k.quad([s * hx, 0, -2 * s], [s * hx, 0, 2 * s], [s * hx, top, 0.9 * s], [s * hx, top, -0.9 * s], "#858076");
  k.lod(2);
  const n = Math.max(2, Math.round(length / 0.72)), cols = ["#b9b2a4", "#aea799", "#c2bbad", "#a39c8f"];
  for (let i = 0; i < n; i++) {
    const x = -hx + 0.8 + (i + r() * 0.6) * (length - 1.6) / n, z = ((i * 2 % 3) - 1) * 1.05 + (r() - 0.5) * 0.5;
    const len = 0.8 + r() * 0.22, base = Math.abs(z) < 0.9 ? top : top * (2 - Math.abs(z)) / 1.1;
    const c: P = [x, base + len * 0.3 - 0.12 + r() * 0.15, z], yaw = r() * TAU, tip = (r() - 0.5) * 0.9, col = cols[Math.floor(r() * cols.length)]!;
    for (let j = 0; j < 4; j++) {
      // (a tetrapod's four legs, then the whole thing tipped and turned)
      const ph = j * TAU / 3, d0: P = j === 3 ? [0, 1, 0] : [0.943 * Math.cos(ph), -0.333, 0.943 * Math.sin(ph)];
      const d1: P = [d0[0], d0[1] * Math.cos(tip) - d0[2] * Math.sin(tip), d0[1] * Math.sin(tip) + d0[2] * Math.cos(tip)];
      const d: P = [d1[0] * Math.cos(yaw) + d1[2] * Math.sin(yaw), d1[1], -d1[0] * Math.sin(yaw) + d1[2] * Math.cos(yaw)];
      prism3(k, c, [c[0] + d[0] * len, c[1] + d[1] * len, c[2] + d[2] * len], 0.3, 0.2, col);
    }
  }
  for (let i = 0; i < Math.round(length / 2.5); i++) {
    const x = -hx + 0.6 + r() * (length - 1.2), s = r() < 0.5 ? -1 : 1, w = 0.5 + r() * 0.5;
    k.box(x, 0, s * (1.55 + r() * 0.35), w, 0.3 + r() * 0.3, 0.4 + r() * 0.4, ["#7f7a70", "#8b867c", "#958f84"][Math.floor(r() * 3)]!, { yaw: r() * 3 });
  }
  k.solid(0, 0, length, 3.4, 0, 1.1);
}

/** A beach umbrella: "wood" is a thatched palapa with a table round its post, "plastic" a striped parasol in `colour`. */
export function beachUmbrella(k: Kit, kind: "wood" | "plastic", colour = "#2f7fb8"): void {
  if (kind === "wood") {
    // (palm thatch in three skirts, each hung out over the one below, on poles from a hub)
    const N = 14, skirt = (y0: number, r0: number, y1: number, r1: number, a: string, b: string) => {
      const at = (i: number, r: number, y: number, dip = 0): P => { const t = (i % N) / N * TAU; return [Math.cos(t) * r, y - dip, Math.sin(t) * r]; };
      for (let i = 0; i < N; i++) k.quad(at(i + 1, r0, y0, (i + 1) % N % 2 * 0.07), at(i, r0, y0, i % 2 * 0.07), at(i, r1, y1), at(i + 1, r1, y1), i % 3 ? a : b, { both: true });
    };
    k.lod(1);
    skirt(1.98, 1.95, 2.4, 1.3, "#a5895a", "#97794a");
    skirt(2.28, 1.45, 2.76, 0.72, "#b3965f", "#a68950");
    skirt(2.62, 0.86, 3.12, 0.07, "#bea068", "#b0925a");
    k.lod(2);
    tube(k, [0, 0, 0], 0.09, [0, 3.05, 0], 0.065, "#7d6243", 8);
    for (let i = 0; i < 7; i++) { const t = i / 7 * TAU; bar(k, [Math.cos(t) * 0.07, 2.2, Math.sin(t) * 0.07], [Math.cos(t) * 1.6, 2.12, Math.sin(t) * 1.6], 0.045, "#7d6243"); }
    tube(k, [0, 3.04, 0], 0.12, [0, 3.3, 0], 0.03, "#8f7646", 8);
    k.cyl(0, 0.76, 0, 0.55, 0.045, "#9a7b55", { seg: 14 });
    return;
  }
  k.lod(1);
  k.prop("umbrella", 0, 0, 0, 0, [2.61, 2.6, 2.61], 0, () => {
    const apex: P = [0, 2.5, 0], rim = (i: number, y = 2.1): P => [Math.cos(i / 8 * TAU) * 1.3, y, Math.sin(i / 8 * TAU) * 1.3];
    k.lod(1);
    for (let i = 0; i < 8; i++) k.tri(apex, rim(i + 1), rim(i), i % 2 ? WHITE : colour, { both: true });
    k.lod(2);
    for (let i = 0; i < 8; i++) k.quad(rim(i, 1.96), rim(i + 1, 1.96), rim(i + 1), rim(i), i % 2 ? WHITE : colour, { both: true });
    tube(k, [0, 0, 0], 0.025, [0, 2.55, 0], 0.025, "#e9e9e4", 4);
    k.cyl(0, 0, 0, 0.24, 0.09, "#d9d4c6", { seg: 6 });
  }, colour);
}

/** A beach volleyball net along x (9.5 m between the posts), with the court's tape on the sand (8 × 16 m). */
export function volleyballNet(k: Kit): void {
  k.lod(2);
  for (const s of [-1, 1]) {
    tube(k, [s * 4.9, 0, 0], 0.05, [s * 4.9, 2.55, 0], 0.05, "#d9b62c", 5);
    strap(k, [s * 4.9, 2.43, 0], [s * 4.75, 2.43, 0], 0.03, "#e9e5da");
    strap(k, [s * 4, 0.02, -8], [s * 4, 0.02, 8], 0.07, "#2a5fa8", "y");
    strap(k, [-4, 0.02, s * 8], [4, 0.02, s * 8], 0.07, "#2a5fa8", "y");
  }
  strap(k, [-4.75, 2.4, 0], [4.75, 2.4, 0], 0.07, "#f4f2ec");
  strap(k, [-4.75, 1.45, 0], [4.75, 1.45, 0], 0.05, "#f4f2ec");
  for (let i = 1; i < 4; i++) strap(k, [-4.75, 1.45 + i * 0.24, 0], [4.75, 1.45 + i * 0.24, 0], 0.025, "#3a3d42");
  for (let i = 0; i <= 12; i++) strap(k, [-4.75 + i * 9.5 / 12, 1.45, 0], [-4.75 + i * 9.5 / 12, 2.4, 0], i % 12 ? 0.025 : 0.06, i % 12 ? "#3a3d42" : "#f4f2ec");
}

/** A small fibreglass fishing skiff with an outboard (6.4 m, bow to +x), pulled up on the sand and heeled over. */
export function fishingBoat(k: Kit, seed: number): void {
  const r = rng(seed), stripe = ["#2f6fa8", "#2f8f8a", "#b8402f", "#3f7a4a", "#d9a13a"][Math.floor(r() * 5)]!;
  const roll = (0.1 + r() * 0.08) * (r() < 0.5 ? -1 : 1), cr = Math.cos(roll), sr = Math.sin(roll), hull = "#ece9e0";
  // each station: x, then height and half-breadth of the gunwale, the stripe's lower edge and the chine, then the keel
  const st = [[-3.0, 0.78, 0.95, 0.62, 0.93, 0.24, 0.78, 0], [-0.5, 0.8, 1.0, 0.64, 0.98, 0.24, 0.8, 0], [2.0, 0.92, 0.72, 0.76, 0.69, 0.38, 0.45, 0.08], [3.4, 1.1, 0, 0.94, 0, 0.62, 0, 0.42]];
  let low = 0;
  const raw = (p: P): P => [p[0], p[1] * cr - p[2] * sr, p[1] * sr + p[2] * cr];
  const rings = st.map(s => [[s[0]!, s[1]!, -s[2]!], [s[0]!, s[3]!, -s[4]!], [s[0]!, s[5]!, -s[6]!], [s[0]!, s[7]!, 0], [s[0]!, s[5]!, s[6]!], [s[0]!, s[3]!, s[4]!], [s[0]!, s[1]!, s[2]!]] as P[]);
  for (const ring of rings) for (const p of ring) low = Math.min(low, raw(p)[1]);
  const t = (p: P): P => { const q = raw(p); return [q[0], q[1] - low, q[2]]; };
  const tr = rings.map(ring => ring.map(t));
  k.lod(1);
  loft(k, tr, (_, j) => j === 0 || j === 5 ? stripe : hull, { both: true });
  const e = tr[0]!, mid = t([0, 0.4, 0]);
  face(k, [e[0]!, e[1]!, e[5]!, e[6]!], mid, stripe);
  face(k, [e[1]!, e[2]!, e[4]!, e[5]!], mid, hull);
  face(k, [e[2]!, e[3]!, e[4]!], mid, hull);
  k.quad(t([-3, 0.26, -0.76]), t([-3, 0.26, 0.76]), t([2, 0.4, 0.44]), t([2, 0.4, -0.44]), "#cfcbc0", { both: true });
  k.lod(2);
  k.quad(t([2, 0.9, -0.72]), t([2, 0.9, 0.72]), t([3.38, 1.08, 0.02]), t([3.38, 1.08, -0.02]), "#dedad0", { both: true });
  for (const x of [-1.5, 0.5]) tbox(k, t, x, 0.56, 0, 0.3, 0.04, 1.9, "#d9d5ca");
  tbox(k, t, -3.22, 0.62, 0, 0.36, 0.5, 0.3, r() < 0.5 ? "#2b2f36" : "#e4e2da");
  tbox(k, t, -3.2, 0.0, 0, 0.12, 0.64, 0.1, "#3d4247");
  tbox(k, t, 1.2, 0.5, 0.4, 0.5, 0.3, 0.4, ["#3f6fa0", "#d9d5ca", "#b8402f"][Math.floor(r() * 3)]!);
  k.solid(0, 0, 6.2, 1.9, 0, 0.8);
}

/**
 * A traditional wooden dhow, 18 m, bow to +x, afloat: y = 0 is the waterline and the keel is 1 m
 * under it (raise it by 1 m to stand it on the ground). Raked stem, high stern with an awning over
 * the poop deck, a forward-raking mast with the lateen yard hoisted and its sail furled. The main
 * deck (y = 1.7) and the poop (y = 2.9, up three steps) can be walked on.
 */
export function dhow(k: Kit): void {
  // each station, from the stern: [x, y, half-breadth] of the rail, the band under it, the wale, the bilge, and the keel
  const st: P[][] = [
    [[-8.4, 3.9, 1.45], [-8.35, 3.55, 1.5], [-8.2, 2.2, 1.55], [-7.8, 0.3, 0.9], [-7.6, -0.5, 0]],
    [[-5.4, 3.5, 2.1], [-5.4, 3.15, 2.15], [-5.4, 1.7, 2.25], [-5.4, -0.2, 1.5], [-5.4, -1, 0]],
    [[-1.8, 2.5, 2.4], [-1.8, 2.15, 2.45], [-1.8, 1.2, 2.5], [-1.8, -0.4, 1.8], [-1.8, -1, 0]],
    [[2.3, 2.4, 2.3], [2.3, 2.05, 2.33], [2.3, 1.2, 2.35], [2.3, -0.4, 1.6], [2.3, -1, 0]],
    [[5.4, 2.8, 1.5], [5.4, 2.45, 1.5], [5.4, 1.5, 1.45], [5.4, 0, 0.8], [5.4, -0.9, 0]],
    [[6.9, 3.4, 0.85], [6.87, 3.05, 0.84], [6.75, 2.1, 0.8], [6.5, 0.6, 0.42], [6.3, -0.6, 0]],
    [[9.7, 4.75, 0], [9.5, 4.3, 0], [9.0, 3.3, 0], [8.3, 1.9, 0], [7.5, 0.2, 0]],
  ];
  const side = (s: P[], d: number, from: number, to: number): P[] => s.slice(from, to).map(p => [p[0], p[1], p[2] * d] as P);
  const teak = "#94683c", rail = "#6b4a2c", dark = "#7d5632", lime = "#d6cfbd", plank = "#a8855a", canvas = "#e6dcc3";
  k.lod(0);
  loft(k, st.map(s => [...side(s, -1, 2, 5), ...side(s, 1, 2, 4).reverse()]), (_, j) => j === 0 || j === 3 ? dark : lime);
  for (const d of [-1, 1]) loft(k, st.map(s => side(s, d, 0, 3)), (_, j) => j ? teak : rail, { both: true });
  const e = st[0]!, inb: P = [0, 1.5, 0], L = (i: number): P => [e[i]![0], e[i]![1], -e[i]![2]], Rr = (i: number): P => e[i]!;
  face(k, [L(0), L(1), Rr(1), Rr(0)], inb, "#e8e0cc");
  face(k, [L(1), L(2), Rr(2), Rr(1)], inb, teak);
  face(k, [L(2), L(3), Rr(3), Rr(2)], inb, dark);
  face(k, [L(3), e[4]!, Rr(3)], inb, lime);
  // decks: the main deck, the foredeck a step up, the poop over the stern
  const deck = (pts: [number, number][], y: number) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [xa, ba] = pts[i]!, [xb, bb] = pts[i + 1]!;
      face(k, [[xa, y, -ba], [xa, y, ba], [xb, y, bb], [xb, y, -bb]], [xa, y - 5, 0], plank);
    }
  };
  deck([[-4.7, 2.2], [-1.8, 2.44], [2.3, 2.32], [5.4, 1.44]], 1.7);
  deck([[5.4, 1.46], [6.9, 0.8], [8.4, 0]], 2.3);
  deck([[-8.3, 1.5], [-5.4, 2.13], [-4.7, 2.2]], 2.9);
  k.quad([-4.7, 1.7, 2.2], [-4.7, 1.7, -2.2], [-4.7, 2.9, -2.2], [-4.7, 2.9, 2.2], teak);
  k.quad([5.4, 1.7, -1.45], [5.4, 1.7, 1.45], [5.4, 2.3, 1.45], [5.4, 2.3, -1.45], teak);
  tube(k, [1.4, 1.7, 0], 0.2, [2.4, 12.5, 0], 0.1, "#7a5a3a", 5);
  const ya: P = [7.3, 6.3, 0.35], yb: P = [-4.4, 14.0, 0.35];
  bar(k, ya, yb, 0.42, canvas);
  k.solid(0.35, 0, 10.1, 4.4, -1, 1.7);
  k.solid(6.8, 0, 2.8, 1.8, -1, 2.3);
  k.solid(-6.5, 0, 3.6, 3.9, -1, 2.9);
  for (const d of [-1, 1]) k.solid(0.35, d * 2.35, 10.1, 0.2, 1.7, 2.45);
  k.lod(1);
  bar(k, [ya[0] + 0.5, ya[1] - 0.45, 0.35], [yb[0] - 0.4, yb[1] + 0.1, 0.35], 0.14, "#6b4a2c");
  k.beam(-7.75, -0.7, 0, -8.5, 3.2, 0, 0.12, rail, { tall: 0.75 });
  bar(k, [-8.5, 3.2, 0], [-7.2, 3.75, 0], 0.09, rail);
  // rigging
  const head: P = [2.38, 12.3, 0];
  for (const [x, z] of [[-0.6, -2.4], [-0.6, 2.4], [0.9, -2.4], [0.9, 2.4]] as const) strap(k, head, [x, 2.45, z], 0.04, "#3d3428", "x");
  strap(k, head, [9.4, 4.4, 0], 0.04, "#3d3428", "z");
  strap(k, [2.3, 9.6, 0.2], [-3.2, 2.0, 1.0], 0.04, "#3d3428", "z");
  // the awning over the poop
  for (const x of [-8.0, -5.1]) for (const z of [-1.55, 1.55]) post(k, x, 2.9, z, 0.09, 2.15, 0.09, rail);
  for (const d of [-1, 1]) k.quad([-8.3, 5.4, 0], [-4.8, 5.4, 0], [-4.8, 5.02, d * 1.9], [-8.3, 5.02, d * 1.9], d > 0 ? canvas : "#ddd2b6", { both: true });
  // the band of paint along the stern quarter
  for (const d of [-1, 1]) loft(k, [st[0]!, st[1]!].map(s => [[s[1]![0], s[1]![1] - 0.05, (s[1]![2] + 0.015) * d], [s[1]![0], s[1]![1] - 0.4, (s[1]![2] + 0.02) * d]] as P[]), "#2f8f8a", { both: true });
  k.lod(2);
  [2.6, 2.3, 2.0].forEach((y, i) => {
    k.box(-4.55 + i * 0.3, 1.7, 1.5, 0.3, y - 1.7, 0.9, plank);
    k.solid(-4.55 + i * 0.3, 1.5, 0.3, 0.9, 1.7, y);
  });
  k.quad([-4.69, 1.7, -0.4], [-4.69, 1.7, 0.4], [-4.69, 2.75, 0.4], [-4.69, 2.75, -0.4], "#3a2a1c");
  k.box(-0.6, 1.7, -0.9, 1.3, 0.7, 1.0, "#8f7a55");
  k.box(0.5, 1.7, 1.0, 0.8, 0.55, 0.8, "#7d6a48");
  k.cyl(3.6, 1.7, -0.9, 0.38, 0.85, "#6b4a2c", { seg: 6 });
  k.cyl(4.3, 1.7, 0.5, 0.36, 0.8, "#3f6fa0", { seg: 6 });
  disc(k, 3.4, 1.72, 0.9, 0.5, "#cdbb8c", 8);
  for (const x of [-7.6, -5.4]) k.box(x, 4.7, 0, 0.16, 0.24, 0.16, "#ffd9a0", { night: 1 });
  for (let i = 1; i < 6; i++) {
    const f = i / 6, x = ya[0] + (yb[0] - ya[0]) * f, y = ya[1] + (yb[1] - ya[1]) * f;
    strap(k, [x - 0.14, y - 0.22, 0.57], [x + 0.14, y + 0.22, 0.57], 0.07, "#5a4630", "z");
  }
}

/** A jet ski beached on the sand, 3.1 m, bow to +x. */
export function jetSki(k: Kit, colour: string): void {
  const st = [[-1.4, 0.45, 0.5, 0.15, 0.45, 0.05, 0.55, 0.3], [0.3, 0.5, 0.58, 0.15, 0.5, 0, 0.75, 0.28], [1.3, 0.55, 0.4, 0.25, 0.3, 0.1, 0.72, 0.2], [1.75, 0.6, 0, 0.45, 0, 0.35, 0.62, 0]];
  const hull = st.map(s => [[s[0]!, s[1]!, -s[2]!], [s[0]!, s[3]!, -s[4]!], [s[0]!, s[5]!, 0], [s[0]!, s[3]!, s[4]!], [s[0]!, s[1]!, s[2]!]] as P[]);
  const top = st.map(s => [[s[0]!, s[1]!, -s[2]!], [s[0]!, s[6]!, -s[7]!], [s[0]!, s[6]!, s[7]!], [s[0]!, s[1]!, s[2]!]] as P[]);
  const dark = mix(colour, "#000000", 0.25);
  k.lod(2);
  loft(k, hull, "#e9e6de");
  for (let i = 0; i < 3; i++) {
    const m: P = [(st[i]![0]! + st[i + 1]![0]!) / 2, 0.3, 0];
    for (let j = 0; j < 3; j++) face(k, [top[i]![j]!, top[i]![j + 1]!, top[i + 1]![j + 1]!, top[i + 1]![j]!], m, j === 1 ? colour : dark);
  }
  const h = hull[0]!, t = top[0]!, c: P = [0, 0.3, 0];
  face(k, [h[0]!, h[1]!, h[3]!, h[4]!], c, "#d9d6ce");
  face(k, [h[1]!, h[2]!, h[3]!], c, "#d9d6ce");
  face(k, [t[0]!, t[1]!, t[2]!, t[3]!], c, dark);
  k.box(-0.55, 0.6, 0, 1.25, 0.2, 0.4, "#25282c");
  k.box(0.75, 0.72, 0, 0.55, 0.14, 0.34, "#25282c");
  bar(k, [0.5, 0.76, 0], [0.32, 1.06, 0], 0.09, "#25282c");
  bar(k, [0.32, 1.06, -0.34], [0.32, 1.06, 0.34], 0.05, "#3d4247");
  k.solid(0.15, 0, 3.1, 1.1, 0, 0.7);
}

// ---- the catalogue --------------------------------------------------------------------------------

export const CATALOG: Record<string, (k: Kit) => void> = {
  gantry: k => gantry(k, 24, [{ ar: "مدينة الكويت", en: "Kuwait City" }, { ar: "السالمية", en: "Salmiya" }, { ar: "الفحيحيل", en: "Fahaheel" }]),
  gantrySmall: k => gantry(k, 13, [{ ar: "المطار", en: "Airport" }, { ar: "الجهراء", en: "Jahra" }]),
  streetSign: k => streetSign(k, { ar: "شارع الخليج العربي", en: "Arabian Gulf St" }),
  streetSignGreen: k => streetSign(k, { ar: "شارع سالم المبارك", en: "Salem Al Mubarak St" }, "green"),
  highwayLamp: k => highwayLamp(k),
  streetLamp: k => streetLamp(k),
  trafficLight: k => trafficLight(k),
  uTurnSign: k => uTurnSign(k),
  // (every road sign, a post each, in a row)
  roadSigns: k => (Object.keys(ROAD_SIGNS) as RoadSignId[]).forEach((id, i, all) => k.place((i - (all.length - 1) / 2) * 1.1, 0, 0, 0, () => signPost(k, [id]))),
  roundaboutEntry: k => signPost(k, ["roundabout", "give-way"]),
  medianNose: k => signPost(k, ["keep-right"], { rear: ["no-u-turn"], clear: 1.2, scale: 1.2 }),
  speedCamera: k => speedCamera(k),
  jersey: k => jersey(k, 16),
  kerbYellow: k => kerb(k, 10, "yellow-black"),
  kerbRed: k => kerb(k, 10, "red-white"),
  kerbPlain: k => kerb(k, 10, "plain"),
  footbridge: k => footbridge(k, 26),
  busShelter: k => busShelter(k, 0),
  busShelter2: k => busShelter(k, 1),
  roundaboutFountain: k => roundaboutIsland(k, 12, "fountain", 1),
  roundaboutSails: k => roundaboutIsland(k, 12, "sculpture", 4),
  roundaboutShell: k => roundaboutIsland(k, 12, "sculpture", 5),
  roundaboutDallah: k => roundaboutIsland(k, 12, "sculpture", 6),
  roundaboutFalcon: k => roundaboutIsland(k, 12, "sculpture", 7),
  roundaboutGrass: k => roundaboutIsland(k, 12, "grass", 3),
  roundaboutSmall: k => roundaboutIsland(k, 6, "fountain", 2),
  bollard: k => bollard(k),
  bench: k => bench(k),
  flagpole: k => flagpole(k, 12),
  roofTank: k => roofTank(k),
  satDishes: k => satDishes(k, 4, 5),
  acDuct: k => acDuct(k, 8),
  acUnits: k => { k.box(0, 0, -0.1, 6, 3.4, 0.2, "#e6d8bd"); acUnits(k, 4); },
  dumpsterGreen: k => dumpster(k, "green"),
  dumpsterYellow: k => dumpster(k, "yellow"),
  carport: k => carport(k, 6.4, 5.5),
  carportWide: k => carport(k, 10, 5.5),
  pottedPalm: k => pottedPalm(k, 3),
  solarLight: k => solarLight(k),
  junctionBox: k => junctionBox(k),
  telecomCabinet: k => telecomCabinet(k),
  datePalm: k => datePalm(k, 8, 1),
  datePalmTall: k => datePalm(k, 12, 7),
  datePalms: k => { for (let i = 0; i < 5; i++) k.place(i * 6 - 12, 0, 0, 0, () => datePalm(k, 5 + i * 1.6, i + 20)); },
  shadeTree: k => shadeTree(k, 2),
  shrub: k => { for (let i = 0; i < 4; i++) k.place(i * 1.6 - 2.4, 0, 0, 0, () => shrub(k, i + 1)); },
  hedge: k => hedge(k, 8),
  plasticChair: k => { plasticChair(k, "#eeeae0"); k.place(1.1, 0, 0.1, -0.6, () => plasticChair(k, "#2f6f4f")); },
  plasticTable: k => plasticTable(k),
  tetrapods: k => tetrapods(k, 20, 3),
  beachUmbrellaWood: k => beachUmbrella(k, "wood"),
  beachUmbrellaPlastic: k => beachUmbrella(k, "plastic", "#c8322a"),
  volleyballNet: k => volleyballNet(k),
  fishingBoat: k => fishingBoat(k, 4),
  fishingBoat2: k => fishingBoat(k, 9),
  dhow: k => dhow(k),
  jetSki: k => jetSki(k, "#d9372c"),
};
