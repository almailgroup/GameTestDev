import type { Kit } from "../../world/kit/Kit";
import { fanous, HUES } from "../../world/real/season/shapes";
import { PLACES, TABLE } from "./iftarPlan";

/**
 * A table set for iftar: a long one with a cloth on it and a bench down each side; at every place dates on a
 * little plate, a bottle of water, soup and a cup of laban; down the middle sambousas, fruit, more
 * dates, a jug of something red and cold, and a lantern. Over it a string of bulbs between two poles.
 * `look`: which cloth, and what's where. In its own frame: +x along it, the ground at 0.
 */
const CLOTHS = [["#8e2430", "#e9d9b4"], ["#1f5a5e", "#ecd9a6"], ["#e9e1cf", "#a8322a"], ["#2d4a7c", "#e8d6a8"]] as const;
export function iftarTable(k: Kit, look: number): void {
  const { long: L, deep: D, bench, top } = TABLE, [cloth, band] = CLOTHS[look % CLOTHS.length]!, rnd = (n: number) => { const s = Math.sin((look + 1) * 57.3 + n * 12.9898) * 43758.5453; return s - Math.floor(s); };
  // the table: legs, top, the cloth hanging a hand down over it with a band round its edge
  for (const x of [-L / 2 + 0.14, L / 2 - 0.14]) for (const z of [-D / 2 + 0.1, D / 2 - 0.1]) k.box(x, 0, z, 0.045, top - 0.03, 0.045, "#7d7f82", { sat: true });
  k.box(0, top - 0.17, 0, L + 0.012, 0.17, D + 0.012, cloth);
  k.box(0, top - 0.172, 0, L + 0.018, 0.028, D + 0.018, band);
  k.box(0, top - 0.004, 0, L - 0.2, 0.006, 0.26, band, { sat: true });
  for (let i = 0; i < 9; i++) k.box(-L / 2 + 0.28 + i * (L - 0.56) / 8, top + 0.001, 0, 0.11, 0.003, 0.11, cloth, { yaw: Math.PI / 4, sat: true });
  // the benches
  for (const s of [-1, 1]) { k.box(0, TABLE.seat - 0.045, s * bench, L - 0.1, 0.045, 0.32, "#a07a4d"); for (const x of [-L / 2 + 0.3, L / 2 - 0.3]) k.box(x, 0, s * bench, 0.05, TABLE.seat - 0.045, 0.28, "#5b5d60", { sat: true }); }
  const T = top + 0.002;
  const date = (x: number, y: number, z: number, n: number) => k.ball(x, y, z, 0.0135, n % 3 ? "#4a2413" : "#6b3616", { seg: 5, squash: 0.75, gloss: 0.4 });
  // every place's
  PLACES.forEach((u, i) => { for (const s of [-1, 1]) {
    const j = i * 2 + (s > 0 ? 1 : 0), z = s * (D / 2 - 0.13), x = u + (rnd(j) - 0.5) * 0.05;
    k.cyl(x, T, z, 0.062, 0.009, "#f4f1ea", { top: 0.075, seg: 10 });
    for (let q = 0; q < 3; q++) date(x + Math.cos(q * 2.1 + j) * 0.027, T + 0.019, z + Math.sin(q * 2.1 + j) * 0.027, q + j);
    // (the water: a clear bottle, a white cap, no maker's name on it; it and the glass past where their hands lie)
    const bx = x + 0.17 * (rnd(j + 20) < 0.5 ? 1 : -1), bz = z - s * 0.13;
    k.cyl(bx, T, bz, 0.03, 0.13, "#c9dfe8", { seg: 7, gloss: 0.9 }); k.cyl(bx, T + 0.13, bz, 0.03, 0.035, "#c9dfe8", { top: 0.013, seg: 7, gloss: 0.9, caps: false }); k.cyl(bx, T + 0.165, bz, 0.015, 0.016, "#f7f7f4", { seg: 6 });
    k.cyl(x - (bx - x) * 0.85, T, z - s * 0.115, 0.025, 0.075, "#fbfaf5", { top: 0.032, seg: 7 });
    // (soup, on some)
    if (rnd(j + 40) < 0.7) { k.cyl(x, T, z - s * 0.16, 0.038, 0.045, "#efe9dc", { top: 0.066, seg: 9, caps: false }); k.cyl(x, T + 0.034, z - s * 0.16, 0.058, 0.002, "#c8842f", { seg: 9 }); }
  } });
  // down the middle
  const tray = (x: number, r: number, col: string) => k.cyl(x, T, 0, r * 0.86, 0.014, col, { top: r, seg: 14, gloss: 0.5 });
  tray(-0.76, 0.13, "#c9ccd0");
  for (let q = 0; q < 9; q++) { const a = q * 2.399, r = 0.03 * Math.sqrt(q), h = q < 5 ? 0.014 : 0.03; k.place(-0.76 + Math.cos(a) * r * 1.5, T + h, Math.sin(a) * r * 1.5, a, () => k.roof(0, 0, 0, 0.062, 0.04, 0.026, q % 2 ? "#c98a3a" : "#b87428")); }
  tray(0.76, 0.12, "#e8e1d2");
  for (let q = 0; q < 6; q++) { const a = q * 1.257, c = ["#e07a1f", "#c23a2c", "#e6b733"][(q + look) % 3]!; k.ball(0.76 + (q < 5 ? Math.cos(a) * 0.058 : 0), T + (q < 5 ? 0.045 : 0.095), q < 5 ? Math.sin(a) * 0.058 : 0, 0.034, c, { seg: 7, gloss: 0.3 }); }
  tray(-1.36, 0.1, "#d8c9a4");
  for (let q = 0; q < 12; q++) { const a = q * 2.399, r = 0.019 * Math.sqrt(q); date(-1.36 + Math.cos(a) * r, T + 0.026 + (q < 5 ? 0.017 : 0), Math.sin(a) * r, q); }
  k.cyl(1.32, T, 0.02, 0.05, 0.16, "#8d1226", { top: 0.042, seg: 10, gloss: 0.8 }); k.cyl(1.32, T + 0.16, 0.02, 0.044, 0.03, "#dfe8ea", { top: 0.05, seg: 10, gloss: 0.8, caps: false });
  const hue = HUES[(look * 2 + 1) % HUES.length]!;
  k.place(0, T, 0, look, () => fanous(k, hue[0], hue[1]), 0.34);
  // the string over it
  const P = L / 2 + 0.34, H = 2.55;
  for (const s of [-1, 1]) { k.box(s * P, 0, 0, 0.3, 0.05, 0.3, "#5b5d60", { sat: true }); k.cyl(s * P, 0.05, 0, 0.022, H - 0.05, "#5b5d60", { seg: 6 }); }
  const n = 14, y = (t: number) => H - 0.04 - 4 * 0.3 * t * (1 - t);
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, xa = -P + 2 * P * a, xb = -P + 2 * P * b;
    k.beam(xa, y(a), 0, xb, y(b), 0, 0.009, "#2a2825");
    if (i) k.ball(xa, y(a) - 0.045, 0, 0.032, "#ffe0a3", { seg: 6, night: 1 });
  }
}
/** how high over the ground the light of its string is, m */
export const STRING_H = 2.3;
