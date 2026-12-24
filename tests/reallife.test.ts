import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { Traffic } from "../src/world/traffic/Traffic";
import { CAR_SPOTS, clearCars } from "../src/world/env/carSpots";
import type { CarPlace } from "../src/world/real/blocks/life";
import { WalkNet } from "../src/playground/crowd/walks";
import { fixtureTiles } from "../src/world/real/streets/fixtures";
import { farLamps } from "../src/world/real/life/farLamps";
import { lampLight, lampPosts, signalHeads, trafficRoads, walkRoads } from "../src/world/real/life/roads";
import { RealLife, type LifeWorld } from "../src/world/real/life/RealLife";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { decodeBuildings, drawArrays } from "../src/world/real/blocks";
import { packRoads, unpackRoads } from "../src/world/real/blocksBuilder";
import { TILE, tileOf, toWorld } from "../src/world/real/geo";
import type { RealIndex, RealTile } from "../src/world/real/types";
import { useModelCars } from "./helpers/modelCars";

// (the traffic is the catalog's vehicles: their models read as the game reads them)
beforeAll(() => useModelCars(), 60_000);

/**
 * Real-size Kuwait's life (src/world/real/life/): the traffic on the streamed tiles' lane graph,
 * joined across the tiles' edges; stopping at the lights; the parked cars clear of the buildings
 * and of each other; everything gone again with its tile; and the people's walks on the pavements.
 */
const DT = 1 / 30;
const tiles = fixtureTiles();
const T32 = tiles.get("3_2")!, T42 = tiles.get("4_2")!;

function run(t: Traffic, seconds: number, focus: THREE.Vector3, each?: (time: number) => void): void {
  for (let time = 0; time < seconds; time += DT) { t.update(DT, focus); each?.(time); }
}

/** a car's footprint corners (half width w, half length l) */
function corners(x: number, z: number, yaw: number, w: number, l: number): [number, number][] {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return [[-w, -l], [w, -l], [w, l], [-w, l]].map(([a, b]) => [x + a! * c + b! * s, z - a! * s + b! * c]);
}
function inside(x: number, z: number, r: [number, number][]): boolean {
  let c = false;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
    const [xa, za] = r[a]!, [xb, zb] = r[b]!;
    if ((za > z) !== (zb > z) && x < ((xb - xa) * (z - za)) / (zb - za) + xa) c = !c;
  }
  return c;
}
function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
}
const lineDist = (pts: [number, number][], x: number, z: number) => {
  let d = Infinity;
  for (let k = 1; k < pts.length; k++) d = Math.min(d, segDist(x, z, pts[k - 1]![0], pts[k - 1]![1], pts[k]![0], pts[k]![1]));
  return d;
};

describe("the real world's traffic", () => {
  it("has each tile's roads as the traffic's, lanes each way and heights from the tile", () => {
    const { roads, signals } = trafficRoads(T32);
    expect(roads.length).toBe(T32.roads.length);
    expect(signals.length).toBe(4);
    for (const [k, r] of roads.entries()) {
      const t = T32.roads[k]!;
      expect(r.ys!.length).toBe(t.pts.length);
      expect(r.ys![0]).toBeCloseTo(t.ys[0]! + 0.05, 5);
      expect(r.lanes).toBeGreaterThanOrEqual(1);
      expect(r.width / (r.lanes * (r.oneWay ? 1 : 2))).toBeGreaterThanOrEqual(2.7);
      if (t.roundabout) expect(r.oneWay).toBe(true);
    }
    // (the poles: one for each way into the crossroads, on the right-hand kerb, facing the traffic)
    const heads = signalHeads(T32);
    expect(heads.length).toBe(4);
    for (const h of heads) expect(Math.hypot(h.x - h.jx, h.z - h.jz)).toBeLessThan(40);
  });

  it("joins the lane graph across a tile's edge, and drives off it where the next tile isn't in", () => {
    const a = trafficRoads(T32), b = trafficRoads(T42);
    // (the edge nodes the two tiles share)
    const edgeA = new Set(T32.nodes.filter(n => n.kind === "edge").map(n => n.id));
    const shared = T42.nodes.filter(n => n.kind === "edge" && edgeA.has(n.id));
    expect(shared.length).toBeGreaterThan(0);
    const t = new Traffic(new THREE.Scene(), [], { max: 40, seed: 5 });
    t.addRoads("3_2", a.roads, a.signals);
    t.addRoads("4_2", b.roads, b.signals);
    // the "over" road crosses x = 4000 at z ≈ 2755: watch cars go from one tile to the other
    const focus = new THREE.Vector3(4000, 0, 2755);
    const side = new Map<number, number>();
    let crossed = 0, turnedAtEdge = 0;
    run(t, 90, focus, () => {
      for (const c of t.near(4000, 2755, 400)) {
        if (Math.abs(c.z - 2755) > 20) continue;
        const s = Math.sign(c.x - 4000), was = side.get(c.uid);
        if (was !== undefined && was !== s && Math.abs(c.x - 4000) < 30) crossed++;
        side.set(c.uid, s);
      }
    });
    expect(crossed).toBeGreaterThan(2);
    // the next tile gone: its cars go with it, and those coming to the edge drive on off it (none turn round there)
    t.removeRoads("4_2");
    expect(t.near(0, 0, 1e6).every(c => c.x < 4000 + 1)).toBe(true);
    const heading = new Map<number, number>();
    run(t, 60, focus, () => {
      // (turning there: from one frame to the next; one that went by earlier, turned round far off and
      // comes back is no turn at the edge)
      const now = new Set<number>();
      for (const c of t.near(3990, 2755, 15)) {
        const h = heading.get(c.uid);
        if (h !== undefined && Math.cos(c.yaw - h) < -0.5) turnedAtEdge++;
        heading.set(c.uid, c.yaw);
        now.add(c.uid);
      }
      for (const uid of [...heading.keys()]) if (!now.has(uid)) heading.delete(uid);
    });
    expect(turnedAtEdge).toBe(0);
    // and back again
    t.addRoads("4_2", b.roads, b.signals);
    expect(t.roadCount).toBe(a.roads.length + b.roads.length);
    t.dispose();
  });

  it("stops at red: nobody drives into the junction against its light", () => {
    const a = trafficRoads(T32);
    const t = new Traffic(new THREE.Scene(), [], { max: 60, seed: 11 });
    t.addRoads("3_2", a.roads, a.signals);
    const X = 3000, Z = 2000, cx = X + 200, cz = Z + 200;
    const focus = new THREE.Vector3(cx, 0, cz);
    const inBox = (c: { x: number; z: number }) => Math.abs(c.x - cx) < 16 && Math.abs(c.z - cz) < 16;
    const was = new Map<number, boolean>();
    /** (when it last saw red, by car: entering on a light that's been red over a second is running it) */
    const redSince = new Map<number, number>();
    let entries = 0, ranRed = 0, waitingAtRed = 0;
    let time = 0;
    run(t, 240, focus, () => {
      time += DT;
      for (const c of t.near(cx, cz, 120)) {
        const light = t.signalAt(cx, cz, c.yaw);
        if (light === "red") { if (!redSince.has(c.uid)) redSince.set(c.uid, time); } else redSince.delete(c.uid);
        const now = inBox(c), before = was.get(c.uid) ?? now;
        if (now && !before) {
          entries++;
          const since = redSince.get(c.uid);
          if (since !== undefined && time - since > 1.0) ranRed++;
        }
        // (stopped short of the box, facing it, at red)
        const toward = Math.sin(c.yaw) * (cx - c.x) + Math.cos(c.yaw) * (cz - c.z) > 0;
        if (!now && toward && light === "red" && c.speed < 0.3 && Math.hypot(c.x - cx, c.z - cz) < 45) waitingAtRed++;
        was.set(c.uid, now);
      }
    });
    expect(entries).toBeGreaterThan(10);
    expect(ranRed).toBe(0);
    expect(waitingAtRed).toBeGreaterThan(0);
    t.dispose();
  });

  it("keeps the cars on their roads, apart from each other", () => {
    const a = trafficRoads(T32), focus = new THREE.Vector3(3300, 0, 2500);
    let on = 0, off = 0, checked = 0;
    // (a handful of runs, not one: at a busy junction two still touch now and then)
    for (const seed of [3, 4, 5, 8]) {
      const t = new Traffic(new THREE.Scene(), [], { max: 60, seed });
      t.addRoads("3_2", a.roads, a.signals);
      run(t, 40, focus, () => {
        const cars = t.near(focus.x, focus.z, 600);
        for (let i = 0; i < cars.length; i++) {
          const c = cars[i]!;
          // (on a road: within its carriageway, give or take a junction's corner)
          const d = Math.min(...a.roads.map(r => lineDist(r.pts, c.x, c.z) - r.width / 2));
          checked++;
          if (d > 3) off++;
          for (let j = i + 1; j < cars.length; j++) {
            const o = cars[j]!;
            if (Math.abs(o.y - c.y) < 2 && Math.hypot(o.x - c.x, o.z - c.z) < 1.5) on++;
          }
        }
      });
      t.dispose();
    }
    expect(checked).toBeGreaterThan(400);
    expect(off / checked).toBeLessThan(0.01);
    expect(on / checked).toBeLessThan(0.001);
  });

  it("drives the flyover at its height, not the road under it", () => {
    const a = trafficRoads(T32);
    const t = new Traffic(new THREE.Scene(), [], { max: 60, seed: 8 });
    t.addRoads("3_2", a.roads, a.signals);
    // (the cross road over the motorway at x = 3300: its deck 8.5 m up)
    const focus = new THREE.Vector3(3300, 0, 2800);
    let over = 0;
    run(t, 40, focus, () => {
      for (const c of t.near(3300, 2801, 6)) if (Math.abs(Math.sin(c.yaw)) < 0.3) { over++; expect(c.y).toBeGreaterThan(3 + 7); }
    });
    expect(over).toBeGreaterThan(0);
    t.dispose();
  });
});

describe("the real world's life, tile by tile", () => {
  /** a place that's always taken, by a car of any length */
  const open = { stay: 0, steer: 0, long: 9 };
  /** a streamed world of the fixture's tiles: `keys` near */
  const world = (keys: string[], spots: Map<string, { cars: CarPlace[]; people: never[] }> = new Map()): LifeWorld & { keys: string[] } => {
    const w = {
      keys,
      *lifeTiles() {
        for (const k of w.keys) yield { key: k, i: tiles.get(k)!.i, j: tiles.get(k)!.j, tile: tiles.get(k)!, ready: true, dist: 0, spots: spots.get(k) ?? null, owner: null };
      },
      floorAt: () => 3,
    };
    return w;
  };

  it("brings each tile's traffic, lights, lamps, walks and parked cars in, and takes them all away again", () => {
    clearCars();
    const scene = new THREE.Scene(), traffic = new Traffic(scene, [], { max: 30 });
    const groups = new Map<string, number>();
    const lamps = { addGroup: (k: string, f: ArrayLike<number>) => { groups.set(k, f.length / 3); }, removeGroup: (k: string) => { groups.delete(k); } };
    const net = new WalkNet({ clear: () => true, way: () => true });
    const added: string[] = [];
    const life = { add: (r: unknown[]) => { added.push("add"); net.add(r as never); }, remove: (r: unknown[]) => { added.push("remove"); net.remove(new Set(r as never)); } };
    const spots = new Map([["3_2", { cars: [{ x: 3500, y: 3, z: 2100, yaw: 0, where: "home" as const, ...open }, { x: 3510, y: 3, z: 2100, yaw: 1, where: "shop" as const, ...open }], people: [] }]]);
    const w = world(["3_2", "4_2"], spots);
    const rl = new RealLife({ scene, world: w, traffic, life, lamps, mobile: false, budget: 1000 });
    const before = scene.children.length;
    for (let k = 0; k < 4; k++) rl.update({ x: 3500, z: 2500 }, DT);
    expect(rl.stats.tiles).toBe(2);
    expect(traffic.roadCount).toBe(T32.roads.length + T42.roads.length);
    expect(rl.stats.poles).toBe(4);
    expect(rl.stats.posts).toBeGreaterThan(20);
    expect(groups.size).toBeGreaterThan(0);
    expect(net.size).toBeGreaterThan(0);
    expect(CAR_SPOTS.list.length).toBe(2);
    expect(scene.children.length).toBeGreaterThan(before);
    for (let k = 0; k < 120; k++) { traffic.update(DT, new THREE.Vector3(3500, 0, 2500)); rl.update({ x: 3500, z: 2500 }, DT); }
    expect(traffic.count).toBeGreaterThan(0);
    // the tiles go out of reach: nothing of theirs is left (no cars, no poles, no lamps, no walks, no parked cars)
    w.keys = [];
    rl.update({ x: 3500, z: 2500 }, DT);
    expect(traffic.roadCount).toBe(0);
    expect(traffic.count).toBe(0);
    expect(groups.size).toBe(0);
    expect(net.size).toBe(0);
    expect(CAR_SPOTS.list.length).toBe(0);
    expect(scene.children.filter(o => o.name.startsWith("signal") || o.name.startsWith("street")).length).toBe(0);
    // (and back and forth again: the same each time)
    for (let n = 0; n < 3; n++) {
      w.keys = ["3_2"];
      rl.update({ x: 3500, z: 2500 }, DT); rl.update({ x: 3500, z: 2500 }, DT);
      expect(traffic.roadCount).toBe(T32.roads.length);
      w.keys = [];
      rl.update({ x: 3500, z: 2500 }, DT);
      expect(traffic.roadCount).toBe(0);
    }
    expect(scene.children.filter(o => o.name.startsWith("signal") || o.name.startsWith("street")).length).toBe(0);
    rl.dispose();
    traffic.dispose();
  });

  it("lets go of a tile a little a frame, and has one that comes back halfway whole again, nothing of it twice", () => {
    clearCars();
    const scene = new THREE.Scene(), traffic = new Traffic(scene, [], { max: 0 }), groups = new Set<string>(), solid = new Set<object>();
    const lamps = { addGroup: (k: string) => { groups.add(k); }, removeGroup: (k: string) => { groups.delete(k); } };
    const net = new WalkNet({ clear: () => true, way: () => true });
    const life = { add: (r: unknown[]) => { net.add(r as never); }, remove: (r: unknown[]) => { net.remove(new Set(r as never)); } };
    const foot = { posts: () => { const b = {}; solid.add(b); return b; }, remove: (b: object) => { expect(solid.delete(b)).toBe(true); } };
    const spots = new Map([["3_2", { cars: [{ x: 3500, y: 3, z: 2100, yaw: 0, where: "home" as const, ...open }], people: [] }]]);
    // (no time at all: a step a frame)
    const w = world(["3_2"], spots), rl = new RealLife({ scene, world: w, traffic, life, lamps, foot: foot as never, mobile: false, budget: 0 });
    const step = () => { rl.update({ x: 3500, z: 2500 }, DT); return `${traffic.roadCount} ${groups.size} ${net.size} ${CAR_SPOTS.list.length} ${solid.size} ${scene.children.length}`; };
    const none = `0 0 0 0 0 ${scene.children.length}`;
    for (let k = 0; k < 12; k++) step();
    const whole = step(), paved = rl.paved(3500, 2500);
    expect(solid.size).toBe(2);
    let frames = 0;
    w.keys = [];
    while (step() !== none && frames < 20) frames++;
    expect(frames).toBeGreaterThan(2);
    // (back again after one frame of going, two, …)
    for (let n = 1; n <= frames; n++) {
      w.keys = ["3_2"];
      for (let k = 0; k < 14; k++) step();
      expect(step(), `after ${n - 1} frames of going`).toBe(whole);
      expect(rl.paved(3500, 2500)).toBe(paved);
      w.keys = [];
      for (let k = 0; k < n; k++) step();
    }
    w.keys = [];
    for (let k = 0; k < 14; k++) step();
    expect(step()).toBe(none);
    expect(rl.tileKeys).toEqual([]);
    rl.dispose();
    traffic.dispose();
  });

  it("puts the street lamps beside the roads, off them", () => {
    const posts = lampPosts(T32);
    expect(posts.length).toBeGreaterThan(30);
    for (const p of posts) {
      for (const r of T32.roads) if (!r.tunnel) expect(lineDist(r.pts, p.x, p.z), `${p.x} ${p.z}`).toBeGreaterThan(r.width / 2 - 0.05);
    }
  });

  it("lights the same lamps from far off as stand there when you come", () => {
    const real = ["3_4", "5_4", "-2_5"].map(k => k.split("_").map(Number)).filter(([i, j]) => existsSync(`public/assets/real/tiles/${i}_${j}.bin`)).map(([i, j]) => decodeTile(readFileSync(`public/assets/real/tiles/${i}_${j}.bin`)));
    expect(real.length).toBeGreaterThan(1);
    for (const tile of [T32, ...real]) for (const sparse of [false, true]) {
      const far = farLamps(tile, sparse), near = lampPosts(tile, sparse).map(lampLight), n = far.length / 3;
      expect(n).toBeGreaterThan(20);
      expect(Math.abs(n - near.length)).toBeLessThanOrEqual(Math.max(1, near.length * 0.02));
      let off = 0;
      for (let k = 0; k < n; k++) if (!near.some(p => Math.hypot(p[0] - far[k * 3]!, p[2] - far[k * 3 + 2]!) < 1 && Math.abs(p[1] - far[k * 3 + 1]!) < 0.5)) off++;
      expect(off, `tile ${tile.i}_${tile.j}: lamps that would jump`).toBeLessThanOrEqual(n * 0.02);
    }
  });

  it("keeps a tile's lamps lit as it goes from far to near and back, and puts them out only when it's gone", () => {
    const groups = new Map<string, number>(), puts: string[] = [];
    const lamps = { addGroup: (k: string, f: ArrayLike<number>) => { groups.set(k, f.length / 3); }, removeGroup: (k: string) => { if (groups.delete(k)) puts.push(k); } };
    const w = world(["3_2"]) as LifeWorld & { farTiles?: LifeWorld["farTiles"] };
    const nearTiles = w.lifeTiles.bind(w);
    let near = false, far = ["3_2", "4_2"];
    w.lifeTiles = () => near ? nearTiles() : [];
    w.farTiles = () => far.map(key => ({ key, tile: tiles.get(key)!, dist: key === "3_2" ? 1500 : 2500 }));
    const rl = new RealLife({ scene: new THREE.Scene(), world: w, traffic: null, life: null, lamps, mobile: false, budget: 1000 });
    // (the nearest tile's first, in small steps)
    for (let k = 0; k < 500 && groups.size < 1; k++) rl.update({ x: 0, z: 0 }, DT);
    expect([...groups.keys()]).toEqual(["street 3_2"]);
    for (let k = 0; k < 500 && groups.size < 2; k++) rl.update({ x: 0, z: 0 }, DT);
    expect(groups.size).toBe(2);
    const n = groups.get("street 3_2")!;
    near = true; far = ["4_2"];
    for (let k = 0; k < 3; k++) rl.update({ x: 3500, z: 2500 }, DT);
    expect(rl.stats.posts).toBeGreaterThan(20);
    expect(Math.abs(groups.get("street 3_2")! - n)).toBeLessThanOrEqual(1);
    near = false; far = ["3_2", "4_2"];
    for (let k = 0; k < 3; k++) rl.update({ x: 0, z: 0 }, DT);
    expect(rl.stats.posts).toBe(0);
    expect(puts).toEqual([]);
    far = ["4_2"];
    rl.update({ x: 0, z: 0 }, DT);
    expect(puts).toEqual(["street 3_2"]);
    rl.dispose();
    expect(groups.size).toBe(0);
  });

  it("keeps the people's walks on the pavements", () => {
    const rl = new RealLife({ scene: new THREE.Scene(), world: world(["3_2"]), traffic: null, life: null, lamps: null, mobile: false, budget: 1000 });
    // (life: null, so the walks are filed by hand)
    const walks = walkRoads(T32);
    (rl as unknown as { addWalks(l: unknown): void }).addWalks({ key: "3_2", tile: T32, paveKeys: [], walks: null });
    const net = new WalkNet({ clear: () => true, way: () => true, paved: (x, z) => rl.paved(x, z) });
    net.add(walks);
    let pts = 0, onPave = 0, onCarriageway = 0;
    for (const w of net.near(3200, 2500, 900)) for (const [i, p] of w.pts.entries()) {
      pts++;
      if (rl.paved(p[0], p[1])) onPave++;
      // (across the mouth of a side street is the only place they're on a carriageway)
      if (!w.cross[i] && T32.roads.some(r => lineDist(r.pts, p[0], p[1]) < r.width / 2 - 0.1)) onCarriageway++;
    }
    expect(pts).toBeGreaterThan(200);
    expect(onPave / pts).toBeGreaterThan(0.9);
    expect(onCarriageway).toBe(0);
  });
});

// ---- the real tiles (where they're built) ------------------------------------------------------------

const DIR = "public/assets/real/";
const real = existsSync(DIR + "index.json") && existsSync(DIR + "buildings");
describe.runIf(real)("the real tiles' parked cars and places", () => {
  const index = real ? (JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex) : null;
  const terrain = index ? TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin")) : null;
  for (const [name, lat, lon] of [["Salmiya", 29.3361, 48.0763], ["Rumaithiya", 29.3125, 48.075], ["Hawalli", 29.3375, 48.03]] as const) {
    it(`${name}: no parked car in a building, a lot's wall, on a road or on another car`, () => {
      const [i, j] = tileOf(...toWorld(lat, lon));
      const f = `${DIR}tiles/${i}_${j}.bin`, g = `${DIR}buildings/${i}_${j}.bin`;
      if (!existsSync(f) || !existsSync(g)) return;
      const tile = decodeTile(readFileSync(f)) as RealTile, bt = decodeBuildings(readFileSync(g));
      const a = drawArrays(tile, bt, { ground: (x, z) => terrain!.heightAt(x, z), mobile: false }, 0, unpackRoads(packRoads(tile)));
      const cars = a.spots.cars;
      expect(cars.length).toBeGreaterThan(100);
      // (by 40 m cell, to look only at what's near)
      const near = <T extends { x: number; z: number }>(list: T[], key: (o: T) => [number, number][]) => {
        const m = new Map<string, T[]>();
        for (const o of list) for (const [x, z] of key(o)) { const k = `${Math.floor(x / 40)},${Math.floor(z / 40)}`; (m.get(k) ?? m.set(k, []).get(k)!).push(o); }
        return (x: number, z: number) => m.get(`${Math.floor(x / 40)},${Math.floor(z / 40)}`) ?? [];
      };
      const rings = bt.buildings.filter(b => b.ring.length >= 3 && b.kind !== "yard" && b.kind !== "park").map(b => ({ x: b.ring[0]![0], z: b.ring[0]![1], r: b.ring }));
      const byRing = near(rings, o => o.r);
      const roadSegs = tile.roads.filter(r => !r.bridge && !r.tunnel && r.layer === 0);
      for (const c of cars) {
        const foot = corners(c.x, c.z, c.yaw, 0.95, 2.4);
        for (const [x, z] of [...foot, [c.x, c.z] as [number, number]]) {
          for (const b of byRing(x, z)) expect(inside(x, z, b.r), `car at ${c.x.toFixed(1)}, ${c.z.toFixed(1)} in a building`).toBe(false);
        }
        // (not on a carriageway: the kerbside ones are up on the pavement)
        for (const r of roadSegs) expect(lineDist(r.pts, c.x, c.z), `car at ${c.x.toFixed(1)}, ${c.z.toFixed(1)} on a road`).toBeGreaterThan(r.width / 2);
      }
      const byCar = near(cars, o => [[o.x, o.z]]);
      for (const c of cars) for (const o of byCar(c.x, c.z)) if (o !== c) expect(Math.hypot(o.x - c.x, o.z - c.z)).toBeGreaterThan(2.4);
      // the places people gather: outside the buildings
      for (const h of a.spots.people) for (const b of byRing(h.x, h.z)) expect(inside(h.x, h.z, b.r)).toBe(false);
      // and no street lamp standing in one
      for (const p of lampPosts(tile)) for (const c of byCar(p.x, p.z)) {
        const dx = p.x - c.x, dz = p.z - c.z, ca = Math.cos(c.yaw), sa = Math.sin(c.yaw);
        const lx = dx * ca - dz * sa, lz = dx * sa + dz * ca;
        expect(Math.abs(lx) < 1.25 && Math.abs(lz) < 2.8, `lamp at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} in a car`).toBe(false);
      }
      expect(Math.floor(cars[0]!.x / TILE)).toBe(i);
    });
  }
});
