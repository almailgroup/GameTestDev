import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pocket } from "./helpers/apps";
import { fakePage } from "./helpers/phone";
import { setTongue } from "../src/engine/phone/kit/words";

beforeEach(() => { vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {}); const m = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }); });
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });

describe("food, coffee and the co-op, by a controller alone", () => {
  it("the usual: two presses from the home screen, on its way, handed over, and home", async () => {
    const p = await Pocket.out(), h = p.hand, had = p.fils;
    await p.launch("food");
    // (the highlight's on it already)
    expect(h.ui.page!.focused()!.key).toBe("usual");
    const { fils } = p.s.food.usual();
    await h.pad({ press: true }, 1);
    expect(p.s.food.state).toBe("making");
    expect(p.fils).toBe(had - fils);
    expect(p.says("Being prepared")).toBe(true);
    await p.time(400, () => p.s.food.state === "coming");
    expect(p.says("On its way")).toBe(true);
    await p.time(400, () => p.world.handing !== null);
    expect(p.says("Take the bag")).toBe(true);
    p.world.take();
    await h.run(0.6);
    expect(p.s.food.state).toBe("idle");
    expect(p.says("Enjoy!")).toBe(true);
    await h.pad({ back: true }, 1);
    expect(h.ui.front).toBe(null);
  });
  it("another shop: things put in, one taken out, ordered; called off in the kitchen for all of it", async () => {
    const p = await Pocket.out(), h = p.hand, had = p.fils, shop = p.s.food.list()[1]!.shop, [a, b] = shop.items;
    await p.launch("food");
    await h.reach(`shop-${shop.id}`);
    await h.reach(`item-${a!.id}`); await h.pad({ press: true }); await h.reach(`item-${b!.id}`);
    expect(p.s.food.count(a!.id)).toBe(2);
    await h.reach("action");
    expect(p.says("Your bag")).toBe(true);
    expect(h.ui.page!.focused()!.key).toBe("action");
    await h.reach("Less");
    expect(p.s.food.count(a!.id)).toBe(1);
    const { fils } = p.s.food.basket!;
    expect(fils).toBeGreaterThan(a!.fils + b!.fils);
    await h.reach("action");
    expect(p.s.food.state).toBe("making");
    expect(p.fils).toBe(had - fils);
    await h.reach("Cancel order"); await h.reach("Cancel order");
    expect(p.s.food.state).toBe("idle");
    expect(p.fils).toBe(had);
    expect(p.says("Order called off")).toBe(true);
  });
  it("once it's on the road only the delivery's kept, and it says so first", async () => {
    const p = await Pocket.out(), h = p.hand, had = p.fils, b = p.s.food.list()[0]!;
    await p.launch("food"); await h.pad({ press: true }, 1);
    await p.time(400, () => p.s.food.state === "coming");
    await h.reach("Cancel order");
    expect(p.says(/delivery is still paid/)).toBe(true);
    await h.reach("Cancel order");
    expect(p.fils).toBe(had - b.fee);
  });
  it("too little money: it says so, and what to do; nothing's taken", async () => {
    const p = await Pocket.out(), h = p.hand;
    h.ui.bank.state.balances.current = 100;
    await p.launch("food"); await h.pad({ press: true }, 1);
    expect(p.says("Not enough in your account")).toBe(true);
    expect(p.fils).toBe(100);
    await h.reach("Open my bank");
    await h.run(0.5);
    expect(h.ui.front).toBe("money");
  });
  it("coffee and the co-op are the same, wherever they are filed", async () => {
    for (const id of ["coffee", "grocery"] as const) {
      const p = await Pocket.out(), h = p.hand;
      await p.launch(id);
      await h.pad({ press: true }, 1);
      expect(p.s[id].state).toBe("making");
    }
  });
  it("in Arabic, by touch", async () => {
    const p = await Pocket.out(), h = p.hand;
    h.ui.settings.set("tongue", "ar"); await h.run(0.5);
    await h.press("icon-food");
    expect(p.says("جوعان؟")).toBe(true);
    const shop = p.s.food.list()[0]!.shop;
    await h.press(`shop-${shop.id}`); await h.press(`item-${shop.items[0]!.id}`); await h.press("action"); await h.press("action");
    expect(p.s.food.state).toBe("making");
    expect(p.says("قاعد يتجهز")).toBe(true);
  });
  it("opened before the game's ready: one moment, then it fills in by itself", async () => {
    const p = new Pocket(), h = p.hand;
    h.ui.wake(); await h.run(0.5); await h.pad({ press: true }, 1);
    await h.reach("icon-food"); await h.run(0.5);
    expect(p.says("One moment")).toBe(true);
    p.begin(); await h.run(0.6);
    expect(p.says("The usual")).toBe(true);
    await h.pad({ press: true }, 1);
    expect(p.s.food.state).toBe("making");
    expect(p.says("Being prepared")).toBe(true);
  });
  it("a still page draws nothing", async () => {
    const p = await Pocket.out(), h = p.hand;
    await p.launch("food"); await h.run(1.5);
    let drawn = 0;
    for (let i = 0; i < 40; i++) if (!h.still()) drawn++;
    expect(drawn).toBe(0);
  });
});
