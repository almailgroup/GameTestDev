import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync, statSync } from "node:fs";
import * as THREE from "three";
import { CATEGORIES, MODELS, pickModel, type CatalogModel, type Category } from "../src/world/traffic/catalog";
import { CarPool, POOL, SWAP_AFTER, SWAP_EVERY, SWAP_GAP, carPool, inPlay, modelsInPlay, poolPlan, startCarPool, stopCarPool, type PoolOptions } from "../src/world/traffic/carPool";
import { forgetModel, loadModel, modelLods, modelReady, modelSource, modelsHeld, modelsLoaded, modelsPending, setModelSource } from "../src/world/traffic/modelCars";
import { WHEEL_ROOM, dropWheelShapes, setWheelShapes, wheelRoom, wheelRow } from "../src/world/traffic/wheelShapes";
import { Traffic } from "../src/world/traffic/Traffic";
import { ParkedCars } from "../src/world/traffic/ParkedCars";
import { CAR_SPOTS, clearCars, parkCar } from "../src/world/env/carSpots";
import { parkedKind, pickVehicle } from "../src/world/traffic/vehicles";
import type { Road } from "../src/world/traffic/roads";
import { readLods } from "./helpers/modelCars";

/**
 * The models in play (world/traffic/carPool.ts): how many, that every category has one, that they
 * turn over until every model's had its turn, that nothing in use is taken away, that only what's
 * in play is fetched, and that the same seed gives the same ones.
 */

const fake = (id: string, category: Category, weight = 1): CatalogModel => ({ id, category, weight, format: "model" } as CatalogModel);
/** a catalog as big as the game's is to be: 51 models of seven kinds, some of them rare */
const BIG: CatalogModel[] = [
  ...Array.from({ length: 11 }, (_, i) => fake(`suv${i}`, "suv", i % 4 === 3 ? 0.4 : 1)),
  ...Array.from({ length: 8 }, (_, i) => fake(`lux${i}`, "luxury_suv")),
  ...Array.from({ length: 10 }, (_, i) => fake(`pickup${i}`, "pickup", i === 0 ? 0.4 : 1)),
  ...Array.from({ length: 12 }, (_, i) => fake(`sedan${i}`, "sedan")),
  ...Array.from({ length: 2 }, (_, i) => fake(`hatch${i}`, "hatchback")),
  ...Array.from({ length: 7 }, (_, i) => fake(`coupe${i}`, "coupe", 0.6)),
  fake("van0", "van"),
];

/** a pool over a made-up catalog, its files "fetched" by hand: what was asked for, what's held, what was given back */
function rig(o: Partial<PoolOptions> & { models?: readonly CatalogModel[] } = {}) {
  const asked: string[] = [], held = new Set<string>(), dropped: string[] = [], inFlight = new Set<string>(), used = new Set<string>();
  let twice = false, most = 0;
  const pool = new CarPool({
    models: BIG, ...POOL.phone, seed: 7,
    load: async id => {
      if (inFlight.has(id) || held.has(id)) twice = true;
      asked.push(id);
      inFlight.add(id);
      await Promise.resolve();
      inFlight.delete(id);
      held.add(id);
      most = Math.max(most, held.size);
      return true;
    },
    drop: id => { held.delete(id); dropped.push(id); },
    ...o,
  });
  // (cars on the road, which go by themselves; and parked ones, which stay)
  const parked = new Set<string>();
  pool.users.push({ uses: id => used.has(id), forget: () => {} }, { stays: true, uses: id => parked.has(id), forget: () => {} });
  /** `seconds` of play, a second at a time, the player at (x, 0) */
  const run = async (seconds: number, x = 0) => { for (let t = 0; t < seconds; t++) { pool.update(1, x, 0); await Promise.resolve(); await Promise.resolve(); } };
  return { pool, asked, held, dropped, used, parked, run, get twice() { return twice; }, get most() { return most; } };
}

const byCategory = (list: readonly CatalogModel[]) => { const n: Partial<Record<Category, number>> = {}; for (const m of list) n[m.category] = (n[m.category] ?? 0) + 1; return n; };

/** each category's heaviest weight */
const byTop = (list: readonly CatalogModel[]) => { const n: Partial<Record<Category, number>> = {}; for (const m of list) n[m.category] = Math.max(n[m.category] ?? 0, m.weight); return n; };

afterEach(() => stopCarPool());

describe("how many models are in play", () => {
  it("a phone starts with 10 and fills up to 12; a computer with 13, up to 18", async () => {
    for (const [device, first, size] of [[POOL.phone, 10, 12], [POOL.desktop, 13, 18]] as const) {
      const r = rig({ ...device });
      expect(r.pool.playing).toHaveLength(first);
      await r.pool.start();
      expect(r.asked).toHaveLength(first);
      await r.run((size - first) * SWAP_EVERY + 5);
      expect(r.pool.playing).toHaveLength(size);
      // (and stays there, whatever comes and goes after)
      await r.run(20 * SWAP_EVERY);
      expect(r.pool.playing).toHaveLength(size);
    }
  });

  it("with fewer models than places, all of them are in, and nothing more is asked for", async () => {
    const few = BIG.slice(0, 5), r = rig({ models: few });
    expect(r.pool.playing.map(m => m.id).sort()).toEqual(few.map(m => m.id).sort());
    await r.pool.start();
    await r.run(10 * SWAP_EVERY);
    expect(r.asked).toHaveLength(5);
  });

  it("the places are shared out as the roads' traffic is: one of every kind, more of the common kinds, none more than there are", () => {
    const p = poolPlan(12, BIG);
    expect([...p.values()].reduce((a, n) => a + n, 0)).toBe(12);
    expect(Object.fromEntries(p)).toEqual({ suv: 4, luxury_suv: 1, pickup: 2, sedan: 2, hatchback: 1, coupe: 1, van: 1 });
    const q = poolPlan(18, BIG);
    expect([...q.values()].reduce((a, n) => a + n, 0)).toBe(18);
    expect(q.get("suv")!).toBeGreaterThan(q.get("luxury_suv")!);
    expect(q.get("van")).toBe(1);
    // (the game's own catalog, whatever's in it by now)
    for (const n of [10, 12, 13, 18]) {
      const g = poolPlan(n, MODELS), have = byCategory(MODELS.filter(m => m.weight > 0));
      expect([...g.values()].reduce((a, k) => a + k, 0)).toBe(Math.min(n, MODELS.filter(m => m.weight > 0).length));
      for (const [c, k] of g) { expect(k).toBeGreaterThanOrEqual(1); expect(k).toBeLessThanOrEqual(have[c]!); }
    }
  });
});

describe("every category is served", () => {
  it("from the first set on, through every swap: a place that asks for a kind the catalog has always gets one", async () => {
    for (const seed of [1, 2, 3, 965, 31337]) {
      const r = rig({ seed }), have = CATEGORIES.filter(c => BIG.some(m => m.category === c));
      await r.pool.start();
      for (let k = 0; k < 60; k++) {
        const n = byCategory(r.pool.playing);
        for (const c of have) {
          expect(n[c] ?? 0, `${c} with seed ${seed} after ${k} swaps`).toBeGreaterThanOrEqual(1);
          expect(pickModel(0.5, { [c]: 1 }, m => r.pool.inPlay(m.id), r.pool.playing)!.category).toBe(c);
        }
        await r.run(SWAP_EVERY);
      }
    }
  });

  it("the common models are in the first set more often than the rare ones", () => {
    let common = 0, rare = 0;
    for (let seed = 1; seed <= 400; seed++) {
      const first = new Set(rig({ seed }).pool.playing.map(m => m.id));
      if (first.has("suv0")) common++;
      if (first.has("suv3")) rare++;
    }
    expect(common).toBeGreaterThan(rare * 1.3);
    expect(rare).toBeGreaterThan(20);
  });
});

describe("the rare stay rare", () => {
  it("in the game's own catalog no category that carries much of the traffic is ever down to its rare models, and each still has its turn", async () => {
    const top = byTop(MODELS), rare = (m: CatalogModel) => m.weight < top[m.category]! * 0.4 && !["hatchback", "coupe"].includes(m.category);
    expect(MODELS.filter(rare).length).toBeGreaterThan(4);
    for (const device of [POOL.phone, POOL.desktop]) for (const seed of [1, 2, 3, 965]) {
      const r = rig({ ...device, seed, models: MODELS });
      await r.pool.start();
      for (let k = 0; k < MODELS.length + 5; k++) {
        for (const c of ["suv", "luxury_suv", "pickup", "sedan"] as const) {
          const its = r.pool.playing.filter(m => m.category === c);
          expect(its.filter(rare).length, `${c}, seed ${seed}, minute ${k}`).toBeLessThanOrEqual(1);
          expect(its.length - its.filter(rare).length, `${c}, seed ${seed}, minute ${k}`).toBeGreaterThanOrEqual(1);
        }
        await r.run(SWAP_EVERY);
      }
      expect(r.pool.debug().met).toBe(MODELS.length);
    }
  });
});

describe("the pool turns over", () => {
  it("every model has had its turn within a minute for each one that wasn't in the first set (41 minutes on a phone, 38 on a computer, with 51 models)", async () => {
    for (const device of [POOL.phone, POOL.desktop]) {
      const r = rig({ ...device });
      await r.pool.start();
      expect(SWAP_EVERY).toBe(60);
      await r.run((BIG.length - device.first) * SWAP_EVERY + 5);
      expect(r.pool.debug().met).toBe(BIG.length);
      expect(new Set(r.asked).size).toBe(BIG.length);
      // (what left was given back: never more held than in play and the few that linger)
      expect(r.most).toBeLessThanOrEqual(device.size + 1);
      expect(r.held.size).toBeLessThanOrEqual(device.size + 1);
    }
  });

  it("travelling brings the next sooner: one for each stretch of road, never two in a quarter of a minute", async () => {
    const r = rig();
    await r.pool.start();
    await r.run(3);
    const before = r.pool.swaps;
    // (150 km/h down a highway for a minute and a half)
    for (let t = 0; t < 90; t++) await r.run(1, t * 42);
    const gone = r.pool.swaps - before;
    expect(gone).toBeGreaterThanOrEqual(Math.floor(90 * 42 / SWAP_AFTER) - 1);
    expect(gone).toBeLessThanOrEqual(90 / SWAP_GAP);
    expect(gone).toBeGreaterThan(90 / SWAP_EVERY);
  });

  it("the one that's been out longest comes in, and the one of its kind that's been in longest leaves", async () => {
    const r = rig({ first: 12 });
    await r.pool.start();
    const was = r.pool.debug();
    await r.run(SWAP_EVERY + 2);
    const now = r.pool.debug(), came = now.playing.filter(id => !was.playing.includes(id)), left = was.playing.filter(id => !now.playing.includes(id));
    expect(came).toEqual([was.queue[0]]);
    expect(left).toHaveLength(1);
    const kind = (id: string) => BIG.find(m => m.id === id)!.category;
    expect(kind(left[0]!)).toBe(kind(came[0]!));
    expect(left[0]).toBe(was.playing.find(id => kind(id) === kind(came[0]!)));
    // (and waits its turn again at the queue's end)
    expect(now.queue[now.queue.length - 1]).toBe(left[0]);
  });
});

describe("nothing in use is taken away", () => {
  it("a model that's left play keeps its shapes while a car of it is about, and gives them back a few seconds after the last has gone", async () => {
    const r = rig({ first: 12 });
    await r.pool.start();
    const mine = r.pool.playing.find(m => m.category === "suv")!.id;
    r.used.add(mine);
    // (long enough for every SUV to have left play)
    await r.run(40 * SWAP_EVERY);
    expect(r.pool.inPlay(mine)).toBe(false);
    expect(r.pool.holds(mine)).toBe(true);
    expect(r.held.has(mine)).toBe(true);
    expect(r.dropped).not.toContain(mine);
    r.used.delete(mine);
    await r.run(2);
    expect(r.held.has(mine)).toBe(true);
    await r.run(6);
    expect(r.held.has(mine)).toBe(false);
    expect(r.pool.holds(mine)).toBe(false);
  });

  it("while as many as may linger are still about no more leave: what's held never passes in play and those few", async () => {
    const r = rig({ first: 12 });
    await r.pool.start();
    // (standing in a car park: every model that's in now has a car in sight)
    const parked = r.pool.playing.map(m => m.id);
    for (const id of parked) r.used.add(id);
    await r.run(30 * SWAP_EVERY);
    // (those that left with a car still in sight linger, as many as may; the newcomers that came and went since were given back, none of the parked ones)
    expect(r.pool.debug().lingering).toHaveLength(POOL.phone.spare);
    for (const id of r.pool.debug().lingering) expect(parked).toContain(id);
    for (const id of r.dropped) expect(parked).not.toContain(id);
    for (const id of parked) expect(r.held.has(id)).toBe(true);
    expect(r.most).toBeLessThanOrEqual(POOL.phone.size + POOL.phone.spare);
    // and it waits: no more come in while they stand there
    const swaps = r.pool.swaps, dropped = r.dropped.length;
    expect(swaps).toBeGreaterThanOrEqual(POOL.phone.spare);
    await r.run(10 * SWAP_EVERY);
    expect(r.pool.swaps).toBe(swaps);
    expect(r.dropped).toHaveLength(dropped);
    // (they walk on: the lingering ones go, and it turns over again)
    r.used.clear();
    await r.run(3 * SWAP_EVERY);
    expect(r.dropped.length).toBeGreaterThanOrEqual(dropped + POOL.phone.spare);
    expect(r.pool.swaps).toBeGreaterThan(swaps);
  });

  it("standing among parked cars of every model in play, the pool still turns over: the parked ones mostly stay in play, the others take turns", async () => {
    const r = rig({ first: 10 });
    await r.pool.start();
    const first = r.pool.playing.map(m => m.id);
    for (const id of first) r.parked.add(id);
    // (the traffic's cars: any model that's in play is on the road, and off it a minute after it's left)
    const road = new Map<string, number>();
    for (let t = 0; t < 45 * SWAP_EVERY; t++) {
      for (const m of r.pool.playing) road.set(m.id, t);
      r.used.clear();
      for (const [id, at] of road) if (t - at < 50) r.used.add(id);
      await r.run(1);
      expect(r.held.size).toBeLessThanOrEqual(POOL.phone.size + POOL.phone.spare);
    }
    // none of the parked ones' shapes were given back, and no more of them left play than may linger less one
    for (const id of first) expect(r.held.has(id)).toBe(true);
    for (const id of r.dropped) expect(first).not.toContain(id);
    const left = first.filter(id => !r.pool.inPlay(id));
    expect(left.length).toBeLessThanOrEqual(POOL.phone.spare - 1);
    // and it went on turning over all the while: most of the catalog met without a step taken
    const d = r.pool.debug();
    console.info(`standing among parked cars for 45 minutes: ${d.swaps} came in, ${d.met} of ${d.of} models met, ${left.length} of the parked ones' models out of play`);
    expect(d.swaps).toBeGreaterThan(30);
    expect(d.met).toBeGreaterThan(30);
    expect(r.twice).toBe(false);
  });

  it("ten minutes with no signal: once it's back every model comes again, a car left behind's too", async () => {
    let up = true, broken = "";
    const r = rig({ models: BIG, load: async id => up && id !== broken });
    await r.pool.start();
    const run = async (s: number) => { for (let i = 0; i < s; i++) { r.pool.update(1, 0, 0); await Promise.resolve(); await Promise.resolve(); } };
    await run(300);
    up = false;
    const left = r.pool.debug().queue[0]!;
    r.pool.need(left);
    await run(600);
    expect(r.pool.holds(left)).toBe(false);
    // (and one whose file never comes keeps none of the others waiting)
    broken = r.pool.debug().queue[1]!;
    up = true;
    r.pool.need(left);
    await run(3);
    expect(r.pool.holds(left)).toBe(true);
    await run(3600);
    expect(r.pool.debug().met).toBe(BIG.length - 1);
  });

  it("a car left behind whose model has gone brings its shapes back when it's needed, without the model coming into play", async () => {
    const r = rig({ first: 12 });
    await r.pool.start();
    const out = r.pool.debug().queue[5]!;
    r.pool.need(out);
    r.pool.need(out);
    r.used.add(out);
    await r.run(3);
    expect(r.asked.filter(id => id === out)).toHaveLength(1);
    expect(r.held.has(out)).toBe(true);
    expect(r.pool.inPlay(out)).toBe(false);
    expect(r.pool.playing.map(m => m.id)).not.toContain(out);
    r.used.delete(out);
    await r.run(8);
    expect(r.held.has(out)).toBe(false);
    // (asked for one that's in play, or one there's no such model of: nothing happens)
    r.pool.need(r.pool.playing[0]!.id);
    r.pool.need("no-such-car");
    await r.run(2);
    expect(r.twice).toBe(false);
  });
});

describe("what's fetched", () => {
  it("only the models in play: the first set at the start, then one for each that comes in", async () => {
    const r = rig();
    expect(r.asked).toHaveLength(0);
    await r.pool.start();
    expect([...r.asked].sort()).toEqual(r.pool.playing.map(m => m.id).sort());
    for (let k = 0; k < 30; k++) {
      await r.run(SWAP_EVERY);
      // (everything asked for so far has been in play; everything in play was asked for)
      expect(r.asked.length).toBe(POOL.phone.first + r.pool.swaps);
      for (const m of r.pool.playing) expect(r.asked).toContain(m.id);
    }
  });

  it("nothing twice at once: a model's asked for again only after it's been given back", async () => {
    const r = rig();
    await r.pool.start();
    await r.run(3 * BIG.length * SWAP_EVERY);
    expect(r.twice).toBe(false);
    // (every model's been round more than once by now)
    expect(r.asked.length).toBeGreaterThan(BIG.length * 2);
  });

  it("the same seed, the same first set and the same order after; another seed, another", async () => {
    const a = rig({ seed: 42 }), b = rig({ seed: 42 }), c = rig({ seed: 43 });
    expect(a.pool.debug()).toEqual(b.pool.debug());
    for (const r of [a, b, c]) { await r.pool.start(); await r.run(25 * SWAP_EVERY); }
    expect(a.asked).toEqual(b.asked);
    expect(a.pool.debug()).toEqual(b.pool.debug());
    expect(a.asked).not.toEqual(c.asked);
    // (and from visit to visit the first sets differ)
    const firsts = new Set(Array.from({ length: 30 }, (_, s) => rig({ seed: s + 1 }).pool.playing.map(m => m.id).sort().join()));
    expect(firsts.size).toBeGreaterThan(25);
  });

  it("the start fetches no more than it used to: the first set's files are under the 7.0 MB that every model's came to", () => {
    // (the sixteen models' traffic files as they were when every one was fetched at the start: 7,005,216 bytes)
    const BEFORE = 7_005_216;
    for (const device of [POOL.phone, POOL.desktop]) {
      let most = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const pool = new CarPool({ ...device, seed, load: async () => true, drop: () => {} });
        let bytes = 0;
        for (const m of pool.playing) bytes += statSync(`public/assets/vehicles/${m.lods ?? m.file}`).size;
        most = Math.max(most, bytes);
      }
      console.info(`the start's models, at most: ${(most / 1e6).toFixed(2)} MB of ${(BEFORE / 1e6).toFixed(2)} (${device.first} models)`);
      expect(most).toBeLessThan(BEFORE);
    }
  });
});

// ---- with the game's own models, traffic and car parks ------------------------------------------------

const road: Road = { pts: [[0, -700], [0, 700]], width: 14, lanes: 2, oneWay: false, kind: "main", speed: 16 };
const REAL = MODELS.filter(m => m.format === "model");

/** the game's pool over its own catalog, its files read from disk as the game reads them */
function realPool(o: Partial<PoolOptions> = {}) {
  const fetched: string[] = [];
  const pool = startCarPool({
    phone: true, seed: 5,
    load: async id => { fetched.push(id); const m = MODELS.find(x => x.id === id)!; if (m.format === "model") setModelSource(id, await readLods(id)); return true; },
    ...o,
  });
  return { pool, fetched };
}

describe("the pool in the game", () => {
  beforeAll(() => { for (const id of modelsHeld()) forgetModel(id); });

  it("with no pool every model's in play, as the tools and the tests have it", () => {
    expect(carPool()).toBeNull();
    expect(modelsInPlay()).toBe(MODELS);
    for (const m of MODELS) expect(inPlay(m.id)).toBe(true);
  });

  it("the traffic and the car parks pick only from the models in play, and hold only those; one that leaves is given back whole", async () => {
    const { pool, fetched } = realPool({ first: 6, size: 6, spare: 2 });
    await pool.start();
    expect(new Set(fetched)).toEqual(new Set(pool.playing.map(m => m.id)));
    expect(modelsHeld().sort()).toEqual(pool.playing.filter(m => m.format === "model").map(m => m.id).sort());
    const playing = new Set(pool.playing.map(m => m.id));
    for (let r = 0.0005; r < 1; r += 0.001) expect(playing.has(pickVehicle(r, "main", modelReady)!.name)).toBe(true);
    for (let s = 1; s < 500; s++) expect(playing.has(parkedKind("car", s * 7919)!.kind.name)).toBe(true);

    const scene = new THREE.Scene(), traffic = new Traffic(scene, [road], { max: 40, seed: 3 }), focus = new THREE.Vector3();
    pool.users.push(traffic);
    for (let t = 0; t < 20; t += 1 / 30) traffic.update(1 / 30, focus);
    const kinds = () => new Set(traffic.near(0, 0, 1e5).map(c => c.kind.name));
    expect(kinds().size).toBeGreaterThan(3);
    for (const k of kinds()) expect(playing.has(k)).toBe(true);

    // one of them leaves play with cars of it still on the road
    const out = pool.playing.find(m => m.format === "model" && kinds().has(m.id) && REAL.some(x => x.category === m.category && !playing.has(x.id)))!;
    expect(out, "a model on the road that another of its kind can take the place of").toBeTruthy();
    const gone: string[] = [];
    for (const g of modelLods(out.id)!.geometries) g.addEventListener("dispose", () => gone.push(out.id));
    const row = wheelRow(out.id);
    for (let t = 0; t < 40 * SWAP_EVERY && pool.inPlay(out.id); t++) { pool.update(1, 0, 0); await new Promise(f => setTimeout(f)); }
    expect(pool.inPlay(out.id)).toBe(false);
    // (still on the road: still held, still drawn)
    expect(traffic.uses(out.id)).toBe(true);
    expect(pool.holds(out.id)).toBe(true);
    expect(gone).toHaveLength(0);
    traffic.update(1 / 30, focus);
    expect(scene.children.some(o => o.name.startsWith(`traffic ${out.id}#`) && (o as THREE.InstancedMesh).count > 0)).toBe(true);
    // no new one's made of it, however long the traffic goes on
    const ofIt = () => traffic.near(0, 0, 1e5).filter(c => c.kind.name === out.id).map(c => c.uid);
    const were = new Set(ofIt());
    for (let t = 0; t < 120; t += 1 / 10) traffic.update(1 / 10, focus);
    for (const uid of ofIt()) expect(were.has(uid)).toBe(true);
    // the roads empty (you've gone somewhere else): then its shapes go, and everything drawn with them
    for (let k = 0; k < 5; k++) traffic.update(1 / 30, focus.set(9000, 0, 0));
    expect(traffic.uses(out.id)).toBe(false);
    for (let t = 0; t < 8; t++) { pool.update(1, 0, 0); await new Promise(f => setTimeout(f)); }
    expect(pool.holds(out.id)).toBe(false);
    expect(modelsHeld()).not.toContain(out.id);
    expect(gone).toHaveLength(3);
    expect(scene.children.some(o => o.name.startsWith(`traffic ${out.id}#`))).toBe(false);
    expect(wheelRow(out.id)).toBe(-1);
    // (a row for each model that's held, and no more)
    expect(wheelRoom().kinds).toBeLessThanOrEqual(modelsHeld().length);
    // (the next to come takes its wheels' row)
    expect(row).toBeGreaterThanOrEqual(0);
    traffic.dispose();
    for (const id of modelsHeld()) forgetModel(id);
  }, 240000);

  it("a parked car stays the model it was parked as: kept while it's in range, given back out of range, and back again when you return", async () => {
    clearCars();
    const { pool, fetched } = realPool({ first: 6, size: 6, spare: 2 });
    await pool.start();
    const scene = new THREE.Scene(), layer = new ParkedCars(scene, { range: 300, nearMax: 4 });
    pool.users.push(layer);
    const mine = pool.playing.find(m => m.format === "model" && REAL.some(x => x.category === m.category && !pool.inPlay(x.id)))!.id;
    parkCar({ kind: mine, variant: 0, paint: null, bare: false, x: 0, y: 0, z: -20, yaw: 0, owner: null });
    const cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 2000);
    const look = (x: number) => { cam.position.set(x, 1.6, 6); cam.lookAt(x, 0.8, -60); cam.updateMatrixWorld(); layer.update(cam); };
    const play = async (seconds: number, x: number) => { for (let t = 0; t < seconds; t++) { look(x); pool.update(1, 0, 0); await new Promise(f => setTimeout(f)); } };
    look(0);
    expect(layer.stats.drawn).toBe(1);
    // its model leaves play while you stand by it: it's still there
    await play(40 * SWAP_EVERY, 0);
    expect(pool.inPlay(mine)).toBe(false);
    expect(modelsHeld()).toContain(mine);
    expect(layer.stats.drawn).toBe(1);
    // you go a kilometre off: its shapes are given back
    await play(10, 1000);
    expect(modelsHeld()).not.toContain(mine);
    expect(scene.children.some(o => o.name.startsWith(`parked ${mine}#`))).toBe(false);
    // and come back: fetched again, and drawn as it was
    const before = fetched.filter(id => id === mine).length;
    await play(3, 0);
    expect(fetched.filter(id => id === mine).length).toBe(before + 1);
    expect(modelsHeld()).toContain(mine);
    expect(layer.stats.drawn).toBe(1);
    expect(pool.inPlay(mine)).toBe(false);
    expect(CAR_SPOTS.list[0]!.kind).toBe(mine);
    layer.dispose();
    clearCars();
    for (const id of modelsHeld()) forgetModel(id);
  }, 240000);

  it("the same seed gives the same traffic, pool and all", async () => {
    const drive = async () => {
      const { pool } = realPool({ first: 6, size: 6, spare: 2 });
      await pool.start();
      const scene = new THREE.Scene(), traffic = new Traffic(scene, [road], { max: 30, seed: 11 }), focus = new THREE.Vector3();
      pool.users.push(traffic);
      for (let t = 0; t < 3 * SWAP_EVERY; t++) {
        for (let k = 0; k < 10; k++) traffic.update(1 / 10, focus);
        pool.update(1, 0, 0);
        await new Promise(f => setTimeout(f));
      }
      const out = traffic.near(0, 0, 1e5).map(c => `${c.kind.name} ${c.variant} ${c.x.toFixed(2)} ${c.z.toFixed(2)}`).sort();
      traffic.dispose();
      stopCarPool();
      for (const id of modelsHeld()) forgetModel(id);
      return { out, pool: pool.debug() };
    };
    const a = await drive(), b = await drive();
    expect(a.out.length).toBeGreaterThan(5);
    expect(a.out).toEqual(b.out);
    expect(a.pool).toEqual(b.pool);
    expect(a.pool.swaps).toBeGreaterThanOrEqual(2);
  }, 240000);

  it("the start waits for the first set only, each file asked for once; a model that comes later is never waited for", async () => {
    const urls: string[] = [];
    let release: () => void = () => {};
    const gate = new Promise<void>(f => { release = f; });
    vi.stubGlobal("fetch", async (u: string) => { urls.push(String(u).split("/").pop()!.split("?")[0]!); await gate; return { ok: false, status: 404 }; });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const pool = startCarPool({ phone: true, seed: 9 }), first = pool.playing.map(m => m.id);
      const all = modelsLoaded();
      expect(modelsLoaded()).toBe(all);
      expect(modelsPending()).toBe(true);
      // (asked for again while it's on its way: the same request)
      const one = pool.playing.find(m => m.format === "model")!;
      expect(loadModel(one.id)).toBe(loadModel(one.id));
      release();
      await all;
      expect(modelsPending()).toBe(false);
      expect(urls.length).toBe(first.length);
      expect(new Set(urls).size).toBe(first.length);
      expect([...urls].sort()).toEqual(pool.playing.map(m => m.lods ?? m.file).sort());
      // one from the queue comes in later: asked for, and nothing waits
      const later = pool.debug().queue[0];
      if (later) { void loadModel(later, true); expect(modelsPending()).toBe(false); }
    } finally {
      vi.unstubAllGlobals();
      warn.mockRestore();
    }
  });
});

describe("a model that comes into play while the game's going", () => {
  it("is read and made a piece at a time, with a breath between for the frame that's due; then its file's pieces are let go", async () => {
    const m = REAL[0]!;
    forgetModel(m.id);
    vi.stubGlobal("fetch", async (u: string) => {
      const b = readFileSync(`public/assets/vehicles/${String(u).split("/").pop()!.split("?")[0]}`);
      return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
    });
    // (each breath is a turn of the timers: counted, and how long the work between two of them took)
    const real = setTimeout;
    let breaths = 0, last = 0, longest = 0;
    vi.stubGlobal("setTimeout", (f: () => void, ms?: number) => real(() => {
      if (!ms) { if (last) longest = Math.max(longest, performance.now() - last); breaths++; }
      f();
      if (!ms) last = performance.now();
    }, ms));
    try {
      const t0 = performance.now();
      expect(await loadModel(m.id, true)).toBe(true);
      console.info(`${m.id} came in over ${breaths} breaths in ${(performance.now() - t0).toFixed(0)} ms, the longest piece of work between two ${longest.toFixed(0)} ms`);
      // (six pieces read, the wheels' row, three shapes and three sets of plates)
      expect(breaths).toBeGreaterThanOrEqual(12);
      expect(modelReady(m.id)).toBe(true);
      // its shapes are there already (nothing left for the frame that first draws it), and whole
      const t1 = performance.now(), lods = modelLods(m.id)!;
      expect(performance.now() - t1).toBeLessThan(2);
      expect(lods.geometries).toHaveLength(3);
      const kept = await readLods(m.id);
      for (const [i, p] of (["lod.body", "mid.body", "far.body"] as const).entries()) {
        expect(lods.geometries[i]!.index!.count).toBe(kept.pieces[p].idx.length);
        expect(lods.geometries[i]!.getAttribute("position").count).toBe(kept.pieces[p].pos.length / 3);
      }
      expect(lods.plates.every(p => p.length === 2)).toBe(true);
      expect(wheelRow(m.id)).toBeGreaterThanOrEqual(0);
      // (the file's pieces as read, two megabytes of them, aren't kept beside the shapes)
      expect(modelSource(m.id)!.pieces["lod.body"].pos.length).toBe(0);
      expect(modelSource(m.id)!.info.wheels).toHaveLength(4);
      // asked for again: the same, nothing fetched
      expect(await loadModel(m.id, true)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      forgetModel(m.id);
    }
    expect(modelReady(m.id)).toBe(false);
    expect(modelLods(m.id)).toBeNull();
  }, 60000);
});

describe("the wheels' rows", () => {
  it("a kind that's gone leaves its row to the next, and there's room for as many kinds as ever come", () => {
    const shape = (r: number) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, -r, -r, 0, r, -r, 0, 0, r]), 3));
      g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0]), 3));
      g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(9).fill(1), 3));
      g.setAttribute("aFx", new THREE.BufferAttribute(new Float32Array(6), 2));
      g.setIndex([0, 1, 2]);
      return g;
    };
    const put = (id: string, r = 0.4) => setWheelShapes(id, { near: shape(r), mid: shape(r), far: shape(r) });
    const had = wheelRoom().kinds;
    put("zz-a"); put("zz-b");
    const rowA = wheelRow("zz-a"), rowB = wheelRow("zz-b");
    dropWheelShapes("zz-a");
    expect(wheelRow("zz-a")).toBe(-1);
    put("zz-c");
    expect(wheelRow("zz-c")).toBe(rowA);
    // (more than the pictures had room for: they grow, and every kind keeps its row)
    const ids = Array.from({ length: WHEEL_ROOM + 30 }, (_, i) => `zz-more-${i}`);
    for (const id of ids) put(id);
    expect(wheelRoom().room).toBeGreaterThanOrEqual(had + ids.length + 2);
    expect(new Set([...ids, "zz-b", "zz-c"].map(wheelRow)).size).toBe(ids.length + 2);
    expect(wheelRow("zz-b")).toBe(rowB);
    expect(wheelRow("zz-c")).toBe(rowA);
    for (const id of [...ids, "zz-b", "zz-c"]) dropWheelShapes(id);
    expect(wheelRoom().kinds).toBe(had);
  });
});
