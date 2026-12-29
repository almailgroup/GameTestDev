import * as THREE from "three";
import { existsSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { airside, AIRSIDE_BOX, townOf } from "../src/world/real/airfield/airside";
import { AIRFIELD } from "../src/world/real/airfield/data";
import { T2_LOOP, townRoads } from "../src/world/real/airfield/townRoads";
import { decodeBuildings, drawArrays } from "../src/world/real/blocks";
import { packRoads, unpackRoads } from "../src/world/real/blocksBuilder";
import { toLatLon, tileOf } from "../src/world/real/geo";
import { RealLife, type LifeWorld } from "../src/world/real/life/RealLife";
import { crossingsOf, signalHeads, walkRoads } from "../src/world/real/life/roads";
import { decodeTile } from "../src/world/real/tiles";
import type { RealTile } from "../src/world/real/types";
import { CAR_SPOTS, clearCars } from "../src/world/env/carSpots";
import { seeded, street } from "./helpers/puppets";
import { realPlace, realTiles } from "./helpers/realplace";

/**
 * Nobody's on foot on the airfield, and no street traffic drives or parks there: everything inside the
 * airport's fence (runways, taxiways, aprons, stands and the ground between) at every hour of the day.
 */
const DIR = "public/assets/real/";
const { x0, z0, x1, z1 } = AIRSIDE_BOX, [i0, j0] = tileOf(x0, z0), [i1, j1] = tileOf(x1, z1);
const field: RealTile[] = [];
if (realTiles) for (let j = j0 - 1; j <= j1 + 1; j++) for (let i = i0 - 1; i <= i1 + 1; i++) { const f = `${DIR}tiles/${i}_${j}.bin`; if (existsSync(f)) field.push(decodeTile(readFileSync(f))); }
/** how much of a line is inside, m (looked at every 2 m) */
function within(pts: readonly (readonly number[])[]): number {
  let n = 0;
  for (let k = 1; k < pts.length; k++) {
    const [ax, az] = pts[k - 1]! as [number, number], [bx, bz] = pts[k]! as [number, number], l = Math.hypot(bx - ax, bz - az);
    for (let s = 1; s < l; s += 2) if (airside(ax + (bx - ax) * s / l, az + (bz - az) * s / l)) n += 2;
  }
  return n;
}

beforeEach(() => { vi.spyOn(Math, "random").mockImplementation(seeded(5)); });
afterEach(() => { vi.restoreAllMocks(); });

describe("the airfield's fence", () => {
  it("has the runways, the taxiways, and every stand and its plane inside it", () => {
    for (const r of AIRFIELD.runways) for (let t = 0; t <= 1; t += 0.02) expect(airside(r.a[0]! + (r.b[0]! - r.a[0]!) * t, r.a[1]! + (r.b[1]! - r.a[1]!) * t)).toBe(true);
    for (const t of AIRFIELD.taxiways) for (let k = 0; k < t.pts.length; k += 2) expect(airside(t.pts[k]!, t.pts[k + 1]!), `${t.ref} ${t.pts[k]},${t.pts[k + 1]}`).toBe(true);
    for (const s of AIRFIELD.stands) for (const d of [0, 20, 40]) { const a = s.turn * Math.PI / 180; expect(airside(s.x - Math.sin(a) * d, s.z - Math.cos(a) * d), `stand ${s.name}`).toBe(true); }
  });
  it("leaves the terminals' fronts, kerbs, car parks and the streets outside", () => {
    for (const [x, z] of [[1161, 17738], [1243, 17706], [1089, 17774], [1200, 18000], [1768, 18203]]) expect(airside(x!, z!)).toBe(false);
    expect(within(T2_LOOP)).toBe(0);
  });
});

describe.runIf(realTiles)("nobody on foot and no street traffic on the airfield", () => {
  it("has no street, pavement, crossing, light or bus stop of the town's inside the fence", () => {
    let was = 0, streets = 0;
    for (const raw of field) {
      const t = townOf(raw);
      for (const r of raw.roads) if (!r.tunnel) was += within(r.pts);
      for (const r of townRoads(raw).roads) { if (r.pts.length > 1) streets++; if (!t.roads.some(q => q.tunnel && q.pts === r.pts)) expect(within(r.pts), `${r.name ?? r.kind} at ${r.pts[0]}`).toBe(0); }
      for (const w of walkRoads(t, true)) expect(within(w.pts), `a walk at ${w.pts[0]}`).toBeLessThan(6);
      for (const c of crossingsOf(t)) expect(airside(c.x, c.z)).toBe(false);
      for (const h of signalHeads(t)) expect(airside(h.x, h.z)).toBe(false);
      for (const p of t.points) expect(airside(p.x, p.z)).toBe(false);
    }
    // (there were kilometres of it)
    expect(was).toBeGreaterThan(5000);
    expect(streets).toBeGreaterThan(200);
  });

  it("parks no car and gives nobody a place inside it", () => {
    clearCars();
    const places: { x: number; z: number }[] = [], tiles = field.map(tile => {
      const f = `${DIR}buildings/${tile.i}_${tile.j}.bin`;
      const spots = existsSync(f) ? drawArrays(tile, decodeBuildings(readFileSync(f)), { ground: () => 34, mobile: false }, 0, unpackRoads(packRoads(tile))).spots : { cars: [], people: [] };
      // (somewhere to stand and to park right on the runway, as well)
      return { key: `${tile.i}_${tile.j}`, i: tile.i, j: tile.j, tile, ready: true, dist: 0, owner: null, spots: { cars: [...spots.cars, { x: tile.i * 1000 + 500, y: 34, z: tile.j * 1000 + 500, yaw: 0, where: "shop" as const, stay: 0, steer: 0, long: 9 }], people: spots.people } };
    });
    const world: LifeWorld = { *lifeTiles() { yield* tiles; }, floorAt: () => 34 };
    const rl = new RealLife({ scene: new THREE.Scene(), world, traffic: null, life: { add: (_r, h) => { places.push(...h ?? []); }, remove: () => {} }, lamps: null, mobile: false, budget: 1000 });
    for (let k = 0; k < 400; k++) rl.update({ x: 0, z: 16000 }, 1 / 30);
    expect(CAR_SPOTS.list.length).toBeGreaterThan(100);
    expect(CAR_SPOTS.list.filter(c => airside(c.x, c.z))).toEqual([]);
    expect(places.filter(p => airside(p.x, p.z))).toEqual([]);
    rl.dispose(); clearCars();
  }, 60_000);

  it("lets nobody stand, spawn, stroll or run there, wherever you are on it, at any hour", () => {
    const at = AIRFIELD.stands.filter((_, k) => k % 19 === 0).map(s => [s.x, s.z] as const);
    // (stands all round the field, both runways, and before each terminal's doors, right by the fence)
    const spots = [...at, [(AIRFIELD.runways[0]!.a[0]! + AIRFIELD.runways[0]!.b[0]!) / 2, (AIRFIELD.runways[0]!.a[1]! + AIRFIELD.runways[0]!.b[1]!) / 2] as const, [1161, 17730] as const, [-890, 16560] as const];
    let hour = 0, seen = 0, checked = 0;
    for (const [x, z] of spots) {
      const [lat, lon] = toLatLon(x, z), place = realPlace(lat, lon, 260);
      const s = street(14, { floor: place.floor, foot: place.foot, sense: place.sense, paved: place.paved, shut: airside }, 3, new THREE.Vector3(x, place.floor(x, z), z));
      place.fill(s.life);
      s.life.add([], [{ kind: "stand", x: x + 2, y: 34, z: z + 2, heading: 0, r: 2, room: 6 } as never]);
      for (let a = -240; a <= 240; a += 24) for (let b = -240; b <= 240; b += 24) if (airside(x + a, z + b)) { checked++; expect(s.life.clear(x + a, z + b)).toBe(false); expect(s.life.footing.gap(x + a, z + b)).toBe(0); }
      for (let h = 0; h < 24; h += 1, hour++) for (let t = 0; t < 5; t += 0.1) {
        s.step(0.1, h + t / 5);
        for (const w of s.crowd.people) {
          if (w.away) continue;
          const p = w.c.root.position;
          seen++;
          if (airside(p.x, p.z)) expect.fail(`someone at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} at ${h}:00, you at ${x.toFixed(0)}, ${z.toFixed(0)}`);
          // (and now and then something frightens them, from the town's side)
          if (t > 2 && t < 2.1) s.crowd.scare(w, p.x, p.z, p.x * 2 - x, p.z * 2 - z);
        }
      }
    }
    expect(checked).toBeGreaterThan(2000);
    // (there are people before the terminals)
    expect(seen).toBeGreaterThan(1000);
  }, 180_000);
});
