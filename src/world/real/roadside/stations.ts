/**
 * Real-size Kuwait's fuel stations and Kuwait City's bus station, built where OpenStreetMap maps them
 * (their lots: data.ts, tools/kuwait/build_roadside.py). Each is a site (sites.ts), so it's built near
 * you, its physics goes in by you, the buildings and service lanes that stood on its ground are left
 * out, and its lamps light the night.
 *
 * - A fuel station (its front, +z, to its street): the forecourt's asphalt; the canopy over two or three
 *   pump islands, its underside lit at night; the shop (a mini market) at the back, a car wash bay where
 *   the lot's big enough; air and water; a tall totem by the kerb in one of three liveries in the manner
 *   of the country's fuel companies (blue and red, orange and navy, red and grey) but with no company's
 *   name or mark on it, and no prices: only the grades; and its way in and way out, across the pavement
 *   to the street.
 * - The bus station (Mirqab, by the Liberation Tower): platforms under long shade roofs, a route board
 *   at each bay, benches, the station building with its ticket office, light masts, people waiting.
 *
 * No vehicles are put here: the bays where cars fill up and park, and where the buses stand, are given
 * (`stationBays`) for the vehicle layer to park its own models in.
 */
import { Kit, rng, type Shape } from "../../kit/Kit";
import type { SiteCtx } from "../siteBuilders";
import { sitePoint, type Site } from "../sites";
import { STREET_GAP } from "./data";

const HALF = Math.PI / 2;
const ASPHALT = "#4a4a4c", LINE = "#e4e0d2", KERB = "#b5afa2", PAVE = "#c8bfad", WHITE = "#f4f3ee", GALV = "#aab0b4",
  STEEL = "#5a6066", DARK = "#2b2d31", GLASS = "#bfdcee", YELLOW = "#e2b93b", COOL = "#eef4ff", CONC = "#bdb6a8";

/** the liveries (after the country's three fuel companies' colours; no names, no marks) */
export const LIVERIES = [
  { main: "#0b56a4", trim: "#d3232a", body: "#f4f4f0" },
  { main: "#ef7a1a", trim: "#17306b", body: "#f6f3ee" },
  { main: "#c8102e", trim: "#4a4f55", body: "#f4f2ee" },
] as const;

const GRADES = [
  { ar: "ممتاز ٩١", en: "Premium 91", fg: "#ffd84a" },
  { ar: "خصوصي ٩٥", en: "Super 95", fg: "#7dff9a" },
  { ar: "ألترا ٩٨", en: "Ultra 98", fg: "#ff8a7a" },
] as const;

/** a parking place for the vehicle layer: where (world), the way its nose points (three.js yaw), what parks there */
export interface Bay { x: number; z: number; heading: number; category: "bus" | "car" }

// ---- the layouts (shared by the builders and `stationBays`) ----------------------------------------

interface FuelPlan {
  cx: number; cz: number; cw: number; cd: number; ch: number;
  rows: number[];
  pumps: number[];
  shop: { x: number; z: number; w: number; d: number; h: number };
  wash: { x: number; z: number; w: number; l: number; h: number } | null;
  totem: [number, number];
  drives: number[];
  park: [number, number][];
}

export function fuelPlan(w: number, d: number, wash: boolean): FuelPlan {
  const cw = Math.min(26, w * 0.58), cd = Math.min(16, Math.max(9, d * 0.46)), ch = 5.6;
  const room = wash && w >= 42 && d >= 28;
  const cx = room ? -w * 0.1 : 0, cz = d / 2 - 4 - cd / 2;
  const n = cd >= 13 ? 3 : 2, rows = Array.from({ length: n }, (_, i) => cz + (i - (n - 1) / 2) * (cd / n));
  const pumps = [cx - 2.4, cx + 2.4];
  const sw = Math.min(18, w * (room ? 0.42 : 0.55)), sd = Math.min(8, d * 0.26), sh = 4.2;
  const shop = { x: -w / 2 + 1.5 + sw / 2, z: -d / 2 + 1 + sd / 2, w: sw, d: sd, h: sh };
  const tl = Math.min(14, d * 0.42);
  const washB = room ? { x: w / 2 - 2 - 3, z: -d / 2 + 1 + tl / 2, w: 6, l: tl, h: 4.2 } : null;
  const park: [number, number][] = [];
  const pz = shop.z + sd / 2 + 3.4, pn = Math.max(2, Math.min(6, Math.floor((sw - 2) / 2.8)));
  for (let i = 0; i < pn; i++) park.push([shop.x + (i - (pn - 1) / 2) * 2.8, pz]);
  return { cx, cz, cw, cd, ch, rows, pumps, shop, wash: washB, totem: [w / 2 - 2.2, d / 2 - 1.8], drives: [-w / 2 + 5, w / 2 - 5], park };
}

interface HubPlan {
  platforms: number[];
  len: number;
  /** the bays along each platform's front (+z) side: x along it */
  bays: number[];
  office: { x: number; z: number; w: number; d: number };
}

export function hubPlan(w: number, d: number): HubPlan {
  const back = -d / 2 + 11, front = d / 2 - 9, n = Math.max(1, Math.min(4, Math.floor((front - back) / 10.5) + 1));
  const platforms = Array.from({ length: n }, (_, i) => back + 1.6 + i * 10.5).filter(z => z + 8 < d / 2);
  const len = w - 14;
  const nb = Math.max(1, Math.floor(len / 14.5)), bays = Array.from({ length: nb }, (_, i) => -len / 2 + 7.25 + i * len / nb);
  return { platforms, len, bays, office: { x: -w * 0.18, z: -d / 2 + 5, w: Math.min(26, w * 0.4), d: 7.5 } };
}

/** where vehicles stand at a station (the pumps and the shop's bays; the bus bays), world */
export function stationBays(s: Site): Bay[] {
  const out: Bay[] = [];
  const put = (u: number, v: number, yaw: number, category: Bay["category"]) => { const [x, z] = sitePoint(s, u, v); out.push({ x, z, heading: s.yaw + yaw, category }); };
  if (s.build === "fuelStation") {
    const p = fuelPlan(s.w ?? s.foot[0], s.d ?? s.foot[1], (s.w ?? 0) >= 42);
    for (const z of p.rows) for (const x of p.pumps) for (const side of [-1, 1]) put(x, z + side * 1.95, HALF, "car");
    for (const [x, z] of p.park) put(x, z, Math.PI, "car");
  } else if (s.build === "busHub") {
    const p = hubPlan(s.w ?? s.foot[0], s.d ?? s.foot[1]);
    for (const z of p.platforms) for (const x of p.bays) put(x, z + 1.6 + 2.2, HALF, "bus");
  }
  return out;
}

/** every station's bays */
export function allBays(sites: readonly Site[]): Bay[] {
  return sites.flatMap(s => (s.build === "fuelStation" || s.build === "busHub" ? stationBays(s) : []));
}

// ---- small parts ---------------------------------------------------------------------------------

function flat(k: Kit, x: number, z: number, w: number, d: number, y: number, col: string, o?: Shape): void {
  k.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], col, o);
}
function under(k: Kit, x: number, z: number, w: number, d: number, y: number, col: string, o?: Shape): void {
  k.quad([x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2], col, o);
}
function face(k: Kit, x: number, y: number, z: number, w: number, h: number, yaw: number, col: string, o?: Shape & { both?: boolean }): void {
  const rx = Math.cos(yaw) * w / 2, rz = -Math.sin(yaw) * w / 2;
  k.quad([x - rx, y, z - rz], [x + rx, y, z + rz], [x + rx, y + h, z + rz], [x - rx, y + h, z - rz], col, o);
}
function arrow(k: Kit, x: number, z: number, yaw: number, len = 2.8): void {
  k.place(x, 0.06, z, yaw, () => {
    flat(k, 0, -len * 0.2, 0.3, len * 0.6, 0, LINE);
    k.tri([-0.6, 0, len * 0.1], [0, 0, len * 0.5], [0.6, 0, len * 0.1], LINE);
  });
}
function mast(k: Kit, x: number, z: number, h: number, lamps: [number, number, number][], yaw = 0): void {
  k.place(x, 0, z, yaw, () => {
    k.lod(1);
    k.cyl(0, 0, 0, 0.13, h, GALV, { seg: 6, caps: false, top: 0.07 });
    for (const s of [-1, 1]) {
      k.beam(0, h - 0.15, 0, s * 1.3, h + 0.08, 0, 0.09, GALV);
      k.box(s * 1.5, h, 0, 0.9, 0.13, 0.36, "#fff3d0", { night: 1 });
      k.lampLight(lamps, s * 1.5, h, 0);
    }
    k.solid(0, 0, 0.3, 0.3, 0, h);
  });
}

/**
 * The way in or out across the pavement: asphalt from the lot's front edge (v0) to where the street's
 * carriageway starts, `wide` across, a little over the pavement. The carriageway's edge is found with
 * the frame's `onRoad` (a search over every near road, so asked few times): between the front edge and
 * the street's centre line (the lot's `street` gap, when known), halved till it's within a quarter metre.
 */
function driveway(k: Kit, c: SiteCtx, u: number, v0: number, wide: number): void {
  const gap = STREET_GAP.get(c.site.id);
  let hi = -1;
  if (gap !== undefined && gap > 0.5 && gap < 20 && c.onRoad(u, v0 + gap, 0)) hi = v0 + gap;
  else for (let v = v0 + 2; v <= v0 + 16; v += 2.5) if (c.onRoad(u, v, 0)) { hi = v; break; }
  if (hi < 0 || c.onRoad(u, v0 + 0.25, 0)) return;
  let lo = v0;
  while (hi - lo > 0.25) { const m = (lo + hi) / 2; if (c.onRoad(u, m, 0)) hi = m; else lo = m; }
  const v1 = hi;
  if (v1 <= v0 + 0.3) return;
  const top = Math.max(c.ground(u - wide / 2, v1), c.ground(u + wide / 2, v1), c.ground(u, (v0 + v1) / 2)) + 0.2;
  k.lod(0);
  k.quad([u - wide / 2, top, v1], [u + wide / 2, top, v1], [u + wide / 2, 0.05, v0], [u - wide / 2, 0.05, v0], ASPHALT);
  k.lod(2);
  for (const s of [-1, 1]) k.quad([u + s * wide / 2 - 0.15, top + 0.01, v1], [u + s * wide / 2 + 0.15, top + 0.01, v1], [u + s * wide / 2 + 0.15, 0.06, v0], [u + s * wide / 2 - 0.15, 0.06, v0], YELLOW);
}

/** the lot's ground: a slab of asphalt (its top a little over the ground, its sides down into it, wherever the ground's lower) */
function slab(k: Kit, c: SiteCtx, w: number, d: number, col: string): void {
  let lo = 0;
  for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [0, 0.5], [0, -0.5], [0.5, 0], [-0.5, 0]] as const) lo = Math.min(lo, c.ground(a * w, b * d));
  k.lod(0);
  k.box(0, Math.max(-3, lo - 0.4), 0, w, 0.06 - Math.max(-3, lo - 0.4), d, col);
  k.lod(1);
  for (const [x, z, ww, dd] of [[0, -d / 2, w, 0.3], [-w / 2, 0, 0.3, d], [w / 2, 0, 0.3, d]] as const) k.box(x, 0.04, z, ww, 0.16, dd, KERB);
}

// ---- the fuel station ------------------------------------------------------------------------------

export function fuelStation(k: Kit, c: SiteCtx): void {
  const s = c.site, w = s.w ?? s.foot[0], d = s.d ?? s.foot[1], seed = s.seed ?? 1, L = LIVERIES[seed % 3]!, r = rng(seed);
  const p = fuelPlan(w, d, w >= 42), lamps = c.life.lamps;
  const { cx, cz, cw, cd, ch } = p;
  const name = { ar: "محطة وقود", en: "Fuel Station", style: "shop" as const, bg: L.main, fg: "#ffffff" };
  slab(k, c, w, d, ASPHALT);
  for (const u of p.drives) driveway(k, c, u, d / 2, 7);

  // -- the canopy: its fascia lit at night, its underside a sheet of light over the pumps
  k.lod(0);
  flat(k, cx, cz, cw + 2.4, cd + 2.4, 0.07, "#c4c1b8", { night: 0.34 });
  k.box(cx, ch, cz, cw, 1.05, cd, L.body);
  under(k, cx, cz, cw - 0.1, cd - 0.1, ch - 0.01, "#f4f8ff", { night: 1 });
  for (const yaw of [0, HALF, Math.PI, -HALF]) {
    const ns = yaw === 0 || yaw === Math.PI, along = ns ? cw : cd, out = (ns ? cd : cw) / 2 + 0.02;
    face(k, cx + Math.sin(yaw) * out, ch + 0.08, cz + Math.cos(yaw) * out, along, 0.32, yaw, L.main, { night: 0.6 });
    face(k, cx + Math.sin(yaw) * out, ch + 0.78, cz + Math.cos(yaw) * out, along, 0.18, yaw, L.trim, { night: 0.6 });
  }
  k.lod(1);
  for (const yaw of [0, Math.PI]) {
    const out = cd / 2 + 0.06;
    k.sign(cx + Math.sin(yaw) * out, ch + 0.4, cz + Math.cos(yaw) * out, Math.min(6, cw * 0.3), 0.42, name, { yaw, night: 0.5 });
  }
  for (const [lx, lz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]] as const) k.lampLight(lamps, cx + lx * cw, ch - 0.2, cz + lz * cd);

  // -- the islands, columns and pumps
  for (const z of p.rows) {
    k.lod(1);
    k.box(cx, 0.04, z, 10.6, 0.2, 1.4, KERB, { night: 0.25 });
    for (const sx of [-1, 1]) {
      k.box(cx + sx * 4.6, 0.24, z, 0.5, ch - 0.24, 0.5, WHITE, { night: 0.3 });
      k.box(cx + sx * 4.6, 0.24, z, 0.56, 1.1, 0.56, L.main, { night: 0.3 });
      k.solid(cx + sx * 4.6, z, 0.5, 0.5, 0, ch);
    }
    for (const x of p.pumps) {
      k.box(x, 0.24, z, 1.05, 1.7, 0.58, L.body, { night: 0.3 });
      k.box(x, 1.94, z, 1.12, 0.3, 0.62, L.main, { night: 0.35 });
      k.box(x, 0.24, z, 1.1, 0.3, 0.6, L.trim, { night: 0.3 });
      k.solid(x, z, 1.05, 0.58, 0, 2.2);
      k.lod(2);
      for (const f of [-1, 1]) {
        face(k, x, 1.25, z + f * 0.3, 0.52, 0.38, f > 0 ? 0 : Math.PI, "#bfe2ff", { night: 1 });
        k.box(x + 0.6 * f, 0.95, z, 0.07, 0.5, 0.3, DARK);
        k.beam(x + 0.6 * f, 1.0, z, x + 0.66 * f, 1.95, z, 0.04, DARK);
      }
      k.lod(1);
    }
    k.lod(2);
    k.box(cx, 0.24, z, 0.5, 0.9, 0.5, "#3c6e47");
    for (const sx of [-1, 1]) k.cyl(cx + sx * 5.4, 0.04, z, 0.09, 1, YELLOW, { seg: 5 });
  }
  k.lod(2);
  for (const z of [p.rows[0]! - 2.6, p.rows[p.rows.length - 1]! + 2.6]) arrow(k, cx - cw / 2 + 2.5, z, HALF);
  for (const u of p.drives) arrow(k, u, d / 2 - 2.4, u < 0 ? Math.PI : 0);

  // -- the totem by the kerb: the fuel sign, the word, the grades (no name, no prices)
  const [tx, tz] = p.totem;
  k.place(tx, 0, tz, HALF, () => {
    k.lod(0);
    k.box(0, 0, 0, 2.2, 0.5, 0.9, CONC);
    k.box(0, 0.5, 0, 1.8, 7.4, 0.62, L.main, { night: 0.45 });
    k.box(0, 7.9, 0, 2.0, 0.3, 0.7, L.trim, { night: 0.5 });
    k.solid(0, 0, 2.2, 0.9, 0, 8.2);
    k.lod(1);
    for (const f of [0, Math.PI]) k.place(0, 0, 0, f, () => {
      k.roadSign("fuel", 0, 5.9, 0.33, { scale: 1.45, always: 0.2 });
      k.sign(0, 5.05, 0.33, 1.6, 0.62, { ar: "وقود", en: "FUEL", style: "shop", bg: L.body, fg: L.main }, { night: 0.5 });
      GRADES.forEach((g, i) => k.sign(0, 3.85 - i * 1.02, 0.33, 1.6, 0.86, { ar: g.ar, en: g.en, style: "neon", fg: g.fg }, { night: 0.7 }));
      face(k, 0, 0.9, 0.32, 1.8, 0.22, 0, L.trim, { night: 0.6 });
    });
  });

  // -- the shop
  const S = p.shop, zs = S.z + S.d / 2;
  k.lod(0);
  k.box(S.x, 0.04, S.z, S.w, S.h, S.d, L.body);
  k.box(S.x, S.h - 0.9, zs + 0.2, S.w + 0.3, 0.9, 0.5, L.main, { night: 0.4 });
  k.solid(S.x, S.z, S.w, S.d, 0, S.h);
  k.lod(1);
  // (its walk: a metre deep, short of the front wheels of what's parked nose in to it)
  k.box(S.x, 0.04, zs + 0.5, S.w + 1, 0.18, 1, PAVE);
  const panes = Math.max(3, Math.round(S.w / 3.2)), pw = (S.w - 1) / panes;
  for (let i = 0; i < panes; i++) face(k, S.x - S.w / 2 + 0.5 + (i + 0.5) * pw, 0.4, zs + 0.02, pw - 0.18, 2.5, 0, GLASS, { night: 0.45, gloss: 0.6 });
  k.sign(S.x, S.h - 0.85, zs + 0.47, Math.min(5, S.w * 0.4), 0.78, { ar: "ميني ماركت", en: "Mini Market", style: "shop", bg: "#f6f6f2", fg: L.main }, { night: 0.5 });
  k.lampLight(lamps, S.x, S.h - 1.2, zs + 1.4);
  k.lod(2);
  for (const [x, z] of p.park) {
    for (const sx of [-1.4, 1.4]) flat(k, x + sx, z, 0.12, 4.8, 0.06, LINE);
    k.box(x, 0.04, z - 2.3, 1.6, 0.14, 0.2, YELLOW);
  }
  k.box(S.x - S.w / 2 + 1.5, 0.22, zs + 0.5, 1.8, 0.95, 0.8, WHITE);
  k.box(S.x + S.w / 2 - 1.2, 0.22, zs + 0.45, 0.9, 1.9, 0.7, "#c8242b", { night: 0.3 });
  k.box(S.x - 2, S.h, S.z, 1.1, 0.7, 0.8, "#d9d9d4");

  // -- the car wash bay
  if (p.wash) {
    const W = p.wash, zt = W.z + W.l / 2;
    k.lod(0);
    for (const sx of [-1, 1]) { k.box(W.x + sx * (W.w / 2 - 0.15), 0.04, W.z, 0.3, W.h, W.l, L.body); k.solid(W.x + sx * (W.w / 2 - 0.15), W.z, 0.3, W.l, 0, W.h); }
    k.box(W.x, W.h, W.z, W.w, 0.5, W.l, L.main);
    k.lod(1);
    k.sign(W.x, W.h - 0.85, zt + 0.06, 4.2, 0.95, { ar: "غسيل سيارات", en: "Car Wash", style: "shop", bg: "#1479c9", fg: "#ffffff" }, { night: 0.5 });
    under(k, W.x, W.z, W.w - 0.8, W.l - 1, W.h - 0.01, "#eaf4ff", { night: 0.7 });
    k.lampLight(lamps, W.x, W.h - 0.4, W.z);
    const gz = zt - 3.2;
    for (const sx of [-1, 1]) {
      k.box(W.x + sx * 2.2, 0.04, gz, 0.35, 3.4, 1.2, YELLOW);
      k.cyl(W.x + sx * 1.45, 0.3, gz + 0.1, 0.5, 2.5, sx < 0 ? "#2a6fd1" : "#d8343a", { seg: 8 });
    }
    k.box(W.x, 3.2, gz, 4.75, 0.45, 1.2, YELLOW);
    k.lod(2);
    arrow(k, W.x, zt + 2.6, Math.PI);
  }

  // -- air and water; the lights over the back; the planted kerb along the street between the ways in and out
  const ax = Math.min(w / 2 - 3, cx + cw / 2 + 3.5), az = cz - cd / 2 - 2;
  k.lod(1);
  k.box(ax, 0.04, az, 1.6, 0.18, 1.2, KERB);
  k.box(ax, 0.22, az, 0.5, 1.4, 0.36, "#1f6fb8");
  k.sign(ax, 2.1, az, 1, 0.5, { ar: "هواء · ماء", en: "Air · Water", style: "plate" }, { yaw: -HALF, double: true });
  k.lod(2);
  k.cyl(ax, 0.04, az, 0.04, 2.1, GALV, { seg: 4, caps: false });
  mast(k, -w / 2 + 1.2, -d / 2 + 1.2, 9, lamps, Math.PI / 4);
  if (!p.wash) mast(k, w / 2 - 1.2, -d / 2 + 1.2, 9, lamps, -Math.PI / 4);
  k.lod(1);
  const bed = Math.max(3, p.drives[1]! - p.drives[0]! - 9);
  k.box((p.drives[0]! + p.drives[1]!) / 2 - 1, 0.04, d / 2 - 0.7, bed - 2, 0.24, 1, KERB);
  k.lod(2);
  for (let i = 0; i < 4; i++) k.cyl((p.drives[0]! + p.drives[1]!) / 2 - 1 + (i - 1.5) * (bed - 4) / 4, 0.28, d / 2 - 0.7, 0.35 + r() * 0.15, 0.6, "#5d7a3c", { seg: 6 });
  c.life.hangouts.push({ kind: "browse", ...at(k, S.x, zs + 1.6), heading: s.yaw, r: 1.5, room: 2 });
}

function at(k: Kit, u: number, v: number): { x: number; y: number; z: number } {
  const p = k.toWorld(u, 0, v);
  return { x: p.x, y: p.y, z: p.z };
}

// ---- the bus station ---------------------------------------------------------------------------------

const ROUTES = ["13", "15", "17", "24", "29", "34", "38", "39", "101", "102", "103", "500"] as const;

export function busHub(k: Kit, c: SiteCtx): void {
  const s = c.site, w = s.w ?? s.foot[0], d = s.d ?? s.foot[1], p = hubPlan(w, d), lamps = c.life.lamps, livery = "#1c4f9c";
  slab(k, c, w, d, ASPHALT);
  for (const u of [-w / 2 + 6, w / 2 - 6]) driveway(k, c, u, d / 2, 9);
  let route = 0;
  for (const z of p.platforms) {
    // the platform: a raised island, yellow-edged, under a long shade roof lit at night
    k.lod(0);
    k.box(0, 0.04, z, p.len, 0.2, 3.2, PAVE);
    k.box(0, 3.7, z - 0.2, p.len - 1, 0.22, 4.4, "#e2e4e0");
    k.lod(1);
    for (const side of [-1, 1]) k.box(0, 0.04, z + side * 1.55, p.len, 0.21, 0.12, YELLOW);
    under(k, 0, z - 0.2, p.len - 1.2, 1.2, 3.69, COOL, { night: 0.9 });
    const posts = Math.max(2, Math.round(p.len / 9));
    for (let i = 0; i <= posts; i++) {
      const x = -p.len / 2 + 1 + i * (p.len - 2) / posts;
      k.box(x, 0.24, z - 1.1, 0.22, 3.46, 0.22, "#8d949a");
      k.solid(x, z - 1.1, 0.25, 0.25, 0, 3.7);
      if (i % 2 === 0) k.lampLight(lamps, x, 3.55, z - 0.2);
    }
    for (const x of p.bays) {
      const n = ROUTES[route++ % ROUTES.length]!;
      k.lod(1);
      k.cyl(x - 3, 0.24, z + 1.2, 0.05, 2.9, STEEL, { seg: 4, caps: false });
      k.sign(x - 3, 2.4, z + 1.2, 1.1, 0.7, { ar: `خط ${n}`, en: `Route ${n}`, style: "shop", bg: livery, fg: "#ffffff" }, { yaw: HALF, double: true, night: 0.6 });
      k.lod(2);
      // the bay's lines, a bench, a bin
      flat(k, x - 6.6, z + 3.9, 0.15, 4.2, 0.06, LINE);
      flat(k, x, z + 5.9, 13.2, 0.15, 0.06, LINE);
      k.box(x + 1.5, 0.6, z - 0.6, 2.2, 0.07, 0.5, "#7a8a94");
      face(k, x + 1.5, 0.66, z - 0.84, 2.2, 0.45, 0, "#7a8a94", { both: true });
      for (const sx of [-0.9, 0.9]) k.box(x + 1.5 + sx, 0.24, z - 0.6, 0.07, 0.38, 0.45, STEEL);
      k.cyl(x + 4.2, 0.24, z - 0.9, 0.25, 0.8, "#3c6e47", { seg: 6 });
      const q = k.toWorld(x - 1, 0.24, z - 0.2);
      c.life.hangouts.push({ kind: "wait", x: q.x, y: q.y, z: q.z, heading: s.yaw, r: 1.6, room: 4 });
    }
  }
  // the station building and its ticket office along the back
  const O = p.office, of = O.z + O.d / 2;
  k.lod(0);
  k.box(O.x, 0.04, O.z, O.w, 4.2, O.d, "#efe6d2");
  k.box(O.x, 4.24, O.z + 0.3, O.w + 1.2, 0.3, O.d + 1.6, livery);
  k.solid(O.x, O.z, O.w, O.d, 0, 4.5);
  k.lod(1);
  for (let i = 0; i < 4; i++) face(k, O.x - O.w / 2 + 2 + i * (O.w - 4) / 3, 1.1, of + 0.02, 2.6, 1.6, 0, GLASS, { night: 0.45, gloss: 0.6 });
  k.sign(O.x, 2.9, of + 0.06, Math.min(14, O.w * 0.8), 1.1, { ar: "محطة باصات مدينة الكويت", en: "Kuwait City Bus Station", style: "shop", bg: livery, fg: "#ffffff" }, { night: 0.6 });
  k.sign(O.x + O.w / 2 - 2.2, 2.0, of + 0.06, 2.4, 0.7, { ar: "تذاكر", en: "Tickets", style: "shop", bg: "#f4f1e8", fg: livery }, { night: 0.5 });
  k.lampLight(lamps, O.x, 3.6, of + 1.5);
  // the big sign by the way in, and the masts
  k.place(w / 2 - 3, 0, d / 2 - 2.5, 0, () => {
    k.lod(0);
    for (const sx of [-1.4, 1.4]) k.box(sx, 0, 0, 0.3, 5.4, 0.3, "#8d949a");
    k.box(0, 4, 0, 3.6, 1.6, 0.3, livery, { night: 0.4 });
    k.solid(0, 0, 3.2, 0.4, 0, 5.6);
    k.lod(1);
    for (const f of [0, Math.PI]) k.place(0, 0, 0, f, () => k.sign(0, 4.15, 0.17, 3.3, 1.3, { ar: "محطة الباصات", en: "Bus Station", style: "shop", bg: livery, fg: "#ffffff" }, { night: 0.6 }));
  });
  for (const [x, z] of [[-w / 2 + 1.2, d / 2 - 1.2], [w / 2 - 1.2, -d / 2 + 1.2], [-w / 2 + 1.2, -d / 2 + 1.2]] as const) mast(k, x, z, 11, lamps, Math.atan2(-x, -z));
  k.lod(2);
  for (const z of p.platforms) arrow(k, -w / 2 + 4, z + 7.8, HALF, 3.4);
}

/** the builders (siteBuilders.ts asks here for the keys it hasn't) */
export const ROADSIDE_BUILDERS: Record<string, (k: Kit, c: SiteCtx) => void> = {
  fuelStation,
  busHub,
};
