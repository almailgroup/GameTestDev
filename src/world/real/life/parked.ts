/**
 * Real-size Kuwait: who's parked in the near tiles' places now (blocks/life.ts writes the places down:
 * the houses' strips, the kerbs, the lots, the empty plots). Each place has the same car whenever it's
 * taken; how many are taken goes by the hour (blocks/parking.ts `occupancy`): half the houses' cars are
 * out in the morning, the shops' come in the evening, all are home at night. One comes or goes only
 * where you can't see it happen; when the hour or the place jumps, all at once.
 *
 * They're solid near you: a few boxes to a body, a body to a 32 m square, made again when a car on it
 * comes, goes, or is driven off (`take`).
 */
import type * as THREE from "three";
import type { PhysicsWorld } from "../../../engine/physics/PhysicsWorld";
import { CAR_SPOTS, unparkCars, type CarSpot } from "../../env/carSpots";
import { kindOrNull, parkedKind } from "../../traffic/vehicles";
import type { Want } from "../../traffic/catalog";
import type { CarPlace } from "../blocks/life";
import { occupancy } from "../blocks/parking";
import { eveningOf, keepsNight, TODAY } from "../diwaniyas/keepers";
import { hash } from "../streets/style";

export type ParkedSolids = Pick<PhysicsWorld, "addBoxes" | "remove">;

/** what's parked at each kind of place (catalog.ts PARKED) */
const WANT: Record<string, Want> = { home: "home", guests: "home", flat: "flat", sand: "flat", work: "work" };

/** what's parked at a place: that kind of place's mix, by where it is, no longer than fits; null if the catalog has none */
export function carAt(c: Pick<CarPlace, "x" | "y" | "z" | "yaw" | "where"> & Partial<CarPlace>, owner: THREE.Object3D | null): CarSpot | null {
  const r = (n: number) => hash(Math.round(c.x * 10) * 73856093 ^ Math.round(c.z * 10) * 19349663 ^ n), long = c.long ?? Infinity;
  // (one that doesn't fit: another, till one does)
  for (let k = 0; k < 6; k++) {
    const p = parkedKind(WANT[c.where] ?? "car", Math.floor(r(1 + k * 7) * 2 ** 31));
    if (!p) return null;
    if (p.kind.length > long && k < 5) continue;
    if (p.kind.length > long + 0.25) return null;
    return { kind: p.kind.name, variant: p.variant, paint: null, bare: false, x: c.x, y: c.y, z: c.z, yaw: c.yaw, owner, ground: true, ...(c.steer ? { steer: c.steer } : null) };
  }
  return null;
}

/** is a top at height `y` over (x, z) that parked car's? */
export function onCar(s: CarSpot, x: number, z: number, y: number): boolean {
  const k = kindOrNull(s.kind), c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = x - s.x, dz = z - s.z;
  return !!k && Math.abs(dx * n + dz * c) < k.length / 2 && Math.abs(dx * c - dz * n) < k.width / 2 && y > s.y + 0.25 && y < s.y + k.height + 0.3;
}

interface Entry { at: CarPlace; spot: CarSpot | null; /** its car's been picked; it's there now; it's been driven off for good */ picked: boolean; here: boolean; gone: boolean; cell: Cell }
interface Cell { x: number; z: number; entries: Entry[]; body: unknown; stale: boolean }
interface Tile { entries: Entry[]; owner: THREE.Object3D | null; next: number; in: boolean }

const UNDER: CarSpot[] = [];
const SQUARE = 32;
/** solid this near the focus, let go of beyond, m */
const SOLID_IN = 200, SOLID_OUT = 250;
/** none comes or goes nearer than this, m; how often a tile's are looked through (the next one's each time), s */
const UNSEEN = 230, EVERY = 1.5;
const cellKey = (x: number, z: number): number => (Math.floor(x / SQUARE) + 32768) * 65536 + Math.floor(z / SQUARE) + 32768;
const placeKey = (p: { x: number; z: number }): string => `${Math.round(p.x * 5)},${Math.round(p.z * 5)}`;

export class ParkedPlaces {
  private readonly tiles = new Map<string, Tile>();
  private readonly cells = new Map<number, Cell>();
  /** the cars driven off, for as long as the game's on: their places stay empty */
  private readonly taken = new Set<string>();
  /** the squares solid now */
  private readonly live = new Set<Cell>();
  private readonly mine = new Map<CarSpot, Entry>();
  private hour: number;
  private wait = EVERY;
  private fx = NaN;
  private fz = NaN;
  private turn = 0;
  private next = 0;

  constructor(private readonly solids: ParkedSolids | null, /** the time of day (not given: every place is taken) */ private readonly clock: (() => number) | null) {
    this.hour = clock?.() ?? 0;
  }

  /** how many stand there now */
  get count(): number { return this.mine.size; }
  /** the solid squares in (for a readout, tests) */
  get bodies(): number { return this.live.size; }

  /** more of the places about (x, z) are taken than the hour says, by this much of them all (round a mosque, at a prayer) */
  more: ((x: number, z: number) => number) | null = null;

  /** how many of a kind of place are taken now (worked out once for the hour) */
  private readonly shares = new Map<string, number>();
  private share(where: string): number {
    let v = this.shares.get(where);
    if (v === undefined) this.shares.set(where, v = occupancy(where, this.hour));
    return v;
  }

  private wanted(e: Entry): boolean {
    if (e.gone || !this.clock) return !e.gone;
    // (a diwaniya's guests, on its own evenings; on the others it's a street like any)
    const { nights, where } = e.at;
    return e.at.stay < this.share(nights && !keepsNight(nights, eveningOf(TODAY.weekday, this.hour).day) ? "home" : where) + (this.more?.(e.at.x, e.at.z) ?? 0);
  }

  /**
   * A tile's places, `some` a call (which car's in each takes a while to say); true once they're all in, their cars
   * parked together (the cars' layer looks through them all again each time).
   */
  add(key: string, places: readonly CarPlace[], owner: THREE.Object3D | null, some = 100): boolean {
    let t = this.tiles.get(key);
    if (!t) this.tiles.set(key, t = { entries: [], owner, next: 0, in: false });
    if (t.in) return true;
    for (const end = Math.min(places.length, t.next + some); t.next < end; t.next++) {
      const at = places[t.next]!, k = cellKey(at.x, at.z);
      let cell = this.cells.get(k);
      if (!cell) this.cells.set(k, cell = { x: (Math.floor(at.x / SQUARE) + 0.5) * SQUARE, z: (Math.floor(at.z / SQUARE) + 0.5) * SQUARE, entries: [], body: null, stale: true });
      const e: Entry = { at, spot: null, picked: false, here: false, gone: this.taken.has(placeKey(at)), cell };
      if (this.wanted(e)) this.pick(e, owner);
      t.entries.push(e);
    }
    if (t.next < places.length) return false;
    t.in = true;
    let n = 0;
    for (const e of t.entries) { e.cell.entries.push(e); if (this.wanted(e) && this.put(e, owner)) n++; }
    if (n) CAR_SPOTS.version++;
    return true;
  }

  private pick(e: Entry, owner: THREE.Object3D | null): void {
    if (e.picked) return;
    e.picked = true;
    e.spot = carAt(e.at, owner);
  }

  /** a car into its place (the list's version is the caller's to change: once for all of them) */
  private put(e: Entry, owner: THREE.Object3D | null): boolean {
    this.pick(e, owner);
    if (e.here || !e.spot) return false;
    e.here = e.cell.stale = true;
    this.mine.set(e.spot, e);
    CAR_SPOTS.list.push(e.spot);
    return true;
  }

  /** how many of a tile's places are taken now */
  countOf(key: string): number {
    let n = 0;
    for (const e of this.tiles.get(key)?.entries ?? []) if (e.here) n++;
    return n;
  }

  drop(key: string): void {
    const t = this.tiles.get(key);
    if (!t) return;
    this.tiles.delete(key);
    const out = new Set<CarSpot>(), cells = new Set<Cell>(), gone = new Set(t.entries);
    for (const e of t.entries) { if (e.here && e.spot) { out.add(e.spot); this.mine.delete(e.spot); } cells.add(e.cell); }
    if (out.size) unparkCars(s => out.has(s));
    for (const c of cells) {
      c.entries = c.entries.filter(e => !gone.has(e));
      c.stale = true;
      if (!c.entries.length) { this.unsolid(c); this.cells.delete(cellKey(c.x, c.z)); }
    }
  }

  private unsolid(c: Cell): void {
    if (c.body) this.solids?.remove(c.body as never);
    c.body = null;
    this.live.delete(c);
  }

  /** a square's cars made solid as they stand now */
  private solid(c: Cell): void {
    this.unsolid(c);
    c.stale = false;
    const boxes: { size: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; yaw: number }[] = [];
    for (const e of c.entries) {
      const s = e.here ? e.spot : null, k = s && kindOrNull(s.kind);
      if (!s || !k) continue;
      // (solid from a little into the ground under it: nothing gets under a car, and nothing stands on air)
      const h = Math.min(1.75, k.height - 0.06);
      boxes.push({ size: { x: k.width - 0.14, y: h + 0.35, z: k.length - 0.16 }, pos: { x: s.x, y: s.y + (h - 0.35) / 2, z: s.z }, yaw: s.yaw });
    }
    if (boxes.length) { c.body = this.solids!.addBoxes(boxes, { friction: 0.6 }); this.live.add(c); }
  }

  /** Each frame: the squares solid round `focus`, and now and then who's come and gone. */
  update(focus: { x: number; z: number }, dt: number): void {
    const jump = Math.hypot(focus.x - this.fx, focus.z - this.fz) > 150;
    this.fx = focus.x; this.fz = focus.z;
    if (this.clock) {
      const now = this.clock(), step = Math.abs(now - this.hour), far = Math.min(step, 24 - step) > 0.4;
      this.wait -= dt;
      if (far || this.wait <= 0) { this.wait = EVERY; this.hour = now; this.shares.clear(); this.change(focus, far); }
    }
    if (!this.solids || (!jump && ++this.turn % 3)) return;
    let room = jump ? 12 : 2;
    for (const c of this.live) if ((c.x - focus.x) ** 2 + (c.z - focus.z) ** 2 > SOLID_OUT * SOLID_OUT) { this.unsolid(c); c.stale = true; }
    const x = Math.floor(focus.x / SQUARE), z = Math.floor(focus.z / SQUARE), R = Math.ceil(SOLID_IN / SQUARE);
    for (let ring = 0; ring <= R && room > 0; ring++) for (let a = -ring; a <= ring && room > 0; a++) for (let b = -ring; b <= ring; b += ring && Math.abs(a) < ring ? 2 * ring : 1) {
      const c = this.cells.get((x + a + 32768) * 65536 + z + b + 32768);
      // (not the corners past SOLID_OUT: they'd be let go of again at once)
      if (c?.stale && (c.x - focus.x) ** 2 + (c.z - focus.z) ** 2 < (SOLID_IN + SQUARE) ** 2) { this.solid(c); room--; }
    }
  }

  /** The hour's gone on: those it's time for come and go (`all`: seen or not). */
  private change(focus: { x: number; z: number }, all: boolean): void {
    const out = new Set<CarSpot>();
    let n = 0, picks = all ? Infinity : 20, k = 0;
    this.next = (this.next + 1) % Math.max(1, this.tiles.size);
    for (const t of this.tiles.values()) {
      if ((k++ !== this.next && !all) || !t.in) continue;
      for (const e of t.entries) {
        const want = this.wanted(e);
        if (want === e.here || (want && e.picked && !e.spot)) continue;
        if (!all && (e.at.x - focus.x) ** 2 + (e.at.z - focus.z) ** 2 < UNSEEN * UNSEEN) continue;
        if (want) { if (!e.picked && picks-- <= 0) continue; if (this.put(e, t.owner)) n++; } else if (e.spot) { e.here = false; e.cell.stale = true; this.mine.delete(e.spot); out.add(e.spot); }
      }
    }
    if (out.size) unparkCars(s => out.has(s));
    if (n) CAR_SPOTS.version++;
  }

  /** what a parked car over (x, z), its top about `y`, stands on; null if none's there: nobody walks on a car */
  under(x: number, z: number, y: number): number | null {
    for (const s of this.near(x, z, 3.4, UNDER)) if (onCar(s, x, z, y)) return s.y;
    return null;
  }
  /** the parked cars whose middles are within `r` of (x, z), into `into` */
  near(x: number, z: number, r: number, into: CarSpot[]): CarSpot[] {
    into.length = 0;
    for (let a = Math.floor((x - r) / SQUARE); a <= Math.floor((x + r) / SQUARE); a++) for (let b = Math.floor((z - r) / SQUARE); b <= Math.floor((z + r) / SQUARE); b++) {
      for (const e of this.cells.get(cellKey((a + 0.5) * SQUARE, (b + 0.5) * SQUARE))?.entries ?? []) if (e.here && e.spot && (e.spot.x - x) ** 2 + (e.spot.z - z) ** 2 < r * r) into.push(e.spot);
    }
    return into;
  }

  /** One's being driven off: it's no longer here, nor solid, and its place stays empty. */
  take(s: CarSpot): boolean {
    const e = this.mine.get(s);
    if (!e) return false;
    e.gone = true; e.here = false;
    this.taken.add(placeKey(e.at));
    this.mine.delete(s);
    unparkCars(o => o === s);
    if (e.cell.body && this.solids) this.solid(e.cell);
    return true;
  }

  /** The one at (x, z) has been driven off by somebody else (playing online): its place is empty, now or once it's here. */
  gone(x: number, z: number): void {
    const at = { x, z }; this.taken.add(placeKey(at));
    for (const e of this.cells.get(cellKey(x, z))?.entries ?? []) if (placeKey(e.at) === placeKey(at)) { if (e.here && e.spot) this.take(e.spot); e.gone = true; }
    for (const t of this.tiles.values()) if (!t.in) for (const e of t.entries) if (placeKey(e.at) === placeKey(at)) e.gone = true;
  }

  dispose(): void { for (const k of [...this.tiles.keys()]) this.drop(k); }
}
