/**
 * What stands by Al-Bariq's runway: the shelters, the sunshades over the fighters' apron, the hangars, the control tower and the
 * operations building, the fire station, the workshops, the fuel farm. Each in the plan's frame, about the middle its site's given
 * (sites.ts): `at(u, v, turn)` puts a thing where the plan has it.
 *
 * The aircraft themselves aren't here (the stands are kept empty for them): what's round them is.
 */
import type { Kit } from "../../../kit/Kit";
import { rng } from "../../../kit/Kit";
import * as props from "../../../kit/lib/props";
import type { Life } from "../../../kit/lib/places";
import { HANGARS, PLOTS, SHADES, SHELTER, SHELTERS, type P2 } from "./layout";
import { board, blastWall, block, cageLadder, CONC, crashTender, CREAM, crewLadder, DARK, drums, extinguisher, fuelTruck, GALV, GLASS, OLIVE, PI, pipe, powerCart, round, SAND, SAND2, sheet, slab, STEEL, toolChest, tug, wallLamp, type V3 } from "./parts";
import { mil, skinned } from "./skin";

type Steps = Generator<void, void, unknown>;
export type At = (u: number, v: number, turn: number, build: () => void) => void;

// ---- a hardened shelter ------------------------------------------------------------------------------
/** its arch, `t` 0 … 1 from one foot over to the other: inside, or out over its shell */
function arch(t: number, out: boolean): P2 {
  const a = (1 - t) * PI, c = Math.cos(a), s = Math.sin(a), X = out ? SHELTER.width / 2 : SHELTER.clear / 2, Y = out ? SHELTER.high : 8.1, e = out ? 0.82 : 0.66;
  return [Math.sign(c) * Math.abs(c) ** e * X, Math.max(0, s) ** e * Y];
}
/** the shelter, its sill's middle at 0, the way in from +z */
export function shelter(k: Kit, life: Life, name: string, open: boolean, seed: number): void {
  const N = 22, L = SHELTER.long, r = rng(seed * 97 + 5), COL = ["#b3a88f", "#ada188", "#b9ad92"][seed % 3]!, IN = "#c6c0b0";
  // ---- the shell: cast in rings, a step at every joint; earth banked against its feet ----
  const rings = 6;
  for (let q = 0; q < rings; q++) {
    const z0 = -L * q / rings, z1 = -L * (q + 1) / rings, g = q % 2 ? 0.985 : 1;
    sheet(k, N, 1, (i, j) => { const [x, y] = arch(i / N, true); return [x * g, y * g, j ? z1 : z0]; }, COL, "cast", 0.85, false);
    if (q) for (let i = 0; i < N; i++) { const [a, b] = arch(i / N, true), [c, d] = arch((i + 1) / N, true), zz = z0, big = q % 2 ? 1 : 0; const p: [V3, V3, V3, V3] = [[a, b, zz], [c, d, zz], [c * 0.985, d * 0.985, zz], [a * 0.985, b * 0.985, zz]]; skinned(k, () => big ? k.quad(p[3], p[2], p[1], p[0], COL, mil("cast", 0.9)) : k.quad(...p, COL, mil("cast", 0.9))); }
  }
  // (inside: a ribbed steel lining, painted pale)
  sheet(k, N, 6, (i, j) => { const [x, y] = arch(i / N, false); return [x, y, 0.02 - (L - 1.4) * j / 6]; }, IN, "ribs", 0.35, true);
  skinned(k, () => {
    // ---- its face: the ring of the front, thick as the shell ----
    for (let i = 0; i < N; i++) { const [a, b] = arch(i / N, false), [c, d] = arch((i + 1) / N, false), [e, f] = arch((i + 1) / N, true), [g, h] = arch(i / N, true); k.quad([a, b, 0.02], [c, d, 0.02], [e, f, 0.02], [g, h, 0.02], COL, mil("cast", 0.9)); }
    // the back wall, in and out; the exhaust's way out through it, its deflector behind
    for (const [z, s] of [[-L, 1], [-L + 1.4, 0]] as const) for (let i = 0; i < N; i++) { const [a, b] = arch(i / N, !!s), [c, d] = arch((i + 1) / N, !!s); if (s) k.tri([0, 0, z], [c, d, z], [a, b, z], COL, mil("cast", 0.9)); else k.tri([0, 0, z], [a, b, z], [c, d, z], IN, mil("cast", 0.6)); }
    k.box(0, 0.6, -L - 0.2, 6.6, 3.8, 0.5, "#8f8876", mil("cast", 0.9)); k.box(0, 0.9, -L - 0.5, 5.6, 3.2, 0.3, "#2a2926", mil("cast", 1)); k.box(0, 0.9, -L + 1.45, 5.6, 3.2, 0.1, "#23221f", mil("cast", 1));
    k.quad([-4.4, 0, -L - 9], [4.4, 0, -L - 9], [4.4, 0, -L - 5.4], [-4.4, 0, -L - 5.4], CONC, mil("cast", 0.9)); k.quad([4.4, 3.4, -L - 8.6], [-4.4, 3.4, -L - 8.6], [-4.4, 0, -L - 5], [4.4, 0, -L - 5], CONC, mil("cast", 1)); k.quad([-4.4, 3.4, -L - 8.6], [4.4, 3.4, -L - 8.6], [4.4, 0, -L - 8.9], [-4.4, 0, -L - 8.9], CONC, mil("cast", 1));
    for (const s of [-1, 1]) k.tri(...(s > 0 ? [[4.4, 0, -L - 5], [4.4, 0, -L - 8.9], [4.4, 3.4, -L - 8.6]] : [[-4.4, 0, -L - 8.9], [-4.4, 0, -L - 5], [-4.4, 3.4, -L - 8.6]]) as [V3, V3, V3], CONC, mil("cast", 1));
    // ---- earth banked up its sides ----
    for (const s of [-1, 1]) {
      const X = s * (SHELTER.width / 2), foot = s * (SHELTER.width / 2 + 4.6), top = 2.7, n = 8;
      for (let i = 0; i < n; i++) { const z0 = -0.6 - (L - 1) * i / n, z1 = -0.6 - (L - 1) * (i + 1) / n, w = (z: number) => 1 + 0.14 * Math.sin(z * 0.9 + seed), a: V3 = [X - s * 0.7, top * w(z0), z0], b: V3 = [X - s * 0.7, top * w(z1), z1], c: V3 = [foot * w(z1) ** 0.3, -0.05, z1], d: V3 = [foot * w(z0) ** 0.3, -0.05, z0]; if (s > 0) k.quad(a, d, c, b, SAND2, mil("bank", 0.8)); else k.quad(b, c, d, a, SAND2, mil("bank", 0.8)); }
      const e: [V3, V3, V3] = [[X - s * 0.7, 0, -0.6], [foot, -0.05, -0.6], [X - s * 0.7, top, -0.6]]; if (s > 0) k.tri(...e, SAND2, mil("bank", 0.8)); else k.tri(e[1], e[0], e[2], SAND2, mil("bank", 0.8));
    }
    // ---- the doors: two leaves of ribbed steel in their frames, on rails across the front ----
    const D = 8.6, W = SHELTER.clear / 2 + 0.55, off = open ? W + 0.35 : 0.02;
    for (const s of [-1, 1]) {
      const cx = s * (off + W / 2), out = 0.75;
      k.box(cx, 0.22, out, W, D - 0.22, 0.34, "#8e8c74", mil("ribs", 0.75));
      for (const e of [-1, 1]) k.box(cx + e * (W / 2 - 0.16), 0.2, out, 0.32, D - 0.18, 0.52, "#7c7a63", mil("steel", 0.8)); for (const y of [0.2, D * 0.5, D - 0.3]) k.box(cx, y, out, W, 0.3, 0.5, "#7c7a63", mil("steel", 0.8));
      k.beam(cx - W / 2 + 0.2, 0.4, out + 0.24, cx + W / 2 - 0.2, D * 0.5, out + 0.24, 0.16, "#7c7a63", mil("steel", 0.8)); k.beam(cx + W / 2 - 0.2, D * 0.5 + 0.2, out + 0.24, cx - W / 2 + 0.2, D - 0.3, out + 0.24, 0.16, "#7c7a63", mil("steel", 0.8));
    }
    // (the beam they hang from, its legs either side; the rails let into the ground)
    k.box(0, D + 0.05, 0.75, SHELTER.clear * 2 + 4, 0.5, 0.7, "#7c7a63", mil("steel", 0.75));
    for (const s of [-1, 1]) for (const x of [SHELTER.width / 2 + 0.6, SHELTER.clear + 1.7]) k.box(s * x, 0, 0.2, 0.42, D + 0.1, 0.42, "#7c7a63", mil("steel", 0.75));
  });
  for (const z of [0.62, 0.88]) k.box(0, 0.0, z, SHELTER.clear * 2 + 4, 0.055, 0.06, "#5d5a52", { gloss: 0.35 });
  k.lod(1);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const W = SHELTER.clear / 2 + 0.55, x = s * ((open ? W + 0.35 : 0.02) + 1 + i * (W - 2) / 2); k.cyl(x - 0.05, 0.2, 0.62, 0.2, 0.1, DARK, { seg: 10, axis: "x" }); k.cyl(x - 0.05, 0.2, 0.88, 0.2, 0.1, DARK, { seg: 10, axis: "x" }); }
  if (!open) k.box(0, 1.1, 1.05, 0.5, 0.4, 0.08, "#c7a42b");
  // its name over the door, a lamp either side, a red one on top
  k.place(0, 0, 0.0, 0, () => { k.sign(0, D8, 1.16, 2.6, 0.9, { en: name, style: "plate", bg: "#3d4a33", fg: "#f1ead6" }, { night: 0.4, thick: 0.08 }); });
  for (const s of [-1, 1]) wallLamp(k, life, s * 9.2, 7.6, 0.98);
  k.box(0, SHELTER.high, -1, 0.2, 0.25, 0.2, "#ff3a26", { night: 1 });
  // ---- inside ----
  k.lod(1);
  for (const s of [-1, 1]) for (let z = -4; z > -L + 3; z -= 5.6) { const x = s * 6.6; k.box(x, 6.75, z, 0.24, 0.1, 2.4, "#f6f2e4", { night: 1 }); k.box(x, 6.84, z, 0.3, 0.08, 2.5, "#80867f"); if (Math.abs(z + 15.2) < 6) k.lampLight(life.lamps, x, 6.7, z); }
  for (const s of [-1, 1]) { round(k, [s * 9.7, 2.6, -1], [s * 9.7, 2.6, -L + 2], 0.07, "#b3251d", 6); round(k, [s * 9.75, 3.0, -1], [s * 9.75, 3.0, -L + 2], 0.05, "#c8a63a", 6); }
  const side = r() < 0.5 ? -1 : 1;
  k.place(side * 9.0, 0, -7, -side * PI / 2, () => toolChest(k, seed * 3)); k.place(side * 9.0, 0, -9.2, -side * PI / 2, () => toolChest(k, seed * 3 + 1)); k.place(-side * 9.1, 0, -5, 0, () => extinguisher(k));
  k.place(-side * 8.6, 0, -11, 0.1, () => powerCart(k, r() < 0.5 ? "#c8a63a" : OLIVE)); k.place(side * 8.9, 0, -30, -side * PI / 2, () => drums(k, 5, seed));
  k.place(-side * 9.2, 0, -26, side * PI / 2, () => { k.lod(1); k.box(0, 0, 0, 3.4, 0.9, 0.7, "#6d7061"); k.box(0, 0.9, 0, 3.5, 0.06, 0.8, "#3a3c3b"); k.box(-0.8, 0.96, 0, 0.5, 0.3, 0.35, "#a4a8a5"); k.box(0.7, 0.96, 0.05, 0.9, 0.05, 0.4, "#c9c0a4"); k.box(0, 1.5, -0.3, 3.2, 0.9, 0.06, "#7b8074"); k.solid(0, 0, 3.4, 0.8, 0, 1); });
  // (chocks waiting by the wheels' place, the ladder pulled back against the wall)
  for (const s of [-1, 1]) for (const z of [-19.2, -20.9]) k.box(s * 2.6, 0.02, z, 0.42, 0.16, 0.2, "#d8a81c");
  k.place(side * 7.6, 0, -4.4, -side * 0.5, () => crewLadder(k, 2.5));
  k.lod(0);
  // ---- what's solid ----
  const W2 = SHELTER.width / 2, C2 = SHELTER.clear / 2;
  for (const s of [-1, 1]) { k.solid(s * (C2 + W2 + 1.2) / 2, -L / 2, W2 - C2 + 1.2, L, -0.5, 5.4); k.solid(s * (C2 - 1.2), -L / 2, 2.4, L, 6.2, 9); if (open) k.solid(s * (C2 + 0.9 + C2 / 2), 0.75, C2 + 0.6, 0.5, 0, 8.6); }
  k.solid(0, -L / 2, SHELTER.clear, L, 8.1, 9.6); k.solid(0, -L + 0.5, SHELTER.clear, 1.6, 0, 8); k.solid(0, -L - 7, 8.8, 3.8, 0, 2.4);
  if (!open) k.solid(0, 0.75, SHELTER.clear + 1, 0.5, 0, 8.6);
}
const D8 = 8.75;
export function* shelters(k: Kit, life: Life, at: At, from: number, to: number): Steps {
  for (let i = from; i < to; i++) {
    const s = SHELTERS[i]!;
    at(s.u, s.v, s.turn, () => shelter(k, life, s.name, s.open, i + 1)); yield;
    // (blast walls between it and the next, sandbags by a sentry's place)
    if (i % 2 === 0) at(s.u + 46, s.v - Math.cos(s.turn) * 8, s.turn, () => blastWall(k, 16.8, 3)); 
    if (i % 3 === 0) at(s.u - 24, s.v + Math.cos(s.turn) * 6, s.turn, () => { skinned(k, () => { k.box(0, 0, 1.4, 3.2, 1.1, 0.6, "#b79f76", mil("bags", 0.7)); for (const q of [-1, 1]) k.box(q * 1.5, 0, 0.2, 0.6, 1.1, 2.2, "#b79f76", mil("bags", 0.7)); }); k.solid(0, 1.4, 3.2, 0.6, 0, 1.1); });
    yield;
  }
}

// ---- the sunshades ---------------------------------------------------------------------------------------
export function* shades(k: Kit, life: Life, at: At): Steps {
  const { u0, n, pitch, v, depth, clear } = SHADES, P = "#dcd6c4", TOP = "#cdbf9e";
  // (each bay a low vault of ribbed sheet between two rows of columns, on bowed trusses)
  for (let i = 0; i <= n; i++) at(u0 + i * pitch, v, 0, () => {
    for (const s of [-1, 1]) {
      slab(k, 0, -0.3, s * (depth / 2 - 1), 1.0, 0.95, 1.0, CONC, "cast", 0.7);
      skinned(k, () => { k.box(0, 0.65, s * (depth / 2 - 1), 0.36, clear + 0.1, 0.36, P, mil("steel", 0.55)); for (const q of [-1, 1]) if (i + q >= 0 && i + q <= n) k.beam(0, clear - 1.5, s * (depth / 2 - 1), q * 2.1, clear + 0.55, s * (depth / 2 - 1), 0.16, P, mil("steel", 0.5)); });
      k.lod(1); for (let q = 0; q < 5; q++) k.box(0, 0.65 + q * 0.3, s * (depth / 2 - 1), 0.4, 0.3, 0.4, q % 2 ? "#1f2022" : "#d8a81c"); k.lod(0);
      k.solid(0, s * (depth / 2 - 1), 1, 1, -0.3, 0.65); k.solid(0, s * (depth / 2 - 1), 0.4, 0.4, 0, clear);
    }
    skinned(k, () => { k.box(0, clear + 0.1, 0, 0.24, 0.3, depth - 1, P, mil("steel", 0.5)); k.box(0, clear + 0.9, 0, 0.18, 0.18, depth - 1, P, mil("steel", 0.5)); });
    k.lod(1); for (let q = 0; q < 10; q++) k.beam(0, clear + (q % 2 ? 0.3 : 0.95), -depth / 2 + 0.6 + q * 2.38, 0, clear + (q % 2 ? 0.95 : 0.3), -depth / 2 + 0.6 + (q + 1) * 2.38, 0.08, P); k.lod(0);
    // (between one bay and the next, what a jet's looked after with)
    if (i > 0 && i < n) k.place(0, 0, 0, 0, () => {
      const r = rng(i * 131);
      k.place(0, 0, -7.6, 0, () => extinguisher(k));
      if (i % 2) k.place(0.2, 0, 3.4, r() * 0.3, () => powerCart(k, i % 4 === 1 ? "#c8a63a" : OLIVE)); else k.place(0, 0, 5, PI / 2, () => toolChest(k, i));
      if (i % 3 === 0) k.place(0, 0, -2.6, r() * 0.2, () => crewLadder(k, 2.4));
      if (i % 4 === 2) k.place(0.1, 0, -4.4, 0.05, () => tug(k));
      if (i % 5 === 1) k.place(0, 0, 7.4, 0, () => drums(k, 3, i));
      k.lod(1); for (const z of [-5.4, 6.4]) { k.cyl(0.9, 0, z, 0.16, 0.62, "#e2641c", { seg: 8, top: 0.04 }); k.cyl(0.9, 0.3, z, 0.12, 0.1, "#f2efe6", { seg: 8, top: 0.1 }); }
    });
  });
  yield;
  for (let i = 0; i < n; i++) {
    at(u0 + (i + 0.5) * pitch, v, 0, () => {
      const N = 8, rise = 1.9, y = (q: number) => clear + 1.02 + rise * Math.sin(q / N * PI) * 0.9;
      sheet(k, N, 1, (a, b) => [-pitch / 2 + a / N * pitch, y(a), b ? -depth / 2 : depth / 2], TOP, "ribs", 0.6); sheet(k, N, 1, (a, b) => [-pitch / 2 + a / N * pitch, y(a) - 0.1, b ? -depth / 2 : depth / 2], "#e2dac3", "ribs", 0.3, true);
      skinned(k, () => { for (const s of [-1, 0, 1]) for (let a = 0; a < N; a++) k.beam(-pitch / 2 + a / N * pitch, y(a) - 0.2, s * (depth / 2 - 1), -pitch / 2 + (a + 1) / N * pitch, y(a + 1) - 0.2, s * (depth / 2 - 1), 0.16, P, mil("steel", 0.5)); for (const s of [-1, 1]) k.box(0, clear + 0.35, s * (depth / 2 - 1), pitch, 0.22, 0.2, P, mil("steel", 0.5)); });
      k.lod(1);
      for (const s of [-1, 1]) for (let a = 0; a < N; a++) k.beam(-pitch / 2 + (a + 0.5) / N * pitch, clear + 0.5, s * (depth / 2 - 1), -pitch / 2 + (a + (a % 2 ? 1 : 0)) / N * pitch, y(a + (a % 2 ? 1 : 0)) - 0.2, s * (depth / 2 - 1), 0.07, P);
      for (const z of [-7, 0, 7]) { k.box(0, y(N / 2) - 0.45, z, 0.5, 0.16, 0.5, "#6a7072"); k.box(0, y(N / 2) - 0.5, z, 0.42, 0.05, 0.42, "#fff1d6", { night: 1 }); }
      k.lampLight(life.lamps, 0, y(N / 2) - 0.5, -4); if (i % 2) k.lampLight(life.lamps, 0, y(N / 2) - 0.5, 6);
      for (const s of [-1, 1]) k.place(0, clear + 0.1, s * (depth / 2 - 0.85), s > 0 ? 0 : PI, () => k.sign(0, 0, 0, 1.9, 0.8, { en: `C${i + 1}`, style: "plate", bg: "#3d4a33", fg: "#f1ead6" }, { night: 0.45, thick: 0.06 }));
      k.lod(0); k.solid(0, 0, pitch, depth, clear + 1, clear + 3);
    });
    if (i % 3 === 2) yield;
  }
}

// ---- the hangars -------------------------------------------------------------------------------------------
export function* hangar(k: Kit, life: Life, h: (typeof HANGARS)[number], open: boolean): Steps {
  // (its front's middle at 0, facing +z, the rest behind it)
  const { w, d, h: H } = h, rise = 6.2, N = 16, X = w / 2, FR = "#8f9a92", WALL = "#cfc4a8", y = (t: number) => H + rise * Math.sin(t * PI) ** 0.9 * 0.98, bays = 8;
  sheet(k, N, 6, (i, j) => [-X - 0.6 + (w + 1.2) * i / N, y(i / N) + 0.25, 0.8 - (d + 1.6) * j / 6], "#b9b6a6", "ribs", 0.65); sheet(k, N, 3, (i, j) => [-X + w * i / N, y(i / N), -d * j / 3], "#d8d4c6", "ribs", 0.25, true);
  slabs(); yield;
  function slabs(): void {
    for (const s of [-1, 1]) { slab(k, s * X, 2.6, -d / 2, 0.36, H - 2.6 + 0.4, d, WALL, "ribs", 0.55); slab(k, s * X, -0.4, -d / 2, 0.6, 3.0, d + 0.3, CREAM, "panel", 0.6); }
    slab(k, 0, 2.6, -d, w, H - 2.2, 0.36, WALL, "ribs", 0.55); slab(k, 0, -0.4, -d, w, 3.0, 0.6, CREAM, "panel", 0.6);
    skinned(k, () => { for (const z of [0.02, -d]) for (let i = 0; i < N; i++) { const a = i / N, b = (i + 1) / N, p: [V3, V3, V3, V3] = [[-X + w * a, z ? H : H - 1, z], [-X + w * b, z ? H : H - 1, z], [-X + w * b, y(b) + 0.2, z], [-X + w * a, y(a) + 0.2, z]]; if (!z || z > -1) { k.quad(...p, WALL, mil("ribs", 0.5)); k.quad(p[1], p[0], p[3], p[2], "#d8d4c6", mil("ribs", 0.3)); } else { k.quad(p[1], p[0], p[3], p[2], WALL, mil("ribs", 0.5)); k.quad(...p, "#d8d4c6", mil("ribs", 0.3)); } } });
  }
  // ---- the frames: columns and bowed trusses ----
  for (let b = 0; b <= bays; b++) {
    const z = -d * b / bays + (b === 0 ? -0.6 : b === bays ? 0.6 : 0);
    skinned(k, () => { for (const s of [-1, 1]) { k.box(s * (X - 0.6), 0, z, 0.7, H, 0.35, FR, mil("steel", 0.4)); } for (let i = 0; i < N; i++) { k.beam(-X + w * i / N, y(i / N) - 0.35, z, -X + w * (i + 1) / N, y((i + 1) / N) - 0.35, z, 0.24, FR, mil("steel", 0.35)); k.beam(-X + w * i / N, y(i / N) * 0.86 - 0.2, z, -X + w * (i + 1) / N, y((i + 1) / N) * 0.86 - 0.2, z, 0.2, FR, mil("steel", 0.35)); } });
    k.lod(1); for (let i = 0; i < N; i++) k.beam(-X + w * (i + (i % 2)) / N, y((i + (i % 2)) / N) - 0.35, z, -X + w * (i + 1 - (i % 2)) / N, y((i + 1 - (i % 2)) / N) * 0.86 - 0.2, z, 0.13, FR);
    if (b < bays) for (const x of [-0.72, -0.28, 0.28, 0.72]) { const xx = x * X, yy = y((x + 1) / 2) * 0.86 - 0.6; k.cyl(xx, yy, z - d / bays / 2, 0.42, 0.3, "#5e6365", { seg: 8, top: 0.16 }); k.cyl(xx, yy - 0.03, z - d / bays / 2, 0.38, 0.04, "#fff4dc", { seg: 8, night: 1 }); if (open && b % 2 && Math.abs(x) < 0.5) k.lampLight(life.floods, xx, yy, z - d / bays / 2); }
    k.lod(0); if (b % 3 === 2) yield;
  }
  // (daylight through a band of old glass along the eaves)
  for (const s of [-1, 1]) k.box(s * (X + 0.02), H - 4.2, -d / 2, 0.42, 1.7, d - 4, "#8fa3a6", { gloss: 0.6, night: 0.3 });
  // ---- the doors: six leaves, three rails, run back behind one another ----
  const leaf = w / 6, OPEN = open ? [0, 0, 0, 5, 5, 5] : [0, 1, 2, 3, 4, 5], DH = H - 1;
  for (let i = 0; i < 6; i++) {
    const x = -X + leaf * (OPEN[i]! + 0.5), rail = open ? (i < 3 ? i : 5 - i) : (i % 3), z = 0.5 + rail * 0.62;
    slab(k, x, 0.15, z, leaf + 0.1, DH, 0.3, i % 2 ? "#a9ab98" : "#a3a592", "ribs", 0.6);
    skinned(k, () => { for (const s of [-1, 1]) k.box(x + s * leaf / 2, 0.12, z, 0.26, DH, 0.44, "#7f8272", mil("steel", 0.6)); for (const q of [0.12, DH * 0.34, DH * 0.68, DH - 0.2]) k.box(x, q, z, leaf, 0.26, 0.42, "#7f8272", mil("steel", 0.6)); });
    k.lod(1); for (let q = -1; q <= 1; q++) k.box(x + q * leaf * 0.3, DH * 0.72, z + 0.17, leaf * 0.2, 1.5, 0.04, GLASS, { gloss: 0.85, night: 0.3 });
    if (i === 1 || i === 4) { k.box(x, 0.15, z + 0.18, 1.0, 2.1, 0.06, "#6d705f"); k.box(x, 2.6, z + 0.2, 1.2, 0.08, 0.3, STEEL); }
    k.lod(0); k.solid(x, z, leaf, 0.4, 0, DH);
  }
  for (const q of [0, 1, 2]) for (const s of [-0.1, 0.1]) k.box(0, 0, 0.5 + q * 0.62 + s, w + 4, 0.05, 0.05, "#5d5a52", { gloss: 0.35 });
  slab(k, 0, DH + 0.1, 1.12, w + 2, 1.0, 2.2, "#7f8272", "steel", 0.6);
  k.sign(0, H + 1.6, 1.1, 15, 2.6, { ar: `حظيرة ${h.name === "N1" ? "١" : "٢"}`, en: `HANGAR ${h.name}`, style: "street", bg: "#3d4a33", fg: "#f1ead6" }, { night: 0.5, thick: 0.15 });
  for (const s of [-0.75, -0.25, 0.25, 0.75]) wallLamp(k, null, s * X, DH + 1.3, 2.1);
  for (const s of [-1, 1]) { k.place(s * X, 0, -4, s * PI / 2, () => cageLadder(k, H)); k.solid(s * X, -d / 2, 0.8, d, -0.5, H); } k.solid(0, -d, w, 0.8, -0.5, H); k.solid(0, -d / 2, w, d, H + 1, H + rise);
  yield;
  // ---- the offices along one side, outside ----
  k.place(X + 5.2, 0, -d / 2, PI / 2, () => block(k, { w: d - 14, d: 9.4, h: 4.2, seed: h.name === "N1" ? 81 : 82, trim: SAND2, front: [{ x: -18, w: 1.8, h: 2.3 }, { x: 12, w: 1.8, h: 2.3 }], back: [], life }));
  yield;
  if (!open) return;
  // ---- inside: a floor of sealed concrete marked out, benches, an engine on its stand, steps up to a wing ----
  skinned(k, () => k.quad([-X + 1, 0.03, 0], [X - 1, 0.03, 0], [X - 1, 0.03, -d + 1], [-X + 1, 0.03, -d + 1], "#aeb0a8", mil("floor", 0.8)));
  k.lod(1); for (const s of [-1, 1]) { k.box(s * (X - 7), 0.034, -d / 2, 0.16, 0.012, d - 6, "#d8a81c"); k.box(s * (X - 12), 0.034, -d / 2, 0.1, 0.012, d - 20, "#e9e7df"); }
  for (let i = 0; i < 7; i++) { const z = -8 - i * 8.6; k.place(-X + 2.4, 0, z, PI / 2, () => { k.lod(1); k.box(0, 0.05, 0, 4.2, 0.85, 0.8, i % 2 ? "#59645a" : "#4f5a66"); k.box(0, 0.9, 0, 4.4, 0.07, 0.95, "#8d7a5c"); k.box(-1.2, 0.97, 0, 0.5, 0.32, 0.4, "#a4a8a5"); k.box(0.9, 0.97, 0.1, 0.8, 0.1, 0.5, "#c0b48f"); k.box(0, 1.6, -0.42, 4.2, 1.1, 0.05, "#7d8a80"); for (let q = 0; q < 7; q++) k.box(-1.8 + q * 0.6, 1.8, -0.38, 0.06, 0.5, 0.04, "#c9cdcc"); k.solid(0, 0, 4.4, 1, 0, 1); }); if (i % 2) k.place(X - 2.6, 0, z, -PI / 2, () => toolChest(k, i)); else k.place(X - 2.6, 0, z, 0, () => drums(k, 4, i)); }
  // (an engine out on its stand: its cans, its pipes)
  k.place(24, 0, -16, 0.2, () => engine(k)); k.place(31, 0, -21, 0.1, () => engine(k));
  for (const [x, z, t, hh] of [[-6.4, -30, 0.1, 2.6], [8.6, -40, PI, 3.4], [6.2, -21, -PI / 2, 2.4]] as const) k.place(x, 0, z, t, () => crewLadder(k, hh));
  k.place(-20, 0, -14, 0.6, () => tug(k)); k.place(-16, 0, -50, 1.4, () => powerCart(k)); k.place(16, 0, -52, 0, () => dock(k));
  // (the crane that runs the length of it)
  skinned(k, () => { k.box(0, H - 1.6, -46, w - 3, 0.9, 1.0, "#c8a63a", mil("steel", 0.35)); k.box(9, H - 2.2, -46, 1.6, 0.7, 1.6, "#5b5f58", mil("steel", 0.4)); }); round(k, [9, H - 2.2, -46], [9, 7, -46], 0.05, DARK, 5); k.box(9, 6.6, -46, 0.5, 0.45, 0.3, "#c8a63a");
  k.sign(0, 9, -d + 0.5, 18, 2.2, { ar: "السلامة أولاً", en: "SAFETY FIRST", style: "plate", bg: "#f2c62a", fg: "#15171a" });
  yield;
}
function engine(k: Kit): void {
  k.lod(1); const G = "#9aa0a0";
  k.cyl(0, 1.35, -2.4, 0.56, 1.2, "#6f6a60", { seg: 16, axis: "z", top: 0.6, gloss: 0.4 }); k.cyl(0, 1.35, -1.2, 0.6, 1.8, G, { seg: 16, axis: "z", gloss: 0.5 }); k.cyl(0, 1.35, 0.6, 0.62, 1.4, "#83888a", { seg: 16, axis: "z", top: 0.56, gloss: 0.45 }); k.cyl(0, 1.35, 2.0, 0.55, 0.1, "#2b2d2e", { seg: 16, axis: "z" });
  k.lod(2); for (let i = 0; i < 7; i++) { const a = i * 0.9, x = Math.sin(a) * 0.66, y = 1.35 + Math.cos(a) * 0.66; round(k, [x, y, -1.4], [x, y, 1.6 - (i % 3) * 0.5], 0.03, i % 2 ? "#c8b27a" : "#5f6466", 5); } for (const z of [-1.2, -0.3, 0.6, 1.4]) k.cyl(0, 1.35, z, 0.645, 0.05, "#5f6466", { seg: 16, axis: "z", caps: false });
  k.lod(1); for (const s of [-1, 1]) { k.beam(s * 0.75, 0.4, -2, s * 0.75, 0.4, 1.8, 0.1, "#c8a63a"); for (const z of [-1.6, 1.4]) { k.beam(s * 0.75, 0.4, z, s * 0.5, 1.0, z, 0.08, "#c8a63a"); k.cyl(s * 0.75 - 0.05, 0.18, z, 0.18, 0.1, "#1c1d1f", { seg: 8, axis: "x" }); } } for (const z of [-1.6, 1.4]) k.beam(-0.75, 0.4, z, 0.75, 0.4, z, 0.08, "#c8a63a");
  k.lod(0); k.solid(0, -0.3, 1.6, 4.6, 0, 2);
}
/** a staging of yellow steel to work on a tail from */
function dock(k: Kit): void {
  k.lod(1); const Y = "#d8a81c";
  for (const x of [-3, 0, 3]) for (const z of [-1.2, 1.2]) k.box(x, 0, z, 0.1, 5.4, 0.1, Y); for (const y of [2.1, 4.3]) { k.box(0, y, 0, 6.2, 0.08, 2.6, GALV); for (const z of [-1.2, 1.2]) for (const q of [0.5, 1]) k.box(0, y + q, z, 6.1, 0.05, 0.05, Y); }
  for (const z of [-1.2, 1.2]) for (const x of [-3, 0]) { k.beam(x, 0.1, z, x + 3, 2.1, z, 0.05, Y); k.beam(x + 3, 2.1, z, x, 4.3, z, 0.05, Y); }
  k.beam(-3.3, 0, 0.7, -3.3, 2.1, -0.9, 0.1, Y); k.lod(0); k.solid(0, 0, 6.2, 2.6, 0, 5.3);
}

// ---- the tower and what's by it -----------------------------------------------------------------------------
const plot = (id: string) => PLOTS.find(p => p.id === id)!;
export function tower(k: Kit, life: Life): void {
  // (the building at its foot; the shaft, eight-sided, its stair windows; the cab, glass leaning out, a gallery round it)
  k.place(0, 0, -2, 0, () => block(k, { w: 28, d: 18, h: 4.6, seed: 71, front: [{ x: 0, w: 2.6, h: 2.6, what: "glass" }], back: [{ x: 8, w: 1.2, h: 2.2 }], kind: "panel", life }));
  const oct = (r: number, i: number): P2 => { const a = (i + 0.5) * PI / 4; return [Math.sin(a) * r, Math.cos(a) * r]; }, ring = (r0: number, y0: number, r1: number, y1: number, col: string, kind: "cast" | "panel" | "render" | "steel", wear: number): void => skinned(k, () => { for (let i = 0; i < 8; i++) { const [a, b] = oct(r0, i), [c, d] = oct(r0, i + 1), [e, f] = oct(r1, i + 1), [g, h] = oct(r1, i); k.quad([a, y0, b], [c, y0, d], [e, y1, f], [g, y1, h], col, mil(kind, wear)); } });
  const disc = (r: number, y: number, col: string, up: boolean): void => skinned(k, () => { for (let i = 0; i < 8; i++) { const [a, b] = oct(r, i), [c, d] = oct(r, i + 1); if (up) k.tri([0, y, 0], [a, y, b], [c, y, d], col, mil("cast", 0.6)); else k.tri([0, y, 0], [c, y, d], [a, y, b], col, mil("cast", 0.6)); } });
  ring(4.6, 0, 4.2, 27, CREAM, "panel", 0.6); ring(4.75, 5.3, 4.75, 5.9, SAND2, "cast", 0.5); ring(4.4, 14, 4.4, 14.5, SAND2, "cast", 0.5); ring(4.3, 22, 4.3, 22.5, SAND2, "cast", 0.5);
  ring(4.2, 27, 6.6, 29.4, SAND2, "cast", 0.6); ring(7.4, 29.4, 7.4, 29.9, CREAM, "cast", 0.6); disc(7.4, 29.9, "#a59c88", true); disc(7.4, 29.4, "#a59c88", false);
  ring(5.4, 29.9, 5.4, 31, CREAM, "panel", 0.4);
  // ---- the cab ----
  for (let i = 0; i < 8; i++) { const [a, b] = oct(5.4, i), [c, d] = oct(5.4, i + 1), [e, f] = oct(6.1, i + 1), [g, h] = oct(6.1, i); k.quad([a, 31, b], [c, 31, d], [e, 34.2, f], [g, 34.2, h], "#1f3a3c", { gloss: 0.92, night: 0.22 }); k.beam(a, 31, b, g, 34.2, h, 0.16, "#e4dfd2"); const m: P2 = [(a + c) / 2, (b + d) / 2], q: P2 = [(e + g) / 2, (f + h) / 2]; k.lod(1); k.beam(m[0], 31, m[1], q[0], 34.2, q[1], 0.07, "#e4dfd2"); k.lod(0); }
  ring(6.9, 34.2, 6.9, 34.9, CREAM, "cast", 0.4); disc(6.9, 34.9, "#b6ad98", true); disc(6.9, 34.2, "#b6ad98", false);
  k.lod(1);
  for (let i = 0; i < 8; i++) { const [a, b] = oct(7.2, i), [c, d] = oct(7.2, i + 1); for (const y of [30.4, 31]) k.beam(a, y, b, c, y, d, 0.05, STEEL); for (let q = 0; q < 4; q++) k.box(a + (c - a) * q / 4, 29.9, b + (d - b) * q / 4, 0.05, 1.1, 0.05, STEEL); }
  for (const y of [8.5, 11, 17, 19.5, 24.6]) for (const t of [0, PI / 2, PI, -PI / 2]) k.place(0, y, 0, t + PI / 8 * 0, () => { const z = 4.6 * Math.cos(PI / 8) - y * 0.0137; k.box(0, 0, z, 0.7, 1.3, 0.08, GLASS, { gloss: 0.85, night: 0.35 }); k.box(0, 1.36, z + 0.1, 1.0, 0.1, 0.34, SAND2); });
  // ---- up on it: its mast, its aerials, a dish turning's a still one here; a red lamp ----
  k.cyl(0, 34.9, 0, 0.16, 5.2, STEEL, { seg: 6, top: 0.08 }); for (const [x, z, h] of [[3, 2, 3.2], [-3.4, 1, 2.6], [2, -3.6, 3.8], [-2, -3, 2.2]] as const) { k.cyl(x, 34.9, z, 0.05, h, "#c9cdcc", { seg: 5 }); } k.box(0, 38.2, 0, 2.2, 0.08, 0.08, STEEL); k.box(0, 37.4, 0, 0.08, 0.08, 1.8, STEEL);
  k.place(0, 36.1, 0, 0.6, () => { k.box(0, 0, 0.5, 2.6, 1.0, 0.12, "#d9d6cb"); k.box(0, 0.3, 0.2, 0.4, 0.4, 0.5, DARK); }); k.box(0, 40.1, 0, 0.26, 0.3, 0.26, "#ff3a26", { night: 1 }); k.halo(0, 40.3, 0, 2.6, "#ff3a26", 0.8);
  for (const s of [-1, 1]) { k.box(s * 2.4, 34.9, 3.4, 1.5, 1.1, 1.1, "#c4c6c2"); }
  k.place(0, 0, 0, 0, () => { for (const t of [PI / 2, -PI / 2]) k.place(Math.sin(t) * 6.6, 28.7, 0, t, () => k.lampLight(life.lamps, 0, 0, 0.5)); });
  k.lod(0); k.solid(0, 0, 8.4, 8.4, 0, 29); k.solid(0, 0, 13, 13, 29.4, 35);
  board(k, -9, 9.6, 4.6, { ar: "برج المراقبة", en: "Control Tower" });
}
export function* flightLine(k: Kit, life: Life, at: At): Steps {
  const put = (id: string, build: (w: number, d: number, h: number) => void): void => { const p = plot(id); at(p.u, p.v, p.turn, () => build(p.w, p.d, p.h)); };
  put("tower", () => tower(k, life)); yield;
  put("operations", (w, d, h) => {
    block(k, { w, d, h, floors: 3, kind: "panel", seed: 11, pitch: 3.4, lit: 0.6, front: [{ x: 0, w: 4, h: 2.8, what: "glass" }], back: [{ x: 0, w: 3, h: 2.6, what: "glass" }, { x: 22, w: 1.3, h: 2.2 }], life });
    k.sign(0, h - 2.6, d / 2 + 0.3, 15, 1.7, { ar: "مبنى العمليات", en: "OPERATIONS", style: "street", bg: "#3d4a33", fg: "#f1ead6" }, { night: 0.5, thick: 0.12 }); k.sign(0, h - 2.6, -d / 2 - 0.3, 15, 1.7, { ar: "مبنى العمليات", en: "OPERATIONS", style: "street", bg: "#3d4a33", fg: "#f1ead6" }, { night: 0.5, thick: 0.12, yaw: PI } as never);
    k.place(-w / 2 + 6, h, 4, 0, () => mastLattice(k, 16)); 
    for (const x of [-16, -8, 8, 16]) { k.place(x, 0, d / 2 + 3, 0, () => props.bollard(k)); } for (const s of [-1, 1]) k.place(s * 5, 0, d / 2 + 4, 0, () => props.pottedPalm(k, s + 4));
  }); yield;
  put("squadron", (w, d, h) => {
    block(k, { w, d, h, floors: 2, seed: 12, lit: 0.6, front: [{ x: -12, w: 3, h: 2.6, what: "glass" }, { x: 20, w: 1.4, h: 2.3 }], back: [{ x: 5, w: 1.6, h: 2.3 }], life });
    k.sign(-12, 4.2, d / 2 + 0.2, 7, 1.1, { ar: "السرب", en: "SQUADRON", style: "street", bg: "#3d4a33", fg: "#f1ead6" }, { night: 0.5, thick: 0.1 });
    // (a shaded bench or two where they wait to be called)
    k.place(6, 0, d / 2 + 5, 0, () => { slab(k, 0, 3.0, 0, 9, 0.14, 4.4, "#9b8f6d", "ribs", 0.5); for (const x of [-4.2, 4.2]) for (const z of [-2, 2]) k.box(x, 0, z, 0.12, 3, 0.12, OLIVE); for (const x of [-2.4, 0.2, 2.8]) k.place(x, 0, -0.8, 0, () => { props.bench(k); life.hangouts.push(...hang(k, "sit")); }); k.solid(0, 0, 9, 4.4, 2.9, 3.2); });
  }); yield;
  put("workshops", (w, d, h) => { block(k, { w, d, h, kind: "ribs", col: "#c4b99b", seed: 13, roof: "sheet", pitch: 30, win: [2, 1], sill: 6.5, front: [-20, -7, 7, 20].map(x => ({ x, w: 7.6, h: 6, what: "roller" as const })), back: [{ x: -14, w: 1.2, h: 2.2 }], life }); k.sign(0, h - 1.9, d / 2 + 0.2, 12, 1.3, { ar: "ورش الصيانة", en: "MAINTENANCE", style: "street", bg: "#3d4a33", fg: "#f1ead6" }, { night: 0.4, thick: 0.1 }); k.place(w / 2 + 4, 0, 6, PI / 2, () => drums(k, 8, 4)); k.place(-13.5, 0, d / 2 + 5, 0.4, () => tug(k)); k.place(13, 0, d / 2 + 6, 0.2, () => engine(k)); }); yield;
  put("fire", (w, d, h) => {
    block(k, { w, d, h: 6.4, kind: "panel", seed: 14, front: [-13, -4.4, 4.2].map(x => ({ x, w: 6.6, h: 5, what: "roller" as const })), back: [{ x: 0, w: 1.4, h: 2.3 }], life }); void h;
    k.place(w / 2 - 4, 0, 4, 0, () => { slab(k, 0, 0, 0, 5, 12, 5, CREAM, "panel", 0.5); slab(k, 0, 12, 0, 5.6, 0.3, 5.6, SAND2, "cast", 0.5); for (let y = 2; y < 11; y += 3) for (const s of [0, PI]) k.place(0, y, 0, s, () => { k.box(0, 0, 2.52, 1.2, 1.4, 0.06, GLASS, { gloss: 0.8, night: 0.3 }); }); k.solid(0, 0, 5, 5, 0, 12); });
    k.sign(-4.4, 5.5, d / 2 + 0.55, 9, 1.0, { ar: "الإطفاء والإنقاذ", en: "FIRE & RESCUE", style: "street", bg: "#a8261f", fg: "#ffffff" }, { night: 0.6, thick: 0.1 });
    k.place(-13, 0, d / 2 + 9, 0, () => crashTender(k)); k.place(-4.2, 0, d / 2 + 8.4, 0.02, () => crashTender(k));
  }); yield;
  yield* fuel(k, life, at);
}
/** a lattice mast `h` high */
export function mastLattice(k: Kit, h: number, w = 0.8, col = "#b7bab5"): void {
  const at = (i: number, y: number): V3 => { const a = i * 2 * PI / 3, q = w * (1 - 0.55 * y / h) / 1.73; return [Math.sin(a) * q, y, Math.cos(a) * q]; };
  for (let i = 0; i < 3; i++) k.beam(...at(i, 0), ...at(i, h), 0.07, col);
  k.lod(1); const st = h > 18 ? 1.5 : 1.1; for (let y = 0, n = 0; y < h - 0.1; y += st, n++) for (let i = 0; i < 3; i++) { k.beam(...at(i, y), ...at((i + 1) % 3, Math.min(h, y + st)), 0.035, col); if (n % 2) k.beam(...at(i, y), ...at((i + 1) % 3, y), 0.035, col); } k.lod(0);
  k.lod(1); k.box(0, h, 0, 0.2, 0.26, 0.2, "#ff3a26", { night: 1 }); k.lod(0); k.solid(0, 0, w, w, 0, h);
}
/** a place to sit or stand told to the people's director */
export function hang(k: Kit, kind: Life["hangouts"][number]["kind"], x = 0, z = 0.1, turn = 0, room = 2): Life["hangouts"] { const p = k.toWorld(x, 0, z); return [{ kind, x: p.x, y: p.y, z: p.z, heading: k.yaw + turn, r: 0.8, room }]; }

function* fuel(k: Kit, life: Life, at: At): Steps {
  const p = plot("fuel");
  at(p.u, p.v, 0, () => {
    // ---- three tanks in their bund, stairs winding up them ----
    for (const [i, u] of [-44, -12, 20].entries()) {
      const R = 11.5, H = 11, n = 28, WH = ["#d9d3c2", "#d2ccba", "#dcd7c8"][i]!;
      sheet(k, n, 1, (a, b) => [u + Math.sin(a / n * 2 * PI) * R, b ? H : 0, -26 + Math.cos(a / n * 2 * PI) * R], WH, "steel", 0.6); sheet(k, n, 1, (a, b) => [u + Math.sin(a / n * 2 * PI) * (b ? 0.01 : R + 0.1), b ? H + 1.5 : H, -26 + Math.cos(a / n * 2 * PI) * (b ? 0.01 : R + 0.1)], "#cfc9b8", "steel", 0.7);
      skinned(k, () => k.cyl(u, -0.3, -26, R + 0.6, 0.5, CONC, { ...mil("cast", 0.8), seg: n }));
      k.lod(1); for (const y of [2.7, 5.4, 8.1]) for (let a = 0; a < n; a++) { const t = a / n * 2 * PI, q = (a + 1) / n * 2 * PI; k.beam(u + Math.sin(t) * (R + 0.02), y, -26 + Math.cos(t) * (R + 0.02), u + Math.sin(q) * (R + 0.02), y, -26 + Math.cos(q) * (R + 0.02), 0.05, "#b9b2a0"); }
      for (let s = 0; s < 40; s++) { const t = 0.4 + s * 0.055, y = (s + 1) * H / 40, x = u + Math.sin(t) * (R + 0.5), z = -26 + Math.cos(t) * (R + 0.5); k.box(x, y - 0.06, z, 0.9, 0.05, 0.3, GALV, { yaw: t }); if (s % 3 === 0) { k.box(u + Math.sin(t) * (R + 0.95), y, -26 + Math.cos(t) * (R + 0.95), 0.05, 1.05, 0.05, "#d8a81c"); } }
      for (let a = 0; a < n; a++) { const t = a / n * 2 * PI, q = (a + 1) / n * 2 * PI; k.beam(u + Math.sin(t) * R, H + 1, -26 + Math.cos(t) * R, u + Math.sin(q) * R, H + 1, -26 + Math.cos(q) * R, 0.05, "#d8a81c"); k.box(u + Math.sin(t) * R, H, -26 + Math.cos(t) * R, 0.05, 1, 0.05, "#d8a81c"); }
      k.place(u, 5.6, -26, 0, () => k.sign(0, 0, R + 0.06, 5, 1.5, { ar: `خزان ${["١", "٢", "٣"][i]}`, en: `TANK ${i + 1}`, style: "plate", bg: "#d9d3c2", fg: "#1c1d1f" }));
      k.lod(0); k.solid(u, -26, R * 1.8, R * 1.8, 0, H);
      pipe(k, [[u, 0.8, -14.2], [u, 0.8, -6], [u + (i - 1) * 0.6, 0.8, 2]], 0.17, i === 1 ? "#b9b2a0" : "#c9c4b5");
    }
    for (const [x, z, w, d] of [[-12, -42, 104, 0.5], [-12, -9, 104, 0.5], [-64, -25.5, 0.5, 33], [40, -25.5, 0.5, 33]] as const) { slab(k, x, -0.3, z, w, 1.5, d, "#b3a78f", "cast", 0.8); k.solid(x, z, w, d, -0.3, 1.2); }
    // ---- the pump house and its pipes, the loading stands ----
    k.place(-46, 0, 14, 0, () => block(k, { w: 16, d: 9, h: 4.4, seed: 21, front: [{ x: -4, w: 3.4, h: 3, what: "roller" }, { x: 4, w: 1.2, h: 2.2 }], life }));
    for (let i = 0; i < 4; i++) pipe(k, [[-36, 0.7 + (i % 2) * 0.45, 2 + i * 0.5], [22, 0.7 + (i % 2) * 0.45, 2 + i * 0.5]], 0.13, ["#c9c4b5", "#8f2b22", "#3f6b8c", "#c9c4b5"][i]);
    for (const x of [-24, -2, 20]) k.place(x, 0, 18, 0, () => {
      slab(k, 0, 4.6, 0, 9, 0.24, 13, "#a59c7c", "ribs", 0.6); for (const a of [-1, 1]) for (const b of [-1, 1]) slab(k, a * 4, 0, b * 5.6, 0.28, 4.6, 0.28, OLIVE, "steel", 0.6);
      slab(k, 0, 0, 0, 1.4, 0.3, 11, CONC, "cast", 0.7); k.lod(1); for (const z of [-2.5, 2.5]) { k.box(0, 0.3, z, 0.8, 1.7, 0.9, "#8f2b22"); k.box(0, 1.2, z + 0.46, 0.5, 0.4, 0.04, "#dfe5e2", { night: 0.5 }); round(k, [0.3, 1.8, z], [1.6, 3.1, z], 0.06, DARK); round(k, [1.6, 3.1, z], [1.9, 1.4, z], 0.05, DARK); } for (const z of [-4, 4]) { k.box(0, 4.52, z, 0.4, 0.07, 1.6, "#fff1d6", { night: 1 }); } k.lampLight(life.lamps, 0, 4.5, 0); k.lod(0);
      k.solid(0, 0, 9, 13, 4.5, 4.9); k.solid(0, 0, 1.4, 11, 0, 1.8); for (const a of [-1, 1]) for (const b of [-1, 1]) k.solid(a * 4, b * 5.6, 0.3, 0.3, 0, 4.6);
    });
    k.place(-21.4, 0, 18.5, 0, () => fuelTruck(k)); k.place(0.8, 0, 17.6, PI, () => fuelTruck(k, OLIVE)); k.place(50, 0, 8, 0, () => fuelTruck(k)); k.place(55.5, 0, 8.4, 0, () => fuelTruck(k)); k.place(61, 0, 7.8, 0, () => fuelTruck(k, OLIVE));
    k.place(34, 0, 14, 0, () => extinguisher(k)); k.place(-34, 0, 14, 0, () => extinguisher(k));
    board(k, 36, 44, 5, { ar: "مستودع الوقود", en: "Fuel Farm" }); k.place(-14, 0, 44, 0, () => k.sign(0, 1.2, 0, 3, 1.4, { ar: "ممنوع التدخين", en: "NO SMOKING", style: "plate", bg: "#c4231d", fg: "#ffffff" }, { double: true }));
  });
  yield;
  const e = plot("engines");
  at(e.u, e.v, e.turn, () => { block(k, { w: e.w, d: e.d, h: e.h, kind: "ribs", col: "#bfb79c", seed: 22, roof: "sheet", pitch: 40, win: [2, 1], sill: 7, front: [-22, 0, 22].map(x => ({ x, w: 8, h: 6.4, what: "roller" as const })), life }); k.sign(0, 8.4, e.d / 2 + 0.2, 13, 1.4, { ar: "ورشة المحركات", en: "ENGINE SHOP", style: "street", bg: "#3d4a33", fg: "#f1ead6" }, { night: 0.4, thick: 0.1 }); for (const x of [-11, 11]) k.place(x, 0, e.d / 2 + 6, 0.1, () => engine(k)); k.place(30, 0, e.d / 2 + 6, 0, () => drums(k, 7, 3)); });
  yield;
}
export { SAND };
