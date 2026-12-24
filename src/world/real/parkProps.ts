/**
 * What stands in real Kuwait's parks and gathering places (siteParks.ts): lamps, benches, café
 * tables, hipped and flat-roofed pavilions, pergolas, railings, play sets, pitches' goals and
 * floodlights. Each is built in the current frame of the Kit, its front +z.
 */
import * as THREE from "three";
import { rng, type Kit, type Shape } from "../kit/Kit";
import * as props from "../kit/lib/props";
import { parked } from "../traffic/vehicles";
import type { SiteCtx } from "./siteBuilders";
import type { P2 } from "./sites";
import { hang, upQuad } from "./siteBuildersExtra";
import { doorPair } from "./parkFronts";
import { along, plant, TAU, type V3 } from "./parkLand";

type Life = SiteCtx["life"];
/** a clipped hedge's, a shrub's leaves */
export const LEAF: Shape = { grain: "leaf" };

// (the twelve corners of a twenty-sided ball, and its faces, their outsides front)
const G = (1 + Math.sqrt(5)) / 2, ICO: V3[] = [[-1, G, 0], [1, G, 0], [-1, -G, 0], [1, -G, 0], [0, -1, G], [0, 1, G], [0, -1, -G], [0, 1, -G], [G, 0, -1], [G, 0, 1], [-G, 0, -1], [-G, 0, 1]].map(v => { const l = Math.hypot(1, G); return [v[0]! / l, v[1]! / l, v[2]! / l]; });
const ICO_FACES = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
const _col = new THREE.Color();
/** a cloud of leaves or blossom round (x, y, z): twenty faces, lumpy, darker below, no two alike */
export function puff(k: Kit, x: number, y: number, z: number, r: number, color: string, q: () => number, flat = 0.85): void {
  _col.set(color);
  const pos: number[] = [], nor: number[] = [], col: number[] = [], fx: number[] = [], t = q() * TAU, c = Math.cos(t), s = Math.sin(t), e = q() * TAU, f = Math.cos(e), g = Math.sin(e);
  for (const [a, b, d] of ICO) {
    // (turned any way up)
    const u = a, v = b * f - d * g, w = b * g + d * f, X = u * c + w * s, Z = w * c - u * s, m = r * (0.86 + q() * 0.28), sh = 0.8 + 0.22 * v;
    pos.push(x + X * m, y + v * m * flat, z + Z * m); nor.push(X, v, Z); col.push(_col.r * sh, _col.g * sh, _col.b * sh); fx.push(0, 0);
  }
  k.mesh(pos, nor, col, fx, ICO_FACES, "leaf");
}

/**
 * A planted bed, w × d about the frame's middle: low ground cover in drifts of a few sorts, uneven, dying away at
 * its edge (a net of six by six), and `bushes` bushes standing in it. `at`: the ground's height there.
 */
export function bed(k: Kit, w: number, d: number, h: number, cols: readonly string[], r: () => number, bushes: number, at: (x: number, z: number) => number = () => 0): void {
  const N = 6, pos: number[] = [], nor: number[] = [], col: number[] = [], fx: number[] = [], idx: number[] = [], p = r() * TAU, q = r() * TAU, tone = cols.map(c => new THREE.Color(c));
  const top: number[] = [], id = (i: number, j: number) => j * (N + 1) + i;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const e = Math.min(i, j, N - i, N - j), u = i / N, v = j / N;
    top.push(e ? h * (e > 1 ? 1 : 0.72) * (0.62 + 0.3 * Math.sin(u * 8 + p) * Math.cos(v * 7 + q) + r() * 0.42) : -0.12);
  }
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = (i / N - 0.5) * w * (j && j < N ? 1 : 0.94), z = (j / N - 0.5) * d * (i && i < N ? 1 : 0.94), y = top[id(i, j)]!, g = (a: number, b: number) => top[id(Math.max(0, Math.min(N, a)), Math.max(0, Math.min(N, b)))]!;
    const nx = -(g(i + 1, j) - g(i - 1, j)) / (2 * w / N), nz = -(g(i, j + 1) - g(i, j - 1)) / (2 * d / N), l = Math.hypot(nx, 1, nz);
    // (which sort grows here: drifts of a couple of metres)
    const t = tone[Math.floor((Math.sin(i * 0.9 + p) + Math.cos(j * 0.8 + q) + 2) / 4 * 0.999 * tone.length)]!, s = 0.72 + 0.4 * Math.max(0, y) / h;
    pos.push(x, at(x, z) + y, z); nor.push(nx / l, 1 / l, nz / l); col.push(t.r * s, t.g * s, t.b * s); fx.push(0, 0);
    if (i < N && j < N) idx.push(id(i, j), id(i, j + 1), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i + 1, j));
  }
  k.lod(1);
  k.mesh(pos, nor, col, fx, idx, "leaf");
  for (let i = 0; i < bushes; i++) {
    // (round the bed, clear of the tree in its middle, on top of the cover: a dark leafy heart, which is all you see from afar, and the model's twigs and leaves out of it)
    const a = (i + 0.2 + r() * 0.6) / bushes * TAU, o = 0.75 + r() * 0.45, x = Math.cos(a) * w * 0.33 * o, z = Math.sin(a) * d * 0.33 * o, b = 0.8 + r() * 0.5;
    k.place(x, at(x, z) + h * 0.5, z, 0, () => { k.lod(1); puff(k, 0, b * 0.36, 0, b * 0.48, ["#5f7a3a", "#6d8743", "#56713a"][i % 3]!, r, 0.8); k.tree("bush", 0, 0, b * 1.15, i * 7 + 3, () => {}); });
  }
}

export type Name = { ar: string; en: string };

/** a park lamp with two arms, a lantern hung from each */
export function twinLamp(k: Kit, life: Life, h = 4.6, col = "#2f3b35"): void {
  k.lod(1);
  k.cyl(0, 0, 0, 0.09, h, col, { seg: 4, top: 0.055, caps: false });
  k.box(0, h - 0.12, 0, 1.75, 0.05, 0.05, col, { sat: true });
  for (const s of [-1, 1]) k.cyl(s * 0.85, h - 0.62, 0, 0.13, 0.42, "#fff0cf", { seg: 5, top: 0.19, night: 1, caps: false });
  k.lod(2);
  k.cyl(0, 0, 0, 0.2, 0.5, col, { seg: 4, top: 0.1, caps: false });
  // (a stay under each arm, a hood over each lantern)
  for (const s of [-1, 1]) { k.tri([0, h - 0.6, 0], [s * 0.45, h - 0.12, 0], [0, h - 0.12, 0], col, { both: true }); k.cyl(s * 0.85, h - 0.2, 0, 0.25, 0.13, col, { seg: 4, top: 0.03, caps: false }); }
  k.lampLight(life.lamps, 0, h - 0.4, 0);
  k.solid(0, 0, 0.25, 0.25, 0, h);
}

/** a slim modern post, its light a bar along the top */
export function postLamp(k: Kit, life: Life, h = 4.4, col = "#4a4e52"): void {
  k.lod(1);
  k.box(0, 0, 0, 0.14, h, 0.14, col, { sat: true });
  k.box(0, h, 0.3, 0.16, 0.08, 0.9, col);
  k.quad([-0.07, h - 0.012, 0.12], [0.07, h - 0.012, 0.12], [0.07, h - 0.012, 0.72], [-0.07, h - 0.012, 0.72], "#fff3d6", { night: 1 });
  k.lampLight(life.lamps, 0, h - 0.1, 0.42);
  k.solid(0, 0, 0.2, 0.2, 0, h);
}

/** a knee-high light by a path */
export function bollardLight(k: Kit, life: Life, col = "#54585b"): void {
  k.lod(2);
  k.cyl(0, 0, 0, 0.08, 0.72, col, { seg: 5, caps: false });
  k.cyl(0, 0.72, 0, 0.08, 0.16, "#fff0cf", { seg: 5, night: 1, caps: false });
  k.cyl(0, 0.88, 0, 0.1, 0.06, col, { seg: 5, top: 0.03 });
  k.lampLight(life.lamps, 0, 0.8, 0);
}

/** a slatted bench, somebody's place to sit */
export function bench(k: Kit, life: Life, col = "#a5392e"): void {
  k.lod(1);
  k.prop("parkbench", 0, 0, 0, 0, 0.875, 0, () => {
    k.quad([-0.83, 0.445, 0.25], [0.83, 0.445, 0.25], [0.83, 0.445, -0.15], [-0.83, 0.445, -0.15], col, { both: true });
    k.quad([-0.83, 0.49, -0.21], [0.83, 0.49, -0.21], [0.83, 0.84, -0.31], [-0.83, 0.84, -0.31], col, { both: true });
    k.lod(2);
    k.quad([-0.83, 0.4, 0.26], [0.83, 0.4, 0.26], [0.83, 0.445, 0.25], [-0.83, 0.445, 0.25], col);
    for (const s of [-1, 1]) { k.box(s * 0.7, 0, 0.02, 0.05, 0.43, 0.42, "#2c2f31", { sat: true }); k.quad([s * 0.7, 0.44, -0.19], [s * 0.7, 0.64, -0.25], [s * 0.7, 0.64, 0.22], [s * 0.7, 0.6, 0.22], "#2c2f31", { both: true }); }
  }, col);
  k.solid(0, -0.03, 1.7, 0.5, 0, 0.45);
  for (const x of [-0.45, 0.45]) hang(k, life, "sit", x, 0.02, 0, 1, 0.5);
}

/** a stone block to sit on */
export function block(k: Kit, life: Life, w: number, d: number, col: string, h = 0.45): void {
  k.lod(1);
  k.box(0, 0, 0, w, h, d, col, { grain: "stone", sat: true });
  k.solid(0, 0, w, d, 0, h);
  hang(k, life, "sit", 0, d / 2 - 0.2, 0, 1, 0.5);
}

/** a café table and its chairs (`n`), a parasol over it if it has a colour */
export function table(k: Kit, life: Life, n: number, chair: string, parasol?: string, top = "#e8e0d0"): void {
  k.lod(2);
  k.prop("cafetable", 0, 0, 0, 0, 0.75, 0, () => {
    k.cyl(0, 0, 0, 0.05, 0.72, "#3c3e40", { seg: 3, caps: false });
    // (its top and edge; nobody sees it from underneath)
    k.cyl(0, 0.72, 0, 0.45, 0.04, top, { seg: 6, caps: false });
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, b = (i + 1) / 6 * TAU; k.tri([0, 0.76, 0], [Math.cos(b) * 0.45, 0.76, Math.sin(b) * 0.45], [Math.cos(a) * 0.45, 0.76, Math.sin(a) * 0.45], top); }
  }, top);
  k.solid(0, 0, 0.7, 0.7, 0, 0.76);
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + 0.4, x = Math.sin(a) * 0.82, z = Math.cos(a) * 0.82;
    k.prop("cafechair", x, 0, z, a + Math.PI, 0.89, i, () => k.place(x, 0, z, a + Math.PI, () => {
      k.quad([-0.22, 0.45, 0.22], [0.22, 0.45, 0.22], [0.22, 0.45, -0.22], [-0.22, 0.45, -0.22], chair, { both: true });
      k.quad([-0.22, 0.4, -0.2], [0.22, 0.4, -0.2], [0.2, 0.9, -0.25], [-0.2, 0.9, -0.25], chair, { both: true });
      k.cyl(0, 0, 0, 0.2, 0.44, "#3a3c3e", { seg: 3, caps: false });
    }), chair);
  }
  // (one of the chairs is somebody's: they come up beside it, the table's in front)
  const p = k.toWorld(Math.sin(0.4) * 0.82, 0, Math.cos(0.4) * 0.82);
  life.hangouts.push({ kind: "sit", what: "cafe", x: p.x, y: p.y, z: p.z, heading: k.yaw + 0.4 + Math.PI, r: 0.5, room: 1, seat: [p.x, p.z], cup: "coffee" });
  if (!parasol) return;
  k.lod(1);
  k.prop("parasol", 0, 0, 0, 0, [2.9, 2.78, 2.9], 0, () => {
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, b = (i + 1) / 8 * TAU, R = 1.45; k.tri([0, 2.7, 0], [Math.cos(b) * R, 2.2, Math.sin(b) * R], [Math.cos(a) * R, 2.2, Math.sin(a) * R], parasol, { both: true }); }
    k.lod(2);
    k.cyl(0, 0.76, 0, 0.03, 1.94, "#d8d2c4", { seg: 3, caps: false });
  }, parasol);
}

/** a hipped roof: w × d at its walls, eaves `over` m out at height y, `h` high, its ridge along the longer side */
export function hipRoof(k: Kit, x: number, z: number, w: number, d: number, y: number, h: number, over: number, col: string, o?: Shape): void {
  const X = w / 2 + over, Z = d / 2 + over, r = Math.max(0.01, Math.abs(X - Z)), rx = X > Z ? r : 0.01, rz = X > Z ? 0.01 : r, t = y + h, drop = 0.16;
  const a: V3 = [x - X, y, z + Z], b: V3 = [x + X, y, z + Z], c: V3 = [x + X, y, z - Z], e: V3 = [x - X, y, z - Z];
  k.quad(a, b, [x + rx, t, z + rz], [x - rx, t, z + rz], col, o);
  k.quad(b, c, [x + rx, t, z - rz], [x + rx, t, z + rz], col, o);
  k.quad(c, e, [x - rx, t, z - rz], [x + rx, t, z - rz], col, o);
  k.quad(e, a, [x - rx, t, z + rz], [x - rx, t, z - rz], col, o);
  // its eaves' board, and the ceiling under them
  for (const [p, q] of [[a, b], [b, c], [c, e], [e, a]] as const) k.quad([p[0], y - drop, p[2]], [q[0], y - drop, q[2]], q, p, "#6b4a35");
  k.quad([e[0], y - drop, e[2]], [c[0], y - drop, c[2]], [b[0], y - drop, b[2]], [a[0], y - drop, a[2]], "#8c6a4c", { night: 0.12 });
}

export interface PavilionLook { wall: string; roof: string; timber: string; glass?: string; name?: Name; sign?: { bg: string; fg: string } }

/**
 * A restaurant under a hipped roof, w × d, its glazed front and veranda on +z: the walls behind, the
 * dining room's glass between timber posts, a small raised hip over the ridge.
 */
export function hipPavilion(k: Kit, life: Life, w: number, d: number, look: PavilionLook, h = 3.3): void {
  const bd = d * 0.68, bz = -d / 2 + bd / 2, gl = look.glass ?? "#8fb2bb", n = Math.max(3, Math.round(w / 2.6));
  k.lod(0);
  k.box(0, -0.6, 0, w + 1, 0.72, d + 1, "#cbb795", { grain: "slab" });
  k.box(0, 0.12, bz, w * 0.94, h, bd, look.wall, { grain: "stone" });
  hipRoof(k, 0, 0, w, d, h + 0.3, Math.min(w, d) * 0.3, 1.1, look.roof);
  hipRoof(k, 0, 0, w * 0.34, d * 0.34, h + 0.3 + Math.min(w, d) * 0.27, Math.min(w, d) * 0.11, 0.4, look.roof);
  k.box(0, h + 0.3 + Math.min(w, d) * 0.12, 0, w * 0.34, Math.min(w, d) * 0.15, d * 0.34, look.wall, { night: 0.25 });
  // the glass front, a hand out from its wall
  k.quad([-w * 0.45, 0.14, bz + bd / 2 + 0.05], [w * 0.45, 0.14, bz + bd / 2 + 0.05], [w * 0.45, h - 0.35, bz + bd / 2 + 0.05], [-w * 0.45, h - 0.35, bz + bd / 2 + 0.05], gl, { gloss: 0.8, night: 0.75 });
  for (let i = 0; i <= n; i++) { const x = -w / 2 + 0.2 + (w - 0.4) * i / n; k.box(x, 0.12, d / 2 - 0.15, 0.2, h + 0.05, 0.2, look.timber, { sat: true }); }
  k.lod(1);
  for (let i = 0; i <= n; i++) { const x = -w * 0.45 + w * 0.9 * i / n; k.box(x, 0.12, bz + bd / 2 + 0.1, 0.12, h - 0.4, 0.12, look.timber, { sat: true }); }
  k.box(0, h - 0.35, bz + bd / 2 + 0.12, w * 0.92, 0.3, 0.16, look.timber);
  k.place(n % 2 ? 0 : w * 0.45 / n, 0.13, bz + bd / 2 + 0.15, 0, () => doorPair(k, 2.45, look.timber)); k.lod(1);
  // windows down its sides, lit
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
    const z = bz + (i - 0.5) * bd * 0.45;
    k.box(s * (w * 0.47 + 0.02), 0.95, z, 0.08, 1.5, bd * 0.26, gl, { gloss: 0.7, night: 0.6 });
    k.box(s * (w * 0.47 + 0.05), 2.45, z, 0.16, 0.12, bd * 0.3, look.timber);
  }
  // timber braces under the eaves
  k.lod(2);
  for (let i = 1; i < n; i++) { const x = -w / 2 + 0.2 + (w - 0.4) * i / n; for (const s of [-1, 1]) k.quad([x, h - 0.56, d / 2 - 0.15], [x, h - 0.44, d / 2 - 0.15], [x + s * 0.7, h + 0.14, d / 2 - 0.15], [x + s * 0.7, h + 0.02, d / 2 - 0.15], look.timber, { both: true }); }
  if (look.name) { k.lod(1); k.sign(0, h - 0.33, d / 2 + 0.02, Math.min(4.6, w * 0.4), 0.62, { ...look.name, style: "plate", bg: look.sign?.bg ?? "#4a3020", fg: look.sign?.fg ?? "#f5e8cf" }, { night: 0.8 }); }
  k.solid(0, 0, w + 1, d + 1, -0.6, 0.12);
  k.solid(0, bz, w * 0.94, bd, 0, h);
  for (const i of [0, n]) k.solid(-w / 2 + 0.2 + (w - 0.4) * i / n, d / 2 - 0.15, 0.25, 0.25, 0, h);
  hang(k, life, "enter", 0, bz + bd / 2 + 0.7, Math.PI, 3, 1, 0.12);
}

export interface BoxLook { wall: string; trim: string; glass?: string; name?: Name; /** the face it's of: slats, stone courses, a green wall, plain */ face?: "timber" | "stone" | "plain" | "green"; awning?: string; terrace?: boolean; tall?: number; sign?: { bg: string; fg: string } }

/**
 * A flat-roofed modern pavilion, w × d × h, its shopfront on +z: a full-height glass front under a
 * deep canopy, a frame of its own stone, timber or white render, a roof terrace with planters or the
 * plant behind a screen.
 */
export function boxPavilion(k: Kit, life: Life, w: number, d: number, h: number, look: BoxLook): void {
  const gl = look.glass ?? "#7d9aa5", n = Math.max(2, Math.round(w / 3)), f = d / 2;
  k.lod(0);
  k.box(0, -0.6, 0, w + 0.6, 0.72, d + 0.6, "#c9bfae");
  k.box(0, 0.12, -0.2, w - 0.5, h - 0.12, d - 0.9, look.wall);
  // the front's frame: jambs and head, proud of the glass
  for (const s of [-1, 1]) k.box(s * (w / 2 - 0.35), 0.12, f - 0.55, 0.7, h, 1.1, look.wall);
  k.box(0, h - 0.9, f - 0.55, w - 1.4, 1.02, 1.1, look.wall);
  k.quad([-w / 2 + 0.7, 0.14, f - 0.62], [w / 2 - 0.7, 0.14, f - 0.62], [w / 2 - 0.7, h - 0.9, f - 0.62], [-w / 2 + 0.7, h - 0.9, f - 0.62], gl, { gloss: 0.85, night: 0.8 });
  // the canopy
  if (look.awning) { k.box(0, 2.75, f + 0.75, w - 0.6, 0.16, 2.6, look.awning); for (const s of [-1, 1]) k.box(s * (w / 2 - 0.55), 0.12, f + 1.85, 0.12, 2.64, 0.12, look.trim); }
  // the parapet
  for (const [x, z, ww, dd] of [[0, f - 1.2, w - 0.5, 0.2], [0, -d / 2 + 0.35, w - 0.5, 0.2], [w / 2 - 0.35, -0.2, 0.2, d - 1.9], [-w / 2 + 0.35, -0.2, 0.2, d - 1.9]] as const) k.box(x, h, z, ww, look.terrace ? 1.05 : 0.7, dd, look.terrace ? gl : look.wall, look.terrace ? { gloss: 0.8 } : undefined);
  k.lod(1);
  for (let i = 1; i < n; i++) k.box(-w / 2 + 0.7 + (w - 1.4) * i / n, 0.12, f - 0.58, 0.08, h - 1.02, 0.1, look.trim);
  k.box(0, 2.45, f - 0.58, w - 1.4, 0.08, 0.1, look.trim);
  if (look.face === "timber") for (let y = 0.5; y < h - 0.2; y += 0.42) for (const s of [-1, 1]) k.box(s * (w / 2 - 0.24), y, -0.2, 0.06, 0.2, d - 1.2, look.trim);
  if (look.face === "stone") for (let y = 0.7; y < h; y += 0.75) for (const s of [-1, 1]) k.box(s * (w / 2 - 0.24), y, -0.2, 0.05, 0.05, d - 1.2, look.trim);
  if (look.face === "green") for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.box(s * (w / 2 - 0.2), 0.3 + (i % 2) * 0.4, -d * 0.35 + i * d * 0.2, 0.25, h - 1 - (i % 3) * 0.5, d * 0.17, i % 2 ? "#5f7d3f" : "#6d8b49", LEAF);
  if (look.name) k.sign(0, h - 0.72, f + 0.06, Math.min(5.4, w * 0.45), 0.66, { ...look.name, style: "shop", bg: look.sign?.bg ?? "#2d2f31", fg: look.sign?.fg ?? "#f4ecdc" }, { night: 0.9 });
  if (look.terrace) {
    for (const s of [-1, 1]) k.box(s * w * 0.28, h, -d * 0.24, w * 0.3, 0.55, 0.7, "#8b6f50"), k.box(s * w * 0.28, h + 0.55, -d * 0.24, w * 0.29, 0.4, 0.6, "#64834a", LEAF);
    k.box(0, h + 2.5, -d * 0.08, w * 0.6, 0.12, d * 0.4, look.trim);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) k.box(x * w * 0.29, h, -d * 0.08 + z * d * 0.19, 0.12, 2.5, 0.12, look.trim);
  } else {
    k.box(-w * 0.18, h, -d * 0.18, w * 0.4, 1.3, d * 0.3, "#b9b4aa");
    k.lod(2);
    for (let i = 0; i < 3; i++) k.box(w * 0.12 + i * 1.5, h, -d * 0.2, 1.1, 0.95, 1.1, "#d2d0cb");
  }
  k.solid(0, 0, w + 0.6, d + 0.6, -0.6, 0.12);
  k.solid(0, -0.2, w - 0.5, d - 0.7, 0, h);
  if (look.awning) for (const s of [-1, 1]) k.solid(s * (w / 2 - 0.55), f + 1.85, 0.16, 0.16, 0, 2.7);
  hang(k, life, "enter", 0, f + 0.2, Math.PI, 3, 1, 0.12);
}

/** a railing along x, `len` long: posts and rails */
export function railing(k: Kit, len: number, col = "#5b3a28", h = 1.05, solid = true): void {
  k.lod(1);
  k.box(0, h - 0.08, 0, len, 0.08, 0.09, col);
  k.box(0, h * 0.5, 0, len, 0.06, 0.05, col);
  const n = Math.max(1, Math.round(len / 1.8));
  for (let i = 0; i <= n; i++) k.box(-len / 2 + len * i / n, 0, 0, 0.09, h, 0.09, col, { sat: true });
  if (solid) k.solid(0, 0, len, 0.12, 0, h);
}

/** a pergola of white columns and slats, `len` along x */
export function pergola(k: Kit, len: number, d = 3.2, h = 2.8, col = "#eee8da", slat = "#7a4a2e"): void {
  k.lod(0);
  for (const s of [-1, 1]) k.box(0, h, s * d / 2, len + 0.6, 0.2, 0.16, slat);
  const n = Math.max(2, Math.round(len / 3));
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) { const x = -len / 2 + len * i / n; k.box(x, 0, s * d / 2, 0.34, h, 0.34, col); k.solid(x, s * d / 2, 0.36, 0.36, 0, h); }
  k.lod(1);
  for (let x = -len / 2; x <= len / 2; x += 0.75) k.box(x, h + 0.2, 0, 0.1, 0.14, d + 0.9, slat);
}

/** a play house on posts, with a slide, a ramp and a pitched roof, in bright colours */
export function playHouse(k: Kit, cols: readonly [string, string, string]): void {
  const [a, b, c] = cols;
  k.lod(0);
  for (const [x, z] of [[-1.6, 0], [1.6, 0]] as const) {
    k.box(x, 1.3, z, 1.9, 0.12, 1.9, b);
    k.roof(x, 3.1, z, 2.3, 0.9, 2.3, a);
  }
  k.box(0, 1.3, 0, 1.4, 0.1, 0.9, c);
  k.quad([-2.5, 1.4, 0.95], [-1.7, 1.4, 0.95], [-1.7, 0.15, 3.4], [-2.5, 0.15, 3.4], c, { both: true });
  k.quad([1.1, 0.02, -3.0], [2.1, 0.02, -3.0], [2.1, 1.36, -0.95], [1.1, 1.36, -0.95], b, { both: true });
  k.lod(1);
  for (const x of [-1.6, 1.6]) for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(x + sx * 0.88, 0, sz * 0.88, 0.12, 3.1, 0.12, sx > 0 ? a : c);
  for (const [x, z, w, d] of [[-1.6, -0.9, 1.8, 0.06], [1.6, 0.9, 1.8, 0.06], [-2.5, 0, 0.06, 1.8], [2.5, 0, 0.06, 1.8]] as const) k.box(x, 1.42, z, w, 0.7, d, z ? c : b);
  for (const x of [-2.5, -1.7]) k.beam(x, 1.55, 0.95, x, 0.3, 3.4, 0.08, a);
  k.solid(-1.6, 0, 1.9, 1.9, 1.2, 2.1); k.solid(1.6, 0, 1.9, 1.9, 1.2, 2.1); k.solid(-2.1, 2.2, 0.9, 2.4, 0, 0.8);
}

/** a pair of swings */
export function swings(k: Kit, col: string): void {
  k.lod(1);
  k.beam(-1.9, 2.3, 0, 1.9, 2.3, 0, 0.1, col);
  for (const s of [-1, 1]) for (const z of [-1, 1]) k.beam(s * 1.9, 2.3, 0, s * 2.1, 0, z * 0.9, 0.09, col);
  k.lod(2);
  for (const x of [-0.8, 0.8]) { for (const s of [-1, 1]) k.beam(x + s * 0.22, 2.25, 0, x + s * 0.22, 0.5, 0.05, 0.02, "#555"); k.box(x, 0.46, 0.05, 0.5, 0.05, 0.2, "#26282a"); }
  k.solid(0, 0, 4, 0.3, 2.1, 2.4);
}

/** a seesaw, and a rider on a spring by it */
export function seesaw(k: Kit, a: string, b: string): void {
  k.lod(2);
  k.box(0, 0, 0, 0.3, 0.45, 0.4, "#6c6f72");
  k.beam(-1.5, 0.28, 0, 1.5, 0.72, 0, 0.16, a);
  for (const s of [-1, 1]) k.box(s * 1.2, 0.5 + s * 0.17, 0, 0.05, 0.4, 0.4, b);
  k.cyl(2.6, 0, 0.4, 0.12, 0.4, "#7d8083", { seg: 6 }); k.ball(2.6, 0.62, 0.4, 0.32, b, { seg: 6, squash: 0.8 }); k.ball(2.95, 0.85, 0.4, 0.18, a, { seg: 6 });
}

/** a square shade: a membrane on four masts, two of its corners up and two down */
export function shade(k: Kit, w: number, h: number, col: string): void {
  const r = w / 2, up = h + 1.1, p: V3[] = [[-r, up, -r], [-r, h, r], [r, up, r], [r, h, -r]], m: V3 = [0, h + 0.45, 0];
  k.lod(0);
  for (let i = 0; i < 4; i++) k.tri(p[i]!, p[(i + 1) % 4]!, m, col, { both: true });
  for (const [x, y, z] of p) { k.cyl(x, 0, z, 0.09, y + 0.1, "#8d9194", { seg: 6 }); k.solid(x, z, 0.25, 0.25, 0, y); }
}

/** a floodlight mast */
export function floodMast(k: Kit, life: Life, h = 16): void {
  k.lod(0);
  k.cyl(0, 0, 0, 0.22, h, "#aeb3b6", { seg: 6, top: 0.12, caps: false });
  k.lod(1);
  k.box(0, h, 0, 2.6, 0.12, 0.16, "#888d90");
  for (let i = -1; i <= 1; i++) k.box(i * 0.9, h + 0.1, 0.16, 0.7, 0.55, 0.2, "#f4f6ff", { night: 1 });
  k.lampLight(life.floods, 0, h + 0.3, 0.3);
  k.solid(0, 0, 0.45, 0.45, 0, h);
}

/** a goal, its net behind it, `w` wide */
export function goal(k: Kit, w: number, h = 2.2): void {
  k.lod(1);
  for (const s of [-1, 1]) { k.box(s * w / 2, 0, 0, 0.1, h, 0.1, "#f4f4f2"); k.beam(s * w / 2, h, 0, s * w / 2, 0, -1.4, 0.05, "#d8d8d4"); }
  k.box(0, h, 0, w + 0.1, 0.1, 0.1, "#f4f4f2");
  k.box(0, 0, -1.4, w, 0.05, 0.05, "#d8d8d4");
  k.solid(0, -0.7, w, 1.4, 0, h);
}

/** a flagpole with Kuwait's flag on it */
export function flagPole(k: Kit, h: number, len = h * 0.24): void {
  k.lod(0);
  k.cyl(0, 0, 0, 0.1, h, "#e6e6e2", { seg: 6, top: 0.05, caps: false });
  k.ball(0, h + 0.05, 0, 0.12, "#d9b45a", { seg: 5 });
  k.lod(1);
  k.cyl(0, 0, 0, 0.35, 0.3, "#cfc6b4", { seg: 8 });
  k.flag(0, h - 0.1, 0, len, 0.07);
  k.solid(0, 0, 0.3, 0.3, 0, h);
}

export { props };

// ---- a car park -------------------------------------------------------------------------------------------

/** a row of bays: along its aisle's middle line, on its right side (1) or left (−1) going along it; `back`: how much asphalt lies behind the bays; `trees`: a tree in a stone kerb behind every so many bays */
export interface BayRow { line: P2[]; side: 1 | -1; from: number; to: number; back?: number; trees?: number }

/**
 * Bays in rows beside their aisles (which are the map's own roads): asphalt, white lines, the cars of
 * whoever's come, trees behind. Only where `keep` lets a bay be (its corners are asked). `blue`: the bays kept for disabled people.
 */
export function* carBays(k: Kit, rows: readonly BayRow[], at: (x: number, z: number) => number, keep: (x: number, z: number) => boolean, o: { blue?: (x: number, z: number) => boolean; full?: number; /** the lamps, if it's lit: a tall post among the trees every so often */ life?: Life } = {}): Generator<void, void, unknown> {
  const W = 2.6, D = 4.7, F = 2.9, rnd = rng(1965), full = o.full ?? 0.6;
  let n = 0;
  for (const r of rows) {
    const q = along(r.line, W, 0, W / 2).filter(p => p.z > r.from && p.z < r.to);
    // (a point `f` along the aisle from a bay's middle, `b` back from the aisle's)
    const pt = (p: { x: number; z: number; a: number }, f: number, b: number, up: number): V3 => { const s = Math.sin(p.a), c = Math.cos(p.a), x = p.x + s * f - c * b * r.side, z = p.z + c * f + s * b * r.side; return [x, at(x, z) + up, z]; };
    const good: boolean[] = [];
    for (const p of q) {
      good.push([[-1, F - 0.8], [1, F - 0.8], [1, F + D], [-1, F + D], [0, F + D / 2]].every(([i, b]) => { const v = pt(p, i! * W / 2, b!, 0); return keep(v[0], v[2]); }));
      if (good.length % 16 === 0) yield;
    }
    for (let i = 0; i < q.length; i++) {
      if (!good[i]) continue;
      const p = q[i]!, m = pt(p, 0, F + D / 2, 0), B = F + D + (r.back ?? 0);
      k.patch(m[0], m[2]);
      k.lod(0);
      // (its asphalt in lengths of up to eight bays)
      if (i % 8 === 0 || !good[i - 1]) {
        let e = i; while (e % 8 < 7 && good[e + 1]) e++;
        const z = q[e]!;
        upQuad(k, pt(p, -W / 2, F - 0.8, 0.045), pt(z, W / 2, F - 0.8, 0.045), pt(z, W / 2, B, 0.045), pt(p, -W / 2, B, 0.045), "#55524e", { grain: "sand" });
      }
      k.lod(1);
      const blue = o.blue?.(m[0], m[2]), line = (f: number): void => upQuad(k, pt(p, f - 0.06, F, 0.075), pt(p, f + 0.06, F, 0.075), pt(p, f + 0.06, F + D, 0.075), pt(p, f - 0.06, F + D, 0.075), "#dcdad2");
      line(-W / 2); if (!good[i + 1]) line(W / 2);
      if (blue) upQuad(k, pt(p, -W / 2 + 0.1, F, 0.065), pt(p, W / 2 - 0.1, F, 0.065), pt(p, W / 2 - 0.1, F + D, 0.065), pt(p, -W / 2 + 0.1, F + D, 0.065), "#2f6fae");
      if (rnd() < full) { const nose = rnd() < 0.75 ? 0 : Math.PI; k.place(m[0], at(m[0], m[2]) + 0.05, m[2], p.a - r.side * Math.PI / 2 + nose + (rnd() - 0.5) * 0.05, () => parked(k, "car", 1965 + n * 97)); }
      if (r.trees && i % r.trees === 2) {
        const t = pt(p, W / 2, F + D + Math.min(1.5, (r.back ?? 0) - 0.5), 0);
        k.place(t[0], t[1], t[2], p.a, () => { k.lod(1); k.box(0, -0.1, 0, 1.6, 0.28, 1.6, "#b8b3a8"); k.quad([-0.62, 0.2, 0.62], [0.62, 0.2, 0.62], [0.62, 0.2, -0.62], [-0.62, 0.2, -0.62], "#7a634a"); });
        plant(k, t[0], t[2], t[1], n % 3 ? "shade" : "garden", 4.6 + (n % 4) * 0.4, 700 + n);
        k.solid(t[0], t[2], 0.5, 0.5, t[1], t[1] + 3);
      }
      if (r.trees && o.life && i % (r.trees * 2) === r.trees) {
        const t = pt(p, W / 2, F + D + Math.min(1.5, (r.back ?? 0) - 0.5), 0);
        k.place(t[0], t[1], t[2], p.a + Math.PI / 2, () => postLamp(k, o.life!, 6.5));
      }
      if (++n % 12 === 0) yield;
    }
  }
}
