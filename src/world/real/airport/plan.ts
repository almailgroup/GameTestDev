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
import { F0, G, glassOf, Line, roofOver, shellAt, toLocal, U, under, type P2, fall } from "./frame";
import type { GreenKind } from "./draft";
import * as K from "./pieces";
import * as T from "./things";

export const rng = (seed: number) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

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
const CEIL = mat("#b5a78f", Layer.Plain, 0.05, 0, T.LIGHTS), COFFER = mat("#a8957a", Layer.Plain, 0.05, 0, T.COFFER), ROOF = mat("#c4b59b", Layer.Plain, 0.05, 0, T.COFFER), STAR = mat("#e6ddcc", Layer.Plain, 0.2, 0, Pat.Star), CARPET = mat("#38606a", Layer.Weave, 0, 0, Pat.CarpetTile), CARPET2 = mat("#6b5a4a", Layer.Weave, 0, 0, Pat.CarpetTile);
const HIGH = mat("#c9bba2", Layer.Plain, 0.05, 0, T.RELIEF), PLASTER = mat("#cfc4b0", Layer.Stucco, 0.05), FROST = mat("#cfdcdc", Layer.Plain, 0.6, 0.12), DARK_TILE = mat("#5a4a3c", Layer.FloorTile, 0.6), PALE_TILE = mat("#dfe4e2", Layer.WallTile, 0.6), PRAY = pic(Layer.PrayerCarpet), OUD = mat("#3b2519", Layer.Wood, 0.4);

/** where people wait: a line that runs to and fro, from (x, z): `n` runs of `len` along z (`dz` ±1), `pitch` apart along x (`dx` ±1); its head first */
export function snake(d: Draft, id: string, x: number, z: number, dx: number, dz: number, len: number, n: number, pitch: number, desks: string, ropes = true): void {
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

export interface UnitStyle { ar: string; en: string; front: Mat; floor: Mat; wall: Mat; name?: string }
/** a shop or a room behind a hall's wall: its front along x at z = 0, itself behind (z to −deep); `fill` furnishes it (its frame's +z is out of the front) */
export function unit(d: Draft, x: number, w: number, deep: number, h: number, id: string, st: UnitStyle, fill: (r: () => number) => void, open = w * 0.62): void {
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
// ---- what fills a floor -------------------------------------------------------------------------------------------

/** a palm (or another) in a round tub */
export function tub(d: Draft, u: number, v: number, r: number, kind: GreenKind, h: number): void { d.put(K.tub(r), u, v - r); d.green(kind, u, v, 0.5, h, u * 1.7 + v); if (r > 0.9) for (let k = 0; k < 3; k++) { const a = k * 2.1 + u; d.green("flower", u + Math.sin(a) * r * 0.55, v + Math.cos(a) * r * 0.55, 0.5, 0.8 + 0.2 * (k % 2), a); } d.pool(u, v, r + 1.6, 0.35); }
/** a long trough, `w` along the way `yaw` has it, planted by turns with `kinds` [kind, height] */
export function bed(d: Draft, u: number, v: number, w: number, yaw: number, kinds: readonly (readonly [GreenKind, number])[], step = 1.5): void { d.at(u, v, yaw, () => { d.put(K.trough(w), 0, -0.55); const n = Math.max(1, Math.round((w - 0.6) / step)); for (let k = 0; k < n; k++) { const [g, h] = kinds[k % kinds.length]!; d.green(g, (k - (n - 1) / 2) * (w - 0.8) / n, (k % 2 - 0.5) * 0.2, 0.45, h * (0.9 + 0.2 * ((k * 0.618) % 1)), k * 2.4 + u); } }); d.pool(u, v, 2.4, 0.25); }
export const LOW: readonly (readonly [GreenKind, number])[] = [["fan", 1.5], ["flower", 0.95], ["hedge", 0.9]], GROVE: readonly (readonly [GreenKind, number])[] = [["young", 2.9], ["flower", 1.0], ["fan", 1.6], ["flower", 0.9]];
/** seats in the round about a palm, on a carpet of their own */
export function isle(d: Draft, u: number, v: number, c: Mat, kind: GreenKind = "young", h = 3, rug: Mat | null = T.SAND): void { d.put(K.banquette(c), u, v - 2.35, 0, { of: "seat" }); d.green(kind, u, v, 0.66, h, u + v * 2.2); if (rug) d.draw(u, v, 0, K.roundRug(3.9, rug, T.SADU)); d.pool(u, v, 4.2, 0.55); }
/** advertisements, all of them nobody's */
const ADS: readonly (readonly [string, string, string, string])[] = [["ساعات نجوم البحر", "Nujoom Al Bahar · Watches", "watch", "#0f2233"], ["عطر ليل وورد", "Layl & Ward · Parfum", "scent", "#4a1830"], ["بنك البوم", "Boom Bank · Set sail with us", "dhow", "#0f5560"], ["منتجع الكثبان السبعة", "Seven Dunes Resort", "dunes", "#c9803c"], ["سحب ذهب الديرة", "Deera Gold Draw · 1 kg a week", "gold", "#3a2a10"], ["رشفة · قهوة عربية", "Rashfa · Coffee as it was", "coffee", "#5a3a22"], ["زوروا فيلكا", "Failaka · An island of 4,000 years", "island", "#1f7f9a"], ["ليالي السوق", "Souq Nights · Every evening", "lantern", "#2a1f4a"], ["لؤلؤ الأجداد", "Pearls of the divers · Museum", "pearl", "#123a44"]];
export function ad(d: Draft, u: number, v: number, yaw: number, k: number, _w = 1.6, h = 2.4): void { const w = h * 0.75, [ar, en, icon, col] = ADS[k % ADS.length]!; d.at(u, v, yaw, () => { d.put(K.lightbox(w, h), 0, -0.15); for (const s of [1, -1]) { const [a, e, i, c] = s > 0 ? [ar, en, icon, col] : ADS[(k + 4) % ADS.length]!; d.sign(a, e, 0, 0.3 + h / 2, s * 0.09, w, h, { yaw: s > 0 ? 0 : Math.PI, style: "ad", icon: i, col: c }); } }); d.pool(u, v, 2.2, 0.35); }
/** another stone let into the floor along a way, thin bronze at its edges */
function inlay(d: Draft, pts: readonly P2[], w: number, m: Mat = T.DARK_STONE, y = 0.01): void { const l = new Line(pts.map(p => [...p] as P2)), n = Math.max(2, Math.round(l.length / 5)); d.patch(n, 1, (s, t) => [...l.off(l.length * s, (t - 0.5) * w), y] as const, m, true, { walk: false }); for (const e of [-1, 1]) d.patch(n, 1, (s, t) => [...l.off(l.length * s, e * w / 2 + (t - 0.5) * 0.09), y + 0.004] as const, T.BRONZE, true, { walk: false }); }
export function rug(d: Draft, u: number, v: number, w: number, z: number, yaw = 0, m: Mat = T.SAND, edge: Mat = T.SADU): void { d.draw(u, v, yaw, q => { q.quad([-w / 2, 0.02, z / 2], [w / 2, 0.02, z / 2], [w / 2, 0.02, -z / 2], [-w / 2, 0.02, -z / 2], m, [0, 0, w, 0, w, z, 0, z]); for (const s of [-1, 1]) { q.quad([-w / 2, 0.026, s * (z / 2 - 0.25) + 0.25], [w / 2, 0.026, s * (z / 2 - 0.25) + 0.25], [w / 2, 0.026, s * (z / 2 - 0.25) - 0.25], [-w / 2, 0.026, s * (z / 2 - 0.25) - 0.25], edge, [0, 0, 0, w, 0.5, w, 0.5, 0]); } }); }
/** a long carpet to walk along: a woven band down each side and across its ends, two lines of light yarn within */
export function runner(d: Draft, u: number, v: number, w: number, z: number, m: Mat, yaw = 0): void {
  rug(d, u, v, w, z, yaw, m); d.draw(u, v, yaw, q => { const strip = (x0: number, x1: number, c: Mat, y: number): void => q.quad([x0, y, z / 2], [x1, y, z / 2], [x1, y, -z / 2], [x0, y, -z / 2], c, [0, x0, 0, x1, z, x1, z, x0]); for (const s of [-1, 1]) { const e = s * w / 2; strip(Math.min(e, e - s * 0.5), Math.max(e, e - s * 0.5), T.SADU, 0.023); const g = e - s * 0.8; strip(g - 0.05, g + 0.05, T.SAND, 0.023); } });
}
/** a wind rose let into the stone: eight points, each half light, half dark, a ring of bronze round it */
function rose(d: Draft, u: number, v: number, r: number, yaw = 0): void {
  d.draw(u, v, yaw, m => {
    const P = (a: number, q: number): number[] => [Math.sin(a) * q, 0.013, Math.cos(a) * q], tri = (a: number, p: number, b: number, q: number, c: Mat): void => { const x = P(a, p), z = P(b, q); m.quad([0, 0.013, 0], x, z, z, c, [u, v, u + x[0]!, v + x[2]!, u + z[0]!, v + z[2]!, u + z[0]!, v + z[2]!]); };
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, q = r * (k % 2 ? 0.6 : 0.9), w = Math.PI / 8; tri(a - w, r * 0.36, a, q, T.DARK_STONE); tri(a, q, a + w, r * 0.36, T.WHITE_STONE); }
    const n = m.lite ? 24 : 40; for (let k = 0; k < n; k++) { const a = k * 2 * Math.PI / n, b = a + 2 * Math.PI / n, y = 0.012; for (const [i, o, c] of [[0.94, 1, T.BRONZE], [1.03, 1.17, T.DARK_STONE]] as const) { const e = P(a, r * o), f = P(b, r * o), g = P(b, r * i), h = P(a, r * i); for (const t of [e, f, g, h]) t[1] = y; m.quad(e, f, g, h, c, [u + e[0]!, v + e[2]!, u + f[0]!, v + f[2]!, u + g[0]!, v + g[2]!, u + h[0]!, v + h[2]!]); } }
  });
}
/** where trolleys wait to be taken, and are left: rows in a frame, a sign over it */
function bay(d: Draft, u: number, v: number, yaw: number, n = 8): void { d.at(u, v, yaw, () => { for (const z of [-0.8, 0]) d.put(T.trolleys(n), 0, z); d.draw(0, 0, 0, m => { const w = n * 0.24 + 1.3; for (const s of [-1, 1]) { m.box(s * w / 2, 0, 0, 0.07, 2.5, 0.07, T.CHAR); m.box(s * w / 2, 0.55, 0, 0.05, 0.05, 1.7, T.STEEL, { under: true }); } m.box(0, 0.012, 0, w, 0.012, 1.9, T.TEAL); }); d.sign("عربات الحقائب", "Trolleys", 0, 2.3, 0.04, 2.6, 0.5, { icon: "bag", double: true }); }); }
/** a block of rooms standing in a hall, up to its ceiling: timber outside, and in its sides doors to washrooms and stores, weavings and light boxes (`en`: what's in it) */
export function core(d: Draft, u0: number, v0: number, u1: number, v1: number, h: number, rooms: readonly (readonly [string, string, string, 0 | 1 | 2 | 3, number])[], hang_: readonly (readonly [0 | 1 | 2 | 3, readonly number[]])[], ads: readonly (readonly [0 | 1 | 2 | 3, number, number])[]): void {
  // (its sides: 0 looks to −v, 1 to −u, 2 to +v, 3 to +u; along each from its left as you look at it from behind)
  const S: [P2, P2, number][] = [[[u1, v0], [u0, v0], Math.PI], [[u0, v0], [u0, v1], -Math.PI / 2], [[u0, v1], [u1, v1], 0], [[u1, v1], [u1, v0], Math.PI / 2]], P = (k: number, s: number, o: number): P2 => { const [a, b, y] = S[k]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [a[0] + (b[0] - a[0]) * s / L + Math.sin(y) * o, a[1] + (b[1] - a[1]) * s / L + Math.cos(y) * o]; };
  for (const [a, b] of S) d.wall(a, b, h, T.SLATS);
  for (const [k, at] of hang_) dressed(d, S[k]![0], S[k]![1], at, k);
  for (const [ar, en, icon, k, s] of rooms) { const p = P(k, s, 0.14), y = S[k]![2]; d.draw(p[0], p[1], y, m => { m.box(0, 0, 0.02, 2.6, 3.0, 0.1, T.CREAM); m.box(0, 0, 0.05, 1.9, 2.5, 0.12, T.CHAR); for (const q of [-1, 1]) m.box(q * 0.47, 0.02, 0.12, 0.9, 2.4, 0.04, T.TEAL); m.box(0.12, 1.0, 0.16, 0.05, 0.5, 0.03, T.BRONZE); m.box(0, 2.94, 0.1, 2.4, 0.04, 0.1, T.GLOW, { under: true }); }); const q = P(k, s, 0.24); d.sign(ar, en, q[0], 3.45, q[1], 3.8, 0.62, { yaw: y, icon }); d.pool(...P(k, s, 1.4), 2.4, 0.4); }
  for (const [k, s, n] of ads) poster(d, ...P(k, s, 0.12), S[k]![2], n);
}
/** a light box flat on a wall */
export function poster(d: Draft, u: number, v: number, yaw: number, n: number, w0 = 1.9, h = 2.8, y = 0.9): void { const w = h * (w0 < h ? 0.75 : 1.2), [ar, en, icon, col] = ADS[n % ADS.length]!; d.draw(u, v, yaw, m => { m.box(0, y - 0.06, 0.05, w + 0.14, h + 0.12, 0.12, T.CHAR, { under: true }); }); d.sign(ar, en, u + Math.sin(yaw) * 0.1, y + h / 2, v + Math.cos(yaw) * 0.1, w, h, { yaw, style: "ad", icon, col }); d.pool(u + Math.sin(yaw) * 1.4, v + Math.cos(yaw) * 1.4, 2.2, 0.45); }
/** lamps on their cords in a row, `n` of them `gap` apart along x, down to `y` */
export function lamps(d: Draft, u: number, v: number, yaw: number, n: number, gap: number, top: number, y: number, c: Mat = T.BRONZE, r = 0.24): void { d.draw(u, v, yaw, m => { for (let k = 0; k < n; k++) K.lamp(m, (k - (n - 1) / 2) * gap, top, 0, top - y, c, r); }); }
/** a hoop of light over a place, and what it throws on it */
export function halo(d: Draft, u: number, v: number, r: number, y: number, up: number): void { d.draw(u, v, 0, K.halo(r, up), y); d.pool(u, v, r + 2.2, 0.4); }

export const pal = (seed: number): I.Palette => I.palette(rng(seed));

export function plan(): Draft {
  const d = new Draft(), P = pal(5), r = rng(29);
  land(d, P); security(d, P); duty(d, P); souq(d, P, r); gates(d, P); corridor(d); passportsIn(d); baggage(d, P); between(d);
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
  for (let k = 0; k < n; k++) d.wall(at(k), at(k + 1 === n ? n : k + 1.004), Math.max(hs[k]!, hs[k + 1]!) + 0.25, m, { ...o, s: Math.hypot(b[0] - a[0], b[1] - a[1]) * k / n });
}

function land(d: Draft, P: I.Palette): void {
  const f = FRONT.line, aE = f.near([L.u1, 181]).a, aW = f.near([L.u0, 165]).a, n = 66;
  d.in("land", 0, () => {
    // the floor from the glass back to the wall; two darker ways through it, from the doors to the stairs and from customs to the doors
    d.patch(n, 17, (s, t) => { const p = f.p(aE + (aW - aE) * s), u = L.u1 + (L.u0 - L.u1) * s, k = t, q = f.off(aE + (aW - aE) * s, -0.05); return [q[0] * (1 - k) + u * k, p[1] + (L.back - p[1]) * t] as const; }, T.STONE, true);
    lining(d, 1, shellAt(1, L.u1, 160).t, shellAt(1, L.u0, 160).t, (_u, v) => v < 89.6, 40, 12);
    // (the shell stops short of the wall at the far corner: a level soffit from its edge to it)
    const e0 = shellAt(1, L.u1 + 3, 98).t, e1 = shellAt(1, 72, 90).t; d.patch(14, 2, (s, t) => { const p = under(1, e0 + (e1 - e0) * s, 0.998); return [p[0], Math.min(p[2], 89.5) * t + p[2] * (1 - t), F0 + p[1] - 0.02 - d.y] as const; }, PLASTER, false, { walk: false });
    kerbside(d, aE, aW);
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
        d.portal(`kerb:${i + 1}`, dep ? 7 : -7, 22.6, 2.5, 17);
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
      d.draw(u, v, 0, m => { m.cyl(0, 0, 0, 0.78, 0.74, 0.25, 16, T.BRONZE); m.cyl(0, 0.25, 0, 0.52, 0.42, h * 0.62, 16, PLASTER); m.cyl(0, 0.25 + h * 0.62, 0, 0.42, 0.95, h * 0.24, 16, PLASTER); m.cyl(0, 0.25 + h * 0.86, 0, 0.95, 2.6, h * 0.14 - 0.25, 16, PLASTER); });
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
    for (const [u, v, c] of [[-128, 114.5, T.TEAL_SOFT], [-128, 118.5, T.RUST], [-75, 114.5, T.RUST], [-75, 118.5, T.TEAL_SOFT]] as const) d.put(T.seats(7, c), u, v - 0.75);
    d.screen("arr", -66.5, 7.6 - 1.6, z + 0.35, 6.4, 3.0);
    furnished(d, P);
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
/** how far the paving before the doors goes, m: to the kerb the cars stand at */
export const KERB = 25.4;
/** before the doors: paving in bands down to the kerb, a line of bollards along it, shelters where taxis and cars stop, trolleys, palms, benches, signs over each stop */
function kerbside(d: Draft, aE: number, aW: number): void {
  const f = FRONT.line, n = 60, PAVE = mat("#a59a88", Layer.Paving, 0.12), BAND = mat("#6f665a", Layer.Paving, 0.12), PALE = mat("#c4bbaa", Layer.Marble, 0.3), TACT = mat("#c79a3a", Layer.Plain, 0.1);
  const strip = (q0: number, q1: number, m: Mat, up: number, nv = 1, walk = false): void => d.patch(n, nv, (s, t) => { const q = q0 + (q1 - q0) * t, p = f.off(aE + (aW - aE) * s, -q); return [p[0], p[1], fall(q, p[0]) + up] as const; }, m, true, { walk });
  strip(0.04, KERB, PAVE, 0, 8, true); for (const [a, b] of [[2.6, 3.5], [8.4, 9.3], [14.2, 15.1], [20, 20.9]] as const) strip(a, b, BAND, 0.008); strip(24.1, 24.7, TACT, 0.01); strip(24.95, KERB + 0.1, PALE, 0.02);
  d.patch(n, 1, (s, t) => { const p = f.off(aE + (aW - aE) * s, -KERB - 0.1 - 0.02 * t); return [p[0], p[1], fall(20, p[0]) + 0.02 - 0.6 * t] as const; }, PALE, true, { walk: false });
  for (const a of [aE, aW]) d.patch(8, 1, (s, t) => { const p = f.off(a, -0.04 - (KERB + 0.06) * s); return [p[0], p[1], fall(KERB * s, p[0]) - 0.9 * t] as const; }, PALE, true, { walk: false });
  /** the frame by `u` of the plan, `q` m out: +z out to the road */
  const at = (u: number, q: number, fn: () => void): void => { const a = f.near([u, 166]).a, p = f.off(a, -q), t = f.dir(a); d.at(p[0], p[1], Math.atan2(t[1], -t[0]), fn, fall(q, u)); };
  const door = DOORS.map(k => f.p((f.at[k]! + f.at[k + 1]!) / 2)[0]), clear = (u: number, w: number): boolean => door.every(e => Math.abs(e - u) > w);
  // (none in the way straight to a door)
  for (let u = -146; u < 113; u += 3.4) { const free = (x: number): boolean => DOORS.every(k => Math.abs((f.at[k]! + f.at[k + 1]!) / 2 - f.near([x, 166]).a) > 1.4), x = [0, 0.7, -0.7, 1.4, -1.4, 2.1].map(e => u + e).find(free); if (x !== undefined) at(x, 23.6, () => d.put(K.bollard(), 0, -0.12)); }
  // (between the doors: green, seats, light boxes; nothing before them)
  let k = 0; for (let u = -141; u < 112; u += 9.4) { if (!clear(u, 7.4)) continue; const j = k++; at(u, 12 + (j % 2) * 0.6, () => { if (j % 4 === 0) { d.put(K.tub(1.25), 0, -1.25); d.green("palm", 0, 0, 0.5, 7.2 + (j % 3) * 0.6, u); for (const s of [-1, 1]) d.put(K.block(2.6), s * 3.2, -0.3, 0, { of: "kerbseat" }); } else if (j % 4 === 1) { bed(d, 0, 0, 6.4, 0, GROVE); d.put(K.block(3), 0, 1.2, 0, { of: "kerbseat" }); } else if (j % 4 === 2) { ad(d, -2.4, 0, 0.2 * (j % 3 - 1), j, 2, 2.6); d.put(T.bin3(), 1, -0.2); bed(d, 4, 0, 2.6, 0, LOW); } else bay(d, 0, 0, 0, 9); }); }
  // (where the taxis wait, a shelter with its line; where cars put down, three; the buses)
  for (const [u, w, ar, en, icon] of [[-92, 13, "سيارات الأجرة", "Taxis", "taxi"], [-66, 9, "سيارات الأجرة", "Taxis", "taxi"], [-26, 9, "الحافلات · الفنادق", "Buses · Hotels", "park"], [40, 9, "إنزال الركاب 1", "Drop-off 1", "dep"], [76, 9, "إنزال الركاب 2", "Drop-off 2", "dep"]] as const) at(u, 20, () => { d.put(K.shelter(w), 0, -1, 0, { of: icon === "taxi" ? "taxirank" : "kerbseat" }); d.sign(ar, en, 0, 2.94, 1.12, Math.min(w - 1, 7), 0.56, { icon }); d.sign(ar, en, 0, 2.94, -1.12, Math.min(w - 1, 7), 0.56, { icon, yaw: Math.PI }); d.pool(0, 0.4, 4, 0.8); });
  for (const u of [-112, -47.4, 6, 52, 105]) at(u, 20.6, () => { d.draw(0, 0, 0, m => { m.box(0, 0, 0, 1.5, 3.4, 0.24, T.CHAR); m.box(0, 3.4, 0, 1.56, 0.06, 0.3, T.BRONZE); }); d.block(0, 0, 1.5, 0.3, 3.4); const dep = u > -20; for (const y of [0, Math.PI]) { d.sign(dep ? "المغادرون" : "القادمون", dep ? "Departures" : "Arrivals", 0, 2.9, y ? -0.13 : 0.13, 1.4, 0.34, { yaw: y, icon: dep ? "dep" : "arr" }); d.screen(dep ? "dep" : "arr", 0, 1.7, y ? -0.13 : 0.13, 1.3, 1.7, { yaw: y }); } });
  for (const [u, q, n] of [[-126, 6.6, 1], [-96, 8.4, 0], [-41, 7.4, 1], [18, 7.6, 0], [73, 8, 1], [92, 12, 0], [107, 9, 1]] as const) at(u, q, () => { bed(d, 0, 0, 5.4, 0, n ? GROVE : LOW); for (const z of [1.15, -1.75]) d.put(K.block(3.6), 0, z, 0, { of: "kerbseat" }); });
  at(-104, 17, () => d.put(K.chairs(4), 0, 0, 0)); at(26, 17, () => d.put(K.chairs(4), 0, 0, 0));
}
/** somewhere to sit in the middle of a floor: a rug, seats back to back, green at both ends, a light over it */
function nook(d: Draft, u: number, v: number, yaw: number, c: Mat, n = 4, light = 0): void { d.at(u, v, yaw, () => { const w = n * 0.62 + 4.4; rug(d, 0, 0, w, 4.4, 0, c === T.RUST ? T.TEAL_SOFT : T.RUST); d.put(T.seats(n, c), 0, -0.85, 0, { of: "seat" }); for (const s of [-1, 1]) bed(d, s * (n * 0.31 + 1.25), 0, 2.4, Math.PI / 2, LOW); }); if (light) halo(d, u, v, 2.4, light, 5); else d.pool(u, v, 3.4, 0.5); }
/** what stands between the great things of each hall, wherever a floor was left bare */
function between(d: Draft): void {
  const N = Math.PI / 2, C = [T.RUST, T.TEAL_SOFT, T.SAND];
  d.in("land", 0, () => {
    isle(d, 3.5, 141, T.TEAL_SOFT, "young", 3.4, T.RUST); halo(d, 3.5, 141, 3.4, 6.6, 6); nook(d, -8.4, 132, 0.5, T.RUST, 5); nook(d, -8, 151, -0.3, T.TEAL_SOFT, 5); d.put(K.standing(3), 4, 130.6, 0.2); tub(d, 11.4, 134.6, 1, "young", 3.1);
    for (const s of [-1, 1]) tub(d, -99.5 + s * 8.6, 104.5, 1.1, "palm", 5.6); inlay(d, [[-99.5, 99], [-99.5, 118]], 7, T.DARK_STONE); d.draw(-99.5, 112, 0, K.roundRug(2.9, T.TEAL_SOFT, T.SADU), 0.022);
    nook(d, -110.6, 131.4, 0.2, T.RUST, 5, 6.8); nook(d, -57, 134.6, -0.12, T.TEAL_SOFT, 5, 6.8); isle(d, -39.4, 119, T.RUST, "young", 3.2, T.TEAL_SOFT); d.put(K.standing(3), -69, 130, 0.1); nook(d, -84, 145.6, 0.15, T.SAND, 4); nook(d, -128.6, 131, N, T.TEAL_SOFT, 4); nook(d, -128.6, 106, N, T.RUST, 4); bay(d, -24.4, 119, N, 8);
    nook(d, 97.6, 163.4, -0.2, T.RUST, 5); nook(d, 54.6, 160, -0.15, T.TEAL_SOFT, 4); tub(d, -57, 140.4, 1, "young", 3); ad(d, -93, 131, 0.4, 5);
  });
  d.in("bag", 0, () => { runner(d, -54.4, 71.4, 3.2, 15, T.RUST); rug(d, -28, 78, 7, 5, 0, T.TEAL_SOFT); nook(d, -139.4, 49.2, 0, T.RUST, 5); nook(d, -69, 46.8, 0, T.TEAL_SOFT, 5); nook(d, -97, 46.8, 0, T.RUST, 5); tub(d, -55.4, 60.4, 0.9, "young", 2.7); });
  d.in("immi", 1, () => { runner(d, -99.4, 82.4, 3.2, 13, T.TEAL_SOFT); runner(d, -99.4, 65.6, 3.2, 13, T.RUST); runner(d, -99.4, 48.8, 3.2, 13, T.TEAL_SOFT); tub(d, -65.5, 50.4, 1.1, "young", 3.1); ad(d, -61.6, 57, N, 6); nook(d, -56, 45.6 + 1.6, N, T.RUST, 4); nook(d, -36, 86.4, 0, T.TEAL_SOFT, 6); nook(d, -107.4, 86.2, 0, T.RUST, 4); tub(d, -141, 55.6, 1, "fan", 1.8); d.put(K.standing(2), -121, 46.4, 0); tub(d, -104.6, 47.4, 1, "young", 2.9); nook(d, -41, 72.4, 0, T.SAND, 4); });
  d.in("sec", 1, () => { d.put(K.standing(2), 1.6, 83, N); tub(d, -3.4, 78.4, 0.95, "young", 2.8); nook(d, 105, 50.4, N, T.RUST, 4); tub(d, 67.6, 70, 0.9, "fan", 1.7); });
  d.in("air", 1, () => {
    nook(d, 163.4, -29.4, 0.9, T.RUST, 6); isle(d, 170.6, -37, T.TEAL_SOFT, "palm", 6.4, T.RUST); tub(d, 155.8, -22.2, 1.1, "young", 3.2); nook(d, 159, -110.6, -1.17, C[1]!, 5); nook(d, 197, -33.6, 1.05, C[0]!, 5); nook(d, 133.4, -187.4, -1.28, C[0]!, 5); nook(d, 249, 38, 0.72, C[1]!, 5); nook(d, 164, -51.6, -1.17, C[2]!, 4); nook(d, 187, -11.6, 0.95, C[2]!, 4);
    nook(d, 67.4, -43.6, 0, T.TEAL_SOFT, 6); d.put(K.standing(2), 62.4, -20.6); nook(d, 39.4, -42.6, 0, T.RUST, 4); nook(d, 40, -21.4, 0, T.TEAL_SOFT, 4); nook(d, 95, -45, 0, T.RUST, 4);
  });
}
/** the town's hall made somewhere to be: what stands on its floor between the desks, the doors and the stairs (and the ways between them left free) */
function furnished(d: Draft, P: I.Palette): void {
  const N = Math.PI / 2;
  // the stone: a dark promenade before the shops, one in from each door, a star of it about the stairs' foot
  inlay(d, [[L.u0 + 0.5, 104.2], [-116.5, 104.2]], 5); inlay(d, [[-87.5, 104.2], [-10.5, 104.2]], 5); inlay(d, [[19, 104.2], [L.u1 - 0.5, 104.2]], 5); inlay(d, [[-146, 131], [-40, 131], [-20, 128], [-4, 120]], 4.4); inlay(d, [[18, 163], [8, 146], [1, 122]], 4.6); inlay(d, [[57, 169], [57, 156], [30, 152], [8, 146]], 4.6); inlay(d, [[97, 173], [96, 156], [57, 156]], 4.6); inlay(d, [[-102, 107], [-102, 131]], 7); for (const u of [-124, -84, -44]) inlay(d, [[u, 162], [u, 131]], 4.4);
  rose(d, 3.4, 149.5, 4.2, 0.4);
  // ---- leaving. Between the rows of desks: somewhere to pack again, green, light
  for (const [k, u] of [54.8, 84.8].entries()) { bed(d, u, 116, 6, N, GROVE); d.put(K.standing(2), u, 123, N); ad(d, u, 127.6, 0, k * 3, 2, 2.6); bed(d, u, 133, 6, N, GROVE); d.put(I.bench(P, 2), u - 0.3, 137.6, -N, { of: "seat" }); }
  bed(d, 24.4, 118, 9, N, GROVE); d.put(T.seats(6, T.SAND), 20.5, 121, N, { of: "seat" });
  bed(d, 112.4, 127, 7, N, LOW); d.put(T.seats(5, T.RUST, false), 115.6, 136, -N, { of: "seat" }); d.put(T.seats(5, T.TEAL_SOFT, false), 115.6, 141, -N, { of: "seat" }); d.put(K.standing(1), 109.6, 113, N);
  // (coffee in the middle of it all; the gold draw between the machines)
  d.put(K.coffeeBar(T.TEAL), 31, 143.4, -N, { of: "shop:kiosk1" }); d.sign("قهوة رشفة", "Rashfa Coffee", 26.68, 2.77, 143.4, 5.2, 0.42, { yaw: -N, style: "shop", col: "#f0dcae" }); for (const [u, v] of [[24.4, 140.2], [23.4, 143.6], [24.6, 147]] as const) d.put(I.cafeTable(P, 2, rng(u * 9 + v)), u, v - 0.4, 0.3, { of: "shop:kiosk1" }); rug(d, 24.2, 143.6, 5, 10, 0, T.RUST);
  d.put(K.goldDraw(), 70, 145.2, 0, { of: "gold" }); for (const s of [0, Math.PI]) d.sign("سحب ذهب الديرة", "Deera Gold Draw", 70, 4.05, 146.7 + (s ? -0.1 : 0.12), 4.6, 0.8, { yaw: s, style: "shop", col: "#f3cf6a" });
  isle(d, 43, 150, T.TEAL_SOFT); isle(d, 99, 147, T.RUST, "young", 3.2, T.TEAL_SOFT); isle(d, 32, 164.5, T.SAND, "young", 3.1, T.RUST); isle(d, 80, 164.5, T.TEAL_SOFT, "fig", 3); isle(d, 4, 158, T.RUST, "young", 3.3, T.TEAL_SOFT);
  tub(d, 46.5, 165.5, 1.1, "palm", 6.8); tub(d, 70, 169, 1.1, "palm", 7.2); tub(d, 108.5, 158, 1.1, "palm", 7); tub(d, 87, 171.5, 1.0, "young", 3.4); tub(d, 13, 116, 0.95, "young", 3.2); tub(d, -10.4, 116, 0.95, "young", 3.2);
  bay(d, 40.5, 168.4, 0.12, 9); bay(d, 81, 173.6, 0.22, 9); bay(d, 107.5, 171.5, 0.2, 7); d.put(T.charger(), 38.5, 156.6); d.put(T.charger(), 92, 152.6);
  ad(d, 25.5, 156.5, 0.5, 1); ad(d, 66, 160.5, 0, 6, 2, 2.6); ad(d, 90, 159.5, -0.3, 3); ad(d, 12.5, 151, 0.8, 5); ad(d, 108.6, 150.5, N, 8);
  for (const u of [47, 64.5, 93, 108]) d.put(T.bin3(), u, 143.6 + (u % 3)); for (const [k, u] of [32.8, 48.6, 79.8].entries()) d.put(K.machine(k === 1, k === 1 ? T.TEAL : T.NAVY), u, 98.2, 0, { of: "atm" });
  // (outside the shops: a coffee house's tables, a book barrow, benches)
  for (let k = 0; k < 4; k++) d.put(I.cafeTable(P, 2 + k % 2, rng(k + 60)), 51.5 + k * 3, 100.3 + (k % 2) * 0.5, 0.2 * k, { of: "shop:cafe" }); bed(d, 48.9, 101.6, 3.2, N, LOW); bed(d, 63.8, 101.6, 3.2, N, LOW);
  for (const [u, v] of [[72, 107.6], [98, 107.6]] as const) { d.put(I.bench(P, 2.4), u, v, 0, { of: "seat" }); bed(d, u + 4, v + 0.4, 3.4, 0, LOW); } tub(d, 38, 107.4, 0.8, "fan", 1.7); tub(d, 114, 106.4, 0.9, "young", 3);
  for (const [u, v, r] of [[55, 146, 5], [85, 146, 5], [20, 141, 4.4], [70, 157, 6]] as const) halo(d, u, v, r, 7.4, 6.4);
  // ---- the middle: palms about the dhow, benches to look at it from
  for (const [u, v, h] of [[-42, 144.5, 7.6], [-17.5, 143, 8.2], [-41, 129, 8.4], [-18, 127, 6.6]] as const) tub(d, u, v, 1.35, "palm", h); d.at(-30, 137, 0.42, () => { for (const x of [-4.6, 0, 4.6]) d.put(K.block(3), x, -5.4, Math.PI, { of: "seat" }); for (const x of [-4.6, 0]) d.put(K.block(3), x, 5.4, 0, { of: "seat" }); });
  d.put(K.barrow("pearls", T.TEAL_SOFT), -20, 112.4, 0.2, { of: "cart:pearls" }); d.put(K.barrow("nuts", T.RUST), -31, 111.6, -0.1, { of: "cart:nuts" }); ad(d, -14, 152, 0.2, 2, 2, 2.6); isle(d, -26, 154.5, T.SAND, "young", 3, T.TEAL_SOFT);
  // ---- arriving: seats among green, coffee, the city's own desk, barrows as the old souq's
  d.put(K.coffeeBar(T.WALNUT), -70, 139.6, 0, { of: "shop:kiosk2" }); d.sign("قهوة المجلس", "Majlis Coffee", -70, 2.77, 143.9, 5.2, 0.42, { style: "shop", col: "#e7c27a" }); for (const [k, u] of [-74.4, -71, -67.6].entries()) d.put(I.cafeTable(P, 2 + k % 2, rng(k + 90)), u, 145.6 + (k % 2) * 0.7, 0.4 * k, { of: "shop:kiosk2" }); rug(d, -71, 146.4, 11, 4.6, 0, T.TEAL_SOFT);
  d.put(T.roundDesk(T.SLATS), -112, 138.5, 0, { of: "info2" }); d.sign("زوروا الكويت", "Visit Kuwait", -112, 3.1, 141, 3.6, 0.8, { double: true, icon: "info" }); d.draw(-112, 141, 0, m => { for (const s of [-1, 1]) m.box(s * 1.55, 0, 0, 0.1, 3.5, 0.1, T.CHAR); });
  isle(d, -93, 141, T.TEAL_SOFT); isle(d, -132, 141, T.RUST, "young", 3.2, T.TEAL_SOFT); isle(d, -56, 153, T.TEAL_SOFT, "young", 3.1, T.RUST); isle(d, -133, 156, T.SAND, "fig", 3); isle(d, -65, 111, T.SAND, "fig", 2.9, T.RUST); isle(d, -139, 111, T.TEAL_SOFT, "young", 3, T.RUST);
  bed(d, -128, 121.6, 6.5, 0, GROVE); bed(d, -75, 121.6, 6.5, 0, GROVE); bed(d, -122.6, 116.5, 5, N, LOW); bed(d, -80.4, 116.5, 5, N, LOW);
  tub(d, -112, 153, 1.2, "palm", 7.2); tub(d, -96, 154, 1.2, "palm", 6.6); tub(d, -71, 157, 1.2, "palm", 7); tub(d, -142, 121, 1.1, "palm", 6.4); tub(d, -53, 113, 0.95, "young", 3.2); tub(d, -112.6, 118, 0.9, "young", 2.9); tub(d, -91.4, 118, 0.9, "young", 2.9);
  bay(d, -105, 159, 0, 9); bay(d, -62.5, 160, 0, 9); bay(d, -137, 161, 0, 7); d.put(K.barrow("scarves", T.NAVY), -45, 108.6, 0, { of: "cart:scarves" }); d.put(K.barrow("scent", T.RUST), -140, 132.4, N, { of: "cart:scent" });
  ad(d, -118, 126, 0, 7, 2, 2.6); ad(d, -86, 126, 0, 6, 2, 2.6); ad(d, -76, 151.5, 0.3, 4); ad(d, -118, 150, -0.2, 3); ad(d, -50, 160, 0, 0); d.put(T.charger(), -100, 149.6); d.put(T.charger(), -62, 122.8); for (const [u, v] of [[-80, 134], [-120.6, 133.6], [-48, 143], [-98, 122]] as const) d.put(T.bin3(), u, v);
  for (const [k, u] of [-116.8, -36.2, -68].entries()) d.put(K.machine(k === 2, k === 2 ? T.RUST : T.NAVY), u, 98.2, 0, { of: "atm" });
  for (const [u, v, r] of [[-112, 141, 5], [-71, 144, 5], [-102, 116, 6]] as const) halo(d, u, v, r, 7.2, 6);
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
export const teller = (): I.Item => ({ w: 3.4, d: 1.5, h: 2.4, solid: [{ x: 0, z: 1.2, w: 3.4, d: 0.6, h: 2.3 }], spots: [{ kind: "desk", x: 0, z: 0.5, yaw: 0 }, { kind: "counter", x: 0, z: 2.1, yaw: Math.PI }], draw: m => { m.box(0, 0, 1.2, 3.4, 1.05, 0.5, T.OAK); m.box(0, 1.05, 1.2, 3.45, 0.05, 0.6, T.STEEL, { under: true }); for (const s of [-1, 1]) m.box(s * 1.66, 1.1, 1.2, 0.08, 1.2, 0.08, T.STEEL); m.box(0, 2.25, 1.2, 3.4, 0.1, 0.1, T.STEEL, { under: true }); m.box(-0.8, 1.1, 0.9, 0.44, 0.3, 0.04, T.CHAR); } });

// ---- security, and the passports out ----------------------------------------------------------------------

function security(d: Draft, P: I.Palette): void {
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
    bed(d, 112.1, 66, 7, Math.PI / 2, GROVE);
    const N = Math.PI / 2; bed(d, 9.6, 68, 7, N, GROVE); bed(d, 9.6, 80.6, 6, N, LOW); ad(d, 3.6, 66, 0.4, 7); d.put(K.standing(2), -6, 70, 0); d.put(T.bin3(), -12.4, 74, N); inlay(d, [[-7.5, 89.5], [-7.5, 78], [2, 75.4], [14, 75.4]], 4.4); for (const v of [68.75, 76.75, 84.75]) d.put(K.cased(h, 0.9), 55.6, v - 0.45); d.put(K.chairs(3), -10.8, 63.2, 0);
    // (past the lanes; before the desks; after them)
    inlay(d, [[59.4, 76], [66, 76], [66, 42]], 4.6); tub(d, 61.5, 86.5, 1.1, "young", 3); tub(d, 61.5, 64, 1.1, "young", 3); ad(d, 61.6, 56, N, 5); d.put(K.standing(2), 62.6, 47.6, N); bed(d, 60.4, 39.4, 2.4, 0, LOW); d.put(K.cased(h, 1.0, T.SADU), 80, 61.1); isle(d, 103.5, 74, T.TEAL_SOFT, "young", 2.9, T.RUST); isle(d, 97, 60.5, T.RUST, "young", 2.9, T.TEAL_SOFT); isle(d, 101, 85.5 - 1.2, T.SAND, "fan", 1.9, T.TEAL_SOFT); inlay(d, [[93, 88], [93, 48], [107.5, 40.5], [107.5, 36.4]], 4.8); ad(d, 113.4, 45, N, 1); ad(d, 97, 47, 0.7, 4, 2, 2.6); ad(d, 109, 57.6, 0.3, 0); d.put(T.bin3(), 104, 66.6); for (const v of [44, 60]) poster(d, u1 - 0.14, v, -N, v > 50 ? 2 : 6, 3, 2.6, 1.1);
 d.of = "seat"; d.put(T.seats(5, T.TEAL_SOFT, false), 115.7, 52, -Math.PI / 2); d.put(T.seats(5, T.SAND, false), 115.7, 80, -Math.PI / 2);
  });
}

// ---- duty free ----------------------------------------------------------------------------------------------

/** the shiny way that winds through the shop: from its door to the souq's */
export const PATH = new Line(curve([[107.5, 36], [107, 28], [98, 19], [80, 20], [58, 22], [40, 17], [36, 8], [46, 3], [60, 1], [67, -4]]));
export function curve(p: P2[]): P2[] { const o: P2[] = []; for (let i = 0; i + 1 < p.length; i++) { const a = p[Math.max(0, i - 1)]!, b = p[i]!, c = p[i + 1]!, e = p[Math.min(p.length - 1, i + 2)]!; for (let k = 0; k < 6; k++) { const t = k / 6, f = (q: 0 | 1): number => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - e[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + e[q]) * t * t * t); o.push([f(0), f(1)]); } } o.push(p[p.length - 1]!); return o; }
const TOWERS = [[101.2, 26.8], [29.4, 13], [52, 28.4], [84, 12.6], [70, 28.6], [36.6, 24.4]] as const;
function duty(d: Draft, P: I.Palette): void {
  d.in("duty", 1, () => {
    const h = 4.8, u0 = 16, u1 = L.u1, v0 = -4, v1 = 36, q = rng(77), wood = mat("#b79a72", Layer.Planks, 0.35, 0, Pat.Herringbone);
    d.flat(u0, v0, u1, v1, wood); d.flat(u0, v0, u1, v1, CEIL, { y: h, up: false });
    d.patch(60, 2, (s, t) => { const a = PATH.length * s; return [...PATH.off(a, (t - 0.5) * 4.4), 0.012] as const; }, T.WHITE_STONE, true, { walk: false });
    d.patch(60, 1, (s, t) => { const a = PATH.length * (0.03 + s * 0.94); return [...PATH.off(a, (t - 0.5) * 0.5), h - 0.05] as const; }, T.GLOW, false, { walk: false });
    d.wall([u1, v0], [u1, v1], h, T.OAK); d.wall([u0, v1], [u0, v0], h, T.OAK); d.wall([u1, v1 - 0.15], [u1 - 2.5, v1 - 0.15], h, T.OAK); d.wall([u1 - 13.5, v1 - 0.15], [u0, v1 - 0.15], h, T.OAK);
    d.wall([u0, v0], [u1, v0], h, T.OAK, { gaps: [[51, 11, 3.6]] });
    const clear = (u: number, v: number, m = 3.6): boolean => PATH.near([u, v]).d > m;
    // (over the shelves a dark band with a light along its foot, all round; carpet under the islands, a zone to each kind of goods)
    for (const [a, b] of [[[u1 - 13.5, v1 - 0.45], [u0, v1 - 0.45]], [[u0 + 0.35, v1], [u0 + 0.35, v0]], [[u1 - 0.35, v0], [u1 - 0.35, v1]], [[u0, v0 + 0.4], [51, v0 + 0.4]], [[73, v0 + 0.4], [u1, v0 + 0.4]]] as [P2, P2][]) { d.wall(a, b, 0.9, T.CHAR, { y: 2.42, solid: false }); d.wall(a, b, 0.07, T.GLOW, { y: 2.38, solid: false }); }
    for (const [u, v, w, z, c] of [[30, 25.6, 24, 11, T.RUST], [27, 4.2, 18, 8, T.TEAL], [68, 27.8, 26, 8, T.TEAL], [98, 14.6, 26, 9, T.CHAR], [92, 2.8, 30, 7, T.RUST]] as const) rug(d, u, v, w, z, 0, c, T.SADU);
    // along the walls: scent on the one, sweets, dates and coffee on the other; the brands' names are nobody's
    d.of = "duty"; let k = 0;
    for (let u = u0 + 3; u < u1 - 15; u += 4.4, k++) { if (k % 3 < 2) d.put(I.perfumeCase(P, 3.2), u, v1 - 0.3, Math.PI); else d.put(I.wallShelf(Layer.Pharmacy, 3.4, 2.2, q, T.WALNUT), u, v1 - 0.3, Math.PI); }
    for (let u = u0 + 3; u < 56; u += 4) d.put(I.wallShelf(u < 36 ? Layer.Groceries : Layer.Cans, 3.6, 2.1, q, T.WALNUT), u, v0 + 0.15);
    for (let u = 79; u < u1 - 2; u += 4) d.put(I.wallShelf(Layer.Gadgets, 3.6, 2.1, q, T.CHAR), u, v0 + 0.15);
    for (let v = v0 + 4; v < v1 - 4; v += 4.2) { d.put(I.wallShelf(Layer.Groceries, 3.6, 2.1, q, T.WALNUT), u0 + 0.15, v, Math.PI / 2); d.put(I.wallShelf(Layer.Clothes, 3.6, 2.1, q, T.OAK), u1 - 0.15, v, -Math.PI / 2); }
    // the floor: islands clear of the way through
    for (let i = 0; i < 23; i++) for (let j = 0; j < 9; j++) {
      const u = u0 + 5.6 + i * 4.2 + (j % 2) * 1.6, v = v0 + 4.8 + j * 3.7, z = u < 52 ? 0 : v > 20 ? 1 : 2;
      if (u > u1 - 4 || v > v1 - 5 || !clear(u, v + 0.5, 3.7) || (u > 60 && u < 78 && v < 6) || (u > 40 && u < 56 && v > 4.5 && v < 11.5) || TOWERS.some(t => Math.hypot(t[0] - u, t[1] - v - 0.5) < 3.9)) continue;
      const it = z === 0 ? (q() < 0.5 ? I.gondola(Layer.Groceries, Layer.Cans, 2.6, q, 1.4) : I.displayTable(q, Layer.Produce, 2)) : z === 1 ? (q() < 0.6 ? I.perfumeCase(P, 2.2) : I.displayTable(q, Layer.Pharmacy, 1.8)) : q() < 0.5 ? I.displayTable(q, Layer.Gadgets, 2) : I.gondola(Layer.Weave, q() < 0.5 ? Layer.Pharmacy : Layer.Clothes, 2.6, q, 1.4);
      d.put(it, u, v, q() < 0.5 ? 0 : Math.PI);
    }
    // the tills by the way out; the names overhead
    for (let j = 0; j < 4; j++) d.put(I.till(P, 2.2, T.WALNUT), 52.6 - j * 3.1, 7.4 + (j % 2) * 0.1, 0, { of: "dutytill" });
    for (const [ar, en, u, v] of [["عطور", "Fragrance", 78, 27.5], ["حلويات وتمور", "Sweets & dates", 34, 26.5], ["إلكترونيات", "Electronics", 92, 9], ["قهوة وعود", "Coffee & oud", 26, 9]] as const) { d.sign(ar, en, u, 3.7, v, 5, 0.8, { style: "name", double: true }); d.draw(u, v, 0, m => { for (const s of [-1, 1]) m.box(s * 2, 4.1, 0, 0.03, 0.7, 0.03, T.CHAR); }); }
    d.sign("السوق الحرة", "Kuwait Duty Free", 107.5, 4.2, v1 - 0.4, 8, 0.9, { yaw: Math.PI, style: "name" }); d.sign("إلى البوابات", "To the gates", 67, 4.1, v0 + 0.2, 7, 0.8, { icon: "gate" });
    way(d, 58, 17.6, 0.9, "الصندوق", "Tills", "shop", 3.6, 3.4);
    // (light boxes on the walls over the shelves; lamps low over the islands; a tower of scent where the way bends, sweets heaped at the other)
    for (const [k, u] of [24, 41, 58, 75, 92].entries()) poster(d, u, v1 - 0.32, Math.PI, [1, 5, 0, 8, 3][k]!, 5, 1.5, 3.2); for (const [k, u] of [26, 44, 86, 104].entries()) poster(d, u, v0 + 0.32, 0, [5, 7, 6, 2][k]!, 5, 1.5, 3.2);
    for (let u = u0 + 8; u < u1 - 6; u += 9.6) for (const v of [9.6, 25.6]) if (clear(u, v, 2.6)) lamps(d, u, v, 0, 3, 1.1, h, 2.7, u < 52 ? T.BRONZE : T.CHAR, 0.2);
    for (const [k, [u, v]] of TOWERS.entries()) { d.put(K.tower(k), u, v - 1.1, 0, { of: "duty" }); d.pool(u, v, 3.6, 0.7); } ad(d, 112.6, 31, -0.6, 1); ad(d, 100.8, 32.6, 0.5, 0);
  });
}

// ---- the souq and the food court ------------------------------------------------------------------------------

function souq(d: Draft, P: I.Palette, r: () => number): void {
  const pier = pierInner(), N2 = Math.PI / 2;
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
    for (const u of [92, 116, 140]) { bed(d, u, -32.6 + 0.55, 8, 0, GROVE); d.of = "seat"; d.put(T.seats(8, u % 3 ? T.TEAL_SOFT : T.RUST), u, -36.6); d.put(T.seats(8, u % 3 ? T.SAND : T.TEAL_SOFT), u, -29.6); }
    d.of = ""; d.put(T.welcome(), 75, -33, 0, { of: "welcome2" }); d.draw(75, -33.4, 0, m => { m.box(0, 0, 0, 4, 2.6, 0.14, T.SADU); m.box(0, 2.6, 0, 4.2, 0.7, 0.2, T.WALNUT); }); d.block(75, -33.4, 4.2, 0.3, 3.3); d.sign("ضيافة كويتية", "Kuwaiti welcome", 75, 2.95, -33.28, 3.8, 0.55, { style: "name" });
    for (let u = 44; u < 150; u += 13) d.draw(u, -32, 0, m => { for (let k = 0; k < 7; k++) { const a = (k - 3.5) * 2.2, b = a + 2.2, y = (x: number): number => 1.5 * (x / 7.7) ** 2; m.quad([-0.9, y(b), b], [0.9, y(b), b], [0.9, y(a), a], [-0.9, y(a), a], T.SADU, [0, b, 1.8, b, 1.8, a, 0, a]); m.quad([0.9, y(b), b], [-0.9, y(b), b], [-0.9, y(a), a], [0.9, y(a), a], T.SADU, [0, b, 1.8, b, 1.8, a, 0, a]); } }, 6.2);
    // (the west end: barrows under the tents, as in the old souq, lanterns over them)
    for (const [k, u, v, y, c] of [["nuts", 49, -24.6, 0, T.RUST], ["scarves", 57.4, -25.4, 0.12, T.NAVY], ["pearls", 48, -38.6, Math.PI, T.TEAL_SOFT], ["scent", 56.6, -39.4, 3.0, T.RUST]] as const) { d.put(K.barrow(k, c), u, v - 0.75 * Math.cos(y), y, { of: `cart:${k}2` }); d.pool(u, v, 2.8, 0.6); } isle(d, 65.5, -32, T.RUST, "young", 3.4, T.TEAL_SOFT); isle(d, 41, -32, T.TEAL_SOFT, "young", 3.3, T.RUST); rug(d, 53, -32, 16, 5, 0, T.RUST);
    for (const u of [44, 57, 70, 83, 96, 109, 122, 135, 148]) for (const v of [-25.8, -39.4]) lamps(d, u, v, 0, 4, 1.4, h, 3.9 + (u % 3) * 0.2, u % 2 ? T.BRONZE : T.GOLD, 0.26);
    for (const u of [82, 104, 128, 150]) { tub(d, u, -46.6, 1.05, "palm", 5.8); tub(d, u + 5, -17.6, 0.85, "young", 3); } inlay(d, [[34.8, -21.6], [158, -21.6]], 4.4); inlay(d, [[34.8, -42], [146, -42]], 4.4); inlay(d, [[67, -14.2], [67, -26]], 4.4, T.WHITE_STONE); ad(d, 77, -40.6, 0.2, 7, 2, 2.6); ad(d, 104, -40.4, 0, 1, 2, 2.6); ad(d, 78, -20, N2, 5); ad(d, 133, -20.4, 0, 0, 2, 2.6); d.put(K.standing(2), 116, -44.8); d.put(K.machine(true, T.RUST), 154.8, -14.3 - 0.2, Math.PI, { of: "atm" }); d.put(K.loungers(4, T.SAND), 128, -33.4, 0, { of: "seat" }); d.put(K.loungers(4, T.TEAL_SOFT), 104, -33.4, 0, { of: "seat" });
    totem(d, 84, -24, "dep"); totem(d, 128, -40, "dep"); d.put(T.charger(), 104, -22); d.put(T.charger(), 128, -26); d.put(T.bin3(), 86, -43); d.put(T.bin3(), 148, -24);
    way(d, 100, -20, Math.PI / 2, "البوابات 29–32", "Gates 29–32", "gate", 4.4); way(d, 152, -32, Math.PI / 2, "البوابات 29 · 30 ← → 31 · 32", "Gates 29 · 30  → 31 · 32 ←", "gate", 4.4, 8); way(d, 89, -46, 0, "المطاعم", "Food court", "food", 4.2, 5);
  });
}
function foodcourt(d: Draft, P: I.Palette, r: () => number, H: number): void {
  const u0 = 56, u1 = 122, v0 = -86, v1 = -50, h = 6.4, N3 = Math.PI / 2;
  d.flat(u0, v0, u1, v1, DARK_TILE); d.flat(u0, v0, u1, v1, CEIL, { y: h, up: false }); d.wall([u0, v1], [u1, v1], H - h, T.TEAL, { y: h, back: T.TEAL });
  d.wall([u0, v1], [u0, v0], h, T.SLATS); d.wall([u1, v0], [u1, v1], h, T.SLATS); d.wall([u0, v0], [u0, v0 - 5], 4, PALE_TILE); d.wall([u1, v0 - 5], [u1, v0], 4, PALE_TILE); d.wall([u0, v0 - 5], [u1, v0 - 5], h, PALE_TILE); d.flat(u0, v0 - 5, u1, v0, PALE_TILE); d.flat(u0, v0 - 5, u1, v0, CEIL, { y: 4, up: false }); d.wall([u0, v0], [u1, v0], h - 4, T.OAK, { y: 4, solid: false });
  const kitchens: [string, string, string, Layer][] = [["تنور الديرة", "Tannour Al Deera", "#d9765a", Layer.Produce], ["مجبوس", "Machboos House", "#e2b65a", Layer.Produce], ["بحر وشبك", "Bahar & Shabak · Fish", "#5fa8b0", Layer.Cans], ["برجر المطار", "Runway Burger", "#c8322b", Layer.Drinks], ["نودلز الشرق", "Eastern Noodle", "#8fbf9a", Layer.Produce], ["حلا", "Hala Sweets", "#e59ab0", Layer.Groceries]];
  for (const [k, [ar, en, c, l]] of kitchens.entries()) d.at(u0 + 5.5 + k * 11, v0, 0, () => { d.put(I.counter(P, 9, { glass: l, stone: mat(c, Layer.Plain, 0.4) }), 0, -2.6, 0, { of: `food:${k}` }); d.sign(ar, en, 0, 4.6, 0.12, 7.4, 0.95, { style: "shop", col: c }); d.draw(-3 + (k % 3), -4.95, 0, m => { I.picture(m, PIC.menu, 0, 2.2, 0.02, 2.4, 1.3, 0.55); I.picture(m, PIC.menu, 2.8, 2.2, 0.02, 2.4, 1.3, 0.55); }); if (k) { d.wall([-5.5, -5], [-5.5, 0], 4, T.OAK, { back: T.OAK }); } d.draw(3, -4.9, 0, m => m.box(0, 0, 0.35, 5, 0.9, 0.6, T.STEEL)); });
  d.of = "food";
  // (rows of tables, every third place in them a long one that's shared; booths along the walls; lamps low over them)
  const MID_ = (x: number, z: number): boolean => Math.abs(x - 32.5) < 6 && z > 15; for (let j = 0; j < 6; j++) for (let i = 0; i < 12; i++) {
    const x = 6.6 + i * 4.8 + (j % 2) * 0.5, z = 5.6 + j * 4.75; if (MID_(x, z)) continue; const long = (i + j * 2) % 4 === 1, y = 2.62 + (i % 3) * 0.12;
    if (long) { d.put(K.longtable(3.2, [T.RUST, T.TEAL_SOFT, T.SAND][(i + j) % 3]!), u0 + x, v0 + z, 0); d.draw(u0 + x, v0 + z + 0.95, 0, m => { for (const s of m.lite ? [0] : [-0.8, 0.8]) K.lamp(m, s, h, 0, h - y, T.BRONZE, 0.25); }); }
    else { d.put(I.cafeTable(P, 2 + Math.floor(r() * 3), r), u0 + x + (r() - 0.5) * 0.5, v0 + z + r() * 0.4, (r() - 0.5) * 0.4); if ((i + j) % 2) d.draw(u0 + x, v0 + z + 1, 0, m => { if (!m.lite) K.lamp(m, 0, h, 0, h - y, i % 2 ? T.BRONZE : T.RUST, 0.27); }); }
  }
  for (const z of [6.4, 8.6, 13.8, 16, 23.2, 25.2, 30.6]) if (Math.abs(z - 27) > 1.4) { d.put(K.booth(z % 4 < 2 ? T.RUST : T.TEAL_SOFT), u0 + 0.15, v0 + z, N3); d.put(K.booth(z % 4 < 2 ? T.TEAL_SOFT : T.RUST), u1 - 0.15, v0 + z, -N3); }
  bed(d, u0 + 32.5, v0 + 23, 7, 0, GROVE); bed(d, u0 + 32.5, v0 + 32.2, 7, 0, GROVE);
  for (const x of [15, 49]) for (const z of [8.9, 18.4]) bed(d, u0 + x, v0 + z, 3.4, 0, LOW); for (const [x, z] of [[0.35, 11], [0.35, 27]] as const) { d.put(K.trayback(), u0 + x, v0 + z, N3); d.put(K.trayback(), u1 - x, v0 + z, -N3); } for (const [k, z] of [14.6, 23.4, 31].entries()) { poster(d, u0 + 0.14, v0 + z, N3, k + 2, 3, 2.4, 1.6); poster(d, u1 - 0.14, v0 + z, -N3, k + 5, 3, 2.4, 1.6); } d.put(K.standing(2), u0 + 32.5, v0 + 28); rug(d, u0 + 32.5, v0 + 27.6, 9, 14, 0, T.TEAL_SOFT); tub(d, u0 + 2, v1 - 1.6, 1, "young", 3.2); tub(d, u1 - 2, v1 - 1.6, 1, "young", 3.2); d.put(T.bin3(), u0 + 0.2, v0 + 19.6, N3); d.put(T.bin3(), u1 - 0.2, v0 + 19.6, -N3);
}

// ---- the gates --------------------------------------------------------------------------------------------------

function pierInner(): Line { const p: P2[] = []; for (let a = PIER.a0; a <= PIER.a1; a += 8) p.push(GATES.line.off(a, PIER.deep)); return new Line(p); }
/** where the gates' hall's inner wall is at a height on the plan */
function innerAt(l: Line, v: number): number { for (let k = 1; k < l.pts.length; k++) { const a = l.pts[k - 1]!, b = l.pts[k]!; if ((a[1] - v) * (b[1] - v) <= 0) return a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1] || 1); } return l.pts[0]![0]; }

function gates(d: Draft, P: I.Palette): void {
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
    for (const a of [470, 538, 562, 586, 604, 668, 690]) at(a, 31.9, () => bed(d, 0, 0, 5, 0, GROVE));
    // by the glass: loungers to watch the planes from, a long bar to work at; round seats under palms, light boxes, what's on between the gates
    const clear = (a: number, w: number): boolean => a - w > a0 + 2 && a + w < a1 - 2 && GATE_AT.every(g => Math.abs(g.a - a) > w + 8.6 || a < g.a && g.a - a > w + 3.4);
    for (let a = a0 + 8, k = 0; a < a1 - 6; a += 5.4) if (clear(a, 2.4)) { const j = k++; at(a, 0, () => { if (j % 5 === 2) d.put(K.workbar(4.6), 0, -1.1, Math.PI); else if (j % 5 === 4) bed(d, 0, -2.6, 3.6, 0, LOW); else d.put(K.loungers(4, [T.TEAL_SOFT, T.RUST, T.SAND][j % 3]!), 0, -5.2, 0, { of: "seat" }); }); }
    for (const [a, q, c] of [[425, 38.6, T.RUST], [503, 38.6, T.TEAL_SOFT], [550, 25.6, T.SAND], [592, 25, T.RUST], [636, 39, T.TEAL_SOFT], [676, 38.4, T.RUST]] as const) at(a, q, () => isle(d, 0, 0, c, "young", 3.1, c === T.RUST ? T.TEAL_SOFT : T.RUST)); for (const [k, a] of [433, 484, 522, 572, 618, 662].entries()) at(a, 24.2, () => ad(d, 0, 0, Math.PI / 2, k + 1, 2, 2.6)); for (const a of [456, 566, 612]) at(a, 25, () => tub(d, 0, 0, 1.15, "palm", 7)); for (const a of [447, 581, 645]) at(a, 40, () => tub(d, 0, 0, 0.95, "young", 3.1));
    for (const a of [414, 440, 492, 514, 576, 598, 652, 680]) {
      const p = f.off(a, 27), h = roofOver(0, p[0], p[1]) + F0 - U + 0.3;
      at(a, 27, () => { d.draw(0, 0, 0, m => { m.cyl(0, 0, 0, 0.62, 0.58, 0.22, 16, T.BRONZE); m.cyl(0, 0.22, 0, 0.42, 0.34, h * 0.58, 16, PLASTER); m.cyl(0, 0.22 + h * 0.58, 0, 0.34, 0.8, h * 0.26, 16, PLASTER); m.cyl(0, 0.22 + h * 0.84, 0, 0.8, 2.4, h * 0.16 - 0.22, 16, PLASTER); }); d.block(0, 0, 0.9, 0.9, 5); });
    }
    totemAt(at, d, 545, 26); totemAt(at, d, 670, 26);
  });
}
function totemAt(at: (a: number, q: number, f: () => void) => void, d: Draft, a: number, q: number): void { at(a, q, () => { d.at(0, 0, Math.PI / 2, () => totem(d, 0, 0, "dep")); }); }

// ---- the way in from the planes --------------------------------------------------------------------------------

/** the arrivals' corridor: along the west glass, then across to the passport hall */
export const WAY_IN = { a0: WEST.line.near([-158, -64]).a, a1: WEST.line.near([-222, 2]).a, wide: 13 } as const;
function corridor(d: Draft): void {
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
    // (a dark way down the middle of the stone, on along the straight to the passports)
    { const P: P2[] = []; for (let k = 0; k <= 12; k++) P.push(f.off(a1 - 5 + (a0 - 2 - a1 + 5) * k / 12, 5.6)); inlay(d, P, 2.6); inlay(d, [leg(0.06, 0.42), leg(0.98, 0.42)], 2.6); }
    const m1 = f.off((a0 + a1) / 2, 6.5), t = f.dir((a0 + a1) / 2);
    d.at(m1[0], m1[1], Math.atan2(-t[0], -t[1]), () => { d.sign("القادمون · استلام الحقائب", "Arrivals · Baggage reclaim", 0, 3.9, 0, 7, 0.9, { icon: "arr", double: true }); d.of = "seat"; d.put(T.seats(5, T.TEAL_SOFT, false), 5.6, 16, -Math.PI / 2); bed(d, 5.35, -14, 5, Math.PI / 2, LOW); });
    for (const [k, t] of [0.12, 0.3, 0.48, 0.66, 0.84].entries()) { const A2 = a0 + (a1 - a0) * t, p2 = f.off(A2, 2.2), t2 = f.dir(A2); d.at(p2[0], p2[1], Math.atan2(t2[1], -t2[0]), () => { if (k % 2) d.put(K.loungers(4, T.SAND), 0, -1.4, 0, { of: "seat" }); else bed(d, 0, 0.4, 5.4, 0, LOW); }); const w2 = f.off(A2 + 5, W - 0.16); const g2 = f.off(A2 + 5, 0); poster(d, w2[0], w2[1], Math.atan2(g2[0] - w2[0], g2[1] - w2[1]), k + 3, 3, 2.7, 1); }
    // a moving walk along the glass, and one across
    const A = a0 + 12, B = a1 - 16, k2 = 5; for (let k = 0; k < k2; k++) d.mover(f.off(B + (A - B) * k / k2, 9.4), f.off(B + (A - B) * (k + 1) / k2, 9.4), U, U, 1.2, 1);
    for (let k = 0; k < 4; k++) d.mover(leg(0.2 + 0.15 * k, 0.76), leg(0.35 + 0.15 * k, 0.76), U, U, 1.2, 1);
  });
}

// ---- the passports in, and down to the bags -----------------------------------------------------------------------

function passportsIn(d: Draft): void {
  d.in("immi", 1, () => {
    const u0 = L.u0, u1 = -20, v0 = 38, v1 = 97.5, h = 5, hole = [-46.5, -30, 52, 63] as const;
    for (const [a, b, c, e] of [[u0, v0, hole[0], v1], [hole[0], v0, u1, hole[2]], [hole[0], hole[3], u1, v1], [hole[1], hole[2], u1, hole[3]]] as const) d.flat(a, b, c, e, T.STONE);
    d.flat(u0, v0, u1, v1, COFFER, { y: h, up: false });
    d.wall([u0, v0], [u1, v0], h, T.CREAM); d.wall([u1, v0], [u1, v1], h, T.SLATS); d.wall([u1, v1], [u0, v1], h, T.CREAM); d.wall([u0, v1], [u0, v0], h, T.SLATS, { gaps: [[v1 - 47, 13, 3.6]] });
    fleetSmall(d, -120, v1 - 0.2); dressed(d, [u0, v0], [-78.2, v0], [9, 21, 33, 45, 57], 1); dressed(d, [-77.8, v0], [u1, v0], [8, 20, 34, 47], 2); dressed(d, [u1, v1], [-48.2, v1], [6, 17], 0); dressed(d, [-51.8, v1], [-77.8, v1], [7, 18], 3);
    const N = Math.PI / 2; snake(d, "in:gcc", -88, 42.5, -1, 1, 13, 4, 1.4, "in:a"); snake(d, "in:res", -88, 60, -1, 1, 13, 4, 1.4, "in:b"); snake(d, "in:visit", -88, 77.5, -1, 1, 13, 4, 1.4, "in:c");
    for (let k = 0; k < 13; k++) { const v = 41 + k * 4; d.put(T.booth(k < 4 ? T.GOLD : k < 9 ? T.TEAL : T.RUST), -78, v, 0, { of: k < 4 ? "in:a" : k < 9 ? "in:b" : "in:c" }); d.sign(`${k + 1}`, "", -79.4, 2.85, v + 2.9, 0.7, 0.55, { yaw: -Math.PI / 2, style: "small", double: true }); }
    d.wall([-78, 93.4], [-78, v1], 2.5, T.CREAM, { back: T.CREAM }); d.wall([-78, v0], [-78, 41], 2.5, T.CREAM, { back: T.CREAM });
    for (const [ar, en, v] of [["مواطنو مجلس التعاون", "GCC citizens", 49], ["المقيمون", "Residents", 66.5], ["الزوار", "Visitors", 84]] as const) d.sign(ar, en, -86, 3.8, v, 6, 0.95, { yaw: -Math.PI / 2, icon: "pass", double: true });
    // visas: a counter along the north wall's end, seats before it
    for (let k = 0; k < 4; k++) d.put(teller(), -134 + k * 4.2, v1 - 0.6, Math.PI, { of: "visa" }); d.sign("تأشيرة عند الوصول", "Visa on arrival", -127.7, 3.4, v1 - 0.3, 9, 0.9, { yaw: Math.PI, icon: "pass" });
    d.of = "seat"; for (const u of [-138, -130, -122]) d.put(T.seats(7, T.TEAL_SOFT), u, 84); 
    core(d, -131, 60.5, -108, 78, h, [["دورات المياه", "Washrooms", "info", 0, 6], ["غرفة الأم والطفل", "Baby care", "info", 0, 14], ["الإسعافات الأولية", "First aid", "info", 2, 12]], [[0, [10, 19.5]], [1, [4, 13.4]], [3, [8.8]], [2, [6, 18]]], [[1, 8.7, 6], [3, 4, 0], [3, 13.6, 7], [0, 1.8, 2], [2, 2, 5]]);
    inlay(d, [[-149, 47], [-104, 47], [-99.5, 51], [-99.5, 88]], 5.6); inlay(d, [[-70, 40], [-70, 58], [-48, 58]], 5.2);
    for (const v of [57.8, 75.2]) { d.put(K.cased(h, 1.0, T.SADU), -103, v - 0.5); d.put(K.cased(h, 1.0, T.SADU), -73, v - 0.5); } d.put(K.standing(2), -137, 67, N); d.put(K.standing(2), -137, 73.5, N); for (const u of [-143, -134, -125]) d.at(u, 40.2, 0, () => bed(d, 0, 0, 6, 0, LOW)); d.put(T.seats(7, T.RUST), -115, 53.2, 0, { of: "seat" }); d.put(T.seats(7, T.TEAL_SOFT), -115, 56.2, 0, { of: "seat" });
    tub(d, -146, 60, 0.95, "young", 2.9); tub(d, -146, 80, 0.95, "young", 3); ad(d, -145.6, 70, N, 3); d.put(T.bin3(), -147.6, 64, N); for (const v of [39.6, 58.2, 75.6, 93.6]) tub(d, -90.4, v, 0.7, "fan", 1.5);
    core(d, -69, 66, -55, 84, h, [["دورات المياه", "Washrooms", "info", 0, 7], ["الصرافة", "Exchange", "info", 3, 5]], [[3, [12]], [1, [4, 14]], [2, [7]]], [[1, 9, 1], [3, 16, 3]]); isle(d, -29, 74, T.TEAL_SOFT, "young", 2.9, T.RUST); isle(d, -36, 44.5, T.RUST, "young", 2.9, T.TEAL_SOFT); isle(d, -61, 91, T.SAND, "fan", 1.9, T.TEAL_SOFT); bed(d, -49.4, 74, 8, N, LOW); tub(d, -25, 91, 1, "young", 3); tub(d, -56, 41.5, 1, "young", 3); ad(d, -46, 87, 0.5, 8); d.put(T.bin3(), -53.4, 86); rug(d, -128, 84.4, 26, 6, 0, T.TEAL_SOFT);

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
function baggage(d: Draft, P: I.Palette): void {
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
    for (const [u, v] of [[-34, 66.5], [-34, 68], [-146, 56], [-146, 57.5]] as const) d.put(T.trolleys(10), u, v); 
    const N = Math.PI / 2; for (const b of BELTS) { d.flat(b.u - 6.2, b.v - 17, b.u + 6.2, b.v + 17, T.DARK_STONE, { y: 0.01, walk: false }); for (const s of [-1, 1]) { d.flat(b.u + s * 6.2 - 0.05, b.v - 17, b.u + s * 6.2 + 0.05, b.v + 17, T.BRONZE, { y: 0.014, walk: false }); d.flat(b.u - 6.2, b.v + s * 17 - 0.05, b.u + 6.2, b.v + s * 17 + 0.05, T.BRONZE, { y: 0.014, walk: false }); } }
    core(d, -150, 61, -133, 80, h, [["دورات المياه", "Washrooms", "info", 3, 5], ["مصلى", "Prayer room", "info", 3, 14]], [[3, [9.6]], [0, [5, 12]], [2, [5, 12]]], [[0, 8.6, 6], [2, 8.6, 2], [3, 1.4, 4], [3, 17.6, 7]]);
    for (const u of [-76, -104, -48, -128]) for (const v of [50.4, 85.4]) if (u !== -104 || v < 80) d.put(K.cased(h, 0.9, v < 60 ? T.SADU : T.SLATS), u, v - 0.45);
    for (const u of [-76, -104]) { bed(d, u, 68, 4.4, N, GROVE); ad(d, u, 54.4, 0, u > -80 ? 1 : 8); ad(d, u, 81.6, 0, u > -80 ? 5 : 3); }
    for (const [k, u] of [-141, -126, -113, -98, -85, -72].entries()) { if (k % 2) poster(d, u, v0 + 0.14, 0, k + 1, 3.2, 2.6, 1.1); else { bed(d, u, v0 + 1.4, 5.4, 0, LOW); poster(d, u, v0 + 0.14, 0, k + 3); } } for (const u of [-119.5, -91.5]) d.put(T.seats(7, T.SAND, false), u, v0 + 0.3, 0, { of: "seat" });
    isle(d, -42, 45, T.TEAL_SOFT, "young", 2.9, T.RUST); isle(d, -37, 79, T.RUST, "young", 2.9, T.TEAL_SOFT); isle(d, -124, 88 - 2.2, T.SAND, "fan", 1.8, T.RUST); d.put(T.trolleys(9), -49.5, 71, N); bay(d, -52, 47.6, N, 8); d.put(T.charger(), -86, 86.6); d.put(T.bin3(), -76, 88.6, Math.PI); d.put(T.bin3(), -126, 58, 0); d.put(K.wet(), -96, 59); d.put(K.chairs(3), -24, 41.4, 0); tub(d, -23.5, 67, 0.9, "young", 2.9); tub(d, -23.5, 87.5, 0.9, "young", 2.9);
    inlay(d, [[-48, 57.5], [-53.4, 57.5], [-53.4, 87], [-94, 87]], 3.4, T.WHITE_STONE);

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
