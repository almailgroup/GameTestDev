import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTongue } from "../src/engine/phone/kit/words";
import { fresh, Live } from "./helpers/services";

beforeEach(() => fresh());
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });
const flash = (h: Live, speed = 142) => h.s.fines.flashed({ speed, limit: 100, kwd: 30, road: { en: "Fahaheel Expressway", ar: "طريق الفحيحيل السريع" }, plate: "12 / 34567" });
/** a car of theirs */
const car = (h: Live) => { h.ui.bank.state.balances.current = 9_000_000_000; const l = h.s.cars.buyable()[2]!; expect(h.s.cars.buy(l.id)).toBeNull(); return h.s.fines.papers()[0]!; };

describe("fines, by a controller alone", () => {
  it("one fine, looked at and paid; the rest paid at once with A", async () => {
    const h = new Live(); flash(h, 160); flash(h, 121); h.s.clock.skip(1); flash(h); await h.pass(0.5);
    expect(h.ui.count_("fines")).toBe(3);
    await h.open("fines");
    expect(h.ui.count_("fines")).toBe(0);
    const had = h.ui.bank.state.balances.current, due = h.s.fines.tickets()[0]!.due;
    await h.reach(`ticket-${h.s.fines.tickets()[0]!.id}`);
    for (const w of ["your speed", "142", "the limit", "Fahaheel Expressway", "12 / 34567"]) expect(h.says(w)).toBe(true);
    await h.pad({ dy: 1 }); await h.pad({ press: true });
    expect(h.says("Paid")).toBe(true); expect(h.ui.bank.state.balances.current).toBe(had - due);
    await h.back();
    // (the main button's lit as the page is opened)
    h.ui.page!.focus = null; await h.pad({ press: true });
    expect(h.says("All paid")).toBe(true); expect(h.s.fines.total).toBe(0);
    await h.back(); expect(h.ui.front).toBe(null);
  });
  it("opens lit on Pay all: two presses from the home screen", async () => {
    const h = new Live(); flash(h); await h.open("fines"); expect(h.ui.page!.focused()!.key).toBe("action");
    await h.pad({ press: true }); expect(h.s.fines.total).toBe(0);
  });
  it("without the money it says so, and the bank's a press away", async () => {
    const h = new Live(); flash(h); h.ui.bank.state.balances.current = 100; await h.open("fines");
    await h.pad({ press: true }, 0.8); expect(h.says("Not enough in your account")).toBe(true); expect(h.s.fines.total).toBeGreaterThan(0);
    await h.pad({ press: true }, 0.8); await h.there(); expect(h.ui.front).toBe("money");
  });
  it("a car's parking paid, and its registration renewed once the fines are", async () => {
    const h = new Live(), c = car(h), own = h.s.cars.car(c.car)!, z = h.s.fines.zones()[0]!;
    Object.assign(own, { x: z.x, z: z.z, registered: h.s.clock.now + 2 * 1440 }); await h.pass(6);
    flash(h); await h.open("fines"); await h.tab(1);
    expect(h.says("Not paid")).toBe(true);
    await h.reach("Pay"); expect(h.says("Paid till")).toBe(true); expect(h.s.fines.parked()[0]!.until).toBeGreaterThan(h.s.clock.now);
    await h.tab(1); expect(h.says("2 days left")).toBe(true);
    await h.reach("Renew"); expect(h.says("Pay the fines first")).toBe(true);
    await h.pad({ press: true }, 0.8); expect(h.says("To pay")).toBe(true);
    await h.reach("action"); await h.tab(1); await h.tab(1); await h.reach("Renew");
    expect(h.s.fines.papers()[0]!.days).toBeGreaterThan(20);
    // (what's told opens where it's about)
    h.ui.open("fines", "parking"); await h.there(); expect(h.says("Paid till")).toBe(true);
    h.ui.open("fines", c.car); await h.there(); expect(h.says("days left")).toBe(true);
  });
  it("nothing owed, nothing parked, no car; in Arabic, by touch", async () => {
    const h = new Live(); h.ui.settings.set("tongue", "ar"); await h.open("fines");
    expect(h.says("لا مخالفات عليك")).toBe(true); await h.press("Parking"); expect(h.says("لا سيارة لك في موقف مدفوع")).toBe(true); await h.press("Papers"); expect(h.says("لا تملك سيارة بعد")).toBe(true);
    flash(h); await h.press("Fines"); await h.press(`ticket-${h.s.fines.tickets()[0]!.id}`); expect(h.says("سرعتك")).toBe(true);
    for (const s of h.said()) expect(s).not.toMatch(/[A-Za-z]{3}/);
    await h.press("action"); expect(h.s.fines.total).toBe(0);
  });
});

describe("the papers", () => {
  it("the ID is the whole screen in two presses, and B closes it; a fine to pay leads to the fines", async () => {
    const h = new Live(); car(h); flash(h); await h.open("gov");
    expect(h.says("One fine to pay")).toBe(true);
    await h.pad({ press: true }, 0.8); expect(h.says("Civil ID")).toBe(true); expect(h.said().some(w => /game/.test(w))).toBe(true); expect(h.says(h.s.gov.civil)).toBe(true);
    await h.back(); expect(h.said()[0]).toBe("Dirwaza");
    await h.reach("Driving licence"); expect(h.says("For the game only")).toBe(true); await h.back(); await h.reach("Vehicle papers"); expect(h.says("Good for")).toBe(true); await h.back();
    await h.reach("One fine to pay"); expect(h.ui.front).toBe("fines");
  });
  it("in Arabic, by touch", async () => {
    const h = new Live(); h.ui.settings.set("tongue", "ar"); await h.open("gov");
    await h.press("Civil ID"); expect(h.says("البطاقة المدنية")).toBe(true);
    for (const s of h.said()) expect(s).not.toMatch(/[A-Za-z]{3}/);
    await h.press("Close"); expect(h.said()[0]).toBe("دروازة");
  });
});
