import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pocket } from "./helpers/apps";
import { fakePage } from "./helpers/phone";
import { setTongue } from "../src/engine/phone/kit/words";

beforeEach(() => { vi.stubGlobal("document", fakePage()); vi.stubGlobal("Path2D", class {}); const m = new Map<string, string>(); vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }); });
afterEach(() => { setTongue("en"); vi.unstubAllGlobals(); });

const MARINA = { id: "marina-mall" };

describe("the taxi, by a controller alone", () => {
  it("called, got into, taken there: from the home screen to the kerb", async () => {
    const p = await Pocket.out(), h = p.hand, had = p.fils, to = p.s.maps.landmarks(3)[1]!.place;
    await p.launch("taxi");
    expect(p.says("Where to?")).toBe(true);
    await h.reach(`to-${to.id}`);
    // (the button's what's highlighted: one more press calls it)
    expect(h.ui.page!.focused()!.key).toBe("action");
    const [q] = p.s.taxi.quote(to);
    await h.pad({ press: true }, 1);
    expect(p.s.taxi.state).toBe("coming");
    expect(p.fils).toBe(had - q!.fils);
    expect(p.says("On its way")).toBe(true);
    await p.time(300, () => p.s.taxi.state === "here");
    expect(p.says("Your taxi's here")).toBe(true);
    await h.reach("action");
    expect(p.s.taxi.state).toBe("riding");
    expect(p.says(`To ${to.name.en}`)).toBe(true);
    await p.time(4000, () => p.s.taxi.state === "idle");
    expect(Math.hypot(p.world.me.x - to.x, p.world.me.z - to.z)).toBeLessThan(200);
    expect(p.says("You're there")).toBe(true);
    await h.pad({ back: true }, 1);
    expect(h.ui.front).toBe(null);
  });
  it("a limousine with the shoulder button; called off before it comes, for all the money", async () => {
    const p = await Pocket.out(), h = p.hand, had = p.fils, to = p.s.maps.landmarks(3)[1]!.place;
    await p.launch("taxi"); await h.reach(`to-${to.id}`); await h.pad({ tab: 1 });
    expect(p.says("Call a limousine")).toBe(true);
    await h.reach("action");
    expect(p.s.taxi.ride!.cls).toBe("limo");
    expect(p.fils).toBe(had - p.s.taxi.quote(to)[1]!.fils);
    await h.reach("Cancel taxi"); await h.reach("Cancel taxi");
    expect(p.s.taxi.state).toBe("idle");
    expect(p.fils).toBe(had);
    expect(p.says("Taxi called off")).toBe(true);
  });
  it("on the way: somewhere else, then out; and another, skipped", async () => {
    const p = await Pocket.out(), h = p.hand, [, to, other] = p.s.maps.landmarks(6).map(r => r.place);
    const ride = async () => { await h.reach(`to-${p.s.maps.landmarks(12)[10]!.place.id}`, false); await h.reach(`to-${to!.id}`); await h.reach("action"); await p.time(300, () => p.s.taxi.state === "here"); await h.reach("action"); expect(p.s.taxi.state).toBe("riding"); };
    await p.launch("taxi"); await ride();
    await h.reach("Go somewhere else");
    await h.reach(`to-${other!.id}`);
    await h.reach("Go there instead");
    expect(p.s.taxi.ride!.en).toBe(other!.name.en);
    expect(p.says(`To ${other!.name.en}`)).toBe(true);
    const had = p.fils;
    await h.reach("Get out here"); await h.reach("Get out");
    expect(p.s.taxi.state).toBe("idle");
    expect(p.fils).toBeGreaterThan(had);
    await ride();
    await h.reach("Skip the ride");
    expect(p.s.taxi.state).toBe("idle");
    // (back at the list from its top: what's happened is seen, and so is what's highlighted)
    const at = new Float64Array(4); h.ui.page!.focused()!.place(at);
    expect(at[1]).toBeGreaterThan(100); expect(h.ui.page!.scroller()!.kept!.scroll!.x).toBe(0);
    expect(Math.hypot(p.world.me.x - to!.x, p.world.me.z - to!.z)).toBeLessThan(5);
  });
  it("somewhere you've been: straight there", async () => {
    const p = await Pocket.out(), h = p.hand, to = p.s.places.get(MARINA.id)!;
    p.world.me.x = to.x; p.world.me.z = to.z; await p.time(4);
    expect(p.s.maps.hasBeen(MARINA.id)).toBe(true);
    p.world.me.x = to.x + 900; await p.time(1);
    await p.launch("taxi"); await h.reach(`to-${MARINA.id}`);
    await h.pad({ extra: true }, 1);
    expect(p.world.me.x).toBe(to.x);
    expect(p.s.taxi.state).toBe("idle");
  });
  it("no street, no money: says why, and nothing's taken", async () => {
    const p = await Pocket.out(), h = p.hand, had = p.fils, to = p.s.maps.landmarks(3)[1]!.place;
    p.world.streets = false;
    await p.launch("taxi"); await h.reach(`to-${to.id}`); await h.reach("action");
    expect(p.says(/Walk to the nearest road/)).toBe(true);
    await h.reach("OK");
    p.world.streets = true; h.ui.bank.state.balances.current = 10;
    await h.reach("action");
    expect(p.says("Not enough in your account")).toBe(true);
    expect(p.fils).toBe(10); expect(had).toBeGreaterThan(10);
  });
  it("in Arabic, by touch", async () => {
    const p = await Pocket.out(), h = p.hand, to = p.s.maps.landmarks(3)[1]!.place;
    h.ui.settings.set("tongue", "ar"); await h.run(0.5);
    await h.press("icon-taxi"); await h.press(`to-${to.id}`); await h.press("action");
    expect(p.s.taxi.state).toBe("coming");
    expect(p.says("في الطريق إليك")).toBe(true);
  });
});
