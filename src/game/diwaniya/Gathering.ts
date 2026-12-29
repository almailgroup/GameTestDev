import * as THREE from "three";
import { FloorSit } from "../../engine/animation/FloorSit";
import { personFor } from "../../engine/character/people/look";
import type { Look } from "../../engine/character/params";
import { RISE, SEAT, SEAT_FWD, SIT } from "../../engine/character/seat";
import type { Player } from "../../engine/player/Player";
import type { Crowd, Walker } from "../../playground/crowd/Crowd";
import type { Hall } from "../../playground/crowd/CityLife";
import type { FootMap } from "../../playground/crowd/footmap";
import { eveningOfThem, HANDING, moreFor, seating, type Person, type Stay } from "../../world/real/diwaniyas/company";
import { eveningOf, TODAY } from "../../world/real/diwaniyas/keepers";
import type { BuiltStorey } from "../../world/real/interiors/build";
import { inRing, placesIn } from "../../world/real/diwaniyas/places";
import { WalkGrid } from "../../world/real/interiors/walk";
import type { Extra } from "../services/live/extras";
import type { Text } from "../services/text";
import type { House } from "./houses";
import { Pot } from "./Pot";
import { unshod } from "./shoes";
import { BYE, WOMENS, CHAT, COFFEE, DATE, ENOUGH, HAVE_DATE, HEALTH, HELLO, MORE, REPLY, SALAM, SAY_SALAM, SHAKE, SIT_HERE, TAKE_COFFEE, TAKE_TEA, TEA, greetText } from "./words";

/**
 * An evening at one house: its own people (world/real/diwaniyas/company.ts) in its own room, and you among them if
 * you come in. They're the crowd's, lent, as at the winter camps (game/camp/CampLife.ts); in here they go about on
 * the room's own floor (interiors/walk.ts) and sit where the furnishing put a place to.
 *
 * They come from the street, leave their shoes on the step, say their salam to the room, shake the eldest's hand and
 * sit down; and go the same way back. Whoever pours goes round with the pot. You're met by the host, you greet the
 * room, everybody answers; those you come up to get up and take your hand; you sit where there's a place, a cup's put
 * in your hand and filled for as long as you don't shake it; after it, tea. The host walks you to the door.
 */
type P2 = readonly [number, number];
type Prompt = (key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null) => void;
export interface GatheringWorld {
  scene: THREE.Object3D; crowd: Crowd; player: Player; foot: FootMap; prompt: Prompt; mobile: boolean;
  come: (at: { x: number; z: number }, face: number, women: boolean) => Extra | null;
  tell: (who: "you" | "them", t: Text) => void;
  hour: () => number;
  /** the week it is (a number that goes up): this evening's comings and goings go by it */
  week?: () => number;
  storey: (key: string) => BuiltStorey | null;
  /** a door inside the house opened, by where it is */
  openAt: (x: number, y: number, z: number, from: { x: number; z: number }) => unknown;
  /** could you see somebody appear at (x, z)? */
  seen: (x: number, z: number) => boolean;
  /** what you've been handed; what's in it's gone, or in again */
  hold: (what: "gahwa" | "tea" | "date", full: boolean, coming?: boolean) => void;
  cool: () => boolean;
}
type Drink = "gahwa" | "chai";
interface Seat { x: number; y: number; z: number; yaw: number; up: number; low: boolean; tight: boolean; tag?: string }
type At = "none" | "street" | "step" | "in" | "sat" | "rising" | "up" | "out" | "off";
interface Someone {
  who: Person; stay: Stay; e: Extra | null; seat: number; at: At; wait: number; t: number;
  look: Look; bare: Look;
  /** a cup of coffee's in his hand since, s */
  had: number;
  /** you've shaken his hand tonight; he's up to do it */
  met: boolean;
}
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** the room as it's walked and sat in */
export class Room implements Hall {
  readonly grid: WalkGrid;
  readonly seats: Seat[] = [];
  readonly ring: Float32Array;
  readonly y: number;
  /** just inside its street door, and on the step before it */
  readonly mat: P2; readonly step: P2;
  readonly coffee: { x: number; z: number } | null;
  /** the seats nobody has of an evening */
  readonly shut: { x: number; z: number }[];
  constructor(readonly st: BuiltStorey, readonly house: House, private readonly foot: FootMap) {
    this.grid = new WalkGrid(st.walk);
    const d = house.door, { room, mat, all, good } = placesIn(st, d, this.grid);
    this.ring = room.ring; this.y = room.y0; this.mat = mat; this.step = [d.x + d.nx * 1.0, d.z + d.nz * 1.0];
    // (a corner with no way out of it but over the table isn't one of the company's places, nor yours while they're here)
    const some = good.length >= 3 ? good : all;
    for (const s of some) this.seats.push({ x: s.x, y: s.y, z: s.z, yaw: s.yaw, up: s.up ?? 0.43, low: !!s.low, tight: s.kind === "table", tag: s.tag });
    this.shut = all.filter(s => !some.includes(s));
    const c = st.spots.find(s => s.tag === "coffee" && inRing(s.x, s.z, room.ring));
    this.coffee = c ? { x: c.x, z: c.z } : null;
  }
  inside(x: number, y: number, z: number): boolean { return Math.abs(y - this.y) < 1.2 && inRing(x, z, this.ring); }
  clear(ax: number, az: number, bx: number, bz: number): boolean {
    const d = this.house.door, out = (x: number, z: number): boolean => (x - d.x) * d.nx + (z - d.z) * d.nz > 0;
    // (through the doorway itself, shut to whoever's only passing: Doorsteps' sill)
    const by = (x: number, z: number): boolean => Math.abs((x - d.x) * d.nx + (z - d.z) * d.nz) < 1.25 && Math.abs((z - d.z) * d.nx - (x - d.x) * d.nz) < d.w / 2 - 0.22;
    if (by(ax, az) && by(bx, bz)) return true;
    if (out(ax, az) || out(bx, bz)) return !!this.foot.way(ax, az, bx, bz, 0.25);
    return this.grid.clear([ax, az], [bx, bz]);
  }
  /** (another way round whoever's in the way: the legs are laid again by whoever sent them) */
  round(w: Walker, x: number, z: number, r: number): boolean { return this.again?.(w, x, z, r) ?? false; }
  again: ((w: Walker, x: number, z: number, r: number) => boolean) | null = null;
  /** the way between two places in there (null: none), without its first point */
  way(ax: number, az: number, bx: number, bz: number): P2[] | null { return this.grid.way(ax, az, bx, bz)?.slice(1) ?? null; }
}
const far = (r: Float32Array, d: { x: number; z: number }): number => { let m = Infinity; for (let k = 0; k < r.length; k += 2) m = Math.min(m, Math.hypot(r[k]! - d.x, r[k + 1]! - d.z)); return m; };

type Job = { for: "you" | Someone; step: "rise" | "go" | "pour" | "give" | "wait" | "back"; t: number; what: Drink; left: number } | null;

export class Gathering {
  readonly people: Someone[] = [];
  private room: Room | null = null;
  private slow = 0;
  private here = 0;
  private job: Job = null;
  private readonly pot: Pot;
  private rest = 14;
  /** (your finjan's been taken back: the tea's not long after it) */
  private teaIn = 0;
  /** the talk: how long till somebody else has something to say, and who spoke last */
  private turnIn = 2;
  private last: Someone | null = null;
  /** you: in the room; shod; the room's been greeted; sat down since, s */
  private you = { in: false, hello: false, shod: true, look: null as Look | null, salam: false, asked: 0, since: 0, sat: 0, ever: false, upFor: 0, bye: false, poured: 0, teas: 0, dates: 0, cup: null as null | { what: Drink; empty: boolean; enough: boolean; t: number }, reach: -1, took: 0 };
  private host: "sits" | "goes" | "by" | "door" = "sits";
  private hostT = 0;
  private doors = 0;
  private turnTo = 0;
  /** the side of you the view's on */
  private side = 0;
  private readonly later: { in: number; act: () => void }[] = [];

  constructor(private readonly o: GatheringWorld, readonly house: House, readonly pairs: Map<string, number>) {
    this.pot = new Pot(o.scene);
    const k = house.keeper, day = eveningOf(TODAY.weekday, o.hour()).day;
    for (const stay of eveningOfThem(k, day, o.week?.() ?? 0, 5)) {
      const look = personFor(stay.who.seed, { dress: stay.who.wears, sex: stay.who.woman ? "female" : "male", years: stay.who.years, winter: o.cool(), group: "gulf" }).look;
      this.people.push({ who: stay.who, stay, e: null, seat: -1, at: "none", wait: 0, t: 0, look, bare: unshod(look), had: -1, met: false });
    }
  }

  get inside(): boolean { return this.you.in; }
  private get closed(): boolean { return this.house.keeper.women && this.o.player.character.params.sex !== "female"; }
  /** the action button's for something of theirs just now */
  get offering(): boolean { const c = this.you.cup; return this.you.took > 0 || this.asks || !!c?.empty && !c.enough || this.job?.for === "you" && this.job.step === "wait"; }
  private asks = false;
  private get hour(): number { return eveningOf(TODAY.weekday, this.o.hour()).hour; }
  private get hostMan(): Someone | undefined { const h = this.people[0]; return h?.e?.here ? h : undefined; }
  private get pourer(): Someone | undefined { const h = this.people[1]; return h?.e?.here ? h : undefined; }

  /** `free`: on your feet with the game's own controls. */
  update(dt: number, free: boolean): void {
    const { player } = this.o, p = player.character.root.position, y = this.you;
    for (let i = this.later.length - 1; i >= 0; i--) { const l = this.later[i]!; if ((l.in -= dt) <= 0) { this.later.splice(i, 1); l.act(); } }
    y.took -= dt;
    const st = this.o.storey(this.house.key);
    if (!st) { if (this.room) this.clearOut(); return; }
    if (this.room?.st !== st) { if (this.room) this.clearOut(); this.enter(st); }
    const room = this.room!;
    y.in = room.inside(p.x, p.y, p.z);
    this.feet(p);
    if ((this.slow += dt) < 0.1) return;
    const step = this.slow;
    this.slow = 0; this.here += step;
    // (the women's, and he's a man: the door's to, and opened for each of them as she comes and goes)
    if (this.closed) for (const d of st.doors) if (d.outer && Math.hypot(d.x - this.house.door.x, d.z - this.house.door.z) < 0.9) for (const q of this.people) if (q.e?.here && (q.at === "street" || q.at === "step" || q.at === "in" || q.at === "out") && Math.hypot(q.e.x - d.x, q.e.z - d.z) < 2) { this.o.openAt(d.x, d.y, d.z, { x: q.e.x, z: q.e.z }); break; }
    if ((this.doors -= step) < 0) { this.doors = 0.8; for (const d of st.doors) if (!d.outer && (d.into === "majlis" || far(room.ring, d) < 0.4) && d.leaf !== "timber") this.o.openAt(d.x, d.y, d.z, { x: d.x + d.nx, z: d.z + d.nz }); }
    this.coming(step, p);
    this.talk(step);
    this.pouring(step, p, free);
    this.guest(step, p, free);
  }
  dispose(): void { this.clearOut(); this.pot.hide(); this.pot.group.removeFromParent(); this.pairs.delete(this.house.key); }

  // ---- the room and who's in it --------------------------------------------------------------------------------------------

  private enter(st: BuiltStorey): void {
    const room = this.room = new Room(st, this.house, this.o.foot), s = seating(room.seats, { x: room.mat[0], z: room.mat[1] }, room.coffee, this.house.keeper.seed), rest = [...s.rest];
    const more = moreFor(room.seats.length), most = Math.max(3, Math.min(this.o.mobile ? (more > 1 ? 10 : 8) : 15, this.house.keeper.guests + more, room.seats.length - 2));
    for (const q of this.people) q.seat = q.who.role === "host" ? s.host : q.who.role === "pours" ? s.pours : q.who.role === "eldest" ? s.eldest : -1;
    let n = 3;
    for (const q of this.people) if (q.seat < 0 && n < most && rest.length) { q.seat = rest.shift()!; n++; }
    // (another way for somebody held up by somebody who stays there)
    room.again = (w, x, z, r) => { const q = this.people.find(o => o.e?.w === w), to = w.way; if (!q?.e || !to?.n || !this.goal.has(q)) return false; const g = this.goal.get(q)!, l = room.grid.round(w.c.root.position.x, w.c.root.position.z, g.x, g.z, x, z, r); if (!l) return false; q.e.through(l.slice(1), room, g.then); return true; };
    this.here = 0;
    this.count();
  }
  private readonly goal = new Map<Someone, { x: number; z: number; then: () => void }>();
  private clearOut(): void {
    for (const s of this.people) this.gone(s);
    this.room = null; this.job = null; this.host = "sits"; this.later.length = 0;
    for (const k of KEYS) this.o.prompt(k, null);
    if (!this.you.shod) this.shoe(true);
    this.you.cup = null; this.pot.on = false; this.pot.into = null;
  }
  private gone(s: Someone): void {
    const w = s.e?.w;
    if (s.e?.here && w) { w.cup = undefined; w.offers = w.empty = false; w.eyes = undefined; w.gaze = undefined; w.layer?.undo(); w.layer = undefined; w.near2 = undefined; w.floored = false; }
    s.e?.leave(); s.e = null; s.at = "none"; s.had = -1; this.goal.delete(s);
    if (this.job && (s.who.role === "pours" || this.job.for === s)) this.job = null;
  }
  /** the shoes on the step: a pair for each of those inside, and yours */
  private count(): void { this.pairs.set(this.house.key, this.people.filter(s => s.seat >= 0 && (s.at === "in" || s.at === "sat" || s.at === "rising" || s.at === "up" || s.at === "none" && this.due(s) && this.here < 6)).length + (this.you.shod ? 0 : 1)); }
  private due(s: Someone): boolean { const h = this.hour; return h >= s.stay.from && h < s.stay.to; }

  /** Those who should be there and aren't, one at a time: sat there already as you come up to the house; later they come from the street. And whoever's had enough goes. */
  private coming(dt: number, you: THREE.Vector3): void {
    const room = this.room!;
    let busy = false;
    for (const s of this.people) {
      if (s.seat < 0) continue;
      s.t += dt; s.wait -= dt;
      if (s.e && !s.e.here) { this.gone(s); s.wait = 4; this.count(); }
      const due = this.due(s);
      if (!s.e && due && s.wait <= 0 && !busy) {
        const q = room.seats[s.seat]!, d = Math.hypot(q.x - you.x, q.z - you.z);
        if (this.here < 5 || d > 25 && !this.o.seen(q.x, q.z)) { busy = true; if (d > 2.2 || !this.you.in) this.there(s); else s.wait = 1; }
        else { s.wait = 2.5 + Math.random() * 3; busy = true; if (!this.people.some(o => o.at === "street" || o.at === "step")) this.fromStreet(s, you); }
      } else if (s.e && !due && s.at === "sat" && s.who.role !== "host" && s.who.role !== "pours" && !this.job && !this.people.some(o => o.at === "out" || o.at === "in")) this.takeLeave(s);
      if (s.at === "off" && s.e && (s.t > 45 || s.t > 4 && Math.hypot(s.e.x - you.x, s.e.z - you.z) > 30 && !this.o.seen(s.e.x, s.e.z))) this.gone(s);
      // (left standing, whatever it was he got up for: he sits again)
      if (s.at === "up" && s.t > 6 && s !== this.up && s.who.role !== "host" && s.who.role !== "pours" && !this.goal.has(s) && !s.e!.busy) this.sitDown(s);
      // (jostled up out of his place, not by his own doing: his cup's down, and he sits again)
      if (s.at === "sat" && s.t > 1.5 && s.e && !s.e.w.seat && s.e.w.mode === "stand" && !s.e.busy) { const q = room.seats[s.seat]!; s.e.w.cup = undefined; s.had = -1; if (Math.hypot(s.e.x - q.x, s.e.z - q.z) < 1.3) this.sitDown(s); else { s.at = "up"; s.t = 5; } }
      // (stuck on the way for good: there, once nobody's looking)
      if ((s.at === "in" || s.at === "street") && s.t > 60 && !this.o.seen(s.e!.x, s.e!.z)) { this.gone(s); s.wait = 1; }
      if (s.had >= 0) s.had += dt;
    }
  }
  /** Sat on his place already. */
  private there(s: Someone): void {
    const room = this.room!, q = room.seats[s.seat]!, e = this.o.come({ x: q.x, z: q.z }, q.yaw, s.who.woman);
    if (!e) { s.wait = 1.5; return; }
    s.e = e; const w = e.w;
    w.c.wear(s.bare); w.fidget = 0; w.carry = null;
    this.seatAt(s);
    const r = (s.who.seed >>> 3) % 5;
    if (s.who.role !== "pours" && r < 3) { w.cup = r < 2 ? "gahwa" : "chai"; s.had = Math.random() * 30; }
    this.count();
  }
  private seatAt(s: Someone): void {
    const q = this.room!.seats[s.seat]!, w = s.e!.w, f = SEAT_FWD * w.c.scale, x = q.x + Math.sin(q.yaw) * f, z = q.z + Math.cos(q.yaw) * f;
    this.o.crowd.place(w, x, z, q.yaw, q.y, "same");
    this.o.crowd.sit(w, 1e8, q.yaw, SEAT, undefined, 0, RISE, 1.9, [x, z], !q.tight);
    s.e!.within(this.room!);
    if (q.low) { const sit = new FloorSit(w.c, s.who.way, s.who.flip); sit.weight = 1; w.low = { sit, seat: q.y + q.up, floor: q.y + 0.02 }; }
    s.at = "sat"; s.t = 0;
  }
  /** Walked up to his place: down on it. */
  private sitDown(s: Someone): void {
    const e = s.e;
    if (!e?.here) return;
    const q = this.room!.seats[s.seat]!, w = e.w, f = SEAT_FWD * w.c.scale;
    w.gaze = undefined; w.eyes = undefined;
    if (this.o.crowd.sit(w, 1e8, q.yaw, SEAT, SIT, 0, RISE, 1.9, [q.x + Math.sin(q.yaw) * f, q.z + Math.cos(q.yaw) * f], !q.tight)) {
      if (q.low) w.low = { sit: new FloorSit(w.c, s.who.way, s.who.flip), seat: q.y + q.up, floor: q.y + 0.02 };
      e.within(this.room!);
    }
    s.at = "sat"; s.t = 0;
  }
  /** Up off it, then. */
  private rise(s: Someone, then: () => void): void {
    const e = s.e!, w = e.w, { crowd } = this.o;
    if (s.at !== "sat" || !w.seat) { then(); return; }
    s.at = "rising"; s.t = 0;
    w.cup = undefined; s.had = -1;
    w.until = crowd.now + (w.seatRise ?? 1.9) - 0.02;
    e.within(this.room!, () => { e.within(this.room!); crowd.stay(w, 1e8); w.floored = true; s.at = "up"; s.t = 0; then(); return true; });
  }
  /** Over there, round the furniture; false: there's no way. */
  private walk(s: Someone, x: number, z: number, then: () => void): boolean {
    const e = s.e!, room = this.room!, way = room.way(e.x, e.z, x, z);
    if (!way?.length) return false;
    const end = way[way.length - 1]!, done = () => { this.goal.delete(s); then(); };
    this.goal.set(s, { x: end[0], z: end[1], then: done });
    e.through(way, room, done);
    return true;
  }
  private home(s: Someone): void {
    const q = this.room!.seats[s.seat]!;
    s.at = "in"; s.t = 0;
    if (!this.walk(s, q.x + Math.sin(q.yaw) * 0.75, q.z + Math.cos(q.yaw) * 0.75, () => this.sitDown(s))) this.sitDown(s);
  }

  // ---- coming and going -------------------------------------------------------------------------------------------------------

  /** Along the street to the step, out of nobody's sight. */
  private fromStreet(s: Someone, you: THREE.Vector3): void {
    const room = this.room!, { foot } = this.o, d = this.house.door, a0 = Math.atan2(d.nx, d.nz), from = 14 + Math.random() * 20, r0 = Math.random() * 6;
    for (let k = 0; k < 14; k++) {
      const a = a0 + ((k + r0) % 14 / 14 - 0.5) * 2.7, l = from * (0.7 + 0.05 * k), x = d.x + Math.sin(a) * l, z = d.z + Math.cos(a) * l;
      if (foot.gap(x, z) < 0.45 || this.o.seen(x, z) || Math.hypot(x - you.x, z - you.z) < 6) continue;
      const way = foot.path(x, z, room.step[0], room.step[1], { r: 0.27, reach: 14 });
      if (!way) continue;
      const e = this.o.come({ x, z }, Math.atan2(way[0]![0] - x, way[0]![1] - z), s.who.woman);
      if (!e) return;
      s.e = e; s.at = "street"; s.t = 0;
      e.w.c.wear(s.look); e.w.fidget = 0; e.w.carry = null;
      e.along(way, 0.3, 1, () => this.atStep(s));
      return;
    }
  }
  /** At the door: his shoes off, and in. */
  private atStep(s: Someone): void {
    const e = s.e!, d = this.house.door, w = e.w, { crowd } = this.o;
    s.at = "step"; s.t = 0;
    e.stand(Math.atan2(-d.nx, -d.nz));
    crowd.mannersOf(w).start("knees", 1.5);
    this.after(0.75, () => { if (s.e !== e || !e.here) return; w.c.wear(s.bare); s.at = "in"; this.count(); });
    this.after(1.6, () => {
      if (s.e !== e || !e.here || !this.room) return;
      s.at = "in"; s.t = 0;
      e.through([this.room.mat], this.room, () => {
        // the salam from the door, to all of them
        crowd.mannersOf(w).start("heart", 1.6); crowd.mannersOf(w).nod();
        if (this.you.in || this.near(6)) { this.o.tell("them", greetText(s.who)); this.after(1.3, () => this.o.tell("them", REPLY)); }
        for (const q of this.people) if (q !== s && q.at === "sat" && q.e) { q.e.w.eyes = w; if (Math.random() < 0.7) crowd.mannersOf(q.e.w).nod(); }
        this.turnIn = 3;
        this.after(1.7, () => { if (s.e === e && e.here) this.toEldest(s); });
      });
    });
  }
  /** Across to the head of the room, to take the eldest's hand; then his own place. */
  private toEldest(s: Someone): void {
    const o = this.people.find(q => q.who.role === "eldest" && q.at === "sat" && q.e?.here) ?? this.people.find(q => q !== s && q.at === "sat" && q.e?.here && q.who.role !== "pours");
    if (!o || this.job?.for === o) { this.home(s); return; }
    this.meet(s, o, () => this.home(s));
  }
  /** Two of them take one another's hands: `o` gets up for it as `s` comes over. */
  private meet(s: Someone, o: Someone, then: () => void): void {
    const q = this.room!.seats[o.seat]!, { crowd } = this.o, x = q.x + Math.sin(q.yaw) * 1.5, z = q.z + Math.cos(q.yaw) * 1.5;
    const ok = this.walk(s, x, z, () => {
      const go = () => {
        const a = s.e?.w, b = o.e?.w;
        if (!a || !b || !s.e!.here || !o.e!.here) { then(); return; }
        const p = a.c.root.position, r = b.c.root.position, gap = Math.hypot(p.x - r.x, p.z - r.z);
        s.e!.stand(Math.atan2(r.x - p.x, r.z - p.z)); o.e!.stand(Math.atan2(p.x - r.x, p.z - r.z)); a.floored = b.floored = true;
        a.eyes = b; b.eyes = a;
        const nose = Math.abs(s.who.n - o.who.n) % 2 === 0 && gap < 0.95 && !s.who.woman, ma = crowd.mannersOf(a), mb = crowd.mannersOf(b);
        if (gap < 1.15) { ma.start("shake", 2.4, b.c); mb.start("shake", 2.4, a.c); if (nose) { ma.leanIn("nose", 2.1, b.c); mb.leanIn("nose", 2.1, a.c); } } else { ma.start("heart", 1.8); mb.start("heart", 1.8); }
        this.after(2.7, () => { if (s.e?.here) s.e.w.eyes = undefined; if (o.e?.here) { o.e.w.eyes = undefined; this.sitDown(o); } then(); });
      };
      if (o.at === "sat") this.rise(o, go); else go();
    });
    if (!ok) then();
  }
  /** Had enough: up, a word to the room, his shoes on, and away. */
  private takeLeave(s: Someone): void {
    const { crowd } = this.o;
    this.rise(s, () => {
      const e = s.e;
      if (!e?.here) return;
      crowd.mannersOf(e.w).start("heart", 1.5); crowd.mannersOf(e.w).nod();
      if (this.you.in) this.o.tell("them", BYE.goes);
      for (const q of this.people) if (q !== s && q.at === "sat" && q.e) q.e.w.eyes = e.w;
      s.at = "out"; s.t = 0;
      this.after(1.4, () => { if (s.e === e && e.here) this.out(s, true); });
    });
  }
  private out(s: Someone, off: boolean): void {
    const e = s.e!, room = this.room!, w = e.w, d = this.house.door;
    const step = () => e.through([room.step], room, () => {
      this.o.crowd.mannersOf(w).start("knees", 1.4);
      this.after(0.7, () => { if (s.e !== e || !e.here) return; w.c.wear(s.look); s.at = "off"; s.t = 0; this.count(); });
      this.after(1.6, () => {
        if (s.e !== e || !e.here || !off) return;
        w.floored = false; e.within(undefined);
        const { foot } = this.o, a0 = Math.atan2(d.nx, d.nz);
        for (let k = 0; k < 16; k++) {
          const a = a0 + (Math.random() - 0.5) * 2.7, l = 18 + Math.random() * 16, x = d.x + Math.sin(a) * l, z = d.z + Math.cos(a) * l, way = foot.gap(x, z) < 0.45 ? null : foot.path(e.x, e.z, x, z, { r: 0.27, reach: 14 });
          if (way) { e.along(way, 0.6, 1, () => { s.t = 100; }); return; }
        }
      });
    });
    if (!this.walk(s, room.mat[0], room.mat[1], step)) step();
  }

  // ---- the talk ---------------------------------------------------------------------------------------------------------------

  /** Somebody has something to say; those by him look at him, one or two nod or laugh, and it's as often as not one of them who's next. */
  private talk(dt: number): void {
    if ((this.turnIn -= dt) > 0) return;
    const { crowd } = this.o, sat = this.people.filter(s => s.at === "sat" && s.e?.here && !s.e.busy && !(this.job && s.who.role === "pours"));
    this.turnIn = 2.5 + Math.random() * 4.5;
    if (sat.length < 2) return;
    const sum = sat.reduce((a, s) => a + (s === this.last ? 0.05 : s.who.talks), 0);
    let r = Math.random() * sum, s = sat[0]!;
    for (const q of sat) if ((r -= q === this.last ? 0.05 : q.who.talks) <= 0) { s = q; break; }
    const w = s.e!.w, m = crowd.mannersOf(w), long = this.turnIn * 0.8, to = this.last && this.last !== s && this.last.e?.here && Math.random() < 0.6 ? this.last : sat.filter(q => q !== s)[Math.floor(Math.random() * (sat.length - 1))]!;
    this.last = s;
    m.leftFree = !w.cup;
    if (!m.busy) { if (!w.cup && Math.random() < 0.7) m.start("talk", long); m.speak(long); }
    w.gaze = undefined; w.eyes = to.e!.w;
    const laughs = Math.random() < 0.18;
    for (const q of sat) {
      if (q === s) continue;
      const o = q.e!.w, d = Math.hypot(q.e!.x - s.e!.x, q.e!.z - s.e!.z), mine = crowd.mannersOf(o);
      if (d > 7.5 && Math.random() < 0.6) continue;
      o.gaze = undefined; o.eyes = Math.random() < 0.8 ? w : to.e!.w;
      if (laughs && q.who.laughs > 0.35) mine.laugh(); else if (Math.random() < 0.28) mine.nod();
    }
    // (you're among them: now and then it's said to you, and you hear what it is)
    if (this.you.in && this.you.salam && Math.random() < 0.45) { const { player } = this.o, p = player.character.root.position; if (Math.hypot(s.e!.x - p.x, s.e!.z - p.z) < 6.5) { if (Math.random() < 0.5) { w.eyes = undefined; w.gaze = this.face(); } if (!this.asks) this.o.tell("them", CHAT[this.house.keeper.sort][(s.who.seed + Math.floor(this.here / 9)) % CHAT[this.house.keeper.sort].length]!); } }
  }
  private face(): THREE.Vector3 { const p = this.o.player.character.root.position; return new THREE.Vector3(p.x, p.y + (this.o.player.perch ? 1.05 : 1.6), p.z); }

  // ---- the pot going round ----------------------------------------------------------------------------------------------------

  /** Whoever pours: up with the pot now and then and round those with nothing in their hands; or straight to you. */
  private pouring(dt: number, p: THREE.Vector3, free: boolean): void {
    const s = this.pourer, { crowd, player } = this.o, y = this.you;
    const c = y.cup;
    if (c) {
      c.t += dt;
      if (!player.cup && player.cupLeft <= 0 && c.t > 2) { y.cup = null; }
      // (a finjan's two sips, a glass of tea's four; not left standing in his hand)
      else if (!c.empty && c.t > 3 + (HELD - player.cupLeft) * (c.what === "gahwa" ? 7 : 11) && player.cupLeft > HELD - (c.what === "gahwa" ? 2 : 4)) player.cup?.now();
      else if (!c.empty && player.cupLeft <= HELD - (c.what === "gahwa" ? 2 : 4)) { c.empty = true; c.t = 0; this.o.hold(c.what === "gahwa" ? "gahwa" : "tea", false); const sip = player.cup; if (sip) sip.still = true; }
    }
    const shake = c?.empty && !c.enough && c.what === "gahwa" && player.cup && player.cup.lift < 0.05 && this.job?.step !== "pour";
    this.o.prompt("diwan-enough", shake ? { text: SHAKE, at: () => p, r: 3, act: () => { const sip = player.cup; if (!sip || !y.cup) return; y.took = 0.4; y.cup.enough = true; y.cup.t = 0; sip.shake(); this.o.prompt("diwan-enough", null); this.o.tell("you", ENOUGH); } } : null);
    if (!s) return;
    const w = s.e!.w, sits = !!player.perch?.sat, J = this.job;
    if (!J) {
      if (s.at !== "sat") { if (s.at === "up" && s.t > 1) this.home(s); return; }
      this.rest -= dt;
      const you = y.in && sits && y.salam && y.sat > 2.2 && (!c && (y.poured === 0 || y.poured > 0 && y.teas === 0 && y.sat > 6 && this.rest < 0) || c && c.empty && c.t > (c.enough ? 1.8 : 3.5));
      if (you) { this.start(s, "you", c ? c.what : y.poured === 0 ? "gahwa" : "chai"); return; }
      if (this.rest > 0) return;
      const n = this.thirsty();
      if (n && !y.in || n && y.salam && (y.poured > 0 || !sits)) this.start(s, n, "gahwa"); else this.rest = 8;
      return;
    }
    J.t += dt;
    // (down to whoever's sitting there with it)
    const deep = J.step === "pour" || J.step === "give" || J.step === "wait" ? (J.for === "you" ? player.perch?.seat.low !== undefined : this.room!.seats[J.for.seat]?.low) ? 1 : 0.42 : 0;
    this.pot.stoop = deep; if (w.sip && deep) w.sip.down = deep;
    const you = J.for === "you", to = J.for === "you" ? null : J.for;
    // (whoever it's for has gone, or you've got up and off)
    if (J.step !== "back" && J.step !== "rise" && (you ? !y.in || !free && !player.perch || Math.hypot(s.e!.x - p.x, s.e!.z - p.z) > 6.5 && J.step !== "go" : !to!.e?.here || to!.at !== "sat")) { this.back(s, J); return; }
    if (J.step === "go") { if (J.t > 20) this.back(s, J); return; }
    if (J.step === "pour") {
      // into his own cup, before you; or into yours, held out
      const again = you && !!c, cup = again ? player.cup : w.sip;
      if (again && c.enough) { this.pot.into = null; }
      else {
        if (cup) { (this.pot.into ??= new THREE.Vector3()).copy(cup.cup).y += J.what === "gahwa" ? 0.066 : 0.078; }
        if (J.t < 1.7 || !this.pot.full && J.t < 4) return;
        this.pot.into = null;
        if (again) { y.cup = { what: J.what, empty: false, enough: false, t: 0 }; cup!.offer = false; cup!.still = false; player.cupLeft = HELD; this.o.hold(J.what === "gahwa" ? "gahwa" : "tea", true); y.poured++; this.o.tell("them", MORE); this.back(s, J); return; }
      }
      J.step = "give"; J.t = 0;
      if (!(again && c.enough)) { w.offers = true; if (to) { const g = to.e!.w; g.cup = "gahwa"; g.empty = true; g.offers = true; g.eyes = w; } else this.o.tell("them", J.what === "gahwa" ? COFFEE : TEA); }
      return;
    }
    if (J.step === "give") {
      if (to) {
        const g = to.e!.w;
        if (J.t < 0.9) return;
        // (his hand's round it: it's his now, and the next of the little stack's on top)
        g.empty = false; g.offers = false; w.offers = false; to.had = 0; crowd.mannersOf(g).nod(); g.eyes = undefined;
        J.left--;
        // (you, if you've sat down since; else the next with nothing in his hands)
        const n = J.left > 0 ? this.thirsty(to) : null;
        this.after(0.5, () => { if (this.job !== J) return; if (y.in && y.salam && y.sat > 1 && !y.cup && y.poured === 0) this.goTo(s, "you", J); else if (n && n.at === "sat") this.goTo(s, n, J); else this.back(s, J); });
        J.step = "wait"; J.t = 0;
        return;
      }
      if (c?.enough) {
        // (taken back from you, with a word)
        if (J.t < 0.2) { const sip = player.cup; if (sip) sip.offer = true; w.offers = true; w.empty = true; }
        if (J.t > 1) { y.cup = null; player.cupLeft = 0; player.dropCup(); w.empty = false; w.offers = false; this.teaIn = 9; this.o.tell("them", HEALTH[(this.house.keeper.seed + y.poured) % HEALTH.length]!); crowd.mannersOf(w).nod(); this.back(s, J); }
        return;
      }
      if (J.t > 0.45) {
        J.step = "wait"; J.t = 0;
        this.o.prompt("diwan-cup", { text: J.what === "gahwa" ? TAKE_COFFEE : TAKE_TEA, at: () => ({ x: p.x, z: p.z }), r: 3, act: () => {
          if (this.job !== J || J.step !== "wait" || !player.reachCup(HELD)) return;
          this.o.prompt("diwan-cup", null); y.took = 0.5; y.reach = 0; this.o.hold(J.what === "gahwa" ? "gahwa" : "tea", false, true);
        } });
      }
      return;
    }
    if (J.step === "wait" && you) {
      if (y.reach >= 0) {
        y.reach += dt;
        if (y.reach > 0.75) {
          y.reach = -1; w.offers = false; if (J.what === "chai") w.empty = true;
          y.cup = { what: J.what, empty: false, enough: false, t: 0 }; this.o.hold(J.what === "gahwa" ? "gahwa" : "tea", true); player.hasCup();
          if (J.what === "gahwa") y.poured++; else y.teas++;
          this.o.tell("you", HEALTH[0]!); this.back(s, J);
        }
      } else if (J.t > 16) { this.o.prompt("diwan-cup", null); w.offers = false; if (J.what === "gahwa") y.poured = Math.max(1, y.poured); else y.teas = 1; this.rest = 25; this.back(s, J); }
    }
  }
  /** the next of those with nothing in his hands who'd like some (`by`: nearest to him) */
  private thirsty(by?: Someone): Someone | null {
    let best: Someone | null = null, d = Infinity;
    for (const q of this.people) {
      if (q === by || q.who.role === "pours" || q.at !== "sat" || !q.e?.here || q.t < 6) continue;
      const w = q.e.w;
      // (had his: he's shaken it, and it's taken as the pot comes by)
      if (w.cup && q.had < 70 || !w.cup && q.had >= 0) continue;
      const l = by ? Math.hypot(q.e.x - by.e!.x, q.e.z - by.e!.z) : -q.t;
      if (l < d) { d = l; best = q; }
    }
    return best;
  }
  private start(s: Someone, who: "you" | Someone, what: Drink): void {
    const J: NonNullable<Job> = this.job = { for: who, step: "rise", t: 0, what, left: 3 };
    this.rise(s, () => {
      if (this.job !== J || !s.e?.here) return;
      const w = s.e.w;
      // (over by the coffee for the pot and the cups, if there's a place for it)
      const c = this.room!.coffee, go = () => { if (this.job !== J || !s.e?.here) return; w.cup = what; w.empty = false; this.pot.kind = what === "gahwa" ? "dallah" : "teapot"; this.pot.give(w.c); this.pot.on = true; w.layer = this.pot; this.goTo(s, who, J); };
      if (!c || !this.walk(s, c.x, c.z, () => { s.e?.stand(); this.o.crowd.mannersOf(w).start("give", 1); this.after(0.7, go); })) go();
    });
  }
  /** To stand before somebody, near enough to hand him something. */
  private goTo(s: Someone, who: "you" | Someone, J: NonNullable<Job>): void {
    const { player, crowd } = this.o, room = this.room!, p = who === "you" ? player.character.root.position : who.e!.w.c.root.position, yaw = who === "you" ? player.character.root.rotation.y : who.e!.w.heading;
    J.for = who; J.step = "go"; J.t = 0;
    // (on the floor, his legs are out before him)
    const legs = (who === "you" ? player.perch?.seat.low !== undefined : room.seats[who.seat]?.low) ? 0.12 : 0;
    // (before you, he keeps to the side away from the view: you see the cup go from hand to hand)
    const from = who === "you" && this.side ? [[-0.55 * this.side, 1.02], [-0.8 * this.side, 1.04], [-0.3 * this.side, 1.02]] as const : [];
    for (const [a, d] of [...from, ...HANDING]) {
      const x = p.x + Math.sin(yaw + a) * (d + legs), z = p.z + Math.cos(yaw + a) * (d + legs);
      if (!room.grid.clear([x, z], [x, z])) continue;
      if (this.walk(s, x, z, () => {
        if (this.job !== J) return;
        const w = s.e!.w; s.e!.stand(Math.atan2(p.x - s.e!.x, p.z - s.e!.z)); w.floored = true;
        if (who === "you") w.gaze = this.face(); else { w.eyes = who.e!.w; who.e!.w.eyes = w; if (who.e!.w.cup) { who.e!.w.empty = true; } }
        J.step = "pour"; J.t = 0; crowd.mannersOf(w).nod(0.7);
        const mine = who === "you" ? player.cup : null;
        if (mine && !this.you.cup?.enough) mine.offer = true;
      })) return;
    }
    // (no getting to him: he's left as he is a while)
    if (who === "you") { this.rest = 25; this.you.poured = Math.max(1, this.you.poured); if (this.best()) this.o.tell("them", SIT_HERE); } else who.had = Math.max(0, who.had);
    this.back(s, J);
  }
  private back(s: Someone, J: NonNullable<Job>): void {
    const w = s.e?.w, sip = this.o.player.cup;
    J.step = "back"; J.t = 0; this.pot.into = null; this.o.prompt("diwan-cup", null);
    if (sip && this.you.reach < 0) sip.offer = false;
    if (!w || !s.e!.here) { this.job = null; return; }
    w.offers = false; w.gaze = undefined; w.eyes = undefined;
    const c = this.room!.coffee, down = () => { this.pot.on = false; w.cup = undefined; w.empty = false; this.after(0.5, () => { if (w.layer === this.pot) { w.layer = undefined; this.pot.hide(); } this.job = null; this.rest = this.teaIn || (this.you.in ? 14 + Math.random() * 10 : 30 + Math.random() * 30); this.teaIn = 0; if (s.e?.here) this.home(s); }); };
    if (!c || !this.walk(s, c.x, c.z, () => { s.e?.stand(); down(); })) down();
  }

  // ---- you --------------------------------------------------------------------------------------------------------------------

  /** Your shoes, off as you come in at the door and on again as you go. */
  private feet(p: THREE.Vector3): void {
    const d = this.house.door, a = (p.x - d.x) * d.nx + (p.z - d.z) * d.nz, side = Math.abs((p.x - d.x) * d.nz - (p.z - d.z) * d.nx), y = this.you;
    if (y.shod && Math.abs(p.y - this.room!.y) < 1.2 && (a < 0.12 && a > -1.2 && side < d.w / 2 + 0.2 || y.in)) this.shoe(false);
    else if (!y.shod && a > 0.3 && !y.in) this.shoe(true);
  }
  private shoe(on: boolean): void {
    const { player } = this.o, y = this.you, c = player.character;
    y.shod = on;
    if (!player.active && this.room) player.manners.start("knees", 0.95);
    const change = () => {
      if (!on) { y.look = structuredClone(c.params.look); c.wear(unshod(c.params.look)); }
      else if (y.look) { c.wear(y.look); y.look = null; }
      if (this.room) this.count();
    };
    if (this.room) this.after(0.45, change); else change();
  }

  /** The greeting (its own button, or the room's prompt): to all of them. True if it's been taken as that. */
  salam(): boolean {
    const y = this.you, { crowd, player } = this.o;
    if (!y.in || y.salam || this.closed) return false;
    y.salam = true; y.since = 0;
    this.o.prompt("diwan-salam", null);
    player.manners.start("heart", 1.6); player.manners.nod(1.1);
    this.o.tell("you", SALAM);
    this.turnIn = 4.5;
    this.after(0.9, () => {
      this.o.tell("them", REPLY);
      for (const q of this.people) if (q.e?.here && (q.at === "sat" || q.at === "up") && !q.e.busy) { const w = q.e.w, m = crowd.mannersOf(w); w.eyes = undefined; w.gaze = this.face(); if (!w.cup && !w.layer && Math.random() < 0.75) this.after(Math.random() * 0.5, () => { if (q.e?.here) m.start("heart", 1.5); }); m.nod(0.9 + Math.random() * 0.5); }
    });
    this.after(2.9, () => { const h = this.hostMan; if (!h || !y.in || y.ever) return; const s = this.best(); this.o.tell("them", SIT_HERE); if (s && h.at === "up") { crowd.mannersOf(h.e!.w).start("point", 2.2, undefined, Math.atan2(s.x - h.e!.x, s.z - h.e!.z)); } });
    return true;
  }
  /** the best place that's free: by the eldest, or near it */
  private best(): Seat | null {
    const room = this.room!, e = this.people.find(q => q.who.role === "eldest"), at = e && e.seat >= 0 ? room.seats[e.seat]! : null;
    let b: Seat | null = null, d = Infinity;
    room.seats.forEach((s, i) => { if (s.tag === "cards" || this.people.some(q => q.seat === i && (q.e || this.due(q)))) return; const l = at ? Math.hypot(s.x - at.x, s.z - at.z) : 0; if (l < d) { d = l; b = s; } });
    return b;
  }
  /** is this place somebody's? (those not back in it yet, too) */
  taken(x: number, z: number): boolean { const r = this.room; return !!r && (r.shut.some(s => Math.hypot(s.x - x, s.z - z) < 0.3) || r.seats.some((s, i) => Math.hypot(s.x - x, s.z - z) < 0.3 && this.people.some(q => q.seat === i && q.e && q.at !== "off"))); }

  private guest(dt: number, p: THREE.Vector3, free: boolean): void {
    const { player, crowd, prompt } = this.o, y = this.you, h = this.hostMan, d = this.house.door, sits = !!player.perch?.sat;
    y.since += dt; this.hostT += dt;
    y.sat = sits && y.in ? y.sat + dt : 0;
    if (sits && y.in) { y.ever = true; y.upFor = 0; } else if (y.in) y.upFor += dt;
    const out = Math.hypot(p.x - d.x, p.z - d.z);
    // (a word at the door, if he stands at it)
    if (this.closed) {
      y.upFor = free && out < 1.7 ? y.upFor + dt : 0;
      if (y.upFor > 1.1 && !y.bye) { y.bye = true; this.o.tell("them", WOMENS); }
      if (out > 14) y.bye = false;
      return;
    }
    // ---- the host: up as you come to the door, and by you when you're in
    if (h) {
      const w = h.e!.w, comes = !y.ever && !y.hello && (y.in || out < 4.5 && (p.x - d.x) * d.nx + (p.z - d.z) * d.nz > 0) && free;
      if (this.host === "sits" && (comes || y.ever && y.in && y.upFor > 1.6 && out < 4 && !y.bye) && h.at === "sat") {
        const bye = y.ever;
        this.host = "goes"; this.hostT = 0;
        this.rise(h, () => { const [x, z] = this.beside(bye); if (!this.walk(h, x, z, () => this.meets(h))) this.meets(h); });
      }
      if (this.host === "by" || this.host === "door") {
        w.gaze = this.face();
        const away = Math.hypot(h.e!.x - p.x, h.e!.z - p.z), turn = Math.atan2(p.x - h.e!.x, p.z - h.e!.z);
        if (w.mode === "stand" && Math.abs(wrap(turn - w.heading)) > 0.5) { crowd.stay(w, 1e8, turn); w.floored = true; }
        // (you've sat down, or thought better of it: back to his place; he waits till you've been shown where)
        if (sits && y.sat > 1.2 || !y.in && out > 9 || this.host === "by" && this.hostT > 14 && away > 2.5 || this.host === "door" && y.in && out > 5) { this.host = "sits"; w.gaze = undefined; this.home(h); }
      }
    }
    // ---- the salam, for whoever doesn't know its button
    const ask = y.in && !y.salam && free && y.since > 0.6 && y.asked >= 0;
    if (!y.in) y.since = 0;
    if (y.in && !y.salam) prompt("diwan-salam", ask ? { text: SAY_SALAM, at: () => p, r: 3, act: () => { y.took = 0.4; this.salam(); } } : null); else prompt("diwan-salam", null);
    // ---- his hand to each of them, as you come up to him
    this.round(p, free, sits);
    // ---- dates, on the table by you
    const hungry = y.in && sits && y.sat > 1.5 && !y.cup && y.reach < 0 && this.job?.step !== "wait" && this.job?.step !== "give" && y.dates < 3 && !player.cup && y.salam;
    prompt("diwan-date", hungry ? { text: HAVE_DATE, at: () => p, r: 3, act: () => { if (!player.drink()) return; y.dates++; y.took = 0.4; this.o.hold("date", true); if (y.dates === 1) this.o.tell("them", DATE); } } : null);
    this.asks = !!ask || !!hungry;
    // ---- and out: the host's word at the door
    if (y.salam && y.ever && !y.in && !y.bye && out < 5 && (p.x - d.x) * d.nx + (p.z - d.z) * d.nz > 0) { y.bye = true; this.o.tell("them", BYE.host[this.house.keeper.seed % BYE.host.length]!); if (h && h.at === "up") { crowd.mannersOf(h.e!.w).start("heart", 1.8); crowd.mannersOf(h.e!.w).nod(); } }
    if (!y.in && out > 14 && (y.salam || y.ever || y.hello)) { y.salam = y.ever = y.bye = y.hello = false; y.poured = y.teas = y.dates = 0; for (const q of this.people) q.met = false; }
  }
  /** Where the host stands: inside the door as you come, to one side of it; and as you go. */
  private beside(bye: boolean): P2 {
    const room = this.room!, d = this.house.door, p = this.o.player.character.root.position;
    let best: P2 = room.mat, s = -Infinity;
    for (const side of [0.9, -0.9, 1.3, -1.3, 0.5, -0.5]) for (const inn of bye ? [1.1, 1.6] : [1.9, 2.4, 1.4]) {
      const x = d.x - d.nx * inn + d.nz * side, z = d.z - d.nz * inn - d.nx * side;
      if (!room.grid.clear([x, z], [x, z])) continue;
      const q = Math.min(1.2, Math.hypot(x - p.x, z - p.z)) - Math.abs(inn - (bye ? 1.1 : 1.9)) * 0.5 - Math.abs(Math.abs(side) - 0.9) * 0.4;
      if (q > s) { s = q; best = [x, z]; }
    }
    return best;
  }
  private meets(h: Someone): void {
    const { crowd } = this.o, w = h.e!.w, p = this.o.player.character.root.position, y = this.you;
    h.at = "up"; h.t = 0; this.hostT = 0;
    h.e!.stand(Math.atan2(p.x - h.e!.x, p.z - h.e!.z)); w.floored = true; w.gaze = this.face();
    if (y.ever) { this.host = "door"; return; }
    this.host = "by"; y.hello = true;
    crowd.mannersOf(w).start("heart", 1.8); crowd.mannersOf(w).nod();
    this.o.tell("them", HELLO[(this.house.keeper.seed + (this.house.keeper.women ? 2 : 0)) % HELLO.length]!);
  }

  private up: Someone | null = null;
  private upT = 0;
  /** After the salam, round the room: whoever you come up to gets up, and it's a press to take his hand. */
  private round(p: THREE.Vector3, free: boolean, sits: boolean): void {
    const { player, crowd, prompt } = this.o, y = this.you;
    this.upT += 0.1;
    const u = this.up;
    if (u) {
      const e = u.e, d = e?.here ? Math.hypot(e.x - p.x, e.z - p.z) : 99;
      // (gone past, or sat down by him: he sits again, and doesn't get up for you a second time)
      if (!e?.here || u.met || sits || d > 2.4 || this.upT > 9) { prompt("diwan-hand", null); this.up = null; if (e?.here && !u.met && u.at === "up") { u.met = true; e.w.gaze = undefined; this.sitDown(u); } return; }
      if (u.at !== "up") return;
      e.w.gaze = this.face();
      const turn = Math.atan2(p.x - e.x, p.z - e.z);
      if (Math.abs(wrap(turn - e.w.heading)) > 0.35) { crowd.stay(e.w, 1e8, turn); e.w.floored = true; }
      // (looking at a place to sit, not at him: the button's for sitting)
      const to = (x: number, z: number): number => Math.abs(wrap(Math.atan2(x - p.x, z - p.z) - player.move.heading)), him = to(e.x, e.z);
      const seat = this.room!.seats.some(s => Math.hypot(s.x - p.x, s.z - p.z) < 1.5 && to(s.x, s.z) < him - 0.15 && !this.taken(s.x, s.z));
      prompt("diwan-hand", d < 1.9 && free && him < 1.4 && !seat ? { text: { en: `Greet ${u.who.name.en}`, ar: `سلّم على ${u.who.name.ar}` }, at: () => ({ x: e.x, z: e.z }), r: 2.2, act: () => this.shake(u) } : null);
      return;
    }
    if (!y.in || !y.salam || sits || !free || y.since < 1.8) return;
    let best: Someone | null = null, m = 1.75;
    for (const q of this.people) {
      if (q.met || q.at !== "sat" || q.t < 1 || !q.e?.here || this.job && (this.job.for === q || q.who.role === "pours")) continue;
      const d = Math.hypot(q.e.x - p.x, q.e.z - p.z), a = Math.abs(wrap(Math.atan2(q.e.x - p.x, q.e.z - p.z) - player.move.heading));
      if (d < m && a < 1.2) { m = d; best = q; }
    }
    if (best) { this.up = best; this.upT = 0; this.rise(best, () => undefined); best.e!.w.gaze = this.face(); }
  }
  private shake(u: Someone): void {
    const { player, crowd } = this.o, w = u.e!.w, me = player.character, p = me.root.position, q = w.c.root.position, d = Math.hypot(p.x - q.x, p.z - q.z), a = player.manners, b = crowd.mannersOf(w);
    u.met = true; this.you.took = 0.4;
    this.o.prompt("diwan-hand", null);
    const nose = d < 0.95 && !u.who.woman && u.who.years > 40;
    if (d < 1.25 && !u.who.woman) { a.start("shake", 2.1, w.c); b.start("shake", 2.1, me); if (nose) { a.leanIn("nose", 1.9, w.c); b.leanIn("nose", 1.9, me); } }
    else { a.start("heart", 1.5); b.start("heart", 1.5); }
    a.nod(); b.nod();
    this.o.tell("them", { en: `Hala, welcome. I'm ${u.who.name.en}.`, ar: `هلا والله، أنا ${u.who.name.ar}` });
    this.after(2.3, () => { if (u.e?.here && u.at === "up") { u.e.w.gaze = undefined; this.sitDown(u); } this.up = null; });
  }

  /** Sat down: the way the view comes round to for a moment, from the side, along the room (null: it's yours). */
  turn(): number | null {
    const seat = this.o.player.perch?.seat, room = this.room, y = this.you;
    if (!seat || !room || !y.in || y.sat > 1.6) return null;
    if (y.sat < 0.05 || !this.turnTo) {
      const open = (a: number): number => { let d = 0; while (d < 4 && inRing(seat.x + Math.sin(a) * (d + 0.4), seat.z + Math.cos(a) * (d + 0.4), room.ring)) d += 0.4; return d; };
      // (not from behind somebody's head)
      const by = (side: number): number => this.people.some(q => q.e?.here && Math.hypot(q.e.x - seat.x, q.e.z - seat.z) < 1.9 && Math.abs(wrap(Math.atan2(q.e.x - seat.x, q.e.z - seat.z) - seat.yaw - 1.3 * side)) < 0.7) ? 3 : 0;
      const l = open(seat.yaw + 1.15) - by(1), r = open(seat.yaw - 1.15) - by(-1);
      this.side = l >= r ? 1 : -1;
      this.turnTo = seat.yaw + 1.15 * this.side - Math.PI;
    }
    return this.turnTo;
  }
  private near(r: number): boolean { const p = this.o.player.character.root.position, d = this.house.door; return Math.hypot(p.x - d.x, p.z - d.z) < r; }
  private after(secs: number, act: () => void): void { this.later.push({ in: secs, act }); }
}
/** a cup you hold till it's taken: more sips in it than you'll have */
const HELD = 40;
const KEYS = ["diwan-salam", "diwan-hand", "diwan-cup", "diwan-enough", "diwan-date"] as const;
