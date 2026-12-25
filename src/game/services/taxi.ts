import { num, obj, str } from "./save";
import { Service, type Shared } from "./service";
import { Run, Trip } from "./runs";
import { join, kd, T, type Text } from "./text";
import type { CarLook, Spot } from "./world";

/**
 * A taxi, or a limousine: it's paid for when it's called, drives to the street nearest you, waits a
 * while, and takes you where you said by the real roads with you in the back. On the way you can
 * change your mind, get out early (what isn't driven is given back) or skip the rest. Whatever goes
 * wrong, the money for what wasn't driven comes back.
 */
export type CabClass = "taxi" | "limo";
export type TaxiState = "idle" | "coming" | "here" | "riding";

export interface Quote { cls: CabClass; name: Text; fils: number; minutes: number; metres: number }

const FARE: Record<CabClass, { flag: number; km: number; least: number }> = { taxi: { flag: 600, km: 220, least: 1_250 }, limo: { flag: 3_000, km: 550, least: 6_000 } };
const NAME: Record<CabClass, Text> = { taxi: T("Taxi", "تاكسي"), limo: T("Limousine", "ليموزين") };
/** it waits for you this long, real s; it sets off from this far away, m; and it's never longer than this on its way, s */
const WAITS = 150, FROM = 900, MOST = 110;
/** the furthest it'll come off a street, m */
const OFF = 220;

export const fareFor = (cls: CabClass, metres: number): number => Math.max(FARE[cls].least, Math.round((FARE[cls].flag + FARE[cls].km * metres / 1000) / 50) * 50);

interface Ride { ref: string; /** what's been paid under, newest first; and of it, what's for the way before the last change of mind */ refs: string[]; kept: number; cls: CabClass; x: number; z: number; en: string; ar: string; /** paid, and the metres that's for */ fils: number; metres: number; begun: boolean }

export class Taxi extends Service {
  private readonly saved: { ride: Ride | null; last: string };
  private run: Run | null = null;
  private trip: Trip | null = null;
  private waited = 0;

  /** what the cars look like: the game has them drive real models of its own */
  look: (cls: CabClass) => CarLook = () => ({ model: "", variant: 0 });

  constructor(s: Shared) {
    super(s);
    this.saved = s.save.part({
      name: "taxi", fresh: () => ({ ride: null, last: "" }),
      mend: raw => {
        const o = obj(raw), r = obj(o.ride);
        return { last: str(o.last, ""), ride: typeof r.ref === "string" ? { ref: r.ref, refs: Array.isArray(r.refs) ? r.refs.filter((x): x is string => typeof x === "string") : [r.ref], kept: num(r.kept, 0, 0), cls: r.cls === "limo" ? "limo" : "taxi", x: num(r.x, 0), z: num(r.z, 0), en: str(r.en, ""), ar: str(r.ar, ""), fils: num(r.fils, 0, 0), metres: num(r.metres, 0, 0), begun: r.begun === true } : null };
      },
    });
    // (the game was closed with a taxi on its way, or half-way there: no car now, so the money back)
    if (this.saved.ride) { this.back(1); this.saved.ride = null; s.save.touch(); }
  }

  get state(): TaxiState { return this.trip ? "riding" : this.run ? (this.run.state === "there" ? "here" : "coming") : "idle"; }
  get ride(): Readonly<Ride> | null { return this.saved.ride; }
  /** where the car is, for the map, and minutes to go (till it comes; till you're there) */
  get car(): Spot | null { return this.trip ? this.trip.car : this.run; }
  get minutes(): number { return Math.ceil((this.trip ? this.trip.secs : this.run ? this.run.secs : 0) / 60); }
  /** the way it's taking you */
  get way(): readonly [number, number][] | null { return this.trip?.way?.pts ?? null; }

  get text(): Text {
    const r = this.saved.ride;
    switch (this.state) {
      case "coming": return T("On its way to you", "بالطريج لك");
      case "here": return T("Waiting for you", "ناطرك");
      case "riding": return T(`On the way to ${r?.en}`, `رايحين ${r?.ar}`);
      default: return T("Where to?", "وين رايح؟");
    }
  }

  /** What it'd cost from here, a taxi and a limousine. */
  quote(to: Spot, from: Spot = this.s.world.you()): Quote[] {
    const f = this.s.roads.far(from, to, this.s.clock.hour);
    return (["taxi", "limo"] as const).map(cls => ({ cls, name: NAME[cls], fils: fareFor(cls, f.metres), minutes: Math.max(1, Math.round(f.secs / 60)), metres: f.metres }));
  }

  /** Call one to where you are. */
  call(to: Spot & { name: Text; id?: string }, cls: CabClass = "taxi"): Text | null {
    const { world, roads, clock, money, random } = this.s, you = world.you();
    if (this.state !== "idle") return T("You've already got one", "عندك تاكسي");
    if (you.down || you.afloat) return T("Not from here", "مو من هني");
    if (Math.hypot(to.x - you.x, to.z - you.z) < 120) return T("You're already there", "انت واصل");
    const street = roads.street(you, clock.hour) ?? world.street(you, OFF);
    if (!street || street.off > OFF) return T("There's no street here. Walk to the nearest road", "ماكو شارع هني. روح لأقرب طريج");
    const q = this.quote(to).find(q => q.cls === cls)!, ref = money.ref("taxi"), no = money.pay(ref, NAME[cls], q.fils);
    if (no) return no;
    this.saved.ride = { ref, refs: [ref], kept: 0, cls, x: to.x, z: to.z, en: to.name.en, ar: to.name.ar, fils: q.fils, metres: q.metres, begun: false };
    if (to.id) this.saved.last = to.id;
    const a = random() * Math.PI * 2;
    this.run = new Run({ role: "taxi", look: this.look(cls), from: { x: you.x + Math.sin(a) * FROM, z: you.z + Math.cos(a) * FROM }, to: () => world.you(), most: MOST }, world, roads, clock);
    this.waited = 0;
    this.changed();
    return null;
  }

  /** Call it off before you're in: nothing to pay. */
  cancel(): void {
    if (!this.run) return;
    this.close(1);
    this.s.notices.post({ app: "taxi", title: T("Taxi called off", "انلغى التاكسي"), text: T("Your money's back", "رجعت فلوسك"), loud: false });
  }

  /** Get in the back. */
  board(): Text | null {
    const r = this.run, ride = this.saved.ride, car = r?.car;
    if (!r || !ride || r.state !== "there" || !car) return T("It isn't here yet", "بعده ما وصل");
    if (!this.s.world.board(car)) return T("Come round to the door", "تعال عند الباب");
    this.s.world.prompt("taxi", null);
    this.trip = new Trip(car, ride, this.s.roads, this.s.clock);
    this.run = null;
    ride.begun = true;
    this.changed();
    return null;
  }

  /** Somewhere else instead: the fare's put right either way. */
  change(to: Spot & { name: Text }): Text | null {
    const t = this.trip, r = this.saved.ride;
    if (!t || !r) return T("You're not in a taxi", "انت مو بالتاكسي");
    const { money, roads, clock } = this.s, driven = this.driven(), far = roads.far(t.car, to, clock.hour).metres;
    // (what's been driven stands, and what's to come is as if it had been called from here)
    const fils = Math.max(FARE[r.cls].least, Math.round((r.fils * driven + FARE[r.cls].km * far / 1000 + (driven < 0.05 ? FARE[r.cls].flag : 0)) / 50) * 50);
    if (fils > r.fils) {
      const ref = money.ref("taxi"), no = money.pay(ref, NAME[r.cls], fils - r.fils);
      if (no) return no;
      // (the first payment's what was driven for; this one's what's still open to come back)
      r.refs.unshift(ref);
    } else this.give(r, r.fils - fils);
    r.x = to.x; r.z = to.z; r.en = to.name.en; r.ar = to.name.ar; r.fils = fils;
    r.kept = Math.max(0, r.fils - Math.round(FARE[r.cls].km * far / 1000 / 50) * 50);
    t.send(to);
    this.changed();
    return null;
  }
  /** the share of the way (since the last change) that's been driven */
  private driven(): number { const t = this.trip; return t ? Math.max(0, Math.min(1, t.done / Math.max(1, t.metres))) : 0; }

  /** Let me out here: what isn't driven is given back. */
  getOut(): void {
    if (!this.trip) return;
    this.s.world.alight();
    this.settle(T("You got out early", "نزلت قبل"));
  }

  /** Skip the rest of the way: a dark moment, and you're there. */
  skip(): Text | null {
    const t = this.trip, r = this.saved.ride;
    if (!t || !r) return T("You're not in a taxi", "انت مو بالتاكسي");
    const { secs } = t;
    this.land({ x: r.x, z: r.z }, T(r.en, r.ar), secs);
    return null;
  }

  /** Straight to somewhere you've been before: the ride and all, skipped. */
  travel(to: Spot & { name: Text }, cls: CabClass = "taxi"): Text | null {
    const { world, money } = this.s, you = world.you();
    if (this.state !== "idle") return T("You've already got one", "عندك تاكسي");
    if (you.down || you.afloat || you.driving) return T("Not just now", "مو الحين");
    if (Math.hypot(to.x - you.x, to.z - you.z) < 120) return T("You're already there", "انت واصل");
    const q = this.quote(to).find(q => q.cls === cls)!, no = money.pay(money.ref("taxi"), NAME[cls], q.fils);
    if (no) return no;
    this.land(to, to.name, q.minutes * 60);
    return null;
  }

  /** (the time it would have taken goes by) */
  private land(to: Spot, name: Text, secs: number): void {
    const { world, clock } = this.s, trip = this.trip;
    this.trip = null; this.run = null; this.saved.ride = null;
    if (trip) world.alight();
    world.fadeTo(to, name, () => {
      clock.skip(secs / 60);
      if (world.clockRuns()) world.setHour(clock.hour);
      trip?.car.remove();
    });
    this.changed();
  }

  /** Give back the share that wasn't driven. */
  private back(share: number): number {
    const r = this.saved.ride;
    return r ? this.give(r, Math.round((r.fils - r.kept) * share / 50) * 50) : 0;
  }
  private give(r: Ride, fils: number): number {
    let given = 0;
    for (const ref of r.refs) if (given < fils) given += this.s.money.refund(ref, NAME[r.cls], fils - given);
    return given;
  }

  private settle(why: Text): void {
    const given = this.back(1 - this.driven());
    this.s.notices.post({ app: "taxi", title: why, text: given ? join(T("Given back: ", "رجع لك: "), kd(given)) : T("Thank you for riding with us", "شكراً لك"), loud: given > 0 });
    this.trip?.car.dismiss();
    this.trip = null;
    this.saved.ride = null;
    this.changed();
  }

  private close(share: number): void {
    this.back(share);
    this.s.world.prompt("taxi", null);
    this.run?.end();
    this.run = null; this.saved.ride = null;
    this.changed();
  }

  override tick(dt: number): void {
    const { world, notices } = this.s, r = this.run, t = this.trip;
    if (r) {
      const was = r.state;
      r.tick(dt);
      if (r.state === "there") {
        const car = r.car, you = world.you();
        if (!car || car.gone) {
          this.close(1);
          notices.post({ app: "taxi", title: T("No taxi could get to you", "ما قدر التاكسي يوصلك"), text: T("Your money's back", "رجعت فلوسك") });
          return;
        }
        if (was !== "there") {
          notices.post({ app: "taxi", title: T("Your taxi is here", "وصل التاكسي"), text: T("It's by the kerb. Get in the back", "عند الرصيف. اركب ورا") });
          world.sound("notice");
          world.prompt("taxi", { text: T("Get in", "اركب"), at: () => car, r: 6, act: () => void this.board() });
          this.changed();
        }
        this.waited += dt;
        // (it goes when you've plainly gone)
        if (this.waited > WAITS || Math.hypot(car.x - you.x, car.z - you.z) > 700) {
          this.close(1);
          notices.post({ app: "taxi", title: T("Your taxi left", "راح التاكسي"), text: T("It waited, and your money's back", "نطرك، ورجعت فلوسك") });
        }
      }
      return;
    }
    if (!t) return;
    t.tick(dt);
    if (t.there) { world.alight(); this.arrived(); return; }
    // (knocked out of it, or put somewhere else: what wasn't driven comes back)
    if (t.failed || !world.aboard) { if (world.aboard) world.alight(); this.settle(T("The ride was cut short", "انقطع المشوار")); }
  }

  private arrived(): void {
    const r = this.saved.ride!;
    this.trip!.car.dismiss();
    this.trip = null; this.saved.ride = null;
    this.s.notices.post({ app: "taxi", title: T("You're there", "وصلنا"), text: join(T(`${r.en} · `, `${r.ar} · `), kd(r.fils)), loud: false });
    this.changed();
  }
}
