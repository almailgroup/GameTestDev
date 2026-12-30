import * as THREE from "three";
import type { BodyParams } from "../../engine/character/params";
import { personFor, type DressName } from "../../engine/character/people/look";
import type { Player } from "../../engine/player/Player";
import type { Crowd } from "../../playground/crowd/Crowd";
import type { FootMap } from "../../playground/crowd/footmap";
import { Kit } from "../../world/kit/Kit";
import { isGergean, nightOf } from "../../world/life/season";
import { childOf, girlsFor, type ChildDress } from "../../engine/character/people/child";
import type { Extra } from "../services/live/extras";
import { T, type Text } from "../services/text";
import { gergeanDoor } from "./gergeanDoor";
import { doorway, KERB, MOST, offRoad, onward, opens, type Door, type Doorway, type P2 } from "./gergeanPlan";

/**
 * Gergean: the three evenings in the middle of Ramadan when the children, dressed up, a cloth bag in hand, go
 * from door to door, sing for it, and come away with nuts and sweets. A few doors of a street near you are lit
 * and laid for them, somebody of the house stands at each, and a family or two goes along from one to the next,
 * its mother or its father always with it; then home, and another comes out.
 *
 * They're nobody's to harm (Walker.cared): not hit, not pushed, not frightened, no car reaches them, and
 * they never set foot on a road. They come out of a door and go in at one, never out of the air.
 */
type Walker = Crowd["people"][number];
export interface GergeanWorld {
  scene: THREE.Scene; crowd: Crowd; player: Player; foot: FootMap;
  doors: () => Iterable<Door>;
  ready: (x: number, z: number) => boolean;
  height: (x: number, z: number) => number | null;
  /** on a road (or within `r` m of one) */
  road: (x: number, z: number, r: number) => boolean;
  /** a car stands within `r` m */
  parked: (x: number, z: number, r: number) => boolean;
  come: (at: { x: number; z: number }, face: number, women: boolean) => Extra | null;
  /** in view, with nothing before it, and near enough to be made out */
  seen: (x: number, z: number) => boolean;
  tell: (who: "you" | "them", t: Text) => void;
  prompt: (key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null) => void;
  /** sweets, for the player's pocket */
  sweets: () => void;
  solids: { addBoxes(b: { size: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; yaw: number }[], o?: { friction?: number }): unknown; remove(b: never): void } | null;
  lamps: { addGroup(key: string, flat: ArrayLike<number>, ground: () => number, kind: "deck", glow: boolean): void; removeGroup(key: string): void } | null;
  clock: { readonly timeOfDay: number; readonly day: number };
  mobile: boolean;
}
const NEAR = 110, GONE = 160;
const TAKE = T("Take some Gergean sweets", "خذ من القرقيعان");
/** the children's own song, as every house knows it */
const SONG = [T("Gergean, oh Gergean!", "قرقيعان وقرقيعان"), T("May it come round to you, year after year!", "عادت عليكم صيام، كل سنة وكل عام")];
const HERE = [T("Hold your bags open! Some for you, and for you.", "افتحوا چياسكم، هذا لك وهذا لك"), T("God bless you all, how smart you look!", "ما شاء الله، شهالكشخة"), T("Nuts and sweets, take plenty.", "مكسرات وحلاو، خذوا وايد"), T("And who else? Here, my dear.", "ومن بعد؟ سم يا حبيبي")];
const THANKS = [T("Thank you, a blessed month to you.", "مشكورين، مبارك عليكم الشهر"), T("Say thank you, children! May God keep you.", "قولوا مشكورين! الله يخليكم")];
const YOURS = [T("And you! Nobody goes by without some.", "وانت بعد! محد يمر بدون قرقيعان"), T("Here, for you and yours. A happy Gergean.", "سم، لك ولأهلك. قرقيعان مبارك"), T("Take some, please. Every year may you be well.", "تفضل، كل عام وانت بخير")];
const HOSTS: readonly (readonly [DressName, boolean])[] = [["daraa", true], ["dishdasha", false], ["daraa", true], ["dishdashaShemagh", false], ["daraa", true]];
const WITH: readonly (readonly [DressName, boolean])[] = [["abaya", true], ["daraa", true], ["dishdasha", false], ["abayaColour", true], ["dishdashaShemagh", false]];
const BOYS: readonly DressName[] = ["dishdashaCap", "dishdashaBare", "dishdashaCap", "dishdashaCap"], GIRLS = ["girlDaraa", "girlThobe", "girlDaraa"] as const;

/** somebody of ours: who they are, and how they were before (their own body, to be given back) */
interface One { seed: number; dress: ChildDress; woman: boolean; /** how tall a child is, cm (0: not one) */ child: number; e: Extra | null; was: BodyParams | null; /** through the door, and where it leaves them; then on their feet */ out: P2 | null; t: number }
interface Stop { d: Doorway; look: number; mesh: THREE.Mesh; body: unknown; posts: unknown; key: string; host: One; wait: number; /** the player's had some here, tonight */ had: boolean; said: number }
type Doing = "out" | "going" | "there" | "home" | "done";
interface Family { n: number; kids: One[]; with: One; at: number; to: number[]; doing: Doing; t: number; /** who's next to be handed something; who's next to be sent on */ next: number; send: number; hello: boolean }

export class Gergean {
  private stops: Stop[] = [];
  /** doors still to be dressed, one a look (each is a few thousandths of a second to make) */
  private due: Doorway[] = [];
  /** all of them, in the street's order; and how long nobody's been able to get at the next unseen */
  private row: Doorway[] = [];
  private late = 0;
  private families: Family[] = [];
  /** doors being gone into, one a look, before anything's put out: the ones that'll do so far, and those still to try from the last */
  private draft: { got: Doorway[]; tries: Door[]; /** going back from the first of them now, there being no more on from the last */ back: boolean } | null = null;
  /** how often there've only been two doors in a row about here */
  private short = 0;
  private readonly none = new Map<string, number>();
  private readonly given = new Set<string>();
  private look = 0;
  private step = 0;
  private count = 0;
  private between = 0;
  constructor(private readonly o: GergeanWorld) {}

  /** for the tests and the console */
  get doorways(): readonly Doorway[] { return this.stops.map(s => s.d); }
  get out(): readonly { doing: Doing; at: number; kids: Walker[]; parent: Walker | null }[] { return this.families.map(f => ({ doing: f.doing, at: f.at, kids: f.kids.filter(k => k.e?.here).map(k => k.e!.w), parent: f.with.e?.here ? f.with.e.w : null })); }
  /** Are there children within `r` m of (x, z)? (he doesn't swing at anything there, nor jump about) */
  near(x: number, z: number, r: number): boolean { return this.families.some(f => [...f.kids, f.with].some(k => k.e?.here && Math.hypot(k.e.x - x, k.e.z - z) < r)) || this.stops.some(s => s.host.e?.here && Math.hypot(s.host.e.x - x, s.host.e.z - z) < Math.min(r, 3)); }

  private readonly road = (x: number, z: number): boolean => this.o.road(x, z, KERB);
  /** the ways they take: round what's solid, and never by a road */
  private readonly ways = { path: (ax: number, az: number, bx: number, bz: number, o: { r?: number; reach?: number } = {}) => {
    const way = this.o.foot.path(ax, az, bx, bz, { ...o, most: 9000, cost: (x, z) => (this.road(x, z) ? Infinity : this.o.parked(x, z, 1.3) ? 6 : 1) });
    return way && offRoad([ax, az], way, this.road) ? way : null;
  } };

  update(dt: number, free: boolean): void {
    const { clock, player } = this.o, on = isGergean(clock.day, clock.timeOfDay);
    if (!on && !this.stops.length) { this.draft = null; this.due = []; return; }
    if ((this.step += dt) < 0.15) return;
    const step = this.step, p = player.character.root.position;
    this.step = 0;
    if (this.due.length) {
      // (as you come round the corner, or look away: never before your eyes)
      const i = this.due.findIndex(d => Math.hypot(d.x - p.x, d.z - p.z) > 7 && !this.o.seen(d.x, d.z));
      if (i >= 0) { const d = this.due.splice(i, 1)[0]!; this.stops.push(this.dress(d, this.row.indexOf(d))); this.stops.sort((a, b) => this.row.indexOf(a.d) - this.row.indexOf(b.d)); this.late = 0; return; }
      // (one of them always in view: they do without it; or you've gone by all of them)
      if ((this.late += step) > 12 && (this.stops.length > 1 || Math.min(...this.due.map(d => Math.hypot(d.x - p.x, d.z - p.z))) > NEAR + 20)) this.due = [];
      if (!this.stops.length || this.due.length) return;
    }
    if (!this.stops.length) { if ((this.look -= step) <= 0) { this.look = 0.3; this.find(p); } return; }
    // (you've gone, or it's late and all of them are home: put away, once nobody's looking)
    const off = Math.min(...this.stops.map(s => Math.hypot(s.d.x - p.x, s.d.z - p.z)));
    if (off > GONE || (!on && !this.families.length && !this.stops.some(s => s.host.e) && !this.stops.some(s => this.o.seen(s.d.x, s.d.z)))) { this.away(); return; }
    for (const s of this.stops) this.host(s, step, on);
    this.between -= step;
    if (on && this.families.length < (this.o.mobile || this.stops.length < 3 ? 1 : 2) && this.between <= 0) this.muster();
    for (const f of this.families) this.lead(f, step);
    this.families = this.families.filter(f => f.doing !== "done");
    this.offer(p, free);
  }

  // ---- a street of them ------------------------------------------------------------------------------------------------

  /** Three or four doors in a row, one looked into at a time: near you, and where nobody sees them dressed. */
  private find(p: { x: number; z: number }): void {
    const { o } = this, name = (d: Door) => `${Math.round(d.x)} ${Math.round(d.z)}`, bad = (d: Door) => (this.none.get(name(d)) ?? 0) > 1;
    const ground = { gap: (x: number, z: number) => o.foot.gap(x, z), height: o.height, taken: (x: number, z: number) => this.road(x, z) || o.parked(x, z, 1.6) };
    let next: Door | undefined;
    if (!this.draft) {
      let d = NEAR;
      for (const q of o.doors()) { const k = Math.hypot(q.x - p.x, q.z - p.z); if (k < d && k > 9 && opens(q) && !bad(q) && o.ready(q.x, q.z)) { d = k; next = q; } }
      if (!next) return;
      this.draft = { got: [], tries: [], back: false };
    } else next = this.draft.tries.shift();
    const draft = this.draft, { got } = draft, most = o.mobile ? 3 : 4, from = (e: Doorway) => onward(e, o.doors(), got).filter(q => !bad(q) && Math.hypot(q.x - p.x, q.z - p.z) > 9);
    if (next) {
      const last = draft.back ? got[0] : got[got.length - 1], d = o.ready(next.x, next.z) ? doorway(next, ground) : null;
      if (!d) this.none.set(name(next), (this.none.get(name(next)) ?? 0) + 1);
      else if (!last || this.ways.path(last.ring[1]![0], last.ring[1]![1], d.ring[1]![0], d.ring[1]![1], { r: 0.3, reach: 10 })) { if (draft.back) got.unshift(d); else got.push(d); draft.tries = got.length < most ? from(d) : []; }
      if (draft.tries.length) return;
      if (got.length && got.length < most && !draft.back) { draft.back = true; draft.tries = from(got[0]!); if (draft.tries.length) return; }
    }
    if (got.length < (this.short > 4 ? 2 : 3)) {
      if (got.length === 2) { this.short++; got.pop(); } for (const d of got) this.none.set(name(d), (this.none.get(name(d)) ?? 0) + 1); this.draft = null; return; }
    this.draft = null;
    this.due = [...got]; this.row = got; this.late = 0; this.short = 0;
    this.between = 1;
  }

  private dress(d: Doorway, n: number): Stop {
    const { scene, foot, solids, lamps, height, mobile } = this.o, seed = Math.abs(Math.round(d.x * 5 + d.z * 11)), look = seed % 200, yaw = d.heading + Math.PI, y = (p: P2) => (height(p[0], p[1]) ?? d.y) - d.y;
    const mesh = new THREE.Mesh(Kit.geometry(k => gergeanDoor(k, look, d.side, [y(d.feet[0]), y(d.feet[1]), y(d.table)])), Kit.material());
    mesh.position.set(d.x, d.y, d.z); mesh.rotation.y = yaw; mesh.name = "a door dressed for Gergean"; mesh.castShadow = !mobile; mesh.receiveShadow = true;
    mesh.geometry.computeBoundingSphere();
    scene.add(mesh);
    const c = Math.cos(yaw), s = Math.sin(yaw), ty = d.y + y(d.table);
    const posts = foot.posts([...d.feet.map(p => ({ x: p[0], z: p[1], y: d.y, r: 0.12, h: 2.7 })), ...[-0.42, -0.14, 0.14, 0.42].map(u => ({ x: d.table[0] + u * c, z: d.table[1] - u * s, y: ty, r: 0.28, h: 1 }))]);
    const body = solids?.addBoxes([{ size: { x: 1.18, y: 0.8, z: 0.64 }, pos: { x: d.table[0], y: ty + 0.4, z: d.table[1] }, yaw }, ...d.feet.map(p => ({ size: { x: 0.08, y: 2.7, z: 0.08 }, pos: { x: p[0], y: d.y + 1.35, z: p[1] }, yaw }))], { friction: 0.6 }) ?? null;
    const key = `gergean ${Math.round(d.x)} ${Math.round(d.z)}`;
    lamps?.addGroup(key, [d.x - Math.sin(d.heading) * 0.5, d.y + 2.6, d.z - Math.cos(d.heading) * 0.5], () => d.y + 0.75, "deck", false);
    const [dress, woman] = HOSTS[(look + n) % HOSTS.length]!;
    return { d, look, mesh, body, posts, key, host: { seed: 7001 + seed * 3, dress, woman, child: 0, e: null, was: null, out: null, t: 0 }, wait: n * 1.2, had: this.given.has(this.tonight(key)), said: 0 };
  }
  private tonight(key: string): string { return `${nightOf(this.o.clock.day, this.o.clock.timeOfDay)} ${key}`; }

  private away(): void {
    for (const f of this.families) for (const k of [...f.kids, f.with]) this.home(k);
    for (const s of this.stops) {
      this.home(s.host);
      this.o.scene.remove(s.mesh); s.mesh.geometry.dispose();
      if (s.body) this.o.solids?.remove(s.body as never);
      this.o.foot.remove(s.posts as never);
      this.o.lamps?.removeGroup(s.key);
    }
    this.stops = []; this.families = []; this.draft = null; this.due = []; this.look = 2;
    this.o.prompt("gergean", null);
  }

  // ---- its people -----------------------------------------------------------------------------------------------------

  /** Out of a house's door, as anybody comes out of one, and to `to` before it. False: nobody's to be had just now. */
  private comeOut(k: One, d: Doorway, to: P2): boolean {
    const s = Math.sin(d.heading), c = Math.cos(d.heading), at = { x: d.x + s * 0.55, z: d.z + c * 0.55 }, e = this.o.come(at, d.heading + Math.PI, k.woman);
    if (!e) return false;
    const w = e.w, { crowd } = this.o;
    k.e = e; k.out = to; k.t = 0;
    k.was = structuredClone(w.c.params);
    if (k.child) w.c.apply(childOf(k.seed, k.dress, k.child)); else w.c.wear(personFor(k.seed, { dress: k.dress as DressName, winter: false, sex: k.woman ? "female" : "male" }).look);
    crowd.place(w, at.x, at.z, d.heading + Math.PI, d.y, "same");
    w.cared = { x: d.x, z: d.z };
    w.fidget = 0; w.phone = null; w.cup = undefined;
    if (k.child) { w.carry = "bag"; w.cloth = true; w.bagHue = ((k.seed * 7) % 11) / 11; crowd.mannersOf(w); }
    crowd.through(w, d.x - s * 0.55, d.z - c * 0.55);
    return true;
  }
  /** Once they're out of the doorway: to where they stand. */
  private settle(k: One, dt: number, face: number): void {
    if (!k.e?.here || !k.out) return;
    k.t += dt;
    if (k.e.w.ghost && k.t < 5) return;
    const to = k.out; k.out = null;
    if (!k.e.walk({ x: to[0], z: to[1] }, this.ways, face)) k.e.stand(face);
  }
  /** In at the door again; gone once they're through it. True when they are. */
  private goIn(k: One, d: Doorway, dt: number): boolean {
    if (!k.e?.here) { this.home(k); return true; }
    const s = Math.sin(d.heading), c = Math.cos(d.heading), w = k.e.w, away = Math.hypot(k.e.x - d.x, k.e.z - d.z);
    k.t += dt;
    if (!k.out) { k.out = [d.x - s * 0.6, d.z - c * 0.6]; k.t = 0; w.eyes = w.gaze = undefined; if (!k.e.walk({ x: k.out[0], z: k.out[1] }, this.ways, d.heading)) k.t = 30; return false; }
    if (!w.ghost && (away < 0.95 || (k.t > 14 && !this.o.seen(k.e.x, k.e.z)))) { this.o.crowd.through(w, d.x + s * 0.6, d.z + c * 0.6); k.t = 0; return false; }
    if (w.ghost && ((k.e.x - d.x) * s + (k.e.z - d.z) * c > 0.4 || k.t > 5)) { this.home(k); return true; }
    if (!w.ghost && k.t > 45) { this.home(k); return true; }
    return false;
  }
  /** Theirs no more: their own body and clothes back, and off with them. */
  private home(k: One): void {
    const e = k.e;
    if (!e) return;
    const w = e.w;
    if (e.here) { w.eyes = w.gaze = undefined; w.match = undefined; }
    e.leave();
    // (taken back by the city already: what they'd on goes all the same)
    w.cared = undefined; w.cloth = undefined; w.carry = null;
    if (k.was) { w.c.apply(k.was); k.was = null; }
    k.e = null; k.out = null;
  }

  private host(s: Stop, dt: number, on: boolean): void {
    const k = s.host, out = s.d.heading + Math.PI;
    if (k.e && !k.e.here) { this.home(k); s.wait = 4; }
    if (!on && !this.families.length) { if (k.e) this.goIn(k, s.d, dt); return; }
    if (!k.e) { if (on && (s.wait -= dt) <= 0) s.wait = this.comeOut(k, s.d, s.d.host) ? 0 : 3; return; }
    this.settle(k, dt, out);
  }

  /** A family comes out of the first of the doors that nobody's at, to go to the rest. */
  private muster(): void {
    const n = this.count, S = this.stops, busy = (i: number) => this.families.some(f => f.at === i || f.to[0] === i), first = [0, S.length - 1].find(i => !busy(i) && S[i]!.host.e?.here && !S[i]!.host.out);
    if (first === undefined) return;
    this.count++;
    const rest = S.map((_, i) => i).filter(i => i !== first), seed = 40013 + n * 977 + S[0]!.look * 13, [dress, woman] = WITH[(n + S[0]!.look) % WITH.length]!;
    if (first) rest.reverse();
    const kids = Array.from({ length: this.o.mobile ? 3 : 3 + (seed % 2) }, (_, k): One => {
      // (girls and boys by turns)
      const girl = (seed + k) % 2 === 0, child = 108 + ((seed * 7 + k * 11) % 36), own = girlsFor(child, GIRLS);
      return { seed: seed + k * 211, dress: girl ? own[(seed + k * 3) % own.length]! : BOYS[(seed + k * 3) % BOYS.length]!, woman: girl, child, e: null, was: null, out: null, t: 0 };
    });
    this.families.push({ n, kids, with: { seed: seed + 5003, dress, woman, child: 0, e: null, was: null, out: null, t: 0 }, at: first, to: rest, doing: "out", t: 0, next: 0, send: 0, hello: false });
    this.between = 50 + (n % 3) * 20;
  }

  private lead(f: Family, dt: number): void {
    const all = [f.with, ...f.kids], S = this.stops;
    f.t += dt;
    for (const k of all) if (k.e && !k.e.here) this.home(k);
    if (f.doing === "out") {
      // the one with them first, then the children, one after another out of the door
      const d = S[f.at]!.d, k = all[f.send];
      for (const q of all) this.settle(q, dt, d.heading);
      if (k) { if (f.t > 1.6) { if (this.comeOut(k, d, k === f.with ? d.parent : d.ring[(f.send - 1) % MOST]!)) { f.send++; f.t = 0; } else if (f.t > 12) f.send++; } return; }
      if (!f.kids.some(q => q.e) || !f.with.e) { for (const q of all) this.home(q); f.doing = "done"; return; }
      if (f.t > 3) this.off(f);
      return;
    }
    // (a child's never out by himself: whoever's with them gone, taken back by the city, they're all of them home)
    if (!f.with.e || !f.kids.some(q => q.e)) { for (const q of all) this.home(q); f.doing = "done"; return; }
    if (f.doing === "going") {
      const d = S[f.at]!.d;
      // (sent on one at a time: a way to look for each, never two at once)
      if (f.send < all.length) {
        const k = all[f.send]!, to = k === f.with ? d.parent : d.ring[(f.send - 1) % MOST]!;
        f.send++;
        if (k.e) { k.e.w.eyes = k.e.w.gaze = undefined; k.e.w.match = k === f.with ? 1.02 : 1.05 + (k.seed % 5) * 0.05; if (!k.e.walk({ x: to[0], z: to[1] }, this.ways, d.heading)) k.t = -1; }
        return;
      }
      // (those who've run on ahead wait for the one that's with them)
      const lead = f.with.e;
      for (const k of f.kids) if (k.e) { const ahead = Math.hypot(k.e.x - lead.x, k.e.z - lead.z); k.e.w.match = ahead > 7 ? 0.55 : 1.05 + (k.seed % 5) * 0.05; }
      const there = all.filter(k => { if (!k.e) return true; const to = k === f.with ? d.parent : d.ring[f.kids.indexOf(k) % MOST]!; return Math.hypot(k.e.x - to[0], k.e.z - to[1]) < 0.9; }).length;
      if (there === all.length || f.t > 75) { f.doing = "there"; f.t = 0; f.next = -1; f.hello = false; for (const k of all) if (k.e) k.e.w.match = undefined; }
      return;
    }
    if (f.doing === "there") { this.handOut(f, S[f.at]!); return; }
    if (f.doing === "home") {
      // the children in first, and then the one with them
      const d = S[f.at]!.d, k = [...f.kids, f.with][f.next];
      if (!k) { f.doing = "done"; return; }
      if (!k.e || this.goIn(k, d, dt)) f.next++;
    }
  }

  /** On to the next door; after the last of them, in at it: that's theirs. */
  private off(f: Family): void {
    f.t = 0; f.send = 0; f.next = 0;
    const to = f.to.shift();
    if (to === undefined) { f.doing = "home"; for (const k of [...f.kids, f.with]) { k.out = null; k.t = 0; } return; }
    f.at = to; f.doing = "going";
  }

  /** At a door: they sing, and it's a handful for each in turn. */
  private handOut(f: Family, s: Stop): void {
    const { crowd, player } = this.o, h = s.host.e, me = player.character.root.position, near = Math.hypot(s.d.x - me.x, s.d.z - me.z) < 16, kids = f.kids.filter(k => k.e?.here), look = (w: Walker | undefined, at: Walker) => { if (w && w !== at) { w.gaze = undefined; w.eyes = at; } };
    if (!f.hello) {
      f.hello = true;
      for (const k of kids) { k.e!.stand(s.d.heading); if (h) look(k.e!.w, h.w); }
      if (h) look(h.w, kids[0]?.e?.w ?? h.w);
      if (near) this.o.tell("them", SONG[(f.n + f.at) % SONG.length]!);
      return;
    }
    // (nobody at the door just now: they wait a little, and go on)
    if (!h || s.host.out) { if (f.t > 14) this.off(f); return; }
    if (f.t < 2.6 + (f.next + 1) * 2.4) return;
    f.next++;
    const k = kids[f.next];
    if (k) {
      const face = Math.atan2(k.e!.x - h.x, k.e!.z - h.z);
      h.stand(face); look(h.w, k.e!.w);
      h.give(); crowd.mannersOf(k.e!.w).nod();
      if (near && f.next === 0) this.o.tell("them", HERE[(f.n + f.at * 3 + s.look) % HERE.length]!);
      return;
    }
    if (f.next === kids.length) {
      h.stand(s.d.heading + Math.PI);
      const w = f.with.e?.w; if (w) { look(w, h.w); crowd.mannersOf(w).start("heart", 1.5); }
      crowd.mannersOf(h.w).nod(1.1);
      if (near) this.o.tell("them", THANKS[(f.n + f.at) % THANKS.length]!);
      return;
    }
    this.off(f);
  }

  /** You, going by. */
  private offer(p: THREE.Vector3, free: boolean): void {
    const { prompt, tell, crowd, player } = this.o;
    let s: Stop | null = null, d = 2.7;
    if (free) for (const q of this.stops) { const e = q.host.e; if (q.had || !e?.here || q.host.out || e.busy) continue; const l = Math.hypot(e.x - p.x, e.z - p.z); if (l < d && !this.families.some(f => f.doing === "there" && this.stops[f.at] === q)) { d = l; s = q; } }
    if (!s) { prompt("gergean", null); return; }
    const it = s, h = it.host.e!;
    prompt("gergean", { text: TAKE, at: () => ({ x: h.x, z: h.z }), r: 3, act: () => {
      prompt("gergean", null);
      if (it.had || !h.here) return;
      it.had = true; this.given.add(this.tonight(it.key));
      h.stand(Math.atan2(p.x - h.x, p.z - h.z)); h.w.eyes = undefined; h.w.gaze = p.clone().setY(p.y + 1.5);
      h.give(); player.manners.start("give", 1.2); crowd.mannersOf(h.w).nod();
      tell("them", YOURS[it.look % YOURS.length]!);
      this.o.sweets();
    } });
  }
  dispose(): void { this.away(); }
}
