/**
 * An opened building, built: its shell (every storey's outside wall as it's drawn from afar, the roofs) and,
 * storey by storey, the inside: the outside wall again with real holes where its windows and doors are,
 * their frames and glass, the rooms' floors, walls and ceilings, the stairs, the furniture; all of it
 * lit once from the windows and the lamps; what's solid (walls and slabs, the furniture); the doors that
 * open, the lamps, and the places somebody could stand or sit. Plain arrays, no three.js: it runs in the
 * buildings' worker (../blocksBuilder.ts), or right here in the tests.
 *
 * Geometry is in the tile's own coordinates (as the tile's buildings are), solids and spots in the world's.
 */
import { Geo, type GeoArrays, type P2, type Paint, rgb, triangulate, ringArea } from "../blocks/mesh";
import { FEWEST, placesIn } from "../diwaniyas/places";
import { keeperOf } from "../diwaniyas/keepers";
import { keepsOf } from "../blocks/keeps";
import { ROOF_DROP, roofOf, TOWER_H, wallFaces, domeOf, minaretOf, type WallFace } from "../blocks/draw";
import { balconies, edgeLength, floorY, frameYaw, fromFrame, fullLevels, LANDING, OUTER_T, outerDoors, toFrame, WALL_T, type Plan } from "../blocks/plan";
import { doorTint, Fill, grilleOf, SPEC, SPECS, windowHash, type DoorName, type Opening } from "../blocks/specs";
import { Layer } from "../blocks/textures";
import { SHOP_TYPES } from "../blocks/signs";
import { boundsOf, drawIn, splitPoly } from "./poly";
import { flightOf, layoutStorey, type Doorway, type Room, type RoomKind, type Storey } from "./layout";
import { furnish, homeFor, type Face, type Furnished, type Home, type Shape } from "./furnish";
import { mat, Mesher, Pat, RoomLight, type InteriorArrays, type Mat, type Pane } from "./mesher";
import { ROW, walkOf, type Walk } from "./walk";

/** how a door that opens looks and moves */
export const LEAVES = ["timber", "glass", "steel", "gate", "shutter", "lift", "slide"] as const;
export type LeafKind = (typeof LEAVES)[number];

/** a door that opens */
export interface BuiltDoor {
  /** its middle at the sill (world), the unit vector out of the building (or out of the flat), its size */
  x: number; y: number; z: number; nx: number; nz: number; w: number; h: number;
  leaf: LeafKind;
  /** two leaves */
  pair: boolean;
  /** opens by itself when somebody comes up to it */
  auto: boolean;
  /** what's behind it, and (in a shop) what it sells */
  into: RoomKind;
  outer: boolean;
  shop: string | null;
  /** its timber */
  seed: number;
  /** a gate's colour (0xrrggbb) */
  paint?: number;
}
export interface BuiltSpot { kind: string; x: number; y: number; z: number; yaw: number; room: RoomKind; shop: string | null; /** (as in items.ts) */ up?: number; low?: boolean; tag?: string }
/** a room you can be in (world): its outline, its floor and ceiling */
export interface BuiltRoom { kind: RoomKind; unit: number; ring: Float32Array; y0: number; y1: number; shop: string | null; windows: number }

export interface BuiltStorey {
  s: number;
  outer: GeoArrays | null;
  inner: InteriorArrays | null;
  glass: InteriorArrays | null;
  /** walls, slabs, stairs: boxes (7 numbers each, as ../blocks.ts BlockSolids) and triangles; then the furniture */
  boxes: Float32Array;
  tris: Float32Array;
  things: Float32Array;
  /** the clear glass in the walls: solid, but seen through */
  clear: Float32Array;
  doors: BuiltDoor[];
  spots: BuiltSpot[];
  rooms: BuiltRoom[];
  /** ceiling lamps, x, y, z each (world), for the few real lights */
  lamps: Float32Array;
  ms: number;
  /** the way up (world x, z each): the foot of the stairs, their half landing at the end of the first flight and at the start of the second, the top (null: none from here) */
  climb: [number, number, number, number, number, number, number, number] | null;
  /** where there's room to walk */
  walk: Walk;
  /** only some of its shops are open: those round where you are (a long parade) */
  part: boolean;
}
export interface BuiltShell {
  /** the outside walls as they look from afar, storey by storey, then the roofs and the stairs' head */
  outer: GeoArrays | null;
  /** each storey's part of the index: first, count (the storeys, then the stairs' head) */
  parts: [number, number][];
  /** a storey's plain solid (it's shut): boxes and triangles, storey by storey */
  shut: { boxes: Float32Array; tris: Float32Array }[];
  /** what's always solid: the roofs, the parapets */
  boxes: Float32Array;
  tris: Float32Array;
  /** floors' levels (world y): each storey's, then the roof's */
  floors: number[];
  lift: { x: number; z: number; yaw: number; w: number; d: number; nx: number; nz: number } | null;
}

const hyp = (a: number, b: number): number => Math.sqrt(a * a + b * b);

/** a facade quad facing `n`, whichever way round its corners come */
function faced(g: Geo, p: [number, number, number][], n: [number, number, number], pt: Paint): void {
  const [a, b, c] = p as [[number, number, number], [number, number, number], [number, number, number]];
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  if (d < 0) g.quad(p[3]!, p[2]!, p[1]!, p[0]!, n, pt); else g.quad(p[0]!, p[1]!, p[2]!, p[3]!, n, pt);
}

/** the part of an outside wall that's one storey's */
function storeyBand(p: Plan, w: WallFace, s: number): [number, number] {
  return [s === w.storey0 ? w.y0 : floorY(p, s), s === w.storey1 - 1 ? w.y1 : floorY(p, s + 1)];
}

/** triangles of a polygon, as solid from above and from below */
function slab(out: number[], poly: P2[], y: number, place: (x: number, z: number) => P2, both = true): void {
  const t = triangulate(poly);
  for (let k = 0; k < t.length; k += 3) {
    const [a, b, c] = [poly[t[k]!]!, poly[t[k + 1]!]!, poly[t[k + 2]!]!], up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0;
    const q = up ? [a, b, c] : [a, c, b], w = q.map(v => place(v[0], v[1]));
    for (const v of w) out.push(v[0], y, v[1]);
    if (both) for (const v of [w[0]!, w[2]!, w[1]!]) out.push(v[0], y, v[1]);
  }
}

/** a polygon less a rectangle: the pieces round it */
function without(poly: P2[], q: { x0: number; x1: number; z0: number; z1: number }): P2[][] {
  const out: P2[][] = [];
  let mid = [poly];
  const take = (axis: "x" | "z", at: number, low: boolean) => { const next: P2[][] = []; for (const m of mid) { const { lo, hi } = splitPoly(m, axis, at); out.push(...(low ? lo : hi)); next.push(...(low ? hi : lo)); } mid = next; };
  take("x", q.x0, true); take("x", q.x1, false); take("z", q.z0, true); take("z", q.z1, false);
  return out;
}

/** a polygon less a circle: wedges round it */
export function round(poly: P2[], cx: number, cz: number, R: number, n = 24): P2[][] {
  // (what's on the far side of a line, for an outline of any shape: turned so the line's upright, cut, turned back)
  const half = (l: P2[][], nx: number, nz: number, d: number): P2[][] => l.flatMap(r => splitPoly(r.map(([x, z]) => [x * nx + z * nz, z * nx - x * nz] as P2), "x", d).hi.map(q => q.map(([u, v]) => [u * nx - v * nz, u * nz + v * nx] as P2)));
  const out: P2[][] = [];
  for (let k = 0; k < n; k++) {
    const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, am = (a0 + a1) / 2;
    let l = half([poly], -Math.sin(a0), Math.cos(a0), -Math.sin(a0) * cx + Math.cos(a0) * cz);
    l = half(l, Math.sin(a1), -Math.cos(a1), Math.sin(a1) * cx - Math.cos(a1) * cz);
    l = half(l, Math.cos(am), Math.sin(am), Math.cos(am) * cx + Math.sin(am) * cz + R * Math.cos((a1 - a0) / 2));
    for (const r of l) if (r.length >= 3 && ringArea(r) > 1e-3) out.push(r);
  }
  return out;
}

/** a building's shell */
export function buildShell(p: Plan, ox: number, oz: number): BuiltShell {
  const g = new Geo(2048), faces = wallFaces(p), parts: [number, number][] = [], shut: BuiltShell["shut"] = [], full = fullLevels(p);
  const W = (x: number, z: number): P2 => [x + ox, z + oz];
  for (let s = 0; s < p.levels; s++) {
    const first = g.ni;
    for (const w of faces) {
      if (s < w.storey0 || s >= w.storey1) continue;
      const a = w.ring[w.edge]!, b = w.ring[(w.edge + 1) % w.ring.length]!, [y0, y1] = storeyBand(p, w, s);
      g.facade(a, b, 0, hyp(b[0] - a[0], b[1] - a[1]), y0, y1, w.F, w.paint);
    }
    parts.push([first, g.ni - first]);
    // (shut, it's a block: its outline from its floor to the next)
    const ring = s >= full && p.ann ? p.ann.ring : p.ring, y0 = s === 0 ? p.foot : floorY(p, s) - 0.25, y1 = floorY(p, s + 1) - 0.25, tris: number[] = [], boxes: number[] = [];
    solid(ring, y0, y1, boxes, tris, ox, oz);
    shut.push({ boxes: new Float32Array(boxes), tris: new Float32Array(tris) });
  }
  // the roofs (a hole where the stairs come up)
  const roof: Paint = { col: rgb(p.look.roof), layer: Layer.Concrete }, tris: number[] = [], boxes: number[] = [];
  const hole = p.tower && p.core ? p.core.stair : null, F = (r: P2[]) => r.map(([x, z]) => fromFrame(p.frame, x, z));
  const inF = (r: P2[]) => r.map(([x, z]) => toFrame(p.frame, x, z));
  const lay = (ring: P2[], y: number, cut: { x0: number; x1: number; z0: number; z1: number } | null, less: P2[] | null) => {
    let pieces = [inF(ring)];
    if (less) { const b = boundsOf(inF(less)); pieces = pieces.flatMap(q => without(q, b)); }
    if (cut) pieces = pieces.flatMap(q => without(q, cut));
    for (const q of pieces) { const r = F(q); g.flat(r, triangulate(r), y, roof); slab(tris, r, y, W); }
  };
  if (p.kind === "mosque") {
    const d = domeOf(p);
    for (const q of round(p.ring, d.x, d.z, d.R * 1.02)) { g.flat(q, triangulate(q), p.top - ROOF_DROP, roof); }
    slab(tris, p.ring, p.top - ROOF_DROP, W);
    const mt = minaretOf(p);
    if (mt) boxes.push(mt.x + ox, (p.top + p.foot + mt.h) / 2, mt.z + oz, 1.3, (p.foot + mt.h - p.top) / 2, 1.3, 0);
  } else if (p.ann) { lay(p.ring, p.top - ROOF_DROP, null, p.ann.ring); lay(p.ann.ring, p.ann.top - ROOF_DROP, hole, null); }
  else lay(p.ring, p.top - ROOF_DROP, hole, null);
  // the parapets
  for (const [ring, y] of [[p.ring, p.top], ...(p.ann ? [[p.ann.ring, p.ann.top]] : [])] as [P2[], number][]) for (let k = 0; k < ring.length; k++) {
    const a = ring[k]!, b = ring[(k + 1) % ring.length]!, L = hyp(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
    boxes.push((a[0] + b[0]) / 2 - nx * 0.13 + ox, y + p.para / 2 - 0.05, (a[1] + b[1]) / 2 - nz * 0.13 + oz, L / 2, p.para / 2 + 0.05, 0.13, Math.atan2(-(b[1] - a[1]), b[0] - a[0]));
  }
  if (p.tower) {
    const first = g.ni, y = roofOf(p), t = p.tower, pt: Paint = { col: rgb(p.look.high.col), layer: p.look.high.layer, seed: p.seed };
    for (let k = 0; k < 4; k++) g.facade(t[k]!, t[(k + 1) % 4]!, 0, edgeLength(t, k), y - ROOF_DROP, y + TOWER_H, null, pt);
    g.flat(t, [0, 1, 2, 0, 2, 3], y + TOWER_H, roof);
    parts.push([first, g.ni - first]);
    const b: number[] = [], tt: number[] = [];
    solid(t, y, y + TOWER_H, b, tt, ox, oz);
    shut.push({ boxes: new Float32Array(b), tris: new Float32Array(tt) });
  }
  const floors: number[] = [];
  for (let s = 0; s <= p.levels; s++) floors.push(floorY(p, s));
  let lift: BuiltShell["lift"] = null;
  if (p.core?.lift && p.levels > 1) {
    const q = p.core.lift, [x, z] = fromFrame(p.frame, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2);
    lift = { x: x + ox, z: z + oz, yaw: frameYaw(p.frame), w: q.x1 - q.x0 - WALL_T, d: q.z1 - q.z0 - WALL_T, nx: -p.frame.uz, nz: p.frame.ux };
  }
  return { outer: g.arrays(), parts, shut, boxes: new Float32Array(boxes), tris: new Float32Array(tris), floors, lift };
}

/** an outline's block: a box if one fits it, else its walls and top */
function solid(r: P2[], y0: number, y1: number, boxes: number[], tris: number[], ox: number, oz: number): void {
  // (a box if the outline's square enough)
  let best: number[] | null = null, bestA = Infinity;
  for (let k = 0; k < r.length; k++) {
    const a = r[k]!, b = r[(k + 1) % r.length]!, L = hyp(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) continue;
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of r) { const u = x * ux + z * uz, v = -x * uz + z * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0);
    if (A < bestA) { bestA = A; const u = (u0 + u1) / 2, v = (v0 + v1) / 2; best = [u * ux - v * uz + ox, (y0 + y1) / 2, u * uz + v * ux + oz, (u1 - u0) / 2, (y1 - y0) / 2, (v1 - v0) / 2, Math.atan2(-uz, ux)]; }
  }
  if (best && ringArea(r) > 0.95 * bestA) { boxes.push(...best); return; }
  for (let k = 0; k < r.length; k++) {
    const a = r[k]!, b = r[(k + 1) % r.length]!;
    tris.push(a[0] + ox, y0, a[1] + oz, b[0] + ox, y0, b[1] + oz, b[0] + ox, y1, b[1] + oz, a[0] + ox, y0, a[1] + oz, b[0] + ox, y1, b[1] + oz, a[0] + ox, y1, a[1] + oz);
  }
  slab(tris, r, y1, (x, z) => [x + ox, z + oz], false);
}

/** a room's inner outline and its faces, with the doorways and windows in them */
export function shapeOf(st: Storey, room: Room, seed: number): Shape {
  const sides = st.sides[room.id]!, { pts, from } = drawIn(sides), faces: Face[] = [], n = pts.length;
  for (let k = 0; k < n; k++) {
    const a = pts[k]!, b = pts[(k + 1) % n]!, len = hyp(b[0] - a[0], b[1] - a[1]);
    if (len < 0.004) continue;
    const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, src = from[k]!, side = src >= 0 ? sides[src]! : null;
    const f: Face = { a, b, len, ux, uz, nx: uz, nz: -ux, kind: side ? side.kind : "end", doors: [], windows: [], leaves: [] };
    if (f.kind !== "open") {
      const reach = side ? side.inset + 0.03 : 0;
      st.doors.forEach((d, id) => {
        if (d.a !== room.id && d.b !== room.id) return;
        const o = (d.x - a[0]) * f.nx + (d.z - a[1]) * f.nz, t = (d.x - a[0]) * ux + (d.z - a[1]) * uz;
        if (o > 0.02 || o < -reach || Math.abs(d.ux * uz - d.uz * ux) > 0.05 || t < 0.02 || t > len - 0.02) return;
        f.doors.push({ t0: Math.max(0, t - d.w / 2), t1: Math.min(len, t + d.w / 2), h: d.h, id });
      });
      if (f.kind === "outer") st.windows.forEach((w, id) => {
        if (w.room !== room.id) return;
        const e0 = st.ring[w.edge]!, e1 = st.ring[(w.edge + 1) % st.ring.length]!, L = hyp(e1[0] - e0[0], e1[1] - e0[1]), ex = (e1[0] - e0[0]) / L, ez = (e1[1] - e0[1]) / L;
        if (ex * ux + ez * uz < 0.999 || Math.abs((a[0] - e0[0]) * -ez + (a[1] - e0[1]) * ex + OUTER_T) > 0.03) return;
        const u = (a[0] - e0[0]) * ex + (a[1] - e0[1]) * ez, t0 = Math.max(0, w.open.u0 - u), t1 = Math.min(len, w.open.u1 - u);
        if (t1 - t0 < 0.1) return;
        const h = windowHash(w.open.bay, st.s, seed), sp = SPECS[st.walls[w.edge]!.spec]!;
        f.windows.push({ t0, t1, y0: w.open.y0, y1: Math.min(w.open.y1, st.ceil - 0.02), arch: w.open.arch, id, drawn: h.drawn * sp.curtain });
      });
    }
    faces.push(f);
  }
  return { pts, faces, area: ringArea(pts) };
}

const FRAME_COL = new Map<number, Mat>();
function frameMat(spec: number): Mat {
  let m = FRAME_COL.get(spec);
  if (!m) { const c = SPECS[spec]!.frame; FRAME_COL.set(spec, m = { c: [Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255)], layer: Layer.Plain, gloss: 0.5, glow: 0, own: false }); }
  return m;
}
/** glass: (its red) how much it hides of a room by day seen from outside; a home's, a shop's */
const BLIND = mat("#d3c9b6", Layer.Curtain);
const PANE: Mat = { c: [150, 0, 0], layer: 0, gloss: 1, glow: 0, own: false }, SHOP_PANE: Mat = { ...PANE, c: [58, 0, 0] };
/** is it glass you see right in by? (a shop's front) */
const isClear = (spec: number): boolean => { const f = SPECS[spec]!.fill; return f === Fill.ShopWindow || f === Fill.ShopRow; };
const GRILLE = mat("#33363a", Layer.Plain, 0.3);
const SILL = mat("#e6e0d4", Layer.Marble, 0.6);

/** which way a room's door stands open: into which room, towards which end of the wall, flat against it if there's room */
interface Swing { room: number; side: -1 | 1; flat: boolean }
const PRIVATE: Partial<Record<RoomKind, number>> = { bath: 5, store: 4, stock: 4, maid: 4, bedroom: 4, master: 4, dressing: 3, laundry: 3, study: 3, kitchen: 2, meeting: 3, classroom: 3, teachers: 3, pantry: 3, clinic: 2, ablution: 3, family: 2, majlis: 2, dining: 2, living: 1, open: 2 };

function swingOf(st: Storey, d: Doorway, shapes: (Shape | null)[], id: number): Swing | null {
  if (d.leaf !== "ajar" || d.b < 0) return null;
  const pa = PRIVATE[st.rooms[d.a]!.kind] ?? 0, pb = PRIVATE[st.rooms[d.b]!.kind] ?? 0;
  let perp: Swing | null = null;
  for (const room of pa > pb ? [d.a, d.b] : [d.b, d.a]) {
    const f = shapes[room]?.faces.find(q => q.doors.some(e => e.id === id));
    if (!f) continue;
    const e = f.doors.find(q => q.id === id)!, dir = f.ux * d.ux + f.uz * d.uz > 0 ? 1 : -1;
    // (clear wall beside the doorway, no other door in it, no window it would cover)
    const free = (t0: number, t1: number) => t0 >= 0.02 && t1 <= f.len - 0.02 && !f.doors.some(q => q !== e && q.t1 > t0 - 0.1 && q.t0 < t1 + 0.1) && !f.windows.some(w => w.t1 > t0 && w.t0 < t1);
    const after = free(e.t1, e.t1 + d.w + 0.04), before = free(e.t0 - d.w - 0.04, e.t0);
    if (after || before) return { room, side: (after ? dir : -dir) as -1 | 1, flat: true };
    perp ??= { room, side: ((f.len - e.t1 < e.t0 ? dir : -dir)) as -1 | 1, flat: false };
  }
  return perp;
}

/** the leaf's timber (or steel), by its own number: the same the shader shows from outside */
export { doorTint };

/** one storey of an opened building */
export function buildStorey(p: Plan, s: number, ox: number, oz: number, lite: boolean, focus = -1, plainly = false): BuiltStorey | null {
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  const st = layoutStorey(p, s, focus);
  if (!st) return null;
  const fr = p.frame, Y = p.f0 + st.y, yaw = frameYaw(fr), W = (x: number, z: number): P2 => { const [a, b] = fromFrame(fr, x, z); return [a + ox, b + oz]; };
  const g = new Geo(2048), m = new Mesher(fr.ox, fr.oz, fr.ux, fr.uz, Y, 16384), gl = new Mesher(fr.ox, fr.oz, fr.ux, fr.uz, Y, 1024);
  m.lite = lite;
  const boxes: number[] = [], clear: number[] = [], tris: number[] = [], things: number[] = [], doors: BuiltDoor[] = [], spots: BuiltSpot[] = [], rooms: BuiltRoom[] = [], lampXYZ: number[] = [];
  const box = (to: number[], x: number, z: number, hw: number, hd: number, y0: number, y1: number, a: number) => { const [wx, wz] = W(x, z); to.push(wx, Y + (y0 + y1) / 2, wz, hw, (y1 - y0) / 2, hd, yaw + a); };
  const isHead = s === p.levels, big = p.kind === "warehouse" || p.kind === "hangar" || p.kind === "workshop" || p.kind === "shed";

  // ---- the rooms: their shapes, what's in them, their light ----------------------------------------------
  const shapes = st.rooms.map(r => (r.kind === "void" || r.kind === "lift" ? null : shapeOf(st, r, p.seed)));
  const swings = st.doors.map((d, id) => swingOf(st, d, shapes, id));
  swings.forEach((w, id) => {
    if (!w?.flat) return;
    const d = st.doors[id]!, f = shapes[w.room]!.faces.find(q => q.doors.some(e => e.id === id))!, e = f.doors.find(q => q.id === id)!, dir = f.ux * d.ux + f.uz * d.uz > 0 ? 1 : -1, on = w.side * dir > 0;
    f.leaves.push(on ? { t0: e.t1, t1: e.t1 + d.w + 0.03 } : { t0: e.t0 - d.w - 0.03, t1: e.t0 });
  });
  const homes = new Map<number, Home>(), home = (u: number): Home => homes.get(u) ?? homes.set(u, homeFor(p, u, s)).get(u)!;
  const fur: (Furnished | null)[] = st.rooms.map((r, k) => { const sh = shapes[k]; return sh ? furnish(p, st, r, sh, home(r.unit), lite, plainly) : null; });
  // (rooms open to each other share their light)
  const panes: Pane[][] = shapes.map(sh => (sh ? sh.faces.flatMap(f => f.windows.map(w => ({ x: f.a[0] + f.ux * (w.t0 + w.t1) / 2, y: (w.y0 + w.y1) / 2, z: f.a[1] + f.uz * (w.t0 + w.t1) / 2, nx: f.nx, nz: f.nz, area: (w.t1 - w.t0) * (w.y1 - w.y0) }))) : []));
  st.doors.forEach(d => { if (d.b < 0 && (d.kind === "balcony" || DOORS_GLASS.has(d.kind!))) panes[d.a]!.push({ x: d.x, y: 1.2, z: d.z, nx: d.uz, nz: -d.ux, area: d.w * d.h * 0.8 }); });
  const lights = new Map<number, RoomLight>(), seen = new Map<number, number>();
  st.rooms.forEach((r, k) => {
    if (!shapes[k]) return;
    const with_ = [k, ...st.shared.filter(q => q.open && (q.a === k || q.b === k)).map(q => (q.a === k ? q.b : q.a))].filter(q => shapes[q]);
    const lamps = with_.flatMap(q => fur[q]!.lamps.map(l => ({ ...l, y: l.y - st.y })));
    lights.set(r.id, new RoomLight(with_.flatMap(q => panes[q]!), lamps, with_.reduce((a, q) => a + shapes[q]!.area, 0)));
    let on = 0;
    for (const f of shapes[k]!.faces) for (const w of f.windows) { const q = st.windows[w.id]!, sp = SPECS[st.walls[q.edge]!.spec]!; if (windowHash(q.open.bay, s, p.seed).lit <= sp.lit) on = 255; }
    seen.set(r.id, on);
  });

  // ---- the outside wall, with its holes -----------------------------------------------------------------
  const faces = wallFaces(p), ringT = isHead ? p.tower! : st.ring.map(([x, z]) => fromFrame(fr, x, z));
  type Hole = { o: Opening; door: Doorway | null; room: number };
  const holes = new Map<number, Hole[]>();
  const put = (edge: number, o: Opening, door: Doorway | null, room: number) => { const l = holes.get(edge) ?? holes.set(edge, []).get(edge)!; if (!l.some(h => h.o.bay === o.bay)) l.push({ o, door, room }); };
  for (const d of st.doors) if (d.b < 0 && d.open) put(d.edge!, d.open, d, d.a);
  for (const w of st.windows) put(w.edge, w.open, null, w.room);
  for (let k = 0; k < ringT.length; k++) {
    const a = ringT[k]!, b = ringT[(k + 1) % ringT.length]!, L = hyp(b[0] - a[0], b[1] - a[1]);
    const w = isHead ? null : faces.find(f => f.edge === k && s >= f.storey0 && s < f.storey1)!;
    const [y0, y1] = w ? storeyBand(p, w, s) : [Y - ROOF_DROP, Y + TOWER_H], F = w ? w.F : null, pt: Paint = w ? w.paint : { col: rgb(p.look.high.col), layer: p.look.high.layer, seed: p.seed };
    const own = [...(holes.get(k) ?? [])].sort((x, z) => x.o.u0 - z.o.u0);
    let u = 0;
    for (const { o } of own) {
      const h0 = Y + o.y0, h1 = Y + o.y1, hw = (o.u1 - o.u0) / 2, spring = o.arch ? h1 - hw : h1;
      g.facade(a, b, u, o.u0, y0, y1, F, pt);
      g.facade(a, b, o.u0, o.u1, y0, h0, F, pt);
      g.facade(a, b, o.u0, o.u1, h1, y1, F, pt);
      if (o.arch) {
        const c = (o.u0 + o.u1) / 2, n = 6;
        for (let q = 0; q < n; q++) { const a0 = q / n * Math.PI / 2, a1 = (q + 1) / n * Math.PI / 2; for (const sg of [-1, 1]) { const P = [[c + sg * Math.cos(a0) * hw, spring + Math.sin(a0) * hw], [c + sg * Math.cos(a1) * hw, spring + Math.sin(a1) * hw], [c + sg * hw, h1]] as [number, number][]; g.facadePoly(a, b, sg > 0 ? [P[0]!, P[2]!, P[1]!] : P, F, pt); } }
      }
      u = o.u1;
    }
    g.facade(a, b, u, L, y0, y1, F, pt);
    if (isHead && k === 0) g.flat(ringT, [0, 1, 2, 0, 2, 3], Y + TOWER_H, { col: rgb(p.look.roof), layer: Layer.Concrete });
    // what's solid of it: the wall between its doors (the windows' glass too), and over them
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, by = Math.atan2(-uz, ux), T = isHead ? 0.16 : OUTER_T;
    const part = (to: number[], u0: number, u1: number, lo: number, hi: number) => { if (u1 - u0 < 0.02 || hi - lo < 0.02) return; const c = (u0 + u1) / 2; to.push(a[0] + ux * c + uz * T / 2 + ox, (lo + hi) / 2, a[1] + uz * c - ux * T / 2 + oz, (u1 - u0) / 2, (hi - lo) / 2, T / 2, by); };
    // (the clear glass of it apart: a shop's window hides nobody)
    const panes = isHead ? [] : own.filter(({ o }) => o.glass || isClear(st.walls[k]!.spec));
    const wall = (u0: number, u1: number, lo: number, hi: number) => {
      for (const { o } of panes) {
        const p0 = Math.max(u0, o.u0), p1 = Math.min(u1, o.u1), y0 = Math.max(lo, Y + o.y0), y1 = Math.min(hi, Y + (o.arch ? o.y1 - (o.u1 - o.u0) / 2 : o.y1));
        if (p1 - p0 < 0.02 || y1 - y0 < 0.02) continue;
        part(boxes, u0, p0, lo, hi); part(boxes, p0, p1, lo, y0); part(boxes, p0, p1, y1, hi); part(clear, p0, p1, y0, y1);
        u0 = p1;
      }
      part(boxes, u0, u1, lo, hi);
    };
    const lo = s === 0 ? p.foot : Y - 0.02, hi = isHead ? Y + TOWER_H : Y + st.h;
    let q = 0;
    for (const { o, door } of own.filter(h => h.door)) {
      const c = (o.u0 + o.u1) / 2, dw = door!.w / 2;
      wall(q, c - dw, lo, hi);
      wall(c - dw, c + dw, Y + door!.h, hi);
      if (s === 0) wall(c - dw, c + dw, lo, Y - 0.01);
      q = c + dw;
    }
    wall(q, L, lo, hi);
    // the holes' sides, frames, glass
    const aF = isHead ? toFrame(fr, a[0], a[1]) : st.ring[k]!, dF: P2 = [ux * fr.ux + uz * fr.uz, -ux * fr.uz + uz * fr.ux];
    for (const h of own) opening(k, a, ux, uz, aF, dF, h, pt);
  }

  /** a window or an outside door: its reveal, its frame and glass, the sill inside */
  function opening(edge: number, a: P2, ux: number, uz: number, aF: P2, dF: P2, hole: Hole, pt: Paint): void {
    const { o, door, room } = hole, spec = isHead ? 0 : st!.walls[edge]!.spec, sp = SPECS[spec]!, leafDoor = !!door && !o.glass, dp = leafDoor ? 0.26 : sp.recess;
    const P = (u: number, y: number, d: number): [number, number, number] => [a[0] + ux * u + uz * d, Y + y, a[1] + uz * u - ux * d];
    const T = isHead ? 0.16 : OUTER_T, jamb: Paint = { ...pt, layer: Layer.Render }, hw = (o.u1 - o.u0) / 2, c = (o.u0 + o.u1) / 2, spring = o.arch ? o.y1 - hw : o.y1, rec = leafDoor ? T : dp;
    faced(g, [P(o.u0, o.y0, 0), P(o.u0, o.y0, rec), P(o.u0, spring, rec), P(o.u0, spring, 0)], [ux, 0, uz], jamb);
    faced(g, [P(o.u1, o.y0, 0), P(o.u1, o.y0, rec), P(o.u1, spring, rec), P(o.u1, spring, 0)], [-ux, 0, -uz], jamb);
    if (!o.arch) faced(g, [P(o.u0, o.y1, 0), P(o.u1, o.y1, 0), P(o.u1, o.y1, rec), P(o.u0, o.y1, rec)], [0, -1, 0], jamb);
    faced(g, [P(o.u0, o.y0, -0.02), P(o.u1, o.y0, -0.02), P(o.u1, o.y0, rec), P(o.u0, o.y0, rec)], [0, 1, 0], { col: rgb("#d9d2c4"), layer: Layer.Marble });
    const arc = Array.from({ length: 11 }, (_, q) => { const t = Math.PI * (1 - q / 10); return [c + Math.cos(t) * hw, spring + Math.sin(t) * hw] as [number, number]; });
    if (o.arch) for (let q = 0; q < 10; q++) { const [u0, y0] = arc[q]!, [u1, y1] = arc[q + 1]!, mu = (u0 + u1) / 2 - c, my = (y0 + y1) / 2 - spring, l = hyp(mu, my) || 1; faced(g, [P(u0, y0, 0), P(u1, y1, 0), P(u1, y1, rec), P(u0, y0, rec)], [-mu / l * ux, -my / l, -mu / l * uz], jamb); }
    const L = lights.get(room);
    if (L) { m.light = L; gl.light = L; }
    m.seen = gl.seen = seen.get(room) ?? 0;
    if (leafDoor) return;
    // the frame, in the wall's own frame looking out (X along the wall, Z out)
    const wy = Math.atan2(-dF[1], dF[0]), F = frameMat(spec), W2 = o.u1 - o.u0, H = o.y1 - o.y0, t = 0.055, z = -(dp + 0.03);
    m.at(aF[0] + dF[0] * c, 0, aF[1] + dF[1] * c, wy, () => gl.at(aF[0] + dF[0] * c, 0, aF[1] + dF[1] * c, wy, () => {
      // (each piece of it without the faces that lie against the wall or against another piece)
      const bar = (x: number, y: number, w: number, h: number, skip: string, under = false) => m.box(x, y, z, w, h, 0.06, F, { skip, under });
      if (!o.arch) bar(0, o.y1 - t, W2 + 0.02, t + 0.01, "tlr", true); else for (let q = 0; q < 10; q++) m.bar([arc[q]![0] - c, arc[q]![1] - 0.02, z], [arc[q + 1]![0] - c, arc[q + 1]![1] - 0.02, z], t, F);
      const top = o.arch ? spring - o.y0 : H;
      for (const e of [-1, 1]) bar(e * (W2 / 2 - t / 2 + 0.005), o.y0, t + 0.01, top, e < 0 ? "tl" : "tr");
      if (o.glass) {
        // a shop's front: the posts, the transom, the plinth, the door's jambs
        const n = sp.mull + 1;
        for (let q = 1; q < n; q++) { const x = -W2 / 2 + q * W2 / n; if (Math.abs(x) < 0.95) bar(x, 2.44, 0.045, H - 2.44, "t"); else bar(x, 0, 0.045, H, "t"); }
        for (const e of [-1, 1]) { bar(e * 0.875, 0, 0.05, 2.44, "t"); const w0 = W2 / 2 - 0.9; if (w0 > 0.05) bar(e * (0.9 + w0 / 2), 0, w0, 0.16, e < 0 ? "l" : "r"); }
        bar(0, 2.41, W2, 0.06, "lr", true);
      } else {
        bar(0, o.y0, W2, t, "lr");
        const n = Math.round(sp.mull) + 1;
        for (let q = 1; q < n; q++) { const x = -W2 / 2 + q * W2 / n; bar(x, o.y0, 0.04, o.arch ? top + Math.sqrt(Math.max(0, hw * hw - x * x)) : H, "t"); }
        for (let q = 1; q <= sp.bars; q++) bar(0, o.y0 + q * H / (sp.bars + 1) - 0.018, W2, 0.036, "lr", true);
      }
      // the glass (a shop's is clear, wherever it is on its front)
      const glassy = o.glass || isClear(spec), pane = (x0: number, x1: number, y0: number, y1: number) => { if (x1 - x0 > 0.02 && y1 - y0 > 0.02) gl.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], glassy ? SHOP_PANE : PANE); };
      if (o.glass) { pane(-W2 / 2, W2 / 2, 2.44, o.y1); pane(-W2 / 2, -0.88, 0.16, 2.42); pane(0.88, W2 / 2, 0.16, 2.42); }
      else {
        pane(-W2 / 2, W2 / 2, o.y0, spring);
        if (o.arch) for (let q = 0; q < 10; q++) gl.quad([0, spring, z], [arc[q + 1]![0] - c, arc[q + 1]![1], z], [arc[q]![0] - c, arc[q]![1], z], [0, spring, z], PANE);
      }
      if (!door && !o.balcony && !o.arch) {
        // a shutter let down over it, a grille on a ground floor's: as the shader has them on the shut building
        const h = windowHash(o.bay, s, p.seed, sp.shut), A = P(o.u0, 0, 0.05), B = P(o.u1, 0, 0.05), y1 = o.y1 - H * h.down;
        if (h.down > 0) g.panel(A[0], A[2], B[0], B[2], Y + y1, Y + o.y1, SPEC.slats, { col: (h.lit * 7) % 1 < 0.6 ? [168, 166, 156] : [117, 102, 82] });
        if (grilleOf(spec, s, p.seed)) {
          const n = Math.round(W2 / 0.13);
          for (let q = 1; q < n; q++) { const x = -W2 / 2 + q * W2 / n; m.quad([x - 0.008, o.y0, -0.03], [x + 0.008, o.y0, -0.03], [x + 0.008, y1, -0.03], [x - 0.008, y1, -0.03], GRILLE); }
          for (const q of [1, 2]) { const y = o.y0 + q * H / 3; if (y < y1) m.quad([-W2 / 2, y - 0.011, -0.028], [W2 / 2, y - 0.011, -0.028], [W2 / 2, y + 0.011, -0.028], [-W2 / 2, y + 0.011, -0.028], GRILLE); }
        }
      }
      // a pierced screen before it, where there's one from outside
      if (sp.screen > 0 && windowHash(o.bay, s, p.seed).screen < sp.screen) { const sc = mat("#8a6644", Layer.Screen); for (const e of [0, 1]) { const q = [[-W2 / 2, o.y0], [W2 / 2, o.y0], [W2 / 2, spring], [-W2 / 2, spring]].map(([x, y]) => [x!, y!, -0.05 - e * 0.012]); const [A, B, C, D] = e ? [q[1]!, q[0]!, q[3]!, q[2]!] : [q[0]!, q[1]!, q[2]!, q[3]!]; m.quad(A!, B!, C!, D!, sc, [A![0]!, A![1]!, B![0]!, B![1]!, C![0]!, C![1]!, D![0]!, D![1]!]); } }
      // the reveal inside, and the sill
      const wm = fur[room]?.wall ?? mat("#eee9df", Layer.Stucco), z0 = -(dp + 0.06), zi = -T;
      // (a wall between two rooms that meets the window: the room has its own part of it, the rest is shut by a blind)
      const mine = isHead ? undefined : st!.outer.find(q => q.edge === edge && q.room === room && q.u1 > o.u0 && q.u0 < o.u1);
      const l0 = mine && mine.u0 > o.u0 + 0.02 && !door ? mine.u0 + WALL_T / 2 - c : -W2 / 2, r0 = mine && mine.u1 < o.u1 - 0.02 && !door ? mine.u1 - WALL_T / 2 - c : W2 / 2;
      for (const [x0, x1] of [[-W2 / 2, l0], [r0, W2 / 2]] as const) if (x1 - x0 > 0.01) m.quad([x0, o.y0, z0 - 0.005], [x1, o.y0, z0 - 0.005], [x1, o.y1, z0 - 0.005], [x0, o.y1, z0 - 0.005], BLIND);
      if (z0 > zi + 0.01) {
        m.quad([l0, o.y0, z0], [l0, o.y0, zi], [l0, spring, zi], [l0, spring, z0], wm, null, 0.9);
        m.quad([r0, o.y0, zi], [r0, o.y0, z0], [r0, spring, z0], [r0, spring, zi], wm, null, 0.9);
        if (!o.arch) m.quad([l0, o.y1, z0], [l0, o.y1, zi], [r0, o.y1, zi], [r0, o.y1, z0], wm, null, 0.8);
        else for (let q = 0; q < 10; q++) { const [u0, y0] = arc[q]!, [u1, y1] = arc[q + 1]!; m.quad([u0 - c, y0, z0], [u0 - c, y0, zi], [u1 - c, y1, zi], [u1 - c, y1, z0], wm, null, 0.85); }
      }
      if (!door && o.y0 > 0.05) m.box((l0 + r0) / 2, o.y0 - 0.02, (z0 + zi) / 2 - 0.02, r0 - l0 + 0.04, 0.03, z0 - zi + 0.06, SILL, { under: true });
      else m.quad([l0, o.y0 + 0.006, zi], [r0, o.y0 + 0.006, zi], [r0, o.y0 + 0.006, z0], [l0, o.y0 + 0.006, z0], SILL);
    }));
  }

  // ---- the rooms' floors, walls and ceilings -------------------------------------------------------------
  const up = st.up ? flightOf(st.up, st.h) : null, zA = p.core ? p.core.stair.z1 - LANDING : 0, tall = p.kind === "mosque" ? domeOf(p) : null;
  st.rooms.forEach((room, id) => {
    const sh = shapes[id], F = fur[id];
    if (!sh || !F) return;
    m.light = gl.light = lights.get(id)!; m.seen = gl.seen = seen.get(id)!; m.shade = 1;
    const solidF = sh.faces.filter(f => f.kind !== "open");
    const dark = (x: number, z: number): number => { let d = 9; for (const f of solidF) { const t = Math.max(0, Math.min(f.len, (x - f.a[0]) * f.ux + (z - f.a[1]) * f.uz)); d = Math.min(d, hyp(f.a[0] + f.ux * t - x, f.a[1] + f.uz * t - z)); } return 1 - 0.34 * Math.exp(-d / 0.3); };
    const isStair = room.kind === "stairs", floorPieces: P2[][] = isStair && st.down ? splitPoly(sh.pts, "z", zA).hi : [sh.pts];
    // (a mosque's carpet runs as it's prayed on: its niches point to Mecca, its rows' lines just behind the feet, a niche to each man)
    const R = F.rows, back = R ? ROW.lead + 0.12 - R.at[0] * R.to[0] - R.at[1] * R.to[1] : 0, side = R ? ROW.wide / 2 - R.at[0] * R.to[1] + R.at[1] * R.to[0] : 0;
    for (const piece of floorPieces) tiles(piece, 0, true, F.floor, dark, R ? (x, z) => [x * R.to[1] - z * R.to[0] + side, x * R.to[0] + z * R.to[1] + back] : undefined);
    if (F.border && !isStair) band(sh.faces, F.border.in, F.border.m);
    const ceilings: P2[][] = isStair && st.up ? splitPoly(sh.pts, "z", zA).hi : tall && room.kind === "prayer" ? roundOpen(sh.pts, tall) : [sh.pts];
    for (const piece of ceilings) tiles(piece, st.ceil, false, F.ceil, dark);
    // (a wide one's pieces meet at hairlines: a plain sheet over them, so nothing shines through)
    if (sh.area > 60) for (const piece of ceilings) m.flat(piece, triangulate(piece), st.ceil + 0.04, false, F.ceil, dark);
    // the walls
    const top = isStair && st.up ? st.h : st.ceil;
    for (const f of sh.faces) if (f.kind !== "open") wallOf(f, top, F, isStair && st.down ? zA : null);
    // the doors' frames, once each
    for (const x of F.extras) x(m);
    for (const it of F.placed) { m.at(it.x, 0, it.z, it.yaw, () => it.item.draw(m)); shadow(it.x, it.z, it.yaw, it.item.w, it.item.d, it.item.h, it.item.solid); }
    // what's solid of the furniture; where you could stand or sit
    for (const it of F.placed) {
      const c = Math.cos(it.yaw), sn = Math.sin(it.yaw), so = it.item.solid === undefined ? [{ x: 0, z: it.item.d / 2, w: it.item.w, d: it.item.d, h: it.item.h, y0: 0 }] : it.item.solid ?? [];
      // (never so low that you'd step up onto it: a sofa's not a stair; the tall things are as walls to the camera, the low ones it looks over)
      for (const b of so) if (b.w > 0.01) { const y0 = b.y0 ?? 0, y1 = y0 + (y0 > 0.4 ? b.h : Math.max(b.h, 0.62)); box(y1 > 1.5 && (y0 < 0.4 || b.high) ? boxes : things, it.x + b.x * c + b.z * sn, it.z - b.x * sn + b.z * c, b.w / 2, b.d / 2, y0, y1, it.yaw); }
      for (const e of it.item.spots ?? []) { const [x, z] = W(it.x + e.x * c + e.z * sn, it.z - e.x * sn + e.z * c); spots.push({ kind: e.kind, x, y: Y, z, yaw: yaw + it.yaw + e.yaw, room: room.kind, shop: room.shop?.type ?? null, ...(e.up === undefined ? {} : { up: e.up, low: e.low, tag: e.tag }) }); }
    }
    // (up to 80 of them, room for all of a long row's open shops: with fewer, which shops had theirs went by where the open part began, and the light in one that stayed open moved as you walked along)
    for (const l of F.lamps) if (lampXYZ.length < 240) { const [x, z] = W(l.x, l.z); lampXYZ.push(x, Y + l.y - st.y, z); }
    const ring = new Float32Array(sh.pts.length * 2);
    sh.pts.forEach(([x, z], k) => { const w = W(x, z); ring[k * 2] = w[0]; ring[k * 2 + 1] = w[1]; });
    rooms.push({ kind: room.kind, unit: room.unit, ring, y0: Y, y1: Y + (isStair ? st.h : st.ceil), shop: room.shop?.type ?? null, windows: panes[id]!.length });
    if (tall && room.kind === "prayer") innerDome(tall);
  });

  /** a level surface in pieces small enough to be lit well */
  function tiles(poly: P2[], y: number, isUp: boolean, mt: Mat, dark: (x: number, z: number) => number, uv?: (x: number, z: number) => P2): void {
    const b = boundsOf(poly), w = b.x1 - b.x0, d = b.z1 - b.z0, step = Math.max(isUp ? 1.3 : 1.6, Math.max(w, d) / 14), cuts = (lo: number, hi: number): number[] => { const o: number[] = [], n = Math.max(1, Math.round((hi - lo - 0.6) / step)); if (hi - lo < 1.1) return o; for (let k = 0; k <= n; k++) o.push(lo + 0.3 + (hi - lo - 0.6) * k / n); return o; };
    let rowsP = [poly];
    for (const x of cuts(b.x0, b.x1)) rowsP = rowsP.flatMap(r => { const q = splitPoly(r, "x", x); return [...q.lo, ...q.hi]; });
    for (const z of cuts(b.z0, b.z1)) rowsP = rowsP.flatMap(r => { const q = splitPoly(r, "z", z); return [...q.lo, ...q.hi]; });
    for (const r of rowsP) m.flat(r, triangulate(r), y, isUp, mt, dark, uv);
  }

  /** a face of a room: its wall round its doorways and windows, the skirting, the cove, what stands out */
  function wallOf(f: Face, top: number, F: Furnished, foot: number | null): void {
    const fy = Math.atan2(f.nx, f.nz), L = f.len;
    const cut: { t0: number; t1: number; y0: number; y1: number }[] = [...f.doors.map(d => ({ t0: d.t0, t1: d.t1, y0: 0, y1: d.h })), ...f.windows.map(w => ({ t0: w.t0, t1: w.t1, y0: w.y0, y1: w.y1 }))];
    // (in the frame looking into the room X runs from the face's end back to its start)
    m.at(f.b[0], 0, f.b[1], fy, () => {
      const grid = (v0: number, v1: number, mt: Mat) => {
        if (v1 - v0 < 0.02) return;
        const step = Math.max(1.2, L / 12), us = new Set<number>([0, L]), vs = new Set<number>([v0, v1]);
        if (L > 1) { us.add(0.28); us.add(L - 0.28); const n = Math.max(1, Math.round((L - 0.56) / step)); for (let k = 1; k < n; k++) us.add(0.28 + (L - 0.56) * k / n); }
        for (const y of [0.25, top - 0.28]) if (y > v0 + 0.1 && y < v1 - 0.1) vs.add(y);
        const nv = Math.max(1, Math.round((v1 - v0) / 1.3)); for (let k = 1; k < nv; k++) vs.add(v0 + (v1 - v0) * k / nv);
        for (const c of cut) { us.add(c.t0); us.add(c.t1); for (const y of [c.y0, c.y1]) if (y > v0 && y < v1) vs.add(y); }
        const U = [...us].sort((a, b) => a - b).filter((u, k, l) => k === 0 || u - l[k - 1]! > 1e-4), V = [...vs].sort((a, b) => a - b).filter((v, k, l) => k === 0 || v - l[k - 1]! > 1e-4), base = m.nv;
        m.room(U.length * V.length, (U.length - 1) * (V.length - 1) * 6);
        for (const v of V) for (const u of U) { const ao = (1 - 0.3 * Math.exp(-v / 0.3)) * (1 - 0.22 * Math.exp(-(top - v) / 0.35)) * (1 - 0.26 * Math.exp(-Math.min(u, L - u) / 0.3)); m.v(L - u, v, 0, 0, 0, 1, u, v, mt, ao); }
        for (let j = 0; j + 1 < V.length; j++) for (let k = 0; k + 1 < U.length; k++) {
          const cu = (U[k]! + U[k + 1]!) / 2, cv = (V[j]! + V[j + 1]!) / 2;
          if (cut.some(c => cu > c.t0 && cu < c.t1 && cv > c.y0 && cv < c.y1)) continue;
          const i = base + j * U.length + k;
          m.tri(i + 1, i, i + U.length); m.tri(i + 1, i + U.length, i + U.length + 1);
        }
      };
      // (on the stairs, the walls go down past the floor to the storey below)
      const v0 = foot !== null && Math.abs(f.nz) < 0.5 ? 0 : 0;
      const own = F.accent?.f === f ? F.accent.m : F.wall;
      if (F.dado && F.dado.h < top) { grid(v0, F.dado.h, F.dado.m); grid(F.dado.h, top, own); } else grid(v0, top, F.dado ? F.dado.m : own);
      // (a rail along the top of its panels; a moulding under the ceiling)
      if (F.dado?.m.pat === Pat.Wainscot && L > 0.12) { const y = F.dado.h, hole = [...f.doors.map(d => [d.t0 - 0.07, d.t1 + 0.07] as const), ...f.windows.filter(w => w.y0 < y + 0.04).map(w => [w.t0, w.t1] as const), [L, L] as const].sort((q, w) => q[0] - w[0]); let t = 0; for (const [a, b] of hole) { if (a - t > 0.03) { const x1 = L - t, x0 = L - a; m.quad([x0, y - 0.03, 0.012], [x1, y - 0.03, 0.012], [x1, y + 0.02, 0.028], [x0, y + 0.02, 0.028], RAIL); m.quad([x0, y + 0.02, 0.028], [x1, y + 0.02, 0.028], [x1, y + 0.03, 0], [x0, y + 0.03, 0], RAIL); } t = Math.max(t, b); } }
      if (F.crown && !F.cove && L > 0.5 && f.kind !== "end") { const y = st!.ceil; m.quad([0, y - 0.09, 0.004], [L, y - 0.09, 0.004], [L, y - 0.05, 0.022], [0, y - 0.05, 0.022], F.ceil); m.quad([0, y - 0.05, 0.022], [L, y - 0.05, 0.022], [L, y, 0.08], [0, y, 0.08], F.ceil); }
      // the corners over an arched window
      for (const w of f.windows) if (w.arch) { const hw = (w.t1 - w.t0) / 2, c = L - (w.t0 + w.t1) / 2, sp = w.y1 - hw; for (let q = 0; q < 6; q++) { const a0 = q / 6 * Math.PI / 2, a1 = (q + 1) / 6 * Math.PI / 2; for (const e of [-1, 1]) { const A = [c + e * Math.cos(a0) * hw, sp + Math.sin(a0) * hw, 0], B = [c + e * Math.cos(a1) * hw, sp + Math.sin(a1) * hw, 0], C = [c + e * hw, w.y1, 0]; if (e > 0) m.quad(A, C, B, A, F.wall, [0, 0, 0.1, 0, 0.1, 0.1, 0, 0]); else m.quad(A, B, C, A, F.wall, [0, 0, 0.1, 0, 0.1, 0.1, 0, 0]); } } }
      // the skirting between the doors
      if (F.skirting && L > 0.12) { let t = 0; for (const [a, b] of [...f.doors.map(d => [d.t0 - 0.07, d.t1 + 0.07] as const), ...f.windows.filter(w => w.y0 < 0.1).map(w => [w.t0, w.t1] as const), [L, L] as const].sort((x, y) => x[0] - y[0])) { if (a - t > 0.03) { const x1 = L - t, x0 = L - a; m.quad([x0, 0, 0.013], [x1, 0, 0.013], [x1, 0.09, 0.013], [x0, 0.09, 0.013], F.skirting); m.quad([x0, 0.09, 0.013], [x1, 0.09, 0.013], [x1, 0.09, 0], [x0, 0.09, 0], F.skirting); } t = Math.max(t, b); } }
      if (F.cove && L > 0.7 && f.kind !== "end") { const y = st!.ceil, d = 0.34, h = 0.13, a = 0, b = L; m.quad([a, y - h, d], [b, y - h, d], [b, y - 0.045, d], [a, y - 0.045, d], F.ceil); m.quad([a, y - 0.045, d], [b, y - 0.045, d], [b, y, d - 0.05], [a, y, d - 0.05], COVE); m.quad([a, y - h, 0], [b, y - h, 0], [b, y - h, d], [a, y - h, d], F.ceil); }
    });
  }

  /** a band let into a floor all round the room, two fingers wide and a hand's breadth inside it another */
  function band(faces: readonly Face[], inn: number, mt: Mat): void {
    const n = faces.length;
    // (each side's strip meets the next at the line that halves their corner; a room too small or too crooked for it has none)
    const at = (k: number, d: number): P2 | null => { const A = faces[(k + n - 1) % n]!, B = faces[k]!, cr = A.nx * B.nz - A.nz * B.nx; if (Math.abs(cr) < 0.05) return [B.a[0] + B.nx * d, B.a[1] + B.nz * d]; const a = A.nx * B.a[0] + A.nz * B.a[1] + d, b = B.nx * B.a[0] + B.nz * B.a[1] + d; return [(a * B.nz - b * A.nz) / cr, (b * A.nx - a * B.nx) / cr]; };
    for (const [d0, d1] of [[inn, inn + 0.1], [inn + 0.15, inn + 0.18]] as const) {
      const P = faces.map((_, k) => [at(k, d0), at(k, d1)] as const);
      if (P.some(([a, b], k) => { const e = P[(k + 1) % n]!, f = faces[k]!; return !a || !b || !e[1] || (e[1][0] - b[0]) * f.ux + (e[1][1] - b[1]) * f.uz < 0; })) return;
      for (let k = 0; k < n; k++) {
        const [a, b] = P[k]!, [c, d] = P[(k + 1) % n]!, f = faces[k]!, parts = Math.max(1, Math.round(f.len / 3)), y = 0.005;
        for (let q = 0; q < parts; q++) { const L = (u: P2, v: P2, t: number): number[] => [u[0] + (v[0] - u[0]) * t, y, u[1] + (v[1] - u[1]) * t], t0 = q / parts, t1 = (q + 1) / parts, A = L(a!, c!, t0), B = L(b!, d!, t0), C = L(b!, d!, t1), D = L(a!, c!, t1); const up = (B[2]! - A[2]!) * (D[0]! - A[0]!) - (B[0]! - A[0]!) * (D[2]! - A[2]!) > 0; if (up) m.quad(A, B, C, D, mt); else m.quad(D, C, B, A, mt); }
      }
    }
  }

  /** the soft dark under a thing */
  function shadow(x: number, z: number, a: number, w: number, d: number, h: number, so: unknown): void {
    if (w < 0.3 || h < 0.15 || so === null) return;
    const e = 0.16, k = Math.min(0.42, 0.24 + h * 0.12), hw = w / 2 - 0.03, D = d - 0.02;
    gl.at(x, 0.006, z, a, () => {
      const P = (px: number, pz: number, al: number) => gl.v(px, 0, pz, 0, 1, 0, 0, 0, { c: [Math.round(al * 255), 0, 0], layer: 255, gloss: 0, glow: 0, own: false });
      gl.room(8, 30);
      const i = P(-hw, 0.02, k); P(hw, 0.02, k); P(hw, D, k); P(-hw, D, k); P(-hw - e, 0.02 - e * 0.3, 0); P(hw + e, 0.02 - e * 0.3, 0); P(hw + e, D + e, 0); P(-hw - e, D + e, 0);
      gl.tri(i, i + 3, i + 2); gl.tri(i, i + 2, i + 1);
      for (let q = 0; q < 4; q++) { const n = (q + 1) % 4; gl.tri(i + q, i + n, i + 4 + n); gl.tri(i + q, i + 4 + n, i + 4 + q); }
    });
  }

  function roundOpen(poly: P2[], d: { x: number; z: number; R: number }): P2[][] { const [x, z] = toFrame(fr, d.x, d.z); return round(poly, x, z, d.R * 0.94); }
  /** the dome from inside: its drum, a ring of small lit windows, the bowl */
  function innerDome(d: { x: number; z: number; R: number }): void {
    const [x, z] = toFrame(fr, d.x, d.z), R = d.R * 0.94, y0 = st!.ceil, y1 = p.top + 1.4 - Y, n = 24, w = mat("#f1e9d8", Layer.Stucco), t = mat(p.look.trim, Layer.SmallTile, 0.4), glow = mat("#fff0cf", Layer.Plain, 0, 0.7);
    for (let k = 0; k < n; k++) {
      const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, P = (a: number, r: number, y: number) => [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
      const am = (a0 + a1) / 2, da = (a1 - a0) * 0.27;
      m.quad(P(a0, R, y0), P(a1, R, y0), P(a1, R, y1), P(a0, R, y1), w);
      m.quad(P(a0, R - 0.02, y0), P(a1, R - 0.02, y0), P(a1, R - 0.02, y0 + 0.22), P(a0, R - 0.02, y0 + 0.22), t);
      m.quad(P(am - da, R - 0.03, y0 + 0.5), P(am + da, R - 0.03, y0 + 0.5), P(am + da, R - 0.03, y1 - 0.12), P(am - da, R - 0.03, y1 - 0.12), glow);
      for (let j = 0; j < 7; j++) { const t0 = j / 7 * Math.PI / 2, t1 = (j + 1) / 7 * Math.PI / 2; m.quad(P(a0, Math.cos(t0) * R, y1 + Math.sin(t0) * R * 0.9), P(a1, Math.cos(t0) * R, y1 + Math.sin(t0) * R * 0.9), P(a1, Math.cos(t1) * R, y1 + Math.sin(t1) * R * 0.9), P(a0, Math.cos(t1) * R, y1 + Math.sin(t1) * R * 0.9), j === 3 || (j > 4 && k % 2) ? t : w); }
    }
  }

  // ---- the doorways between the rooms -------------------------------------------------------------------
  st.doors.forEach((d, id) => {
    const inA = st.rooms[d.a]!, A = shapes[d.a] ? d.a : d.b, home0 = home(inA.unit), wood = d.leaf === "lift" || d.kind === "shutter" || d.kind === "shed" ? mat("#a9adb0", Layer.Plain, 0.7) : d.kind === "lobby" || d.kind === "office" ? mat("#4a4d50", Layer.Plain, 0.6) : home0.pal.wood;
    const L = lights.get(A >= 0 ? A : d.a);
    if (L) m.light = L;
    m.seen = seen.get(A) ?? 0;
    const T = d.b < 0 ? (isHead ? 0.16 : OUTER_T) : WALL_T, hw = d.w / 2, H = d.h, outF = d.b < 0;
    // (X along the wall; +Z towards room b, or out)
    const off = outF ? 0 : 0, dy = Math.atan2(-d.uz, d.ux);
    void off;
    if (!(outF && (d.kind === "balcony" || d.open?.glass))) m.at(d.x, 0, d.z, dy, () => {
      const z0 = outF ? -T : -T / 2, z1 = outF ? -0.2 : T / 2, zc = (z0 + z1) / 2, dz = z1 - z0;
      if (d.leaf === "arch") {
        const wm = fur[A]?.wall ?? SILL;
        m.quad([-hw, 0, z1], [-hw, 0, z0], [-hw, H, z0], [-hw, H, z1], wm, null, 0.85); m.quad([hw, 0, z0], [hw, 0, z1], [hw, H, z1], [hw, H, z0], wm, null, 0.85); m.quad([-hw, H, z1], [-hw, H, z0], [hw, H, z0], [hw, H, z1], wm, null, 0.8);
      } else {
        for (const e of [-1, 1]) m.box(e * (hw - 0.012), 0, zc, 0.03, H, dz + 0.012, wood, { skip: e < 0 ? "tl" : "tr" });
        m.box(0, H - 0.03, zc, d.w, 0.03, dz + 0.012, wood, { under: true, skip: "tlr" });
        for (const [z, out] of outF ? [[z0 - 0.008, -1]] as const : [[z0 - 0.008, -1], [z1 + 0.008, 1]] as const) { const hid = out < 0 ? "tf" : "tb"; for (const e of [-1, 1]) m.box(e * (hw + 0.035), 0, z, 0.075, H + 0.07, 0.018, wood, { skip: hid }); m.box(0, H, z, d.w, 0.07, 0.018, wood, { under: true, skip: hid + "lr" }); }
      }
      m.quad([-hw, 0.004, z1], [hw, 0.004, z1], [hw, 0.004, z0], [-hw, 0.004, z0], SILL);
      const w = swings[id];
      if (w) {
        const zs = w.room === d.b ? 1 : -1, lw = d.w - 0.06, leaf = mat(doorTint(home0.seed), Layer.Door, 0.3), edge = wood;
        // (the leaf, standing open: flat against the wall, or square to it)
        const x = w.side * hw, put2 = (f: () => void) => (w.flat ? m.at(x + w.side * 0.02, 0, zs * (T / 2 + 0.035), 0, f) : m.at(x - w.side * 0.03, 0, zs * (T / 2 + 0.02), w.side * zs * Math.PI / 2, f));
        put2(() => {
          const x0 = w.flat ? (w.side > 0 ? 0 : -lw) : w.side > 0 ? (zs > 0 ? -lw : -lw) : (zs > 0 ? 0 : 0), a = w.flat ? x0 : -lw / 2, b = a + lw, t = 0.022;
          const q = w.flat ? [a, b] as const : ([0, lw] as const);
          const sgn = w.flat ? 1 : -w.side * zs * w.side * zs;
          const X0 = w.flat ? q[0] : Math.min(0, sgn * lw), X1 = w.flat ? q[1] : Math.max(0, sgn * lw);
          m.quad([X0, 0.01, t], [X1, 0.01, t], [X1, H - 0.03, t], [X0, H - 0.03, t], leaf, [0, 0, 1, 0, 1, 1, 0, 1]); m.quad([X1, 0.01, -t], [X0, 0.01, -t], [X0, H - 0.03, -t], [X1, H - 0.03, -t], leaf, [0, 0, 1, 0, 1, 1, 0, 1]);
          m.quad([X1, 0.01, t], [X1, 0.01, -t], [X1, H - 0.03, -t], [X1, H - 0.03, t], edge); m.quad([X0, 0.01, -t], [X0, 0.01, t], [X0, H - 0.03, t], [X0, H - 0.03, -t], edge); m.quad([X0, H - 0.03, t], [X1, H - 0.03, t], [X1, H - 0.03, -t], [X0, H - 0.03, -t], edge);
          const hx = w.flat ? (w.side > 0 ? X1 - 0.08 : X0 + 0.08) : (Math.abs(X0) > Math.abs(X1) ? X0 + 0.08 : X1 - 0.08); for (const e of [-1, 1]) m.box(hx, 1.0, e * 0.045, 0.12, 0.025, 0.03, BRASS, { under: true });
        });
      }
    });
    // the ones that open
    if (d.leaf === "outer" || d.leaf === "door" || d.leaf === "lift") {
      const [x, z] = W(d.x, d.z), [x1, z1] = W(d.x + d.ux, d.z + d.uz), ux = x1 - x, uz = z1 - z, room = st.rooms[d.a]!, far = d.b >= 0 ? st.rooms[d.b]! : null;
      const into = d.leaf === "door" ? (inA.kind === "corridor" ? far! : inA) : room, glassy = outF && (d.open?.glass || DOORS_GLASS.has(d.kind!));
      // (room a is on the left of the wall's run: out of it is to the right)
      let nx = -uz, nz = ux;
      if (d.leaf === "door" && far === into) { nx = -nx; nz = -nz; }
      doors.push({ x, y: Y, z, nx, nz, w: d.w, h: d.h, leaf: d.leaf === "lift" ? "lift" : d.kind === "shutter" ? "shutter" : outF && d.open?.glass ? "slide" : glassy || d.kind === "balcony" ? "glass" : d.kind === "shed" ? "steel" : "timber", pair: d.w > 1.2 && d.kind !== "shutter", auto: !!d.open?.glass || d.kind === "office", into: into.kind, outer: outF, shop: room.shop?.type ?? null, seed: outF ? p.seed : home0.seed & 255 });
    }
  });

  // ---- the stairs -----------------------------------------------------------------------------------------
  const stairRoom = st.rooms.findIndex(r => r.kind === "stairs");
  if (stairRoom >= 0 && lights.has(stairRoom)) { m.light = lights.get(stairRoom)!; m.seen = seen.get(stairRoom)!; }
  if (up) {
    const f = up, tread = mat("#dcd3c3", Layer.Marble, 0.7), riser = mat("#c4b8a4", Layer.Marble, 0.5), under = mat("#ebe6dc", Layer.Stucco), gap = 0.05, xa0 = f.x0, xa1 = f.mid - gap, xb0 = f.mid + gap, xb1 = f.x1, house = !p.core!.cross;
    const wa = xa1 - xa0, ca = (xa0 + xa1) / 2, wb = xb1 - xb0, cb = (xb0 + xb1) / 2;
    const step = (x: number, w: number, z0: number, z1: number, y: number, fromFront: boolean) => {
      // (its top, a nosing over its riser)
      m.quad([x - w / 2, y, Math.max(z0, z1)], [x + w / 2, y, Math.max(z0, z1)], [x + w / 2, y, Math.min(z0, z1)], [x - w / 2, y, Math.min(z0, z1)], tread);
      const zf = fromFront ? z0 : z0;
      if (fromFront) m.quad([x - w / 2, y - f.rise, zf], [x + w / 2, y - f.rise, zf], [x + w / 2, y, zf], [x - w / 2, y, zf], riser, null, 0.85); else m.quad([x + w / 2, y - f.rise, zf], [x - w / 2, y - f.rise, zf], [x - w / 2, y, zf], [x + w / 2, y, zf], riser, null, 0.85);
    };
    for (let k = 0; k < f.n - 1; k++) {
      const z = f.zA - k * f.tread, y = (k + 1) * f.rise;
      step(ca, wa, z, z - f.tread, y, true);
      box(boxes, ca, z - f.tread / 2, wa / 2 + gap / 2, f.tread / 2, Math.max(s === 0 ? -0.05 : -0.05, y - 0.3), y, 0);
      const zb = f.zB + k * f.tread, yb = (f.n + 1 + k) * f.rise;
      step(cb, wb, zb, zb + f.tread, yb, false);
      box(boxes, cb, zb + f.tread / 2, wb / 2 + gap / 2, f.tread / 2, yb - 0.3, yb, 0);
    }
    const yl = f.n * f.rise, dl = f.zB - f.z0;
    // the half landing; its last riser on each side
    m.quad([f.x0, yl, f.zB], [f.x1, yl, f.zB], [f.x1, yl, f.z0], [f.x0, yl, f.z0], tread);
    m.quad([xa0, yl - f.rise, f.zB], [xa1, yl - f.rise, f.zB], [xa1, yl, f.zB], [xa0, yl, f.zB], riser, null, 0.85);
    m.quad([xb1, st.h - f.rise, f.zA], [xb0, st.h - f.rise, f.zA], [xb0, st.h, f.zA], [xb1, st.h, f.zA], riser, null, 0.85);
    m.quad([f.x0, yl - 0.2, f.z0], [f.x1, yl - 0.2, f.z0], [f.x1, yl - 0.2, f.zB], [f.x0, yl - 0.2, f.zB], under, null, 0.7);
    box(boxes, (f.x0 + f.x1) / 2, (f.z0 + f.zB) / 2, (f.x1 - f.x0) / 2, dl / 2, yl - 0.25, yl, 0);
    // the undersides
    const T2 = 0.24;
    m.quad([xa1, -0.02, f.zA], [xa0, -0.02, f.zA], [xa0, yl - T2, f.zB], [xa1, yl - T2, f.zB], under, null, 0.7);
    m.quad([xb0, yl - T2, f.zB], [xb1, yl - T2, f.zB], [xb1, st.h - T2, f.zA], [xb0, st.h - T2, f.zA], under, null, 0.75);
    m.quad([xb0, st.h - T2, f.zA], [xb1, st.h - T2, f.zA], [xb1, st.h, f.zA], [xb0, st.h, f.zA], under);
    if (st.up!.closet) {
      // the cupboard under the upper flight, on the ground floor
      const wm = fur[stairRoom]?.wall ?? under;
      m.quad([xb0 - gap, 0, f.zA], [xb1, 0, f.zA], [xb1, st.h - T2, f.zA], [xb0 - gap, st.h - T2, f.zA], wm);
      m.quad([cb - 0.4, 0, f.zA + 0.012], [cb + 0.4, 0, f.zA + 0.012], [cb + 0.4, 1.95, f.zA + 0.012], [cb - 0.4, 1.95, f.zA + 0.012], mat(doorTint(home(0).seed), Layer.Door, 0.3), [0, 0, 1, 0, 1, 1, 0, 1]);
      m.box(cb + 0.3, 1.0, f.zA + 0.03, 0.1, 0.025, 0.03, BRASS, { under: true });
      box(boxes, cb, (f.zA + f.zB) / 2, wb / 2 + gap / 2, (f.zA - f.zB) / 2, 0, yl, 0);
    }
    // between the flights: a wall in the blocks, a balustrade in the houses (solid either way)
    const zm = (f.zA + f.zB) / 2;
    box(boxes, f.mid, zm, 0.04, (f.zA - f.zB) / 2, 0, st.h, 0);
    if (house) {
      const post = mat("#c9a24a", Layer.Plain, 0.85), rail = home(0).pal.wood;
      for (let k = 0; k <= f.n - 1; k += 1) { const z = f.zA - k * f.tread - 0.1, y = Math.min(k + 1, f.n) * f.rise; if (z > f.zB) { m.box(xa1 - 0.02, y, z, 0.022, 0.9, 0.022, post); const yb = (2 * f.n - k - 1) * f.rise; m.box(xb0 + 0.02, Math.min(yb, st.h) - f.rise * 0.6, z, 0.022, 0.9 + f.rise * 0.6, 0.022, post); } }
      m.bar([xa1 - 0.02, f.rise + 0.92, f.zA - 0.05], [xa1 - 0.02, yl + 0.92, f.zB], 0.055, rail); m.bar([xb0 + 0.02, yl + 0.92, f.zB], [xb0 + 0.02, st.h + 0.92, f.zA], 0.055, rail);
      m.bar([xa1 - 0.02, yl + 0.92, f.zB], [xb0 + 0.02, yl + 0.92, f.zB], 0.055, rail);
      m.box(xa1 - 0.02, 0, f.zA + 0.04, 0.09, 1.15, 0.09, rail);
      m.quad([xa1, 0, f.zA], [xa1, 0, f.zB], [xa1, yl - T2, f.zB], [xa1, -0.02, f.zA], under, null, 0.8);
    } else {
      const w = mat("#e6dfd1", Layer.Stucco), rail = mat("#8a8d90", Layer.Plain, 0.6);
      m.box(f.mid, 0, zm, 2 * gap, st.h, f.zA - f.zB, w);
      for (const [x, y0, y1, z0, z1] of [[f.x0 + 0.06, f.rise, yl, f.zA, f.zB], [f.x1 - 0.06, yl, st.h, f.zB, f.zA]] as const) m.bar([x, y0 + 0.9, z0], [x, y1 + 0.9, z1], 0.045, rail);
    }
  }
  // (the edge of the floor over the stairwell)
  if (st.down && p.core && stairRoom >= 0) { const q = p.core.stair, x0 = q.x0 + WALL_T / 2, x1 = q.x1 - WALL_T / 2; m.quad([x1, -0.34, zA], [x0, -0.34, zA], [x0, 0, zA], [x1, 0, zA], mat("#ebe6dc", Layer.Stucco), null, 0.8); }
  // (at the top, where no flight goes on up: a rail across the half of the well that has none coming up to it, and a little way down between)
  if (st.down && !st.up && p.core && stairRoom >= 0) {
    const q = p.core.stair, x0 = q.x0 + WALL_T / 2, xm = (q.x0 + q.x1) / 2, house = !p.core.cross, post = house ? mat("#c9a24a", Layer.Plain, 0.85) : mat("#8a8d90", Layer.Plain, 0.6), rail = house ? home(0).pal.wood : post, z = zA - 0.03, back = zA - 1.3;
    for (const [ax, az, bx, bz] of [[x0, z, xm, z], [xm, z, xm, back]] as const) {
      const n = Math.max(2, Math.round(hyp(bx - ax, bz - az) / 0.16));
      for (let k = 0; k <= n; k++) m.box(ax + (bx - ax) * k / n, 0, az + (bz - az) * k / n, 0.022, 0.95, 0.022, post);
      m.bar([ax, 0.97, az], [bx, 0.97, bz], 0.055, rail);
      box(boxes, (ax + bx) / 2, (az + bz) / 2, Math.max(0.03, Math.abs(bx - ax) / 2), Math.max(0.03, Math.abs(bz - az) / 2), 0, 1.05, 0);
    }
  }

  // ---- the walls, floors and ceilings you can't go through -------------------------------------------------
  for (const q of st.shared) {
    if (q.open || (st.rooms[q.a]!.kind === "void" && st.rooms[q.b]!.kind === "void")) continue;
    const ux = (q.q[0] - q.p[0]) / q.len, uz = (q.q[1] - q.p[1]) / q.len, by = Math.atan2(-uz, ux), H = st.h;
    const wall = (t0: number, t1: number, lo: number) => { if (t1 - t0 > 0.02) { const c = (t0 + t1) / 2; box(boxes, q.p[0] + ux * c, q.p[1] + uz * c, (t1 - t0) / 2 + (lo ? 0 : 0.0), WALL_T / 2, lo, H, by); } };
    let t = -WALL_T / 2;
    const ds = st.doors.filter(d => d.b >= 0 && ((d.a === q.a && d.b === q.b) || (d.a === q.b && d.b === q.a))).map(d => ({ c: (d.x - q.p[0]) * ux + (d.z - q.p[1]) * uz, off: Math.abs((d.x - q.p[0]) * uz - (d.z - q.p[1]) * ux), w: d.w, h: d.h })).filter(d => d.off < 0.02 && d.c > 0 && d.c < q.len).sort((a, b) => a.c - b.c);
    for (const d of ds) { wall(t, d.c - d.w / 2, 0); wall(d.c - d.w / 2, d.c + d.w / 2, d.h); t = d.c + d.w / 2; }
    wall(t, q.len + WALL_T / 2, 0);
  }
  for (const r of st.rooms) {
    if (r.kind === "void" || r.kind === "lift") continue;
    const stair = r.kind === "stairs";
    for (const q of stair && st.down ? splitPoly(r.poly, "z", zA).hi : [r.poly]) slab(tris, q, Y, W);
    for (const q of stair && st.up ? splitPoly(r.poly, "z", zA).hi : [r.poly]) slab(tris, q, Y + st.ceil, W);
  }
  // (a hall without a wall between it and what's shut: nothing to do; the balconies: their floors and parapets)
  if (!isHead) for (const b of balconies(p)) {
    if (b.storey !== s) continue;
    const a = p.ring[b.edge]!, e = p.ring[(b.edge + 1) % p.ring.length]!, L = hyp(e[0] - a[0], e[1] - a[1]), ux = (e[0] - a[0]) / L, uz = (e[1] - a[1]) / L, by = Math.atan2(-uz, ux), at = (u: number, o: number): P2 => [a[0] + ux * u - uz * o + ox, a[1] + uz * u + ux * o + oz], c = (b.u0 + b.u1) / 2, hw = (b.u1 - b.u0) / 2;
    const add = (q: P2, w: number, d: number, y0: number, y1: number) => boxes.push(q[0], (y0 + y1) / 2, q[1], w, (y1 - y0) / 2, d, by);
    add(at(c, b.depth / 2), hw, b.depth / 2, b.y - 0.2, b.y); add(at(c, b.depth - 0.03), hw, 0.03, b.y, b.y + 1.05); add(at(b.u0 + 0.03, b.depth / 2), 0.03, b.depth / 2, b.y, b.y + 1.05); add(at(b.u1 - 0.03, b.depth / 2), 0.03, b.depth / 2, b.y, b.y + 1.05);
  }
  void big;
  const solid = { rooms, boxes: new Float32Array(boxes), clear: new Float32Array(clear), things: new Float32Array(things) };
  const all: BuiltStorey = {
    s, outer: g.arrays(), inner: m.arrays(), glass: gl.arrays(), ...solid, tris: new Float32Array(tris), doors, spots, lamps: new Float32Array(lampXYZ), walk: walkOf(solid), part: focus >= 0,
    climb: up ? [...W((up.x0 + up.mid) / 2, up.zA + 0.6), ...W((up.x0 + up.mid) / 2, up.zB - 0.5), ...W((up.mid + up.x1) / 2, up.zB - 0.5), ...W((up.mid + up.x1) / 2, up.zA + 0.6)] as NonNullable<BuiltStorey["climb"]> : null,
    ms: (typeof performance !== "undefined" ? performance.now() : 0) - t0,
  };
  // (a diwaniya so cut up by its little tables that coffee can't be brought round to a company of them: again without those)
  if (s === 0 && !plainly && focus < 0 && keeperOf(keepsOf(p))) {
    const d = outerDoors(p)[0], few = (b: BuiltStorey): number => { const q = placesIn(b, { ...d!, x: d!.x + ox, z: d!.z + oz }); return q.good.length / Math.min(FEWEST + 1, q.all.length); };
    if (d && few(all) < 1) { const again = buildStorey(p, s, ox, oz, lite, focus, true); if (again && few(again) > few(all)) return again; }
  }
  return all;
}

const RAIL = mat("#f1ede3", Layer.Plain, 0.3);
const COVE = mat("#ffd79a", Layer.Plain, 0, 0.8), BRASS = mat("#c9a24a", Layer.Plain, 0.85);
const DOORS_GLASS = new Set<DoorName>(["lobby", "office", "shop", "balcony"]);

export { SHOP_TYPES };
export type { Pane };
