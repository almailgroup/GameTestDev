import { DAY } from "./clock";
import type { Gathering, GatheringKind, Gatherings } from "./gatherings";
import { list, num, obj, str } from "./save";
import { luckOf, pickOf, Service, type Shared } from "./service";
import { clockText, join, kd, T, type Text } from "./text";
import type { Place } from "./places";

/**
 * What's on: films at the malls, concerts, markets, a match, by day, the same programme whenever it's
 * looked at. A ticket's bought in one press and given back if you change your mind before it starts;
 * at its hour there's a crowd there, lights and music. All the films, plays and players are made up.
 */
export type EventKind = "film" | "concert" | "market" | "match" | "talk";
export interface EventRow { id: string; kind: EventKind; name: Text; line: Text; place: Place; from: number; to: number; when: Text; /** fils; 0: free */ price: number; ticket: boolean; state: "coming" | "on" | "over" }

interface Show { name: Text; line: Text }
const S = (en: string, ar: string, lineEn: string, lineAr: string): Show => ({ name: T(en, ar), line: T(lineEn, lineAr) });
export const FILMS: readonly Show[] = [
  S("The Last Pearl", "آخر دانة", "A diver's daughter goes down for the one he left", "بنت الغواص تنزل تدور اللي خلاها أبوها"), S("Ring Road Six", "الدائري السادس", "One night, six wrong exits", "ليلة وحدة وست مخارج غلط"),
  S("My Uncle's Diwaniya", "ديوانية خالي", "A comedy. Nobody leaves", "كوميدي. محد يطلع منها"), S("Forty Knots", "أربعين عقدة", "A race home ahead of the storm", "سباق مع العاصفة للديرة"),
  S("The Lighthouse at Failaka", "فنار فيلكا", "Someone keeps lighting it", "في أحد كل ليلة يشغله"), S("Summer Without Power", "صيف بلا كهرباء", "Fifty degrees, one generator, four families", "خمسين درجة ومولد واحد وأربع عوايل"), S("A Cat in Mubarakiya", "قطوة في المباركية", "For the children, and for anyone who feeds one", "للأطفال، ولكل من يطعم قطوة"),
];
const CONCERTS: readonly Show[] = [
  S("An evening of sea songs", "ليلة نهمة", "A nahham, drums and the old crew", "نهّام وطبول والبحارة"), S("Strings at dusk", "وتريات المغرب", "Oud, qanun and a small orchestra", "عود وقانون وفرقة صغيرة"), S("Rico and the Late Shift", "ريكو وشفت الليل", "A hotel band off duty", "فرقة فندق بعد الدوام"),
  S("Samri night", "ليلة سامري", "Hand drums and clapping. Join in", "طيران وتصفيق. شاركوا"), S("New voices", "أصوات يديدة", "Five first concerts in one evening", "خمس حفلات أولى بليلة وحدة"),
];
const MARKETS: readonly Show[] = [
  S("Farmers' morning", "سوق المزارعين", "Wafra tomatoes, still warm", "طماط الوفرة، بعده دافي"), S("Makers' market", "سوق الصنّاع", "Sadu, pottery and somebody's very good jam", "سدو وفخار ومربى وايد زين"), S("Old things market", "سوق الأنتيك", "Radios, stamps, dallahs, stories", "راديوات وطوابع ودلال وسوالف"),
];
const MATCHES: readonly Show[] = [S("Blues and Yellows", "الأزرق والأصفر", "The friendly that never is", "ودية، بس مو ودية"), S("The cup, round of sixteen", "الكأس، دور الـ١٦", "One of them goes home", "واحد منهم يرد البيت")];
const TALKS: readonly Show[] = [S("Stars over the desert", "نجوم البر", "Telescopes, and somebody who knows them all by name", "تلسكوبات، وواحد يعرف النجوم بأساميها"), S("How the dhow was built", "صناعة البوم", "With the tools on the table", "والعدة على الطاولة")];

/** where each is held, the first that's on the map for the day's turn */
const AT: Record<EventKind, readonly string[]> = {
  film: ["avenues", "assima-mall", "mall360", "kout-mall", "boulevardmall"], concert: ["jacc", "ascc", "shaheed", "kout", "failaka-village"], market: ["souq", "murouj", "boulevard", "shaheed"], match: ["jaber", "ksc", "sadaqa"], talk: ["maritime", "museum", "mutla", "science"],
};
const PRICE: Record<EventKind, readonly number[]> = { film: [3_000, 3_500], concert: [8_000, 12_000, 15_000], market: [0], match: [2_000, 5_000], talk: [0, 1_000] };
const LASTS: Record<EventKind, number> = { film: 130, concert: 150, market: 240, match: 120, talk: 90 };
const CROWD: Record<EventKind, number> = { film: 8, concert: 18, market: 14, match: 18, talk: 7 };
const SHOWS: Record<EventKind, readonly Show[]> = { film: FILMS, concert: CONCERTS, market: MARKETS, match: MATCHES, talk: TALKS };
const GATHER: Record<EventKind, GatheringKind> = { film: "cinema", concert: "concert", market: "market", match: "match", talk: "walk" };

export class Events extends Service {
  private readonly saved: { tickets: { id: string; ref: string; fils: number; used: boolean }[] };
  private set = -1;

  constructor(s: Shared, private readonly gatherings: Gatherings) {
    super(s);
    this.saved = s.save.part({ name: "events", fresh: () => ({ tickets: [] }), mend: raw => ({ tickets: list(obj(raw).tickets, t => (typeof t.id === "string" ? { id: t.id, ref: str(t.ref, ""), fils: num(t.fils, 0, 0), used: t.used === true } : null)) }) });
    gatherings.hear("event", (g, what) => this.went(g, what));
  }

  /** A day's programme, by hour. */
  on(day = this.s.clock.day): EventRow[] {
    const { clock, places } = this.s, out: EventRow[] = [], week = day % 7, weekend = week >= 4 && week <= 6;
    const add = (kind: EventKind, hour: number, i: number, show?: Show) => {
      const id = `${day}:${kind}:${i}`, at = AT[kind].flatMap(p => places.get(p) ?? []);
      if (!at.length) return;
      const place = at[Math.floor(luckOf("at", id) * at.length)]!, what = show ?? pickOf(SHOWS[kind], "what", id), from = day * DAY + hour * 60, to = from + LASTS[kind];
      out.push({ id, kind, name: what.name, line: what.line, place, from, to, when: clockText(hour), price: pickOf(PRICE[kind], "price", id), ticket: this.has(id), state: clock.now >= to ? "over" : clock.now >= from ? "on" : "coming" });
    };
    // (three films a day, each its own; the rest by the day of the week)
    const first = Math.floor(luckOf("films", day) * FILMS.length);
    [17, 19.5, 22].forEach((h, i) => add("film", h, i, FILMS[(first + i * 2) % FILMS.length]));
    if (weekend || luckOf("c", day) < 0.35) add("concert", 20, 0);
    if (week >= 5) add("market", 9, 0);
    if (week === 4 || week === 6) add("match", 19, 0);
    if (luckOf("t", day) < 0.4) add("talk", 18.5, 0);
    return out.sort((a, b) => a.from - b.from);
  }
  /** The next few days', a day at a time. */
  row(id: string): EventRow | undefined { return this.on(Number(id.split(":")[0])).find(e => e.id === id); }

  private has(id: string): boolean { return this.saved.tickets.some(t => t.id === id); }
  tickets(): EventRow[] { return this.saved.tickets.flatMap(t => this.row(t.id) ?? []).filter(e => e.state !== "over"); }

  buy(id: string): Text | null {
    const e = this.row(id), { money, clock } = this.s;
    if (!e || e.state === "over") return T("It's over", "خلص");
    if (this.has(id)) return T("You've got a ticket", "عندك تذكرة");
    const ref = money.ref("ticket");
    if (e.price) { const no = money.pay(ref, join(T("Ticket: ", "تذكرة: "), e.name), e.price); if (no) return no; }
    this.saved.tickets = this.saved.tickets.filter(t => (this.row(t.id)?.to ?? 0) > clock.now - DAY);
    this.saved.tickets.push({ id, ref, fils: e.price, used: false });
    this.version++;
    this.changed();
    return null;
  }
  /** Give it back: all of it, before it starts. */
  giveBack(id: string): Text | null {
    const i = this.saved.tickets.findIndex(t => t.id === id), t = this.saved.tickets[i], e = this.row(id);
    if (!t || !e) return T("You haven't a ticket", "ما عندك تذكرة");
    if (t.used || this.s.clock.now >= e.from) return T("It's already begun", "بدت خلاص");
    this.saved.tickets.splice(i, 1);
    this.s.money.refund(t.ref, join(T("Ticket: ", "تذكرة: "), e.name));
    this.changed();
    return null;
  }
  goTo(id: string): void { const e = this.row(id); if (e) this.s.world.mark({ x: e.place.x, z: e.place.z, name: e.name }); }

  /** You're there, with a ticket, and it's on: sit through it (a dark moment, and it's over). */
  get here(): EventRow | null {
    const you = this.s.world.you();
    return this.saved.tickets.flatMap(t => (t.used ? [] : this.row(t.id) ?? [])).find(e => e.state === "on" && Math.hypot(e.place.x - you.x, e.place.z - you.z) < 260) ?? null;
  }
  attend(): Text | null {
    const e = this.here, { world, clock, notices } = this.s;
    if (!e) return T("Nothing you've a ticket for is on here", "ماكو شي هني عندك له تذكرة");
    const t = this.saved.tickets.find(x => x.id === e.id)!, you = world.you(), left = e.to - clock.now;
    t.used = true;
    world.prompt("event", null);
    world.fadeTo({ x: you.x, z: you.z }, e.name, () => { clock.skip(left); if (world.clockRuns()) world.setHour(clock.hour); });
    notices.post({ app: "events", title: e.name, text: e.kind === "film" ? pickOf([T("You laughed twice and cried once", "ضحكت مرتين وبجيت مرة"), T("The ending! You'll be arguing about it all week", "النهاية! بتتناقشون فيها أسبوع"), T("The popcorn was good, too", "والفشار بعد كان زين")], e.id) : T("What an evening", "يا حلوها من ليلة"), loud: false });
    this.changed();
    return null;
  }

  private went(g: Gathering, what: "met" | "missed" | "over"): void {
    const id = g.key.slice("event:".length), e = this.row(id);
    if (!e || what !== "met") return;
    const mine = this.has(id);
    this.s.notices.post({ app: "events", title: e.name, text: mine ? T("Your ticket's good: go on in", "تذكرتك جاهزة: تفضل") : e.price ? join(T("Tickets are ", "التذكرة بـ "), kd(e.price)) : T("It's free: have a look round", "مجاني: تفضل شوف"), about: id });
  }

  override tick(): void {
    const { clock, world, notices } = this.s;
    // each day's own: the places fill at their hours
    if (this.set !== clock.day) {
      this.set = clock.day;
      for (const e of this.on()) if (e.to > clock.now) this.gatherings.add({ key: `event:${e.id}`, kind: GATHER[e.kind], x: e.place.x, z: e.place.z, from: e.from, to: e.to, people: CROWD[e.kind] });
      this.version++;
    }
    for (const t of this.saved.tickets) {
      if (t.used) continue;
      const e = this.row(t.id);
      if (e && clock.now >= e.from - 60 && clock.now < e.from && !this.told.has(t.id)) { this.told.add(t.id); notices.post({ app: "events", title: T("Starts in an hour", "تبدي بعد ساعة"), text: join(e.name, " · ", e.place.name), about: t.id }); }
    }
    const h = this.saved.tickets.length ? this.here : null;
    if ((h?.id ?? "") === this.asked) return;
    this.asked = h?.id ?? "";
    if (h) { const you = world.you(), at = { x: you.x, z: you.z }; world.prompt("event", { text: T("Go in", "ادخل"), at: () => at, r: 40, act: () => void this.attend() }); } else world.prompt("event", null);
  }
  private readonly told = new Set<string>();
  private asked = "";
}
