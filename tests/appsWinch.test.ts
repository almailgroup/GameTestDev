import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pocket } from "./helpers/apps";
import { fakePage } from "./helpers/phone";
import { setTongue } from "../src/engine/phone/kit/words";

beforeEach(() => { vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {}); const m = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }); });
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });

const stuck = (p: Pocket) => { p.world.last = { key: "k1", x: 300, z: 0, over: false, sunk: false, bogged: true, wrecked: false, driven: false, upright: true, yaw: 0, speed: 0 }; };

describe("the recovery truck, by a controller alone", () => {
  it("a car in the sand: two presses, and it's on the street", async () => {
    const p = await Pocket.out(), h = p.hand, had = p.fils;
    stuck(p);
    await p.launch("winch");
    expect(p.says("Stuck in soft sand")).toBe(true);
    const c = p.s.winch.choices()[0]!;
    await h.pad({ press: true }, 1);
    expect(p.s.winch.state).toBe("coming");
    expect(p.fils).toBe(had - c.fils);
    await p.time(400, () => p.s.winch.state === "working");
    expect(p.says("Fetching your car")).toBe(true);
    await p.time(200, () => p.s.winch.state === "idle");
    expect(p.world.last!.bogged).toBe(false);
    expect(p.says("Your car's ready")).toBe(true);
    await h.pad({ back: true }, 1);
    expect(h.ui.front).toBe(null);
  });
  it("to somewhere else; and called off for all the money", async () => {
    const p = await Pocket.out(), h = p.hand, had = p.fils;
    stuck(p);
    await p.launch("winch");
    await h.reach("to-road");
    await h.reach("action");
    expect(p.fils).toBeLessThan(had);
    await h.reach("Cancel"); await h.reach("Cancel it");
    expect(p.s.winch.state).toBe("idle");
    expect(p.fils).toBe(had);
  });
  it("told of trouble: the banner opens it; no car, no money: says so (in Arabic)", async () => {
    const p = await Pocket.out(), h = p.hand;
    await p.launch("winch");
    expect(p.says("You haven't driven a car yet")).toBe(true);
    stuck(p); await p.time(2);
    expect(p.says("Stuck in soft sand")).toBe(true);
    h.ui.settings.set("tongue", "ar"); h.ui.bank.state.balances.current = 5; await h.run(0.5);
    await h.press("action");
    expect(p.says("الرصيد ما يكفي")).toBe(true);
    expect(p.fils).toBe(5);
  });
});
