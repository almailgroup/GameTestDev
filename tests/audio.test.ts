import { beforeEach, describe, expect, it, vi } from "vitest";
import { Kit } from "../src/world/kit/Kit";
import * as desert from "../src/world/kit/lib/desert";
import * as shops from "../src/world/kit/lib/commerce";
import { clearSounds, SOUND_SPOTS } from "../src/world/env/soundSpots";
import { DAY, daily, emptyHearing, emptyMix, falloff, generatorOn, mixAt, panOf, VOICES, type Hearing, type Mix } from "../src/engine/audio/mix";
import { Density, nearestOf, SegmentIndex, urbanity } from "../src/engine/audio/places";

/** a listener at the origin facing −z (north on screen), nothing round it */
function quiet(over: Partial<Hearing> = {}): Hearing {
  return Object.assign(emptyHearing(), { lx: 0, lz: 0, fx: 0, fz: -1, urban: 1, wind: 11, windX: 1, windZ: 0 }, over);
}
const at = (d: number, x = 0, z = -d) => ({ d, x, z });
const mix = (h: Hearing): Mix => mixAt(h, emptyMix());

describe("the day's curves", () => {
  it("wraps round midnight and runs straight between its hours", () => {
    expect(daily([[0, 0], [12, 1], [24, 0]], 6)).toBeCloseTo(0.5);
    expect(daily([[0, 0], [12, 1], [24, 0]], 30)).toBeCloseTo(0.5);
    expect(daily([[0, 0], [12, 1], [24, 0]], -6)).toBeCloseTo(0.5);
  });
  it("has the rushes and the midday lull on the roads, and the quiet before dawn", () => {
    const t = (h: number) => daily(DAY.traffic, h);
    expect(t(7.3)).toBeGreaterThan(t(11.5) + 0.4);
    expect(t(14.4)).toBeGreaterThan(t(11.5) + 0.4);
    expect(t(22)).toBeGreaterThan(t(4.5) + 0.5);
    expect(t(4.5)).toBeLessThan(0.15);
  });
});

describe("distance and side", () => {
  it("falls off past the reference distance and is gone by the furthest", () => {
    expect(falloff(3, 10, 200)).toBe(1);
    expect(falloff(20, 10, 200)).toBeCloseTo(0.5);
    expect(falloff(200, 10, 200)).toBe(0);
    expect(falloff(Infinity, 10, 200)).toBe(0);
  });
  it("pans a sound to the side it's on, for the way the camera faces", () => {
    const h = quiet();
    expect(panOf(h, 50, 0)).toBeGreaterThan(0.8);
    expect(panOf(h, -50, 0)).toBeLessThan(-0.8);
    expect(Math.abs(panOf(h, 0, -50))).toBeLessThan(1e-9);
    // (turned to face +x, what was on the right is ahead)
    expect(Math.abs(panOf(quiet({ fx: 1, fz: 0 }), 50, 0))).toBeLessThan(1e-9);
  });
});

describe("the mix", () => {
  it("is quiet where there's nothing round (but the wind)", () => {
    const m = mix(quiet());
    for (const v of VOICES) if (v !== "wind" && v !== "city") expect(m[v].gain, v).toBe(0);
    expect(m.wind.gain).toBeGreaterThan(0);
  });

  it("has the souq talking and its grill sizzling in the evening, nearly silent before dawn", () => {
    const souq = (hour: number) => mix(quiet({ hour, chatter: [at(10), at(25, 20, -15)], grill: at(12, 8, -9) }));
    const eve = souq(20), dawn = souq(4);
    expect(eve.chatterA.gain).toBeGreaterThan(0.6);
    expect(eve.chatterB.gain).toBeGreaterThan(0.2);
    expect(eve.grill.gain).toBeGreaterThan(0.2);
    expect(dawn.chatterA.gain).toBeLessThan(eve.chatterA.gain * 0.1);
    expect(dawn.grill.gain).toBe(0);
    // and from a few streets off it's faint, from across town not there
    expect(mix(quiet({ hour: 20, chatter: [at(150), at(170)] })).chatterA.gain).toBeLessThan(0.1);
    expect(mix(quiet({ hour: 20, chatter: [at(400), at(420)] })).chatterA.gain).toBe(0);
  });

  it("peaks the city's hum at night on the commercial strips, and drops it before dawn", () => {
    const city = (hour: number, commercial: number) => mix(quiet({ hour, commercial })).city.gain;
    expect(city(22, 1)).toBeGreaterThan(city(13, 1));
    expect(city(22, 1)).toBeGreaterThan(city(22, 0) * 1.8);
    expect(city(5, 1)).toBeLessThan(city(22, 1) * 0.3);
    expect(city(5, 0)).toBeLessThan(city(13, 0));
    // (none of it out in the desert)
    expect(mix(quiet({ hour: 22, commercial: 1, urban: 0 })).city.gain).toBe(0);
  });

  it("has a camp's talk low round its fire, on foot only", () => {
    const fire = mix(quiet({ hour: 20, company: 1 })).talk.gain;
    expect(fire).toBeGreaterThan(0.05); expect(fire).toBeLessThan(mix(quiet({ hour: 20, commercial: 1 })).talk.gain * 0.5);
    expect(mix(quiet({ hour: 20, company: 1, driving: 1 })).talk.gain).toBe(0); expect(mix(quiet({ hour: 20, company: 0 })).talk.gain).toBe(0);
  });

  it("has people talking only on foot, in a crowd: never in a car, whatever the hour", () => {
    for (const hour of [9, 14, 20, 23]) {
      const h = { hour, chatter: [at(10), at(20)] as [ReturnType<typeof at>, ReturnType<typeof at>] };
      expect(mix(quiet({ ...h, commercial: 1 })).talk.gain).toBeGreaterThan(0.2);
      // (two or three passers-by aren't a crowd)
      expect(mix(quiet({ ...h, commercial: 0.25 })).talk.gain).toBe(0);
      const car = mix(quiet({ ...h, commercial: 1, driving: 1 }));
      for (const v of ["talk", "chatterA", "chatterB"] as const) expect(car[v].gain, v).toBe(0);
      // and the city's no more than a low rumble
      expect(car.city.tone).toBe(0);
      expect(car.city.gain).toBeLessThan(mix(quiet({ ...h, commercial: 1 })).city.gain * 0.5);
    }
  });

  it("hums with the ring roads at rush hour, less in the midday lull, and from their side", () => {
    const road = (hour: number, d: number) => mix(quiet({ hour, highway: at(d, d, 0) })).roar;
    expect(road(7.3, 100).gain).toBeGreaterThan(road(11.5, 100).gain * 2);
    expect(road(7.3, 100).gain).toBeGreaterThan(road(7.3, 1000).gain * 3);
    expect(road(7.3, 100).pan).toBeGreaterThan(0.3);
    // (and duller the further off it is)
    expect(road(7.3, 800).tone).toBeLessThan(road(7.3, 60).tone);
    // the cars going by, as loud as they are close and fast
    const by = (energy: number) => mix(quiet({ cars: { energy, x: -10, z: 0 } })).hiss;
    expect(by(1).gain).toBeGreaterThan(by(0.05).gain);
    expect(by(1).pan).toBeLessThan(0);
  });

  it("laps waves at the seawall only near the water, from the sea's side", () => {
    const sea = (d: number) => mix(quiet({ sea: { d, x: -d, z: 0 } })).waves;
    expect(sea(5).gain).toBeGreaterThan(0.3);
    expect(sea(5).pan).toBeLessThan(-0.3);
    expect(sea(60).gain).toBeLessThan(sea(5).gain * 0.3);
    expect(sea(400).gain).toBe(0);
  });

  it("whistles over the dunes only in the open desert, and blows hard in a dust storm", () => {
    const calmCity = mix(quiet({ hour: 14, urban: 1, wind: 16 }));
    const dunes = mix(quiet({ hour: 14, urban: 0, wind: 16, t: 20 }));
    const toz = mix(quiet({ hour: 14, urban: 0, wind: 34, dust: 1, t: 20 }));
    expect(calmCity.whistle.gain).toBe(0);
    expect(dunes.wind.gain).toBeGreaterThan(calmCity.wind.gain);
    expect(toz.wind.gain).toBeGreaterThan(dunes.wind.gain * 1.4);
    expect(toz.whistle.gain).toBeGreaterThan(dunes.whistle.gain);
    // (the city's wind is the low rush over concrete, the desert's the sandy hiss)
    expect(dunes.wind.tone).toBeGreaterThan(calmCity.wind.tone + 0.4);
  });

  it("crackles the camps' fire pits from dusk, and runs a generator now and then", () => {
    const camp = (hour: number, t = 0) => mix(quiet({ hour, t, urban: 0, fire: at(15), generator: at(40), gen: 3 }));
    expect(camp(21).fire.gain).toBeGreaterThan(0.2);
    expect(camp(12).fire.gain).toBe(0);
    // over a night, the generator is on most of the time but not all of it; by day less
    let night = 0, day = 0;
    for (let t = 0; t < 150 * 200; t += 150) { if (generatorOn(3, t, 21)) night++; if (generatorOn(3, t, 11)) day++; }
    expect(night / 200).toBeGreaterThan(0.75);
    expect(night / 200).toBeLessThan(1);
    expect(day).toBeLessThan(night * 0.6);
    let t = 0;
    while (!generatorOn(3, t, 21)) t += 150;
    expect(camp(21, t).generator.gain).toBeGreaterThan(0.05);
  });

  it("fades the ground's sounds from high above", () => {
    const h = { hour: 20, chatter: [at(10), at(20)] as [ReturnType<typeof at>, ReturnType<typeof at>], highway: at(100) };
    expect(mix(quiet({ ...h, alt: 400 })).chatterA.gain).toBe(0);
    expect(mix(quiet({ ...h, alt: 400 })).roar.gain).toBeLessThan(mix(quiet(h)).roar.gain);
  });
});

describe("where the sounds are", () => {
  it("finds the nearest point on the highways", () => {
    const idx = new SegmentIndex([{ pts: [[0, 0], [1000, 0]] }, { pts: [[0, 600], [0, 2000]] }]);
    const o = { d: 0, x: 0, z: 0 };
    idx.nearest(300, 120, 2000, o);
    expect(o.d).toBeCloseTo(120);
    expect(o.x).toBeCloseTo(300);
    expect(o.z).toBeCloseTo(0);
    idx.nearest(-40, 1500, 2000, o);
    expect(o.d).toBeCloseTo(40);
    idx.nearest(5000, 5000, 1000, o);
    expect(o.d).toBe(Infinity);
  });
  it("counts how busy a street is", () => {
    const shops = new Density([{ x: 0, z: 0, w: 2 }, { x: 30, z: 0, w: 2 }, { x: 900, z: 0, w: 5 }]);
    expect(shops.at(0, 0, 100)).toBeCloseTo(2 + 2 * 0.7);
    expect(shops.at(500, 0, 100)).toBe(0);
  });
  it("is built-up in the city and the towns, open desert between", () => {
    const u = urbanity({ x0: 0, z0: 0, size: 1000 }, [{ x: 5000, z: 0, r: 200 }]);
    expect(u(500, 500)).toBe(1);
    expect(u(1000 + 750, 500)).toBeCloseTo(0.5);
    expect(u(3000, 500)).toBe(0);
    expect(u(5100, 0)).toBeCloseTo(0.8);
  });
  it("keeps the nearest few, nearest first", () => {
    const outs = [{ d: 0, x: 0, z: 0 }, { d: 0, x: 0, z: 0 }];
    const i = nearestOf([{ x: 50, z: 0 }, { x: 10, z: 0 }, { x: 30, z: 0 }], 0, 0, outs);
    expect(i).toBe(1);
    expect(outs.map(o => o.d)).toEqual([10, 30]);
    expect(nearestOf([], 0, 0, outs)).toBe(-1);
    expect(outs[0]!.d).toBe(Infinity);
  });
});

describe("the builders write the sounds down", () => {
  beforeEach(() => clearSounds());
  it("a camp's fire pit and generator, the souq's alley and grill, where they're built", () => {
    // (the souq's signs are drawn on a canvas: any will do here)
    const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: () => true });
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
    const k = new Kit("test");
    k.place(1000, 0, -500, Math.PI / 2, () => desert.camp(k, 50, 40, 4));
    k.place(-300, 0, 200, 0, () => { shops.souqAlley(k, 40, 90); shops.grillSeating(k, 95); });
    k.build();
    const of = (kind: string) => SOUND_SPOTS.list.filter(s => s.kind === kind);
    expect(of("fire")).toHaveLength(1);
    expect(of("generator")).toHaveLength(1);
    expect(Math.hypot(of("fire")[0]!.x - 1000, of("fire")[0]!.z + 500)).toBeLessThan(10);
    expect(Math.hypot(of("generator")[0]!.x - 1000, of("generator")[0]!.z + 500)).toBeLessThan(40);
    expect(of("chatter").map(s => [s.x, s.z])).toEqual([[-310, 200], [-290, 200]]);
    expect(Math.hypot(of("grill")[0]!.x + 300 - 2.4, of("grill")[0]!.z - 200 + 4.2)).toBeLessThan(0.01);
    vi.unstubAllGlobals();
  });
});

describe("the animals", () => {
  const at0 = (hour: number, over: Partial<Hearing> = {}) => mix(quiet({ hour, ...over }));
  it("has birds at first light, crickets after dark, neither in the midday heat", () => {
    expect(at0(6).birds.gain).toBeGreaterThan(0.1);
    expect(at0(6).crickets.gain).toBe(0);
    expect(at0(22, { urban: 0.2 }).crickets.gain).toBeGreaterThan(0.1);
    expect(at0(22).birds.gain).toBe(0);
    for (const v of ["birds", "crickets"] as const) expect(at0(12.5)[v].gain).toBe(0);
  });
  it("has gulls by the water, not inland", () => {
    expect(at0(9, { sea: at(20) }).gulls.gain).toBeGreaterThan(0.1);
    expect(at0(9, { sea: at(600) }).gulls.gain).toBe(0);
    expect(at0(23, { sea: at(20) }).gulls.gain).toBe(0);
  });
});
