import * as THREE from "three";
import type { FishId } from "./fish";

/**
 * The fish, each in its own shape and colours: a body lofted from the outline of its back and belly, its fins as it carries them, and its skin
 * painted (scales, gill cover, eye, and whatever marks it's known by). A metre long as made, its mouth at the middle of things and its tail
 * behind it (−z), its back up. All drawn here: nothing's downloaded.
 */
type Line = readonly (readonly [t: number, y: number])[];
interface Fin { from: number; to: number; /** height along it, of the fish's length */ high: Line; /** how far it's swept back */ sweep?: number }
interface Look {
  /** the outline, over and under the line from mouth to tail, of its length (the body's end is at 0.8, the tail fin after it) */
  back: Line; belly: Line; /** half how thick it is at the thickest */ thick: number;
  dorsal: readonly Fin[]; anal: readonly Fin[]; pelvic: number; pectoral: readonly [long: number, high: number];
  /** the tail fin: half its spread, how forked (−0.3 rounded or pointed, 0 straight, 1 a sickle), and how long */
  tail: readonly [span: number, fork: number, long: number];
  eye: readonly [t: number, up: number, size: number]; iris: string;
  /** back, side, belly; the fins (dorsal, those under it, tail, pectoral) */
  skin: readonly [string, string, string]; fins: readonly [string, string, string, string];
  scales: number; marks: (g: CanvasRenderingContext2D, w: number, h: number, r: () => number) => void;
  barbels?: boolean; finlets?: boolean;
}
const none = (): void => {};
const dots = (color: string, n: number, size: readonly [number, number], where: readonly [u0: number, u1: number, v0: number, v1: number]) => (g: CanvasRenderingContext2D, w: number, h: number, r: () => number): void => {
  g.fillStyle = color; for (let i = 0; i < n; i++) { const s = size[0] + (size[1] - size[0]) * r(); g.beginPath(); g.ellipse(w * (where[0] + (where[1] - where[0]) * r()), h * (where[2] + (where[3] - where[2]) * r()), s, s * 0.85, 0, 0, 7); g.fill(); }
};
const LOOKS: Record<FishId, Look> = {
  hamour: { back: [[0, 0.008], [0.06, 0.05], [0.18, 0.115], [0.32, 0.15], [0.5, 0.135], [0.68, 0.085], [0.8, 0.058]], belly: [[0, 0.02], [0.05, 0.05], [0.16, 0.1], [0.32, 0.128], [0.5, 0.118], [0.66, 0.075], [0.8, 0.056]], thick: 0.085,
    dorsal: [{ from: 0.27, to: 0.74, high: [[0, 0.03], [0.12, 0.062], [0.5, 0.05], [0.62, 0.058], [0.85, 0.078], [1, 0.03]] }], anal: [{ from: 0.57, to: 0.72, high: [[0, 0.03], [0.5, 0.085], [1, 0.03]] }], pelvic: 0.1, pectoral: [0.15, 0.1], tail: [0.098, -0.28, 0.17],
    eye: [0.125, 0.5, 0.021], iris: "#b98a3c", skin: ["#5c4a36", "#8a745a", "#cbbda4"], fins: ["#6d5a44", "#5a4a3a", "#5f4e3c", "#84694a"], scales: 30, marks: (g, w, h, r) => {
      g.globalAlpha = 0.24; g.fillStyle = "#2e2319"; for (const u of [0.26, 0.4, 0.55, 0.7, 0.92]) { g.beginPath(); g.ellipse(w * u, h * 0.26, w * 0.045, h * 0.32, 0.25, 0, 7); g.fill(); } g.globalAlpha = 0.85; dots("#a8501f", 150, [2.2, 4.4], [0.02, 0.98, 0.06, 0.78])(g, w, h, r); g.globalAlpha = 1; } },
  zubaidi: { back: [[0, 0.022], [0.05, 0.075], [0.16, 0.19], [0.32, 0.275], [0.46, 0.27], [0.62, 0.15], [0.74, 0.05], [0.8, 0.032]], belly: [[0, 0.02], [0.05, 0.07], [0.16, 0.18], [0.32, 0.27], [0.46, 0.268], [0.62, 0.15], [0.74, 0.05], [0.8, 0.032]], thick: 0.052,
    dorsal: [{ from: 0.4, to: 0.76, high: [[0, 0.02], [0.14, 0.13], [0.3, 0.09], [0.6, 0.045], [1, 0.012]], sweep: 0.14 }], anal: [{ from: 0.4, to: 0.76, high: [[0, 0.02], [0.14, 0.17], [0.3, 0.1], [0.6, 0.045], [1, 0.012]], sweep: 0.18 }], pelvic: 0, pectoral: [0.2, 0.07], tail: [0.17, 0.72, 0.2],
    eye: [0.085, 0.52, 0.017], iris: "#c9ccd0", skin: ["#8f9aa8", "#ccd4dc", "#eef1f3"], fins: ["#9da6b0", "#aeb6be", "#a4acb5", "#c0c7cd"], scales: 0, marks: (g, w, h, r) => { g.globalAlpha = 0.28; dots("#77828f", 240, [0.8, 1.6], [0.1, 0.98, 0, 0.6])(g, w, h, r); g.globalAlpha = 1; } },
  safi: { back: [[0, 0.012], [0.05, 0.045], [0.16, 0.115], [0.34, 0.17], [0.5, 0.165], [0.68, 0.085], [0.77, 0.032], [0.8, 0.03]], belly: [[0, 0.014], [0.05, 0.045], [0.16, 0.115], [0.34, 0.165], [0.5, 0.155], [0.68, 0.08], [0.77, 0.032], [0.8, 0.03]], thick: 0.058,
    dorsal: [{ from: 0.2, to: 0.74, high: [[0, 0.03], [0.1, 0.07], [0.6, 0.066], [0.8, 0.07], [1, 0.02]] }], anal: [{ from: 0.46, to: 0.74, high: [[0, 0.03], [0.15, 0.065], [0.7, 0.06], [1, 0.02]] }], pelvic: 0.085, pectoral: [0.13, 0.055], tail: [0.105, 0.3, 0.18],
    eye: [0.1, 0.58, 0.02], iris: "#c9b05a", skin: ["#5d6146", "#8b8d6c", "#cfcdb4"], fins: ["#7a7a58", "#8a8862", "#7f7f60", "#a29d72"], scales: 0, marks: (g, w, h, r) => { g.globalAlpha = 0.75; dots("#dfe3d4", 260, [1.2, 2.6], [0.12, 0.98, 0.05, 0.85])(g, w, h, r); g.globalAlpha = 0.35; g.fillStyle = "#33351f"; g.beginPath(); g.ellipse(w * 0.27, h * 0.24, 13, 17, 0, 0, 7); g.fill(); g.globalAlpha = 1; } },
  sheim: { back: [[0, 0.012], [0.05, 0.06], [0.14, 0.155], [0.28, 0.225], [0.42, 0.215], [0.6, 0.125], [0.74, 0.05], [0.8, 0.045]], belly: [[0, 0.018], [0.05, 0.05], [0.16, 0.115], [0.32, 0.155], [0.48, 0.148], [0.62, 0.1], [0.74, 0.048], [0.8, 0.044]], thick: 0.068,
    dorsal: [{ from: 0.24, to: 0.71, high: [[0, 0.03], [0.2, 0.078], [0.6, 0.062], [0.85, 0.05], [1, 0.02]] }], anal: [{ from: 0.55, to: 0.7, high: [[0, 0.03], [0.25, 0.07], [1, 0.025]] }], pelvic: 0.12, pectoral: [0.24, 0.07], tail: [0.125, 0.42, 0.19],
    eye: [0.12, 0.62, 0.022], iris: "#d8c25c", skin: ["#6f7d85", "#b6c0c4", "#e9ecea"], fins: ["#8a8f8a", "#e0b93a", "#dcb63e", "#d9c784"], scales: 40, marks: (g, w, h) => { g.globalAlpha = 0.5; g.fillStyle = "#23282b"; g.beginPath(); g.ellipse(w * 0.27, h * 0.25, 7, 15, 0, 0, 7); g.fill(); g.globalAlpha = 0.13; for (let i = 0; i < 9; i++) g.fillRect(w * 0.3, h * (0.1 + i * 0.075), w * 0.66, 3); g.globalAlpha = 1; } },
  nagroor: { back: [[0, 0.012], [0.05, 0.048], [0.15, 0.115], [0.3, 0.178], [0.45, 0.165], [0.62, 0.1], [0.74, 0.052], [0.8, 0.046]], belly: [[0, 0.018], [0.05, 0.04], [0.16, 0.088], [0.32, 0.128], [0.5, 0.12], [0.64, 0.082], [0.75, 0.048], [0.8, 0.045]], thick: 0.066,
    dorsal: [{ from: 0.25, to: 0.73, high: [[0, 0.03], [0.18, 0.09], [0.55, 0.05], [0.66, 0.062], [1, 0.03]] }], anal: [{ from: 0.58, to: 0.71, high: [[0, 0.03], [0.22, 0.085], [1, 0.03]] }], pelvic: 0.11, pectoral: [0.2, 0.065], tail: [0.112, 0.16, 0.17],
    eye: [0.115, 0.6, 0.021], iris: "#c6a45a", skin: ["#76808a", "#bcc5c8", "#eceeea"], fins: ["#8b8f8d", "#c9b98d", "#9b9d93", "#cbbf9c"], scales: 38, marks: (g, w, h, r) => { g.globalAlpha = 0.4; g.fillStyle = "#4a5157"; for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.ellipse(w * (0.28 + i * 0.09 + 0.008 * r()), h * (0.1 + j * 0.095), 5, 6.5, 0, 0, 7); g.fill(); } g.globalAlpha = 1; } },
  shari: { back: [[0, 0.01], [0.05, 0.05], [0.15, 0.128], [0.28, 0.182], [0.44, 0.17], [0.62, 0.095], [0.74, 0.045], [0.8, 0.04]], belly: [[0, 0.02], [0.05, 0.042], [0.16, 0.086], [0.32, 0.128], [0.48, 0.125], [0.64, 0.08], [0.75, 0.043], [0.8, 0.04]], thick: 0.064,
    dorsal: [{ from: 0.27, to: 0.73, high: [[0, 0.03], [0.2, 0.066], [0.6, 0.055], [0.8, 0.062], [1, 0.022]] }], anal: [{ from: 0.57, to: 0.72, high: [[0, 0.03], [0.4, 0.06], [1, 0.025]] }], pelvic: 0.105, pectoral: [0.19, 0.06], tail: [0.12, 0.42, 0.18],
    eye: [0.175, 0.66, 0.022], iris: "#d3b452", skin: ["#6d6a3c", "#a79f63", "#e2dcc0"], fins: ["#a08f58", "#c3b27e", "#a4935c", "#d2c089"], scales: 34, marks: (g, w, h, r) => { g.fillStyle = "#9fd0dc"; for (let i = 0; i < 21; i++) for (let j = 0; j < 7; j++) { if (r() < 0.25) continue; g.globalAlpha = 0.6 + 0.3 * r(); g.beginPath(); g.arc(w * (0.29 + i * 0.034 + (j % 2) * 0.017), h * (0.1 + j * 0.088), 2.1, 0, 7); g.fill(); } g.globalAlpha = 0.7; g.strokeStyle = "#8fc2d4"; g.lineWidth = 2.4; for (const v of [0.4, 0.5, 0.6]) { g.beginPath(); g.moveTo(w * 0.03, h * (v + 0.05)); g.lineTo(w * 0.15, h * v); g.stroke(); } g.globalAlpha = 1; } },
  sobaity: { back: [[0, 0.01], [0.05, 0.05], [0.15, 0.125], [0.3, 0.18], [0.46, 0.165], [0.62, 0.1], [0.74, 0.048], [0.8, 0.044]], belly: [[0, 0.02], [0.05, 0.046], [0.16, 0.1], [0.32, 0.142], [0.48, 0.135], [0.64, 0.085], [0.75, 0.046], [0.8, 0.043]], thick: 0.07,
    dorsal: [{ from: 0.27, to: 0.72, high: [[0, 0.025], [0.22, 0.062], [0.7, 0.048], [1, 0.02]] }], anal: [{ from: 0.58, to: 0.71, high: [[0, 0.03], [0.3, 0.055], [1, 0.022]] }], pelvic: 0.11, pectoral: [0.23, 0.065], tail: [0.13, 0.46, 0.19],
    eye: [0.125, 0.6, 0.019], iris: "#b9b7a4", skin: ["#57636c", "#a5b0b6", "#e4e8e8"], fins: ["#535c62", "#5c646a", "#4d565c", "#9aa3a7"], scales: 42, marks: (g, w, h) => { g.globalAlpha = 0.45; g.fillStyle = "#20272b"; g.beginPath(); g.ellipse(w * 0.27, h * 0.28, 6, 12, 0, 0, 7); g.fill(); g.globalAlpha = 1; } },
  nuwaibi: { back: [[0, 0.012], [0.05, 0.04], [0.16, 0.082], [0.32, 0.112], [0.5, 0.098], [0.68, 0.055], [0.8, 0.036]], belly: [[0, 0.02], [0.05, 0.04], [0.18, 0.074], [0.34, 0.096], [0.5, 0.088], [0.66, 0.056], [0.8, 0.034]], thick: 0.055,
    dorsal: [{ from: 0.25, to: 0.41, high: [[0, 0.02], [0.3, 0.085], [1, 0.012]] }, { from: 0.42, to: 0.77, high: [[0, 0.03], [0.2, 0.05], [0.85, 0.045], [1, 0.02]] }], anal: [{ from: 0.62, to: 0.69, high: [[0, 0.03], [0.4, 0.07], [1, 0.03]] }], pelvic: 0.1, pectoral: [0.14, 0.05], tail: [0.07, -0.42, 0.17],
    eye: [0.095, 0.62, 0.017], iris: "#cdb45e", skin: ["#8a7f63", "#ccc8b6", "#f0eee4"], fins: ["#8d8468", "#cbb88a", "#9c8f6c", "#d3c39a"], scales: 48, marks: (g, w, h) => { g.globalAlpha = 0.16; g.strokeStyle = "#584c30"; g.lineWidth = 2.4; for (let i = 0; i < 26; i++) { g.beginPath(); g.moveTo(w * (0.27 + i * 0.027), h * 0.42); g.lineTo(w * (0.305 + i * 0.027), h * 0.04); g.stroke(); } g.globalAlpha = 1; } },
  maid: { back: [[0, 0.02], [0.04, 0.042], [0.12, 0.066], [0.3, 0.098], [0.5, 0.096], [0.68, 0.06], [0.8, 0.042]], belly: [[0, 0.018], [0.04, 0.04], [0.14, 0.076], [0.32, 0.108], [0.5, 0.102], [0.68, 0.06], [0.8, 0.042]], thick: 0.066,
    dorsal: [{ from: 0.36, to: 0.46, high: [[0, 0.03], [0.2, 0.085], [1, 0.012]] }, { from: 0.58, to: 0.69, high: [[0, 0.03], [0.25, 0.07], [1, 0.03]] }], anal: [{ from: 0.56, to: 0.69, high: [[0, 0.03], [0.25, 0.068], [1, 0.025]] }], pelvic: 0.09, pectoral: [0.12, 0.05], tail: [0.12, 0.5, 0.2],
    eye: [0.075, 0.52, 0.018], iris: "#cfc48a", skin: ["#6d7a78", "#bcc7c6", "#f0f2ee"], fins: ["#8d9591", "#d9cda0", "#9aa39c", "#d8d2ac"], scales: 34, marks: (g, w, h) => { g.globalAlpha = 0.16; g.fillStyle = "#3f4a4c"; for (let i = 0; i < 6; i++) g.fillRect(w * 0.22, h * (0.1 + i * 0.095), w * 0.75, 4); g.globalAlpha = 1; } },
  kanad: { back: [[0, 0.004], [0.06, 0.032], [0.16, 0.066], [0.32, 0.09], [0.5, 0.083], [0.68, 0.045], [0.78, 0.018], [0.8, 0.016]], belly: [[0, 0.008], [0.06, 0.036], [0.18, 0.072], [0.34, 0.092], [0.5, 0.086], [0.68, 0.045], [0.78, 0.018], [0.8, 0.016]], thick: 0.05,
    dorsal: [{ from: 0.24, to: 0.5, high: [[0, 0.03], [0.15, 0.048], [0.8, 0.026], [1, 0.008]] }, { from: 0.51, to: 0.6, high: [[0, 0.02], [0.35, 0.082], [1, 0.012]], sweep: 0.05 }], anal: [{ from: 0.52, to: 0.61, high: [[0, 0.02], [0.35, 0.08], [1, 0.012]], sweep: 0.05 }], pelvic: 0.045, pectoral: [0.11, 0.035], tail: [0.15, 0.86, 0.19],
    eye: [0.085, 0.52, 0.014], iris: "#c2c9cc", skin: ["#2f4d63", "#a9b9c2", "#eef1f1"], fins: ["#39505f", "#b9c3c7", "#2c414e", "#4b5f6b"], scales: 0, finlets: true, marks: (g, w, h, r) => { g.globalAlpha = 0.5; g.strokeStyle = "#3f5663"; g.lineWidth = 4; for (let i = 0; i < 40; i++) { const u = 0.25 + i * 0.0183; g.beginPath(); g.moveTo(w * u, h * 0.24); g.quadraticCurveTo(w * (u + 0.008), h * 0.42, w * (u - 0.004), h * (0.56 + 0.12 * r())); g.stroke(); } g.globalAlpha = 1; } },
  chim: { back: [[0, 0.018], [0.05, 0.042], [0.14, 0.072], [0.26, 0.105], [0.42, 0.092], [0.62, 0.058], [0.74, 0.036], [0.8, 0.034]], belly: [[0, 0.02], [0.05, 0.036], [0.16, 0.062], [0.32, 0.088], [0.48, 0.082], [0.64, 0.055], [0.75, 0.034], [0.8, 0.032]], thick: 0.075,
    dorsal: [{ from: 0.27, to: 0.36, high: [[0, 0.06], [0.25, 0.125], [1, 0.03]] }, { from: 0.6, to: 0.68, high: [[0, 0.01], [0.6, 0.035], [1, 0.012]] }], anal: [{ from: 0.56, to: 0.69, high: [[0, 0.03], [0.35, 0.062], [1, 0.02]] }], pelvic: 0.08, pectoral: [0.13, 0.05], tail: [0.135, 0.68, 0.19],
    eye: [0.1, 0.5, 0.013], iris: "#a8a06a", skin: ["#4d4b45", "#8b887c", "#e2ded2"], fins: ["#5e5b52", "#8c8678", "#625f55", "#6b675c"], scales: 0, marks: none, barbels: true },
};

const at = (l: Line, t: number): number => { let i = 1; while (i < l.length - 1 && l[i]![0] < t) i++; const a = l[i - 1]!, b = l[i]!, u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0] || 1))), p = l[Math.max(0, i - 2)]!, q = l[Math.min(l.length - 1, i + 1)]!, h = b[0] - a[0], m0 = i > 1 ? ((b[1] - p[1]) / (b[0] - p[0])) * h : (b[1] - a[1]) * 1.6, m1 = i < l.length - 1 ? ((q[1] - a[1]) / (q[0] - a[0])) * h : b[1] - a[1], u2 = u * u, u3 = u2 * u; return a[1] * (2 * u3 - 3 * u2 + 1) + m0 * (u3 - 2 * u2 + u) + b[1] * (3 * u2 - 2 * u3) + m1 * (u3 - u2); };
const END = 0.8, SKIN = 0.75, seeded = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

/** Its shape: `fine` for one in the hand, else for one among others. */
export function fishGeometry(id: FishId, fine = true): THREE.BufferGeometry {
  const L = LOOKS[id], pos: number[] = [], uv: number[] = [], idx: number[] = [], NT = fine ? 24 : 11, NR = fine ? 16 : 8;
  const put = (x: number, y: number, t: number, u: number, v: number): number => { pos.push(x, y, -t); uv.push(u, 1 - v); return pos.length / 3 - 1; };
  const ts = Array.from({ length: NT + 1 }, (_, i) => END * (0.45 * (i / NT) + 0.55 * (i / NT) ** 1.7));
  // the body: thickest a third of the way along, thinning to the tail's root
  for (const t of ts) { const up = Math.max(0.002, at(L.back, t)), dn = Math.max(0.002, at(L.belly, t)), w = L.thick * Math.min(1, (0.16 + t / 0.17) ** 0.8, 1 - 0.86 * Math.max(0, (t - 0.32) / (END - 0.32)) ** 1.25); for (let j = 0; j <= NR; j++) { const a = (j / NR) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), half = j <= NR / 2 ? j / (NR / 2) : 2 - j / (NR / 2); put(w * Math.sign(s) * Math.abs(s) ** 0.85, (c > 0 ? up : dn) * c, t, (t / END) * 0.998, (0.004 + half * 0.992) * SKIN); } }
  for (let i = 0; i < NT; i++) for (let j = 0; j < NR; j++) { const a = i * (NR + 1) + j, b = a + NR + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  { const m = put(0, 0, -0.004, 0.002, SKIN * 0.5); for (let j = 0; j < NR; j++) idx.push(m, j + 1, j); }
  // a fin: a strip from its root out to its edge, in its own part of the picture (`c`: which)
  const strip = (c: number, pts: { a: readonly [number, number, number]; b: readonly [number, number, number] }[]): void => { const n0 = pos.length / 3; pts.forEach((p, i) => { const u = (c + 0.04 + 0.92 * (i / (pts.length - 1))) / 4; put(p.a[0], p.a[1], p.a[2], u, 0.98); put(p.b[0], p.b[1], p.b[2], u, 0.79); }); for (let i = 0; i + 1 < pts.length; i++) { const a = n0 + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } };
  const n = fine ? 12 : 5, along = (f: Fin, o: 1 | -1, c: number): void => strip(c, Array.from({ length: n + 1 }, (_, i) => { const q = i / n, t = f.from + (f.to - f.from) * q, r = o * (at(o > 0 ? L.back : L.belly, t) * 0.94), h = at(f.high, q); return { a: [0, r, t], b: [0, r + o * h, t + h * 0.45 + (f.sweep ?? 0) * (h / 0.1) * 0.5] }; }));
  for (const f of L.dorsal) along(f, 1, 0); for (const f of L.anal) along(f, -1, 1);
  if (L.finlets && fine) for (let i = 0; i < 7; i++) for (const o of [1, -1] as const) { const t = 0.62 + i * 0.023, r = o * at(o > 0 ? L.back : L.belly, t) * 0.92; strip(0, [{ a: [0, r, t], b: [0, r + o * 0.012, t + 0.01] }, { a: [0, r, t + 0.012], b: [0, r + o * 0.004, t + 0.024] }]); }
  { const [span, fork, long] = L.tail, root = at(L.back, END), m = fine ? 14 : 6; strip(2, Array.from({ length: m + 1 }, (_, i) => { const q = (i / m) * 2 - 1, s = Math.abs(q), reach = long * (fork >= 0 ? 1 - fork * 0.72 * (1 - s ** 1.2) : 1 + fork * s ** 2.1); return { a: [0, q * root * 0.96, END - 0.012], b: [0, Math.sign(q) * span * s ** (fork > 0.5 ? 0.8 : 0.72), END + reach] }; })); }
  // the pair behind the gills, and the pair under them, folded back along it
  for (const o of [1, -1] as const) {
    const [pl, ph] = L.pectoral, t0 = 0.275, y0 = -at(L.belly, t0) * 0.28, x0 = o * L.thick * 0.95, k = fine ? 6 : 3; strip(3, Array.from({ length: k + 1 }, (_, i) => { const q = i / k; return { a: [x0, y0 + (q - 0.5) * ph * 0.32, t0], b: [x0 + o * pl * 0.3, y0 + (q - 0.5) * ph - 0.02 * q, t0 + pl * (0.55 + 0.45 * Math.sin(Math.PI * (0.32 + 0.5 * (1 - q))))] }; }));
    if (L.pelvic) { const t1 = 0.32, y1 = -at(L.belly, t1) * 0.9, w = o * L.thick * 0.3; strip(1, Array.from({ length: 4 }, (_, i) => { const q = i / 3; return { a: [w, y1, t1 + q * 0.03], b: [w + o * L.pelvic * 0.25, y1 - L.pelvic * (0.42 - 0.24 * q), t1 + 0.02 + L.pelvic * (0.95 - 0.35 * q)] }; })); }
    if (L.barbels && fine) for (const [s, l] of [[0.6, 0.2], [0.9, 0.12], [0.35, 0.09]] as const) strip(0, Array.from({ length: 6 }, (_, i) => { const q = i / 5, x = o * (L.thick * 0.5 * s + l * 0.32 * q), y = -0.012 - l * 0.55 * q * q, t = 0.02 + l * 0.8 * q; return { a: [x, y, t], b: [x, y + 0.0035 * (1.2 - q), t] }; }));
    // the eye, standing a little proud
    { const [t, up, size] = L.eye, y = at(L.back, t) * up * 0.72, w = L.thick * Math.min(1, (0.16 + t / 0.17) ** 0.8) * Math.sqrt(Math.max(0.2, 1 - (up * 0.72) ** 2)) ** 0.85, q = fine ? 10 : 6, u = t / END, v = SKIN * (Math.acos(up * 0.72) / Math.PI), m = put(o * (w + size * 0.34), y, t, u, v), r = pos.length / 3; for (let i = 0; i < q; i++) { const a = (i / q) * Math.PI * 2; put(o * (w - size * 0.12), y + Math.sin(a) * size, t + Math.cos(a) * size, u + (Math.cos(a) * size) / END, v - ((Math.sin(a) * size) / (at(L.back, t) * 2)) * SKIN * 0.9); } for (let i = 0; i < q; i++) { const a = r + i, b = r + ((i + 1) % q); if (o > 0) idx.push(m, b, a); else idx.push(m, a, b); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // (the body's seam along its back smoothed over)
  const N = g.getAttribute("normal"); for (let i = 0; i <= NT; i++) { const a = i * (NR + 1), b = a + NR, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); }
  return g;
}

const W = 512, H = 256;
/** Its skin, painted. */
export function paintFish(id: FishId, g: CanvasRenderingContext2D): void {
  const L = LOOKS[id], r = seeded(id.length * 7919 + id.charCodeAt(0) * 131 + id.charCodeAt(1)), h = H * SKIN; g.save(); g.beginPath(); g.rect(0, 0, W, h); g.clip();
  const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, L.skin[0]); f.addColorStop(0.2, L.skin[0]); f.addColorStop(0.46, L.skin[1]); f.addColorStop(0.74, L.skin[2]); f.addColorStop(1, L.skin[2]); g.fillStyle = f; g.fillRect(0, 0, W, h);
  // (mottled a little, so no two fingers' breadths of it are alike)
  for (let i = 0; i < 500; i++) { g.globalAlpha = 0.05 + 0.05 * r(); g.fillStyle = r() < 0.5 ? "#ffffff" : "#20262a"; g.beginPath(); g.ellipse(W * r(), h * r(), 4 + 14 * r(), 2 + 5 * r(), 0, 0, 7); g.fill(); } g.globalAlpha = 1;
  if (L.scales) { const s = (W * 0.76) / L.scales; g.lineWidth = 1; for (let i = 0; i <= L.scales; i++) for (let j = 0; j * s * 0.8 < h; j++) { const x = W * 0.25 + i * s + (j % 2) * s * 0.5, y = j * s * 0.8; g.strokeStyle = "rgba(20,26,30,0.26)"; g.beginPath(); g.arc(x, y, s * 0.62, -1.2, 1.2); g.stroke(); g.strokeStyle = "rgba(255,255,255,0.2)"; g.beginPath(); g.arc(x - 1.4, y, s * 0.6, -0.9, 0.6); g.stroke(); } }
  L.marks(g, W, h, r);
  // the line along its side, the gill cover, the mouth, the eye
  g.strokeStyle = "rgba(30,34,36,0.42)"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(W * 0.27, h * 0.33); g.quadraticCurveTo(W * 0.55, h * 0.3, W * 0.99, h * 0.5); g.stroke();
  g.strokeStyle = "rgba(24,22,20,0.5)"; g.lineWidth = 3; g.beginPath(); g.moveTo(W * 0.225, h * 0.2); g.quadraticCurveTo(W * 0.3, h * 0.52, W * 0.2, h * 0.9); g.stroke(); g.strokeStyle = "rgba(24,22,20,0.22)"; g.lineWidth = 2; g.beginPath(); g.moveTo(W * 0.165, h * 0.3); g.quadraticCurveTo(W * 0.21, h * 0.55, W * 0.15, h * 0.82); g.stroke();
  g.strokeStyle = "rgba(40,20,18,0.8)"; g.lineWidth = 3.4; g.beginPath(); g.moveTo(0, h * 0.52); g.lineTo(W * (id === "hamour" ? 0.095 : id === "zubaidi" ? 0.025 : 0.06), h * 0.63); g.stroke();
  { const [t, up, size] = L.eye, x = (t / END) * W, y = h * (Math.acos(up * 0.72) / Math.PI), rx = (size / END) * W, ry = (size / (at(L.back, t) * 2)) * h * 0.9; const e = (k: number, c: string) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx * k, ry * k, 0, 0, 7); g.fill(); }; e(1.18, "rgba(20,20,20,0.5)"); e(1.0, L.iris); e(0.62, "#0b0c0d"); g.fillStyle = "rgba(255,255,255,0.85)"; g.beginPath(); g.ellipse(x - rx * 0.2, y - ry * 0.25, rx * 0.14, ry * 0.14, 0, 0, 7); g.fill(); }
  g.restore();
  // the fins: their rays, darker to the edge
  L.fins.forEach((c, i) => { const x0 = (i * W) / 4, w = W / 4, y0 = H * 0.77, q = H - y0, d = g.createLinearGradient(0, y0, 0, H); g.fillStyle = c; g.fillRect(x0, y0, w, q); d.addColorStop(0, "rgba(16,16,18,0.32)"); d.addColorStop(0.4, "rgba(16,16,18,0)"); d.addColorStop(1, "rgba(255,255,255,0.12)"); g.fillStyle = d; g.fillRect(x0, y0, w, q); for (let j = 0; j < 17; j++) { g.strokeStyle = j % 2 ? "rgba(15,15,15,0.3)" : "rgba(255,255,255,0.22)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x0 + (j + 0.5) * (w / 17), H); g.lineTo(x0 + (j + 0.5) * (w / 17), y0); g.stroke(); } });
}

const SHAPES = new Map<string, THREE.BufferGeometry>(), SKINS = new Map<FishId, THREE.MeshStandardMaterial>();
export function fishSkin(id: FishId): THREE.MeshStandardMaterial {
  let m = SKINS.get(id); if (m) return m; const c = document.createElement("canvas"); c.width = W; c.height = H; paintFish(id, c.getContext("2d")!); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  SKINS.set(id, (m = new THREE.MeshStandardMaterial({ map, roughness: id === "hamour" || id === "chim" ? 0.42 : 0.3, metalness: id === "hamour" || id === "chim" || id === "safi" ? 0.05 : 0.28, side: THREE.DoubleSide }))); m.name = `fish ${id}`; return m;
}
/** One fish, to be put wherever it's wanted: `flex` bends it to either side, as it kicks. */
export class FishMesh {
  readonly mesh: THREE.Mesh; private readonly made: Float32Array; private bent = 0;
  constructor(readonly id: FishId, readonly long: number) { let s = SHAPES.get(id); if (!s) SHAPES.set(id, (s = fishGeometry(id))); const g = s.clone(); this.made = (s.getAttribute("position").array as Float32Array).slice(); this.mesh = new THREE.Mesh(g, fishSkin(id)); this.mesh.scale.setScalar(long); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.name = "a fish"; this.mesh.frustumCulled = false; }
  flex(k: number): void { if (Math.abs(k - this.bent) < 0.002) return; this.bent = k; const p = this.mesh.geometry.getAttribute("position") as THREE.BufferAttribute, a = p.array as Float32Array; for (let i = 0; i < a.length; i += 3) { const t = -this.made[i + 2]!, b = k * t * t * 0.55; a[i] = this.made[i]! + b; a[i + 2] = this.made[i + 2]! * (1 - 0.18 * k * k * t); } p.needsUpdate = true; }
  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}
