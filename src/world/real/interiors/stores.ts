/**
 * What's in a shop, by what it sells: and no two of a trade the same. Each has a taste of its own (homes.ts),
 * its floor, walls, ceiling and lamps out of its trade's, its sign's colour carried inside, and one of several
 * ways of setting out what it sells and where you're served.
 */
import { inside } from "../blocks/mesh";
import type { ShopType } from "../blocks/signs";
import { Layer, PIC } from "../blocks/textures";
import type { Face, Fit, Furnisher } from "./furnish";
import { Ceil, HUNG, type LampKind, type Who } from "./homes";
import * as I from "./items";
import type { Item } from "./items";
import { mat, Pat, type Mat } from "./mesher";
import * as X from "./pieces";

const T = (c: string, p: Pat = Pat.None, g = 0.4): Mat => mat(c, Layer.Plain, g, 0, p), S = (c: string): Mat => mat(c, Layer.Stucco), M = (c: string, g = 0.7): Mat => mat(c, Layer.Marble, g), B = (c: string): Mat => mat(c, Layer.Planks, 0.35), W = (c: string): Mat => mat(c, Layer.Wood, 0.3);
const BLACK = T("#17181b"), WHITE = T("#f2f3f4", Pat.None, 0.5), STEEL = T("#9ea3a7", Pat.None, 0.6), GOLD = T("#c9a24a", Pat.None, 0.85), PAPER = T("#f4f2ec", Pat.None, 0.1), PALE = S("#f1eee6"), DARK = S("#4a4643");

/** shops' ceilings past the white grid and the plaster: grids of another white, or black; plaster with a little colour in it; bare concrete; boards */
const GRID_W = { ...HUNG, c: mat("#e2dfd6").c }, GRID_C = { ...HUNG, c: mat("#e4eaea").c }, GRID_K = { ...HUNG, c: mat("#3b3e41").c }, CREAM = S("#ece3cf"), SKY = S("#dfe8ea"), SAGE = S("#dfe5d6"), BLUSH = S("#eeddd6"), BARE = mat("#b9b5ac", Layer.Concrete), SLAT = (c: string): Mat => ({ ...W(c), pat: Pat.Slats });

const TASTES: Record<ShopType, readonly Who[]> = {
  baqala: ["plain", "coast", "oldflat", "family", "student"], coop: ["modern", "plain", "coast"], pharmacy: ["modern", "coast", "green", "plain"], bakery: ["green", "oldflat", "heritage", "family", "bride"], laundry: ["coast", "family", "plain", "student"],
  barber: ["bachelor", "scholar", "modern", "oldflat", "coast"], phones: ["modern", "student", "bachelor", "coast"], electronics: ["modern", "bachelor", "student"], restaurant: ["heritage", "salon", "hotel", "coast", "oldflat", "green", "bachelor"], cafe: ["green", "hotel", "scholar", "coast", "bachelor", "modern", "student", "heritage"],
  clothes: ["bride", "modern", "hotel", "student", "coast", "salon"], perfume: ["salon", "hotel", "heritage", "bride", "scholar"], gold: ["salon", "hotel", "bride", "scholar"], tailor: ["scholar", "heritage", "plain", "oldflat"],
};
export const shopTaste = (t: ShopType): readonly Who[] => TASTES[t];

/** what a trade's floors, walls and lamps may be; a wall's lining: how high */
interface Looks { floor: Mat[]; wall: Mat[]; dado?: [Mat | "own", number][]; ceil: Mat[]; lamp: [LampKind, number, number][] }
const PANEL: [LampKind, number, number][] = [["panel", 2.8, 1.35], ["tube", 2.4, 1.2], ["panel", 2.4, 1.3], ["track", 2.4, 1.2]];
const LOOKS: Record<ShopType, Looks> = {
  baqala: { floor: [T("#c6bdac", Pat.Slab, 0.65), T("#c4bcae", Pat.Terrazzo, 0.55), mat("#cfc9ba", Layer.FloorTile, 0.45), T("#d3c9b0", Pat.Checker, 0.5), T("#b9b2a2", Pat.Hex, 0.4), T("#b7c2bf", Pat.Checker, 0.5), T("#d8cdb6", Pat.Encaustic, 0.45), T("#aaa69b", Pat.Mosaic, 0.4)], wall: ["#e4dfd2", "#e2d8c4", "#d8dcd8", "#d5e0d0", "#ecdcb4", "#cfe3d6", "#f0e2a8", "#d2e2ee", "#f1d9c4"].map(S), dado: [["own", 0.9], ["own", 0.3], [mat("#e4dccb", Layer.WallTile, 0.5), 1.5]], ceil: [HUNG, S("#efe9da"), GRID_W, CREAM, SKY], lamp: PANEL },
  coop: { floor: [T("#c8c1b2", Pat.Slab, 0.75), T("#d3d5d2", Pat.Slab, 0.75), T("#c9c2b0", Pat.Terrazzo, 0.7)], wall: ["#e4dfd2", "#e3e8e6", "#ece2c9"].map(S), dado: [["own", 0.35], ["own", 1.1]], ceil: [HUNG, DARK, GRID_C], lamp: [["panel", 3.6, 1.5], ["track", 3.2, 1.5]] },
  pharmacy: { floor: [T("#c3ccca", Pat.Slab, 0.75), T("#d5d8d4", Pat.Hex, 0.5), B("#cdb594"), T("#c9cfc4", Pat.Terrazzo, 0.6)], wall: ["#e6ece8", "#e9e6dc", "#dfe8ec", "#e4ecd9"].map(S), dado: [["own", 0.5], [T("#a9cbb8"), 1.1], [W("#c9a97e"), 1.0]], ceil: [HUNG, S("#eef2ee"), GRID_C, SAGE, SKY], lamp: [["panel", 2.6, 1.5], ["track", 2.2, 1.4], ["spots", 1.7, 1.0]] },
  bakery: { floor: [T("#d9c8a6", Pat.Checker, 0.45), T("#c98f68", Pat.Hex, 0.3), T("#cbb894", Pat.Encaustic, 0.45), B("#b98f62"), T("#e0d6c2", Pat.Mosaic, 0.4)], wall: ["#ecdfc4", "#e3c9a4", "#f0e8da", "#c9d0b8", "#e6cfc4", "#d9e0e0", "#d8b489"].map(S), dado: [[mat("#e9dcc0", Layer.WallTile, 0.5), 1.6], [T("#e6e0d2", Pat.Brick, 0.6), 1.5], ["own", 1.0], [T("#a9b8a0", Pat.Brick, 0.5), 1.6], [T("#d9b9a4", Pat.Star, 0.4), 1.3]], ceil: [S("#f3ead6"), HUNG, SLAT("#b98f5c"), CREAM, BLUSH, GRID_W], lamp: [["panel", 2.8, 1.2], ["cluster", 2.4, 1.1], ["globe", 2.4, 1.1], ["lantern", 2.4, 1.1]] },
  laundry: { floor: [mat("#d3dadc", Layer.FloorTile, 0.5), T("#c9d6da", Pat.Mosaic, 0.4), T("#d9d6cc", Pat.Checker, 0.5), T("#c4cbc4", Pat.Hex, 0.4), T("#cfd3cf", Pat.Terrazzo, 0.6), T("#bfc9cc", Pat.Slab, 0.7), T("#d8d0bc", Pat.Encaustic, 0.45)], wall: ["#e3ecf0", "#eee9dc", "#dbe6e0", "#e6e2ee", "#f0e6d6", "#d6e2ea", "#e9eadf"].map(S), dado: [["own", 1.1], [T("#dfeaee", Pat.Brick, 0.6), 1.8], [mat("#dfe5e4", Layer.WallTile, 0.6), 1.5], ["own", 0.4], [T("#bcd6dc", Pat.Mosaic, 0.5), 1.3], [T("#e9e2cf", Pat.Checker, 0.5), 1.2]], ceil: [HUNG, S("#eaf0f2"), GRID_C, SKY, SAGE, GRID_W], lamp: PANEL },
  barber: { floor: [T("#e6e2da", Pat.Checker, 0.65), B("#8f6a48"), T("#d3cbb8", Pat.Encaustic, 0.45), T("#c4bfb4", Pat.Hex, 0.4), T("#b9b2a4", Pat.Slab, 0.7), T("#cbbfa8", Pat.Herringbone, 0.35)], wall: [S("#e4ddd0"), S("#6f7f78"), T("#c9b48f", Pat.Stripe, 0.1), S("#d3c0a4"), T("#a8654a", Pat.Brick, 0.05), S("#8fa3ac")], dado: [["own", 1.0], [T("#e6e6e0", Pat.Brick, 0.6), 1.5], [{ ...W("#6d4a30"), pat: Pat.Wainscot }, 0.95], [T("#3f4a4f", Pat.Brick, 0.6), 1.3]], ceil: [S("#ece6da"), HUNG, S("#4a4643"), BARE, CREAM, SLAT("#6d4a30")], lamp: [["panel", 2.6, 1.2], ["globe", 2.2, 1.1], ["cluster", 2.2, 1.1], ["ring", 2.8, 1.3], ["track", 2.2, 1.1]] },
  phones: { floor: [T("#b9bdbf", Pat.Slab, 0.8), T("#4f5256", Pat.Slab, 0.7), B("#c9b090"), T("#cfd0ce", Pat.Terrazzo, 0.7), mat("#a5a3a0", Layer.Concrete, 0.5)], wall: ["#dfe0e0", "#3f454c", "#e6e0d2", "#c9d3dc", "#e9d9c4"].map(S), dado: [["own", 1.2], ["own", 0.5], [T("#2f343a"), 0.9]], ceil: [HUNG, S("#2f3338"), S("#e9ebec"), GRID_K, GRID_C], lamp: [["panel", 2.4, 1.5], ["track", 2.0, 1.3], ["ring", 2.6, 1.6], ["spots", 1.7, 1.0]] },
  electronics: { floor: [T("#b9bdbf", Pat.Slab, 0.8), T("#c9c2b2", Pat.Terrazzo, 0.65), T("#5a5f66", Pat.CarpetTile, 0), mat("#aeaba4", Layer.Concrete, 0.5)], wall: ["#e2e2de", "#56616c", "#ddd3bf", "#d0dade"].map(S), dado: [["own", 0.6], ["own", 1.3]], ceil: [HUNG, S("#33373d"), GRID_K, BARE, GRID_W], lamp: [["panel", 2.4, 1.5], ["track", 2.0, 1.3], ["tube", 2.2, 1.4]] },
  restaurant: { floor: [B("#8f6a45"), T("#a3764c", Pat.Herringbone, 0.4), T("#c9b08a", Pat.Star, 0.4), T("#cdc0a4", Pat.Encaustic, 0.45), T("#b9ad98", Pat.Terrazzo, 0.55), T("#a8785a", Pat.Hex, 0.3), M("#d9ccb4", 0.75)], wall: [S("#d9cbb4"), mat("#c0a184", Layer.Split), S("#7f9288"), S("#e6ddcc"), S("#b9654a"), T("#c9ab74", Pat.Damask, 0.1), S("#5f7f8f")], dado: [["own", 1.0], [T("#c9b48f", Pat.Star, 0.4), 1.3], [{ ...W("#7a5236"), pat: Pat.Wainscot }, 0.95], [T("#6f8f86", Pat.Mosaic, 0.5), 1.2]], ceil: [S("#ead9bc"), S("#4a3f38"), SLAT("#8a6242"), CREAM, SLAT("#b98f62"), BLUSH], lamp: [["disc", 2.3, 0.9], ["lantern", 2.4, 1.0], ["cluster", 2.3, 1.0], ["chandelier", 3.2, 1.3], ["globe", 2.4, 1.0]] },
  cafe: { floor: [B("#a8825a"), mat("#a9a59c", Layer.Concrete, 0.5), T("#8f6a48", Pat.Herringbone, 0.4), T("#d5cdbc", Pat.Terrazzo, 0.6), T("#d8cbb0", Pat.Encaustic, 0.45), T("#b9b2a4", Pat.Hex, 0.4), T("#e0dacb", Pat.Checker, 0.55)], wall: [S("#e6ddcc"), T("#b0684a", Pat.Brick, 0.05), S("#6f8074"), S("#cdb79a"), mat("#b5b1a8", Layer.Concrete, 0.15), T("#a9b48f", Pat.Leaf, 0.1), S("#d0a08a")], dado: [["own", 1.0], [T("#e9e4d8", Pat.Brick, 0.6), 1.4], [{ ...W("#a5805a"), pat: Pat.Slats }, 1.1]], ceil: [S("#e9e2d2"), S("#3f4644"), SLAT("#a5805a"), BARE, SAGE, SLAT("#d3bf9f")], lamp: [["bulb", 2.1, 0.85], ["globe", 2.4, 1.0], ["cluster", 2.3, 1.0], ["track", 2.0, 1.0], ["ring", 2.8, 1.3]] },
  clothes: { floor: [T("#b98f62", Pat.Herringbone, 0.4), T("#e0dcd4", Pat.Slab, 0.8), mat("#b0aca4", Layer.Concrete, 0.5), mat("#c4b6a8", Layer.Weave), B("#d3bf9f"), T("#e2d8c8", Pat.Cabochon, 0.7)], wall: [S("#efeae0"), S("#d9b8ae"), S("#cfd3cf"), T("#dccfc0", Pat.Stripe, 0.1), S("#8f9f97"), T("#e0c9bc", Pat.Leaf, 0.1)], dado: [["own", 0.4], [T("#efebe0", Pat.Wainscot, 0.25), 0.92]], ceil: [S("#f2efe9"), S("#3c3c3e"), HUNG, BLUSH, GRID_K, CREAM], lamp: [["spots", 1.8, 0.85], ["track", 1.9, 1.1], ["ring", 2.8, 1.5], ["cluster", 2.4, 1.1], ["chandelier", 3.4, 1.4]] },
  perfume: { floor: [T("#d0bf9f", Pat.Slab, 0.85), T("#4a4541", Pat.Slab, 0.85), M("#e2d3b8", 0.85), T("#c9ab7c", Pat.Star, 0.5), T("#e2d8c6", Pat.Cabochon, 0.8)], wall: [T("#c9b083", Pat.Damask, 0.15), S("#5f3a3f"), T("#8fa095", Pat.Damask, 0.12), { ...W("#8a6242"), pat: Pat.Slats }, T("#d9c0a8", Pat.Star, 0.15), S("#e4d5ba")], dado: [["own", 0.9], [{ ...W("#5a3a26"), pat: Pat.Wainscot }, 0.95]], ceil: [S("#efe2cc"), S("#3f3034"), CREAM, SLAT("#5a3a26"), BLUSH], lamp: [["chandelier", 3.6, 1.3], ["lantern", 2.6, 1.1], ["ring", 3.0, 1.4], ["spots", 1.8, 0.85]] },
  gold: { floor: [M("#e2d3b8", 0.85), mat("#8a3a3a", Layer.Weave), T("#4a4541", Pat.Slab, 0.85), T("#e2d8c6", Pat.Cabochon, 0.8), mat("#2f4a5a", Layer.Weave)], wall: [T("#d9c18f", Pat.Damask, 0.15), S("#7a2f38"), S("#efe3c9"), T("#8f9f94", Pat.Damask, 0.12), { ...W("#6d4a30"), pat: Pat.Slats }], dado: [[{ ...W("#5a3a26"), pat: Pat.Wainscot }, 0.95], ["own", 0.9]], ceil: [S("#f3e9d0"), S("#33302c"), CREAM, SLAT("#6d4a30")], lamp: [["chandelier", 3.0, 1.5], ["spots", 1.5, 0.95], ["ring", 2.6, 1.6]] },
  tailor: { floor: [B("#a8825a"), T("#c9c0ac", Pat.Terrazzo, 0.5), T("#a8794e", Pat.Herringbone, 0.35), T("#cbbfa4", Pat.Checker, 0.45), mat("#8a7f6d", Layer.Weave)], wall: [S("#e2d8c4"), S("#8fa39a"), T("#cdbfa0", Pat.Stripe, 0.1), S("#a9b8c4"), S("#d3b48f")], dado: [["own", 0.9], [{ ...W("#7a5236"), pat: Pat.Wainscot }, 0.95]], ceil: [S("#eae4d4"), HUNG, CREAM, GRID_W, SAGE], lamp: [["tube", 2.4, 1.3], ["disc", 2.6, 1.2], ["globe", 2.4, 1.2], ["fan", 3.0, 1.4]] },
};

/** sacks of rice and flour, their mouths rolled down */
const sacks = (k: number): Item => ({ w: 1.5, d: 0.6, h: 0.6, draw: m => { const c = [mat("#cdb88f", Layer.Weave), mat("#e6dfcd", Layer.Weave), mat("#b99a68", Layer.Weave)], g = ["#f1ead6", "#c9853a", "#8a5a2c", "#d9b84a", "#a84a2a"].map(q => mat(q, Layer.Weave)); for (let i = 0; i < 3; i++) { const x = -0.5 + i * 0.5; m.puff(x, 0, 0.3, 0.48, 0.5, 0.48, c[(i + k) % 3]!, 0.35); m.cyl(x, 0.44, 0.3, 0.18, 0.21, 0.07, 10, c[(i + k) % 3]!, false); m.cyl(x, 0.46, 0.3, 0.185, 0.185, 0.03, 10, g[(i * 2 + k) % 5]!); } } });
/** jars of spice, of sweets, of oud, up a wall of shelves; drawers under */
const jars = (w: number, k: number, wood: Mat): Item => ({ w, d: 0.42, h: 2.1, clear: 0.7, spots: [{ kind: "browse", x: 0, z: 0.95, yaw: Math.PI }], draw: m => { const g = ["#c9853a", "#8a2f1f", "#d9b84a", "#5f7a3a", "#6b4426", "#e6dcc0"].map(q => T(q, Pat.None, 0.5)); m.box(0, 0, 0.21, w, 0.75, 0.42, wood); m.box(0, 0.75, 0.02, w, 1.35, 0.04, wood); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.02), 0.75, 0.15, 0.04, 1.35, 0.28, wood); const n = Math.floor((w - 0.1) / (m.lite ? 0.24 : 0.16)); for (let i = 0; i < Math.floor(w / 0.3); i++) for (const y of [0.1, 0.4]) { const x = -w / 2 + 0.15 + i * (w / Math.floor(w / 0.3)); m.ball(x, y + 0.14, 0.43, 0.018, GOLD, 4); m.box(x, y, 0.422, w / Math.floor(w / 0.3) - 0.03, 0.27, 0.01, wood); } for (let j = 0; j < 4; j++) { const y = 0.77 + j * 0.33; m.box(0, y, 0.16, w - 0.05, 0.02, 0.26, wood, { under: true }); for (let i = 0; i < n; i++) { const x = -w / 2 + 0.05 + (i + 0.5) * (w - 0.1) / n, h = 0.15 + ((i + j) % 3) * 0.03; m.cyl(x, y + 0.02, 0.17, 0.055, 0.055, h, m.lite ? 6 : 8, g[(i * 5 + j * 2 + k) % 6]!, false); m.cyl(x, y + 0.02 + h, 0.17, 0.058, 0.058, 0.025, m.lite ? 6 : 8, i % 2 ? GOLD : BLACK); } } } });
/** covers and cables in their packets on a wall of hooks */
const packets = (w: number, k: number, c: Mat): Item => ({ w, d: 0.2, h: 2.15, clear: 0.6, spots: [{ kind: "browse", x: 0, z: 0.8, yaw: Math.PI }], draw: m => { const l = ["#e23b2e", "#2b6fd0", "#f3c51f", "#1f9f8f", "#8a3fd0", "#f2f2ee", "#26282b", "#e58aa0"].map(q => T(q, Pat.None, 0.5)); m.box(0, 0, 0.09, w, 0.5, 0.18, c); m.box(0, 0.5, 0.015, w, 1.65, 0.03, WHITE); m.box(0, 2.0, 0.05, w, 0.15, 0.08, c); const n = Math.floor((w - 0.1) / (m.lite ? 0.22 : 0.15)); for (let j = 0; j < 5; j++) for (let i = 0; i < n; i++) { const x = -w / 2 + 0.05 + (i + 0.5) * (w - 0.1) / n, y = 0.58 + j * 0.28; if ((i * 7 + j * 3 + k) % 11 === 0) continue; m.box(x, y, 0.08, 0.1, 0.2, 0.08, l[(i * 3 + j * 5 + k) % 8]!, { skip: "b" }); m.quad([x - 0.035, y + 0.07, 0.1215], [x + 0.035, y + 0.07, 0.1215], [x + 0.035, y + 0.17, 0.1215], [x - 0.035, y + 0.17, 0.1215], PAPER); } } });
/** somewhere to sit and eat: two benches facing, a table fixed between, a screen behind */
const stall = (P: I.Palette): Item => ({ w: 1.25, d: 1.75, h: 1.15, clear: 0.5, solid: [{ x: 0, z: 0.87, w: 1.2, d: 1.7, h: 0.75 }], spots: [{ kind: "table", x: 0.25, z: 0.36, yaw: 0 }, { kind: "table", x: 0.25, z: 1.4, yaw: Math.PI }], draw: m => { for (const [z, s] of [[0.28, 1], [1.47, -1]] as const) { m.box(0, 0.05, z, 1.2, 0.35, 0.44, P.wood); m.soft(0, 0.38, z, 1.18, 0.1, 0.46, P.cloth, 0.03); m.soft(0, 0.46, z - s * 0.2, 1.18, 0.62, 0.1, P.cloth, 0.04); m.box(0, 0, z - s * 0.265, 1.22, 1.12, 0.03, P.wood); } m.box(-0.02, 0.71, 0.87, 1.15, 0.04, 0.6, P.stone, { under: true }); m.box(-0.35, 0, 0.87, 0.08, 0.71, 0.3, BLACK, { skip: "t" }); m.box(-0.48, 0.75, 0.87, 0.1, 0.13, 0.14, P.wood); m.cyl(-0.3, 0.75, 0.8, 0.025, 0.03, 0.15, 7, P.pillow); } });
/** a long table to share, stools down both sides */
const shared = (P: I.Palette, w = 2.6): Item => { const n = Math.floor(w / 0.62), at = (k: number): number => (k - (n - 1) / 2) * 0.62; return { w, d: 1.7, h: 0.95, solid: [{ x: 0, z: 0.85, w, d: 0.72, h: 0.92 }, ...[0, 1].map(s => ({ x: 0, z: s ? 1.45 : 0.25, w: w - 0.2, d: 0.34, h: 0.7 }))], spots: Array.from({ length: n * 2 }, (_, k) => ({ kind: "table" as const, x: at(k >> 1), z: k % 2 ? 1.45 : 0.25, yaw: k % 2 ? Math.PI : 0 })), draw: m => { m.box(0, 0.88, 0.85, w, 0.06, 0.72, P.wood, { under: true }); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.2), 0, 0.85, 0.07, 0.88, 0.6, BLACK, { skip: "t" }); for (let k = 0; k < n; k++) for (const z of [0.25, 1.45]) I.stool(m, at(k), z, P); for (const x of [-w * 0.25, w * 0.25]) { m.cyl(x, 0.94, 0.85, 0.06, 0.08, 0.12, 9, P.pillow, false); X.leaves(m, x, 1.05, 0.85, 0.25, 6, 1); } } }; };
/** the grill: a steel counter under a hood, meat turning on its spit */
const grill = (P: I.Palette): Item => ({ w: 2.2, d: 1.6, h: 2.4, clear: 0.7, solid: [{ x: 0, z: 1.2, w: 2.2, d: 0.7, h: 1.05 }], spots: [{ kind: "till", x: 0.4, z: 0.5, yaw: 0 }, { kind: "counter", x: 0, z: 2.05, yaw: Math.PI }], lamp: [-0.6, 1.4, 1.2, 0.35], draw: m => { m.box(0, 0, 1.2, 2.2, 0.95, 0.66, P.accent ?? STEEL); m.box(0, 0.95, 1.2, 2.24, 0.05, 0.72, STEEL, { under: true }); m.box(0, 2.0, 1.15, 2.2, 0.4, 0.75, STEEL, { under: true }); for (const s of [-1, 1]) m.box(s * 1.06, 1.0, 0.86, 0.05, 1.0, 0.05, STEEL); m.cyl(-0.65, 1.02, 1.2, 0.13, 0.2, 0.55, 12, mat("#a0602f", Layer.Weave, 0.3)); m.cyl(-0.65, 1.0, 1.2, 0.22, 0.22, 0.03, 12, STEEL); m.bar([-0.65, 1.55, 1.2], [-0.65, 1.95, 1.2], 0.025, STEEL); m.box(-0.65, 1.0, 0.92, 0.4, 0.62, 0.05, mat("#ff8a2a", Layer.Plain, 0, 0.8)); m.box(0.2, 1.0, 1.2, 0.9, 0.05, 0.45, BLACK); for (let k = 0; k < 7; k++) m.bar([-0.14 + k * 0.11, 1.07, 1.02], [-0.14 + k * 0.11, 1.07, 1.4], 0.04, mat(k % 3 ? "#8a4a26" : "#b8322b", Layer.Weave, 0.2)); m.box(0.9, 1.0, 1.15, 0.28, 0.28, 0.24, WHITE); } });
/** a post with a turning stripe, a barber's */
const pole = (c: Mat): Item => ({ w: 0.35, d: 0.35, h: 1.9, draw: m => { m.cyl(0, 0, 0.17, 0.16, 0.14, 0.06, 12, STEEL); m.cyl(0, 0.06, 0.17, 0.03, 0.03, 0.85, 8, STEEL, false); for (let k = 0; k < 6; k++) m.cyl(0, 0.92 + k * 0.13, 0.17, 0.09, 0.09, 0.13, 10, [WHITE, c, WHITE, T("#2f5f9c")][k % 4]!, false); m.ball(0, 1.78, 0.17, 0.1, STEEL, 8); m.cyl(0, 0.88, 0.17, 0.1, 0.1, 0.04, 10, STEEL); } });
/** a supermarket's till: a belt, a cashier's seat */
function checkout(c: Mat, lamp: Mat): Item {
  return { w: 1.5, d: 2.4, h: 1.3, solid: [{ x: -0.2, z: 1.2, w: 0.6, d: 2.3, h: 0.95 }], spots: [{ kind: "till", x: 0.45, z: 1.2, yaw: -Math.PI / 2 }, { kind: "counter", x: -0.95, z: 1.2, yaw: Math.PI / 2 }], draw: m => { m.box(-0.2, 0, 1.2, 0.58, 0.86, 2.3, c); m.box(-0.2, 0.86, 1.55, 0.46, 0.03, 1.4, T("#1d1f22")); m.box(-0.2, 0.86, 0.45, 0.5, 0.05, 0.7, STEEL); m.bar([0.0, 0.86, 0.75], [0.0, 1.2, 0.75], 0.04, BLACK); m.at(0.02, 1.14, 0.75, Math.PI / 2, () => { m.box(0, 0, 0, 0.36, 0.27, 0.03, BLACK); I.picture(m, PIC.till, 0, 0.01, 0.017, 0.34, 0.25, 0.4); }); m.bar([-0.42, 0.86, 2.3], [-0.42, 2.2, 2.3], 0.03, BLACK); m.box(-0.42, 2.0, 2.3, 0.3, 0.3, 0.1, { ...lamp, glow: 0.7 } as Mat); I.officeChair(m, 0.45, 1.0, -Math.PI / 2); } };
}

/** rows of gondolas down the middle of a shop (`across`: the short way), a trolley's width between */
function aisles(f: Furnisher, l: readonly Layer[], r: () => number, most: number, h: number, across = false): void {
  const b = f.b, w = b.x1 - b.x0, d = b.z1 - b.z0, along = d >= w !== across, L = along ? d : w, W0 = along ? w : d, big = L > 15 && W0 > 15, gap = big ? 1.75 : 1.4, lines = Math.floor((W0 - 0.9 * 2 - gap) / (0.9 + gap)), len = Math.min(5.4, L - (big ? 9 : 4.0));
  if (lines < 1 || len < 1.2) return;
  const each = Math.max(1, Math.floor((L - (big ? 8 : 3.4)) / (len + 1.6))); let n = 0;
  for (let k = 0; k < lines && n < most; k++) for (let s = 0; s < each && n < most; s++) {
    const v = (k - (lines - 1) / 2) * (0.9 + gap), u = (s - (each - 1) / 2) * (len + 1.6) + (big ? (along ? -1.4 : 0) : 0), x = (b.x0 + b.x1) / 2 + (along ? v : u), z = (b.z0 + b.z1) / 2 + (along ? u : v), yaw = along ? Math.PI / 2 : 0;
    for (const q of [len, len * 0.7, 1.4]) if (f.put(I.gondola(l[Math.floor(r() * l.length)]!, l[Math.floor(r() * l.length)]!, q, r, h), x - Math.sin(yaw) * 0.45, z - Math.cos(yaw) * 0.45, yaw, 0.6)) { n++; break; }
  }
}

const hashOf = (q: number): number => { let h = Math.imul(q ^ (q >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; };
export function shop(F: Fit): void {
  const { f, out, p, room, r, r2, P, A, short, long, longYaw, lite, away, bare, facing, home } = F, type = room.shop?.type ?? "baqala", bay = room.shop?.bay ?? 0;
  // (which of its trade's looks: each part of it chosen apart, so that a floor doesn't bring its walls with it)
  const n = p.nth * 5 + bay * 3 + (room.shop?.seed ?? 0) % 7, L = LOOKS[type], of = <Q>(l: readonly Q[], m: number): Q => l[(m === 1 ? n : hashOf((room.shop?.seed ?? room.seed) * 31 + n + Math.round(m * 1000))) % l.length]!, own = P.accent ?? P.wood, way = (n + (room.shop?.seed ?? 0) % 5) % 3;
  out.floor = of(L.floor, 1); out.wall = of(L.wall, 2.7); out.ceil = of(L.ceil, 1.3); out.skirting = T("#9a958b", Pat.None, 0.2);
  { const d = L.dado && n % 4 !== 3 ? of(L.dado, 0.7) : null; out.dado = d ? { m: d[0] === "own" ? own : d[0], h: d[1] } : null; }
  const S0 = f.shape, door = f.grid.anchors[0] ?? f.mid, near = (q: Face, t: number): number => -Math.hypot(q.a[0] + q.ux * t - door[0], q.a[1] + q.uz * t - door[1]), at = (q: Face, t: number, o: number): [number, number] => [q.a[0] + q.ux * t + q.nx * o, q.a[1] + q.uz * t + q.nz * o];
  const faces = [...S0.faces].filter(q => q.kind !== "open" && q.kind !== "end").sort((a, b) => b.len - a.len), frame = of([T("#d5d8d9"), W("#a9845a"), T("#3a3d40"), WHITE, W("#6d4a30"), own, T("#e6dcc4"), T("#8b2f2a"), T("#2f5a48"), T("#2f4a78"), W("#d6bd92")], 1.9), k = room.seed % 97;
  const shelves = (l: readonly Layer[], h = 2.1, max = 2.4, c: Mat = frame) => { for (const q of faces) f.run(q, 0.46, 0.8, max, h, w => I.wallShelf(l[Math.floor(r() * l.length)]!, w, h, r, c)); };
  const back = (it: Item): { f: Face; t: number } | null => f.wall(it, (q, t) => facing(q) * 4 + away(q) * 0.6 + bare(q) * 0.3 - Math.abs(t - q.len / 2) * 0.4), side = (it: Item): { f: Face; t: number } | null => f.wall(it, (q, t) => near(q, t) * 0.5 - Math.abs(facing(q)) * 4 + bare(q) * 0.2) ?? back(it);
  // the wall you see as you come in, in the shop's own colour or its best stuff
  const seen = f.best(q => facing(q) * 4 + bare(q) * 0.3 - q.windows.length * 3), feature = (m: Mat): void => { if (seen) out.accent = { f: seen, m }; };
  let lamp = of(L.lamp, 1.6); const middle = (it: Item, u = 0, v = 0, gap = 0.3): boolean => { const c = Math.cos(longYaw), s = Math.sin(longYaw), x = f.mid[0] + u * c + v * s, z = f.mid[1] - u * s + v * c; return inside(x, z, S0.pts) && f.put(it, x - s * it.d / 2, z - c * it.d / 2, longYaw, gap); };
  switch (type) {
    case "baqala": {
      const goods = [Layer.Groceries, Layer.Cans, Layer.Groceries];
      if (way === 0) {
        // the till inside the door, cold drinks at the back, rows to walk down
        f.wall(I.till(P, Math.min(1.9, short * 0.4), frame), (q, t) => near(q, t) - (q.windows.length ? 3 : 0) + (q.nx * (door[0] - f.mid[0]) + q.nz * (door[1] - f.mid[1]) > 0.5 ? -4 : 0)); f.wall(I.freezer(1.5), (q, t) => near(q, t) * 0.7);
        if (seen) f.run(seen, 0.75, 1.4, 3.0, 2.1, w => I.coolers(w, r)); if (A > 24) f.wall(I.crates(r), near); shelves(goods); aisles(f, goods, r, lite ? 2 : 6, 1.5);
      } else if (way === 1) {
        // an old corner shop: you ask at the counter, it's all on the wall behind; sacks and crates on the floor
        out.ceil = PALE; back(I.counter({ ...P, wood: frame }, Math.min(2.8, short - 1.4), { glass: Layer.Groceries, stone: own })); if (seen) f.run(seen, 0.44, 0.8, 2.4, 2.1, w => I.wallShelf(Layer.Cans, w, 2.3, r, frame));
        f.wall(sacks(k), near); f.wall(I.crates(r, 1.6), (q, t) => near(q, t) * 0.5); f.wall(jars(1.6, k, P.wood), q => bare(q)); f.wall(I.coolers(1.5, r), (q, t) => near(q, t) * 0.6); f.wall(I.freezer(1.2), near); shelves(goods); if (A > 30) { middle(I.crates(r, 1.5), 0.2); middle(sacks(k + 1), -1.9); }
      } else {
        // bright and new: rows across, freezers down the middle, coolers along a side
        if (faces[0]) f.run(faces[0], 0.75, 1.5, 3.0, 2.1, w => I.coolers(w, r)); side(I.till({ ...P }, 1.7, own)); if (A > 26) { middle(I.freezer(1.7), 0, -0.42, 0.05); middle(I.freezer(1.7), 0, 0.42, 0); } aisles(f, goods, r, lite ? 2 : 6, 1.35, true); shelves(goods, 1.8); for (let i = 0; i < 2; i++) f.wall(I.crates(r, 1.5), near);
      }
      f.wall(I.baskets(), near); f.wall(I.waterPacks(r), near); f.wall(I.waterPacks(r), () => r()); f.hang(["picture", "calendar"], 2, k, [PIC.notice, PIC.calligraphy]);
      break;
    }
    case "coop": {
      // the tills in a row inside the doors, produce, long aisles, the cold wall at the back
      const front = f.best(q => (q.doors.length ? 20 : 0) + q.len), white = T("#e8eaea"), goods = [Layer.Groceries, Layer.Cans, Layer.Drinks, Layer.Groceries], stay = Math.atan2(-(front?.nx ?? 0), -(front?.nz ?? 1));
      if (front) { const c = Math.min(lite ? 3 : 8, Math.floor((front.len - 5) / 2.4)), dt = front.doors[0] ? (front.doors[0].t0 + front.doors[0].t1) / 2 : front.len / 2; for (let i = 0; i < c + 4; i++) { const t = 2 + i * 2.4; if (t > front.len - 1.5 || Math.abs(t - dt) < 1.7) continue; f.put(checkout(white, own), ...at(front, t, 4.0), stay + Math.PI); } }
      const cold = f.best(q => away(q) * 2 + q.len); if (cold) f.run(cold, 0.75, 1.5, 3.0, 2.1, w => I.coolers(w, r));
      // the greengrocer's corner, the baker's, the butcher's, along the sides; islands of fruit; freezers end to end; what's on offer in heaps
      f.wall(X.sweets(2.4, k), (q, t) => near(q, t) * 0.3 + r() * 2); f.wall(I.breadRack(r, 1.6), (q, t) => near(q, t) * 0.4 + r()); f.wall(I.oven(), q => away(q) + bare(q) * 0.2); for (let i = 0; i < 4; i++) f.wall(I.crates(r, 2.2), (q, t) => near(q, t) * 0.5 + r() * 2);
      if (front) for (let i = 0; i < (lite ? 6 : 26); i++) { const row = i % 2, t = 2.2 + (i >> 1) * 2.9, d = 8.0 + row * 2.6; if (t > front.len - 1.6) break; f.put([I.offer(r, i), I.crates(r, 1.8), I.freezer(1.7), I.crates(r, 1.8), I.waterPacks(r), I.offer(r, i + 1)][(i + k) % 6]!, ...at(front, t, d), stay, 0.45); }
      f.wall(I.baskets(), near); f.wall(I.baskets(), near); aisles(f, goods, r, lite ? 8 : 34, way ? 1.7 : 1.9, way === 1); shelves([Layer.Groceries, Layer.Cans], 2.1, 3.0);
      break;
    }
    case "pharmacy": {
      const c = way === 1 ? W("#c9a97e") : way === 2 ? own : WHITE; feature(way === 2 ? own : T("#8fc0a8", Pat.None, 0.2));
      back(I.counter({ ...P, wood: c }, Math.min(3.0, short - 1.6), { glass: Layer.Pharmacy, stone: c })); if (seen && way !== 1) f.run(seen, 0.44, 0.8, 2.2, 2.2, w => I.wallShelf(Layer.Pharmacy, w, 2.2, r, c)); if (way === 1) f.wall(X.goldCase({ ...P, wood: WHITE }, 1.4, 3), near); shelves([Layer.Pharmacy], way === 1 ? 1.6 : 2.2, 2.2, c);
      if (way === 0) aisles(f, [Layer.Pharmacy, Layer.Pharmacy], r, 2, 1.35); else if (way === 1) { middle(I.displayTable(r, Layer.Pharmacy, 1.4)); f.wall(I.waitingSeats(3, own), near); } else { middle(I.gondola(Layer.Pharmacy, Layer.Pharmacy, 1.4, r, 1.35), -1.2); middle(I.gondola(Layer.Pharmacy, Layer.Pharmacy, 1.4, r, 1.35), 1.2); }
      f.corner(X.broad(k, 1.2)); f.hang(["picture", "abstract"], 2, k, [PIC.notice]);
      break;
    }
    case "bakery": {
      feature(way === 1 ? T("#c98a86", Pat.Brick, 0.5) : of([T("#b5623f", Pat.Brick, 0.3), own, T("#8f6a48", Pat.Brick, 0.1)], 1));
      if (way === 0) { back(I.oven()); side(I.counter(P, Math.min(2.2, short * 0.5), { glass: Layer.Produce })); for (const q of faces) f.run(q, 0.52, 0.9, 1.6, 1.9, w => I.breadRack(r, w)); }
      else if (way === 1) { back(I.counter({ ...P, wood: own }, Math.min(2.4, short - 1.4), { glass: Layer.Produce })); let c = 0; for (const q of faces) if (c < 3) c += f.run(q, 0.74, 1.2, 2.2, 1.3, w => X.sweets(w, k)); f.wall(I.breadRack(r, 1.2), () => r()); middle(I.cafeTable(P, 2, r)); f.corner(X.broad(k, 1.2)); }
      else { side(I.counter(P, Math.min(2.4, short * 0.5), { glass: Layer.Produce, machine: true })); back(I.oven()); for (const q of faces.slice(0, 2)) f.run(q, 0.52, 0.9, 1.4, 1.9, w => I.breadRack(r, w)); f.wall(X.sweets(1.4, k), near); for (const u of [-1.1, 1.1]) middle(I.cafeTable(P, 2, r), u); }
      f.wall(sacks(k), q => away(q)); f.hang(["picture", "shelf", "plates", "sun"], 2, k, [PIC.menu, PIC.palms, PIC.menu, PIC.stars]);
      break;
    }
    case "laundry": {
      feature(own);
      if (way === 0) { side(I.counter(P, Math.min(2.4, short - 1.6), { stone: own })); back(I.washers(Math.max(2, Math.min(5, Math.floor(short / 1.1))))); for (const q of faces.slice(0, 3)) f.run(q, 0.6, 1.4, 2.6, 2.3, w => I.hangingClothes(r, w)); for (let i = 0; i < 2; i++) f.wall(I.ironing(P), () => r()); }
      else if (way === 1) { for (const q of faces.slice(0, 2)) f.run(q, 0.8, 1.44, 4.32, 1.8, w => I.washers(Math.floor(w / 0.72))); side(I.counter(P, 1.6, { stone: own })) || back(I.counter(P, 1.4, { stone: own })); middle(I.bench(P, 1.8), 0, 0, 0.2); middle({ ...I.table(P, 1.2, 0.7, 2, P.stone) }, -2); f.wall(I.ironing(P), () => r()); f.wall(I.waitingSeats(3, own), near); }
      else { back(I.counter({ ...P, wood: own }, Math.min(3, short - 1.2), {})); if (seen) f.run(seen, 0.6, 1.2, 3, 2.3, w => I.hangingClothes(r, w)); for (const q of faces) f.run(q, 0.6, 1.2, 2.0, 2.3, w => (r() < 0.6 ? I.hangingClothes(r, w) : I.wallShelf(Layer.Clothes, w, 2.0, r, frame))); middle(I.ironing(P), 0, 0.5); f.wall(I.washers(2), () => r()); }
      f.hang(["picture", "calendar"], 1, k, [PIC.notice]);
      break;
    }
    case "barber": {
      const q0 = way === 2 && seen ? seen : f.best(e => bare(e)); feature(of([home.accent, own, T("#5a6f74", Pat.Brick, 0.5)], 1)); let c = 0;
      if (q0) c += f.run(q0, 1.95, 1.3, 1.3 + (k % 2) * 0.25, 2.05, () => I.barberChair(P)); if (way === 1) { const q1 = f.best(e => (e === q0 ? -99 : 0) + bare(e)); if (q1) c += f.run(q1, 1.95, 1.3, 1.5, 2.05, () => I.barberChair(P)); }
      // (no barber's without a chair: where the wall it was meant for is all window or too short, along another, the longest first; in the smallest, one by itself before anything else is put)
      if (!c) for (const e of [...faces].sort((a, b) => b.len - a.len)) if (!c && e !== q0) c += f.run(e, 1.95, 1.3, 1.5, 2.05, () => I.barberChair(P));
      if (!c && f.wall(I.barberChair(P), e => bare(e) + e.len * 0.1)) c++;
      f.wall(I.till(P, 1.2, own), near) || f.wall(I.till(P, 0.9, own), near);
      for (const e of faces) if (e !== q0) f.run(e, 0.94, 1.6, 2.4, 0.8, w => (way === 2 ? I.waitingSeats(Math.max(2, Math.floor(w / 0.56)), P.cloth) : I.sofa(P, Math.max(1, Math.floor((w - 0.5) / 0.72)), r))); f.corner(pole(own)); f.corner(way ? X.broad(k, 1.3) : I.plant(r)); if (way === 0) f.wall(I.cabinet(P, 1.2, 1.1), () => r());
      f.hang(["stripes", "picture", "mirror", "calendar", "abstract"], 3, k, [PIC.tower, PIC.calligraphy, PIC.sea, PIC.tv, PIC.falcon, PIC.dhow, PIC.peaks]);
      break;
    }
    case "phones": {
      const c = way === 1 ? BLACK : WHITE; feature(own); if (way === 1 && out.wall.c[0] < 90) out.dado = null;
      if (way === 0) { back(I.counter({ ...P, wood: c }, Math.min(2.6, short - 1.6), { glass: Layer.Gadgets, stone: own })); shelves([Layer.Gadgets], 2.1, 2.0, c); for (const u of A > 40 ? [-3.2, -1.1, 1.1, 3.2] : [-1.05, 1.05]) middle(I.displayTable(r, Layer.Gadgets), u); }
      else if (way === 1) { side(I.counter({ ...P, wood: own }, Math.min(2.6, short - 1), { glass: Layer.Gadgets })); for (const q of faces) f.run(q, 0.22, 0.9, 1.8, 2.1, w => packets(w, k, own)); f.wall(I.till(P, 1.2, c), away); middle(I.displayTable(r, Layer.Gadgets, 1.8)); }
      else { back(I.reception({ ...P, wood: own }, Math.min(2.4, short - 1.4))); for (const q of faces.slice(0, 2)) f.run(q, 0.44, 1.7, 2.1, 1.7, w => I.tv({ ...P, tv: 1, wood: c }, w)); for (const u of [-1.5, 0.6]) for (const v of short > 5 ? [-1.1, 1.1] : [0]) middle(I.displayTable(r, Layer.Gadgets, 1.5), u, v); f.wall(packets(1.6, k, c), near); f.wall(I.waitingSeats(2, P.cloth), near); }
      f.corner(X.broad(k, 1.2)); f.hang(["stripes", "abstract", "picture"], 2, k, [PIC.notice, PIC.tower, PIC.peaks, PIC.dhow]);
      break;
    }
    case "electronics": {
      feature(own); (way === 1 ? side : back)(I.counter({ ...P, wood: WHITE }, Math.min(2.6, short - 1.6), { glass: Layer.Gadgets, stone: way === 2 ? own : undefined }));
      const white = (i: number): Item => [I.fridge(true), I.washer(), I.fridge(false), I.washer()][i % 4]!;
      if (way === 0) { for (const q of faces) f.run(q, 0.44, 1.6, 2.1, 1.6, w => I.tv({ ...P, tv: k % 2 }, w)); for (let i = 0; i < 3; i++) f.wall(white(i + k), () => r()); for (const u of [-1.05, 1.05]) middle(I.displayTable(r, Layer.Gadgets), u); }
      else if (way === 1) { for (const [j, q] of faces.entries()) for (let i = 0; i < 12; i++) { const it = white(j ? 1 : (i >> 1) * 2); if (!f.on(it, q, 0.5 + i * (it.w + 0.06), 0.02) && i * 0.8 > q.len) break; } if (A > 22) for (const u of [-1.4, 0, 1.4]) middle(I.washer(), u, 0, 0.05); f.wall(I.tv({ ...P, tv: 1 }, 1.9), q => facing(q) * 3); }
      else { shelves([Layer.Gadgets], 2.1, 2.0, frame); for (const u of A > 34 ? [-2.2, 0, 2.2] : [-1.1, 1.1]) middle(I.displayTable(r, Layer.Gadgets, 1.6), u); f.wall(I.tv({ ...P, tv: 3 }, 2.2), q => bare(q)); f.wall(packets(1.6, k, own), near); }
      if (!f.placed.some(q => q.item.spots?.some(e => e.kind === "browse"))) f.wall(I.displayTable(r, Layer.Gadgets), () => r()); f.hang(["picture", "stripes"], 1, k, [PIC.notice, PIC.tv]);
      break;
    }
    case "restaurant": case "cafe": {
      const cafe = type === "cafe", kind = (k + n) % 4, hearthy = home.who === "heritage" && kind !== 1;
      // where you're served: a counter across the back; one at the side; a grill behind it; with the menu over it
      const it = !cafe && kind === 2 ? grill(P) : cafe && kind === 3 ? X.juiceBar(P, Math.min(3, short - 1.4)) : I.counter(kind === 1 ? { ...P, wood: own } : P, Math.min(cafe ? 3.2 : 3.6, short - 1.4), { glass: Layer.Produce, machine: cafe, stools: cafe && kind !== 1 ? 3 : 0 }), b = (kind === 1 && short > 5 ? side(it) : null) ?? back(it);
      const wide = b ? Math.min(1.14, b.t - 0.03, b.f.len - b.t - 0.03) : 0; feature(of([home.accent, own, home.paper, { ...P.wood, pat: Pat.Slats }], 1));
      if (b && it.h < 1.7 && !b.f.windows.some(w => w.t0 < b.t + wide && w.t1 > b.t - wide)) { f.high.push({ ...b, w: wide * 2, y0: 1.7, y1: 2.75 }); f.extras.push(m => m.at(...((): [number, number, number, number] => { const q = at(b.f, b.t, 0.02); return [q[0], 0, q[1], Math.atan2(b.f.nx, b.f.nz)]; })(), () => { for (const s of [-1, 1]) { m.box(s * wide * 0.52, 1.75, 0.02, wide * 0.92, 0.95, 0.04, kind % 2 ? P.wood : BLACK, { under: true }); I.picture(m, PIC.menu, s * wide * 0.52, 1.78, 0.044, wide * 0.88, 0.9, 0.35); } })); }
      if (hearthy) { for (const q of faces) if (q !== b?.f) f.run(q, 0.84, 1.6, 3.2, 0.6, w => I.jalsa(P, w, k % 2 > 0)); for (const u of long > 7 ? [-2.4, 0, 2.4] : [-1, 1]) if (middle(I.coffeeTable(P, 1.0, 0.6), u)) { const c = Math.cos(longYaw), s = Math.sin(longYaw); f.rug(f.mid[0] + u * c, f.mid[1] - u * s, 1.9, 1.5, longYaw, home.rug); } }
      else if (kind === 0) for (const q of faces) { if (q !== b?.f) f.run(q, 1.8, 1.25, 1.25, 1.1, () => stall(P)); }
      else if (kind === 1 && cafe) { f.group(f.mid[0], f.mid[1], longYaw, false, home.rug, home.round); for (const q of faces) if (q !== b?.f) f.run(q, 0.94, 2.0, 2.9, 0.8, w => I.sofa(P, Math.max(2, Math.floor((w - 0.5) / 0.72)), r)); }
      else for (const q of faces) if (q !== b?.f) f.run(q, 0.94, 2.0, 2.9, 0.8, w => (r() < (cafe ? 0.35 : 0.2) ? I.sofa(P, Math.max(2, Math.floor((w - 0.5) / 0.72)), r) : { ...I.table(P, 0.7, 0.62, 2, P.wood), w: 1.0 }));
      if (kind === 2 && cafe) middle(shared(P, Math.min(3.1, long - 3)));
      const w = f.b.x1 - f.b.x0, d = f.b.z1 - f.b.z0, step = kind === 3 ? 2.4 : 2.0, nx = Math.max(1, Math.floor((w - 0.8) / step)), nz = Math.max(1, Math.floor((d - 0.8) / step)); let c = 0;
      if (!hearthy) for (let j = 0; j < nz; j++) for (let i = 0; i < nx && c < (lite ? 5 : 10); i++) { const q = kind === 3 && !cafe ? X.roundTable(P, 4) : cafe || r() < 0.4 ? I.cafeTable(P, 2 + Math.floor(r() * 3), r) : I.table(P, 1.0, 0.75, 4); if (f.put(q, f.b.x0 + (i + 0.5) * w / nx, f.b.z0 + (j + 0.5) * d / nz - q.d / 2, 0)) c++; }
      f.corner(X.broad(k, 1.5)); f.corner(I.plant(r, 1.2)); if (home.plants > 1) f.wall(X.plantStand(P), q => q.windows.length * 2 + r()); if (home.books > 1) f.wall(I.bookcase(P, 1.2), q => bare(q)); f.hang([...home.hang, "picture"], 4, k, [PIC.dallah, PIC.desert, PIC.sea, PIC.tower, PIC.dhow, PIC.palms, PIC.falcon, PIC.door, PIC.stars]); if (home.best === Ceil.Beams) { out.ceil = PALE; f.light(...lamp, true); f.beams(P.wood); f.cooled(A > 50 ? 2 : 1); return; }
      break;
    }
    case "clothes": {
      feature(of([own, home.paper, home.accent], 1)); if (way === 1) back(I.reception({ ...P }, Math.min(2.0, short - 1.4))); else back(I.till(P, 1.5, way ? own : P.wood));
      for (const q of S0.faces) for (const w of q.windows) if (w.y0 < 0.5) for (const t of [w.t0 + 0.5, w.t1 - 0.5]) f.on(I.mannequin(r), { ...q, windows: [] }, t, 0.05);
      f.corner(X.tallMirror(P)); if (way === 1) { for (const [i, q] of faces.entries()) i % 2 ? f.run(q, 0.72, 1.2, 1.6, 1.6, w => I.clothesRail(r, w)) : f.run(q, 0.52, 1.0, 2.2, 2.2, w => X.thobes(w, k)); f.group(f.mid[0], f.mid[1], longYaw, false, home.rug, home.round) || middle(I.pouffe(P)); } else for (const q of faces) f.run(q, 0.52, 1.0, 2.2, 2.2, w => (way === 2 && r() < 0.5 ? I.wallShelf(Layer.Clothes, w, 2.1, r, frame) : I.clothesWall(r, w)));
      const c = A > 34 ? 4 : 2; if (way !== 1) for (let i = 0; i < c; i++) middle(i % 2 === way % 2 ? I.displayTable(r, Layer.Weave, 1.3) : I.clothesRail(r, 1.4), (i - (c - 1) / 2) * 1.9); if (way === 2) middle(I.mannequin(r), 0, 1.2, 0.2); f.wall(I.armchair(P), near); f.hang(["mirror", "abstract", "stripes", "sun"], 2, k, [PIC.sea, PIC.palms, PIC.peaks, PIC.dhow, PIC.door]); if (k % 2) out.cove = true;
      break;
    }
    case "perfume": {
      const dark = { ...P, wood: of([W("#3a2418"), WHITE, W("#8a6242"), own], 1) }; feature(of([own, { ...W("#5a3a26"), pat: Pat.Slats }, T("#c9a24a", Pat.Mosaic, 0.6)], 2)); out.border = k % 2 ? { m: M("#3a2418", 0.85), in: 0.6 } : undefined; out.cove = k % 3 > 0;
      back(I.counter(dark, Math.min(2.4, short - 1.5), { glass: Layer.Pharmacy }));
      if (way === 0) { for (const q of faces) f.run(q, 0.52, 0.9, 1.5, 2.0, w => X0(w)); f.wall(I.sofa(P, 2, r), () => r()); middle(I.displayTable(r, Layer.Weave, 1.2)); }
      else if (way === 1) { for (const [i, q] of faces.entries()) f.run(q, 0.52, 0.9, 1.6, 2.0, w => (i % 2 ? jars(w, k, dark.wood) : X0(w))); middle(X.goldCase(dark, 1.5, k)); f.wall(I.armchair(P, true), near); }
      else { f.group(f.mid[0], f.mid[1], longYaw, true, home.rug) || middle(I.coffeeTable(P)); for (const q of faces.slice(0, 2)) f.run(q, 0.52, 0.9, 1.5, 2.0, w => X0(w)); f.wall(X.chest(P), () => r()); f.wall(jars(1.4, k, dark.wood), q => bare(q)); }
      f.corner(X.broad(k, 1.3)); f.hang(["mirror", "picture", "star", "plates"], 2, k, [PIC.calligraphy, PIC.dallah, PIC.stars, PIC.door]);
      break;
    }
    case "gold": {
      // cases of it down both sides, necklaces up the wall behind, a chair to sit at while they weigh it
      const c = { ...P, wood: of([W("#5a3a26"), WHITE, W("#8a5a34"), BLACK], 1) }; out.border = k % 2 ? { m: M("#3a2418", 0.85), in: 0.5 } : undefined; out.cove = k % 2 === 0; feature(T("#d9b863", Pat.Damask, 0.3));
      back(I.counter(c, Math.min(2.4, short - 1.4), { glass: Layer.Gadgets, stone: c.wood })); if (seen) f.run(seen, 0.36, 0.9, 2.0, 2.2, w => X.goldWall(c, w, k));
      if (way === 2 && short > 3.6) { for (const q of faces) f.run(q, 0.36, 0.9, 1.9, 2.2, w => X.goldWall(c, w, k)); for (const u of long > 6 ? [-1.3, 1.3] : [0]) middle(X.goldCase(c, 1.6, k), u); } else for (const [i, q] of faces.entries()) f.run(q, 0.64, 1.0, 1.8, 1.2, w => (i > 1 && way === 1 ? { ...X.goldWall(c, w, k) } : X.goldCase(c, w, k)));
      for (let i = 0; i < 2; i++) f.wall(I.armchair(P, k % 2 > 0), near); f.corner(I.plant(r, 1.3)); if (long > 5) f.rug(f.mid[0], f.mid[1], 2.0, 1.3, longYaw, home.rug); f.hang(["mirror", "picture"], 2, k, [PIC.calligraphy, PIC.dallah, PIC.falcon, PIC.stars]);
      break;
    }
    case "tailor": {
      // bolts of cloth to the ceiling, the table they're cut on, the machines at the back, what's finished on its rail
      feature(home.accent); if (way === 1) { side(I.till(P, 1.4, own)); middle(X.cutting(P), 0, 0.2); } else { back(I.counter({ ...P, wood: way ? own : P.wood }, Math.min(2.2, short - 1.4), { stone: way ? own : P.wood })); middle(X.cutting(P), long > 7 ? 1 : 0, 0.2); }
      if (seen) f.run(seen, 0.52, 1.0, 2.2, 2.1, w => (way === 1 ? X.thobes(w, k) : X.bolts(w, k))); for (let i = 0; i < (A > 26 ? 4 : 2); i++) f.wall(X.sewing(P, i + k), (q, t) => (way === 2 ? near(q, t) * 0.4 : away(q)) + r2());
      let c = 0; for (const q of faces) f.run(q, 0.56, 1.0, 1.9, 2.1, w => ((c++ + way) % 2 ? X.thobes(w, k + c) : X.bolts(w, k + c))); f.corner(X.tallMirror(P)); f.wall(I.sofa(P, 2, r), near); f.wall(I.ironing(P), () => r()); for (const q of S0.faces) for (const w of q.windows) if (w.y0 < 0.5) f.on(I.mannequin(r), { ...q, windows: [] }, w.t0 + 0.5, 0.05); f.hang(["calendar", "picture", "stripes"], 2, k, [PIC.notice, PIC.tower, PIC.door, PIC.calligraphy]);
      break;
    }
  }
  // (wherever it went, there's somebody to pay)
  if (type !== "coop" && !f.placed.some(q => q.item.spots?.some(e => e.kind === "till" || e.kind === "counter"))) for (const w of [1.4, 1.1, 0.9]) if (f.wall(I.till(P, w, own), near)) break;
  if (out.cove && lamp[0] === "panel") lamp = ["disc", 2.6, 1.2];
  f.light(...lamp, true);
  if (type !== "coop") f.cooled(A > 50 ? 2 : 1);
  function X0(w: number): Item { return I.perfumeCase({ ...P, dark: of([W("#3a2418"), WHITE, W("#8a6242"), BLACK], 1) }, w); }
}
