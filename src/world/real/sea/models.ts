import * as THREE from "three";
import { Kit } from "../../kit/Kit";
import type { BoatKind } from "../../../engine/boat/boats";
import { fair, mix, rise, Shapes, type P3 } from "./shape";

/**
 * The boats that can be taken out, drawn: bow +z, port +x, the still waterline at 0, to the sizes engine/boat/boats.ts gives them. Own work, no
 * maker's lines or names. Each is one mesh, its wheel (or its bars) and its drive meshes of their own, turning; `fine` 1 is for close by.
 */
export interface Lamp { at: P3; colour: "red" | "green" | "white" | "warm"; /** drawn this big, m */ size: number }
export interface BoatShape {
  /** the wheel or the bars: where their middle is, how far the wheel's face is tipped back from upright, and how big it is round */
  wheel: { at: P3; tilt: number; radius: number; lock: number };
  /** what's turned under the stern: where it turns about */
  drive: { at: P3 } | null;
  /** the opening the sea mustn't show in: half widths along the boat, and how high */
  lid: { z: number; half: number }[]; lidY: number;
  lamps: Lamp[];
  /** where people step aboard: how high the rail is there (the boat's frame), and the floor inside; the way from the rail to the helm goes by these */
  board: { z: number; rail: number; half: number; floor: number; by: [number, number][] };
  /** out of the water: the edge that's climbed over (its middle, the way out from it, x or z), and the places a foot goes from there to the helm (x, floor, z) */
  climb: { at: P3; out: [number, number]; by: P3[] };
  /** the bow camera's place, and the eyes' at the helm */
  bow: P3;
}
export interface BoatLook { hull: string; trim: string; seat: string; accent: string }
export const LOOKS: Record<BoatKind, readonly BoatLook[]> = {
  speedboat: [
    { hull: "#f2f1ec", trim: "#17384f", seat: "#d9c9ae", accent: "#b98a58" }, { hull: "#24303b", trim: "#c9a86a", seat: "#efe9dd", accent: "#a9794a" },
    { hull: "#eceae3", trim: "#8c2b2f", seat: "#ece6da", accent: "#b48a5e" }, { hull: "#dfe7e6", trim: "#2f6f73", seat: "#cfc4b0", accent: "#b98a58" },
  ],
  jetski: [
    { hull: "#22262b", trim: "#e3a32b", seat: "#2b2e33", accent: "#e9e7e0" }, { hull: "#e9ebea", trim: "#1f7f86", seat: "#26292d", accent: "#23343a" },
    { hull: "#26292e", trim: "#c8452f", seat: "#303338", accent: "#f0ece2" }, { hull: "#f0eee7", trim: "#3a5f9c", seat: "#2a2d32", accent: "#20262e" },
  ],
  skiff: [
    { hull: "#eeece4", trim: "#2f6fa8", seat: "#cfe0e4", accent: "#d98a35" }, { hull: "#e9ebe6", trim: "#2f8f8a", seat: "#d9e5e0", accent: "#c5523a" },
    { hull: "#f0ede2", trim: "#3f7a4a", seat: "#dfe6d8", accent: "#d9a13a" }, { hull: "#eae8e2", trim: "#a83c30", seat: "#e6ded2", accent: "#2f6fa8" },
  ],
  dhow: [{ hull: "#8a5c34", trim: "#6b4527", seat: "#e6dcc3", accent: "#2f7f86" }, { hull: "#7d5230", trim: "#5c3a21", seat: "#dfe3dc", accent: "#a8402f" }],
};

const STEEL = "#d4d8da", BLACK = "#1d2023", TEAK = "#a67a4c", GEL = "#efeee8";

/** the lines of a planing hull: over t 0 (transom) … 1 (stem), the half breadth and height of the rail and the chine, and the keel; z of each */
interface Lines { z0: number; L: number; rake: number; rail: (t: number) => number; sheer: (t: number) => number; chine: (t: number) => number; chineY: (t: number) => number; keel: (t: number) => number }
const zAt = (l: Lines, t: number, y: number): number => l.z0 + t * (l.L - l.rake * (1 - Math.min(1, Math.max(0, (y - l.keel(0)) / (l.sheer(1) - l.keel(0))))) * t ** 3);
/** a point on the hull: v 0 keel, 0.42 chine, 1 rail */
function hullAt(l: Lines, t: number, v: number): P3 {
  const C = 0.42, cx = l.chine(t), cy = l.chineY(t), rx = l.rail(t), ry = l.sheer(t), ky = l.keel(t);
  if (v <= C) { const s = v / C, y = mix(ky, cy, s ** 1.12); return [cx * s, y, zAt(l, t, y)]; }
  // (the topsides hollow toward the bow: flared to throw the spray out)
  const s = (v - C) / (1 - C), y = mix(cy, ry, s), flare = rise(0.45, 1, t), x = mix(cx, rx, mix(s, s ** 1.9, flare) + 0.1 * Math.sin(Math.PI * s) * (1 - flare)); return [x, y, zAt(l, t, y)];
}

/** how far out the inside of the hull goes at (y, z), m: `skin` in from the plating */
function within(l: Lines, z: number, y: number, skin = 0.05): number {
  let t = Math.min(1, Math.max(0, (z - l.z0) / l.L)); for (let i = 0; i < 6; i++) t = Math.min(1, Math.max(0, t + (z - zAt(l, t, y)) / l.L));
  const ky = l.keel(t), cy = l.chineY(t), ry = l.sheer(t); if (y <= ky) return 0; if (y < cy) return Math.max(0, l.chine(t) * ((y - ky) / (cy - ky)) ** (1 / 1.12) - skin);
  return Math.max(0, hullAt(l, t, 0.42 + 0.58 * Math.min(1, (y - cy) / (ry - cy)))[0] - skin);
}

function speedboat(q: Shapes, c: BoatLook): BoatShape {
  const l: Lines = { z0: -3.5, L: 7.35, rake: 1.15, rail: fair([[0, 1.1], [0.3, 1.21], [0.55, 1.16], [0.78, 0.78], [0.92, 0.36], [1, 0.02]]), sheer: fair([[0, 0.8], [0.4, 0.84], [0.75, 0.98], [1, 1.16]]), chine: fair([[0, 1.0], [0.4, 1.04], [0.62, 0.86], [0.82, 0.42], [1, 0]]), chineY: fair([[0, -0.08], [0.45, -0.05], [0.7, 0.1], [0.88, 0.42], [1, 0.84]]), keel: fair([[0, -0.42], [0.6, -0.42], [0.8, -0.28], [0.92, 0.08], [1, 0.8]]) };
  const at = (t: number, v: number) => hullAt(l, t, v), RAIL = 0.15, sole = 0.13, tz = (z: number) => (z - l.z0) / l.L;
  // the bottom, the spray rail along its chine, the topsides with a band of the second colour sweeping up to the bow
  q.sides((u, v) => at(u, v * 0.42), 26, 5, "#30363b", { flip: true, gloss: 0.4 });
  q.sides((u, v) => { const p = at(u, 0.42), n = v * Math.PI; return [p[0] + 0.045 * Math.sin(n) * (1 - u ** 6), p[1] - 0.03 + 0.05 * v, p[2]]; }, 26, 3, c.trim, { flip: true, gloss: 0.6 });
  const lo = (u: number) => 0.5 + 0.1 * u, hi = (u: number) => 0.6 + 0.2 * u * u, fine = (u: number) => hi(u) + 0.028;
  for (const [a, b, n, tint] of [[() => 0.44, lo, 3, "#30363b"], [lo, hi, 3, c.trim], [hi, fine, 1, c.hull], [fine, (u: number) => fine(u) + 0.016, 1, c.accent], [(u: number) => fine(u) + 0.016, () => 1, 6, c.hull]] as [(u: number) => number, (u: number) => number, number, string][]) q.sides((u, v) => at(u, mix(a(u), b(u), v)), 30, n, tint, { flip: true, gloss: 0.72 });
  // the transom, raked; the platform over it, planked; the drive's leg under that
  q.skin((u, v) => { const p = at(0, v); return [p[0] * (u * 2 - 1), p[1], p[2]]; }, 8, 8, c.hull, { flip: true, gloss: 0.6 });
  q.pad(0, 0.2, -3.82, 2.02, 0.11, 0.72, GEL, { hard: 9, gloss: 0.5 });
  for (let i = -5; i <= 5; i++) q.k.box(i * 0.172, 0.252, -3.84, 0.155, 0.014, 0.56, i % 2 ? TEAK : "#9c7145", { gloss: 0.12 });
  q.tube([[-0.72, 0.24, -4.1], [-0.72, -0.35, -4.16]], 0.018, STEEL, { gloss: 0.9 }); q.tube([[-0.46, 0.24, -4.1], [-0.46, -0.35, -4.16]], 0.018, STEEL, { gloss: 0.9 }); for (const y of [-0.05, -0.28]) q.tube([[-0.73, y, -4.13], [-0.45, y, -4.13]], 0.02, STEEL, { gloss: 0.9 });
  // the rail: a rounded cap, a dark rubbing strake outside it
  const inner = (t: number) => Math.max(0, l.rail(t) - RAIL);
  q.sides((u, v) => { const a = v * Math.PI, b = l.rail(u), w = (b - inner(u)) / 2, y = l.sheer(u); return [inner(u) + w + w * Math.cos(a), y + 0.035 * Math.sin(a), zAt(l, u, y)]; }, 26, 4, c.hull, { flip: true, gloss: 0.72 });
  q.sides((u, v) => { const a = v * Math.PI - Math.PI / 2, y = l.sheer(u) - 0.03; return [l.rail(u) + 0.028 * Math.cos(a), y + 0.028 * Math.sin(a), zAt(l, u, y)]; }, 26, 3, BLACK, { flip: true, gloss: 0.15 });
  // the cockpit's sides and floor; the foredeck, crowned, with a padded seat round its well
  const t0 = tz(-3.02), t1 = tz(1.32), T = (u: number) => mix(t0, t1, u);
  q.sides((u, v) => { const t = T(u), y = mix(l.sheer(t), sole, v); const Z = zAt(l, t, l.sheer(t)); return [Math.min(inner(t) - 0.05 * v, within(l, Z, y)), y, Z]; }, 18, 5, (_u, v) => (v < 0.4 ? c.seat : GEL), { flip: true, gloss: 0.2 });
  q.skin((u, v) => { const t = T(v), Z = zAt(l, t, l.sheer(t)), b = Math.min(inner(t) - 0.05, within(l, Z, sole)); return [mix(b, -b, u), sole, Z]; }, 6, 12, "#c9c3b4", { gloss: 0.08 });
  for (let i = -5; i <= 5; i++) { const end = Math.abs(i) > 4 ? 0.45 : Math.abs(i) > 3 ? 0.8 : 1.1; q.k.box(i * 0.175, sole + 0.002, (end - 2.9) / 2, 0.158, 0.012, end + 2.9, i % 2 ? TEAK : "#9c7145", { gloss: 0.12 }); }
  const crown = (t: number, x: number) => l.sheer(t) + 0.02 + 0.1 * (1 - (x / Math.max(0.05, l.rail(t))) ** 2) * rise(1, 0.86, t);
  q.skin((u, v) => { const t = mix(t1, 0.995, v), b = inner(t) * (u * 2 - 1) * -1; return [b, crown(t, b), zAt(l, t, l.sheer(t))]; }, 12, 14, (_u, v) => (v < 0.05 ? c.trim : c.hull), { gloss: 0.72 });
  // (a sun pad on it, stitched in three, and a hatch)
  for (const x of [-0.42, 0, 0.42]) q.pad(x, crown(tz(1.86), x) + 0.035, 1.86, 0.4, 0.09, 0.86, c.seat, { hard: 5, tilt: -0.05, gloss: 0.12 });
  q.pad(0, crown(tz(2.72), 0) + 0.012, 2.72, 0.46, 0.03, 0.42, "#2b343a", { hard: 7, gloss: 0.85, tilt: -0.05 });
  // the dash across the cockpit's front, its hood, screens and dials; the wheel's before the right-hand seat
  q.skin((u, v) => { const y = mix(sole, 0.98, v) + 0.02 * Math.sin(v * Math.PI), Z = 1.28 - 0.5 * rise(0.4, 1, v) - 0.1 * v, w = Math.min(1.06, within(l, Z, y, 0.03)); return [mix(w, -w, u), y, Z]; }, 10, 10, (_u, v) => (v > 0.62 ? "#2c2f33" : GEL), { gloss: 0.25 });
  q.skin((u, v) => { const Z = mix(0.66, 1.46, v), w = within(l, Z, 0.9, 0.08), x = mix(w, -w, u); return [x, 0.965 + 0.07 * Math.sin(v * Math.PI * 0.5) * (1 - (x / 1.2) ** 2) + 0.045 * Math.exp(-(((x + 0.52) / 0.26) ** 2)) * (1 - v), Z]; }, 18, 6, "#26292d", { gloss: 0.18 });
  q.k.box(-0.52, 0.8, 0.735, 0.46, 0.17, 0.01, "#0e2a33", { night: 0.55, gloss: 0.7 }); q.k.box(0.5, 0.52, 0.86, 0.5, 0.2, 0.02, "#d9d6cc", { gloss: 0.3 });
  for (const x of [-0.82, -0.21]) q.turned(x, 0.88, 0.71, [[0.05, 0], [0.05, 0.02], [0.042, 0.03]], "#e8e6df", { lie: true, seg: 12, gloss: 0.5 });
  // seats: the skipper's and a friend's, shaped, on their posts; the bench aft, and the pad over the engine
  for (const x of [-0.52, 0.52]) {
    q.turned(x, sole, -0.42, [[0.2, 0], [0.2, 0.02], [0.05, 0.05], [0.05, 0.38]], STEEL, { gloss: 0.85, seg: 12 });
    q.pad(x, 0.575, -0.36, 0.56, 0.15, 0.54, c.seat, { hard: 4.5, gloss: 0.14 }); q.pad(x, 0.8, -0.665, 0.54, 0.46, 0.14, c.seat, { hard: 4.5, tilt: -0.16, gloss: 0.14 }); q.pad(x, 1.01, -0.71, 0.5, 0.11, 0.15, c.trim, { hard: 4, tilt: -0.16, gloss: 0.14 });
    for (const e of [-1, 1]) q.pad(x + e * 0.27, 0.73, -0.45, 0.09, 0.18, 0.44, c.trim, { hard: 4, gloss: 0.14 });
  }
  q.pad(0, 0.42, -2.42, 1.86, 0.18, 0.58, c.seat, { hard: 7, gloss: 0.14, nu: 28 }); q.k.box(0, sole, -2.42, 1.78, 0.22, 0.5, GEL, { gloss: 0.3 }); q.pad(0, 0.68, -2.76, 1.86, 0.44, 0.16, c.seat, { hard: 6, tilt: -0.14, gloss: 0.14, nu: 28 });
  for (const x of [-0.46, 0.46]) q.pad(x, 0.88, -3.16, 0.9, 0.12, 0.66, c.seat, { hard: 6, gloss: 0.14 }); q.k.box(0, 0.35, -3.14, 1.9, 0.47, 0.66, GEL, { gloss: 0.4 });
  // the screen's frame, the grab rails on the bow, the arch over the cockpit's back, cleats
  const screen = (u: number): P3 => { const a = (u - 0.5) * 2; return [-a * 1.03, 1.36 - 0.2 * Math.abs(a) ** 3, 1.28 - 1.05 * Math.abs(a) ** 2.6]; };
  q.tube(Array.from({ length: 13 }, (_, i) => screen(i / 12)), 0.016, STEEL, { gloss: 0.92, along: 26 });
  q.sides((u, v) => { const t = mix(0.62, 0.94, u), a = v * 2 * Math.PI, lift = 0.17 * Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.5; return [inner(t) + 0.05 + 0.014 * Math.cos(a), l.sheer(t) + 0.03 + lift + 0.014 * Math.sin(a), zAt(l, t, l.sheer(t))]; }, 16, 6, STEEL, { flip: true, gloss: 0.92 });
  q.tube([[1.1, 0.86, -1.72], [1.06, 1.5, -1.98], [0.86, 1.93, -2.14], [0, 2.02, -2.17], [-0.86, 1.93, -2.14], [-1.06, 1.5, -1.98], [-1.1, 0.86, -1.72]], 0.03, STEEL, { gloss: 0.92, along: 34 });
  q.tube([[1.1, 0.86, -1.16], [1.05, 1.5, -1.72], [0.86, 1.93, -2.1]], 0.024, STEEL, { gloss: 0.92 }); q.tube([[-1.1, 0.86, -1.16], [-1.05, 1.5, -1.72], [-0.86, 1.93, -2.1]], 0.024, STEEL, { gloss: 0.92 });
  q.tube([[0, 2.02, -2.17], [0, 2.32, -2.2]], 0.014, STEEL, { gloss: 0.9 });
  for (const [z, x] of [[-3.1, 1.03], [2.35, 0.62]] as const) for (const e of [-1, 1]) { const y = l.sheer(tz(z)) + 0.055; q.tube([[e * x, y + 0.02, z - 0.11], [e * x, y + 0.03, z], [e * x, y + 0.02, z + 0.11]], 0.013, STEEL, { gloss: 0.9, seg: 6 }); q.k.box(e * x, y - 0.03, z, 0.03, 0.05, 0.08, STEEL, { gloss: 0.9 }); }
  return { wheel: { at: [-0.52, 0.985, 0.34], tilt: 0.5, radius: 0.185, lock: 2.2 }, drive: { at: [0, 0.02, -3.62] }, lid: [-3.0, -1.8, -0.4, 0.7, 1.32].map(z => ({ z, half: inner(tz(z)) + 0.02 })), lidY: 0.76,
    lamps: [{ at: [0.7, 1.02, 2.5], colour: "red", size: 0.35 }, { at: [-0.7, 1.02, 2.5], colour: "green", size: 0.35 }, { at: [0, 2.35, -2.2], colour: "white", size: 0.4 }, { at: [0, 0.3, -1.7], colour: "warm", size: 1.1 }],
    board: { z: -1.35, rail: 0.87, half: 1.2, floor: sole, by: [[0, -1.2], [0, -0.12]] }, climb: { at: [0.45, 0.26, -4.16], out: [0, -1], by: [[0.4, 0.94, -3.2], [0.3, 0.51, -2.44], [0.1, sole, -1.75], [0, sole, -0.12]] }, bow: [0, 1.52, 2.9] };
}

function jetski(q: Shapes, c: BoatLook): BoatShape {
  const l: Lines = { z0: -1.6, L: 3.28, rake: 0.42, rail: fair([[0, 0.53], [0.35, 0.6], [0.62, 0.55], [0.82, 0.36], [1, 0.03]]), sheer: fair([[0, 0.2], [0.35, 0.22], [0.6, 0.31], [0.85, 0.46], [1, 0.54]]), chine: fair([[0, 0.45], [0.4, 0.5], [0.66, 0.36], [0.86, 0.15], [1, 0]]), chineY: fair([[0, -0.06], [0.5, -0.03], [0.75, 0.1], [1, 0.42]]), keel: fair([[0, -0.24], [0.55, -0.26], [0.8, -0.08], [1, 0.4]]) };
  const at = (t: number, v: number) => hullAt(l, t, v), tz = (z: number) => (z - l.z0) / l.L;
  q.sides((u, v) => at(u, v * 0.42), 20, 5, "#1f2327", { flip: true, gloss: 0.4 });
  q.sides((u, v) => at(u, 0.42 + v * 0.58), 22, 7, (u, v) => (v < 0.2 ? "#1f2327" : v > 0.3 && v < 0.62 + 0.2 * u ? c.trim : c.hull), { flip: true, gloss: 0.7 });
  q.skin((u, v) => { const p = at(0, v); return [p[0] * (u * 2 - 1), p[1], p[2]]; }, 8, 6, c.hull, { flip: true, gloss: 0.4 });
  q.sides((u, v) => { const a = v * Math.PI - Math.PI / 2, y = l.sheer(u); return [l.rail(u) + 0.035 * Math.cos(a), y + 0.035 * Math.sin(a), zAt(l, u, y)]; }, 24, 4, BLACK, { flip: true, gloss: 0.12 });
  // the deck: footwells either side of the saddle, the after deck, the bonnet sweeping up to the bars
  const well = 0.1;
  q.sides((u, v) => { const t = mix(0.005, 0.66, u), y0 = l.sheer(t), z = zAt(l, t, y0), y = mix(y0, u < 0.2 ? mix(y0, well, rise(0.12, 0.2, u)) : well, rise(0, 0.35, v)); return [mix(l.rail(t), 0.2, v), y, z]; }, 18, 6, (_u, v) => (v > 0.36 ? "#34383d" : c.hull), { gloss: 0.12, flip: true });
  const hood = (t: number, a: number): P3 => { const b = l.rail(t) * 0.99, top = mix(l.sheer(t), fair([[0, 0.78], [0.3, 0.86], [0.62, 0.74], [1, 0.55]])((t - 0.5) / 0.5), 1), s = Math.cos(a), h = Math.sin(a) ** 0.72; return [b * Math.sign(s) * Math.abs(s) ** 0.75, mix(l.sheer(t), top, h), zAt(l, t, l.sheer(t))]; };
  q.skin((u, v) => hood(mix(0.52, 0.998, v), u * Math.PI), 20, 16, (u, v) => { const x = Math.abs(u - 0.5) * 2; return x < 0.2 && v < 0.75 ? BLACK : x > 0.34 && x < 0.6 - 0.2 * v ? c.trim : c.accent === "#e9e7e0" && x < 0.34 ? c.accent : c.hull; }, { gloss: 0.72 });
  q.skin((u, v) => { const p = hood(0.52, u * Math.PI); return [p[0] * mix(1, 0.3, v), mix(p[1], well, v), p[2] - 0.05 * v]; }, 14, 4, "#2b2f34", { gloss: 0.15, flip: true });
  // the saddle: a waist where the knees hold it, a step up for whoever rides behind
  const sad = (v: number) => ({ z: mix(-1.22, 0.32, v), w: fair([[0, 0.2], [0.35, 0.22], [0.75, 0.145], [1, 0.13]])(v), y: fair([[0, 0.585], [0.3, 0.6], [0.42, 0.545], [0.75, 0.55], [1, 0.68]])(v) });
  q.skin((u, v) => { const s = sad(v), a = u * Math.PI, x = Math.cos(a), h = Math.sin(a) ** 0.55; return [s.w * Math.sign(x) * Math.abs(x) ** 0.6 * (1 + 0.25 * (1 - h)), mix(s.y - 0.14, s.y, h), s.z]; }, 18, 18, (u, v) => (Math.abs(u - 0.5) > 0.36 ? c.trim : v > 0.4 && v < 0.43 ? "#15171a" : c.seat), { gloss: 0.1 });
  q.sides((u, v) => { const s = sad(u); return [mix(s.w * 1.25, s.w * 1.45, v), mix(s.y - 0.14, well, v), s.z]; }, 14, 4, c.hull, { gloss: 0.5 });
  q.skin((u, v) => { const s = sad(0); return [mix(s.w * 1.25, s.w * 1.45, v) * (1 - 2 * u), mix(s.y - 0.13, l.sheer(0.1), v), s.z - 0.05 * v]; }, 6, 3, c.hull, { gloss: 0.5, flip: true });
  q.skin((u, v) => { const s = sad(0), a = u * Math.PI, x = Math.cos(a), h = Math.sin(a) ** 0.55 * (1 - v); return [s.w * Math.sign(x) * Math.abs(x) ** 0.6 * (1.25 - 0.25 * h), mix(s.y - 0.14, s.y, h), s.z - 0.02 * Math.sin(Math.PI * v)]; }, 14, 4, c.seat, { gloss: 0.1, flip: true });
  q.k.box(0, l.sheer(0.06) - 0.01, -1.42, 0.92, 0.02, 0.36, "#34383d", { gloss: 0.05 }); q.tube([[0.16, 0.5, -1.2], [0.15, 0.56, -1.33], [-0.15, 0.56, -1.33], [-0.16, 0.5, -1.2]], 0.02, BLACK, { gloss: 0.3 });
  // the mirrors, the screen in front of the bars, the jet's mouth
  for (const e of [-1, 1]) { q.tube([[e * 0.3, 0.72, 0.62], [e * 0.42, 0.88, 0.56]], 0.014, BLACK, {}); q.pad(e * 0.45, 0.92, 0.55, 0.17, 0.11, 0.07, c.hull, { hard: 4, gloss: 0.6 }); q.k.box(e * 0.45, 0.875, 0.512, 0.13, 0.08, 0.005, "#9fb4bf", { gloss: 1 }); }
  q.k.box(0, 0.83, 0.33, 0.2, 0.1, 0.03, "#0e2a33", { night: 0.5, gloss: 0.8 });
  q.turned(0, -0.06, -1.72, [[0.1, 0], [0.11, 0.12]], "#3a3f44", { lie: true, seg: 12, gloss: 0.6 });
  void tz;
  return { wheel: { at: [0, 0.97, 0.2], tilt: 0.55, radius: 0.36, lock: 0.55 }, drive: null, lid: [-1.55, -0.8, 0, 0.6].map(z => ({ z, half: l.rail(tz(z)) - 0.03 })), lidY: 0.2, lamps: [{ at: [0.24, 0.5, 1.2], colour: "red", size: 0.22 }, { at: [-0.24, 0.5, 1.2], colour: "green", size: 0.22 }, { at: [0, 0.42, -1.5], colour: "white", size: 0.26 }],
    board: { z: -0.3, rail: 0.22, half: 0.5, floor: well, by: [] }, climb: { at: [0, 0.22, -1.58], out: [0, -1], by: [[0.4, 0.13, -0.75]] }, bow: [0, 1.0, 1.2] };
}

/** a skiff's outboard, or a boat's leg: in the frame it turns in */
function outboard(q: Shapes, trim: string): void {
  q.pad(0, 0.62, -0.18, 0.42, 0.5, 0.62, BLACK, { hard: 4, gloss: 0.7, bend: p => [p[0] * (1 - 0.12 * (p[1] / 0.25)), p[1], p[2] * (1 - 0.1 * (p[1] / 0.25))] }); q.pad(0, 0.5, -0.18, 0.435, 0.05, 0.63, trim, { hard: 5, gloss: 0.6 }); q.pad(0, 0.33, -0.15, 0.32, 0.16, 0.46, "#33373b", { hard: 6, gloss: 0.4 });
  q.skin((u, v) => { const a = -u * Math.PI * 2, y = mix(0.3, -0.62, v), w = mix(0.1, 0.055, v), d = mix(0.2, 0.14, v); return [Math.cos(a) * w, y, -0.12 + Math.sin(a) * d]; }, 12, 5, "#2b2e32", { flip: true, gloss: 0.4 });
  q.pad(0, -0.32, -0.2, 0.26, 0.02, 0.44, "#2b2e32", { hard: 5 }); q.turned(0, -0.62, -0.38, [[0.02, 0], [0.065, 0.1], [0.07, 0.3], [0.03, 0.48]], "#2b2e32", { lie: true, seg: 10, gloss: 0.4 });
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; q.k.quad([Math.cos(a) * 0.05, -0.62 + Math.sin(a) * 0.05, -0.4], [Math.cos(a + 0.35) * 0.19, -0.62 + Math.sin(a + 0.35) * 0.19, -0.43], [Math.cos(a + 0.8) * 0.19, -0.62 + Math.sin(a + 0.8) * 0.19, -0.37], [Math.cos(a + 0.6) * 0.05, -0.62 + Math.sin(a + 0.6) * 0.05, -0.35], STEEL, { both: true, gloss: 0.8 }); }
}
function leg(q: Shapes): void {
  q.pad(0, 0, -0.16, 0.34, 0.3, 0.4, "#2b2e32", { hard: 5, gloss: 0.4 }); q.skin((u, v) => { const a = -u * Math.PI * 2, y = mix(0, -0.6, v); return [Math.cos(a) * mix(0.09, 0.05, v), y, -0.24 + Math.sin(a) * mix(0.2, 0.13, v)]; }, 12, 5, "#2b2e32", { flip: true, gloss: 0.4 });
  q.pad(0, -0.3, -0.3, 0.3, 0.02, 0.46, "#2b2e32", { hard: 5 }); q.turned(0, -0.58, -0.54, [[0.02, 0], [0.07, 0.1], [0.08, 0.3], [0.03, 0.5]], "#2b2e32", { lie: true, seg: 10, gloss: 0.4 });
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; q.k.quad([Math.cos(a) * 0.05, -0.58 + Math.sin(a) * 0.05, -0.56], [Math.cos(a + 0.35) * 0.21, -0.58 + Math.sin(a + 0.35) * 0.21, -0.59], [Math.cos(a + 0.8) * 0.21, -0.58 + Math.sin(a + 0.8) * 0.21, -0.53], [Math.cos(a + 0.6) * 0.05, -0.58 + Math.sin(a + 0.6) * 0.05, -0.51], STEEL, { both: true, gloss: 0.8 }); }
}

/** a gargour: the wire fish trap of the Gulf coast, a dome with a mouth in it */
function gargour(q: Shapes, x: number, y: number, z: number, r: number, tint = "#8f9896"): void {
  const seg = 10, ring = (h: number, R: number): P3[] => Array.from({ length: seg + 1 }, (_, i) => [x + Math.cos((i / seg) * 6.2832) * R, y + h, z + Math.sin((i / seg) * 6.2832) * R] as P3);
  for (const [h, R] of [[0.02, 1], [0.24, 0.93], [0.46, 0.7], [0.6, 0.36]] as const) q.tube(ring(h * r * 1.5, R * r), 0.011, tint, { seg: 4, along: 20, ends: false });
  for (let i = 0; i < seg; i++) { const a = (i / seg) * 6.2832; q.tube([[1, 0.02], [0.93, 0.24], [0.7, 0.46], [0.36, 0.6], [0, 0.66]].map(([R, h]) => [x + Math.cos(a) * R! * r, y + h! * r * 1.5, z + Math.sin(a) * R! * r] as P3), 0.008, tint, { seg: 4, along: 6, ends: false }); }
}
/** a coil of rope lying on the deck */
function coil(q: Shapes, x: number, y: number, z: number, r: number, tint: string): void { const line: P3[] = []; for (let i = 0; i <= 40; i++) { const a = i * 0.5, R = r * (1 - 0.012 * i); line.push([x + Math.cos(a) * R, y + 0.02 + i * 0.0022, z + Math.sin(a) * R]); } q.tube(line, 0.018, tint, { seg: 5, along: 60 }); }
function fender(q: Shapes, x: number, y: number, z: number): void { q.turned(x, y - 0.56, z, [[0.01, 0], [0.07, 0.04], [0.09, 0.12], [0.09, 0.4], [0.05, 0.48], [0.02, 0.5]], "#e8e7e1", { seg: 10, gloss: 0.3 }); q.tube([[x, y - 0.08, z], [x * 0.985, y + 0.06, z]], 0.008, "#2f6fa8", { seg: 4 }); }

function skiff(q: Shapes, c: BoatLook, seed: number): BoatShape {
  const l: Lines = { z0: -3.05, L: 6.35, rake: 0.75, rail: fair([[0, 0.88], [0.3, 1.02], [0.6, 0.95], [0.82, 0.58], [1, 0.03]]), sheer: fair([[0, 0.62], [0.4, 0.66], [0.75, 0.86], [1, 1.16]]), chine: fair([[0, 0.78], [0.4, 0.84], [0.65, 0.62], [0.85, 0.27], [1, 0]]), chineY: fair([[0, -0.08], [0.45, -0.05], [0.72, 0.1], [0.9, 0.42], [1, 0.78]]), keel: fair([[0, -0.3], [0.6, -0.3], [0.82, -0.12], [1, 0.72]]) };
  const at = (t: number, v: number) => hullAt(l, t, v), sole = 0.12, tz = (z: number) => (z - l.z0) / l.L, inner = (t: number) => Math.max(0, l.rail(t) - 0.09);
  q.sides((u, v) => at(u, v * 0.42), 22, 4, "#4a5f63", { flip: true, gloss: 0.3 });
  q.sides((u, v) => at(u, 0.42 + v * 0.58), 26, 10, (_u, v) => (v < 0.12 ? "#4a5f63" : v > 0.72 && v < 0.93 ? c.trim : v > 0.6 && v < 0.66 ? c.accent : c.hull), { flip: true, gloss: 0.5 });
  q.skin((u, v) => { const p = at(0, v); return [p[0] * (u * 2 - 1), p[1], p[2]]; }, 8, 8, (_u, v) => (v > 0.84 ? c.trim : c.hull), { flip: true, gloss: 0.5 });
  q.sides((u, v) => { const a = v * Math.PI, b = l.rail(u) + 0.02, w = (b - inner(u)) / 2, y = l.sheer(u); return [inner(u) + w + w * Math.cos(a), y + 0.035 * Math.sin(a), zAt(l, u, y)]; }, 24, 4, c.hull, { flip: true, gloss: 0.5 });
  // inside: painted, ribbed, its floor, a deck in the bow with the anchor on it, thwarts
  const t0 = 0.012, t1 = 0.8, T = (u: number) => mix(t0, t1, u);
  q.sides((u, v) => { const t = T(u), y = mix(l.sheer(t), sole, v), Z = zAt(l, t, l.sheer(t)); return [Math.min(inner(t), within(l, Z, y)), y, Z]; }, 20, 6, c.seat, { flip: true, gloss: 0.15 });
  q.skin((u, v) => { const t = T(v), Z = zAt(l, t, l.sheer(t)), b = Math.min(inner(t), within(l, Z, sole)); return [mix(b, -b, u), sole, Z]; }, 6, 12, "#b9c4c2", { gloss: 0.08 });
  q.skin((u, v) => { const p = at(0, 0.5 + v * 0.5); return [(p[0] - 0.08) * (1 - 2 * u), Math.max(sole, p[1]), -3.0]; }, 6, 4, c.seat, { flip: true });
  for (const z of [-2.3, -1.45, 0.62, 1.35]) { const t = tz(z), b = inner(t); q.sides((u, v) => { const y = mix(sole, l.sheer(t) - 0.02, u), Z = z + (v - 0.5) * 0.08; return [Math.min(b, within(l, Z, y)) - 0.03 * Math.sin(v * Math.PI), y, Z]; }, 4, 2, "#e4e7e2"); }
  q.skin((u, v) => { const t = mix(0.72, 0.992, v), b = inner(t) * (1 - 2 * u); return [b, l.sheer(t) + 0.01 + 0.04 * (1 - (1 - 2 * u) ** 2), zAt(l, t, l.sheer(t))]; }, 8, 8, c.hull, { gloss: 0.3 });
  { const z = zAt(l, 0.72, l.sheer(0.72)), y = l.sheer(0.72) - 0.03; q.skin((u, v) => { const Y = mix(sole, y, v), w = Math.min(inner(0.72), within(l, z, Y)); return [mix(w, -w, u), Y, z]; }, 4, 5, "#dfe3dd", {}); }
  for (const [z, y] of [[-2.42, 0.44]] as const) { q.pad(0, y, z, inner(tz(z)) * 2, 0.06, 0.42, "#dcd8cb", { hard: 9, gloss: 0.2 }); }
  // the console amidships: a box with a wheel, a compass, a little screen in a pipe frame; a grab rail over it
  q.pad(0, 0.5, 0.02, 0.62, 0.78, 0.5, "#e9e8e1", { hard: 9, gloss: 0.4 }); q.pad(0, 0.93, -0.02, 0.66, 0.1, 0.52, c.trim, { hard: 7, gloss: 0.4, tilt: -0.18 });
  q.turned(0.16, 0.95, -0.02, [[0.06, 0], [0.06, 0.05], [0.045, 0.09], [0, 0.1]], "#22272b", { seg: 12, gloss: 0.7 }); q.k.box(-0.16, 0.9, -0.262, 0.2, 0.12, 0.01, "#0e2a33", { night: 0.5, gloss: 0.7 });
  q.tube([[0.3, 0.94, 0.2], [0.29, 1.36, 0.1], [0.2, 1.42, 0.09], [-0.2, 1.42, 0.09], [-0.29, 1.36, 0.1], [-0.3, 0.94, 0.2]], 0.014, STEEL, { gloss: 0.9 });
  // what a day's fishing takes: an ice box, crates, a trap or two in the bow, rope, a net heaped aft, fenders over the side
  q.pad(0, 0.32, 1.02, 0.74, 0.36, 0.42, "#eceae3", { hard: 10, gloss: 0.4 }); q.pad(0, 0.52, 1.02, 0.77, 0.07, 0.45, c.accent, { hard: 10, gloss: 0.4 });
  for (let i = 0; i < 3; i++) { const x = -0.5 + (i % 2) * 0.04, y = sole + 0.01 + i * 0.17; q.k.box(x, y, -1.82, 0.42, 0.155, 0.6, ["#3f6fa0", "#c5523a", "#3f7a4a"][(i + seed) % 3]!, { gloss: 0.15 }); q.k.box(x, y + 0.03, -1.82, 0.43, 0.02, 0.61, "#e8e6df"); }
  gargour(q, 0, l.sheer(0.8) + 0.02, 1.98, 0.36); coil(q, 0.52, sole, -1.9, 0.19, "#d9a13a"); coil(q, 0.42, sole, 0.55, 0.15, "#3f7f9a");
  q.pad(0.05, 0.22, -2.75, 1.2, 0.24, 0.34, "#3a6f62", { hard: 3, gloss: 0, bend: p => [p[0], p[1] + 0.03 * Math.sin(p[0] * 17) + 0.025 * Math.sin(p[2] * 23 + p[0] * 9), p[2]] });
  for (const z of [-1.9, 0.3]) for (const e of [-1, 1]) fender(q, e * (l.rail(tz(z)) + 0.09), l.sheer(tz(z)), z);
  q.tube([[0.5, 0.62, -2.9], [0.5, 1.7, -3.0]], 0.013, STEEL, { gloss: 0.8 });
  // (two rods standing in the rack behind the console)
  for (const x of [-0.24, 0.24]) q.tube([[x, 0.86, 0.26], [x * 1.1, 1.8, 0.05], [x * 1.3, 2.7, -0.35]], [0.012, 0.004], "#2a2d30", { seg: 5, gloss: 0.4 });
  return { wheel: { at: [0, 1.0, -0.34], tilt: 0.42, radius: 0.19, lock: 2.4 }, drive: { at: [0, 0.3, -3.16] }, lid: [-2.95, -1.8, -0.5, 0.8, 1.5].map(z => ({ z, half: inner(tz(z)) })), lidY: 0.58,
    lamps: [{ at: [0.42, 1.05, 2.2], colour: "red", size: 0.3 }, { at: [-0.42, 1.05, 2.2], colour: "green", size: 0.3 }, { at: [0.5, 1.74, -3.0], colour: "white", size: 0.4 }],
    board: { z: -1.05, rail: 0.7, half: 1.0, floor: sole, by: [[0, -1.0]] }, climb: { at: [0.58, 0.66, -3.08], out: [0, -1], by: [[0.42, 0.47, -2.36], [0.2, sole, -1.76], [0, sole, -0.95]] }, bow: [0, 1.5, 2.75] };
}

function dhow(q: Shapes, c: BoatLook): BoatShape {
  // pointed at both ends, as a boum is: a long raked stem, a high stern
  const Z0 = -6.9, L = 14.1, rail = fair([[0, 0.12], [0.08, 0.98], [0.2, 1.72], [0.45, 2.14], [0.68, 1.92], [0.86, 1.12], [1, 0.06]]), sheer = fair([[0, 2.75], [0.15, 2.36], [0.4, 1.55], [0.65, 1.5], [0.85, 2.05], [1, 2.95]]), bilge = fair([[0, 0.03], [0.12, 0.5], [0.4, 1.6], [0.65, 1.4], [0.85, 0.6], [1, 0.02]]), keel = fair([[0, -1.0], [0.1, -1.15], [0.7, -1.15], [0.85, -0.9], [1, 0.1]]);
  const z = (t: number, y: number) => { const s = Math.min(1, Math.max(0, (y + 1.15) / 4.1)); return Z0 + t * L + 1.15 * (s - 1) * Math.max(0, (t - 0.62) / 0.38) ** 2 * 1.9 - 0.55 * (s - 0.6) * Math.max(0, (0.2 - t) / 0.2) ** 2; };
  const at = (t: number, v: number): P3 => { const ky = keel(t), sy = sheer(t), y = mix(ky, sy, v), b = bilge(t), r = rail(t), k = v < 0.38 ? b * Math.sin((v / 0.38) * Math.PI / 2) ** 0.85 : mix(b, r, rise(0.3, 1.15, v) ** 0.9); return [Math.max(k, 0.02), y, z(t, y)]; };
  const wood = (seed: number, base: string) => { const m = [base, c.trim, "#94683c", "#875a33", "#9a6d40"]; return m[(seed * 7 + 3) % 5]!; };
  const STR = 13;
  // planked: each strake its own piece of teak with its seam; lime-white below the water, a painted band under the rail
  for (let s = 0; s < STR; s++) { const v0 = 0.44 + (s / STR) * 0.5, v1 = 0.44 + ((s + 1) / STR) * 0.5; q.sides((u, v) => { const p = at(u, mix(v0, v1, v)); return [p[0] + 0.012 * Math.sin(v * Math.PI), p[1], p[2]]; }, 24, 2, (u, v) => (v < 0.09 ? "#4b2f1a" : wood(s * 3 + Math.floor((u * 5 + s * 0.37) % 5), c.hull)), { flip: true, gloss: 0.16, exact: q.fine > 0.7 }); }
  q.sides((u, v) => at(u, v * 0.44), 22, 7, (_u, v) => (v > 0.93 ? "#7a3b2c" : v > 0.74 ? "#d8d2c2" : "#77766c"), { flip: true, gloss: 0.08 });
  q.sides((u, v) => at(u, 0.94 + v * 0.06), 24, 1, c.accent, { flip: true, gloss: 0.25 });
  q.sides((u, v) => { const a = v * Math.PI * 2, p = at(u, 1); return [p[0] - 0.02 + 0.075 * Math.cos(a), p[1] + 0.03 + 0.05 * Math.sin(a), p[2]]; }, 26, 6, c.trim, { flip: true, gloss: 0.25 });
  q.sides((u, v) => { const a = v * Math.PI - Math.PI / 2, p = at(u, 0.66); return [p[0] + 0.05 * Math.cos(a), p[1] + 0.07 * Math.sin(a), p[2]]; }, 24, 3, c.trim, { flip: true, gloss: 0.2 });
  // the stem's long beak and the sternpost, the rudder on it
  { const p = at(1, 0), t = at(1, 1); q.tube([[0, keel(0.86) - 0.05, z(0.86, keel(0.86))], [0, p[1], p[2]], [0, mix(p[1], t[1], 0.6), mix(p[2], t[2], 0.6)], [0, t[1], t[2]], [0, t[1] + 0.5, t[2] + 0.62]], [0.13, 0.1], c.trim, { gloss: 0.2, seg: 6 }); q.tube([[0, t[1] + 0.47, t[2] + 0.58], [0, t[1] + 0.62, t[2] + 0.77]], 0.12, "#2b2320", { seg: 6 }); }
  { const p = at(0, 0), t = at(0, 1); q.tube([[0, p[1], p[2]], [0, t[1], t[2]], [0, t[1] + 0.35, t[2] - 0.06]], 0.11, c.trim, { gloss: 0.2, seg: 6 }); }
  // bulwarks inside, the main deck, the poop two steps up over the engine, the foredeck
  const wide = (t: number, y: number) => { const v = Math.min(1, (y - keel(t)) / (sheer(t) - keel(t))); return Math.max(0.02, at(t, v)[0] - 0.09); };
  const planks = (a: number, b: number, y: number, n: number) => { for (let i = 0; i < n; i++) { const e0 = (i / n) * 2 - 1, e1 = ((i + 0.96) / n) * 2 - 1; q.skin((u, v) => { const t = mix(a, b, v), w = wide(t, y); return [mix(e1, e0, u) * w, y + (i % 2) * 0.002, z(t, y)]; }, 1, 8, wood(i * 5 + 1, "#a8855a"), { gloss: 0.06, exact: q.fine > 0.7 }); } };
  planks(0.02, 0.235, 1.62, 13); planks(0.235, 0.82, 0.78, 17); planks(0.82, 0.975, 1.5, 9);
  for (const [a, b, y] of [[0.02, 0.235, 1.62], [0.235, 0.82, 0.78], [0.82, 0.975, 1.5]] as const) q.sides((u, v) => { const t = mix(a, b, u), Y = mix(sheer(t), y, v); return [wide(t, Y) + 0.02, Y, z(t, Y)]; }, 12, 2, "#c9b48c", { flip: true, gloss: 0.06 });
  for (const [t, y0, y1, f] of [[0.235, 0.78, 1.62, 1], [0.82, 0.78, 1.5, -1]] as const) { const w = wide(t, y0), w1 = wide(t, y1), Z = z(t, y0); q.k.quad([-w, y0, Z], [w, y0, Z], [w1, y1, Z], [-w1, y1, Z], "#8b6038", { both: true }); void f; }
  const zp = z(0.235, 1.2); for (const [i, y] of [[0, 1.06], [1, 1.34]] as const) q.k.box(1.05, y - 0.05, zp + 0.42 - i * 0.24, 0.62, 0.06, 0.26, "#8b6038");
  // the deckhouse before the wheel: low, so whoever steers sees over it, with louvred sides and a hatch
  q.k.box(0, 0.78, -2.35, 1.9, 0.95, 1.9, "#b98f5c", { gloss: 0.1 }); q.pad(0, 1.76, -2.35, 2.12, 0.1, 2.12, "#7d5632", { hard: 12, gloss: 0.15 });
  for (const e of [-1, 1]) for (let i = 0; i < 5; i++) q.k.box(e * 0.956, 0.98 + i * 0.12, -2.35, 0.02, 0.07, 1.3, "#7d5632"); for (const x of [-0.45, 0.45]) q.k.box(x, 1.05, -1.395, 0.5, 0.42, 0.02, "#26313a", { gloss: 0.8, night: 0.35 });
  // the binnacle the wheel's on
  q.pad(0, 2.0, -4.62, 0.42, 0.78, 0.3, "#7d5632", { hard: 9, gloss: 0.2 }); q.turned(0, 2.38, -4.62, [[0.13, 0], [0.13, 0.06], [0.1, 0.14], [0, 0.17]], "#c9a24a", { gloss: 0.8, seg: 14 });
  // the mast raked forward, its yard lowered along the boat with the sail furled on it; stays and shrouds
  q.tube([[0, 0.7, 1.05], [0, 5.2, 1.42], [0, 9.3, 1.82]], [0.16, 0.08], "#7a5a3a", { gloss: 0.15, seg: 10 }); q.turned(0, 9.28, 1.82, [[0.1, 0], [0.13, 0.05], [0.06, 0.14], [0, 0.16]], "#c9a24a", { gloss: 0.6, seg: 10 });
  const ya: P3 = [0.24, 3.75, 5.6], yb: P3 = [0.24, 5.1, -4.0], yard = (s: number): P3 => [mix(ya[0], yb[0], s), mix(ya[1], yb[1], s) + 0.35 * Math.sin(s * Math.PI), mix(ya[2], yb[2], s)]; q.tube([yard(0), yard(0.3), yard(0.6), yard(1)], [0.09, 0.05], "#6b4a2c", { gloss: 0.15 });
  q.skin((u, v) => { const p = yard(mix(0.05, 0.96, v)), a = -u * Math.PI * 2, r = (0.13 + 0.05 * Math.sin(v * Math.PI)) * (0.84 + 0.16 * Math.abs(Math.sin(v * 38))); return [p[0] + Math.cos(a) * r, p[1] - 0.12 + Math.sin(a) * r * 1.2, p[2]]; }, 12, 64, c.seat, { gloss: 0 });
  const head: P3 = [0, 8.9, 1.78]; for (const e of [-1, 1]) for (const Z of [-0.7, 0.35, 1.9]) q.tube([head, [e * rail((Z - Z0) / L), sheer((Z - Z0) / L) + 0.08, Z]], 0.014, "#4a3d2c", { seg: 4 }); q.tube([head, [0, sheer(1) + 0.5, Z0 + L + 0.3]], 0.016, "#4a3d2c", { seg: 4 }); q.tube([head, [0.2, 2.9, -6.6]], 0.014, "#4a3d2c", { seg: 4 });
  // the awning over the poop, its fringe, lamps strung under it
  const roofY = 3.78, zz = (v: number) => mix(-6.75, -3.35, v), aw = (v: number) => mix(1.02, 1.72, v); for (const e of [-1, 1]) for (const v of [0.04, 0.5, 0.97]) q.tube([[e * aw(v) * 0.94, 1.6, zz(v)], [e * aw(v) * 0.94, roofY, zz(v)]], 0.035, "#7d5632", { seg: 6 });
  q.skin((u, v) => { const x = 1 - 2 * u; return [x * aw(v), roofY + 0.16 * (1 - x * x) - 0.03 * Math.abs(Math.sin(v * 7)), zz(v)]; }, 10, 10, (u, v) => (Math.floor(u * 9.99) % 2 ? c.seat : v > 2 ? c.seat : c.accent === "#2f7f86" ? "#c9d8d2" : "#e8dcc6"), { both: true, gloss: 0 });
  q.sides((u, v) => [aw(u) + 0.004, roofY - 0.17 * v * (0.7 + 0.3 * Math.abs(Math.cos(u * 40))), zz(u)], 40, 1, c.accent, { both: true });
  // aboard: traps stacked forward, fish boxes, barrels, nets, ropes, mats and cushions to sit on, the tea
  for (const [x, Z, n] of [[0.75, 3.15, 3], [-0.7, 3.05, 2], [0.1, 3.9, 2]] as const) for (let i = 0; i < n; i++) gargour(q, x + i * 0.03, 0.8 + i * 0.3, Z - i * 0.02, 0.62 - i * 0.02, i % 2 ? "#87908f" : "#9aa2a0");
  for (let i = 0; i < 5; i++) { const x = -1.35 + (i % 2) * 0.02, Z = -0.55 + Math.floor(i / 2) * 0.68, y = 0.79 + (i % 2) * 0.24; q.k.box(x, y, Z, 0.5, 0.22, 0.62, ["#3f6fa0", "#c5523a", "#e4e1d8"][i % 3]!, { gloss: 0.15 }); }
  for (const [x, Z] of [[1.42, 0.35], [1.38, 1.0]] as const) q.turned(x, 0.78, Z, [[0.24, 0], [0.27, 0.12], [0.28, 0.42], [0.27, 0.72], [0.24, 0.84], [0.22, 0.85], [0, 0.85]], Z > 0.5 ? "#2f6fb0" : "#3a7a52", { seg: 14, gloss: 0.3 });
  coil(q, -0.5, 0.79, 1.95, 0.3, "#c9b27a"); coil(q, 0.7, 1.51, 5.0, 0.24, "#3f7f9a"); q.pad(-1.0, 0.92, 2.0, 1.0, 0.36, 0.8, "#3a6f62", { hard: 3, bend: p => [p[0], p[1] + 0.04 * Math.sin(p[0] * 13) + 0.04 * Math.sin(p[2] * 19), p[2]] });
  q.k.box(0.72, 1.625, -5.85, 0.9, 0.02, 1.4, "#a8402f"); for (const Z of [-6.3, -5.5]) q.pad(1.12, 1.78, Z, 0.22, 0.3, 0.7, Z < -6 ? "#c9a24a" : "#7d2f2a", { hard: 5 }); q.turned(0.62, 1.64, -5.6, [[0.16, 0], [0.17, 0.02], [0, 0.021]], "#cfd2d2", { gloss: 0.9, seg: 14 }); q.turned(0.62, 1.66, -5.6, [[0.05, 0], [0.065, 0.06], [0.04, 0.13], [0.02, 0.17], [0, 0.18]], "#c9a24a", { gloss: 0.9, seg: 10 });
  const half = (Z: number) => rail(Math.min(1, Math.max(0, (Z - Z0) / L))) - 0.1;
  return { wheel: { at: [0, 2.42, -4.86], tilt: 0.06, radius: 0.36, lock: 4.2 }, drive: null, lid: [-5.6, -3.8, -1.8, 0, 2, 4.2, 5.4].map(Z => ({ z: Z, half: half(Z) })), lidY: 1.38,
    lamps: [{ at: [1.75, 2.1, 3.4], colour: "red", size: 0.4 }, { at: [-1.75, 2.1, 3.4], colour: "green", size: 0.4 }, { at: [0, 9.5, 1.84], colour: "white", size: 0.6 }, { at: [0.95, 3.6, -3.6], colour: "warm", size: 1.3 }, { at: [-0.95, 3.6, -5.6], colour: "warm", size: 1.3 }, { at: [0, 2.05, -1.2], colour: "warm", size: 1.5 }],
    board: { z: -0.9, rail: 1.5, half: 2.15, floor: 0.78, by: [[1.05, -1.0], [1.22, -3.1], [1.05, -3.75], [0.6, -5.2]] }, climb: { at: [2.1, 1.55, 0.3], out: [1, 0], by: [[1.35, 0.78, 0.3], [1.05, 0.78, -1.0], [1.22, 0.78, -3.1], [1.05, 1.11, -3.62], [1.02, 1.36, -3.86], [0.85, 1.62, -4.4], [0.5, 1.62, -5.35]] }, bow: [0, 3.35, 5.7] };
}

/** the bars of a jet ski, or a wheel, in its own frame (its middle at 0, turning about +z before it's tipped) */
function helmOf(q: Shapes, kind: BoatKind, c: BoatLook): void {
  if (kind === "jetski") { q.tube([[-0.38, 0.02, -0.07], [-0.2, 0.015, 0], [0, 0, 0.02], [0.2, 0.015, 0], [0.38, 0.02, -0.07]], 0.013, BLACK, { gloss: 0.4 }); for (const e of [-1, 1]) q.tube([[e * 0.25, 0.018, -0.022], [e * 0.39, 0.021, -0.076]], 0.019, "#2f3338", { gloss: 0.05, seg: 8 }); q.pad(0, 0, 0, 0.26, 0.1, 0.14, c.hull, { hard: 4, gloss: 0.6 }); q.tube([[0, -0.02, 0.02], [0, -0.05, 0.3]], 0.045, BLACK); return; }
  if (kind === "dhow") { q.wheel(0.36, "#7a4f2b", 8, { handles: true, hub: "#c9a24a", spoke: "#8a5c34", thick: 0.024, gloss: 0.3 }); q.tube([[0, 0, 0], [0, 0, 0.24]], 0.03, "#c9a24a", { gloss: 0.7 }); return; }
  q.wheel(kind === "skiff" ? 0.19 : 0.185, kind === "skiff" ? "#202326" : c.accent, kind === "skiff" ? 3 : 3, { hub: "#23272b", spoke: STEEL, gloss: 0.35 }); q.tube([[0, 0, 0.01], [0, -0.02, 0.26]], 0.024, BLACK);
}
/** see-through: the speedboat's screen, the skiff's, the jet ski's */
function glassOf(q: Shapes, kind: BoatKind): void {
  const T = "#bcd3d8";
  if (kind === "speedboat") q.skin((u, v) => { const a = (u - 0.5) * 2, x = -a * 1.03, top = 1.36 - 0.2 * Math.abs(a) ** 3, foot = 0.98 - 0.06 * Math.abs(a) ** 3; return [x * mix(1.0, 1, v), mix(foot, top, v), 1.28 - 1.05 * Math.abs(a) ** 2.6 + 0.24 * (1 - v)]; }, 24, 4, T, { both: false, gloss: 1 });
  if (kind === "skiff") q.k.quad([0.29, 0.98, 0.18], [-0.29, 0.98, 0.18], [-0.27, 1.4, 0.09], [0.27, 1.4, 0.09], T, { gloss: 1 });
  if (kind === "jetski") q.skin((u, v) => { const a = (u - 0.5) * 2; return [-a * mix(0.24, 0.17, v), mix(0.84, 1.05, v), 0.62 - 0.26 * a * a - 0.12 * v]; }, 12, 4, "#3a4a50", { gloss: 1 });
}

const BUILD = { speedboat, jetski, dhow } as const;
export function hull(k: Kit, kind: BoatKind, look: number, fine = 1): BoatShape {
  const c = LOOKS[kind][look % LOOKS[kind].length]!, q = new Shapes(k, fine);
  return kind === "skiff" ? skiff(q, c, look) : BUILD[kind](q, c);
}
export function helm(k: Kit, kind: BoatKind, look: number): void { helmOf(new Shapes(k), kind, LOOKS[kind][look % LOOKS[kind].length]!); }
/** A boat's hull, or one of its parts, made a piece at a time, for between frames: what it leaves is the whole of it. */
export function making(kind: BoatKind, look: number, fine: number): Generator<void, THREE.BufferGeometry, void> { const c = LOOKS[kind][look % LOOKS[kind].length]!; return pieces(q => { if (kind === "skiff") skiff(q, c, look); else BUILD[kind](q, c); }, fine); }
export function makingPart(name: "helm" | "drive" | "glass", kind: BoatKind, look: number): Generator<void, THREE.BufferGeometry, void> {
  const c = LOOKS[kind][look % LOOKS[kind].length]!; return pieces(q => { if (name === "helm") helmOf(q, kind, c); else if (name === "glass") glassOf(q, kind); else driveOf(q, kind, look); }, 1);
}
function* pieces(draw: (q: Shapes) => void, fine: number): Generator<void, THREE.BufferGeometry, void> {
  // (what a Kit's asked for is written down, and played to real ones at the end, a few pieces to each)
  const said: ((k: Kit) => void)[] = [], notes = new Proxy({}, { get: (_t, name: string) => (...a: unknown[]) => { said.push(k => { (k as unknown as Record<string, (...a: unknown[]) => void>)[name]!(...a); }); } }) as unknown as Kit;
  const q = new Shapes(notes, fine); q.later = []; draw(q); const jobs = q.later; q.later = null; yield;
  for (const job of jobs) { const run = job(); if (run) yield* run; yield; }
  const parts: THREE.BufferGeometry[] = []; for (let i = 0; i < said.length;) { const end = performance.now() + 0.7; parts.push(Kit.geometry(k => { do said[i++]!(k); while (i < said.length && performance.now() < end); })); yield; }
  if (parts.length < 2) return parts[0] ?? new THREE.BufferGeometry(); const all = new THREE.BufferGeometry(), total = parts.reduce((n, p) => n + p.getAttribute("position").count, 0);
  for (const name of Object.keys(parts[0]!.attributes)) {
    const a0 = parts[0]!.getAttribute(name) as THREE.BufferAttribute, to = new (a0.array.constructor as new (n: number) => Float32Array)(total * a0.itemSize); let at = 0; for (const p of parts) { const a = p.getAttribute(name).array; to.set(a, at); at += a.length; } all.setAttribute(name, new THREE.BufferAttribute(to, a0.itemSize, a0.normalized)); yield;
  }
  const idx = new (total > 65535 ? Uint32Array : Uint16Array)(parts.reduce((n, p) => n + p.index!.count, 0)); let i = 0, base = 0; for (const p of parts) { const a = p.index!.array; for (let j = 0; j < a.length; j++) idx[i++] = a[j]! + base; base += p.getAttribute("position").count; yield; } all.setIndex(new THREE.BufferAttribute(idx, 1)); yield;
  all.boundingSphere = new THREE.Sphere().makeEmpty(); for (const p of parts) { if (!p.boundingSphere) p.computeBoundingSphere(); all.boundingSphere.union(p.boundingSphere!); yield; } return all;
}
export function drive(k: Kit, kind: BoatKind, look: number): void { driveOf(new Shapes(k), kind, look); }
/** a wheel's rim and spokes as hands feel them, its own frame (a dhow's without the handles past its rim: they take the rim between them) */
const RIMS = new Map<BoatKind, THREE.BufferGeometry>();
export function rimFor(kind: BoatKind): THREE.BufferGeometry { let g = RIMS.get(kind); if (!g) RIMS.set(kind, g = Kit.geometry(k => { const q = new Shapes(k); if (kind === "dhow") q.wheel(0.36, BLACK, 8, { hub: BLACK, spoke: BLACK, thick: 0.024 }); else helmOf(q, kind, LOOKS[kind][0]!); })); return g; }
function driveOf(q: Shapes, kind: BoatKind, look: number): void { if (kind === "skiff") outboard(q, LOOKS.skiff[look % LOOKS.skiff.length]!.trim); else if (kind === "speedboat") leg(q); }
export function glass(k: Kit, kind: BoatKind): void { glassOf(new Shapes(k), kind); }
const SHAPES = new Map<BoatKind, BoatShape>(), NOTHING = new Proxy({}, { get: () => () => undefined }) as unknown as Kit;
/** what the game needs to know of a boat's shape, without drawing it (its pieces are only put by) */
export function shapeOf(kind: BoatKind): BoatShape { let s = SHAPES.get(kind); if (!s) { const q = new Shapes(NOTHING, 0.1); q.later = []; const c = LOOKS[kind][0]!; SHAPES.set(kind, s = kind === "skiff" ? skiff(q, c, 0) : BUILD[kind](q, c)); } return s!; }
