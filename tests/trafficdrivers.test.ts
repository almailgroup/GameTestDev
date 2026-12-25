import { beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { Traffic, type KnownCamera, type Obstacle } from "../src/world/traffic/Traffic";
import { DRIFT_MOST, Drift, Driver, NEVER_SIGNALS, SIGNALS, drawDriver, laneLiked } from "../src/world/traffic/drivers";
import { splitAtJunctions } from "../src/world/traffic/roadnet";
import { lightAt } from "../src/world/traffic/signals";
import { useModelCars } from "./helpers/modelCars";
import type { Road } from "../src/world/traffic/roads";

/*
 * The people at the wheel (drivers.ts): what they're like, drawn from the seed; and what that does to
 * how the traffic drives (Traffic.ts): never quite the middle of the lane nor the same speed, a moment
 * late to pull away, slowing for a speed camera, put out by whoever's in the way. And two roads that
 * run together at a narrow angle, or part, without anybody going through anybody.
 */

interface Inner {
  alive: boolean; uid: number; x: number; z: number; hx: number; hz: number; v: number; acc: number; s: number; lat: number; lo: number; hi: number; dir: number; lane: number; su: number; off: number; way: number;
  sig: number; turning: boolean; halt: number; doze: number; go: number; press: number; flash: number; roll: number; dip: number; ind: number; wreck: unknown; who: Driver;
  kind: { width: number; length: number; speed: number; category: string };
  path: { cars: Inner[]; laneW: number; lanes: number; twoWay: boolean; road: Road; len: number; offset(d: number, l: number): number; stops: ({ s: number; phase: number; signal: { cycle: never } } | null)[] } | null;
}
const cars = (t: Traffic): Inner[] => (t as unknown as { cars: Inner[] }).cars;
const way = (pts: [number, number][], lanes: number, kind: Road["kind"], speed: number, more: Partial<Road> = {}): Road => ({ pts, width: (more.oneWay ? 1 : 2) * lanes * 3.5, lanes, kind, speed, ...more, oneWay: more.oneWay ?? false });
const sd = (a: number[]): number => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
const mid = (a: number[], p = 0.5): number => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)]!;

/** how far two vehicles are into each other, m (0: not touching) */
function into(a: Inner, b: Inner): number {
  const rx = b.x - a.x, rz = b.z - a.z, la = a.kind.length / 2 - 0.05, wa = a.kind.width / 2 - 0.05, lb = b.kind.length / 2 - 0.05, wb = b.kind.width / 2 - 0.05;
  let least = Infinity;
  for (const [ux, uz] of [[a.hx, a.hz], [a.hz, -a.hx], [b.hx, b.hz], [b.hz, -b.hx]] as const) {
    const ra = la * Math.abs(a.hx * ux + a.hz * uz) + wa * Math.abs(a.hz * ux - a.hx * uz), rb = lb * Math.abs(b.hx * ux + b.hz * uz) + wb * Math.abs(b.hz * ux - b.hx * uz);
    least = Math.min(least, ra + rb - Math.abs(rx * ux + rz * uz));
  }
  return Math.max(0, least);
}
function deepest(t: Traffic): number {
  const c = cars(t).filter(k => k.alive);
  let most = 0;
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) if ((c[i]!.x - c[j]!.x) ** 2 + (c[i]!.z - c[j]!.z) ** 2 < 60) most = Math.max(most, into(c[i]!, c[j]!));
  return most;
}

describe("who's driving", () => {
  const many = Array.from({ length: 4000 }, (_, i) => drawDriver(new Driver(), 965, i + 1, i % 5 === 0 ? "luxury_suv" : i % 5 === 1 ? "hatchback" : i % 5 === 2 ? "suv" : i % 5 === 3 ? "sedan" : "pickup"));

  it("the same seed and number is the same driver; another seed another", () => {
    expect(drawDriver(new Driver(), 7, 12, "suv")).toEqual(drawDriver(new Driver(), 7, 12, "suv"));
    expect(drawDriver(new Driver(), 8, 12, "suv")).not.toEqual(drawDriver(new Driver(), 7, 12, "suv"));
  });

  it("reaction times are people's: half within about 0.9 s, a quarter over 1.2, none under 0.6 or over 1.8", () => {
    const r = many.map(d => d.react);
    expect(mid(r)).toBeGreaterThan(0.8); expect(mid(r)).toBeLessThan(1);
    expect(mid(r, 0.75)).toBeGreaterThan(1.05); expect(mid(r, 0.75)).toBeLessThan(1.35);
    expect(Math.min(...r)).toBeGreaterThanOrEqual(0.6); expect(Math.max(...r)).toBeLessThanOrEqual(1.8);
  });

  it("about a third would go over the limit, some well over, and some well under it", () => {
    const over = many.filter(d => d.keen > 1).length / many.length;
    expect(over).toBeGreaterThan(0.25); expect(over).toBeLessThan(0.45);
    expect(many.some(d => d.keen > 1.15)).toBe(true);
    expect(many.some(d => d.keen < 0.8)).toBe(true);
  });

  it("the bold follow closer, brake later, take smaller gaps and lose patience sooner; most of everybody signals in good time", () => {
    const bold = many.filter(d => d.bold > 0.7), calm = many.filter(d => d.bold < 0.3), mean = (l: Driver[], f: (d: Driver) => number) => l.reduce((a, d) => a + f(d), 0) / l.length;
    expect(mean(bold, d => d.headway)).toBeLessThan(mean(calm, d => d.headway) - 0.3);
    expect(mean(bold, d => d.brake)).toBeGreaterThan(mean(calm, d => d.brake) + 0.6);
    expect(mean(bold, d => d.nerve)).toBeLessThan(mean(calm, d => d.nerve) - 0.2);
    expect(mean(bold, d => d.patience)).toBeLessThan(mean(calm, d => d.patience) - 1);
    expect(many.filter(d => d.signals === SIGNALS).length / many.length).toBeGreaterThan(0.75);
    expect(many.filter(d => d.signals === NEVER_SIGNALS).length / many.length).toBeLessThan(0.1);
    // (and each vehicle to its own kind: fast ones out in the fast lane, lorries at the kerb)
    const lane = (k: "coupe" | "truck") => Array.from({ length: 300 }, (_, i) => laneLiked(drawDriver(new Driver(), 3, i, k), 4, (i * 0.37) % 1)).reduce((a, b) => a + b, 0) / 300;
    expect(lane("coupe")).toBeLessThan(1.2);
    expect(lane("truck")).toBeGreaterThan(2.4);
  });

  it("what wanders does it smoothly: about 1 either side of 0, never past its limit, its slope never jumping", () => {
    const w = drawDriver(new Driver(), 1, 1, "suv"), d = new Drift(), v: number[] = [];
    d.start(w);
    for (let i = 0; i < 60000; i++) v.push(d.on(0.01, w));
    expect(sd(v)).toBeGreaterThan(0.8); expect(sd(v)).toBeLessThan(1.2);
    expect(Math.max(...v.map(Math.abs))).toBeLessThanOrEqual(DRIFT_MOST);
    let bend = 0;
    for (let i = 2; i < v.length; i++) bend = Math.max(bend, Math.abs(v[i]! - 2 * v[i - 1]! + v[i - 2]!) / 1e-4);
    expect(bend).toBeLessThan(4 * DRIFT_MOST + 1);
  });
});

describe("how they drive", () => {
  beforeAll(() => useModelCars(), 120_000);

  it("on a motorway: each about its own place in the lane and its own speed, wandering a little, never over a line it isn't crossing, and nobody touching", () => {
    const t = new Traffic(new THREE.Scene(), [way([[0, -900], [0, 900]], 4, "highway", 30, { oneWay: true })], { seed: 21, max: 60 }), me = new THREE.Vector3(60, 0, 0);
    const offs = new Map<number, number[]>(), speeds: number[] = [];
    let worst = 0, lean = 0, moved = 0;
    for (let i = 0; i < 30 * 150; i++) {
      t.update(1 / 30, me);
      if (i % 5) continue;
      worst = Math.max(worst, deepest(t));
      for (const c of cars(t)) {
        if (!c.alive || c.kind.width < 1) continue;
        lean = Math.max(lean, Math.abs(c.roll), Math.abs(c.dip));
        if (c.sig === 2) moved++;
        if (c.su < 1 || c.halt) continue;
        const r = c.lat - c.path!.offset(c.dir, c.lane);
        expect(Math.abs(r) + c.kind.width / 2, `#${c.uid}`).toBeLessThan(c.path!.laneW / 2 - 0.1);
        (offs.get(c.uid) ?? offs.set(c.uid, []).get(c.uid)!).push(r);
        if (i % 60 === 0) speeds.push(c.v / 30);
      }
    }
    expect(worst).toBe(0);
    expect(moved).toBeGreaterThan(0);
    const long = [...offs.values()].filter(a => a.length > 150);
    expect(long.length).toBeGreaterThan(8);
    // (on-road tests: 0.18 … 0.21 m; a wide car hasn't the room for it)
    expect(mid(long.map(sd))).toBeGreaterThan(0.1); expect(mid(long.map(sd))).toBeLessThan(0.28);
    // (and not all in the same place)
    expect(sd(long.map(a => a.reduce((x, y) => x + y, 0) / a.length))).toBeGreaterThan(0.06);
    expect(speeds.filter(v => v > 1.02).length).toBeGreaterThan(5);
    expect(mid(speeds, 0.95) - mid(speeds, 0.05)).toBeGreaterThan(0.15);
    expect(lean).toBeGreaterThan(0.001); expect(lean).toBeLessThan(0.07);
    t.dispose();
  }, 240_000);

  it("a queue at a green light pulls away one by one, each a moment after they could; one looking at their phone goes when the one behind hoots", () => {
    const t = new Traffic(new THREE.Scene(), splitAtJunctions([way([[-500, 0], [500, 0]], 2, "main", 16), way([[0, -500], [0, 500]], 2, "main", 16)]), { seed: 4, max: 60, signals: [{ x: 0, z: 0 }] });
    const me = new THREE.Vector3(30, 0, 30), late: number[] = [], since = new Map<number, number>();
    let hoots = 0, dozed: Inner | null = null, dozeAt = 0, woke = -1, time = 0;
    t.onHorn = () => { hoots++; };
    for (let i = 0; i < 30 * 260; i++) {
      t.update(1 / 30, me); time += 1 / 30;
      for (const c of cars(t)) {
        if (!c.alive || c.turning) continue;
        const st = c.path!.stops[c.dir > 0 ? 1 : 0];
        const q = st ? (st.s - c.s) * c.dir - c.kind.length / 2 : -1;
        if (!st || q < 0 || q > 3) { since.delete(c.uid); continue; }
        const green = lightAt(st.signal.cycle, st.phase, (t as unknown as { clock: number }).clock) === "green", was = since.get(c.uid);
        if (!green && c.v < 0.01) since.set(c.uid, -1);
        else if (green && was === -1) {
          since.set(c.uid, time);
          // (one of them made to be on the phone, with somebody close behind)
          if (!dozed && c.go > 0 && c.path!.cars.some(o => o !== c && o.dir === c.dir && o.lane === c.lane && o.v < 0.01 && (c.s - o.s) * c.dir > 0 && (c.s - o.s) * c.dir < 11)) { dozed = c; dozeAt = time; c.go = c.doze = 30; hoots = 0; }
        } else if (was !== undefined && was > 0 && c.v > 0.1) { if (c !== dozed) late.push(time - was); else if (woke < 0) woke = time - dozeAt; since.delete(c.uid); }
      }
    }
    expect(late.length).toBeGreaterThan(8);
    // (one creeping up to the line just as it changes is rolling already)
    expect(late.filter(x => x < 0.29).length).toBeLessThan(late.length * 0.15);
    expect(mid(late)).toBeGreaterThan(0.6); expect(mid(late)).toBeLessThan(2.2);
    expect(dozed, "one with somebody close behind them").not.toBeNull();
    expect(hoots).toBeGreaterThan(0);
    expect(woke).toBeGreaterThan(1); expect(woke).toBeLessThan(9);
    t.dispose();
  }, 240_000);

  it("some of those first at a red light creep up to the line while they wait, none over it by more than a nose, as gently as anything else they do", () => {
    const t = new Traffic(new THREE.Scene(), splitAtJunctions([way([[-500, 0], [500, 0]], 2, "main", 16), way([[0, -500], [0, 500]], 2, "main", 16)]), { seed: 4, max: 60, signals: [{ x: 0, z: 0 }] });
    const me = new THREE.Vector3(30, 0, 30), stood = new Map<number, number>();
    let crept = 0, kept = 0;
    for (let i = 0; i < 30 * 240; i++) {
      t.update(1 / 30, me);
      for (const c of cars(t)) {
        const st = c.alive && !c.turning ? c.path!.stops[c.dir > 0 ? 1 : 0] : null, q = st ? (st.s - c.s) * c.dir - c.kind.length / 2 : -1;
        if (!st || q > 4 || q < -1 || lightAt(st.signal.cycle, st.phase, (t as unknown as { clock: number }).clock) !== "red") { stood.delete(c.uid); continue; }
        const was = stood.get(c.uid);
        if (was === undefined) { if (c.v < 0.01 && q > 0) stood.set(c.uid, q); continue; }
        // (never over it by more than their nose: the few who stop so, drivers.ts `line`)
        expect(q).toBeGreaterThan(-0.05 + Math.min(0, c.who.line)); expect(c.v).toBeLessThan(1.5);
        if (c.v < 0.01 && was - q > 0.8) { crept++; stood.set(c.uid, q); } else if (c.v < 0.01) kept++;
      }
    }
    expect(crept).toBeGreaterThan(2); expect(kept).toBeGreaterThan(crept);
    t.dispose();
  }, 240_000);

  it("those who know a speed camera's there slow for it, and speed up again past it", () => {
    const camera: KnownCamera = { x: 9, z: 0, dirX: 0, dirZ: 1, limit: 90 };
    const run = (on: boolean) => {
      const t = new Traffic(new THREE.Scene(), [way([[0, -900], [0, 900]], 3, "highway", 30, { oneWay: true })], { seed: 5, max: 40 }), me = new THREE.Vector3(60, 0, 0);
      if (on) t.speedCameras = { near: (_x, _z, _r, out) => { out.length = 0; out.push(camera); return out; } };
      const at: number[] = [], past: number[] = [];
      for (let i = 0; i < 30 * 150; i++) {
        t.update(1 / 30, me);
        for (const c of cars(t)) if (c.alive && c.who.keen * c.kind.speed > 0.95 && c.who.cameras) { if (Math.abs(c.z + 10) < 6) at.push(c.v); else if (c.z > 160 && c.z < 220) past.push(c.v); }
      }
      t.dispose();
      expect(at.length).toBeGreaterThan(20);
      return { at: mid(at, 0.9), past: mid(past) };
    };
    const off = run(false), on = run(true);
    expect(off.at).toBeGreaterThan(27);
    expect(on.at).toBeLessThan(90 / 3.6 + 1);
    expect(on.past).toBeGreaterThan(on.at + 1);
  }, 240_000);

  it("held up by the player dawdling in the fast lane they flash, hoot and go round, and never run into them", () => {
    const t = new Traffic(new THREE.Scene(), [way([[0, -900], [0, 900]], 3, "highway", 30, { oneWay: true })], { seed: 8, max: 50 }), me = new THREE.Vector3(-3.5, 0, -300);
    // (one-way, lanes 3.5 m wide about the middle: the inside one, the driver's left, is at +x going +z)
    me.x = 3.5;
    let hoots = 0, flashed = 0, passed = 0, near = 9;
    t.onHorn = () => { hoots++; };
    const v = 11, behind = new Set<number>();
    const nose: Obstacle = { x: 0, y: 0, z: 0, r: 1.25, vx: 0, vz: v }, tail: Obstacle = { ...nose };
    for (let i = 0; i < 60 * 70; i++) {
      me.z += v / 60; if (me.z > 420) me.z = -420, behind.clear();
      t.obstacles.length = 0;
      nose.x = tail.x = me.x; nose.z = me.z + 1.4; tail.z = me.z - 1.4;
      t.obstacles.push(nose, tail);
      t.update(1 / 60, me);
      for (const c of cars(t)) {
        if (!c.alive) continue;
        const dz = c.z - me.z;
        if (c.flash > 0 && dz < 0 && dz > -40) flashed++;
        if (dz < -6 && dz > -60) behind.add(c.uid); else if (dz > 8 && dz < 60 && behind.delete(c.uid)) passed++;
        if (Math.abs(dz) < 12 && me.z > -400) near = Math.min(near, Math.hypot(Math.max(0, Math.abs(c.x - me.x) - 1 - c.kind.width / 2), Math.max(0, Math.abs(dz) - 2.4 - c.kind.length / 2)));
      }
    }
    expect(passed).toBeGreaterThan(5);
    expect(hoots + flashed).toBeGreaterThan(0);
    expect(near).toBeGreaterThan(0.2);
    t.dispose();
  }, 240_000);

  it("two roads running together at a narrow angle, and one parting into two: nobody goes through anybody, and nobody waits in the other road's way", () => {
    // (as the real map has them: a graph, its roads joined only at their nodes)
    const roads: Road[] = [
      way([[-400, 0], [0, 0]], 2, "main", 14, { oneWay: true, a: 1, b: 2 }), way([[-380, 120], [-60, 14], [0, 0]], 1, "main", 11, { oneWay: true, a: 3, b: 2 }),
      way([[0, 0], [160, 0]], 2, "main", 14, { oneWay: true, a: 2, b: 4 }),
      way([[160, 0], [560, 0]], 2, "main", 14, { oneWay: true, a: 4, b: 5 }), way([[160, 0], [240, 26], [540, 150]], 2, "main", 14, { oneWay: true, a: 4, b: 6 }),
    ];
    for (const seed of [1, 2]) {
      const t = new Traffic(new THREE.Scene(), [], { seed, max: 60 }), me = new THREE.Vector3(60, 0, -20);
      t.addRoads("a", roads);
      let touching = 0, through = 0, stood = 0;
      const seen = new Set<number>(), still = new Map<number, number>();
      for (let i = 0; i < 30 * 180; i++) {
        t.update(1 / 30, me);
        // (a mirror's width of bodywork is a brush the crash code parts: through each other's more than that)
        if (i % 3 === 0 && deepest(t) > 0.15) touching++;
        for (const c of cars(t)) {
          if (!c.alive) continue;
          if (c.x > 200 && !seen.has(c.uid)) { seen.add(c.uid); through++; }
          const s = c.v < 0.05 ? (still.get(c.uid) ?? 0) + 1 / 30 : 0;
          still.set(c.uid, s); stood = Math.max(stood, s);
        }
      }
      expect(touching, `seed ${seed}`).toBe(0);
      expect(through).toBeGreaterThan(15);
      expect(stood).toBeLessThan(45);
      t.dispose();
    }
  }, 240_000);

  it("a roundabout: whoever's on it goes first, those coming onto it find a gap, and it never locks up", () => {
    const R = 24, at = (a: number): [number, number] => [-R * Math.sin(a), -R * Math.cos(a)], roads: Road[] = [];
    // (round it the way traffic that keeps to the right goes; an arm out from each quarter)
    for (let q = 0; q < 4; q++) {
      const a = q * Math.PI / 2, arc = Array.from({ length: 7 }, (_, k) => at(a + k * Math.PI / 12)), [x, z] = at(a);
      roads.push(way(arc, 1, "main", 9, { oneWay: true, a: 10 + q, b: 10 + (q + 1) % 4, ring: true, width: 6 }), way([[x * 14, z * 14], [x, z]], 1, "main", 13, { a: 20 + q, b: 10 + q }));
    }
    const t = new Traffic(new THREE.Scene(), [], { seed: 5, max: 24 }), me = new THREE.Vector3(0, 40, 0);
    t.addRoads("a", roads);
    let on = 0, onStood = 0, off = 0, offStood = 0, most = 0, deep = 0;
    let came = 0;
    const still = new Map<number, number>(), was = new Map<number, boolean>();
    for (let i = 0; i < 30 * 240; i++) {
      t.update(1 / 30, me);
      if (i % 3 === 0) deep = Math.max(deep, deepest(t));
      for (const c of cars(t)) {
        if (!c.alive || !c.path || Math.hypot(c.x, c.z) > 60) continue;
        const stood = c.v < 0.3;
        if (c.path.road.ring && !c.turning) { on++; if (stood) onStood++; } else if (!c.turning) { off++; if (stood) offStood++; }
        if (c.path.road.ring && was.get(c.uid) === false) came++;
        was.set(c.uid, !!c.path.road.ring);
        const s = stood ? (still.get(c.uid) ?? 0) + 1 / 30 : 0;
        still.set(c.uid, s); most = Math.max(most, s);
      }
    }
    expect(came).toBeGreaterThan(20);
    expect(onStood / on).toBeLessThan(offStood / off);
    expect(onStood / on).toBeLessThan(0.15);
    expect(most).toBeLessThan(45);
    expect(deep).toBeLessThan(0.5);
    t.dispose();
  }, 240_000);

  it("somebody stood on the line in the middle of the road is gone round, both ways, not waited for", () => {
    const t = new Traffic(new THREE.Scene(), [way([[0, -600], [0, 600]], 2, "main", 15)], { seed: 9, max: 40 }), me = new THREE.Vector3(0, 0, 0);
    let past = [0, 0], near = 9;
    const was = new Map<number, number>();
    for (let i = 0; i < 60 * 90; i++) {
      t.update(1 / 60, me);
      for (const c of cars(t)) {
        if (!c.alive) continue;
        const z = was.get(c.uid);
        if (z !== undefined && z * c.z < 0) past[c.dir > 0 ? 0 : 1]!++;
        was.set(c.uid, c.z);
        if (Math.abs(c.z) < c.kind.length / 2) near = Math.min(near, Math.abs(c.x) - c.kind.width / 2);
      }
    }
    expect(Math.min(...past)).toBeGreaterThan(8);
    expect(near).toBeGreaterThan(0.45);
    t.dispose();
  }, 240_000);

  it("one that has to come over from behind something standing is let in", () => {
    const t = new Traffic(new THREE.Scene(), [way([[0, -700], [0, 700]], 2, "main", 14, { oneWay: true })], { seed: 3, max: 60 }), me = new THREE.Vector3(40, 0, 0);
    let stopped: Inner | null = null, let_in = 0, round = 0;
    const saw = new Set<number>();
    for (let i = 0; i < 60 * 120; i++) {
      t.update(1 / 60, me);
      // (somebody stops at the kerb for good)
      if (!stopped && i > 600) stopped = cars(t).find(c => c.alive && c.lane === 1 && c.su >= 1 && c.sig === 0 && Math.abs(c.z) < 60) ?? null;
      if (stopped) { stopped.halt = stopped.v < 0.01 ? 2 : 1; (stopped as unknown as { dwell: number }).dwell = 99; }
      for (const c of cars(t)) {
        const k = c as unknown as { lets: Inner | null; sigWhy: number };
        if (!c.alive) continue;
        if (k.lets && !saw.has(c.uid)) { saw.add(c.uid); let_in++; }
        if (c.sig === 2 && k.sigWhy === 1 && !saw.has(-c.uid)) { saw.add(-c.uid); round++; }
      }
      if (i % 6 === 0) expect(deepest(t)).toBeLessThan(0.05);
    }
    expect(round).toBeGreaterThan(1);
    expect(let_in).toBeGreaterThan(1);
    t.dispose();
  }, 240_000);
});
