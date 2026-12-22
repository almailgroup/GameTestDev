/**
 * The people in the opened buildings (docs/interiors.md): what the crowd's director asks about real doors
 * (../../../playground/crowd/indoors.ts), answered from the buildings open now: which door is at a spot,
 * open it, and where somebody who's just in at it goes: to the shelves and the counter, a table, a seat in
 * the diwaniya, a place in a mosque's row, up the stairs of a block of flats; and the way there and back
 * between the furniture. Where nothing's open there's no answer, and they're simply gone inside.
 */
import type { Indoors, Leg, Visit } from "../../../playground/crowd/indoors";
import type { BuiltSpot, BuiltStorey } from "./build";
import type { DoorInfo, RealInteriors } from "./RealInteriors";
import { WalkGrid } from "./walk";

type P2 = [number, number];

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
/** how far out from a house's door its porch goes, m */
const PORCH = 1.9;
/** rooms out of sight of the street */
const BACK = new Set<string>(["stock", "kitchen", "corridor", "ablution", "store", "passage", "pantry", "bath", "stairs", "laundry"]);
const AS: Record<string, string> = { baqala: "shop", coop: "shop", mall: "shop", souq: "shop", cafe: "eat", clinic: "home", school: "work" };

export class Visits implements Indoors {
  private readonly grids = new WeakMap<BuiltStorey, WalkGrid>();
  /** spots somebody's at or on their way to, and until when */
  private readonly taken = new Map<BuiltSpot, number>();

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
  private grid(st: BuiltStorey): WalkGrid {
    let g = this.grids.get(st);
    if (!g) this.grids.set(st, g = new WalkGrid(st.walk));
    return g;
  }

  from(x: number, z: number, rnd: () => number): { x: number; y: number; z: number; visit: Visit } | null {
    const d = this.rooms.doorsNear(x, z, 2)[0], st = d?.ready && d.kind !== "gate" ? this.rooms.storeyOfDoor(d.id) : null;
    if (!d || !st) return null;
    const g = this.grid(st), s = d.kind === "apartment" && !d.shop ? st.climb : null;
    if (s) {
      const w = g.way(s[0], s[1], x, z), down: Leg[] = [{ x: s[2], z: s[3] }, { x: s[0], z: s[1] }];
      if (!w) return null;
      for (const [a, b] of w) down.push({ x: a, z: b });
      // (out of their flat on the floor above, and down; that floor not there: from the half landing)
      const up = this.upstairs(st);
      if (up) return { x: up.home[0], y: floorOf(up.st), z: up.home[1], visit: { at: st, legs: [{ x: up.front[0], z: up.front[1], door: up.door }, ...up.way.slice(0, -1).reverse().map(([a, b]) => ({ x: a, z: b })), { x: s[6], z: s[7] }, { x: s[4], z: s[5] }, ...down] } };
      return { x: s[2], y: floorOf(st) + 2, z: s[3], visit: { at: st, legs: down.slice(1) } };
    }
    // (from a room at the back you can't see into from the street)
    const back = st.rooms.filter(r => BACK.has(r.kind)).map(r => ({ r, by: rnd() })).sort((a, b) => a.by - b.by);
    for (const { r } of back.slice(0, 4)) {
      let cx = 0, cz = 0;
      const n = r.ring.length / 2;
      for (let k = 0; k < n; k++) { cx += r.ring[k * 2]! / n; cz += r.ring[k * 2 + 1]! / n; }
      const w = g.way(cx, cz, x, z);
      if (w && Math.hypot(w[0]![0] - x, w[0]![1] - z) > 2) return { x: w[0]![0], y: floorOf(st), z: w[0]![1], visit: { at: st, legs: w.slice(1).map(([a, b]) => ({ x: a, z: b })) } };
    }
    return null;
  }

  /** the storey over a block's street floor, if it's open: one of its flats' own doors, the way to it from the top of the stairs, and just inside it */
  private upstairs(st: BuiltStorey): { st: BuiltStorey; way: P2[]; front: P2; door: [number, number, number]; home: P2 } | null {
    const up = this.rooms.above(st), s = st.climb;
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
    const st = v.at as BuiltStorey, s = st.climb, up = v.home ? null : this.upstairs(st);
    if (!s || !up) return null;
    v.at = up.st; v.home = true;
    return [{ x: s[4], z: s[5] }, { x: s[6], z: s[7] }, ...up.way.map(([a, b]) => ({ x: a, z: b })), { x: up.home[0], z: up.home[1], door: up.door }];
  }

  clear(v: Visit, y: number, ax: number, az: number, bx: number, bz: number): boolean {
    const st = v.at as BuiltStorey, up = y - floorOf(st);
    // (between the furniture; or out in the yard)
    return (Math.abs(up) < 0.4 && this.grid(st).clear([ax, az], [bx, bz])) || (up < 0.1 && up > -1.2 && this.yard(ax, az, bx, bz));
  }

  round(v: Visit, y: number, ax: number, az: number, bx: number, bz: number, ox: number, oz: number, r: number): P2[] | null {
    const st = v.at as BuiltStorey;
    if (Math.abs(y - floorOf(st)) > 0.4 || Math.hypot(bx - ox, bz - oz) < r) return null;
    const w = this.grid(st).round(ax, az, bx, bz, ox, oz, r), e = w?.[w.length - 1];
    return w && Math.hypot(w[0]![0] - ax, w[0]![1] - az) < 0.4 && Math.hypot(e![0] - bx, e![1] - bz) < 0.4 ? w : null;
  }

  visit(x: number, z: number, what: string | null, rnd: () => number): Visit | null {
    const near = this.rooms.doorsNear(x, z, 2);
    let d: DoorInfo | undefined = near[0];
    if (!d?.ready) return null;
    const legs: Leg[] = [], back: Leg[] = [];
    let from: P2 = [x, z];
    if (d.kind === "gate") {
      // across the yard to the house's own door
      const own = d.id.slice(0, d.id.lastIndexOf("_") + 1), h = this.rooms.doorsNear(x, z, 40).find(q => q.kind !== "gate" && q.id.startsWith(own));
      if (!h) return null;
      const out: P2 = [h.x + h.nx * 0.95, h.z + h.nz * 0.95], inn: P2 = [h.x - h.nx * 1.0, h.z - h.nz * 1.0], step = (x - h.x) * h.nx + (z - h.z) * h.nz;
      // (as far as the front step: the porch's roof over the door makes a building's inside of it, on the map of what's solid)
      if (step > PORCH && !this.yard(x, z, h.x + h.nx * PORCH, h.z + h.nz * PORCH)) return null;
      legs.push({ x: out[0], z: out[1] }, { x: inn[0], z: inn[1], door: [h.x, h.z] });
      back.push({ x: inn[0], z: inn[1] }, { x: out[0], z: out[1], door: [h.x, h.z] }, { x, z });
      from = inn; d = h;
    }
    const st = this.rooms.storeyOfDoor(d.id);
    if (!st) return null;
    const g = this.grid(st);
    // (a block of flats: up the stairs)
    if (d.kind === "apartment" && !d.shop) {
      const s = st.climb, w = s ? g.way(from[0], from[1], s[0]!, s[1]!) : null;
      if (!s || !w) return null;
      return { at: st, legs: [...legs, ...w.map(([a, b]) => ({ x: a, z: b })), { x: s[2]!, z: s[3]! }], gone: true };
    }
    const t = this.now(), does = DOES[AS[what ?? "shop"] ?? what ?? "shop"] ?? DOES.shop!;
    for (const [s, until] of this.taken) if (until < t) this.taken.delete(s);
    let some = 0, at = from, ends = t, last: P2[] = [];
    // (not in the stockroom: that's for whoever works there)
    const spots = st.spots.filter(s => s.room !== "stock" && s.room !== "store" && s.kind !== "till" && (s.kind !== "work" || does === DOES.work) && s.kind !== "bed" && s.kind !== "tap");
    does.at.forEach((kinds, k) => {
      const free = spots.filter(s => !this.taken.has(s)), any = free.filter(s => kinds.includes(s.kind));
      for (let tries = 0; tries < 8; tries++) {
        // (nothing of the kind that can be got to, and nothing else done there: anything will do)
        if (!any.length && k === does.at.length - 1 && !some) any.push(...free.splice(0).filter(s => !kinds.includes(s.kind)));
        if (!any.length) break;
        // (a mosque fills from the front: the rows are listed so)
        const n = does === DOES.mosque ? Math.floor(rnd() * Math.min(any.length, 12)) : Math.floor(rnd() * any.length), s = any.splice(n, 1)[0]!;
        const sits = s.kind === "seat" || s.kind === "table" || s.kind === "desk", f = sits ? 0.55 : 0, px = s.x + Math.sin(s.yaw) * f, pz = s.z + Math.cos(s.yaw) * f, w = g.way(at[0], at[1], px, pz);
        if (!w) continue;
        const [a, b] = does.secs[k]!, secs = a + rnd() * (b - a);
        w.forEach(([wx, wz], i) => legs.push(i < w.length - 1 ? { x: wx, z: wz } : { x: wx, z: wz, stop: { yaw: s.yaw, secs, ...(sits ? { seat: [s.x, s.z] as P2 } : {}), still: s.kind === "prayer" } }));
        ends += secs + 25;
        this.taken.set(s, ends);
        at = w[w.length - 1]!; last = w; some++;
        return;
      }
    });
    if (!some) return null;
    // (one thing to do there: back the way they came)
    const home = some === 1 ? last.slice(0, -1).reverse() : g.way(at[0], at[1], from[0], from[1]);
    if (home) for (const [a, b] of home) legs.push({ x: a, z: b });
    legs.push(...back);
    return { at: st, legs };
  }

  there(v: Visit): boolean { return this.rooms.isOpen(v.at as BuiltStorey); }
}
