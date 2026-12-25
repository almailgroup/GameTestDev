import type { Energy, Food } from "./energy";
import { Run } from "./runs";
import { list, num, obj, str } from "./save";
import { Service, type Shared } from "./service";
import { SHOPS, type Item, type ShopApp, type ShopDef } from "./shops";
import type { Stuff } from "./stuff";
import { distanceText, join, kd, minutesText, T, type Text } from "./text";
import type { Spot } from "./world";

/**
 * Something brought to you: two apps for meals and for coffee, one for the co-op, all this one
 * service. An order is paid when it's placed; the kitchen takes its time; a rider sets off from that
 * branch by the real roads to wherever you are by then, and hands you the bag. What can go wrong gives
 * money back: called off in the kitchen, all of it; on the road, all but the delivery.
 *
 * An order survives the game being closed: it goes on from where it was.
 */
export type OrderState = "idle" | "making" | "coming" | "here";

export interface Line { item: Item; n: number }
export interface Branch { shop: ShopDef; at: Spot; area: Text; metres: number; /** what the ride costs, fils */ fee: number }

interface Order {
  ref: string; shop: string; lines: { id: string; n: number }[]; fils: number; fee: number;
  /** where it comes from */
  x: number; z: number;
  state: "making" | "coming";
  /** real seconds the kitchen still needs; how long the rider's been about it */
  left: number; out: number;
}

/** real s: the kitchen's time, the rider's at most, how long they look for somebody who won't stand still, and how long they wait */
const KITCHEN = [22, 50] as const, RIDE = 100, LOOKS = 420, WAITS = 100;
/** of one thing at most, and of everything */
const EACH = 9, ALL = 20;

const FEE: Record<ShopApp, [least: number, km: number]> = { food: [500, 60], coffee: [500, 60], grocery: [250, 40] };

export class Delivery extends Service {
  readonly shops: readonly ShopDef[];
  private readonly saved: { order: Order | null; last: { shop: string; lines: { id: string; n: number }[] } | null };
  /** what's being chosen: one shop's */
  private cart: { shop: string; lines: { id: string; n: number }[] } | null = null;
  private run: Run | null = null;
  private waited = 0;
  private bag: { cancel(): void } | null = null;

  constructor(s: Shared, readonly app: ShopApp, private readonly energy: Energy, private readonly stuff: Stuff) {
    super(s);
    this.shops = SHOPS.filter(d => d.app === app);
    this.saved = s.save.part({
      name: app, fresh: () => ({ order: null, last: null }),
      mend: raw => {
        const o = obj(raw), order = obj(o.order), last = obj(o.last);
        const lines = (x: unknown, shop: unknown) => list(x, l => (this.item(String(shop), str(l.id, "")) ? { id: str(l.id, ""), n: Math.floor(num(l.n, 1, 1, EACH)) } : null));
        const ol = lines(order.lines, order.shop), ll = lines(last.lines, last.shop);
        return {
          last: ll.length ? { shop: String(last.shop), lines: ll } : null,
          order: typeof order.ref === "string" ? {
            ref: order.ref, shop: str(order.shop, ""), lines: ol, fils: num(order.fils, 0, 0), fee: num(order.fee, 0, 0), x: num(order.x, 0), z: num(order.z, 0),
            state: order.state === "coming" ? "coming" : "making", left: num(order.left, 0, 0, KITCHEN[1]), out: 0,
          } : null,
        };
      },
    });
    // (an order for something that's no longer sold)
    const o = this.saved.order;
    if (o && !o.lines.length) { s.money.refund(o.ref, this.title); this.saved.order = null; s.save.touch(); }
  }

  private get title(): Text { return this.app === "grocery" ? T("Groceries", "أغراض") : this.app === "coffee" ? T("Coffee and sweets", "قهوة وحلو") : T("Food", "أكل"); }
  private shopOf(id: string): ShopDef | undefined { return SHOPS.find(d => d.id === id); }
  private item(shop: string, id: string): Item | undefined { return this.shopOf(shop)?.items.find(i => i.id === id); }

  // ---- choosing ------------------------------------------------------------------------------------

  /** The branch of a shop that's nearest to where you are. */
  branch(shop: ShopDef, to: Spot = this.s.world.you()): Branch {
    let best: Branch | null = null;
    for (const a of shop.areas) {
      const p = this.s.places.area(a);
      if (!p) continue;
      const d = Math.hypot(p.x - to.x, p.z - to.z);
      if (!best || d < best.metres) best = { shop, at: p, area: p.name, metres: d, fee: 0 };
    }
    // (a map with none of its areas on it: from just down the road)
    best ??= { shop, at: { x: to.x + 900, z: to.z }, area: T("Near you", "قريب منك"), metres: 900, fee: 0 };
    const [least, km] = FEE[this.app];
    // (out in the desert it's a long way for a rider: dearer, never more than this)
    best.fee = Math.min(3_000, Math.round((least + km * best.metres / 1000 * 1.3) / 50) * 50);
    return best;
  }

  /** The shops, nearest first. */
  list(): (Branch & { text: Text })[] {
    return this.shops.map(d => this.branch(d)).sort((a, b) => a.metres - b.metres).map(b => ({ ...b, text: join(b.area, " · ", distanceText(b.metres), " · ", minutesText(this.guess(b))) }));
  }
  /** minutes till it'd be here */
  private guess(b: Branch): number { return ((KITCHEN[0] + KITCHEN[1]) / 2 + Math.min(RIDE, b.metres * 1.3 / 11)) / 60 + 0.5; }

  /** The last order again; the first time, the nearest shop's best. */
  usual(): { shop: ShopDef; lines: Line[]; fils: number; text: Text } {
    const l = this.saved.last, shop = (l && this.shopOf(l.shop)) || this.list()[0]!.shop;
    const lines = l && l.shop === shop.id ? this.lines(l) : [{ item: shop.items[0]!, n: 1 }];
    return { shop, lines, fils: this.sum(lines) + this.branch(shop).fee, text: Delivery.say(lines) };
  }

  private lines(c: { shop: string; lines: { id: string; n: number }[] }): Line[] { return c.lines.flatMap(l => { const item = this.item(c.shop, l.id); return item ? [{ item, n: l.n }] : []; }); }
  private sum(lines: Line[]): number { return lines.reduce((s, l) => s + l.item.fils * l.n, 0); }
  static say(lines: Line[]): Text {
    const one = (l: Line) => (l.n > 1 ? join(`${l.n} × `, l.item.name) : l.item.name);
    return lines.length > 2 ? join(one(lines[0]!), T(` and ${lines.length - 1} more`, ` و${lines.length - 1} غيرها`)) : lines.length === 2 ? join(one(lines[0]!), T(" and ", " و"), one(lines[1]!)) : lines[0] ? one(lines[0]) : T("Nothing yet", "ولا شي");
  }

  /** One more of something (a shop's bag is its own: another shop's begins again). */
  add(shop: string, id: string): Text | null {
    if (!this.item(shop, id)) return T("Not on the menu", "مو بالمنيو");
    if (this.cart?.shop !== shop) this.cart = { shop, lines: [] };
    const l = this.cart.lines, had = l.find(x => x.id === id);
    if (l.reduce((s, x) => s + x.n, 0) >= ALL || (had && had.n >= EACH)) return T("That's all the rider can carry", "هذا كل اللي يقدر يشيله");
    if (had) had.n++; else l.push({ id, n: 1 });
    this.version++;
    return null;
  }
  less(id: string): void {
    const l = this.cart?.lines, i = l?.findIndex(x => x.id === id) ?? -1;
    if (!l || i < 0) return;
    if (--l[i]!.n <= 0) l.splice(i, 1);
    this.version++;
  }
  count(id: string): number { return this.cart?.lines.find(x => x.id === id)?.n ?? 0; }
  /** What's in the bag, and what it comes to with the delivery. */
  get basket(): { shop: ShopDef; lines: Line[]; items: number; fee: number; fils: number } | null {
    const c = this.cart, shop = c && this.shopOf(c.shop);
    if (!c?.lines.length || !shop) return null;
    const lines = this.lines(c), items = this.sum(lines), { fee } = this.branch(shop);
    return { shop, lines, items, fee, fils: items + fee };
  }
  clear(): void { this.cart = null; this.version++; }

  // ---- ordering ------------------------------------------------------------------------------------

  /** Order what's in the bag, to where you are. */
  order(): Text | null {
    const b = this.basket;
    return b ? this.place(b.shop, b.lines) : T("Choose something first", "اختر شي أول");
  }
  orderUsual(): Text | null { const u = this.usual(); return this.place(u.shop, u.lines); }

  private place(shop: ShopDef, lines: Line[]): Text | null {
    const { world, money, random } = this.s, you = world.you();
    if (this.saved.order) return T("Your last order's still on its way", "طلبك اللي قبل بعده ما وصل");
    if (you.afloat) return T("Riders can't come out to sea", "الدليفري ما يوصل البحر");
    const b = this.branch(shop), ref = money.ref(this.app), no = money.pay(ref, shop.name, this.sum(lines) + b.fee);
    if (no) return no;
    const kept = lines.map(l => ({ id: l.item.id, n: l.n }));
    this.saved.order = { ref, shop: shop.id, lines: kept, fils: this.sum(lines) + b.fee, fee: b.fee, x: b.at.x, z: b.at.z, state: "making", left: KITCHEN[0] + random() * (KITCHEN[1] - KITCHEN[0]), out: 0 };
    this.saved.last = { shop: shop.id, lines: kept.map(l => ({ ...l })) };
    this.cart = null;
    void this.s.roads.load();
    this.changed();
    return null;
  }

  // ---- on its way ----------------------------------------------------------------------------------

  get state(): OrderState { const o = this.saved.order; return !o ? "idle" : o.state === "making" ? "making" : this.run?.state === "there" ? "here" : "coming"; }
  get now(): { shop: ShopDef | undefined; lines: Line[]; fils: number; from: Spot } | null { const o = this.saved.order; return o && { shop: this.shopOf(o.shop), lines: this.lines(o), fils: o.fils, from: { x: o.x, z: o.z } }; }
  /** the rider, for the map */
  get rider(): Spot | null { return this.run; }
  get minutes(): number {
    const o = this.saved.order;
    if (!o) return 0;
    const ride = this.run ? this.run.secs : Math.min(RIDE, Math.hypot(this.s.world.you().x - o.x, this.s.world.you().z - o.z) * 1.3 / 11);
    return this.state === "here" ? 0 : Math.max(1, Math.ceil((o.left + ride) / 60));
  }
  get text(): Text {
    switch (this.state) {
      case "making": return T("Being prepared", "قاعد يتجهز");
      case "coming": return T("On its way", "بالطريج");
      case "here": return T("Here", "وصل");
      default: return T("What would you like?", "شنو تشتهي؟");
    }
  }

  /** Call it off: free in the kitchen; once it's on the road the ride's still paid. */
  cancel(): Text | null {
    const o = this.saved.order;
    if (!o) return T("There's no order", "ماكو طلب");
    this.off(o.state === "making" ? o.fils : o.fils - o.fee, T("Order called off", "انلغى الطلب"));
    return null;
  }

  private off(fils: number, why: Text): void {
    const o = this.saved.order!, back = this.s.money.refund(o.ref, this.shopOf(o.shop)?.name ?? this.title, fils);
    this.done();
    this.s.notices.post({ app: this.app, title: why, text: join(T("Given back: ", "رجع لك: "), kd(back)) });
  }

  private done(): void {
    this.bag?.cancel();
    this.bag = null;
    this.run?.end();
    this.run = null;
    this.saved.order = null;
    this.waited = 0;
    this.changed();
  }

  override tick(dt: number): void {
    const o = this.saved.order;
    if (!o) return;
    const { world, roads, clock, notices } = this.s;
    if (o.state === "making") {
      if ((o.left -= dt) > 0) return;
      o.left = 0;
      o.state = "coming";
      notices.post({ app: this.app, title: T("Your order's on its way", "طلبك بالطريج"), text: this.shopOf(o.shop)?.name ?? this.title, loud: false });
      this.changed();
    }
    // (also after the game's been closed with it on the road)
    this.run ??= new Run({ role: "rider", look: { model: "", variant: 0 }, from: { x: o.x, z: o.z }, to: () => world.you(), most: RIDE }, world, roads, clock);
    const r = this.run, you = world.you();
    if (r.state === "coming") {
      o.out += dt;
      r.tick(dt);
      if (o.out > LOOKS && r.state === "coming") { this.off(o.fils - o.fee, T("The rider couldn't find you", "الدليفري ما لقاك")); return; }
      if ((r.state as string) !== "there") return;
      this.changed();
    }
    if (r.state !== "there") return;
    // ("there" once, but they've gone on: after them)
    if (Math.hypot(r.x - you.x, r.z - you.z) > 160 && !you.down) {
      this.bag?.cancel(); this.bag = null; this.waited = 0;
      const from = { x: r.x, z: r.z };
      r.end();
      this.run = new Run({ role: "rider", look: { model: "", variant: 0 }, from, to: () => world.you(), most: RIDE }, world, roads, clock);
      this.changed();
      return;
    }
    if (!this.bag && !you.down && !you.afloat) {
      const mine = o.ref;
      notices.post({ app: this.app, title: T("Your order's here", "وصل طلبك"), text: you.driving ? T("Step out and take the bag", "انزل واخذ الجيس") : T("Take the bag from the rider", "اخذ الجيس من الدليفري") });
      world.sound("notice");
      this.bag = world.handOver(r.car, this.title, taken => { if (this.saved.order?.ref === mine && taken) this.take(); });
    }
    if ((this.waited += dt) > WAITS) this.off(o.fils - o.fee, T("The rider had to go", "الدليفري اضطر يروح"));
  }

  /** It's in your hands. */
  private take(): void {
    const o = this.saved.order!, lines = this.lines(o);
    const best = (["meal", "snack", "drink"] as Food[]).find(f => lines.some(l => l.item.food === f));
    for (const l of lines) if (l.item.stuff) this.stuff.add(l.item.stuff, (l.item.n ?? 1) * l.n);
    this.done();
    if (best) this.energy.have(best);
    this.s.notices.post({ app: this.app, title: T("Enjoy!", "عليك بالعافية"), text: Delivery.say(lines), loud: false });
  }
}
