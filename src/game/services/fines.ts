import type { Cars } from "./cars";
import { YEAR } from "./cars";
import { carName } from "./carMarket";
import { DAY } from "./clock";
import { list, num, obj, str } from "./save";
import { Service, type Shared } from "./service";
import { join, kd, T, type Text } from "./text";
import type { Spot } from "./world";

/**
 * Fines, parking and registration. A speed camera's flash is a ticket here; so is a car of yours left
 * unpaid for in a paid parking place, or caught with its registration run out. A ticket paid in its
 * first days costs less; one left too long is taken from the account, which may then go below zero.
 * Nobody's arrested, no car's taken away.
 *
 * (The camera's own fines are cameras.ts's. The discount, the days allowed, the parking and the
 * registration's prices are invented for the game, round about what such things cost.)
 */
export type TicketKind = "speed" | "parking" | "registration";
export interface Ticket { id: number; ref: string; kind: TicketKind; at: number; place: Text; /** km/h, a speed ticket's */ speed: number; limit: number; fils: number; plate: string; paid: boolean }
export interface TicketRow extends Ticket { title: Text; facts: Text; /** what it costs now */ due: number; /** game days the discount lasts yet (0: over) */ early: number }
export interface Zone extends Spot { id: string; name: Text; r: number; /** an hour's, fils */ rate: number }

const EARLY = { days: 3, off: 0.25 }, TAKEN_AFTER = 12;
const PARKING = { fine: 5_000, grace: 60, from: 8, to: 22 }, RUN_OUT = 10_000, RENEWAL = 12_000;
const KEEP = 60;
/** where parking's paid for: round these places of the game's, m */
const ZONES: [site: string, r: number, rate: number][] = [["souq", 260, 100], ["sharq", 200, 100], ["hamra", 220, 200], ["liberation", 160, 200], ["towers", 170, 100], ["science", 220, 100], ["jacc", 180, 200], ["museum", 180, 100]];

export class Fines extends Service {
  private readonly saved: { next: number; tickets: Ticket[]; parked: { car: string; zone: string; since: number; until: number; fined: boolean }[]; told: string[] };
  private look = 0;

  constructor(s: Shared, private readonly cars: Cars) {
    super(s);
    this.saved = s.save.part({
      name: "fines", fresh: () => ({ next: 1, tickets: [], parked: [], told: [] }),
      mend: raw => {
        const o = obj(raw);
        const tickets = list(o.tickets, t => {
          const p = obj(t.place);
          return typeof t.ref === "string" ? { id: num(t.id, 0), ref: t.ref, kind: t.kind === "parking" || t.kind === "registration" ? t.kind : "speed" as TicketKind, at: num(t.at, 0), place: T(str(p.en, "Kuwait"), str(p.ar, "الكويت")), speed: num(t.speed, 0), limit: num(t.limit, 0), fils: num(t.fils, 0, 0), plate: str(t.plate, ""), paid: t.paid === true } : null;
        });
        return {
          tickets, next: Math.max(num(o.next, 1, 1), 1 + Math.max(0, ...tickets.map(t => t.id))), told: Array.isArray(o.told) ? o.told.filter((x): x is string => typeof x === "string") : [],
          parked: list(o.parked, p => (typeof p.car === "string" ? { car: p.car, zone: str(p.zone, ""), since: num(p.since, 0), until: num(p.until, 0), fined: p.fined === true } : null)),
        };
      },
    });
  }

  // ---- tickets --------------------------------------------------------------------------------------

  private ticket(t: Omit<Ticket, "id" | "ref" | "at" | "paid">, title: Text): void {
    const it: Ticket = { ...t, id: this.saved.next++, ref: this.s.money.ref("fine"), at: this.s.clock.now, paid: false };
    this.saved.tickets.unshift(it);
    // (old paid ones go; an unpaid one never does)
    if (this.saved.tickets.length > KEEP) { const i = this.saved.tickets.map(x => x.paid).lastIndexOf(true); if (i >= 0) this.saved.tickets.splice(i, 1); }
    this.s.notices.post({ app: "fines", title, text: join(it.place, " · ", kd(it.fils)), about: String(it.id) });
    this.changed();
  }

  /** A camera's caught the car you're driving (the game tells it: speedCameras.ts). `kwd`: its fine. */
  flashed(f: { speed: number; limit: number; kwd: number; road: Text; plate: string }): void {
    const place = f.road.en || f.road.ar ? T(f.road.en || f.road.ar, f.road.ar || f.road.en) : this.s.places.nameOf(this.s.world.you());
    this.ticket({ kind: "speed", place, speed: Math.round(f.speed), limit: f.limit, fils: Math.round(f.kwd * 1000), plate: f.plate }, T("Caught by a speed camera", "صادتك كاميرا السرعة"));
    const own = this.s.world.you().ownCar, c = own ? this.cars.car(own) : undefined;
    if (c && !c.until && c.registered < this.s.clock.now) this.ticket({ kind: "registration", place, speed: 0, limit: 0, fils: RUN_OUT, plate: f.plate }, T("Registration has run out", "دفتر السيارة منتهي"));
  }

  private due(t: Ticket): number { return this.early(t) > 0 ? Math.round(t.fils * (1 - EARLY.off) / 50) * 50 : t.fils; }
  private early(t: Ticket): number { return Math.max(0, Math.ceil(EARLY.days - (this.s.clock.now - t.at) / DAY)); }

  private row(t: Ticket): TicketRow {
    const title = t.kind === "speed" ? T("Speeding", "تجاوز السرعة") : t.kind === "parking" ? T("Parking not paid", "موقف غير مدفوع") : T("Registration run out", "دفتر منتهي");
    return { ...t, title, facts: t.kind === "speed" ? join(T(`${t.speed} km/h in a ${t.limit}`, `${t.speed} كم/س والحد ${t.limit}`), " · ", t.place) : t.place, due: t.paid ? 0 : this.due(t), early: t.paid ? 0 : this.early(t) };
  }
  /** The unpaid first, then the paid, newest first. */
  tickets(): TicketRow[] { return this.saved.tickets.map(t => this.row(t)).sort((a, b) => Number(a.paid) - Number(b.paid) || b.at - a.at); }
  get total(): number { return this.saved.tickets.reduce((s, t) => s + (t.paid ? 0 : this.due(t)), 0); }

  pay(id: number): Text | null {
    const t = this.saved.tickets.find(x => x.id === id);
    if (!t || t.paid) return null;
    const no = this.s.money.pay(t.ref, T("Fine", "مخالفة"), this.due(t));
    if (no) return no;
    t.paid = true;
    this.changed();
    return null;
  }
  /** All of them; what can't be afforded stays. */
  payAll(): Text | null {
    let no: Text | null = null;
    for (const t of [...this.saved.tickets].reverse()) no = this.pay(t.id) ?? no;
    return no;
  }

  // ---- parking ----------------------------------------------------------------------------------------

  zones(): Zone[] { return ZONES.flatMap(([id, r, rate]) => { const p = this.s.places.get(id); return p ? [{ id, name: p.name, x: p.x, z: p.z, r, rate }] : []; }); }
  private zoneAt(at: Spot): Zone | null { return this.zones().find(z => Math.hypot(z.x - at.x, z.z - at.z) < z.r) ?? null; }

  /** Your cars standing where parking's paid for: till when each is paid (game minutes; before now: it isn't). */
  parked(): { car: string; name: Text; zone: Zone; until: number }[] {
    return this.saved.parked.flatMap(p => { const c = this.cars.car(p.car), zone = this.zones().find(z => z.id === p.zone); return c && zone ? [{ car: p.car, name: carName(c.model), zone, until: p.until }] : []; });
  }
  /** Pay for so many hours (on top of what's paid). */
  park(car: string, hours = 2): Text | null {
    const p = this.saved.parked.find(x => x.car === car), zone = p && this.zones().find(z => z.id === p.zone);
    if (!p || !zone) return T("It isn't in a paid place", "مو بموقف مدفوع");
    const no = this.s.money.pay(this.s.money.ref("park"), join(T("Parking: ", "موقف: "), zone.name), zone.rate * hours);
    if (no) return no;
    p.until = Math.max(p.until, this.s.clock.now) + hours * 60;
    this.changed();
    return null;
  }

  // ---- registration -------------------------------------------------------------------------------------

  /** Your cars' papers: how many days each is good for yet (0: run out). */
  papers(): { car: string; name: Text; plate: string; days: number; fils: number }[] {
    return this.cars.mine().filter(c => !c.hired).map(c => ({ car: c.id, name: c.name, plate: c.plate, days: Math.max(0, Math.ceil((this.cars.car(c.id)!.registered - this.s.clock.now) / DAY)), fils: RENEWAL }));
  }
  /** Another year (of the game's). Not while a fine's unpaid, as it is. */
  renew(car: string): Text | null {
    const c = this.cars.car(car);
    if (!c || c.until) return T("It isn't yours", "مو سيارتك");
    if (this.saved.tickets.some(t => !t.paid)) return T("Pay the fines first", "ادفع المخالفات أولاً");
    if (c.registered - this.s.clock.now > YEAR * DAY * 0.5) return T("It's good for a long while yet", "بعده الدفتر صالح");
    const no = this.s.money.pay(this.s.money.ref("reg"), T("Registration renewed", "تجديد الدفتر"), RENEWAL);
    if (no) return no;
    c.registered = Math.max(c.registered, this.s.clock.now) + YEAR * DAY;
    this.saved.told = this.saved.told.filter(x => x !== car);
    this.changed();
    return null;
  }

  override tick(dt: number): void {
    if ((this.look -= dt) > 0) return;
    this.look = 2;
    const { clock, notices, money } = this.s, { now } = clock, st = this.saved;
    for (const t of st.tickets) {
      if (t.paid || now - t.at < TAKEN_AFTER * DAY) continue;
      money.charge(t.ref, T("Fine, overdue", "مخالفة متأخرة"), t.fils);
      t.paid = true;
      notices.post({ app: "fines", title: T("A fine was taken from your account", "انخصمت مخالفة من حسابك"), text: join(t.place, " · ", kd(t.fils)), about: String(t.id) });
      this.changed();
    }
    const driven = this.s.world.you().ownCar;
    for (let i = st.parked.length - 1; i >= 0; i--) {
      const p = st.parked[i]!, c = this.cars.car(p.car);
      if (!c || driven === p.car || this.zoneAt(c)?.id !== p.zone) { st.parked.splice(i, 1); this.changed(); }
    }
    for (const c of this.cars.saved.own) {
      if (!c.until && c.registered - now < 3 * DAY && !st.told.includes(c.id)) {
        st.told.push(c.id);
        notices.post({ app: "fines", title: c.registered > now ? T("Registration runs out soon", "دفتر السيارة بينتهي") : T("Registration has run out", "انتهى دفتر السيارة"), text: carName(c.model), about: c.id });
        this.changed();
      }
      if (driven === c.id) continue;
      const zone = this.zoneAt(c);
      if (!zone) continue;
      let p = st.parked.find(x => x.car === c.id);
      if (!p) {
        p = { car: c.id, zone: zone.id, since: now, until: 0, fined: false };
        st.parked.push(p);
        if (this.charged(clock.hour)) notices.post({ app: "fines", title: T("Parking's paid here", "الموقف هني بفلوس"), text: join(T("An hour is ", "الساعة بـ "), kd(zone.rate)), about: "parking" });
        this.changed();
      }
      // (one ticket a stay, however long; none at night)
      if (!p.fined && this.charged(clock.hour) && now > Math.max(p.until, p.since) + PARKING.grace) {
        p.fined = true;
        this.ticket({ kind: "parking", place: zone.name, speed: 0, limit: 0, fils: PARKING.fine, plate: `${c.plate.code} / ${c.plate.serial}` }, T("Parking ticket", "مخالفة موقف"));
      }
    }
  }
  private charged(hour: number): boolean { return hour >= PARKING.from && hour < PARKING.to; }
}
