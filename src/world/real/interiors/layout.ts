/**
 * The insides of real-size Kuwait's buildings: the rooms of a storey, laid out by rules from the
 * building's plan (../blocks/plan.ts: its outline, its front door, its stairs) and its seed, the same
 * every time. A storey's outline is cut into rooms by straight walls (poly.ts), so the rooms always fill
 * it and never overlap; the cuts keep off the windows where they can; doors are put where rooms that
 * belong together share a wall, and then wherever a room would be left out: every room can be reached from
 * the front door or the stairs. What's behind a wall nobody can get to is `void`: solid, its windows only
 * drawn (a big block's far flats, the shops round the corner).
 *
 * Coordinates: the building's frame (X along the front, Z out to the street), heights from the ground floor.
 */
import { inside, rng, type P2 } from "../blocks/mesh";
import { depthAt, floorY, fullLevels, LANDING, OUTER_T, QIBLA, storeyH, TREAD, stairSteps, WALL_T, toFrame, type Box2, type Plan, type Shop } from "../blocks/plan";
import { bayAt, NO_DOOR, openingsOf, SPEC, SPECS, type DoorName, type Opening, type WallBays } from "../blocks/specs";
import { areaOf, boundsOf, edgeDistance, middleOf, splitPoly, tidy, type Axis, type Side } from "./poly";

export type RoomKind =
  | "hall" | "corridor" | "stairs" | "lift" | "majlis" | "living" | "family" | "dining" | "kitchen" | "bath" | "bedroom" | "master" | "dressing" | "store" | "laundry" | "maid" | "study"
  | "lobby" | "landing" | "entry" | "passage" | "open" | "meeting" | "reception" | "pantry" | "clinic"
  | "shop" | "stock" | "prayer" | "vestibule" | "ablution" | "classroom" | "teachers" | "schoolhall" | "warehouse" | "garage" | "head" | "void";

export interface Room {
  id: number;
  kind: RoomKind;
  poly: P2[];
  /** which home, shop or office it's part of (0: the building's common parts) */
  unit: number;
  shop?: Shop;
  seed: number;
}

/** how a doorway's closed: an arch; a timber door standing open; one that opens (a home's front door); a lift's; an outside door */
export type Leaf = "arch" | "ajar" | "door" | "lift" | "outer";
export interface Doorway {
  a: number;
  /** the other room (−1: outside) */
  b: number;
  /** its middle at the floor, and the unit vector along the wall (room `a` is on the left of it seen from above) */
  x: number; z: number; ux: number; uz: number;
  w: number; h: number;
  leaf: Leaf;
  /** an outside door's: what it is, its wall's edge and its opening */
  kind?: DoorName;
  edge?: number;
  open?: Opening;
}

/** a window of a real room: its wall's edge (of the storey's outline), its opening, its room */
export interface Window { edge: number; open: Opening; room: number }

/** two rooms' common stretch of wall, along room a's edge from p to q */
export interface Shared { a: number; b: number; p: P2; q: P2; len: number; open: boolean }
/** a room's stretch of an outside wall: the outline's edge, from u0 to u1 along it */
export interface OuterSide { room: number; edge: number; u0: number; u1: number }

export interface Flight { box: Box2; steps: number; rise: number; closet: boolean }

export interface Storey {
  s: number;
  /** its floor over the ground floor's, its height floor to floor, its ceiling over its floor */
  y: number;
  h: number;
  ceil: number;
  ring: P2[];
  walls: WallBays[];
  /** which storey its lowest windows count from (specs.ts openingsOf) */
  zone: number;
  rooms: Room[];
  doors: Doorway[];
  windows: Window[];
  shared: Shared[];
  outer: OuterSide[];
  /** each room's sides, for its faces and its floor */
  sides: (Side & { kind: "wall" | "outer" | "open"; other: number })[][];
  /** the stairs: up from here, and whether there are stairs up from the storey below (a hole in this floor) */
  up: Flight | null;
  down: boolean;
  /** the storey's outside door openings, its windows' openings that are real holes, by edge */
  lift: Box2 | null;
}

const KEEP = 0.14;
/** how many shops either side of the one you've come up to are opened with it */
export const PARADE = 4;

class Floor {
  readonly rooms: Room[] = [];
  readonly opens = new Set<string>();
  readonly doors: Doorway[] = [];
  /** points that are kept to when a cut leaves several pieces (before the stairs, inside the door): the piece one's in, else the biggest */
  anchors: P2[] = [];
  /** flats that turned out badly: nobody's let in */
  shut: ReadonlySet<number> = new Set();
  /** the usual way of laying out a flat: where another left one without a room it needs */
  plain = false;
  /** rooms too narrow to be on the way to another (a strip left beside the stairs) */
  readonly dead = new Set<number>();
  constructor(readonly p: Plan, readonly s: number, readonly ring: P2[], readonly walls: WallBays[], readonly zone: number, readonly focus = -1) {}

  room(kind: RoomKind, poly: P2[], unit = 0): Room {
    const r: Room = { id: this.rooms.length, kind, poly: tidy(poly), unit, seed: (Math.imul(this.p.b.seed ^ (this.s * 7919 + this.rooms.length * 104729 + 17), 2654435761) >>> 0) };
    this.rooms.push(r);
    return r;
  }

  /** the best place near `at` for a wall across: off the windows it would run into */
  snap(r: Room, axis: Axis, at: number, give: number): number {
    const q = axis === "x" ? 0 : 1, n = this.ring.length, holes: { k: number; o: Opening[] }[] = [];
    const b = boundsOf(r.poly), lo = axis === "x" ? b.x0 : b.z0, hi = axis === "x" ? b.x1 : b.z1;
    const cost = (v: number): number => {
      let c = 0;
      for (let k = 0; k < n; k++) {
        const a = this.ring[k]!, e = this.ring[(k + 1) % n]!;
        if (a[q]! > v === e[q]! > v) continue;
        const t = (v - a[q]!) / (e[q]! - a[q]!), x = a[0] + (e[0] - a[0]) * t, z = a[1] + (e[1] - a[1]) * t;
        if (edgeDistance(x, z, r.poly) > 0.05) continue;
        const u = t * this.walls[k]!.L, w = this.walls[k]!;
        let h = holes.find(m => m.k === k);
        if (!h) holes.push(h = { k, o: this.openings(k) });
        for (const o of h.o) { const over = Math.min(u - o.u0, o.u1 - u) + 0.24; if (over > 0) c += (o.door ? 4 : 1) + over; }
        void w;
      }
      return c;
    };
    let best = at, bc = cost(at);
    for (let d = 0.1; d <= give && bc > 0; d += 0.1) for (const v of [at - d, at + d]) {
      if (v < lo + 1.2 || v > hi - 1.2) continue;
      const c = cost(v) + d * 0.05;
      if (c < bc - 1e-6) { bc = c; best = v; }
    }
    return best;
  }

  /** the openings of an outside wall at this storey */
  openings(k: number): Opening[] { return openingsOf(this.walls[k]!, this.s, storeyH(this.p, this.s)); }

  /** cut a room in two by a wall across it: the low side keeps the room, the high side is a new one (null: nothing there); `give`: how far the wall may move to miss a window */
  cut(r: Room | null, axis: Axis, at: number, give = 0): [Room | null, Room | null] {
    if (!r) return [null, null];
    if (give) at = this.snap(r, axis, at, give);
    const { lo, hi } = splitPoly(r.poly, axis, at), A = this.anchors, big = (l: P2[][]) => l.find(q => A.some(a => inside(a[0], a[1], q))) ?? l.reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a));
    if (!lo.length) return [null, r];
    if (!hi.length) return [r, null];
    const a = big(lo), b = big(hi);
    r.poly = tidy(a);
    const h = this.room(r.kind, b, r.unit);
    for (const e of [...lo.filter(q => q !== a), ...hi.filter(q => q !== b)]) this.room("void", e);
    return [r, h];
  }

  /** no wall between two rooms */
  join(a: Room | null, b: Room | null): void { if (a && b) this.opens.add(a.id < b.id ? `${a.id}_${b.id}` : `${b.id}_${a.id}`); }

  /** the rooms' common walls */
  shared(): Shared[] {
    const out: Shared[] = [], R = this.rooms;
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
      const A = R[i]!.poly, B = R[j]!.poly;
      for (let k = 0; k < A.length; k++) {
        const a = A[k]!, b = A[(k + 1) % A.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 0.02) continue;
        const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
        for (let m = 0; m < B.length; m++) {
          const c = B[m]!, d = B[(m + 1) % B.length]!, M = Math.hypot(d[0] - c[0], d[1] - c[1]);
          if (M < 0.02 || ((d[0] - c[0]) * ux + (d[1] - c[1]) * uz) / M > -0.9995) continue;
          if (Math.abs((c[0] - a[0]) * uz - (c[1] - a[1]) * ux) > 0.006 || Math.abs((d[0] - a[0]) * uz - (d[1] - a[1]) * ux) > 0.006) continue;
          const t0 = Math.max(0, (d[0] - a[0]) * ux + (d[1] - a[1]) * uz), t1 = Math.min(L, (c[0] - a[0]) * ux + (c[1] - a[1]) * uz);
          if (t1 - t0 < 0.03) continue;
          out.push({ a: i, b: j, p: [a[0] + ux * t0, a[1] + uz * t0], q: [a[0] + ux * t1, a[1] + uz * t1], len: t1 - t0, open: this.opens.has(`${i}_${j}`) });
        }
      }
    }
    return out;
  }

  /** the rooms' stretches of outside wall */
  outer(): OuterSide[] {
    const out: OuterSide[] = [], n = this.ring.length;
    for (const r of this.rooms) for (let k = 0; k < r.poly.length; k++) {
      const a = r.poly[k]!, b = r.poly[(k + 1) % r.poly.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.02) continue;
      for (let e = 0; e < n; e++) {
        const c = this.ring[e]!, d = this.ring[(e + 1) % n]!, M = Math.hypot(d[0] - c[0], d[1] - c[1]);
        if (M < 0.02) continue;
        const ux = (d[0] - c[0]) / M, uz = (d[1] - c[1]) / M;
        if (((b[0] - a[0]) * ux + (b[1] - a[1]) * uz) / L < 0.999) continue;
        if (Math.abs((a[0] - c[0]) * uz - (a[1] - c[1]) * ux) > 0.012 || Math.abs((b[0] - c[0]) * uz - (b[1] - c[1]) * ux) > 0.012) continue;
        const u0 = Math.max(0, (a[0] - c[0]) * ux + (a[1] - c[1]) * uz), u1 = Math.min(M, (b[0] - c[0]) * ux + (b[1] - c[1]) * uz);
        if (u1 - u0 > 0.02) out.push({ room: r.id, edge: e, u0, u1 });
      }
    }
    return out;
  }

  /** a doorway between two rooms, somewhere along their common wall (false: there's no room for one) */
  door(sh: Shared[], a: Room | null, b: Room | null, w = 0.95, leaf: Leaf = "ajar", at: "mid" | "near" | "far" = "near", h = 2.15): boolean {
    if (!a || !b) return false;
    let best: Shared | null = null;
    for (const s of sh) if ((s.a === a.id && s.b === b.id || s.a === b.id && s.b === a.id) && !s.open && (!best || s.len > best.len)) best = s;
    if (!best) return false;
    const L = best.len, pad = KEEP + WALL_T / 2;
    if (leaf === "arch") w = Math.min(w, L - 2 * pad - 0.1);
    if (w < 0.85 || L < w + 2 * pad) return false;
    const ux = (best.q[0] - best.p[0]) / L, uz = (best.q[1] - best.p[1]) / L, lo = pad + w / 2, hi = L - pad - w / 2;
    // (room to stand on both sides of it: no slanting outside wall, no corner of the room, across the way in)
    const clear = (c: number): boolean => {
      for (const sd of [-1, 1]) {
        const poly = this.rooms[sd < 0 ? best!.a : best!.b]!.poly;
        for (const e of [-1, 0, 1]) for (const d of [0.1, 0.5]) {
          const x = best!.p[0] + ux * (c + e * w / 2) - uz * d * sd, z = best!.p[1] + uz * (c + e * w / 2) + ux * d * sd;
          if (!inside(x, z, poly) || edgeDistance(x, z, this.ring) < OUTER_T + 0.02) return false;
        }
        // (and where you'd stand in front of it isn't a slot between this wall and an outside one's inner face: a person's 0.3 m to each side)
        for (const e of [-0.25, 0, 0.25]) {
          const x = best!.p[0] + ux * (c + e) - uz * 0.45 * sd, z = best!.p[1] + uz * (c + e) + ux * 0.45 * sd;
          if (!inside(x, z, poly) || edgeDistance(x, z, this.ring) < OUTER_T + 0.3) return false;
        }
      }
      return true;
    };
    const first = at === "mid" ? L / 2 : at === "near" ? Math.min(L / 2, lo + 0.12) : Math.max(L / 2, hi - 0.12);
    let c = -1;
    for (let d = 0; d < L && c < 0; d += 0.15) for (const v of d ? [first + d, first - d] : [first]) if (c < 0 && v >= lo - 1e-6 && v <= hi + 1e-6 && clear(v)) c = v;
    if (c < 0) return false;
    this.doors.push({ a: best.a, b: best.b, x: best.p[0] + ux * c, z: best.p[1] + uz * c, ux, uz, w, h, leaf });
    return true;
  }
}

/** rooms nobody walks through on the way to another */
const LEAF = new Set<RoomKind>(["bath", "store", "stock", "maid", "laundry", "dressing", "ablution", "clinic", "classroom", "teachers", "pantry", "head"]);
const NO_WAY = new Set<RoomKind>(["void", "stairs", "lift"]);
/** an open side shorter than this is no way through: the walls beside it take 7 cm at each end, and a person's 60 cm wide, m */
export const THROUGH = 0.85;
/** how gladly a room's reached from another */
const WAY: Partial<Record<RoomKind, number>> = { hall: 10, corridor: 10, landing: 10, passage: 9, lobby: 9, entry: 9, schoolhall: 9, vestibule: 8, open: 6, reception: 7, living: 5, dining: 4, majlis: 3, family: 5, shop: 7, warehouse: 7, garage: 7, prayer: 5, kitchen: 2, study: 1, bedroom: -3, master: -2 };

/** reach every room: from where you come in, a door at a time to a room not yet reached, by the gladdest way */
function reach(f: Floor, sh: Shared[], start: Room): void {
  const got = new Set<number>([start.id]), R = f.rooms;
  // (an open side's as wide as what's left between the walls at its ends: one too narrow to walk through is a wall after all)
  for (const s of sh) if (s.open && s.len - [s.p, s.q].reduce((a, e) => a + (edgeDistance(e[0], e[1], f.ring) < 0.02 ? OUTER_T : WALL_T / 2), 0) < THROUGH - 0.17) s.open = false;
  // (and somewhere along it there's room to stand on both sides: where the outline's notched an outside wall runs just behind it)
  for (const s of sh) if (s.open && s.len > THROUGH && !NO_WAY.has(R[s.a]!.kind) && !NO_WAY.has(R[s.b]!.kind)) {
    const ux = (s.q[0] - s.p[0]) / s.len, uz = (s.q[1] - s.p[1]) / s.len, end = WALL_T / 2 + 0.28;
    let fits = false;
    for (let t = end; t <= s.len - end + 1e-6 && !fits; t += Math.max(0.02, Math.min(0.1, (s.len - 2 * end) / 4))) {
      const x = s.p[0] + ux * t, z = s.p[1] + uz * t;
      fits = [-0.4, 0, 0.4].every(d => { const X = x - uz * d, Z = z + ux * d; return (inside(X, Z, R[s.a]!.poly) || inside(X, Z, R[s.b]!.poly) || !d) && inside(X, Z, f.ring) && edgeDistance(X, Z, f.ring) > OUTER_T + 0.27; });
    }
    if (!fits) s.open = false;
  }
  const spread = () => {
    for (let more = true; more;) {
      more = false;
      // (an open side is a way through if you'd fit)
      for (const s of sh) if (s.open && s.len > THROUGH && got.has(s.a) !== got.has(s.b) && !NO_WAY.has(R[s.a]!.kind) && !NO_WAY.has(R[s.b]!.kind)) { got.add(s.a); got.add(s.b); more = true; }
      for (const d of f.doors) if (d.b >= 0 && got.has(d.a) !== got.has(d.b)) { got.add(d.a); got.add(d.b); more = true; }
    }
  };
  spread();
  const no = new Set<string>();
  for (let guard = 0; guard < 80; guard++) {
    let best: Shared | null = null, bs = -Infinity;
    for (const s of sh) {
      if (s.open || got.has(s.a) === got.has(s.b) || no.has(`${s.a}_${s.b}`)) continue;
      const from = R[got.has(s.a) ? s.a : s.b]!, to = R[got.has(s.a) ? s.b : s.a]!;
      if (NO_WAY.has(from.kind) || NO_WAY.has(to.kind) || f.dead.has(from.id)) continue;
      // (a home's rooms only from inside it)
      if (from.unit !== to.unit) continue;
      if (s.len < 1.33) continue;
      let v = (WAY[from.kind] ?? 0) + Math.min(s.len, 4) * 0.4 - (LEAF.has(from.kind) ? 12 : 0);
      // (a bathroom off a master bedroom)
      if (to.kind === "bath" && from.kind === "master") v += 8;
      if (to.kind === "dressing" && from.kind === "master") v += 9;
      if (to.kind === "stock" && from.kind === "shop") v += 6;
      if (v > bs) { bs = v; best = s; }
    }
    if (!best) break;
    const from = R[got.has(best.a) ? best.a : best.b]!, to = R[got.has(best.a) ? best.b : best.a]!;
    const wide = (to.kind === "living" || to.kind === "dining" || to.kind === "majlis" || to.kind === "family") && from.kind !== "bedroom";
    const small = to.kind === "bath" || to.kind === "store" || to.kind === "dressing";
    if (!f.door(sh, from, to, wide ? 1.5 : small ? 0.88 : 0.95, wide ? "arch" : "ajar", "near", wide ? 2.3 : 2.15) && !f.door(sh, from, to, 0.88)) no.add(`${best.a}_${best.b}`);
    // (a house's store that turns out to be the only way on is a passage)
    else if ((from.kind === "store" || from.kind === "laundry") && !LEAF.has(to.kind) && (f.p.kind === "villa" || f.p.kind === "farm")) from.kind = "corridor";
    spread();
  }
  // (what still can't be reached is walled up)
  for (const r of R) if (!got.has(r.id) && r.kind !== "stairs" && r.kind !== "lift") { r.kind = "void"; }
  for (const s of sh) if (s.open && (R[s.a]!.kind === "void" || R[s.b]!.kind === "void")) s.open = false;
  f.doors.splice(0, f.doors.length, ...f.doors.filter(d => R[d.a]!.kind !== "void" && (d.b < 0 || R[d.b]!.kind !== "void")));
}

const zspan = (r: Room): number => { const b = boundsOf(r.poly); return b.z1 - b.z0; };
const xspan = (r: Room): number => { const b = boundsOf(r.poly); return b.x1 - b.x0; };

/** what a column of a house is made of from its front to its back: rooms at their best depths, some rows split into an inner and an outer room */
type Row = { d: number; min: number; kinds: [RoomKind] | [RoomKind, RoomKind]; open?: boolean };
/** a room d m deep if there's room for it, min at the least (`open`: no wall between it and the one before); two of them side by side */
const one = (kind: RoomKind, d: number, min: number, open = false): Row => ({ d, min, kinds: [kind], open }), two = (a: RoomKind, b: RoomKind, d = 2.4, min = 2): Row => ({ d, min, kinds: [a, b] });
/** the widest a house's room is let be, m: past it there's another room */
const WIDE = 9.4;

/** how houses are laid out: the ground floor's two sides from the front to the back, and what's behind the stairs */
const GROUND: readonly { a: Row[]; b: Row[]; back: RoomKind; more: RoomKind[] }[] = [
  { a: [one("majlis", 6.5, 3.8), two("bath", "store", 2.3), one("dining", 4.6, 3.2), one("maid", 3.6, 2.6)], b: [one("living", 6.2, 3.6), one("kitchen", 4.4, 3), two("laundry", "store"), one("study", 4, 3)], back: "kitchen", more: ["bedroom", "store"] },
  // the family at the back, by the garden; the dining room to the street
  { a: [one("majlis", 6, 3.8), two("bath", "store", 2.3), one("study", 3.8, 2.8), one("maid", 3.4, 2.6)], b: [one("dining", 4.4, 3.2), one("kitchen", 4, 2.8), one("living", 6.4, 3.6), two("laundry", "store")], back: "laundry", more: ["bedroom", "family"] },
  // the living room and the dining room one, the length of a side
  { a: [one("majlis", 5.6, 3.6), two("bath", "laundry", 2.3), one("kitchen", 4.6, 3), two("maid", "store", 3, 2.4)], b: [one("living", 6, 3.6), one("dining", 4.2, 3, true), one("study", 3.8, 2.8), one("bedroom", 4, 3)], back: "store", more: ["family", "store"] },
  // a great majlis with its own washroom, the family's rooms on the other side
  { a: [one("majlis", 8, 4.4), two("bath", "store", 2.4), one("kitchen", 4, 2.8), one("maid", 3.2, 2.6)], b: [one("family", 4.6, 3.4), one("dining", 4, 3), one("living", 5.6, 3.4), two("laundry", "store")], back: "study", more: ["study", "bedroom"] },
  // the grandparents' room downstairs, a study by the door
  { a: [one("study", 3.6, 2.8), one("living", 6.2, 3.6), two("bath", "store", 2.3), one("bedroom", 4.4, 3.2)], b: [one("majlis", 6, 3.8), one("dining", 4, 3), one("kitchen", 4.2, 2.8), two("laundry", "maid", 2.8, 2.2)], back: "bath", more: ["store", "study"] },
  { a: [one("living", 5.4, 3.4), one("kitchen", 4, 2.8, true), two("bath", "store", 2.3), one("family", 4.6, 3.2)], b: [one("majlis", 6.6, 3.8), two("bath", "store", 2.3), one("dining", 4.4, 3), one("maid", 3.4, 2.6)], back: "laundry", more: ["study", "bedroom"] },
];
/** the floors over it: whose room's at the front, whether the family sits up here, where the bathrooms are */
const UPPER: readonly { a: Row[]; b: Row[]; back: RoomKind; more: RoomKind[] }[] = [
  { a: [one("master", 5.4, 3.6), two("bath", "dressing"), one("bedroom", 4.4, 3.2), two("bath", "store", 2.3), one("bedroom", 4, 3.2)], b: [one("bedroom", 4.6, 3.4), two("bath", "store", 2.3), one("bedroom", 4.4, 3.2), one("study", 4, 3)], back: "bedroom", more: ["bedroom", "store"] },
  { a: [one("family", 5, 3.4), two("bath", "store", 2.3), one("master", 5.2, 3.4), two("bath", "dressing"), one("bedroom", 4, 3.2)], b: [one("bedroom", 4.4, 3.2), one("bedroom", 4.2, 3.2), two("bath", "store", 2.3), one("study", 3.8, 2.8)], back: "laundry", more: ["bedroom", "study"] },
  { a: [one("bedroom", 4.2, 3.2), two("bath", "store", 2.3), one("study", 3.8, 2.8), one("bedroom", 4.4, 3.2)], b: [one("bedroom", 4.4, 3.2), two("bath", "store", 2.3), one("master", 5.4, 3.6), two("bath", "dressing")], back: "study", more: ["bedroom", "family"] },
  { a: [one("study", 3.6, 2.8), one("master", 5.4, 3.6), two("bath", "dressing", 2.6), one("bedroom", 4.2, 3.2)], b: [one("family", 5.4, 3.6), one("bedroom", 4.2, 3.2), two("bath", "laundry", 2.3), one("bedroom", 4, 3.2)], back: "bedroom", more: ["bedroom", "store"] },
];
const TOPS: readonly { a: Row[]; b: Row[]; back: RoomKind; more: RoomKind[] }[] = [
  { a: [one("family", 5, 3), two("bath", "store"), one("bedroom", 4, 3)], b: [one("bedroom", 5, 3), one("laundry", 3, 2.2)], back: "study", more: ["study", "store"] },
  { a: [one("bedroom", 4.4, 3), two("bath", "store"), one("study", 4, 3)], b: [one("study", 4, 3), one("family", 4.6, 3), one("laundry", 3, 2.2)], back: "bedroom", more: ["store", "study"] },
  { a: [one("laundry", 2.8, 2.2), one("maid", 3.2, 2.6), two("bath", "store")], b: [one("family", 5.4, 3), one("bedroom", 4, 3)], back: "store", more: ["store", "study"] },
];

/** a column cut into rows, front to back; a split row's first room is the one on the `inner` side (−1: its low X side, 1: its high) */
function rows(f: Floor, col: Room | null, list: Row[], inner: -1 | 1, more: readonly RoomKind[] = []): Room[] {
  if (!col) return [];
  const D = zspan(col), use: Row[] = [];
  let sum = 0;
  for (const r of list) { if (sum + r.min > D + 0.05) break; use.push(r); sum += r.min; }
  if (!use.length) use.push(list[0]!);
  // (a house much deeper than its rooms want to be has another room; past that they're longer: a great house has great rooms, not a dozen little ones)
  for (const k of more.slice(0, 1)) if (use.length === list.length && D - use.reduce((a, r) => a + r.d, 0) > 6.5) use.push(one(k, k === "store" ? 3 : 4.8, 2.6));
  // the room there is, shared out: up to each row's best, then the rest by size
  let extra = D - use.reduce((a, r) => a + r.min, 0);
  const d = use.map(r => r.min), want = use.reduce((a, r) => a + (r.d - r.min), 0);
  if (want > 0) { const k = Math.min(1, extra / want); use.forEach((r, i) => { d[i]! += (r.d - r.min) * k; }); extra -= want * k; }
  if (extra > 0) { const t = use.reduce((a, r) => a + (r.kinds.length > 1 ? 0 : r.d), 0) || 1; use.forEach((r, i) => { if (r.kinds.length === 1) d[i]! += extra * r.d / t; }); }
  const out: Room[] = [];
  let rest: Room | null = col, z = boundsOf(col.poly).z1, last: Room | null = null;
  use.forEach((r, i) => {
    if (!rest) return;
    let here: Room | null = rest;
    if (i < use.length - 1) { z -= d[i]!; const [back, front]: [Room | null, Room | null] = f.cut(rest, "z", z, 0.9); here = front; rest = back; if (here) z = boundsOf(here.poly).z0; }
    if (!here) return;
    here.kind = r.kinds[0];
    if (r.open) f.join(last, here);
    last = here;
    if (r.kinds.length === 1 && xspan(here) > WIDE) last = wing(f, here, inner);
    if (r.kinds.length > 1 && xspan(here) > 4.3) {
      const b = boundsOf(here.poly), w = xspan(here) * (xspan(here) > 7 ? 0.42 : 0.5), at = inner < 0 ? b.x0 + w : b.x1 - w;
      const [lo, hi] = f.cut(here, "x", at, 0.7), a = inner < 0 ? lo : hi, o = inner < 0 ? hi : lo;
      if (a) a.kind = r.kinds[0];
      if (o) { o.kind = r.kinds[1]!; out.push(o); }
      if (a) out.push(a);
    } else out.push(here);
  });
  return out;
}

/** a room too wide for one: its outer end's another that belongs with it (a bedroom's own bathroom and dressing room; somewhere to eat by a living room). The room that's left of it */
function wing(f: Floor, r: Room, inner: -1 | 1): Room {
  const kind = r.kind, b = boundsOf(r.poly), bed = kind === "bedroom" || kind === "master", W = b.x1 - b.x0;
  // (so wide that there's somewhere to sit between the corridor and the bedroom)
  if (bed && W > 12.4) {
    const [lo, hi] = f.cut(r, "x", inner < 0 ? b.x0 + W * 0.45 : b.x1 - W * 0.45, 0.8), a = inner < 0 ? lo : hi, o = inner < 0 ? hi : lo;
    if (a && o) { a.kind = r.id % 2 ? "family" : "study"; o.kind = kind; if (xspan(o) > WIDE) wing(f, o, inner); return a; }
  }
  const w = bed ? Math.min(3.4, W * 0.3) : Math.min(W * 0.42, Math.max(3.4, W - 8)), [lo, hi] = f.cut(r, "x", inner < 0 ? b.x1 - w : b.x0 + w, 0.8), a = inner < 0 ? lo : hi, o = inner < 0 ? hi : lo;
  if (!a || !o) return r;
  a.kind = kind;
  o.kind = bed ? "bath" : ({ living: "dining", family: "study", majlis: "dining", dining: "store", kitchen: "store", study: "store" } as Partial<Record<RoomKind, RoomKind>>)[kind] ?? "store";
  if (bed && zspan(o) > 4.4) { const q = boundsOf(o.poly), [bk, fr] = f.cut(o, "z", (q.z0 + q.z1) / 2, 0.6); if (bk) bk.kind = "dressing"; if (fr) fr.kind = "bath"; }
  else if (kind === "living") f.join(a, o);
  return a;
}

/** a bathroom, a store or a laundry as big as a hall isn't one: it's another room */
function roomy(f: Floor): void {
  let n = f.p.nth;
  for (const [k, most] of [["bath", 17], ["laundry", 17], ["store", 17], ["dressing", 17], ["maid", 24]] as const) for (const q of f.rooms) {
    if (q.kind !== k || areaOf(q.poly) < most || Math.min(xspan(q), zspan(q)) < 2.7 || (k === "bath" && f.rooms.filter(e => e.kind === "bath").length < 2)) continue;
    q.kind = (["bedroom", "study", "family"] as const)[n++ % 3]!;
  }
}
/** what a house's ground floor can't be without: a room it can spare is given up to it */
function needs(f: Floor): void {
  const has = (k: RoomKind): boolean => f.rooms.some(q => q.kind === k), size = (q: Room): number => Math.min(xspan(q), zspan(q));
  for (const [k, from, least] of [["living", ["family", "dining", "study", "bedroom"], 2.8], ["kitchen", ["dining", "study", "maid", "laundry", "store", "bedroom"], 1.9], ["bath", ["store", "laundry", "maid", "study"], 1.4]] as const) {
    if (has(k)) continue;
    for (const o of from) { const q = f.rooms.find(e => e.kind === o && size(e) > least); if (q) { q.kind = k; for (const j of [...f.opens]) if (k === "bath" && j.split("_").includes(String(q.id))) f.opens.delete(j); break; } }
  }
}

/** the middle column round the stairs: the hall in front, the stairs, the corridor beside them, what's behind */
function middle(f: Floor, all: Room): { L: Room | null; R: Room | null; hall: Room | null; stair: Room | null; aisle: Room | null; back: Room | null; lift: Room | null } {
  const c = f.p.core!, st = c.stair;
  const [L, rest] = f.cut(all, "x", c.x0), [C, R] = f.cut(rest, "x", c.x1);
  const [behind, front] = f.cut(C, "z", st.z1);
  let mid = behind, back: Room | null = null;
  const b = behind ? boundsOf(behind.poly) : null;
  if (b && st.z0 - b.z0 > 1.2) { [back, mid] = f.cut(behind, "z", st.z0); }
  let stair = mid, aisle: Room | null = null, lift: Room | null = null;
  if (c.side) { const [lo, hi] = f.cut(mid, "x", c.side < 0 ? st.x0 : st.x1); stair = c.side < 0 ? hi : lo; aisle = c.side < 0 ? lo : hi; }
  if (c.lift) { const [lo, hi] = f.cut(mid, "x", c.lift.x0); stair = lo; lift = hi; if (lift) { const [rest2, l2] = f.cut(lift, "z", c.lift.z0); lift = l2; if (rest2) rest2.kind = "void"; } }
  if (stair) stair.kind = "stairs";
  if (aisle) aisle.kind = "corridor";
  if (lift) lift.kind = "lift";
  for (const r of [L, R, back]) if (r && Math.min(xspan(r), zspan(r)) < 1.1) r.kind = "void";
  // (too narrow to walk down, on a storey that's drawn in: shut)
  if (aisle && xspan(aisle) < 0.68 + WALL_T / 2 + (edgeDistance(...middleOf(aisle.poly), f.ring) < xspan(aisle) / 2 + 0.05 ? OUTER_T : WALL_T / 2)) aisle.kind = "void";
  return { L, R, hall: front, stair, aisle, back, lift };
}
const real = (r: Room | null): Room | null => (r && r.kind !== "void" ? r : null);

/** a house (a villa, a farm's house) */
function house(f: Floor, all: Room, r: () => number): Room {
  const p = f.p, s = f.s, top = fullLevels(p);
  if (!p.core) {
    // no stairs: a corridor from the door to the back, rooms either side
    const door = p.low[p.front]!, x = door.door === NO_DOOR ? 0 : bayAt(door.L, door.n, door.spec, door.door).c - door.L / 2, W = xspan(all);
    if (areaOf(all.poly) < 80 || W < 7.5) return small(f, all, x, r);
    const [L, rest] = f.cut(all, "x", x - 1.15, 0.5), [C, R] = f.cut(rest, "x", x + 1.15, 0.5);
    const [bk, hall] = f.cut(C, "z", boundsOf(C!.poly).z0 + 2.6);
    if (bk) bk.kind = "bath";
    const flip = r() < 0.5;
    const a: Row[] = [{ d: 6, min: 3.6, kinds: ["majlis"] }, { d: 4, min: 3, kinds: ["dining"] }, { d: 4, min: 2.6, kinds: ["store"] }];
    const b: Row[] = [{ d: 5.5, min: 3.4, kinds: ["living"] }, { d: 4, min: 3, kinds: ["kitchen"] }, { d: 4.2, min: 3, kinds: ["bedroom"] }];
    rows(f, L, flip ? b : a, 1); rows(f, R, flip ? a : b, -1);
    if (hall) hall.kind = "hall";
    needs(f);
    return hall ?? all;
  }
  const m = middle(f, all), hall = m.hall!;
  hall.kind = s === 0 ? "hall" : "landing";
  f.join(hall, m.stair); f.join(hall, real(m.aisle));
  const flip = r() < 0.5, A = flip ? m.R : m.L, B = flip ? m.L : m.R, inA: -1 | 1 = flip ? -1 : 1, inB: -1 | 1 = flip ? 1 : -1;
  const n = p.nth + (p.b.seed >>> 5) % 3, L = s === 0 ? GROUND[n % GROUND.length]! : s < top ? UPPER[(n + s - 1) % UPPER.length]! : TOPS[n % TOPS.length]!;
  // (a side under two metres wide is no place for rooms: stores, that lead nowhere)
  for (const [col, list, inn] of [[real(A), L.a, inA], [real(B), L.b, inB]] as const) {
    if (col && xspan(col) < 2) for (const q of rows(f, col, [one("store", 3.6, 2.4), one("store", 3.6, 2.4), one("store", 3.6, 2.4), one("store", 3.6, 2.4)], inn)) f.dead.add(q.id);
    else rows(f, col, list, inn, L.more);
  }
  behindStairs(f, real(m.back), L.back, !!real(A) && !!real(B) && Math.min(xspan(A!), xspan(B!)) > 5.5);
  roomy(f);
  if (s === 0) needs(f);
  varied(f);
  // (one house in three has no wall between its hall and the room where the family sits or eats, if that's beside it: you come in on both)
  if (s === 0 && (p.nth + (p.b.seed >>> 6)) % 3 === 1) {
    const by = f.shared().filter(e => (e.a === hall.id || e.b === hall.id) && e.len > 2.4).map(e => ({ q: f.rooms[e.a === hall.id ? e.b : e.a]!, len: e.len })).filter(e => ["living", "dining", "family"].includes(e.q.kind)).sort((a, b) => b.len - a.len)[0];
    if (by) f.join(hall, by.q);
  }
  return hall;
}

/** how often a house has each kind of room on a storey, at the most: on the ground floor, upstairs */
const MOST: readonly Partial<Record<RoomKind, number>>[] = [
  { majlis: 2, living: 2, dining: 2, kitchen: 2, maid: 2, family: 1, study: 1, laundry: 1 },
  { family: 1, study: 1, laundry: 1, master: 1, living: 1, dining: 1, kitchen: 1, maid: 1, majlis: 1 },
];
/** a big house hasn't five studies: what there's too many of (the smaller ones) is a second sitting room downstairs, a bedroom for guests, a store */
function varied(f: Floor): void {
  const most = MOST[f.s ? 1 : 0]!, n = new Map<RoomKind, number>(), R = f.rooms.filter(q => q.kind !== "void" && q.unit === 0), size = (q: Room): number => Math.min(xspan(q), zspan(q));
  for (const q of R) n.set(q.kind, (n.get(q.kind) ?? 0) + 1);
  for (const k of Object.keys(most) as RoomKind[]) {
    const mine = R.filter(q => q.kind === k).sort((a, b) => areaOf(b.poly) - areaOf(a.poly) || a.id - b.id);
    for (const q of mine.slice(most[k]!)) {
      const A = areaOf(q.poly), free = (o: RoomKind): boolean => (n.get(o) ?? 0) < (most[o] ?? 9);
      const to: RoomKind = !f.s && A > 20 && size(q) > 3.4 && free("majlis") ? "majlis" : !f.s && A > 16 && size(q) > 3.2 && free("living") ? "living" : A > 8.5 && size(q) > 2.5 && (f.s > 0 || (n.get("bedroom") ?? 0) < 3) ? "bedroom" : "store";
      n.set(k, n.get(k)! - 1); n.set(to, (n.get(to) ?? 0) + 1); q.kind = to;
      // (what was open to the room beside it has its wall)
      for (const j of [...f.opens]) if (j.split("_").includes(String(q.id))) f.opens.delete(j);
    }
  }
}

/** what's behind a house's stairs: a bathroom; if it's deep, a bathroom, a passage on down one side to the back and rooms off it; behind a `wide` house's, a second hall first, that both its sides open off */
function behindStairs(f: Floor, q: Room | null, big: RoomKind, wide = false): void {
  if (!q) return;
  q.kind = "bath";
  const D = zspan(q), b = boundsOf(q.poly);
  if (D < 4.6) { if (xspan(q) > 3.6 && D > 1.6) { const [lo, hi] = f.cut(q, "x", (b.x0 + b.x1) / 2, 0.5); if (lo) lo.kind = "bath"; if (hi) hi.kind = "store"; } return; }
  let [bk, fr] = f.cut(q, "z", b.z1 - 2.3, 0.4);
  if (bk) bk.kind = big;
  let on = fr;
  if (fr) { fr.kind = "corridor"; if (xspan(fr) > 3.2) { const c = f.p.core!, fb = boundsOf(fr.poly), [lo, hi] = f.cut(fr, "x", c.side < 0 ? fb.x0 + 1.5 : fb.x1 - 1.5), side = c.side < 0 ? hi : lo; if (side) side.kind = "bath"; const way = c.side < 0 ? lo : hi, aisle = f.rooms.find(e => e.kind === "corridor" && e !== way); if (way && aisle) f.join(way, aisle); on = way; } }
  if (!bk || !on || zspan(bk) < 8 || xspan(bk) < 3.8) return;
  const kinds: RoomKind[] = [big, f.s ? "study" : "store", "bedroom", "family"];
  // (wide and deep: the first of it's a hall of its own, open to the way round the stairs, so the back of either side is a door away)
  if (wide && zspan(bk) > 11.5) {
    const [far, hall]: [Room | null, Room | null] = f.cut(bk, "z", boundsOf(bk.poly).z1 - 4.4, 0.4);
    if (far && hall) { hall.kind = "corridor"; f.join(on, hall); on = hall; bk = far; bk.kind = big; }
  }
  const low = f.p.core!.side < 0, k = boundsOf(bk.poly), deep = k.z1 - k.z0, n = Math.min(3, Math.round(deep / 5.6)), x0 = low ? k.x0 : k.x1 - 1.3;
  // (the passage only where it's its whole width all the way down: an outline that steps in there would pinch it shut)
  let clear = deep >= 8;
  for (let z = k.z0 + 0.9; clear && z < k.z1; z += 0.3) for (const x of [x0 + 0.05, x0 + 0.65, x0 + 1.25]) if (!inside(x, z, bk.poly) || edgeDistance(x, z, f.ring) < 0.04) clear = false;
  let rest: Room | null = bk;
  if (clear) {
    const [lo, hi] = f.cut(bk, "x", low ? k.x0 + 1.3 : k.x1 - 1.3), pass = low ? lo : hi;
    rest = low ? hi : lo;
    if (pass) { pass.kind = "corridor"; f.join(on, pass); }
  }
  // (with no passage they're one behind the other, a door between)
  for (let q = 0; q < n && rest; q++) { const [far, near]: [Room | null, Room | null] = q === n - 1 ? [null, rest] : f.cut(rest, "z", k.z1 - deep * (q + 1) / n); if (near) near.kind = kinds[q % 4]!; rest = far; }
}

/** a small house, a diwaniya: the majlis, a washroom and a tea kitchen behind */
function small(f: Floor, all: Room, x: number, r: () => number): Room {
  const b = boundsOf(all.poly), D = b.z1 - b.z0, W = b.x1 - b.x0;
  all.kind = "majlis";
  if (D < 5.4 && W < 6.5) return all;
  if (W > D * 1.25) {
    // (wide and shallow: the small rooms at the end furthest from the door)
    const right = x < (b.x0 + b.x1) / 2, at = right ? b.x1 - Math.min(2.6, W * 0.3) : b.x0 + Math.min(2.6, W * 0.3);
    const [lo, hi] = f.cut(all, "x", at, 0.6), side = right ? hi : lo, main = right ? lo : hi;
    if (side) { const [bk, fr] = f.cut(side, "z", b.z0 + D * 0.5, 0.5); if (bk) bk.kind = "bath"; if (fr) fr.kind = "kitchen"; }
    if (main) main.kind = "majlis";
    return main ?? all;
  }
  const [bk, main] = f.cut(all, "z", b.z0 + Math.min(2.5, D * 0.32), 0.4);
  if (bk) { const [lo, hi] = f.cut(bk, "x", (b.x0 + b.x1) / 2, 0.5), sw = r() < 0.5; if (lo) lo.kind = sw ? "bath" : "kitchen"; if (hi) hi.kind = sw ? "kitchen" : "bath"; }
  if (main) main.kind = "majlis";
  return main ?? all;
}

/** a flat in a column of the block, its front door off the corridor across at [c0, c1]: a hall with the kitchen beyond it, the living room at one end, the bedrooms and the bathroom at the other */
function flat(f: Floor, col: Room, extra: Room | null, c0: number, c1: number, inner: -1 | 1, unit: number, liveFront: boolean, way = 0): Room | null {
  const W = xspan(col), all = boundsOf(col.poly);
  if (W < 3.1 || zspan(col) < 5) { col.kind = "void"; if (extra) extra.kind = "void"; return null; }
  if (W > 11) { const [lo, hi] = f.cut(col, "x", inner < 0 ? all.x0 + 9.5 : all.x1 - 9.5, 1), far = inner < 0 ? hi : lo, near = inner < 0 ? lo : hi; if (far) far.kind = "void"; col = near ?? col; }
  // (nor a flat as deep as a whole block: what's beyond is other people's)
  const mid = (c0 + c1) / 2, deep = boundsOf(col.poly);
  if (deep.z1 - mid > 13) { const [n, x] = f.cut(col, "z", mid + 11.4, 1.2); if (x && n) x.kind = "void"; col = n ?? col; }
  if (mid - deep.z0 > 15) { const [x, n] = f.cut(col, "z", mid - 13.4, 1.2); if (x && n) x.kind = "void"; col = n ?? col; }
  if (extra && zspan(extra) > 8) { const e = boundsOf(extra.poly), up = e.z0 > mid, [lo, hi] = f.cut(extra, "z", up ? e.z0 + 6 : e.z1 - 6, 1.2), far = up ? hi : lo; if (far) far.kind = "void"; extra = (up ? lo : hi) ?? extra; }
  col.unit = unit;
  const b = boundsOf(col.poly);
  let z1 = Math.min(b.z1, mid + 1.6), z0 = Math.max(b.z0, mid - 1.6);
  if (b.z1 - z1 < 2.8) z1 = b.z1;
  if (z0 - b.z0 < 2.6) z0 = b.z0;
  let front: Room | null = null, back: Room | null = null, band: Room | null = col;
  if (z1 < b.z1) [band, front] = f.cut(band, "z", z1, 0.7);
  if (z0 > b.z0) [back, band] = f.cut(band, "z", z0, 0.7);
  if (!band) return null;
  // the hall and the kitchen
  let hall = band, off: Room | null = null;
  const bw = xspan(band), bb = boundsOf(band.poly);
  if (bw > 4.4) { const [lo, hi] = f.cut(band, "x", inner < 0 ? bb.x0 + 2.0 : bb.x1 - 2.0, 0.5), a = inner < 0 ? lo : hi, o = inner < 0 ? hi : lo; hall = a ?? band; if (o) { o.kind = "kitchen"; o.unit = unit; off = o; } }
  hall.kind = "entry"; hall.unit = unit;
  const live = liveFront ? front ?? back : back ?? front, sleep = live === front ? back : front;
  if (live) {
    live.unit = unit; live.kind = "living";
    const towards = live === front ? 1 : -1, lb = boundsOf(live.poly);
    if (zspan(live) > 8.6) { const [lo, hi] = f.cut(live, "z", towards > 0 ? lb.z0 + 5.4 : lb.z1 - 5.4, 0.8), a = towards > 0 ? lo : hi, o = towards > 0 ? hi : lo; if (a) a.kind = "living"; if (o) { o.kind = way % 3 === 1 ? "dining" : "bedroom"; o.unit = unit; if (way % 3 === 1) f.join(a, o); } }
    // (the kitchen at the end of the living room, open to it; what was to be the kitchen's a study, or somewhere to eat)
    else if (way % 3 === 2 && off && zspan(live) > 5.6) { const [lo, hi] = f.cut(live, "z", towards > 0 ? lb.z1 - 2.3 : lb.z0 + 2.3, 0.6), a = towards > 0 ? lo : hi, o = towards > 0 ? hi : lo; if (a && o) { a.kind = "living"; o.kind = "kitchen"; o.unit = a.unit = unit; f.join(a, o); off.kind = extra ? "study" : "dining"; } }
  }
  if (extra) {
    extra.kind = live ? "dining" : "living"; extra.unit = unit;
    // (one with the living room where they've a real way between them; else a door, or it's walled up: `reach`)
    const l = f.rooms.find(q => q.unit === unit && q.kind === "living" && q !== extra);
    if (l && f.shared().some(s => ((s.a === l.id && s.b === extra!.id) || (s.b === l.id && s.a === extra!.id)) && s.len > 1.3)) f.join(l, extra);
  }
  if (sleep) {
    sleep.unit = unit;
    const D = zspan(sleep), up = sleep === front, sb = boundsOf(sleep.poly), at = (d: number) => (up ? sb.z0 + d : sb.z1 - d);
    const near = (r: [Room | null, Room | null]): [Room | null, Room | null] => (up ? r : [r[1], r[0]]);
    if (D > 5) {
      // a passage along the inner side, the bathroom (and a bedroom) off it, the best bedroom at the end
      const deep = D > 8.2 ? D - 3.8 : 2.2;
      const [strip, last] = near(f.cut(sleep, "z", at(deep), 0.7));
      if (last) { last.kind = "master"; last.unit = unit; }
      if (strip) {
        const q = boundsOf(strip.poly), [lo, hi] = f.cut(strip, "x", inner < 0 ? q.x0 + 1.35 : q.x1 - 1.35), pass = inner < 0 ? lo : hi, o = inner < 0 ? hi : lo;
        if (pass) { pass.kind = "passage"; pass.unit = unit; f.join(pass, hall); }
        if (o) {
          o.unit = unit; o.kind = "bath";
          let wet: Room | null = o;
          if (zspan(o) > 5) { const ob = boundsOf(o.poly), far = way % 2 > 0, [q0, q1] = near(f.cut(o, "z", up !== far ? ob.z0 + 2.1 : ob.z1 - 2.1, 0.5)), [bt, bd] = far ? [q1, q0] : [q0, q1]; if (bt) bt.kind = "bath"; if (bd) { bd.kind = "bedroom"; bd.unit = unit; } wet = bt; }
          // (not one long bathroom: the bedroom's own beyond it, and a dressing room past that)
          for (const [w, kind] of [[2.9, "bath"], [2.7, "dressing"]] as const) {
            if (!wet || xspan(wet) < w + 1.9) break;
            const wb = boundsOf(wet.poly), [lo2, hi2]: [Room | null, Room | null] = f.cut(wet, "x", inner < 0 ? wb.x0 + w : wb.x1 - w, 0.5);
            wet = inner < 0 ? hi2 : lo2;
            if (wet) { wet.kind = kind; wet.unit = unit; }
          }
        }
      }
    } else {
      sleep.kind = "master";
      if (xspan(sleep) > 5.2) { const q = boundsOf(sleep.poly), [lo, hi] = f.cut(sleep, "x", inner < 0 ? q.x0 + 2.1 : q.x1 - 2.1, 0.5), a = inner < 0 ? lo : hi, o = inner < 0 ? hi : lo; if (a) { a.kind = "bath"; a.unit = unit; } if (o) { o.kind = "master"; o.unit = unit; } }
    }
  }
  complete(f, unit, hall, inner);
  return hall;
}

/** what every home has, a flat that came out without is given: somewhere to live and to sleep, a kitchen, a bathroom; a room it can spare, or the end of its biggest (nothing big enough: it's shut) */
function complete(f: Floor, unit: number, hall: Room, inner: -1 | 1): void {
  const mine = (...k: RoomKind[]): Room[] => f.rooms.filter(q => q.unit === unit && q.kind !== "void" && (!k.length || k.includes(q.kind))).sort((a, b) => areaOf(b.poly) - areaOf(a.poly));
  const slim = (q: Room): number => Math.min(xspan(q), zspan(q)), apart = (q: Room): void => { for (const k of [...f.opens]) if (k.split("_").includes(String(q.id))) f.opens.delete(k); };
  const use = (q: Room | undefined, kind: RoomKind): boolean => { if (!q) return false; apart(q); q.kind = kind; return true; };
  // the end of a room furthest from the hall (what's next to the hall stays the way in), `want` deep
  const end = (from: RoomKind[], kind: RoomKind, want: number, left: number): boolean => {
    for (const q of mine(...from)) {
      const x = xspan(q) > zspan(q), long = Math.max(xspan(q), zspan(q));
      if (long < want + left || slim(q) < 1.7) continue;
      const b = boundsOf(q.poly), m = middleOf(hall.poly), high = x ? m[0] < (b.x0 + b.x1) / 2 : m[1] < (b.z0 + b.z1) / 2, was = q.kind;
      const joined = [...f.opens].filter(k => k.split("_").includes(String(q.id))), [lo, hi] = f.cut(q, x ? "x" : "z", x ? (high ? b.x1 - want : b.x0 + want) : high ? b.z1 - want : b.z0 + want, 0.4);
      if (!lo || !hi) return false;
      const far = high ? hi : lo, near = high ? lo : hi;
      far.kind = kind; near.kind = was; far.unit = near.unit = unit;
      if (near !== q) for (const k of joined) { f.opens.delete(k); const o = Number(k.split("_").find(e => e !== String(q.id))); f.join(near, f.rooms[o]!); }
      return true;
    }
    return false;
  };
  // the hall's far side, where it's as wide as the flat
  const side = (kind: RoomKind, keep: number, least: number): boolean => {
    if (xspan(hall) < keep + least || zspan(hall) < 1.8) return false;
    const b = boundsOf(hall.poly), joined = [...f.opens].filter(k => k.split("_").includes(String(hall.id))).map(k => f.rooms[Number(k.split("_").find(e => e !== String(hall.id)))]!), [lo, hi] = f.cut(hall, "x", inner < 0 ? b.x0 + keep : b.x1 - keep);
    if (!lo || !hi) return false;
    const near = inner < 0 ? lo : hi, far = inner < 0 ? hi : lo;
    if (near !== hall) { const poly = near.poly; near.poly = far.poly; hall.poly = poly; }
    const o = near === hall ? far : near;
    hall.kind = "entry"; o.kind = kind; o.unit = unit;
    void joined;
    return true;
  };
  for (const q of mine("bedroom", "master", "living", "dining", "kitchen")) if (slim(q) < 1.9) { apart(q); q.kind = "store"; }
  const no = (...k: RoomKind[]): boolean => !mine(...k).length, beds = () => mine("bedroom", "master");
  if (no("living")) void (use(mine("dining")[0], "living") || (beds().length > 1 && use(mine("bedroom")[0], "living")) || end(["master", "bedroom", "kitchen"], "living", 3.2, 2.7));
  if (no("bedroom", "master")) void (use(mine("dining")[0], "bedroom") || end(["living", "kitchen"], "bedroom", 3, 3));
  if (no("kitchen")) void (use(mine("dining")[0], "kitchen") || side("kitchen", 1.7, 2) || end(["living"], "kitchen", 2.3, 3) || (beds().length > 1 && use(beds().pop(), "kitchen")) || end(["master", "bedroom", "entry"], "kitchen", 2.1, 2.8));
  if (no("bath")) void (side("bath", 1.6, 1.45) || use(mine("store").find(q => slim(q) > 1.45), "bath") || end(["master", "bedroom"], "bath", 1.9, 2.8) || end(["kitchen", "living", "entry"], "bath", 1.9, 3));
  if (f.shut.has(unit) || lacking(f.rooms, unit)) for (const q of mine()) q.kind = "void";
}
/** is a flat without somewhere to live, to sleep, to cook or to wash? */
const lacking = (R: readonly Room[], unit: number): boolean => { const has = (...k: RoomKind[]): boolean => R.some(q => q.unit === unit && k.includes(q.kind)); return !has("living") || !has("bedroom", "master") || !has("kitchen") || !has("bath"); };

/** a block of flats, an office, a shop building with storeys over it */
function block(f: Floor, all: Room, r: () => number, sh: () => Shared[]): Room {
  const p = f.p, s = f.s, home = p.kind === "apartment", front = p.low[p.front]!, way = f.plain ? 0 : p.nth * 2 + s * 3 + (p.b.seed >>> 4) % 5, turned = !f.plain && (p.nth + s + (p.b.seed >>> 7)) % 2 > 0;
  let body: Room | null = all;
  const doorX = front.door === NO_DOOR ? 0 : bayAt(front.L, front.n, front.spec, front.door).c - front.L / 2;
  if (s === 0 && p.shops.length) {
    const [bk, strip] = p.shopDepth > 100 ? [null, all] as const : f.cut(all, "z", depthAt(p.ringF, p.core ? (p.core.x0 + p.core.x1) / 2 : 0.01)!.front - p.shopDepth);
    const lobby = shops(f, strip!, r);
    if (!p.core || !lobby || !bk) { if (bk) bk.kind = "void"; return lobby ?? strip!; }
    body = bk;
    const c = p.core, [L, rest] = f.cut(body, "x", c.x0), [C, R] = f.cut(rest, "x", c.x1);
    const [behind, cross] = f.cut(C, "z", c.stair.z1), [lo, hi] = c.lift ? f.cut(behind, "x", c.lift.x0) : [behind, null];
    for (const q of [L, R]) if (q) q.kind = "void";
    if (cross) cross.kind = "corridor";
    trim(f, lo, c.stair, "stairs"); if (c.lift) trim(f, hi, c.lift, "lift");
    f.join(cross, f.rooms.find(q => q.kind === "stairs") ?? null);
    lobby.kind = "lobby";
    void sh;
    return lobby;
  }
  if (!p.core) return hallOnly(f, all, doorX, r);
  const m = middle(f, all), c = p.core;
  // the corridor across, in front of the stairs and the lift
  // (in a shallow building that's all there is before them)
  const [cross, fr] = c.stair.z1 + c.cross > boundsOf(m.hall!.poly).z1 - 0.9 ? [m.hall, null] : f.cut(m.hall, "z", c.stair.z1 + c.cross);
  if (cross) cross.kind = "corridor";
  f.join(cross, m.stair);
  const c0 = c.stair.z1, c1 = c0 + c.cross;
  if (s === 0) {
    if (fr) { fr.kind = "lobby"; f.join(fr, cross); }
    if (home) {
      for (const [q, inn, u] of [[m.L, 1, 1], [m.R, -1, 2]] as const) if (real(q)) flat(f, q!, null, c0, c1, inn, u, (u === 1) !== turned, f.plain ? 0 : way + u);
    } else offices(f, [m.L, m.R], c, s, r);
    if (real(m.back)) m.back!.kind = home ? "store" : areaOf(m.back!.poly) > 45 ? "open" : "pantry";
    return fr ?? cross ?? all;
  }
  if (home) {
    const wideFront = fr && zspan(fr) >= 2.8 ? fr : null;
    if (fr && !wideFront) fr.kind = "void";
    const a = real(m.L), b = real(m.R), back = real(m.back) && zspan(m.back!) >= 2.6 ? m.back : null;
    if (m.back && !back) m.back.kind = "void";
    const wa = a ? xspan(a) : 0, wb = b ? xspan(b) : 0;
    // (one of a landing's two flats lives to the street, the other to the back: which of them, by the storey)
    const both = wa >= 3.1 && wb >= 3.1, swap = both && turned;
    if (wa >= 3.1) flat(f, a!, swap ? back : wideFront, c0, c1, 1, 1, !swap, f.plain ? 0 : way + 1); else if (a) a.kind = "void";
    if (wb >= 3.1) flat(f, b!, both && !swap ? back : wideFront, c0, c1, -1, 2, !both || swap, f.plain ? 0 : way + 2); else if (b) b.kind = "void";
    if (wa >= 3.1 && wb < 3.1 && back) back.kind = "void";
    if (wa < 3.1 && wb < 3.1 && wideFront) { wideFront.kind = "living"; wideFront.unit = 1; }
  } else {
    if (fr) { fr.kind = "meeting"; }
    offices(f, [m.L, m.R], c, s, r);
    if (real(m.back)) m.back!.kind = areaOf(m.back!.poly) > 45 ? "open" : "pantry";
  }
  return cross ?? all;
}

/** what's left of a piece round the stairs or the lift: the thing itself, the rest shut */
function trim(f: Floor, r: Room | null, q: Box2, kind: RoomKind): void {
  if (!r) return;
  const b = boundsOf(r.poly);
  let keep: Room | null = r;
  if (q.z0 - b.z0 > 0.3) { const [bk, fr] = f.cut(r, "z", q.z0); if (bk) bk.kind = "void"; keep = fr; }
  if (keep) keep.kind = kind;
}

/** the storey's offices, either side of the middle: open floors, a meeting room, a room or two for the managers; no further out than people need to go */
function offices(f: Floor, cols: (Room | null)[], c: { x0: number; x1: number }, s: number, r: () => number): void {
  cols.forEach((q0, i) => {
    let q = real(q0);
    if (!q) return;
    const b = boundsOf(q.poly);
    if (b.x1 - b.x0 > 17) { const [lo, hi] = f.cut(q, "x", i ? c.x1 + 15 : c.x0 - 15, 1), far = i ? hi : lo; q = i ? lo : hi; if (far) far.kind = "void"; }
    if (!q) return;
    if (zspan(q) > 26) { const bb = boundsOf(q.poly), [bk, fr] = f.cut(q, "z", bb.z1 - 24, 1); if (bk) bk.kind = "void"; q = fr; }
    if (!q) return;
    q.kind = f.p.kind === "hospital" && s === 0 && i ? "clinic" : s === 0 && !i ? "reception" : "open";
    const bb = boundsOf(q.poly);
    if (zspan(q) > 11 && xspan(q) > 4) {
      const [bk, fr] = f.cut(q, "z", bb.z0 + 4.2, 1);
      if (bk) { bk.kind = "meeting"; if (xspan(bk) > 8) { const [lo, hi] = f.cut(bk, "x", (bb.x0 + bb.x1) / 2, 1); if (lo) lo.kind = r() < 0.5 ? "meeting" : "study"; if (hi) hi.kind = "study"; } }
      if (fr) q = fr;
    }
  });
}

/** the shops along the street, a unit a bay (the biggest with a stockroom behind); the way up's bay is given back */
function shops(f: Floor, strip: Room, r: () => number): Room | null {
  const p = f.p, w = p.low[p.front]!;
  if (p.kind === "baqala" || p.kind === "coop") return null;
  let rest: Room | null = strip, lobby: Room | null = null;
  // (what's beyond the front wall's ends isn't the shops': a wing that comes forward beside them)
  { const e = boundsOf(strip.poly).z1 > 0.4 ? 0.06 : -0.02, [lo, m] = f.cut(rest, "x", e - w.L / 2), [m2, hi] = f.cut(m, "x", w.L / 2 - e); if (lo) lo.kind = "void"; if (hi) hi.kind = "void"; rest = m2; }
  if (!rest) return null;
  const b0 = boundsOf(rest.poly);
  // (each shop's the piece behind its own front, not a wing that turns back behind them all)
  for (let i = 0; i < w.n; i++) f.anchors.push([bayAt(w.L, w.n, w.spec, i).c - w.L / 2, -0.6]);
  for (let i = 0; i < w.n; i++) {
    const b = bayAt(w.L, w.n, w.spec, i), at = b.c + b.w / 2 - w.L / 2;
    let unit: Room | null = rest;
    if (i < w.n - 1) { const [lo, hi]: [Room | null, Room | null] = f.cut(rest, "x", at); unit = lo; rest = hi; }
    if (!unit) continue;
    if (i === w.door) { lobby = unit; continue; }
    const sh = p.shops.find(q => q.edge === p.front && q.bay === i);
    if (!sh) { unit.kind = "void"; continue; }
    // (a long parade: only the shops by whoever's come up to it. The rest are cut up as they would be open, and then shut: a room is told from the next by how many were made before it, and each of those that stay open as you go along the row is to be the same shop as it was, with the same things in the same places)
    const off = f.focus >= 0 && Math.abs(i - f.focus) > PARADE;
    unit.unit = 10 + i;
    let main: Room = unit;
    const D = zspan(unit), cap = 12;
    if (D > cap + 1) { const [bk, fr] = f.cut(unit, "z", b0.z1 - cap); if (bk) bk.kind = "void"; main = fr ?? unit; }
    if (zspan(main) > 7.4) { const mb = boundsOf(main.poly), [bk, fr] = f.cut(main, "z", mb.z0 + 2.1); if (bk) { bk.kind = off ? "void" : "stock"; bk.unit = off ? 0 : unit.unit; } main = fr ?? main; }
    if (off) { main.kind = "void"; main.unit = unit.unit = 0; continue; }
    main.kind = "shop"; main.shop = sh; main.unit = 10 + i;
  }
  void r;
  return lobby;
}

/** one big room behind the door with what's left over shut, where there are no stairs */
function hallOnly(f: Floor, all: Room, doorX: number, r: () => number): Room {
  let q: Room | null = all;
  // (a wing that stands forward of the door isn't behind it)
  if (boundsOf(all.poly).z1 > 0.4) { const [bk, fr]: [Room | null, Room | null] = f.cut(q, "z", 0.06); if (bk && fr) { fr.kind = "void"; q = bk; } }
  const b = boundsOf(q.poly);
  if (b.x1 - b.x0 > 20) { const [lo, m]: [Room | null, Room | null] = f.cut(q, "x", doorX - 9, 1), [m2, hi]: [Room | null, Room | null] = f.cut(m, "x", doorX + 9, 1); if (lo) lo.kind = "void"; if (hi) hi.kind = "void"; q = m2; }
  if (q && zspan(q) > 16) { const bb = boundsOf(q.poly), [bk, fr] = f.cut(q, "z", bb.z1 - 14, 1); if (bk) bk.kind = "void"; q = fr; }
  if (!q) return all;
  q.kind = f.p.kind === "apartment" ? "lobby" : "reception";
  if (zspan(q) > 9) { const bb = boundsOf(q.poly), [bk, fr] = f.cut(q, "z", bb.z0 + 3.4, 0.8); if (bk) bk.kind = "meeting"; void r; return fr ?? q; }
  return q;
}

/** a shop with the building to itself: the corner baqala, the co-op's supermarket */
function store(f: Floor, all: Room): Room {
  const p = f.p, doorX = doorAt(p);
  let q: Room = all;
  const b = boundsOf(all.poly);
  if (b.x1 - b.x0 > 40) { const [lo, m] = f.cut(q, "x", Math.max(b.x0, doorX - 19), 0), [m2, hi] = f.cut(m ?? lo, "x", Math.min(b.x1, doorX + 19), 0); if (lo && m) lo.kind = "void"; if (hi) hi.kind = "void"; q = m2 ?? q; }
  if (zspan(q) > 34) { const bb = boundsOf(q.poly), [bk, fr] = f.cut(q, "z", bb.z1 - 32); if (bk) bk.kind = "void"; q = fr ?? q; }
  const bb = boundsOf(q.poly), D = bb.z1 - bb.z0;
  let main = q;
  if (D > 6.5) { const [bk, fr] = f.cut(q, "z", bb.z0 + Math.min(4, D * 0.24)); if (bk) { bk.kind = "stock"; bk.unit = 10; } main = fr ?? q; }
  main.kind = "shop"; main.unit = 10; main.shop = p.shops[0]!;
  return main;
}
const doorAt = (p: Plan): number => { const w = p.low[p.front]!; return w.door === NO_DOOR ? 0 : bayAt(w.L, w.n, w.spec, w.door).c - w.L / 2; };

/** a mosque: the vestibule with the shoe racks, the ablution room beside it, the prayer hall */
function mosque(f: Floor, all: Room): Room {
  const p = f.p, x = doorAt(p), b = boundsOf(all.poly), D = b.z1 - b.z0, W = b.x1 - b.x0;
  const d = Math.min(3.4, D * 0.24);
  const [hall, strip] = f.cut(all, "z", (depthAt(p.ringF, x)?.front ?? b.z1) - d);
  if (hall) hall.kind = "prayer";
  if (!strip || !hall) { all.kind = "prayer"; return all; }
  const hw = Math.min(3.2, W * 0.3);
  const [lo, m] = f.cut(strip, "x", x - hw, 0.6), [v, hi] = f.cut(m, "x", x + hw, 0.6);
  const main = v ?? strip;
  main.kind = "vestibule";
  const sides = [lo, hi].filter((q): q is Room => !!q && q !== main).sort((a, c) => areaOf(c.poly) - areaOf(a.poly));
  if (sides[0]) { sides[0].kind = Math.min(xspan(sides[0]), zspan(sides[0])) > 1.5 ? "ablution" : "void"; if (xspan(sides[0]) > 8) { const q = sides[0], qb = boundsOf(q.poly), lowSide = qb.x1 < x + 0.1, [a, c] = f.cut(q, "x", lowSide ? qb.x1 - 6.5 : qb.x0 + 6.5, 0.6), far = lowSide ? a : c, near = lowSide ? c : a; if (far) far.kind = "void"; if (near) near.kind = "ablution"; } }
  if (sides[1]) sides[1].kind = Math.min(xspan(sides[1]), zspan(sides[1])) > 1.5 && xspan(sides[1]) < 9 ? "store" : "void";
  return main;
}

/** a school: the entrance hall, a corridor both ways, classrooms along it */
function school(f: Floor, all: Room): Room {
  const x = doorAt(f.p), b = boundsOf(all.poly), fz = depthAt(f.p.ringF, x)?.front ?? b.z1, D = b.z1 - b.z0;
  const room = Math.min(7.6, Math.max(3.4, (D - 2.8) * 0.5)), cz1 = fz - room, cz0 = cz1 - 2.8;
  const far = 24;
  let q: Room | null = all;
  if (b.x1 - b.x0 > 2 * far + 4) { const [lo, m] = f.cut(q, "x", x - far, 1.5), [m2, hi] = f.cut(m, "x", x + far, 1.5); if (lo) lo.kind = "void"; if (hi) hi.kind = "void"; q = m2; }
  const [behind, front] = f.cut(q, "z", cz1), [backs, cor] = f.cut(behind, "z", cz0);
  if (cor) cor.kind = "corridor";
  let back = backs;
  if (back && zspan(back) > 8.4) { const [bk, fr] = f.cut(back, "z", cz0 - 7.6); if (bk) bk.kind = "void"; back = fr; }
  const [L, m] = f.cut(front, "x", x - 3.6, 1), [hall, R] = f.cut(m, "x", x + 3.6, 1);
  const cls = (r: Room | null, from: -1 | 1) => {
    let rest = r;
    for (let k = 0; rest && k < 5; k++) {
      rest.kind = k === 0 && from > 0 ? "teachers" : "classroom";
      const bb = boundsOf(rest.poly);
      if (bb.x1 - bb.x0 < 11.5) { if (bb.x1 - bb.x0 < 3 || bb.z1 - bb.z0 < 3) rest.kind = "void"; break; }
      const [lo, hi]: [Room | null, Room | null] = f.cut(rest, "x", from > 0 ? bb.x0 + 8 : bb.x1 - 8, 1.2);
      rest = from > 0 ? hi : lo;
    }
  };
  cls(L, -1); cls(R, 1); cls(back, 1);
  if (hall) { hall.kind = "schoolhall"; f.join(hall, cor); }
  return hall ?? cor ?? all;
}

/** a warehouse, a workshop, a hangar: an open hall (as much of it as you'd walk), an office in a corner */
function shed(f: Floor, all: Room): Room {
  const p = f.p, x = doorAt(p), b = boundsOf(all.poly);
  let q: Room | null = all;
  if (b.x1 - b.x0 > 40) { const [lo, m] = f.cut(q, "x", Math.max(b.x0 + 0.01, x - 19)), [m2, hi] = f.cut(m ?? lo, "x", x + 19); if (lo && m) lo.kind = "void"; if (hi) hi.kind = "void"; q = m2; }
  if (q && zspan(q) > 38) { const bb = boundsOf(q.poly), [bk, fr] = f.cut(q, "z", bb.z1 - 36); if (bk) bk.kind = "void"; q = fr; }
  q ??= all;
  q.kind = p.kind === "workshop" ? "garage" : "warehouse";
  return q;
}

/** the rooms, doors and windows of a storey (s = levels: the stairs' head on the roof); `focus`: which bay of its front somebody's come up to (−1: all of it) */
export function layoutStorey(p: Plan, s: number, focus = -1): Storey | null { return laidOut(p, s, focus, new Set()); }

function laidOut(p: Plan, s: number, focus: number, shut: Set<number>, plain = false): Storey | null {
  const full = fullLevels(p), y = floorY(p, s) - p.f0;
  if (s === p.levels) return head(p, s, y);
  // (upstairs, only where there are stairs)
  if (s < 0 || s > p.levels || (s > 0 && !p.core)) return null;
  const set = s >= full && !!p.ann;
  const ring = set ? p.ann!.ring.map(([x, z]) => toFrame(p.frame, x, z)) : p.ringF, walls = set ? p.ann!.walls : s === 0 ? p.low : p.high;
  const f = new Floor(p, s, ring, walls, s === 0 ? 0 : set ? full : 1, focus), r = rng(p.b.seed * 69069 + s * 40961 + 3);
  f.shut = shut; f.plain = plain;
  const all = f.room("hall", ring);
  let start: Room;
  if (p.core) f.anchors.push([(p.core.stair.x0 + p.core.stair.x1) / 2, p.core.stair.z1 + 0.6]);
  // (on the ground floor, just inside the front: a wing that stands forward of it, or beside it, isn't the front)
  if (s === 0) f.anchors.push([doorAt(p), -0.6]);
  switch (p.kind) {
    case "villa": case "farm": start = house(f, all, r); break;
    case "diwaniya": start = small(f, all, doorAt(p), r); break;
    case "baqala": start = store(f, all); break;
    case "coop": if (s > 0) return null; start = store(f, all); break;
    case "mosque": start = mosque(f, all); break;
    case "school": if (s > 0) return null; start = school(f, all); break;
    case "warehouse": case "workshop": case "hangar": case "shed": start = shed(f, all); break;
    default: start = block(f, all, r, () => f.shared()); break;
  }
  const sh = f.shared(), R = f.rooms;
  const by = (k: RoomKind, unit?: number) => R.find(q => q.kind === k && (unit === undefined || q.unit === unit)) ?? null;
  // the doors that matter, by hand
  const lift = by("lift"), cross = p.core?.cross ? by("corridor") : null, homes: Room[] = [];
  if (lift && cross) f.door(sh, cross, lift, 1.0, "lift", "mid", 2.1);
  if (p.kind === "apartment" || p.kind === "commercial" || p.kind === "tower" || p.kind === "civic" || p.kind === "hospital") {
    // (each flat's own front door: into its hall, else whichever of its rooms is on the corridor; one that can't be got into is shut)
    if (cross) for (const u of new Set(R.filter(e => e.kind === "entry").map(e => e.unit))) {
      const mine = R.filter(e => e.unit === u && e.kind !== "void" && e.kind !== "bath" && e.kind !== "dressing"), rank = ["entry", "passage", "living", "dining", "kitchen"];
      mine.sort((a, b) => (rank.indexOf(a.kind) + 9) % 9 - (rank.indexOf(b.kind) + 9) % 9);
      const e = mine.find(q => f.door(sh, cross, q, 1.0, "door", "mid", 2.15));
      if (e) homes.push(e); else for (const q of R) if (q.unit === u) q.kind = "void";
    }
    if (s === 0 && start.kind === "lobby" && cross && start !== cross) f.door(sh, start, cross, 2.2, "arch", "mid", 2.6);
  }
  if (p.kind === "mosque") { const v = by("vestibule"), h = by("prayer"); if (v && h) f.door(sh, v, h, 3.2, "arch", "mid", 2.9); }
  // (an upper front room of a set-back storey that opens on the terrace: its outside door, below)
  // where you come in: the outside doors of this storey
  const outer = f.outer(), windows: Window[] = [];
  const entrances: Room[] = [];
  for (let k = 0; k < ring.length; k++) for (const o of f.openings(k)) {
    const mid = (o.u0 + o.u1) / 2;
    let side = outer.find(q => q.edge === k && q.u0 <= mid && q.u1 >= mid && R[q.room]!.kind !== "void");
    if (!side || Math.min(side.u1, o.u1) - Math.max(side.u0, o.u0) < (o.u1 - o.u0) * 0.55) { if (!o.door) continue; if (!side) continue; }
    const room = R[side.room]!;
    if (o.door && !(o.door === "shutter" && !(k === p.front && o.bay === walls[k]!.door))) {
      if (room.kind === "void") continue;
      const real = k === p.front && (o.bay === walls[k]!.door || (s === 0 && p.shops.some(q => q.edge === k && q.bay === o.bay)));
      if (!real) continue;
      const a = ring[k]!, b = ring[(k + 1) % ring.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
      f.doors.push({ a: room.id, b: -1, x: a[0] + ux * mid, z: a[1] + uz * mid, ux, uz, w: o.glass ? 1.7 : o.u1 - o.u0, h: o.glass ? 2.4 : o.y1, leaf: "outer", kind: o.door, edge: k, open: o });
      if (o.glass) windows.push({ edge: k, open: o, room: room.id });
      entrances.push(room);
      continue;
    }
    if (o.door) continue;
    if (o.balcony) {
      // (a way out onto the balcony)
      const a = ring[k]!, b = ring[(k + 1) % ring.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
      f.doors.push({ a: room.id, b: -1, x: a[0] + ux * mid, z: a[1] + uz * mid, ux, uz, w: o.u1 - o.u0, h: o.y1, leaf: "outer", kind: "balcony", edge: k, open: o });
      continue;
    }
    windows.push({ edge: k, open: o, room: room.id });
  }
  // everything else reached from there (each shop from its own door; each home from its own hall)
  const starts = s === 0 && entrances.length ? entrances : [start];
  const units = new Map<number, Room>();
  for (const e of [...starts, start, ...homes]) if (!units.has(e.unit)) units.set(e.unit, e);
  reachUnits(f, sh, units);
  // (a room that couldn't be got to was a flat's kitchen or its bathroom: another does for it; or that flat's shut, if there's a better one on the floor)
  if (p.kind === "apartment") {
    const bad: number[] = [], flats = new Set(homes.map(e => e.unit));
    for (const u of flats) {
      const had = (...k: RoomKind[]): Room | undefined => R.find(q => q.unit === u && k.includes(q.kind));
      if (!had("kitchen")) { const q = had("dining"); if (q) q.kind = "kitchen"; }
      if (!had("bath")) { const q = had("dressing", "laundry", "store"); if (q && Math.min(xspan(q), zspan(q)) > 1.35) q.kind = "bath"; }
      if (lacking(R, u)) bad.push(u);
    }
    if (bad.length && !plain) return laidOut(p, s, focus, shut, true);
    if (bad.length && bad.length < flats.size) return laidOut(p, s, focus, new Set([...shut, ...bad]), plain);
  }
  // (a dressing room is off a bedroom: off a kitchen it's where the washing's done)
  for (const q of R) if (q.kind === "dressing" && !f.doors.some(d => (d.a === q.id || d.b === q.id) && ["master", "bedroom", "bath"].includes(R[d.a === q.id ? Math.max(0, d.b) : d.a]!.kind))) q.kind = "laundry";
  // (a window whose room was walled up after all is only drawn)
  const wins = windows.filter(w => R[w.room]!.kind !== "void");
  const h = storeyH(p, s), big = p.kind === "warehouse" || p.kind === "hangar" || p.kind === "workshop" || p.kind === "shed";
  const st = p.core?.stair ?? null, more = s < p.levels - 1 || (!!p.tower && s < p.levels);
  const flight: Flight | null = st && more ? { box: st, steps: stairSteps(h), rise: h / stairSteps(h), closet: s === 0 } : null;
  const ceil = big || p.kind === "mosque" ? h - 0.12 : p.kind === "coop" ? 4.3 : p.kind === "baqala" ? 3.3 : s === 0 && p.shops.length ? Math.min(h - 0.35, 3.45) : h - 0.32;
  return { s, y, h, ceil, ring, walls, zone: f.zone, rooms: R, doors: f.doors, windows: wins, shared: sh, outer, sides: sidesOf(R, sh, outer), up: flight, down: s > 0 && !!st, lift: p.core?.lift ?? null };
}

/** each unit's rooms from its own first one; the building's own first */
function reachUnits(f: Floor, sh: Shared[], units: Map<number, Room>): void {
  const keep = f.rooms.map(r => r.kind), ok = new Set<number>();
  for (const [unit, start] of units) {
    // (only this unit's rooms count as there; the rest wait their turn)
    f.rooms.forEach((r, i) => { r.kind = r.unit === unit ? keep[i]! : "void"; });
    const mine = sh.filter(s => f.rooms[s.a]!.unit === unit && f.rooms[s.b]!.unit === unit), others = f.doors.filter(d => f.rooms[d.a]!.unit !== unit || (d.b >= 0 && f.rooms[d.b]!.unit !== unit));
    f.doors.splice(0, f.doors.length, ...f.doors.filter(d => !others.includes(d)));
    reach(f, mine, start);
    f.rooms.forEach((r, i) => { if (r.unit === unit && r.kind !== "void") ok.add(i); });
    f.doors.push(...others);
  }
  f.rooms.forEach((r, i) => { r.kind = ok.has(i) || keep[i] === "stairs" || keep[i] === "lift" ? keep[i]! : "void"; });
  f.doors.splice(0, f.doors.length, ...f.doors.filter(d => f.rooms[d.a]!.kind !== "void" && (d.b < 0 || f.rooms[d.b]!.kind !== "void")));
}

/** the stairs' head on the roof: the last landing, a door out */
function head(p: Plan, s: number, y: number): Storey | null {
  if (!p.tower || !p.core) return null;
  const q = p.core.stair, ring: P2[] = [[q.x0, q.z1], [q.x1, q.z1], [q.x1, q.z0], [q.x0, q.z0]], L = q.x1 - q.x0;
  const plain = (len: number): WallBays => ({ L: len, spec: SPEC.none, n: 0, door: NO_DOOR, doorKind: "side", balcony: false });
  const walls = [plain(L), plain(q.z1 - q.z0), plain(L), plain(q.z1 - q.z0)], f = new Floor(p, s, ring, walls, s);
  const r = f.room("stairs", ring), o: Opening = { bay: 0, u0: L / 2 - 0.5, u1: L / 2 + 0.5, y0: 0, y1: 2.1, arch: false, door: "side", balcony: false, glass: false };
  f.doors.push({ a: r.id, b: -1, x: (q.x0 + q.x1) / 2, z: q.z1, ux: 1, uz: 0, w: 1.0, h: 2.1, leaf: "outer", kind: "side", edge: 0, open: o });
  const outer = f.outer();
  return { s, y, h: 2.75, ceil: 2.5, ring, walls, zone: s, rooms: f.rooms, doors: f.doors, windows: [], shared: [], outer, sides: sidesOf(f.rooms, [], outer), up: null, down: true, lift: null };
}

/** each room's edge cut into stretches: against the outside, against another room, open to one */
function sidesOf(R: Room[], sh: Shared[], outer: OuterSide[]): Storey["sides"] {
  void outer;
  return R.map(r => {
    const out: Storey["sides"][number] = [], n = r.poly.length;
    for (let k = 0; k < n; k++) {
      const a = r.poly[k]!, b = r.poly[(k + 1) % n]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
      const on = (p: P2) => (Math.abs((p[0] - a[0]) * uz - (p[1] - a[1]) * ux) < 0.008 ? (p[0] - a[0]) * ux + (p[1] - a[1]) * uz : NaN);
      const cuts: { t0: number; t1: number; open: boolean; other: number }[] = [];
      for (const s of sh) {
        if (s.a !== r.id && s.b !== r.id) continue;
        const p = on(s.p), q = on(s.q);
        if (Number.isNaN(p) || Number.isNaN(q)) continue;
        const t0 = Math.min(p, q), t1 = Math.max(p, q), dir = ((s.q[0] - s.p[0]) * ux + (s.q[1] - s.p[1]) * uz) * (s.a === r.id ? 1 : -1);
        if (dir < 0 || t1 < 0.01 || t0 > L - 0.01) continue;
        cuts.push({ t0: Math.max(0, t0), t1: Math.min(L, t1), open: s.open, other: s.a === r.id ? s.b : s.a });
      }
      cuts.sort((p, q) => p.t0 - q.t0);
      const at = (t: number): P2 => [a[0] + ux * t, a[1] + uz * t];
      const put = (t0: number, t1: number, kind: "wall" | "outer" | "open", other: number) => {
        if (t1 - t0 < 0.012) return;
        out.push({ a: at(t0), b: at(t1), inset: kind === "open" ? 0 : kind === "outer" ? OUTER_T : WALL_T / 2, kind, other });
      };
      let t = 0;
      for (const c of cuts) { if (c.t0 - t > 0.012) put(t, c.t0, "outer", -1); put(Math.max(t, c.t0), c.t1, c.open ? "open" : "wall", c.other); t = Math.max(t, c.t1); }
      put(t, L, "outer", -1);
    }
    // (joined up: the ends meet exactly)
    for (let k = 0; k < out.length; k++) out[k]!.b = out[(k + 1) % out.length]!.a;
    // (neighbours that are the same kind of wall along one line are one side)
    return out;
  });
}

/** the stairs' own measures: from the landing at the front edge back to the half landing and forward again */
export function flightOf(f: Flight, h: number): { x0: number; x1: number; mid: number; zA: number; zB: number; z0: number; n: number; rise: number; tread: number } {
  const q = f.box, x0 = q.x0 + WALL_T / 2, x1 = q.x1 - WALL_T / 2, n = f.steps / 2, zA = q.z1 - LANDING;
  return { x0, x1, mid: (x0 + x1) / 2, zA, zB: zA - (n - 1) * TREAD, z0: q.z0 + WALL_T / 2, n, rise: h / f.steps, tread: TREAD };
}

/** which way a mosque's rows face, in its frame (a unit vector towards Mecca) */
export const qiblaIn = (p: Plan): P2 => [QIBLA[0] * p.frame.ux + QIBLA[1] * p.frame.uz, -QIBLA[0] * p.frame.uz + QIBLA[1] * p.frame.ux];

export { inside, middleOf, SPECS };
