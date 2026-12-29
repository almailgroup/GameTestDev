import { describe, expect, it } from "vitest";
import { companyOf, eveningOfThem, seating, thereAt, type Place } from "../src/world/real/diwaniyas/company";
import { keeperOf, keepsFrom, keepsNight, SORTS, type Keeper } from "../src/world/real/diwaniyas/keepers";

// Who comes to a diwaniya, when, and where they sit (src/world/real/diwaniyas/company.ts).
const keepers: Keeper[] = [];
for (let s = 1; s < 260; s++) { const k = keeperOf(keepsFrom(s * 7331, s, true, 40)); if (k) keepers.push(k); }

describe("who comes", () => {
  it("is the same people in the same clothes every evening, and nobody's name twice in a room", () => {
    for (const k of keepers) {
      const a = companyOf(k);
      expect(JSON.stringify(companyOf({ ...k }))).toBe(JSON.stringify(a));
      expect(a.map(p => p.role).slice(0, 3)).toEqual(["host", "pours", "eldest"]);
      expect(new Set(a.map(p => p.name.en)).size).toBe(a.length);
      expect(Math.max(...a.map(p => p.years))).toBe(a[2]!.years);
      for (const p of a) { expect(p.years).toBeGreaterThan(16); expect(p.years).toBeLessThan(85); expect(p.woman).toBe(k.women); }
    }
  });
  it("differs from house to house", () => {
    const rooms = new Set(keepers.map(k => companyOf(k).slice(0, 4).map(p => p.name.en + p.years + p.wears).join()));
    expect(rooms.size).toBeGreaterThan(keepers.length * 0.97);
    expect(new Set(keepers.map(k => k.sort)).size).toBeGreaterThanOrEqual(SORTS.length - 1);
  });
  it("comes over the evening and has all gone by the end of it; the host and whoever pours stay throughout", () => {
    for (const k of keepers) for (let week = 0; week < 3; week++) {
      const e = eveningOfThem(k, 4, week);
      expect(e.length).toBeLessThanOrEqual(k.guests);
      expect(e.length).toBeGreaterThanOrEqual(3);
      for (const s of e) { expect(s.to).toBeLessThanOrEqual(k.to); expect(s.to - s.from).toBeGreaterThan(0.3); if (s.who.role !== "host" && s.who.role !== "pours") expect(s.from).toBeGreaterThanOrEqual(k.from); }
      expect(JSON.stringify(eveningOfThem(k, 4, week))).toBe(JSON.stringify(e));
    }
    const k = keepers.find(q => keepsNight(q.nights, 4) && q.to < 24)!;
    expect(thereAt(k, 4, 15)).toEqual([]);
    expect(thereAt(k, 4, (k.from + k.to) / 2).length).toBeGreaterThan(3);
    // (not the same faces at the same minute every week)
    const weeks = new Set([0, 1, 2, 3, 4].map(w => eveningOfThem(k, 4, w).map(s => s.who.n + s.from.toFixed(2)).join()));
    expect(weeks.size).toBe(5);
  });
});

describe("where they sit", () => {
  // (a room 8 by 6, its door in the middle of the south side; places round the other three)
  const places: Place[] = [];
  for (let x = -3.3; x <= 3.3; x += 0.7) places.push({ x, z: 5.6, yaw: Math.PI });
  for (let z = 1; z <= 4.8; z += 0.7) places.push({ x: -3.6, z, yaw: Math.PI / 2 }, { x: 3.6, z, yaw: -Math.PI / 2 });
  it("the eldest at the head of the room, the host by the door, a place kept by the eldest till last", () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = seating(places, { x: 0, z: 0 }, { x: 3, z: 0.5 }, seed), all = [s.eldest, s.host, s.pours, ...s.rest];
      expect(new Set(all).size).toBe(places.length);
      const d = (i: number) => Math.hypot(places[i]!.x, places[i]!.z);
      expect(places[s.eldest]!.z).toBeGreaterThan(5);
      expect(Math.abs(places[s.eldest]!.x)).toBeLessThan(1.8);
      expect(d(s.host)).toBeLessThan(4.6);
      expect(Math.hypot(places[s.pours]!.x - 3, places[s.pours]!.z - 0.5)).toBeLessThan(1.6);
      const last = places[s.rest.at(-1)!]!, e = places[s.eldest]!;
      expect(Math.hypot(last.x - e.x, last.z - e.z)).toBeLessThan(1.1);
    }
  });
});
