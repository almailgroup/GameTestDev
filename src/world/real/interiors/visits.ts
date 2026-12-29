/**
 * The people in the opened buildings (docs/interiors.md): what the crowd's director asks about real doors
 * (../../../playground/crowd/indoors.ts), answered from the buildings open now: which door is at a spot,
 * open it, and where somebody who's just in at it goes: to the shelves and the counter, a table, a seat in
 * the diwaniya, a place in a mosque's row, up the stairs of a block of flats; and the way there and back
 * between the furniture. Where nothing's open there's no answer, and they're simply gone inside.
 */
import type { Coming, Indoors, Inside, Leg, Visit } from "../../../playground/crowd/indoors";
import type { BuiltSpot, BuiltStorey } from "./build";
import { inRing, keyOf, type DoorInfo, type RealInteriors } from "./RealInteriors";
import { WalkGrid } from "./walk";

type P2 = [number, number];
/** whose inside: a building's key and which of its storeys (not the storey itself: let go and opened again, it's another, just like it) */
interface At { key: string; s: number }

const floorOf = (b: BuiltStorey): number => b.rooms[0]?.y0 ?? 0;

/** what somebody does in there: one kind of spot after another; the shares of a minute they're at each */
const DOES: Record<string, { at: string[][]; secs: [number, number][] }> = {
  shop: { at: [["browse"], ["browse"], ["counter"]], secs: [[5, 14], [4, 12], [4, 8]] },
  eat: { at: [["counter"], ["table", "seat"]], secs: [[4, 9], [40, 110]] },
  mosque: { at: [["prayer"]], secs: [[60, 150]] },
  home: { at: [["seat", "table"]], secs: [[40, 120]] },
  // (or, where there are none, whatever there is to work at: a bench, a rack)
  work: { at: [["desk", "seat"]], secs: [[40, 120]] },
};
/** and somebody with whoever's paying: the shelves, or a seat by theirs */
const WITH: Record<string, { at: string[][]; secs: [number, number][] }> = {
  shop: { at: [["browse"], ["browse"]], secs: [[5, 14], [5, 14]] },
  eat: { at: [["table", "seat"]], secs: [[40, 110]] },
};
/** how far out from a house's door its porch goes, m */
const PORCH = 1.9;
/** how long somebody with nowhere to sit or be served stands about, s; how near one another, m */
const STANDS: P2 = [7, 16], APART = 0.75;
/** rooms out of sight of the street */
const BACK = new Set<string>(["stock", "kitchen", "corridor", "ablution", "store", "passage", "pantry", "bath", "stairs", "laundry"]);
const AS: Record<string, string> = { baqala: "shop", coop: "shop", mall: "shop", souq: "shop", cafe: "eat", clinic: "home", school: "work" };

/**
 * The places in a prayer hall in the order they're taken: whoever's first in leads, alone before the mihrab;
 * then the row behind him from its middle out, shoulder to shoulder, and the next once that's full.
 */
export function inRows<T extends { x: number; z: number; yaw: number }>(l: T[]): T[] {
  if (!l.length) return l;
  const s = Math.sin(l[0]!.yaw), c = Math.cos(l[0]!.yaw), ahead = (q: T) => q.x * s + q.z * c, along = (q: T) => q.x * c - q.z * s;
  let front = -Infinity, mid = 0, n = 0;
  for (const q of l) front = Math.max(front, ahead(q));
  for (const q of l) { mid += along(q); n++; }
  mid /= n;
  const of = (q: T): number => { const row = Math.round((front - ahead(q)) / 1.2), off = Math.abs(along(q) - mid); return row === 0 ? (off < 0.5 ? -1 + off : 1e4 + off) : row * 100 + off; };
  const by = new Map(l.map(q => [q, of(q)]));
  return l.sort((a, b) => by.get(a)! - by.get(b)!);
}

export class Visits implements Indoors {
  private readonly grids = new WeakMap<BuiltStorey, WalkGrid>();
  /** the places somebody's at or on their way to, by where they are, and until when */
  private readonly taken = new Map<string, { x: number; y: number; z: number; until: number }>();

  /** `yard`: is it a clear walk in the open from a to b? (between the gate and the house); `now`: the clock, s (the people's own, so that a place isn't free again because the game's been paused) */
  constructor(private readonly rooms: RealInteriors, private readonly yard: (ax: number, az: number, bx: number, bz: number) => boolean, private readonly now: () => number) {}

  door(x: number, z: number, r: number): { x: number; z: number; nx: number; nz: number } | null {
    return this.rooms.doorsNear(x, z, r).find(d => d.kind !== "gate") ?? null;
  }
  open(x: number, z: number, y?: number): boolean {
    if (y !== undefined) return this.rooms.openAt(x, y, z, { x, z });
    const d = this.rooms.doorsNear(x, z, 1.7)[0];
    if (!d?.ready) return false;
    d.open();
    return true;
  }
  enter(x: number, z: number, front: P2, out = false): Inside | null {
    const l = this.doorsOn(x, z, front, out), d = l[0];
    if (!d?.ready) return null;
    for (const q of l) q.open();
    return { at: { key: keyOf(d.id), s: 0 } satisfies At };
  }
  /**
   * The doors on the way in at a place, from the step in front of it to (x, z) inside: the first one gone through,
   * and a house's own close behind its gate. (Not the nearest to (x, z): where the gate's a step from the front
   * door that's the house's.) `out`: opened by somebody inside.
   */
  private doorsOn(x: number, z: number, front?: P2, out = false): DoorInfo[] {
    if (front) {
      const [fx, fz] = front, by = out ? [x, z] : front, l: { d: DoorInfo; far: number }[] = [];
      for (const d of this.rooms.doorsNear(by[0]!, by[1]!, Math.hypot(x - fx, z - fz) + 1)) {
        const a = (fx - d.x) * d.nx + (fz - d.z) * d.nz, b = (x - d.x) * d.nx + (z - d.z) * d.nz;
        // (one they'd stop right before counts as well: it's to be open as they get there)
        if (a <= 0 || b >= (d.kind === "gate" ? 0 : 0.9) || b >= a) continue;
        const t = Math.min(1, a / (a - b)), side = (fx + (x - fx) * t - d.x) * d.nz - (fz + (z - fz) * t - d.z) * d.nx;
        if (Math.abs(side) < d.width / 2 + 0.4) l.push({ d, far: Math.hypot(d.x - fx, d.z - fz) });
      }
      l.sort((p, q) => p.far - q.far);
      if (l.length) return l.filter(q => keyOf(q.d.id) === keyOf(l[0]!.d.id)).map(q => q.d);
    }
    return this.rooms.doorsNear(x, z, 2).slice(0, 1);
  }
  private storey(v: Inside): BuiltStorey | null { const a = v.at as At; return this.rooms.storeyAt(a.key, a.s); }
  private grid(st: BuiltStorey): WalkGrid {
    let g = this.grids.get(st);
    if (!g) this.grids.set(st, g = new WalkGrid(st.walk));
    return g;
  }

  from(x: number, z: number, rnd: () => number, front?: P2): { x: number; y: number; z: number; visit: Visit } | null {
    const d = this.doorsOn(x, z, front)[0], st = d?.ready && d.kind !== "gate" ? this.rooms.storeyOfDoor(d.id) : null;
    if (!d || !st) return null;
    const g = this.grid(st), s = d.kind === "apartment" && !d.shop ? st.climb : null, key = keyOf(d.id), at: At = { key, s: 0 };
    if (s) {
      const w = g.way(s[0], s[1], x, z), down: Leg[] = [{ x: s[2], z: s[3] }, { x: s[0], z: s[1] }];
      if (!w) return null;
      for (const [a, b] of w) down.push({ x: a, z: b });
      // (out of their flat on the floor above, and down; that floor not there: from the half landing)
      const up = this.upstairs(key, st);
      if (up) return { x: up.home[0], y: floorOf(up.st), z: up.home[1], visit: { at, legs: [{ x: up.front[0], z: up.front[1], door: up.door }, ...up.way.slice(0, -1).reverse().map(([a, b]) => ({ x: a, z: b })), { x: s[6], z: s[7] }, { x: s[4], z: s[5] }, ...down] } };
      return { x: s[2], y: floorOf(st) + 2, z: s[3], visit: { at, legs: down.slice(1) } };
    }
    const w = this.back(st, g, x, z, rnd)?.reverse();
    return w ? { x: w[0]![0], y: floorOf(st), z: w[0]![1], visit: { at, legs: w.slice(1).map(([a, b]) => ({ x: a, z: b })) } } : null;
  }
  /** the way from (x, z) to a room at the back you can't see into from the street, if there's one to be got to */
  private back(st: BuiltStorey, g: WalkGrid, x: number, z: number, rnd: () => number): P2[] | null {
    const l: { x: number; z: number; by: number }[] = [], here = g.on(x, z);
    for (const r of st.rooms) {
      if (!BACK.has(r.kind)) continue;
      let cx = 0, cz = 0;
      const n = r.ring.length / 2;
      for (let k = 0; k < n; k++) { cx += r.ring[k * 2]! / n; cz += r.ring[k * 2 + 1]! / n; }
      if (here && Math.hypot(cx - x, cz - z) > 2 && g.on(cx, cz) === here) l.push({ x: cx, z: cz, by: rnd() });
    }
    l.sort((a, b) => a.by - b.by);
    for (const c of l) { const w = g.way(x, z, c.x, c.z), e = w?.[w.length - 1]; if (e && Math.hypot(e[0] - x, e[1] - z) > 2) return w; }
    return null;
  }

  /** the storey over a block's street floor, if it's open: one of its flats' own doors, the way to it from the top of the stairs, and just inside it */
  private upstairs(key: string, st: BuiltStorey): { st: BuiltStorey; way: P2[]; front: P2; door: [number, number, number]; home: P2 } | null {
    const up = this.rooms.storeyAt(key, st.s + 1), s = st.climb;
    if (!up || !s) return null;
    const g = this.grid(up), flats = up.doors.filter(d => !d.outer && d.leaf === "timber");
    for (let k = 0; k < flats.length; k++) {
      const d = flats[(this.turn + k) % flats.length]!, w = g.way(s[6], s[7], d.x + d.nx * 0.85, d.z + d.nz * 0.85), home: P2 = [d.x - d.nx * 0.95, d.z - d.nz * 0.95];
      if (!w || !g.clear(w[w.length - 1]!, home)) continue;
      this.turn++;
      return { st: up, way: w, front: w[w.length - 1]!, door: [d.x, d.z, d.y], home };
    }
    return null;
  }
  /** whose flat it is next */
  private turn = 0;

  further(v: Visit): Leg[] | null {
    const a = v.at as At, st = this.storey(v), s = st?.climb, up = st && !v.home ? this.upstairs(a.key, st) : null;
    if (!s || !up) return null;
    v.at = { key: a.key, s: a.s + 1 } satisfies At; v.home = true;
    return [{ x: s[4], z: s[5] }, { x: s[6], z: s[7] }, ...up.way.map(([p, q]) => ({ x: p, z: q })), { x: up.home[0], z: up.home[1], door: up.door }];
  }

  clear(v: Inside, y: number, ax: number, az: number, bx: number, bz: number): boolean {
    const st = this.storey(v);
    if (!st) return false;
    const up = y - floorOf(st);
    // (between the furniture; or out in the yard)
    return (Math.abs(up) < 0.4 && this.grid(st).clear([ax, az], [bx, bz])) || (up < 0.1 && up > -1.2 && this.yard(ax, az, bx, bz));
  }

  round(v: Inside, y: number, ax: number, az: number, bx: number, bz: number, ox: number, oz: number, r: number): P2[] | null {
    const st = this.storey(v);
    if (!st || Math.abs(y - floorOf(st)) > 0.4 || Math.hypot(bx - ox, bz - oz) < r) return null;
    const w = this.grid(st).round(ax, az, bx, bz, ox, oz, r), e = w?.[w.length - 1];
    return w && Math.hypot(w[0]![0] - ax, w[0]![1] - az) < 0.4 && Math.hypot(e![0] - bx, e![1] - bz) < 0.4 ? w : null;
  }

  floor(x: number, z: number, front: P2): number | null {
    const d = this.doorsOn(x, z, front)[0], st = d?.ready ? this.rooms.storeyOfDoor(d.id) : null;
    return st && st.rooms.some(r => inRing(x, z, r.ring)) ? floorOf(st) : null;
  }

  visit(x: number, z: number, what: string | null, rnd: () => number, how: Coming = {}): Visit | null {
    const l = this.doorsOn(x, z, how.front);
    let d = l[0], from: P2 = [x, z];
    if (!d) return null;
    const legs: Leg[] = [], back: Leg[] = [];
    if (d.kind === "gate") {
      // across the yard to the house's own door
      const own = keyOf(d.id), h = this.rooms.doorsNear(x, z, 40).find(q => q.kind !== "gate" && keyOf(q.id) === own);
      if (!h) return null;
      const out: P2 = [h.x + h.nx * 0.95, h.z + h.nz * 0.95], inn: P2 = [h.x - h.nx * 1.0, h.z - h.nz * 1.0], step = (x - h.x) * h.nx + (z - h.z) * h.nz;
      // (as far as the front step: the porch's roof over the door makes a building's inside of it, on the map of what's solid)
      if (step > PORCH && !this.yard(x, z, h.x + h.nx * PORCH, h.z + h.nz * PORCH)) return null;
      // (the gate a step from the house: they're on the front step already, or in at its door)
      const near = step < 1.2;
      if (!near) legs.push({ x: out[0], z: out[1] });
      legs.push({ x: inn[0], z: inn[1], door: [h.x, h.z] });
      // (a house that's still shut, and you can see its yard: in at its door, as at any that's shut)
      if (!d.ready) return { at: { key: own, s: 0 } satisfies At, legs, gone: true };
      back.push({ x: inn[0], z: inn[1] });
      if (near) back.push({ x, z, door: [h.x, h.z] }); else back.push({ x: out[0], z: out[1], door: [h.x, h.z] }, { x, z });
      from = inn; d = h;
    }
    if (!d.ready) return null;
    const st = this.rooms.storeyOfDoor(d.id), at: At = { key: keyOf(d.id), s: 0 };
    if (!st) return null;
    const g = this.grid(st), t = this.now();
    // (a block of flats: up the stairs)
    if (d.kind === "apartment" && !d.shop) {
      const s = st.climb, w = s ? g.way(from[0], from[1], s[0]!, s[1]!) : null;
      if (!s || !w) return null;
      return { at, legs: [...legs, ...w.map(([a, b]) => ({ x: a, z: b })), { x: s[2]!, z: s[3]! }], gone: true };
    }
    // (on through a room at the back, out of sight)
    if (how.aside) {
      const w = this.back(st, g, from[0], from[1], rnd);
      return w && { at, legs: [...legs, ...w.map(([a, b]) => ({ x: a, z: b }))], gone: true };
    }
    const as = AS[what ?? "shop"] ?? what ?? "shop", does = (how.beside && WITH[as]) || (DOES[as] ?? DOES.shop!), room = d.shop ? st.rooms.find(r => r.shop && inRing(from[0], from[1], r.ring)) : null;
    for (const [k, q] of this.taken) if (q.until < t) this.taken.delete(k);
    let some = 0, on = from, ends = t, last: P2[] = [];
    const go = (w: P2[], stop: Leg["stop"]): void => { w.forEach(([wx, wz], i) => legs.push(i < w.length - 1 ? { x: wx, z: wz } : { x: wx, z: wz, stop })); on = w[w.length - 1]!; last = w; some++; };
    const keep = (s: { x: number; y: number; z: number }, secs: number): void => { ends += secs + (how.beside ? 85 : 25); this.taken.set(place(s), { x: s.x, y: s.y, z: s.z, until: ends }); };
    // (in this shop, not the one next door; not in the stockroom: that's for whoever works there; and only what can be got to)
    const before = (s: BuiltSpot): P2 => { const f = SITS.has(s.kind) ? 0.55 : 0; return [s.x + Math.sin(s.yaw) * f, s.z + Math.cos(s.yaw) * f]; };
    const here = g.on(from[0], from[1]), spots = st.spots.filter(s => s.room !== "stock" && s.room !== "store" && s.kind !== "till" && (s.kind !== "work" || does === DOES.work) && s.kind !== "bed" && s.kind !== "tap" && (!room || inRing(s.x, s.z, room.ring)));
    does.at.forEach((kinds, k) => {
      const by = how.beside, gone: BuiltSpot[] = [];
      // (nothing of the kind, and nothing else done there: anything will do)
      for (const of of k === does.at.length - 1 && !some ? [kinds, null] : [kinds]) {
        const any = spots.filter(s => (!of || of.includes(s.kind)) && !gone.includes(s));
        // (beside whoever they're with, if they're with somebody)
        if (by) any.sort((a, b) => Math.hypot(a.x - by[0], a.z - by[1]) - Math.hypot(b.x - by[0], b.z - by[1]));
        // (at a prayer: side by side, in rows)
        const rows = does === DOES.mosque && !!how.secs;
        if (rows) inRows(any);
        // (looked at one by one, as they come up: a mosque has hundreds, and its rows fill from the front, as they're listed)
        for (let tries = 0; tries < 3 && any.length;) {
          const s = any.splice(by || rows ? 0 : Math.floor(rnd() * (does === DOES.mosque ? Math.min(any.length, 12) : any.length)), 1)[0]!;
          gone.push(s);
          const [px, pz] = before(s);
          if (this.taken.has(place(s)) || g.on(px, pz) !== here) continue;
          tries++;
          const w = g.way(on[0], on[1], px, pz);
          if (!w) continue;
          const [a, b] = does.secs[k]!, secs = how.secs ?? a + rnd() * (b - a);
          go(w, { yaw: s.yaw, secs, ...(SITS.has(s.kind) ? { seat: [s.x, s.z] as P2 } : {}), still: s.kind === "prayer" });
          keep(s, secs);
          spots.splice(spots.indexOf(s), 1);
          return;
        }
      }
    });
    if (!some) {
      // (every place taken, or none to be had: on their feet a while, behind whoever's at the counter or wherever there's room)
      const s = this.stands(st, g, from, room?.ring ?? st.rooms.find(r => inRing(from[0], from[1], r.ring))?.ring, rnd), w = s && g.way(from[0], from[1], s.x, s.z);
      if (!s || !w) return null;
      // (at prayers: standing with the rest)
      const row = does === DOES.mosque ? st.spots.find(q => q.kind === "prayer") : undefined, [a, b] = row ? does.secs[0]! : STANDS, secs = (row && how.secs) || a + rnd() * (b - a);
      go(w, { yaw: row?.yaw ?? s.yaw, secs, still: !!row });
      keep({ x: s.x, y: floorOf(st), z: s.z }, secs);
    }
    // (one thing to do there: back the way they came)
    const home = some === 1 ? last.slice(0, -1).reverse() : g.way(on[0], on[1], from[0], from[1]);
    if (home) for (const [a, b] of home) legs.push({ x: a, z: b });
    legs.push(...back);
    return { at, legs };
  }
  /** somewhere in a room to stand about, out of the doorway and an arm's length from anybody: in line for the counter, or anywhere */
  private stands(st: BuiltStorey, g: WalkGrid, from: P2, ring: Float32Array | undefined, rnd: () => number): { x: number; z: number; yaw: number } | null {
    if (!ring) return null;
    const y = floorOf(st), part = g.on(from[0], from[1]), here = st.spots.filter(s => s.kind === "counter" && inRing(s.x, s.z, ring)), l: { x: number; z: number; yaw: number }[] = [];
    for (const c of here) for (let k = 1; k <= 3; k++) l.push({ x: c.x - Math.sin(c.yaw) * 0.85 * k, z: c.z - Math.cos(c.yaw) * 0.85 * k, yaw: c.yaw });
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < ring.length; k += 2) { x0 = Math.min(x0, ring[k]!); x1 = Math.max(x1, ring[k]!); z0 = Math.min(z0, ring[k + 1]!); z1 = Math.max(z1, ring[k + 1]!); }
    for (let k = 0; k < 24; k++) { const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), c = here[0]; l.push({ x, z, yaw: c ? Math.atan2(c.x - x, c.z - z) : rnd() * Math.PI * 2 }); }
    return l.find(s => Math.hypot(s.x - from[0], s.z - from[1]) > 1.1 && inRing(s.x, s.z, ring) && g.roomy(s.x, s.z, 0.25) && g.on(s.x, s.z) === part && ![...this.taken.values()].some(q => Math.abs(q.y - y) < 1 && Math.hypot(q.x - s.x, q.z - s.z) < APART)) ?? null;
  }

  there(v: Inside, x?: number, z?: number): boolean {
    const st = this.storey(v);
    // (one of the shops of a long parade that aren't open just now: there's nothing in there)
    return !!st && !(st.part && x !== undefined && !this.grid(st).on(x, z!) && !st.rooms.some(r => inRing(x, z!, r.ring)));
  }
}

const SITS = new Set<string>(["seat", "table", "desk"]);
/** a place by where it is: the same one, however often its building's been opened */
const place = (s: { x: number; y: number; z: number }): string => `${Math.round(s.x * 10)},${Math.round(s.y * 2)},${Math.round(s.z * 10)}`;
