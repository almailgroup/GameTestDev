import { describe, expect, it } from "vitest";
import { Options } from "../src/engine/core/options";
import { isCool, WEATHER, WEATHER_NAMES, type WeatherName } from "../src/world/env/Environment";
import { emptyHearing, emptyMix, mixAt } from "../src/engine/audio/mix";

/** The weathers to choose from, and what each brings with it. */
const names = Object.keys(WEATHER) as WeatherName[];

describe("the weather", () => {
  it("each has a name, can be chosen, and is within its bounds", () => {
    expect(names.length).toBe(10);
    expect(Object.keys(WEATHER_NAMES).sort()).toEqual([...names].sort());
    expect(new Set(Object.values(WEATHER_NAMES)).size).toBe(names.length);
    const kept = new Options();
    for (const n of names) { kept.set("world.weather", n); expect(kept.get("world.weather")).toBe(n); }
    for (const n of names) for (const k of ["cover", "wisp", "mute", "under", "wet", "dust", "shadow", "rain", "storm", "mist"] as const) {
      expect(WEATHER[n][k], `${n}.${k}`).toBeGreaterThanOrEqual(0);
      expect(WEATHER[n][k], `${n}.${k}`).toBeLessThanOrEqual(1);
    }
  });

  it("goes from a clear sky to a covered one, step by step", () => {
    const cover = (["clear", "few", "partly", "cloudy", "overcast"] as const).map(n => WEATHER[n].cover);
    for (let i = 1; i < cover.length; i++) expect(cover[i]! - cover[i - 1]!).toBeGreaterThan(0.1);
  });

  it("rains only from a covered sky, onto wet ground; lightning only in the storm; people dress for it", () => {
    for (const n of names) {
      const w = WEATHER[n];
      if (w.rain > 0) { expect(w.cover).toBeGreaterThan(0.5); expect(w.wet).toBeGreaterThan(0.7); expect(isCool(n)).toBe(true); }
      if (w.storm > 0) expect(n).toBe("storm");
    }
    expect(isCool("clear")).toBe(false);
  });

  it("is heard: rain all round on foot, drumming on the roof in a car, and no birds in it", () => {
    const h = emptyHearing(), out = emptyMix();
    h.hour = 6.5;
    mixAt(h, out);
    const birds = out.birds.gain;
    expect(out.rain.gain).toBe(0);
    h.rain = 1;
    mixAt(h, out);
    const open = out.rain.gain;
    expect(open).toBeGreaterThan(0.3);
    expect(out.roof.gain).toBe(0);
    expect(out.birds.gain).toBeLessThan(birds * 0.2);
    h.driving = 1;
    mixAt(h, out);
    expect(out.rain.gain).toBeLessThan(open * 0.5);
    expect(out.roof.gain).toBeGreaterThan(0.2);
  });
});
