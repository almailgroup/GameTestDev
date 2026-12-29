import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Crane } from "../src/game/services/live/crane";
import { HiredCars } from "../src/game/services/live/HiredCars";
import { HandOver } from "../src/game/services/live/handOver";
import { setOut } from "../src/game/services/live/gather";
import { lookFor } from "../src/game/services/live/look";
import { backSeat } from "../src/game/services/live/ride";
import { streetNear, type StreetPiece } from "../src/game/services/live/street";
import { Things, THINGS } from "../src/game/services/live/things";
import type { ServiceCar } from "../src/playground/drive/Drive";
import type { Extras } from "../src/game/services/live/extras";
import type { You } from "../src/game/services/world";
import { CAR_SPOTS } from "../src/world/env/carSpots";
import { PROP_SPOTS } from "../src/world/env/propSpots";
import { SOUND_SPOTS } from "../src/world/env/soundSpots";
import { MODELS } from "../src/world/traffic/catalog";

const road = (pts: [number, number][], o: Partial<StreetPiece> = {}): StreetPiece => ({ pts, ys: pts.map(() => 0), width: 10, cls: "tertiary", oneWay: false, bridge: false, tunnel: false, ...o }) as StreetPiece;

describe("the services' side of the world", () => {
  it("a car's stood at the kerb on your side of the street, facing the way that side runs", () => {
    const ns = road([[0, -100], [0, 100]]);
    // (west of a street that runs south to north: −x; right-hand traffic there heads +z)
    const w = streetNear([ns], -20, 10, 60)!, e = streetNear([ns], 20, 10, 60)!;
    expect(w.x).toBeCloseTo(-3.5); expect(w.z).toBeCloseTo(10); expect(Math.cos(w.yaw)).toBeCloseTo(1);
    expect(e.x).toBeCloseTo(3.5); expect(e.z).toBeCloseTo(10); expect(Math.cos(e.yaw)).toBeCloseTo(-1);
    expect(w.off).toBeCloseTo(16.5);
    // (one way: always on its right; no motorway, no bridge; nothing within reach: none)
    expect(streetNear([road([[0, -100], [0, 100]], { oneWay: true })], 20, 10, 60)!.x).toBeCloseTo(-3.5);
    expect(streetNear([road([[0, -100], [0, 100]], { cls: "motorway" }), road([[0, -100], [0, 100]], { bridge: true } as Partial<StreetPiece>)], 5, 0, 60)).toBeNull();
    expect(streetNear([ns], 200, 0, 60)).toBeNull();
  });

  it("what comes suits its errand, is one whose shape's in, and what'd suit better is asked for", () => {
    const asked: string[] = [], all = { ready: () => true, ask: (id: string) => void asked.push(id) }, cat = (id: string) => MODELS.find(m => m.id === id)!;
    for (let r = 0.03; r < 1; r += 0.09) {
      expect(["sedan", "taxi"]).toContain(cat(lookFor("taxi", { model: "", variant: 0 }, r, all)!.model).category);
      expect(cat(lookFor("taxi", { model: "limo", variant: 0 }, r, all)!.model).label).toMatch(/luxury|executive/);
      expect(["pickup", "truck"]).toContain(cat(lookFor("winch", { model: "", variant: 0 }, r, all)!.model).category);
    }
    expect(asked).toEqual([]);
    const only = { ready: (id: string) => id === "rav4", ask: (id: string) => void asked.push(id) };
    expect(lookFor("winch", { model: "", variant: 0 }, 0.4, only)!.model).toBe("rav4");
    expect(asked.length).toBe(1);
    // (a certain car, asked for by its name: that or none)
    expect(lookFor("valet", { model: "camry", variant: 3 }, 0.4, only)).toBeNull();
    expect(lookFor("valet", { model: "camry", variant: 3 }, 0.4, all)).toEqual({ model: "camry", variant: 3 });
  });

  it("the back seat's behind the other front one, its feet on the same floor", () => {
    const { cabin } = backSeat({ cabin: { style: "door", side: 0.9, hip: [0.37, 0.6, 0.1], feet: [0.37, 0.25, 0.9], sill: 0.4, top: 1.3, roof: 1.45 } as never, handleOut: null, gripIn: null });
    expect(cabin.hip[0]).toBeLessThan(-0.29); expect(cabin.hip[2]).toBeLessThan(-0.6); expect(cabin.feet[1]).toBe(0.25);
    expect(cabin.feet[2]).toBeGreaterThan(cabin.hip[2]);
  });

  /** two vehicles by themselves, on ground that slopes a little */
  function yard(car: Partial<ServiceCar>, truck: Partial<ServiceCar>) {
    const ground = (x: number, z: number) => 0.02 * x + 0.1 * Math.sin(z * 0.15);
    const make = (id: number, o: Partial<ServiceCar>): ServiceCar => ({ id, x: 0, y: 0, z: 0, yaw: 0, speed: 0, up: 1, deep: 0, bogged: false, sunk: 0, driven: false, length: 4.8, width: 1.9, height: 1.7, ...o });
    const all = new Map([[1, make(1, truck)], [2, make(2, car)]]), held = new Set<number>(), turns = new Map<number, THREE.Quaternion>();
    return { all, held, turns, ground, get: (id: number) => all.get(id) ?? null, hold: (id: number, on: boolean) => { if (on) held.add(id); else held.delete(id); return true; }, carry: (id: number, at: { x: number; y: number; z: number }, q: THREE.Quaternion) => { const c = all.get(id)!; c.x = at.x; c.y = at.y; c.z = at.z; turns.set(id, q.clone()); } };
  }

  it("a recovery truck comes round, rights a car on its roof and draws it out to the street, all in one piece", () => {
    for (const fps of [30, 144]) for (const start of [{ x: 40, z: 25, yaw: 2 }, { x: -30, z: -8, yaw: 0 }]) {
      const over = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI * 0.95), y = yard({ y: 1.5 }, start), scene = new THREE.Scene(), to = { x: 30, z: 10, yaw: 0.4 };
      let done = 0, most = 0, t = 0;
      const c = new Crane(y, scene, 1, 2, to, { car: over }, () => false, () => { done++; });
      expect(scene.children.length).toBe(2);
      const was = [1, 2].map(id => ({ ...y.all.get(id)! }));
      while (!c.over && t < 90) {
        c.update(1 / fps); t += 1 / fps;
        [1, 2].forEach((id, i) => { const p = y.all.get(id)!, q = was[i]!; most = Math.max(most, Math.hypot(p.x - q.x, p.z - q.z) * fps); Object.assign(q, p); });
      }
      const car = y.all.get(2)!;
      expect(done).toBe(1); expect(t).toBeLessThan(60);
      expect(Math.hypot(car.x - to.x, car.z - to.z)).toBeLessThan(0.05);
      expect(car.y).toBeCloseTo(y.ground(car.x, car.z), 1);
      expect(new THREE.Vector3(0, 1, 0).applyQuaternion(y.turns.get(2)!).y).toBeGreaterThan(0.98);
      // (nothing jumps: never quicker than a truck goes)
      expect(most).toBeLessThan(20);
      expect(y.held.has(2)).toBe(false);
      expect(scene.children.length).toBe(0);
    }
  });

  it("a car that's gone meanwhile leaves the truck with nothing to do, once", () => {
    const y = yard({}, { x: 30 }), scene = new THREE.Scene();
    let done = 0;
    const c = new Crane(y, scene, 1, 2, { x: 20, z: 0, yaw: 0 }, { car: new THREE.Quaternion() }, () => false, () => { done++; });
    for (let i = 0; i < 60; i++) c.update(1 / 60);
    y.all.delete(2);
    for (let i = 0; i < 60; i++) c.update(1 / 60);
    expect([done, c.over, scene.children.length]).toEqual([1, true, 0]);
  });

  function people() {
    const made: { x: number; z: number; here: boolean; busy: boolean; w: { carry: string | null; heading: number }; gave: number; gone: boolean; to: { x: number; z: number } | null }[] = [];
    let free = true;
    const come = (at: { x: number; z: number }, _f: number, o: { carry?: string | null } = {}) => {
      if (!free) return null;
      const e = { x: at.x, z: at.z, here: true, busy: false, gave: 0, gone: false, to: null as { x: number; z: number } | null, w: { carry: o.carry ?? null, heading: 0 }, walk(to: { x: number; z: number }) { e.to = to; e.busy = true; return true; }, stand() { e.busy = false; }, sit() {}, give() { e.gave++; }, leave() { e.gone = true; e.here = false; } };
      made.push(e);
      return e;
    };
    const step = (dt: number) => { for (const e of made) if (e.to && e.here) { const d = Math.hypot(e.to.x - e.x, e.to.z - e.z), m = Math.min(d, 1.4 * dt); if (d > 1e-6) { e.x += (e.to.x - e.x) / d * m; e.z += (e.to.z - e.z) / d * m; } if (d - m < 0.05) e.busy = false; } };
    return { made, extras: { come } as unknown as Extras, step, none: () => { free = false; } };
  }
  const foot = { path: () => [], gap: () => 1 } as never;
  const you = (o: Partial<You> = {}): You => ({ x: 0, z: 0, yaw: 0, indoors: false, afloat: false, down: false, driving: false, speed: 0, ownCar: null, ...o });

  it("a bag's brought over from the car, handed to you once, and they go back", () => {
    const p = people(), me = you({ x: 12, z: 3 });
    let got = 0;
    // (the order's done with as it's taken, which calls the bearer off: they still walk back, not vanish at your elbow)
    const h: HandOver = new HandOver({ extras: p.extras, foot, you: () => me, door: () => me }, { x: 0, z: 0 }, () => { got++; h.cancel(); });
    let t = 0, when = 0;
    for (; t < 60 && !h.over; t += 0.2) { h.tick(0.2); p.step(0.2); if (got && !when) when = t; if (t > 3 && t < 5) me.z += 0.2; }
    const e = p.made[0]!;
    expect([got, p.made.length, e.gave, e.w.carry, e.gone]).toEqual([1, 1, 1, null, true]);
    expect(when).toBeGreaterThan(4); expect(when).toBeLessThan(20);
    expect(Math.hypot(e.x, e.z)).toBeLessThan(3);
  });

  it("at the wheel they wait for you; with nobody free, or the bearer lost, you still get it at the car", () => {
    const p = people(), me = you({ x: 8, driving: true });
    let got = 0;
    const h = new HandOver({ extras: p.extras, foot, you: () => me, door: () => me }, { x: 0, z: 0 }, () => { got++; });
    for (let i = 0; i < 100; i++) { h.tick(0.2); p.step(0.2); }
    expect(got).toBe(0);
    p.made[0]!.here = false; p.none();
    me.driving = false;
    for (let i = 0; i < 20; i++) h.tick(0.2);
    expect(got).toBe(0);
    me.x = 3;
    for (let i = 0; i < 20; i++) h.tick(0.2);
    expect([got, h.over]).toEqual([1, true]);
    // (called off: nobody left standing, and nothing handed over)
    const q = people(), g = new HandOver({ extras: q.extras, foot, you: () => you({ x: 20 }), door: () => me }, { x: 0, z: 0 }, () => { got++; });
    for (let i = 0; i < 30; i++) { g.tick(0.2); q.step(0.2); }
    const was = q.made[0]!.x;
    g.cancel(); g.tick(0.2);
    expect([was > 3, g.over]).toEqual([true, false]);
    for (let i = 0; i < 90 && !g.over; i++) { g.tick(0.2); q.step(0.2); }
    expect([got, g.over, q.made[0]!.gone, q.made[0]!.x < 2.5]).toEqual([1, true, true, true]);
  });

  it("the car waits for whoever got out of it before it drives off", () => {
    let left = 0;
    const car = { uid: 7, x: 0, y: 0, z: 0, yaw: 0, speed: 0, wrecked: false };
    const traffic = { hire: () => 7, find: () => car, errand: () => null, dismiss: () => { left++; } } as never;
    const cars = new HiredCars(traffic), c = cars.hire({ model: "", variant: 0 }, { x: 0, z: 0 }, 10, { x: 0, z: 0, stop: true })!;
    let back = false;
    c.keep = () => back;
    c.dismiss(); cars.update(); cars.update();
    expect([left, c.gone, cars.cars.length]).toEqual([0, false, 1]);
    back = true; cars.update(); cars.update();
    expect([left, c.gone, cars.cars.length]).toEqual([1, true, 0]);
  });

  it("everything that's set down is taken away again, and leaves nothing behind it", () => {
    const scene = new THREE.Scene(), bodies = new Set<object>(), lamps = new Set<string>();
    const things = new Things({
      scene, floorAt: (x, z) => x * 0.01 + z * 0.02 + 3, car: () => ({ model: "rav4", variant: 1 }),
      physics: { addBoxes: () => { const b = {}; bodies.add(b); return b; }, remove: (b: object) => bodies.delete(b) } as never,
      lamps: { addGroup: (k: string) => lamps.add(k), removeGroup: (k: string) => lamps.delete(k) } as never,
    });
    const before = [PROP_SPOTS.list.length, CAR_SPOTS.list.length, SOUND_SPOTS.list.length];
    THINGS.forEach((what, i) => things.show(`t${i}`, what, { x: i * 12, z: 5, yaw: i }));
    things.show("t0", THINGS[0]!, { x: 0, z: 0, yaw: 0 });
    expect(things.count).toBe(THINGS.length);
    expect(bodies.size).toBeGreaterThan(4); expect(lamps.size).toBeGreaterThan(3);
    expect(PROP_SPOTS.list.length).toBeGreaterThan(before[0]!); expect(CAR_SPOTS.list.length).toBe(before[1]! + 1); expect(SOUND_SPOTS.list.length).toBeGreaterThan(before[2]!);
    // (all of it stands on the ground there: nothing under it by more than a hand, nothing up in the air)
    scene.updateMatrixWorld(true);
    things.update(0.1);
    THINGS.forEach((_, i) => things.hide(`t${i}`));
    things.hide("t0");
    expect([PROP_SPOTS.list.length, CAR_SPOTS.list.length, SOUND_SPOTS.list.length]).toEqual(before);
    expect([things.count, bodies.size, lamps.size, scene.children.length]).toEqual([0, 0, 0, 0]);
  });

  it("every kind of get-together is laid out of things there are, with people not in one another's way", () => {
    for (const kind of ["camp", "diwaniya", "boat", "walk", "concert", "cinema", "market", "match"]) {
      const s = setOut(kind, true);
      for (const [what] of s.things) expect(THINGS, kind).toContain(what);
      const at = Array.from({ length: 14 }, (_, i) => s.people(i));
      for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(at[i]!.x - at[j]!.x, at[i]!.z - at[j]!.z), `${kind} ${i} ${j}`).toBeGreaterThan(0.4);
    }
  });
});
