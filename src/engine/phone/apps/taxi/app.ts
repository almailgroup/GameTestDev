import type { CabClass } from "../../../../game/services/taxi";
import type { Services } from "../../../../game/services/index";
import { distanceText, join, minutesText, T, type Text } from "../../../../game/services/text";
import { app, both, cell, col, dinars, gap, group, icon, note, spring, text, type App, type IconName, type Page, type PageDef } from "../../kit/index";
import { carPicture } from "../shared/carPicture";
import { streetsIn } from "../shared/country";
import { OnWay } from "../shared/onway";
import { placeIcon, shortName } from "../shared/places";
import { withServices } from "../shared/ready";
import { big, fromNow, lately, ok, wont } from "../shared/say";

/**
 * Yammak, "beside you": a taxi or a limousine.
 *  1  where to: the last place, the mark on the map, what's been kept, the sights; the areas. With one called: where it is, instead.
 *  2  a taxi or a limousine (the shoulder buttons), what it costs, call. Somewhere you've been: straight there.
 */
interface To { id?: string; name: Text; x: number; z: number }

/** (what comes: a plain white saloon; a big dark one: services/live/look.ts) */
const LOOK: Record<CabClass, [model: string, variant: number]> = { taxi: ["camry", 1], limo: ["maybach", 6] };

export default app((a: App) => withServices(a, s => pages(a, s)));

function pages(a: App, s: Services): PageDef {
  const { taxi, maps } = s;
  let news = fromNow(s), tab = 0;
  void s.roads.load();
  const map = new OnWay(a, s, { icon: "taxi", it: () => taxi.car });
  const trip = new OnWay(a, s, { icon: "taxi", it: () => taxi.car, to: () => taxi.ride, way: () => taxi.way, aboard: () => true });

  /** `on`: a place that's chosen */
  function places(on: (p: To) => void): ReturnType<typeof col> {
    let any = false;
    const you = s.world.you(), row = (p: To, i: IconName) => { const first = !any, m = Math.hypot(p.x - you.x, p.z - you.z); any = true; return cell(shortName(p.name), { key: `to-${p.id ?? i}`, first, lead: icon(i, "accent"), note: distanceText(m * 1.3), more: true, on: () => on(p) }); };
    if (tab) return group(...maps.areas(24).map(r => row(r.place, "home")));
    const m = maps.going, id = a.load<string>("last", ""), last = id ? s.places.get(id) : null, far = (p: To) => Math.hypot(p.x - you.x, p.z - you.z) > 150, saved = maps.saved().filter(r => far(r.place) && r.place.id !== id);
    const mine = [last && far(last) ? row(last, "clock") : null, m && far({ ...m, name: T("", "") }) ? row({ x: m.x, z: m.z, name: T(m.name, m.name), id: "mark" }, "pin") : null, ...saved.map(r => row(r.place, "star"))].filter(Boolean);
    return col({ gap: 14 }, mine.length ? group(...mine) : null, group(...maps.landmarks(16).filter(r => far(r.place) && r.place.id !== id).map(r => row(r.place, placeIcon(r.place)))));
  }
  const tabs = (page: Page) => ({ names: [both("Places", "أماكن"), both("Areas", "مناطق")], at: tab, go: (i: number) => { tab = i; page.refresh(); } });

  const idle = () => taxi.state === "idle";
  const home: PageDef = {
    title: () => (idle() ? both("Where to?", "إلى أين؟") : taxi.state === "riding" ? join(T("To ", "إلى "), T(taxi.ride!.en, taxi.ride!.ar)) : taxi.state === "here" ? both("Your taxi's here", "وصل التاكسي") : both("On its way", "في الطريق إليك")),
    get fixed() { return !idle(); },
    get tabs() { return idle() ? tabs : undefined; },
    get go() { return !idle(); },
    watch: () => [taxi, maps, streetsIn(s)],
    shown: page => { s.notices.seen("taxi"); (taxi.state === "riding" ? trip : map).start(page); was = taxi.state; },
    build: page => {
      // (got in, or out: the other map from here)
      if (taxi.state !== was) { if (taxi.state === "idle") page.top(); was = taxi.state; (was === "riding" ? trip : map).start(page); }
      return idle() ? col({ gap: 14 }, lately(a, s, news, "car"), places(p => page.push(call(p)))) : taxi.state === "riding" ? riding(page) : coming();
    },
    action: page => {
      switch (taxi.state) {
        case "coming": case "riding": return ok(a);
        case "here": return { label: both("Get in", "اركب"), on: () => { const no = taxi.board(); if (no) wont(page, no); } };
        default: return null;
      }
    },
    also: page => (idle() ? null : taxi.state === "riding" ? { label: both("Skip the ride", "تخطَّ المشوار"), on: () => { news = fromNow(s); const no = taxi.skip(); if (no) wont(page, no); } }
      : { label: both("Cancel taxi", "إلغاء التاكسي"), on: () => page.ask({ title: both("Cancel this taxi?", "إلغاء هذا التاكسي؟"), note: both("You get all of it back", "يرجع لك المبلغ كاملاً"), yes: both("Cancel taxi", "إلغاء التاكسي"), bad: true, on: () => { news = fromNow(s); taxi.cancel(); } }) }),
  };
  let was = taxi.state;

  function coming(): ReturnType<typeof col> {
    const r = taxi.ride!, here = taxi.state === "here";
    return col({ grow: 1, gap: 14 }, map.node({ grow: 1 }),
      big(here ? both("By the kerb", "عند الرصيف") : minutesText(taxi.minutes), here ? both("Get in the back", "اركب من الخلف") : r.cls === "limo" ? both("A limousine", "ليموزين") : both("A taxi", "تاكسي"), dinars(r.fils)),
      note(both(`To ${r.en}`, `إلى ${r.ar}`), { lines: 2 }));
  }
  function riding(page: Page): ReturnType<typeof col> {
    return col({ grow: 1, gap: 12 }, trip.node({ grow: 1 }), big(minutesText(taxi.minutes), both("to go", "باقي"), dinars(taxi.ride!.fils)),
      group(cell(both("Go somewhere else", "غيّر الوجهة"), { lead: "swap", more: true, on: () => page.push(change) }),
        cell(both("Get out here", "أنزلني هنا"), { lead: "close", on: () => page.ask({ title: both("Get out here?", "تنزل هنا؟"), note: both("What isn't driven is given back", "يرجع لك باقي المبلغ"), yes: both("Get out", "أنزلني"), bad: true, on: () => { news = fromNow(s); taxi.getOut(); } }) })));
  }

  const change: PageDef = {
    title: both("Where instead?", "إلى أين بدلاً؟"),
    tabs,
    build: page => places(p => {
      const far = s.roads.far(taxi.car ?? s.world.you(), p, s.clock.hour);
      page.ask({ title: p.name, note: join(distanceText(far.metres), " · ", minutesText(far.secs / 60)), yes: both("Go there instead", "اذهب إلى هناك"), on: () => { const no = taxi.change(p); if (no) wont(page, no); else page.first(); } });
    }),
  };

  function call(p: To): PageDef {
    let cls: CabClass = a.load<string>("class", "taxi") === "limo" ? "limo" : "taxi";
    const quote = () => taxi.quote(p).find(q => q.cls === cls)!, been = !!p.id && maps.hasBeen(p.id);
    const keep = () => { if (p.id && p.id !== "mark") a.save("last", p.id); a.save("class", cls); news = fromNow(s); };
    return {
      title: p.name, fixed: true, go: true, watch: () => [streetsIn(s)],
      tabs: page => ({ names: [both("Taxi", "تاكسي"), both("Limousine", "ليموزين")], at: cls === "taxi" ? 0 : 1, go: i => { cls = i ? "limo" : "taxi"; page.refresh(); } }),
      build: page => {
        const q = quote();
        return col({ grow: 1, align: "center", gap: 6 }, spring(), carPicture(page, ...LOOK[cls], { h: 130, w: 260 }), gap(12),
          text(dinars(q.fils), { size: "large", weight: 700, side: "center" }), text(join(distanceText(q.metres), " · ", minutesText(q.minutes)), { ink: "soft", side: "center" }),
          spring(), been ? note(both("You've been there before: go straight away, without the ride", "زرته من قبل: توصل على طول بدون المشوار"), { side: "center" }) : note(both("Paid when you call. Cancel any time before you get in", "تدفع عند الطلب. تقدر تلغي قبل ما تركب"), { side: "center" }));
      },
      action: page => ({ label: cls === "taxi" ? both("Call a taxi", "اطلب تاكسي") : both("Call a limousine", "اطلب ليموزين"), on: () => { keep(); const no = taxi.call(p, cls); if (no) wont(page, no); else page.first(); } }),
      also: page => (been ? { label: both("Skip there", "وصّلني فوراً"), on: () => { keep(); const no = taxi.travel(p, cls); if (no) wont(page, no); else page.first(); } } : null),
    };
  }
  // (opened from the maps with somewhere to go)
  const given = a.given as Partial<To> | undefined;
  if (given && typeof given === "object" && given.name && given.x !== undefined && given.z !== undefined && idle()) { const shown = home.shown!; let once = true; home.shown = page => { shown(page); if (once) { once = false; page.push(call(given as To)); } }; }
  return home;
}
