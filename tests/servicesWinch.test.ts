import { describe, expect, it } from "vitest";
import { Winch } from "../src/game/services/winch";
import { T } from "../src/game/services/text";
import { bench } from "./services/fake";
import type { CarState } from "../src/game/services/world";

const car = (o: Partial<CarState> = {}): CarState => ({ key: "a", x: 30, z: 0, yaw: 1, over: false, sunk: false, bogged: false, wrecked: false, driven: false, upright: true, speed: 0, ...o });
const make = (from?: Record<string, string>) => { const b = bench(from), w = new Winch(b.shared); return { ...b, w, go: (secs: number, stop?: () => boolean, each?: number) => b.run(secs, dt => w.tick(dt), each, stop) }; };

describe("the winch", () => {
  it.each([0.1, 0.25, 1])("comes for a car in soft sand, sets it on the street and is paid once (ticks of %s s)", each => {
    const b = make(), had = b.balance();
    b.fake.last = car({ bogged: true });
    b.go(2, undefined, each);
    expect(b.notices.state.list.filter(n => n.app === "winch").length).toBe(1);
    const [c] = b.w.choices();
    expect(c!.to).toBe("road");
    expect(b.w.send()).toBeNull();
    expect(b.w.send()).not.toBeNull();
    b.go(300, () => b.w.state === "working", each);
    expect(b.w.state).toBe("working");
    b.go(30, () => b.w.state === "idle", each);
    expect(b.fake.last.bogged).toBe(false);
    expect(b.fake.last.z).toBe(5);
    expect(had - b.balance()).toBe(c!.fils);
  });

  it("offers itself once for each time, never again and again", () => {
    const b = make(), said = () => b.notices.state.list.filter(n => n.app === "winch").length;
    b.fake.last = car({ over: true });
    b.go(300);
    expect(said()).toBe(1);
    b.fake.last = car(); b.go(5); b.fake.last.bogged = true; b.go(5);
    expect(said()).toBe(1);
    b.fake.last = car({ x: 500 }); b.go(5); b.fake.last.bogged = true; b.go(5);
    expect(said()).toBe(2);
  });

  it("brings a car left far away to you, or to the mark, and asks more for it", () => {
    const b = make();
    b.fake.last = car({ x: 9000 });
    b.fake.mark({ x: -4000, z: 0, name: T("There", "هناك") });
    const by = Object.fromEntries(b.w.choices().map(c => [c.to, c.fils]));
    expect(b.w.choices()[0]!.to).toBe("me");
    expect(by.me).toBeGreaterThan(by.road!);
    expect(by.mark).toBeGreaterThanOrEqual(by.me!);
    b.w.send("me"); b.go(400, () => b.w.state === "idle");
    expect(Math.hypot(b.fake.last.x, b.fake.last.z)).toBeLessThan(20);
  });

  it("gives the money back if it's called off, the car's gone, you won't step out, it can't be done, or the game's closed", () => {
    for (const how of ["cancel", "gone", "driven", "never", "closed"]) {
      const b = make(), had = b.balance();
      b.fake.last = car({ wrecked: true, driven: how === "driven" });
      if (how === "never") b.fake.lifting = Infinity;
      b.w.send(); b.go(3);
      expect(b.balance()).toBeLessThan(had);
      if (how === "cancel") { b.w.cancel(); b.w.cancel(); }
      if (how === "gone") b.fake.last = null;
      if (how === "closed") { expect(make(make(b.saved()).saved()).balance()).toBe(had); continue; }
      b.go(600, () => b.w.state === "idle");
      expect(b.w.state, how).toBe("idle");
      expect(b.balance(), how).toBe(had);
    }
  });

  it("with no car, or no street for miles, says so or does its best", () => {
    const b = make();
    expect(b.w.send()).not.toBeNull();
    b.fake.streets = false; b.fake.last = car({ over: true });
    expect(b.w.send()).toBeNull();
    b.go(400, () => b.w.state === "idle");
    expect(b.fake.last.over).toBe(false);
  });
});
