/**
 * Al-Bariq's weapons store: six bunkers under their earth, the shed of racks and its trolleys, the earth walls round it; and round
 * the base's edge the launchers' and the radar's places, walled with earth, with the radar's lorry and its mast. As flight.ts.
 */
import { siren } from "./edge";
import type { Kit } from "../../../kit/Kit";
import { rng } from "../../../kit/Kit";
import type { Life } from "../../../kit/lib/places";
import { BEDS, SHED, shelfAt, SIZE, type Bed } from "./racks";
import { mastLattice, type At } from "./flight";
import { bags, crates } from "./homes";
import { FIRE } from "./firing";
import { BATTERY, PLOTS } from "./layout";
import { blastWall, block, board, cargoTruck, CONC, DARK, extinguisher, GALV, lorry, OLIVE, PI, round, SAND, SAND2, slab, STEEL, tug, wallLamp, wheel, type V3 } from "./parts";
import { mil, skinned } from "./skin";

type Steps = Generator<void, void, unknown>;
const EARTH = "#d2b684";

/** a bank of earth along points, its crest `h` up and `top` wide, `foot` out each side (in: the inner side's own) */
export function bank(k: Kit, p: readonly [number, number][], h: number, top: number, foot: number, inner = foot, seed = 1, closed = false): void {
  const n = p.length, r = rng(seed), wob = p.map(() => 0.92 + r() * 0.16);
  const side = (i: number): [number, number] => { const a = p[closed ? (i - 1 + n) % n : Math.max(0, i - 1)]!, b = p[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!, x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [z / l, -x / l]; };
  const row = p.map(([x, z], i) => { const [nx, nz] = side(i), H = h * wob[i]!, at = (o: number, y: number): V3 => [x + nx * o, y, z + nz * o]; return [at(-top / 2 - inner, -0.1), at(-top / 2 - inner * 0.42, H * 0.62), at(-top / 2, H), at(top / 2, H * 1.02), at(top / 2 + foot * 0.45, H * 0.58), at(top / 2 + foot, -0.1)]; });
  skinned(k, () => {
    for (let i = 1; i < (closed ? n + 1 : n); i++) for (let q = 0; q < 5; q++) { const a = row[i - 1]!, b = row[i % n]!; k.quad(a[q]!, a[q + 1]!, b[q + 1]!, b[q]!, EARTH, mil("bank", 0.6)); }
    if (!closed) for (const [e, f] of [[row[0]!, 1], [row[n - 1]!, 0]] as const) for (let q = 1; q < 5; q++) if (f) k.tri(e[0]!, e[q + 1]!, e[q]!, EARTH, mil("bank", 0.7)); else k.tri(e[0]!, e[q]!, e[q + 1]!, EARTH, mil("bank", 0.7));
  });
  for (let i = 1; i < (closed ? n + 1 : n); i++) { const a = p[i - 1]!, b = p[i % n]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]); k.solid((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L, top + (foot + inner) * 0.7, 0, h * 0.95, Math.atan2(-(b[1] - a[1]), b[0] - a[0])); }
}

/** a bunker for munitions: the front wall and its doors to +z, the rest under earth */
function igloo(k: Kit, life: Life, n: number, seed: number): void {
  const Z = 14, W = 11;
  // ---- the earth over it: a long mound, its front held by the wall ----
  const N = 14, M = 9, at = (i: number, j: number): V3 => { const t = i / N * 2 - 1, q = j / M, x = t * 20, prof = Math.max(0, Math.cos(Math.min(1, Math.abs(t) * 1.05) * PI / 2)) ** 0.75, back = q > 0.72 ? Math.max(0, 1 - (q - 0.72) / 0.28) ** 0.6 : 1; return [x, prof * back * 6.6 * (1 + 0.03 * Math.sin(i * 2.1 + j * 1.7 + seed)) - 0.1, Z - 1.0 - q * 32]; };
  skinned(k, () => { for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) k.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), EARTH, mil("bank", 0.55)); });
  // ---- the wall, stepped down to its wings ----
  for (const [x, w, h] of [[0, W, 6.9], [-W / 2 - 2, 4, 5.6], [W / 2 + 2, 4, 5.6], [-W / 2 - 6, 4, 4.0], [W / 2 + 6, 4, 4.0], [-W / 2 - 9.7, 3.6, 2.2], [W / 2 + 9.7, 3.6, 2.2]] as const) { slab(k, x, -0.4, Z - 0.6, w, h + 0.4, 0.8, "#b8ae98", "cast", 0.85); slab(k, x, h, Z - 0.55, w + 0.1, 0.2, 1.1, CONC, "cast", 0.8); k.solid(x, Z - 0.6, w, 0.8, -0.4, h + 0.2); }
  // ---- two doors of thick steel, their hinges, their bars; a hood over; vents out of the top ----
  slab(k, 0, 4.9, Z + 0.7, 7.4, 0.35, 2.2, CONC, "cast", 0.8);
  for (const s of [-1, 1]) { slab(k, s * 1.5, 0.1, Z - 0.1, 2.9, 4.2, 0.3, "#6c7059", "steel", 0.7); k.lod(1); for (const y of [0.7, 2.2, 3.7]) { k.box(s * 2.75, y, Z + 0.1, 0.4, 0.26, 0.2, DARK); k.box(s * 1.5, y, Z + 0.08, 2.5, 0.12, 0.06, "#5c604b"); } k.box(s * 0.3, 1.9, Z + 0.14, 0.08, 0.7, 0.1, STEEL); k.lod(0); slab(k, s * 3.4, 0, Z + 0.2, 0.5, 4.9, 1.2, CONC, "cast", 0.8); }
  k.lod(1); k.box(0, 0.02, Z + 0.35, 7, 0.08, 0.5, "#5d5a52"); for (const x of [-4, 4]) { k.cyl(x, 5.6, 4, 0.28, 1.5, GALV, { seg: 8 }); k.cyl(x, 7.1, 4, 0.42, 0.3, GALV, { seg: 8, top: 0.15 }); }
  round(k, [W / 2 + 0.2, 0, Z - 0.1], [W / 2 + 0.2, 9.2, Z - 0.1], 0.05, STEEL, 5); k.lod(0);
  k.sign(0, 5.35, Z - 0.12, 2.6, 1.1, { ar: `مخزن ${["١", "٢", "٣", "٤", "٥", "٦"][n - 1]}`, en: `STORE ${n}`, style: "plate", bg: "#3d4a33", fg: "#f1ead6" }, { night: 0.4, thick: 0.06 }); k.sign(4.9, 1.7, Z - 0.12, 1.5, 1.1, { ar: "خطر", en: "DANGER", style: "plate", bg: "#e8862a", fg: "#15171a" }, { night: 0.2, thick: 0.04 });
  for (const s of [-1, 1]) wallLamp(k, s > 0 ? life : null, s * 4.6, 4.2, Z - 0.15);
  k.place(-5.4, 0, Z + 1, 0, () => extinguisher(k)); k.solid(0, -2, 26, 28, 0, 5); k.solid(0, Z - 0.1, 6, 0.4, 0, 4.4);
}

/** a rack of shelves for them, or a trolley: saddles under each, straps over */
function bed(k: Kit, b: Bed): void {
  const [half, fin, body] = SIZE[b.what], w = b.wide, L = Math.max(1.5, half * 1.5), n = b.across, x = (i: number): number => (i - (n - 1) / 2) * (fin * 2 + 0.14), P = b.trolley ? "#c8a63a" : "#7f8a6e";
  k.lod(1);
  if (b.trolley) {
    for (const s of [-1, 1]) { k.box(s * (w / 2 - 0.1), 0.5, 0, 0.12, 0.16, L + 0.6, P); k.box(0, 0.62, s * L * 0.42, w, 0.14, 0.12, P); } k.box(0, 0.5, 0, 0.14, 0.14, L + 0.9, P);
    for (const s of [-1, 1]) for (const z of [-L / 2, L / 2]) wheel(k, s * (w / 2 + 0.05), z, 0.3, 0.2); k.lod(1); k.beam(0, 0.5, L / 2 + 0.4, 0, 0.32, L / 2 + 1.7, 0.08, DARK); k.box(0, 0.26, L / 2 + 1.75, 0.2, 0.12, 0.2, DARK);
  } else {
    const top = shelfAt(b, b.shelves - 1) + fin * 2 + 0.2;
    for (const s of [-1, 1]) for (const z of [-L / 2, L / 2]) { k.box(s * w / 2, 0, z, 0.1, top, 0.1, P); k.box(s * w / 2, 0, z, 0.26, 0.03, 0.26, DARK); }
    for (let f = 0; f < b.shelves; f++) { const y = shelfAt(b, f); for (const z of [-L / 2, L / 2]) k.box(0, y - 0.12, z, w, 0.12, 0.09, P); for (const s of [-1, 1]) k.box(s * w / 2, y - 0.12, 0, 0.07, 0.1, L, P); }
    k.beam(-w / 2, 0.2, -L / 2, w / 2, top - 0.1, -L / 2, 0.035, STEEL); k.beam(w / 2, 0.2, -L / 2, -w / 2, top - 0.1, -L / 2, 0.035, STEEL);
  }
  k.lod(2);
  for (let f = 0; f < b.shelves; f++) { const y = shelfAt(b, f), c = y + fin + 0.05; for (let i = 0; i < n; i++) for (const z of [-L / 2, L / 2]) { k.box(x(i), y - (b.trolley ? 0.02 : 0), z, body * 1.7, Math.max(0.03, c - body - y + 0.03), 0.12, "#2f322d"); for (const s of [-1, 1]) k.box(x(i) + s * body * 0.95, y, z, 0.05, c - y - body * 0.2, 0.12, "#2f322d"); k.box(x(i), c + body, z, body * 1.4, 0.012, 0.05, "#d8a81c"); } }
  k.lod(1); if (!b.trolley) k.sign(0, shelfAt(b, b.shelves - 1) + fin * 2 + 0.24, L / 2 + 0.02, Math.min(1.5, w), 0.32, { en: b.what === "jdam" || b.what === "jdam2" || b.what === "paveway" || b.what === "kab500" ? "INERT" : "TRAINING", style: "plate", bg: "#24437c", fg: "#ffffff" }, { thick: 0.03 });
  k.lod(0); k.solid(0, 0, w + 0.1, half * 2, 0, b.trolley ? 1.4 : shelfAt(b, b.shelves - 1) + fin * 2);
}

/** the racks and the trolleys of a part of the base */
export function beds(k: Kit, at: At, mine: (b: Bed) => boolean): void { for (const b of BEDS) if (mine(b)) at(b.u, b.v, b.turn, () => bed(k, b)); }
export function* weapons(k: Kit, life: Life, at: At): Steps {
  let n = 0;
  for (const p of PLOTS) if (p.what === "igloo") { const i = ++n; at(p.u, p.v, p.turn, () => igloo(k, life, i, i * 1.7)); yield; }
  at(SHED.u, SHED.v, 0, () => {
    const { w, d, h } = SHED, B = 8;
    for (let b = 0; b <= B; b++) { const x = -w / 2 + b * w / B; for (const z of [-d / 2 + 0.4, d / 2 - 0.4]) { slab(k, x, 0, z, 0.32, h, 0.32, OLIVE, "steel", 0.55); slab(k, x, -0.1, z, 0.8, 0.5, 0.8, CONC, "cast", 0.8); k.solid(x, z, 0.8, 0.8, 0, h); } k.lod(1); k.beam(x, h, -d / 2, x, h + 1.4, 0, 0.18, OLIVE); k.beam(x, h, d / 2, x, h + 1.4, 0, 0.18, OLIVE); k.beam(x, h, -d / 2, x, h, d / 2, 0.14, OLIVE); k.lod(0); }
    skinned(k, () => { const X = w / 2 + 1, Z = d / 2 + 1; for (const [o, c, f] of [[0, "#a59c7c", 0], [-0.1, "#cfc6aa", 1]] as const) { const e: V3[] = [[-X, h - 0.1 + o, Z], [X, h - 0.1 + o, Z], [X, h + 1.45 + o, 0], [-X, h + 1.45 + o, 0]], g: V3[] = [[X, h - 0.1 + o, -Z], [-X, h - 0.1 + o, -Z], [-X, h + 1.45 + o, 0], [X, h + 1.45 + o, 0]]; for (const q of [e, g]) if (f) k.quad(q[1]!, q[0]!, q[3]!, q[2]!, c, mil("ribs", 0.3)); else k.quad(q[0]!, q[1]!, q[2]!, q[3]!, c, mil("ribs", 0.7)); } });
    k.solid(0, 0, w + 2, d + 2, h, h + 1.5);
    slab(k, 0, -0.1, -d / 2, w, 1.3, 0.3, CONC, "cast", 0.7); k.solid(0, -d / 2, w, 0.3, 0, 1.2);
    k.lod(1); for (let b = 0; b < B; b++) for (const z of [-4.5, 5]) { const x = -w / 2 + (b + 0.5) * w / B; k.box(x, h + 0.3, z, 1.5, 0.1, 0.4, "#fff1d6", { night: 1 }); if (z < 0 || b % 2) k.lampLight(life.lamps, x, h + 0.2, z); } for (let b = 0; b < 15; b++) k.box(-w / 2 + 3 + b * 5.86, 0.012, 0.6, 5.2, 0.01, 0.14, "#d8a81c"); k.lod(0);
    k.sign(0, h - 0.15, d / 2 + 1.06, 12, 1.2, { ar: "مستودع الذخيرة", en: "WEAPONS STORE", style: "street", bg: "#3d4a33", fg: "#f1ead6" }, { night: 0.5, thick: 0.1 });
    for (const x of [-w / 2 + 1.4, 0, w / 2 - 1.4]) k.place(x, 0, 8, 0, () => extinguisher(k)); k.place(-10.4, 0, 24, PI / 2, () => tug(k)); k.place(26, 0, 24, -PI / 2 + 0.05, () => cargoTruck(k)); k.place(41, 0, 22, 0.3, () => crates(k, 4)); k.place(44, 0, 26, 0.1, () => crates(k, 7));
  }); yield;
  beds(k, at, b => b.u > 1000); yield;
  // (earth between the shed and the stores to its east; the store's own small gatehouse)
  at(SHED.u, SHED.v, 0, () => { bank(k, [[60, -20], [64, -4], [64, 16], [60, 34]], 4.2, 1.4, 5, 5, 3); });
  at(1112, 560, 0, () => { k.place(-9, 0, -5, PI / 2, () => block(k, { w: 7, d: 5, h: 3.2, seed: 91, front: [{ x: -1.6, w: 1.1, h: 2.2 }], pitch: 2.8, lit: 1, life })); k.place(28.5, 0, -11, 0, () => bags(k)); board(k, 32, -30, 5, { ar: "منطقة محظورة", en: "Restricted Area" }, PI); });
  yield;
}

// ---- the launchers' places -----------------------------------------------------------------------------------
/** the rifle range (firing.ts): a roof over the line, a bench and sandbags to each lane, the papers on their frames, earth round the far end */
export function* rifles(k: Kit, life: Life, at: At): Steps {
  at(FIRE.u, FIRE.v, FIRE.turn, () => {
    const L = 24, D = 7, Z = -2.2;
    // ---- the line: a slab, a sheet roof on steel posts, a lamp under it ----
    slab(k, 0, 0, Z, L, 0.05, D, CONC, "cast", 0.7);
    for (const x of [-11, -4, 4, 11]) for (const z of [Z - 3, Z + 3]) { k.box(x, 0.02, z, 0.36, 0.1, 0.36, CONC); k.box(x, 0.1, z, 0.13, z > Z ? 3.35 : 2.95, 0.13, STEEL); k.solid(x, z, 0.2, 0.2, 0, 3); }
    skinned(k, () => k.quad([-L / 2, 3.08, Z - 3.6], [L / 2, 3.08, Z - 3.6], [L / 2, 3.56, Z + 3.7], [-L / 2, 3.56, Z + 3.7], SAND2, { ...mil("ribs", 0.5), both: true }));
    k.box(0, 3.36, Z + 3, L, 0.14, 0.1, STEEL); k.box(0, 2.98, Z - 3, L, 0.14, 0.1, STEEL); for (const x of [-11, -4, 4, 11]) k.beam(x, 3.02, Z - 3.4, x, 3.46, Z + 3.5, 0.1, STEEL);
    // (the line itself, red; each lane's number behind it on the slab and over it on the roof's edge)
    k.box(0, 0.05, 0.55, L - 1, 0.012, 0.12, "#b3261f");
    FIRE.lanes.forEach((x, i) => {
      k.place(x + 1.25, 0.05, 0.1, 0, () => { k.box(0, 0.74, 0, 0.9, 0.05, 0.6, "#8a6a43"); for (const a of [-0.38, 0.38]) for (const c of [-0.24, 0.24]) k.box(a, 0, c, 0.05, 0.74, 0.05, STEEL); k.lod(1); k.box(-0.2, 0.79, 0.05, 0.3, 0.14, 0.18, OLIVE); k.box(0.2, 0.79, -0.05, 0.16, 0.03, 0.22, DARK); k.lod(0); k.solid(0, 0, 0.9, 0.6, 0, 0.8); });
      skinned(k, () => { for (const [y, w] of [[0.05, 1.5], [0.24, 1.3]] as const) k.box(x, y, 1.05, w, 0.2, 0.42, "#b79f76", mil("bags", 0.7)); }); k.solid(x, 1.05, 1.5, 0.42, 0, 0.45);
      k.sign(x, 3.05, Z + 3.72, 0.5, 0.42, { ar: ["١", "٢", "٣", "٤"][i]!, en: `${i + 1}`, style: "plate", bg: "#f1ead6", fg: "#15171a" }, { thick: 0.03, double: true });
      if (i % 2) wallLamp(k, life, x, 3.0, Z - 2.9);
    });
    // ---- behind them: benches, chests, the board of rules, the red flag ----
    for (const x of [-7, 0]) { k.box(x, 0.48, Z - 2.1, 2.6, 0.06, 0.36, "#8a6a43"); for (const s of [-1, 1]) k.box(x + s * 1.1, 0.05, Z - 2.1, 0.07, 0.43, 0.32, STEEL); k.solid(x, Z - 2.1, 2.6, 0.36, 0, 0.5); }
    k.place(8.6, 0.05, Z - 1.9, 0, () => crates(k, 7));
    k.place(-13.6, 0, Z - 1, 0.5 + PI, () => { for (const s of [-1, 1]) k.box(s * 1.25, 0, 0, 0.09, 2.5, 0.09, STEEL); k.sign(0, 1.15, 0.06, 2.7, 1.3, { ar: "قف خلف الخط الأحمر", en: "STAY BEHIND RED LINE", style: "plate", bg: "#7d241c", fg: "#ffffff" }, { thick: 0.05, double: true, night: 0.25 }); k.solid(0, 0, 2.7, 0.15, 0, 2.5); });
    k.cyl(13.4, 0, -0.5, 0.05, 7, GALV, { seg: 7 }); for (let i = 0; i < 4; i++) { const w = (q: number) => 0.16 * Math.sin(q * 1.7) * q / 4; k.quad([13.45 + i * 0.36, 6.0, -0.5 + w(i)], [13.81 + i * 0.36, 6.0, -0.5 + w(i + 1)], [13.81 + i * 0.36, 6.9, -0.5 + w(i + 1)], [13.45 + i * 0.36, 6.9, -0.5 + w(i)], "#c3261d", { both: true }); } k.solid(13.4, -0.5, 0.15, 0.15, 0, 7);
  });
  yield;
  at(FIRE.u, FIRE.v, FIRE.turn, () => {
    // ---- the papers: rings on cream, on a frame of battens; marks of old holes in the wood ----
    for (const x of FIRE.lanes) k.place(x, 0, FIRE.far, PI, () => {
      const y = FIRE.high; for (const s of [-1, 1]) { k.box(s * 0.58, 0, -0.03, 0.06, 2.15, 0.05, "#8a6a43"); k.beam(s * 0.58, 1.1, -0.05, s * 0.58, 0, -0.8, 0.05, "#7d5f3b"); } for (const q of [0.78, 2.1]) k.box(0, q, -0.03, 1.2, 0.06, 0.04, "#8a6a43");
      k.box(0, y - 0.6, -0.005, 1.08, 1.2, 0.012, "#efe7d2");
      ([[0.46, "#23211f"], [0.44, "#efe7d2"], [0.36, "#23211f"], [0.34, "#efe7d2"], [0.26, "#23211f"], [0.13, "#d9d2be"], [0.12, "#23211f"], [0.03, "#efe7d2"]] as const).forEach(([r, c], i, all) => {
        // (each only its own ring, none lying on another: from the line they'd show through each other)
        if (c === "#efe7d2") return; const n = 28, z = 0.011, inner = all[i + 1]?.[0] ?? 0, p = (q: number, R: number): V3 => [Math.sin(q / n * 2 * PI) * R, y + Math.cos(q / n * 2 * PI) * R, z];
        for (let a = 0; a < n; a++) { k.tri(p(a, inner), p(a + 1, r), p(a, r), c); k.tri(p(a, inner), p(a + 1, inner), p(a + 1, r), c); }
      });
      k.solid(0, -0.02, 1.2, 0.08, 0, 2.1);
    });
    // ---- the earth: the bank behind, one down either side ----
    const H = FIRE.half + 2, N = 12; bank(k, Array.from({ length: N + 1 }, (_, i): [number, number] => [H - i / N * 2 * H, FIRE.bank]), 5.2, 1.8, 6.5, 6.5, 71);
    for (const s of [-1, 1]) bank(k, Array.from({ length: 9 }, (_, i): [number, number] => [s * FIRE.half, 12 + i * 5.2]), 2.3, 0.9, 3, 3, 80 + s);
  });
  yield;
}
export function* battery(k: Kit, life: Life, at: At, which: string): Steps {
  const b = BATTERY.find(q => q.name === which)!, radar = b.what === "radar";
  // (which way the road to it comes in, in its own frame: the earth wall's open there)
  const du = !radar && Math.abs(b.u) > 1700 ? Math.sign(b.u) : 0, dv = du ? 0 : b.v > 0 ? 1 : -1, way = Math.atan2(du, dv) - b.turn;
  at(b.u, b.v, b.turn, () => {
    const pts: [number, number][] = [], N = 30, R = 17.6, open = 0.34, q = (t: number): [number, number] => { const s = Math.sin(t), c = Math.cos(t), m = (Math.abs(s) ** 4 + Math.abs(c) ** 4) ** -0.25; return [s * R * m, c * R * m]; };
    for (let i = 0; i <= N; i++) pts.push(q(way + open + (2 * PI - 2 * open) * i / N));
    bank(k, pts, 3.1, 1.3, 4.6, 1.9, 5 + b.u);
    // (concrete blocks holding the ends, sandbags along the crest)
    for (const e of [pts[0]!, pts[N]!]) k.place(e[0], 0, e[1], way, () => { slab(k, 0, -0.2, 0, 3.4, 2.6, 1.2, CONC, "cast", 0.9); k.solid(0, 0, 3.4, 1.2, 0, 2.4); });
    k.lod(1); for (let i = 3; i < N - 2; i += 6) { const [x, z] = pts[i]!; k.place(x, 2.9, z, Math.atan2(x, z), () => skinned(k, () => k.box(0, 0, 0, 3.2, 0.5, 0.9, "#b79f76", mil("bags", 0.7)))); } k.lod(0);
    const side = q(way + PI * 0.75), sx = side[0] * 0.62, sz = side[1] * 0.62;
    if (!radar) {
      // what stands by a launcher: its generator's cart, a net on poles over crates, a lamp
      k.place(sx, 0, sz, Math.atan2(-sx, -sz), () => { crates(k, 3); }); const [gx, gz] = q(way - PI * 0.72); k.place(gx * 0.64, 0, gz * 0.64, way, () => net(k));
    } else {
      k.place(-4.6, 0, -0.5, 0, () => radarLorry(k)); k.place(7.2, 0, 3, 0, () => cabin(k)); k.place(7.4, 0, -8.6, 0.0, () => { slab(k, 0, 0, 0, 4, 0.5, 4, CONC, "cast", 0.8); mastLattice(k, 26, 1.5); k.lod(1); for (let i = 0; i < 3; i++) { const a = i * 2 * PI / 3; for (const h of [14, 24]) k.beam(0, h, 0, Math.sin(a) * 8.6, 0.2, Math.cos(a) * 8.6, 0.03, STEEL); k.box(Math.sin(a) * 8.6, 0, Math.cos(a) * 8.6, 0.7, 0.4, 0.7, CONC); } for (const [y, t] of [[23, 0], [21, 2.1], [19, 4.2]] as const) k.place(0, y, 0, t, () => { k.box(0, 0, 0.9, 1.0, 1.6, 0.16, "#d9d6cb"); k.box(0, 0.6, 0.5, 0.12, 0.12, 0.7, STEEL); }); k.halo(0, 26.4, 0, 2.2, "#ff3a26", 0.7); k.lod(0); });
    }
    k.place(...(([x, z]): [number, number, number] => [x * 0.7, 0, z * 0.7])(q(way + PI * 0.42)), way, () => { k.lod(1); k.box(0, 0, 0, 0.5, 0.3, 0.5, CONC); k.cyl(0, 0.3, 0, 0.07, 5.5, STEEL, { seg: 6 }); siren(k, 4.4); k.lod(1); k.box(0, 5.7, 0.3, 0.5, 0.14, 0.7, "#6c7274"); k.box(0, 5.66, 0.3, 0.42, 0.04, 0.6, "#ffe7bd", { night: 1 }); k.lampLight(life.lamps, 0, 5.6, 0.4); k.lod(0); k.solid(0, 0, 0.5, 0.5, 0, 5.6); });
    const [ex, ez] = q(way - open - 0.12); k.place(ex * 1.38, 0, ez * 1.38, way, () => k.sign(0, 0.9, 0, 1.8, 0.8, { ar: b.what === "himars" ? "راجمة الصواريخ" : `الموقع ${"١٢٣٤٥".charAt(+which[1]! - 1)}`, en: radar ? "RADAR" : b.what === "himars" ? "HIMARS" : `SITE ${which}`, style: "plate", bg: "#3d4a33", fg: "#f1ead6" }, { double: true, night: 0.2 }));
  });
  yield;
}
/** a camouflage net on poles, over what's stored under it */
function net(k: Kit): void {
  const at = (i: number, j: number): V3 => { const x = (i / 6 - 0.5) * 8, z = (j / 5 - 0.5) * 6, pole = Math.min(...[[-3, -2], [3, -2], [-3, 2], [3, 2], [0, 0]].map(([a, b]) => Math.hypot(x - a!, z - b!))); return [x * 1.05, Math.max(0.9, 2.9 - pole * 0.34 - (i % 6 && j % 5 ? 0 : 0.9)), z * 1.05]; };
  skinned(k, () => { for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) { const c = ["#8f8557", "#a08f62", "#7c7a50"][(i * 3 + j) % 3]!; k.quad(at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), at(i, j), c, { ...mil("canvas", 0.8), both: true }); } });
  k.lod(1); for (const [x, z] of [[-3, -2], [3, -2], [-3, 2], [3, 2]] as const) k.box(x, 0, z, 0.07, 2.8, 0.07, "#6b5a3c"); k.lod(0); crates(k, 9); k.place(2.2, 0, 0.6, 0.2, () => crates(k, 2));
}
/** the radar on its lorry: one great flat face, leaning back */
function radarLorry(k: Kit): void {
  lorry(k, 11.6, SAND, 4);
  slab(k, 0, 1.15, 1.9, 2.5, 2.1, 2.4, SAND, "steel", 0.45); slab(k, 0, 1.15, -2.6, 2.5, 0.3, 6.2, SAND2, "steel", 0.6);
  const a = -0.42, c = Math.cos(a), s = Math.sin(a), at = (x: number, y: number, z: number): V3 => [x, 2.0 + y * c - z * s, -3.9 + y * s + z * c + 1.2], W = 2.1, H = 4.6;
  // (the face looks back over the tail, −z: a slab, its rim, its face of small cells)
  skinned(k, () => {
    const f = [at(W, 0, -0.35), at(-W, 0, -0.35), at(-W, H, -0.35), at(W, H, -0.35)] as const, b = [at(-W, 0, 0.35), at(W, 0, 0.35), at(W, H, 0.35), at(-W, H, 0.35)] as const, m = mil("steel", 0.4);
    k.quad(...f, SAND2, m); k.quad(...b, SAND, m); k.quad(f[1], b[0], b[3], f[2], SAND, m); k.quad(b[1], f[0], f[3], b[2], SAND, m); k.quad(f[3], f[2], b[3], b[2], SAND, m); k.quad(f[1], f[0], b[1], b[0], SAND, m);
  });
  k.lod(1);
  const n = 28, C = at(0, H * 0.56, -0.42); for (let i = 0; i < n; i++) { const p = i / n * 2 * PI, q = (i + 1) / n * 2 * PI, e = (t: number): V3 => at(-Math.cos(t) * 1.75, H * 0.56 + Math.sin(t) * 1.75, -0.42); k.tri(C, e(p), e(q), "#8f9182", { gloss: 0.15 }); k.beam(...e(p), ...e(q), 0.09, "#6f7156"); }
  k.lod(2); for (let i = -7; i <= 7; i++) { const x = i * 0.22, y = Math.sqrt(Math.max(0, 1.7 ** 2 - x * x)); k.beam(...at(x, H * 0.56 - y, -0.43), ...at(x, H * 0.56 + y, -0.43), 0.015, "#6b6d60"); k.beam(...at(-y, H * 0.56 + x, -0.43), ...at(y, H * 0.56 + x, -0.43), 0.015, "#6b6d60"); }
  k.lod(1); for (const x of [-1.4, 1.4]) k.beam(x, 1.5, -0.3, ...at(x, 2.9, 0.35), 0.14, STEEL); for (const x of [-0.9, 0, 0.9]) k.box(...at(x, 0.35, -0.38), 0.6, 0.3, 0.05, DARK);
  for (const sx of [-1, 1]) for (const z of [-5, 1]) { k.beam(sx * 1.2, 0.9, z, sx * 2.3, 0.9, z, 0.16, SAND2); k.box(sx * 2.3, 0.1, z, 0.12, 0.8, 0.12, STEEL); k.box(sx * 2.3, 0, z, 0.6, 0.1, 0.6, DARK); } k.lod(0);
  k.solid(0, -3.4, 4.4, 3.4, 1.2, 6);
}
/** the control cabin on its trailer, steps up to its door, air conditioners on its end */
function cabin(k: Kit): void {
  slab(k, 0, 1.0, 0, 2.5, 2.4, 6.2, SAND, "steel", 0.5); slab(k, 0, 0.7, 0, 1.4, 0.3, 6.8, "#4a4c44", "steel", 0.6); for (const s of [-1, 1]) for (const z of [-2.1, -0.9]) wheel(k, s * 1.05, z, 0.48, 0.34);
  k.lod(1); k.box(-1.27, 1.2, 1.6, 0.05, 1.95, 0.85, "#a89a78"); for (let i = 0; i < 4; i++) k.box(-1.65 - (3 - i) * 0.28, i * 0.27 + 0.1, 1.6, 0.28, 0.06, 0.9, GALV); k.box(0, 1.9, 3.3, 1.9, 1.1, 0.5, "#cfc6ae"); for (let i = 0; i < 5; i++) k.box(0, 2.0 + i * 0.18, 3.56, 1.6, 0.05, 0.02, DARK); k.box(-1.32, 3.2, 1.6, 0.12, 0.1, 0.5, "#fff1d6", { night: 1 });
  for (const s of [-1, 1]) k.box(s * 1.1, 0, 2.9, 0.12, 0.9, 0.12, STEEL); round(k, [0.6, 3.4, -2.4], [0.6, 8.2, -2.4], 0.05, STEEL, 5); k.lod(0); k.solid(0, 0, 2.6, 6.8, 0.6, 3.4);
}
export { blastWall };
