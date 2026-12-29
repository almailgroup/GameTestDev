/**
 * The rooms diwaniyas are held in: which taste a house's own goes by (../diwaniyas/keepers.ts says its sort), and
 * how each sort is set out: seats all round and the middle open, so that whoever comes in can go round and greet
 * everybody; the coffee made by the door; something of the family's own at the end you look at. Two of a sort
 * still differ in who the family are (./homes.ts), their seats, cloths and carpets, their ceiling and lamps, and what's
 * on the walls: everything goes by the house's number, the same each time.
 */
import type { P2 } from "../blocks/mesh";
import { Layer } from "../blocks/textures";
import type { Keeper, Sort } from "../diwaniyas/keepers";
import { areaOf } from "./poly";
import * as G from "./gathered";
import { Ceil, homeOf, type Hang, type Home, type LampKind, type Who } from "./homes";
import * as I from "./items";
import type { Item } from "./items";
import { mat, Pat, pic, type Mat, type Mesher } from "./mesher";
import * as X from "./pieces";
import { overhead, panels, stony, type Face, type Fit } from "./furnish";

const WHO: Record<Sort, readonly Who[]> = {
  sadu: ["heritage"], grand: ["salon", "hotel", "salon"], young: ["bachelor", "modern", "student"], books: ["scholar", "scholar", "hotel"], sea: ["coast", "heritage", "coast"],
  hunt: ["heritage", "bachelor"], oud: ["oldflat", "heritage", "green"], club: ["student", "bachelor", "family"], elders: ["oldflat", "plain", "heritage"], tent: ["heritage"],
};
const HERS: readonly Who[] = ["bride", "green", "salon", "coast"];
/** The home a diwaniya's room is done up as: its family's taste, by its sort. */
export function gatherHome(k: Keeper): Home {
  const l = k.women ? HERS : WHO[k.sort], h = homeOf(k.seed, l[k.seed % l.length]!, k.seed % 5);
  // (what's on: the match, wherever it's the young ones')
  if (k.sort === "young" || k.sort === "club") h.pal.show = k.seed % 4 === 3 ? 4 : 0;
  return h;
}

const weave = (c: string): Mat => mat(c, Layer.Weave), wash = (c: string): Mat => mat(c, Layer.Stucco);
const BLACK_WOOL = weave("#1c1916"), CREAM = weave("#e0d3b6"), MAROON = weave("#6d231f"), GOLD = mat("#c9a24a", Layer.Plain, 0.85);
const pick = <T>(k: number, l: readonly T[]): T => l[k % l.length]!;
/** the room left all round what stands in the middle, m: somebody goes past with a pot in his hand */
const ROUND = 0.62;

/** a band of cloth, or of carved plaster, all the way round, broken for the doors and windows */
function frieze(F: Fit, y: number, h: number, c: Mat, edge: Mat | null): void {
  for (const f of F.f.shape.faces) {
    if (f.kind === "open") continue;
    const cut = [...f.doors.filter(d => d.h > y).map(d => [d.t0 - 0.1, d.t1 + 0.1]), ...f.windows.filter(w => w.y1 > y - 0.05 && w.y0 < y + h + 0.05).map(w => [w.t0 - 0.12, w.t1 + 0.12])].sort((a, b) => a[0]! - b[0]!);
    let t = 0;
    const put = (a: number, b: number): void => { if (b - a > 0.15) F.f.extras.push(m => m.at(f.a[0] + f.ux * (a + b) / 2 + f.nx * 0.007, 0, f.a[1] + f.uz * (a + b) / 2 + f.nz * 0.007, Math.atan2(f.nx, f.nz), () => { const w = b - a; m.quad([-w / 2, y, 0], [w / 2, y, 0], [w / 2, y + h, 0], [-w / 2, y + h, 0], c, [a, 0.03, b, 0.03, b, 0.03 + h, a, 0.03 + h]); if (edge) for (const e of [y - 0.018, y + h]) m.box(0, e, 0.004, w, 0.02, 0.014, edge, { under: true }); })); };
    for (const [a, b] of cut) { put(t, Math.min(f.len, a!)); t = Math.max(t, b!); }
    put(t, f.len);
  }
}
/** cloth slung under the ceiling as in a tent, in widths, from its middle down to the walls (a square room's only) */
function slung(F: Fit, a: Mat, b: Mat): boolean {
  const { f } = F, { b: B } = f, w = B.x1 - B.x0, d = B.z1 - B.z0;
  if (Math.abs(areaOf(f.shape.pts) - w * d) > 1.2) return false;
  const along = w > d, L = Math.max(w, d), S = Math.min(w, d), n = Math.round(L / (F.lite ? 1.1 : 0.62)), q = F.lite ? 3 : 6, Y = f.ceil;
  f.extras.push(m => m.at((B.x0 + B.x1) / 2, 0, (B.z0 + B.z1) / 2, along ? 0 : Math.PI / 2, () => {
    const at = (s: number): number => Y - 0.04 - 0.34 * Math.pow(Math.abs(s), 1.6), sag = 0.07;
    for (let k = 0; k < n; k++) for (let j = -q; j < q; j++) {
      const x0 = -L / 2 + k * L / n, x1 = x0 + L / n, xm = (x0 + x1) / 2, z0 = j / q * S / 2, z1 = (j + 1) / q * S / 2, y0 = at(j / q), y1 = at((j + 1) / q), c = k % 2 ? a : b;
      // (each width hangs a little between its seams)
      m.quad([x0, y0, z0], [xm, y0 - sag, z0], [xm, y1 - sag, z1], [x0, y1, z1], c, [0, z0, 0.3, z0, 0.3, z1, 0, z1]); m.quad([xm, y0 - sag, z0], [x1, y0, z0], [x1, y1, z1], [xm, y1 - sag, z1], c, [0.3, z0, 0.6, z0, 0.6, z1, 0.3, z1]);
    }
    for (const s of [-1, 1]) m.box(0, at(1) - 0.16, s * (S / 2 - 0.012), L, 0.2, 0.016, pic(Layer.Sadu), { under: true }); for (const s of [-1, 1]) m.box(s * (L / 2 - 0.012), at(1) - 0.16, 0, 0.016, 0.2, S, pic(Layer.Sadu), { under: true });
    // (the ends shut, under the ceiling's edge)
    for (const s of [-1, 1]) for (let j = -q; j < q; j++) { const z0 = j / q * S / 2, z1 = (j + 1) / q * S / 2, p = [[s * (L / 2 - 0.01), at(1), z0], [s * (L / 2 - 0.01), at(1), z1], [s * (L / 2 - 0.01), at((j + 1) / q), z1], [s * (L / 2 - 0.01), at(j / q), z0]] as [number, number, number][]; if (s < 0) p.reverse(); m.quad(p[0]!, p[1]!, p[2]!, p[3]!, b); }
  }));
  return true;
}

/** Set out the room for the house's evenings. */
export function gathering(F: Fit, k: Keeper, plainly = false): void {
  const { f, out, room, home, P, r, lite, A, short, long, longYaw, away, facing, bare } = F, sh = f.shape, s = k.seed, v = s >>> 3, sort = k.sort, ART = [4, 5, 7, 16, 17, 18, 23], who = home.who;
  const c = Math.cos(longYaw), n = -Math.sin(longYaw), at = (t: number, o = 0): P2 => [f.mid[0] + c * t - n * o, f.mid[1] + n * t + c * o];
  const seen = (q: Face, t: number): number => facing(q) * 4 - q.windows.length * 2.5 - Math.abs(t - q.len / 2) - q.doors.length * 2;
  const by = (q: Face, t: number): number => -away(q) * 2 - Math.min(t, q.len - t) * 0.6 - facing(q) * 2;
  const sadu = pick(v, G.SADUS), rug = sort === "sadu" || sort === "hunt" ? pick(v >> 2, [sadu, pic(Layer.Rug), sadu]) : home.rug;
  let shown: { f: Face; t: number } | null = null;

  // ---- its walls, what's at the end of it ---------------------------------------------------------------------
  out.wall = home.wall; if (stony(home.floor) && v % 3) out.border = { m: home.band, in: 0.95 };
  /** something else worth its place on the floor: before the seats where there's room for both, else in whatever they've left */
  const more: (() => unknown)[] = [], also = (g: () => unknown): void => { if (A > 37) g(); else more.push(g); };
  const seat = (): void => {
    // (all round, the far end first; whatever of a wall's left)
    const faces = [...sh.faces].filter(q => q.kind !== "open").sort((a, b) => (away(b) + b.len * 0.4) - (away(a) + a.len * 0.4));
    let low = true, depth = 0.86, min = 0.9, max = 3.5, make: (w: number) => Item;
    const plain = (i: number): Mat => pick(i, [P.cloth, P.cloth2, P.pillow]), cov = { seat: sadu, back: sadu, rest: BLACK_WOOL, braid: BLACK_WOOL };
    switch (sort) {
      case "sadu": { const t = v % 4; const cv = t === 0 ? cov : t === 1 ? { seat: MAROON, back: sadu, rest: BLACK_WOOL, braid: GOLD } : t === 2 ? { seat: BLACK_WOOL, back: sadu, rest: CREAM, braid: MAROON } : { seat: sadu, back: CREAM, rest: MAROON, braid: BLACK_WOOL }; make = w => G.cushions(w, cv, v % 3); break; }
      case "hunt": { const cv = pick(v, [{ seat: weave("#6b5a3e"), back: sadu, rest: weave("#3f2a1c"), braid: BLACK_WOOL }, { seat: weave("#3f4a38"), back: weave("#5a6349"), rest: sadu, braid: GOLD }, { seat: weave("#8a6a45"), back: weave("#a5825a"), rest: weave("#3f2a1c"), braid: BLACK_WOOL }]); make = w => G.cushions(w, cv, 1 + v % 2); break; }
      case "elders": if (v % 2) { make = w => G.cushions(w, { seat: P.cloth, back: P.cloth, rest: P.cloth2, braid: GOLD }, 0); break; } low = false; depth = 0.82; make = w => G.banquette(P, w, 0, P.cloth, P.pillow); break;
      case "oud": if (v % 3 === 0) { make = w => G.cushions(w, { seat: P.pillow, back: P.cloth, rest: P.cloth2, braid: GOLD }, 0); break; } low = false; depth = 0.82; make = w => G.banquette(P, w, v % 2, P.cloth, P.cloth2); break;
      case "sea": if (who === "heritage") { make = w => G.cushions(w, { seat: weave("#3f6078"), back: weave("#d9d0b8"), rest: weave("#23394a"), braid: weave("#d9d0b8") }, v % 2); break; } low = false; depth = 0.82; make = w => G.banquette(P, w, 1, plain(v), weave("#e6e0cf")); break;
      case "books": low = false; if (A < 33) { depth = 0.82; make = w => G.banquette(P, w, v % 3, P.cloth, P.cloth2); break; } depth = 0.94; make = w => I.sofa(P, Math.max(1, Math.floor((w - 0.42) / 0.72)), r, v % 3 === 0); max = 2.7; min = 1.3; break;
      case "young": low = false; if (A < 33 || v % 4 === 1) { depth = 0.82; make = w => G.banquette(P, w, 2, P.cloth, P.pillow); break; } depth = P.sofa === 4 ? 1.04 : 0.94; make = w => I.sofa(P, Math.max(1, Math.floor((w - 0.42) / 0.72)), r); max = 3.2; min = 1.3; break;
      case "club": if (v % 2) { make = w => G.cushions(w, { seat: weave("#3b4652"), back: plain(v), rest: weave("#e6e0cf"), braid: weave("#e6e0cf") }, 0); break; } low = false; depth = 0.82; make = w => G.banquette(P, w, 2, plain(v), weave("#e6e0cf")); break;
      default: low = false; depth = v % 3 === 1 || A < 33 ? 0.82 : 0.94; min = depth < 0.9 ? 0.9 : 1.3; max = 2.7; make = depth < 0.9 ? w => G.banquette(P, w, 2, P.silk, { ...P.pillow, pat: Pat.Damask }) : w => I.sofa(P, Math.max(1, Math.floor((w - 0.42) / 0.72)), r, true);
    }
    const runs = sort === "books" && A > 45 ? 3 : 9, before = f.placed.length; let got = 0;
    // (in a narrow one, along one wall of the two: between knees and knees there'd be no way for the coffee)
    const used: Face[] = [], over = (q: Face): boolean => plainly && used.some(u => u.nx * q.nx + u.nz * q.nz < -0.6 && Math.abs((q.a[0] + q.b[0] - u.a[0] - u.b[0]) / 2 * u.nx + (q.a[1] + q.b[1] - u.a[1] - u.b[1]) / 2 * u.nz) < 2 * depth + 2.2);
    for (const q of faces) { if (got >= runs) break; if (!over(q) && f.run(q, depth, min, max, 0, make)) { got++; used.push(q); } }
    // (and in what a long one couldn't go in, a short one)
    if (sort !== "books" || A < 34) for (const q of faces) if (!over(q)) f.run(q, depth, min, min + 0.45, 0, make);
    // (little tables between people's knees, one to every two or three; the way to each seat left open beside them)
    const T = pick(v >> 1, low ? [0, 1, 3, 0] : [2, 4, 1, 2]), mine = f.placed.slice(before).filter(q => q.item.spots?.length); let left = plainly ? 0 : lite ? 4 : 8, laid = v;
    for (const q of mine) for (const u of q.item.w > 2.4 ? [-0.25, 0.25] : [0]) {
      if (left <= 0) break;
      // (midway between two of them, and out by their toes: nobody's feet are in it)
      const S = q.item.spots!, N = S.length, e = Math.min(N - 1, Math.max(1, Math.round((u + 0.5) * N))), x = N > 1 ? (S[e - 1]!.x + S[e]!.x) / 2 : q.item.w / 2 - 0.02, cy = Math.cos(q.yaw), sy = Math.sin(q.yaw), o = q.item.d + (low ? 0.16 : 0.24);
      if (f.put(G.lowTable(P, T, laid, !low), q.x + x * cy + o * sy, q.z - x * sy + o * cy, q.yaw)) { left--; laid++; }
    }
    for (const g of more.splice(0)) g();
  };
  const carpet = (of: Mat = rug): void => {
    const L = long - 2.0, rd = Math.min(short - 2.0, 3.6), nr = Math.max(1, Math.round(L / 5.6)), rw = Math.min(L / nr - 0.2, 5.6);
    if (rw > 1.2 && rd > 0.9) for (let q = 0; q < nr; q++) f.rug(...at((q - (nr - 1) / 2) * (L / nr)), rw, rd, longYaw, of);
  };
  /** something in the middle of the floor, if there's the room round it */
  const middle = (it: Item, need = 4.7, round = ROUND): boolean => !plainly && short > need && (f.centre(it, longYaw, at(long > 6.4 ? -long * 0.12 : 0), round) || f.centre(it, longYaw, undefined, round));
  const wallOf = (w: number, y0: number, y1: number, draw: (m: Mesher) => void, end = false): boolean => !!f.fix(w, y0, y1, end ? seen : (q, t) => q.len * 0.3 - Math.abs(t - q.len / 2) * 0.2 - (f.high.some(e => e.f === q) ? 3 : 0), draw);
  const bar = (): void => { f.wall(G.coffeeBar(P, v), by); };
  const lamp = (l: LampKind, gap = 4.4, i = 1.5): void => f.light(l, gap, i);
  let hangs: readonly Hang[] = home.hang, hung = 2, over: Ceil = home.best, lamps = home.lamp, sheets: Mat = P.curtain;
  const Y = Math.min(1, (f.ceil - 0.18) / 2.62);

  switch (sort) {
    case "sadu": case "tent": {
      const t = v % 3; out.wall = pick(v, [home.wall, wash("#c9b28a"), wash("#b98f66"), home.wall]);
      if (A > 24 && t !== 1) { shown = f.wall(X.hearth(P), seen, 0.1); if (shown) out.accent = { f: shown.f, m: wash("#a98a63") }; }
      seat(); if (!shown) { middle(G.fireBox(v), 4.3) || f.wall(G.fireBox(v), by); }
      bar();
      if (t !== 0) frieze(F, 0.98, 0.3, sadu, BLACK_WOOL);
      const wall = home.wall; for (let q = 0; q < (lite ? 2 : 4); q++) wallOf(0.85, 1.32 * Y, 2.3 * Y, m => G.niche(m, 1.4 * Y, 0.56, 0.84 * Y, wall, wash("#5f4732"), P, q + v), q === 0 && !shown);
      if (t === 1 && slung(F, CREAM, pick(v >> 2, [MAROON, weave("#2f4a3f"), weave("#3a3128")]))) { over = Ceil.Plain; } else over = Ceil.Beams;
      hangs = ["sadu", "swords", "star", "plates"]; hung = 2; lamps = "lantern"; sheets = pick(v, [P.curtain, mat("#8a3a30", Layer.Curtain), P.curtain]);
      f.corner(G.lanternStand(P)); carpet(); break;
    }
    case "grand": {
      out.wall = home.panelled ? home.wall : home.paper; if (home.panelled || v % 2) out.dado = panels(home);
      seat(); if (short > 3.9) { const m = Math.max(1, Math.min(3, Math.round(long / 3.2))); for (let q = 0; q < m; q++) f.centre(I.coffeeTable(P, 1.2, 0.7), longYaw, at((q - (m - 1) / 2) * (long - 2.6) / m), ROUND); }
      bar(); wallOf(1.15, 1.25 * Y, 2.35 * Y, m => { if (v % 2) I.picture(m, 4, 0, 1.3 * Y, 0.03, 1.0, 0.95 * Y); else { X.wheel(m, 0, 1.78 * Y, 0.016, 0, 0.46, 22, mat("#b9c8ce", Layer.Plain, 1)); X.sunburst(m, 1.78 * Y, 0.62, P.trim); } if (v % 2) m.box(0, 1.24 * Y, 0.014, 1.12, 1.07 * Y, 0.026, P.trim); }, true);
      f.wall(I.console_(P), bare); f.corner(X.broad(s, 1.6)); f.corner(I.plant(r, 1.5)); hangs = ["picture", "mirror", "plates", "picture"]; hung = 3; lamps = who === "hotel" ? pick(v, ["ring", "chandelier"]) : "chandelier"; over = who === "hotel" ? Ceil.Cove : pick(v, [Ceil.Rose, Ceil.Cove]); sheets = { ...P.silk, layer: Layer.Curtain, pat: Pat.None }; carpet(); break;
    }
    case "young": {
      out.accent = undefined; for (const w of [Math.min(3.2, short - 0.6), 2.5, 2.1]) if ((shown = f.wall(G.bigScreen(P, w, v), seen, 0.1))) break;
      if (v % 2 === 0) also(() => f.wall(G.tableFootball(v), (q, t) => -away(q) + bare(q) * 0.4 - Math.abs(t - q.len / 2) * 0.3));
      if (v % 3 === 1) also(() => f.wall(X.gaming(), by)); if (A > 30 && shown) for (const e of [-0.5, 0.5]) { const q = shown.f; f.put(G.beanbag(pick(v + (e > 0 ? 1 : 0), [weave("#c2452f"), weave("#2f5f8a"), weave("#d9a02f"), weave("#3a3d42")])), q.a[0] + q.ux * (shown.t + e) + q.nx * 2.8, q.a[1] + q.uz * (shown.t + e) + q.nz * 2.8, Math.atan2(-q.nx, -q.nz)); }
      seat(); bar(); if (!middle(G.cardTable(P, [weave("#3a3d42"), P.cloth2, P.pillow]), 5.4, 0.3)) middle(I.coffeeTable(P, 1.1, 0.65), 3.7);
      wallOf(1.4, 1.3 * Y, 2.25 * Y, m => G.scarves(m, 1.4 * Y, v)); wallOf(0.95, 1.2 * Y, 2.25 * Y, m => G.shirt(m, 1.22 * Y, P, v)); hangs = ["shelf", "abstract", "stripes"]; hung = 2; over = pick(v, [Ceil.Cove, Ceil.Slats, Ceil.Plain]); lamps = pick(v, ["track", "ring", "cluster"]); carpet(); break;
    }
    case "club": {
      out.accent = undefined; for (const w of [Math.min(2.9, short - 0.6), 2.3, 1.9]) if ((shown = f.wall(G.bigScreen(P, w, v + 1), seen, 0.1))) break;
      seat(); bar(); wallOf(1.3, 1.3 * Y, 2.2 * Y, m => G.cups(m, 1.32 * Y, P, v)); wallOf(1.5, 1.25 * Y, 2.25 * Y, m => G.scarves(m, 1.36 * Y, v)); for (let q = 0; q < (lite ? 1 : 3); q++) wallOf(0.95, 1.2 * Y, 2.25 * Y, m => G.shirt(m, 1.22 * Y, P, v + q));
      if (!middle(G.cardTable(P, [P.cloth2, P.pillow, weave("#3b4652")]), 5.2, 0.3)) middle(I.coffeeTable(P, 1.0, 0.6), 3.7); hung = 1; hangs = ["shelf", "stripes"]; over = pick(v, [Ceil.Crown, Ceil.Plain, Ceil.Cove]); lamps = pick(v, ["disc", "track", "fan"]); carpet(); break;
    }
    case "books": {
      out.wall = pick(v, [home.paper, home.wall, home.accent]); const h = Math.min(2.45, f.ceil - 0.2);
      // (a wall of them, floor to ceiling; more wherever there's a stretch without a window)
      const wall = f.best(q => seen(q, q.len / 2) + bare(q) * 0.5); if (wall) { f.run(wall, 0.36, 1.0, 1.5, h, w => I.bookcase(P, w, h)); shown = { f: wall, t: wall.len / 2 }; f.fix(0.5, 0.05, 0.3, q => (q === wall ? 5 : -99), () => {}); }
      also(() => f.wall(G.lectern(P), (q, t) => away(q) - Math.min(t, q.len - t))); seat(); if (!lite || A > 30) f.wall(I.bookcase(P, 1.2, h), q => bare(q)); f.corner(G.globe(P)); bar();
      if (short > 3.7) { const m = long > 6.5 ? 2 : 1; for (let q = 0; q < m; q++) f.centre(I.coffeeTable(P, 1.1, 0.65), longYaw, at((q - (m - 1) / 2) * 2.4), ROUND); }
      wallOf(1.1, 1.25 * Y, 2.2 * Y, m => { m.box(0, 1.26 * Y, 0.014, 1.0, 0.92 * Y, 0.026, P.trim); I.picture(m, 4, 0, 1.31 * Y, 0.029, 0.9, 0.82 * Y); }, true); hangs = ["gallery", "picture", "star"]; hung = 2; over = pick(v, [Ceil.Beams, Ceil.Crown, Ceil.Slats]); lamps = pick(v, ["chandelier", "globe", "lantern"]); carpet(); break;
    }
    case "sea": {
      const wood = who === "heritage"; shown = f.wall(G.shipChest(P, v), seen, 0.1); also(() => f.wall(G.pearlTable(P), (q, t) => bare(q) + away(q) * 0.3 - Math.abs(t - q.len / 2) * 0.3));
      if (shown) out.accent = { f: shown.f, m: wood ? wash("#5f7f8f") : home.accent }; seat(); bar(); f.corner(G.trap());
      wallOf(1.6, 1.1 * Y, 2.05 * Y, m => G.divers(m, 1.15 * Y, P)); wallOf(1.75, 1.2 * Y, 2.3 * Y, m => G.oars(m, 1.25 * Y, P)); wallOf(1.7, 1.25 * Y, 2.2 * Y, m => G.photographs(m, 1.35 * Y, v)); wallOf(1.0, 1.2, 1.7, m => { m.box(0, 1.22, 0.1, 0.9, 0.03, 0.2, P.wood, { under: true }); G.dhow(m, 0, 1.25, 0.1, 0.62, v + 1); });
      if (short > 4.1) middle(I.coffeeTable(P, 1.1, 0.6), 4.1); hangs = ["picture", "sun", "plates"]; hung = 1; over = pick(v, [Ceil.Slats, Ceil.Beams]); lamps = pick(v, ["lantern", "globe", "fan"]); carpet(); break;
    }
    case "hunt": {
      out.wall = pick(v, [home.wall, wash("#a9906a"), wash("#8a8f78")]); also(() => f.corner(G.perch(v))); shown = f.wall(X.hearth(P), seen, 0.1); also(() => f.wall(G.saddle(P, sadu), (q, t) => away(q) + bare(q) * 0.4 - Math.abs(t - q.len / 2) * 0.1)); also(() => f.corner(G.perch(v + 1)));
      seat(); if (!shown) middle(G.fireBox(v), 4.3) || f.wall(G.fireBox(v), by); bar(); wallOf(1.45, 1.1 * Y, 2.0 * Y, m => G.pegs(m, 1.86 * Y, P, sadu));
      wallOf(1.15, 1.25 * Y, 2.2 * Y, m => { m.box(0, 1.28 * Y, 0.014, 1.05, 0.8 * Y, 0.026, P.dark); I.picture(m, v % 2 ? 18 : 5, 0, 1.32 * Y, 0.029, 0.96, 0.72 * Y); }, true); if (v % 2) frieze(F, 2.42 * Y, 0.2, sadu, null);
      hangs = ["swords", "sadu", "picture"]; hung = 2; over = Ceil.Beams; lamps = "lantern"; carpet(v % 2 ? sadu : pic(Layer.Rug)); break;
    }
    case "oud": {
      out.wall = pick(v, [home.paper, home.wall, home.wall]); shown = f.wall(G.players(v), seen, 0.1); also(() => f.wall(who === "green" ? X.records(P) : G.gramophone(P), (q, t) => bare(q) - Math.min(t, q.len - t) * 0.3)); seat(); bar();
      wallOf(1.45, 1.35 * Y, 2.25 * Y, m => G.drums(m, 1.4 * Y, v)); for (let q = 0; q < (lite ? 1 : 2); q++) wallOf(0.55, 1.15 * Y, 2.25 * Y, m => X.oud(m, 1.25 * Y)); wallOf(1.7, 1.25 * Y, 2.2 * Y, m => G.photographs(m, 1.35 * Y, v + 3));
      if (v % 2) wallOf(1.5, 2.0 * Y, 2.75 * Y, m => G.fanlight(m, 2.02 * Y, 0.66 * Y, P, v)); if (short > 4.1) middle(I.coffeeTable(P, 1.0, 0.6), 4.1); hangs = ["plates", "star", "gallery"]; hung = 1; over = pick(v, [Ceil.Crown, Ceil.Beams, Ceil.Slats]); lamps = pick(v, ["globe", "lantern", "chandelier"]); carpet(); break;
    }
    case "elders": {
      out.dado = v % 3 === 0 ? { m: home.accent, h: 1.05 } : null; shown = f.wall(G.oldThings(P, v), seen, 0.1); also(() => f.corner(G.tallClock(P))); seat(); bar(); if (v % 3 !== 1) middle(G.draughts(P, v % 2 ? P.cloth2 : P.pillow), 4.4); else middle(G.fireBox(v), 4.4);
      wallOf(1.7, 1.25 * Y, 2.2 * Y, m => G.photographs(m, 1.35 * Y, v), true); wallOf(1.5, 2.0 * Y, 2.75 * Y, m => G.fanlight(m, 2.02 * Y, 0.62 * Y, P, v)); for (let q = 0; q < (lite ? 1 : 2); q++) wallOf(0.8, 1.32 * Y, 2.3 * Y, m => G.niche(m, 1.4 * Y, 0.5, 0.78 * Y, home.wall, home.accent, P, q + v)); hangs = ["calendar", "plates", "picture"]; hung = 2; over = pick(v, [Ceil.Beams, Ceil.Crown]); lamps = pick(v, ["fan", "lantern", "globe"]); carpet(); break;
    }
  }
  lamp(lamps === "fan" && f.ceil < 2.75 ? "globe" : lamps); f.cooled(A > 32 ? 2 : 1); f.curtains(sheets); f.hang(hangs, hung, room.seed % 7, ART); f.sconces(A > 24 ? 4 : 2); if (!lite && f.placed.length < 26) f.corner(home.plants > 1 ? X.broad(s, 1.4) : I.floorLamp()); overhead(F, over);
}
