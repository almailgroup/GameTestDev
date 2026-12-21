import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { placeWeight } from "../src/playground/crowd/CityLife";
import type { Hangout } from "../src/world/kuwait/metro/hangouts";
import { activityWeight, roadBias, roadClass, rush, streetsOut, stripRoads, trafficLevel } from "../src/world/life/rhythm";
import { cafeLayout, fits, footprint, picnicLayout, Pockets, type PocketWorld } from "../src/world/life/Pockets";
import { Life } from "../src/world/life/Life";
import { fromLatLon } from "../src/world/life/sites";
import { pickGround, walkable, Wildlife, type Den, type Ground } from "../src/world/life/Wildlife";
import { Traffic } from "../src/world/traffic/Traffic";
import type { Road } from "../src/world/traffic/roads";
import { useModelCars } from "./helpers/modelCars";

// (the traffic is the catalog's vehicles: their models read as the game reads them)
beforeAll(() => useModelCars(), 60_000);

const random = (seed: number) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};

describe("the city's day", () => {
  it("fills the roads in the rush hours, thins them at midday and empties them in the small hours", () => {
    for (let h = 0; h <= 24; h += 0.25) { expect(trafficLevel(h)).toBeGreaterThanOrEqual(0.1); expect(trafficLevel(h)).toBeLessThanOrEqual(1); }
    for (const h of [7.5, 8, 8.5, 13.75, 14.25, 17.5, 18, 19]) { expect(rush(h)).toBe(true); expect(trafficLevel(h)).toBeGreaterThan(0.85); }
    for (const h of [11, 12, 12.5, 16]) expect(trafficLevel(h)).toBeLessThan(0.65);
    for (const h of [2.5, 3, 4]) expect(trafficLevel(h)).toBeLessThan(0.2);
    // (late evening busier than midday, the small hours emptiest of all)
    expect(trafficLevel(22)).toBeGreaterThan(trafficLevel(12));
    expect(trafficLevel(24)).toBeCloseTo(trafficLevel(0), 9);
  });

  it("leans to the Ring Roads and the Gulf Road in the rush, and to the café strips late at night", () => {
    for (const h of [8, 14, 18]) {
      expect(roadBias(h, "artery")).toBeGreaterThan(2 * roadBias(h, "street"));
      expect(roadBias(h, "gulf")).toBeGreaterThan(roadBias(h, "street"));
    }
    for (const h of [21.5, 23, 0.5]) {
      expect(roadBias(h, "strip")).toBeGreaterThan(roadBias(h, "artery"));
      expect(roadBias(h, "strip")).toBeGreaterThan(2 * roadBias(h, "street"));
    }
    expect(roadClass({ name: "4th Ring Road", kind: "highway" })).toBe("artery");
    expect(roadClass({ name: "Arabian Gulf Street", kind: "highway" })).toBe("gulf");
    expect(roadClass({ name: "Co-op Street", kind: "street" })).toBe("strip");
    expect(roadClass({ name: "Street 2", kind: "street" })).toBe("street");
    expect(roadClass({ kind: "main" }, true)).toBe("strip");
  });

  it("finds the strips by the shops and cafés along them", () => {
    const roads = [{ pts: [[0, 0], [200, 0]] as [number, number][], kind: "main" }, { pts: [[0, 100], [200, 100]] as [number, number][], kind: "main" }];
    const shops = Array.from({ length: 8 }, (_, i) => ({ x: 10 + i * 25, z: 9 }));
    expect(stripRoads(roads, shops)).toEqual([true, false]);
  });

  it("has nobody out at midday in the summer heat but at the cafés, and everyone out in the evening", () => {
    expect(streetsOut(13)).toBeLessThan(0.4);
    expect(streetsOut(13)).toBeLessThan(streetsOut(9));
    expect(streetsOut(20)).toBe(1);
    // (a winter's day: no lull)
    expect(streetsOut(13, 0)).toBeGreaterThan(streetsOut(13, 1) + 0.15);
    expect(activityWeight("picnic", 13)).toBe(0);
    expect(activityWeight("picnic", 20)).toBeGreaterThan(2);
    expect(activityWeight("cafe", 21)).toBeGreaterThan(2 * activityWeight("cafe", 13));
    expect(activityWeight("promenade", 19)).toBeGreaterThan(5 * activityWeight("promenade", 12.5));
    expect(activityWeight("souq", 10)).toBeGreaterThan(2 * activityWeight("souq", 14));
  });
});

describe("where people choose to be", () => {
  const seat = (does: Hangout["does"], extra: Partial<Hangout> = {}): Hangout => ({ kind: "sit", x: 0, y: 0, z: 0, heading: 0, r: 0.6, room: 1, seat: [0, 0], does, ...extra });

  it("sits down to a picnic only in the evening, at a café most in the evening and late", () => {
    expect(placeWeight(seat("picnic"), "stroller", 13, 1)).toBe(0);
    expect(placeWeight(seat("picnic"), "stroller", 20.5, 1)).toBeGreaterThan(1);
    expect(placeWeight(seat("cafe"), "loiterer", 22, 1)).toBeGreaterThan(2 * placeWeight(seat("cafe"), "loiterer", 13, 1));
    // (an ordinary bench: the same at any hour)
    const bench = seat(undefined);
    expect(placeWeight(bench, "stroller", 13, 1)).toBeCloseTo(placeWeight(bench, "stroller", 21, 1), 9);
  });

  it("joins their party, never a full or packed-away place", () => {
    const h = seat("picnic", { group: 7 });
    expect(placeWeight(h, "stroller", 20, 1, true)).toBeCloseTo(6 * placeWeight(h, "stroller", 20, 1, false), 9);
    expect(placeWeight(h, "stroller", 20, 0)).toBe(0);
    expect(placeWeight({ ...h, shut: true }, "stroller", 20, 1)).toBe(0);
  });
});

describe("the social pockets", () => {
  /** open ground but for a road along z = 0 (6 m wide) and a wall x 10 … 12 */
  const world: PocketWorld = {
    clear: (x, _z) => !(x > 10 && x < 12),
    onRoad: (_x, z, r) => Math.abs(z) < 3 + r,
    floor: () => 0.17,
  };

  it("sets café chairs round their table, facing it, and a picnic's round its rug", () => {
    const c = cafeLayout(5, 20, 0.3, 4);
    expect(c.seats.length).toBe(4);
    for (const s of c.seats) {
      expect(Math.hypot(s.x - 5, s.z - 20)).toBeCloseTo(0.74, 5);
      // facing the table
      const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
      expect((5 - s.x) * fx + (20 - s.z) * fz).toBeCloseTo(0.74, 5);
    }
    const p = picnicLayout(0, 30, 0, 5, true);
    expect(p.seats.length).toBe(5);
    expect(p.items.filter(i => i.what === "rug").length).toBe(1);
    expect(footprint(p).length).toBeGreaterThan(5);
  });

  it("never sets anything out on a road or in a wall", () => {
    expect(fits(cafeLayout(0, 1, 0, 3), world)).toBe(false);
    expect(fits(cafeLayout(11, 20, 0, 3), world)).toBe(false);
    expect(fits(cafeLayout(0, 20, 0, 3), world)).toBe(true);
    const added: Hangout[] = [];
    const pk = new Pockets(new THREE.Scene(), world, { add: (_r, h) => { added.push(...h); }, taken: () => 0 });
    pk.add({ name: "test", x: 0, z: 0, yaw: 0, seed: 3, specs: [{ kind: "cafe", n: 12, box: [-30, 30, -20, 20], does: "cafe", tea: 0.5 }, { kind: "picnic", n: 6, box: [-30, 30, -20, 20], does: "picnic", grass: true }] });
    pk.update(new THREE.PerspectiveCamera(), new THREE.Vector3(0, 0, 0), 20);
    expect(pk.list()[0]!.resolved).toBe(true);
    expect(added.length).toBeGreaterThan(20);
    for (const h of added) {
      expect(world.onRoad(h.x, h.z, 0.5)).toBe(false);
      expect(world.clear(h.x, h.z)).toBe(true);
      if (h.kind === "sit") expect(h.seat).toBeDefined();
    }
    expect(added.some(h => h.cup === "tea") && added.some(h => h.cup === "coffee")).toBe(true);
  });

  it("packs the picnics away by day, only out of sight", () => {
    const added: Hangout[] = [];
    const pk = new Pockets(new THREE.Scene(), world, { add: (_r, h) => { added.push(...h); }, taken: () => 0 });
    pk.add({ name: "park", x: 0, z: 40, yaw: 0, seed: 5, specs: [{ kind: "picnic", n: 4, box: [-20, 20, -10, 10], does: "picnic" }] });
    // (the camera far off: nothing in view)
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(0, 0, 500);
    cam.updateMatrixWorld();
    pk.update(cam, new THREE.Vector3(0, 0, 40), 20);
    expect(added.filter(h => h.does === "picnic").every(h => !h.shut)).toBe(true);
    pk.update(cam, new THREE.Vector3(0, 0, 40), 12);
    expect(added.filter(h => h.does === "picnic").every(h => h.shut)).toBe(true);
  });

  it("takes over a built park's lawns for its picnics, and hands its café seats a cup", () => {
    const h = (kind: Hangout["kind"], x: number, z: number, r: number, room: number): Hangout => ({ kind, x, y: 0.17, z, heading: 0, r, room });
    const lawn = h("chat", 15160, 200, 1.6, 4), beside = h("sit", 15163, 202, 1, 3), cafe = h("sit", 15180, 150, 0.5, 1), bench = h("sit", 15170, 120, 0.8, 2), away = h("chat", 14800, 0, 1.6, 4);
    const added: Hangout[] = [];
    const life = new Life(new THREE.Scene(), {
      metro: { lifePlaces: [], hangouts: [lawn, beside, cafe, bench, away], placeSites: { "Al Shaheed Park": { x: 15177, z: 192, yaw: 0, w: 90, d: 230 } } },
      city: { clear: () => true, onRoad: () => false, floor: () => 0.17, coast: () => 100, contains: () => true, sea: -1 },
      life: { add: (_r, hs) => { added.push(...hs); }, taken: () => 0 },
    });
    expect([lawn.shut, beside.shut, bench.shut, away.shut]).toEqual([true, true, undefined, undefined]);
    expect(cafe.does).toBe("cafe");
    expect(cafe.cup).toMatch(/coffee|tea/);
    const park = life.pockets!.list().filter(p => p.name === "Al Shaheed Park");
    expect(park).toHaveLength(1);
    expect(park[0]!.x).toBe(15160);
  });

  it("puts the old town's places where they really are (a quarter of real size)", () => {
    const [x, z] = fromLatLon(29.373884, 47.973626);
    expect(x).toBeCloseTo(14698.96, 0);
    expect(z).toBeCloseTo(91.11, 0);
  });
});

describe("the animals", () => {
  // land is x > 0; a road runs along z = 0 (8 m wide); a building at x 20 … 30, z 10 … 20
  const land = (x: number) => x > 0;
  const road = (z: number, m = 0) => Math.abs(z) < 4 + m;
  const wall = (x: number, z: number) => x > 20 && x < 30 && z > 10 && z < 20;
  const ground: Ground = { ok: (x, z) => land(x) && !road(z, 0.5) && !wall(x, z), floor: () => 0, sea: -1 };

  it("picks ground to stand on only where they may, and walks only over it", () => {
    const rnd = random(4);
    for (let i = 0; i < 300; i++) {
      const p = pickGround(2, 2, 25, ground.ok, rnd);
      if (p) expect(ground.ok(p[0], p[1])).toBe(true);
    }
    expect(walkable(10, 10, 10, -10, ground.ok)).toBe(false);
    expect(walkable(10, 10, 40, 10, ground.ok)).toBe(true);
    expect(walkable(10, 15, 40, 15, ground.ok)).toBe(false);
  });

  it("never stand on a road, in a wall or in the sea (only gulls in the air go over the water)", () => {
    const w = new Wildlife(null, { models: false, seed: 9 });
    const dens: Den[] = [
      { kind: "strays", x: 8, z: 8, r: 8, ground, cats: 2, seed: 1 },
      { kind: "strays", x: 18, z: 22, r: 10, ground, cats: 2, seed: 2 },
      { kind: "gulls", x: 3, z: 12, r: 8, ground, gulls: 8, over: [-60, 12], seed: 3 },
      { kind: "herd", x: 60, z: 40, r: 30, ground, camels: 5, sheep: 10, keepOut: [60, 40, 10], seed: 4 },
    ];
    for (const d of dens) w.add(d);
    // the player walks about among them, now and then close enough to startle them
    const focus = new THREE.Vector3(10, 0, 10);
    let flew = 0, seen = 0;
    for (let t = 0; t < 240; t += 1 / 20) {
      focus.set(10 + Math.sin(t * 0.13) * 12, 0, 14 + Math.cos(t * 0.17) * 10);
      w.update(1 / 20, focus, null);
      for (const a of w.list()) {
        seen++;
        if (a.flying) { flew++; continue; }
        expect(ground.ok(a.x, a.z), `${a.kind} at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`).toBe(true);
        if (a.den.keepOut) expect(Math.hypot(a.x - 60, a.z - 40)).toBeGreaterThanOrEqual(9.5);
      }
    }
    expect(seen).toBeGreaterThan(1000);
    expect(flew).toBeGreaterThan(0);
    expect(new Set(w.list().map(a => a.kind))).toEqual(new Set(["cat", "gull", "camel", "sheep"]));
  });

  it("keeps to their numbers (half on a phone)", () => {
    const desk = new Wildlife(null, { models: false }), phone = new Wildlife(null, { models: false, mobile: true });
    for (const w of [desk, phone]) for (let i = 0; i < 40; i++) w.add({ kind: "strays", x: i * 3, z: 10, r: 4, ground, cats: 2, seed: i });
    for (let i = 0; i < 20; i++) { desk.update(0.1, new THREE.Vector3(60, 0, 10), null); phone.update(0.1, new THREE.Vector3(60, 0, 10), null); }
    const n = (w: Wildlife) => w.list().filter(a => a.kind === "cat").length;
    expect(n(desk)).toBeLessThanOrEqual(28);
    expect(n(phone)).toBeLessThanOrEqual(14);
    expect(n(phone)).toBeLessThan(n(desk));
  });
});

describe("the traffic's day", () => {
  const ring: Road = { pts: [[-30, -700], [-30, 700]], width: 21, lanes: 3, oneWay: false, kind: "highway", speed: 25, name: "4th Ring Road" };
  const side: Road = { pts: [[30, -700], [30, 700]], width: 21, lanes: 3, oneWay: false, kind: "highway", speed: 25, name: "Street 9" };
  const count = (t: Traffic, x: number) => t.near(0, 0, 1e5).filter(c => Math.abs(c.x - x) < 15).length;

  it("has fewer out in the small hours than in the rush, and leans to the Ring Road in the rush", () => {
    const focus = new THREE.Vector3(0, 0, 0);
    const at = (hour: number) => {
      const t = new Traffic(new THREE.Scene(), [ring, side], { seed: 3, max: 60, classOf: r => (r === ring ? "artery" : "street") });
      t.hour = hour;
      for (let i = 0; i < 40 * 30; i++) t.update(1 / 30, focus);
      return t;
    };
    const rushT = at(8), night = at(3.5);
    expect(rushT.count).toBeLessThanOrEqual(60);
    expect(night.count).toBeLessThan(rushT.count * 0.35);
    expect(count(rushT, -30)).toBeGreaterThan(count(rushT, 30) * 1.6);
  });

  it("lets the surplus go only out of view as the hour quietens", () => {
    const focus = new THREE.Vector3(0, 0, 0);
    const t = new Traffic(new THREE.Scene(), [ring, side], { seed: 4, max: 60 });
    t.hour = 8;
    for (let i = 0; i < 30 * 30; i++) t.update(1 / 30, focus);
    const before = t.count;
    // the camera looking straight up: nothing on the road in view
    const cam = new THREE.PerspectiveCamera(55, 1.6, 0.1, 2000);
    cam.position.set(0, 50, 0);
    cam.lookAt(0, 200, 0.01);
    cam.updateMatrixWorld();
    t.hour = 3.5;
    for (let i = 0; i < 30 * 30; i++) t.update(1 / 30, focus, cam);
    expect(t.count).toBeLessThan(before * 0.5);
    // and looking along the road (everything in view), nobody near vanishes
    const t2 = new Traffic(new THREE.Scene(), [ring], { seed: 5, max: 60 });
    t2.hour = 8;
    for (let i = 0; i < 30 * 30; i++) t2.update(1 / 30, focus);
    const look = new THREE.PerspectiveCamera(120, 1, 0.1, 3000);
    look.position.set(-30, 400, 0);
    look.lookAt(-30, 0, 0.01);
    look.updateMatrixWorld();
    // (everyone within 300 m now is still about 4 s later: none can have driven out of range in that time)
    const was = t2.near(0, 0, 300).map(c => c.uid);
    expect(was.length).toBeGreaterThan(5);
    t2.hour = 3.5;
    for (let i = 0; i < 4 * 30; i++) t2.update(1 / 30, focus, look);
    for (const uid of was) expect(t2.find(uid)).not.toBeNull();
    expect(t2.count).toBeGreaterThan(0);
  });
});
