import { WEEKDAYS } from "../../../../game/services/weather";
import { both, card, cell, clock, code, col, dinars, empty, flag, group, icon, note, row, say, text, type App, type IconName, type Ink, type Node, type Page, type PageDef, type Words } from "../../kit/index";
import { dayAnd, did, done, fact, farText, givenOnce, heading, withServices, type Services } from "../shared";

type Row = ReturnType<Services["events"]["on"]>[number];
const LOOK: Record<Row["kind"], readonly [IconName, Ink, Ink]> = { film: ["play", 0x7a3fc0ff, 0x35185fff], concert: ["star", 0xc2417fff, 0x5e1a45ff], market: ["bag", 0x2f8f68ff, 0x124a3aff], match: ["flash", 0x2f70c8ff, 0x143468ff], talk: ["people", 0xb87a2cff, 0x5b3710ff] };
const KIND: Record<Row["kind"], Words> = { film: both("Film", "فيلم"), concert: both("Concert", "حفلة"), market: both("Market", "سوق"), match: both("Match", "مباراة"), talk: both("Talk", "جلسة") };
const DAYS = 4;
const short = (w: { en: string; ar: string }): Words => both(w.en.slice(0, 3), w.ar);

/** What's on: a day at a time, by hour; one of them, its ticket, and the way there. */
export default withServices((app: App, s: Services) => {
  const e = s.events, given = givenOnce(app);
  let day = 0;
  const price = (r: Row): Words => (r.price ? dinars(r.price) : both("Free", "مجاني"));
  const goIn = (page: Page): void => { if (did(app, page, e.attend())) page.first(); };

  const one = (id: string): PageDef => ({
    title: () => KIND[e.row(id)!.kind], watch: () => [e],
    build: page => {
      const r = e.row(id)!, [i, top, foot] = LOOK[r.kind];
      return col({ gap: 12 },
        row({ r: 22, bg: top, bg2: foot, pad: [18, 20], gap: 14 }, col({ grow: 1, gap: 4 }, text(r.name, { size: 24, weight: 700, ink: 0xffffffff, lines: 3 }), text(r.line, { size: "note", ink: 0xffffffd8, lines: 3 })), icon(i, 0xffffffe0, 46)),
        card({ gap: 0, pad: [16, 10] }, fact(both("When", "الوقت"), dayAnd(r.from, s.clock.now)), fact(both("Where", "المكان"), r.place.name), fact(both("How far", "المسافة"), farText(s, r.place)), !r.ticket && fact(both("Ticket", "التذكرة"), price(r))),
        r.state === "over" ? note(both("It's over", "خلصت"), { side: "center" }) : r.ticket && card({ align: "center", gap: 10 }, row({ gap: 8 }, icon("check", "good", 24), text(both("Your ticket", "تذكرتك"), { weight: 700 })), code(id, 132)),
        r.ticket && r.state === "coming" && group(cell(both("Give it back", "رجّع التذكرة"), { lead: "swap", key: "return", on: () => page.ask({ title: both("Give the ticket back?", "ترجّع التذكرة؟"), ...(r.price ? { note: both(`${say(dinars(r.price))} comes back to you`, `يرجع لك ${say(dinars(r.price))}`) } : {}), yes: both("Give it back", "رجّعها"), on: () => { did(app, page, e.giveBack(id)); page.refresh(); } }) })));
    },
    action: page => {
      const r = e.row(id)!;
      if (r.state === "over") return null;
      if (!r.ticket) return { label: r.price ? both(`Get a ticket, ${dinars(r.price)}`, `اشتر تذكرة، ${dinars(r.price)}`) : both("Get a free ticket", "احجز مجاناً"), first: true, on: () => { did(app, page, e.buy(id)); page.refresh(); } };
      if (e.here?.id === id) return { label: both("Go in", "ادخل"), first: true, on: () => goIn(page) };
      return { label: both("Go there", "روح هناك"), first: true, on: () => { e.goTo(id); done(app, page, r.place.name); } };
    },
  });
  const line = (page: Page, r: Row, dated = false): Node => cell(r.name, {
    key: `${dated ? "ticket" : "event"}-${r.id}`, h: 76, on: () => page.push(one(r.id)),
    lead: col({ w: 46, h: 46, r: 14, bg: LOOK[r.kind][1], bg2: LOOK[r.kind][2], align: "center", spread: "center" }, icon(LOOK[r.kind][0], 0xffffffff, 26)),
    note: r.state === "on" ? both(`On now · ${r.place.name.en}`, `الحين · ${r.place.name.ar}`) : dated ? both(`${en(dayAnd(r.from, s.clock.now))} · ${r.place.name.en}`, `${ar(dayAnd(r.from, s.clock.now))} · ${r.place.name.ar}`) : both(`${clock((r.from % 1440) / 60)} · ${r.place.name.en}`, `${clock((r.from % 1440) / 60)} · ${r.place.name.ar}`),
    end: !dated && r.ticket ? flag(both("Yours", "لك"), "good") : undefined, more: dated || !r.ticket,
  });

  return {
    title: app.card.name, watch: () => [e],
    tabs: page => ({ names: Array.from({ length: DAYS }, (_, i) => (i ? short(WEEKDAYS[(s.clock.day + i) % 7]!) : both("Today", "اليوم"))), at: day, go: i => { day = i; page.refresh(); } }),
    shown: page => { const g = given(); if (g && e.row(g)) page.push(one(g)); },
    build: page => {
      const mine = e.tickets(), here = e.here, l = e.on(s.clock.day + day).filter(r => r.state !== "over");
      return col({ gap: 12 },
        here && card({ on: () => goIn(page), name: both("Go in", "ادخل"), key: "in", first: true, bg: "accent" }, row({ gap: 12 }, icon("ticket", 0xffffffff, 30), col({ grow: 1 }, text(both("Go in", "ادخل"), { size: 20, weight: 700, ink: 0xffffffff }), text(here.name, { size: "note", ink: 0xffffffd8, lines: 1 })))),
        day === 0 && mine.length > 0 && heading(both("Your tickets", "تذاكرك")),
        day === 0 && mine.length > 0 && group(...mine.map(r => line(page, r, true))),
        day === 0 && mine.length > 0 && l.length > 0 && heading(both("On today", "اليوم")),
        l.length ? group(...l.map(r => line(page, r))) : empty("ticket", day ? both("Nothing on that day", "ما في شي بهاليوم") : both("Nothing more today. See the other days", "ما بقى شي اليوم. شوف باجي الأيام")));
    },
  };
});
const en = (w: Words): string => (typeof w === "string" ? w : w.en), ar = (w: Words): string => (typeof w === "string" ? w : w.ar);
