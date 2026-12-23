/**
 * Murouj, the restaurants between Sabah Al Salem's ring roads and the hunting and equestrian club's
 * track, on its real plan (siteParksData.ts, from OpenStreetMap; the satellite picture for the lawn,
 * the ponds and the beds; the architects' pictures of its third phase for the white pavilions):
 * the first restaurants in a bent row down the west side of the lawn, each its own shape, their glass
 * and terraces to the grass; the crescent of stone round the long pond, and its two small ones; the
 * grey hall in the middle; the seven white pavilions of the third phase, glass below and a plain white
 * box above, dark steel canopies either side; the long walk down the east side under date palms and
 * violet-flowering trees to the white rail of the horse track, a red running lane inside it; the
 * children's end in the south with its bouncing pillows and splash pools.
 */
import { rng, type Kit, type Shape } from "../kit/Kit";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { hang } from "./siteBuildersExtra";
import { MUROUJ_BLOCKS, MUROUJ_DRIVES, MUROUJ_EDGE } from "./siteParksData";
import { along, boxOf, deck, draping, drape, ellipse, fill, jet, Land, lineDist, offsetRing, Planting, polyDist, ribbon, rounded, sheet, TAU, type V3 } from "./parkLand";
import { doorPair, frontedBox } from "./parkFronts";
import { type BayRow, bed, bench, LEAF, carBays, flagPole, playHouse, postLamp, puff, seesaw, shade, swings, table, type Name } from "./parkProps";
import { soffit } from "../kit/lib/street";
import { lawnTint, rect } from "./siteBoulevard";
import { solidWall } from "./siteShaheed2";

type Gen = Generator<void, void, unknown>;
const PAVE = ["#c2bdb1", "#bcb7ab", "#c8c3b8"], LAWN = ["#6c9446", "#74994c", "#668d41", "#7ba052"], STONE = "#d8cfbd", STEEL = "#2b2e30", WHITE = "#f4f3ef";

/** the car park's rows: each aisle's middle line, north to south (its right hand's the west), from the map */
const AISLE = { a: [[-59, -262], [-59, -224], [-61, -132], [-61, -92]], b: [[-37, -262], [-37, -249], [-38, -163], [-39, -98]], c: [[-62, -72], [-63, -8], [-63, 15], [-64, 104]], d: [[-40, -68], [-42, 15], [-42, 26], [-43, 46], [-44, 104]], e: [[-22, 30], [-24, 93], [-25, 110]], f: [[-3, 24], [-4, 48], [-4, 72], [-5, 96], [-6, 118]], g: [[11, 34], [10, 53], [10, 110]], h: [[-66, 141], [-67, 161], [-72, 231]], i: [[-44, 143], [-44, 218]], j: [[-25, 143], [-25, 222]], l: [[-6, 143], [-6, 217]], m: [[9, 143], [9, 189], [8, 236]] } satisfies Record<string, P2[]>;
const row = (line: P2[], side: 1 | -1, back = 0, trees = 0): BayRow => ({ line, side, from: -300, to: 300, back, trees });
const MUROUJ_BAYS: BayRow[] = [
  row(AISLE.a, 1), row(AISLE.a, -1, 3, 5), row(AISLE.b, 1, 3, 0), row(AISLE.c, 1, 0.6), row(AISLE.c, -1, 2.6, 5), row(AISLE.d, 1, 2.6), row(AISLE.d, -1, 1.4, 5), row(AISLE.e, 1, 1.4), row(AISLE.e, -1, 1, 6), row(AISLE.f, 1, 1),
  row(AISLE.f, -1), row(AISLE.g, 1), row(AISLE.h, 1, 0.6), row(AISLE.h, -1, 3, 5), row(AISLE.i, 1, 3), row(AISLE.i, -1, 1.8, 5), row(AISLE.j, 1, 1.8), row(AISLE.j, -1, 1.8, 5), row(AISLE.l, 1, 1.8), row(AISLE.l, -1), row(AISLE.m, 1),
];

interface Front { wall: string; trim: string; glass: string; face: "timber" | "stone" | "plain" | "green"; roof: "terrace" | "plant"; awn: string; name: Name; sign: [string, string] }
const FRONTS: Front[] = [
  { wall: "#d9c9ab", trim: "#7a5638", glass: "#7f9fa8", face: "stone", roof: "terrace", awn: "#5b4a3a", name: { ar: "مشاوي البستان", en: "ORCHARD GRILL" }, sign: ["#3c2a1c", "#f3e3c4"] },
  { wall: "#4b4a47", trim: "#a8703f", glass: "#6f8d97", face: "timber", roof: "terrace", awn: "#a8703f", name: { ar: "بيت القهوة", en: "THE COFFEE HOUSE" }, sign: ["#26282a", "#f0b45a"] },
  { wall: "#efece4", trim: "#5c6d4a", glass: "#86a7b0", face: "green", roof: "plant", awn: "#f2efe7", name: { ar: "طاولة الحديقة", en: "GARDEN TABLE" }, sign: ["#31502f", "#f4f1e6"] },
  { wall: "#8f8b84", trim: "#2f3234", glass: "#65828c", face: "plain", roof: "terrace", awn: "#2f3234", name: { ar: "المخبز", en: "THE BAKEHOUSE" }, sign: ["#f0ede4", "#2f3234"] },
  { wall: "#f1eee7", trim: "#9c7b52", glass: "#7f9fa8", face: "timber", roof: "terrace", awn: "#9c7b52", name: { ar: "بحر وملح", en: "SEA & SALT" }, sign: ["#1f4a5c", "#ffffff"] },
  { wall: "#c9a884", trim: "#5a3a26", glass: "#7a98a1", face: "stone", roof: "plant", awn: "#7c2f24", name: { ar: "ليالي الشام", en: "DAMASCUS NIGHTS" }, sign: ["#6b1f1a", "#f5dca4"] },
  { wall: "#e5e0d4", trim: "#3b3e40", glass: "#86a7b0", face: "plain", roof: "terrace", awn: "#3b3e40", name: { ar: "ركن البرجر", en: "BURGER YARD" }, sign: ["#e0a32c", "#1f2022"] },
  { wall: "#3f4346", trim: "#c9a25f", glass: "#6f8d97", face: "timber", roof: "plant", awn: "#c9a25f", name: { ar: "حلويات الدار", en: "SWEET HOUSE" }, sign: ["#f6efe0", "#7a4a2e"] },
  { wall: "#dcd3c0", trim: "#5f6f5a", glass: "#86a7b0", face: "stone", roof: "terrace", awn: "#5f6f5a", name: { ar: "شاي ونعناع", en: "TEA & MINT" }, sign: ["#2f6a5c", "#f7ecd2"] },
];

/** a ring's walls, each with its outside on +z of a frame turned `yaw` */
function edges(r0: readonly P2[]): { a: P2; b: P2; x: number; z: number; L: number; yaw: number; nx: number; nz: number }[] {
  let s = 0;
  for (let i = 0; i < r0.length; i++) { const a = r0[i]!, b = r0[(i + 1) % r0.length]!; s += a[0] * b[1] - b[0] * a[1]; }
  const r = s > 0 ? [...r0].reverse() : r0;
  return r.map((a, i) => { const b = r[(i + 1) % r.length]!, yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); return { a, b, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, L: Math.hypot(b[0] - a[0], b[1] - a[1]), yaw, nx: Math.sin(yaw), nz: Math.cos(yaw) }; });
}

/** a restaurant on its own outline: glass under a deep canopy towards the lawn, its clad walls behind, a roof terrace or its plant on top */
function restaurant(k: Kit, c: SiteCtx, ring: readonly P2[], y: number, H: number, q: Front): void {
  const life = c.life, es = edges(ring);
  k.lod(0);
  fill(k, ring, y + H, q.roof === "terrace" ? "#b8a68c" : "#cfccc4", { walk: c });
  let named = false;
  const clad: Shape = { grain: q.face === "stone" ? "ashlar" : "stone" };
  const main = es.filter(e => e.nx > 0.35).sort((a, b) => b.L - a.L)[0];
  for (const e of es) {
    const front = e.nx > 0.35 && e.L > 4;
    solidWall(k, e.a, e.b, y - 0.5, y + H + 0.9, 0.5);
    k.place(e.x, y, e.z, e.yaw, () => {
      const w = e.L / 2;
      k.lod(0);
      if (front) {
        k.quad([-w, 0.05, 0], [w, 0.05, 0], [w, H - 1.1, 0], [-w, H - 1.1, 0], q.glass, { gloss: 0.85, night: 0.85 });
        k.quad([-w, H - 1.1, 0], [w, H - 1.1, 0], [w, H + 0.95, 0], [-w, H + 0.95, 0], q.wall, clad);
        k.quad([-w, -0.6, 0], [w, -0.6, 0], [w, 0.05, 0], [-w, 0.05, 0], "#8b857a");
        for (const s of [-1, 1]) k.box(s * (w - 0.3), -0.3, 0.12, 0.6, H + 0.3, 0.3, q.trim);
        k.box(0, 3.05, 1.55, e.L - 0.3, 0.16, 3.1, q.awn);
        soffit(k, 0, 3.045, 1.6, e.L - 0.6, 2.9);
        for (const s of [-1, 1]) { k.box(s * (w - 0.5), -0.3, 2.9, 0.12, 3.35, 0.12, STEEL); k.solid(s * (w - 0.5), 2.9, 0.14, 0.14, 0, 3); }
        k.lod(1);
        const n = Math.max(2, Math.round(e.L / 2.4));
        for (let i = 1; i < n; i++) k.box(-w + e.L * i / n, 0.05, 0.05, 0.08, H - 1.15, 0.1, q.trim);
        k.box(0, 2.45, 0.05, e.L - 0.6, 0.08, 0.1, q.trim);
        for (let x = -w + 1.6; x < w - 1; x += 3.2) k.box(x, 2.97, 1.6, 0.9, 0.06, 0.12, "#ffe6b4", { night: 1 });
        k.lampLight(life.lamps, 0, 2.8, 2);
        if (e === main && !named) { named = true; k.sign(0, H - 0.62, 0.1, Math.min(6.2, e.L * 0.5), 1.0, { ...q.name, style: "shop", bg: q.sign[0], fg: q.sign[1] }, { night: 0.95 }); k.place(0, 0.05, 0.06, 0, () => doorPair(k, 2.5, q.trim)); k.lod(0); hang(k, life, "enter", 0, 0.7, Math.PI, 3, 1, 0.05); hang(k, life, "queue", Math.min(2, w - 1), 1.4, Math.PI, 3, 1, 0.05); }
      } else {
        k.quad([-w, -0.6, 0], [w, -0.6, 0], [w, H + 0.95, 0], [-w, H + 0.95, 0], q.wall, clad);
        k.lod(1);
        if (q.face === "timber") for (let h = 0.4; h < H; h += 0.7) k.box(0, h, 0.03, e.L - 0.2, 0.34, 0.06, q.trim);
        if (q.face === "stone") for (let h = 0.7; h < H; h += 0.8) k.box(0, h, 0.01, e.L, 0.05, 0.04, "#b7a88a");
        if (q.face === "green") for (let i = 0; i < Math.floor(e.L / 2.4); i++) k.box(-w + 1.3 + i * 2.4, 0.2, 0.1, 1.8, H - 0.9 - (i % 3) * 0.6, 0.22, i % 2 ? "#5f7d3f" : "#6d8b49", LEAF);
        if (e.nx < -0.35 && e.L > 8) { k.box(w * 0.4, 0, 0.05, 1.1, 2.2, 0.1, "#55585a"); k.box(-w * 0.3, 2.2, 0.06, e.L * 0.3, 0.9, 0.12, q.glass, { gloss: 0.7, night: 0.5 }); }
      }
      // the parapet's inside and its coping
      k.lod(0);
      k.quad([w, H, -0.28], [-w, H, -0.28], [-w, H + 0.95, -0.28], [w, H + 0.95, -0.28], q.wall);
      k.quad([-w, H + 0.95, 0.03], [w, H + 0.95, 0.03], [w, H + 0.95, -0.31], [-w, H + 0.95, -0.31], q.trim);
    });
  }
  // up on the roof (its stairs are indoors: nobody's sent up there, so its tables are nobody's place to sit)
  const up: typeof life = { ...life, hangouts: [] };
  const [x0, z0, x1, z1] = boxOf(ring), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W = x1 - x0, D = z1 - z0;
  k.place(cx, y + H, cz, 0, () => {
    k.lod(0);
    k.box(-W * 0.18, 0, D * 0.08, W * 0.24, 2.3, D * 0.3, q.wall); k.solid(-W * 0.18, D * 0.08, W * 0.24, D * 0.3, 0, 2.3);
    if (q.roof === "terrace") {
      k.box(W * 0.16, 2.6, 0, W * 0.3, 0.12, D * 0.42, q.trim);
      for (const s of [-1, 1]) for (const t of [-1, 1]) { k.box(W * 0.16 + s * W * 0.14, 0, t * D * 0.2, 0.12, 2.6, 0.12, q.trim); }
      k.lod(1);
      for (let i = 0; i < 5; i++) k.box(W * 0.16, 2.72, -D * 0.18 + i * D * 0.09, W * 0.31, 0.08, 0.14, q.trim);
      for (const s of [-1, 1]) { k.box(W * 0.16, 0, s * D * 0.27, W * 0.26, 0.5, 0.6, "#8b6f50"); k.box(W * 0.16, 0.5, s * D * 0.27, W * 0.25, 0.41, 0.5, "#64834a", LEAF); }
      for (const [x, z] of [[0.1, -0.1], [0.22, 0.02], [0.1, 0.12]] as const) k.place(x * W, 0, z * D, x * 9, () => table(k, up, 3, "#4b4d4f"));
    } else { k.lod(1); for (let i = 0; i < 6; i++) k.box(W * 0.02 + (i % 3) * 2.6, 0, -D * 0.15 + Math.floor(i / 3) * 2.8, 1.8, 1.2, 1.9, i % 2 ? "#c9c8c2" : "#dad8d2"); k.beam(W * 0.02, 0.4, D * 0.2, W * 0.25, 0.4, D * 0.2, 0.5, "#b9bab8"); }
  });
}

/** a pavilion of the third phase, w (along the walk) × d, `land` the ground round it from its own floor: its glass room, the white box over it, the steel canopies to the car park and to the walk */
function whitePavilion(k: Kit, c: SiteCtx, w: number, d: number, name: Name, fg: string, land: (u: number, v: number) => number): void {
  const life = c.life, G = 3.3, T = 6.9;
  k.lod(0);
  k.box(0, -0.7, 0, w + 1, 0.8, d + 1, "#b5b0a5"); k.solid(0, 0, w + 1, d + 1, -0.7, 0.1);
  k.box(0, 0.1, 0, w - 1.6, G + 0.1, d - 2, "#6f8c96", { gloss: 0.85, night: 0.85 });
  for (const s of [-1, 1]) { k.box(s * (w / 2 - 1.1), 0.1, -d * 0.2, 0.9, G, d * 0.45, "#3a3c3d"); k.box(s * (w / 2 - 0.97), 0.1, d * 0.3, 0.4, G, 0.4, "#3a3c3d"); }
  k.box(0, G, 0, w, T - G, d, WHITE);
  // its parapet and what's in it: a skylight, the plant
  for (const [x, z, a, b] of [[0, d / 2 - 0.15, w, 0.3], [0, -d / 2 + 0.15, w, 0.3], [w / 2 - 0.15, 0, 0.3, d - 0.6], [-w / 2 + 0.15, 0, 0.3, d - 0.6]] as const) k.box(x, T, z, a, 0.7, b, WHITE);
  k.box(-w * 0.2, T, 0, w * 0.3, 0.7, d * 0.4, "#8fb0ba", { gloss: 0.8, night: 0.4 });
  k.lod(1);
  for (let i = 0; i < 3; i++) k.box(w * 0.12 + i * 2.1, T, -d * 0.14, 1.5, 1.1, 1.7, "#cfcfca");
  const n = Math.round((w - 1.6) / 2.2);
  for (const s of [-1, 1]) {
    for (let i = 0; i <= n; i++) k.box(-w / 2 + 0.8 + (w - 1.6) * i / n, 0.1, s * (d / 2 - 0.98), 0.09, G, 0.1, STEEL);
    k.box(0, 2.5, s * (d / 2 - 0.98), w - 1.6, 0.08, 0.1, STEEL);
    k.place(0, 0.1, s * (d / 2 - 0.95), s > 0 ? 0 : Math.PI, () => doorPair(k, 2.5, STEEL));
    // the canopy: a black frame, slats across it
    k.lod(0);
    const D = s > 0 ? 4.4 : 2.6, z0 = s * d / 2;
    k.box(0, G - 0.25, z0 + s * D / 2, w * 0.86, 0.12, D, STEEL);
    soffit(k, 0, G - 0.255, z0 + s * D / 2, w * 0.86 - 0.3, D - 0.25);
    for (const x of [-1, 1]) { k.box(x * w * 0.42, 0, z0 + s * (D - 0.12), 0.12, G - 0.2, 0.12, STEEL); k.solid(x * w * 0.42, z0 + s * (D - 0.12), 0.14, 0.14, 0, G); }
    k.lod(1);
    for (let i = 0; i < 4; i++) k.box(-w * 0.32 + i * w * 0.213, G - 0.3, z0 + s * D * 0.5, 0.9, 0.06, 0.12, "#ffe6b4", { night: 1 });
    k.sign(w * 0.22, G + 1.3, z0 + s * 0.05, w * 0.36, 1.05, { ...name, style: "shop", bg: "#f4f3ef", fg }, { night: 0.7, yaw: s > 0 ? 0 : Math.PI });
    k.lampLight(life.lamps, -w * 0.2, G - 0.5, z0 + s * 1.4); k.lampLight(life.lamps, w * 0.2, G - 0.5, z0 + s * 1.4);
  }
  k.solid(0, 0, w - 1.6, d - 2, 0, G); k.solid(0, 0, w, d, G, T + 0.7);
  hang(k, life, "enter", 0, d / 2 - 0.4, Math.PI, 4, 1.4, 0.1); hang(k, life, "queue", 2.4, d / 2 + 0.4, Math.PI, 3, 1, 0.1); hang(k, life, "enter", 0, -d / 2 + 0.4, 0, 3, 1, 0.1);
  const m = Math.floor(w / 3.4);
  for (let r = 0; r < 2; r++) for (let i = 0; i < m; i++) if ((i + r) % 3 !== 2) k.place((i - (m - 1) / 2) * 3.3, land((i - (m - 1) / 2) * 3.3, d / 2 + 2 + r * 3.1), d / 2 + 2 + r * 3.1, i * 0.9, () => table(k, life, 4, "#c04a34", r ? "#f1efe9" : undefined, "#efece4"));
}

/** a violet-flowering orchid tree (they stand all down the walk), from afar blossom in small clouds on a forked stem */
function violet(k: Kit, h: number, seed: number): void {
  const r = rng(seed), cols = ["#9c7cc4", "#9070ba", "#a688cc", "#876ab0", "#b094d4"], fork = h * 0.4;
  k.tree("orchid", 0, 0, h, seed, () => {
    k.lod(0);
    k.cyl(0, -0.1, 0, 0.13, fork + 0.1, "#6b5a4d", { seg: 5, top: 0.09, caps: false });
    puff(k, 0, h * 0.76, 0, h * 0.22, cols[1]!, r, 0.75);
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6 + r() * 0.6, d = h * (0.17 + r() * 0.08), y = h * (0.62 + (i % 3) * 0.07 + r() * 0.05), q = h * (0.13 + r() * 0.05);
      k.lod(1); puff(k, Math.cos(a) * d, y, Math.sin(a) * d, q, cols[(i + seed) % 5]!, r, 0.68);
      if (i % 2) k.beam(0, fork * 0.95, 0, Math.cos(a) * d * 0.8, y, Math.sin(a) * d * 0.8, 0.07, "#6b5a4d");
      k.lod(2);
      puff(k, Math.cos(a + 0.5) * d * 1.25, y + h * (r() - 0.4) * 0.07, Math.sin(a + 0.5) * d * 1.25, q * 0.72, cols[(i + seed + 2) % 5]!, r, 0.62);
    }
  });
  k.solid(0, 0, 0.3, 0.3, 0, h * 0.6);
}

/** a white horse rail along a line: posts and three bars */
function horseRail(k: Kit, land: Land, line: readonly P2[]): void {
  const q = along(line, 3.4, 0, 0);
  for (let i = 0; i + 1 < q.length; i++) {
    const a = q[i]!, b = q[i + 1]!, ya = land.at(a.x, a.z), yb = land.at(b.x, b.z);
    k.patch(a.x, a.z);
    k.lod(1); k.box(a.x, ya - 0.2, a.z, 0.13, 1.5, 0.13, "#f6f6f2", { yaw: a.a });
    k.lod(0);
    for (const h of [0.45, 0.82, 1.2]) k.quad([a.x, ya + h - 0.06, a.z], [b.x, yb + h - 0.06, b.z], [b.x, yb + h + 0.06, b.z], [a.x, ya + h + 0.06, a.z], "#f6f6f2", { both: true });
    if (i % 5 === 0) { const e = q[Math.min(q.length - 1, i + 5)]!; solidWall(k, [a.x, a.z], [e.x, e.z], ya, ya + 1.25, 0.14); }
  }
}

export function* murouj(k: Kit, c: SiteCtx): Gen {
  const life = c.life;
  const pond: P2[] = [[36.5, -198], [33.4, -185], [31.8, -165], [33, -146], [36.6, -131], [42.4, -119], [46, -121.5], [43.6, -135], [42.6, -150], [42, -165], [42, -182], [41, -195], [39, -200]];
  const leafA: P2[] = [[13, -199], [12.4, -207], [15.5, -215.5], [22, -222.6], [30, -227.6], [34.4, -227.4], [32.6, -221.6], [26.6, -215.4], [20.6, -206.6], [17, -199.6]];
  const leafB: P2[] = [[9.6, -138.6], [10.2, -129], [13.6, -119.6], [20, -111], [28, -104.6], [31.4, -105.6], [27, -112], [21, -121.6], [16, -131], [12.8, -138.6]];
  // (the ponds stand a hand's breadth over the lawn in stone kerbs: they're too narrow for the ground to dip under them)
  const ponds = [pond, leafA, leafB], brim = (r: readonly P2[]): number => { const [a, b, d, e] = boxOf(r); let h = -Infinity; for (let x = a - 7; x <= d + 7; x += 3.5) for (let z = b - 7; z <= e + 7; z += 3.5) if (polyDist(x, z, r) < 7) h = Math.max(h, c.ground(x, z)); return h + 0.24; };
  const bump = (x: number, z: number): number => { if (x < 6 || z < -228 || z > -98 || x > 58) return 0; const m = Math.min(1, Math.min(x - 6, 58 - x, z + 228, -98 - z, Math.min(...ponds.map(r => polyDist(x, z, r))) - 7) / 9); return m > 0 ? m * Math.max(0, 0.42 * Math.sin(x * 0.09 + 0.6) * Math.sin(z * 0.05 + 1.1) + 0.12) : 0; };
  const land = new Land(c, { edge: MUROUJ_EDGE, cell: 7, bump, waters: [{ ring: pond, slope: 0.07 }, { ring: leafA, slope: 0.09 }, { ring: leafB, slope: 0.09 }].map(w => ({ ...w, y: brim(w.ring), rim: -0.12, flat: 7 })) });
  yield* land.make();
  yield* land.draw(k, (x, z) => PAVE[(Math.floor(x / 7) * 5 + Math.floor(z / 7) * 3 & 0xffff) % 3]!);
  const at = (x: number, z: number) => land.at(x, z), P = new Planting(k, land, 2017);
  const put = (x: number, z: number, yaw: number, fn: () => void, up = 0.04): void => { k.patch(x, z); k.place(x, at(x, z) + up, z, yaw, fn); };
  const level = (r: readonly P2[]) => Math.max(...r.map(([x, z]) => at(x, z))) + 0.05;

  // ---- the lawn, its ponds, its crescent ----------------------------------------------------------------
  const lawn: P2[] = [[12, -231], [8.6, -222], [9.6, -209], [5.6, -198], [5, -187], [4.8, -163], [2.6, -126], [3, -114.6], [10, -101], [20, -87], [40, -85], [50, -85.4], [50.4, -103], [60, -99], [62.5, -160], [64, -222], [58, -223], [50.6, -232.6], [43.6, -235]];
  yield* draping(k, land, lawn, lawnTint(LAWN, 4), 0.03);
  yield;
  for (const w of land.waters) {
    const r = w.ring, y = w.y, o = offsetRing(r, 0.5), T = y + 0.09;
    yield* sheet(k, r, y, "#2f6a5e", "#6aa596");
    k.patch(...r[0]!); k.lod(0);
    for (let i = 0; i < r.length; i++) {
      const j = (i + 1) % r.length, [a, b, p, q] = [r[i]!, r[j]!, o[i]!, o[j]!];
      deck(k, c, [a[0], T, a[1]], [b[0], T, b[1]], [q[0], T, q[1]], [p[0], T, p[1]], "#d8cfbd", { grain: "sand" });
      k.quad([a[0], y - 0.1, a[1]], [b[0], y - 0.1, b[1]], [b[0], T, b[1]], [a[0], T, a[1]], "#a79e8c", { both: true });
      k.quad([p[0], at(...p) - 0.15, p[1]], [q[0], at(...q) - 0.15, q[1]], [q[0], T, q[1]], [p[0], T, p[1]], "#c4baa6", { both: true });
    }
    P.shape(r, 2); yield;
  }
  for (let i = 0; i < 9; i++) jet(k, 38 + 4 * Math.pow((i - 4) / 4, 2), land.waters[0]!.y, -196 + i * 9, 1.6 + (i % 2) * 0.8, 0.2);
  const cres: P2[] = [[60.9, -100.6], [50.6, -105.3], [40, -113], [33.2, -118.7], [27.6, -126], [24.3, -132.1], [18.8, -147], [17.4, -162.5], [19.5, -178], [25.8, -193.4], [35, -206.4], [48.3, -217.1], [58, -221], [64.4, -221.3]];
  k.patch(24, -160);
  ribbon(k, land, rounded(cres), 6, STONE, { lift: 0.085, close: 0.008, border: "#a9a08f" }); P.line(cres, 7.5);
  yield;
  // (a long low seat of stone round its inside, facing the water; none across the way in from the terraces)
  for (const [i, q] of along(rounded(cres), 6.6, -3.7, 14).entries()) if (i % 4 !== 3 && q.x < 52 && Math.abs(q.z + 162.7) > 4.6) put(q.x, q.z, q.a - Math.PI / 2, () => { k.lod(1); k.box(0, -0.2, 0, 5.4, 0.65, 0.7, "#ded5c4"); k.solid(0, 0, 5.4, 0.7, -0.2, 0.45); for (const s of [-1.3, 1.3]) if ((i + (s > 0 ? 1 : 0)) % 2) { const p = k.toWorld(s, 0.45, 0); life.hangouts.push({ kind: "sit", what: "park", x: p.x, y: p.y, z: p.z, heading: k.yaw + Math.PI, r: 0.6, room: 1 }); } });
  yield;

  // ---- the walks -----------------------------------------------------------------------------------------------
  const ways: [P2[], number, string][] = [
    [[[8, -232.6], [30, -233.4], [43.9, -233.7], [51.3, -231.1], [58, -221]], 3, STONE],
    [[[3.4, -119], [3, -140], [3.8, -163], [4, -187.3], [4.6, -197.7], [9.8, -207.8], [10, -220], [8, -232.6], [-1, -243]], 3.4, "#cfc7b6"],
    [[[17.4, -162.5], [3.8, -163]], 3, STONE],
    [[[60.5, -82.4], [51, -82.9], [19.8, -84.5], [-33, -87.2]], 4.4, "#cfc7b6"],
    [[[19.8, -84.5], [3.1, -109.7], [2, -114], [3.4, -119]], 3, "#cfc7b6"],
  ];
  for (const [i, [l, w, col]] of ways.entries()) { k.patch(l[0]![0], l[0]![1]); ribbon(k, land, rounded(l), w, col, { lift: 0.078 + i * 0.006, border: "#a9a08f" }); P.line(l, w + 1); }
  // the long walk down the east side, the beds between its two halves, the red running lane and the white rail
  const outer: P2[] = [[67.8, -262], [69.6, -250], [67, -92.7], [64.4, 26.6], [60, 240.2], [57, 306], [55.5, 345]], inner: P2[] = [[52.5, -105], [51.4, -82.9], [50, 0.2], [48.4, 38.1], [47.4, 72], [46.8, 100]], south: P2[] = [[46, 146], [44.4, 200], [42.4, 262], [40, 300], [38, 343]];
  for (const [l, w, lift] of [[outer, 4.2, 0.092], [inner, 3.4, 0.1], [south, 3.4, 0.1]] as const) { ribbon(k, land, rounded(l), w, "#d3cab8", { lift, border: "#a9a08f" }); P.line(l, w + 0.6); yield; }
  const E = (z: number): number => z < 20 ? 72 + (20 - z) / 270 * 5.5 : z < 240 ? 72 - (z - 20) / 220 * 4 : 68 - (z - 240) / 105 * 3.5;
  const side = (by: number): P2[] => [-250, -160, -70, 20, 130, 240, 290, 342].map(z => [E(z) - by, z] as P2);
  ribbon(k, land, side(2.4), 2.2, "#a8402f", { lift: 0.108 }); P.line(side(2.4), 4);
  yield;
  horseRail(k, land, side(0.75)); P.line(side(0.75), 2);
  yield;

  // ---- the first restaurants, down the west side of the lawn ---------------------------------------------------
  const blocks: P2[][] = [...MUROUJ_BLOCKS, [[24.4, -261.7], [15, -261.5], [14.7, -243.5], [24.2, -243.2]], [[42, -264.6], [29.8, -265], [29.4, -248.3], [41.6, -248.1]]];
  for (const [i, r] of blocks.entries()) {
    const q = FRONTS[i]!, y = level(r), H = [5.2, 6.4, 5, 6, 5.6, 5.2, 6.2, 5, 5.4][i]!;
    const cx = r.reduce((s, p) => s + p[0], 0) / r.length, cz = r.reduce((s, p) => s + p[1], 0) / r.length;
    k.patch(cx, cz);
    P.shape(r, 1.2);
    // (the last three look south, to the walk: turned so their fronts are their south sides)
    if (i < 6) restaurant(k, c, r, y, H, q);
    else k.place(cx, 0, cz, -Math.PI / 2, () => restaurant(k, c, r.map(([x, z]) => [z - cz, -(x - cx)] as P2), y, H, q));
    yield;
  }
  // their terraces: a timber floor in front of each, tables under parasols, planters round it
  const decks: [number, number, number, number, number][] = [[1.6, -103.5, 9, 11, 0.86], [-4.8, -124, 9, 15, 0], [-4.2, -150.6, 9, 14, 0.02], [-3.2, -177.6, 7, 14, -0.42], [-1.4, -205, 6.4, 16, -0.27], [-1.6, -230, 5.4, 10, 0.1], [2.4, -240, 11, 4, 0], [19.4, -238.6, 10, 5.6, 0], [35.6, -243, 12, 6, 0]];
  for (const [i, [x, z, w, d, yaw]] of decks.entries()) {
    const f = FRONTS[i]!, col = i % 2 ? "#9a7650" : "#a98a63";
    k.patch(x, z); drape(k, land, rect(x, z, w, d, yaw), col, 0.056 + (i % 2) * 0.004);
    P.shape(rect(x, z, w, d, yaw), 0.4);
    // (a table's foot on the boards where it stands: the deck lies along the ground's slope)
    const foot = (u: number, v: number): [number, number, number] => [u, at(x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw)) - at(x, z), v];
    put(x, z, yaw, () => {
      const nx = Math.max(1, Math.floor(w / 3.2)), nz = Math.max(1, Math.floor(d / 3.2));
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) if ((a * 2 + b + i) % 5 !== 0) k.place(...foot((a - (nx - 1) / 2) * 3.1, (b - (nz - 1) / 2) * 3.1), a + b * 0.7, () => table(k, life, (a + b) % 2 ? 4 : 3, i % 2 ? "#3d4a44" : "#7a5638", (a + b + i) % 3 === 0 ? ["#efe6d2", "#b4472f", "#efe6d2", "#2f6a5c"][i % 4] : undefined));
      if (w < d) for (const s of [-1, 1]) { k.lod(1); k.box(0, 0, s * (d / 2 - 0.3), w * 0.8, 0.55, 0.55, f.trim); k.box(0, 0.55, s * (d / 2 - 0.3), w * 0.78, 0.45, 0.45, s > 0 ? "#64834a" : "#5a7a42", LEAF); k.solid(0, s * (d / 2 - 0.3), w * 0.8, 0.55, 0, 0.9); }
    }, 0.06);
    if (i % 3 === 2) yield;
  }
  // the red kiosk on the walk
  put(0.6, -139.4, 0, () => { k.lod(0); k.box(0, -0.2, 0, 3.4, 2.7, 3.4, "#a92f27"); k.box(0, 2.9, 0, 7.4, 0.26, 7.4, "#c8382d"); k.box(0, 2.5, 0, 3.6, 0.4, 3.6, "#7c211b"); for (const s of [-1, 1]) for (const t of [-1, 1]) { k.box(s * 3.4, -0.2, t * 3.4, 0.14, 3.1, 0.14, "#7c211b"); k.solid(s * 3.4, t * 3.4, 0.16, 0.16, 0, 3); } k.quad([1.72, 1, 1.3], [1.72, 1, -1.3], [1.72, 2.3, -1.3], [1.72, 2.3, 1.3], "#ffe6b4", { night: 1 }); k.solid(0, 0, 3.4, 3.4, 0, 2.9); hang(k, life, "queue", 2.6, 0, -Math.PI / 2, 3); k.lampLight(life.lamps, 2.4, 2.7, 0); });
  P.disc(0.6, -139.4, 5);
  yield;

  // ---- the hall in the middle --------------------------------------------------------------------------------------
  const hy = level([[-34.5, -56.9], [37.2, -54.7], [35.4, 8.1], [-36, 5.9]]);
  k.patch(0, -25);
  k.place(0.5, hy, -24.4, -0.031, () => {
    const W = 71.4, D = 62.6, H = 10.4, g = "#9aa0a3", g2 = "#8b9194";
    k.lod(0);
    k.box(0, -0.8, 0, W, 1.4, D, "#6f716f");
    k.box(0, 0.6, 0, W, H - 0.6, D, g);
    // its roof: long sheets of grey metal, a shade lighter and darker, falling to either side of the ridge, a hand out over the walls, whose
    // heads its edges and gables close
    for (let i = 0; i < 12; i++) { const a = -W / 2 + W * i / 12, b = a + W / 12, y = (x: number) => H + 1.6 - Math.abs(x) / (W / 2) * 1.3; k.quad([a, y(a), D / 2 + 0.3], [b, y(b), D / 2 + 0.3], [b, y(b), -D / 2 - 0.3], [a, y(a), -D / 2 - 0.3], i % 2 ? "#a9b2b6" : "#a2abaf"); }
    for (const s of [-1, 1]) {
      k.box(0, H - 0.25, s * (D / 2 + 0.17), W + 0.6, 0.55, 0.34, g2); k.box(s * (W / 2 + 0.17), H - 0.25, 0, 0.34, 0.52, D, g2);
      k.tri([-W / 2, H + 0.3, s * (D / 2 + 0.3)], [W / 2, H + 0.3, s * (D / 2 + 0.3)], [0, H + 1.6, s * (D / 2 + 0.3)], g2, { both: true });
    }
    // (strips of skylight let into the sheets, a fan on the ridge between them)
    const slope = Math.atan2(1.3, W / 2);
    for (let i = 0; i < 5; i++) {
      const z = -D / 2 + 7 + i * (D - 14) / 4;
      for (const s of [-1, 1]) for (const u of [11, 24]) { const y = H + 1.6 - u / (W / 2) * 1.3; k.box(s * u, y - 0.04, z, 7.5 * Math.cos(slope), 0.22, 1.7, "#dfe8e6", { gloss: 0.5, night: 0.14 }); }
      k.box(0, H + 1.45, z, 2.2, 0.5, 2.2, g2); k.cyl(0, H + 1.95, z, 0.85, 0.7, "#b9c0c2", { seg: 14 }); k.cyl(0, H + 2.65, z, 1.05, 0.16, "#8b9194", { seg: 14 });
    }
    // its long sides on the walks: a footing of pale stone, slatted timber between green climbing up its frames, a strip of high windows over them
    for (const s of [-1, 1]) {
      k.box(s * (W / 2 + 0.12), -0.6, 0, 0.24, 1.9, D - 0.6, "#d8d4ca", { grain: "ashlar" });
      k.box(s * (W / 2 + 0.08), 7.1, 0, 0.14, 1.3, D - 7, "#5f7680", { gloss: 0.7, night: 0.35 });
      for (let i = 0; i < 6; i++) {
        const z = -D / 2 + 6.2 + i * (D - 12.4) / 5, green = i % 2 === 0;
        k.box(s * (W / 2 + 0.2), 1.35, z, 0.18, 5.2, 7.4, green ? "#5d6568" : "#7a5638");
        if (green) k.box(s * (W / 2 + 0.36), 1.45, z, 0.22, 4.7 - (i % 4) * 0.35, 6.8, i % 4 ? "#6d8b49" : "#5f7d3f", LEAF);
      }
    }
    // the lower range along its north side, with the plant on it, and the glass front on the car park's
    k.box(0, -0.8, -D / 2 - 8.4, W - 6, 6.8, 16.8, "#d8d4ca"); k.box(0, 6, -D / 2 - 8.4, W - 5.6, 0.4, 17.2, "#efece4");
    k.lod(1);
    for (let i = 0; i < 9; i++) k.box(-W / 2 + 8 + i * 6.8, 6.4, -D / 2 - 8 + (i % 2) * 4, 3.4, 1.7, 2.6, i % 3 ? "#c3c5c4" : "#b2b5b5");
    for (const s of [-1, 1]) for (const i of [1, 3, 5]) { const z = -D / 2 + 6.2 + i * (D - 12.4) / 5; for (let j = 0; j < 14; j++) k.box(s * (W / 2 + 0.34), 1.4, z - 3.45 + j * 0.53, 0.12, 5.1, 0.24, j % 3 ? "#94704a" : "#876442", { sat: true }); }
    // (standing seams down its walls, its south front's too: what's inside isn't written on it anywhere to be found, so it says no more than whose it is)
    for (let i = 0; i < 22; i++) for (const s of [-1, 1]) k.box(s * (W / 2 + 0.05), 0.6, -D / 2 + 1.4 + i * 2.85, 0.1, H - 0.9, 0.22, g2, { sat: true });
    for (let i = 0; i < 24; i++) { const x = -W / 2 + 1.5 + i * (W - 3) / 23; if (Math.abs(x) > 7.6) k.box(x, 0.6, D / 2 + 0.05, 0.22, H - 0.9, 0.1, g2, { sat: true }); }
    k.lod(0);
    for (const s of [-1, 1]) { k.box(s * 21.5, 7, D / 2 + 0.04, 25, 1.3, 0.1, "#5f7680", { gloss: 0.7, night: 0.45 }); k.box(s * 29, 0.1, D / 2 + 0.05, 1.3, 2.4, 0.14, "#5d6568"); }
    // the way in: a plain pale porch, glazed, its doors in the glass
    k.box(0, -0.7, D / 2 + 0.6, 16.4, 0.72, 5.6, "#b5b0a5", { grain: "slab" }); k.solid(0, D / 2 + 0.6, 16.4, 5.6, -0.7, 0.02);
    k.place(0, 0.02, D / 2 + 0.5, 0, () => frontedBox(k, 15, 3, 6.4, { wall: "#efece4", grain: "ashlar", frame: STEEL, room: "lobby", wide: 12.4, high: 4.3, deep: 1.85, doors: [-3.8, 0, 3.8], head: 2.8, back: "#d8d2c4" }));
    k.sign(0, 4.75, D / 2 + 2.15, 6.4, 1.1, { ar: "المروج", en: "MUROUJ", style: "shop", bg: "#33393c", fg: "#f4f1e8" }, { night: 0.7 });
    // (its doors on the food street's side)
    for (let i = 0; i < 6; i++) k.quad([-W / 2 + 9 + i * 9.2, 0.1, -D / 2 - 16.86], [-W / 2 + 16 + i * 9.2, 0.1, -D / 2 - 16.86], [-W / 2 + 16 + i * 9.2, 3.5, -D / 2 - 16.86], [-W / 2 + 9 + i * 9.2, 3.5, -D / 2 - 16.86], "#7d9aa5", { both: true, gloss: 0.85, night: 0.8 });
    k.lod(1);
    for (let i = 0; i < 6; i++) k.place(-W / 2 + 12.5 + i * 9.2, 0.05, -D / 2 - 16.92, Math.PI, () => { doorPair(k, 2.5, STEEL); k.lod(1); for (const x of [-3.5, -1.75, 1.75, 3.5]) k.box(x, 0.05, 0, 0.1, 3.4, 0.1, STEEL, { sat: true }); k.box(0, 3.4, 0, 7.1, 0.1, 0.12, STEEL); k.box(0, 2.5, -0.01, 7, 0.07, 0.08, STEEL); });
    k.lod(0);
    k.box(0, 3.7, -D / 2 - 18, W - 8, 0.16, 2.6, STEEL);
    k.solid(0, 0, W, D, -0.8, H + 0.9); k.solid(0, -D / 2 - 8.4, W - 6, 16.8, -0.8, 6.4);
    hang(k, life, "enter", 0, D / 2 + 2.7, Math.PI, 5, 2, 0.02); for (const x of [-20, 4, 22]) { hang(k, life, "enter", x, -D / 2 - 17.6, 0, 3); k.lampLight(life.lamps, x, 3.4, -D / 2 - 18.4); }
    k.lampLight(life.lamps, -5, 4.4, D / 2 + 3); k.lampLight(life.lamps, 5, 4.4, D / 2 + 3);
  });
  P.shape([[-36, -76], [36, -74], [38, 9], [-37.5, 10]], 1.4);
  yield;

  // ---- the third phase's white pavilions, their fronts on the walk ------------------------------------------------------
  const south7: [number, number, number, number, Name, string][] = [
    [26.8, 62, 21.6, 18.4, { ar: "سدرة", en: "SIDRA" }, "#6d6a64"], [26.4, 90, 21.4, 18, { ar: "فطور متأخر", en: "LATE BREAKFAST" }, "#8a4a2f"], [23.2, 152.6, 12.4, 16.6, { ar: "الفنجان", en: "SMALL CUP" }, "#2f3234"],
    [22.6, 167.2, 11, 16.6, { ar: "رز وزعفران", en: "RICE & SAFFRON" }, "#a8662a"], [21.6, 192.4, 12.6, 17, { ar: "الظهيرة", en: "MIDDAY" }, "#1f5a66"], [21.4, 212.4, 21, 17.4, { ar: "الجمر", en: "EMBERS" }, "#5a3a26"], [21.5, 238.8, 20.6, 16.6, { ar: "ساحة الياسمين", en: "JASMINE COURT" }, "#5b7a4a"],
  ];
  for (const [i, [x, z, w, d, n, fg]] of south7.entries()) {
    const r = rect(x, z, d, w);
    k.patch(x, z);
    const y0 = level(r) + 0.02;
    k.place(x, y0, z, Math.PI / 2, () => whitePavilion(k, c, w, d, n, fg, (u, v) => at(x + v, z - u) + 0.01 - y0));
    P.shape(rect(x + 3, z, d + 9, w + 1.4), 0.4);
    if (i % 2) yield;
  }
  yield;

  // ---- the children's end -------------------------------------------------------------------------------------------------
  k.patch(5, 300);
  const kids: P2[] = [[-26, 272], [-14, 276], [2, 276], [22, 268], [36, 270], [38, 300], [36, 336], [-20, 336], [-24, 316], [-30, 296]];
  drape(k, land, kids, "#e8dfca", 0.05); yield;
  k.patch(-12, 267);
  drape(k, land, [[-31, 262], [-29, 270], [-14, 273], [6, 271], [24, 262], [8, 256], [-8, 256.6]], "#7b9a52", 0.058); P.shape([[-31, 262], [-29, 270], [-14, 273], [6, 271], [24, 262], [8, 256], [-8, 256.6]], -4);
  // the striped round tent in the little garden
  put(-12, 264.6, 0, () => { const N = 16, R = 7.4; k.lod(0); for (let i = 0; i < N; i++) { const a = i / N * TAU, b = (i + 1) / N * TAU, p = (t: number, r: number, y: number): V3 => [Math.cos(t) * r, y, Math.sin(t) * r]; k.quad(p(b, R, 3.1), p(a, R, 3.1), p(a, 0.4, 5.4), p(b, 0.4, 5.4), i % 2 ? "#f3f1ea" : "#5d6163", { both: true }); k.quad(p(b, R, 2.6), p(a, R, 2.6), p(a, R, 3.1), p(b, R, 3.1), i % 2 ? "#5d6163" : "#f3f1ea", { both: true }); if (i % 2) { const q = p(a, R - 0.4, 0); k.box(q[0], -0.2, q[2], 0.14, 3.3, 0.14, "#5d6163"); k.solid(q[0], q[2], 0.18, 0.18, 0, 3); } } k.cyl(0, -0.2, 0, 0.18, 5.6, "#5d6163", { seg: 6 }); k.solid(0, 0, 0.4, 0.4, 0, 5); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.4; k.place(Math.cos(a) * 4, 0, Math.sin(a) * 4, a, () => table(k, life, 4, "#c04a34")); } k.lampLight(life.lamps, 0, 3, 1.4); });
  P.disc(-12, 264.6, 9);
  // the long white house beside it, by the car park
  put(-14, 288.6, -0.5, () => { k.lod(0); k.box(0, -0.6, 0, 27, 4.9, 8, WHITE); k.box(0, 4.3, 0, 27.6, 0.35, 8.8, "#e2ded4"); k.quad([-12, 0.1, 4.05], [12, 0.1, 4.05], [12, 3, 4.05], [-12, 3, 4.05], "#7d9aa5", { gloss: 0.85, night: 0.8 }); k.box(0, 3.1, 5, 26, 0.14, 2.2, "#2f8f9f"); k.solid(0, 0, 27, 8, -0.6, 4.6); for (const [x, w, c1] of [[-9, 5, "#e08a2c"], [-3, 4, "#2f8f9f"], [2.5, 4.6, "#c8402f"], [8.8, 5.4, "#e0b52c"]] as const) { k.quad([x + w / 2, 0.02, -4.03], [x - w / 2, 0.02, -4.03], [x - w / 2, 1.5, -4.03], [x + w / 2, 2.6, -4.03], c1); k.box(x, 3.1, -4.02, w * 0.8, 0.7, 0.08, "#6f8a94", { gloss: 0.8, night: 0.6 }); } for (const s of [-1, 1]) { k.box(s * 13.52, 0, 0.6, 0.08, 2.3, 1.2, "#2f8f9f"); k.box(s * 13.52, 3, 0, 0.08, 0.7, 5.6, "#6f8a94", { gloss: 0.8, night: 0.6 }); } k.sign(0, 3.75, 4.08, 5.6, 0.8, { ar: "بيت الألعاب", en: "PLAY HOUSE", style: "shop", bg: "#e08a2c", fg: "#ffffff" }, { night: 0.9 }); hang(k, life, "enter", 0, 4.7, Math.PI, 4); hang(k, life, "queue", 5, 5.4, Math.PI, 3); for (const x of [-8, 8]) k.lampLight(life.lamps, x, 2.9, 5); });
  P.shape(rect(-14, 288.6, 28, 12, -0.5), 1);
  // the bouncing pillows: two white hills in a ring of soft yellow and blue
  k.patch(16, 292);
  drape(k, land, ellipse(16.5, 296, 13.4, 20, 26), "#d9cf7c", 0.066); drape(k, land, ellipse(16.5, 296, 11.6, 18.2, 26), "#8fc0d6", 0.08);
  for (const [x, z, a, b] of [[16.5, 287.6, 9.6, 8.4], [16.4, 305, 8, 7.2]] as const) put(x, z, 0, () => {
    const R = 5, N = 18, h = (t: number) => 1.5 * (1 - t * t), p = (i: number, r: number): V3 => { const t = i / N * TAU, q = 1 + 0.12 * Math.sin(t * 4 + x); return [Math.cos(t) * a * r * q, 0.02 + h(r), Math.sin(t) * b * r * q]; };
    k.lod(0);
    for (let j = 0; j < R; j++) for (let i = 0; i < N; i++) { const A = p(i, (j + 1) / R), B = p(i + 1, (j + 1) / R), C = p(i + 1, j / R), D = p(i, j / R); if (j) k.quad(B, A, D, C, j % 2 ? "#fafaf7" : "#eef1f1"); else k.tri(B, A, D, "#fafaf7"); const W = [A, B, C, D].map(v => k.toWorld(...v)); for (const [u, v, w] of [[0, 2, 1], [0, 3, 2]] as const) if (c.floor && (j || u + v + w !== 3 || v === 2)) c.floor.push(W[u]!.x, W[u]!.y, W[u]!.z, W[v]!.x, W[v]!.y, W[v]!.z, W[w]!.x, W[w]!.y, W[w]!.z); }
  });
  hang(k, life, "stroll", 16.5, 296, 0, 5, 8, at(16.5, 296) + 0.1);
  yield;
  // the splash pools, the umbrellas' blue pad, and the swings on their sand
  for (const [x, w] of [[2, 14], [23, 16.5]] as const) put(x, 326.4, 0, () => {
    k.lod(0);
    k.box(0, -0.3, 0, w, 0.72, 12, "#dbe7ea"); k.quad([-w / 2 + 0.5, 0.35, 5.5], [w / 2 - 0.5, 0.35, 5.5], [w / 2 - 0.5, 0.35, -5.5], [-w / 2 + 0.5, 0.35, -5.5], "#4bb6dc", { gloss: 0.9 }); k.box(0, 0.36, 0, w - 1.2, 0.02, 10.6, "#5cc3e4", { gloss: 0.95 });
    for (const [a, b, h] of [[-w * 0.25, -2, 2.4], [w * 0.2, 2, 1.8], [w * 0.28, -3, 3]] as const) { k.cyl(a, 0.36, b, 0.09, h, "#e0573a", { seg: 6 }); k.cyl(a, 0.36 + h, b, 0.9, 0.35, h > 2.5 ? "#e0b52c" : "#c8402f", { seg: 10, top: 0.1 }); }
    jet(k, 0, 0.38, 0, 1.6, 0.14);
    k.solid(0, 0, w, 12, -0.3, 0.42);
  });
  drape(k, land, ellipse(27.5, 314.6, 7, 3.6, 16), "#2e6fc0", 0.094);
  for (const [x, z, a] of [[23, 314.6, 0], [28, 315, 1], [32, 314, 2]] as const) put(x, z, a, () => { k.lod(0); k.cyl(0, 0, 0, 0.07, 2.7, "#d8d8d4", { seg: 5, caps: false }); k.cyl(0, 2.5, 0, 1.8, 0.7, a % 2 ? "#f3f1ea" : "#e0b52c", { seg: 8, top: 0.05 }); k.solid(0, 0, 0.2, 0.2, 0, 2.6); });
  put(-12, 311, 0.4, () => playHouse(k, ["#2f6fb5", "#e0b52c", "#c8402f"])); put(-18, 325, 1.2, () => swings(k, "#2f8f5b")); put(-3.5, 309, 0.3, () => seesaw(k, "#e08a2c", "#2f6fb5"));
  put(-12, 326, 0.2, () => shade(k, 7, 3.3, "#e9d9a8"));
  hang(k, life, "stroll", -8, 316, 0, 4, 6, at(-8, 316)); hang(k, life, "chat", 8, 311, 0, 3, 1.3, at(8, 311));
  P.shape(kids, 0.5);
  yield;

  // ---- lamps, benches, beds, people, trees ------------------------------------------------------------------------------------
  let lit = 0;
  for (const [l, gap, off] of [[outer, 25, -2.7], [inner, 27, 2.3], [south, 27, -2.3], [cres, 25, 3.9], [ways[1]![0], 24, -2.2], [ways[3]![0], 20, 2.8]] as const) for (const q of along(rounded(l), gap, off, 8)) if (land.inside(q.x, q.z) > 1.5 && P.ok(q.x, q.z, 0.05)) { put(q.x, q.z, q.a - Math.sign(off) * Math.PI / 2, () => postLamp(k, life, 4.6, "#3a3d40")); P.disc(q.x, q.z, 0.7); if (++lit % 12 === 0) yield; }
  // the planted beds down the walk, between its two halves: tufts of grey-green and gold, a date palm and a violet tree by turns
  let n = 0;
  for (const [i, q] of along([[60.5, -240], [58.6, -96]] as P2[], 11.5).concat(along([[58.6, -70], [56.6, 30], [54, 240], [50, 334]] as P2[], 11.5)).entries()) {
    const half = q.z > 104 && q.z < 146 ? 2.6 : 3.4;
    if (land.inside(q.x, q.z) < 5) continue;
    k.patch(q.x, q.z);
    drape(k, land, rect(q.x, q.z, half * 2, 7.6, q.a), i % 2 ? "#6f8548" : "#7d8b52", 0.05);
    const beds = rng(400 + i), y0 = at(q.x, q.z), C = Math.cos(q.a), S = Math.sin(q.a);
    put(q.x, q.z, q.a, () => bed(k, half * 1.94, 7.4, 0.42, i % 2 ? ["#7c8f4c", "#9a9a5a", "#6f8548", "#8d7f86"] : ["#6f8548", "#a99f63", "#748a4b", "#7d6f92"], beds, 8, (u, v) => at(q.x + u * C + v * S, q.z - u * S + v * C) - y0));
    if (i % 2) P.one(q.x, q.z, "date", 8 + (i % 3) * 0.6, 0.2, 2);
    else { put(q.x, q.z, 0, () => violet(k, 5 + (i % 3) * 0.5, 70 + i)); }
    P.shape(rect(q.x, q.z, half * 2, 7.6, q.a), 0.2);
    if (++n % 5 === 0) yield;
  }
  for (const q of along(rounded(outer), 46, -2.6, 20).concat(along(rounded(south), 40, -2.4, 14))) if (P.ok(q.x, q.z, 0.1)) { put(q.x, q.z, q.a + Math.PI / 2, () => bench(k, life, "#8b6b4c"), 0.1); P.disc(q.x, q.z, 1.2); }
  for (const [x, z, r] of [[60, 0, 6], [57, 120, 6], [54, 210, 6], [66, -170, 5], [48, -160, 5], [24, -92, 5], [26, -180, 4], [48, 60, 4]] as const) hang(k, life, "stroll", x, z, 0, 3, r, at(x, z));
  hang(k, life, "browse", 14, -170, 0, 4, 3, at(14, -170));
  // its name, and the flags, where the walk comes in from the road and by the lawn's south corner
  for (const [x, z, a] of [[40, -89.6, Math.PI], [61, -266.4, Math.PI]] as const) { put(x, z, a, () => { k.lod(0); k.box(0, -0.2, 0, 7.4, 1.5, 0.7, "#e9e4d8"); for (const s of [1, -1]) k.sign(0, 0.22, s * 0.37, 6, 0.92, { ar: "مروج", en: "MUROUJ", style: "shop", bg: "#e9e4d8", fg: "#4a6a3a" }, { night: 0.8, yaw: s > 0 ? 0 : Math.PI }); k.solid(0, 0, 7.4, 0.7, -0.2, 1.3); }); P.shape(rect(x, z, 8, 2), 0.5); }
  for (const x of [33, 47]) { put(x, -91, 0, () => flagPole(k, 9)); P.disc(x, -91, 0.8); }
  yield;
  // the car park between it and the road: bays down both sides of the map's own aisles, trees between
  // the rows, the band of bays for disabled people across them all by the south pavilions
  const clear = (x: number, z: number): boolean => polyDist(x, z, MUROUJ_EDGE) > 0.3 && MUROUJ_DRIVES.every(([w, l]) => lineDist(x, z, l) > w / 2 + 0.45);
  yield* carBays(k, MUROUJ_BAYS, c.ground, clear, { blue: (_, z) => z > 173 && z < 182, full: 0.46, life });

  // trees: the lawn's own, the shade by the car park, the hedge of them along the south pavilions' backs
  for (const [x, z, r] of [[12, -170, 8], [50, -160, 9], [27, -165, 4]] as const) P.disc(x, z, r);
  yield* P.wood(34, 5.5, ["garden", "shade", "date"], [5, 7.5], lawn);
  yield* P.row(side(8).filter(([, z]) => z < -60 || z > -60), 12, "garden", 5.5);
  yield* P.row([[14, 48], [15, 74], [15, 102]], 9, "date", 7);
  yield* P.row([[45, -80], [44, 5], [42, 44]], 8.5, "shade", 6);
  yield* P.row([[-20, 14], [8, 15.4]], 9, "date", 6.5);
  yield* P.row([[36, 250], [40, 262]], 8, "garden", 5);
  yield* P.wood(14, 5, ["garden", "date"], [4.5, 6], [[-28, 340], [-24, 305], [36, 338], [38, 262], [44, 262], [42, 346], [-22, 346]]);
}
