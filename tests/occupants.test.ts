import { describe, expect, it } from "vitest";
import { personFor } from "../src/engine/character/people/look";
import { MODELS } from "../src/world/traffic/catalog";
import { MEASURED } from "../src/world/traffic/measured";
import { aboardFor, lookKey, partyOf, unalike, UNMEASURED_SEATS, type SeatAt } from "../src/world/traffic/occupants";
import type { Category } from "../src/world/traffic/catalog";

/*
 * Who's in the traffic's cars (occupants.ts) and where they sit (the seats measured on each model,
 * cabinSeats.ts): a different number from car to car, from the driver alone to every seat taken;
 * families, couples, friends, workmen, somebody driven; nobody in a seat the car hasn't got, no two
 * in one seat, no two alike.
 */

const CARS: Category[] = ["suv", "luxury_suv", "pickup", "sedan", "hatchback", "coupe", "van"];
const share = (a: number[], n: number): number => a.filter(x => x === n).length / a.length;
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
const five: SeatAt[] = [{ row: 0, side: -1 }, { row: 1, side: 1 }, { row: 1, side: -1 }, { row: 1, side: 0 }];
const seven: SeatAt[] = [...five, { row: 2, side: 1 }, { row: 2, side: -1 }];

describe("how many are in each car", () => {
  it("from the driver alone to a full car, a different number from one to the next, the same car always the same", () => {
    for (const c of CARS) {
      const n = Array.from({ length: 4000 }, (_, i) => aboardFor(i + 1, c, "main", null));
      expect(share(n, 1), c).toBeGreaterThan(0.3); expect(share(n, 1), c).toBeLessThan(0.62);
      expect(share(n, 2), c).toBeGreaterThan(0.2);
      expect(Math.min(...n)).toBe(1);
      for (let uid = 1; uid < 50; uid++) expect(aboardFor(uid, c, "main", null)).toBe(n[uid - 1]);
    }
    const suv = Array.from({ length: 4000 }, (_, i) => aboardFor(i + 1, "suv", "main", null));
    expect(Math.max(...suv)).toBe(7);
    expect(suv.filter(n => n >= 5).length / suv.length).toBeGreaterThan(0.1);
    // (a two-door sports car: one or two, hardly ever more; a van's cab: up to three)
    const coupe = Array.from({ length: 4000 }, (_, i) => aboardFor(i + 1, "coupe", "main", null));
    expect(coupe.filter(n => n > 2).length / coupe.length).toBeLessThan(0.08);
    expect(Math.max(...Array.from({ length: 4000 }, (_, i) => aboardFor(i + 1, "van", "main", null)))).toBe(3);
  });

  it("never more aboard than the model seats: a cargo van's cab two up at the most (and mostly that), a coupe with no room in the back two; who'd have been more fill it", () => {
    for (const m of MODELS) {
      const seats = MEASURED[m.id]?.cabin.cabin.seats?.length ?? UNMEASURED_SEATS[m.format === "cyber" ? "cyber" : "other"];
      expect(seats, m.id).toBeGreaterThanOrEqual(1);
      const n = Array.from({ length: 3000 }, (_, i) => aboardFor(i + 1, m.category, "main", 18, seats));
      expect(Math.max(...n), m.id).toBeLessThanOrEqual(seats + 1);
      // (and as many as it seats, now and then: in all but the seven-seaters' last places, often)
      expect(Math.max(...n), m.id).toBe(Math.min(seats + 1, m.category === "suv" || m.category === "luxury_suv" ? 7 : m.category === "van" ? 3 : m.category === "coupe" || m.category === "hatchback" ? 4 : 5));
      // (everybody in it has a seat of their own)
      for (let uid = 1; uid < 200; uid++) expect(partyOf(uid, m.category, MEASURED[m.id]?.cabin.cabin.seats ?? [{ row: 0, side: -1 }], n[uid - 1]!, "male").riders.length, m.id).toBe(Math.min(n[uid - 1]! - 1, MEASURED[m.id] ? seats : 1));
    }
    // the only van there is has a cab for two and a load floor: its workmen fill the cab
    const van = MEASURED["express-van"]!.cabin.cabin.seats!.length;
    expect(van).toBe(1);
    const n = Array.from({ length: 4000 }, (_, i) => aboardFor(i + 1, "van", "main", null, van));
    expect(share(n, 2)).toBeGreaterThan(0.55);
    expect(share(n, 1)).toBeGreaterThan(0.3);
  });

  it("emptier in the rush (people on their own, on the way to work), fuller in the evening and out of town", () => {
    const at = (hour: number | null, road: "main" | "highway" | "track" = "main") => mean(Array.from({ length: 6000 }, (_, i) => aboardFor(i + 1, "suv", road, hour)));
    expect(at(7.5)).toBeLessThan(at(11) - 0.15);
    expect(at(21)).toBeGreaterThan(at(11) + 0.15);
    expect(at(11, "highway")).toBeGreaterThan(at(11) + 0.05);
    expect(at(11, "track")).toBeGreaterThan(at(11, "highway") + 0.1);
  });
});

describe("who they are, and where they sit", () => {
  it("each in a seat of their own that the car has, beside the driver first and then the back; never more than the seats", () => {
    for (const c of CARS) for (let uid = 1; uid < 1500; uid++) {
      for (const seats of [five, seven, five.slice(0, 1), []]) {
        const aboard = 1 + (uid % 7), p = partyOf(uid, c, seats, aboard, uid % 3 ? "male" : "female");
        expect(p.riders.length).toBe(Math.min(aboard - 1, seats.length));
        expect(new Set(p.riders.map(r => r.seat)).size).toBe(p.riders.length);
        for (const r of p.riders) { expect(r.seat).toBeGreaterThanOrEqual(0); expect(r.seat).toBeLessThan(seats.length); }
        expect(new Set(p.riders.map(r => r.seed)).size).toBe(p.riders.length);
        if (!p.riders.length) { expect(p.kind).toBe("alone"); continue; }
        // (the third row only once the second's taken; the seat beside the driver first, unless they're being driven)
        const rows = p.riders.map(r => seats[r.seat]!.row);
        if (p.kind !== "driven") expect(rows[0]).toBe(0);
        else if (seats.some(s => s.row === 1)) expect(rows[0]).toBe(1);
        if (rows.includes(2)) expect(rows.filter(r => r === 1).length).toBe(seats.filter(s => s.row === 1).length);
        expect(partyOf(uid, c, seats, aboard, uid % 3 ? "male" : "female")).toEqual(p);
      }
    }
  });

  it("every kind of company: couples, families, friends, workmen in the vans and pickups, somebody driven in the back of a big saloon", () => {
    const kinds = (c: Category, aboard: number, driver: "male" | "female" = "male") => {
      const n: Record<string, number> = {};
      for (let uid = 1; uid <= 3000; uid++) { const k = partyOf(uid, c, seven, aboard, driver).kind; n[k] = (n[k] ?? 0) + 1; }
      return n;
    };
    const two = kinds("sedan", 2), four = kinds("suv", 4), van = kinds("van", 3), pickup = kinds("pickup", 3);
    expect(two.couple).toBeGreaterThan(900); expect(two.friends).toBeGreaterThan(900); expect(two.driven).toBeGreaterThan(100);
    expect(four.family).toBeGreaterThan(1400); expect(four.friends).toBeGreaterThan(800);
    expect(van.workers).toBeGreaterThan(2000); expect(pickup.workers).toBeGreaterThan(1000); expect(pickup.family).toBeGreaterThan(500);
    // (workmen are men in working clothes; friends are of the driver's own sex; a couple is a man and a woman, or two women)
    for (let uid = 1; uid < 800; uid++) {
      for (const r of partyOf(uid, "van", five, 3, "male").riders) if (partyOf(uid, "van", five, 3, "male").kind === "workers") { expect(r.sex).toBe("male"); expect(r.place).toBe("works"); }
      const woman = partyOf(uid, "sedan", five, 2, "female"), man = partyOf(uid, "sedan", five, 2, "male");
      if (man.kind === "couple") expect(man.riders[0]!.sex).toBe("female");
      if (man.kind === "friends") expect(man.riders[0]!.sex).toBe("male");
      if (woman.kind === "friends") expect(woman.riders[0]!.sex).toBe("female");
      // (a woman at the wheel is never somebody's chauffeur or a workman here)
      expect(["couple", "friends"]).toContain(woman.kind);
      // (somebody driven sits in the back, the seat beside the driver empty)
      if (man.kind === "driven") expect(five[man.riders[0]!.seat]!.row).toBe(1);
    }
  });

  it("no two in one car alike: each is somebody else from the people generator, in body, face and clothes", () => {
    const key = (seed: number, where: Parameters<typeof personFor>[1]): string => lookKey(personFor(seed, where));
    let redrawn = 0, people = 0;
    for (let uid = 1; uid < 1200; uid++) {
      const c = CARS[uid % CARS.length]!, party = partyOf(uid, c, seven, 7, "male");
      const where = party.riders.map(r => ({ place: r.place, sex: r.sex, elder: r.elder }));
      const seeds = unalike(party.riders.map(r => r.seed), (s, i) => key(s, where[i]));
      const keys = seeds.map((s, i) => key(s, where[i]));
      expect(new Set(keys).size, `car ${uid}`).toBe(keys.length);
      people += seeds.length;
      seeds.forEach((s, i) => { if (s !== party.riders[i]!.seed) redrawn++; });
      // (the same every time the car comes near)
      expect(unalike(party.riders.map(r => r.seed), (s, i) => key(s, where[i]))).toEqual(seeds);
    }
    // (it's seldom needed: the generator hardly ever makes two so alike, in over a thousand cars sometimes not one; so it's given twins as well, or this proves nothing)
    expect(redrawn / people).toBeLessThan(0.05);
    for (let uid = 1; uid < 200; uid++) {
      const where = { place: "street" as const, sex: uid % 2 ? "male" as const : "female" as const }, given = [uid * 31, uid * 31, uid * 31 + 1, uid * 31], seeds = unalike(given, s => key(s, where));
      expect(seeds[0]).toBe(given[0]);
      expect(new Set(seeds.map(s => key(s, where))).size, `twins ${uid}`).toBe(4);
    }
  });
});

describe("the seats measured on every model", () => {
  it("one beside the driver in every car, a back row in every one with four doors' worth of room, a third row in the long ones; each clear of the others and under the roof", () => {
    const third: string[] = [], unmeasured: string[] = [], frontOnly: string[] = [];
    for (const m of MODELS) {
      if (!MEASURED[m.id]) { unmeasured.push(m.id); continue; }
      const cabin = MEASURED[m.id]!.cabin.cabin, seats = cabin.seats!;
      expect(seats, m.id).toBeDefined();
      expect(seats.length, m.id).toBeGreaterThanOrEqual(1); expect(seats.length, m.id).toBeLessThanOrEqual(7);
      // (the first is the one beside the driver: the driver's own place, across the car)
      const front = seats[0]!;
      expect(front.row).toBe(0); expect(front.side).toBe(-1);
      expect(front.hip[0]).toBeCloseTo(-cabin.hip[0], 2);
      expect(Math.abs(front.hip[1] - cabin.hip[1]), m.id).toBeLessThan(0.02);
      expect(Math.abs(front.hip[2] - cabin.hip[2]), m.id).toBeLessThan(0.21);
      for (const s of seats) {
        expect([0, 1, 2]).toContain(s.row); expect([-1, 0, 1]).toContain(s.side);
        // (inside the body, behind the driver if it isn't the front one, room for a head over it, feet below the hips and ahead of them)
        expect(Math.abs(s.hip[0]), m.id).toBeLessThan(m.size.width / 2 - 0.2);
        expect(Math.abs(s.hip[2]), m.id).toBeLessThan(m.size.length / 2 - 0.3);
        if (s.row > 0) expect(s.hip[2], m.id).toBeLessThan(cabin.hip[2] - 0.5);
        expect(s.roof - s.hip[1], m.id).toBeGreaterThanOrEqual(0.62);
        expect(s.feet[1], m.id).toBeLessThan(s.hip[1] - 0.1);
        expect(s.feet[2], m.id).toBeGreaterThan(s.hip[2] + 0.2);
      }
      // (no two in the same place: a shoulder's width apart across, a row apart along)
      for (let i = 0; i < seats.length; i++) for (let j = i + 1; j < seats.length; j++) {
        const a = seats[i]!, b = seats[j]!;
        expect(Math.abs(a.hip[0] - b.hip[0]) > 0.3 || Math.abs(a.hip[2] - b.hip[2]) > 0.4, `${m.id} ${i} ${j}`).toBe(true);
        expect(a.row !== b.row || a.side !== b.side, `${m.id} ${i} ${j}`).toBe(true);
      }
      if (seats.some(s => s.row === 2)) third.push(m.id);
      const back = seats.filter(s => s.row === 1).length;
      if (!back) frontOnly.push(m.id); else expect(back, m.id).toBeGreaterThanOrEqual(2);
    }
    expect(Object.keys(MEASURED).length).toBe(50);
    expect(unmeasured.length, unmeasured.join()).toBeLessThan(MODELS.length - 49);
    // (two seats only: the two-door ones, the van, and three whose models have no back seat to be found)
    expect(frontOnly.sort()).toEqual(["c63-507", "continental", "express-van", "is-f", "mini-jcw", "mustang-96", "mustang-boss"]);
    // (the long seven-seaters)
    expect(third.sort()).toEqual(["captiva", "escalade", "lc250", "lc300", "lc300-tt", "lx700h", "traverse"]);
  });
});
