/**
 * War declared, and what comes of it (warPlan.ts has the rules): the strikes on their way there and home, what their bombs and the HIMARS'
 * rockets have done, and the waves of missiles that come back at Al-Bariq till there's nothing left to fire them. All of it goes by its own
 * clock and by numbers that are the same for everybody, so playing online it's one war.
 */
import * as THREE from "three";
import { rng } from "../../kit/Kit";
import type { AirForce, StrikeFlight } from "./AirForce";
import type { Himars, HimarsWorld } from "./Himars";
import type { Retaliation } from "./Retaliation";
import type { Track } from "./sortie";
import type { JetId } from "./types";
import { JETS } from "./types";
import { ALERT, ANSWERS, APART, type Bomb, bombAt, bombs, COUNTRIES, type Country, firing, REACH, route, siteOf, SITES, slotOf, type Striker, STRIKERS, strikerOf, strikeWays, waitFor, WAITS, waveEvery, waveSize, type WarSite, whole } from "./warPlan";
import { WarBlows } from "./WarBlows";
import { WarGround } from "./WarGround";
import { loadWeapons } from "./jetModel";

/** what's followed by a camera and counted down to: a strike, or the HIMARS' rockets (RocketCams.ts) */
export type Shown = Pick<Himars, "busy" | "since" | "target" | "lead" | "waiting" | "hitsIn"> & { /** a jet, this long, m */ jet?: number };
export interface Sent { seed: number; jet: JetId; flight: number; x: number; z: number; /** s till it rolls */ wait: number }
export interface WarWorld extends HimarsWorld {
  iraq(x: number, z: number): boolean; say(text: string): void; answer: Retaliation;
  air: Pick<AirForce, "strike" | "striking" | "slots" | "atWar"> | null; physics: ConstructorParameters<typeof WarGround>[0]["physics"];
  /** a sortie worked out, away from the game's own thread */ fly(id: JetId, ways: ReturnType<typeof route>, w: ReturnType<typeof strikeWays>): Promise<Track>;
}
type Stage = "waiting" | "taking off" | "on its way" | "coming home" | "landing";

export class Strike implements StrikeFlight, Shown {
  readonly key: number; readonly id: JetId; readonly jets: 1 | 2; readonly jet: number; track!: Track; age: number; light = false; list: Bomb[] = []; next = 0; first = 0; last = 0; readonly target: { x: number; z: number }; readonly meshes: THREE.Object3D[] = [];
  constructor(readonly what: Striker, readonly sent: Sent, readonly mine: boolean, private readonly air: WarWorld["air"], late: number) { this.key = sent.seed; this.id = what.id; this.jets = what.jets; this.jet = JETS[what.id].size[2] * (what.id === "b52" ? 1.4 : 1); this.age = late - sent.wait - ALERT; this.target = { x: sent.x, z: sent.z }; }
  get flight(): number { return this.sent.flight; }
  get ready(): boolean { return !!this.track; }
  get done(): boolean { return this.ready && this.age > this.track.time + 120; }
  /** in the sky, or on the runway: its place is taken */
  get out(): boolean { return !this.ready || this.age < this.track.time + 420; }
  get busy(): boolean { return this.ready && this.age < this.track.time; }
  get waiting(): boolean { return this.age < -ALERT; }
  get hitsIn(): number | null { return !this.ready || this.next >= this.list.length ? null : Math.max(0, this.first - this.age); }
  get since(): number { return this.ready && this.next > 0 ? this.age - this.last : 1e9; }
  get lead(): Shown["lead"] { const c = this.air?.striking(this); if (!c || !this.busy) return null; const s = Math.hypot(c.vx, c.vy, c.vz), a = c.at; return s > 25 ? { x: a.x, y: a.y + 1.5, z: a.z, dx: c.vx / s, dy: c.vy / s, dz: c.vz / s, age: this.age } : { x: a.x, y: a.y + 1.5, z: a.z, dx: Math.sin(a.yaw), dy: 0, dz: Math.cos(a.yaw), age: this.age }; }
  get stage(): Stage { if (!this.ready || this.age < 0) return "waiting"; const t = this.track; return this.age < t.off + 12 ? "taking off" : this.next < this.list.length ? "on its way" : this.age < t.on - 90 ? "coming home" : "landing"; }
}
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const P = { x: 0, y: 0, z: 0 }, V = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);

export class War {
  /** who it's with (null: peace) */ on: Country | null = null;
  /** its number */ id = 0; readonly hurt = whole(); readonly strikes: Strike[] = [];
  /** s it's been going; how many waves have come; when the next does */ t = 0; waves = 0; next = Infinity; /** how it last ended */ ended: "won" | "peace" | null = null;
  readonly stats = { strikes: 0, bombs: 0, waves: 0, missiles: 0 };
  /** playing online: who's told */ tell: ((w: Record<string, unknown>) => void) | null = null;
  private readonly over_ = new Set<number>(); private readonly blows: WarBlows; private readonly ground: WarGround; private arms: Awaited<ReturnType<typeof loadWeapons>> | null = null; private asked = false; private won = Infinity; private readonly group = new THREE.Group(); private order = Promise.resolve(); private readonly due: { seed: number }[] = [];
  constructor(private readonly o: WarWorld) { this.blows = new WarBlows(o); this.ground = new WarGround({ scene: o.scene, mobile: o.mobile, heightAt: o.heightAt, physics: o.physics }); this.group.name = "war's bombs"; o.scene.add(this.group); }

  // ---- what you do -----------------------------------------------------------------------------------------
  /** `theirs`: another player's word (its number, and who) */
  declare(country: string, theirs?: { id: number; who: string }): boolean {
    const c = COUNTRIES.find(q => q.id === country); if (!c || this.on) return false; const id = theirs?.id ?? Math.floor(Math.random() * 0x7fffffff); if (this.over_.has(id)) return false;
    this.begin(c, id); this.o.say(`${theirs ? `${theirs.who} has declared war` : "War declared"} on ${c.name}. ${c.name} will fire on Al-Bariq Air Base`); if (!theirs) this.tell?.({ k: "war", c: c.id, id }); return true;
  }
  private begin(c: Country, id: number): void { this.on = c; this.id = id; this.ended = null; this.t = this.waves = 0; this.next = WAITS; this.won = Infinity; Object.assign(this.hurt, whole()); for (const s of SITES) this.ground.burn(s.id, false); if (this.o.air) this.o.air.atWar = true; }
  /** a ceasefire: what's in the air still comes down */
  peace(who?: string): void { const c = this.on; if (!c) return; this.end("peace"); this.o.say(`${who ? `${who} has called a ceasefire` : "Ceasefire"} with ${c.name}`); if (!who) this.tell?.({ k: "peace", id: this.id }); }
  private end(how: "won" | "peace"): void { this.over_.add(this.id); this.on = null; this.ended = how; this.next = Infinity; }

  /** s till their next wave goes up */
  get firesIn(): number | null { return this.on && Number.isFinite(this.next) ? Math.max(0, this.next - this.t) : null; }
  /** how many of its flights are at home */
  free(s: Striker): number { return s.flights - this.strikes.filter(q => q.id === s.id && q.out).length - this.due.filter(q => (q as { id?: string }).id === s.id).length; }
  /** Send one there. It goes as soon as the runway's clear; false: none of them's at home. */
  send(jet: JetId, x: number, z: number): boolean {
    const what = strikerOf(jet); if (!what || !this.on || !this.o.iraq(x, z) || this.free(what) <= 0) return false; const seed = Math.floor(Math.random() * 0x7fffffff), mark = { seed, id: jet }; this.due.push(mark); const war = this.id;
    // (one after another: each has to know when those before it have the runway)
    this.order = this.order.then(() => this.o.fly(jet, route(what, x, z), strikeWays(what))).then(track => {
      this.due.splice(this.due.indexOf(mark), 1); if (this.id !== war || !this.on) return; const taken = this.strikes.filter(q => q.id === jet && q.out).map(q => q.flight), flight = Array.from({ length: what.flights }, (_, i) => i).find(i => !taken.includes(i)); if (flight === undefined) return;
      const wait = waitFor(track, what.jets, [...this.o.air?.slots ?? [], ...this.strikes.filter(q => q.ready).map(q => slotOf(q.track, q.age, q.jets))]), sent: Sent = { seed, jet, flight, x: Math.round(x), z: Math.round(z), wait }; this.take(sent, true, 0, track); this.tell?.({ k: "strike", ...sent });
    }, () => { this.due.splice(this.due.indexOf(mark), 1); this.o.say("That flight couldn't be planned. Try again"); }); return true;
  }
  /** `late`: how long ago it was sent, s */
  private take(sent: Sent, mine: boolean, late: number, track?: Track): Strike | null {
    const what = strikerOf(sent.jet); if (!what || this.strikes.some(q => q.key === sent.seed)) return null; const s = new Strike(what, sent, mine, this.o.air, late); this.strikes.push(s); this.stats.strikes++;
    const has = (t: Track): void => { s.list = bombs(what, t, sent.x, this.o.heightAt(sent.x, sent.z), sent.z, rng(sent.seed)); s.first = s.list[0]!.down; s.last = s.first; while (s.next < s.list.length && s.list[s.next]!.down < s.age - 2) s.next++; s.light = s.next > 0; s.track = t; };
    if (track) has(track); else void this.o.fly(sent.jet, route(what, sent.x, sent.z), strikeWays(what)).then(has, () => { this.strikes.splice(this.strikes.indexOf(s), 1); }); return s;
  }
  /** your last one still flying, for its cameras */
  get mine(): Strike | null { return [...this.strikes].reverse().find(s => s.mine && s.ready && (s.busy || s.since < 12)) ?? null; }

  /** Something's come down there: a rocket, a bomb. True: there's a war on, and it's part of it. */
  hit(x: number, z: number): boolean {
    if (!this.on) return this.ended === "won" && this.o.iraq(x, z) && this.t < this.won + 60; if (!this.o.iraq(x, z)) return false;
    if (!this.waves) this.next = Math.min(this.next, this.t + ANSWERS); const s = SITES.find(q => this.hurt[q.id]! > 0 && Math.hypot(q.x - x, q.z - z) < REACH); if (!s) return true;
    if (--this.hurt[s.id]! <= 0) { this.ground.burn(s.id, true); this.o.say(`${s.name} destroyed. ${firing(this.hurt).length ? s.gain : ""}`.trim()); if (!firing(this.hurt).length) { this.won = this.t; this.next = Infinity; } } return true;
  }
  /** what's hurt how much, 0 … 1 */
  harm(s: WarSite): number { return 1 - Math.max(0, this.hurt[s.id]!) / s.takes; }

  // ---- each bit of time ------------------------------------------------------------------------------------
  update(dt: number, camera: THREE.PerspectiveCamera, you: { x: number; y: number; z: number }): void {
    this.t += dt; const { windX, windZ } = this.o.wind(), eye = camera.position; this.blows.update(dt, camera); this.ground.update(dt, eye, you, windX, windZ);
    for (let i = this.strikes.length; i--;) { const s = this.strikes[i]!; s.age += dt; if (!s.ready) continue; this.o.air?.strike(s); this.fall(s, eye, you); if (!s.out) { for (const m of s.meshes) m.removeFromParent(); this.strikes.splice(i, 1); } }
    if (this.on && this.t > this.won + 4) { const c = this.on; this.end("won"); this.o.say(`${c.name} has nothing left to fire. The war is won`); }
    if (this.o.air && !this.on && !this.strikes.some(s => !s.ready || s.busy)) this.o.air.atWar = false;
    if (this.on && this.t >= this.next && dt > 0) this.wave();
  }
  private wave(): void {
    const from = firing(this.hurt), many = waveSize(this.hurt); if (!many) { this.next = Infinity; return; } this.waves++; this.next = this.t + waveEvery(this.hurt); this.stats.waves++; this.stats.missiles += many;
    this.o.answer.wave(from, many, (this.id + this.waves * 7919) >>> 0, APART); this.o.say(`Wave ${this.waves}: ${many} missiles fired at Al-Bariq. The Patriots are going up`);
  }
  private fall(s: Strike, eye: THREE.Vector3, you: { x: number; y: number; z: number }): void {
    if (s.next >= s.list.length) return; const near = Math.hypot(s.target.x - eye.x, s.target.z - eye.z) < 14000 || Math.hypot((s.lead?.x ?? 1e9) - eye.x, (s.lead?.z ?? 1e9) - eye.z) < 3000;
    if (!this.asked && near) { this.asked = true; void loadWeapons().then(m => { this.arms = m; }, () => { this.asked = false; }); }
    s.list.forEach((b, i) => {
      if (i < s.next || s.age < b.from) return; s.light = true;
      if (s.age >= b.down) { s.next = i + 1; s.last = s.age; s.meshes[i]?.removeFromParent(); delete s.meshes[i]; this.stats.bombs++; const y = this.o.heightAt(b.x, b.z), full = s.list.length <= 4 || i % Math.ceil(s.list.length / 4) === 0; this.blows.hit(b.x, y, b.z, full, eye, you); this.hit(b.x, b.z); return; }
      if (!near || !this.arms) return; let m = s.meshes[i]; if (!m) { const o = this.arms.get(s.what.weapon); if (!o) return; m = s.meshes[i] = o.clone(); m.userData.turn = o.quaternion.clone(); m.visible = true; this.group.add(m); }
      const u = (s.age - b.from) / (b.down - b.from); bombAt(b, u, P); m.position.set(P.x, P.y, P.z); bombAt(b, u + 0.01, P); V.set(P.x - m.position.x, P.y - m.position.y, P.z - m.position.z).normalize(); m.quaternion.setFromUnitVectors(Z, V).multiply(m.userData.turn as THREE.Quaternion);
    });
  }
  get heard(): WarBlows["heard"] { return this.blows.heard; }
  /** for the maps: where the strikes are */
  get flying(): { x: number; z: number; yaw: number; mine: boolean }[] { return this.strikes.flatMap(s => { const c = s.ready ? this.o.air?.striking(s) : null; return c ? [{ x: c.at.x, z: c.at.z, yaw: c.at.yaw, mine: s.mine }] : []; }); }

  // ---- playing online --------------------------------------------------------------------------------------
  /** the war as it stands, for whoever's just come */
  get now(): Record<string, unknown> | null { return this.on ? { k: "warnow", c: this.on.id, id: this.id, t: r1(this.t), n: this.waves, next: Number.isFinite(this.next) ? r1(this.next) : -1, hurt: SITES.map(s => this.hurt[s.id]), up: this.strikes.filter(s => s.busy || s.waiting).slice(-8).map(s => ({ ...s.sent, wait: r1(-s.age - ALERT) })) } : null; }
  private sent(w: Record<string, unknown>): Sent | null { const what = strikerOf(w.jet); return what && num(w.x) && num(w.z) && num(w.seed) && num(w.wait) && Math.abs(w.wait) < 2000 && num(w.flight) && w.flight >= 0 && w.flight < what.flights && this.o.iraq(w.x, w.z) ? { seed: w.seed, jet: what.id, flight: Math.floor(w.flight), x: w.x, z: w.z, wait: w.wait } : null; }
  /** Another player's word, at its time. False: it's not about the war. */
  heardOf(w: Record<string, unknown>, who: string): boolean {
    if (w.k === "war") { if (num(w.id)) this.declare(String(w.c), { id: w.id, who }); return true; }
    if (w.k === "peace") { if (w.id === this.id) this.peace(who); return true; }
    if (w.k === "strike") { const s = this.sent(w); if (s && this.on && this.take(s, false, 0)) this.o.say(`${who} has sent ${what(strikerOf(s.jet)!)} to Iraq`); return true; }
    if (w.k !== "warnow") return false; const c = COUNTRIES.find(q => q.id === w.c), h = w.hurt; if (!c || !num(w.id) || !num(w.t) || !num(w.n) || !num(w.next) || !Array.isArray(h) || this.over_.has(w.id)) return true;
    if (this.on && this.id !== w.id) { if (this.id < w.id) return true; this.over_.add(this.id); this.on = null; }
    if (!this.on) { this.begin(c, w.id); this.t = w.t; this.waves = w.n; this.next = w.next < 0 ? Infinity : Math.max(this.t + 1, w.next); this.o.say(`You've joined a war with ${c.name}`); }
    else if (this.waves === w.n && w.next >= 0) { const to = this.t + w.next - w.t; if (Math.abs(to - this.next) > 0.5) this.next = to; }
    SITES.forEach((s, i) => { const v = h[i]; if (num(v) && v < this.hurt[s.id]!) { this.hurt[s.id] = Math.max(0, v); if (v <= 0) this.ground.burn(s.id, true, 30); } }); if (!firing(this.hurt).length && this.won === Infinity) { this.won = this.t; this.next = Infinity; }
    if (Array.isArray(w.up)) for (const q of w.up.slice(0, 8)) { const s = q && typeof q === "object" ? this.sent(q as Record<string, unknown>) : null; if (s) this.take(s, false, 0); } return true;
  }
}
/** the strikes' flights worked out one after another, in a worker of their own that's let go when it's done */
export function flights(): WarWorld["fly"] {
  let worker: Worker | null = null; const waits: { yes(t: Track): void; no(e: unknown): void }[] = [];
  return (id, ways, w) => new Promise((yes, no) => {
    if (typeof Worker === "undefined") return void import("./sortie").then(m => yes(m.fly(id, ways, w)), no);
    if (!worker) { const q = worker = new Worker(new URL("./sortieWorker.ts", import.meta.url), { type: "module" }); q.onmessage = (e: MessageEvent<{ track: Track }>) => { waits.shift()?.yes(e.data.track); if (!waits.length) { q.terminate(); worker = null; } }; q.onerror = e => { for (const o of waits.splice(0)) o.no(e); q.terminate(); worker = null; }; }
    waits.push({ yes, no }); worker.postMessage({ id, ways, w });
  });
}
const r1 = (x: number): number => Math.round(x * 10) / 10;
export const what = (s: Striker): string => (s.jets > 1 ? `two ${s.name.split(" ")[0]}s` : `a ${s.name.split(" ")[0]}`);
export { siteOf, SITES, STRIKERS };
