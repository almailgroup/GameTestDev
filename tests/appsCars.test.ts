import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pocket } from "./helpers/apps";
import { fakePage } from "./helpers/phone";
import { setTongue } from "../src/engine/phone/kit/words";

beforeEach(() => { vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {}); const m = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }); });
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });

describe("cars, by a controller alone", () => {
  it("one bought, brought, found again among mine, and sold", async () => {
    const p = await Pocket.out(), h = p.hand;
    h.ui.bank.state.balances.current = 60_000_000;
    const had = p.fils, c = p.s.cars.buyable()[0]!;
    await p.launch("cars");
    await h.reach(`car-${c.id}`);
    await h.pad({ press: true }, 0.8);
    await h.reach("Buy it");
    const mine = p.s.cars.mine()[0]!;
    expect(mine.model).toBe(c.model);
    expect(p.fils).toBe(had - c.fils);
    expect(p.says("On its way to you")).toBe(true);
    await h.reach(`car-${mine.id}`);
    expect(p.says("Stop it")).toBe(true);
    await p.time(300, () => !p.s.cars.coming);
    expect(p.world.own.has(mine.id)).toBe(true);
    expect(p.says("Show me where")).toBe(true);
    await h.reach("Sell it");
    const offer = p.s.cars.offer(mine.id), before = p.fils;
    await h.reach("Sell it");
    expect(p.s.cars.mine().length).toBe(0);
    expect(p.fils).toBe(before + offer);
    expect(p.says("No car of your own yet")).toBe(true);
    await h.pad({ back: true }, 1);
    expect(h.ui.front).toBe(null);
  });
  it("one hired for three days, kept a day more, given back", async () => {
    const p = await Pocket.out(), h = p.hand, had = p.fils, c = p.s.cars.rentable()[0]!;
    await p.launch("cars"); await h.pad({ tab: 1 });
    await h.reach(`car-${c.id}`);
    await h.reach("More"); await h.reach("More");
    await h.reach("action");
    const mine = p.s.cars.mine()[0]!;
    expect(mine.hired).toBe(true);
    expect(p.fils).toBe(had - c.fils * 3);
    await p.time(300, () => !p.s.cars.coming);
    await h.reach(`car-${mine.id}`);
    await h.reach("Keep it another day");
    expect(p.fils).toBe(had - c.fils * 4);
    await h.reach("Give it back"); await h.reach("Give it back");
    expect(p.s.cars.mine().length).toBe(0);
  });
  it("one left far off is brought for a small price; too little money says so", async () => {
    const p = await Pocket.out(), h = p.hand, c = p.s.cars.rentable()[0]!;
    expect(p.s.cars.rent(c.id)).toBe(null);
    await p.time(300, () => !p.s.cars.coming);
    p.world.me.x += 5000; await p.time(3);
    const mine = p.s.cars.mine()[0]!, had = p.fils, fee = p.s.cars.bringFee(mine.id);
    await p.launch("cars"); await h.reach(`car-${mine.id}`); await h.pad({ press: true }, 1);
    expect(p.s.cars.coming?.id).toBe(mine.id);
    expect(p.fils).toBe(had - fee);
    await h.reach("Stop it"); await h.reach("Stop it");
    expect(p.fils).toBe(had);
    h.ui.bank.state.balances.current = 1;
    await h.reach("action");
    expect(p.says("Not enough in your account")).toBe(true);
  });
  it("what's told of one opens it; in Arabic, by touch", async () => {
    const p = await Pocket.out(), h = p.hand;
    h.ui.settings.set("tongue", "ar"); await h.run(0.5);
    await h.press("icon-cars"); await h.press("تأجير").catch(() => h.press("Rent"));
    const c = p.s.cars.rentable()[1]!;
    await h.press(`car-${c.id}`); await h.press("action");
    const mine = p.s.cars.mine()[0]!;
    expect(mine.model).toBe(c.model);
    h.ui.open("cars", mine.id); await h.run(1);
    expect(p.says("أوقف التوصيل")).toBe(true);
  });
});
