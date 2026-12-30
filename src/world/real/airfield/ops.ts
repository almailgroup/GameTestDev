/**
 * Kuwait International's planes at work: parked at their stands, pushed back, taxiing out along the
 * painted lines (routes.json, built by tools/kuwait/build_planes.py), holding short, taking off from
 * 33R and climbing away; coming down the glide path to 33L, flaring, braking, turning off and taxiing
 * in to a stand. No drawing in here (Planes.ts does that): only where each one is, and how it sits.
 *
 * On the ground a plane goes as a real one does: its nose wheel along the line, its main wheels drawn
 * after it (and pushed back the other way about, the main wheels leading). Every speed eases in and out.
 * Nobody meets head on: a plane doesn't start, nor another begin its approach, till no other's way runs
 * against its own; and one that comes up behind another waits behind it.
 */
import ROUTES from "./routes.json";
import { AIRFIELD } from "./data";
import { FLIES, TYPES, type Airline, type PlaneType, type TypeId, paintIndex, PAINTS, placeOf, type Place } from "./fleet";
export { placeOf, type Place } from "./fleet";

/** whose stands they are, by the first figure of their names (one figure alone, and the eighties: Terminal 1's), and how often each airline's met there */
const SHARE: Record<Place, Partial<Record<Airline, number>>> = {
  t1: { emirates: 0.24, qatar: 0.2, etihad: 0.16, saudia: 0.18, turkish: 0.12, indigo: 0.1 },
  t2: { kuwait: 0.42, emirates: 0.15, qatar: 0.14, etihad: 0.09, saudia: 0.12, turkish: 0.08 },
  t4: { kuwait: 1 }, t5: { jazeera: 1 }, cargo: { fedex: 0.5, dhl: 0.5 },
};
const kinds = new Map<string, { a: Airline; t: TypeId; n: number }[]>();
/** what may stand there: whose, which, and how often (a small one seldom where there's room for a big one; the one stand the widest fits is as often as not its own) */
export function fits(st: Stand): readonly { a: Airline; t: TypeId; n: number }[] {
  let got = kinds.get(st.name); if (got) return got;
  got = [];
  for (const [a, n] of Object.entries(SHARE[placeOf(st.name)]) as [Airline, number][]) for (const [t, m] of Object.entries(FLIES[a]) as [TypeId, number][]) {
    const { size } = TYPES[t]; if (size[0] <= st.len && size[1] <= st.span) got.push({ a, t, n: n * m * (st.span - size[1] > 20 ? 0.5 : 1) * (size[1] > 70 ? 25 : 1) });
  }
  kinds.set(st.name, got); return got;
}

export type Stage = "parked" | "push" | "start" | "out" | "roll" | "climb" | "approach" | "rollout" | "in" | "yours" | "gone";
export interface Plane {
  id: number; airline: Airline; type: TypeId; stage: Stage; stand: number;
  /** the ground under its main wheels, or that point in the air; which way its nose points (0: +z), nose up, right wing down */
  x: number; y: number; z: number; yaw: number; pitch: number; roll: number;
  /** m/s along; and what it's doing: gear 1 down, flaps 0 … 1, the engines' 0 … 1, brakes' and reverse's 0 … 1 */
  speed: number; gear: number; flaps: number; thrust: number; brake: number;
  /** elevator and rudder, -1 … 1 */
  elevator: number; rudder: number;
  /** its red beacon, its white flashes, its landing lights */
  beacon: boolean; strobe: boolean; landing: boolean;
  /** seconds since its wheels met the runway (big when they haven't) */
  touched: number;
}
interface Moving extends Plane {
  t: PlaneType; way: Way | null; s: number; nx: number; nz: number; acc: number; wait: number; clear: number; look: number; /** seconds stood waiting for somebody */ still: number;
  /** how long it's been ready to go, s; and has its turn come? */ over: number; called: boolean;
  /** runway and air: metres along the runway from its threshold, metres to its side, the climb's angle, the turn's */
  d: number; side: number; vy: number; bank: number; turn: number; rot: number; hold: number;
}

// ---- the ways ------------------------------------------------------------------------------------------
/** A line to go along: its points, how far along each is, and how fast it may be taken there. */
export class Way {
  readonly x: Float32Array; readonly z: Float32Array; readonly s: Float32Array; readonly length: number;
  private _v: Float32Array | null = null;
  constructor(p: ArrayLike<number>, private readonly most: number, private readonly end: number, private readonly side = 0.6) {
    const n = p.length / 2, x = this.x = new Float32Array(n), z = this.z = new Float32Array(n), s = this.s = new Float32Array(n);
    for (let i = 0; i < n; i++) { x[i] = p[i * 2]!; z[i] = p[i * 2 + 1]!; if (i) s[i] = s[i - 1]! + Math.hypot(x[i]! - x[i - 1]!, z[i]! - z[i - 1]!); }
    this.length = s[n - 1]!;
  }
  /** how fast it may be gone along, at each of its points (worked out when it's first gone along: all of them at once was a pause) */
  get v(): Float32Array {
    if (this._v) return this._v;
    const { s, most: top, end, side } = this, n = s.length, v = this._v = new Float32Array(n);
    // no faster round a bend than its passengers would like; and slowed for it, and for the end, in good time
    const a = { x: 0, z: 0 }, b = { x: 0, z: 0 }, h = (t: number) => { this.at(t - 4, a); this.at(t + 4, b); return Math.atan2(b.x - a.x, b.z - a.z); };
    for (let i = 0; i < n; i++) {
      let k = 0;
      for (const q of [-12, 0, 12]) { const t = Math.min(this.length - 8, Math.max(8, s[i]! + q)); k = Math.max(k, Math.abs(wrap(h(t + 4) - h(t - 4))) / 8); }
      v[i] = Math.min(top, Math.max(3.2, Math.min(Math.sqrt(side / Math.max(k, 1e-5)), 0.13 / Math.max(k, 1e-5))));
    }
    v[n - 1] = Math.min(v[n - 1]!, end);
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i]!, Math.sqrt(v[i + 1]! ** 2 + 2 * 0.45 * (s[i + 1]! - s[i]!)));
    return v;
  }
  private find(t: number): number {
    const s = this.s; let a = 0, b = s.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (s[m]! <= t) a = m; else b = m; }
    return a;
  }
  /** the point `t` metres along (before its start and past its end: straight on) */
  at(t: number, out: { x: number; z: number }): void {
    const i = this.find(t), k = (t - this.s[i]!) / Math.max(1e-6, this.s[i + 1]! - this.s[i]!);
    out.x = this.x[i]! + (this.x[i + 1]! - this.x[i]!) * k; out.z = this.z[i]! + (this.z[i + 1]! - this.z[i]!) * k;
  }
  top(t: number): number {
    const i = this.find(t), k = Math.min(1, Math.max(0, (t - this.s[i]!) / Math.max(1e-6, this.s[i + 1]! - this.s[i]!)));
    return this.v[i]! + (this.v[i + 1]! - this.v[i]!) * k;
  }
}
function unpack(q: readonly number[]): Float32Array {
  const o = new Float32Array(q.length); let x = 0, z = 0;
  for (let i = 0; i < q.length; i += 2) { x += q[i]!; z += q[i + 1]!; o[i] = x / 10; o[i + 1] = z / 10; }
  return o;
}
const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** eased from 0 to 1, still at both ends */
const ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };
const toward = (v: number, to: number, by: number) => v + clamp(to - v, -by, by);

export interface Stand { name: string; x: number; z: number; /** facing (rad) */ yaw: number; bridge: boolean; push: Way; out: Way; in: Way; /** where on 33L its way in leaves from, m from the threshold */ from: number; /** out along its way, where it holds short of the runway */ short: number; cargo: boolean; /** there's a way in and out: else whoever's there stays */ moves: boolean; /** the longest and widest it takes, m */ len: number; span: number }
interface Strip { x: number; z: number; ux: number; uz: number; yaw: number; length: number }
function strip(name: string): Strip {
  const r = AIRFIELD.runways.find(q => q.names.includes(name))!, back = r.names[1] === name, a = back ? r.b : r.a, b = back ? r.a : r.b, L = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
  return { x: a[0]!, z: a[1]!, ux: (b[0]! - a[0]!) / L, uz: (b[1]! - a[1]!) / L, yaw: Math.atan2(b[0]! - a[0]!, b[1]! - a[1]!), length: L };
}
export const DEPART = strip(ROUTES.depart), ARRIVE = strip(ROUTES.arrive);
let stands: Stand[] | null = null;
/** the stands there's a way in to and out of (their ways worked out when first asked for) */
export function standsOf(): Stand[] {
  if (stands) return stands;
  const p = { x: 0, z: 0 };
  type Row = { name: string; x: number; z: number; turn: number; bridge: boolean; in?: number[]; push?: number[]; out?: number[]; from?: number };
  return stands = (ROUTES.stands as Row[]).map(r => {
    const a = r.turn * Math.PI / 180, no = [r.x, r.z, r.x - Math.sin(a) * 40, r.z - Math.cos(a) * 40].map((v, i) => Math.round((v - (i > 1 ? [r.x, r.z][i - 2]! : 0)) * 10)), moves = !!r.out;
    const out = new Way(unpack(r.out ?? no), 13, 0.4), size = AIRFIELD.stands.find(q => q.name === r.name)!;
    let short = out.length;
    for (let s = out.length; s > 0; s -= 4) { out.at(s, p); if (Math.abs((p.x - DEPART.x) * DEPART.uz - (p.z - DEPART.z) * DEPART.ux) > 88) { short = s; break; } }
    return { name: r.name, x: r.x, z: r.z, yaw: r.turn * Math.PI / 180, bridge: r.bridge, push: new Way(unpack(r.push ?? no), 1.7, 0.2, 0.2), out, in: new Way(unpack(r.in ?? no), 14, 0.25, 0.68), from: r.from ?? 0, short, moves, cargo: placeOf(r.name) === "cargo", len: size.len, span: size.span };
  });
}

// ---- the flying ---------------------------------------------------------------------------------------
const GLIDE = Math.tan(3 * Math.PI / 180), AIM = 130, FLARE = 13, START = 15500, SWING = 2400;
const G = 9.81;
/** how far to the side of the centre line an approach is, `d` metres before the threshold: in from one side, turned on to it by 6 km out */
const aside = (d: number, side: number) => side * SWING * ease((d - 6000) / 8500);

export interface OpsOptions { /** how many are at the airport at once, and how many of those may be moving */ planes: number; busy: number; /** the pavement's height */ heightAt(x: number, z: number): number; hour?: number; random?: () => number }
/** what the traffic's told of the one the player has (or left standing somewhere): `flown`, he's in it */
export interface Yours { plane: Plane; flown: boolean; /** still where it stood */ atStand: boolean; /** seconds he's been out of it and well away */ left: number }
/** at least so many are left at their stands, for the player to have */
const KEEP = 4;
/** the gates of the terminals one can walk about in (Terminal 2's 29 to 32, Terminal 4's 41 to 44): kept busy, so there's something at its windows */
const SEEN = new Set(["229", "230", "231", "232", "401", "402", "403", "404"]);
/** … and a plane stays longer there (s) */
const STAY = 900;
/** a plane that's ready waits for its turn with this long to go, s: its bridge on and its vehicles about it, till it's called; and how many may be called at once */
const HOLD = 80, CALLED = 2;

/** Somebody in the way: a person, a car. */
export interface InTheWay { x: number; z: number }

/** an airport's planes in a few numbers each (`pack`, `told`) */
export interface Packed { all: number[]; clock: number[]; move: number[][]; stand: number[][] }
const STAGES: readonly Stage[] = ["parked", "push", "start", "out", "roll", "climb", "approach", "rollout", "in", "yours", "gone"];
const FIGURES = ["x", "y", "z", "yaw", "pitch", "roll", "speed", "gear", "flaps", "thrust", "brake", "elevator", "rudder", "touched", "s", "nx", "nz", "acc", "wait", "still", "over", "d", "side", "vy", "bank", "turn", "rot", "hold"] as const satisfies readonly (keyof Moving)[];
export class Ops {
  readonly planes: Moving[] = [];
  private readonly rnd: () => number;
  private id = 0;
  private next = 0;
  private lastOff = 1e9;
  private lastIn = 1e9;
  private tick = 0;
  clock = 0;
  /** of the day, 0 … 24 */
  hour = 12;
  /** the player's own, if he has one */
  yours: Yours | null = null;
  /** playing online, one player's airport is everybody's: does this one say who goes and who comes? And the stands other players' planes are at */
  leads = true; readonly held = new Set<number>();
  private readonly flat: (x: number, z: number) => number;

  constructor(private readonly o: OpsOptions) {
    this.rnd = o.random ?? Math.random; this.flat = o.heightAt; this.hour = o.hour ?? 12;
    // each terminal as full as the next, whichever of its stands (the gates seen from inside, all but one of them, first)
    const all = standsOf(), by = new Map<Place, number[]>(); for (let i = 0; i < all.length; i++) { const k = placeOf(all[i]!.name), l = by.get(k); if (l) l.push(i); else by.set(k, [i]); }
    const part = this.want() / all.reduce((n, s) => n + FULL[placeOf(s.name)]!, 0);
    for (const [k, l] of by) {
      for (let i = l.length; i-- > 1;) { const k = Math.floor(this.rnd() * (i + 1)); [l[i], l[k]] = [l[k]!, l[i]!]; }
      const gates = l.filter(i => SEEN.has(all[i]!.name)).slice(1);
      for (const i of [...gates, ...l.filter(i => !gates.includes(i))].slice(0, Math.max(gates.length, Math.min(l.length, Math.round(l.length * part * FULL[k]!))))) this.park(i);
    }
  }
  /** how many there should be about at this hour: fewer in the quiet of the afternoon, most from the evening on into the night */
  want(): number { const h = this.hour; return Math.round(this.o.planes * (1 - 0.14 * Math.exp(-(((h - 14.5) / 3) ** 2)) - 0.08 * Math.exp(-(((h - 5) / 2) ** 2)))); }

  private pick(i: number): { a: Airline; t: TypeId } {
    const st = standsOf()[i]!, two = placeOf(st.name) === "t2", by = two ? this.planes.filter(p => p.stand !== i && p.stand >= 0 && near(standsOf()[p.stand]!, st) < 90) : [];
    // (Terminal 2's stands are close: two of the widest never side by side)
    let l = fits(st); if (by.length) { const ok = l.filter(q => by.every(p => (p.t.size[1] + TYPES[q.t].size[1]) / 2 < wings(standsOf()[p.stand]!, st) - 8)); if (ok.length) l = ok; }
    let k = this.rnd() * l.reduce((s, q) => s + q.n, 0);
    for (const q of l) { k -= q.n; if (k <= 0) return q; }
    return l[0]!;
  }
  private make(stage: Stage, stand: number, as?: { a: Airline; t: TypeId }): Moving {
    const { a, t: type } = as ?? this.pick(stand), t: PlaneType = TYPES[type];
    const p: Moving = { id: ++this.id, airline: a, type, t, stage, stand, x: 0, y: 0, z: 0, yaw: 0, pitch: t.lean, roll: 0, speed: 0, gear: 1, flaps: 0, thrust: 0, brake: 0, elevator: 0, rudder: 0,
      beacon: false, strobe: false, landing: false, touched: 1e3, way: null, s: 0, nx: 0, nz: 0, acc: 0, wait: 0, still: 0, over: 0, called: false, clear: 1e9, look: this.rnd() * 0.3, d: 0, side: 0, vy: 0, bank: 0, turn: 0, rot: 0, hold: 0 };
    this.planes.push(p);
    return p;
  }
  private park(i: number): Moving {
    const s = standsOf()[i]!, p = this.make("parked", i); this.stood(p);
    p.wait = 10 + this.rnd() * (SEEN.has(s.name) ? STAY : 60 * this.o.planes / Math.max(3, this.o.busy));
    return p;
  }
  /** put at its stand, still */
  private stood(p: Moving): void {
    const s = standsOf()[p.stand]!, { base } = p.t; p.speed = p.acc = p.roll = 0; p.pitch = p.t.lean; p.gear = 1; p.way = null;
    p.yaw = s.yaw; p.nx = s.x; p.nz = s.z; p.x = s.x - Math.sin(s.yaw) * base; p.z = s.z - Math.cos(s.yaw) * base; p.y = this.flat(p.x, p.z);
  }

  // ---- the player's --------------------------------------------------------------------------------------
  /** The one nearest its front door to (x, z), at its stand (or left there by the player), no further than `r` metres from it: or null. */
  boardable(x: number, z: number, r = 11): Plane | null {
    let best: Plane | null = null, least = r;
    for (const p of this.planes) {
      if (p.stage !== "parked" && !(p.stage === "yours" && this.yours?.plane === p && !this.yours.flown)) continue;
      if (Math.abs(p.x - x) > 60 || Math.abs(p.z - z) > 60) continue;
      const d = nearDoor(p, x, z); if (d < least) { least = d; best = p; }
    }
    return best;
  }
  /** The player's got into this one: it's no longer the traffic's. */
  take(p: Plane): void {
    if (this.yours && this.yours.plane !== p) this.yours.plane.stage = "gone";
    const again = this.yours?.plane === p; p.stage = "yours"; (p as Moving).way = null;
    this.yours = { plane: p, flown: true, atStand: again ? this.yours!.atStand : true, left: 0 };
  }
  /** He's out of it: it stays where it is till he's well away. */
  leave(): void { if (this.yours) { this.yours.flown = false; this.yours.left = 0; } }
  /** Each step: is it off its stand yet; and once he's left it a while, far from him, it's gone. */
  private mind(dt: number, inTheWay: readonly InTheWay[]): void {
    const y = this.yours; if (!y) return;
    const p = y.plane;
    if (y.atStand && p.stand >= 0) { const s = standsOf()[p.stand]!; if (Math.hypot(p.x + Math.sin(p.yaw) * (p as Moving).t.base - s.x, p.z + Math.cos(p.yaw) * (p as Moving).t.base - s.z) > 25) y.atStand = false; }
    if (y.flown) return;
    const who = inTheWay[0], far = !who || Math.hypot(who.x - p.x, who.z - p.z) > (y.atStand ? 250 : 900);
    y.left = far ? y.left + dt : 0;
    if (y.left > 40) { if (y.atStand) { p.stage = "parked"; (p as Moving).wait = 200 + this.rnd() * 200; (p as Moving).called = false; (p as Moving).over = 0; } else p.stage = "gone"; this.yours = null; }
  }
  /** Is the player's plane on this runway, over it, or coming down to it, so nobody else may use it? `reach` how far before its start counts, in the air */
  private yoursOn(r: Strip, reach: number): boolean {
    const p = this.yours?.plane; if (!p || this.yours!.atStand) return false;
    const dx = p.x - r.x, dz = p.z - r.z, along = dx * r.ux + dz * r.uz, side = Math.abs(dx * r.uz - dz * r.ux), high = p.y - this.flat(p.x, p.z);
    if (high < 4) return along > -60 && along < r.length + 60 && side < 90;
    if (high > 500 || side > 220 + Math.max(0, -along) * 0.12) return false;
    return along > -reach && along < r.length + 1500;
  }

  /** On by `dt` seconds. */
  update(dt: number, inTheWay: readonly InTheWay[] = []): void {
    // (in steps short enough for the wheels to follow the line; a long stall is let go)
    for (let left = Math.min(dt, 1); left > 1e-6;) { const h = Math.min(left, 0.05); left -= h; this.step(h, inTheWay); }
  }
  private step(dt: number, inTheWay: readonly InTheWay[]): void {
    this.mind(dt, inTheWay);
    this.clock += dt; this.lastOff += dt; this.lastIn += dt; this.next -= dt; this.tick += dt;
    if (this.next <= 0) { this.next = 6; if (this.leads) this.plan(); }
    for (const p of this.planes) {
      if (p.stage === "push" || p.stage === "out" || p.stage === "in") { p.look -= dt; if (p.look <= 0) { p.look = 0.3; p.clear = this.room(p, inTheWay); }
        p.still = p.speed < 0.05 && p.clear < 20 ? p.still + dt : p.speed > 1 ? 0 : p.still; }
      this.move(p, dt);
      p.touched += dt;
    }
    for (let i = this.planes.length; i--;) if (this.planes[i]!.stage === "gone") this.planes.splice(i, 1);
  }

  // ---- playing online ------------------------------------------------------------------------------------
  /** All that's going on, for others to go on from: every plane by its number; those that move, whole; those that stand, in short. */
  pack(parked: boolean): Packed {
    const mine = this.planes.filter(p => p.stage !== "yours" && p.stage !== "gone"), r = (v: number) => Math.round(v * 1000) / 1000;
    return {
      all: mine.map(p => p.id), clock: [this.lining, r(Math.min(1e6, this.lastOff)), r(Math.min(1e6, this.lastIn))],
      move: mine.filter(p => p.stage !== "parked").map(p => [p.id, p.stand, paintIndex(p.type, p.airline), STAGES.indexOf(p.stage), ...FIGURES.map(k => r(Math.min(1e6, p[k]))), (p.beacon ? 1 : 0) | (p.strobe ? 2 : 0) | (p.landing ? 4 : 0)]),
      stand: parked ? mine.filter(p => p.stage === "parked").map(p => [p.id, p.stand, paintIndex(p.type, p.airline), Math.round(p.wait), Math.round(p.over), p.called ? 1 : 0]) : [],
    };
  }
  /** Somebody else's airport, as they told it `late` seconds ago. What's no plane, stand or stage there is isn't taken in. */
  told(w: Partial<Packed>, late = 0): void {
    const all = standsOf(), num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v), known = (r: unknown): r is number[] => Array.isArray(r) && r.every(num) && Number.isInteger(r[0]) && r[0]! > 0 && !!all[r[1]!] && !!PAINTS[r[2]!];
    const get = (r: number[]): Moving | null => {
      const [t, a] = PAINTS[r[2]!]!; let p = this.planes.find(q => q.id === r[0]); if (p?.stage === "yours") return null;
      if (p && (p.type !== t || p.airline !== a)) { this.planes.splice(this.planes.indexOf(p), 1); p = undefined; }
      if (!p) { if (this.planes.length >= this.o.planes + 15) return null; p = this.make("parked", r[1]!, { a, t }); p.id = r[0]!; this.stood(p); } this.id = Math.max(this.id, r[0]!); return p;
    };
    if (Array.isArray(w.all)) { const on = new Set<unknown>(w.all); for (let i = this.planes.length; i--;) if (this.planes[i]!.stage !== "yours" && !on.has(this.planes[i]!.id)) this.planes.splice(i, 1); }
    if (Array.isArray(w.clock) && w.clock.every(num) && w.clock.length === 3) { this.lining = w.clock[0]!; this.lastOff = w.clock[1]! + late; this.lastIn = w.clock[2]! + late; }
    for (const r of Array.isArray(w.stand) ? w.stand : []) {
      if (!known(r) || r.length !== 6) continue; const p = get(r); if (!p) continue;
      if (p.stage !== "parked" || p.stand !== r[1] || p.way) { p.stage = "parked"; p.stand = r[1]!; this.stood(p); } p.wait = r[3]!; p.over = r[4]!; p.called = r[5] === 1;
    }
    for (const r of Array.isArray(w.move) ? w.move : []) {
      const stage = known(r) && r.length === 5 + FIGURES.length ? STAGES[r[3]!] : undefined, st = stage && all[r[1]!]!; if (!stage || !st || stage === "parked" || stage === "yours" || stage === "gone" || Math.abs(r[4]!) > 150000 || Math.abs(r[6]!) > 150000) continue;
      const p = get(r); if (!p) continue; const look = p.look, clear = p.stage === stage ? p.clear : stage === "in" || stage === "out" || stage === "push" ? 0 : 1e9;
      p.stage = stage; p.stand = r[1]!; FIGURES.forEach((k, i) => { p[k] = r[4 + i]!; }); const bits = r[r.length - 1]!; p.beacon = !!(bits & 1); p.strobe = !!(bits & 2); p.landing = !!(bits & 4); p.called = false; p.clear = clear; p.look = clear ? look : 0;
      p.way = stage === "push" || stage === "start" ? st.push : stage === "out" ? st.out : stage === "in" ? st.in : null;
      for (let t = Math.min(3, late); t > 1e-3 && (p.stage as Stage) !== "gone"; t -= 0.05) this.move(p, Math.min(0.05, t));
    }
  }
  /** its wheels on the ground (or as good as) */
  onGround(p: Plane): boolean { return p.y - this.flat(p.x, p.z) < 0.6; }
  /** One of them is somebody else's now: out of the traffic. */
  lost(id: number): void { const i = this.planes.findIndex(p => p.id === id && p.stage !== "yours"); if (i >= 0) { if (this.lining === id) this.lining = 0; this.planes.splice(i, 1); } }

  // ---- who goes when ------------------------------------------------------------------------------------
  private plan(): void {
    const { planes } = this, busy = planes.filter(p => p.stage !== "parked" && p.stage !== "climb" && p.stage !== "yours").length, all = standsOf();
    if (busy >= this.o.busy) return;
    const leaving = planes.filter(p => p.stage === "push" || p.stage === "start" || p.stage === "out" || p.stage === "roll").length, coming = planes.filter(p => p.stage === "approach" || p.stage === "rollout" || p.stage === "in").length;
    const go = () => {
      // (always some left standing, for the player)
      if (planes.filter(p => p.stage === "parked").length <= KEEP) return false;
      // (those whose turn's come, once they've nothing about them any more)
      for (const p of planes.filter(p => p.stage === "parked" && p.called && p.wait <= 0).sort((a, b) => a.wait - b.wait).slice(0, 5)) if (this.free(all[p.stand]!.out, true, p)) { p.called = false; p.over = 0; p.stage = "push"; p.way = all[p.stand]!.push; p.s = p.t.base; p.speed = 0; p.acc = 0; p.clear = 0; p.look = 0; p.beacon = true; this.onto(p, p.x, p.z); return true; }
      return false;
    };
    const come = () => {
      if (this.yoursOn(ARRIVE, 9000)) return false;
      if (this.lastIn < 95 || planes.filter(p => p.stage !== "climb").length > this.want()) return false;
      const taken = new Set(planes.filter(p => p.stage !== "yours" || this.yours?.atStand).map(p => p.stand)); for (const i of this.held) taken.add(i); const open = all.map((_, i) => i).filter(i => !taken.has(i) && all[i]!.moves).sort(() => this.rnd() - 0.5);
      // (the terminal that's emptiest just now, and the gates seen from inside a terminal before all)
      const share = new Map<Place, number>(); for (const k of ["t1", "t2", "t4", "t5", "cargo"] as const) { const l = all.filter(s => placeOf(s.name) === k); share.set(k, l.filter(s => taken.has(all.indexOf(s))).length / l.length / FULL[k]!); }
      open.sort((a, b) => share.get(placeOf(all[a]!.name))! - share.get(placeOf(all[b]!.name))!);
      open.sort((a, b) => Number(SEEN.has(all[b]!.name)) - Number(SEEN.has(all[a]!.name)));
      for (const i of open.slice(0, 6)) if (this.free(all[i]!.in, false, null)) { this.approach(i); return true; }
      return false;
    };
    // (whose turn's next: the longest ready, and no two beside each other; of the gates seen from inside, one's left only when a plane stands
    // at all of its terminal's: they're never empty together)
    // (one that's stood ready long, somebody always in its way, gives its turn back: its bridge out to it again)
    for (const p of planes) if (p.called && p.stage === "parked" && p.wait < -120) { p.called = false; p.over = 0; }
    const called = planes.filter(p => p.stage === "parked" && p.called);
    if (called.length < CALLED) {
      const seen = (p: Moving) => SEEN.has(all[p.stand]!.name), full = (p: Moving) => { const t = all[p.stand]!.name[0]; return planes.filter(q => q.stage === "parked" && !q.called && seen(q) && all[q.stand]!.name[0] === t).length >= SEEN.size / 2; };
      const p = planes.filter(p => p.stage === "parked" && !p.called && p.wait <= HOLD && p.wait > HOLD - 1 && all[p.stand]!.moves && (!seen(p) || full(p)) && !called.some(q => near(all[q.stand]!, all[p.stand]!) < 150)).sort((a, b) => b.over - a.over).slice(0, 8).find(p => this.free(all[p.stand]!.out, true, p));
      if (p && planes.filter(q => q.stage === "parked" && !q.called).length > KEEP) p.called = true;
    }
    if (leaving <= coming ? go() || come() : come() || go()) this.next = 10 + this.rnd() * 25;
  }
  /** Does nobody's way run against this one? (`leaving`: it starts by backing out, with nobody near.) */
  private free(way: Way, leaving: boolean, me: Moving | null): boolean {
    const a = { x: 0, z: 0 }, b = { x: 0, z: 0 };
    // (as wide as the widest that might be coming)
    const wide = me ? me.t.size[1] / 2 : 32;
    for (const q of this.planes) {
      if (q === me || q.stage === "parked" || q.stage === "climb" || q.stage === "roll") continue;
      // (the player's goes where he likes: only nobody backs out into it)
      if (q.stage === "yours") { if (leaving && me && !this.yours?.atStand && q.y - this.flat(q.x, q.z) < 15 && Math.hypot(q.x - me.x, q.z - me.z) < 190) return false; continue; }
      const st = standsOf()[q.stand]!;
      // (one at a time off, and on to, stands beside each other)
      if (me && near(st, standsOf()[me.stand]!) < 150 && (q.stage === "push" || q.stage === "start" || (q.stage === "out" && q.s < 260) || (q.stage === "in" && q.s > q.way!.length - 500))) return false;
      const w = q.stage === "push" || q.stage === "start" || q.stage === "out" ? st.out : st.in, from = q.stage === "out" || q.stage === "in" ? q.s : 0, both = wide + q.t.size[1] / 2;
      const A = dots(way), B = dots(w), by = Math.max(24, both * 0.8);
      for (let k = 0; k < A.length; k += 4) {
        const ax = A[k]!, az = A[k + 1]!;
        for (let t = Math.floor(from / 24) * 4; t < B.length; t += 4) {
          const x = B[t]! - ax, z = B[t + 1]! - az;
          if (x < by && x > -by && z < by && z > -by && A[k + 2]! * B[t + 2]! + A[k + 3]! * B[t + 3]! < -8) return false;
        }
      }
      if (leaving && me) {
        // (nobody about to come past behind it)
        const push = standsOf()[me.stand]!.push;
        for (let t = Math.max(0, from - 60); t < Math.min(w.length, from + 520); t += 20) { w.at(t, b); for (let s = 60; s < push.length; s += 20) { push.at(s, a); if (Math.hypot(a.x - b.x, a.z - b.z) < both + 18 && q.stage !== "approach") return false; } }
        if (Math.hypot(q.x - me.x, q.z - me.z) < 45 + both * 1.3 && q.stage !== "approach") return false;
      }
    }
    return true;
  }
  /** How far on it can go before it's too near somebody (m). */
  private room(p: Moving, inTheWay: readonly InTheWay[]): number {
    const a = { x: 0, z: 0 }, w = p.way!, reach = 60 + p.speed * p.speed / 0.9;
    let least = 1e9;
    const fx = Math.sin(p.yaw) * (p.stage === "push" ? -1 : 1), fz = Math.cos(p.yaw) * (p.stage === "push" ? -1 : 1);
    for (const q of this.planes) {
      if (q === p || q.stage === "climb" || q.stage === "approach" || q.stage === "roll") continue;
      // (one at its stand is off the way, whatever it seems)
      if (q.stage === "parked" || (q.stage === "yours" && (this.yours?.atStand || q.y - this.flat(q.x, q.z) > 15))) continue;
      const mid = q.t.nose - q.t.size[0] / 2 + 5, both = (p.t.size[1] + q.t.size[1]) / 2, sx = Math.sin(q.yaw), sz = Math.cos(q.yaw), mx = q.x + sx * mid, mz = q.z + sz * mid;
      if (Math.hypot(mx - p.x, mz - p.z) > reach + 90) continue;
      // Where two ways run together, whoever's nearer the meeting (or just backed out there) goes first, and the other stops well short of it.
      let won = false;
      if (p.stage !== "push" && (q.stage === "out" || q.stage === "in" || q.stage === "start" || q.stage === "push") && p.still < 90) {
        const starting = q.stage === "start" || q.stage === "push", v = starting ? standsOf()[q.stand]!.out : (q as Moving).way!, qs = starting ? 0 : (q as Moving).s, b = AHEAD[0]!; let me = -1, them = 1e9;
        for (let s = 0; s < Math.min(reach + 60, 170); s += 10) {
          w.at(p.s + s, a);
          for (let t = 0; t < 110; t += 11) { v.at(qs + t, b); if (Math.hypot(a.x - b.x, a.z - b.z) < both * 0.92) { if (me < 0) me = s; if (t < them) them = t; break; } }
        }
        // (settled once for the two of them, till they're clear of each other)
        const pair = Math.min(p.id, q.id) * 1e5 + Math.max(p.id, q.id);
        if (me < 0) this.first.delete(pair);
        else {
          if (!this.first.has(pair)) this.first.set(pair, starting || them < me || (them === me && q.id < p.id) ? q.id : p.id);
          won = this.first.get(pair) === p.id;
          if (!won) least = Math.min(least, Math.max(0, me - 12));
        }
      }
      if ((mx - p.x) * fx + (mz - p.z) * fz < 0) continue;
      // Well clear of them. But one backing out goes on (it began with nobody near: they wait for it), and of
      // two waiting for each other the one that's been here longer goes, if there's room to pass at all.
      if (q.stage === "push" && p.stage !== "push") {
        // (somebody backing out: clear of all they're about to back over, tail and all, not only of where they are)
        const back = standsOf()[q.stand]!.push, n = AHEAD.length;
        for (let k = 0; k < n; k++) back.at(Math.min(q.s + (back.length + 22 - q.s) * k / (n - 1), back.length + 22), AHEAD[k]!);
        for (let s = 4; s < reach + 60; s += 8) { w.at(p.s + s, a); if (AHEAD.some(b => Math.hypot(a.x - b.x, a.z - b.z) < both * 0.92)) { least = Math.min(least, s - 26); break; } }
        continue;
      }
      const fore = q.t.nose - 4, aft = q.t.size[0] - q.t.nose - 3, mine = p.stage === "push" || (won && (q as Moving).still > 3) || (p.still > 5 && (q as Moving).still > 5 && p.id < q.id && q.stage !== "push" && q.stage !== "start");
      for (let s = mine ? 2 : 6; s < reach + 60; s += 8) {
        w.at(p.s + s, a);
        const near = mine ? Math.min(Math.hypot(a.x - q.x - sx * fore, a.z - q.z - sz * fore), Math.hypot(a.x - mx, a.z - mz), Math.hypot(a.x - q.x + sx * aft, a.z - q.z + sz * aft)) < p.t.size[1] / 2 + 9 : Math.hypot(a.x - mx, a.z - mz) < Math.max(both, q.t.size[0] / 2 + 14) * 1.15;
        if (near) { least = Math.min(least, s - (mine ? 6 : 14)); break; }
      }
    }
    for (const q of inTheWay) {
      if (Math.hypot(q.x - p.x, q.z - p.z) > reach + 40) continue;
      for (let s = 2; s < reach; s += 4) { w.at(p.s + s, a); if (Math.hypot(a.x - q.x, a.z - q.z) < 9) { least = Math.min(least, s - 16); break; } }
    }
    return least;
  }

  private approach(i: number): void {
    const p = this.make("approach", i);
    this.lastIn = 0;
    p.d = -START; p.side = this.rnd() < 0.5 ? -1 : 1; p.speed = 96; p.gear = 0; p.flaps = 0.25; p.thrust = 0.35; p.beacon = p.strobe = p.landing = true;
    p.way = standsOf()[i]!.in; p.y = 1e3;
    this.fly(p, 0);
  }

  // ---- the moving ------------------------------------------------------------------------------------------
  private move(p: Moving, dt: number): void {
    const st = standsOf()[p.stand]!;
    switch (p.stage) {
      case "parked": if (p.called || p.wait > HOLD) p.wait -= dt; else { p.wait = Math.min(HOLD, p.wait + dt * 4); p.over += dt; } p.thrust = toward(p.thrust, 0, dt * 0.05); p.beacon = p.thrust > 0.02; p.flaps = toward(p.flaps, 0, dt * 0.08); break;
      case "push": {
        this.along(p, dt, 0.22, p.way!.length);
        // the main wheels lead, the nose comes after
        const a = P; p.way!.at(p.s, a); const k = 1 - ease((p.s - p.d) / 30); a.x += p.rot * k; a.z += p.turn * k; const nx = p.nx - a.x, nz = p.nz - a.z, L = Math.hypot(nx, nz) || 1;
        p.x = a.x; p.z = a.z; p.nx = a.x + nx / L * p.t.base; p.nz = a.z + nz / L * p.t.base;
        p.thrust = toward(p.thrust, p.s > p.t.base + 40 ? 0.12 : 0, dt * 0.012);
        this.sit(p, dt);
        if (p.way!.length - p.s < 0.25 && p.speed < 0.15) { p.stage = "start"; p.wait = 14; p.speed = 0; p.acc = 0; }
        break;
      }
      case "start": {
        p.wait -= dt; p.thrust = toward(p.thrust, 0.2, dt * 0.02); p.flaps = toward(p.flaps, 0.45, dt * 0.05);
        if (p.wait <= 0) {
          // on along its way out: from where its nose is
          p.way = st.out; let best = 1e9; for (let s = 0; s < 80; s += 0.5) { st.out.at(s, P); const e = Math.hypot(P.x - p.nx, P.z - p.nz); if (e < best) { best = e; p.s = s; } }
          p.side = 0; p.hold = 0; p.clear = 0; p.look = 0; p.stage = "out"; this.onto(p, p.nx, p.nz);
        }
        break;
      }
      case "out": case "in": {
        // held short till the runway's its own
        const last = p.stage === "out" ? p.s > st.short || this.runwayFree(p) ? p.way!.length : st.short : p.way!.length;
        this.along(p, dt, 0.42, last);
        if (p.stage === "out" && p.s > st.short) this.lining = p.id;
        p.way!.at(p.s, P);
        const k = 1 - ease((p.s - p.d) / Math.max(50, Math.hypot(p.rot, p.turn) * 22));
        this.tow(p, P.x + p.rot * k, P.z + p.turn * k, dt);
        p.thrust = toward(p.thrust, 0.16 + clamp(p.acc, 0, 0.5) * 0.5, dt * 0.08); p.landing = false; p.strobe = p.stage === "out" && p.s > st.short;
        p.flaps = toward(p.flaps, p.stage === "out" ? 0.45 : 0, dt * 0.05); p.brake = toward(p.brake, 0, dt * 0.5);
        if (p.stage === "out") {
          // the controls tried, on the way
          const t = p.s - p.d - 120; p.rudder = t > 0 && t < 90 ? Math.sin(t / 90 * Math.PI * 2) * 0.8 : p.rudder * (1 - dt); p.elevator = t > 90 && t < 180 ? Math.sin((t - 90) / 90 * Math.PI * 2) * 0.8 : p.elevator * (1 - dt);
        }
        if (p.way!.length - p.s < 0.25 && p.speed < 0.15) {
          if (p.stage === "in") { p.stage = "parked"; p.speed = 0; p.acc = 0; p.wait = (SEEN.has(standsOf()[p.stand]!.name) ? STAY : 150) + this.rnd() * 60 * this.o.planes / Math.max(3, this.o.busy); p.way = null; }
          else { if (!this.yoursOn(DEPART, 4000)) p.wait += dt; if (p.wait > 5) { p.stage = "roll"; p.landing = true; p.d = (p.nx - DEPART.x) * DEPART.ux + (p.nz - DEPART.z) * DEPART.uz; p.side = (p.nx - DEPART.x) * DEPART.uz - (p.nz - DEPART.z) * DEPART.ux; p.hold = p.d; p.rot = 0; p.turn = 0; p.vy = 0; } }
        } else if (p.stage === "out" && p.wait !== 0) p.wait = 0;
        break;
      }
      case "roll": {
        p.thrust = toward(p.thrust, 1, dt * 0.16);
        p.acc = toward(p.acc, 2.05 * clamp((p.thrust - 0.15) / 0.8, 0, 1), dt * 0.8); p.speed += p.acc * dt; p.d += p.speed * dt;
        const off = p.side * (1 - ease((p.d - p.hold) / 220));
        this.tow(p, DEPART.x + DEPART.ux * p.d + DEPART.uz * off, DEPART.z + DEPART.uz * p.d - DEPART.ux * off, dt);
        // her nose comes up; and when it has, she does
        if (p.speed > p.t.rotate - 3) p.elevator = toward(p.elevator, 0.75, dt * 0.6);
        if (p.speed > p.t.rotate) { p.rot = toward(p.rot, 0.05, dt * 0.03); p.pitch += p.rot * dt; }
        if (p.pitch > 0.125) { p.stage = "climb"; p.wait = 0; p.vy = 0; p.bank = 0; p.turn = 0; p.hold = this.rnd() < 0.5 ? -1 : 1; this.lastOff = 0; if (this.lining === p.id) this.lining = 0; }
        break;
      }
      case "climb": {
        p.wait += dt;
        p.acc = toward(p.acc, p.speed < (p.y < 500 ? p.t.rotate + 24 : 125) ? 0.9 : 0, dt * 0.4); p.speed += p.acc * dt;
        p.thrust = toward(p.thrust, p.y > 450 ? 0.86 : 1, dt * 0.02);
        // up at an angle that comes on gently, the wings a little ahead of it
        const up = 0.115 * ease(p.wait / 9), was = p.vy; p.vy = toward(p.vy, p.speed * Math.sin(up), dt * 2.2);
        p.y += (was + p.vy) / 2 * dt;
        p.pitch = lag(p.pitch, Math.asin(clamp(p.vy / p.speed, 0, 0.3)) + 0.085 - 0.03 * ease((p.speed - 80) / 40), dt, 1.6);
        p.elevator = lag(p.elevator, 0.05, dt, 1.2);
        if (p.y - this.flat(p.x, p.z) > 28) p.gear = toward(p.gear, 0, dt / 9);
        if (p.y > 420) p.flaps = toward(p.flaps, 0, dt / 22);
        // away to one side, once well up
        const want = p.y > 380 && p.turn < 1.1 ? p.hold * 0.33 * ease((1.1 - p.turn) / 0.25) : 0; p.bank = lag(p.bank, want, dt, 3.5); p.roll = lag(p.roll, p.bank, dt, 1.2);
        const w = G * Math.tan(p.roll) / p.speed; p.yaw -= w * dt; p.turn += Math.abs(w) * dt;
        const f = Math.sqrt(Math.max(0, p.speed ** 2 - p.vy ** 2)); p.x += Math.sin(p.yaw) * f * dt; p.z += Math.cos(p.yaw) * f * dt;
        p.landing = p.y < 900;
        if (Math.hypot(p.x - DEPART.x, p.z - DEPART.z) > 19000) p.stage = "gone";
        break;
      }
      case "approach": this.fly(p, dt); break;
      case "rollout": {
        // her nose let down; reverse, and the brakes, to be slow enough at the turn-off
        p.wait += dt;
        if (p.wait > 1.4 && p.pitch > p.t.lean) { p.rot = toward(p.rot, -0.036, dt * 0.03); p.pitch = Math.max(p.t.lean, p.pitch + p.rot * ease((p.pitch - p.t.lean) / 0.03 + 0.25) * dt); }
        const to = st.from, d = p.d + p.t.base, out = Math.min(st.in.top(0), st.in.top(12), st.in.top(24), st.in.top(48)), need = d < to ? (p.speed ** 2 - out ** 2) / (2 * Math.max(4, to - d)) : 1.5;
        const on = ease((p.wait - 1.5) / 3); p.brake = toward(p.brake, p.speed > 32 ? on : 0, dt * 0.45);
        p.acc = toward(p.acc, p.speed > out + 0.4 ? -clamp(Math.max(need, p.speed > 40 ? 1.7 : 0), 0, 2.7) * on - 0.2 : p.speed < 11 ? 0.3 : 0, dt * 1.3); p.speed = Math.max(4, p.speed + p.acc * dt);
        p.thrust = toward(p.thrust, 0.15 + p.brake * 0.55, dt * 0.35); p.elevator = lag(p.elevator, 0, dt, 1); p.roll = lag(p.roll, 0, dt, 0.6);
        p.d += p.speed * dt;
        this.tow(p, ARRIVE.x + ARRIVE.ux * (p.d + p.t.base), ARRIVE.z + ARRIVE.uz * (p.d + p.t.base), dt, true);
        if (p.d + p.t.base >= to) { p.stage = "in"; p.way = st.in; p.s = p.d + p.t.base - to; p.clear = 0; p.look = 0; p.clear = 1e9; this.onto(p, p.nx, p.nz); }
        break;
      }
      case "yours": case "gone": break;
    }
  }
  /** of two whose ways run together (by both their numbers), which goes first */
  private readonly first = new Map<number, number>();
  /** lined up, or on its way to be */
  private lining = 0;
  private runwayFree(p: Moving): boolean { return this.lastOff > 55 && (this.lining === 0 || this.lining === p.id) && !this.planes.some(q => q.stage === "roll") && !this.yoursOn(DEPART, 7000); }

  /** On its new way from here: what little it's off the line by (`rot`, `turn`), taken up over the first metres (from `d`). */
  private onto(p: Moving, x: number, z: number): void { p.way!.at(p.s, P); p.rot = x - P.x; p.turn = z - P.z; p.d = p.s; }

  /** Its speed along its way eased toward what the way, and whoever's ahead, allow; to stop at `last`. */
  private along(p: Moving, dt: number, pull: number, last: number): void {
    const left = Math.max(0, Math.min(last - p.s, p.clear)), top = Math.min(p.way!.top(p.s), p.way!.top(p.s + p.speed * 1.2), p.way!.top(p.s + p.speed * 2.4));
    // (to a stand's mark, a hold: gently, the last of it at a crawl)
    const stop = Math.sqrt(2 * 0.35 * Math.max(0, left - 1)) + Math.min(0.5, left * 0.5 + 0.04), want = clamp((Math.min(top, stop) - p.speed) * 0.9, -1.5, pull);
    p.acc += clamp(want - p.acc, -dt * 0.9, dt * 0.35);
    if (p.clear < 1e8) p.clear = Math.max(0, p.clear - p.speed * dt);
    p.speed = Math.max(0, p.speed + p.acc * dt); if (p.speed === 0 && p.acc < 0) p.acc = 0;
    p.s += p.speed * dt;
  }
  /** The nose wheel to here, the main wheels drawn after it. */
  private tow(p: Moving, nx: number, nz: number, dt: number, pitched = false): void {
    p.nx = nx; p.nz = nz;
    const dx = nx - p.x, dz = nz - p.z, L = Math.hypot(dx, dz) || 1;
    p.x = nx - dx / L * p.t.base; p.z = nz - dz / L * p.t.base;
    if (pitched || p.stage === "roll") { p.yaw = Math.atan2(nx - p.x, nz - p.z); p.y = this.flat(p.x, p.z); } else this.sit(p, dt);
  }
  /** On its wheels: which way it points, and a little dip of the nose as it brakes. */
  private sit(p: Moving, dt: number): void {
    p.yaw = Math.atan2(p.nx - p.x, p.nz - p.z); p.y = this.flat(p.x, p.z);
    p.pitch = lag(p.pitch, p.t.lean + (this.flat(p.nx, p.nz) - p.y) / p.t.base - p.acc * 0.006, dt, 0.5); p.roll = lag(p.roll, 0, dt, 0.5);
  }

  /** Down the glide path: in from the side, on to the centre line, flared, and on to the runway. */
  private fly(p: Moving, dt: number): void {
    // (the player's on the runway, or coming down just before it: round again. Not from the last few metres)
    if (dt && p.d > -2600 && p.d < -350 && this.yoursOn(ARRIVE, 3200)) {
      p.stage = "climb"; p.wait = 0; p.bank = p.roll; p.turn = 0; p.hold = this.rnd() < 0.5 ? -1 : 1; p.acc = 0; return;
    }
    const e = 30, near = (aside(-p.d - e, p.side) - aside(-p.d + e, p.side)) / (2 * e);
    p.d += p.speed / Math.hypot(1, near) * dt;
    const out = -p.d, side = aside(out, p.side), ahead = aside(out - e, p.side), back = aside(out + e, p.side), slope = (ahead - back) / (2 * e), bend = (ahead - 2 * side + back) / (e * e);
    p.x = ARRIVE.x + ARRIVE.ux * p.d + ARRIVE.uz * side; p.z = ARRIVE.z + ARRIVE.uz * p.d - ARRIVE.ux * side;
    // (+side is to the left of the way they're going: turning that way, the left wing's down)
    p.yaw = Math.atan2(ARRIVE.ux + ARRIVE.uz * slope, ARRIVE.uz - ARRIVE.ux * slope); p.roll = lag(p.roll, -Math.atan(bend * p.speed ** 2 / G), dt || 9, 0.8);
    const on = clamp(p.d, 0, ARRIVE.length), floor = this.flat(ARRIVE.x + ARRIVE.ux * on, ARRIVE.z + ARRIVE.uz * on), h = p.y - floor, path = (AIM - p.d) * GLIDE;
    if (p.y > 900 || (h > FLARE && path > FLARE)) {
      const was = p.y; p.y = floor + path; p.vy = dt ? clamp((p.y - was) / dt, -6, 0) : -p.speed * GLIDE;
      p.pitch = lag(p.pitch, 0.045, dt || 9, 2);
    } else {
      // the flare: down ever more slowly as the ground comes up
      const vy = -(0.55 + 3.17 * clamp(h / FLARE, 0, 1)); p.vy = lag(p.vy, vy, dt, 0.25); p.y += p.vy * dt;
      p.pitch = lag(p.pitch, 0.045 + 0.05 * (1 - clamp(h / FLARE, 0, 1)), dt, 0.9); p.thrust = toward(p.thrust, 0.12, dt * 0.12); p.elevator = lag(p.elevator, 0.3, dt, 0.8);
      if (p.y <= floor + 0.02) { p.y = floor; p.stage = "rollout"; p.wait = 0; p.rot = 0; p.acc = -0.4; p.touched = 0; p.nx = p.x + ARRIVE.ux * p.t.base; p.nz = p.z + ARRIVE.uz * p.t.base; }
    }
    p.speed = toward(p.speed, out > 9000 ? 96 : out > 3000 ? p.t.land + 3 : h < FLARE ? p.t.land - 9 : p.t.land - 4, dt * (h < FLARE ? 0.8 : 0.55));
    if (out < 8500) p.gear = toward(p.gear, 1, dt / 9);
    p.flaps = toward(p.flaps, out < 7500 ? 1 : 0.35, dt / 14);
    if (h > FLARE) p.thrust = toward(p.thrust, 0.42, dt * 0.05);
  }

  /** Straight into the middle of a working day. */
  warm(seconds: number, dt = 0.1): void { for (let t = 0; t < seconds; t += dt) this.step(dt, []); }
}
/** how full each terminal is beside the others: the big one, with half of all the stands, a little less */
const FULL: Record<Place, number> = { t1: 1.2, t2: 0.86, t4: 1.2, t5: 1.2, cargo: 1 } as Record<Place, number>;
/** a way as points every 24 m, and how it goes on over the 6 m after each (x, z, dx, dz): there are many to be tried against each other */
const _dots = new WeakMap<Way, Float32Array>();
function dots(w: Way): Float32Array {
  let l = _dots.get(w); if (l) return l;
  const a = { x: 0, z: 0 }, b = { x: 0, z: 0 }; l = new Float32Array(Math.ceil(w.length / 24) * 4);
  for (let k = 0; k < l.length; k += 4) { w.at(k * 6, a); w.at(k * 6 + 6, b); l.set([a.x, a.z, b.x - a.x, b.z - a.z], k); }
  _dots.set(w, l); return l;
}
const near = (a: Stand, b: Stand) => Math.hypot(a.x - b.x, a.z - b.z);
/** how far apart the wings of two planes standing there are, middle to middle */
const wings = (a: Stand, b: Stand) => Math.hypot(a.x - Math.sin(a.yaw) * 34 - b.x + Math.sin(b.yaw) * 34, a.z - Math.cos(a.yaw) * 34 - b.z + Math.cos(b.yaw) * 34);
/** How near (x, z) is to a plane's nose and front doors, m: to the middle line of its front, less half its width. */
export function nearDoor(p: { x: number; z: number; yaw: number; type: TypeId }, x: number, z: number): number {
  const t = TYPES[p.type], s = Math.sin(p.yaw), c = Math.cos(p.yaw), dx = x - p.x, dz = z - p.z, ahead = dx * s + dz * c, left = dx * c - dz * s;
  return Math.max(0, Math.hypot(left, ahead - clamp(ahead, t.doors[0]![2] - 5, t.nose - 0.7)) - t.body[0] / 2);
}
const P = { x: 0, z: 0 }, AHEAD = Array.from({ length: 9 }, () => ({ x: 0, z: 0 }));
/** `v` toward `to`, most of the way in `t` seconds */
function lag(v: number, to: number, dt: number, t: number): number { return v + (to - v) * (1 - Math.exp(-dt / t)); }
