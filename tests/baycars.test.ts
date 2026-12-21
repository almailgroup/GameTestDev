import { describe, expect, it } from "vitest";
import { BayCars, bayCar } from "../src/world/real/bayCars";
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
  it("fills a car bay with the city's parked mix, a pickup bay with a pickup, and leaves some empty", () => {
    const cars = bays("car").map(b => bayCar(b, 2, null));
    const full = cars.filter(c => c);
    expect(full.length).toBeGreaterThan(80);
    expect(full.length).toBeLessThan(170);
    expect(new Set(full.map(c => c!.kind)).size).toBeGreaterThan(4);
    for (const c of full) { expect(c!.y).toBe(2); expect(Math.abs(c!.yaw - 0.4)).toBeLessThan(0.04); }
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
});

