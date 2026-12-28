import { dayRate } from "../../../../game/services/carMarket";
import type { CarCard, MyCar } from "../../../../game/services/cars";
import type { Services } from "../../../../game/services/index";
import { minutesText } from "../../../../game/services/text";
import { app, both, cell, col, dinars, empty, gap, group, note, row, stepper, text, type App, type Node, type Page, type PageDef, type Words } from "../../kit/index";
import { carPicture } from "../shared/carPicture";
import { streetsIn } from "../shared/country";
import { OnWay } from "../shared/onway";
import { withServices } from "../shared/ready";
import { big, fromNow, lately, ok, wont } from "../shared/say";

/**
 * Dabal, "double" (what a four-wheel drive's called): cars.
 *  1  Mine, Buy, Rent (the shoulder buttons): each car with its picture
 *  2  one car: larger, a few facts, one button: bring it, buy it, hire it
 */
export default app((a: App) => withServices(a, s => pages(a, s)));

const DAY = 1440;

function pages(a: App, s: Services): PageDef {
  const { cars } = s;
  let tab = cars.mine().length ? 0 : 1, news = fromNow(s);
  void s.roads.load();
  const map = new OnWay(a, s, { icon: "jeep", it: () => cars.coming?.at ?? null });
  /** a hired one's days left */
  const left = (due: number) => { const n = Math.max(0, Math.ceil((due - s.clock.now) / DAY)); return n <= 1 ? both("Due back today", "ترجع اليوم") : both(`${n} days left`, n === 2 ? "باقي يومان" : n <= 10 ? `باقي ${n} أيام` : `باقي ${n} يوماً`); };

  const tile = (page: Page, c: CarCard, end: Node | null, under: Words | null, first: boolean, on: () => void) => col({ first, bg: "card", r: 20, pad: [10, 14, 14, 14], gap: 2, on, name: c.name, key: `car-${c.id}` },
    carPicture(page, c.model, c.variant, { h: 118 }), text(c.name, { weight: 650, lines: 2 }), end, under !== null && note(under, { lines: 1 }));

  const home: PageDef = {
    title: both("Cars", "السيارات"),
    tabs: page => ({ names: [both("Mine", "سياراتي"), both("Buy", "شراء"), both("Rent", "تأجير")], at: tab, go: i => { tab = i; page.refresh(); } }),
    watch: () => [cars],
    shown: page => { s.notices.seen("cars"); page.refresh(); },
    build: page => {
      if (!tab) {
        const mine = cars.mine();
        if (!mine.length) return col({}, lately(a, s, news), empty("car", both("No car of your own yet", "ما عندك سيارة بعد")));
        return col({ gap: 12 }, lately(a, s, news), ...mine.map((c, i) => tile(page, c, null, c.coming ? both("On its way to you", "في الطريق إليك") : c.where, !i, () => page.push(own(c.id)))));
      }
      const list = tab === 1 ? cars.buyable() : cars.rentable();
      return col({ gap: 12 }, ...list.map((c, i) => tile(page, c, text(tab === 1 ? dinars(c.fils) : both(`${dinars(c.fils)} a day`, `${dinars(c.fils)} باليوم`), { weight: 700, ink: "accent", size: tab === 1 ? 18 : 17, lines: 1 }), null, !i, () => page.push(tab === 1 ? sale(c) : hire(c)))));
    },
    action: page => (!tab && !cars.mine().length ? { label: both("See cars for sale", "سيارات للبيع"), on: () => { tab = 1; page.refresh(); } } : null),
  };

  /** what every car's own page begins with */
  const top = (page: Page, c: CarCard) => col({ gap: 4 }, carPicture(page, c.model, c.variant, { h: 140 }), text(c.name, { size: "head", weight: 700, lines: 2 }), note(c.facts, { lines: 2 }));

  const sale = (c: CarCard): PageDef => ({
    title: both("For sale", "للبيع"), go: true,
    build: page => col({ gap: 14 }, top(page, c), text(dinars(c.fils), { size: "large", weight: 700 }), note(both("It's brought to you, free", "توصلك مجاناً"))),
    action: page => ({ label: both("Buy it", "اشترِها"), on: () => page.ask({ title: both(`Buy it for ${dinars(c.fils)}?`, `تشتريها بـ ${dinars(c.fils)}؟`), yes: both("Buy it", "اشترِها"), on: () => got(page, cars.buy(c.id)) }) }),
  });
  function hire(c: CarCard): PageDef {
    let days = 1;
    return {
      title: both("For rent", "للتأجير"), go: true,
      build: page => col({ gap: 14 }, top(page, c), row({ spread: "between" }, text(both("Days", "عدد الأيام"), { weight: 650 }), stepper(days, v => { days = v; page.refresh(); }, { min: 1, max: 7 })), note(both(`${dinars(c.fils)} a day. It's brought to you`, `${dinars(c.fils)} باليوم. توصلك لمكانك`))),
      action: page => ({ label: both(`Rent · ${dinars(c.fils * days)}`, `استأجر · ${dinars(c.fils * days)}`), on: () => got(page, cars.rent(c.id, days)) }),
    };
  }
  function got(page: Page, no: ReturnType<typeof cars.buy>): void {
    if (no) { wont(page, no); return; }
    news = fromNow(s); tab = 0; page.first();
  }

  /** one of yours: bring it; or where it is, when it's coming */
  function own(id: string): PageDef {
    const here = (): MyCar | undefined => cars.mine().find(c => c.id === id);
    const coming = () => cars.coming?.id === id;
    return {
      title: () => { const c = here(); return !c ? both("Gone", "راحت") : coming() ? both("On its way", "في الطريق إليك") : c.hired ? left(c.due) : both("Your car", "سيارتك"); },
      get fixed() { return coming(); },
      go: true, watch: () => [cars, streetsIn(s)], shown: page => map.start(page),
      build: page => {
        const c = here();
        if (!c) return empty("car", both("This car isn't with you any more", "هذه السيارة لم تعد عندك"));
        if (coming()) return col({ grow: 1, gap: 14 }, map.node({ grow: 1 }), big(minutesText(cars.coming!.minutes), c.name));
        return col({ gap: 14 }, top(page, c), row({ gap: 10, spread: "between" }, note(c.where, { grow: 1, lines: 2 }), text(c.plate, { size: "note", weight: 700, lines: 1 })), gap(0),
          group(near(c) ? null : cell(both("Show on the map", "على الخريطة"), { lead: "pin", more: true, on: () => a.open("maps", { name: c.name, x: c.spot.x, z: c.spot.z }) }),
            c.hired ? cell(both("Keep it another day", "مدد يوماً"), { lead: "clock", end: dinars(dayRate(c.model)), on: () => { const no = cars.extend(id); if (no) wont(page, no); } }) : null,
            c.hired ? cell(both("Give it back", "أرجعها"), { lead: "swap", on: () => page.ask({ title: both("Give it back now?", "ترجعها الآن؟"), note: both("The days left aren't refunded", "الأيام الباقية ما ترجع فلوسها"), yes: both("Give it back", "أرجعها"), bad: true, on: () => leave(page, cars.giveBack(id)) }) })
              : cell(both("Sell it", "بعها"), { lead: "bank", end: dinars(cars.offer(id)), on: () => page.ask({ title: both(`Sell it for ${dinars(cars.offer(id))}?`, `تبيعها بـ ${dinars(cars.offer(id))}؟`), note: c.name, yes: both("Sell it", "بعها"), bad: true, on: () => leave(page, cars.sell(id)) }) })));
      },
      action: page => {
        const c = here();
        if (!c) return { label: both("Back to my cars", "رجوع إلى سياراتي"), on: () => page.first() };
        if (coming()) return ok(a);
        if (near(c)) return { label: both("Show me where", "دلّني عليها"), on: () => { s.maps.go({ ...c.spot, name: c.name }); page.sheet({ title: both("It's close by", "قريبة منك"), build: () => note(both("Follow the line on your map", "اتبع الخط على الخريطة"), { size: "body" }) }); } };
        return { label: both(`Bring it · ${dinars(cars.bringFee(id))}`, `وصّلوها لي · ${dinars(cars.bringFee(id))}`), on: () => { const no = cars.bring(id); if (no) wont(page, no); } };
      },
      also: page => (coming() ? { label: both("Stop it", "أوقف التوصيل"), on: () => page.ask({ title: both("Stop bringing it?", "إيقاف التوصيل؟"), note: both("It stays where it was", "تبقى في مكانها"), yes: both("Stop it", "أوقف التوصيل"), bad: true, on: () => cars.cancelBring() }) } : null),
    };
  }
  const near = (c: MyCar) => c.metres < 140;
  const leave = (page: Page, no: ReturnType<typeof cars.sell>) => { if (no) { wont(page, no); return; } news = fromNow(s); page.first(); };

  // (opened from what was told of one: that car)
  if (typeof a.given === "string" && cars.car(a.given)) { const id = a.given, shown = home.shown!; let once = true; tab = 0; home.shown = page => { shown(page); if (once) { once = false; page.push(own(id)); } }; }
  return home;
}
