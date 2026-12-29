/**
 * Everybody in Terminal 2, as places on its floors: where each one is, which way they face, how fast they go
 * and what they're at. Travellers come to the kerb, check in, go up, through security and the passport desks,
 * look round the shops, sit down with a coffee, wait at their gate and board when it does; others land, queue,
 * wait at the belt till their own bag comes round, go out through customs, and some are met. The staff are at
 * their desks. The flights are the boards' own (flights.ts), which are the planes outside.
 *
 * Each has a script: a generator that's asked on once a tick, so what somebody does is written down in the
 * order they do it. Nobody walks through anyone: a step that would bring two people closer than a shoulder's
 * width isn't taken; they go round, or wait. Drawn by Bodies.ts. Pure (no three.js, no page).
 */
import type { TerminalData, QueueData } from "./data";
import type { Level, Mover, Place } from "./draft";
import { lengthOf, rise, RUN } from "./escalator";
import { GATES_HERE, type Flights } from "./flights";
import { G, glassOf, Line, U, type P2, fall } from "./frame";
import { navOf } from "./data";
import type { NavFloor } from "./nav";

export type Role = "leaves" | "lands" | "greets" | "clerk" | "officer" | "keeper" | "cleaner" | "crew";
/** how somebody stands or sits (a clip of Bodies.ts) */
export type Stance = "easy" | "look" | "phone" | "call" | "clasp" | "behind" | "hips" | "fold" | "type" | "reach" | "pull" | "push" | "board" | "pray" | "eat" | "doze";
export type Sort = "local" | "resident" | "tourist" | "business" | "pilgrim" | "student" | "crew" | "staff";
export interface Ways { ask(level: Level, a: P2, b: P2, taste: number, then: (way: P2[] | null) => void): void }

export interface Party { id: number; seed: number; pace: number; all: Soul[]; at: Map<string, number>; /** the gate they leave from (0: one past the ends) */ gate: number; sort: Sort; sees: Map<string, unknown> }
export interface Soul {
  id: number; seed: number; role: Role; sort: Sort; party: Party; /** first of their party, second … */ nth: number;
  child: boolean; woman: boolean;
  /** here at all; 0 … 1 how much they show (they come and go behind screens, and out of sight) */
  on: boolean; show: number; going: boolean;
  level: Level; u: number; v: number; y: number; yaw: number;
  /** how fast they go, and how far they've gone in all, m (their steps are drawn by it) */
  speed: number; gone: number;
  stance: Stance; /** sat down: 0 … 1 */ sat: number; sits: boolean;
  /** a case on wheels, a backpack, a trolley with bags on it; a board with a name */
  case_: boolean; pack: boolean; trolley: boolean; board: string | null; /** a cleaner's cart before them; what's on the table before them */ cart: boolean; meal: "" | "tray" | "cup"; /** the seat they have, or had last, is a chair at a table */ table: boolean;
  pace: number; dodge: number; side: number; stuck: number; /** keeping close to their way, s; where they were a moment ago, and when */ hug: number; mu: number; mv: number; mt: number; q: { of: Queue; s: number; du: number; dv: number; lag: number } | null;
  path: P2[]; seg: number; script: Generator<void, void, void> | null; /** on a moving stair or walk */ ride: number; busy: string; /** brought to where you are, and not seen yet */ moved: boolean;
}
/** a bag by itself: on a belt, or going round a carousel */
export interface Loose { u: number; v: number; y: number; yaw: number; hue: number; tall: boolean; lie: boolean; /** where it goes, [u, v, y] each, and how fast */ way: [number, number, number][]; k: number; speed: number; /** a carousel's, and how far round */ belt: number; s: number; owner: Soul | null; gone: boolean; /** how far down it has come out of the middle onto the belt */ down: number }

const TAU = Math.PI * 2, wrap = (a: number): number => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
const clamp = (x: number, a: number, b: number): number => x < a ? a : x > b ? b : x;
export const rng = (seed: number) => { let s = seed >>> 0; return (): number => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** nearer than this nobody comes to anybody, m */
export const APART = 0.44;

export class Queue {
  readonly line: Line; readonly members: Soul[] = [];
  /** those behind its end till there's room in it, and where they stand */
  readonly late: Soul[] = []; back: P2[] | null = null;
  readonly L: number; readonly level: Level; readonly id: string; readonly desks: string;
  constructor(q: QueueData) { this.line = new Line(q.pts); this.L = this.line.length; this.level = q.level; this.id = q.id; this.desks = q.desks; }
  /** how much room each takes up behind the one before */
  room(p: Soul): number { return 0.82 + (p.id * 0.618 % 1) * 0.26 + (p.case_ ? 0.16 : 0); }
  get tail(): number { const m = this.members[this.members.length - 1]; return m ? m.q!.s + 0.5 + (m.case_ ? 0.45 : 0.15) : 0; }
  get full(): boolean { return this.tail > this.L - 0.9; }
  /** the line as long as it would be if everybody had moved up */
  get length(): number { let s = 0; for (const m of this.members) s += this.room(m); return s; }
  join(p: Soul, at = this.L): void { const e = this.line.p(at); p.q = { of: this, s: at, du: p.u - e[0], dv: p.v - e[1], lag: 0 }; this.members.push(p); }
  leave(p: Soul): void { const k = this.members.indexOf(p); if (k >= 0) this.members.splice(k, 1); p.q = null; }
  /** `bar`: is somebody who isn't in the line in the way of this step? */
  tick(dt: number, bar: (p: Soul, u: number, v: number) => boolean = () => false): void {
    let to = 0;
    for (const [k, p] of this.members.entries()) {
      const q = p.q!, before = k ? this.members[k - 1]!.q!.s : -9;
      to = k ? Math.max(to + this.room(this.members[k - 1]!), 0) : 0;
      // (they move up when there's a step's room, each in their own time; and never closer than the one before lets them)
      const goal = Math.max(to, before + APART + 0.24 + (k && this.members[k - 1]!.case_ ? 0.32 : 0)), gap = q.s - goal, moving = p.speed > 0.02;
      if (!moving) { if (gap > (k ? 0.34 : 0.03)) q.lag += dt; else q.lag = 0; }
      const want = gap > 0.01 && (moving || q.lag > 0.25 + (p.id * 0.37 % 1) * 0.9) ? Math.min(p.pace * 0.85, Math.sqrt(1.5 * gap) + 0.03) : 0;
      p.speed += clamp(want - p.speed, -2.4 * dt, 1.3 * dt); if (p.speed < 0) p.speed = 0;
      let d = Math.min(p.speed * dt, Math.max(0, gap)); if (d > 1e-5) { const e = this.line.p(q.s - d - 0.05); if (bar(p, e[0] + q.du, e[1] + q.dv)) { d = 0; p.speed = 0; } } q.s -= d; p.gone += d; if (gap <= 0.012) p.speed = 0;
      const far = Math.hypot(q.du, q.dv); if (far > 1e-3) { const m = Math.min(far, dt * Math.min(0.95, 0.12 + far * 1.8)); q.du *= 1 - m / far; q.dv *= 1 - m / far; p.gone += m; }
      const e = this.line.p(q.s), w = ((p.id * 0.414) % 1 - 0.5) * 0.16; p.u = e[0] + q.du + w; p.v = e[1] + q.dv + w * 0.6;
      // (they face the way the line goes; at the head of it, the desks)
      const t = this.line.dir(Math.max(0.05, q.s)), yaw = q.s < 0.4 && this.face !== null ? this.face : Math.atan2(-t[0], -t[1]) + Math.sin(p.id * 7.1) * 0.22;
      p.yaw += clamp(wrap(yaw - p.yaw), -2.2 * dt, 2.2 * dt);
    }
  }
  face: number | null = null;
}
/** a counter with somebody behind it (or none: a machine) */
export interface Desk { at: Place; staff: Soul | null; by: Soul | null; machine: boolean }

/** how much is going on at an hour, 0 … 1: an airport's never empty, and fullest in the evening and before dawn */
export function bustle(h: number): number { const b = (at: number, w: number): number => Math.exp(-((((h - at + 36) % 24 - 12) / w) ** 2)); return Math.min(1, 0.54 + 0.46 * b(8, 2.6) + 0.58 * b(19.5, 3.4) + 0.42 * b(0.5, 2.6) + 0.25 * b(14, 2.4)); }

/** the part of the building a place is in, as people are counted */
export type Zone = "kerb" | "dep" | "arr" | "bag" | "sec" | "duty" | "souq" | "food" | "gate" | "immi" | "corr";
export const zone = (u: number, v: number, level: number): Zone => level ? (u < -20 ? (u < -150 ? "corr" : "immi") : u > 116.5 && v > -4 ? "gate" : v <= -4 ? (u > 54 && u < 124 && v < -50 ? "food" : u > 160 || v < -50 ? "gate" : "souq") : v > 90 ? "dep" : v <= 36 && u > 15 ? "duty" : "sec") : v <= 98 ? "bag" : v > 163 && v > GLASS.p(GLASS.near([u, v]).a)[1] + 0.6 ? "kerb" : u > -20 ? "dep" : "arr";
const GLASS = glassOf(1).line;
/** how many travellers a part has when you're in it, and whose they are; and where you're likely to go from it, that should be as full when you get there */
const SHARE: Record<Zone, readonly [number, readonly Soul["role"][], readonly Zone[]]> = {
  kerb: [46, ["leaves", "lands"], ["dep", "arr"]], dep: [86, ["leaves", "crew"], ["sec", "kerb"]], arr: [62, ["lands", "greets"], ["kerb", "bag"]], bag: [52, ["lands"], ["arr"]], sec: [68, ["leaves"], ["duty"]], duty: [48, ["leaves"], ["souq"]],
  souq: [74, ["leaves", "crew"], ["food", "gate"]], food: [74, ["leaves"], ["souq"]], gate: [80, ["leaves"], ["souq"]], immi: [58, ["lands"], ["bag"]], corr: [24, ["lands"], ["immi"]],
};
/** how far on they are when you come upon them (a day's stages, in `leaves` and `lands`): so many up to each */
const LEAVES = [[0.17, 0.8, 1], [0.4, 1, 2], [0.56, 2, 3], [0.69, 3, 4], [0.78, 4, 5], [1, 5, 6.9]] as const, LANDS = [[0.18, 1, 2], [0.48, 2, 3], [0.82, 3, 4], [1, 4, 5.4]] as const;
const among = (x: number, l: readonly (readonly [number, number, number])[]): number => { let was = 0; for (const [to, a, b] of l) { if (x < to) return a + (b - a) * (x - was) / (to - was); was = to; } return l[l.length - 1]![2]; };

export interface FolkOptions {
  /** how many there may be, staff and all */
  max: number; seed?: number; ways: Ways; flights: Flights; hour(): number;
  /** can this place be seen by whoever's playing? */
  seen(u: number, v: number, y: number): boolean;
  /** is it prayer time (men and women go) */
  prays?(): boolean;
}
const NAMES = ["Mr Alenjawi", "السيد المرزوقي", "Dr Fernwick", "Ms Tavarez", "السيدة الدوسري", "Mr Okonjo-Bell", "Marbella Tours", "Eng. Suresh K.", "عائلة الفهيد", "Ms Lindqvist", "Dune & Dhow Tours", "Mr Castellan"];
export const boardsNames: readonly string[] = NAMES;

export class Folk {
  readonly souls: Soul[] = [];
  readonly loose: Loose[] = [];
  readonly queues = new Map<string, Queue>();
  readonly desks: Desk[] = [];
  readonly nav: NavFloor[];
  /** the longest anybody has been held up just now, s, and how often somebody had to squeeze past */
  readonly stats = { squeezed: 0, noWay: 0 };
  private readonly by = new Map<string, Place[]>();
  private readonly taken = new Set<Place>();
  /** the seat whoever's playing has */
  private yours: Place | null = null;
  /** seats and places at tables within `r` that nobody has, nearest first */
  spare(u: number, v: number, y: number, r: number): Place[] {
    const d = (a: Place): number => Math.hypot(a.u - u, a.v - v);
    return this.d.places.filter(a => (a.kind === "seat" || a.kind === "table") && Math.abs(a.y - y) < 0.7 && d(a) < r && !this.taken.has(a) && !this.souls.some(p => p.on && Math.abs(p.y - y) < 1 && Math.hypot(p.u - a.u, p.v - a.v) < 0.45)).sort((a, b) => d(a) - d(b));
  }
  /** nobody else sits there while you do (null: you're up) */
  have(at: { u: number; v: number; y: number } | null): void {
    if (!at) { if (this.yours) { this.taken.delete(this.yours); this.yours = null; } return; }
    if (this.yours) return;
    const a = this.spare(at.u, at.v, at.y, 0.6)[0]; if (a) { this.yours = a; this.taken.add(a); }
  }
  private readonly pool: Party[] = [];
  private readonly grid = new Map<number, Soul[]>();
  private readonly r: () => number;
  private readonly you = { u: 0, v: 0, y: -99, on: false };
  /** just put here, not walked in: a moment in which whoever's here may take their places */
  private fresh = 0;
  private readonly last: number[] = [];
  private readonly up: number[] = []; private readonly down: number[] = [];
  private readonly glass = glassOf(1).line;
  private dt = 0; private due = 0; private n = 0; private hourly = 0;
  /** which gates are boarding now */
  readonly boarding = new Set<number>();
  /** the gates with a plane at them */
  readonly gates = new Set<number>();
  /** somebody's called for, or something's said (the sounds) */
  heard: ((what: "belt" | "scan" | "stamp" | "coin", u: number, v: number, y: number) => void) | null = null;

  constructor(readonly d: TerminalData, readonly o: FolkOptions) {
    this.r = rng(o.seed ?? 77);
    this.nav = d.nav.map(navOf);
    for (const p of d.places) { const k = `${p.of}/${p.kind}`; let l = this.by.get(k); if (!l) this.by.set(k, l = []); l.push(p); }
    for (const q of d.queues) this.queues.set(q.id, new Queue(q));
    d.movers.forEach((m, k) => { this.last.push(9); if (m.run && m.yb > m.ya + 1) this.up.push(k); if (m.run && m.yb < m.ya - 1 && m.hall === "immi") this.down.push(k); });
    this.cast();
  }
  places(of: string, kind: string): readonly Place[] { return this.by.get(`${of}/${kind}`) ?? []; }
  private all(kind: string, test: (of: string) => boolean): Place[] { const l: Place[] = []; for (const [k, v] of this.by) { const c = k.lastIndexOf("/"); if (k.slice(c + 1) === kind && test(k.slice(0, c))) l.push(...v); } return l; }

  // ---- who there is -------------------------------------------------------------------------------------------

  private soul(role: Role, sort: Sort, party: Party, r: () => number): Soul {
    const id = this.souls.length, s: Soul = {
      id, seed: Math.floor(r() * 1e9), role, sort, party, nth: party.all.length, child: false, woman: r() < 0.42, on: false, show: 0, going: false, level: 0, u: 0, v: 0, y: G, yaw: 0, speed: 0, gone: r() * 5,
      stance: "easy", sat: 0, sits: false, case_: false, pack: false, trolley: false, board: null, cart: false, meal: "", table: false, pace: 1.1, dodge: 0, side: 0, stuck: 0, hug: 0, mu: 0, mv: 0, mt: 0, q: null, path: [], seg: 0, script: null, ride: -1, busy: "", moved: false,
    };
    party.all.push(s); this.souls.push(s); return s;
  }
  private party(r: () => number, sort: Sort): Party { return { id: this.pool.length, seed: Math.floor(r() * 1e9), pace: 1.02 + r() * 0.42, all: [], at: new Map(), gate: 0, sort, sees: new Map() }; }
  private cast(): void {
    const r = this.r, lite = this.o.max < 200, N = this.o.max;
    // the staff, each at a place of theirs
    const staff = (of: string, kind: string, n: number, role: Role, desk = true): void => {
      const l = this.places(of, kind), c = this.places(of, "counter"), step = l.length / Math.max(1, Math.min(n, l.length));
      for (let k = 0; k < Math.min(n, l.length); k++) {
        const at = l[Math.floor(k * step + (l.length > n ? r() * Math.max(0, step - 1) : 0))]!, p = this.soul(role, "staff", this.party(r, "staff"), r);
        this.taken.add(at); this.put(p, at.u, at.v, at.level, at.yaw); p.on = true; p.show = 1; p.stance = "easy";
        let best: Place | null = null, bd = 9; for (const q of c) { const e = Math.hypot(q.u - at.u, q.v - at.v); if (e < bd && Math.cos(q.yaw - at.yaw) < -0.5) { bd = e; best = q; } }
        const D: Desk | null = desk && best ? { at: best, staff: p, by: null, machine: false } : null;
        if (D) this.desks.push(D);
        p.script = this.serves(p, at, D);
      }
    };
    const k = lite ? 0.5 : 1, n = (x: number): number => Math.max(1, Math.round(x * k));
    for (let c = 1; c <= 6; c++) staff(`checkin:${c}`, "desk", lite ? 1 : 2, "clerk");
    staff("info", "desk", n(2), "clerk"); staff("info2", "desk", 1, "clerk"); staff("gold", "desk", 1, "keeper"); staff("wrap", "desk", 1, "keeper"); staff("taxi", "desk", 1, "clerk"); staff("welcome", "desk", 1, "keeper"); staff("welcome2", "desk", 1, "keeper");
    for (let q = 0; q < 5; q++) if (q % 2 === 0) staff(`lane:${q}`, "desk", lite ? 1 : 2, "officer", false);
    staff("booth:a", "desk", 1, "officer"); staff("booth:b", "desk", n(3), "officer"); staff("in:a", "desk", 1, "officer"); staff("in:b", "desk", 2, "officer"); staff("in:c", "desk", n(2), "officer"); staff("visa", "desk", n(2), "officer");
    staff("customs", "desk", 2, "officer", false); staff("lost", "till", 1, "clerk"); staff("dutytill", "till", n(2), "keeper"); staff("lounge", "till", 1, "clerk");
    for (const g of [29, 30, 31, 32]) staff(`gate:${g}`, "desk", lite ? 1 : 2, "clerk");
    for (const of of [...new Set(this.d.places.map(p => p.of))]) if (/^shop:|^food:|^cart:/.test(of) && (!lite || r() < 0.55)) { staff(of, "till", of === "shop:tickets" || of === "shop:carhire" ? n(2) : 1, "keeper"); if (of === "shop:exchange") staff(of, "desk", n(2), "clerk"); }
    for (const c of this.places("kiosk", "counter")) this.desks.push({ at: c, staff: null, by: null, machine: true });
    for (const c of this.places("egate", "gate")) this.desks.push({ at: c, staff: null, by: null, machine: true });
    // cleaners and officers going about
    const about = (role: Role, spots: [Level, number, number][], cart: boolean): void => { const p = this.soul(role, "staff", this.party(r, "staff"), r); p.pace = 0.72 + r() * 0.2; p.cart = cart; const s = spots[0]!; this.about(p, s[1], s[2], s[0], 0); if (cart) p.stance = "push"; p.script = this.rounds(p, spots); };
    about("cleaner", [[0, 20, 146], [0, 92, 158], [0, 58, 104], [0, 8, 120]], true); about("officer", [[0, -46, 122], [0, -104, 116], [0, -80, 138], [0, 24, 142]], false);
    about("cleaner", [[1, 84, -40], [1, 88, -56], [1, 150, -28], [1, 74, -70], [1, 108, -60]], true); about("keeper", [[1, 50, 18], [1, 72, 20], [1, 98, 22], [1, 30, 18]], false); about("cleaner", [[0, -76, 58], [0, -106, 84], [0, -52, 80]], true);
    if (!lite) { about("officer", [[1, 96, -24], [1, 168, -60], [1, 210, 0], [1, 44, -34]], false); about("officer", [[1, -100, 90], [1, -73, 70], [1, -52, 56]], false); about("cleaner", [[1, 244, 38], [1, 226, 20], [1, 252, 56]], true); about("cleaner", [[1, 172, -60], [1, 158, -100], [1, 196, -10]], true); about("keeper", [[1, 60, 6], [1, 84, 16], [1, 40, 20]], false); about("keeper", [[1, 92, 28], [1, 104, 18], [1, 76, 19]], false); }
    // everybody else, in parties
    const left = N - this.souls.length, crew = lite ? 4 : 12, greeters = Math.round(left * 0.09);
    const make = (role: Role, sort: Sort, size: number): Party => {
      const y = this.party(r, sort);
      for (let q = 0; q < size; q++) {
        const p = this.soul(role, sort, y, r); p.pace = y.pace; p.side = size === 1 ? 0 : (q - (size - 1) / 2) * 0.82; p.child = size > 2 && q >= 2; if (size > 1 && q < 2 && sort !== "business" && sort !== "crew" && sort !== "student") p.woman = q === 1;
        if (p.child) p.pack = r() < 0.6;
      }
      this.pool.push(y); return y;
    };
    for (let q = 0; q < crew;) { const m = Math.min(crew - q, 3 + Math.floor(r() * 2)); make("crew", "crew", m); q += m; }
    for (let q = 0; q < greeters; q++) make("greets", r() < 0.4 ? "local" : "resident", 1);
    let g = left - crew - greeters;
    while (g > 0) { const x = r(), size = Math.min(g, x < 0.5 ? 1 : x < 0.76 ? 2 : x < 0.9 ? 3 : 4), role: Role = r() < 0.6 ? "leaves" : "lands", z = r(); make(role, size === 1 ? (z < 0.2 ? "local" : z < 0.52 ? "resident" : z < 0.68 ? "tourist" : z < 0.86 ? "business" : "student") : z < 0.34 ? "local" : z < 0.7 ? "resident" : z < 0.9 ? "tourist" : "pilgrim", size); g -= size; }
  }

  private put(p: Soul, u: number, v: number, level: Level, yaw: number): void { p.u = u; p.v = v; p.level = level; p.yaw = yaw; p.y = this.ground(level, u, v); p.speed = 0; }
  /** put down somewhere about there, where there's room (they were here all along) */
  private about(p: Soul, u: number, v: number, level: Level, yaw: number): void {
    const nav = this.nav[level]!;
    for (let k = 0; k < 60; k++) { const a = k * 2.4, d = 0.32 * Math.sqrt(k) * 1.3, x = u + Math.cos(a) * d, y = v + Math.sin(a) * d; if (nav.open(x, y) && !this.souls.some(o => o !== p && o.on && o.level === level && Math.hypot(o.u - x, o.v - y) < 0.62)) { u = x; v = y; break; } }
    this.put(p, u, v, level, yaw); p.on = true; p.show = 1;
  }
  /** the floor's height (before the doors the paving falls to the road) */
  private ground(level: Level, u: number, v: number): number {
    if (level) return U;
    if (v < 163) return G;
    const n = this.glass.near([u, v]), q = this.glass.p(n.a); return v > q[1] ? G + fall(n.d, u) : G;
  }

  // ---- the hall's day --------------------------------------------------------------------------------------------

  /** all of it a moment on. `you`: where whoever's playing is, on the plan */
  tick(dt: number, you: { u: number; v: number; y: number } | null): void {
    this.clock += dt;
    this.dt = dt = Math.min(dt, 0.1); this.n++;
    if (you && this.you.on && Math.hypot(you.u - this.you.u, you.v - this.you.v) + 3 * Math.abs(you.y - this.you.y) > 9) { this.fresh = 1.2; this.hourly = 0; } this.fresh -= dt;
    if (you) { this.you.u = you.u; this.you.v = you.v; this.you.y = you.y; this.you.on = true; } else this.you.on = false;
    if ((this.hourly -= dt) <= 0) { this.hourly = 1; this.look(); }
    this.grid.clear();
    for (const p of this.souls) if (p.on) { const k = key(p.u, p.v), l = this.grid.get(k); if (l) l.push(p); else this.grid.set(k, [p]); }
    for (let k = 0; k < this.last.length; k++) this.last[k]! += RUN * dt;
    for (const q of this.queues.values()) q.tick(dt, this.bar);
    for (const p of this.souls) {
      if (!p.script) continue;
      const was = p.on; let over = true; try { over = !!p.script.next().done; } catch (e) { if (!this.wrong) { this.wrong = true; console.warn("terminal folk", p.role, e); } }
      // (one brought to where you are: never up out of nothing before you; further off they come into sight)
      if (!was && p.on && p.moved) { p.moved = false; const far = Math.hypot(p.u - this.you.u, p.v - this.you.v), seen = this.o.seen(p.u, p.v, p.y); if (p.show === 1 && this.fresh <= 0 && far < (seen ? 48 : 18) && Math.abs(p.y - this.you.y) < 3) { this.away(p.party); continue; } if (seen) p.show = 0; }
      if (over) { p.script = null; p.on = false; p.show = 0; this.drop(p); }
      if (p.on) { p.show = clamp(p.show + (p.going ? -dt / 0.7 : dt / 0.5), 0, 1); p.sat = clamp(p.sat + (p.sits ? dt / 1.15 : -dt / 1.15), 0, 1); }
    }
    for (let k = this.loose.length - 1; k >= 0; k--) { const b = this.loose[k]!; if (b.gone) this.loose.splice(k, 1); else this.carry(b, dt); }
  }
  /** the carousels: bags of people who aren't here yet go round, and each new one comes down where there's a gap */
  private readonly due_: { belt: number; seed: number; owner: Soul | null }[] = [];
  private belts(): void {
    const want = Math.round(5 + 8 * bustle(this.o.hour()));
    for (const belt of [1, 2, 3]) {
      const on = this.loose.filter(b => b.belt === belt), wait = this.due_.filter(b => b.belt === belt);
      if (on.length + wait.length < want - belt && this.r() < 0.12) this.due_.push({ belt, seed: Math.floor(this.r() * 1e6), owner: null });
      if (!wait.length || on.length > 34) continue;
      for (const s of [6 + belt, 33 + belt]) if (on.every(b => { const d = Math.abs(((b.s - s) % ROUND + ROUND) % ROUND); return Math.min(d, ROUND - d) > 1.15; })) { const w = wait[0]!; this.due_.splice(this.due_.indexOf(w), 1); if (!w.owner || w.owner.on) this.comes(w.belt, w.seed, w.owner, s, 0); break; }
    }
  }
  private comes(belt: number, seed: number, owner: Soul | null, s: number, down: number): void { const b = this.bag(seed, [[0, 0, 0]], 0.45); b.belt = belt; b.s = s; b.owner = owner; b.down = down; b.tall = seed % 5 > 1; this.carry(b, 0); if (owner) this.heard?.("belt", b.u, b.v, G); }
  /** once a second: which gates board, and whether anybody else should come */
  private look(): void {
    this.belts(); if (this.you.on && this.clock > 2) this.company();
    this.boarding.clear(); this.gates.clear();
    // (its own gates only: the others' ways go off past its ends)
    for (const f of this.o.flights.departures) if (f.plane && this.queues.has(`gate:${f.gate}`)) { this.gates.add(f.gate); if (f.state === "boarding" || f.state === "final") this.boarding.add(f.gate); }
    if ((this.due -= 1) > 0) return;
    const b = bustle(this.o.hour()); let out = 0, all = 0;
    for (const y of this.pool) { all += y.all.length; if (y.all.some(p => p.script)) out += y.all.length; }
    if (out < all * b) { const free = this.pool.filter(y => !y.all.some(p => p.script)), y = free[Math.floor(this.r() * free.length)]; if (y) { this.begin(y, 0); this.due = 1 + this.r() * 3; return; } }
    this.due = 1.5;
  }
  private away(y: Party): void { for (const p of y.all) { p.script = null; p.on = false; p.show = 0; p.moved = false; this.drop(p); } }
  /**
   * The building's far bigger than there are people for, so they're where you are: parties a long way off, that you can't see,
   * take up their day in the hall you're in instead (where you can't see that either), till it has its share; then, half as
   * many, in those you're likely to go to next.
   */
  private company(): void {
    const Y = this.you, z = zone(Y.u, Y.v, Y.y > U - 1.5 ? 1 : 0), next = SHARE[z][2], full = Math.min(1.1, bustle(this.o.hour())) * this.o.max / 340, count = new Map<Zone, number>(), of = new Map<Soul, Zone>();
    for (const p of this.souls) if (p.on && p.sort !== "staff") { const q = zone(p.u, p.v, p.level); of.set(p, q); count.set(q, (count.get(q) ?? 0) + 1); }
    const less = (q: Zone, k: number): number => Math.round(SHARE[q][0] * full * k) - (count.get(q) ?? 0);
    // (there's always somebody at the rail for those who land)
    if (z === "arr" || z === "bag") { let rail = 0; for (const p of this.souls) if (p.on && p.role === "greets" && !p.party.sees.has("here")) rail++; if (rail < 15 * full) { const y = this.pool.find(q => q.all[0]!.role === "greets" && (!q.all[0]!.script || (q.sees.has("here") && !this.plain(q.all[0]!.u, q.all[0]!.v, q.all[0]!.y)))); if (y) { this.away(y); this.begin(y, this.r() < 0.4 ? 0 : 1); y.all[0]!.moved = true; } } }
    if (z === "dep") this.lines(y => !y.sees.has("host") && !y.sees.has("met") && y.all.every(p => !p.on || (!p.q && !p.sits && Math.hypot(p.u - Y.u, p.v - Y.v) > 40 && !this.o.seen(p.u, p.v, p.y))));
    // (the long halls: enough of them by you, not all at the other end; so some of those there come over)
    let by = 99; if (z === "gate" || z === "dep") { by = 0; for (const [p, q] of of) if (q === z && Math.hypot(p.u - Y.u, p.v - Y.v) < 32) by++; }
    const thin = Math.round(SHARE[z][0] * full * 0.32) - by;
    const room = less(z, 1) >= 3; let want = z, n = Math.max(less(z, 1), thin); if (n < 3) { want = next[this.n % next.length]!; n = less(want, 0.62); } if (n < 3) return;
    let out = 0, all = 0; for (const y of this.pool) { all += y.all.length; if (y.all.some(p => p.script)) out += y.all.length; }
    const roles = SHARE[want][1], more = out < all * bustle(this.o.hour()), free = (y: Party): boolean => roles.includes(y.all[0]!.role) && (more || y.all.some(p => p.script)) && !y.sees.has("host") && !y.sees.has("met") && y.all.every(p => !p.on || ((of.get(p) !== z || (thin >= 3 && !p.q)) && (of.get(p) !== want || (want === z && thin >= 3)) && Math.hypot(p.u - Y.u, p.v - Y.v) > 40 && !this.o.seen(p.u, p.v, p.y)));
    const l = this.pool.filter(y => free(y) && (room || want !== z || y.all.some(p => of.get(p) === z)));
    for (let k = 0; k < (this.fresh > 0 ? 40 : 5) && n > 2 && l.length; k++) { const y = l.splice(Math.floor(this.r() * l.length), 1)[0]!; this.away(y); this.scene(y, want); for (const p of y.all) p.moved = true; n -= y.all.length; }
  }
  /** a party's day taken up in that part of the building, somewhere not far from you */
  private scene(y: Party, z: Zone): void {
    const r = this.r, x = r(), Y = this.you, set = (k: string, v: unknown): void => { y.sees.set(k, v); }, solo = y.all.length === 1;
    const by = (l: readonly Place[], reach = 62): Place | null => { let f = l.filter(a => !this.taken.has(a) && zone(a.u, a.v, a.level) === z && !this.plain(a.u, a.v, a.y)), g = f.filter(a => Math.hypot(a.u - Y.u, a.v - Y.v) < reach), h = r() < 0.8 ? g.filter(a => Math.hypot(a.u - Y.u, a.v - Y.v) < 27) : g; if (h.length) f = h; else if (g.length) f = g; return f[Math.floor(r() * f.length)] ?? null; };
    const seat = (test: (of: string) => boolean = of => of === "seat" || of.startsWith("wait:") || of === "kerbseat" || of === "taxirank"): P2 | null => { const a = by(this.all("seat", test)); return a ? [a.u, a.v] : null; };
    const stroll = (stage: number): void => { const at = this.somewhere(z); this.begin(y, stage); if (at) set("start", at); };
    if (y.all[0]!.role === "crew") { stroll(z === "dep" ? 0 : 2); return; }
    if (y.all[0]!.role === "greets") { this.begin(y, 1); return; }
    switch (z) {
      case "kerb": {
        const land = y.all[0]!.role === "lands", s = land && x < 0.7 ? seat() : null; stroll(land ? 5 : 0); if (land) set("rest", s ?? y.sees.get("start")); else if (x < 0.8) set("bye", 15 + r() * 60);
        return;
      }
      case "dep": {
        // (mostly in the line nearest you that isn't long already)
        if (x < 0.46) {
          const row = r() < 0.72 ? this.row() : 0; this.begin(y, 1 + r() * 0.99); if (row) set("row", row); return;
        }
        if (x < 0.66) { const t = x > 0.57 ? by(this.all("table", of => of === "shop:kiosk1" || of === "shop:cafe")) : null, s = t ? [t.u, t.v] as P2 : seat(of => of === "seat"); if (s) { this.begin(y, 0.9); set("early", s); return; } }
        stroll(0); if (x > 0.84 && solo) set("first", ["shop:kiosk1", "cart:scarves", "cart:nuts", "gold", "info2", "shop:cafe", "cart:pearls"][Math.floor(r() * 7)]); return;
      }
      case "arr": { if (x < 0.4) { this.begin(y, 4 + r()); return; } const s = x < 0.68 ? by([...this.all("seat", of => of === "seat"), ...this.all("table", of => of === "shop:kiosk2" || of === "shop:arrcafe")]) : null; stroll(4); if (s) set("rest", [s.u, s.v]); return; }
      case "bag": if (x < 0.86) { this.begin(y, 3 + r() * 0.99); if (r() < 0.6) { const a = by([1, 2, 3].flatMap(k => this.places(`belt:${k}`, "belt")), 34); if (a) { set("belt", +a.of.slice(5)); set("by", [a.u, a.v]); } } } else stroll(4); return;
      case "immi": if (x < 0.8) this.begin(y, 1 + r() * 1.9); else { this.begin(y, 2.95); set("start", [-64 + r() * 36, 44 + r() * 46]); } return;
      case "corr": stroll(0.5); return;
      case "sec": if (x < 0.8) this.begin(y, 2 + r() * 1.99); else { this.begin(y, 3.95); set("start", [94 + r() * 16, 44 + r() * 38]); } return;
      case "duty": { this.begin(y, 4.5); if (x < 0.85) { const a = by(this.places("duty", "browse"), 44); if (a) set("scent", [a.u, a.v]); } else { const at = this.somewhere(z); if (at) set("start", at); } return; }
      case "food": {
        this.begin(y, 5.5); y.gate = 0; set("plan", ["food"]);
        if (x < 0.86) { const a = by(this.places("food", "table"), 34); if (a) set("tfood", [a.u, a.v]); return; }
        const k = Math.floor(r() * 6), c = this.places(`food:${k}`, "counter")[0]; if (c) { set("atfood", `food:${k}`); set("start", [c.u + (r() - 0.5) * 3, c.v + 2 + r() * 3]); } return;
      }
      case "souq": {
        if (x > 0.72) { stroll(5.5); return; } this.begin(y, 5.5); y.gate = 0;
        if (x < 0.44) { const a = by(this.all("browse", of => of.startsWith("shop:") || of.startsWith("cart:"))); if (a) set("plan", [a.of]); return; }
        if (x < 0.56) { const a = by(this.all("table", of => of === "shop:coffee" || of === "shop:snack")); if (a) { set("plan", ["coffee"]); set("atcoffee", a.of); set("tcoffee", [a.u, a.v]); return; } }
        set("plan", []); const s = seat(); if (s) set("by", s); return;
      }
      case "gate": {
        if (x > 0.8) { stroll(5.5); return; } this.begin(y, 5.5); if (y.gate && x < 0.16) return; y.gate = 0;
        if (x < 0.38) { const a = by(this.places("shop:gatecafe", "table")); if (a && Math.hypot(a.u - Y.u, a.v - Y.v) < 40) { set("plan", ["coffee"]); set("atcoffee", "shop:gatecafe"); set("tcoffee", [a.u, a.v]); return; } }
        set("plan", []); const s = seat(); if (s) set("by", s);
      }
    }
  }
  /** in plain sight, and near: nobody's put there */
  private plain(u: number, v: number, y: number): boolean { const e = Math.hypot(u - this.you.u, v - this.you.v); return this.fresh > 0 ? e < 3 : e < 18 || (e < 48 && this.o.seen(u, v, y)); }
  /** the check-in line nearest you that isn't long already */
  private row(): number {
    const Y = this.you, line = (n: number): number => { const a = this.places(`checkin:${n}`, "desk")[0]; return a ? Math.hypot(a.u - Y.u, a.v - Y.v) + (this.queues.get(`checkin:${n}`)!.members.length > 13 ? 90 : 0) : 999; };
    return [1, 2, 3, 4, 5, 6].reduce((a, b) => line(b) < line(a) ? b : a);
  }
  /** that line kept going: one more party at its end, or on their way to it if you'd see them come to be there */
  private lines(free: (y: Party) => boolean): void {
    const row = this.row(), q = this.queues.get(`checkin:${row}`)!, r = this.r; if (q.members.length + q.late.length > 9) return;
    let to = 0; for (const p of this.souls) if (p.on && !p.q && p.party.sees.get("lined") === row) to++; if (q.members.length + to > 11) return;
    const l = this.pool.filter(y => y.all[0]!.role === "leaves" && y.all.length < 5 && free(y)), y = l[Math.floor(r() * l.length)]; if (!y) return;
    const m = q.members[q.members.length - 1], e = q.line.p(Math.min(q.L, m?.q ? m.q.s + q.room(m) : 0)), here = !this.plain(e[0], e[1], G), at = here ? null : this.somewhere("dep"); if (!here && (!at || this.plain(at[0], at[1], G))) return;
    this.away(y); this.begin(y, here ? 1 : 0); y.sees.set("row", row); y.sees.set("lined", row);
    if (at) { y.sees.set("start", at); y.sees.set("early", null); y.sees.set("kiosk", false); y.sees.set("wrap", false); }
    for (const p of y.all) p.moved = true;
  }
  /** open floor in that part, not in a line's way, near you if there's some */
  private somewhere(z: Zone): P2 | null {
    const Y = this.you, lvl: Level = z === "kerb" || z === "dep" || z === "arr" || z === "bag" ? 0 : 1, nav = this.nav[lvl]!;
    for (let k = 0; k < 60; k++) { const a = this.r() * TAU, d = 8 + this.r() * (18 + k), u = Y.u + Math.sin(a) * d, v = Y.v + Math.cos(a) * d; if (zone(u, v, lvl) === z && nav.free(u, v) && !this.plain(u, v, lvl ? U : G)) return [u, v]; }
    for (let k = 0; k < 40; k++) { const c = Math.floor(this.r() * nav.c.length), m = nav.mid(c); if (nav.c[c] === 2 && zone(m[0], m[1], lvl) === z) return m; }
    return null;
  }
  /** everybody somewhere in their day already, as it is when you come in */
  fill(): void {
    for (const belt of [1, 2, 3]) { const n = Math.round(5 + 8 * bustle(this.o.hour())) - belt; for (let k = 0; k < n; k++) this.comes(belt, Math.floor(this.r() * 1e6), null, (k + this.r() * 0.6) * ROUND / n, 1); }
    this.look(); this.grid.clear();
    const b = bustle(this.o.hour());
    let out = 0, all = 0; for (const y of this.pool) all += y.all.length;
    for (const y of this.pool) { if (out > all * b) break; if (y.all.some(p => p.script)) continue; out += y.all.length; this.begin(y, y.all[0]!.role === "lands" ? among(this.r(), LANDS) : y.all[0]!.role === "leaves" ? among(this.r(), LEAVES) : 1 + this.r() * 5); }
  }
  private begin(y: Party, stage: number): void {
    const r = this.r; y.at.clear(); y.sees.clear();
    const here = [...this.gates]; y.gate = here.length && r() < 0.66 ? here[Math.floor(r() * here.length)]! : 0;
    const role = y.all[0]!.role, cases = y.sort === "student" ? 0.6 : y.sort === "business" ? 0.75 : 0.9, trolley = y.all.length > 2 && r() < 0.7;
    for (const p of y.all) {
      p.going = false; p.show = 0; p.sat = 0; p.sits = false; p.stance = "easy"; p.stuck = 0; p.dodge = 0; p.ride = -1; p.q = null; p.on = false; p.busy = ""; p.board = null; p.meal = ""; p.level = (role === "leaves" && stage >= 2) || (role === "lands" && stage < 3) || (role === "crew" && stage >= 1 && stage <= 3) ? 1 : 0;
      const has = !p.child && r() < cases; p.trolley = role === "leaves" && trolley && p.nth === 0 && stage < 2; p.case_ = has && !p.trolley && (role === "crew" || role === "leaves"); p.pack = p.child ? p.pack : y.sort === "student" || y.sort === "tourist" ? r() < 0.8 : r() < 0.22;
      if (role === "greets") p.board = r() < 0.55 ? NAMES[(p.id * 5) % NAMES.length]! : null;
      p.script = role === "leaves" ? this.leaves(p, stage) : role === "lands" ? this.lands(p, stage) : role === "crew" ? this.crews(p, stage) : this.greets(p, stage);
    }
  }
  private readonly held = new Map<Soul, Set<Place>>(); private readonly at = new Map<Soul, Desk>();
  private take(p: Soul, at: Place): void { this.taken.add(at); let s = this.held.get(p); if (!s) this.held.set(p, s = new Set()); s.add(at); }
  /** let go of whatever place or desk was theirs */
  private drop(p: Soul): void { const s = this.held.get(p); if (s) { for (const a of s) this.taken.delete(a); s.clear(); } const d = this.at.get(p); if (d) { d.by = null; this.at.delete(p); } if (p.q) p.q.of.leave(p); for (const q of this.queues.values()) { const k = q.late.indexOf(p); if (k >= 0) q.late.splice(k, 1); } }

  // ---- how they get about -----------------------------------------------------------------------------------------

  private *wait(p: Soul, secs: number): Generator<void, void, void> { for (let t = 0; t < secs; t += this.dt) { this.halt(p); yield; } }
  private halt(p: Soul): void {
    p.speed = Math.max(0, p.speed - 2.5 * this.dt);
    if (p.q || p.sits || p.sat > 0 || p.busy === "desk") return;
    // (somebody can't get by: a step back out of their way)
    let x = 0, y = 0; this.around(p, 0.85, (o, a, b, d) => { if (o.stuck > 0.9 && d > 1e-4) { x -= a / d; y -= b / d; } });
    const l = Math.hypot(x, y); if (l < 0.1) return;
    const nav = this.nav[p.level]!, w = 0.5 * this.dt; x /= l; y /= l;
    for (const [c, q] of [[1, 0], [0.7, 0.7], [0.7, -0.7]] as const) if (this.free(p, p.u + (x * c - y * q) * w, p.v + (y * c + x * q) * w, nav)) { p.u += (x * c - y * q) * w; p.v += (y * c + x * q) * w; p.gone += w; p.speed = Math.min(0.5, p.speed + 4 * this.dt); break; }
  }
  private face(p: Soul, yaw: number, rate = 2.6): boolean { const e = wrap(yaw - p.yaw); p.yaw += clamp(e, -rate * this.dt, rate * this.dt) * Math.min(1, 0.35 + Math.abs(e)); return Math.abs(e) < 0.06; }
  private *turn(p: Soul, yaw: number): Generator<void, void, void> { for (let t = 0; t < 3 && !this.face(p, yaw); t += this.dt) { this.halt(p); yield; } }

  /** walk there; `near`: good enough, if somebody's standing where they'd have stood */
  private *go(p: Soul, u: number, v: number, near = 0.9, side = p.side): Generator<void, boolean, void> {
    let turns = 0;
    for (;;) {
      let way: P2[] | null | undefined;
      this.o.ways.ask(p.level, [p.u, p.v], [u, v], (p.party.seed + turns * 977) | 1, w => { way = w; });
      while (way === undefined) { this.halt(p); yield; }
      if (!way) { this.stats.noWay++; return false; }
      p.path = [[p.u, p.v], ...way]; p.seg = 1; p.stuck = 0; p.mt = 0; p.mu = p.u; p.mv = p.v; p.hug = 0;
      let done = false;
      while (!done) {
        const e = this.along(p, near, side);
        if (e > 0) { done = true; break; }
        if (p.stuck > 3.5 + (p.id % 5) * 0.4 && turns < 6 || p.stuck > 30) break;
        yield;
      }
      if (done) return true;
      turns++;
      // (a step to the side, and another way round)
      yield* this.wait(p, 0.3 + (p.id % 7) * 0.12);
    }
  }
  /** a moment of walking along their path; 1: there */
  private along(p: Soul, near: number, side: number): number {
    const dt = this.dt, P = p.path, n = P.length, nav = this.nav[p.level]!;
    // how far along they are
    let a = P[p.seg - 1]!, b = P[p.seg]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, t = ((p.u - a[0]) * (b[0] - a[0]) + (p.v - a[1]) * (b[1] - a[1])) / (L * L);
    // (past the corner when they're at it, or can see round it)
    while (p.seg < n - 1 && (t > 1 - 0.18 / L || (Math.hypot(b[0] - p.u, b[1] - p.v) < 1.1 && (this.n + p.id) % 4 === 0 && nav.clear([p.u, p.v], P[p.seg + 1]!)))) { p.seg++; a = b; b = P[p.seg]!; L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6; t = ((p.u - a[0]) * (b[0] - a[0]) + (p.v - a[1]) * (b[1] - a[1])) / (L * L); }
    let left = Math.hypot(b[0] - p.u, b[1] - p.v); const last = p.seg === n - 1; for (let k = p.seg + 1; k < n; k++) left += Math.hypot(P[k]![0] - P[k - 1]![0], P[k]![1] - P[k - 1]![1]);
    if (last && left < 0.07) { p.speed = 0; return 1; }
    // a point a little ahead of them on it, and to the side they keep to
    p.hug -= dt; let look = p.hug > 0 ? 0.14 : 0.85, k = p.seg, cu = p.u, cv = p.v, on = clamp(t, 0, 1), su = a[0] + (b[0] - a[0]) * on, sv = a[1] + (b[1] - a[1]) * on; const su0 = su, sv0 = sv;
    for (;;) { const e = P[k]!, d = Math.hypot(e[0] - su, e[1] - sv); if (d >= look || k === n - 1) { const f = Math.min(1, look / (d || 1e-6)); cu = su + (e[0] - su) * f; cv = sv + (e[1] - sv) * f; break; } look -= d; su = e[0]; sv = e[1]; k++; }
    const du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L, fade = clamp((left - 0.5) / 2, 0, 1), off = p.hug > 0 ? 0 : (side + p.dodge) * fade;
    if (Math.abs(off) > 0.02) for (const f of [1, 0.5]) { const x = cu - dv * off * f, y = cv + du * off * f; if (nav.open(x, y) && nav.open((p.u + x) / 2, (p.v + y) / 2)) { cu = x; cv = y; break; } }
    let mu = cu - p.u, mv = cv - p.v; const ml = Math.hypot(mu, mv) || 1e-6; mu /= ml; mv /= ml;
    const yaw = Math.atan2(mu, mv), err = Math.abs(wrap(yaw - p.yaw));
    let v = Math.min(p.pace, Math.sqrt(1.7 * left) + 0.04) * Math.max(0.12, Math.cos(Math.min(1.5, err)));
    // who's in the way
    let want = 0, crowd = false;
    this.around(p, 2.3, (o, eu, ev, d) => {
      const ahead = eu * mu + ev * mv; if (ahead < 0.05) return;
      const lat = eu * mv - ev * mu, same = o.speed > 0.15 && Math.cos(o.yaw - yaw) > 0.4;
      if (Math.abs(lat) > 0.66) return;
      if (o.party === p.party && same) { if (d < 0.75) v = Math.min(v, o.speed * 0.9 + 0.05); return; }
      if (same) { v = Math.min(v, Math.max(0, o.speed + (d - (o.case_ ? 1.35 : 0.95)) * 0.8)); if (o.speed < p.pace * 0.75) want += (lat > 0 ? 1 : -1) * 0.5; }
      else { want += (Math.abs(lat) < 0.22 && o.speed > 0.1 ? 1 : lat > 0 ? 1 : -1) * (1.15 - ahead * 0.4); if (ahead < 0.85) v = Math.min(v, 0.18 + Math.max(0, ahead - 0.5)); }
      if (d < 0.62) crowd = true;
    });
    // (`lat` > 0: they're on the left; so step to the right, which is + along the way's right)
    p.dodge += clamp(clamp(want, -1, 1) * 0.85 - p.dodge, -1.7 * dt, 1.7 * dt);
    if (last && left < near && (crowd || p.stuck > 0.4)) { p.speed = 0; return 1; }
    p.speed += clamp(v - p.speed, -3 * dt, 1.5 * dt); if (p.speed < 0) p.speed = 0;
    this.face(p, yaw, 3.6);
    const step = Math.min(p.speed * dt, left);
    if ((p.mt += dt) > 1.5) { if (Math.hypot(p.u - p.mu, p.v - p.mv) < 0.14) p.stuck += 1.5; p.mt = 0; p.mu = p.u; p.mv = p.v; }
    if (step < 1e-5) { p.stuck += dt; return 0; }
    // (a corner cut too close: along the way itself for a bit)
    if (!nav.open(p.u + mu * step, p.v + mv * step) && nav.open(p.u, p.v) && p.hug <= 0) p.hug = 1;
    if (this.free(p, p.u + mu * step, p.v + mv * step, nav)) { p.u += mu * step; p.v += mv * step; p.gone += step; p.stuck = Math.max(0, p.stuck - dt); }
    else {
      // round whoever it is (or a corner): a little to one side, or the other; else straight back towards the way
      const s = p.dodge >= 0 ? 1 : -1; let went = false;
      for (const [c, q] of [[0.7, 0.7 * s], [0.7, -0.7 * s], [0.2, s], [0.2, -s]] as const) { const x = p.u + (mu * c - mv * q) * step * 0.8, y = p.v + (mv * c + mu * q) * step * 0.8; if (this.free(p, x, y, nav)) { p.u = x; p.v = y; p.gone += step * 0.8; went = true; break; } }
      if (!went) { const x = su0 - p.u, y = sv0 - p.v, l = Math.hypot(x, y); if (l > 0.05) { const f = Math.min(1, step * 0.8 / l); if (this.free(p, p.u + x * f, p.v + y * f, nav)) { p.u += x * f; p.v += y * f; went = true; } } }
      p.stuck += went ? dt * 0.4 : dt; if (!went) p.speed *= Math.max(0, 1 - 5 * dt);
    }
    p.y = this.ground(p.level, p.u, p.v);
    return 0;
  }
  /** everybody within `r` of somebody, on their floor (and you) */
  private around(p: Soul, r: number, f: (o: { speed: number; yaw: number; party: Party | null; case_: boolean; stuck: number }, du: number, dv: number, d: number) => void): void {
    const i0 = Math.floor((p.u - r) / 2), i1 = Math.floor((p.u + r) / 2), j0 = Math.floor((p.v - r) / 2), j1 = Math.floor((p.v + r) / 2);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = this.grid.get(i * 4096 + j); if (l) for (const o of l) if (o !== p && Math.abs(o.y - p.y) < 1.5) { const a = o.u - p.u, b = o.v - p.v, d = Math.hypot(a, b); if (d < r) f(o, a, b, d); } }
    if (this.you.on && Math.abs(this.you.y - p.y) < 1.5) { const a = this.you.u - p.u, b = this.you.v - p.v, d = Math.hypot(a, b); if (d < r) f(YOU, a, b, d); }
  }
  /** may they step there: floor, and nobody nearer than a shoulder's width who isn't already, and then not nearer still */
  private free(p: Soul, u: number, v: number, nav: NavFloor): boolean {
    if (!nav.open(u, v) && nav.open(p.u, p.v)) return false;
    const min = p.stuck > 20 ? 0.22 : p.stuck > 9 ? 0.34 : APART; let ok = true;
    this.around(p, 0.9, (_o, a, b, d) => { const x = p.u + a - u, y = p.v + b - v, e = Math.hypot(x, y); if (e < min && e < d - 1e-7) ok = false; });
    if (ok && min < APART) this.stats.squeezed++;
    return ok;
  }

  private readonly bar = (p: Soul, u: number, v: number): boolean => { let no = false; this.around(p, 0.9, (o, a, b, d) => { if ((o as Soul).q || o.party === p.party) return; const e = Math.hypot(p.u + a - u, p.v + b - v); if (e < APART + 0.06 && e < d) no = true; }); return no; };

  /** up or down a moving stair, or along a walk */
  private *rides(p: Soul, k: number): Generator<void, void, void> {
    const m: Mover = this.d.movers[k]!, L = lengthOf(m), du = (m.b[0] - m.a[0]) / L, dv = (m.b[1] - m.a[1]) / L, yaw = Math.atan2(du, dv), flat = m.ya === m.yb;
    // (its foot, then on, one behind another)
    yield* this.go(p, m.a[0] - du * 0.75, m.a[1] - dv * 0.75, 1.1, 0);
    while (this.last[k]! < 0.95) { this.halt(p); this.face(p, yaw); yield; }
    this.last[k] = 0; p.ride = k; p.stance = p.case_ ? "pull" : "easy";
    const u0 = p.u, v0 = p.v, back = (p.u - m.a[0]) * du + (p.v - m.a[1]) * dv; let s = back;
    while (s < L + 0.35) {
      let walk = s < 0.25 ? 0.75 : flat ? p.pace * 0.62 : s > L - 0.3 ? 0.8 : 0; if (flat && s < L - 0.5 && this.behind(p, du, dv)) walk = 0;
      s += (RUN * (s > 0 ? 1 : 0) + walk * (s > 0 ? (flat ? 1 : 0.5) : 1)) * this.dt;
      const e = Math.max(0, 1 - (s - back) / 1.1); p.speed = walk; p.gone += walk * this.dt;
      p.u = m.a[0] + du * s + (u0 - m.a[0] - du * back) * e; p.v = m.a[1] + dv * s + (v0 - m.a[1] - dv * back) * e; p.y = m.ya + rise(m, clamp(s, 0, L)) + (s > 0 && s < L ? 0.012 : 0); this.face(p, yaw, 4);
      if (!flat && s > L / 2 && p.level === (m.ya > U - 1 ? 1 : 0)) p.level = m.yb > U - 1 ? 1 : 0;
      yield;
    }
    p.ride = -1; p.y = this.ground(p.level, p.u, p.v);
  }

  /** is there somebody close before them, that way? */
  private behind(p: Soul, du: number, dv: number): boolean { let near = false; this.around(p, 1.25, (_o, a, b) => { if (a * du + b * dv > 0.05 && Math.abs(a * dv - b * du) < 0.6) near = true; }); return near; }
  /** wait in a line till it's their turn at one of its desks */
  /** where those stand who can't get into a line yet: on from its end, and round whatever's there */
  private backOf(q: Queue): P2[] {
    if (q.back) return q.back;
    const nav = this.nav[q.level]!, e = q.line.p(q.L), t = q.line.dir(q.L - 0.1), out: P2[] = [], others = [...this.queues.values()].filter(o => o.level === q.level);
    const free = (x: number, y: number): boolean => nav.open(x, y) && nav.open(x + 0.2, y) && nav.open(x - 0.2, y) && nav.open(x, y + 0.2) && nav.open(x, y - 0.2) && !out.some(o => Math.hypot(o[0] - x, o[1] - y) < 0.7) && !others.some(o => o !== q && o.line.near([x, y]).d < 0.6);
    let u = e[0], v = e[1], a = Math.atan2(t[0], t[1]);
    // (straight on if they can, else the way that turns least and has the most room after it)
    while (out.length < 30) {
      let best = 9, at: P2 | null = null, to = a;
      for (const step of out.length ? [0.8] : [0.6, 0.9, 1.2, 1.5]) {
        for (let k = -8; k <= 8; k++) { const b = a + k * Math.PI / 12, x = u + Math.sin(b) * step, y = v + Math.cos(b) * step; if (!free(x, y)) continue; let room = 0; while (room < 6 && free(x + Math.sin(b) * 0.8 * (room + 1), y + Math.cos(b) * 0.8 * (room + 1))) room++; const cost = Math.abs(k) * 0.12 + (6 - room) * 0.1; if (cost < best) { best = cost; at = [x, y]; to = b; } }
        if (at) break;
      }
      if (!at) break;
      [u, v] = at; a = to; out.push(at);
    }
    if (!out.length) out.push([e[0] + t[0] * 0.5, e[1] + t[1] * 0.5]);
    return q.back = out;
  }
  /** to a line's end and into it, in turn (`stop`: they needn't after all) */
  private *joins(p: Soul, q: Queue, stop: () => boolean = () => false): Generator<void, boolean, void> {
    const spots = this.backOf(q), t = q.line.dir(q.L - 0.1), first = spots[0]!; yield* this.go(p, first[0], first[1], q.late.length > 4 ? 6 : 3.2, 0);
    q.late.push(p); let was = 0;
    for (;;) {
      const i = q.late.indexOf(p); if (stop() || i < 0) { if (i >= 0) q.late.splice(i, 1); return false; }
      const at = spots[Math.min(i, spots.length - 1)]!, d = Math.hypot(at[0] - p.u, at[1] - p.v);
      // (the first of them, or the next if the first can't get there; nobody holds everybody up)
      const far = (o: Soul): number => Math.hypot(first[0] - o.u, first[1] - o.v), one = q.late[0]!;
      if (!q.full && (i === 0 ? far(p) < 1 : far(p) < 0.8 && (far(one) > 1.6 || !one.script))) { q.late.splice(i, 1); q.join(p); return true; }
      if (d > (i >= spots.length ? 2 + (i - spots.length) * 0.4 : was === i ? 1.1 : 0.45)) { was = i; yield* this.go(p, at[0], at[1], i >= spots.length ? 1.8 : 0.3, 0); }
      this.halt(p); const on = i ? spots[Math.min(i, spots.length) - 1]! : [p.u - t[0], p.v - t[1]]; this.face(p, Math.atan2(on[0]! - p.u, on[1]! - p.v)); yield;
    }
  }
  private *queue(p: Soul, id: string, take: (d: Desk) => boolean = () => true): Generator<void, Desk | null, void> {
    const q = this.queues.get(id)!;
    if (!p.q) {
      yield* this.joins(p, q);
    }
    p.busy = "queue"; p.stance = p.case_ ? "pull" : p.trolley ? "push" : p.id % 3 === 0 ? "phone" : p.id % 5 === 1 ? "fold" : "easy";
    let d: Desk | null = null;
    while (!d) { yield; if (q.members[0] === p && p.q!.s < 0.12) d = this.desk(q.desks, p, take); }
    q.leave(p); p.busy = "";
    return d;
  }
  /** a counter that's free, of somebody's (the nearest) */
  private desk(of: string, p: Soul, take: (d: Desk) => boolean = () => true): Desk | null {
    let best: Desk | null = null, bd = Infinity;
    for (const d of this.desks) if (!d.by && (d.at.of === of || d.at.of.startsWith(`${of}:`)) && take(d)) { const e = Math.hypot(d.at.u - p.u, d.at.v - p.v) + ((d.at.u * 7 + p.id) % 3); if (e < bd) { bd = e; best = d; } }
    if (best) { best.by = p; this.at.set(p, best); }
    return best;
  }
  /** at a counter: there, a word or two, papers over it, and done */
  private *counter(p: Soul, d: Desk, secs: number): Generator<void, void, void> {
    yield* this.go(p, d.at.u, d.at.v, 0.5, 0); yield* this.turn(p, d.at.yaw);
    p.busy = "desk"; const base: Stance = p.case_ ? "pull" : p.trolley ? "push" : "easy"; p.stance = base;
    yield* this.wait(p, 0.7); p.stance = "reach"; yield* this.wait(p, 1.6); p.stance = base; yield* this.wait(p, secs * 0.6); p.stance = "reach"; yield* this.wait(p, 1.4); p.stance = base; yield* this.wait(p, secs * 0.25);
    p.busy = "";
  }
  private free_(p: Soul): void { const d = this.at.get(p); if (d) { d.by = null; this.at.delete(p); } }
  /** a place of this kind nobody has, near `u, v` or any */
  private spot(p: Soul, l: readonly Place[], near?: P2, among = 6): Place | null {
    const free = l.filter(a => !this.taken.has(a) && a.level === p.level); if (!free.length) return null;
    if (near) free.sort((a, b) => Math.hypot(a.u - near[0], a.v - near[1]) - Math.hypot(b.u - near[0], b.v - near[1]));
    const a = near ? free[Math.floor(this.r() * Math.min(among, free.length))]! : free[Math.floor(this.r() * free.length)]!; this.take(p, a); return a;
  }
  private let_(p: Soul, a: Place): void { this.taken.delete(a); this.held.get(p)?.delete(a); }

  /** sit down there, for as long as `till` says, and up again */
  private *sit(p: Soul, a: Place, till: (t: number) => boolean, snap = false): Generator<void, void, void> {
    const su = Math.sin(a.yaw), sv = Math.cos(a.yaw), at: P2 = [a.u + su * 0.16, a.v + sv * 0.16];
    if (snap) { this.put(p, at[0], at[1], a.level, a.yaw); p.table = a.kind === "table"; p.sat = 1; p.on = true; p.show = 1; }
    else {
      const f = this.front(a); if (!(yield* this.go(p, f[0], f[1], 0.35, 0)) || Math.hypot(p.u - f[0], p.v - f[1]) > 0.8) { this.let_(p, a); return; }
      yield* this.turn(p, a.yaw);
    }
    // (a case stands beside them; down they go, backwards onto it)
    p.sits = true; p.busy = "sit"; const u0 = p.u, v0 = p.v; const table = p.table = a.kind === "table", h = this.o.hour(), doze = !table && !p.child && this.r() < (h < 6 || h > 23 ? 0.34 : 0.1), how = (): Stance => { const x = this.r(); return doze ? "doze" : table ? (x < 0.62 ? "eat" : x < 0.72 ? "phone" : "easy") : x < 0.5 ? "phone" : "easy"; };
    p.stance = doze ? "easy" : how(); if (table && snap) p.meal = a.of === "food" ? "tray" : "cup";
    while (p.sat < 1) { const e = ease(p.sat); p.u = u0 + (at[0] - u0) * e; p.v = v0 + (at[1] - v0) * e; this.halt(p); this.face(p, a.yaw); yield; }
    p.u = at[0]; p.v = at[1]; p.speed = 0; if (table) p.meal = a.of === "food" ? "tray" : "cup"; if (doze) p.stance = "doze";
    let next = 8 + this.r() * 30;
    for (let t = 0; !till(t); t += this.dt) { if (t > next) { next = t + 10 + this.r() * 40; if (!doze) p.stance = how(); } yield; }
    const f = this.front(a); p.sits = false; p.stance = "easy"; p.meal = "";
    while (p.sat > 0) { const e = ease(p.sat); p.u = f[0] + (at[0] - f[0]) * e; p.v = f[1] + (at[1] - f[1]) * e; yield; }
    p.busy = ""; this.let_(p, a);
  }
  /** where somebody stands before they sit down there */
  private front(a: Place): P2 { const s = Math.sin(a.yaw), c = Math.cos(a.yaw), nav = this.nav[a.level]!; for (const d of [0.5, 0.62, 0.75, 0.9]) if (nav.open(a.u + s * d, a.v + c * d)) return [a.u + s * d, a.v + c * d]; const k = nav.near(a.u, a.v, 1.6); return k >= 0 ? nav.mid(k) : [a.u + s * 0.6, a.v + c * 0.6]; }

  /** begun in the middle of a floor, with the rest of theirs (false: they aren't) */
  private starts(p: Soul, level: Level): boolean { const st = p.party.sees.get("start") as P2 | undefined; if (!st) return false; const a = p.party.seed % 628 / 100; this.about(p, st[0] + Math.cos(a) * p.side, st[1] + Math.sin(a) * p.side, level, a + p.nth); return true; }
  /** a word before they part, or before they go in: stood about in a ring, for as long as `secs` */
  private *talk(p: Soul, secs: number): Generator<void, void, void> {
    const all = p.party.all; yield; let u = 0, v = 0; for (const o of all) { u += o.u; v += o.v; } u /= all.length; v /= all.length; const yaw = Math.atan2(u - p.u, v - p.v), alone = all.length === 1, base: Stance = p.case_ ? "pull" : p.trolley ? "push" : p.id % 4 === 0 ? "fold" : p.id % 4 === 1 ? "hips" : "easy";
    for (let t = 0, n = 2 + this.r() * 8; t < secs; t += this.dt) { this.halt(p); if (!alone) this.face(p, yaw + Math.sin(this.clock * 0.3 + p.id) * 0.3); if ((n -= this.dt) < 0) { p.stance = p.stance === base ? (alone ? "phone" : p.child ? "look" : "reach") : base; n = p.stance === base ? 4 + this.r() * 12 : alone ? 12 : 1.4; } yield; }
    p.stance = "easy";
  }
  /** wait for the rest of the party (not for ever) */
  private *together(p: Soul, what: string): Generator<void, void, void> {
    const y = p.party, at = y.at; if (y.all.length < 2) return;
    at.set(what, (at.get(what) ?? 0) + 1);
    for (let t = 0; t < 45 && at.get(what)! < y.all.filter(o => o.script).length; t += this.dt) { this.halt(p); if (t > 1 && p.stance === "easy" && p.id % 2) p.stance = p.case_ ? "pull" : "look"; yield; }
    if (p.stance === "look") p.stance = "easy";
  }
  /** what the party does, chosen once for all of them */
  private shared<T>(p: Soul, what: string, f: () => T): T { const m = p.party.sees; if (!m.has(what)) m.set(what, f()); return m.get(what) as T; }

  /** how far to one side of a portal's middle they keep, m */
  private lane(o: { u: number; v: number; level: Level }, x: number, y: number, p: Soul): number { const nav = this.nav[o.level]!; for (const w of [1 + p.side * 0.5 + (p.id % 3) * 0.25, 0.7, 0.35]) if (nav.open(o.u + x * w, o.v + y * w)) return w; return 0; }
  /** in through a portal: when there's room, and nobody would see them come out of nothing */
  /** when somebody last came in at each door */
  /** (somebody whose day went wrong goes home; said once) */
  wrong = false;
  private readonly came = new Map<string, number>(); private clock = 0;
  private *enter(p: Soul, id: string): Generator<void, boolean, void> {
    const o = this.d.portals.find(q => q.id === id)!, du = o.mouth[0] - o.u, dv = o.mouth[1] - o.v, l = Math.hypot(du, dv) || 1, w = this.lane(o, dv / l, -du / l, p), u = o.u + dv / l * w, v = o.v - du / l * w;
    p.on = false; p.level = o.level;
    for (let t = p.nth * -0.7; ; t += this.dt) { yield; if (t < 0) continue; if (t > 50) return false; const y = this.ground(o.level, u, v); p.u = u; p.v = v; p.y = y; if (id.startsWith("kerb") && this.o.seen(u, v, y)) continue; let ok = true; this.around(p, 0.95, () => { ok = false; }); if (this.clock - (this.came.get(id) ?? -9) < 1.1) ok = false; if (ok) { this.came.set(id, this.clock); break; } }
    this.put(p, u, v, o.level, Math.atan2(du, dv)); p.on = true; p.show = id.startsWith("kerb") ? 1 : 0; p.stance = "easy";
    yield* this.go(p, o.mouth[0] + dv / l * w, o.mouth[1] - du / l * w, 1.4, 0);
    return true;
  }
  /** and out */
  private *out(p: Soul, id: string): Generator<void, void, void> {
    let o = this.d.portals.find(q => q.id === id)!;
    if (!id.startsWith("kerb")) {
      // (out on one side, in on the other)
      const du = o.u - o.mouth[0], dv = o.v - o.mouth[1], l = Math.hypot(du, dv) || 1, w = this.lane(o, dv / l, -du / l, p); yield* this.go(p, o.mouth[0] + dv / l * w, o.mouth[1] - du / l * w, 1.8, 0); yield* this.go(p, o.u + dv / l * w, o.v - du / l * w, 0.9, 0);
    }
    else {
      yield* this.go(p, o.u, o.v, 1.6);
      // (along the kerb, till nobody's looking)
      const kerbs = this.d.portals.filter(q => q.id.startsWith("kerb")); let k = kerbs.indexOf(o), dir = k < 3 ? -1 : 1;
      for (let n = 0; n < 5 && this.o.seen(p.u, p.v, p.y); n++) { if (k + dir < 0 || k + dir >= kerbs.length) dir = -dir; k += dir; o = kerbs[k]!; p.stance = "easy"; yield* this.wait(p, 2 + this.r() * 5); if (!this.o.seen(p.u, p.v, p.y)) break; yield* this.go(p, o.u + (this.r() - 0.5) * 6, o.v, 1.6); }
    }
    p.going = true; while (p.show > 0) { this.halt(p); yield; }
  }

  // ---- those who fly off --------------------------------------------------------------------------------------------

  private *leaves(p: Soul, from: number): Generator<void, void, void> {
    const y = p.party, r = this.r, first = p.nth === 0;
    const row = this.shared(p, "row", () => this.you.on && r() < 0.4 ? this.row() : 1 + Math.floor(r() * 6)), kiosk = this.shared(p, "kiosk", () => r() < 0.3), wraps = this.shared(p, "wrap", () => r() < 0.1);
    if (from < 1) {
      // (early: a seat in the hall till they've a mind to go; or they've sat there a while when you come)
      const seats = [...this.all("seat", of => of === "seat"), ...this.all("table", of => of === "shop:kiosk1" || of === "shop:cafe")].filter(a => a.hall === "land" && a.level === 0 && a.u > -20), sat = from >= 0.8;
      const early = this.shared(p, "early", () => { if (!sat && r() > 0.45) return null; const f = seats.filter(a => !this.taken.has(a)), a = f[Math.floor(r() * f.length)]; return a ? [a.u, a.v] as P2 : null; }), stay = this.shared(p, "stay", () => 30 + r() * 110);
      const st = !sat && this.starts(p, 0); if (st) { const bye = y.sees.get("bye") as number | undefined; if (bye) { yield* this.talk(p, bye + p.nth * 0.6); yield* this.go(p, 24 + p.side + (y.seed % 5) * 9, 166, 3); } const f = y.sees.get("first") as string | undefined; if (f) yield* this.browse(p, f); }
      if (!st && !(sat && early) && !(yield* this.enter(p, this.shared(p, "door", () => { const x = r(); return x < 0.7 ? `kerb:${1 + Math.floor(r() * 3)}` : x < 0.85 ? "carpark" : "metro"; })))) return;
      if (early) { const a = this.spot(p, seats, early, 1); if (a) yield* this.sit(p, a, t => t > stay + p.nth * 0.8, sat); this.shown(p, sat, a); if (!p.on) return; }
    }
    if (from < 2) {
      if (from >= 1) { if (!(yield* this.begins(p, `checkin:${row}`))) return; }
      else if (kiosk || (!p.case_ && !p.trolley && y.all.length === 1)) { const d = first ? this.desk("kiosk", p) : null; if (d) { yield* this.counter(p, d, 6 + r() * 8); this.free_(p); } else if (!first) { yield* this.go(p, 54 + (row > 3 ? 32 : 0) + p.side * 1.6, 153.4, 2); yield* this.wait(p, 8); } }
      else if (wraps && first && p.case_) { const d = this.desk("wrap", p); if (d) { yield* this.counter(p, d, 14); this.free_(p); } }
      if (!p.q) yield* this.together(p, "in");
      if (p.q || p.case_ || p.trolley || y.all.length > 1) {
        // (a party stands in line together, and goes up to the desk together)
        const d = first ? yield* this.queue(p, `checkin:${row}`) : null;
        if (first && d) {
          y.sees.set("desk", d); yield* this.counter(p, d, 14 + r() * 24);
          if (p.trolley || p.case_) { this.checked(p, d); p.trolley = false; p.case_ = false; yield* this.wait(p, 3); }
          this.free_(p); y.sees.set("done", true);
        } else if (!first) {
          yield* this.queueWith(p, `checkin:${row}`);
          const k = y.sees.get("desk") as Desk | undefined;
          if (k) { const s = Math.sin(k.at.yaw), c = Math.cos(k.at.yaw), w = (p.nth - 1.5) * 0.75; yield* this.go(p, k.at.u - s * 0.95 + c * w, k.at.v - c * 0.95 - s * w, 0.8, 0); yield* this.turn(p, k.at.yaw); }
          for (let t = 0; t < 70 && !y.sees.get("done"); t += this.dt) { this.halt(p); yield; }
          if (p.case_ && k) { this.checked(p, k); p.case_ = false; }
        }
      }
      yield* this.wait(p, 0.5 + p.nth * 0.4);
      if (r() < 0.26 && first && y.all.length === 1) yield* this.browse(p, ["shop:cafe", "shop:exchange", "shop:books", "shop:pharmacy", "shop:kiosk1", "cart:nuts", "cart:scarves", "gold", "info2"][Math.floor(r() * 9)]!);
    }
    if (from < 3) { if (from < 2) yield* this.climbs(p); if (!(yield* this.security(p, from >= 2))) return; }
    const past = from >= 3 && from < 5 && this.starts(p, 1);
    if (from < 4 && !past && !(yield* this.passport(p, from >= 3))) return;
    if (from < 5) { yield* this.duty(p, from >= 4 && !past); }
    yield* this.airside(p, from);
  }
  /** one that starts in a line already, at its end (false: there's no room in it) */
  private *begins(p: Soul, id: string): Generator<void, boolean, void> {
    const q = this.queues.get(id)!; for (let k = 0; k < p.nth; k++) yield;
    const s = q.members.length ? q.members[q.members.length - 1]!.q!.s + q.room(q.members[q.members.length - 1]!) : 0;
    if (s > q.L - 1) return false;
    const e = q.line.p(s); this.put(p, e[0], e[1], q.level, 0); const t = q.line.dir(Math.max(0.05, s)); p.yaw = Math.atan2(-t[0], -t[1]); p.on = true; p.show = 1; q.join(p, s); return true;
  }
  /** in line with the first of their party, and out of it when they are */
  private *queueWith(p: Soul, id: string): Generator<void, void, void> {
    const y = p.party, q = this.queues.get(id)!, lead = y.all[0]!;
    if (!p.q) {
      for (let w = 0; w < 60 && !y.sees.get("desk") && !lead.q && !q.late.includes(lead); w += this.dt) { if (Math.hypot(p.u - lead.u, p.v - lead.v) > 2.4 && lead.on && lead.level === p.level) yield* this.go(p, lead.u, lead.v, 1.5, 0); this.halt(p); yield; }
      if (y.sees.get("desk") || !(yield* this.joins(p, q, () => !!y.sees.get("desk")))) return;
    }
    p.stance = p.case_ ? "pull" : "easy";
    // (theirs is at a desk: up to it too, once there's nobody else's before them in line)
    while (p.q && lead.script && !(y.sees.get("desk") && q.members.slice(0, q.members.indexOf(p)).every(o => o.party === y))) yield;
    if (p.q) q.leave(p);
  }
  /** a bag onto the scale, along the belts and out through the flap */
  private checked(p: Soul, d: Desk): void {
    const yaw = d.at.yaw + Math.PI, c = Math.cos(yaw), s = Math.sin(yaw), at = (x: number, z: number): P2 => { const X = x + 0.5, Z = z - 1.95; return [d.at.u + X * c + Z * s, d.at.v - X * s + Z * c]; }, a = at(0.68, 1.1), b = at(0.68, 0.1), e = at(0.68, -0.75);
    for (let k = 0; k < (p.trolley ? 3 : 1); k++) { const l = this.bag(p.seed + k * 77, [[...a, G + 0.33], [...b, G + 0.33], [...e, G + 0.45], [e[0], 111.4, G + 0.45]], 0.45); l.k = 0; l.s = -k * 2.4; l.tall = false; l.lie = true; l.owner = null; }
  }
  private bag(seed: number, way: [number, number, number][], speed: number): Loose { const w = way[0]!, l: Loose = { u: w[0], v: w[1], y: w[2], yaw: 0, hue: seed % 997 / 997, tall: true, lie: true, way, k: 0, speed, belt: 0, s: 0, owner: null, gone: false, down: 1 }; const n = way[1]; if (n) l.yaw = Math.atan2(n[0] - w[0], n[1] - w[1]); this.loose.push(l); return l; }
  private carry(b: Loose, dt: number): void {
    if (b.belt) { b.s += b.speed * dt; const q = loop(b.belt, b.s), k = 1 - b.down; b.down = Math.min(1, b.down + dt / 1.3);
      // (out of the middle: over its edge, down the slope and onto the belt among the others)
      b.u = q[0] + Math.cos(q[2]) * -1.15 * k; b.v = q[1] + Math.sin(q[2]) * 1.15 * k; b.y = G + 0.5 + 0.48 * Math.min(1, k * 1.7); b.yaw = q[2]; return;
    }
    if (b.s < 0) { b.s += dt; return; }
    let d = b.speed * dt;
    while (d > 0) { const w = b.way[b.k + 1]; if (!w) { b.gone = true; return; } const a = w[0] - b.u, c = w[1] - b.v, e = w[2] - b.y, l = Math.hypot(a, c, e); if (l <= d) { b.u = w[0]; b.v = w[1]; b.y = w[2]; d -= l; b.k++; } else { b.u += a / l * d; b.v += c / l * d; b.y += e / l * d; if (Math.abs(a) + Math.abs(c) > 0.05) b.yaw += clamp(wrap(Math.atan2(a, c) - b.yaw), -2.5 * dt, 2.5 * dt); d = 0; } }
  }
  /** up the moving stairs from the check-in hall */
  private *climbs(p: Soul): Generator<void, void, void> { yield* this.together(p, "up"); yield* this.rides(p, this.up[(p.id + p.party.id) % this.up.length]!); yield* this.go(p, -8.2 + (p.id % 4) * 0.4, 86, 1.6); }

  private *security(p: Soul, here: boolean): Generator<void, boolean, void> {
    if (here && !(yield* this.begins(p, "security"))) return false;
    const q = this.queues.get("security")!;
    if (!p.q) yield* this.joins(p, q);
    p.stance = p.case_ ? "pull" : p.id % 3 ? "easy" : "phone"; p.busy = "queue";
    // (a lane whose first place is free, with an officer at it)
    let k = -1; while (k < 0) { yield; if (q.members[0] !== p || p.q!.s > 0.12) continue; let best = 9; for (let n = 0; n < 5; n++) { const t = this.places(`lane:${n}`, "tray")[0]!; if (this.taken.has(t) || !this.officers(n)) continue; const e = Math.abs(((n * 3 + p.id) % 5)); if (e < best) { best = e; k = n; } } }
    const tray = this.places(`lane:${k}`, "tray")[0]!, arch = this.places(`lane:${k}`, "arch")[0]!, get = this.places(`lane:${k}`, "collect")[0]!;
    this.take(p, tray); q.leave(p); p.busy = "desk";
    yield* this.go(p, tray.u, tray.v, 0.4, 0); yield* this.turn(p, tray.yaw); p.stance = "reach"; yield* this.wait(p, 1.6);
    const had = p.case_, pack = p.pack, b = this.bag(p.seed, [[tray.u, tray.v - 1.05, U + 0.75], [get.u + 0.9, get.v - 1.05, U + 0.75]], 0.62); b.lie = true; b.tall = had; p.case_ = false; p.pack = false; p.stance = "easy"; this.heard?.("scan", tray.u, tray.v, p.y); yield* this.wait(p, 1);
    while (this.taken.has(arch)) { this.halt(p); yield; }
    this.take(p, arch); this.let_(p, tray);
    // (up to the arch, a nod, and through)
    yield* this.go(p, arch.u - 1.5, arch.v, 0.35, 0); yield* this.wait(p, 0.8 + this.r()); yield* this.go(p, arch.u + 1.6, arch.v, 0.35, 0);
    while (this.taken.has(get)) { this.halt(p); yield; }
    this.take(p, get); this.let_(p, arch); yield* this.go(p, get.u, get.v, 0.4, 0); yield* this.turn(p, get.yaw);
    while (!b.gone && b.u < get.u - 0.2) { this.halt(p); yield; }
    p.stance = "reach"; yield* this.wait(p, 1.2); b.gone = true; p.case_ = had; p.pack = pack; p.stance = "easy"; yield* this.wait(p, 0.8);
    this.let_(p, get); p.busy = ""; yield* this.go(p, get.u + 4 + p.nth * 0.7, get.v + 0.9, 1.2); yield* this.together(p, "sec"); return true;
  }
  private officers(lane: number): boolean { if (!this.lanes) { this.lanes = [0, 1, 2, 3, 4].map(k => this.places(`lane:${k}`, "desk").some(a => this.taken.has(a))); } return this.lanes[lane]!; }
  private lanes: boolean[] | null = null;

  private *passport(p: Soul, here: boolean): Generator<void, boolean, void> {
    const gate = (p.sort === "local" || p.sort === "crew") && this.shared(p, "egate", () => this.r() < 0.75), id = p.sort === "local" || p.sort === "crew" ? "passport:gcc" : "passport:all";
    if (here && !gate && !(yield* this.begins(p, id))) return false;
    if (gate && here) { this.about(p, 80 + this.r() * 3, 80 + this.r() * 8, 1, Math.PI / 2); }
    if (gate) {
      let d = this.desk("egate", p); if (!d) { yield* this.go(p, 82 + p.side, 85, 2); while (!d) { this.halt(p); yield; d = this.desk("egate", p); } }
      yield* this.go(p, d.at.u - 1.1, d.at.v, 0.6, 0); yield* this.turn(p, Math.PI / 2); p.stance = "reach"; yield* this.wait(p, 2 + this.r() * 2); p.stance = "easy"; yield* this.go(p, d.at.u + 2.6, d.at.v, 0.8, 0); this.free_(p);
    } else { const d = yield* this.queue(p, id); if (d) { yield* this.counter(p, d, 7 + this.r() * 12); this.heard?.("stamp", p.u, p.v, p.y); this.free_(p); } }
    yield* this.go(p, 97 + p.side + this.r() * 3, 49.5 + this.r() * 7, 2); yield* this.together(p, "pass"); return true;
  }
  private *duty(p: Soul, here: boolean): Generator<void, void, void> {
    const l = this.places("duty", "browse"), r = this.r; let near = this.shared(p, "scent", () => { const a = l[Math.floor(r() * l.length)]!; return [a.u, a.v] as P2; });
    for (let k = 0, n = p.party.pace > 1.32 ? 1 : 1 + Math.floor(r() * 3); k < n; k++) {
      const a = this.spot(p, l, near, 7); if (!a) break; near = [a.u, a.v];
      if (here && k === 0) { const f = this.stand(a); this.about(p, f[0], f[1], 1, a.yaw); } else yield* this.go(p, ...this.stand(a), 0.8, 0);
      yield* this.looks(p, a, 5 + r() * 14); this.let_(p, a);
    }
    if (r() < 0.3) { const d = this.desk("dutytill", p); if (d) { yield* this.counter(p, d, 5); this.heard?.("coin", p.u, p.v, p.y); this.free_(p); } }
    yield* this.go(p, 67 + p.side, -9, 2); yield* this.together(p, "duty");
  }
  private stand(a: Place): P2 { const nav = this.nav[a.level]!; if (nav.open(a.u, a.v)) return [a.u, a.v]; const k = nav.near(a.u, a.v, 1.6); return k >= 0 ? nav.mid(k) : [a.u, a.v]; }
  /** a look at what's on a shelf, a hand out to it now and then */
  private *looks(p: Soul, a: Place, secs: number): Generator<void, void, void> {
    yield* this.turn(p, a.yaw); const base: Stance = p.case_ ? "pull" : this.r() < 0.3 ? "clasp" : this.r() < 0.3 ? "behind" : "easy"; p.stance = base;
    for (let t = secs; t > 0;) { const q = 2 + this.r() * 5; yield* this.wait(p, q); t -= q; if (t > 1.5 && this.r() < 0.6 && !p.child) { p.stance = "reach"; yield* this.wait(p, 1.5); p.stance = base; } }
    p.stance = "easy";
  }
  private *browse(p: Soul, of: string): Generator<void, boolean, void> {
    const d = this.desk(of, p); const l = this.places(of, "browse"), a = l.length ? this.spot(p, l) : null;
    if (a) { yield* this.go(p, ...this.stand(a), 0.8, 0); yield* this.looks(p, a, 5 + this.r() * 12); this.let_(p, a); }
    if (d) { if (!a || this.r() < 0.5) { yield* this.counter(p, d, 5 + this.r() * 5); this.heard?.("coin", p.u, p.v, p.y); } this.free_(p); }
    return !!(a || d);
  }

  /** past the desks: the souq, something to eat, the washroom, a prayer; then the gate, till it boards */
  private *airside(p: Soul, from: number): Generator<void, void, void> {
    const y = p.party, r = this.r, gate = y.gate, solo = y.all.length === 1;
    const plan = this.shared(p, "plan", () => { const l: string[] = [], n = r() < 0.2 ? 0 : r() < 0.55 ? 1 : 2; for (let k = 0; k < n; k++) { const x = r(); l.push(x < 0.32 ? "coffee" : x < 0.62 ? "food" : ["shop:perfume", "shop:dates", "shop:gold", "shop:fashion", "shop:tech", "shop:toys", "shop:news", "shop:sadu", "shop:market", "cart:nuts2", "cart:scarves2", "cart:pearls2", "cart:scent2"][Math.floor(r() * 13)]!); } return l; });
    let here = from >= 5; if (here && this.starts(p, 1)) here = false;
    if (from < 6.2) for (const what of plan) {
      if (gate && this.boarding.has(gate)) break;
      if (what === "coffee" || what === "food") {
        const shop = this.shared(p, `at${what}`, () => what === "food" ? (y.sees.get("atfood") as string | undefined) ?? `food:${Math.floor(r() * 6)}` : ["shop:coffee", "shop:gatecafe", "shop:snack"][Math.floor(r() * 3)]!), tables = what === "food" ? this.places("food", "table") : this.places(shop, "table");
        if (!here && p.nth === 0) { const d = this.desk(shop, p); if (d) { yield* this.counter(p, d, 6 + r() * 6); this.heard?.("coin", p.u, p.v, p.y); this.free_(p); } }
        const near = this.shared(p, `t${what}`, () => { const f = tables.filter(a => !this.taken.has(a)); const a = f[Math.floor(r() * f.length)]; return a ? [a.u, a.v] as P2 : null; });
        const a = near ? this.spot(p, tables, near, 1) : null, stay = 45 + r() * 90; if (a) { yield* this.sit(p, a, t => t > stay, here); this.shown(p, here, a); here = false; }
      } else if (here) { const a = this.spot(p, this.places(what, "browse")); if (a) { this.put(p, ...this.stand(a), 1, a.yaw); this.shown(p, true, a); here = false; yield* this.looks(p, a, 8); this.let_(p, a); } }
      else if (p.nth < 2) yield* this.browse(p, what);
      yield* this.together(p, `x${what}`);
    }
    if (solo && !here && r() < 0.25) yield* this.washes(p);
    if ((solo || p.nth < 2) && !here && this.o.prays?.() && p.sort !== "tourist" && r() < 0.6) yield* this.prays(p);
    // the gate
    if (!gate) {
      const id = this.shared(p, "end", () => ["west", "north", "south"][Math.floor(r() * 3)]!);
      // (a later flight, or another pier's: a seat by the great windows meanwhile, or near their way out)
      const by = this.shared(p, "by", () => { if (!here && r() < 0.35) return null; const o = this.d.portals.find(q => q.id === id)!, f = r() < 0.7 ? GATES_HERE.flatMap(g => this.places(`wait:${g}`, "seat")).filter(a => !this.taken.has(a)) : [], a = f[Math.floor(r() * f.length)]; return a ? [a.u, a.v] as P2 : [o.mouth[0], o.mouth[1]] as P2; });
      if (by) { const a = this.spot(p, this.all("seat", of => of === "seat" || of.startsWith("wait:")).filter(q => q.level === 1 && q.hall === "air"), by, y.all.length > 1 ? 1 : 5), stay = this.shared(p, "sits", () => 50 + r() * 150); if (a) yield* this.sit(p, a, t => t > stay + p.nth * 0.7, here); this.shown(p, here, a); }
      if (p.on) yield* this.out(p, id); return;
    }
    const seats = this.places(`wait:${gate}`, "seat"), near = this.shared(p, "row1", () => { const f = seats.filter(a => !this.taken.has(a)); const a = f[Math.floor(r() * f.length)]; return a ? [a.u, a.v] as P2 : null; });
    let t0 = 0; const patience = 300 + r() * 240;
    const a = near ? this.spot(p, seats, near, 1) : null, late = r() * 26;
    if (!this.boarding.has(gate) || here) { let open = 0; if (a) yield* this.sit(p, a, t => { t0 = t; open = this.boarding.has(gate) ? open + this.dt : 0; return open > late || t > patience; }, here); else if (!here) { const w = this.spot(p, this.places(`wait:${gate}`, "browse")); if (w) { yield* this.go(p, ...this.stand(w), 0.8, 0); yield* this.turn(p, w.yaw); while (!this.boarding.has(gate) && (t0 += this.dt) < patience) { this.halt(p); yield; } this.let_(p, w); } } this.shown(p, here, a); }
    if (!p.on) return;
    if (!this.boarding.has(gate)) { yield* this.out(p, gate < 31 ? "south" : "north"); return; }
    yield* this.together(p, "board");
    const d = yield* this.queue(p, `gate:${gate}`); if (d) this.free_(p);
    p.stance = "reach"; yield* this.wait(p, 0.9 + r() * 0.8); p.stance = "easy"; this.heard?.("stamp", p.u, p.v, p.y);
    yield* this.out(p, `gate:${gate}`);
  }
  /** (somebody who began sat down somewhere, and there wasn't a seat: they aren't here) */
  private shown(p: Soul, here: boolean, a: Place | null): void { if (here && a && !p.on) { p.on = true; p.show = 1; } }
  private *washes(p: Soul): Generator<void, void, void> { const of = p.woman ? "wcw" : "wcm", s = this.spot(p, this.places(of, "stall")); if (!s) return; yield* this.go(p, ...this.stand(s), 0.6, 0); yield* this.turn(p, s.yaw + Math.PI); yield* this.wait(p, 9 + this.r() * 12); this.let_(p, s); const t = this.spot(p, this.places(of, "tap")); if (t) { yield* this.go(p, ...this.stand(t), 0.6, 0); yield* this.turn(p, t.yaw); p.stance = "reach"; yield* this.wait(p, 5); p.stance = "easy"; this.let_(p, t); } }
  private *prays(p: Soul): Generator<void, void, void> { const a = this.spot(p, this.places(p.woman ? "prayw" : "praym", "prayer")); if (!a) return; yield* this.go(p, ...this.stand(a), 0.5, 0); yield* this.turn(p, a.yaw); p.stance = "pray"; yield* this.wait(p, 30 + this.r() * 25); p.stance = "easy"; this.let_(p, a); }

  // ---- those who land -----------------------------------------------------------------------------------------------

  private *lands(p: Soul, from: number): Generator<void, void, void> {
    const y = p.party, r = this.r, id = p.sort === "local" ? "in:gcc" : p.sort === "tourist" || p.sort === "business" ? "in:visit" : "in:res", first = p.nth === 0;
    const belt = this.shared(p, "belt", () => 1 + Math.floor(r() * 3));
    const along = from < 1 && this.starts(p, 1);
    if (from < 1 && !along) { if (!(yield* this.enter(p, "planes"))) return; }
    if (from < 3) {
      const past = from > 2.9 && this.starts(p, 1);
      if (past) { yield* this.go(p, -60 + p.side, 64, 4); }
      else if (from >= 2 || (from >= 1 && r() < 0.5)) { if (!(yield* this.begins(p, id))) return; }
      else if (from >= 1) { this.about(p, -150 + r() * 14 + p.side, 44 + r() * 7, 1, Math.PI / 2); }
      else {
        // (along the glass, some on the moving walks)
        if (!along && this.shared(p, "walks", () => r() < 0.5)) { for (const run of [[34, 35, 36, 37, 38], [39, 40, 41, 42]]) for (const k of run) { if (k === run[0]) yield* this.rides(p, k); else yield* this.on(p, k); } }
        else if (!along) yield* this.go(p, -198 + p.side, 28, 3);
        yield* this.go(p, -146 + p.side, 48, 3);
      }
      if (!past && id === "in:visit" && p.sort === "tourist" && first && !p.q && r() < 0.4) { const d = this.desk("visa", p); if (d) { yield* this.counter(p, d, 14 + r() * 12); this.free_(p); } }
      const d = past ? null : yield* this.queue(p, id); if (d) { yield* this.counter(p, d, 8 + r() * 13); this.heard?.("stamp", p.u, p.v, p.y); this.free_(p); }
      yield* this.go(p, -63 + p.side, 54 + r() * 8, 2.5); yield* this.together(p, "in");
    }
    if (from < 4) {
      const places = this.places(`belt:${belt}`, "belt"), near = this.shared(p, "by", () => { const a = places[Math.floor(r() * places.length)]!; return [a.u, a.v] as P2; });
      if (from < 3) { yield* this.rides(p, this.down[p.id % this.down.length]!); yield* this.go(p, -26, 60 + p.side, 2); }
      else p.level = 0;
      const a = this.spot(p, places, near, 3);
      if (a) {
        if (from >= 3) { this.about(p, a.u, a.v, 0, a.yaw); } else yield* this.go(p, a.u, a.v, 0.7, 0);
        yield* this.turn(p, a.yaw); const has = !p.child && r() < 0.86; p.stance = r() < 0.4 ? "phone" : r() < 0.4 ? "fold" : "easy";
        if (has) {
          // (theirs comes up in a while, among the others', and round to them)
          yield* this.wait(p, 3 + r() * 22); this.due_.push({ belt, seed: p.seed, owner: p });
          let b: Loose | undefined;
          for (let t = 0; t < 190; t += this.dt) { this.halt(p); b ??= this.loose.find(o => o.owner === p && o.belt); if (!b) { yield; continue; } if (b.down === 1 && Math.hypot(b.u - p.u, b.v - p.v) < 1.78 && t > 1.5) break; if (t > 6 && p.stance === "phone" && Math.hypot(b.u - p.u, b.v - p.v) < 6) p.stance = "easy"; yield; }
          p.stance = "reach"; yield* this.wait(p, 0.75); if (b) b.gone = true; p.case_ = true; p.stance = "pull"; yield* this.wait(p, 0.7);
        } else yield* this.wait(p, 10 + r() * 20);
        this.let_(p, a);
      }
      if (!p.on) return;
      const mt = this.shared(p, "meet", () => [-100 + r() * 24, 81.5 + r() * 3.5] as P2); yield* this.go(p, mt[0] + p.side, mt[1], 2.5); yield* this.together(p, "bags");
      yield* this.go(p, -98.6 + p.side * 0.8, 82, 1.5); yield* this.go(p, -98.6 + p.side * 0.8, 103.5, 2);
    } else {
      p.case_ = r() < 0.7; if (!this.starts(p, 0)) this.about(p, -104 + r() * 6 + p.side, 101 + r() * 9, 0, 0);
      // (waiting to be fetched, or for the others' taxi: a seat, or stood by their cases)
      const rest = y.sees.get("rest") as P2 | undefined, stay = this.shared(p, "stay", () => 40 + r() * 120);
      if (rest) { const a = this.spot(p, [...this.all("seat", of => of === "seat" || of === "kerbseat" || of === "taxirank"), ...this.all("table", of => of === "shop:kiosk2" || of === "shop:arrcafe")].filter(q => q.level === 0 && Math.hypot(q.u - rest[0], q.v - rest[1]) < 5), rest, 1); if (a) { yield* this.sit(p, a, t => t > stay + p.nth * 0.8, true); this.shown(p, true, a); } else yield* this.talk(p, stay * 0.6); if (from >= 5) { yield* this.out(p, `kerb:${1 + y.seed % 6}`); return; } }
    }
    // out: somebody's there for them, or they see to themselves
    if (first && !y.sees.has("rest")) { const g = this.souls.find(o => o.role === "greets" && o.on && o.busy === "greets" && !o.party.sees.has("met")); if (g && r() < 0.5) { g.party.sees.set("met", p); y.sees.set("host", g); } y.sees.set("look", true); }
    else for (let t = 0; t < 5 && !y.sees.get("look"); t += this.dt) { this.halt(p); yield; }
    const g = y.sees.get("host") as Soul | undefined; const door = this.shared(p, "way", () => { const x = r(); return x < 0.68 ? `kerb:${4 + Math.floor(r() * 3)}` : x < 0.86 ? "metro" : "carpark"; });
    if (g) {
      const s = Math.sin(g.yaw), c = Math.cos(g.yaw), w = p.side; yield* this.go(p, g.u + s * (1.5 + p.nth * 0.15) + c * w, g.v + c * 1.5 - s * w, 1.2, 0); yield* this.turn(p, Math.atan2(g.u - p.u, g.v - p.v));
      if (first) g.party.sees.set("here", true); p.stance = "reach"; yield* this.wait(p, 1.4); p.stance = "easy"; yield* this.wait(p, 2.5 + r() * 2); if (first) { g.party.sees.set("door", door); g.party.pace = y.pace; }
    } else if (first && r() < 0.5) { const of = ["shop:kiosk2", "shop:sim", "shop:exchange", "shop:arrcafe", "shop:carhire", "taxi", "taxi", "shop:flowers"][Math.floor(r() * 8)]!; yield* this.browse(p, of); }
    else if (!first) yield* this.wait(p, 2);
    yield* this.together(p, "off"); yield* this.out(p, door);
  }
  /** from one moving walk straight onto the next */
  private *on(p: Soul, k: number): Generator<void, void, void> {
    const m = this.d.movers[k]!, L = lengthOf(m), du = (m.b[0] - m.a[0]) / L, dv = (m.b[1] - m.a[1]) / L, yaw = Math.atan2(du, dv); this.last[k] = 0; p.ride = k;
    for (let s = (p.u - m.a[0]) * du + (p.v - m.a[1]) * dv, e = 1; s < L + 0.2;) { const w = this.behind(p, du, dv) ? 0 : p.pace * 0.62; s += (RUN + w) * this.dt; e = Math.max(0, e - this.dt); const u = m.a[0] + du * s, v = m.a[1] + dv * s; p.u += (u - p.u) * (1 - e * 0.7); p.v += (v - p.v) * (1 - e * 0.7); p.speed = w; p.gone += w * this.dt; this.face(p, yaw, 4); yield; }
    p.ride = -1;
  }

  // ---- those who wait for them, crews, staff ---------------------------------------------------------------------------

  private *greets(p: Soul, from: number): Generator<void, void, void> {
    const y = p.party, r = this.r;
    const a = (p.level = 0, this.spot(p, this.places("greet", "greet")));
    if (!a) return;
    if (from >= 1) { this.about(p, a.u, a.v, 0, a.yaw); } else { if (!(yield* this.enter(p, r() < 0.6 ? `kerb:${4 + Math.floor(r() * 3)}` : "metro"))) return; yield* this.go(p, a.u, a.v, 0.6, 0); }
    p.busy = "greets"; const base: Stance = p.board ? "board" : r() < 0.4 ? "phone" : r() < 0.4 ? "fold" : "easy";
    for (let t = 0, n = 200 + r() * 260; t < n && !y.sees.get("here"); t += this.dt) { this.halt(p); const m = y.sees.get("met") as Soul | undefined; if (m && !m.on) y.sees.delete("met"); this.face(p, m && m.on ? Math.atan2(m.u - p.u, m.v - p.v) : a.yaw, 1.6); p.stance = m && Math.hypot(m.u - p.u, m.v - p.v) < 4 && p.board ? "easy" : base; yield; }
    p.busy = "";
    if (y.sees.get("here")) { p.stance = "reach"; yield* this.wait(p, 1.4); p.stance = "easy"; p.board = null; for (let t = 0; t < 12 && !y.sees.get("door"); t += this.dt) { this.halt(p); yield; } p.pace = y.pace; p.side = 0.85; }
    this.let_(p, a); yield* this.out(p, (y.sees.get("door") as string | undefined) ?? `kerb:${4 + Math.floor(r() * 3)}`); p.side = 0;
  }
  private *crews(p: Soul, from: number): Generator<void, void, void> {
    const y = p.party, r = this.r, gate = y.gate || 30; p.case_ = true;
    if (from < 1 || from > 3) { if (!this.starts(p, 0) && !(yield* this.enter(p, this.shared(p, "door", () => `kerb:${1 + Math.floor(r() * 3)}`)))) return; yield* this.go(p, 14 + p.side, 122, 2.5); yield* this.climbs(p); yield* this.security(p, false); yield* this.passport(p, false); }
    else if (!this.starts(p, 1)) { this.about(p, 75 + p.side + r(), -26 - r(), 1, Math.PI / 2); }
    if (from < 1 || from > 3) yield* this.go(p, 67 + p.side, -9, 2.5);
    yield* this.together(p, "crew"); const a = this.queues.get(`gate:${gate}`)!.line.p(2); yield* this.go(p, a[0] + p.side, a[1], 3); yield* this.out(p, `gate:${gate}`);
  }
  private *serves(p: Soul, at: Place, d: Desk | null): Generator<void, void, void> {
    const r = this.r, types = /till|desk/.test(at.kind) && p.role !== "officer" || /booth|in:|visa/.test(at.of), rest: Stance = p.role === "officer" ? (p.id % 2 ? "behind" : "easy") : p.id % 3 ? "clasp" : "easy";
    for (;;) {
      const c = d?.by, near = !!c && Math.hypot(c.u - d!.at.u, c.v - d!.at.v) < 0.7;
      if (near) { p.stance = c.stance === "reach" ? "reach" : types ? "type" : "easy"; this.face(p, Math.atan2(c.u - p.u, c.v - p.v), 1.8); yield* this.wait(p, 0.4); }
      else { this.face(p, at.yaw + Math.sin(this.n * 0.0031 + p.id) * 0.35, 0.8); p.stance = rest; if (r() < 0.0006) { p.stance = types ? "type" : "look"; const e = 4 + r() * 9; for (let t = 0; t < e && !(d?.by); t += this.dt) yield; } yield; }
    }
  }
  private *rounds(p: Soul, spots: readonly [Level, number, number][]): Generator<void, void, void> {
    for (let k = 0; ; k = (k + 1 + Math.floor(this.r() * (spots.length - 1))) % spots.length) { const s = spots[k]!; let u = s[1], v = s[2]; for (let n = 0; n < 9; n++) { u = s[1] + (this.r() - 0.5) * 7; v = s[2] + (this.r() - 0.5) * 5; if (this.nav[s[0]]!.free(u, v)) break; } yield* this.go(p, u, v, 2); p.stance = p.cart ? "push" : p.role === "officer" ? "behind" : p.role === "keeper" ? "clasp" : "easy"; yield* this.wait(p, 6 + this.r() * 22); p.stance = p.cart ? "push" : "easy"; yield; }
  }
}
const YOU = { speed: 0, yaw: 0, party: null, case_: false, stuck: 0 };
const key = (u: number, v: number): number => Math.floor(u / 2) * 4096 + Math.floor(v / 2);
const ease = (t: number): number => t * t * (3 - 2 * t);
/** how far it is round one, m */
const ROUND = 2 * 19.6 + TAU * 2.4;
/** the belts' loop: where a bag is `s` m round carousel `n`, and which way it goes */
export function loop(n: number, s: number): [number, number, number] {
  const u = -34 - 28 * n, v = 68, L = 26, W = 6.4, r = W / 2 - 0.8, a = L - W, C = 2 * a + TAU * r; s = ((s % C) + C) % C;
  // (its own frame: x along it, z across; the plan's u is z and v is −x)
  let x: number, z: number, dx: number, dz: number;
  if (s < a) { x = -a / 2 + s; z = -r; dx = 1; dz = 0; }
  else if (s < a + Math.PI * r) { const t = (s - a) / r - Math.PI / 2; x = a / 2 + Math.cos(t) * r; z = Math.sin(t) * r; dx = -Math.sin(t); dz = Math.cos(t); }
  else if (s < 2 * a + Math.PI * r) { x = a / 2 - (s - a - Math.PI * r); z = r; dx = -1; dz = 0; }
  else { const t = (s - 2 * a - Math.PI * r) / r + Math.PI / 2; x = -a / 2 + Math.cos(t) * r; z = Math.sin(t) * r; dx = -Math.sin(t); dz = Math.cos(t); }
  return [u + z, v - x, Math.atan2(dz, -dx)];
}
