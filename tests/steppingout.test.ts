import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { Traffic } from "../src/world/traffic/Traffic";
import { ENV } from "../src/world/env/shared";
import type { Road } from "../src/world/traffic/roads";
import { useModelCars } from "./helpers/modelCars";

const DT = 1 / 60;
const road: Road = { pts: [[0, -700], [0, 700]], width: 7, lanes: 1, oneWay: false, kind: "main", speed: 14 };
interface Inner { x: number; z: number; v: number; acc: number; dip: number; flash: number; hz: number; uid: number; alive: boolean; braking: boolean; kind: { length: number; width: number }; ahead: number; who: { react: number } }
/** the traffics tried: whoever comes along first in each is somebody else, in another car, at their own speed (11.5 … 15.8 m/s) and as quick or slow to react as they are */
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

beforeAll(async () => { await useModelCars(); });

/** What a driver does when somebody on foot goes from the kerb (4 m off) to the middle of their lane at `pace` m/s, getting there with the car's nose `room` m away, and stays. */
function stepOut(room: number, pace: number, o: { strike?: boolean; seed?: number; secs?: number } = {}) {
  const t = new Traffic(new THREE.Scene(), [road], { seed: o.seed ?? 4, max: 14 }), focus = new THREE.Vector3(-40, 0, 0);
  let hoots = 0, struck = 0;
  const cars = (t as unknown as { cars: Inner[] }).cars, secs = 4.25 / pace;
  // somebody driving along on their own, up to speed
  let c: Inner | undefined;
  for (let i = 0; i < 60 * 90 && !c; i++) {
    t.update(DT, focus);
    if (i > 600) c = cars.find(a => a.alive && a.hz > 0.9 && a.v > 11.5 && Math.abs(a.acc) < 0.3 && a.z > -160 && a.z < 80 && a.kind.width > 1.6 && a.kind.length < 6 && !cars.some(b => b !== a && b.alive && b.hz > 0 && b.z > a.z && b.z < a.z + 90));
  }
  expect(c, "nobody came").toBeDefined();
  if (o.strike) t.onStruck = (_vx, vz) => { struck = struck || Math.abs(vz); };
  const car = c!, v0 = car.v, at = car.z + car.kind.length / 2 + room + v0 * secs, log: { t: number; v: number; a: number; gap: number; dip: number }[] = [];
  focus.set(-6, 0, at);
  // (its own horn: whoever's kept waiting behind it may sound theirs)
  t.onHorn = (x, z) => { if (Math.hypot(x - car.x, z - car.z) < 1) hoots++; };
  t.update(0, focus);
  let flashes = 0, lit = false, was = car.v;
  for (let k = 0; k < (o.secs ?? 9) * 60; k++) {
    focus.x = Math.min(-1.75, -6 + pace * k * DT);
    t.update(DT, focus);
    if (car.flash > 0 && !lit) flashes++;
    lit = car.flash > 0;
    log.push({ t: k * DT - secs, v: car.v, a: (car.v - was) / DT, gap: at - car.z - car.kind.length / 2, dip: car.dip });
    was = car.v;
  }
  t.dispose();
  return { log, v0, hoots, flashes, struck, react: car.who.react, rest: log.findIndex(l => l.v < 0.02), hardest: Math.min(...log.map(l => l.a)) };
}

describe("somebody on foot steps out in front of a driver", () => {
  const jerk = (r: ReturnType<typeof stepOut>) => Math.max(...r.log.slice(1).map((l, i) => Math.abs(l.a - r.log[i]!.a) / DT));

  it("they brake as a car can: a moment to react, a quarter of a second to bite, no harder than tyres hold, and a soft last metre; whoever's driving", () => {
    for (const seed of SEEDS) for (const [room, pace] of [[40, 1.5], [16, 1.5], [16, 5], [10, 5], [5, 5], [2, 5]] as const) {
      const r = stepOut(room, pace, { strike: true, seed }), name = `traffic ${seed}: ${room} m, ${pace} m/s`;
      expect(r.hardest, name).toBeGreaterThan(-9.3);
      expect(jerk(r), name).toBeLessThan(80);
      expect(r.rest, name).toBeGreaterThan(0);
      // (as much of a second as a driver takes, and then the brakes: not at the very frame they step out)
      const on = r.log.find(l => l.a < -3)!, from = r.log.find(l => l.gap < 9 + r.v0 ** 2 / 10 && l.t > -1.3)!;
      expect(on.t - Math.min(0, from.t), name).toBeGreaterThan(0.2);
      // (short of them, with room to spare; the slowest to react, with somebody running out 10 m ahead, only just)
      if (room >= 10) { expect(r.struck, name).toBe(0); expect(r.log[r.rest]!.gap, name).toBeGreaterThan(r.react < 1.3 ? 0.6 : 0.5); expect(r.log[r.rest]!.gap, name).toBeLessThan(3); }
      // (its nose goes down as it brakes, and comes level again)
      expect(Math.min(...r.log.map(l => l.dip)), name).toBeLessThan(-0.02);
      if (room >= 10) expect(Math.abs(r.log.at(-1)!.dip), name).toBeLessThan(0.004);
    }
  });

  it("with no room left they're still braking as they reach them, slower than they came, and stop: nobody drives on", () => {
    for (const seed of SEEDS) for (const room of [5, 2]) {
      const r = stepOut(room, 5, { strike: true, seed }), name = `traffic ${seed}: ${room} m`, rest = r.log[r.rest]!;
      expect(r.rest, name).toBeGreaterThan(0);
      // (2 m is no room for anybody. In 5 m the slower of them, braking from when they saw somebody running at the
      // road, just pull up, or are down to a crawl as they get there)
      if (room === 2) expect(r.struck, name).toBeGreaterThan(2);
      if (r.struck > 0) {
        // (the slowest to react have hardly begun to brake by then)
        expect(r.struck, name).toBeLessThan(r.react < 1.3 ? r.v0 * 0.9 : r.v0 - 0.3);
        // (and from what they hit them at they stop as short as tyres can: 8 m on from 12 m/s)
        expect(rest.gap, name).toBeGreaterThan(-(r.struck * r.struck / 18 + 1.5));
      } else expect(rest.gap, name).toBeGreaterThan(-0.6);
      expect(r.log[Math.min(r.log.length - 1, r.rest + 120)]!.v, name).toBeLessThan(0.05);
    }
  });

  it("they sound the horn by day, and flash their headlamps twice at night", () => {
    const day = stepOut(16, 1.5, { strike: true });
    expect(day.hoots).toBeGreaterThan(0);
    expect(day.flashes).toBe(0);
    const was = ENV.night.value;
    ENV.night.value = 1;
    try {
      const night = stepOut(16, 1.5, { strike: true });
      expect(night.flashes).toBeGreaterThan(0);
      expect(night.hoots).toBe(0);
    } finally { ENV.night.value = was; }
  });

  it("not on foot there (flying over the map), nobody brakes for them", () => {
    const t = new Traffic(new THREE.Scene(), [road], { seed: 4, max: 14 }), focus = new THREE.Vector3(-1.75, 0, 0);
    t.afoot = false;
    let through = 0;
    for (let i = 0; i < 60 * 40; i++) { t.update(DT, focus); for (const v of t.near(-1.75, 0, 1.5)) if (v.speed > 5) through++; }
    expect(through).toBeGreaterThan(0);
    t.dispose();
  });
});
