import { describe, expect, it } from "vitest";
import { Bank } from "../src/engine/phone/bank";
import { DAY, ServiceClock } from "../src/game/services/clock";
import { Money } from "../src/game/services/money";
import { Notices } from "../src/game/services/notices";
import { SAVE_KEY, ServiceSave } from "../src/game/services/save";
import { clockText, dinars, minutesText, T } from "../src/game/services/text";
import { memory } from "./services/fake";

const make = (store = memory()) => {
  const save = new ServiceSave(store), notices = new Notices(save, () => 0), bank = new Bank(store);
  return { store, save, notices, bank, money: new Money(bank, save, notices) };
};

describe("the services' wallet", () => {
  it("charges a reference once and gives it back once, exactly", () => {
    const { money } = make(), had = money.balance, r = money.ref("food"), what = T("Lunch", "غدا");
    expect(money.pay(r, what, 3_250)).toBeNull();
    expect(money.pay(r, what, 3_250)).toBeNull();
    expect(money.balance).toBe(had - 3_250);
    expect(money.refund(r, what, 1_000)).toBe(1_000);
    expect(money.refund(r, what)).toBe(2_250);
    expect(money.refund(r, what)).toBe(0);
    expect(money.balance).toBe(had);
  });

  it("never goes below nothing, except for a fine", () => {
    const { money } = make();
    expect(money.pay(money.ref("cars"), T("A car", "سيارة"), money.balance + 1)).not.toBeNull();
    expect(money.balance).toBe(1_250_500);
    money.charge(money.ref("fine"), T("Fine", "مخالفة"), money.balance + 20_000);
    expect(money.balance).toBe(-20_000);
    expect(money.send(T("Reem", "ريم"), 1)).not.toBeNull();
    expect(money.pay("x:1", T("Free", "مجاني"), -500)).not.toBeNull();
  });

  it("earns once for each reference, and is the same money on the phone's own screen", () => {
    const { money, store } = make(), had = money.balance;
    expect(money.earn("job:1", T("Job", "شغلة"), 5_000)).toBe(true);
    expect(money.earn("job:1", T("Job", "شغلة"), 5_000)).toBe(false);
    const screen = new Bank(store);
    expect(screen.state.balances.current).toBe(had + 5_000);
    expect(screen.send("Reem", 1_000)).toBeNull();
    expect(money.balance).toBe(had + 4_000);
  });

  it("keeps references and payments over a reload; a balance saved before there were services still counts", () => {
    const a = make(), r = a.money.ref("food");
    a.money.pay(r, T("Lunch", "غدا"), 2_000);
    a.save.write();
    const store = memory(a.store.dump()), b = make(store);
    expect(b.money.pay(r, T("Lunch", "غدا"), 2_000)).toBeNull();
    expect(b.money.balance).toBe(1_250_500 - 2_000);
    expect(b.money.ref("food")).not.toBe(r);
    const old = memory({ "gametestdev.bank.v1": JSON.stringify({ balances: { current: 7_000, savings: 1 }, txns: [] }) });
    expect(make(old).money.balance).toBe(7_000);
  });
});

describe("the services' save", () => {
  it("begins afresh from a spoiled entry, and one bad part doesn't take the rest", () => {
    expect(new ServiceSave(memory({ [SAVE_KEY]: "{oh" })).part({ name: "a", fresh: () => ({ n: 1 }), mend: () => null })).toEqual({ n: 1 });
    const s = new ServiceSave(memory({ [SAVE_KEY]: JSON.stringify({ v: 0, parts: { a: 5, b: { n: 7 } } }) }));
    expect(s.part({ name: "a", fresh: () => ({ n: 1 }), mend: raw => { throw new Error(String(raw)); } })).toEqual({ n: 1 });
    expect(s.part({ name: "b", fresh: () => ({ n: 1 }), mend: raw => raw as { n: number } })).toEqual({ n: 7 });
  });

  it("keeps a part no one asked for, and goes on when storage is full", () => {
    const store = memory({ [SAVE_KEY]: JSON.stringify({ v: 1, parts: { other: { x: 1 } } }) }), s = new ServiceSave(store);
    s.part({ name: "a", fresh: () => ({ n: 1 }), mend: () => null });
    s.touch(); s.tick(3);
    expect(JSON.parse(store.getItem(SAVE_KEY)!).parts).toEqual({ other: { x: 1 }, a: { n: 1 } });
    const full = new ServiceSave({ getItem: () => null, setItem: () => { throw new Error("full"); } });
    full.touch();
    expect(() => full.write()).not.toThrow();
  });
});

describe("the services' clock", () => {
  it("counts days as the sky's hour comes round, the same at any frame rate", () => {
    const run = (fps: number) => {
      const c = new ServiceClock(8 * 60);
      let h = 8;
      for (let t = 0; t < 48 * 60 * 2.5; t += 1 / fps) { h = (h + 24 / (48 * 60) / fps) % 24; c.tick(1 / fps, h, true); }
      return c.now;
    };
    expect(run(4)).toBeCloseTo(8 * 60 + 2.5 * DAY, 0);
    expect(run(30)).toBeCloseTo(run(4), 0);
  });

  it("goes on when the sky's stands still, and never goes back", () => {
    const c = new ServiceClock(600);
    c.tick(60, 10, false);
    expect(c.now).toBeCloseTo(630, 5);
    c.tick(0, 10, true);
    expect(c.now).toBeCloseTo(630, 5);
    c.tick(0, 23, true);
    expect(c.hour).toBeCloseTo(23, 5);
    c.tick(0, 1, true);
    expect(c.day).toBe(1);
    expect(c.next(20)).toBe(DAY + 20 * 60);
    expect(c.next(0.5)).toBe(2 * DAY + 30);
  });
});

it("writes amounts, hours and minutes in both languages", () => {
  expect(dinars(1_250_500)).toBe("1,250.500");
  expect(dinars(-1_750)).toBe("-1.750");
  expect(clockText(19.0833).en).toBe("7:05 pm");
  expect(clockText(0)).toEqual({ en: "12:00 am", ar: "12:00 ص" });
  expect([1, 2, 5, 15].map(n => minutesText(n).ar)).toEqual(["دقيقة", "دقيقتين", "5 دقايق", "15 دقيقة"]);
});
