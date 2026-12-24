import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { Traffic, type Obstacle } from "../src/world/traffic/Traffic";
import type { Road } from "../src/world/traffic/roads";
import { useModelCars } from "./helpers/modelCars";

/** The player overtakes somebody: they ease off for the car that's pulled in, and never stop for it. */
const DT = 1 / 60;
const road: Road = { pts: [[0, -900], [0, 900]], width: 7, lanes: 1, oneWay: false, kind: "main", speed: 14 };
interface Inner { x: number; z: number; v: number; acc: number; hz: number; alive: boolean; kind: { length: number; width: number } }

beforeAll(async () => { await useModelCars(); });

interface Pass { faster: number; room: number; aside?: number; over?: number; brakes?: number; near?: number; seed?: number }

/**
 * The player's car (4.9 m by 1.95) comes by on the left `faster` m/s quicker, `aside` m between its
 * middle and theirs, and moves over into their lane in `over` s once its tail is `room` m past their
 * nose (less than 0: still alongside). `brakes`: then it brakes that hard, down to a stop.
 */
function overtake({ faster, room, aside = 3.5, over = 1.6, brakes = 0, near = 14, seed = 4 }: Pass) {
  const t = new Traffic(new THREE.Scene(), [road], { seed, max: 14 }), focus = new THREE.Vector3(1.75, 0, 0);
  const cars = (t as unknown as { cars: Inner[] }).cars;
  t.afoot = false;
  let c: Inner | undefined;
  for (let i = 0; i < 60 * 120 && !c; i++) {
    t.update(DT, focus);
    if (i > 600) c = cars.find(a => a.alive && a.hz > 0.9 && a.v > 11 && Math.abs(a.acc) < 0.3 && a.z > -300 && a.z < 0 && a.kind.width > 1.6 && a.kind.length < 6 && !cars.some(b => b !== a && b.alive && b.hz > 0 && b.z > a.z && b.z < a.z + 160));
  }
  expect(c, "nobody came").toBeDefined();
  const car = c!, half = 2.45, reach = half - 0.975, x0 = car.x, v0 = car.v;
  const nose: Obstacle = { x: 0, y: 0, z: 0, r: 1.275, vx: 0, vz: 0 }, tail: Obstacle = { ...nose };
  t.obstacles.push(nose, tail);
  let z = car.z - near, x = x0 + aside, v = v0 + faster, k = -1, was = car.v, hardest = 0, slowest = v0, hit = 0;
  for (let i = 0; i < 60 * 12; i++) {
    const past = z - half - (car.z + car.kind.length / 2);
    if (k < 0 && past > room) k = 0;
    if (k >= 0 && k < 1) { k = Math.min(1, k + DT / over); x = x0 + aside * (1 - k * k * (3 - 2 * k)); }
    if (k >= 1 && brakes) v = Math.max(0, v - brakes * DT);
    z += v * DT;
    for (const [o, s] of [[nose, 1], [tail, -1]] as const) { o.x = x; o.z = z + reach * s; o.vz = v; o.vx = 0; }
    focus.set(x, 0, z);
    t.update(DT, focus);
    const a = (car.v - was) / DT;
    was = car.v;
    hardest = Math.min(hardest, a); slowest = Math.min(slowest, car.v);
    if (Math.abs(x - car.x) < 0.975 + car.kind.width / 2) hit = Math.max(hit, Math.min(car.z + car.kind.length / 2 - (z - half), z + half - (car.z - car.kind.length / 2)));
  }
  t.dispose();
  return { v0, hardest, slowest, end: car.v, hit };
}

describe("the player overtakes a driver", () => {
  const all = (p: Pass) => [1, 4, 9].map(seed => overtake({ ...p, seed }));

  it("they lift off to let it in and drive on, however close it comes by or cuts in", () => {
    // (the first two, with a hand's breadth between the cars, were a dead stop in one frame)
    const passes: Pass[] = [
      { faster: 4, room: 30, aside: 2.15 }, { faster: 5, room: 25, aside: 1.98 }, { faster: 5, room: 6 }, { faster: 5, room: 0.3 }, { faster: 3, room: 0.3 },
      { faster: 8, room: -1 }, { faster: 12, room: 1 }, { faster: 1.5, room: 1, near: 1 }, { faster: 6, room: -2.5, over: 0.8 }, { faster: 3, room: -3.5, over: 1.2 },
    ];
    for (const p of passes) for (const r of all(p)) {
      const name = JSON.stringify(p);
      expect(r.hardest, name).toBeGreaterThan(-3);
      expect(r.slowest, name).toBeGreaterThan(r.v0 * 0.7);
    }
  }, 60_000);

  it("and if it brakes hard in front of them they brake as hard as a car can, and stop behind it", () => {
    for (const brakes of [4, 8]) for (const r of all({ faster: 4, room: 4, brakes })) {
      expect(r.hardest).toBeGreaterThan(-14.5);
      expect(r.hit).toBe(0);
    }
  }, 60_000);
});
