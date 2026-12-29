import { describe, expect, it } from "vitest";
import { onWheel, Pocket, ROOM } from "../src/game/body/pocket";
import { FRESH, Vitals, WELL_FED, type Doing } from "../src/game/body/vitals";

const mild: Doing = { effort: "walk", temp: 24, sun: 1, cool: false }, july: Doing = { effort: "walk", temp: 46, sun: 1, cool: false };
const go = (v: Vitals, secs: number, d: Doing, hz = 60) => { for (let i = 0; i < secs * hz; i++) v.step(1 / hz, d); };

describe("the player's body", () => {
  it("sprints about a quarter of a minute, then jogs until some breath is back", () => {
    const v = new Vitals();
    let t = 0;
    while (v.canSprint && t < 60) { v.step(1 / 60, { ...mild, effort: "sprint" }); t += 1 / 60; }
    expect(t).toBeGreaterThan(12); expect(t).toBeLessThan(17);
    go(v, 1.1, { ...mild, effort: "still" });
    expect(v.s.breath).toBe(0);
    go(v, 1, { ...mild, effort: "still" });
    expect(v.canSprint).toBe(false);
    go(v, 1.5, { ...mild, effort: "still" });
    expect(v.canSprint).toBe(true);
  });
  it("gets its breath back fastest sitting, then standing, then walking", () => {
    const after = (effort: Doing["effort"]) => { const v = new Vitals({ ...FRESH, breath: 0 }); go(v, 3, { ...mild, effort }); return v.s.breath; };
    expect(after("sit")).toBeGreaterThan(after("still"));
    expect(after("still")).toBeGreaterThan(after("walk"));
  });
  it("is the same at 30, 60 and 120 frames a second", () => {
    const of = (hz: number) => { const v = new Vitals(); go(v, 8, { ...july, effort: "sprint" }, hz); go(v, 4, july, hz); return v.s; };
    const a = of(30), b = of(60), c = of(120);
    for (const k of ["breath", "water", "heat"] as const) { expect(Math.abs(a[k] - b[k])).toBeLessThan(0.6); expect(Math.abs(c[k] - b[k])).toBeLessThan(0.6); }
  });
  it("only heats up in a hot day's sun; shade cools, a cold room cools faster", () => {
    const winter = new Vitals(); go(winter, 120, { ...mild, effort: "run" }); expect(winter.s.heat).toBe(0);
    const v = new Vitals(); go(v, 60, { ...july, effort: "sprint" }); expect(v.s.heat).toBeGreaterThan(80);
    const shade = new Vitals({ ...v.s }), room = new Vitals({ ...v.s });
    go(shade, 4, { ...july, sun: 0 }); go(room, 4, { ...july, cool: true });
    expect(shade.s.heat).toBeLessThan(v.s.heat - 15);
    expect(room.s.heat).toBeLessThan(shade.s.heat - 20);
  });
  it("thirsts slowly, faster at a summer noon, hardly at all indoors; and thirsty has less breath", () => {
    const left = (d: Doing) => { const v = new Vitals(); go(v, 600, d, 10); return 100 - v.s.water; };
    expect(left(mild)).toBeCloseTo(10, 0); expect(left(july)).toBeCloseTo(28, 0); expect(left({ ...july, cool: true })).toBeCloseTo(3, 0);
    const v = new Vitals({ ...FRESH, water: 20 }); v.step(1 / 60, mild);
    expect(v.s.breath).toBe(80); expect(v.want).toBe("water");
    v.drink(35); go(v, 6, { ...mild, effort: "still" }); expect(v.s.breath).toBe(100); expect(v.want).toBeNull();
  });
  it("never dies of hunger, thirst or heat", () => {
    const v = new Vitals({ ...FRESH, water: 0, food: 0, heat: 100 });
    go(v, 1200, { ...july, effort: "run" }, 5);
    expect(v.s.health).toBe(100);
  });
  it("is well fed for a quarter of an hour after a meal, not a snack", () => {
    const v = new Vitals({ ...FRESH, food: 40 });
    v.eat(20); expect(v.wellFed).toBe(false);
    v.eat(60, true); go(v, WELL_FED - 2, mild, 5); expect(v.wellFed).toBe(true); go(v, 4, mild, 5); expect(v.wellFed).toBe(false);
  });
  it("tires less the more it's run, at most 28 % less", () => {
    const spent = (stride: number) => { const v = new Vitals({ ...FRESH, stride }); go(v, 5, { ...mild, effort: "sprint" }); return 100 - v.s.breath; };
    expect(spent(400) / spent(0)).toBeCloseTo(0.72, 2);
    const v = new Vitals(); v.step(1, { ...mild, ran: 10_000 }); expect(v.endurance).toBe(2);
  });
  it("won't do what there's no breath for", () => {
    const v = new Vitals({ ...FRESH, breath: 5 });
    expect(v.spend(8)).toBe(false); expect(v.s.breath).toBe(5); expect(v.spend(5)).toBe(true);
  });
});

describe("the pockets", () => {
  it("hold so much and no more, and are used up, but the cap", () => {
    const p = new Pocket();
    expect(p.put("water", 9)).toBe(ROOM.water - 2);
    for (let i = 0; i < ROOM.water; i++) expect(p.use()).toBe("water");
    expect(p.use()).toBeNull();
    p.pick("cap"); expect(p.use()).toBe("cap"); expect(p.s.shaded).toBe(true); p.use(); expect(p.s.shaded).toBe(false); expect(p.has("cap")).toBe(1);
  });
  it("are picked by where the stick points", () => {
    expect([onWheel(0, -1, 4), onWheel(1, 0, 4), onWheel(0, 1, 4), onWheel(-1, 0, 4), onWheel(0.1, 0.1, 4)]).toEqual([0, 1, 2, 3, null]);
    expect(onWheel(-0.1, -1, 4)).toBe(0);
  });
});
