/**
 * More makes of furniture than items.ts's own, so that no two homes have the same things in them: sofas,
 * chairs, tables, beds, wardrobes, kitchens and washstands in several styles (which one's the home's: homes.ts),
 * what hangs on walls, children's things, and what the gold shop and the tailor work with. The same frame as
 * items.ts's: X across, +Z its front, its origin on the floor in the middle of its back edge.
 */
import { Layer, PIC } from "../blocks/textures";
import * as I from "./items";
import type { Item, Palette } from "./items";
import { mat, Pat, pic, type Mat, type Mesher } from "./mesher";

type R = () => number;
const P = (c: string, g = 0.2, glow = 0, pat: Pat = Pat.None): Mat => mat(c, Layer.Plain, g, glow, pat), W = (c: string): Mat => mat(c, Layer.Weave);
const BLACK = P("#17181b", 0.5), WHITE = P("#f1f0ec", 0.3), GOLD = P("#c9a24a", 0.85), CHROME = P("#cfd3d6", 0.95), STEEL = P("#9ea3a7", 0.6), MIRROR = P("#b9c8ce", 1), CERAMIC = P("#fbfaf6", 0.85), PAPER = P("#f4f2ec", 0.1), LIT = P("#fff3da", 0, 1), SHADE = mat("#f6e6c4", Layer.Weave, 0, 0.99), GLASSY = P("#a9c4cc", 0.9), LEAF = W("#5a8240"), LEAF2 = W("#7d9a4a"), EARTH = W("#3a2c20"), CLAY = P("#b56a45", 0.15);
const BRIGHT = ["#d9453a", "#e9b52f", "#3f8ac4", "#57a35a", "#e07f35", "#9a6cc0"].map(c => P(c, 0.35));
const seatsOf = (n: number, z = 0.55, step = 0.72): NonNullable<Item["spots"]> => Array.from({ length: n }, (_, k) => ({ kind: "seat" as const, x: (k - (n - 1) / 2) * step, z, yaw: 0 }));
/** round and flat: a table's top, a rug, a plate standing up */
function round(m: Mesher, x: number, y: number, z: number, r: number, h: number, c: Mat, seg = 18): void { m.cyl(x, y, z, r, r, h, seg, c); }
/** a ring or a plate on a wall, looking +z: from radius `r0` out to `r1` */
export function wheel(m: Mesher, x: number, y: number, z: number, r0: number, r1: number, seg: number, c: Mat, c2: Mat = c): void {
  for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2, b = (k + 1) / seg * Math.PI * 2, p = (t: number, r: number): number[] => [x + Math.cos(t) * r, y + Math.sin(t) * r, z]; m.quad(p(a, r0), p(a, r1), p(b, r1), p(b, r0), k % 2 ? c2 : c); }
}

// ---- sitting ------------------------------------------------------------------------------------------------

/** a sofa of the home's own make, or null where items.ts's will do */
export function sofaOf(p: Palette, n: number): Item | null {
  const w = n * 0.72 + (p.sofa === 4 ? 0.5 : 0.36), base = { w, h: 0.82, clear: 0.55 };
  if (p.sofa === 2) return { ...base, d: 0.86, solid: [{ x: 0, z: 0.43, w, d: 0.86, h: 0.6 }], spots: seatsOf(n, 0.5), draw: m => {
    // a frame of timber: slim legs, arms you can stand a cup on, slats behind the cushions
    for (const s of [-1, 1]) { const x = s * (w / 2 - 0.05); for (const z of [0.12, 0.76]) m.box(x, 0, z, 0.05, 0.6, 0.05, p.wood, { skip: "t" }); m.box(x, 0.6, 0.43, 0.09, 0.035, 0.82, p.wood, { under: true }); }
    m.box(0, 0.24, 0.45, w - 0.1, 0.06, 0.74, p.wood, { under: true }); m.box(0, 0.76, 0.07, w - 0.1, 0.05, 0.035, p.wood, { under: true });
    if (!m.lite) for (let k = 0; k <= n * 2; k++) m.box((k / (n * 2) - 0.5) * (w - 0.2), 0.3, 0.07, 0.03, 0.46, 0.02, p.wood, { skip: "tu" });
    for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 0.72; m.puff(x, 0.29, 0.48, 0.71, 0.15, 0.66, p.cloth, 0.2); m.at(x, 0.42, 0.2, 0, () => m.puff(0, 0, 0, 0.69, 0.4, 0.17, p.cloth, 0.32)); }
    m.at(-w / 2 + 0.36, 0.44, 0.38, 0.22, () => m.puff(0, 0, 0, 0.42, 0.36, 0.14, p.pillow, 0.62));
  } };
  if (p.sofa === 4) return { ...base, d: 1.02, h: 0.7, solid: [{ x: 0, z: 0.51, w, d: 1.02, h: 0.58 }], spots: seatsOf(n, 0.62), draw: m => {
    // low blocks pushed together, the back no higher than the arms
    m.box(0, 0, 0.51, w - 0.12, 0.07, 0.88, BLACK, { skip: "t" });
    for (const s of [-1, 1]) m.puff(s * (w / 2 - 0.12), 0.06, 0.51, 0.24, 0.5, 1.0, p.cloth, 0.1);
    for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 0.72; m.puff(x, 0.06, 0.62, 0.72, 0.36, 0.8, p.cloth, 0.1); m.puff(x, 0.06, 0.16, 0.72, 0.62, 0.28, p.cloth, 0.14); }
    m.at(w / 2 - 0.42, 0.4, 0.42, -0.2, () => m.puff(0, 0, 0, 0.52, 0.42, 0.15, p.pillow, 0.55)); m.at(w / 2 - 0.75, 0.4, 0.46, -0.05, () => m.puff(0, 0, 0, 0.4, 0.34, 0.13, p.cloth2, 0.6));
    if (n > 2 && !m.lite) { m.box(-w / 2 + 0.12, 0.558, 0.55, 0.27, 0.012, 0.5, p.cloth2); for (const s of [-1, 1]) m.box(-w / 2 + 0.12 + s * 0.133, 0.24, 0.55, 0.008, 0.32, 0.5, p.cloth2); }
  } };
  if (p.sofa === 5) return { ...base, d: 0.92, h: 0.86, solid: [{ x: 0, z: 0.46, w, d: 0.92, h: 0.62 }], spots: seatsOf(n), draw: m => {
    // plump, round at the shoulders, a skirt to the floor
    m.box(0, 0.02, 0.48, w - 0.08, 0.26, 0.84, p.cloth, { skip: "t" });
    for (const s of [-1, 1]) m.puff(s * (w / 2 - 0.13), 0.12, 0.47, 0.27, 0.5, 0.9, p.cloth, 0.55);
    m.puff(0, 0.2, 0.16, w - 0.16, 0.66, 0.32, p.cloth, 0.4);
    for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 0.68; m.puff(x, 0.26, 0.58, 0.68, 0.22, 0.68, p.cloth, 0.45); m.at(x, 0.44, 0.34, 0, () => m.puff(0, 0, 0, 0.46, 0.4, 0.16, k % 2 ? p.pillow : p.cloth2, 0.65)); }
  } };
  if (p.sofa === 6) return { ...base, d: 0.84, h: 0.84, solid: [{ x: 0, z: 0.42, w, d: 0.84, h: 0.6 }], spots: seatsOf(n, 0.48), draw: m => {
    // cane: hoops for arms, woven sides
    const cane = p.wood, weave = mat("#c9a873", Layer.Weave);
    for (const s of [-1, 1]) { const x = s * (w / 2 - 0.05), q = [[0.08, 0], [0.05, 0.42], [0.18, 0.62], [0.55, 0.62], [0.74, 0.46], [0.74, 0]] as const; for (let k = 0; k < 5; k++) m.bar([x, q[k]![1], q[k]![0]], [x, q[k + 1]![1], q[k + 1]![0]], 0.04, cane); m.box(x, 0.28, 0.4, 0.012, 0.26, 0.6, weave); }
    m.box(0, 0.26, 0.42, w - 0.1, 0.05, 0.66, cane, { under: true }); m.quad([-w / 2 + 0.08, 0.3, 0.13], [w / 2 - 0.08, 0.3, 0.13], [w / 2 - 0.08, 0.8, 0.05], [-w / 2 + 0.08, 0.8, 0.05], weave); m.quad([w / 2 - 0.08, 0.3, 0.12], [-w / 2 + 0.08, 0.3, 0.12], [-w / 2 + 0.08, 0.8, 0.04], [w / 2 - 0.08, 0.8, 0.04], weave); m.bar([-w / 2 + 0.05, 0.82, 0.05], [w / 2 - 0.05, 0.82, 0.05], 0.045, cane);
    for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 0.72; m.puff(x, 0.3, 0.46, 0.7, 0.15, 0.62, p.cloth, 0.25); m.at(x, 0.43, 0.2, 0.06 * (k % 2 ? 1 : -1), () => m.puff(0, 0, 0, 0.5, 0.38, 0.16, k % 2 ? p.cloth2 : p.pillow, 0.6)); }
  } };
  return null;
}

/** an armchair to go with it */
export function chairOf(p: Palette): Item | null {
  const spots: Item["spots"] = [{ kind: "seat", x: 0, z: 0.5, yaw: 0 }];
  if (p.sofa === 2 || p.sofa === 6) return { w: 0.74, d: 0.8, h: 0.86, clear: 0.4, solid: [{ x: 0, z: 0.4, w: 0.74, d: 0.8, h: 0.6 }], spots, draw: m => {
    // a lounge chair: its frame of timber leaning back
    for (const s of [-1, 1]) { const x = s * 0.33; m.bar([x, 0, 0.72], [x, 0.56, 0.62], 0.045, p.wood); m.bar([x, 0, 0.06], [x, 0.56, 0.22], 0.045, p.wood); m.bar([x, 0.57, 0.12], [x, 0.57, 0.74], 0.05, p.wood); }
    m.bar([-0.33, 0.3, 0.66], [0.33, 0.3, 0.66], 0.04, p.wood); m.bar([-0.33, 0.28, 0.2], [0.33, 0.28, 0.2], 0.04, p.wood); m.puff(0, 0.3, 0.45, 0.6, 0.14, 0.6, p.cloth2, 0.25); m.puff(0, 0.38, 0.13, 0.58, 0.5, 0.15, p.cloth2, 0.3);
  } };
  if (p.sofa === 4) return { w: 0.82, d: 0.82, h: 0.72, clear: 0.4, solid: [{ x: 0, z: 0.41, w: 0.82, d: 0.82, h: 0.6 }], spots, draw: m => {
    // a tub on a turning foot
    m.cyl(0, 0, 0.41, 0.24, 0.24, 0.03, 14, STEEL); m.cyl(0, 0.03, 0.41, 0.04, 0.04, 0.14, 7, STEEL, false); m.cyl(0, 0.16, 0.41, 0.3, 0.38, 0.14, 14, p.cloth2, false); m.puff(0, 0.24, 0.46, 0.6, 0.2, 0.6, p.cloth2, 0.6);
    const n = 7; for (let k = 0; k < n; k++) { const a = Math.PI * (1.0 + (k + 0.5) / n), x = Math.cos(a) * 0.35, z = 0.41 + Math.sin(a) * 0.35; m.at(x, 0.24, z, Math.atan2(-Math.cos(a), -Math.sin(a)), () => m.puff(0, 0, 0, 0.2, 0.46, 0.11, p.cloth2, 0.35)); }
    m.at(0, 0.42, 0.3, 0, () => m.puff(0, 0, 0, 0.36, 0.28, 0.12, p.pillow, 0.6));
  } };
  if (p.sofa === 3) return { w: 0.82, d: 0.86, h: 1.12, clear: 0.4, solid: [{ x: 0, z: 0.43, w: 0.82, d: 0.86, h: 0.7 }], spots, draw: m => {
    // a wing chair, high at the back, buttoned
    for (const x of [-0.31, 0.31]) for (const z of [0.1, 0.76]) m.cyl(x, 0, z, 0.02, 0.032, 0.18, 6, p.dark, false);
    m.box(0, 0.18, 0.45, 0.72, 0.14, 0.72, p.cloth, { skip: "t" }); m.puff(0, 0.3, 0.52, 0.56, 0.17, 0.62, p.cloth, 0.25); for (const s of [-1, 1]) { m.box(s * 0.33, 0.2, 0.47, 0.11, 0.36, 0.68, p.cloth, { skip: "t" }); m.roll(s * 0.33, 0.57, 0.16, 0.82, 0.07, p.cloth, 8); m.puff(s * 0.32, 0.6, 0.24, 0.1, 0.5, 0.32, p.cloth, 0.4); }
    m.quad([-0.31, 0.34, 0.2], [0.31, 0.34, 0.2], [0.31, 1.06, 0.1], [-0.31, 1.06, 0.1], { ...p.cloth, pat: Pat.Quilt }); m.quad([0.33, 0.18, 0.05], [-0.33, 0.18, 0.05], [-0.31, 1.08, 0.02], [0.31, 1.08, 0.02], p.cloth); m.roll(0, 1.06, 0.02, 0.11, 0.05, p.cloth, 6); m.bar([-0.3, 1.07, 0.07], [0.3, 1.07, 0.07], 0.1, p.cloth);
  } };
  return null;
}

/** a dining chair of the home's own make, drawn facing +z round its own middle (false: items.ts's) */
export function seatOf(m: Mesher, k: number, seat: Mat, frame: Mat): boolean {
  if (k === 0) return false;
  if (k === 2) { for (const a of [-0.19, 0.19]) for (const z of [0.17, -0.17]) m.box(a, 0, z, 0.035, 0.36, 0.035, frame, { skip: "tu" }); m.soft(0, 0.36, 0, 0.46, 0.12, 0.44, seat, 0.03); m.soft(0, 0.46, -0.19, 0.44, 0.6, 0.08, seat, 0.03); if (!m.lite) m.quad([-0.18, 0.52, -0.148], [0.18, 0.52, -0.148], [0.18, 1.02, -0.148], [-0.18, 1.02, -0.148], { ...seat, pat: Pat.Quilt }); return true; }
  if (k === 3) { for (const a of [-1, 1]) for (const z of [-1, 1]) m.bar([a * 0.2, 0, z * 0.2], [a * 0.1, 0.42, z * 0.1], 0.026, frame); m.puff(0, 0.4, 0.02, 0.48, 0.1, 0.46, seat, 0.5); m.soft(0, 0.46, -0.19, 0.46, 0.38, 0.09, seat, 0.04); return true; }
  if (k === 4) { for (const a of [-0.19, 0.19]) { m.bar([a, 0, 0.18], [a, 0.44, 0.16], 0.022, CHROME); m.bar([a, 0, -0.22], [a, 0.86, -0.2], 0.022, CHROME); } m.box(0, 0.43, 0, 0.42, 0.03, 0.4, seat, { under: true }); m.box(0, 0.62, -0.2, 0.4, 0.2, 0.02, seat); return true; }
  // plain timber: slats up its back
  for (const a of [-0.19, 0.19]) { m.box(a, 0, 0.18, 0.035, 0.44, 0.035, frame, { skip: "tu" }); m.box(a, 0, -0.19, 0.035, 0.96, 0.035, frame, { skip: "u" }); }
  m.box(0, 0.43, 0, 0.43, 0.03, 0.42, frame, { under: true }); m.box(0, 0.89, -0.19, 0.36, 0.06, 0.025, frame); for (const a of [-0.1, 0, 0.1]) m.box(a, 0.46, -0.19, 0.025, 0.43, 0.015, frame, { skip: "tu" }); return true;
}

/** a round dining table */
export function roundTable(p: Palette, n: number, r = n > 4 ? 0.72 : 0.55): Item {
  const at = r + 0.26, S = 2 * at + 0.44, ch: [number, number, number][] = Array.from({ length: n }, (_, k) => { const a = Math.PI / 2 + k * Math.PI * 2 / n; return [Math.cos(a) * at, S / 2 + Math.sin(a) * at, Math.atan2(-Math.cos(a), -Math.sin(a))]; });
  return { w: S, d: S, h: 0.76, spots: ch.map(([x, z, yaw]) => ({ kind: "table" as const, x, z, yaw })), solid: [{ x: 0, z: S / 2, w: r * 1.6, d: r * 1.6, h: 0.76 }, ...ch.map(([x, z]) => ({ x, z, w: 0.38, d: 0.38, h: 0.5 }))], draw: m => {
    round(m, 0, 0.71, S / 2, r, 0.045, p.stone, m.lite ? 14 : 18); m.disc(0, 0.708, S / 2, r, 12, p.dark); m.cyl(0, 0.06, S / 2, 0.09, 0.05, 0.4, 10, p.dark, false); m.cyl(0, 0.46, S / 2, 0.05, 0.16, 0.25, 10, p.dark, false); m.cyl(0, 0, S / 2, 0.32, 0.26, 0.06, 14, p.dark);
    for (const [x, z, yaw] of ch) I.chairAt(m, x, z, yaw, p.cloth2, p.wood, true, p.seat);
    I.vase(m, 0, 0.755, S / 2, 0.22, p.pillow); if (!m.lite) for (const [x, z] of ch) m.cyl(x * (r - 0.2) / at, 0.755, S / 2 + (z - S / 2) * (r - 0.2) / at, 0.1, 0.13, 0.014, 7, CERAMIC);
  } };
}

// ---- tables, the television ----------------------------------------------------------------------------------

/** a low table of the home's own make, or null */
export function coffeeOf(p: Palette, w: number, d: number): Item | null {
  const c = d / 2;
  if (p.coffee === 1) { const D = Math.min(0.86, w * 0.85); return { w: D, d: D, h: 0.42, draw: m => { round(m, 0, 0.36, D / 2, D / 2, 0.045, p.wood); m.disc(0, 0.358, D / 2, D / 2, 14, p.dark); for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.5; m.bar([Math.cos(a) * D * 0.4, 0, D / 2 + Math.sin(a) * D * 0.4], [Math.cos(a) * D * 0.26, 0.36, D / 2 + Math.sin(a) * D * 0.26], 0.035, p.wood); } I.books(m, -0.12, 0.405, D / 2 + 0.05, 2, p); m.cyl(0.16, 0.405, D / 2 - 0.1, 0.09, 0.12, 0.05, 10, CERAMIC, false); for (const [x, z, k] of [[0.13, -0.12, 0], [0.19, -0.08, 1], [0.16, -0.05, 4]] as const) m.ball(x, 0.44, D / 2 + z, 0.038, BRIGHT[k]!, 6); m.cyl(-0.02, 0.405, D / 2 - 0.2, 0.03, 0.036, 0.09, 8, p.pillow); } }; }
  if (p.coffee === 2) return { w, d, h: 0.4, draw: m => { m.box(0, 0.36, c, w, 0.02, d, P("#bcd0d2", 0.95), { under: true }); for (const x of [-w / 2 + 0.04, w / 2 - 0.04]) { for (const z of [0.04, d - 0.04]) m.box(x, 0, z, 0.03, 0.36, 0.03, p.trim, { skip: "t" }); m.box(x, 0.02, c, 0.025, 0.02, d - 0.1, p.trim); } m.box(0, 0.13, c, w - 0.1, 0.015, d - 0.1, p.wood, { under: true }); I.books(m, -0.2, 0.145, c, 3, p); I.books(m, 0.24, 0.38, c, 2, p); m.box(-0.12, 0.38, c + 0.05, 0.17, 0.015, 0.045, BLACK); m.cyl(-0.32, 0.38, c - 0.06, 0.05, 0.07, 0.1, 9, p.pillow, false); } };
  if (p.coffee === 3) { const D = Math.max(0.6, d); return { w: Math.min(w, 1.05), d: D, h: 0.46, draw: m => { for (const [x, z, r, y, t] of [[-0.18, D / 2, 0.3, 0.43, p.stone], [0.24, D / 2 + 0.05, 0.22, 0.32, p.wood]] as const) { round(m, x, y, z, r, 0.025, t); m.cyl(x, y - 0.02, z, r + 0.008, r + 0.008, 0.045, 18, p.trim, false); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.6; m.box(x + Math.cos(a) * r * 0.86, 0, z + Math.sin(a) * r * 0.86, 0.018, y, 0.018, p.trim, { skip: "t" }); } } I.vase(m, -0.24, 0.455, D / 2, 0.2, p.pillow); I.dallah(m, -0.08, 0.455, D / 2 + 0.08); m.cyl(0.24, 0.345, D / 2 + 0.05, 0.07, 0.09, 0.03, 10, GOLD); } }; }
  if (p.coffee === 4) return { w: Math.min(w, 1.0), d: Math.min(d, 0.56), h: 0.45, draw: m => { const X = Math.min(w, 1.0), D = Math.min(d, 0.56), z = D / 2; // an old chest, brass at its corners
    m.box(0, 0, z, X, 0.4, D, p.wood); m.box(0, 0.4, z, X + 0.03, 0.05, D + 0.03, p.dark); for (const s of [-1, 1]) { for (const f of [z - D / 2 - 0.004, z + D / 2 + 0.004]) m.box(s * (X / 2 - 0.05), 0.04, f, 0.1, 0.36, 0.008, GOLD); } m.box(0, 0.26, D + 0.004, 0.12, 0.12, 0.012, GOLD); if (!m.lite) for (let k = 0; k < 9; k++) m.ball(-X / 2 + 0.16 + k * (X - 0.32) / 8, 0.12, D, 0.012, GOLD, 4); m.cyl(-0.18, 0.45, z, 0.18, 0.2, 0.018, 14, GOLD); I.dallah(m, -0.22, 0.468, z); for (const [a, b] of [[0.04, 0.08], [0.09, 0]] as const) m.cyl(-0.18 + a, 0.468, z + b, 0.02, 0.03, 0.042, 7, CERAMIC); I.tissues(m, 0.24, 0.45, z, 0.15, p.pillow); } };
  if (p.coffee === 5) return { w, d, h: 0.36, draw: m => { m.box(0, 0, c, w - 0.14, 0.05, d - 0.14, BLACK, { skip: "t" }); m.box(0, 0.05, c, w, 0.27, d, p.stone, { under: true }); m.box(-w * 0.16, 0.32, c, 0.4, 0.025, 0.28, p.wood); m.cyl(-w * 0.22, 0.345, c, 0.05, 0.065, 0.13, 10, p.trim, false); I.books(m, w * 0.26, 0.32, c, 3, p); m.cyl(-w * 0.1, 0.345, c + 0.04, 0.045, 0.045, 0.07, 10, SHADE); } };
  if (p.coffee === 6) return { w: Math.min(w, 0.85), d: Math.min(d, 0.6), h: 0.32, draw: m => { const D = Math.min(d, 0.6), X = Math.min(w, 0.85), z = D / 2; m.box(0, 0.25, z, X, 0.035, D, p.wood, { under: true }); for (const x of [-1, 1]) for (const q of [-1, 1]) m.box(x * (X / 2 - 0.05), 0, z + q * (D / 2 - 0.05), 0.045, 0.25, 0.045, p.wood, { skip: "t" }); m.cyl(-0.12, 0.285, z, 0.16, 0.18, 0.015, 14, STEEL); m.cyl(-0.16, 0.3, z, 0.055, 0.045, 0.11, 9, CHROME); m.bar([-0.1, 0.34, z], [-0.04, 0.39, z], 0.016, CHROME); for (const [x, q] of [[-0.05, 0.08], [-0.06, -0.08], [0.24, 0.05]] as const) m.cyl(x, 0.3, z + q, 0.022, 0.028, 0.06, 7, GLASSY); } };
  return null;
}

/** the television, the home's way of having it, or null */
export function tvOf(p: Palette, w: number): Item | null {
  if (p.tv === 1) return { w, d: 0.4, h: 1.7, clear: 0.5, solid: [{ x: 0, z: 0.2, w, d: 0.4, h: 0.45 }], draw: m => {
    // on a panel, a long shelf hung under it
    const s = Math.min(1.6, w * 0.82), h = s * 0.57; m.box(0, 0.24, 0.2, w, 0.2, 0.38, p.wood, { under: true }); m.box(0, 0.33, 0.392, w - 0.02, 0.008, 0.004, BLACK); m.box(0, 0.44, 0.02, w * 0.94, 1.5, 0.04, p.stone); for (const q of [-1, 1]) m.box(q * (w * 0.47 + 0.006), 0.44, 0.012, 0.014, 1.5, 0.02, LIT);
    m.box(0, 0.72, 0.06, s, h, 0.035, BLACK); I.programme(m, p.show, 0, 0.73, 0.079, s - 0.03, h - 0.03); I.vase(m, w / 2 - 0.2, 0.44, 0.2, 0.26, p.pillow, false); if (!m.lite) I.books(m, -w / 2 + 0.24, 0.44, 0.2, 3, p);
  } };
  if (p.tv === 2) return { w: Math.min(w, 1.3), d: 0.48, h: 1.25, clear: 0.5, draw: m => {
    // a smaller one on an old sideboard, a cloth under it
    const X = Math.min(w, 1.3); m.box(0, 0.1, 0.24, X, 0.5, 0.46, p.wood); for (const s of [-1, 1]) { m.box(s * (X / 2 - 0.08), 0, 0.24, 0.05, 0.1, 0.36, p.dark); m.box(s * X * 0.25, 0.15, 0.474, X * 0.44, 0.4, 0.012, p.dark); m.box(s * 0.06, 0.32, 0.482, 0.02, 0.1, 0.016, GOLD); } m.box(0, 0.602, 0.26, X * 0.7, 0.008, 0.46, p.cloth2); m.quad([-X * 0.35, 0.46, 0.492], [X * 0.35, 0.46, 0.492], [X * 0.35, 0.608, 0.49], [-X * 0.35, 0.608, 0.49], p.cloth2);
    m.box(0, 0.61, 0.22, 0.3, 0.03, 0.2, BLACK); m.box(0, 0.64, 0.22, 0.86, 0.5, 0.05, BLACK); I.programme(m, p.show, 0, 0.655, 0.247, 0.82, 0.46); m.cyl(X / 2 - 0.12, 0.6, 0.2, 0.05, 0.07, 0.16, 9, p.pillow); I.tissues(m, -X / 2 + 0.16, 0.6, 0.2, 0.2, p.pillow);
  } };
  if (p.tv === 3) return { w: Math.max(w, 2.0), d: 0.42, h: 2.2, clear: 0.5, draw: m => {
    // a whole wall of it: shelves lit either side, cupboards along the foot
    const X = Math.max(w, 2.0), a = 0.42, s = X - 2 * a - 0.1, h = Math.min(1.0, s * 0.57); m.box(0, 0, 0.21, X, 0.42, 0.42, p.wood); for (let k = 1; k < 5; k++) m.box(-X / 2 + k * X / 5, 0.04, 0.422, 0.008, 0.36, 0.004, BLACK); m.box(0, 0.42, 0.015, X, 1.78, 0.03, p.wood); m.box(0, 2.16, 0.16, X, 0.04, 0.32, p.wood, { under: true });
    for (const q of [-1, 1]) { const x = q * (X / 2 - a / 2); for (const e of [-1, 1]) m.box(x + e * a / 2, 0.42, 0.16, 0.03, 1.76, 0.3, p.wood); for (let k = 0; k < 4; k++) { const y = 0.42 + k * 0.44; if (k) m.box(x, y, 0.16, a - 0.03, 0.025, 0.28, p.wood, { under: true }); m.box(x, y + 0.42, 0.04, a - 0.06, 0.015, 0.02, LIT); if ((k + q) % 2) I.books(m, x, y + 0.025, 0.17, 3, p); else m.cyl(x, y + 0.025, 0.17, 0.06, 0.035, 0.2, 9, k % 3 ? p.pillow : p.trim); } }
    m.box(0, 0.68, 0.07, s, h, 0.04, BLACK); I.programme(m, p.show, 0, 0.69, 0.092, s - 0.03, h - 0.03); m.box(0, 0.42, 0.25, 0.8, 0.055, 0.09, BLACK);
  } };
  return null;
}

// ---- sleeping -------------------------------------------------------------------------------------------------

function mattress(m: Mesher, w: number, d: number, y: number, cover: Mat, folded: Mat): void {
  m.soft(0, y, d / 2 + 0.05, w - 0.04, 0.2, d - 0.16, WHITE, 0.06); m.puff(0, y + 0.03, d / 2 + 0.36, w + 0.06, 0.25, d - 0.78, cover, 0.18); m.soft(0, y + 0.25, d - 0.5, w + 0.08, 0.04, 0.55, folded, 0.02);
  for (const x of w > 1.3 ? [-w / 4, w / 4] : [0]) { m.puff(x, y + 0.18, 0.44, Math.min(0.7, w - 0.2), 0.17, 0.44, WHITE, 0.5); m.puff(x, y + 0.24, 0.24, Math.min(0.62, w - 0.2), 0.38, 0.16, folded, 0.55); }
}
/** a bed of the home's own make, or null */
export function bedOf(p: Palette, w: number, r: R): Item | null {
  const d = 2.12, cover = [p.cloth2, p.pillow, W("#e9e4da"), W("#8c9aa0")][Math.floor(r() * 4)]!, fold = cover === p.pillow ? p.cloth2 : p.pillow, base = { w, d, clear: 0.5, solid: [{ x: 0, z: d / 2, w, d, h: 0.55 }], spots: [{ kind: "bed" as const, x: 0, z: 1.1, yaw: 0 }] };
  if (p.bed === 1) return { ...base, h: 1.62, draw: m => {
    // its head tall and stuffed, in upright channels; gilt round it
    const n = Math.max(3, Math.round(w / 0.24)); m.box(0, 0.02, 0.035, w + 0.12, 1.6, 0.05, p.trim); for (let k = 0; k < n; k++) m.puff((k - (n - 1) / 2) * w / n, 0.35, 0.09, w / n, 1.22, 0.11, p.cloth, 0.25);
    m.box(0, 0.06, d / 2 + 0.05, w, 0.26, d - 0.1, p.cloth); m.box(0, 0.02, d / 2 + 0.05, w - 0.06, 0.04, d - 0.2, p.trim); mattress(m, w, d, 0.32, cover, fold);
  } };
  if (p.bed === 2) return { ...base, h: 1.05, draw: m => {
    // plain timber: posts, slats, a rail at the foot
    for (const s of [-1, 1]) { m.box(s * (w / 2 - 0.02), 0, 0.05, 0.07, 1.05, 0.07, p.wood); m.box(s * (w / 2 - 0.02), 0, d - 0.04, 0.07, 0.6, 0.07, p.wood); m.box(s * (w / 2 - 0.02), 0.2, d / 2, 0.04, 0.16, d - 0.1, p.wood, { under: true }); }
    m.box(0, 0.95, 0.05, w, 0.08, 0.05, p.wood); m.box(0, 0.5, 0.05, w, 0.06, 0.04, p.wood, { under: true }); m.box(0, 0.42, d - 0.04, w, 0.12, 0.04, p.wood, { under: true }); const n = Math.round(w / 0.16); if (!m.lite) for (let k = 1; k < n; k++) m.box(-w / 2 + k * w / n, 0.56, 0.05, 0.045, 0.39, 0.02, p.wood, { skip: "tu" }); mattress(m, w - 0.08, d - 0.02, 0.3, cover, fold);
  } };
  if (p.bed === 3) return { ...base, h: 2.1, solid: [{ x: 0, z: d / 2, w, d, h: 0.55 }], draw: m => {
    // four posts and a rail between them, a light cloth gathered at the head
    for (const s of [-1, 1]) for (const z of [0.04, d - 0.04]) m.box(s * (w / 2 - 0.02), 0, z, 0.06, 2.08, 0.06, p.wood); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.02), 2.03, d / 2, 0.05, 0.05, d, p.wood, { under: true }); for (const z of [0.04, d - 0.04]) m.box(0, 2.03, z, w, 0.05, 0.05, p.wood, { under: true });
    m.quad([-w / 2, 0.35, 0.05], [w / 2, 0.35, 0.05], [w / 2, 1.25, 0.05], [-w / 2, 1.25, 0.05], { ...p.cloth, pat: Pat.Quilt }); m.box(0, 1.25, 0.05, w, 0.06, 0.06, p.wood);
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const x = s * (w / 2 - 0.02), a = 0.08 + k * 0.1, e = (k % 2 ? 1 : -1) * 0.025; m.quad([x - e, 0.4, a], [x + e, 0.4, a + 0.1], [x + e, 2.03, a + 0.1], [x - e, 2.03, a], p.curtain); m.quad([x + e, 0.4, a + 0.1], [x - e, 0.4, a], [x - e, 2.03, a], [x + e, 2.03, a + 0.1], p.curtain); }
    m.box(0, 0.12, d / 2 + 0.03, w - 0.06, 0.2, d - 0.12, p.wood, { under: true }); mattress(m, w - 0.08, d, 0.3, cover, fold);
  } };
  if (p.bed === 4) return { ...base, h: 0.95, draw: m => {
    // a low platform wider than the mattress, a light under it, a plain board behind
    m.box(0, 0, d / 2, w - 0.3, 0.12, d - 0.3, BLACK, { skip: "t" }); m.box(0, 0.12, d / 2 + 0.01, w + 0.02, 0.1, d - 0.02, p.wood, { under: true }); m.box(0, 0.11, d - 0.03, w - 0.1, 0.008, 0.02, LIT); m.box(0, 0.22, 0.04, w + 0.02, 0.72, 0.06, p.wood); mattress(m, w - 0.16, d - 0.08, 0.22, cover, fold);
  } };
  return null;
}
/** two iron beds one over the other, a blanket hung from the top one, boxes under */
export function bunk(k: number): Item {
  const w = 0.92, d = 2.04, c = [W("#5f7f9a"), W("#a8553f"), W("#7f8a55"), W("#8a7a9a"), W("#c9a24a")], iron = P(["#5d6468", "#3f5a7a", "#6d7a5a"][k % 3]!, 0.4);
  return { w, d, h: 1.78, clear: 0.5, solid: [{ x: 0, z: d / 2, w, d, h: 1.5 }], spots: [{ kind: "bed", x: 0, z: 1.05, yaw: 0 }], draw: m => {
    for (const s of [-1, 1]) for (const z of [0.04, d - 0.04]) m.box(s * (w / 2 - 0.03), 0, z, 0.045, 1.78, 0.045, iron);
    for (const [y, q] of [[0.36, 0], [1.24, 1]] as const) { for (const s of [-1, 1]) m.box(s * (w / 2 - 0.03), y, d / 2, 0.035, 0.05, d, iron, { under: true }); for (const z of [0.04, d - 0.04]) { m.box(0, y, z, w, 0.05, 0.035, iron, { under: true }); m.box(0, y + 0.42, z, w, 0.03, 0.03, iron, { under: true }); } m.box(0, y + 0.03, d / 2, w - 0.1, 0.11, d - 0.12, W(q ? "#d9d3c4" : "#c9d0d3"), { under: true }); m.puff(0, y + 0.1, d / 2 + 0.3, w - 0.08, 0.1, d - 0.85, c[(k + q * 2) % 5]!, 0.2); m.puff(0, y + 0.13, 0.3, 0.6, 0.12, 0.36, WHITE, 0.5); }
    for (let i = 1; i < 5; i++) m.box(w / 2 + 0.005, 0.2 + i * 0.27, d - 0.28, 0.03, 0.025, 0.36, iron, { under: true });
    const x = -w / 2 - 0.012; m.quad([x, 0.55, 0.5], [x, 0.55, 1.5], [x, 1.27, 1.5], [x, 1.27, 0.5], c[(k + 1) % 5]!); m.quad([x + 0.004, 0.55, 1.5], [x + 0.004, 0.55, 0.5], [x + 0.004, 1.27, 0.5], [x + 0.004, 1.27, 1.5], c[(k + 1) % 5]!);
    m.box(0.05, 0, 0.6, 0.6, 0.2, 0.42, W("#3f4a5a")); m.box(-0.05, 0, 1.3, 0.5, 0.24, 0.4, P("#b98f5e", 0.05)); for (const s of [-0.05, 0.06]) m.soft(s + 0.2, 0, d - 0.18, 0.09, 0.07, 0.24, BLACK, 0.03);
  } };
}
/** a wardrobe of the home's own make, or null */
export function robeOf(p: Palette, w: number): Item | null {
  const base = { w, d: 0.6, h: 2.25, clear: 0.6 }, n = Math.max(2, Math.round(w / 0.55)), at = (k: number): number => (k - (n - 1) / 2) * w / n;
  if (p.robe === 1) return { ...base, draw: m => {
    // panelled doors under a cornice, on a plinth
    m.box(0, 0, 0.29, w - 0.04, 0.1, 0.54, p.dark); m.box(0, 0.1, 0.28, w, 2.03, 0.56, p.wood); m.box(0, 2.13, 0.3, w + 0.06, 0.12, 0.62, p.wood, { under: true });
    for (let k = 0; k < n; k++) { for (const [y, h] of [[0.2, 0.7], [0.98, 1.05]] as const) { m.box(at(k), y, 0.566, w / n - 0.12, h, 0.014, p.wood); m.quad([at(k) - w / n / 2 + 0.1, y + 0.05, 0.575], [at(k) + w / n / 2 - 0.1, y + 0.05, 0.575], [at(k) + w / n / 2 - 0.1, y + h - 0.05, 0.575], [at(k) - w / n / 2 + 0.1, y + h - 0.05, 0.575], p.dark); } m.ball(at(k) + (k % 2 ? -1 : 1) * (w / n / 2 - 0.04), 0.96, 0.58, 0.018, GOLD, 5); }
  } };
  if (p.robe === 2) return { ...base, h: 2.1, draw: m => {
    // sliding doors, one of them all mirror
    const e = Math.max(2, Math.round(w / 0.95)); m.box(0, 0, 0.29, w, 2.1, 0.58, p.white); for (let k = 0; k < e; k++) { const x = (k - (e - 1) / 2) * w / e, z = k % 2 ? 0.595 : 0.583; m.box(x, 0.05, z - 0.01, w / e, 2.0, 0.02, k % 2 ? MIRROR : p.wood); for (const s of [-1, 1]) m.box(x + s * (w / e / 2 - 0.012), 0.05, z + 0.003, 0.024, 2.0, 0.008, p.trim); }
  } };
  if (p.robe === 3) return { ...base, h: 2.35, draw: m => {
    // carved and painted: gilt lines, a crown over the middle, an oval glass
    const c = p.white; m.box(0, 0, 0.28, w, 2.14, 0.56, c); m.box(0, 2.14, 0.3, w + 0.05, 0.06, 0.6, p.trim, { under: true }); m.puff(0, 2.12, 0.3, w * 0.5, 0.22, 0.1, p.trim, 0.7);
    for (let k = 0; k < n; k++) { const x = at(k), a = w / n / 2 - 0.05; for (const [x0, y0, x1, y1] of [[-a, 0.16, a, 0.17], [-a, 2.03, a, 2.04], [-a, 0.16, -a + 0.012, 2.04], [a - 0.012, 0.16, a, 2.04]] as const) m.quad([x + x0, y0, 0.563], [x + x1, y0, 0.563], [x + x1, y1, 0.563], [x + x0, y1, 0.563], p.trim); m.ball(x + (k % 2 ? -1 : 1) * a, 1.05, 0.57, 0.02, p.trim, 5); if (k === n >> 1) wheel(m, x, 1.3, 0.565, 0, a * 0.75, 14, MIRROR); }
  } };
  return null;
}
/** a metal locker or two, a suitcase on top */
export const locker = (n: number, c: string): Item => ({ w: n * 0.42, d: 0.48, h: 1.85, clear: 0.5, draw: m => { m.box(0, 0, 0.23, n * 0.42, 1.8, 0.45, P(c, 0.4)); for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * 0.42; for (const [a, b] of [[0.06, 1.74]] as const) m.quad([x - 0.21, a, 0.458], [x - 0.2, a, 0.458], [x - 0.2, b, 0.458], [x - 0.21, b, 0.458], BLACK); for (const y of [1.45, 1.5, 1.55]) m.box(x, y, 0.458, 0.2, 0.012, 0.004, BLACK); m.box(x + 0.13, 0.95, 0.465, 0.03, 0.09, 0.02, CHROME); } } });

// ---- kitchens, bathrooms ----------------------------------------------------------------------------------------

/** a run of kitchen units of the home's own make, or null */
export function kitchenOf(p: Palette, w: number): Item | null {
  const f = p.face, sink = -w * 0.2, base = { w, d: 0.62, clear: 0.7, spots: [{ kind: "work" as const, x: sink, z: 1.0, yaw: Math.PI }] };
  const splash = (m: Mesher, y1: number): void => m.quad([-w / 2, 0.9, 0.005], [w / 2, 0.9, 0.005], [w / 2, y1, 0.005], [-w / 2, y1, 0.005], p.splash);
  const basin = (m: Mesher, c: Mat): void => { m.box(sink, 0.885, 0.32, 0.6, 0.02, 0.42, c); m.quad([sink - 0.26, 0.9065, 0.49], [sink + 0.26, 0.9065, 0.49], [sink + 0.26, 0.9065, 0.15], [sink - 0.26, 0.9065, 0.15], P("#5d6265", 0.8)); m.bar([sink, 0.9, 0.08], [sink, 1.2, 0.08], 0.025, p.trim); m.bar([sink, 1.2, 0.08], [sink, 1.17, 0.26], 0.022, p.trim); };
  const hobAt = w > 2.2 ? w * 0.2 : null, hob = (m: Mesher): void => { if (hobAt === null) return; m.box(hobAt, 0.9, 0.31, 0.6, 0.008, 0.5, BLACK); for (const a of [-0.14, 0.14]) for (const b of [0.2, 0.42]) wheelFlat(m, hobAt + a, 0.91, b, 0.075); m.cyl(hobAt + 0.14, 0.912, 0.42, 0.1, 0.1, 0.12, 10, STEEL); m.box(hobAt, 0.17, 0.602, 0.56, 0.54, 0.012, BLACK); m.box(hobAt, 0.66, 0.62, 0.46, 0.02, 0.025, CHROME); };
  if (p.kit === 0) return { ...base, h: 2.25, solid: [{ x: 0, z: 0.31, w, d: 0.62, h: 0.92 }, { x: 0, z: 0.17, w, d: 0.34, y0: 1.5, h: 0.75, high: true }], draw: m => {
    // plain fronts without a handle, a line of light under the cupboards, a slab for a worktop
    m.box(0, 0, 0.29, w, 0.1, 0.5, BLACK); m.box(0, 0.1, 0.3, w, 0.74, 0.58, f); m.box(0, 0.84, 0.31, w + 0.01, 0.06, 0.63, p.stone); m.box(0, 0.8, 0.592, w, 0.02, 0.006, BLACK); const n = Math.max(2, Math.round(w / 0.62)); for (let k = 1; k < n; k++) m.box(-w / 2 + k * w / n, 0.1, 0.592, 0.006, 0.7, 0.004, BLACK);
    splash(m, 1.5); basin(m, BLACK); hob(m); m.box(0, 1.5, 0.17, w, 0.75, 0.34, p.wood, { under: true }); const u = Math.max(2, Math.round(w / 0.8)); for (let k = 1; k < u; k++) m.box(-w / 2 + k * w / u, 1.5, 0.342, 0.006, 0.75, 0.004, BLACK); m.quad([-w / 2 + 0.04, 1.496, 0.3], [-w / 2 + 0.04, 1.496, 0.26], [w / 2 - 0.04, 1.496, 0.26], [w / 2 - 0.04, 1.496, 0.3], LIT);
    m.box(w / 2 - 0.2, 0.9, 0.2, 0.22, 0.3, 0.26, BLACK); m.box(w / 2 - 0.2, 0.97, 0.335, 0.12, 0.05, 0.01, CHROME); m.cyl(-w / 2 + 0.16, 0.9, 0.2, 0.06, 0.1, 0.07, 10, CERAMIC, false); for (const [x, c] of [[-0.03, 1], [0.04, 4], [0, 3]] as const) m.ball(-w / 2 + 0.16 + x, 0.98, 0.2 + x, 0.038, BRIGHT[c]!, 6);
  } };
  if (p.kit === 2) return { ...base, h: 2.0, solid: [{ x: 0, z: 0.31, w, d: 0.62, h: 0.92 }, { x: 0, z: 0.12, w: w * 0.9, d: 0.24, y0: 1.42, h: 0.6, high: true }], draw: m => {
    // shaker doors, a timber top, open shelves of crockery over it
    m.box(0, 0, 0.29, w, 0.1, 0.52, p.dark); m.box(0, 0.1, 0.3, w, 0.76, 0.58, f); m.box(0, 0.86, 0.31, w + 0.01, 0.04, 0.63, p.wood); const n = Math.max(2, Math.round(w / 0.6)); for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * w / n, a = w / n / 2 - 0.02; for (const [x0, y0, X, H] of [[0, 0.13, 2 * a, 0.07], [0, 0.77, 2 * a, 0.07], [-a + 0.035, 0.13, 0.07, 0.71], [a - 0.035, 0.13, 0.07, 0.71]] as const) m.box(x + x0, y0, 0.595, X, H, 0.014, f); m.ball(x + (k % 2 ? -1 : 1) * (a - 0.035), 0.72, 0.612, 0.016, p.trim, 5); }
    splash(m, 1.36); basin(m, CERAMIC); hob(m); for (const [y, s] of [[1.42, 0], [1.76, 1]] as const) { m.box(0, y, 0.12, w * 0.9, 0.035, 0.24, p.wood, { under: true }); for (const e of [-1, 1]) m.box(e * w * 0.38, y - 0.14, 0.06, 0.025, 0.14, 0.12, p.trim); const c = Math.floor(w * 0.9 / (m.lite ? 0.36 : 0.25)); for (let k = 0; k < c; k++) { const x = -w * 0.42 + (k + 0.5) * w * 0.84 / c, t = (k * 3 + s * 2) % 5; if (t === 0) m.cyl(x, y + 0.035, 0.12, 0.05, 0.05, 0.16, 8, GLASSY); else if (t === 1) for (let q = 0; q < 3; q++) m.cyl(x, y + 0.035 + q * 0.022, 0.12, 0.06, 0.075, 0.02, 9, q % 2 ? CERAMIC : p.cloth2); else if (t === 2) m.cyl(x, y + 0.035, 0.12, 0.04, 0.055, 0.09, 8, p.pillow); else if (t === 3) m.cyl(x, y + 0.035, 0.12, 0.05, 0.06, 0.11, 8, CERAMIC); else { m.cyl(x, y + 0.035, 0.12, 0.045, 0.06, 0.08, 8, CLAY, false); m.ball(x, y + 0.17, 0.12, 0.075, LEAF, 5, 0.8); } } }
    m.box(w * 0.42, 0.9, 0.06, 0.26, 0.34, 0.02, p.wood); m.cyl(w * 0.36, 0.9, 0.2, 0.05, 0.055, 0.14, 9, CERAMIC, false); for (const a of [-0.02, 0.02]) m.bar([w * 0.36 + a, 0.95, 0.2], [w * 0.36 + a * 2.4, 1.2, 0.2], 0.012, p.wood);
  } };
  if (p.kit === 3) return { ...base, h: 1.95, solid: [{ x: 0, z: 0.31, w, d: 0.62, h: 0.92 }, { x: sink, z: 0.15, w: Math.min(1.2, w * 0.6), d: 0.3, y0: 1.45, h: 0.5, high: true }], draw: m => {
    // what there was room for: a steel sink on a cupboard, a cooker of its own with its gas bottle, a rack of pans
    const a = w > 1.9 ? w * 0.18 : w / 2, W1 = a + w / 2, x = (a - w / 2) / 2, st = P("#b9bec1", 0.7); m.box(x, 0, 0.3, W1, 0.86, 0.58, f); m.box(x, 0.86, 0.31, W1, 0.04, 0.62, st); const n = Math.max(1, Math.round(W1 / 0.5)); for (let k = 0; k < n; k++) { const q = x + (k - (n - 1) / 2) * W1 / n; m.quad([q - W1 / n / 2 + 0.006, 0.05, 0.592], [q - W1 / n / 2 + 0.014, 0.05, 0.592], [q - W1 / n / 2 + 0.014, 0.84, 0.592], [q - W1 / n / 2 + 0.006, 0.84, 0.592], BLACK); m.box(q, 0.72, 0.597, 0.1, 0.02, 0.014, STEEL); } splash(m, 1.35); basin(m, st);
    if (w > 1.9) { const g = a + 0.36; m.box(g, 0, 0.31, 0.58, 0.88, 0.58, WHITE); m.box(g, 0.88, 0.31, 0.56, 0.015, 0.54, BLACK); for (const i of [-0.14, 0.14]) for (const j of [0.18, 0.43]) wheelFlat(m, g + i, 0.9, j, 0.07); m.cyl(g - 0.14, 0.9, 0.42, 0.13, 0.14, 0.14, 12, STEEL); m.cyl(g - 0.14, 1.04, 0.42, 0.14, 0.02, 0.03, 12, STEEL); m.box(g, 0.2, 0.604, 0.46, 0.4, 0.01, BLACK); for (let k = 0; k < 4; k++) m.cyl(g - 0.18 + k * 0.12, 0.76, 0.6, 0.02, 0.02, 0.03, 6, BLACK); if (g + 0.29 + 0.34 < w / 2 + 0.02) { const X = g + 0.29 + 0.17; m.cyl(X, 0, 0.25, 0.14, 0.14, 0.42, 12, P("#3f7fb0", 0.3)); m.cyl(X, 0.42, 0.25, 0.14, 0.05, 0.08, 12, P("#3f7fb0", 0.3)); m.cyl(X, 0.5, 0.25, 0.03, 0.03, 0.08, 6, GOLD); } }
    const c = Math.min(1.2, w * 0.6); m.box(sink, 1.45, 0.15, c, 0.5, 0.3, f, { under: true }); m.box(sink, 1.46, 0.303, 0.008, 0.48, 0.004, BLACK); for (const [q, z] of [[0.34, 0.06], [0.52, 0.06]] as const) if (sink + c / 2 + q < w / 2) { m.bar([sink + c / 2 + q, 1.6, 0.02], [sink + c / 2 + q, 1.38, z], 0.02, BLACK); m.at(sink + c / 2 + q, 1.24, z - 0.02, 0, () => wheel(m, 0, 0, 0, 0, 0.12, 12, STEEL)); }
  } };
  return null;
}
/** a ring lying flat, a cooker's */
function wheelFlat(m: Mesher, x: number, y: number, z: number, r: number): void { m.cyl(x, y, z, r, r, 0.01, 9, STEEL); }

/** a washstand of the home's own make, or null */
export function basinOf(p: Palette, w: number): Item | null {
  const base = { w, d: 0.5, h: 2, clear: 0.6, spots: [{ kind: "tap" as const, x: 0, z: 0.85, yaw: Math.PI }] }, tap = (m: Mesher, x: number, y: number): void => { m.bar([x, y, 0.06], [x, y + 0.16, 0.06], 0.022, p.trim); m.bar([x, y + 0.16, 0.06], [x, y + 0.14, 0.19], 0.018, p.trim); };
  if (p.vanity === 1) return { ...base, solid: [{ x: 0, z: 0.24, w, d: 0.48, h: 0.86 }], draw: m => { m.box(0, 0.5, 0.24, w, 0.26, 0.46, p.wood, { under: true }); m.box(0, 0.63, 0.472, w - 0.02, 0.008, 0.004, BLACK); m.box(0, 0.76, 0.24, w, 0.03, 0.48, p.stone); m.cyl(0, 0.79, 0.26, 0.14, 0.19, 0.12, 14, CERAMIC, false); m.disc(0, 0.9, 0.26, 0, 3, CERAMIC); m.quad([-0.13, 0.89, 0.39], [0.13, 0.89, 0.39], [0.13, 0.89, 0.13], [-0.13, 0.89, 0.13], P("#dfe6e8", 0.9)); tap(m, 0, 0.88); const R = Math.min(0.4, w * 0.44); wheel(m, 0, 1.52, 0.012, 0, R, 20, MIRROR); wheel(m, 0, 1.52, 0.014, R, R + 0.018, 20, p.trim); m.box(0, 0.3, 0.22, w * 0.8, 0.025, 0.36, p.wood, { under: true }); for (let k = 0; k < 3; k++) m.roll(-w * 0.2 + k * 0.14, 0.385, 0.08, 0.36, 0.06, k % 2 ? p.pillow : WHITE, 8); m.cyl(w * 0.36, 0.79, 0.12, 0.028, 0.026, 0.15, 8, p.pillow); } };
  if (p.vanity === 2) return { ...base, w: Math.min(w, 0.6), solid: [{ x: 0, z: 0.23, w: Math.min(w, 0.6), d: 0.46, h: 0.86 }], draw: m => { const X = Math.min(w, 0.6) - 0.02; m.cyl(0, 0, 0.2, 0.11, 0.08, 0.72, 10, CERAMIC, false); m.box(0, 0.7, 0.23, X, 0.14, 0.46, CERAMIC, { under: true }); m.quad([-X / 2 + 0.06, 0.8405, 0.41], [X / 2 - 0.06, 0.8405, 0.41], [X / 2 - 0.06, 0.8405, 0.14], [-X / 2 + 0.06, 0.8405, 0.14], P("#dfe6e8", 0.9)); for (const s of [-0.1, 0.1]) tap(m, s, 0.84); m.box(0, 1.2, 0.05, X * 0.9, 0.55, 0.1, WHITE, { under: true }); m.quad([-X * 0.42, 1.22, 0.102], [X * 0.42, 1.22, 0.102], [X * 0.42, 1.73, 0.102], [-X * 0.42, 1.73, 0.102], MIRROR); m.box(0, 1.8, 0.04, X * 0.6, 0.06, 0.06, LIT); m.cyl(X * 0.35, 0.84, 0.1, 0.026, 0.03, 0.09, 7, p.pillow); } };
  if (p.vanity === 3) return { ...base, solid: [{ x: 0, z: 0.25, w, d: 0.5, h: 0.88 }], draw: m => { m.box(0, 0.62, 0.25, w, 0.24, 0.5, p.stone, { under: true }); m.box(0, 0.1, 0.22, w - 0.1, 0.52, 0.4, p.dark, { skip: "t" }); m.quad([-w * 0.32, 0.8605, 0.42], [w * 0.32, 0.8605, 0.42], [w * 0.32, 0.8605, 0.14], [-w * 0.32, 0.8605, 0.14], P("#8d938f", 0.9)); tap(m, 0, 0.86); m.box(0, 1.08, 0.02, w * 0.94 + 0.05, 0.95, 0.02, LIT); m.box(0, 1.105, 0.03, w * 0.94, 0.9, 0.025, p.trim); m.quad([-w * 0.45, 1.12, 0.044], [w * 0.45, 1.12, 0.044], [w * 0.45, 1.99, 0.044], [-w * 0.45, 1.99, 0.044], MIRROR); m.cyl(w * 0.4, 0.86, 0.14, 0.03, 0.045, 0.1, 9, p.trim, false); m.ball(w * 0.4, 1.0, 0.14, 0.065, LEAF, 6); m.cyl(-w * 0.4, 0.86, 0.13, 0.03, 0.03, 0.12, 8, p.trim); } };
  return null;
}

/** a block to stand round in the middle of a kitchen, stools along one side */
export const island = (p: Palette, w = 1.6): Item => ({ w: w + 0.1, d: 1.3, h: 0.95, solid: [{ x: 0, z: 0.42, w, d: 0.84, h: 0.95 }], clear: 0.5, spots: [{ kind: "work", x: 0, z: -0.45, yaw: 0 }, { kind: "table", x: 0, z: 1.1, yaw: Math.PI }], draw: m => { m.box(0, 0, 0.36, w - 0.1, 0.1, 0.6, BLACK, { skip: "t" }); m.box(0, 0.1, 0.38, w - 0.04, 0.78, 0.68, p.face); m.box(0, 0.88, 0.42, w, 0.05, 0.84, p.stone, { under: true }); const n = Math.max(2, Math.floor(w / 0.6)); for (let k = 0; k < n; k++) I.stool(m, (k - (n - 1) / 2) * w / n, 1.08, p); for (let k = 1; k < n; k++) m.box(-w / 2 + k * w / n, 0.12, 0.036, 0.006, 0.74, 0.006, BLACK); m.cyl(-w * 0.2, 0.93, 0.4, 0.1, 0.16, 0.08, 12, p.wood, false); for (const [x, z, c] of [[-0.04, 0, 1], [0.04, 0.03, 4], [0, -0.05, 3]] as const) m.ball(-w * 0.2 + x, 0.98, 0.4 + z, 0.042, BRIGHT[c]!, 6); m.box(w * 0.2, 0.93, 0.4, 0.34, 0.02, 0.22, p.wood); } });

// ---- children, plants, a man on his own ---------------------------------------------------------------------------

/** a corner of toys: a box spilling over, blocks, a ball, a bear */
export const toys = (k = 0): Item => ({ w: 1.3, d: 0.95, h: 0.6, solid: [{ x: -0.32, z: 0.24, w: 0.6, d: 0.42, h: 0.4 }], draw: m => {
  m.box(-0.32, 0, 0.24, 0.6, 0.34, 0.4, BRIGHT[(k + 1) % 6]!, { skip: "t" }); m.box(-0.32, 0.2, 0.24, 0.56, 0.02, 0.36, BRIGHT[(k + 2) % 6]!); m.ball(-0.45, 0.33, 0.24, 0.11, BRIGHT[k % 6]!, 8); m.box(-0.2, 0.3, 0.26, 0.16, 0.14, 0.12, BRIGHT[(k + 3) % 6]!);
  for (let i = 0; i < 5; i++) m.at(0.12 + (i % 3) * 0.15, i > 2 ? 0.12 : 0, 0.55 + (i > 2 ? 0.02 : (i % 2) * 0.06), i * 0.5, () => m.box(0, 0, 0, 0.12, 0.12, 0.12, BRIGHT[(i + k) % 6]!)); m.ball(-0.3, 0.12, 0.72, 0.12, BRIGHT[(k + 4) % 6]!, 10);
  // (the bear)
  const b = W(k % 2 ? "#b98a58" : "#d9c4a4"); m.puff(0.45, 0, 0.2, 0.26, 0.28, 0.22, b, 0.8); m.ball(0.45, 0.36, 0.21, 0.1, b, 8); for (const s of [-1, 1]) { m.ball(0.45 + s * 0.08, 0.45, 0.2, 0.035, b, 5); m.puff(0.45 + s * 0.12, 0, 0.36, 0.1, 0.1, 0.2, b, 0.8); }
} });
/** a tent of cloth to play in */
export const tent = (k: number): Item => ({ w: 1.1, d: 1.1, h: 1.45, draw: m => { const c = W(["#e3cfa6", "#c9dce0", "#e0b7a4"][k % 3]!), a = 0.5, t = [0, 1.32, 0.55]; for (const [x0, z0, x1, z1] of [[-a, 1.05, -0.16, 1.05], [0.16, 1.05, a, 1.05], [a, 1.05, a, 0.05], [a, 0.05, -a, 0.05], [-a, 0.05, -a, 1.05]] as const) { m.quad([x0, 0, z0], [x1, 0, z1], t, t, c); m.quad([x1, 0, z1], [x0, 0, z0], t, t, c); } for (const x of [-1, 1]) for (const z of [0.05, 1.05]) m.bar([x * a, 0, z], [-x * 0.06, 1.45, 0.55 - (z - 0.55) * 0.12], 0.025, P("#b98f5c", 0.2)); m.puff(0, 0.01, 0.62, 0.7, 0.12, 0.6, BRIGHT[(k + 2) % 6]!, 0.5); } });
/** a cot */
export const cot = (p: Palette): Item => ({ w: 1.25, d: 0.68, h: 0.95, clear: 0.4, draw: m => { for (const x of [-1, 1]) for (const z of [0.03, 0.65]) m.box(x * 0.6, 0, z, 0.05, 0.95, 0.05, p.white); for (const z of [0.03, 0.65]) { m.box(0, 0.88, z, 1.2, 0.045, 0.035, p.white, { under: true }); m.box(0, 0.32, z, 1.2, 0.045, 0.035, p.white, { under: true }); for (let k = 1; k < (m.lite ? 6 : 12); k++) m.box(-0.6 + k * 1.2 / (m.lite ? 6 : 12), 0.36, z, 0.02, 0.52, 0.02, p.white, { skip: "tu" }); } for (const x of [-1, 1]) m.box(x * 0.6, 0.32, 0.34, 0.03, 0.6, 0.6, p.white); m.soft(0, 0.36, 0.34, 1.14, 0.12, 0.58, WHITE, 0.04); m.puff(0.2, 0.44, 0.34, 0.66, 0.1, 0.52, BRIGHT[2]!, 0.3); m.puff(-0.4, 0.46, 0.34, 0.28, 0.1, 0.36, WHITE, 0.5); } });
/** a little table, its two stools, paper and crayons */
export const playTable = (k: number): Item => ({ w: 1.0, d: 1.0, h: 0.5, solid: [{ x: 0, z: 0.5, w: 0.6, d: 0.6, h: 0.46 }], draw: m => { m.box(0, 0.42, 0.5, 0.62, 0.04, 0.62, BRIGHT[(k + 1) % 6]!, { under: true }); for (const x of [-1, 1]) for (const z of [-1, 1]) m.box(x * 0.26, 0, 0.5 + z * 0.26, 0.05, 0.42, 0.05, WHITE, { skip: "t" }); for (const [x, z, c] of [[-0.42, 0.3, 2], [0.42, 0.75, 0]] as const) { m.cyl(x, 0, z, 0.13, 0.12, 0.25, 9, BRIGHT[(c + k) % 6]!, false); m.cyl(x, 0.25, z, 0.14, 0.14, 0.03, 10, BRIGHT[(c + k + 3) % 6]!); } m.box(-0.1, 0.461, 0.48, 0.24, 0.004, 0.17, PAPER); m.box(0.14, 0.461, 0.62, 0.2, 0.004, 0.26, PAPER); for (let q = 0; q < 4; q++) m.at(0.16, 0.462, 0.4 + q * 0.03, 0.4 + q * 0.5, () => m.box(0, 0, 0, 0.09, 0.01, 0.01, BRIGHT[q]!)); } });
/** plants on a stepped stand, no two the same */
export const plantStand = (p: Palette): Item => ({ w: 0.95, d: 0.5, h: 1.25, solid: [{ x: 0, z: 0.25, w: 0.95, d: 0.5, h: 0.8 }], draw: m => {
  for (const [y, z, d] of [[0.28, 0.36, 0.26], [0.62, 0.14, 0.26]] as const) { m.box(0, y, z, 0.92, 0.03, d, p.wood, { under: true }); for (const s of [-1, 1]) m.box(s * 0.43, 0, z, 0.03, y, d - 0.04, p.wood, { skip: "t" }); }
  for (let k = 0; k < 5; k++) { const up = k > 2, x = up ? (k - 3.5) * 0.46 : (k - 1) * 0.31, y = up ? 0.65 : 0.31, z = up ? 0.14 : 0.36, h = up ? 0.42 : 0.22 + (k % 2) * 0.1; m.cyl(x, y, z, 0.055, 0.08, 0.13, 9, [CLAY, CERAMIC, p.pillow][k % 3]!, false); m.cyl(x, y + 0.115, z, 0.072, 0.072, 0.004, 8, EARTH); leaves(m, x, y + 0.12, z, h, m.lite ? 5 : 8, k); }
} });
/** broad leaves springing from a pot (`spread`: how far out, of their own height's worth) */
export function leaves(m: Mesher, x: number, y: number, z: number, h: number, n: number, k: number, spread = 1): void {
  for (let q = 0; q < n; q++) { const a = q * 2.4 + k, c = Math.cos(a), s = Math.sin(a), L = spread * h * (0.5 + 0.35 * (q % 3) / 2), t = h * (0.55 + 0.45 * ((q * 5) % n) / n), wd = h * 0.16, A = [x, y, z], M = [x + c * L * 0.5, y + t * 0.75, z + s * L * 0.5], E = [x + c * L, y + t * 0.85, z + s * L], l = [M[0]! - s * wd, M[1]! + 0.01, M[2]! + c * wd], r = [M[0]! + s * wd, M[1]! + 0.01, M[2]! - c * wd], g = (q + k) % 3 ? LEAF : LEAF2; m.quad(A, r, E, l, g); m.quad(A, l, E, r, g); }
}
/** a big plant in a basket: broad leaves up a stem, or tall blades; `k`: which */
export function broad(k: number, h = 1.5): Item {
  return { w: 0.6, d: 0.6, h, solid: [{ x: 0, z: 0.3, w: 0.34, d: 0.34, h: 0.5 }], draw: m => {
    m.cyl(0, 0, 0.3, 0.15, 0.19, 0.32, 12, [W("#c9a873"), CERAMIC, P("#3a3c3e", 0.3), CLAY][k % 4]!, false); m.cyl(0, 0.3, 0.3, 0.175, 0.175, 0.005, 10, EARTH);
    if (k % 3 === 1) { const n = m.lite ? 6 : 11; for (let q = 0; q < n; q++) { const a = q * 2.4, c = Math.cos(a), s = Math.sin(a), r0 = 0.03 + (q % 3) * 0.03, H = (h - 0.32) * (0.55 + 0.45 * ((q * 7) % n) / n), b = [c * r0, 0.3, 0.3 + s * r0], t = [c * (r0 + 0.12), 0.3 + H, 0.3 + s * (r0 + 0.12)], e = [-s * 0.035, 0, c * 0.035], M = [(b[0]! + t[0]!) / 2, 0.3 + H * 0.5, (b[2]! + t[2]!) / 2]; m.quad(b, [M[0]! + e[0]!, M[1]!, M[2]! + e[2]!], t, [M[0]! - e[0]!, M[1]!, M[2]! - e[2]!], q % 2 ? LEAF : LEAF2); m.quad(b, [M[0]! - e[0]!, M[1]!, M[2]! - e[2]!], t, [M[0]! + e[0]!, M[1]!, M[2]! + e[2]!], q % 2 ? LEAF : LEAF2); } }
    else { m.bar([0, 0.3, 0.3], [0.04, h * 0.75, 0.28], 0.025, P("#6b5138", 0.1)); for (let j = 0; j < 3; j++) leaves(m, 0.02 + j * 0.01, 0.35 + j * (h - 0.75) / 2, 0.295, 0.42 + (j % 2) * 0.06, m.lite ? 4 : 6, j * 2 + k, 0.72); }
  } };
}
/** weights on a stand, a mat rolled up */
export const weights = (): Item => ({ w: 1.2, d: 0.55, h: 0.8, draw: m => { for (const s of [-1, 1]) { m.bar([s * 0.45, 0, 0.08], [s * 0.45, 0.75, 0.22], 0.05, BLACK); m.bar([s * 0.45, 0, 0.5], [s * 0.45, 0.4, 0.2], 0.04, BLACK); } for (const [y, z] of [[0.35, 0.28], [0.68, 0.18]] as const) { m.box(0, y, z, 1.0, 0.03, 0.2, BLACK, { under: true }); for (let k = 0; k < 4; k++) { const x = -0.36 + k * 0.24, r = 0.05 + ((k + (y > 0.5 ? 1 : 0)) % 3) * 0.012; m.roll(x, y + 0.03 + r, z - 0.11, z - 0.04, r, STEEL, 8); m.roll(x, y + 0.03 + r, z + 0.04, z + 0.11, r, STEEL, 8); m.roll(x, y + 0.03 + r, z - 0.04, z + 0.04, 0.016, CHROME, 6); } } m.cyl(0.56, 0, 0.12, 0.07, 0.07, 0.62, 10, BRIGHT[2]!); } });
/** a racing seat at two screens */
export const gaming = (): Item => ({ w: 1.5, d: 1.45, h: 1.3, solid: [{ x: 0, z: 0.34, w: 1.5, d: 0.66, h: 0.75 }, { x: 0, z: 1.05, w: 0.5, d: 0.5, h: 0.9 }], spots: [{ kind: "desk", x: 0, z: 1.05, yaw: Math.PI }], draw: m => { m.box(0, 0.71, 0.34, 1.5, 0.035, 0.66, BLACK, { under: true }); for (const s of [-1, 1]) { m.box(s * 0.68, 0, 0.34, 0.05, 0.71, 0.56, BLACK, { skip: "t" }); m.at(s * 0.32, 0.78, 0.18, -s * 0.18, () => { m.box(0, 0, 0, 0.62, 0.37, 0.03, BLACK); I.picture(m, s > 0 ? PIC.screen : PIC.tv, 0, 0.015, 0.017, 0.59, 0.34, 0.4, 0.3); m.box(0, -0.04, -0.02, 0.06, 0.06, 0.04, BLACK); }); } m.box(0, 0.745, 0.5, 0.46, 0.02, 0.16, P("#3a1f5a", 0.3, 0.35)); m.box(0.56, 0, 0.3, 0.22, 0.46, 0.44, P("#26282b", 0.5)); m.box(0.448, 0.05, 0.3, 0.006, 0.36, 0.36, P("#3fb0e0", 0.3, 0.7)); m.box(0, 0.715, 0.672, 1.46, 0.012, 0.008, P("#c23bd0", 0, 0.8)); I.officeChair(m, 0, 1.05, Math.PI); m.at(0, 0, 1.05, Math.PI, () => { m.soft(0, 0.56, -0.18, 0.12, 0.6, 0.03, P("#c23b2c", 0.3), 0.01); m.soft(0, 1.1, -0.2, 0.3, 0.16, 0.08, BLACK, 0.04); }); } });
/** a pair of tall loudspeakers either side of a low case of records */
export const records = (p: Palette): Item => ({ w: 1.35, d: 0.4, h: 1.0, draw: m => { m.box(0, 0.08, 0.2, 0.78, 0.5, 0.38, p.wood, { skip: "f" }); m.box(0, 0.08, 0.36, 0.02, 0.5, 0.06, p.wood); m.quad([-0.36, 0.1, 0.33], [0.36, 0.1, 0.33], [0.36, 0.42, 0.33], [-0.36, 0.42, 0.33], pic(Layer.Books), [0, 0.1, 0.72, 0.1, 0.72, 0.42, 0, 0.42]); m.box(0, 0.58, 0.2, 0.44, 0.09, 0.34, BLACK); m.cyl(-0.04, 0.67, 0.2, 0.14, 0.14, 0.012, 16, P("#26282b", 0.7)); m.bar([0.16, 0.7, 0.08], [0.05, 0.69, 0.24], 0.012, CHROME); for (const s of [-1, 1]) { m.box(s * 0.55, 0, 0.18, 0.22, 0.95, 0.28, p.dark); wheel(m, s * 0.55, 0.7, 0.322, 0, 0.075, 12, BLACK, P("#33353a", 0.3)); wheel(m, s * 0.55, 0.46, 0.322, 0, 0.09, 12, BLACK, P("#33353a", 0.3)); } } });

// ---- the coffee hearth, a trunk ------------------------------------------------------------------------------------

/** the diwaniya's hearth: a stone box of coals, pots kept warm by it, the shelf of brass behind */
export const hearth = (p: Palette): Item => ({ w: 1.7, d: 0.62, h: 1.75, clear: 0.6, solid: [{ x: 0, z: 0.31, w: 1.7, d: 0.62, h: 1.0 }], lamp: [0, 0.75, 0.7, 0.35], draw: m => {
  const s = mat("#c9b18a", Layer.Stucco), d = mat("#a98a5f", Layer.Stucco); m.box(0, 0, 0.31, 1.7, 0.42, 0.6, s); m.box(0, 0.42, 0.33, 0.8, 0.02, 0.44, P("#2a211b", 0)); for (let k = 0; k < 7; k++) m.ball(-0.3 + k * 0.1, 0.44, 0.3 + (k % 3) * 0.06, 0.045, k % 2 ? P("#ff7a2a", 0, 0.9) : P("#3a2a22", 0), 5); m.box(0, 0.42, 0.06, 1.7, 1.3, 0.12, s); m.box(0, 1.72, 0.08, 1.78, 0.06, 0.18, d, { under: true });
  for (const x of [-0.55, 0, 0.55]) { m.box(x, 0.8, 0.122, 0.42, 0.72, 0.006, d); m.quad([x - 0.19, 0.83, 0.127], [x + 0.19, 0.83, 0.127], [x + 0.19, 1.49, 0.127], [x - 0.19, 1.49, 0.127], P("#5a3f28", 0.05)); m.box(x, 1.12, 0.17, 0.38, 0.025, 0.12, p.wood, { under: true }); I.dallah(m, x - 0.06, 1.145, 0.18); if (!m.lite) { m.cyl(x + 0.12, 1.145, 0.18, 0.02, 0.03, 0.045, 7, CERAMIC); m.cyl(x + 0.02, 0.83, 0.18, 0.06, 0.035, 0.1, 8, GOLD); } }
  for (const x of [-0.18, 0.02, 0.2]) I.dallah(m, x, 0.44, 0.46); m.cyl(-0.62, 0.42, 0.36, 0.17, 0.18, 0.02, 14, GOLD); for (let k = 0; k < 5; k++) m.cyl(-0.62 + Math.cos(k * 1.257) * 0.1, 0.44, 0.36 + Math.sin(k * 1.257) * 0.1, 0.02, 0.03, 0.042, 7, CERAMIC); I.mabkhara(m, 0.64, 0.42, 0.36);
} });
/** a bride's chest studded with brass */
export const chest = (p: Palette): Item => ({ w: 1.15, d: 0.52, h: 0.72, clear: 0.4, draw: m => { m.box(0, 0.1, 0.26, 1.1, 0.5, 0.48, p.wood); m.box(0, 0.6, 0.26, 1.14, 0.06, 0.52, p.dark); for (const s of [-1, 1]) m.box(s * 0.48, 0, 0.26, 0.1, 0.1, 0.44, p.dark); for (const y of [0.17, 0.35, 0.53]) for (let k = 0; k < (m.lite ? 7 : 15); k++) m.ball(-0.5 + k * 1.0 / (m.lite ? 6 : 14), y, 0.5, 0.014, GOLD, 4); for (const x of [-0.3, 0, 0.3]) m.box(x, 0.21, 0.503, 0.16, 0.1, 0.008, GOLD); m.box(0, 0.5, 0.505, 0.1, 0.14, 0.012, GOLD); m.puff(0, 0.65, 0.26, 0.9, 0.1, 0.42, pic(Layer.Sadu), 0.3); } });

// ---- on the walls: each drawn on the wall, its middle at x = 0 -----------------------------------------------------

/** one frame, a painting of blocks of the home's own colours, or a print */
export function canvas(m: Mesher, y: number, w: number, h: number, frame: Mat, c: readonly Mat[], k: number): void {
  m.box(0, y, 0.016, w, h, 0.032, frame, { under: true, skip: "b" }); const e = 0.02, a = w / 2 - e, y0 = y + e, y1 = y + h - e, z = 0.0335, q = (x0: number, v0: number, x1: number, v1: number, z1: number, t: Mat): void => m.quad([x0, v0, z1], [x1, v0, z1], [x1, v1, z1], [x0, v1, z1], t), C = (i: number): Mat => c[(i + k) % c.length]!;
  q(-a, y0, a, y1, z, PAPER);
  if (k % 4 === 0) { q(-a * 0.8, y0 + h * 0.12, a * 0.1, y0 + h * 0.6, z + 0.002, C(0)); q(-a * 0.2, y0 + h * 0.3, a * 0.8, y0 + h * 0.82, z + 0.004, C(1)); q(-a * 0.55, y0 + h * 0.5, a * 0.3, y0 + h * 0.7, z + 0.006, C(2)); }
  else if (k % 4 === 1) { wheel(m, 0, (y0 + y1) / 2 + h * 0.06, z + 0.002, 0, Math.min(a, h / 2) * 0.6, 14, C(1)); q(-a, y0, a, y0 + h * 0.32, z + 0.004, C(0)); q(-a, y0 + h * 0.32, a, y0 + h * 0.36, z + 0.005, C(2)); }
  else if (k % 4 === 2) for (let i = 0; i < 6; i++) q(-a + 2 * a * i / 6, y0, -a + 2 * a * (i + 0.86) / 6, y0 + (y1 - y0) * (0.35 + 0.6 * Math.abs(Math.sin(i * 2.1 + k))), z + 0.002, C(i));
  else { m.quad([-a, y0, z + 0.002], [a, y0, z + 0.002], [a, y0 + h * 0.4, z + 0.002], [-a, y0 + h * 0.25, z + 0.002], C(0)); m.quad([-a, y0 + h * 0.25, z + 0.003], [a, y0 + h * 0.4, z + 0.003], [a, y0 + h * 0.5, z + 0.003], [-a, y0 + h * 0.52, z + 0.003], C(1)); wheel(m, a * 0.35, y0 + h * 0.74, z + 0.003, 0, h * 0.09, 14, C(2)); }
}
/** a branch of a cane sun round a small glass */
export function sunburst(m: Mesher, y: number, r: number, c: Mat): void { const n = m.lite ? 10 : 16; for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, e = k % 2 ? 1 : 0.8; m.bar([Math.cos(a) * r * 0.42, y + Math.sin(a) * r * 0.42, 0.014], [Math.cos(a) * r * e, y + Math.sin(a) * r * e, 0.014], 0.013, c); } wheel(m, 0, y, 0.02, 0, r * 0.4, 16, MIRROR); wheel(m, 0, y, 0.022, r * 0.38, r * 0.46, 16, c); }
/** an oud hung by its neck */
export function oud(m: Mesher, y: number): void { const b = mat("#8a5a34", Layer.Wood, 0.5), f = mat("#c9a273", Layer.Wood, 0.4); m.puff(0, y, 0.09, 0.36, 0.5, 0.17, b, 0.95); wheelOval(m, 0, y + 0.24, 0.178, 0.165, 0.235, f); wheel(m, 0, y + 0.3, 0.182, 0, 0.04, 10, P("#2a1d14", 0)); m.box(0, y + 0.46, 0.13, 0.045, 0.34, 0.03, P("#2a1d14", 0.4)); m.bar([0, y + 0.8, 0.13], [0, y + 0.86, 0.02], 0.04, b); m.bar([0, y + 0.1, 0.186], [0, y + 0.8, 0.15], 0.008, P("#e6dcc0", 0.3)); }
function wheelOval(m: Mesher, x: number, y: number, z: number, a: number, b: number, c: Mat): void { const n = 16; for (let k = 0; k < n; k += 2) { const p = (q: number): number[] => { const t = q / n * Math.PI * 2; return [x + Math.cos(t) * a, y + Math.sin(t) * b, z]; }; m.quad([x, y, z], p(k), p(k + 1), p(k + 2), c); } }
/** two swords crossed on a board */
export function swords(m: Mesher, y: number): void { m.box(0, y - 0.24, 0.012, 0.62, 0.48, 0.024, mat("#5a2a22", Layer.Weave)); for (const s of [-1, 1]) { const q = [[-0.4, -0.2], [-0.1, -0.02], [0.2, 0.18], [0.4, 0.36]] as const; for (let k = 0; k < 3; k++) m.bar([s * q[k]![0], y + q[k]![1], 0.04 + (s > 0 ? 0.012 : 0)], [s * q[k + 1]![0], y + q[k + 1]![1], 0.04 + (s > 0 ? 0.012 : 0)], k ? 0.022 : 0.034, k ? CHROME : GOLD); } wheel(m, 0, y - 0.02, 0.06, 0, 0.07, 10, GOLD); }
/** clothes on a row of hooks */
export function hooks(m: Mesher, y: number, w: number, k: number): void { m.box(0, y, 0.014, w, 0.09, 0.022, P("#8a6a45", 0.1)); const c = ["#5f7f9a", "#e6e2d8", "#8a4a3a", "#4f5a48", "#c9a24a", "#3f4650"], n = Math.floor(w / 0.24); for (let q = 0; q < n; q++) { const x = -w / 2 + 0.12 + q * 0.24, h = 0.5 + ((q + k) % 3) * 0.14; m.bar([x, y + 0.02, 0.03], [x, y + 0.05, 0.08], 0.014, STEEL); if ((q + k) % 5 < 4) m.puff(x, y - h + 0.05, 0.075, 0.21, h, 0.09, W(c[(q * 5 + k) % 6]!), 0.35); } }
/** a shelf with things on it: books, a pot, a plant that hangs over */
export function shelf(m: Mesher, y: number, w: number, p: Palette, k: number): void { m.box(0, y, 0.12, w, 0.03, 0.22, p.wood, { under: true }); m.box(0, y + 0.03, 0.02, w, 0.02, 0.02, p.wood); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.12), y - 0.1, 0.06, 0.02, 0.1, 0.1, p.trim); const n = Math.floor((w - 0.1) / 0.2); for (let q = 0; q < n; q++) { const x = -w / 2 + 0.15 + q * 0.2, t = (q * 2 + k) % 5; if (t === 0) { m.cyl(x, y + 0.03, 0.12, 0.05, 0.065, 0.1, 8, CLAY, false); leaves(m, x, y + 0.12, 0.13, 0.2, 5, k); } else if (t < 3) for (let i = 0; i < 4; i++) m.box(x - 0.07 + i * 0.045, y + 0.03, 0.11, 0.038, 0.17 + ((i + q) % 3) * 0.025, 0.13, [p.pillow, p.cloth2, p.dark, PAPER][(i + q + k) % 4]!); else if (t === 3) m.cyl(x, y + 0.03, 0.12, 0.035, 0.055, 0.15, 9, p.trim, false); else m.box(x, y + 0.03, 0.08, 0.15, 0.19, 0.02, p.trim); } }
/** a carved screen of stars, a light behind it */
export function lattice(m: Mesher, y: number, w: number, h: number, c: Mat): void { m.quad([-w / 2, y, 0.008], [w / 2, y, 0.008], [w / 2, y + h, 0.008], [-w / 2, y + h, 0.008], P("#f0d9a8", 0, 0.45)); m.quad([-w / 2, y, 0.03], [w / 2, y, 0.03], [w / 2, y + h, 0.03], [-w / 2, y + h, 0.03], { ...c, layer: Layer.Screen }); for (const [x, Y, X, H] of [[0, y - 0.03, w + 0.08, 0.05], [0, y + h - 0.02, w + 0.08, 0.05], [-w / 2, y, 0.05, h], [w / 2, y, 0.05, h]] as const) m.box(x, Y, 0.022, X, H, 0.044, c, { under: true }); }

// ---- the gold shop, the tailor, more for every trade ----------------------------------------------------------------

/** a jeweller's window case: velvet steps under glass, lit; bangles, chains, a set on its bust */
export const goldCase = (p: Palette, w: number, k: number): Item => ({ w, d: 0.62, h: 1.18, clear: 0.7, solid: [{ x: 0, z: 0.31, w, d: 0.62, h: 1.18 }], spots: [{ kind: "browse", x: 0, z: 1.1, yaw: Math.PI }], lamp: [0, 1.15, 0.5, 0.3], draw: m => {
  const v = W(["#7a1f2b", "#1f2f4a", "#16342b", "#efe6d2"][k % 4]!), g = P("#e2b645", 0.95); m.box(0, 0, 0.31, w, 0.72, 0.6, p.wood); m.box(0, 0.05, 0.614, w - 0.1, 0.6, 0.008, p.dark); m.box(0, 0.72, 0.31, w, 0.03, 0.62, p.trim); m.quad([-w / 2 + 0.03, 0.76, 0.58], [w / 2 - 0.03, 0.76, 0.58], [w / 2 - 0.03, 1.02, 0.08], [-w / 2 + 0.03, 1.02, 0.08], v); m.box(0, 0.75, 0.05, w, 0.42, 0.03, p.wood); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.012), 0.75, 0.31, 0.02, 0.42, 0.6, p.trim); m.box(0, 1.15, 0.31, w, 0.03, 0.62, p.trim, { skip: "t" }); m.box(0, 1.135, 0.56, w - 0.1, 0.014, 0.02, LIT);
  const n = Math.floor((w - 0.16) / 0.15); for (let j = 0; j < 3; j++) for (let q = 0; q < n; q++) { const x = -w / 2 + 0.12 + q * 0.15, z = 0.5 - j * 0.15, y = 0.81 + (0.58 - z) * 0.52; if ((q + j * 2 + k) % 3 === 0) m.cyl(x, y, z, 0.034, 0.034, 0.022, 9, g, false); else if ((q + j) % 3 === 1) { m.puff(x, y - 0.01, z, 0.07, 0.09, 0.05, W("#efe6d2"), 0.6); m.bar([x - 0.03, y + 0.06, z + 0.024], [x, y + 0.01, z + 0.03], 0.01, g); m.bar([x + 0.03, y + 0.06, z + 0.024], [x, y + 0.01, z + 0.03], 0.01, g); } else m.box(x, y, z, 0.07, 0.012, 0.045, g); }
} });
/** necklaces and collars up a velvet wall, behind glass */
export const goldWall = (p: Palette, w: number, k: number): Item => ({ w, d: 0.34, h: 2.2, clear: 0.6, spots: [{ kind: "browse", x: 0, z: 0.95, yaw: Math.PI }], lamp: [0, 2.0, 0.6, 0.3], draw: m => {
  const v = W(["#7a1f2b", "#1f2f4a", "#16342b", "#efe6d2"][k % 4]!), g = P("#e2b645", 0.95), h2 = W(["#4a1119", "#131e30", "#0d211b", "#b9a27c"][k % 4]!); m.box(0, 0, 0.17, w, 0.6, 0.34, p.wood); m.box(0, 0.6, 0.02, w, 1.5, 0.04, v); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.03), 0.6, 0.16, 0.06, 1.55, 0.3, p.wood); m.box(0, 2.08, 0.17, w, 0.12, 0.34, p.wood, { under: true }); m.box(0, 2.07, 0.27, w - 0.14, 0.012, 0.03, LIT);
  const n = Math.max(2, Math.floor((w - 0.15) / 0.3)); for (let j = 0; j < 3; j++) for (let q = 0; q < n; q++) { const x = (q - (n - 1) / 2) * (w - 0.15) / n, y = 0.72 + j * 0.45; m.puff(x, y, 0.09, 0.23, 0.36, 0.1, h2, 0.35); const r = 0.07 + ((q + j) % 3) * 0.012, wide = (q + j) % 2 ? 0.016 : 0.034, D = (a: number, e: number): [number, number, number] => [x + Math.cos(a) * (r + e), y + 0.27 + Math.sin(a) * (r + e) * 1.7, 0.148];
    // (a collar of it, broad at the throat, and what hangs from it; every third a row of bangles)
    if ((q * 2 + j + k) % 3 === 2) for (let i = 0; i < 3; i++) m.cyl(x, y + 0.07 + i * 0.075, 0.115, 0.05, 0.05, 0.045, 8, g, false);
    else { for (let i = 0; i < 6; i++) { const a = Math.PI * (1 + i / 6), b = Math.PI * (1 + (i + 1) / 6), e = wide * (1 + Math.sin((i + 0.5) / 6 * Math.PI)); m.quad(D(a, e), D(b, e), D(b, 0), D(a, 0), g); } m.quad([x - 0.022, y + 0.12 - r * 0.7, 0.15], [x, y + 0.075 - r * 0.7, 0.15], [x + 0.022, y + 0.12 - r * 0.7, 0.15], [x, y + 0.15 - r * 0.5, 0.15], g); } }
} });
/** bolts of cloth on their shelves */
export const bolts = (w: number, k: number): Item => ({ w, d: 0.5, h: 2.1, clear: 0.7, spots: [{ kind: "browse", x: 0, z: 1.05, yaw: Math.PI }], draw: m => {
  const f = mat("#a9845a", Layer.Wood, 0.2), c = ["#f3f0e8", "#e6dfcd", "#d8d3c6", "#c9c4b4", "#8f9aa6", "#3a4150", "#6b5a48", "#a9b0a0", "#23262c", "#b8a68a", "#e9e6e0", "#7a2f3b"]; m.box(0, 0, 0.25, w, 2.1, 0.5, f, { skip: "f" });
  for (let j = 0; j < 4; j++) { const y = 0.08 + j * 0.5; m.box(0, y - 0.03, 0.27, w - 0.04, 0.03, 0.44, f); const n = Math.floor((w - 0.08) / (m.lite ? 0.24 : 0.13)); for (let q = 0; q < n; q++) { const x = -w / 2 + 0.06 + (q + 0.5) * (w - 0.12) / n, a = W(c[(q * 5 + j * 3 + k) % 12]!); if (j % 2) m.box(x, y, 0.28, (w - 0.12) / n - 0.012, 0.38 + ((q + j) % 3) * 0.02, 0.36, a, { skip: "b" }); else { m.box(x, y, 0.28, (w - 0.12) / n - 0.008, 0.12, 0.38, a, { skip: "b" }); m.box(x, y + 0.125, 0.28, (w - 0.12) / n - 0.008, 0.12, 0.38, W(c[(q * 7 + j + k + 4) % 12]!), { skip: "b" }); m.box(x, y + 0.25, 0.28, (w - 0.12) / n - 0.008, 0.11, 0.38, W(c[(q * 3 + j + k + 7) % 12]!), { skip: "b" }); } } }
} });
/** a sewing machine at its table, its lamp, a half-made sleeve */
export const sewing = (p: Palette, k: number): Item => ({ w: 1.2, d: 1.15, h: 1.15, solid: [{ x: 0, z: 0.3, w: 1.2, d: 0.58, h: 0.76 }, { x: 0, z: 0.86, w: 0.4, d: 0.4, h: 0.5 }], clear: 0.4, spots: [{ kind: "work", x: 0, z: 0.86, yaw: Math.PI }], lamp: [0.3, 1.1, 0.4, 0.3], draw: m => {
  m.box(0, 0.72, 0.3, 1.2, 0.04, 0.58, mat("#c9a878", Layer.Wood, 0.3), { under: true }); for (const s of [-1, 1]) { m.box(s * 0.5, 0, 0.3, 0.05, 0.72, 0.4, STEEL, { skip: "t" }); } m.box(0, 0.12, 0.36, 0.5, 0.03, 0.28, BLACK);
  const c = k % 2 ? P("#e9e6dc", 0.6) : P("#26292d", 0.6); m.box(-0.06, 0.76, 0.28, 0.46, 0.05, 0.18, c); m.box(0.12, 0.81, 0.28, 0.1, 0.2, 0.13, c); m.box(-0.06, 0.96, 0.28, 0.44, 0.09, 0.11, c); m.box(-0.24, 0.88, 0.28, 0.07, 0.14, 0.09, c); m.bar([-0.24, 0.8, 0.28], [-0.24, 0.9, 0.28], 0.01, CHROME); m.cyl(0.21, 0.92, 0.28, 0.05, 0.05, 0.025, 10, CHROME); m.cyl(-0.0, 1.05, 0.28, 0.02, 0.02, 0.06, 7, BRIGHT[k % 6]!);
  m.quad([-0.55, 0.764, 0.5], [-0.1, 0.764, 0.56], [-0.14, 0.77, 0.2], [-0.52, 0.77, 0.14], W("#f0ede4")); m.quad([-0.55, 0.45, 0.6], [-0.12, 0.42, 0.61], [-0.1, 0.764, 0.595], [-0.55, 0.764, 0.595], W("#f0ede4")); m.bar([0.45, 0.76, 0.12], [0.42, 1.05, 0.16], 0.015, BLACK); m.cyl(0.36, 1.02, 0.22, 0.06, 0.03, 0.07, 9, p.pillow, false); m.at(0, 0, 0.86, Math.PI, () => { m.cyl(0, 0, 0, 0.17, 0.16, 0.42, 9, BLACK, false); m.cyl(0, 0.42, 0, 0.19, 0.19, 0.05, 12, p.cloth); });
} });
/** dishdashas on their rail, white and winter-dark, a headdress on a stand over them */
export const thobes = (w: number, k: number): Item => ({ w, d: 0.55, h: 2.1, clear: 0.7, spots: [{ kind: "browse", x: 0, z: 1.05, yaw: Math.PI }], draw: m => {
  const f = mat("#8a6242", Layer.Wood, 0.3), c = k % 3 === 0 ? ["#f4f2ea", "#efeade", "#f6f5f0"] : k % 3 === 1 ? ["#f4f2ea", "#8c9aa6", "#4a4f5a", "#b9a27c"] : ["#5a4a3a", "#2f3a48", "#6b6f70", "#8a7a5a", "#f0ede4"]; m.box(0, 0, 0.27, w, 0.12, 0.54, f); m.box(0, 0.12, 0.02, w, 1.9, 0.03, f); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.02), 0.12, 0.27, 0.04, 1.86, 0.54, f); m.box(0, 1.98, 0.27, w, 0.05, 0.54, f, { under: true }); m.bar([-w / 2, 1.78, 0.28], [w / 2, 1.78, 0.28], 0.028, CHROME);
  const n = Math.floor((w - 0.14) / (m.lite ? 0.17 : 0.11)); for (let q = 0; q < n; q++) { const x = -w / 2 + 0.07 + (q + 0.5) * (w - 0.14) / n, t = W(c[(q + (q >> 2)) % c.length]!); m.box(x, 0.3 + (q % 3) * 0.02, 0.28, (w - 0.14) / n * 0.72, 1.36, 0.44, t, { skip: "tb", under: false }); m.quad([x - 0.03, 1.66, 0.5], [x + 0.03, 1.66, 0.5], [x + 0.012, 1.77, 0.3], [x - 0.012, 1.77, 0.3], t); }
  for (let q = 0; q < Math.floor(w / 0.5); q++) { const x = -w / 2 + 0.28 + q * 0.5; m.ball(x, 2.09, 0.27, 0.09, W((q + k) % 2 ? "#f3f1ea" : "#c9443c"), 8, 0.9); m.cyl(x, 2.12, 0.27, 0.085, 0.08, 0.025, 10, BLACK, false); }
} });
/** the cutting table: cloth over it, shears, chalk, the tape hung over the edge */
export const cutting = (p: Palette): Item => ({ w: 1.9, d: 0.95, h: 0.95, clear: 0.6, spots: [{ kind: "work", x: 0, z: 1.35, yaw: Math.PI }], draw: m => { m.box(0, 0.86, 0.47, 1.9, 0.05, 0.95, p.wood, { under: true }); for (const s of [-1, 1]) for (const z of [0.1, 0.85]) m.box(s * 0.85, 0, z, 0.07, 0.86, 0.07, p.wood, { skip: "t" }); m.box(0, 0.25, 0.47, 1.7, 0.04, 0.75, p.wood, { under: true }); for (let k = 0; k < 6; k++) m.box(-0.65 + k * 0.26, 0.29, 0.47, 0.2, 0.22 + (k % 3) * 0.07, 0.5, W(["#f1efe9", "#8c9aa6", "#3a4150", "#b9a27c", "#7a2f3b", "#e6dfcd"][k]!)); m.quad([-0.8, 0.914, 0.9], [0.35, 0.914, 0.9], [0.4, 0.914, 0.1], [-0.75, 0.914, 0.08], W("#e9e3d3")); m.quad([-0.8, 0.55, 0.965], [0.35, 0.6, 0.965], [0.35, 0.914, 0.955], [-0.8, 0.914, 0.955], W("#e9e3d3")); m.bar([-0.1, 0.925, 0.4], [0.12, 0.925, 0.55], 0.018, CHROME); m.bar([-0.1, 0.925, 0.5], [0.12, 0.925, 0.42], 0.018, CHROME); for (const z of [0.44, 0.53]) m.cyl(0.15, 0.915, z, 0.03, 0.03, 0.012, 8, BLACK); m.roll(0.65, 0.98, 0.15, 0.85, 0.07, W("#8c9aa6"), 9); m.box(0.5, 0.6, 0.955, 0.02, 0.32, 0.006, P("#e9c84a", 0.2)); } });
/** a tall glass to see yourself in */
export const tallMirror = (p: Palette): Item => ({ w: 0.75, d: 0.3, h: 1.95, solid: [{ x: 0, z: 0.12, w: 0.75, d: 0.24, h: 1.9 }], clear: 0.6, draw: m => { m.box(0, 0.05, 0.08, 0.72, 1.88, 0.05, p.trim); m.quad([-0.31, 0.1, 0.107], [0.31, 0.1, 0.107], [0.31, 1.88, 0.107], [-0.31, 1.88, 0.107], MIRROR); for (const s of [-1, 1]) m.box(s * 0.3, 0, 0.14, 0.05, 0.06, 0.28, p.trim); } });
/** cakes and sweets on lit shelves behind bowed glass */
export const sweets = (w: number, k: number): Item => ({ w, d: 0.72, h: 1.3, clear: 0.7, spots: [{ kind: "browse", x: 0, z: 1.2, yaw: Math.PI }], lamp: [0, 1.25, 0.6, 0.35], draw: m => { const f = P(["#f1ede4", "#3a2a22", "#c98a86", "#4f6f68"][k % 4]!, 0.5), c = ["#d9a35c", "#7a3f22", "#f3e6d0", "#c9553f", "#8fb06a", "#e9c84a"]; m.box(0, 0, 0.36, w, 0.42, 0.68, f); m.box(0, 0.42, 0.04, w, 0.86, 0.05, f); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.015), 0.42, 0.34, 0.03, 0.86, 0.62, GLASSY); m.box(0, 1.26, 0.28, w, 0.04, 0.5, f, { under: true }); m.box(0, 1.25, 0.48, w - 0.08, 0.012, 0.02, LIT); for (let j = 0; j < 3; j++) { const y = 0.44 + j * 0.27; m.box(0, y, 0.34, w - 0.06, 0.02, 0.56 - j * 0.08, j ? GLASSY : WHITE); const n = Math.floor((w - 0.1) / (m.lite ? 0.32 : 0.2)); for (let q = 0; q < n; q++) { const x = -w / 2 + 0.05 + (q + 0.5) * (w - 0.1) / n, t = (q * 2 + j + k) % 4, a = P(c[(q + j * 2 + k) % 6]!, 0.4); if (t === 0) { m.cyl(x, y + 0.02, 0.36, 0.08, 0.08, 0.09, 12, a); m.ball(x, y + 0.115, 0.36, 0.02, BRIGHT[0]!, 5); } else if (t === 1) for (const z of [0.26, 0.42]) m.box(x, y + 0.02, z, 0.13, 0.06, 0.1, a); else if (t === 2) { m.cyl(x, y + 0.02, 0.36, 0.085, 0.09, 0.012, 12, GOLD); for (let i = 0; i < 4; i++) m.ball(x + Math.cos(i * 1.57) * 0.045, y + 0.05, 0.36 + Math.sin(i * 1.57) * 0.045, 0.03, a, 6); } else for (const e of [-0.045, 0.045]) m.cyl(x + e, y + 0.02, 0.34, 0.035, 0.045, 0.07, 8, a); } } } });
/** a tall fridge of flowers, or of juice; `k` */
export const juiceBar = (p: Palette, w: number): Item => ({ w, d: 1.55, h: 1.3, clear: 0.7, solid: [{ x: 0, z: 1.2, w, d: 0.66, h: 1.05 }], spots: [{ kind: "till", x: 0, z: 0.5, yaw: 0 }, { kind: "counter", x: 0, z: 2.0, yaw: Math.PI }], draw: m => { m.box(0, 0, 1.2, w, 0.98, 0.6, p.accent ?? p.wood); m.box(0, 0.98, 1.2, w + 0.06, 0.05, 0.7, p.stone, { under: true }); m.quad([-w / 2 + 0.05, 0.1, 1.503], [w / 2 - 0.05, 0.1, 1.503], [w / 2 - 0.05, 0.88, 1.503], [-w / 2 + 0.05, 0.88, 1.503], { ...p.wood, pat: Pat.Slats }); const n = Math.floor(w / 0.32); for (let k = 0; k < n; k++) { const x = -w / 2 + 0.2 + k * 0.32; if (k % 3 === 2) { m.box(x, 1.03, 1.2, 0.18, 0.28, 0.2, BLACK); m.cyl(x, 1.31, 1.2, 0.07, 0.08, 0.16, 8, GLASSY); } else { m.cyl(x, 1.03, 1.2, 0.09, 0.09, 0.24, 10, GLASSY); m.cyl(x, 1.04, 1.2, 0.082, 0.082, 0.19, 10, BRIGHT[(k * 2) % 6]!); } } } });
