import { describe, expect, it } from "vitest";
import { Taxi } from "../src/game/services/taxi";
import { T } from "../src/game/services/text";
import { bench } from "./services/fake";

const towers = { x: -5000, z: -5000, name: T("Kuwait Towers", "أبراج الكويت"), id: "towers" };
const make = (from?: Record<string, string>, o?: { ready?: boolean }) => { const b = bench(from, o), taxi = new Taxi(b.shared); return { ...b, taxi, go: (secs: number, stop?: () => boolean, each?: number) => b.run(secs, dt => taxi.tick(dt), each, stop) }; };

describe("the taxi", () => {
  it.each([0.1, 0.25, 1])("comes, waits, takes you there and is paid once (ticks of %s s)", each => {
    const b = make(), had = b.balance(), q = b.taxi.quote(towers)[0]!;
    expect(b.taxi.call(towers)).toBeNull();
    expect(b.taxi.call(towers)).not.toBeNull();
    expect(b.balance()).toBe(had - q.fils);
    b.go(200, () => b.taxi.state === "here", each);
    expect(b.taxi.state).toBe("here");
    b.fake.prompts.get("taxi")!.act();
    expect(b.taxi.state).toBe("riding");
    b.go(2000, () => b.taxi.state === "idle", each);
    expect(b.taxi.state).toBe("idle");
    expect(Math.hypot(b.fake.me.x - towers.x, b.fake.me.z - towers.z)).toBeLessThan(20);
    expect(b.fake.aboard).toBe(false);
    expect(b.balance()).toBe(had - q.fils);
    expect(b.fake.prompts.size).toBe(0);
  });

  it("gives everything back if it's called off, if nobody comes for it, or if there's no way to you", () => {
    const b = make(), had = b.balance();
    b.taxi.call(towers); b.go(10); b.taxi.cancel(); b.taxi.cancel();
    expect(b.balance()).toBe(had);
    b.taxi.call(towers); b.go(600);
    expect(b.taxi.state).toBe("idle");
    expect(b.balance()).toBe(had);
    b.taxi.call(towers, "limo"); b.fake.streets = false; b.go(300);
    expect(b.taxi.state).toBe("idle");
    expect(b.balance()).toBe(had);
  });

  it("gives back what wasn't driven when you get out, are knocked out of it, or it crashes", () => {
    for (const how of ["out", "down", "crash"]) {
      const b = make(), had = b.balance(), { fils } = b.taxi.quote(towers)[0]!;
      b.taxi.call(towers); b.go(300, () => b.taxi.state === "here"); b.taxi.board();
      b.go(350);
      if (how === "out") b.taxi.getOut(); else if (how === "down") b.fake.aboardOf = null; else b.fake.aboardOf!.gone = true;
      b.go(1);
      expect(b.taxi.state, how).toBe("idle");
      const paid = had - b.balance();
      expect(paid, how).toBeGreaterThan(fils * 0.3);
      expect(paid, how).toBeLessThan(fils * 0.7);
    }
  });

  it("changes where it's going, dearer or cheaper, and the sums still come out", () => {
    const b = make(), had = b.balance();
    b.taxi.call(towers); b.go(300, () => b.taxi.state === "here"); b.taxi.board(); b.go(100);
    expect(b.taxi.change({ x: -20000, z: -9000, name: T("Far", "بعيد") })).toBeNull();
    const dear = had - b.balance();
    expect(dear).toBe(b.taxi.ride!.fils);
    expect(b.taxi.change({ x: -1500, z: -1500, name: T("Near", "قريب") })).toBeNull();
    expect(had - b.balance()).toBe(b.taxi.ride!.fils);
    expect(had - b.balance()).toBeLessThan(dear);
    b.go(900, () => b.taxi.state === "idle");
    expect(Math.hypot(b.fake.me.x + 1500, b.fake.me.z + 1500)).toBeLessThan(20);
  });

  it("skips the rest of the way: there at once, the clock on by what was left, no more to pay", () => {
    const b = make(), had = b.balance(), { fils } = b.taxi.quote(towers)[0]!;
    b.taxi.call(towers); b.go(300, () => b.taxi.state === "here"); b.taxi.board(); b.go(5);
    const at = b.clock.now, left = b.taxi.minutes;
    expect(b.taxi.skip()).toBeNull();
    expect(b.fake.me.x).toBe(towers.x);
    expect(b.clock.now - at).toBeGreaterThan(left - 2);
    expect(b.clock.now - at).toBeLessThan(left + 2);
    expect(b.fake.sky).toBeCloseTo(b.clock.hour, 5);
    b.go(5);
    expect(had - b.balance()).toBe(fils);
    expect(b.taxi.travel({ x: 0, z: 0, name: T("Salmiya", "السالمية") })).toBeNull();
    expect(b.fake.me.x).toBe(0);
  });

  it("closed half-way: the money's back when the game's opened again, and only once", () => {
    const b = make(), had = b.balance();
    b.taxi.call(towers); b.go(300, () => b.taxi.state === "here"); b.taxi.board(); b.go(60);
    b.taxi.change({ x: -20000, z: -9000, name: T("Far", "بعيد") });
    const kept = b.taxi.ride!.kept, again = make(b.saved());
    expect(again.taxi.state).toBe("idle");
    expect(again.balance()).toBe(had - kept);
    expect(make(again.saved()).balance()).toBe(had - kept);
  });

  it("won't be called with no money, at sea, or to where you are; and still comes while the streets load", () => {
    const b = make(undefined, { ready: false });
    b.fake.me.afloat = true; expect(b.taxi.call(towers)).not.toBeNull(); b.fake.me.afloat = false;
    expect(b.taxi.call({ x: 10, z: 10, name: T("Here", "هني") })).not.toBeNull();
    b.taxi.call(towers); b.go(150, () => b.taxi.state === "here");
    expect(b.taxi.state).toBe("here");
    b.taxi.cancel();
    b.money.pay("x:1", T("All", "الكل"), b.balance());
    expect(b.taxi.call(towers)!.en).toMatch(/enough/);
  });
});
