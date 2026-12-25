import { conditionName, carName, colourName, dayRate, forRent, forSale, known, plateText, worth, type UsedCar } from "./carMarket";
import { DAY } from "./clock";
import { Run } from "./runs";
import { list, num, obj, str } from "./save";
import { luckOf, Service, type Shared } from "./service";
import { distanceText, join, kd, T, type Text } from "./text";
import type { Spot } from "./world";

/**
 * Cars of your own: bought from what's on offer that day, or hired by the day. Each stands where you
 * left it, however long ago, and is there when you come by; or somebody brings it to you. A bought
 * one's brought at once, for nothing.
 */
export interface OwnedCar extends UsedCar {
  id: string;
  /** where it stands, and which way */
  x: number; z: number; yaw: number;
  /** its registration's good till then, game minutes */
  registered: number;
  /** hired: till when (0: it's yours) */
  until: number;
}
/** A car as a list or a page shows it. */
export interface CarCard { id: string; model: string; variant: number; name: Text; facts: Text; plate: string; fils: number; price: Text }
export interface MyCar extends CarCard { where: Text; spot: Spot; metres: number; hired: boolean; /** hired: when it's due back; else when its registration runs out */ due: number; coming: boolean }

/** at most so many of your own, and hired */
export const MOST = 8;
/** what a dealer gives of what it's worth */
const TRADE = 0.88;
/** bringing it: fils, and per km; it's here within this, real s */
const BRING = { call: 1_500, km: 100, most: 90 };
/** near enough to walk to, m */
const HERE = 140;
/** it's put in the world this near, and taken out again beyond, m */
const IN = 320, OUT = 1300;
/** a registration's year is this many of the game's days */
export const YEAR = 30;
/** where dealers are */
const YARDS = ["Rai", "Shuwaikh Port", "Fahaheel", "Jahra"];

export class Cars extends Service {
  readonly saved: { own: OwnedCar[]; next: number; gone: string[]; warned: string[] };
  private run: { r: Run; id: string; ref: string; tries: number } | null = null;
  /** sold or due back: taken away once you're not looking */
  private leaving: { id: string; t: number }[] = [];
  private look = 0;

  constructor(s: Shared) {
    super(s);
    this.saved = s.save.part({
      name: "cars", fresh: () => ({ own: [], next: 1, gone: [], warned: [] }),
      mend: raw => {
        const o = obj(raw), strs = (x: unknown) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === "string") : []);
        const own = list(o.own, c => {
          const plate = obj(c.plate);
          return known(str(c.model, "")) ? {
            id: str(c.id, ""), model: str(c.model, ""), variant: num(c.variant, 0, 0), age: num(c.age, 5, 0), km: num(c.km, 0, 0), condition: num(c.condition, 0.7, 0, 1), plate: { code: num(plate.code, 1, 1, 99), serial: num(plate.serial, 10_000, 1, 99_999) },
            x: num(c.x, 0), z: num(c.z, 0), yaw: num(c.yaw, 0), registered: num(c.registered, 0, 0), until: num(c.until, 0, 0),
          } : null;
        }).filter(c => c.id);
        return { own, next: Math.max(num(o.next, 1, 1), 1 + own.length), gone: strs(o.gone), warned: strs(o.warned) };
      },
    });
    // (closed while one was being brought: it's still where it was, and nothing's owed)
    const ref = s.save.part({ name: "carsBringing", fresh: () => ({ ref: "" }), mend: raw => ({ ref: str(obj(raw).ref, "") }) });
    if (ref.ref) { s.money.refund(ref.ref, T("Car brought to you", "توصيل السيارة")); ref.ref = ""; s.save.touch(); }
    this.bringing = ref;
  }
  private readonly bringing: { ref: string };

  // ---- what there is -------------------------------------------------------------------------------

  private card(c: UsedCar & { id: string }, fils: number, price = kd(fils)): CarCard {
    const km = Math.round(c.km / 1000);
    return { id: c.id, model: c.model, variant: c.variant, name: carName(c.model), plate: plateText(c.plate), fils, price, facts: join(colourName(c.model, c.variant), " · ", T(`${km},000 km`, `${km} ألف كم`), " · ", conditionName(c.condition)) };
  }

  /** Yours, nearest first. */
  mine(): MyCar[] {
    const you = this.s.world.you();
    return this.saved.own.map(c => ({
      ...this.card(c, worth(c)), spot: { x: c.x, z: c.z }, metres: Math.hypot(c.x - you.x, c.z - you.z), where: join(this.s.places.nameOf(c), " · ", distanceText(Math.hypot(c.x - you.x, c.z - you.z))),
      hired: c.until > 0, due: c.until || c.registered, coming: this.run?.id === c.id,
    })).sort((a, b) => a.metres - b.metres);
  }
  car(id: string): OwnedCar | undefined { return this.saved.own.find(c => c.id === id); }
  /** what the dealer would give for it */
  offer(id: string): number { const c = this.car(id); return c && !c.until ? Math.round(worth(c) * TRADE / 50_000) * 50_000 : 0; }

  buyable(): CarCard[] { return forSale(this.s.clock.day).filter(c => !this.saved.gone.includes(c.id)).map(c => this.card(c, worth(c))); }
  rentable(): CarCard[] { return forRent(this.s.clock.day).map(c => { const d = dayRate(c.model); return this.card(c, d, join(kd(d), T(" a day", " باليوم"))); }); }

  // ---- buying, selling, hiring ----------------------------------------------------------------------

  private yard(): Spot {
    const you = this.s.world.you();
    return this.s.places.nearest(YARDS.flatMap(y => this.s.places.area(y) ?? []), you, 1)[0] ?? { x: you.x + 1200, z: you.z };
  }
  private own(c: UsedCar, until: number): OwnedCar {
    const at = this.yard(), { now } = this.s.clock;
    const mine: OwnedCar = { id: `car${this.saved.next++}`, model: c.model, variant: c.variant, age: c.age, km: c.km, condition: c.condition, plate: { ...c.plate }, x: at.x, z: at.z, yaw: 0, registered: until || now + (6 + Math.floor(luckOf(c.plate.serial) * 20)) * DAY, until };
    this.saved.own.push(mine);
    return mine;
  }

  buy(id: string): Text | null {
    const c = forSale(this.s.clock.day).find(x => x.id === id);
    if (!c || this.saved.gone.includes(id)) return T("Somebody's bought it", "انباعت");
    if (this.saved.own.length >= MOST) return T(`You can keep ${MOST} cars`, `أكثر شي ${MOST} سيارات`);
    const { money, notices } = this.s, no = money.pay(money.ref("car"), carName(c.model), worth(c));
    if (no) return no;
    this.saved.gone = this.saved.gone.filter(g => g.startsWith(`${this.s.clock.day}:`)).concat(id);
    const mine = this.own(c, 0);
    notices.post({ app: "cars", title: T("It's yours. Congratulations!", "مبروك عليك السيارة!"), text: carName(c.model), about: mine.id });
    this.changed();
    this.bring(mine.id, true);
    return null;
  }

  sell(id: string): Text | null {
    const c = this.car(id), { money, world } = this.s;
    if (!c) return T("It isn't yours", "مو سيارتك");
    if (c.until) return T("It's hired: give it back instead", "هذي مستأجرة، رجعها");
    if (world.you().ownCar === id) return T("Step out of it first", "انزل منها أول");
    if (this.run?.id === id) return T("It's on its way to you", "السيارة بالطريج لك");
    money.earn(money.ref("sold"), T(`Sold: ${carName(c.model).en}`, `بيع: ${carName(c.model).ar}`), this.offer(id));
    this.drop(c);
    return null;
  }

  /** Hire one for so many days: brought to you too. */
  rent(id: string, days = 1): Text | null {
    const c = forRent(this.s.clock.day).find(x => x.id === id);
    if (!c) return T("It isn't there today", "مو متوفرة اليوم");
    if (this.saved.own.length >= MOST) return T(`You can keep ${MOST} cars`, `أكثر شي ${MOST} سيارات`);
    const { money, clock } = this.s, n = Math.max(1, Math.min(7, Math.round(days))), no = money.pay(money.ref("rent"), join(T("Hired: ", "تأجير: "), carName(c.model)), dayRate(c.model) * n);
    if (no) return no;
    const mine = this.own(c, clock.now + n * DAY);
    this.changed();
    this.bring(mine.id, true);
    return null;
  }
  /** One more day with a hired one. */
  extend(id: string): Text | null {
    const c = this.car(id), { money, clock } = this.s;
    if (!c?.until) return T("It isn't hired", "مو مستأجرة");
    const no = money.pay(money.ref("rent"), join(T("Another day: ", "يوم زيادة: "), carName(c.model)), dayRate(c.model));
    if (no) return no;
    c.until = Math.max(c.until, clock.now) + DAY;
    this.saved.warned = this.saved.warned.filter(w => w !== id);
    this.changed();
    return null;
  }
  /** Give a hired one back early. */
  giveBack(id: string): Text | null {
    const c = this.car(id);
    if (!c?.until) return T("It isn't hired", "مو مستأجرة");
    if (this.s.world.you().ownCar === id) return T("Step out of it first", "انزل منها أول");
    this.drop(c);
    return null;
  }

  private drop(c: OwnedCar): void {
    if (this.run?.id === c.id) this.endRun(true);
    this.saved.own.splice(this.saved.own.indexOf(c), 1);
    this.saved.warned = this.saved.warned.filter(w => w !== c.id);
    this.leaving.push({ id: c.id, t: 0 });
    this.changed();
  }

  // ---- bringing one ---------------------------------------------------------------------------------

  bringFee(id: string): number {
    const c = this.car(id), you = this.s.world.you();
    return c ? Math.round((BRING.call + BRING.km * Math.hypot(c.x - you.x, c.z - you.z) / 1000) / 50) * 50 : 0;
  }
  get coming(): { id: string; at: Spot; minutes: number } | null { return this.run && { id: this.run.id, at: this.run.r, minutes: Math.max(1, Math.ceil(this.run.r.secs / 60)) }; }

  /** Have it brought to where you are. Close by already: it's marked on the map instead. */
  bring(id: string, free = false): Text | null {
    const c = this.car(id), { world, money, roads, clock, notices } = this.s, you = world.you();
    if (!c) return T("It isn't yours", "مو سيارتك");
    if (you.ownCar === id) return T("You're in it", "انت فيها");
    if (this.run) return this.run.id === id ? T("It's already on its way", "السيارة بالطريج") : T("One's already on its way", "في سيارة بالطريج لك");
    if (!free && Math.hypot(c.x - you.x, c.z - you.z) < HERE) { world.mark({ x: c.x, z: c.z, name: carName(c.model) }); return T("It's close by: it's on your map", "قريبة منك: علّمنا لك عليها بالخريطة"); }
    const ref = money.ref("bring");
    if (!free) { const no = money.pay(ref, T("Car brought to you", "توصيل السيارة"), this.bringFee(id)); if (no) return no; }
    this.bringing.ref = free ? "" : ref;
    this.run = { id, ref, tries: 0, r: new Run({ role: "valet", look: { model: c.model, variant: c.variant }, from: { x: c.x, z: c.z }, to: () => world.you(), most: BRING.most }, world, roads, clock) };
    notices.post({ app: "cars", title: T("Your car's on its way", "سيارتك بالطريج"), text: carName(c.model), about: id, loud: false });
    this.changed();
    return null;
  }
  cancelBring(): void { if (this.run) this.endRun(true); }

  private endRun(back: boolean): void {
    if (back) this.s.money.refund(this.run!.ref, T("Car brought to you", "توصيل السيارة"));
    this.bringing.ref = "";
    this.run!.r.end();
    this.run = null;
    this.changed();
  }

  private bringOn(dt: number): void {
    const { world, notices, roads, clock } = this.s, run = this.run!, c = this.car(run.id), r = run.r;
    if (!c) { this.endRun(true); return; }
    if (r.state === "coming") {
      r.tick(dt);
      if ((r.state as string) !== "there") return;
    }
    // here: the one that drove up is the very car, from now on
    const you = world.you(), v = r.car;
    const st = v ? { x: v.x, z: v.z, yaw: v.yaw } : world.street(you, 400) ?? { x: you.x + 5, z: you.z, yaw: you.yaw };
    v?.remove();
    r.car = null;
    world.takeCar(c.id);
    if (world.putCar(c.id, { model: c.model, variant: c.variant }, c.plate, st)) {
      Object.assign(c, { x: st.x, z: st.z, yaw: st.yaw });
      this.endRun(false);
      notices.post({ app: "cars", title: T("Your car's here", "وصلت سيارتك"), text: carName(c.model), about: c.id });
      world.sound("notice");
    } else if ((run.tries += dt) > 25) {
      // (no room for it here at all: on the nearest street, and it's there when there's room)
      const at = roads.street(you, clock.hour) ?? st;
      Object.assign(c, { x: at.x, z: at.z });
      this.endRun(false);
      notices.post({ app: "cars", title: T("Your car's parked close by", "سيارتك موقفة قريب"), text: this.s.places.nameOf(c), about: c.id });
    }
  }

  // ---- where they are -------------------------------------------------------------------------------

  override tick(dt: number): void {
    const { world, clock, notices } = this.s, you = world.you();
    if (this.run) this.bringOn(dt);
    const driving = you.ownCar && this.car(you.ownCar);
    if (driving) { driving.km += you.speed * dt / 1000; driving.condition = Math.max(0.2, driving.condition - you.speed * dt / 4e8); }
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const l = this.leaving[i]!, c = world.car(l.id);
      if (!c) { this.leaving.splice(i, 1); continue; }
      if (!c.driven && ((l.t += dt) > 45 || Math.hypot(c.x - you.x, c.z - you.z) > 90)) { world.takeCar(l.id); this.leaving.splice(i, 1); }
    }
    if ((this.look -= dt) > 0 || !this.saved.own.length) return;
    this.look = 1;
    const here = world.ownCars();
    for (const c of [...this.saved.own]) {
      const w = here.find(h => h.id === c.id), d = Math.hypot(c.x - you.x, c.z - you.z);
      if (w) {
        if (Math.hypot(w.x - c.x, w.z - c.z) > 0.5 || Math.abs(w.yaw - c.yaw) > 0.05) { c.x = Math.round(w.x * 100) / 100; c.z = Math.round(w.z * 100) / 100; c.yaw = Math.round(w.yaw * 1000) / 1000; this.changed(); }
        if (d > OUT && !w.driven) world.takeCar(c.id);
      } else if (d < IN && this.run?.id !== c.id) world.putCar(c.id, { model: c.model, variant: c.variant }, c.plate, c);
      if (!c.until) continue;
      if (clock.now > c.until && !w?.driven) {
        this.drop(c);
        notices.post({ app: "cars", title: T("The hired car's gone back", "رجعت السيارة المستأجرة"), text: carName(c.model), loud: false });
      } else if (clock.now > c.until - 180 && !this.saved.warned.includes(c.id)) {
        this.saved.warned.push(c.id);
        notices.post({ app: "cars", title: T("The hired car's due back soon", "موعد ترجيع السيارة قرب"), text: T("Keep it another day, or leave it anywhere", "مددها يوم، أو خلها بأي مكان"), about: c.id });
        this.changed();
      }
    }
  }
}
