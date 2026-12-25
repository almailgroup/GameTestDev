/**
 * The rooms that aren't anybody's home: a block's lobby, landings and stairs, receptions, offices, clinics,
 * schools, mosques, workshops and warehouses. Each has several looks and ways of being set out; which one a
 * building has goes by its place in the row (`nth`), so that next door's is another.
 */
import { type Plan } from "../blocks/plan";
import { Layer, PIC } from "../blocks/textures";
import type { Face, Fit } from "./furnish";
import { HUNG, type LampKind } from "./homes";
import * as I from "./items";
import type { Item } from "./items";
import { mat, Pat, pic, type Mat } from "./mesher";
import * as X from "./pieces";

const T = (c: string, p: Pat = Pat.None, g = 0.4): Mat => mat(c, Layer.Plain, g, 0, p), S = (c: string): Mat => mat(c, Layer.Stucco), M = (c: string, g = 0.7): Mat => mat(c, Layer.Marble, g);
const BLACK = T("#17181b"), WHITE = T("#f1f0ec", Pat.None, 0.3), STEEL = T("#9ea3a7", Pat.None, 0.6), CHROME = T("#cfd3d6", Pat.None, 0.95);
const at = <Q>(l: readonly Q[], n: number): Q => l[((n % l.length) + l.length) % l.length]!;

/** a block's common parts: its floor, its walls and what they're lined with to a height, its lamps, the metal of its rails */
interface Common { floor: Mat; wall: Mat; dado: { m: Mat; h: number }; border: Mat; lamp: LampKind; high: number }
const COMMON: readonly Common[] = [
  { floor: M("#ddd5c6", 0.8), wall: S("#e9e0cf"), dado: { m: M("#b9a88c"), h: 1.1 }, border: M("#6b5138"), lamp: "disc", high: 2.2 },
  { floor: T("#cbbfa0", Pat.Terrazzo, 0.55), wall: S("#e6dcc0"), dado: { m: T("#8fa79a", Pat.Mosaic), h: 1.2 }, border: T("#6f7d70"), lamp: "globe", high: 1.6 },
  { floor: T("#cfd3d3", Pat.Slab, 0.8), wall: S("#e6e9e8"), dado: { m: T("#8fa9b4", Pat.Slab, 0.7), h: 1.0 }, border: M("#3f5560"), lamp: "spots", high: 2.4 },
  { floor: T("#d9cba8", Pat.Encaustic, 0.5), wall: S("#e3cfa6"), dado: { m: S("#b98a5e"), h: 1.2 }, border: M("#5a3a2a"), lamp: "lantern", high: 1.4 },
  { floor: T("#a8a49c", Pat.Slab, 0.7), wall: S("#d9d6cf"), dado: { m: mat("#a5a29a", Layer.Concrete, 0.2), h: 1.4 }, border: M("#33312f"), lamp: "track", high: 2.6 },
  { floor: T("#e6ddca", Pat.Cabochon, 0.7), wall: S("#efe6d0"), dado: { m: T("#efebe0", Pat.Wainscot, 0.25), h: 0.92 }, border: M("#54604f"), lamp: "chandelier", high: 0.92 },
  { floor: T("#c9bfae", Pat.Checker, 0.6), wall: S("#dfe0cd"), dado: { m: T("#7f9070", Pat.None, 0.35), h: 1.25 }, border: M("#3f4a3a"), lamp: "tube", high: 1.25 },
  { floor: M("#c9a98a", 0.7), wall: S("#ecdcc6"), dado: { m: T("#c08a6a", Pat.Brick, 0.4), h: 1.1 }, border: M("#7a3f2a"), lamp: "disc", high: 1.9 },
  { floor: T("#b9b5ad", Pat.Hex, 0.5), wall: S("#e9e4d8"), dado: { m: T("#d8d2c4", Pat.Brick, 0.6), h: 1.5 }, border: M("#6b6862"), lamp: "globe", high: 2.0 },
];
const PAINTS = ["#e9e0cf", "#e6dcc0", "#e3e8e4", "#dfe0cd", "#ecdcc6", "#d9d6cf", "#efe6d0", "#d3dde0", "#e8d3c2", "#dcd3e0"].map(S);
/** a block's own: its stone by its place in the row, its paint its own (a lining goes with any of them) */
export const common = (p: Plan): Common => ({ ...at(COMMON, p.nth), wall: at(PAINTS, p.nth * 3 + p.seed % 7) });

/** the corridor the flats open off */
export function corridorOf({ f, out, p, P, st, long, short, bare }: Fit): void {
  const c = common(p); out.floor = c.floor; out.wall = c.wall; out.dado = c.dado; out.ceil = S("#f1eee6");
  if (p.kind === "school") {
    // (the classes' work up along it, somewhere to hang a bag)
    out.dado = { m: T(at(["#8fb0c4", "#a9c08a", "#e0b872", "#c99a9a", "#9fa8c9", "#8fc0b4"], p.nth * 2 + st.s), Pat.None, 0.3), h: 1.2 };
    f.hang(["drawings", "stripes", "drawings", "picture"], Math.min(10, Math.round(long / 3)), p.nth, [PIC.notice, PIC.map, PIC.calligraphy]); f.time();
    if (short > 2.1) for (let i = 0; i < Math.min(5, Math.floor(long / 6)); i++) f.wall(i % 2 ? I.bench(P, 1.8) : I.lockers(1.52), q => bare(q));
    f.light("panel", 3.6, 1.35, true);
    return;
  }
  if (long > 5) f.hang(["picture", "abstract"], Math.min(4, Math.round(long / 5)), p.nth + st.s, [PIC.sea, PIC.desert, PIC.tower]);
  if (p.nth % 3 === 0) f.corner(X.broad(p.nth + st.s, 1.0));
  f.light(c.lamp === "chandelier" || c.lamp === "lantern" || c.lamp === "globe" ? "disc" : c.lamp, 3.4, 1.25, true);
}

/** what you come into off the street */
export function lobbyOf(F: Fit): void {
  const { f, out, p, P, r, A, short, long, longYaw, away, bare, facing, home } = F, c = common(p), k = p.nth;
  out.floor = c.floor; out.wall = c.wall; out.dado = { m: c.dado.m, h: c.high }; out.border = short > 2.4 ? { m: c.border, in: 0.35 } : undefined;
  // what's across from the door: slats of timber, a mirror over a table, a wall of stars, a bank of plants, a picture
  const w = f.best(q => facing(q) * 4 + bare(q) * 0.4 - q.doors.length * 2);
  if (w && k % 3 !== 1) out.accent = { f: w, m: [{ ...P.wood, pat: Pat.Slats }, T("#b8a68a", Pat.Slab, 0.7), T("#8fa79a", Pat.Mosaic, 0.5), home.accent][k % 4]! };
  if (p.kind !== "apartment" && short > 3.4) f.wall(I.reception(P, Math.min(2.6, short - 1)), q => away(q) + bare(q));
  const show = [() => f.wall(I.console_(P), q => facing(q) * 4 + bare(q)), () => f.wall(I.bench(P, Math.min(2.2, short - 0.8)), q => facing(q) * 4 + bare(q)), () => f.wall(X.plantStand(P), q => facing(q) * 4 + bare(q)), () => f.wall(I.sofa(P, 2, r), q => facing(q) * 4 + bare(q))][k % 4]!;
  show(); f.wall(I.mailboxes(), q => bare(q) - away(q)); if (A > 12 && short > 2.6 && k % 4 !== 3) f.wall(k % 2 ? I.armchair(P) : I.sofa(P, 2, r), q => bare(q));
  for (let i = 0; i < 1 + k % 2; i++) f.corner(k % 3 ? X.broad(k + i, 1.4) : I.plant(r, 1.4));
  if (short > 3 && long > 4) f.rug(f.mid[0], f.mid[1], Math.min(2.8, long - 1.6), Math.min(1.8, short - 1.4), longYaw, home.rug, k % 3 === 2);
  if (A > 60) { f.pillars(); f.group(f.mid[0], f.mid[1], longYaw, false, home.rug); }
  f.hang(k % 2 ? ["mirror", "abstract", "star"] : ["picture", "abstract", "gallery", "sun"], 2, k, [PIC.sea, PIC.desert, PIC.tower, PIC.notice, PIC.peaks, PIC.dhow, PIC.palms, PIC.falcon]);
  f.light(c.lamp, c.lamp === "spots" ? 2.2 : 3, c.lamp === "spots" ? 0.9 : 1.3, true); if (c.lamp === "lantern" || k % 5 === 3) f.beams(P.wood); else if (short > 2.2 && k % 2 === 0) out.cove = true;
}

/** an office's front desk and where you wait */
export function receptionOf(F: Fit): void {
  const { f, out, p, st, P, r, A, short, long, longYaw, lite, away, bare, facing, home } = F, k = p.nth + st.s, look = at([
    { floor: T("#c2b6a0", Pat.Slab, 0.8), wall: S("#ded6c6"), border: M("#4e4a45", 0.8), back: { ...P.wood, pat: Pat.Slats } }, { floor: T("#4f4c49", Pat.Slab, 0.8), wall: S("#d9d5cc"), border: M("#a58a5a", 0.8), back: T("#b39a78", Pat.Slab, 0.8) },
    { floor: M("#d9d3c8", 0.85), wall: S("#e3e6e4"), border: M("#3f5a5f", 0.8), back: T("#5f7f86", Pat.Mosaic, 0.5) }, { floor: T("#d3c4a4", Pat.Cabochon, 0.75), wall: S("#e6dcc0"), border: undefined, back: home.accent },
    { floor: T("#b9b4aa", Pat.Terrazzo, 0.65), wall: S("#dcdfd3"), border: M("#5f6f58", 0.7), back: T("#a9b48f", Pat.Leaf, 0.1) }, { floor: mat("#a8a59d", Layer.Concrete, 0.6), wall: S("#e4e1d9"), border: undefined, back: T("#b06a4a", Pat.Brick, 0.1) },
  ], k);
  out.floor = look.floor; out.wall = look.wall; if (look.border) out.border = { m: look.border, in: 0.6 };
  { const q = f.wall(I.reception(P, Math.min(3.2, short - 1.2)), e => facing(e) * 2 + away(e) * 2 + bare(e)); if (q) out.accent = { f: q.f, m: look.back }; }
  // (a great hall: pillars, and places to wait down the middle of it)
  if (A > 90) { f.pillars(); const n = Math.min(lite ? 1 : 3, Math.floor(A / 60)), m = Math.max(1, Math.round(n * short / long)), q = Math.ceil(n / m); for (let i = 0; i < q; i++) for (let j = 0; j < m; j++) { const u = ((i + 0.5) / q - 0.5) * (long - 2), v = ((j + 0.5) / m - 0.5) * (short - 1), c = Math.cos(longYaw), s = Math.sin(longYaw); f.group(f.mid[0] + u * c + v * s, f.mid[1] - u * s + v * c, longYaw + (k % 2 ? Math.PI / 2 : 0), false, home.rug, k % 3 === 0); } }
  for (let i = 0; i < 3; i++) f.wall(i === k % 3 ? I.armchair(P) : I.sofa(P, 2 + (i % 2), r), q => bare(q) + r() * 3); if (A > 30) { f.rug(f.mid[0], f.mid[1], 2.8, 2, longYaw, home.rug, k % 2 > 0); f.centre(I.coffeeTable(P), longYaw); }
  for (let i = 0; i < 3; i++) f.corner(i % 2 === k % 2 ? X.broad(k + i, 1.6) : I.plant(r, 1.5)); if (k % 3 === 1) f.wall(X.plantStand(P), q => q.windows.length); f.wall(I.waterCooler(), () => r()); f.hang(k % 2 ? ["abstract", "picture", "stripes"] : ["star", "picture", "gallery", "mirror"], 4, k, [PIC.sea, PIC.desert, PIC.tower, PIC.map, PIC.peaks, PIC.dhow, PIC.stars, PIC.door]);
  const l: LampKind = at(["spots", "ring", "cluster", "globe", "track"], k); f.light(l, l === "spots" ? 2.6 : 3.8, l === "spots" ? 1.0 : 1.7, true); if (k % 3 === 2) out.ceil = { ...P.wood, pat: Pat.Slats }; else out.cove = true;
}

/** one person's place behind a low screen, somebody's chair before it */
const booth = (k: number, wood: Mat): Item => { const c = mat(at(["#7f8c93", "#8f9a7a", "#b08a5e", "#6f7f9a"], k), Layer.Weave), d = I.desk({ ...I.palette(() => 0.4), wood }, 1.4); return { ...d, w: 1.9, d: 2.1, h: 1.5, solid: [{ x: -0.92, z: 0.7, w: 0.05, d: 1.4, h: 1.4 }, ...(d.solid ?? [{ x: 0, z: d.d / 2, w: d.w, d: d.d, h: d.h }])], draw: m => { d.draw(m); m.box(-0.92, 0.1, 0.72, 0.05, 1.35, 1.4, c); m.box(0, 0.1, 0.012, 1.86, 1.35, 0.024, c); m.box(-0.92, 1.45, 0.72, 0.06, 0.03, 1.42, STEEL); } }; };

/** desks, where they meet, where they make the tea, where the teachers sit */
export function officeOf(F: Fit): void {
  const { f, out, p, st, room, P, r, r2, A, short, long, longYaw, lite, away, bare, facing, home } = F, k = p.nth + st.s * 3;
  const boards = k % 4 === 3, floor = at([T("#83898d", Pat.CarpetTile, 0), T("#7d8794", Pat.CarpetTile, 0), mat("#b99a72", Layer.Planks, 0.3), T("#8d877c", Pat.CarpetTile, 0), T("#b5b1a8", Pat.Terrazzo, 0.5), T("#6f7f78", Pat.CarpetTile, 0), mat("#a9a69f", Layer.Concrete, 0.4)], k);
  out.ceil = boards ? S("#e9e7e1") : HUNG; out.floor = floor; out.wall = S(at(["#dedbd2", "#e6e4dd", "#d8dcd6", "#e3d9c4", "#dfe3e6", "#ddd3d8", "#d3dde0"], k * 2 + p.seed % 7));
  const lamp: LampKind = boards ? "track" : "panel";
  if (room.kind === "pantry") {
    out.floor = at([T("#cfcac0", Pat.Terrazzo, 0.45), T("#d9d2c0", Pat.Checker, 0.5), T("#b9c4c0", Pat.Hex, 0.4), T("#d3c4a0", Pat.Encaustic, 0.4)], k); out.accent = { f: f.best(q => bare(q)) ?? f.shape.faces[0]!, m: home.accent };
    f.time(); f.wall(I.kitchen(P, Math.min(2.4, Math.max(1.4, long - 1.2)), r), q => bare(q)); f.wall(I.fridge(true), () => r()); if (A > 9) f.centre(k % 2 ? I.cafeTable(P, 3, r) : X.roundTable(P, 3, 0.45), 0); f.wall(I.waterCooler(), () => r()); if (A > 14) f.corner(X.broad(k, 1.3)); f.light(lamp, 3.2, 1.2, true);
    return;
  }
  if (room.kind === "teachers") { f.centre(k % 2 ? I.meetingTable(P, Math.min(2.6, long - 2.6)) : I.deskGroup(P, 2), longYaw) || f.centre(I.table(P, 1.0, 0.8, 4), longYaw); f.wall(I.bookcase(P, 1.6), q => bare(q)); f.wall(I.lockers(1.6), q => bare(q) + r()); f.wall(I.waterCooler(), () => r()); f.wall(I.copier(), () => r2()); f.wall(I.sofa(P, 3, r2), q => bare(q)); f.corner(X.broad(k, 1.2)); f.posters(1); f.time(); f.light(lamp, 3.2, 1.4, true); return; }
  if (room.kind === "meeting") {
    const w = f.best(q => facing(q) * 3 + bare(q)) ?? f.shape.faces[0]!; out.accent = { f: w, m: at([{ ...P.wood, pat: Pat.Slats }, home.accent, T("#5f6f74", Pat.Mosaic, 0.4), home.paper], k) };
    const X0 = Math.min(5.4, long - 2.6); if (X0 > 1.4 && short > 3.2 && k % 4 !== 2) f.centre(I.meetingTable(P, X0), longYaw); else f.centre(X.roundTable(P, short > 3.4 ? 6 : 4), longYaw) || f.centre(I.table(P, 1.0, 0.8, 4), longYaw);
    k % 2 ? f.wall(I.tv(P, Math.min(1.8, short - 1)), q => facing(q) * 3 + bare(q)) : f.wall(I.board(Math.min(2.4, short - 0.6)), q => facing(q) * 3 + bare(q)); f.corner(X.broad(k, 1.4)); f.wall(I.cabinet(P, 1.4), q => bare(q)); f.hang(["abstract", "stripes", "picture"], 2, k, [PIC.map, PIC.tower, PIC.peaks, PIC.palms]); f.light(k % 3 ? lamp : "ring", 3.2, 1.5, true);
    return;
  }
  if (A > 110) f.pillars();
  // desks in fours, or in booths, or down the walls round a table to talk at; walkways between
  const way = A > 34 ? k % 3 : 1, w = f.b.x1 - f.b.x0, d = f.b.z1 - f.b.z0, cap = lite ? 4 : 9; let n = 0;
  if (way === 2) { const nx = Math.max(1, Math.floor((w - 0.8) / 2.3)), nz = Math.max(1, Math.floor((d - 0.8) / 2.9)); for (let j = 0; j < nz; j++) for (let i = 0; i < nx && n < cap * 2; i++) if (f.put(booth(k + j, P.wood), f.b.x0 + (i + 0.5) * w / nx, f.b.z0 + (j + 0.5) * d / nz - 1.05, 0, 0.05)) n++; }
  else {
    const g = I.deskGroup(P, 2), turn = way === 1 && w > d ? Math.PI / 2 : 0, gw = turn ? g.d : g.w, gd = turn ? g.w : g.d, nx = Math.max(1, Math.floor((w - 1.2) / (gw + 1.2))), nz = Math.max(1, Math.floor((d - 1.0) / (gd + 0.7)));
    for (let i = 0; i < nx && n < cap; i++) for (let j = 0; j < nz && n < cap; j++) { const x = f.b.x0 + (i + 0.5) * w / nx, z = f.b.z0 + (j + 0.5) * d / nz; if (way === 1 && nx * nz > 3 && i === (nx >> 1) && j === (nz >> 1)) { f.group(x, z, turn, false, home.rug) || f.centre(X.roundTable(P, 4), 0, [x, z]); continue; } if (r() < 0.94 && f.put(I.deskGroup(P, 2), x - Math.sin(turn) * g.d / 2, z - Math.cos(turn) * g.d / 2, turn)) n++; }
  }
  if (!n) for (let i = 0; i < 3; i++) f.wall(I.desk(P, 1.4), q => away(q) + r());
  for (let i = 0; i < 3; i++) f.wall(i === k % 3 ? X.plantStand(P) : I.bookcase(P, 1.4, k % 2 ? 1.5 : 2.0), q => bare(q) + r() * 3); f.wall(I.waterCooler(), () => r()); f.wall(I.copier(), () => r2()); for (let i = 0; i < (A > 60 ? 3 : 1); i++) f.wall(I.files(1.4), q => bare(q) + r2() * 3); if (A > 80) f.wall(I.sofa(P, 3, r2), q => bare(q) + r2() * 4); f.time(); if (A < 90) f.cooled();
  { const q = f.best(e => facing(e) * 2 + bare(e) - e.windows.length * 4 - e.len * 0.4); if (q) out.accent = { f: q, m: k % 2 ? home.accent : S(at(["#5f7f8f", "#7d8f7a", "#a8825f", "#5d6470", "#a85f4f"], k >> 1)) }; }
  f.corner(X.broad(k, 1.5)); f.corner(I.plant(r)); f.hang(["picture", "abstract", "stripes", "calendar"], 2, k, [PIC.map, PIC.notice, PIC.tower]); f.light(lamp, boards ? 2.6 : 3.0, 1.35, true);
}

const CLINICS = [
  { floor: T("#b9c3c2", Pat.Slab, 0.55), wall: S("#e3e6dc"), dado: T("#7fb0ac"), seat: "#3f7f8c", back: S("#5f9c98") }, { floor: T("#cfc8b8", Pat.Terrazzo, 0.55), wall: S("#ece3cf"), dado: T("#c9a06a"), seat: "#a8603f", back: S("#d0a468") },
  { floor: T("#c3c9b8", Pat.Checker, 0.5), wall: S("#e4ead8"), dado: T("#8fae7a"), seat: "#5f7f4a", back: T("#9fb98a", Pat.Leaf, 0.1) }, { floor: mat("#c4ab86", Layer.Planks, 0.35), wall: S("#e9e6e0"), dado: T("#8f9fc0"), seat: "#4a5f94", back: S("#7487b4") },
  { floor: T("#d0c8d0", Pat.Hex, 0.5), wall: S("#efe6e4"), dado: T("#c493a0"), seat: "#8f4f66", back: S("#b9788a") }, { floor: T("#b5c4cc", Pat.Mosaic, 0.5), wall: S("#e2eaee"), dado: T("#5f9cc0"), seat: "#e0962f", back: S("#4f8fb8") },
] as const;
/** a clinic: where they take your name, where you wait, the places to be seen in */
export function clinicOf(F: Fit): void {
  const { f, out, p, st, P, r, r2, A, short, long, longYaw, lite, away, bare, facing } = F, k = p.nth + st.s * 2, c = at(CLINICS, k), seat = mat(c.seat, Layer.Plain, 0.3), row = (n: number): Item => I.waitingSeats(n, seat);
  out.ceil = HUNG; out.floor = c.floor; out.wall = c.wall; out.dado = { m: c.dado, h: k % 2 ? 1.1 : 0.45 };
  const q0 = f.wall(I.reception(P, Math.min(short - 1, A > 60 ? 3.4 : 2.2)), q => facing(q) * 3 + away(q)); if (q0) out.accent = { f: q0.f, m: c.back };
  if (A > 60) {
    f.pillars(); const q = f.best(e => (e === q0?.f ? -9 : 0) + bare(e) + away(e) * 0.5); if (q) f.run(q, 2.15, 2.3, 2.6, 2, w => I.bay(w));
    // the waiting: backs together down the middle; or in squares; a corner for children; the doctors' desks behind screens
    const n = Math.min(lite ? 3 : 7, Math.floor(long / 3.6)), cs = Math.cos(longYaw), s = Math.sin(longYaw);
    for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n - 0.5) * (long - 2.4); for (const l of short > 11 && !lite ? [-short * 0.22, short * 0.22] : [0]) { const x = f.mid[0] + cs * t + s * l, z = f.mid[1] - s * t + cs * l; if ((i + (l > 0 ? 1 : 0)) % 3 === 2) { f.put(booth(k + i, P.wood), x - s * 1.05, z - cs * 1.05, longYaw, 0.1); continue; } if (k % 2) for (const e of [0, 1]) f.put(row(4), x, z, longYaw + e * Math.PI, 0.02); else { for (const e of [-1, 1]) f.put(row(3), x - s * 1.25 * e, z - cs * 1.25 * e, longYaw + (e > 0 ? 0 : Math.PI), 0.02); f.put(I.coffeeTable(P, 0.9, 0.5), x - s * 0.25, z - cs * 0.25, longYaw); } } }
    f.wall(X.playTable(k), () => r()); f.wall(X.toys(k), () => r()); f.wall(I.wallShelf(Layer.Pharmacy, 2.0, 2.1, r, WHITE), e => bare(e)); f.wall(X.plantStand(P), e => e.windows.length);
  } else f.wall(I.couch(), q => away(q) + r());
  for (let i = 0; i < (A > 60 ? 6 : 3); i++) f.wall(row(3 + i % 2), q => bare(q) + r() * 2); f.wall(I.desk(P, 1.3), q => away(q) + r()); f.wall(I.basin(P, 0.6), () => r()); f.wall(I.files(0.92), () => r()); f.wall(I.waterCooler(), () => r());
  f.corner(X.broad(k, 1.4)); f.corner(I.plant(r2, 1.4)); f.posters(1); f.time(); f.cooled(); f.hang(["abstract", "picture", "stripes"], 3, k, [PIC.notice, PIC.sea, PIC.notice, PIC.palms, PIC.peaks]); f.light("panel", 3, 1.4, true);
}

/** a classroom, a school's hall: desks in rows, in pairs, or in tables of four */
export function classOf(F: Fit): void {
  const { f, out, p, st, room, P, r, r2, A, short, long, longYaw, bare } = F, k = p.nth * 2 + st.s + (room.kind === "classroom" ? room.id : 0), c = at(["#8fb0c4", "#a9c08a", "#e0b872", "#c99a9a", "#9fa8c9", "#8fc0b4"], k);
  out.ceil = HUNG; out.floor = at([T("#bfb7a7", Pat.Terrazzo, 0.45), T("#c4c0b0", Pat.Checker, 0.45), mat("#c9c3b4", Layer.FloorTile, 0.4), T("#b9b2a0", Pat.Hex, 0.4)], p.nth); out.wall = S(at(["#e8e0c9", "#e6e8dc", "#ece4d4"], p.nth)); out.dado = { m: T(c, Pat.None, 0.3), h: 1.2 };
  if (room.kind === "schoolhall") {
    out.floor = at([T("#b9ad98", Pat.Terrazzo, 0.6), T("#c9bfa4", Pat.Slab, 0.6), T("#b5bdb8", Pat.Encaustic, 0.4)], p.nth); out.border = { m: T(at(["#5f86a8", "#7a9a5f", "#b8803f", "#a85f5f"], p.nth), Pat.None, 0.5), in: 0.5 }; if (A > 90) f.pillars();
    f.wall(I.cabinet(P, 2.2, 1.2), q => bare(q) + F.facing(q) * 3); for (let i = 0; i < 4; i++) f.wall(I.bench(P, 2.0), q => bare(q) + r2() * 4); for (let i = 0; i < 3; i++) f.wall(I.lockers(2.6), q => bare(q) + r()); if (A > 70) { const n = Math.min(4, Math.floor(long / 5)); for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n - 0.5) * (long - 3); f.put(i % 2 ? X.roundTable(P, 5, 0.6) : I.table(P, 1.6, 0.8, 6), f.mid[0] + Math.cos(longYaw) * t - Math.sin(longYaw), f.mid[1] - Math.sin(longYaw) * t - Math.cos(longYaw), longYaw, 0.6); } }
    f.corner(I.plant(r, 1.4)); f.corner(X.broad(k, 1.4)); f.posters(3); f.time(); f.hang(["drawings", "picture", "stripes"], 5, k, [PIC.notice, PIC.map, PIC.calligraphy, PIC.tower, PIC.falcon, PIC.palms]); f.light("panel", 3.2, 1.4, true);
    return;
  }
  const b = f.best(q => bare(q) - q.windows.length * 3 + (q.len < long - 0.5 ? 2 : 0));
  if (b) {
    f.on(I.board(Math.min(3.6, b.len - 1.2)), b, b.len / 2, 0.005) || f.wall(I.board(2.2), q => bare(q));
    const yaw = Math.atan2(b.nx, b.nz), deep = Math.abs(b.nx) > 0.7 ? f.b.x1 - f.b.x0 : f.b.z1 - f.b.z0, cx = b.a[0] + b.ux * b.len / 2, cz = b.a[1] + b.uz * b.len / 2;
    let set = 0;
    if (k % 3 === 1 && short > 5) { const nx = Math.floor((b.len - 1) / 2.5), nz = Math.floor((deep - 3) / 2.4); for (let i = 0; i < nx; i++) for (let j = 0; j < nz && set < 6; j++) { const u = (i - (nx - 1) / 2) * 2.5, v = 3.0 + j * 2.4; if (f.put(X.roundTable({ ...P, cloth2: mat(c, Layer.Plain, 0.3) }, 5, 0.6), cx + b.ux * u + b.nx * v, cz + b.uz * u + b.nz * v, yaw)) set++; } }
    const rows = Math.min(4, Math.floor((deep - 3.4) / 1.35)), cols = Math.min(5, Math.floor((b.len - 1.4) / 1.35));
    if (!set) for (const [i, n] of [[cols, rows], [cols - 1, rows], [cols - 1, rows - 1], [cols - 2, rows - 1], [2, 2]] as const) if (i > 0 && n > 0 && f.put(I.classroom(i, n, P), cx + b.nx * (2.5 + n * 1.35), cz + b.nz * (2.5 + n * 1.35), yaw + Math.PI)) { set++; break; }
    if (!set) for (let i = 0; i < 4; i++) f.wall(I.desk(P, 1.1), q => (q === b ? -5 : bare(q)) + r());
    f.put(I.desk(P, 1.4), cx + b.ux * (b.len / 2 - 1.3) + b.nx * 0.35, cz + b.uz * (b.len / 2 - 1.3) + b.nz * 0.35, yaw) || f.wall(I.desk(P, 1.2), q => (q === b ? 2 : 0));
  }
  f.wall(I.bookcase(P, 1.2, 1.2), q => bare(q) + r()); k % 2 ? f.wall(X.toys(k), () => r2()) : f.wall(I.lockers(1.52), q => bare(q) + r2()); if (k % 3 === 0) f.corner(X.broad(k, 1.1)); f.posters(1 + k % 2); f.hang(["drawings", "picture", "shelf"], 3, k, [PIC.map, PIC.notice, PIC.calligraphy]); f.time(); f.cooled(); f.light("panel", 3, 1.4, true);
}

/** a mosque's own colours: its walls, the tiles or stone up them, its carpet, its lamps, its mihrab */
export interface MosqueLook { wall: Mat; tile: Mat; stone: Mat; wet: Mat; carpet: Mat; niche: Mat; arch: Mat; lamp: LampKind; col: Mat; foot: Mat; ceil: "cove" | "beams" | "rose" }
const DYES = [Pat.None, Pat.Blue, Pat.Green, Pat.Sand, Pat.None, Pat.Teal] as const, carpet = (k: number): Mat => ({ ...pic(Layer.PrayerCarpet), pat: at(DYES, k) });
const MOSQUE: readonly Omit<MosqueLook, "carpet">[] = [
  { wall: S("#efe8d8"), tile: M("#d9cdb4", 0.6), stone: M("#d9d2c2", 0.6), wet: mat("#b9c4c0", Layer.FloorTile, 0.5), niche: mat("#1f5a4a", Layer.SmallTile, 0.5), arch: M("#ded2b8", 0.5), lamp: "chandelier", col: M("#efe7d6", 0.6), foot: M("#8a6a45", 0.6), ceil: "cove" },
  { wall: S("#eef0ec"), tile: T("#5f8fb0", Pat.Star, 0.5), stone: T("#c9d0d0", Pat.Slab, 0.7), wet: T("#a9bcc4", Pat.Mosaic, 0.5), niche: T("#2f6f9c", Pat.Star, 0.5), arch: M("#e6e4dc", 0.6), lamp: "ring", col: M("#e3e6e4", 0.6), foot: M("#3f6480", 0.6), ceil: "cove" },
  { wall: S("#e3d3b0"), tile: S("#b98a5e"), stone: T("#c9b08a", Pat.Hex, 0.4), wet: T("#c2ae8c", Pat.Hex, 0.4), niche: S("#a9774e"), arch: S("#cdb084"), lamp: "lantern", col: S("#dcc79e"), foot: S("#a9774e"), ceil: "beams" },
  { wall: S("#f1ebda"), tile: T("#7f9f86", Pat.Star, 0.5), stone: T("#dccfae", Pat.Encaustic, 0.5), wet: T("#b9c7b0", Pat.Encaustic, 0.5), niche: T("#3f6f52", Pat.Star, 0.5), arch: M("#e6dac0", 0.5), lamp: "chandelier", col: M("#f1ebda", 0.6), foot: M("#5f7a5f", 0.6), ceil: "rose" },
  { wall: S("#ece9e2"), tile: { ...mat("#8a6a48", Layer.Wood, 0.3), pat: Pat.Slats }, stone: T("#b9b5ac", Pat.Slab, 0.7), wet: T("#a5a39c", Pat.Slab, 0.5), niche: T("#c9a24a", Pat.Mosaic, 0.6), arch: mat("#6d4f35", Layer.Wood, 0.3), lamp: "ring", col: S("#e6e2d8"), foot: mat("#6d4f35", Layer.Wood, 0.3), ceil: "cove" },
  { wall: S("#e9ddc4"), tile: T("#c9a06a", Pat.Encaustic, 0.4), stone: M("#d3c0a0", 0.6), wet: T("#c9b48f", Pat.Checker, 0.5), niche: T("#8a3f30", Pat.Star, 0.4), arch: M("#e0cba4", 0.5), lamp: "lantern", col: M("#e6d6b4", 0.6), foot: M("#8a4f35", 0.6), ceil: "rose" },
];
export const mosqueOf = (p: Plan): MosqueLook => ({ ...at(MOSQUE, p.nth + p.seed % 3), carpet: carpet(p.nth * 5 + (p.seed >>> 2)) });

// ---- sheds ---------------------------------------------------------------------------------------------------

/** a fitter's red chest of drawers on wheels */
const chest = (c: string): Item => ({ w: 0.75, d: 0.5, h: 1.05, draw: m => { const a = T(c, Pat.None, 0.45); for (const s of [-0.3, 0.3]) for (const z of [0.1, 0.4]) m.roll(s, 0.05, z - 0.02, z + 0.02, 0.05, BLACK, 6); m.box(0, 0.1, 0.25, 0.72, 0.85, 0.46, a, { under: true }); for (let k = 0; k < 5; k++) { m.box(0, 0.15 + k * 0.155, 0.484, 0.68, 0.14, 0.01, a); m.box(0, 0.255 + k * 0.155, 0.494, 0.5, 0.018, 0.014, CHROME); } m.box(0, 0.95, 0.25, 0.76, 0.02, 0.5, BLACK); for (let k = 0; k < 4; k++) m.at(-0.24 + k * 0.15, 0.97, 0.25, 0.3 * k, () => m.box(0, 0, 0, 0.03, 0.02, 0.26, k % 2 ? CHROME : T("#e9b52f"))); } });
/** an air tank with its motor; an engine out on a stand; a hoist to lift one */
const compressor = (): Item => ({ w: 1.3, d: 0.6, h: 1.0, draw: m => { const c = T("#2f6fb5", Pat.None, 0.4); m.at(0, 0, 0.3, Math.PI / 2, () => m.roll(0, 0.38, -0.55, 0.55, 0.24, c, 12)); for (const x of [-0.4, 0.4]) m.box(x, 0, 0.3, 0.06, 0.2, 0.4, BLACK); m.box(-0.2, 0.62, 0.3, 0.36, 0.26, 0.28, STEEL); m.cyl(0.22, 0.62, 0.3, 0.12, 0.12, 0.24, 10, BLACK); } });
const engine = (): Item => ({ w: 1.0, d: 0.9, h: 1.05, draw: m => { m.box(0, 0.06, 0.45, 0.08, 0.06, 0.86, BLACK); m.box(0, 0.06, 0.12, 0.8, 0.06, 0.08, BLACK); m.box(0, 0.1, 0.12, 0.08, 0.6, 0.08, BLACK); m.box(0, 0.5, 0.5, 0.44, 0.36, 0.6, STEEL); m.box(0, 0.86, 0.5, 0.36, 0.1, 0.56, T("#8a1f26", Pat.None, 0.4)); m.box(0, 0.4, 0.5, 0.34, 0.1, 0.5, BLACK, { under: true }); m.at(0, 0.6, 0.82, 0, () => X.wheel(m, 0, 0.05, 0, 0, 0.13, 10, BLACK, STEEL)); for (let k = 0; k < 4; k++) m.bar([0.2, 0.78, 0.3 + k * 0.13], [0.34, 0.62, 0.32 + k * 0.12], 0.04, T("#a8865f", Pat.None, 0.5)); } });
const hoist = (): Item => ({ w: 0.9, d: 1.5, h: 1.9, solid: [{ x: 0, z: 0.7, w: 0.8, d: 1.4, h: 1.6 }], draw: m => { const c = T("#e0862a", Pat.None, 0.4); for (const s of [-1, 1]) m.box(s * 0.3, 0.06, 0.75, 0.07, 0.08, 1.4, c, { under: true }); m.box(0, 0.06, 0.12, 0.7, 0.08, 0.08, c); m.box(0, 0.1, 0.12, 0.1, 1.4, 0.1, c); m.bar([0, 1.45, 0.1], [0, 1.85, 1.2], 0.08, c); m.bar([0, 0.6, 0.18], [0, 1.6, 0.55], 0.06, CHROME); m.bar([0, 1.84, 1.18], [0, 1.3, 1.18], 0.02, STEEL); } });
/** a stack of planks or pipes on arms; coils of wire */
const lengths = (k: number): Item => ({ w: 3.2, d: 0.8, h: 1.8, clear: 0.8, draw: m => { for (const x of [-1.2, 0, 1.2]) { m.box(x, 0, 0.08, 0.1, 1.8, 0.1, T("#2f5f9c")); for (const y of [0.3, 0.8, 1.3]) m.box(x, y, 0.4, 0.07, 0.07, 0.7, T("#2f5f9c"), { under: true }); } for (const [j, y] of [0.37, 0.87, 1.37].entries()) for (let i = 0; i < 4; i++) { if ((j + k) % 2) m.at(0, y + 0.055, 0.16 + i * 0.16, Math.PI / 2, () => m.roll(0, 0, -1.5 + i * 0.04, 1.5, 0.055, STEEL, 7)); else m.box(i * 0.04, y, 0.15 + i * 0.16, 3.0, 0.1, 0.14, mat(i % 2 ? "#c9a878" : "#b08a58", Layer.Wood, 0.1)); } } });
/** a forklift */
const forklift = (): Item => ({ w: 1.2, d: 2.6, h: 2.1, draw: m => { const c = T("#e3a51f", Pat.None, 0.5); m.box(0, 0.25, 0.85, 1.05, 0.6, 1.5, c, { under: true }); m.box(0, 0.85, 0.35, 1.0, 0.25, 0.5, c); m.soft(0, 0.85, 0.85, 0.5, 0.12, 0.5, BLACK); m.box(0, 0.95, 0.62, 0.48, 0.45, 0.1, BLACK); for (const s of [-1, 1]) { m.bar([s * 0.45, 0.85, 1.5], [s * 0.42, 2.0, 1.2], 0.05, BLACK); m.bar([s * 0.45, 1.05, 0.2], [s * 0.42, 2.0, 0.4], 0.05, BLACK); m.box(s * 0.3, 0.05, 1.72, 0.1, 2.0, 0.12, STEEL); m.box(s * 0.25, 0.08, 2.2, 0.12, 0.05, 0.85, BLACK, { under: true }); for (const z of [0.3, 1.4]) m.at(s * 0.5, 0.24, z, Math.PI / 2, () => m.roll(0, 0, -0.09, 0.09, 0.24, BLACK, 12)); } m.box(0, 2.0, 0.8, 0.95, 0.04, 0.95, BLACK, { under: true }); m.bar([0, 1.0, 1.4], [0, 1.15, 1.25], 0.03, BLACK); m.box(0, 0.85, 1.42, 0.7, 0.3, 0.1, c); } });
/** a twenty-foot container, its doors to the front; goods in bulk, wrapped, on their pallets */
const container = (k: number): Item => ({ w: 2.44, d: 6.06, h: 2.6, draw: m => { const c = { ...T(at(["#a8452f", "#2f5f8c", "#3f7a55", "#c98a2f", "#6d7478", "#8a3f5a"], k), Pat.None, 0.3), pat: Pat.Slats }, e = T("#3c4246", Pat.None, 0.3); m.box(0, 0.12, 3.03, 2.44, 2.48, 6.06, c); m.box(0, 0, 3.03, 2.3, 0.12, 5.9, e); for (const x of [-0.9, -0.35, 0.35, 0.9]) m.box(x, 0.2, 6.08, 0.05, 2.3, 0.04, STEEL); m.box(0, 0.14, 6.07, 0.03, 2.44, 0.02, e); } });
const bulk = (k: number): Item => ({ w: 2.5, d: 2.5, h: 1.2 + (k % 3) * 0.55, draw: m => { const h = 1.2 + (k % 3) * 0.55, c = at([mat("#c39a68", Layer.Blocks, 0.05), T("#cfd6da", Pat.None, 0.6), mat("#ad845a", Layer.Blocks, 0.05), T("#4f6f8a", Pat.None, 0.5)], k >> 1), b = mat("#a5794c", Layer.Planks, 0.1); for (const x of [-0.63, 0.63]) for (const z of [0.62, 1.88]) { m.box(x, 0, z, 1.18, 0.14, 1.18, b, { skip: "t" }); m.box(x, 0.14, z, 1.14, h - 0.14, 1.14, c); } } });

/** a warehouse's racks and pallets, a workshop's lifts and benches */
export function shedOf(F: Fit): void {
  const { f, out, p, room, r, P, long, short, lite, A } = F, k = p.nth, garage = room.kind === "garage", H = f.ceil, paint = at(["#2f6fb5", "#c8322b", "#3f8a52", "#e0862a", "#5d6468", "#c9a03f", "#6a4f8a"], k + p.seed % 4);
  out.floor = at([mat("#a9a59c", Layer.Concrete, 0.25), mat("#8f9a94", Layer.Concrete, 0.5), mat("#b5ab98", Layer.Concrete, 0.2), mat("#9a6a5a", Layer.Concrete, 0.45)], k); out.wall = garage ? at([S("#d9d5ca"), mat("#c9c4b8", Layer.Blocks, 0.05), S("#d3dad6"), S("#ddd0b4"), S("#c9d3da"), S("#d8c9bd")], k + p.seed % 5) : mat(at(["#c3c6c7", "#b9c4cc", "#cfc9ba", "#bfc9bd", "#d3cfc9"], k + p.seed % 3), Layer.Metal, 0.1); out.ceil = mat("#aeb3b5", Layer.Metal, 0.1); out.skirting = null; out.dado = garage || k % 2 ? { m: T(paint, Pat.None, 0.25), h: garage ? 1.2 : 0.8 } : null;
  if (garage) {
    const w = f.b.x1 - f.b.x0, deep = f.b.z1 - f.b.z0, n = lite ? 2 : Math.max(1, Math.min(4, Math.floor(w / 4.4))), rows = Math.max(1, Math.min(lite ? 1 : 3, Math.floor((deep - 1.5) / 8.6))), line = mat("#d8b32c", Layer.Concrete, 0.1);
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const x = f.b.x0 + (i + 0.5) * w / n, z = f.b.z0 + (j + 0.5) * deep / rows; if ((i + j * 2 + k) % 4 === 3) { f.put(hoist(), x - 0.6, z - 0.75, 0, 0.3); f.put(engine(), x + 0.8, z - 0.4, 0.3, 0.2); f.put(chest(paint), x + 0.2, z + 1.2, 0.2, 0.2); } else if (!f.put(I.carLift(r), x, z - 2.6, j % 2 ? Math.PI : 0) && deep > 6) f.put(I.carLift(r), x, f.b.z0 + 0.8, 0); if (i + 1 < n) f.put(chest(at(["#c8322b", "#2f6fb5", "#2b2d31"], i + j + k)), x + w / n / 2, z + 1.4, 1.2, 0.3); }
    f.extras.push(m => { for (const q of f.placed) if (q.item.d === 5.2) m.at(q.x, 0.006, q.z, q.yaw, () => { for (const s of [-1, 1]) m.quad([s * 2.1 - 0.05, 0, 5.6], [s * 2.1 + 0.05, 0, 5.6], [s * 2.1 + 0.05, 0, -0.3], [s * 2.1 - 0.05, 0, -0.3], line); }); });
    const like = (q: Face): number => q.len - q.doors.length * 3 + r() * 5;
    for (let i = 0; i < 4; i++) f.wall(I.workbench(P, 2.2), like); f.wall(compressor(), () => r()); f.wall(engine(), () => r()); for (let i = 0; i < 2; i++) f.wall(I.bookcase(P, 1.6, 2, Layer.Cans), like);
    for (let i = 0; i < (lite ? 3 : 9); i++) f.wall(at([I.tyres(r), I.boxes(r, 1.4), I.drums()], i + k), () => r()); if (A > 90) f.wall(lengths(k), like); f.wall(I.sofa(P, 2, r), () => r()); f.wall(I.waterCooler(), () => r());
    f.hang(["picture", "calendar", "hangers"], 3, k, [PIC.notice, PIC.map]);
  } else {
    const h = Math.min(k % 2 ? 5.4 : 4.0, H - 1.4), way = k % 3; let left = lite ? 6 : 14;
    // racks along the long walls, then in rows across the floor; or goods stacked in blocks; or lengths of pipe and timber
    for (const q of [...f.shape.faces].sort((a, b) => b.len - a.len)) if (left > 0 && q.kind !== "open") left -= way === 2 ? f.run(q, 0.9, 3.3, 3.4, 1.8, () => lengths(k)) : f.run(q, 1.15, 2.4, 5.2, Math.min(h, 2), w => I.rack(r, w, h));
    const along = f.b.x1 - f.b.x0 > f.b.z1 - f.b.z0;
    if (short > 12 && way !== 1) { const lines = Math.floor((short - 8) / 5), each = Math.floor((long - 9) / 5.6); for (let i = 0; i < lines && left > 0; i++) for (let s = 0; s < each && left > 0; s++) { const u = -(each - 1) / 2 * 5.6 + s * 5.6, v = (i - (lines - 1) / 2) * 5; if (f.put(I.rack(r, 5.2, h), f.mid[0] + (along ? u : v), f.mid[1] + (along ? v : u), along ? 0 : Math.PI / 2, 0.5)) left--; } }
    else if (way === 1) { const nu = Math.floor((long - 5) / 4.2), nv = Math.max(1, Math.floor((short - 4.5) / 4.2)); let n = 0; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) for (const [a, b] of [[-0.62, -0.6], [0.62, -0.6], [-0.62, 0.6], [0.62, 0.6]] as const) { if (n >= (lite ? 10 : 34)) break; const u = (i - (nu - 1) / 2) * 4.2 + a, v = (j - (nv - 1) / 2) * 4.2 + b; if (r() < 0.85 && f.put(I.pallet(r), f.mid[0] + (along ? u : v), f.mid[1] + (along ? v : u) - 0.55, 0)) n++; } }
    if (A > 120) f.put(forklift(), f.b.x0 + (f.b.x1 - f.b.x0) * 0.55, f.b.z0 + (f.b.z1 - f.b.z0) * 0.5, 0.5, 0.5); for (let i = 0; i < (lite ? 3 : 8); i++) f.put(I.pallet(r), f.b.x0 + (0.15 + r() * 0.7) * (f.b.x1 - f.b.x0), f.b.z0 + (0.15 + r() * 0.7) * (f.b.z1 - f.b.z0), r() * 0.3, 0.7);
    // a big one's goods in bulk: containers just come in, whole pallets wrapped, the lanes painted between
    if (A > 250) { const n = Math.min(lite ? 4 : 10, Math.floor(A / 110)), turn = along ? Math.PI / 2 : 0; for (let i = 0, tries = 0; i < n && tries < n * 4; tries++) { const u = (r() - 0.5) * (long - 8), v = (r() - 0.5) * (short - 6), box = (tries + k) % 3 === 0 ? container(k + tries) : bulk(k + tries); if (f.put(box, f.mid[0] + (along ? u - box.d / 2 : v), f.mid[1] + (along ? v : u - box.d / 2), turn, 1.2)) i++; } }
    f.wall(I.drums(), () => r()); f.wall(I.desk(P, 1.4), q => -Math.min(...f.grid.anchors.map(a => Math.hypot(a[0] - q.a[0], a[1] - q.a[1])), 50)); f.wall(I.files(0.92), () => r()); f.hang(["picture", "calendar"], 2, k, [PIC.notice]);
  }
  f.light("highbay", Math.max(6, long / 5), 3.4, true);
}

