import type { Services } from "../../../../game/services/index";
import type { WinchTo } from "../../../../game/services/winch";
import { distanceText, join, minutesText, T } from "../../../../game/services/text";
import { app, appIcon, both, card, cell, col, dinars, empty, group, icon, note, text, type App, type PageDef } from "../../kit/index";
import { carPicture } from "../shared/carPicture";
import { streetsIn } from "../shared/country";
import { OnWay } from "../shared/onway";
import { withServices } from "../shared/ready";
import { big, fromNow, lately, ok, wont } from "../shared/say";

/**
 * Shilni, "pick me up": the recovery truck. One page: the car you were last in, what's the matter with
 * it, where it's to be taken and what that costs; Send. Then where the truck is.
 */
export default app((a: App) => withServices(a, s => home(a, s)));

function home(a: App, s: Services): PageDef {
  const { winch } = s;
  let to: WinchTo | null = null, news = fromNow(s), was = winch.state === "idle";
  void s.roads.load();
  const map = new OnWay(a, s, { icon: "tow", it: () => winch.truck, to: () => winch.car?.state ?? null });
  const chosen = () => { const c = winch.choices(); return c.find(x => x.to === to) ?? c[0]; };
  return {
    title: () => (winch.state === "idle" ? both("Need a hand?", "محتاج مساعدة؟") : winch.state === "coming" ? both("On its way", "في الطريق إليك") : both("Fetching your car", "جاري سحب سيارتك")),
    get fixed() { return winch.state !== "idle"; },
    // (nothing's the matter with it, or not any more: a press more than was meant doesn't send another)
    get go() { return winch.state !== "idle" || !!winch.car?.stuck; },
    watch: () => [winch, streetsIn(s)],
    shown: page => { s.notices.seen("winch"); map.start(page); },
    build: page => {
      const c = winch.car, idle = winch.state === "idle";
      if (idle !== was) { was = idle; page.top(); }
      if (winch.state !== "idle") return col({ grow: 1, gap: 14 }, map.node({ grow: 1 }),
        winch.state === "coming" ? big(minutesText(winch.minutes), both("The recovery truck", "ونش السحب")) : big(both("Nearly done", "شارفنا"), both("It's being put on its wheels, on the street", "ننزلها على الشارع")));
      if (!c) return empty("car", both("You haven't driven a car yet", "ما سقت أي سيارة بعد"));
      const mine = s.cars.mine().find(m => m.id === c.state.key), pick = chosen();
      return col({ gap: 14 }, /* (what's wrong is said on the car's own card) */ c.stuck ? null : lately(a, s, news),
        card({ gap: 4, align: "center" }, mine ? carPicture(page, mine.model, mine.variant, { h: 116, w: 232 }) : appIcon("tow", 84, { r: -20 }),
          text(mine?.name ?? both("The car you drove last", "آخر سيارة سقتها"), { ink: "soft", size: "note", side: "center", lines: 2 }),
          text(c.trouble, { size: "head", weight: 700, side: "center", ink: c.stuck ? "bad" : "ink" }),
          c.stuck ? note(join(distanceText(c.metres), T(" from you", " عنك")), { side: "center" }) : null),
        group(...winch.choices().map(o => cell(o.name, { key: `to-${o.to}`, first: !c.stuck && o.to === pick?.to, note: dinars(o.fils), end: o.to === pick?.to ? icon("check", "accent", 26) : col({ w: 26 }), on: () => { to = o.to; page.refresh(); } }))));
    },
    action: page => {
      if (winch.state !== "idle") return ok(a);
      const pick = winch.car ? chosen() : null;
      return pick ? { label: both(`Send · ${dinars(pick.fils)}`, `أرسل الونش · ${dinars(pick.fils)}`), on: () => { news = fromNow(s); const no = winch.send(pick.to); if (no) wont(page, no); } } : null;
    },
    also: page => (winch.state === "coming" ? { label: both("Cancel", "إلغاء"), on: () => page.ask({ title: both("Cancel the truck?", "إلغاء الونش؟"), note: both("You get all of it back", "يرجع لك المبلغ كاملاً"), yes: both("Cancel it", "إلغاء الونش"), bad: true, on: () => { news = fromNow(s); const no = winch.cancel(); if (no) wont(page, no); } }) } : null),
  };
}
