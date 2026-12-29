/**
 * What stands about Terminal 2's floors, between what it's there for (things.ts): seats in the round about a
 * palm, planters, clad columns, coffee bars, barrows as the old souq's, the gold draw's glass case, light boxes,
 * lamps that hang low, the kerb's bollards and shelters. Made as things.ts's are.
 */
import { Layer } from "../blocks/textures";
import type { Item } from "../interiors/items";
import { mat, pic, type Mat, type Mesher } from "../interiors/mesher";
import * as T from "./things";

const TAU = Math.PI * 2, STONE_ = mat("#b9aa92", Layer.Marble, 0.55), SOIL = mat("#4a3826", Layer.Plain), WARM = mat("#ffdca4", Layer.Plain, 0, 0.95), IVORY = mat("#e6dcc8", Layer.Weave), INK = mat("#23282b", Layer.Plain, 0.5), CUP = mat("#f4f1ea", Layer.Plain, 0.4), YELLOW = mat("#e0b02c", Layer.Plain, 0.3);
export const SADU = pic(Layer.Sadu, 0.1);
/** a ring of quads: from (r0, y0) to (r1, y1), all round */
function ring(m: Mesher, z: number, r0: number, y0: number, r1: number, y1: number, n: number, c: Mat, uv = 0): void {
  for (let k = 0; k < n; k++) { const a = k / n * TAU, b = (k + 1) / n * TAU, P = (t: number, r: number, y: number): number[] => [Math.sin(t) * r, y, z + Math.cos(t) * r]; m.quad(P(a, r0, y0), P(b, r0, y0), P(b, r1, y1), P(a, r1, y1), c, uv ? [a * uv, y0, b * uv, y0, b * uv, y1 + Math.abs(r1 - r0), a * uv, y1 + Math.abs(r1 - r0)] : null); }
}
const round = (m: Mesher, fine: number, lite: number): number => m.lite ? lite : fine;

/** a round tub of stone for a palm, a bronze lip round it */
export const tub = (r: number, h = 0.62): Item => ({ w: r * 2, d: r * 2, h, solid: [{ x: 0, z: r, w: r * 1.75, d: r * 1.75, h }], draw: m => {
  const n = round(m, 22, 12); ring(m, r, r * 0.84, 0, r, h - 0.07, n, STONE_, 2); ring(m, r, r * 1.02, h - 0.07, r * 1.02, h, n, T.BRONZE); ring(m, r, r * 1.02, h, r * 0.86, h, n, T.BRONZE); ring(m, r, r * 0.86, h, r * 0.86, h - 0.08, n, T.BRONZE); m.disc(0, h - 0.08, r, r * 0.87, n, SOIL); ring(m, r, r * 0.8, 0.012, r * 0.83, 0.05, n, WARM);
} });
/** a long trough of stone, a timber band along it, light under its foot */
export const trough = (w: number, d = 1.1): Item => ({ w, d, h: 0.62, solid: [{ x: 0, z: d / 2, w, d, h: 0.62 }], draw: m => {
  m.box(0, 0, d / 2, w - 0.16, 0.05, d - 0.16, WARM, { skip: "t" }); m.box(0, 0.05, d / 2, w, 0.47, d, STONE_); for (const s of [-1, 1]) m.box(0, 0.2, d / 2 + s * (d / 2 + 0.006), w - 0.02, 0.16, 0.014, T.OAK, { under: true });
  for (const s of [-1, 1]) { m.box(0, 0.52, d / 2 + s * (d / 2 - 0.05), w, 0.05, 0.1, T.BRONZE); m.box(s * (w / 2 - 0.05), 0.52, d / 2, 0.1, 0.05, d - 0.2, T.BRONZE); } m.quad([-w / 2 + 0.1, 0.53, d - 0.1], [w / 2 - 0.1, 0.53, d - 0.1], [w / 2 - 0.1, 0.53, 0.1], [-w / 2 + 0.1, 0.53, 0.1], SOIL);
} });
/** seats all round a palm's tub: a deep cushion, a back to lean on, small tables let in between */
export function banquette(c: Mat, r = 2.35): Item {
  const seats = 10, z = r, at = (k: number): number => (k + 0.5) / seats * TAU;
  return { w: r * 2, d: r * 2, h: 1.0, solid: [{ x: 0, z, w: r * 1.86, d: r * 0.8, h: 0.46 }, { x: 0, z, w: r * 0.8, d: r * 1.86, h: 0.46 }, { x: 0, z, w: r * 1.36, d: r * 1.36, h: 0.46 }, { x: 0, z, w: r * 1.16, d: r * 1.16, h: 0.95 }],
    spots: Array.from({ length: seats }, (_, k) => k % 5 === 2 ? null : { kind: "seat" as const, x: Math.sin(at(k)) * (r - 0.42), z: z + Math.cos(at(k)) * (r - 0.42), yaw: at(k) }).filter(q => q !== null),
    draw: m => {
      const n = round(m, 30, 20); ring(m, z, r - 0.16, 0, r - 0.16, 0.1, n, INK); ring(m, z, r - 0.02, 0.1, r, 0.38, n, c, 2.3); ring(m, z, r, 0.38, r - 0.1, 0.46, n, c, 2.3); ring(m, z, r - 0.1, 0.46, r - 0.72, 0.44, n, c, 2.3);
      ring(m, z, r - 0.72, 0.44, r - 0.86, 0.9, n, c, 2); ring(m, z, r - 0.86, 0.9, r - 0.98, 0.9, n, T.TIMBER); ring(m, z, r - 0.98, 0.9, r - 0.98, 0.72, n, T.TIMBER); m.disc(0, 0.74, z, r - 0.97, n, SOIL);
      for (let k = 0; k < seats; k++) if (k % 5 === 2) { const a = at(k), x = Math.sin(a) * (r - 0.4), q = z + Math.cos(a) * (r - 0.4); m.at(x, 0.42, q, a, () => { m.box(0, 0, 0, 0.62, 0.09, 0.66, T.OAK); m.box(0.16, 0.09, 0.05, 0.12, 0.012, 0.12, INK, { front: WARM }); if (!m.lite) m.cyl(-0.14, 0.09, 0.02, 0.03, 0.04, 0.09, 8, CUP); }); }
    } };
}
/** a column's casing: stone at its foot, timber ribs over it, a ring of light at its head (the hall's own ceiling at `h`) */
export const cased = (h: number, w = 0.95, c: Mat = T.SLATS): Item => ({ w, d: w, h, solid: [{ x: 0, z: w / 2, w: w + 0.06, d: w + 0.06, h: Math.min(h, 4) }], draw: m => {
  const z = w / 2; m.box(0, 0, z, w + 0.08, 0.22, w + 0.08, T.BRONZE); m.box(0, 0.22, z, w, h - 0.72, w, c); m.box(0, h - 0.5, z, w + 0.05, 0.06, w + 0.05, WARM, { under: true }); m.box(0, h - 0.44, z, w + 0.22, 0.44, w + 0.22, T.CREAM, { under: true });
} });
/** a light box's case: `w` by `h`, on its own feet (its two faces are signs) */
export const lightbox = (w: number, h: number): Item => ({ w, d: 0.3, h: h + 0.3, solid: [{ x: 0, z: 0.15, w: w + 0.12, d: 0.34, h: Math.min(3, h + 0.3) }], draw: m => {
  m.box(0, 0, 0.15, w + 0.1, 0.24, 0.42, T.CHAR); m.box(0, 0.24, 0.15, w + 0.12, h + 0.1, 0.2, INK); m.box(0, h + 0.34, 0.15, w + 0.16, 0.05, 0.26, T.BRONZE);
} });

/** a coffee bar standing by itself: a counter all round, its machine and cakes, stools before it, a slatted canopy with lamps on four posts */
export const coffeeBar = (c: Mat): Item => ({ w: 6.4, d: 4.6, h: 3.1,
  solid: [{ x: 0, z: 3.05, w: 5.2, d: 0.72, h: 1.12 }, { x: 0, z: 0.4, w: 5.2, d: 0.7, h: 1.12 }, { x: -2.3, z: 1.75, w: 0.6, d: 2.0, h: 1.12 }, ...[-1.75, -0.85, 1.75].map(x => ({ x, z: 3.85, w: 0.36, d: 0.36, h: 0.75 }))],
  spots: [{ kind: "till", x: 0.5, z: 2.3, yaw: 0 }, { kind: "counter", x: 0.5, z: 3.95, yaw: Math.PI }],
  draw: m => {
    m.box(0, 0, 3.05, 5.2, 1.0, 0.62, c, { front: T.SLATS }); m.box(0, 1.0, 3.05, 5.34, 0.06, 0.8, T.OAK, { under: true }); m.box(0, 0.06, 3.37, 5.2, 0.05, 0.02, WARM); m.box(0, 0, 0.4, 5.2, 1.0, 0.6, c); m.box(0, 1.0, 0.4, 5.3, 0.06, 0.72, T.OAK, { under: true }); m.box(-2.3, 0, 1.72, 0.55, 1.0, 2.04, c); m.box(-2.3, 1.0, 1.72, 0.62, 0.06, 2.04, T.OAK, { under: true });
    // (the machine, the grinder, cups on it; the cakes' glass; the till)
    m.box(-0.9, 1.06, 2.95, 0.95, 0.42, 0.46, T.STEEL, { front: INK }); m.box(-0.9, 1.48, 2.95, 0.9, 0.05, 0.42, INK); for (let k = 0; k < (m.lite ? 4 : 10); k++) m.cyl(-1.26 + (k % 5) * 0.18, 1.53, 2.86 + (k > 4 ? 0.14 : 0), 0.03, 0.04, 0.07, 7, CUP); m.cyl(-1.6, 1.06, 2.95, 0.09, 0.09, 0.3, 8, INK); m.cyl(-1.6, 1.36, 2.95, 0.05, 0.13, 0.2, 8, T.GLASSY);
    m.box(1.75, 1.06, 3.02, 1.3, 0.04, 0.5, T.CHAR); m.box(1.75, 1.42, 3.02, 1.3, 0.03, 0.5, T.GLASSY, { under: true }); for (const s of [-1, 1]) m.box(1.75 + s * 0.64, 1.1, 3.02, 0.02, 0.32, 0.5, T.GLASSY); for (let k = 0; k < 6; k++) m.puff(1.25 + k * 0.2, 1.1, 3.05, 0.15, 0.1, 0.2, mat(["#c88a4a", "#7a4526", "#e6cf9c"][k % 3]!, Layer.Weave), 0.4);
    m.box(0.5, 1.06, 2.98, 0.34, 0.26, 0.05, INK, { front: INK }); m.box(0, 1.06, 0.4, 3.4, 0.5, 0.3, pic(Layer.Groceries, 0.9), {});
    for (const x of [-1.75, -0.85, 1.75]) { m.cyl(x, 0, 3.85, 0.19, 0.17, 0.03, 12, T.CHAR); m.cyl(x, 0.03, 3.85, 0.025, 0.025, 0.66, 6, T.BRONZE, false); m.cyl(x, 0.69, 3.85, 0.17, 0.19, 0.07, 12, T.RUST); }
    // (the canopy)
    for (const x of [-2.55, 2.55]) for (const z of [0.15, 3.3]) m.box(x, 0, z, 0.09, 2.6, 0.09, T.BRONZE); m.box(0, 2.6, 1.72, 6.2, 0.34, 4.2, T.SLATS, { under: true }); m.box(0, 2.585, 1.72, 5.6, 0.02, 3.6, T.CREAM, { under: true }); m.box(0, 2.94, 1.72, 6.3, 0.05, 4.3, T.BRONZE);
    for (const x of [-1.8, -0.6, 0.6, 1.8]) lamp(m, x, 2.6, 3.0, 0.62);
  } });
/** a lamp on its cord from (x, y, z), `l` down: a dome of brass, lit inside */
export function lamp(m: Mesher, x: number, y: number, z: number, l: number, c: Mat = T.BRONZE, r = 0.17): void { m.bar([x, y, z], [x, y - l, z], 0.012, INK); m.cyl(x, y - l - r * 0.9, z, r, r * 0.25, r * 0.9, m.lite ? 8 : 12, c, false); m.disc(x, y - l - r * 0.86, z, r * 0.92, m.lite ? 8 : 12, WARM); m.cyl(x, y - l - r * 0.88, z, r * 0.9, r * 0.9, 0.012, m.lite ? 8 : 12, WARM); }
/** a barrow as the old souq's: big wheels, a striped cloth over it, heaped with what it sells */
export function barrow(kind: "nuts" | "scarves" | "scent" | "pearls", cloth: Mat): Item {
  return { w: 2.6, d: 1.5, h: 2.6, solid: [{ x: 0, z: 0.75, w: 2.4, d: 1.1, h: 1.05 }], spots: [{ kind: "till", x: 0, z: -0.35, yaw: 0 }, { kind: "counter", x: 0.5, z: 1.85, yaw: Math.PI }, { kind: "browse", x: -0.6, z: 1.8, yaw: Math.PI }], draw: m => {
    m.box(0, 0.62, 0.75, 2.4, 0.28, 1.1, T.WALNUT, { under: true }); m.box(0, 0.9, 0.75, 2.46, 0.05, 1.16, T.BRONZE, { under: true }); m.box(0, 0.68, 1.31, 2.3, 0.16, 0.02, T.SADU);
    for (const s of [-1, 1]) { const x = s * 1.0, n = m.lite ? 10 : 16; for (let k = 0; k < n; k++) { const a = k / n * TAU, b = (k + 1) / n * TAU; m.bar([x, 0.42 + Math.sin(a) * 0.4, 1.36 + 0 * a], [x, 0.42 + Math.sin(b) * 0.4, 1.36], 0.001, T.WALNUT); void b; } }
    for (const z of [0.12, 1.38]) for (const s of [-0.72, 0.72]) wheel(m, s, 0.42, z, 0.42);
    for (const x of [-1.15, 1.15]) for (const z of [0.25, 1.25]) m.box(x, 0.95, z, 0.05, 1.35, 0.05, T.WALNUT);
    // (the cloth: striped, sagging a little, a scalloped edge)
    const n = 10; for (let k = 0; k < n; k++) { const a = -1.4 + k * 0.28, b = a + 0.28, c = k % 2 ? cloth : IVORY, y = (x: number): number => 2.5 - 0.12 * (x / 1.4) ** 2; m.quad([a, y(a) - 0.22, 1.55], [b, y(b) - 0.22, 1.55], [b, y(b), 0.75], [a, y(a), 0.75], c); m.quad([a, y(a), 0.75], [b, y(b), 0.75], [b, y(b) - 0.22, -0.05], [a, y(a) - 0.22, -0.05], c); m.quad([a, y(a) - 0.42, 1.56], [b, y(b) - 0.42, 1.56], [b, y(b) - 0.22, 1.55], [a, y(a) - 0.22, 1.55], c); m.quad([b, y(b) - 0.42, -0.06], [a, y(a) - 0.42, -0.06], [a, y(a) - 0.22, -0.05], [b, y(b) - 0.22, -0.05], c); }
    lamp(m, -0.7, 2.4, 0.75, 0.2); lamp(m, 0.7, 2.4, 0.75, 0.2);
    const hue = (l: string[], k: number): string => l[k % l.length]!;
    if (kind === "nuts") for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) { const x = -0.98 + i * 0.39, z = 0.45 + j * 0.52, c = mat(hue(["#c98f4e", "#8fa35a", "#b0522c", "#e2c489", "#6b3a1c", "#d9a441", "#a8432f"], i * 2 + j * 3), Layer.Weave, 0.2); m.cyl(x, 0.95, z, 0.15, 0.18, 0.14, 10, T.OAK); m.puff(x, 1.02, z, 0.33, 0.17, 0.33, c, 0.5); }
    else if (kind === "scarves") { for (let i = 0; i < 7; i++) for (let j = 0; j < 2; j++) m.soft(-0.95 + i * 0.32, 0.95 + (i % 2) * 0.02, 0.45 + j * 0.5, 0.28, 0.12 + (i * 3 + j) % 3 * 0.05, 0.42, mat(hue(["#8c3b2c", "#2f7f86", "#cdb48a", "#5b3b63", "#c4562f", "#1c2f4a", "#d8b8a6"], i + j * 3), Layer.Weave), 0.03); for (let i = 0; i < 6; i++) { const x = -0.9 + i * 0.36; m.quad([x - 0.13, 1.35, 1.27], [x + 0.13, 1.35, 1.27], [x + 0.13, 2.12, 1.25], [x - 0.13, 2.12, 1.25], i % 3 === 1 ? T.SADU : mat(hue(["#2f7f86", "#c4562f", "#5b3b63", "#cdb48a"], i), Layer.Weave)); } m.bar([-1.15, 2.13, 1.25], [1.15, 2.13, 1.25], 0.02, T.BRONZE); }
    else if (kind === "scent") for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) { const x = -0.98 + i * 0.245, z = 0.38 + j * 0.3, h = 0.12 + (i * 5 + j * 3) % 4 * 0.035; m.box(x, 0.95 + (2 - j) * 0.1, z, 0.09, h, 0.06, mat(hue(["#c9a552", "#5c1f3a", "#1d6a70", "#d9c9a8", "#8b4a2f"], i + j * 2), Layer.Plain, 0.95)); if (!m.lite) m.ball(x, 0.97 + (2 - j) * 0.1 + h, z, 0.025, T.GOLD, 6); if (!i && j < 2) m.box(0, 0.95, z - 0.02, 2.2, (2 - j) * 0.1, 0.3, T.WALNUT); }
    else { m.box(0, 0.95, 0.75, 2.2, 0.05, 0.9, T.NAVY); for (let i = 0; i < 5; i++) { const x = -0.88 + i * 0.44; m.cyl(x, 1.0, 0.6, 0.09, 0.05, 0.22, 9, T.NAVY, false); m.ball(x, 1.25, 0.6, 0.055, T.NAVY, 8); for (let k = 0; k < (m.lite ? 7 : 13); k++) { const a = (k / 12 - 0.5) * 3.6; m.ball(x + Math.sin(a) * 0.1, 1.13 - Math.cos(a) * 0.06, 0.6 + 0.1, 0.014, CUP, 5); } m.box(x, 1.0, 1.0, 0.2, 0.05, 0.14, T.RUST); m.ball(x, 1.065, 1.0, 0.022, CUP, 6); } }
  } };
}
function wheel(m: Mesher, x: number, y: number, z: number, r: number): void {
  const n = m.lite ? 10 : 16, f = z > 0.7 ? 1 : -1; for (let k = 0; k < n; k++) { const a = k / n * TAU, b = (k + 1) / n * TAU, P = (t: number, q: number): number[] => [x + Math.cos(t) * q, y + Math.sin(t) * q, z]; const l = [P(a, r * 0.82), P(a, r), P(b, r), P(b, r * 0.82)]; if (f < 0) m.quad(l[0]!, l[1]!, l[2]!, l[3]!, T.WALNUT); else m.quad(l[3]!, l[2]!, l[1]!, l[0]!, T.WALNUT); }
  for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.2; m.bar([x, y, z], [x + Math.cos(a) * r * 0.84, y + Math.sin(a) * r * 0.84, z], 0.03, T.WALNUT); } m.ball(x, y, z, 0.07, T.BRONZE, 7);
}
/** the gold draw: bars and coins in a case of glass on a woven plinth, ropes round it, somebody to sell you a ticket */
export const goldDraw = (): Item => ({ w: 7, d: 7, h: 4.4, solid: [{ x: 0, z: 3.5, w: 2.7, d: 2.7, h: 2.6 }, { x: 2.75, z: 5.5, w: 1.3, d: 0.6, h: 1.1 }], spots: [{ kind: "desk", x: 2.75, z: 4.75, yaw: 0 }, { kind: "counter", x: 2.75, z: 6.5, yaw: Math.PI }, { kind: "browse", x: -1.2, z: 6.1, yaw: Math.PI + 0.4 }, { kind: "browse", x: -2.7, z: 3.2, yaw: Math.PI / 2 }], draw: m => {
  const z = 3.5, n = 8, R = 1.45; ring(m, z, 2.35, 0.012, 2.35, 0.1, round(m, 28, 14), T.BRONZE); m.disc(0, 0.1, z, 2.36, round(m, 28, 14), T.RUST); ring(m, z, R, 0.1, R, 0.95, n, T.SADU, 1.6); ring(m, z, R + 0.08, 0.95, R + 0.08, 1.05, n, T.GOLD); ring(m, z, R + 0.08, 1.05, 0.2, 1.05, n, T.NAVY);
  // (the case's edges and lid; the panes are a glint on it)
  for (let k = 0; k < n; k++) { const a = k / n * TAU, x = Math.sin(a) * R, q = z + Math.cos(a) * R; m.box(x, 1.05, q, 0.05, 1.55, 0.05, T.GOLD); } ring(m, z, R + 0.06, 2.6, R + 0.06, 2.78, n, T.GOLD); m.disc(0, 2.6, z, R, n, T.CREAM); m.disc(0, 2.78, z, R + 0.06, n, T.WALNUT); ring(m, z, R - 0.12, 2.59, R - 0.4, 2.59, n, WARM); m.cyl(0, 2.56, z, R - 0.2, R - 0.2, 0.03, n, WARM);
  const G = mat("#e9b93c", Layer.Plain, 1, 0.16); let y = 1.05; for (let j = 0; j < 5; j++, y += 0.115) for (let i = 0; i < 5 - j; i++) for (let l = 0; l < (m.lite ? 1 : 2); l++) { const w = 0.3; m.box((i - (4 - j) / 2) * w * 1.04, y, z + (m.lite ? 0 : (l - 0.5) * 0.62), w * 0.9, 0.1, m.lite ? 1.1 : 0.56, G); }
  for (let k = 0; k < (m.lite ? 5 : 12); k++) { const a = k * 2.4, q = 0.95 + 0.2 * Math.sin(k * 5); m.cyl(Math.sin(a) * q, 1.05, z + Math.cos(a) * q, 0.075, 0.075, 0.02 + (k % 3) * 0.02, 9, G); }
  for (let k = 0; k < 10; k++) { const a = k / 10 * TAU + 0.3, b = (k + 1) / 10 * TAU + 0.3, P = 2.95; if (k === 1) continue; const x = Math.sin(a) * P, q = z + Math.cos(a) * P; m.cyl(x, 0, q, 0.14, 0.12, 0.03, 10, T.GOLD); m.cyl(x, 0.03, q, 0.024, 0.024, 0.9, 6, T.GOLD); m.ball(x, 0.95, q, 0.045, T.GOLD, 7); if (k === 0 || k === 9 && false) continue; const X = Math.sin(b) * P, Q = z + Math.cos(b) * P; for (let e = 0; e < 4; e++) { const s = (t: number): [number, number, number] => [x + (X - x) * t, 0.88 - 0.22 * 4 * t * (1 - t), q + (Q - q) * t]; m.bar(s(e / 4), s((e + 1) / 4), 0.035, T.RED); } }
  m.box(2.75, 0, 5.5, 1.3, 1.05, 0.5, T.WALNUT, { front: T.SADU }); m.box(2.75, 1.05, 5.5, 1.4, 0.05, 0.62, T.GOLD, { under: true }); m.cyl(2.45, 1.1, 5.5, 0.16, 0.2, 0.34, 12, T.GLASSY); m.box(3.05, 1.1, 5.45, 0.26, 0.03, 0.18, CUP);
  for (const x of [-1.6, 1.6]) m.box(x, 0, z - 2.0, 0.09, 4.3, 0.09, T.BRONZE);
} });
/** what a shop's proudest of, heaped up in a round tower: scent (0), sweets (1), or gifts (2) */
export const tower = (k: number): Item => ({ w: 2.2, d: 2.2, h: 2.7, solid: [{ x: 0, z: 1.1, w: 1.9, d: 1.9, h: 1.9 }], spots: [{ kind: "browse", x: 0, z: 2.75, yaw: Math.PI }, { kind: "browse", x: 1.7, z: 1.1, yaw: -Math.PI / 2 }, { kind: "browse", x: -1.7, z: 1.1, yaw: Math.PI / 2 }], draw: m => {
  const z = 1.1, n = round(m, 24, 14), hue = [["#c9a552", "#5c1f3a", "#d9b8a0"], ["#6b3a1c", "#d9a441", "#a8432f"], ["#125a63", "#8c3b2c", "#cdb48a"]][k % 3]!; for (const [j, r] of [1.05, 0.82, 0.58, 0.34].entries()) { const y = j * 0.48; ring(m, z, r, y, r, y + 0.1, n, j ? T.GOLD : INK); ring(m, z, r - 0.02, y + 0.1, r - 0.02, y + 0.12, n, WARM); ring(m, z, r, y + 0.12, 0.05, y + 0.12, n, T.WALNUT); const c = Math.round((m.lite ? 7 : 15) * r); for (let i = 0; i < c; i++) { const a = i / c * TAU + j, R = r - 0.13, h = 0.16 + (i * 5 + j) % 3 * 0.05, q = mat(hue[(i + j) % 3]!, k === 0 ? Layer.Plain : Layer.Weave, k === 0 ? 0.95 : 0.3); m.at(Math.sin(a) * R, y + 0.12, z + Math.cos(a) * R, a, () => { m.box(0, 0, 0, 0.13, h, 0.09, q); if (!m.lite) m.box(0, h, 0, 0.05, 0.05, 0.05, T.GOLD); }); } ring(m, z, r * 0.62, y + 0.12, Math.max(0.05, r - 0.24), y + 0.48, n, IVORY); }
  m.cyl(0, 1.92, z, 0.1, 0.02, 0.5, 8, T.GOLD); m.ball(0, 2.46, z, 0.12, T.GOLD, 10);
} });
/** a booth against a wall: two high-backed sofas across a table; it runs along x, the wall at z 0 */
export const booth = (c: Mat): Item => ({ w: 2.1, d: 1.75, h: 1.25, solid: [{ x: -0.86, z: 0.85, w: 0.3, d: 1.6, h: 1.25 }, { x: 0.86, z: 0.85, w: 0.3, d: 1.6, h: 1.25 }, { x: 0, z: 0.72, w: 0.4, d: 1.4, h: 0.76 }], spots: [{ kind: "table", x: -0.62, z: 1.12, yaw: Math.PI / 2 }, { kind: "table", x: 0.62, z: 1.12, yaw: -Math.PI / 2 }, { kind: "table", x: -0.62, z: 0.46, yaw: Math.PI / 2 }, { kind: "table", x: 0.62, z: 0.46, yaw: -Math.PI / 2 }], draw: m => {
  for (const s of [-1, 1]) { m.box(s * 0.76, 0, 0.82, 0.5, 0.36, 1.55, T.WALNUT); m.box(s * 0.74, 0.36, 0.82, 0.46, 0.1, 1.5, c); m.box(s * 0.97, 0.36, 0.82, 0.12, 0.82, 1.55, c); m.box(s * 1.0, 1.18, 0.82, 0.12, 0.05, 1.6, T.BRONZE); }
  m.box(0, 0.7, 0.75, 0.62, 0.045, 1.42, T.OAK, { under: true }); m.box(0, 0, 0.75, 0.08, 0.7, 0.9, T.CHAR, { skip: "tb" }); m.box(0, 0.745, 0.12, 0.2, 0.14, 0.08, CUP);
} });
/** a long table that's shared, benches either side of it */
export const longtable = (w: number, c: Mat): Item => { const n = Math.floor(w / 0.78), at = (k: number): number => (k - (n - 1) / 2) * 0.78; return { w, d: 1.9, h: 0.76, solid: [{ x: 0, z: 0.95, w, d: 0.62, h: 0.76 }, { x: 0, z: 0.25, w, d: 0.34, h: 0.46 }, { x: 0, z: 1.65, w, d: 0.34, h: 0.46 }], spots: Array.from({ length: n * 2 }, (_, k) => ({ kind: "table" as const, x: at(k >> 1), z: k % 2 ? 1.65 : 0.25, yaw: k % 2 ? Math.PI : 0 })), draw: m => {
  m.box(0, 0.69, 0.95, w, 0.055, 0.78, T.OAK, { under: true }); for (const s of [-1, 1]) { m.box(s * (w / 2 - 0.35), 0, 0.95, 0.09, 0.69, 0.6, T.CHAR, { skip: "tb" }); for (const z of [0.25, 1.65]) m.box(s * (w / 2 - 0.35), 0, z, 0.09, 0.4, 0.28, T.CHAR, { skip: "tb" }); }
  for (const z of [0.25, 1.65]) { m.box(0, 0.4, z, w, 0.03, 0.34, T.OAK, { under: true }); m.box(0, 0.43, z, w - 0.04, 0.05, 0.32, c); } for (const x of [-w / 4, w / 4]) { m.box(x, 0.745, 0.95, 0.24, 0.12, 0.12, T.WALNUT); m.box(x, 0.86, 0.95, 0.06, 0.1, 0.06, CUP); }
} }; };
/** a high table to stand at: writing a form, eating off a tray */
export const standing = (n = 1): Item => ({ w: 0.75 + (n - 1) * 1.5, d: 0.75, h: 1.08, solid: [{ x: 0, z: 0.38, w: 0.5 + (n - 1) * 1.5, d: 0.5, h: 1.05 }], spots: Array.from({ length: n * 2 }, (_, k) => ({ kind: "browse" as const, x: (Math.floor(k / 2) - (n - 1) / 2) * 1.5, z: k % 2 ? 0.38 - 0.78 : 0.38 + 0.78, yaw: k % 2 ? 0 : Math.PI })), draw: m => { for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 1.5; m.cyl(x, 0, 0.38, 0.24, 0.22, 0.03, 12, T.CHAR); m.cyl(x, 0.03, 0.38, 0.04, 0.04, 0.99, 7, T.BRONZE, false); m.cyl(x, 1.02, 0.38, 0.36, 0.36, 0.045, round(m, 18, 10), T.OAK); m.box(x - 0.1, 1.065, 0.42, 0.2, 0.012, 0.28, CUP); m.box(x + 0.16, 1.065, 0.3, 0.1, 0.09, 0.07, INK); } } });
/** a machine for cash, or (`cold`) for drinks */
export const machine = (cold: boolean, c: Mat): Item => ({ w: 1.0, d: 0.8, h: 2.0, solid: [{ x: 0, z: 0.4, w: 1, d: 0.8, h: 2 }], spots: [{ kind: "browse", x: 0, z: 1.25, yaw: Math.PI }], draw: m => {
  m.box(0, 0, 0.4, 0.96, 2.0, 0.76, c); if (cold) { m.box(-0.12, 0.5, 0.783, 0.62, 1.36, 0.008, pic(Layer.Drinks, 0.9, 0.35)); m.box(0.34, 0.95, 0.785, 0.16, 0.5, 0.012, INK); m.box(-0.12, 0.2, 0.785, 0.6, 0.2, 0.012, T.BLACK); m.box(0, 1.9, 0.785, 0.9, 0.06, 0.012, WARM); }
  else { m.box(0, 1.52, 0.785, 0.88, 0.36, 0.012, T.SCREEN); m.box(0, 1.02, 0.785, 0.5, 0.34, 0.012, T.SCREEN); m.box(0, 0.86, 0.86, 0.62, 0.04, 0.2, T.STEEL, { under: true }); m.box(0.2, 0.76, 0.785, 0.24, 0.03, 0.012, T.BLACK); m.box(0, 1.44, 0.8, 0.96, 0.03, 0.06, WARM, { under: true }); }
} });
/** a low lounger to lie back in and watch the planes; `n` of them side by side, a table between each two */
export const loungers = (n: number, c: Mat): Item => ({ w: n * 1.05, d: 1.7, h: 1, solid: Array.from({ length: n }, (_, k) => ({ x: (k - (n - 1) / 2) * 1.05, z: 0.8, w: 0.66, d: 1.3, h: 0.5 })), spots: Array.from({ length: n }, (_, k) => ({ kind: "seat" as const, x: (k - (n - 1) / 2) * 1.05, z: 0.72, yaw: 0 })), draw: m => { for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 1.05; m.at(x, 0, 0, 0, () => { const P: [number, number][] = [[0.02, 1.0], [0.34, 0.42], [0.9, 0.46], [1.55, 0.36]]; for (let q = 0; q < 3; q++) { const a = P[q]!, b = P[q + 1]!; m.quad([-0.31, b[1], b[0]], [0.31, b[1], b[0]], [0.31, a[1], a[0]], [-0.31, a[1], a[0]], c); m.quad([0.31, b[1] - 0.09, b[0]], [-0.31, b[1] - 0.09, b[0]], [-0.31, a[1] - 0.09, a[0]], [0.31, a[1] - 0.09, a[0]], c); for (const s of [-1, 1]) { const l = [[s * 0.31, a[1] - 0.09, a[0]], [s * 0.31, b[1] - 0.09, b[0]], [s * 0.31, b[1], b[0]], [s * 0.31, a[1], a[0]]]; if (s < 0) m.quad(l[0]!, l[1]!, l[2]!, l[3]!, c); else m.quad(l[1]!, l[0]!, l[3]!, l[2]!, c); } } m.quad([-0.31, 0.27, 1.55], [0.31, 0.27, 1.55], [0.31, 0.36, 1.55], [-0.31, 0.36, 1.55], c); for (const s of [-1, 1]) { m.bar([s * 0.28, 0, 0.35], [s * 0.28, 0.36, 0.55], 0.03, T.BRONZE); m.bar([s * 0.28, 0, 1.3], [s * 0.28, 0.33, 1.2], 0.03, T.BRONZE); } }); if (k % 2 === 0 && k + 1 < n) { m.cyl(x + 0.525, 0, 1.0, 0.1, 0.09, 0.02, 8, T.BRONZE); m.cyl(x + 0.525, 0.02, 1.0, 0.015, 0.015, 0.4, 6, T.BRONZE, false); m.cyl(x + 0.525, 0.42, 1.0, 0.16, 0.16, 0.02, 10, T.OAK); } } } });
/** a long bar by the glass, sockets along it, stools */
export const workbar = (w: number): Item => { const n = Math.floor(w / 0.85); return { w, d: 0.95, h: 1.05, solid: [{ x: 0, z: 0.25, w, d: 0.5, h: 1.05 }], draw: m => { m.box(0, 0.98, 0.25, w, 0.06, 0.52, T.OAK, { under: true }); for (const s of [-1, 0, 1]) m.box(s * (w / 2 - 0.1), 0, 0.25, 0.08, 0.98, 0.4, T.CHAR); m.box(0, 0.4, 0.06, w - 0.2, 0.56, 0.03, T.SLATS); for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 0.85; m.box(x + 0.25, 1.04, 0.14, 0.16, 0.05, 0.1, INK, { front: WARM }); m.cyl(x, 0, 0.75, 0.18, 0.16, 0.03, 10, T.CHAR); m.cyl(x, 0.03, 0.75, 0.024, 0.024, 0.66, 6, T.CHAR, false); m.cyl(x, 0.69, 0.75, 0.16, 0.18, 0.06, 10, k % 3 ? T.TEAL_SOFT : T.RUST); } } }; };
/** where trays go back: a cupboard with two mouths, trays heaped on it */
export const trayback = (): Item => ({ w: 1.5, d: 0.6, h: 1.35, draw: m => { m.box(0, 0, 0.3, 1.5, 1.15, 0.58, T.OAK, { front: T.WHITE }); for (const s of [-1, 1]) m.box(s * 0.36, 0.78, 0.595, 0.42, 0.2, 0.012, T.BLACK); m.box(0, 1.15, 0.3, 1.54, 0.04, 0.62, T.CHAR, { under: true }); for (let k = 0; k < 6; k++) m.box(-0.4 + (k % 2) * 0.01, 1.19 + k * 0.03, 0.3, 0.44, 0.02, 0.34, k % 2 ? T.RUST : mat("#a3543f", Layer.Plain, 0.3), { under: true }); m.puff(0.35, 1.19, 0.3, 0.3, 0.12, 0.24, CUP, 0.4); } });
/** a cleaner's sign: the floor's wet */
export const wet = (): Item => ({ w: 0.35, d: 0.4, h: 0.66, draw: m => { for (const s of [-1, 1]) m.quad([-0.16 * s, 0, 0.2 + s * 0.17], [0.16 * s, 0, 0.2 + s * 0.17], [0.11 * s, 0.64, 0.2 + s * 0.02], [-0.11 * s, 0.64, 0.2 + s * 0.02], YELLOW); m.box(0, 0.3, 0.32, 0.12, 0.12, 0.004, INK); } });
/** wheelchairs waiting for whoever needs one, `n` in a row */
export const chairs = (n: number): Item => ({ w: n * 0.75, d: 1.05, h: 0.95, draw: m => { for (let k = 0; k < n; k++) m.at((k - (n - 1) / 2) * 0.75, 0, 0.5, 0, () => { m.box(0, 0.46, 0.02, 0.44, 0.05, 0.42, T.NAVY, { under: true }); m.box(0, 0.5, -0.2, 0.44, 0.42, 0.04, T.NAVY); for (const s of [-1, 1]) { m.at(s * 0.27, 0, 0, Math.PI / 2, () => { const N = m.lite ? 9 : 14; for (let q = 0; q < N; q++) { const a = q / N * TAU, b = (q + 1) / N * TAU; m.bar([Math.cos(a) * 0.29, 0.3 + Math.sin(a) * 0.29, 0], [Math.cos(b) * 0.29, 0.3 + Math.sin(b) * 0.29, 0], 0.03, T.BLACK); } }); m.box(s * 0.23, 0.66, 0.02, 0.04, 0.04, 0.38, T.BLACK, { under: true }); m.bar([s * 0.22, 0.9, -0.2], [s * 0.22, 0.88, -0.34], 0.03, T.BLACK); m.box(s * 0.13, 0.08, 0.44, 0.14, 0.02, 0.16, T.STEEL, { under: true }); m.cyl(s * 0.2, 0, 0.36, 0.05, 0.05, 0.05, 7, T.BLACK); } }); } });

/** a hoop of light hung from the roof: `r` wide, its cords up `l` */
export const halo = (r: number, l: number): ((m: Mesher) => void) => m => { const n = m.lite ? 18 : 34; ring(m, 0, r, 0, r, 0.3, n, T.BRONZE); ring(m, 0, r - 0.34, 0.3, r - 0.34, 0, n, T.BRONZE); ring(m, 0, r - 0.34, 0.001, r, 0.001, n, WARM); for (let k = 0; k < 3; k++) { const a = k * TAU / 3; m.bar([Math.sin(a) * (r - 0.17), 0.3, Math.cos(a) * (r - 0.17)], [0, l, 0], 0.03, INK); } };
/** a carpet let into the floor, round, a border of its own */
export const roundRug = (r: number, c: Mat, edge: Mat): ((m: Mesher) => void) => m => { const n = m.lite ? 20 : 36; const flat = (r0: number, r1: number, y: number, q: Mat): void => { for (let k = 0; k < n; k++) { const a = k / n * TAU, b = (k + 1) / n * TAU, P = (t: number, s: number): number[] => [Math.sin(t) * s, y, Math.cos(t) * s]; const l = [P(a, r1), P(b, r1), P(b, r0), P(a, r0)]; m.quad(l[0]!, l[1]!, l[2]!, l[3]!, q, l.flatMap(p => [p[0]!, p[2]!])); } }; flat(0.01, r - 0.45, 0.022, c); flat(r - 0.45, r - 0.38, 0.024, T.BRONZE); flat(r - 0.38, r, 0.022, edge); };

// ---- outside, before the doors -------------------------------------------------------------------------------

/** a post that cars don't get past */
export const bollard = (): Item => ({ w: 0.24, d: 0.24, h: 0.95, solid: [{ x: 0, z: 0.12, w: 0.24, d: 0.24, h: 0.95 }], draw: m => { const n = m.lite ? 8 : 12; m.cyl(0, 0, 0.12, 0.11, 0.1, 0.8, n, T.CHAR, false); m.cyl(0, 0.8, 0.12, 0.1, 0.1, 0.05, n, WARM, false); m.cyl(0, 0.85, 0.12, 0.105, 0.09, 0.07, n, T.BRONZE); } });
/** a shelter over whoever waits: steel posts, a roof of glass and slats, a bench under it */
export const shelter = (w: number): Item => ({ w, d: 2, h: 2.8, solid: [{ x: 0, z: 0.1, w, d: 0.12, h: 2.3 }, { x: 0, z: 0.62, w: w - 1.4, d: 0.46, h: 0.48 }], spots: Array.from({ length: Math.floor((w - 1.6) / 0.7) }, (_, k, ) => ({ kind: "seat" as const, x: -(w - 1.6) / 2 + 0.35 + k * 0.7, z: 0.66, yaw: 0 })), draw: m => { for (const s of [-1, 1]) for (const z of [0.1, 1.7]) m.box(s * (w / 2 - 0.1), 0, z, 0.1, 2.6, 0.1, T.CHAR); m.box(0, 0.3, 0.1, w - 0.3, 1.9, 0.03, T.GLASSY); m.box(0, 2.6, 0.95, w + 0.3, 0.16, 2.2, T.CHAR, { under: true }); m.box(0, 2.585, 0.95, w - 0.4, 0.015, 1.6, T.SLATS, { under: true }); m.box(0, 2.57, 0.95, w - 1, 0.02, 0.12, WARM, { under: true }); m.box(0, 0.42, 0.62, w - 1.4, 0.06, 0.46, T.TIMBER, { under: true }); for (const s of [-1, 1]) m.box(s * (w / 2 - 1), 0, 0.62, 0.08, 0.42, 0.4, T.CHAR); } });
/** an ashtray-free bench of stone and timber */
export const block = (w: number): Item => ({ w, d: 0.6, h: 0.46, solid: [{ x: 0, z: 0.3, w, d: 0.56, h: 0.46 }], spots: Array.from({ length: Math.max(1, Math.floor(w / 0.75)) }, (_, k, ) => ({ kind: "seat" as const, x: -w / 2 + w / Math.floor(w / 0.75) * (k + 0.5), z: 0.34, yaw: 0 })), draw: m => { for (const s of [-1, 1]) m.box(s * (w / 2 - 0.25), 0, 0.3, 0.3, 0.38, 0.5, STONE_); m.box(0, 0.38, 0.3, w, 0.08, 0.56, T.TIMBER, { under: true }); } });
