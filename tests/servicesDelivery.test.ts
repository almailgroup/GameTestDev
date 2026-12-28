import { describe, expect, it } from "vitest";
import { Delivery } from "../src/game/services/delivery";
import { Energy } from "../src/game/services/energy";
import { SHOPS } from "../src/game/services/shops";
import { Stuff } from "../src/game/services/stuff";
import { SIGNS } from "../src/world/real/blocks/signs";
import { bench } from "./services/fake";
import mapData from "../public/assets/real/map.json";

const make = (from?: Record<string, string>, app: "food" | "coffee" | "grocery" = "food") => {
  const b = bench(from), stuff = new Stuff(b.shared), energy = new Energy(b.shared), d = new Delivery(b.shared, app, energy, stuff);
  return { ...b, d, stuff, energy, go: (secs: number, stop?: () => boolean, each?: number) => b.run(secs, dt => { d.tick(dt); energy.tick(); }, each, stop) };
};

describe("the shops", () => {
  it("are the streets' own, with branches in real areas, short menus and words in both languages", () => {
    const signs = new Map(SIGNS.map(s => [s.en, s.ar])), areas = new Set((mapData as unknown as { places: [string, string | null, string | null, string | null][] }).places.flatMap(p => (p[3] ? [p[2] ?? p[1]] : [])));
    for (const s of SHOPS) {
      expect(signs.get(s.name.en), s.id).toBe(s.name.ar);
      for (const a of s.areas) expect(areas.has(a), `${s.id}: ${a}`).toBe(true);
      expect(s.items.length).toBeGreaterThanOrEqual(6);
      expect(s.items.length).toBeLessThanOrEqual(10);
      expect(new Set(s.items.map(i => i.id)).size).toBe(s.items.length);
      for (const i of s.items) { expect(i.fils % 50, i.id).toBe(0); expect(i.name.ar).toMatch(/[ء-ي]/); expect(!!i.food !== !!i.stuff).toBe(true); }
    }
  });
});

describe("a delivery", () => {
  it.each([0.1, 0.25, 1])("the usual: made, brought, handed over, paid once (ticks of %s s)", each => {
    const b = make(), had = b.balance(), u = b.d.usual();
    expect(b.d.orderUsual()).toBeNull();
    expect(b.d.orderUsual()).not.toBeNull();
    expect(b.balance()).toBe(had - u.fils);
    expect(b.d.state).toBe("making");
    b.go(60, () => b.d.state === "coming", each);
    expect(b.d.state).toBe("coming");
    b.go(300, () => b.d.state === "here", each); b.go(1, undefined, each);
    expect(b.d.state).toBe("here");
    b.fake.take();
    expect(b.d.state).toBe("idle");
    expect(b.energy.now).toBeGreaterThan(1);
    b.go(1, undefined, each);
    expect(b.fake.energy).toBe(b.energy.now);
    expect(b.balance()).toBe(had - u.fils);
    expect(b.fake.cars.at(-1)!.gone).toBe(true);
  });

  it("the bag adds up, is one shop's at a time, and the same again next time", () => {
    const b = make(), s = b.d.list()[0]!.shop;
    b.d.add(s.id, s.items[0]!.id); b.d.add(s.id, s.items[0]!.id); b.d.add(s.id, s.items[2]!.id); b.d.less(s.items[2]!.id); b.d.add(s.id, s.items[1]!.id);
    const c = b.d.basket!;
    expect(c.items).toBe(s.items[0]!.fils * 2 + s.items[1]!.fils);
    expect(b.d.order()).toBeNull();
    expect(b.d.basket).toBeNull();
    expect(b.d.usual().fils).toBe(c.fils);
    const other = b.d.list()[1]!.shop;
    b.d.add(s.id, s.items[0]!.id); b.d.add(other.id, other.items[0]!.id);
    expect(b.d.basket!.lines.length).toBe(1);
    for (let i = 0; i < 50; i++) b.d.add(other.id, other.items[0]!.id);
    expect(b.d.count(other.items[0]!.id)).toBe(9);
  });

  it("called off: all back from the kitchen, all but the ride from the road, never twice", () => {
    const b = make(), had = b.balance();
    b.d.orderUsual(); b.go(5); b.d.cancel(); expect(b.d.cancel()).not.toBeNull();
    expect(b.balance()).toBe(had);
    b.d.orderUsual(); b.go(60, () => b.d.state === "coming"); b.go(3);
    const { fee } = b.d.branch(b.d.now!.shop!);
    b.d.cancel();
    expect(had - b.balance()).toBe(fee);
  });

  it("always ends: never taken, driven off from, put to sea, knocked down, no street", () => {
    for (const how of ["ignored", "driving", "sea", "down", "no street"]) {
      const b = make(), had = b.balance(), u = b.d.usual();
      b.d.orderUsual();
      if (how === "no street") b.fake.streets = false;
      if (how === "sea") b.go(30), (b.fake.me.afloat = true);
      if (how === "down") b.go(30), (b.fake.me.down = true);
      if (how === "driving") b.fake.me.driving = true;
      b.run(1500, dt => { if (how === "driving") b.fake.me.x += 25 * dt; b.d.tick(dt); if (how === "no street") b.fake.take(); }, 0.25, () => b.d.state === "idle");
      expect(b.d.state, how).toBe("idle");
      const paid = had - b.balance();
      expect(paid, how).toBeGreaterThan(0);
      expect(paid, how).toBeLessThanOrEqual(u.fils);
      if (how === "no street") expect(paid).toBe(u.fils); else expect(paid, how).toBeLessThan(1_500);
    }
  });

  it("goes on after the game's been closed, in the kitchen or on the road, and is paid once", () => {
    for (const at of [5, 70]) {
      const b = make(), had = b.balance(), u = b.d.usual();
      b.d.orderUsual(); b.go(at);
      const c = make(b.saved());
      expect(c.d.state).not.toBe("idle");
      c.go(400, () => !!c.fake.handing);
      c.fake.take();
      expect(c.d.state).toBe("idle");
      expect(c.balance()).toBe(had - u.fils);
    }
  });

  it("a spoiled save begins afresh; an order for what's no longer sold is given back", () => {
    const b = make(), had = b.balance();
    b.d.orderUsual();
    const raw = b.saved(), key = Object.keys(raw).find(k => k.includes("services"))!, s = JSON.parse(raw[key]!);
    s.parts.food.order.lines = [{ id: "nope", n: 2 }];
    expect(make({ ...raw, [key]: JSON.stringify(s) }).balance()).toBe(had);
    s.parts.food = "rubbish";
    expect(make({ ...raw, [key]: JSON.stringify(s) }).d.state).toBe("idle");
  });

  it("the co-op's things are kept, and counted", () => {
    const b = make(undefined, "grocery");
    b.d.add("camp", "firewood-3"); b.d.add("camp", "firewood-3"); b.d.add("camp", "water-24");
    expect(b.d.order()).toBeNull();
    b.go(400, () => !!b.fake.handing); b.fake.take();
    expect(b.stuff.has("firewood")).toBe(6);
    expect(b.stuff.has("water")).toBe(24);
    expect(b.stuff.take("firewood", 7)).toBe(false);
    expect(b.stuff.take("firewood", 6)).toBe(true);
    expect(b.stuff.list().map(x => x.id)).toEqual(["water"]);
    expect(make(b.saved(), "grocery").stuff.has("water")).toBe(24);
  });

  it("food's energy wears off, the better counts, and there's nothing worse than ordinary", () => {
    const b = make();
    expect(b.energy.now).toBe(1);
    b.energy.have("meal"); const k = b.energy.now;
    b.energy.have("drink"); expect(b.energy.now).toBe(k);
    b.clock.skip(400); b.energy.tick();
    expect(b.energy.now).toBe(1);
    expect(b.fake.energy).toBe(1);
  });
});
