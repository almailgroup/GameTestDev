/**
 * Failaka Island, on the island's real plan (the satellite picture for where each thing stands,
 * OpenStreetMap for the outlines, the digs' reports for the ruins' sizes; docs/heritage.md says what's
 * what and what's a guess):
 *
 * - the harbour: the pier with its covered walk, the terminal, the quay by the breakwater;
 * - the Heritage Village: a walled ground with its car park and gate, mud-plastered courtyard houses,
 *   the lake, the camels' paddock and the animals' pens;
 * - Ikaros: the Hellenistic fort's walls and rooms as they were dug, Temple A and B inside them;
 * - the Bronze Age (Dilmun) palace and temples, and the house at Tell Sa'ad.
 *
 * Each draws in its site's own frame, real metres, 0 its ground's own level.
 */
import { rng, type Kit } from "../kit/Kit";
import { launch } from "./boats";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { flat, hang, lamp, palm, tree } from "./siteBuildersExtra";
import { band, blend, linear, raise, sheet, solidPlan, track } from "./siteShapes";

type Steps = Generator<void, void, unknown>;
const TAU = Math.PI * 2, HALF = Math.PI / 2;
/** mud plaster in its shades, lime plaster, palm and mangrove timber, dressed stone */
const MUD = ["#cdab7d", "#c6a172", "#d3b488", "#bf9a6b"] as const, MUD_DARK = "#a5825a", LIME = "#e2d5bc", TIMBER = "#6b4c33", TIMBER_DARK = "#4a3424", FROND = "#a08b58", STONE = ["#c0ac85", "#b5a07a", "#cbb791", "#ab9670"] as const;
const CONCRETE = "#bdb9ae", CONCRETE_DARK = "#9d998e", WHITE = "#efede6", DARK = "#2b2826";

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

/** a wall with openings along the frame's x, `L` long, its middle at 0, facing +z; solid but for the open ones */
function pierced(k: Kit, L: number, h: number, t: number, col: string, holes: readonly Hole[], worn = 0): void {
  let x = -L / 2;
  // (faces only, a hair over one another: whole boxes side by side show their ends as bright lines)
  const jamb = (u: number, side: number, y0: number, y1: number) => { k.lod(0); k.quad([u, y0, side * t / 2], [u, y0, -side * t / 2], [u, y1, -side * t / 2], [u, y1, side * t / 2], col); };
  jamb(-L / 2, -1, 0, h); jamb(L / 2, 1, 0, h);
  k.lod(0); k.quad([-L / 2, h, t / 2], [L / 2, h, t / 2], [L / 2, h, -t / 2], [-L / 2, h, -t / 2], col);
  const part = (a: number, b: number, y0: number, y1: number, hard = true) => { if (b - a < 0.02 || y1 - y0 < 0.02) return; k.lod(0); const o = 0.012; k.quad([a - o, y0, t / 2], [b + o, y0, t / 2], [b + o, y1, t / 2], [a - o, y1, t / 2], col); k.quad([b + o, y0, -t / 2], [a - o, y0, -t / 2], [a - o, y1, -t / 2], [b + o, y1, -t / 2], col); if (hard) k.solid((a + b) / 2, 0, b - a, t, y0, y1); };
  for (const o of [...holes].sort((a, b) => a.a - b.a)) {
    const a = o.a - o.w / 2, b = o.a + o.w / 2;
    part(x, a, 0, h); part(a, b, 0, o.y0); part(a, b, o.y1, h);
    x = b;
    jamb(a, 1, o.y0, o.y1); jamb(b, -1, o.y0, o.y1);
    if (o.y0 > 0) k.quad([a, o.y0, t / 2], [b, o.y0, t / 2], [b, o.y0, -t / 2], [a, o.y0, -t / 2], col);
    k.quad([a, o.y1, -t / 2], [b, o.y1, -t / 2], [b, o.y1, t / 2], [a, o.y1, t / 2], col);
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
  if (!worn) return;
  // (the plaster worn: splashed dark along its foot, patched here and there)
  const q = rng(worn), z = t / 2 + 0.02, doors = holes.filter(o => o.y0 < 0.4).sort((a, b) => a.a - b.a);
  let from = -L / 2;
  k.lod(1);
  for (const e of [...doors.map(o => [o.a - o.w / 2, o.a + o.w / 2] as const), [L / 2, L / 2] as const]) { for (let u = from; u < e[0] - 0.05;) { const v = Math.min(e[0], u + 1.2 + q() * 2.2), y = 0.22 + q() * 0.4, y1 = 0.22 + q() * 0.4; k.quad([u, 0, z], [v, 0, z], [v, y1, z], [u, y, z], MUD_DARK); u = v; } from = e[1]; }
  k.lod(2);
  const put: [number, number, number][] = [];
  for (let i = 0; i < L / 3.4; i++) {
    const R = 0.3 + q() * 0.6, u = (q() - 0.5) * (L - 2.4), y = 0.75 + R + q() * Math.max(0, h - 2.2 - R), p: [number, number, number][] = [];
    if (put.some(o => Math.hypot(o[0] - u, o[1] - y) < o[2] + R) || holes.some(o => Math.abs(u - o.a) < o.w / 2 + R + 0.2)) continue;
    put.push([u, y, R]);
    for (let j = 0; j < 7; j++) { const a = j / 7 * TAU, e = R * (0.6 + q() * 0.4); p.push([u + Math.cos(a) * e, y + Math.sin(a) * e * 0.7, z]); }
    for (let j = 1; j < 6; j++) k.tri(p[0]!, p[j]!, p[j + 1]!, i % 2 ? "#c4a372" : "#ccae80");
  }
}
const window = (a: number, w = 0.8, y0 = 1.7, y1 = 2.5): Hole => ({ a, w, y0, y1, fill: "grille" });
/** `n` windows spread along `L`, clear of the openings already there */
const windows = (L: number, n: number, keep: readonly Hole[], y0 = 1.8, y1 = 2.5): Hole[] => Array.from({ length: n }, (_, i) => window(-L / 2 + L * (i + 0.5) / n, 0.7, y0, y1)).filter(o => !keep.some(q => Math.abs(q.a - o.a) < (q.w + o.w) / 2 + 0.5));

/** a wind tower on a roof: a square shaft, its head open in tall slots on every side to catch the breeze from any, timbers through it */
function windTower(k: Kit, s: number, h: number, col: string): void {
  k.lod(0);
  k.box(0, 0, 0, s, h * 0.42, s, col); k.solid(0, 0, s, s, 0, h);
  const y0 = h * 0.42, y1 = h * 0.86, e = s / 2 - 0.2;
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(a * e, y0, b * e, 0.4, y1 - y0, 0.4, col);
  k.box(0, y0, 0, s - 0.9, y1 - y0, s - 0.9, "#6f5538");
  for (let i = 0; i < 4; i++) k.place(0, 0, 0, i * HALF, () => { for (const x of [-s / 6, s / 6]) k.box(x, y0, e + 0.05, 0.16, y1 - y0, 0.3, col); });
  k.box(0, y1, 0, s, h - y1, s, col); k.box(0, h, 0, s + 0.24, 0.18, s + 0.24, LIME); k.box(0, y0 - 0.16, 0, s + 0.2, 0.16, s + 0.2, LIME);
  k.lod(2);
  for (const y of [h * 0.3, h * 0.64]) for (const x of [-s * 0.3, 0, s * 0.3]) { k.box(x, y, 0, 0.1, 0.1, s + 0.9, TIMBER); k.box(0, y + 0.14, x, s + 0.9, 0.1, 0.1, TIMBER); }
}

/**
 * A courtyard house, `w` across its front (+z) and `d` deep, its rooms `r` deep all round an open court:
 * thick mud-plastered walls under a parapet, the roof's poles and wooden spouts sticking out through
 * them, a timber door in the front onto a passage to the court, small high windows outside and larger
 * low ones on the court, a shaded porch on posts along the court's back. You can walk in, and into its rooms.
 */
function courtHouse(k: Kit, c: SiteCtx, w: number, d: number, r: number, seed: number, o: { h?: number; tower?: boolean; door?: number; rugs?: string } = {}): void {
  const q = rng(seed), h = o.h ?? 3.7, t = 0.45, col = MUD[seed % MUD.length]!, inner = MUD[(seed + 2) % MUD.length]!, cw = w - 2 * r, cd = d - 2 * r, gx = o.door ?? 0, up = 0.62;
  k.lod(0);
  // the floor: a low plinth the house stands on, a step at the door
  k.box(0, -1.2, 0, w + 0.3, 1.32, d + 0.3, MUD_DARK); k.solid(0, 0, w + 0.3, d + 0.3, -1.2, 0.12);
  k.box(gx, -0.5, d / 2 + 0.55, 2.4, 0.52, 0.9, STONE[0]); k.solid(gx, d / 2 + 0.55, 2.4, 0.9, -0.5, 0.02);
  k.quad([-cw / 2, 0.15, cd / 2], [cw / 2, 0.15, cd / 2], [cw / 2, 0.15, -cd / 2], [-cw / 2, 0.15, -cd / 2], "#d8c29a");
  const at = (x: number, z: number, yaw: number, fn: () => void) => k.place(x, 0.12, z, yaw, fn);
  const gate: Hole = { a: gx, w: 1.7, y0: 0, y1: 2.5 }, niche = (a: number): Hole => ({ a, w: 0.9, y0: 0.7, y1: 2.2, fill: "shut" });
  // outside: the front with its door, the plain sides and back
  at(0, d / 2 - t / 2, 0, () => pierced(k, w, h + up, t, col, [gate, ...windows(w, Math.max(2, Math.round(w / 5)), [gate])], seed * 3 + 1));
  at(0, -d / 2 + t / 2, Math.PI, () => pierced(k, w, h + up, t, col, windows(w, Math.max(2, Math.round(w / 6)), []), seed * 3 + 2));
  for (const s of [1, -1]) at(s * (w / 2 - t / 2), 0, s * HALF, () => pierced(k, d - 2 * t, h + up, t, col, windows(d, Math.max(1, Math.round(d / 6)), []), seed * 3 + 5 + s));
  // round the court: the front range's wall with the passage through, the sides' with their rooms' doors, the back open in a porch
  at(0, cd / 2 + 0.2, Math.PI, () => pierced(k, cw, h, 0.4, inner, [{ ...gate, a: -gx }, ...[-cw * 0.36, cw * 0.36].filter(a => Math.abs(a + gx) > 2).map(niche)]));
  for (const s of [1, -1]) at(s * (cw / 2 + 0.2), 0, -s * HALF, () => pierced(k, cd + 0.8, h, 0.4, inner, [{ a: 0, w: 1.2, y0: 0, y1: 2.2 }, ...(cd > 7 ? [niche(-cd * 0.33), niche(cd * 0.33)] : [])]));
  // (the front range's rooms shut off from the passage)
  for (const s of [-1, 1]) { const x = gx + s * 1.7; if (Math.abs(x) < cw / 2 - 1) at(x, d / 2 - r / 2 - 0.1, HALF, () => pierced(k, r - 0.9, h, 0.3, inner, [{ a: s * 0.2, w: 1.1, y0: 0, y1: 2.1, fill: "door" }])); }
  // the roofs over the ranges, and the parapet's coping
  k.lod(0);
  const roof = (x0: number, x1: number, z0: number, z1: number) => { k.box((x0 + x1) / 2, h - 0.18, (z0 + z1) / 2, x1 - x0, 0.3, z1 - z0, "#c9b48e"); k.solid((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, h - 0.18, h + 0.12); };
  roof(-w / 2 + t, w / 2 - t, cd / 2 - 0.1, d / 2 - t); roof(-w / 2 + t, w / 2 - t, -d / 2 + t, -cd / 2 + 0.1);
  roof(-w / 2 + t, -cw / 2 + 0.1, -cd / 2 + 0.1, cd / 2 - 0.1); roof(cw / 2 - 0.1, w / 2 - t, -cd / 2 + 0.1, cd / 2 - 0.1);
  const top = h + up + 0.12;
  for (const s of [-1, 1]) { k.box(0, top, s * (d / 2 - t / 2), w + 0.08, 0.1, t + 0.1, LIME); k.box(s * (w / 2 - t / 2), top, 0, t + 0.1, 0.1, d - 2 * t, LIME); }
  // the porch: posts, a beam, the poles over it; mats and cushions under it
  const posts = Math.max(2, Math.round(cw / 3));
  k.lod(1);
  for (let i = 0; i <= posts; i++) { const x = -cw / 2 + 0.15 + (cw - 0.3) * i / posts; k.box(x, 0.15, -cd / 2 - 0.1, 0.22, h - 0.55, 0.22, TIMBER); k.box(x, h - 0.6, -cd / 2 - 0.1, 0.8, 0.18, 0.2, TIMBER); k.solid(x, -cd / 2 - 0.1, 0.22, 0.22, 0.1, h); }
  k.box(0, h - 0.42, -cd / 2 - 0.1, cw, 0.24, 0.24, TIMBER_DARK);
  k.lod(2);
  for (let x = -cw / 2 + 0.5; x < cw / 2; x += 0.85) k.box(x, h - 0.32, -cd / 2 - r / 2 + 0.1, 0.13, 0.13, r - 0.3, TIMBER);
  k.box(0, 0.13, -cd / 2 - r * 0.55, Math.min(cw * 0.7, 9), 0.03, 2.2, o.rugs ?? "#8c3b33");
  for (let i = 0; i < 4; i++) k.box((i - 1.5) * Math.min(cw * 0.17, 2.2), 0.15, -d / 2 + t + 0.45, 1.5, 0.42, 0.55, i % 2 ? "#a8543f" : "#2f4d57");
  hang(k, c.life, "sit", 0, -cd / 2 - r * 0.5, 0, 3, 1.2, 0.12);
  // the poles' ends along the front and back, the spouts
  k.lod(1);
  for (let x = -w / 2 + 0.7; x < w / 2 - 0.4; x += 1.05) for (const s of [-1, 1]) k.box(x + (q() - 0.5) * 0.12, h - 0.35, s * (d / 2 + 0.16), 0.13, 0.13, 0.42, TIMBER);
  for (const s of [-1, 1]) for (const x of [-w * 0.3, w * 0.28]) k.box(x, h + 0.16, s * (d / 2 + 0.35), 0.18, 0.12, 0.85, TIMBER_DARK);
  // a lantern by the door and one in the court
  k.box(gx + 1.35, 2.35, d / 2 + 0.14, 0.2, 0.34, 0.2, "#ffdf9e", { night: 1 }); k.lampLight(c.life.lamps, gx + 1.35, 2.4, d / 2 + 0.5);
  k.box(cw / 2 - 0.12, 2.35, 0, 0.18, 0.3, 0.18, "#ffdf9e", { night: 1 }); k.lampLight(c.life.lamps, cw / 2 - 0.6, 2.4, 0);
  // by the door: a mud bench built on the wall, water jars
  const bx = gx - 3.4;
  k.lod(1);
  k.box(bx, -0.4, d / 2 + 0.42, 2.6, 0.92, 0.6, col); k.solid(bx, d / 2 + 0.42, 2.6, 0.6, -0.4, 0.52);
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
      k.box(0, lo, 0, L / n, g + h - lo, 0.36, MUD[i % 3]!); k.solid(0, 0, L / n, 0.36, lo, g + h);
      k.box(0, g + h, 0, L / n, 0.12, 0.5, LIME);
      k.lod(1);
      k.box(-L / n / 2, lo, 0, 0.6, g + h + 0.3 - lo, 0.56, MUD_DARK);
    });
  }
}

// ---- the Heritage Village ------------------------------------------------------------------------------

/** the lake and the camels' paddock: their inner corners, (u, v) of the village's own frame */
export const LAKE: readonly P2[] = [[23.5, -76], [96, -76], [97, 185], [25, 185]];
export const PADDOCK: readonly P2[] = [[-74, -82], [-7, -84], [-7, 59], [-75, 61]];
/** the animals' pens by the kitchens */
export const PENS: readonly (readonly [number, number, number, number])[] = [[-33, 98, 20, 17], [-10, 98, 20, 17]];
/** the village's houses: (u, v), yaw, width, depth, rooms' depth */
export const HOUSES: readonly (readonly [number, number, number, number, number, number])[] = [
  [-9.5, -178, 0, 35, 13.6, 4], [-8.8, -126, Math.PI, 36, 16, 4.4], [42, -144.5, -HALF, 20.4, 28.6, 4.8], [-37.7, -174, 0, 12, 11, 3.4],
];
/** the gate from the car park */
const GATE: P2 = [-69, -126];

function* village(k: Kit, c: SiteCtx): Steps {
  const g = c.ground, life = c.life;
  // the wall round the whole ground: to the car park's two sides, its gate between them, and on round
  const W: P2[] = [[-69, -121], [-69, -98.5], [-116, -98.5], [-115.6, 195], [112.6, 198], [118, -197], [-114.8, -197], [-116, -153.5], [-69, -153.5], [-69, -131]];
  for (let i = 0; i + 1 < W.length; i++) { yardWall(k, c, W[i]!, W[i + 1]!, 2.3, 11); yield; }
  // the gate: two round-shouldered towers, a high arch between, the name over it, its great doors standing open
  k.place(GATE[0], g(...GATE), GATE[1], -HALF, () => {
    const col = MUD[0], h = 6.4;
    k.lod(0);
    for (const s of [-1, 1]) {
      k.box(s * 4.0, -0.5, 0, 2.6, h + 0.5, 2.6, col); k.solid(s * 4.0, 0, 2.6, 2.6, -0.5, h);
      k.box(s * 4.0, h, 0, 2.9, 0.22, 2.9, LIME);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) k.box(s * 4.0 + a * 0.95, h + 0.22, b * 0.95, 0.7, 0.6, 0.7, col);
      k.box(s * 4.0, 3.4, 1.32, 0.5, 1.3, 0.06, "#7a5c3c");
      k.place(s * 2.55, 0, -1.0, s * 1.15, () => { k.box(0, 0, 0, 0.12, 3.6, 2.4, TIMBER); k.solid(0, 0, 0.12, 2.4, 0, 3.6); k.lod(2); for (let y = 0.4; y < 3.4; y += 0.6) k.box(-s * 0.08, y, 0, 0.05, 0.12, 2.3, TIMBER_DARK); k.lod(0); });
    }
    // (the arch: its spandrels in steps, the wall over it)
    const R = 2.7, y0 = 2.4;
    for (let i = 0; i < 10; i++) { const a = Math.PI * i / 10, b = Math.PI * (i + 1) / 10, p = [Math.cos(a) * R, y0 + Math.sin(a) * R] as const, q = [Math.cos(b) * R, y0 + Math.sin(b) * R] as const; for (const z of [0.7, -0.7]) { const f: [number, number, number][] = [[p[0], p[1], z], [p[0], 5.5, z], [q[0], 5.5, z], [q[0], q[1], z]]; if (z > 0) k.quad(f[0]!, f[1]!, f[2]!, f[3]!, col); else k.quad(f[3]!, f[2]!, f[1]!, f[0]!, col); } k.quad([p[0], p[1], 0.7], [q[0], q[1], 0.7], [q[0], q[1], -0.7], [p[0], p[1], -0.7], MUD_DARK, { both: true }); }
    k.box(0, 5.5, 0, 5.4, 0.7, 1.4, col); k.box(0, 6.2, 0, 5.4, 0.14, 1.6, LIME);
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
    k.lod(0); k.box(0, -0.5, 0, 6, 3.5, 5, MUD[2]); k.solid(0, 0, 6, 5, -0.5, 3); k.box(0, 3, 0, 6.4, 0.18, 5.4, LIME);
    k.lod(1); k.box(3.02, 0.05, 0.8, 0.06, 2.1, 0.95, TIMBER); k.box(3.02, 1.1, -1.1, 0.06, 1.0, 1.4, "#33444c", { gloss: 0.7, night: 0.6 }); for (let z = -2.1; z < 2.4; z += 0.85) for (const s of [-1, 1]) k.box(s * 3.15, 2.6, z, 0.4, 0.12, 0.12, TIMBER);
  });
  for (const z of [-134.5, -117]) k.place(-88.5, g(-88.5, z), z, 0, () => frondShade(k, c, 8.5, 6.4, 5 + z, false));
  lamp(k, life, -72.3, -112, 4.2, g(-72.3, -112), TIMBER_DARK); lamp(k, life, -72.3, -139, 4.2, g(-72.3, -139), TIMBER_DARK);
  yield;
  // the houses on their real outlines
  for (const [i, [x, z, yaw, w, d, r]] of HOUSES.entries()) {
    const y = ground(c, x, z, w, d, yaw) - 0.04;
    k.place(x, y, z, yaw, () => courtHouse(k, c, w, d, r, 31 + i * 5, { tower: i === 0 || i === 3, door: [4, -5, 0, 0][i], rugs: ["#8c3b33", "#2f5a5f", "#7a2f36", "#8a6a2f"][i] }));
    yield;
  }
  // the lane between them: trodden earth, the well, the traders' shades, the potter's oven, a boat hauled up under repair
  for (const l of [[[-64, -126], [-48, -146], [-30, -152], [4, -152], [22, -146]], [[4, -152], [14, -166], [18, -190]], [[-30, -152], [-34, -112], [-22, -92], [8, -90], [14, -80], [12, 60], [10, 120]]] as P2[][]) track(k, c, l, 5, "#d2b98d", "#cdb486", 0.04);
  k.place(-24, g(-24, -160), -160, 0, () => {
    k.lod(0);
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; k.box(Math.sin(a) * 1.35, -0.2, Math.cos(a) * 1.35, 0.86, 1.05, 0.4, STONE[i % 4]!, { yaw: a }); }
    k.cyl(0, 0.1, 0, 1.2, 0.05, "#26343a", { seg: 10 }); k.solid(0, 0, 2.6, 2.6, -0.2, 0.85);
    k.lod(1);
    for (const s of [-1, 1]) k.beam(s * 1.5, 0, 0, s * 1.1, 2.7, 0, 0.16, TIMBER);
    k.beam(-1.35, 2.65, 0, 1.35, 2.65, 0, 0.14, TIMBER); k.cyl(-0.12, 2.5, 0, 0.28, 0.24, TIMBER_DARK, { seg: 8, axis: "x" }); k.box(0.02, 1.0, 0, 0.03, 1.5, 0.03, "#c9b78a"); k.cyl(0, 0.85, 0, 0.17, 0.3, "#7a5a3a", { seg: 7 });
    hang(k, life, "stroll", 2.6, 1.5, 0, 4, 4);
  });
  for (const [i, [x, z]] of ([[-12, -162], [-2, -162.5], [8, -162], [-20, -142.5], [-11, -142]] as const).entries()) k.place(x, g(x, z), z, i < 3 ? 0 : Math.PI, () => frondShade(k, c, 5.4, 3.6, 50 + i, true));
  k.place(16, g(16, -128), -128, 0.3, () => { k.lod(1); k.cyl(0, -0.1, 0, 1.0, 1.1, MUD_DARK, { seg: 9, top: 0.55 }); k.cyl(0, 1.0, 0, 0.42, 0.03, "#2a1a12", { seg: 8 }); k.solid(0, 0, 1.6, 1.6, 0, 1); for (let i = 0; i < 6; i++) k.cyl(1.6 + (i % 3) * 0.5, 0, -0.5 + Math.floor(i / 3) * 0.6, 0.14, 0.42, ["#b5673f", "#c07a4c", "#a5583a"][i % 3]!, { seg: 7, top: 0.09 }); });
  yield;
  // the court with the two thatched parasols by the big house
  sheet(k, [[58, -184], [58, -134], [77, -134], [73, -184]], [], 9, (x, z) => ({ y: g(x, z) + 0.05, col: linear("#cdbd9d") }));
  for (const [x, z, r] of [[64, -175, 5.2], [70, -160, 4.6]] as const) k.place(x, g(x, z), z, 0, () => {
    k.lod(0);
    k.cyl(0, -0.2, 0, 0.16, 3.2, TIMBER, { seg: 6, caps: false }); k.cyl(0, 2.35, 0, r, 1.75, "#ab9560", { seg: 14, top: 0.15, smooth: false }); k.cyl(0, 2.28, 0, r, 0.08, "#8b7748", { seg: 14 });
    k.solid(0, 0, 0.35, 0.35, 0, 3); k.lod(2);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; k.beam(0, 1.7, 0, Math.sin(a) * r * 0.7, 2.7, Math.cos(a) * r * 0.7, 0.08, TIMBER_DARK); if (i % 2) k.box(Math.sin(a) * r * 0.62, 0, Math.cos(a) * r * 0.62, 1.9, 0.44, 0.5, "#8a6844", { yaw: a }); }
    hang(k, life, "sit", 0, r * 0.5, Math.PI, 3, 1.2);
  });
  yield;
  // a hand cart with its sacks, timber stacked for the roofs
  k.place(-46, g(-46, -96), -96, 0.5, () => { k.lod(1); k.box(0, 0.62, 0, 2.2, 0.1, 1.2, "#8a6844"); for (const s of [-1, 1]) { k.box(0, 0.72, s * 0.58, 2.2, 0.3, 0.05, "#7a5c3c"); k.cyl(-0.09, 0.42, s * 0.72 - 0.04, 0.42, 0.08, TIMBER_DARK, { seg: 10, axis: "z" }); k.beam(1.05, 0.66, s * 0.45, 2.3, 0.3, s * 0.4, 0.07, TIMBER); } k.solid(0, 0, 2.4, 1.5, 0, 1); for (let i = 0; i < 4; i++) k.box((i - 1.5) * 0.45, 0.72, 0, 0.38, 0.4 + (i % 2) * 0.12, 0.7, ["#d8c79a", "#b99a60"][i % 2]!); });
  k.place(-52, g(-52, -156), -156, 0.2, () => { k.lod(1); for (let i = 0; i < 9; i++) k.cyl(-2, 0.02 + Math.floor(i / 4) * 0.24, (i % 4) * 0.27 + Math.floor(i / 4) * 0.12, 0.12, 4 - (i % 3) * 0.3, i % 2 ? TIMBER : "#7d5a3c", { seg: 6, axis: "x" }); k.solid(0, 0.45, 4, 1.2, 0, 0.6); });
  yield* lake(k, c);
  yield* yard(k, c);
  // the trees: thick along the west wall and the north, in clumps by the car park and the kitchens; palms by the houses and the lake
  const T: [number, number, "shade" | "tamarisk"][] = [];
  for (let i = 0; i < 12; i++) T.push([-109 + (i % 3) * 3, -88 + i * 11.5, i % 3 ? "shade" : "tamarisk"]);
  for (let i = 0; i < 9; i++) T.push([-66 + i * 20, -190 + (i % 2) * 3, i % 2 ? "tamarisk" : "shade"]);
  for (const [x, z] of [[-60, -140], [-58, -112], [-62, -150], [-48, -108], [106, -158], [109, -118], [107, -98], [111, -60], [112, 0], [111, 80], [-108, 120], [-90, 112], [-86, 126], [-30, 151], [13, 160], [16, 170], [20, 192], [66, 193], [102, 190], [-110, 160]] as const) T.push([x, z, x > 104 ? "tamarisk" : "shade"]);
  for (const [i, [x, z, kind]] of T.entries()) { tree(k, x, z, 900 + i, kind, g(x, z)); if (i % 8 === 7) yield; }
  yield;
  for (const [i, [x, z]] of ([[-62, -119], [-62, -133], [-46, -160], [-22, -112], [24, -168], [24, -122], [20, -104], [34, -92], [58, -92], [82, -92], [18, -50], [17, -20], [18, 12], [17, 42], [18, 76], [17, 108], [103, 40], [103, 110]] as const).entries()) palm(k, x, z, 6 + (i * 37 % 10) * 0.28, 700 + i, g(x, z));
  for (const [x, z] of [[-44, -140], [-14, -154], [18, -152], [-34, -100], [13, -70], [12, -10], [11, 60], [-50, 90], [-70, 160], [6, 150]] as const) lamp(k, life, x, z, 4, g(x, z), TIMBER_DARK);
  for (const [x, z, r] of [[-40, -148, 8], [0, -152, 8], [14, 20, 6], [-58, 176, 5]] as const) hang(k, life, "stroll", x, z, 0, 4, r, g(x, z));
}

/** the lake in its banks: a stone-edged bank all round, the water, a landing stage with its paddle boats, benches in the shade along the near bank */
function* lake(k: Kit, c: SiteCtx): Steps {
  const g = c.ground, [a, b, d, e] = LAKE as [P2, P2, P2, P2], ring: P2[] = [a, b, d, e];
  let hi = -Infinity;
  for (let i = 0; i <= 12; i++) for (const x of [24, 60, 96]) hi = Math.max(hi, g(x, -76 + 261 * i / 12));
  const water = hi + 0.12, crest = hi + 0.62, deep = linear("#6f9a92"), edge = linear("#a9ab88"), bank = linear("#c0a67c"), stone = linear("#b3a58a");
  k.lod(0);
  sheet(k, ring, [], 24, (x, z) => { const m = Math.min(x - 23, 97 - x, z + 77, 186 - z); return { y: water, col: blend(edge, deep, Math.min(1, m / 9)), gloss: 0.9 }; });
  yield;
  // (the banks: the inner face down to the water, the walk along the crest, the outer slope)
  band(k, ring, true, -0.5, 1.0, (_x, _z, t) => ({ y: t ? crest : water - 0.05, col: stone }));
  band(k, ring, true, 1.0, 3.4, (_x, _z, t) => ({ y: crest, col: t ? bank : stone }));
  band(k, ring, true, 3.4, 6.4, (x, z, t) => ({ y: t ? g(x, z) - 0.05 : crest, col: bank }));
  yield;
  const side = (x0: number, z0: number, x1: number, z1: number) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 22), yaw = Math.atan2(-(z1 - z0), x1 - x0);
    for (let i = 0; i < n; i++) k.place(x0 + (x1 - x0) * (i + 0.5) / n, 0, z0 + (z1 - z0) * (i + 0.5) / n, yaw, () => {
      const l = L / n + 0.1;
      k.solid(0, 2.2, l, 2.4, hi - 1.5, crest); k.solid(0, 4.0, l, 1.2, hi - 1.5, crest - 0.2); k.solid(0, 5.1, l, 1.1, hi - 1.5, crest - 0.42);
      k.solid(0, 0.4, l, 1.4, hi - 1.5, crest - 0.25);
    });
  };
  // (each side's solids lie to its outer hand: the ring runs clockwise seen from above, so walk it the other way)
  side(b[0], b[1], a[0], a[1]); side(d[0], d[1], b[0], b[1]); side(e[0], e[1], d[0], d[1]); side(a[0], a[1], e[0], e[1]);
  yield;
  // the landing stage from the near (west) bank, three paddle boats at it
  k.place(24, 0, 20, 0, () => {
    k.lod(0); k.box(5.5, water + 0.32, 0, 13, 0.14, 2.6, "#a58a62"); k.solid(5.5, 0, 13, 2.6, water - 1, water + 0.46);
    k.lod(1); for (const x of [0.5, 4, 7.5, 11]) for (const s of [-1, 1]) { k.cyl(x, water - 0.6, s * 1.2, 0.09, 1.9, TIMBER, { seg: 5 }); }
    for (const s of [-1, 1]) k.box(5.8, water + 1.2, s * 1.2, 11.2, 0.07, 0.07, TIMBER);
    for (const [x, z, col] of [[4, 3.2, "#c8453a"], [8.4, 3.3, "#e0a33a"], [5.5, -3.2, "#2f7fb8"]] as const) k.place(x, water, z, 0.05, () => { k.lod(1); for (const s of [-0.55, 0.55]) k.box(0, -0.12, s, 2.9, 0.42, 0.5, WHITE); k.box(-0.1, 0.24, 0, 1.9, 0.12, 1.4, col); k.box(-0.8, 0.36, 0, 0.14, 0.5, 1.3, col); k.lod(2); for (const [px, pz] of [[-0.9, -0.6], [-0.9, 0.6], [0.7, -0.6], [0.7, 0.6]] as const) k.cyl(px, 0.3, pz, 0.025, 1.35, "#d8dadb", { seg: 4, caps: false }); k.box(-0.1, 1.65, 0, 2.0, 0.05, 1.5, col); });
    hang(k, c.life, "wait", 10.5, 0, HALF, 2, 1, water + 0.46);
  });
  for (const z of [-40, 52, 104]) k.place(21.4, crest, z, 0, () => { k.lod(1); k.box(0, 0.36, 0, 0.45, 0.07, 1.9, "#8a6844"); for (const s of [-0.7, 0.7]) k.box(0, 0, s, 0.4, 0.38, 0.12, STONE[1]); k.solid(0, 0, 0.45, 1.9, 0, 0.42); hang(k, c.life, "sit", 0, 0, HALF, 2, 0.8, 0); });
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
    k.lod(0); k.box(0, -0.6, 0, w, h + 0.6, d, MUD[2]); k.solid(0, 0, w, d, -0.6, h + 0.5);
    k.place(0, h, 0, long ? HALF : 0, () => k.roof(0, 0, 0, B + 0.8, 1.0, L + 0.8, roof, { gable: MUD[2] }));
    k.lod(1);
    for (let i = 0; i < 4; i++) { const p = -L / 2 + L * (i + 0.5) / 4, door = i === 1; k.place(0, 0, 0, long ? 0 : HALF, () => k.box(long ? p : p, door ? 0.05 : 1.2, B / 2 + 0.02, door ? 1.4 : 1.2, door ? 2.2 : 1.0, 0.06, door ? "#6d7a72" : "#33444c", { night: door ? 0 : 0.5, gloss: door ? 0 : 0.6 })); }
  });
  yield;
  // the two long houses: rooms in a row opening on the court between them, its trellis of poles
  for (const s of [-1, 1]) k.place(-74.7 + s * 13.6, ground(c, -74.7 + s * 13.6, 175, 14, 31, 0) - 0.05, 175, -s * HALF, () => {
    const L = 31, D = 13.8, h = 3.6, col = MUD[s > 0 ? 1 : 0];
    k.lod(0); k.box(0, -0.8, 0, L + 0.3, 0.92, D + 0.3, MUD_DARK); k.solid(0, 0, L + 0.3, D + 0.3, -0.8, 0.12);
    const doors: Hole[] = Array.from({ length: 5 }, (_, i) => ({ a: -L / 2 + L * (i + 0.5) / 5, w: 1.2, y0: 0, y1: 2.2, fill: "door" as const }));
    k.place(0, 0.12, D / 2 - 0.22, 0, () => pierced(k, L, h + 0.5, 0.45, col, [...doors, ...doors.map(o => window(o.a + 1.9, 0.9, 1.0, 2.1))]));
    k.place(0, 0.12, -D / 2 + 0.22, Math.PI, () => pierced(k, L, h + 0.5, 0.45, col, windows(L, 6, [])));
    for (const e of [-1, 1]) k.place(e * (L / 2 - 0.22), 0.12, 0, e * HALF, () => pierced(k, D - 0.9, h + 0.5, 0.45, col, windows(D, 2, [])));
    k.lod(0); k.box(0, h, 0, L - 0.9, 0.2, D - 0.9, "#c9b48e"); k.solid(0, 0, L, D, h - 0.1, h + 0.2);
    for (const e of [-1, 1]) { k.box(0, h + 0.62, e * (D / 2 - 0.22), L + 0.1, 0.1, 0.56, LIME); k.box(e * (L / 2 - 0.22), h + 0.62, 0, 0.56, 0.1, D - 0.9, LIME); }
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

function* harbour(k: Kit, c: SiteCtx): Steps {
  const len = c.site.pier ?? 110, g = c.ground, life = c.life;
  let hi = c.sea + 1.35;
  for (let z = 9; z < len + 9; z += 3) for (const x of [-3, 0, 3]) hi = Math.max(hi, g(x, -z) + 0.12);
  const top = c.pierTop = hi, shore = g(0, 0), W = 8.6;
  // the pier: concrete, its walls straight down into the harbour, a kerb and bollards along it, tyres for the boats
  k.lod(0);
  k.box(0, c.sea - 5, -9 - len / 2, W, top - c.sea + 5, len, CONCRETE);
  const n = Math.ceil(len / 24);
  for (let i = 0; i < n; i++) k.solid(0, -9 - len * (i + 0.5) / n, W, len / n + 0.02, c.sea - 5, top);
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
    k.lod(0); k.box(0, c.sea - 5, -6.5, 97, q + 0.25 - c.sea + 5, 13, CONCRETE_DARK);
    for (let i = 0; i < 4; i++) k.solid(-48.5 + 97 * (i + 0.5) / 4, -6.5, 97 / 4 + 0.02, 13, c.sea - 5, q + 0.25);
    const y = q + 0.25;
    k.lod(1);
    k.box(0, y, -0.2, 97, 0.2, 0.4, "#c9a227");
    for (let x = -42; x <= 42; x += 12) { k.cyl(x, y, -1, 0.18, 0.5, "#3a3d40", { seg: 7 }); k.box(x + 5, c.sea - 0.6, 0.13, 0.8, 1.8, 0.26, "#26282b"); }
    for (const x of [-30, 0, 30]) lamp(k, life, x, -10.5, 6, y, "#8a9094");
    for (const [x, z, w, h, d, col] of [[20, -9, 2.4, 1.2, 1.6, "#8a6844"], [22.6, -9.4, 1.6, 0.9, 1.6, "#a07a4e"], [-16, -9, 6, 2.5, 2.4, "#2f6f8f"]] as const) { k.box(x, y, z, w, h, d, col); k.solid(x, z, w, d, y, y + h); }
    k.place(8, c.sea, 3.4, 0, () => launch(k, 19, "cabin", 9)); k.place(-26, c.sea, 2.6, Math.PI, () => launch(k, 12, "cabin", 14));
    hang(k, life, "stroll", 0, -5, 0, 3, 4, y);
  });
  for (const [i, [x, z]] of ([[34.8, 41], [-0.5, 62], [14.5, 5.8], [-20, -4], [-43, 27], [30, -3]] as const).entries()) tree(k, x, z, 300 + i, i % 2 ? "tamarisk" : "shade", g(x, z));
  for (const [x, z] of [[-9.8, 14], [11, -3.7]] as const) lamp(k, life, x, z, 5.5, g(x, z), "#8a9094");
}

// ---- the ruins --------------------------------------------------------------------------------------------

/** a wall as it was dug out: rough stones a yard long along a line, `h` high on the whole, broken off uneven; solid */
function ruinWall(k: Kit, c: SiteCtx, a: P2, b: P2, t: number, h: number, seed: number, far = false): void {
  const q = rng(seed * 977 + 5), L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / (far ? 1.7 : 1.15))), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  let run = 0;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * s, z = a[1] + (b[1] - a[1]) * s, y = c.ground(x, z);
    run += ((q() < 0.12 ? 0.35 : 0.72 + q() * 0.4) - run) * (i ? 0.65 : 1);
    const hh = h * run;
    k.lod(far ? 0 : 1);
    k.box(x, y - 0.25, z, L / n + 0.04 + (q() - 0.5) * 0.1, hh + 0.25, t * (0.92 + q() * 0.16), STONE[Math.floor(q() * 4)]!, { yaw: yaw + (q() - 0.5) * 0.03 });
    if (hh > 0.35 && q() < 0.5) { k.lod(2); k.box(x + (q() - 0.5) * 0.4, y + hh - 0.02, z + (q() - 0.5) * 0.2, 0.35 + q() * 0.4, 0.14 + q() * 0.14, t * (0.5 + q() * 0.3), STONE[Math.floor(q() * 4)]!, { yaw: yaw + (q() - 0.5) * 0.5 }); }
  }
  const m = Math.max(1, Math.ceil(L / 9));
  for (let i = 0; i < m; i++) { const s = (i + 0.5) / m, x = a[0] + (b[0] - a[0]) * s, z = a[1] + (b[1] - a[1]) * s, y = c.ground(x, z); k.solid(x, z, L / m, t, y - 0.3, y + h * 0.85, yaw); }
}
/** a ring of walls */
const ruinRing = (k: Kit, c: SiteCtx, r: readonly P2[], t: number, h: number, seed: number, far = false) => r.forEach((p, i) => ruinWall(k, c, p, r[(i + 1) % r.length]!, t, h, seed + i, far));

/** a notice for visitors: a slanted panel on two legs */
function panel(k: Kit, x: number, z: number, y: number, yaw: number, ar: string, en: string): void {
  k.place(x, y, z, yaw, () => { k.lod(1); for (const s of [-0.75, 0.75]) k.box(s, -0.2, 0, 0.09, 1.5, 0.09, "#6d665a"); k.sign(0, 0.75, 0.06, 1.9, 0.85, { ar, en, style: "plate", bg: "#5a4632", fg: "#f2e6cc" }, { night: 0.2, double: true }); k.solid(0, 0, 1.9, 0.16, 0, 1.6); });
}

/** the fort's walls as the dig shows them, in the fort's frame: the great outer wall and its towers, then the rooms inside */
const FORT_OUTER: readonly (readonly [number, number, number, number])[] = [
  [-31.5, -39.6, -1.8, -38.6], [3.1, -38.6, 27.4, -36.2], [26.8, -29.8, 33.6, -29.4], [33.6, -29.4, 33.9, -20.8], [-31.6, -39.8, -30.4, -3.6], [-30.2, 0.6, -30.3, 33.5], [29.8, -22.6, 30.2, 6.8], [30.8, 6.8, 35.4, 30.6], [36.2, 28.6, 11.0, 30.2], [-31.6, 37.6, -11.2, 37.4], [-0.6, 37.1, 21.6, 36.4], [21.6, 36.4, 22.4, 30.2],
];
const FORT_ROOMS: readonly (readonly [number, number, number, number])[] = [
  [-1.9, -37.6, -2.6, -26.6], [1.8, -37.4, 1.0, -26.0], [-25.9, -36, -25.9, -26.1], [-25.9, -36, -13.7, -36.2], [-13.7, -36.2, -12.3, -19.7], [2.5, -34.8, 18.2, -34.4], [9.1, -34.6, 9.8, -28.6], [16.8, -34.2, 17.4, -26.6], [23.2, -35.4, 23.9, -27.6], [2.1, -26.4, 28.6, -24.7], [15, -21.7, 17.4, -4.9], [19.7, -17.8, 27.1, -18.2], [27.2, -18.7, 27.4, -10.3], [1.8, -11.2, 26.1, -11.6], [1.8, -11.2, 1.8, -4.4], [1.8, -4.4, 25, -4.9], [8, -11.2, 8, -4.6], [22.4, -11.6, 22.4, -5],
  [8.4, 1.6, 16, 1.4], [16.4, -0.6, 15.4, 13], [16, 5.4, 26.4, 5.6], [15.6, 12.9, 26.2, 13.5], [26.6, 5.6, 27.4, 24.6], [-7.6, 28.2, 9.6, 23.2], [11.8, 13.4, 10.4, 27.4], [16.8, 19.6, 26.8, 19.8], [10.9, 25.4, 27.2, 24.8], [19.6, 13.4, 19.8, 24.6],
  [-29.2, 9, -15.4, 8.3], [-15.2, 8.2, -14.8, 25.6], [-28.4, 9.2, -28.2, 25], [-28.2, 25, -14.7, 25], [-22, 8.8, -21.7, 24.8], [-28.4, 16.6, -15, 16.8], [-26.4, 29.8, -10.6, 29.6], [-18.8, 25.4, -18.6, 29.6],
];
/** its towers and gate: middle, across, down */
const FORT_TOWERS: readonly (readonly [number, number, number, number])[] = [[-35.4, -42.6, 7.4, 7], [-36.8, 36.6, 7, 7], [34.6, -33.6, 6.6, 6], [38.6, 33.2, 6.6, 6.4], [-5.4, -43.8, 5.6, 7.6], [6.6, -43.6, 5.8, 7.6], [-34.6, 14.4, 5.6, 6.2]];

function* ikaros(k: Kit, c: SiteCtx): Steps {
  const g = c.ground;
  for (const [i, [a, b, d, e]] of FORT_OUTER.entries()) ruinWall(k, c, [a, b], [d, e], 1.9, 1.35, 11 + i, true);
  yield;
  for (const [i, [x, z, w, d]] of FORT_TOWERS.entries()) ruinRing(k, c, [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]], 1.1, 1.5, 60 + i * 7, true);
  yield;
  for (const [i, [a, b, d, e]] of FORT_ROOMS.entries()) { ruinWall(k, c, [a, b], [d, e], 0.62, 0.62 + (i * 7 % 5) * 0.09, 200 + i); if (i % 12 === 11) yield; }
  yield;
  temple(k, c, -5.6, 9.6, 11.6, 7.8, true); yield;
  temple(k, c, -2.4, 18.9, 7.0, 5.6, false);
  // the altars before their doors; the well in the yard
  const altar = (x: number, z: number, w: number, d: number, h: number) => { const y = g(x, z); k.lod(1); k.box(x, y - 0.2, z, w + 0.5, 0.42, d + 0.5, STONE[1]); k.box(x, y + 0.22, z, w, h, d, STONE[2]); k.box(x, y + 0.22 + h, z, w + 0.14, 0.12, d + 0.14, STONE[0]); k.solid(x, z, w + 0.4, d + 0.4, y - 0.2, y + h + 0.3); };
  altar(5.4, 9.6, 1.3, 2.6, 0.62); altar(4.6, 18.9, 0.9, 1.5, 0.5);
  { const y = g(-8, -12); k.lod(1); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; k.box(-8 + Math.sin(a) * 0.95, y - 0.2, -12 + Math.cos(a) * 0.95, 0.72, 0.62, 0.34, STONE[i % 4]!, { yaw: a }); } k.cyl(-8, y + 0.04, -12, 0.85, 0.03, DARK, { seg: 9 }); k.solid(-8, -12, 1.9, 1.9, y - 0.2, y + 0.42); }
  yield;
  // the way in from the north, between the gate's towers to the temple; the notices; stones lying about
  track(k, c, [[0.6, -62], [0.6, -50], [0.4, -34], [-3.4, -22], [-1, -8], [1.5, 0]], 2.4, "#d6c093", "#cfb888", 0.045);
  panel(k, -4.6, -4.2, g(-4.6, -4.2), 0.25, "معبد إيكاروس", "Temple of Ikaros");
  panel(k, 6.5, -50.6, g(6.5, -50.6), Math.PI, "حصن إيكاروس الهلنستي", "Fort of Ikaros");
  const q = rng(77);
  k.lod(2);
  for (let i = 0; i < 90; i++) { const x = -38 + q() * 76, z = -44 + q() * 84, s = 0.18 + q() * 0.4; if (Math.abs(x + 5) < 9 && Math.abs(z - 10) < 7) continue; k.box(x, g(x, z) - 0.08, z, s, s * 0.7, s * 0.8, STONE[i % 4]!, { yaw: q() * 3 }); }
  for (const [x, z] of [[-9.4, -30], [6.6, -52.4], [5.4, -1.6]] as const) lamp(k, c.life, x, z, 3.2, g(x, z), "#5a5248");
  hang(k, c.life, "browse", 3, 4.6, Math.PI * 0.8, 3, 1.5, g(3, 4.6)); hang(k, c.life, "stroll", -6, -16, 0, 3, 4, g(-6, -16));
}

/**
 * A small temple as it stands dug out, `w` long to its door (+x) and `d` across: two steps of dressed
 * stone, the cella's walls to a man's knee, the threshold; before it the porch between its walls' ends,
 * with its two columns' bases and what's left of the drums on them (`big`: Temple A, its walls and one
 * column standing higher); the statue's plinth at the back.
 */
function temple(k: Kit, c: SiteCtx, x: number, z: number, w: number, d: number, big: boolean): void {
  const y = ground(c, x, z, w, d, 0), q = rng(big ? 5 : 6);
  k.place(x, y, z, 0, () => {
    k.lod(0);
    k.box(0, -0.6, 0, w + 1.1, 0.8, d + 1.1, "#bfae90"); k.solid(0, 0, w + 1.1, d + 1.1, -0.6, 0.2);
    k.box(0, 0.2, 0, w + 0.4, 0.22, d + 0.4, "#cbbb9d"); k.solid(0, 0, w + 0.4, d + 0.4, 0.2, 0.42);
    const y0 = 0.42, t = 0.62, porch = big ? 3.4 : 2.0, div = w / 2 - porch;
    // (the walls in their courses, block by block, broken off)
    const run = (x0: number, z0: number, x1: number, z1: number, h: number) => {
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 1.05)), yaw = Math.atan2(-(z1 - z0), x1 - x0);
      let hh = h;
      for (let i = 0; i < n; i++) { const s = (i + 0.5) / n; hh = Math.max(0.3, Math.min(h * 1.35, hh + (q() - 0.5) * 0.45)); const at: P2 = [x0 + (x1 - x0) * s, z0 + (z1 - z0) * s]; k.lod(0); k.box(at[0], y0, at[1], L / n - 0.02, Math.round(hh / 0.32) * 0.32, t, ["#cdbd9f", "#c3b292", "#d6c8ac"][i % 3]!, { yaw }); }
      k.solid((x0 + x1) / 2, (z0 + z1) / 2, L, t, y0, y0 + h * 0.9, yaw);
    };
    const H = big ? 0.98 : 0.62, zz = d / 2 - t / 2;
    run(-w / 2 + t / 2, -zz, -w / 2 + t / 2, zz, H * 1.15);
    for (const s of [-1, 1]) { run(-w / 2 + t, s * zz, div - t / 2, s * zz, H); run(div + t / 2, s * zz, w / 2, s * zz, H * 0.8); run(div, s * zz, div, s * 0.95, H); }
    k.box(div, y0, 0, t, 0.12, 1.9, "#d9ccb2");
    // the columns between the porch walls' ends
    for (const s of [-1, 1]) {
      const cz = s * d * 0.18, cx = w / 2 - 0.5, r = big ? 0.42 : 0.3;
      k.box(cx, y0, cz, r * 2.9, 0.16, r * 2.9, "#cbbb9d"); k.cyl(cx, y0 + 0.16, cz, r * 1.35, 0.36, "#d6c8ac", { seg: 12, top: r * 1.02 }); k.cyl(cx, y0 + 0.5, cz, r * 1.12, 0.12, "#cbbb9d", { seg: 12 });
      const up = big ? s > 0 ? 1.75 : 0.62 : s > 0 ? 0.5 : 0;
      for (let h = 0, i = 0; h < up - 0.05; i++) { const p = Math.min(0.62, up - h); k.cyl(cx + (i % 2) * 0.015, y0 + 0.62 + h, cz, r * (1 - i * 0.02), p - 0.015, i % 2 ? "#cdbd9f" : "#d3c5a8", { seg: 12 }); h += p; }
      k.solid(cx, cz, r * 2, r * 2, y0, y0 + 0.62 + up);
      k.lod(2); for (let a = 0; a < 12 && up > 0.3; a++) { const f = a / 12 * TAU; k.box(cx + Math.cos(f) * r * 0.985, y0 + 0.62, cz + Math.sin(f) * r * 0.985, 0.03, up - 0.05, 0.03, "#b3a385", { yaw: -f }); } k.lod(0);
    }
    k.box(-w / 2 + 1.5, y0, 0, 1.1, 0.5, 1.7, "#c9b999"); k.solid(-w / 2 + 1.5, 0, 1.1, 1.7, y0, y0 + 0.5);
    // drums and blocks where they fell
    k.lod(1);
    if (big) for (const [a, b, r, s] of [[w / 2 + 2.2, -4.6, 0.4, 0.3], [w / 2 + 1.1, -5.8, 0.38, 1.4], [-2, d / 2 + 1.9, 0.36, 2.2]] as const) k.place(a, -0.02 + r * 0.9, b, s, () => k.cyl(-0.35, 0, 0, r, 0.7, "#cdbd9f", { seg: 12, axis: "x" }));
  });
}

/** the Bronze Age town's great buildings beside the fort, as they lie open: the palace, the temples north and south of it, the older dig under its roof */
function* dilmun(k: Kit, c: SiteCtx): Steps {
  const g = c.ground;
  // the "palace": a square of thick walls, its hall and store rooms
  ruinRing(k, c, [[0.4, 1.4], [10.4, -3.4], [22.4, -1.8], [21.2, 10.4], [3, 12]], 1.5, 0.95, 400, true);
  for (const [i, w] of ([[7, 0.4, 7.4, 10.4], [7.2, 5.6, 21, 4.4], [13.6, -1.6, 14.4, 9.8], [18, 4.8, 18, 9.8], [2.4, 7, 7.2, 6.6]] as const).entries()) ruinWall(k, c, [w[0], w[1]], [w[2], w[3]], 0.9, 0.72, 420 + i);
  yield;
  // the temple north of it: a square within a square, its two round altars, the benches
  ruinRing(k, c, [[-0.9, -20.4], [8.4, -21.5], [11.2, -7.4], [0.7, -6.2]], 1.4, 1.05, 440, true);
  ruinRing(k, c, [[1.7, -18.6], [6.3, -19.1], [7.9, -10.6], [1.8, -9.6]], 0.7, 0.8, 450);
  for (const [x, z] of [[3.6, -15.6], [5.0, -12.2]] as const) { const y = g(x, z); k.lod(1); k.cyl(x, y - 0.1, z, 0.95, 0.55, "#c9b999", { seg: 14 }); k.cyl(x, y + 0.45, z, 0.7, 0.06, "#8f7d62", { seg: 14 }); k.solid(x, z, 1.5, 1.5, y - 0.1, y + 0.5); }
  ruinRing(k, c, [[16.5, -19.4], [16.5, -5.6], [24.6, -6.2], [24.8, -18.6]], 0.8, 0.7, 460);
  ruinWall(k, c, [16.5, -12], [24.7, -12.4], 0.7, 0.6, 470);
  yield;
  // the houses to the south and west
  for (const [i, w] of ([[-10.4, 20.8, 0.8, 16.6], [-17.2, 24, -1.8, 23.1], [-11.2, 20, -8.8, 30.8], [-5, 18.8, -4.4, 26.6], [-14.8, 24.2, -13.6, 31], [-13.6, 31, -4.6, 29.6], [-24.2, 6.8, -14, 7.6], [-14, 7.6, -13.9, 15.6], [-13.9, 15.6, -23.4, 15.5], [-23.4, 15.5, -24.2, 6.8], [-19, 7.4, -18.8, 15.4]] as const).entries()) ruinWall(k, c, [w[0], w[1]], [w[2], w[3]], 0.75, 0.62 + (i % 3) * 0.1, 480 + i);
  yield;
  // the shelter over the older dig: a white roof on steel posts, its low end south, the trench rope round it
  const S: P2[] = [[-22.6, -25.6], [-9.4, -23.2], [-13.9, -3.6], [-25, -4.4]], hs = [4.3, 4.3, 3.5, 3.5], mid = (i: number, t: number) => { const a = S[i]!, b = S[(i + 1) % 4]!; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as P2; };
  const p = S.map((q, i) => [q[0], g(...q) + hs[i]!, q[1]] as [number, number, number]);
  k.lod(0);
  k.quad(p[3]!, p[2]!, p[1]!, p[0]!, "#f2f1ec", { both: true });
  for (let i = 0; i < 4; i++) { const a = p[i]!, b = p[(i + 1) % 4]!; k.beam(...a, ...b, 0.18, "#c5cacc"); }
  for (let i = 0; i < 4; i++) for (const t of i % 2 ? [0, 1 / 3, 2 / 3] : [0]) { const m = mid(i, t), h = hs[i]! + (hs[(i + 1) % 4]! - hs[i]!) * t, y = g(...m); k.lod(1); k.cyl(m[0], y - 0.3, m[1], 0.09, h + 0.25, "#c5cacc", { seg: 6, caps: false }); k.solid(m[0], m[1], 0.2, 0.2, y, y + h); }
  for (const [i, w] of ([[-20.6, -21.6, -12.4, -20.2], [-20.6, -21.6, -22.4, -8], [-22.4, -8, -14.8, -7.2], [-14.8, -7.2, -12.4, -20.2], [-21.4, -15, -13.8, -13.8]] as const).entries()) ruinWall(k, c, [w[0], w[1]], [w[2], w[3]], 0.7, 0.62, 500 + i);
  yield;
  panel(k, 8, 21.5, g(8, 21.5), -0.2, "آثار دلمون · العصر البرونزي", "Dilmun Palace & Temples");
  track(k, c, [[2, 44], [4, 30], [3, 19], [-2.6, 6], [-5, -8], [-4, -26]], 2.2, "#d6c093", "#cfb888", 0.045);
  lamp(k, c.life, 10.5, 21, 3.2, g(10.5, 21), "#5a5248"); lamp(k, c.life, -6, -14, 3.2, g(-6, -14), "#5a5248");
  hang(k, c.life, "browse", 4, 19.4, 0, 3, 1.5, g(4, 19.4));
}

/** a roof sloping up from all four walls to a ridge along x (a point, if it's square), its eaves at `y` */
function hip(k: Kit, w: number, d: number, y: number, h: number, col: string): void {
  const a = w / 2, b = d / 2, r = Math.max(0, a - b);
  k.quad([-a, y, b], [a, y, b], [r, y + h, 0], [-r, y + h, 0], col); k.quad([a, y, -b], [-a, y, -b], [-r, y + h, 0], [r, y + h, 0], col);
  k.tri([a, y, b], [a, y, -b], [r, y + h, 0], col); k.tri([-a, y, -b], [-a, y, b], [-r, y + h, 0], col);
  k.quad([-a, y - 0.02, -b], [a, y - 0.02, -b], [a, y - 0.02, b], [-a, y - 0.02, b], "#cfc2a8");
}

/** Tell Sa'ad, by the harbour: the fenced ground with the old dig's four squares, the brown-roofed rest house over the slope */
function* tellSaad(k: Kit, c: SiteCtx): Steps {
  const g = c.ground, F: P2[] = [[-10.6, -67], [72.8, 23.2], [25.5, 67], [-72.4, -8.6]];
  // the fence round it, open at the car park
  for (let i = 0; i < 4; i++) {
    const a = F[i]!, b = F[(i + 1) % 4]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / 6), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    for (let j = 0; j < n; j++) {
      const s = (j + 0.5) / n, x = a[0] + (b[0] - a[0]) * s, z = a[1] + (b[1] - a[1]) * s, y = g(x, z);
      if (i === 3 && Math.abs(s - 0.607) < 0.06) continue;
      k.lod(1); k.box(x, y - 0.2, z, L / n, 0.5, 0.25, STONE[0], { yaw }); k.box(x, y + 0.3, z, L / n, 1.3, 0.03, "#8b8f8c", { yaw }); k.solid(x, z, L / n, 0.25, y - 0.2, y + 1.6, yaw);
      k.box(x - (b[0] - a[0]) / n / 2, y - 0.2, z - (b[1] - a[1]) / n / 2, 0.1, 1.95, 0.1, "#6f7270", { yaw });
    }
  }
  yield;
  sheet(k, [[-37.6, -44.6], [-39.4, -46.7], [-33.4, -52.6], [-31.4, -50], [-10, -53], [28, -14], [8, -2], [-30, -30]], [], 9, (x, z) => ({ y: g(x, z) + 0.04, col: linear("#a59a86") }));
  // the rest house: rooms under brown pitched roofs, stepped along the slope
  const yaw = -0.58;
  for (const [x, z, w, d, h] of [[-14.5, -5.4, 21, 14.5, 3.4], [4.4, 3, 13.5, 8.6, 3.1], [20, -8.4, 8.4, 6.4, 2.9], [6.2, 12.5, 6.8, 5, 2.8]] as const) k.place(x, ground(c, x, z, w, d, yaw) - 0.05, z, yaw, () => {
    k.lod(0); k.box(0, -0.8, 0, w, h + 0.8, d, "#d9cbb0"); k.solid(0, 0, w, d, -0.8, h + 0.6);
    hip(k, w + 1.5, d + 1.5, h, Math.min(w, d) * 0.2, "#7a4634");
    k.lod(1); const n = Math.max(1, Math.round(w / 4.2));
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const px = -w / 2 + w * (i + 0.5) / n, door = s < 0 && i === 0; k.box(px, door ? 0.05 : 1.0, s * (d / 2 + 0.02), door ? 1.1 : 1.5, door ? 2.1 : 1.1, 0.06, door ? "#5a4030" : "#3b4a50", { gloss: door ? 0 : 0.6, night: door ? 0 : 0.35 }); }
    for (const s of [-1, 1]) for (const v of d > 7 ? [-0.24, 0.24] : [0]) k.box(s * (w / 2 + 0.02), 1.0, v * d, 0.06, 1.1, 1.4, "#3b4a50", { gloss: 0.6, night: 0.35 });
  });
  yield;
  // the old dig: four squares, the walks left standing between them, the footings in each
  k.place(29, g(29, 31), 31, -0.68, () => {
    for (const [i, [x, z]] of ([[-7.4, -7.4], [7.4, -7.4], [7.4, 7.4], [-7.4, 7.4]] as const).entries()) {
      const at = (u: number, v: number): P2 => [x + u, z + v], flatC = { ...c, ground: (u: number, v: number) => { const p = [29 + u * Math.cos(-0.68) + v * Math.sin(-0.68), 31 - u * Math.sin(-0.68) + v * Math.cos(-0.68)] as const; return g(p[0], p[1]) - g(29, 31); } } as SiteCtx;
      ruinRing(k, flatC, [at(-6, -6), at(6, -6), at(6, 6), at(-6, 6)], 0.9, 0.5, 600 + i * 9, true);
      ruinWall(k, flatC, at(-5.4, i % 2 ? 1 : -1.4), at(5.4, i % 2 ? 0.6 : -1), 0.6, 0.42, 640 + i); ruinWall(k, flatC, at(i % 2 ? 1.6 : -1.2, -5.4), at(i % 2 ? 1.2 : -1.6, 0), 0.55, 0.38, 650 + i);
    }
  });
  panel(k, 12, 22, g(12, 22), 0.4, "تل سعد · مستوطنة دلمونية", "Tell Sa'ad · Dilmun settlement");
  lamp(k, c.life, 10, 24, 3.2, g(10, 24), "#5a5248"); lamp(k, c.life, -2, -14, 4, g(-2, -14), "#5a5248");
  hang(k, c.life, "browse", 14, 25, 0.6, 3, 1.5, g(14, 25));
}

export const FAILAKA_BUILDERS: Record<string, (k: Kit, c: SiteCtx) => void | Steps> = { ferryFailaka: harbour, failakaVillage: village, ikaros, dilmun, tellSaad };
