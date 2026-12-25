import { describe, expect, it } from "vitest";
import { Hand } from "./helpers/phone";
import { app, appCard, both, cell, col, group, money, note, row, spot, steps, stepper, text, type App, type PageDef, type Words } from "../src/engine/phone/kit/index";

/** The small app KIT.md shows, whole: a coffee shop. It's here so that what the paper says stays true. */
const card = appCard({ id: "tryout", name: both("Tryout", "تجربة"), icon: "glass", group: "food", accent: "#8a5a3b" });

/** what the game would give it (`phone.ui.give("tryout", service)`): `version` grows as it changes */
class Shop {
  version = 0;
  readonly menu: { name: Words; fils: number }[] = [{ name: both("Karak", "كرك"), fils: 350 }, { name: both("Latte", "لاتيه"), fils: 1250 }, { name: both("Water", "ماء"), fils: 100 }];
  /** 0 nothing ordered, 1 being made, 2 on its way, 3 here */
  at = 0;
  usual = 0;
  order(i: number, n: number): Words | null { if (n > 5) return both("Five at most", "خمسة كحد أقصى"); this.usual = i; this.at = 1; this.version++; return null; }
  on_(): void { this.at++; this.version++; }
}

const code = app((app: App) => {
  const shop = app.use<Shop>("tryout");
  const order = (page: Parameters<PageDef["build"]>[0], i: number, n: number) => { const no = shop.order(i, n); if (no) page.ask({ title: no, yes: both("OK", "حسنًا"), on: () => {} }); else page.push(way); };

  const menu: PageDef = {
    title: card.name,
    build: page => group(...shop.menu.map((m, i) => cell(m.name, { lead: spot("bag"), end: money(m.fils), more: true, on: () => page.push(item(i)) }))),
    action: page => ({ label: both("The usual", "المعتاد"), on: () => order(page, shop.usual, 1) }),
  };
  function item(i: number): PageDef {
    let n = 1;
    const m = shop.menu[i]!;
    return {
      title: m.name,
      build: page => col({ gap: 14 }, row({ spread: "between" }, text(both("How many?", "كم؟"), { weight: 650 }), stepper(n, v => { n = v; page.refresh(); }, { min: 1, max: 9 })), note(both(`KD ${money(m.fils * n)}`, `${money(m.fils * n)} د.ك`))),
      action: page => ({ label: both("Order", "اطلب"), on: () => order(page, i, n) }),
      also: () => ({ label: both("Usual", "المعتاد"), on: () => { shop.usual = i; } }),
    };
  }
  const way: PageDef = {
    title: both("Your order", "طلبك"), watch: () => [shop], back: page => { page.first(); return true; },
    build: () => steps([both("Being made", "قيد التحضير"), both("On its way", "في الطريق"), both("Here", "وصل")], shop.at - 1),
  };
  return menu;
});

const opened = async (): Promise<[Hand, Shop]> => {
  const h = new Hand(), shop = new Shop();
  h.ui.give("tryout", shop);
  h.ui.install({ card, load: async () => code });
  h.ui.wake(); h.ui.unlock(); await h.run(1);
  h.ui.open("tryout"); await h.there();
  return [h, shop];
};

describe("an app made with the kit", () => {
  it("is worked by the controller: a page, a number, an order, and what it shows follows the game", async () => {
    const [h, shop] = await opened();
    await h.reach("Latte");
    await h.reach("More");
    expect(h.said()).toContain("KD 2.500");
    await h.pad({ extra: true });
    expect(shop.usual).toBe(1);
    await h.reach("action");
    expect(shop.at).toBe(1);
    expect(h.said()).toContain("Being made");
    // (still: nothing's drawn till the shop changes)
    await h.run(6);
    const was = h.ui.page!.tree();
    await h.run(0.5);
    expect(h.ui.page!.tree()).toBe(was);
    shop.on_(); await h.run(0.2);
    expect(h.ui.page!.tree()).not.toBe(was);
    await h.pad({ back: true }, 1);
    expect(h.said()).toContain("Tryout");
  });
  it("and by touch, and in Arabic; and why not is said in a sheet", async () => {
    const [h, shop] = await opened();
    h.ui.settings.set("tongue", "ar"); await h.run(0.3);
    expect(h.said()).toContain("كرك");
    await h.press("Karak");
    for (let i = 0; i < 5; i++) await h.press("More");
    await h.press("action");
    expect(shop.at).toBe(0);
    expect(h.said()).toContain("خمسة كحد أقصى");
    await h.press("OK");
    expect(h.said()).not.toContain("خمسة كحد أقصى");
    h.ui.settings.set("tongue", "en");
  });
});
