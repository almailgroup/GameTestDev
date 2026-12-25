import { num, obj, str } from "./save";
import { luckOf, pickOf, Service, type Shared } from "./service";
import { STUFF, type Stuff, type StuffId } from "./stuff";
import { distanceText, join, kd, T, type Text } from "./text";
import type { Spot } from "./world";

/**
 * Small jobs that pay: something to pick up in one place and see to in another. Two stops each, the
 * next always on the map; no clock, no rings, no races; a job waits as long as it takes, and can be
 * dropped with no hard feelings.
 */
export type JobKind = "parcel" | "order" | "drive" | "generator" | "cat" | "tow";
export interface JobRow { id: string; kind: JobKind; name: Text; line: Text; from: Text; to: Text; metres: number; fils: number; pay: Text }
interface Active { id: string; kind: JobKind; ax: number; az: number; aen: string; aar: string; bx: number; bz: number; ben: string; bar: string; fils: number; step: 0 | 1; who: number }

interface Sort { name: Text; lines: readonly Text[]; base: number; km: number; /** what's done at each stop */ first: Text; second: Text; /** seen at the first stop, and at the second when it's done */ shows: string; leaves?: string; car: boolean; done: Text }
const SORTS: Record<JobKind, Sort> = {
  parcel: { name: T("Deliver a parcel", "توصيل طرد"), base: 3_000, km: 350, first: T("Take the parcel", "اخذ الطرد"), second: T("Hand it over", "سلّم الطرد"), shows: "parcel", car: false, done: T("Signed for. Thank you!", "وقّعوا عليه. مشكور!"), lines: [T("It says fragile, twice", "مكتوب قابل للكسر، مرتين"), T("Smells of oud. Sealed", "ريحته عود. مغلّف"), T("A birthday present, so don't shake it", "هدية عيد ميلاد، لا تهزها")] },
  order: { name: T("Deliver an order", "توصيل طلب"), base: 2_500, km: 350, first: T("Take the order", "اخذ الطلب"), second: T("Hand it over", "سلّم الطلب"), shows: "parcel", car: false, done: T("Still hot! They're delighted", "بعده حار! وايد استانسوا"), lines: [T("Their rider's bike won't start", "سيكل الدليفري ما اشتغل"), T("Six karaks. Mind the bumps", "ستة كرك. انتبه من المطبات"), T("Machboos for ten", "مجبوس لعشرة")] },
  drive: { name: T("Drive somebody", "توصيل شخص"), base: 3_500, km: 450, first: T("Ask them in", "خله يركب"), second: T("Let them out", "نزّله"), shows: "person", leaves: "person", car: true, done: T("They made it. They'd tell everyone if they had time", "وصل على الوقت. يدعي لك"), lines: [T("Late for a wedding, holding the cake", "متأخر على عرس وبإيده الكيكة"), T("His car's at the garage again", "سيارته بالكراج مرة ثانية"), T("Grandfather, going to see the sea", "يد رايح يشوف البحر")] },
  generator: { name: T("A generator for a camp", "مولد لمخيم"), base: 9_000, km: 400, first: T("Load it", "حمّله"), second: T("Set it down", "نزّله"), shows: "generator", leaves: "generator-on", car: true, done: T("Light! They're cheering", "اشتغلت الأنوار! يصفقون لك"), lines: [T("They've been in the dark since Maghrib", "قاعدين بالظلام من المغرب"), T("Forty guests and no kettle", "أربعين ضيف وما عندهم غلاية")] },
  cat: { name: T("Find a lost cat", "قطوة ضايعة"), base: 5_000, km: 250, first: T("Pick her up", "شيلها"), second: T("Give her back", "رجّعها"), shows: "cat", car: false, done: T("Tears, and tuna for her", "دموع، وتونة للقطوة"), lines: [T("Orange, answers to Mishmish when she feels like it", "برتقالية، اسمها مشمش، ترد على كيفها"), T("White, one blue eye, very proud", "بيضا وعين زرقا وشايفة روحها")] },
  tow: { name: T("Tow a friend", "سحب سيارة ربيع"), base: 7_000, km: 500, first: T("Hook up the rope", "شبك الحبل"), second: T("Unhook it", "فك الحبل"), shows: "car", leaves: "car", car: true, done: T("Home safe. The kettle's on for you", "وصلت بالسلامة. الجاي عليهم"), lines: [T("The battery's gone, he's sure of it", "أكيد البطارية"), T("Ran out of petrol. Won't say so", "خلص البنزين ويستحي يقول")] },
};
const KINDS = Object.keys(SORTS) as JobKind[];
/** what's sometimes given on top of the pay */
const FINDS: readonly StuffId[] = ["shell", "stamps", "radio", "dallah", "kite"];
/** how near a stop you must be for its prompt: on foot, in a car, m */
const AT = { foot: 5, car: 14 };

export class Jobs extends Service {
  private readonly saved: { job: Active | null; done: string[]; count: number };
  private look = 0;
  private shown = "";
  private left: { key: string; at: Spot; t: number }[] = [];

  constructor(s: Shared, private readonly stuff: Stuff) {
    super(s);
    this.saved = s.save.part({
      name: "jobs", fresh: () => ({ job: null, done: [], count: 0 }),
      mend: raw => {
        const o = obj(raw), j = obj(o.job), kind = str(j.kind, "") as JobKind;
        return {
          done: Array.isArray(o.done) ? o.done.filter((x): x is string => typeof x === "string") : [], count: num(o.count, 0, 0),
          job: kind in SORTS ? { id: str(j.id, ""), kind, ax: num(j.ax, 0), az: num(j.az, 0), aen: str(j.aen, ""), aar: str(j.aar, ""), bx: num(j.bx, 0), bz: num(j.bz, 0), ben: str(j.ben, ""), bar: str(j.bar, ""), fils: num(j.fils, 0, 0, 100_000), step: j.step === 1 ? 1 : 0, who: num(j.who, 0) } : null,
        };
      },
    });
  }

  /** Today's, nearest first: five a morning, and what you've done is gone. */
  board(n = 5): JobRow[] {
    const { clock, places, world } = this.s, you = world.you(), out: JobRow[] = [], camps = places.landmarks.filter(p => p.kind === "desert");
    // (the day's five are of the area you were in when the day's list was made: near enough to be worth it)
    const here = places.areaOf(you) ?? places.areas[0];
    if (!here) return [];
    const near = places.nearest(places.areas, here, 14);
    for (let i = 0; i < n; i++) {
      const id = `${clock.day}:${here.id}:${i}`;
      if (this.saved.done.includes(id) || this.saved.job?.id === id) continue;
      const kind = KINDS[(i + Math.floor(luckOf("k", clock.day) * KINDS.length)) % KINDS.length]!, so = SORTS[kind];
      const a = pickOf(near.slice(0, 7), "a", id), b = kind === "generator" && camps.length ? pickOf(places.nearest(camps, a, 3), "b", id) : pickOf(near.filter(p => p !== a), "b", id);
      const { metres } = this.s.roads.far(a, b, clock.hour), fils = Math.round((so.base + so.km * metres / 1000 * 1.2) / 250) * 250;
      out.push({ id, kind, name: so.name, line: pickOf(so.lines, "l", id), from: a.name, to: b.name, metres, fils, pay: kd(fils) });
      this.stops.set(id, { a, b });
    }
    return out.sort((p, q) => p.metres - q.metres);
  }
  private readonly stops = new Map<string, { a: Spot; b: Spot }>();

  get current(): { row: JobRow; step: 0 | 1; next: Spot; doing: Text } | null {
    const j = this.saved.job;
    if (!j) return null;
    const so = SORTS[j.kind], from = T(j.aen, j.aar), to = T(j.ben, j.bar);
    return { step: j.step, next: j.step ? { x: j.bx, z: j.bz } : { x: j.ax, z: j.az }, doing: join(j.step ? so.second : so.first, " · ", j.step ? to : from), row: { id: j.id, kind: j.kind, name: so.name, line: pickOf(so.lines, "l", j.id), from, to, metres: Math.hypot(j.bx - j.ax, j.bz - j.az), fils: j.fils, pay: kd(j.fils) } };
  }

  take(id: string): Text | null {
    if (this.saved.job) return T("Finish the one you've got, or drop it", "خلص اللي عندك أول، أو اتركه");
    const row = this.board().find(r => r.id === id), st = this.stops.get(id);
    if (!row || !st) return T("Somebody else took it", "راح لغيرك");
    const { world, roads, clock } = this.s;
    // (each stop's at the side of a street; a camp's where it is; a cat's a little way off it)
    const kerb = (p: Spot, salt: string): Spot => {
      const s = roads.street(p, clock.hour), at = s && s.off < 400 ? { x: s.x, z: s.z } : { x: p.x, z: p.z }, a = luckOf(salt, id) * Math.PI * 2, r = salt === "a" && row.kind === "cat" ? 28 : 6;
      return { x: Math.round((at.x + Math.sin(a) * r) * 10) / 10, z: Math.round((at.z + Math.cos(a) * r) * 10) / 10 };
    };
    const a = kerb(st.a, "a"), b = row.kind === "generator" ? { x: st.b.x + 9, z: st.b.z + 6 } : kerb(st.b, "b");
    this.saved.job = { id, kind: row.kind, ax: a.x, az: a.z, aen: row.from.en, aar: row.from.ar, bx: b.x, bz: b.z, ben: row.to.en, bar: row.to.ar, fils: row.fils, step: 0, who: Math.floor(luckOf("who", id) * 1000) };
    world.mark({ ...a, name: row.name });
    this.look = 0;
    this.changed();
    return null;
  }

  /** Let it go: nothing owed either way. */
  drop(): void {
    if (!this.saved.job) return;
    this.saved.done.push(this.saved.job.id);
    this.clear();
    this.s.world.mark(null);
  }
  /** the next stop, on the map again */
  goTo(): void { const c = this.current; if (c) this.s.world.mark({ ...c.next, name: c.row.name }); }

  private clear(): void {
    this.hide();
    this.s.world.prompt("job", null);
    this.saved.job = null;
    this.saved.done = this.saved.done.filter(d => d.startsWith(`${this.s.clock.day}:`));
    this.changed();
  }
  private hide(): void { if (this.shown) { this.s.world.props.hide(this.shown); this.shown = ""; } }

  private act(): void {
    const j = this.saved.job, { world, money, notices } = this.s;
    if (!j) return;
    const so = SORTS[j.kind], you = world.you(), at = j.step ? { x: j.bx, z: j.bz } : { x: j.ax, z: j.az };
    if (Math.hypot(you.x - at.x, you.z - at.z) > AT.car + 6) return;
    if (so.car && !you.driving) { notices.post({ app: "jobs", title: T("You'll need a car", "تحتاج سيارة"), text: T("Drive up to do this one", "تعال بالسيارة"), loud: true }); return; }
    if (j.step === 0) {
      this.hide();
      j.step = 1;
      world.mark({ x: j.bx, z: j.bz, name: T(j.ben, j.bar) });
      notices.post({ app: "jobs", title: so.first, text: join(T("Now to ", "والحين إلى "), T(j.ben, j.bar), " · ", distanceText(Math.hypot(j.bx - you.x, j.bz - you.z))), loud: false });
      this.look = 0;
      this.changed();
      return;
    }
    if (so.leaves) { const key = `job:left:${j.id}`; world.props.show(key, so.leaves, { x: j.bx, z: j.bz, yaw: 0 }); this.left.push({ key, at, t: 0 }); }
    money.earn(money.ref("job"), so.name, j.fils, false);
    this.saved.count++;
    // (every fourth or so, a little something with it)
    const find = luckOf("find", j.id) < 0.28 ? pickOf(FINDS, "f", j.id) : null;
    if (find) this.stuff.add(find);
    notices.post({ app: "jobs", title: so.done, text: find ? join(kd(j.fils), T(" and ", " و"), STUFF[find]) : kd(j.fils) });
    world.sound("paid");
    world.mark(null);
    this.saved.done.push(j.id);
    this.clear();
  }

  override tick(dt: number): void {
    const { world } = this.s;
    for (let i = this.left.length - 1; i >= 0; i--) {
      const l = this.left[i]!, you = world.you();
      if ((l.t += dt) > 12 && Math.hypot(l.at.x - you.x, l.at.z - you.z) > 120) { world.props.hide(l.key); this.left.splice(i, 1); }
    }
    const j = this.saved.job;
    if (!j || (this.look -= dt) > 0) return;
    this.look = 0.5;
    const so = SORTS[j.kind], you = world.you(), at = j.step ? { x: j.bx, z: j.bz } : { x: j.ax, z: j.az }, d = Math.hypot(you.x - at.x, you.z - at.z);
    const key = j.step === 0 && d < 400 ? `job:${j.id}` : "";
    if (key !== this.shown) { this.hide(); if (key) { world.props.show(key, so.shows, { ...at, yaw: (j.who % 628) / 100 }); this.shown = key; } }
    if (d < 60) world.prompt("job", { text: j.step ? so.second : so.first, at: () => at, r: you.driving ? AT.car : AT.foot, act: () => this.act() }); else world.prompt("job", null);
  }
  /** jobs done in all */
  get count(): number { return this.saved.count; }
}
