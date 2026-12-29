import type { Services } from "../../../../game/services/index";
import type { Delivery, Line } from "../../../../game/services/delivery";
import type { ShopDef } from "../../../../game/services/shops";
import { distanceText, join, minutesText } from "../../../../game/services/text";
import { app, both, button, card, cell, col, dinars, gap, group, icon, money, note, row, stepper, text, theme, type App, type Node, type Page, type PageDef, type Words } from "../../kit/index";
import { streetsIn } from "./country";
import { OnWay } from "./onway";
import { withServices } from "./ready";
import { big, fromNow, lately, ok, wont } from "./say";

/**
 * Something brought to you: the same pages for meals, for coffee and for the co-op.
 *  1  the usual, one press away; the shops, nearest first. With an order out: where it is, instead.
 *  2  a shop's menu: each press is one more
 *  3  the bag: fewer, more, what it comes to, order
 */
export interface Kind { which: "food" | "coffee" | "grocery"; title: Words; shops: Words; add: Words }

export const orderApp = (k: Kind) => app((a: App) => withServices(a, s => pages(a, s, s[k.which], k)));

function pages(a: App, s: Services, d: Delivery, k: Kind): PageDef {
  let news = fromNow(s), was = d.state === "idle";
  const map = new OnWay(a, s, { icon: "rider", it: () => d.rider ?? (d.now ? d.now.from : null) });
  const order = (page: Page, no: ReturnType<Delivery["order"]>) => { if (no) { wont(page, no); return; } news = fromNow(s); page.first(); page.refresh(); };

  const home: PageDef = {
    title: () => (d.state === "idle" ? k.title : d.text),
    get fixed() { return d.state !== "idle"; },
    get go() { return d.state !== "idle"; },
    watch: () => [d, streetsIn(s)],
    shown: page => { s.notices.seen(k.which); map.start(page); },
    build: page => { const idle = d.state === "idle"; if (idle !== was) { was = idle; page.top(); } return idle ? choose(page) : onWay(); },
    action: () => (d.state === "idle" ? null : ok(a)),
    also: page => (d.state === "making" || d.state === "coming" ? { label: both("Cancel order", "إلغاء الطلب"), on: () => {
      const o = d.now!, back = d.state === "making" ? o.fils : null;
      page.ask({ title: both("Cancel this order?", "إلغاء هذا الطلب؟"), note: back === null ? both("It's on the road: the delivery is still paid", "صار في الطريق: رسوم التوصيل لا ترجع") : both(`You get back ${dinars(back)}`, `يرجع لك ${money(back)} د.ك`), yes: both("Cancel order", "إلغاء الطلب"), bad: true, on: () => { const no = d.cancel(); if (no) wont(page, no); } });
    } } : null),
  };

  function choose(page: Page): Node {
    const u = d.usual(), near = d.list(), told = lately(a, s, news);
    return col({ gap: 14 },
      told,
      card({ gap: 4 },
        row({ gap: 8 }, icon("star", "accent", 20), note(both("The usual", "طلبي المعتاد"), { weight: 650, ink: "accent" })),
        text(u.text, { size: "head", weight: 700, lines: 2 }), note(u.shop.name, { lines: 2 }), gap(6),
        button(both(`Order · ${dinars(u.fils)}`, `اطلب · ${dinars(u.fils)}`), () => order(page, d.orderUsual()), { key: "usual", name: both("Order the usual", "اطلب المعتاد"), /* (just had one: a press more than was meant isn't another) */ first: !told })),
      text(k.shops, { weight: 700, size: 20, pad: [4, 4, 0, 4] }),
      group(...near.map((b, i) => cell(b.shop.name, { key: `shop-${b.shop.id}`, first: !!told && !i, lead: icon("bag", "accent"), note: join(distanceText(b.metres), " · ", minutesText(minutes(b.metres))), more: true, on: () => page.push(menu(b.shop)) }))));
  }
  /** (as the service reckons it) */
  const minutes = (m: number) => 1 + Math.min(100, m * 1.3 / 11) / 60;

  function onWay(): Node {
    const o = d.now!, here = d.state === "here", m = d.minutes;
    return col({ grow: 1, gap: 14 }, map.node({ grow: 1 }),
      big(here ? both("Take the bag", "استلم الطلب") : minutesText(m), here ? both("The rider's right by you", "المندوب عندك") : o.shop?.name),
      progressOf(d.state === "making" ? 0 : here ? 2 : 1),
      row({ gap: 10, spread: "between" }, note(say(o.lines), { grow: 1, lines: 2 }), text(dinars(o.fils), { weight: 700, lines: 1 })), here ? gap(2) : null);
  }
  const say = (l: Line[]) => (l.length ? join(...l.flatMap((x, i) => [i ? both(", ", "، ") : "", x.n > 1 ? `${x.n} × ` : "", x.item.name])) : both("Your order", "طلبك"));

  function menu(shop: ShopDef): PageDef {
    return {
      title: shop.name, watch: () => [d],
      build: page => col({ gap: 12 }, note(shop.line, { pad: [0, 4] }),
        group(...shop.items.map(i => { const n = d.basket?.shop.id === shop.id ? d.count(i.id) : 0; return cell(i.name, {
          key: `item-${i.id}`, note: dinars(i.fils), on: () => { const no = d.add(shop.id, i.id); if (no) wont(page, no); },
          end: n ? col({ w: 34, h: 34, r: 17, bg: "accent", align: "center", spread: "center" }, text(String(n), { weight: 700, ink: theme.on })) : icon("plus", "accent", 26),
        }); }))),
      action: page => { const b = d.basket; return b?.shop.id === shop.id ? { label: both(`See the bag · ${dinars(b.items)}`, `السلة · ${dinars(b.items)}`), on: () => page.push(bag(shop)) } : { label: k.add, off: true, on: () => {} }; },
    };
  }

  function bag(shop: ShopDef): PageDef {
    return {
      title: both("Your bag", "السلة"), watch: () => [d], go: true,
      build: page => {
        const b = d.basket;
        if (!b) return col({ pad: [0, 60], align: "center" }, icon("bag", "faint", 52), gap(12), text(both("The bag's empty", "السلة فاضية"), { ink: "soft" }));
        return col({ gap: 14 },
          group(...b.lines.map(l => row({ pad: [14, 11], gap: 10 }, col({ grow: 1, gap: 1 }, text(l.item.name, { weight: 600, lines: 2 }), note(dinars(l.item.fils * l.n))),
            stepper(l.n, v => { if (v > l.n) { const no = d.add(shop.id, l.item.id); if (no) wont(page, no); } else d.less(l.item.id); })))),
          card({ gap: 6 }, line(both("Delivery", "التوصيل"), dinars(b.fee)), line(both("Total", "المجموع"), dinars(b.fils), true)));
      },
      action: page => { const b = d.basket; return b ? { label: both("Order now", "اطلب الآن"), on: () => order(page, d.order()) } : { label: both("Back to the menu", "رجوع إلى القائمة"), on: () => page.pop() }; },
    };
  }
  const line = (w: Words, end: Words, strong = false) => row({ spread: "between", gap: 10 }, text(w, { size: strong ? "body" : "note", weight: strong ? 700 : 500, ink: strong ? "ink" : "soft" }), text(end, { size: strong ? "body" : "note", weight: 700, lines: 1 }));
  return home;
}

/** three steps, as a bar in three pieces: being made, on the road, here */
export function progressOf(at: number, of = 3): Node {
  return row({ gap: 6 }, ...Array.from({ length: of }, (_, i) => col({ grow: 1, h: 7, r: 3.5, bg: i <= at ? "accent" : "well" })));
}
