import { DAY } from "../../../../game/services/clock";
import { daysText } from "../../../../game/services/text";
import { art, both, button, card, clock, col, dinars, empty, flag, gap, group, icon, note, progress, row, say, spot, text, words, type App, type Node, type Page, type PageDef, type Words } from "../../kit/index";
import { dayAnd, did, fact, givenOnce, line2, serviceApp, type Services } from "../shared/going";

type Ticket = ReturnType<Services["fines"]["tickets"]>[number];
const ICON = { speed: "camera", parking: "car", registration: "ticket" } as const;
/** in the list, beside what it costs */
const SHORT: Record<Ticket["kind"], Words> = { speed: both("Speeding", "سرعة"), parking: both("Parking", "موقف"), registration: both("Papers", "الدفتر") };
/** a registration's good for so many days: a year of the game's */
const YEAR = 30, HOURS = 2;

/** Fines, parking and registration: what's owed, and one press to pay it. */
export default serviceApp((app: App, s: Services) => {
  const f = s.fines, given = givenOnce(app);
  let tab = 0;
  const papersOf = (id: string) => f.papers().some(p => p.car === id);

  /** how fast it was, beside how fast it may be */
  const speeds = (t: Ticket): Node => row({ spread: "center", gap: 34, pad: [0, 10] },
    col({ align: "center", gap: 2 }, text(String(t.speed), { size: 64, weight: 700, ink: "bad" }), note(both("your speed", "سرعتك"))),
    col({ align: "center", gap: 6 }, art({ w: 76, h: 76 }, (b, w) => { b.box(0, 0, w, w, w / 2, 0xffffffff); b.edge(0, 0, w, w, w / 2, 9, 0xd42a35ff); words(b, String(t.limit), w / 2, w / 2 - 20, 31, 700, 0x12151aff, "center"); }), note(both("the limit", "الحد"))));
  const ticket = (first: number): PageDef => {
    let id = first;
    const it = () => f.tickets().find(t => t.id === id)!;
    return {
      title: () => it().title, go: true, watch: () => [f],
      build: () => {
        const t = it();
        return col({ gap: 12 }, t.kind === "speed" ? card({}, speeds(t)) : col({ align: "center", pad: [0, 8] }, spot(ICON[t.kind], "accent", 84)),
          card({ gap: 2 }, fact(both("Where", "المكان"), t.place), fact(both("When", "الوقت"), dayAnd(t.at, s.clock.now)), fact(both("Car", "السيارة"), t.plate), !t.paid && fact(both("To pay", "المطلوب"), dinars(t.due))),
          t.paid ? row({ gap: 10, spread: "center", pad: [0, 8] }, icon("check", "good", 28), text(both("Paid", "مدفوعة"), { weight: 700, size: 22, ink: "good" }))
            : t.early > 0 && note(t.early === 1 ? both("A quarter off if you pay today", "خصم ربع المبلغ إن دفعت اليوم") : both(`A quarter off for ${daysText(t.early).en}`, `خصم ربع المبلغ لمدة ${daysText(t.early).ar}`), { side: "center" }));
      },
      // (paid: the next one to pay, or done)
      action: page => {
        const t = it(), next = f.tickets().find(x => !x.paid);
        if (t.paid) return next ? { label: both("Next fine", "المخالفة التالية"), on: () => { id = next.id; page.top(); page.refresh(); } } : { label: both("Done", "تم"), on: () => page.pop() };
        return { label: both(`Pay ${say(dinars(t.due))}`, `ادفع ${say(dinars(t.due))}`), on: () => { did(page, f.pay(id)); page.refresh(); } };
      },
    };
  };

  const finesTab = (page: Page): Node => {
    const l = f.tickets();
    if (!l.length) return empty("check", both("No fines. Drive safely", "لا مخالفات عليك. قُد بأمان"));
    return col({ gap: 12 },
      card({ align: "center", gap: 2 }, ...(f.total > 0 ? [note(both("To pay", "المطلوب")), text(dinars(f.total), { size: "large", weight: 700 })] : [icon("check", "good", 40), text(both("All paid", "كل شيء مدفوع"), { size: 22, weight: 700 })])),
      group(...l.map(t => line2(spot(ICON[t.kind], t.paid ? "soft" : "accent"), SHORT[t.kind], t.paid ? flag(both("Paid", "مدفوعة"), "good") : text(dinars(t.due), { weight: 650, lines: 1 }), t.place, false, { key: `ticket-${t.id}`, on: () => page.push(ticket(t.id)) }))));
  };
  const parkingTab = (page: Page): Node => {
    const l = f.parked(), { now } = s.clock;
    if (!l.length) return empty("car", both("None of your cars is parked where it's paid", "لا سيارة لك في موقف مدفوع"));
    return col({ gap: 12 }, ...l.map((p, i) => {
      const paid = p.until > now, cost = dinars(p.zone.rate * HOURS);
      return card({ gap: 12 }, row({ gap: 13 }, spot("car", paid ? "good" : "accent"), col({ grow: 1, gap: 1 }, text(p.name, { weight: 700, lines: 1 }), note(p.zone.name, { lines: 1 }))),
        text(paid ? both(`Paid till ${clock((p.until % DAY) / 60)}`, `مدفوع لغاية ${clock((p.until % DAY) / 60)}`) : both("Not paid", "غير مدفوع"), { weight: 650, ink: paid ? "good" : "bad" }),
        button(paid ? both(`Add ${HOURS} hours, ${cost}`, `زد ساعتين، ${cost}`) : both(`${HOURS} hours, ${cost}`, `ساعتان، ${cost}`), () => { did(page, f.park(p.car, HOURS)); page.refresh(); }, { key: `park-${p.car}`, first: i === 0, kind: paid ? "soft" : "main", name: both("Pay", "ادفع") }));
    }));
  };
  const papersTab = (page: Page): Node => {
    const l = f.papers();
    if (!l.length) return col({}, empty("car", both("No car of your own yet", "لا تملك سيارة بعد")), button(both("See cars for sale", "سيارات للبيع"), () => app.open("cars"), { key: "cars" }));
    return col({ gap: 12 }, ...l.map((p, i) => {
      const ink = p.days <= 0 ? "bad" : p.days <= 3 ? "warn" : "good";
      return card({ gap: 10 }, row({ gap: 10 }, col({ grow: 1, gap: 1 }, text(p.name, { weight: 700, lines: 1 }), note(p.plate, { lines: 1 }))),
        progress(p.days / YEAR, { ink }), text(p.days <= 0 ? both("Run out", "منتهي") : both(`${daysText(p.days).en} left`, `باقي ${daysText(p.days).ar}`), { size: "note", weight: 650, ink }),
        p.days <= YEAR / 2 ? button(both(`Renew, ${dinars(p.fils)}`, `جدّد، ${dinars(p.fils)}`), () => {
          const owed = f.total > 0;
          did(page, f.renew(p.car), owed ? { label: both("See the fines", "المخالفات"), on: () => { tab = 0; page.refresh(); } } : undefined);
          page.refresh();
        }, { key: `renew-${p.car}`, first: i === 0, name: both("Renew", "جدّد") }) : null);
    }), gap(2));
  };

  return {
    title: app.card.name, go: true, watch: () => [f, s.cars],
    tabs: page => ({ names: [both("Fines", "مخالفات"), both("Parking", "مواقف"), both("Papers", "الدفتر")], at: tab, go: i => { tab = i; page.refresh(); } }),
    shown: page => {
      const g = given();
      if (!g) return;
      if (g === "parking") tab = 1; else if (g === "papers" || papersOf(g)) tab = 2; else { const t = f.tickets().find(x => String(x.id) === g); if (t) page.push(ticket(t.id)); }
      page.refresh();
    },
    build: page => (tab === 0 ? finesTab : tab === 1 ? parkingTab : papersTab)(page),
    action: page => (tab === 0 && f.total > 0 ? { label: both("Pay all", "ادفع الكل"), on: () => { did(page, f.payAll()); page.refresh(); } } : null),
  };
});
