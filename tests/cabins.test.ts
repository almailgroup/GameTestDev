import { describe, expect, it } from "vitest";
import { driverAtAGlance, driverOf } from "../src/playground/drive/TrafficCabs";
import { aboardBits, glance, HEAD } from "../src/world/traffic/cabins";

describe("who's seen through a car's glass from afar", () => {
  it("a bit for each seat, no more than nine of them", () => {
    expect(aboardBits([{ row: 0, side: 1 }])).toBe(1);
    expect(aboardBits([{ row: 0, side: 1 }, { row: 0, side: -1 }, { row: 1, side: 0 }, { row: 2, side: -1 }])).toBe(1 | 2 | 32 | 128);
    expect(aboardBits([{ row: 3, side: 1 }])).toBe(0);
  });

  it("the driver's clothes and head, whole in the number a car carries", () => {
    const g = glance("#f3a81f", HEAD.cap) + 511;
    expect(Math.fround(g)).toBe(g);
    expect(g & 511).toBe(511);
    const seen = g >> 9;
    expect((seen >> 12) - 1).toBe(HEAD.cap);
    expect([(seen >> 8) & 15, (seen >> 4) & 15, seen & 15]).toEqual([14, 10, 2]);
  });

  it("the same person as close by: a dishdasha's white, a ghutra on whoever has one", () => {
    let robed = 0, bare = 0;
    for (let uid = 1; uid < 160; uid++) {
      const { params } = driverOf(uid, false), dress = params.look.wear!.dress, seen = driverAtAGlance(uid, false) >> 9, head = (seen >> 12) - 1;
      if (dress === "dishdashaShemagh" || dress === "dishdasha") {
        robed++;
        expect(head, dress).toBe(dress === "dishdasha" ? HEAD.white : HEAD.checked);
        expect((seen >> 4) & 15, "a light cloth").toBeGreaterThan(10);
      } else if (head === HEAD.hair) bare++;
    }
    expect(robed).toBeGreaterThan(10);
    expect(bare).toBeGreaterThan(10);
  });
});
