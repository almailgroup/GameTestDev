import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Vehicle } from "../src/engine/vehicle/Vehicle";
import { driveSpec } from "../src/engine/vehicle/specs";
import { fixtureTiles } from "../src/world/real/streets/fixtures";
import { trafficRoads } from "../src/world/real/life/roads";
import { Traffic } from "../src/world/traffic/Traffic";
import { BLEN, BMAX, BTX, BTZ, BX, BZ, CRISIS, FIRM, JERK, bendAt, bendCurve, bendSet, bendStep, easeAcc, laneRun, laneSecs, sweep, sweepAt, sweepBend, sweepSlope } from "../src/world/traffic/glide";
import { splitAtJunctions } from "../src/world/traffic/roadnet";
import type { Road } from "../src/world/traffic/roads";
import { useModelCars } from "./helpers/modelCars";
import { TrafficLog, innerCars, runLogged, type Doing, type InnerCar, type Metric } from "./helpers/trafficLog";

/** a car as the traffic keeps it, with what's read (and, in two tests, set) here of how it's moving across */
type Inner = InnerCar & { s: number; lo: number; hi: number; off: number; way: number; offTo: number; su: number; sig: number; sigLane: number; hurry: number; accel: number; keen: number; clear: boolean; acc: number; dwell: number; stopIn: number };
const cars = (t: Traffic) => innerCars(t) as Inner[];

const road = (pts: [number, number][], lanes: number, kind: Road["kind"] = "main", speed = 14): Road => ({ pts, width: lanes * 7, lanes, oneWay: false, kind, speed });

/** a town: a wide road with openings in its median, a main road crossing it at lights, side streets, a dead end, bends */
function town() {
  const roads = splitAtJunctions([
    road([[0, -800], [0, 800]], 3, "highway", 22),
    road([[-800, 0], [800, 0]], 2, "main", 16),
    road([[0, 300], [250, 300], [330, 330], [420, 420]], 1, "street", 11),
    road([[-300, 0], [-300, -250], [-280, -330], [-230, -380]], 1, "street", 11),
    road([[300, 0], [300, -200], [340, -300], [340, -420]], 2, "main", 14),
  ]);
  return { roads, signals: [{ x: 0, z: 0 }], uturns: [{ x: 0, z: -200 }, { x: 0, z: 170 }, { x: -170, z: 0 }], focus: new THREE.Vector3(40, 0, 30) };
}

/** everything a vehicle does but brake in an emergency (or be pulled up for the player) */
const CALM: Doing[] = ["cruise", "lane", "uturn", "junction", "handover", "weave", "bus", "stop", "after-turn"];

/**
 * What's promised of every vehicle that isn't braking in an emergency, as the most of each measure
 * over a run (the numbers in the comments: the most seen over four minutes of 90 cars).
 */
function expectCalm(log: TrafficLog, hz: number, what: string): void {
  const most = (m: Metric, ...d: Doing[]) => log.max(m, ...(d.length ? d : CALM));
  const say = (m: Metric) => `${what}: ${m} ${most(m).toFixed(2)}\n${log.report(what, 3)}`;
  // forwards: its acceleration changes at about 2 m/s³, and a stop ends without a nod
  expect(most("fwdAcc"), say("fwdAcc")).toBeLessThan(3.5); // 3.20 m/s²
  expect(most("fwdJerk"), say("fwdJerk")).toBeLessThan(3); // 2.6 m/s³
  expect(most("nod"), say("nod")).toBeLessThan(0.45); // 0.19 m/s² at 60 steps a second, 0.30 at 30
  // across its lane: no step in its sideways speed, and no slide
  expect(most("latStep"), say("latStep")).toBeLessThan(3.3 / hz); // 0.05 m/s a step at 60, 0.10 at 30
  expect(most("latSpeed"), say("latSpeed")).toBeLessThan(2.6); // 2.29 m/s
  expect(most("latAcc"), say("latAcc")).toBeLessThan(3.3); // 2.63 m/s²
  expect(most("latJerk"), say("latJerk")).toBeLessThan(35); // 24.7 m/s³ (edging across at a crawl in a jam; 10 at speed)
  // what throws a passenger across the seat, round bends and turns as well
  expect(most("sideAcc"), say("sideAcc")).toBeLessThan(4.9); // 4.76 m/s²: somebody pulling out round a queue on a bend, and putting their foot down
  expect(most("sideJerk"), say("sideJerk")).toBeLessThan(30); // 21 m/s³
  // turning: never fast, never suddenly, its nose always the way it's going, and no jump in where it is
  expect(most("yawRate"), say("yawRate")).toBeLessThan(1.3); // 0.91 rad/s
  expect(most("yawAcc"), say("yawAcc")).toBeLessThan(2); // 1.26 rad/s²; 1.82 where a bend and the end of a lane change fall together
  expect(most("slip"), say("slip")).toBeLessThan(0.04); // 0.02 rad
  expect(most("jump"), say("jump")).toBeLessThan(0.02); // 0.01 m
  expect(most("stall"), say("stall")).toBeLessThan(0.02);
  // the front wheels, where it's going at any speed: no faster than hands turn a wheel
  expect(most("steerRate", "cruise", "junction", "handover", "uturn", "after-turn"), say("steerRate")).toBeLessThan(2.5); // 1.97 rad/s
}

/** Every lane change seen: indicated first, for the whole of it and a moment after, on the side it went to; and never a quick swerve. */
function expectSignalled(log: TrafficLog, hz: number, what: string): void {
  // (most signal in good time; some late, or not at all, and never the wrong way)
  const own = log.moves.filter(m => !m.back), good = own.filter(m => m.signals === 0).length;
  if (own.length >= 25) expect(good / own.length, `${what}: share signalled in good time`).toBeGreaterThan(0.65);
  for (const m of log.moves) {
    const say = `${what}: ${JSON.stringify(m)}`;
    expect(m.wrong, say).toBe(0);
    // (coming back from one given up, the indicator's already off)
    if (m.back || m.signals !== 0) continue;
    expect(m.indBefore, say).toBeGreaterThanOrEqual(1.5 - 1e-6);
    if (!m.done || m.aborted) continue;
    expect(m.indDuring, say).toBeGreaterThan(m.t1 - m.t0 - 2.5 / hz);
    expect(m.t1 - m.t0, say).toBeGreaterThan(2.8);
    // (unless by then it's signalling for a turn or into one, or the run ended)
    if (!m.after && !m.cut) expect(m.indAfter, say).toBeGreaterThanOrEqual(0.5 - 1.5 / hz);
  }
}

beforeAll(async () => {
  await useModelCars();
}, 120_000);

describe("the curves the traffic moves along", () => {
  it("a driver's foot moves gradually: acceleration changes at a comfortable rate, at once only in an emergency, and a stop ends softly", () => {
    const dt = 1 / 60;
    // pulling away, and braking gently: no more than JERK
    let a = 0;
    for (let i = 0; i < 120; i++) { const b = easeAcc(a, 2.5, 10, dt); expect(Math.abs(b - a)).toBeLessThanOrEqual(JERK * dt + 1e-9); a = b; }
    expect(a).toBeCloseTo(2.5, 6);
    for (let i = 0; i < 200; i++) { const b = easeAcc(a, -2, 10, dt); expect(Math.abs(b - a)).toBeLessThanOrEqual(JERK * dt + 1e-9); a = b; }
    expect(a).toBeCloseTo(-2, 6);
    // firmer than ordinary: sooner; an emergency: at once
    const firm = easeAcc(0, -(FIRM + CRISIS) / 2, 15, dt), crisis = easeAcc(0, -CRISIS - 1, 15, dt);
    expect(firm).toBeLessThan(-JERK * dt * 2);
    expect(firm).toBeGreaterThan(-1);
    // (the brakes are fully on within two steps)
    expect(crisis).toBeLessThan(-6);
    expect(easeAcc(crisis, -CRISIS - 1, 15, dt)).toBe(-CRISIS - 1);
    // braking to rest from 12 m/s at 2.5 m/s²: it's all but off the brakes as it stops
    let v = 12, last = 0, jerk = 0;
    a = 0;
    for (let i = 0; i < 2000 && v > 0; i++) {
      const b = easeAcc(a, -2.5, v, dt);
      if (v > 0.3) jerk = Math.max(jerk, Math.abs(b - a) / dt);
      a = b; last = a;
      v = Math.max(0, v + a * dt);
    }
    expect(v).toBe(0);
    expect(-last).toBeLessThan(0.35);
    expect(jerk).toBeLessThan(JERK + 0.2);
  });

  it("a move across the road is an S: sideways speed and acceleration nothing at both ends, never back on itself", () => {
    const k = new Float64Array(6);
    sweep(k, 3.5, 0, 0);
    expect(sweepAt(k, 0)).toBeCloseTo(3.5, 9);
    expect(sweepAt(k, 1)).toBeCloseTo(0, 9);
    for (const u of [0, 1]) { expect(sweepSlope(k, u)).toBeCloseTo(0, 9); expect(sweepBend(k, u)).toBeCloseTo(0, 9); }
    for (let u = 0.01; u < 1; u += 0.01) expect(sweepSlope(k, u)).toBeLessThan(0);
    // taken up part-way through another (already moving across, already bending): it carries on from just that
    sweep(k, 1.2, -2, 3);
    expect(sweepAt(k, 0)).toBeCloseTo(1.2, 9);
    expect(sweepSlope(k, 0)).toBeCloseTo(-2, 9);
    expect(sweepBend(k, 0)).toBeCloseTo(3, 9);
    expect(sweepAt(k, 1)).toBeCloseTo(0, 9);
    expect(sweepSlope(k, 1)).toBeCloseTo(0, 9);
    expect(sweepBend(k, 1)).toBeCloseTo(0, 9);
  });

  it("a lane change takes three to five seconds' worth of road at speed, and never less road than a car needs to swing across", () => {
    // (three quarters of the move is over in this long: the whole of it takes about a quarter more)
    expect(laneSecs(8, 3.5)).toBeCloseTo(3, 6);
    expect(laneSecs(33, 3.5)).toBeCloseTo(4.2, 6);
    expect(laneSecs(20, 3.5)).toBeGreaterThan(3.3);
    expect(laneRun(30, 3.5)).toBeCloseTo(30 * 4.2, 6);
    // at a crawl: still 12.7 m of road for a lane's width, so the slower it goes the longer it takes; a small move, less
    expect(laneRun(0, 3.5)).toBeCloseTo(12.7, 6);
    expect(laneRun(1, 3.5)).toBeCloseTo(12.7, 6);
    expect(laneRun(1, 0.5)).toBeLessThan(7);
  });

  it("a turn's curve leaves and arrives straight (or bent just as the road it joins), is gone along evenly, and says how long and how sharp it is", () => {
    const b = new Float64Array(12);
    // a left turn at a crossroads: from heading +z to heading -x
    bendSet(b, 0, 0, 0, 1, -8, 8, -1, 0);
    bendAt(b, 0);
    expect(BX).toBeCloseTo(0, 9); expect(BZ).toBeCloseTo(0, 9);
    expect(BTX / Math.hypot(BTX, BTZ)).toBeCloseTo(0, 9);
    bendAt(b, 1);
    expect(BX).toBeCloseTo(-8, 9); expect(BZ).toBeCloseTo(8, 9);
    expect(BTZ / Math.hypot(BTX, BTZ)).toBeCloseTo(0, 9);
    expect(bendCurve(b, 0)).toBeCloseTo(0, 9);
    expect(bendCurve(b, 1)).toBeCloseTo(0, 9);
    expect(BLEN).toBeGreaterThan(Math.hypot(8, 8));
    expect(BLEN).toBeLessThan(16);
    // (sharpest in the middle, and no sharper than a car turns)
    let most = 0;
    for (let u = 0; u <= 1; u += 0.01) most = Math.max(most, Math.abs(bendCurve(b, u)));
    expect(most).toBeLessThan(BMAX * 1.05 + 1e-6);
    expect(Math.abs(bendCurve(b, 0.5))).toBeGreaterThan(most * 0.8);
    expect(1 / most).toBeGreaterThan(4.5);
    // stepping along it: the same metres each step, wherever on it
    let u = 0, px = 0, pz = 0, steps = 0;
    while (u < 1) {
      const nu = bendStep(b, u, 0.25);
      if (nu >= 1) break;
      bendAt(b, nu);
      expect(Math.hypot(BX - px, BZ - pz)).toBeGreaterThan(0.24);
      expect(Math.hypot(BX - px, BZ - pz)).toBeLessThan(0.26);
      px = BX; pz = BZ; u = nu; steps++;
    }
    expect(steps * 0.25).toBeGreaterThan(BLEN - 0.6);
    expect(steps * 0.25).toBeLessThan(BLEN + 0.3);
    // joining a road that's bending there: it arrives bent the same
    bendSet(b, 0, 0, 0, 1, 2, 30, 0.1, Math.sqrt(1 - 0.01), 0, 0.01);
    expect(bendCurve(b, 1)).toBeCloseTo(0.01, 4);
    expect(bendCurve(b, 0)).toBeCloseTo(0, 6);
  });
});

describe("the traffic drives smoothly", () => {
  it("a town at 60 steps a second: lane changes, junctions, lights, queues, bends and dead ends, all within what a calm driver does", () => {
    const w = town(), t = new Traffic(new THREE.Scene(), w.roads, { seed: 77, signals: w.signals, uturns: w.uturns, max: 90 }), log = new TrafficLog(t);
    runLogged(t, log, 150, 60, w.focus);
    expectCalm(log, 60, "town, 60");
    expectSignalled(log, 60, "town, 60");
    expect(log.moves.filter(m => m.done).length).toBeGreaterThan(15);
    const turns = log.turns.filter(q => q.what === "junction" && q.t1 > 0);
    expect(turns.length).toBeGreaterThan(20);
    // (every junction turn indicated before it and all the way round)
    for (const q of turns) { expect(q.indBefore, JSON.stringify(q)).toBeGreaterThan(1.5); expect(q.indDuring, JSON.stringify(q)).toBeGreaterThan(q.t1 - q.t0 - 0.05); }
    // emergencies are rare: about one step in fifty of a vehicle's driving (each counted till they've eased off the brakes again)
    const all = [...log.steps.values()].reduce((a, b) => a + b, 0);
    expect((log.steps.get("hard") ?? 0) / all).toBeLessThan(0.0225);
    t.dispose();
  }, 240_000);

  it("the same at 30 steps a second", () => {
    const w = town(), t = new Traffic(new THREE.Scene(), w.roads, { seed: 77, signals: w.signals, uturns: w.uturns, max: 90 }), log = new TrafficLog(t);
    runLogged(t, log, 120, 30, w.focus);
    expectCalm(log, 30, "town, 30");
    expectSignalled(log, 30, "town, 30");
    expect(log.moves.filter(m => m.done).length).toBeGreaterThan(10);
    t.dispose();
  }, 240_000);

  it("real streets (two tiles of the real map): junction turns, one piece of road into the next, turning round at dead ends", () => {
    const tiles = fixtureTiles(), t = new Traffic(new THREE.Scene(), [], { max: 90, seed: 5 });
    for (const key of ["3_2", "4_2"]) { const a = trafficRoads(tiles.get(key)!); t.addRoads(key, a.roads, a.signals); }
    const log = new TrafficLog(t);
    runLogged(t, log, 150, 60, new THREE.Vector3(3700, 0, 2500));
    expectCalm(log, 60, "real tiles");
    expectSignalled(log, 60, "real tiles");
    expect(log.steps.get("handover") ?? 0).toBeGreaterThan(10_000);
    const round = log.turns.filter(q => q.what === "uturn" && q.t1 > 0), turns = log.turns.filter(q => q.what === "junction" && q.t1 > 0);
    expect(round.length).toBeGreaterThan(40);
    expect(turns.length).toBeGreaterThan(30);
    for (const q of [...round, ...turns]) {
      const say = JSON.stringify(q);
      // indicated before and all the way round, on the side it turns to; round slowly, never swung
      expect(q.indBefore, say).toBeGreaterThan(1.5);
      expect(q.indDuring, say).toBeGreaterThan(q.t1 - q.t0 - 0.05);
      expect(q.yawMax, say).toBeLessThan(1.3);
      expect(q.vMax, say).toBeLessThan(q.what === "uturn" ? 4.5 : 7);
    }
    t.dispose();
  }, 240_000);

  it("turning back through an opening in the median: indicated from well before, eased down to, round slowly, away gently", () => {
    const openings = [-600, -450, -300, -150, 0, 150, 300, 450, 600].map(z => ({ x: 0, z }));
    // (three lanes each way: a road wide enough to turn round in)
    const t = new Traffic(new THREE.Scene(), [road([[0, -900], [0, 900]], 3, "main", 16)], { seed: 12, uturns: openings, max: 70 }), log = new TrafficLog(t);
    runLogged(t, log, 200, 60, new THREE.Vector3(0, 0, 0));
    expectCalm(log, 60, "openings");
    expectSignalled(log, 60, "openings");
    const round = log.turns.filter(q => q.what === "uturn" && q.t1 > 0);
    expect(round.length).toBeGreaterThan(4);
    for (const q of round) {
      const say = JSON.stringify(q);
      expect(q.side, say).toBe(1);
      expect(q.indBefore, say).toBeGreaterThan(4);
      expect(q.indDuring, say).toBeGreaterThan(q.t1 - q.t0 - 0.05);
      // (down to the turn's speed before it starts, not braked into it; and it's no pivot: it takes its seconds)
      expect(q.v0, say).toBeLessThan(4.3);
      expect(q.vMax, say).toBeLessThan(4.3);
      expect(q.yawMax, say).toBeLessThan(1.1);
      expect(q.t1 - q.t0, say).toBeGreaterThan(3.5);
    }
    t.dispose();
  }, 240_000);

  it("kept waiting at an opening by traffic with no gap in it, a driver gives the turn up and drives on: no queue for ever behind them", () => {
    // (a busy highway: many never get their gap)
    const t = new Traffic(new THREE.Scene(), [road([[0, -2000], [0, 2000]], 3, "highway", 17)], { seed: 9, uturns: [-1200, -600, 0, 600, 1200].map(z => ({ x: 0, z })), max: 95 });
    const focus = new THREE.Vector3(45, 0, 0), waits = new Map<number, number>();
    let longest = 0, gaveUp = 0;
    for (let i = 0; i < 240 * 30; i++) {
      t.update(1 / 30, focus);
      for (const c of innerCars(t)) {
        const u = c.u as { s: number } | null, waited = waits.get(c.uid) ?? 0;
        if (c.alive && u && c.v < 0.3 && Math.abs(u.s - c.s) < 14) { waits.set(c.uid, waited + 1 / 30); longest = Math.max(longest, waited + 1 / 30); }
        else if (waited > 0 && !u) { if (c.alive && !c.turning) gaveUp++; waits.delete(c.uid); }
      }
    }
    expect(longest).toBeGreaterThan(5);
    expect(longest).toBeLessThan(26);
    expect(gaveUp).toBeGreaterThan(0);
    t.dispose();
  }, 240_000);

  it("round something standing in a lane (a crashed car): indicator, across along the S, no second crash", async () => {
    const world = await PhysicsWorld.create();
    world.addBox({ x: 2000, y: 2, z: 2000 }, { x: 0, y: -1, z: 0 }, { friction: 0.8 });
    const t = new Traffic(new THREE.Scene(), [road([[0, -700], [0, 700]], 3, "main", 16)], { seed: 6, world, max: 60 }), log = new TrafficLog(t);
    // (a car left standing in the middle lane, that the traffic's not told of: the first to come runs into it)
    const car = new Vehicle(world, driveSpec("suv"), { x: -8.75, y: 0.3, z: 20 }, 0), focus = new THREE.Vector3(0, 0, 0);
    let crashes = 0;
    t.onCrash = () => crashes++;
    for (let i = 0; i < 90 * 60; i++) {
      car.input({ forward: 0, right: 0, brake: 1, handBrake: 1 });
      world.step(1 / 60);
      t.update(1 / 60, focus);
      log.read(1 / 60);
    }
    expect(crashes).toBeGreaterThan(0);
    expect(crashes).toBeLessThan(4);
    // (going round the wreck: `why` 1)
    expect(log.moves.filter(m => m.why === 1 && m.done).length).toBeGreaterThan(0);
    expectCalm(log, 60, "wreck");
    expectSignalled(log, 60, "wreck");
    t.dispose(); car.dispose(); world.dispose();
  }, 240_000);

  it("scooters weave and filter, and buses pull in to the kerb and out again with their indicators, as smoothly", () => {
    // (the catalog has no scooter or bus just now: some cars are made to drive as they do)
    const w = town(), t = new Traffic(new THREE.Scene(), w.roads, { seed: 31, signals: w.signals, max: 80 }), log = new TrafficLog(t), seen = new Set<number>();
    let kerbs = 0, pulledIn = 0, out = 0;
    const was = new Map<number, number>();
    runLogged(t, log, 150, 60, w.focus, () => {
      for (const c of cars(t)) {
        if (!c.alive) continue;
        if (!seen.has(c.uid)) {
          seen.add(c.uid);
          if (c.path && c.lane === c.path.lanes - 1) {
            const k = c.kind as unknown as Record<string, unknown>;
            if (c.uid % 5 === 3) {
              (c as { kind: unknown }).kind = { ...k, width: 0.75, length: 1.9, speed: 0.85 };
              c.lo = c.lat - 0.375; c.hi = c.lat + 0.375;
            } else if ((c.uid % 5 === 1 || c.uid % 5 === 4) && c.path.road.kind === "main") {
              (c as { kind: unknown }).kind = { ...k, speed: 0.7 };
              c.kerb = true; c.stopIn = 60 + (c.uid % 4) * 30; kerbs++;
            }
          }
        }
        if (!c.kerb) continue;
        const h = was.get(c.uid) ?? 0;
        // pulling in: the right indicator; stood at the kerb, right over at it; about to go and pulling out: the left one
        if (c.halt === 1 && c.v > 1) expect(c.ind, `pulling in ${c.uid}`).toBe(-1);
        if (c.halt === 2 && h === 1) { pulledIn++; expect(c.off + c.way).toBeGreaterThan(0.2); expect(c.v).toBe(0); }
        if (c.halt === 2 && c.dwell < 1.4) expect(c.ind).toBe(1);
        if (c.halt === 0 && h === 2) out++;
        if (c.halt === 0 && c.su < 1 && c.off > 0.05 && !c.turning) expect(c.ind, `pulling out ${c.uid}`).toBe(1);
        was.set(c.uid, c.halt);
      }
    });
    expect(kerbs).toBeGreaterThan(2);
    expect(pulledIn).toBeGreaterThan(0);
    expect(out).toBeGreaterThan(0);
    expect(log.steps.get("weave") ?? 0).toBeGreaterThan(5000);
    expect(log.steps.get("bus") ?? 0).toBeGreaterThan(500);
    expectCalm(log, 60, "scooters and buses");
    // (a scooter's weave: gentle)
    expect(log.max("latAcc", "weave")).toBeLessThan(1.5);
    t.dispose();
  }, 240_000);

  it("a lane change is given up, as smoothly, when the gap closes just as it starts", () => {
    const t = new Traffic(new THREE.Scene(), [road([[0, -900], [0, 900]], 3, "highway", 24)], { seed: 8, max: 70 }), focus = new THREE.Vector3(0, 0, 0);
    let mover: Inner | null = null, other: Inner | null = null, from = -1, time = 0;
    for (; time < 240 && !mover; time += 1 / 60) {
      t.update(1 / 60, focus);
      for (const c of cars(t)) {
        if (!c.alive || c.sig !== 2 || c.su > 0.12 || c.v < 8 || c.turning || !c.path || Math.abs(c.z) > 400) continue;
        // (somebody else on its road, going its way, well clear of it: put alongside it in the lane it's moving to)
        const o = cars(t).find(k => k.alive && k !== c && k.path === c.path && k.dir === c.dir && !k.turning && k.sig === 0 && k.su >= 1 && Math.abs(k.s - c.s) > 60);
        if (!o) continue;
        mover = c; other = o; from = c.sigLane;
        const mid = c.path.offset(c.dir, c.lane), h = o.kind.width / 2;
        o.s = c.s; o.lane = c.lane; o.lat = mid; o.lo = mid - h; o.hi = mid + h; o.off = 0; o.v = c.v;
        break;
      }
    }
    expect(mover, "a lane change seen starting").not.toBeNull();
    const c = mover!, log = new TrafficLog(t);
    log.skip = k => k === other;
    let back = Infinity, off = -1;
    for (let i = 0; i < 8 * 60; i++) {
      t.update(1 / 60, focus);
      log.read(1 / 60);
      if (!c.alive) break;
      if (c.lane === from && back === Infinity) back = i / 60;
      if (back < Infinity && c.ind === 0 && off < 0) off = i / 60;
      // (settled again: what it does after that is another lane change)
      if (back < Infinity && c.su === 1) break;
    }
    // back in the lane it came from within a moment of seeing it, the indicator off, and settled in its middle again
    expect(back).toBeLessThan(0.1);
    expect(off).toBeLessThan(0.2);
    expect(c.lane).toBe(from);
    expect(c.su).toBe(1);
    // (as near its middle as its driver keeps)
    expect(c.off).toBe(0);
    expect(Math.abs(c.lat - c.path!.offset(c.dir, from))).toBeLessThan((c.path!.laneW - c.kind.width) / 2);
    // and coming back was no swerve
    expect(log.max("latStep", ...CALM)).toBeLessThan(3.3 / 60);
    expect(log.max("latAcc", ...CALM)).toBeLessThan(3.3);
    expect(log.max("yawAcc", ...CALM)).toBeLessThan(1.8);
    t.dispose();
  }, 240_000);

  it("is the same traffic from the same seed, lane changes and indicators and all", () => {
    const w = town(), state = () => {
      const t = new Traffic(new THREE.Scene(), w.roads, { seed: 21, signals: w.signals, uturns: w.uturns, max: 80 });
      let moved = 0;
      for (let i = 0; i < 60 * 45; i++) { t.update(1 / 60, w.focus); for (const c of cars(t)) if (c.alive && c.sig === 2) moved++; }
      const out = cars(t).filter(c => c.alive).map(c => [c.uid, c.x, c.z, c.v, c.lat, c.ind, c.sig]);
      t.dispose();
      return { out, moved };
    };
    const a = state(), b = state();
    expect(a.out.length).toBeGreaterThan(50);
    expect(a.moved).toBeGreaterThan(200);
    expect(b).toEqual(a);
  }, 240_000);
});

describe("hooted or flashed at by the player", () => {
  /** two rectangles (centre, heading, half width, half length) overlapping? */
  function overlap(a: Inner, b: Inner): boolean {
    const dx = b.x - a.x, dz = b.z - a.z, m = 0.1;
    const ha = a.kind.length / 2 - m, wa = a.kind.width / 2 - m, hb = b.kind.length / 2 - m, wb = b.kind.width / 2 - m;
    if (dx * dx + dz * dz > (ha + hb + wa + wb) ** 2) return false;
    const axes = [[a.hx, a.hz], [a.hz, -a.hx], [b.hx, b.hz], [b.hz, -b.hx]] as const;
    for (const [x, z] of axes) {
      const ra = ha * Math.abs(a.hx * x + a.hz * z) + wa * Math.abs(a.hz * x - a.hx * z), rb = hb * Math.abs(b.hx * x + b.hz * z) + wb * Math.abs(b.hz * x - b.hx * z);
      if (Math.abs(dx * x + dz * z) > ra + rb) return false;
    }
    return true;
  }
  const behind = (c: Inner, by: number) => [c.x - c.hx * (c.kind.length / 2 + by), c.z - c.hz * (c.kind.length / 2 + by), Math.atan2(c.hx, c.hz)] as const;

  for (const how of ["heardHorn", "sawFlash"] as const) {
    it(`${how}: a dawdler with a clear road ahead indicates, moves over to the next lane out and gets going`, () => {
      const t = new Traffic(new THREE.Scene(), [road([[0, -900], [0, 900]], 2, "main", 16)], { seed: 4, max: 24 }), focus = new THREE.Vector3(0, 0, 0), log = new TrafficLog(t);
      let c: Inner | null = null;
      for (let i = 0; i < 60 * 120 && !c; i++) {
        t.update(1 / 60, focus);
        log.read(1 / 60);
        // (in the inside lane, well under the road's speed, nothing near it in either lane)
        c = cars(t).find(k => k.alive && k.lane === 0 && k.clear && k.sig === 0 && k.su >= 1 && !k.turning && k.v > 6 && k.v < 16 * 0.9 && Math.abs(k.z) < 500
          && !cars(t).some(o => o.alive && o !== k && o.path === k.path && o.dir === k.dir && Math.abs(o.s - k.s) < 90)) ?? null;
      }
      expect(c, "a dawdler").not.toBeNull();
      const d = c!, v0 = d.v;
      t[how](...behind(d, 12));
      let on = -1, started = -1, there = -1, wrong = 0, fastest = 0;
      for (let i = 0; i < 60 * 14 && d.alive; i++) {
        t.update(1 / 60, focus);
        log.read(1 / 60);
        const time = i / 60;
        if (d.ind === -1 && on < 0) on = time;
        if (d.ind === 1) wrong++;
        // (a little about in its lane it's always moving: this is off across the road)
        if (d.sig === 2 && started < 0) started = time;
        if (d.lane === 1 && d.su >= 1 && there < 0) there = time;
        fastest = Math.max(fastest, d.v);
      }
      // the right indicator at once, a second and a half of it before it moves, in the next lane out within ten seconds
      expect(on).toBeLessThan(0.05);
      expect(wrong).toBe(0);
      expect(started - on).toBeGreaterThan(1.5);
      expect(there).toBeGreaterThan(started + 2.8);
      expect(there).toBeLessThan(10);
      // and it's got going: up to the road's speed
      expect(fastest).toBeGreaterThan(Math.max(v0 + 1, 16 * 0.95));
      expectCalm(log, 60, how);
      expectSignalled(log, 60, how);
      t.dispose();
    }, 240_000);
  }

  it("on a road of one lane each way a hoot gets a dawdler going, and a flash does nothing", () => {
    // (one well under the road's speed, with nobody for 200 m in front of it)
    const pick = (t: Traffic) => cars(t).find(k => k.alive && k.clear && !k.turning && k.v > 5 && k.v < 16 * 0.9 && Math.abs(k.z) < 400
      && !cars(t).some(o => o.alive && o !== k && o.dir === k.dir && (o.s - k.s) * k.dir > 0 && (o.s - k.s) * k.dir < 200)) ?? null;
    const make = () => new Traffic(new THREE.Scene(), [road([[0, -900], [0, 900]], 1, "main", 16)], { seed: 1, max: 16 }), focus = new THREE.Vector3(0, 0, 0);
    // three of the same traffic: one hooted at, one flashed at, one left alone
    const hooted = make(), flashed = make(), alone = make(), all = [hooted, flashed, alone];
    let c: Inner | null = null;
    for (let i = 0; i < 60 * 120 && !c; i++) { for (const t of all) t.update(1 / 60, focus); c = pick(alone); }
    expect(c, "a dawdler").not.toBeNull();
    const uid = c!.uid, the = (t: Traffic) => cars(t).find(k => k.alive && k.uid === uid)!, v0 = c!.v;
    hooted.heardHorn(...behind(the(hooted), 10));
    flashed.sawFlash(...behind(the(flashed), 10));
    for (let i = 0; i < 60 * 10; i++) {
      for (const t of all) t.update(1 / 60, focus);
      // (there's no lane to move over to)
      for (const t of all) { expect(the(t).sig).toBe(0); expect(the(t).lane).toBe(0); }
    }
    // hooted at, it's got going; flashed at, it's just where it would have been anyway
    expect(the(hooted).v).toBeGreaterThan(the(alone).v + 0.5);
    expect(the(hooted).v).toBeGreaterThan(v0 + 1);
    expect((the(hooted).s - the(alone).s) * the(alone).dir).toBeGreaterThan(3);
    expect(the(flashed).hurry).toBe(0);
    expect([the(flashed).s, the(flashed).v]).toEqual([the(alone).s, the(alone).v]);
    for (const t of all) t.dispose();
  }, 240_000);

  it("nobody's hooted through a red light or out of a queue", () => {
    const roads = splitAtJunctions([road([[-300, 0], [300, 0]], 2, "main", 14), road([[0, -300], [0, 300]], 2, "main", 14)]);
    const t = new Traffic(new THREE.Scene(), roads, { seed: 4, signals: [{ x: 0, z: 0 }], max: 50 }), focus = new THREE.Vector3(0, 0, 0);
    let tried = 0;
    for (let i = 0; i < 60 * 150; i++) {
      t.update(1 / 60, focus);
      if (i < 60 * 20 || i % 30) continue;
      for (const c of cars(t)) {
        // stood at a red light, or in the queue behind one
        if (!c.alive || c.v > 0.05 || c.turning || t.signalAt(c.x, c.z, Math.atan2(c.hx, c.hz)) !== "red" || Math.hypot(c.x, c.z) > 60) continue;
        // (over the line already, held up in the junction when it changed: it has to clear it, and the red's not for it)
        if ((t as unknown as { redIn(c: Inner): number }).redIn(c) === Infinity) continue;
        const hurry = c.hurry, sig = c.sig, lane = c.sigLane;
        tried++;
        t.heardHorn(...behind(c, 8));
        t.sawFlash(...behind(c, 8));
        // (nothing about it's changed)
        expect(c.hurry, "not hurried").toBe(hurry);
        expect(c.sig).toBe(sig);
        expect(c.sigLane).toBe(lane);
      }
    }
    expect(tried).toBeGreaterThan(50);
    t.dispose();
  }, 240_000);

  it("a driver turning back just past a joint in the road has slowed for it by the joint", () => {
    // (the opening's 40 m into the second road: what's left after the joint is too short to slow down in)
    const t = new Traffic(new THREE.Scene(), [road([[0, 700], [0, 40]], 3, "highway", 17), road([[0, 40], [0, -700]], 3, "highway", 17)], { seed: 2, uturns: [{ x: 0, z: 0 }], max: 60 });
    const seen = new Set<number>(), speeds: number[] = [];
    for (let i = 0; i < 60 * 240; i++) {
      t.update(1 / 60, new THREE.Vector3(0, 0, 0));
      for (const c of cars(t)) if (c.alive && c.u && !c.turning && c.dir > 0 && !seen.has(c.uid)) { seen.add(c.uid); if (((c.u as { s: number }).s - c.s) * c.dir < 40) speeds.push(c.v); }
    }
    expect(speeds.length).toBeGreaterThan(2);
    expect(Math.max(...speeds)).toBeLessThan(8);
  });

  it("a hoot from nowhere (a place or a heading that's no number), or from a road above, does nothing", () => {
    const make = () => new Traffic(new THREE.Scene(), [road([[0, -900], [0, 900]], 2, "main", 16)], { seed: 6, max: 16 }), focus = new THREE.Vector3(0, 0, 0);
    const quiet = make(), hooted = make();
    for (let i = 0; i < 60 * 40; i++) {
      quiet.update(1 / 60, focus); hooted.update(1 / 60, focus);
      const c = cars(hooted)[i % 16]!;
      if (!c?.alive) continue;
      const [x, z, yaw] = behind(c, 8);
      hooted.heardHorn(NaN, z, yaw); hooted.sawFlash(x, NaN, yaw); hooted.heardHorn(x, z, NaN); hooted.sawFlash(x, Infinity, yaw);
      hooted.heardHorn(x, z, yaw, 8); hooted.sawFlash(x, z, yaw, -8);
    }
    const where = (t: Traffic) => cars(t).filter(c => c.alive).map(c => [c.uid, c.x, c.z, c.v, c.sig]);
    expect(where(hooted)).toEqual(where(quiet));
  });

  it("hooting at everybody all the time never puts one vehicle into another", () => {
    const t = new Traffic(new THREE.Scene(), [road([[0, -900], [0, 900]], 3, "highway", 22)], { seed: 15, max: 80 }), focus = new THREE.Vector3(0, 0, 0), log = new TrafficLog(t);
    let hoots = 0, moved = 0, touching = 0;
    for (let i = 0; i < 60 * 120; i++) {
      t.update(1 / 60, focus);
      log.read(1 / 60);
      const list = cars(t).filter(c => c.alive);
      if (i % 20 === 0) for (const c of list) { const s = c.sig; (i % 40 ? t.heardHorn : t.sawFlash).call(t, ...behind(c, 6 + (c.uid % 5) * 5)); hoots++; if (c.sig === 1 && s === 0) moved++; }
      for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) if (overlap(list[a]!, list[b]!)) touching++;
    }
    expect(hoots).toBeGreaterThan(10_000);
    expect(moved).toBeGreaterThan(20);
    expect(touching).toBe(0);
    expectCalm(log, 60, "hooted");
    expectSignalled(log, 60, "hooted");
    const all = [...log.steps.values()].reduce((a, b) => a + b, 0);
    expect((log.steps.get("hard") ?? 0) / all).toBeLessThan(0.02);
    t.dispose();
  }, 240_000);
});
