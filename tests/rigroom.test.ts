import { describe, expect, it } from "vitest";
import { PARKED_RIGS } from "../src/playground/drive/ParkedRigs";
import { RIGS } from "../src/playground/drive/TrafficCabs";
import { carsInFull, RigRoom, roomFor } from "../src/world/traffic/rigRoom";
import { WHEEL_DETAIL } from "../src/world/traffic/wheels";

const PERIOD = 1 / 120;
const run = (r: RigRoom, seconds: number, dt: number, full = 0) => { for (let t = 0; t < seconds; t += dt) r.update(dt, PERIOD, full); return r.share; };

describe("how many cars are drawn in full", () => {
  it("as many as there may be, a few seconds into frames that keep up", () => {
    const r = new RigRoom();
    expect(run(r, 1, PERIOD)).toBe(0);
    expect(run(r, 12, PERIOD)).toBe(1);
  });

  it("fewer when frames come late, and not straight back again", () => {
    const r = new RigRoom();
    run(r, 12, PERIOD);
    expect(run(r, 0.6, PERIOD * 2)).toBeLessThan(0.9);
    const low = run(r, 2, PERIOD * 2);
    expect(low).toBeLessThan(0.3);
    expect(run(r, 2, PERIOD)).toBeLessThanOrEqual(low);
    expect(run(r, 90, PERIOD)).toBe(1);
  });

  it("one late frame now and then takes none away", () => {
    const r = new RigRoom();
    run(r, 12, PERIOD);
    for (let i = 0; i < 20; i++) { r.update(PERIOD * 3, PERIOD, 0); run(r, 0.5, PERIOD); }
    expect(r.share).toBe(1);
  });

  it("no more than the least in a world thinned out", () => {
    const r = new RigRoom();
    run(r, 12, PERIOD);
    expect(run(r, 1, PERIOD, 1)).toBeCloseTo(0.4);
    expect(run(r, 1, PERIOD, 2)).toBe(0);
    expect(roomFor(5, 12, 0)).toBe(5);
    expect(roomFor(5, 12, 1)).toBe(12);
  });
});

describe("the cars past them", () => {
  it("drawn as closely out past where the real models stop, when there's time; less far when there isn't", () => {
    const was = { ...WHEEL_DETAIL }, parked = { nearMax: 12 };
    try {
      carsInFull(1, parked);
      expect(WHEEL_DETAIL.near).toBeGreaterThan(RIGS.desktop.out + 10);
      expect(WHEEL_DETAIL.nearMax).toBeGreaterThan(RIGS.desktop.max);
      expect(parked.nearMax).toBeGreaterThan(PARKED_RIGS.desktop.max);
      carsInFull(0, parked);
      expect(WHEEL_DETAIL).toEqual(was);
      expect(parked.nearMax).toBe(12);
    } finally { Object.assign(WHEEL_DETAIL, was); }
  });
});
