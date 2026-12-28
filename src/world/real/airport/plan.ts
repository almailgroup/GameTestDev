/**
 * Terminal 2's inside, laid out: the check-in hall and the arrivals hall behind the town's glass, on the ground
 * floor under the high shell; up the moving stairs to security and the passport desks, through the duty free
 * to the souq, the food court and the gates along the north-east front (gates 29 to 32, whose planes stand
 * outside); and for whoever lands, along the west glass to the passport desks, down to the baggage hall, through
 * customs, and out to who's waiting. The same every time: the worker draws from it, the page walks by it.
 *
 * The names on the shops are made up. Pure (no three.js).
 */
import { Layer, PIC } from "../blocks/textures";
import { AIRFIELD } from "../airfield/data";
import { T2_DOORS } from "../siteAirport";
import * as I from "../interiors/items";
import { mat, Pat, pic, type Mat } from "../interiors/mesher";
import { Draft, type Hall } from "./draft";
import { F0, G, glassOf, Line, roofOver, shellAt, toLocal, U, under, type P2 } from "./frame";
import * as T from "./things";

const rng = (seed: number) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** the glass of the town's front (from the east round to the west), of the gates' front (from the north to the south), of the west */
export const FRONT = glassOf(1), GATES = glassOf(0), WEST = glassOf(2);
/** the panes of the town's glass with doors in them (siteAirport.ts leaves them open), and how wide and high a doorway is */
export const DOORS = T2_DOORS.panes, DOOR_W = T2_DOORS.w, DOOR_H = T2_DOORS.h;
/** the halls' edges: the check-in hall's, the wall behind, the middle between leaving and arriving */
export const L = { u0: -150, u1: 116, back: 98, mid: -14 } as const;
/** the gates' front as it's furnished: from one place along its glass to another, and how deep */
export const PIER = { a0: 402, a1: 706, deep: 45 } as const;
/** the gates with a bridge to a plane: their stands, where along the glass their door is */
export const GATE_AT: { n: number; stand: string; a: number }[] = ["229", "230", "231", "232"].map(name => {
  const s = AIRFIELD.stands.find(q => q.name === name)!, y = s.turn * Math.PI / 180, f = [Math.sin(y), Math.cos(y)] as const, l = [f[1], -f[0]] as const;
  return { n: +name - 200, stand: name, a: GATES.line.near(toLocal(s.x + l[0] * 17 + f[0] * 14, s.z + l[1] * 17 + f[1] * 14)).a };
});
const CEIL = mat("#e8e1d2", Layer.Plain, 0.05, 0, T.LIGHTS), COFFER = mat("#ded5c3", Layer.Plain, 0.05, 0, T.COFFER), ROOF = mat("#efe7d8", Layer.Plain, 0.05, 0, T.COFFER), STAR = mat("#e6ddcc", Layer.Plain, 0.2, 0, Pat.Star), CARPET = mat("#38606a", Layer.Weave, 0, 0, Pat.CarpetTile), CARPET2 = mat("#6b5a4a", Layer.Weave, 0, 0, Pat.CarpetTile);
const HIGH = mat("#cfc4b0", Layer.Stucco, 0.05), FROST = mat("#cfdcdc", Layer.Plain, 0.6, 0.12), DARK_TILE = mat("#5a4a3c", Layer.FloorTile, 0.6), PALE_TILE = mat("#dfe4e2", Layer.WallTile, 0.6), PRAY = pic(Layer.PrayerCarpet), OUD = mat("#3b2519", Layer.Wood, 0.4);

/** where people wait: a line that runs to and fro, from (x, z): `n` runs of `len` along z (`dz` ±1), `pitch` apart along x (`dx` ±1); its head first */
function snake(d: Draft, id: string, x: number, z: number, dx: number, dz: number, len: number, n: number, pitch: number, desks: string, ropes = true): void {
  const pts: P2[] = [];
  for (let k = 0; k < n; k++) { const a: P2 = d.p(x + dx * k * pitch, z), b: P2 = d.p(x + dx * k * pitch, z + dz * len); if (k % 2) pts.push(b, a); else pts.push(a, b); }
  d.queues.push({ id, hall: d.hall, level: d.level, line: new Line(pts), desks });
  d.avoid(x + dx * (n - 1) * pitch / 2, z + dz * len / 2, n * pitch + 0.4, len + 1.6);
  if (!ropes) return;
  // (between two runs a rope, open at the end where the line turns)
  for (let k = 0; k <= n; k++) {
    const X = x + dx * (k - 0.5) * pitch, open = k === 0 || k === n ? 0 : 1.5, from = z - dz * 0.5 + (k % 2 === 0 && open ? dz * open : 0), to = z + dz * (len + 0.5) - (k % 2 === 1 ? dz * open : 0), m = Math.max(1, Math.round(Math.abs(to - from) / 2.6));
    const a = Math.min(from, to), l = Math.abs(to - from);
    d.draw(X, a, 0, q => T.posts(q, Array.from({ length: m + 1 }, (_, j) => [0, l * j / m] as const)));
    d.block(X, a + l / 2, 0.08, l, 0.95, 0, "low");
  }
}

interface UnitStyle { ar: string; en: string; front: Mat; floor: Mat; wall: Mat; name?: string }
/** a shop or a room behind a hall's wall: its front along x at z = 0, itself behind (z to −deep); `fill` furnishes it (its frame's +z is out of the front) */
function unit(d: Draft, x: number, w: number, deep: number, h: number, id: string, st: UnitStyle, fill: (r: () => number) => void, open = w * 0.62): void {
  d.at(x, 0, 0, () => {
    d.flat(-w / 2, -deep, w / 2, 0, st.floor, { step: 3 }); d.flat(-w / 2, -deep, w / 2, 0, CEIL, { y: h, up: false, step: 3 });
    d.wall([-w / 2, -deep], [w / 2, -deep], h, st.wall); d.wall([-w / 2, 0], [-w / 2, -deep], h, st.wall); d.wall([w / 2, -deep], [w / 2, 0], h, st.wall);
    d.draw(0, 0, 0, m => T.shopfront(m, w, h, open, st.front));
    for (const s of [-1, 1]) d.block(s * (open / 2 + (w - open) / 4), 0, (w - open) / 2, 0.3, h);
    d.sign(st.ar, st.en, 0, h - 0.42, 0.17, Math.min(w - 1, 6.2), 0.62, { style: "shop", ...(st.name ? { col: st.name } : {}) });
    const was = d.of; d.of = id;
    fill(rng(w * 91 + x * 17 + deep));
    d.of = was;
  });
}
const pal = (seed: number): I.Palette => I.palette(rng(seed));

export function plan(): Draft {
  const d = new Draft(), P = pal(5), r = rng(29);
  land(d, P, r); security(d, P, r); duty(d, P); souq(d, P, r); gates(d, P, r); corridor(d, r); passportsIn(d, r); baggage(d, P, r);
  return d;
}

// ---- the town's side ------------------------------------------------------------------------------------------

/** the shell's underside over a hall, by the front it's behind: between two places along it (and a little past them, behind the end walls), and from the glass to just past the wall `past` says is behind it */
function lining(d: Draft, sector: 0 | 1, t0: number, t1: number, past: (u: number, v: number) => boolean, nt: number, ns: number): void {
  const y0 = d.y, s0 = 0.09, more = (t1 - t0) * 0.045, a0 = Math.min(1, Math.max(0, t0 - more)), a1 = Math.min(1, Math.max(0, t1 + more)), end: number[] = [];
  for (let k = 0; k <= nt; k++) { const t = a0 + (a1 - a0) * k / nt; let lo = s0, hi = 1; for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, p = under(sector, t, m); if (past(p[0], p[2])) hi = m; else lo = m; } end.push(Math.min(1, hi + 0.004)); }
  const s1 = (a: number): number => { const x = a * nt, k = Math.min(nt - 1, Math.floor(x)); return end[k]! + (end[k + 1]! - end[k]!) * (x - k); };
  d.patch(nt, ns, (a, b) => { const p = under(sector, a0 + (a1 - a0) * a, s0 + (s1(a) - s0) * b); return [p[0], p[2], F0 + p[1] - y0] as const; }, ROOF, false, { walk: false, uv: (a, b) => [a * nt * 6.75, b * ns * 7] });
}
/** a wall that goes up to the shell, in lengths short enough to follow it */
function high(d: Draft, sector: 0 | 1, a: P2, b: P2, m: Mat, o: { y?: number; solid?: boolean } = {}): void {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)), at = (k: number): P2 => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], hs = Array.from({ length: n + 1 }, (_, k) => roofOver(sector, ...at(k)) + F0 - d.y - (o.y ?? 0));
  // (each a finger's breadth on behind the next: heads of two heights leave no light between them)
  for (let k = 0; k < n; k++) d.wall(at(k), at(k + 1 === n ? n : k + 1.004), Math.max(hs[k]!, hs[k + 1]!) + 0.25, m, o);
}

function land(d: Draft, P: I.Palette, r: () => number): void {
  const f = FRONT.line, aE = f.near([L.u1, 181]).a, aW = f.near([L.u0, 165]).a, n = 66;
  d.in("land", 0, () => {
    // the floor from the glass back to the wall; two darker ways through it, from the doors to the stairs and from customs to the doors
    d.patch(n, 17, (s, t) => { const p = f.p(aE + (aW - aE) * s), u = L.u1 + (L.u0 - L.u1) * s, k = t, q = f.off(aE + (aW - aE) * s, -0.05); return [q[0] * (1 - k) + u * k, p[1] + (L.back - p[1]) * t] as const; }, T.STONE, true);
    lining(d, 1, shellAt(1, L.u1, 160).t, shellAt(1, L.u0, 160).t, (_u, v) => v < 89.6, 40, 12);
    // (the shell stops short of the wall at the far corner: a level soffit from its edge to it)
    const e0 = shellAt(1, L.u1 + 3, 98).t, e1 = shellAt(1, 72, 90).t; d.patch(14, 2, (s, t) => { const p = under(1, e0 + (e1 - e0) * s, 0.998); return [p[0], Math.min(p[2], 89.5) * t + p[2] * (1 - t), F0 + p[1] - 0.02 - d.y] as const; }, HIGH, false, { walk: false });
    // before the doors: paving down to the road, 1 in 20
    d.patch(n, 3, (s, t) => { const q = f.off(aE + (aW - aE) * s, -0.04 - 13 * t); return [q[0], q[1], -0.01 - 0.42 * Math.min(1, t * 1.05) - (t === 1 ? 0.5 : 0)] as const; }, mat("#b9ae9c", Layer.Paving, 0.1), true);
    for (const k of DOORS) {
      const a = (f.at[k]! + f.at[k + 1]!) / 2, p = f.p(a), t = f.dir(a), yaw = Math.atan2(t[1], -t[0]);
      d.sliders.push({ u: p[0], v: p[1], y: G, yaw, w: DOOR_W, h: DOOR_H, hall: "land" });
      const i = (DOORS as readonly number[]).indexOf(k), dep = i < 3;
      d.at(p[0], p[1], yaw, () => {
        // (the porch: posts, a timber hood, its number inside and out)
        for (const s of [-1, 1]) { d.draw(s * (DOOR_W / 2 + 0.25), 0, 0, m => m.box(0, 0, 0, 0.5, DOOR_H + 0.5, 3.4, T.CREAM)); d.block(s * (DOOR_W / 2 + 0.25), 0, 0.5, 3.4, DOOR_H + 0.5); }
        d.draw(0, 0, 0, m => { m.box(0, DOOR_H, 0, DOOR_W + 1, 0.55, 3.6, T.CREAM, { under: true }); m.box(0, DOOR_H - 0.02, 0, DOOR_W, 0.03, 0.4, T.GLOW, { under: true }); });
        d.sign(dep ? `باب ${i + 1} · المغادرون` : `باب ${i + 1} · القادمون`, dep ? `Door ${i + 1} · Departures` : `Door ${i + 1} · Arrivals`, 0, DOOR_H + 0.28, 1.82, 6, 0.5, { icon: dep ? "dep" : "arr" });
        d.sign("الخروج · سيارات الأجرة · المواقف", "Way out · Taxis · Parking", 0, DOOR_H + 0.28, -1.82, 6, 0.5, { yaw: Math.PI, icon: "exit" });
        d.portal(`kerb:${i + 1}`, dep ? 8 : -8, 11.5, 2, 6);
      });
    }
    // the ends of the hall, and the wall behind; over the upper floor it goes on up to the shell, in timber
    const side = (u: number, face: 1 | -1): void => { const v = u > 0 ? 180.5 : 165; if (face > 0) high(d, 1, [u, v], [u, L.back - 8], HIGH); else high(d, 1, [u, L.back - 8], [u, v], HIGH); for (let k = 0; k < 4; k++) { const a = L.back + (v - L.back) * k / 4, b = L.back + (v - L.back) * (k + 1) / 4; d.draw(u + face * 0.16, (a + b) / 2, face > 0 ? Math.PI / 2 : -Math.PI / 2, m => m.box(0, 0, 0, b - a, 5.2, 0.06, T.SLATS, { skip: "b" })); } };
    side(L.u0, 1); side(L.u1, -1);
    // (and what hangs on them: long weavings from up under the shell, each its own length and colours)
    hung(d, L.u1, -1, [[108, 3.2, 9.5], [115, 5, 13], [122, 2.4, 8], [138, 3.6, 12], [160, 2.6, 8.5], [166.5, 4.4, 12]]); hung(d, L.u0, 1, [[101, 4.6, 11.5], [109, 2.6, 8], [116, 3.4, 10], [141, 2.8, 9], [148, 5, 12.5]]);
    // what carries the shell: slender columns that open like palms where they meet it
    for (const [u, v] of [[-122, 154], [-80, 154], [-38, 154], [10, 158], [62, 156], [94, 156], [-70, 107], [-38, 107], [24, 106], [55, 106], [85, 106]] as const) {
      const h = roofOver(1, u, v) + F0 - G + 0.3;
      d.draw(u, v, 0, m => { m.cyl(0, 0, 0, 0.78, 0.74, 0.25, 16, T.BRONZE); m.cyl(0, 0.25, 0, 0.52, 0.42, h * 0.62, 16, HIGH); m.cyl(0, 0.25 + h * 0.62, 0, 0.42, 0.95, h * 0.24, 16, HIGH); m.cyl(0, 0.25 + h * 0.86, 0, 0.95, 2.6, h * 0.14 - 0.25, 16, HIGH); });
      d.block(u, v, 1.1, 1.1, 5);
    }
    d.portal("carpark", L.u1 - 3, 150, L.u1 - 7, 150);
    screened(d, L.u1, 150, -1, "المواقف · المترو", "Car park", "park");
    d.portal("metro", L.u0 + 3, 128, L.u0 + 7, 128);
    screened(d, L.u0, 128, 1, "المواقف · الحافلات", "Car park · Buses", "park");

    // ---- the shops along the back, on the ground floor
    const z = L.back, h = 4.6, B = (x: number, w: number, id: string, st: UnitStyle, fill: (q: () => number) => void): void => d.at(0, z, 0, () => unit(d, x, w, 7, h, id, st, fill));
    const pharm = { ar: "صيدلية السهيل", en: "Suhail Pharmacy", front: T.WHITE, floor: PALE_TILE, wall: T.WHITE, name: "#1f8f5a" };
    B(26, 12, "shop:pharmacy", pharm, q => { d.put(I.wallShelf(Layer.Pharmacy, 5, 2.3), -2.8, -6.8); d.put(I.wallShelf(Layer.Pharmacy, 5, 2.3), 2.8, -6.8); d.put(I.counter(P, 4), -2, -5.4); d.put(I.gondola(Layer.Pharmacy, Layer.Pharmacy, 3, q), 3.2, -3.6); });
    B(40, 13, "shop:exchange", { ar: "صرافة البحر", en: "Al Bahar Exchange", front: T.TEAL, floor: DARK_TILE, wall: T.OAK }, () => { for (const x of [-3.6, 0, 3.6]) d.put(teller(), x, -5.6); });
    B(56, 15, "shop:cafe", { ar: "فنجان الصباح", en: "Morning Finjan", front: T.WALNUT, floor: DARK_TILE, wall: T.SLATS, name: "#e7c27a" }, q => { d.put(I.counter(P, 6, { machine: true, glass: Layer.Produce }), -2.6, -6.4); for (const [x, zz] of [[4.6, -2.6], [4.6, -5.2], [1.6, -2.4]] as const) d.put(I.cafeTable(P, 2, q), x, zz - 0.4); });
    B(72, 13, "shop:tickets", { ar: "مكاتب التذاكر", en: "Tickets", front: T.CREAM, floor: DARK_TILE, wall: T.CREAM }, () => { for (const x of [-3.8, 0, 3.8]) d.put(I.reception(P, 2.8), x, -6.2, 0); });
    B(87, 12, "shop:mobile", { ar: "موجة", en: "Moja Mobile", front: T.WHITE, floor: PALE_TILE, wall: T.WHITE, name: "#e0563f" }, q => { d.put(I.wallShelf(Layer.Gadgets, 4.6, 2.2), -2.8, -6.8); d.put(I.till(P), 3, -5.8); d.put(I.displayTable(q, Layer.Gadgets), -2, -3.4); });
    B(102, 14, "shop:books", { ar: "ورق وحبر", en: "Waraq Books", front: T.WALNUT, floor: DARK_TILE, wall: T.OAK, name: "#f0dcae" }, q => { d.put(I.bookcase(P, 3, 2.2), -4.6, -6.8); d.put(I.bookcase(P, 3, 2.2), -1, -6.8); d.put(I.till(P), 4, -5.8); d.put(I.gondola(Layer.Books, Layer.Books, 3, q), -2.4, -4); });
    B(-28, 14, "shop:gifts", { ar: "هدايا الديرة", en: "Al Deera Gifts", front: T.RUST, floor: DARK_TILE, wall: T.OAK, name: "#f3e3c0" }, q => { d.put(I.wallShelf(Layer.Weave, 4, 2.2), -4, -6.8); d.put(I.till(P), 4, -5.8); d.put(I.displayTable(q, Layer.Sadu), -2.4, -3.4); d.put(I.perfumeCase(P), 0.6, -6.6); });
    B(-44, 14, "shop:flowers", { ar: "ورد وعود", en: "Ward & Oud", front: T.WHITE, floor: PALE_TILE, wall: T.TEAL, name: "#b23a5e" }, q => { for (const x of [-5, -3, -1]) d.put(I.plant(q, 1.3), x, -3); d.put(I.till(P), 3.5, -5.8); for (const x of [-4.6, -3, -1.4]) d.put(I.perfumeCase(P), x, -6.6); });
    B(-60, 14, "shop:arrcafe", { ar: "قهوة الوصول", en: "Wusool Coffee", front: T.WALNUT, floor: DARK_TILE, wall: T.SLATS, name: "#e7c27a" }, q => { d.put(I.counter(P, 5.5, { machine: true, glass: Layer.Produce }), -2.6, -6.4); for (const [x, zz] of [[4.4, -2.6], [4.4, -5.2], [1.6, -2.4]] as const) d.put(I.cafeTable(P, 2, q), x, zz - 0.4); });
    B(-76, 14, "shop:sim", { ar: "شرائح واتصالات", en: "SIM cards", front: T.TEAL, floor: PALE_TILE, wall: T.WHITE }, () => { d.put(I.reception(P, 3.2), -3, -6.2); d.put(I.wallShelf(Layer.Gadgets, 4, 2.2), 3.2, -6.8); });
    B(-128, 16, "shop:carhire", { ar: "تأجير السيارات", en: "Car hire", front: T.CREAM, floor: DARK_TILE, wall: T.CREAM }, () => { for (const [k, x] of [-5, 0, 5].entries()) { d.put(I.reception(P, 3), x, -6.2); d.sign(["درب الصحراء", "بوم", "رحّال"][k]!, ["Sahra Drive", "Boom Cars", "Rahhal"][k]!, x, 2.9, -6.82, 3, 0.55, { style: "shop", col: ["#d98b2b", "#2f7f86", "#a8231f"][k]! }); } });
    // the wall between and over them
    const gap = (a: number, b: number): void => { d.wall([a, z], [b, z], U - 0.75 - G, T.SLATS); };
    gap(18, 20); gap(32, 33.5); gap(46.5, 48.5); gap(63.5, 65.5); gap(78.5, 81); gap(93, 95); gap(109, L.u1);
    gap(L.u0, -136); gap(-120, -114); gap(-90, -83); gap(-69, -67); gap(-53, -51); gap(-37, -35); gap(-21, -10);
    for (const [a, b] of [[18, L.u1], [L.u0, -114], [-90, -10]] as const) d.wall([a, z - 0.04], [b, z - 0.04], U - G - h - 0.02, T.CREAM, { y: h, solid: false });
    // (the floor over them: its edge, a woven band along it)
    d.draw((L.u0 + L.u1) / 2, z + 0.12, 0, m => { for (let u = L.u0; u < L.u1; u += 13.3) { const x = u + 6.65 - (L.u0 + L.u1) / 2; m.box(x, U - G - 0.75, 0, 13.3, 0.75, 0.3, T.CREAM, { under: true }); m.box(x, U - G - 0.56, 0.155, 13.3, 0.36, 0.012, T.SADU); } });
    // customs' way out, between the arrivals hall and the baggage hall
    d.wall([-114, z], [-90, z], U - 0.75 - G, T.SLATS, { gaps: [[12, 14, 3.4]] });
    d.sign("القادمون", "Arrivals", -102, 4.2, z + 0.2, 9, 1.0, { icon: "arr" });

    // ---- checking in: three islands, each two rows of desks back to back with the long belt between
    const rows: [number, string, Mat][] = [[40, "A", T.TEAL], [70, "B", T.RUST], [100, "C", T.NAVY]];
    let no = 1, row = 0;
    for (const [u, letter, c] of rows) {
      const z0 = 112, k = 10;
      d.draw(u, z0 + 13, 0, m => { m.box(0, 0, 0, 1.3, 0.42, 26, T.STEEL, { skip: "t" }); m.quad([-0.5, 0.43, 13], [0.5, 0.43, 13], [0.5, 0.43, -13], [-0.5, 0.43, -13], mat("#2a2c30", Layer.Plain, 0.2, 0, T.BELT), [0, 0, 1, 0, 1, 26, 0, 26]); for (const s of [-1, 1]) m.box(s * 0.62, 0.42, 0, 0.1, 0.3, 26, T.STEEL); m.box(0, 0, -14, 2.2, 3.1, 2, T.CREAM); m.box(0, 0.4, -12.99, 1.1, 0.9, 0.02, T.BLACK); });
      d.block(u, z0 + 13, 1.4, 26, 0.75, 0, "low"); d.block(u, z0 - 1, 2.2, 2, 3.1);
      for (const s of [-1, 1] as const) {
        const id = `checkin:${++row}`;
        for (let q = 0; q < k; q++) {
          d.put(T.checkin(c), u + s * 0.75, z0 + 1.3 + q * 2.6, s * Math.PI / 2, { of: id });
          d.screen("gate", u + s * 1.6, 3.0, z0 + 1.3 + q * 2.6, 1.7, 0.62, { yaw: s * Math.PI / 2, n: 100 + row, double: true });
          d.sign(`${no}`, "", u + s * 1.6, 3.55, z0 + 1.3 + q * 2.6, 0.5, 0.42, { yaw: s * Math.PI / 2, style: "small", double: true }); no++;
        }
        // (a frame that carries the signs over the desks)
        d.draw(u + s * 1.6, z0 + 13, 0, m => { m.box(0, 3.78, 0, 0.1, 0.1, 26, T.CHAR, { under: true }); for (const zz of [-13, -4.3, 4.3, 13]) m.box(-s * 0.95, 0, zz, 0.12, 3.86, 0.12, T.CHAR); });
        snake(d, id, u + s * 6.2, z0 + 3, s, 1, 15, 3, 1.35, id);
      }
      d.draw(u, z0 + 27, 0, m => { m.box(0, 0, 0, 3.4, 4.6, 0.5, T.CHAR); m.box(0, 0.1, 0.26, 3.4, 0.04, 0.02, T.GLOW); }); d.block(u, z0 + 27, 3.4, 0.5, 4.6);
      d.sign(`تسجيل السفر ${letter}`, `Check-in ${letter}`, u, 3.9, z0 + 27.27, 3.1, 0.9, { icon: "bag" }); d.screen("dep", u, 2.3, z0 + 27.27, 3.1, 1.75);
      for (const x of [-0.9, 0.9]) d.put(T.bin3(), u + x * 4, z0 + 26.6);
    }
    for (const u of [54, 86]) for (let k = 0; k < 4; k++) for (const s of [0, 1]) d.put(T.kiosk(T.TEAL), u + (k - 1.5) * 1.15, 149 + (s ? 0.05 : -0.05), s ? 0 : Math.PI, { of: "kiosk" });
    for (const u of [54, 86]) d.sign("سجّل بنفسك", "Self check-in", u, 2.75, 149, 3.6, 0.7, { double: true, icon: "kiosk" }), d.draw(u, 149, 0, m => { for (const s of [-1, 1]) m.box(s * 2.5, 0, 0, 0.08, 3.1, 0.08, T.CHAR); });
    d.put(T.wrapper(), 112, 118, -Math.PI / 2, { of: "wrap" }); d.sign("تغليف الحقائب", "Bag wrapping", 115.6, 3, 118, 3.4, 0.7, { yaw: -Math.PI / 2, icon: "bag" });
    // the information desk, and the board of what's leaving over the way to the stairs
    d.put(T.roundDesk(T.SLATS), 18, 131, 0, { of: "info" }); d.sign("الاستعلامات", "Information", 18, 3.1, 133.5, 3.6, 0.8, { double: true, icon: "info" }); d.draw(18, 133.5, 0, m => { for (const s of [-1, 1]) m.box(s * 1.55, 0, 0, 0.1, 3.5, 0.1, T.CHAR); });
    totem(d, 34, 156, "dep"); totem(d, 77, 156, "dep"); totem(d, 104, 153, "dep"); totem(d, -66, 150, "arr"); totem(d, -106, 150, "arr");
    // the middle: a dhow under sail between leaving and arriving, pearls over it; the welcome beside it
    d.draw(-30, 137, 0.42, m => { m.box(0, 0, 0, 17, 0.4, 5.4, mat("#bfae90", Layer.Marble, 0.7)); m.box(0, 0.4, 0, 15.6, 0.03, 4.4, mat("#7fb6bd", Layer.Plain, 0.95)); m.box(0, 0.4, 0, 6, 0.55, 0.8, T.WALNUT); T.boat(m, 14, 3.4, 2, T.WALNUT, true); }, 0); d.block(-30, 137, 17, 5.4, 3, 0.42);
    d.draw(-30, 137, 0, m => T.pearls(m, 34, 9, rng(4)), 25);
    d.sign("بوم كويتي", "A Kuwaiti boom, as the pearl divers sailed", -30, 0.95, 140.9, 2.6, 0.4, { yaw: 0.42, style: "small" });
    d.put(T.welcome(), -56, 122, 0.3, { of: "welcome" }); d.at(-56, 125.5, 0.3, () => { d.draw(0, 0, 0, m => I.rugAt(m, 0, 1.4, 5.4, 3.4, 0, Layer.Rug, false, T.GOLD)); d.put(I.jalsa(P, 3.6, true), -4.4, 1.4, Math.PI / 2, { of: "seat" }); d.put(I.jalsa(P, 3.6, true), 4.4, 1.4, -Math.PI / 2, { of: "seat" }); });
    d.sign("حياكم الله", "Welcome to Kuwait", -56, 2.9, 121.6, 4.4, 0.95, { yaw: 0.3, style: "name" }); d.draw(-56, 121.5, 0.3, m => { m.box(0, 0, 0, 4.6, 2.4, 0.14, T.SADU); m.box(0, 2.4, 0, 4.8, 1.0, 0.16, T.WALNUT); }); d.block(-56, 121.5, 4.8, 0.2, 3.4, 0.3);
    // arriving: a rail in front of customs' doors, people behind it; seats; the board
    for (const [x, zz, w, yaw] of [[-116, 106.5, 13, Math.PI / 2], [-88, 106.5, 13, Math.PI / 2]] as const) { d.draw(x, zz, yaw, m => T.railing(m, w)); d.block(x, zz, w, 0.14, 1.1, yaw, "low"); }
    d.of = "greet"; for (let k = 0; k < 11; k++) for (const s of [-1, 1] as const) d.place("greet", s < 0 ? -117.1 : -86.9, 100.9 + k * 1.15, s < 0 ? Math.PI / 2 : -Math.PI / 2);
    d.of = "seat";
    for (const [u, v] of [[-128, 118], [-128, 124], [-76, 118], [-76, 124]] as const) d.put(T.seats(7, T.TEAL_SOFT), u, v - 0.75);
    d.screen("arr", -66.5, 7.6 - 1.6, z + 0.35, 6.4, 3.0);
    for (const [u, v, w] of [[-100, 142, 6], [-134, 146, 5], [-62, 146, 5], [0, 152, 6], [34, 121, 0], [27, 146, 4], [112, 140, 0]] as const) if (w) d.put(T.planter(r, w), u, v);
    d.put(T.seats(8, T.TEAL_SOFT), 34, 160 - 0.75); d.put(T.seats(8, T.RUST), 76, 162 - 0.75); d.put(T.seats(6, T.SAND), 2, 157 - 0.75);
    d.put(T.charger(), 42, 158.5); d.put(T.trolleys(9), 47, 161.5, 0.1); d.put(T.trolleys(8), -52, 157, 0); d.put(T.trolleys(8), -96, 158, 0); d.put(T.trolleys(7), 108, 166, 0.2);
    // the taxi desk; washrooms and prayer rooms of the town's side
    d.put(T.gateDesk(T.GOLD), -146.5, 146, Math.PI / 2, { of: "taxi" }); d.sign("مكتب سيارات الأجرة", "Taxis", -149.6, 3, 146, 4, 0.8, { yaw: Math.PI / 2, icon: "taxi" });
    way(d, 44, 153.5, 0, "تسجيل السفر", "Check-in A  B  C", "bag"); way(d, 3, 122, 0, "البوابات · الأمن · الجوازات", "Gates · Security · Passports", "up"); way(d, -24, 116, 0, "المغادرون ← → القادمون", "Departures ← → Arrivals", "info"); way(d, -100, 131, 0, "سيارات الأجرة · المواقف", "Taxis · Parking", "taxi");
    // ---- up: two moving stairs and one down, a stair between, a lift each side
    const s0 = z + 12.9, top = z + 0.0;
    d.mover([-7, s0], [-7, top], G, U, 1.0, 1); d.mover([-4.8, s0], [-4.8, top], G, U, 1.0, 1); d.mover([8.4, s0], [8.4, top], G, U, 1.0, -1); d.mover([1.8, s0], [1.8, top], G, U, 5, 0);
    d.block((L.mid + 16) / 2 + 0.6, z - 0.15, 26, 0.2, U - 0.8 - G); d.wall([-10, z - 0.05], [18, z - 0.05], U - G - 0.75, T.SLATS, { solid: false });
    d.put(T.liftFront(T.CREAM), 14.5, z, 0); d.place("lift", 14.5, z + 1.1, Math.PI, "lift:0");
  });
  // the upper floor's edge over the hall: the way from the stairs to security
  d.in("land", 1, () => {
    const z = L.back;
    d.flat(-14, 90, L.u1, z, T.STONE); d.flat(-14, 90, L.u1, z, CEIL, { y: -1.35, up: false, step: 8 });
    const rail = (a: number, b: number): void => { d.draw((a + b) / 2, z - 0.1, 0, m => T.railing(m, b - a)); d.block((a + b) / 2, z - 0.1, b - a, 0.14, 1.1, 0, "low"); };
    rail(-14, -7.9); rail(-3.9, -1.0); rail(4.6, 7.5); rail(9.3, L.u1);
    // the great wall: timber, with the pearl divers' fleet on it, and the way to security under
    for (let u = -14; u < L.u1 - 1; u += 13) { const b = Math.min(L.u1, u + 13), g = u === -14 ? [[6.5, 8, 3.2]] as [number, number, number][] : []; d.wall([u, 90], [b, 90], 5.2, T.SLATS, { gaps: g }); } high(d, 1, [-14, 90], [L.u1, 90], HIGH, { y: 5.2 });
    d.wall([-14, z], [-14, 90], 5.2, T.SLATS); high(d, 1, [-14, z], [-14, 90], HIGH, { y: 5.2 });
    d.sign("الأمن والجوازات · جميع البوابات", "Security & passports · All gates", -7.5, 3.75, 90.2, 9, 0.95, { icon: "sec" });
    for (let k = 0; k < 4; k++) d.put(T.egate(), -10.5 + k * 2, 90.6, 0, { kinds: false });
    d.screen("dep", 42, 4.4, 90.3, 13, 6);
    d.put(T.seats(6, T.SAND, false), 70, 90.6); d.put(T.seats(6, T.TEAL_SOFT, false), 80, 90.6); d.put(T.liftFront(T.CREAM), 14.5, 90.15, 0); d.place("lift", 14.5, 91.2, Math.PI, "lift:1");
    fleet(d, 86, 90.2, 13);
  });
  // over the arrivals' side the wall goes straight up from the shops: a sea of dhows on it
  d.in("land", 1, () => { high(d, 1, [L.u0, L.back], [-14, L.back], HIGH); fleet(d, -84, L.back + 0.15, 20); });
}
/** long weavings down an end wall (`face`: which way it looks): at each [v, width, length] a band of Sadu between dyed ones */
function hung(d: Draft, u: number, face: 1 | -1, l: readonly (readonly [number, number, number])[]): void {
  const DYED = [T.RUST, T.TEAL_SOFT, T.SAND, T.NAVY];
  for (const [k, [v, w, h]] of l.entries()) d.draw(u + face * 0.24, v, face > 0 ? Math.PI / 2 : -Math.PI / 2, m => {
    // (their heads follow the shell, a good way under it)
    const top = Math.min(20, roofOver(1, u + face * 3, v) + F0 - G - 2.2), y = Math.max(6.2, top - h), c = DYED[(k + (face > 0 ? 2 : 0)) % 4]!, a = w * 0.24;
    const strip = (x0: number, x1: number, q: Mat): void => { m.quad([x0, y, 0.05], [x1, y, 0.05], [x1, top, 0.05], [x0, top, 0.05], q, [0, 0, 0, x1 - x0, top - y, x1 - x0, top - y, 0]); };
    strip(-w / 2, -a, c); strip(-a, a, T.SADU); strip(a, w / 2, c);
    m.box(0, top, 0.05, w + 0.5, 0.12, 0.12, T.BRONZE, { under: true }); m.box(0, y - 0.1, 0.05, w, 0.1, 0.05, T.BRONZE, { under: true });
  });
}
/** a mural in timber and bronze: the sea in bands, dhows under sail, a sun */
function fleet(d: Draft, u: number, v: number, w: number): void {
  d.draw(u, v, 0, m => {
    const q = rng(u * 7 + w); m.quad([-w, 5.4, 0.03], [w, 5.4, 0.03], [w, 15.5, 0.03], [-w, 15.5, 0.03], mat("#24596a", Layer.Plain, 0.35, 0, T.SEA));
    for (const [x, y, s] of [[-w * 0.55, 8.2, 0.8], [-w * 0.12, 7.2, 1.15], [w * 0.36, 8.6, 0.7], [w * 0.72, 7.6, 0.95]] as const) m.at(x, y, 0.35, 0, () => T.boat(m, 5.6 * s, 0.7, 0.8 * s, T.WALNUT, true));
    m.cyl(w * 0.1, 12.6, 0.08, 0.01, 0.01, 0.01, 6, T.GOLD); for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI, R = 1.9; m.bar([w * 0.14 + Math.cos(a) * R * 0.7, 11.2 + Math.sin(a) * R * 0.7, 0.1], [w * 0.14 + Math.cos(a) * R, 11.2 + Math.sin(a) * R, 0.1], 0.06 + q() * 0.02, T.GOLD); }
    m.box(0, 5.2, 0.06, w * 2, 0.2, 0.12, T.BRONZE, { under: true }); m.box(0, 15.5, 0.06, w * 2, 0.2, 0.12, T.BRONZE, { under: true });
  });
}
/**
 * A long plain wall (from `a` to `b`, the hall on the side that a wall drawn that way faces) made Kuwait's: a woven band all
 * along under its ceiling, and at each of `at` (m along it) something hung: a Sadu weaving on its bar, a carved door as the old
 * houses had, or mother of pearl on dark wood. No two next to each other alike.
 */
function dressed(d: Draft, a: P2, b: P2, at: readonly number[], first = 0): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L, yaw = Math.atan2(-dv, du), n = Math.max(1, Math.round(L / 13)), P = (s: number): P2 => [a[0] + du * s - dv * 0.13, a[1] + dv * s + du * 0.13];
  for (let k = 0; k < n; k++) { const l = L / n, c = P((k + 0.5) * l); d.draw(c[0], c[1], yaw, m => { m.box(0, 4.44, 0.02, l, 0.34, 0.03, T.SADU, { under: true }); for (const y of [4.4, 4.78]) m.box(0, y, 0.025, l, 0.04, 0.05, T.BRONZE, { under: true }); }); }
  const DYED = [T.RUST, T.TEAL_SOFT, T.SAND, T.NAVY], pearl = mat("#ece6de", Layer.Plain, 0.9);
  for (const [k, s] of at.entries()) {
    const c = P(s), kind = (k + first) % 4, q = rng(Math.round(c[0] * 13 + c[1] * 7));
    d.draw(c[0], c[1], yaw, m => {
      if (kind === 1) {
        // a door of an old house, its boss studs and its arch
        m.box(0, 0.75, 0.05, 2.3, 3.1, 0.1, T.WALNUT, { under: true }); for (const x of [-0.5, 0.5]) { m.box(x, 0.95, 0.115, 0.92, 2.45, 0.05, T.TIMBER, { under: true }); for (let j = 0; j < 4; j++) { m.box(x, 1.1 + j * 0.6, 0.145, 0.74, 0.42, 0.02, T.WALNUT, { under: true }); for (const o of [-0.26, 0, 0.26]) m.cyl(x + o, 1.55 + j * 0.6, 0.15, 0.028, 0.02, 0.03, 6, T.GOLD); } }
        m.box(0, 0.95, 0.15, 0.1, 2.45, 0.05, T.GOLD, { under: true }); for (let j = 0; j <= 10; j++) { const t = j / 10 * Math.PI; m.box(Math.cos(t) * 0.9, 3.45 + Math.sin(t) * 0.28, 0.12, 0.16, 0.05, 0.04, T.GOLD, { under: true }); }
      } else if (kind === 3) {
        // mother of pearl in rings on dark wood
        m.box(0, 1.0, 0.04, 2.6, 2.6, 0.08, T.CHAR, { under: true }); for (let j = 0; j < 4; j++) for (let i = 0, c_ = 6 + j * 7; i < c_; i++) { const t = i / c_ * TAU_ + j * 0.3, R = 0.2 + j * 0.3, w = 0.07 + q() * 0.07; m.box(Math.cos(t) * R, 2.3 + Math.sin(t) * R - w / 2, 0.09, w, w, 0.02, j % 2 ? pearl : T.GOLD, { under: true }); }
      } else {
        // a weaving on its bar, its fringe under it
        const w = 1.5 + q() * 0.9, h = 2.5 + q() * 0.5, y = 4.05 - h, c_ = kind ? DYED[Math.floor(q() * 4)]! : T.SADU; m.quad([-w / 2, y, 0.05], [w / 2, y, 0.05], [w / 2, y + h, 0.05], [-w / 2, y + h, 0.05], c_, [0, 0, 0, w, h, w, h, 0]);
        m.box(0, y + h, 0.05, w + 0.3, 0.06, 0.06, T.WALNUT, { under: true }); m.box(0, y - 0.12, 0.05, w, 0.12, 0.012, T.CREAM, { under: true });
      }
    });
  }
}
const TAU_ = Math.PI * 2;
/** a short passage behind a screen at a hall's side wall, that people come out of and go into */
function screened(d: Draft, u: number, v: number, s: 1 | -1, ar: string, en: string, icon: string): void {
  d.draw(u + s * 4.4, v, 0, m => { m.box(0, 0, 0, 0.24, 3.4, 7, T.TEAL); m.box(0, 3.4, 0, 0.3, 0.12, 7.1, T.BRONZE); }); d.block(u + s * 4.4, v, 0.3, 7, 3.4);
  d.sign(ar, en, u + s * 4.55, 2.7, v, 5.2, 0.8, { yaw: s * Math.PI / 2, icon });
  d.draw(u + s * 0.2, v, 0, m => { m.box(0, 0, 0, 0.1, 2.5, 3, T.CHAR); });
}
/** a post with a board on each side */
function totem(d: Draft, u: number, v: number, board: "dep" | "arr"): void {
  d.draw(u, v, 0, m => { m.box(0, 0, 0, 2.7, 0.12, 0.7, T.CHAR); m.box(0, 0.12, 0, 2.6, 3.0, 0.34, T.CHAR); m.box(0, 3.12, 0, 2.64, 0.05, 0.38, T.BRONZE); }); d.block(u, v, 2.7, 0.7, 3.1); d.screen(board, u, 1.95, v + 0.18, 2.4, 1.9); d.screen(board, u, 1.95, v - 0.18, 2.4, 1.9, { yaw: Math.PI });
}
/** a sign hanging over the way, read from both sides */
function way(d: Draft, u: number, v: number, yaw: number, ar: string, en: string, icon: string, y = 3.9, w = 6.4): void { d.sign(ar, en, u, y, v, w, 0.9, { yaw, icon, double: true }); d.draw(u, v, yaw, m => { for (const s of [-1, 1]) m.box(s * (w / 2 - 0.4), y + 0.45, 0, 0.03, 1.4, 0.03, T.CHAR); }); }
/** a teller behind glass */
const teller = (): I.Item => ({ w: 3.4, d: 1.5, h: 2.4, solid: [{ x: 0, z: 1.2, w: 3.4, d: 0.6, h: 2.3 }], spots: [{ kind: "desk", x: 0, z: 0.5, yaw: 0 }, { kind: "counter", x: 0, z: 2.1, yaw: Math.PI }], draw: m => { m.box(0, 0, 1.2, 3.4, 1.05, 0.5, T.OAK); m.box(0, 1.05, 1.2, 3.45, 0.05, 0.6, T.STEEL, { under: true }); for (const s of [-1, 1]) m.box(s * 1.66, 1.1, 1.2, 0.08, 1.2, 0.08, T.STEEL); m.box(0, 2.25, 1.2, 3.4, 0.1, 0.1, T.STEEL, { under: true }); m.box(-0.8, 1.1, 0.9, 0.44, 0.3, 0.04, T.CHAR); } });

// ---- security, and the passports out ----------------------------------------------------------------------

function security(d: Draft, P: I.Palette, r: () => number): void {
  d.in("sec", 1, () => {
    const h = 5.0, v0 = 62, v1 = 90, u0 = -14, um = 58, u1 = L.u1;
    d.flat(u0, v0, um, v1, T.STONE); d.flat(u0, v0, um, v1, CEIL, { y: h, up: false }); d.flat(um, 36, u1, v1, T.STONE); d.flat(um, 36, u1, v1, COFFER, { y: h, up: false });
    d.wall([u0, v0], [um, v0], h, T.CREAM); d.wall([u0, v1], [u0, v0], h, T.SLATS); d.wall([um, v1 - 0.15], [u0 + 11.5, v1 - 0.15], h, T.CREAM); d.wall([u0 + 1.5, v1 - 0.15], [u0, v1 - 0.15], h, T.CREAM);
    d.wall([um, v1], [um, v0], h, T.CREAM, { back: T.CREAM, gaps: [[14, 9, 3.4]] }); d.wall([um, v0], [um, 36], h, T.SLATS); d.wall([u1, 36], [u1, v1], h, T.SLATS); d.wall([u1, v1 - 0.15], [um, v1 - 0.15], h, T.CREAM);
    d.wall([um, 36], [u1, 36], h, T.TEAL, { gaps: [[50, 11, 3.6]], back: T.TEAL });
    dressed(d, [u0, v0], [um, v0], [7, 17, 28, 36]); dressed(d, [um, v1 - 0.15], [u0 + 11.5, v1 - 0.15], [6, 17, 28, 39, 50], 2); dressed(d, [u1, v1 - 0.15], [um + 32, v1 - 0.15], [7, 17], 1); dressed(d, [um + 28, v1 - 0.15], [um, v1 - 0.15], [8, 19], 3);
    // the line, then five lanes
    snake(d, "security", 23, 66.5, -1, 1, 19, 4, 1.4, "lane"); d.at(0, 0, 0, () => way(d, 26.5, 76, Math.PI / 2, "التفتيش الأمني", "Security check", "sec", 3.6, 5));
    way(d, -2, 82, 0, "جهّز بطاقة الصعود", "Have your boarding card ready", "card", 3.5, 6);
    for (let k = 0; k < 5; k++) {
      const v = 62.8 + k * 5.2, id = `lane:${k}`;
      d.put(T.lane(), 40, v, 0, { of: id });
      d.of = id; d.place("tray", 33.8, v + 1.75, Math.PI); d.place("arch", 40.4, v + 2.46, Math.PI / 2); d.place("collect", 46, v + 1.75, Math.PI);
      d.sign(`${k + 1}`, "", 33, 3.4, v + 1.8, 0.9, 0.7, { yaw: -Math.PI / 2, style: "small", double: true }); d.draw(33, v + 1.8, 0, m => m.box(0, 3.75, 0, 0.04, 1.25, 0.04, T.CHAR));
      if (k) { d.draw(40, v - 0.95, 0, m => { m.box(0, 0, 0, 6, 1.5, 0.08, FROST); m.box(0, 1.5, 0, 6, 0.05, 0.1, T.STEEL); }); d.block(40, v - 0.95, 6, 0.1, 1.5); }
    }
    d.of = "seat"; for (const v of [66, 71.5, 82.5, 87]) d.put(I.bench(P, 2.2), 53, v, -Math.PI / 2);
    d.put(T.bin3(), 28.2, 64, Math.PI / 2); d.put(T.bin3(), 28.2, 87, Math.PI / 2);
    d.sign("السوائل · الأجهزة · الأحزمة في الصواني", "Liquids, laptops and belts in the trays", 40, 3.6, v0 + 0.16, 8, 0.8, { icon: "sec" });
    // the passports: two lines, ten booths, the gates that read a card by themselves
    snake(d, "passport:gcc", 79, 41, -1, 1, 19, 4, 1.4, "booth:a"); snake(d, "passport:all", 79, 64.5, -1, 1, 20, 4, 1.4, "booth:b");
    for (let k = 0; k < 11; k++) { const v = 39.6 + k * 4; if (k < 10) d.put(T.booth(k < 4 ? T.GOLD : T.TEAL), 88, v, 0, { of: k < 4 ? "booth:a" : "booth:b" }); d.sign(k < 10 ? `${k + 1}` : "", "", 86.7, 2.85, v + 2.9, 0.7, 0.55, { yaw: -Math.PI / 2, style: "small", double: true }); }
    d.wall([88, 38.4], [88, 36], 2.5, T.CREAM, { back: T.CREAM }); for (let k = 0; k < 7; k++) d.put(T.egate(), 88, 80.6 + k * 1.35, Math.PI / 2, { kinds: false });
    d.of = "egate"; for (let k = 0; k < 6; k++) d.place("gate", 88.6, 81.3 + k * 1.35, Math.PI / 2);
    d.sign("مواطنو مجلس التعاون", "GCC citizens", 80.5, 3.7, 50, 6, 0.9, { yaw: -Math.PI / 2, icon: "pass", double: true }); d.sign("جميع الجوازات", "All passports", 80.5, 3.7, 74.5, 6, 0.9, { yaw: -Math.PI / 2, icon: "pass", double: true });
    d.sign("مراقبة الجوازات", "Passport control", um + 0.2, 3.9, 76, 7, 0.9, { yaw: Math.PI / 2, icon: "pass" }); d.sign("مراقبة الجوازات", "Passport control", um - 0.2, 3.9, 76, 7, 0.9, { yaw: -Math.PI / 2, icon: "pass" });
    d.sign("السوق الحرة · البوابات", "Duty free · Gates", 108, 4.1, 36.2, 8, 0.9, { icon: "shop" });
    d.put(T.planter(r, 7), 112.6, 66, -Math.PI / 2); d.of = "seat"; d.put(T.seats(5, T.TEAL_SOFT, false), 115.7, 52, -Math.PI / 2); d.put(T.seats(5, T.SAND, false), 115.7, 80, -Math.PI / 2);
  });
}

// ---- duty free ----------------------------------------------------------------------------------------------

/** the shiny way that winds through the shop: from its door to the souq's */
export const PATH = new Line(curve([[107.5, 36], [107, 28], [98, 19], [80, 20], [58, 22], [40, 17], [36, 8], [46, 3], [60, 1], [67, -4]]));
function curve(p: P2[]): P2[] { const o: P2[] = []; for (let i = 0; i + 1 < p.length; i++) { const a = p[Math.max(0, i - 1)]!, b = p[i]!, c = p[i + 1]!, e = p[Math.min(p.length - 1, i + 2)]!; for (let k = 0; k < 6; k++) { const t = k / 6, f = (q: 0 | 1): number => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - e[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + e[q]) * t * t * t); o.push([f(0), f(1)]); } } o.push(p[p.length - 1]!); return o; }
function duty(d: Draft, P: I.Palette): void {
  d.in("duty", 1, () => {
    const h = 4.8, u0 = 16, u1 = L.u1, v0 = -4, v1 = 36, q = rng(77), wood = mat("#b79a72", Layer.Planks, 0.35, 0, Pat.Herringbone);
    d.flat(u0, v0, u1, v1, wood); d.flat(u0, v0, u1, v1, CEIL, { y: h, up: false });
    d.patch(60, 2, (s, t) => { const a = PATH.length * s; return [...PATH.off(a, (t - 0.5) * 4.4), 0.012] as const; }, T.WHITE_STONE, true, { walk: false });
    d.patch(60, 1, (s, t) => { const a = PATH.length * (0.03 + s * 0.94); return [...PATH.off(a, (t - 0.5) * 0.5), h - 0.05] as const; }, T.GLOW, false, { walk: false });
    d.wall([u1, v0], [u1, v1], h, T.OAK); d.wall([u0, v1], [u0, v0], h, T.OAK); d.wall([u1, v1 - 0.15], [u1 - 2.5, v1 - 0.15], h, T.OAK); d.wall([u1 - 13.5, v1 - 0.15], [u0, v1 - 0.15], h, T.OAK);
    d.wall([u0, v0], [u1, v0], h, T.OAK, { gaps: [[51, 11, 3.6]] });
    const clear = (u: number, v: number, m = 3.6): boolean => PATH.near([u, v]).d > m;
    // along the walls: scent on the one, sweets, dates and coffee on the other; the brands' names are nobody's
    d.of = "duty"; let k = 0;
    for (let u = u0 + 3; u < u1 - 15; u += 4.4, k++) { if (k % 3 < 2) d.put(I.perfumeCase(P, 3.2), u, v1 - 0.3, Math.PI); else d.put(I.wallShelf(Layer.Pharmacy, 3.4, 2.2, q, T.WALNUT), u, v1 - 0.3, Math.PI); }
    for (let u = u0 + 3; u < 56; u += 4) d.put(I.wallShelf(u < 36 ? Layer.Groceries : Layer.Cans, 3.6, 2.1, q, T.WALNUT), u, v0 + 0.15);
    for (let u = 79; u < u1 - 2; u += 4) d.put(I.wallShelf(Layer.Gadgets, 3.6, 2.1, q, T.CHAR), u, v0 + 0.15);
    for (let v = v0 + 4; v < v1 - 4; v += 4.2) { d.put(I.wallShelf(Layer.Groceries, 3.6, 2.1, q, T.WALNUT), u0 + 0.15, v, Math.PI / 2); d.put(I.wallShelf(Layer.Clothes, 3.6, 2.1, q, T.OAK), u1 - 0.15, v, -Math.PI / 2); }
    // the floor: islands clear of the way through
    for (let i = 0; i < 20; i++) for (let j = 0; j < 8; j++) {
      const u = u0 + 6 + i * 4.8 + (j % 2) * 1.6, v = v0 + 5.2 + j * 4.2, z = u < 52 ? 0 : v > 20 ? 1 : 2;
      if (u > u1 - 4 || v > v1 - 5 || !clear(u, v + 0.5, 4.1) || (u > 60 && u < 78 && v < 6)) continue;
      const it = z === 0 ? (q() < 0.5 ? I.gondola(Layer.Groceries, Layer.Cans, 2.6, q, 1.4) : I.displayTable(q, Layer.Produce, 2)) : z === 1 ? (q() < 0.6 ? I.perfumeCase(P, 2.2) : I.displayTable(q, Layer.Pharmacy, 1.8)) : q() < 0.5 ? I.displayTable(q, Layer.Gadgets, 2) : I.gondola(Layer.Weave, q() < 0.5 ? Layer.Pharmacy : Layer.Clothes, 2.6, q, 1.4);
      d.put(it, u, v, q() < 0.5 ? 0 : Math.PI);
    }
    // the tills by the way out; the names overhead
    for (let j = 0; j < 4; j++) d.put(I.till(P, 2.2, T.WALNUT), 52.6 - j * 3.1, 7.4 + (j % 2) * 0.1, 0, { of: "dutytill" });
    for (const [ar, en, u, v] of [["عطور", "Fragrance", 78, 27.5], ["حلويات وتمور", "Sweets & dates", 34, 26.5], ["إلكترونيات", "Electronics", 92, 9], ["قهوة وعود", "Coffee & oud", 26, 9]] as const) { d.sign(ar, en, u, 3.7, v, 5, 0.8, { style: "name", double: true }); d.draw(u, v, 0, m => { for (const s of [-1, 1]) m.box(s * 2, 4.1, 0, 0.03, 0.7, 0.03, T.CHAR); }); }
    d.sign("السوق الحرة", "Kuwait Duty Free", 107.5, 4.2, v1 - 0.4, 8, 0.9, { yaw: Math.PI, style: "name" }); d.sign("إلى البوابات", "To the gates", 67, 4.1, v0 + 0.2, 7, 0.8, { icon: "gate" });
    way(d, 58, 17.6, 0.9, "الصندوق", "Tills", "shop", 3.6, 3.4);
  });
}

// ---- the souq and the food court ------------------------------------------------------------------------------

function souq(d: Draft, P: I.Palette, r: () => number): void {
  const pier = pierInner();
  d.in("air", 1, () => {
    const h = 8.2, v0 = -50, v1 = -14, u0 = 30, uS = innerAt(pier, v1), uN = innerAt(pier, v0);
    d.patch(38, 9, (s, t) => { const v = v0 + (v1 - v0) * t, e = innerAt(pier, v); return [u0 + (e - u0) * s, v] as const; }, T.STONE, true);
    d.patch(38, 9, (s, t) => { const v = v0 + (v1 - v0) * t, e = innerAt(pier, v); return [u0 + (e - u0) * s, v, h] as const; }, COFFER, false);
    // (the way in from the duty free, and on out of the west end to the other gates)
    d.flat(61.5, -14, 72.5, -4, T.WHITE_STONE); d.flat(61.5, -14, 72.5, -4, CEIL, { y: 4.4, up: false }); d.wall([61.5, -4], [61.5, v1], 4.4, T.SLATS); d.wall([72.5, v1], [72.5, -4], 4.4, T.SLATS);
    d.wall([u0, v1], [u0, v0], h, T.SLATS); d.portal("west", u0 + 2, -32, u0 + 7, -32); d.at(0, 0, 0, () => screened(d, u0, -32, 1, "البوابات 1–19", "Gates 1–19", "gate"));
    const S = (x: number, w: number, id: string, st: UnitStyle, fill: (q: () => number) => void): void => d.at(x, v1, Math.PI, () => unit(d, 0, w, 9.5, 4.8, id, st, fill));
    const N = (x: number, w: number, id: string, st: UnitStyle, fill: (q: () => number) => void): void => d.at(x, v0, 0, () => unit(d, 0, w, 8, 4.8, id, st, fill));
    S(39, 15, "shop:perfume", { ar: "دار الطيب", en: "Dar Al Teeb", front: OUD, floor: DARK_TILE, wall: OUD, name: "#e2bd6e" }, q => { for (const x of [-5.6, -4, -2.4, 2.4, 4, 5.6]) d.put(I.perfumeCase(P, 1.5), x, -9.3); d.put(I.till(P, 2, T.WALNUT), 0, -7); d.put(I.displayTable(q, Layer.Pharmacy), -4, -4.4); d.put(I.displayTable(q, Layer.Pharmacy), 4, -4.4); });
    S(54, 13, "shop:dates", { ar: "نخلة الدار", en: "Nakhlat Al Dar · Dates", front: T.WALNUT, floor: DARK_TILE, wall: T.OAK, name: "#f0dcae" }, q => { d.put(I.counter(P, 6, { glass: Layer.Produce }), 0, -8.4); d.put(I.displayTable(q, Layer.Produce), -3.6, -4.4); d.put(I.displayTable(q, Layer.Groceries), 3.6, -4.4); });
    S(82, 17, "shop:gold", { ar: "لؤلؤة الديرة", en: "Deera Pearl · Jewellery", front: T.BLACK, floor: CARPET2, wall: T.WALNUT, name: "#ecd9a0" }, () => { for (const x of [-6.4, -4.2, 4.2, 6.4]) d.put(I.perfumeCase(P, 1.8), x, -9.3); for (const x of [-3, 3]) d.put(I.counter(P, 3.4, { glass: Layer.Gadgets }), x, -6.4); });
    S(101, 19, "shop:fashion", { ar: "خيط وحرير", en: "Khait & Harir", front: T.CREAM, floor: DARK_TILE, wall: T.CREAM, name: "#8c3b2c" }, q => { d.put(I.clothesWall(q, 5), -5, -9.3); d.put(I.clothesWall(q, 5), 5, -9.3); for (const x of [-5.5, -2, 5.5]) d.put(I.clothesRail(q), x, -5.6); d.put(I.mannequin(q), -7.6, -2); d.put(I.mannequin(q), 7.6, -2); d.put(I.till(P), 1.6, -8); });
    S(121, 18, "shop:tech", { ar: "نبض", en: "Nabdh Electronics", front: T.WHITE, floor: PALE_TILE, wall: T.CHAR, name: "#2f7f86" }, q => { for (const x of [-6, -2, 2, 6]) d.put(I.wallShelf(Layer.Gadgets, 3.6, 2.2), x, -9.3); for (const x of [-5, 0]) d.put(I.displayTable(q, Layer.Gadgets, 2.4), x, -5.2); d.put(I.till(P), 5.2, -5.6); });
    S(140, 17, "shop:toys", { ar: "ألعاب السندباد", en: "Sindbad Toys", front: mat("#e2b65a", Layer.Plain, 0.3), floor: PALE_TILE, wall: mat("#7fb6bd", Layer.Plain), name: "#1c2f4a" }, q => { for (const x of [-6, -2, 2]) d.put(I.wallShelf(Layer.Books, 3.6, 2.2), x, -9.3); d.put(I.gondola(Layer.Groceries, Layer.Books, 3, q), -4, -5.4); d.put(I.till(P), 5.2, -6.4); });
    S(157.5, 15, "shop:news", { ar: "على الطريق", en: "Al Tareeq News & Snacks", front: T.TEAL, floor: PALE_TILE, wall: T.WHITE, name: "#ffffff" }, q => { d.put(I.coolers(4, q), -5, -9.3); d.put(I.bookcase(P, 3, 2), 0, -9.3); d.put(I.gondola(Layer.Cans, Layer.Groceries, 3, q), -2, -5.4); d.put(I.till(P), 4.6, -7); });
    const sw = (a: number, b: number): void => d.wall([b, v1], [a, v1], h, T.SLATS); sw(u0, 31.5); sw(46.5, 47.5); sw(60.5, 61.5); sw(72.5, 73.5); sw(90.5, 91.5); sw(110.5, 112); sw(130, 131.5); sw(148.5, 150); sw(165, uS);
    for (const [a, b] of [[u0, 61.5], [72.5, uS]] as const) d.wall([b, v1 + 0.04], [a, v1 + 0.04], h - 4.8, T.CREAM, { y: 4.8 }); d.wall([72.5, v1], [61.5, v1], h - 4.4, T.TEAL, { y: 4.4 });
    d.sign("السوق الحرة · الخروج ممنوع", "Duty free · No way back", 67, 5.2, v1 - 0.2, 7, 0.8, { yaw: Math.PI, icon: "shop" });
    // the north side: a coffee house, the food court's wide front, a bank's machines
    N(41, 21, "shop:coffee", { ar: "مجلس القهوة", en: "Majlis Coffee House", front: T.WALNUT, floor: DARK_TILE, wall: T.SLATS, name: "#e7c27a" }, q => { d.put(I.counter(P, 7, { machine: true, glass: Layer.Produce }), -5, -7.4); for (const [x, z] of [[2.4, -6.6], [5.6, -6.6], [8.6, -6.6], [2.4, -3], [5.6, -3], [8.6, -3]] as const) d.put(I.cafeTable(P, 2 + Math.floor(q() * 2), q), x, z); });
    N(137, 19, "shop:snack", { ar: "رمانة", en: "Rummana Juices", front: mat("#b23a5e", Layer.Plain, 0.3), floor: PALE_TILE, wall: T.WHITE, name: "#ffffff" }, q => { d.put(I.counter(P, 6, { glass: Layer.Drinks }), 0, -7.4); d.put(I.coolers(3, q), 7, -7.8); for (const x of [-6.4, -3, 3]) d.put(I.cafeTable(P, 2, q), x, -3); });
    const nw = (a: number, b: number): void => d.wall([a, v0], [b, v0], h, T.SLATS); nw(u0, 30.5); nw(51.5, 56); nw(122, 127.5); nw(146.5, uN); d.wall([30.5, v0 - 0.04], [56, v0 - 0.04], h - 4.8, T.CREAM, { y: 4.8 }); d.wall([122, v0 - 0.04], [uN, v0 - 0.04], h - 4.8, T.CREAM, { y: 4.8 });
    foodcourt(d, P, r, h);
    // down the middle: palms, seats under them, the Sadu tents' colours, coffee for whoever passes
    for (const u of [92, 116, 140]) { d.put(T.planter(r, 8), u, -32.6); d.of = "seat"; d.put(T.seats(8, u % 3 ? T.TEAL_SOFT : T.RUST), u, -36.6); d.put(T.seats(8, u % 3 ? T.SAND : T.TEAL_SOFT), u, -29.6); }
    d.of = ""; d.put(T.welcome(), 75, -33, 0, { of: "welcome2" }); d.draw(75, -33.4, 0, m => { m.box(0, 0, 0, 4, 2.6, 0.14, T.SADU); m.box(0, 2.6, 0, 4.2, 0.7, 0.2, T.WALNUT); }); d.block(75, -33.4, 4.2, 0.3, 3.3); d.sign("ضيافة كويتية", "Kuwaiti welcome", 75, 2.95, -33.28, 3.8, 0.55, { style: "name" });
    for (let u = 44; u < 150; u += 13) d.draw(u, -32, 0, m => { for (let k = 0; k < 7; k++) { const a = (k - 3.5) * 2.2, b = a + 2.2, y = (x: number): number => 1.5 * (x / 7.7) ** 2; m.quad([-0.9, y(b), b], [0.9, y(b), b], [0.9, y(a), a], [-0.9, y(a), a], T.SADU, [0, b, 1.8, b, 1.8, a, 0, a]); m.quad([0.9, y(b), b], [-0.9, y(b), b], [-0.9, y(a), a], [0.9, y(a), a], T.SADU, [0, b, 1.8, b, 1.8, a, 0, a]); } }, 6.2);
    totem(d, 84, -24, "dep"); totem(d, 128, -40, "dep"); d.put(T.charger(), 104, -22); d.put(T.charger(), 128, -26); d.put(T.bin3(), 86, -43); d.put(T.bin3(), 148, -24);
    way(d, 100, -20, Math.PI / 2, "البوابات 29–32", "Gates 29–32", "gate", 4.4); way(d, 152, -32, Math.PI / 2, "البوابات 29 · 30 ← → 31 · 32", "Gates 29 · 30  → 31 · 32 ←", "gate", 4.4, 8); way(d, 89, -46, 0, "المطاعم", "Food court", "food", 4.2, 5);
  });
}
function foodcourt(d: Draft, P: I.Palette, r: () => number, H: number): void {
  const u0 = 56, u1 = 122, v0 = -86, v1 = -50, h = 6.4;
  d.flat(u0, v0, u1, v1, DARK_TILE); d.flat(u0, v0, u1, v1, CEIL, { y: h, up: false }); d.wall([u0, v1], [u1, v1], H - h, T.TEAL, { y: h, back: T.TEAL });
  d.wall([u0, v1], [u0, v0], h, T.SLATS); d.wall([u1, v0], [u1, v1], h, T.SLATS); d.wall([u0, v0], [u0, v0 - 5], 4, PALE_TILE); d.wall([u1, v0 - 5], [u1, v0], 4, PALE_TILE); d.wall([u0, v0 - 5], [u1, v0 - 5], h, PALE_TILE); d.flat(u0, v0 - 5, u1, v0, PALE_TILE); d.flat(u0, v0 - 5, u1, v0, CEIL, { y: 4, up: false }); d.wall([u0, v0], [u1, v0], h - 4, T.OAK, { y: 4, solid: false });
  const kitchens: [string, string, string, Layer][] = [["تنور الديرة", "Tannour Al Deera", "#d9765a", Layer.Produce], ["مجبوس", "Machboos House", "#e2b65a", Layer.Produce], ["بحر وشبك", "Bahar & Shabak · Fish", "#5fa8b0", Layer.Cans], ["برجر المطار", "Runway Burger", "#c8322b", Layer.Drinks], ["نودلز الشرق", "Eastern Noodle", "#8fbf9a", Layer.Produce], ["حلا", "Hala Sweets", "#e59ab0", Layer.Groceries]];
  for (const [k, [ar, en, c, l]] of kitchens.entries()) d.at(u0 + 5.5 + k * 11, v0, 0, () => { d.put(I.counter(P, 9, { glass: l, stone: mat(c, Layer.Plain, 0.4) }), 0, -2.6, 0, { of: `food:${k}` }); d.sign(ar, en, 0, 4.6, 0.12, 7.4, 0.95, { style: "shop", col: c }); d.draw(-3 + (k % 3), -4.95, 0, m => { I.picture(m, PIC.menu, 0, 2.2, 0.02, 2.4, 1.3, 0.55); I.picture(m, PIC.menu, 2.8, 2.2, 0.02, 2.4, 1.3, 0.55); }); if (k) { d.wall([-5.5, -5], [-5.5, 0], 4, T.OAK, { back: T.OAK }); } d.draw(3, -4.9, 0, m => m.box(0, 0, 0.35, 5, 0.9, 0.6, T.STEEL)); });
  d.of = "food";
  for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) { if ((i === 5 || i === 6) && j > 1) continue; d.put(I.cafeTable(P, 2 + Math.floor(r() * 3), r), u0 + 4.6 + i * 5.2 + r() * 0.5, v0 + 6.4 + j * 5.4 + r() * 0.5, (r() - 0.5) * 0.4); }
  d.put(T.planter(r, 7), u0 + 32.5, v0 + 22.5); d.put(T.bin3(), u0 + 1.2, v0 + 20, Math.PI / 2); d.put(T.bin3(), u1 - 1.2, v0 + 20, -Math.PI / 2);
}

// ---- the gates --------------------------------------------------------------------------------------------------

function pierInner(): Line { const p: P2[] = []; for (let a = PIER.a0; a <= PIER.a1; a += 8) p.push(GATES.line.off(a, PIER.deep)); return new Line(p); }
/** where the gates' hall's inner wall is at a height on the plan */
function innerAt(l: Line, v: number): number { for (let k = 1; k < l.pts.length; k++) { const a = l.pts[k - 1]!, b = l.pts[k]!; if ((a[1] - v) * (b[1] - v) <= 0) return a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1] || 1); } return l.pts[0]![0]; }

function gates(d: Draft, P: I.Palette, r: () => number): void {
  const f = GATES.line, { a0, a1, deep } = PIER, inner = pierInner();
  /** the frame at `a` along the glass, `q` in from it: +z out to the glass, +x to the left as you look at it */
  const at = (a: number, q: number, fn: () => void): void => { const p = f.off(a, q), t = f.dir(a); d.at(p[0], p[1], Math.atan2(t[1], -t[0]), fn); };
  d.in("air", 1, () => {
    const n = Math.round((a1 - a0) / 4.5);
    d.patch(n, 10, (s, t) => f.off(a0 + (a1 - a0) * s, 0.1 + (deep - 0.1) * t), T.STONE, true);
    d.patch(n, 3, (s, t) => [...f.off(a0 + (a1 - a0) * s, 6 + 14 * t), 0.012] as const, CARPET, true, { walk: false });
    const t0 = shellAt(0, ...f.off(a0, 10)).t, t1 = shellAt(0, ...f.off(a1, 10)).t; lining(d, 0, t0, t1, (u, v) => f.near([u, v]).d > deep + 0.4, 60, 8);
    // the glass's own frames, inside: a rail along its foot
    for (let k = 0; k < GATES.line.pts.length - 1; k++) { const a = f.at[k]!, b = f.at[k + 1]!; if (b < a0 || a > a1) continue; const p = f.p(Math.max(a, a0)), q = f.p(Math.min(b, a1)), t = f.dir((a + b) / 2), L2 = Math.hypot(q[0] - p[0], q[1] - p[1]); d.at((p[0] + q[0]) / 2 - t[1] * 0.35, (p[1] + q[1]) / 2 + t[0] * 0.35, Math.atan2(-(q[1] - p[1]), q[0] - p[0]), () => { d.draw(0, 0, 0, m => { m.box(0, 0, 0, L2, 0.3, 0.3, T.CREAM); m.box(0, 1.05, 0, L2, 0.05, 0.08, T.TIMBER, { under: true }); }); }); }
    // its two ends, and the inner wall over the shops
    const end = (a: number, dir: 1 | -1, ar: string, en: string, id: string): void => {
      const o = f.off(a, 0), i = f.off(a, deep);
      if (dir > 0) high(d, 0, o, i, HIGH); else high(d, 0, i, o, HIGH);
      const c = f.off(a + dir * 0.2, 33), t = f.dir(a), yaw = Math.atan2(t[0] * dir, t[1] * dir);
      d.at(c[0], c[1], yaw, () => { d.draw(0, 0, 0, m => { m.box(0, 0, 0, 14, 5, 0.12, T.SLATS); m.box(0, 0, 0.06, 5, 3, 0.12, T.CHAR); m.box(0, 0, 4.2, 7, 3.2, 0.24, T.TEAL); }); d.block(0, 4.2, 7, 0.3, 3.2); d.portal(id, 0, 2, 0, 6.5); d.sign(ar, en, 0, 2.6, 4.35, 6, 0.8, { icon: "gate" }); });
    };
    end(a0, 1, "البوابات 33–38", "Gates 33–38", "north"); end(a1, -1, "البوابات 20–28", "Gates 20–28", "south");
    const g = (v: number): number => inner.near([innerAt(inner, v), v]).a, gN = g(-50), gS = g(-14), I0 = inner;
    const face = (a: number, b: number, y0: number, y1: (m: number) => number, m: Mat, solid = true): void => { const k = Math.max(1, Math.round((b - a) / 9)); for (let i = 0; i < k; i++) { const p = I0.p(a + (b - a) * i / k), q = I0.p(a + (b - a) * (i + 1) / k); d.wall(q, p, y1((i + 0.5) / k) - y0, m, { y: y0, solid }); } };
    for (let k = 0, n = Math.round(I0.length / 8); k < n; k++) high(d, 0, I0.p(I0.length * (k + 1) / n), I0.p(I0.length * k / n), HIGH, { y: 8.2 });
    // rooms and shops behind the inner wall, by where along it they are: [middle, how wide]
    const R0 = (a: number, w: number, deepR: number, h: number, id: string, st: UnitStyle, fill: (q: () => number) => void, open?: number): void => { const p = I0.p(a), t = I0.dir(a); d.at(p[0], p[1], Math.atan2(t[1], -t[0]), () => { unit(d, 0, w, deepR, h, id, st, fill, open); }); used.push([a - w / 2, a + w / 2]); };
    const used: [number, number][] = [[gN, gS]];
    const wc = (men: boolean): ((q: () => number) => void) => () => {
      d.wall([-3.2, -2.6], [3.2, -2.6], 2.8, PALE_TILE, { back: PALE_TILE }); d.of = men ? "wcm" : "wcw";
      for (let k = 0; k < 4; k++) d.put(I.basin(P, 0.95), -3.4 + k * 1.2, -2.75, Math.PI);
      for (let k = 0; k < 5; k++) { const x = -4 + k * 2; d.put(I.toilet(), x, -11.8); d.draw(x - 1, -10.9, 0, m => m.box(0, 0.1, 0, 0.05, 2, 1.9, T.WHITE)); d.block(x - 1, -10.9, 0.08, 1.9, 2); d.draw(x + 0.02, -9.92, 0, m => m.box(-0.45, 0.1, 0, 0.9, 2, 0.04, T.TEAL)); d.block(x - 0.43, -9.92, 0.9, 0.08, 2); d.place("stall", x + 0.5, -9.2, Math.PI); }
    };
    const tile = { front: T.CREAM, floor: DARK_TILE, wall: PALE_TILE };
    R0(20, 26, 15, 4.8, "lounge", { ar: "صالة اللؤلؤ", en: "Pearl Lounge", front: T.WALNUT, floor: CARPET2, wall: T.SLATS, name: "#ecd9a0" }, q => {
      d.put(I.reception(P, 3.2), 0, -4.2, 0, { of: "lounge" }); d.of = "loungeseat"; for (const [x, z, yw] of [[-9, -5, 0], [-9, -9, Math.PI], [-4.6, -13.6, 0], [4.6, -13.6, 0], [9, -5, 0], [9, -9, Math.PI], [0, -10, 0]] as const) { d.put(T.settee(q() < 0.5 ? T.TEAL_SOFT : T.SAND), x, z, yw); d.put(I.teaTable(P), x + 1.4, z + (yw ? -0.7 : 0.2)); }
      d.put(I.counter(P, 5, { machine: true, glass: Layer.Produce }), 9, -14.4); d.put(I.plant(q, 1.8), -12.2, -14); d.draw(-6, -14.9, 0, m => I.picture(m, PIC.dhow, 0, 1.2, 0.03, 2.6, 1.7));
    }, 6);
    R0(47, 13, 12, 4.4, "wcm", { ar: "رجال", en: "Men", ...tile, name: "#1c2f4a" }, wc(true), 11.4);
    R0(62, 13, 12, 4.4, "wcw", { ar: "نساء", en: "Women", ...tile, name: "#8c3b2c" }, wc(false), 11.4);
    const pray = (men: boolean) => (): void => {
      d.wall([-3, -2.2], [3, -2.2], 2.6, STAR, { back: STAR }); d.draw(0, 0, 0, m => { m.quad([-6.3, 0.03, -3.6], [6.3, 0.03, -3.6], [6.3, 0.03, -11.9], [-6.3, 0.03, -11.9], PRAY, [0, 0, 12.6, 0, 12.6, 8.3, 0, 8.3]); });
      d.put(I.mihrab(4.4, STAR), 0, -11.9, 0, { kinds: false }); d.put(I.quranShelf(P), 4.4, -11.8); d.put(I.shoeRack(P), -4.8, -2.4, Math.PI); d.of = men ? "praym" : "prayw"; for (let j = 0; j < 2; j++) for (let k = 0; k < 7; k++) d.place("prayer", -4.2 + k * 1.4, -8.9 + j * 2.4, Math.PI);
    };
    R0(77, 13, 12, 4.4, "praym", { ar: "مصلى الرجال", en: "Prayer room · Men", front: STAR, floor: DARK_TILE, wall: STAR, name: "#125a63" }, pray(true), 10.6);
    R0(92, 13, 12, 4.4, "prayw", { ar: "مصلى النساء", en: "Prayer room · Women", front: STAR, floor: DARK_TILE, wall: STAR, name: "#125a63" }, pray(false), 10.6);
    R0(108, 14, 10, 4.8, "shop:kids", { ar: "ركن الأطفال", en: "Play corner", front: mat("#e2b65a", Layer.Plain, 0.3), floor: PALE_TILE, wall: mat("#cfe3e0", Layer.Plain), name: "#125a63" }, () => { d.put(T.playground(), 0, -8.6, 0, { of: "play" }); }, 11);
    const s = gS;
    R0(s + 12, 16, 10, 4.8, "shop:gatecafe", { ar: "رشفة", en: "Rashfa Coffee", front: T.WALNUT, floor: DARK_TILE, wall: T.SLATS, name: "#e7c27a" }, q => { d.put(I.counter(P, 6, { machine: true, glass: Layer.Produce }), -3.4, -9.4); for (const [x, z] of [[4, -7.4], [6.2, -4], [2, -4], [-3, -4]] as const) d.put(I.cafeTable(P, 2, q), x, z); });
    R0(s + 30, 15, 10, 4.8, "shop:sadu", { ar: "بيت النسيج", en: "Weavers' House · Sadu", front: T.SADU, floor: DARK_TILE, wall: T.OAK, name: "#f3e3c0" }, q => { d.put(I.wallShelf(Layer.Sadu, 5, 2.2), -4, -9.8); d.put(I.wallShelf(Layer.Weave, 5, 2.2), 3, -9.8); d.put(I.displayTable(q, Layer.Sadu, 2.2), -3, -5); d.put(I.till(P), 4.4, -6.4); });
    R0(s + 48, 17, 10, 4.8, "shop:market", { ar: "زوّادة", en: "Zuwwada To Go", front: T.TEAL, floor: PALE_TILE, wall: T.WHITE, name: "#ffffff" }, q => { d.put(I.coolers(5, q), -4, -9.8); d.put(I.breadRack(q), 1.4, -9.8); d.put(I.till(P), 5.6, -7.4); d.put(I.gondola(Layer.Groceries, Layer.Cans, 3, q), -3, -5.4); });
    used.sort((p, q) => p[0] - q[0]); let to = 0; for (const [a, b] of [...used, [I0.length, I0.length] as [number, number]]) { if (a > to + 0.05) face(to, a, 0, () => 8.2, T.SLATS); if (b > to) { if (a !== gN) face(Math.max(a, 0), b, 4.4, () => 8.2, T.CREAM, false); to = b; } }
    // ---- each gate: its door in the glass (a small porch of frosted glass before the bridge), its desk, its rows of seats
    for (const [k, gt] of GATE_AT.entries()) {
      const c = [T.TEAL_SOFT, T.RUST, T.SAND, T.NAVY][k]!, lead = [T.TEAL, mat("#8c3b2c", Layer.Plain, 0.4), T.BRONZE, mat("#1c2f4a", Layer.Plain, 0.4)][k]!;
      at(gt.a, 0, () => {
        d.draw(0, 0, 0, m => { for (const s of [-1, 1]) m.box(s * 2.2, 0, -2.4, 0.12, 3, 4.6, FROST); m.box(0, 3, -2.4, 4.8, 0.3, 4.9, T.CREAM, { under: true }); m.box(0, 0, -0.3, 4.4, 3, 0.1, T.CHAR); m.box(0, 2.98, -4.86, 4.8, 0.36, 0.06, lead); m.box(-1.5, 0, -4.7, 1.3, 3, 0.1, FROST); m.box(1.5, 0, -4.7, 1.3, 3, 0.1, FROST); m.box(0, 2.94, -3, 2, 0.04, 0.2, T.GLOW, { under: true }); });
        for (const s of [-1, 1]) { d.block(s * 2.2, -2.4, 0.16, 4.6, 3); d.block(s * 1.5, -4.7, 1.3, 0.14, 3); }
        d.sign(`${gt.n}`, "", 0, 3.95, -4.9, 1.5, 1.2, { yaw: Math.PI, style: "name", double: true });
        d.portal(`gate:${gt.n}`, 0, -1.2, 0, -6);
        d.put(T.gateDesk(lead), -5.4, -4.4, Math.PI, { of: `gate:${gt.n}` }); d.screen("gate", -5.4, 2.7, -4.2, 3.2, 1.5, { yaw: Math.PI, n: gt.n }); d.draw(-5.4, -4.1, 0, m => { for (const s of [-1, 1]) m.box(s * 1.4, 0, 0, 0.08, 3.5, 0.08, T.CHAR); m.box(0, 1.92, 0.04, 3.3, 1.6, 0.08, T.CHAR); });
        for (const x of [-1.7, 0]) d.put(T.egate(), x + 0.85, -8.2, 0, { kinds: false });
        // (the line to board runs back from the gate, along the carpet's edge)
        const line = [[0, -8.8], [0, -11], [1.6, -12.6], [11.6, -12.6], [11.6, -14], [2, -14]].map(([x, z]) => d.p(x!, z!)); d.queues.push({ id: `gate:${gt.n}`, hall: "air", level: 1, line: new Line(line), desks: `gate:${gt.n}` }); d.avoid(6.6, -13.3, 11, 2.4);
      });
      d.of = `wait:${gt.n}`;
      for (let j = -3; j <= 4; j++) {
        const a = gt.a + j * 7.2; if (a < a0 + 4 || a > a1 - 4 || Math.abs(j) < 1 || j === 1) continue;
        // (rows end on to the glass, so nobody has their back to the planes; every other pair with a table to charge at)
        at(a, 0, () => { d.at(0, -12.6, Math.PI / 2, () => { d.put(T.seats(5, c), 5.2 + 0.4, -0.75); if (Math.abs(j) > 1) d.put(T.seats(5, c), 1.6, -0.75); }); });
      }
      at(gt.a - 14, 21.5, () => d.put(T.charger(), 0, 0)); at(gt.a + 11, 21.2, () => d.put(T.bin3(), 0, 0));
      at(gt.a + 4, 23.2, () => { d.sign(`البوابة ${gt.n}`, `Gate ${gt.n}`, 0, 4.4, 0, 5, 1.0, { double: true, icon: "gate" }); d.draw(0, 0, 0, m => { for (const s of [-1, 1]) m.box(s * 2.3, 0, 0, 0.1, 5, 0.1, T.CHAR); }); for (const s of [-1, 1]) d.block(s * 2.3, 0, 0.14, 0.14, 4); });
    }
    d.of = "";
    // ---- down the middle of the hall: two moving walks each way, palms between
    for (const [a, b] of [[412, 462], [478, 528], [612, 660]] as const) {
      for (const [q, run] of [[30.2, 1], [33.6, -1]] as const) { const n2 = Math.round((b - a) / 10); for (let k = 0; k < n2; k++) { const p = f.off(a + (b - a) * k / n2, q), e = f.off(a + (b - a) * (k + 1) / n2, q); d.mover(p, e, U, U, 1.2, run); } }
      at((a + b) / 2, 31.9, () => 0);
    }
    for (const a of [470, 538, 562, 586, 604, 668, 690]) at(a, 31.9, () => d.put(T.planter(r, 5), 0, -0.55));
    for (const a of [414, 440, 492, 514, 576, 598, 652, 680]) {
      const p = f.off(a, 27), h = roofOver(0, p[0], p[1]) + F0 - U + 0.3;
      at(a, 27, () => { d.draw(0, 0, 0, m => { m.cyl(0, 0, 0, 0.62, 0.58, 0.22, 16, T.BRONZE); m.cyl(0, 0.22, 0, 0.42, 0.34, h * 0.58, 16, HIGH); m.cyl(0, 0.22 + h * 0.58, 0, 0.34, 0.8, h * 0.26, 16, HIGH); m.cyl(0, 0.22 + h * 0.84, 0, 0.8, 2.4, h * 0.16 - 0.22, 16, HIGH); }); d.block(0, 0, 0.9, 0.9, 5); });
    }
    totemAt(at, d, 545, 26); totemAt(at, d, 670, 26);
  });
}
function totemAt(at: (a: number, q: number, f: () => void) => void, d: Draft, a: number, q: number): void { at(a, q, () => { d.at(0, 0, Math.PI / 2, () => totem(d, 0, 0, "dep")); }); }

// ---- the way in from the planes --------------------------------------------------------------------------------

/** the arrivals' corridor: along the west glass, then across to the passport hall */
export const WAY_IN = { a0: WEST.line.near([-158, -64]).a, a1: WEST.line.near([-222, 2]).a, wide: 13 } as const;
function corridor(d: Draft, r: () => number): void {
  const f = WEST.line, a0 = Math.min(WAY_IN.a0, WAY_IN.a1), a1 = Math.max(WAY_IN.a0, WAY_IN.a1), W = WAY_IN.wide, h = 5;
  // (its glass runs from the south to the north: a0 is where it turns to the hall, a1 where people come in)
  d.in("corr", 1, () => {
    const n = 20, B0 = a0 - 14, iA = f.off(a0, W), iB = f.off(B0, W), E: [P2, P2] = [[-150, 40.2], [-150, 53.8]];
    d.patch(n, 3, (s, t) => f.off(B0 + (a1 - B0) * s, 0.1 + (W - 0.1) * t), T.STONE, true); d.patch(n, 3, (s, t) => [...f.off(B0 + (a1 - B0) * s, 0.1 + (W - 0.1) * t), h + 1.5 - t * 1.5] as const, CEIL, false);
    const leg = (s: number, t: number): P2 => { const p: P2 = [iA[0] + (E[0][0] - iA[0]) * s, iA[1] + (E[0][1] - iA[1]) * s], q: P2 = [iB[0] + (E[1][0] - iB[0]) * s, iB[1] + (E[1][1] - iB[1]) * s]; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
    d.patch(16, 3, leg, T.STONE, true); d.patch(16, 3, (s, t) => [...leg(s, t), h] as const, CEIL, false);
    for (let k = 0; k < 10; k++) d.wall(f.off(a0 + (a1 - a0) * (k + 1) / 10, W), f.off(a0 + (a1 - a0) * k / 10, W), h + 0.1, k % 3 === 1 ? T.SADU : T.SLATS);
    d.wall(iA, E[0], h, T.SLATS); d.wall(E[1], iB, h, T.CREAM); dressed(d, E[1], iB, [6, 16, 27, 38, 50, 61].filter(x => x < Math.hypot(iB[0] - E[1][0], iB[1] - E[1][1]) - 3), 2); d.wall(iB, f.off(B0, 0.2), h + 1.6, T.SADU);
    // (over the glass's head, the ceiling's edge)
    d.wall(f.off(a1, 0.2), f.off(a1, W), h + 1.6, T.CREAM);
    { const c = f.off(a1 - 2.2, W / 2), t = f.dir(a1), yaw = Math.atan2(-t[0], -t[1]); d.at(c[0], c[1], yaw, () => { d.draw(0, 2.6, 0, m => m.box(0, 0, 0, 7, 3.2, 0.24, T.TEAL)); d.block(0, 2.6, 7, 0.3, 3.2); d.portal("planes", 0, 0.6, 0, 5); d.sign("القادمون · الجوازات", "Arrivals · Passport control", 0, 2.6, 2.75, 6, 0.8, { icon: "arr" }); }); }
    const m1 = f.off((a0 + a1) / 2, 6.5), t = f.dir((a0 + a1) / 2);
    d.at(m1[0], m1[1], Math.atan2(-t[0], -t[1]), () => { d.sign("القادمون · استلام الحقائب", "Arrivals · Baggage reclaim", 0, 3.9, 0, 7, 0.9, { icon: "arr", double: true }); d.of = "seat"; d.put(T.seats(5, T.TEAL_SOFT, false), 5.6, 16, -Math.PI / 2); d.put(T.planter(r, 5), 5.9, -14, -Math.PI / 2); });
    // a moving walk along the glass, and one across
    const A = a0 + 12, B = a1 - 16, k2 = 5; for (let k = 0; k < k2; k++) d.mover(f.off(B + (A - B) * k / k2, 9.4), f.off(B + (A - B) * (k + 1) / k2, 9.4), U, U, 1.2, 1);
    for (let k = 0; k < 4; k++) d.mover(leg(0.2 + 0.15 * k, 0.76), leg(0.35 + 0.15 * k, 0.76), U, U, 1.2, 1);
  });
}

// ---- the passports in, and down to the bags -----------------------------------------------------------------------

function passportsIn(d: Draft, r: () => number): void {
  d.in("immi", 1, () => {
    const u0 = L.u0, u1 = -20, v0 = 38, v1 = 97.5, h = 5, hole = [-46.5, -30, 52, 63] as const;
    for (const [a, b, c, e] of [[u0, v0, hole[0], v1], [hole[0], v0, u1, hole[2]], [hole[0], hole[3], u1, v1], [hole[1], hole[2], u1, hole[3]]] as const) d.flat(a, b, c, e, T.STONE);
    d.flat(u0, v0, u1, v1, COFFER, { y: h, up: false });
    d.wall([u0, v0], [u1, v0], h, T.CREAM); d.wall([u1, v0], [u1, v1], h, T.SLATS); d.wall([u1, v1], [u0, v1], h, T.CREAM); d.wall([u0, v1], [u0, v0], h, T.SLATS, { gaps: [[v1 - 47, 13, 3.6]] });
    fleetSmall(d, -120, v1 - 0.2); dressed(d, [u0, v0], [-78.2, v0], [9, 21, 33, 45, 57], 1); dressed(d, [-77.8, v0], [u1, v0], [8, 20, 34, 47], 2); dressed(d, [u1, v1], [-48.2, v1], [6, 17], 0); dressed(d, [-51.8, v1], [-77.8, v1], [7, 18], 3);
    snake(d, "in:gcc", -88, 42.5, -1, 1, 13, 4, 1.4, "in:a"); snake(d, "in:res", -88, 60, -1, 1, 13, 4, 1.4, "in:b"); snake(d, "in:visit", -88, 77.5, -1, 1, 13, 4, 1.4, "in:c");
    for (let k = 0; k < 13; k++) { const v = 41 + k * 4; d.put(T.booth(k < 4 ? T.GOLD : k < 9 ? T.TEAL : T.RUST), -78, v, 0, { of: k < 4 ? "in:a" : k < 9 ? "in:b" : "in:c" }); d.sign(`${k + 1}`, "", -79.4, 2.85, v + 2.9, 0.7, 0.55, { yaw: -Math.PI / 2, style: "small", double: true }); }
    d.wall([-78, 93.4], [-78, v1], 2.5, T.CREAM, { back: T.CREAM }); d.wall([-78, v0], [-78, 41], 2.5, T.CREAM, { back: T.CREAM });
    for (const [ar, en, v] of [["مواطنو مجلس التعاون", "GCC citizens", 49], ["المقيمون", "Residents", 66.5], ["الزوار", "Visitors", 84]] as const) d.sign(ar, en, -86, 3.8, v, 6, 0.95, { yaw: -Math.PI / 2, icon: "pass", double: true });
    // visas: a counter along the north wall's end, seats before it
    for (let k = 0; k < 4; k++) d.put(teller(), -134 + k * 4.2, v1 - 0.6, Math.PI, { of: "visa" }); d.sign("تأشيرة عند الوصول", "Visa on arrival", -127.7, 3.4, v1 - 0.3, 9, 0.9, { yaw: Math.PI, icon: "pass" });
    d.of = "seat"; for (const u of [-138, -130, -122]) d.put(T.seats(7, T.TEAL_SOFT), u, 84); d.put(T.planter(r, 8), -128, 68); d.put(T.planter(r, 8), -128, 58);
    way(d, -140, 47, -Math.PI / 2, "مراقبة الجوازات", "Passport control", "pass", 3.8); way(d, -62, 57, -Math.PI / 2, "استلام الحقائب", "Baggage reclaim", "bag", 3.8);
    // down: two moving stairs, a stair; a rail round the opening
    d.mover([-46.5, 54.2], [-33.6, 54.2], U, G, 1.0, 1); d.mover([-46.5, 56.4], [-33.6, 56.4], U, G, 1.0, 1); d.mover([-46.5, 60.4], [-33.6, 60.4], U, G, 4.2, 0);
    for (const [x, z, w, yaw] of [[-38.25, hole[2] - 0.1, 16.5, 0], [-38.25, hole[3] + 0.1, 16.5, 0], [hole[1] + 0.1, 57.5, 11, Math.PI / 2]] as const) { d.draw(x, z, yaw, m => T.railing(m, w)); d.block(x, z, w, 0.16, 1.1, yaw, "low"); }
    d.put(T.liftFront(T.CREAM), -50, v1 - 0.2, Math.PI); d.place("lift", -50, v1 - 1.3, 0, "lift:2");
    d.put(T.seats(7, T.SAND, false), u1 - 0.3, 74, -Math.PI / 2, { of: "seat" }); d.put(T.seats(7, T.SAND, false), u1 - 0.3, 84, -Math.PI / 2, { of: "seat" });
  });
}
function fleetSmall(d: Draft, u: number, v: number): void { d.draw(u + 18, v, Math.PI, m => { m.quad([-8, 1.3, 0.03], [8, 1.3, 0.03], [8, 4, 0.03], [-8, 4, 0.03], mat("#24596a", Layer.Plain, 0.35, 0, T.SEA)); for (const [x, s] of [[-5, 0.45], [0.5, 0.6], [5.2, 0.4]] as const) m.at(x, 1.9, 0.12, 0, () => T.boat(m, 4 * s, 0.3, 0.5 * s, T.WALNUT, true)); }); }

/** the carousels: where their middles are, how long and how wide, on the baggage hall's floor */
export const BELTS = [{ n: 1, u: -62, v: 68 }, { n: 2, u: -90, v: 68 }, { n: 3, u: -118, v: 68 }].map(b => ({ ...b, L: 26, W: 6.4 }));
function baggage(d: Draft, P: I.Palette, r: () => number): void {
  d.in("bag", 0, () => {
    const u0 = L.u0, u1 = -20, v0 = 38, v1 = 90.6, h = 5.1, hole = [-46.5, -30, 52, 63] as const;
    d.flat(u0, v0, u1, v1, T.STONE); for (const [a, b, c, e] of [[u0, v0, hole[0], v1], [hole[0], v0, u1, hole[2]], [hole[0], hole[3], u1, v1], [hole[1], hole[2], u1, hole[3]]] as const) d.flat(a, b, c, e, CEIL, { y: h, up: false });
    d.wall([hole[0], hole[2]], [hole[1], hole[2]], U - G - h, T.CREAM, { y: h }); d.wall([hole[1], hole[3]], [hole[0], hole[3]], U - G - h, T.CREAM, { y: h }); d.wall([hole[1], hole[2]], [hole[1], hole[3]], U - G - h, T.CREAM, { y: h }); d.wall([hole[0], hole[3]], [hole[0], hole[2]], U - G - h, T.CREAM, { y: h });
    d.wall([u0, v0], [u1, v0], h, T.SLATS); d.wall([u1, v0], [u1, v1], h, T.CREAM); d.wall([u0, v1], [u0, v0], h, T.CREAM); d.wall([u1, v1], [-94.8, v1], h, T.CREAM); d.wall([-109.2, v1], [u0, v1], h, T.CREAM); d.flat(-109.2, v1, -94.8, 98, T.STONE); d.flat(-109.2, v1, -94.8, 98, CEIL, { y: 4.2, up: false }); d.wall([-94.8, v1], [-109.2, v1], h - 4.2, T.CREAM, { y: 4.2, solid: false });
    dressed(d, [u1, v0], [u1, v1], [8, 21, 34, 45], 0); dressed(d, [u0, v1], [u0, v0], [8, 22, 42], 1); dressed(d, [u1, v1], [-48.2, v1], [7, 19], 2); dressed(d, [-51.8, v1], [-94.6, v1], [6, 17, 28, 37], 0);
    for (const b of BELTS) {
      d.of = `belt:${b.n}`; d.at(b.u, b.v, Math.PI / 2, () => {
        d.put(T.carousel(b.L, b.W), 0, -b.W / 2); d.draw(0, 0, 0, m => { m.box(0, 0.95, 0, 2.6, 2.7, 0.7, T.CHAR); m.box(0, 3.65, 0, 0.16, 1.4, 0.16, T.STEEL); }); d.block(0, 0, 2.6, 0.7, 3.6);
        for (const s of [0, Math.PI]) d.screen("belt", 0, 2.75, s ? -0.36 : 0.36, 2.4, 1.5, { yaw: s, n: b.n });
        for (let k = 0; k < 12; k++) for (const s of [-1, 1]) d.place("belt", -b.L / 2 + 2.4 + k * (b.L - 4.8) / 11, s * (b.W / 2 + 0.75), s > 0 ? Math.PI : 0);
      });
    }
    d.of = "seat"; for (const u of [-76, -104]) for (const v of [60, 76]) d.put(T.seats(6, u < -90 ? T.RUST : T.TEAL_SOFT), u, v - 0.75, Math.PI / 2);
    for (const [u, v] of [[-34, 66.5], [-34, 68], [-146, 56], [-146, 57.5]] as const) d.put(T.trolleys(10), u, v); d.put(T.planter(r, 8), -90, 40); d.put(T.planter(r, 8), -118, 40);
    for (let k = 0; k < 3; k++) d.put(I.reception(P, 3), -60 + k * 4.4, v0 + 0.2, 0, { of: "lost" }); d.sign("خدمات الحقائب", "Baggage services", -55.6, 3.4, v0 + 0.25, 8, 0.8, { icon: "bag" });
    way(d, -54, 60, -Math.PI / 2, "الأحزمة 1 2 3", "Belts 1 2 3", "bag", 3.7, 5);
    // customs: two ways out, nothing to declare on the right
    d.wall([-102, 95.5], [-102, 84], 2.6, T.CREAM, { back: T.CREAM }); d.wall([-109.2, 98], [-109.2, 84], 4.2, T.CREAM, { back: T.CREAM }); d.wall([-94.8, 84], [-94.8, 98], 4.2, T.CREAM, { back: T.CREAM });
    d.sign("لا شيء للإفصاح", "Nothing to declare", -98.4, 3.1, 83.8, 6, 0.85, { yaw: Math.PI, col: "#1d7a4c", icon: "customs" }); d.sign("بضائع للإفصاح", "Goods to declare", -105.6, 3.1, 83.8, 6, 0.85, { yaw: Math.PI, col: "#a8231f", icon: "customs" });
    d.of = "customs"; d.at(-108.4, 91.6, Math.PI / 2, () => d.put(I.workbench(P, 3), 0, 0, 0, { kinds: false })); d.place("desk", -107.2, 91.6, Math.PI / 2); d.place("desk", -96.2, 90.6, -Math.PI / 2);
    d.put(T.liftFront(T.CREAM), -50, v1 - 0.2, Math.PI); d.place("lift", -50, v1 - 1.3, 0, "lift:3");
    way(d, -102, 80, Math.PI, "الجمارك · الخروج", "Customs · Way out", "exit", 3.9);
  });
}
/** which halls can be seen from which, by the doorways between them */
export const SEES: Record<Hall, readonly Hall[]> = { land: ["land", "sec", "bag"], sec: ["sec", "land", "duty"], duty: ["duty", "sec", "air"], air: ["air", "duty"], corr: ["corr", "immi"], immi: ["immi", "corr", "bag"], bag: ["bag", "immi", "land"] };
