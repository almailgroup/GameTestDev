/**
 * What's in a diwaniya and nowhere else (./gatherings.ts sets it out): seats that run on along the walls, low
 * tables laid for guests, the corner the coffee's made in, and what each house keeps about it: a model of the
 * family's boat and what its divers went down with, a camel saddle and a falcon's perch, drums, a wall of
 * scarves, a wireless nobody's moved in fifty years. Drawn as items.ts is, each in its own frame.
 */
import { Layer, PIC } from "../blocks/textures";
import * as I from "./items";
import type { Item, Palette } from "./items";
import { mat, Pat, pic, type Mat, type Mesher } from "./mesher";
import { wheel } from "./pieces";

type V = readonly [number, number, number];
const C = (c: string, g = 0.2, glow = 0, pat: Pat = Pat.None): Mat => mat(c, Layer.Plain, g, glow, pat), CLOTH = (c: string): Mat => mat(c, Layer.Weave), TIMBER = (c: string, g = 0.3): Mat => mat(c, Layer.Wood, g);
const BRASS = C("#c39a45", 0.8), GILT = C("#c9a24a", 0.85), STEEL = C("#b4b8bb", 0.85), BLACK = C("#17181b", 0.5), WHITE = C("#f3f1ec", 0.35), CHINA = C("#fbfaf6", 0.85), TEA = C("#9a4a16", 0.85, 0.05), DATES = C("#4a2716", 0.4), ROPE = CLOTH("#c2a878"), HIDE = C("#e6d6b4", 0.15), LEATHER = C("#5b3522", 0.35), CREAM = CLOTH("#e6dcc4");
export const SADU = pic(Layer.Sadu), SADUS: readonly Mat[] = [SADU, { ...SADU, pat: Pat.Blue }, { ...SADU, pat: Pat.Green }, { ...SADU, pat: Pat.Teal }, SADU];

/** a pipe along some points, its thickness at each: a horn, a rope, a boat's spar */
export function tube(m: Mesher, p: readonly V[], r: readonly number[], seg: number, c: Mat): void {
  if (m.lite) seg = Math.max(3, Math.round(seg * 0.6));
  const ring = p.map((q, k) => {
    const a = p[Math.max(0, k - 1)]!, b = p[Math.min(p.length - 1, k + 1)]!, d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0]!, d[1]!, d[2]!) || 1, x = d[0]! / l, y = d[1]! / l, z = d[2]! / l;
    const up = Math.abs(y) > 0.9 ? [1, 0, 0] : [0, 1, 0], ux = up[1]! * z - up[2]! * y, uy = up[2]! * x - up[0]! * z, uz = up[0]! * y - up[1]! * x, n = Math.hypot(ux, uy, uz) || 1, ax = ux / n, ay = uy / n, az = uz / n, bx = y * az - z * ay, by = z * ax - x * az, bz = x * ay - y * ax;
    return Array.from({ length: seg + 1 }, (_, i): [number, number, number] => { const t = i / seg * Math.PI * 2, s = Math.sin(t) * r[k]!, o = Math.cos(t) * r[k]!; return [q[0] + ax * o + bx * s, q[1] + ay * o + by * s, q[2] + az * o + bz * s]; });
  });
  for (let k = 0; k + 1 < ring.length; k++) for (let i = 0; i < seg; i++) m.quad(ring[k]![i]!, ring[k]![i + 1]!, ring[k + 1]![i + 1]!, ring[k + 1]![i]!, c);
}
/** the same, seen from its inside too (a sail, a horn's mouth) */
const both = (m: Mesher, a: V, b: V, c: V, d: V, t: Mat, uv: readonly number[] | null = null): void => { m.quad(a, b, c, d, t, uv); m.quad(d, c, b, a, t, uv ? [uv[6]!, uv[7]!, uv[4]!, uv[5]!, uv[2]!, uv[3]!, uv[0]!, uv[1]!] : null); };

// ---- sitting along the walls --------------------------------------------------------------------------------

const places = (n: number, w: number, z: number, up: number, low: boolean): NonNullable<Item["spots"]> => Array.from({ length: n }, (_, k) => ({ kind: "seat" as const, x: (k - (n - 1) / 2) * w / n, z, yaw: 0, up, low }));

/** how the low seats are covered: the seat, the backs, the rests between, the braid */
export interface Covers { seat: Mat; back: Mat; rest: Mat; braid: Mat }
/**
 * Cushions on the floor all along a wall. `make` 0: deep ones on a frame, square backs; 1: a mattress on the
 * carpet with a long bolster and backs over it; 2: the same, a camel saddle's shape between every two to lean on.
 */
export function cushions(w: number, c: Covers, make: number): Item {
  const d = 0.86, n = Math.max(1, Math.round(w / 0.86)), s = w / n, up = make ? 0.17 : 0.26;
  return {
    w, d, h: 0.66, solid: [{ x: 0, z: d / 2, w, d, h: up }], clear: 0.4, spots: places(n, w, 0.52, up, true),
    draw: m => {
      if (!make) m.box(0, 0, d / 2, w, 0.09, d, mat("#3a2a20", Layer.Wood, 0.3), { skip: "tb" });
      m.soft(0, make ? 0 : 0.09, d / 2 + 0.015, w - 0.01, up - (make ? 0 : 0.09), d - 0.04, c.seat, 0.045);
      m.box(0, make ? 0.03 : 0.11, d - 0.008, w - 0.04, 0.03, 0.012, c.braid, { skip: "b" });
      for (let k = 0; k < n; k++) {
        const x = (k - (n - 1) / 2) * s;
        m.puff(x, up, 0.12, s - 0.025, 0.42, 0.2, c.back, 0.28);
        if (make) m.at(x, 0, 0.29, Math.PI / 2, () => m.roll(0, up + 0.075, -s / 2 + 0.02, s / 2 - 0.02, 0.078, c.rest, 9));
        else if (k % 3 === 1) m.at(x + 0.08, up + 0.005, 0.32, 0.14, () => m.puff(0, 0, 0, 0.4, 0.34, 0.13, c.rest, 0.62));
      }
      // (something to lean an elbow on between two)
      for (let k = 1; k < n; k += 2) {
        const x = (k - n / 2) * s;
        if (make === 2) { m.box(x, up, 0.6, 0.2, 0.06, 0.4, LEATHER); m.puff(x, up + 0.05, 0.6, 0.21, 0.15, 0.42, c.rest, 0.3); for (const e of [-1, 1]) m.bar([x - 0.09, up + 0.02, 0.6 + e * 0.17], [x + 0.03, up + 0.29, 0.6 + e * 0.2], 0.024, LEATHER); }
        else m.puff(x, up, 0.58, 0.2, 0.19, 0.44, c.rest, 0.24);
      }
    },
  };
}
/** a bench built in along a wall, upholstered, its front of slats, fretwork or cloth */
export function banquette(p: Palette, w: number, make: number, cloth: Mat, pillow: Mat): Item {
  const d = 0.82, n = Math.max(1, Math.round(w / 0.68)), s = w / n;
  return {
    w, d, h: 0.92, clear: 0.55, solid: [{ x: 0, z: d / 2, w, d, h: 0.42 }], spots: places(n, w, 0.52, 0.43, false),
    draw: m => {
      if (make === 2) { m.box(0, 0.05, d / 2 - 0.01, w, 0.23, d - 0.05, cloth, { skip: "tb" }); m.box(0, 0, d / 2 - 0.05, w - 0.04, 0.05, d - 0.12, BLACK, { skip: "tb" }); m.box(0, 0.05, d - 0.028, w, 0.02, 0.012, p.trim, { skip: "b" }); }
      else {
        m.box(0, 0, d / 2 - 0.02, w, 0.28, d - 0.06, p.wood, { skip: "tbf" });
        m.quad([-w / 2, 0, d - 0.05], [w / 2, 0, d - 0.05], [w / 2, 0.28, d - 0.05], [-w / 2, 0.28, d - 0.05], make ? { ...p.wood, pat: Pat.Slats } : p.dark);
        if (!make) { m.quad([-w / 2 + 0.04, 0.05, d - 0.044], [w / 2 - 0.04, 0.05, d - 0.044], [w / 2 - 0.04, 0.23, d - 0.044], [-w / 2 + 0.04, 0.23, d - 0.044], { ...p.trim, layer: Layer.Screen }); }
      }
      m.soft(0, 0.28, d / 2 + 0.01, w - 0.01, 0.15, d - 0.02, cloth, 0.05);
      for (let k = 0; k < n; k++) m.puff((k - (n - 1) / 2) * s, 0.42, 0.13, s - 0.015, 0.42, 0.2, make === 2 ? { ...cloth, pat: Pat.Quilt } : cloth, 0.2);
      if (make !== 2) m.box(0, 0.84, 0.04, w, 0.045, 0.08, p.wood, { skip: "b" });
      for (let k = make % 2; k < n; k += 2) m.at((k - (n - 1) / 2) * s + (k % 4 ? 0.06 : -0.07), 0.44, 0.31, k % 4 ? 0.2 : -0.16, () => m.puff(0, 0, 0, 0.42, 0.36, 0.14, k % 4 ? pillow : p.pillow, 0.62));
    },
  };
}
/** a sack of beans, sat in till it's a chair */
export const beanbag = (c: Mat): Item => ({ w: 0.86, d: 0.92, h: 0.72, solid: [{ x: 0, z: 0.46, w: 0.78, d: 0.8, h: 0.3 }], clear: 0.3, spots: places(1, 0.86, 0.52, 0.3, true), draw: m => { m.puff(0, 0, 0.48, 0.86, 0.36, 0.86, c, 0.7); m.puff(0, 0.14, 0.22, 0.74, 0.54, 0.4, c, 0.8); } });

// ---- what the guests are given ------------------------------------------------------------------------------

/** a glass of tea on its saucer; a coffee cup */
export function istikan(m: Mesher, x: number, y: number, z: number): void { m.cyl(x, y, z, 0.026, 0.043, 0.007, 9, CHINA); m.cyl(x, y + 0.007, z, 0.021, 0.0165, 0.026, 8, TEA, false); m.cyl(x, y + 0.033, z, 0.0165, 0.025, 0.036, 8, TEA); }
export function finjan(m: Mesher, x: number, y: number, z: number, c: Mat = CHINA): void { m.cyl(x, y, z, 0.017, 0.029, 0.042, 8, c); }
/** a flask that keeps it hot, as every house has a row of */
function flask(m: Mesher, x: number, y: number, z: number, c: Mat, h = 0.3): void { m.cyl(x, y, z, 0.066, 0.06, h * 0.7, 10, c, false); m.cyl(x, y + h * 0.7, z, 0.06, 0.03, h * 0.2, 10, GILT, false); m.cyl(x, y + h * 0.9, z, 0.03, 0.026, h * 0.1, 8, c); m.bar([x + 0.05, y + h * 0.75, z], [x + 0.105, y + h * 0.6, z], 0.016, GILT); m.bar([x + 0.105, y + h * 0.6, z], [x + 0.064, y + h * 0.2, z], 0.016, GILT); m.bar([x - 0.03, y + h * 0.82, z], [x - 0.085, y + h * 0.88, z], 0.018, GILT); }
/** a dish of something: dates, nuts, pastries */
function dish(m: Mesher, x: number, y: number, z: number, r: number, k: number, c: Mat): void {
  const of = [DATES, C("#c99a5c", 0.15), C("#d8b26a", 0.3), C("#6f8f3f", 0.3)][k % 4]!; m.cyl(x, y, z, r * 0.45, r, 0.035, 11, c, false); m.cyl(x, y + 0.026, z, r * 0.8, r * 0.8, 0.004, 10, of);
  const n = m.lite ? 4 : 9; for (let q = 0; q < n; q++) { const a = q * 2.4, d = r * 0.62 * Math.sqrt((q + 0.4) / n); m.ball(x + Math.cos(a) * d, y + 0.034 + (q < 3 ? 0.012 : 0), z + Math.sin(a) * d, r * 0.2, of, 5, 0.7); }
}
/** a table's top laid one way or another: what's been brought so far (its middle at x = 0, z) */
export function laid(m: Mesher, y: number, z: number, w: number, d: number, k: number, p: Palette): void {
  const a = w * 0.3, b = d * 0.22, tray = k % 2 ? GILT : STEEL;
  switch (k % 6) {
    case 0: dish(m, 0, y, z - b * 0.4, 0.085, 0, CHINA); finjan(m, -a, y, z + b); finjan(m, a, y, z + b * 0.4); break;
    case 1: m.cyl(-a * 0.35, y, z, 0.13, 0.14, 0.012, 14, tray); istikan(m, -a * 0.35 - 0.055, y + 0.012, z - 0.03); istikan(m, -a * 0.35 + 0.055, y + 0.012, z - 0.02); m.cyl(-a * 0.35, y + 0.012, z + 0.07, 0.026, 0.034, 0.04, 8, CHINA); dish(m, a, y, z, 0.07, 1, CHINA); break;
    case 2: I.tissues(m, -a * 0.7, y, z - b * 0.5, 0.16, p.pillow); dish(m, a * 0.6, y, z, 0.075, 3, p.trim); istikan(m, 0, y, z + b); break;
    case 3: for (const e of [-1, 1]) { m.cyl(e * a, y, z - b, 0.031, 0.031, 0.13, 8, C("#cfe3ea", 0.7), false); m.cyl(e * a, y + 0.13, z - b, 0.031, 0.012, 0.03, 8, C("#cfe3ea", 0.7), false); m.cyl(e * a, y + 0.16, z - b, 0.014, 0.014, 0.018, 7, C("#2f6fae", 0.4)); } dish(m, 0, y, z, 0.09, 2, CHINA); break;
    case 4: dish(m, -a * 0.6, y, z, 0.075, 0, p.trim); I.mabkhara(m, a * 0.9, y, z - b * 0.4); finjan(m, 0.02, y, z + b); break;
    default: m.cyl(0, y, z, 0.15, 0.16, 0.012, 14, tray); I.dallah(m, -0.05, y + 0.012, z - 0.02); for (let q = 0; q < 3; q++) finjan(m, 0.07 + (q % 2) * 0.035, y + 0.012, z - 0.06 + q * 0.06); break;
  }
}
/** a little table by people's knees. `make` 0 a brass tray on crossed legs; 1 a timber stool, carved; 2 stone and gilt; 3 a drum's shape in Sadu; 4 black and square */
export function lowTable(p: Palette, make: number, k: number, high: boolean): Item {
  const w = make === 2 || make === 4 ? 0.6 : 0.5, d = make === 2 || make === 4 ? 0.42 : 0.5, h = high ? 0.42 : 0.29;
  return { w, d, h: h + 0.05, clear: 0.05, solid: [{ x: 0, z: d / 2, w, d, h }], draw: m => {
    const z = d / 2;
    if (make === 0) { m.cyl(0, h - 0.015, z, 0.24, 0.25, 0.02, 18, BRASS); if (!m.lite) wheelFlat(m, h + 0.0055, z, 0.19, 0.2, BRASS); for (const a of [0.6, 2.17, 3.74, 5.31]) m.bar([Math.cos(a) * 0.19, 0, z + Math.sin(a) * 0.19], [-Math.cos(a) * 0.1, h - 0.02, z - Math.sin(a) * 0.1], 0.02, p.wood); }
    else if (make === 1) { m.cyl(0, h - 0.035, z, 0.24, 0.25, 0.035, 8, p.wood); for (let q = 0; q < 6; q++) { const a = q * Math.PI / 3 + 0.3; m.at(Math.sin(a) * 0.19, 0, z + Math.cos(a) * 0.19, a, () => { m.box(-0.07, 0, 0, 0.03, h - 0.03, 0.02, p.wood, { skip: "t" }); m.box(0.07, 0, 0, 0.03, h - 0.03, 0.02, p.wood, { skip: "t" }); m.box(0, h - 0.12, 0, 0.17, 0.09, 0.018, p.dark, { under: true }); }); } }
    else if (make === 2) { m.box(0, h - 0.025, z, w, 0.03, d, p.stone, { under: true }); for (const x of [-1, 1]) { m.box(x * (w / 2 - 0.03), 0, z, 0.022, h - 0.025, d - 0.06, p.trim, { skip: "t" }); } }
    else if (make === 3) { m.cyl(0, 0, z, 0.22, 0.24, h - 0.04, 14, SADU, false); m.cyl(0, h - 0.04, z, 0.25, 0.25, 0.045, 14, p.wood); }
    else { m.box(0, h - 0.04, z, w, 0.045, d, p.dark, { under: true }); m.box(0, 0, z, w - 0.14, h - 0.04, d - 0.12, BLACK, { skip: "t" }); }
    laid(m, h + 0.006, z, w, d, k, p);
  } };
}
/** a ring lying on something, flat */
function wheelFlat(m: Mesher, y: number, z: number, r0: number, r1: number, c: Mat): void { const n = 14; for (let k = 0; k < n; k++) { const a = k / n * 6.2832, b = (k + 1) / n * 6.2832; m.quad([Math.cos(b) * r0, y, z + Math.sin(b) * r0], [Math.cos(b) * r1, y, z + Math.sin(b) * r1], [Math.cos(a) * r1, y, z + Math.sin(a) * r1], [Math.cos(a) * r0, y, z + Math.sin(a) * r0], c); } }

/** where the coffee and the tea are made: a cupboard with the flasks, the pots on their warmer, glasses upside down on a tray */
export const coffeeBar = (p: Palette, k: number): Item => ({ w: 1.3, d: 0.5, h: 1.25, clear: 0.6, solid: [{ x: 0, z: 0.25, w: 1.3, d: 0.5, h: 0.92 }], spots: [{ kind: "work", x: 0, z: 0.95, yaw: Math.PI, tag: "coffee" }], draw: m => {
  m.box(0, 0.06, 0.24, 1.28, 0.8, 0.46, p.wood, { skip: "tb" }); m.box(0, 0, 0.21, 1.2, 0.06, 0.4, BLACK, { skip: "tb" }); m.box(0, 0.86, 0.25, 1.3, 0.04, 0.5, p.stone, { under: true });
  for (let q = 0; q < 3; q++) { const x = (q - 1) * 0.42; m.box(x, 0.11, 0.475, 0.39, 0.7, 0.012, k % 2 ? { ...p.wood, pat: Pat.Slats } : p.wood, { skip: "b" }); m.box(x + (q === 1 ? 0.15 : -0.15), 0.42, 0.486, 0.014, 0.13, 0.014, p.trim, { skip: "b" }); }
  const y = 0.9, cols = [C("#7a2430", 0.5), C("#23564f", 0.5), C("#c9b48a", 0.5), C("#2d3a5c", 0.5)];
  for (let q = 0; q < 3; q++) flask(m, -0.53 + q * 0.155, y, 0.15 + (q % 2) * 0.03, cols[(q + k) % 4]!, 0.33 - q * 0.02);
  // (a tray of glass ringed with fire for the pots; the kettle on its own)
  m.box(0.08, y, 0.2, 0.34, 0.03, 0.24, BLACK); for (const e of [-1, 1]) I.dallah(m, 0.08 + e * 0.08, y + 0.03, 0.19); m.cyl(0.4, y, 0.17, 0.085, 0.08, 0.1, 12, STEEL, false); m.cyl(0.4, y + 0.1, 0.17, 0.08, 0.03, 0.035, 12, STEEL); m.bar([0.33, y + 0.06, 0.17], [0.27, y + 0.13, 0.17], 0.018, STEEL); m.bar([0.34, y + 0.16, 0.17], [0.46, y + 0.16, 0.17], 0.016, BLACK);
  m.box(-0.38, y, 0.37, 0.4, 0.012, 0.2, GILT); for (let q = 0; q < 6; q++) istikan(m, -0.52 + (q % 3) * 0.1 + 0.03, y + 0.012, 0.32 + Math.floor(q / 3) * 0.1);
  for (let q = 0; q < 3; q++) for (let j = 0; j < 3 - q; j++) finjan(m, 0.3 + q * 0.06, y + j * 0.026, 0.4, k % 3 ? CHINA : C("#d9e4dc", 0.8)); dish(m, 0.54, y, 0.36, 0.08, 0, CHINA);
} });
/** a box of sand and coals on the floor, the pots drawn up to it, biggest to smallest */
export const fireBox = (k: number): Item => ({ w: 1.15, d: 0.8, h: 0.5, solid: [{ x: 0, z: 0.4, w: 1.15, d: 0.8, h: 0.3 }], lamp: [0, 0.5, 0.45, 0.3], draw: m => {
  const s = k % 2 ? mat("#b9a07a", Layer.Stucco) : TIMBER("#5a3a24"); for (const e of [-1, 1]) { m.box(e * 0.54, 0, 0.4, 0.07, 0.2, 0.8, s); m.box(0, 0, 0.4 + e * 0.365, 1.01, 0.2, 0.07, s); if (k % 2 === 0) for (const x of [-0.53, 0.53]) m.box(x, 0.2, 0.4 + e * 0.36, 0.05, 0.03, 0.05, BRASS); }
  m.quad([-0.505, 0.14, 0.73], [0.505, 0.14, 0.73], [0.505, 0.14, 0.07], [-0.505, 0.14, 0.07], CLOTH("#a8977c")); m.cyl(-0.2, 0.14, 0.42, 0.2, 0.16, 0.02, 10, C("#6b6258", 0));
  for (let q = 0; q < (m.lite ? 7 : 13); q++) { const a = q * 2.4, r = 0.13 * Math.sqrt(q / 13); m.ball(-0.2 + Math.cos(a) * r, 0.17, 0.42 + Math.sin(a) * r, 0.032, q % 3 ? C("#ff6f22", 0, 0.9) : C("#3a2a22", 0), 5, 0.8); }
  m.at(0.0, 0.14, 0.24, 0, () => I.dallah(m, 0.02, 0, 0)); for (const [x, z, f] of [[0.18, 0.34, 1.5], [0.36, 0.5, 1.9], [0.12, 0.56, 1.15]] as const) bigPot(m, x, 0.14, z, f); m.bar([-0.42, 0.16, 0.6], [-0.08, 0.2, 0.66], 0.012, STEEL);
} });
/** a dallah as big as you like (`f` times a small one) */
export function bigPot(m: Mesher, x: number, y: number, z: number, f: number, c: Mat = BRASS): void {
  m.cyl(x, y, z, 0.05 * f, 0.026 * f, 0.1 * f, 10, c, false); m.cyl(x, y + 0.1 * f, z, 0.026 * f, 0.036 * f, 0.035 * f, 10, c, false); m.cyl(x, y + 0.135 * f, z, 0.038 * f, 0.006 * f, 0.055 * f, 10, c, false); m.ball(x, y + 0.195 * f, z, 0.008 * f, c, 5);
  tube(m, [[x - 0.028 * f, y + 0.095 * f, z], [x - 0.07 * f, y + 0.12 * f, z], [x - 0.115 * f, y + 0.112 * f, z]], [0.013 * f, 0.011 * f, 0.004 * f], 6, c); tube(m, [[x + 0.03 * f, y + 0.125 * f, z], [x + 0.075 * f, y + 0.115 * f, z], [x + 0.078 * f, y + 0.06 * f, z], [x + 0.044 * f, y + 0.02 * f, z]], [0.006 * f, 0.008 * f, 0.008 * f, 0.006 * f], 5, c);
}

// ---- the sea ------------------------------------------------------------------------------------------------

/** a model of a boom, L long, its middle at (x, y, z), its bow to +x: planked hull, two masts raked forward, the great sails */
/** two storm lanterns on a trunk by the seats */
export const lanternStand = (p: Palette): Item => ({ w: 0.5, d: 0.42, h: 0.75, lamp: [0, 0.62, 0.21, 0.4], draw: m => { m.box(0, 0, 0.21, 0.48, 0.4, 0.4, p.wood); m.box(0, 0.4, 0.21, 0.5, 0.03, 0.42, p.dark); lantern(m, -0.09, 0.43, 0.18); m.box(0.13, 0.43, 0.24, 0.1, 0.09, 0.14, LEATHER); } });
export function dhow(m: Mesher, x: number, y: number, z: number, L: number, k: number): void {
  const wood = TIMBER(["#7a4a28", "#8f5c34", "#5f3a22"][k % 3]!), dark = TIMBER("#3a2417"), pale = TIMBER("#c9a273"), sail = CLOTH(k % 2 ? "#efe6d0" : "#e2d3b4"), N = m.lite ? 6 : 9;
  // (stations along it: how wide at the rail, where the rail and the keel are)
  const st = Array.from({ length: N + 1 }, (_, i) => { const u = i / N * 2 - 1, b = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.4)), 0.62) * 0.125; return { X: u * 0.5 * L, b: b * L + 0.0015, top: (0.13 + 0.075 * Math.pow(Math.max(0, u), 2.2) + 0.055 * Math.pow(Math.max(0, -u), 2)) * L, keel: (0.02 + 0.075 * Math.pow(Math.max(0, u - 0.45), 1.3) + 0.03 * Math.pow(Math.max(0, -u - 0.75), 1)) * L }; });
  m.at(x, y, z, 0, () => {
    for (let i = 0; i < N; i++) { const a = st[i]!, b = st[i + 1]!; for (const s of [1, -1]) {
      const P = (q: typeof a, t: number): V => [q.X, q.keel + (q.top - q.keel) * t, s * q.b * Math.pow(t, 0.55)]; const rows = [0, 0.42, 0.78, 0.9, 1];
      for (let j = 0; j < 4; j++) { const A = P(a, rows[j]!), B = P(b, rows[j]!), D = P(b, rows[j + 1]!), E = P(a, rows[j + 1]!), c = j === 2 ? pale : j === 3 ? dark : wood; if (s > 0) m.quad(A, B, D, E, c); else m.quad(B, A, E, D, c); }
      if (s > 0) m.quad([a.X, a.top - 0.02 * L, a.b * 0.96], [b.X, b.top - 0.02 * L, b.b * 0.96], [b.X, b.top - 0.02 * L, -b.b * 0.96], [a.X, a.top - 0.02 * L, -a.b * 0.96], pale);
    } }
    const bow = st[N]!, aft = st[0]!; m.bar([bow.X - 0.02 * L, bow.keel, 0], [bow.X + 0.1 * L, bow.top + 0.055 * L, 0], 0.02 * L, dark); m.bar([aft.X + 0.02 * L, aft.keel, 0], [aft.X - 0.025 * L, aft.top + 0.02 * L, 0], 0.02 * L, dark); m.bar([st[1]!.X, st[1]!.keel + 0.004, 0], [st[N - 1]!.X, st[N - 1]!.keel, 0], 0.016 * L, dark);
    m.box(aft.X + 0.13 * L, aft.top - 0.03 * L, 0, 0.16 * L, 0.03 * L, 0.13 * L, wood); 
    for (const [mx, h, l] of [[0.1, 0.62, 0.78], [-0.24, 0.44, 0.5]] as const) {
      const X = mx * L, y0 = 0.1 * L, top: V = [X + 0.06 * L, h * L, 0]; m.bar([X, y0, 0], top, 0.016 * L, pale);
      // (the yard hung across it, its fore end down; the sail from the yard to the sheet)
      const a: V = [X + 0.06 * L + l * 0.42 * L, (h - 0.24) * L, 0.012 * L], b: V = [X + 0.06 * L - l * 0.5 * L, (h + 0.2) * L, 0.012 * L], s: V = [X - l * 0.42 * L, 0.2 * L, 0.05 * L], mid: V = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.012 * L], q: V = [(a[0] * 0.55 + s[0] * 0.45), (a[1] * 0.55 + s[1] * 0.45), 0.075 * L];
      m.bar(a, b, 0.011 * L, pale); both(m, s, q, mid, b, sail); both(m, q, a, a, mid, sail);
      m.bar(top, [X - 0.12 * L, 0.13 * L, 0.06 * L], 0.003 * L, ROPE); m.bar(top, [X - 0.12 * L, 0.13 * L, -0.06 * L], 0.003 * L, ROPE);
    }
  });
}
/** the family's boat on its chest */
export const shipChest = (p: Palette, k: number): Item => ({ w: 1.35, d: 0.52, h: 1.65, clear: 0.4, solid: [{ x: 0, z: 0.26, w: 1.3, d: 0.5, h: 0.75 }], draw: m => {
  m.box(0, 0.08, 0.26, 1.3, 0.52, 0.48, p.wood, { skip: "b" }); m.box(0, 0.6, 0.26, 1.35, 0.05, 0.52, p.dark); for (const s of [-1, 1]) m.box(s * 0.58, 0, 0.26, 0.1, 0.08, 0.44, p.dark);
  const n = m.lite ? 6 : 13; for (const y of [0.15, 0.34, 0.53]) for (let q = 0; q < n; q++) m.ball(-0.58 + q * 1.16 / (n - 1), y, 0.502, 0.014, BRASS, 4); for (const x of [-0.34, 0.34]) m.box(x, 0.21, 0.503, 0.2, 0.08, 0.008, BRASS); m.box(0, 0.47, 0.506, 0.12, 0.16, 0.012, BRASS);
  for (const x of [-0.22, 0.22]) m.box(x, 0.65, 0.26, 0.03, 0.075, 0.12, p.dark); dhow(m, 0, 0.67, 0.26, 1.05, k);
} });
/** what the divers and the merchants used, laid out on red cloth: brass sieves one in another, a scale, a chest of little drawers, pearls */
export const pearlTable = (p: Palette): Item => ({ w: 1.15, d: 0.5, h: 0.98, clear: 0.5, solid: [{ x: 0, z: 0.25, w: 1.15, d: 0.5, h: 0.85 }], draw: m => {
  for (const x of [-0.53, 0.53]) for (const z of [0.05, 0.45]) m.box(x, 0, z, 0.05, 0.72, 0.05, p.dark, { skip: "t" }); m.box(0, 0.72, 0.25, 1.15, 0.05, 0.5, p.wood, { under: true }); for (const s of [-1, 1]) { m.box(0, 0.77, 0.25 + s * 0.235, 1.15, 0.06, 0.03, p.wood); m.box(s * 0.56, 0.77, 0.25, 0.03, 0.06, 0.44, p.wood); } m.box(0, 0.77, 0.25, 1.09, 0.008, 0.44, CLOTH("#7a1c26"));
  const y = 0.779; for (let q = 0; q < 3; q++) { m.cyl(-0.36, y + q * 0.022, 0.24, 0.07 + q * 0.012, 0.1 + q * 0.004, 0.035, 14, BRASS, q === 2); } if (!m.lite) for (let q = 0; q < 8; q++) m.ball(-0.36 + Math.cos(q * 2.4) * 0.05 * Math.sqrt(q / 4), y + 0.083, 0.24 + Math.sin(q * 2.4) * 0.05 * Math.sqrt(q / 4), 0.008, C("#f6f0e6", 0.95), 5);
  m.box(0.02, y, 0.14, 0.2, 0.02, 0.08, p.dark); m.bar([0.02, y, 0.14], [0.02, y + 0.2, 0.14], 0.012, BRASS); m.bar([-0.09, y + 0.19, 0.14], [0.13, y + 0.2, 0.14], 0.009, BRASS); for (const [x, h] of [[-0.09, 0.05], [0.13, 0.07]] as const) { m.cyl(x, y + h, 0.14, 0.012, 0.038, 0.012, 9, BRASS); for (const e of [-1, 1]) m.bar([x, y + 0.195, 0.14], [x + e * 0.034, y + h + 0.012, 0.14], 0.003, BRASS); }
  m.box(0.38, y, 0.18, 0.26, 0.15, 0.16, p.wood); for (let q = 0; q < 6; q++) m.box(0.3 + (q % 3) * 0.08, y + 0.02 + Math.floor(q / 3) * 0.065, 0.262, 0.07, 0.055, 0.006, p.dark); m.box(0.12, y, 0.36, 0.16, 0.012, 0.1, CREAM); const n = m.lite ? 5 : 14; for (let q = 0; q < n; q++) m.ball(0.06 + (q % 5) * 0.03, y + 0.019, 0.33 + Math.floor(q / 5) * 0.03, 0.007 + (q % 3) * 0.002, C("#f6f0e6", 0.95), 5);
} });
/** on the wall: a diver's rope with its lead, his basket of net, the clip for his nose, the leather for his fingers */
export function divers(m: Mesher, y: number, p: Palette): void {
  m.box(0, y + 0.78, 0.02, 1.5, 0.09, 0.03, p.wood); for (const x of [-0.6, -0.2, 0.22, 0.6]) m.bar([x, y + 0.82, 0.03], [x, y + 0.85, 0.09], 0.016, p.dark);
  // the rope and its weight
  for (const r of [0.13, 0.155]) { const n = m.lite ? 7 : 12, q = Array.from({ length: n + 1 }, (_, i): V => { const a = i / n * Math.PI * 2 + Math.PI / 2; return [-0.6 + Math.cos(a) * r * 0.8, y + 0.68 + Math.sin(a) * r, 0.06 + r * 0.1]; }); tube(m, q, q.map(() => 0.012), 5, ROPE); } m.bar([-0.6, y + 0.55, 0.08], [-0.6, y + 0.2, 0.06], 0.02, ROPE); m.cyl(-0.6, y + 0.02, 0.07, 0.055, 0.035, 0.18, 8, C("#6f7274", 0.4));
  // the net basket on its hoop
  const X = -0.18, w = 0.19; for (const [h, r] of [[0.62, 1], [0.46, 0.95], [0.3, 0.72], [0.18, 0.34]] as const) { const n = m.lite ? 6 : 10; for (let i = 0; i < n; i++) { const a = i / n * Math.PI, b = (i + 1) / n * Math.PI; m.bar([X + Math.cos(a) * w * r, y + h, 0.02 + Math.sin(a) * w * r], [X + Math.cos(b) * w * r, y + h, 0.02 + Math.sin(b) * w * r], h > 0.6 ? 0.018 : 0.007, h > 0.6 ? p.wood : ROPE); } }
  for (let i = 0; i <= (m.lite ? 4 : 8); i++) { const a = i / (m.lite ? 4 : 8) * Math.PI, P = (h: number, r: number): V => [X + Math.cos(a) * w * r, y + h, 0.02 + Math.sin(a) * w * r]; m.bar(P(0.62, 1), P(0.46, 0.95), 0.006, ROPE); m.bar(P(0.46, 0.95), P(0.3, 0.72), 0.006, ROPE); m.bar(P(0.3, 0.72), P(0.18, 0.34), 0.006, ROPE); } for (const e of [-1, 1]) m.bar([X + e * w, y + 0.62, 0.03], [-0.2, y + 0.83, 0.08], 0.01, ROPE);
  // the clip on its cord, the finger ends, a knife
  m.bar([0.22, y + 0.83, 0.07], [0.19, y + 0.5, 0.03], 0.006, ROPE); m.bar([0.22, y + 0.83, 0.07], [0.25, y + 0.5, 0.03], 0.006, ROPE); for (const e of [-1, 1]) m.bar([0.22, y + 0.52, 0.03], [0.22 + e * 0.022, y + 0.42, 0.03], 0.016, C("#d9c9a0", 0.4)); for (let i = 0; i < 5; i++) m.cyl(0.13 + i * 0.045, y + 0.22 + (i % 2) * 0.02, 0.035, 0.014, 0.016, 0.07, 6, LEATHER);
  m.bar([0.6, y + 0.83, 0.07], [0.6, y + 0.62, 0.04], 0.008, ROPE); m.box(0.6, y + 0.5, 0.035, 0.05, 0.14, 0.03, p.dark); m.box(0.6, y + 0.28, 0.035, 0.036, 0.22, 0.006, STEEL);
}
/** two oars crossed, a net drawn up over them with its floats */
export function oars(m: Mesher, y: number, p: Palette): void {
  for (const s of [-1, 1]) { m.bar([s * -0.72, y, 0.04 + (s > 0 ? 0.03 : 0)], [s * 0.6, y + 0.72, 0.04 + (s > 0 ? 0.03 : 0)], 0.034, p.wood); m.at(s * 0.74, y + 0.8, 0.04 + (s > 0 ? 0.03 : 0), 0, () => m.quad([s > 0 ? -0.2 : -0.12, s > 0 ? -0.16 : 0.02, 0], [s > 0 ? -0.12 : 0.2, s > 0 ? -0.22 : -0.16, 0], [s > 0 ? 0.16 : 0.12, s > 0 ? 0.06 : -0.22, 0], [s > 0 ? 0.08 : -0.16, s > 0 ? 0.12 : 0.06, 0], p.pillow)); }
  const n = m.lite ? 6 : 11, top = (i: number): V => { const u = i / n; return [-0.7 + u * 1.4, y + 0.95 - Math.sin(u * Math.PI * 2) ** 2 * 0.2, 0.09]; }, low = (i: number): V => { const u = i / n; return [-0.62 + u * 1.24, y + 0.42 - Math.sin(u * Math.PI) * 0.16, 0.12]; };
  for (let i = 0; i < n; i++) { m.bar(top(i), top(i + 1), 0.01, ROPE); if (!m.lite) { m.bar(top(i), low(i + 1), 0.004, ROPE); m.bar(top(i + 1), low(i), 0.004, ROPE); } else m.bar(top(i), low(i), 0.004, ROPE); m.bar(low(i), low(i + 1), 0.005, ROPE); if (i % 2) m.ball(...top(i), 0.032, i % 4 === 1 ? C("#d8742a", 0.3) : C("#e8e2d2", 0.3), 7, 0.8); }
}
/** a fish trap: a dome of wire as high as your waist */
export const trap = (): Item => ({ w: 0.95, d: 0.95, h: 0.72, solid: [{ x: 0, z: 0.47, w: 0.8, d: 0.8, h: 0.6 }], draw: m => {
  const R = 0.45, n = m.lite ? 8 : 14, c = C("#8d9296", 0.7), at = (a: number, t: number): V => [Math.cos(a) * Math.cos(t) * R, 0.02 + Math.sin(t) * R * 1.35, 0.47 + Math.sin(a) * Math.cos(t) * R];
  for (const t of m.lite ? [0, 0.45, 0.95] : [0, 0.28, 0.56, 0.86, 1.15]) for (let k = 0; k < n; k++) m.bar(at(k / n * 6.2832, t), at((k + 1) / n * 6.2832, t), t ? 0.006 : 0.014, c); for (let k = 0; k < n; k++) for (const [a, b] of [[0, 0.5], [0.5, 1], [1, 1.5]] as const) m.bar(at(k / n * 6.2832, a), at(k / n * 6.2832 + (m.lite ? 0 : 0.2), b), 0.005, c); m.ball(0, 0.64, 0.47, 0.035, C("#d8742a", 0.3), 7);
} });
/** a storm lantern standing */
export function lantern(m: Mesher, x: number, y: number, z: number, c: Mat = BRASS): void { m.cyl(x, y, z, 0.06, 0.05, 0.05, 9, c); m.cyl(x, y + 0.05, z, 0.036, 0.048, 0.07, 9, C("#ffe2a6", 0.4, 0.75), false); m.cyl(x, y + 0.12, z, 0.048, 0.03, 0.05, 9, C("#ffe2a6", 0.4, 0.6), false); m.cyl(x, y + 0.17, z, 0.045, 0.015, 0.04, 9, c); for (const e of [-1, 1]) m.bar([x + e * 0.055, y + 0.04, z], [x + e * 0.045, y + 0.19, z], 0.008, c); m.bar([x - 0.045, y + 0.19, z], [x, y + 0.27, z], 0.007, c); m.bar([x, y + 0.27, z], [x + 0.045, y + 0.19, z], 0.007, c); }

// ---- the desert ---------------------------------------------------------------------------------------------

/** a camel's saddle on its stand, woven bags over it, their tassels hanging */
export const saddle = (p: Palette, c: Mat): Item => ({ w: 1.0, d: 0.66, h: 1.05, clear: 0.2, solid: [{ x: 0, z: 0.33, w: 0.95, d: 0.6, h: 0.9 }], draw: m => {
  for (const x of [-0.34, 0.34]) { for (const s of [-1, 1]) { m.bar([x, 0, 0.33 + s * 0.28], [x, 0.72, 0.33 + s * 0.05], 0.045, p.wood); m.bar([x * 0.72, 0.62, 0.33 + s * 0.17], [x * 0.82, 0.86, 0.33], 0.04, p.dark); } m.bar([x * 0.82, 0.8, 0.33], [x * 1.05, 1.04, 0.33], 0.045, p.dark); m.ball(x * 1.06, 1.05, 0.33, 0.04, BRASS, 7); }
  m.bar([-0.34, 0.7, 0.33], [0.34, 0.7, 0.33], 0.05, p.wood); m.bar([-0.36, 0.2, 0.33 + 0.2], [0.36, 0.2, 0.33 + 0.2], 0.03, p.wood);
  m.puff(0, 0.68, 0.33, 0.5, 0.15, 0.42, c, 0.5); for (const s of [-1, 1]) { const z0 = 0.33 + s * 0.17, z1 = 0.33 + s * 0.31, q: V[] = [[-0.25, 0.26, z1], [0.25, 0.26, z1], [0.25, 0.78, z0], [-0.25, 0.78, z0]]; if (s > 0) both(m, q[0]!, q[1]!, q[2]!, q[3]!, c, [0, 0.12, 0.5, 0.12, 0.5, 0.66, 0, 0.66]); else both(m, q[1]!, q[0]!, q[3]!, q[2]!, c, [0, 0.12, 0.5, 0.12, 0.5, 0.66, 0, 0.66]); const n = m.lite ? 5 : 11; for (let i = 0; i < n; i++) { const x = -0.24 + i * 0.48 / (n - 1); m.bar([x, 0.27, z1], [x, 0.13 + (i % 2) * 0.03, z1 + s * 0.004], 0.014, CLOTH(i % 3 ? "#7a1c1c" : "#1c1a18")); } }
} });
/** a falcon's perch, spiked, its top padded; its hood hung on it */
export const perch = (k: number): Item => ({ w: 0.42, d: 0.42, h: 1.0, solid: [{ x: 0, z: 0.21, w: 0.3, d: 0.3, h: 0.95 }], draw: m => {
  const w = TIMBER(k % 2 ? "#8a5a34" : "#4a2f20", 0.5), z = 0.21; m.cyl(0, 0, z, 0.17, 0.15, 0.035, 14, w); m.cyl(0, 0.035, z, 0.022, 0.03, 0.3, 8, w, false); m.cyl(0, 0.33, z, 0.05, 0.05, 0.03, 10, BRASS); m.cyl(0, 0.36, z, 0.026, 0.05, 0.34, 10, w, false); m.cyl(0, 0.7, z, 0.05, 0.095, 0.07, 12, w, false); m.cyl(0, 0.77, z, 0.1, 0.1, 0.05, 12, BRASS, false); m.ball(0, 0.81, z, 0.1, CLOTH(k % 3 ? "#3f6b48" : "#7a2430"), 11, 0.42, 0);
  m.bar([0.09, 0.79, z], [0.13, 0.5, z + 0.05], 0.007, LEATHER); m.ball(0.13, 0.47, z + 0.05, 0.028, C(k % 2 ? "#7a2430" : "#2d3a5c", 0.4), 7); m.bar([0.13, 0.49, z + 0.05], [0.13, 0.53, z + 0.05], 0.012, BRASS);
} });
/** pegs: a falconer's glove, a bag, a stick with a crook, a water skin */
export function pegs(m: Mesher, y: number, p: Palette, c: Mat): void {
  m.box(0, y, 0.018, 1.35, 0.08, 0.028, p.wood); for (const x of [-0.52, -0.18, 0.16, 0.52]) m.bar([x, y + 0.03, 0.03], [x, y + 0.07, 0.085], 0.018, p.dark);
  m.puff(-0.52, y - 0.36, 0.06, 0.14, 0.36, 0.08, LEATHER, 0.5); m.bar([-0.58, y - 0.3, 0.06], [-0.62, y - 0.2, 0.07], 0.03, LEATHER); both(m, [-0.33, y - 0.42, 0.05], [-0.03, y - 0.42, 0.05], [-0.05, y - 0.08, 0.05], [-0.31, y - 0.08, 0.05], c); m.bar([-0.3, y - 0.08, 0.05], [-0.18, y + 0.07, 0.07], 0.012, ROPE); m.bar([-0.06, y - 0.08, 0.05], [-0.18, y + 0.07, 0.07], 0.012, ROPE); const n = m.lite ? 4 : 8; for (let i = 0; i < n; i++) m.bar([-0.32 + i * 0.28 / (n - 1), y - 0.42, 0.05], [-0.32 + i * 0.28 / (n - 1), y - 0.52, 0.05], 0.012, CLOTH(i % 2 ? "#7a1c1c" : "#1c1a18"));
  tube(m, [[0.12, y + 0.02, 0.07], [0.13, y + 0.1, 0.07], [0.19, y + 0.1, 0.07], [0.21, y + 0.02, 0.07], [0.22, y - 0.7, 0.05]], [0.01, 0.011, 0.012, 0.012, 0.01], 6, TIMBER("#a8794e")); m.puff(0.52, y - 0.46, 0.09, 0.26, 0.44, 0.15, C("#3f2a1c", 0.5), 0.75); m.cyl(0.52, y - 0.06, 0.08, 0.04, 0.022, 0.07, 7, LEATHER);
}

// ---- music, matches, the old days ---------------------------------------------------------------------------

/** frame drums on the wall, hide stretched on their hoops; two small ones for the hands */
export function drums(m: Mesher, y: number, k: number): void {
  const w = TIMBER("#6b4026", 0.4); for (const [i, [x, h, r]] of ([[-0.42, 0.34, 0.25], [0.12, 0.44, 0.21], [0.52, 0.26, 0.16]] as const).entries()) { m.at(x, y + h, 0.012, 0, () => { wheel(m, 0, 0, 0.06, 0, r * 0.94, m.lite ? 12 : 20, HIDE); wheel(m, 0, 0, 0.066, r * 0.92, r, m.lite ? 12 : 20, w); const n = m.lite ? 10 : 18; for (let q = 0; q < n; q++) { const a = q / n * 6.2832, b = (q + 1) / n * 6.2832; m.quad([Math.cos(a) * r, Math.sin(a) * r, 0], [Math.cos(b) * r, Math.sin(b) * r, 0], [Math.cos(b) * r, Math.sin(b) * r, 0.066], [Math.cos(a) * r, Math.sin(a) * r, 0.066], w); } if ((i + k) % 2) wheel(m, 0, 0, 0.0675, r * 0.4, r * 0.46, 14, C("#7a1c26", 0.2)); }); }
}
/** an oud on its stand, a small drum, a stool to play from */
export const players = (k: number): Item => ({ w: 1.3, d: 0.7, h: 1.05, clear: 0.2, solid: [{ x: -0.3, z: 0.3, w: 0.5, d: 0.45, h: 0.9 }, { x: 0.35, z: 0.32, w: 0.4, d: 0.4, h: 0.45 }], draw: m => {
  m.at(-0.32, 0, 0.24, 0.12, () => { const b = TIMBER(k % 2 ? "#8a5a34" : "#5a3420", 0.55), f = TIMBER("#cfa878", 0.45); for (const s of [-1, 1]) { m.bar([s * 0.16, 0, 0.26], [s * 0.1, 0.42, 0.06], 0.02, BLACK); m.bar([s * 0.16, 0.1, 0.24], [s * 0.16, 0.12, 0.34], 0.02, BLACK); } m.puff(0, 0.13, 0.17, 0.37, 0.5, 0.19, b, 0.95); const n = 14; for (let q = 0; q < n; q++) { const P = (i: number): V => { const a = i / n * 6.2832; return [Math.cos(a) * 0.17, 0.375 + Math.sin(a) * 0.235, 0.272]; }; m.quad([0, 0.375, 0.274], [0, 0.375, 0.274], P(q), P(q + 1), f); } wheel(m, 0, 0.43, 0.277, 0, 0.042, 12, C("#241812", 0)); m.box(0, 0.24, 0.279, 0.09, 0.016, 0.008, BLACK); m.box(0, 0.6, 0.235, 0.045, 0.33, 0.03, BLACK); m.bar([0, 0.92, 0.23], [0, 0.99, 0.1], 0.042, b); m.bar([0, 0.25, 0.285], [0, 0.92, 0.255], 0.01, C("#e6dcc0", 0.3)); });
  m.cyl(0.36, 0, 0.32, 0.15, 0.11, 0.16, 12, C("#7a5a3a", 0.4), false); m.cyl(0.36, 0.16, 0.32, 0.09, 0.15, 0.2, 12, C("#c9a273", 0.4), false); m.cyl(0.36, 0.36, 0.32, 0.155, 0.155, 0.03, 14, HIDE); if (!m.lite) wheelFlat(m, 0.393, 0.32, 0.05, 0.06, C("#a8794e", 0.1));
} });
/** a gramophone on its cupboard, its horn up; records under it */
export const gramophone = (p: Palette): Item => ({ w: 0.8, d: 0.5, h: 1.45, clear: 0.4, solid: [{ x: 0, z: 0.25, w: 0.72, d: 0.46, h: 0.85 }], draw: m => {
  m.box(0, 0.08, 0.24, 0.7, 0.58, 0.44, p.wood, { skip: "f" }); m.quad([-0.35, 0.08, 0.46], [0.35, 0.08, 0.46], [0.35, 0.14, 0.46], [-0.35, 0.14, 0.46], p.wood); m.quad([-0.33, 0.14, 0.42], [0.33, 0.14, 0.42], [0.33, 0.62, 0.42], [-0.33, 0.62, 0.42], pic(Layer.Books), [0, 0.1, 0.66, 0.1, 0.66, 0.42, 0, 0.42]); m.box(0, 0.62, 0.24, 0.72, 0.04, 0.46, p.dark); for (const s of [-1, 1]) m.box(s * 0.32, 0, 0.24, 0.05, 0.08, 0.4, p.dark);
  m.box(-0.05, 0.66, 0.24, 0.42, 0.13, 0.36, p.wood); m.cyl(-0.05, 0.79, 0.24, 0.15, 0.15, 0.012, 16, C("#1c1d20", 0.7)); m.cyl(-0.05, 0.802, 0.24, 0.045, 0.045, 0.002, 9, C("#8e2f2a", 0.3)); const q: V[] = [[-0.02, 0.83, 0.2], [0.14, 0.86, 0.14], [0.2, 0.96, 0.12], [0.16, 1.1, 0.18], [0.06, 1.22, 0.3]]; tube(m, q, [0.012, 0.018, 0.03, 0.075, 0.2], 12, BRASS); const e = q.slice(2).reverse(); tube(m, e, [0.196, 0.071, 0.026], 12, C("#7a2430", 0.4)); m.bar([0.17, 0.72, 0.24], [0.27, 0.72, 0.24], 0.012, STEEL);
} });
/** a wireless with a cloth front and a lit dial, as big as a suitcase */
export function wireless(m: Mesher, x: number, y: number, z: number, p: Palette): void { m.at(x, y, z, 0, () => { m.soft(0, 0, 0, 0.52, 0.34, 0.24, TIMBER("#6b3f22", 0.6), 0.035); m.quad([-0.23, 0.12, 0.121], [0.23, 0.12, 0.121], [0.23, 0.29, 0.121], [-0.23, 0.29, 0.121], CLOTH("#c9b48a")); m.quad([-0.23, 0.065, 0.122], [0.23, 0.065, 0.122], [0.23, 0.105, 0.122], [-0.23, 0.105, 0.122], C("#ffe6a8", 0.4, 0.6)); m.quad([0.04, 0.065, 0.124], [0.047, 0.065, 0.124], [0.047, 0.105, 0.124], [0.04, 0.105, 0.124], C("#c22b2b", 0, 0.5)); for (const s of [-1, 1]) wheel(m, s * 0.18, 0.035, 0.135, 0, 0.022, 9, p.trim); }); }
/** the elders' cupboard: the wireless, a lamp of oil, a telephone with a dial */
export const oldThings = (p: Palette, k: number): Item => ({ w: 1.4, d: 0.46, h: 1.22, clear: 0.4, solid: [{ x: 0, z: 0.23, w: 1.4, d: 0.46, h: 0.82 }], draw: m => {
  m.box(0, 0.1, 0.22, 1.38, 0.68, 0.43, p.wood, { skip: "b" }); m.box(0, 0.78, 0.23, 1.4, 0.035, 0.46, p.dark, { under: true }); for (const x of [-0.62, 0.62]) for (const z of [0.06, 0.38]) m.cyl(x, 0, z, 0.016, 0.028, 0.1, 6, p.dark, false); for (const s of [-1, 0, 1]) { m.box(s * 0.45, 0.16, 0.44, 0.42, 0.56, 0.012, p.dark, { skip: "b" }); m.ball(s * 0.45 + 0.16, 0.45, 0.455, 0.016, BRASS, 6); }
  const y = 0.815; wireless(m, k % 2 ? -0.32 : 0, y, 0.21, p); lantern(m, 0.52, y, 0.2); m.at(k % 2 ? 0.18 : -0.52, y, 0.24, 0.2, () => { m.soft(0, 0, 0, 0.17, 0.09, 0.18, BLACK, 0.035); m.at(0, 0.06, 0.05, 0, () => m.cyl(0, 0.028, 0, 0.055, 0.05, 0.008, 12, WHITE)); m.bar([-0.1, 0.125, -0.03], [0.1, 0.125, -0.03], 0.03, BLACK); for (const s of [-1, 1]) m.ball(s * 0.1, 0.115, -0.03, 0.03, BLACK, 7); });
} });
/** a board to play draughts on, a game left standing; two cushions on the floor by it */
export const draughts = (p: Palette, c: Mat, low = true): Item => ({ w: 0.62, d: 1.75, h: 0.4, solid: [{ x: 0, z: 0.875, w: 0.56, d: 0.56, h: 0.36 }], clear: 0.1, spots: [{ kind: "seat", x: 0, z: 0.3, yaw: 0, up: 0.1, low: true, tag: "game" }, { kind: "seat", x: 0, z: 1.45, yaw: Math.PI, up: 0.1, low: true, tag: "game" }], draw: m => {
  for (const s of [-1, 1]) m.puff(0, 0, 0.875 + s * 0.58, 0.56, low ? 0.12 : 0.14, 0.52, c, 0.4); const y = 0.33; for (const a of [-0.22, 0.22]) for (const b of [-0.22, 0.22]) m.box(a, 0, 0.875 + b, 0.045, y - 0.04, 0.045, p.dark, { skip: "t" }); m.box(0, y - 0.04, 0.875, 0.56, 0.04, 0.56, p.wood, { under: true });
  const q = 0.06; m.quad([-4 * q, y + 0.002, 0.875 + 4 * q], [4 * q, y + 0.002, 0.875 + 4 * q], [4 * q, y + 0.002, 0.875 - 4 * q], [-4 * q, y + 0.002, 0.875 - 4 * q], TIMBER("#d8b98a", 0.5)); for (let i = 0; i < 8; i++) for (let j = i % 2; j < 8; j += 2) { const x = (i - 4) * q, z = 0.875 + (j - 4) * q; m.quad([x, y + 0.004, z + q], [x + q, y + 0.004, z + q], [x + q, y + 0.004, z], [x, y + 0.004, z], TIMBER("#4a2a1a", 0.5)); const t = (i * 7 + j * 5) % 9; if (t < 4 && !(m.lite && t > 1)) m.cyl(x + q / 2, y + 0.005, z + q / 2, 0.021, 0.021, 0.012, 8, j < 4 ? C("#efe6d2", 0.4) : C("#2a1a12", 0.4)); }
} });
/** a low table to play cards at, six cushions round it, a game going */
export const cardTable = (p: Palette, c: readonly Mat[]): Item => ({ w: 2.1, d: 2.1, h: 0.36, solid: [{ x: 0, z: 1.05, w: 0.86, d: 0.86, h: 0.33 }], clear: 0.15, spots: Array.from({ length: 6 }, (_, k) => { const a = k * Math.PI / 3 + Math.PI / 6; return { kind: "seat" as const, x: Math.sin(a) * 0.8, z: 1.05 + Math.cos(a) * 0.8, yaw: a + Math.PI, up: 0.1, low: true, tag: "cards" }; }), draw: m => {
  const y = 0.31; m.cyl(0, 0, 1.05, 0.26, 0.2, y - 0.04, 12, p.dark, false); m.cyl(0, y - 0.04, 1.05, 0.45, 0.46, 0.04, 20, p.wood); m.cyl(0, y + 0.001, 1.05, 0.41, 0.41, 0.003, 20, CLOTH("#2f5a45"));
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6; m.at(Math.sin(a) * 0.8, 0, 1.05 + Math.cos(a) * 0.8, a, () => m.puff(0, 0, 0, 0.56, 0.12, 0.5, c[k % c.length]!, 0.4)); }
  // (the trick so far, what's been won in heaps, the score)
  const card = (x: number, z: number, a: number, h = 0.0045, face = true, red = false): void => m.at(x, y + h, 1.05 + z, a, () => { m.box(0, 0, 0, 0.063, 0.0012, 0.088, face ? WHITE : C("#8e2f3a", 0.3)); if (face) m.box(0.0, 0.0013, 0.0, 0.026, 0.0004, 0.03, red ? C("#c22b2b", 0.2) : BLACK); });
  card(-0.02, 0.03, 0.3, 0.0045, true); card(0.05, -0.01, -0.5, 0.0062, true, true); card(-0.04, -0.05, 1.2, 0.0078, true); for (const [x, z, a] of [[0.24, 0.18, 0.7], [-0.27, -0.12, -0.4]] as const) for (let q = 0; q < (m.lite ? 2 : 5); q++) card(x + q * 0.004, z, a + q * 0.12, 0.0045 + q * 0.0014, false); m.at(0.02, y + 0.005, 1.05 - 0.27, 0.15, () => { m.box(0, 0, 0, 0.11, 0.004, 0.15, WHITE); m.bar([0.07, 0.006, -0.04], [0.09, 0.006, 0.07], 0.007, C("#2f5fae", 0.4)); });
} });
/** a table of football men on rods */
export const tableFootball = (k: number): Item => ({ w: 1.5, d: 0.8, h: 0.95, clear: 0.6, solid: [{ x: 0, z: 0.4, w: 1.5, d: 0.8, h: 0.9 }], draw: m => {
  const b = k % 2 ? TIMBER("#2f2b28") : TIMBER("#a5642f"); for (const x of [-0.62, 0.62]) for (const z of [0.1, 0.7]) m.box(x, 0, z, 0.08, 0.68, 0.08, BLACK, { skip: "t" }); for (const s of [-1, 1]) { m.box(0, 0.66, 0.4 + s * 0.35, 1.36, 0.24, 0.045, b, { under: true }); m.box(s * 0.68, 0.66, 0.4, 0.045, 0.24, 0.745, b, { under: true }); } m.quad([-0.66, 0.77, 0.73], [0.66, 0.77, 0.73], [0.66, 0.77, 0.07], [-0.66, 0.77, 0.07], C("#3f8f45", 0.3)); m.quad([-0.006, 0.772, 0.73], [0.006, 0.772, 0.73], [0.006, 0.772, 0.07], [-0.006, 0.772, 0.07], WHITE);
  const n = m.lite ? 6 : 8; for (let r = 0; r < n; r++) { const x = -0.56 + r * 1.12 / (n - 1), e = r % 2 ? 1 : -1; m.bar([x, 0.86, 0.4 - 0.36 - (e < 0 ? 0.12 : 0.03)], [x, 0.86, 0.4 + 0.36 + (e > 0 ? 0.12 : 0.03)], 0.014, STEEL); m.at(x, 0.86, 0.4 + e * 0.47, 0, () => m.roll(0, 0, e > 0 ? 0 : -0.06, e > 0 ? 0.06 : 0, 0.016, BLACK, 7)); for (let q = 0; q < (r === 0 || r === n - 1 ? 1 : m.lite ? 2 : 3); q++) { const z = 0.4 + (r === 0 || r === n - 1 ? 0 : (q - (m.lite ? 0.5 : 1)) * 0.2); m.box(x, 0.785, z, 0.018, 0.1, 0.028, e > 0 ? C("#2f57b8", 0.4) : C("#e9b52f", 0.4)); m.ball(x, 0.9, z, 0.014, C("#e0b48c", 0.3), 5); } }
} });
/** a television as wide as the wall, on a board of timber edged with light, the consoles under it */
export const bigScreen = (p: Palette, w: number, k: number): Item => { const s = w - 0.35, h = s * 0.5625; return { w, d: 0.44, h: 1.0 + h, clear: 0.5, solid: [{ x: 0, z: 0.2, w, d: 0.42, h: 0.45 }], draw: m => {
  const back = k % 3 === 0 ? { ...p.wood, pat: Pat.Slats } : k % 3 === 1 ? mat("#6f6a63", Layer.Split) : C("#26282c", 0.25), col = ["#ffe2b0", "#7fc4ff", "#ff9a7a"][k % 3]!; m.box(0, 0.4, 0.02, w, h + 0.62, 0.04, back, { skip: "b" }); for (const e of [-1, 1]) m.box(e * (w / 2 + 0.006), 0.4, 0.02, 0.012, h + 0.62, 0.03, C(col, 0, 0.9)); m.box(0, 1.02 + h, 0.02, w, 0.012, 0.03, C(col, 0, 0.9));
  m.box(0, 0.16, 0.21, w, 0.24, 0.4, p.dark, { under: true }); m.box(0, 0.4, 0.21, w + 0.02, 0.025, 0.42, p.stone, { skip: "b" }); const n = Math.round(w / 0.6); for (let q = 0; q < n; q++) m.box((q - (n - 1) / 2) * w / n, 0.18, 0.415, w / n - 0.012, 0.2, 0.01, p.wood, { skip: "b" });
  m.box(0, 0.66, 0.07, s, h, 0.05, BLACK); I.programme(m, p.show, 0, 0.675, 0.0965, s - 0.03, h - 0.03);
  m.box(-w * 0.28, 0.425, 0.2, 0.1, 0.22, 0.24, WHITE); m.box(-w * 0.28 + 0.052, 0.45, 0.2, 0.006, 0.17, 0.2, C("#2f6fd0", 0.3, 0.6)); m.box(w * 0.26, 0.425, 0.21, 0.32, 0.055, 0.26, BLACK); for (const x of [-0.15, 0.08]) { m.puff(x, 0.425, 0.29, 0.15, 0.04, 0.1, x < 0 ? WHITE : BLACK, 0.5); } m.box(0, 0.425, 0.16, 0.95, 0.06, 0.09, BLACK);
} }; };
/** a club's corner: cups on their shelves, a ball, a shirt framed. Its two colours are nobody's in particular */
export function cups(m: Mesher, y: number, p: Palette, k: number): void {
  for (const h of [0, 0.42]) { m.box(0, y + h, 0.11, 1.2, 0.028, 0.2, p.wood, { under: true }); for (let q = 0; q < 5; q++) { const x = -0.48 + q * 0.24, t = (q * 3 + k + (h ? 1 : 0)) % 4, c = t === 1 ? STEEL : GILT, f = 0.8 + ((q + k) % 3) * 0.2; if (t === 3) { m.ball(x, y + h + 0.12, 0.11, 0.085, WHITE, 10); continue; } m.box(x, y + h + 0.028, 0.11, 0.07, 0.03, 0.07, p.dark); m.cyl(x, y + h + 0.058, 0.11, 0.022 * f, 0.009, 0.045 * f, 8, c, false); m.cyl(x, y + h + 0.058 + 0.045 * f, 0.11, 0.012, 0.045 * f, 0.1 * f, 10, c); if (!m.lite) for (const e of [-1, 1]) tube(m, [[x + e * 0.036 * f, y + h + 0.058 + 0.135 * f, 0.11], [x + e * 0.068 * f, y + h + 0.058 + 0.12 * f, 0.11], [x + e * 0.024 * f, y + h + 0.058 + 0.07 * f, 0.11]], [0.004, 0.005, 0.004], 4, c); } }
}
export function scarves(m: Mesher, y: number, k: number): void {
  const T = [["#1f4f8f", "#f2ead6"], ["#c9a227", "#1d1d20"], ["#2f6b45", "#f2ead6"], ["#8e2430", "#e9c46a"]] as const; for (let q = 0; q < 3; q++) { const [a, b] = T[(q + k) % 4]!, Y = y + q * 0.27, w = 1.35, n = 7; for (let j = 0; j < n; j++) { const x0 = -w / 2 + j * w / n, x1 = x0 + w / n, sag = (x: number): number => -0.05 * (1 - (2 * x / w) ** 2); m.quad([x0, Y + sag(x0), 0.014], [x1, Y + sag(x1), 0.014], [x1, Y + 0.17 + sag(x1), 0.018], [x0, Y + 0.17 + sag(x0), 0.018], CLOTH(j % 2 ? a : b)); } for (const e of [-1, 1]) for (let j = 0; j < (m.lite ? 2 : 5); j++) m.bar([e * w / 2, Y + 0.02 + j * (m.lite ? 0.12 : 0.033), 0.015], [e * (w / 2 + 0.05), Y + 0.01 + j * (m.lite ? 0.12 : 0.033), 0.012], 0.01, CLOTH(j % 2 ? a : b)); }
}
export function shirt(m: Mesher, y: number, p: Palette, k: number): void {
  const [a, b] = ([["#1f4f8f", "#f2ead6"], ["#e9b52f", "#1d1d20"], ["#2f6b45", "#f2ead6"], ["#f2ead6", "#8e2430"]] as const)[k % 4]!, A = CLOTH(a), B = CLOTH(b); m.box(0, y, 0.02, 0.9, 0.98, 0.036, p.dark, { under: true }); m.quad([-0.41, y + 0.04, 0.04], [0.41, y + 0.04, 0.04], [0.41, y + 0.94, 0.04], [-0.41, y + 0.94, 0.04], C("#e6dfcf", 0.05)); const z = 0.046, q = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, c: Mat, d = 0): void => m.quad([x0, y + y0, z + d], [x1, y + y1, z + d], [x2, y + y2, z + d], [x3, y + y3, z + d], c);
  q(-0.19, 0.14, 0.19, 0.14, 0.19, 0.84, -0.19, 0.84, A); q(-0.36, 0.56, -0.24, 0.5, -0.19, 0.62, -0.19, 0.84, A); q(0.24, 0.5, 0.36, 0.56, 0.19, 0.84, 0.19, 0.62, A); q(-0.36, 0.56, -0.24, 0.5, -0.225, 0.535, -0.33, 0.59, B, 0.002); q(0.24, 0.5, 0.36, 0.56, 0.33, 0.59, 0.225, 0.535, B, 0.002); q(-0.07, 0.84, 0, 0.76, 0, 0.76, 0.07, 0.84, B, 0.002);
  // (its number: a ten, a seven, an eleven, a nine without its tail)
  if (k % 4 === 0) { q(-0.1, 0.36, -0.06, 0.36, -0.06, 0.6, -0.1, 0.6, B, 0.002); for (const [x0, y0, x1, y1] of [[0, 0.36, 0.11, 0.4], [0, 0.56, 0.11, 0.6], [0, 0.4, 0.035, 0.56], [0.075, 0.4, 0.11, 0.56]] as const) q(x0, y0, x1, y0, x1, y1, x0, y1, B, 0.002); } else if (k % 4 === 1) { q(-0.08, 0.56, 0.08, 0.56, 0.08, 0.6, -0.08, 0.6, B, 0.002); q(-0.04, 0.36, 0.005, 0.36, 0.08, 0.56, 0.035, 0.56, B, 0.002); } else for (const x of [-0.055, 0.055]) q(x - 0.02, 0.36, x + 0.02, 0.36, x + 0.02, 0.6, x - 0.02, 0.6, B, 0.002);
}

// ---- books --------------------------------------------------------------------------------------------------

/** a stand crossed under an open book, on a low chest; a lamp bent over it */
export const lectern = (p: Palette): Item => ({ w: 0.75, d: 0.5, h: 1.2, clear: 0.4, solid: [{ x: 0, z: 0.25, w: 0.72, d: 0.46, h: 0.9 }], lamp: [0.2, 1.15, 0.3, 0.4], draw: m => {
  m.box(0, 0.06, 0.25, 0.7, 0.66, 0.44, p.wood, { skip: "b" }); m.box(0, 0.72, 0.25, 0.75, 0.035, 0.48, p.dark, { under: true }); for (const s of [-1, 1]) { m.box(s * 0.17, 0.12, 0.475, 0.31, 0.54, 0.012, p.dark, { skip: "b" }); m.ball(s * 0.05, 0.4, 0.49, 0.014, BRASS, 6); }
  const y = 0.755; for (const s of [-1, 1]) { m.quad([-0.02 - 0.13 * s, y, 0.13], [-0.02 - 0.13 * s, y, 0.37], [-0.02 + 0.1 * s, y + 0.15, 0.37], [-0.02 + 0.1 * s, y + 0.15, 0.13], p.wood); m.quad([-0.02 + 0.1 * s, y + 0.15, 0.13], [-0.02 + 0.1 * s, y + 0.15, 0.37], [-0.02 - 0.13 * s, y, 0.37], [-0.02 - 0.13 * s, y, 0.13], p.wood); const a: V = [-0.02, y + 0.115, 0.4], b: V = [-0.02 + s * 0.17, y + 0.2, 0.4], c: V = [-0.02 + s * 0.17, y + 0.2, 0.1], d: V = [-0.02, y + 0.115, 0.1]; if (s > 0) m.quad(a, b, c, d, C("#f2e9d2", 0.1)); else m.quad(b, a, d, c, C("#f2e9d2", 0.1)); if (!m.lite) for (let q = 0; q < 7; q++) { const u0 = 0.14, u1 = 0.86, z = 0.15 + q * 0.032, P = (u: number, o: number): V => [-0.02 + s * 0.17 * u, y + 0.117 + 0.085 * u, z + o]; if (s > 0) m.quad(P(u0, 0.01), P(u1, 0.01), P(u1, 0), P(u0, 0), BLACK); else m.quad(P(u1, 0.01), P(u0, 0.01), P(u0, 0), P(u1, 0), BLACK); } }
  tube(m, [[0.3, y, 0.12], [0.3, y + 0.32, 0.12], [0.24, y + 0.42, 0.18], [0.16, y + 0.4, 0.25]], [0.012, 0.01, 0.01, 0.01], 6, BRASS); m.cyl(0.3, y, 0.12, 0.06, 0.05, 0.015, 10, BRASS); m.cyl(0.14, y + 0.33, 0.27, 0.075, 0.03, 0.07, 10, C("#2f5a45", 0.6), false); m.disc(0.14, y + 0.335, 0.27, 0.07, 10, I.LIT);
} });
/** a ladder leaning on the shelves */
export function ladder(m: Mesher, h: number, p: Palette): void { for (const s of [-1, 1]) m.bar([s * 0.2, 0, 0.75], [s * 0.18, h, 0.4], 0.04, p.dark); const n = Math.floor(h / 0.3); for (let q = 1; q < n; q++) { const t = q / n; m.bar([-0.19, h * t, 0.75 - 0.35 * t], [0.19, h * t, 0.75 - 0.35 * t], 0.03, p.dark); } }
/** a globe in its cradle */
export const globe = (p: Palette): Item => ({ w: 0.6, d: 0.6, h: 1.05, solid: [{ x: 0, z: 0.3, w: 0.5, d: 0.5, h: 1 }], clear: 0.1, draw: m => { for (let q = 0; q < 3; q++) { const a = q * 2.094 + 0.5; m.bar([Math.cos(a) * 0.2, 0, 0.3 + Math.sin(a) * 0.2], [Math.cos(a) * 0.05, 0.55, 0.3 + Math.sin(a) * 0.05], 0.035, p.wood); } m.cyl(0, 0.53, 0.3, 0.06, 0.05, 0.05, 9, BRASS); const n = m.lite ? 12 : 20, R = 0.245, P = (k: number): V => { const a = k / n * 6.2832; return [Math.sin(0.41) * Math.sin(a) * R + Math.cos(0.41) * 0, 0.82 + Math.sin(a) * R * Math.cos(0.41), 0.3 + Math.cos(a) * R]; }; for (let k = 0; k < n; k++) m.bar(P(k), P(k + 1), 0.016, BRASS); m.ball(0, 0.82, 0.3, 0.215, C("#7fa3a8", 0.5), 14); const blot = (a: number, t: number, r: number): void => m.ball(Math.cos(a) * Math.cos(t) * 0.045, 0.82 + Math.sin(t) * 0.045, 0.3 + Math.sin(a) * Math.cos(t) * 0.045, r, C("#c9b07a", 0.4), 10, 1); blot(1.2, 0.3, 0.176); blot(-0.6, -0.1, 0.177); blot(3.0, 0.5, 0.176); blot(3.9, -0.5, 0.176); } });

// ---- on the walls -------------------------------------------------------------------------------------------

/** a niche with a pointed head, its back in shade, a shelf across it and what stands there: pots, jars, a lantern */
export function niche(m: Mesher, y: number, w: number, h: number, wall: Mat, back: Mat, p: Palette, k: number): void {
  const n = m.lite ? 4 : 7, s = h - w * 0.62, arc = Array.from({ length: 2 * n + 1 }, (_, i): [number, number] => { const u = i / n - 1, a = Math.abs(u); return [u * w / 2, s + (h - s) * Math.pow(1 - Math.pow(a, 1.7), 0.72)]; });
  // (what stands proud round it; a thick edge that makes a depth of it)
  m.quad([-w / 2, y, 0.006], [w / 2, y, 0.006], [w / 2, y + s, 0.006], [-w / 2, y + s, 0.006], back); for (let i = 0; i < 2 * n; i++) { const [x0, y0] = arc[i]!, [x1, y1] = arc[i + 1]!; m.quad([x0, y + s, 0.006], [x1, y + s, 0.006], [x1, y + y1, 0.006], [x0, y + y0, 0.006], back); m.bar([x0, y + y0, 0.045], [x1, y + y1, 0.045], 0.075, wall); }
  for (const e of [-1, 1]) m.box(e * w / 2, y, 0.045, 0.075, s, 0.085, wall); m.box(0, y - 0.05, 0.085, w + 0.16, 0.05, 0.17, p.wood, { under: true }); const l = k % 4;
  if (l === 0) { bigPot(m, 0, y, 0.09, 1.7); } else if (l === 1) { lantern(m, 0, y, 0.09); } else if (l === 2) { m.cyl(0, y, 0.09, 0.05, 0.085, 0.13, 10, C("#a86a42", 0.2), false); m.cyl(0, y + 0.13, 0.09, 0.085, 0.035, 0.09, 10, C("#a86a42", 0.2), false); m.cyl(0, y + 0.22, 0.09, 0.035, 0.05, 0.05, 10, C("#a86a42", 0.2)); } else { for (const x of [-0.08, 0.05]) bigPot(m, x, y, 0.09, x < 0 ? 1.0 : 1.35); }
}
/** half a wheel of coloured glass, lit from behind, as over the old doors */
export function fanlight(m: Mesher, y: number, r: number, p: Palette, k: number): void {
  const col = [["#c23b3b", "#e9b52f", "#2f6fae"], ["#2f8f6a", "#e9b52f", "#c26a2f"], ["#2f6fae", "#8fc4d8", "#c23b3b"]][k % 3]!, n = 9; for (let i = 0; i < n; i++) { const a = Math.PI - i / n * Math.PI, b = Math.PI - (i + 1) / n * Math.PI, P = (t: number, q: number): V => [Math.cos(t) * q, y + Math.sin(t) * q, 0.014]; m.quad(P(a, r * 0.32), P(b, r * 0.32), P(b, r * 0.95), P(a, r * 0.95), C(col[i % 3]!, 0.7, 0.42)); m.quad(P((a + b) / 2, 0), P((a + b) / 2, 0), P(b, r * 0.3), P(a, r * 0.3), C(col[(i + 1) % 3]!, 0.7, 0.42)); m.bar([Math.cos(a) * r * 0.32, y + Math.sin(a) * r * 0.32, 0.02], [Math.cos(a) * r, y + Math.sin(a) * r, 0.02], 0.022, p.wood); m.bar([Math.cos(a) * r, y + Math.sin(a) * r, 0.024], [Math.cos(b) * r, y + Math.sin(b) * r, 0.024], 0.05, p.wood); }
  m.box(0, y - 0.03, 0.024, 2 * r + 0.06, 0.045, 0.045, p.wood, { under: true });
}
/** old photographs gone brown, in black frames, hung close */
export function photographs(m: Mesher, y: number, k: number): void {
  const of = [PIC.dhow, PIC.desert, PIC.palms, PIC.sea, PIC.falcon, PIC.dhow, PIC.palms, PIC.desert], F = [[-0.62, 0.42, 0.34, 0.26], [-0.62, 0.05, 0.34, 0.3], [-0.2, 0.3, 0.4, 0.46], [-0.2, -0.02, 0.4, 0.26], [0.24, 0.5, 0.36, 0.26], [0.24, 0.06, 0.36, 0.38], [0.64, 0.34, 0.32, 0.42], [0.64, 0.02, 0.32, 0.26]] as const; const n = m.lite ? 4 : 8;
  for (let q = 0; q < n; q++) { const [x, h, w, t] = F[m.lite ? q * 2 : q]!; m.box(x, y + h, 0.012, w, t, 0.022, BLACK, { under: true }); m.quad([x - w / 2 + 0.02, y + h + 0.02, 0.0235], [x + w / 2 - 0.02, y + h + 0.02, 0.0235], [x + w / 2 - 0.02, y + h + t - 0.02, 0.0235], [x - w / 2 + 0.02, y + h + t - 0.02, 0.0235], C("#efe8d8", 0.2)); I.picture(m, of[(q + k) % 8]!, x, y + h + 0.045, 0.025, w - 0.09, t - 0.09, 0, 0.4, Pat.Sand); }
}
/** a tall clock with a pendulum */
export const tallClock = (p: Palette): Item => ({ w: 0.52, d: 0.34, h: 2.05, clear: 0.2, draw: m => { m.box(0, 0, 0.17, 0.5, 0.42, 0.32, p.wood, { skip: "b" }); m.box(0, 0.42, 0.15, 0.36, 1.05, 0.25, p.wood, { skip: "b" }); m.quad([-0.12, 0.5, 0.277], [0.12, 0.5, 0.277], [0.12, 1.4, 0.277], [-0.12, 1.4, 0.277], C("#1d1612", 0.7)); m.bar([0, 1.36, 0.282], [0.03, 0.74, 0.282], 0.009, BRASS); wheel(m, 0.032, 0.7, 0.285, 0, 0.055, 12, BRASS); m.box(0, 1.47, 0.17, 0.5, 0.44, 0.32, p.wood, { skip: "b" }); wheel(m, 0, 1.69, 0.334, 0, 0.17, 18, C("#f3ecd8", 0.4)); wheel(m, 0, 1.69, 0.336, 0.17, 0.19, 18, BRASS); m.bar([0, 1.69, 0.34], [-0.05, 1.77, 0.34], 0.012, BLACK); m.bar([0, 1.69, 0.341], [0.07, 1.6, 0.341], 0.009, BLACK); m.box(0, 1.91, 0.17, 0.56, 0.05, 0.34, p.dark, { under: true }); m.box(0, 1.96, 0.17, 0.36, 0.06, 0.26, p.dark); } });
