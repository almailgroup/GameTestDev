/**
 * Terminal 4's inside, laid out: one long hall along the whole kerb under a white folded roof, the desks in a single
 * row down its back wall, amber lit from behind; up the moving stairs in the middle to security and the passports,
 * through the duty free to the gates over the apron (41 to 44, whose planes stand outside); and for whoever lands,
 * along a white corridor by the glass to the passports, down from their balcony into a high baggage hall, through
 * customs, and out into the same long hall's other half. The names people, their days and their queues go by are
 * the same as Terminal 2's (folk.ts); nothing that's drawn is laid out as there. The names on the shops are made up.
 * Pure (no three.js).
 */
import { Layer, PIC } from "../blocks/textures";
import * as I from "../interiors/items";
import { T4_DOORS, T4_GATES } from "../siteAirport";
import { mat, Pat, pic, type Mat } from "../interiors/mesher";
import { Draft } from "./draft";
import { G, Line, U, type P2 } from "./frame";
import * as K from "./pieces";
import { ad, bed, core, curve, isle, lamps, LOW, pal, poster, rng, rug, snake, teller, tub, unit, type UnitStyle } from "./plan";
import { E4, SITES } from "./sites";
import * as T from "./things";

const N = Math.PI / 2, W4 = 143;
/** what it's made of: dark walls, white roofs, a pale floor crossed by dark lines (materials.ts), timber cut in diamonds, amber */
const FLOOR = mat("#d3d2ce", Layer.Plain, 0.95, 0, T.FLOOR), WALL = mat("#68645e", Layer.Plain, 0.3), PALE = mat("#dcdcd8", Layer.Plain, 0.2), FOLD = mat("#eef0f0", Layer.Plain, 0.08, 0.2), FLAT = mat("#e2e4e4", Layer.Plain, 0.05, 0.1, T.LIGHTS);
const TIMBER = mat("#94683f", Layer.Plain, 0.25, 0, T.DIAMOND), AMBER = mat("#f0b062", Layer.Plain, 0.55, 0.5, T.AMBER), BAR = mat("#f7f8f6", Layer.Plain, 0, 0.98), INK = mat("#17191c", Layer.Plain, 0.55), BLUE = mat("#16345e", Layer.Plain, 0.25), SKYLINE = mat("#7fb2dc", Layer.Plain, 0.2), SKY = mat("#2f6ea6", Layer.Weave), COAL = mat("#24262a", Layer.Weave), FELT = mat("#5a6068", Layer.Weave), CARPET = mat("#3d4a5c", Layer.Weave, 0, 0, Pat.CarpetTile);
const TILE = mat("#d9dedd", Layer.WallTile, 0.6), DARK_TILE = mat("#4a4b4c", Layer.FloorTile, 0.6), MARBLE = mat("#2f3034", Layer.Marble, 0.75), FROST = mat("#cfdcdc", Layer.Plain, 0.6, 0.12), PRAY = pic(Layer.PrayerCarpet), STAR = mat("#cdd6da", Layer.Plain, 0.2, 0, Pat.Star), LEAD = mat("#1f5d95", Layer.Plain, 0.45);
type Fill = (q: () => number) => void;

/** the doors along the kerb (siteAirport.ts leaves them open), where along it, and how wide and high */
export const DOORS4 = T4_DOORS;
/** the gates with a plane at them: where along the apron's glass their door is; which side its desk stands */
export const GATES4 = T4_GATES;
/** the long hall's roof, over its floor, by how far out it is */
const roof = (v: number): number => 10.75 + (73 - v) / 40 * 4.5;

export function plan4(): Draft {
  const d = new Draft(), P = pal(41);
  hall(d, P); corridor(d); passportsIn(d); baggage(d, P); security(d, P); duty(d, P); air(d, P); gates(d);
  return d;
}

// ---- what it's put together from ----------------------------------------------------------------------------

/** a roof folded like paper: flat facets, up and down by `drop`, running out in zigzags; a bar of light down every lower fold */
function folded(d: Draft, u0: number, u1: number, v0: number, v1: number, y: (v: number) => number, nu: number, nv: number, drop: number): void {
  const w = (u1 - u0) / nu, at = (i: number, j: number): readonly [number, number, number] => { const v = v0 + (v1 - v0) * j / nv; return [Math.min(u1, Math.max(u0, u0 + i * w + (j % 2 ? w * 0.5 : 0))), v, y(v) - (i % 2 ? drop : 0)]; };
  d.patch(nu, nv, (s, t) => at(Math.round(s * nu), Math.round(t * nv)), FOLD, false, { walk: false });
  for (let i = 1; i < nu; i += 2) d.patch(1, nv, (s, t) => { const p = at(i, Math.round(t * nv)); return [p[0] + (s - 0.5) * 0.2, p[1], p[2] - 0.03]; }, BAR, false, { walk: false });
}
/** a panel of cut timber on a dark wall, light round its edge; or a blue one */
function panel(d: Draft, u: number, v: number, yaw: number, w: number, h = 3.4, m: Mat = TIMBER): void { d.draw(u + Math.sin(yaw) * 0.14, v + Math.cos(yaw) * 0.14, yaw, q => { q.box(0, 0.35, 0.03, w, h, 0.08, m, { under: true }); for (const s of [-1, 1]) q.box(s * (w / 2 + 0.07), 0.35, 0.03, 0.05, h, 0.05, BAR); }); }
/** long ribbons of white over dark blue from end to end, thick where they turn and fine where they cross: as a pen's strokes, or the sea's */
function strokes(d: Draft, u: number, v: number, yaw: number, w: number, y0: number, h: number, seed: number): void {
  d.draw(u + Math.sin(yaw) * 0.16, v + Math.cos(yaw) * 0.16, yaw, m => {
    m.quad([-w / 2, y0, 0], [w / 2, y0, 0], [w / 2, y0 + h, 0], [-w / 2, y0 + h, 0], BLUE); const r = rng(seed), n = Math.round(w * (m.lite ? 0.45 : 1.7)), turns = Math.max(1, w / (17 + r() * 5)), way = r() * 6;
    for (let k = 0; k < (m.lite ? 3 : 4); k++) {
      const a = h * (0.27 - k * 0.055), off = way + k * (0.5 + r() * 0.3), b = y0 + h * (0.44 + 0.04 * k), wide = h * (0.062 - k * 0.012), W = turns * (1 + 0.05 * k);
      const P = (t: number): [number, number, number] => { const g = t * Math.PI * 2 * W + off, up = b + a * Math.sin(g) + h * 0.07 * Math.sin(g * 0.37 + k); return [(t - 0.5) * (w - 0.3), up, wide * (0.12 + 0.88 * Math.sin(g) ** 2) * Math.min(1, 0.15 + Math.min(t, 1 - t) * 12)]; };
      for (let i = 0; i < n; i++) { const p = P(i / n), q = P((i + 1) / n), z = 0.02 + k * 0.012; m.quad([p[0], p[1] - p[2], z], [q[0], q[1] - q[2], z], [q[0], q[1] + q[2], z], [p[0], p[1] + p[2], z], k % 2 ? SKYLINE : PALE); }
    }
    m.box(0, y0 - 0.08, 0.03, w, 0.08, 0.1, INK, { under: true }); m.box(0, y0 + h, 0.03, w, 0.08, 0.1, INK, { under: true });
  });
}
/** a tall black slab with what's where written on it, and a board let into it */
function slab(d: Draft, u: number, v: number, yaw: number, l: readonly (readonly [string, string, string])[], board?: "dep" | "arr"): void {
  d.at(u, v, yaw, () => {
    d.draw(0, 0, 0, m => { m.box(0, 0, 0, 2.3, 4.5, 0.34, INK); m.box(0, 0, 0, 2.36, 0.06, 0.42, BAR); }); d.block(0, 0, 2.3, 0.5, 4.5);
    for (const s of [0, Math.PI]) { const z = s ? -0.2 : 0.2; for (const [k, [ar, en, icon]] of l.entries()) d.sign(ar, en, 0, 4.1 - k * 0.52, z, 2.16, 0.42, { yaw: s, icon }); if (board) d.screen(board, 0, 1.55, z, 2.05, 1.7, { yaw: s }); }
  });
}
/** a sign hanging over the way, read from both sides */
function over(d: Draft, u: number, v: number, yaw: number, ar: string, en: string, icon: string, y = 3.9, w = 6.4, up = 1.6): void { d.sign(ar, en, u, y, v, w, 0.9, { yaw, icon, double: true }); d.draw(u, v, yaw, m => { m.box(0, y - 0.5, 0, w + 0.16, 1.0, 0.04, INK, { under: true }); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.4), y + 0.5, 0, 0.03, up, 0.03, INK); }); }
/** a passage behind a black screen that people come out of and go into; (u, v): on the wall it's before, `yaw` out of it */
function passage(d: Draft, id: string, u: number, v: number, yaw: number, ar: string, en: string, icon: string, w = 7): void {
  d.at(u, v, yaw, () => { d.draw(0, 0, 0, m => { m.box(0, 0, 4.4, w, 3.3, 0.24, INK); m.box(0, 3.3, 4.4, w + 0.1, 0.08, 0.3, BAR); m.box(0, 0, 0.2, 3, 2.6, 0.1, INK); }); d.block(0, 4.4, w, 0.3, 3.3); d.sign(ar, en, 0, 2.65, 4.55, w - 1.4, 0.8, { icon }); d.portal(id, 0, 2.6, 0, 7); });
}
/** black seats in a row, on a strip of carpet; a table to charge at beside them */
function wait(d: Draft, u: number, v: number, yaw: number, n = 6, m: Mat = COAL, both = true): void { d.at(u, v, yaw, () => { d.put(T.seats(n, m, both), 0, both ? -0.75 : 0, 0, { of: d.of || "seat" }); }); d.pool(u, v, 2.6, 0.35); }
/** a pair of white columns leaning apart from one foot, up to the roof */
function vee(d: Draft, u: number, v: number, h: number, w = 3.4): void { d.draw(u, v, 0, m => { m.box(0, 0, 0, 1.5, 0.3, 1.1, INK); for (const s of [-1, 1]) m.bar([s * 0.3, 0.2, 0], [s * w, h, 0], 0.5, PALE); }); d.block(u, v, 1.7, 1.2, 1.2); for (const s of [-1, 1]) d.block(u + s * 0.8, v, 0.7, 0.7, 2.4); }
const shop = (ar: string, en: string, front: Mat, floor: Mat, wall: Mat, name = "#ffffff"): UnitStyle => ({ ar, en, front, floor, wall, name });

// ---- the long hall --------------------------------------------------------------------------------------------

function hall(d: Draft, P: I.Palette): void {
  const { front, back, mid } = E4, top = roof(back) - 0.05;
  d.in("land", 0, () => {
    d.flat(-W4, back, W4, front + 0.3, FLOOR, { step: 7 }); folded(d, -W4, W4, front - 0.3, back, roof, 40, 6, 1.3);
    // (outside: the paving that's there already, to walk over; the glass, between its doors)
    d.patch(41, 4, (s, t) => { const u = -W4 + 2 * W4 * s, v = front + 0.3 + (88.8 - front - 0.3) * t; return [u, v, SITES.t4.floor(u, v) - G] as const; }, FLOOR, true, { there: true }); d.patch(41, 1, (s, t) => { const u = -W4 + 2 * W4 * s, v = 78 + 1.5 * t; return [u, v, SITES.t4.floor(u, v) - G] as const; }, FLOOR, true, { there: true });
    { let a = -W4; for (const u of [...DOORS4.at, W4 + DOORS4.w / 2]) { const b = u - DOORS4.w / 2; d.block((a + b) / 2, front, b - a, 0.2, 3.4, 0, "glass"); a = b + DOORS4.w; } }
    d.wall([-W4, front - 0.35], [W4, front - 0.35], 1.9, WALL, { y: 9.3, solid: false, back: WALL });
    for (const [k, u] of DOORS4.at.entries()) {
      d.sliders.push({ u, v: front, y: G, yaw: 0, w: DOORS4.w, h: DOORS4.h, hall: "land" });
      const dep = u > 0;
      d.sign("الخروج · سيارات الأجرة · المواقف", "Way out · Taxis · Parking", u, DOORS4.h + 0.5, front - 0.62, 6, 0.6, { yaw: Math.PI, icon: "exit" }); d.draw(u, front - 0.35, 0, m => { m.box(0, DOORS4.h, 0, 8.4, 1.0, 0.5, INK, { under: true }); for (const s of [-1, 1]) m.box(s * 3.85, 0, 0, 0.7, DOORS4.h, 0.5, INK); });
      if (u) d.portal(`kerb:${dep ? 4 - (k - 3) : 3 + (3 - k)}`, u + (dep ? 5 : -5), 87.6, u + (dep ? 2 : -2), 83.4);
    }
    // the end walls; the wall behind, dark, cut timber as high as the upper floor
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { const a = back + 8 * k, b = a + 8, h = roof(b) - 0.05; if (s < 0) d.wall([-W4, b], [-W4, a], h, WALL); else d.wall([W4, a], [W4, b], h, WALL); }
    d.wall([31, back], [W4, back], 5.2, TIMBER); d.wall([31, back], [W4, back], top - 5.2, WALL, { y: 5.2, solid: false }); d.draw(87, back + 0.2, 0, m => m.box(0, 5.12, 0, 112, 0.1, 0.12, BAR, { under: true }));
    d.wall([-10, back], [31, back], U - G, WALL, { gaps: [[33.6, 13, 4.4]] });
    d.wall([-W4, back], [-89, back], top, WALL); d.wall([-75, back], [mid, back], top, WALL); d.wall([-89, back], [-75, back], top - 3.6, WALL, { y: 3.6 }); d.wall([mid, back], [-10, back], U - G, WALL);
    strokes(d, -112, back, 0, 44, 5.4, 7.6, 11); strokes(d, -45, back, 0, 46, 5.4, 7.6, 23); strokes(d, 84, back, 0, 60, 6.6, 6.2, 37);
    for (const u of [-126, -90, -54, -18, 18, 54, 90, 126]) vee(d, u, 62.4, roof(62.4) - 0.6);

    // ---- leaving: six groups of desks in one long row, a black head over each with its number, amber fronts
    let no = 1;
    d.draw(83, 33.72, 0, m => { m.box(0, 0, 0, 102, 0.42, 1.0, T.STEEL, { skip: "t" }); m.quad([-51, 0.43, 0.4], [51, 0.43, 0.4], [51, 0.43, -0.4], [-51, 0.43, -0.4], mat("#2a2c30", Layer.Plain, 0.2, 0, T.BELT), [0, 0, 0, 102, 0.8, 102, 0.8, 0]); }); d.block(83, 33.72, 102, 1, 0.8, 0, "low");
    for (let row = 1; row <= 6; row++) {
      const c = 24.5 + 17 * row, id = `checkin:${row}`;
      for (let q = 0; q < 6; q++) { const u = c + (q - 2.5) * 2.6; d.put(T.checkin(AMBER), u, 34.7, 0, { of: id }); d.sign(`${no++}`, "", u, 3.62, 36.36, 0.6, 0.46, { style: "small" }); if (q % 2) d.screen("gate", u - 1.3, 2.86, 36.34, 3.4, 0.7, { n: 100 + row }); }
      d.draw(c, 35.9, 0, m => { m.box(0, 2.4, 0, 15.6, 1.7, 0.8, INK, { under: true }); m.box(0, 2.36, 0.36, 15.6, 0.05, 0.05, BAR, { under: true }); for (const s of [-1, 1]) m.box(s * 7.95, 0, -0.4, 0.3, 4.1, 1.7, INK); });
      for (const s of [-1, 1]) d.block(c + s * 7.95, 35.5, 0.3, 1.7, 4);
      d.sign(`الصف ${row}`, `Row ${row}`, c - 5.4, 4.6, 36.3, 3.2, 0.85, { icon: "bag" });
      d.draw(c + 7.8, 33.72, 0, m => { m.box(0, 0, 0, 0.9, 1.3, 1.15, INK); m.box(-0.46, 0.44, 0, 0.02, 0.62, 0.8, T.BLACK); });
      d.at(c - 6.5, 40, N, () => snake(d, id, 0, 0, -1, 1, 13, 3, 1.35, id));
    }
    for (const u of [54, 90]) { for (let k = 0; k < 4; k++) for (const s of [0, 1]) d.put(T.kiosk(LEAD), u + (k - 1.5) * 1.15, 52 + (s ? 0.05 : -0.05), s ? 0 : Math.PI, { of: "kiosk" }); d.sign("سجّل بنفسك", "Self check-in", u, 2.85, 52, 3.6, 0.7, { double: true, icon: "kiosk" }); d.draw(u, 52, 0, m => { m.box(0, 2.46, 0, 4.9, 0.8, 0.04, INK, { under: true }); for (const s of [-1, 1]) m.box(s * 2.5, 0, 0, 0.08, 3.26, 0.08, INK); }); }
    d.put(T.wrapper(), 107, 48.6, 0, { of: "wrap" }); d.sign("تغليف الحقائب", "Bag wrapping", 107, 2.7, 48.8, 3.4, 0.6, { icon: "bag", double: true });
    d.put(T.roundDesk(TIMBER), 5, 54.4, 0, { of: "info" }); d.sign("الاستعلامات", "Information", 5, 3.2, 56.9, 3.6, 0.8, { double: true, icon: "info" }); d.draw(5, 56.9, 0, m => { m.box(0, 2.78, 0, 3.8, 0.86, 0.04, INK, { under: true }); for (const s of [-1, 1]) m.box(s * 1.75, 0, 0, 0.1, 3.6, 0.1, INK); });
    d.put(K.coffeeBar(T.WALNUT), 24, 52.4, 0, { of: "shop:kiosk1" }); d.sign("قهوة رشفة", "Rashfa Coffee", 24, 2.77, 56.72, 5.2, 0.42, { style: "shop", col: "#f0dcae" }); for (const [k, u] of [20.4, 24, 27.6].entries()) d.put(I.cafeTable(P, 2 + k % 2, rng(k + 12)), u, 58.8 + (k % 2) * 0.5, 0.3 * k, { of: "shop:kiosk1" });
    d.put(K.goldDraw(), 123, 49.6, 0, { of: "gold" }); d.sign("سحب ذهب الديرة", "Deera Gold Draw", 123, 4.05, 51.2, 4.6, 0.8, { style: "shop", col: "#f3cf6a", double: true });
    // the shops: in the wall by the stairs, and along the hall's end
    d.at(23.6, back, 0, () => unit(d, 0, 13, 7, 4.4, "shop:cafe", shop("فنجان الصباح", "Morning Finjan", T.WALNUT, DARK_TILE, TIMBER, "#e7c27a"), q => { d.put(I.counter(P, 6, { machine: true, glass: Layer.Produce }), -2.6, -6.4); for (const [x, z] of [[4.4, -2.8], [4.4, -5.4], [1.4, -2.6]] as const) d.put(I.cafeTable(P, 2, q), x, z - 0.4); }));
    const E = (v: number, w: number, id: string, st: UnitStyle, fill: Fill): void => d.at(W4, v, -N, () => d.at(0, 7, 0, () => unit(d, 0, w, 6.9, 4.4, id, st, fill, w * 0.6)));
    E(40.4, 8, "shop:pharmacy", shop("صيدلية السهيل", "Suhail Pharmacy", T.WHITE, TILE, T.WHITE, "#1f8f5a"), () => { d.put(I.wallShelf(Layer.Pharmacy, 5, 2.3), 0, -6.8); d.put(I.counter(P, 4), 0, -5); });
    E(49, 9, "shop:exchange", shop("صرافة البحر", "Al Bahar Exchange", LEAD, DARK_TILE, WALL), () => { for (const x of [-2.1, 2.1]) d.put(teller(), x, -5.6); });
    E(58, 9, "shop:books", shop("ورق وحبر", "Waraq Books", T.WALNUT, DARK_TILE, T.OAK, "#f0dcae"), q => { d.put(I.bookcase(P, 3, 2.2), -2.6, -6.8); d.put(I.till(P), 2.4, -5.8); d.put(I.gondola(Layer.Books, Layer.Books, 2.6, q), -1.6, -4); });
    for (const [a, b] of [[back, 36.4], [44.4, 44.5], [53.5, 53.5], [62.5, 63]] as const) if (b > a) d.wall([W4 - 7, a], [W4 - 7, b], 4.4, WALL);
    d.wall([W4 - 7, back], [W4 - 7, 63], 3.6, WALL, { y: 4.4, back: null }); d.wall([W4 - 7, 63], [W4, 63], 8, WALL); d.flat(W4 - 7, back, W4, 63, WALL, { y: 8, walk: false });
    passage(d, "carpark", W4, 68, -N, "المواقف", "Car park", "park"); passage(d, "metro", -W4, 60, N, "المواقف · الحافلات", "Car park · Buses", "park");
    // tickets, by the stairs' foot
    d.at(12.6, 47.4, 0, () => { d.draw(0, -0.3, 0, m => { m.box(0, 0, 0, 7.4, 2.8, 0.2, TIMBER); m.box(0, 2.8, 0, 7.5, 0.06, 0.24, BAR); }); d.block(0, -0.3, 7.4, 0.3, 2.8); for (const x of [-1.8, 1.8]) d.put(I.reception(P, 2.8), x, -0.1, 0, { of: "shop:tickets" }); d.sign("التذاكر", "Tickets", 0, 2.2, -0.14, 3, 0.6, { icon: "card" }); });

    // ---- the middle: white ribbons turning in the air between leaving and arriving; a Kuwaiti welcome under them
    d.draw(0, 58, 0, m => { const n = m.lite ? 40 : 84; for (let q = 0; q < 5; q++) for (let k = 0; k < n; k++) { const f = (t: number): [number[], number[]] => { const a = t * 4.4 + q * 0.42, R = 5.4 - q * 0.5, x = (t - 0.5) * 46, y = 7.6 + Math.sin(a) * 1.5 + q * 0.22, z = Math.cos(a) * R * 0.6, w = 0.16 + 0.34 * Math.sin(Math.PI * t); return [[x, y - w, z], [x, y + w, z + 0.12]]; }, [a, b] = f(k / n), [c, e] = f((k + 1) / n); m.quad(a, c, e, b, q % 2 ? BAR : FOLD); m.quad(b, e, c, a, q % 2 ? BAR : FOLD); } });
    d.put(T.welcome(), -36, 50, 0, { of: "welcome" }); d.draw(-36, 49.5, 0, m => { m.box(0, 0, 0, 4.6, 2.5, 0.14, T.SADU); m.box(0, 2.5, 0, 4.8, 0.95, 0.16, INK); }); d.block(-36, 49.5, 4.8, 0.2, 3.4); d.sign("حياكم الله", "Welcome to Kuwait", -36, 2.97, 49.62, 4.4, 0.8, { style: "name" }); for (const s of [-1, 1]) d.put(I.jalsa(P, 3.2, true), -36 + s * 4.6, 53, -s * N, { of: "seat" }); rug(d, -36, 53, 5.4, 4, 0, SKY);
    // ---- arriving: customs' doors, rails, people behind them; shops standing out into the hall
    const A = (u: number, w: number, id: string, st: UnitStyle, fill: Fill): void => { d.at(u, back + 7, 0, () => unit(d, 0, w, 6.8, 4.2, id, st, fill)); };
    A(-134.4, 16, "shop:carhire", shop("تأجير السيارات", "Car hire", WALL, DARK_TILE, WALL), () => { for (const [k, x] of [-5, 0, 5].entries()) { d.put(I.reception(P, 3), x, -6.2); d.sign(["درب الصحراء", "بوم", "رحّال"][k]!, ["Sahra Drive", "Boom Cars", "Rahhal"][k]!, x, 2.9, -6.6, 3, 0.55, { style: "shop", col: ["#e8a33a", "#5db4f5", "#ff7a66"][k]! }); } });
    A(-117, 14, "shop:mobile", shop("موجة", "Moja Mobile", T.WHITE, TILE, T.WHITE, "#e0563f"), q => { d.put(I.wallShelf(Layer.Gadgets, 4.6, 2.2), -3, -6.6); d.put(I.till(P), 3.4, -5.6); d.put(I.displayTable(q, Layer.Gadgets), -2, -3.4); });
    A(-57, 13, "shop:arrcafe", shop("قهوة الوصول", "Wusool Coffee", T.WALNUT, DARK_TILE, TIMBER, "#e7c27a"), q => { d.put(I.counter(P, 5.5, { machine: true, glass: Layer.Produce }), -2.6, -6.2); for (const [x, z] of [[4.4, -2.8], [4.4, -5.2], [1.6, -2.6]] as const) d.put(I.cafeTable(P, 2, q), x, z - 0.4); });
    A(-44, 12, "shop:flowers", shop("ورد وعود", "Ward & Oud", T.WHITE, TILE, BLUE, "#b23a5e"), q => { for (const x of [-4, -2.4, -0.8]) { d.put(I.plant(q, 1.3), x, -3); d.put(I.perfumeCase(P), x, -6.4); } d.put(I.till(P), 3.2, -5.6); });
    A(-31.6, 12, "shop:sim", shop("شرائح واتصالات", "SIM cards", LEAD, TILE, T.WHITE), () => { d.put(I.reception(P, 3.2), -2.6, -6); d.put(I.wallShelf(Layer.Gadgets, 4, 2.2), 3, -6.6); });
    // (their outer sides and tops)
    for (const [a, b] of [[-142.6, -109.8], [-63.7, -25.4]] as const) { for (const [u, s] of [[a, -1], [b, 1]] as const) if (s > 0) d.wall([u, back + 7], [u, back], 4.6, WALL); else d.wall([u, back], [u, back + 7], 4.6, WALL); d.wall([a, back + 7.05], [b, back + 7.05], 0.4, WALL, { y: 4.2, solid: false, thick: 0.4 }); d.flat(a, back, b, back + 7, WALL, { y: 4.6, walk: false }); }
    d.draw(-82, back + 0.1, 0, m => { m.box(0, 3.5, 0, 14.6, 1.5, 0.4, INK, { under: true }); for (const s of [-1, 1]) m.box(s * 7.1, 0, 0, 0.3, 3.5, 0.4, INK); m.box(0, 3.46, 0.1, 14, 0.05, 0.1, BAR, { under: true }); }); d.sign("القادمون", "Arrivals", -82, 4.25, back + 0.34, 9, 1.0, { icon: "arr" });
    for (const x of [-96, -68]) { d.draw(x, 41.5, N, m => T.railing(m, 12)); d.block(x, 41.5, 12, 0.14, 1.1, N, "low"); }
    d.of = "greet"; for (let k = 0; k < 11; k++) for (const s of [-1, 1] as const) d.place("greet", -82 + s * 15.1, 36 + k * 1.1, -s * N);
    d.of = "seat"; for (const [u, v] of [[-104, 46.6], [-104, 50], [-60, 47], [-60, 50.4]] as const) wait(d, u, v, 0, 7);
    d.screen("arr", -103.4, 2.9, 44.05, 6, 2.6); d.draw(-103.4, 43.9, 0, m => { m.box(0, 1.5, 0, 6.3, 2.8, 0.2, INK, { under: true }); for (const s of [-1, 1]) m.box(s * 2.8, 0, 0, 0.12, 1.5, 0.16, INK); }); d.block(-103.4, 43.9, 6.3, 0.3, 4);
    d.put(K.coffeeBar(LEAD), -66, 54.6, 0, { of: "shop:kiosk2" }); d.sign("قهوة المجلس", "Majlis Coffee", -66, 2.77, 58.92, 5.2, 0.42, { style: "shop", col: "#cfe6ff" }); for (const [k, u] of [-69.6, -66, -62.4].entries()) d.put(I.cafeTable(P, 2 + k % 2, rng(k + 90)), u, 60.6 + (k % 2) * 0.5, 0.4 * k, { of: "shop:kiosk2" });
    d.put(T.roundDesk(TIMBER), -99, 54.6, 0, { of: "info2" }); d.sign("زوروا الكويت", "Visit Kuwait", -99, 3.2, 57.1, 3.6, 0.8, { double: true, icon: "info" }); d.draw(-99, 57.1, 0, m => { m.box(0, 2.78, 0, 3.8, 0.86, 0.04, INK, { under: true }); for (const s of [-1, 1]) m.box(s * 1.75, 0, 0, 0.1, 3.6, 0.1, INK); });
    d.put(T.gateDesk(T.GOLD), -139.4, 50.4, N, { of: "taxi" }); d.sign("مكتب سيارات الأجرة", "Taxis", -W4 + 0.2, 3, 50.4, 4, 0.8, { yaw: N, icon: "taxi" });
    // ---- what stands about: seats, slabs with the boards, green in black tubs, trolleys, barrows
    for (const [u, v] of [[41, 57.6], [68, 57.8], [78, 57.8], [102, 57.6], [116, 60.4], [-8, 66], [8, 66.4], [-22, 56.6], [-48, 65.6], [-82, 60.4], [-114, 62.4], [-124, 50.6]] as const) wait(d, u, v, 0, 6, u % 4 ? COAL : FELT);
    for (const [u, v, w] of [[45.5, 63.4, 5], [63, 63.4, 5], [81, 63.4, 5], [99, 63.4, 5], [-27, 63.4, 5], [-45, 60.2, 4], [-100, 64, 5], [-131, 62.8, 4], [-9.4, 58.6, 3.4]] as const) bed(d, u, v, w, 0, LOW);
    for (const [u, v] of [[36.6, 48.2], [72, 48.4], [-24, 46.8], [-119, 57], [-76, 65], [131, 58]] as const) tub(d, u, v, 0.95, "fig", 2.9);
    slab(d, 45, 48, 0, [["تسجيل السفر", "Check-in 1–6", "bag"], ["البوابات", "Gates", "gate"]], "dep"); slab(d, 81, 47.8, 0, [["تسجيل السفر", "Check-in 1–6", "bag"], ["البوابات", "Gates", "gate"]], "dep"); slab(d, 14.6, 63, 0.5, [["المغادرون", "Departures", "dep"], ["القادمون", "Arrivals", "arr"]], "dep"); slab(d, -88.6, 51.6, 0.3, [["سيارات الأجرة", "Taxis", "taxi"], ["المواقف", "Parking", "park"]], "arr"); slab(d, -48, 58.4, -0.3, [["المغادرون", "Departures", "dep"], ["المواقف", "Parking", "park"]], "arr");
    for (const [u, v] of [[31, 66], [63.6, 68.6], [99.4, 68.6], [-28, 68.8], [-64, 68.8], [-99.6, 68.8]] as const) { d.put(T.trolleys(9), u, v); d.put(T.trolleys(9), u, v + 0.8); }
    for (const [k, u, v, y, c] of [["pearls", -21.6, 63.4, 0.2, SKY], ["nuts", -120.6, 45.6, 0, T.RUST], ["scarves", -56, 66, 0.1, T.NAVY], ["scent", -133, 45.4, 0, T.RUST]] as const) d.put(K.barrow(k, c), u, v, y, { of: `cart:${k}` });
    for (const [u, v, k] of [[60, 57.2, 1], [96, 58, 3], [-14, 48, 2], [-110, 56, 6], [-74.6, 48.6, 5], [-40, 60.4, 0]] as const) ad(d, u, v, 0.15 * (k - 3), k, 2, 2.6);
    for (const [u, v] of [[33, 60], [66, 46.6], [98, 46.6], [131.6, 45], [-53, 53], [-91, 58.6], [-126, 57.4]] as const) d.put(T.bin3(), u, v); for (const [u, v] of [[36, 57], [112, 57], [-88, 65], [-30, 58.4]] as const) d.put(T.charger(), u, v);
    for (const [k, u] of [-23.4, -20.8].entries()) d.put(K.machine(k === 1, LEAD), u, back + 0.2, 0, { of: "atm" });
    over(d, 54, 46.2, 0, "تسجيل السفر", "Check-in · Rows 1–6", "bag", 4.6, 7, 7); over(d, 1.6, 47.6, 0, "البوابات · الأمن · الجوازات", "Gates · Security · Passports", "up", 4.7, 7.4, 7); over(d, -82, 50, 0, "سيارات الأجرة · المواقف", "Taxis · Parking", "taxi", 4.4, 6.4, 7);
    // ---- up: two moving stairs and one down, a stair between, a lift
    for (const [u, r, w] of [[-7, 1, 1], [-4.8, 1, 1], [8.4, -1, 1], [1.8, 0, 5]] as const) d.mover([u, back + 12.9], [u, back], G, U, w, r);
    d.block(1.4, back - 0.15, 25, 0.2, U - 0.8 - G); d.put(T.liftFront(PALE), 14.6, back, 0); d.place("lift", 14.6, back + 1.1, Math.PI, "lift:0");
    kerb(d);
  });
  // the upper floor's edge over the hall: the way from the stairs to security
  d.in("land", 1, () => {
    d.flat(mid, 24, 31, back, FLOOR); d.flat(mid, 24, 31, back, FLAT, { y: 4.9, up: false }); d.draw(8.5, back + 0.1, 0, m => { m.box(0, -0.75, 0, 45, 0.75, 0.3, PALE, { under: true }); m.box(0, -0.7, 0.16, 45, 0.06, 0.02, BAR); });
    d.wall([mid, back], [31, back], roof(back) - (U - G) - 4.95, WALL, { y: 4.9, solid: false }); strokes(d, 8.5, back, 0, 40, 5.3, 3.8, 5);
    const rail = (a: number, b: number): void => { d.draw((a + b) / 2, back - 0.1, 0, m => T.railing(m, b - a)); d.block((a + b) / 2, back - 0.1, b - a, 0.14, 1.1, 0, "low"); }; rail(mid, -7.9); rail(-3.9, -1); rail(4.6, 7.5); rail(9.3, 31);
    d.wall([mid, 24], [31, 24], 4.9, TIMBER, { gaps: [[6.5, 8, 3.2]] }); d.wall([mid, back], [mid, 24], 4.9, WALL); d.wall([31, 24], [31, back], 4.9, WALL);
    d.sign("الأمن والجوازات · جميع البوابات", "Security & passports · All gates", -7.5, 3.8, 24.2, 8, 0.9, { icon: "sec" }); for (let k = 0; k < 4; k++) d.put(T.egate(), -10.5 + k * 2, 24.6, 0, { kinds: false });
    d.screen("dep", 5, 2.7, 24.24, 6.4, 3); wait(d, 24, 25, 0, 6, COAL, false); d.put(T.liftFront(PALE), 14.6, 24.15, 0); d.place("lift", 14.6, 25.3, Math.PI, "lift:1");
  });
}
/** before the doors: a shelter where the taxis wait, one where cars put down, benches, bollards, all on the paving that's there */
function kerb(d: Draft): void {
  const at = (u: number, v: number, f: () => void): void => d.at(u, v, 0, f, SITES.t4.floor(u, v) - G);
  for (const [u, w, ar, en, icon] of [[-90, 13, "سيارات الأجرة", "Taxis", "taxi"], [-54, 9, "سيارات الأجرة", "Taxis", "taxi"], [-18, 9, "الحافلات", "Buses", "park"], [54, 9, "إنزال الركاب", "Drop-off", "dep"], [90, 9, "إنزال الركاب", "Drop-off", "dep"]] as const) at(u, 83.6, () => { d.put(K.shelter(w), 0, -1, 0, { of: icon === "taxi" ? "taxirank" : "kerbseat" }); for (const s of [0, Math.PI]) d.sign(ar, en, 0, 2.94, s ? -1.12 : 1.12, Math.min(w - 1, 7), 0.56, { icon, yaw: s }); });
  for (const u of [-126, -99, -63, -27, 18, 45, 63, 99, 126]) at(u, 78, () => { d.put(K.block(3), 0, 0, 0, { of: "kerbseat" }); if (u % 2) d.put(T.bin3(), 3.4, 0); });
  for (let u = -138; u < 139; u += 4.2) if (DOORS4.at.every(x => Math.abs(x - u) > 1.4)) at(u, 87.9, () => d.put(K.bollard(), 0, 0));
  for (const u of [28, 44, 80, 116, -28, -44, -80, -116]) at(u, 79.6, () => { d.put(T.trolleys(8), 0, 0); });
}

// ---- security, and the passports out -------------------------------------------------------------------------

function security(d: Draft, P: I.Palette): void {
  const { mid, back } = E4, um = 56, v0 = -4, h = 4.9;
  d.in("sec", 1, () => {
    d.flat(mid, v0, um, 24, FLOOR); d.flat(mid, v0, um, 24, FLAT, { y: h, up: false }); d.flat(um, v0, W4, back, FLOOR); folded(d, um, W4, v0, back, () => h, 22, 8, 0.45);
    d.wall([mid, v0], [um, v0], h, PALE); d.wall([mid, 24], [mid, v0], h, WALL); d.wall([um, 23.85], [-3.5, 23.85], h, PALE); d.wall([-11.5, 23.85], [mid, 23.85], h, PALE); d.wall([-3.5, 23.85], [-11.5, 23.85], h - 3.2, PALE, { y: 3.2 });
    d.wall([um, 24], [um, v0], h, WALL, { back: WALL, gaps: [[14, 9, 3.4]] }); d.wall([um, back], [um, 24], h, WALL); d.wall([W4, v0], [W4, back], h, WALL); d.wall([W4, back - 0.15], [um, back - 0.15], h, WALL);
    d.wall([um, v0], [W4, v0], h, PALE, { gaps: [[56, 11, 3.6]] });
    for (const u of [0, 14, 50]) panel(d, u, 23.72, Math.PI, 5); for (const u of [66, 84, 128]) panel(d, u, v0, 0, 6); for (const v of [4, 20]) panel(d, W4 - 0.14, v, -N, 6); for (const u of [108, 126]) panel(d, u, back - 0.28, Math.PI, 7);
    // the line, then five lanes
    snake(d, "security", 23, 0.5, -1, 1, 19, 4, 1.4, "lane"); over(d, 26.5, 10, N, "التفتيش الأمني", "Security check", "sec", 3.5, 5, 0.9); over(d, -2, 17, 0, "جهّز بطاقة الصعود", "Have your boarding card ready", "card", 3.4, 6, 1);
    for (let k = 0; k < 5; k++) {
      const v = v0 + 0.8 + k * 5.2, id = `lane:${k}`; d.put(T.lane(), 40, v, 0, { of: id });
      d.of = id; d.place("tray", 33.8, v + 1.75, Math.PI); d.place("arch", 40.4, v + 2.46, N); d.place("collect", 46, v + 1.75, Math.PI);
      d.sign(`${k + 1}`, "", 33, 3.4, v + 1.8, 0.9, 0.7, { yaw: -N, style: "small", double: true }); d.draw(33, v + 1.8, 0, m => m.box(0, 3.75, 0, 0.04, 1.15, 0.04, INK));
      if (k) { d.draw(40, v - 0.95, 0, m => { m.box(0, 0, 0, 6, 1.5, 0.08, FROST); m.box(0, 1.5, 0, 6, 0.05, 0.1, T.STEEL); }); d.block(40, v - 0.95, 6, 0.1, 1.5); }
    }
    d.of = "seat"; for (const v of [0, 5, 16, 21]) d.put(I.bench(P, 2.2), 52, v, -N);
    d.put(T.bin3(), 28.2, -2, N); d.put(T.bin3(), 28.2, 21, N); d.sign("السوائل · الأجهزة · الأحزمة في الصواني", "Liquids, laptops and belts in the trays", 40, 3.6, v0 + 0.16, 8, 0.8, { icon: "sec" });
    bed(d, 9.6, 2, 6, N, LOW); bed(d, 9.6, 14, 6, N, LOW); ad(d, 3.6, 1, 0.4, 7); d.put(K.standing(2), -6, 4, 0); wait(d, -12.6, 2, N, 5, COAL, false);
    // the passports: two lines, seven booths, the gates that read a card by themselves
    snake(d, "passport:gcc", 77, 0.6, -1, 1, 7, 4, 1.4, "booth:a"); snake(d, "passport:all", 77, 10.8, -1, 1, 12.6, 4, 1.4, "booth:b");
    for (let k = 0; k < 7; k++) { const v = v0 + 3.6 + k * 4; d.put(T.booth(k < 2 ? T.GOLD : LEAD), 86, v, 0, { of: k < 2 ? "booth:a" : "booth:b" }); d.sign(`${k + 1}`, "", 84.7, 2.85, v + 2.9, 0.7, 0.55, { yaw: -N, style: "small", double: true }); }
    d.wall([86, v0 + 2.4], [86, v0], 2.5, PALE, { back: PALE }); for (let k = 0; k < 5; k++) d.put(T.egate(), 86, 27.4 + k * 1.35, N, { kinds: false }); d.of = "egate"; for (let k = 0; k < 4; k++) d.place("gate", 86.6, 28.1 + k * 1.35, N);
    d.sign("مواطنو مجلس التعاون", "GCC citizens", 78.5, 3.6, 4, 6, 0.85, { yaw: -N, icon: "pass", double: true }); d.sign("جميع الجوازات", "All passports", 78.5, 3.6, 17, 6, 0.85, { yaw: -N, icon: "pass", double: true });
    for (const s of [-1, 1]) d.sign("مراقبة الجوازات", "Passport control", um + s * 0.2, 3.9, 10, 7, 0.9, { yaw: s * N, icon: "pass" }); d.sign("السوق الحرة · البوابات", "Duty free · Gates", 112, 4.1, v0 + 0.2, 8, 0.8, { icon: "shop" });
    // (after them: seats, green, light)
    strokes(d, W4, 12, -N, 14, 1.0, 3.2, 71); for (const [u, v] of [[100, 26], [112, 26], [124, 26], [122, 10], [122, 15]] as const) wait(d, u, v, 0, 6); isle(d, 100, 6, FELT, "fig", 2.8, SKY); isle(d, 132, 24, SKY, "fig", 2.8, FELT); bed(d, 112, 19, 6, 0, LOW); ad(d, 96, 18, 0.5, 4, 2, 2.6); ad(d, 128, 4, 0.3, 1); d.put(T.bin3(), 105, 14); tub(d, 60, 30, 1, "fig", 2.8); tub(d, 60, -1, 1, "fig", 2.8); d.put(K.standing(2), 62, 22, N);
  });
}

// ---- duty free ---------------------------------------------------------------------------------------------------

const PATH = new Line(curve([[112, -4], [111, -11], [102, -17], [88, -13.6], [76, -16.6], [72, -25], [67.5, -32], [67.5, -38]]));
function duty(d: Draft, P: I.Palette): void {
  d.in("duty", 1, () => {
    const h = 4.4, u0 = E4.duty, u1 = W4, v0 = E4.gates, v1 = E4.sec, q = rng(177), clear = (u: number, v: number, m = 3.5): boolean => PATH.near([u, v]).d > m;
    d.flat(u0, v0, u1, v1, MARBLE); d.flat(u0, v0, u1, v1, mat("#3a3a3b", Layer.Plain, 0.05, 0, T.LIGHTS), { y: h, up: false });
    d.patch(44, 2, (s, t) => [...PATH.off(PATH.length * s, (t - 0.5) * 4.4), 0.012] as const, T.WHITE_STONE, true, { walk: false }); for (const o of [-2.2, 2.2]) { d.patch(44, 1, (s, t) => [...PATH.off(PATH.length * s, o + (t - 0.5) * 0.12), 0.016] as const, BAR, true, { walk: false }); d.patch(44, 1, (s, t) => [...PATH.off(PATH.length * (0.03 + s * 0.94), o * 0.8 + (t - 0.5) * 0.3), h - 0.05] as const, BAR, false, { walk: false }); }
    d.wall([u1, v0], [u1, v1], h, WALL); d.wall([u0, v1], [u0, v0], h, WALL); d.wall([u1, v1 - 0.15], [117.5, v1 - 0.15], h, WALL); d.wall([106.5, v1 - 0.15], [u0, v1 - 0.15], h, WALL); d.wall([117.5, v1 - 0.15], [106.5, v1 - 0.15], h - 3.6, WALL, { y: 3.6 });
    d.wall([u0, v0], [u1, v0], h, WALL, { gaps: [[9.5, 11, 3.6]] });
    // along the walls, amber behind the bottles; the floor's islands clear of the way through
    d.of = "duty"; for (let u = u0 + 3, k = 0; u < 105; u += 4.4, k++) d.put(k % 3 < 2 ? I.perfumeCase(P, 3.2) : I.wallShelf(Layer.Pharmacy, 3.4, 2.2, q, T.CHAR), u, v1 - 0.3, Math.PI);
    for (let u = 76; u < u1 - 2; u += 4.2) d.put(I.wallShelf(u < 100 ? Layer.Groceries : u < 122 ? Layer.Cans : Layer.Gadgets, 3.6, 2.1, q, T.CHAR), u, v0 + 0.15);
    for (let v = v0 + 4; v < v1 - 4; v += 4.2) { d.put(I.wallShelf(Layer.Pharmacy, 3.6, 2.1, q, T.CHAR), u0 + 0.15, v, N); d.put(I.wallShelf(Layer.Clothes, 3.6, 2.1, q, T.CHAR), u1 - 0.15, v, -N); }
    for (const [a, b] of [[[u1, v1 - 0.32], [117.5, v1 - 0.32]], [[106.5, v1 - 0.32], [u0, v1 - 0.32]], [[73, v0 + 0.3], [u1, v0 + 0.3]], [[u0 + 0.3, v1], [u0 + 0.3, v0]], [[u1 - 0.3, v0], [u1 - 0.3, v1]]] as [P2, P2][]) d.wall(a, b, 1.1, AMBER, { y: 2.55, solid: false });
    for (let i = 0; i < 20; i++) for (let j = 0; j < 7; j++) {
      const u = u0 + 5.4 + i * 4.2 + (j % 2) * 1.6, v = v0 + 4.8 + j * 3.9; if (u > u1 - 4 || v > v1 - 5 || !clear(u, v + 0.5) || (Math.hypot(u - 92, v + 26) < 5.4) || (u > 74 && u < 88 && v < -29) || Math.hypot(u - 126, v + 20) < 3.6 || Math.hypot(u - 64, v + 12) < 3.4) continue;
      const a = q(), l = u < 84 ? (a < 0.5 ? I.perfumeCase(P, 2.2) : I.displayTable(q, Layer.Pharmacy, 1.8)) : u < 114 ? (a < 0.5 ? I.gondola(Layer.Groceries, Layer.Cans, 2.6, q, 1.4) : I.displayTable(q, Layer.Produce, 2)) : a < 0.5 ? I.displayTable(q, Layer.Gadgets, 2) : I.gondola(Layer.Weave, Layer.Clothes, 2.6, q, 1.4); d.put(l, u, v, q() < 0.5 ? 0 : Math.PI);
    }
    d.put(K.tower(1), 126, -21, 0, { of: "duty" }); d.put(K.tower(2), 64, -13, 0, { of: "duty" });
    for (let j = 0; j < 4; j++) d.put(I.till(P, 2.2, T.WALNUT), 77 + j * 3, -33 + (j % 2) * 0.1, 0, { of: "dutytill" }); over(d, 81, -30.4, 0, "الصندوق", "Tills", "shop", 3.3, 3.4, 0.7);
    // (the bar in the middle of it, to try what's sold: a ring of amber)
    d.draw(92, -26, 0, m => { for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; m.at(Math.sin(a) * 2.3, 0, Math.cos(a) * 2.3, a, () => { m.box(0, 0, 0, 1.92, 1.05, 0.5, AMBER); m.box(0, 1.05, 0, 2.06, 0.06, 0.66, INK, { under: true }); m.box(0, 3.4, 0, 2.06, 0.5, 0.2, TIMBER, { under: true }); m.box(0, 3.36, 0, 1.9, 0.04, 0.1, BAR, { under: true }); }); } m.cyl(0, 0, 0, 0.6, 0.6, 2.6, 10, TIMBER); }); d.block(92, -26, 4.4, 4.4, 1.1); d.block(92, -26, 4.4, 4.4, 1.1, Math.PI / 4); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + 0.39; d.place("browse", 92 + Math.sin(a) * 3.4, -26 + Math.cos(a) * 3.4, a + Math.PI, "duty"); }
    for (const [ar, en, u, v] of [["عطور", "Fragrance", 66, -20], ["حلويات وتمور", "Sweets & dates", 100, -30], ["إلكترونيات", "Electronics", 126, -28]] as const) over(d, u, v, 0, ar, en, "shop", 3.3, 4.4, 0.7);
    d.sign("السوق الحرة", "Kuwait Duty Free", 112, 4.0, v1 - 0.4, 8, 0.7, { yaw: Math.PI, style: "name" }); d.sign("إلى البوابات", "To the gates", 67.5, 4.0, v0 + 0.2, 7, 0.7, { icon: "gate" });
    for (const [k, u] of [62, 80, 98].entries()) poster(d, u, v1 - 0.34, Math.PI, [1, 5, 8][k]!, 3.4, 1.1, 2.6); for (const [k, u] of [82, 104, 130].entries()) poster(d, u, v0 + 0.34, 0, [6, 7, 0][k]!, 3.4, 1.1, 2.6);
  });
}

// ---- the souq, the food, the rooms; the gates -------------------------------------------------------------------

function air(d: Draft, P: I.Palette): void {
  const { immi, gates: vg, duty: ud, west } = E4, h = 7.2, vs = -13.5, uw = -14, r = rng(44);
  d.in("air", 1, () => {
    // the floor and what's over it: the gates' folded roof up to the glass, a flat dark one over the souq
    d.flat(west, -73, W4, -50, FLOOR); d.flat(immi, -50, 88, vg, FLOOR); d.flat(uw, vg, ud, vs, FLOOR); d.flat(16, vs, ud, -9, FLOOR);
    folded(d, west, W4, -72.7, -50, v => 8.7 - (v + 72.7) / 22.7 * 0.4, 34, 4, 1.0); d.wall([W4, -72.7], [west, -72.7], 2, WALL, { y: 7.4, solid: false, back: WALL }); d.wall([immi, -50], [88, -50], 1.3, WALL, { y: h, solid: false, back: null }); d.wall([88, -50], [immi, -50], 1.3, WALL, { y: h, solid: false });
    d.flat(immi, -50, 88, vg, FLAT, { y: h, up: false }); d.flat(uw, vg, ud, -9, FLAT, { y: h, up: false });
    d.block((west + W4) / 2, -73, W4 - west, 0.2, 3.4, 0, "glass"); d.draw((west + W4) / 2, -72.6, 0, m => { const w = W4 - west, n = 12; for (let k = 0; k < n; k++) { m.box(-w / 2 + w * (k + 0.5) / n, 0, 0, w / n, 0.3, 0.3, INK); m.box(-w / 2 + w * (k + 0.5) / n, 1.05, 0, w / n, 0.05, 0.08, T.STEEL, { under: true }); } });
    d.wall([west, -50], [west, -73], 8.6, WALL); d.wall([W4, -73], [W4, -50], 8.6, WALL); d.wall([immi, vg], [immi, -50], h, WALL); d.wall([uw, vg], [immi, vg], h, WALL); d.wall([88, -50], [88, vg], h, WALL); d.wall([88, vg], [73, vg], h, WALL); d.wall([62, vg], [ud, vg], h, WALL); d.wall([73, vg], [62, vg], h - 3.6, WALL, { y: 3.6 }); d.wall([ud, vg], [ud, -9], h, WALL);
    panel(d, 80.5, vg, Math.PI, 9, 4); d.sign("السوق الحرة · الخروج ممنوع", "Duty free · No way back", 67.5, 4.4, vg - 0.2, 7, 0.8, { yaw: Math.PI, icon: "shop" });
    passage(d, "west", west, -62, N, "البوابات 45–52", "Gates 45–52", "gate"); passage(d, "north", W4, -55.6, -N, "البوابات 1–8 · الحافلات", "Bus gates 1–8", "gate", 6);
    // the souq's shops: along the back, and round the corner
    const S = (u: number, w: number, id: string, st: UnitStyle, fill: Fill): void => d.at(u, vs, Math.PI, () => unit(d, 0, w, 9.4, 4.6, id, st, fill)), F = (v: number, w: number, id: string, st: UnitStyle, fill: Fill): void => d.at(uw, v, N, () => unit(d, 0, w, 7.9, 4.6, id, st, fill));
    S(-8.8, 9.6, "shop:perfume", shop("دار الطيب", "Dar Al Teeb", INK, DARK_TILE, T.WALNUT, "#e2bd6e"), q => { for (const x of [-3.4, -1.7, 1.7, 3.4]) d.put(I.perfumeCase(P, 1.5), x, -9.2); d.put(I.till(P, 2, T.WALNUT), 0, -7); d.put(I.displayTable(q, Layer.Pharmacy), -2.4, -4.4); });
    S(1, 9.6, "shop:dates", shop("نخلة الدار", "Nakhlat Al Dar · Dates", T.WALNUT, DARK_TILE, T.OAK, "#f0dcae"), q => { d.put(I.counter(P, 5, { glass: Layer.Produce }), 0, -8.4); d.put(I.displayTable(q, Layer.Produce), -2.6, -4.4); });
    S(10.8, 9.6, "shop:gold", shop("لؤلؤة الديرة", "Deera Pearl · Jewellery", INK, CARPET, T.WALNUT, "#ecd9a0"), () => { for (const x of [-3.2, 3.2]) d.put(I.perfumeCase(P, 1.8), x, -9.2); d.put(I.counter(P, 4, { glass: Layer.Gadgets }), 0, -6.4); });
    F(-20, 12.6, "shop:fashion", shop("خيط وحرير", "Khait & Harir", PALE, DARK_TILE, PALE, "#8c3b2c"), q => { d.put(I.clothesWall(q, 5), -3, -7.8); d.put(I.clothesRail(q), -3.6, -4.4); d.put(I.clothesRail(q), 0, -4.4); d.put(I.mannequin(q), -5, -1.8); d.put(I.till(P), 3.6, -6.4); });
    F(-32, 11, "shop:toys", shop("ألعاب السندباد", "Sindbad Toys", mat("#e2b65a", Layer.Plain, 0.3), TILE, SKY, "#1c2f4a"), q => { for (const x of [-3, 1]) d.put(I.wallShelf(Layer.Books, 3.6, 2.2), x, -7.7); d.put(I.gondola(Layer.Groceries, Layer.Books, 3, q), -2, -4.4); d.put(I.till(P), 3.6, -5); });
    d.wall([16, vs], [uw, vs], h - 4.6, WALL, { y: 4.6 }); d.wall([16, vs], [15.6, vs], 4.6, WALL); d.wall([-13.6, vs], [uw, vs], 4.6, WALL); d.wall([uw, vs], [uw, vg], h - 4.6, WALL, { y: 4.6 }); for (const [a, b] of [[vs, -13.7], [-26.3, -26.5], [-37.5, vg]] as const) d.wall([uw, a], [uw, b], 4.6, WALL);
    foodcourt(d, P, r, h);
    // down the middle: barrows under lanterns, a coffee bar, a Kuwaiti welcome, seats
    for (const [k, u, v, y, c] of [["nuts", -6, -21, 0, T.RUST], ["scarves", 6, -21, 0.1, T.NAVY], ["pearls", -6, -31, Math.PI, SKY], ["scent", 6, -31, 3.0, T.RUST]] as const) { d.put(K.barrow(k, c), u, v - 0.75 * Math.cos(y), y, { of: `cart:${k}2` }); lamps(d, u, v, 0, 3, 1.3, h, 3.4, T.GOLD, 0.24); d.pool(u, v, 2.8, 0.6); }
    d.put(K.coffeeBar(T.WALNUT), -8, -48.4, Math.PI, { of: "shop:coffee" }); d.sign("مجلس القهوة", "Majlis Coffee House", -8, 2.77, -52.72, 5.2, 0.42, { yaw: Math.PI, style: "shop", col: "#e7c27a" }); for (const [k, u] of [-12.4, -9, -5.4, -2].entries()) d.put(I.cafeTable(P, 2 + k % 2, rng(k + 31)), u, -56 + (k % 2) * 0.4, 0.3 * k, { of: "shop:coffee" });
    d.put(K.coffeeBar(mat("#b23a5e", Layer.Plain, 0.3)), 112, -56.5, Math.PI, { of: "shop:snack" }); d.sign("رمانة", "Rummana Juices", 112, 2.77, -60.82, 5.2, 0.42, { yaw: Math.PI, style: "shop", col: "#ffffff" });
    d.put(T.welcome(), 50, -41, Math.PI, { of: "welcome2" }); d.draw(50, -40.5, Math.PI, m => { m.box(0, 0, 0, 4, 2.6, 0.14, T.SADU); m.box(0, 2.6, 0, 4.2, 0.7, 0.2, INK); }); d.block(50, -40.5, 4.2, 0.3, 3.3); d.sign("ضيافة كويتية", "Kuwaiti welcome", 50, 2.95, -40.64, 3.8, 0.55, { yaw: Math.PI, style: "name" });
    // rooms: a lounge, washrooms, a corner for children; past gate 43 the other shops, and a room to pray in
    const D = (u: number, w: number, id: string, st: UnitStyle, deep: number, hh: number, fill: Fill, open?: number): void => d.at(u, -50, Math.PI, () => unit(d, 0, w, deep, hh, id, st, fill, open));
    D(97.2, 18, "lounge", shop("صالة الأفق", "Horizon Lounge", MARBLE, CARPET, TIMBER, "#cfe6ff"), 11.8, 4.6, () => { d.put(I.reception(P, 3.2), 0, -4, 0, { of: "lounge" }); d.of = "loungeseat"; for (const [x, z, y] of [[-6.4, -4, 0], [-6.4, -8, Math.PI], [6.4, -4, 0], [6.4, -8, Math.PI], [0, -8.6, 0]] as const) { d.put(T.settee(BLUE), x, z, y); d.put(I.teaTable(P), x + 1.4, z + (y ? -0.7 : 0.2)); } d.put(I.counter(P, 5, { machine: true, glass: Layer.Produce }), 5, -11.3); lamps(d, 0, -7.6, 0, 3, 2.6, 4.6, 2.9, T.GOLD, 0.3); }, 6);
    const wc = (men: boolean): Fill => () => { d.wall([-3, -2.6], [3, -2.6], 2.8, TILE, { back: TILE }); d.of = men ? "wcm" : "wcw"; for (let k = 0; k < 4; k++) d.put(I.basin(P, 0.95), -2.9 + k * 1.2, -2.75, Math.PI); for (let k = 0; k < 5; k++) { const x = -4 + k * 2; d.put(I.toilet(), x, -11.6); d.draw(x - 1, -10.7, 0, m => m.box(0, 0.1, 0, 0.05, 2, 1.9, T.WHITE)); d.block(x - 1, -10.7, 0.08, 1.9, 2); d.draw(x + 0.02, -9.72, 0, m => m.box(-0.45, 0.1, 0, 0.9, 2, 0.04, LEAD)); d.block(x - 0.43, -9.72, 0.9, 0.08, 2); d.place("stall", x + 0.5, -9, Math.PI); } };
    D(112.2, 11.4, "wcm", shop("رجال", "Men", PALE, DARK_TILE, TILE, "#1c2f4a"), 11.8, 4.4, wc(true), 10); D(123.8, 11.4, "wcw", shop("نساء", "Women", PALE, DARK_TILE, TILE, "#8c3b2c"), 11.8, 4.4, wc(false), 10);
    D(136.2, 12.8, "shop:kids", shop("ركن الأطفال", "Play corner", mat("#e2b65a", Layer.Plain, 0.3), TILE, mat("#cfe3ee", Layer.Plain), "#1f5d95"), 10, 4.6, () => d.put(T.playground(), 0, -8.6, 0, { of: "play" }), 10);
    const pray = (men: boolean): Fill => () => { d.wall([-2.2, -1.9], [2.2, -1.9], 2.6, STAR, { back: STAR }); d.draw(0, 0, 0, m => m.quad([-4.5, 0.03, -3.0], [4.5, 0.03, -3.0], [4.5, 0.03, -7.7], [-4.5, 0.03, -7.7], PRAY, [0, 0, 9, 0, 9, 4.7, 0, 4.7])); d.put(I.mihrab(3, STAR), 0, -7.8, 0, { kinds: false }); d.put(I.shoeRack(P), -3.7, -2.4, Math.PI); d.of = men ? "praym" : "prayw"; for (let j = 0; j < 2; j++) for (let k = 0; k < 5; k++) d.place("prayer", -2.8 + k * 1.4, -5.9 + j * 1.9, Math.PI); };
    D(-28.2, 12, "shop:gatecafe", shop("رشفة", "Rashfa Coffee", T.WALNUT, DARK_TILE, TIMBER, "#e7c27a"), 7.9, 4.6, q => { d.put(I.counter(P, 5.5, { machine: true, glass: Layer.Produce }), -2.6, -7.4); for (const [x, z] of [[4, -6], [4, -2.8], [0.6, -3.2]] as const) d.put(I.cafeTable(P, 2, q), x, z); });
    D(-40.4, 12, "shop:market", shop("زوّادة", "Zuwwada To Go", LEAD, TILE, T.WHITE), 7.9, 4.6, q => { d.put(I.coolers(5, q), -2.8, -7.7); d.put(I.breadRack(q), 1.4, -7.7); d.put(I.till(P), 4, -5.4); d.put(I.gondola(Layer.Groceries, Layer.Cans, 3, q), -2, -4.2); });
    D(-52, 11, "shop:sadu", shop("بيت النسيج", "Weavers' House · Sadu", T.SADU, DARK_TILE, T.OAK, "#f3e3c0"), 7.9, 4.6, q => { d.put(I.wallShelf(Layer.Sadu, 4, 2.2), -2.8, -7.7); d.put(I.wallShelf(Layer.Weave, 4, 2.2), 2, -7.7); d.put(I.displayTable(q, Layer.Sadu, 2.2), -2, -3.8); d.put(I.till(P), 3.4, -5); });
    D(-63.6, 12, "shop:tech", shop("نبض", "Nabdh Electronics", T.WHITE, TILE, T.CHAR, "#5db4f5"), 7.9, 4.6, q => { for (const x of [-3.8, 0, 3.8]) d.put(I.wallShelf(Layer.Gadgets, 3.6, 2.2), x, -7.7); d.put(I.displayTable(q, Layer.Gadgets, 2.4), -2, -4); d.put(I.till(P), 3.6, -4.8); });
    D(-75, 10, "praym", shop("مصلى الرجال", "Prayer room · Men", STAR, DARK_TILE, STAR, "#1f5d95"), 7.9, 4.4, pray(true), 8); D(-85.4, 10, "prayw", shop("مصلى النساء", "Prayer room · Women", STAR, DARK_TILE, STAR, "#1f5d95"), 7.9, 4.4, pray(false), 8);
    // (the wall between and over them)
    const span = (a: number, b: number): void => { if (b - a > 0.05) d.wall([b, -50], [a, -50], 4.4, WALL); }; for (const [a, b] of [[west, -90.4], [-80.4, -80], [-70, -69.6], [-57.6, -57.5], [-46.5, -46.4], [-34.4, -34.2], [-22.2, immi], [88, 88.2], [106.2, 106.5], [117.9, 118.1], [129.5, 129.8], [142.6, W4]] as const) span(a, b);
    for (const [a, b] of [[west, immi], [88, W4]] as const) d.wall([b, -50.04], [a, -50.04], 4.2, WALL, { y: 4.4, solid: false });
    slab(d, 60, -46.6, N, [["البوابات 41 · 42", "Gates 41 · 42", "gate"], ["البوابات 43–52", "Gates 43–52", "gate"], ["المطاعم", "Food", "food"]], "dep"); slab(d, -18.6, -56, 0, [["البوابة 44", "Gate 44", "gate"], ["البوابات 45–52", "Gates 45–52", "gate"], ["المصلى", "Prayer", "info"]], "dep");
    over(d, 67.5, -45, 0, "البوابات 41–44", "Gates 41–44", "gate", 4.6, 7, 1.7); over(d, 24, -42, 0, "المطاعم · السوق", "Food · Souq", "food", 4.4, 6, 1.9);
    for (const [u, v] of [[-10, -42], [18, -44.6], [36, -45], [30, -33.6], [44, -33.6], [76, -46]] as const) wait(d, u, v, 0, 6, u % 4 ? COAL : FELT); isle(d, 0, -26, T.RUST, "fig", 3, T.SAND); isle(d, 76, -41.6, SKY, "fig", 2.8, FELT); for (const [u, v] of [[14, -30], [54, -34.4], [-18, -41]] as const) tub(d, u, v, 0.95, "fig", 2.9); ad(d, 10, -38.4, 0.2, 7, 2, 2.6); ad(d, 38, -38.8, 0, 3, 2, 2.6); d.put(T.charger(), 28, -46); d.put(T.bin3(), 14, -46); d.put(T.bin3(), 84, -48.6); d.put(K.machine(true, LEAD), 86.6, -47, -N, { of: "atm" });
  });
}
function foodcourt(d: Draft, P: I.Palette, r: () => number, h: number): void {
  const u0 = 16, u1 = 58, v = -9;
  d.flat(u0, v, u1, -4, TILE); d.flat(u0, v, u1, -4, FLAT, { y: 4, up: false }); d.wall([u1, -4], [u0, -4], 4, TILE); d.wall([u0, -4], [u0, -13.5], h, WALL); d.wall([u1, v], [u1, -4], 4, TILE); d.wall([u1, v], [u0, v], h - 4, TIMBER, { y: 4, solid: false, back: null });
  const kitchens: [string, string, string, Layer][] = [["تنور الديرة", "Tannour Al Deera", "#d9765a", Layer.Produce], ["مجبوس", "Machboos House", "#e2b65a", Layer.Produce], ["بحر وشبك", "Bahar & Shabak", "#5fa8b0", Layer.Cans], ["برجر المطار", "Runway Burger", "#c8322b", Layer.Drinks], ["نودلز الشرق", "Eastern Noodle", "#8fbf9a", Layer.Produce], ["حلا", "Hala Sweets", "#e59ab0", Layer.Groceries]];
  for (const [k, [ar, en, c, l]] of kitchens.entries()) d.at(u1 - 3.5 - k * 7, v, Math.PI, () => { d.put(I.counter(P, 5.8, { glass: l, stone: mat(c, Layer.Plain, 0.4) }), 0, -2.6, 0, { of: `food:${k}` }); d.sign(ar, en, 0, 4.7, 0.16, 5.6, 0.9, { style: "shop", col: c }); d.draw(-1.4, -4.86, 0, m => { I.picture(m, PIC.menu, 0, 2.2, 0.02, 2.4, 1.3, 0.55); I.picture(m, PIC.menu, 2.8, 2.2, 0.02, 2.4, 1.3, 0.55); m.box(1.4, 0, 0.35, 4.6, 0.9, 0.6, T.STEEL); }); if (k) d.wall([3.5, 0], [3.5, -5], 4, TIMBER, { back: TIMBER }); });
  d.of = "food"; for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) { const u = 19 + i * 4.4 + (j % 2) * 0.5, z = -14.8 - j * 4.4; if ((i + j * 2) % 4 === 1) { d.put(K.longtable(3.2, [COAL, SKY, FELT][(i + j) % 3]!), u, z, 0); lamps(d, u, z + 0.9, 0, 2, 1.6, h, 2.7, T.GOLD, 0.24); } else { d.put(I.cafeTable(P, 2 + Math.floor(r() * 3), r), u + (r() - 0.5) * 0.4, z + r() * 0.4, (r() - 0.5) * 0.4); if ((i + j) % 2) lamps(d, u, z + 1, 0, 1, 1, h, 2.8, T.BRONZE, 0.24); } }
  for (const z of [-16, -18.2, -24, -26.2]) d.put(K.booth(SKY), u1 - 0.15, z, -N); for (const z of [-21, -29]) d.put(K.trayback(), u1 - 0.35, z, -N);
}

function gates(d: Draft): void {
  d.in("air", 1, () => {
    d.flat(E4.west + 1, -68, W4 - 1, -54.6, CARPET, { y: 0.012, walk: false, step: 8 });
    for (const [k, g] of GATES4.entries()) d.at(g.u, -73, Math.PI, () => {
      const s = g.s;
      d.draw(0, 0, 0, m => { for (const e of [-1, 1]) m.box(e * 2.2, 0, -2.4, 0.12, 3, 4.6, FROST); m.box(0, 3, -2.4, 4.8, 0.3, 4.9, INK, { under: true }); m.box(0, 0, -0.3, 4.4, 3, 0.1, T.CHAR); m.box(0, 2.98, -4.86, 4.8, 0.36, 0.06, AMBER); for (const e of [-1, 1]) m.box(e * 1.5, 0, -4.7, 1.3, 3, 0.1, FROST); m.box(0, 2.94, -3, 2, 0.04, 0.2, BAR, { under: true }); });
      for (const e of [-1, 1]) { d.block(e * 2.2, -2.4, 0.16, 4.6, 3); d.block(e * 1.5, -4.7, 1.3, 0.14, 3); }
      d.sign(`${g.n}`, "", 0, 4.1, -4.9, 1.7, 1.4, { yaw: Math.PI, style: "name", double: true }); d.portal(`gate:${g.n}`, 0, -1.2, 0, -6);
      d.put(T.gateDesk(AMBER), -5.6 * s, -4.4, Math.PI, { of: `gate:${g.n}` }); d.screen("gate", -5.6 * s, 2.7, -4.2, 3.2, 1.5, { yaw: Math.PI, n: g.n }); d.draw(-5.6 * s, -4.1, 0, m => { for (const e of [-1, 1]) m.box(e * 1.4, 0, 0, 0.08, 3.5, 0.08, INK); m.box(0, 1.92, 0.04, 3.3, 1.6, 0.08, INK); });
      for (const x of [-0.85, 0.85]) d.put(T.egate(), x, -8.2, 0, { kinds: false });
      d.queues.push({ id: `gate:${g.n}`, hall: "air", level: 1, line: new Line(([[0, -8.8], [0, -11], [1.6, -12.6], [11.6, -12.6], [11.6, -14], [2, -14]] as const).map(([x, z]) => d.p(x, z))), desks: `gate:${g.n}` }); d.avoid(6.6, -13.3, 11, 2.4);
      d.of = `wait:${g.n}`; for (const j of [-5, -4, -3, -2, 2, 3, 4, 5]) { const x = j * 6.4 + (j > 0 ? 1 : -0.6), u = g.u - x; if (u < E4.west + 9 || u > W4 - 3 || (u > 106 && u < 118) || (u < -1 && u > -15)) continue; d.at(x, -13, N, () => { d.put(T.seats(5, j % 2 ? COAL : FELT), 4.4, -0.75); if (Math.abs(j) !== 3) d.put(T.seats(5, j % 2 ? COAL : FELT), 0.8, -0.75); }); }
      d.at(8 * (k % 2 ? 1 : -1) * (g.n === 41 ? -1 : 1) + (g.n === 41 ? 6 : 0), -21, 0, () => { d.sign(`البوابة ${g.n}`, `Gate ${g.n}`, 0, 4.3, 0, 5, 1.0, { double: true, icon: "gate" }); d.draw(0, 0, 0, m => { m.box(0, 3.74, 0, 5.2, 1.12, 0.04, INK, { under: true }); for (const e of [-1, 1]) m.box(e * 2.5, 0, 0, 0.1, 4.86, 0.1, INK); }); for (const e of [-1, 1]) d.block(e * 2.5, 0, 0.14, 0.14, 4); });
      d.of = "";
    });
    // by the glass: loungers and a long bar to work at; columns leaning; walks down the middle
    for (const u of [-60, -46, 24, 38, 52, 104]) { if (u % 4) d.put(K.workbar(4.6), u, -71.6, 0); else d.put(K.loungers(4, u % 8 ? COAL : SKY), u, -71, Math.PI, { of: "seat" }); }
    // (between two gates: seats turned to the planes, green among them)
    for (const [k, u] of [25, 34, 43, 52, 61, 98, 108, -20, -29, -38, -47].entries()) if (k % 4 === 2) bed(d, u, -67.4, 5, 0, LOW); else wait(d, u, -67.4, Math.PI, 7, k % 2 ? COAL : SKY);
    for (const u of [-68, -38, -18, 30, 60, 102, 126]) vee(d, u, -54.8, 7.6, 2.6);
    for (const [a, b] of [[14, 24], [24, 34], [34, 44]] as const) { d.mover([a, -51.2], [b, -51.2], U, U, 1.2, 1); d.mover([a, -53.2], [b, -53.2], U, U, 1.2, -1); }
    for (const [u, k] of [[66, 2], [-26, 4], [-52, 8]] as const) ad(d, u, -55, N, k, 2, 2.6); for (const u of [92, 48, 8, -70]) d.put(T.charger(), u, -53.4); for (const u of [97, 56, -34]) d.put(T.bin3(), u, -52.6);
  });
}

// ---- the way in from the planes; the passports; the bags --------------------------------------------------------

function corridor(d: Draft): void {
  const { west } = E4, h = 4.4;
  d.in("corr", 1, () => {
    d.flat(-W4, -73, west, -60, FLOOR); d.flat(-W4, -73, west, -60, FLAT, { y: h, up: false }); d.flat(-137, -60, -125, -50, FLOOR); d.flat(-137, -60, -125, -50, FLAT, { y: h, up: false });
    d.block((west - W4) / 2, -73, W4 + west, 0.2, 3.4, 0, "glass"); d.wall([west, -72.8], [-W4, -72.8], 1.8, PALE, { y: h, solid: false, back: PALE }); d.draw((west - W4) / 2, -72.6, 0, m => { m.box(0, 0, 0, W4 + west, 0.3, 0.3, INK); m.box(0, 1.05, 0, W4 + west, 0.05, 0.08, T.STEEL, { under: true }); });
    d.wall([west, -60], [-125, -60], h, PALE); d.wall([-137, -60], [-W4, -60], h, PALE); // (they face the planes)
    d.wall([-W4, -60], [-W4, -73], h, PALE); d.wall([west, -73], [west, -60], h, PALE); d.wall([-125, -60], [-125, -50], h, PALE); d.wall([-137, -50], [-137, -60], h, PALE);
    passage(d, "planes", west, -66.6, -N, "القادمون · الجوازات", "Arrivals · Passport control", "arr", 6); strokes(d, -110, -60, Math.PI, 24, 0.7, 3.2, 53);
    over(d, -113, -66.5, N, "القادمون · استلام الحقائب", "Arrivals · Baggage reclaim", "arr", 3.4, 7, 0.6); over(d, -131, -58, Math.PI, "مراقبة الجوازات", "Passport control", "pass", 3.4, 6, 0.6);
    for (let k = 0; k < 3; k++) d.mover([-101 - k * 8, -69.6], [-109 - k * 8, -69.6], U, U, 1.2, 1);
    d.of = "seat"; wait(d, -116, -61, Math.PI, 6, COAL, false); wait(d, -141.8, -66, N, 5, COAL, false); tub(d, -139.8, -62, 0.9, "fig", 2.7); d.put(T.bin3(), -123.5, -60.4, Math.PI);
  });
}

function passportsIn(d: Draft): void {
  const { immi, bag, west, deep, shops } = E4, h = 4.8;
  d.in("immi", 1, () => {
    d.flat(-W4, deep, west, bag, FLOOR); d.flat(west, shops, immi, bag, FLOOR); folded(d, -W4, west, deep, bag, () => h, 14, 8, 0.45); folded(d, west, immi, shops, bag, () => h, 18, 6, 0.45);
    d.wall([-W4, deep], [-137, deep], h, WALL); d.wall([-125, deep], [west, deep], h, WALL); d.wall([-137, deep], [-125, deep], h - 3.4, WALL, { y: 3.4 }); d.wall([west, deep], [west, shops], h, WALL, { back: null }); d.wall([west, shops], [immi, shops], h, WALL); d.wall([immi, shops], [immi, bag], h, WALL); d.wall([-W4, bag], [-W4, deep], h, WALL); d.wall([west, bag], [-W4, bag], h, WALL);
    for (const u of [-117, -103]) panel(d, u, deep, 0, 6); for (const u of [-80, -62, -44]) panel(d, u, shops, 0, 8); strokes(d, immi, -30, -N, 14, 0.8, 3.4, 61); strokes(d, -W4, -30, N, 24, 0.8, 3.4, 67);
    // three lines, eight booths
    snake(d, "in:gcc", -107, -45.4, -1, 1, 6, 4, 1.4, "in:a"); snake(d, "in:res", -107, -36.8, -1, 1, 9.6, 4, 1.4, "in:b"); snake(d, "in:visit", -107, -24.6, -1, 1, 9, 4, 1.4, "in:c");
    for (let k = 0; k < 8; k++) { const v = -46.6 + k * 4, of = k < 2 ? "in:a" : k < 5 ? "in:b" : "in:c"; d.put(T.booth(k < 2 ? T.GOLD : k < 5 ? LEAD : AMBER), -97, v, 0, { of }); d.sign(`${k + 1}`, "", -98.4, 2.85, v + 2.9, 0.7, 0.55, { yaw: -N, style: "small", double: true }); }
    d.wall([-97, -47.8], [-97, deep], 2.5, PALE, { back: PALE }); d.wall([-97, bag], [-97, -14.8], 2.5, PALE, { back: PALE });
    for (const [ar, en, v] of [["مواطنو مجلس التعاون", "GCC citizens", -42.4], ["المقيمون", "Residents", -32], ["الزوار", "Visitors", -20]] as const) d.sign(ar, en, -104.6, 3.6, v, 6, 0.9, { yaw: -N, icon: "pass", double: true });
    for (let k = 0; k < 4; k++) d.put(teller(), -138.6 + k * 4.2, bag - 0.6, Math.PI, { of: "visa" }); d.sign("تأشيرة عند الوصول", "Visa on arrival", -132.3, 3.4, bag - 0.3, 9, 0.9, { yaw: Math.PI, icon: "pass" });
    d.of = "seat"; for (const v of [-24, -28]) wait(d, -130, v, 0, 7); wait(d, -119.4, -20, N, 5); d.put(K.standing(2), -138, -36, N); d.put(K.standing(2), -138, -40, N); tub(d, -120, -45.6, 0.95, "fig", 2.7); d.put(T.bin3(), -141.6, -44, N);
    // past them: a broad floor out to the rail over the bags
    core(d, -86, -41.8, -66, -34.4, 4.6, [["دورات المياه", "Washrooms", "info", 2, 5], ["غرفة الأم والطفل", "Baby care", "info", 2, 13]], [], [[2, 9, 1], [1, 3.6, 6]]);
    for (const [u, v] of [[-76, -20], [-64, -20], [-44, -33], [-44, -37], [-52, -20]] as const) wait(d, u, v, 0, 6, u % 4 ? COAL : FELT); isle(d, -30, -34, SKY, "fig", 2.7, FELT); bed(d, -70, -29, 6, 0, LOW); bed(d, -54, -29.6, 6, 0, LOW); ad(d, -58, -36, 0.3, 8); d.put(T.charger(), -84, -20); d.put(T.bin3(), -38, -22);
    over(d, -66, -25, -N, "استلام الحقائب", "Baggage reclaim", "bag", 3.5, 6, 0.8);
    for (const [u, w, r] of [[-34, 1, 1], [-31.8, 1, 1], [-27.5, 4.2, 0]] as const) d.mover([u, bag], [u, bag + 12.9], U, G, w, r);
    for (const [a, b] of [[west, -34.9], [-30.9, -29.7], [-25.3, immi]] as const) { d.draw((a + b) / 2, bag - 0.1, 0, m => T.railing(m, b - a)); d.block((a + b) / 2, bag - 0.1, b - a, 0.16, 1.1, 0, "low"); }
    d.put(T.liftFront(PALE), immi - 0.15, -17, -N); d.place("lift", immi - 1.3, -17, N, "lift:2");
  });
}

/** the carousels, as folk.ts has their bags go round */
export const BELTS4 = [1, 2, 3].map(n => ({ n, u: SITES.t4.folk.belts.u + SITES.t4.folk.belts.du * (n - 1), v: SITES.t4.folk.belts.v, L: 26, W: 6.4 }));
function baggage(d: Draft, P: I.Palette): void {
  const { immi, bag, back, west } = E4, h = 10.6, up = U - G;
  d.in("bag", 0, () => {
    d.flat(-W4, bag, immi, back, FLOOR); folded(d, -W4, immi, bag, back, () => h, 18, 6, 1.1);
    d.wall([-W4, bag], [immi, bag], up - 0.75, TIMBER); d.draw((immi - W4) / 2, bag + 0.1, 0, m => { m.box(0, up - 0.75, 0, W4 + immi, 0.75, 0.3, PALE, { under: true }); m.box(0, up - 0.7, 0.16, W4 + immi, 0.06, 0.02, BAR); }); d.wall([-W4, bag], [west, bag], h - up, WALL, { y: up, solid: false }); d.wall([west, bag], [immi, bag], h - up - 4.8, WALL, { y: up + 4.8, solid: false });
    d.wall([-W4, back], [-W4, bag], h, WALL); d.wall([immi, bag], [immi, back], h, WALL); d.wall([immi, back], [-74.8, back], h, WALL); d.wall([-89.2, back], [-W4, back], h, WALL); d.wall([-74.8, back], [-89.2, back], h - 3.6, WALL, { y: 3.6 });
    strokes(d, -W4, 10, N, 38, 4.4, 5, 83); strokes(d, -48, back, Math.PI, 44, 4.6, 4.8, 97); for (const u of [-132, -116, -100]) panel(d, u, back, Math.PI, 7, 4.6);
    for (const b of BELTS4) {
      d.of = `belt:${b.n}`; d.at(b.u, b.v, N, () => {
        d.put(T.carousel(b.L, b.W), 0, -b.W / 2); d.draw(0, 0, 0, m => { m.box(0, 0.95, 0, 2.7, 2.7, 0.7, INK); m.box(0, 3.65, 0, 2.7, 0.9, 0.7, AMBER); }); d.block(0, 0, 2.7, 0.7, 4.5);
        for (const s of [0, Math.PI]) { d.screen("belt", 0, 2.75, s ? -0.36 : 0.36, 2.4, 1.5, { yaw: s, n: b.n }); d.sign(`${b.n}`, "", 0, 4.1, s ? -0.37 : 0.37, 1, 0.8, { yaw: s, style: "name", col: "#1a1206" }); }
        for (let k = 0; k < 12; k++) for (const s of [-1, 1]) d.place("belt", -b.L / 2 + 2.4 + k * (b.L - 4.8) / 11, s * (b.W / 2 + 0.75), s > 0 ? Math.PI : 0);
      });
      // (a broad dark field about each, lit along its edge)
      for (const s of [-1, 1]) { d.flat(b.u + s * 5.7 - 0.08, b.v - 15, b.u + s * 5.7 + 0.08, b.v + 15, BAR, { y: 0.012, walk: false }); vee(d, b.u, b.v + s * 17.2 + (s < 0 ? 2.4 : 0), h - 0.7, 3); }
    }
    d.of = "seat"; for (const u of [-82, -110]) for (const v of [-4, 9]) wait(d, u, v, N, 6); for (const [u, v] of [[-47, 5], [-47, 6], [-140, 2], [-140, 3], [-140, 16], [-140, 17]] as const) d.put(T.trolleys(10), u, v);
    // washrooms and a prayer room in a block of their own, open air over it; what's gone astray, under the balcony
    core(d, -42, 13, -28, 25, 4.2, [["دورات المياه", "Washrooms", "info", 1, 4], ["مصلى", "Prayer room", "info", 1, 9.4], ["الإسعافات الأولية", "First aid", "info", 0, 7]], [], [[2, 4, 6], [2, 10, 2], [3, 5, 4]]); d.flat(-42, 13, -28, 25, WALL, { y: 4.2, walk: false });
    for (let k = 0; k < 3; k++) d.put(I.reception(P, 3), -60 + k * 4.4, bag + 0.2, 0, { of: "lost" }); d.sign("خدمات الحقائب", "Baggage services", -55.6, 3.4, bag + 0.25, 8, 0.8, { icon: "bag" }); for (const [k, u] of [-78, -92, -106, -122, -136].entries()) poster(d, u, bag + 0.14, 0, k + 1, k % 2 ? 1.9 : 3.2, 2.6, 0.9);
    isle(d, -49, 19, SKY, "fig", 2.8, FELT); bed(d, -110, 23.6, 6, 0, LOW); bed(d, -126, 26, 6, 0, LOW); bed(d, -96, 28, 5, N, LOW); wait(d, -118, 30, 0, 6); wait(d, -134, 29, 0, 6); wait(d, -52, 28, 0, 6); ad(d, -65, 26, 0.3, 1, 2, 2.6); ad(d, -104, 28.4, 0, 3, 2, 2.6); d.put(T.charger(), -70, 28); d.put(T.bin3(), -60, 27.6); tub(d, -26, 29.4, 0.95, "fig", 2.8); d.put(K.wet(), -99.6, 20);
    over(d, -38.6, 8, 0, "الأحزمة 1 2 3", "Belts 1 2 3", "bag", 4, 5, 5.6); over(d, -82, 18.6, Math.PI, "الجمارك · الخروج", "Customs · Way out", "exit", 4.1, 6.4, 5.4);
    // customs: two ways out, nothing to declare on the right
    d.flat(-89.2, 24.5, -74.8, back, FLAT, { y: 3.6, up: false }); d.flat(-89.2, 24.4, -74.8, back, WALL, { y: 3.75, walk: false }); d.wall([-74.8, 24.5], [-89.2, 24.5], 0.8, INK, { y: 3.2, solid: false }); d.wall([-82, 32], [-82, 24.5], 2.6, PALE, { back: PALE }); d.wall([-89.2, back], [-89.2, 24.5], 3.7, PALE, { back: WALL }); d.wall([-74.8, 24.5], [-74.8, back], 3.7, PALE, { back: WALL });
    d.sign("لا شيء للإفصاح", "Nothing to declare", -78.4, 3.6, 24.3, 6, 0.74, { yaw: Math.PI, col: "#1d7a4c", icon: "customs" }); d.sign("بضائع للإفصاح", "Goods to declare", -85.6, 3.6, 24.3, 6, 0.74, { yaw: Math.PI, col: "#a8231f", icon: "customs" });
    d.of = "customs"; d.at(-88.6, 29, N, () => d.put(I.workbench(P, 3), 0, 0, 0, { kinds: false })); d.place("desk", -87.4, 29, N); d.place("desk", -76, 28, -N);
    d.put(T.liftFront(PALE), immi - 0.15, -5, -N); d.place("lift", immi - 1.3, -5, N, "lift:3");
  });
}
