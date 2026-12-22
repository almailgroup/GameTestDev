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

type P2 = [number, number];

/** half a person's width, and a bit; the grid's cells, m */
const WIDE = 0.24, CELL = 0.2;

/** where there's room to walk on a storey, and ways across it */
export class WalkGrid {
  private readonly x0: number;
  private readonly z0: number;
  private readonly n: number;
  private readonly h: number;
  private readonly c: number;
  private readonly free: Uint8Array;

  constructor(b: BuiltStorey) {
    const Y = floorOf(b);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const rooms = b.rooms.filter(r => r.kind !== "lift");
    for (const { ring: r } of rooms) for (let k = 0; k < r.length; k += 2) { x0 = Math.min(x0, r[k]!); x1 = Math.max(x1, r[k]!); z0 = Math.min(z0, r[k + 1]!); z1 = Math.max(z1, r[k + 1]!); }
    // (a mosque's hall in bigger squares)
    const c = this.c = Math.max(CELL, Math.sqrt((x1 - x0) * (z1 - z0) / 40000)), n = this.n = Math.ceil((x1 - x0) / c) + 2, h = this.h = Math.ceil((z1 - z0) / c) + 2;
    this.x0 = x0 - c; this.z0 = z0 - c;
    const f = this.free = new Uint8Array(n * h);
    // in a room, or in the thickness of a wall beside one (the walls themselves come out below: what's left is the doorways)
    for (const { ring: r } of rooms) {
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (let k = 0; k < r.length; k += 2) { a0 = Math.min(a0, r[k]!); a1 = Math.max(a1, r[k]!); b0 = Math.min(b0, r[k + 1]!); b1 = Math.max(b1, r[k + 1]!); }
      for (let j = Math.max(0, this.j(b0 - 0.2)); j <= Math.min(h - 1, this.j(b1 + 0.2)); j++) for (let i = Math.max(0, this.i(a0 - 0.2)); i <= Math.min(n - 1, this.i(a1 + 0.2)); i++) {
        if (!f[j * n + i] && by(this.x(i), this.z(j), r, 0.2)) f[j * n + i] = 1;
      }
    }
    for (const B of [b.boxes, b.things]) for (let q = 0; q < B.length; q += 7) {
      if (B[q + 1]! + B[q + 4]! < Y + 0.3 || B[q + 1]! - B[q + 4]! > Y + 1.8) continue;
      const cs = Math.cos(B[q + 6]!), sn = Math.sin(B[q + 6]!), hx = B[q + 3]! + WIDE, hz = B[q + 5]! + WIDE, ex = Math.abs(cs) * hx + Math.abs(sn) * hz, ez = Math.abs(sn) * hx + Math.abs(cs) * hz;
      for (let j = Math.max(0, this.j(B[q + 2]! - ez)); j <= Math.min(h - 1, this.j(B[q + 2]! + ez)); j++) for (let i = Math.max(0, this.i(B[q]! - ex)); i <= Math.min(n - 1, this.i(B[q]! + ex)); i++) {
        const dx = this.x(i) - B[q]!, dz = this.z(j) - B[q + 2]!;
        if (Math.abs(dx * cs - dz * sn) < hx && Math.abs(dx * sn + dz * cs) < hz) f[j * n + i] = 0;
      }
    }
  }
  private i(x: number): number { return Math.floor((x - this.x0) / this.c); }
  private j(z: number): number { return Math.floor((z - this.z0) / this.c); }
  private x(i: number): number { return this.x0 + (i + 0.5) * this.c; }
  private z(j: number): number { return this.z0 + (j + 0.5) * this.c; }

  /** the free square nearest (x, z), within `r` m (−1: none) */
  private near(x: number, z: number, r: number): number {
    const i0 = this.i(x), j0 = this.j(z), m = Math.ceil(r / this.c);
    let best = -1, d = r;
    for (let j = Math.max(0, j0 - m); j <= Math.min(this.h - 1, j0 + m); j++) for (let i = Math.max(0, i0 - m); i <= Math.min(this.n - 1, i0 + m); i++) {
      if (!this.free[j * this.n + i]) continue;
      const l = Math.hypot(this.x(i) - x, this.z(j) - z);
      if (l < d) { d = l; best = j * this.n + i; }
    }
    return best;
  }

  /** the way from a to b (where it starts, its corners, b's own nearest spot the last), or null */
  way(ax: number, az: number, bx: number, bz: number): P2[] | null {
    const n = this.n, a = this.near(ax, az, 0.7), b = this.near(bx, bz, 0.7);
    if (a < 0 || b < 0) return null;
    const from = new Int32Array(n * this.h).fill(-2), q = [b];
    from[b] = -1;
    // (from the far end, so following it back runs the right way)
    for (let e = 0; e < q.length && from[a] === -2; e++) {
      const k = q[e]!, i = k % n;
      for (const [d, side] of [[1, 1], [-1, -1], [n, 0], [-n, 0], [n + 1, 1], [n - 1, -1], [1 - n, 1], [-n - 1, -1]] as const) {
        const t = k + d;
        if (t < 0 || t >= from.length || i + side < 0 || i + side >= n || from[t] !== -2 || !this.free[t]) continue;
        // (not between two corners)
        if (side && d !== side && (!this.free[k + side] || !this.free[t - side])) continue;
        from[t] = k; q.push(t);
      }
    }
    if (from[a] === -2) return null;
    const cells: P2[] = [];
    for (let k = a; k >= 0; k = from[k]!) cells.push([this.x(k % n), this.z(Math.floor(k / n))]);
    // straight on wherever there's nothing in the way
    const out: P2[] = [cells[0]!];
    for (let k = 0; k < cells.length - 1;) { let t = Math.min(cells.length - 1, k + 60); while (t > k + 1 && !this.clear(cells[k]!, cells[t]!)) t = t - k > 8 ? k + Math.floor((t - k) * 0.7) : t - 1; out.push(cells[t]!); k = t; }
    return out;
  }
  private clear(a: P2, b: P2): boolean {
    const m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (this.c * 0.45)));
    for (let k = 1; k < m; k++) if (!this.free[this.j(a[1] + (b[1] - a[1]) * k / m) * this.n + this.i(a[0] + (b[0] - a[0]) * k / m)]) return false;
    return true;
  }
}

const floorOf = (b: BuiltStorey): number => b.rooms[0]?.y0 ?? 0;

/** in an outline, or within `r` of it */
function by(x: number, z: number, o: Float32Array, r: number): boolean {
  let c = false, d = Infinity;
  for (let k = 0, n = o.length, m = n - 2; k < n; m = k, k += 2) {
    const ax = o[m]!, az = o[m + 1]!, bx = o[k]!, bz = o[k + 1]!;
    if ((bz > z) !== (az > z) && x < bx + ((z - bz) * (ax - bx)) / (az - bz)) c = !c;
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2);
  }
  return c || d < r * r;
}

/** what somebody does in there: one kind of spot after another; the shares of a minute they're at each */
const DOES: Record<string, { at: string[][]; secs: [number, number][] }> = {
  shop: { at: [["browse"], ["browse"], ["counter"]], secs: [[5, 14], [4, 12], [4, 8]] },
  eat: { at: [["counter"], ["table", "seat"]], secs: [[4, 9], [40, 110]] },
  mosque: { at: [["prayer"]], secs: [[60, 150]] },
  home: { at: [["seat", "table"]], secs: [[40, 120]] },
  work: { at: [["desk", "seat"]], secs: [[40, 120]] },
};
/** rooms out of sight of the street */
const BACK = new Set<string>(["stock", "kitchen", "corridor", "ablution", "store", "passage", "pantry", "bath", "stairs", "laundry"]);
const AS: Record<string, string> = { baqala: "shop", coop: "shop", mall: "shop", souq: "shop", cafe: "eat", clinic: "home", school: "work" };

export class Visits implements Indoors {
  private readonly grids = new WeakMap<BuiltStorey, WalkGrid>();
  /** spots somebody's at or on their way to, and until when */
  private readonly taken = new Map<BuiltSpot, number>();

  /** `clear`: is it a clear walk in the open from a to b? (a yard, between the gate and the house); `now`: the clock, s */
  constructor(private readonly rooms: RealInteriors, private readonly clear: (ax: number, az: number, bx: number, bz: number) => boolean, private readonly now: () => number = () => performance.now() / 1000) {}

  door(x: number, z: number, r: number): { x: number; z: number; nx: number; nz: number } | null {
    return this.rooms.doorsNear(x, z, r).find(d => d.kind !== "gate") ?? null;
  }
  open(x: number, z: number): boolean {
    const d = this.rooms.doorsNear(x, z, 1.7)[0];
    if (!d?.ready) return false;
    d.open();
    return true;
  }
  private grid(st: BuiltStorey): WalkGrid {
    let g = this.grids.get(st);
    if (!g) this.grids.set(st, g = new WalkGrid(st));
    return g;
  }

  from(x: number, z: number, rnd: () => number): { x: number; y: number; z: number; visit: Visit } | null {
    const d = this.rooms.doorsNear(x, z, 2)[0], st = d?.ready && d.kind !== "gate" ? this.rooms.storeyOfDoor(d.id) : null;
    if (!d || !st) return null;
    const g = this.grid(st), s = d.kind === "apartment" && !d.shop ? st.climb : null;
    if (s) { const w = g.way(s[0], s[1], x, z); return w ? { x: s[2], y: floorOf(st) + 2, z: s[3], visit: { at: st, legs: [{ x: s[0], z: s[1] }, ...w.map(([a, b]) => ({ x: a, z: b }))] } } : null; }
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
      const out: P2 = [h.x + h.nx * 0.95, h.z + h.nz * 0.95], inn: P2 = [h.x - h.nx * 1.0, h.z - h.nz * 1.0];
      if (!this.clear(x, z, out[0], out[1])) return null;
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
    let some = false, at = from, ends = t;
    // (not in the stockroom: that's for whoever works there)
    const spots = st.spots.filter(s => s.room !== "stock" && s.room !== "store" && s.kind !== "till" && s.kind !== "work" && s.kind !== "bed" && s.kind !== "tap");
    does.at.forEach((kinds, k) => {
      const l = spots.filter(s => kinds.includes(s.kind) && !this.taken.has(s)), any = l.length ? l : k === does.at.length - 1 && !some ? spots.filter(s => !this.taken.has(s)) : [];
      for (let tries = 0; tries < 6 && any.length; tries++) {
        // (a mosque fills from the front: the rows are listed so)
        const n = does === DOES.mosque ? Math.floor(rnd() * Math.min(any.length, 12)) : Math.floor(rnd() * any.length), s = any.splice(n, 1)[0]!;
        const sits = s.kind === "seat" || s.kind === "table" || s.kind === "desk", f = sits ? 0.55 : 0, px = s.x + Math.sin(s.yaw) * f, pz = s.z + Math.cos(s.yaw) * f, w = g.way(at[0], at[1], px, pz);
        if (!w) continue;
        const [a, b] = does.secs[k]!, secs = a + rnd() * (b - a);
        w.forEach(([wx, wz], i) => legs.push(i < w.length - 1 ? { x: wx, z: wz } : { x: wx, z: wz, stop: { yaw: s.yaw, secs, ...(sits ? { seat: [s.x, s.z] as P2 } : {}), still: s.kind === "prayer" } }));
        ends += secs + 25;
        this.taken.set(s, ends);
        at = w[w.length - 1]!; some = true;
        return;
      }
    });
    if (!some) return null;
    const home = g.way(at[0], at[1], from[0], from[1]);
    if (home) for (const [a, b] of home) legs.push({ x: a, z: b });
    legs.push(...back);
    return { at: st, legs };
  }

  there(v: Visit): boolean { return this.rooms.isOpen(v.at as BuiltStorey); }
}
