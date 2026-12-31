/**
 * Playing online, the street round a player is the same for whoever's near them: the traffic with its lamps and its crashes, the lights at
 * the junctions, the people about, the parked cars that have been driven off and those left somewhere. Each game goes on running the cars
 * and the people it put there itself, and tells the others where they are ten times a second (playground/online/nearby.ts); they're shown
 * there a moment late, solid, and kept clear of. New ones turn up only where nobody else is nearer; what comes to be nearer somebody else
 * is passed on to them, and so is everything of somebody who leaves.
 */
import type { CityLife } from "../../playground/crowd/CityLife";
import type { Crowd, Guest, GuestAt, Made, Walker } from "../../playground/crowd/Crowd";
import { STAND_CLIP } from "../../playground/drive/DriverBody";
import { BIT, NEARBY_MOST, writeCars, writePeople, type About, type PersonTold } from "../../playground/online/nearby";
import type { Mate, OnlineSession } from "../../playground/online/session";
import { nameHash } from "../../playground/online/wire";
import type { CarTold, Company, MateCar, Obstacle, Traffic } from "../traffic/Traffic";
import type { PlateNo } from "../traffic/plates";
import { kindOrNull } from "../traffic/vehicles";

/** a car somebody's left standing */
export interface LeftCar { id: number; name: string; variant: number; x: number; y: number; z: number; yaw: number; plate: PlateNo }
export interface SharedNeeds {
  session: Pick<OnlineSession, "together" | "clock" | "id" | "mates" | "do" | "about" | "onDo" | "onJoined" | "onAbout" | "onMate">;
  /** where the others are, and what they're driving */
  others: { places: readonly { id: number; x: number; y: number; z: number; mode: number }[]; driving: readonly MateCar[] };
  traffic: Traffic; phone: boolean;
  crowd: Crowd | null; life: CityLife | null; clips: Iterable<string>;
  /** a parked car's been driven off from there */
  goneFrom: (x: number, z: number) => void;
  /** the cars you've driven and left; one set down for somebody else's (null: its model isn't in yet); taken away; the one you're in */
  cars: { left(): LeftCar[]; put(c: LeftCar): number | null; take(id: number): void; driven(): number | null } | null;
}
/** ten times a second; to those within so far, m: of the cars (the further ones every third time), of the people */
const EVERY = 0.1, CARS = 430, FAR_CARS = 170, PEOPLE = 95, HEARD = 1.2, REACH = 1000;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v), whole = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 0xffffffff, place = (v: unknown): v is number => num(v) && Math.abs(v) < 150_000;
/** what may be said of where somebody was made for (engine/character/people/look.ts Where) */
const SAID: Record<string, "string" | "boolean" | "number"> = { place: "string", winter: "boolean", jogging: "boolean", elder: "boolean", sex: "string", dress: "string", group: "string", years: "number", hour: "number", district: "string", cast: "string", dusty: "boolean", travellers: "boolean" };

export class SharedLife {
  private wait = 0; private turn = 0; private slow = 0; private x = 0; private y = 0; private z = 0; private seenAt = -1;
  private readonly heard = new Map<number, number>(); private readonly since = new Map<number, number>();
  /** how late each's telling comes, s: the most of the last while */
  private readonly late = new Map<number, number>();
  private others_: { id: number; x: number; z: number; tells: boolean }[] = [];
  private readonly clips = new Map<number, string>();
  private readonly names = new WeakMap<Walker, { gid: number; made: Made; away: boolean }>(); private nextGid: number;
  private readonly made = new Map<number, Made | null>(); private readonly guests = new Map<number, Walker>(); private readonly asked = new Map<number, number>();
  private readonly gone: [number, number][] = []; private readonly left = new Map<number, string>(); private resend = -1;
  private readonly theirs = new Map<string, { car: LeftCar; id: number | null }>();
  private readonly company: Company;

  constructor(private readonly o: SharedNeeds, random: () => number = Math.random) {
    for (const n of o.clips) this.clips.set(nameHash(n), n);
    this.nextGid = Math.floor(random() * 2 ** 21) * 2048;
    const me = this, s = o.session;
    this.company = { get me() { return s.id; }, get now() { return s.together ? me.even ?? s.clock / 1000 : null; }, get others() { return me.others_; }, light: o.phone, get behind() { return me.behind; }, tell: w => s.do({ ...w, k: `car ${w.k}` }) };
    o.traffic.numberFrom(Math.floor(random() * 2 ** 20) * 2048); o.traffic.company = this.company;
    if (o.crowd) { o.crowd.onClaim = (_from, gid, w) => { this.guests.delete(gid); this.keep(w, gid); s.do({ k: "folk mine", gid }); }; }
    if (o.life) o.life.nearerOther = (x, z) => { const d = (x - this.x) ** 2 + (z - this.z) ** 2; return this.others_.some(p => { const e = (p.x - x) ** 2 + (p.z - z) ** 2; return e < d || (e === d && p.id < s.id); }); };
    // (beside whoever listens already: together.ts)
    const did = s.onDo, joined = s.onJoined, came = s.onMate;
    s.onDo = (w, at, from) => { if (typeof w.k === "string" && /^(car|folk|park) /.test(w.k)) { if (from) this.told(w, from); } else did(w, at, from); };
    s.onJoined = () => { joined(); this.resend = 1; this.heard.clear(); this.since.clear(); }; s.onMate = m => { came(m); this.resend = 1; };
    s.onAbout = (from, a) => this.about(from, a);
  }

  /** how far behind their telling the others' cars and people are shown, s: as late as it comes, and a turn and a bit more */
  private get wanted(): number { let l = 0.05; for (const v of this.late.values()) l = Math.max(l, v); return Math.min(0.6, l + EVERY * 1.4); }
  /** … eased to: moved at once by one late telling, every car and passer-by of theirs jumped back by as much */
  private eased = NaN;
  private get behind(): number { return Number.isNaN(this.eased) ? this.wanted : this.eased; }
  /** the server's clock for this frame, s: on by the frame's own time (read off the clock, it's a millisecond or two out each frame, and they judder), and slowly to the clock's */
  private even: number | null = null;

  /** Before the traffic's and the people's turn, each frame that goes by (not while paused: then the others take over what's here). */
  update(dt: number, you: { x: number; y: number; z: number }): void {
    const { session: s, traffic, crowd } = this.o, real = s.clock / 1000, off = this.even === null ? Infinity : real - this.even - dt; this.x = you.x; this.y = you.y; this.z = you.z;
    const now = this.even = Math.abs(off) < 0.06 ? this.even! + dt + off * Math.min(1, dt * 1.5) : real, want = this.wanted;
    this.eased = Number.isNaN(this.eased) || !this.others_.length ? want : this.eased + Math.max(-0.06 * dt, Math.min(0.12 * dt, want - this.eased));
    if (dt <= 0) return;
    // (been away: what the others have been driving meanwhile is theirs)
    if (this.seenAt >= 0 && now - this.seenAt > 1) traffic.yields = now + 2; this.seenAt = now;
    this.others_ = [];
    if (s.together) for (const p of this.o.others.places) {
      const near = (p.x - you.x) ** 2 + (p.z - you.z) ** 2 < REACH * REACH; if (!near) { this.since.delete(p.id); continue; }
      if (!this.since.has(p.id)) this.since.set(p.id, now);
      const h = this.heard.get(p.id) ?? -9, tells = now - h < HEARD;
      // (one whose game says nothing, paused or behind another tab, is no company: the street round them is yours to run)
      if (tells || now - this.since.get(p.id)! < 3) this.others_.push({ id: p.id, x: p.x, z: p.z, tells });
    }
    traffic.mates(s.together ? this.o.others.driving.filter(m => (m.x - you.x) ** 2 + (m.z - you.z) ** 2 < 300 * 300) : []);
    if (crowd) { crowd.shared = s.together ? { now, behind: this.behind } : null; this.folk(dt, now); }
    if ((this.slow -= dt) <= 0) { this.slow = 0.5; if (s.together) { this.parkedCars(); this.passOn(now); } for (const k of [...this.late.keys()]) this.late.set(k, this.late.get(k)! * 0.97); }
    if (this.resend > 0 && (this.resend -= dt) <= 0) this.again();
    if (!s.together || (this.wait -= dt) > 0) return;
    this.wait = Math.max(0, this.wait + EVERY); this.turn++;
    if (this.others_.length || this.o.others.places.some(p => (p.x - you.x) ** 2 + (p.z - you.z) ** 2 < REACH * REACH)) this.tell(now);
  }

  /** Those on foot, for the drivers to stop for (after the vehicles have told where they are). */
  warn(obstacles: Obstacle[]): void { if (this.o.session.together) for (const p of this.o.others.places) if (p.mode === 0 && (p.x - this.x) ** 2 + (p.z - this.z) ** 2 < 200 * 200) obstacles.push({ x: p.x, y: p.y, z: p.z, r: 0.35 }); }

  private tell(now: number): void {
    const { traffic, crowd, session: s } = this.o, at = { x: this.x, y: this.y, z: this.z }, cars: CarTold[] = [], all = this.turn % 3 === 0;
    traffic.tellOf(CARS, (c, far) => {
      if (far > FAR_CARS && !all) return false;
      cars.push({ uid: c.uid, kind: c.kind, variant: c.variant, x: c.x, y: c.y, z: c.z, yaw: c.yaw, speed: c.speed, slope: c.slope, braking: c.braking, ind: c.ind, flash: c.flash > 0, aboard: c.aboard, wreck: c.wrecked ? { ...c.q } : null });
      return cars.length < 190;
    });
    s.about(writeCars(now * 1000, at, cars));
    if (!crowd) return;
    const people: { p: PersonTold; d: number }[] = [];
    for (const w of crowd.people) {
      const is = this.names.get(w); if (w.away) { if (is) is.away = true; continue; }
      if (w.guest || w.mode === "held" || w.mode === "lineup") continue;
      const q = w.c.root.position; let d = Infinity; for (const o of this.others_) d = Math.min(d, (o.x - q.x) ** 2 + (o.z - q.z) ** 2);
      if (d > PEOPLE * PEOPLE) continue;
      const gid = this.gid(w); if (gid === null) continue;
      const down = w.mode !== "stand" && w.mode !== "walk" && !!w.active, l = down ? crowd.lying(w) : null;
      people.push({ d, p: { gid, x: l?.x ?? q.x, y: l?.y ?? q.y, z: l?.z ?? q.z, yaw: l?.yaw ?? w.heading, v: down ? 0 : w.v, clip: nameHash(l?.clip ?? w.c.playing), at: l ? 0 : Math.max(0, w.c.playingAt), stride: w.strideK ?? 1,
        bits: (down ? BIT.down : 0) | (w.seat ? BIT.seat : 0) | (w.matching ? BIT.matched : 0) | (w.carry ? BIT.bag : 0) | (w.phone === "read" ? BIT.read : w.phone === "call" ? BIT.call : 0) | (w.cup ? BIT.cup : 0) | (w.ghost ? BIT.ghost : 0) } });
    }
    people.sort((a, b) => a.d - b.d); if (people.length) s.about(writePeople(now * 1000, at, people.slice(0, Math.floor(NEARBY_MOST / 21) - 1).map(p => p.p)));
  }

  private about(from: number, a: About): void {
    const now = this.o.session.clock / 1000; if (now - (this.seenAt < 0 ? now : this.seenAt) > 1) return;
    this.heard.set(from, now); this.late.set(from, Math.max(this.late.get(from) ?? 0, Math.min(0.5, Math.max(0, now - a.t))));
    if (a.cars.length) this.o.traffic.hear(from, a.t, a.cars);
    if (a.people.length && this.o.crowd) this.people(from, a, now);
  }

  // ---- the people ---------------------------------------------------------------------------------

  /** a walker's own number, a new one for each person they've been */
  private gid(w: Walker): number | null {
    const made = this.o.crowd!.madeOf(w); if (!made) return null;
    let n = this.names.get(w); if (!n || n.made !== made || n.away) this.names.set(w, n = { gid: this.nextGid = (this.nextGid + 1) >>> 0, made, away: false });
    return n.gid;
  }
  private keep(w: Walker, gid: number): void { const made = this.o.crowd!.madeOf(w); if (made) this.names.set(w, { gid, made, away: false }); }
  private ownBy(gid: number): Walker | null { for (const w of this.o.crowd?.people ?? []) if (!w.away && !w.guest && this.names.get(w)?.gid === gid) return w; return null; }

  private people(from: number, a: About, now: number): void {
    const crowd = this.o.crowd!, ask: number[] = [];
    for (const p of a.people) {
      const clip = this.clips.get(p.clip) ?? STAND_CLIP, at: GuestAt = { t: a.t, x: p.x, y: p.y, z: p.z, yaw: p.yaw, v: Math.min(7, p.v), clip, at: p.at, stride: p.stride, bits: p.bits };
      let w = this.guests.get(p.gid);
      if (w && (w.guest?.gid !== p.gid || w.away)) { this.guests.delete(p.gid); w = undefined; }
      if (w) { const g = w.guest!; if (g.from !== from) { if (now - g.heard < 0.8) continue; g.from = from; } const l = g.told[g.told.length - 1]; if (l && a.t <= l.t) continue; if (l && Math.hypot(l.x - p.x, l.z - p.z) > 12) g.told.length = 0; g.told.push(at); if (g.told.length > 8) g.told.shift(); g.heard = now; g.lost = 0; continue; }
      const far = (p.x - this.x) ** 2 + (p.z - this.z) ** 2; if (far > (PEOPLE + 15) ** 2) continue;
      // (one of yours, passed on a moment ago)
      const own = this.ownBy(p.gid); if (own) { if (from < this.o.session.id && now - (this.asked.get(p.gid) ?? -9) > 1.5) this.give(own, p.gid, from, at); continue; }
      const who = this.made.get(p.gid);
      if (who === undefined) { if (now - (this.asked.get(p.gid) ?? -9) > 1.5) { this.asked.set(p.gid, now); ask.push(p.gid); } continue; }
      if (!who) continue;
      if (!crowd.people.some(o => o.away && !o.task)) this.o.life?.lend(o => !o.guest && (o.c.root.position.x - this.x) ** 2 + (o.c.root.position.z - this.z) ** 2 > far + 100);
      try { const g = crowd.host(who, from, p.gid, at); if (g) { g.guest!.heard = now; this.guests.set(p.gid, g); } } catch { this.made.set(p.gid, null); }
    }
    for (let i = 0; i < ask.length; i += 60) this.o.session.do({ k: "folk who", to: from, of: ask.slice(i, i + 60) });
  }

  /** What's become of the others' people: gone from their game, or their game gone. */
  private folk(_dt: number, now: number): void {
    const crowd = this.o.crowd!;
    for (const [gid, w] of this.guests) {
      const g: Guest | undefined = w.guest; if (!g || g.gid !== gid || w.away) { this.guests.delete(gid); continue; }
      const here = this.others_.some(o => o.id === g.from && o.tells), p = w.c.root.position, d = (p.x - this.x) ** 2 + (p.z - this.z) ** 2;
      if (!here && this.others_.every(o => (o.x - p.x) ** 2 + (o.z - p.z) ** 2 > d) && d < PEOPLE * PEOPLE) { this.guests.delete(gid); crowd.own(w); this.keep(w, gid); continue; }
      if (now - g.heard > (here ? 1.5 : 3) || d > (PEOPLE + 45) ** 2) { this.guests.delete(gid); crowd.park(w); }
    }
    if (this.made.size > 600) for (const k of this.made.keys()) { if (!this.guests.has(k)) this.made.delete(k); if (this.made.size < 400) break; }
    if (this.asked.size > 600) this.asked.clear();
  }

  /** One of your own goes on in somebody else's game. */
  private give(w: Walker, gid: number, to: number, at?: GuestAt, always = false): boolean {
    const crowd = this.o.crowd!, made = crowd.madeOf(w), p = w.c.root.position, now = this.o.session.clock / 1000; if (!made || !this.o.life?.handOver(w, always)) return false;
    if (always) crowd.calm(w);
    this.made.set(gid, made); w.guest = { from: to, gid, told: [at ?? { t: now - this.behind, x: p.x, y: p.y, z: p.z, yaw: w.heading, v: w.v, clip: w.c.playing, at: w.c.playingAt, stride: w.strideK ?? 1, bits: w.matching ? BIT.matched : 0 }], heard: now + 0.5, lost: 0, clip: w.c.playing, at: w.c.playingAt };
    this.guests.set(gid, w); return true;
  }
  private passOn(now: number): void {
    const crowd = this.o.crowd; if (!crowd) return; const to = new Map<number, number[]>();
    for (const w of crowd.people) {
      if (w.away || w.guest) continue; const p = w.c.root.position, d = Math.hypot(p.x - this.x, p.z - this.z); if (d < 45) continue;
      const o = this.others_.find(q => q.tells && Math.hypot(q.x - p.x, q.z - p.z) < Math.min(PEOPLE - 25, d * 0.6)), gid = o && this.gid(w); if (!o || gid === null || gid === undefined || now - (this.asked.get(gid) ?? -9) < 3) continue;
      if (this.give(w, gid, o.id)) { const l = to.get(o.id); if (l) l.push(gid); else to.set(o.id, [gid]); }
    }
    for (const [id, of] of to) this.o.session.do({ k: "folk yours", to: id, of: of.slice(0, 60) });
  }

  // ---- parked cars, and those left somewhere ----------------------------------------------------------

  /** You're driving a parked car off. */
  took(x: number, z: number): void { const at: [number, number] = [Math.round(x * 100) / 100, Math.round(z * 100) / 100]; this.gone.push(at); if (this.gone.length > 200) this.gone.shift(); this.o.session.do({ k: "park took", at: [at] }); }

  private parkedCars(): void {
    const { cars, session: s } = this.o; if (!cars) return;
    // (you've got into one somebody left: it's yours now, and gone from where it stood)
    const d = cars.driven(); if (d !== null) for (const [tag, t] of this.theirs) if (t.id === d) { this.theirs.delete(tag); s.do({ k: "park back", tag }); }
    for (const [tag, t] of this.theirs) if (t.id === null && Math.hypot(t.car.x - this.x, t.car.z - this.z) < 400) { t.id = cars.put(t.car); if (t.id !== null) this.theirs.set(tag, t); }
    const is = cars.left().filter(c => ![...this.theirs.values()].some(t => t.id === c.id)).slice(-12), ids = new Set(is.map(c => c.id));
    for (const c of is) { const key = `${c.x.toFixed(1)} ${c.z.toFixed(1)} ${c.yaw.toFixed(1)}`; if (this.left.get(c.id) !== key) { this.left.set(c.id, key); this.leave(c); } }
    for (const id of this.left.keys()) if (!ids.has(id)) { this.left.delete(id); s.do({ k: "park back", tag: this.tag(id) }); }
  }
  private tag(id: number): string { return `${this.o.session.id}:${id}`; }
  private leave(c: LeftCar): void { const r = (v: number): number => Math.round(v * 1000) / 1000; this.o.session.do({ k: "park left", tag: this.tag(c.id), name: c.name, variant: c.variant, x: r(c.x), y: r(c.y), z: r(c.z), yaw: r(c.yaw), plate: c.plate }); }
  /** Somebody's come in: they're told what's been driven off and left till now. */
  private again(): void {
    this.resend = -1; if (!this.o.session.together) return;
    for (let i = 0; i < this.gone.length; i += 45) this.o.session.do({ k: "park took", at: this.gone.slice(i, i + 45) });
    this.left.clear();
  }

  // ---- what the others say ----------------------------------------------------------------------------

  private told(w: Record<string, unknown>, from: Mate): void {
    const { traffic, session: s, crowd, cars } = this.o, { x, y, z, yaw, uid, gid, tag, plate } = w, of = Array.isArray(w.of) ? w.of as unknown[] : [];
    if (w.k === "car mine" || w.k === "car gone") { if (whole(uid) && uid < 0xf0000000) traffic.told(from.id, { k: w.k === "car mine" ? "mine" : "gone", uid }); }
    else if (w.k === "car give") { if (Array.isArray(w.uids) && w.uids.length <= 24 && w.uids.every(whole) && whole(w.to)) traffic.told(from.id, { k: "give", uids: w.uids as number[], to: w.to }); }
    else if (w.k === "car hoot") { if (place(x) && place(z) && num(yaw)) { if (w.flash === true) traffic.sawFlash(x, z, yaw, num(y) ? y : NaN, true); else traffic.heardHorn(x, z, yaw, num(y) ? y : NaN, true); } }
    else if (w.k === "folk who" && crowd && w.to === s.id) {
      const say: unknown[] = []; for (const g of of.slice(0, 60)) if (whole(g)) { const o = this.ownBy(g), m = o && crowd.madeOf(o); if (m) say.push([g, m.seed, o.seed, m.where]); }
      // (a few at a time: what's said at once may be only so long)
      for (let i = 0; i < say.length;) { let n = 1; while (i + n < say.length && n < 8 && JSON.stringify(say.slice(i, i + n + 1)).length < 1050) n++; s.do({ k: "folk is", of: say.slice(i, i + n) }); i += n; }
    }
    else if (w.k === "folk is") for (const v of of.slice(0, 8)) {
      if (!Array.isArray(v) || !whole(v[0]) || !Number.isSafeInteger(v[1]) || !Number.isSafeInteger(v[2]) || !v[3] || typeof v[3] !== "object") continue;
      const where: Record<string, unknown> = {}; for (const [k, a] of Object.entries(v[3] as object)) if (Object.hasOwn(SAID, k) && typeof a === SAID[k] && (typeof a !== "number" || Number.isFinite(a)) && String(a).length < 40) where[k] = a;
      this.made.set(v[0], { seed: v[1] as number, is: v[2] as number, where: where as Made["where"] });
    }
    else if (w.k === "folk mine" && whole(gid)) { const g = this.guests.get(gid); if (g?.guest) g.guest.from = from.id; else { const o = this.ownBy(gid); if (o) { this.give(o, gid, from.id, undefined, true); } } }
    else if (w.k === "folk yours" && w.to === s.id) for (const g of of.slice(0, 60)) { const o = whole(g) ? this.guests.get(g) : undefined; if (o?.guest && crowd) { this.guests.delete(g as number); crowd.own(o); this.keep(o, g as number); this.asked.set(g as number, s.clock / 1000); } }
    else if (w.k === "park took" && Array.isArray(w.at)) { for (const p of (w.at as unknown[]).slice(0, 60)) if (Array.isArray(p) && place(p[0]) && place(p[1])) this.o.goneFrom(p[0], p[1]); }
    else if (w.k === "park back" && typeof tag === "string") {
      const t = this.theirs.get(tag); if (t) { this.theirs.delete(tag); if (t.id !== null && cars?.driven() !== t.id) cars?.take(t.id); }
      // (one of yours, got into by them)
      const [who, id] = tag.split(":").map(Number); if (who === s.id && from.id !== s.id && id !== undefined && this.left.has(id) && cars?.driven() !== id) { this.left.delete(id); cars?.take(id); }
    }
    else if (w.k === "park left" && typeof tag === "string" && tag.startsWith(`${from.id}:`) && tag.length < 24 && cars) {
      const p = plate as PlateNo | undefined, kind = typeof w.name === "string" ? kindOrNull(w.name) : null;
      if (!kind || !place(x) || !num(y) || Math.abs(y) > 2000 || !place(z) || !num(yaw) || !whole(w.variant) || w.variant >= kind.variants || !p || !whole(p.code) || p.code > 99 || !whole(p.serial) || p.serial > 99999) return;
      const t = this.theirs.get(tag), car: LeftCar = { id: 0, name: kind.name, variant: w.variant, x, y, z, yaw, plate: { code: p.code, serial: p.serial, public: p.public === true } };
      if (t && Math.hypot(t.car.x - x, t.car.z - z) < 0.2 && t.car.name === car.name) return;
      if (t?.id != null) cars.take(t.id); if (!t && [...this.theirs.keys()].filter(k => k.startsWith(`${from.id}:`)).length >= 12) return;
      this.theirs.set(tag, { car, id: null });
    }
  }
}
