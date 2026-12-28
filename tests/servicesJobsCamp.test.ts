import { describe, expect, it } from "vitest";
import { Camp } from "../src/game/services/camp";
import { Energy } from "../src/game/services/energy";
import { Jobs } from "../src/game/services/jobs";
import { STUFF, Stuff } from "../src/game/services/stuff";
import { bench } from "./services/fake";

const make = (from?: Record<string, string>) => {
  const b = bench(from, { real: true }), stuff = new Stuff(b.shared), energy = new Energy(b.shared), jobs = new Jobs(b.shared, stuff), camp = new Camp(b.shared, stuff, energy);
  b.fake.runs = false;
  return { ...b, stuff, energy, jobs, camp, go: (secs: number, each?: number) => b.run(secs, dt => { jobs.tick(dt); camp.tick(dt); }, each) };
};
const moveTo = (b: ReturnType<typeof make>, p: { x: number; z: number }) => { b.fake.me.x = p.x; b.fake.me.z = p.z; b.go(1.5); };

describe("side jobs", () => {
  it("every sort: taken, picked up, seen to, paid once, its things tidied away", () => {
    const b = make(), kinds = new Set<string>();
    for (let day = 0; day < 8; day++) {
      moveTo(b, { x: 0, z: 0 });
      for (const row of b.jobs.board()) {
        const had = b.balance();
        moveTo(b, { x: 0, z: 0 });
        expect(b.jobs.take(row.id)).toBeNull();
        expect(b.jobs.take(row.id)).not.toBeNull();
        kinds.add(row.kind);
        moveTo(b, b.jobs.current!.next);
        expect(b.fake.shown.size, row.kind).toBeGreaterThan(0);
        b.fake.me.driving = false;
        if (["drive", "generator", "tow"].includes(row.kind)) { b.fake.prompts.get("job")!.act(); expect(b.jobs.current!.step).toBe(0); }
        b.fake.me.driving = true;
        b.fake.prompts.get("job")!.act();
        expect(b.jobs.current!.step).toBe(1);
        // (too far away to do the second)
        b.fake.prompts.get("job")!.act(); expect(b.balance()).toBe(had);
        const c = make(b.saved()); expect(c.jobs.current).toEqual(b.jobs.current);
        moveTo(b, b.jobs.current!.next);
        const { act } = b.fake.prompts.get("job")!;
        act(); act();
        expect(b.balance() - had).toBe(row.fils);
        expect(b.jobs.current).toBeNull();
        expect(b.fake.prompts.size).toBe(0); expect(b.fake.marking).toBeNull();
        b.fake.me.driving = false;
        b.fake.me.x += 900; b.go(15);
        expect(b.fake.shown.size).toBe(0);
        expect(b.jobs.board().some(r => r.id === row.id)).toBe(false);
      }
      b.clock.skip(1440);
    }
    expect(kinds.size).toBe(6);
    expect(b.stuff.list().length).toBeGreaterThan(0);
  });
  it("can be dropped, pays fairly for the way, and never has a clock", () => {
    const b = make(), l = b.jobs.board();
    expect(l.length).toBe(5); expect(b.jobs.board()).toEqual(l);
    for (const r of l) { expect(r.fils).toBeGreaterThanOrEqual(2_500); expect(r.fils).toBeLessThan(40_000); }
    b.jobs.take(l[0]!.id); b.clock.skip(5000); b.go(3);
    expect(b.jobs.current).not.toBeNull();
    const had = b.balance(); b.jobs.drop(); b.jobs.drop();
    expect(b.balance()).toBe(had); expect(b.jobs.current).toBeNull();
  });
});

describe("the camp", () => {
  const out = (from?: Record<string, string>) => { const b = make(from); b.fake.streets = false; return b; };
  it("gear's bought once, set up in the desert, there when you come back, and packed again", () => {
    const b = make(), had = b.balance();
    expect(b.camp.setUp()).not.toBeNull();
    for (const g of ["tent", "fire", "chairs", "lights", "generator"] as const) expect(b.camp.buy(g)).toBeNull();
    expect(b.camp.buy("tent")).not.toBeNull();
    expect(had - b.balance()).toBe(158_000);
    expect(b.camp.setUp()!.en).toMatch(/desert/);
    b.fake.streets = false;
    b.stuff.add("firewood", 2); b.stuff.add("fuel");
    expect(b.camp.setUp()).toBeNull(); b.go(2);
    expect(b.camp.burning).toBe(true); expect(b.camp.powered).toBe(true);
    const what = [...b.fake.shown.values()].sort();
    expect(what).toEqual(["chairs", "chairs", "chairs", "chairs", "fire-lit", "generator-on", "lights-on", "tent"]);
    b.clock.skip(400); b.go(2);
    expect([...b.fake.shown.values()]).toContain("fire"); expect([...b.fake.shown.values()]).not.toContain("fire-lit");
    b.fake.me.x = 9000; b.go(2); expect(b.fake.shown.size).toBe(0);
    expect(b.camp.packUp()).not.toBeNull();
    const c = out(b.saved()); c.clock.now = b.clock.now; c.go(2);
    expect(c.fake.shown.size).toBe(8);
    expect(c.camp.light()).toBeNull(); expect(c.camp.light()).not.toBeNull();
    expect(c.camp.packUp()).toBeNull(); expect(c.fake.shown.size).toBe(0);
    expect(c.stuff.has("tent")).toBe(1); expect(c.camp.setUp()).toBeNull();
  });
  it("tea wants a fire, a pot and water", () => {
    const b = out(); b.stuff.add("fire"); b.camp.setUp();
    expect(b.camp.tea()!.en).toMatch(/fire/); b.stuff.add("firewood"); b.camp.light();
    expect(b.camp.tea()!.en).toMatch(/tea/); b.stuff.add("tea"); expect(b.camp.tea()!.en).toMatch(/water/); b.stuff.add("water", 2);
    expect(b.camp.tea()).toBeNull(); expect(b.energy.now).toBeGreaterThan(1); expect(b.stuff.has("water")).toBe(1);
  });
  it("swaps: only what you have, once each, and nothing for nothing", () => {
    const b = make();
    for (let d = 0; d < 12; d++) {
      for (const s of b.camp.swaps()) {
        expect(b.camp.swap(s.id)).not.toBeNull();
        b.stuff.add(s.want); const had = b.balance(), n = s.give ? b.stuff.has(s.give) : 0;
        expect(b.camp.swap(s.id)).toBeNull(); expect(b.camp.swap(s.id)).not.toBeNull();
        expect(b.balance() - had).toBe(s.fils); if (s.give) expect(b.stuff.has(s.give)).toBe(n + 1); else expect(s.fils).toBeGreaterThan(0);
        expect(b.stuff.has(s.want)).toBe(0);
        if (s.give) b.stuff.take(s.give);
      }
      b.clock.skip(1440);
    }
    for (const t of Object.values(STUFF)) expect(t.ar).toMatch(/[ء-ي]/);
  });
});
