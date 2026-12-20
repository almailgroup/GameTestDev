import { CarMesh, PART, smoothCurve, type Look, type V3 } from "./carMesh";

/**
 * A vehicle's body as one smooth lofted skin: cross-sections along its length (z), each a rounded
 * outline from the underside round the flank (sill, the widest line, the shoulder, the belt line),
 * up the glass house (tumbling home) and over the roof's rounded edge to the middle of the roof,
 * hood or deck. Its profile curves (how high the top is along the car, where the belt line runs,
 * how wide it is in plan) are smooth curves through a few key points, measured off the real
 * vehicles' drawings; the wheel arches are cut by raising the sill round each wheel, with a dark
 * wheel well behind; the ends are rounded off.
 *
 * Every face is painted for where it is: paint, glass (side windows between the pillars, the
 * windscreen and back window where the top runs down them), the cowl, the dark lower bumper and
 * sills, the door seams.
 */

/** where on the outline a face is */
export type Zone = "floor" | "well" | "lip" | "side" | "shoulder" | "trim" | "glass" | "edge" | "pillar" | "top" | "rail" | "liner";

export interface Arch {
  /** the wheel's middle (z), its radius, and the opening's radius */
  z: number; r: number; open: number;
  /** the wheel well's inside wall (x) */
  inner: number;
}

type Curve = [number, number][];

export interface BodyDesign {
  /** nose and tail (z) */
  zf: number; zr: number;
  /** the top of the outline along the middle (hood, windscreen, roof, back window, deck): z, y */
  top: Curve;
  /** the belt line (the side windows' sill; over the hood, the fender's top): z, y */
  belt: Curve;
  /** the side panel's bottom edge (the sill): z, y */
  sill: Curve;
  /** half the width at the widest line: z, x */
  half: Curve;
  /** half the width of the top (roof, hood, deck) where it turns down: z, x */
  roofHalf: Curve;
  /** the widest line, this far under the belt (m) */
  shoulder: number;
  /** the sill is this much narrower than the widest line */
  tuck: number;
  /** the roof's (and fenders') edge radius, the top's crown */
  rr: number; crown: number;
  /** the ends rounded off: front, back (m) */
  round: [number, number];
  arches: Arch[];
  /** the windscreen: from the roof's front edge to its foot (z) */
  windshield: [number, number];
  /** the back window: from the roof's back edge to its foot (z), or none (the end cap has it) */
  rearGlass: [number, number] | null;
  /** the side windows (z from, to), front first */
  windows: [number, number][];
  /** the door seams (z) */
  seams: number[];
  paint: string;
  /** how metallic the paint is (0 … 1) */
  metal: number;
  /** the pillars between the windows: black ("") or painted */
  pillar?: string;
  /** below this the flank is dark plastic (sills, the lower doors), m */
  cladding?: number;
  /** the wheel arches' lips dark (flares) */
  flares?: boolean;
  /** heights where the flank's outline has a corner (for stripes and two-tones) */
  sideSplits?: number[];
  /** heights where the glass house has one (a bus's band over its windows) */
  bandSplits?: number[];
  /** the end of the loft at the back is a cab's back (a pickup's bed follows) */
  cabBack?: boolean;
  /** the lower front and back bumpers' dark part: up to this y, within this far of the end (m) */
  bumpers?: { front: number; rear: number; reach: number };
  /** a pickup's bed: open on top, its floor at this height, its sides this thick, the liner's colour */
  bed?: { floor: number; wall: number; liner: string };
  /** paint a face somewhere special (a taxi's doors, a bus's livery and doors): undefined for the usual */
  zone?: (zone: Zone, z: number, y: number, side: number) => Look | undefined;
  /** the roof another colour */
  roof?: string;
}

/** levels of detail: 0 near (everything), 1 middling, 2 far (a few hundred triangles), 3 the plainest (a car park's, under two hundred) */
export type Lod = 0 | 1 | 2 | 3;

const DARK = "#0b0c0e", TRIMC = "#232427", BLACKOUT = "#121315", COWL = "#1b1c1f", SEAM = "#2a2b2f";
export const GLASS_TINT = "#0e1418";

export interface Pt { x: number; y: number; zone: Zone }

/** The design's curves, made smooth. */
export interface Shape {
  d: BodyDesign;
  top(z: number): number; belt(z: number): number; sill(z: number): number; half(z: number): number; roofHalf(z: number): number;
  /** the side panel's bottom at z: the sill, or the arch's edge over a wheel */
  edge(z: number): number;
  /** outlines made, by level of detail and z */
  rings: Map<number, Pt[]>;
}

const shapeCache = new WeakMap<BodyDesign, Shape>();

export function shapeOf(d: BodyDesign): Shape {
  let c = shapeCache.get(d);
  if (!c) shapeCache.set(d, c = makeShape(d));
  return c;
}

function makeShape(d: BodyDesign): Shape {
  const top = smoothCurve(d.top), belt = smoothCurve(d.belt), sill = smoothCurve(d.sill), half = smoothCurve(d.half), roofHalf = smoothCurve(d.roofHalf);
  return {
    d, top, sill, half, roofHalf, rings: new Map(),
    belt: z => Math.min(belt(z), top(z) - 0.004),
    edge: z => {
      let y = sill(z);
      for (const a of d.arches) {
        const dz = Math.abs(z - a.z);
        if (dz <= a.open) y = Math.max(y, a.r + Math.sqrt(Math.max(0, a.open * a.open - dz * dz)));
      }
      return y;
    },
  };
}

/** The outline at z, half of it (x ≥ 0), from the underside's middle round to the top's middle. */
function outline(s: Shape, z: number, lod: Lod): Pt[] {
  const d = s.d;
  const yt = s.top(z), belt = s.belt(z), ys = s.edge(z), yc = s.sill(z);
  const ww = s.half(z), wb = ww - d.tuck, rh = Math.min(s.roofHalf(z), ww - 0.03);
  const ysh = Math.max(ys + 0.02, Math.min(belt - 0.02, belt - d.shoulder));
  const wbelt = ww - Math.min(0.045, (belt - ysh) * 0.4);
  // (where the top comes down to the belt, a deck or a hood, the glass house shrinks to nothing: kept going up and in, never folding)
  const room = yt - belt;
  const gStep = Math.min(0.016, room * 0.3);
  const gTop = room > 0.05 ? Math.max(belt + 0.016, yt - d.rr) : belt + gStep + (room - gStep) * 0.5;
  const wg = Math.min(wbelt - 0.006, Math.max(rh + d.rr * 0.55, Math.min(wbelt - 0.008, rh + d.rr * 0.55 + (gTop - belt) * 0.08)));
  const inner = d.arches.length ? Math.min(...d.arches.map(a => a.inner)) : wb - 0.2;
  const yC = yt + d.crown;
  const pts: Pt[] = [];
  const add = (x: number, y: number, zone: Zone) => pts.push({ x, y, zone });
  // (each point's zone is the zone of the face from it to the next)
  add(0, yc, "floor");
  if (lod < 2) { add(inner, yc, "well"); add(inner, ys, "well"); }
  const rb = Math.min(0.04, Math.max(0.005, (ysh - ys) * 0.3));
  if (lod === 0) { add(wb - rb, ys, "lip"); add(wb - rb * 0.3, ys + rb * 0.3, "lip"); add(wb, ys + rb, "side"); }
  else if (lod === 1) { add(wb - rb, ys, "lip"); add(wb, ys + rb, "side"); }
  else add(wb, ys, "side");
  // the flank: its own corners (stripes, cladding) between the sill and the widest line
  // (as many corners at every station: a split out of reach here is squeezed to the end of its range)
  const lo = ys + rb + 0.002, hi = ysh - 0.002;
  const splits = lod >= 2 ? [] : [...(d.sideSplits ?? []), ...(d.cladding ? [d.cladding] : [])].sort((a, b) => a - b).map(y => Math.max(lo, Math.min(hi, y)));
  const xAt = (y: number) => wb + (ww - wb) * Math.sin(Math.max(0, Math.min(1, (y - ys) / Math.max(0.01, ysh - ys))) * Math.PI / 2);
  if (lod === 0 && !splits.length) add(xAt((ys + ysh) / 2), (ys + ysh) / 2, "side");
  for (const y of splits) add(xAt(y), y, "side");
  if (lod < 3) add(ww, ysh, "shoulder");
  if (lod === 0) add(ww - (ww - wbelt) * 0.45, ysh + (belt - ysh) * 0.6, "shoulder");
  if (d.bed) {
    // (a bed: over the rail and down its inside to the floor)
    const wi = wbelt - d.bed.wall;
    add(wbelt, belt, "rail");
    if (lod < 2) add(wbelt - d.bed.wall * 0.5, belt + 0.012, "rail");
    add(wi, belt, "liner");
    add(wi, d.bed.floor, "liner");
    add(0, d.bed.floor, "liner");
    return pts;
  }
  add(wbelt, belt, lod >= 2 ? "glass" : "trim");
  if (lod < 2) add(wbelt - 0.004, belt + gStep, "glass");
  // the glass house: its own corners (a bus's band over the windows)
  for (const y0 of lod >= 2 ? [] : d.bandSplits ?? []) {
    const y = Math.max(belt + 0.016, Math.min(gTop, y0));
    const t = (y - belt) / Math.max(0.01, gTop - belt);
    add(wbelt + (wg - wbelt) * t, y, "glass");
  }
  if (lod < 3) add(wg, gTop, "edge");
  const rt = Math.min(rh, wg);
  if (lod === 0) add(rt + (wg - rt) * 0.35, gTop + (yt - gTop) * 0.75, "edge");
  add(rt, yt, lod >= 2 ? "top" : "pillar");
  if (lod < 2) add(Math.max(0, rt - 0.085), yt + d.crown * 0.3, "top");
  if (lod === 0) add(rt * 0.5, yt + d.crown * 0.85, "top");
  add(0, yC, "top");
  return pts;
}

/** The z of the stations the body is lofted through, front to back. */
function stations(s: Shape, lod: Lod): number[] {
  const d = s.d, out = new Set<number>();
  const put = (z: number) => { if (z <= d.zf + 1e-6 && z >= d.zr - 1e-6) out.add(Math.round(z * 10000) / 10000); };
  put(d.zf); put(d.zr);
  put(d.windshield[0]); put(d.windshield[1]);
  if (d.rearGlass) { put(d.rearGlass[0]); put(d.rearGlass[1]); }
  // the ends' rounding
  const ends: [number, number][] = [[d.zf, -1], [d.zr, 1]];
  ends.forEach(([z0, dir], i) => {
    const R = d.round[i]!;
    const steps = lod === 0 ? [0.12, 0.35, 0.7, 1] : lod === 1 ? [0.4, 1] : [];
    for (const t of steps) put(z0 + dir * R * t);
  });
  for (const a of d.arches) {
    const n = lod === 0 ? 8 : lod === 1 ? 3 : 2;
    for (let i = 0; i <= n; i++) put(a.z + a.open * Math.cos((i / n) * Math.PI));
    if (lod < 3) { put(a.z + a.open + 0.004); put(a.z - a.open - 0.004); }
  }
  if (lod < 2) {
    for (const [a, b] of d.windows) { put(a); put(b); }
    // (the curves' own knots: all of them near, the roof line's further off)
    for (const c of lod === 0 ? [d.top, d.belt, d.roofHalf, d.half] : [d.top]) for (const [z] of c) put(z);
    // (a little behind the windscreen's foot: the cowl)
    put(d.windshield[1] + 0.06);
  }
  if (lod === 0) for (const z of d.seams) { put(z + 0.007); put(z - 0.007); }
  const list = [...out].sort((a, b) => b - a);
  // fill long gaps
  const most = lod === 0 ? 0.22 : lod === 1 ? 0.9 : Infinity;
  const full: number[] = [];
  for (let i = 0; i < list.length; i++) {
    full.push(list[i]!);
    const next = list[i + 1];
    if (next === undefined) continue;
    const gap = list[i]! - next, n = Math.ceil(gap / most);
    for (let k = 1; k < n; k++) full.push(list[i]! - (gap * k) / n);
  }
  // (drop stations closer than 3 mm, but keep a seam's pair)
  return full.filter((z, i) => i === 0 || full[i - 1]! - z > 0.003);
}

/** how far in a station at `t` m from an end is pulled, for that end's rounding of radius R */
function inset(t: number, R: number): number {
  if (R <= 0 || t >= R) return 0;
  const u = R - t;
  return R - Math.sqrt(Math.max(0, R * R - u * u));
}

/** The outline at z (half), pulled in near the ends for their rounding. */
export function ringAt(s: Shape, z: number, lod: Lod): Pt[] {
  const key = Math.round(z * 10000) * 4 + lod;
  let r = s.rings.get(key);
  if (!r) { r = makeRing(s, z, lod); if (s.rings.size < 20000) s.rings.set(key, r); }
  return r;
}

function makeRing(s: Shape, z: number, lod: Lod): Pt[] {
  const d = s.d;
  const pts = outline(s, z, lod);
  const pull = Math.max(inset(d.zf - z, d.round[0]), inset(z - d.zr, d.round[1]));
  if (pull <= 0) return pts;
  const n = pts.length;
  // (no point pulled higher than the outline's top: where the glass house has shrunk to nothing at a deck, its short faces turn every way)
  const top = Math.max(...pts.map(p => p.y));
  const far = (i: number, step: number) => {
    // (the outline's direction at a point, from neighbours at least 3 cm off, so short faces don't throw it)
    let j = i;
    while (j + step >= 0 && j + step < n) { j += step; if (Math.hypot(pts[j]!.x - pts[i]!.x, pts[j]!.y - pts[i]!.y) >= 0.03) break; }
    return pts[j]!;
  };
  return pts.map((p, i) => {
    const a = far(i, -1), b = far(i, 1);
    // (the outline's outward normal in the section: the tangent turned a quarter clockwise)
    let tx = b.x - a.x, ty = b.y - a.y;
    const l = Math.hypot(tx, ty) || 1;
    tx /= l; ty /= l;
    let nx = ty, ny = -tx;
    if (i === 0) { nx = 0; ny = -1; } else if (i === n - 1) { nx = 0; ny = 1; }
    // (the well and the floor don't move in: the underside stays flat)
    if (p.zone === "floor" || p.zone === "well" || p.zone === "liner") { nx = 0; ny = 0; }
    return { x: Math.max(0, p.x - nx * pull), y: Math.min(top - pull * 0.6, p.y - ny * pull), zone: p.zone };
  });
}

/** Is (x, y) inside the outline at z? (x on either side) */
export function inside(s: Shape, z: number, x: number, y: number): boolean {
  const r = ringAt(s, z, 1), ax = Math.abs(x);
  // (the half outline closed along x = 0: crossings of a ray going +x)
  let c = false;
  for (let i = 0; i < r.length; i++) {
    const p = r[i]!, q = r[(i + 1) % r.length]!;
    if ((p.y > y) !== (q.y > y)) {
      const xi = p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x);
      if (xi > ax) c = !c;
    }
  }
  return c;
}

/** The body's surface at the nose (`end` 1) or the tail (−1), at (x, y): its z (the end's own if it's off the body). */
export function surfaceZ(s: Shape, x: number, y: number, end: 1 | -1, deep = 0.8): number {
  return surfaceZOr(s, x, y, end, deep) ?? (end > 0 ? s.d.zf : s.d.zr) - end * deep;
}

/** The same, or null if (x, y) isn't on the body within `deep` m of the end. */
export function surfaceZOr(s: Shape, x: number, y: number, end: 1 | -1, deep = 0.8): number | null {
  const d = s.d, z0 = end > 0 ? d.zf : d.zr;
  if (inside(s, z0, x, y)) return z0;
  if (!inside(s, z0 - end * deep, x, y)) return null;
  // (by the millimetre: the outlines at whole millimetres are kept, and serve every search)
  let a = 0, b = Math.round(deep * 1000);
  while (b - a > 1) { const m = (a + b) >> 1; if (inside(s, z0 - end * m / 1000, x, y)) b = m; else a = m; }
  return z0 - end * b / 1000;
}

/** The body's side at (y, z): its x (≥ 0). */
export function surfaceX(s: Shape, y: number, z: number): number {
  const r = ringAt(s, z, 0);
  let best = 0;
  for (let i = 0; i < r.length - 1; i++) {
    const p = r[i]!, q = r[i + 1]!;
    if ((p.y - y) * (q.y - y) <= 0 && p.y !== q.y) best = Math.max(best, p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x));
  }
  return best;
}

/** The body's top at (x, z): its y. */
export function surfaceY(s: Shape, x: number, z: number): number {
  const r = ringAt(s, z, 0), ax = Math.abs(x);
  let best = 0;
  for (let i = 0; i < r.length - 1; i++) {
    const p = r[i]!, q = r[i + 1]!;
    if ((p.x - ax) * (q.x - ax) <= 0 && p.x !== q.x) best = Math.max(best, p.y + ((ax - p.x) / (q.x - p.x)) * (q.y - p.y));
  }
  return best;
}

/** The skin's look for a face. */
function faceLook(s: Shape, zone: Zone, z: number, y: number, side: number, zUp: number): Look | null {
  const d = s.d;
  const own = d.zone?.(zone, z, y, side);
  if (own) return own;
  const paint: Look = { color: d.paint, part: PART.PAINT, gloss: d.metal };
  const black: Look = { color: BLACKOUT, gloss: 0.5 };
  const [ws0, ws1] = d.windshield, rg = d.rearGlass;
  const inWs = z < ws1 && z > ws0, inRear = rg ? z < rg[0] && z > rg[1] : false;
  const inWin = d.windows.some(([a, b]) => z < a && z > b);
  const nearFront = z > d.zf - (d.bumpers?.reach ?? 0), nearRear = z < d.zr + (d.bumpers?.reach ?? 0);
  switch (zone) {
    case "floor": case "well": return { color: DARK };
    case "rail": return paint;
    case "liner": return { color: d.bed?.liner ?? DARK };
    case "lip": return d.flares ? { color: TRIMC } : y < (d.cladding ?? 0) ? { color: TRIMC } : paint;
    case "side": case "shoulder": {
      if (d.bumpers && ((nearFront && y < d.bumpers.front) || (nearRear && y < d.bumpers.rear))) return { color: TRIMC, gloss: 0.1 };
      if (d.cladding && y < d.cladding) return { color: TRIMC, gloss: 0.1 };
      if (d.seams.some(q => Math.abs(q - z) < 0.0075) && zUp - z < 0.02) return { color: SEAM };
      return paint;
    }
    case "trim": return inWin || inWs ? { color: d.metal > 0.3 ? "#9fa4a8" : "#1a1b1d", part: d.metal > 0.3 ? PART.CHROME : PART.BAKED, gloss: 0.6 } : paint;
    case "glass": {
      if (inWin) return { color: GLASS_TINT, part: PART.GLASS };
      // (the pillars between the windows black, or painted; behind the last and before the first, paint)
      const between = d.windows.length > 0 && z < d.windows[0]![0] && z > d.windows[d.windows.length - 1]![1];
      return d.pillar === undefined || !between ? paint : d.pillar ? { color: d.pillar, part: PART.PAINT, gloss: d.metal } : black;
    }
    case "edge": return d.roof && z < ws0 && (!rg || z > rg[0]) ? { color: d.roof, gloss: 0.4 } : paint;
    case "pillar": case "top": {
      if (z > ws1 && z < ws1 + 0.06 && zone === "top") return { color: COWL };
      if (zone === "top" && inWs) return { color: GLASS_TINT, part: PART.GLASS };
      if (zone === "top" && inRear) return { color: GLASS_TINT, part: PART.GLASS };
      if (d.roof && z < ws0 && (!rg || z > rg[0])) return { color: d.roof, gloss: 0.4 };
      return paint;
    }
  }
}

/**
 * Loft a design's skin into `m` (both halves), and its end caps. Returns the outline at each end
 * (for the caller to put the grille, lamps and plates on), and the stations used.
 */
export function loft(m: CarMesh, s: Shape, lod: Lod, o: { skip?: (zone: Zone, z: number, y: number, side: number) => boolean; into?: (zone: Zone, z: number, y: number, side: number) => CarMesh | null } = {}): { front: V3[]; rear: V3[]; zs: number[] } {
  const d = s.d;
  const zs = stations(s, lod);
  const rings = zs.map(z => ringAt(s, z, lod));
  const cols = rings[0]!.length;
  for (const side of [1, -1]) {
    const P: V3[][] = rings.map((r, i) => r.map((p): V3 => [side * p.x, p.y, zs[i]!]));
    const style = (i: number, j: number): Look | null => {
      const a = rings[i]![j]!, b = rings[i]![j + 1]!, zMid = (zs[i]! + zs[i + 1]!) / 2, yMid = (a.y + b.y + rings[i + 1]![j]!.y + rings[i + 1]![j + 1]!.y) / 4;
      if (lod >= 2 && a.zone === "floor") return null;
      if (o.skip?.(a.zone, zMid, yMid, side)) return null;
      return faceLook(s, a.zone, zMid, yMid, side, zs[i]!);
    };
    if (o.into) {
      // (faces that belong elsewhere, a door's, go to that mesh)
      const mine: (Look | null)[][] = [], theirs = new Map<CarMesh, (Look | null)[][]>();
      for (let i = 0; i < rings.length - 1; i++) {
        mine.push([]);
        for (let j = 0; j < cols - 1; j++) {
          const a = rings[i]![j]!, zMid = (zs[i]! + zs[i + 1]!) / 2, yMid = (a.y + rings[i]![j + 1]!.y + rings[i + 1]![j]!.y + rings[i + 1]![j + 1]!.y) / 4;
          const where = o.into(a.zone, zMid, yMid, side);
          const l = style(i, j);
          if (where && where !== m) {
            let t = theirs.get(where);
            if (!t) theirs.set(where, t = rings.slice(0, -1).map(() => new Array<Look | null>(cols - 1).fill(null)));
            t[i]![j] = l;
            mine[i]!.push(null);
          } else mine[i]!.push(l);
        }
      }
      m.grid(P, (i, j) => mine[i]![j]!, { flip: side > 0 });
      for (const [mesh, t] of theirs) mesh.grid(P, (i, j) => t[i]![j]!, { flip: side > 0 });
    } else m.grid(P, style, { flip: side > 0 });
  }
  const full = (r: { x: number; y: number }[], z: number): V3[] => [...r.map((p): V3 => [p.x, p.y, z]), ...r.slice(1, -1).reverse().map((p): V3 => [-p.x, p.y, z])];
  const front = full(rings[0]!, zs[0]!), rear = full(rings[rings.length - 1]!, zs[zs.length - 1]!);
  const capLook: Look = { color: d.paint, part: PART.PAINT, gloss: d.metal };
  m.cap(front, [0, 0, 1], d.bed ? { color: d.bed.liner } : capLook);
  m.cap(rear, [0, 0, -1], capLook);
  return { front, rear, zs };
}

/** The dark wall behind a wheel arch, both sides (inside the wheel, so the far side doesn't show through). */
export function wellLiners(m: CarMesh, s: Shape, lod: Lod): void {
  if (lod >= 2) return;
  for (const a of s.d.arches) {
    const n = lod === 0 ? 10 : 5;
    for (const side of [1, -1]) {
      const x = side * (a.inner + 0.002);
      m.look({ color: DARK });
      const pts: V3[] = [];
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * Math.PI;
        pts.push([x, a.r + Math.sin(t) * a.open, a.z + Math.cos(t) * a.open]);
      }
      pts.push([x, s.sill(a.z - a.open), a.z - a.open], [x, s.sill(a.z + a.open), a.z + a.open]);
      m.cap(pts, [side, 0, 0], { color: DARK });
    }
  }
}
