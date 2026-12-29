/**
 * The rest of Al-Bariq: the gate with its chicane and guard house, the car park, the headquarters before the parade ground and its
 * flag, the barracks, the mess hall, the mosque, the clinic, the gym and the pitch, the water tower, the power house, the motor
 * pool and the stores. As flight.ts: each about its plot's middle, its front to +z.
 */
import { rng, type Kit } from "../../../kit/Kit";
import { generator } from "../../../kit/lib/desert";
import { neighbourhoodMosque, substation } from "../../../kit/lib/homes";
import { containerStack, forklift } from "../../../kit/lib/industry";
import type { Life } from "../../../kit/lib/places";
import * as props from "../../../kit/lib/props";
import { parked, vehicleKind } from "../../../traffic/vehicles";
import { GATE, PLOTS } from "./layout";
import { blastWall, block, board, cageLadder, cargoTruck, CONC, CREAM, DARK, drums, fuelTruck, GALV, GLASS, OLIVE, PI, pipe, round, SAND, SAND2, sheet, slab, STEEL, wallLamp, type V3 } from "./parts";
import { mastLattice, type At } from "./flight";
import { mil, skinned } from "./skin";

type Steps = Generator<void, void, unknown>;
const GREEN = "#3d4a33", INK = "#f1ead6", TAN = "#b7a27a", DRAB = "#5f6248";
const plot = (id: string) => PLOTS.find(p => p.id === id)!;
const put = (at: At, id: string, build: (w: number, d: number, h: number) => void): void => { const p = plot(id); at(p.u, p.v, p.turn, () => build(p.w, p.d, p.h)); };
const name = (k: Kit, y: number, z: number, w: number, h: number, ar: string, en: string, x = 0): void => k.sign(x, y, z, w, h, { ar, en, style: "street", bg: GREEN, fg: INK }, { night: 0.5, thick: 0.1 });
/** one of the game's cars, painted for the base */
export function car(k: Kit, id: string, paint: string): void { const v = vehicleKind(id); k.vehicle(id, 0, 0, 0, 0, 0, { paint }); k.solid(0, 0, v.width, v.length, 0, v.height); }
/** a row of palms, from (x0, z0) to (x1, z1) */
function palms(k: Kit, x0: number, z0: number, x1: number, z1: number, n: number, seed: number): void { const r = rng(seed); for (let i = 0; i < n; i++) { const t = n > 1 ? i / (n - 1) : 0.5; k.place(x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t, r() * 6, () => { props.datePalm(k, 5.5 + r() * 2.5, seed * 13 + i); k.lod(1); skinned(k, () => k.cyl(0, -0.1, 0, 0.95, 0.4, "#c9bda0", { ...mil("cast", 0.6), seg: 10 })); k.lod(0); }); } }

// ---- the gate -----------------------------------------------------------------------------------------------
/** a rising barrier's post, its arm `len` long to +x; `up`: how far it's raised, rad */
function barrier(k: Kit, len: number, up: number): void {
  slab(k, 0, 0, 0, 0.9, 0.25, 0.9, CONC, "cast", 0.6); k.box(0, 0.25, 0, 0.42, 1.0, 0.5, "#d8a81c"); k.box(0, 0.7, 0.26, 0.3, 0.3, 0.02, "#1f2022");
  const c = Math.cos(up), s = Math.sin(up), y = 1.05, n = Math.round(len / 0.7);
  for (let i = 0; i < n; i++) k.beam(c * i * len / n, y + s * i * len / n, 0, c * (i + 1) * len / n, y + s * (i + 1) * len / n, 0, 0.1, i % 2 ? "#c4231d" : "#f2efe6", { night: 0.12 });
  k.beam(0, y, 0, -c * 0.9, y - s * 0.9, 0, 0.26, DARK); k.box(c * len, y + s * len, 0.08, 0.12, 0.12, 0.08, "#ff3a26", { night: 1 }); k.solid(0, 0, 0.6, 0.6, 0, 1.3); if (up < 0.3) k.solid(len / 2, 0, len, 0.2, 0.7, 1.3);
}
export function* gate(k: Kit, life: Life, at: At): Steps {
  // (x along the fence, +z out to the desert; the road's two lanes either side of x = 0: the way in's on +x, coming towards −z)
  at(GATE.u, GATE.v, 0, () => {
    // ---- a roof over the lanes, on eight columns, its name across it ----
    for (const s of [-1, 1]) for (const z of [-3.2, -13.2]) { slab(k, s * 7.1, 0, z, 0.8, 6, 0.8, CREAM, "panel", 0.5); slab(k, s * 7.1, 0, z, 1.1, 0.9, 1.1, SAND2, "cast", 0.8); k.solid(s * 7.1, z, 1.1, 1.1, 0, 6); }
    slab(k, 0, 6, -8.2, 20, 0.5, 14, SAND2, "cast", 0.4); for (const z of [-1.2, -15.2]) slab(k, 0, 6.5, z, 20, 1.9, 0.35, CREAM, "panel", 0.5); for (const s of [-1, 1]) slab(k, s * 9.85, 6.5, -8.2, 0.35, 1.9, 14.3, CREAM, "panel", 0.5);
    k.sign(0, 6.65, -0.98, 15, 1.55, { ar: "قاعدة البارق الجوية", en: "AL-BARIQ AIR BASE", style: "street", bg: GREEN, fg: INK }, { night: 0.7, thick: 0.08 }); k.place(0, 0, -15.4, PI, () => k.sign(0, 6.75, 0, 12, 1.4, { ar: "رافقتكم السلامة", en: "Drive safely", style: "street", bg: GREEN, fg: INK }, { night: 0.6, thick: 0.08 }));
    k.lod(1); for (const x of [-4, 4]) for (const z of [-4.5, -8.2, -12]) { k.box(x, 5.9, z, 1.4, 0.1, 0.35, "#fff1d6", { night: 1 }); } for (const x of [-4, 4]) k.lampLight(life.lamps, x, 5.8, -8.2); k.lod(0); k.solid(0, -8.2, 20, 14.3, 6, 8.4);
    // ---- the booth on its island between the lanes, a barrier each way; in and out ----
    slab(k, 0, 0, -8.2, 1.9, 0.18, 9, "#b9b09d", "cast", 0.7); k.lod(1); for (let i = 0; i < 12; i++) for (const s of [-1, 1]) k.box(s * 0.98, 0, -12.4 + i * 0.76, 0.06, 0.2, 0.72, i % 2 ? "#1f2022" : "#e3b322"); k.lod(0);
    k.place(0, 0.18, -7.4, 0, () => { slab(k, 0, 0, 0, 1.7, 1.0, 2.6, CREAM, "render", 0.4); k.box(0, 1.0, 0, 1.64, 1.15, 2.54, GLASS, { gloss: 0.9, night: 0.5 }); for (const x of [-0.8, 0.8]) for (const z of [-1.25, 0, 1.25]) k.box(x, 1, z, 0.1, 1.2, 0.1, "#e4dfd2"); slab(k, 0, 2.2, 0, 2.2, 0.16, 3.1, SAND2, "cast", 0.4); k.lod(1); k.box(0.4, 2.36, 0, 0.8, 0.5, 0.7, "#dedbd0"); k.lod(0); k.solid(0, 0, 1.7, 2.6, 0, 2.4); });
    k.place(0.0, 0, -10.8, 0, () => barrier(k, 5.4, 1.25)); k.place(0, 0, -4.6, PI, () => barrier(k, 5.4, 0.02 + 1.2));
    // ---- the leaves of the gate itself, slid back along the fence ----
    for (const s of [-1, 1]) k.place(s * 13.4, 0, -0.5, 0, () => { skinned(k, () => { for (const y of [0.25, 1.4, 2.5]) k.box(0, y, 0, 8.6, 0.12, 0.12, "#5d6350", mil("steel", 0.7)); for (let i = 0; i <= 12; i++) k.box(-4.3 + i * 0.717, 0.25, 0, 0.07, 2.3, 0.07, "#5d6350", mil("steel", 0.7)); }); for (const x of [-3.6, 3.6]) k.cyl(x, 0.12, -0.05, 0.12, 0.1, DARK, { seg: 8, axis: "z" }); k.solid(0, 0, 8.6, 0.2, 0, 2.6); }); k.box(0, 0.0, -0.5, 36, 0.05, 0.07, "#5d5a52");
    // ---- the guard house, inside on the right as you come in ----
    k.place(15.5, 0, -14, -PI / 2 + PI, () => { block(k, { w: 14, d: 8, h: 3.8, seed: 41, kind: "render", front: [{ x: 3.4, w: 1.3, h: 2.3 }], pitch: 3, lit: 1, life }); });
    k.place(22.4, 0, -30, 0, () => { k.place(0, 0, 0, 0, () => props.carport(k, 9, 5.5)); k.place(-2.3, 0, 0.2, 0, () => car(k, "f150", TAN)); k.place(1.8, 0, 0.1, 0.03, () => car(k, "lc300", "#d9d0bb")); });
    k.place(-14.5, 0, -11, 0, () => { slab(k, 0, 0, 0, 5, 0.12, 3.4, CONC, "cast", 0.6); slab(k, 0, 3, 0, 5.6, 0.12, 4, "#9b8f6d", "ribs", 0.5); for (const x of [-2.4, 2.4]) for (const z of [-1.6, 1.6]) k.box(x, 0, z, 0.1, 3, 0.1, OLIVE); k.place(0, 0.12, -0.8, 0, () => props.bench(k)); k.solid(0, 0, 5.6, 4, 2.9, 3.2); });
    board(k, 12, 26, 7, { ar: "قاعدة البارق الجوية", en: "Al-Bariq Air Base" }, 0, 1.7);
    k.place(-9.6, 0, 22, 0, () => k.sign(0, 0.7, 0, 2.6, 2.2, { ar: "قف للتفتيش", en: "STOP: SHOW YOUR PASS", style: "street", bg: "#c4231d", fg: "#ffffff" }, { night: 0.5, double: true })); k.box(-9.6, 0, 21.94, 0.1, 0.8, 0.1, STEEL);
    k.place(9.4, 0, 46, 0, () => { k.box(0, 0, -0.05, 0.1, 1.2, 0.1, STEEL); k.sign(0, 1.1, 0, 2.2, 1.6, { ar: "ممنوع التصوير", en: "NO PHOTOGRAPHY", style: "street", bg: "#24437c", fg: "#ffffff" }, { night: 0.4, double: true }); });
    // sandbags round a sentry's place either side, a spike strip's box, cones
    for (const s of [-1, 1]) k.place(s * 9.8, 0, 7.5, 0, () => { bags(k); });
    k.lod(1); for (const [x, z] of [[-6.2, 5], [-6.2, 9], [6.2, 5], [6.2, 9], [0, 12], [0, 15]] as const) { k.cyl(x, 0, z, 0.16, 0.62, "#e2641c", { seg: 8, top: 0.04 }); k.cyl(x, 0.3, z, 0.12, 0.1, "#f2efe6", { seg: 8, top: 0.1, night: 0.2 }); } k.lod(0);
  }); yield;
  // ---- the chicane: blocks across half the road, left, right, left ----
  at(GATE.u, GATE.v, 0, () => { for (const [x, z] of [[-5.1, 34], [5.1, 58], [-5.1, 82]] as const) for (let i = 0; i < 3; i++) k.place(x + (i - 1) * 2.85, 0, z, 0, () => props.jersey(k, 2.8)); for (const [x, z] of [[-8.6, 28], [8.6, 28], [8.6, 90], [-8.6, 90]] as const) k.place(x, 0, z, PI / 2, () => props.jersey(k, 6)); });
  at(GATE.u, GATE.v, 0, () => { for (const s of [-1, 1]) palms(k, s * 13, 34, s * 13, 104, 6, 7 + s); palms(k, -8.5, -34, -8.5, -160, 7, 9); });
  yield;
  // ---- the car park ----
  put(at, "carpark", (w, d) => {
    const r = rng(55); void w; void d;
    for (const [row, turn] of [[-36, 0], [-6, PI], [6, 0], [36, PI]] as const) for (let q = 0; q < 6; q++) {
      const x = -60 + q * 24; k.place(x, 0, row, turn, () => props.carport(k, 23, 5.4));
      for (let i = 0; i < 8; i++) if (r() < 0.42) k.place(x - 10.5 + i * 3, 0, row, r() < 0.4 ? PI : 0, () => { parked(k, "car", 9000 + Math.floor(r() * 9999)); });
    }
    k.lod(1); for (const x of [-72, -24, 24, 72]) k.place(x, 0, 0, 0, () => { slab(k, 0, 0, 0, 1, 0.5, 1, CONC, "cast", 0.7); k.cyl(0, 0.4, 0, 0.1, 8, STEEL, { seg: 6 }); for (const s of [-1, 1]) { k.box(0, 8.3, s * 1, 0.3, 0.12, 0.8, "#6c7274"); k.box(0, 8.26, s * 1, 0.24, 0.04, 0.7, "#ffe7bd", { night: 1 }); k.lampLight(life.lamps, 0, 8.2, s * 1.2); } k.solid(0, 0, 1, 1, 0, 8); }); k.lod(0);
    board(k, 78, 0, 4.4, { ar: "مواقف الزوار", en: "Visitors' Parking" }, PI / 2);
  });
  yield;
}
/** sandbags in a bay, open behind (−z) */
export function bags(k: Kit): void { skinned(k, () => { k.box(0, 0, 0.9, 2.8, 1.05, 0.55, "#b79f76", mil("bags", 0.7)); for (const s of [-1, 1]) k.box(s * 1.25, 0, -0.1, 0.5, 1.05, 1.6, "#b79f76", mil("bags", 0.7)); k.box(0, 1.05, 0.9, 1.6, 0.14, 0.5, "#ac946c", mil("bags", 0.7)); }); k.solid(0, 0.9, 2.8, 0.55, 0, 1.1); for (const s of [-1, 1]) k.solid(s * 1.25, -0.1, 0.5, 1.6, 0, 1.1); }

// ---- where they live -----------------------------------------------------------------------------------------
export function* barracks(k: Kit, life: Life, at: At): Steps {
  let n = 0;
  for (const p of PLOTS) if (p.what === "barracks") {
    const i = ++n;
    at(p.u, p.v, p.turn, () => {
      const { w, d, h } = p;
      // (three floors of rooms off open galleries: the front's all slabs, rails and doors)
      slab(k, 0, -0.5, -1.4, w, h + 0.5, d - 2.8, CREAM, "panel", 0.6); slab(k, 0, -0.5, 0, w + 0.2, 0.75, d + 0.2, SAND2, "block", 0.7);
      for (let f = 0; f <= 3; f++) slab(k, 0, f * h / 3 - (f ? 0.22 : 0), 0.0, w + 0.3, 0.24, d + 0.3, SAND2, "cast", 0.6);
      const fr = d / 2 - 2.8;
      for (let f = 0; f < 3; f++) {
        const y = f * h / 3 + (f ? 0.02 : 0.24), H = h / 3 - 0.24;
        k.place(0, y, fr, 0, () => {
          for (let q = 0; q < 14; q++) { const x = -w / 2 + (q + 0.5) * w / 14, lit = (q * 7 + f * 5 + i * 3) % 5 < 2; k.lod(0); k.box(x - 0.9, 0, 0.03, 0.95, 2.15, 0.06, (q + i) % 3 ? "#6b7a69" : "#7d6b4e"); k.box(x + 0.75, 0.95, 0.03, 1.2, 1.15, 0.05, GLASS, { gloss: 0.8, night: lit ? 0.55 : 0.02 }); k.lod(1); k.box(x + 0.75, 0.9, 0.08, 1.35, 0.07, 0.14, SAND2); k.box(x + 0.75, 1.5, 0.06, 0.05, 1.15, 0.05, "#e4dfd2"); if ((q * 3 + f + i) % 4 === 0) { k.lod(2); k.box(x + 0.75, 2.18, 0.2, 0.7, 0.26, 0.34, "#e6e3d8"); } }
          k.lod(1); for (const x of [-w * 0.3, 0, w * 0.3]) { k.box(x, H - 0.12, 1.3, 0.24, 0.08, 1.0, "#fff1d6", { night: 0.9 }); }
        });
        k.lod(0); if (f) { k.lod(1); for (const q of [0.45, 0.75, 1.05]) k.box(0, y + q, d / 2 - 0.06, w, 0.045, 0.045, "#6f7567"); for (let q = 0; q <= 29; q++) k.box(-w / 2 + q * 2, y, d / 2 - 0.06, 0.045, 1.08, 0.045, "#6f7567"); k.lod(0); k.solid(0, d / 2 - 0.06, w, 0.1, y, y + 1.1); }
      }
      for (let q = 0; q <= 7; q++) slab(k, -w / 2 + 0.2 + q * (w - 0.4) / 7, 0, d / 2 - 0.2, 0.36, h, 0.36, CREAM, "panel", 0.5);
      for (const s of [-1, 1]) { slab(k, s * (w / 2 + 1.7), 0, -1, 3.2, h + 1.6, 6.2, CREAM, "panel", 0.6); k.solid(s * (w / 2 + 1.7), -1, 3.2, 6.2, 0, h + 1.6); k.lod(1); for (let f = 0; f < 3; f++) k.box(s * (w / 2 + 3.32), f * h / 3 + 1.6, -1, 0.05, 1.4, 1.2, GLASS, { gloss: 0.8, night: 0.45 }); k.box(s * (w / 2 + 1.7), 0, 2.13, 1.3, 2.3, 0.08, "#5b6a5a"); k.lod(0); }
      slab(k, 0, h, -0.1, w + 0.3, 0.6, 0.22, CREAM, "panel", 0.6); for (const s of [-1, 1]) slab(k, 0, h, s * (d / 2 - 0.1), w + 0.3, 0.6, 0.22, CREAM, "panel", 0.6);
      for (let q = 0; q < 4; q++) k.place(-w / 2 + 6 + q * 15, h, -4, 0, () => props.roofTank(k));
      // (washing on a line behind, a bench, a bin; its number)
      k.place(0, 0, -d / 2 - 5, 0, () => { k.lod(2); const r = rng(i); for (const x of [-9, 0, 9]) k.box(x, 0, 0, 0.07, 1.9, 0.07, STEEL); for (const z of [-0.25, 0.25]) k.beam(-9, 1.86, z, 9, 1.86, z, 0.015, "#e6e3d8"); for (let q = 0; q < 12; q++) if (r() < 0.6) { const x = -8.2 + q * 1.45, c = ["#8b8562", "#e9e6dc", "#6f7156", "#b7a27a"][Math.floor(r() * 4)]!, l = 0.5 + r() * 0.35; k.quad([x - 0.3, 1.86 - l, 0.25], [x + 0.3, 1.86 - l, 0.25], [x + 0.3, 1.86, 0.25], [x - 0.3, 1.86, 0.25], c, { both: true }); } k.lod(0); });
      for (const x of [-16, 12]) k.place(x, 0, d / 2 + 2.2, 0, () => props.bench(k)); if (i % 2) k.place(w / 2 + 6.5, 0, 2, 0, () => props.dumpster(k, "green"));
      k.place(-22 + 4, 0, 0, 0, () => name(k, h - 1.2, d / 2 + 0.2, 5, 0.9, `مبنى ${["١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"][i - 1]}`, `BLOCK ${i}`));
      k.solid(0, -1.4, w, d - 2.8, -0.5, h); for (let f = 1; f <= 3; f++) k.solid(0, d / 2 - 1.4, w, 2.8, f * h / 3 - 0.22, f * h / 3 + 0.02);
      k.place(0, 2 * h / 3 - 0.45, d / 2 + 0.2, 0, () => { for (const x of [-20, 20]) wallLamp(k, life, x, 0, 0); });
    });
    yield;
  }
  at(-1120, 790, 0, () => palms(k, -120, 0, 110, 0, 8, 31)); at(-1400, 790, 0, () => palms(k, -140, 6, 140, 6, 9, 33)); yield;
}

export function* homes(k: Kit, life: Life, at: At): Steps {
  put(at, "headquarters", (w, d, h) => {
    block(k, { w, d, h, floors: 3, kind: "panel", seed: 31, pitch: 3.3, lit: 0.5, front: [{ x: 0, w: 5, h: 3, what: "glass" }], back: [{ x: -20, w: 1.4, h: 2.3 }, { x: 20, w: 1.4, h: 2.3 }], life });
    // (a porch of five tall arches' worth of columns before its door)
    slab(k, 0, h - 3.4, d / 2 + 3.2, 26, 1.2, 6.4, CREAM, "panel", 0.4); for (let i = 0; i < 6; i++) { slab(k, -12 + i * 4.8, 0, d / 2 + 5.8, 0.9, h - 3.4, 0.9, "#e6dcc0", "render", 0.3); slab(k, -12 + i * 4.8, 0, d / 2 + 5.8, 1.2, 0.5, 1.2, SAND2, "cast", 0.6); k.solid(-12 + i * 4.8, d / 2 + 5.8, 1.1, 1.1, 0, h - 3.4); }
    for (let i = 0; i < 3; i++) slab(k, 0, 0, d / 2 + 3.4 + (2 - i) * 0.35, 27, 0.15 * (i + 1), 7.2 - 0, "#c9bda0", "cast", 0.5); k.solid(0, d / 2 + 3.6, 27, 7.4, 0, 0.45);
    name(k, h - 3.25, d / 2 + 6.45, 18, 0.95, "قيادة القاعدة", "BASE HEADQUARTERS"); for (const s of [-1, 1]) k.place(s * 9, 0, d / 2 + 11, 0, () => props.pottedPalm(k, 3 + s)); k.place(-w / 2 + 5, h, 0, 0, () => mastLattice(k, 14));
  }); yield;
  put(at, "parade", (w, d) => {
    // ---- the stand of honour, the flag, white kerbs round it ----
    k.place(0, 0, 40, PI, () => { for (let i = 0; i < 5; i++) { slab(k, 0, 0, -1 - i * 1.1, 30, 0.35 * (i + 1), 1.1, "#c9bda0", "cast", 0.5); k.solid(0, -1 - i * 1.1, 30, 1.1, 0, 0.35 * (i + 1)); } slab(k, 0, 5.4, -3.4, 32, 0.2, 9, "#9b8f6d", "ribs", 0.4); for (const x of [-15, -5, 5, 15]) for (const z of [0.6, -7.4]) k.box(x, 0, z, 0.2, 5.4, 0.2, OLIVE); k.solid(0, -3.4, 32, 9, 5.3, 5.7); k.sign(0, 5.6, 1.2, 14, 1.3, { ar: "الله ـ الوطن ـ الأمير", style: "street", bg: "#1c6b3c", fg: "#ffffff" }, { night: 0.5, thick: 0.1 }); k.lod(1); for (let i = 1; i < 5; i++) for (let q = 0; q < 20; q++) k.box(-13.3 + q * 1.4, 0.35 * (i + 1), -1 - i * 1.1, 0.5, 0.42, 0.45, "#e6e3d8"); k.lod(0); });
    k.place(0, 0, -46, 0, () => { skinned(k, () => { for (let i = 0; i < 3; i++) k.cyl(0, 0, 0, 4 - i * 0.9, 0.22 * (i + 1), "#d2c6a8", { ...mil("cast", 0.5), seg: 24 }); }); k.place(0, 0.6, 0, 0, () => props.flagpole(k, 24)); k.lod(1); for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4; k.box(Math.sin(a) * 5.2, 0, Math.cos(a) * 5.2, 0.5, 0.35, 0.5, DARK); k.box(Math.sin(a) * 5.1, 0.35, Math.cos(a) * 5.1, 0.4, 0.05, 0.4, "#fff3d8", { night: 1 }); k.lampLight(life.lamps, Math.sin(a) * 4.6, 1.2, Math.cos(a) * 4.6); } k.lod(0); k.solid(0, 0, 6, 6, 0, 0.6); });
    k.lod(1); for (const s of [-1, 1]) { for (let x = -w / 2; x < w / 2; x += 2) k.box(x + 1, 0, s * (d / 2 + 2), 1.9, 0.18, 0.25, (x / 2 | 0) % 2 ? "#2f7a45" : "#f2efe6"); } k.lod(0);
    palms(k, -w / 2 - 6, -46, -w / 2 - 6, 46, 7, 41); palms(k, w / 2 + 6, -46, w / 2 + 6, 46, 7, 43);
    for (const s of [-1, 1]) k.place(s * 30, 0, 50, 0, () => props.hedge(k, 18));
  }); yield;
  put(at, "mosque", () => neighbourhoodMosque(k, 30, 30, 5)); yield;
  put(at, "mess", (w, d, h) => {
    block(k, { w, d, h: 5.6, kind: "render", seed: 33, pitch: 4.4, win: [3, 1.9], sill: 1, lit: 0.8, front: [{ x: -14, w: 3, h: 2.6, what: "glass" }, { x: 14, w: 3, h: 2.6, what: "glass" }], back: [{ x: 22, w: 3.6, h: 3.2, what: "roller" }, { x: 12, w: 1.3, h: 2.2 }], life }); void h; name(k, 4.2, d / 2 + 0.2, 10, 1.1, "المطعم", "MESS HALL");
    k.lod(1); for (const x of [18, 23, 28]) { skinned(k, () => k.cyl(x, 5.6, -8, 0.5, 2.6, GALV, { ...mil("steel", 0.6), seg: 10 })); k.cyl(x, 8.3, -8, 0.75, 0.3, GALV, { seg: 10, top: 0.2 }); } k.lod(0);
    k.place(26, 0, -d / 2 - 6, 0, () => { props.dumpster(k, "green"); k.place(3, 0, 0, 0, () => props.dumpster(k, "yellow")); }); k.place(15, 0, -d / 2 - 6, 1.2, () => cargoTruck(k, "#d9d0bb", "#cfc6ae"));
    // (tables out under a sail)
    k.place(0, 0, d / 2 + 6, 0, () => { for (const x of [-6, 0, 6]) k.place(x, 0, 0, x * 0.1, () => { props.plasticTable(k); for (let i = 0; i < 4; i++) { const a = i * PI / 2; k.place(Math.sin(a) * 0.9, 0, Math.cos(a) * 0.9, a + PI, () => props.plasticChair(k, "#eeeae0")); } }); for (const [x, z] of [[-10, -3], [10, -3], [-10, 3], [10, 3]] as const) k.beam(x, 0, z, x * 0.98, 4.2, z, 0.14, STEEL); sheet(k, 8, 4, (i, j) => { const x = -9.8 + i * 2.45, z = 3 - j * 1.5, q = Math.abs(x) / 9.8; return [x, 3.3 + 0.9 * q * q, z]; }, "#cdbf9e", "canvas", 0.4); sheet(k, 8, 4, (i, j) => { const x = -9.8 + i * 2.45, z = 3 - j * 1.5, q = Math.abs(x) / 9.8; return [x, 3.27 + 0.9 * q * q, z]; }, "#d8ccad", "canvas", 0.3, true); });
  }); yield;
  put(at, "clinic", (w, d, h) => { block(k, { w, d, h, floors: 2, seed: 34, kind: "render", col: "#e9e2cf", front: [{ x: 0, w: 3.4, h: 2.7, what: "glass" }], life }); name(k, h - 1.6, d / 2 + 0.2, 8, 1.1, "العيادة", "MEDICAL CENTRE"); k.place(-w / 2 + 5, 0, d / 2 + 0.2, 0, () => { k.box(0, h - 2, 0, 1.6, 1.6, 0.06, "#ffffff", { night: 0.4 }); k.quad([-0.55, h - 1.55, 0.05], [0.55, h - 1.55, 0.05], [0.4, h - 0.7, 0.05], [-0.4, h - 0.7, 0.05], "#c4231d", { night: 0.5 }); }); k.place(12, 0, d / 2 + 6, -PI / 2, () => car(k, "express-van", "#f2efe6")); }); yield;
  put(at, "gym", (w, d, h) => { block(k, { w, d, h, kind: "ribs", col: "#c4b99b", seed: 35, roof: "sheet", pitch: 7, win: [4, 1.2], sill: 6.4, front: [{ x: 0, w: 3.4, h: 2.7, what: "glass" }], life }); name(k, 4.2, d / 2 + 0.2, 9, 1.1, "الصالة الرياضية", "GYM"); }); yield;
  put(at, "pitch", (w, d) => {
    for (const s of [-1, 1]) k.place(s * (w / 2 - 5), 0, 0, s > 0 ? PI / 2 : -PI / 2, () => { k.lod(1); const W = "#f2efe6"; for (const x of [-3.66, 3.66]) { k.box(x, 0, 0, 0.12, 2.5, 0.12, W); k.beam(x, 2.5, 0, x, 0, 1.9, 0.05, W); } k.box(0, 2.44, 0, 7.4, 0.12, 0.12, W); k.lod(2); for (let i = 0; i <= 18; i++) k.beam(-3.66 + i * 0.407, 2.46, 0, -3.66 + i * 0.407, 0, 1.9, 0.012, "#d9d9d2"); for (let i = 1; i < 7; i++) k.box(0, 2.46 * (1 - i / 7), 1.9 * i / 7, 7.32, 0.012, 0.012, "#d9d9d2"); k.lod(0); for (const x of [-3.66, 3.66]) k.solid(x, 0, 0.14, 0.14, 0, 2.5); });
    for (const x of [-w / 2 + 2, w / 2 - 2]) for (const z of [-d / 2 + 2, d / 2 - 2]) k.place(x, 0, z, Math.atan2(-x, -z), () => { slab(k, 0, 0, 0, 1.1, 0.5, 1.1, CONC, "cast", 0.7); k.cyl(0, 0.4, 0, 0.16, 12, STEEL, { seg: 6, top: 0.1 }); k.box(0, 12.2, 0.1, 2.4, 0.9, 0.2, "#6c7274"); for (const q of [-0.8, 0, 0.8]) k.box(q, 12.3, 0.22, 0.6, 0.6, 0.04, "#fff6e2", { night: 1 }); k.lampLight(life.floods, 0, 12.5, 0.4); k.solid(0, 0, 1, 1, 0, 12); });
    // (a stand of four steps, benches and a tap)
    k.place(0, 0, d / 2 + 6, PI, () => { for (let i = 0; i < 4; i++) { slab(k, 0, 0, -i * 0.85, 30, 0.42 * (i + 1), 0.85, "#c9bda0", "cast", 0.7); k.solid(0, -i * 0.85, 30, 0.85, 0, 0.42 * (i + 1)); } }); for (const x of [-22, 22]) k.place(x, 0, d / 2 + 2.6, PI, () => props.bench(k));
  }); yield;
  // (green either side of the headquarters' road, shade trees by the mess, the notices)
  at(-700, 560, 0, () => { for (const x of [-60, -36, 36, 60]) k.place(x, 0, 0, 0, () => props.shadeTree(k, x + 80)); }); at(-430, 660, 0, () => { for (let i = 0; i < 5; i++) k.place(i * 14 - 28, 0, (i % 2) * 4, 0, () => props.shadeTree(k, i + 5)); });
  at(-428, 312, 0, () => { board(k, 0, 0, 5, { ar: "خط الطيران", en: "Flight Line" }); }); at(-292, 640, 0, () => board(k, 0, 0, 4.6, { ar: "سكن الأفراد", en: "Living Quarters" }, PI / 2)); yield;
}

// ---- what keeps it going -------------------------------------------------------------------------------------
export function* works(k: Kit, life: Life, at: At): Steps {
  put(at, "watertower", (_w, _d, h) => {
    const R = 6.4, n = 24, y0 = h - 9;
    for (let i = 0; i < 6; i++) { const a = i * PI / 3, x = Math.sin(a), z = Math.cos(a); slab(k, x * 6.6, -0.3, z * 6.6, 1.6, 0.8, 1.6, CONC, "cast", 0.7, a); round(k, [x * 6.6, 0.4, z * 6.6], [x * 5.4, y0 + 1, z * 5.4], 0.32, "#d5cbb2", 10); const b = a + PI / 3, q = Math.sin(b), t = Math.cos(b); k.lod(1); for (let f = 0; f < 3; f++) { const A = (y: number): number => 6.6 - 1.2 * y / y0, ya = 0.6 + f * (y0 - 0.6) / 3, yb = 0.6 + (f + 1) * (y0 - 0.6) / 3; k.beam(x * A(ya), ya, z * A(ya), q * A(yb), yb, t * A(yb), 0.09, "#c6bca3"); k.beam(q * A(ya), ya, t * A(ya), x * A(yb), yb, z * A(yb), 0.09, "#c6bca3"); k.beam(x * A(yb), yb, z * A(yb), q * A(yb), yb, t * A(yb), 0.16, "#c6bca3"); } k.lod(0); k.solid(x * 6.6, z * 6.6, 1.6, 1.6, -0.3, 5); }
    const prof: [number, number][] = [[0.8, y0 - 1.2], [3.6, y0 - 0.4], [5.6, y0 + 1], [R, y0 + 3], [R, y0 + 6.4], [5.4, y0 + 7.8], [3, y0 + 8.6], [0.05, y0 + 9]];
    for (let p = 1; p < prof.length; p++) sheet(k, n, 1, (i, j) => { const [r, y] = prof[p - 1 + j]!, a = i / n * 2 * PI; return [Math.sin(a) * r, y, Math.cos(a) * r]; }, p < 3 ? "#c9bea4" : "#ddd3ba", "steel", 0.6);
    round(k, [0, 0, 0], [0, y0 - 1, 0], 0.6, "#d5cbb2", 12); k.lod(1); for (const q of [0.5, 1]) for (let i = 0; i < n; i++) { const a = i / n * 2 * PI, b = (i + 1) / n * 2 * PI; k.beam(Math.sin(a) * 7.2, y0 + 3 + q, Math.cos(a) * 7.2, Math.sin(b) * 7.2, y0 + 3 + q, Math.cos(b) * 7.2, 0.05, STEEL); if (q === 1) { k.quad([Math.sin(a) * R, y0 + 3, Math.cos(a) * R], [Math.sin(a) * 7.3, y0 + 3, Math.cos(a) * 7.3], [Math.sin(b) * 7.3, y0 + 3, Math.cos(b) * 7.3], [Math.sin(b) * R, y0 + 3, Math.cos(b) * R], "#9aa09a", { both: true }); k.box(Math.sin(a) * 7.2, y0 + 3, Math.cos(a) * 7.2, 0.05, 1, 0.05, STEEL); } } k.lod(0);
    for (const t of [0, 2 * PI / 3, 4 * PI / 3]) k.place(0, 0, 0, t, () => k.sign(0, y0 + 4.3, R + 0.05, 6.4, 1.5, { ar: "البارق", en: "AL-BARIQ", style: "plate", bg: "#ddd3ba", fg: "#33402b" }, { night: 0.3, thick: 0.05 }));
    k.place(6.2, 0, 0, PI / 2, () => cageLadder(k, y0 + 3)); k.box(0, y0 + 9, 0, 0.24, 0.35, 0.24, "#ff3a26", { night: 1 }); k.halo(0, y0 + 9.3, 0, 2.4, "#ff3a26", 0.7); k.solid(0, 0, 11, 11, y0 - 0.5, h);
    k.place(0, 0, -14.5, 0, () => block(k, { w: 8, d: 5, h: 3.4, seed: 61, front: [{ x: 0, w: 1.3, h: 2.2 }], ac: 0, life }));
  }); yield;
  put(at, "power", (w, d, h) => {
    k.place(-12, 0, -8, 0, () => block(k, { w: 32, d: 16, h: 7, kind: "panel", seed: 62, pitch: 40, front: [-9, 0, 9].map(x => ({ x, w: 4.4, h: 4.4, what: "roller" as const })), life })); void w; void h; void d;
    for (const x of [-20, -12, -4]) { k.place(x, 7, -12, 0, () => { round(k, [0, 0, 0], [0, 4.4, 0], 0.3, GALV, 10); k.cyl(0, 4.4, 0, 0.42, 0.25, GALV, { seg: 10, top: 0.1 }); slab(k, 0, 0, 3, 2.6, 1.4, 2.2, "#a9aca6", "ribs", 0.5); }); }
    for (const z of [-12, -3, 6]) k.place(18, 0, z, -PI / 2, () => { slab(k, 0, 0, 0, 3, 0.3, 3, CONC, "cast", 0.7); slab(k, 0, 0.3, 0, 2.1, 2.1, 1.5, "#8f958c", "steel", 0.5); k.lod(1); for (let i = 0; i < 6; i++) for (const s of [-1, 1]) k.box(-0.9 + i * 0.36, 0.5, s * 0.98, 0.06, 1.7, 0.46, "#7d837b"); for (const x of [-0.6, 0, 0.6]) { k.cyl(x, 2.4, 0, 0.09, 0.6, "#7d3f2b", { seg: 8 }); } k.lod(0); k.solid(0, 0, 3, 3, 0, 2.5); });
    k.place(4, 0, 14, 0, () => substation(k)); k.place(-20, 0, 12, 0, () => generator(k, "#c8a63a")); k.place(-12, 0, 13, 0.1, () => generator(k, DRAB)); k.sound("generator", -12, 2, -8);
    pipe(k, [[-28, 0.6, 2], [-28, 0.6, 18], [-4, 0.6, 18]], 0.12); board(k, 0, 24, 4.4, { ar: "محطة الكهرباء", en: "Power Station" });
  }); yield;
  put(at, "motorpool", (w, d) => {
    k.place(0, 0, 40, PI, () => block(k, { w: 90, d: 18, h: 6.5, kind: "ribs", col: "#bfb79c", seed: 63, roof: "sheet", pitch: 100, front: [-36, -24, -12, 0, 12, 24, 36].map(x => ({ x, w: 6.4, h: 4.9, what: "roller" as const })), life }));
    k.place(0, 0, 40, PI, () => name(k, 5.35, 9.5, 12, 0.95, "إدارة الآليات", "MOTOR POOL"));
    const r = rng(77);
    // (what's washed and lined up: lorries, bowsers, pickups under their shades)
    for (let i = 0; i < 9; i++) k.place(-76 + i * 5.4, 0, -14, (r() - 0.5) * 0.05, () => i % 4 === 3 ? fuelTruck(k, OLIVE) : cargoTruck(k, i % 3 ? SAND2 : DRAB, i % 2 ? "#8b8562" : "#a89a72"));
    for (let q = 0; q < 3; q++) { k.place(12 + q * 25, 0, -14, 0, () => props.carport(k, 24, 5.8)); for (let i = 0; i < 7; i++) if (r() < 0.86) k.place(2 + q * 25 + i * 3.3, 0, -14, r() < 0.8 ? 0 : PI, () => car(k, ["f150", "silverado", "lc300", "raptor", "gladiator", "g63"][Math.floor(r() * 6)]!, [TAN, "#c9b88f", DRAB, TAN, "#d9d0bb"][Math.floor(r() * 5)]!)); }
    for (let i = 0; i < 5; i++) k.place(-70 + i * 7, 0, 8, PI / 2 + (r() - 0.5) * 0.1, () => cargoTruck(k, i % 2 ? SAND : DRAB, "#8f8a68"));
    k.place(66, 0, 14, 0, () => { slab(k, 0, 0, 0, 7, 0.5, 11, CONC, "cast", 0.9); k.solid(0, 0, 7, 11, 0, 0.2); }); for (const x of [-50, 52]) k.place(x, 0, 33, 0, () => drums(k, 9, x)); k.place(58, 0, 30, 0.4, () => tyres(k)); k.place(63, 0, 33, 1, () => tyres(k)); void w; void d;
  }); yield;
  put(at, "stores", (w, d) => {
    for (const x of [-30, 30]) k.place(x, 0, -22, 0, () => block(k, { w: 52, d: 34, h: 8.5, kind: "ribs", col: "#c4b99b", seed: 64 + x, roof: "sheet", pitch: 60, front: [-16, 0, 16].map(q => ({ x: q, w: 6, h: 5, what: "roller" as const })), life }));
    name(k, 6.6, -4.7, 11, 1.2, "المستودعات", "STORES", -30); for (let i = 0; i < 6; i++) k.place(-48 + i * 17, 0, 32, 0, () => containerStack(k, 20 + i)); k.place(8, 0, 6, 0.7, () => forklift(k)); k.place(-20, 0, 10, 2, () => forklift(k)); k.place(34, 0, 8, 1.5, () => cargoTruck(k));
    for (const [x, z, s] of [[-44, 8, 1], [-39, 9, 2], [20, 14, 3], [48, 10, 4], [-8, 16, 5]] as const) k.place(x, 0, z, s, () => crates(k, s)); void w; void d;
  }); yield;
  at(40, 380, 0, () => blastWall(k, 40, 2.6)); yield;
}
/** a heap of lorry tyres */
function tyres(k: Kit): void { const r = rng(3); k.lod(1); for (let i = 0; i < 6; i++) for (let q = 0; q < 2 + (i % 3); q++) k.cyl((i % 3) * 1.2 - 1.2 + r() * 0.1, q * 0.32, Math.floor(i / 3) * 1.2, 0.54, 0.3, q % 2 ? "#1f2022" : "#26272a", { seg: 12, top: 0.52 }); k.lod(0); k.solid(0, 0.6, 3.6, 2.4, 0, 1); }
/** wooden and steel crates on pallets */
export function crates(k: Kit, seed: number): void { const r = rng(seed * 5 + 1); k.lod(1); for (let i = 0; i < 4; i++) { const x = (i % 2) * 1.35 - 0.67, z = Math.floor(i / 2) * 1.35 - 0.67; k.box(x, 0, z, 1.2, 0.14, 1.2, "#a88958"); for (let q = 0; q < 1 + Math.floor(r() * 3); q++) { const c = r() < 0.6 ? "#6a6d4d" : "#a08050"; k.box(x + (r() - 0.5) * 0.06, 0.14 + q * 0.56, z, 1.12, 0.52, 1.1, c); for (const s of [-1, 1]) k.box(x + s * 0.4, 0.14 + q * 0.56, z, 0.07, 0.53, 1.14, "#3c3f33"); } } k.lod(0); k.solid(0, 0, 2.6, 2.6, 0, 1.3); }
export type { V3 };
