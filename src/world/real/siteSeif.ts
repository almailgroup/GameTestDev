/**
 * Seif Palace on the Gulf Road, on its real ground (the plan off the satellite picture, the look from
 * photographs): the old palace of brown brick with its pointed battlements edged in white, the great hall
 * and its tall portal, the clock tower with the golden dome, the gate under its inscription and the road
 * wing of ten tall arches (1961–63); behind it, on the reclaimed ground, the new palace of pale stone
 * round its courts, the canals and terraces on the old gate's axis, the halls and gardens to the west, the
 * gate pavilion, and the sea wall with its round bastions on the palace harbour (basins.ts: its water);
 * in front, the monument on Seif Square.
 *
 * One frame for all of it: the origin at the clock tower's foot, x along the Gulf Road (to the north-east),
 * z towards the road.
 */
import { type Kit, type Shape } from "../kit/Kit";
import * as props from "../kit/lib/props";
import { inRing, ringFill } from "../kit/lib/malls";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { hang, lamp, palm, tree, upQuad } from "./siteBuildersExtra";
import { SEIF_COURT, SEIF_GROUND, SEIF_ISLAND, SEIF_MID, SEIF_NORTH, SEIF_SHORE, SEIF_WEST } from "./sitesSouth";
import {
  archWall, band, box4, chained, coping, deck, eachEdge, groundJoints, hedgeRow, hip, jet, mass, merlons, ngon, onWall, ringWall, scatter, slab, steps, TAU, turf, turned, type ArchRow, type V3,
} from "./southParts";
import { craft } from "../kit/lib/boats";

type Builder = (k: Kit, c: SiteCtx) => void | Generator<void, void, unknown>;

const BRICK = "#bd9270", BRICK2 = "#a97e5e", EDGE = "#ece4d4", WINE = "#5a3024", STONE = "#e3d8bf", STONE2 = "#d2c4a6", PAVE = "#d3c7b0", PAVE2 = "#c2b49a", LAWN = "#6b9444", LAWN2 = "#5d8a3e", HEDGE = "#466a30", CANAL = "#39b3bd", GOLD = "#d8a53a", TEAL = "#1f7f8a", BED = "#b8466a";

// ---- the old palace's brickwork ---------------------------------------------------------------------------------

/** a panel of patterned brick in a white frame on a wall looking +z, its middle at x, from y up, `w` by `h`: zigzags of darker headers */
function zigzag(k: Kit, x: number, y: number, w: number, h: number): void {
  k.lod(1);
  for (const e of [-1, 1]) slab(k, x + e * (w / 2 - 0.08), y, 0, 0.16, h, 0.08, EDGE);
  slab(k, x, y, 0, w - 0.3, 0.16, 0.08, EDGE); slab(k, x, y + h - 0.16, 0, w - 0.3, 0.16, 0.08, EDGE);
  k.lod(2);
  const n = 8, s = (w - 0.4) / n;
  for (let r = 0; r * 0.62 + 0.9 < h - 0.3; r++) for (let i = 0; i < n; i++) { const a = x - w / 2 + 0.2 + i * s, yy = y + 0.3 + r * 0.62 + (i % 4 < 2 ? i % 4 : 4 - i % 4) * 0.15; k.quad([a, yy, 0.012], [a + s, yy, 0.012], [a + s, yy + 0.17, 0.012], [a, yy + 0.17, 0.012], r % 2 ? "#8f684b" : "#7d5840"); }
  k.lod(0);
}
/** a great pair of timber doors looking +z in a stone frame, `w` by `h` with its fanlight: panels, studs, rings, a lattice lit from behind over them */
function greatDoor(k: Kit, x: number, y: number, z: number, w: number, h: number, wood = "#6b3a24"): void {
  const f = 0.28, dw = w / 2 - f, dh = h * 0.74, D = "#4f2a1a";
  k.lod(0);
  k.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], wood);
  k.lod(1);
  for (const e of [-1, 1]) slab(k, x + e * (w / 2 - f / 2), y, z, f, h, 0.24, EDGE, { grain: "stone" });
  slab(k, x, y + h - f, z, w - 2 * f, f, 0.24, EDGE, { grain: "stone" }); slab(k, x, y + dh, z, w - 2 * f, 0.22, 0.2, EDGE, { grain: "stone" });
  k.quad([x - dw, y + dh + 0.22, z + 0.03], [x + dw, y + dh + 0.22, z + 0.03], [x + dw, y + h - f, z + 0.03], [x - dw, y + h - f, z + 0.03], "#e0b468", { night: 0.95 });
  for (const e of [-1, 1]) {
    for (let r = 0; r < 4; r++) for (let q = 0; q < 2; q++) { const pw = dw / 2 - 0.2, ph = (dh - 0.3) / 4 - 0.16, px = x + e * (0.16 + (q + 0.5) * (dw - 0.1) / 2), py = y + 0.2 + r * (dh - 0.3) / 4; slab(k, px, py, z, pw, ph, 0.07, (r + q) % 2 ? "#7d4529" : "#74402a"); }
    k.ball(x + e * 0.34, y + dh * 0.44, z + 0.12, 0.1, "#c79a3a", { seg: 6, gloss: 0.8 }); slab(k, x + e * 0.06, y, z, 0.1, dh, 0.1, D);
  }
  k.lod(2);
  const n = Math.round(dw * 2 / 0.32); for (let i = 1; i < n; i++) { const u = x - dw + i * 2 * dw / n; k.quad([u - 0.03, y + dh + 0.22, z + 0.06], [u + 0.03, y + dh + 0.22, z + 0.06], [u + 0.03, y + h - f, z + 0.06], [u - 0.03, y + h - f, z + 0.06], D); }
  for (let i = 1; i * 0.32 < h - f - dh - 0.22; i++) { const v = y + dh + 0.22 + i * 0.32; k.quad([x - dw, v - 0.03, z + 0.07], [x + dw, v - 0.03, z + 0.07], [x + dw, v + 0.03, z + 0.07], [x - dw, v + 0.03, z + 0.07], D); }
  k.lod(0);
}
/** a palace wall `L` long looking +z from y0 to y1: its row of windows, its battlements */
function brickWall(k: Kit, L: number, y0: number, y1: number, row: Partial<ArchRow> & { n: number }, o: { crown?: number; band?: boolean; col?: string } = {}): void {
  const col = o.col ?? BRICK;
  archWall(k, 0, L, y0, y1, col, { grain: "brick", w: 1.5, sill: 1.2, spring: 2.9, kind: "pointed", deep: 0.45, back: "#4a3a30", night: 0.45, gloss: 0.5, trim: 0.16, trimCol: EDGE, out: 0.05, seg: 6, glow: 0.12, ...row }); // (`glow`: floodlit from the ground at night)
  if (o.band !== false) { k.lod(1); slab(k, L / 2, y1 - 0.55, 0, L, 0.18, 0.08, BRICK2); k.lod(0); }
  if (o.crown !== 0) merlons(k, L, y1, col, { h: o.crown ?? 1.1, w: 0.95, gap: 0.5, edge: EDGE, house: true, grain: "brick" });
  else coping(k, L, y1, EDGE, 0.22, 0.12, 0.45);
}
/** a block of it on an axis-aligned plan, the same row of windows on each side (`n` for its long side; `skip` a side: 0 west, 1 south, 2 east, 3 north) */
function brickBlock(...a: Parameters<typeof brickBlockSteps>): void { for (const _ of brickBlockSteps(...a)); }
/** the same, a side at a time (for the big ones) */
function* brickBlockSteps(k: Kit, x0: number, z0: number, x1: number, z1: number, y0: number, h: number, bay: number, row: Partial<ArchRow> = {}, o: { crown?: number; skip?: number[]; roof?: string } = {}): Generator<void, void, unknown> {
  const r = box4(x0, z0, x1, z1);
  mass(k, r, y0 - 1.2, y0 + h - 0.1, o.roof ?? "#cdbb9b", 40);
  for (let e = 0; e < 4; e++) {
    if (o.skip?.includes(e)) continue;
    eachEdge(k, r, 0, L => {
      k.lod(0); k.quad([0, y0 - 1.2, 0], [L, y0 - 1.2, 0], [L, y0, 0], [0, y0, 0], BRICK2, { grain: "brick" });
      brickWall(k, L, y0, y0 + h, { ...row, n: Math.max(1, Math.round(L / bay)) }, { crown: o.crown });
    }, i => i === e);
    yield;
  }
}

/** a stretch of blue-green glazed tile on a wall looking +z, from (x0, y0) to (x1, y1) at depth z: small squares, no two quite alike */
function tiles(k: Kit, x0: number, y0: number, x1: number, y1: number, z: number, seed = 1): void {
  k.lod(0);
  k.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], TEAL, { gloss: 0.7, night: 0.25 });
  const nx = Math.max(1, Math.round((x1 - x0) / 0.15)), ny = Math.max(1, Math.round((y1 - y0) / 0.15)), w = (x1 - x0) / nx, h = (y1 - y0) / ny;
  k.lod(2);
  let n = seed;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { n = (n * 1103515245 + 12345) & 0x7fffffff; if ((n >> 8) % 4 > 1) continue; k.quad([x0 + i * w, y0 + j * h, z + 0.004], [x0 + (i + 1) * w, y0 + j * h, z + 0.004], [x0 + (i + 1) * w, y0 + (j + 1) * h, z + 0.004], [x0 + i * w, y0 + (j + 1) * h, z + 0.004], (n >> 8) % 2 ? "#2a94a0" : "#176a78", { gloss: 0.7, night: 0.25 }); }
  for (let i = 0; i <= nx; i++) k.quad([x0 + i * w - 0.007, y0, z + 0.008], [x0 + i * w + 0.007, y0, z + 0.008], [x0 + i * w + 0.007, y1, z + 0.008], [x0 + i * w - 0.007, y1, z + 0.008], "#0f4d58");
  for (let j = 0; j <= ny; j++) k.quad([x0, y0 + j * h - 0.007, z + 0.01], [x1, y0 + j * h - 0.007, z + 0.01], [x1, y0 + j * h + 0.007, z + 0.01], [x0, y0 + j * h + 0.007, z + 0.01], "#0f4d58");
  k.lod(0);
}
/** an eight-pointed star of glazed tile on a wall looking +z */
function star8(k: Kit, x: number, y: number, z: number, r: number): void {
  k.lod(1);
  for (const [t, q, col] of [[0, 1.35, EDGE], [Math.PI / 4, 1.35, EDGE], [0, 1, TEAL], [Math.PI / 4, 1, "#2a94a0"]] as const) { const p = [0, 1, 2, 3].map((i): V3 => { const a = t + i * Math.PI / 2; return [x + Math.cos(a) * r * q, y + Math.sin(a) * r * q, z + (q > 1 ? 0 : 0.012) + (t ? 0.004 : 0)]; }); k.quad(p[0]!, p[1]!, p[2]!, p[3]!, col, { gloss: 0.6 }); }
  k.lod(0);
}

/**
 * The clock tower: a tall square shaft of brown brick, battlements, a narrower neck, the four dials each in
 * a square of blue-green tile (the only tilework on it: docs/heritage.md), green-capped pinnacles, an
 * eight-sided lantern with turquoise stars under a golden dome.
 */
function* clockTower(k: Kit, c: SiteCtx, x: number, z: number, y: number): Generator<void, void, unknown> {
  const W = 6.4, H = 29.5;
  // (the shaft)
  k.place(x, y, z, 0, () => {
    k.lod(0);
    const shaft = box4(-W / 2, -W / 2, W / 2, W / 2);
    ringFill(k, shaft, H, "#cdbb9b", { grain: "stone" });
    k.solid(0, 0, W, W, -1.5, H);
    eachEdge(k, shaft, 0, L => {
      // (floodlit at night)
      k.quad([0, -1.5, 0], [L, -1.5, 0], [L, 20, 0], [0, 20, 0], BRICK, { night: 0.2, grain: "brick" });
      k.quad([0, 20, 0], [L, 20, 0], [L, H, 0], [0, H, 0], BRICK, { night: 0.24, grain: "brick" });
      k.lod(1);
      // (a small balcony window of three arches under the battlements)
      slab(k, L / 2, 23.9, 0, 3.0, 3.0, 0.06, EDGE);
      for (const u of [-0.95, 0, 0.95]) { k.quad([L / 2 + u - 0.36, 24.7, 0.075], [L / 2 + u + 0.36, 24.7, 0.075], [L / 2 + u + 0.36, 26.1, 0.075], [L / 2 + u - 0.36, 26.1, 0.075], "#3a2a22", { night: 0.6 }); k.tri([L / 2 + u - 0.36, 26.1, 0.075], [L / 2 + u + 0.36, 26.1, 0.075], [L / 2 + u, 26.55, 0.075], "#3a2a22", { night: 0.6 }); }
      slab(k, L / 2, 23.5, 0, 3.4, 0.95, 0.62, "#f3eee2"); slab(k, L / 2, 23.2, 0, 2.9, 0.3, 0.4, EDGE);
      k.lod(2);
      for (const u of [-1.05, 0, 1.05]) { k.quad([L / 2 + u - 0.14, 23.98, 0.63], [L / 2 + u, 23.84, 0.63], [L / 2 + u + 0.14, 23.98, 0.63], [L / 2 + u, 24.12, 0.63], "#4a3a30"); }
      // (slit windows up the stair, a drip course under the battlements)
      for (const yy of [5.2, 10.6, 16]) { slab(k, L / 2, yy - 0.12, 0, 0.6, 1.64, 0.05, EDGE); k.quad([L / 2 - 0.18, yy, 0.06], [L / 2 + 0.18, yy, 0.06], [L / 2 + 0.18, yy + 1.4, 0.06], [L / 2 - 0.18, yy + 1.4, 0.06], "#3a2a22", { night: 0.5 }); }
      k.lod(1);
      slab(k, L / 2, H - 1.5, 0, L + 0.1, 0.2, 0.1, BRICK2);
      k.lod(0);
      merlons(k, L, H, BRICK, { house: true, grain: "brick", h: 1.5, w: 0.62, gap: 0.24, edge: EDGE });
    });
  });
  yield;
  k.place(x, y, z, 0, () => {
    // the neck, then the clocks' stage standing out over it between two white courses
    const wn = 3.7, w2 = 4.1, y1 = H + 2.3, h2 = 4.5, y3 = y1 + h2, box = box4(-w2 / 2, -w2 / 2, w2 / 2, w2 / 2);
    ringWall(k, box4(-wn / 2, -wn / 2, wn / 2, wn / 2), H, y1, "#a57c5e", { night: 0.24, grain: "brick" });
    ringFill(k, box, y3, "#cdbb9b", { grain: "stone" }); ringFill(k, box, y1, "#c9bfab", { down: true, night: 0.2 });
    eachEdge(k, box, 0, L => {
      k.quad([0, y1, 0], [L, y1, 0], [L, y3, 0], [0, y3, 0], BRICK, { night: 0.28, grain: "brick" });
      const m = L / 2, cy = y1 + h2 / 2 + 0.05, A = 1.52, B = 1.02;
      for (const [yy, hh] of [[y1 - 0.02, 0.2], [y3 - 0.22, 0.26]] as const) slab(k, m, yy, 0, L + 0.2, hh, 0.1, "#f3eee2");
      // (the square of tile in its white frame, the dial's own pale square set in the middle of it)
      tiles(k, m - A, cy - A, m + A, cy + A, 0.05, 7);
      k.lod(1);
      slab(k, m, cy - A - 0.16, 0, 2 * A + 0.32, 0.16, 0.11, "#f6f2e8"); slab(k, m, cy + A, 0, 2 * A + 0.32, 0.16, 0.11, "#f6f2e8");
      for (const e of [-1, 1]) slab(k, m + e * (A + 0.08), cy - A, 0, 0.16, 2 * A, 0.11, "#f6f2e8");
      k.lod(0);
      slab(k, m, cy - B, 0.05, 2 * B, 2 * B, 0.04, "#d8cba8");
      const dial = Array.from({ length: 20 }, (_, i): V3 => { const a = i / 20 * TAU; return [m + Math.cos(a) * 0.96, cy + Math.sin(a) * 0.96, 0.1]; });
      for (let i = 0; i < 20; i++) k.tri([m, cy, 0.1], dial[i]!, dial[(i + 1) % 20]!, "#f7f3e6", { night: 1 });
      k.lod(1);
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, sx = Math.cos(a), sy = Math.sin(a), n = 0.05; k.tri([m + sx * 0.62, cy + sy * 0.62, 0.112], [m + sx * 0.9 + sy * n, cy + sy * 0.9 - sx * n, 0.112], [m + sx * 0.9 - sy * n, cy + sy * 0.9 + sx * n, 0.112], "#1c2a30"); }
      for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, b = (i + 1) / 20 * TAU; k.quad([m + Math.cos(a) * 0.92, cy + Math.sin(a) * 0.92, 0.115], [m + Math.cos(a) * 1.0, cy + Math.sin(a) * 1.0, 0.115], [m + Math.cos(b) * 1.0, cy + Math.sin(b) * 1.0, 0.115], [m + Math.cos(b) * 0.92, cy + Math.sin(b) * 0.92, 0.115], "#b89a5a", { gloss: 0.5 }); }
      // (ten past ten)
      for (const [a, len, n] of [[Math.PI * 5 / 6 - 0.08, 0.5, 0.06], [Math.PI / 6, 0.78, 0.042]] as const) { const sx = Math.cos(a), sy = Math.sin(a); k.quad([m + sy * n, cy - sx * n, 0.125], [m + sx * len + sy * n * 0.4, cy + sy * len - sx * n * 0.4, 0.125], [m + sx * len - sy * n * 0.4, cy + sy * len + sx * n * 0.4, 0.125], [m - sy * n, cy + sx * n, 0.125], "#14181b"); }
      k.lod(0);
      k.place(0.55, 0, 0, 0, () => merlons(k, L - 1.1, y3, BRICK, { house: true, grain: "brick", h: 0.8, w: 0.36, gap: 0.2, t: 0.25, edge: EDGE }));
    });
    for (const u of [-1, 1]) for (const v of [-1, 1]) { k.box(u * 1.77, y3, v * 1.77, 0.52, 0.72, 0.52, BRICK, { night: 0.2 }); turned(k, u * 1.77, y3 + 0.72, v * 1.77, [[0.34, 0], [0.34, 0.08], [0.24, 0.32], [0.1, 0.52], [0, 0.72]], 8, "#6fa58c", { gloss: 0.4 }); }
    // the lantern: eight sides, a tall window coming to a point in each with a white surround, a turquoise star over it
    const oct = ngon(0, 0, 1.36, 8, Math.PI / 8);
    ringWall(k, oct, y3, y3 + 1.1, BRICK, { night: 0.2, grain: "brick" });
    eachEdge(k, oct, y3 + 1.1, L => { archWall(k, 0, L, 0, 3.0, BRICK, { grain: "brick", n: 1, w: L * 0.5, sill: 0.25, spring: 1.45, kind: "pointed", deep: 0.2, open: true, soft: true, seg: 4, trim: 0.1, trimCol: EDGE, out: 0.04, glow: 0.2 }); slab(k, L / 2, 0, 0, L, 0.14, 0.05, EDGE); star8(k, L / 2, 2.5, 0.01, 0.17); });
    k.cyl(0, y3 + 1.1, 0, 0.5, 2.5, "#5d4636", { seg: 6, caps: false, night: 0.7 });
    turned(k, 0, y3 + 4.1, 0, [[1.4, 0], [1.46, 0.08], [1.46, 0.2], [1.2, 0.26]], 16, "#f3eee2");
    turned(k, 0, y3 + 4.32, 0, [[1.14, 0], [1.3, 0.34], [1.32, 0.68], [1.16, 1.1], [0.84, 1.55], [0.46, 2.0], [0.2, 2.35], [0.09, 2.7]], 18, GOLD, { gloss: 0.9, night: 0.35 });
    k.lod(1);
    for (const [yy, r] of [[3.05, 0.17], [3.36, 0.12], [3.6, 0.09]] as const) k.ball(0, y3 + 4 + yy, 0, r, "#6f9a86", { seg: 6 });
    k.beam(0, y3 + 6.9, 0, 0, y3 + 8.6, 0, 0.05, "#6f9a86");
    k.lod(0);
    for (const s of [-1, 1]) c.life.floods.push(k.toWorld(s * 5, 1, 5).toArray() as V3);
  });
}

/** a plain clipped garden plot: a low hedge round a lawn, another inside it, a flower bed at the middle */
function parterre(k: Kit, c: SiteCtx, x0: number, z0: number, x1: number, z1: number, o: { trees?: number; seed?: number; palms?: boolean; bed?: string } = {}): void {
  const r = box4(x0, z0, x1, z1), y = c.ground((x0 + x1) / 2, (z0 + z1) / 2);
  turf(k, c, r, LAWN, 0.115, 40, "grass");
  const w = x1 - x0, d = z1 - z0;
  for (const [a, b] of [[[x0 + 0.5, z0 + 0.5], [x0 + 0.5, z1 - 0.5]], [[x0 + 0.9, z1 - 0.5], [x1 - 0.9, z1 - 0.5]], [[x1 - 0.5, z1 - 0.5], [x1 - 0.5, z0 + 0.5]], [[x1 - 0.9, z0 + 0.5], [x0 + 0.9, z0 + 0.5]]] as [P2, P2][]) hedgeRow(k, a, b, y, 0.65, 0.8, HEDGE);
  if (w > 9 && d > 9) {
    const m = Math.min(w, d) * 0.26;
    k.lod(1);
    for (const [a, b] of [[[x0 + m, z0 + m], [x0 + m, z1 - m]], [[x0 + m + 0.35, z1 - m], [x1 - m, z1 - m]], [[x1 - m, z1 - m - 0.35], [x1 - m, z0 + m]], [[x1 - m - 0.35, z0 + m], [x0 + m + 0.35, z0 + m]]] as [P2, P2][]) onWall(k, a, b, y, L => k.box(L / 2, 0, 0, L, 0.5, 0.6, "#5b8138", { grain: "leaf" }));
    k.box((x0 + x1) / 2, y - 0.2, (z0 + z1) / 2, Math.max(1.5, w - m * 2 - 3), 0.5, Math.max(1.5, d - m * 2 - 3), o.bed ?? BED, { grain: "grass", sat: true });
    k.lod(0);
  }
  const n = o.trees ?? 0;
  for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU, x = (x0 + x1) / 2 + Math.sin(a) * w * 0.33, z = (z0 + z1) / 2 + Math.cos(a) * d * 0.33; if (o.palms) palm(k, x, z, 6 + (i % 3), (o.seed ?? 0) + i, y); else tree(k, x, z, (o.seed ?? 0) + i, i % 3 ? "garden" : "shade", y); }
}

/** a raised basin over a ring: a stone kerb to sit on, water inside it */
function basin(k: Kit, r: readonly P2[], y: number, h = 0.45, water = CANAL): void {
  k.lod(0);
  ringFill(k, r, y + h - 0.16, water, { gloss: 0.9, night: 0.14 });
  eachEdge(k, r, 0, L => { k.box(L / 2, y - 0.6, 0, L + 0.5, h + 0.6, 0.5, STONE); k.solid(L / 2, 0, L + 0.5, 0.5, y - 0.6, y + h); });
  mass(k, r, y - 1, y - 0.2, "#2a8f9a", 5);
}

// ---- the old palace -----------------------------------------------------------------------------------------------

function* seifOld(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const life = c.life, g = c.ground;
  turf(k, c, SEIF_GROUND, PAVE, 0.05, 14, "slab");
  yield;
  // the lawns along the road behind their clipped hedges, the drive to the gate and the paved forecourt between them
  const lawns: P2[][] = [
    [[-3, 54.5], [-3, 66], [0, 69], [7.5, 69.4], [7.5, 54.5]], [[20.5, 63.5], [20.5, 69.6], [40, 69.2], [60, 67], [80, 63.8], [84, 63]],
    [[-28.5, 52], [-29, 62.6], [-21, 65.2], [-16.8, 61], [-17.4, 52]], [[-58, 59.6], [-40, 62.2], [-31.5, 62.3], [-31, 59.6]], [[-95, 42], [-95, 52.6], [-81.5, 54], [-81.5, 42]],
  ];
  for (const r of lawns) turf(k, c, r, LAWN, 0.115, 9, "grass");
  for (const [a, b] of [[[-2.4, 66], [0.4, 68.6]], [[0.4, 68.7], [7, 69]], [[21, 69.2], [40, 68.8]], [[40, 68.8], [60, 66.6]], [[60, 66.6], [82, 63]], [[-28.4, 62.2], [-21.2, 64.6]], [[-21, 64.6], [-17.3, 60.8]], [[-57, 59.9], [-40, 62]], [[-40, 62], [-32, 62]], [[-94.6, 52.2], [-82, 53.6]]] as [P2, P2][]) hedgeRow(k, a, b, Math.min(g(...a), g(...b)), 0.95, 1.1, HEDGE);
  yield;
  // ---- the clock tower, and the great hall running from it to the road ----
  const y0 = g(-2, 0), yh = g(6, 30);
  yield* clockTower(k, c, -2.8, 1.2, y0);
  yield;
  const win: Partial<ArchRow> = { w: 2.3, sill: 4.4, spring: 7.0, back: "#5c4436", bars: WINE };
  brickBlock(k, -0.6, 1, 16, 12, yh, 9.2, 5.5, win, { skip: [1] });
  yield;
  yield* brickBlockSteps(k, -3, 12, 16, 43.5, yh, 11, 4.5, win, { roof: "#a9a395" });
  yield;
  // (its portal block on the road: the tall pointed arch, deep in the brick, the glazed doors at the back of it)
  const px0 = -4, px1 = 16.6, pz0 = 43.5, pz1 = 53, PH = 14.2, pr = box4(px0, pz0, px1, pz1);
  mass(k, pr, yh - 1.2, yh + PH - 0.1, "#a9a395", 40);
  eachEdge(k, pr, 0, (L, i) => {
    k.lod(0); k.quad([0, yh - 1.2, 0], [L, yh - 1.2, 0], [L, yh, 0], [0, yh, 0], BRICK2, { grain: "brick" });
    if (i === 1) {
      archWall(k, 0, L, yh, yh + PH, BRICK, { grain: "brick", n: 1, w: 6.6, spring: 6.1, kind: "pointed", deep: 2.6, glow: 0.2, back: "#8d684c", trim: 0.45, trimCol: EDGE, out: 0.1, seg: 12 });
      k.lod(1);
      const m = L / 2;
      // (the panel round it, the doors, a lamp in the arch, small windows either side)
      for (const s of [-1, 1]) { zigzag(k, m + s * 5.65, yh + 0.5, 2.5, 5.6); slab(k, m + s * 4.15, yh + 0.4, 0, 0.2, 11.6, 0.1, BRICK2); for (const y of [2.2, 7.4]) { slab(k, m + s * 8.4, yh + y, 0, 1.1, 1.9, 0.05, EDGE); k.quad([m + s * 8.4 - 0.38, yh + y + 0.2, 0.06], [m + s * 8.4 + 0.38, yh + y + 0.2, 0.06], [m + s * 8.4 + 0.38, yh + y + 1.7, 0.06], [m + s * 8.4 - 0.38, yh + y + 1.7, 0.06], "#3a2a22", { night: 0.6 }); } }
      slab(k, m, yh + 12.0, 0, 8.5, 0.22, 0.1, BRICK2);
      greatDoor(k, m, yh, -2.58, 5.6, 5.2);
      k.beam(m, yh + 9.6, -1.2, m, yh + 7.8, -1.2, 0.05, "#2b2420"); k.box(m, yh + 6.9, -1.2, 0.7, 0.9, 0.7, "#ffd890", { night: 1 });
      k.lampLight(life.lamps, m, yh + 7.2, -0.8);
      k.lod(0);
      merlons(k, L, yh + PH, BRICK, { house: true, grain: "brick", h: 1.25, w: 1.0, gap: 0.5, edge: EDGE });
    } else brickWall(k, L, yh, yh + PH, { n: 3, w: 1.1, sill: 8.6, spring: 10, back: "#3a2a22" }, { crown: 1.25 });
  });
  k.place(6.3, 0, pz1, 0, () => { deck(k, box4(-6, 0, 6, 3.4), yh + 0.3, yh - 0.8, "#d9cdb6", STONE2); steps(k, 0.01, yh + 0.3, yh, 1, 0.3, STONE2); });
  yield;
  // ---- the gate: a brick block with one great arch, the inscription over it, low walls and little arched windows either side ----
  const gy = g(-14, 50), G0 = -20.5, G1 = -8.2, GH = 8.6;
  k.place(0, 0, 51.6, 0, () => {
    const D = 5.2, m = (G0 + G1) / 2, W = G1 - G0;
    k.place(G0, 0, 0, 0, () => {
      archWall(k, 0, W, gy, gy + GH, BRICK, { grain: "brick", n: 1, w: 6.8, spring: 2.9, kind: "pointed", deep: D, glow: 0.2, open: true, trim: 0.32, trimCol: EDGE, out: 0.1, seg: 12 });
      merlons(k, W, gy + GH, BRICK, { house: true, grain: "brick", h: 1.5, w: 1.05, gap: 0.42, edge: EDGE });
    });
    k.lod(0);
    ringFill(k, box4(G0, -D, G1, 0), gy + GH, "#cdbb9b");
    for (const x of [G0, G1]) k.quad([x, gy - 1, -D], [x, gy - 1, 0], [x, gy + GH, 0], [x, gy + GH, -D], BRICK, { both: true, grain: "brick" });
    k.place(G1, 0, -D, Math.PI, () => merlons(k, W, gy + GH, BRICK, { house: true, grain: "brick", h: 1.5, w: 1.05, gap: 0.42, edge: EDGE }));
    // the inscription: "If it had lasted for others it would not have come to you", white on dark tile
    k.sign(m, gy + 6.88, 0.1, 5.6, 0.95, { ar: "لو دامت لغيرك ما اتصلت إليك", style: "plate", bg: "#f2ede0", fg: "#1d2a2c" }, { night: 0.55 });
    k.lod(1);
    slab(k, m, gy + 6.75, 0, 6.0, 1.2, 0.05, "#39505a");
    for (const s of [-1, 1]) { k.box(m + s * 5.0, gy + 5.0, 0.25, 0.3, 0.42, 0.3, "#2b2b2b"); k.box(m + s * 5.0, gy + 4.86, 0.25, 0.22, 0.14, 0.22, "#ffe3a8", { night: 1 }); }
    // the gates, standing open against the sides, and the glazed fanlight
    for (const s of [-1, 1]) for (let j = 0; j < 4; j++) k.box(m + s * 3.2, gy, -1.0 - j * 0.86, 0.12, 4.0, 0.7, j % 2 ? WINE : "#6b3a2a");
    // the tents of the guard, white and pointed
    for (const z of [2.6, 5.4]) k.place(G1 + 1.9, g(-6.3, 53), z, 0, () => { k.lod(0); k.box(0, 0, 0, 2.1, 2.2, 2.1, "#f1f1ee"); turned(k, 0, 2.2, 0, [[1.62, 0], [0.55, 0.75], [0.04, 1.9]], 4, "#f7f7f4", { night: 0.15 }, Math.PI / 4); k.lod(1); k.quad([-0.7, 0.9, 1.06], [0.7, 0.9, 1.06], [0.7, 1.9, 1.06], [-0.7, 1.9, 1.06], "#5d6b72", { gloss: 0.7, night: 0.5 }); k.solid(0, 0, 2.1, 2.1, 0, 2.3); });
    k.lod(0);
    k.lampLight(life.lamps, m, gy + 5.2, -2);
  });
  for (const [a, b, n] of [[-31, G0, 2], [G1, -3.9, 1]] as const) {
    onWall(k, [a, 49.4], [b, 49.4], 0, L => brickWall(k, L, gy - 0.6, gy + 5.2, { n, w: 1.7, sill: 0.6, spring: 2.2, kind: "round", back: "#6b3a2a", bars: "#d9b98a", trim: 0.22 }, { crown: 0 }));
    onWall(k, [b, 48.4], [a, 48.4], 0, L => { k.quad([0, gy - 0.6, 0], [L, gy - 0.6, 0], [L, gy + 5.2, 0], [0, gy + 5.2, 0], BRICK, { grain: "brick" }); });
    k.solid((a + b) / 2, 48.9, b - a, 1, gy - 1, gy + 5.4);
  }
  groundJoints(k, c, [[-16.4, 51.8], [-16.4, 61.4], [-20.6, 65.6], [-10, 68], [-3.4, 69], [-3.4, 53.2]], 2.4, "#b6a98f", 0.075); groundJoints(k, c, box4(-17, 40, -7, 46.2), 2.4, "#b6a98f", 0.075);
  hang(k, life, "wait", -7.6, 58, 0, 2, 1); hang(k, life, "stroll", -12, 62, 0, 5, 3); hang(k, life, "chat", 14, 65.4, 0, 4, 1.5);
  yield;
  // ---- the forecourt before the portal: paving, the star-shaped fountain, the flag ----
  turf(k, c, [[8, 53], [8, 64], [6, 70.4], [20, 70.8], [19, 64], [20, 53]], "#dcd2bf", 0.12, 9, "slab");
  groundJoints(k, c, [[8, 53], [8, 64], [6, 70.4], [20, 70.8], [19, 64], [20, 53]], 1.8, "#b9ab90", 0.135, 0.07);
  const fy = g(13.4, 60), star = (r: number, s: number, n = 8): P2[] => Array.from({ length: n * 2 }, (_, i) => { const a = i / (n * 2) * TAU, q = i % 2 ? r * s : r; return [13.4 + Math.sin(a) * q, 60 + Math.cos(a) * q] as P2; });
  basin(k, star(2.9, 0.78), fy, 0.5); turned(k, 13.4, fy, 60, [[0.5, 0], [0.32, 0.8], [1.25, 1.15], [1.3, 1.3]], 8, EDGE); turned(k, 13.4, fy + 1.2, 60, [[1.2, 0], [0, 0.01]], 8, CANAL, { gloss: 0.9 });
  jet(k, 13.4, fy + 1.2, 60, 1.6); for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; jet(k, 13.4 + Math.sin(a) * 1.8, fy + 0.35, 60 + Math.cos(a) * 1.8, 0.9, i / 8, 0.2); }
  for (const [x, z] of [[9, 55.5], [18.4, 55.5], [8.8, 66], [18.6, 66], [-22, 63], [-6, 66.4]] as const) lamp(k, life, x, z, 4.6, g(x, z), "#2b2b2b");
  k.place(0.4, g(0.4, 58), 58, 0, () => props.flagpole(k, 12));
  yield;
  // ---- the long wing beside the hall, and the rooms off it ----
  const yl = g(26, 0), lw: Partial<ArchRow> = { w: 1.5, sill: 1.3, spring: 3.1, back: "#4a3a30" };
  yield* brickBlockSteps(k, 20, -50, 31, 48, yl, 8.4, 4.3, lw, { crown: 0.95 });
  yield;
  yield* brickBlockSteps(k, 35.5, -33, 50, -17.2, yl, 6.6, 4, lw, { crown: 0.95 });
  brickBlock(k, 31, -4, 40, 10, yl, 6.4, 4, lw, { crown: 0.95, skip: [0] }); brickBlock(k, 31, -31, 35.5, -20, yl, 5.4, 4.5, lw, { crown: 0, skip: [0, 2] });
  onWall(k, [16, 47.4], [32, 47.4], 0, L => { archWall(k, 0, L, yh - 0.8, yh + 6.4, BRICK, { grain: "brick", n: 1, w: 3.0, spring: 3.4, kind: "pointed", deep: 0.5, back: "#5b3a2a", trim: 0.25, trimCol: EDGE, seg: 8 }); merlons(k, L, yh + 6.4, BRICK, { house: true, grain: "brick", h: 0.95, edge: EDGE }); k.solid(L / 2, -0.4, L, 0.8, yh - 1, yh + 6.4); });
  yield;
  // ---- the road wing: ten tall arches over two floors of windows, a pale band and a row of dentils on top ----
  const RX0 = 32, RX1 = 97, RZ0 = 37, RZ1 = 61.6, ry = g(64, 58), RH = 10.2, IN = 3.4;
  mass(k, box4(RX0, RZ0, RX1, RZ1 - IN), ry - 1.2, ry + RH - 0.1, "#d8cbb0", 70);
  onWall(k, [RX0, RZ1], [RX1, RZ1], 0, L => {
    archWall(k, 1.6, L - 1.6, ry - 0.1, ry + RH, BRICK, { grain: "brick", n: 10, w: 4.7, spring: 5.3, kind: "round", deep: 1.0, glow: 0.16, open: true, trim: 0.34, trimCol: "#cfa785", out: 0.12, seg: 10 });
  });
  yield;
  onWall(k, [RX0, RZ1], [RX1, RZ1], 0, L => {
    for (const [a, b] of [[0, 1.6], [L - 1.6, L]] as const) { k.quad([a, ry - 1, 0], [b, ry - 1, 0], [b, ry + RH, 0], [a, ry + RH, 0], BRICK, { grain: "brick" }); k.solid((a + b) / 2, -1.7, 1.6, 3.4, ry - 1, ry + RH); }
    k.lod(1);
    for (let i = 0; i <= 10; i++) slab(k, 1.6 + (L - 3.2) * i / 10, ry - 0.3, 0, 0.7, RH - 0.9, 0.16, BRICK2);
    slab(k, L / 2, ry + RH - 1.15, 0, L, 0.7, 0.16, EDGE);
    for (let i = 0; i < 80; i++) k.quad([(i + 0.25) * L / 80, ry + RH - 1.35, 0.1], [(i + 0.75) * L / 80, ry + RH - 1.35, 0.1], [(i + 0.75) * L / 80, ry + RH - 1.16, 0.2], [(i + 0.25) * L / 80, ry + RH - 1.16, 0.2], EDGE);
    k.lod(0);
    coping(k, L, ry + RH, EDGE, 0.4, 0.35, 0.6);
  });
  yield;
  onWall(k, [RX0, RZ1 - IN], [RX1, RZ1 - IN], 0, L => {
    archWall(k, 0, L, ry - 0.8, ry + 4.4, "#c9a384", { grain: "brick", n: 20, w: 1.7, sill: 1.4, spring: 3.6, kind: "flat", deep: 0.3, back: "#3d3630", night: 0.6, bars: WINE });
    archWall(k, 0, L, ry + 4.4, ry + RH, "#c9a384", { grain: "brick", n: 20, w: 1.7, sill: 0.8, spring: 2.6, kind: "round", deep: 0.3, back: "#3d3630", night: 0.6, bars: WINE, seg: 5 });
  });
  k.quad([RX0, ry + RH - 0.1, RZ1 - IN], [RX0, ry + RH - 0.1, RZ1], [RX1, ry + RH - 0.1, RZ1], [RX1, ry + RH - 0.1, RZ1 - IN], "#d8cbb0"); k.quad([RX0, ry + RH - 0.5, RZ1 - IN], [RX1, ry + RH - 0.5, RZ1 - IN], [RX1, ry + RH - 0.5, RZ1 - 1], [RX0, ry + RH - 0.5, RZ1 - 1], "#c9a384", { night: 0.1 });
  for (const i of [0, 2, 3]) { const r = box4(RX0, RZ0, RX1, i === 3 ? RZ1 - IN : RZ1); onWall(k, r[i]!, r[(i + 1) % 4]!, 0, L => { k.quad([0, ry - 1.2, 0], [L, ry - 1.2, 0], [L, ry, 0], [0, ry, 0], BRICK2, { grain: "brick" }); brickWall(k, L, ry, ry + RH, { n: i === 3 ? 16 : 3, w: 1.4, sill: 1.4, spring: 3.2, kind: "round" }, { crown: 0 }); }); }
  yield;
  brickBlock(k, 34, 42, 92, 57, ry + RH - 0.1, 1.7, 5, { w: 2.6, sill: 0.4, spring: 1.1, kind: "flat" }, { crown: 0 });
  yield;
  // ---- west of the gate: the arcaded range under its red tiles, the corner house, the long grey-roofed block ----
  const wy = g(-50, 54);
  mass(k, box4(-68, 47, -31, 55.6), wy - 1.2, wy + 5, "#c98a58", 40);
  onWall(k, [-68, 58.6], [-31, 58.6], 0, L => { archWall(k, 0, L, wy - 0.8, wy + 5, BRICK, { grain: "brick", n: 9, w: 2.7, spring: 3.1, kind: "round", deep: 0.7, open: true, trim: 0.26, trimCol: EDGE, seg: 7 }); });
  onWall(k, [-68, 55.6], [-31, 55.6], 0, L => { archWall(k, 0, L, wy - 0.8, wy + 5, "#c9a384", { grain: "brick", n: 9, w: 1.6, sill: 1.6, spring: 3.2, kind: "round", back: "#3d3630", night: 0.6, bars: WINE }); });
  for (const i of [0, 2, 3]) { const r = box4(-68, 47, -31, 58.6); onWall(k, r[i]!, r[(i + 1) % 4]!, 0, L => brickWall(k, L, wy - 0.8, wy + 5, { n: i === 3 ? 8 : 2 }, { crown: 0 })); }
  hip(k, -68, 47, -31, 58.6, wy + 5.2, 2.5, "#bf6a3f", { eave: 0.7, shade: "#a85a35", under: EDGE });
  yield;
  const hy = g(-75, 48);
  yield* brickBlockSteps(k, -80, 40.4, -69, 53, hy, 8.4, 3.6, lw, { crown: 0.95 });
  yield* brickBlockSteps(k, -85, 14, -75, 39, g(-80, 26), 6.6, 4.2, lw, { crown: 0, roof: "#a3a09a" });
  yield;
  // ---- inside: the paved court with its planters, the shaded garden west of it, the formal garden to the east ----
  turf(k, c, [[-25, -9], [-25, 38], [-6, 38], [-6, -9]], "#dcd1bb", 0.11, 16, "slab");
  k.lod(1);
  for (let i = 0; i < 9; i++) band(k, [-24.6, -7 + i * 5.4], [-6.4, -7 + i * 5.4], 0.22, g(-15, -7 + i * 5.4) + 0.15, "#a98f70");
  for (let i = 0; i < 6; i++) { const z = 1 + i * 6.4, y = g(-22.8, z); k.lod(0); k.box(-22.8, y, z, 2.2, 0.6, 2.2, BRICK, { grain: "brick" }); k.box(-22.8, y + 0.6, z, 2.4, 0.12, 2.4, EDGE); k.solid(-22.8, z, 2.4, 2.4, y, y + 0.72); tree(k, -22.8, z, 700 + i, "garden", y + 0.4); lamp(k, life, -8.6, z + 3, 4.2, g(-8.6, z + 3), "#2b2b2b"); }
  hang(k, life, "stroll", -12, 20, 0, 4, 4); hang(k, life, "stroll", -20, -2, 0, 4, 4);
  yield;
  const wood: P2[] = [[-67, -9], [-67, 13], [-57, 16], [-57, 44], [-27.5, 44], [-27.5, -9]];
  turf(k, c, wood, LAWN2, 0.115, 12, "grass");
  for (const [i, [x, z]] of scatter(wood, 7.4, 31).entries()) { tree(k, x, z, 720 + i, i % 4 === 1 ? "garden" : "shade", g(x, z)); if (i % 10 === 9) yield; }
  yield;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) { if (j % 2 === 0) yield; parterre(k, c, 53 + i * 17.6, -64 + j * 21.5, 67 + i * 17.6, -46.4 + j * 21.5, { trees: 4, seed: 800 + i * 10 + j * 40, palms: (i + j) % 3 === 0, bed: (i + j) % 2 ? "#d9a13a" : BED }); }
  yield;
  for (const [x, z] of [[50.8, -44], [50.8, -2], [86.2, -23.8], [68.6, 2], [104.4, -44], [104.4, 2]] as const) lamp(k, life, x, z, 4.2, g(x, z), "#2b2b2b");
  // the wall round it, the side gate at the north-east corner
  palaceWall(k, c, [[113.6, 55.4], [113.6, -35.6]], { plain: true });
  palaceWall(k, c, [[97.4, 58.6], [107.6, 56.4]]); gatePosts(k, c, 111, 57, 6, Math.PI * 0.04);
  palaceWall(k, c, [[-95.4, 53.6], [-81, 55.2], [-69, 59.4]]);
}

/** the palace's wall along `pts` (its outside on the right going along): a pale base and piers with an iron railing between, or plain stone */
function palaceWall(k: Kit, c: SiteCtx, pts: readonly P2[], o: { plain?: boolean } = {}): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!, L0 = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L0 / 5.6));
    for (let j = 0; j < n; j++) {
      const p: P2 = [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n], q: P2 = [a[0] + (b[0] - a[0]) * (j + 1) / n, a[1] + (b[1] - a[1]) * (j + 1) / n], y = Math.min(c.ground(...p), c.ground(...q));
      onWall(k, p, q, y, L => {
        k.lod(0);
        const h = o.plain ? 2.8 : 1.1;
        k.box(L / 2, -0.6, 0, L, h + 0.6, 0.4, STONE);
        k.box(L / 2, h, 0, L, 0.14, 0.54, EDGE);
        k.solid(L / 2, 0, L, 0.4, -0.6, 2.8);
        k.box(0, -0.6, 0, 0.75, (o.plain ? 3.2 : 3.0) + 0.6, 0.75, STONE2);
        k.lod(1);
        k.box(0, o.plain ? 3.2 : 3.0, 0, 0.95, 0.18, 0.95, EDGE);
        if (!o.plain) {
          for (const yy of [1.4, 2.6]) k.box(L / 2, yy, 0, L - 0.7, 0.07, 0.07, "#22302c");
          k.lod(2);
          const m = Math.floor((L - 0.8) / 0.36);
          for (let s = 1; s < m; s++) { const x = 0.4 + s * (L - 0.8) / m; k.quad([x - 0.022, 1.24, 0], [x + 0.022, 1.24, 0], [x + 0.022, 2.85, 0], [x - 0.022, 2.85, 0], "#22302c", { both: true }); }
        }
        k.lod(0);
      });
    }
  }
}
/** a gate in it: tall piers with lanterns, iron leaves shut between them, a barrier's box, at (x, z) facing `yaw`, `w` wide */
function gatePosts(k: Kit, c: SiteCtx, x: number, z: number, w: number, yaw: number): void {
  k.place(x, c.ground(x, z), z, yaw, () => {
    for (const s of [-1, 1]) {
      k.lod(0); k.box(s * (w / 2 + 0.6), -0.6, 0, 1.2, 4.6, 1.2, STONE); k.box(s * (w / 2 + 0.6), 4.0, 0, 1.5, 0.3, 1.5, EDGE); k.solid(s * (w / 2 + 0.6), 0, 1.2, 1.2, -0.6, 4.3);
      k.lod(1); k.box(s * (w / 2 + 0.6), 4.3, 0, 0.5, 0.7, 0.5, "#ffe3a8", { night: 1 }); k.lampLight(c.life.lamps, s * (w / 2 + 0.6), 4.6, 0);
      k.box(s * w / 4, 0.15, 0, w / 2 - 0.1, 0.12, 0.1, "#22302c"); k.box(s * w / 4, 2.6, 0, w / 2 - 0.1, 0.12, 0.1, "#22302c");
      k.lod(2);
      const n = Math.round(w / 2 / 0.3); for (let i = 0; i <= n; i++) k.box(s * (w / 2) * i / n, 0.1, 0, 0.05, 2.9 + 0.3 * Math.sin(i / n * Math.PI), 0.05, "#22302c");
    }
    k.lod(0); k.solid(0, 0, w, 0.2, 0, 2.7);
  });
}

// ---- the new palace -----------------------------------------------------------------------------------------------------

type Rect = [x0: number, z0: number, x1: number, z1: number, h: number];
interface PaleStyle { bay?: number; col?: string; kind?: ArchRow["kind"]; floors?: number; glass?: string; w?: number; seed?: number }
/** a light well in a flat roof at (x, z), its rim standing `y` high: a stone kerb round a shaft of shade, green at its foot; or (`glass`) a low glazed pyramid */
function lightWell(k: Kit, x: number, y: number, z: number, w: number, d: number, glass: boolean): void {
  const h = 0.95, t = 0.55, a = w / 2, b = d / 2, R = (q: number, yy: number): V3[] => [[x - a + q, yy, z + b - q], [x + a - q, yy, z + b - q], [x + a - q, yy, z - b + q], [x - a + q, yy, z - b + q]];
  const o0 = R(0, y), o1 = R(0, y + h), i1 = R(t, y + h), i0 = R(t, y + 0.06);
  k.lod(1);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    k.quad(o0[i]!, o0[j]!, o1[j]!, o1[i]!, "#e8dfcb", { grain: "stone" }); k.quad(o1[i]!, o1[j]!, i1[j]!, i1[i]!, "#f0eadb");
    if (glass) k.tri(i1[i]!, i1[j]!, [x, y + h + Math.min(w, d) * 0.28, z], i % 2 ? "#8fa7ad" : "#7b949b", { gloss: 0.9, night: 0.4 }); else k.quad(i1[i]!, i1[j]!, i0[j]!, i0[i]!, "#9c907a");
  }
  if (!glass) k.quad(i0[0]!, i0[1]!, i0[2]!, i0[3]!, "#4c4a3d", { night: 0.12 });
  k.lod(0);
}
/**
 * Joined blocks of pale stone on a plan of rectangles, each its own height: tall bays the whole height of
 * the front, deep between square piers, each filled with a bronze lattice in two storeys (none where one
 * block stands against another); a cornice and a parapet; the roof stepped up in the middle and pierced
 * by light wells, as the satellite shows them.
 */
function* paleBlocks(k: Kit, c: SiteCtx, rects: readonly Rect[], st: PaleStyle = {}): Generator<void, void, unknown> {
  const col = st.col ?? STONE, bay = st.bay ?? 5.4, BRONZE = "#5a4632";
  for (const [ri, [x0, z0, x1, z1, h]] of rects.entries()) {
    const r = box4(x0, z0, x1, z1), g0 = Math.min(...r.map(p => c.ground(p[0], p[1]))), y = c.ground((x0 + x1) / 2, (z0 + z1) / 2);
    mass(k, r, g0 - 1, y + h - 0.6, "#d9d2c1", 90);
    // (how high the neighbours stand against this side at (px, pz): what's under that isn't seen)
    const over = (px: number, pz: number): number => rects.reduce((m, q, j) => (j !== ri && px > q[0] && px < q[2] && pz > q[1] && pz < q[3] ? Math.max(m, c.ground((q[0] + q[2]) / 2, (q[1] + q[3]) / 2) + q[4]) : m), -1e9);
    for (let e = 0; e < 4; e++) {
      onWall(k, r[e]!, r[(e + 1) % 4]!, 0, L => {
        const a = r[e]!, b = r[(e + 1) % 4]!, nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L, n = Math.max(1, Math.round(L / bay)), bw = L / n, w = Math.min(bw - 1.3, st.w ?? bw * 0.6), nf = Math.max(1, Math.min(st.floors ?? 3, Math.floor(h / 4.2))), pointed = st.kind === "pointed" ? w * 0.62 : 0, top = y + h - 2.1;
        const under = (u: number): number => over(a[0] + (b[0] - a[0]) * u / L + nx * 0.6, a[1] + (b[1] - a[1]) * u / L + nz * 0.6);
        k.lod(0);
        k.quad([0, g0 - 1, 0], [L, g0 - 1, 0], [L, y, 0], [0, y, 0], STONE2, { grain: "ashlar" });
        for (let i = 0; i < n; i++) {
          const m = (i + 0.5) * bw, b0 = Math.max(under(m), under(m - w / 2), under(m + w / 2)), foot = b0 > y ? b0 + 0.7 : y + 0.55;
          if (top - pointed - foot < 1.1) { k.quad([i * bw - 0.01, y, 0], [(i + 1) * bw + 0.01, y, 0], [(i + 1) * bw + 0.01, y + h, 0], [i * bw - 0.01, y + h, 0], col, { grain: "stone" }); continue; }
          const lit = (i * 7 + e * 3 + ri * 5) % 3;
          archWall(k, i * bw, (i + 1) * bw, y, y + h, col, { grain: "stone", n: 1, w, sill: foot - y, spring: top - pointed - y, kind: st.kind ?? "flat", deep: 1.15, back: st.glass ?? "#40505a", night: lit ? 0.32 : 0.62, gloss: 0.7, seg: 6, glow: 0.1 });
          // (the floors between: panels of stone set back in the bay; the lattice over the glass)
          k.lod(1);
          for (let f = 1; f < nf; f++) { const yy = y + f * (h - 1.4) / nf; if (yy > foot + 1.2 && yy < top - pointed - 1) { const z = -0.72, t = yy + 0.65; k.quad([m - w / 2, yy - 0.5, z], [m + w / 2, yy - 0.5, z], [m + w / 2, t, z], [m - w / 2, t, z], STONE2, { grain: "stone" }); k.quad([m - w / 2, t, z], [m + w / 2, t, z], [m + w / 2, t, -1.14], [m - w / 2, t, -1.14], STONE2); } }
          k.quad([m - w / 2, foot, -1.0], [m + w / 2, foot, -1.0], [m + w / 2, foot + 0.75, -1.0], [m - w / 2, foot + 0.75, -1.0], BRONZE);
          k.lod(2);
          const nv = Math.max(2, Math.round(w / 0.8)), nh = Math.floor((top - pointed - foot) / 0.95);
          for (let j = 1; j < nv; j++) { const u = m - w / 2 + j * w / nv; k.quad([u - 0.05, foot, -1.05], [u + 0.05, foot, -1.05], [u + 0.05, top - pointed + (pointed ? pointed * (1 - Math.abs(j / nv * 2 - 1)) : 0), -1.05], [u - 0.05, top - pointed + (pointed ? pointed * (1 - Math.abs(j / nv * 2 - 1)) : 0), -1.05], BRONZE); }
          for (let j = 1; j <= nh; j++) k.quad([m - w / 2, foot + j * 0.95 - 0.045, -1.04], [m + w / 2, foot + j * 0.95 - 0.045, -1.04], [m + w / 2, foot + j * 0.95 + 0.045, -1.04], [m - w / 2, foot + j * 0.95 + 0.045, -1.04], BRONZE);
          k.lod(0);
        }
        // (the piers stand out between the bays, on a base and under a cap)
        k.lod(1);
        for (let i = 0; i <= n; i++) { const u = Math.max(0.35, Math.min(L - 0.35, i * bw)), b0 = under(u); if (b0 > y + h - 2) continue; const foot = Math.max(y - 0.2, b0); { const f = 0.34, t = y + h - 1.75, g: Shape = { grain: "stone" }; k.quad([u - 0.35, foot, f], [u + 0.35, foot, f], [u + 0.35, t, f], [u - 0.35, t, f], col, g); k.quad([u - 0.35, foot, 0], [u - 0.35, foot, f], [u - 0.35, t, f], [u - 0.35, t, 0], col, g); k.quad([u + 0.35, foot, f], [u + 0.35, foot, 0], [u + 0.35, t, 0], [u + 0.35, t, f], col, g); } if (b0 < y) slab(k, u, y - 0.2, 0, 1.0, 1.0, 0.46, STONE2, { grain: "stone" }); }
        slab(k, L / 2, y + h - 1.75, 0, L, 0.3, 0.42, "#f4efe3"); slab(k, L / 2, y + h - 1.45, 0, L, 0.3, 0.24, "#e6dcc6");
        k.lod(0);
        coping(k, L, y + h, "#f0eadb", 0.3, 0.14, 0.5, { grain: "stone" });
      });
      if (h > 7 && (x1 - x0) * (z1 - z0) > 900) yield;
    }
    // the roof: a terrace stepped up inside the parapet, once or twice, with its wells of light
    const W = x1 - x0, D = z1 - z0, yr = y + h - 0.6;
    if (Math.min(W, D) > 9) {
      let ry = yr, q = 2.6;
      k.lod(0);
      for (let i = 0; i < 2 && Math.min(W, D) - 2 * q > (i ? 14 : 5); i++, q += Math.min(W, D) * 0.14) { const t = box4(x0 + q, z0 + q, x1 - q, z1 - q), hh = i ? 0.85 : 1.35; ringWall(k, t, ry - 0.05, ry + hh, "#e2d8c2", { grain: "stone" }); ry += hh; ringFill(k, t, ry, i ? "#dfd8c8" : "#d3cab6", { grain: "stone" }); }
      const iw = W - 2 * q + Math.min(W, D) * 0.14, id = D - 2 * q + Math.min(W, D) * 0.14, nx = Math.max(1, Math.round(iw / 13)), nz = Math.max(1, Math.round(id / 13));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const n = i * 3 + j * 5 + ri; if (nx * nz > 2 && n % 4 === 3) continue; const cx = (x0 + x1) / 2 + ((i + 0.5) / nx - 0.5) * iw, cz = (z0 + z1) / 2 + ((j + 0.5) / nz - 0.5) * id, ww = Math.min(iw / nx * 0.55, 6.2), dd = Math.min(id / nz * 0.55, 5.2); if (ww > 1.8 && dd > 1.8) lightWell(k, cx, ry, cz, ww, dd, n % 5 === 2); }
    }
    yield;
  }
}
/**
 * The planting along the foot of those blocks: a clipped hedge in a stone kerb before each pair of bays,
 * flowers in some, a palm or a small tree between; none where another block, a door (`keep`: boxes left
 * clear) or the edge of the ground is.
 */
function* foundation(k: Kit, c: SiteCtx, rects: readonly Rect[], ring: readonly P2[], keep: readonly [number, number, number, number][], seed: number, bay = 11): Generator<void, void, unknown> {
  const free = (x: number, z: number): boolean => inRing(x, z, ring) && !rects.some(q => x > q[0] - 0.9 && x < q[2] + 0.9 && z > q[1] - 0.9 && z < q[3] + 0.9) && !keep.some(q => x > q[0] && x < q[2] && z > q[1] && z < q[3]);
  let n = 0;
  for (const [x0, z0, x1, z1] of rects) {
    const r = box4(x0, z0, x1, z1);
    for (let e = 0; e < 4; e++) {
      const a = r[e]!, b = r[(e + 1) % 4]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, m = Math.max(1, Math.round(L / bay)), at = (s: number, o: number): P2 => [a[0] + dx * s - dz * o, a[1] + dz * s + dx * o];
      for (let i = 0; i < m; i++) {
        const s = (i + 0.5) * L / m, len = L / m - 1.8;
        if (len < 2 || ![-0.5, 0, 0.5].every(q => free(...at(s + q * len, 2)) && free(...at(s + q * len, 3)))) continue;
        const [x, z] = at(s, 1.9), y = c.ground(x, z);
        k.place(x, y, z, Math.atan2(-dz, dx), () => {
          k.lod(0); k.box(0, -0.3, 0, len, 0.52, 2.2, EDGE, { grain: "stone" }); k.solid(0, 0, len, 2.2, -0.3, 0.9);
          k.box(0, 0.22, -0.2, len - 0.5, 0.75 + (n % 3) * 0.16, 1.3, n % 4 === 1 ? "#5b8138" : HEDGE, { grain: "leaf" });
          k.lod(1); k.box(0, 0.22, 0.75, len - 0.5, 0.3, 0.42, n % 3 === 0 ? BED : n % 3 === 1 ? "#d9a13a" : "#6f9a45", { grain: "leaf" }); k.lod(0);
        });
        if (free(...at(s, 6))) { const p = at(s + (n % 2 ? 1.2 : -1.2), 2.2); if (n % 3 === 0) palm(k, p[0], p[1], 6.6 + (n % 4) * 0.5, seed + n, y + 0.1); else if (n % 3 === 1) tree(k, p[0], p[1], seed + n, "garden", y + 0.1); }
        if (++n % 8 === 0) yield;
      }
    }
  }
}
/** a pale stone front standing out from a block, looking +z: one tall pointed arch in a square frame standing proud of it, panels of pierced stone either side, the great doors deep inside */
function iwan(k: Kit, c: SiteCtx, x: number, z: number, y: number, w: number, h: number, d: number, yaw = 0, tile = false): void {
  k.place(x, 0, z, yaw, () => {
    const r = box4(-w / 2, -d, w / 2, 0), aw = w * 0.36, sp = h * 0.42 + 1;
    mass(k, box4(-w / 2, -d, w / 2, -3.2), y - 1, y + h - 0.3, "#d9d2c1", 60);
    eachEdge(k, r, 0, L => { k.quad([0, y - 1, 0], [L, y - 1, 0], [L, y + h, 0], [0, y + h, 0], STONE, { grain: "ashlar", night: 0.1 }); coping(k, L, y + h, "#f0eadb", 0.35, 0.18, 0.5, { grain: "stone" }); }, i => i !== 1);
    k.place(-w / 2, 0, 0, 0, () => {
      archWall(k, 0, w, y - 1, y + h, STONE, { grain: "ashlar", glow: 0.16, n: 1, w: aw, spring: sp + 1, kind: "pointed", deep: 3.2, back: tile ? "#2f55a0" : "#d8c6a0", night: 0.2, gloss: tile ? 0.6 : 0.05, trim: 0.7, trimCol: "#f6f2e7", out: 0.15, seg: 14 });
      coping(k, w, y + h, "#f0eadb", 0.35, 0.18, 0.5, { grain: "stone" });
      k.solid(w * 0.16, -1.6, w * 0.32, 3.2, y - 1, y + h); k.solid(w * 0.84, -1.6, w * 0.32, 3.2, y - 1, y + h);
      ringFill(k, box4(0, -3.2, w, 0), y + h, "#d9d2c1");
      k.lod(1);
      // (the square frame round the arch, its band of small panels, the pierced panels either side)
      const fw = aw * 0.98 + 2.2, ft = h * 0.93, m = w / 2;
      for (const e of [-1, 1]) slab(k, m + e * fw * 0.62, y, 0, 0.7, ft, 0.3, "#f6f2e7", { grain: "stone" });
      slab(k, m, y + ft - 0.7, 0, fw * 1.24 - 0.7, 0.7, 0.3, "#f6f2e7", { grain: "stone" });
      const np = 9; for (let i = 0; i < np; i++) slab(k, m + (i - (np - 1) / 2) * fw * 1.1 / np, y + ft - 1.75, 0, fw * 1.1 / np - 0.3, 0.72, 0.09, tile ? "#4f9ab0" : "#cbbb97");
      const pw = (w / 2 - fw * 0.62 - 0.35) * 0.62, px = (w / 2 + fw * 0.62 + 0.35) / 2;
      for (const e of [-1, 1]) for (const [y0, y1] of [[0.9, h * 0.44], [h * 0.5, h * 0.86]] as const) {
        k.lod(1); const X = m + e * px; slab(k, X, y + y0, 0, pw, y1 - y0, 0.1, "#eee7d6", { grain: "stone" }); k.quad([X - pw * 0.38, y + y0 + pw * 0.14, 0.11], [X + pw * 0.38, y + y0 + pw * 0.14, 0.11], [X + pw * 0.38, y + y1 - pw * 0.14, 0.11], [X - pw * 0.38, y + y1 - pw * 0.14, 0.11], "#6d5b40", { night: 0.45 });
        k.lod(2); const nu = 4, s = pw * 0.76 / nu, nv = Math.floor((y1 - y0 - pw * 0.28) / s); for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const u = X - pw * 0.38 + (i + 0.5) * s, v = y + y0 + pw * 0.14 + (j + 0.5) * s; k.quad([u - s * 0.42, v, 0.13], [u, v - s * 0.42, 0.13], [u + s * 0.42, v, 0.13], [u, v + s * 0.42, 0.13], "#e6dcc6"); }
      }
      k.lod(1);
      if (tile) for (const [t, tc] of [[0.40, "#f4efe3"], [0.44, "#4f9ab0"], [0.48, "#f4efe3"]] as const) k.box(m, y + h * t, -3.12, aw * 0.98, 0.22, 0.1, tc);
      greatDoor(k, m, y, -3.17, aw * 0.72, h * 0.36);
      k.lampLight(c.life.lamps, m, y + h * 0.4, -1.4);
      k.beam(m, y + sp + aw * 0.5, -1.4, m, y + h * 0.5 + 1.1, -1.4, 0.05, "#5a4a30"); k.cyl(m, y + h * 0.5, -1.4, 0.45, 1.0, "#ffdf9f", { seg: 8, night: 1 }); k.cyl(m, y + h * 0.5 + 1.0, -1.4, 0.55, 0.12, "#5a4a30", { seg: 8 });
      k.lod(0);
    });
  });
}
/** a colonnade under a flat slab, looking +z, from (x0, z) to (x1, z), `d` deep: slim piers in pairs on a shared base */
function loggia(k: Kit, x0: number, x1: number, z: number, y: number, h: number, d: number, n: number): void {
  k.lod(0);
  for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n;
    for (const e of [-0.42, 0.42]) k.box(x + e, y + 0.5, z - 0.4, 0.42, h - 0.7, 0.6, "#eee7d6", { grain: "stone" });
    k.lod(1); k.box(x, y - 0.6, z - 0.4, 1.6, 1.1, 0.9, STONE2, { grain: "stone" }); k.box(x, y + h - 0.45, z - 0.4, 1.6, 0.45, 0.85, "#f6f2e7"); k.lod(0);
    k.solid(x, z - 0.4, 1.4, 0.8, y - 0.6, y + h);
  }
  k.box((x0 + x1) / 2, y + h, z - d / 2 + 0.2, x1 - x0 + 1.8, 0.9, d + 0.6, "#f0eadb", { grain: "stone" });
  k.lod(1); k.box((x0 + x1) / 2, y + h + 0.9, z - 0.1, x1 - x0 + 2.0, 0.3, 0.5, "#e2d8c2"); k.lod(0);
}

/** the north block: the great pale house round its court, its arch on the old gate's axis, the canals and terraces before it, the sea wall behind */
function* seifNorth(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const g = c.ground, life = c.life;
  turf(k, c, SEIF_NORTH, PAVE, 0.05, 16, "slab");
  yield;
  const blocks: Rect[] = [
    [-91, -236, 23, -160, 11], [-91, -160, -46, -121, 11], [-10, -160, 23, -121, 11], [-46, -123, -10, -121, 8], [-91, -121, 23, -112, 13],
    [-83, -210, -61, -182, 16.5], [-10, -215, 10, -182, 16.5], [-46, -240, -31, -215, 21], [-45, -200, -32, -187, 15],
  ];
  yield* paleBlocks(k, c, blocks);
  yield* foundation(k, c, blocks, SEIF_NORTH, [[-93, -114, 25, -90], [-47, -161, -9, -120]], 2000);
  // the arch at the middle of its front, colonnades either side
  const fy = g(-20, -108);
  iwan(k, c, -20, -104, fy, 26, 17.5, 8);
  loggia(k, -88, -35, -107.6, fy, 8.6, 4.6, 12); loggia(k, -5, 21, -107.6, fy, 8.6, 4.6, 6);
  yield;
  // the inner court: paving, a square basin
  const cy = g(-28, -141); turf(k, c, box4(-45.6, -159.6, -10.4, -123.4), "#ded4c0", 0.12, 20, "slab"); groundJoints(k, c, box4(-45.6, -159.6, -10.4, -123.4), 3.6, "#bdb196", 0.15);
  // (the paving out to the walk along the sea wall)
  for (const r of [[[-96, -258.2], [56.4, -262.2], [55.2, -277], [41, -273.6], [-96, -263.6]], [[-108.6, -262.4], [-108.9, -238], [-96, -238], [-96, -263.4]]] as P2[][]) turf(k, c, r, PAVE, 0.045, 9, "slab"); basin(k, box4(-34, -147, -22, -135), cy); jet(k, -28, cy + 0.35, -141, 3, 0, 0.3);
  for (const [x, z] of [[-41, -154], [-15, -154], [-41, -128], [-15, -128]] as const) { k.lod(0); k.box(x, cy - 0.2, z, 5.6, 0.62, 5.6, EDGE, { grain: "stone" }); k.box(x, cy + 0.42, z, 5, 0.5, 5, HEDGE, { grain: "leaf" }); k.solid(x, z, 5.6, 5.6, cy - 0.2, cy + 0.9); palm(k, x, z, 8, 1000 + x, cy + 0.5); for (const e of [-1, 1]) tree(k, x + e * 1.8, z - e * 1.8, 1010 + x + e, "garden", cy + 0.5); }
  for (const e of [-1, 1]) { const x = -28 + e * 9.4; k.place(x, cy + 0.12, -141, -e * Math.PI / 2, () => props.bench(k)); hang(k, life, "sit", x, -141, -e * Math.PI / 2, 2, 1, cy + 0.12); }
  yield;
  // the axis from the old gate: a paved way between two blue canals, thick trees along both, jets in the water
  turf(k, c, box4(-24, -104, -16, -36.5), "#e0d6c3", 0.12, 18, "slab"); groundJoints(k, c, box4(-24, -104, -16, -36.5), 2.65, "#bfb398", 0.135, 0.09);
  groundJoints(k, c, box4(-94, -110, 60, -38), 11, "#a89a7d", 0.065, 0.5); groundJoints(k, c, box4(-90, -103.6, 22, -97), 4, "#b9ad93", 0.075, 0.12);
  for (const [a, b] of [[-37, -31], [-8, 0]] as const) {
    const y = Math.min(g(a, -90), g(a, -38)) + 0.1; basin(k, box4(a, -90, b, -38.5), y, 0.5);
    for (let i = 0; i < 7; i++) jet(k, (a + b) / 2, y + 0.4, -86 + i * 7.4, 2.4, i / 7, 0.4);
    yield;
  }
  for (const [a, b] of [[-30, -25], [-15, -9]] as const) { yield; turf(k, c, box4(a, -90, b, -38.5), LAWN2, 0.115, 20, "grass"); for (let i = 0; i < 9; i++) tree(k, (a + b) / 2, -87 + i * 5.8, 1040 + i + a, i % 2 ? "shade" : "garden", g((a + b) / 2, -87 + i * 5.8)); }
  for (let i = 0; i < 4; i++) for (const x of [-23.4, -16.6]) lamp(k, life, x, -92 + i * 16, 4.6, g(x, -92 + i * 16), "#2b2b2b");
  hang(k, life, "stroll", -20, -60, 0, 5, 4); hang(k, life, "stroll", -20, -97, 0, 5, 5);
  yield;
  // the terraces either side: low stone steps of beds, one above the other; the square pavilion over its pool
  for (const [x0, x1] of [[-80, -40], [3, 40]] as const) for (let i = 0; i < 4; i++) {
    const z0 = -96 + i * 6.2, y = g((x0 + x1) / 2, z0 + 2.5), h = 1.5 - i * 0.36;
    deck(k, box4(x0, z0, x1, z0 + 5.4), y + h, y - 0.6, "#cdb98f", STONE);
    k.lod(1); k.box((x0 + x1) / 2, y + h, z0 + 2.9, x1 - x0 - 2, 0.35, 2.6, i % 2 ? "#6b8f3f" : "#8a9a4a", { grain: "leaf" }); k.lod(0);
  }
  yield;
  for (const [i, z] of [-70, -52].entries()) {
    // (those of the second row stand back from the pool between them)
    const [a, b] = i ? [-73.8, -51.2] : [-62, -58];
    parterre(k, c, -80, z, a, z + 15, { trees: i ? 0 : 2, seed: 1100 + i }); parterre(k, c, b, z, -40, z + 15, { trees: 2, seed: 1110 + i, palms: true }); parterre(k, c, 3, z, 16, z + 15, { trees: 2, seed: 1120 + i }); }
  basin(k, box4(-71.6, -48.4, -53.4, -40.4), g(-64, -44) + 0.05);
  yield;
  // the old palace's garden between them and its court: the paved way on to the court, a grove either side of it, clipped plots to the west
  turf(k, c, box4(-24, -36.5, -16, -9), "#e0d6c3", 0.12, 14, "slab"); groundJoints(k, c, box4(-24, -36.5, -16, -9.1), 2.65, "#bfb398", 0.135, 0.09); groundJoints(k, c, box4(-94, -38, 18, -9), 11, "#a89a7d", 0.065, 0.5);
  for (const [i, r] of ([[[-49, -34.5], [-49, -16], [-40, -11.5], [-26, -11.5], [-25, -22], [-25, -34.5]], [[-11.6, -34.5], [-11.6, -22], [-6, -14], [4, -14], [18, -20], [18, -34.5]]] as P2[][]).entries()) {
    turf(k, c, r, LAWN2, 0.115, 12, "grass");
    for (const [j, [x, z]] of scatter(r, 5.4, 41 + i).entries()) { tree(k, x, z, 1300 + i * 40 + j, j % 4 === 1 ? "garden" : "shade", g(x, z)); if (j % 9 === 8) yield; }
    yield;
  }
  for (const [x0, x1] of [[-92, -74.5], [-71, -53.5]] as const) { parterre(k, c, x0, -30.5, x1, -11.5, { trees: 3, seed: 1390 + x1, bed: "#d9a13a" }); yield; }
  for (const x of [-72.8, -51.4]) lamp(k, life, x, -21, 4.4, g(x, -21), "#2b2b2b");
  hang(k, life, "chat", -72.6, -26, 0, 3, 1.4);
  yield;
  const py = g(51, -103); for (let i = 0; i < 3; i++) deck(k, box4(40 + i * 2.4, -115 + i * 2.4, 62 - i * 2.4, -92 - i * 2.4), py + 0.3 * (i + 1), py - 0.8, "#e0d6c3", STONE2);
  basin(k, box4(48.4, -106.6, 53.6, -100.4), py + 0.92, 0.4); loggia(k, 46.6, 55.4, -99.4, py + 0.9, 3.4, 8.4, 2); loggia(k, 46.6, 55.4, -107.2 + 0.8, py + 0.9, 3.4, 0.6, 2);
  yield;
  // the garden behind, by the sea
  for (let i = 0; i < 5; i++) parterre(k, c, -88 + i * 22, -258, -70 + i * 22, -243, { trees: 3, seed: 1200 + i * 7, palms: i % 2 === 0 });
  yield;
  for (const [i, [x, z]] of scatter([[40, -88], [40, -42], [108, -42], [108, -88]], 13, 77).entries()) { if (i % 10 === 9) yield; if (i % 3 === 0) palm(k, x, z, 7, 1250 + i, g(x, z)); else tree(k, x, z, 1250 + i, "shade", g(x, z)); }
  turf(k, c, [[28, -80], [28, -40], [110, -40], [110, -88], [44, -88]], LAWN, 0.115, 20, "grass");
  yield;
  yield* seaWall(k, c, 0, 3, [SEIF_BASTIONS[0]!], { a: true });
  palaceWall(k, c, [[113.6, -36], [112.6, -104], [96.6, -121.6], [69.6, -137.6], [63.6, -152], [58, -222]], { plain: true });
}

/** the sea walk's edges off the shore line: its wall's face out over the water, its paving's inner edge */
const SEA_OUT = 2.7, SEA_IN = 5;
/** the round bastions on it: middles and radius */
export const SEIF_BASTIONS: P2[] = [[-116, -262], [-263, -210], [-343, -212]];
export const BASTION_R = 11;
interface ShoreNode { p: P2; /** outward, stretched at a corner so both sides' edges meet */ m: P2; y: number; corner: boolean }
/** the whole walk's cross-sections, `SEIF_SHORE` cut every 9 m or so, each with one height for both the pieces that meet there (the same whichever site draws it) */
function shoreNodes(c: SiteCtx): { nodes: ShoreNode[]; at: number[] } {
  const S = SEIF_SHORE, out: ShoreNode[] = [], at: number[] = [], nrm = (i: number): P2 => { const a = S[i]!, b = S[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; };
  for (let i = 0; i < S.length; i++) {
    const n0 = nrm(Math.max(0, i - 1)), n1 = nrm(Math.min(S.length - 2, i)), k = Math.max(0.35, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
    at.push(out.length); out.push({ p: S[i]!, m: [(n0[0] + n1[0]) / k, (n0[1] + n1[1]) / k], y: NaN, corner: true });
    if (i + 1 === S.length) break;
    const a = S[i]!, b = S[i + 1]!, n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 9));
    for (let j = 1; j < n; j++) out.push({ p: [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n], m: n1, y: NaN, corner: false });
  }
  // (over the highest of the ground inside it, half way to its neighbours; where that's no ground, a spit's end, the same as next to it)
  for (const [i, q] of out.entries()) {
    let y = -Infinity;
    for (const [o, f] of [[out[i - 1], 0.5], [q, 0], [out[i + 1], 0.5]] as const) if (o) for (const d of [2.5, 4, 6]) y = Math.max(y, c.ground(q.p[0] + (o.p[0] - q.p[0]) * f - q.m[0] * d, q.p[1] + (o.p[1] - q.p[1]) * f - q.m[1] * d));
    if (y > c.sea + 2.2) q.y = y + 0.09;
  }
  for (const [i, q] of out.entries()) if (Number.isNaN(q.y)) { const a = out.slice(0, i).reverse().find(o => o.y > -1e9), b = out.slice(i + 1).find(o => o.y > -1e9); q.y = a && b ? (a.y + b.y) / 2 : (a ?? b)!.y; }
  return { nodes: out, at };
}
/** is (x, z) on the land side of the walk's parapet? */
export function behindParapet(x: number, z: number): boolean {
  let best = 1e9, side = 0;
  for (let i = 0; i + 1 < SEIF_SHORE.length; i++) {
    const a = SEIF_SHORE[i]!, b = SEIF_SHORE[i + 1]!, dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (L * L))), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
    if (d < best - 1e-6) { best = d; side = (-(x - a[0]) * dz + (z - a[1]) * dx) / L; }
  }
  return side < SEA_OUT - 0.55;
}
/**
 * The walk along the harbour, from corner `i0` to corner `i1` of the shore line: one strip of paving whose
 * pieces share their edges' heights, a wall down past the bank into the water, a stone parapet with piers
 * on its edge (left out inside the bastions, which stand open to the walk), lamps and benches.
 */
function* seaWall(k: Kit, c: SiteCtx, i0: number, i1: number, bastions: readonly P2[], cap: { a?: boolean; b?: boolean } = {}): Generator<void, void, unknown> {
  const { nodes, at } = shoreNodes(c), N = nodes.slice(at[i0]!, at[i1]! + 1), off = (q: ShoreNode, d: number, y = q.y): V3 => [q.p[0] + q.m[0] * d, y, q.p[1] + q.m[1] * d], lo = c.sea - 3.2;
  const inB = (x: number, z: number, g = 0): boolean => SEIF_BASTIONS.some(b => Math.hypot(x - b[0], z - b[1]) < BASTION_R + g);
  for (let i = 0; i + 1 < N.length; i++) {
    const a = N[i]!, b = N[i + 1]!, A = off(a, SEA_OUT), B = off(b, SEA_OUT), L = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]), mx = (a.p[0] + b.p[0]) / 2, mz = (a.p[1] + b.p[1]) / 2;
    k.lod(0);
    upQuad(k, A, B, off(b, -SEA_IN), off(a, -SEA_IN), PAVE2, { grain: "slab" });
    k.quad([A[0], lo, A[2]], [B[0], lo, B[2]], B, A, STONE2, { grain: "ashlar" });
    // (the course of darker stone along its middle, the kerb on its inner edge)
    k.lod(1);
    for (const [d0, d1, col, up] of [[-1.7, -2.1, "#93825f", 0.012], [-SEA_IN + 0.35, -SEA_IN, EDGE, 0.012]] as const) upQuad(k, off(a, d0, a.y + up), off(b, d0, b.y + up), off(b, d1, b.y + up), off(a, d1, a.y + up), col);
    { const p = off(a, -SEA_IN), q = off(b, -SEA_IN); k.quad([q[0], q[1] - 0.45, q[2]], [p[0], p[1] - 0.45, p[2]], p, q, EDGE); }
    k.lod(0);
    // (and on inland, over the ground as it lies, till it's under the palace's own paving)
    for (const [d0, d1] of [[SEA_IN - 0.1, 7.6], [7.6, 10.6]] as const) { const g = (q: ShoreNode, d: number): V3 => { const p = off(q, -d); return [p[0], c.ground(p[0], p[2]) + 0.06, p[2]]; }, q = [g(a, d0), g(b, d0), g(b, d1), g(a, d1)] as const; if (q.every(v => v[1] > c.sea + 1.2)) upQuad(k, q[0], q[1], q[2], q[3], PAVE, { grain: "slab" }); }
    onWall(k, a.p, b.p, 0, () => { const n = Math.max(1, Math.round(L / 3)); for (let j = 0; j < n; j++) k.solid((j + 0.5) * L / n, (SEA_OUT - SEA_IN) / 2, L / n + 0.1, SEA_OUT + SEA_IN, lo, a.y + (b.y - a.y) * (j + 0.5) / n); });
    if (a.corner) k.place(a.p[0], 0, a.p[1], Math.atan2(a.m[0], a.m[1]), () => k.solid(0, (SEA_OUT - SEA_IN) / 2, 2.6, SEA_OUT + SEA_IN, lo, a.y));
    // the parapet: in lengths of a metre or so where a bastion's near, whole where not
    const d = SEA_OUT - 0.32, n = inB(mx, mz, L) ? Math.max(1, Math.ceil(L / 0.8)) : 1, on = (t: number): V3 => { const p = off(a, d), q = off(b, d); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; };
    for (let j = 0; j < n; j++) {
      const p = on(j / n), q = on((j + 1) / n);
      if (inB(p[0], p[2], -0.35) && inB(q[0], q[2], -0.35)) continue;
      onWall(k, [p[0], p[2]], [q[0], q[2]], 0, l => {
        const y = Math.min(p[1], q[1]);
        k.lod(0); k.box(l / 2, y - 0.1, 0, l + 0.04, 1.1, 0.42, STONE, { grain: "ashlar" }); k.box(l / 2, y + 1.0, 0, l + 0.04, 0.16, 0.6, EDGE);
        k.solid(l / 2, 0, l + 0.06, 0.5, y - 0.1, y + 1.16);
        if (n === 1) { k.lod(1); for (let e = 0; e < 3; e++) k.box((e + 0.5) * l / 3, y + 1.16, 0, 0.9, 0.42, 0.42, STONE, { grain: "ashlar" }); k.lod(0); }
      });
    }
    { const p = on(0); if (!inB(p[0], p[2], 0.2)) k.place(p[0], p[1], p[2], Math.atan2(a.m[0], a.m[1]), () => { k.box(0, -0.2, 0, 0.75, 1.6, 0.75, STONE2, { grain: "ashlar" }); k.lod(1); k.box(0, 1.4, 0, 0.95, 0.18, 0.95, EDGE); k.lod(0); k.solid(0, 0, 0.75, 0.75, -0.2, 1.5); }); }
    // lamps on the walk's sea side, a bench between looking out
    onWall(k, a.p, b.p, 0, () => {
      const y = (a.y + b.y) / 2;
      if (i % 3 === 1 && !inB(mx, mz, 1)) lamp(k, c.life, L / 2, 1.5, 4.6, y, "#2b2b2b");
      if (i % 3 === 2 && !inB(mx, mz, 2)) { k.place(L / 2, y, -3.6, 0, () => props.bench(k)); hang(k, c.life, "sit", L / 2, -3.6, 0, 2, 1, y); }
      if (i % 5 === 3) hang(k, c.life, "stroll", L / 2, -1, 0, 3, 1.6, y);
    });
    if (i % 2) yield;
  }
  // (a wall across each end that isn't another site's)
  for (const [q, on, e] of [[N[0]!, cap.a, -1], [N[N.length - 1]!, cap.b, 1]] as const) if (on) {
    const p = off(q, SEA_OUT), r = off(q, -SEA_IN), [u, v] = e > 0 ? [p, r] : [r, p];
    onWall(k, [u[0], u[2]], [v[0], v[2]], 0, l => { k.lod(0); k.quad([0, lo, 0], [l, lo, 0], [l, q.y, 0], [0, q.y, 0], STONE2, { grain: "ashlar" }); k.box(l / 2, q.y - 0.05, -0.26, l, 1.05, 0.42, STONE, { grain: "ashlar" }); k.box(l / 2, q.y + 1.0, -0.26, l + 0.1, 0.16, 0.6, EDGE); k.solid(l / 2, -0.26, l, 0.5, q.y - 0.1, q.y + 1.16); });
  }
  yield;
  for (const [x, z] of bastions) {
    const near = nodes.filter(q => Math.hypot(q.p[0] - x, q.p[1] - z) < BASTION_R + 7).map(q => q.y), y = Math.max(...near) + 0.05, n = 36, ring = ngon(x, z, BASTION_R, n);
    deck(k, ring, y, c.sea - 3.4, PAVE2, STONE2, "slab");
    // (the parapet round its outer side only: open to the walk behind)
    const sea = Array.from({ length: n }, (_, i) => { const t = (i + 0.5) / n * TAU; return !behindParapet(x + Math.sin(t) * BASTION_R, z + Math.cos(t) * BASTION_R); }), walled = sea.map((v, i) => v || (sea[(i + 1) % n]! && sea[(i + n - 1) % n]!));
    eachEdge(k, ring, y, L => { k.lod(0); k.box(L / 2, -0.1, -0.25, L + 0.08, 1.1, 0.5, STONE, { grain: "ashlar" }); k.box(L / 2, 1.0, -0.25, L + 0.08, 0.16, 0.66, EDGE); k.solid(L / 2, -0.25, L + 0.06, 0.5, 0, 1.16); }, i => walled[i]!);
    k.lod(1);
    for (let i = 0; i < n; i += 3) { const t = i / n * TAU, px = x + Math.sin(t) * (BASTION_R - 0.25), pz = z + Math.cos(t) * (BASTION_R - 0.25); if (walled[i] && walled[(i + n - 1) % n]) k.box(px, y + 1.16, pz, 0.85, 0.42, 0.45, STONE, { grain: "ashlar", yaw: t }); }
    // (a compass of darker stone in the paving, the flag at its middle)
    for (const [r0, r1, col] of [[7.4, 7.0, "#93825f"], [3.0, 2.6, "#93825f"]] as const) turned(k, x, y + 0.014, z, [[r0, 0], [r1, 0]], 32, col);
    for (let i = 0; i < 8; i++) { const t = i / 8 * TAU, sx = Math.sin(t), cz = Math.cos(t), w = i % 2 ? 0.45 : 0.7; k.tri([x + sx * 2.6 + cz * w, y + 0.016, z + cz * 2.6 - sx * w], [x + sx * (i % 2 ? 5.4 : 6.8), y + 0.016, z + cz * (i % 2 ? 5.4 : 6.8)], [x + sx * 2.6 - cz * w, y + 0.016, z + cz * 2.6 + sx * w], "#a18f6b", { both: true }); }
    k.lod(0);
    turned(k, x, y, z, [[1.3, 0], [1.3, 0.35], [0.9, 0.35], [0.9, 0.7], [0, 0.71]], 12, EDGE, { grain: "stone" }); k.solid(x, z, 2.0, 2.0, y, y + 0.7);
    k.place(x, y + 0.7, z, 0, () => props.flagpole(k, 11));
    for (const e of [-1, 1]) { const px = x + e * 6.2, pz = z + 1; lamp(k, c.life, px, pz, 4.6, y, "#2b2b2b"); }
    hang(k, c.life, "stroll", x, z + 5, 0, 4, 2.6, y); hang(k, c.life, "chat", x + 4.5, z - 4.5, 0, 3, 1.2, y);
    yield;
  }
}

/** the middle block (the cabinet's), and the lawns and long hedges before it down to the Gulf Road */
function* seifMid(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const g = c.ground, life = c.life;
  turf(k, c, SEIF_MID, PAVE, 0.05, 12, "slab");
  yield;
  const blocks: Rect[] = [
    [-168, -178, -142, -130, 12], [-124, -178, -100, -120, 12], [-142, -153, -124, -140, 9], [-155, -140, -112, -104, 15], [-142, -104, -116, -75, 11],
    [-155, -66, -133, -44, 9.4], [-120, -66, -98.5, -44, 9.4],
  ];
  yield* paleBlocks(k, c, blocks, { bay: 4.8, floors: 3, glass: "#3b4c5c" });
  yield* foundation(k, c, blocks, SEIF_MID, [[-139, -77, -119, -28]], 2200);
  iwan(k, c, -129, -71, g(-129, -72), 15, 13, 5, 0, true);
  yield;
  turf(k, c, box4(-133, -66, -120, -30), "#ded4c0", 0.12, 20, "slab"); groundJoints(k, c, box4(-133, -66, -120, -30), 2.6, "#bdb196", 0.15);
  groundJoints(k, c, box4(-169, -112, -97, 7.9), 11, "#a89a7d", 0.073, 0.5); // (as far as the great lawn: none under the grass)
  // the long parterres: hedges in steps, one inside the other
  for (const [x0, x1] of [[-166, -133], [-130, -99]] as const) {
    const r = box4(x0, -28, x1, -2); turf(k, c, r, LAWN, 0.115, 18, "grass");
    for (let i = 0; i < 3; i++) { const d = i * 3.4 + 0.6, y = g((x0 + x1) / 2, -15); for (const [a, b] of [[[x0 + d, -28 + d], [x0 + d, -2 - d]], [[x0 + d + 0.5, -2 - d], [x1 - d - 0.5, -2 - d]], [[x1 - d, -2 - d], [x1 - d, -28 + d]], [[x1 - d - 0.5, -28 + d], [x0 + d + 0.5, -28 + d]]] as [P2, P2][]) hedgeRow(k, a, b, y, 0.6 + i * 0.35, 0.9, i % 2 ? "#5b8138" : HEDGE, i === 1 ? BED : undefined, i === 0); }
    yield;
  }
  // the great lawn to the road, trees along it, the wall at the pavement
  turf(k, c, [[-168, 8], [-168, 50], [-140, 49], [-99, 49], [-99, 8]], LAWN, 0.115, 18, "grass");
  for (let i = 0; i < 9; i++) { palm(k, -165 + i * 8, 46.6, 7.4 + (i % 3) * 0.7, 1300 + i, g(-165 + i * 8, 46.6)); if (i % 2) tree(k, -161 + i * 8, 14, 1320 + i, "shade", g(-161 + i * 8, 14)); }
  for (let i = 0; i < 4; i++) lamp(k, life, -160 + i * 18, 2.6, 4.4, g(-160 + i * 18, 2.6), "#2b2b2b");
  hang(k, life, "stroll", -126, -40, 0, 4, 4);
  yield;
  palaceWall(k, c, [[-169.8, 54], [-140, 53], [-96, 53.4]]);
  yield;
  for (const [i, [x, z]] of scatter(box4(-168, -232, -120, -184), 11, 41).entries()) if (inRing(x, z, SEIF_MID)) { if (i % 3) tree(k, x, z, 1360 + i, "shade", g(x, z)); else palm(k, x, z, 7.5, 1360 + i, g(x, z)); }
  turf(k, c, [[-146.4, -180.4], [-99, -180.4], [-99, -254], [-106.4, -254], [-107.6, -230.4]], LAWN2, 0.105, 12, "grass");
  yield* seaWall(k, c, 3, 5, []);
}

/** the west: the great hall with its two lanterns, the halls before it, the cross-shaped pool and the long pools on the gate pavilion's axis, the lawns */
function* seifWest(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const g = c.ground, life = c.life;
  turf(k, c, SEIF_WEST, PAVE, 0.05, 18, "slab");
  yield;
  const blocks: Rect[] = [
    [-278, -135, -252, -98, 13], [-208, -140, -180, -100, 13], [-252, -128, -208, -112, 9], [-238, -100, -213, -84, 9], [-268, -98, -258, -66, 7.6], [-200, -100, -188, -62, 7.6], [-272, -62, -240, -36, 9.4], [-205, -62, -178, -38, 9.4], [-240, -48, -205, -37, 6.4],
  ], hall: Rect[] = [[-333, -190, -283, -96, 16.5]];
  yield* paleBlocks(k, c, blocks, { bay: 5.2, glass: "#41525c" });
  // (the gardens behind them, along the sea walk: clipped beds and shade trees, a broad paved court between)
  for (let i = 0; i < 4; i++) { parterre(k, c, -249 + i * 19, -176, -234 + i * 19, -163, { trees: 4, seed: 1660 + i * 9, palms: i % 2 === 1, bed: i % 2 ? "#d9a13a" : BED }); yield; }
  for (const [x0, z0, x1, z1] of [[-249, -158, -212, -145], [-176.6, -176, -171, -140]] as const) { turf(k, c, box4(x0, z0, x1, z1), LAWN2, 0.115, 14, "grass"); for (const [i, [x, z]] of scatter(box4(x0, z0, x1, z1), 7.5, 91).entries()) tree(k, x, z, 1700 + i, i % 3 ? "shade" : "garden", g(x, z)); yield; }
  groundJoints(k, c, [[-250, -183], [-250, -140], [-171, -140], [-171, -183]], 9.5, "#a89a7d", 0.065, 0.5);
  // the great hall: tall, five pointed arches in its porch, two eight-sided lanterns on its roof
  const hy = g(-308, -100);
  yield* paleBlocks(k, c, hall, { bay: 7.8, kind: "pointed", floors: 2, w: 3.2 });
  for (const [x, z, r] of [[-313, -150, 10], [-312, -118, 9]] as const) {
    const oct = ngon(x, z, r, 8, Math.PI / 8), y = hy + 16;
    eachEdge(k, oct, y, L => archWall(k, 0, L, 0, 5, STONE, { n: 2, w: L * 0.3, sill: 0.9, spring: 3.0, kind: "pointed", deep: 0.4, back: "#d9b86a", night: 0.9, seg: 5, trim: 0.14, trimCol: "#f6f2e7" }));
    k.lod(0); turned(k, x, y + 5, z, [[r + 0.7, 0], [r + 0.7, 0.4], [r * 0.6, 2.2], [0.1, 3.4]], 8, "#c8bfa9", undefined, Math.PI / 8);
    k.lod(1); k.beam(x, y + 8.3, z, x, y + 10.2, z, 0.14, GOLD); k.lod(0);
  }
  onWall(k, [-331, -88], [-285, -88], 0, L => {
    archWall(k, 0, L, hy - 1, hy + 12.4, STONE, { n: 5, w: 6.2, spring: 6.4, kind: "pointed", deep: 1.4, open: true, trim: 0.5, trimCol: "#f6f2e7", out: 0.12, seg: 10 }); coping(k, L, hy + 12.4, "#f0eadb", 0.4, 0.2, 0.6);
    ringFill(k, box4(0, -8, L, 0), hy + 12.3, "#d9d2c1"); ringFill(k, box4(0, -8, L, -1.4), hy + 11.8, "#c9b48c", { down: true, night: 0.25 });
    for (const x of [0, L]) k.quad([x, hy - 1, -8], [x, hy - 1, 0], [x, hy + 12.4, 0], [x, hy + 12.4, -8], STONE, { both: true });
    for (let i = 0; i < 5; i += 2) k.lampLight(life.lamps, (i + 0.5) * L / 5, hy + 6, -4);
    hang(k, life, "stroll", L / 2, 5, 0, 6, 4, hy);
  });
  yield;
  yield* foundation(k, c, [...blocks, ...hall], SEIF_WEST, [[-334, -98, -282, -80], [-318, -70, -283, 60]], 2400);
  // the water: a cross-shaped pool before the hall, two long ones on the axis to the gate, a star, the pair among trellises
  const wy = g(-300, -60);
  basin(k, [[-304, -88 + 3], [-304, -83], [-315, -83], [-315, -77], [-304, -77], [-304, -72], [-296, -72], [-296, -77], [-285, -77], [-285, -83], [-296, -83], [-296, -85]], wy, 0.5, "#2f9f86"); jet(k, -300, wy + 0.4, -80, 4, 0, 0.5);
  basin(k, box4(-301, -58, -291, -25), wy, 0.5); basin(k, box4(-299, -17, -289, 4), g(-294, -6), 0.5);
  for (let i = 0; i < 6; i++) jet(k, -296, wy + 0.4, -55 + i * 5.4, 2.2, i / 6, 0.4);
  for (let i = 0; i < 3; i++) jet(k, -294, g(-294, -6) + 0.4, -13 + i * 6.4, 2.2, i / 3, 0.4);
  for (const x0 of [-232, -209]) { basin(k, box4(x0, -20, x0 + 6, 0), g(x0 + 3, -10), 0.5); for (let i = 0; i < 3; i++) jet(k, x0 + 3, g(x0 + 3, -10) + 0.4, -16 + i * 6, 1.8, i / 3, 0.3); }
  yield;
  // lawns, hedges and trees between them
  for (const r of [box4(-337.5, -80, -319, -26), box4(-282, -30, -246, 12), box4(-196, -32, -172, 6), box4(-337.5, -20, -322, 14)]) { turf(k, c, r, LAWN2, 0.115, 18, "grass"); for (const [i, [x, z]] of scatter(r, 11, 55 + Math.round(r[0]![0])).entries()) { if (i % 4 === 0) palm(k, x, z, 7.2, 1500 + i, g(x, z)); else tree(k, x, z, 1500 + i, i % 2 ? "shade" : "garden", g(x, z)); } yield; }
  for (const [x0, x1] of [[-250, -171]] as const) {
    const r: P2[] = [[x0, 18], [x0, 51], [x1, 51], [x1, 18]]; turf(k, c, r, LAWN, 0.115, 18, "grass");
    const y = g((x0 + x1) / 2, 34);
    for (let i = 0; i < 3; i++) { const d = 2 + i * 4; hedgeRow(k, [x0 + d, 20 + i * 3], [x1 - d, 20 + i * 3], y, 0.6 + i * 0.3, 1, i % 2 ? "#5b8138" : HEDGE, i === 2 ? BED : undefined, i === 0); }
    for (let x = x0 + 4; x < x1 - 2; x += 9) palm(k, x, 48.6, 7.2 + ((x * 7) % 3) * 0.4, 1600 + Math.round(x), g(x, 48.6));
    yield;
  }
  // the gate pavilion on the Gulf Road: two arcaded arms round a forecourt, the tall arch between them
  const py = g(-292, 40), PH = 8;
  for (const [x0, z0, x1, z1] of [[-326, 17, -311, 57], [-275, 17, -260, 57]] as const) yield* paleBlocks(k, c, [[x0, z0, x1, z1, PH]], { bay: 5, kind: "pointed", floors: 1, w: 2.6, glass: "#4a4038" });
  yield* paleBlocks(k, c, [[-311, 47, -299, 57, PH], [-285, 47, -275, 57, PH]], { bay: 5, kind: "pointed", floors: 1, w: 2.6, glass: "#4a4038" });
  k.place(-299, 0, 58, 0, () => {
    const W = 14, H = 13.4, D = 11.6;
    archWall(k, 0, W, py - 1, py + H, STONE, { n: 1, w: 7.6, spring: 6, kind: "pointed", deep: D, open: true, trim: 0.6, trimCol: "#f6f2e7", out: 0.15, seg: 12 });
    k.lod(0); ringFill(k, box4(0, -D, W, 0), py + H, "#d9d2c1"); for (const x of [-0.02, W + 0.02]) k.quad([x, py - 1, -D], [x, py - 1, 0], [x, py + H, 0], [x, py + H, -D], STONE, { both: true });
    merlons(k, W, py + H, STONE, { h: 1.2, edge: "#f6f2e7" }); k.place(W, 0, -D, Math.PI, () => merlons(k, W, py + H, STONE, { h: 1.2, edge: "#f6f2e7" }));
    k.lampLight(life.lamps, W / 2, py + 6, -4); k.lampLight(life.lamps, W / 2, py + 6, 1.4);
    k.lod(1); for (let j = 0; j < 14; j++) k.box(W / 2 - 3.7 + j * 0.57, py, -1.2, 0.07, 4.6, 0.07, "#2a2018"); for (const y of [0.4, 2.4, 4.4]) k.box(W / 2, py + y, -1.2, 7.5, 0.14, 0.1, "#8a6a2f"); k.solid(W / 2, -1.2, 7.5, 0.3, py, py + 4.6);
    k.lod(0);
  });
  turf(k, c, box4(-310, 17, -276, 46.8), "#ded4c0", 0.12, 20, "slab"); groundJoints(k, c, box4(-310, 17, -276, 46.8), 3.4, "#bdb196", 0.15); groundJoints(k, c, box4(-332, -88, -286, -60), 3.4, "#b9ad93", 0.075); groundJoints(k, c, box4(-338, -60, -172, 17), 11, "#a89a7d", 0.065, 0.5); groundJoints(k, c, box4(-318, -58, -302, 16), 4, "#b9ad93", 0.075); groundJoints(k, c, box4(-288, -58, -283, 16), 2.5, "#b9ad93", 0.075);
  for (const x of [-306, -280]) { k.place(x, g(x, 30), 30, 0, () => props.flagpole(k, 12)); lamp(k, life, x, 22, 4.6, g(x, 22), "#2b2b2b"); }
  hang(k, life, "stroll", -293, 34, 0, 5, 5); hang(k, life, "wait", -299, 61, 0, 2, 1);
  yield;
  palaceWall(k, c, [[-339.5, 59.4], [-330, 59.4], [-327, 56.6]]); yield; palaceWall(k, c, [[-259.6, 56.6], [-200, 56.4], [-170.4, 54.2]]);
  yield;
  yield* seaWall(k, c, 5, 10, [SEIF_BASTIONS[1]!]);
  // the harbour's boats: the launches at the wall, an old dhow
  const S = c.sea; for (const [i, [x, z, a]] of ([[-300, -212.5, 1.5], [-322, -214, -1.6]] as const).entries()) if (c.coast(x, z) < -4) k.place(x, S, z, a, () => { craft(k, [118, 125][i]!); k.solid(0, 0, 4.4, 17, -1, 1.3); });
  if (c.coast(-215, -205) < -4) k.place(-215, S, -205, 0.02, () => { props.dhow(k); k.solid(0, 0, 15, 4.2, -1, 2.3); });
}

/** the west court, beyond the great hall: a square of ranges with light courts between them, two broad halls either side of a pool, a pergola, the star-shaped fountain, lawns down to the road, the plain wall and side gate on the west */
function* seifCourt(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const g = c.ground, life = c.life;
  turf(k, c, SEIF_COURT, PAVE, 0.05, 18, "slab");
  yield;
  const court: Rect[] = [
    [-443, -135, -345, -118, 9.4], [-443, -118, -430, -96, 9.4], [-410, -118, -403, -96, 9.4], [-383, -118, -376, -96, 9.4], [-354, -118, -345, -96, 9.4], [-443, -96, -345, -90, 9.4],
    [-432, -90, -407, -50, 13], [-371, -92, -348, -52, 13], [-432, -50, -400, -27, 7.6], [-376, -50, -348, -27, 7.6], [-400, -34, -376, -27, 6],
  ];
  // the west court: a square of ranges with light courts, two broad halls either side of a pool
  yield* paleBlocks(k, c, court, { bay: 5, glass: "#41525c" });
  yield* foundation(k, c, court, SEIF_COURT, [[-398.6, -81, -379.4, -57], [-434, -27.5, -346, -19]], 2600);
  groundJoints(k, c, box4(-406, -89, -372, -51), 4.8, "#a89a7d", 0.15, 0.35);
  for (const [x, z] of [[-399, -69], [-379, -69]] as const) for (const e of [-1, 1]) { const zz = z + e * 6; k.place(x, g(x, zz) + 0.12, zz, x < -389 ? Math.PI / 2 : -Math.PI / 2, () => props.bench(k)); hang(k, life, "sit", x, zz, x < -389 ? Math.PI / 2 : -Math.PI / 2, 2, 1, g(x, zz) + 0.12); }
  const cy = g(-389, -70);
  turf(k, c, box4(-406, -89, -372, -51), "#ded4c0", 0.12, 20, "slab"); basin(k, box4(-396, -78, -382, -60), cy); jet(k, -389, cy + 0.35, -69, 2.6, 0.3, 0.3);
  for (const [x, z] of [[-402, -84], [-376, -84], [-402, -55], [-376, -55]] as const) palm(k, x, z, 7, 1400 - x, cy);
  yield;
  // white beams of a pergola along its south side (thick, a little apart, on stone piers)
  for (let i = 0; i < 11; i++) { const x = -430 + i * 8, y = g(x, -23); k.lod(0); k.box(x, y - 0.5, -23.4, 0.8, 3.7, 0.8, STONE); k.solid(x, -23.4, 0.8, 0.8, y - 0.5, y + 3.2); k.lod(1); for (let j = 0; j < 4; j++) k.box(x + j * 2, y + 3.55, -24.6, 0.5, 0.5, 5, "#f4f0e4"); k.lod(0); k.box(x + (i < 10 ? 4 : 0), y + 3.2, -23.4, i < 10 ? 8 : 0.8, 0.35, 0.6, "#f4f0e4"); }
  yield;
  const sy = g(-377, -4); basin(k, Array.from({ length: 16 }, (_, i) => { const a = i / 16 * TAU, r = i % 2 ? 5.4 : 7.6; return [-377 + Math.sin(a) * r, -4 + Math.cos(a) * r] as P2; }), sy, 0.5); jet(k, -377, sy + 0.4, -4, 4.6, 0.5, 0.5);
  yield;
  for (const r of [box4(-440, -20, -392, 14), box4(-362, -20, -341.5, 14)]) { turf(k, c, r, LAWN2, 0.115, 18, "grass"); for (const [i, [x, z]] of scatter(r, 11, 55 + Math.round(r[0]![0])).entries()) { if (i % 4 === 0) palm(k, x, z, 7.2, 1800 + i, g(x, z)); else tree(k, x, z, 1800 + i, i % 2 ? "shade" : "garden", g(x, z)); } yield; }
  for (const [x0, x1] of [[-443, -394], [-392, -342]] as const) {
    turf(k, c, [[x0, 18], [x0, 51], [x1, 51], [x1, 18]], LAWN, 0.115, 18, "grass");
    const y = g((x0 + x1) / 2, 34);
    for (let i = 0; i < 3; i++) { const d = 2 + i * 4; hedgeRow(k, [x0 + d, 20 + i * 3], [x1 - d, 20 + i * 3], y, 0.6 + i * 0.3, 1, i % 2 ? "#5b8138" : HEDGE, i === 2 ? BED : undefined, i === 0); }
    for (let x = x0 + 4; x < x1 - 2; x += 9) palm(k, x, 48.6, 7.2 + ((x * -7) % 3) * 0.4, 1900 - Math.round(x), g(x, 48.6));
    yield;
  }
  for (const [x, z] of [[-393, 30], [-385, 4], [-369, 4], [-418, -22.2]] as const) lamp(k, life, x, z, 4.6, g(x, z), "#2b2b2b");
  hang(k, life, "stroll", -385, -8, 0, 4, 2, g(-385, -8)); hang(k, life, "chat", -368, 8, 0, 3, 1.4, g(-368, 8));
  palaceWall(k, c, [[-445.4, 59.4], [-339.5, 59.4]]); yield;
  palaceWall(k, c, [[-445.4, -151], [-445.4, -77]], { plain: true }); palaceWall(k, c, [[-445.4, -67], [-445.4, 59]], { plain: true }); gatePosts(k, c, -445.4, -72, 7.4, -Math.PI / 2);
  yield;
  yield* seaWall(k, c, 10, SEIF_SHORE.length - 1, [SEIF_BASTIONS[2]!], { b: true });
}

// ---- Seif Square --------------------------------------------------------------------------------------------------------------

/** the monument in the middle of the roundabout: a square stone gateway with the palace's words over it, four low arches flying from it into the lawn, water running down a fan of broad steps */
function* seifSquare(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const g = c.ground, life = c.life, y = g(15, 112), PALE = "#e6d9bd";
  turf(k, c, SEIF_ISLAND, LAWN, 0.105, 9, "grass");
  // the pavement round its south and east, the strip of palms along the north
  turf(k, c, [[-14, 89.4], [-19, 93], [60, 93], [55, 89.4]], PAVE2, 0.15, 9, "pave"); turf(k, c, [[-1, 128.8], [6, 131.6], [24, 133.3], [41, 131.4], [47, 128.8]], PAVE2, 0.15, 9, "pave");
  yield;
  k.place(15, y, 111, 0, () => {
    const B = 1.8, W = 6.6, D = 4.2, H = 4.6, m = W / 2;
    // the gateway on its base
    k.lod(0);
    k.box(0, -0.8, 0, W, B + 0.8, D, PALE); k.solid(0, 0, W, D, -0.8, B);
    k.place(-m, B, D / 2, 0, () => archWall(k, 0, W, 0, H, PALE, { n: 1, w: 3.4, spring: 2.7, kind: "flat", deep: D, open: true }));
    for (const s of [-1, 1]) k.quad([s * m, 0, s * D / 2], [s * m, 0, -s * D / 2], [s * m, B + H, -s * D / 2], [s * m, B + H, s * D / 2], PALE);
    ringFill(k, box4(-m, -D / 2, m, D / 2), B + H, "#d9ccb0"); ringFill(k, box4(-1.7, -D / 2, 1.7, D / 2), B + 2.7, "#cfc09f", { down: true, night: 0.3 });
    for (const [z, a] of [[D / 2 + 0.04, 0], [-D / 2 - 0.04, Math.PI]] as const) { k.sign(0, B + 3.55, z, 4.6, 0.95, { ar: "لو دامت لغيرك ما اتصلت إليك", style: "plate", bg: "#e6d9bd", fg: "#33291f" }, { night: 0.4, yaw: a }); k.sign(0, B + 2.95, z, 1.1, 0.42, { ar: "١٣٣٧", style: "plate", bg: "#e6d9bd", fg: "#33291f" }, { night: 0.4, yaw: a }); }
    k.lod(1);
    for (const x of [-2.6, 2.6]) for (let i = 1; i < 4; i++) k.quad([x - 0.7, B + i * 1.15, D / 2 + 0.01], [x + 0.7, B + i * 1.15, D / 2 + 0.01], [x + 0.7, B + i * 1.15 + 0.04, D / 2 + 0.01], [x - 0.7, B + i * 1.15 + 0.04, D / 2 + 0.01], "#cbbc9b");
    k.lod(0);
    // the water falling through it, and down the steps
    for (const x of [-0.9, 0, 0.9]) jet(k, x, B + 0.05, -0.6, 2.1, x + 0.5, 0.25);
    const fan = (t: number): number => 1.7 + 6.6 * t ** 1.5;
    for (let i = 0; i < 4; i++) {
      const t0 = i / 4, t1 = (i + 1) / 4, z0 = D / 2 + t0 * 14, z1 = D / 2 + t1 * 14, yy = B - 0.15 - i * 0.46, w0 = fan(t0), w1 = fan(t1);
      k.quad([-w1, yy - 0.16, z1], [w1, yy - 0.16, z1], [w0, yy, z0], [-w0, yy, z0], "#d9c49a", { gloss: 0.5 });
      k.quad([-w1, yy - 0.46, z1], [w1, yy - 0.46, z1], [w1, yy - 0.16, z1], [-w1, yy - 0.16, z1], "#c9b083");
      k.quad([-w1 * 0.8, yy - 0.13, z1 - 0.05], [w1 * 0.8, yy - 0.13, z1 - 0.05], [w0 * 0.8, yy + 0.03, z0 + 0.05], [-w0 * 0.8, yy + 0.03, z0 + 0.05], "#cfe3e2", { gloss: 0.9, night: 0.15 });
      k.solid(0, (z0 + z1) / 2, w0 * 2, z1 - z0, -0.8, yy - 0.08);
      // (its sides: sloping walls of the same stone)
      for (const s of [-1, 1]) { k.beam(s * (w0 + 0.2), yy + 0.1, z0, s * (w1 + 0.2), yy - 0.36, z1, 0.5, PALE, { tall: 1.3 }); }
    }
    // the state's emblem in a disc on the second step
    k.place(0, B - 0.55, D / 2 + 7.6, 0, () => { turned(k, 0, 0, 0, [[1.4, 0], [1.4, 0.32]], 16, PALE); turned(k, 0, 0.32, 0, [[1.4, 0], [1.2, 0.02]], 16, GOLD); turned(k, 0, 0.34, 0, [[1.2, 0], [0, 0.02]], 16, "#4aa3c9"); k.lod(1); k.quad([-0.7, 0.37, 0.5], [0.7, 0.37, 0.5], [0.5, 0.37, 0.15], [-0.5, 0.37, 0.15], "#6b4a2a"); k.quad([-0.05, 0.375, 0.2], [0.55, 0.375, 0.1], [0.05, 0.375, -0.75], [-0.05, 0.375, -0.75], "#f6f3ea"); k.quad([-0.8, 0.372, 0.95], [0.8, 0.372, 0.95], [0.8, 0.372, 0.72], [-0.8, 0.372, 0.72], "#c8242b"); k.lod(0); });
  });
  yield;
  // the four arches: broad flat ribs springing from the gateway's top, down to the grass, on a leg half way
  for (const [bx, bz, ex, ez, bend] of [[11.7, 110, -2, 100.6, 3], [11.7, 112, -5, 127, -5], [18.3, 110, 39, 99.6, -2], [18.3, 112, 39, 118.6, 2.5]] as const) {
    const top = y + 4.5, foot = g(ex, ez) - 0.3, n = 12, mx = (bx + ex) / 2, mz = (bz + ez) / 2, dx = ex - bx, dz = ez - bz, L = Math.hypot(dx, dz);
    const at = (t: number): V3 => { const q = 4 * t * (1 - t) * bend * 0.5; return [bx + dx * t - dz / L * q, foot + (top - foot) * (1 - t ** 2.1), bz + dz * t + dx / L * q]; };
    k.lod(0);
    for (let i = 0; i < n; i++) { const a = at(i / n), b = at((i + 1) / n); k.beam(a[0], a[1] - 0.45, a[2], b[0], b[1] - 0.45, b[2], 0.62, "#e9e1cf", { tall: 0.9 }); }
    const s = at(0.52); k.box(s[0], g(s[0], s[2]) - 0.3, s[2], 0.75, s[1] - g(s[0], s[2]) - 0.3, 0.75, "#e9e1cf", { yaw: Math.atan2(dx, dz) }); k.solid(s[0], s[2], 0.75, 0.75, y - 1, s[1] - 0.6);
    const e = at(0.9); k.solid(e[0], e[2], 1.2, 1.2, y - 1, e[1] + 0.3);
    void mx; void mz;
  }
  yield;
  // two round basins with paths about them, palms, hedges in flower
  for (const x of [-11, 50]) {
    const gy = g(x, 105.4); turf(k, c, ngon(x, 105.4, 6.4, 20), "#e0d6c3", 0.17, 7, "slab"); basin(k, ngon(x, 105.4, 2.6, 12), gy, 0.55); jet(k, x, gy + 0.45, 105.4, 2.8, 0.2, 0.3);
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU; k.place(x + Math.sin(a) * 5.1, gy + 0.13, 105.4 + Math.cos(a) * 5.1, a + Math.PI, () => props.bench(k)); hang(k, life, "sit", x + Math.sin(a) * 5.1, 105.4 + Math.cos(a) * 5.1, a + Math.PI, 2, 1, gy + 0.13); }
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + 0.2; const px = x + Math.sin(a) * 9.6, pz = 105.4 + Math.cos(a) * 9.6; if (inRing(px, pz, SEIF_ISLAND) && Math.abs(px - 15) > 24) palm(k, px, pz, 7 + (i % 3), 1700 + i + x, g(px, pz)); }
    yield;
  }
  for (const [a, b] of [[[-1, 121.6], [5.4, 126]], [[24.6, 126], [36, 121.4]], [[1, 114.8], [6, 118]], [[23.6, 117.6], [31, 115.4]]] as [P2, P2][]) hedgeRow(k, a, b, y, 1.0, 2.2, "#4e7434", "#c8587f");
  for (let i = 0; i < 9; i++) palm(k, -15 + i * 8.8, 90.4, 7.6 + (i % 3) * 0.6, 1750 + i, g(-15 + i * 8.8, 90.4));
  for (let i = 0; i < 12; i++) hedgeRow(k, [2 + i * 3.4, 128], [5.1 + i * 3.4, 128], y, 0.45, 0.9, "#5b8a3c", undefined, false);
  for (const [x, z] of [[8, 130.2], [20, 130.6], [32, 130.6], [43, 128.4], [-14, 94], [44, 94]] as const) lamp(k, life, x, z, 4.6, g(x, z), "#2b2b2b");
  chained(k, [9, 131.2], [40, 131.2], g(20, 131.2) + 0.1, 5);
  for (const s of [-1, 1]) life.floods.push(k.toWorld(15 + s * 6, y + 1, 124).toArray() as V3);
}

export const SEIF_BUILDERS: Record<string, Builder> = { seifOld, seifNorth, seifMid, seifWest, seifCourt, seifSquare };
