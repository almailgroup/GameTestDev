import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pocket } from "./helpers/apps";
import { fakePage } from "./helpers/phone";
import { setTongue } from "../src/engine/phone/kit/words";

beforeEach(() => { vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {}); const m = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }); });
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });

describe("the bank with the services", () => {
  it("shows what the other apps took and gave back, and a fine", async () => {
    const p = await Pocket.out(), h = p.hand;
    p.s.food.orderUsual(); p.s.food.cancel();
    p.s.money.charge("fine:9001", { en: "Speeding, Gulf Road", ar: "سرعة، شارع الخليج" }, 20_000);
    const shop = p.s.food.usual().shop.name;
    await p.launch("money");
    expect(p.says(shop.en)).toBe(true);
    expect(p.says(`Refund: ${shop.en}`)).toBe(true);
    expect(p.says("Speeding, Gulf Road")).toBe(true);
    h.ui.settings.set("tongue", "ar"); await h.run(0.6);
    expect(p.says(`استرجاع: ${shop.ar}`)).toBe(true);
    expect(p.says("سرعة، شارع الخليج")).toBe(true);
    // (and nothing on it in English)
    expect(h.said().filter(s => /[A-Za-z]{3}/.test(s))).toEqual([]);
  });
  it("money sent to somebody in the phone goes through the services, and they say thank you", async () => {
    const p = await Pocket.out(), h = p.hand, had = p.fils, thanked = vi.fn(p.s.money.onSent!);
    p.s.money.onSent = thanked;
    await p.launch("money"); await h.reach("action"); await h.reach("to-photographer");
    for (let i = 0; i < 3; i++) await h.reach("One more");
    await h.reach("action");
    expect(p.says("Sent to Ali")).toBe(true);
    expect(p.fils).toBe(had - 3000);
    expect(thanked).toHaveBeenCalledWith("photographer", 3000);
    await h.reach("action");
    h.ui.settings.set("tongue", "ar"); await h.run(0.6);
    expect(p.says("تحويل إلى علي")).toBe(true);
  });
  it("something paid while it's open is there by itself", async () => {
    const p = await Pocket.out(), h = p.hand;
    await p.launch("money"); await h.run(1);
    p.s.taxi.call({ x: 4000, z: 0, name: { en: "Hawally", ar: "حولي" } }); await h.run(0.5);
    expect(p.says("Taxi")).toBe(true);
  });
});
