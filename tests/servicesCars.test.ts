import { describe, expect, it } from "vitest";
import { Cars, MOST } from "../src/game/services/cars";
import { carName, dayRate, forRent, forSale, worth } from "../src/game/services/carMarket";
import { MODELS } from "../src/world/traffic/catalog";
import { T } from "../src/game/services/text";
import { bench } from "./services/fake";

const make = (from?: Record<string, string>) => { const b = bench(from), c = new Cars(b.shared); return { ...b, c, go: (secs: number, stop?: () => boolean, each?: number) => b.run(secs, dt => c.tick(dt), each, stop) }; };
const rich = (b: ReturnType<typeof make>) => b.money.earn("x:rich", T("x", "x"), 90_000_000);

describe("the cars on offer", () => {
  it("are the same all day, differ by the day, and there's always one you could afford", () => {
    const seen = new Set<string>();
    for (let day = 0; day < 60; day++) {
      const a = forSale(day);
      expect(forSale(day)).toEqual(a);
      expect(a.length).toBe(8);
      expect(new Set(a.map(c => c.model)).size).toBe(8);
      expect(Math.min(...a.map(worth))).toBeLessThanOrEqual(1_200_000);
      for (const c of a) { seen.add(c.model); expect(worth(c)).toBeGreaterThanOrEqual(300_000); expect(worth(c)).toBeLessThan(80_000_000); }
    }
    expect(seen.size).toBeGreaterThan(40);
  });
  it("are called by plain names, never a maker's, in both languages, and cost less old than new", () => {
    for (const m of MODELS) {
      const n = carName(m.id);
      expect(n.en.toLowerCase()).toBe(m.label.toLowerCase());
      expect(n.ar, m.id).toMatch(/[ء-ي]{3}/);
      expect(n.ar, m.id).not.toBe("سيارة");
      const c = { model: m.id, variant: 0, km: 20_000, condition: 0.9, plate: { code: 1, serial: 10_000 } };
      expect(worth({ ...c, age: 1 })).toBeGreaterThan(worth({ ...c, age: 5, km: 90_000 }));
    }
    for (const c of forRent(3)) { expect(dayRate(c.model)).toBeGreaterThanOrEqual(8_000); expect(dayRate(c.model)).toBeLessThan(80_000); }
  });
});

describe("cars of your own", () => {
  it.each([0.1, 0.25, 1])("bought: paid once, brought to you as that very car, and there when you come back (ticks of %s s)", each => {
    const b = make(); rich(b);
    const had = b.balance(), offer = b.c.buyable()[3]!;
    expect(b.c.buy(offer.id)).toBeNull();
    expect(b.c.buy(offer.id)).not.toBeNull();
    expect(had - b.balance()).toBe(offer.fils);
    expect(b.c.buyable().some(c => c.id === offer.id)).toBe(false);
    const { id } = b.c.mine()[0]!;
    b.go(300, () => !b.c.coming, each);
    expect(b.fake.cars[0]!.look.model).toBe(offer.model);
    expect(b.fake.cars[0]!.how).toBe("removed");
    expect(b.fake.own.has(id)).toBe(true);
    expect(b.c.mine()[0]!.metres).toBeLessThan(60);
    // away and back, and another visit
    b.fake.me.x = 5000; b.go(5, undefined, each);
    expect(b.fake.own.has(id)).toBe(false);
    b.fake.me.x = 0; b.go(5, undefined, each);
    expect(b.fake.own.has(id)).toBe(true);
    const again = make(b.saved());
    expect(again.c.mine()[0]!.plate).toBe(offer.plate);
    again.go(3);
    expect(again.fake.own.has(id)).toBe(true);
    expect(again.balance()).toBe(had - offer.fils);
  });

  it("remembers where you leave it, and how far it's been", () => {
    const b = make(); rich(b);
    b.c.buy(b.c.buyable()[2]!.id); b.go(300, () => !b.c.coming);
    const { id } = b.c.mine()[0]!, km = b.c.car(id)!.km, w = b.fake.own.get(id)!;
    b.fake.me.ownCar = id; b.fake.me.driving = true; b.fake.me.speed = 20; w.driven = true;
    b.run(100, dt => { b.fake.me.x += 20 * dt; w.x = b.fake.me.x; b.c.tick(dt); });
    b.fake.me.ownCar = null; b.fake.me.driving = false; w.driven = false;
    b.go(3);
    expect(b.c.car(id)!.x).toBeCloseTo(w.x, 1);
    expect(b.c.car(id)!.km - km).toBeCloseTo(2, 1);
    expect(make(b.saved()).c.car(id)!.x).toBeCloseTo(w.x, 1);
  });

  it("has one brought: a fee, given back if it's called off or the game's closed; close by it's only marked", () => {
    const b = make(); rich(b);
    b.c.buy(b.c.buyable()[2]!.id); b.go(300, () => !b.c.coming); b.go(2);
    const { id } = b.c.mine()[0]!, had = b.balance();
    expect(b.c.bring(id)!.en).toMatch(/close by/);
    expect(b.fake.marking).not.toBeNull();
    b.fake.me.x = 6000; b.go(3);
    const fee = b.c.bringFee(id);
    expect(b.c.bring(id)).toBeNull();
    expect(had - b.balance()).toBe(fee);
    expect(make(b.saved()).balance()).toBe(had);
    b.c.cancelBring();
    expect(b.balance()).toBe(had);
    b.c.bring(id); b.go(300, () => !b.c.coming);
    expect(b.c.mine()[0]!.metres).toBeLessThan(60);
    expect(had - b.balance()).toBe(fee);
  });

  it("no room, or no street: it's parked close by, and never lost", () => {
    const b = make(); rich(b);
    b.fake.roomForCars = false; b.fake.streets = false;
    b.c.buy(b.c.buyable()[2]!.id); b.go(400, () => !b.c.coming);
    expect(b.c.mine().length).toBe(1);
    expect(b.c.mine()[0]!.metres).toBeLessThan(200);
    b.fake.roomForCars = true; b.go(3);
    expect(b.fake.own.size).toBe(1);
  });

  it("sold: for less than it's worth, once, and gone when you're not looking", () => {
    const b = make(); rich(b);
    b.c.buy(b.c.buyable()[2]!.id); b.go(300, () => !b.c.coming); b.go(2);
    const { id } = b.c.mine()[0]!, had = b.balance(), offer = b.c.offer(id);
    b.fake.me.ownCar = id; expect(b.c.sell(id)).not.toBeNull(); b.fake.me.ownCar = null;
    expect(offer).toBeLessThan(worth(b.c.car(id)!));
    expect(b.c.sell(id)).toBeNull();
    expect(b.c.sell(id)).not.toBeNull();
    expect(b.balance() - had).toBe(offer);
    b.go(60);
    expect(b.fake.own.size).toBe(0);
  });

  it("hired: warned once, kept another day if you like, never taken from under you, and it goes back", () => {
    const b = make(), had = b.balance(), r = b.c.rentable()[0]!;
    expect(b.c.rent(r.id, 1)).toBeNull();
    b.go(300, () => !b.c.coming); b.go(2);
    const { id } = b.c.mine()[0]!, warned = () => b.notices.state.list.filter(n => /due back/.test(n.title.en)).length;
    b.clock.skip(1440 - 100 - (b.clock.now - 540)); b.fake.runs = false; b.go(3);
    expect(warned()).toBe(1);
    expect(b.c.extend(id)).toBeNull();
    expect(had - b.balance()).toBe(r.fils * 2);
    b.clock.skip(1440); b.go(3);
    b.fake.own.get(id)!.driven = true; b.clock.skip(600); b.go(3);
    expect(b.c.mine().length).toBe(1);
    b.fake.own.get(id)!.driven = false; b.go(60);
    expect(b.c.mine().length).toBe(0);
    expect(b.fake.own.size).toBe(0);
    expect(warned()).toBe(2);
  });

  it("no more than so many, and never without the money", () => {
    const b = make();
    expect(b.c.buy(b.c.buyable().sort((x, y) => y.fils - x.fils)[0]!.id)!.en).toMatch(/enough/);
    rich(b);
    for (let i = 0; i < MOST; i++) { expect(b.c.rent(b.c.rentable()[i % 8]!.id)).toBeNull(); b.go(300, () => !b.c.coming); }
    expect(b.c.rent(b.c.rentable()[0]!.id)).not.toBeNull();
  });
});
