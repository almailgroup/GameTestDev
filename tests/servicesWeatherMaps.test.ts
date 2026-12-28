import { describe, expect, it } from "vitest";
import { Maps } from "../src/game/services/maps";
import { T } from "../src/game/services/text";
import { dateOf, planOf, planned, SKY_NAMES, tempAt, Weather } from "../src/game/services/weather";
import { WEATHER_NAMES } from "../src/world/env/Environment";
import { bench } from "./services/fake";

describe("the weather's plan", () => {
  it("is the same whenever it's looked at, knows the sky's own weathers, and suits the season", () => {
    expect(Object.keys(SKY_NAMES).sort()).toEqual(Object.keys(WEATHER_NAMES).sort());
    let summerRain = 0, winterDays = 0, wet = 0, dusty = 0;
    for (let d = 0; d < 365; d++) {
      const p = planOf(d), { month } = dateOf(d);
      expect(planOf(d)).toBe(p);
      if (month >= 5 && month <= 8 && p.some(s => s === "winter" || s === "storm")) summerRain++;
      if (month === 11 || month <= 1) { winterDays++; if (p.some(s => s === "winter" || s === "storm")) wet++; }
      if (p.includes("toz")) dusty++;
    }
    expect(summerRain).toBe(0);
    expect(wet / winterDays).toBeGreaterThan(0.06);
    expect(dusty).toBeGreaterThan(12); expect(dusty).toBeLessThan(80);
  });
  it("the days are the calendar's and as hot as Kuwait's, hottest in the afternoon", () => {
    expect(dateOf(0).text.en).toBe("1 March");
    expect(dateOf(31).text.en).toBe("1 April");
    expect(dateOf(364).text.en).toBe("28 February");
    expect(dateOf(365).text.en).toBe("1 March");
    const july = 31 + 30 + 31 + 30 + 14, jan = 306 + 14;
    expect(tempAt(july * 1440 + 15 * 60, "clear")).toBeGreaterThan(42);
    expect(tempAt(jan * 1440 + 6 * 60, "clear")).toBeLessThan(13);
    for (const d of [3, 100, july, jan]) {
      const t = Array.from({ length: 24 }, (_, h) => tempAt(d * 1440 + h * 60, "clear"));
      expect(Math.abs(t.indexOf(Math.max(...t)) - 15)).toBeLessThan(2.1);
      for (let h = 1; h < 24; h++) expect(Math.abs(t[h]! - t[h - 1]!)).toBeLessThan(5);
      expect(Math.abs(t[23]! - tempAt((d + 1) * 1440, "clear"))).toBeLessThan(7);
    }
  });
});

describe("the weather app", () => {
  const make = (from?: Record<string, string>) => { const b = bench(from), w = new Weather(b.shared); b.fake.runs = false; return { ...b, w, go: (secs: number) => b.run(secs, dt => w.tick(dt)) }; };
  it("leaves the sky alone till it's asked to follow the forecast, then what's forecast comes", () => {
    const b = make(); b.fake.sky2 = "partly"; b.go(20);
    expect(b.fake.sky2).toBe("partly");
    expect(b.w.hours().every(h => h.sky === "partly")).toBe(true);
    b.w.auto = true;
    for (let i = 0; i < 40; i++) {
      const [h] = b.w.hours(1);
      b.clock.now = h!.at; b.go(3);
      expect(b.fake.sky2).toBe(h!.sky);
      expect(b.fake.sky2).toBe(planned(b.clock.now));
      b.clock.skip(133);
    }
    expect(make(b.saved()).w.auto).toBe(true);
  });
  it("one chosen by hand takes it off the plan", () => {
    const b = make(); b.w.auto = true; b.go(3); b.fake.sky2 = "toz"; b.go(5);
    expect(b.w.auto).toBe(false);
    expect(b.fake.sky2).toBe("toz");
  });
  it("warns ahead of dust and rain, once for each", () => {
    const b = make(); b.w.auto = true;
    let bad = 0;
    for (let slot = Math.ceil(b.clock.now / 180) + 1, was = planned((slot - 1) * 180); slot < 25 * 8; slot++) { const p = planned(slot * 180); if (["toz", "winter", "storm"].includes(p) && !["toz", "winter", "storm"].includes(was)) bad++; was = p; }
    let said = 0; b.notices.on(n => { if (n.app === "weather") { said++; expect(b.w.warning).not.toBeNull(); } });
    while (b.clock.now < 25 * 1440 - 100) { b.clock.skip(20); b.w.tick(2); }
    expect(said).toBe(bad);
    expect(bad).toBeGreaterThan(1);
    expect(b.w.days().length).toBe(5);
  });
});

describe("the maps", () => {
  const make = (from?: Record<string, string>) => { const b = bench(from), m = new Maps(b.shared); return { ...b, m, go: (secs: number) => b.run(secs, dt => m.tick(dt)) }; };
  it("tell how far, set the mark, keep places and remember where you've been", () => {
    const b = make(); b.go(3);
    expect(b.m.been().map(r => r.place.id)).toEqual(["area:Salmiya"]);
    expect(b.m.route({ x: 12_000, z: 0 }).metres).toBe(12_000);
    b.m.go(b.places.get("towers")!);
    expect(b.m.going!.name).toBe("Kuwait Towers");
    b.m.stop(); expect(b.m.going).toBeNull();
    const p = b.m.keep();
    expect(p.name.en).toMatch(/Salmiya/);
    b.fake.me.x = -5050; b.fake.me.z = -5000; b.go(3);
    expect(b.m.hasBeen("towers")).toBe(true);
    const c = make(b.saved());
    expect(c.m.saved()[0]!.place.name).toEqual(p.name);
    expect(c.m.been().length).toBe(2);
    c.m.forget(p.id); expect(c.m.saved().length).toBe(0);
    for (let i = 0; i < 20; i++) c.m.keep();
    expect(c.m.saved().length).toBe(12);
  });
  it("warn of a speed camera once as it's neared, and not on foot or when told not to", () => {
    const b = make(), said = () => b.notices.state.list.filter(n => n.app === "maps").length;
    b.fake.camera = { limit: 80, metres: 300, key: "c1" }; b.go(3); expect(said()).toBe(0);
    b.fake.me.driving = true; b.fake.me.speed = 25; b.go(10); expect(said()).toBe(1);
    b.fake.camera = { limit: 100, metres: 200, key: "c2" }; b.go(10); expect(said()).toBe(2);
    b.m.warnings = false; b.fake.camera = { limit: 100, metres: 200, key: "c3" }; b.go(10); expect(said()).toBe(2);
  });
  it("the roads are busier in the rush than at three in the morning", () => {
    const { m } = make();
    expect(m.roadsNow(7.5)[0]!.busy).toBeGreaterThan(m.roadsNow(3)[0]!.busy + 0.2);
    expect(m.route({ x: 100, z: 0, ...T("", "") } as { x: number; z: number }).minutes).toBeGreaterThan(0);
  });
});
