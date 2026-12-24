/**
 * Real-size Kuwait's further landmarks, built (sitesExtra.ts says where): the Amricani Cultural
 * Centre, the Maritime Museum's dhows, the Museum of Modern Art, Dickson House, the Mirror House,
 * Bait Al-Othman, the brutalist souqs, the zoo, the musical fountain, the Kuwait Sports Club's
 * stadium, the yacht club, the Sabah Al-Ahmad reserve's gate and the Mutla Ridge overlook. Each draws
 * in its site's own frame (its middle at 0, its front along +z), real metres, as siteBuilders.ts's do;
 * what it needs of the ground it asks `c`. References: docs/heritage.md.
 */
import { craft } from "../kit/lib/boats";
import * as THREE from "three";
import { rng, type Kit, type Shape } from "../kit/Kit";
import * as places from "../kit/lib/places";
import * as props from "../kit/lib/props";
import * as shops from "../kit/lib/commerce";
import * as desert from "../kit/lib/desert";
import * as H from "../kit/lib/heritage";
import type { Life } from "../kit/lib/places";
import type { Hangout } from "../kuwait/metro/hangouts";
import type { SiteCtx } from "./siteBuilders";
import { FOUNTAIN_POOL, GREEN_ARM, GREEN_BODY, GREEN_HULL } from "./sitesExtra";
import { inPoly, type P2 } from "./sites";
import { SEA_CITY_WATER } from "./seaCityWater";
import { flatRoof } from "../kit/lib/roofs";
import { plantJet } from "../env/Jets";
import { parked } from "../traffic/vehicles";
import { causewaySpan } from "./siteCauseway";
import { shaheedMuseums } from "./siteShaheed";
import { asccCentre, scientificCentre } from "./siteSalmiya";
import { saduHouseReal } from "./siteHeritage";

type Builder = (k: Kit, c: SiteCtx) => void | Generator<void, void, unknown>;
const TAU = Math.PI * 2, HALF = Math.PI / 2;

const DARK = "#2a2c30", WOOD = "#6e4728", WOOD_DARK = "#4a2f1c", WHITE = "#f4f2ec", WARM = "#ffd9a0", GLASS = "#7fa3b8",
  PAVE = "#d6ccb6", LAWN = "#6f9448", STONE = "#e6dccb", MUD = "#c39a6c", MUD_DARK = "#a97f55", WATER = "#2f8fa8", STEEL = "#9aa3a8";

// ---- small shared parts ----------------------------------------------------------------------------

/** a flat patch facing up: centre x, z; width, depth; at height y */
export function flat(k: Kit, x: number, z: number, w: number, d: number, col: string, y = 0.03, o?: Shape): void {
  k.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], col, o);
}

/** a flat shape facing up (an outline its middle sees all of), at height y */
export function fan(k: Kit, pts: readonly P2[], y: number, col: string, o?: Shape): void {
  let cx = 0, cz = 0;
  for (const [x, z] of pts) { cx += x; cz += z; }
  cx /= pts.length; cz /= pts.length;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    const up = (a[1] - cz) * (b[0] - cx) - (a[0] - cx) * (b[1] - cz) > 0;
    if (up) k.tri([cx, y, cz], [a[0], y, a[1]], [b[0], y, b[1]], col, o);
    else k.tri([cx, y, cz], [b[0], y, b[1]], [a[0], y, a[1]], col, o);
  }
}

/** the ground of a patch, as the terrain has it (n × n quads, `lift` over it, cut finer where it bends) */
export function groundPatch(k: Kit, c: SiteCtx, x0: number, z0: number, x1: number, z1: number, n: number, col: string, lift = 0.06): void {
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const a = x0 + (x1 - x0) * i / n, b = x0 + (x1 - x0) * (i + 1) / n, p = z0 + (z1 - z0) * j / n, q = z0 + (z1 - z0) * (j + 1) / n;
    laid(k, c, a, p, b, q, lift, col, undefined, 3);
  }
}
/**
 * One flat of ground cover from (a, p) to (b, q), `lift` over the ground at its corners. Where the ground
 * between them would come up through it, it's cut in four (`fine` times at the most).
 */
export function laid(k: Kit, c: SiteCtx, a: number, p: number, b: number, q: number, lift: number, col: string, o?: Shape, fine = 2): void {
  const g = c.ground, m = (a + b) / 2, n = (p + q) / 2, ap = g(a, p), bp = g(b, p), bq = g(b, q), aq = g(a, q);
  if (fine > 0 && b - a > 2.5) {
    const over = Math.max(g(m, n) - Math.min(ap + bq, bp + aq) / 2, g(m, p) - (ap + bp) / 2, g(m, q) - (aq + bq) / 2, g(a, n) - (ap + aq) / 2, g(b, n) - (bp + bq) / 2);
    if (over > lift * 0.7) { for (const [x0, x1] of [[a, m], [m, b]] as const) for (const [z0, z1] of [[p, n], [n, q]] as const) laid(k, c, x0, z0, x1, z1, lift, col, o, fine - 1); return; }
  }
  k.quad([a, aq + lift, q], [b, bq + lift, q], [b, bp + lift, p], [a, ap + lift, p], col, o);
}

/** a wall from (ax, az) to (bx, bz): `h` high, `t` thick, standing on y; solid unless told not */
export function wall(k: Kit, ax: number, az: number, bx: number, bz: number, h: number, t: number, col: string, y = 0, solid = true, o?: Shape): void {
  const L = Math.hypot(bx - ax, bz - az);
  if (L < 0.05) return;
  k.place((ax + bx) / 2, y, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), () => {
    k.box(0, 0, 0, L, h, t, col, o);
    if (solid) k.solid(0, 0, L, t, 0, h);
  });
}

/** a garden lamp: a post and a glowing lantern `h` high */
export function lamp(k: Kit, life: Life, x: number, z: number, h = 4.2, y = 0, col = "#3b3f44"): void {
  k.lod(1);
  k.cyl(x, y, z, 0.07, h, col, { seg: 5, caps: false });
  k.box(x, y + h, z, 0.36, 0.5, 0.36, "#fff0cf", { night: 1 });
  k.box(x, y + h + 0.5, z, 0.46, 0.1, 0.46, col);
  k.lampLight(life.lamps, x, y + h + 0.2, z);
}

/** somewhere people gather, at (x, z) of the current frame */
export function hang(k: Kit, life: Life, kind: Hangout["kind"], x: number, z: number, turn = 0, room = 1, r = 1.2, y = 0): void {
  const p = k.toWorld(x, y, z);
  life.hangouts.push({ kind, x: p.x, y: p.y, z: p.z, heading: k.yaw + turn, r, room });
}

export function palm(k: Kit, x: number, z: number, h: number, seed: number, y = 0): void {
  k.place(x, y, z, 0, () => props.datePalm(k, h, seed));
}
export function tree(k: Kit, x: number, z: number, seed: number, kind: "shade" | "garden" | "tamarisk" = "shade", y = 0): void {
  k.place(x, y, z, 0, () => props.shadeTree(k, seed, kind));
}

/** a free-standing name board on two posts, facing +z */
export function plaque(k: Kit, x: number, z: number, w: number, text: { ar: string; en: string }, bg = "#3d2a1c", fg = "#f2e6c8", y = 0): void {
  k.lod(1);
  for (const s of [-1, 1]) k.box(x + s * (w / 2 - 0.1), y, z - 0.05, 0.14, 1.5, 0.14, DARK);
  k.sign(x, y + 1.0, z, w, w * 0.32, { ...text, style: "plate", bg, fg }, { night: 0.35, double: true });
}

/**
 * A row of round arches on a face looking +z, from x0 to x1 at depth z: `n` bays, piers `p` wide,
 * from y up to y + h (the arches' crowns `lintel` under the top), in `col`; the openings are left
 * open (what's behind shows through).
 */
function arcade(k: Kit, x0: number, x1: number, y: number, h: number, z: number, n: number, p: number, col: string, t = 0.5, lintel = 0.5): void {
  const bw = (x1 - x0) / n, r = (bw - p) / 2, spring = y + h - lintel - r, top = y + h, SEG = 6;
  for (let i = 0; i <= n; i++) {
    const x = x0 + i * bw, w = i === 0 || i === n ? p / 2 : p, cx = i === 0 ? x + p / 4 : i === n ? x - p / 4 : x;
    k.box(cx, y, z - t / 2, w, h, t, col);
  }
  for (let i = 0; i < n; i++) {
    const m = x0 + (i + 0.5) * bw;
    for (let j = 0; j < SEG; j++) {
      const a0 = Math.PI - j / SEG * Math.PI, a1 = Math.PI - (j + 1) / SEG * Math.PI;
      const p0: [number, number] = [m + Math.cos(a0) * r, spring + Math.sin(a0) * r], p1: [number, number] = [m + Math.cos(a1) * r, spring + Math.sin(a1) * r];
      for (const [zz, s] of [[z, 1], [z - t, -1]] as const) {
        if (s > 0) k.quad([p0[0], p0[1], zz], [p1[0], p1[1], zz], [p1[0], top, zz], [p0[0], top, zz], col);
        else k.quad([p1[0], p1[1], zz], [p0[0], p0[1], zz], [p0[0], top, zz], [p1[0], top, zz], col);
      }
      // the arch's soffit
      k.quad([p1[0], p1[1], z], [p0[0], p0[1], z], [p0[0], p0[1], z - t], [p1[0], p1[1], z - t], col);
    }
  }
}

/** a balustrade of turned posts and a rail, along x from x0 to x1 at depth z, standing on y */
function balustrade(k: Kit, x0: number, x1: number, y: number, z: number, col: string, h = 1.0, gap = 0.45): void {
  k.box((x0 + x1) / 2, y + h - 0.08, z, x1 - x0, 0.1, 0.16, col);
  k.box((x0 + x1) / 2, y + 0.12, z, x1 - x0, 0.08, 0.12, col);
  for (let x = x0 + gap / 2; x < x1; x += gap) k.box(x, y + 0.16, z, 0.07, h - 0.24, 0.07, col);
}

/** a door (or a window, raised) of boards on a face looking +z */
function door(k: Kit, x: number, y: number, z: number, w: number, h: number, col: string, frame = "#e9e2d2"): void {
  k.box(x, y, z + 0.02, w + 0.3, h + 0.2, 0.06, frame);
  k.box(x, y, z + 0.06, w, h, 0.05, col);
  k.box(x, y + h * 0.5, z + 0.1, w, 0.05, 0.03, WOOD_DARK);
}

// ---- Dar al-Athar al-Islamiyyah: the Amricani Cultural Centre ------------------------------------------

/**
 * The Amricani Cultural Centre (Dar al-Athar al-Islamiyyah) on the Gulf Road, lot 80 × 62: the old
 * American Mission hospital (1911–13, steel and concrete where the town was mud brick), restored as a
 * museum of Islamic art. The men's hospital, the museum now: two storeys of sand-coloured plaster
 * behind deep verandahs of round arches on both floors, wooden balustrades above, green-shuttered
 * doors in the walls behind, a flat roof with a plain parapet. The women's hospital, the offices and
 * library, a smaller block of the same at the side, its arcade on the garden. A low compound wall
 * with its gate on the road, a garden of palms and lawns between.
 */
function amricani(k: Kit, c: SiteCtx): void {
  const life = c.life, W = 80, D = 62, PL = "#dcc59b", PL_DARK = "#c9b085", SH = "#3f6658", r = rng(1913);
  k.lod(0);
  groundPatch(k, c, -W / 2, -D / 2, W / 2, D / 2, 4, PAVE, 0.04);
  flat(k, -18, 16, 24, 16, LAWN, c.ground(-18, 16) + 0.08);
  flat(k, 6, 18, 14, 12, LAWN, c.ground(6, 18) + 0.08);
  // the compound wall, its gate on the road
  const cw = (ax: number, az: number, bx: number, bz: number) => wall(k, ax, az, bx, bz, 2.2, 0.45, PL_DARK, Math.min(c.ground(ax, az), c.ground(bx, bz)));
  cw(-W / 2 + 0.5, D / 2 - 0.5, -4, D / 2 - 0.5); cw(4, D / 2 - 0.5, W / 2 - 0.5, D / 2 - 0.5);
  cw(-W / 2 + 0.5, -D / 2 + 0.5, -W / 2 + 0.5, D / 2 - 0.5); cw(W / 2 - 0.5, -D / 2 + 0.5, W / 2 - 0.5, D / 2 - 0.5); cw(-W / 2 + 0.5, -D / 2 + 0.5, W / 2 - 0.5, -D / 2 + 0.5);
  for (const s of [-1, 1]) { k.box(s * 4.4, c.ground(s * 4.4, D / 2), D / 2 - 0.5, 1.1, 3.4, 1.1, PL); k.solid(s * 4.4, D / 2 - 0.5, 1.1, 1.1, 0, 3.4); }

  /** one hospital block: `w` × `d`, its verandahs on +z, two floors */
  const block = (w: number, d: number, bays: number) => {
    const F = 4.6, V = 3.2, z1 = d / 2, zb = z1 - V;
    k.lod(0);
    // the building behind its verandahs, the floors' slabs, the roof and its parapet
    k.box(0, 0, -V / 2, w, F * 2, d - V, PL);
    k.solid(0, -V / 2, w, d - V, 0, F * 2 + 1);
    k.box(0, F - 0.3, z1 - V / 2, w, 0.35, V, PL_DARK);
    k.box(0, F * 2 - 0.1, 0, w + 0.3, 0.4, d + 0.3, PL_DARK);
    k.box(0, F * 2 + 0.3, z1 - 0.15, w + 0.3, 0.8, 0.3, PL);
    k.box(0, F * 2 + 0.3, -d / 2 + 0.15, w + 0.3, 0.8, 0.3, PL);
    for (const s of [-1, 1]) k.box(s * (w / 2), F * 2 + 0.3, 0, 0.3, 0.8, d, PL);
    k.solid(0, z1 - V / 2, w, V, F - 0.3, F + 0.05);
    k.lod(1);
    // the arcades, the ground floor's and the first floor's, and its balustrade between the piers
    arcade(k, -w / 2, w / 2, 0, F - 0.3, z1, bays, 0.9, PL, 0.6, 0.55);
    arcade(k, -w / 2, w / 2, F + 0.05, F - 0.25, z1, bays, 0.9, PL, 0.6, 0.45);
    balustrade(k, -w / 2 + 0.5, w / 2 - 0.5, F + 0.05, z1 - 0.3, "#efe6d2", 0.95, 0.35);
    // the ends of the verandahs, closed
    for (const s of [-1, 1]) k.box(s * (w / 2 - 0.3), 0, z1 - V / 2, 0.6, F * 2 - 0.1, V, PL);
    // the doors and shutters in the walls behind, a door to a bay
    const bw = w / bays;
    for (let i = 0; i < bays; i++) for (let f = 0; f < 2; f++) {
      const x = -w / 2 + (i + 0.5) * bw;
      door(k, x, f * F + 0.15, zb, 1.2, 2.6, SH, "#efe6d2");
      if (r() < 0.35) k.box(x, f * F + 0.9, zb + 0.09, 0.9, 1.3, 0.02, WARM, { night: 0.6 });
    }
    // windows down the back and the ends
    for (let i = 0; i < bays; i++) for (let f = 0; f < 2; f++) k.box(-w / 2 + (i + 0.5) * bw, f * F + 1.4, -d / 2 - 0.04, 1.0, 1.7, 0.08, SH);
    for (const s of [-1, 1]) for (let f = 0; f < 2; f++) k.box(s * (w / 2 + 0.04), f * F + 1.4, -V / 2, 0.08, 1.7, 1.0, SH);
    k.lod(2);
    // the steps up to the verandah, the lamps hung in its arches
    k.box(0, 0, z1 + 0.6, 4, 0.18, 1.2, PL_DARK);
    for (let i = 0; i < bays; i += 2) k.box(-w / 2 + (i + 0.5) * bw, F - 1.0, z1 - V / 2, 0.3, 0.4, 0.3, "#fff0cf", { night: 1 });
  };
  // the men's hospital, the museum: looking out over the garden to the road
  k.place(-4, c.ground(-4, -12), -12, 0, () => block(48, 16, 11));
  // the women's hospital, the offices and the library: its arcade on the garden
  k.place(28, c.ground(28, 8), 8, -HALF, () => block(22, 13, 5));
  // the garden: palms along the walks, the fountain, benches, lamps
  k.lod(1);
  const fy = c.ground(-6, 14);
  k.cyl(-6, fy, 14, 2.6, 0.55, STONE, { seg: 12 });
  k.cyl(-6, fy + 0.5, 14, 2.3, 0.04, WATER, { seg: 12, gloss: 0.85 });
  k.cyl(-6, fy + 0.5, 14, 0.25, 1.4, STONE, { seg: 6 });
  k.solid(-6, 14, 4.6, 4.6, 0, 0.55);
  k.lod(0);
  for (let i = 0; i < 6; i++) { palm(k, -34 + i * 6.2, 6, 7 + r() * 3, 1911 + i, c.ground(-34 + i * 6.2, 6)); }
  for (const z of [16, 26]) palm(k, 16, z, 8, 1930 + z, c.ground(16, z));
  for (let i = 0; i < 5; i++) palm(k, -34 + i * 15, 27.5, 6 + r() * 2.5, 1940 + i, c.ground(-34 + i * 15, 27.5));
  for (const [x, z] of [[-30, 22], [-12, 24], [10, 24], [-30, 10], [0, 8]] as const) lamp(k, life, x, z, 3.6, c.ground(x, z));
  k.lod(2);
  for (const [x, z, a] of [[-12, 14, HALF], [0, 14, -HALF], [-18, 9, 0]] as const) k.place(x, c.ground(x, z), z, a, () => props.bench(k));
  k.place(-10, c.ground(-10, D / 2 + 1.5), D / 2 + 1.5, 0, () => plaque(k, 0, 0, 4.6, { ar: "دار الآثار الإسلامية - المركز الثقافي الأمريكاني", en: "Dar al-Athar al-Islamiyyah - Amricani Cultural Centre" }, "#2f4a3e", "#f1e8d0"));
  hang(k, life, "stroll", -10, 16, 0, 6, 10, fy);
  hang(k, life, "sit", -12, 14, HALF, 2, 1, fy);
  hang(k, life, "browse", -4, 1, Math.PI, 4, 6, c.ground(-4, 1));
}

// ---- the Kuwait Maritime Museum -----------------------------------------------------------------------

/**
 * The Maritime Museum in Sharq, lot 52 × 72: its yard of pink pavers, and dry-docked in it on their
 * timber cradles, bows to the sea, the three great wooden dhows the museum is known by (two ocean-going
 * booms nearly 40 m long and a smaller one), their masts raked forward; anchors, a cannon, coils of
 * rope and the pearl-divers' stones about them, and at the yard's north end the low gallery of models,
 * charts and tools, its name over the door.
 */
function maritime(k: Kit, c: SiteCtx): void {
  const life = c.life, W = 52, D = 72, y0 = c.ground(0, 0);
  k.lod(0);
  groundPatch(k, c, -W / 2, -D / 2, W / 2, D / 2, 4, "#c99a83", 0.05);
  // the dhows on their cradles: a boom's keel ~1 m under its waterline (props.dhow, 17 m, scaled up)
  const dhow = (x: number, z: number, s: number, yaw: number) => {
    const g = c.ground(x, z), lift = 1.1 * s + 0.6;
    k.place(x, g, z, 0, () => {
      k.lod(0);
      for (let i = -2; i <= 2; i++) {
        k.box(0, 0, i * 3.4 * s, 2.6 * s, 0.6, 0.5, WOOD_DARK);
        k.beam(-1.2 * s, 0.6, i * 3.4 * s, -0.6 * s, lift + 0.6 * s * (1 - Math.abs(i) * 0.2), i * 3.4 * s, 0.3, WOOD);
        k.beam(1.2 * s, 0.6, i * 3.4 * s, 0.6 * s, lift + 0.6 * s * (1 - Math.abs(i) * 0.2), i * 3.4 * s, 0.3, WOOD);
      }
      k.box(0, 0, 0, 0.6, lift - 0.4 * s, 14 * s, WOOD_DARK);
      k.solid(0, 0, 3.6 * s, 15 * s, 0, lift + 2.4 * s);
      k.place(0, lift, 0, yaw, () => props.dhow(k), s);
    });
  };
  dhow(-11, 4, 2.2, -HALF);
  dhow(10, 0, 2.0, -HALF);
  dhow(4, -26, 1.15, -HALF + 0.25);
  // the gallery at the north end of the yard
  k.lod(0);
  const gz = -D / 2 + 6, gy = c.ground(-12, gz);
  k.box(-12, gy, gz, 26, 5.4, 10, "#e6d8bb");
  k.solid(-12, gz, 26, 10, gy, gy + 5.4);
  k.box(-12, gy + 5.4, gz, 26.6, 0.5, 10.6, "#cdbd9c");
  k.lod(1);
  for (let i = 0; i < 6; i++) k.place(-23 + i * 4.4, gy, gz + 5.01, 0, () => { k.box(0, 0.9, 0, 1.6, 2.6, 0.06, "#2f4f6f", { night: 0.5 }); k.box(0, 3.5, 0, 1.6, 0.25, 0.1, WOOD); });
  door(k, -12, gy, gz + 5, 2.4, 3, WOOD);
  k.sign(-12, gy + 4.0, gz + 5.12, 9, 1.1, { ar: "المتحف البحري", en: "Maritime Museum", style: "plate", bg: "#1d3f5f", fg: "#f4ead8" }, { night: 0.5 });
  // anchors, a cannon, rope, the divers' stones, the lamps
  k.lod(2);
  for (const [x, z] of [[-20, 22], [18, 24]] as const) k.place(x, c.ground(x, z), z, 0.6, () => {
    k.box(0, 0, 0, 0.25, 3.2, 0.25, "#3a3836");
    k.beam(-1.2, 0.5, 0, 0, 0.1, 0, 0.22, "#3a3836"); k.beam(1.2, 0.5, 0, 0, 0.1, 0, 0.22, "#3a3836");
    k.box(0, 2.8, 0, 1.6, 0.18, 0.22, "#3a3836");
    k.solid(0, 0, 2.4, 0.4, 0, 3.2);
  });
  k.place(20, c.ground(20, -10), -10, 0.3, () => { k.cyl(0, 0.6, 0, 0.22, 2.4, "#2d2c2a", { axis: "z", seg: 8 }); k.cyl(-0.6, 0, 0.4, 0.5, 0.12, WOOD, { axis: "x", seg: 8 }); k.cyl(0.6, 0, 0.4, 0.5, 0.12, WOOD, { axis: "x", seg: 8 }); });
  for (let i = 0; i < 4; i++) k.cyl(-20 + i * 1.3, c.ground(-20, -14), -14, 0.5, 0.3, "#b79a66", { seg: 8 });
  for (let i = 0; i < 6; i++) k.cyl(-16 + i * 0.6, c.ground(-16, -18), -18, 0.18, 0.2, "#5d5a55", { seg: 6 });
  k.lod(1);
  for (const [x, z] of [[-24, 30], [24, 30], [-24, -10], [24, -20]] as const) lamp(k, life, x, z, 4.2, c.ground(x, z));
  k.place(22, c.ground(22, 33), 33, -HALF, () => plaque(k, 0, 0, 3.8, { ar: "المتحف البحري الكويتي", en: "Kuwait Maritime Museum" }, "#1d3f5f", "#f4ead8"));
  hang(k, life, "stroll", 0, 10, 0, 8, 14, y0);
  hang(k, life, "browse", -11, 22, Math.PI, 3, 2, c.ground(-11, 22));
  hang(k, life, "browse", -12, gz + 7, Math.PI, 3, 2, gy);
}

// ---- the Museum of Modern Art: the old Sharqiya school ------------------------------------------------

/**
 * The Museum of Modern Art on the Gulf Road in Sharq, lot 41 × 67: the Sharqiya School of 1938–39,
 * one of the first schools of the town, restored in 2003 as the gallery. A single storey of cream
 * plaster round a long courtyard, the classrooms opening onto a riwaq of round arches on all four
 * sides of it, a parapet with small stepped merlons, the entrance under a taller block with a deep
 * arched porch on the road; sculptures on the lawn in front.
 */
function moma(k: Kit, c: SiteCtx): void {
  const life = c.life, W = 41, D = 67, PL = "#e7d6b0", PL_DARK = "#d2bf96", H1 = 5.0, RD = 7, AR = 2.6, y0 = c.ground(0, 0);
  k.lod(0);
  groundPatch(k, c, -W / 2, -D / 2, W / 2, D / 2, 3, PAVE, 0.04);
  k.place(0, y0, 0, 0, () => {
    const x0 = -W / 2 + 1, x1 = W / 2 - 1, z0 = -D / 2 + 1, z1 = D / 2 - 6;
    // the four ranges of rooms round the courtyard
    k.lod(0);
    for (const [cx, cz, w, d] of [[0, z0 + RD / 2, x1 - x0, RD], [0, z1 - RD / 2, x1 - x0, RD], [x0 + RD / 2, (z0 + z1) / 2, RD, z1 - z0 - 2 * RD], [x1 - RD / 2, (z0 + z1) / 2, RD, z1 - z0 - 2 * RD]] as const) {
      k.box(cx, 0, cz, w, H1, d, PL);
      k.solid(cx, cz, w, d, 0, H1);
    }
    // the riwaq round the courtyard: its roof, its arcades
    const ix0 = x0 + RD, ix1 = x1 - RD, iz0 = z0 + RD, iz1 = z1 - RD;
    k.box(0, H1 - 0.45, iz1 - AR / 2, ix1 - ix0, 0.45, AR, PL_DARK);
    k.box(0, H1 - 0.45, iz0 + AR / 2, ix1 - ix0, 0.45, AR, PL_DARK);
    for (const s of [-1, 1]) k.box(s * ((ix1 - ix0) / 2 - AR / 2), H1 - 0.45, (iz0 + iz1) / 2, AR, 0.45, iz1 - iz0 - 2 * AR, PL_DARK);
    flat(k, 0, (iz0 + iz1) / 2, ix1 - ix0 - 2 * AR, iz1 - iz0 - 2 * AR, "#cdbf9f", 0.06);
    // the porch block on the road
    k.box(0, 0, z1 + 2.5, 12, 7.6, 5, PL);
    k.solid(0, z1 + 2.5, 12, 5, 0, 7.6);
    k.lod(1);
    const iw = ix1 - ix0 - 2 * AR, id = iz1 - iz0 - 2 * AR;
    k.place(0, 0, iz1 - AR, 0, () => arcade(k, -iw / 2, iw / 2, 0, H1 - 0.45, 0, 5, 0.6, PL, 0.45, 0.4));
    k.place(0, 0, iz0 + AR, Math.PI, () => arcade(k, -iw / 2, iw / 2, 0, H1 - 0.45, 0, 5, 0.6, PL, 0.45, 0.4));
    for (const s of [-1, 1]) k.place(s * (iw / 2), 0, (iz0 + iz1) / 2, s * -HALF, () => arcade(k, -id / 2, id / 2, 0, H1 - 0.45, 0, 10, 0.6, PL, 0.45, 0.4));
    // the classroom doors on the riwaq, the street windows with their wooden grilles
    for (let i = 0; i < 8; i++) { const z = iz0 + 2 + i * (iz1 - iz0 - 4) / 7; for (const s of [-1, 1]) k.place(s * (ix1 - ix0) / 2, 0, z, s * -HALF, () => door(k, 0, 0, 0, 1.2, 2.5, "#5a3d27")); }
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) k.place(s * (W / 2 - 1), 0, z0 + 4 + i * 6, s * HALF, () => { k.box(0, 1.4, 0.03, 1.3, 1.9, 0.06, "#4b3a2a"); for (let j = 0; j < 4; j++) k.box(-0.45 + j * 0.3, 1.4, 0.08, 0.06, 1.9, 0.04, WOOD); });
    // the porch: its great arch, the doors behind it, the name over it, the parapets' merlons
    k.place(0, 0, z1 + 5, 0, () => {
      arcade(k, -6, 6, 0, 7.6, 0, 1, 4.8, PL, 1.6, 0.9);
      door(k, 0, 0, -1.6, 2.6, 3.6, "#4b3021");
    });
    k.box(0, 0, z1 + 5.6, 13, 0.15, 1.6, PL_DARK);
    k.lod(2);
    const merlons = (ax: number, az: number, bx: number, bz: number, y: number) => {
      const L = Math.hypot(bx - ax, bz - az), n = Math.floor(L / 1.1);
      k.place((ax + bx) / 2, y, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), () => {
        for (let i = 0; i < n; i++) { const x = -L / 2 + (i + 0.5) * L / n; k.box(x, 0, 0, 0.55, 0.45, 0.5, PL); k.box(x, 0.45, 0, 0.3, 0.2, 0.5, PL); }
      });
    };
    merlons(x0, z1, -6, z1, H1); merlons(6, z1, x1, z1, H1); merlons(x0, z0, x1, z0, H1); merlons(x0, z0, x0, z1, H1); merlons(x1, z0, x1, z1, H1);
    merlons(-6, z1 + 5, 6, z1 + 5, 7.6);
    k.lod(1);
    k.sign(0, 5.9, z1 + 5.1, 8, 1.0, { ar: "متحف الفن الحديث", en: "Museum of Modern Art", style: "plate", bg: "#6b4a30", fg: "#f4ead8" }, { night: 0.4 });
    // the courtyard's trees; sculptures on the lawn in front
    k.lod(0);
    for (const z of [-14, -2, 10]) tree(k, 0, z, 1938 + z, "garden");
    k.lod(1);
    flat(k, -12, z1 + 3, 12, 6, LAWN, 0.07);
    flat(k, 12, z1 + 3, 12, 6, LAWN, 0.07);
    k.place(-12, 0, z1 + 3, 0.4, () => { k.box(0, 0, 0, 1.4, 0.5, 1.4, STONE); k.cyl(0, 0.5, 0, 0.5, 2.6, "#8a3b2a", { top: 0.05, seg: 4 }); k.ball(0, 3.6, 0, 0.6, "#c9a23a", { seg: 8 }); k.solid(0, 0, 1.4, 1.4, 0, 3); });
    k.place(12, 0, z1 + 3, -0.3, () => { k.box(0, 0, 0, 1.4, 0.5, 1.4, STONE); for (let i = 0; i < 4; i++) k.box(0, 0.5 + i * 0.7, 0, 1.2 - i * 0.2, 0.6, 0.4, i % 2 ? "#2f5f8a" : "#e3e0d6", { yaw: i * 0.5 }); k.solid(0, 0, 1.4, 1.4, 0, 3.3); });
    for (const x of [-18, 18]) lamp(k, life, x, z1 + 5, 3.4);
    hang(k, life, "browse", 0, 0, 0, 6, 8);
    hang(k, life, "chat", -10, z1 + 6, 0, 3, 1.2);
  });
}

// ---- Dickson House --------------------------------------------------------------------------------------

/**
 * Dickson House on the Gulf Road, lot 47 × 50: the house of the British Political Agency (built in
 * the 1870s for a merchant, the Agency's from 1904; H.R.P. Dickson lived here from 1929 and Dame
 * Violet Dickson until 1990). A modest two-storey white house with blue trim in the manner of the
 * Agency houses of India: the offices below, the Dicksons' rooms above behind a deep verandah of
 * blue wooden posts and rails along the sea front, carried round its east end (added in the 1930s);
 * blue doors and shutters; a flat roof behind a plain parapet with the flagpole. Behind it the
 * courtyard and its single-storey rooms inside a white wall.
 */
function dickson(k: Kit, c: SiteCtx): void {
  const life = c.life, W = 47, D = 50, BLUE = "#2b6c9e", BLUE_DARK = "#1f4f78", WH = "#f3f0e7", WH_SHADE = "#e3ded2", y0 = c.ground(0, 6);
  k.lod(0);
  groundPatch(k, c, -W / 2, -D / 2, W / 2, D / 2, 4, "#d9cfba", 0.04);
  k.place(0, y0, 0, 0, () => {
    // the house along the front, its verandah over the sea front and round the east end
    const hw = 30, hd = 12, hz = 12, F = 4.4, V = 3.2, x0 = -hw / 2 - 4;
    k.lod(0);
    k.box(x0 + hw / 2, 0, hz, hw, F * 2, hd, WH);
    k.solid(x0 + hw / 2, hz, hw, hd, 0, F * 2 + 0.8);
    k.box(x0 + hw / 2 + V / 2, F * 2, hz + V / 2, hw + V + 0.4, 0.3, hd + V + 0.4, WH_SHADE);
    k.box(x0 + hw / 2, F * 2 + 0.3, hz + hd / 2 - 0.1, hw, 0.7, 0.2, WH);
    // the verandah's floor over the ground floor's porch, its roof the house's eaves
    k.box(x0 + hw / 2, F - 0.25, hz + hd / 2 + V / 2, hw, 0.25, V, WH_SHADE);
    k.box(x0 + hw + V / 2, F - 0.25, hz + V / 2, V, 0.25, hd + V, WH_SHADE);
    k.solid(x0 + hw / 2, hz + hd / 2 + V / 2, hw, V, F - 0.25, F);
    k.lod(1);
    // the blue posts and rails
    for (let x = x0 + 0.2; x <= x0 + hw + V; x += 2.6) {
      k.box(x, 0, hz + hd / 2 + V - 0.15, 0.25, F - 0.25, 0.25, BLUE);
      k.box(x, F, hz + hd / 2 + V - 0.15, 0.22, F - 0.1, 0.22, BLUE);
    }
    for (let z = hz - hd / 2 + 0.2; z < hz + hd / 2 + V; z += 2.6) {
      k.box(x0 + hw + V - 0.15, 0, z, 0.25, F - 0.25, 0.25, BLUE);
      k.box(x0 + hw + V - 0.15, F, z, 0.22, F - 0.1, 0.22, BLUE);
    }
    k.place(0, 0, hz + hd / 2 + V - 0.15, 0, () => balustrade(k, x0, x0 + hw + V, F, 0, BLUE, 1.0, 0.3));
    k.place(x0 + hw + V - 0.15, 0, hz + V / 2, -HALF, () => balustrade(k, -(hd + V) / 2, (hd + V) / 2, F, 0, BLUE, 1.0, 0.3));
    k.box(x0 + (hw + V) / 2, F * 2 - 0.5, hz + hd / 2 + V - 0.15, hw + V, 0.35, 0.18, BLUE_DARK);
    // the doors and shutters, below and above; the stair up from the courtyard
    for (let i = 0; i < 8; i++) for (let f = 0; f < 2; f++) {
      const x = x0 + 2 + i * (hw - 4) / 7;
      k.place(x, f * F + 0.1, hz + hd / 2, 0, () => {
        door(k, 0, 0, 0, 1.1, 2.6, f && i % 3 === 1 ? "#3f86b8" : BLUE, WH);
        k.box(-0.85, 0.2, 0.06, 0.5, 2.2, 0.05, BLUE_DARK); k.box(0.85, 0.2, 0.06, 0.5, 2.2, 0.05, BLUE_DARK);
      });
    }
    for (let i = 0; i < 4; i++) for (let f = 0; f < 2; f++) k.place(x0 + hw, f * F + 1.2, hz - hd / 2 + 2 + i * 2.6, HALF, () => k.box(0, 0, 0.03, 0.9, 1.5, 0.06, BLUE));
    for (let i = 0; i < 7; i++) for (let f = 0; f < 2; f++) k.place(x0 + 2 + i * (hw - 4) / 6, f * F + 1.2, hz - hd / 2, Math.PI, () => k.box(0, 0, 0.03, 0.9, 1.5, 0.06, BLUE));
    for (let i = 0; i < 9; i++) k.box(x0 - 0.9, i * F / 9, hz - hd / 2 + 1.5 + i * 0.5, 1.6, 0.2, 0.5, WH_SHADE);
    // a lantern in the verandah, lit at night, and a warm room or two
    for (let x = x0 + 4; x < x0 + hw; x += 8) k.box(x, F * 2 - 1.1, hz + hd / 2 + 1.5, 0.3, 0.45, 0.3, "#fff0cf", { night: 1 });
    k.box(x0 + 8, F + 1.0, hz + hd / 2 + 0.09, 1.0, 1.5, 0.02, WARM, { night: 0.7 });
    // the courtyard behind: its wall, the rooms along it, the well, a tree
    k.lod(0);
    const cz0 = -D / 2 + 1, cz1 = hz - hd / 2;
    wall(k, -W / 2 + 1, cz0, W / 2 - 1, cz0, 3.2, 0.5, WH);
    wall(k, -W / 2 + 1, cz0, -W / 2 + 1, hz + hd / 2, 3.2, 0.5, WH);
    wall(k, W / 2 - 1, cz0, W / 2 - 1, cz1, 3.2, 0.5, WH);
    k.box(-W / 2 + 4.5, 0, (cz0 + cz1) / 2, 6, 3.6, cz1 - cz0 - 1, WH_SHADE);
    k.solid(-W / 2 + 4.5, (cz0 + cz1) / 2, 6, cz1 - cz0 - 1, 0, 3.6);
    k.box(6, 0, cz0 + 3.5, 24, 3.6, 6, WH_SHADE);
    k.solid(6, cz0 + 3.5, 24, 6, 0, 3.6);
    k.lod(1);
    for (let i = 0; i < 5; i++) k.place(-4 + i * 4.6, 0, cz0 + 6.5, 0, () => door(k, 0, 0, 0, 1.0, 2.3, BLUE, WH));
    k.cyl(4, 0, -6, 0.9, 0.8, WH_SHADE, { seg: 10 });
    k.cyl(4, 0.75, -6, 0.75, 0.05, "#20303a", { seg: 10 });
    tree(k, 10, -6, 1904, "garden");
    // the flagpole on the roof, the plaque on the road
    k.place(x0 + hw - 3, F * 2 + 0.3, hz, 0, () => props.flagpole(k, 8));
    k.lod(1);
    k.place(10, 0, D / 2 - 1, 0, () => plaque(k, 0, 0, 4, { ar: "بيت ديكسون الثقافي", en: "Dickson House Cultural Centre" }, BLUE_DARK, "#f4f0e6"));
    for (const x of [-16, 4, 18]) lamp(k, life, x, D / 2 - 3, 3.6);
    k.lod(0);
    for (const x of [-20, 20]) palm(k, x, D / 2 - 4, 7, 1929 + x);
    hang(k, life, "browse", 0, hz + hd / 2 + 2, Math.PI, 3, 4);
    hang(k, life, "chat", 4, -4, 0, 3, 1.2);
  });
}

// ---- the Mirror House ------------------------------------------------------------------------------------

/**
 * The Mirror House in Qadsiya, lot 30 × 26: the home of the artist Lidia Al-Qattan and her husband
 * Khalifa, which she spent forty years (from 1966) covering inside and out in mosaics of cut mirror.
 * A two-storey villa whose every face, the garden wall too, glitters with small mirror tiles in
 * swirls and suns and stars, tinted here and there blue, gold and rose; mirror balls and sculptures in
 * the garden; the street door of carved wood.
 */
function mirror(k: Kit, c: SiteCtx): void {
  const life = c.life, W = 30, D = 26, y0 = c.ground(0, 0), r = rng(1966);
  const SILVER = "#cfd9e0", MIR: Shape = { gloss: 0.95 };
  const tints = ["#dfe8ef", "#c3d0da", "#e9eef2", "#b9cbe0", "#e8d9a8", "#e6c6c6", "#a9bfd6", "#f2f4f5"];
  k.lod(0);
  groundPatch(k, c, -W / 2, -D / 2, W / 2, D / 2, 2, "#cfc6b4", 0.04);
  k.place(0, y0, 0, 0, () => {
    const hw = 18, hd = 13, hz = -3, F = 3.6, top = F * 2 + 0.9;
    k.lod(0);
    // the villa, its upper floor set back over a terrace; the garden wall round the lot
    k.box(0, 0, hz, hw, F, hd, SILVER, MIR);
    k.box(-1.5, F, hz - 1, hw - 3, F + 0.9, hd - 2, SILVER, MIR);
    k.solid(0, hz, hw, hd, 0, F);
    k.solid(-1.5, hz - 1, hw - 3, hd - 2, F, top);
    const gw = (ax: number, az: number, bx: number, bz: number) => wall(k, ax, az, bx, bz, 2.4, 0.35, SILVER, 0, true, MIR);
    gw(-W / 2 + 0.3, D / 2 - 0.3, -1.6, D / 2 - 0.3); gw(1.6, D / 2 - 0.3, W / 2 - 0.3, D / 2 - 0.3);
    gw(-W / 2 + 0.3, -D / 2 + 0.3, W / 2 - 0.3, -D / 2 + 0.3); gw(-W / 2 + 0.3, -D / 2 + 0.3, -W / 2 + 0.3, D / 2 - 0.3); gw(W / 2 - 0.3, -D / 2 + 0.3, W / 2 - 0.3, D / 2 - 0.3);
    // the mosaic: small tiles over every face, in rings round a sun on the front
    k.lod(1);
    const mosaic = (x0: number, x1: number, y0f: number, y1f: number, z: number, sx: number, sy: number) => {
      const s = 0.62;
      for (let x = x0 + s / 2; x < x1 - s / 3; x += s) for (let y = y0f + s / 2; y < y1f - s / 3; y += s) {
        const d = Math.hypot(x - sx, y - sy), ring = Math.floor(d / 0.9);
        const col = d < 1.0 ? "#ecd27a" : ring % 3 === 0 ? tints[(ring + Math.floor(Math.atan2(y - sy, x - sx) * 4)) & 7]! : tints[Math.floor(r() * 4)]!;
        const tilt = (r() - 0.5) * 0.04;
        k.quad([x - s * 0.45, y - s * 0.45, z + tilt], [x + s * 0.45, y - s * 0.45, z - tilt], [x + s * 0.45, y + s * 0.45, z + tilt], [x - s * 0.45, y + s * 0.45, z - tilt], col, { gloss: 0.9 + r() * 0.1 });
      }
    };
    k.place(0, 0, hz + hd / 2 + 0.02, 0, () => mosaic(-hw / 2, hw / 2, 0, F, 0, 3, 2));
    k.place(-1.5, 0, hz - 1 + (hd - 2) / 2 + 0.02, 0, () => mosaic(-(hw - 3) / 2, (hw - 3) / 2, F, top, 0, -2, F + 2));
    for (const s of [-1, 1]) k.place(s * (hw / 2 + 0.02), 0, hz, s * HALF, () => mosaic(-hd / 2, hd / 2, 0, F, 0, 0, F * 0.6));
    k.place(0, 0, hz - hd / 2 - 0.02, Math.PI, () => mosaic(-hw / 2, hw / 2, 0, F, 0, 0, 2));
    k.place(0, 0, D / 2 - 0.3 + 0.2, 0, () => { mosaic(-W / 2 + 0.3, -1.6, 0, 2.4, 0, -8, 1.2); mosaic(1.6, W / 2 - 0.3, 0, 2.4, 0, 8, 1.2); });
    // stars of gold over the upper floor; the carved door; the windows
    for (let i = 0; i < 5; i++) {
      const x = -hw / 2 + 2 + i * 3.4, y = F + F - 0.4, z = hz - 1 + (hd - 2) / 2 + 0.06;
      for (let j = 0; j < 4; j++) { const a = j / 4 * Math.PI; k.quad([x - Math.cos(a) * 0.5, y - Math.sin(a) * 0.5, z], [x + Math.sin(a) * 0.08, y - Math.cos(a) * 0.08, z], [x + Math.cos(a) * 0.5, y + Math.sin(a) * 0.5, z], [x - Math.sin(a) * 0.08, y + Math.cos(a) * 0.08, z], "#e9c55a", { gloss: 0.9 }); }
    }
    door(k, 0, 0, D / 2 - 0.1, 2.4, 2.3, "#5a3a22", "#c9b07a");
    for (const x of [-6, 6]) k.box(x, 1.0, hz + hd / 2 + 0.06, 1.6, 1.6, 0.04, "#2c3e4c", { night: 0.6, gloss: 0.6 });
    k.box(0, 0.05, hz + hd / 2 + 0.06, 2, 2.4, 0.05, "#5a3a22");
    // the garden: mirror balls on plinths, a sculpture, palms, a lamp at the gate
    k.lod(2);
    for (const [x, z, rr] of [[-9, 7, 0.7], [-5, 9, 0.5], [9, 8, 0.8], [11, -8, 0.6]] as const) {
      k.box(x, 0, z, 0.9, 0.7, 0.9, SILVER, MIR);
      k.ball(x, 0.7 + rr, z, rr, "#e8eef2", { seg: 10, gloss: 1 });
      k.solid(x, z, 0.9, 0.9, 0, 0.7 + rr * 2);
    }
    k.place(5, 0, 8, 0.5, () => { for (let i = 0; i < 3; i++) k.ball(0, 0.5 + i * 0.9, 0, 0.55 - i * 0.12, tints[i * 2]!, { seg: 8, gloss: 0.95 }); });
    k.lod(0);
    palm(k, -11, 9, 6.5, 1966); palm(k, 12, 3, 7, 2006);
    lamp(k, life, -2.2, D / 2 + 0.6, 2.8);
    k.lod(1);
    k.sign(5, 1.2, D / 2 + 0.02, 3.2, 0.7, { ar: "بيت المرايا", en: "Mirror House", style: "plate", bg: "#cfd9e0", fg: "#2c3e4c" }, { night: 0.3 });
    hang(k, life, "browse", 0, D / 2 + 1.5, Math.PI, 3, 1.6);
    hang(k, life, "chat", -2, 6, 0, 3, 1);
  });
}

// ---- Bait Al-Othman -------------------------------------------------------------------------------------

/**
 * Bait Al-Othman in Hawalli, lot 92 × 68: the Al-Othman family's house of about 1940, its courtyards
 * kept and its rooms made into museums (the Kuwaiti House, the Drama Museum, the Heritage Hall, the
 * old souq, the Journey of Life) over nearly a hectare. Walls of mud plaster with stepped parapets and
 * palm-trunk beam ends, a great double door of studded teak in the gateway, round the main courtyard
 * (al-housh) the diwaniya, the muqallat and the rooms, a wooden balcony on the upper rooms; the
 * replica souq's lane of little shops with wooden shutters and awnings; the Heritage Hall with its
 * pitched roof of red tiles at the back.
 */
function* othman(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const life = c.life, W = 92, D = 68, y0 = c.ground(0, 0), r = rng(1940);
  k.lod(0);
  groundPatch(k, c, -W / 2, -D / 2, W / 2, D / 2, 4, "#c8ab83", 0.05);
  yield;
  k.place(0, y0, 0, 0, () => {
    const H1 = 5.2, T = 0.8, x0 = -W / 2 + 1, x1 = W / 2 - 1, z0 = -D / 2 + 1, z1 = D / 2 - 1, GATE = 4;
    // the outer walls, the gateway in the front one
    k.lod(0);
    wall(k, x0, z0, x1, z0, H1, T, MUD); wall(k, x0, z0, x0, z1, H1, T, MUD); wall(k, x1, z0, x1, z1, H1, T, MUD);
    wall(k, x0, z1, -GATE / 2 - 1.5, z1, H1, T, MUD); wall(k, GATE / 2 + 1.5, z1, x1, z1, H1, T, MUD);
    for (const s of [-1, 1]) { k.box(s * (GATE / 2 + 0.75), 0, z1, 1.5, H1 + 2.2, T + 0.8, MUD_DARK); k.solid(s * (GATE / 2 + 0.75), z1, 1.5, T + 0.8, 0, H1 + 2.2); }
    k.box(0, 4.0, z1, GATE, H1 + 2.2 - 4.0, T + 0.8, MUD_DARK);
    // rooms along the walls inside, round the main courtyard (the front half) and the back ones
    const RD = 5.5, RH = 4.4;
    k.box(x0 + RD / 2 + T / 2, 0, 0, RD, RH, D - 2 - T, MUD_DARK); k.solid(x0 + RD / 2 + T / 2, 0, RD, D - 2 - T, 0, RH);
    k.box(x1 - RD / 2 - T / 2, 0, -10, RD, RH, D - 22, MUD_DARK); k.solid(x1 - RD / 2 - T / 2, -10, RD, D - 22, 0, RH);
    for (const s of [-1, 1]) { k.box(s * (GATE / 2 + 9), 0, z1 - RD / 2 - T / 2, 14, RH, RD, MUD_DARK); k.solid(s * (GATE / 2 + 9), z1 - RD / 2 - T / 2, 14, RD, 0, RH); }
    // the house's upper rooms over the back of the main courtyard, their wooden balcony
    k.box(-8, 0, -2, 34, RH * 2 - 0.4, 9, MUD);
    k.solid(-8, -2, 34, 9, 0, RH * 2 - 0.4);
    // the Heritage Hall at the back right, its pitched roof of red tiles
    k.box(28, 0, -22, 26, 6.2, 18, "#d9c4a0");
    k.solid(28, -22, 26, 18, 0, 6.2);
    k.roof(28, 6.2, -22, 18.6, 3.2, 26.6, "#b5643a", { yaw: HALF, gable: "#d9c4a0" });
    k.lod(1);
    // the gate's studded doors, swung open; its lintel of palm trunks
    for (const s of [-1, 1]) k.place(s * GATE / 2, 0, z1 - 0.4, s * -1.2, () => {
      k.box(-s * GATE / 4, 0, 0, GATE / 2, 3.9, 0.18, WOOD);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) k.box(-s * (0.35 + i * 0.6), 0.4 + j * 0.6, 0.1, 0.08, 0.08, 0.04, "#2b2118");
    });
    for (let i = 0; i < 7; i++) k.cyl(-GATE / 2 - 1.2 + i * (GATE + 2.4) / 6, 4.05, z1 + T / 2 + 0.4, 0.12, 0.5, "#5b3c25", { seg: 5, axis: "z" });
    k.sign(0, H1 + 0.4, z1 + T / 2 + 0.42, 6.4, 1.1, { ar: "متحف بيت العثمان", en: "Bait Al-Othman Museum", style: "plate", bg: "#5a3a22", fg: "#f2e6c8" }, { night: 0.4 });
    // the balcony on the upper rooms, on the courtyard, of dark wood with a lattice
    k.place(-8, 0, 2.5, 0, () => {
      k.box(0, RH - 0.2, 0.9, 20, 0.2, 1.8, WOOD_DARK);
      balustrade(k, -10, 10, RH, 1.75, WOOD, 1.0, 0.25);
      for (let x = -10; x <= 10; x += 2.5) k.box(x, RH, 1.75, 0.16, 2.6, 0.16, WOOD_DARK);
      k.box(0, RH + 2.6, 0.9, 20.4, 0.18, 2.2, WOOD_DARK);
      for (let i = 0; i < 6; i++) door(k, -8 + i * 3.2, RH, 0, 1.2, 2.3, WOOD_DARK, MUD_DARK);
      for (let i = 0; i < 6; i++) door(k, -8 + i * 3.2, 0, 0, 1.3, 2.5, WOOD, MUD_DARK);
    });
    // the rooms' doors on the courtyard
    for (let z = -26; z < 28; z += 5) k.place(x0 + RD + T / 2, 0, z, HALF, () => door(k, 0, 0, 0, 1.1, 2.3, WOOD, MUD_DARK));
    for (let z = -32; z < 20; z += 5.2) k.place(x1 - RD - T / 2, 0, z, -HALF, () => door(k, 0, 0, 0, 1.1, 2.3, WOOD, MUD_DARK));
    // the souq's lane: little shops along the left of the second courtyard, their shutters and awnings
    k.place(-22, 0, -24, 0, () => {
      for (let i = 0; i < 8; i++) {
        const x = -14 + i * 4;
        k.lod(0);
        k.box(x, 0, -3, 3.8, 3.6, 5, MUD_DARK);
        k.solid(x, -3, 3.8, 5, 0, 3.6);
        k.lod(1);
        k.box(x, 0, -0.45, 2.8, 2.5, 0.08, r() < 0.5 ? WOOD : "#7c5a37");
        k.quad([x - 1.9, 3.0, -0.5], [x + 1.9, 3.0, -0.5], [x + 1.9, 2.5, 1.4], [x - 1.9, 2.5, 1.4], ["#b98a4f", "#9f3f2d", "#d8c38f"][i % 3]!, { both: true });
        k.box(x, 2.6, -0.4, 0.3, 0.4, 0.3, WARM, { night: 0.9 });
        k.lampLight(life.lamps, x, 2.6, -0.3);
      }
      hang(k, life, "browse", 0, 3, Math.PI, 6, 10);
    });
    // the crenellations along the walls' tops, the beam ends under them
    k.lod(2);
    const crest = (ax: number, az: number, bx: number, bz: number) => {
      const L = Math.hypot(bx - ax, bz - az), n = Math.floor(L / 1.3);
      k.place((ax + bx) / 2, H1, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), () => {
        for (let i = 0; i < n; i++) {
          const x = -L / 2 + (i + 0.5) * L / n;
          k.box(x, 0, 0, 0.7, 0.5, T, MUD); k.box(x, 0.5, 0, 0.36, 0.3, T, MUD);
          if (i % 2 === 0) k.cyl(x, -0.8, T / 2, 0.09, 0.5, "#5b3c25", { seg: 4, axis: "z" });
        }
      });
    };
    crest(x0, z0, x1, z0); crest(x0, z1, x0, z0); crest(x1, z0, x1, z1); crest(x0, z1, -GATE / 2 - 1.5, z1); crest(GATE / 2 + 1.5, z1, x1, z1);
    // the courtyards' palms, the well, the lamps; the lawn by the gate
    k.lod(0);
    for (const [x, z] of [[-24, 18], [8, 20], [22, 14], [-6, -30], [10, -32]] as const) palm(k, x, z, 6 + r() * 3, 1940 + x);
    k.lod(1);
    k.cyl(14, 0, 8, 1.2, 0.8, MUD, { seg: 10, caps: false });
    k.cyl(14, 0.75, 8, 1.0, 0.05, "#20303a", { seg: 10 });
    for (const s of [-1, 1]) k.box(14 + s * 1.05, 0.8, 8, 0.12, 1.6, 0.12, WOOD);
    k.box(14, 2.4, 8, 2.3, 0.12, 0.12, WOOD);
    k.solid(14, 8, 2.4, 2.4, 0, 0.8);
    for (const [x, z] of [[-14, 16], [6, 14], [-4, -18], [24, -6], [-6, z1 + 2]] as const) lamp(k, life, x, z, 3.6);
    hang(k, life, "stroll", 0, 14, 0, 8, 12);
    hang(k, life, "chat", 14, 10, Math.PI, 3, 1.2);
    hang(k, life, "wait", 0, z1 + 3, Math.PI, 3, 2);
  });
}

// ---- the brutalist souqs -----------------------------------------------------------------------------

const SOUQ_NAMES: Record<string, { ar: string; en: string }> = {
  "souq-kuwait": { ar: "سوق الكويت", en: "Souq Al-Kuwait" },
  "souq-maseel": { ar: "سوق المسيل", en: "Souq Al-Maseel" },
  "souq-watiya": { ar: "سوق الوطية", en: "Souq Al-Wataniya" },
};

/** a 1970s souq of the old town (commerce.brutalistSouq) on its outline, its name over its arcade, a few cars by its ramp */
function souqBlock(k: Kit, c: SiteCtx): void {
  const s = c.site, name = SOUQ_NAMES[s.id] ?? { ar: "سوق", en: s.name };
  shops.brutalistSouq(k, s.w!, s.d!, s.seed ?? 1, name);
  hang(k, c.life, "browse", 0, s.d! / 2 - 1, Math.PI, 8, s.w! * 0.3);
  k.lod(1);
  for (const x of [-s.w! * 0.3, 0, s.w! * 0.3]) lamp(k, c.life, x, s.d! / 2 + 0.2, 5.2);
}

// ---- the Kuwait Zoo ---------------------------------------------------------------------------------------

/** a giraffe, its head ~5 m up, facing +x */
function giraffe(k: Kit, seed: number): void {
  const r = rng(seed), hide = "#c98a3e", spot = "#7a4a22", lean = 0.2 + r() * 0.2;
  for (const [x, z] of [[-0.8, -0.35], [-0.8, 0.35], [0.8, -0.35], [0.8, 0.35]] as const) k.box(x, 0, z, 0.16, 1.8, 0.16, hide);
  k.box(0, 1.8, 0, 2.1, 0.9, 0.9, hide);
  k.box(0.2, 2.72, 0.46, 0.5, 0.4, 0.02, spot); k.box(-0.5, 2.3, -0.46, 0.5, 0.4, 0.02, spot);
  k.beam(0.9, 2.4, 0, 0.9 + lean * 2, 4.6, 0, 0.34, hide);
  k.box(1.1 + lean * 2, 4.5, 0, 0.75, 0.32, 0.3, hide);
  k.box(0.85 + lean * 2, 4.85, 0, 0.06, 0.25, 0.06, spot);
}
/** an elephant, 3 m at the shoulder, facing +x */
function elephant(k: Kit): void {
  const g = "#8b8580";
  for (const [x, z] of [[-1.1, -0.6], [-1.1, 0.6], [1.0, -0.6], [1.0, 0.6]] as const) k.cyl(x, 0, z, 0.32, 1.6, g, { seg: 6 });
  k.box(0, 1.4, 0, 3.2, 1.7, 1.9, g);
  k.box(1.9, 1.9, 0, 1.1, 1.1, 1.3, g);
  k.beam(2.4, 1.9, 0, 2.6, 0.3, 0, 0.3, g);
  for (const s of [-1, 1]) k.box(1.7, 1.9, s * 0.8, 0.8, 1.1, 0.08, "#7d7772");
}
/** a big cat lying in the sun (a lion, a tiger), 2 m long, facing +x */
function bigCat(k: Kit, col: string): void {
  k.box(0, 0, 0, 1.6, 0.55, 0.7, col);
  k.box(0.95, 0.15, 0, 0.5, 0.55, 0.5, col);
  k.beam(-0.8, 0.2, 0, -1.6, 0.05, 0.3, 0.12, col);
}
/** a gazelle or an oryx, facing +x */
function antelope(k: Kit, col: string, horns: number): void {
  for (const [x, z] of [[-0.45, -0.15], [-0.45, 0.15], [0.45, -0.15], [0.45, 0.15]] as const) k.box(x, 0, z, 0.07, 0.75, 0.07, col);
  k.box(0, 0.7, 0, 1.15, 0.45, 0.4, col);
  k.beam(0.5, 0.9, 0, 0.72, 1.3, 0, 0.16, col);
  k.box(0.78, 1.22, 0, 0.32, 0.18, 0.16, col);
  if (horns) for (const s of [-1, 1]) k.beam(0.7, 1.35, s * 0.05, 0.7 - horns * 0.25, 1.35 + horns, s * 0.06, 0.04, "#2a2522");
}
/** a flamingo, standing */
function flamingo(k: Kit): void {
  k.box(0, 0, 0, 0.04, 0.8, 0.04, "#e07a8a");
  k.box(0, 0.8, 0, 0.55, 0.28, 0.26, "#f19bab");
  k.beam(0.2, 0.95, 0, 0.3, 1.45, 0, 0.06, "#f19bab");
}

/**
 * The Kuwait Zoo in Omariya, by the airport road, about 30 hectares: a green island of old trees
 * (eucalyptus, acacias, tamarisks, date palms) inside a railing, its gate of arches on the car park,
 * the paths winding between the animals' yards — the giraffes, the elephants, the big cats behind
 * their moat, the gazelles and oryx, the camels, the bears' rocks — the lake in the middle with its
 * island and its flamingos, the aviary's dome, kiosks and shaded benches.
 */
function* zoo(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const life = c.life, W = 296, D = 360, r = rng(1968), g = (x: number, z: number) => c.ground(x, z);
  const RAIL = "#3d6b4a", PATH = "#cdb994";
  k.lod(0);
  groundPatch(k, c, -W / 2, -D / 2, W / 2, D / 2, 10, "#8f9a62", 0.05);
  yield;
  // the railing round it (its gate on the car park on the east side)
  const rail = (ax: number, az: number, bx: number, bz: number) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 30));
    for (let i = 0; i < n; i++) {
      const pa: P2 = [ax + (bx - ax) * i / n, az + (bz - az) * i / n], pb: P2 = [ax + (bx - ax) * (i + 1) / n, az + (bz - az) * (i + 1) / n];
      const y = Math.min(g(...pa), g(...pb));
      k.lod(0);
      wall(k, pa[0], pa[1], pb[0], pb[1], 0.6, 0.4, "#d8cfbd", y);
      k.lod(1);
      k.place((pa[0] + pb[0]) / 2, y + 0.6, (pa[1] + pb[1]) / 2, Math.atan2(-(pb[1] - pa[1]), pb[0] - pa[0]), () => {
        const l = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
        k.box(0, 1.8, 0, l, 0.1, 0.1, RAIL); k.box(0, 0.2, 0, l, 0.08, 0.08, RAIL);
        for (let x = -l / 2; x < l / 2; x += 0.5) k.box(x, 0, 0, 0.05, 1.9, 0.05, RAIL);
        k.solid(0, 0, l, 0.2, -0.6, 1.9);
      });
    }
  };
  const E = W / 2 - 1, N = -D / 2 + 1, S = D / 2 - 1, Wx = -W / 2 + 1, GZ = -20, GW = 14;
  rail(Wx, N, E, N); rail(Wx, S, E, S); rail(Wx, N, Wx, S); rail(E, N, E, GZ - GW / 2); rail(E, GZ + GW / 2, E, S);
  // the gate: three arches on the car park, the ticket booths, the name
  k.place(E, g(E, GZ), GZ, HALF, () => {
    k.lod(0);
    k.box(0, 6.2, 0, GW + 4, 2.4, 2.4, "#e7dcc4");
    for (const x of [-GW / 2 - 1, -GW / 6, GW / 6, GW / 2 + 1]) { k.box(x, 0, 0, 1.6, 6.2, 2.4, "#e7dcc4"); k.solid(x, 0, 1.6, 2.4, 0, 8.6); }
    k.lod(1);
    for (const x of [-GW / 3, 0, GW / 3]) k.place(x, 0, 1.21, 0, () => arcade(k, -GW / 6 + 0.8, GW / 6 - 0.8, 3.2, 3.0, 0, 1, 0.1, "#e7dcc4", 2.4, 0.3));
    k.sign(0, 6.6, 1.25, 12, 1.6, { ar: "حديقة الحيوان", en: "Kuwait Zoo", style: "plate", bg: "#2f5a3a", fg: "#f4ecd8" }, { night: 0.6, double: true });
    for (const s of [-1, 1]) { k.box(s * (GW / 2 + 5), 0, -2, 3, 2.8, 3, "#d9cdb3"); k.box(s * (GW / 2 + 5), 2.8, -2, 3.6, 0.2, 3.6, "#2f5a3a"); k.box(s * (GW / 2 + 5), 1.0, -0.48, 1.4, 0.9, 0.04, WARM, { night: 0.8 }); k.solid(s * (GW / 2 + 5), -2, 3, 3, 0, 3); }
    for (const x of [-GW / 2 - 3, GW / 2 + 3]) lamp(k, life, x, 3, 4.6);
    hang(k, life, "queue", GW / 2 + 5, 2.5, Math.PI, 6, 2);
    hang(k, life, "wait", 0, 6, Math.PI, 6, 4);
  });
  yield;
  // the paths: a loop round the lake from the gate, a cross walk
  const path = (pts: P2[], w: number) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!, L = Math.hypot(bx - ax, bz - az);
      k.place((ax + bx) / 2, Math.max(g(ax, az), g(bx, bz)) + 0.1, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), () => flat(k, 0, 0, L + w, w, PATH, 0));
    }
  };
  k.lod(0);
  const loop: P2[] = [];
  for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU; loop.push([Math.cos(a) * 96 + Math.sin(3 * a) * 8, Math.sin(a) * 128 + Math.cos(2 * a) * 10]); }
  path(loop, 5);
  path([[E, GZ], [96, GZ + 4]], 7);
  path([[-96, 0], [-40, 6], [40, -6], [96, 0]], 3.5);
  path([[0, -128], [8, -60], [-6, 60], [0, 128]], 3.5);
  yield;
  // the lake and its island, the flamingos
  const lake: P2[] = [];
  for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; lake.push([Math.cos(a) * 34 * (1 + 0.15 * Math.sin(2 * a)), 24 + Math.sin(a) * 22 * (1 + 0.2 * Math.cos(3 * a))]); }
  const ly = g(0, 24);
  k.lod(0);
  fan(k, lake.map(([x, z]) => [x * 1.08, z * 1.0 + (z - 24) * 0.08] as P2), ly + 0.14, "#d9cdb0");
  fan(k, lake, ly + 0.18, "#3f7f86", { gloss: 0.8 });
  fan(k, lake.map(([x, z]) => [x * 0.25, 24 + (z - 24) * 0.25] as P2), ly + 0.4, "#7d9a52");
  palm(k, 0, 24, 7, 1968, ly + 0.4); palm(k, 3, 22, 6, 1969, ly + 0.4);
  k.lod(2);
  for (let i = 0; i < 12; i++) k.place(-20 + r() * 12, ly + 0.15, 30 + r() * 8, r() * 6, () => flamingo(k));
  k.lod(1);
  hang(k, life, "stroll", 0, -2, 0, 8, 10, ly);
  yield;
  // the animals' yards round the loop: a low wall, a moat for the cats, a shelter at the back
  const yard = (cx: number, cz: number, w: number, d: number, yaw: number, ground: string, animals: () => void, moat = false) => {
    const y = g(cx, cz);
    k.place(cx, y, cz, yaw, () => {
      k.lod(0);
      flat(k, 0, 0, w, d, ground, 0.14);
      if (moat) flat(k, 0, d / 2 - 2, w, 3, "#3f7f86", 0.16, { gloss: 0.8 });
      k.box(0, 0, -d / 2 + 3, Math.min(14, w * 0.5), 4, 5, "#b89a72");
      k.solid(0, -d / 2 + 3, Math.min(14, w * 0.5), 5, 0, 4);
      wall(k, -w / 2, d / 2, w / 2, d / 2, 1.2, 0.4, "#d8cfbd");
      wall(k, -w / 2, -d / 2, w / 2, -d / 2, 1.2, 0.4, "#d8cfbd");
      wall(k, -w / 2, -d / 2, -w / 2, d / 2, 1.2, 0.4, "#d8cfbd");
      wall(k, w / 2, -d / 2, w / 2, d / 2, 1.2, 0.4, "#d8cfbd");
      k.lod(1);
      k.box(0, 1.2, d / 2, w, 0.08, 0.08, RAIL);
      for (let x = -w / 2; x <= w / 2; x += 2) k.box(x, 1.2, d / 2, 0.06, 0.8, 0.06, RAIL);
      animals();
      hang(k, life, "browse", 0, d / 2 + 2, Math.PI, 6, w * 0.3);
    });
  };
  const ring = (a: number, f = 1.42): [number, number] => [Math.cos(a) * 96 * f, Math.sin(a) * 120 * f];
  const ground = ["#c8b68e", "#b8a57d", "#a99a6f"];
  const kinds: [string, () => void, boolean][] = [
    ["giraffes", () => { k.lod(1); for (let i = 0; i < 3; i++) k.place(-8 + i * 8, 0.14, -2 + i * 3, r() * 6, () => giraffe(k, i)); }, false],
    ["elephants", () => { k.lod(1); for (let i = 0; i < 2; i++) k.place(-5 + i * 10, 0.14, -1 + i * 4, r() * 6, () => elephant(k)); }, true],
    ["lions", () => { k.lod(1); for (let i = 0; i < 3; i++) k.place(-6 + i * 6, 0.14, -2 + (i % 2) * 4, r() * 6, () => bigCat(k, "#c69a54")); }, true],
    ["gazelles", () => { k.lod(1); for (let i = 0; i < 7; i++) k.place(-12 + r() * 24, 0.14, -6 + r() * 12, r() * 6, () => antelope(k, "#c8a06a", 0.25)); }, false],
    ["oryx", () => { k.lod(1); for (let i = 0; i < 5; i++) k.place(-12 + r() * 24, 0.14, -6 + r() * 12, r() * 6, () => antelope(k, "#efece4", 0.75)); }, false],
    ["camels", () => { k.lod(1); for (let i = 0; i < 3; i++) k.place(-8 + i * 7, 0.14, r() * 6 - 3, r() * 6, () => desert.camel(k, 1968 + i)); }, false],
    ["tigers", () => { k.lod(1); for (let i = 0; i < 2; i++) k.place(-4 + i * 7, 0.14, -1 + i * 3, r() * 6, () => bigCat(k, "#d9822b")); }, true],
    ["bears", () => { k.lod(1); for (let i = 0; i < 4; i++) k.box(-8 + i * 5, 0.14, -4 + (i % 2) * 5, 3 + r() * 2, 1.5 + r() * 2, 3, "#a3907a", { yaw: r() }); k.box(2, 0.14, 2, 1.5, 1.1, 0.8, "#4a3a2c"); }, true],
  ];
  kinds.forEach(([, animals, moat], i) => {
    const a = i / kinds.length * TAU + 0.35, [x, z] = ring(a);
    if (Math.abs(x) > W / 2 - 30 || Math.abs(z) > D / 2 - 26) return;
    yard(x, z, 44, 30, Math.atan2(-x, -z), ground[i % 3]!, animals, moat);
  });
  yield;
  // the aviary's dome of mesh, the kiosks and the shaded benches by the loop
  {
    const ax = -70, az = -110, ay = g(ax, az), R = 14;
    k.lod(0);
    k.ball(ax, ay, az, R, "#5f6a63", { seg: 12, to: 0.5 });
    k.solid(ax, az, R * 1.6, R * 1.6, 0, R * 0.8);
    k.lod(1);
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; k.beam(ax + Math.cos(a) * R, ay, az + Math.sin(a) * R, ax, ay + R, az, 0.18, "#e9e6df"); }
    for (const f of [0.35, 0.7]) k.cyl(ax, ay + R * f, az, R * Math.sqrt(1 - f * f), 0.15, "#e9e6df", { seg: 12, caps: false });
  }
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + 0.1, [x, z] = [Math.cos(a) * 96, Math.sin(a) * 128], y = g(x, z), out = Math.atan2(x, z);
    k.place(x + Math.sin(out) * 6, y, z + Math.cos(out) * 6, out + Math.PI, () => {
      if (i % 2 === 0) {
        k.lod(0);
        k.box(0, 0, 0, 3.4, 2.6, 2.6, "#e6d2a8"); k.box(0, 2.6, 0, 4.2, 0.25, 3.4, "#b5643a"); k.solid(0, 0, 3.4, 2.6, 0, 2.6);
        k.lod(1);
        k.box(0, 1.0, 1.31, 2.2, 0.9, 0.04, WARM, { night: 0.9 });
        k.sign(0, 2.9, 1.5, 2.6, 0.5, { ar: "مرطبات", en: "Refreshments", style: "shop", bg: "#2f5a3a", fg: "#fff" });
        hang(k, life, "queue", 0, 2.6, Math.PI, 4, 1.2);
      } else {
        k.lod(1);
        for (const s of [-1, 1]) k.box(s * 2.2, 0, 0, 0.14, 2.8, 0.14, DARK);
        k.box(0, 2.8, 0, 5.4, 0.12, 2.4, "#2f5a3a");
        for (const s of [-1.2, 1.2]) k.place(s, 0, 0, 0, () => props.bench(k));
        hang(k, life, "sit", 0, 0.4, 0, 4, 1.5);
      }
      lamp(k, life, 3.4, 0, 4);
    });
  }
  yield;
  // the trees: the zoo's old wood everywhere off the paths and yards; palms along the gate's walk
  k.lod(0);
  let n = 0;
  for (let i = 0; i < 260 && n < 150; i++) {
    const x = (r() - 0.5) * (W - 16), z = (r() - 0.5) * (D - 16);
    const onLoop = Math.abs(Math.hypot(x / 96, z / 128) - 1) < 0.09, inLake = Math.hypot(x / 40, (z - 24) / 28) < 1;
    const inYard = kinds.some((_, j) => { const [yx, yz] = ring(j / kinds.length * TAU + 0.35); return Math.hypot(x - yx, z - yz) < 28; });
    if (onLoop || inLake || inYard || (x > W / 2 - 20 && Math.abs(z - GZ) < 14) || c.onRoad(x, z, 1.5)) continue;
    const kind = r() < 0.18 ? "date" : r() < 0.5 ? "tamarisk" : "shade";
    if (kind === "date") palm(k, x, z, 6 + r() * 5, 1968 + i, g(x, z));
    else tree(k, x, z, 1968 + i, kind === "tamarisk" ? "tamarisk" : "shade", g(x, z));
    n++;
  }
  for (let i = 0; i < 6; i++) { const x = 100 + i * 8; palm(k, x, GZ - 5, 8, 2000 + i, g(x, GZ - 5)); palm(k, x, GZ + 9, 8, 2010 + i, g(x, GZ + 9)); }
}

// ---- the musical fountain ---------------------------------------------------------------------------------

/**
 * The Musical Fountain in the garden of the Sheikh Jaber Al-Ahmad Cultural Centre, Shuwaikh: a
 * bean-shaped pool some 50 × 110 m inside a rim of pale stone, its rows of jets along the pool's
 * spine (the tallest in the middle, 25 m), rings of jets at each end, the coloured lights under the
 * water that play with the music after dark; the promenade along its east side with its benches and
 * lamps, the terraced steps down to the water.
 */
function fountain(k: Kit, c: SiteCtx): void {
  const life = c.life, y0 = c.ground(0, 0), pool = FOUNTAIN_POOL;
  k.lod(0);
  k.place(0, y0, 0, 0, () => {
    // the pool's floor, its water, its rim
    fan(k, pool.map(([x, z]) => [x * 1.06, z * 1.03] as P2), 0.12, "#e3dccb");
    fan(k, pool, 0.2, "#1f6f8f", { gloss: 0.9, night: 0.18 });
    for (let i = 0; i < pool.length; i++) {
      const [ax, az] = pool[i]!, [bx, bz] = pool[(i + 1) % pool.length]!;
      wall(k, ax, az, bx, bz, 0.6, 0.7, STONE, 0, true);
    }
    // the promenade on the east side, its steps, benches and lamps
    flat(k, 30, 0, 10, 110, "#d7cdb8", 0.08);
    for (let i = 0; i < 3; i++) k.box(25.5 - i * 1.1, 0, 0, 1.1, 0.45 - i * 0.15, 80, STONE);
    k.solid(24.4, 0, 3.3, 80, 0, 0.45);
    k.lod(1);
    for (let z = -48; z <= 48; z += 12) { lamp(k, life, 35, z, 4.6); k.place(32, 0, z + 6, -HALF, () => props.bench(k)); hang(k, life, "sit", 31.5, z + 6, -HALF, 3, 1.5); }
    hang(k, life, "stroll", 30, 0, 0, 12, 40);
    // the jets: along the spine, a ring at each end; their nozzles' lights under the water
    const spine = (t: number): P2 => {
      const a = Math.floor(t * (pool.length / 2 - 1)), p = pool[a]!, q = pool[pool.length - 1 - a]!;
      return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    };
    k.lod(0);
    // (the lights' pools overlap: each lies a hair over the last)
    let lights = 0;
    const jet = (x: number, z: number, h: number, light: string) => {
      // (the water itself is the jets' own layer, which makes them dance)
      const p = k.toWorld(x, 0.2, z);
      plantJet({ x: p.x, y: p.y, z: p.z, h, phase: ((z + 55) / 110 + 1) % 1, dance: 0.75, owner: k.group });
      k.cyl(x, 0.21 + (lights++ % 5) * 0.012, z, Math.max(0.6, h * 0.05), 0.02, light, { seg: 8, night: 1 });
    };
    const LIGHTS = ["#3fb3ff", "#ff5aa8", "#ffd23f", "#53ff9a", "#b46bff"];
    for (let i = 0; i < 9; i++) {
      const t = 0.1 + i / 8 * 0.8, [x, z] = spine(t), mid = 1 - Math.abs(i - 4) / 4;
      jet(x, z, 8 + mid * 17, LIGHTS[i % LIGHTS.length]!);
    }
    k.lod(1);
    for (const [cx, cz, R] of [[spine(0.08)[0], -40, 9], [spine(0.92)[0], 42, 11]] as const) {
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; jet(cx + Math.cos(a) * R, cz + Math.sin(a) * R, 4 + (i % 2) * 2, LIGHTS[i % LIGHTS.length]!); }
      jet(cx, cz, 12, "#ffffff");
    }
    for (let i = 0; i < 26; i++) { const t = 0.04 + i / 25 * 0.92, [x, z] = spine(t); jet(x - 7, z, 2.5, LIGHTS[(i + 2) % 5]!); jet(x + 7, z, 2.5, LIGHTS[(i + 4) % 5]!); }
    k.halo(spine(0.5)[0], 14, spine(0.5)[1], 30, "#9fd8ff", 0.35);
    k.lod(1);
    k.place(32, 0, -56, 0, () => plaque(k, 0, 0, 4, { ar: "النافورة الموسيقية", en: "Musical Fountain" }, "#14324a", "#f2f0ea"));
  });
}

// ---- the Kuwait Sports Club's stadium ------------------------------------------------------------------

/**
 * The Al Kuwait Sports Club Stadium in Kaifan, the club of the Whites: a bowl of low stands round the
 * track and the pitch, white and blue, the four floodlight masts at its corners, and on its west side
 * the covered main stand under its cantilevered roof on tall steel trusses, the club's building
 * behind it.
 */
function stadiumKsc(k: Kit, c: SiteCtx): void {
  const life = c.life, L = 200, Wd = 138, H = 13;
  places.stadium(k, { L, W: Wd, depth: 17, height: H, roof: false, track: true, seats: ["#f2f2f0", "#2c5fa8"], name: { ar: "استاد نادي الكويت الرياضي", en: "Al Kuwait Sports Club Stadium" } }, life);
  // the main stand's roof over the west side (−z), on its trusses
  const z0 = -Wd / 2, span = 80, reach = 24, top = H + 9;
  k.lod(0);
  k.quad([-span / 2, top - 1, z0 + reach - 2], [span / 2, top - 1, z0 + reach - 2], [span / 2, top + 1.4, z0 - 1], [-span / 2, top + 1.4, z0 - 1], "#f4f3ef", { both: true });
  k.box(0, 0, z0 - 3.6, span + 8, H + 3, 6, "#e6e2d8");
  k.solid(0, z0 - 3.6, span + 8, 6, 0, H + 3);
  k.lod(1);
  for (let x = -span / 2; x <= span / 2 + 0.1; x += span / 8) {
    k.beam(x, 0, z0 - 1, x, top + 2.5, z0 - 1, 0.9, "#c9ccd0");
    k.beam(x, top + 2.5, z0 - 1, x, top - 0.8, z0 + reach - 2, 0.5, "#c9ccd0");
    k.beam(x, top + 1.3, z0 - 1, x, top - 0.9, z0 + reach - 2, 0.35, "#c9ccd0");
  }
  for (let i = 0; i < 12; i++) k.box(-span / 2 + 3 + i * (span - 6) / 11, H - 1, z0 - 6.65, 2.4, 1.4, 0.06, i % 3 ? "#2c3e4c" : WARM, { night: 0.6, gloss: 0.6 });
  k.sign(0, H + 3.5, z0 - 6.7, 30, 2.6, { ar: "نادي الكويت الرياضي", en: "Al Kuwait Sports Club", style: "plate", bg: "#1f4f8a", fg: "#ffffff" }, { night: 0.6, yaw: Math.PI });
  for (let x = -span / 2 + 6; x < span / 2; x += 12) { k.box(x, top - 1.5, z0 + reach - 3, 2, 0.5, 1.2, "#eaf4ff", { night: 1 }); life.floods.push(k.toWorld(x, top - 1.6, z0 + reach - 3).toArray() as [number, number, number]); }
}

// ---- the yacht club -------------------------------------------------------------------------------------

/** a yacht `len` m long, bow to +x, its waterline at 0 */
const yacht = (k: Kit, len: number, seed: number): void => k.place(0, 0, 0, Math.PI / 2, () => craft(k, seed, len));

/**
 * The yacht club on the big marina at Shaab: a white clubhouse of two floors with blue glass, its
 * terrace over the water, flags at the gate; from its quay a pontoon out into the marina with finger
 * berths either side and motor yachts moored at them, a slipway and a crane for hauling boats out.
 */
function yachtClub(k: Kit, c: SiteCtx): void {
  const life = c.life, W = 56, D = 34, sea = c.sea, r = rng(1968);
  k.lod(0);
  groundPatch(k, c, -W / 2, -D / 2, W / 2, D / 2, 3, "#e2d9c6", 0.05);
  const y0 = c.ground(-6, -4);
  k.place(-6, y0, -4, 0, () => {
    k.box(0, 0, 0, 28, 4.4, 14, WHITE); k.solid(0, 0, 28, 14, 0, 4.4);
    k.box(-3, 4.4, -1, 18, 3.6, 10, WHITE); k.solid(-3, -1, 18, 10, 4.4, 8);
    k.box(-3, 8, -1, 19, 0.35, 11, "#d9dde0");
    flatRoof(k, -3, -1, 18, 10, 8.35, { wall: WHITE, high: 0, seed: 1968 });
    k.lod(1);
    // (glass towards the water, windows round the rest, each in its frame; a stone foot; the terrace's floor)
    const glass = (x: number, y: number, z: number, yaw: number, L: number, h: number, step: number, fill: number, col: string) => k.place(x, y, z, yaw, () => {
      for (let i = 0, n = Math.round(L / step); i < n; i++) {
        const X = -L / 2 + L * (i + 0.5) / n, w = L / n * fill;
        k.lod(1); k.box(X, 0, 0.02, w, h, 0.06, col, { gloss: 0.85, night: 0.4, sat: true });
        k.lod(2); for (const s of [-1, 0, 1]) k.box(X + s * w / 2, 0, 0.06, 0.08, h, 0.1, "#dfe4e7", { sat: true });
        k.box(X, h, 0.06, w + 0.08, 0.08, 0.1, "#dfe4e7"); k.box(X, -0.1, 0.1, w + 0.2, 0.1, 0.22, "#d9dde0");
      }
      k.lod(1);
    });
    glass(0, 0.4, 7, 0, 26, 3.3, 2.6, 0.97, GLASS); glass(-3, 4.8, 4, 0, 17, 2.8, 2.4, 0.97, "#3f6f9a");
    glass(0, 1.2, -7, Math.PI, 26, 1.7, 3.7, 0.55, GLASS); glass(-3, 5.4, -6, Math.PI, 17, 1.6, 3.4, 0.55, "#3f6f9a");
    for (const s of [-1, 1]) { glass(s * 14, 1.2, 0, s * Math.PI / 2, 12, 1.7, 4, 0.5, GLASS); glass(-3 + s * 9, 5.4, -1, s * Math.PI / 2, 8, 1.6, 4, 0.5, "#3f6f9a"); }
    k.box(0, -0.4, 0, 28.2, 0.75, 14.2, "#c9c2b4", { sat: true }); k.box(0, 4.4, 0, 27.9, 0.05, 13.9, "#cdc6b8", { sat: true });
    k.box(-10, 0.02, -7.05, 2.4, 2.6, 0.1, "#5b7480", { gloss: 0.8, night: 0.7 }); k.box(-10, 3, -8.1, 4, 0.18, 2.2, "#1f3f6f"); for (const s of [-1, 1]) k.cyl(-10 + s * 1.7, 0, -8.9, 0.07, 3, "#dfe4e7", { seg: 8, caps: false });
    k.box(0, 4.4, 8, 28, 0.2, 2, "#d9dde0");
    balustrade(k, -14, 14, 4.6, 8.9, "#e9eef2", 1.0, 1.2);
    k.sign(-3, 8.4, 4.1, 12, 1.4, { ar: "نادي اليخوت", en: "Yacht Club", style: "plate", bg: "#1f3f6f", fg: "#ffffff" }, { night: 0.6, double: true });
    hang(k, life, "chat", 0, 9, 0, 6, 8, 4.6);
  });
  // flags at the gate, the lamps along the quay
  for (const x of [14, 18, 22]) k.place(x, c.ground(x, 12), 12, 0, () => props.flagpole(k, 10));
  for (const x of [-24, -8, 8, 24]) lamp(k, life, x, D / 2 - 2, 4.2, c.ground(x, D / 2 - 2));
  // the pontoon out into the marina from the quay, its berths, the yachts at them
  const reach = (u: number) => { let s = 0; while (s < 140 && c.coast(u, D / 2 + s) > -2) s += 2; return s; };
  const start = reach(0), len = Math.min(90, 120 - start);
  if (start < 60 && len > 20) {
    const top = sea + 0.5, z0 = D / 2 + Math.max(0, start - 4);
    k.lod(0);
    k.box(0, top - 0.3, z0 + len / 2, 3, 0.3, len, "#bfb8a8");
    k.solid(0, z0 + len / 2, 3, len, top - 1, top);
    k.box(0, top - 0.3, D / 2 + start / 2 - 1, 3, 0.3, start + 2, "#bfb8a8");
    k.solid(0, D / 2 + start / 2 - 1, 3, start + 2, top - 1, top);
    k.lod(1);
    for (let z = z0 + 6; z < z0 + len - 2; z += 9) for (const s of [-1, 1]) {
      k.box(s * 6.5, top - 0.3, z, 10, 0.25, 1.2, "#bfb8a8");
      k.cyl(s * 11.5, sea - 2, z, 0.15, top - sea + 3, "#8d9296", { seg: 5, caps: false });
      if (r() < 0.8) k.place(s * 6.5, sea, z + 4.5 * (r() < 0.5 ? 1 : -1) * 0.95, s > 0 ? 0 : Math.PI, () => yacht(k, 11 + r() * 8, Math.floor(r() * 1e6)));
    }
    for (let z = z0 + 10; z < z0 + len; z += 22) lamp(k, life, 1.3, z, 3.2, top);
    hang(k, life, "stroll", 0, z0 + len / 2, 0, 6, len * 0.4, top);
  }
  // the slipway and the boat crane at the east end
  k.lod(1);
  const sx = 22, sy = c.ground(sx, D / 2 - 6);
  k.place(sx, sy, D / 2 - 6, 0, () => {
    k.quad([-3, 0.06, -6], [3, 0.06, -6], [3, sea - sy - 0.6, 10], [-3, sea - sy - 0.6, 10], "#a9a294");
    // (the crane: a mast on its base, the jib out over the slip, its stay, the hook on its falls)
    k.box(-5, -0.3, -8, 2, 0.7, 2, "#a7a59f"); k.cyl(-5, 0.4, -8, 0.42, 7.6, "#e0b52a", { seg: 12, top: 0.3 }); k.box(-5, 6.6, -8, 1, 1.1, 1, "#caa01f", { yaw: 0.54 });
    k.beam(-5.9, 7.3, -9.5, 1, 7.3, 2, 0.42, "#e0b52a"); k.beam(-5, 9.6, -8, 0.4, 7.5, 1, 0.07, "#3a3d42"); k.beam(-5, 9.6, -8, -5.8, 7.5, -9.3, 0.07, "#3a3d42"); k.beam(-5, 7.6, -8, -5, 9.7, -8, 0.26, "#e0b52a"); k.box(-5.9, 6.6, -9.5, 0.9, 1.1, 0.9, "#5a5e62", { yaw: 0.54 });
    k.beam(0.7, 7.2, 1.5, 0.7, 3.4, 1.5, 0.05, "#3a3d42"); k.box(0.7, 3.1, 1.5, 0.24, 0.4, 0.24, "#3a3d42"); k.solid(-5, -8, 0.9, 0.9, 0, 9);
    k.place(4, 0, -12, 0.4, () => { for (const x of [-1.7, 1.2]) { k.box(x, 0, 0, 0.3, 0.16, 2, "#6b6358"); for (const s of [-1, 1]) k.beam(x, 0.1, s * 0.9, x, 1.15, s * 0.75, 0.14, "#8a5f3a"); k.box(x, 0.9, 0, 0.3, 0.2, 1.2, "#8a5f3a"); } k.place(0, 1.6, 0, 0, () => H.speedboat(k, "#1f5f9a", 4)); });
  });
}

// ---- the Sabah Al-Ahmad Natural Reserve's gate ---------------------------------------------------------

/**
 * The gate of the Sabah Al-Ahmad Natural Reserve, the country's largest (331 km² of desert, wadis and
 * coastal salt flats north of the bay, fenced since 2004 for the gazelles, oryx and houbara brought
 * back to it): the gatehouse and visitor centre, low and sand-coloured under a deep shade roof, the
 * barrier across the reserve's track, the fence running off into the desert either side, the
 * reserve's board, and an oryx or two by the fence.
 */
function sabahReserve(k: Kit, c: SiteCtx): void {
  const life = c.life, W = 70, D = 44, g = (x: number, z: number) => c.ground(x, z), BEIGE = "#d6bf96";
  k.lod(0);
  groundPatch(k, c, -W / 2, -D / 2, W / 2, D / 2, 4, "#cdb58c", 0.05);
  // the visitor centre
  k.place(-10, g(-10, -6), -6, 0, () => {
    k.box(0, 0, 0, 30, 4.2, 12, BEIGE); k.solid(0, 0, 30, 12, 0, 4.2);
    k.box(0, 4.2, 2, 36, 0.4, 18, "#8f7a58");
    k.lod(1);
    for (let x = -16; x <= 16; x += 8) k.box(x, 0, 10.6, 0.4, 4.2, 0.4, "#8f7a58");
    k.box(0, 0.5, 6.03, 22, 2.6, 0.06, GLASS, { gloss: 0.7, night: 0.5 });
    door(k, 0, 0, 6.05, 2.2, 2.6, "#3a3d42");
    k.sign(0, 4.7, 11, 16, 1.4, { ar: "محمية صباح الأحمد الطبيعية", en: "Sabah Al-Ahmad Natural Reserve", style: "plate", bg: "#3d5a2f", fg: "#f4ecd8" }, { night: 0.5, double: true });
    for (const x of [-12, 12]) lamp(k, life, x, 12, 4);
    hang(k, life, "wait", 0, 9, 0, 6, 4);
  });
  // the gatehouse and barrier on the reserve's track, the fence off either side
  const gx = 22, gy = g(gx, 0);
  k.place(gx, gy, 0, 0, () => {
    k.box(-4, 0, 0, 3, 3, 3, BEIGE); k.box(-4, 3, 0, 3.8, 0.25, 3.8, "#8f7a58"); k.solid(-4, 0, 3, 3, 0, 3);
    k.lod(1);
    k.box(-4, 1.1, 1.52, 1.8, 1.0, 0.04, WARM, { night: 0.8 });
    k.box(-2.2, 0, 0, 0.5, 1.1, 0.5, "#c8102e");
    k.box(2.0, 1.0, 0, 8, 0.15, 0.15, "#c8102e");
    for (let x = -1; x < 6; x += 1.2) k.box(x, 0.99, 0, 0.6, 0.17, 0.17, WHITE);
  });
  k.lod(1);
  for (const [ax, bx] of [[-W / 2, gx - 7], [gx + 7, W / 2]] as const) {
    const z = -D / 2 + 1, L = bx - ax;
    for (let x = ax; x <= bx; x += 3) k.box(x, g(x, z), z, 0.1, 2.2, 0.1, "#7a7f84");
    for (const h of [0.4, 1.1, 1.8]) k.box((ax + bx) / 2, g((ax + bx) / 2, z) + h, z, L, 0.03, 0.03, "#9aa0a5");
    k.solid((ax + bx) / 2, z, L, 0.2, 0, 2.2);
  }
  // the oryx by the fence, inside it; gazelles further off; the desert's scrub
  k.lod(2);
  for (let i = 0; i < 3; i++) k.place(-20 + i * 9, g(-20 + i * 9, -D / 2 - 8), -D / 2 - 8 - i * 3, 0.5 + i, () => antelope(k, "#efece4", 0.75));
  for (let i = 0; i < 4; i++) k.place(10 + i * 4, g(10 + i * 4, -D / 2 - 20), -D / 2 - 20 + (i % 2) * 3, 2 + i, () => antelope(k, "#c8a06a", 0.25));
  k.lod(1);
  for (let i = 0; i < 10; i++) { const x = -W / 2 + 4 + i * 6.8, z = D / 2 - 3 - (i % 3) * 2; k.place(x, g(x, z), z, i, () => desert.scrub(k, 330 + i)); }
}

// ---- the overlook on Mutla Ridge ------------------------------------------------------------------------

/**
 * The overlook on Mutla Ridge, at the top of the escarpment over Jahra and the bay: a terrace of
 * rough stone and gravel at the edge with a railing, the steel observation tower beside it, 4x4s
 * and quads parked where the off-road tracks come up the slope, and a winter camp's tents behind.
 */
function mutla(k: Kit, c: SiteCtx): void {
  const life = c.life, W = 40, D = 30, g = (x: number, z: number) => c.ground(x, z);
  k.lod(0);
  // the terrace, level with the top of the slope, its retaining wall down to the ground in front
  const ty = Math.max(g(0, 0), g(-10, -8), g(10, -8));
  k.box(0, Math.min(g(-W / 2, D / 2), g(W / 2, D / 2)) - 0.5, 4, 26, ty - Math.min(g(-W / 2, D / 2), g(W / 2, D / 2)) + 0.8, 14, "#b49a74");
  k.solid(0, 4, 26, 14, -2, ty + 0.3);
  flat(k, 0, 4, 26, 14, "#c9b38c", ty + 0.31);
  k.lod(1);
  k.place(0, ty + 0.3, 11, 0, () => { balustrade(k, -13, 13, 0, 0, "#5a5f64", 1.1, 2); k.solid(0, 0, 26, 0.2, 0, 1.1); });
  for (const s of [-1, 1]) k.place(s * 13, ty + 0.3, 4, HALF, () => balustrade(k, -7, 7, 0, 0, "#5a5f64", 1.1, 2));
  for (const x of [-6, 6]) k.place(x, ty + 0.3, 9, Math.PI, () => props.bench(k));
  k.place(0, ty + 0.3, 6, 0, () => plaque(k, 0, 0, 3.6, { ar: "جال المطلاع", en: "Mutla Ridge" }, "#5a4630", "#f2e6c8"));
  hang(k, life, "stroll", 0, 7, 0, 8, 8, ty + 0.3);
  hang(k, life, "chat", -4, 10, 0, 3, 1, ty + 0.3);
  // the observation tower, a steel frame 16 m with its deck
  k.lod(0);
  const ox = -16, oz = -6, oy = g(ox, oz), TH = 16;
  k.place(ox, oy, oz, 0, () => {
    for (const [x, z] of [[-2, -2], [2, -2], [2, 2], [-2, 2]] as const) k.beam(x, 0, z, x * 0.6, TH, z * 0.6, 0.3, "#7a8086");
    k.box(0, TH, 0, 4.4, 0.3, 4.4, "#7a8086");
    k.solid(0, 0, 4.4, 4.4, TH - 0.3, TH);
    k.lod(1);
    for (let y = 3; y < TH; y += 3.2) { const f = 1 - y / TH * 0.4; for (const [a, b] of [[[-2, -2], [2, -2]], [[2, -2], [2, 2]], [[2, 2], [-2, 2]], [[-2, 2], [-2, -2]]] as const) k.beam(a[0] * f, y, a[1] * f, b[0] * f, y, b[1] * f, 0.14, "#7a8086"); }
    k.place(0, TH + 0.3, 0, 0, () => { balustrade(k, -2.2, 2.2, 0, 2.2, "#7a8086", 1.1, 0.5); balustrade(k, -2.2, 2.2, 0, -2.2, "#7a8086", 1.1, 0.5); });
    k.beacon(0, TH + 1.6, 0, 2.4);
  });
  // the 4x4s and quads where the tracks come up; tyre tracks in the gravel
  k.lod(1);
  for (const [x, z, a] of [[12, -8, 0.4], [17, -6, 0.6], [7.5, -12.5, 1.2]] as const) k.place(x, g(x, z), z, a, () => parked(k, "desert"));
  k.lod(0);
  for (let i = 0; i < 3; i++) {
    const a = 0.3 + i * 0.5;
    for (let s = 0; s < 6; s++) {
      const x = 14 + Math.sin(a) * s * 5, z = -4 + Math.cos(a) * s * 5;
      for (const o of [-0.9, 0.9]) k.place(x + Math.cos(a) * o, g(x, z) + 0.08, z - Math.sin(a) * o, a, () => flat(k, 0, 0, 0.35, 5.2, "#a58d68", 0));
    }
  }
  // a winter camp behind the ridge's edge
  k.place(-30, g(-30, -42), -42, 0.3, () => desert.camp(k, 40, 30, 1971));
}

// ---- Green Island, on its real outline -------------------------------------------------------------

type V3 = [number, number, number];
/** a quad facing up, whichever way round its corners come */
export function upQuad(k: Kit, a: V3, b: V3, c: V3, d: V3, col: string, o?: Shape): void {
  const s = (a[0] * b[2] - b[0] * a[2]) + (b[0] * c[2] - c[0] * b[2]) + (c[0] * d[2] - d[0] * c[2]) + (d[0] * a[2] - a[0] * d[2]);
  if (s < 0) k.quad(a, b, c, d, col, o); else k.quad(d, c, b, a, col, o);
}
export function upTri(k: Kit, a: V3, b: V3, c: V3, col: string, o?: Shape): void {
  const s = (a[0] * b[2] - b[0] * a[2]) + (b[0] * c[2] - c[0] * b[2]) + (c[0] * a[2] - a[0] * c[2]);
  if (s < 0) k.tri(a, b, c, col, o); else k.tri(c, b, a, col, o);
}
/** a strip of paving along a line of points, `w` wide, `lift` over the ground */
export function pathStrip(k: Kit, c: SiteCtx, pts: readonly P2[], w: number, col: string, lift = 0.1): void {
  const y = (x: number, z: number) => c.ground(x, z) + lift;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!, L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 5));
    // (the map's paths have a point or two given twice: no way along those)
    if (L < 1e-6) continue;
    const nx = -(bz - az) / L * w / 2, nz = (bx - ax) / L * w / 2;
    for (let j = 0; j < n; j++) {
      const p = [ax + (bx - ax) * j / n, az + (bz - az) * j / n], q = [ax + (bx - ax) * (j + 1) / n, az + (bz - az) * (j + 1) / n];
      upQuad(k, [p[0]! + nx, y(p[0]! + nx, p[1]! + nz), p[1]! + nz], [q[0]! + nx, y(q[0]! + nx, q[1]! + nz), q[1]! + nz], [q[0]! - nx, y(q[0]! - nx, q[1]! - nz), q[1]! - nz], [p[0]! - nx, y(p[0]! - nx, p[1]! - nz), p[1]! - nz], col);
    }
    // (a disc's worth at each bend, so the turns don't gap)
    if (i > 0) upQuad(k, [ax - w / 2, y(ax, az), az], [ax, y(ax, az), az - w / 2], [ax + w / 2, y(ax, az), az], [ax, y(ax, az), az + w / 2], col);
  }
}
/** a ring sector facing up at height y, between radii r0 and r1, from bearing a0 to a1 (from +z towards +x), round (x, z) */
export function sector(k: Kit, x: number, z: number, y: number, r0: number, r1: number, a0: number, a1: number, col: string, seg: number): void {
  for (let i = 0; i < seg; i++) {
    const p = a0 + (a1 - a0) * i / seg, q = a0 + (a1 - a0) * (i + 1) / seg;
    upQuad(k, [x + Math.sin(p) * r0, y, z + Math.cos(p) * r0], [x + Math.sin(q) * r0, y, z + Math.cos(q) * r0], [x + Math.sin(q) * r1, y, z + Math.cos(q) * r1], [x + Math.sin(p) * r1, y, z + Math.cos(p) * r1], col);
  }
}
/** a round of paving at (x, z), radius r, laid on the ground as it lies (its rings `step` m apart), `lift` over it; `r0`: its hole */
export function roundel(k: Kit, c: SiteCtx, x: number, z: number, r0: number, r: number, col: string, lift = 0.11, seg = 20, step = 5): void {
  const n = Math.max(1, Math.ceil((r - r0) / step)), at = (a: number, d: number): V3 => { const px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; return [px, c.ground(px, pz) + lift, pz]; };
  for (let i = 0; i < seg; i++) for (let j = 0; j < n; j++) {
    const p = i / seg * TAU, q = (i + 1) / seg * TAU, d0 = r0 + (r - r0) * j / n, d1 = r0 + (r - r0) * (j + 1) / n;
    if (d0 < 0.01) upTri(k, at(p, 0), at(p, d1), at(q, d1), col); else upQuad(k, at(p, d0), at(q, d0), at(q, d1), at(p, d1), col);
  }
}
/** the riser of a ring at radius r, from y0 up to y1, bearings a0 to a1, facing out */
export function riser(k: Kit, x: number, z: number, y0: number, y1: number, r: number, a0: number, a1: number, col: string, seg: number): void {
  for (let i = 0; i < seg; i++) {
    const p = a0 + (a1 - a0) * i / seg, q = a0 + (a1 - a0) * (i + 1) / seg;
    k.quad([x + Math.sin(p) * r, y0, z + Math.cos(p) * r], [x + Math.sin(q) * r, y0, z + Math.cos(q) * r], [x + Math.sin(q) * r, y1, z + Math.cos(q) * r], [x + Math.sin(p) * r, y1, z + Math.cos(p) * r], col, { both: true });
  }
}
/** a low white pavilion of the island's (a restaurant, a café): w × d, a glass ground floor under deep eaves, a smaller upper floor, a pergola on the roof terrace */
function islandPavilion(k: Kit, w: number, d: number, name: { ar: string; en: string }, upper: boolean): void {
  k.lod(0);
  k.box(0, 0, 0, w, 0.5, d, "#d8cfbf");
  k.box(0, 0.5, 0, w - 3.3, 3.6, d - 3.3, "#7f9fb2", { gloss: 0.8, night: 0.45 });
  for (const s of [-1, 1]) { k.box(s * (w / 2 - 2.2), 0.5, 0, 1.4, 3.6, d - 3, WHITE); k.box(0, 0.5, s * (d / 2 - 2.2), w - 3, 3.6, 1.0, WHITE, { night: 0 }); }
  k.box(0, 4.1, 0, w + 0.6, 0.6, d + 0.6, WHITE);
  k.solid(0, 0, w - 3, d - 3, 0, 4.7);
  if (upper) {
    k.box(-w * 0.18, 4.7, -d * 0.1, w * 0.5, 3.2, d * 0.55, "#f1ede4");
    k.box(-w * 0.18, 5.2, -d * 0.1 + d * 0.275 + 0.02, w * 0.42, 2.0, 0.08, "#7f9fb2", { gloss: 0.8, night: 0.45 });
    k.box(-w * 0.18, 7.9, -d * 0.1, w * 0.5 + 0.4, 0.3, d * 0.55 + 0.4, WHITE);
    k.solid(-w * 0.18, -d * 0.1, w * 0.5, d * 0.55, 4.7, 7.9);
  }
  k.lod(1);
  // the roof terrace's rail and pergola
  for (const [ax, az, bx, bz] of [[-w / 2, d / 2, w / 2, d / 2], [w / 2, d / 2, w / 2, -d / 2], [w / 2, -d / 2, -w / 2, -d / 2], [-w / 2, -d / 2, -w / 2, d / 2]] as const) k.beam(ax * 0.98, 5.7, az * 0.98, bx * 0.98, 5.7, bz * 0.98, 0.08, "#9aa3a8");
  for (let x = w * 0.12; x < w / 2 - 1; x += 1.4) k.box(x, 7.4, d * 0.15, 0.18, 0.18, d * 0.6, "#8a5a3c");
  for (const x of [w * 0.12, w / 2 - 1.5]) for (const z of [-d * 0.12, d * 0.42]) k.box(x, 4.7, z, 0.25, 2.7, 0.25, WHITE);
  k.lod(2);
  k.sign(0, 4.2, d / 2 + 0.34, Math.min(w * 0.5, 9), 0.5, { ...name, style: "shop", bg: "#ffffff", fg: "#2f6f4a" }, { night: 0.6 });
}

/**
 * Green Island off the Gulf Road (1988), on its OpenStreetMap outline (sitesExtra.ts's GREEN_BODY and
 * GREEN_ARM): the round of gardens on the end of the beach, open on its east to a lagoon, the
 * crescent of beach across the lagoon reached by a footbridge from its north end; a promenade of rose
 * paving round the outside behind the rock seawall, lawns and dense trees inside; on the lagoon's
 * shore the slim watchtower on its little pier and the round stepped stage out in the water on its
 * own bridge; the spiral garden mound, the hedged garden, the curved grass amphitheatre facing its
 * stage; its restaurants and cafés where OSM has their outlines; parasols along the beach, a
 * floating jetty in the lagoon, pedal boats.
 */
export function* greenIsland(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const life = c.life, rnd = rng(1988), Y = (x: number, z: number) => c.ground(x, z);
  const ROSE = "#c9a08a", ROSE2 = "#c4997f", ROCK = "#8b8378", LAWN2 = "#5f8a3e", SAND = "#e3cfa6";
  const inBody = (x: number, z: number) => inPoly(x, z, GREEN_BODY), inArm = (x: number, z: number) => inPoly(x, z, GREEN_ARM);
  // (where the parapet opens: the footbridge to the beach, the watchtower's pier, the stage's bridge, the jetty)
  const GAPS: P2[] = [[20, -177], [31, -179], [28, -8], [30, 0], [36, -14], [26, 79], [8, -105]];
  const open = (x: number, z: number) => GAPS.some(([gx, gz]) => Math.hypot(x - gx, z - gz) < 7);
  const nearFeature = (x: number, z: number) => FEATURES.some(([fx, fz, r]) => Math.hypot(x - fx, z - fz) < r);
  const FEATURES: [number, number, number][] = [[28, -10, 12], [-96, 26, 22], [-81, 80, 40], [-23, -8, 18], [-93, -76, 28], [-20, -152, 24], [111, 152, 26], [211, -84, 20], [5, 12, 16]];
  k.lod(0);
  // the ground: lawn cells inside the island, sand on the beach (the terrain's own under them); a cell
  // the shore runs through is split, and its pieces on the land kept, so the lawn meets the promenade
  const CELL = 10, GREENS = ["#6c9246", "#6f9448", "#6a8f44", "#71964a"];
  const cell = (x: number, z: number, w: number, depth: number): void => {
    const mx = x + w / 2, mz = z + w / 2, body = inBody(mx, mz), arm = !body && inArm(mx, mz);
    const whole = [[x, z], [x + w, z], [x, z + w], [x + w, z + w]].every(([px, pz]) => (body ? inBody(px!, pz!) : inArm(px!, pz!)) && c.coast(px!, pz!) > 1.5);
    if (!whole && depth > 0) { const h = w / 2; for (const [dx, dz] of [[0, 0], [h, 0], [0, h], [h, h]] as const) cell(x + dx, z + dz, h, depth - 1); return; }
    if ((!body && !arm) || c.coast(mx, mz) < 2.5) return;
    const col = arm ? SAND : GREENS[(Math.floor(x / CELL) * 7 + Math.floor(z / CELL) * 13) & 3]!, lift = arm ? 0.04 : 0.06;
    laid(k, c, x, z, x + w, z + w, lift, col);
  };
  for (let x = -200; x < 260; x += CELL) {
    if ((x + 200) % 60 === 0) yield;
    for (let z = -240; z < 222; z += CELL) {
      const mx = x + CELL / 2, mz = z + CELL / 2;
      if (!inPoly(mx, mz, GREEN_HULL) && ![[x, z], [x + CELL, z], [x, z + CELL], [x + CELL, z + CELL]].some(([px, pz]) => inBody(px!, pz!) || inArm(px!, pz!))) continue;
      cell(x, z, CELL, 2);
    }
  }
  yield;
  // the promenade round the shore, the parapet on the seawall, the rocks down into the water
  const shore = (ring: readonly P2[], from: number, to: number, w: number, wall: boolean) => {
    const n = ring.length, inside = ring === GREEN_BODY ? inBody : inArm;
    for (let e = from; e < to; e++) {
      const a = ring[e % n]!, b = ring[(e + 1) % n]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.5) continue;
      let nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (!inside(mx + nx * 2, mz + nz * 2)) { nx = -nx; nz = -nz; }
      // (along the land join, no sea outside it: the paving runs on, no wall)
      const sea = c.coast(mx - nx * 4, mz - nz * 4) < 0;
      const yA = Math.max(Y(a[0], a[1]), Y(a[0] + nx * 5, a[1] + nz * 5)), yB = Math.max(Y(b[0], b[1]), Y(b[0] + nx * 5, b[1] + nz * 5));
      // (in pieces a few metres long, in two widths: the ground bends down to the wall along it)
      for (let i = 0, n = Math.max(1, Math.ceil(L / 6)); i < n; i++) {
        const at = (t: number, o: number): V3 => { const x = a[0] + (b[0] - a[0]) * t + nx * o, z = a[1] + (b[1] - a[1]) * t + nz * o; let h = o ? -Infinity : yA + (yB - yA) * t; for (const j of o === w ? [-1.5, 0] : o ? [-1.8, -0.9, 0, 0.9, 1.8] : [0, 0.9, 1.8]) h = Math.max(h, Y(x + nx * j, z + nz * j)); return [x, h + 0.12, z]; };
        for (const [o0, o1] of [[0, w / 2], [w / 2, w]] as const) upQuad(k, at(i / n, o0), at((i + 1) / n, o0), at((i + 1) / n, o1), at(i / n, o1), e % 2 ? ROSE : ROSE2);
      }
      // (the bends: a wedge to close the gap with the next edge's strip)
      upTri(k, [b[0], yB + 0.1, b[1]], [b[0] + nx * w, yB + 0.1, b[1] + nz * w], [b[0] + nz * w * 0.7, yB + 0.1, b[1] - nx * w * 0.7], e % 2 ? ROSE : ROSE2);
      if (!sea || !wall) continue;
      k.quad([a[0], yA + 0.1, a[1]], [b[0], yB + 0.1, b[1]], [b[0] - nx * 4.5, c.sea - 1.2, b[1] - nz * 4.5], [a[0] - nx * 4.5, c.sea - 1.2, a[1] - nz * 4.5], ROCK, { both: true });
      if (open(mx, mz)) continue;
      k.place(mx + nx * 0.25, Math.min(yA, yB) + 0.12, mz + nz * 0.25, Math.atan2(-(b[1] - a[1]), b[0] - a[0]), () => {
        k.box(0, 0, 0, L + 0.4, 0.75, 0.45, STONE);
        k.box(0, 0.75, 0, L + 0.5, 0.08, 0.6, "#d8cdb8");
        k.solid(0, 0, L + 0.4, 0.5, -0.2, 0.85);
      });
    }
  };
  shore(GREEN_BODY, 0, GREEN_BODY.length, 7, true);
  // (the beach's outer side has the promenade and the wall; its lagoon side is the sand, down to the water)
  shore(GREEN_ARM, 38, GREEN_ARM.length, 8, true);
  yield;
  // the paths across the gardens
  k.lod(0);
  for (const p of [
    [[-200, 40], [-170, 38], [-130, 30], [-96, 26], [-60, 20], [-25, 15], [5, 12]],
    [[-96, 26], [-92, 52], [-81, 70]],
    [[-96, 26], [-104, -20], [-93, -60]],
    [[-93, -76], [-62, -112], [-24, -136]],
    [[-81, 104], [-40, 140], [10, 165], [70, 165], [100, 152]],
    [[-20, -152], [2, -128], [8, -110]],
    [[-25, 15], [-34, -40], [-62, -100]],
    [[-150, 120], [-130, 90], [-110, 60], [-96, 26]],
    [[5, 12], [12, 40], [10, 62], [26, 78]],
  ] as P2[][]) pathStrip(k, c, p, 4, ROSE, 0.1);
  // the plazas: by the watchtower's pier, round the spiral mound
  for (const [x, z, r] of [[6, 10, 17], [-96, 26, 21]] as const) {
    roundel(k, c, x, z, 0, r, ROSE, 0.125);
  }
  yield;
  // the watchtower on its pier at the lagoon's edge: a square foot, the slim white shaft, the viewing deck, the green crown, its red light
  {
    const x = 29, z = -10, g = Y(x, z) + 0.1;
    k.place(x, g, z, 65.7 * Math.PI / 180, () => {
      k.lod(0);
      k.box(0, 0, 0, 11, 0.6, 11, "#d9d2c3");
      k.box(0, 0.6, 0, 7, 4, 7, WHITE);
      k.box(0, 1.2, 3.52, 5, 2.6, 0.06, GLASS, { night: 0.5, gloss: 0.8 });
      k.solid(0, 0, 7, 7, 0, 4.6);
      k.cyl(0, 4.6, 0, 1.8, 22, "#efe9dc", { top: 1.3, seg: 12 });
      k.cyl(0, 26.6, 0, 4.6, 0.5, "#d9d2c3", { seg: 14 });
      k.cyl(0, 27.1, 0, 4.3, 2.6, "#6f9fb8", { seg: 14, gloss: 0.9, night: 0.6 });
      k.cyl(0, 29.7, 0, 4.8, 0.45, "#d9d2c3", { seg: 14 });
      k.ball(0, 30.15, 0, 3.1, "#2f8f6a", { seg: 12, from: 0, to: 0.5 });
      k.cyl(0, 33.2, 0, 0.14, 1.8, STEEL, { seg: 5 });
      k.beacon(0, 35.4, 0);
      k.box(0, 29.0, 0, 9.0, 0.12, 9.0, "#ffe6b0", { crown: 1, night: 1 });
      k.halo(0, 28.4, 0, 14, "#8fd8ff", 0.6);
      k.solid(0, 0, 3.4, 3.4, 4.6, 33);
      hang(k, life, "wait", 0, 5.2, 0, 3, 1.5);
      k.lod(1);
      for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; k.box(Math.sin(a) * 4.5, 29.7 + 0.45, Math.cos(a) * 4.5, 0.06, 1.0, 0.06, STEEL); }
    });
  }
  // the round stage out in the lagoon on its own bridge: three stone rings stepping up to a floor
  {
    const x = 27, z = 50, s0 = c.sea;
    k.lod(0);
    for (const [r, h, col] of [[20, 0.9, "#cfc3ab"], [16.5, 1.35, "#ddd3bf"], [13, 1.8, "#e8e0cf"]] as const) {
      sector(k, x, z, s0 + h, r - 3.5, r, 0, TAU, col, 20);
      riser(k, x, z, s0 - 1.5, s0 + h, r, 0, TAU, "#b8ad97", 20);
      for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU, rm = r - 1.75; k.solid(x + Math.sin(a) * rm, z + Math.cos(a) * rm, r * 0.8, 3.5, -2, s0 + h, -a); }
    }
    sector(k, x, z, s0 + 1.8, 0, 9.5, 0, TAU, "#e8e0cf", 16);
    k.solid(x, z, 13.4, 13.4, -2, s0 + 1.8);
    k.place(x, s0 + 1.8, z, 0, () => { k.lod(1); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; k.box(Math.sin(a) * 8.5, 0, Math.cos(a) * 8.5, 0.3, 4, 0.3, WHITE); } k.lod(2); k.cyl(0, 4, 0, 8.8, 0.2, WHITE, { seg: 12 }); });
    // (its bridge to the shore, south)
    const z0 = z + 19.5, z1 = 82, gy = Y(x, z1);
    k.place(x, 0, (z0 + z1) / 2, 0, () => {
      const L = z1 - z0;
      k.box(0, Math.min(gy, s0 + 0.9) + 0.0, 0, 3.6, 0.3, L, "#d9d2c3");
      for (const s of [-1, 1]) k.box(s * 1.8, Math.min(gy, s0 + 0.9) + 0.3, 0, 0.1, 0.9, L, STEEL);
      k.solid(0, 0, 3.6, L, -2, Math.min(gy, s0 + 0.9) + 0.3);
    });
    hang(k, life, "sit", x, z + 4, Math.PI, 12, 6, s0 + 1.8);
  }
  yield;
  // the spiral garden mound: rings of lawn stepping up, stone at each step, a little dome on top
  {
    const x = -96, z = 26, g = Y(x, z) + 0.12;
    k.lod(0);
    for (let t = 0; t < 6; t++) {
      const r = 16 - t * 2.2, y0 = g + t * 0.42, y1 = y0 + 0.42;
      sector(k, x, z, y1, Math.max(0, r - 2.2), r, 0, TAU, t % 2 ? LAWN : LAWN2, 20);
      riser(k, x, z, y0, y1, r, 0, TAU, STONE, 20);
      k.solid(x, z, r * 1.55, r * 1.55, y0 - 1, y1, t * 0.4);
    }
    k.place(x, g + 2.52, z, 0, () => {
      k.lod(1);
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; k.box(Math.sin(a) * 2.2, 0, Math.cos(a) * 2.2, 0.25, 2.6, 0.25, WHITE); }
      k.ball(0, 2.6, 0, 2.6, WHITE, { seg: 10, from: 0, to: 0.5 });
      hang(k, life, "chat", 0, 0, 0, 3, 1.5);
    });
  }
  // the hedged garden by the plaza
  {
    const x = -23, z = -8;
    for (const r of [13, 8.5]) for (let i = 0; i < 10; i++) {
      if (i === 2 || i === 7) continue;
      const p = i / 10 * TAU, q = (i + 1) / 10 * TAU, ax = x + Math.sin(p) * r, az = z + Math.cos(p) * r, bx = x + Math.sin(q) * r, bz = z + Math.cos(q) * r;
      k.place((ax + bx) / 2, Y((ax + bx) / 2, (az + bz) / 2), (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), () => props.hedge(k, Math.hypot(bx - ax, bz - az)));
    }
    tree(k, x, z, 77, "garden", Y(x, z));
    hang(k, life, "stroll", x, z, 0, 4, 6, Y(x, z));
  }
  // the grass amphitheatre: curved tiers of lawn on stone risers round a stage, looking south
  {
    const x = -81, z = 92, g = Y(x, z) + 0.12, A = Math.PI - 1.15, B = Math.PI + 1.15;
    k.lod(0);
    sector(k, x, z, g + 0.6, 0, 8, Math.PI - 1.4, Math.PI + 1.4, "#e0d6c2", 10);
    riser(k, x, z, g, g + 0.6, 8, Math.PI - 1.4, Math.PI + 1.4, STONE, 10);
    k.solid(x, z - 4, 12, 7, g - 1, g + 0.6);
    for (let t = 0; t < 8; t++) {
      const r0 = 11 + t * 3, y = g + 0.4 * (t + 1);
      sector(k, x, z, y, r0, r0 + 3, A, B, t % 2 ? LAWN : LAWN2, 14);
      riser(k, x, z, y - 0.4, y, r0, A, B, STONE, 14);
      for (let i = 0; i < 6; i++) { const a = A + (B - A) * (i + 0.5) / 6, rm = r0 + 1.5; k.solid(x + Math.sin(a) * rm, z + Math.cos(a) * rm, (B - A) * rm / 6 + 0.4, 3, y - 1.5, y, -a); }
    }
    hang(k, life, "sit", x, z - 20, 0, 14, 8, g + 2);
    k.place(x, g + 0.6, z - 2, 0, () => { k.lod(2); k.sign(0, 0, -6.2, 4.4, 0.6, { ar: "المسرح المكشوف", en: "Amphitheatre", style: "plate", bg: "#2f4f3a", fg: "#ffffff" }, { double: true }); });
  }
  yield;
  // the restaurants and cafés, where OSM has them
  for (const [x, z, rot, w, d, upper, name] of [
    [-93, -76, 66.4, 33, 34, true, { ar: "مطعم الجزيرة", en: "Island Restaurant" }],
    [-20, -152, 29, 23, 31, true, { ar: "مقهى الجزيرة", en: "Island Café" }],
    [111, 152, 18, 35, 29, true, { ar: "مطعم البحيرة", en: "Lagoon Restaurant" }],
    [211, -84, 21.5, 19, 29, false, { ar: "خدمات الشاطئ", en: "Beach Services" }],
  ] as const) {
    k.place(x, Y(x, z) + 0.1, z, rot * Math.PI / 180, () => islandPavilion(k, w, d, name, upper));
    k.place(x, Y(x, z), z, rot * Math.PI / 180, () => { hang(k, life, "browse", 0, d / 2 + 2, Math.PI, 4, 3); hang(k, life, "sit", w / 2 + 3, 0, -HALF, 3, 2); });
  }
  // the footbridge across to the beach's north end, and the round court at its tip
  {
    const ax = 18, az = -177, bx = 34, bz = -179, L = Math.hypot(bx - ax, bz - az) + 4;
    k.place((ax + bx) / 2, Math.max(Y(ax, az), Y(bx, bz)) - 0.35, (az + bz) / 2, Math.atan2(bx - ax, bz - az), () => places.islandBridge(k, L, life));
    const x = 57, z = -198, g = Y(x, z);
    sector(k, x, z, g + 0.12, 15, 19, 0, TAU, ROSE, 20);
    k.place(x, g + 0.05, z, 0.3, () => props.volleyballNet(k));
    hang(k, life, "chat", x + 8, z, 0, 4, 2, g);
  }
  // the round lookout at the beach's south tip
  {
    const x = 182, z = 112, g = Y(x, z) + 0.12;
    sector(k, x, z, g, 0, 9, 0, TAU, ROSE, 14);
    k.place(x, g, z, 0, () => {
      k.lod(1);
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; k.box(Math.sin(a) * 4, 0, Math.cos(a) * 4, 0.25, 3, 0.25, WHITE); }
      k.cyl(0, 3, 0, 4.6, 0.3, WHITE, { seg: 12 });
      k.cyl(0, 3.3, 0, 4.3, 1.2, "#2f8f6a", { top: 0.4, seg: 12 });
      hang(k, life, "chat", 0, 0, 0, 4, 2);
    });
  }
  yield;
  // the trees: thick in the gardens, palms along the promenade
  k.lod(1);
  let n = 0;
  for (let i = 0; i < 1500 && n < 260; i++) {
    const x = -195 + rnd() * 370, z = -232 + rnd() * 450;
    if (!inBody(x, z) || c.coast(x, z) < 11 || nearFeature(x, z)) continue;
    n++;
    if (rnd() < 0.25) palm(k, x, z, 6 + rnd() * 3, Math.floor(rnd() * 1e6), Y(x, z));
    else tree(k, x, z, Math.floor(rnd() * 1e6), rnd() < 0.6 ? "shade" : "garden", Y(x, z));
    if (n % 20 === 0) yield;
  }
  yield;
  // the lamps and benches along the promenade; the parasols on the beach
  const along = (ring: readonly P2[], from: number, to: number, every: number, f: (x: number, z: number, a: number) => void) => {
    let acc = every / 2;
    for (let e = from; e < to; e++) {
      const a = ring[e % ring.length]!, b = ring[(e + 1) % ring.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let t = acc; t < L; t += every) f(a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L, Math.atan2(b[0] - a[0], b[1] - a[1]));
      acc = (acc - L) % every; if (acc < 0) acc += every;
    }
  };
  const inward = (x: number, z: number, a: number, d: number, inside: (x: number, z: number) => boolean): P2 | null => {
    for (const s of [1, -1]) { const px = x + Math.cos(a) * d * s, pz = z - Math.sin(a) * d * s; if (inside(px, pz)) return [px, pz]; }
    return null;
  };
  along(GREEN_BODY, 0, GREEN_BODY.length - 3, 28, (x, z, a) => {
    const p = inward(x, z, a, 6.6, inBody);
    if (p && c.coast(p[0], p[1]) > 3) lamp(k, life, p[0], p[1], 4.5, Y(p[0], p[1]) + 0.12);
    const q = inward(x, z, a, 2.2, inBody);
    if (q && !open(x, z) && rnd() < 0.5) k.place(q[0], Y(q[0], q[1]) + 0.12, q[1], a + HALF, () => props.bench(k));
  });
  along(GREEN_ARM, 38, GREEN_ARM.length, 30, (x, z, a) => { const p = inward(x, z, a, 7.4, inArm); if (p) lamp(k, life, p[0], p[1], 4.5, Y(p[0], p[1]) + 0.12); });
  const COLS = ["#2f7fb8", "#e05a3a", "#2f8f6a", "#f2c62a"];
  along(GREEN_ARM, 8, 36, 11, (x, z, a) => {
    const p = inward(x, z, a, 9, inArm);
    if (!p || c.coast(p[0], p[1]) < 2) return;
    const col = COLS[Math.floor(rnd() * 4)]!;
    k.place(p[0], Y(p[0], p[1]), p[1], 0, () => props.beachUmbrella(k, rnd() < 0.5 ? "wood" : "plastic", col));
    if (rnd() < 0.4) hang(k, life, "sit", p[0] + 1.6, p[1], 0, 2, 1, Y(p[0], p[1]));
  });
  // the floating jetty out into the lagoon, the pedal boats by it
  {
    const ax = 10, az = -104, bx = 52, bz = -163, L = Math.hypot(bx - ax, bz - az), y = c.sea + 0.35;
    k.place((ax + bx) / 2, y, (az + bz) / 2, Math.atan2(bx - ax, bz - az), () => {
      k.lod(0);
      k.box(0, 0, 0, 2.4, 0.3, L, "#d9d2c3");
      k.solid(0, 0, 2.4, L, -1, 0.3);
      k.lod(1);
      for (let t = -L / 2 + 4; t < L / 2; t += 8) for (const s of [-1, 1]) k.cyl(s * 1.3, -1, t, 0.12, 2.2, STEEL, { seg: 5 });
      for (let i = 0; i < 4; i++) k.place(3.2, -0.1, L / 2 - 6 - i * 3.4, 0, () => {
        k.box(-0.7, 0, 0, 0.6, 0.5, 2.6, i % 2 ? "#f2c62a" : "#2f7fb8"); k.box(0.7, 0, 0, 0.6, 0.5, 2.6, i % 2 ? "#f2c62a" : "#2f7fb8");
        k.box(0, 0.5, -0.2, 1.8, 0.12, 1.6, WHITE); k.box(0, 0.62, 0.3, 1.2, 0.6, 0.12, WHITE);
      });
    });
    hang(k, life, "wait", ax + (bx - ax) * 0.2, az + (bz - az) * 0.2, 0, 3, 1.5, y);
  }
  // the name at the way in from the beach, the strollers round the promenade
  k.place(-196, Y(-196, 40) + 0.1, 40, -HALF, () => plaque(k, 0, 0, 5, { ar: "الجزيرة الخضراء", en: "Green Island" }, "#2f6f4a", "#ffffff"));
  for (const [x, z] of [[-170, 60], [-150, -120], [-60, -210], [40, 205], [140, 175], [232, 40], [200, -150], [-40, 30]] as const) hang(k, life, "stroll", x, z, 0, 6, 8, Y(x, z));
}

// ---- Souk Al-Mubarakiya, the whole of its block ------------------------------------------------------

/**
 * One of the old market's buildings, filling x0..x1, z0..z1 of the frame: one storey or two of plaster
 * the colour of the mud it was, a low parapet, the ends of the roof's timbers (danchal) in a row under
 * it, shuttered shopfronts and wooden doors on the faces that a lane or the street runs by, the roof's
 * clutter of water tanks and air conditioners. `show`: the faces that are seen (1 +z, 2 −z, 4 +x, 8 −x:
 * those against a lane's stalls aren't).
 */
function oldBlock(k: Kit, x0: number, z0: number, x1: number, z1: number, h: number, show: number, seed: number): void {
  const r = rng(seed), w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const col = ["#d8c8a8", "#cdb994", "#e0d2b4", "#c9b08a"][Math.floor(r() * 4)]!;
  k.lod(0);
  k.box(cx, 0, cz, w, h, d, col);
  flatRoof(k, cx, cz, w + 0.2, d + 0.2, h, { wall: col, cope: "#d9ccb0", deck: "#b9a889", high: 0.75, seed });
  k.solid(cx, cz, w, d, 0, h + 0.7);
  // the faces: [middle along, the face's line, its length, which way it looks]
  const faces: [number, number, number, number][] = [[cx, z1, w, 0], [cx, z0, w, Math.PI], [x1, cz, d, HALF], [x0, cz, d, -HALF]];
  for (const [i, [m, line, L, a]] of faces.entries()) {
    if (!(show & (1 << i))) continue;
    const along = a === 0 || a === Math.PI;
    const fx = along ? m : line, fz = along ? line : m;
    k.place(fx, 0, fz, a, () => {
      k.lod(1);
      // shopfronts below, shuttered windows above
      const n = Math.max(1, Math.floor(L / 5.5)), bw = L / n;
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + (i + 0.5) * bw, kind = r();
        if (kind < 0.55) { k.box(x, 0.1, 0.03, bw - 1.2, 2.6, 0.05, "#5a3c22"); k.box(x, 2.75, 0.2, bw - 0.8, 0.12, 0.45, WOOD_DARK); k.box(x, 0.12, 0.07, bw - 1.4, 2.4, 0.03, i % 3 ? "#8a6a48" : "#ffd9a0", { night: i % 3 ? 0.2 : 0.8 }); }
        else if (kind < 0.75) door(k, x, 0, 0, 1.4, 2.4, WOOD, col);
        if (h > 5 && r() < 0.8) { k.box(x, h - 2.6, 0.03, 1.1, 1.4, 0.06, "#4a3424"); k.box(x, h - 2.75, 0.08, 1.4, 0.12, 0.12, WOOD_DARK); }
      }
      k.lod(2);
      for (let x = -L / 2 + 1.2; x < L / 2 - 0.5; x += 2.6) k.box(x, h - 0.45, 0.25, 0.18, 0.18, 0.5, "#6b4a30");
    });
  }
}

/** a sail of white shade cloth on four masts, w × d, over (0, 0) of the frame */
function shadeSail(k: Kit, w: number, d: number, h: number): void {
  k.lod(1);
  const c: V3[] = [[-w / 2, h, -d / 2], [w / 2, h - 1.4, -d / 2], [w / 2, h, d / 2], [-w / 2, h - 1.4, d / 2]];
  k.tri(c[0]!, c[1]!, [0, h - 1.0, 0], WHITE, { both: true }); k.tri(c[1]!, c[2]!, [0, h - 1.0, 0], "#ecebe6", { both: true });
  k.tri(c[2]!, c[3]!, [0, h - 1.0, 0], WHITE, { both: true }); k.tri(c[3]!, c[0]!, [0, h - 1.0, 0], "#ecebe6", { both: true });
  k.lod(2);
  for (const p of c) k.cyl(p[0] * 1.04, 0, p[2] * 1.04, 0.1, p[1] + 0.3, STEEL, { seg: 5 });
}

/**
 * Souk Al-Mubarakiya in the old town, the whole of its block as OSM has it (240 × 115, its long side
 * along x): its lanes under timber-and-sheet roofs, stalls both sides (spices, perfume and oud, dates,
 * cloth, sadu, brass), lanterns hanging down their middles; two long lanes the length of the block,
 * three running across it; between them the old market's plastered buildings with their timber ends
 * and shutters, the two newer market halls round their skylit courts, the house on its west end; on
 * the open square at its north-east the grills and the shawarma under white shade sails, the karak cart.
 */
export function* mubarakiya(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const life = c.life;
  k.lod(0);
  // (the lanes' floor, the block's ground)
  groundPatch(k, c, -120, -55, 120, 57.5, 20, "#b3a892", 0.03);
  // the two long lanes, end to end, and the three across, north and south of them
  const ew: [number, number][] = [[-115, -88], [-84, -40], [-36, 8], [12, 45]];
  let seed = 90;
  for (const v of [-5, 6]) for (const [a, b] of ew) { k.place((a + b) / 2, 0, v, 0, () => shops.souqAlley(k, b - a, seed++)); yield; }
  // (the lane at 10 opens onto the square: no stalls)
  for (const u of [-86, -38]) for (const [a, b] of [[-54, -11], [12, 56]] as const) { k.place(u, 0, (a + b) / 2, HALF, () => shops.souqAlley(k, b - a, seed++)); yield; }
  for (const v of [-5, 6]) for (const [a, b] of ew) { const p = k.toWorld((a + b) / 2, 0, v); life.hangouts.push({ kind: "browse", x: p.x, y: p.y, z: p.z, heading: k.yaw + HALF, r: (b - a) / 2.4, room: 5 }); }
  for (const u of [-86, -38]) { const p = k.toWorld(u, 0, -33); life.hangouts.push({ kind: "browse", x: p.x, y: p.y, z: p.z, heading: k.yaw, r: 16, room: 4 }); }
  yield;
  // the buildings between the lanes
  let bs = 300;
  for (const [x0, z0, x1, z1, h, show] of [
    [-120, -55, -91, -11, 7.5, 10], [-81, -55, -43, -31, 4.6, 2], [-81, -27, -43, -11, 5.2, 0], [-33, -55, 5, -11, 7, 6],
    [15, -55, 120, -49, 7, 7], [80, -45, 120, -11, 7.5, 12], [45, -11, 120, -2, 6.5, 15], [50, 3, 120, 12, 4.8, 14],
    [-120, 12, -91, 57.5, 6.5, 9], [5, 12, 40, 57.5, 5, 5], [50, 12, 84, 33, 7, 9], [88, 12, 120, 57.5, 6, 5], [50, 37, 84, 57.5, 4.8, 9],
  ] as const) { k.place(0, 0, 0, 0, () => oldBlock(k, x0, z0, x1, z1, h, show, bs++)); }
  yield;
  // the two newer halls south of the lanes, each round a court under a skylight
  for (const x of [-62, -14]) k.place(x, 0, 35, 0, () => {
    const W = 36, D = 42, h = 7.5;
    k.lod(0);
    for (const [cx, cz, w, d] of [[0, -D / 2 + 4, W, 8], [0, D / 2 - 4, W, 8], [-W / 2 + 4, 0, 8, D - 16], [W / 2 - 4, 0, 8, D - 16]] as const) {
      k.box(cx, 0, cz, w, h, d, "#d9cbb0"); k.solid(cx, cz, w, d, 0, h);
    }
    k.box(0, h, 0, W + 0.4, 0.6, D + 0.4, "#cbbd9f");
    // (the court's roof: a frame of glass on steel, the stalls' lights under it)
    k.box(0, h - 0.2, 0, W - 16, 0.15, D - 16, "#9fb7c4", { gloss: 0.9, night: 0.5 });
    k.roof(0, h + 0.6, 0, W - 16, 2.2, D - 16, "#8fa7b4", { gable: "#8fa7b4" });
    k.lod(1);
    for (const s of [-1, 1]) { k.box(0, 0, s * (D / 2 + 0.03), 3.2, 3.4, 0.06, "#5a3c22"); k.sign(0, 3.8, s * (D / 2 + 0.1), 6, 0.8, { ar: "سوق المباركية", en: "Souq Al-Mubarakiya", style: "plate", bg: "#5a3c22", fg: "#f3e2b8" }, { night: 0.5, yaw: s > 0 ? 0 : Math.PI }); }
    for (let i = 0; i < 6; i++) k.box(-W / 2 + 10 + i * 3.2, 0, -D / 2 + 8.1, 2.6, 2.6, 0.05, "#ffd9a0", { night: 0.9 });
    const p = k.toWorld(0, 0, 0); life.hangouts.push({ kind: "browse", x: p.x, y: p.y, z: p.z, heading: k.yaw, r: 6, room: 6 });
  });
  // the square at the north-east: the grills, the shawarma and karak, under white sails, lanterns strung across
  {
    const gy = 0;
    groundPatch(k, c, 15, -49, 80, -11, 7, "#c4b79f", 0.075);
    for (const [x, z] of [[28, -38], [44, -38], [60, -38]] as const) { k.place(x, gy, z, 0, () => shops.grillSeating(k, 95 + x)); k.place(x, gy, z, 0, () => shadeSail(k, 14, 12, 5.2)); }
    k.place(70, gy, -22, -HALF, () => shops.shawarmaStand(k, 96));
    k.place(30, gy, -19, Math.PI, () => H.karakStall(k, 62, life));
    k.lod(2);
    for (let x = 20; x < 76; x += 3) k.box(x, 4.4, -28, 0.22, 0.3, 0.22, "#ffc477", { night: 1 });
    k.beam(20, 4.6, -28, 76, 4.6, -28, 0.02, DARK);
    for (const [x, z] of [[20, -28], [76, -28], [20, -46], [76, -14]] as const) lamp(k, life, x, z, 4.8);
    const p = k.toWorld(44, 0, -30); life.hangouts.push({ kind: "sit", x: p.x, y: p.y, z: p.z, heading: k.yaw, r: 14, room: 10 });
  }
  // the names over the lanes' mouths on the street
  k.lod(1);
  for (const [x, z, a] of [[-86, 57.6, 0], [-38, 57.6, 0], [-120.1, 0.5, -HALF], [45, 57.6, 0], [10, -55.1, Math.PI]] as const)
    k.place(x, 0, z, a, () => { for (const s of [-1, 1]) k.box(s * 2.6, 0, 0, 0.5, 5.2, 0.5, "#c9b08a"); k.box(0, 4.6, 0, 5.8, 0.9, 0.6, "#c9b08a"); k.sign(0, 4.65, 0.32, 4.4, 0.7, { ar: "سوق المباركية", en: "Souq Al-Mubarakiya", style: "plate", bg: "#5a3c22", fg: "#f3e2b8" }, { night: 0.5 }); });
}

// ---- Messila Water Village -------------------------------------------------------------------------

/** a pool: its outline (a shape its middle sees all of), a raised white coping round it, the water just under the coping's top */
export function pool(k: Kit, pts: readonly P2[], y: number, water: string): void {
  const n = pts.length, cx = pts.reduce((a, p) => a + p[0], 0) / n, cz = pts.reduce((a, p) => a + p[1], 0) / n, top = y + 0.2;
  const out = pts.map(([x, z]) => { const d = Math.hypot(x - cx, z - cz) || 1; return [x + (x - cx) / d * 0.8, z + (z - cz) / d * 0.8] as P2; });
  k.lod(0);
  fan(k, pts, y + 0.1, water, { gloss: 0.9 });
  for (let i = 0; i < n; i++) {
    const a = pts[i]!, b = pts[(i + 1) % n]!, oa = out[i]!, ob = out[(i + 1) % n]!;
    upQuad(k, [a[0], top, a[1]], [b[0], top, b[1]], [ob[0], top, ob[1]], [oa[0], top, oa[1]], "#f4f1ea");
    k.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], top, b[1]], [a[0], top, a[1]], "#9fd3df", { both: true });
    k.quad([oa[0], y - 0.4, oa[1]], [ob[0], y - 0.4, ob[1]], [ob[0], top, ob[1]], [oa[0], top, oa[1]], "#dcd8cc", { both: true });
  }
}

/** a slide from (ax, ay, az) down to (bx, by, bz), its trough `col`, curving `bend` m to the side half way */
function slide(k: Kit, a: V3, b: V3, bend: number, col: string): void {
  const N = 10, pts: V3[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, s = Math.sin(t * Math.PI) * bend, dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1;
    pts.push([a[0] + dx * t - dz / L * s, a[1] + (b[1] - a[1]) * (t * t * (3 - 2 * t)), a[2] + dz * t + dx / L * s]);
  }
  k.lod(0);
  for (let i = 0; i < N; i++) k.beam(pts[i]![0], pts[i]![1], pts[i]![2], pts[i + 1]![0], pts[i + 1]![1], pts[i + 1]![2], 1.1, col);
  k.lod(1);
  for (let i = 1; i < N; i += 2) if (pts[i]![1] > 1.2) k.cyl(pts[i]![0], 0, pts[i]![2], 0.14, pts[i]![1] - 0.5, STEEL, { seg: 5 });
}

/**
 * Messila Water Village on the beach road beside the Jumeirah Messilah hotel (1992), lot 130 × 100 as
 * the satellite picture has it: the free-form lagoon pool with its sand beach on the west, the long
 * L-shaped pool along the beach on the east, the children's splash pool with its slides south of the
 * slide tower in the middle, the water-play frame of buckets and sprays in the north-west, decks of
 * pale paving with palms, parasols and loungers between them, the gate and the café on the road side.
 */
function messila(k: Kit, c: SiteCtx): void {
  const life = c.life, y0 = c.ground(0, 0), rnd = rng(1992);
  k.lod(0);
  groundPatch(k, c, -65, -55, 65, 45, 10, "#ddd6c6", 0.05);
  const y = y0 + 0.08;
  // the lagoon pool and its beach
  const lagoon: P2[] = [[-60, 6], [-52, -2], [-40, -4], [-30, 0], [-24, 8], [-28, 16], [-34, 20], [-36, 30], [-42, 34], [-50, 30], [-52, 20], [-60, 14]];
  fan(k, lagoon.map(([x, z]) => [-42 + (x + 42) * 1.18, 15 + (z - 15) * 1.18] as P2), y + 0.03, "#ecdcb6");
  pool(k, lagoon, y + 0.04, "#43b7c9");
  // the long pool by the beach
  pool(k, [[32, -47], [56, -47], [56, 12], [44, 12], [44, -8], [32, -14]], y, "#3fb0c6");
  // the splash pool and the slide tower over it
  pool(k, [[4, 12], [26, 12], [28, 30], [20, 42], [6, 40], [2, 26]], y, "#57c3a8");
  k.place(2, y, -13, 0, () => {
    k.lod(0);
    k.box(0, 0, 0, 24, 4.2, 20, "#e9e4d8"); k.solid(0, 0, 24, 20, 0, 4.2);
    k.box(0, 4.2, 0, 24.6, 0.4, 20.6, "#2f7fb8");
    k.box(0, 0.4, 10.02, 18, 2.8, 0.06, GLASS, { night: 0.5, gloss: 0.8 });
    // (the tower's stair and its deck, 12 m up)
    k.box(8, 4.6, 6, 5, 7.6, 5, "#f2c62a"); k.solid(8, 6, 5, 5, 4.6, 12.2);
    k.box(8, 12.2, 6, 6.4, 0.4, 6.4, "#e05a3a");
    k.lod(1);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) k.box(8 + sx * 2.9, 12.6, 6 + sz * 2.9, 0.12, 2.2, 0.12, STEEL);
    k.roof(8, 14.8, 6, 6.6, 1.6, 6.6, "#e05a3a");
    k.lod(2);
    k.sign(0, 2.6, 10.3, 9, 1.0, { ar: "قرية المسيلة المائية", en: "Messila Water Village", style: "plate", bg: "#2f7fb8", fg: "#ffffff" }, { night: 0.6 });
  });
  slide(k, [10, y + 12.4, -5], [12, y + 0.5, 20], 6, "#e05a3a");
  slide(k, [12, y + 12.4, -6], [22, y + 0.5, 22], -5, "#f2c62a");
  slide(k, [8, y + 12.4, -4], [6, y + 0.5, 30], 9, "#2f8f6a");
  // the water-play frame: posts and beams in bright colours, buckets tipping on top, sprays
  k.place(-48, y, -40, 0.3, () => {
    k.lod(0);
    const cols = ["#e05a3a", "#f2c62a", "#2f7fb8", "#2f8f6a"];
    flat(k, 0, 0, 22, 18, "#57c3a8", 0.04, { gloss: 0.6 });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) k.cyl(-7.5 + i * 5, 0, -5 + j * 5, 0.18, 4 + (i % 2) * 2, cols[(i + j) % 4]!, { seg: 6 });
    for (let j = 0; j < 3; j++) k.box(0, 4, -5 + j * 5, 15.4, 0.4, 0.4, cols[j]!);
    for (let i = 0; i < 4; i++) k.box(-7.5 + i * 5, 6, 0, 0.4, 0.4, 10.4, cols[(i + 2) % 4]!);
    k.lod(1);
    for (let i = 0; i < 3; i++) k.cyl(-5 + i * 5, 6.4, 0, 0.9, 1.2, cols[i]!, { top: 1.2, seg: 8 });
    k.ball(0, 7.4, 0, 1.4, "#f2c62a", { seg: 8, from: 0, to: 0.5 });
    k.solid(0, 0, 15, 10, 0, 0.1);
    hang(k, life, "stroll", 0, 0, 0, 6, 6);
  });
  // palms, parasols and loungers on the decks
  for (let i = 0; i < 26; i++) {
    const x = -62 + rnd() * 124, z = -52 + rnd() * 94;
    if (Math.abs(x - 2) < 15 && Math.abs(z + 13) < 13) continue;
    if (x > 28 && x < 60 && z < 15) continue;
    if (x > 0 && x < 30 && z > 8 && z < 44) continue;
    if (Math.hypot(x + 42, z - 15) < 24 || Math.hypot(x + 48, z + 40) < 14) continue;
    palm(k, x, z, 5 + rnd() * 3, Math.floor(rnd() * 1e6), c.ground(x, z) + 0.08);
  }
  for (let i = 0; i < 8; i++) for (const [x0, z0, dz] of [[-22, -30, 4.5], [26, -44, 6.5]] as const) {
    if (x0 > 0 && i > 6) continue;
    const x = x0 + (x0 > 0 ? 0 : (i % 4) * 4), z = z0 + (x0 > 0 ? i : Math.floor(i / 4)) * dz;
    k.place(x, c.ground(x, z) + 0.05, z, x0 > 0 ? HALF : 0, () => { props.beachUmbrella(k, "plastic", i % 2 ? "#2f7fb8" : "#e05a3a"); k.lod(2); k.prop("lounger", 1.4, 0, 0, 0, 0.74, i, () => k.box(1.4, 0.2, 0, 0.7, 0.12, 1.9, WHITE), WHITE); });
    if (i % 2) hang(k, life, "sit", x + 1.4, z, 0, 2, 1, y);
  }
  // the gate and the ticket booth on the road side, the fence round the rest
  k.place(-20, y, 44, 0, () => {
    k.lod(0);
    for (const s of [-1, 1]) { k.box(s * 5, 0, 0, 1.6, 6, 1.6, "#2f7fb8"); k.solid(s * 5, 0, 1.6, 1.6, 0, 6); }
    k.box(0, 5.2, 0, 11.6, 1.4, 1.2, "#2f7fb8");
    k.sign(0, 5.3, 0.62, 9, 1.1, { ar: "قرية المسيلة المائية", en: "Messila Water Village", style: "plate", bg: "#2f7fb8", fg: "#ffffff" }, { night: 0.7, double: true });
    k.box(9, 0, -2, 4, 2.8, 3, WHITE); k.solid(9, -2, 4, 3, 0, 2.8);
    k.box(9, 1.0, -0.48, 2.6, 1.0, 0.04, GLASS, { night: 0.6 });
    hang(k, life, "queue", 9, 1, 0, 4, 1);
  });
  k.lod(1);
  for (const [ax, az, bx, bz] of [[-65, 45, -27, 45], [-13, 45, 65, 45], [-65, -55, 65, -55], [-65, -55, -65, 45]] as const) wall(k, ax, az, bx, bz, 2.0, 0.12, "#7fa3b8", y - 0.08, true, { gloss: 0.3 });
  for (const [x, z] of [[-30, 40], [0, 40], [30, 30], [-10, -45], [20, -50], [-60, 0]] as const) lamp(k, life, x, z, 4.4, c.ground(x, z) + 0.08);
  hang(k, life, "stroll", -10, 0, 0, 10, 14, y);
  hang(k, life, "chat", 40, 20, 0, 4, 2, y);
}

// ---- Sabah Al-Ahmad Sea City: its canals --------------------------------------------------------------

/**
 * The canals of Sabah Al-Ahmad Sea City and Al Khiran (seaCityWater.ts: OSM's water there, which the
 * coastline leaves out, so the ground has it as desert): each canal's water laid over the ground (its
 * outline cut into triangles none longer than 90 m a side, each corner on the ground, so it lies as
 * the ground does), a strip of pale sand along its banks, the boats of the chalets and villas moored
 * along them. The town's own streets and houses stand round it as they are.
 */
export function* seaCity(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const rnd = rng(2016), WET = "#2b6c73", BANK = "#d9c9a3", MAX = 90;
  const Y = (x: number, z: number) => c.ground(x, z) + 0.12;
  const big: [number, number, number][] = [];
  const water = (a: P2, b: P2, d: P2, n: number): void => {
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bd = Math.hypot(d[0] - b[0], d[1] - b[1]), da = Math.hypot(a[0] - d[0], a[1] - d[1]);
    // (split across its longest side till none is longer than MAX: a sliver's cut into a few, not into many)
    const most = Math.max(ab, bd, da), mid = (p: P2, q: P2) => c.ground((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) - (c.ground(...p) + c.ground(...q)) / 2;
    // (or where the ground would come up through it)
    const up = Math.max(mid(a, b), mid(b, d), mid(d, a), c.ground((a[0] + b[0] + d[0]) / 3, (a[1] + b[1] + d[1]) / 3) - (c.ground(...a) + c.ground(...b) + c.ground(...d)) / 3);
    if ((n < 14 && most > MAX) || (n < 20 && most > (up > 0.25 ? 5 : 16) && up > 0.07)) {
      if (ab >= bd && ab >= da) { const m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; water(a, m, d, n + 1); water(m, b, d, n + 1); }
      else if (bd >= da) { const m: P2 = [(b[0] + d[0]) / 2, (b[1] + d[1]) / 2]; water(a, b, m, n + 1); water(a, m, d, n + 1); }
      else { const m: P2 = [(d[0] + a[0]) / 2, (d[1] + a[1]) / 2]; water(a, b, m, n + 1); water(m, b, d, n + 1); }
      return;
    }
    upTri(k, [a[0], Y(a[0], a[1]), a[1]], [b[0], Y(b[0], b[1]), b[1]], [d[0], Y(d[0], d[1]), d[1]], WET, { gloss: 0.9 });
    const area = Math.abs((b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1])) / 2;
    if (area > 400) big.push([(a[0] + b[0] + d[0]) / 3, (a[1] + b[1] + d[1]) / 3, area]);
  };
  const ringOf = (f: readonly number[]): P2[] => { const p: P2[] = []; for (let i = 0; i + 1 < f.length; i += 2) p.push([f[i]!, f[i + 1]!]); return p; };
  for (const poly of SEA_CITY_WATER) {
    const outer = ringOf(poly[0]!), holes = poly.slice(1).map(ringOf);
    k.lod(0);
    const v2 = (p: readonly P2[]) => p.map(([x, z]) => new THREE.Vector2(x, z));
    const all = [...outer, ...holes.flat()];
    for (const [i, j, l] of THREE.ShapeUtils.triangulateShape(v2(outer), holes.map(v2))) water(all[i]!, all[j]!, all[l]!, 0);
    // the banks: sand on the land side of each edge
    for (const [ri, ring] of [outer, ...holes].entries()) {
      for (let e = 0; e < ring.length; e++) {
        const a = ring[e]!, b = ring[(e + 1) % ring.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 0.5) continue;
        let nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
        const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, inRing = inPoly(mx + nx, mz + nz, ring);
        // (out of the outline, into a hole)
        if (ri === 0 ? inRing : !inRing) { nx = -nx; nz = -nz; }
        const W = 3.5;
        // (in lengths short enough to lie on the ground where it rolls)
        const at = (t: number, o: number, y: number): [number, number, number] => { const x = a[0] + (b[0] - a[0]) * t + nx * o, z = a[1] + (b[1] - a[1]) * t + nz * o; return [x, Y(x, z) + y, z]; };
        const bank = (t0: number, t1: number, n: number): void => {
          const m = (t0 + t1) / 2, up = (o: number): number => at(m, o, 0)[1] - (at(t0, o, 0)[1] + at(t1, o, 0)[1]) / 2;
          if (n < 6 && (t1 - t0) * L > 6 && Math.max(up(0), up(W)) > 0.12) { bank(t0, m, n + 1); bank(m, t1, n + 1); }
          else upQuad(k, at(t0, 0, 0.06), at(t1, 0, 0.06), at(t1, W, 0.03), at(t0, W, 0.03), BANK);
        };
        bank(0, 1, 0);
      }
    }
    yield;
  }
  // the boats moored about the canals
  k.lod(1);
  for (let i = 0; i < 60 && big.length; i++) {
    const [x, z] = big[Math.floor(rnd() * big.length)]!;
    const len = 8 + rnd() * 10;
    k.place(x, Y(x, z) - 0.05, z, rnd() * TAU, () => yacht(k, len, Math.floor(rnd() * 1e6)));
  }
}

// ---- the Kuwait National Museum, on its real plan ----------------------------------------------------

/**
 * One of the museum's halls, w along x by d, h high: a slab of pale board-marked concrete on a dark
 * recessed glazed base, deep concrete fins down its long faces, and the roof of shallow ribbed
 * vaults across it (the stripes the halls show from the air).
 */
function museumHall(k: Kit, w: number, d: number, h: number, name: { ar: string; en: string } | null): void {
  const CON = "#e6e0d4", CON2 = "#d6cfc1", DARKG = "#3a4650";
  k.lod(0);
  k.box(0, 0, 0, w - 2, 3.4, d - 2, DARKG, { gloss: 0.6, night: 0.45 });
  k.box(0, 3.4, 0, w, h - 3.4, d, CON);
  k.solid(0, 0, w - 2, d - 2, 0, h);
  // (the vaults: a ridge every 4.5 m across the slab)
  const n = Math.max(2, Math.round(w / 4.5)), bw = w / n;
  for (let i = 0; i < n; i++) k.roof(-w / 2 + (i + 0.5) * bw, h, 0, bw, 1.3, d - 0.6, i % 2 ? CON : CON2);
  k.lod(1);
  for (const s of [-1, 1]) {
    for (let i = 0; i <= n; i++) k.box(-w / 2 + i * bw, 3.4, s * (d / 2 + 0.5), 0.5, h - 3.6, 1.0, CON2);
    k.box(0, 3.4, s * (d / 2 + 0.03), w - 0.4, 0.5, 0.06, CON2);
    for (let i = 0; i < n; i++) k.box(-w / 2 + (i + 0.5) * bw, 4.4, s * (d / 2 + 0.04), bw - 1.4, h - 6, 0.04, DARKG, { gloss: 0.5, night: 0.3 });
  }
  if (name) { k.lod(2); k.sign(0, 1.6, d / 2 + 0.1, Math.min(14, w * 0.4), 1.2, { ...name, style: "plate", bg: "#3a4650", fg: "#ffffff" }, { night: 0.6 }); }
}

/**
 * The Kuwait National Museum on the Gulf Road (Michel Écochard, 1977–83), on its OSM plan: its
 * halls of ribbed concrete round the central garden as a courtyard house is round its court, the
 * court under a lattice canopy of white shades, raised walkways joining the halls at its corners,
 * the long fifth hall on the south-west, the Planetarium's ribbed white dome at its west corner, and
 * on the grounds towards the sea the Al-Muhallab dhow up on its cradle.
 */
export function* nationalMuseum(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const life = c.life, y = c.ground(0, 0) + 0.05;
  k.lod(0);
  groundPatch(k, c, -108, -104, 64, 64, 14, "#d8cfbd", 0.05);
  const halls: [number, number, number, number, number, { ar: string; en: string } | null][] = [
    [28, -49, 71, 30, 12, { ar: "المتحف الوطني الكويتي", en: "Kuwait National Museum" }],
    [-26, 48, 82, 31, 11, null],
    [48, 35, 31, 62, 12, null],
    [-50, -22, 32, 50, 11, { ar: "القبة الفلكية", en: "Planetarium" }],
    [-94, 11, 27, 114, 9, null],
  ];
  for (const [x, z, w, d, h, name] of halls) {
    // (each hall built along its long side)
    const along = w >= d;
    k.place(x, y, z, along ? 0 : HALF, () => museumHall(k, along ? w : d, along ? d : w, h, name));
    yield;
  }
  // the court: the garden, the lattice of shades over it on slim columns
  flat(k, 0, 0, 56, 58, LAWN, y + 0.02);
  for (const [x, z] of [[-14, -12], [12, -16], [-16, 14], [14, 12], [0, 0], [-4, 20], [20, -2]] as const) palm(k, x, z, 6 + (x & 3), 900 + x * 7 + z, y);
  k.lod(0);
  const H = 14, S = 5;
  for (let i = -6; i <= 6; i++) {
    k.box(i * S, y + H, 0, 0.3, 0.5, 62, "#f2efe8");
    k.box(0, y + H, i * S, 60, 0.5, 0.3, "#f2efe8");
  }
  k.lod(1);
  for (let i = -6; i < 6; i++) for (let j = -6; j < 6; j++) {
    if ((i + j) & 1) continue;
    const x = (i + 0.5) * S, z = (j + 0.5) * S;
    k.tri([x - S / 2, y + H + 0.5, z - S / 2], [x + S / 2, y + H + 0.5, z - S / 2], [x, y + H + 2, z], "#f7f5ef", { both: true });
    k.tri([x + S / 2, y + H + 0.5, z + S / 2], [x - S / 2, y + H + 0.5, z + S / 2], [x, y + H + 2, z], "#ebe7de", { both: true });
  }
  for (const [x, z] of [[-27, -28], [27, -28], [-27, 28], [27, 28], [0, -28], [0, 28], [-27, 0], [27, 0]] as const) { k.cyl(x, y, z, 0.35, H, "#f2efe8", { seg: 6 }); k.solid(x, z, 0.7, 0.7, 0, H); }
  yield;
  // the raised walkways across the court's corners
  k.lod(0);
  for (const [ax, az, bx, bz] of [[-7, -34, -34, -7], [28, -34, 32, 4], [-34, 18, -12, 32], [32, 18, 14, 32]] as const) {
    const L = Math.hypot(bx - ax, bz - az);
    k.place((ax + bx) / 2, y + 5.5, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), () => {
      k.box(0, 0, 0, L, 0.6, 3.4, "#d6cfc1"); k.box(0, 0.6, 0, L, 2.4, 3.0, "#3a4650", { gloss: 0.6, night: 0.4 }); k.box(0, 3.0, 0, L, 0.4, 3.6, "#e6e0d4");
      k.solid(0, 0, L, 3.4, 0, 3.4);
    });
  }
  // the Planetarium's dome at the west corner: a drum, the white dome with its ribs
  k.place(-55, y, -65, 0, () => {
    k.lod(0);
    k.cyl(0, 0, 0, 13, 4, "#d6cfc1", { seg: 16 });
    k.ball(0, 4, 0, 12.8, "#f1eee8", { seg: 16, from: 0, to: 0.5 });
    k.solid(0, 0, 18, 18, 0, 14);
    k.lod(1);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * TAU;
      for (let j = 0; j < 4; j++) {
        const p = j / 4 * HALF, q = (j + 1) / 4 * HALF, r = 12.95;
        k.beam(Math.sin(a) * Math.cos(p) * r, 4 + Math.sin(p) * r, Math.cos(a) * Math.cos(p) * r, Math.sin(a) * Math.cos(q) * r, 4 + Math.sin(q) * r, Math.cos(a) * Math.cos(q) * r, 0.3, "#a9b0b6");
      }
    }
  });
  yield;
  // the Al-Muhallab dhow on the grounds towards the sea
  k.place(40, c.ground(40, -90), -90, 0.3, () => {
    k.lod(0);
    for (let i = -2; i <= 2; i++) k.box(0, 0, i * 5, 4.4, 1.2, 0.6, WOOD_DARK);
    k.solid(0, 0, 6, 30, 0, 4);
    k.place(0, 2.6, 0, -HALF, () => props.dhow(k), 1.8);
  });
  k.place(52, c.ground(52, -78), -78, Math.PI, () => plaque(k, 0, 0, 3.4, { ar: "المهلب", en: "Al-Muhallab" }, "#3a4650", "#ffffff"));
  for (const [x, z] of [[-60, -95], [0, -95], [60, -70], [64, 0], [-108, -50]] as const) lamp(k, life, x, z, 4.6, c.ground(x, z));
  hang(k, life, "stroll", 0, 0, 0, 10, 20, y);
  hang(k, life, "browse", 28, -66, 0, 6, 8, y);
  hang(k, life, "browse", 40, -82, 0, 4, 6, c.ground(40, -82));
}

/** the builders, by `build` key */
export const EXTRA_BUILDERS: Record<string, Builder> = {
  science: (k, c) => scientificCentre(k, c),
  ascc: (k, c) => asccCentre(k, c),
  sadu: (k, c) => saduHouseReal(k, c),
  amricani, maritime, moma, dickson, mirror, othman, souqBlock, zoo, fountain, stadiumKsc, yachtClub, sabahReserve, mutla, messila, seaCity, causewaySpan, shaheedMuseums,
};
