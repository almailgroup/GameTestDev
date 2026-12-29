/**
 * Real-size Kuwait's buildings: what their surfaces are made of, inside and out, as one array texture
 * (a layer a material), drawn here at the start from noise and a canvas (no downloads): render, stone
 * cladding, tiles, marble, timber, carpets, the goods on a shop's shelves… A vertex says its layer
 * (`Layer`) and its place in metres; the shaders repeat the layer every `SCALE` metres and multiply it by
 * the vertex's colour. Plain materials are drawn pale and grey (the colour's the vertex's); pictures
 * (shelves, carpets) in their own colours, over a near-white vertex.
 */
import * as THREE from "three";
import { PRAYER_NAMES, PRAYERS, timeText, TODAY } from "../../life/prayer";

export const enum Layer {
  Plain = 0, Render = 1, Stucco = 2, Blocks = 3, Panels = 4, Split = 5, SmallTile = 6, Metal = 7, Concrete = 8,
  Marble = 9, FloorTile = 10, WallTile = 11, Planks = 12, Wood = 13, Sadu = 14, Rug = 15, PrayerCarpet = 16, Weave = 17, Curtain = 18,
  Groceries = 19, Cans = 20, Pharmacy = 21, Books = 22, Gadgets = 23, Clothes = 24, Drinks = 25, Produce = 26, Door = 27, Gate = 28, Screen = 29,
  Paving = 30, Pictures = 31,
}
export const LAYERS = 32;

/** how many metres a layer covers across and up before it repeats (a picture: once over 1 × 1, its place given in 0 … 1) */
export const SCALE: readonly (readonly [number, number])[] = [
  [2, 2], [3, 3], [2, 2], [2.4, 1.6], [2.4, 2.4], [1.6, 1.2], [0.8, 0.8], [1.2, 2.4], [3, 3],
  [2.4, 2.4], [1.6, 1.6], [1.2, 1.2], [2.0, 2.0], [1.6, 1.6], [1.2, 0.8], [1, 1], [2.4, 1.2], [0.5, 0.5], [1.6, 1.6],
  [1.6, 1.6], [1.6, 1.6], [1.6, 1.6], [1.2, 1.2], [1.6, 1.6], [1.6, 1.6], [1.6, 1.6], [1.6, 1.6], [1, 1], [1, 1], [0.6, 0.6],
  [1.6, 1.6], [1, 1],
];

/** the vertex colour that shows a layer in its own colours */
export const OWN = "#dcdcdc";

type G = CanvasRenderingContext2D;

/** a small repeatable random source */
function rnd(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** cloudy noise that repeats (N × N, 0 … 1): octaves of a random lattice, smoothly joined */
function clouds(N: number, cells: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(N * N), r = rnd(seed);
  let amp = 1, sum = 0;
  for (let o = 0; o < octaves; o++, amp *= 0.55) {
    const c = Math.min(N, cells << o), lat = new Float32Array(c * c);
    for (let k = 0; k < lat.length; k++) lat[k] = r();
    sum += amp;
    const st = c / N;
    for (let y = 0; y < N; y++) {
      const fy = y * st, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty), a = (y0 % c) * c, b = ((y0 + 1) % c) * c;
      for (let x = 0; x < N; x++) {
        const fx = x * st, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx), p = x0 % c, q = (x0 + 1) % c;
        const u = lat[a + p]! + (lat[a + q]! - lat[a + p]!) * sx, v = lat[b + p]! + (lat[b + q]! - lat[b + p]!) * sx;
        out[y * N + x]! += (u + (v - u) * sy) * amp;
      }
    }
  }
  for (let k = 0; k < out.length; k++) out[k]! /= sum;
  return out;
}

const grey = (v: number): string => { const c = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgb(${c},${c},${c})`; };
const pick = <T>(r: () => number, l: readonly T[]): T => l[Math.floor(r() * l.length)]!;

/** joints: a grid of `nx` × `ny` pieces, each a shade of its own, every other row shifted by `shift` of a piece */
function pieces(g: G, S: number, nx: number, ny: number, joint: number, shade: (r: () => number) => string, line: string, shift = 0, seed = 1, bevel = 0): void {
  const r = rnd(seed), w = S / nx, h = S / ny;
  g.fillStyle = line;
  g.fillRect(0, 0, S, S);
  for (let j = 0; j < ny; j++) for (let i = -1; i < nx; i++) {
    const x = i * w + (j % 2 ? shift * w : 0), y = j * h;
    if (i === -1 && !(j % 2 && shift)) continue;
    const st = i === -1 ? null : shade(r);
    // (the piece cut by the right edge comes in again at the left, the same shade)
    if (i === -1) { continue; }
    g.fillStyle = st!;
    for (const ox of [0, -S]) {
      g.fillRect(x + ox + joint / 2, y + joint / 2, w - joint, h - joint);
      if (bevel) {
        g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(x + ox + joint / 2, y + joint / 2, w - joint, bevel); g.fillRect(x + ox + joint / 2, y + joint / 2, bevel, h - joint);
        g.fillStyle = "rgba(0,0,0,0.28)"; g.fillRect(x + ox + joint / 2, y + h - joint / 2 - bevel, w - joint, bevel); g.fillRect(x + ox + w - joint / 2 - bevel, y + joint / 2, bevel, h - joint);
        g.fillStyle = st!;
      }
    }
  }
}

const PACK = ["#c8322b", "#e0a321", "#2d6fb3", "#3c9447", "#f2efe6", "#8d3a8c", "#e46f27", "#1f8f8a", "#e9d44a", "#b7442f", "#30455f", "#f4c7a8", "#7a4a2c", "#d9dde0"] as const;

/** a shelf unit: `rows` boards, on each a row of goods drawn by `goods(x, y, w, h)` till it's full */
function shelves(g: G, S: number, rows: number, back: string, board: string, goods: (r: () => number, x: number, top: number, floor: number) => number, seed: number): void {
  const r = rnd(seed), h = S / rows, t = Math.max(3, S * 0.018);
  g.fillStyle = back;
  g.fillRect(0, 0, S, S);
  for (let k = 0; k < rows; k++) {
    const top = k * h, floor = top + h - t;
    // (dark at the back of the shelf, up under the board above)
    const sh = g.createLinearGradient(0, top, 0, floor);
    sh.addColorStop(0, "rgba(0,0,0,0.55)"); sh.addColorStop(0.45, "rgba(0,0,0,0.12)"); sh.addColorStop(1, "rgba(0,0,0,0.0)");
    let x = 1;
    while (x < S - 4) x += goods(r, x, top + h * 0.1, floor);
    g.fillStyle = sh; g.fillRect(0, top, S, h - t);
    g.fillStyle = board; g.fillRect(0, floor, S, t);
    g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, floor + t * 0.8, S, t * 0.2);
    // price tickets along the board
    for (let q = S * 0.03; q < S; q += S * (0.07 + r() * 0.05)) { g.fillStyle = r() < 0.2 ? "#f3d23b" : "#fbfbf7"; g.fillRect(q, floor + t * 0.12, S * 0.03, t * 0.62); }
  }
}

/** one packet or box with a label */
function packet(g: G, r: () => number, x: number, y: number, w: number, h: number, col: string): void {
  g.fillStyle = col;
  g.fillRect(x, y, w, h);
  g.fillStyle = "rgba(255,255,255,0.85)";
  const lw = w * (0.5 + r() * 0.3), lh = h * (0.18 + r() * 0.2);
  if (r() < 0.7) g.fillRect(x + (w - lw) / 2, y + h * (0.2 + r() * 0.25), lw, lh);
  g.fillStyle = pick(r, PACK);
  if (r() < 0.8) g.fillRect(x + w * 0.2, y + h * (0.62 + r() * 0.12), w * 0.6, h * 0.12);
  const s = g.createLinearGradient(x, 0, x + w, 0);
  s.addColorStop(0, "rgba(255,255,255,0.22)"); s.addColorStop(0.35, "rgba(255,255,255,0)"); s.addColorStop(1, "rgba(0,0,0,0.3)");
  g.fillStyle = s; g.fillRect(x, y, w, h);
}

/** the layers, by hand: each draws itself on an S × S canvas; `grain` is how strongly the noise shows, over which noise */
interface Draw { grain: number; fine: number; draw(g: G, S: number): void }

const D: Draw[] = [];
const put = (l: Layer, grain: number, fine: number, draw: (g: G, S: number) => void): void => { D[l] = { grain, fine, draw }; };
const flat = (v: number) => (g: G, S: number): void => { g.fillStyle = grey(v); g.fillRect(0, 0, S, S); };

put(Layer.Plain, 0.02, 0.01, flat(0.86));
put(Layer.Render, 0.016, 0.06, flat(0.86));
put(Layer.Stucco, 0.012, 0.035, flat(0.86));
put(Layer.Blocks, 0.05, 0.07, (g, S) => pieces(g, S, 4, 4, S / 130, r => grey(0.82 + r() * 0.09), grey(0.64), 0.5, 3, S / 400));
put(Layer.Panels, 0.05, 0.03, (g, S) => pieces(g, S, 2, 4, S / 170, r => grey(0.83 + r() * 0.07), grey(0.55), 0, 5, S / 400));
put(Layer.Split, 0.16, 0.2, (g, S) => {
  // (rough-faced stone in courses, each stone its own length)
  const r = rnd(9), rows = 8, h = S / rows;
  g.fillStyle = grey(0.5); g.fillRect(0, 0, S, S);
  for (let j = 0; j < rows; j++) {
    const cuts = [0]; while (cuts[cuts.length - 1]! < S - S * 0.16) cuts.push(cuts[cuts.length - 1]! + S * (0.12 + r() * 0.16));
    cuts.push(S);
    const off = r() * S;
    for (let k = 0; k + 1 < cuts.length; k++) {
      const w = cuts[k + 1]! - cuts[k]!, c = grey(0.7 + r() * 0.22);
      for (const o of [0, -S]) { g.fillStyle = c; g.fillRect(cuts[k]! + off + o + 1, j * h + 1, w - 2, h - 2); g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(cuts[k]! + off + o + 1, j * h + h - 4, w - 2, 3); g.fillStyle = "rgba(255,255,255,0.25)"; g.fillRect(cuts[k]! + off + o + 1, j * h + 1, w - 2, 2); }
    }
  }
});
put(Layer.SmallTile, 0.05, 0.03, (g, S) => pieces(g, S, 8, 8, S / 90, r => grey(0.8 + r() * 0.13), grey(0.66), 0, 11));
put(Layer.Metal, 0.05, 0.03, (g, S) => {
  // corrugated sheet: ribs running up
  const n = 8, w = S / n;
  for (let k = 0; k < n; k++) {
    const s = g.createLinearGradient(k * w, 0, (k + 1) * w, 0);
    s.addColorStop(0, grey(0.6)); s.addColorStop(0.18, grey(0.93)); s.addColorStop(0.5, grey(0.84)); s.addColorStop(0.75, grey(0.8)); s.addColorStop(0.9, grey(0.62)); s.addColorStop(1, grey(0.6));
    g.fillStyle = s; g.fillRect(k * w, 0, w + 1, S);
  }
  g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(0, 0, S, 2);
});
put(Layer.Concrete, 0.045, 0.06, (g, S) => {
  flat(0.8)(g, S);
  g.fillStyle = "rgba(0,0,0,0.16)"; g.fillRect(0, 0, S, 1.5); g.fillRect(0, 0, 1.5, S);
});
put(Layer.Marble, 0.05, 0.02, (g, S) => {
  // polished 60 cm slabs, veined
  const r = rnd(21), n = 4, w = S / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    g.save(); g.beginPath(); g.rect(i * w, j * w, w, w); g.clip();
    g.fillStyle = grey(0.88 + r() * 0.05); g.fillRect(i * w, j * w, w, w);
    for (let k = 0; k < 5; k++) {
      g.strokeStyle = `rgba(70,62,54,${0.05 + r() * 0.13})`; g.lineWidth = S / 512 * (0.6 + r() * 2.2);
      let x = i * w + r() * w, y = j * w - 4; g.beginPath(); g.moveTo(x, y);
      while (y < (j + 1) * w + 4) { x += (r() - 0.42) * w * 0.3; y += r() * w * 0.2; g.lineTo(x, y); }
      g.stroke();
    }
    g.restore();
    g.strokeStyle = "rgba(60,55,48,0.4)"; g.lineWidth = Math.max(1, S / 420); g.strokeRect(i * w, j * w, w, w);
  }
});
put(Layer.FloorTile, 0.08, 0.04, (g, S) => pieces(g, S, 4, 4, S / 130, r => grey(0.82 + r() * 0.07), grey(0.6), 0, 23));
put(Layer.WallTile, 0.02, 0.01, (g, S) => pieces(g, S, 4, 6, S / 160, r => grey(0.9 + r() * 0.04), grey(0.7), 0, 25, S / 340));
put(Layer.Planks, 0.08, 0.05, (g, S) => {
  const r = rnd(27), n = 8, h = S / n;
  for (let j = 0; j < n; j++) {
    const off = r() * S;
    for (let k = 0; k < 2; k++) {
      const c = 0.72 + r() * 0.18;
      for (const o of [0, -S]) {
        const x = off + k * S / 2 + o;
        g.fillStyle = grey(c); g.fillRect(x, j * h, S / 2, h);
        for (let q = 0; q < 7; q++) { g.fillStyle = `rgba(0,0,0,${0.03 + ((q * 37 + j * 11 + k * 5) % 10) * 0.006})`; g.fillRect(x, j * h + ((q * 53 + j * 29 + k * 17) % 100) / 100 * h, S / 2, h * 0.05); }
        g.fillStyle = "rgba(0,0,0,0.4)"; g.fillRect(x, j * h, 1.5, h);
      }
    }
    g.fillStyle = "rgba(0,0,0,0.42)"; g.fillRect(0, j * h, S, Math.max(1, S / 380));
  }
});
put(Layer.Wood, 0.06, 0.05, (g, S) => {
  const r = rnd(29);
  flat(0.82)(g, S);
  for (let k = 0; k < 90; k++) { const x = r() * S, w = S * (0.002 + r() * 0.012); g.fillStyle = r() < 0.6 ? `rgba(0,0,0,${0.04 + r() * 0.1})` : `rgba(255,255,255,${0.05 + r() * 0.1})`; g.fillRect(x, 0, w, S); }
});
put(Layer.Sadu, 0.05, 0.12, (g, S) => {
  // the Bedouin weave: red ground, black and white bands of triangles and diamonds
  const u = S / 24;
  g.fillStyle = "#8e1f1c"; g.fillRect(0, 0, S, S);
  const band = (y: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(0, y * u, S, h * u); };
  band(0, 1, "#171412"); band(1, 0.5, "#e9dfc8"); band(5, 0.5, "#e9dfc8"); band(5.5, 5, "#171412"); band(10.5, 0.5, "#e9dfc8"); band(14.5, 0.5, "#d98f2b"); band(15, 1, "#171412"); band(16, 0.5, "#d98f2b"); band(20.5, 0.5, "#e9dfc8"); band(21, 3, "#171412");
  const tri = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(x * u, y * u); g.lineTo((x + w) * u, y * u); g.lineTo((x + w / 2) * u, (y + h) * u); g.fill(); };
  for (let k = 0; k < 12; k++) { tri(k * 2, 1.6, 2, 1.6, "#171412"); tri(k * 2 + 1, 4.9, 2, -1.6, "#e9dfc8"); tri(k * 2, 11.1, 2, 1.6, "#e9dfc8"); tri(k * 2, 14.4, 2, -1.5, "#171412"); tri(k * 2, 16.6, 2, 1.8, "#171412"); tri(k * 2, 20.4, 2, -1.8, "#e9dfc8"); }
  for (let k = 0; k < 6; k++) { const x = k * 4 + 2; g.fillStyle = "#e9dfc8"; g.beginPath(); g.moveTo(x * u, 5.8 * u); g.lineTo((x + 1.8) * u, 8 * u); g.lineTo(x * u, 10.2 * u); g.lineTo((x - 1.8) * u, 8 * u); g.fill(); g.fillStyle = "#8e1f1c"; g.beginPath(); g.moveTo(x * u, 6.8 * u); g.lineTo((x + 1) * u, 8 * u); g.lineTo(x * u, 9.2 * u); g.lineTo((x - 1) * u, 8 * u); g.fill(); }
  for (let k = 0; k < 24; k++) { g.fillStyle = k % 2 ? "#e9dfc8" : "#8e1f1c"; g.fillRect(k * u, 22 * u, u, u); }
});
put(Layer.Rug, 0.06, 0.12, (g, S) => {
  // a whole carpet: borders, a field of small flowers, a medallion
  const r = rnd(31), cols = ["#7d1f22", "#1f2f4d", "#e7d8b6", "#b0872f", "#4c6b52"];
  g.fillStyle = cols[1]!; g.fillRect(0, 0, S, S);
  const box = (m: number, c: string) => { g.fillStyle = c; g.fillRect(m * S, m * S, S - 2 * m * S, S - 2 * m * S); };
  box(0.02, cols[2]!); box(0.032, cols[1]!); box(0.11, cols[2]!); box(0.12, cols[3]!); box(0.135, cols[0]!);
  for (let k = 0; k < 28; k++) for (const e of [0, 1, 2, 3]) {
    const t = (k + 0.5) / 28 * S, m = 0.071 * S, [x, y] = e === 0 ? [t, m] : e === 1 ? [t, S - m] : e === 2 ? [m, t] : [S - m, t];
    g.fillStyle = k % 2 ? cols[0]! : cols[3]!; g.beginPath(); g.arc(x, y, S * 0.013, 0, 7); g.fill(); g.fillStyle = cols[2]!; g.beginPath(); g.arc(x, y, S * 0.005, 0, 7); g.fill();
  }
  for (let k = 0; k < 420; k++) { const x = (0.15 + r() * 0.7) * S, y = (0.15 + r() * 0.7) * S; g.fillStyle = pick(r, [cols[2]!, cols[3]!, cols[4]!, cols[1]!]); g.beginPath(); g.arc(x, y, S * (0.003 + r() * 0.006), 0, 7); g.fill(); }
  const star = (R: number, n: number, k: number, c: string) => { g.fillStyle = c; g.beginPath(); for (let q = 0; q < n * 2; q++) { const a = q / n * Math.PI, rr = q % 2 ? R * k : R; g.lineTo(S / 2 + Math.cos(a) * rr * 0.8, S / 2 + Math.sin(a) * rr); } g.fill(); };
  star(S * 0.27, 12, 0.85, cols[2]!); star(S * 0.255, 12, 0.85, cols[1]!); star(S * 0.18, 8, 0.72, cols[3]!); star(S * 0.165, 8, 0.72, cols[0]!); star(S * 0.07, 8, 0.6, cols[2]!);
  for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) { g.fillStyle = cols[1]!; g.beginPath(); g.moveTo((cx ? 0.865 : 0.135) * S, (cy ? 0.865 : 0.135) * S); g.lineTo((cx ? 0.7 : 0.3) * S, (cy ? 0.865 : 0.135) * S); g.quadraticCurveTo((cx ? 0.8 : 0.2) * S, (cy ? 0.8 : 0.2) * S, (cx ? 0.865 : 0.135) * S, (cy ? 0.7 : 0.3) * S); g.fill(); }
});
put(Layer.PrayerCarpet, 0.05, 0.1, (g, S) => {
  // a mosque's carpet: rows 1.2 m deep, a pale line where a row stands, soft pointed niches along it
  g.fillStyle = "#7f2a2c"; g.fillRect(0, 0, S, S);
  g.fillStyle = "#6f2226"; for (let k = 0; k < 4; k++) { const x = (k + 0.5) * S / 4, w = S / 4 * 0.42; g.beginPath(); g.moveTo(x - w, S * 0.9); g.lineTo(x - w, S * 0.42); g.quadraticCurveTo(x - w * 0.9, S * 0.2, x, S * 0.12); g.quadraticCurveTo(x + w * 0.9, S * 0.2, x + w, S * 0.42); g.lineTo(x + w, S * 0.9); g.fill(); }
  g.strokeStyle = "#c9a766"; g.lineWidth = S / 130; for (let k = 0; k < 4; k++) { const x = (k + 0.5) * S / 4, w = S / 4 * 0.42; g.beginPath(); g.moveTo(x - w, S * 0.9); g.lineTo(x - w, S * 0.42); g.quadraticCurveTo(x - w * 0.9, S * 0.2, x, S * 0.12); g.quadraticCurveTo(x + w * 0.9, S * 0.2, x + w, S * 0.42); g.lineTo(x + w, S * 0.9); g.stroke(); }
  g.fillStyle = "#e2cf9f"; g.fillRect(0, S * 0.955, S, S * 0.045); g.fillStyle = "#c9a766"; g.fillRect(0, S * 0.94, S, S * 0.008);
  for (let k = 0; k < 40; k++) { g.fillStyle = "#9b4a3c"; g.beginPath(); g.arc((k + 0.5) / 40 * S, S * 0.977, S * 0.008, 0, 7); g.fill(); }
});
put(Layer.Weave, 0.05, 0.06, (g, S) => {
  const n = 32, w = S / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { g.fillStyle = grey((i + j) % 2 ? 0.86 : 0.78); g.fillRect(i * w, j * w, w, w); g.fillStyle = "rgba(0,0,0,0.12)"; if ((i + j) % 2) g.fillRect(i * w, j * w + w * 0.8, w, w * 0.2); else g.fillRect(i * w + w * 0.8, j * w, w * 0.2, w); }
});
put(Layer.Curtain, 0.04, 0.03, (g, S) => {
  const n = 9, w = S / n, r = rnd(35);
  for (let k = 0; k < n; k++) { const s = g.createLinearGradient(k * w, 0, (k + 1) * w, 0), a = 0.12 * r(); s.addColorStop(0, grey(0.56 + a)); s.addColorStop(0.4, grey(0.95)); s.addColorStop(0.7, grey(0.85 - a)); s.addColorStop(1, grey(0.56 + a)); g.fillStyle = s; g.fillRect(k * w, 0, w + 1, S); }
});
put(Layer.Groceries, 0.03, 0.02, (g, S) => shelves(g, S, 4, "#8f8a80", "#d9dcdd", (r, x, top, floor) => {
  const c = pick(r, PACK), w = S * (0.045 + r() * 0.05), h = (floor - top) * (0.55 + r() * 0.42), n = 1 + Math.floor(r() * 4);
  for (let k = 0; k < n; k++) packet(g, r, x + k * (w + 1), floor - h, w, h, c);
  return n * (w + 1) + S * 0.006;
}, 41));
put(Layer.Cans, 0.03, 0.02, (g, S) => shelves(g, S, 5, "#86827a", "#d9dcdd", (r, x, top, floor) => {
  const c = pick(r, PACK), bottle = r() < 0.4, w = S * (bottle ? 0.036 : 0.044), n = 2 + Math.floor(r() * 4), h = (floor - top) * (bottle ? 0.95 : 0.62);
  for (let k = 0; k < n; k++) {
    const q = x + k * (w + 1);
    if (bottle) { g.fillStyle = c; g.fillRect(q, floor - h * 0.7, w, h * 0.7); g.fillRect(q + w * 0.3, floor - h, w * 0.4, h * 0.32); g.fillStyle = "rgba(255,255,255,0.8)"; g.fillRect(q, floor - h * 0.5, w, h * 0.22); }
    else { g.fillStyle = c; g.fillRect(q, floor - h, w, h); if (r() < 0.6) { g.fillStyle = "#dfe2e4"; g.fillRect(q, floor - h * 2.02, w, h); g.fillStyle = c; g.fillRect(q, floor - h * 1.95, w, h * 0.86); } g.fillStyle = "rgba(255,255,255,0.8)"; g.fillRect(q, floor - h * 0.65, w, h * 0.3); }
    const s = g.createLinearGradient(q, 0, q + w, 0); s.addColorStop(0, "rgba(0,0,0,0.35)"); s.addColorStop(0.35, "rgba(255,255,255,0.3)"); s.addColorStop(1, "rgba(0,0,0,0.4)"); g.fillStyle = s; g.fillRect(q, bottle ? floor - h * 0.7 : floor - h, w, bottle ? h * 0.7 : h);
  }
  return n * (w + 1) + S * 0.008;
}, 43));
put(Layer.Pharmacy, 0.02, 0.01, (g, S) => shelves(g, S, 6, "#c9d2d2", "#f2f4f4", (r, x, top, floor) => {
  const c = pick(r, ["#ffffff", "#ffffff", "#e8f0f6", "#2f7fb8", "#3f9a62", "#e27a34", "#c23b45", "#f1e2b0", "#7ab9c9"] as const), w = S * (0.03 + r() * 0.035), h = (floor - top) * (0.45 + r() * 0.5), n = 1 + Math.floor(r() * 5);
  for (let k = 0; k < n; k++) { const q = x + k * (w + 1); g.fillStyle = c; g.fillRect(q, floor - h, w, h); g.fillStyle = pick(r, ["#2f7fb8", "#3f9a62", "#c23b45", "#30455f"] as const); g.fillRect(q, floor - h * 0.35, w, h * 0.14); g.fillStyle = "rgba(0,0,0,0.2)"; g.fillRect(q + w - 1.5, floor - h, 1.5, h); }
  return n * (w + 1) + S * 0.004;
}, 45));
put(Layer.Books, 0.03, 0.02, (g, S) => shelves(g, S, 4, "#4a3626", "#6d4b30", (r, x, top, floor) => {
  const c = pick(r, ["#7a1f24", "#24405f", "#2f5a3d", "#c7a24a", "#e8dfc8", "#3a2a22", "#5a2f55", "#8a5a2c"] as const), w = S * (0.016 + r() * 0.02), h = (floor - top) * (0.7 + r() * 0.3);
  g.fillStyle = c; g.fillRect(x, floor - h, w, h); g.fillStyle = "rgba(232,200,110,0.85)"; g.fillRect(x + w * 0.15, floor - h * 0.85, w * 0.7, h * 0.05); g.fillRect(x + w * 0.15, floor - h * 0.2, w * 0.7, h * 0.04); g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(x + w - 1, floor - h, 1, h);
  return w + (r() < 0.05 ? S * 0.05 : 0.5);
}, 47));
put(Layer.Gadgets, 0.02, 0.01, (g, S) => shelves(g, S, 4, "#e9ebed", "#fafafa", (r, x, top, floor) => {
  const w = S * (0.055 + r() * 0.06), h = (floor - top) * (0.6 + r() * 0.35), box = r() < 0.5;
  g.fillStyle = box ? pick(r, ["#ffffff", "#1c1f24", "#e8e8ea", "#23405f"] as const) : "#14161a"; g.fillRect(x, floor - h, w, h);
  const s = g.createLinearGradient(x, floor - h, x + w, floor); s.addColorStop(0, pick(r, ["#2b6fd0", "#8a3fd0", "#1f9f8f", "#e0662f"] as const)); s.addColorStop(1, pick(r, ["#e23f7a", "#f0c23a", "#2fb7e0", "#1b2a55"] as const));
  g.fillStyle = s; g.fillRect(x + w * (box ? 0.25 : 0.07), floor - h * (box ? 0.8 : 0.95), w * (box ? 0.5 : 0.86), h * (box ? 0.5 : 0.88));
  return w + S * 0.02;
}, 49));
put(Layer.Clothes, 0.05, 0.05, (g, S) => {
  // a rail of clothes: shoulders, folds
  const r = rnd(51), cols = ["#f0eee8", "#23262d", "#7c8b9a", "#b9a27c", "#5b2f33", "#2f4a63", "#c9b8a2", "#3d5a47", "#d8d2c6", "#111318"] as const;
  g.fillStyle = "#6f675d"; g.fillRect(0, 0, S, S);
  g.fillStyle = "#c9ccce"; g.fillRect(0, S * 0.045, S, S * 0.014);
  let x = -S * 0.02;
  while (x < S) {
    const w = S * (0.05 + r() * 0.045), L = S * (0.72 + r() * 0.22), c = pick(r, cols);
    g.strokeStyle = "#b8bcc0"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + w / 2, S * 0.05); g.lineTo(x + w / 2, S * 0.1); g.stroke();
    g.fillStyle = c; g.beginPath(); g.moveTo(x, S * 0.16); g.lineTo(x + w / 2, S * 0.1); g.lineTo(x + w, S * 0.16); g.lineTo(x + w, L); g.lineTo(x, L); g.fill();
    const s = g.createLinearGradient(x, 0, x + w, 0); s.addColorStop(0, "rgba(0,0,0,0.45)"); s.addColorStop(0.4, "rgba(255,255,255,0.12)"); s.addColorStop(1, "rgba(0,0,0,0.5)"); g.fillStyle = s; g.fillRect(x, S * 0.1, w, L - S * 0.1);
    x += w * 0.92;
  }
});
put(Layer.Drinks, 0.02, 0.01, (g, S) => shelves(g, S, 5, "#dfe9ee", "#c7d2d8", (r, x, top, floor) => {
  const c = pick(r, ["#c4272b", "#2560b8", "#eef4f6", "#f08a24", "#3f9a45", "#7fc4e8", "#6b3a1e", "#f3d23b"] as const), w = S * 0.04, n = 2 + Math.floor(r() * 4), tall = r() < 0.55, h = (floor - top) * (tall ? 0.97 : 0.6);
  for (let k = 0; k < n; k++) { const q = x + k * (w + 1.5); g.fillStyle = c; if (tall) { g.fillRect(q, floor - h * 0.72, w, h * 0.72); g.fillRect(q + w * 0.32, floor - h, w * 0.36, h * 0.3); g.fillStyle = "rgba(255,255,255,0.75)"; g.fillRect(q, floor - h * 0.48, w, h * 0.2); } else { g.fillRect(q, floor - h, w, h); g.fillStyle = "rgba(255,255,255,0.6)"; g.fillRect(q, floor - h * 0.6, w, h * 0.22); } const s = g.createLinearGradient(q, 0, q + w, 0); s.addColorStop(0, "rgba(0,0,0,0.3)"); s.addColorStop(0.4, "rgba(255,255,255,0.4)"); s.addColorStop(1, "rgba(0,0,0,0.3)"); g.fillStyle = s; g.fillRect(q, floor - h * (tall ? 0.72 : 1), w, h * (tall ? 0.72 : 1)); }
  return n * (w + 1.5) + S * 0.006;
}, 53));
put(Layer.Produce, 0.04, 0.04, (g, S) => {
  // crates of fruit and vegetables from above and in front: heaps of round things, crate by crate
  const r = rnd(55), n = 4, w = S / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c = pick(r, [["#d8372f", "#b32520"], ["#f0a02c", "#d8821b"], ["#7fae3a", "#5f8d2b"], ["#f3d84a", "#d9b92c"], ["#6a3560", "#4f2648"], ["#e06a35", "#c24f22"], ["#3f7d34", "#2f6327"], ["#c99b63", "#a97b45"]] as const);
    g.fillStyle = "#5d452c"; g.fillRect(i * w, j * w, w, w);
    g.save(); g.beginPath(); g.rect(i * w + w * 0.06, j * w + w * 0.06, w * 0.88, w * 0.88); g.clip();
    g.fillStyle = c[1]!; g.fillRect(i * w, j * w, w, w);
    for (let k = 0; k < 60; k++) { const x = (i + r()) * w, y = (j + (k / 60)) * w, R = w * (0.075 + r() * 0.03); g.fillStyle = c[1]!; g.beginPath(); g.arc(x, y + R * 0.2, R, 0, 7); g.fill(); g.fillStyle = c[0]!; g.beginPath(); g.arc(x, y, R * 0.92, 0, 7); g.fill(); g.fillStyle = "rgba(255,255,255,0.3)"; g.beginPath(); g.arc(x - R * 0.3, y - R * 0.35, R * 0.28, 0, 7); g.fill(); }
    g.restore();
    g.strokeStyle = "#8a6a45"; g.lineWidth = w * 0.06; g.strokeRect(i * w + w * 0.03, j * w + w * 0.03, w * 0.94, w * 0.94);
  }
});
put(Layer.Door, 0.05, 0.05, (g, S) => {
  // a carved timber leaf (its left half the hinge side), six panels
  const r = rnd(57);
  flat(0.8)(g, S);
  for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.07})`; g.fillRect(r() * S, 0, S * (0.002 + r() * 0.01), S); }
  for (const [y, h] of [[0.05, 0.2], [0.29, 0.3], [0.63, 0.31]] as const) for (const x of [0.1, 0.55]) {
    const X = x * S, Y = y * S, W = 0.35 * S, H = h * S, b = S * 0.018;
    g.fillStyle = "rgba(0,0,0,0.5)"; g.fillRect(X, Y, W, b); g.fillRect(X, Y, b, H); g.fillStyle = "rgba(255,255,255,0.4)"; g.fillRect(X, Y + H - b, W, b); g.fillRect(X + W - b, Y, b, H);
    g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(X + b * 2, Y + b * 2, W - b * 4, H - b * 4); g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(X + b * 2, Y + H - b * 2.8, W - b * 4, b * 0.8);
  }
});
put(Layer.Gate, 0.03, 0.03, (g, S) => {
  // a steel gate's leaf: a frame, upright bars over sheet, a band of scrolls
  g.fillStyle = grey(0.62); g.fillRect(0, 0, S, S);
  for (let k = 0; k < 16; k++) { const x = k * S / 16, s = g.createLinearGradient(x, 0, x + S / 16, 0); s.addColorStop(0, grey(0.45)); s.addColorStop(0.3, grey(0.95)); s.addColorStop(0.5, grey(0.7)); s.addColorStop(1, grey(0.55)); g.fillStyle = s; g.fillRect(x + S / 64, 0, S / 32, S); }
  g.fillStyle = grey(0.82); for (const y of [0, 0.3, 0.42, 0.95]) g.fillRect(0, y * S, S, S * 0.05); for (const x of [0, 0.955]) g.fillRect(x * S, 0, S * 0.045, S);
  g.strokeStyle = grey(1); g.lineWidth = S * 0.012; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc((k + 0.5) / 6 * S, S * 0.385, S * 0.03, 0, 7); g.stroke(); }
  g.fillStyle = "rgba(0,0,0,0.4)"; for (const y of [0.05, 0.35, 0.47]) g.fillRect(S * 0.045, y * S, S * 0.91, S * 0.008);
});
put(Layer.Screen, 0.03, 0.03, (g, S) => {
  // a pierced screen (mashrabiya): eight-pointed stars, the holes black
  const n = 2, w = S / n;
  g.fillStyle = grey(0.88); g.fillRect(0, 0, S, S);
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const cx = i * w, cy = j * w;
    g.fillStyle = grey(0.1);
    for (const a of [0, Math.PI / 4]) { g.save(); g.translate(cx, cy); g.rotate(a); g.fillRect(-w * 0.21, -w * 0.21, w * 0.42, w * 0.42); g.restore(); }
    g.save(); g.translate(cx + w / 2, cy + w / 2); g.rotate(Math.PI / 4); g.fillRect(-w * 0.13, -w * 0.13, w * 0.26, w * 0.26); g.restore();
  }
});
put(Layer.Paving, 0.16, 0.08, (g, S) => pieces(g, S, 4, 8, S / 120, r => grey(0.74 + r() * 0.16), grey(0.55), 0.5, 61, S / 400));
put(Layer.Pictures, 0, 0, (g, S) => pictures(g, S));

/** the pictures' cells: 4 across, 6 down (each wider than it's high, as most of what they're shown on is), by name */
export const PIC = {
  tv: 0, screen: 1, till: 2, menu: 3, calligraphy: 4, desert: 5, tower: 6, sea: 7, mailbox: 8, prayerTimes: 9, notice: 10, whiteboard: 11, map: 12, dallah: 13, washer: 14, buttons: 15,
  dhow: 16, palms: 17, falcon: 18, stars: 19, door: 20, weather: 21, cartoon: 22, peaks: 23,
} as const;
export const PIC_ROWS = 6;

type P = readonly [number, number];
/** (`only`: that one picture) */
function pictures(g: G, S: number, only = -1): void {
  const c = S / 4, r = rnd(71);
  // (each drawn as a square and pressed into its cell: shown on something wider than high, it comes out as drawn)
  const cell = (k: number, f: () => void) => { if (only >= 0 && k !== only) return; g.save(); g.translate((k % 4) * c, Math.floor(k / 4) * S / PIC_ROWS); g.scale(1, 4 / PIC_ROWS); g.beginPath(); g.rect(0, 0, c, c); g.clip(); f(); g.restore(); };
  const fill = (col: string, x = 0, y = 0, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x * c, y * c, w * c, h * c); };
  const grad = (a: string, b: string, y0 = 0, y1 = 1) => { const s = g.createLinearGradient(0, y0 * c, 0, y1 * c); s.addColorStop(0, a); s.addColorStop(1, b); g.fillStyle = s; g.fillRect(0, y0 * c, c, (y1 - y0) * c); };
  const text = (t: string, x: number, y: number, px: number, col: string, al: CanvasTextAlign = "center") => { g.fillStyle = col; g.textAlign = al; g.textBaseline = "middle"; g.font = `700 ${px * c}px "Noto Kufi Arabic","Noto Sans Arabic","Geeza Pro",Tahoma,Arial,sans-serif`; g.fillText(t, x * c, y * c); };
  // a football match on the television
  cell(PIC.tv, () => { fill("#3f8f3a"); for (let k = 0; k < 8; k += 2) fill("#378334", k / 8, 0, 1 / 8, 1); g.strokeStyle = "#e8f2e4"; g.lineWidth = c * 0.012; g.strokeRect(c * 0.05, c * 0.2, c * 0.9, c * 0.75); g.beginPath(); g.arc(c / 2, c * 0.58, c * 0.13, 0, 7); g.moveTo(c / 2, c * 0.2); g.lineTo(c / 2, c * 0.95); g.stroke(); for (let k = 0; k < 14; k++) fill(k % 2 ? "#f1d43a" : "#2f57b8", 0.1 + r() * 0.8, 0.28 + r() * 0.6, 0.025, 0.05); fill("#101418", 0, 0, 1, 0.12); fill("#c33", 0.05, 0.03, 0.2, 0.06); fill("#e9e9e9", 0.28, 0.04, 0.3, 0.04); });
  cell(PIC.screen, () => { fill("#eef2f6"); fill("#2a5f9e", 0, 0, 1, 0.1); fill("#dfe6ee", 0, 0.1, 0.22, 0.9); for (let k = 0; k < 9; k++) { fill("#9fb1c4", 0.03, 0.16 + k * 0.08, 0.15, 0.03); fill(k % 3 ? "#c7d0da" : "#7f93a8", 0.27, 0.16 + k * 0.085, 0.3 + r() * 0.38, 0.03); } });
  cell(PIC.till, () => { fill("#16324a"); for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) fill(["#3b7dd8", "#e8a33b", "#4bb06a", "#d9534f"][(i + j) % 4]!, 0.04 + i * 0.17, 0.08 + j * 0.2, 0.14, 0.16); fill("#f4f6f8", 0.74, 0.06, 0.22, 0.88); for (let k = 0; k < 7; k++) fill("#8b98a5", 0.76, 0.1 + k * 0.08, 0.18, 0.025); fill("#4bb06a", 0.76, 0.8, 0.18, 0.1); });
  cell(PIC.menu, () => { fill("#22201d"); text("القائمة", 0.5, 0.12, 0.13, "#f1c75b"); for (let k = 0; k < 7; k++) { fill("#ded6c6", 0.4, 0.26 + k * 0.1, 0.5 * (0.6 + r() * 0.4), 0.025); fill("#f1c75b", 0.08, 0.26 + k * 0.1, 0.14, 0.025); } });
  cell(PIC.calligraphy, () => { fill("#f2ead6"); g.strokeStyle = "#a8853c"; g.lineWidth = c * 0.03; g.strokeRect(c * 0.06, c * 0.06, c * 0.88, c * 0.88); text("ما شاء الله", 0.5, 0.48, 0.155, "#1d2b22"); fill("#a8853c", 0.3, 0.72, 0.4, 0.012); });
  cell(PIC.desert, () => { grad("#6fa3cf", "#f0d3a2", 0, 0.55); fill("#d9a561", 0, 0.55, 1, 0.45); g.fillStyle = "#c08a48"; g.beginPath(); g.moveTo(0, c * 0.72); g.quadraticCurveTo(c * 0.35, c * 0.5, c, c * 0.78); g.lineTo(c, c); g.lineTo(0, c); g.fill(); for (const x of [0.3, 0.42, 0.56]) { fill("#4b3421", x, 0.58, 0.07, 0.04); fill("#4b3421", x + 0.06, 0.53, 0.015, 0.06); fill("#4b3421", x + 0.01, 0.6, 0.008, 0.07); fill("#4b3421", x + 0.055, 0.6, 0.008, 0.07); } });
  cell(PIC.tower, () => { grad("#2b3f77", "#f29a5c", 0, 0.75); fill("#24506b", 0, 0.75, 1, 0.25); g.fillStyle = "#141a2c"; g.beginPath(); g.moveTo(c * 0.44, c * 0.76); g.lineTo(c * 0.5, c * 0.08); g.lineTo(c * 0.56, c * 0.76); g.fill(); g.beginPath(); g.arc(c * 0.5, c * 0.45, c * 0.09, 0, 7); g.fill(); g.beginPath(); g.arc(c * 0.5, c * 0.27, c * 0.045, 0, 7); g.fill(); g.beginPath(); g.moveTo(c * 0.66, c * 0.76); g.lineTo(c * 0.7, c * 0.24); g.lineTo(c * 0.74, c * 0.76); g.fill(); g.beginPath(); g.arc(c * 0.7, c * 0.5, c * 0.07, 0, 7); g.fill(); g.beginPath(); g.moveTo(c * 0.285, c * 0.76); g.lineTo(c * 0.31, c * 0.36); g.lineTo(c * 0.335, c * 0.76); g.fill(); });
  cell(PIC.sea, () => { grad("#a9d3ea", "#eef3ea", 0, 0.5); grad("#2f86a8", "#175a78", 0.5, 1); for (let k = 0; k < 12; k++) fill("rgba(255,255,255,0.5)", r(), 0.55 + r() * 0.4, 0.08 + r() * 0.1, 0.006); g.fillStyle = "#6a4526"; g.beginPath(); g.moveTo(c * 0.28, c * 0.52); g.lineTo(c * 0.72, c * 0.49); g.lineTo(c * 0.64, c * 0.6); g.lineTo(c * 0.36, c * 0.6); g.fill(); g.fillStyle = "#f6efe0"; g.beginPath(); g.moveTo(c * 0.5, c * 0.14); g.lineTo(c * 0.7, c * 0.47); g.lineTo(c * 0.42, c * 0.48); g.fill(); });
  cell(PIC.mailbox, () => { fill("#8f979d"); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { fill("#c3cace", 0.02 + i * 0.245, 0.02 + j * 0.245, 0.225, 0.225); fill("#3a4045", 0.06 + i * 0.245, 0.07 + j * 0.245, 0.145, 0.03); fill("#5f676d", 0.19 + i * 0.245, 0.15 + j * 0.245, 0.02, 0.03); fill("#f3f3ee", 0.07 + i * 0.245, 0.15 + j * 0.245, 0.07, 0.045); } });
  cell(PIC.prayerTimes, () => { fill("#14302a"); text("مواقيت الصلاة", 0.5, 0.11, 0.12, "#e9d08a"); PRAYERS.forEach((p, k) => { text(PRAYER_NAMES[p].ar, 0.9, 0.27 + k * 0.15, 0.1, "#f2ead6", "right"); fill("#0a1512", 0.1, 0.215 + k * 0.15, 0.3, 0.11); text(timeText(TODAY.times[p]), 0.25, 0.275 + k * 0.15, 0.1, "#ff5b3a"); }); });
  cell(PIC.notice, () => { fill("#b48a5a"); for (let k = 0; k < 9; k++) { fill(["#fdfdf8", "#fbf1b5", "#d6ecf7", "#f8d9d4"][k % 4]!, 0.05 + (k % 3) * 0.31 + r() * 0.03, 0.06 + Math.floor(k / 3) * 0.31 + r() * 0.03, 0.24, 0.25); for (let q = 0; q < 4; q++) fill("#7c838a", 0.08 + (k % 3) * 0.31, 0.12 + Math.floor(k / 3) * 0.31 + q * 0.045, 0.16, 0.012); } });
  cell(PIC.whiteboard, () => { fill("#f6f8f8"); text("أهلاً وسهلاً", 0.7, 0.2, 0.12, "#24508a"); g.strokeStyle = "#24508a"; g.lineWidth = c * 0.01; for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(c * 0.9, c * (0.38 + k * 0.1)); g.quadraticCurveTo(c * 0.6, c * (0.35 + k * 0.1), c * (0.3 + r() * 0.3), c * (0.385 + k * 0.1)); g.stroke(); } g.strokeStyle = "#b8322b"; g.beginPath(); g.moveTo(c * 0.07, c * 0.8); g.lineTo(c * 0.25, c * 0.8); g.lineTo(c * 0.16, c * 0.55); g.closePath(); g.stroke(); });
  // Kuwait, its bay and its islands, the Gulf to the east, its neighbours' desert round it (longitudes and latitudes)
  cell(PIC.map, () => {
    const COAST: readonly P[] = [[48.5, 28.35], [48.42, 28.54], [48.39, 28.75], [48.3, 28.95], [48.18, 29.1], [48.12, 29.25], [48.1, 29.36], [47.99, 29.39], [47.92, 29.35], [47.84, 29.34], [47.75, 29.36], [47.7, 29.41], [47.8, 29.48], [47.95, 29.55], [48.16, 29.6], [48.07, 29.75], [47.99, 29.9], [47.95, 30.03]], GULF: readonly P[] = [[48.2, 30.04], [48.42, 29.99], [48.56, 29.93], [48.75, 30.06], [48.75, 28.35]], BORDER: readonly P[] = [[47.72, 30.1], [47.3, 30.05], [47.05, 29.78], [46.85, 29.42], [46.55, 29.1], [47.46, 29.0], [47.71, 28.53]];
    const BUBIYAN: readonly P[] = [[48.17, 29.61], [48.34, 29.58], [48.41, 29.74], [48.31, 29.92], [48.16, 29.98], [48.05, 29.91], [48.12, 29.76]], WARBA: readonly P[] = [[48.02, 29.98], [48.12, 30.0], [48.1, 30.03], [48.0, 30.02]], FAILAKA: readonly P[] = [[48.27, 29.45], [48.32, 29.42], [48.4, 29.41], [48.36, 29.46], [48.29, 29.47]];
    const shape = (l: readonly P[], col: string, line = "") => { g.beginPath(); for (const [x, y] of l) g.lineTo((x - 46.52) / 2.18 * c, (30.25 - y) / 1.9 * c); g.closePath(); g.fillStyle = col; g.fill(); if (line) { g.strokeStyle = line; g.lineWidth = c * 0.01; g.lineJoin = "round"; g.stroke(); } };
    fill("#dccfae"); shape([...COAST, ...GULF], "#a9d0e2"); shape([...COAST.slice(1), ...BORDER], "#f3e6c2", "#8a6a3a");
    for (const l of [BUBIYAN, WARBA, FAILAKA]) shape(l, "#f3e6c2", "#8a6a3a");
    fill("#a8232a", 0.655, 0.45, 0.025, 0.025); text("الكويت", 0.42, 0.5, 0.13, "#5a4a2a"); text("الخليج الفارسي", 0.83, 0.68, 0.052, "#3a6f88");
  });
  cell(PIC.dallah, () => { grad("#f0e2c4", "#d9c094"); g.fillStyle = "#b8862e"; g.beginPath(); g.moveTo(c * 0.36, c * 0.82); g.quadraticCurveTo(c * 0.28, c * 0.6, c * 0.42, c * 0.5); g.lineTo(c * 0.44, c * 0.36); g.lineTo(c * 0.56, c * 0.36); g.lineTo(c * 0.58, c * 0.5); g.quadraticCurveTo(c * 0.72, c * 0.6, c * 0.64, c * 0.82); g.fill(); g.beginPath(); g.moveTo(c * 0.43, c * 0.42); g.lineTo(c * 0.2, c * 0.36); g.lineTo(c * 0.4, c * 0.52); g.fill(); g.strokeStyle = "#b8862e"; g.lineWidth = c * 0.03; g.beginPath(); g.arc(c * 0.66, c * 0.55, c * 0.12, -1.3, 1.5); g.stroke(); g.beginPath(); g.moveTo(c * 0.44, c * 0.35); g.lineTo(c * 0.5, c * 0.2); g.lineTo(c * 0.56, c * 0.35); g.fill(); });
  cell(PIC.washer, () => { fill("#e9ecee"); g.fillStyle = "#aeb6bb"; g.beginPath(); g.arc(c / 2, c * 0.58, c * 0.3, 0, 7); g.fill(); g.fillStyle = "#1d252b"; g.beginPath(); g.arc(c / 2, c * 0.58, c * 0.24, 0, 7); g.fill(); g.fillStyle = "#5d86a0"; g.beginPath(); g.arc(c * 0.47, c * 0.66, c * 0.14, 0, 7); g.fill(); g.fillStyle = "rgba(255,255,255,0.35)"; g.beginPath(); g.arc(c * 0.42, c * 0.48, c * 0.06, 0, 7); g.fill(); fill("#c9ced2", 0.05, 0.04, 0.9, 0.15); fill("#2b3238", 0.6, 0.07, 0.28, 0.09); g.fillStyle = "#6f787e"; g.beginPath(); g.arc(c * 0.2, c * 0.115, c * 0.045, 0, 7); g.fill(); });
  cell(PIC.buttons, () => { fill("#b9bec2"); fill("#0c0f12", 0.3, 0.05, 0.4, 0.16); fill("#ff7a2f", 0.46, 0.085, 0.08, 0.09); for (let k = 0; k < 10; k++) { g.fillStyle = "#f2efe2"; g.beginPath(); g.arc(c * (0.36 + (k % 2) * 0.28), c * (0.32 + Math.floor(k / 2) * 0.13), c * 0.05, 0, 7); g.fill(); g.strokeStyle = "#6f777d"; g.lineWidth = 1; g.stroke(); } });
  // ---- more for the walls and the televisions (all made up)
  const blob = (col: string, pts: readonly P[]) => { g.fillStyle = col; g.beginPath(); for (const [x, y] of pts) g.lineTo(x * c, y * c); g.closePath(); g.fill(); };
  const disc = (col: string, x: number, y: number, rad: number) => { g.fillStyle = col; g.beginPath(); g.arc(x * c, y * c, rad * c, 0, 7); g.fill(); };
  // a dhow under sail at sunset
  cell(PIC.dhow, () => { grad("#f2b25e", "#e2643c", 0, 0.62); disc("#ffe9a8", 0.72, 0.5, 0.1); grad("#7a3d3a", "#2c2a40", 0.62, 1); for (let k = 0; k < 9; k++) fill("rgba(255,214,150,0.45)", 0.6 + r() * 0.24, 0.65 + k * 0.035, 0.05 + r() * 0.1, 0.008); blob("#2a1a16", [[0.14, 0.6], [0.62, 0.6], [0.55, 0.72], [0.22, 0.72]]); blob("#2a1a16", [[0.12, 0.56], [0.2, 0.6], [0.14, 0.61]]); fill("#2a1a16", 0.37, 0.2, 0.012, 0.42); blob("#f3e3c4", [[0.385, 0.2], [0.6, 0.52], [0.385, 0.56]]); blob("#e2cfa8", [[0.365, 0.26], [0.2, 0.55], [0.365, 0.56]]); });
  // palms by a well
  cell(PIC.palms, () => { grad("#bfe0ee", "#f3ead0", 0, 0.7); fill("#d8b878", 0, 0.7, 1, 0.3); blob("#c9a560", [[0, 0.78], [0.5, 0.7], [1, 0.8], [1, 1], [0, 1]]); for (const [x, h] of [[0.24, 0.42], [0.5, 0.3], [0.74, 0.46]] as const) { g.strokeStyle = "#6a4a2a"; g.lineWidth = c * 0.03; g.beginPath(); g.moveTo(x * c, 0.78 * c); g.quadraticCurveTo((x + 0.03) * c, 0.55 * c, x * c, h * c); g.stroke(); g.strokeStyle = "#2f6a38"; g.lineWidth = c * 0.022; for (let k = 0; k < 7; k++) { const a = -2.9 + k * 0.45; g.beginPath(); g.moveTo(x * c, h * c); g.quadraticCurveTo((x + Math.cos(a) * 0.1) * c, (h + Math.sin(a) * 0.1 - 0.05) * c, (x + Math.cos(a) * 0.19) * c, (h + Math.sin(a) * 0.12 + 0.05) * c); g.stroke(); } } fill("#8a7a62", 0.08, 0.76, 0.1, 0.06); fill("#3f7f96", 0.09, 0.765, 0.08, 0.02); });
  // a falcon on the glove
  cell(PIC.falcon, () => { grad("#d9c9a4", "#b89a68"); blob("#5a4632", [[0.36, 0.3], [0.5, 0.2], [0.62, 0.28], [0.66, 0.5], [0.6, 0.74], [0.5, 0.86], [0.42, 0.74], [0.36, 0.52]]); blob("#efe6d2", [[0.44, 0.36], [0.56, 0.36], [0.6, 0.56], [0.5, 0.74], [0.42, 0.56]]); for (let k = 0; k < 14; k++) fill("#5a4632", 0.45 + r() * 0.1, 0.42 + r() * 0.26, 0.02, 0.012); disc("#1a1410", 0.535, 0.275, 0.014); blob("#e0a53a", [[0.57, 0.3], [0.63, 0.33], [0.57, 0.345]]); fill("#3a2a1e", 0.3, 0.86, 0.42, 0.14); fill("#e0a53a", 0.46, 0.84, 0.03, 0.04); fill("#e0a53a", 0.52, 0.84, 0.03, 0.04); });
  // a tiled panel: stars and crosses
  cell(PIC.stars, () => { fill("#1f5a6a"); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x = (i + 0.5) / 4 * c, y = (j + 0.5) / 4 * c; for (const a of [0, Math.PI / 4]) { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = (i + j) % 2 ? "#e8d9b0" : "#d99a3a"; g.fillRect(-c * 0.078, -c * 0.078, c * 0.156, c * 0.156); g.restore(); } disc("#1f5a6a", (i + 0.5) / 4, (j + 0.5) / 4, 0.035); disc((i + j) % 2 ? "#a8232a" : "#f3ead0", (i + 0.5) / 4, (j + 0.5) / 4, 0.016); } g.strokeStyle = "#e8d9b0"; g.lineWidth = c * 0.02; g.strokeRect(c * 0.02, c * 0.02, c * 0.96, c * 0.96); });
  // an old door of studded teak in a mud wall
  cell(PIC.door, () => { fill("#d6bf94"); for (let k = 0; k < 60; k++) fill("rgba(120,90,50,0.12)", r(), r(), 0.05 + r() * 0.1, 0.012); fill("#5a3a22", 0.3, 0.16, 0.4, 0.84); g.fillStyle = "#5a3a22"; g.beginPath(); g.arc(0.5 * c, 0.2 * c, 0.2 * c, Math.PI, 0); g.fill(); fill("#3c2616", 0.495, 0.1, 0.012, 0.9); for (let j = 0; j < 6; j++) for (const x of [0.34, 0.42, 0.56, 0.64]) disc("#c9a24a", x, 0.26 + j * 0.12, 0.012); fill("#c9a24a", 0.52, 0.56, 0.02, 0.07); fill("#2f7f8a", 0.08, 0.3, 0.12, 0.2); fill("#1c4a52", 0.135, 0.3, 0.01, 0.2); blob("#2f6a38", [[0.76, 1], [0.8, 0.7], [0.86, 0.62], [0.92, 0.72], [0.96, 1]]); });
  // the weather: the country, suns and figures
  cell(PIC.weather, () => { grad("#2a6fb4", "#184a86"); blob("#e6d7a8", [[0.3, 0.2], [0.56, 0.16], [0.7, 0.34], [0.62, 0.5], [0.72, 0.74], [0.5, 0.82], [0.34, 0.62], [0.24, 0.42]]); for (const [x, y, t] of [[0.42, 0.34, "41"], [0.56, 0.52, "43"], [0.44, 0.66, "39"]] as const) { disc("#ffcf3a", x, y, 0.045); text(t, x + 0.1, y + 0.005, 0.085, "#1c2a3a"); } fill("#0e2c52", 0, 0.86, 1, 0.14); text("الطقس", 0.84, 0.93, 0.085, "#f4f1ea"); fill("#ffcf3a", 0.05, 0.9, 0.4, 0.035); });
  // a cartoon: a cat and a kite
  cell(PIC.cartoon, () => { grad("#8fd3f2", "#d6f0fa", 0, 0.7); fill("#7cc35a", 0, 0.7, 1, 0.3); disc("#ffe45a", 0.84, 0.16, 0.08); for (const x of [0.2, 0.46]) { disc("#ffffff", x, 0.2, 0.06); disc("#ffffff", x + 0.07, 0.22, 0.05); disc("#ffffff", x - 0.06, 0.23, 0.04); } disc("#f29a3a", 0.34, 0.66, 0.13); disc("#f29a3a", 0.34, 0.48, 0.09); blob("#f29a3a", [[0.27, 0.44], [0.28, 0.36], [0.33, 0.42]]); blob("#f29a3a", [[0.41, 0.44], [0.4, 0.36], [0.35, 0.42]]); disc("#1c1c1c", 0.31, 0.47, 0.012); disc("#1c1c1c", 0.37, 0.47, 0.012); blob("#e2507a", [[0.34, 0.5], [0.325, 0.485], [0.355, 0.485]]); blob("#d9364a", [[0.68, 0.3], [0.76, 0.4], [0.68, 0.52], [0.6, 0.4]]); g.strokeStyle = "#5a4a3a"; g.lineWidth = c * 0.008; g.beginPath(); g.moveTo(0.68 * c, 0.52 * c); g.quadraticCurveTo(0.6 * c, 0.66 * c, 0.46 * c, 0.64 * c); g.stroke(); });
  // far mountains over a lake
  cell(PIC.peaks, () => { grad("#9cc3e6", "#e9eef0", 0, 0.6); blob("#7d8da6", [[0, 0.6], [0.18, 0.3], [0.34, 0.5], [0.52, 0.22], [0.72, 0.5], [0.86, 0.36], [1, 0.56], [1, 0.62], [0, 0.62]]); blob("#f4f6f8", [[0.52, 0.22], [0.58, 0.32], [0.52, 0.3], [0.47, 0.33]]); blob("#f4f6f8", [[0.18, 0.3], [0.22, 0.37], [0.15, 0.36]]); blob("#3f6a4a", [[0, 0.62], [0.3, 0.56], [0.6, 0.6], [1, 0.57], [1, 0.68], [0, 0.68]]); grad("#4f86a8", "#2a5a7c", 0.66, 1); for (let k = 0; k < 10; k++) fill("rgba(255,255,255,0.35)", r(), 0.7 + r() * 0.28, 0.06 + r() * 0.1, 0.006); });
}

let made: { texture: THREE.DataArrayTexture; next: number; S: number } | null = null;

/** the materials' array texture (made at the first asking: pale at first, its layers drawn a few milliseconds each over the next second) */
export function surfaceTexture(mobile = false): THREE.DataArrayTexture {
  if (made) return made.texture;
  const S = mobile ? 256 : 512, data = new Uint8Array(S * S * 4 * LAYERS).fill(219);
  const t = new THREE.DataArrayTexture(data, S, S, LAYERS);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = mobile ? 4 : 8;
  t.needsUpdate = true;
  made = { texture: t, next: 0, S };
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = S;
    const g = canvas.getContext("2d", { willReadFrequently: true })!;
    const soft = clouds(256, 4, 5, 101), fine = clouds(256, 64, 2, 102);
    const step = (): void => {
      const m = made!;
      if (m.next >= LAYERS) return;
      drawLayer(g, m.next, S, data, soft, fine);
      t.addLayerUpdate(m.next);
      t.needsUpdate = true;
      m.next++;
      setTimeout(step, 12);
    };
    step();
  }
  return t;
}

/** The board of the prayers' times in every mosque, as it is today (world/life/prayer.ts `TODAY`): its own small piece of the pictures drawn again. */
export function repaintBoard(): void {
  const m = made;
  // (not drawn yet: it'll be today's when it is)
  if (!m || m.next <= Layer.Pictures) return;
  const { S } = m, canvas = document.createElement("canvas"), c = S / 4, x0 = (PIC.prayerTimes % 4) * c, y0 = Math.floor(Math.floor(PIC.prayerTimes / 4) * S / PIC_ROWS), h = Math.ceil(S / PIC_ROWS) + 1;
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  pictures(g, S, PIC.prayerTimes);
  const px = g.getImageData(x0, y0, c, h).data, data = m.texture.image.data as Uint8Array, at = Layer.Pictures * S * S * 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < c; x++) {
    const s = (y * c + x) * 4;
    // (the rest of the canvas is bare)
    if (px[s + 3]! < 250) continue;
    data.set(px.subarray(s, s + 4), at + ((S - 1 - y0 - y) * S + x0 + x) * 4);
  }
  m.texture.addLayerUpdate(Layer.Pictures);
  m.texture.needsUpdate = true;
}

/** (the graphics card's lost everything it had: every surface again, not only the ones painted since) */
export function resendSurfaces(): void {
  if (!made) return;
  for (let l = 0; l < LAYERS; l++) made.texture.addLayerUpdate(l);
  made.texture.needsUpdate = true;
}

/** are all the layers drawn? */
export const surfacesReady = (): boolean => !!made && made.next >= LAYERS;

/** a layer drawn on the canvas, its grain laid on, into the array */
function drawLayer(g: G, layer: number, S: number, data: Uint8Array, soft: Float32Array, fine: Float32Array): void {
  const d = D[layer]!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.clearRect(0, 0, S, S);
  d.draw(g, S);
  const px = g.getImageData(0, 0, S, S).data, at = layer * S * S * 4, k = 256 / S;
  for (let y = 0; y < S; y++) {
    // (a picture's first row is its top; a texture's is its bottom)
    const src = (S - 1 - y) * S, dst = at + y * S * 4, ny = Math.floor(y * k) * 256;
    for (let x = 0; x < S; x++) {
      const n = ny + Math.floor(x * k), f = d.grain || d.fine ? 1 + (soft[n]! - 0.5) * d.grain * 2 + (fine[(n * 7 + y * 131) & 65535]! - 0.5) * d.fine * 2 : 1;
      const s = (src + x) * 4, q = dst + x * 4;
      data[q] = Math.min(255, px[s]! * f); data[q + 1] = Math.min(255, px[s + 1]! * f); data[q + 2] = Math.min(255, px[s + 2]! * f); data[q + 3] = 255;
    }
  }
}
