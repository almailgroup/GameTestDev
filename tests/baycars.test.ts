import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { BayCars, bayCar, clearOf, stationCars } from "../src/world/real/bayCars";
import { roadsideSites, type RoadsideIndex } from "../src/world/real/roadside/data";
import { stationBays } from "../src/world/real/roadside/stations";
import { resolve } from "../src/world/real/sites";
import { CAR_SPOTS, clearCars } from "../src/world/env/carSpots";
import { MODELS, catalogModel } from "../src/world/traffic/catalog";

/**
 * The places left for vehicles (the stations' bays, the outskirts' farms and lorry bays): filled
 * with the catalog's vehicles of their category, some left empty, none where the catalog has none
 * of that kind (no bus or lorry yet).
 */
const MODELS_OF = (cat: string) => MODELS.some(m => m.category === cat);
const bays = (category: string, n = 200) => Array.from({ length: n }, (_, i) => ({ x: 1000 + (i % 20) * 7.3, z: -400 + Math.floor(i / 20) * 11.1, heading: 0.4, category }));

describe("the bays' vehicles", () => {
  it("a taxi rank stands full of white family saloons, all alike, till the catalog has taxis", () => {
    const rank = bays("taxi", 60).map(b => bayCar(b, 0, null)).filter(c => c);
    expect(rank.length).toBeGreaterThan(45);
    expect(new Set(rank.map(c => `${c!.kind}/${c!.variant}`)).size).toBe(1);
    expect(MODELS_OF("taxi") || /saloon/.test(catalogModel(rank[0]!.kind)!.label)).toBe(true);
  });
  it("fills a car bay with the city's parked mix, a pickup bay with a pickup, and leaves some empty", () => {
    const cars = bays("car").map(b => bayCar(b, 2, null));
    const full = cars.filter(c => c);
    expect(full.length).toBeGreaterThan(80);
    expect(full.length).toBeLessThan(170);
    expect(new Set(full.map(c => c!.kind)).size).toBeGreaterThan(4);
    for (const c of full) { expect(c!.y).toBe(2); expect(Math.abs(c!.yaw - 0.4)).toBeLessThan(0.085); }
    // (each a little its own way: in line mostly, no two the same)
    expect(full.filter(c => Math.abs(c!.yaw - 0.4) < 0.036).length / full.length).toBeGreaterThan(0.85);
    expect(new Set(full.map(c => c!.yaw.toFixed(5))).size).toBeGreaterThan(full.length * 0.95);
    cars.forEach((c, i) => { const b = bays("car")[i]!; if (c) expect(Math.hypot(c.x - b.x, c.z - b.z)).toBeLessThan(0.33); });
    const pickups = bays("pickup").map(b => bayCar(b, 0, null)).filter(c => c);
    expect(pickups.length).toBeGreaterThan(120);
    for (const c of pickups) expect(catalogModel(c!.kind)!.category).toBe("pickup");
    // (the same bay always gets the same)
    expect(bays("car").map(b => bayCar(b, 2, null)?.kind)).toEqual(cars.map(c => c?.kind));
  });

  it("leaves a bus's or a lorry's bay empty while the catalog has none", () => {
    for (const cat of ["bus", "truck"]) {
      const want = bays(cat).map(b => bayCar(b, 0, null));
      if (!MODELS_OF(cat)) expect(want.every(c => c === null)).toBe(true);
    }
  });

  it("parks the outskirts' spots once their ground is in, and takes them away with their tile", () => {
    clearCars();
    let held = bays("pickup", 30);
    let loaded = false;
    const b = new BayCars([], { sites: null, spots: { spots: () => held as never }, ground: { floorAt: () => 7, isLoaded: () => loaded } });
    b.update(1, 1000, -400);
    expect(CAR_SPOTS.list.length).toBe(0);
    loaded = true;
    b.update(1, 1000, -400);
    const n = CAR_SPOTS.list.length;
    expect(n).toBeGreaterThan(15);
    expect(b.count).toBe(n);
    expect(CAR_SPOTS.list.every(s => s.y === 7)).toBe(true);
    b.update(1, 1000, -400);
    expect(CAR_SPOTS.list.length).toBe(n);
    held = held.slice(0, 10);
    b.update(1, 1000, -400);
    expect(CAR_SPOTS.list.length).toBeLessThan(n);
    held = [];
    b.update(1, 1000, -400);
    expect(CAR_SPOTS.list.length).toBe(0);
  });

  it("at every real station, no car stands in another, and there's still a car at a good many pumps", () => {
    const index = JSON.parse(readFileSync("public/assets/real/roadside/index.json", "utf8")) as RoadsideIndex;
    const fuel = roadsideSites(index).map(resolve).filter(s => s.build === "fuelStation");
    expect(fuel.length).toBeGreaterThan(100);
    let cars = 0, bays = 0;
    for (const s of fuel) {
      const at = stationBays(s), list = stationCars(at, 0, null);
      cars += list.length; bays += at.length;
      list.forEach((a, i) => { for (const b of list.slice(i + 1)) expect(clearOf(a, b, 0), `${s.id}: ${a.kind} and ${b.kind}`).toBe(true); });
    }
    expect(cars / bays).toBeGreaterThan(0.2);
    expect(cars / fuel.length).toBeGreaterThan(3);
  });

  it("are solid while they're there: a box each, its car's size, gone with it", () => {
    clearCars();
    let held = bays("pickup", 30);
    const boxes = new Set<object>();
    const solids = { addBox: (size: { x: number; y: number; z: number }, at: { x: number; y: number; z: number }) => { const b = { size, at }; boxes.add(b); return b; }, remove: (b: object) => { boxes.delete(b); } } as never;
    const b = new BayCars([], { sites: null, spots: { spots: () => held as never }, ground: { floorAt: () => 7, isLoaded: () => true }, solids });
    b.update(1, 1000, -400);
    expect(boxes.size).toBe(b.count);
    for (const x of boxes as Set<{ size: { x: number; y: number; z: number }; at: { y: number } }>) { expect(x.size.z).toBeGreaterThan(4.4); expect(x.at.y - x.size.y / 2).toBeCloseTo(7.25, 3); }
    // (one's driven off: it and its box are gone, and stay gone)
    const n = b.count, [s] = b.near(1000, -400, 60, []);
    expect(b.take(s!)).toBe(true);
    expect(b.take(s!)).toBe(false);
    expect(boxes.size).toBe(n - 1);
    expect(CAR_SPOTS.list).not.toContain(s);
    held = [];
    b.update(1, 1000, -400);
    expect(boxes.size).toBe(0);
    held = bays("pickup", 30);
    b.update(1, 1000, -400);
    expect(b.count).toBe(n - 1);
  });
});

