/**
 * Failaka Island, on the island's real plan (the satellite picture for where each thing stands,
 * OpenStreetMap for the outlines, the digs' reports for the ruins' sizes; docs/heritage.md says what's
 * what and what's a guess):
 *
 * - the harbour: the pier with its covered walk, the terminal, the quay by the breakwater;
 * - the Heritage Village: a walled ground with its car park and gate, mud-plastered courtyard houses,
 *   the lake, the camels' paddock and the animals' pens;
 * - its ruins (Ikaros, the Bronze Age's palace and temples, Tell Sa'ad) in siteRuins.ts, in the same table here.
 *
 * Each draws in its site's own frame, real metres, 0 its ground's own level.
 */
import { doorPair } from "./parkFronts";
import { rng, type Kit } from "../kit/Kit";
import { launch } from "./boats";
import { BASIN_WALLS, SLIP, WALL_Y } from "./harbour";
import { sitePoint, type P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { flat, hang, lamp, palm, tree } from "./siteBuildersExtra";
import { EARTH, Faces, earth, earthSteps } from "./siteEarth";
import { dilmun, ikaros, tellSaad } from "./siteRuins";
import { pond } from "./siteWater";
import { band, blend, linear, raise, sheet, solidPlan, track } from "./siteShapes";
import { dug, VILLAGE_LAKE } from "./wildLand";

type Steps = Generator<void, void, unknown>;
const TAU = Math.PI * 2, HALF = Math.PI / 2;
/** mud plaster in its shades, lime plaster, palm and mangrove timber, dressed stone */
const MUD = ["#cdab7d", "#c6a172", "#d3b488", "#bf9a6b"] as const, MUD_DARK = "#a5825a", LIME = "#e2d5bc", TIMBER = "#6b4c33", TIMBER_DARK = "#4a3424", FROND = "#a08b58", STONE = ["#c0ac85", "#b5a07a", "#cbb791", "#ab9670"] as const;
const CONCRETE = "#bdb9ae", CONCRETE_DARK = "#9d998e", WHITE = "#efede6";

/** the highest (or lowest) the ground gets round a rectangle in the frame */
function ground(c: SiteCtx, x: number, z: number, w: number, d: number, yaw: number, low = false): number {
  const n = Math.sin(yaw), s = Math.cos(yaw);
  let y = low ? Infinity : -Infinity;
  for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0, 0.5]) { const g = c.ground(x + a * w * s + b * d * n, z - a * w * n + b * d * s); y = low ? Math.min(y, g) : Math.max(y, g); }
  return y;
}

// ---- mud houses --------------------------------------------------------------------------------------

/** an opening in a wall: its middle along it, its width, its sill and head; what's in it (nothing: you walk through) */
interface Hole { a: number; w: number; y0: number; y1: number; fill?: "door" | "shut" | "grille" }

/** what's plastered in mud, new or `wear` 0 … 1; trodden earth */
const PLASTER = (wear = 0.35) => ({ gloss: EARTH.plaster, night: wear }), EARTHEN = { gloss: EARTH.floor } as const;
/** a mud-plastered box (its own skin) */
function mud(k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, col: string, wear = 0.35, yaw = 0): void { k.skin(earth()); k.box(x, y, z, w, h, d, col, { ...PLASTER(wear), yaw }); k.skin(null); }

/**
 * A mud-plastered wall with openings along the frame's x, `L` long, its middle at 0, facing +z; solid but
 * for the open ones. `worn` (a seed; 0: a wall of the court's, looked after): splashed dark along its foot,
 * the plaster fallen from the stones here and there.
 */
function pierced(k: Kit, L: number, h: number, t: number, col: string, holes: readonly Hole[], worn = 0): void {
  let x = -L / 2;
  const F = new Faces(), C = linear(col), D = linear(MUD_DARK), wear = worn ? 0.35 + (worn * 0.37 % 1) * 0.45 : 0.12, K = EARTH.plaster, q = rng(worn + 7), foot = worn ? 0.55 : 0.3;
  // (faces only, a hair over one another: whole boxes side by side show their ends as bright lines)
  const jamb = (u: number, side: number, y0: number, y1: number) => F.quad([u, y0, t / 2], [u, y0, -t / 2], [u, y1, -t / 2], [u, y1, t / 2], C, C, C, C, side, 0, 0, K, wear * 0.5);
  jamb(-L / 2, -1, 0, h); jamb(L / 2, 1, 0, h);
  F.quad([-L / 2, h, t / 2], [L / 2, h, t / 2], [L / 2, h, -t / 2], [-L / 2, h, -t / 2], C, C, C, C, 0, 1, 0, K, wear);
  const part = (a: number, b: number, y0: number, y1: number, hard = true) => {
    if (b - a < 0.02 || y1 - y0 < 0.02) return;
    const o = 0.012, n = Math.max(1, Math.round((b - a) / 2.2));
    for (const s of [1, -1]) {
      const z = s * t / 2;
      if (y0 > 0.01 || y1 < 1) { F.quad([a - o, y0, z], [b + o, y0, z], [b + o, y1, z], [a - o, y1, z], C, C, C, C, 0, 0, s, K, wear); continue; }
      // (its foot, splashed and damp, up to a line that comes and goes)
      let y = foot * (0.5 + q());
      for (let i = 0; i < n; i++) {
        const u = a - o + (b - a + 2 * o) * i / n, v = a - o + (b - a + 2 * o) * (i + 1) / n, w = foot * (0.5 + q());
        F.quad([u, 0, z], [v, 0, z], [v, w, z], [u, y, z], D, D, C, C, 0, 0, s, K, Math.min(1, wear + 0.3));
        F.quad([u, y, z], [v, w, z], [v, y1, z], [u, y1, z], C, C, C, C, 0, 0, s, K, wear);
        y = w;
      }
    }
    if (hard) k.solid((a + b) / 2, 0, b - a, t, y0, y1);
  };
  for (const o of [...holes].sort((a, b) => a.a - b.a)) {
    const a = o.a - o.w / 2, b = o.a + o.w / 2;
    part(x, a, 0, h); part(a, b, 0, o.y0); part(a, b, o.y1, h);
    x = b;
    jamb(a, 1, o.y0, o.y1); jamb(b, -1, o.y0, o.y1);
    if (o.y0 > 0) F.quad([a, o.y0, t / 2], [b, o.y0, t / 2], [b, o.y0, -t / 2], [a, o.y0, -t / 2], C, C, C, C, 0, 1, 0, K, wear);
    F.quad([a, o.y1, -t / 2], [b, o.y1, -t / 2], [b, o.y1, t / 2], [a, o.y1, t / 2], C, C, C, C, 0, -1, 0, K, wear);
    k.lod(1);
    // (a timber lintel, let in a little)
    k.box(o.a, o.y1 - 0.02, 0, o.w + 0.36, 0.16, t + 0.05, TIMBER);
    if (o.fill === "door") {
      k.lod(0); k.box(o.a, o.y0, -t * 0.18, o.w, o.y1 - o.y0, 0.08, TIMBER);
      k.lod(2);
      for (const s of [-0.25, 0.25]) for (let y = o.y0 + 0.35; y < o.y1 - 0.2; y += 0.42) k.box(o.a + s * o.w, y, -t * 0.18 + 0.05, o.w * 0.4, 0.07, 0.03, "#87633f");
      k.box(o.a, o.y0, -t * 0.18 + 0.06, 0.08, o.y1 - o.y0, 0.05, TIMBER_DARK);
      k.solid(o.a, 0, o.w, t, o.y0, o.y1);
    } else if (o.fill) {
      k.lod(0); k.box(o.a, o.y0, -t * 0.3, o.w, o.y1 - o.y0, 0.05, o.fill === "shut" ? "#7a5a3a" : "#3b2c20", { night: o.fill === "grille" ? 0.55 : 0 });
      k.lod(2);
      if (o.fill === "grille") for (let i = 1; i < 4; i++) k.box(o.a - o.w / 2 + o.w * i / 4, o.y0, 0, 0.05, o.y1 - o.y0, 0.05, TIMBER);
      k.solid(o.a, 0, o.w, t, o.y0, o.y1);
    }
  }
  part(x, L / 2, 0, h);
  k.skin(earth()); F.put(k, 0); k.skin(null);
}
const window = (a: number, w = 0.8, y0 = 1.7, y1 = 2.5): Hole => ({ a, w, y0, y1, fill: "grille" });
/** `n` windows spread along `L`, clear of the openings already there */
const windows = (L: number, n: number, keep: readonly Hole[], y0 = 1.8, y1 = 2.5): Hole[] => Array.from({ length: n }, (_, i) => window(-L / 2 + L * (i + 0.5) / n, 0.7, y0, y1)).filter(o => !keep.some(q => Math.abs(q.a - o.a) < (q.w + o.w) / 2 + 0.5));

/** a wind tower on a roof: a square shaft, its head open in tall slots on every side to catch the breeze from any, timbers through it */
function windTower(k: Kit, s: number, h: number, col: string): void {
  k.lod(0);
  mud(k, 0, -0.03, 0, s, h * 0.42 + 0.03, s, col, 0.5); k.solid(0, 0, s, s, 0, h);
  const y0 = h * 0.42, y1 = h * 0.86, e = s / 2 - 0.2;
  for (const a of [-1, 1]) for (const b of [-1, 1]) mud(k, a * e, y0, b * e, 0.4, y1 - y0, 0.4, col, 0.2);
  k.box(0, y0, 0, s - 0.9, y1 - y0, s - 0.9, "#6f5538");
  for (let i = 0; i < 4; i++) k.place(0, 0, 0, i * HALF, () => { for (const x of [-s / 6, s / 6]) mud(k, x, y0, e + 0.03, 0.16, y1 - y0, 0.3, col, 0.2); });
  // (each slab laid a little into what's under it: no two tops level)
  mud(k, 0, y1, 0, s, h - y1, s, col, 0.4); mud(k, 0, h - 0.03, 0, s + 0.24, 0.2, s + 0.24, LIME, 0.3); mud(k, 0, y0 - 0.16, 0, s + 0.2, 0.2, s + 0.2, LIME, 0.3);
  k.lod(2);
  for (const y of [h * 0.3, h * 0.64]) for (const x of [-s * 0.3, 0, s * 0.3]) { k.box(x, y, 0, 0.1, 0.1, s + 0.9, TIMBER); k.box(0, y + 0.14, x, s + 0.9, 0.1, 0.1, TIMBER); }
}

/**
 * A courtyard house, `w` across its front (+z) and `d` deep, its rooms `r` deep all round an open court:
 * thick mud-plastered walls under a parapet, the roof's poles and wooden spouts sticking out through
 * them, a timber door in the front onto a passage to the court, small high windows outside and larger
 * low ones on the court, a shaded porch on posts along the court's back. You can walk in, and into its rooms.
 * `side`: doors and windows of its own on its +x side.
 */
function* courtHouse(k: Kit, c: SiteCtx, w: number, d: number, r: number, seed: number, o: { h?: number; tower?: boolean; door?: number; rugs?: string; side?: readonly Hole[] } = {}): Steps {
  const q = rng(seed), h = o.h ?? 3.7, t = 0.45, col = MUD[seed % MUD.length]!, inner = MUD[(seed + 2) % MUD.length]!, cw = w - 2 * r, cd = d - 2 * r, gx = o.door ?? 0, up = 0.62;
  k.lod(0);
  // the floor: a low plinth the house stands on, a step at the door
  k.skin(earth()); k.box(0, -1.2, 0, w + 0.3, 1.32, d + 0.3, MUD_DARK, EARTHEN); k.solid(0, 0, w + 0.3, d + 0.3, -1.2, 0.12);
  k.box(gx, -0.5, d / 2 + 0.55, 2.4, 0.52, 0.9, STONE[0]); k.solid(gx, d / 2 + 0.55, 2.4, 0.9, -0.5, 0.02);
  k.quad([-cw / 2, 0.15, cd / 2], [cw / 2, 0.15, cd / 2], [cw / 2, 0.15, -cd / 2], [-cw / 2, 0.15, -cd / 2], "#d0b98f", EARTHEN);
  k.skin(null);
  const at = (x: number, z: number, yaw: number, fn: () => void) => k.place(x, 0.12, z, yaw, fn);
  const gate: Hole = { a: gx, w: 1.7, y0: 0, y1: 2.5 }, niche = (a: number): Hole => ({ a, w: 0.9, y0: 0.7, y1: 2.2, fill: "shut" });
  // outside: the front with its door, the plain sides and back
  at(0, d / 2 - t / 2, 0, () => pierced(k, w, h + up, t, col, [gate, ...windows(w, Math.max(2, Math.round(w / 5)), [gate])], seed * 3 + 1));
  yield;
  at(0, -d / 2 + t / 2, Math.PI, () => pierced(k, w, h + up, t, col, windows(w, Math.max(2, Math.round(w / 6)), []), seed * 3 + 2));
  yield;
  for (const s of [1, -1]) at(s * (w / 2 - t / 2), 0, s * HALF, () => pierced(k, d - 2 * t, h + up, t, col, s > 0 && o.side ? o.side : windows(d, Math.max(1, Math.round(d / 6)), []), seed * 3 + 5 + s));
  // (the court's own walls stop a hand under the roofs' top: no two level)
  const hc = h - 0.05;
  yield;
  // round the court: the front range's wall with the passage through, the sides' with their rooms' doors, the back open in a porch
  at(0, cd / 2 + 0.2, Math.PI, () => pierced(k, cw, hc, 0.4, inner, [{ ...gate, a: -gx }, ...[-cw * 0.36, cw * 0.36].filter(a => Math.abs(a + gx) > 2).map(niche)]));
  for (const s of [1, -1]) at(s * (cw / 2 + 0.2), 0, -s * HALF, () => pierced(k, cd + 0.8, hc, 0.4, inner, [{ a: 0, w: 1.2, y0: 0, y1: 2.2 }, ...(cd > 7 ? [niche(-cd * 0.33), niche(cd * 0.33)] : [])]));
  yield;
  // (the front range's rooms shut off from the passage)
  for (const s of [-1, 1]) { const x = gx + s * 1.7; if (Math.abs(x) < cw / 2 - 1) at(x, d / 2 - r / 2 - 0.1, HALF, () => pierced(k, r - 0.9, hc, 0.3, inner, [{ a: s * 0.2, w: 1.1, y0: 0, y1: 2.1, fill: "door" }])); }
  // the roofs over the ranges, and the parapet's coping
  k.lod(0);
  const roof = (x0: number, x1: number, z0: number, z1: number, low = 0) => { k.skin(earth()); k.box((x0 + x1) / 2, h - 0.18 - low, (z0 + z1) / 2, x1 - x0, 0.3, z1 - z0, "#c4ad84", EARTHEN); k.skin(null); k.solid((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, h - 0.18, h + 0.12); };
  roof(-w / 2 + t, w / 2 - t, cd / 2 - 0.1, d / 2 - t); roof(-w / 2 + t, w / 2 - t, -d / 2 + t, -cd / 2 + 0.1);
  // (the side ones reach a little under the others: edges that only met would show light between them)
  roof(-w / 2 + t, -cw / 2 + 0.1, -cd / 2, cd / 2, 0.012); roof(cw / 2 - 0.1, w / 2 - t, -cd / 2, cd / 2, 0.012);
  const top = h + up + 0.12;
  for (const s of [-1, 1]) { mud(k, 0, top - 0.02, s * (d / 2 - t / 2), w + 0.08, 0.12, t + 0.1, LIME, 0.5); mud(k, s * (w / 2 - t / 2), top - 0.02, 0, t + 0.1, 0.12, d - 2 * t - 0.11, LIME, 0.5); }
  yield;
  // the porch: posts, a beam, the poles over it; mats and cushions under it
  const posts = Math.max(2, Math.round(cw / 3));
  k.lod(1);
  for (let i = 0; i <= posts; i++) { const x = -cw / 2 + 0.15 + (cw - 0.3) * i / posts; k.box(x, 0.15, -cd / 2 - 0.1, 0.22, h - 0.55, 0.22, TIMBER); k.box(x, h - 0.6, -cd / 2 - 0.1, 0.8, 0.18, 0.2, TIMBER); k.solid(x, -cd / 2 - 0.1, 0.22, 0.22, 0.1, h); }
  k.box(0, h - 0.42, -cd / 2 - 0.1, cw, 0.24, 0.24, TIMBER_DARK);
  k.lod(2);
  for (let x = -cw / 2 + 0.5; x < cw / 2; x += 0.85) k.box(x, h - 0.32, -cd / 2 - r / 2 + 0.1, 0.13, 0.13, r - 0.3, TIMBER);
  k.box(0, 0.13, -cd / 2 - r * 0.55, Math.min(cw * 0.7, 9), 0.03, 2.2, o.rugs ?? "#8c3b33");
  { const each = Math.min(cw * 0.17, 2.2), long = Math.min(1.5, each - 0.08); for (let i = 0; i < 4; i++) k.box((i - 1.5) * each, 0.15, -d / 2 + t + 0.45, long, 0.42, 0.55, i % 2 ? "#a8543f" : "#2f4d57"); }
  hang(k, c.life, "sit", 0, -cd / 2 - r * 0.5, 0, 3, 1.2, 0.12);
  yield;
  // the poles' ends along the front and back, the spouts
  k.lod(1);
  for (let x = -w / 2 + 0.7; x < w / 2 - 0.4; x += 1.05) for (const s of [-1, 1]) k.box(x + (q() - 0.5) * 0.12, h - 0.35, s * (d / 2 + 0.16), 0.13, 0.13, 0.42, TIMBER);
  for (const s of [-1, 1]) for (const x of [-w * 0.3, w * 0.28]) k.box(x, h + 0.16, s * (d / 2 + 0.35), 0.18, 0.12, 0.85, TIMBER_DARK);
  // a lantern by the door, one in the court and one under the porch's beam
  k.box(0, h - 0.78, -cd / 2 - 0.3, 0.18, 0.3, 0.18, "#ffdf9e", { night: 1 }); k.box(0, h - 0.48, -cd / 2 - 0.3, 0.03, 0.2, 0.03, TIMBER_DARK); k.lampLight(c.life.lamps, 0, h - 0.8, -cd / 2 - 0.7);
  k.box(gx + 1.35, 2.35, d / 2 + 0.14, 0.2, 0.34, 0.2, "#ffdf9e", { night: 1 }); k.lampLight(c.life.lamps, gx + 1.35, 2.4, d / 2 + 0.5);
  k.box(cw / 2 - 0.12, 2.35, 0, 0.18, 0.3, 0.18, "#ffdf9e", { night: 1 }); k.lampLight(c.life.lamps, cw / 2 - 0.6, 2.4, 0);
  // by the door: a mud bench built on the wall, water jars
  const bx = gx - 3.4;
  k.lod(1);
  mud(k, bx, -0.4, d / 2 + 0.42, 2.6, 0.92, 0.6, col, 0.6); k.solid(bx, d / 2 + 0.42, 2.6, 0.6, -0.4, 0.52);
  hang(k, c.life, "sit", bx, d / 2 + 0.55, 0, 2, 0.8, 0);
  for (const [a, s] of [[2.4, 1], [3.05, 0.8], [3.5, 1.1]] as const) { k.cyl(gx + a, -0.05, d / 2 + 0.5, 0.17 * s, 0.34 * s, "#b5744a", { seg: 8, top: 0.27 * s, caps: false }); k.cyl(gx + a, -0.05 + 0.34 * s, d / 2 + 0.5, 0.27 * s, 0.3 * s, "#b5744a", { seg: 8, top: 0.13 * s }); }
  if (o.tower) k.place(-w / 2 + 1.9, h + 0.12, -d / 2 + 1.9, 0, () => windTower(k, 3.0, 6.2, col));
}

/** a set of poles roofed with palm fronds, `w` × `d`; `open`: nothing under it, else a trader's counter and baskets */
function frondShade(k: Kit, c: SiteCtx, w: number, d: number, seed: number, stall: boolean): void {
  const q = rng(seed);
  k.lod(1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.cyl(sx * (w / 2 - 0.15), -0.3, sz * (d / 2 - 0.15), 0.08, 2.75, TIMBER, { seg: 5, caps: false }); k.solid(sx * (w / 2 - 0.15), sz * (d / 2 - 0.15), 0.18, 0.18, 0, 2.4); }
  k.lod(0);
  k.box(0, 2.42, 0, w + 0.7, 0.16, d + 0.7, FROND);
  k.lod(2);
  for (let i = 0; i < 6; i++) k.box(-w / 2 + (i + 0.5) * w / 6, 2.58, 0, 0.35, 0.05, d + 0.9 + q() * 0.3, i % 2 ? "#8f7b4a" : "#b09a63");
  if (stall) {
    k.box(0, 0, d * 0.22, w * 0.8, 0.75, 0.6, "#8a6844"); k.solid(0, d * 0.22, w * 0.8, 0.6, 0, 0.75);
    for (let i = 0; i < 5; i++) k.cyl(-w * 0.32 + i * w * 0.16, 0.75, d * 0.22, 0.16 + q() * 0.06, 0.18 + q() * 0.12, ["#c79a55", "#b5533c", "#d8c79a", "#7a8a5a"][i % 4]!, { seg: 7, top: 0.2 });
    k.box(0, 2.02, d * 0.1, 0.22, 0.3, 0.22, "#ffdf9e", { night: 1 }); k.box(0, 2.32, d * 0.1, 0.03, 0.12, 0.03, TIMBER_DARK); k.lampLight(c.life.lamps, 0, 2.0, d * 0.1);
    hang(k, c.life, "browse", 0, d * 0.22 + 1.1, Math.PI, 2, 1);
  } else {
    k.box(0, 0.01, 0, w * 0.8, 0.03, d * 0.7, "#8c3b33");
    k.box(0, 0.02, -d * 0.36, w * 0.8, 0.4, 0.5, "#2f4d57");
    hang(k, c.life, "sit", 0, 0, 0, 3, 1);
  }
}

/** a post-and-rail fence along a line over the lie of the land */
function rails(k: Kit, c: SiteCtx, line: readonly P2[], closed: boolean, gapAt?: P2): void {
  for (let i = 0; i + (closed ? 0 : 1) < line.length; i++) {
    const a = line[i]!, b = line[(i + 1) % line.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 3.6)), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    for (let j = 0; j < n; j++) {
      const p = (t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], u = p(j / n), v = p((j + 1) / n), m = p((j + 0.5) / n), y0 = c.ground(...u), y1 = c.ground(...v);
      k.lod(1);
      k.box(u[0], y0 - 0.2, u[1], 0.12, 1.5, 0.12, TIMBER, { yaw });
      if (gapAt && Math.hypot(m[0] - gapAt[0], m[1] - gapAt[1]) < 2) continue;
      for (const y of [0.55, 1.05]) k.beam(u[0], y0 + y, u[1], v[0], y1 + y, v[1], 0.09, "#8a6a48");
      k.solid(m[0], m[1], L / n, 0.14, Math.min(y0, y1) - 0.2, Math.max(y0, y1) + 1.15, yaw);
    }
  }
}

/** a mud-plastered yard wall along a line, a pier at each length, stepping with the ground */
function yardWall(k: Kit, c: SiteCtx, a: P2, b: P2, h: number, step = 9): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / step)), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  for (let i = 0; i < n; i++) {
    const m: P2 = [a[0] + (b[0] - a[0]) * (i + 0.5) / n, a[1] + (b[1] - a[1]) * (i + 0.5) / n], g = ground(c, m[0], m[1], L / n, 0.4, yaw), lo = ground(c, m[0], m[1], L / n, 0.4, yaw, true) - 0.3;
    k.place(m[0], 0, m[1], yaw, () => {
      k.lod(0);
      mud(k, 0, lo, 0, L / n, g + h - lo, 0.36, MUD[(i + Math.round(Math.abs(a[0]))) % 3]!, 0.4 + (i * 0.37 % 1) * 0.6); k.solid(0, 0, L / n, 0.36, lo, g + h);
      mud(k, 0, g + h - 0.02, 0, L / n - 0.02, 0.13, 0.5, LIME, 0.6);
      k.lod(1);
      mud(k, -L / n / 2, lo, 0, 0.6, g + h + 0.3 - lo, 0.56, MUD_DARK, 0.5);
    });
  }
}

// ---- the Heritage Village ------------------------------------------------------------------------------

/** the lake's edge (wildLand.ts digs its bed) and the camels' paddock's corners, (u, v) of the village's own frame */
export const LAKE: readonly P2[] = VILLAGE_LAKE;
export const PADDOCK: readonly P2[] = [[-74, -82], [-7, -84], [-7, 59], [-75, 61]];
/** the animals' pens by the kitchens */
export const PENS: readonly (readonly [number, number, number, number])[] = [[-33, 98, 20, 17], [-10, 98, 20, 17]];
/** the village's houses: (u, v), yaw, width, depth, rooms' depth */
export const HOUSES: readonly (readonly [number, number, number, number, number, number])[] = [
  [-9.5, -178, 0, 35, 13.6, 4], [-8.8, -126, Math.PI, 36, 16, 4.4], [42, -144.5, -HALF, 20.4, 28.6, 4.8], [-37.7, -174, 0, 12, 11, 3.4],
];
/** the gate from the car park */
const GATE: P2 = [-69, -126];
/** the traders' rows facing one another across the lane in from the gate: (u, v) their front's middle, yaw, length, shops */
const ROWS: readonly (readonly [number, number, number, number, number])[] = [[-44.5, -130.8, 0, 20.4, 6], [-44.5, -121.2, Math.PI, 20.4, 6]];
/** the tree belts, as the satellite picture has them: (u0, v0) … (u1, v1), how far apart they stand, what of */
const BELTS: readonly (readonly [number, number, number, number, number, "shade" | "tamarisk" | "garden"])[] = [
  // along the north wall, thick; inside the gate on both hands
  [-92, -194.5, -29, -188, 7, "shade"], [-28, -194.5, -2, -190.5, 6.6, "shade"], [2, -194.5, 27, -185, 7.4, "tamarisk"], [40, -194.5, 94, -189, 8, "shade"],
  [-66, -157, -50, -140, 6.4, "shade"], [-66, -114, -44, -101, 6.4, "shade"],
  // down the west wall, and the clumps by the road south of the lane
  [-112, -92, -100, -46, 7.4, "tamarisk"], [-112, -45, -96, 4, 7, "shade"], [-112, 8, -89, 68, 7.6, "shade"],
  // the east wall; the shade by the big house
  [102, -190, 113, -97, 7.6, "tamarisk"], [73, -153, 80, -136, 6, "shade"], [30, -122, 55, -114, 6, "garden"],
  // round the kitchens, the pens and the long houses
  [-36, 67, -20, 82, 7, "shade"], [-101, 102, -75, 128, 7.8, "shade"], [-113, 108, -107, 124, 7, "tamarisk"], [-40, 133, -27, 168, 7, "shade"], [6, 149, 15, 173, 6.4, "shade"], [-100, 140, -55, 154, 7.4, "tamarisk"],
  [8, 192.5, 33, 194.5, 7, "shade"], [64, 192.5, 77, 194.5, 7, "shade"], [101, 178, 110, 194, 7, "tamarisk"],
];

/** a full-grown tree, `h` m high: from afar a plain round crown on its trunk (the tree layer draws the real one near by) */
function grown(k: Kit, x: number, z: number, y: number, h: number, kind: "shade" | "tamarisk" | "garden", seed: number): void {
  const q = rng(seed), R = h * (0.42 + q() * 0.1), leaf = ["#4d5d38", "#58673e", "#475634", "#606f45"][seed % 4]!;
  k.place(x, y, z, 0, () => k.tree(kind, 0, 0, h, seed, () => {
    k.lod(0);
    k.cyl(0, -0.2, 0, 0.2, h - R * 1.2, "#6e5a45", { seg: 3, top: 0.13, caps: false });
    k.ball(0, h - R * 0.85, 0, R, leaf, { seg: 6, squash: 0.86 });
  }));
}

/**
 * A row of traders' shops, `L` along the frame's x, their open fronts at z = 0 looking +z: a mud-built
 * range `n` bays long under one flat roof on timber beams, each with its counter and what it sells, a
 * palm-mat awning on poles out over the lane, a lantern.
 */
function shops(k: Kit, c: SiteCtx, L: number, n: number, seed: number): void {
  const D = 4.4, h = 3.1, up = 0.55, b = L / n, col = MUD[seed % 4]!, q = rng(seed);
  k.lod(0);
  k.skin(earth()); k.box(0, -1, -D / 2 + 0.1, L + 0.2, 1.14, D + 0.3, MUD_DARK, EARTHEN); k.skin(null); k.solid(0, -D / 2 + 0.1, L + 0.2, D + 0.3, -1, 0.14);
  k.place(0, 0.14, -D + 0.2, Math.PI, () => pierced(k, L, h + up, 0.4, col, windows(L, n, [], 1.9, 2.5), seed * 3 + 1));
  for (const s of [-1, 1]) k.place(s * (L / 2 - 0.2), 0.14, -D / 2 + 0.2, s * HALF, () => pierced(k, D - 0.4, h + up, 0.4, col, [], seed * 3 + 5 + s));
  // the piers between the bays, a beam over them, the wall and its coping over that, the beams' ends
  for (let i = 0; i <= n; i++) { const x = -L / 2 + 0.2 + (L - 0.4) * i / n; mud(k, x, 0.14, -0.2, 0.42, h, 0.44, col, 0.6); k.solid(x, -0.2, 0.42, 0.44, 0, h); if (i && i < n) mud(k, x, 0.14, -D / 2 - 0.1, 0.22, h - 0.12, D - 0.8, MUD[(seed + 2) % 4]!, 0.2); if (i && i < n) k.solid(x, -D / 2 - 0.1, 0.22, D - 0.8, 0, h); }
  k.box(0, h - 0.42, -0.2, L - 0.5, 0.2, 0.3, TIMBER);
  mud(k, 0, h - 0.22, -0.2, L - 0.02, up + 0.32, 0.4, col, 0.5);
  mud(k, 0, h + up + 0.1, -0.2, L + 0.08, 0.12, 0.5, LIME, 0.5); mud(k, 0, h + up + 0.12, -D + 0.2, L + 0.08, 0.12, 0.5, LIME, 0.5);
  k.skin(earth()); k.box(0, h - 0.1, -D / 2, L - 0.8, 0.2, D - 0.8, "#c4ad84", EARTHEN); k.skin(null); k.solid(0, -D / 2, L, D, h - 0.2, h + 0.1);
  k.lod(1);
  for (let x = -L / 2 + 0.6; x < L / 2 - 0.3; x += 0.95) k.box(x + (q() - 0.5) * 0.1, h + 0.02, 0.1, 0.12, 0.12, 0.44, TIMBER);
  for (let i = 0; i < n; i++) k.place(-L / 2 + b * (i + 0.5), 0.14, 0, 0, () => {
    const w = b - 0.6, kind = (i + seed) % 5, goods = [["#b5533c", "#c79a55", "#7a8a5a", "#d9a441"], ["#8c3b33", "#2f4d57", "#a8543f", "#c9a86a"], ["#b5744a", "#c0855a", "#a5633e", "#caa27a"], ["#b08d3c", "#c9a24a", "#8d6f2f", "#d0b060"], ["#b09a63", "#8f7b4a", "#c4b07a", "#a08b58"]][kind]!;
    // the awning: palm matting on two crooked poles, sagging a little
    const y1 = 2.5 + q() * 0.12, y0 = 2.12 + q() * 0.15, out = 1.75 + q() * 0.3, mat = ["#a08b58", "#8f7b4a", "#ac9864"][i % 3]!;
    k.lod(0);
    for (const s of [-1, 1]) k.quad([s < 0 ? -b * 0.46 : 0, y1, 0.02], [s < 0 ? -b * 0.46 : 0, y0 - (s < 0 ? 0 : 0.1), out], [s < 0 ? 0 : b * 0.46, y0 - (s < 0 ? 0.1 : 0), out], [s < 0 ? 0 : b * 0.46, y1, 0.02], mat, { both: true });
    k.lod(1);
    for (const s of [-1, 1]) { const x = s * b * 0.43; k.beam(x + s * 0.05, -0.5, out - 0.1, x, y0 + 0.02, out - 0.12, 0.09, TIMBER); k.solid(x, out - 0.1, 0.14, 0.14, -0.5, 2.1); }
    k.beam(-b * 0.47, y0 - 0.03, out - 0.1, b * 0.47, y0 - 0.03, out - 0.1, 0.07, TIMBER_DARK);
    // the counter and the shelves behind it
    k.box(0, 0, -0.75, w, 0.7, 0.6, "#8a6844"); k.solid(0, -0.75, w, 0.6, 0, 0.7); k.box(0, 0.7, -0.72, w, 0.05, 0.74, TIMBER);
    k.box(0, 0.95, -D + 0.62, w, 0.05, 0.4, TIMBER); k.box(0, 1.65, -D + 0.62, w, 0.05, 0.4, TIMBER);
    k.lod(2);
    for (let j = 0; j < 5; j++) {
      const x = -w / 2 + w * (j + 0.5) / 5, g = goods[j % 4]!;
      if (kind === 1) { k.cyl(x, 0.76 + (j % 2) * 0.02, -0.98, 0.13, 0.55, g, { seg: 7, axis: "z" }); k.box(x, 1.0, -D + 0.62, w / 5 - 0.06, 0.22 + q() * 0.2, 0.32, goods[(j + 1) % 4]!); }
      else if (kind === 2) { k.cyl(x, 0.75, -0.75, 0.1, 0.16, g, { seg: 7, top: 0.17 }); k.cyl(x, 0.91, -0.75, 0.17, 0.18, g, { seg: 7, top: 0.08 }); k.cyl(x, 1.0, -D + 0.62, 0.12, 0.34, goods[(j + 2) % 4]!, { seg: 6, top: 0.07 }); }
      else { k.cyl(x, 0.75, -0.72, 0.15, 0.13 + q() * 0.07, TIMBER, { seg: 7, top: 0.19 }); k.cyl(x, 0.84 + q() * 0.04, -0.72, 0.17, 0.09, g, { seg: 7, top: 0.04 }); k.box(x, 1.0, -D + 0.62, 0.24, 0.2 + q() * 0.2, 0.26, goods[(j + 1) % 4]!); }
    }
    if (kind === 1) for (const s of [-1, 1]) k.box(s * (w / 2 - 0.02), 1.05, 0.05, 0.03, 1.3, 0.9, goods[s > 0 ? 0 : 2]!);
    k.lod(1);
    k.box(0, 1.98, -0.35, 0.2, 0.3, 0.2, "#ffdf9e", { night: 1 }); k.box(0, 2.28, -0.35, 0.03, 0.4, 0.03, TIMBER_DARK);
    if (i % 2 === 0) k.lampLight(c.life.lamps, 0, 2.0, 0.2);
    if (i % 2) hang(k, c.life, "browse", 0, 0.7, Math.PI, 2, 0.8, -0.1);
  });
}

function* village(k: Kit, c: SiteCtx): Steps {
  const g = c.ground, life = c.life;
  yield* earthSteps();
  // the wall round the whole ground: to the car park's two sides, its gate between them, and on round
  // (its ends a hair into the towers' sides: a pier flush with a tower's face would flicker)
  const W: P2[] = [[-69, -120.93], [-69, -98.5], [-116, -98.5], [-115.6, 195], [112.6, 198], [118, -197], [-114.8, -197], [-116, -153.5], [-69, -153.5], [-69, -131.07]];
  for (let i = 0; i + 1 < W.length; i++) { yardWall(k, c, W[i]!, W[i + 1]!, 2.3, 11); yield; }
  // the gate: two round-shouldered towers, a high arch between, the name over it, its great doors standing open
  k.place(GATE[0], g(...GATE), GATE[1], -HALF, () => {
    const col = MUD[0], h = 6.4;
    k.lod(0);
    for (const s of [-1, 1]) {
      mud(k, s * 4.0, -0.5, 0, 2.6, h + 0.5, 2.6, col, 0.45); k.solid(s * 4.0, 0, 2.6, 2.6, -0.5, h);
      mud(k, s * 4.0, h - 0.02, 0, 2.9, 0.24, 2.9, LIME, 0.4);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) mud(k, s * 4.0 + a * 0.95, h + 0.2, b * 0.95, 0.7, 0.62, 0.7, col, 0.4);
      k.box(s * 4.0, 3.4, 1.32, 0.5, 1.3, 0.06, "#7a5c3c");
      k.place(s * 2.55, 0, -1.0, s * 1.15, () => { k.box(0, 0, 0, 0.12, 3.6, 2.4, TIMBER); k.solid(0, 0, 0.12, 2.4, 0, 3.6); k.lod(2); for (let y = 0.4; y < 3.4; y += 0.6) k.box(-s * 0.08, y, 0, 0.05, 0.12, 2.3, TIMBER_DARK); k.lod(0); });
    }
    // (the arch: its spandrels in steps, the wall over it)
    const R = 2.7, y0 = 2.4;
    k.skin(earth());
    for (let i = 0; i < 10; i++) { const a = Math.PI * i / 10, b = Math.PI * (i + 1) / 10, p = [Math.cos(a) * R, y0 + Math.sin(a) * R] as const, q = [Math.cos(b) * R, y0 + Math.sin(b) * R] as const; for (const z of [0.7, -0.7]) { const f: [number, number, number][] = [[p[0], p[1], z], [p[0], 5.5, z], [q[0], 5.5, z], [q[0], q[1], z]]; if (z > 0) k.quad(f[0]!, f[1]!, f[2]!, f[3]!, col, PLASTER(0.3)); else k.quad(f[3]!, f[2]!, f[1]!, f[0]!, col, PLASTER(0.3)); } k.quad([q[0], q[1], 0.7], [p[0], p[1], 0.7], [p[0], p[1], -0.7], [q[0], q[1], -0.7], MUD_DARK, { ...PLASTER(0.2), both: true }); }
    k.skin(null);
    mud(k, 0, 5.49, 0, 5.4, 0.71, 1.4, col, 0.3); mud(k, 0, 6.18, 0, 5.36, 0.16, 1.6, LIME, 0.4);
    k.solid(0, 0, 5.4, 1.4, 5.1, 6.3);
    k.lod(1);
    k.box(0, 4.98, 0.78, 5.0, 1.1, 0.1, TIMBER_DARK);
    k.sign(0, 5.05, 0.86, 4.7, 0.95, { ar: "قرية فيلكا التراثية", en: "Failaka Heritage Village", style: "plate", bg: "#4a3424", fg: "#f2e3bf" }, { night: 0.6 });
    for (const s of [-1, 1]) { k.box(s * 4.0, 2.5, 1.45, 0.3, 0.5, 0.26, "#ffdf9e", { night: 1 }); k.lampLight(life.lamps, s * 3.2, 2.7, 2.0); k.flag(s * 4.0, h + 0.2 + 3.2, 0, 1.6); k.cyl(s * 4.0, h + 0.2, 0, 0.05, 3.3, "#d8dadb", { seg: 5 }); }
    hang(k, life, "chat", 1.5, 5.5, 0.4, 3, 1.5);
  });
  yield;
  // the car park inside the drive's loop: gravel, shades, the gatekeeper's hut
  sheet(k, [[-94, -140], [-94, -111], [-83, -111], [-83, -140]].map(p => [p[0]!, p[1]!] as P2), [], 9, (x, z) => ({ y: g(x, z) + 0.04, col: linear("#b9ab8f") }));
  sheet(k, [[-76.2, -140], [-76.2, -110], [-69.4, -110], [-69.4, -140]].map(p => [p[0]!, p[1]!] as P2), [], 9, (x, z) => ({ y: g(x, z) + 0.04, col: linear("#c9b592") }));
  k.place(-102, g(-102, -126), -126, 0, () => {
    k.lod(0); mud(k, 0, -0.5, 0, 6, 3.5, 5, MUD[2], 0.5); k.solid(0, 0, 6, 5, -0.5, 3); mud(k, 0, 2.98, 0, 6.4, 0.2, 5.4, LIME, 0.4);
    k.lod(1); k.box(3.02, 0.05, 0.8, 0.06, 2.1, 0.95, TIMBER); k.box(3.02, 1.1, -1.1, 0.06, 1.0, 1.4, "#33444c", { gloss: 0.7, night: 0.6 }); for (let z = -2.1; z < 2.4; z += 0.85) for (const s of [-1, 1]) k.box(s * 3.15, 2.6, z, 0.4, 0.12, 0.12, TIMBER);
  });
  for (const z of [-134.5, -117]) k.place(-88.5, g(-88.5, z), z, 0, () => frondShade(k, c, 8.5, 6.4, 5 + z, false));
  lamp(k, life, -72.3, -112, 4.2, g(-72.3, -112), TIMBER_DARK); lamp(k, life, -72.3, -139, 4.2, g(-72.3, -139), TIMBER_DARK);
  yield;
  // the houses on their real outlines; the second has its shop doors on the end that looks down the lane to the gate
  for (const [i, [x, z, yaw, w, d, r]] of HOUSES.entries()) {
    const y = ground(c, x, z, w, d, yaw) - 0.04, side: Hole[] = [{ a: -4.4, w: 1.5, y0: 0, y1: 2.4, fill: "door" }, { a: 0, w: 2.1, y0: 0, y1: 2.7, fill: "door" }, { a: 4.4, w: 1.5, y0: 0, y1: 2.4, fill: "door" }, window(-2.35), window(2.35)];
    yield* k.steps(x, y, z, yaw, courtHouse(k, c, w, d, r, 31 + i * 5, { tower: i === 0 || i === 3, door: [4, -5, 0, 0][i], rugs: ["#8c3b33", "#2f5a5f", "#7a2f36", "#8a6a2f"][i], side: i === 1 ? side : undefined }));
    yield;
    if (i !== 1) continue;
    k.place(x - w / 2, y, z, -HALF, () => {
      // its porch: poles, palm matting laid over them, a bench along the wall, jars, lanterns; a wind tower on the roof's corner over it
      const L = 14.6, out = 2.7;
      k.lod(0); k.skin(earth()); k.box(0, -1, out / 2 + 0.1, L, 1.06, out - 0.1, MUD_DARK, EARTHEN); k.skin(null); k.solid(0, out / 2 + 0.1, L, out - 0.1, -1, 0.06);
      k.quad([-L / 2, 2.95, 0.02], [-L / 2, 2.62, out + 0.3], [L / 2, 2.62, out + 0.3], [L / 2, 2.95, 0.02], FROND, { both: true });
      k.lod(1);
      for (let n = 0; n <= 5; n++) { const u = -L / 2 + 0.3 + (L - 0.6) * n / 5; k.box(u, 0, out, 0.18, 2.6, 0.18, TIMBER); k.solid(u, out, 0.2, 0.2, 0, 2.6); k.beam(u, 2.88, 0.05, u, 2.55, out + 0.4, 0.12, TIMBER); }
      k.beam(-L / 2, 2.52, out, L / 2, 2.52, out, 0.15, TIMBER_DARK);
      for (const u of [-6.4, -2.2, 2.2, 6.4]) { mud(k, u, 0, 0.35, 1.5, 0.5, 0.6, MUD[1], 0.5); k.solid(u, 0.35, 1.5, 0.6, 0, 0.5); }
      for (const u of [-1.6, 1.6]) { k.box(u, 2.1, 0.14, 0.2, 0.34, 0.2, "#ffdf9e", { night: 1 }); k.lampLight(life.lamps, u, 2.2, 0.8); }
      for (const [u, s] of [[-3.4, 1], [3.5, 1.15], [5.6, 0.9]] as const) { k.cyl(u, 0.06, 1.0, 0.17 * s, 0.34 * s, "#b5744a", { seg: 8, top: 0.27 * s, caps: false }); k.cyl(u, 0.06 + 0.34 * s, 1.0, 0.27 * s, 0.3 * s, "#b5744a", { seg: 8, top: 0.13 * s }); }
      hang(k, life, "sit", -2.2, 0.6, 0, 2, 0.6, 0.06); hang(k, life, "chat", 3, 4.2, 0, 3, 1.4);
      k.place(5.4, 3.8, -2.4, 0, () => windTower(k, 2.8, 6.3, MUD[(31 + 5) % 4]!));
    });
    yield;
  }
  // the traders' rows down both sides of the lane from the gate to that porch, garden walls from the gate to their ends
  for (const [i, [x, z, yaw, L, n]] of ROWS.entries()) { const s = i ? -1 : 1, y = ground(c, x, z - s * 2, L, 4.4, 0) - 0.1; k.place(x, y, z, yaw, () => shops(k, c, L, n, 12 + i * 3)); yield; }
  for (const s of [-1, 1]) yardWall(k, c, [-67.6, -126 + s * 5.4], [-55, -126 + s * 5.4], 2.0, 6.3);
  // and the yard walls that join the houses round their court: west of it with a way through to the boatyard, north and south
  for (const [a, b, h] of [[[-46.5, -135.6], [-46.5, -155.5], 2.1], [[-46.5, -160.5], [-46.5, -170.4], 2.1], [[-46.5, -170.4], [-44, -170.4], 2.1], [[-31.4, -172.4], [-27.4, -172.4], 2.5], [[8.4, -172.6], [27.6, -172.6], 2.1], [[27.6, -172.6], [27.6, -160], 2.1], [[9.6, -132.4], [18, -132.4], 2.1], [[23, -132.4], [27.2, -132.4], 2.1], [[-54.6, -116.6], [-69, -116.6], 1.7]] as [P2, P2, number][]) yardWall(k, c, a, b, h, 6);
  yield;
  // the lanes: trodden earth, the well, the traders' shades, the potter's oven
  k.skin(earth());
  for (const l of [[[-69, -126], [-40, -126], [-31, -127]], [[-31, -126], [-30.6, -142], [-26, -154.6], [4, -155.2], [18, -149], [25, -144]], [[-31, -126], [-31.6, -112], [-24, -96], [8, -92], [14, -82], [14, -60], [13, 60], [10, 120]], [[-30, -152], [-46, -158], [-62, -162], [-84, -166]], [[20.5, -147], [20.5, -128], [12, -112], [8, -92]]] as P2[][]) track(k, c, l, 5, "#cbb184", "#c9b086", 0.04, EARTH.floor);
  k.skin(null);
  yield;
  k.place(-19, g(-19, -161.5), -161.5, 0, () => {
    k.lod(0); k.skin(earth());
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; k.box(Math.sin(a) * 1.35, -0.2, Math.cos(a) * 1.35, 0.86, 1.05, 0.4, STONE[i % 4]!, { yaw: a, gloss: EARTH.rubble }); }
    k.skin(null);
    k.cyl(0, 0.1, 0, 1.2, 0.05, "#26343a", { seg: 10 }); k.solid(0, 0, 2.6, 2.6, -0.2, 0.85);
    k.lod(1);
    for (const s of [-1, 1]) k.beam(s * 1.5, 0, 0, s * 1.1, 2.7, 0, 0.16, TIMBER);
    k.beam(-1.35, 2.65, 0, 1.35, 2.65, 0, 0.14, TIMBER); k.cyl(-0.12, 2.5, 0, 0.28, 0.24, TIMBER_DARK, { seg: 8, axis: "x" }); k.box(0.02, 1.0, 0, 0.03, 1.5, 0.03, "#c9b78a"); k.cyl(0, 0.85, 0, 0.17, 0.3, "#7a5a3a", { seg: 7 });
    hang(k, life, "stroll", 2.6, 1.5, 0, 4, 4);
  });
  for (const [i, [x, z]] of ([[-11, -163.8], [-2, -164.2], [7, -163.6], [-20, -140.8], [-11.5, -140.4]] as const).entries()) k.place(x, g(x, z), z, i < 3 ? 0 : Math.PI, () => frondShade(k, c, 5.4, 3.6, 50 + i, true));
  k.place(14, g(14, -138), -138, 0.3, () => { k.lod(1); k.skin(earth()); k.cyl(0, -0.1, 0, 1.0, 1.1, MUD_DARK, { seg: 9, top: 0.55, ...PLASTER(0.7) }); k.skin(null); k.cyl(0, 1.0, 0, 0.42, 0.03, "#2a1a12", { seg: 8 }); k.solid(0, 0, 1.6, 1.6, 0, 1); for (let i = 0; i < 6; i++) k.cyl(1.6 + (i % 3) * 0.5, 0, -0.5 + Math.floor(i / 3) * 0.6, 0.14, 0.42, ["#b5673f", "#c07a4c", "#a5583a"][i % 3]!, { seg: 7, top: 0.09 }); });
  // the old trees in the court, a mud bench round the biggest
  for (const [i, [x, z, h]] of ([[0.5, -147.4, 10.5], [-6.6, -146.2, 8.6], [6.8, -145.4, 9.2], [-3.4, -150.4, 8.8], [4.6, -150.2, 9.4], [9.6, -150.6, 7.8]] as const).entries()) grown(k, x, z, g(x, z), h, "shade", 860 + i);
  k.place(0.5, g(0.5, -147.4), -147.4, 0, () => { k.lod(1); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; mud(k, Math.sin(a) * 1.5, -0.2, Math.cos(a) * 1.5, 1.28, 0.66, 0.55, MUD[1], 0.5, a); } k.solid(0, 0, 3.4, 3.4, -0.2, 0.46); hang(k, life, "sit", 0, 2.1, 0, 3, 1.2); });
  yield;
  // the court with the two thatched parasols by the big house
  sheet(k, [[58, -184], [58, -134], [77, -134], [73, -184]], [], 9, (x, z) => ({ y: g(x, z) + 0.05, col: linear("#cdbd9d") }));
  for (const [x, z, r] of [[64, -175, 5.2], [68.5, -162, 4.6]] as const) k.place(x, g(x, z), z, 0, () => {
    k.lod(0);
    k.cyl(0, -0.2, 0, 0.16, 3.2, TIMBER, { seg: 6, caps: false }); k.cyl(0, 2.35, 0, r, 1.75, "#ab9560", { seg: 14, top: 0.15, smooth: false }); k.cyl(0, 2.28, 0, r - 0.03, 0.06, "#8b7748", { seg: 14 });
    k.solid(0, 0, 0.35, 0.35, 0, 3); k.lod(2);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; k.beam(0, 1.7, 0, Math.sin(a) * r * 0.7, 2.7, Math.cos(a) * r * 0.7, 0.08, TIMBER_DARK); if (i % 2) k.box(Math.sin(a) * r * 0.62, 0, Math.cos(a) * r * 0.62, 1.9, 0.44, 0.5, "#8a6844", { yaw: a }); }
    hang(k, life, "sit", 0, r * 0.5, Math.PI, 3, 1.2);
  });
  yield;
  // a hand cart with its sacks
  k.place(-28, g(-28, -108), -108, 0.5, () => { k.lod(1); k.box(0, 0.62, 0, 2.2, 0.1, 1.2, "#8a6844"); for (const s of [-1, 1]) { k.box(0, 0.72, s * 0.58, 2.2, 0.3, 0.05, "#7a5c3c"); k.cyl(-0.09, 0.42, s * 0.72 - 0.04, 0.42, 0.08, TIMBER_DARK, { seg: 10, axis: "z" }); k.beam(1.05, 0.66, s * 0.45, 2.3, 0.3, s * 0.4, 0.07, TIMBER); } k.solid(0, 0, 2.4, 1.5, 0, 1); for (let i = 0; i < 4; i++) k.box((i - 1.5) * 0.45, 0.72, 0, 0.38, 0.4 + (i % 2) * 0.12, 0.7, ["#d8c79a", "#b99a60"][i % 2]!); });
  boatyard(k, c);
  yield;
  yield* lake(k, c);
  yield* yard(k, c);
  // the trees: the belts, their own spacing never quite even; palms by the houses and the lake
  let n = 0;
  for (const [b, [x0, z0, x1, z1, d, kind]] of BELTS.entries()) {
    const q = rng(1400 + b), nx = Math.max(1, Math.round((x1 - x0) / d / 0.8)), nz = Math.max(1, Math.round((z1 - z0) / d / 0.8));
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + (x1 - x0) * (i + 0.5 + (j % 2 ? 0.22 : -0.22) + (q() - 0.5) * 0.5) / nx, z = z0 + (z1 - z0) * (j + 0.5 + (q() - 0.5) * 0.6) / nz;
      if (q() < 0.08) continue;
      grown(k, x, z, g(x, z) - 0.05, (kind === "garden" ? 4.4 : kind === "tamarisk" ? 7 : 7.6) + q() * 3, q() < 0.2 ? "tamarisk" : kind, 1500 + n);
      if (++n % 10 === 9) yield;
    }
  }
  for (const [i, [x, z]] of ([[108, -70], [109, -30], [110, 6], [108, 52], [109, 96], [108, 140], [-110, 160], [-44, -103], [22, -168]] as const).entries()) grown(k, x, z, g(x, z), 6.4 + i % 3, i % 2 ? "shade" : "tamarisk", 1700 + i);
  yield;
  for (const [i, [x, z]] of ([[-60.5, -130], [-60.5, -122], [-29, -134.6], [-29, -117.4], [24, -168], [14, -128], [18, -104], [34, -92], [58, -92], [82, -92], [17, -50], [16, -20], [16.5, 12], [16, 42], [16.5, 76], [16, 108], [104.6, 40], [104.6, 110]] as const).entries()) palm(k, x, z, 6 + (i * 37 % 10) * 0.28, 700 + i, g(x, z));
  for (const [x, z] of [[-33.4, -141], [-14, -153], [16.4, -153], [-33.6, -108], [12, -72], [11.4, -10], [11, 60], [-50, 90], [-70, 160], [6, 146], [-70, -172]] as const) lamp(k, life, x, z, 4, g(x, z), TIMBER_DARK);
  for (const [x, z, r] of [[-50, -126, 5], [-38, -126, 4], [-26, -148, 5], [12, -154, 6], [14, 20, 6], [-58, 176, 5]] as const) hang(k, life, "stroll", x, z, 0, 4, r, g(x, z));
}

/** the open yard behind the car park: a pearling boat up on props under repair, the timber for it, a black goat-hair tent and its hearth */
function boatyard(k: Kit, c: SiteCtx): void {
  const g = c.ground;
  k.place(-98, g(-98, -172), -172, 0.22, () => {
    k.place(0, 1.5, 0, 0, () => launch(k, 13, "open", 11, true));
    k.lod(1);
    for (const x of [-4.5, -1.5, 1.5]) { k.box(x, -0.1, 0, 0.5, 1.15, 1.2, TIMBER); for (const s of [-1, 1]) k.beam(x + 0.6, 0, s * 3.1, x + 0.4, 1.9, s * 1.7, 0.14, TIMBER); }
    k.solid(-0.6, 0, 11.5, 3.6, 0, 3);
    // (a trestle with the planks for it, shavings under)
    k.place(1, 0, 4.6, 0.1, () => { for (const x of [-1.6, 1.6]) { k.box(x, 0.74, 0, 0.12, 0.1, 1.0, TIMBER); for (const s of [-1, 1]) k.beam(x, 0.78, s * 0.2, x, 0, s * 0.5, 0.09, TIMBER); } for (let i = 0; i < 3; i++) k.box(0, 0.84 + i * 0.06, -0.3 + i * 0.28, 4.6, 0.055, 0.26, ["#b08a5a", "#a27c4e", "#bd9767"][i]!); k.solid(0, 0, 4.6, 1.0, 0, 0.95); });
    hang(k, c.life, "browse", 0, 6.4, Math.PI, 3, 1.6);
  });
  for (const [x, z, yaw, s] of [[-108, -161, 0.2, 1], [-104, -186, 1.4, 1.2]] as const) k.place(x, g(x, z), z, yaw, () => { k.lod(1); for (let i = 0; i < 9; i++) k.cyl(-2 * s, 0.02 + Math.floor(i / 4) * 0.24, (i % 4) * 0.27 + Math.floor(i / 4) * 0.12, 0.12, (4 - (i % 3) * 0.3) * s, i % 2 ? TIMBER : "#7d5a3c", { seg: 6, axis: "x" }); k.solid(0, 0.45, 4 * s, 1.2, 0, 0.6); });
  k.place(-84, g(-84, -160.5), -160.5, 0.05, () => frondShade(k, c, 8, 4.4, 83, false));
  // the tent: strips of black goat hair on nine poles, low at the back, open to the south
  k.place(-64, g(-64, -176), -176, 0.08, () => {
    const L = 11, back = -2.6, front = 2.4, xs = [-L / 2, -L / 6, L / 6, L / 2], hy = [1.75, 2.35, 2.35, 1.75], cloth = "#2f2824", stripe = "#cbbfa8";
    k.lod(0);
    for (let i = 0; i < 3; i++) {
      const a = xs[i]!, b = xs[i + 1]!, p = hy[i]!, q = hy[i + 1]!, m = (a + b) / 2, sag = (p + q) / 2 - 0.22;
      for (const [u, v, r, s] of [[a, m, p, sag], [m, b, sag, q]] as const) { k.quad([u, r - 0.32, front], [v, s - 0.32, front], [v, s, 0], [u, r, 0], cloth, { both: true }); k.quad([u, r, 0], [v, s, 0], [v, 0.95, back], [u, 0.95, back], cloth, { both: true }); }
    }
    k.quad([-L / 2, -0.05, back - 0.1], [L / 2, -0.05, back - 0.1], [L / 2, 0.97, back], [-L / 2, 0.97, back], "#4a3d33", { both: true });
    k.solid(0, back, L, 0.2, 0, 1);
    k.lod(1);
    for (const [i, x] of xs.entries()) { for (const [z, y] of [[front - 0.05, hy[i]! - 0.33], [0, hy[i]!], [back + 0.05, 0.95]] as const) { k.cyl(x, -0.1, z, 0.05, y + 0.12, TIMBER, { seg: 5, caps: false }); k.solid(x, z, 0.14, 0.14, 0, y); } k.beam(x, hy[i]! - 0.33, front, x * 1.12, 0, front + 2.2, 0.025, "#c9b78a"); }
    k.box(0, 0.32, back - 0.13, L, 0.14, 0.02, stripe); k.box(0, 0.6, back - 0.1, L, 0.08, 0.02, "#8c3b33");
    k.lod(2);
    k.box(0, 0.01, -0.2, L - 1, 0.03, 3.6, "#8c3b33"); k.box(0, 0.02, back + 0.6, L - 1.4, 0.34, 0.6, "#2f4d57");
    k.cyl(2, 0, 4.4, 0.55, 0.12, "#5a4a3c", { seg: 9 }); for (let i = 0; i < 3; i++) k.cyl(1.75 + i * 0.25, 0.12, 4.35 + (i % 2) * 0.15, 0.09, 0.3, "#b08d3c", { seg: 6, top: 0.05 });
    hang(k, c.life, "sit", 0, -0.4, 0, 4, 2);
  });
}

/** where the lake's near (west) shore is at `v` along it */
const nearShore = (v: number): number => Math.min(...LAKE.map((a, i) => { const b = LAKE[(i + 1) % LAKE.length]!; return (a[1] > v) !== (b[1] > v) ? a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]) : Infinity; }));

/** the lake in its banks: a stone edge all round it, the walk along the top; the water, chest deep in the middle; rushes; a landing stage with its paddle boats, benches along the near bank */
function* lake(k: Kit, c: SiteCtx): Steps {
  const g = c.ground, was = (x: number, z: number) => g(x, z) + dug(...sitePoint(c.site, x, z));
  let hi = -Infinity;
  for (let i = 0; i <= 12; i++) for (const x of [24, 60, 96]) hi = Math.max(hi, was(x, -76 + 261 * i / 12));
  const water = hi + 0.12, crest = hi + 0.62, deep = linear("#4f7a72"), edge = linear("#8b8a66"), bank = linear("#c0a67c"), stone = linear("#a39474");
  const from = (x: number, z: number) => { let m = Infinity; LAKE.forEach((a, i) => { const b = LAKE[(i + 1) % LAKE.length]!, ex = b[0] - a[0], ez = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez))); m = Math.min(m, Math.hypot(x - a[0] - t * ex, z - a[1] - t * ez)); }); return m; };
  k.lod(0);
  k.skin(pond());
  sheet(k, LAKE, [], 15, (x, z) => { const m = Math.min(1, from(x, z) / 10); return { y: water, col: blend(edge, deep, m), gloss: 0.12 + 0.8 * m }; });
  yield;
  // (the banks: the inner face down to the bed, the walk along the crest, the outer slope; their stones and earth in the skin)
  k.skin(earth());
  band(k, LAKE, true, -1.3, 0.3, (x, z, t) => ({ y: t ? water + 0.18 : Math.min(water - 0.4, g(x, z) + 0.02), col: t ? stone : linear("#6f6a4e"), gloss: EARTH.rubble }));
  band(k, LAKE, true, 0.3, 1.0, (_x, _z, t) => ({ y: t ? crest : water + 0.18, col: stone, gloss: EARTH.rubble }));
  band(k, LAKE, true, 1.0, 3.4, (_x, _z, t) => ({ y: crest, col: t ? bank : stone, gloss: EARTH.floor }));
  band(k, LAKE, true, 3.4, 6.4, (x, z, t) => ({ y: t ? g(x, z) - 0.05 : crest, col: bank, gloss: EARTH.floor }));
  k.skin(null);
  yield;
  LAKE.forEach((a, i) => {
    // (clockwise from above: the bank on the left hand of the way round)
    const b = LAKE[(i + 1) % LAKE.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    k.place((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, yaw, () => {
      const l = L + 0.7;
      k.solid(0, -2.2, l, 2.4, hi - 2.5, crest); k.solid(0, -4.0, l, 1.2, hi - 2.5, crest - 0.2); k.solid(0, -5.1, l, 1.1, hi - 2.5, crest - 0.42);
      // (its stones step down into the water)
      k.solid(0, -0.6, l, 0.9, hi - 2.5, water + 0.2); k.solid(0, 0.2, l, 0.9, hi - 2.5, water - 0.1); k.solid(0, 1.0, l, 0.8, hi - 2.5, water - 0.38);
    });
  });
  yield;
  // rushes and reeds in the shallows, in beds with open water between them
  let blade = new Faces();
  const q = rng(515), tip = linear("#9a9558"), root = linear("#5c6a38");
  for (const [i, a] of LAKE.entries()) {
    const b = LAKE[(i + 1) % LAKE.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    if (Math.sin(i * 0.83) < 0.05 || (a[0] < 40 && a[1] > 4 && a[1] < 44)) continue;
    for (let s = q() * 0.8; s < L; s += 0.6 + q() * 1.1) {
      const w = 0.9 + q() * q() * 3.2, x = a[0] + ux * s - uz * w, z = a[1] + uz * s + ux * w, y = g(x, z), n = 4 + Math.floor(q() * 3), tall = 0.45 + q() * 0.75;
      for (let j = 0; j < n; j++) {
        const e = q() * TAU, r = q() * 0.3, u = x + Math.cos(e) * r, v = z + Math.sin(e) * r, h = water - y + tall * (0.75 + q() * 0.5), lean = 0.08 + q() * 0.34, t = 0.012 + q() * 0.012, cx = Math.cos(e + 1.57) * t, cz = Math.sin(e + 1.57) * t, X = u + Math.cos(e) * lean, Z = v + Math.sin(e) * lean;
        { const sd = j % 2 ? 1 : -1; blade.quad([u - cx, y - 0.05, v - cz], [u + cx, y - 0.05, v + cz], [X + cx * 0.3, y + h, Z + cz * 0.3], [X - cx * 0.3, y + h, Z - cz * 0.3], root, root, tip, tip, Math.cos(e) * sd, 0.2 * sd, Math.sin(e) * sd, 0); }
      }
    }
    if (i % 6 === 5) { blade.put(k, 1); blade = new Faces(); yield; }
  }
  blade.put(k, 1);
  yield;
  // the landing stage from the near (west) bank, three paddle boats at it
  k.place(nearShore(20), 0, 20, 0, () => {
    k.lod(0); k.box(5.5, water + 0.32, 0, 13, 0.14, 2.6, "#a58a62"); k.solid(5.5, 0, 13, 2.6, water - 0.2, water + 0.46);
    k.lod(1); for (const x of [0.5, 4, 7.5, 11]) for (const s of [-1, 1]) { k.cyl(x, water - 1.6, s * 1.2, 0.09, 2.9, TIMBER, { seg: 5 }); }
    for (const s of [-1, 1]) { k.box(5.8, water + 1.2, s * 1.2, 11.2, 0.07, 0.07, TIMBER); k.solid(5.8, s * 1.2, 11.2, 0.1, water + 0.4, water + 1.25); }
    for (const [x, z, col] of [[4, 3.2, "#c8453a"], [8.4, 3.3, "#e0a33a"], [5.5, -3.2, "#2f7fb8"]] as const) k.place(x, water, z, 0.05, () => { k.lod(1); for (const s of [-0.55, 0.55]) k.box(0, -0.12, s, 2.9, 0.42, 0.5, WHITE); k.box(-0.1, 0.24, 0, 1.9, 0.12, 1.4, col); k.box(-0.8, 0.36, 0, 0.14, 0.5, 1.3, col); k.solid(0, 0, 2.9, 1.6, -0.3, 0.34); k.lod(2); for (const [px, pz] of [[-0.9, -0.6], [-0.9, 0.6], [0.7, -0.6], [0.7, 0.6]] as const) k.cyl(px, 0.3, pz, 0.025, 1.35, "#d8dadb", { seg: 4, caps: false }); k.box(-0.1, 1.65, 0, 2.0, 0.05, 1.5, col); });
    // (on the bank, not out on it: somebody stepping aside there would step into the water)
    hang(k, c.life, "wait", -2.4, 2.2, HALF, 2, 0.8, crest);
  });
  for (const z of [-40, 52, 112]) k.place(nearShore(z) - 2.3, crest, z, 0, () => { k.lod(1); k.box(0, 0.36, 0, 0.45, 0.07, 1.9, "#8a6844"); for (const s of [-0.7, 0.7]) k.box(0, 0, s, 0.4, 0.38, 0.12, STONE[1]); k.solid(0, 0, 0.45, 1.9, 0, 0.42); hang(k, c.life, "sit", 0, 0, HALF, 2, 0.8, 0); });
}

/** the south-west corner: the camels' paddock's rails, the pens and their shades, the kitchens, the two long guest houses with the trellis between */
function* yard(k: Kit, c: SiteCtx): Steps {
  const g = c.ground, life = c.life;
  rails(k, c, PADDOCK, true, [-40, -83.4]);
  k.place(-40, g(-40, -30), -30, 0, () => { frondShade(k, c, 11, 6, 71, false); k.place(9, 0, 0, 0, () => { k.lod(1); k.box(0, 0, 0, 0.7, 0.6, 3.4, CONCRETE); k.box(0, 0.6, 0, 0.5, 0.02, 3.2, "#5f7a78", { gloss: 0.8 }); k.solid(0, 0, 0.7, 3.4, 0, 0.6); }); });
  hang(k, life, "browse", -4, -20, -HALF, 3, 1.5, g(-4, -20)); hang(k, life, "browse", -4, 24, -HALF, 3, 1.5, g(-4, 24));
  yield;
  for (const [x, z, w, d] of PENS) {
    rails(k, c, [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]], true);
    k.place(x, g(x, z), z + d / 2 - 3.2, 0, () => { k.lod(0); k.box(0, 2.3, 0, w * 0.7, 0.12, 4.4, "#9fae98"); k.lod(1); for (const a of [-1, 1]) for (const b of [-1, 1]) { k.box(a * w * 0.33, -0.2, b * 2, 0.12, 2.5, 0.12, TIMBER); k.solid(a * w * 0.33, b * 2, 0.14, 0.14, 0, 2.3); } k.box(0, 0, -1.2, w * 0.4, 0.45, 0.5, "#8a6844"); k.box(0, 0.45, -1.2, w * 0.36, 0.12, 0.42, "#b9a24f"); });
    hang(k, life, "browse", x, z - d / 2 - 1.2, 0, 3, 1.4, g(x, z - d / 2 - 1.2));
  }
  yield;
  // the kitchens and stores: white and green tin roofs
  for (const [x, z, w, d, h, yaw, roof] of [[-41.8, 120, 6.5, 19, 3.2, 0, "#e6e6df"], [-9.9, 122.5, 25, 11.5, 3.6, 0, "#b9c9b2"], [-1.4, 145, 10.5, 25, 3.4, 0, "#eceae4"], [-12, 167, 23, 9.5, 3.4, 0, "#b9c9b2"]] as const) k.place(x, ground(c, x, z, w, d, yaw) - 0.05, z, yaw, () => {
    const long = w > d, L = long ? w : d, B = long ? d : w;
    k.lod(0); mud(k, 0, -0.6, 0, w, h + 0.6, d, MUD[2], 0.5); k.solid(0, 0, w, d, -0.6, h + 0.5);
    k.place(0, h, 0, long ? HALF : 0, () => k.roof(0, 0, 0, B + 0.8, 1.0, L + 0.8, roof, { gable: MUD[2] }));
    k.lod(1);
    for (let i = 0; i < 4; i++) { const p = -L / 2 + L * (i + 0.5) / 4, door = i === 1; k.place(0, 0, 0, long ? 0 : HALF, () => k.box(long ? p : p, door ? 0.05 : 1.2, B / 2 + 0.02, door ? 1.4 : 1.2, door ? 2.2 : 1.0, 0.06, door ? "#6d7a72" : "#33444c", { night: door ? 0 : 0.5, gloss: door ? 0 : 0.6 })); }
  });
  yield;
  // the two long houses: rooms in a row opening on the court between them, its trellis of poles
  for (const s of [-1, 1]) k.place(-74.7 + s * 13.6, ground(c, -74.7 + s * 13.6, 175, 14, 31, 0) - 0.05, 175, -s * HALF, () => {
    const L = 31, D = 13.8, h = 3.6, col = MUD[s > 0 ? 1 : 0];
    k.lod(0); k.skin(earth()); k.box(0, -0.8, 0, L + 0.3, 0.92, D + 0.3, MUD_DARK, EARTHEN); k.skin(null); k.solid(0, 0, L + 0.3, D + 0.3, -0.8, 0.12);
    const doors: Hole[] = Array.from({ length: 5 }, (_, i) => ({ a: -L / 2 + L * (i + 0.5) / 5, w: 1.2, y0: 0, y1: 2.2, fill: "door" as const }));
    k.place(0, 0.12, D / 2 - 0.22, 0, () => pierced(k, L, h + 0.5, 0.45, col, [...doors, ...doors.map(o => window(o.a + 1.9, 0.9, 1.0, 2.1))], 61 + s));
    k.place(0, 0.12, -D / 2 + 0.22, Math.PI, () => pierced(k, L, h + 0.5, 0.45, col, windows(L, 6, []), 65 + s));
    for (const e of [-1, 1]) k.place(e * (L / 2 - 0.22), 0.12, 0, e * HALF, () => pierced(k, D - 0.9, h + 0.5, 0.45, col, windows(D, 2, []), 68 + s + e * 3));
    k.lod(0); k.skin(earth()); k.box(0, h, 0, L - 0.9, 0.2, D - 0.9, "#c4ad84", EARTHEN); k.skin(null); k.solid(0, 0, L, D, h - 0.1, h + 0.2);
    for (const e of [-1, 1]) { mud(k, 0, h + 0.6, e * (D / 2 - 0.22), L + 0.1, 0.12, 0.56, LIME, 0.5); mud(k, e * (L / 2 - 0.22), h + 0.6, 0, 0.56, 0.12, D - 1.02, LIME, 0.5); }
    k.lod(1); for (let x = -L / 2 + 0.7; x < L / 2 - 0.4; x += 1.15) for (const e of [-1, 1]) k.box(x, h - 0.4, e * (D / 2 + 0.15), 0.13, 0.13, 0.42, TIMBER);
    k.box(L / 2 - 2, 2.2, D / 2 + 0.12, 0.2, 0.32, 0.2, "#ffdf9e", { night: 1 }); k.lampLight(life.lamps, L / 2 - 2, 2.4, D / 2 + 0.6);
  });
  yield;
  k.place(-74.7, g(-74.7, 175), 175, 0, () => {
    k.lod(0); flat(k, 0, 0, 12.8, 30, "#c9b592", 0.07);
    k.lod(1);
    for (let z = -13; z <= 13; z += 5.2) { for (const s of [-1, 1]) { k.box(s * 4.4, -0.2, z, 0.24, 3.0, 0.24, TIMBER); k.solid(s * 4.4, z, 0.24, 0.24, 0, 2.8); } k.box(0, 2.72, z, 10.4, 0.2, 0.18, TIMBER); }
    for (let x = -4.8; x <= 4.8; x += 0.8) k.box(x, 2.92, 0, 0.1, 0.1, 28.5, "#8a6844");
    k.lod(2);
    for (const z of [-8, 0, 8]) { k.box(0, 0.08, z, 3.6, 0.03, 2.6, "#8c3b33"); k.box(0, 0.1, z, 1.1, 0.35, 0.7, TIMBER); for (const s of [-1, 1]) k.box(s * 1.5, 0.1, z, 0.55, 0.32, 2.2, "#2f4d57"); hang(k, life, "sit", 0.6, z + 1, 0, 3, 1); }
  });
}

// ---- the harbour -----------------------------------------------------------------------------------------

/** the terminal's outline, the quay along the breakwater (metres of the pier's frame: 0 the shore end's middle, −z out along it) */
const TERMINAL: readonly P2[] = [[32.9, 25.1], [23.3, 11.6], [6.6, 8.4], [-0.7, 44.4], [27.8, 50.0]];

/** the big asphalt yard east of the terminal; the concrete hardstanding by the slipway, on either hand of the shore road */
const YARD: readonly P2[] = [[60, 24], [128, 30], [114, 114], [103, 112], [45, 101], [-3, 95], [4, 82], [38, 71], [50, 56]];
const HARD: readonly (readonly P2[])[] = [[[-87.4, 8.4], [-43.5, 19], [-46, 34], [-52, 47], [-99.4, 46.5], [-93.8, 27.3]], [[-96.8, 8.6], [-109, 4], [-114, 20], [-117, 42], [-106.4, 47], [-100.4, 27.2]]];

/** the basin's walls with their coping, bollards and tyres, the paving behind them; the slipway; the two yards; the boats laid up and at their moorings */
function* basin(k: Kit, c: SiteCtx): Steps {
  const g = c.ground, y = c.sea + WALL_Y, life = c.life, cope = linear("#c2bdb0"), slab = linear("#b3ad9e"), dusty = linear("#c0b08d");
  for (const [i, l] of BASIN_WALLS.entries()) for (let j = 0; j + 1 < l.length; j++) {
    const a = l[j]!, b = l[j + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    // (how far back the paving goes: to the loop road before the terminal, farther by the yard and the hardstanding)
    const deep = i === 0 ? (j ? 5 : 13) : i === 1 && j < 2 ? 4.8 : i === 1 && j === 2 ? 8 : 5.6, rows = Math.max(2, Math.round(deep / 2.6)), at = (o: number) => o <= 1.2 ? 0 : (o - 1.2) / (deep - 1.2);
    k.place((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, yaw, () => {
      // (+x along it, the land at −z: the line has the water on its right)
      k.lod(0);
      k.box(0, c.sea - 6, -0.45, L, y - c.sea + 6, 0.9, CONCRETE_DARK);
      k.lod(1);
      k.box(0, y, -0.16, L - 0.1, 0.16, 0.32, "#cbb04a");
      for (let x = -L / 2 + 5; x < L / 2 - 2; x += 11) { k.cyl(x, y, -0.8, 0.16, 0.46, "#3a3d40", { seg: 7 }); k.cyl(x, y + 0.42, -0.8, 0.22, 0.08, "#3a3d40", { seg: 7 }); k.box(x + 4, c.sea - 0.5, 0.12, 0.75, 1.6, 0.24, "#26282b"); }
      k.lod(2);
      for (let x = -L / 2 + 8; x < L / 2 - 2; x += 26) for (const s of [-0.22, 0.22]) { k.box(x + s, c.sea - 1, 0.07, 0.05, WALL_Y + 1.1, 0.05, "#8a8f91"); if (s < 0) for (let n = 0; n < 7; n++) k.box(x, c.sea - 0.8 + n * 0.32, 0.07, 0.44, 0.04, 0.04, "#8a8f91"); }
    });
    // the paving: level along the coping, then down to the ground behind
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, P = (s: number, o: number): P2 => [a[0] + dx * s + dz * o, a[1] + dz * s - dx * o], n = Math.max(1, Math.round(L / 7)), H = (s: number, o: number) => { const q = at(o), e = g(...P(s, Math.max(o, 4.6))) + 0.05; return y + (e - y) * q; };
    const line = Array.from({ length: n + 1 }, (_, m) => P(L * m / n, 0));
    k.lod(0); k.skin(earth());
    band(k, line, false, 0, 1.2, () => ({ y: y + 0.01, col: cope, gloss: EARTH.plain }));
    for (let r = 0; r < rows; r++) { const o0 = 1.2 + (deep - 1.2) * r / rows, o1 = 1.2 + (deep - 1.2) * (r + 1) / rows; band(k, line, false, o0, o1, (_x, _z, t, s) => ({ y: H(s, t ? o1 : o0) + 0.01, col: blend(slab, dusty, Math.min(1, (t ? o1 : o0) / deep)), gloss: EARTH.plain })); }
    k.skin(null);
    for (let m = 0; m < n; m++) {
      const s = L * (m + 0.5) / n;
      for (let r = -1; r < rows; r++) { const o0 = r < 0 ? 0 : 1.2 + (deep - 1.2) * r / rows, o1 = 1.2 + (deep - 1.2) * (r + 1) / rows, p = P(s, (o0 + o1) / 2); k.solid(p[0], p[1], L / n + 0.05, o1 - o0 + 0.05, c.sea - 6, H(s, (o0 + o1) / 2), yaw); }
    }
    yield;
  }
  // the slipway at the shore road's end: grooved concrete down into the water between low walls
  {
    const { a, b, half } = SLIP, L = Math.hypot(b[0] - a[0], b[1] - a[1]), Y0 = Math.max(c.sea + SLIP.y0, g(...a) + 0.03), Y1 = c.sea + SLIP.y1, n = 12;
    k.place((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])), () => {
      // (−z down it)
      const h = (z: number) => Y0 + (Y1 - Y0) * (0.5 - z / L);
      k.lod(0);
      k.quad([-half, h(L / 2), L / 2], [half, h(L / 2), L / 2], [half, h(-L / 2), -L / 2], [-half, h(-L / 2), -L / 2], "#a9a598");
      for (const s of [-1, 1]) { k.box(s * (half + 0.3), c.sea - 4, 0, 0.6, WALL_Y + 4, L, CONCRETE_DARK); k.solid(s * (half + 0.3), 0, 0.6, L, c.sea - 4, y); }
      for (let i = 0; i < n; i++) { const z = L / 2 - L * (i + 0.5) / n; k.solid(0, z, half * 2, L / n + 0.02, c.sea - 4, h(z)); }
      k.lod(2);
      for (let i = 1; i < 34; i++) { const z = L / 2 - L * i / 34; k.beam(-half + 0.1, h(z) + 0.004, z, half - 0.1, h(z) + 0.004, z, 0.05, "#8b877b"); }
    });
    hang(k, life, "stroll", -92, 20, 0, 3, 2, g(-92, 20));
  }
  yield;
  // the yards: old asphalt, its bays' lines worn, the pale square in the middle; the hardstanding's concrete in slabs
  const tar = linear("#77726a"), tar2 = linear("#6a665f"), con = linear("#b7b1a3"), con2 = linear("#aaa496"), noise = (x: number, z: number) => 0.5 + 0.5 * Math.sin(x * 0.11 + 1.7 * Math.sin(z * 0.07)) * Math.sin(z * 0.13 + 1.1);
  k.lod(0); k.skin(earth());
  sheet(k, YARD, [], 7, (x, z) => ({ y: g(x, z) + 0.05, col: blend(tar, tar2, noise(x, z)), gloss: EARTH.plain }));
  yield;
  // (its slabs lie over the highest of the ground near each corner: the ground's own mesh is coarser than they are)
  const over = (x: number, z: number) => Math.max(g(x, z), g(x + 2.6, z), g(x - 2.6, z), g(x, z + 2.6), g(x, z - 2.6), g(x + 1.8, z + 1.8), g(x - 1.8, z - 1.8), g(x + 1.8, z - 1.8), g(x - 1.8, z + 1.8)) + 0.06;
  for (const r of HARD) sheet(k, r, [], 4, (x, z) => ({ y: Math.max(over(x, z), z < 11 ? c.sea + 1.2 : -Infinity), col: blend(con, con2, noise(x * 2, z * 2)), gloss: EARTH.plain }));
  k.skin(null);
  yield;
  const on = (x: number, z: number, w: number, d: number, yaw: number, col: string, up = 0.1) => k.place(x, 0, z, yaw, () => { const s = Math.sin(yaw), q = Math.cos(yaw), p = (a: number, b: number): [number, number, number] => [a, g(x + a * q + b * s, z - a * s + b * q) + up, b]; k.quad(p(-w / 2, d / 2), p(w / 2, d / 2), p(w / 2, -d / 2), p(-w / 2, -d / 2), col); });
  k.lod(0);
  for (const [a, b] of [[-2, -2], [2, -2], [2, 2], [-2, 2]] as const) on(84 + a, 65 + b, 4, 4, 0, "#c9bf9f");
  k.lod(1);
  for (let i = 0; i < 17; i++) on(74 + i * 2.7 - i * 0.05, 103.6 + i * 0.45, 0.12, 4.8, 0.16, "#cfcabd");
  for (let i = 0; i < 15; i++) on(66 + i * 3.6, 30 + i * 0.35, 0.12, 5, 0.08, "#cfcabd");
  for (const p of YARD) { const m: P2 = [p[0] + (80 - p[0]) * 0.05, p[1] + (66 - p[1]) * 0.05]; if (p[0] > 40) lamp(k, life, m[0], m[1], 7.5, g(...m), "#8a9094"); }
  for (const [x, z] of [[76, 47], [98, 84], [60, 82]] as const) lamp(k, life, x, z, 7.5, g(x, z), "#8a9094");
  // the boats laid up on the hardstanding in two rows, on blocks and props; two at the wall
  let n = 0;
  for (const [x, z, len] of [[-79, 21, 8.5], [-80.5, 26.5, 9], [-81.5, 32, 7.5], [-83, 37.6, 9.5], [-60, 24.5, 8], [-61, 30, 9.5], [-62.5, 35.6, 8.5], [-64.5, 41, 7.5], [-108.5, 14, 8]] as const) {
    k.place(x, g(x, z) + 0.06, z, 0.12 + (n % 3) * 0.05 + (x < -100 ? 1.3 : 0), () => {
      k.place(0, 0.95, 0, 0, () => launch(k, len, n % 3 === 1 ? "cabin" : "open", 21 + n, true));
      k.lod(1);
      for (const u of [-len * 0.28, len * 0.12]) { k.box(u, 0, 0, 0.35, 0.72, 0.9, "#8a6a48"); for (const s of [-1, 1]) k.beam(u, 0, s * len * 0.17, u, 1.2, s * len * 0.115, 0.1, "#8a6a48"); }
      k.solid(-len * 0.04, 0, len * 0.86, len * 0.26, 0, 1.9);
    });
    if (++n % 3 === 0) yield;
  }
  for (const [x, z, a, len, kind] of [[-54, 10.6, -0.24, 10, "cabin"], [-70, 7, -0.24, 8.5, "open"], [24, -9.9, 0.19, 9, "open"], [76, 0.4, 0.19, 11, "cabin"]] as const) k.place(x, c.sea, z, a + Math.PI, () => launch(k, len, kind, 40 + len));
  for (const [x, z] of [[60, 2.6], [96, 9.6], [-30, 6], [-66, 15]] as const) lamp(k, life, x, z, 5.5, g(x, z), "#8a9094");
  hang(k, life, "stroll", 90, 12, 0, 3, 3, g(90, 12)); hang(k, life, "chat", -72, 29, 0, 3, 2, g(-72, 29));
}

function* harbour(k: Kit, c: SiteCtx): Steps {
  const len = c.site.pier ?? 110, g = c.ground, life = c.life;
  yield* earthSteps();
  const top = c.pierTop = Math.max(c.sea + WALL_Y + 0.2, g(0, -9) + 0.12), shore = g(0, 0), W = 8.6;
  // the pier: concrete, its walls straight down into the harbour, a kerb and bollards along it, tyres for the boats
  k.lod(0);
  k.box(0, c.sea - 6.5, -9 - len / 2, W, top - c.sea + 6.5, len, CONCRETE);
  const n = Math.ceil(len / 24);
  for (let i = 0; i < n; i++) k.solid(0, -9 - len * (i + 0.5) / n, W, len / n + 0.02, c.sea - 6.5, top);
  // (its root: a ramp up from the apron, or down to it)
  const root = Math.max(2, Math.abs(top - shore) * 6), rz = -9 + root;
  k.quad([-W / 2, g(-W / 2, rz) + 0.03, rz], [W / 2, g(W / 2, rz) + 0.03, rz], [W / 2, top, -9], [-W / 2, top, -9], CONCRETE);
  for (const s of [-1, 1]) k.quad(s < 0 ? [-W / 2, shore - 1, -9] : [W / 2, shore - 1, rz], s < 0 ? [-W / 2, shore - 1, rz] : [W / 2, shore - 1, -9], s < 0 ? [-W / 2, g(-W / 2, rz) + 0.03, rz] : [W / 2, top, -9], s < 0 ? [-W / 2, top, -9] : [W / 2, g(W / 2, rz) + 0.03, rz], CONCRETE_DARK);
  for (let i = 0; i < 4; i++) k.solid(0, -9 + root * (i + 0.5) / 4, W, root / 4 + 0.02, shore - 1, top + (shore - top) * (i + 0.35) / 4);
  k.lod(1);
  for (const s of [-1, 1]) {
    k.box(s * (W / 2 - 0.18), top, -9 - (len - 6) / 2, 0.36, 0.2, len - 6, "#d5d1c4");
    for (let z = 14; z < len - 2; z += 12) { k.cyl(s * (W / 2 - 0.55), top, -9 - z, 0.17, 0.5, "#c9a227", { seg: 7 }); k.cyl(s * (W / 2 - 0.55), top + 0.5, -9 - z, 0.24, 0.1, "#c9a227", { seg: 7 }); k.box(s * (W / 2 + 0.12), c.sea - 0.6, -9 - z - 5, 0.24, 1.9, 0.75, "#26282b"); }
  }
  for (const x of [-3, 0, 3]) k.box(x, c.sea - 0.6, -9 - len - 0.13, 0.75, 1.9, 0.26, "#26282b");
  k.lod(2);
  for (let z = 6; z < len; z += 7) k.box(0, top + 0.004, -9 - z, W - 0.8, 0.008, 0.05, "#8f8b80");
  yield;
  // the covered walk along it: a white roof on steel posts to the last 30 m, benches under it, lamps
  const cover = len - 32, cx = -1.1;
  k.lod(0);
  k.quad([cx - 2.1, top + 3.0, -13], [cx + 2.1, top + 3.25, -13], [cx + 2.1, top + 3.25, -13 - cover], [cx - 2.1, top + 3.0, -13 - cover], "#f1efe8", { both: true });
  k.lod(1);
  for (let z = 0; z <= cover; z += cover / 13) {
    for (const s of [-1.8, 1.8]) { k.box(cx + s, top, -13 - z, 0.13, s < 0 ? 3.0 : 3.2, 0.13, "#c5cacc"); k.solid(cx + s, -13 - z, 0.15, 0.15, top, top + 3); }
    k.beam(cx - 2.1, top + 2.92, -13 - z, cx + 2.1, top + 3.17, -13 - z, 0.12, "#c5cacc");
  }
  k.box(cx - 2.1, top + 2.86, -13 - cover / 2, 0.08, 0.3, cover, "#2f6f8f"); k.box(cx + 2.1, top + 3.1, -13 - cover / 2, 0.08, 0.3, cover, "#2f6f8f");
  for (let z = 8; z < cover; z += 13) { k.box(cx - 1.35, top + 0.4, -13 - z, 0.5, 0.08, 2.4, "#b98d5a"); for (const s of [-0.9, 0.9]) k.box(cx - 1.35, top, -13 - z + s, 0.4, 0.42, 0.12, CONCRETE_DARK); k.solid(cx - 1.35, -13 - z, 0.5, 2.4, top, top + 0.48); k.box(cx, top + 2.98, -13 - z, 0.3, 0.06, 1.3, "#fff6da", { night: 1 }); k.lampLight(life.lamps, cx, top + 2.8, -13 - z); }
  hang(k, life, "wait", cx + 1.4, -30, -HALF, 2, 1, top); hang(k, life, "wait", cx + 1.4, -60, -HALF, 2, 1, top); hang(k, life, "wait", 1.5, -9 - len + 14, Math.PI, 3, 1.5, top);
  for (const [x, z] of [[W / 2 - 0.5, -9 - len + 3], [-W / 2 + 0.5, -9 - len + 3], [W / 2 - 0.5, -9 - len + 24]] as const) { k.lod(1); k.cyl(x, top, z, 0.1, 6.2, "#c5cacc", { seg: 6, caps: false }); k.box(x - Math.sign(x) * 0.6, top + 6.2, z, 1.5, 0.12, 0.4, "#c5cacc"); k.box(x - Math.sign(x) * 0.95, top + 6.12, z, 0.6, 0.08, 0.34, "#fff6da", { night: 1 }); k.lampLight(life.lamps, x - Math.sign(x), top + 6, z); }
  k.place(-W / 2 + 0.6, top, -9 - len + 6, 0, () => { k.lod(1); for (const s of [-1.6, 1.6]) k.box(s + 1.7, 0, 0, 0.1, 2.9, 0.1, "#c5cacc"); k.sign(1.7, 1.9, 0, 3.4, 0.95, { ar: "عبارة الكويت", en: "Ferry to Kuwait City", style: "plate", bg: "#1f5f7a", fg: "#ffffff" }, { night: 0.6, double: true }); });
  // the little boat at the pier's head, the tide pump's cage by its root
  k.place(-W / 2 - 2.2, c.sea, -9 - len + 9, HALF, () => launch(k, 9.5, "open", 5));
  yield;
  yield* basin(k, c);
  // the forecourt between the terminal's front and the road past it, where the drive's two ends come in
  k.lod(0);
  sheet(k, [[-11.7, 47.6], [-2.9, 3.4], [6.4, 3.6], [7.2, 8.7], [-0.1, 44.6], [-1.2, 49.6]], [], 2.5, (x, z) => ({ y: g(x, z) + 0.08, col: linear("#b8b2a2") }));
  // the terminal: white, flat-roofed, its corner cut off, blue glass round it, awnings over its doors, the plant on the roof
  const y0 = Math.min(...TERMINAL.map(p => g(...p))) - 0.2, y1 = Math.max(...TERMINAL.map(p => g(...p))), H = 5.4;
  k.lod(0);
  raise(k, TERMINAL, y0, y1 - y0 + H, WHITE, "#d9d6cc", 0.9);
  solidPlan(k, TERMINAL, y0, y1 + H, 3);
  k.lod(1);
  TERMINAL.forEach((p, i) => {
    const q = TERMINAL[(i + 1) % TERMINAL.length]!, L = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.max(1, Math.round(L / 4.4));
    // (the ring runs anticlockwise from above, its outside on the right: +z out of the wall)
    const yaw = Math.atan2(-(q[1] - p[1]), q[0] - p[0]);
    k.place((p[0] + q[0]) / 2, y1, (p[1] + q[1]) / 2, yaw, () => {
      for (let j = 0; j < m; j++) { const x = -L / 2 + L * (j + 0.5) / m, door = i === 2 && j === Math.floor(m / 2); k.box(x, door ? 0.05 : 1.0, 0.03, door ? 3 : 2.3, door ? 2.7 : 1.7, 0.08, "#46697a", { gloss: 0.8, night: 0.6 }); if (door) { k.box(x, 3.0, 1.4, 5.2, 0.2, 2.8, "#2f6f8f"); for (const s of [-2.3, 2.3]) { k.box(x + s, 0, 2.6, 0.18, 3.0, 0.18, WHITE); k.solid(x + s, 2.6, 0.2, 0.2, 0, 3); } hang(k, life, "wait", x, 4.2, 0, 3, 1.5); } }
      k.box(0, H - 0.75, 0.04, L - 0.3, 0.4, 0.08, "#2f6f8f");
      // (a coping over the wall, a grey plinth at its foot; the windows' sills, heads and middles)
      k.box(0, H + 0.84, -0.12, L + 0.12, 0.14, 0.4, "#d9d6cc"); k.box(0, y0 - y1, 0.03, L, y1 - y0 + 0.35, 0.08, CONCRETE_DARK);
      k.lod(2);
      for (let j = 0; j < m; j++) { const x = -L / 2 + L * (j + 0.5) / m; if (i === 2 && j === Math.floor(m / 2)) { k.place(x, 0.05, 0.09, 0, () => doorPair(k, 2.3, "#e6e6e2")); continue; } k.box(x, 0.9, 0.09, 2.6, 0.1, 0.26, "#d9d6cc"); k.box(x, 2.66, 0.06, 2.46, 0.09, 0.14, "#e6e6e2"); for (const e of [-1.17, 0, 1.17]) k.box(x + e, 1, 0.06, 0.07, 1.68, 0.12, "#e6e6e2"); }
      k.lod(1);
      if (i === 2) k.sign(-L * 0.24, H - 0.2, 0.12, 9, 1.0, { ar: "محطة فيلكا البحرية", en: "Failaka Marine Terminal", style: "plate", bg: "#efede6", fg: "#1f5f7a" }, { night: 0.7 });
    });
  });
  for (const [x, z, w, d] of [[12, 18, 3, 2], [18, 24, 2.4, 2.4], [8, 34, 3.4, 2.2], [22, 38, 6, 4.5], [14, 42, 2.6, 2]] as const) k.box(x, y1 + H, z, w, 1.3, d, "#c3c4be");
  yield;
  // the quay along the inside of the breakwater, its boat, its crates; the store by the shore
  k.place(141, 0, -35, Math.atan2(-98.4, -18.3), () => {
    // (the frame's +x along the quay to its seaward end, +z out over the water)
    let q = -Infinity;
    for (let x = -46; x <= 46; x += 11.5) q = Math.max(q, c.sea + 1.2);
    k.lod(0); k.box(0, c.sea - 6.5, -6.5, 97, q + 0.25 - c.sea + 6.5, 13, CONCRETE_DARK);
    for (let i = 0; i < 4; i++) k.solid(-48.5 + 97 * (i + 0.5) / 4, -6.5, 97 / 4 + 0.02, 13, c.sea - 6.5, q + 0.25);
    const y = q + 0.25;
    k.lod(1);
    k.box(0, y, -0.2, 97, 0.2, 0.4, "#c9a227");
    for (let x = -42; x <= 42; x += 12) { k.cyl(x, y, -1, 0.18, 0.5, "#3a3d40", { seg: 7 }); k.box(x + 5, c.sea - 0.6, 0.13, 0.8, 1.8, 0.26, "#26282b"); }
    for (const x of [-30, 0, 30]) lamp(k, life, x, -10.5, 6, y, "#8a9094");
    for (const [x, z, w, h, d, col] of [[20, -9, 2.4, 1.2, 1.6, "#8a6844"], [22.6, -9.4, 1.6, 0.9, 1.6, "#a07a4e"], [-16, -9, 6, 2.5, 2.4, "#2f6f8f"]] as const) { k.box(x, y, z, w, h, d, col); k.solid(x, z, w, d, y, y + h); }
    k.place(8, c.sea, 3.4, 0, () => launch(k, 19, "cabin", 9)); k.place(-26, c.sea, 2.6, Math.PI, () => launch(k, 12, "cabin", 14));
    hang(k, life, "stroll", 0, -5, 0, 3, 4, y);
  });
  for (const [i, [x, z]] of ([[34.8, 41], [-0.5, 62], [14.5, 6.4], [-20.5, 3], [-41, 27.5], [57.4, 12], [43, 60], [-34, 60], [128, 78]] as const).entries()) tree(k, x, z, 300 + i, i % 2 ? "tamarisk" : "shade", g(x, z));
  for (const [x, z] of [[-9.8, 14], [11, -3.7]] as const) lamp(k, life, x, z, 5.5, g(x, z), "#8a9094");
}

export const FAILAKA_BUILDERS: Record<string, (k: Kit, c: SiteCtx) => void | Steps> = { ferryFailaka: harbour, failakaVillage: village, ikaros, dilmun, tellSaad };
