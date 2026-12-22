/**
 * Seif Palace on the Gulf Road, on its real ground (the plan off the satellite picture, the look from
 * photographs): the old palace of sand-coloured brick with its swallow-tailed battlements, the great hall
 * and its tall portal, the clock tower with the golden dome, the gate under its inscription and the road
 * wing of ten tall arches (1961–63); behind it, on the reclaimed ground, the new palace of pale stone
 * round its courts, the canals and terraces on the old gate's axis, the halls and gardens to the west, the
 * gate pavilion, and the sea wall with its round bastions on the palace harbour (basins.ts: its water);
 * in front, the monument on Seif Square.
 *
 * One frame for all of it: the origin at the clock tower's foot, x along the Gulf Road (to the north-east),
 * z towards the road.
 */
import { type Kit } from "../kit/Kit";
import * as props from "../kit/lib/props";
import { inRing, moored, ringFill } from "../kit/lib/malls";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { hang, lamp, palm, tree } from "./siteBuildersExtra";
import { SEIF_GROUND, SEIF_ISLAND, SEIF_MID, SEIF_NORTH, SEIF_SHORE, SEIF_WEST } from "./sitesSouth";
import {
  archWall, band, box4, chained, coping, deck, eachEdge, groundJoints, hedgeRow, hip, jet, mass, merlons, ngon, onWall, ringWall, scatter, slab, steps, TAU, turf, turned, type ArchRow, type V3,
} from "./southParts";

type Builder = (k: Kit, c: SiteCtx) => void | Generator<void, void, unknown>;

const BRICK = "#bd9270", BRICK2 = "#a97e5e", EDGE = "#ece4d4", WINE = "#5a3024", STONE = "#e3d8bf", STONE2 = "#d2c4a6", PAVE = "#d3c7b0", PAVE2 = "#c2b49a", LAWN = "#6b9444", LAWN2 = "#5d8a3e", HEDGE = "#466a30", CANAL = "#39b3bd", GOLD = "#d8a53a", TEAL = "#1f7f8a", BED = "#b8466a";

// ---- the old palace's brickwork ---------------------------------------------------------------------------------

/** a palace wall `L` long looking +z from y0 to y1: its row of windows, its battlements */
function brickWall(k: Kit, L: number, y0: number, y1: number, row: Partial<ArchRow> & { n: number }, o: { crown?: number; band?: boolean; col?: string } = {}): void {
  const col = o.col ?? BRICK;
  archWall(k, 0, L, y0, y1, col, { w: 1.5, sill: 1.2, spring: 2.9, kind: "pointed", deep: 0.45, back: "#4a3a30", night: 0.45, gloss: 0.5, trim: 0.16, trimCol: EDGE, out: 0.05, seg: 6, glow: 0.12, ...row }); // (`glow`: floodlit from the ground at night)
  if (o.band !== false) { k.lod(1); slab(k, L / 2, y1 - 0.55, 0, L, 0.18, 0.08, BRICK2); k.lod(0); }
  if (o.crown !== 0) merlons(k, L, y1, col, { h: o.crown ?? 1.1, w: 0.95, gap: 0.5, edge: EDGE });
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
      k.lod(0); k.quad([0, y0 - 1.2, 0], [L, y0 - 1.2, 0], [L, y0, 0], [0, y0, 0], BRICK2);
      brickWall(k, L, y0, y0 + h, { ...row, n: Math.max(1, Math.round(L / bay)) }, { crown: o.crown });
    }, i => i === e);
    yield;
  }
}

/** the clock tower: a tall square shaft, battlements, the four dials in their blue-green frames, an open lantern under a golden dome */
function clockTower(k: Kit, c: SiteCtx, x: number, z: number, y: number): void {
  const W = 6.4, H = 29.5;
  k.place(x, y, z, 0, () => {
    k.lod(0);
    const shaft = box4(-W / 2, -W / 2, W / 2, W / 2);
    ringFill(k, shaft, H, "#cdbb9b");
    k.solid(0, 0, W, W, -1.5, H);
    eachEdge(k, shaft, 0, L => {
      k.quad([0, -1.5, 0], [L, -1.5, 0], [L, 20, 0], [0, 20, 0], BRICK, { night: 0.2 }); // (floodlit at night)
      // (a small balcony window of three arches under the battlements)
      archWall(k, 0, L, 20, H, BRICK, { n: 1, w: 0.01, spring: 0.02, kind: "flat", glow: 0.24, only: () => false });
      k.lod(1);
      slab(k, L / 2, 23.9, 0, 3.0, 3.0, 0.06, EDGE);
      for (const u of [-0.95, 0, 0.95]) { k.quad([L / 2 + u - 0.36, 24.7, 0.075], [L / 2 + u + 0.36, 24.7, 0.075], [L / 2 + u + 0.36, 26.1, 0.075], [L / 2 + u - 0.36, 26.1, 0.075], "#3a2a22", { night: 0.6 }); k.tri([L / 2 + u - 0.36, 26.1, 0.075], [L / 2 + u + 0.36, 26.1, 0.075], [L / 2 + u, 26.55, 0.075], "#3a2a22", { night: 0.6 }); }
      slab(k, L / 2, 23.5, 0, 3.4, 0.95, 0.62, "#f3eee2"); slab(k, L / 2, 23.2, 0, 2.9, 0.3, 0.4, EDGE);
      k.lod(2);
      for (const u of [-1.05, 0, 1.05]) { k.quad([L / 2 + u - 0.14, 23.98, 0.63], [L / 2 + u, 23.84, 0.63], [L / 2 + u + 0.14, 23.98, 0.63], [L / 2 + u, 24.12, 0.63], "#4a3a30"); }
      for (let i = 1; i < 26; i++) k.quad([0, i * 0.9, 0.012], [L, i * 0.9, 0.012], [L, i * 0.9 + 0.06, 0.012], [0, i * 0.9 + 0.06, 0.012], BRICK2);
      k.lod(1);
      slab(k, L / 2, H - 1.5, 0, L, 0.2, 0.1, BRICK2);
      k.lod(0);
      merlons(k, L, H, BRICK, { h: 1.3, w: 0.85, gap: 0.45, edge: EDGE });
    });
    // the clock stage
    const w2 = 4.0, y2 = H, h2 = 5.4, box = box4(-w2 / 2, -w2 / 2, w2 / 2, w2 / 2);
    ringFill(k, box, y2 + h2, "#cdbb9b");
    eachEdge(k, box, 0, L => {
      k.quad([0, y2, 0], [L, y2, 0], [L, y2 + h2, 0], [0, y2 + h2, 0], BRICK, { night: 0.28 });
      const m = L / 2, cy = y2 + 3.0;
      slab(k, m, cy - 1.62, 0, 3.24, 3.24, 0.07, TEAL, { gloss: 0.5 });
      const dial = Array.from({ length: 16 }, (_, i): V3 => { const a = i / 16 * TAU; return [m + Math.cos(a) * 1.32, cy + Math.sin(a) * 1.32, 0.1]; });
      for (let i = 0; i < 16; i++) k.tri([m, cy, 0.1], dial[i]!, dial[(i + 1) % 16]!, "#f7f3e6", { night: 1 });
      k.lod(1);
      slab(k, m, cy - 1.86, 0, 3.72, 0.24, 0.1, EDGE); slab(k, m, cy + 1.62, 0, 3.72, 0.24, 0.1, EDGE);
      for (const s of [-1, 1]) slab(k, m + s * 1.74, cy - 1.62, 0, 0.24, 3.24, 0.1, EDGE);
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, sx = Math.cos(a), sy = Math.sin(a), n = 0.055; k.quad([m + sx * 1.0 + sy * n, cy + sy * 1.0 - sx * n, 0.115], [m + sx * 1.22 + sy * n, cy + sy * 1.22 - sx * n, 0.115], [m + sx * 1.22 - sy * n, cy + sy * 1.22 + sx * n, 0.115], [m + sx * 1.0 - sy * n, cy + sy * 1.0 + sx * n, 0.115], "#1c2a30"); }
      // (ten past ten)
      for (const [a, len, n] of [[Math.PI * 5 / 6 - 0.08, 0.72, 0.085], [Math.PI / 6, 1.06, 0.06]] as const) { const sx = Math.cos(a), sy = Math.sin(a); k.quad([m + sy * n, cy - sx * n, 0.125], [m + sx * len + sy * n * 0.4, cy + sy * len - sx * n * 0.4, 0.125], [m + sx * len - sy * n * 0.4, cy + sy * len + sx * n * 0.4, 0.125], [m - sy * n, cy + sx * n, 0.125], "#14181b"); }
      k.lod(0);
      merlons(k, L, y2 + h2, BRICK, { h: 0.75, w: 0.55, gap: 0.3, edge: EDGE });
    });
    // the open lantern: eight little arches between slim piers, the dome over it
    const y3 = y2 + h2, oct = ngon(0, 0, 1.55, 8, Math.PI / 8);
    ringWall(k, oct, y3, y3 + 0.7, EDGE);
    eachEdge(k, oct, y3 + 0.7, L => archWall(k, 0, L, 0, 2.7, BRICK, { n: 1, w: L * 0.62, spring: 1.7, kind: "round", deep: 0.22, open: true, soft: true, seg: 4, trim: 0.09, trimCol: EDGE, out: 0.04 }));
    k.cyl(0, y3 + 0.7, 0, 0.42, 2.7, "#8d6a4f", { seg: 6, caps: false, night: 0.7 });
    turned(k, 0, y3 + 3.4, 0, [[1.5, 0], [1.85, 0.12], [1.85, 0.3], [1.42, 0.36]], 16, EDGE);
    turned(k, 0, y3 + 3.76, 0, [[1.3, 0], [1.5, 0.45], [1.46, 0.95], [1.12, 1.55], [0.6, 2.05], [0.2, 2.45], [0.05, 2.9]], 16, GOLD, { gloss: 0.9, night: 0.35 });
    k.beam(0, y3 + 6.5, 0, 0, y3 + 8.0, 0, 0.09, GOLD); k.ball(0, y3 + 7.1, 0, 0.17, GOLD, { seg: 6 });
    k.lod(0);
    for (const s of [-1, 1]) c.life.floods.push(k.toWorld(s * 5, 1, 5).toArray() as V3);
  });
}

/** a plain clipped garden plot: a low hedge round a lawn, another inside it, a flower bed at the middle */
function parterre(k: Kit, c: SiteCtx, x0: number, z0: number, x1: number, z1: number, o: { trees?: number; seed?: number; palms?: boolean; bed?: string } = {}): void {
  const r = box4(x0, z0, x1, z1), y = c.ground((x0 + x1) / 2, (z0 + z1) / 2);
  turf(k, c, r, LAWN, 0.1, 40);
  const w = x1 - x0, d = z1 - z0;
  for (const [a, b] of [[[x0 + 0.5, z0 + 0.5], [x0 + 0.5, z1 - 0.5]], [[x0 + 0.9, z1 - 0.5], [x1 - 0.9, z1 - 0.5]], [[x1 - 0.5, z1 - 0.5], [x1 - 0.5, z0 + 0.5]], [[x1 - 0.9, z0 + 0.5], [x0 + 0.9, z0 + 0.5]]] as [P2, P2][]) hedgeRow(k, a, b, y, 0.65, 0.8, HEDGE);
  if (w > 9 && d > 9) {
    const m = Math.min(w, d) * 0.26;
    k.lod(1);
    for (const [a, b] of [[[x0 + m, z0 + m], [x0 + m, z1 - m]], [[x0 + m + 0.35, z1 - m], [x1 - m, z1 - m]], [[x1 - m, z1 - m - 0.35], [x1 - m, z0 + m]], [[x1 - m - 0.35, z0 + m], [x0 + m + 0.35, z0 + m]]] as [P2, P2][]) onWall(k, a, b, y, L => k.box(L / 2, 0, 0, L, 0.5, 0.6, "#5b8138"));
    k.box((x0 + x1) / 2, y - 0.2, (z0 + z1) / 2, Math.max(1.5, w - m * 2 - 3), 0.5, Math.max(1.5, d - m * 2 - 3), o.bed ?? BED);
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
  mass(k, r, y - 1, y + 0.02, "#2a8f9a", 5);
}

// ---- the old palace -----------------------------------------------------------------------------------------------

function* seifOld(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const life = c.life, g = c.ground;
  turf(k, c, SEIF_GROUND, PAVE, 0.05, 14);
  yield;
  // the lawns along the road behind their clipped hedges, the drive to the gate and the paved forecourt between them
  const lawns: P2[][] = [
    [[-3, 54.5], [-3, 66], [0, 69], [7.5, 69.4], [7.5, 54.5]], [[20.5, 63.5], [20.5, 69.6], [40, 69.2], [60, 67], [80, 63.8], [84, 63]],
    [[-28.5, 52], [-29, 62.6], [-21, 65.2], [-16.8, 61], [-17.4, 52]], [[-58, 59.6], [-40, 62.2], [-31.5, 62.3], [-31, 59.6]], [[-95, 42], [-95, 52.6], [-81.5, 54], [-81.5, 42]],
  ];
  for (const r of lawns) turf(k, c, r, LAWN, 0.1, 9);
  for (const [a, b] of [[[-2.4, 66], [0.4, 68.6]], [[0.4, 68.7], [7, 69]], [[21, 69.2], [40, 68.8]], [[40, 68.8], [60, 66.6]], [[60, 66.6], [82, 63]], [[-28.4, 62.2], [-21.2, 64.6]], [[-21, 64.6], [-17.3, 60.8]], [[-57, 59.9], [-40, 62]], [[-40, 62], [-32, 62]], [[-94.6, 52.2], [-82, 53.6]]] as [P2, P2][]) hedgeRow(k, a, b, Math.min(g(...a), g(...b)), 0.95, 1.1, HEDGE);
  yield;
  // ---- the clock tower, and the great hall running from it to the road ----
  const y0 = g(-2, 0), yh = g(6, 30);
  clockTower(k, c, -2.8, 1.2, y0);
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
    k.lod(0); k.quad([0, yh - 1.2, 0], [L, yh - 1.2, 0], [L, yh, 0], [0, yh, 0], BRICK2);
    if (i === 1) {
      archWall(k, 0, L, yh, yh + PH, BRICK, { n: 1, w: 6.6, spring: 6.1, kind: "pointed", deep: 2.6, glow: 0.2, back: "#8d684c", trim: 0.45, trimCol: EDGE, out: 0.1, seg: 12 });
      k.lod(1);
      const m = L / 2;
      // (the panel round it, the doors, a lamp in the arch, small windows either side)
      for (const s of [-1, 1]) { slab(k, m + s * 5.2, yh + 0.4, 0, 0.22, 11.6, 0.1, BRICK2); for (const y of [2.2, 7.4]) { slab(k, m + s * 7.6, yh + y, 0, 1.1, 1.9, 0.05, EDGE); k.quad([m + s * 7.6 - 0.38, yh + y + 0.2, 0.06], [m + s * 7.6 + 0.38, yh + y + 0.2, 0.06], [m + s * 7.6 + 0.38, yh + y + 1.7, 0.06], [m + s * 7.6 - 0.38, yh + y + 1.7, 0.06], "#3a2a22", { night: 0.6 }); } }
      slab(k, m, yh + 12.0, 0, 10.6, 0.22, 0.1, BRICK2);
      k.box(m, yh, -2.5, 4.6, 5.0, 0.14, WINE); for (let j = 0; j < 4; j++) k.quad([m - 2.1 + j * 1.1, yh + 0.3, -2.41], [m - 1.2 + j * 1.1, yh + 0.3, -2.41], [m - 1.2 + j * 1.1, yh + 4.6, -2.41], [m - 2.1 + j * 1.1, yh + 4.6, -2.41], "#c9955a", { night: 0.8, gloss: 0.6 });
      k.beam(m, yh + 9.6, -1.2, m, yh + 7.8, -1.2, 0.05, "#2b2420"); k.box(m, yh + 6.9, -1.2, 0.7, 0.9, 0.7, "#ffd890", { night: 1 });
      k.lampLight(life.lamps, m, yh + 7.2, -0.8);
      k.lod(0);
      merlons(k, L, yh + PH, BRICK, { h: 1.25, w: 1.0, gap: 0.5, edge: EDGE });
    } else brickWall(k, L, yh, yh + PH, { n: 3, w: 1.1, sill: 8.6, spring: 10, back: "#3a2a22" }, { crown: 1.25 });
  });
  k.place(6.3, 0, pz1, 0, () => { deck(k, box4(-6, 0, 6, 3.4), yh + 0.3, yh - 0.8, "#d9cdb6", STONE2); steps(k, 0.01, yh + 0.3, yh, 1, 0.3, STONE2); });
  yield;
  // ---- the gate: a brick block with one great arch, the inscription over it, low walls and little arched windows either side ----
  const gy = g(-14, 50), G0 = -20.5, G1 = -8.2, GH = 8.6;
  k.place(0, 0, 51.6, 0, () => {
    const D = 5.2, m = (G0 + G1) / 2, W = G1 - G0;
    k.place(G0, 0, 0, 0, () => {
      archWall(k, 0, W, gy, gy + GH, BRICK, { n: 1, w: 6.8, spring: 2.9, kind: "pointed", deep: D, glow: 0.2, open: true, trim: 0.32, trimCol: EDGE, out: 0.1, seg: 12 });
      merlons(k, W, gy + GH, BRICK, { h: 1.5, w: 1.05, gap: 0.42, edge: EDGE });
    });
    k.lod(0);
    ringFill(k, box4(G0, -D, G1, 0), gy + GH, "#cdbb9b");
    for (const x of [G0, G1]) k.quad([x, gy - 1, -D], [x, gy - 1, 0], [x, gy + GH, 0], [x, gy + GH, -D], BRICK, { both: true });
    k.place(G1, 0, -D, Math.PI, () => merlons(k, W, gy + GH, BRICK, { h: 1.5, w: 1.05, gap: 0.42, edge: EDGE }));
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
    onWall(k, [b, 48.4], [a, 48.4], 0, L => { k.quad([0, gy - 0.6, 0], [L, gy - 0.6, 0], [L, gy + 5.2, 0], [0, gy + 5.2, 0], BRICK); });
    k.solid((a + b) / 2, 48.9, b - a, 1, gy - 1, gy + 5.4);
  }
  groundJoints(k, c, [[-16.4, 51.8], [-16.4, 61.4], [-20.6, 65.6], [-10, 68], [-3.4, 69], [-3.4, 53.2]], 2.4, "#b6a98f", 0.075); groundJoints(k, c, box4(-17, 40, -7, 46.2), 2.4, "#b6a98f", 0.075);
  hang(k, life, "wait", -7.6, 58, 0, 2, 1); hang(k, life, "stroll", -12, 62, 0, 5, 3); hang(k, life, "chat", 14, 65.4, 0, 4, 1.5);
  yield;
  // ---- the forecourt before the portal: paving, the star-shaped fountain, the flag ----
  turf(k, c, [[8, 53], [8, 64], [6, 70.4], [20, 70.8], [19, 64], [20, 53]], "#dcd2bf", 0.12, 9);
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
  brickBlock(k, 35.5, -33, 50, -17.2, yl, 6.6, 4, lw, { crown: 0.95 }); brickBlock(k, 31, -4, 40, 10, yl, 6.4, 4, lw, { crown: 0.95, skip: [0] }); brickBlock(k, 31, -31, 35.5, -20, yl, 5.4, 4.5, lw, { crown: 0, skip: [0, 2] });
  onWall(k, [16, 47.4], [32, 47.4], 0, L => { archWall(k, 0, L, yh - 0.8, yh + 6.4, BRICK, { n: 1, w: 3.0, spring: 3.4, kind: "pointed", deep: 0.5, back: "#5b3a2a", trim: 0.25, trimCol: EDGE, seg: 8 }); merlons(k, L, yh + 6.4, BRICK, { h: 0.95, edge: EDGE }); k.solid(L / 2, -0.4, L, 0.8, yh - 1, yh + 6.4); });
  yield;
  // ---- the road wing: ten tall arches over two floors of windows, a pale band and a row of dentils on top ----
  const RX0 = 32, RX1 = 97, RZ0 = 37, RZ1 = 61.6, ry = g(64, 58), RH = 10.2, IN = 3.4;
  mass(k, box4(RX0, RZ0, RX1, RZ1 - IN), ry - 1.2, ry + RH - 0.1, "#d8cbb0", 70);
  onWall(k, [RX0, RZ1], [RX1, RZ1], 0, L => {
    archWall(k, 1.6, L - 1.6, ry - 0.1, ry + RH, BRICK, { n: 10, w: 4.7, spring: 5.3, kind: "round", deep: 1.0, glow: 0.16, open: true, trim: 0.34, trimCol: "#cfa785", out: 0.12, seg: 10 });
  });
  yield;
  onWall(k, [RX0, RZ1], [RX1, RZ1], 0, L => {
    for (const [a, b] of [[0, 1.6], [L - 1.6, L]] as const) { k.quad([a, ry - 1, 0], [b, ry - 1, 0], [b, ry + RH, 0], [a, ry + RH, 0], BRICK); k.solid((a + b) / 2, -1.7, 1.6, 3.4, ry - 1, ry + RH); }
    k.lod(1);
    for (let i = 0; i <= 10; i++) slab(k, 1.6 + (L - 3.2) * i / 10, ry - 0.3, 0, 0.7, RH - 0.9, 0.16, BRICK2);
    slab(k, L / 2, ry + RH - 1.15, 0, L, 0.7, 0.16, EDGE);
    for (let i = 0; i < 80; i++) k.quad([(i + 0.25) * L / 80, ry + RH - 1.35, 0.1], [(i + 0.75) * L / 80, ry + RH - 1.35, 0.1], [(i + 0.75) * L / 80, ry + RH - 1.16, 0.2], [(i + 0.25) * L / 80, ry + RH - 1.16, 0.2], EDGE);
    k.lod(0);
    coping(k, L, ry + RH, EDGE, 0.4, 0.35, 0.6);
  });
  yield;
  onWall(k, [RX0, RZ1 - IN], [RX1, RZ1 - IN], 0, L => {
    archWall(k, 0, L, ry - 0.8, ry + 4.4, "#c9a384", { n: 20, w: 1.7, sill: 1.4, spring: 3.6, kind: "flat", deep: 0.3, back: "#3d3630", night: 0.6, bars: WINE });
    archWall(k, 0, L, ry + 4.4, ry + RH, "#c9a384", { n: 20, w: 1.7, sill: 0.8, spring: 2.6, kind: "round", deep: 0.3, back: "#3d3630", night: 0.6, bars: WINE, seg: 5 });
  });
  k.quad([RX0, ry + RH - 0.1, RZ1 - IN], [RX0, ry + RH - 0.1, RZ1], [RX1, ry + RH - 0.1, RZ1], [RX1, ry + RH - 0.1, RZ1 - IN], "#d8cbb0"); k.quad([RX0, ry + RH - 0.5, RZ1 - IN], [RX1, ry + RH - 0.5, RZ1 - IN], [RX1, ry + RH - 0.5, RZ1 - 1], [RX0, ry + RH - 0.5, RZ1 - 1], "#c9a384", { night: 0.1 });
  for (const i of [0, 2, 3]) { const r = box4(RX0, RZ0, RX1, i === 3 ? RZ1 - IN : RZ1); onWall(k, r[i]!, r[(i + 1) % 4]!, 0, L => { k.quad([0, ry - 1.2, 0], [L, ry - 1.2, 0], [L, ry, 0], [0, ry, 0], BRICK2); brickWall(k, L, ry, ry + RH, { n: i === 3 ? 16 : 3, w: 1.4, sill: 1.4, spring: 3.2, kind: "round" }, { crown: 0 }); }); }
  yield;
  brickBlock(k, 34, 42, 92, 57, ry + RH - 0.1, 1.7, 5, { w: 2.6, sill: 0.4, spring: 1.1, kind: "flat" }, { crown: 0 });
  yield;
  // ---- west of the gate: the arcaded range under its red tiles, the corner house, the long grey-roofed block ----
  const wy = g(-50, 54);
  mass(k, box4(-68, 47, -31, 55.6), wy - 1.2, wy + 5, "#c98a58", 40);
  onWall(k, [-68, 58.6], [-31, 58.6], 0, L => { archWall(k, 0, L, wy - 0.8, wy + 5, BRICK, { n: 9, w: 2.7, spring: 3.1, kind: "round", deep: 0.7, open: true, trim: 0.26, trimCol: EDGE, seg: 7 }); });
  onWall(k, [-68, 55.6], [-31, 55.6], 0, L => { archWall(k, 0, L, wy - 0.8, wy + 5, "#c9a384", { n: 9, w: 1.6, sill: 1.6, spring: 3.2, kind: "round", back: "#3d3630", night: 0.6, bars: WINE }); });
  for (const i of [0, 2, 3]) { const r = box4(-68, 47, -31, 58.6); onWall(k, r[i]!, r[(i + 1) % 4]!, 0, L => brickWall(k, L, wy - 0.8, wy + 5, { n: i === 3 ? 8 : 2 }, { crown: 0 })); }
  hip(k, -68, 47, -31, 58.6, wy + 5.2, 2.5, "#bf6a3f", { eave: 0.7, shade: "#a85a35", under: EDGE });
  yield;
  const hy = g(-75, 48); brickBlock(k, -80, 40.4, -69, 53, hy, 8.4, 3.6, lw, { crown: 0.95 }); brickBlock(k, -85, 14, -75, 39, g(-80, 26), 6.6, 4.2, lw, { crown: 0, roof: "#a3a09a" });
  yield;
  // ---- inside: the paved court with its planters, the shaded garden west of it, the formal garden to the east ----
  turf(k, c, [[-25, -9], [-25, 38], [-6, 38], [-6, -9]], "#dcd1bb", 0.11, 16);
  k.lod(1);
  for (let i = 0; i < 9; i++) band(k, [-24.6, -7 + i * 5.4], [-6.4, -7 + i * 5.4], 0.22, g(-15, -7 + i * 5.4) + 0.14, "#a98f70");
  for (let i = 0; i < 6; i++) { const z = 1 + i * 6.4, y = g(-15.4, z); k.lod(0); k.box(-15.4, y, z, 2.2, 0.6, 2.2, BRICK); k.solid(-15.4, z, 2.2, 2.2, y, y + 0.6); tree(k, -15.4, z, 700 + i, "garden", y + 0.4); lamp(k, life, -8.6, z + 3, 4.2, g(-8.6, z + 3), "#2b2b2b"); }
  hang(k, life, "stroll", -12, 20, 0, 4, 4); hang(k, life, "stroll", -20, -2, 0, 4, 4);
  yield;
  const wood: P2[] = [[-67, -9], [-67, 13], [-57, 16], [-57, 44], [-27.5, 44], [-27.5, -9]];
  turf(k, c, wood, LAWN2, 0.1, 12);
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
interface PaleStyle { bay?: number; col?: string; kind?: ArchRow["kind"]; floors?: number; glass?: string; w?: number }
/**
 * Joined blocks of pale stone on a plan of rectangles, each its own height: deep square openings in
 * rows (none where one block stands against another), a white band under each parapet, skylights on top.
 */
function* paleBlocks(k: Kit, c: SiteCtx, rects: readonly Rect[], st: PaleStyle = {}): Generator<void, void, unknown> {
  const col = st.col ?? STONE, bay = st.bay ?? 5.4;
  for (const [ri, [x0, z0, x1, z1, h]] of rects.entries()) {
    const r = box4(x0, z0, x1, z1), g0 = Math.min(...r.map(p => c.ground(p[0], p[1]))), y = c.ground((x0 + x1) / 2, (z0 + z1) / 2);
    mass(k, r, g0 - 1, y + h - 0.6, "#d9d2c1", 90);
    // (is what's `out` m off this side at (px, pz) inside a neighbour as tall as `top`?)
    const hid = (px: number, pz: number, top: number): boolean => rects.some((q, j) => j !== ri && px > q[0] && px < q[2] && pz > q[1] && pz < q[3] && c.ground((q[0] + q[2]) / 2, (q[1] + q[3]) / 2) + q[4] >= top);
    for (let e = 0; e < 4; e++) onWall(k, r[e]!, r[(e + 1) % 4]!, 0, L => {
      const a = r[e]!, b = r[(e + 1) % 4]!, nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L, n = Math.max(1, Math.round(L / bay)), nf = Math.max(1, Math.min(st.floors ?? 3, Math.floor(h / 4.2))), fh = (h - 1.6) / nf;
      const at = (i: number): P2 => { const t = (i + 0.5) / n; return [a[0] + (b[0] - a[0]) * t + nx * 0.6, a[1] + (b[1] - a[1]) * t + nz * 0.6]; };
      k.lod(0);
      k.quad([0, g0 - 1, 0], [L, g0 - 1, 0], [L, y, 0], [0, y, 0], STONE2);
      for (let f = 0; f < nf; f++) {
        const top = y + (f + 1) * fh;
        archWall(k, 0, L, y + f * fh, f === nf - 1 ? y + h : top, col, { n, w: st.w ?? bay * 0.46, sill: f ? 0.9 : 0.5, spring: fh * 0.76, kind: f === nf - 1 && st.kind ? st.kind : "flat", deep: 0.9, back: st.glass ?? "#40505a", night: (f + e) % 2 ? 0.5 : 0.3, gloss: 0.8, seg: 5, only: i => !hid(...at(i), top) });
      }
      k.lod(1);
      slab(k, L / 2, y + h - 1.0, 0, L, 0.32, 0.08, "#f4efe3");
      k.lod(0);
      coping(k, L, y + h, "#f0eadb", 0.3, 0.14, 0.5);
    });
    k.lod(1);
    const nx = Math.floor((x1 - x0) / 9), nz = Math.floor((z1 - z0) / 9);
    if (h < 13 || (x1 - x0) * (z1 - z0) > 500) for (let i = 1; i < nx; i++) for (let j = 1; j < nz; j++) if ((i * 7 + j * 5) % 3 === 0) k.box(x0 + i * 9, y + h - 0.6, z0 + j * 9, 3.2, 1.1, 3.2, "#eef0ec", { night: 0.25 });
    k.lod(0);
    yield;
  }
}
/** a pale stone front standing out from a block, looking +z: one tall pointed arch in a square frame, columns either side */
function iwan(k: Kit, c: SiteCtx, x: number, z: number, y: number, w: number, h: number, d: number, yaw = 0, tile = false): void {
  k.place(x, 0, z, yaw, () => {
    const r = box4(-w / 2, -d, w / 2, 0);
    mass(k, box4(-w / 2, -d, w / 2, -3.2), y - 1, y + h - 0.3, "#d9d2c1", 60);
    eachEdge(k, r, 0, L => { k.quad([0, y - 1, 0], [L, y - 1, 0], [L, y + h, 0], [0, y + h, 0], STONE); coping(k, L, y + h, "#f0eadb", 0.35, 0.18, 0.5); }, i => i !== 1);
    k.place(-w / 2, 0, 0, 0, () => {
      archWall(k, 0, w, y - 1, y + h, STONE, { n: 1, w: w * 0.36, spring: h * 0.42 + 1, kind: "pointed", deep: 3.2, back: tile ? "#2f55a0" : "#c9b48c", trim: 0.7, trimCol: "#f6f2e7", out: 0.15, seg: 12 });
      coping(k, w, y + h, "#f0eadb", 0.35, 0.18, 0.5);
      k.solid(w * 0.16, -1.6, w * 0.32, 3.2, y - 1, y + h); k.solid(w * 0.84, -1.6, w * 0.32, 3.2, y - 1, y + h);
      ringFill(k, box4(0, -3.2, w, 0), y + h, "#d9d2c1");
      k.lod(1);
      // (the doors at the back, bands of glazed brick, the lantern)
      const dw = w * 0.22; k.box(w / 2, y, -3.1, dw, h * 0.34, 0.12, WINE); k.quad([w / 2 - dw * 0.4, y + 0.3, -3.03], [w / 2 + dw * 0.4, y + 0.3, -3.03], [w / 2 + dw * 0.4, y + h * 0.31, -3.03], [w / 2 - dw * 0.4, y + h * 0.31, -3.03], "#c9955a", { night: 0.85, gloss: 0.6 });
      if (tile) for (const [t, tc] of [[0.38, "#f4efe3"], [0.42, "#4f9ab0"], [0.46, "#f4efe3"]] as const) k.box(w / 2, y + h * t, -3.12, w * 0.35, 0.22, 0.1, tc);
      for (const s of [-1, 1]) slab(k, w / 2 + s * w * 0.34, y + h * 0.16, 0, w * 0.1, h * 0.62, 0.06, "#eee7d6");
      k.lampLight(c.life.lamps, w / 2, y + h * 0.4, -1.4);
      k.box(w / 2, y + h * 0.5, -1.4, 0.8, 1.0, 0.8, "#ffdf9f", { night: 1 });
      k.lod(0);
    });
  });
}
/** a colonnade of square piers under a flat slab, looking +z, from (x0, z) to (x1, z), `d` deep */
function loggia(k: Kit, x0: number, x1: number, z: number, y: number, h: number, d: number, n: number): void {
  k.lod(0);
  for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; k.box(x, y - 0.6, z - 0.4, 0.8, h + 0.6, 0.8, "#eee7d6"); k.solid(x, z - 0.4, 0.8, 0.8, y - 0.6, y + h); }
  k.box((x0 + x1) / 2, y + h, z - d / 2 + 0.2, x1 - x0 + 1.4, 0.9, d + 0.6, "#f0eadb");
}

/** the north block: the great pale house round its court, its arch on the old gate's axis, the canals and terraces before it, the sea wall behind */
function* seifNorth(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const g = c.ground, life = c.life;
  turf(k, c, SEIF_NORTH, PAVE, 0.05, 16);
  yield;
  yield* paleBlocks(k, c, [
    [-91, -236, 23, -160, 11], [-91, -160, -46, -121, 11], [-10, -160, 23, -121, 11], [-46, -123, -10, -121, 8], [-91, -121, 23, -112, 13],
    [-83, -210, -61, -182, 16.5], [-10, -215, 10, -182, 16.5], [-46, -240, -31, -215, 21], [-45, -200, -32, -187, 15],
  ]);
  // the arch at the middle of its front, colonnades either side
  const fy = g(-20, -108);
  iwan(k, c, -20, -104, fy, 26, 17.5, 8);
  loggia(k, -88, -35, -107.6, fy, 8.6, 4.6, 12); loggia(k, -5, 21, -107.6, fy, 8.6, 4.6, 6);
  yield;
  // the inner court: paving, a square basin
  const cy = g(-28, -141); turf(k, c, box4(-45.6, -159.6, -10.4, -123.4), "#ded4c0", 0.12, 20); groundJoints(k, c, box4(-45.6, -159.6, -10.4, -123.4), 3.6, "#bdb196", 0.135);
  // (the paving out to the walk along the sea wall)
  turf(k, c, [[-96, -258], [57, -262], [55.4, -276.6], [41, -272.4], [-109, -261.6], [-109, -250]], PAVE, 0.05, 14); basin(k, box4(-34, -147, -22, -135), cy); jet(k, -28, cy + 0.35, -141, 3, 0, 0.3);
  for (const [x, z] of [[-41, -154], [-15, -154], [-41, -128], [-15, -128]] as const) palm(k, x, z, 7, 1000 + x, cy);
  yield;
  // the axis from the old gate: a paved way between two blue canals, thick trees along both, jets in the water
  turf(k, c, box4(-24, -104, -16, -36.5), "#e0d6c3", 0.12, 18); groundJoints(k, c, box4(-24, -104, -16, -36.5), 2.65, "#bfb398", 0.135, 0.09);
  groundJoints(k, c, box4(-90, -103.6, 22, -97), 4, "#b9ad93", 0.075, 0.12);
  for (const [a, b] of [[-37, -31], [-8, 0]] as const) {
    const y = Math.min(g(a, -90), g(a, -38)) + 0.1; basin(k, box4(a, -90, b, -38.5), y, 0.5);
    for (let i = 0; i < 7; i++) jet(k, (a + b) / 2, y + 0.4, -86 + i * 7.4, 2.4, i / 7, 0.4);
    yield;
  }
  for (const [a, b] of [[-30, -25], [-15, -9]] as const) { yield; turf(k, c, box4(a, -90, b, -38.5), LAWN2, 0.1, 20); for (let i = 0; i < 9; i++) tree(k, (a + b) / 2, -87 + i * 5.8, 1040 + i + a, i % 2 ? "shade" : "garden", g((a + b) / 2, -87 + i * 5.8)); }
  for (let i = 0; i < 4; i++) for (const x of [-23.4, -16.6]) lamp(k, life, x, -92 + i * 16, 4.6, g(x, -92 + i * 16), "#2b2b2b");
  hang(k, life, "stroll", -20, -60, 0, 5, 4); hang(k, life, "stroll", -20, -97, 0, 5, 5);
  yield;
  // the terraces either side: low stone steps of beds, one above the other; the square pavilion over its pool
  for (const [x0, x1] of [[-80, -40], [3, 40]] as const) for (let i = 0; i < 4; i++) {
    const z0 = -96 + i * 6.2, y = g((x0 + x1) / 2, z0 + 2.5), h = 1.5 - i * 0.36;
    deck(k, box4(x0, z0, x1, z0 + 5.4), y + h, y - 0.6, "#cdb98f", STONE);
    k.lod(1); k.box((x0 + x1) / 2, y + h, z0 + 2.9, x1 - x0 - 2, 0.35, 2.6, i % 2 ? "#6b8f3f" : "#8a9a4a"); k.lod(0);
  }
  yield;
  for (const [i, z] of [-70, -52].entries()) { parterre(k, c, -80, z, -62, z + 15, { trees: 2, seed: 1100 + i }); parterre(k, c, -58, z, -40, z + 15, { trees: 2, seed: 1110 + i, palms: true }); parterre(k, c, 3, z, 16, z + 15, { trees: 2, seed: 1120 + i }); }
  basin(k, box4(-73, -47.5, -54, -39.6), g(-64, -44) + 0.05);
  yield;
  const py = g(51, -103); for (let i = 0; i < 3; i++) deck(k, box4(40 + i * 2.4, -115 + i * 2.4, 62 - i * 2.4, -92 - i * 2.4), py + 0.3 * (i + 1), py - 0.8, "#e0d6c3", STONE2);
  basin(k, box4(48.4, -106.6, 53.6, -100.4), py + 0.92, 0.4); loggia(k, 46.6, 55.4, -99.4, py + 0.9, 3.4, 8.4, 2); loggia(k, 46.6, 55.4, -107.2 + 0.8, py + 0.9, 3.4, 0.6, 2);
  yield;
  // the garden behind, by the sea
  for (let i = 0; i < 5; i++) parterre(k, c, -88 + i * 22, -258, -70 + i * 22, -243, { trees: 3, seed: 1200 + i * 7, palms: i % 2 === 0 });
  yield;
  for (const [i, [x, z]] of scatter([[40, -88], [40, -42], [108, -42], [108, -88]], 13, 77).entries()) { if (i % 10 === 9) yield; if (i % 3 === 0) palm(k, x, z, 7, 1250 + i, g(x, z)); else tree(k, x, z, 1250 + i, "shade", g(x, z)); }
  turf(k, c, [[28, -80], [28, -40], [110, -40], [110, -88], [44, -88]], LAWN, 0.09, 20);
  yield;
  yield* seaWall(k, c, SEIF_SHORE.slice(0, 4), [[-116, -262]]);
  palaceWall(k, c, [[113.6, -36], [112.6, -104], [96.6, -121.6], [69.6, -137.6], [63.6, -152], [58, -222]], { plain: true });
}

/** the walk along the harbour: a stone parapet at the sea wall's edge, round bastions standing out into the water, lamps and benches */
function* seaWall(k: Kit, c: SiteCtx, line: readonly P2[], bastions: readonly P2[]): Generator<void, void, unknown> {
  // (the line runs east to west along the water's edge: the sea on its right)
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!, L0 = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L0 / 9));
    for (let j = 0; j < n; j++) {
      const p: P2 = [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n], q: P2 = [a[0] + (b[0] - a[0]) * (j + 1) / n, a[1] + (b[1] - a[1]) * (j + 1) / n];
      const y = Math.max(c.sea + 1.8, Math.min(c.ground(...inward(p, a, b, 5)), c.ground(...inward(q, a, b, 5))));
      onWall(k, p, q, y, L => {
        k.lod(0);
        // the walk's paving out to the wall's face, down into the water, and the parapet
        k.quad([0, 0.06, 0.6], [L, 0.06, 0.6], [L, 0.06, -5], [0, 0.06, -5], PAVE2); k.solid(L / 2, -2.2, L, 5.6, -4, 0.06);
        k.quad([0, c.sea - y - 2.5, 0.6], [L, c.sea - y - 2.5, 0.6], [L, 0.06, 0.6], [0, 0.06, 0.6], STONE2);
        k.box(L / 2, 0.06, 0.3, L, 0.95, 0.45, STONE); k.box(L / 2, 1.01, 0.3, L, 0.14, 0.62, EDGE); k.solid(L / 2, 0.3, L, 0.5, 0, 1.15);
        k.lod(1);
        for (let s = 0; s < 3; s++) k.box((s + 0.5) * L / 3, 1.15, 0.3, 0.9, 0.45, 0.45, STONE);
        k.lod(0);
        if (j % 3 === 1) lamp(k, c.life, L / 2, -1.2, 4.6, 0, "#2b2b2b");
        if (j % 6 === 3) { k.place(L / 2 + 2.4, 0.06, -1.4, 0, () => props.bench(k)); hang(k, c.life, "sit", L / 2 + 2.4, -1.4, 0, 2, 1); }
      });
    }
    yield;
  }
  for (const [x, z] of bastions) {
    const y = Math.max(c.sea + 1.9, c.ground(x, z + 14)), R = 11, ring = ngon(x, z, R, 20);
    deck(k, ring, y + 0.12, c.sea - 3, PAVE2, STONE2);
    eachEdge(k, ring, y + 0.12, (L, i) => { k.lod(0); k.box(L / 2, 0, -0.25, L + 0.1, 1.0, 0.5, STONE); k.solid(L / 2, -0.25, L, 0.5, 0, 1.0); k.lod(1); if (i % 2) k.box(L / 2, 1.0, -0.25, 1.4, 0.5, 0.5, STONE); k.lod(0); }, i => { const a = (i + 0.5) / 20 * TAU; return Math.cos(a) < 0.55; });
    k.place(x, y + 0.12, z - 3, 0, () => props.flagpole(k, 11));
    for (const s of [-1, 1]) lamp(k, c.life, x + s * 7, z + 1, 4.6, y + 0.12, "#2b2b2b");
    hang(k, c.life, "stroll", x, z + 3, 0, 4, 4, y + 0.12);
    yield;
  }
}
/** a point `d` m to the left of the way from a to b */
function inward(p: P2, a: P2, b: P2, d: number): P2 { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] + (b[1] - a[1]) / L * d, p[1] - (b[0] - a[0]) / L * d]; }

/** the middle block (the cabinet's), and the lawns and long hedges before it down to the Gulf Road */
function* seifMid(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const g = c.ground, life = c.life;
  turf(k, c, SEIF_MID, PAVE, 0.05, 16);
  yield;
  yield* paleBlocks(k, c, [
    [-168, -178, -142, -130, 12], [-124, -178, -100, -120, 12], [-142, -153, -124, -140, 9], [-155, -140, -112, -104, 15], [-142, -104, -116, -75, 11],
    [-155, -66, -133, -44, 9.4], [-120, -66, -98.5, -44, 9.4],
  ], { bay: 4.8, floors: 3, glass: "#3b4c5c" });
  iwan(k, c, -129, -71, g(-129, -72), 15, 13, 5, 0, true);
  yield;
  turf(k, c, box4(-133, -66, -120, -30), "#ded4c0", 0.12, 20); groundJoints(k, c, box4(-133, -66, -120, -30), 2.6, "#bdb196", 0.135);
  // the long parterres: hedges in steps, one inside the other
  for (const [x0, x1] of [[-166, -133], [-130, -99]] as const) {
    const r = box4(x0, -28, x1, -2); turf(k, c, r, LAWN, 0.1, 18);
    for (let i = 0; i < 3; i++) { const d = i * 3.4 + 0.6, y = g((x0 + x1) / 2, -15); for (const [a, b] of [[[x0 + d, -28 + d], [x0 + d, -2 - d]], [[x0 + d + 0.5, -2 - d], [x1 - d - 0.5, -2 - d]], [[x1 - d, -2 - d], [x1 - d, -28 + d]], [[x1 - d - 0.5, -28 + d], [x0 + d + 0.5, -28 + d]]] as [P2, P2][]) hedgeRow(k, a, b, y, 0.6 + i * 0.35, 0.9, i % 2 ? "#5b8138" : HEDGE, i === 1 ? BED : undefined, i === 0); }
    yield;
  }
  // the great lawn to the road, trees along it, the wall at the pavement
  turf(k, c, [[-168, 8], [-168, 50], [-140, 49], [-99, 49], [-99, 8]], LAWN, 0.1, 18);
  for (let i = 0; i < 9; i++) { palm(k, -165 + i * 8, 46.6, 7.4 + (i % 3) * 0.7, 1300 + i, g(-165 + i * 8, 46.6)); if (i % 2) tree(k, -161 + i * 8, 14, 1320 + i, "shade", g(-161 + i * 8, 14)); }
  for (let i = 0; i < 4; i++) lamp(k, life, -160 + i * 18, 2.6, 4.4, g(-160 + i * 18, 2.6), "#2b2b2b");
  hang(k, life, "stroll", -126, -40, 0, 4, 4);
  yield;
  palaceWall(k, c, [[-169.8, 54], [-140, 53], [-96, 53.4]]);
  yield;
  for (const [i, [x, z]] of scatter(box4(-168, -232, -120, -184), 11, 41).entries()) if (inRing(x, z, SEIF_MID)) { if (i % 3) tree(k, x, z, 1360 + i, "shade", g(x, z)); else palm(k, x, z, 7.5, 1360 + i, g(x, z)); }
  turf(k, c, [[-168, -196], [-168, -182], [-99, -182], [-99, -244], [-120, -236]], LAWN2, 0.09, 18);
  yield* seaWall(k, c, SEIF_SHORE.slice(3, 6), []);
}

/** the west: the great hall with its two lanterns, the halls round their courts, the cross-shaped pool and the long pools on the gate pavilion's axis, the lawns */
function* seifWest(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const g = c.ground, life = c.life;
  turf(k, c, SEIF_WEST, PAVE, 0.05, 18);
  yield;
  yield* paleBlocks(k, c, [
    [-278, -135, -252, -98, 13], [-208, -140, -180, -100, 13], [-252, -128, -208, -112, 9], [-238, -100, -213, -84, 9], [-268, -98, -258, -66, 7.6], [-200, -100, -188, -62, 7.6], [-272, -62, -240, -36, 9.4], [-205, -62, -178, -38, 9.4], [-240, -48, -205, -37, 6.4],
  ], { bay: 5.2, glass: "#41525c" });
  // the great hall: tall, five pointed arches in its porch, two eight-sided lanterns on its roof
  const hy = g(-308, -100);
  yield* paleBlocks(k, c, [[-333, -190, -283, -96, 16.5]], { bay: 7.8, kind: "pointed", floors: 2, w: 3.2 });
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
  // the west court: a square of ranges with light courts, two broad halls either side of a pool
  yield* paleBlocks(k, c, [
    [-443, -135, -345, -118, 9.4], [-443, -118, -430, -96, 9.4], [-410, -118, -403, -96, 9.4], [-383, -118, -376, -96, 9.4], [-354, -118, -345, -96, 9.4], [-443, -96, -345, -90, 9.4],
    [-432, -90, -407, -50, 13], [-371, -92, -348, -52, 13], [-432, -50, -400, -27, 7.6], [-376, -50, -348, -27, 7.6], [-400, -34, -376, -27, 6],
  ], { bay: 5, glass: "#41525c" });
  const cy = g(-389, -70);
  turf(k, c, box4(-406, -89, -372, -51), "#ded4c0", 0.12, 20); basin(k, box4(-396, -78, -382, -60), cy); jet(k, -389, cy + 0.35, -69, 2.6, 0.3, 0.3);
  for (const [x, z] of [[-402, -84], [-376, -84], [-402, -55], [-376, -55]] as const) palm(k, x, z, 7, 1400 - x, cy);
  yield;
  // white beams of a pergola along its south side (thick, a little apart, on stone piers)
  for (let i = 0; i < 11; i++) { const x = -430 + i * 8, y = g(x, -23); k.lod(0); k.box(x, y - 0.5, -23.4, 0.8, 3.7, 0.8, STONE); k.solid(x, -23.4, 0.8, 0.8, y - 0.5, y + 3.2); k.lod(1); for (let j = 0; j < 4; j++) k.box(x + j * 2, y + 3.55, -24.6, 0.5, 0.5, 5, "#f4f0e4"); k.lod(0); k.box(x + (i < 10 ? 4 : 0), y + 3.2, -23.4, i < 10 ? 8 : 0.8, 0.35, 0.6, "#f4f0e4"); }
  yield;
  // the water: a cross-shaped pool before the hall, two long ones on the axis to the gate, a star, the pair among trellises
  const wy = g(-300, -60);
  basin(k, [[-304, -88 + 3], [-304, -83], [-315, -83], [-315, -77], [-304, -77], [-304, -72], [-296, -72], [-296, -77], [-285, -77], [-285, -83], [-296, -83], [-296, -85]], wy, 0.5, "#2f9f86"); jet(k, -300, wy + 0.4, -80, 4, 0, 0.5);
  basin(k, box4(-301, -58, -291, -25), wy, 0.5); basin(k, box4(-299, -17, -289, 4), g(-294, -6), 0.5);
  for (let i = 0; i < 6; i++) jet(k, -296, wy + 0.4, -55 + i * 5.4, 2.2, i / 6, 0.4);
  for (let i = 0; i < 3; i++) jet(k, -294, g(-294, -6) + 0.4, -13 + i * 6.4, 2.2, i / 3, 0.4);
  const sy = g(-377, -4); basin(k, Array.from({ length: 16 }, (_, i) => { const a = i / 16 * TAU, r = i % 2 ? 5.4 : 7.6; return [-377 + Math.sin(a) * r, -4 + Math.cos(a) * r] as P2; }), sy, 0.5); jet(k, -377, sy + 0.4, -4, 4.6, 0.5, 0.5);
  for (const x0 of [-232, -209]) { basin(k, box4(x0, -20, x0 + 6, 0), g(x0 + 3, -10), 0.5); for (let i = 0; i < 3; i++) jet(k, x0 + 3, g(x0 + 3, -10) + 0.4, -16 + i * 6, 1.8, i / 3, 0.3); }
  yield;
  // lawns, hedges and trees between them
  for (const r of [box4(-344, -80, -319, -26), box4(-282, -30, -246, 12), box4(-196, -32, -172, 6), box4(-440, -20, -392, 14), box4(-360, -20, -322, 14)]) { turf(k, c, r, LAWN2, 0.1, 18); for (const [i, [x, z]] of scatter(r, 11, 55 + Math.round(r[0]![0])).entries()) { if (i % 4 === 0) palm(k, x, z, 7.2, 1500 + i, g(x, z)); else tree(k, x, z, 1500 + i, i % 2 ? "shade" : "garden", g(x, z)); } yield; }
  for (const [x0, x1] of [[-392, -334], [-250, -171]] as const) {
    const r: P2[] = [[x0, 18], [x0, 51], [x1, 51], [x1, 18]]; turf(k, c, r, LAWN, 0.1, 18);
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
    k.lod(0); ringFill(k, box4(0, -D, W, 0), py + H, "#d9d2c1"); for (const x of [0, W]) k.quad([x, py - 1, -D], [x, py - 1, 0], [x, py + H, 0], [x, py + H, -D], STONE, { both: true });
    merlons(k, W, py + H, STONE, { h: 1.2, edge: "#f6f2e7" }); k.place(W, 0, -D, Math.PI, () => merlons(k, W, py + H, STONE, { h: 1.2, edge: "#f6f2e7" }));
    k.lampLight(life.lamps, W / 2, py + 6, -4); k.lampLight(life.lamps, W / 2, py + 6, 1.4);
    k.lod(1); for (let j = 0; j < 14; j++) k.box(W / 2 - 3.7 + j * 0.57, py, -1.2, 0.07, 4.6, 0.07, "#2a2018"); for (const y of [0.4, 2.4, 4.4]) k.box(W / 2, py + y, -1.2, 7.5, 0.14, 0.1, "#8a6a2f"); k.solid(W / 2, -1.2, 7.5, 0.3, py, py + 4.6);
    k.lod(0);
  });
  turf(k, c, box4(-310, 17, -276, 46.8), "#ded4c0", 0.12, 20); groundJoints(k, c, box4(-310, 17, -276, 46.8), 3.4, "#bdb196", 0.135); groundJoints(k, c, box4(-332, -88, -286, -60), 3.4, "#b9ad93", 0.075); groundJoints(k, c, box4(-318, -58, -302, 16), 4, "#b9ad93", 0.075); groundJoints(k, c, box4(-288, -58, -283, 16), 2.5, "#b9ad93", 0.075);
  for (const x of [-306, -280]) { k.place(x, g(x, 30), 30, 0, () => props.flagpole(k, 12)); lamp(k, life, x, 22, 4.6, g(x, 22), "#2b2b2b"); }
  hang(k, life, "stroll", -293, 34, 0, 5, 5); hang(k, life, "wait", -299, 61, 0, 2, 1);
  yield;
  palaceWall(k, c, [[-445.4, 59.4], [-330, 59.4], [-327, 56.6]]); yield; palaceWall(k, c, [[-259.6, 56.6], [-200, 56.4], [-170.4, 54.2]]);
  yield;
  palaceWall(k, c, [[-445.4, -151], [-445.4, -77]], { plain: true }); palaceWall(k, c, [[-445.4, -67], [-445.4, 59]], { plain: true }); gatePosts(k, c, -445.4, -72, 7.4, -Math.PI / 2);
  yield;
  yield* seaWall(k, c, SEIF_SHORE.slice(5), [[-263, -210], [-343, -212]]);
  // the harbour's boats: the launches at the wall, an old dhow
  const S = c.sea; for (const [x, z, a] of [[-300, -216, 1.5], [-322, -218, 1.6]] as const) if (c.coast(x, z) < -4) moored(k, [[x, z, a]], S, Math.round(-x));
  if (c.coast(-215, -205) < -4) k.place(-215, S, -205, 0.02, () => { props.dhow(k); k.solid(0, 0, 15, 4.2, -1, 2.3); });
}

// ---- Seif Square --------------------------------------------------------------------------------------------------------------

/** the monument in the middle of the roundabout: a square stone gateway with the palace's words over it, four low arches flying from it into the lawn, water running down a fan of broad steps */
function* seifSquare(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const g = c.ground, life = c.life, y = g(15, 112), PALE = "#e6d9bd";
  turf(k, c, SEIF_ISLAND, LAWN, 0.09, 9);
  // the pavement round its south and east, the strip of palms along the north
  turf(k, c, [[-14, 89.4], [-19, 93], [60, 93], [55, 89.4]], PAVE2, 0.12, 14); turf(k, c, [[-1, 128.8], [6, 131.6], [24, 133.3], [41, 131.4], [47, 128.8]], PAVE2, 0.12, 14);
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
    const gy = g(x, 105.4); turf(k, c, ngon(x, 105.4, 6.4, 20), "#e0d6c3", 0.13, 7); basin(k, ngon(x, 105.4, 2.6, 12), gy, 0.55); jet(k, x, gy + 0.45, 105.4, 2.8, 0.2, 0.3);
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

export const SEIF_BUILDERS: Record<string, Builder> = { seifOld, seifNorth, seifMid, seifWest, seifSquare };
