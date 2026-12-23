/**
 * The south's landmarks on their real plans: Fahaheel's waterfront, Al Kout (this file), with its fish
 * market, its marina and the mall across the road; Seif Palace (siteSeif.ts); Al Ahmadi and its oil and
 * gas exhibition (siteAhmadi.ts). What each is modelled on is written up in docs/places.md.
 *
 * Al Kout: two long wings of ochre render and yellow stone either side of a fountain court. The gallery
 * of low arches along the north wing, the great arch over the water between the upper pool and the big
 * one, eight-sided lantern towers with dark red lattices and roofs, the round stone tower standing in the
 * harbour, the ring and the S of dancing jets; on the south wing's sea end the fish market.
 *
 * The frame ("N"): x along the north wing towards the sea (a little north of east), z towards the south;
 * the south wing turns 7½° off it (`south`).
 */
import { rng, type Kit } from "../kit/Kit";
import * as H from "../kit/lib/heritage";
import * as props from "../kit/lib/props";
import { inRing, ringFill, sawtooth, vault } from "../kit/lib/malls";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { hang, lamp, palm, sector, upQuad } from "./siteBuildersExtra";
import { AHMADI_BUILDERS } from "./siteAhmadi";
import { KOUT_GROUNDS_BUILDERS } from "./siteKoutGrounds";
import { SEIF_BUILDERS } from "./siteSeif";
import { FISH_FRONT, FISH_QUAY, KOUT_JETS, KOUT_LANDING, KOUT_MALL, KOUT_POOL, MARINA, NORTH_QUAY, SOUTH_WING_YAW } from "./sitesSouth";
import {
  along, archWall, band, box4, cafe, chained, coping, deck, eachEdge, jet, joints, mass, ngon, onWall, onWallSteps, ringWall, slab, steps, TAU, turf, turned, urn, type ArchRow, type V3,
} from "./southParts";
import { craft } from "../kit/lib/boats";

type Builder = (k: Kit, c: SiteCtx) => void | Generator<void, void, unknown>;

const OCHRE = "#d2a872", PANEL = "#dfc293", TRIM = "#cda05a", FOOT = "#b88f5a", MAROON = "#6e2a2c", TILE = "#2c6a6e", TILE2 = "#e8e2cf",
  PAVE = "#c9bda6", PAVE2 = "#b3a68e", COPE = "#a8a294", POOL = "#45b5c2", WEIR = "#3fb6bd", ROOF = "#c2b394", SHOP = "#4a4238", POT = "#5fb3b1", DARK = "#1f2124";
/** what the shop fronts along the galleries say (no real names) */
const SHOPS: [string, string][] = [["مقهى البحر", "Sea Café"], ["بوظة", "Ice Cream"], ["مشاوي", "Grill House"], ["قهوة", "Coffee"], ["عطور", "Perfumes"], ["حلويات", "Sweets"], ["مطعم", "Restaurant"], ["هدايا", "Gifts"], ["كتب", "Books"], ["شاي وكرك", "Tea & Karak"], ["ألعاب", "Toys"], ["مخبز", "Bakery"]];

// ---- Al Kout's walls ---------------------------------------------------------------------------------------------

/**
 * A stretch of Al Kout's wall `L` long looking +z, from y0 to `h`: low segmental arches between buttressed
 * piers, yellow stone round each arch, a tile band over the plinth, a carved strip under the parapet.
 * `open`: a gallery you walk through; else the arches are shop windows, doors or blind.
 */
function koutWall(k: Kit, L: number, y0: number, h: number, seed: number, o: WallStyle = {}): void { for (const _ of koutWallSteps(k, L, y0, h, seed, o)); }
interface WallStyle { open?: number; upper?: boolean; lit?: number; blind?: number; bay?: number; rise?: number }
/** the same, a few bays at a time (for the long ones) */
function* koutWallSteps(k: Kit, L: number, y0: number, h: number, seed: number, o: WallStyle = {}): Generator<void, void, unknown> {
  const r = rng(seed), n = Math.max(1, Math.round(L / (o.bay ?? 5.7))), bw = L / n, w = Math.min(3.9, bw - 1.75), spring = o.rise ?? 2.75;
  const row: ArchRow = { n, w, spring, kind: "segment", deep: o.open ?? 0.45, open: !!o.open, back: SHOP, night: o.lit ?? 0.5, gloss: 0.6, trim: 0.5, trimCol: TRIM, out: 0.1, seg: 5, glow: 0.13, bars: o.open ? undefined : "#5b2a26", grain: "stone" };
  const mid = o.upper ? 5.6 : h;
  const shut = Array.from({ length: n }, () => r() < (o.blind ?? 0));
  archWall(k, 0, L, y0, mid, OCHRE, { ...row, only: o.blind ? i => !shut[i] : undefined });
  yield;
  if (o.upper) {
    // (the floor over: small round-headed windows in pairs)
    const m = Math.max(1, n * 2);
    archWall(k, 0, L, mid, h, PANEL, { n: m, w: 0.95, sill: 1.0, spring: 2.5, kind: "round", deep: 0.35, back: "#3a4650", night: 0.35, seg: 4, trim: 0.18, trimCol: TRIM, out: 0.05, glow: 0.08, grain: "stone" });
    k.lod(1);
    k.box(L / 2, mid - 0.12, 0.08, L, 0.3, 0.2, TRIM);
    yield;
  }
  k.lod(1);
  for (let i = 0; i <= n; i++) {
    const x = Math.min(L - 0.5, Math.max(0.5, i * bw)), pw = 1.0;
    // the buttress: a wider foot, the tile band, the pier up to the parapet
    slab(k, x, y0, 0, pw + 0.34, 1.35, 0.37, FOOT);
    slab(k, x, y0 + 1.35, 0, pw + 0.24, 0.34, 0.33, TILE);
    slab(k, x, y0 + 1.69, 0, pw + 0.18, 0.07, 0.3, TILE2);
    slab(k, x, y0 + 1.76, 0, pw, h - y0 - 2.3, 0.22, OCHRE);
    k.lod(2);
    // (a black lantern on its bracket on every other pier)
    if (i % 2 === 1) {
      slab(k, x, y0 + 3.0, 0.2, 0.1, 0.1, 0.36, DARK);
      slab(k, x, y0 + 2.5, 0.35, 0.22, 0.44, 0.22, "#ffdf9f", { night: 1 });
      slab(k, x, y0 + 2.94, 0.3, 0.3, 0.07, 0.32, DARK);
    }
    k.quad([x - 0.14, h - 0.9, 0.235], [x, h - 1.04, 0.235], [x + 0.14, h - 0.9, 0.235], [x, h - 0.76, 0.235], TILE);
    k.lod(1);
    if (i % 12 === 11) yield;
  }
  for (let i = 0; i < n; i++) {
    if (i % 8 === 7) yield;
    const m = (i + 0.5) * bw;
    // the carved strip under the parapet, scroll by scroll nearer to
    k.quad([m - bw / 2 + 0.7, h - 1.35, 0.1], [m + bw / 2 - 0.7, h - 1.35, 0.1], [m + bw / 2 - 0.7, h - 1.05, 0.14], [m - bw / 2 + 0.7, h - 1.05, 0.14], TRIM);
    k.lod(2);
    for (let j = 0; j < 6; j++) { const x = m + (j - 2.5) * (bw - 1.9) / 6; k.quad([x - 0.2, h - 1.42, 0.12], [x + 0.06, h - 1.52, 0.15], [x + 0.2, h - 1.38, 0.15], [x, h - 1.34, 0.12], "#b98a48"); }
    if (o.open) {
      // the red steel tie across the springing, and the iron lantern hung in the arch
      slab(k, m, y0 + spring - 0.05, -0.42, w, 0.16, 0.14, MAROON);
      if (i % 2 === 0) { k.box(m, y0 + spring + 0.1, -o.open / 2, 0.42, 0.34, 0.42, DARK); k.box(m, y0 + spring + 0.03, -o.open / 2, 0.34, 0.07, 0.34, "#ffe0a4", { night: 1 }); }
    }
    // the little stone diamonds round the arch
    for (let j = 0; j < 5; j++) { const t = (j - 2) / 2.6, x = m + t * w / 2, y = y0 + spring + w * 0.2 * (1 - t * t) + 0.24; k.quad([x - 0.1, y, 0.115], [x, y - 0.1, 0.115], [x + 0.1, y, 0.115], [x, y + 0.1, 0.115], FOOT); }
    k.lod(1);
  }
  k.lod(0);
  coping(k, L, h, "#e2c899", 0.28, 0.2, 0.6, { grain: "stone" });
}

/** an eight-sided lantern tower from y to y + h: stone below, dark red lattices between its upper piers, a broad red roof on posts or a cone */
function octTower(k: Kit, x: number, z: number, y: number, r: number, h: number, o: { roof: "wide" | "cone" | "none"; open?: boolean; lo?: number } = { roof: "cone" }): void {
  const ring = ngon(x, z, r, 8, Math.PI / 8), top = y + h, belt = top - 2.8;
  k.lod(0);
  ringWall(k, ring, o.lo ?? y, belt, OCHRE, { grain: "ashlar" });
  eachEdge(k, ring, 0, L => {
    // the crown: a lattice in each side between corner piers
    k.lod(0);
    k.quad([0, belt, 0], [L, belt, 0], [L, belt + 0.5, 0], [0, belt + 0.5, 0], OCHRE);
    k.quad([L * 0.18, belt + 0.5, -0.25], [L * 0.82, belt + 0.5, -0.25], [L * 0.82, top, -0.25], [L * 0.18, top, -0.25], "#8a4038", { both: true, night: 0.55 });
    k.box(L * 0.09, belt + 0.5, -0.3, L * 0.19, top - belt - 0.2, 0.6, OCHRE);
    k.box(L * 0.91, belt + 0.5, -0.3, L * 0.19, top - belt - 0.2, 0.6, OCHRE);
    k.lod(2);
    for (let i = 1; i < 6; i++) { const t = L * (0.18 + 0.64 * i / 6); k.quad([t - 0.04, belt + 0.5, -0.16], [t + 0.04, belt + 0.5, -0.16], [t + 0.04, top, -0.16], [t - 0.04, top, -0.16], MAROON); }
    for (let i = 1; i < 5; i++) { const y = belt + 0.5 + (top - belt - 0.5) * i / 5; k.quad([L * 0.18, y, -0.15], [L * 0.82, y, -0.15], [L * 0.82, y + 0.08, -0.15], [L * 0.18, y + 0.08, -0.15], MAROON); }
    k.lod(1);
    k.box(L / 2, belt - 0.2, 0.08, L, 0.22, 0.2, TRIM);
  });
  k.lod(0);
  if (o.roof === "wide") {
    // (its broad roof stands on posts over the crown, a glazed cone at the middle)
    turned(k, x, top + 1.9, z, [[r + 1.8, 0], [r + 1.8, 0.35], [r * 0.42, 1.3]], 8, MAROON, undefined, Math.PI / 8);
    turned(k, x, top + 1.9, z, [[r * 0.4, 0.05], [r + 1.8, 0]], 8, "#7f3a37", undefined, Math.PI / 8);
    turned(k, x, top + 3.2, z, [[r * 0.42, 0], [0.12, r * 0.3]], 8, "#8d4a40", { night: 0.3 }, Math.PI / 8);
    k.lod(1);
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU, p = [x + Math.sin(a) * (r - 0.3), z + Math.cos(a) * (r - 0.3)] as const; k.beam(p[0], top - 0.3, p[1], p[0], top + 2.0, p[1], 0.22, MAROON); k.beam(p[0], top + 0.6, p[1], x + Math.sin(a) * (r + 1.4), top + 1.95, z + Math.cos(a) * (r + 1.4), 0.12, MAROON); }
  } else if (o.roof === "cone") {
    turned(k, x, top + 0.1, z, [[r * 0.98, 0], [0.1, r * 0.9]], 8, MAROON, { night: 0.12 }, Math.PI / 8);
    k.lod(1);
    k.beam(x, top + r * 0.85, z, x, top + r * 0.9 + 1.1, z, 0.12, "#c9a24a");
  }
  k.lod(0);
  k.solid(x, z, r * 1.7, r * 1.7, o.lo ?? y, top);
}

/** a dark red eight-sided glazed kiosk, 3.4 m across: drinks and sweets */
function kiosk(k: Kit, c: SiteCtx, x: number, z: number, y: number, turn: number, text: [string, string]): void {
  k.place(x, y, z, turn, () => {
    const ring = ngon(0, 0, 1.7, 8, Math.PI / 8);
    k.lod(0);
    ringWall(k, ring, 0, 0.95, MAROON);
    ringWall(k, ring, 0.95, 2.35, "#ffe9c2", { night: 0.85, gloss: 0.6 });
    ringWall(k, ring, 2.35, 2.7, MAROON);
    turned(k, 0, 2.7, 0, [[2.3, 0], [2.3, 0.14], [0.9, 0.8], [0.9, 1.1], [0.05, 1.9]], 8, "#7c3432", undefined, Math.PI / 8);
    k.lod(1);
    for (const [px, pz] of ring) k.box(px * 0.98, 0.95, pz * 0.98, 0.14, 1.5, 0.14, MAROON);
    k.sign(0, 2.28, 1.72, 1.9, 0.5, { ar: text[0], en: text[1], style: "shop", bg: "#4a1f20", fg: "#f3dfb0" }, { night: 0.9 });
    k.solid(0, 0, 3.1, 3.1, 0, 2.8);
    hang(k, c.life, "queue", 0, 2.6, Math.PI, 4);
    k.lod(0);
  });
}

/** a timber pergola from (0,0) `w` along x and `d` along z, on ochre posts, `h` high */
function pergola(k: Kit, w: number, d: number, h: number, col = MAROON): void {
  const nx = Math.max(1, Math.round(w / 4.5));
  k.lod(0);
  for (let i = 0; i <= nx; i++) for (const z of [0, d]) { const x = w * i / nx; k.box(x, 0, z, 0.5, h, 0.5, OCHRE); k.solid(x, z, 0.5, 0.5, 0, h); }
  for (const z of [0, d]) k.box(w / 2, h, z, w + 1, 0.28, 0.22, col);
  k.lod(1);
  for (let i = 0; i <= nx * 5; i++) k.box(w * i / (nx * 5), h + 0.28, d / 2, 0.12, 0.2, d + 1.4, col);
  k.lod(0);
}

// ---- the waterfront: its two wings, the court between them, the round tower ----------------------------------------

/** the shop fronts at the back of a gallery `L` long looking +z: glass, a board over it, sweets and coffee by lamplight */
function shopfronts(k: Kit, c: SiteCtx, L: number, y: number, h: number, seed: number): void {
  const n = Math.max(1, Math.round(L / 7.6)), bw = L / n, r = rng(seed);
  archWall(k, 0, L, y, h, "#d5b987", { n, w: bw - 1.5, spring: 2.9, kind: "flat", deep: 0.3, back: "#8f7a5a", night: 1, gloss: 0.7 });
  for (let i = 0; i < n; i++) {
    const m = (i + 0.5) * bw, s = SHOPS[Math.floor(r() * SHOPS.length)]!;
    k.lod(1);
    k.sign(m, y + 3.05, 0.08, Math.min(4.6, bw - 2), 0.72, { ar: s[0], en: s[1], style: "shop", bg: ["#3b2a20", "#173f42", "#5a2226", "#24303a"][i % 4]!, fg: "#f4e6c6" }, { night: 0.85 });
    slab(k, m, y, -0.28, bw - 1.5, 0.5, 0.14, "#4a3527");
    k.quad([m - bw / 2 + 0.9, y + 2.5, -0.27], [m + bw / 2 - 0.9, y + 2.5, -0.27], [m + bw / 2 - 0.9, y + 2.72, -0.27], [m - bw / 2 + 0.9, y + 2.72, -0.27], "#ffe9bf", { always: 0.55 });
    k.lod(2);
    for (let j = 1; j < 4; j++) slab(k, m + (j - 2) * (bw - 1.5) / 4, y, -0.28, 0.08, 2.9, 0.1, "#3a2a20");
    // (what's in the window)
    for (let j = 0; j < 4; j++) { const x = m + (j - 1.5) * (bw - 1.5) / 4, hh = 0.5 + r() * 1.1; k.quad([x - 0.35, y + 0.55, -0.265], [x + 0.35, y + 0.55, -0.265], [x + 0.35, y + 0.55 + hh, -0.265], [x - 0.35, y + 0.55 + hh, -0.265], ["#b5452f", "#d9c08a", "#3f6f73", "#e9e2d0", "#7a4a63"][Math.floor(r() * 5)]!, { night: 0.7 }); }
    if (i % 2 === 0) hang(k, c.life, "browse", m + 1.2, 1.3, Math.PI, 3, 1.2, y);
  }
  k.lod(0);
}

/** a paved floor: stone slabs, with darker bands across them */
function paved(k: Kit, r: readonly P2[], y: number, lo: number, gap = 6): void { deck(k, r, y, lo, PAVE, COPE, "slab"); joints(k, r, y, gap, "#a99c82", 0.3); }

function* kout(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const life = c.life, S = c.sea, D1 = S + 2.75, D2 = S + 3.3, W1 = S + 2.2, W2 = S + 3.12, LO = S - 2.2, gr = (u: number, v: number) => c.ground(u, v);

  // ---- the court's floors: the upper court (by the road) and the fountain court, a few steps down from it ----
  paved(k, [[-84, -57], [-84, -46], [-70, -34], [-33, -28], [-30, -46], [-30, -57]], D2, LO);
  paved(k, [[-84, -46], [-84, 3.7], [-75, -7], [-70, -34]], D2, LO);
  paved(k, [[-84, 3.7], [-30, 10.8], [-36, -6], [-75, -7]], D2, LO);
  paved(k, [[-30, -57], [-33, -28], [-33.4, -25], [-26, -25], [-26, -57]], D2, LO);
  paved(k, [[-35, -13], [-36, -6], [-30, 10.8], [-26, 11.3], [-26, -13]], D2, LO);
  yield;
  paved(k, [[-26, -57], [-26, -34], [-11.7, -34], [-10.5, -38.6], [88.7, -27.7], [96, -37.6], [143, -37.6], [143, -57]], D1, LO);
  paved(k, [[-26, -6], [-26, 11.3], [88, 26.3], [81.6, 13.3], [-20, -2.8], [-19.2, -6]], D1, LO);
  paved(k, [[96, -37.6], [88.7, -27.7], [81.6, 13.3], [88, 26.3]], D1, LO);
  // two broad steps down to the terrace over the little harbour (above the ground there, which stands up to
  // 2.3 m over the sea), and from its edge, out past the bank, a flight down to the landing stage
  const T0: P2 = [97.6, 28.5], T1: P2 = [108.3, -37.6], TY = S + KOUT_LANDING, LS = S + 1.2;
  onWall(k, [88, 26.3], [96, -37.6], 0, L => k.place(L / 2, 0, 0, 0, () => steps(k, L, D1, TY, 2, 0.85, "#c4b89f", "#a99e88")));
  paved(k, [[88.84, 26.4], [97.6, 28.5], [108.3, -37.6], [96.84, -37.6]], TY, LO, 5);
  deck(k, [T0, [103.6, 28.5], [113.6, -37.6], T1], LS, LO, "#b9ad95", COPE, "slab");
  onWall(k, T0, T1, 0, L => {
    k.place(L / 2, 0, 0, 0, () => steps(k, L, TY, LS, 7, 0.4, "#c4b89f", "#a99e88"));
    // (its two ends, shut; a rail down each and two between)
    for (const x of [0.02, L * 0.34, L * 0.67, L - 0.02]) { k.lod(1); k.beam(x, TY + 0.95, 0, x, LS + 0.95, 2.4, 0.07, "#5c4a3a"); for (const [z, y] of [[0.1, TY], [1.2, LS + 0.5], [2.35, LS]] as const) k.box(x, y - 0.1, z, 0.06, 1.05, 0.06, "#5c4a3a"); k.lod(0); }
  });
  for (let i = 0; i < 7; i++) { const t = (i + 0.5) / 7, x = 103.6 + 10 * t - 0.45, z = 28.5 - 66.1 * t; k.lod(1); k.cyl(x, LS, z, 0.17, 0.5, DARK, { seg: 8, gloss: 0.4 }); k.cyl(x, LS + 0.5, z, 0.25, 0.1, DARK, { seg: 8, gloss: 0.4 }); k.solid(x, z, 0.36, 0.36, LS, LS + 0.6); k.lod(0); }
  // the steps between the two courts, and up from the roadside
  for (const [z, w] of [[-40.2, 11.4], [2.6, 16.2], [-51.6, 9.4]] as const) k.place(-26, 0, z, Math.PI / 2, () => steps(k, w, D2, D1, 4, 0.42, "#d6ccb8", "#b3a68e"));
  turf(k, c, [[-91.6, -58.6], [-91.6, 2.4], [-83, 3.6], [-83, -58.6]], PAVE2, 0.06, 7, "pave");
  // (its edge against the street's own pavement: a kerb of pale stone, a band of darker pavers inside it)
  for (let i = 0; i < 8; i++) { const z = -58.6 + (i + 0.5) * 7.625, y = gr(-91.75, z); k.lod(0); k.box(-91.75, y - 0.25, z, 0.3, 0.37, 7.64, "#d9d3c4", { grain: "stone" }); }
  turf(k, c, [[-91.2, -58.4], [-91.2, 2.4], [-90.5, 2.4], [-90.5, -58.4]], "#8f8676", 0.075, 7, "pave");
  k.place(-84, 0, -21, -Math.PI / 2, () => steps(k, 49, D2, gr(-88, -21) + 0.06, 7, 0.45, "#d6ccb8", "#b3a68e"));
  yield;

  // ---- the water: the upper pool, its channel under the great arch, the weir, and the big pool with its jets
  k.lod(0);
  const upper: P2[] = [[-70, -34], [-75, -7], [-36, -6], [-33, -28]], fore: P2[] = [[-26, -34], [-26, -6], [-19.2, -6], [-11.7, -34]];
  for (const r of [upper, [[-33.4, -25], [-35, -13], [-26, -13], [-26, -25]] as P2[], fore]) ringFill(k, r, W2, POOL, { gloss: 0.9, night: 0.24 });
  ringFill(k, KOUT_POOL, W1, "#3aa9b8", { gloss: 0.9, night: 0.26 });
  // (the basins' floors, for whoever wades in)
  mass(k, fore, LO, W2 - 0.45, "#2f8f9c", 3); mass(k, upper, LO, W2 - 0.45, "#2f8f9c", 4); mass(k, KOUT_POOL, LO, W1 - 0.4, "#1f7f90", 4);
  k.solid(-30.4, -19, 8.8, 12, LO, W2 - 0.45);
  // their sides, blue tiles over the water
  const inside = (r: readonly P2[], y0: number, y1: number, col: string, only?: (i: number) => boolean) => eachEdge(k, r.slice().reverse(), 0, L => k.quad([0, y0, 0.02], [L, y0, 0.02], [L, y1, 0.02], [0, y1, 0.02], col), only);
  inside(KOUT_POOL, W1 - 0.4, D1, "#1d7f86"); inside(upper, W2 - 0.4, D2, "#1d7f86");
  // the weir: the upper water over its turquoise lip into the big pool
  onWall(k, [-19.2, -6], [-11.7, -34], 0, L => {
    k.quad([0, W1 - 0.3, 0.22], [L, W1 - 0.3, 0.22], [L, W2, 0], [0, W2, 0], WEIR, { gloss: 0.8, night: 0.35 });
    k.lod(1);
    k.quad([0, W1 + 0.03, 0.9], [L, W1 + 0.03, 0.9], [L, W1 + 0.05, 0.2], [0, W1 + 0.05, 0.2], "#dff1f2", { night: 0.3 });
    k.lod(0);
  });
  for (const z of [-34, -6]) { k.box(z < -20 ? -18.85 : -22.6, D1 - 0.4, z + (z < -20 ? -0.2 : 0.2), z < -20 ? 14.3 : 6.8, W2 + 0.55 - D1, 0.4, COPE); k.solid(z < -20 ? -18.85 : -22.6, z + (z < -20 ? -0.2 : 0.2), z < -20 ? 14.3 : 6.8, 0.4, D1, W2 + 0.15); }
  // the coping round the big pool: grey stone, black bollards on their chains
  const rim: [P2, P2][] = [[[-9.5, -39.2], [89.3, -28.4]], [[89.4, -28.4], [82.3, 13.9]], [[82.0, 14.0], [-19.6, -2.1]]];
  for (const [a, b] of rim) { band(k, a, b, 1.3, D1 + 0.02, "#dcd5c6"); chained(k, a, b, D1, 5.2); }
  yield;
  for (const [x, z, h, phase] of KOUT_JETS) jet(k, x, W1, z, h, phase, 1);
  for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; jet(k, -53 + Math.sin(a) * 5.5, W2, -18.5 + Math.cos(a) * 5.5, 1.9, i / 14, 0.35); }
  c.life.floods.push(k.toWorld(50, W1 + 0.6, -13).toArray() as V3);
  yield;

  // ---- the north wing: its long two-storeyed block, the gallery of arches in front of it ------------------------
  const NB = box4(-63, -103.5, 143, -57), NT = D1 + 10.4, GT = D1 + 7.4;
  mass(k, NB, LO, NT - 0.5, ROOF, 12);
  yield* onWallSteps(k, NB[0]!, NB[1]!, 0, L => koutWallSteps(k, L, D1, NT, 11, { upper: true, blind: 0.4 }));
  onWall(k, NB[3]!, NB[0]!, 0, L => ringWallFoot(k, L, D1, LO)); onWall(k, NB[2]!, NB[3]!, 0, L => ringWallFoot(k, L, D1, LO));
  yield* onWallSteps(k, NB[3]!, NB[0]!, 0, L => koutWallSteps(k, L, D1, NT, 12, { upper: true, blind: 0.35, lit: 0.6 }));
  yield;
  yield* onWallSteps(k, NB[2]!, NB[3]!, 0, L => koutWallSteps(k, L, D1, NT, 13, { upper: true, lit: 0.6 }));
  // (over the gallery's roof its upper wall shows, with small arched windows)
  onWall(k, NB[1]!, NB[2]!, 0, L => {
    archWall(k, 0, L, GT, NT, PANEL, { n: 40, w: 0.9, sill: 0.7, spring: 1.6, kind: "round", deep: 0.3, back: "#3a4650", night: 0.4, seg: 4 });
    coping(k, L, NT, "#e2c899", 0.28, 0.2, 0.6);
  });
  yield;
  // the gallery: from the roadside to the round tower
  for (const [x0, x1, y, s] of [[-84, -26, D2, 21], [-26, 44, D1, 22], [44, 112, D1, 23]] as const) {
    yield* onWallSteps(k, [x0, -46], [x1, -46], 0, L => koutWallSteps(k, L, y, GT, s, { open: 0.9 }));
    yield;
    onWall(k, [x0, -56.9], [x1, -56.9], 0, L => shopfronts(k, c, L, y, GT - 0.4, s + 10));
    yield;
    k.lod(0);
    upQuad(k, [x0, GT - 0.1, -57], [x1, GT - 0.1, -57], [x1, GT - 0.1, -46.3], [x0, GT - 0.1, -46.3], ROOF);
    k.quad([x0, GT - 0.4, -57], [x1, GT - 0.4, -57], [x1, GT - 0.4, -46.9], [x0, GT - 0.4, -46.9], "#bfa071", { night: 0.12 });
    k.lod(2);
    for (let i = 1; i < (x1 - x0) / 5.7; i++) { const x = x0 + i * 5.7; k.quad([x - 0.16, GT - 0.75, -46.9], [x - 0.16, GT - 0.75, -57], [x + 0.16, GT - 0.75, -57], [x + 0.16, GT - 0.75, -46.9], MAROON); for (const s of [-0.16, 0.16]) k.quad([x + s, GT - 0.75, -57], [x + s, GT - 0.75, -46.9], [x + s, GT - 0.4, -46.9], [x + s, GT - 0.4, -57], MAROON, { both: true }); }
    k.lod(0);
    k.solid((x0 + x1) / 2, -51.6, x1 - x0, 11, GT - 0.4, GT);
    k.solid((x0 + x1) / 2, -57.2, x1 - x0, 0.6, y, GT);
    for (let x = x0 + 8; x < x1 - 4; x += 17) k.lampLight(life.lamps, x, y + 3.6, -51);
    yield;
  }
  onWall(k, [112, -57], [112, -46], 0, L => k.quad([L, D1, 0], [0, D1, 0], [0, GT, 0], [L, GT, 0], OCHRE, { both: true }));
  onWall(k, [-84, -57], [-84, -46], 0, L => koutWall(k, L, D2, GT, 24, { open: 0.9, bay: 6 }));
  // past it, the timber pergola over the terrace at the sea end
  k.place(113.5, D1, -55.5, 0, () => pergola(k, 27, 6.5, 3.6));
  onWall(k, [112, -56.9], [143, -56.9], 0, L => koutWall(k, L, D1, GT, 25, { lit: 0.7 }));
  // the lantern towers: two broad-roofed ones up on the block, slim ones where the gallery turns
  octTower(k, 95, -87, NT - 0.5, 9.5, 6.4, { roof: "wide" }); octTower(k, -12.5, -80, NT - 0.5, 9.5, 6.4, { roof: "wide" });
  yield;
  octTower(k, -17, -51.5, D1, 5.2, 14.5, { roof: "none", lo: GT - 0.3 }); octTower(k, 89, -53, D1, 5.2, 14.5, { roof: "cone", lo: GT - 0.3 });
  octTower(k, -14, -100.5, D1, 4.8, 14, { roof: "cone", lo: LO });
  for (const [x, z] of [[-80.6, -53], [-68, -53]] as const) crownTower(k, x, z, GT - 0.3, 5.2, 4.8);
  yield;
  // its roof: the long white sawtooth of skylights, glazed vaults
  sawtooth(k, [4, -80], [77, -80], 12, NT - 0.5, 6, 2.4, "#ece8dc");
  for (const [x, w] of [[-45, 22], [120, 26]] as const) vault(k, [x - w / 2, -80], [x + w / 2, -80], 8, NT - 0.4, 2.2, { rib: 4, seg: 6, glow: 0.3 });
  k.lod(1);
  for (let i = 0; i < 12; i++) { const x = -55 + i * 16.5; if (Math.abs(x - 95) > 12 && Math.abs(x + 12.5) > 12) k.box(x, NT - 0.5, -96, 3.4, 1.7, 2.2, "#b9b6ab"); }
  yield;

  // ---- the great arch over the water, between the pools ----------------------------------------------------------
  onWall(k, [-26, 11.3], [-26, -46], 0, L => {
    const m = 30.3, a = m - 10, b = m + 10, HT = D1 + 13.2, side = D1 + 8;
    k.place(0, 0, 0, 0, () => {
      archWall(k, 0, a, D2 - 0.6, side, OCHRE, { n: 3, w: 4.2, spring: 3.4, kind: "segment", deep: 3.2, open: true, trim: 0.55, trimCol: TRIM, out: 0.1, glow: 0.16 });
      archWall(k, b, L, D2 - 0.6, side, OCHRE, { n: 3, w: 3.7, spring: 3.4, kind: "segment", deep: 3.2, open: true, trim: 0.55, trimCol: TRIM, out: 0.1, glow: 0.16 });
      archWall(k, a, b, W2 - 0.4, HT, OCHRE, { n: 1, w: 11.6, spring: 4.6, kind: "round", deep: 3.2, open: true, trim: 1.1, trimCol: TRIM, out: 0.15, seg: 14, glow: 0.2 });
      k.lod(0);
      for (const [p, q, h] of [[0, a, side], [a, b, HT], [b, L, side]] as const) {
        upQuad(k, [p, h, 0], [q, h, 0], [q, h, -3.2], [p, h, -3.2], ROOF);
        for (const [z, s] of [[0.12, 1], [-3.32, -1]] as const) k.box((p + q) / 2, h, z - s * 0.2, q - p + 0.4, 0.4, 0.7, "#e2c899");
      }
      for (const x of [a, b]) { k.quad([x, side, 0], [x, side, -3.2], [x, HT, -3.2], [x, HT, 0], OCHRE, { both: true }); }
      k.lod(1);
      // the red tie beams, the lantern hung in the arch, the raised panel round it
      for (const z of [-0.5, -2.7]) k.box(m, W2 + 4.6, z, 11.6, 0.24, 0.2, MAROON);
      k.beam(m, W2 + 9.6, -1.6, m, W2 + 7.2, -1.6, 0.06, DARK); k.cyl(m, W2 + 6.2, -1.6, 0.55, 1.0, "#ffd894", { seg: 8, night: 1 });
      for (const [z, s] of [[0, 1], [-3.2, -1]] as const) { k.box(m, HT - 1.2, z + s * 0.08, 17.6, 0.4, 0.16, TRIM); for (const x of [m - 8.6, m + 8.6]) k.box(x, W2 + 1.6, z + s * 0.08, 0.4, HT - W2 - 2.8, 0.16, TRIM); }
      k.lampLight(life.lamps, m, W2 + 6.4, -1.6);
    });
  });
  yield;
  octTower(k, -27.5, -8.8, D2, 3.6, 12.2, { roof: "none", lo: W2 - 0.4 }); octTower(k, -27.5, -29.4, D2, 3.6, 12.2, { roof: "none", lo: W2 - 0.4 });
  yield;

  // ---- the round stone tower at the harbour's mouth ------------------------------------------------------------------
  roundTower(k, c, 143.5, -32.5, D1, LO);
  paved(k, [[143, -57], [143, -37.6], [128, -37.6], [138, -30.4], [156, -30.4], [156, -57]], D1, LO);
  chained(k, [155.5, -56.4], [155.5, -31], D1, 5); chained(k, [155, -30.9], [151.4, -30.9], D1, 4);
  yield;
  // ---- the north quay's walk: lamps, benches, palms, railings at the water ----------------------------------------------
  // (level with the terrace round the building, over the ground there, its wall out past the bank's edge)
  for (const r of NORTH_QUAY) paved(k, r, D1, LO, 5);
  k.place(-10, 0, -105.8, -Math.PI / 2, () => steps(k, 4.4, D1, gr(-12.5, -105.8) + 0.05, 5, 0.38, "#c9c1b0", "#a89f8c"));
  turf(k, c, [[-34, -107.8], [-34, -103.7], [-11.4, -103.7], [-11.4, -108]], PAVE2, 0.05, 6, "pave");
  const quay = (x: number, back: number): number => -108.8 - (x - 5) / 146.6 * 7 + back;
  for (const [i, x] of [14, 31, 48, 65, 82, 99, 116, 133].entries()) {
    lamp(k, life, x, quay(x, 1.3), 4.6, D1);
    k.place(x + 8.5, D1, quay(x + 8.5, 2.1), Math.PI, () => props.bench(k)); hang(k, life, "sit", x + 8.5, quay(x + 8.5, 2.1), Math.PI, 2, 1, D1);
    // (palms in square tubs of stone along the building's side)
    if (i > 1) { const px = x + 3, pz = -105.1; k.lod(0); k.box(px, D1, pz, 1.7, 0.5, 1.7, "#cfc3aa", { grain: "ashlar" }); k.solid(px, pz, 1.7, 1.7, D1, D1 + 0.5); palm(k, px, pz, 6.6 + (i % 3) * 0.8, 900 + i, D1 + 0.45); }
  }
  yield;
  hang(k, life, "stroll", 70, -107.4, 0, 6, 4, D1); hang(k, life, "stroll", 20, -107, 0, 4, 1.6, D1); hang(k, life, "stroll", 147.6, -85, 0, 5, 3, D1);
  chained(k, [9.4, quay(9.4, 0.45)], [150.9, -115.3], D1, 5.5); chained(k, [151.15, -114.6], [151.15, -58], D1, 5.5);
  yield;

  // ---- what makes the court: palms, urns, cafés under their parasols, kiosks, tea ------------------------------------
  yield* courtLife(k, c, D1, D2);
}

/** the wall under a floor, down into the ground or the water */
function ringWallFoot(k: Kit, L: number, y: number, lo: number, x0 = 0): void { k.lod(0); k.quad([x0, lo, 0.015], [L, lo, 0.015], [L, y, 0.015], [x0, y, 0.015], FOOT, { grain: "ashlar" }); }

/** a square tower with a crown: its corners stand up as steps, open between */
function crownTower(k: Kit, x: number, z: number, y: number, w: number, h: number): void {
  k.lod(0);
  const r = box4(x - w / 2, z - w / 2, x + w / 2, z + w / 2);
  ringWall(k, r, y, y + h * 0.55, OCHRE);
  ringFill(k, r, y + h * 0.55, ROOF);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box(x + sx * w * 0.38, y + h * 0.55, z + sz * w * 0.38, w * 0.24, h * 0.45, w * 0.24, OCHRE);
    k.lod(1);
    k.box(x + sx * w * 0.16, y + h * 0.55, z + sz * w * 0.44, w * 0.2, h * 0.24, w * 0.12, OCHRE); k.box(x + sx * w * 0.44, y + h * 0.55, z + sz * w * 0.16, w * 0.12, h * 0.24, w * 0.2, OCHRE);
    k.lod(0);
  }
  k.lod(1);
  eachEdge(k, r, 0, L => { k.box(L / 2, y + h * 0.42, 0.08, L + 0.2, 0.22, 0.16, TRIM); });
  k.lod(0);
}

/** the round tower standing at the harbour's mouth: four floors of arches, a red steel gallery round the top under a pointed roof */
function roundTower(k: Kit, c: SiteCtx, x: number, z: number, y: number, lo: number): void {
  const R = 6.6, N = 12, ring = ngon(x, z, R, N, Math.PI / N), FL = 3.5;
  k.lod(0);
  turned(k, x, lo, z, [[R + 1.3, 0], [R + 1.1, y - lo + 0.05], [R, y - lo + 0.06]], N, "#b6aa92", undefined, Math.PI / N);
  for (let f = 0; f < 3; f++) {
    const y0 = y + f * FL;
    eachEdge(k, ring, y0, L => {
      archWall(k, 0, L, 0, FL, OCHRE, { n: 1, w: 2.1, sill: f ? 0.9 : 0, spring: 2.1, kind: f === 1 ? "flat" : "segment", deep: 0.6, open: true, soft: true, seg: 4, trim: 0.25, trimCol: TRIM });
      k.lod(1);
      k.box(L / 2, FL - 0.28, 0.08, L + 0.1, 0.3, 0.2, TRIM);
      if (!f) k.box(L / 2, 1.35, 0.06, L, 0.3, 0.12, TILE);
      k.lod(0);
    });
    ringFill(k, ngon(x, z, R - 0.55, N, Math.PI / N), y0 + 0.02, "#c9bfa8");
    ringFill(k, ngon(x, z, R - 0.55, N, Math.PI / N), y0 + FL - 0.32, "#a98a5a", { down: true, night: 0.2 });
  }
  // the core with its stair, lit
  turned(k, x, y, z, [[2.1, 0], [2.1, FL * 3]], 8, "#d9bf8a", { night: 0.35 });
  const top = y + FL * 3;
  turned(k, x, top - 0.45, z, [[R, 0], [R + 2.0, 0.42], [R + 2.0, 0.6]], 16, MAROON);
  ringFill(k, ngon(x, z, R + 2.0, 16), top + 0.15, "#8d7a62");
  // (the drum of the top floor, its roof on red posts)
  turned(k, x, top + 0.15, z, [[3.1, 0], [3.1, 3.1]], 8, OCHRE, { night: 0.15 }, Math.PI / 8);
  turned(k, x, top + 3.1, z, [[R + 2.2, 0], [R + 2.2, 0.22], [R - 1.6, 0.7]], 16, MAROON);
  turned(k, x, top + 3.0, z, [[0.5, 0.3], [R + 2.2, 0.1]], 16, "#83413c");
  turned(k, x, top + 3.8, z, [[R - 1.6, 0], [0.12, 5.0]], 12, "#7f3331", { night: 0.35 });
  k.lod(1);
  for (let i = 0; i < 16; i++) { const a = (i + 0.5) / 16 * TAU, px = x + Math.sin(a) * (R + 1.8), pz = z + Math.cos(a) * (R + 1.8); k.box(px, top + 0.15, pz, 0.14, 3.0, 0.14, MAROON); const b = (i + 1.5) / 16 * TAU; for (const h of [0.55, 1.1]) k.beam(px, top + 0.15 + h, pz, x + Math.sin(b) * (R + 1.8), top + 0.15 + h, z + Math.cos(b) * (R + 1.8), 0.06, MAROON); }
  k.beam(x, top + 8.7, z, x, top + 10.2, z, 0.14, "#c9a24a");
  k.lod(0);
  k.solid(x, z, R * 1.75, R * 1.75, lo, top);
  k.lampLight(c.life.lamps, x, top + 2.6, z);
}

/** the south wing (its frame its own: x along it to the sea, z to the south): arcaded on the pool, the market halls at its landward end, shops along the back */
function* koutWing(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const S = c.sea, D1 = S + 2.75, D2 = S + 3.3, ST = D1 + 8.6, LO = S - 1, SF = Math.max(...[23, 26, 28, 30, 33].map(z => c.ground(-81.5, z))) + 0.12;
  const south = (fn: () => void): void => fn();
  const A0 = -80, A1 = 91.6, SPLIT = -26, G = 5.6, B1 = 52;
  // the pool front: a gallery of arches with the shops behind it
  const parts: [number, number, number, number][] = [[A0, SPLIT, D2, 31], [SPLIT, 32, D1, 32], [32, A1, D1, 33]];
  for (const [a, b, y, s] of parts) {
    south(() => {
      deck(k, box4(a, 0, b, G), y, LO, PAVE, COPE, "slab");
      k.place(b, 0, 0, Math.PI, () => { /* (the face looks north, onto the court) */ koutWall(k, b - a, y, ST, s, { open: 0.9 }); });
      k.lod(0);
      upQuad(k, [a, ST - 0.35, 0.3], [b, ST - 0.35, 0.3], [b, ST - 0.35, G], [a, ST - 0.35, G], ROOF);
      k.quad([a, ST - 0.7, 0.9], [b, ST - 0.7, 0.9], [b, ST - 0.7, G], [a, ST - 0.7, G], "#bfa071", { night: 0.12 });
      for (let x = a + 8; x < b - 4; x += 18) k.lampLight(c.life.lamps, x, y + 3.6, 3);
    });
    yield;
    south(() => k.place(b, 0, G + 0.02, Math.PI, () => shopfronts(k, c, b - a, y, ST - 0.7, s + 7)));
    yield;
  }
  south(() => {
    const body = box4(A0, G, A1, B1);
    k.lod(0);
    ringFill(k, body, ST - 0.35, ROOF, { grain: "stone" });
    // (solid all through but for the souk's hall)
    for (const [x0, z0, x1, z1, y0] of [[A0, G, SOUK.x1, SOUK.z0, LO], [A0, SOUK.z1, SOUK.x1, B1, LO], [SOUK.x1, G, A1, B1, LO], [A0 + 1.4, SOUK.z0, SOUK.x1, SOUK.z1, ST - 1.2]] as const) k.solid((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, y0, ST - 0.35);
    k.quad([A1, D1, B1], [A1, D1, G], [A1, ST, G], [A1, ST, B1], OCHRE, { grain: "stone" });
    // (a few steps in the gallery where the court steps down)
    k.place(SPLIT, 0, 2.95, Math.PI / 2, () => steps(k, 4.7, D2, D1, 4, 0.42, "#d6ccb8", "#b3a68e"));
    // (the landward end: the way into the souk, a tall arch standing open, its name over it)
    onWall(k, [A0, 0], [A0, B1], 0, L => {
      const m = (SOUK.z0 + SOUK.z1) / 2, a = m - 8, b = m + 8;
      ringWallFoot(k, a, D2, LO); ringWallFoot(k, L, D2, LO, b);
      ringWallFoot(k, m - 3.5, SF, LO, a); ringWallFoot(k, b, SF, LO, m + 3.5);
      koutWall(k, a, D2, ST, 41, { lit: 0.6 });
      archWall(k, a, b, SF, ST + 3.6, OCHRE, { n: 1, w: 7, spring: 3.3, kind: "round", deep: 1.4, open: true, trim: 0.9, trimCol: TRIM, out: 0.2, seg: 14, glow: 0.14, grain: "ashlar" });
      k.box(m, ST + 3.6, -0.7, 16.8, 0.4, 1.8, "#e2c899", { grain: "stone" });
      for (const x of [a, b]) k.quad([x, ST - 0.35, -1.4], [x, ST - 0.35, 0], [x, ST + 3.6, 0], [x, ST + 3.6, -1.4], OCHRE, { both: true, grain: "ashlar" });
      k.lod(1);
      // (a panel framed over the arch, the board in it standing clear of the arch's own trim)
      const by = SF + 7.95, bh = ST + 3.0 - by;
      k.box(m, by - 0.25, 0.1, 11.6, bh + 0.5, 0.2, TRIM);
      k.sign(m, by, 0.34, 10.8, bh, { ar: "سوق الكوت", en: "Souq Al Kout", style: "plate", bg: "#5a2226", fg: "#f3dfae" }, { night: 0.8 });
      for (const e of [-1, 1]) { k.box(m + e * 6.6, SF + 3.0, 0.3, 0.3, 0.7, 0.3, "#ffdf9f", { night: 1 }); k.box(m + e * 6.6, SF + 3.7, 0.3, 0.42, 0.1, 0.42, DARK); }
      hang(k, c.life, "enter", m, 1.6, Math.PI, 6, 2.5, c.ground(-84, 28) + 0.1);
      k.lod(0);
      k.place(b, 0, 0, 0, () => koutWall(k, L - b, D2, ST, 42, { lit: 0.6 }));
    });
  });
  yield;
  yield* soukHall(k, c, SF, LO);
  // before it: paving from the street's edge to the walls, beds of hedge and palms either side of the way in
  k.place(0, 0, 0, 0, () => {
    const near = (x: number, z: number): number => c.ground(x, z);
    turf(k, c, [[-91.4, 0.4], [-89.2, 52.2], [-80, 52.2], [-80, 0.4]], PAVE2, 0.06, 6.5, "pave");
    k.lod(0);
    for (let i = 0; i < 8; i++) { const z = 0.4 + (i + 0.5) * 6.475, x = -91.5 + 2.2 * (z - 0.4) / 51.8; k.box(x, near(x, z) - 0.25, z, 0.3, 0.37, 6.5, "#d9d3c4", { grain: "stone", yaw: 0.042 }); }
    for (const [z0, z1] of [[2, 19.5], [36.5, 51]] as const) {
      const n = Math.round((z1 - z0) / 5.6);
      for (let i = 0; i < n; i++) {
        const z = z0 + (i + 0.5) * (z1 - z0) / n, y = near(-83.6, z), w = (z1 - z0) / n + 0.02;
        k.lod(0); k.box(-83.6, y - 0.3, z, 3.4, 0.62, w, "#cbbfa5", { grain: "ashlar" }); k.solid(-83.6, z, 3.4, w, y - 0.3, y + 0.32);
        k.box(-83.6, y + 0.32, z, 2.9, 0.42, w, "#577a3a", { grain: "leaf" });
        k.lod(1); if (i % 2) k.box(-82.5, y + 0.32, z, 0.6, 0.62, w - 0.8, "#b8447a", { grain: "leaf" });
        palm(k, -83.9, z, 7.2 + (i % 2) * 1.1, 500 + i + Math.round(z0), y + 0.4);
      }
    }
    for (const z of [10, 44]) lamp(k, c.life, -87.6, z, 4.6, near(-87.6, z));
    for (const z of [20.6, 35.4]) { k.place(-86.4, near(-86.4, z) + 0.06, z, -Math.PI / 2, () => props.bench(k)); hang(k, c.life, "sit", -86.4, z, -Math.PI / 2, 2, 1, near(-86.4, z)); }
  });
  yield;
  // the back, along the quay road: the markets' own doors, their boards and awnings, crates of fruit out in front
  south(() => {
    onWall(k, [A0, B1], [A1, B1], 0, L => {
      ringWallFoot(k, L, D1 - 0.5, LO);
      koutWall(k, L, D1 - 0.5, ST, 43, { lit: 0.7, blind: 0.15 });
    });
  });
  yield;
  south(() => {
    onWall(k, [A0, B1], [A1, B1], 0, () => {
      const names: [number, string, string][] = [[22, "سوق الخضار والفواكه", "Fruit & Vegetables"], [62, "سوق اللحوم والدواجن", "Meat & Poultry"], [104, "سوق مركزي", "Supermarket"], [146, "مطاعم الكوت", "Restaurants"]];
      for (const [x, ar, en] of names) {
        k.lod(0);
        k.box(x, D1 + 3.4, 0.9, 11, 0.12, 1.8, "#5a2226");
        k.lod(1);
        for (const e of [-4.4, 4.4]) k.beam(x + e, D1 + 5.2, 0.2, x + e, D1 + 3.5, 1.7, 0.07, DARK);
        k.sign(x, D1 + 3.42, 1.9, 9.4, 1.5, { ar, en, style: "shop", bg: "#5a2226", fg: "#f3dfae" }, { night: 0.9 });
        hang(k, c.life, "browse", x, 2.4, Math.PI, 5, 3, c.ground(x - 80, 55));
      }
      // striped awnings, green and white, and the fruit stalls under them
      const r = rng(77), g = (x: number) => c.ground(x + A0, 53.4);
      for (let i = 0; i < 9; i++) {
        const x = 5 + i * 4.3;
        if (Math.abs(x - 22) < 2.5) continue;
        k.lod(1);
        for (let j = 0; j < 6; j++) k.quad([x - 1.8 + j * 0.6, D1 + 2.0, 1.9], [x - 1.2 + j * 0.6, D1 + 2.0, 1.9], [x - 1.2 + j * 0.6, D1 + 2.9, 0.45], [x - 1.8 + j * 0.6, D1 + 2.9, 0.45], j % 2 ? "#f1ede0" : "#2f6b4a", { both: true });
        k.box(x, g(x) - 0.1, 1.2, 3.4, 0.75, 1.2, "#7a5a3a"); k.solid(x, 1.2, 3.4, 1.2, g(x) - 0.1, g(x) + 0.95);
        k.lod(2);
        for (let j = 0; j < 5; j++) k.box(x - 1.36 + j * 0.68, g(x) + 0.65, 1.2, 0.6, 0.18 + r() * 0.12, 1.1, ["#d9482b", "#e8a020", "#5f9a34", "#b3222e", "#e9d04a", "#7a3f8c"][Math.floor(r() * 6)]!);
      }
      k.lod(0);
    });
  });
  yield;
  // its roof: the broad lantern tower over the pool front, slimmer ones, the glazed street down its middle, open timber frames
  south(() => {
    octTower(k, 31, 6, ST - 0.35, 8.2, 7.2, { roof: "wide" });
    octTower(k, 84, 3.2, ST - 0.4, 4.6, 6.6, { roof: "cone" });
    // (inside the back wall by 2 m: nothing of it over the street)
    octTower(k, -24, 43.6, ST - 0.4, 6.2, 6.0, { roof: "cone" });
  });
  yield;
  south(() => {
    crownTower(k, -76, 4, ST - 0.4, 6, 5);
    vault(k, [-40, 28], [70, 28], 9, ST - 0.3, 2.6, { rib: 5.5, seg: 6, glow: 0.3 });
    k.lod(1);
    for (const [x, z] of [[-60, 40], [2, 44], [58, 44]] as const) k.place(x, ST - 0.35, z, 0, () => { for (let i = 0; i < 8; i++) { k.box(0, 0.6, -6 + i * 1.7, 15, 0.18, 0.22, "#ece6d6"); } for (const sx of [-7, 7]) k.box(sx, 0, 0, 0.3, 0.6, 13.4, "#ece6d6"); });
    for (let i = 0; i < 9; i++) k.box(-70 + i * 18, ST - 0.35, 15 + (i % 3) * 2, 2.8, 1.5, 2.0, "#b9b6ab");
    k.lod(0);
  });
  yield;
}

/** the souk's hall inside the south wing: from its arch, 30 m in */
const SOUK = { x1: -49, z0: 23.4, z1: 32.6 };
/** the hall itself: shops down both sides under a boarded ceiling on arches, lanterns, sacks of spice and dates out in front, a café at its end */
function* soukHall(k: Kit, c: SiteCtx, F: number, LO: number): Generator<void, void, unknown> {
  const x0 = -78.6, { x1, z0, z1 } = SOUK, H = 7.2, m = (z0 + z1) / 2, L = x1 - x0, r = rng(515);
  deck(k, box4(-80, z0, x1, z1), F, LO, "#cdb996", FOOT, "slab");
  for (const [ax, az, yaw] of [[x0, z0, 0], [x1, z1, Math.PI]] as const) {
    k.place(ax, 0, az, yaw, () => {
      shopfronts(k, c, L, F, F + 4.2, yaw ? 71 : 72);
      k.lod(0);
      archWall(k, 0, L, F + 4.2, F + H, PANEL, { n: 10, w: 1.1, sill: 0.5, spring: 1.5, kind: "round", deep: 0.25, back: "#6b4a30", night: 0.5, seg: 4, glow: 0.2, grain: "stone" });
      k.box(L / 2, F + 4.05, 0.1, L, 0.26, 0.22, TRIM);
      k.solid(L / 2, -0.3, L, 0.6, F, F + H);
    });
    yield;
  }
  k.lod(0);
  k.quad([x0, F + H, z0], [x1, F + H, z0], [x1, F + H, z1], [x0, F + H, z1], "#7a5636", { night: 0.22 });
  // (the ceiling's cross arches: a pier on either wall, a beam and its brackets between)
  for (let i = 0; i <= 5; i++) {
    const x = x0 + 0.4 + i * (L - 0.8) / 5;
    k.lod(1);
    for (const [z, e] of [[z0, 1], [z1, -1]] as const) { k.box(x, F, z + e * 0.16, 0.6, H, 0.32, OCHRE, { grain: "ashlar" }); k.beam(x, F + 4.9, z + e * 0.3, x, F + H - 0.35, z + e * 2.3, 0.3, "#5b3d25"); }
    k.box(x, F + H - 0.42, m, 0.42, 0.42, z1 - z0, "#5b3d25");
    if (i < 5) { const lx = x + (L - 0.8) / 10; k.beam(lx, F + H, m, lx, F + 4.7, m, 0.04, DARK); k.cyl(lx, F + 4.1, m, 0.34, 0.6, "#ffdc9c", { seg: 8, night: 1 }); k.cyl(lx, F + 4.7, m, 0.4, 0.1, DARK, { seg: 8 }); if (i % 2 === 0) k.lampLight(c.life.lamps, lx, F + 4.2, m); }
    k.lod(0);
  }
  yield;
  // (sacks of spices, dates, nuts and dried limes, heaped, their tops turned down; brass scales)
  const HEAPS = ["#c8641e", "#d9a21f", "#8b2a1c", "#5d3a1e", "#c9b36a", "#6f7a34", "#a9763a", "#e0cfa2"];
  for (let i = 0; i < 6; i++) for (const e of [-1, 1]) {
    const x = x0 + 2.6 + i * 4.75;
    if (r() < 0.12) continue;
    k.place(x, F, m + e * 3.25, e > 0 ? Math.PI : 0, () => {
      k.lod(1);
      k.box(0, 0, 0, 2.3, 0.34, 0.8, "#6b4a2c");
      for (let j = 0; j < 4; j++) { const sx = -0.84 + j * 0.56; turned(k, sx, 0.34, 0, [[0.24, 0], [0.27, 0.36], [0.23, 0.4]], 7, "#cbb88f"); k.lod(2); turned(k, sx, 0.7, 0, [[0.23, 0], [0.12, 0.14], [0, 0.19]], 7, HEAPS[Math.floor(r() * HEAPS.length)]!); k.lod(1); }
      k.solid(0, 0, 2.3, 0.8, 0, 0.75);
      k.lod(0);
    });
  }
  // the end of it: a tea house, its front all lit glass, the kettles in the window
  onWall(k, [x1, z0], [x1, z1], 0, W => {
    archWall(k, 0, W, F, F + H, "#d5b987", { n: 3, w: 2.2, spring: 2.7, kind: "round", deep: 0.5, back: "#a77f4a", night: 0.95, gloss: 0.6, trim: 0.3, trimCol: TRIM, bars: "#4a2f1d", seg: 8, grain: "stone" });
    k.lod(1);
    k.sign(W / 2, F + 4.7, 0.12, 5.6, 1.1, { ar: "مقهى السوق الشعبي", en: "Souq Tea House", style: "plate", bg: "#24403c", fg: "#f3dfae" }, { night: 0.85 });
    k.solid(W / 2, -0.3, W, 0.6, F, F + H);
    k.lod(0);
  });
  for (const e of [-1, 1]) cafe(k, c.life, x1 - 2.6, m + e * 2.6, F, e * 0.3, { seed: 40 + e, shade: false });
  hang(k, c.life, "stroll", x0 + 8, m, 0, 5, 1.6, F); hang(k, c.life, "browse", x0 + 19, m, 0, 4, 1.4, F);
  yield;
}

/** what stands in the court and who's there */
function* courtLife(k: Kit, c: SiteCtx, D1: number, D2: number): Generator<void, void, unknown> {
  const life = c.life, r = rng(2004);
  // cafés along both sides of the big pool
  for (let i = 0; i < 13; i++) {
    const x = 6 + i * 6.1, z = -46 + 3.2;
    // (the juice kiosk has the second one's place)
    if (i === 1) continue;
    cafe(k, life, x, z, D1, r() * 0.5, { seed: i, cloth: i % 5 === 2 ? "#6e2a2c" : "#f2ead6" });
    if (x > 26 && x < 84) cafe(k, i % 2 ? life : null, x + 2.6, z + 4.6 , D1, r() * 0.5, { seed: i + 1 });
    if (i % 4 === 3) yield;
  }
  yield;
  for (let i = 0; i < 12; i++) { const x = 2 + i * 6.4, z = 14.7 + x * 0.1305 - 4.2; if (Math.abs(x - 40) > 3) cafe(k, i % 2 ? life : null, x, z, D1, 0.13 + r() * 0.4, { seed: i, cloth: i % 4 === 1 ? "#6e2a2c" : "#f2ead6" }); if (i % 4 === 3) yield; }
  yield;
  // turquoise urns of cycads, along the coping and by the arches
  let s = 1;
  for (const [x, z, y] of [[-22, -36.5, D1], [-23, -3.2, D1], [0, -39.6, D1], [24, -37, D1], [48, -34.4, D1], [72, -31.8, D1], [0, 2.4, D1], [28, 7, D1], [56, 11.2, D1], [-40, -31.8, D2], [-60, -35.4, D2], [-78, -30, D2], [-79, -10, D2], [-56, -3.6, D2], [-40, -2.6, D2]] as const) urn(k, x, y, z, 1.15, POT, s++);
  yield;
  // palms: a rank by the harbour steps, a grove round the upper pool, a row at the roadside
  for (const [x, z] of along([91.8, -26], [86.4, 15], 6)) { palm(k, x, z, 8 + r() * 2, s++, D1); if (x < 90 && x > 88.8) yield; }
  yield;
  for (const [x, z] of [[-80, -36], [-80.5, -26], [-81, -14], [-80, -3], [-64, -39], [-50, -37], [-62, -1.5], [-48, 0]] as const) { palm(k, x, z, 7.5 + r() * 2.5, s, D2); if (s++ % 4 === 0) yield; }
  for (const [x, z] of [[-22, -41], [-22.5, 4.5]] as const) palm(k, x, z, 8.5, s++, D1);
  yield;
  // kiosks and the tea stand by the harbour steps, benches looking over the water
  kiosk(k, c, 14, -30 - 12.5, D1, Math.PI, ["عصائر", "Juice"]);
  kiosk(k, c, -76, 0.5 - 40, D2, -1.2, ["آيس كريم", "Ice Cream"]);
  yield;
  kiosk(k, c, 92, -33.4, D1, -2.4, ["ذرة وحلويات", "Corn & Sweets"]);
  k.place(86, D1, 21, -2.4, () => H.karakStall(k, 5, life));
  yield;
  for (const [i, [x, z]] of along([104, -41], [138, -41], 5).entries()) { k.place(x, D1, z, 0, () => props.bench(k)); hang(k, life, "sit", x, z, 0, 2, 1, D1); if (i % 2) lamp(k, life, x + 3.4, z + 1, 4.4, D1); }
  yield;
  for (const [x, z, y] of [[-24, -39.5, D1], [18, -40.4, D1], [60, -34.8, D1], [86.8, -10, D1], [40, 9.4, D1], [-8, 2.6, D1], [2, -38.9, D1], [39, -37.1, D1], [79, -32.6, D1], [16, 5.4, D1], [64, 13.0, D1], [-79, -22, D2], [-45, -39, D2], [-60, 3, D2]] as const) lamp(k, life, x, z, 4.4, y);
  for (const [x, z, y, n, ra] of [[-55, -40, D2, 8, 5], [-79, -20, D2, 8, 4], [-52, 1, D2, 6, 4], [30, -49, D1, 9, 3], [70, -51, D1, 9, 3], [88, -5, D1, 8, 4], [120, -41, D1, 7, 3], [40, 11, D1, 6, 2.5]] as const) hang(k, life, "stroll", x, z, 0, n, ra, y);
  // (watching the fountains)
  for (const [x, z] of [[40, -34.6], [56, -33], [84.6, 4], [44, 9.2]] as const) hang(k, life, "chat", x, z, 0, 3, 1.2, D1);
  yield;
  // little boats alongside the landing stage, and somewhere to sit over them
  for (let i = 0; i < 4; i++) { const t = 0.14 + i * 0.24; k.place(103.6 + 10 * t + 1.35, c.sea + 0.1, 28.5 - 66.1 * t, Math.PI - 0.15 + (r() - 0.5) * 0.06, () => props.fishingBoat(k, 300 + i)); }
  for (let i = 0; i < 5; i++) { const t = 0.12 + i * 0.19, x = 97.6 + 10.7 * t - 1.3, z = 28.5 - 66.1 * t, y = c.sea + KOUT_LANDING; k.place(x, y, z, Math.PI / 2 + 0.16, () => props.bench(k)); hang(k, life, "sit", x, z, Math.PI / 2 + 0.16, 2, 1, y); }
  hang(k, life, "stroll", 98.5, 6, 0, 5, 3, c.sea + KOUT_LANDING); hang(k, life, "stroll", 108.6, -18, 0, 3, 1.2, c.sea + 1.2);
  yield;
}

// ---- the fish market ----------------------------------------------------------------------------------------------------

const FISH: [string, string, string, string][] = [["زبيدي", "Zubaidi", "#c9d2d6", "#8f9aa2"], ["هامور", "Hamour", "#8a6a48", "#6b5238"], ["نقرور", "Nagroor", "#b9b6a6", "#8d8a78"], ["روبيان", "Shrimp", "#e39a7c", "#c97a5e"], ["بالول", "Baloul", "#a7b0a4", "#7f8a80"], ["شعوم", "Shaem", "#b7c0c6", "#d8b84a"], ["قبقب", "Crab", "#5f86a8", "#b8562f"], ["ميد", "Maid", "#a9b4bd", "#77838c"]];

/** a fishmonger's counter 3.4 m wide, its slope of ice looking +z: white tiles, the catch laid out in rows, the scales, a board and a bare bulb over */
function fishStall(k: Kit, c: SiteCtx, seed: number): void {
  const r = rng(seed), a = Math.floor(r() * FISH.length), b = (a + 1 + Math.floor(r() * 6)) % FISH.length;
  k.lod(1);
  k.box(0, 0, 0, 3.3, 0.72, 1.3, "#e9eef0");
  k.quad([-1.6, 0.74, 0.66], [1.6, 0.74, 0.66], [1.6, 1.02, -0.6], [-1.6, 1.02, -0.6], "#f4fbff", { gloss: 0.6, night: 0.35 });
  k.quad([1.65, 0.7, -0.62], [-1.65, 0.7, -0.62], [-1.65, 1.06, -0.62], [1.65, 1.06, -0.62], "#dfe6e8", { both: true });
  slab(k, 0, 0.3, 0.65, 3.3, 0.14, 0.03, "#2f6f9f");
  k.solid(0, 0, 3.3, 1.3, 0, 1.0);
  k.lod(2);
  // (the slope's own frame: x along it, q up it from the front edge)
  const on = (x: number, q: number, up = 0): V3 => [x, 0.76 + q * 0.217 + up, 0.6 - q * 0.976];
  for (let i = 0; i < 5; i++) { const x = -1.45 + r() * 2.9, q = 0.1 + r() * 1.1, w = 0.09 + r() * 0.09; k.quad(on(x - w, q, 0.005), on(x, q - w, 0.03), on(x + w, q, 0.005), on(x, q + w, 0.05), "#ffffff", { gloss: 0.8, night: 0.35 }); }
  for (const [f, x0] of [[a, -1.5], [b, 0.08]] as const) {
    const [, en, back, belly] = FISH[f]!;
    if (en === "Shrimp") { for (let i = 0; i < 16; i++) { const x = x0 + 0.12 + r() * 1.1, q = 0.12 + r() * 0.95, t = r() * TAU, l = 0.105, cx = Math.cos(t) * l, cq = Math.sin(t) * l, up = 0.03 + r() * 0.06; k.quad(on(x - cx, q - cq, up), on(x + cq * 0.4, q - cx * 0.4, up), on(x + cx, q + cq, up + 0.02), on(x - cq * 0.5, q + cx * 0.5, up + 0.03), r() < 0.5 ? back : belly, { both: true }); } continue; }
    const crab = en === "Crab", L = crab ? 0.13 : en === "Hamour" ? 0.27 : en === "Zubaidi" ? 0.17 : 0.22, w = crab ? 0.085 : en === "Zubaidi" ? 0.115 : L * 0.29, nx = Math.floor(1.36 / (L * 1.7)), nq = Math.min(4, Math.floor(1.12 / (w * 1.75)));
    for (let j = 0; j < nq; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + L + i * L * 1.7 + (j % 2) * L * 0.5 + r() * 0.03, q = 0.1 + w + j * (1.12 - w * 2) / Math.max(1, nq - 1), t = w * 0.35;
      // a fish on its side: its dark back, its pale belly, its tail
      k.quad(on(x - L, q, 0.02), on(x + L * 0.62, q, 0.03), on(x + L * 0.5, q + t, 0.035), on(x - L * 0.35, q + w, 0.035), back, { gloss: 0.55 });
      k.quad(on(x + L * 0.62, q, 0.03), on(x - L, q, 0.02), on(x - L * 0.4, q - w, 0.03), on(x + L * 0.5, q - t, 0.03), crab ? back : "#dfe4e4", { gloss: 0.55 });
      if (crab) { for (const e of [-1, 1]) k.tri(on(x - L * 0.5, q + e * w * 0.7, 0.03), on(x - L * 1.5, q + e * w * 0.5, 0.05), on(x - L * 0.7, q + e * w * 1.5, 0.04), belly, { both: true }); continue; }
      k.tri(on(x + L * 0.52, q, 0.032), on(x + L, q - w * 0.75, 0.03), on(x + L, q + w * 0.75, 0.04), belly);
    }
  }
  k.box(1.38, 1.0, -0.4, 0.3, 0.36, 0.26, "#c9ced1", { gloss: 0.6 }); k.box(1.38, 1.36, -0.4, 0.4, 0.04, 0.32, "#aab1b5");
  k.sign(-0.8, 1.35, -0.62, 0.9, 0.34, { ar: FISH[a]![0], en: FISH[a]![1], style: "plate", bg: "#f6f2e4", fg: "#1f4a6b" }, { night: 0.5, double: true });
  k.box(0.6, 2.35, 0, 0.16, 0.2, 0.16, "#fff3cf", { night: 1 }); k.beam(0.6, 2.55, 0, 0.6, 4.4, 0, 0.02, DARK);
  k.lod(0);
  if (seed % 2) hang(k, c.life, "browse", 0, 1.5, Math.PI, 3, 1.1);
  hang(k, c.life, "wait", 0.3, -1.15, 0, 1, 0.5);
}

/**
 * The fish market on the south wing's sea end (its frame the south wing's own: x along it to the sea, z
 * to the south): a hall open on three sides through the wing's arches, four rows of counters heaped with
 * ice and the day's catch, the lantern over the middle, and outside the quay where the boats land it.
 */
function* fishMarket(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const life = c.life, S = c.sea, D = S + 2.75, LO = S - 2.4, T = D + 8.6, X0 = 92, X1 = 152, Z0 = 8, Z1 = 52, r = rng(29);
  const hall = box4(X0, Z0, X1, Z1);
  deck(k, hall, D, LO, "#b7bdb9", FOOT, "slab");
  k.lod(0);
  ringFill(k, hall, T - 0.35, ROOF); ringFill(k, hall, T - 0.8, "#e6dcc6", { down: true, night: 0.25 });
  k.solid((X0 + X1) / 2, (Z0 + Z1) / 2, X1 - X0, Z1 - Z0, T - 0.8, T - 0.35);
  onWall(k, [X0, Z0], [X0, Z1], 0, L => { k.quad([0, D, -0.02], [L, D, -0.02], [L, T, -0.02], [0, T, -0.02], "#d5b987", { both: true }); k.solid(L / 2, -0.2, L, 0.4, D, T); });
  yield;
  onWall(k, [X0, Z1], [X1, Z1], 0, L => koutWall(k, L, D, T, 51, { open: 0.9 }));
  yield;
  onWall(k, [X1, Z1], [X1, Z0], 0, L => koutWall(k, L, D, T, 52, { open: 0.9 }));
  onWall(k, [X1, Z0], [X0, Z0], 0, L => koutWall(k, L, D, T, 53, { open: 0.9 }));
  yield;
  k.lod(1);
  for (let x = X0 + 6; x < X1; x += 7) slab(k, x, T - 1.3, Z0 + 1.2, 0.4, 0.5, Z1 - Z0 - 2.4, "#8a4a40");
  // the columns, the white tiles up to a man's height, the counters in rows with an aisle between
  for (const x of [104, 118, 132, 146]) for (const z of [21, 42]) {
    k.lod(0); k.box(x, D, z, 0.8, T - D - 0.8, 0.8, PANEL); k.lod(1); k.box(x, D, z, 0.9, 1.8, 0.9, "#eef2f2"); k.box(x, D + 1.8, z, 0.94, 0.16, 0.94, "#2f6f9f"); k.solid(x, z, 0.9, 0.9, D, T - 0.8);
  }
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 9; i++) { const x = 97.5 + i * 4.2 + (i > 4 ? 3.4 : 0); k.place(x, D, 15.6 + row * 10.6 + (row % 2 ? 0 : 1.2), row % 2 ? Math.PI : 0, () => fishStall(k, c, row * 9 + i + 3)); }
    yield;
  }
  for (const z of [21.8, 42.6]) { k.lod(1); k.quad([95, D + 0.015, z + 0.5], [148, D + 0.015, z + 0.5], [148, D + 0.015, z - 0.5], [95, D + 0.015, z - 0.5], "#a9b3b4", { gloss: 0.5 }); }
  for (const [x, z] of [[106, 26], [122, 26], [140, 26], [106, 47], [122, 47], [140, 47], [122, 11]] as const) k.lampLight(life.lamps, x, D + 4.4, z);
  for (const [x, z] of [[102, 24], [120, 24], [138, 24], [112, 47], [130, 47]] as const) hang(k, life, "stroll", x, z, 0, 6, 2.4, D);
  // the way in, by the wing's back road: its board, and the lantern over the hall
  onWall(k, [X0, Z1], [X1, Z1], 0, () => {
    k.lod(0); k.box(12, D + 4.6, 0.9, 16, 0.14, 2.0, "#1f4a5f");
    k.lod(1); for (const e of [-6.6, 6.6]) k.beam(12 + e, D + 6.8, 0.2, 12 + e, D + 4.7, 1.8, 0.07, DARK);
    k.sign(12, D + 4.62, 2.0, 14, 2.1, { ar: "سوق السمك", en: "Fahaheel Fish Market", style: "shop", bg: "#1f4a5f", fg: "#ffffff" }, { night: 0.95 });
  });
  octTower(k, 126, 29, T - 0.4, 6.8, 5.6, { roof: "cone" });
  yield;
  // the quay round it, all level with the hall's floor and over the highest of the ground there: a wall down
  // into the water on its outer sides, out along the arm to the north, round the end of the quay road
  const q = D;
  for (const [i, r] of FISH_QUAY.entries()) { deck(k, r, q, LO, i ? PAVE2 : PAVE, COPE, i ? "pave" : "slab"); if (i % 2) yield; }
  // up onto it from the road: before the doors, at the road's end, and all along the strip by the water
  const flight = (x: number, z: number, w: number, yaw: number, tread = 0.3): void => { const f = 8 * tread, lo = c.ground(x + Math.sin(yaw) * f, z + Math.cos(yaw) * f) + 0.06, n = Math.max(2, Math.round((q - lo) / 0.17)); k.place(x, 0, z, yaw, () => steps(k, w, q, lo, n, tread, "#c9c1b0", "#a89f8c")); };
  flight(X0 + 12, FISH_FRONT, 15, 0); flight(X0 + 28, Z1 + 6.4, 8, -Math.PI / 2, 0.28);
  // (those by the water go up a bank: broad treads, each clear of the ground and the paving on it)
  for (let i = 0; i < 23; i++) {
    // (narrower at the ends, where the bank falls away along it too)
    const w = i < 6 || i > 12 ? 2 : 4, x = i < 6 ? 63.4 + i * 2 : i > 12 ? 101.4 + (i - 13) * 2 : 76.4 + (i - 6) * 4, tread = 0.6;
    if (x > 119.5) break;
    const over = (z: number): number => Math.max(...[-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map(e => Math.max(c.ground(x + e * w / 2, z), c.ground(x + e * w / 2, z - tread / 2) - 0.02))) + 0.115, foot = (z: number): number => Math.min(c.ground(x - w / 2, z), c.ground(x, z), c.ground(x + w / 2, z));
    // (as many as clear the bank; a lower rise where the last would be left too high over it to step up to)
    let rise = 0.17, n = 1, left = Infinity;
    for (let h = 0.17; h > 0.09 && left > 0.3; h -= 0.01) {
      let m = 1;
      while (m < 16 && q - m * h >= over(71.4 - (m - 1) * tread) && q - m * h > over(71.4 - m * tread)) m++;
      const l = q - (m - 1) * h - foot(71.4 - (m - 1) * tread);
      if (l < left - 0.02) { left = l; rise = h; n = m; }
    }
    k.place(x, 0, 71.4, Math.PI, () => steps(k, w + 0.01, q, q - n * rise, n, tread, "#c9c1b0", "#a89f8c"));
  }
  yield;
  for (let i = 0; i < 16; i++) {
    const x = X0 + 28 + (i % 8) * 2.0, z = Z1 + 2.6 + Math.floor(i / 8) * 1.5, col = ["#2f6fb0", "#2f6fb0", "#d8d4c8", "#d9732b"][i % 4]!;
    k.lod(1); k.box(x, q, z, 1.1, 0.34 + (i % 3) * 0.3, 0.7, col); k.lod(2); k.box(x, q + 0.34 + (i % 3) * 0.3, z, 1.0, 0.06, 0.6, r() < 0.5 ? "#eef6f8" : "#b9c4c8"); k.solid(x, z, 1.1, 0.7, q, q + 0.4 + (i % 3) * 0.3);
  }
  // (the paving on the ground between those and the road's kerbs)
  for (const r of [
    [[64, 52.6], [64, 56.2], [92, 57.2], [92, 52.6]], [[92, 54.2], [92, 57.2], [115.4, 58], [115.4, 54.2]], [[115.4, 54.2], [115.4, 66], [120, 66], [120, 54.2]],
    [[62.4, 62.2], [62.4, 66], [115.4, 66], [115.4, 63.8]], [[104.2, 57.4], [104.2, 63.6], [115.6, 63.9], [115.6, 57.8]],
  ] as P2[][]) turf(k, c, r, PAVE2, 0.09, 3.4, "pave");
  // (laid closer to the bank where the broad steps come down it)
  turf(k, c, [[62.4, 66], [62.4, 71.4], [120, 71.4], [120, 66]], PAVE2, 0.09, 1.4, "pave");
  // (posts across the road's end)
  for (let i = 0; i < 5; i++) { const z = 58 + i * 1.3, y = c.ground(105, z); k.lod(1); k.cyl(105, y, z, 0.1, 0.95, "#2f3336", { seg: 8 }); k.ball(105, y + 0.95, z, 0.12, "#c9a24a", { seg: 8 }); k.lod(0); k.solid(105, z, 0.2, 0.2, y - 0.2, y + 1); }
  yield;
  hang(k, life, "chat", X0 + 35, Z1 + 7.4, 0, 4, 1.4, q); hang(k, life, "stroll", X1 + 3, 30, 0, 4, 2, q); hang(k, life, "stroll", X0 + 44, Z1 + 12, 0, 5, 3, q);
  hang(k, life, "stroll", 166, -16, 0, 4, 4, q); hang(k, life, "chat", 163, 24, 0, 3, 1.4, q); hang(k, life, "stroll", 92, 75.4, 0, 4, 2, q);
  // the edges: bollards on their chains, lamps, the ladders' iron, nets heaped to dry, crates by the boats
  for (const [a, b, g] of [[[62.2, 79.2], [157.2, 79.2], 6.4], [[157.2, 78.6], [157.2, 47], 6.4], [[158, 46.1], [168, 46.1], 5], [[168.2, 45.4], [170.1, 30.2], 5], [[170.1, 29.4], [171.6, 12], 6], [[171.6, 11.4], [173.6, -4], 6], [[173.6, -4.6], [176.6, -20], 6], [[176.6, -20.6], [176.6, -42.9], 6], [[176, -43], [156.8, -43], 6], [[156.8, -42.2], [156.8, -0.2], 6]] as [P2, P2, number][]) chained(k, a, b, q, g);
  yield;
  for (const x of [72, 90, 108, 126, 144]) lamp(k, life, x, 77.6, 4.6, q);
  for (const [x, z] of [[156, 8], [156, 26], [156, 42], [166.6, 34], [168.4, 12], [172.4, -12], [174.6, -32], [159, -24]] as const) lamp(k, life, x, z, 4.6, q);
  for (const [i, [x, z]] of ([[162, 36], [165, 4], [170, -26], [162, -36], [80, 76.4], [104, 76.6], [136, 73]] as P2[]).entries()) {
    k.place(x, q, z, i * 1.3, () => {
      k.lod(1); turned(k, 0, 0, 0, [[1.5, 0], [1.25, 0.32], [0.6, 0.55], [0, 0.62]], 9, ["#3d6b60", "#5a6f86", "#8a6a3a"][i % 3]!, { grain: "leaf" }); for (let j = 0; j < 4; j++) k.ball(Math.sin(j * 1.7) * 1.2, 0.22, Math.cos(j * 1.7) * 1.2, 0.14, "#e2702c", { seg: 6 });
      k.solid(0, 0, 2, 2, 0, 0.45);
      for (let j = 0; j < 3; j++) { k.box(2.3 + (j % 2) * 0.1, j * 0.32, 0.3, 1.1, 0.3, 0.7, j % 2 ? "#d9732b" : "#2f6fb0"); } k.solid(2.3, 0.3, 1.1, 0.7, 0, 0.96); k.lod(0);
    });
  }
  k.place(X1 + 1.6, q, Z1 + 5.4, -Math.PI / 2, () => H.karakStall(k, 9, life));
  yield;
  // the fleet: dhows alongside and rafted off the quay, skiffs between them, more lying in the lee of the breakwater
  const boats: [number, number, number][] = [[76, 82.6, 0.02], [98, 82.7, -0.02], [120, 82.6, 0.02], [142, 82.8, 0], [88, 87.8, 0.02], [110, 88, 0], [132, 88.2, 0.03], [174.2, 21, 1.49], [172.4, 38.6, 1.46], [179.2, 27, 1.5], [180, -30, 1.57]];
  for (const [x, z, a] of boats) if (c.coast(x, z) < -3) { k.place(x, S, z, a, () => { props.dhow(k); k.solid(0, 0, 15, 4.2, -1, 2.3); }); yield; }
  for (let i = 0; i < 9; i++) {
    const [x, z] = sFrame(236 + (i % 2) * 6 - Math.max(0, i - 5) * 6, -120 + i * 26);
    if (c.coast(x, z) > -4) continue;
    k.place(x, S, z, 1.1 + r() * 0.35, () => { props.dhow(k); k.solid(0, 0, 15, 4.2, -1, 2.3); });
    yield;
  }
  for (let i = 0; i < 6; i++) { const x = 163.5 + (i % 2) * 3.4, z = 52 + i * 3.6; if (c.coast(x, z) < -3) k.place(x, S + 0.1, z, 0.1 + r() * 0.2, () => props.fishingBoat(k, 40 + i)); }
}
/** a point given east and south of the waterfront's origin, in the south wing's own frame */
function sFrame(x: number, z: number): P2 {
  const a = (30.3 + SOUTH_WING_YAW * 180 / Math.PI) * Math.PI / 180, X = x - 7.42, Z = z - 12.69;
  return [X * Math.cos(a) - Z * Math.sin(a), X * Math.sin(a) + Z * Math.cos(a)];
}

// ---- the marina ------------------------------------------------------------------------------------------------------------

/**
 * The marina north of it (its frame the world's): the domed pavilion that's its gate, standing half on the
 * bank and half over the water; the walk along the shore from it to Al Kout's quay; and three long pontoons
 * off that, yachts and motor boats lying stern-to down both sides with a finger berth between each two.
 */
function* marina(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const r = rng(303), S = c.sea, F = S + MARINA.floor, D = S + MARINA.deck, WOOD = "#a08c70", EDGE = "#d8d5cb", LO = S - 1.1;
  /** a floating walk from a to b: planks across it, a pale edge down each side, the floats dark under it, piles through its sides */
  const float = function* (a: P2, b: P2, w: number, y: number, o: { piles?: number } = {}): Generator<void, void, unknown> {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    onWall(k, a, b, 0, () => {
      k.lod(0);
      k.box(L / 2, y - 0.34, 0, L, 0.34, w, WOOD); k.solid(L / 2, 0, L, w, LO, y);
      k.box(L / 2, LO, 0, L - 0.3, y - 0.34 - LO, w - 0.5, "#4a5054");
      for (const e of [-1, 1]) k.box(L / 2, y - 0.3, e * (w / 2 + 0.03), L + 0.04, 0.33, 0.12, EDGE);
    });
    yield;
    for (let s0 = 0; s0 < L; s0 += 36) {
      onWall(k, a, b, 0, () => {
        k.lod(2);
        for (let s = s0 + 0.6; s < Math.min(L, s0 + 36); s += 1.5) k.quad([s - 0.03, y + 0.012, w / 2 - 0.05], [s + 0.03, y + 0.012, w / 2 - 0.05], [s + 0.03, y + 0.012, -w / 2 + 0.05], [s - 0.03, y + 0.012, -w / 2 + 0.05], "#6f5f49");
        if (o.piles) { k.lod(1); for (let s = Math.ceil((s0 + 0.01) / o.piles) * o.piles; s < Math.min(L - 1, s0 + 36); s += o.piles) for (const e of [-1, 1]) { k.cyl(s, S - 4.8, e * (w / 2 + 0.26), 0.17, 7.2, "#7d8386", { seg: 7, caps: false }); k.cyl(s, S + 2.4, e * (w / 2 + 0.26), 0.2, 0.22, "#f1f2ee", { seg: 7, top: 0.02 }); k.solid(s, e * (w / 2 + 0.26), 0.3, 0.3, LO, S + 2.5); } }
        k.lod(0);
      });
      yield;
    }
  };
  // the walk along the shore, piece by piece (each a finger's breadth under the next at its bend: no two in one plane)
  for (let i = 0; i + 1 < MARINA.walk.length; i++) yield* float(MARINA.walk[i]!, MARINA.walk[i + 1]!, 4, D - (i % 2) * 0.012, { piles: 12 });
  // the pontoons, their finger berths and the boats
  const spots: [number, number, number][] = [];
  for (const [j, [a, b]] of MARINA.pontoons.entries()) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, on = (s: number, d: number): P2 => [a[0] + ux * s - uz * d, a[1] + uz * s + ux * d];
    yield* float(a, b, 3, D - 0.03, { piles: 14.8 });
    for (let s = 24; s < L - 4; s += 7.4) for (const e of [-1, 1]) {
      if (r() < 0.16) continue;
      const [x, z] = on(s, e * 12.2);
      if (c.coast(x, z) > -5 || !spots.every(p => Math.hypot(p[0] - x, p[1] - z) > 5)) continue;
      // (each lies with its stern to the pontoon)
      spots.push([x, z, Math.atan2(-uz * e, ux * e)]);
    }
    for (let s = 20.3; s < L - 2; s += 14.8) for (const e of [-1, 1]) {
      const [x, z] = on(s, e * 6.6), yaw = Math.atan2(-uz * e, ux * e);
      if (c.coast(x, z) > -3) continue;
      k.lod(1);
      k.place(x, 0, z, yaw, () => { k.box(0, D - 0.36, 0, 1.2, 0.3, 10.4, WOOD); k.solid(0, 0, 1.2, 10.4, LO, D - 0.06); for (const q of [-0.62, 0.62]) k.box(q, D - 0.34, 0, 0.08, 0.31, 10.4, EDGE); k.cyl(0, S - 4.8, 5.4, 0.16, 7, "#7d8386", { seg: 7, caps: false }); k.cyl(0, S + 2.2, 5.4, 0.19, 0.2, "#f1f2ee", { seg: 7, top: 0.02 }); });
      k.lod(0);
    }
    yield;
    // (between the fingers: a post with water, power and a light, down alternate sides; lamps down the middle of the walk's edge)
    for (let s = 13, i = 0; s < L - 1; s += 14.8, i++) {
      const e = i % 2 ? 1 : -1, [x, z] = on(s, e * 1.2);
      k.lod(1); k.box(x, D - 0.03, z, 0.3, 1.0, 0.3, "#eceae2", { yaw: Math.atan2(-uz, ux) }); k.box(x, D + 0.97, z, 0.34, 0.16, 0.34, "#ffe3ab", { night: 1, yaw: Math.atan2(-uz, ux) }); k.solid(x, z, 0.32, 0.32, D - 0.03, D + 1.1); k.lod(0);
      if (i % 2 === j % 2) k.lampLight(c.life.lamps, x, D + 1.2, z);
    }
    hang(k, c.life, "stroll", ...on(L * 0.45, 0), 0, 4, 1, D - 0.03); hang(k, c.life, "chat", ...on(L - 3, 0), 0, 2, 0.8, D - 0.03);
    yield;
  }
  for (const [i, [x, z, a]] of spots.entries()) { k.place(x, S, z, a, () => craft(k, i * 7 + 60)); if (i % 4 === 3) yield; }
  // (the walk's far end comes up onto Al Kout's quay: a flight of steps)
  { const [a, b] = [MARINA.walk[MARINA.walk.length - 2]!, MARINA.walk[MARINA.walk.length - 1]!], yaw = Math.atan2(a[0] - b[0], a[1] - b[1]), T = 9 * 0.3; k.place(b[0] - Math.sin(yaw) * (T + 0.1), 0, b[1] - Math.cos(yaw) * (T + 0.1), yaw, () => { steps(k, 4, S + 2.75, D, 10, 0.3, "#c9c1b0", "#a89f8c"); for (const e of [-1, 1]) { k.quad([e * 2, LO, e > 0 ? T + 0.4 : 0], [e * 2, LO, e > 0 ? 0 : T + 0.4], [e * 2, D + 0.4, e > 0 ? 0 : T + 0.4], [e * 2, D + 0.4, e > 0 ? T + 0.4 : 0], COPE); k.lod(1); k.beam(e * 1.9, S + 3.7, 0, e * 1.9, D + 0.95, T, 0.08, "#5c4a3a"); for (const [z, y] of [[0.05, S + 2.7], [T, D]] as const) k.box(e * 1.9, y, z, 0.08, 1.0, 0.08, "#5c4a3a"); k.lod(0); } }); }
  yield;
  // the gate: a pavilion of arches 24 m long with the shore beside it and the water under its outer half, a dome
  // over its middle, a small one over each end's corners; its floor level with the quay's, a wall under it down to the sea bed
  k.place(MARINA.gate[0], 0, MARINA.gate[1], MARINA.gateYaw, () => {
    // (x along the shore to the north, +z out to the water)
    const W = 24, G = 10, deckRing = box4(-W / 2 - 1.5, -G / 2 - 1.3, W / 2 + 1.5, G / 2 + 1.2), mid = box4(-5.6, -G / 2, 5.6, G / 2);
    deck(k, deckRing, F, S - 5.6, PAVE, COPE, "slab");
    const arches = (ring: readonly P2[], h: number, shut: number): void => eachEdge(k, ring, F, (L, i) => { if (i !== shut) archWall(k, 0, L, 0, h, OCHRE, { n: Math.max(1, Math.round(L / 3.7)), w: 2.5, spring: 2.5, kind: "round", deep: 0.6, open: true, trim: 0.35, trimCol: TRIM, seg: 7, glow: 0.14, grain: "stone" }); });
    k.lod(0);
    // (the tall middle, then the lower wing either side: each open into the next)
    arches(mid, 6.4, -1); arches(box4(-W / 2, -G / 2 + 0.6, -5.6, G / 2 - 0.6), 4.9, 2); arches(box4(5.6, -G / 2 + 0.6, W / 2, G / 2 - 0.6), 4.9, 0);
    for (const [ring, h] of [[mid, 6.4], [box4(-W / 2, -G / 2 + 0.6, -5.6, G / 2 - 0.6), 4.9], [box4(5.6, -G / 2 + 0.6, W / 2, G / 2 - 0.6), 4.9]] as const) {
      k.lod(0); ringFill(k, ring, F + h, ROOF, { grain: "stone" }); ringFill(k, ring, F + h - 0.4, "#d9bf8a", { down: true, night: 0.32 });
      eachEdge(k, ring, F + h, L => { k.lod(0); coping(k, L, 0, "#e2c899", 0.45, 0.25, 0.4); k.lod(1); for (let i = 0; i < Math.round(L / 1.1); i++) k.box((i + 0.5) * L / Math.round(L / 1.1), 0.45, -0.05, 0.5, 0.42, 0.3, OCHRE); });
    }
    k.lod(0);
    turned(k, 0, F + 6.4, 0, [[3.7, 0], [3.7, 1.3]], 8, OCHRE, { grain: "stone" }, Math.PI / 8); turned(k, 0, F + 7.7, 0, [[3.85, 0], [3.85, 0.25], [3.4, 0.25]], 16, "#e2c899");
    turned(k, 0, F + 7.95, 0, [[3.4, 0], [3.32, 0.95], [2.85, 1.95], [2.0, 2.75], [0.95, 3.3], [0, 3.5]], 16, "#c9a15e", { gloss: 0.35 });
    k.beam(0, F + 11.4, 0, 0, F + 12.7, 0, 0.1, "#d8b45a");
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { turned(k, sx * 10.4, F + 4.9, sz * 2.9, [[1.05, 0], [1.05, 1.0], [1.0, 1.0], [0.9, 1.55], [0.5, 2.05], [0, 2.25]], 10, "#c9a15e", { gloss: 0.3 }); }
    k.lod(1);
    for (const [z, yaw] of [[-G / 2 - 0.14, Math.PI], [G / 2 + 0.14, 0]] as const) k.sign(0, F + 4.75, z, 7.6, 1.15, { ar: "مرسى الكوت", en: "Al Kout Marina", style: "plate", bg: "#5a2226", fg: "#f3dfae" }, { night: 0.85, yaw });
    // (lanterns in it, benches at its ends, urns by the way in)
    for (const x of [-9, 0, 9]) { const y = F + (x ? 3.5 : 4.4); k.beam(x, F + (x ? 4.5 : 6), 0, x, y, 0, 0.04, DARK); k.cyl(x, y - 0.6, 0, 0.32, 0.6, "#ffdc9c", { seg: 8, night: 1 }); k.lampLight(c.life.lamps, x, y - 0.4, 0); }
    for (const x of [-9.6, 9.6]) { k.place(x, F, 0, x < 0 ? Math.PI / 2 : -Math.PI / 2, () => props.bench(k)); hang(k, c.life, "sit", x, 0, x < 0 ? Math.PI / 2 : -Math.PI / 2, 2, 1, F); }
    for (const x of [-4.6, 4.6]) urn(k, x, F, -G / 2 - 0.75, 1.0, POT, 60 + Math.round(x));
    hang(k, c.life, "stroll", 0, 0, 0, 5, 2.6, F);
    k.lod(0);
    // a step up to it from the bank, and the stair down to the walk
    const by = Math.max(...[-10, -5, 0, 5, 10].map(x => c.ground(MARINA.gate[0] + x * Math.cos(MARINA.gateYaw) - 6.9 * Math.sin(MARINA.gateYaw), MARINA.gate[1] - x * Math.sin(MARINA.gateYaw) - 6.9 * Math.cos(MARINA.gateYaw))));
    k.box(0, by - 1.2, -G / 2 - 1.7, W + 3, 1.2 + (F - by) / 2, 0.8, "#c9c1b0", { grain: "stone" }); k.solid(0, -G / 2 - 1.7, W + 3, 0.8, by - 1.2, by + (F - by) / 2);
    k.place(0, 0, G / 2 + 1.2, 0, () => steps(k, 9, F, D, 9, 0.3, "#c9c1b0", "#a89f8c"));
    deck(k, box4(-4.6, G / 2 + 1.2, 4.6, G / 2 + 4.4), D - 0.02, S - 1.2, "#b9ad95", COPE, "slab");
    for (const [a, b] of [[-W / 2 - 1.2, -4.8], [4.8, W / 2 + 1.2]] as const) chained(k, [a, G / 2 + 0.85], [b, G / 2 + 0.85], F, 4);
  });
  yield;
}

// ---- the mall across the road, its hotel, and the bridge ---------------------------------------------------------------------------

/** a stretch of glazed front `L` long looking +z: floors of glass between white fins, a canopy over the pavement */
function glassFront(k: Kit, L: number, y0: number, y1: number, floors: number, o: { fin?: number; canopy?: boolean; glass?: string } = {}): void {
  const fh = (y1 - y0) / floors, n = Math.max(1, Math.round(L / (o.fin ?? 3)));
  k.lod(0);
  k.quad([0, y0, 0], [L, y0, 0], [L, y1, 0], [0, y1, 0], o.glass ?? "#6f97a8", { gloss: 0.9, night: 0.45 });
  k.lod(1);
  for (let f = 1; f <= floors; f++) k.box(L / 2, y0 + f * fh - 0.35, 0.12, L, 0.5, 0.36, "#e9ebe8");
  for (let i = 0; i <= n; i++) k.box(L * i / n, y0, 0.16, 0.14, y1 - y0, 0.34, "#f1f2ee");
  if (o.canopy) { k.lod(0); k.box(L / 2, y0 + 4.4, 1.7, L, 0.3, 3.4, "#dfe2df"); }
  k.lod(0);
}
function* mall(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const life = c.life, r = KOUT_MALL, gy = (p: P2) => c.ground(p[0], p[1]), LO = Math.min(...r.map(gy)) - 1.5, T = 17.5, WHITE = "#e8e6df", GREY = "#b9bcbb";
  mass(k, r, LO, T - 0.6, "#cfcfc9", 10, 0.2);
  yield;
  // round the outline: the glazed bow along the coast road, white panels round the rest
  const front = (i: number): boolean => { const a = r[i]!, b = r[(i + 1) % r.length]!; return Math.max(a[0], b[0]) > -205 && (a[1] + b[1]) / 2 < 230; };
  eachEdge(k, r, 0, (L, i) => {
    const foot = front(i) ? 0.4 : 3;
    k.quad([0, LO, 0], [L, LO, 0], [L, foot, 0], [0, foot, 0], "#8d9092");
    if (front(i)) glassFront(k, L, foot, T, 4, { canopy: true });
    else {
      k.quad([0, 3, 0], [L, 3, 0], [L, T, 0], [0, T, 0], WHITE);
      k.lod(1);
      for (let x = 6; x < L; x += 6) k.box(x, 3, 0.02, 0.08, T - 3, 0.06, "#cfcfc8");
      for (const y of [8, 13]) k.box(L / 2, y, 0.02, L, 0.08, 0.06, "#cfcfc8");
      if (L > 30) { k.box(L / 2, 0.4, 0.1, Math.min(L - 8, 60), 4.2, 0.2, "#50616b", { night: 0.55, gloss: 0.7 }); k.box(L / 2, 4.7, 1.2, Math.min(L - 6, 62), 0.25, 2.4, "#dfe2df"); }
      k.lod(0);
    }
    coping(k, L, T, "#f2f1ec", 0.6, 0.35, 0.8);
  });
  yield;
  // the board over the way in, the doors
  onWall(k, [-175.6, 201.7], [-179.8, 167.2], 0, L => {
    k.lod(0); k.box(L / 2, 0.2, 1.6, 12, 5.4, 3.2, "#6b2a2d"); k.quad([L / 2 - 4.6, 0.2, 3.24], [L / 2 + 4.6, 0.2, 3.24], [L / 2 + 4.6, 4.4, 3.24], [L / 2 - 4.6, 4.4, 3.24], "#ffe9c2", { night: 0.85, gloss: 0.7 });
    // (four pairs of glass doors in dark frames, a lintel over them)
    k.lod(1); k.box(L / 2, 2.75, 3.27, 9.2, 0.16, 0.1, "#3a2b28"); for (let i = 0; i <= 8; i++) k.box(L / 2 - 4.6 + i * 1.15, 0.2, 3.27, i % 2 ? 0.06 : 0.14, i % 2 ? 2.55 : 4.2, 0.1, "#3a2b28"); k.lod(2); for (let i = 0; i < 8; i++) k.box(L / 2 - 4.6 + (i + (i % 2 ? 0.14 : 0.86)) * 1.15, 1.0, 3.34, 0.05, 0.9, 0.06, "#d8d2c4", { gloss: 0.7 }); k.lod(0);
    k.solid(L / 2, 1.6, 12, 3.2, -1, 5.6);
    k.lod(1); k.sign(L / 2, 10.2, 0.6, 15, 3.4, { ar: "الكوت مول", en: "Al Kout Mall", style: "shop", bg: "#6b2a2d", fg: "#ffffff" }, { night: 1 });
    hang(k, life, "enter", L / 2, 4.2, Math.PI, 10, 3, gy([-172, 184]));
    k.lod(0);
  });
  // the great oval hall over it: a tilted screen of green and yellow fins round a white drum and its roof
  const O = { x: -268, z: 200 }, oval = (rx: number, rz: number): P2[] => Array.from({ length: 40 }, (_, i) => { const a = i / 40 * TAU; return [O.x + Math.sin(a) * rx, O.z + Math.cos(a) * rz] as P2; });
  k.lod(0);
  ringWall(k, oval(35, 35), T - 0.6, 26, "#efeee8"); ringFill(k, oval(35, 35), 26, "#d9d8d1");
  ringWall(k, oval(22, 22), 26, 28.6, "#f5f4ef"); ringFill(k, oval(22, 22), 28.6, "#e6e5de");
  yield;
  k.lod(1);
  for (let i = 0; i < 120; i++) {
    const a = i / 120 * TAU, tilt = 24.6 + 3.2 * Math.cos(a - 1.2), R0 = 39, x = O.x + Math.sin(a) * R0, z = O.z + Math.cos(a) * R0, w = 1.1;
    k.quad([x - Math.cos(a) * w, tilt - 5.4, z + Math.sin(a) * w], [x + Math.cos(a) * w, tilt - 5.4, z - Math.sin(a) * w], [x + Math.cos(a) * w * 1.0 + Math.sin(a) * 1.6, tilt, z - Math.sin(a) * w + Math.cos(a) * 1.6], [x - Math.cos(a) * w + Math.sin(a) * 1.6, tilt, z + Math.sin(a) * w + Math.cos(a) * 1.6], i % 3 === 0 ? "#cdbf3a" : i % 3 === 1 ? "#a9b33f" : "#ddd27a", { both: true, night: 0.25 });
  }
  k.lod(0);
  for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; k.beam(O.x + Math.sin(a) * 35, 21, O.z + Math.cos(a) * 35, O.x + Math.sin(a) * 39, 21, O.z + Math.cos(a) * 39, 0.35, "#c9ccca"); }
  yield;
  // the dark curved roof over the street inside the front, the drum of the ramp, the cinemas' tall white box
  vault(k, [-208, 122], [-203, 158], 13, T - 0.5, 4.4, { rib: 6, seg: 8, col: "#4d6472", glow: 0.35, gloss: 0.8 }); vault(k, [-203, 158], [-198, 212], 13, T - 0.5, 4.4, { rib: 6, seg: 8, col: "#4d6472", glow: 0.35, gloss: 0.8 });
  turned(k, -335, T - 0.6, 170, [[15, 0], [15, 5]], 24, GREY); ringFill(k, ngon(-335, 170, 15, 24), T + 4.4, "#8f9294");
  turned(k, -335, T + 4.4, 170, [[6, 0], [6, 2.4]], 16, "#dcdcd6"); ringFill(k, ngon(-335, 170, 6, 16), T + 6.8, "#b9bab6");
  yield;
  const cine: P2[] = [[-262, 268], [-248, 330], [-202, 354], [-191, 352], [-186.5, 262]];
  ringWall(k, cine, T - 0.6, 25.5, "#f0efea"); ringFill(k, cine, 25.5, "#d8d7d0");
  eachEdge(k, cine, 25.5, L => { k.box(L / 2, 0, -0.2, L, 0.5, 0.7, "#fbfaf6"); });
  onWall(k, cine[3]!, cine[4]!, 0, L => { k.lod(1); k.sign(L - 16, 19.4, 0.2, 16, 3.6, { ar: "سينما", en: "CINEMA", style: "shop", bg: "#1f5c48", fg: "#ffffff" }, { night: 0.95 }); k.lod(0); });
  yield;
  k.lod(1);
  for (let i = 0; i < 26; i++) { const x = -375 + (i * 37) % 180, z = 130 + (i * 61) % 200; if (Math.hypot(x - O.x, z - O.z) > 44 && Math.hypot(x + 335, z - 170) > 19 && inRing(x, z, r) && inRing(x + 5, z + 4, r) && !inRing(x, z, cine) && x < -215) k.box(x, T - 0.6, z, 4.4, 2.0, 3, "#aeb1b0"); }
  k.lod(0);
  yield* hotel(k, c);
}
/** the hotel over its corner: two towers of brown brick with balconies, a wall of blue glass between them, fifteen floors */
function* hotel(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const FL = 3.55, N = 15, BRICK = "#a5683f", LO = c.ground(-400, 235) - 2;
  const at = (x: number, z: number, w: number, d: number, yaw: number, fn: () => void): void => k.place(x, 0, z, yaw, () => { k.solid(0, 0, w, d, LO, N * FL); fn(); });
  const yaw = Math.PI * 0.232;
  for (const [x, z] of [[-391, 207], [-427.4, 232.2]] as const) {
    at(x, z, 17, 24, yaw, () => {
      const ring = box4(-8.5, -12, 8.5, 12);
      k.lod(0);
      ringWall(k, ring, LO, N * FL, BRICK); ringFill(k, ring, N * FL, "#9a8f7c");
      // its crown: corner piers standing open over the roof
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * 6.6, N * FL, sz * 10, 3.6, 5.4, 3.6, BRICK);
      k.box(0, N * FL + 5.4, 0, 18.4, 1.0, 25.4, "#c9a071");
      eachEdge(k, ring, 0, L => {
        const n = Math.round(L / 4.2);
        for (let f = 1; f < N; f++) for (let i = 0; i < n; i++) {
          const x0 = L * (i + 0.5) / n, y = f * FL + 0.9;
          k.lod(0); k.quad([x0 - 0.95, y, 0.03], [x0 + 0.95, y, 0.03], [x0 + 0.95, y + 1.9, 0.03], [x0 - 0.95, y + 1.9, 0.03], "#33454f", { night: (f * 7 + i * 3) % 5 < 2 ? 0.7 : 0.15, gloss: 0.8 });
        }
        k.lod(1);
        for (const f of [3, 8, 13]) k.box(L / 2, f * FL, 0.1, L, 0.4, 0.3, "#d8b98a");
        k.lod(0);
      });
    });
    yield;
  }
  at(-409.2, 219.6, 27, 17, yaw, () => {
    const ring = box4(-13.5, -8.5, 13.5, 8.5), h = N * FL - 3;
    k.lod(0);
    ringWall(k, ring, LO, h, "#3f7fa6", { gloss: 0.95, night: 0.25 }); ringFill(k, ring, h, "#8c9294");
    k.lod(1);
    for (const e of [0, 2]) onWall(k, ring[e === 0 ? 1 : 3]!, ring[e === 0 ? 2 : 0]!, 0, L => { for (let f = 1; f < N; f++) k.box(L / 2, f * FL, 0.05, L, 0.16, 0.14, "#8fb4c8"); for (let i = 1; i < 9; i++) k.box(L * i / 9, 0, 0.05, 0.12, h, 0.12, "#8fb4c8"); });
    k.box(0, h, 0, 24, 3.4, 10, "#c9c6bc"); k.lod(0);
  });
  yield;
}
/** the glazed bridge from the mall over the coast road, down into its round pavilion by the waterfront */
function* skybridge(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const F = c.ground(-130, 122) + 6.6, pts: P2[] = [[-183, 154], [-160, 140], [-135, 124], [-112, 108], [-94, 97]], P: P2 = [-85, 92], W = 4.6;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!;
    onWall(k, a, b, F, L => {
      k.lod(0);
      k.box(L / 2, -0.7, 0, L + 0.8, 0.7, W, "#dfe2df"); k.solid(L / 2, 0, L + 0.8, W, -0.7, 0);
      for (const s of [-1, 1]) { k.quad([s > 0 ? 0 : L, 0.0, s * W / 2], [s > 0 ? L : 0, 0.0, s * W / 2], [s > 0 ? L : 0, 2.7, s * W / 2], [s > 0 ? 0 : L, 2.7, s * W / 2], "#9cc0cf", { both: true, gloss: 0.9, night: 0.4 }); k.solid(L / 2, s * W / 2, L, 0.16, 0, 2.8); }
      k.lod(1);
      for (let x = 0; x <= L; x += L / Math.round(L / 3)) for (const s of [-1, 1]) k.box(x, 0, s * (W / 2 + 0.06), 0.14, 2.9, 0.14, "#eef0ee");
      k.lod(0);
    });
    k.place(0, 0, 0, 0, () => vault(k, a, b, W + 1.2, F + 2.7, 1.5, { rib: 3, seg: 6, col: "#2f7fb0", glow: 0.25, ends: i === 0 || i === pts.length - 2 }));
    // (a pier under each joint, where it's clear of the road)
    if (i > 0 && !c.onRoad(a[0], a[1], 2.2)) { k.lod(0); k.cyl(a[0], c.ground(a[0], a[1]) - 1, a[1], 0.7, F - 0.7 - c.ground(a[0], a[1]) + 1, "#d5d7d3", { seg: 10 }); k.solid(a[0], a[1], 1.3, 1.3, -3, F - 0.7); }
    yield;
  }
  // the pavilion: glass all round under a shallow blue cone, the stair up from the pavement
  const g = c.ground(P[0], P[1]), ring = ngon(P[0], P[1], 9.6, 20);
  k.lod(0);
  ringWall(k, ring, F - 0.7, F, "#dfe2df"); ringFill(k, ring, F + 0.01, "#cfc9bb"); ringFill(k, ring, F - 0.7, "#c9ccca", { down: true, night: 0.3 });
  k.solid(P[0], P[1], 13.4, 18, F - 0.7, F + 0.01); k.solid(P[0], P[1], 18, 13.4, F - 0.7, F + 0.01);
  ringWall(k, ring, F, F + 3.4, "#a3c6d4", { both: true, gloss: 0.9, night: 0.4 }, i => i > 1 && i !== 14 && i !== 15);
  turned(k, P[0], F + 3.4, P[1], [[11, 0], [11, 0.35], [2, 2.6], [0.1, 3.4]], 20, "#2f7fb0", { night: 0.1 });
  turned(k, P[0], F + 3.38, P[1], [[0.2, 0], [11, 0]], 20, "#e6e8e5", { night: 0.3 });
  k.lod(1);
  for (let i = 0; i < 20; i++) { const [x, z] = ring[i]!; if (i % 2) k.box(x, F, z, 0.18, 3.4, 0.18, "#eef0ee"); }
  for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU, x = P[0] + Math.sin(a) * 7, z = P[1] + Math.cos(a) * 7; if (Math.abs(x - P[0]) > 3 || z < P[1]) { k.lod(0); k.cyl(x, g - 1, z, 0.5, F - g + 0.3, "#d5d7d3", { seg: 10 }); k.solid(x, z, 0.9, 0.9, g - 1, F); } }
  k.lampLight(c.life.lamps, P[0], F + 3, P[1]);
  yield;
  // (the stair: down to the south from its rim, a landing half way)
  k.place(P[0] + 1.5, 0, P[1] + 9.2, 0.16, () => {
    const mid = (F + g) / 2;
    steps(k, 3.4, F, mid, 12, 0.34, "#cfcabd", "#b3ada0");
    k.box(0, mid - 0.3, 12 * 0.34 + 0.6, 3.4, 0.3, 1.9, "#cfcabd"); k.solid(0, 12 * 0.34 + 0.6, 3.4, 1.9, g - 0.5, mid);
    k.place(0, 0, 12 * 0.34 + 1.55, 0, () => steps(k, 3.4, mid, g + 0.05, 12, 0.34, "#cfcabd", "#b3ada0"));
    k.lod(1);
    for (const s of [-1, 1]) { k.beam(s * 1.75, F + 1, 0, s * 1.75, mid + 1, 4.1, 0.08, "#8f9496"); k.beam(s * 1.75, mid + 1, 4.1, s * 1.75, mid + 1, 5.6, 0.08, "#8f9496"); k.beam(s * 1.75, mid + 1, 5.6, s * 1.75, g + 1, 9.8, 0.08, "#8f9496"); }
    k.lod(0);
  });
}

/** the lawns and the turf of a site that needs nothing else (kept for the plots round the bigger ones) */
export const lawn = (k: Kit, c: SiteCtx, r: readonly P2[], col = "#6d9247"): void => turf(k, c, r, col, 0.06, 14);

export const SOUTH_BUILDERS: Record<string, Builder> = {
  koutFront: kout, koutWing, koutFish: fishMarket, koutMarina: marina, koutMall: mall, koutBridge: skybridge,
  ...KOUT_GROUNDS_BUILDERS, ...SEIF_BUILDERS, ...AHMADI_BUILDERS,
};
void sector;
