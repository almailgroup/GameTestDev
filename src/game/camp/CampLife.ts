import * as THREE from "three";
import { FloorSit, type FloorWay } from "../../engine/animation/FloorSit";
import { BOYISH } from "../../engine/character/people/build";
import { WAYS, type Way } from "../../engine/character/people/face";
import { personFor, type DressName } from "../../engine/character/people/look";
import type { BodyParams } from "../../engine/character/params";
import type { SeatAt } from "../../engine/character/seat";
import type { Player } from "../../engine/player/Player";
import type { Crowd } from "../../playground/crowd/Crowd";
import type { FootMap } from "../../playground/crowd/footmap";
import { seeded, tentAt, type CampPlan, type CampSeat } from "../../world/kit/lib/camp/plan";
import type { CampFire, CampFires } from "../../world/real/campFires";
import { sitePoint } from "../../world/real/sites";
import type { Extra } from "../services/live/extras";
import { T, type Text } from "../services/text";
import { fasting } from "../../world/life/season";

/**
 * Who's at the camps. The one you're near has its people: round the fire and on the cushions in its tents, talking over
 * their tea, a few by day and the most of an evening, a man at the coals who pours, and at a family's camp some children
 * running about. They're the crowd's own, lent (services/live/extras).
 *
 * You're a guest there: walked up to, somebody greets you with a hand on his heart. Sit down anywhere that's free, by the fire or in a
 * tent, and you're brought a little cup of coffee, as a guest is first, and tea or karak after it, in a finger glass:
 * nobody asks a fils for it. A log on the fire's yours to put there. You go when you like, and are wished well.
 */
type Prompt = (key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null) => void;
export type Pour = "gahwa" | "tea" | "karak";
export interface CampWorld {
  fires: CampFires; crowd: Crowd; player: Player; foot: FootMap; prompt: Prompt;
  come: (at: { x: number; z: number }, face: number, women: boolean) => Extra | null;
  tell: (who: "you" | "them", t: Text) => void;
  hour: () => number; mobile: boolean;
  /** could you see somebody appear at (x, z)? */
  seen: (x: number, z: number) => boolean;
  /** what he's been given to drink */
  hold: (what: Pour) => void;
  /** what he can carry in his arms (game/body/Things) */
  things?: () => { readonly busy: boolean; readonly carrying: string | null; give(kind: "wood"): boolean; use(): void } | null;
}

/** how full they are through the day, 0 … 1 */
const BUSY: readonly (readonly [number, number])[] = [[0, 0.8], [1.5, 0.35], [3, 0], [8, 0], [9.5, 0.3], [13, 0.35], [16, 0.6], [17.5, 0.95], [19, 1], [24, 0.85]];
export function busyAt(hour: number): number {
  const h = ((hour % 24) + 24) % 24, i = Math.max(1, BUSY.findIndex(q => q[0] >= h)), [a, x] = BUSY[i - 1]!, [b, y] = BUSY[i]!;
  return x + (y - x) * ((h - a) / (b - a));
}
const NEAR = 135, GONE = 175;

/** Somebody's part there. */
export interface Part { who: "man" | "woman" | "child"; seat: CampSeat | null; /** pours the tea */ host?: boolean; at: readonly [number, number]; yaw: number; dress: DressName; way: FloorWay; flip: boolean; seed: number; tall?: number }

/** Who's there, by the plan: the host first, then round the fire and in the tents in turn, a place left free between them here and there for you; `most` people when it's fullest. (The same ones, more or fewer of them, all through the day; the children till half past ten.) */
export function castOf(p: CampPlan, most: number, hour: number): Part[] {
  const r = seeded(p.seed * 977 + 13), out: Part[] = [], n = Math.round(most * busyAt(hour));
  if (n < 1) return out;
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)]!;
  const man = (): DressName => p.kind === "friends" && r() < 0.35 ? pick(["sweater", "teeJeans", "shirt"] as const) : pick(["dishdashaShemagh", "dishdashaShemagh", "dishdasha", "dishdashaCap", "dishdashaBare"] as const);
  out.push({ who: "man", seat: null, host: true, at: [p.tea.x, p.tea.z], yaw: p.tea.yaw, dress: pick(["dishdashaBare", "dishdashaCap", "dishdashaShemagh"] as const), way: "crossed", flip: false, seed: p.seed * 31 + 1 });
  const kids = p.who === "family" && hour > 8 && hour < 22.5 ? Math.min(most > 9 ? 3 : 2, Math.max(0, n - 2)) : 0;
  const by = p.seats.map((s, i) => ({ s, i, k: r() })), fire = by.filter(q => q.s.tent < 0).sort((a, b) => a.k - b.k), tents = by.filter(q => q.s.tent >= 0);
  // (in a tent they sit together, not one at each end)
  const order: CampSeat[] = [], first = tents.filter(q => q.s.tent === 0), other = tents.filter(q => q.s.tent > 0), from = first.length ? Math.floor(r() * first.length * 0.4) : 0;
  const inside = [...first.slice(from), ...first.slice(0, from)].filter((_, i) => i % 3 !== 2), second = other.filter((_, i) => i % 3 !== 1);
  for (let i = 0; order.length < p.seats.length && i < 40; i++) { const l = i % 4 === 3 ? second : i % 2 ? inside : fire; const q = l.shift(); if (q && (l !== fire || fire.length >= 2)) order.push(q.s); }
  const men = n - 1 - kids;
  for (let i = 0; i < men && i < order.length; i++) {
    const s = order[i]!, woman = p.who === "family" && (s.tent > 0 ? r() < 0.85 : s.tent === 0 ? r() < 0.3 : r() < 0.35);
    out.push({ who: woman ? "woman" : "man", seat: s, at: [s.x, s.z], yaw: s.yaw, dress: woman ? pick(["abaya", "abaya", "abaya", "dress"] as const) : man(), way: woman ? (r() < 0.7 ? "side" : "crossed") : r() < 0.6 ? "crossed" : "knee", flip: r() < 0.5, seed: p.seed * 131 + i * 17 + 5 });
  }
  for (let i = 0; i < kids; i++) { const a = i * 2.1 + r(); out.push({ who: "child", seat: null, at: [p.play[0] + Math.sin(a) * 2.2, p.play[1] + Math.cos(a) * 2.2], yaw: r() * 6.28, dress: pick(["dishdashaBare", "teeJeans", "sweater"] as const), way: "crossed", flip: false, seed: p.seed * 211 + i * 29 + 3, tall: 124 + Math.floor(r() * 22) }); }
  return out;
}

const BOY: Partial<Record<Way, number>> = { old: 0, nose: -0.6, noseWide: -0.2, noseUp: 0.45, noseTip: 0, jaw: -1, round: 0.6, long: -0.5, cheeks: -0.3, eyes: 0.85, chin: -0.6, mouthWide: -0.45, forehead: 0.35, bags: -0.6, brow: -0.6, browLow: -0.4, full: 0.45, size: 0.2, smile: 0.25, press: 0, frown: 0, squint: 0 };

/** a boy of about eight to eleven: small, slight, big in the head for his height, no beard, no glasses */
export function childOf(seed: number, dress: DressName, tall: number): BodyParams {
  let p = personFor(seed, { dress, winter: true, sex: "male", years: 18 });
  for (let k = 1; k < 24 && !(p.look.wear!.group === "gulf" || p.look.wear!.group === "arab"); k++) p = personFor(seed + k * 101, { dress, winter: true, sex: "male", years: 18 });
  p.height = tall; p.weight = -0.3; p.muscle = 0; p.belly = 0; p.frame = -0.6; p.aged = 0; p.shoulders = -0.9; p.legs = /dishdasha/.test(dress) ? -0.1 : -0.9; p.arms = -0.7; p.head = 3.4;
  const w = p.look.wear!, f = w.figure, paint = w.paint;
  // (a beard is a piece of its own, close by, and so are a man's eyebrows)
  f.parts = f.parts.filter(n => !/glasses|shades|beard|tache|^ring|^watch/.test(n)).map(n => n.replace(/^(tshirt_m)_fit$/, "$1"));
  f.beard = 0; f.tache = 0; f.face = BOYISH; f.brow = undefined;
  // (a soft, round face: little nose, jaw and chin, big eyes, nothing hollow under them)
  f.ways = f.ways.map((v, i) => { const w = WAYS[i]!; return w in BOY ? BOY[w]! + v * 0.25 : v * 0.5; });
  paint.beard = 0; paint.tache = 0; paint.brows = 0.5; paint.smooth = 7;
  paint.moles = 0; paint.marks = 0; paint.flush = Math.max(0.5, paint.flush ?? 0);
  return p;
}

const HELLO = [T("Hala, welcome! Come in.", "يا هلا ومرحبا، تفضل"), T("Welcome, brother. Come and sit with us.", "حياك الله، اقعد ويانا"), T("Peace be upon you too. The fire's warm, come.", "وعليكم السلام، تعال النار دافية"), T("You've brought light to the camp!", "نوّرت المخيم"), T("Come in, come in, it's cold out there.", "تفضل تفضل، الجو بارد برع")];
const OFFER: Record<Pour, Text[]> = {
  gahwa: [T("Coffee first. Please.", "سم، القهوة أول")], tea: [T("Tea, on the coals.", "سم، چاي على الفحم"), T("Another one? Here.", "زود؟ سم")], karak: [T("Karak. Mind, it's hot.", "سم كرك، انتبه حار"), T("One more karak?", "كرك ثاني؟ سم")],
};
const HEALTH = [T("Good health to you.", "بالعافية"), T("Your health.", "صحتين وعافية"), T("Enjoy it.", "عليك بالعافية")];
const WARM = [T("God give you strength!", "عساك على القوة"), T("That's it, that's a fire!", "إي هذي النار ولا بلاش"), T("Well done. Come, sit by it.", "كفو، تعال اقعد يمها")];
const BYE = [T("Go safely. The camp's yours.", "بحفظ الله، المخيم مخيمك"), T("Come again, any night.", "لا تقطعنا، حياك أي ليلة")];
const TAKE: Record<Pour, Text> = { gahwa: T("Take the coffee", "خذ القهوة"), tea: T("Take the tea", "خذ الچاي"), karak: T("Take the karak", "خذ الكرك") };
const SIT_FIRE = T("Sit by the fire", "اقعد يم النار"), SIT = T("Sit down", "اقعد"), LOG = T("Put wood on the fire", "حط حطب على النار"), TAKE_WOOD = T("Take some firewood", "خذ حطب");

interface Someone { part: Part; e: Extra | null; wait: number; was: BodyParams | null; run: number; x: number; z: number }
type Serving = { step: "pour" | "come" | "offer" | "back"; t: number; what: Pour } | null;
/** in a tent the mattress is as deep as folded legs are: they lie on it */
const legsOf = (s: Pick<CampSeat, "high" | "tent">): number => s.tent < 0 ? 0 : s.high - 0.05;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class CampLife {
  private at: CampFire | null = null;
  private people: Someone[] = [];
  private look = 0;
  private slow = 0;
  private greeted = false;
  private round = 0;
  private thirsty = 0;
  private serving: Serving = null;
  private served = 0;
  private bye = 0;
  /** how long since he came here, and since who's here was last thought about */
  private here = 0;
  private cast = 0;
  private log = -1;
  /** (just taken: the same press doesn't stand him up) */
  private took = 0;
  /** sat down: how long since, and which way round he's best seen */
  private sat = 0;
  private view = 0;
  constructor(private readonly o: CampWorld) {}

  /** a glass is being held out to you: the action button's for that */
  get offering(): boolean { return this.took > 0 || this.serving?.step === "offer" && this.near; }
  /** he's in one of their tents; and near enough to one for the view to mind its walls */
  inTent = false; byTent = false;
  private get near(): boolean { const h = this.maker?.e, p = this.o.player.character.root.position; return !!h && Math.hypot(h.x - p.x, h.z - p.z) < 2.3; }
  private get maker(): Someone | undefined { return this.people[0]?.part.host ? this.people[0] : undefined; }
  /** for the tests and the console: who's about */
  get who(): readonly { part: Part; e: Extra | null }[] { return this.people; }
  get camp(): CampFire | null { return this.at; }

  /** what's free to sit on within `r` m of (x, z), nearest first */
  seat(x: number, z: number, r: number): (SeatAt & { text: Text }) | null {
    const f = this.at;
    if (!f || Number.isNaN(f.y)) return null;
    let best: CampSeat | null = null, d = r, bx = 0, bz = 0;
    for (const s of f.plan.seats) {
      const [sx, sz] = sitePoint(f.site, s.x, s.z), q = Math.hypot(sx - x, sz - z);
      if (q >= d || this.people.some(p => p.part.seat === s && p.e) || this.o.crowd.people.some(w => !w.away && Math.hypot(w.c.root.position.x - sx, w.c.root.position.z - sz) < 0.42)) continue;
      d = q; best = s; bx = sx; bz = sz;
    }
    return best && { x: bx, y: f.y, z: bz, yaw: f.site.yaw + best.yaw, ...(best.on === "cushion" ? { low: best.high, legs: legsOf(best) } : {}), text: best.tent < 0 ? SIT_FIRE : SIT };
  }

  update(dt: number, free: boolean): void {
    const { player, fires } = this.o, p = player.character.root.position;
    if ((this.look -= dt) <= 0) {
      this.look = 0.5;
      const f = fires.at(p.x, p.z, this.at ? GONE : NEAR);
      if (f !== this.at && (!f || !this.at || Math.hypot(this.at.x - p.x, this.at.z - p.z) > Math.hypot(f.x - p.x, f.z - p.z) + 25)) this.go(f);
    }
    const f = this.at;
    this.took -= dt;
    this.inTent = this.byTent = false;
    if (!f) { this.company = 0; return; }
    const [u, v] = this.plan(f, p.x, p.z);
    this.inTent = tentAt(f.plan, u, v) >= 0;
    this.byTent = this.inTent || f.plan.tents.some(t => { const c = Math.cos(t.yaw), s = Math.sin(t.yaw), a = u - t.x, b = v - t.z; return Math.abs(a * c - b * s) < t.w / 2 + 4 && Math.abs(a * s + b * c) < t.d / 2 + 4; });
    this.sat = player.perch ? this.sat + dt : 0;
    if (this.log >= 0 && (this.log += dt) > 0.75) { this.log = -1; fires.feed(f); this.cheer(); }
    if ((this.slow += dt) < 0.15) return;
    const step = this.slow;
    this.here += step;
    if ((this.cast += step) > 12) { this.cast = 0; this.recast(f); }
    this.slow = 0;
    this.fill(step, p);
    let talk = 0;
    for (const s of this.people) if (s.e?.here && s.part.who !== "child") talk += Math.max(0, 1 - Math.hypot(s.e.x - p.x, s.e.z - p.z) / 24);
    this.company = Math.min(1, Math.max(0, talk - 0.8) / 4);
    this.talk(step);
    this.host(step, free, p);
    this.greet(p);
    this.wood(f, p, free, u, v);
  }
  /**
   * Wood for the fire: a stick or two from where he stands by it (unless a chair he'd rather sit on is nearer than the
   * flames), or an armful from the pile, carried over.
   */
  private wood(f: CampFire, p: THREE.Vector3, free: boolean, u: number, v: number): void {
    const { fires, player, prompt, things } = this.o, d = Math.hypot(f.x - p.x, f.z - p.z), r = f.plan.fire.r, arms = things?.() ?? null, laden = arms?.carrying === "wood";
    const by = free && !player.perch && this.log < 0 && d < r + 1.9, chair = by && !laden ? this.seat(p.x, p.z, 0.72) : null;
    prompt("camp-fire", by && (laden || !arms?.busy && fires.fedFor(f) > 45 && !chair) ? { text: LOG, at: () => p, r: r + 1.9, act: () => {
      prompt("camp-fire", null);
      if (laden) arms!.use();
      player.manners.start("give", 1.2); this.log = 0;
    } } : null);
    const pile = f.plan.things.find(t => t.what === "wood"), far = pile ? Math.hypot(pile.x - u, pile.z - v) : Infinity;
    prompt("camp-wood", pile && free && !player.perch && arms && !arms.busy && far < 1.9 ? { text: TAKE_WOOD, at: () => p, r: 2, act: () => { if (arms.give("wood")) prompt("camp-wood", null); } } : null);
  }
  /** how much talk there is to hear from where he is, 0 … 1: those who aren't children, near by and awake to it */
  company = 0;

  private plan(f: CampFire, x: number, z: number): [number, number] {
    const c = Math.cos(f.site.yaw), n = Math.sin(f.site.yaw), dx = x - f.site.x, dz = z - f.site.z;
    return [dx * c - dz * n, dx * n + dz * c];
  }

  /**
   * He's just sat down: the way the view comes round to (as somebody's heading that it's behind), for a moment, or null.
   * By the fire it's over his shoulder, the flames beyond him; in a tent, his back to its wall, it's from one side, along the row of them.
   */
  turn(): number | null {
    const f = this.at, seat = this.o.player.perch?.seat;
    if (!f || !seat || this.sat > 1.8) return null;
    if (this.sat < 0.05 || !this.view) {
      const [u, v] = this.plan(f, seat.x, seat.z), k = tentAt(f.plan, u, v);
      if (k < 0) this.view = seat.yaw + 0.42;
      else {
        // (from the side away from the middle, if there's room to stand back there)
        const t = f.plan.tents[k]!, own = seat.yaw - f.site.yaw, room = (a: number): number => { let d = 0; while (d < 3 && tentAt(f.plan, u + Math.sin(a) * (d + 0.3), v + Math.cos(a) * (d + 0.3)) === k) d += 0.3; return d; };
        const mid = Math.atan2(t.x - u, t.z - v), side = Math.sin(mid - own) > 0 ? -1.2 : 1.2, a = room(own + side) >= 1.8 ? side : -side;
        this.view = seat.yaw + a - Math.PI;
      }
    }
    return this.view;
  }

  /** Off to another camp, or away from all of them. */
  private go(f: CampFire | null): void {
    for (const s of this.people) this.home(s);
    this.people = []; this.at = f; this.serving = null; this.greeted = false; this.thirsty = 0; this.served = 0; this.bye = 0; this.here = 0; this.cast = 0;
    this.o.prompt("camp-fire", null); this.o.prompt("camp-tea", null); this.o.prompt("camp-wood", null);
    if (f) this.people = this.casting(f).map(part => this.someone(f, part));
  }
  private casting(f: CampFire): Part[] { return castOf(f.plan, this.o.mobile ? 8 : 14, this.o.hour()); }
  private someone(f: CampFire, part: Part): Someone { const [x, z] = sitePoint(f.site, part.at[0], part.at[1]); return { part, e: null, wait: 0, was: null, run: 1 + Math.random() * 4, x, z }; }
  /** The evening goes on: some come, some go home (while you aren't looking). */
  private recast(f: CampFire): void {
    const want = this.casting(f), had = new Set(this.people.map(s => s.part.seed)), keep = new Set(want.map(q => q.seed));
    this.people = this.people.filter(s => { if (keep.has(s.part.seed) || s.e?.here && this.o.seen(s.e.x, s.e.z) || s.part.host && this.serving) return true; this.home(s); return false; });
    for (const q of want) if (!had.has(q.seed)) { const s = this.someone(f, q); if (q.host) this.people.unshift(s); else this.people.push(s); }
  }
  private home(s: Someone): void {
    if (!s.e) return;
    const w = s.e.w, ours = s.e.here;
    if (ours) { w.cup = undefined; w.match = undefined; w.eyes = undefined; w.gaze = undefined; }
    s.e.leave();
    if (s.was) { w.c.apply(s.was); s.was = null; }
    s.e = null;
  }

  /** One of them a time, whoever's missing. */
  private fill(dt: number, you: THREE.Vector3): void {
    const f = this.at!;
    if (Number.isNaN(f.y)) return;
    for (const s of this.people) {
      if (s.e && !s.e.here) { if (s.was) { s.e.w.c.apply(s.was); s.was = null; } s.e = null; s.wait = 3; }
      if (s.e || (s.wait -= dt) > 0) continue;
      // (nobody comes out of the air before your eyes: they're there as you come, or once you look away)
      const d = Math.hypot(s.x - you.x, s.z - you.z);
      if (d < 1.2 || this.here > 6 && d < 70 && this.o.seen(s.x, s.z)) { s.wait = 1.5; continue; }
      const { part } = s, yaw = f.site.yaw + part.yaw, e = this.o.come({ x: s.x, z: s.z }, yaw, part.who === "woman");
      if (!e) { s.wait = 2; return; }
      s.e = e;
      const w = e.w, { crowd } = this.o;
      if (part.who === "child") { s.was = structuredClone(w.c.params); w.c.apply(childOf(part.seed, part.dress, part.tall!)); crowd.place(w, s.x, s.z, yaw, f.y, "same"); e.stand(yaw); }
      else w.c.wear(personFor(part.seed, { dress: part.dress, winter: true }).look);
      w.fidget = 0;
      if (part.host) this.settle(s); else if (part.seat) this.seatAt(s, part.seat, yaw);
      if (part.seat && part.who !== "child" && part.seed % 3 !== 0 && !fasting(this.o.hour())) w.cup = "tea";
      return;
    }
  }
  /** Sat on their seat. */
  private seatAt(s: Someone, seat: Pick<CampSeat, "on" | "high" | "tent">, yaw: number): void {
    const w = s.e!.w, f = this.at!, fwd = 0.16 * w.c.scale, x = s.x + Math.sin(yaw) * fwd, z = s.z + Math.cos(yaw) * fwd;
    this.o.crowd.place(w, x, z, yaw, f.y, "same");
    s.e!.sit(yaw);
    if (seat.on === "cushion") { const sit = new FloorSit(w.c, s.part.way, s.part.flip); sit.weight = 1; w.low = { sit, seat: f.y + seat.high, floor: f.y + legsOf(seat) + 0.02 }; }
  }
  /** The host, cross-legged by his coals. */
  private settle(s: Someone): void { this.seatAt(s, { on: "cushion", high: 0.06, tent: -1 }, this.at!.site.yaw + s.part.yaw); }

  /** Somebody has something to say, the rest of them look at him; the children run about. */
  private talk(dt: number): void {
    const { crowd } = this.o, f = this.at!, sat = this.people.filter(s => s.e?.here && s.part.who !== "child" && !s.e.busy);
    if ((this.round -= dt) <= 0 && sat.length > 1) {
      this.round = 3 + Math.random() * 5;
      const s = sat[Math.floor(Math.random() * sat.length)]!, m = crowd.mannersOf(s.e!.w), inn = s.part.seat?.tent ?? 0;
      if (!m.busy && !(s.part.host && this.serving)) { m.leftFree = !s.e!.w.cup; if (Math.random() < 0.6 && !s.e!.w.cup) m.start("talk", this.round * 0.7); else m.speak(this.round * 0.7); }
      for (const q of sat) {
        if (q.part.host && this.serving) continue;
        const w = q.e!.w, by = (q.part.seat?.tent ?? 0) === inn;
        // (his listeners at him, now and then into the fire; those elsewhere at somebody by them)
        w.eyes = undefined; w.gaze = undefined;
        if (q === s) { const to = sat.filter(o => o !== s && (o.part.seat?.tent ?? 0) === inn); if (to.length) w.eyes = to[Math.floor(Math.random() * to.length)]!.e!.w; }
        else if (by && Math.random() < 0.75) w.eyes = s.e!.w;
        else if ((q.part.seat?.tent ?? 0) < 0) w.gaze = new THREE.Vector3(f.x, f.y + 0.5, f.z);
        if (by && q !== s && Math.random() < 0.3) crowd.mannersOf(w).nod(); else if (by && q !== s && Math.random() < 0.1) crowd.mannersOf(w).laugh();
      }
    }
    for (const s of this.people) {
      if (s.part.who !== "child" || !s.e?.here || s.e.busy || (s.run -= dt) > 0) continue;
      const w = s.e.w, [cx, cz] = sitePoint(f.site, f.plan.play[0], f.plan.play[1]);
      if (Math.random() < 0.22) { s.run = 1.4 + Math.random() * 2; w.match = undefined; s.e.stand(Math.atan2(cx - s.e.x, cz - s.e.z)); if (Math.random() < 0.6) crowd.mannersOf(w).laugh(); continue; }
      for (let k = 0; k < 6; k++) {
        const a = Math.random() * 6.283, d = 1.2 + Math.random() * 3.2, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d, far = Math.hypot(x - s.e.x, z - s.e.z);
        if (far < 2 || this.o.foot.gap(x, z) < 0.45 || !s.e.walk({ x, z }, this.o.foot)) continue;
        w.match = 2.2 + Math.random() * 0.9; s.run = far / 2.1 + 0.4; break;
      }
    }
  }

  /** You've come: somebody says so. And when you go, after a glass. */
  private greet(p: THREE.Vector3): void {
    const f = this.at!, [cx, cz] = sitePoint(f.site, 0, 0), out = Math.hypot(p.x - cx, p.z - cz);
    if (this.bye > 0 && out > f.plan.w / 2 + 3) { this.bye = 0; this.o.tell("them", BYE[f.plan.seed % BYE.length]!); }
    if (this.greeted) return;
    let best: Someone | null = null, d = 7.5;
    for (const s of this.people) { if (!s.e?.here || s.part.who !== "man" || s.e.busy) continue; const q = Math.hypot(s.e.x - p.x, s.e.z - p.z) + (s.part.host ? -1 : 0); if (q < d) { d = q; best = s; } }
    if (!best) return;
    this.greeted = true;
    const w = best.e!.w, m = this.o.crowd.mannersOf(w);
    this.round = 4;
    for (const s of this.people) if (s.e?.here && s.part.who !== "child" && Math.hypot(s.e.x - p.x, s.e.z - p.z) < 9) { s.e.w.eyes = undefined; s.e.w.gaze = p.clone().setY(p.y + 1.5); }
    m.start(d < 4.5 || w.cup ? "heart" : "wave", 1.7); m.nod(1.2);
    this.o.tell("them", HELLO[(f.plan.seed + this.served) % HELLO.length]!);
  }

  private cheer(): void {
    const f = this.at;
    const s = this.people.find(q => q.e?.here && q.part.who === "man" && q.part.seat?.tent === -1) ?? this.people.find(q => q.e?.here && q.part.who === "man");
    if (!f || !s?.e || Math.hypot(s.e.x - f.x, s.e.z - f.z) > 9) return;
    this.o.crowd.mannersOf(s.e.w).start("thumb", 1.4); this.o.tell("them", WARM[Math.floor(Math.random() * WARM.length)]!);
  }

  /** The host: a glass poured, brought to you where you sit, and back to his coals. */
  private host(dt: number, free: boolean, p: THREE.Vector3): void {
    const { player, crowd, foot, prompt } = this.o, s = this.maker, f = this.at!, e = s?.e;
    const guest = free && (!!player.perch?.sat || this.inTent && player.move.vx ** 2 + player.move.vz ** 2 < 0.04 || Math.hypot(p.x - f.x, p.z - f.z) < 4.5 && player.move.vx ** 2 + player.move.vz ** 2 < 0.04);
    // (nobody pours anything by day in Ramadan)
    this.thirsty = fasting(this.o.hour()) ? 0 : guest && player.cupLeft === 0 ? this.thirsty + dt : guest ? 0 : Math.max(0, this.thirsty - dt);
    if (!s || !e?.here || e.busy) { if (this.serving) { this.serving = null; prompt("camp-tea", null); } return; }
    const w = e.w, home = sitePoint(f.site, f.plan.tea.x, f.plan.tea.z), S = this.serving;
    if (!S) {
      // (soon after he's sat down; the next once he's had time to finish the last)
      if (this.thirsty > (player.perch ? 2.2 : 5) + (this.served ? 9 : 0) && this.served < 5) {
        this.serving = { step: "pour", t: 0, what: this.served === 0 ? "gahwa" : (f.plan.seed + this.served) % 2 ? "tea" : "karak" };
        w.eyes = undefined; w.gaze = new THREE.Vector3(home[0] - Math.cos(f.site.yaw + f.plan.tea.yaw) * 0.2, f.y + 0.3, home[1]);
        crowd.mannersOf(w).start("give", 1.6);
      }
      return;
    }
    S.t += dt;
    if (S.step === "pour") {
      if (S.t < 1.7) return;
      // where he stands to hand it over: before you, or to one side of you
      const yaw = player.character.root.rotation.y, on = !!player.perch;
      for (const [a, d] of [[0.75, 1], [-0.75, 1], [0, 1.05], [1.2, 1], [-1.2, 1], [Math.PI, 1.1], [2, 1.1], [-2, 1.1]] as const) {
        const q = yaw + a, x = p.x + Math.sin(q) * (d + (on ? 0.2 : 0)), z = p.z + Math.cos(q) * (d + (on ? 0.2 : 0));
        if (foot.gap(x, z) < 0.2 || !e.walk({ x, z }, foot, Math.atan2(p.x - x, p.z - z))) continue;
        w.cup = "tea"; w.gaze = undefined; S.step = "come"; S.t = 0;
        return;
      }
      // (no way to you: the glass stays with him, and he asks again in a while)
      this.serving = null; this.thirsty = -12; w.gaze = undefined;
      return;
    }
    if (S.step === "come") {
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (!guest && d > 6 || S.t > 22) { this.back(S); return; }
      if (w.mode === "stand" && d < 2.2 && S.t > 0.4) {
        S.step = "offer"; S.t = 0; e.stand(Math.atan2(p.x - e.x, p.z - e.z)); w.gaze = p.clone().setY(p.y + (player.perch ? 1.05 : 1.55));
        const say = OFFER[S.what]; this.o.tell("them", say[Math.min(say.length - 1, Math.floor(this.served / 2))]!); crowd.mannersOf(w).start("give", 12);
      } else if (w.mode === "stand" && d >= 2.2 && S.t > 1) { S.step = "pour"; S.t = 1.7; }
      return;
    }
    if (S.step === "offer") {
      if (S.t > 14 || !this.near) { prompt("camp-tea", null); this.back(S); this.thirsty = -20; return; }
      if (S.t < 0.5) return;
      const what = S.what;
      prompt("camp-tea", { text: TAKE[what], at: () => ({ x: p.x, z: p.z }), r: 3, act: () => {
        prompt("camp-tea", null);
        this.took = 0.4;
        if (!player.takeCup(what === "gahwa" ? 2 : 4)) return;
        player.manners.start("give", 0.9);
        this.o.hold(what); w.cup = undefined; this.served++; this.bye = 1; this.thirsty = 0;
        const m = crowd.mannersOf(w); m.drop(); m.nod();
        this.o.tell("them", HEALTH[(f.plan.seed + this.served) % HEALTH.length]!);
        this.back(S);
      } });
      return;
    }
    // back by his coals, and down again
    if (w.mode === "stand" && S.t > 0.5) {
      if (Math.hypot(e.x - home[0], e.z - home[1]) < 1.6 || S.t > 25) { w.cup = undefined; w.gaze = undefined; s.x = home[0]; s.z = home[1]; this.sitDown(s); this.serving = null; }
      else if (S.t > 3 && !e.walk({ x: home[0], z: home[1] }, foot)) S.t = 26;
    }
  }
  private back(S: NonNullable<Serving>): void {
    const e = this.maker?.e, f = this.at!, [x, z] = sitePoint(f.site, f.plan.tea.x, f.plan.tea.z);
    S.step = "back"; S.t = 0;
    if (e) { e.w.gaze = undefined; this.o.crowd.mannersOf(e.w).drop(); e.walk({ x, z }, this.o.foot, f.site.yaw + f.plan.tea.yaw); }
  }
  /** down on his cushion again, from standing by it */
  private sitDown(s: Someone): void {
    const w = s.e!.w, f = this.at!, yaw = f.site.yaw + s.part.yaw, fwd = 0.16 * w.c.scale;
    if (Math.abs(wrap(w.heading - yaw)) > 0 && this.o.crowd.sit(w, 1e8, yaw, SEATED, "M_interaction_bench_into_F_Lfoot", 2.6, undefined, 1.9, [s.x + Math.sin(yaw) * fwd, s.z + Math.cos(yaw) * fwd])) w.low = { sit: new FloorSit(w.c, "crossed"), seat: f.y + 0.06, floor: f.y + 0.02 };
    else s.e!.stand(yaw);
  }
}
const SEATED = "M_interaction_bench_idle_loop";
