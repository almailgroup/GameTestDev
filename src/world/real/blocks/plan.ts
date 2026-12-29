/**
 * Real-size Kuwait's buildings: what each one is, worked out from its record and the ground it stands on,
 * the same every time: its floors' levels, which side is its front, where its doors, windows, stairs, lift
 * and shops are, what it's faced with. The drawing (draw.ts) and the inside of an opened building
 * (../interiors) both go by it, so a door in the wall is a door in the room behind it.
 *
 * Coordinates: the tile's own (x east, z south, m from its corner) for outlines; a building's **frame**
 * for everything inside it: X along the front wall (to the right, seen from the street), Z out towards the
 * street, its origin on the middle of the front wall. `toFrame` and `fromFrame` go between.
 */
import { FLAG, type BuildingKind, type RealBuilding } from "./decode";
import { centroidOf, inside, minRect, rng, ringArea, type P2 } from "./mesh";
import { bayAt, bayCount, DOORS, NO_DOOR, SHOP_MIX, shopMixAt, openingsOf, SPEC, type DoorName, type SpecName, type WallBays } from "./specs";
import { signFor, type ShopType } from "./signs";
import { lookOf, type Look } from "./look";
import { castAlone, mightTrade, type Cast, type Style } from "./styles";

export interface Frame { ox: number; oz: number; ux: number; uz: number }
/** a point of the tile in the building's frame, and back */
export const toFrame = (f: Frame, x: number, z: number): P2 => { const dx = x - f.ox, dz = z - f.oz; return [dx * f.ux + dz * f.uz, -dx * f.uz + dz * f.ux]; };
export const fromFrame = (f: Frame, X: number, Z: number): P2 => [f.ox + X * f.ux - Z * f.uz, f.oz + X * f.uz + Z * f.ux];
/** the frame's turn (three.js yaw) */
export const frameYaw = (f: Frame): number => Math.atan2(-f.uz, f.ux);

/** towards Mecca from Kuwait (x east, z south): 224.7° */
export const QIBLA: P2 = [-0.7034, 0.7108];

/** a rectangle in the frame */
export interface Box2 { x0: number; x1: number; z0: number; z1: number }

/** the stairs (and lift) that go up through a building, in its frame: middle lines of their walls */
export interface Core {
  stair: Box2;
  lift: Box2 | null;
  /** the column of the plan they stand in */
  x0: number;
  x1: number;
  /** the corridor beside the stairs (a house's): which side, −1 or 1; 0: none, the corridor runs across in front of them (flats, offices) */
  side: -1 | 0 | 1;
  /** how deep the corridor across is, m */
  cross: number;
}

/** `sign`: its name (signs.ts), `board`: which of its trade's colours it's painted in */
export interface Shop { edge: number; bay: number; type: ShopType; sign: number; board: number; seed: number }

export interface Plan {
  b: RealBuilding;
  kind: BuildingKind;
  /** its outline and lot, anticlockwise from above, in the tile's coordinates; the lot's edge with the gate */
  ring: P2[];
  lot: P2[] | null;
  gate: number;
  /** the walled lot it stands in though it's another house's (a diwaniya's: its door has a way of its own through that wall) */
  host: P2[] | null;
  /** where along its own lot's gate edge (0 … 1) a diwaniya in its yard has its door: the vehicles' gate keeps clear of it */
  guest: number;
  /** what of that wall has the diwaniya built up behind it, 0 … 1 (null: nothing): no gate can open there */
  built: [number, number] | null;
  /** its foundations' bottom, its ground floor, the roof's level, m (absolute) */
  foot: number;
  f0: number;
  top: number;
  para: number;
  /** storeys: how many, the ground floor's height, the others' */
  levels: number;
  gh: number;
  sh: number;
  /** towards the street (a unit vector), if it's known */
  fwd: P2 | null;
  /** the front edge, and the frame on it */
  front: number;
  frame: Frame;
  ringF: P2[];
  /** over which edges there's room for what stands out from the roof (no wall next door) */
  clear: boolean[];
  /** every edge's bays on the ground floor and above */
  low: WallBays[];
  high: WallBays[];
  /** a house's set-back top storey (its outline, its bays), or null */
  ann: { ring: P2[]; walls: WallBays[]; top: number } | null;
  core: Core | null;
  /** the stair's head on the roof (its outline), if you can go up */
  tower: P2[] | null;
  shops: Shop[];
  /** its street front's shops go this deep, m (0: none) */
  shopDepth: number;
  /** what it's finished in, and its number for the shader (0 … 255) */
  look: Look;
  seed: number;
  /** a number none of its neighbours has (0 … 23) */
  nth: number;
  /** can you go in? */
  enter: boolean;
}

/** a floor's level, and how high its storey is */
export const floorY = (p: Pick<Plan, "f0" | "gh" | "sh">, s: number): number => p.f0 + (s <= 0 ? 0 : p.gh + (s - 1) * p.sh);
export const storeyH = (p: Pick<Plan, "gh" | "sh">, s: number): number => (s <= 0 ? p.gh : p.sh);

/** the kinds with an inside */
export const ENTERABLE = new Set<BuildingKind>(["villa", "apartment", "commercial", "tower", "mosque", "school", "hospital", "warehouse", "workshop", "coop", "baqala", "farm", "civic", "hangar", "shed", "diwaniya"]);

/** a stair's room: how wide it is between its walls' middles, and how deep for a storey this high */
export const STAIR_W = 2.9;
export const WALL_T = 0.16;
export const OUTER_T = 0.3;
export const stairSteps = (h: number): number => { const n = Math.ceil(h / 0.19); return n + (n % 2); };
export const TREAD = 0.26;
export const LANDING = 1.15;
export const stairDepth = (h: number): number => (stairSteps(h) / 2 - 1) * TREAD + 2 * LANDING + WALL_T;

/** a pavement reaches this far from the asphalt's edge, m */
const PAVED = 3.7;
/** what's driven into: its floor's as low as the ground (or the pavement) lets it be */
const SHEDS = new Set<BuildingKind>(["warehouse", "workshop", "hangar", "shed"]);

export interface PlanEnv {
  /** a phone's: balconies on the street front alone */
  mobile?: boolean;
  ground(x: number, z: number): number;
  /** how far foundations go below the lowest ground, m */
  sink: number;
  /** the way to the nearest road from a point (the tile's coordinates), or null */
  road(x: number, z: number): P2 | null;
  /** how far a point is from the nearest road's edge, m */
  gap?(x: number, z: number): number;
  /** is another building at a point? */
  taken?(x: number, z: number, own: P2[]): boolean;
}

const hyp = (a: number, b: number): number => Math.sqrt(a * a + b * b);
/** the outward normal of edge k of an anticlockwise ring */
export function edgeNormal(r: P2[], k: number): P2 {
  const a = r[k]!, b = r[(k + 1) % r.length]!, dx = b[0] - a[0], dz = b[1] - a[1], L = hyp(dx, dz) || 1;
  return [-dz / L, dx / L];
}
export const edgeLength = (r: P2[], k: number): number => { const a = r[k]!, b = r[(k + 1) % r.length]!; return hyp(b[0] - a[0], b[1] - a[1]); };

/** the lowest and highest ground under an outline: along its edges and across it, every few metres */
export function groundUnder(r: P2[], ground: (x: number, z: number) => number, step = 4): { lo: number; hi: number } {
  let lo = Infinity, hi = -Infinity, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const at = (x: number, z: number) => { const y = ground(x, z); if (y < lo) lo = y; if (y > hi) hi = y; };
  for (let k = 0, n = r.length; k < n; k++) {
    const a = r[k]!, b = r[(k + 1) % n]!, m = Math.floor(hyp(b[0] - a[0], b[1] - a[1]) / step);
    at(a[0], a[1]);
    for (let q = 1; q <= m; q++) { const t = q / (m + 1); at(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); }
    x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); z0 = Math.min(z0, a[1]); z1 = Math.max(z1, a[1]);
  }
  const s = Math.max(step, Math.max(x1 - x0, z1 - z0) / 12);
  for (let x = x0 + s / 2; x < x1; x += s) for (let z = z0 + s / 2; z < z1; z += s) if (inside(x, z, r)) at(x, z);
  return Number.isFinite(lo) ? { lo, hi } : { lo: 0, hi: 0 };
}

/** how far out from a wall a street is still its street, m */
const BEFORE = 25;
/** what stands with its front to a street, wherever that is about it */
const FRONTED = new Set<BuildingKind>(["commercial", "apartment", "tower", "civic", "hospital", "baqala", "warehouse", "workshop", "hangar", "shed"]);

/** storeys: how many, the ground floor's height, the others', the parapet */
function storeys(b: RealBuilding, shops: boolean): { levels: number; gh: number; sh: number; para: number } {
  const L = Math.max(1, b.levels), H = b.height;
  const by = (gh: number, sh: number, para: number, n = L) => {
    if (!(H > 0)) return { levels: n, gh, sh, para };
    // (its mapped height: the storeys shared out over it)
    let m = n, s = m > 1 ? (H - gh) / (m - 1) : sh;
    if (m > 1 && (s < 2.9 || s > 5)) { m = Math.max(1, Math.round((H - gh) / sh) + 1); s = m > 1 ? (H - gh) / (m - 1) : sh; }
    return m > 1 ? { levels: m, gh, sh: s, para } : { levels: 1, gh: Math.max(3, Math.min(H, 12)), sh, para };
  };
  switch (b.kind) {
    case "villa": case "diwaniya": return { levels: Math.min(L, 4), gh: b.kind === "diwaniya" ? 3.6 : 3.4, sh: 3.4, para: 0.95 };
    case "apartment": return by(shops ? 4.1 : 3.6, 3.2, 1);
    case "commercial": return by(shops || L < 3 ? 4.3 : 4.2, 3.6, 1);
    case "tower": return by(5, 3.8, 1.5);
    case "mosque": return { levels: 1, gh: H > 0 ? Math.min(H, 14) : 0, sh: 3.6, para: 1 };
    case "warehouse": case "hangar": case "shed": case "workshop":
      return { levels: 1, gh: H > 0 ? Math.max(3, H) : b.kind === "warehouse" ? 8 + (b.seed % 3) : b.kind === "workshop" ? 5.5 : b.kind === "hangar" ? 12 : 3.6, sh: 3.6, para: 0.6 };
    case "coop": return { levels: 2, gh: 5.4, sh: 3.4, para: 1.2 };
    case "baqala": return { levels: 1, gh: 4.4, sh: 3.4, para: 0.6 };
    case "farm": return { levels: 1, gh: 3.6, sh: 3.4, para: 0.6 };
    case "school": return by(3.8, 3.8, 1);
    case "mall": return by(5, 5, 1.5, Math.max(L, 3));
    case "stadium": return { levels: 1, gh: H > 0 ? H : 16, sh: 3.6, para: 1 };
    default: return by(4.2, 3.7, 1);
  }
}

/** what a building's walls are like above and on the ground, front and sides, in its style */
function specsFor(b: RealBuilding, st: Style, shops: boolean): { low: SpecName; high: SpecName; sideLow: SpecName; sideHigh: SpecName; door: DoorName } {
  const side = st.side ?? st.high, all = (door: DoorName) => ({ low: st.low ?? st.high, high: st.high, sideLow: side, sideHigh: side, door });
  switch (b.kind) {
    case "villa": case "diwaniya": return all("villa");
    case "farm": return all("side");
    case "apartment": return { ...all("lobby"), ...(shops ? { low: "shopRow" as const } : {}) };
    case "commercial": return shops ? { ...all("lobby"), low: "shopRow" } : all("office");
    case "mosque": return all("mosque");
    case "warehouse": case "workshop": case "hangar": return { low: "shutters", high: "none", sideLow: "none", sideHigh: "none", door: "shutter" };
    case "shed": return { low: "shedHigh", high: "none", sideLow: "shedHigh", sideHigh: "none", door: "shed" };
    case "coop": return { low: "shopWindow", high: st.high, sideLow: "none", sideHigh: side, door: "shop" };
    case "baqala": return { low: "shopWindow", high: "none", sideLow: "none", sideHigh: "none", door: "shop" };
    case "stadium": return { low: "none", high: "none", sideLow: "none", sideHigh: "none", door: "side" };
    default: return all("office");
  }
}

/** how far into the outline (its frame's −Z) a line at X goes: from the front's nearest wall to the back's, or null */
export function depthAt(ring: P2[], X: number): { front: number; back: number } | null {
  const zs: number[] = [];
  for (let k = 0, n = ring.length; k < n; k++) {
    const a = ring[k]!, b = ring[(k + 1) % n]!;
    if ((a[0] > X) === (b[0] > X)) continue;
    zs.push(a[1] + (b[1] - a[1]) * (X - a[0]) / (b[0] - a[0]));
  }
  if (zs.length < 2) return null;
  zs.sort((p, q) => q - p);
  // (a wing may stand forward of the front wall: the stretch that starts at it, nearest Z = 0)
  let best = 0;
  for (let k = 0; k + 1 < zs.length; k += 2) if (Math.abs(zs[k]!) < Math.abs(zs[best]!)) best = k;
  return { front: zs[best]!, back: zs[best + 1]! };
}

export const boxCorners = (q: Box2): P2[] => [[q.x0, q.z1], [q.x1, q.z1], [q.x1, q.z0], [q.x0, q.z0]];
/** is a rectangle in an outline, `pad` from its walls? */
export function boxIn(q: Box2, ring: P2[], pad: number): boolean {
  for (const [x, z] of boxCorners(q)) if (!inside(x, z, ring)) return false;
  for (let k = 0, n = ring.length; k < n; k++) {
    // (no corner of the outline in it, no edge nearer than `pad`)
    const a = ring[k]!, b = ring[(k + 1) % n]!;
    if (a[0] > q.x0 - pad && a[0] < q.x1 + pad && a[1] > q.z0 - pad && a[1] < q.z1 + pad) return false;
    const m = Math.max(1, Math.ceil(hyp(b[0] - a[0], b[1] - a[1]) / 0.5));
    for (let s = 1; s < m; s++) { const x = a[0] + (b[0] - a[0]) * s / m, z = a[1] + (b[1] - a[1]) * s / m; if (x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad) return false; }
  }
  return true;
}

/** how much wall a lobby and the corridor behind it need in common for a way through, m */
const LOBBY_WAY = 1.5;
/** how deep the entrance hall in front of the stairs should be */
const HALL = 2.4;

/** where a house's stairs go: in the middle column behind the entrance hall, a corridor beside them */
function houseCore(ring: P2[], doorX: number, hmax: number, r: () => number): Core | null {
  const d = stairDepth(hmax), side = r() < 0.5 ? -1 : 1, aisle = 1.45;
  let X0 = Infinity, X1 = -Infinity;
  for (const [x] of ring) { X0 = Math.min(X0, x); X1 = Math.max(X1, x); }
  for (const cw of [STAIR_W + aisle, STAIR_W]) {
    const tries = [0, -0.6, 0.6, -1.4, 1.4, -2.4, 2.4].map(d => doorX + d - cw / 2);
    if (cw > STAIR_W + 0.1 && (X1 - X0 - cw) / 2 < 2.6) { if (X1 - X0 < 9.5) continue; const l = X0 + OUTER_T - WALL_T / 2, r2 = X1 - OUTER_T + WALL_T / 2 - cw; tries.unshift(...(doorX - X0 < X1 - doorX ? [l, l + 0.25] : [r2, r2 - 0.25])); }
    for (const x0 of tries) {
      const x1 = x0 + cw;
      const L = depthAt(ring, x0 + 0.05), R = depthAt(ring, x1 - 0.05), M = depthAt(ring, (x0 + x1) / 2);
      if (!L || !R || !M) continue;
      const front = Math.min(L.front, R.front, M.front), back = Math.max(L.back, R.back, M.back), D = front - back;
      if (D < d + HALL + 0.3) continue;
      // (a room behind the stairs if there's space for one, else the stairs against the back wall)
      let hall = Math.max(HALL + 0.4, Math.min(D * 0.42, 9)), rest = D - hall - d;
      if (rest < 2.3) { rest = 0; hall = D - d; }
      const z1 = front - hall, z0 = rest ? z1 - d : back, sx = cw > STAIR_W + 0.1 ? (side < 0 ? x1 - STAIR_W : x0) : x0;
      const stair = { x0: sx, x1: sx + STAIR_W, z0, z1 };
      if (!boxIn({ x0: x0 + 0.3, x1: x1 - 0.3, z0: z0 + 0.4, z1: front - 0.4 }, ring, 0)) continue;
      return { stair, lift: null, x0, x1, side: cw > STAIR_W + 0.1 ? side : 0, cross: 0 };
    }
  }
  return null;
}

/** how badly walls at X = a and X = b would run into the openings of the outside walls they meet (front and back; both storeys' kinds) */
function clash(ring: P2[], kinds: WallBays[][], sh: number): (a: number, b: number) => number {
  const at: [number, number, number][] = [];
  for (let k = 0; k < ring.length; k++) {
    const p = ring[k]!, q = ring[(k + 1) % ring.length]!, L = hyp(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / (L || 1);
    if (Math.abs(ux) < 0.94) continue;
    kinds.forEach((w, s) => { for (const o of openingsOf(w[k]!, s, sh)) { const e = p[0] + ux * o.u0, g = p[0] + ux * o.u1; at.push([Math.min(e, g), Math.max(e, g), o.door ? 4 : 1]); } });
  }
  // (flat, and each place asked about once: a block's stairs are tried in sixty places a bay)
  const N = at.length, lo = new Float64Array(N), hi = new Float64Array(N), ws = new Float64Array(N), had = new Map<number, number>();
  at.forEach(([a, b, w], i) => { lo[i] = a; hi[i] = b; ws[i] = w; });
  const one = (v: number): number => {
    const got = had.get(v);
    if (got !== undefined) return got;
    let c = 0;
    for (let i = 0; i < N; i++) if (v > lo[i]! - 0.16 && v < hi[i]! + 0.16) c += ws[i]! + Math.min(v - lo[i]!, hi[i]! - v) + 0.16;
    had.set(v, c);
    return c;
  };
  return (a, b) => one(a) + one(b);
}

/** where flats' or offices' stairs and lift go: side by side behind a corridor across, behind the shops or the lobby */
function blockCore(ring: P2[], doorX: number, hmax: number, frontZone: number, shops: boolean, lift: boolean, hits: (a: number, b: number) => number): Core | null {
  const d = stairDepth(hmax), lw0 = lift ? 2.1 : 0, cw0 = STAIR_W + lw0;
  let X0 = Infinity, X1 = -Infinity;
  for (const [x] of ring) { X0 = Math.min(X0, x); X1 = Math.max(X1, x); }
  const fit = (x0: number, wide: number): Core | null => {
    const x1 = x0 + cw0 + wide, sw = STAIR_W + (lift ? 0 : wide);
    const L = depthAt(ring, x0 + 0.05), R = depthAt(ring, x1 - 0.05), M = depthAt(ring, (x0 + x1) / 2);
    if (!L || !R || !M) return null;
    const front = Math.min(L.front, R.front, M.front), back = Math.max(L.back, R.back, M.back), D = front - back;
    let cross = 1.8, fz = Math.max(frontZone, Math.min(D * 0.3, 6)), rest = D - fz - cross - d;
    if (rest < 0) { fz = D - cross - d; rest = 0; }
    // (a shallow building: straight in from the street to the corridor before the stairs)
    if (fz < 2.6) { if (shops || D - d < 1.75) return null; cross = D - d; fz = 0; }
    if (rest < 2.6) { fz += rest; rest = 0; }
    const z1 = front - fz - cross, z0 = rest ? z1 - d : back;
    if (!boxIn({ x0: x0 + 0.3, x1: x1 - 0.3, z0: z0 + 0.4, z1: front - 0.4 }, ring, 0)) return null;
    return { stair: { x0, x1: x0 + sw, z0, z1 }, lift: lift ? { x0: x0 + sw, x1, z0: z1 - 2.1, z1 } : null, x0, x1, side: 0, cross };
  };
  // (a narrow building: against one side, so what's left is wide enough to live in)
  if ((X1 - X0 - cw0) / 2 < 3.6) {
    const l = X0 + OUTER_T - WALL_T / 2, r = X1 - OUTER_T + WALL_T / 2 - cw0;
    for (const v of Math.abs(l + cw0 / 2 - doorX) < Math.abs(r + cw0 / 2 - doorX) ? [l, r] : [r, l]) { const c = fit(v, 0) ?? fit(v + (v === l ? 0.25 : -0.25), 0); if (c) return c; }
  } else {
    // (its walls between the windows, if a little to one side or a wider lift does it; the door's in it)
    const at: [number, number, number][] = [], r1 = (v: number): number => Math.round(v * 1e6) / 1e6;
    for (let o = -1.4; o <= 1.41; o += 0.2) for (const wide of [0, 0.25, 0.5, 0.75]) { const x0 = doorX + o - (cw0 + wide) / 2; at.push([hits(r1(x0), r1(x0 + cw0 + wide)) + Math.abs(o) * 0.12 + wide * 0.1, x0, wide]); }
    at.sort((a, b) => a[0] - b[0]);
    for (const [, x0, wide] of at.slice(0, 12)) { const c = fit(x0, wide); if (c) return c; }
  }
  for (const o of [0, -0.8, 0.8, -1.8, 1.8, -3, 3, -4.5, 4.5]) { const c = fit(doorX + o - cw0 / 2, 0); if (c) return c; }
  return null;
}

/** a building's plan (`cast`: the style it's been given, its neighbours known: styles.ts) */
export function planOf(b: RealBuilding, ring: P2[], lot: P2[] | null, env: PlanEnv, host: P2[] | null = null, cast: Cast = castAlone(b)): Plan {
  const r = rng(b.seed * 1597334677 + 19), g = groundUnder(ring, env.ground);
  const [cx, cz] = centroidOf(ring);
  // towards the street: the lot's gate, else the nearest road; a walled lot with no gate gets one on that side
  let gate = b.gate, fwd: P2 | null = null;
  if (lot && gate < 0 && !(b.kind === "coop" || b.kind === "farm")) {
    const to = env.road(cx, cz);
    let best = -Infinity;
    for (let k = 0; k < lot.length; k++) {
      const L = edgeLength(lot, k);
      if (L < 5) continue;
      const n = edgeNormal(lot, k), s = to ? n[0] * to[0] + n[1] * to[1] : L * 0.01;
      if (s > best) { best = s; gate = k; }
    }
  }
  if (lot && gate >= 0) fwd = edgeNormal(lot, gate);
  else fwd = env.road(cx, cz);
  // the front: the longest edge that looks at the street and has room before it
  const free = (k: number): boolean => {
    if (!env.taken) return true;
    const a = ring[k]!, c = ring[(k + 1) % ring.length]!, n = edgeNormal(ring, k);
    return !env.taken((a[0] + c[0]) / 2 + n[0] * 1.1, (a[1] + c[1]) / 2 + n[1] * 1.1, ring);
  };
  // (square to the building's own run, if it can be: not a corner cut off)
  const mr = minRect(ring), square = (k: number): boolean => { const n = edgeNormal(ring, k), d = Math.abs(n[0] * mr.ux + n[1] * mr.uz); return d > 0.98 || d < 0.2; };
  let front = 0, best = -Infinity, open = false;
  for (let k = 0; k < ring.length; k++) {
    const L = edgeLength(ring, k), n = edgeNormal(ring, k), dot = fwd ? n[0] * fwd[0] + n[1] * fwd[1] : 0.5, ok = free(k);
    const s = (ok ? 40 : 0) + (L >= 3 ? 20 : 0) + (dot > 0.45 ? 30 : dot * 12) + Math.min(L, 40) * 0.25 + (dot > 0.45 ? dot * 4 : 0) + (square(k) ? 9 : 0);
    // (a mosque's way in isn't through the wall you pray towards)
    const pray = b.kind === "mosque" ? Math.max(0, n[0] * QIBLA[0] + n[1] * QIBLA[1] - 0.5) * 90 : 0;
    if (s - pray > best) { best = s - pray; front = k; open = ok; }
  }
  // how far out from a wall a street runs, nothing standing between, m (Infinity: there's none before it)
  const street = (k: number): number => {
    const a = ring[k]!, c = ring[(k + 1) % ring.length]!, n = edgeNormal(ring, k);
    let near = Infinity;
    if (env.gap) for (const t of [0.5, 0.2, 0.8]) for (let o = 1; o <= BEFORE && o < near; o += 2) {
      const x = a[0] + (c[0] - a[0]) * t + n[0] * o, z = a[1] + (c[1] - a[1]) * t + n[1] * o;
      if (env.taken?.(x, z, ring)) break;
      if (env.gap(x, z) < 0.5) near = o;
    }
    return near;
  };
  // (a big one's middle is a long way from any road, or nearer the wrong one: the wall that does look on a street, then)
  let before = FRONTED.has(b.kind) ? street(front) : Infinity;
  if (before === Infinity && FRONTED.has(b.kind) && !(lot && b.gate >= 0)) {
    let at = -1, bs = -Infinity;
    for (let k = 0; k < ring.length; k++) { const L = edgeLength(ring, k); if (k === front || L < 5 || !free(k)) continue; const d = street(k), v = Math.min(L, 40) * 0.5 - d + (square(k) ? 6 : 0); if (d < Infinity && v > bs) { bs = v; at = k; } }
    if (at >= 0) { front = at; open = true; fwd = edgeNormal(ring, at); before = street(at); }
  }
  const trades = (b.flags & FLAG.SHOPS) !== 0 || (mightTrade(b) && before < Infinity), st = storeys(b, trades);
  if (b.kind === "mosque" && !st.gh) { const q = minRect(ring); st.gh = q.a * q.b > 900 ? 9 : 7.2; }
  const fa = ring[front]!, fb = ring[(front + 1) % ring.length]!, FL = edgeLength(ring, front) || 1;
  const frame: Frame = { ox: (fa[0] + fb[0]) / 2, oz: (fa[1] + fb[1]) / 2, ux: (fb[0] - fa[0]) / FL, uz: (fb[1] - fa[1]) / FL };
  const ringF = ring.map(([x, z]) => toFrame(frame, x, z));
  const area = ringArea(ring), slope = g.hi - g.lo;
  // (the ground floor over the highest ground under it; on a steep site it's cut in instead, and has no way in)
  // and over the pavement, where there's one at its front (streets.ts lays it up to 0.3 m over the ground)
  const paved = !!env.gap && [0.2, 0.5, 0.8].some(t => { const n = edgeNormal(ring, front); return env.gap!(fa[0] + (fb[0] - fa[0]) * t + n[0], fa[1] + (fb[1] - fa[1]) * t + n[1]) < PAVED; });
  const steep = slope > 1.5, f0 = (steep ? (g.lo + g.hi) / 2 : g.hi) + (paved ? (SHEDS.has(b.kind) ? 0.2 : 0.32) : 0.12);
  const sp = specsFor(b, cast.style, trades), look = lookOf(b, cast, r), seed = cast.seed;
  // the walls' bays
  const facingStreet = (k: number): boolean => { if (k === front) return true; if (!fwd) return false; const n = edgeNormal(ring, k); return n[0] * fwd[0] + n[1] * fwd[1] > 0.45 && free(k); };
  const wall = (k: number, up: boolean): WallBays => {
    const L = Math.round(edgeLength(ring, k) * 100) / 100, st2 = facingStreet(k), own: SpecName = up ? (st2 ? sp.high : sp.sideHigh) : st2 ? sp.low : sp.sideLow;
    // (the shops' doors are on the front; round the corner they've windows)
    const spec = SPEC[own === "shopRow" && k !== front ? "shopWindow" : own === "shutters" && k !== front ? "none" : own];
    return { L, spec, n: bayCount(L, spec), door: NO_DOOR, doorKind: sp.door, balcony: st2 && up };
  };
  const low = ring.map((_, k) => wall(k, false)), high = ring.map((_, k) => wall(k, true));
  const fw = low[front]!;
  let levels = st.levels;
  // the door: the bay nearest the middle
  const mid = (w: WallBays): number => (w.n % 2 ? (w.n - 1) / 2 : w.n / 2 - (r() < 0.5 ? 1 : 0));
  let shopFront = sp.low === "shopRow";
  let enter = ENTERABLE.has(b.kind) && !(b.flags & FLAG.EMPTY) && open && !steep && FL >= 3 && area >= 22;
  if (fw.n === 0 && enter) {
    // (a short front: one bay, the door in it)
    const alt = b.kind === "baqala" || b.kind === "coop" ? SPEC.shopWindow : SPEC.villa;
    if (sp.low === "shutters" && FL < 5) { fw.spec = SPEC.shedHigh; fw.doorKind = "shed"; } else if (sp.low === "shutters") fw.n = 1; else fw.spec = alt;
    fw.n = 1;
  }
  if (sp.low === "shutters" && fw.n > 0 && FL / fw.n < 5.2) { fw.spec = SPEC.shedHigh; fw.doorKind = "shed"; fw.n = Math.max(1, bayCount(fw.L, fw.spec)); }
  // (a wall's vertex has six bits for it)
  if (fw.n > 0 && enter) fw.door = Math.max(0, Math.min(fw.n - 1, NO_DOOR - 1, mid(fw)));
  // (a house's balcony is over its door)
  if (b.kind === "villa" && levels > 1 && fw.door !== NO_DOOR && r() < (cast.style.balc ?? 0.5)) { high[front]!.door = fw.door; fw.balcony = high[front]!.balcony = true; }
  else if (b.kind === "villa") { fw.balcony = false; for (const w of high) w.balcony = false; }
  // the shops along the street; one of the bays is the way up (if there's more than one, and storeys above)
  const shops: Shop[] = [];
  let shopDepth = 0;
  const shopIn = (i: number): void => {
    const s2 = rng(b.seed * 40503 + i * 131 + 7), type: ShopType = SHOP_MIX[shopMixAt(seed, i)]!;
    shops.push({ edge: front, bay: i, type, sign: signFor(type, cast.names && i < cast.names.length ? cast.names[i]! : cast.nth + i * 7), board: cast.nth + i * 3, seed: Math.floor(s2() * 4294967296) >>> 0 });
  };
  if (shopFront && enter && fw.n === 1 && levels > 1 && b.kind !== "baqala" && b.kind !== "coop") {
    // (one bay wide, with storeys above: a small shop beside the way up; no room for both: the way up, or in a low one the shop)
    if (FL >= 6.2) { fw.n = 2; fw.door = b.seed & 1; }
    else if (levels > 2) { fw.spec = SPEC[sp.sideLow]; fw.n = Math.max(1, bayCount(fw.L, fw.spec)); fw.door = mid(fw); shopFront = false; }
  }
  if (shopFront && enter) {
    if (fw.n < 2 || levels < 2) fw.door = NO_DOOR;
    if (fw.spec === SPEC.shopRow) for (let i = 0; i < fw.n; i++) if (i !== fw.door) shopIn(i);
  } else if (b.kind === "baqala" || b.kind === "coop") shops.push({ edge: front, bay: fw.door, type: b.kind, sign: signFor(b.kind, cast.name), board: cast.nth, seed: b.seed });
  const doorAt = fw.door !== NO_DOOR && fw.n ? bayAt(fw.L, fw.n, fw.spec, fw.door).c - fw.L / 2 : 0;
  // the stairs
  let core: Core | null = null, ann: Plan["ann"] = null, tower: P2[] | null = null;
  const hmax = Math.max(st.gh, levels > 1 ? st.sh : 0);
  const house = b.kind === "villa" || b.kind === "diwaniya" || b.kind === "farm";
  if (enter && levels > 1) {
    if (b.kind === "villa") {
      core = houseCore(ringF, doorAt, hmax, r);
      // (no room for them behind this door, where the outline's notched: the door in the nearest bay that has)
      if (!core && fw.n > 1 && fw.door !== NO_DOOR) for (const i of [...Array(Math.min(fw.n, NO_DOOR)).keys()].sort((p, q) => Math.abs(p - fw.door) - Math.abs(q - fw.door))) {
        core = houseCore(ringF, bayAt(fw.L, fw.n, fw.spec, i).c - fw.L / 2, hmax, r);
        if (core) { fw.door = i; if (fw.balcony) high[front]!.door = i; break; }
      }
    }
    else if (b.kind === "apartment" || b.kind === "commercial" || b.kind === "tower" || b.kind === "civic" || b.kind === "hospital") {
      shopDepth = shops.length ? Math.min(9, Math.max(4.6, 6 + r() * 2.5)) : 0;
      const hits = clash(ringF, [low, high], st.sh);
      core = blockCore(ringF, doorAt, hmax, shopDepth || 3.4, shops.length > 0, levels > 2, hits);
      // (a block whose stairs don't fit behind the middle of its front, where its outline's notched: behind another of its bays, the nearest that has room; or behind shallower shops)
      if (!core && fw.n > 1) {
        const bays = [...Array(Math.min(fw.n, NO_DOOR)).keys()].map(i => bayAt(fw.L, fw.n, fw.spec, i).c - fw.L / 2).sort((p, q) => Math.abs(p - doorAt) - Math.abs(q - doorAt));
        search: for (const fz of shops.length ? [shopDepth, 4.6] : [3.4]) for (const x of bays) { core = blockCore(ringF, x, hmax, fz, shops.length > 0, levels > 2, hits); if (core) { if (shops.length) shopDepth = fz; break search; } }
      }
      // (the street door opens on the hall before the stairs: in a narrow building, where they're to one side, it goes there too)
      if (core && !shops.length && fw.n) {
        const c = core, dw = DOORS[fw.doorKind].w / 2, in0 = (i: number) => { const x = bayAt(fw.L, fw.n, fw.spec, i).c - fw.L / 2; return Math.min(x - dw - c.x0, c.x1 - x - dw); };
        if (fw.door === NO_DOOR || in0(fw.door) < 0.25) { let at = -1; for (let i = 0; i < Math.min(fw.n, NO_DOOR); i++) if (at < 0 || in0(i) > in0(at)) at = i; if (at >= 0 && (fw.door === NO_DOOR || in0(at) > in0(fw.door))) fw.door = at; }
        // (the stairs only fit off to one side of every door there could be: no way up from the street)
        // (a wide lobby's doors that don't fit before them: a plain one)
        if (in0(fw.door) < 0 && in0(fw.door) + dw - DOORS.side.w / 2 >= 0) fw.doorKind = "side";
        else if (in0(fw.door) < 0) core = null;
      }
      if (core && shops.length) {
        // (between shops the way up is the bay before the stairs, wherever they've had to go: its lobby opens on the corridor across; none that does, or it's all one shop: no way up)
        const c = core, over = (i: number): number => { const q = bayAt(fw.L, fw.n, fw.spec, i), x = q.c - fw.L / 2; return Math.min(i === fw.n - 1 ? fw.L / 2 : x + q.w / 2, c.x1) - Math.max(i ? x - q.w / 2 : -fw.L / 2, c.x0); };
        if (fw.door !== NO_DOOR && over(fw.door) < LOBBY_WAY) {
          const had = fw.door;
          for (let i = 0; i < Math.min(fw.n, NO_DOOR); i++) if (over(i) > over(fw.door)) fw.door = i;
          if (fw.door !== had) { shops.splice(shops.findIndex(q => q.bay === fw.door), 1); shopIn(had); shops.sort((p, q) => p.bay - q.bay); }
        }
        if (fw.door === NO_DOOR || over(fw.door) < LOBBY_WAY) core = null;
      }
      if (!core) {
        // (too shallow for stairs: no door that says there's a way up; the ground floor's all shops, on a street; else it's shut)
        shopDepth = 0;
        const had = fw.door;
        fw.door = NO_DOOR;
        if ((b.kind === "apartment" || b.kind === "commercial") && (trades || before < Infinity)) {
          if (shops.length) { if (had !== NO_DOOR) { shopIn(had); shops.sort((p, q) => p.bay - q.bay); } }
          else if (fw.spec !== SPEC.shopRow) { fw.spec = SPEC.shopRow; fw.n = Math.max(1, bayCount(fw.L, fw.spec)); st.gh = Math.max(st.gh, 4.1); for (let i = 0; i < fw.n; i++) shopIn(i); }
        }
        enter = shops.length > 0;
      }
      if (core && shops.length) shopDepth = depthAt(ringF, (core.x0 + core.x1) / 2)!.front - core.stair.z1 - core.cross;
    }
  }
  if (shops.length && !shopDepth) shopDepth = 1e3;
  const topFull = floorY({ f0, gh: st.gh, sh: st.sh }, levels);
  let top = topFull;
  if (b.kind === "villa" && levels >= 3) {
    // the top storey set back: the outline drawn in about the stairs (or its middle)
    const c: P2 = core ? [(core.stair.x0 + core.stair.x1) / 2, (core.stair.z0 + core.stair.z1) / 2] : toFrame(frame, cx, cz);
    const s0 = 0.55 + r() * 0.13;
    for (let s = s0; s < 0.86; s += 0.05) {
      const q = ringF.map(([x, z]) => [c[0] + (x - c[0]) * s, c[1] + (z - c[1]) * s] as P2), m = minRect(q);
      if (m.b < 2.6 || (core && !boxIn(core.stair, q, core.side ? 0.35 : 0.2))) continue;
      const rg = q.map(([X, Z]) => fromFrame(frame, X, Z));
      if (!rg.every(([x, z]) => inside(x, z, ring) || near(x, z, ring) < 0.05)) continue;
      const lv = levels - 1;
      top = floorY({ f0, gh: st.gh, sh: st.sh }, lv);
      const walls: WallBays[] = rg.map((_, k) => { const L = Math.round(edgeLength(rg, k) * 100) / 100, spec = SPEC[sp.high]; return { L, spec, n: bayCount(L, spec), door: NO_DOOR, doorKind: "side" as DoorName, balcony: false }; });
      if (core) { // (a door out on the terrace, before the landing)
        const w = walls[front]!, L2 = w.L, a0 = toFrame(frame, rg[front]![0], rg[front]![1]), mx = (core.x0 + core.x1) / 2 - a0[0];
        if (w.n === 0 && L2 > 1.8) { w.n = 1; }
        if (w.n) {
          // (clear of the walls either side of the landing, that meet the front there; no such bay: no door)
          let bi = -1;
          const x = (i: number): number => bayAt(L2, w.n, w.spec, i).c, clear = (i: number): boolean => [core!.x0, core!.x1].every(v => Math.abs(x(i) - (v - a0[0])) > 0.66);
          for (let i = 0; i < Math.min(w.n, NO_DOOR); i++) if (clear(i) && (bi < 0 || Math.abs(x(i) - mx) < Math.abs(x(bi) - mx))) bi = i;
          if (bi >= 0) { w.door = bi; w.doorAt = lv; }
        }
      }
      ann = { ring: rg, walls, top: top + st.sh };
      break;
    }
  }
  if (core && house) {
    // the stairs' head, up on the (upper) roof
    const s = core.stair;
    tower = [[s.x0, s.z1], [s.x1, s.z1], [s.x1, s.z0], [s.x0, s.z0]].map(([X, Z]) => fromFrame(frame, X!, Z!));
  }
  const clear = ring.map((a, k) => { const q = ring[(k + 1) % ring.length]!, n = edgeNormal(ring, k); return !env.taken || [0.08, 0.5, 0.92].every(t => !env.taken!(a[0] + (q[0] - a[0]) * t + n[0] * 0.75, a[1] + (q[1] - a[1]) * t + n[1] * 0.75, ring)); });
  if (env.mobile) high.forEach((w, k) => { if (k !== front) w.balcony = false; });
  return {
    b, kind: b.kind, ring, lot, gate, host, guest: -1, built: null, foot: g.lo - env.sink, f0, top, para: cast.style.para ?? st.para, levels, gh: st.gh, sh: st.sh, fwd, front, frame, ringF, clear, low, high, ann, core, tower, shops, shopDepth, look, seed, nth: cast.nth, enter,
  };
}

function near(x: number, z: number, r: P2[]): number {
  let best = Infinity;
  for (let k = 0, n = r.length; k < n; k++) {
    const a = r[k]!, b = r[(k + 1) % n]!, dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
    best = Math.min(best, hyp(a[0] + dx * t - x, a[1] + dz * t - z));
  }
  return best;
}

/** a door in an outside wall, in the tile's coordinates: its middle at the sill, which way is out, its width and height, what it opens on */
export interface OuterDoor { x: number; y: number; z: number; nx: number; nz: number; w: number; h: number; kind: DoorName; shop: number; edge: number; bay: number }

/** a building's doors on the ground floor */
export function outerDoors(p: Plan): OuterDoor[] {
  const out: OuterDoor[] = [];
  if (!p.enter) return out;
  for (let k = 0; k < p.ring.length; k++) {
    const w = p.low[k]!, a = p.ring[k]!, b = p.ring[(k + 1) % p.ring.length]!, L = edgeLength(p.ring, k) || 1, n = edgeNormal(p.ring, k);
    for (const o of openingsOf(w, 0, p.gh)) {
      if (!o.door || (o.door === "shutter" && !(k === p.front && o.bay === w.door))) continue;
      const u = (o.u0 + o.u1) / 2, dw = o.glass ? 1.7 : o.u1 - o.u0;
      const shop = p.shops.findIndex(s => s.edge === k && s.bay === o.bay);
      if (o.glass && shop < 0 && !(k === p.front && o.bay === w.door)) continue;
      out.push({ x: a[0] + (b[0] - a[0]) / L * u, y: p.f0, z: a[1] + (b[1] - a[1]) / L * u, nx: n[0], nz: n[1], w: dw, h: o.glass ? 2.4 : o.y1, kind: o.door, shop, edge: k, bay: o.bay });
    }
  }
  return out;
}

/** a balcony: on which edge, its floor's storey, from where to where along the wall, its floor's level, how far out */
export interface Balcony { edge: number; bay: number; storey: number; u0: number; u1: number; y: number; depth: number }

/** the storeys the whole outline goes up to (the set-back one on top isn't) */
export const fullLevels = (p: Pick<Plan, "ann" | "levels">): number => (p.ann ? p.levels - 1 : p.levels);

export function balconies(p: Plan): Balcony[] {
  const out: Balcony[] = [], depth = p.kind === "villa" ? 1.45 : 1.2;
  for (let k = 0; k < p.ring.length; k++) {
    const w = p.high[k]!;
    if (!w.balcony) continue;
    for (let s = 1; s < fullLevels(p); s++) for (const o of openingsOf(w, s, p.sh)) {
      if (!o.balcony) continue;
      const b = bayAt(w.L, w.n, w.spec, o.bay), hw = p.kind === "villa" && p.look.balconyAs === 4 ? b.w / 2 + 0.9 : Math.min(b.w / 2 - 0.12, (o.u1 - o.u0) / 2 + 1.1);
      out.push({ edge: k, bay: o.bay, storey: s, u0: Math.max(0.05, b.c - hw), u1: Math.min(w.L - 0.05, b.c + hw), y: floorY(p, s) - 0.02, depth });
    }
  }
  return out;
}

/** a gate's post: how thick it is, and how far outside its opening its middle stands, m (its leaf shuts a little into it) */
export const POST = 0.55, POST_OUT = 0.24;
/** the people's gate, clear between its posts, m: as wide as the house's own front door */
export const PEOPLE_GATE = 1.5;
/** wall between the two gates' openings (a post each, and a little wall), and from a gate's to the lot's corner, m */
const GATES_APART = 1.3, GATE_END = 0.6;

/** a lot's gates: the openings along its gate edge (0 … 1), clear between their posts: the vehicles' and the people's (null: none, or no room) */
export interface Gates { edge: number; car: [number, number] | null; door: [number, number] | null }
export function gatesOf(p: Plan): Gates | null {
  const lot = p.lot;
  if (!lot || p.gate < 0 || p.kind === "coop") return null;
  const a = lot[p.gate]!, b = lot[(p.gate + 1) % lot.length]!, L = hyp(b[0] - a[0], b[1] - a[1]);
  if (L < 4) return null;
  // (the people's gate before the house's door, where there's room; the vehicles' on the longer side of it)
  const dw = PEOPLE_GATE, ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
  const d = outerDoors(p)[0], at = d ? (d.x - a[0]) * ux + (d.z - a[1]) * uz : L / 2;
  // (a house right on the street has its own door for a gate)
  const yard = d ? yardAt(p, d) : 20;
  if (yard < 0.6) return null;
  let c = Math.max(0.7 + dw / 2, Math.min(L - 0.7 - dw / 2, at));
  // (a room built in the yard right behind that stretch of the wall: the gates go to either side of it)
  const f0 = p.built ? p.built[0] * L - 0.4 : L, f1 = p.built ? p.built[1] * L + 0.4 : L;
  if (p.built && c + dw / 2 > f0 && c - dw / 2 < f1) {
    const l = f0 - dw / 2, r = f1 + dw / 2, okL = l > 0.7 + dw / 2, okR = r < L - 0.7 - dw / 2;
    if (okL || okR) c = okL && (!okR || c - l < r - c) ? l : r;
  }
  const spare = GATES_APART + GATE_END, left = c - dw / 2 - spare, right = L - c - dw / 2 - spare;
  const gw = Math.min(4.2, Math.max(left, right));
  let car: [number, number] | null = null;
  if (gw >= 2.4 && yard > 3.2) { const s = left > right ? Math.max(GATE_END, left * 0.5 - gw / 2) : c + dw / 2 + GATES_APART + Math.max(0, right * 0.5 - gw / 2); car = [s / L, (s + gw) / L]; }
  if (car && p.built && car[1] * L > f0 && car[0] * L < f1) {
    const d0 = c - dw / 2 - GATES_APART, d1 = c + dw / 2 + GATES_APART;
    let best: [number, number] | null = null;
    // (the free stretches: off the ends of the wall, the people's gate and the room)
    for (const [u, v] of [[GATE_END, Math.min(d0, f0)], [Math.max(GATE_END, f1), d0], [d1, Math.min(f0, L - GATE_END)], [Math.max(d1, f1), L - GATE_END]] as const) if (v - u >= 2.4 && (!best || v - u > best[1] - best[0])) best = [u, v];
    if (best) { const w = Math.min(gw, best[1] - best[0]), m = (best[0] + best[1]) / 2; car = [(m - w / 2) / L, (m + w / 2) / L]; } else car = null;
  }
  if (car && p.guest >= 0) {
    // (room left in the wall for the diwaniya's own way in, and the gate's post beside it)
    const g0 = p.guest - (1.5 + POST_OUT) / L, g1 = p.guest + (1.5 + POST_OUT) / L;
    if (car[1] > g0 && car[0] < g1) { car = p.guest > (car[0] + car[1]) / 2 ? [car[0], g0] : [g1, car[1]]; if ((car[1] - car[0]) * L < 2.3) car = null; }
  }
  return { edge: p.gate, car, door: [(c - dw / 2) / L, (c + dw / 2) / L] };
}

/** how much room there is in front of a door before the lot's wall, m (no lot: plenty) */
export function yardAt(p: Plan, d: { x: number; z: number; nx: number; nz: number }): number {
  const lot = p.lot ?? p.host;
  if (!lot) return 20;
  let best = 20;
  for (let k = 0, n = lot.length; k < n; k++) {
    const a = lot[k]!, b = lot[(k + 1) % n]!, ex = b[0] - a[0], ez = b[1] - a[1], den = d.nx * ez - d.nz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((a[0] - d.x) * ez - (a[1] - d.z) * ex) / den, s = ((a[0] - d.x) * d.nz - (a[1] - d.z) * d.nx) / den;
    // (a door on the line itself, or just over it, has no yard)
    if (t > -1.5 && s >= 0 && s <= 1) best = Math.min(best, Math.max(0, t));
  }
  return best;
}
