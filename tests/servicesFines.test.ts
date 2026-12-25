import { describe, expect, it } from "vitest";
import { Cars } from "../src/game/services/cars";
import { Fines } from "../src/game/services/fines";
import { Gov } from "../src/game/services/gov";
import { T } from "../src/game/services/text";
import { bench } from "./services/fake";

const make = (from?: Record<string, string>) => {
  const b = bench(from), cars = new Cars(b.shared), f = new Fines(b.shared, cars), gov = new Gov(b.shared, cars, f);
  b.fake.runs = false;
  return { ...b, cars, f, gov, go: (secs: number, each?: number) => b.run(secs, dt => { cars.tick(dt); f.tick(dt); }, each) };
};
const flash = { speed: 131.6, limit: 80, kwd: 100, road: T("Gulf Road", "شارع الخليج"), plate: "12 / 34567" };
/** a car of yours, standing at the souq */
const parkedAtSouq = (from?: Record<string, string>) => {
  const b = make(from);
  if (!from) { b.money.earn("x:1", T("x", "x"), 60_000_000); b.cars.buy(b.cars.buyable()[2]!.id); b.run(300, dt => b.cars.tick(dt), 0.25, () => !b.cars.coming); }
  const id = b.cars.saved.own[0]!.id;
  Object.assign(b.cars.car(id)!, { x: -9000, z: -3000 }); b.fake.own.clear();
  return { ...b, id };
};

describe("fines", () => {
  it("a camera's flash is a ticket with its place, speed and limit; paid early it's less, and only once", () => {
    const b = make(), had = b.balance();
    b.f.flashed(flash);
    const [t] = b.f.tickets();
    expect([t!.speed, t!.limit, t!.fils, t!.place.en, t!.due]).toEqual([132, 80, 100_000, "Gulf Road", 75_000]);
    b.clock.skip(4 * 1440);
    expect(b.f.tickets()[0]!.due).toBe(100_000);
    b.f.flashed(flash);
    expect(b.f.total).toBe(175_000);
    expect(b.f.payAll()).toBeNull(); expect(b.f.payAll()).toBeNull();
    expect(had - b.balance()).toBe(175_000);
    expect(b.f.total).toBe(0);
  });
  it("left too long, it's taken: the one thing that may put you below nothing, once, and saved", () => {
    const b = make();
    b.money.pay("x:2", T("All", "الكل"), b.balance() - 20_000);
    b.f.flashed(flash);
    expect(b.f.pay(1)!.en).toMatch(/enough/);
    b.clock.skip(12 * 1440); b.go(5); b.go(5);
    expect(b.balance()).toBe(-80_000);
    const c = make(b.saved()); c.clock.now = b.clock.now; c.go(5);
    expect(c.balance()).toBe(-80_000);
    expect(c.f.tickets()[0]!.paid).toBe(true);
    expect(c.money.pay("x:3", T("a", "a"), 100)).not.toBeNull();
  });
  it("paid parking: told once, paid by the hour, one ticket a stay, none at night", () => {
    const b = parkedAtSouq(); b.fake.me.x = -9000; b.fake.me.z = -3000;
    b.go(5);
    expect(b.notices.state.list.filter(n => /Parking's paid/.test(n.title.en)).length).toBe(1);
    const had = b.balance();
    expect(b.f.park(b.id, 2)).toBeNull();
    expect(had - b.balance()).toBe(200);
    b.clock.skip(150); b.go(5); expect(b.f.tickets().length).toBe(0);
    b.clock.skip(60); b.go(5); b.clock.skip(200); b.go(5);
    expect(b.f.tickets().map(t => t.kind)).toEqual(["parking"]);
    b.f.payAll();
    // away and back: another stay; at night nothing's asked
    b.clock.now = b.clock.next(23);
    b.cars.car(b.id)!.x = 4000; b.fake.own.clear(); b.go(5); expect(b.f.parked().length).toBe(0);
    b.cars.car(b.id)!.x = -9000; b.fake.own.clear(); b.go(5); b.clock.skip(300); b.go(5);
    expect(b.f.tickets().filter(t => !t.paid).length).toBe(0);
  });
  it("registration: warned once, renewed once the fines are paid, and a run-out one's found by the camera", () => {
    const b = parkedAtSouq(); b.fake.me.x = 9000;
    const c = b.cars.car(b.id)!;
    c.registered = b.clock.now + 1440; b.go(5); b.go(5);
    expect(b.notices.state.list.filter(n => /runs out soon/.test(n.title.en)).length).toBe(1);
    expect(b.gov.notices().length).toBe(1);
    b.clock.skip(2 * 1440); b.fake.me.ownCar = b.id; b.f.flashed(flash);
    expect(b.f.tickets().map(t => t.kind).sort()).toEqual(["registration", "speed"]);
    expect(b.f.renew(b.id)!.en).toMatch(/fines/);
    b.f.payAll();
    expect(b.f.renew(b.id)).toBeNull();
    expect(b.f.papers()[0]!.days).toBe(30);
    expect(b.f.renew(b.id)).not.toBeNull();
  });
});

describe("the papers", () => {
  it("have numbers nobody real can have, the same each visit", () => {
    for (let i = 0; i < 30; i++) {
      const b = make(); for (let k = 0; k < i; k++) b.random();
      const g = new Gov({ ...b.shared, save: bench().save }, b.cars, b.f);
      expect(g.civil).toMatch(/^9\d{11}$/);
      expect(Number(g.civil.slice(3, 5))).toBeGreaterThan(12);
    }
    const b = make(); b.save.touch();
    expect(make(b.saved()).gov.civil).toBe(b.gov.civil);
    expect(b.gov.cards().map(c => c.id)).toEqual(["civil", "licence"]);
    for (const c of parkedAtSouq().gov.cards()) for (const l of c.lines) { expect(l.label.ar).toMatch(/[ء-ي]/); }
  });
});
