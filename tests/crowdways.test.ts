import * as THREE from "three";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Manners } from "../src/engine/animation/Manners";
import { modest, type Place as Kind } from "../src/engine/character/people/look";
import type { Character } from "../src/engine/character/Character";
import { company, staysFor, wants, whatOf, type Who } from "../src/playground/crowd/agenda";
import type { Task } from "../src/playground/crowd/CityLife";
import type { Walker } from "../src/playground/crowd/Crowd";
import { FootMap, REACH } from "../src/playground/crowd/footmap";
import { bond, greeting } from "../src/playground/crowd/social";
import { Bodies, Boxes, steer, Way, type Footing, type Goer, type Stride } from "../src/playground/crowd/steer";
import { seen, type Crossing } from "../src/playground/crowd/walks";
import { setSeason } from "../src/world/life/season";
import { declination, leadFor, PRAYERS, prayerPull, prayerTimes, STAY, stayFor } from "../src/world/life/prayer";
import type { Hangout } from "../src/world/kuwait/metro/hangouts";
import { splitAtJunctions } from "../src/world/traffic/roadnet";
import { Traffic } from "../src/world/traffic/Traffic";
import { useModelCars } from "./helpers/modelCars";
import { road, seeded, senseOf, street } from "./helpers/puppets";
import { skeleton } from "./helpers/skeleton";

// (chance the same every run)
beforeEach(() => { vi.spyOn(Math, "random").mockImplementation(seeded(77)); });
afterEach(() => { vi.restoreAllMocks(); });

const box = (x: number, z: number, w: number, d: number, yaw = 0, y0 = 0, y1 = 3) => ({ size: { x: w, y: y1 - y0, z: d }, pos: { x, y: (y0 + y1) / 2, z }, yaw });
const task = (w: Walker) => w.task as Task | undefined;
const hhmm = (h: number) => Math.floor(h) * 60 + (h % 1) * 60;

describe("which way they face, after a long walk", () => {
  const open: Footing = { gap: () => 1, road: () => false };
  it("ten times round is the same as none: straight on at their own pace, not stopped, not off to one side", () => {
    const stride = (yaw: number): Stride => {
      const way = new Way().clear(0, 0).add(0, 20), who = new Bodies(), self = who.add(0, 0, 0, 0, 0.25);
      return steer({ x: 0, z: 0, yaw, v: 1.2, pace: 1.3, r: 0.25, way, near: 0.4, self, party: 0, room: 0.1 }, open, who, null, { yaw: 0, speed: 0, there: false, blocked: false });
    };
    for (const turns of [0, 1, -1, 3, 10, -10, 40]) for (const off of [0, 0.4, -1.2]) {
      const a = stride(off), b = stride(off + turns * 2 * Math.PI);
      expect(b.blocked, `${turns} turns`).toBe(false);
      expect(b.speed, `${turns} turns`).toBeCloseTo(a.speed, 4);
      expect(b.yaw, `${turns} turns`).toBeCloseTo(a.yaw, 4);
    }
  });

  it("walking round and round, their heading's kept within one turn", () => {
    const s = street(4, {}), w = s.crowd.people[0]!, crowd = s.crowd as unknown as { turnTo(w: Walker, want: number, dt: number, rate: number): void };
    for (let i = 0; i < 2000; i++) { crowd.turnTo(w, w.heading + 0.5, 1 / 20, 4); expect(Math.abs(w.heading)).toBeLessThan(Math.PI + 1e-6); }
  });
});

describe("the prayers", () => {
  it("fall when the mosques in Kuwait call them, to a few minutes, in June and in December", () => {
    // (Kuwait City, local time: the published timetables' minutes)
    const june = prayerTimes({ lat: 29.37, tilt: declination(172), noon: 11.83 }), dec = prayerTimes({ lat: 29.37, tilt: declination(355), noon: 11.77 });
    const near = (got: number, h: number, m: number, slack = 9) => expect(Math.abs(hhmm(got) - (h * 60 + m)), `${got}`).toBeLessThan(slack);
    near(june.fajr, 3, 14); near(june.dhuhr, 11, 50); near(june.asr, 15, 24); near(june.maghrib, 18, 50); near(june.isha, 20, 21);
    near(dec.fajr, 5, 14); near(dec.dhuhr, 11, 46); near(dec.asr, 14, 38); near(dec.maghrib, 16, 55); near(dec.isha, 18, 17);
  });

  it("follow the game's own sun: Maghrib as it sets, about ten to six", () => {
    const t = prayerTimes();
    expect(t.maghrib).toBeGreaterThan(17.7);
    expect(t.maghrib).toBeLessThan(18.1);
    for (let k = 1; k < 5; k++) expect(t[PRAYERS[k]!]).toBeGreaterThan(t[PRAYERS[k - 1]!]);
  });

  it("draw people a while before each, let nobody out till it's over, and nobody in between", () => {
    const t = prayerTimes();
    for (const p of PRAYERS) {
      expect(prayerPull(t[p] - 0.1).go, p).toBeGreaterThan(0.6);
      expect(prayerPull(t[p] - 0.1).next).toBe(p);
      expect(prayerPull(t[p] + 0.15).pray, p).toBe(true);
      expect(prayerPull(t[p] + 0.15).go, p).toBe(0);
      expect(prayerPull(t[p] + STAY + 0.05).pray, p).toBe(false);
    }
    expect(prayerPull(9.5).go).toBe(0);
    // (a day of 48 minutes: an hour in two; they've a minute and a half to walk there, not forty seconds)
    expect(leadFor(120)).toBeCloseTo(0.75, 5);
    expect(leadFor(3600)).toBeCloseTo(0.35, 5);
  });
});

describe("what people go out for", () => {
  const man: Who = { kind: "stroller", woman: false, elder: false }, clerk: Who = { ...man, kind: "commuter" }, runner: Who = { ...man, kind: "jogger" };
  it("depends on the hour and who they are", () => {
    expect(wants("work", clerk, 7.5)).toBeGreaterThan(5 * wants("work", clerk, 21));
    expect(wants("work", clerk, 7.5)).toBeGreaterThan(4 * wants("work", man, 7.5));
    expect(wants("cafe", man, 22)).toBeGreaterThan(2 * wants("cafe", man, 13));
    expect(wants("mall", man, 20)).toBeGreaterThan(1);
    expect(wants("mall", man, 4)).toBe(0);
    expect(wants("shop", man, 3)).toBeLessThan(0.1);
    expect(wants("corniche", man, 20)).toBeGreaterThan(4 * wants("corniche", man, 13));
    expect(wants("corniche", runner, 6)).toBeGreaterThan(wants("mall", runner, 18));
    expect(wants("home", man, 1)).toBeGreaterThan(wants("home", man, 18));
    // the mosque: when it's time, and only then; and then before anything else
    expect(wants("mosque", man, 12, 1, 0)).toBe(0);
    for (const w of ["shop", "cafe", "mall", "home", "eat"] as const) expect(wants("mosque", man, 17.7, 1, 0.9)).toBeGreaterThan(2 * wants(w, man, 17.7, 1, 0.9));
  });
  it("is worked out from the place, where it doesn't say", () => {
    expect(whatOf({ kind: "wait" })).toBe("bus");
    expect(whatOf({ kind: "enter", what: "mosque" })).toBe("mosque");
    expect(whatOf({ kind: "sit", does: "cafe" })).toBe("cafe");
    expect(whatOf({ kind: "chat" })).toBeNull();
  });
  it("is often in company of an evening, seldom at dawn", () => {
    const rnd = seeded(3), n = (h: number) => { let k = 0; for (let i = 0; i < 600; i++) if (company(man, h, rnd) > 1) k++; return k / 600; };
    expect(n(20)).toBeGreaterThan(0.4);
    expect(n(6)).toBeLessThan(0.2);
    for (let i = 0; i < 50; i++) expect(staysFor("mall", rnd)).toBeGreaterThanOrEqual(25);
  });
});

describe("the map of what's solid", () => {
  it("knows how far everything is from a wall, a turned one too, and forgets what's taken away", () => {
    const foot = new FootMap(() => 0), wall = foot.add([box(10, 5, 8, 0.3, 0.6)]), post = foot.posts([{ x: 4, z: 4, y: 0, r: 0.1 }]);
    const rnd = seeded(5);
    for (let k = 0; k < 400; k++) {
      const x = 4 + rnd() * 12, z = rnd() * 10, dx = x - 10, dz = z - 5, c = Math.cos(0.6), s = Math.sin(0.6);
      const u = Math.max(0, Math.abs(dx * c - dz * s) - 4), v = Math.max(0, Math.abs(dx * s + dz * c) - 0.15), p = Math.max(0, Math.hypot(Math.max(0, Math.abs(x - 4) - 0.1), Math.max(0, Math.abs(z - 4) - 0.1)));
      expect(Math.abs(foot.gap(x, z) - Math.min(REACH, Math.hypot(u, v), p))).toBeLessThan(0.13);
    }
    expect(foot.way(10, 0, 10, 10)).toBe(false);
    expect(foot.way(0, 0, 0, 10)).toBe(true);
    const told: number[][] = [];
    foot.onChange = (...a) => told.push(a);
    foot.remove(wall);
    expect(told.length).toBe(1);
    expect(foot.way(10, 0, 10, 10)).toBe(true);
    expect(foot.gap(4, 4)).toBeLessThan(0.08);
    foot.remove(post);
    expect(foot.gap(4, 4)).toBe(REACH);
  });

  it("hears of what the physics is given, whichever way it's given, and of what's taken away", () => {
    const foot = new FootMap(() => 0);
    let n = 0;
    const world = foot.tap({ addHeightField: () => 0, addMesh: () => ++n, addBoxes: (_l: never) => ++n, addBox: (..._a: never[]) => ++n, remove: (_b: never) => {} });
    const car = world.addBox({ x: 1.9, y: 1.4, z: 4.8 } as never, { x: 5, y: 0.8, z: 5 } as never, { rotation: { x: 0, y: Math.sin(Math.PI / 4), z: 0, w: Math.cos(Math.PI / 4) } } as never);
    expect(foot.gap(7, 5)).toBe(0);
    expect(foot.gap(5, 6.6)).toBeGreaterThan(0.5);
    const two = world.addBoxes([box(20, 0, 1, 1)] as never);
    expect(foot.gap(20, 0)).toBe(0);
    world.remove(car as never); world.remove(two as never);
    expect(foot.gap(7, 5)).toBe(REACH);
    expect(foot.gap(20, 0)).toBe(REACH);
  });

  it("lets a kerb be stepped over and a roof be walked under, and nobody through a building", () => {
    const foot = new FootMap(() => 2);
    foot.add([box(0, 0, 4, 4, 0, 1.8, 2.3), box(20, 0, 6, 6, 0, 4.2, 4.6), box(40, 0, 4, 4, 0, 1.7, 2.9)]);
    expect(foot.gap(0, 0)).toBe(REACH);
    expect(foot.gap(20, 0)).toBe(REACH);
    expect(foot.gap(40, 0)).toBe(0);
    // (an odd-shaped building comes as triangles: its walls, and its roof over what's inside)
    const T = (...p: number[]) => p;
    foot.add([], [...T(60, 2, 0, 66, 2, 0, 66, 6, 0), ...T(60, 2, 0, 66, 6, 0, 60, 6, 0), ...T(60, 6, 0, 66, 6, 0, 60, 6, 8)]);
    expect(foot.gap(62, 2)).toBe(0);
    expect(foot.gap(62, -0.5)).toBeGreaterThan(0.3);
    expect(foot.way(62, -3, 62, 3)).toBe(false);
  });

  it("finds a way round, not through, and none out of a closed yard", () => {
    const foot = new FootMap(() => 0);
    foot.add([box(0, 0, 0.3, 12), box(3, -6, 6, 0.3)]);
    const p = foot.path(-3, 0, 3, 0)!;
    expect(p).toBeTruthy();
    let x = -3, z = 0, l = 0;
    for (const q of p) { expect(foot.way(x, z, q[0], q[1], 0.25)).toBe(true); l += Math.hypot(q[0] - x, q[1] - z); [x, z] = q; }
    expect([x, z]).toEqual([3, 0]);
    expect(l).toBeGreaterThan(12);
    expect(l).toBeLessThan(18);
    foot.add([box(20, -4, 8, 0.3), box(20, 4, 8, 0.3), box(16, 0, 0.3, 8), box(24, 0, 0.3, 8)]);
    expect(foot.path(20, 0, 30, 0)).toBeNull();
    // what it costs counts: the long way round rather than over the road
    const dear = foot.path(-3, 20, 3, 20, { cost: (px, pz) => (Math.abs(px) < 1 && pz < 26 ? Infinity : 1) })!;
    expect(Math.max(...dear.map(q => q[1]))).toBeGreaterThan(25);
  });
});

/** some people, each on their way, moved as the steering says (turning and speeding up as people do) */
function walkThem(goers: Goer[], f: Footing, cars: Boxes | null, secs: number, each: (t: number) => void): void {
  const DT = 1 / 30, who = new Bodies(), next: Stride[] = goers.map(() => ({ yaw: 0, speed: 0, there: false, blocked: false }));
  for (let k = 0; k < secs / DT; k++) {
    who.n = 0;
    for (const g of goers) g.self = who.add(g.x, g.z, Math.sin(g.yaw) * g.v, Math.cos(g.yaw) * g.v, g.r, g.party);
    if (k % 3 === 0) goers.forEach((g, i) => steer(g, f, who, cars, next[i]!));
    goers.forEach((g, i) => {
      const n = next[i]!, d = Math.atan2(Math.sin(n.yaw - g.yaw), Math.cos(n.yaw - g.yaw));
      g.yaw += Math.max(-3 * DT, Math.min(3 * DT, d));
      g.v += Math.max(-3 * DT, Math.min(2 * DT, (n.there ? 0 : n.speed) - g.v));
      g.x += Math.sin(g.yaw) * g.v * DT; g.z += Math.cos(g.yaw) * g.v * DT;
    });
    each(k * DT);
  }
}
const goer = (x: number, z: number, tx: number, tz: number, pace = 1.3): Goer => ({ x, z, yaw: Math.atan2(tx - x, tz - z), v: pace, pace, r: 0.24, way: new Way().clear(x, z).add(tx, tz), near: 0.5, self: -1, party: 0, room: 0 });
const open: Footing = { gap: () => 1, road: () => false };

describe("how people get by each other", () => {
  it("coming head on, each steps to their right in time, and neither brushes the other", () => {
    const a = goer(0, 0, 0, 24), b = goer(0, 20, 0, -4);
    let near = 9, side = 0;
    walkThem([a, b], open, null, 18, () => { const d = Math.hypot(a.x - b.x, a.z - b.z); if (d < near) { near = d; side = a.x; } });
    expect(near).toBeGreaterThan(0.5);
    expect(near).toBeLessThan(1.6);
    // (a walks towards +z: their right is −x)
    expect(side).toBeLessThan(0);
    expect(a.z).toBeGreaterThan(22);
    expect(b.z).toBeLessThan(-2);
  });

  it("overtake somebody slower, and twelve people crossing a square every way miss one another", () => {
    const slow = goer(0, 4, 0, 60, 0.8), quick = goer(0, 0, 0, 60, 1.6);
    walkThem([slow, quick], open, null, 14, () => { expect(Math.hypot(slow.x - quick.x, slow.z - quick.z)).toBeGreaterThan(0.42); });
    expect(quick.z).toBeGreaterThan(slow.z + 2);
    const all = Array.from({ length: 12 }, (_, i) => { const t = i / 12 * Math.PI * 2; return goer(Math.sin(t) * 9, Math.cos(t) * 9, -Math.sin(t) * 9, -Math.cos(t) * 9, 1 + (i % 5) * 0.13); });
    let close = 0, n = 0;
    walkThem(all, open, null, 30, () => { for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) { n++; if (Math.hypot(all[i]!.x - all[j]!.x, all[i]!.z - all[j]!.z) < 0.3) close++; } });
    expect(close / n).toBeLessThan(0.001);
    for (const g of all) expect(Math.hypot(g.x - g.way.endX, g.z - g.way.endZ)).toBeLessThan(1.2);
  });

  it("running over a crossing round people coming the other way, they keep to it: a metre and a half off it is the junction, and cars", () => {
    const carriageway: Footing = { gap: () => 1, road: (_x, z) => z > 2 && z < 14 };
    let off = 0;
    for (const spread of [-0.5, -0.2, 0.1, 0.4]) {
      const r = goer(0, 0, 0, 1.5, 3.2);
      r.way.add(0, 14.5, 1).add(0, 22);
      const others = [0, 1, 2, 3].map(k => goer(spread + 0.7 * (k - 1.5), 13 + (k % 2) * 0.6, spread, -6, 1.3));
      for (const o of others) { o.way.clear(o.x, o.z).add(o.x, 1.5, 1).add(o.x, -8); }
      walkThem([r, ...others], carriageway, null, 9, () => { if (r.z > 2 && r.z < 14) off = Math.max(off, Math.abs(r.x)); });
      expect(r.z).toBeGreaterThan(14);
    }
    expect(off).toBeLessThan(1.2);
  });

  it("keep off the walls, go round a car that's stopped across the pavement, and take a corner in a curve", () => {
    const foot = new FootMap(() => 0);
    foot.add([box(1.6, 15, 0.3, 40), box(-1.6, 15, 0.3, 30)]);
    const f: Footing = { gap: (x, z) => foot.gap(x, z), road: () => false }, cars = new Boxes();
    cars.add(0.7, 14, Math.PI / 2 + 0.2, 0.9, 0.8, 0);
    const g = goer(0, 0, 0, 34);
    let tight = 1, hit = 1;
    walkThem([g], f, cars, 34, () => { tight = Math.min(tight, foot.gap(g.x, g.z)); hit = Math.min(hit, cars.gap(g.x, g.z)); });
    expect(tight).toBeGreaterThan(0.12);
    expect(hit).toBeGreaterThan(0.08);
    expect(g.z).toBeGreaterThan(32);
    // round a right angle: never turning on the spot, the corner rounded off
    const c = goer(0, 0, 0, 12);
    c.way.add(12, 12);
    let most = 0, was = c.yaw, slow = 9;
    walkThem([c], open, null, 21, t => { most = Math.max(most, Math.abs(c.yaw - was) * 30); was = c.yaw; if (t > 1 && Math.hypot(c.x - 12, c.z - 12) > 2) slow = Math.min(slow, c.v); });
    expect(slow).toBeGreaterThan(0.6);
    expect(most).toBeLessThan(3.05);
    expect(Math.hypot(c.x - 12, c.z - 12)).toBeLessThan(1);
  });
});

describe("greeting", () => {
  const person = (z: number, yaw: number) => {
    const bones = skeleton(), root = bones.get("pelvis")!.parent!;
    root.position.set(0, 0, z); root.rotation.y = yaw; root.updateMatrixWorld(true);
    return { c: { root, body: root, scale: 1, bone: (n: string) => bones.get(n) } as unknown as Character, at: (n: string) => bones.get(n)!.getWorldPosition(new THREE.Vector3()), all: () => [...bones.values()].map(b => b.quaternion.toArray()).flat() };
  };

  it("suits who's meeting: a hand on the heart between a man and a woman, nose to nose only for close friends", () => {
    for (let k = 0; k <= 1; k += 0.05) {
      expect(greeting(true, false, k)).toBe("heart");
      expect(greeting(true, true, k)).toMatch(/cheek|heart/);
      expect(greeting(false, false, k)).toMatch(/shake|nose|cheek|heart/);
    }
    expect(greeting(false, false, 0.9)).toBe("nose");
    expect(bond(12, 99)).toBe(bond(99, 12));
  });

  it("shaking hands, both hands meet, a little above the waist, palm to palm; and the arms go back as they were", () => {
    const a = person(0, 0), b = person(0.84, Math.PI), ma = new Manners(a.c, () => 0.5), mb = new Manners(b.c, () => 0.5), before = a.all();
    ma.start("shake", 2.1, b.c); mb.start("shake", 2.1, a.c);
    for (let k = 0; k < 60; k++) { ma.undo(); mb.undo(); ma.apply(1 / 60, 0); mb.apply(1 / 60, Math.PI); }
    const ha = a.at("hand_r"), hb = b.at("hand_r");
    // (wrist to wrist about two palms' length)
    expect(ha.distanceTo(hb)).toBeGreaterThan(0.08);
    expect(ha.distanceTo(hb)).toBeLessThan(0.23);
    expect(ha.y).toBeGreaterThan(0.9);
    expect(ha.y).toBeLessThan(1.12);
    for (let k = 0; k < 90; k++) { ma.undo(); ma.apply(1 / 60, 0); }
    ma.undo();
    a.all().forEach((q, i) => expect(q).toBeCloseTo(before[i]!, 6));
    expect(ma.busy).toBe(false);
  });

  it("nose to nose, the heads come close and no closer; cheek to cheek, past each other's side", () => {
    for (const [act, gap] of [["nose", 0.67], ["cheek", 0.62]] as const) {
      const a = person(0, 0), b = person(gap, Math.PI), ma = new Manners(a.c, () => 0.5), mb = new Manners(b.c, () => 0.5);
      const apart0 = a.at("Head").distanceTo(b.at("Head"));
      ma.leanIn(act, 2.2, b.c); mb.leanIn(act, 2.2, a.c);
      let least = 9, side = 0;
      for (let k = 0; k < 130; k++) {
        ma.undo(); mb.undo(); ma.apply(1 / 60, 0); mb.apply(1 / 60, Math.PI);
        const ha = a.at("Head"), hb = b.at("Head"), d = ha.distanceTo(hb);
        if (d < least) { least = d; side = Math.abs(ha.x - hb.x); }
      }
      expect(least, act).toBeLessThan(apart0 - 0.25);
      // (from head bone to head bone: a face reaches some 14 cm ahead of its own)
      expect(least, act).toBeGreaterThan(act === "nose" ? 0.24 : 0.1);
      expect(least, act).toBeLessThan(act === "nose" ? 0.38 : 0.34);
      if (act === "cheek") expect(side).toBeGreaterThan(0.08); else expect(side).toBeLessThan(0.05);
    }
  });

  it("a hand on the heart is on the chest; pointing, the arm's out the way it points", () => {
    const a = person(0, 0), m = new Manners(a.c, () => 0.5);
    m.start("heart", 1.5);
    for (let k = 0; k < 45; k++) { m.undo(); m.apply(1 / 60, 0); }
    // (on it, not in it: the cloth's 19 to 23 cm before that bone)
    const heart = a.at("middle_01_r").sub(a.at("spine_03"));
    expect(heart.length()).toBeLessThan(0.28);
    expect(heart.z).toBeGreaterThan(0.18);
    m.reset();
    m.start("point", 2, undefined, -1.2);
    for (let k = 0; k < 60; k++) { m.undo(); m.apply(1 / 60, 0); }
    const s = a.at("upperarm_r"), h = a.at("hand_r");
    expect(Math.atan2(h.x - s.x, h.z - s.z)).toBeCloseTo(-1.2, 1);
    expect(h.distanceTo(s)).toBeGreaterThan(0.45);
  });
});

// ---- a made-up quarter: two roads crossing at lights, a shop and a mosque ------------------------------

const ROADS = [road([[-160, 0], [160, 0]], "main", 12, { lanes: 2, speed: 14, name: "Main" }), road([[0, -160], [0, 160]], "main", 12, { lanes: 2, speed: 14, name: "Cross" })];
const LIT: Crossing[] = [{ x: 12.5, z: 0, hx: 1, hz: 0, lit: true }, { x: -12.5, z: 0, hx: 1, hz: 0, lit: true }, { x: 0, z: 12.5, hx: 0, hz: 1, lit: true }, { x: 0, z: -12.5, hx: 0, hz: 1, lit: true }];
const DOORS: Hangout[] = [
  { kind: "enter", what: "shop", x: 30, y: 0, z: 12, heading: 0, r: 1, room: 9 }, { kind: "enter", what: "shop", x: -34, y: 0, z: -12, heading: Math.PI, r: 1, room: 9 },
  { kind: "enter", what: "mosque", x: -30, y: 0, z: 12, heading: 0, r: 1, room: 60 }, { kind: "enter", what: "cafe", x: 34, y: 0, z: -12, heading: Math.PI, r: 1, room: 9 },
  { kind: "enter", what: "home", x: 60, y: 0, z: 12, heading: 0, r: 1, room: 9 }, { kind: "enter", what: "home", x: -60, y: 0, z: -12, heading: Math.PI, r: 1, room: 9 },
  { kind: "chat", x: 24, y: 0, z: 10, heading: 0, r: 0.9, room: 3 }, { kind: "wait", x: -20, y: 0, z: -9.5, heading: 0, r: 1.5, room: 3, what: "bus" },
];
function quarter(people: number, seed: number, traffic: Traffic | null) {
  const foot = new FootMap(() => 0);
  for (const s of [1, -1]) for (const t of [1, -1]) foot.add([box(47 * s, 18 * t, 66, 12)]);
  const paved = (x: number, z: number) => (Math.abs(z) > 6.25 && Math.abs(z) < 9.5) || (Math.abs(x) > 6.25 && Math.abs(x) < 9.5);
  const s = street(people, { foot, traffic, paved, sense: senseOf(foot) }, seed, new THREE.Vector3(8.2, 0, 8.2), new THREE.Vector3(-3, 2.5, -4));
  s.life.add(ROADS, DOORS.map(d => ({ ...d })), LIT);
  return { ...s, foot };
}

describe("crossing the road", () => {
  beforeAll(() => useModelCars(), 60_000);

  it("they go with the lights, wait at the kerb, and nobody's run over; the cars wait for them too", () => {
    const traffic = new Traffic(new THREE.Scene(), splitAtJunctions(ROADS), { max: 46, seed: 6, signals: [{ x: 0, z: 0 }] }), q = quarter(34, 5, traffic), DT = 1 / 20, L = q.life;
    const on = new Map<Walker, boolean>(), cars = new Boxes();
    let over = 0, against = 0, waited = 0, least = 9, held = 0, passed = 0;
    for (let t = 0; t < 420; t += DT) {
      traffic.obstacles.length = 0;
      L.warn(traffic.obstacles);
      if (traffic.obstacles.length) held++;
      traffic.update(DT, q.me);
      q.step(DT, 20);
      cars.n = 0;
      for (const c of traffic.near(0, 0, 90)) { cars.add(c.x, c.z, c.yaw, c.kind.width / 2, c.kind.length / 2, 0); if (Math.abs(c.x) < 3 && Math.abs(c.z) < 3) passed++; }
      for (const w of q.crowd.people) {
        if (w.away || w.ghost) { on.set(w, false); continue; }
        const p = w.c.root.position, y = w.way, r = L.net.onRoad(p.x, p.z, -0.4), was = on.get(w) ?? false;
        if (w.hold) waited += DT;
        // stepping off the kerb onto the road their way takes them over (not the corner of the other one, round
        // somebody): with the cars on it stopped
        if (r && !was && y && y.k < y.n && y.road[y.k] && task(w)?.kind === "trip") {
          const dx = y.x[y.k]! - y.px(), dz = y.z[y.k]! - y.pz(), l = Math.hypot(dx, dz) || 1;
          if (L.net.crossing(p.x, p.z, dx / l, dz / l) && Math.max(Math.abs(p.x), Math.abs(p.z)) < 19 && t > 5) {
            over++;
            const c = LIT.filter(k => Math.abs(k.hx * dx + k.hz * dz) < 0.7 * l).reduce((a, b) => (Math.hypot(a.x - p.x, a.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z) ? a : b));
            if (traffic.signalAt(c.x, c.z, Math.atan2(c.hx, c.hz)) !== "red") against++;
          }
        }
        if (r) least = Math.min(least, cars.gap(p.x, p.z, 3));
        on.set(w, !!r);
      }
    }
    traffic.dispose();
    const what = JSON.stringify({ over, against, waited, least, held, passed, tally: L.tally });
    expect(over, what).toBeGreaterThan(15);
    // (now and then one of them is over the kerb at a corner, round somebody, as the light changes: one street in six or so)
    expect(against, what).toBeLessThanOrEqual(1);
    expect(waited, what).toBeGreaterThan(20);
    expect(least, what).toBeGreaterThan(0.15);
    // (and the traffic isn't brought to a stand for good)
    expect(passed, what).toBeGreaterThan(200);
  }, 60_000);

  it("a driver stops short of somebody crossing in front of them, and goes on when they're over", () => {
    const R = [road([[-200, 0], [200, 0]], "street", 7, { speed: 13 })], traffic = new Traffic(new THREE.Scene(), R, { max: 14, seed: 2 }), me = new THREE.Vector3(0, 0, 30);
    const s = street(1, { foot: new FootMap(() => 0), traffic: null }, 3, me, new THREE.Vector3(0, 200, 0.1)), w = s.crowd.people[0]!;
    s.life.add(R, []);
    for (let k = 0; k < 40; k++) s.step(0.05);
    for (let k = 0; k < 600; k++) traffic.update(0.05, me);
    // over and back, over and back, stepping out once the nearest car coming is 26 m off or more: a second
    // and a half or two away, for a road that takes six to cross. It's the drivers who must see to it
    let least = 9, crossed = 0, moving = 0, n = 0, slowed = 0;
    for (let k = 0; k < 6000; k++) {
      if (w.mode !== "walk" || !w.way || w.way.k >= w.way.n || Math.abs(w.c.root.position.z - w.way.endZ) < 0.8) {
        const side = w.c.root.position.z > 0 ? -1 : 1, coming = traffic.near(0, 0, 90).filter(c => c.speed > 1).map(c => -c.x * Math.sin(c.yaw)).filter(d => d > -4);
        if (coming.some(d => d < 26)) { traffic.obstacles.length = 0; traffic.update(0.05, me); continue; }
        // (nor into the side of one that's stood across their way, only now pulling off again)
        if (traffic.near(0, 0, 9).some(c => Math.abs(c.x) < c.kind.length / 2 + 0.6)) { traffic.obstacles.length = 0; traffic.update(0.05, me); continue; }
        if (coming.some(d => d < 60)) slowed++;
        s.crowd.place(w, 0, -side * 4.6, side > 0 ? 0 : Math.PI, 0);
        w.task = { kind: "trip", until: 0, over: 1, goal: { place: null, x: 0, z: side * 4.6 } } satisfies Task;
        (w.way ??= new Way()).clear(0, -side * 4.6).add(0, -side * 3.9).add(0, side * 3.9, 1).add(0, side * 5.2);
        s.crowd.walk(w, 0.3);
        crossed++;
      }
      traffic.obstacles.length = 0;
      s.life.warn(traffic.obstacles);
      traffic.update(0.05, me);
      s.crowd.avoid.copy(me); s.crowd.update(0.05, s.camera);
      const p = w.c.root.position, b = new Boxes();
      for (const c of traffic.near(0, 0, 60)) { b.add(c.x, c.z, c.yaw, c.kind.width / 2, c.kind.length / 2, 0); n++; if (c.speed > 1) moving++; }
      if (Math.abs(p.z) < 3.3) least = Math.min(least, b.gap(p.x, p.z, 4));
    }
    traffic.dispose();
    expect(crossed).toBeGreaterThan(8);
    // (with cars coming, a good many of the times)
    expect(slowed).toBeGreaterThanOrEqual(5);
    expect(least, `${crossed} crossings`).toBeGreaterThan(0.3);
    expect(moving / n).toBeGreaterThan(0.05);
  }, 60_000);
});

describe("your car", () => {
  it("coming at somebody fast, they jump out of its way; going slowly by, they don't mind it", () => {
    for (const [speed, runs] of [[17, true], [3, false]] as const) {
      const me = new THREE.Vector3(-60, 0, 0), s = street(1, { foot: new FootMap(() => 0), traffic: null }, 3, me, new THREE.Vector3(0, 200, 0.1)), w = s.crowd.people[0]!;
      s.life.add([road([[-200, 0], [200, 0]], "street", 7)], []);
      for (let k = 0; k < 20; k++) s.step(0.05);
      s.crowd.place(w, 0, 0.3, 0, 0);
      w.task = { kind: "idle", until: 1e9 } satisfies Task;
      s.crowd.stay(w, 1e9);
      let fled = false, least = 9;
      for (let k = 0; k < 200 && me.x < 20; k++) {
        me.x += speed * 0.05;
        s.crowd.avoid.copy(me);
        s.step(0.05);
        fled ||= w.fleeing;
        if (Math.abs(me.x - w.c.root.position.x) < 2.4) least = Math.min(least, Math.abs(w.c.root.position.z));
      }
      expect(fled, `${speed} m/s`).toBe(runs);
      if (runs) expect(least).toBeGreaterThan(1);
    }
  });

  it("creeping up to somebody, they step out of its way (it can't push them, and they'd hold it there)", () => {
    // (their body a quarter of a metre round: it's clear of the bumper; the room Drive.standing asks for)
    const car = { x: 0 }, me = new THREE.Vector3(0, 0, 0), s = street(1, { foot: new FootMap(() => 0), traffic: null, yours: (to: Boxes) => { to.add(car.x, 0, Math.PI / 2, 1, 2.85, 0.8); return true; } }, 3, me, new THREE.Vector3(0, 200, 0.1)), w = s.crowd.people[0]!;
    s.life.add([road([[-200, 40], [200, 40]], "street", 7)], []);
    car.x = -40;
    for (let k = 0; k < 20; k++) s.step(0.05);
    s.crowd.place(w, 0, 0.3, 0, 0);
    w.task = { kind: "idle", until: 1e9 } satisfies Task;
    s.crowd.stay(w, 1e9);
    car.x = -4;
    const real = new Boxes();
    let least = 9;
    for (let k = 0; k < 200; k++) {
      car.x += 0.8 * 0.05;
      s.step(0.05);
      real.n = 0; real.add(car.x, 0, Math.PI / 2, 1, 2.45, 0);
      least = Math.min(least, real.gap(w.c.root.position.x, w.c.root.position.z, 4));
    }
    expect(least).toBeGreaterThan(0.27);
  });

  it("stopped across a pavement is kept out of at once: nobody's ever in it (they'd shove it off its wheels)", () => {
    // (as it stood before: not seen at all)
    const past = (seen: boolean) => {
      const me = new THREE.Vector3(-14, 0, 0), s = street(1, { foot: new FootMap(() => 0), traffic: null, ...(seen ? { yours: (to: Boxes) => { to.add(0, 0, 0.23, 1.02, 2.9, 0); return false; } } : {}) }, 3, me, new THREE.Vector3(0, 200, 0.1)), w = s.crowd.people[0]!;
      s.life.add([road([[-200, 40], [200, 40]], "street", 7)], []);
      for (let k = 0; k < 20; k++) s.step(0.05);
      let least = 9;
      for (const z of [-1.5, 0, 1.6]) {
        s.crowd.place(w, -8, z, Math.PI / 2, 0);
        w.task = { kind: "trip", until: 0, over: 1, goal: { place: null, x: 8, z } } satisfies Task;
        (w.way ??= new Way()).clear(-8, z).add(8, z);
        s.crowd.walk(w, 0.3);
        const car = new Boxes();
        car.add(0, 0, 0.23, 1.02, 2.9, 0);
        for (let k = 0; k < 300 && w.c.root.position.x < 5; k++) { s.step(0.05); least = Math.min(least, car.gap(w.c.root.position.x, w.c.root.position.z, 4)); }
      }
      return least;
    };
    expect(past(false)).toBe(0);
    expect(past(true)).toBeGreaterThan(0.12);
  });
});

describe("a day in the quarter", () => {
  /** how many go in at each sort of door in `secs` from `hour`, the game's day running at its own pace */
  const goIns = (hour: number, secs: number, seed = 9) => {
    const q = quarter(40, seed, null), n: Record<string, number> = {}, was = new Map<Walker, boolean>();
    let h = hour;
    for (let t = 0; t < secs; t += 0.05) {
      h = (hour + t / 120) % 24;
      q.step(0.05, h);
      for (const w of q.crowd.people) { const k = task(w), inside = !!w.away && k?.kind === "inside"; if (inside && !was.get(w)) { const what = k.at!.what ?? "-"; n[what] = (n[what] ?? 0) + 1; } was.set(w, inside); }
    }
    return { n, h, q };
  };

  it("before a prayer the mosque fills; nobody comes out till it's over, and then they do, together", () => {
    const dhuhr = prayerTimes().dhuhr, stay = stayFor(120), { n, q } = goIns(dhuhr - 1.4, 1.4 * 120 + 20);
    const p = [...(q.life as unknown as { places: Map<number, { what: string; inside: number }[]> }).places.values()].flat().find(o => o.what === "mosque")!;
    expect(n.mosque ?? 0, JSON.stringify(n)).toBeGreaterThan(4);
    expect(p.inside).toBeGreaterThan(2);
    let full = p.inside;
    // the call and the prayer (as many real minutes as they take), and a minute after
    for (let t = 20; t < stay * 120 - 2; t += 0.05) { q.step(0.05, dhuhr + t / 120); expect(p.inside).toBeGreaterThanOrEqual(full); full = p.inside; }
    expect(full).toBeGreaterThan(6);
    // (never the whole street of them)
    expect(full).toBeLessThanOrEqual(24);
    let least = full;
    for (let t = stay * 120; t < stay * 120 + 60; t += 0.05) { q.step(0.05, dhuhr + t / 120); least = Math.min(least, p.inside); }
    expect(least).toBeLessThan(full * 0.35);
    // and in the middle of the morning hardly anyone goes
    expect(goIns(9, 150).n.mosque ?? 0).toBe(0);
  }, 60_000);

  it("fewer are out in the small hours, and at noon in summer; more of them in the evening", () => {
    const out = (h: number) => { const q = quarter(40, 3, null); let n = 0; for (let k = 0; k < 900; k++) { q.step(0.05, h); if (k > 500) n += q.life.out; } return n / 399; };
    const night = out(3.5), noon = out(13.2), evening = out(20);
    expect(evening).toBeGreaterThan(night * 1.8);
    expect(evening).toBeGreaterThan(noon * 1.5);
    expect(night).toBeGreaterThan(2);
  }, 60_000);

  it("people who know each other stop face to face at a natural distance, talk, and part; those out together keep together", () => {
    const q = quarter(40, 21, null), L = q.life, DT = 1 / 20, met = new Set<object>(), talks: { apart: number; face: number }[] = [], apartAfter: number[] = [];
    const pairs = new Map<object, { a: Walker; b: Walker; over: number }>();
    let beside = 0, withs = 0, far = 0;
    for (let t = 0; t < 500; t += DT) {
      q.step(DT, 20);
      for (const m of L.social.meets) {
        met.add(m);
        pairs.set(m, { a: m.a, b: m.b, over: t });
        if (m.phase !== "talk" || q.crowd.now - m.at < 1.5) continue;
        const a = m.a.c.root.position, b = m.b.c.root.position, yaw = Math.atan2(b.x - a.x, b.z - a.z), off = (x: number, y: number) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y)));
        talks.push({ apart: Math.hypot(a.x - b.x, a.z - b.z), face: Math.max(off(m.a.heading, yaw), off(m.b.heading, yaw + Math.PI)) });
      }
      for (const [m, p] of pairs) if (Math.abs(t - p.over - 9) < DT / 2) { apartAfter.push(Math.hypot(p.a.c.root.position.x - p.b.c.root.position.x, p.a.c.root.position.z - p.b.c.root.position.z)); pairs.delete(m); }
      for (const w of q.crowd.people) if (!w.away && task(w)?.kind === "with" && task(w)!.stage === "by") {
        const lead = q.crowd.people.find(o => o.party === w.party && task(o)?.kind !== "with");
        if (!lead || lead.away) continue;
        const d = Math.hypot(lead.c.root.position.x - w.c.root.position.x, lead.c.root.position.z - w.c.root.position.z);
        withs++; if (d < 2.2) beside++; if (d > 8) far++;
      }
    }
    const what = `${met.size} met; ${talks.length} looks at them talking; after: ${apartAfter.map(d => d.toFixed(1))}`;
    expect(met.size, what).toBeGreaterThan(3);
    expect(talks.length, what).toBeGreaterThan(200);
    talks.sort((a, b) => a.apart - b.apart);
    expect(talks[Math.floor(talks.length * 0.02)]!.apart, what).toBeGreaterThan(0.6);
    expect(talks[Math.floor(talks.length * 0.98)]!.apart, what).toBeLessThan(1.6);
    expect(talks.filter(k => k.face > 0.5).length / talks.length, what).toBeLessThan(0.02);
    // (gone their ways after)
    expect(apartAfter.filter(d => d < 3).length, what).toBeLessThanOrEqual(apartAfter.length * 0.3);
    expect(beside / withs).toBeGreaterThan(0.85);
    expect(far / withs).toBeLessThan(0.02);
  }, 60_000);

  it("costs little: under half a millisecond a frame for sixty people, and next to nothing asleep", () => {
    const q = quarter(60, 8, null);
    for (let k = 0; k < 400; k++) q.step(1 / 30, 20);
    const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
    let ms = Infinity;
    // (the best of a few goes: other things run on the machine)
    for (let go = 0; go < 4; go++) { const t = cpu(); for (let k = 0; k < 300; k++) { q.crowd.now; q.life.update(1 / 30, q.me, q.camera, 20); } ms = Math.min(ms, (cpu() - t) / 300); }
    console.info(`the director: ${ms.toFixed(3)} ms a frame, ${q.life.out} people out`);
    expect(ms).toBeLessThan(0.5);
  }, 60_000);
});

describe("who goes in, and who comes out", () => {
  /** the quarter, its people dressed for `place`, watched for `secs` from `hour`: `see` everyone a step */
  const watch = (place: Kind, hour: number, secs: number, seed: number, see: (w: Walker, k: Task | undefined, h: number) => void) => {
    const q = quarter(40, seed, null);
    q.crowd.whereAt = () => ({ place });
    for (let t = 0; t < secs; t += 0.05) {
      const h = (hour + t / 120) % 24;
      q.step(0.05, h);
      for (const w of q.crowd.people) see(w, task(w), h);
    }
    return q;
  };

  it("whoever goes in at a door comes out as themselves; only someone new gets a new face", () => {
    const went = new Map<Walker, string>();
    let same = 0;
    const others = new Set<string>();
    watch("street", 18.5, 260, 9, (w, k) => {
      const look = JSON.stringify(w.c.params.look);
      // (inside as themselves; not whoever's body is next given to somebody new who'll come out with a friend)
      if (w.away) { if ((k?.stage === "inside" || k?.kind === "inside") && k.self) { if (!went.has(w)) went.set(w, look); } else went.delete(w); return; }
      others.add(look);
      if (went.has(w)) { expect(look).toBe(went.get(w)); same++; went.delete(w); }
    });
    expect(same).toBeGreaterThan(8);
    expect(others.size).toBeGreaterThan(20);
  }, 60_000);

  it("nobody goes into the mosque, or comes out of it, in shorts, a helmet, a vest or with her hair bare", () => {
    const maghrib = prayerTimes().maghrib;
    let ins = 0, outs = 0;
    const was = new Map<Walker, string>(), bare: string[] = [];
    // (when the day's this quick they stay on for Isha, and are out after that)
    watch("street", maghrib - 1, 5 * 120, 9, (w, k) => {
      const mosque = k?.at?.what === "mosque", is = !mosque ? "" : w.away ? (k!.self ? "in" : "") : (k!.kind === "door" || k!.stage === "out") && k!.out ? "out" : "";
      if (is && is !== was.get(w)) { if (is === "in") ins++; else outs++; if (!modest(w.c.params)) bare.push(w.c.params.look.wear!.dress); }
      was.set(w, is);
    });
    expect(ins).toBeGreaterThan(4);
    expect(outs).toBeGreaterThan(4);
    expect(bare).toEqual([]);
  }, 60_000);

  it("at the works there are men at work, and very few women", () => {
    let women = 0, all = 0;
    const seen = new Set<string>();
    watch("works", 10, 120, 5, w => { if (!w.away) expect(w.persona.kind).not.toBe("jogger"); if (w.away || seen.has(JSON.stringify(w.c.params.look))) return; seen.add(JSON.stringify(w.c.params.look)); all++; if (w.c.params.sex === "female") women++; });
    expect(all).toBeGreaterThan(12);
    expect(women / all).toBeLessThan(0.12);
  }, 60_000);

  it("just arrived, they turn up once it's known what sort of place it is", () => {
    const q = quarter(40, 5, null);
    let t = 0;
    q.crowd.whereAt = () => (t < 2 ? { place: "street", unsure: true } : { place: "works" });
    const out = () => q.crowd.people.filter(w => !w.away);
    for (; t < 1.9; t += 0.05) { q.step(0.05, 10); expect(out()).toHaveLength(0); }
    for (; t < 8; t += 0.05) q.step(0.05, 10);
    expect(out().length).toBeGreaterThan(8);
    expect(out().filter(w => w.c.params.sex === "female").length).toBeLessThanOrEqual(1);
    // (but not for ever, if it's never known)
    const p = quarter(40, 5, null);
    p.crowd.whereAt = () => ({ place: "street", unsure: true });
    for (let k = 0; k < 300; k++) p.step(0.05, 10);
    expect(p.crowd.people.filter(w => !w.away).length).toBeGreaterThan(8);
  }, 60_000);

  it("somebody with a name never turns up on a runner's legs, and walks as their own years have them", () => {
    const q = quarter(40, 5, null);
    // (everywhere is the spice seller's stand: he's 58, in a dishdasha; whoever turns up there who could be him, is)
    q.crowd.whereAt = () => ({ place: "souq", cast: "spice-seller" });
    // (and every third pair of legs waiting to turn up is a runner's)
    q.crowd.people.forEach((w, i) => { if (i % 3 === 0) w.persona = { ...w.persona, kind: "jogger", elder: false, speed: 2.9 }; });
    let named = 0, joggers = 0;
    for (let t = 0; t < 90; t += 0.05) {
      q.step(0.05, 17 + t / 120);
      for (const w of q.crowd.people) {
        if (w.away) continue;
        if (w.persona.kind === "jogger") { joggers++; expect(w.c.params.look.wear?.cast).toBeUndefined(); }
        if (w.c.params.look.wear?.cast) { named++; expect(w.persona.elder).toBe(true); expect(w.persona.speed).toBeLessThanOrEqual(1.08); }
      }
    }
    expect(named).toBeGreaterThan(100);
    expect(joggers).toBeGreaterThan(100);
  }, 60_000);

  it("a driver put out of their car doesn't go for a run", () => {
    const q = quarter(4, 3, null), p = q.crowd.people[0]!;
    for (let s = 0; s < 400; s++) { q.crowd.park(p); expect(q.crowd.adopt(p.c, s * 7919 + 3).walker.persona.kind).not.toBe("jogger"); }
  });
});

describe("a friend across the street", () => {
  it("gets a hand up and a look from too far off to stop for, and gives one back; neither stops", () => {
    const q = quarter(40, 7, null), tally = q.life.tally as { hails: number };
    let seen = 0, answered = 0;
    const waving = new Map<Walker, { till: number; v: number }>();
    for (let t = 0; t < 600; t += 0.05) {
      const was = tally.hails, doing = new Map(q.crowd.people.map(w => [w, w.manners?.doing ?? null]));
      q.step(0.05, 18);
      for (const w of q.crowd.people) {
        const d = w.manners?.doing ?? null;
        if (d === doing.get(w) || (d !== "wave" && d !== "heart") || task(w)?.kind === "meet" || w.away) continue;
        if (tally.hails > was && d === "wave") {
          // whoever they've waved to is a way off: across the street, or along it
          seen++;
          expect(w.alert).toBeDefined();
          const p = w.c.root.position, far = Math.hypot(w.alert!.x - p.x, w.alert!.z - p.z);
          expect(far).toBeGreaterThan(8);
          expect(far).toBeLessThan(28);
          waving.set(w, { till: q.crowd.now + 1.5, v: w.v });
        } else if (w.alert && Math.hypot(w.alert.x - w.c.root.position.x, w.alert.z - w.c.root.position.z) > 8) answered++;
      }
      // (and they go on as they were going)
      for (const [w, o] of waving) if (q.crowd.now > o.till) { if (!w.away && !q.crowd.busy(w) && o.v > 0.6 && task(w)?.kind === "trip" && !task(w)!.thinking) expect(w.mode).toBe("walk"); waving.delete(w); }
    }
    expect(tally.hails).toBeGreaterThan(2);
    expect(tally.hails).toBeLessThan(60);
    expect(seen).toBeGreaterThan(1);
    expect(answered).toBeGreaterThan(0);
  }, 60_000);
});

describe("a shop's window", () => {
  it("is looked in at on the way in by those who like to look and have the time: stood before it, facing it, then in at the door", () => {
    const q = quarter(40, 7, null), tally = q.life.tally as { windows: number };
    const at = new Map<Walker, { place: unknown; secs: number }>();
    let wentIn = 0, stood = 0;
    for (let t = 0; t < 900; t += 0.05) {
      q.step(0.05, 18);
      for (const w of q.crowd.people) {
        const k = task(w) as (ReturnType<typeof task> & { window?: { face: number; at: boolean; door: { fx: number; fz: number; ix: number; iz: number } } }) | undefined;
        if (k?.window) {
          expect(w.persona.is.hurry).toBeLessThanOrEqual(0.55);
          expect(w.party ?? 0).toBe(0);
          if (k.window.at && w.mode === "stand" && !q.crowd.busy(w)) {
            const o = at.get(w) ?? { place: k.goal!.place, secs: 0 };
            o.secs += 0.05; at.set(w, o);
            // before the front, a few steps from the door, and (once they've turned) facing in
            const d = k.window.door, p = w.c.root.position, ox = d.ix - d.fx, oz = d.iz - d.fz, n = Math.hypot(ox, oz);
            const along = Math.abs((p.x - d.fx) * oz / n - (p.z - d.fz) * ox / n), out = -((p.x - d.fx) * ox / n + (p.z - d.fz) * oz / n);
            expect(along).toBeGreaterThan(1.1);
            expect(along).toBeLessThan(3.6);
            expect(Math.abs(out)).toBeLessThan(0.6);
            if (o.secs > 2.5) { expect(Math.sin(w.heading) * ox / n + Math.cos(w.heading) * oz / n).toBeGreaterThan(0.75); stood++; }
          }
        } else if (at.has(w)) {
          const o = at.get(w)!;
          // (then to the door and in, unless something's called them away)
          if (k?.kind === "door" && k.at === o.place) { wentIn++; expect(o.secs).toBeGreaterThan(2); expect(o.secs).toBeLessThan(20); at.delete(w); }
          else if (k?.kind !== "trip" || k.goal?.place !== o.place) at.delete(w);
        }
      }
    }
    expect(tally.windows).toBeGreaterThan(2);
    expect(stood).toBeGreaterThan(20);
    expect(wentIn).toBeGreaterThan(1);
  }, 60_000);
});

describe("when it comes on to rain", () => {
  it("those who mind it give up their stall, their stroll and their talk and make for a door; the hardy stay out", () => {
    const q = quarter(40, 7, null), life = q.life as unknown as { rain: number };
    // (somewhere to be out of doors, all along the street: stalls, places to stroll, corners to stand and talk at)
    const outdoors: Hangout[] = [];
    for (let x = -54; x <= 54; x += 12) {
      if (Math.abs(x) < 12) continue;
      outdoors.push({ kind: "browse", x, y: 0, z: 10.5, heading: 0, r: 1.2, room: 3 }, { kind: "browse", x: x + 5, y: 0, z: -10.5, heading: Math.PI, r: 1.2, room: 3 });
      outdoors.push({ kind: x % 24 ? "chat" : "stroll", what: "park", x: x - 4, y: 0, z: x % 24 ? 10.5 : 17, heading: 0, r: x % 24 ? 0.9 : 4, room: x % 24 ? 3 : 6 });
    }
    q.life.add([], outdoors);
    const minds = (w: Walker) => w.persona.is.careful > 0.55 || w.persona.is.bold < 0.4;
    const out = () => q.crowd.people.filter(w => { const k = task(w); return !w.away && !w.floored && !!k && !k.coming && ["stroll", "browse", "chat"].includes(k.kind); });
    // how long, all told, those who mind and those who don't spend out at such places, s
    const run = (secs: number) => { let m = 0, h = 0; for (let t = 0; t < secs; t += 0.05) { q.step(0.05, 20); if (Math.round(t * 20) % 20 === 0) { const o = out(), n = o.filter(minds).length; m += n; h += o.length - n; } } return { minders: m, hardy: h }; };
    const dry = run(500);
    life.rain = 1;
    // (within a few seconds whoever minds is off)
    for (let t = 0; t < 14; t += 0.05) q.step(0.05, 20);
    for (const w of out()) if (minds(w)) expect(task(w)!.until - q.crowd.now).toBeLessThan(8.5);
    const wet = run(500);
    expect(dry.minders).toBeGreaterThan(60);
    expect(wet.minders).toBeLessThan(dry.minders * 0.35);
    expect(wet.hardy).toBeGreaterThan(wet.minders * 1.5);
    expect(wet.hardy).toBeGreaterThan(dry.hardy * 0.5);
    life.rain = 0;
    const after = run(500);
    expect(after.minders).toBeGreaterThan(wet.minders * 2 + 20);
  }, 90_000);
});

describe("late for the bus", () => {
  it("somebody in a hurry runs for it, as fast as they run; the old and the easygoing walk", () => {
    const q = quarter(40, 7, null);
    // (the hurried among them a trotter, a jogger and a sprinter by turns)
    q.crowd.people.forEach((w, i) => { w.persona = { ...w.persona, elder: i % 4 === 0, is: { ...w.persona.is, hurry: i % 2 ? 0.95 : 0.2 }, gait: { ...w.persona.gait, runs: (["trot", "jog", "dash"] as const)[i % 5 % 3]!, run: [2.75, 3.3, 4.1][i % 5 % 3]! } }; });
    const ran = new Map<Walker, number>(), walked = new Map<Walker, number>(), fresh = new Set<Walker>();
    let beside = 0;
    for (let t = 0; t < 900; t += 0.05) {
      // (not while they're at Maghrib)
      q.step(0.05, 16.8);
      for (const w of q.crowd.people) {
        const k = task(w);
        if (w.away || k?.kind !== "trip" || k.thinking || w.mode !== "walk" || w.fleeing) continue;
        const to = (w.late ?? 0) > q.crowd.now ? ran : walked;
        if (to === ran) beside += w.party ? 1 : 0;
        // (just late: given two seconds to get going)
        if (to === ran && w.late! - q.crowd.now > 118) { walked.delete(w); fresh.add(w); continue; }
        if (to === walked && fresh.delete(w)) continue;
        fresh.delete(w);
        to.set(w, Math.max(to.get(w) ?? 0, w.v));
      }
    }
    expect(ran.size).toBeGreaterThan(1);
    // (nobody runs off from whoever they're with)
    expect(beside).toBe(0);
    expect(walked.size).toBeGreaterThan(8);
    // (somebody who came out of a door since is whoever they are: in some hurry, if they ran)
    for (const [w, v] of ran) { expect(w.persona.is.hurry).toBeGreaterThan(0.45); expect(w.persona.elder).toBe(false); expect(v).toBeGreaterThan(2.2); expect(v).toBeLessThan(w.persona.gait.run * 0.85 + 0.3); }
    // (each at their own run, where the pavement leaves them room: a dash isn't held to a jog's pace)
    for (const [w, v] of ran) expect(v, w.persona.gait.runs).toBeGreaterThan(Math.max(2.3, w.persona.gait.run * 0.85) * 0.88);
    const want = (w: Walker) => Math.max(2.3, w.persona.gait.run * 0.85);
    for (const [a, va] of ran) for (const [b, vb] of ran) if (want(a) > want(b) + 0.4) expect(va).toBeGreaterThan(vb + 0.2);
    expect(new Set([...ran.keys()].map(w => w.persona.gait.runs)).size).toBeGreaterThan(1);
    // (nobody else breaks into a run, unless a prayer's about to start without them)
    for (const [w, v] of walked) if (!ran.has(w)) expect(v).toBeLessThan(2.1);
    // (and once they're anywhere they stand like anybody)
    for (const w of q.crowd.people) if (task(w)?.kind !== "trip") expect(w.late).toBe(undefined);
  }, 60_000);
});

describe("a late evening in Ramadan", () => {
  it("has whoever's out about the shops and before you, not more people", () => {
    const watch = (seed: number, late: boolean) => {
      const q = quarter(40, seed, null), L = q.life as unknown as { late: number; out: number; view: { x: number; z: number; fx: number; fz: number; cos: number } };
      q.life.add([], [18, 24, 38, 46].map(x => ({ kind: "enter", what: x % 4 ? "shop" : "cafe", x, y: 0, z: 12, heading: 0, r: 1, room: 9 }) as Hangout), []);
      if (!late) Object.defineProperty(L, "late", { get: () => 0, set: () => {} });
      let n = 0, out = 0, k = 0;
      for (let t = 0; t < 150; t += 0.05) {
        q.step(0.05, 21.6);
        if (t < 60) continue;
        k++; out += L.out;
        for (const w of q.crowd.people) { const p = w.c.root.position; if (!w.away && Math.hypot(p.x - q.me.x, p.z - q.me.z) < 50 && seen(L.view as never, p.x, p.z)) n++; }
      }
      return { n: n / k, out: out / k };
    };
    setSeason("ramadan");
    try {
      let was = 0, now = 0, outWas = 0, out = 0;
      for (const seed of [3, 11, 21, 34]) { const a = watch(seed, false), b = watch(seed, true); was += a.n; outWas += a.out; now += b.n; out += b.out; }
      const what = JSON.stringify({ was, now, outWas, out });
      console.log("LATE", what);
      expect(now, what).toBeGreaterThan(was * 1.35);
      expect(out, what).toBeLessThan(outWas * 1.08);
    } finally { setSeason(null); }
  }, 60_000);
});
