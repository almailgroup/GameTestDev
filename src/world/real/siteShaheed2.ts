/**
 * Al Shaheed Park's second phase, between the museums' phase and Al Soor Gardens (siteShaheed.ts), on
 * its real ground plan (siteParksData.ts, from OpenStreetMap; the satellite picture for what the map
 * hasn't got), on its three plots:
 *
 * - `shaheed2`, the main one: the long glass gate building on Soor Street with the drive down to the
 *   car park under the park either side of it; the hall under its sloping green roof; the miniature of
 *   old Kuwait, a sand-floored island town between zigzag white walls, folded white shades over its
 *   lane, water round it and a dhow in its harbour; the white miniatures of the new city on the lawn;
 *   the kiosks under their planted roofs; the white portal pergolas over the stone walk; the lake with
 *   its round lawn, its steps down to the water and the stone bridge between it and the stream; the
 *   three oval cafés; the skate plaza, the parkour yard and the climb in the trees; the red track round it all.
 * - `shaheed2gate`: the Shaab Gate of the old city wall and the open-air theatre.
 * - `shaheed2west`: the palm court with its round pool and stepped plaza.
 */
import { rng, type Kit } from "../kit/Kit";
import * as props from "../kit/lib/props";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { hang } from "./siteBuildersExtra";
import { P2_EDGE, P2_GATE_EDGE, P2_OLD_TOWN, P2_PATHS, P2_PAVED, P2_TRACK, P2_WEST_EDGE } from "./siteParksData";
import { frontedBox, glassFront, type Room } from "./parkFronts";
import { along, bed, clump, deck, drape, ellipse, fill, jet, Land, lineDist, onLand, Planting, slabs, polyDist, pts, ribbon, rounded, TAU, water, type V3 } from "./parkLand";
import { bench, LEAF, block, bollardLight, flagPole, postLamp, shade, table, type Name } from "./parkProps";
import { bowl, lawnTint, rect } from "./siteBoulevard";

type Gen = Generator<void, void, unknown>;
const GRASS = ["#6a9244", "#6c9446", "#648c40", "#769a4c", "#5f863c"], TRACK = "#b4543b", STONE = "#d9cfbc", WALK = "#c3bdb0", GREY = "#a8a6a0", LIME = "#e4dac6", SEDUM = "#7f8a4a", SEDUM2 = "#8f7d4c", DARK = "#2c2f32", GLASS = "#5f7f8c", WHITE = "#f3f2ec", MUD = "#d3b182", MUD2 = "#c9a574";

/** a flat (or gently tilted) planted roof slab over a ring: its top, its dark edge, its pale soffit */
function slab(k: Kit, c: SiteCtx, ring: readonly P2[], y: (x: number, z: number) => number, t: number, top: string, edge: string, holes: P2[][] = [], soffit = "#d6d0c2"): void {
  k.lod(0);
  fill(k, ring, y, top, { walk: c }, holes);
  fill(k, ring, (x, z) => y(x, z) - t, soffit, { down: true, night: 0.16 }, holes);
  for (const [r, s] of [[ring, 1], ...holes.map(h => [h, -1] as const)] as const) for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!, p = s > 0 ? a : b, q = s > 0 ? b : a;
    k.quad([p[0], y(...p) - t, p[1]], [q[0], y(...q) - t, q[1]], [q[0], y(...q) + 0.18, q[1]], [p[0], y(...p) + 0.18, p[1]], edge, { both: true });
  }
}

/** a wall along a line of the plan from height y0 to y1 (each a height at a point) */
function face(k: Kit, a: P2, b: P2, y0: number, y1: number, col: string, o?: Parameters<Kit["quad"]>[5]): void { k.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], col, { both: true, ...o }); }
/** …and the solid of it, `t` thick */
export function solidWall(k: Kit, a: P2, b: P2, y0: number, y1: number, t = 0.4): void { k.solid((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(b[0] - a[0], b[1] - a[1]), t, y0, y1, Math.atan2(-(b[1] - a[1]), b[0] - a[0])); }

/**
 * The way down to the car park under the park, its front along +z to the end of the drive: a block of
 * cut stone let into a planted bank, the road running on into the dark between its walls, lamps down
 * its ceiling, a height bar across it. The bank's its own (`left`, `right`, `back`: how far it runs
 * out on each side), so no lawn comes anywhere near the opening. `run`: how far out the road starts.
 */
function carParkMouth(k: Kit, c: SiteCtx, run: number, left: number, right: number, back: number): void {
  const life = c.life, H = 3.6, W = 4.5, B = 9, w = 3.05, GR = "#6b8f45", q = rng(Math.round(left * 10 + right)), g = { grain: "ashlar" } as const;
  k.lod(0);
  for (const s of [-1, 1]) {
    k.box(s * (W + w) / 2, -0.4, -B / 2, W - w, H + 0.4, B, LIME, g); k.solid(s * (W + w) / 2, -B / 2, W - w, B, -0.4, H);
    // (the walls inside it, in the shade)
    const wx = s * (w - 0.03), [z0, z1] = s > 0 ? [-B, -0.6] : [-0.6, -B];
    k.quad([wx, 0.05, z0], [wx, 0.05, z1], [wx, 2.74, z1], [wx, 2.74, z0], "#6a655b", { night: 0.2 });
    // the cheeks along the drive, and their coping
    k.box(s * (w + 0.3), -0.4, 2.4, 0.5, 1.5, 4.8, LIME, g); k.box(s * (w + 0.3), 1.1, 2.4, 0.62, 0.12, 4.9, "#f0e8d8"); k.solid(s * (w + 0.3), 2.4, 0.5, 4.8, -0.4, 1.2);
  }
  k.box(0, 2.75, -B / 2, 2 * w, H - 2.75, B, LIME, g); k.solid(0, -B / 2, 2 * w, B, 2.75, H);
  k.box(0, H, -0.3, 2 * W + 0.3, 0.3, 0.75, "#f0e8d8");
  k.quad([-w, 0.03, -B + 0.2], [w, 0.03, -B + 0.2], [w, 2.75, -B + 0.2], [-w, 2.75, -B + 0.2], "#101214"); k.solid(0, -B + 0.1, 2 * w, 0.5, 0, H);
  // the road, from the end of the drive into the dark
  const at = (x: number, z: number): V3 => [x, 0.045, z];
  deck(k, c, at(-2.8, run), at(2.8, run), at(2.8, -1.5), at(-2.8, -1.5), "#4d4c4b", { grain: "sand" }); deck(k, c, at(-w, -1.5), at(w, -1.5), at(w, -B + 0.2), at(-w, -B + 0.2), "#2b2b2c", { grain: "sand" });
  for (const s of [-1, 1]) deck(k, c, at(s > 0 ? 2.8 : -w, run), at(s > 0 ? w : -2.8, run), at(s > 0 ? w : -2.8, -1.5), at(s > 0 ? 2.8 : -w, -1.5), "#b9b3a6", { grain: "stone" });
  // the bank: over the roof, down each side and behind; its ends in front held by a raking wall
  const y = H + 0.02, f = -0.05, bank = (a: V3, b: V3, d: V3, e?: V3): void => { if (e) deck(k, c, a, b, d, e, GR, { grain: "grass" }); else { fill(k, [[a[0], a[2]], [b[0], b[2]], [d[0], d[2]]], (x, z) => [a, b, d].find(p => p[0] === x && p[2] === z)![1], GR, { walk: c }); } };
  bank([-W, y, -0.7], [W, y, -0.7], [W, y, -B], [-W, y, -B]);
  bank([-W - left, f, -0.5], [-W, y, -0.5], [-W, y, -B], [-W - left, f, -B]); bank([W, y, -0.5], [W + right, f, -0.5], [W + right, f, -B], [W, y, -B]);
  bank([-W, y, -B], [W, y, -B], [W, f, -B - back], [-W, f, -B - back]);
  bank([-W - left, f, -B], [-W, y, -B], [-W, f, -B - back]); bank([W, y, -B], [W + right, f, -B], [W, f, -B - back]);
  for (const [s, e] of [[-1, left], [1, right]] as const) {
    const o = s * (W + e), a: V3 = [s * W, -0.2, 0.02], b: V3 = [o + s * 0.3, -0.2, 0.02], d: V3 = [o + s * 0.3, 0.12, 0.02], t: V3 = [s * W, H + 0.3, 0.02];
    for (const z of [0, -0.6]) { const v = ([x, h, u]: V3): V3 => [x, h, u + z]; k.quad(v(a), v(b), v(d), v(t), LIME, { both: true, grain: "ashlar" }); }
    k.quad([t[0], t[1], 0.02], [t[0], t[1], -0.58], [d[0], d[1], -0.58], [d[0], d[1], 0.02], "#f0e8d8", { both: true });
    // (its solid, in steps down the slope)
    for (let i = 0; i < 4; i++) k.solid(s * (W + e * (i + 0.5) / 4), -0.28, e / 4, 0.6, -0.2, H * (1 - (i + 0.6) / 4) + 0.2);
  }
  // low planting all over it
  k.lod(1);
  for (let i = 0; i < 44; i++) {
    const u = (q() * 2 - 1), v = q(), x = u < 0 ? u * (W + left * 0.8) : u * (W + right * 0.8), z = -1.2 - v * (B + back * 0.75 - 1), dx = Math.max(0, Math.abs(x) - W) / (x < 0 ? left : right), dz = Math.max(0, -z - B) / back, h = y - (y - f) * Math.min(1, dx + dz);
    if (dx + dz > 0.93) continue;
    clump(k, x, h - 0.05, z, 0.5 + q() * 0.45, 0.35 + q() * 0.4, ["#5e7838", "#6d7f3d", "#7f8a45"][i % 3]!, ["#7a9248", "#8c9a50"][i % 2]!);
  }
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) k.box(s * 1.5, 2.66, -1.4 - i * 2.8, 0.16, 0.08, 1.7, "#ffe9b8", { night: 1 });
  k.box(0, 2.32, 1.2, 5.9, 0.18, 0.12, "#e6b82c"); for (let i = 0; i < 5; i++) k.box(-2.3 + i * 1.15, 2.32, 1.27, 0.5, 0.18, 0.02, "#26282a");
  for (const s of [-1, 1]) k.box(s * 2.98, 1.1, 1.2, 0.12, 1.5, 0.12, "#8d9194");
  // (the middle line on its floor)
  k.lod(2);
  for (let i = 0; i < 3; i++) k.quad([-0.06, 0.07, -1.7 - i * 2.4], [0.06, 0.07, -1.7 - i * 2.4], [0.06, 0.07, -2.9 - i * 2.4], [-0.06, 0.07, -2.9 - i * 2.4], "#e3e0d6");
  k.lod(1);
  k.sign(0, 2.86, 0.12, 4.6, 0.62, { ar: "مواقف السيارات", en: "PARKING", style: "plate", bg: "#1f4f8b", fg: "#ffffff" }, { night: 0.7 });
  k.lampLight(life.lamps, 0, 2.5, -2); k.lampLight(life.lamps, 0, 2.6, 0.9);
}

/**
 * An oval café: a ring of glass under an oval roof, round a kitchen and its counter, white leaves
 * tilted up all round it on thin posts, tables under them. `door`: which way its doors face (the
 * angle round it, from +x towards +z).
 */
function ovalCafe(k: Kit, c: SiteCtx, a: number, b: number, name: Name, door: number): void {
  const life = c.life, N = 22, e = (t: number, r: number, y: number): V3 => [Math.cos(t) * (a + r), y, Math.sin(t) * (b + r)], M = "#3d4245", FL = 0.1;
  const way = Math.floor(((door / TAU) % 1 + 1) % 1 * N + 1e-6), G = -2.6, C = -Math.min(5, Math.min(a, b) * 0.72);
  k.lod(0);
  fill(k, ellipse(0, 0, a + 2.6, b + 2.6, 22), FL, "#c9c4b8", { walk: c });
  fill(k, ellipse(0, 0, a + G + 0.2, b + G + 0.2, 16), 3.62, "#8f8d88"); fill(k, ellipse(0, 0, a + G, b + G, 16), 3.4, "#efe9dc", { down: true, night: 0.5 });
  // (its dining floor, and the kitchen in its middle: a counter, a lit wall over it)
  fill(k, ellipse(0, 0, a + G, b + G, 16), FL + 0.02, "#8a6f52", { night: 0.3 });
  for (let i = 0; i < 12; i++) {
    const p = i / 12 * TAU, q = (i + 1) / 12 * TAU, f = (r: number, y0: number, y1: number, col: string, o?: Parameters<Kit["quad"]>[5]): void => k.quad(e(q, r, y0), e(p, r, y0), e(p, r, y1), e(q, r, y1), col, o);
    f(C, FL, 3.4, i % 3 ? "#c9b48e" : "#a8653c", { night: 0.55 });
    k.lod(1); f(C + 0.75, FL, 1.12, "#5d4330", { night: 0.25 }); k.quad(e(p, C, 1.12), e(p, C + 0.8, 1.12), e(q, C + 0.8, 1.12), e(q, C, 1.12), "#ece7dc", { both: true, night: 0.35 }); k.lod(0);
  }
  for (let i = 0; i < N; i++) {
    const p = i / N * TAU, q = (i + 0.86) / N * TAU, up = 0.9 + 0.35 * Math.sin(i * 1.9);
    k.quad(e(q, -2.8, 3.25), e(p, -2.8, 3.25), e(p, 1.5, 3.25 + up), e(q, 1.5, 3.25 + up), WHITE, { both: true, night: 0.12 });
    const m = (p + q) / 2, g0 = e(p, G, FL), g1 = e((i + 1) / N * TAU, G, FL), solid = i % 7 === (way + 3) % 7, here = i === way, yaw = Math.atan2(g0[2] - g1[2], g1[0] - g0[0]) + Math.PI, L = Math.hypot(g1[0] - g0[0], g1[2] - g0[2]);
    // the panes: glossy over the doors' heads, clear below; a wall between some
    if (solid) k.quad(g1, g0, [g0[0], 3.6, g0[2]], [g1[0], 3.6, g1[2]], "#6d6a64", { both: true });
    else k.quad([g1[0], 2.5, g1[2]], [g0[0], 2.5, g0[2]], [g0[0], 3.6, g0[2]], [g1[0], 3.6, g1[2]], "#5f7f8c", { both: true, gloss: 0.8, night: 0.45 });
    k.lod(1);
    k.box(g0[0], FL, g0[2], 0.09, 3.45, 0.09, M, { yaw, sat: true });
    k.place((g0[0] + g1[0]) / 2, FL, (g0[2] + g1[2]) / 2, yaw, () => {
      if (solid) return;
      k.box(0, 2.38, 0, L, 0.1, 0.09, M);
      if (!here) { k.box(0, 0, 0, L, 0.14, 0.09, M); return; }
      // the doors: two leaves
      for (const s of [-1, 0, 1]) k.box(s * L / 2 * 0.96, 0, 0.01, s ? 0.12 : 0.14, 2.4, 0.1, M);
      k.box(0, 0, 0.01, L, 0.2, 0.07, M);
      k.lod(2); for (const s of [-1, 1]) k.box(s * 0.16, 0.75, 0.09, 0.035, 0.75, 0.035, "#d9dcdc", { gloss: 0.8 });
    });
    k.lod(1);
    const w = e(m, 0.9, FL); k.box(w[0], FL, w[2], 0.09, 3.1 + up * 0.9, 0.09, "#dcdcd6", { sat: true });
    if (i % 2 === 0) k.solid(w[0], w[2], 0.14, 0.14, 0, 3);
    k.lod(0);
  }
  for (let i = 0; i < N; i++) { const [u, v] = [i, i + 1].map(j => { const p = e(j / N * TAU, G - 0.2, 0); return [p[0], p[2]] as P2; }) as [P2, P2]; solidWall(k, u, v, 0, 3.5, 0.5); }
  // over the doors its name; at the doors, those going in and those waiting
  const t = (way + 0.5) / N * TAU, g = e(t, G, FL), n0: P2 = [Math.cos(t) * b, Math.sin(t) * a], nl = Math.hypot(...n0), turn = Math.atan2(n0[0], n0[1]), on = (r: number, u = 0): P2 => [g[0] + n0[0] / nl * r + n0[1] / nl * u, g[2] + n0[1] / nl * r - n0[0] / nl * u];
  k.lod(1);
  k.sign(...((p: P2): V3 => [p[0], 2.62, p[1]])(on(0.16)), 3.6, 0.62, { ...name, style: "plate", bg: "#2c2f32", fg: "#f3f2ec" }, { night: 0.9, yaw: turn });
  const n = Math.round((a + b) * 0.45);
  for (let i = 0; i < n; i++) { const r = (i + 0.5) / n * TAU, w = e(r, 0.3, FL), [u, v] = on(2.4); if (Math.hypot(w[0] - u, w[2] - v) > 3) k.place(w[0], FL, w[2], i * 1.7, () => table(k, life, 3, "#4b4d4f")); }
  hang(k, life, "enter", ...on(1), turn + Math.PI, 3, 1, FL); hang(k, life, "queue", ...on(3, 1.4), turn + Math.PI, 3, 1, FL);
  k.lampLight(life.lamps, a - 0.6, 3, 0); k.lampLight(life.lamps, -a + 0.6, 3, 0);
}

/** a kiosk: a limestone box under a planted roof with a lantern of glass in it, its counter behind a glazed front */
function kiosk(k: Kit, c: SiteCtx, w: number, d: number, name: Name | null): void {
  k.lod(0);
  k.box(0, -0.5, 0, w + 0.8, 0.69, d + 0.8, "#c9c1b0", { grain: "stone" });
  k.place(0, 0.19, -0.3, 0, () => frontedBox(k, w - 1, d - 1.6, 3.36, { wall: LIME, grain: "ashlar", frame: "#33383b", wide: w - 2.6, high: 2.7, deep: 2.8, head: 2.4, room: "counter", doors: [(w - 2.6) / 2 - 1.3], life: c.life }));
  k.lod(0);
  slab(k, c, rect(0, 0, w, d), () => 4, 0.55, SEDUM, "#4b4a45");
  k.box(0, 4, 0, w * 0.36, 0.9, d * 0.34, "#efece3"); k.box(0, 4.9, 0, w * 0.32, 0.12, d * 0.3, "#8fb0ba", { gloss: 0.8, night: 0.5 });
  k.lod(1);
  for (let y = 0.8; y < 3.2; y += 0.8) for (const s of [-1, 1]) k.box(s * (w / 2 - 0.48), y, -0.3, 0.05, 0.05, d - 1.7, "#c7bba2");
  if (name) k.sign(0, 2.95, d / 2 - 0.94, Math.min(4, w * 0.4), 0.46, { ...name, style: "plate", bg: "#3a3c3e", fg: "#f3f2ec" }, { night: 0.8 });
  k.solid(0, 0, w + 0.8, d + 0.8, -0.5, 0.19); k.solid(0, 0, w, d, 3.45, 4);
  hang(k, c.life, "queue", -1.2, d / 2 - 0.2, Math.PI, 3, 1, 0.19);
}

/** a light well of the car park below: a white kerb and glass round a dark pane */
function lightWell(k: Kit, w: number, d: number): void {
  k.lod(0);
  k.box(0, -0.4, 0, w, 0.62, d, "#e9e6dd");
  k.quad([-w / 2 + 0.7, 0.24, d / 2 - 0.7], [w / 2 - 0.7, 0.24, d / 2 - 0.7], [w / 2 - 0.7, 0.24, -d / 2 + 0.7], [-w / 2 + 0.7, 0.24, -d / 2 + 0.7], "#1d2629", { gloss: 0.9, night: 0.3 });
  for (const [x, z, ww, dd] of [[0, d / 2 - 0.3, w - 0.5, 0.06], [0, -d / 2 + 0.3, w - 0.5, 0.06], [w / 2 - 0.3, 0, 0.06, d - 0.6], [-w / 2 + 0.3, 0, 0.06, d - 0.6]] as const) k.box(x, 0.22, z, ww, 1.05, dd, "#9fbcc4", { gloss: 0.9 });
  k.solid(0, 0, w, d, -0.4, 1.27);
}

/** one mud house of the miniature old town, knee high: its rooms, the wall of its yard */
function mudHouse(k: Kit, w: number, d: number, h: number, seed: number): void {
  const col = [MUD, MUD2, "#dcbd8e", "#c49f6d"][seed % 4]!;
  k.lod(1);
  k.box(0, -0.1, -d * 0.2, w, h + 0.1, d * 0.5, col, { sat: true });
  k.lod(2);
  k.box(-w * 0.32, -0.1, d * 0.24, w * 0.34, h * 0.8 + 0.1, d * 0.42, MUD2, { sat: true });
  if (seed % 3 === 0) k.box(w * 0.2, h, -d * 0.2, w * 0.4, 0.12, d * 0.4, "#e0c79c", { sat: true });
}

export function* shaheedPhase2(k: Kit, c: SiteCtx): Gen {
  const life = c.life, rnd = rng(2017);
  const lake: P2[] = [[-163, 166], [-172, 166], [-179, 172], [-182, 186], [-181, 202], [-175, 216], [-164, 227], [-150, 233.5], [-136, 234], [-122, 229.5], [-110, 222], [-99, 212], [-91, 199], [-88, 185], [-90, 172], [-97, 171], [-99.5, 180], [-103, 190], [-111, 196.5], [-121, 199.5], [-131, 199.5], [-141, 196], [-150, 188], [-157, 177]];
  const stream: P2[] = [[-214, 190], [-213, 198], [-205, 199], [-200, 193], [-197, 182], [-192, 173], [-185, 166], [-177, 163], [-168, 162], [-163, 157], [-169, 153], [-179, 151], [-191, 153.5], [-201, 161], [-209, 171], [-213, 181]];
  const moat: P2[] = [[64, -61.5], [72, -57.8], [88, -57.6], [94.4, -54], [97.2, -42], [101.2, -34], [106.2, -27.6], [111.2, -25.7], [124, -24.4], [128.8, -18.2], [124.8, -9.2], [121.6, -3.6], [122.4, -0.4], [127.8, 9.6], [129.2, 17], [127.8, 25], [131.4, 28.4], [134.6, 14], [136.4, 0], [136.6, -18.4], [127, -31], [116, -42], [106.4, -51.4], [96.6, -58.6], [85, -62.6], [74, -63.9], [67, -63]];
  const harbour: P2[] = [[39.6, -33], [39.6, -24], [43, -18], [48, -16.8], [52, -20.5], [53.4, -28], [52.6, -34], [49.6, -38.4], [44, -38]];
  // (level ground for the three oval cafés)
  const pads = ([[-278, 186], [-191, 253], [-13, 152]] as const).map(([x, z]) => { let y = -Infinity; for (let i = 0; i < 33; i++) { const a = i * TAU / 16, r = i === 32 ? 0 : i < 16 ? 9 : 18; y = Math.max(y, c.ground(x + Math.cos(a) * r, z + Math.sin(a) * r)); } return [x, z, y] as const; });
  let steps = 0;
  // the hills: along the ring road and round the theatre of steps (the banks over the drive's two mouths are their own: carParkMouth)
  const hills = (x: number, z: number): number => {
    let h = 0;
    for (const [a, b, r, t] of [[-40, 178, 26, 1.7], [10, 142, 22, 1.4], [58, 101, 20, 1.5], [-262, 252, 20, 1.3], [-300, 172, 16, 1.2], [-90, 84, 24, 1.1], [44, 80, 22, 0.9], [-240, 196, 18, 0.6], [148, -8, 14, 1.2]] as const) { const d = Math.hypot(x - a, z - b); if (d < r) h = Math.max(h, t * (0.5 + 0.5 * Math.cos(d / r * Math.PI))); }
    // (the ground behind the lake's steps, brought up to their top)
    const dx = x + 138, dz = z - 189, d = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
    if (d > 52.3 && d < 82 && a > 1.35 && a < 3.1 && steps) h = Math.max(h, (steps - 0.07 - c.ground(x, z)) * Math.min(1, (82 - d) / 22, (d - 52.3) / 1.2, (a - 1.35) / 0.25, (3.1 - a) / 0.25));
    for (const [px, pz, y] of pads) { const w = Math.min(1, (31 - Math.hypot(x - px, z - pz)) / 10); if (w > 0) h += (y - c.ground(x, z) - h) * w; }
    return h;
  };
  const waters = [{ ring: lake, flat: 8, slope: 0.1 }, { ring: stream, flat: 3, slope: 0.12 }, { ring: moat, flat: 4 }, { ring: harbour, flat: 4 }];
  const land = new Land(c, { edge: P2_EDGE, cell: 7, waters, bump: hills });
  steps = land.waters[0]!.y + land.waters[0]!.rim + 1.12;
  yield* land.make();
  yield* land.draw(k, lawnTint(GRASS, 3));
  const at = (x: number, z: number) => land.at(x, z), P = new Planting(k, land, 2017);
  const put = (x: number, z: number, yaw: number, fn: () => void, up = 0.05): void => { k.patch(x, z); k.place(x, at(x, z) + up, z, yaw, fn); };
  for (const [i, w] of land.waters.entries()) { yield* water(k, land, w, { deep: i === 2 || i === 3 ? "#2f7a70" : "#2a5f50", shallow: "#5b9c8c", shore: i === 2 ? "#efeade" : STONE, wide: i === 2 ? 0.6 : 0.8, rocks: i === 1 ? 2.8 : 0 }); P.shape(w.ring, 1.5); yield; }

  // ---- the ways: the red track, the stone walks, the paths --------------------------------------------------
  const lay = function* (ls: readonly number[][], w: number, col: string, lift: number, border?: string): Gen {
    for (const [i, l] of ls.entries()) {
      for (const r of onLand(land, pts(l), w * 0.6)) { k.patch(r[0]![0], r[0]![1]); ribbon(k, land, rounded(r), w, col, { lift: lift + (i % 6) * 0.003, border, close: border ? 0.007 : 0.02 }); P.line(r, w + 0.8); yield; }
    }
  };
  // (a short way from a path to somebody's door, just under the paths themselves)
  const link = (l: P2[], w = 2.4): void => { k.patch(l[0]![0], l[0]![1]); ribbon(k, land, l, w, WALK, { lift: 0.034 }); P.line(l, w + 0.8); };
  yield* lay(P2_PATHS.filter((_, i) => i !== 13), 2.6, WALK, 0.045);
  yield* lay(P2_TRACK, 3.4, TRACK, 0.07);
  yield* lay(P2_PAVED, 5, STONE, 0.095, "#a9a294");
  // (its stone is of three colours, sand, buff and grey, laid as they come)
  const tones = ["#b9b0a0", "#a5a29b", "#e6dcc6", "#c9b48e", "#97958f"];
  const plaza: P2[] = [[55, -66.5], [36, -51.5], [33, -38], [31.4, -22], [31, -5], [21, 2.6], [4, -1.6], [7, 6], [10, 22], [12.5, 28.5], [-6, 45.5], [-3, 50.5], [17, 39], [22, 31], [30, 21], [42, 9.5], [48, -1], [57, -13], [54, -17], [49, -13.5], [42, -14.6], [37.4, -23], [37.4, -36], [42.6, -42], [50, -43], [60, -57]];
  for (const [i, l] of P2_PAVED.entries()) for (const r of onLand(land, pts(l), 3)) yield* slabs(k, land, { line: rounded(r), wide: 4.5, not: (x, z) => polyDist(x, z, plaza) < 1.2 || P2_PAVED.slice(0, i).some(o => lineDist(x, z, pts(o)) < 3.4) }, tones, 0.129, 1.1);
  // the square between the restaurant, the hall and the old town's harbour
  k.patch(35, -5); drape(k, land, plaza, "#cdc4b2", 0.148); yield; yield* slabs(k, land, { ring: plaza, yaw: 0.6435 }, tones, 0.166); P.shape(plaza, 0.5);
  // the white wedges that mark out the track, metre by metre
  for (const l of P2_TRACK) for (const [i, q] of along(rounded(pts(l)), 21, 2.7).entries()) if (i % 2 === 0 && land.inside(q.x, q.z) > 1.5) put(q.x, q.z, q.a, () => { k.lod(1); k.roof(0, 0, 0, 0.5, 0.85, 1.5, WHITE); k.solid(0, 0, 0.5, 1.5, 0, 0.8); });
  yield;

  // ---- the gate building on Soor Street -------------------------------------------------------------------
  put(-101.8, 16.5, 0.6435, () => {
    const L = 92, D = 9.4, H = 4.9;
    k.lod(0);
    for (const s of [-1, 1]) {
      // two wings of dark glass, the way in to the park between them
      const cx = s * (L / 4 + 2.4), w = L / 2 - 4.8, hw = (w - 0.6) / 2, dark = { gloss: 0.85, night: 0.5 };
      k.box(cx, -0.6, 0, w + 0.6, 0.8, D + 0.4, GREY, { grain: "stone" });
      // (its glass stops short of the stone at each end: the two never share a face)
      // (a lobby let into its park side, in the middle)
      for (const q of [-1, 1]) k.box(cx + q * (3.2 + (hw - 3.2) / 2), 0.15, 0, hw - 3.2, H - 0.6, D - 1.2, "#3f545d", dark);
      k.box(cx, 0.15, -1.6, 6.4, H - 0.6, D - 4.4, "#3f545d", dark); k.box(cx, 3.45, D / 2 - 2, 6.6, H - 3.9, 2.9, LIME);
      for (const q of [-1, 1]) k.box(cx + q * 3.2, 0.15, D / 2 - 2, 0.3, 3.4, 2.9, LIME);
      k.place(cx, 0.2, D / 2 - 0.72, 0, () => glassFront(k, 6.04, 3.22, { frame: "#23282b", room: "lobby", back: "#cbbb9c", deep: 2.6, doors: [-1.3, 1.3], open: true }));
      k.lod(0);
      k.box(s * (L / 2 - 1.2), 0.15, 0, 2.2, H - 0.7, D - 0.6, LIME, { grain: "ashlar" }); k.box(s * 5.6, 0.15, 0, 1.6, H - 0.7, D - 0.6, LIME, { grain: "ashlar" });
      k.solid(cx, 0, w, D - 1, -0.6, H);
      k.lod(1);
      for (let i = 1; i < 14; i++) for (const q of [-1, 1]) if (q < 0 || Math.abs(i - 7) > 1) k.box(s * 4.8 + s * w * i / 14, 0.15, q * (D / 2 - 0.58), 0.1, H - 0.7, 0.12, "#23282b");
      k.lod(0);
    }
    k.box(0, H - 0.55, 0, L, 0.55, D, "#53585b");
    k.box(0, 0.02, 0, 9.2, 0.13, D + 3, STONE); k.solid(0, 0, 9.2, D + 3, -0.4, 0.15); k.solid(0, 0, L, D, H - 0.55, H);
    // the steel fins over its roof and down its park side
    k.lod(1);
    for (let i = 0; i <= 44; i++) { const x = -L / 2 + 0.6 + (L - 1.2) * i / 44; k.box(x, H, -0.4, 0.14, 0.75, D - 0.9, "#a9adaf"); }
    k.box(0, H + 0.75, 3.6, L, 0.16, 0.2, "#c5c8c9"); k.box(0, H + 0.75, -4.2, L, 0.16, 0.2, "#c5c8c9");
    for (const z of [D / 2 + 0.06, -D / 2 - 0.06]) k.sign(0, H - 0.5, z, 7.4, 1.05, { ar: "حديقة الشهيد", en: "AL SHAHEED PARK", style: "plate", bg: "#53585b", fg: "#ffffff" }, { night: 1, yaw: z > 0 ? 0 : Math.PI });
    for (const x of [-3.2, 0, 3.2]) { k.box(x, H - 0.68, 0, 0.5, 0.1, D - 2, "#ffefcc", { night: 1 }); k.lampLight(life.lamps, x, H - 0.8, 0); }
    hang(k, life, "chat", 2, 5.8, 0, 3, 1.3, 0.15); hang(k, life, "wait", -3, 5.4, 0.4, 2, 1, 0.15); hang(k, life, "enter", 20, D / 2 + 0.2, Math.PI, 3); hang(k, life, "enter", -20, D / 2 + 0.2, Math.PI, 3);
    // its long paved apron on the park's side
  });
  k.patch(-95, 24);
  drape(k, land, rect(-101.8 + 0.6 * 7.4, 16.5 + 0.8 * 7.4, 92, 5, 0.6435), "#c6c1b6", 0.052);
  P.shape(rect(-101, 17.5, 94, 18, 0.6435), 0.5);
  drape(k, land, [[-103, 15], [-94, 30], [-80, 42], [-70, 50], [-61, 43], [-63, 36], [-78, 22], [-90, 9]], STONE, 0.062); P.shape([[-103, 15], [-70, 50], [-61, 43], [-90, 9]], 1);
  // the two mouths of the drive to the car park under it, each where the drive ends
  for (const [x, z, dx, dz, run, left, right, back] of [[-54.5, 16, -0.78, 0.626, 5.4, 5, 5.4, 9], [-160.5, 101, 0.813, -0.582, 5.6, 6, 3.9, 13]] as const) {
    k.patch(x, z); k.place(x, c.ground(x, z) + 0.05, z, Math.atan2(-dx, -dz), () => carParkMouth(k, c, run, left, right, back));
    P.shape(([[-5.2 - left, 6], [5.2 + right, 6], [5.2 + right, -9.5 - back], [-5.2 - left, -9.5 - back]] as const).map(([u, v]) => [x - dz * u - dx * v, z + dx * u - dz * v] as P2), 0.6);
  }
  yield;

  // ---- the hall under its sloping green roof ------------------------------------------------------------------
  put(54.5, 33.5, 0.6435, () => {
    const L = 68, D = 29, y = (x: number, z: number) => 6.6 - (z + D / 2) / D * 2.4 - 0.25 * (x / L + 0.5), R: P2[] = [[-L / 2, -D / 2], [-L / 2, D / 2], [L / 2, D / 2], [L / 2, -D / 2]];
    slab(k, c, R, y, 1.1, SEDUM2, "#3b3a37");
    // the planting on it, in bands
    k.lod(0);
    for (let i = 0; i < 9; i++) { const a = -L / 2 + 1 + i * 5.4, b = a + 3 + (i % 3) * 0.8; if (b < L / 2 - 20) upBand(k, a, b, -D / 2 + 0.8, D / 2 - 0.8, (x, z) => y(x, z) + 0.05, i % 2 ? SEDUM : "#8d9552"); }
    // the walls set back under it, up to its soffit: stone behind and at its far end; to the walk, four tall glazed bays between stone piers, their rooms lit; to the covered terrace, one more
    const w0 = -L / 2 + 13, w1 = L / 2 - 1.5, z0 = -D / 2 + 3.4, z1 = D / 2 - 1.2, up = (x: number, z: number) => y(x, z) - 1.02;
    const wall = (a: P2, b: P2, y0: number, col = LIME): void => k.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], up(...b), b[1]], [a[0], up(...a), a[1]], col, { both: true, grain: col === LIME ? "ashlar" : undefined });
    k.box((w0 + w1) / 2, -0.5, 0, w1 - w0 + 6, 0.62, D - 2, "#bdb8ac");
    wall([w1, z1], [w0, z1], 0.1); wall([w1, z0], [w1, z1], 0.1); wall([w0, z1], [w0, 10], 0.1); wall([w0, -5], [w0, z0], 0.1); wall([w0, 10], [w0, -5], 3.1);
    wall([w0, z0], [w1, z0], 4.1, "#3b3a37");
    for (let i = 0; i < 5; i++) k.box(w0 + 0.35 + i * 13.2, 0.1, z0 + 0.3, 0.7, 4.06, 0.9, LIME, { grain: "ashlar" });
    for (const [i, [room, doors, back]] of ([["lobby", [-1.3, 1.3], "#d8c7a8"], ["bare", [], "#b98d5f"], ["lobby", [0], "#c9b48e"], ["bare", [], "#b98d5f"]] as const).entries()) k.place(w0 + 6.95 + i * 13.2, 0.12, z0 + 0.1, Math.PI, () => glassFront(k, 12.44, 3.96, { frame: DARK, room, doors, back, deep: 4, gap: 2.1, life, open: true }));
    k.place(w0 + 0.1, 0.12, 2.5, -Math.PI / 2, () => glassFront(k, 14.9, 2.96, { frame: DARK, room: "tables", doors: [0], deep: 3, gap: 2.1, life, open: true }));
    k.solid((w0 + w1) / 2, (z0 + z1) / 2, w1 - w0, z1 - z0, -0.5, 3.3); k.solid((w0 + w1) / 2, 0, w1 - w0 + 6, D - 2, -0.5, 0.12);
    // the columns of the overhang
    k.lod(0);
    for (const x of [-L / 2 + 2, -L / 2 + 8]) for (const z of [-D / 2 + 2.5, D / 2 - 2.5]) { k.cyl(x, -0.4, z, 0.26, y(x, z) - 0.7, "#d9d5ca", { seg: 8, caps: false }); k.solid(x, z, 0.5, 0.5, 0, 4); }
    for (let i = 0; i < 4; i++) { const z = -D / 2 + D * (i + 0.5) / 4, t = y(0, z); k.solid(0, z, L, D / 4, t - 1.2, t - 0.15); }
    // the plant deck let into it, and the skylight
    k.box(22, 5.1, -3.5, 13, 0.9, 11, "#55575a"); for (let i = 0; i < 6; i++) k.box(18 + (i % 3) * 4, 6, -6 + Math.floor(i / 3) * 4.4, 2.8, 1.1, 2.6, "#c3c5c4");
    k.sign(w0 + 6.95, 4.18, z0 - 0.17, 6.4, 0.8, { ar: "القاعة متعددة الأغراض", en: "MULTIPURPOSE HALL", style: "plate", bg: "#3b3a37", fg: "#f3f2ec" }, { night: 0.9, yaw: Math.PI });
    // (lamps in the soffit)
    for (let i = 0; i < 6; i++) { const x = w0 + 4 + i * 9, z = z0 - 1.7; k.box(x, y(x, z) - 1.16, z, 0.6, 0.08, 0.6, "#ffefcc", { night: 1 }); if (i % 2 === 0) k.lampLight(life.lamps, x, y(x, z) - 1.3, z); }
    for (const z of [-7, 4]) k.box(-L / 2 + 6, y(-L / 2 + 6, z) - 1.16, z, 0.6, 0.08, 0.6, "#ffefcc", { night: 1 }); k.lampLight(life.lamps, -L / 2 + 6, 4, 0);
    hang(k, life, "chat", -L / 2 + 5, 0, 0, 3, 1.4);
  });
  // (from its doors over the grass to the stone walk)
  for (const u of [-14.05, 12.35]) link([[54.5 + 0.8 * u - 0.6 * 13, 33.5 - 0.6 * u - 0.8 * 13], [54.5 + 0.8 * u - 0.6 * 25, 33.5 - 0.6 * u - 0.8 * 25]], 4);
  P.shape(rect(54.5, 33.5, 70, 31, 0.6435), 1);
  yield;

  // ---- the restaurant round its green court -----------------------------------------------------------------------
  {
    const R: P2[] = [[-12.5, -13], [-2, -5], [6, -4], [22, 0], [27.5, -5], [29.5, -14], [28.5, -29], [20, -34.5], [11, -38.5], [2, -30]], Q: P2[] = [[-1, -14.5], [7, -9.5], [18, -8.5], [20.5, -14], [19, -26], [11, -29]], y = at(9, -18), top = y + 4.7;
    k.patch(9, -18);
    k.place(0, 0, 0, 0, () => {
      slab(k, c, R, (x, z) => top + 0.012 * (x - 9) - 0.01 * (z + 18), 0.9, SEDUM, "#57534a", [Q]);
      const scaled = (f: number) => R.map(([x, z]) => [9 + (x - 9) * f, -18 + (z + 18) * f] as P2), r2 = scaled(0.88), base = scaled(0.98), n = R.length, FL = y + 0.12;
      // its floor, out to the edge of the roof
      fill(k, base, FL, "#c4bba9", { walk: c }, [Q]); for (let i = 0; i < n; i++) face(k, base[i]!, base[(i + 1) % n]!, y - 0.5, FL, "#a9a294");
      // its walls: stone, and between the stone the dining room's glass, with doors to the square
      const open: Record<number, { room: Room; doors: number[] }> = { 1: { room: "counter", doors: [1.2] }, 2: { room: "tables", doors: [-3.6, 3.6] }, 4: { room: "tables", doors: [] }, 5: { room: "tables", doors: [] }, 9: { room: "tables", doors: [] } };
      for (let i = 0; i < n; i++) {
        const a = r2[i]!, b = r2[(i + 1) % n]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, g = open[i], on = (t: number, r = 0): P2 => [a[0] + ux * t - uz * r, a[1] + uz * t + ux * r], w = Math.min(L - 1.4, 13.4), W = (t0: number, t1: number, y0: number): void => face(k, on(t0), on(t1), y0, top - 0.6, LIME, { grain: "ashlar" });
        k.lod(0);
        if (!g) { W(0, L, y - 0.4); solidWall(k, a, b, y - 0.6, top - 0.6, 0.5); k.lod(1); for (let h = 1; h < 3.8; h += 0.9) face(k, on(0, 0.03), on(L, 0.03), y + h, y + h + 0.05, "#c5b99f"); continue; }
        W(0, (L - w) / 2, y - 0.4); W((L + w) / 2, L, y - 0.4); W((L - w) / 2, (L + w) / 2, FL + 3); solidWall(k, a, b, y - 0.6, top - 0.6, 0.5);
        // (a reveal of stone round the glass)
        k.place(...((p: P2): V3 => [p[0], FL, p[1]])(on(L / 2)), Math.atan2(-uz, ux), () => { for (const s of [-1, 1]) k.box(s * (w / 2 - 0.1), 0, 0.05, 0.24, 3.06, 0.5, LIME); k.box(0, 2.9, 0.05, w - 0.4, 0.16, 0.5, LIME); k.place(0, 0, 0, 0, () => glassFront(k, w - 0.46, 2.88, { frame: "#3a3c3e", deep: 2.5, life, ...g })); });
      }
      // the court: glass all round it, in frames
      for (let i = 0; i < Q.length; i++) {
        const a = Q[i]!, b = Q[(i + 1) % Q.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.round(L / 2);
        k.lod(0); face(k, a, b, y, top - 0.95, "#5b7a86", { gloss: 0.8, night: 0.6 }); solidWall(k, a, b, y, top - 0.6, 0.2);
        k.lod(1); for (let j = 0; j < m; j++) k.box(a[0] + (b[0] - a[0]) * j / m, y, a[1] + (b[1] - a[1]) * j / m, 0.12, 4, 0.12, "#3a3c3e", { yaw: Math.atan2(-(b[1] - a[1]), b[0] - a[0]) });
      }
      const [a, b] = [r2[2]!, r2[3]!], yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      k.place((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, yaw, () => { k.lod(1); k.sign(0, FL + 3.12, 0.12, 4.6, 0.5, { ar: "مطعم السور", en: "AL SOOR TERRACE", style: "plate", bg: "#3a3c3e", fg: "#f3f2ec" }, { night: 0.9 }); for (const x of [-4.6, 0, 4.6]) { k.box(x, FL + 3.56, 1.2, 0.5, 0.08, 0.5, "#ffefcc", { night: 1 }); k.lampLight(life.lamps, x, FL + 3.4, 1.2); } });
      // tables in the court (nobody can be sent there: it's reached from the dining room), and out on the square
      const nobody = { ...life, hangouts: [] };
      for (const [x, z, t] of [[11, -20, 0.4], [14, -14, 1.2], [8, -15, 2.3]] as const) k.place(x, y + (z > -15 ? -0.06 : 0.05), z, t, () => table(k, nobody, 4, "#4b4d4f", WHITE));
    });
    // the stone of the square, up to its doors
    k.patch(12, -1); drape(k, land, [[-2.4, -5.4], [6, -4.3], [21.8, -0.4], [26.6, -4.6], [31.1, -5], [31, -3.5], [21, 2.7], [4, -1.5]], "#cdc4b2", 0.136);
    P.shape(R, 1.5);
  }
  for (const [x, z, w, d, yaw, n] of [[18.5, 13.5, 12, 10, -0.62, { ar: "قهوة الحديقة", en: "PARK COFFEE" }], [8, 53.5, 9, 9, -2.45, null], [-27, 76.5, 12, 9, 0.93, { ar: "عصائر", en: "JUICE BAR" }]] as [number, number, number, number, number, Name | null][]) { put(x, z, yaw, () => kiosk(k, c, w, d, n)); P.shape(rect(x, z, w + 2, d + 2, yaw), 0.5); }
  link([[-23.2, 79.3], [-18.5, 82.6], [-10.5, 84.8]]); link([[5.3, 50.3], [2.6, 47]]);
  for (const [x, z, w, d] of [[-2, 14, 10, 9], [-62, 58, 9.5, 10], [15.5, 68, 9.5, 9.5]] as const) { put(x, z, 0.55, () => lightWell(k, w, d)); P.shape(rect(x, z, w, d, 0.55), 1.5); }
  yield;

  // ---- the miniature of old Kuwait -----------------------------------------------------------------------------------
  k.patch(100, 0);
  drape(k, land, P2_OLD_TOWN, "#dba985", 0.055);
  const inTown = (x: number, z: number) => polyDist(x, z, P2_OLD_TOWN) < -0.4;
  yield* slabs(k, land, { ring: P2_OLD_TOWN, yaw: 0.9 }, ["#d39c76", "#e2b592", "#cf9670"], 0.066, 1.6, 1.6, 0.4);
  // its quarters: beds of sand between the lanes, white walls folded along them, hundreds of little mud houses in each
  const quarters: P2[][] = [
    [[81, -54.5], [91.5, -52.6], [94.4, -41.5], [98.6, -32], [105, -25], [123, -22], [125.6, -18], [121.5, -9.6], [117, -12.4], [104.5, -20.5], [95, -33.5], [86.5, -44], [81.5, -46.5]],
    [[80.6, -22], [83.4, -27], [88, -26.5], [92, -21], [91.5, -12], [87, -3.4], [83.6, -4], [79.4, -11]],
    [[94, -7], [98, -10.5], [101, -9], [107.6, 4], [106.2, 20], [104, 34.6], [100, 36.6], [97, 31], [101, 22], [96.4, 12], [89.4, 2.6]],
    [[117, -7.5], [118.6, -3], [120, 1.4], [123, 6.4], [126, 14], [124.4, 23], [117.6, 33.6], [114.5, 36.6], [113, 32], [114.8, 18], [113.8, 5], [115.4, -5]],
  ];
  const lane: P2[] = [[83, -43], [90, -33], [98, -21.5], [105, -13], [110.4, -5], [111.2, 6], [110.6, 18], [108.6, 32], [104, 41], [95, 46]];
  drape(k, land, [[81, 36], [89, 30], [96, 42], [99, 48], [91, 53.4], [85, 53], [78, 37.5]], "#e2d3b0", 0.074);
  let houses = 0;
  const walks = quarters.map(q => q.map((a, i) => { const b = q[(i + 1) % q.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s = polyDist(m[0] + nx * 0.3, m[1] + nz * 0.3, q) > 0 ? 1 : -1; return { a, b, L, nx: nx * s, nz: nz * s, wall: inTown(m[0] + nx * s * 2.4, m[1] + nz * s * 2.4) }; }));
  for (const [n, q] of quarters.entries()) {
    k.patch(...q[0]!);
    drape(k, land, q, "#ddcaa2", 0.078);
    for (const e of walks[n]!) {
      if (!e.wall) continue;
      const m = Math.max(1, Math.round(e.L / 4.5));
      for (let i = 0; i < m; i++) {
        const at2 = (t: number): P2 => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t], p0 = at2(i / m), p1 = at2((i + 1) / m), y0 = Math.min(at(...p0), at(...p1)), h = (j: number) => j % 2 ? 1.25 : 0.8, ox = e.nx * 0.3, oz = e.nz * 0.3;
        k.lod(0);
        k.quad([p0[0] + ox, y0 - 0.1, p0[1] + oz], [p1[0] + ox, y0 - 0.1, p1[1] + oz], [p1[0], y0 + h(i + 1), p1[1]], [p0[0], y0 + h(i), p0[1]], WHITE, { both: true });
        k.quad([p0[0], y0 + h(i), p0[1]], [p1[0], y0 + h(i + 1), p1[1]], [p1[0] - ox, y0 + h(i + 1), p1[1] - oz], [p0[0] - ox, y0 + h(i), p0[1] - oz], "#fbfaf6", { both: true });
        k.quad([p0[0] - ox, y0 - 0.1, p0[1] - oz], [p1[0] - ox, y0 - 0.1, p1[1] - oz], [p1[0] - ox, y0 + h(i + 1), p1[1] - oz], [p0[0] - ox, y0 + h(i), p0[1] - oz], WHITE, { both: true });
        solidWall(k, p0, p1, y0, y0 + 1.1, 0.5);
      }
    }
    yield;
    const [bx0, bz0, bx1, bz1] = [Math.min(...q.map(p => p[0])), Math.min(...q.map(p => p[1])), Math.max(...q.map(p => p[0])), Math.max(...q.map(p => p[1]))];
    for (let x = bx0; x < bx1; x += 1.62) for (let z = bz0; z < bz1; z += 1.62) {
      if (rnd() < 0.12) continue;
      const X = x + 0.8 + (rnd() - 0.5) * 0.4, Z = z + 0.8 + (rnd() - 0.5) * 0.4;
      if (polyDist(X, Z, q) > -1.15) continue;
      houses++;
      k.patch(X, Z); k.place(X, at(X, Z) + 0.07, Z, 0.64 + (n % 2 ? 0.25 : 0) + Math.floor(rnd() * 4) * Math.PI / 2, () => mudHouse(k, 0.95 + rnd() * 0.4, 0.95 + rnd() * 0.35, 0.42 + rnd() * 0.42, houses));
      if (houses % 40 === 0) yield;
    }
    }
  // the folded white shades over the lane
  for (const [i, q] of along(lane, 7.2, 0, 3).entries()) { put(q.x, q.z, q.a, () => {
    const h = 3.4 + (i % 3) * 0.4, a: V3 = [-3, h, -2.9], b: V3 = [3, h + 0.6, -2.4], t: V3 = [0.4 * (i % 2 ? 1 : -1), h + 1.3, 0.3], d: V3 = [2.8, h, 3.2], e: V3 = [-2.6, h + 0.7, 3];
    k.lod(0); k.tri(a, t, b, WHITE, { both: true, night: 0.15 }); k.tri(b, t, d, "#e8e6de", { both: true, night: 0.15 }); if (i % 2) k.tri(d, t, e, WHITE, { both: true, night: 0.15 }); else k.tri(a, e, t, "#dedcd4", { both: true, night: 0.15 });
    for (const p of [a, b, d, ...(i % 2 ? [] : [e])]) { k.lod(1); k.cyl(p[0], 0, p[2], 0.05, p[1], "#c9cccc", { seg: 5, caps: false }); k.solid(p[0], p[2], 0.15, 0.15, 0, p[1]); }
    if (i % 3 === 1) k.lampLight(life.lamps, 0, h - 0.3, 0);
  }); }
  hang(k, life, "browse", 103, -15.4, 0.6, 3, 2, at(103, -15)); hang(k, life, "stroll", 111, 10, 0, 3, 3, at(111, 10)); hang(k, life, "browse", 100, 43.6, 0.6, 3, 2, at(100, 43.6));
  yield;
  put(119, 12, 0.64, () => { k.lod(0); k.box(0, 0, 0, 3.4, 1.2, 2.6, "#e7dbc2"); k.cyl(1.9, 0, -1.2, 0.3, 3.4, "#e7dbc2", { seg: 8, top: 0.24 }); k.cyl(1.9, 3.4, -1.2, 0.36, 0.16, "#d8c9a8", { seg: 8 }); k.cyl(1.9, 3.56, -1.2, 0.26, 0.5, "#e7dbc2", { seg: 8, top: 0.02 }); k.solid(0, 0, 3.6, 2.8, 0, 1.2); });
  // the wall and its gate block, of mud, across the west end, and the timber way in over the water
  put(69.5, -21, 0.6435, () => {
    k.lod(0);
    k.box(0, 0, 0, 19, 3.4, 9.5, "#dfb368"); k.box(0, 3.4, 0, 19.3, 0.5, 9.8, "#d3a659"); for (const s of [-1, 1]) k.quad([-9.7, -0.1, s * 5.4], [9.7, -0.1, s * 5.4], [9.5, 3.4, s * 4.75], [-9.5, 3.4, s * 4.75], "#e3ba70", { both: true });
    k.box(-11.5, 0, 0, 4.4, 4.4, 5, "#d9ab5e"); for (let i = 0; i < 4; i++) k.box(-13.2 + i * 1.15, 4.4, 2.3, 0.6, 0.55, 0.4, MUD), k.box(-13.2 + i * 1.15, 4.4, -2.3, 0.6, 0.55, 0.4, MUD);
    k.quad([-7, 0.1, -5.46], [-2, 0.1, -5.46], [-2, 2.8, -4.94], [-7, 2.8, -4.94], "#5a4128", { both: true }); k.quad([1, 0.1, 5.46], [7, 0.1, 5.46], [7, 2.6, 4.96], [1, 2.6, 4.96], "#6e8b93", { gloss: 0.7, night: 0.6 });
    k.solid(0, 0, 19, 10.6, 0, 3.9); k.solid(-11.5, 0, 4.4, 5, 0, 4.4);
    k.sign(-4.5, 2.9, -4.92, 4.2, 0.6, { ar: "الكويت القديمة", en: "OLD KUWAIT", style: "plate", bg: "#5a4128", fg: "#f1e2bf" }, { night: 0.6, yaw: Math.PI });
    hang(k, life, "browse", 4, 6.4, Math.PI, 3, 1.5);
  });
  k.patch(46.5, -28); k.place(46.3, land.waters[3]!.y + 0.02, -27, 0.15, () => props.dhow(k), 0.55);
  yield;

  // ---- the white miniatures of the new city, on the lawn -----------------------------------------------------------------
  const minis: [number, number, number][] = [[41, -91, 0], [50, -86, 1], [32, -84, 2], [28, -76.5, 3], [24.5, -70.5, 4], [43, -77, 5], [30, -65.5, 6], [18.5, -65, 7], [-11.5, -36.5, 8], [-6, -42, 9], [2, -50.5, 10], [10, -58, 3], [36, -72, 11], [-2, -35.5, 5]];
  for (const [x, z, t] of minis) { put(x, z, t * 0.8, () => {
    k.lod(0);
    const ped = () => { k.cyl(0, 0, 0, 1.7, 0.3, "#dedbd0", { seg: 10 }); k.solid(0, 0, 2.4, 2.4, 0, 0.3); };
    ped();
    if (t === 0) { for (const [a, h, r1] of [[0, 4.6, 0.52], [1.1, 3.7, 0.42]] as const) { k.cyl(a - 0.4, 0.3, 0, 0.3, h, WHITE, { seg: 8, top: 0.05 }); k.ball(a - 0.4, h * 0.62, 0, r1, "#e2eceb", { seg: 8 }); if (!a) k.ball(a - 0.4, h * 0.86, 0, 0.26, "#e2eceb", { seg: 8 }); } k.cyl(0.2, 0.3, 1, 0.1, 3, WHITE, { seg: 6, top: 0.03 }); }
    else if (t === 1) { k.box(0, 0.3, 0, 2.6, 0.9, 2.6, WHITE); k.ball(0, 1.2, 0, 0.9, "#ecebe5", { seg: 10, from: 0, to: 0.5 }); k.cyl(1.4, 0.3, 1.4, 0.13, 2.6, WHITE, { seg: 6 }); }
    else if (t === 2) { k.cyl(0, 0.3, 0, 0.3, 4.4, WHITE, { seg: 8, top: 0.18 }); k.cyl(0, 3, 0, 0.55, 0.5, "#e6e6e0", { seg: 10 }); k.cyl(0, 4.7, 0, 0.05, 0.9, WHITE, { seg: 5 }); }
    else if (t === 4) { for (let i = 0; i < 6; i++) { const q = i * 1.05; k.box(Math.cos(q) * 0.9, 0.3, Math.sin(q) * 0.9, 0.55, 2 + (i % 3) * 0.9, 0.55, i % 2 ? WHITE : "#e6e6e0", { yaw: q }); } }
    else if (t === 5) { k.box(0, 0.3, 0, 2.9, 0.5, 2, WHITE); for (let i = 0; i < 5; i++) k.box(-1.2 + i * 0.6, 0.8, 1, 0.12, 0.9, 0.12, WHITE); k.quad([-1.6, 1.7, 1.3], [1.6, 1.7, 1.3], [1.6, 1.2, -1], [-1.6, 1.2, -1], WHITE, { both: true }); }
    else if (t === 8) { for (const [a, b, h] of [[-0.8, 0, 1.6], [0.5, 0.7, 2.2], [0.6, -0.8, 1.3]] as const) { k.cyl(a, 0.3, b, 0.12, h, WHITE, { seg: 6 }); k.cyl(a, 0.3 + h, b, 0.2, 0.7, WHITE, { seg: 10, top: 0.95 }); } }
    else { const h = 1.8 + (t * 0.37) % 1.6; k.box(-0.5, 0.3, 0, 0.9, h, 1.1, WHITE); k.box(0.55, 0.3, 0.2, 0.8, h * 0.7, 0.9, "#e6e6e0"); if (t % 2) k.roof(-0.5, 0.3 + h, 0, 0.9, 0.7, 1.1, WHITE, { lean: 1 }); }
    k.solid(0, 0, 1.8, 1.8, 0.3, 2.4);
  }); P.disc(x, z, 2.2); }
  hang(k, life, "browse", 34, -78, 0.4, 4, 5, at(34, -78)); hang(k, life, "stroll", 14, -56, 0, 4, 9, at(14, -56));
  yield;

  // ---- the pergolas over the stone walk ---------------------------------------------------------------------------------------
  for (const [a, b, n] of [[[-17, 92.7], [-53.5, 119.7], 13], [[-78, 121], [-111, 144.2], 11]] as [P2, P2, number][]) {
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      put(x, z, Math.atan2(b[0] - a[0], b[1] - a[1]), () => {
        k.lod(0);
        k.box(0, 3.15, 0, 7.4, 0.32, 1.9, WHITE);
        for (const s of [-1, 1]) { k.box(s * 3.35, 0, 0, 0.36, 3.15, 1.7, WHITE); k.box(s * 3.35, 0, 0, 0.7, 0.5, 1.9, "#4a4b4b"); k.solid(s * 3.35, 0, 0.7, 1.9, 0, 3.15); }
        if (i % 3 === 1) { k.lod(1); k.box(0, 3.08, 0, 1.6, 0.07, 0.3, "#ffefcc", { night: 1 }); k.lampLight(life.lamps, 0, 3, 0); }
      });
      if (i % 6 === 5) yield;
    }
    for (let i = 1; i < n - 1; i += 3) { const t = (i + 0.5) / (n - 1), x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, u = Math.atan2(b[0] - a[0], b[1] - a[1]); put(x + Math.cos(u) * 2.1, z - Math.sin(u) * 2.1, u - Math.PI / 2, () => bench(k, life, "#8b6b4c"), 0.12); }
    P.line([a, b], 9);
  }
  yield;

  // ---- the lake: its steps, its fountains, the stone bridge --------------------------------------------------------------------
  const lw = land.waters[0]!, rim = lw.y + lw.rim;
  k.patch(-140, 230);
  // (three broad steps on its south-west shore, where the walk has left the water; from behind, three ways in over a short ramp each)
  const yb = rim + 0.07, R = 52.4, a0 = 1.52, a1 = 2.8, ways = [2, 7, 11];
  bowl(k, c, -138, 189, yb, 47.6, 3, 1.6, 0.35, a0, a1, "#cfc7b6", "#a9a08d", 14, ways);
  for (const w of ways) { const [p, q] = [0, 1].map(e => a0 + (a1 - a0) * (w + e) / 14) as [number, number], e = (a: number, r: number, y?: number): V3 => { const x = -138 + Math.cos(a) * r, z = 189 + Math.sin(a) * r; return [x, y ?? at(x, z) + 0.05, z]; }; deck(k, c, e(p, R, steps), e(q, R, steps), e(q, R + 0.9), e(p, R + 0.9), "#b9b09c"); }
  P.shape([...Array(9).keys()].map(i => a0 + (a1 - a0) * i / 8).flatMap((a, i, l) => i ? [[-138 + Math.cos(a) * 54, 189 + Math.sin(a) * 54] as P2] : [[-138 + Math.cos(l[8]!) * 46, 189 + Math.sin(l[8]!) * 46] as P2, [-138 + Math.cos(a) * 46, 189 + Math.sin(a) * 46] as P2, [-138 + Math.cos(a) * 54, 189 + Math.sin(a) * 54] as P2]), 1);
  for (let i = 0; i < 9; i++) { const a = a0 + 0.1 + i * 0.13, r = 48.1 + (i % 3) * 1.6, p = k.toWorld(-138 + Math.cos(a) * r, yb + 0.35 * (i % 3 + 1), 189 + Math.sin(a) * r); life.hangouts.push({ kind: "sit", what: "park", x: p.x, y: p.y, z: p.z, heading: k.yaw + Math.atan2(-Math.cos(a), -Math.sin(a)), r: 0.6, room: 1 }); }
  k.patch(-140, 214);
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; jet(k, -143 + Math.cos(a) * 8, lw.y, 214 + Math.sin(a) * 7, 2.6 + (i % 2) * 0.5, 0.42); }
  jet(k, -143, lw.y, 214, 5.2, 0.7);
  for (const [x, z] of [[-104, 212], [-170, 196]] as const) jet(k, x, lw.y, z, 4);
  // (the walk between the lake and the stream, over its culvert: a parapet each side)
  for (const s of [-1, 1]) { const q = along([[-176, 169.5], [-150, 157.4]], 3.4, s * 2.7, 1.7); for (const p of q) put(p.x, p.z, p.a + Math.PI / 2, () => { k.lod(0); k.box(0, -0.4, 0, 3.4, 1.0, 0.45, "#cfc7b6"); k.solid(0, 0, 3.4, 0.45, -0.4, 0.6); }); }
  // the cascade at the stream's head
  put(-216, 203, 2.2, () => { k.lod(0); for (let i = 0; i < 4; i++) { k.box(0, -0.3, -i * 1.3, 6 - i * 0.7, 0.7 + i * 0.42, 1.4, i % 2 ? "#b3a791" : "#c4b9a4"); k.box(0, 0.42 + i * 0.42, -i * 1.3 + 0.1, 2.4, 0.04, 1.35, "#bfe0df", { gloss: 0.9 }); k.box(0, 0.05 + i * 0.4, -i * 1.3 + 0.74, 2.3, 0.4, 0.06, "#d8eeee", { gloss: 0.6 }); } k.solid(0, -2, 6, 5, -0.3, 1.4); });
  P.disc(-216, 203, 5);
  // the round lawn left clear, a few low stones to sit on
  P.disc(-126, 178, 24);
  for (let i = 0; i < 6; i++) put(-126 + Math.cos(i * 1.05) * 17, 176 + Math.sin(i * 1.05) * 13, i * 1.05, () => block(k, life, 2.6, 0.8, "#6a6660", 0.42));
  hang(k, life, "stroll", -126, 176, 0, 5, 14, at(-126, 176)); hang(k, life, "chat", -118, 182, 0, 3, 1.4, at(-118, 182));
  yield;

  // ---- the cafés -----------------------------------------------------------------------------------------------------------------
  const ov: [number, number, number, number, number, Name, number][] = [[-278, 186, 7, 14, 0.12, { ar: "مقهى التلال", en: "HILLSIDE" }, 0], [-191, 253, 6.5, 13, -0.3, { ar: "مقهى البركة", en: "LAKESIDE" }, Math.PI / 2], [-13, 152, 13.5, 6.4, 0.6, { ar: "مقهى الغابة", en: "GROVE CAFE" }, -Math.PI / 2]];
  // (each has its doors towards the path that passes it, and a way to them)
  link([[-269, 184.9], [-265.6, 184.7]]); link([[-195.4, 267.4], [-197.2, 273.8]]); link([[-17.8, 145], [-21, 137.4]]);
  for (const [x, z, a, b, yaw, n, door] of ov) { put(x, z, yaw, () => ovalCafe(k, c, a, b, n, door)); P.shape(ellipse(x, z, a + 3, b + 3, 16, -yaw), 1); yield; }
  put(-210, 135.3, Math.PI / 4, () => {
    // the prayer room: a stone cube under a wide planted roof, two pairs of doors, the rugs and the niche behind the glass
    k.lod(0); k.box(0, -0.5, 0, 17, 0.6, 17, "#c9c1b0");
    k.place(0, 0.1, 0, 0, () => frontedBox(k, 13, 13, 3.7, { wall: LIME, grain: "ashlar", frame: "#4a3b2c", wide: 9.4, high: 2.95, deep: 4.2, head: 2.5, room: "prayer", back: "#e2d6bd", floor: "#6d4a3c", doors: [-3.2, 3.2], gap: 1.6, life }));
    slab(k, c, rect(0, 0, 17.4, 17.4), () => 4.2, 0.6, SEDUM2, "#4b4a45");
    k.lod(0);
    for (const s of [-1, 1]) for (const q of [-1, 1]) { k.box(s * 8.1, 0, q * 8.1, 0.4, 3.7, 0.4, "#d9d5ca"); k.solid(s * 8.1, q * 8.1, 0.4, 0.4, 0, 3.7); }
    // (tall slots of glass down its other sides, in deep frames)
    k.lod(1);
    for (const t of [0, 1, 2]) k.place(0, 0, 0, (t + 1) * Math.PI / 2, () => { for (let i = -2; i <= 2; i++) if (t !== 1 || i) { k.box(i * 2.2, 0.7, 6.53, 0.62, 2.3, 0.1, "#cdbf9f"); k.box(i * 2.2, 0.82, 6.56, 0.38, 2.06, 0.08, "#54707c", { gloss: 0.8, night: 0.6 }); } });
    k.solid(0, 0, 17, 17, -0.5, 0.1); k.solid(0, 0, 17.4, 17.4, 3.6, 4.2);
    k.box(3, 4.2, -2, 4, 1, 4, "#d6d2c8");
    k.sign(0, 3.18, 6.66, 3.4, 0.46, { ar: "مصلى", en: "PRAYER ROOM", style: "plate", bg: "#3a3c3e", fg: "#f3f2ec" }, { night: 0.7 });
    for (const x of [-3.2, 3.2]) { k.box(x, 3.52, 7.5, 0.4, 0.08, 0.4, "#ffefcc", { night: 1 }); k.lampLight(life.lamps, x, 3.4, 7.5); }
  });
  link([[-204.1, 141.2], [-201.2, 146]]); link([[-166.1, 140.2], [-164, 146.4]]);
  P.shape(rect(-210, 135.3, 19, 19, Math.PI / 4), 0.5);
  put(-168, 133, 0.25, () => {
    k.lod(0); k.box(0, -0.5, 0, 13, 0.6, 15, "#b9b5ab"); k.place(0, 0.1, -4.4, 0, () => frontedBox(k, 9, 5, 3, { wall: "#6d6a64", frame: "#2c2f32", wide: 8, high: 2.7, deep: 2.8, head: 2.35, room: "counter", doors: [2.7], life })); k.lod(0);
    // the white canopy, folded in triangles from its middle
    const m: V3 = [0, 4.9, 2], r: V3[] = [[-6, 3.6, -1.5], [-6.4, 4.3, 3], [-3, 3.5, 7], [2.6, 4.4, 7.2], [6.2, 3.5, 4], [6, 4.2, -1.2], [0, 3.6, -2]];
    for (let i = 0; i < r.length; i++) k.tri(m, r[i]!, r[(i + 1) % r.length]!, i % 2 ? "#e4e2da" : WHITE, { both: true, night: 0.15 });
    for (const p of [r[0]!, r[2]!, r[4]!, r[5]!]) { k.cyl(p[0], 0.1, p[2], 0.07, p[1] - 0.1, "#6d6a64", { seg: 5, caps: false }); k.solid(p[0], p[2], 0.2, 0.2, 0, 3.5); }
    k.solid(0, 0, 13, 15, -0.5, 0.1);
    for (const [x, z] of [[-3, 1.4], [2.4, 1], [-1, 4.4], [3.4, 4.6]] as const) k.place(x, 0.1, z, x, () => table(k, life, 4, "#4b4d4f"));
    k.lampLight(life.lamps, 0, 3.6, 2);
  });
  P.shape(rect(-168, 133, 15, 17, 0.25), 0.5);
  yield;

  // ---- skating, parkour, the climb in the trees ------------------------------------------------------------------------------------
  // (where the park's published plan has them, as near as what was built there leaves room: the skaters on the lawn
  // by the stream, the parkour yard in the corner of Soor and Al Maghreb Streets, the climb in the wood on the south bank)
  put(-238, 160, 0.35 + Math.PI, () => skatePark(k, c));
  P.shape(rect(-238, 160, 27, 18, 0.35), 1); link([[-237.4, 138.6], [-240.4, 152.4]], 3);
  put(-275.6, 161.4, 0.6435, () => parkour(k, c));
  P.shape(rect(-275.6, 161.4, 11.5, 8.5, 0.6435), 0.6); link([[-270.8, 160.4], [-266.4, 161.2]]);
  yield;
  const climb: P2[] = [[-70, 173], [-59, 167], [-48, 161], [-37, 155]];
  ropes(k, c, land, climb); P.line([[-76, 177], ...climb], 5);
  yield;

  // ---- lamps, benches, flags, people ----------------------------------------------------------------------------------------------------
  let lit = 0;
  for (const [ls, gap, off] of [[P2_TRACK, 30, -2.5], [P2_PAVED, 20, 3.2], [P2_PATHS.filter((_, i) => i !== 13), 26, 2]] as const) {
    for (const l of ls) for (const q of along(rounded(pts(l)), gap, off, 9)) { if (land.inside(q.x, q.z) < 1.5 || !P.ok(q.x, q.z, 0.05) || lit > 84) continue; lit++; put(q.x, q.z, q.a - Math.sign(off) * Math.PI / 2, () => postLamp(k, life, 4.2)); P.disc(q.x, q.z, 0.6); }
    yield;
  }
  for (const l of P2_PAVED) for (const [i, q] of along(pts(l), 9, i0(l), 6).entries()) if (i % 2 === 0 && land.inside(q.x, q.z) > 2 && P.ok(q.x, q.z, 0.1)) put(q.x, q.z, 0, () => bollardLight(k, life));
  for (const [x, z, a] of [[-58, 47, 2.6], [-36, 47.5, 3.1], [38, 4, 1.2], [36.5, -24, -1.5], [60, -60, 0.6], [-196, 190, 1.4], [-202, 212, 1.4], [-226, 233.5, 0.3], [-248, 208, -1.4], [-262, 176, 1.6], [-86.2, 194, -1.35]] as const) { put(x, z, a, () => bench(k, life, "#8b6b4c"), Math.min(...[-1, 1].map(s => at(x + s * Math.cos(a) * 0.7, z - s * Math.sin(a) * 0.7))) - at(x, z) - 0.03); P.disc(x, z, 1.2); }
  for (const [x, z] of [[-78, 34], [-84.5, 28.5], [-71, 39.5]] as const) { put(x, z, 0.6435, () => flagPole(k, 10)); P.disc(x, z, 1); }
  for (const [x, z, r] of [[-70, 95, 9], [-85, 105, 8], [0, 105, 8], [-236, 186, 9], [-248, 190, 7], [-30, 55, 7], [35, 75, 8], [108, 40, 4], [88, -40, 3]] as const) hang(k, life, "stroll", x, z, 0, 3, r, at(x, z));
  yield;

  // ---- the planting ------------------------------------------------------------------------------------------------------------------------
  // (the lawns people lie on, open)
  for (const [x, z, r] of [[-238, 188, 14], [-60, 108, 9], [-10, 103, 10], [20, -78, 16], [44, 80, 10]] as const) P.disc(x, z, r);
  // the beds: rows of clipped plants by the drive and the light wells, grasses on the banks, flowers by the walks
  const greens = ["#6d7f3d", "#7f8a45", "#8c7a42", "#5e7838"], blooms = ["#64803c", "#b0455a", "#6d8a42", "#d98a3a"], reeds = ["#a99a55", "#8f8e4a", "#b7a662", "#7f8a45"];
  for (const [x, z, w, d, a, kind] of [[-64, 1, 15, 1.8, 0.6435, 0], [-61.6, 4.4, 15, 1.8, 0.6435, 0], [-59, 7.6, 14, 1.8, 0.6435, 0], [-56, 10.6, 12, 1.8, 0.6435, 0], [-24, 20, 12, 1.8, 0, 0], [-26, 25, 13, 1.8, 0, 0], [-28, 30, 14, 1.8, 0, 0], [-31, 35, 14, 1.8, 0, 0], [-46, 62, 14, 1.8, 0.1, 0], [-45, 67, 15, 1.8, 0.1, 0], [-44, 72, 13, 1.8, 0.1, 0], [22, 60, 12, 5, 0.9, 1], [-30, 100, 14, 4, 0.63, 1], [-91, 122, 12, 4, 0.61, 1], [-58, 132, 13, 4.5, 0.63, 1], [36, 66, 13, 6, 0.64, 2], [-196, 146, 12, 6, 0.4, 2], [-222, 190, 5, 14, 0.2, 2], [-206, 206, 8, 7, 0.4, 2], [-152, 150, 14, 4, 0.55, 2], [-84, 204, 5, 16, -0.4, 2], [-105, 158, 16, 5, 0.3, 1], [12, -84, 14, 4, 0.7, 1], [62, -78, 12, 4, 0.3, 1], [-262, 206, 6, 13, 0.3, 1], [-176, 236, 13, 5, 0.6, 2]] as const) {
    const r = rect(x, z, w, d, a);
    if (!r.every(([p, q]) => P.ok(p, q, 0) && land.inside(p, q) > 1) || !P.ok(x, z, 1)) continue;
    yield* bed(k, land, d < 2 ? r : ellipse(x, z, w / 2, d / 2, 14, -a), [greens, blooms, reeds][kind]!, { gap: kind ? 1.25 : 0.95, h: kind === 2 ? 0.95 : 0.55, grass: kind === 2 }); P.shape(r, 0.3);
  }
  // fan palms in ranks behind the lake, as if they'd always been there
  for (const o of [0, 5.2]) yield* P.row(([[-214, 268], [-176, 266], [-150, 257], [-120, 246], [-98, 229]] as P2[]).map(([x, z]) => [x + o * 0.4, z + o] as P2), 5.4, "fan", 7, 1);
  const belt: P2[] = [[-96, 262], [-70, 222], [-33, 192], [4, 161], [56, 118], [100, 78], [128, 49], [157, 13], [150, 6], [130, 32], [104, 58], [62, 97], [36, 110], [-50, 148], [-78, 168], [-98, 214], [-116, 234]];
  yield* P.wood(190, 4.9, ["tamarisk", "shade", "garden", "shade"], [5.5, 8.5], belt);
  yield* P.wood(42, 6, ["shade", "garden", "date"], [5, 7.5], [[-318, 178], [-314, 204], [-289, 243], [-250, 284], [-182, 290], [-112, 250], [-140, 252], [-205, 280], [-245, 268], [-275, 236], [-296, 205], [-300, 180], [-290, 150], [-247, 107], [-218, 88], [-206, 112], [-250, 138]]);
  yield* P.wood(40, 6.5, ["garden", "shade", "garden", "date"], [4.5, 7], [[-160, 112], [-150, 96], [-118, 70], [-66, 58], [-30, 52], [-18, 84], [-60, 116], [-120, 150], [-155, 140]]);
  yield* P.wood(36, 6, ["shade", "garden", "tamarisk"], [5, 8], [[-30, -56], [36, -108], [58, -108], [106, -72], [160, -12], [150, 8], [140, -20], [96, -70], [62, -92], [40, -98], [-10, -58], [-18, 10], [-32, 2]]);
  yield* P.wood(16, 5, ["garden", "shade"], [4.5, 6.5], [[-60, 28], [-26, -20], [-19, 20], [-28, 38], [-54, 38]]);
  yield* P.row(along([[-140, 45], [-66, -9]], 8, 9).map(q => [q.x, q.z] as P2), 8, "date", 7);
  yield* P.row([[-292, 158], [-250, 125], [-214, 100]], 8, "date", 7.5);
}
const i0 = (l: readonly number[]): number => l.length % 4 ? 2.9 : -2.9;

/** a band of planting on a roof */
function upBand(k: Kit, x0: number, x1: number, z0: number, z1: number, y: (x: number, z: number) => number, col: string): void {
  k.quad([x0, y(x0, z1), z1], [x1, y(x1, z1), z1], [x1, y(x1, z0), z0], [x0, y(x0, z0), z0], col);
}

/** the skate plaza: a smooth grey floor with quarter pipes at its ends, a funbox, ledges and rails, its wall painted */
function skatePark(k: Kit, c: SiteCtx): void {
  const life = c.life, W = 25, D = 16, G = "#b3b5b4", E = "#9da1a2";
  k.lod(0);
  k.box(0, -0.7, 0, W, 0.75, D, G, { grain: "stone" }); k.solid(0, 0, W, D, -0.7, 0.05);
  // a quarter pipe at each end, its deck behind it
  for (const s of [-1, 1]) {
    const n = 6, R = 2.1, x = (i: number) => s * (W / 2 - 1.4 - R + R * Math.sin(i / n * 1.35)), y = (i: number) => 0.05 + R * (1 - Math.cos(i / n * 1.35)) * 0.95, z0 = -D / 2 + 1, z1 = D / 2 - 1;
    for (let i = 0; i < n; i++) { const a: V3 = [x(i), y(i), z0], b: V3 = [x(i + 1), y(i + 1), z0], p: V3 = [x(i + 1), y(i + 1), z1], q: V3 = [x(i), y(i), z1]; deck(k, c, ...(s > 0 ? [q, p, b, a] : [a, b, p, q]) as [V3, V3, V3, V3], i % 2 ? G : "#bcbebd"); for (const z of [z0, z1]) k.quad([x(i), 0.02, z], [x(i + 1), 0.02, z], [x(i + 1), y(i + 1), z], [x(i), y(i), z], E, { both: true }); }
    const h = y(n), bx = s * (W / 2 - 0.7);
    k.box(bx, 0.05, 0, 1.5, h - 0.05, D - 2, E, { grain: "stone" }); k.solid(bx, 0, 1.4, D - 2, 0, h);
    k.lod(1); k.cyl(x(n), h, z0, 0.045, D - 2, "#cfd2d3", { axis: "z", seg: 5 }); k.beam(s * (W / 2 - 0.05), h + 1, z0, s * (W / 2 - 0.05), h + 1, z1, 0.05, "#6d7173"); for (const z of [z0, 0, z1]) k.box(s * (W / 2 - 0.05), h, z, 0.05, 1, 0.05, "#6d7173"); k.lod(0);
  }
  // the funbox: two ramps and a flat, a ledge down one side
  for (const s of [-1, 1]) { const a: V3 = [s * 3.6, 0.06, -1.6], b: V3 = [s * 1.4, 0.75, -1.6], p: V3 = [s * 1.4, 0.75, 1.6], q: V3 = [s * 3.6, 0.06, 1.6]; deck(k, c, ...(s > 0 ? [q, a, b, p] : [a, q, p, b]) as [V3, V3, V3, V3], "#c3c5c4"); for (const z of [-1.6, 1.6]) k.tri([s * 3.6, 0.05, z], [s * 1.4, 0.05, z], [s * 1.4, 0.75, z], E, { both: true }); }
  k.box(0, 0.05, 0, 2.8, 0.7, 3.2, "#c3c5c4"); k.solid(0, 0, 2.8, 3.2, 0, 0.75); k.box(0, 0.05, 2.1, 5, 0.95, 0.7, "#8a8f91"); k.solid(0, 2.1, 5, 0.7, 0, 1);
  k.lod(1);
  for (const [x, z, l] of [[-5, -5.2, 4], [5.4, 5, 4.6]] as const) { k.beam(x - l / 2, 0.5, z, x + l / 2, 0.5, z, 0.08, "#d9632b"); for (const s of [-1, 1]) k.box(x + s * (l / 2 - 0.3), 0.05, z, 0.07, 0.45, 0.07, "#d9632b"); k.solid(x, z, l, 0.1, 0, 0.54); }
  for (const [x, z, w] of [[5, -5.4, 4.4], [-5.2, 5.2, 3.6]] as const) { k.box(x, 0.05, z, w, 0.42, 0.9, "#8a8f91"); k.box(x, 0.47, z, w + 0.04, 0.05, 0.94, "#cfd2d3"); k.solid(x, z, w, 0.9, 0, 0.5); }
  // its painted wall
  const paint = ["#2f6fb5", "#e0b52c", "#c8402f", "#2f8f5b", "#6a4c93", "#e08a2c"];
  k.lod(0);
  k.box(0, 0.05, -D / 2 + 0.12, W * 0.62, 2.3, 0.24, "#d5d6d3"); k.solid(0, -D / 2 + 0.12, W * 0.62, 0.24, 0, 2.35);
  k.lod(1);
  { // (a mural: slanting shapes of colour, edge to edge along it)
    const L = W * 0.62 - 0.3, n = 13, z = -D / 2 + 0.255, cut = (i: number, y: number) => Math.max(-L / 2, Math.min(L / 2, -L / 2 + L * i / n + (i % n ? ((i * 7) % 3 - 1) * 0.45 * (y - 1.2) : 0)));
    for (let i = 0; i < n; i++) k.quad([cut(i, 0.2), 0.2, z], [cut(i + 1, 0.2), 0.2, z], [cut(i + 1, 2.2), 2.2, z], [cut(i, 2.2), 2.2, z], [...paint, "#f0ede4", "#26282a"][(i * 5) % 8]!);
  }
  k.sign(W * 0.2, 1.6, -D / 2 + 0.28, 3.6, 0.6, { ar: "ساحة التزلج", en: "SKATE PLAZA", style: "plate", bg: "#26282a", fg: "#ffffff" }, { night: 0.8 });
  for (const [x, z] of [[-W / 2 + 0.3, D / 2 - 0.3], [W / 2 - 0.3, D / 2 - 0.3], [-W / 2 + 0.3, -D / 2 + 0.3], [W / 2 - 0.3, -D / 2 + 0.3]] as const) k.place(x, 0, z, Math.atan2(-x, -z), () => postLamp(k, life, 5));
  hang(k, life, "stroll", 4, -1.5, 0, 3, 5, 0.05); hang(k, life, "chat", -8.2, 3, 0, 3, 1.2, 0.05); hang(k, life, "wait", 8.4, -2.6, -1.6, 2, 1, 0.05);
}

/** the parkour yard: walls to vault, boxes, bars, on a soft floor */
function parkour(k: Kit, c: SiteCtx): void {
  const F = 0.75;
  k.lod(0);
  k.box(0, -0.5, 0, 10.5, 0.56, 7.5, "#4a5a66"); k.solid(0, 0, 10.5, 7.5, -0.5, 0.06);
  for (const [x, z, w, h, d, col] of [[-4.6, -2.6, 2.4, 1.1, 0.35, "#d9d6cc"], [-4.6, 0.6, 0.35, 1.8, 2.6, "#e08a2c"], [-1.4, 2.8, 1.6, 0.8, 1.6, "#d9d6cc"], [0.6, 2.8, 1.6, 1.3, 1.6, "#2f6fb5"], [1.6, -2.9, 3, 2.3, 0.35, "#d9d6cc"], [4.9, -0.4, 1.8, 1, 3.2, "#c8402f"]] as const) { const X = x * F, Z = z * F, W = Math.max(0.3, w * F), D = Math.max(0.3, d * F); k.box(X, 0.06, Z, W, h, D, col, { sat: true }); k.solid(X, Z, W, D, 0, h + 0.06); }
  k.lod(1);
  for (const [x, z, h] of [[2, 2.7, 2.4], [4.1, 2.7, 1.7]] as const) { for (const s of [-1, 1]) { k.box(x + s, 0.06, z, 0.09, h, 0.09, "#2c2f32"); k.solid(x + s, z, 0.12, 0.12, 0, h); } k.beam(x - 1, h, z, x + 1, h, z, 0.07, "#cfd2d3"); }
  hang(k, c.life, "chat", -0.6, -0.4, 0, 3, 1, 0.06);
}

/** the climb in the trees: platforms on poles, joined by rope bridges */
function ropes(k: Kit, c: SiteCtx, land: Land, at: readonly P2[]): void {
  const P: V3[] = at.map(([x, z], i) => [x, land.at(x, z) + 3 + (i % 2) * 0.8, z]);
  k.patch(at[0]![0], at[0]![1]);
  for (const [i, p] of P.entries()) {
    k.lod(0);
    const g = land.at(p[0], p[2]);
    k.cyl(p[0], g, p[2], 0.2, p[1] - g + 3.2, "#7d6243", { seg: 6, top: 0.14 }); k.box(p[0], p[1], p[2], 2.2, 0.14, 2.2, "#a3825a", { yaw: 0.7 });
    k.solid(p[0], p[2], 0.4, 0.4, g, p[1] + 3); k.solid(p[0], p[2], 2.2, 2.2, p[1], p[1] + 0.14, 0.7);
    k.lod(1);
    for (const s of [-1, 1]) k.box(p[0] + Math.cos(0.7) * s, p[1], p[2] - Math.sin(0.7) * s, 0.08, 1.1, 0.08, "#7d6243");
    k.beam(p[0] + 0.9, g, p[2] + 0.9, p[0] + 0.7, p[1], p[2] + 0.7, 0.09, "#7d6243"); k.beam(p[0] + 0.5, g, p[2] + 1.2, p[0] + 0.3, p[1], p[2] + 1, 0.09, "#7d6243");
    const q = P[i + 1];
    if (!q) continue;
    const n = 9, e = (t: number, u: number): V3 => { const dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz), a = 1.1 / l + t * (1 - 2.2 / l); return [p[0] + dx * a - dz / l * u, p[1] + (q[1] - p[1]) * a - Math.sin(t * Math.PI) * 0.35, p[2] + dz * a + dx / l * u]; };
    for (let j = 0; j < n; j++) { deck(k, c, e((j + 0.1) / n, -0.45), e((j + 0.1) / n, 0.45), e((j + 0.8) / n, 0.45), e((j + 0.8) / n, -0.45), "#a3825a", { }); for (const u of [-0.5, 0.5]) { const a = e(j / n, u), b = e((j + 1) / n, u); k.beam(a[0], a[1] + 1, a[2], b[0], b[1] + 1, b[2], 0.035, "#c9b48a"); } }
  }
  k.place(at[0]![0] - 4, land.at(at[0]![0] - 4, at[0]![1] + 3), at[0]![1] + 3, -2.3, () => { k.lod(1); k.box(0, 0, -0.05, 0.12, 1.5, 0.12, "#7d6243"); k.sign(0, 1.3, 0.05, 2.2, 0.55, { ar: "مغامرات الأشجار", en: "TREE-TOP CLIMB", style: "plate", bg: "#5a3f28", fg: "#f3ead2" }, { night: 0.3 }); });
}

/** the Shaab Gate of Kuwait's third wall, and the open-air theatre below it */
export function* shaheedGate(k: Kit, c: SiteCtx): Gen {
  const life = c.life, land = new Land(c, { edge: P2_GATE_EDGE, cell: 6, bump: (x, z) => { const d = Math.hypot(x + 14, z + 14); return d < 20 ? 0.5 * (0.5 + 0.5 * Math.cos(d / 20 * Math.PI)) : 0; } });
  yield* land.make();
  yield* land.draw(k, lawnTint(GRASS, 5));
  const at = (x: number, z: number) => land.at(x, z), P = new Planting(k, land, 1920);
  const put = (x: number, z: number, yaw: number, fn: () => void, up = 0.05): void => { k.patch(x, z); k.place(x, at(x, z) + up, z, yaw, fn); };
  // the gate: two drums of mud plaster, the arch between them, stubs of the wall, battlements all along
  put(-43.2, -38.2, 0.7, () => {
    const crown = (r: number, y: number, x: number, n: number) => { for (let i = 0; i < n; i++) { const a = i / n * TAU; k.box(x + Math.cos(a) * r, y, Math.sin(a) * r, 0.75, 0.8, 0.45, MUD, { yaw: -a + Math.PI / 2 }); } };
    k.lod(0);
    k.box(0, -0.4, 0, 31, 0.45, 12, "#cbb48d"); k.solid(0, 0, 31, 12, -0.4, 0.05);
    for (const s of [-1, 1]) {
      k.cyl(s * 5.6, 0, 0, 2.9, 6.6, MUD, { seg: 14, top: 2.45 }); k.cyl(s * 5.6, 6.6, 0, 2.6, 0.35, MUD2, { seg: 14 });
      k.solid(s * 5.6, 0, 4.6, 4.6, 0, 6.9);
      k.box(s * 11.3, 0, 0, 6.6, 4.4, 1.7, MUD); k.box(s * 11.3, 4.4, 0, 6.6, 0.25, 1.9, MUD2); k.solid(s * 11.3, 0, 6.6, 1.7, 0, 4.6);
      k.lod(1);
      crown(2.25, 6.95, s * 5.6, 9);
      for (let i = 0; i < 6; i++) k.box(s * (8.7 + i * 1.05), 4.65, 0.6, 0.6, 0.65, 0.4, MUD);
      for (let i = 0; i < 3; i++) k.box(s * 5.6 + Math.sin(-0.6 + i * 0.6) * 2.72, 3.6, Math.cos(-0.6 + i * 0.6) * 2.72, 0.18, 0.7, 0.18, "#4d3820");
      k.lod(0);
    }
    // the arch: the wall over it cut round
    const R = 2, spring = 2.7, top = 5.9, x0 = 3.2;
    for (const z of [-1.1, 1.1]) for (let i = 0; i < 10; i++) { const a = Math.PI * i / 10, b = Math.PI * (i + 1) / 10, p: P2 = [Math.cos(a) * R, spring + Math.sin(a) * R], q: P2 = [Math.cos(b) * R, spring + Math.sin(b) * R]; k.quad([p[0], p[1], z], [p[0], top, z], [q[0], top, z], [q[0], q[1], z], MUD, { both: true }); if (z < 0) k.quad([p[0], p[1], -1.1], [q[0], q[1], -1.1], [q[0], q[1], 1.1], [p[0], p[1], 1.1], MUD2, { both: true }); }
    for (const s of [-1, 1]) { k.box(s * (R + (x0 - R) / 2), 0, 0, x0 - R, top, 2.2, MUD); k.solid(s * (R + 0.6), 0, 1.2, 2.2, 0, top); }
    k.quad([-R, top, 1.1], [R, top, 1.1], [R, top, -1.1], [-R, top, -1.1], MUD2); k.solid(0, 0, 2 * R, 2.2, 4.7, top);
    k.lod(1);
    for (let i = 0; i < 6; i++) k.box(-2.7 + i * 1.08, top, 0.8, 0.6, 0.7, 0.4, MUD), k.box(-2.7 + i * 1.08, top, -0.8, 0.6, 0.7, 0.4, MUD);
    // the old doors, open
    for (const s of [-1, 1]) k.place(s * 1.95, 0.05, -1, s * 1.35, () => { k.box(-s * 0.95, 0, 0, 1.9, 3.3, 0.14, "#6b4526"); for (let i = 0; i < 4; i++) k.box(-s * 0.95, 0.4 + i * 0.8, 0.09, 1.8, 0.1, 0.05, "#3f2a18"); });
    k.sign(8.6, 1.4, 1.0, 2.6, 0.75, { ar: "بوابة الشعب", en: "AL SHAAB GATE", style: "plate", bg: "#4d3820", fg: "#f1e2bf" }, { night: 0.4 });
    for (const x of [-7.8, 7.8]) k.lampLight(life.lamps, x, 1, 4);
    hang(k, life, "browse", 7.5, 4, Math.PI, 3, 2, 0.05); hang(k, life, "chat", -2, 4.8, 0, 3, 1.4, 0.05); hang(k, life, "stroll", 0, 5, 0, 3, 5, 0.05);
  });
  P.shape(rect(-43.2, -38.2, 33, 14, 0.7), 1);
  drape(k, land, [[-72, -45], [-59, -31], [-53, -36], [-66, -51]], "#c9b48d", 0.052); P.shape([[-72, -45], [-59, -31], [-53, -36], [-66, -51]], 1);
  yield;
  // the walks down each side to the stage, the theatre's rows of dark timber, the stage under its rig
  const w1: P2[] = [[-47, -28], [-22, -9], [0, 8.5], [14, 21]], w2: P2[] = [[-32, -46], [-8, -30], [16, -13], [30, 0]];
  ribbon(k, land, w1, 3.6, STONE, { lift: 0.06, border: "#a9a294" }); ribbon(k, land, w2, 3.6, STONE, { lift: 0.064, border: "#a9a294" }); P.line(w1, 5); P.line(w2, 5);
  k.patch(2, -8);
  bowl(k, c, 29, 13.5, at(14, 2) - 0.05, 16, 11, 2.2, 0.3, -2.92, -2.02, "#6d4a37", "#8b8378", 16);
  P.shape([[13, 12], [-24, 4], [-27, -14], [2, -34], [24, -8]], 1);
  yield;
  put(27, 11, 0.95, () => {
    k.lod(0);
    k.box(0, -0.4, 0, 16, 1.3, 11, "#33363a"); k.solid(0, 0, 16, 11, -0.4, 0.9); k.box(0, 0.9, 0, 15.4, 0.04, 10.4, "#4a4038");
    for (const x of [-7.4, 7.4]) for (const z of [-4.8, 4.8]) { k.box(x, 0.9, z, 0.45, 6.4, 0.45, "#8d9296"); k.solid(x, z, 0.5, 0.5, 0.9, 7.3); }
    for (const z of [-4.8, 0, 4.8]) k.box(0, 7.1, z, 15.2, 0.4, 0.4, "#8d9296"); for (const x of [-7.4, -2.5, 2.5, 7.4]) k.box(x, 7.1, 0, 0.4, 0.4, 9.8, "#8d9296");
    k.lod(1);
    for (let i = 0; i < 6; i++) { k.box(-6 + i * 2.4, 6.7, -4.6, 0.35, 0.45, 0.35, i % 2 ? "#ffd9a0" : "#a9c8ff", { night: 1 }); }
    k.lampLight(life.lamps, -4, 6.6, -4); k.lampLight(life.lamps, 4, 6.6, -4);
  });
  P.shape(rect(27, 11, 18, 13, 0.95), 1);
  // the cream terraces and flat roof beyond the stage, the stair down to the passage under the road
  k.patch(46, 38);
  drape(k, land, [[30, 24], [28, 36], [40, 52], [54, 62], [64, 46], [58, 30], [44, 20]], "#e3d9c3", 0.055);
  put(47, 41, 0.72, () => {
    k.lod(0);
    k.box(0, -0.4, 0, 21, 3.6, 17, "#efe7d6"); k.box(0, 3.2, 0, 22.6, 0.4, 18.6, WHITE); k.box(-4, 3.6, 2, 6, 0.8, 5, "#d5cdbb"); for (let i = 0; i < 4; i++) k.box(4 + (i % 2) * 3.4, 3.6, -3 + Math.floor(i / 2) * 5, 1.6, 0.5, 1.6, "#8fb0ba", { gloss: 0.8, night: 0.6 });
    k.quad([-9, 0.1, -8.56], [9, 0.1, -8.56], [9, 2.8, -8.56], [-9, 2.8, -8.56], GLASS, { both: true, gloss: 0.8, night: 0.7 }); k.solid(0, 0, 21, 17, 0, 3.6);
    hang(k, life, "enter", 0, -9.2, 0, 4); hang(k, life, "chat", 6, -11, 0, 3, 1.3);
  });
  P.shape([[30, 24], [28, 36], [40, 52], [54, 62], [64, 46], [58, 30], [44, 20]], 1);
  put(8, 33, 2.45, () => { k.lod(0); for (const s of [-1, 1]) { k.box(s * 2.2, -0.3, 0, 0.4, 1.4, 7, LIME, { grain: "ashlar" }); k.solid(s * 2.2, 0, 0.4, 7, 0, 1.1); } k.box(0, -0.3, -3.6, 4.8, 3.4, 0.5, LIME, { grain: "ashlar" }); k.box(0, 3, -2, 5.2, 0.22, 3.8, LIME, { grain: "ashlar" }); k.quad([-2, 0.04, -3.3], [2, 0.04, -3.3], [2, 2.6, -3.3], [-2, 2.6, -3.3], "#191b1d"); k.solid(0, -3.6, 4.8, 0.5, 0, 3.1); k.box(0, 2.9, -2, 1.4, 0.08, 0.3, "#ffefcc", { night: 1 }); k.lampLight(life.lamps, 0, 2.8, -2); });
  P.disc(8, 33, 5);
  yield;
  for (const l of [w1, w2]) for (const q of along(l, 13, 2.4, 5)) if (P.ok(q.x, q.z, 0.05)) { put(q.x, q.z, q.a - Math.PI / 2, () => postLamp(k, life, 4)); P.disc(q.x, q.z, 0.8); }
  for (const [x, z, h] of [[-62, -30, 10], [-52, -52, 10]] as const) { put(x, z, 0, () => flagPole(k, h)); P.disc(x, z, 1); }
  yield* P.row([[-74, -42], [-44, -9], [-5, 22], [30, 52]], 7.5, "date", 7.5);
  yield* P.row([[-40, -72], [-8, -50], [14, -34], [40, -8]], 7.5, "date", 7.5);
  yield* P.wood(30, 6, ["shade", "garden", "tamarisk"], [5, 7.5]);
}

/** the palm court west of Al Maghreb Street: rows of date palms round a pool and a stepped plaza */
export function* shaheedWest(k: Kit, c: SiteCtx): Gen {
  const life = c.life, pool = ellipse(-26.5, -42.6, 9, 9, 24), land = new Land(c, { edge: P2_WEST_EDGE, cell: 6, waters: [{ ring: pool, flat: 5, slope: 0.1 }] });
  yield* land.make();
  yield* land.draw(k, lawnTint(GRASS, 9));
  const at = (x: number, z: number) => land.at(x, z), P = new Planting(k, land, 958);
  const put = (x: number, z: number, yaw: number, fn: () => void, up = 0.05): void => { k.patch(x, z); k.place(x, at(x, z) + up, z, yaw, fn); };
  yield* water(k, land, land.waters[0]!, { deep: "#235a63", shallow: "#4b98a0", shore: "#efe9da", wide: 1.4 });
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; jet(k, -26.5 + Math.cos(a) * 5.5, land.waters[0]!.y, -42.6 + Math.sin(a) * 5.5, 2.6); }
  jet(k, -26.5, land.waters[0]!.y, -42.6, 6, 0.4);
  ribbon(k, land, ellipse(-26.5, -42.6, 12.3, 12.3, 24), 4, "#e5dac2", { closed: true, lift: 0.085, close: 0.01, border: "#b8ab90" });
  P.disc(-26.5, -42.6, 15);
  // the stepped plaza from the pool to the round place at its far end, terrace by terrace
  const ax = Math.atan2(41 + 26.5, 52.7 + 42.6), sx = Math.sin(ax), sz = Math.cos(ax), pt = (s: number, t: number): P2 => [-26.5 + sx * s + sz * t, -42.6 + sz * s - sx * t];
  for (const [i, [s0, s1, t0, t1]] of ([[13, 38, -5, 5], [30, 52, -13, 9], [44, 74, -8, 16], [62, 88, -14, 8], [80, 108, -6, 6]] as const).entries()) { k.patch(...pt((s0 + s1) / 2, 0)); drape(k, land, [pt(s0, t0), pt(s0, t1), pt(s1, t1), pt(s1, t0)].reverse(), i % 2 ? "#e2d5b8" : "#eadfc8", 0.05 + i * 0.007); P.shape([pt(s0, t0), pt(s0, t1), pt(s1, t1), pt(s1, t0)], 0.6); }
  drape(k, land, ellipse(41, 52.7, 10, 10, 24), "#eadfc8", 0.09); drape(k, land, ellipse(41, 52.7, 4, 4, 16), "#cdb993", 0.108, false); P.disc(41, 52.7, 11);
  yield;
  for (const [s, t, w] of [[34, -9, 8], [34, 6.5, 6], [56, 12, 8], [58, -6, 7], [75, -11, 8], [78, 5.5, 5]] as const) { const p = pt(s, t); put(...p, ax, () => { k.lod(0); k.box(0, 0, 0, 3, 0.62, w, "#efe9da"); k.box(0, 0.62, 0, 2.5, 0.4, w - 0.6, "#5f7d3f", LEAF); k.solid(0, 0, 3, w, 0, 0.64); hang(k, life, "sit", 1.75, 0, Math.PI / 2, 1, 0.5); k.box(1.8, 0, 0, 0.6, 0.45, w - 0.4, "#d8ccb2"); k.solid(1.8, 0, 0.6, w - 0.4, 0, 0.45); }, 0.08); }
  for (const s of [22, 46, 70, 96]) for (const t of [-4.6, 4.6]) { const p = pt(s, t); put(...p, ax, () => postLamp(k, life, 4.2), 0.09); }
  put(41, 52.7, ax + Math.PI, () => { k.lod(0); k.cyl(0, 0, 0, 1.3, 0.5, "#efe9da", { seg: 12 }); k.roof(0, 0.5, 0, 0.5, 2.6, 1.8, WHITE); k.solid(0, 0, 2.2, 2.2, 0, 0.6); }, 0.11);
  const g = pt(30, 0); hang(k, life, "stroll", ...g, 0, 5, 9, at(...g)); hang(k, life, "chat", ...pt(66, 2), 0, 3, 1.4, at(...pt(66, 2))); hang(k, life, "stroll", ...pt(92, 0), 0, 4, 8, at(...pt(92, 0)));
  for (const a of [0.6, 2.2, 3.9, 5.4]) put(-26.5 + Math.cos(a) * 14.6, -42.6 + Math.sin(a) * 14.6, Math.atan2(-Math.cos(a), -Math.sin(a)), () => bench(k, life, "#8b6b4c"));
  put(...pt(48, 4), ax, () => shade(k, 7, 3.3, WHITE), 0.09);
  yield;
  // the palms, in their rows
  let n = 0;
  for (let s = -50; s < 125; s += 8.4) for (let t = -60; t <= 60; t += 8.4) { const p = pt(s, t); if (P.one(p[0], p[1], "date", 7 + (n % 5) * 0.35, 1.4, 2) && ++n % 8 === 0) yield; }
}
