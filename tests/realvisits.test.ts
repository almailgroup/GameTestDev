import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LAYER_PEOPLE, PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import type { RayProbe } from "../src/engine/player/Mantle";
import { FootMap } from "../src/playground/crowd/footmap";
import type { Visit } from "../src/playground/crowd/indoors";
import type { Task } from "../src/playground/crowd/CityLife";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { Visits } from "../src/world/real/interiors/visits";
import { RACK } from "../src/world/real/interiors/items";
import { pairOf } from "../src/world/real/interiors/shoesLeft";
import { shoesIn } from "../src/engine/character/unshod";
import { PeopleKit } from "../src/engine/character/people/kit";
import { seeded, street } from "./helpers/puppets";
import { planned, terrain, WalkWorld } from "./helpers/rooms";

/** The people inside the buildings: the ways they take, and one of them in at a door, about what they came for, and out. */

const open = async (i: number, j: number, pick: (p: NonNullable<ReturnType<typeof planned>["local"][number]["plan"]>) => boolean): Promise<{ world: PhysicsWorld; w: WalkWorld; visits: Visits }> => {
  const world = await PhysicsWorld.create(), t = planned(i, j), at = t.local.findIndex(l => l.plan?.enter && pick(l.plan)), w = new WalkWorld(world, t, at);
  await w.settle(14);
  expect(w.rooms.list[0]?.shown).toBe(true);
  return { world, w, visits: new Visits(w.rooms, () => true, () => 0) };
};

/** is every step of a way clear, on this floor (or its stairs)? */
function clear(w: WalkWorld, x: number, z: number, v: Visit): string | null {
  const y = w.plan.f0;
  let a = [x, z] as [number, number];
  for (const [k, l] of v.legs.entries()) {
    // (up the stairs they're on the steps)
    if (v.gone && k === v.legs.length - 1) break;
    const L = Math.hypot(l.x - a[0], l.z - a[1]), n = Math.max(1, Math.ceil(L / 0.12));
    for (let q = 1; q <= n; q++) { const px = a[0] + (l.x - a[0]) * q / n, pz = a[1] + (l.z - a[1]) * q / n; if (w.probe.boxHits({ x: px, y: y + 1.1, z: pz }, 0.3, 1.3, 0.3, 0)) return `leg ${k} of ${v.legs.length}, ${L.toFixed(1)} m`; }
    a = [l.x, l.z];
  }
  return null;
}

describe("people in the buildings", () => {
  const KINDS: [string, number, number, (p: { kind: string; shops: readonly unknown[]; core: unknown; lot: unknown }) => boolean, string, string[]][] = [
    ["a baqala", 9, 6, p => p.kind === "baqala", "baqala", ["browse", "counter"]], ["a mosque", 9, 6, p => p.kind === "mosque", "mosque", ["prayer"]], ["a villa", 9, 6, p => p.kind === "villa", "home", ["seat", "table"]],
    ["a block of flats", 4, 3, p => p.kind === "apartment" && !p.shops.length && !!p.core, "home", []], ["shops under flats", 4, 3, p => p.kind === "apartment" && p.shops.length > 3, "shop", ["browse", "counter", "seat", "table"]], ["an office", -1, -1, p => p.kind === "commercial" && !p.shops.length && !!p.core, "work", ["desk", "seat"]],
  ];
  for (const [name, i, j, pick, what, kinds] of KINDS) it(`gives somebody in ${name} somewhere to go, and clear ways there and back`, async () => {
    const { world, w, visits } = await open(i, j, pick as never), d = w.door(), x = d.x - d.nx * 1.1, z = d.z - d.nz * 1.1, rnd = seeded(5), seen = new Set<string>();
    expect(visits.door(d.x + d.nx, d.z + d.nz, 3)).toMatchObject({ nx: d.nx, nz: d.nz });
    let had = 0;
    for (let k = 0; k < 5; k++) {
      const v = visits.visit(x, z, what, rnd);
      if (!v) continue;
      had++;
      expect(clear(w, x, z, v), `${name}, visit ${k}`).toBeNull();
      expect(visits.there(v)).toBe(true);
      const stops = v.legs.filter(l => l.stop && !l.stop.shoes);
      if (kinds.length) expect(stops.length).toBeGreaterThan(0); else expect(v.gone).toBe(true);
      for (const l of stops) {
        // (nobody else is sent to the same place meanwhile)
        const at = l.stop!.seat ?? [l.x, l.z], key = at.map(q => q.toFixed(2)).join();
        expect(seen.has(key), key).toBe(false);
        seen.add(key);
        const s = w.rooms.spotsNear(at[0]!, at[1]!, 0.75)[0];
        // (nothing of its own in that shop: they stand about in it a while)
        if (!s && name === "shops under flats") { expect(w.rooms.roomAt(at[0]!, w.plan.f0 + 0.1, at[1]!)?.kind).toBe("shop"); continue; }
        expect(s, "a spot there").toBeDefined();
        expect(kinds).toContain(s!.kind);
        expect(s!.room, "not in the back").not.toBe("stock");
      }
      if (!v.gone) { const e = v.legs[v.legs.length - 1]!; expect(Math.hypot(e.x - x, e.z - z), "back by the door").toBeLessThan(0.8); }
    }
    expect(had).toBeGreaterThan(name === "shops under flats" ? 0 : 2);
    const f = visits.from(x, z, rnd);
    // (from a flat upstairs it's down the stairs first: the last of them, at their foot)
    if (f) { const st = w.rooms.storeyOfDoor(w.rooms.doorsNear(d.x, d.z, 1)[0]!.id)!.climb, n = name === "a block of flats" ? f.visit.legs.findIndex(l => l.x === st![0] && l.z === st![1]) + 1 : 0, [fx, fz] = n ? [st![0], st![1]] : [f.x, f.z]; if (name === "a block of flats") expect(n).toBeGreaterThan(0); expect(clear(w, fx, fz, { ...f.visit, legs: f.visit.legs.slice(n) })).toBeNull(); }
    if (name === "a baqala" || name === "a block of flats" || name === "a villa") expect(f, "somewhere to come out from").not.toBeNull();
    // the building let go: there's nothing there any more
    const v = visits.visit(x, z, what, rnd);
    w.rooms.clear();
    if (v) expect(visits.there(v)).toBe(false);
    expect(visits.visit(x, z, what, rnd)).toBeNull();
    expect(visits.open(x, z)).toBe(false);
    w.dispose(); world.dispose();
  }, 60000);

  it("has the men pray in a mosque's hall, and a woman go on to the women's part of it, out of sight", async () => {
    const { world, w, visits } = await open(9, 6, p => p.kind === "mosque"), d = w.door(), f0 = w.plan.f0, me = new THREE.Vector3(d.x + d.nx * 9, f0, d.z + d.nz * 9), up = new THREE.Vector3(0, 1, 0);
    const ground = (x: number, z: number): number => w.probe.groundY(x, f0 + 0.5, z, 3) ?? f0 - 0.15, foot = new FootMap(ground);
    const under = (x: number, z: number, y: number, down: number) => { const g = w.probe.groundY(x, y, z, down); return g === null ? null : { y: g, normal: up }; }, s = street(1, { foot, floor: ground, ground: under, indoors: visits }, 3, me);
    s.crowd.ground = under;
    s.life.add([], [{ kind: "enter", what: "mosque", x: d.x + d.nx * 0.3, y: f0, z: d.z + d.nz * 0.3, heading: Math.atan2(-d.nx, -d.nz), r: 1, room: 30 }] as never, []);
    s.step(0.05, 17);
    const L = s.life as unknown as { places: Map<number, { h: { kind: string }; inside: number }[]>; doorOf(p: unknown): { ix: number; iz: number } | null; inside(w: unknown, t: unknown): void };
    const place = [...L.places.values()].flat().find(p => p.h.kind === "enter")!, door = L.doorOf(place)!, who = s.crowd.people[0]!;
    for (const sex of ["male", "female"] as const) {
      Object.assign(who.c.params, { sex });
      s.crowd.place(who, door.ix, door.iz, 0, f0);
      who.task = { kind: "door", at: place, door, until: 0 };
      L.inside(who, who.task);
      const v = (who.task as Task).visit;
      if (sex === "female") { expect(v, "a woman on through the hall").toBeDefined(); expect(v!.gone, "out of sight").toBe(true); expect(v!.legs.some(l => l.stop), "not among the men").toBe(false); const e = v!.legs[v!.legs.length - 1]!; expect(w.rooms.roomAt(e.x, f0 + 0.1, e.z)?.kind).not.toBe("prayer"); }
      else { expect(v, "a man to the rows").toBeDefined(); expect(v!.legs.some(l => l.stop?.still)).toBe(true); }
    }
    w.dispose(); world.dispose();
  }, 60000);

  it("goes in at a baqala's door as it opens, to the shelves and the counter, and out again, and it shuts", async () => {
    const { world, w, visits } = await open(9, 6, p => p.kind === "baqala"), d = w.door(), f0 = w.plan.f0, me = new THREE.Vector3(d.x + d.nx * 9, f0, d.z + d.nz * 9), up = new THREE.Vector3(0, 1, 0);
    const ground = (x: number, z: number): number => w.probe.groundY(x, f0 + 0.5, z, 3) ?? f0 - 0.15, foot = new FootMap(ground);
    const under = (x: number, z: number, y: number, down: number) => { const g = w.probe.groundY(x, y, z, down); return g === null ? null : { y: g, normal: up }; }, s = street(1, { foot, floor: ground, ground: under, indoors: visits }, 3, me);
    s.crowd.ground = under;
    s.life.add([], [{ kind: "enter", what: "baqala", x: d.x + d.nx * 0.3, y: f0, z: d.z + d.nz * 0.3, heading: Math.atan2(-d.nx, -d.nz), r: 1, room: 4 }] as never, []);
    s.step(0.05, 17);
    const L = s.life as unknown as { places: Map<number, { h: { kind: string }; inside: number }[]>; doorOf(p: unknown): { fx: number; fz: number; ix: number; iz: number } | null; goIn(w: unknown, p: unknown, d: unknown): void };
    const place = [...L.places.values()].flat().find(p => p.h.kind === "enter")!, door = L.doorOf(place)!;
    expect(door).not.toBeNull();
    const who = s.crowd.people[0]!, p = who.c.root.position, leaf = [...w.rooms.doors.all].find(q => q.outer && Math.hypot(q.x - d.x, q.z - d.z) < 0.1)!;
    s.crowd.place(who, door.fx, door.fz, 0, ground(door.fx, door.fz));
    // (you're round the corner: the shop's doors are for them, not for you)
    w.body.teleport({ x: d.x + d.nx * 9, y: ground(d.x + d.nx * 9, d.z + d.nz * 9) + 0.1, z: d.z + d.nz * 9 });
    L.goIn(who, place, door);
    const inn = (): number => (p.x - d.x) * -d.nx + (p.z - d.z) * -d.nz, rooms = new Set<string>();
    let through = -1, stood = 0, low = 0, back = -1, was = inn();
    for (let k = 0; k < 20 * 200 && back < 0; k++) {
      s.step(0.05, 17);
      w.rooms.update(0.05, w.body.position, { x: 0, z: 1 }, true, 0, who.away ? [] : [p]);
      const n = inn(), t = who.task as Task | undefined;
      if (was < 0 && n >= 0 && through < 0) { through = leaf.at; }
      if (n > 0.6) { const r = w.rooms.roomAt(p.x, p.y + 0.1, p.z); if (r) rooms.add(r.kind); if (n > 1.4) low = Math.max(low, Math.abs(p.y - f0)); if (who.mode === "stand" && t?.visit) stood++; expect(who.away, "in plain view all the time").toBeFalsy(); }
      if (was >= 0 && n < 0) back = leaf.at;
      was = n;
    }
    expect(through, "the door open as they go through it").toBeGreaterThan(0.45);
    expect(back, "and as they come out").toBeGreaterThan(0.45);
    expect(rooms.has("shop")).toBe(true);
    expect(stood * 0.05, "seconds at the shelves and the counter").toBeGreaterThan(8);
    expect(low, "on its floor").toBeLessThan(0.12);
    expect(place.inside).toBe(0);
    // (nudged against a shelf as they stand at it, they stay on the floor)
    s.crowd.place(who, door.ix, door.iz, 0, f0);
    s.crowd.through(who, door.ix - d.nx * 0.6, door.iz - d.nz * 0.6, true);
    for (let k = 0; k < 40; k++) s.crowd.update(0.05, s.camera);
    const B = [...(w.rooms as unknown as { opens: Map<string, { storeys: Map<number, { built: { boxes: Float32Array; things: Float32Array } }> }> }).opens.values()][0]!.storeys.get(0)!.built;
    let shelf = -1;
    for (let q = 0; q < B.boxes.length; q += 7) if (B.boxes[q + 4]! > 0.5 && B.boxes[q + 4]! < 1.2 && B.boxes[q + 3]! > 0.8 && B.boxes[q + 5]! < 0.6 && B.boxes[q + 1]! - B.boxes[q + 4]! < f0 + 0.1) shelf = q;
    expect(shelf, "a shelf").toBeGreaterThanOrEqual(0);
    s.crowd.stay(who, 30);
    p.x = B.boxes[shelf]!; p.z = B.boxes[shelf + 2]!;
    for (let k = 0; k < 60; k++) s.crowd.update(0.05, s.camera);
    expect(p.y - f0, "not up on it").toBeLessThan(0.1);
    for (let k = 0; k < 20 * 12; k++) { s.step(0.05, 17); w.rooms.update(0.05, w.body.position, { x: 0, z: 1 }, true, 0, []); }
    expect(leaf.at, "shut behind them").toBeLessThan(0.05);
    w.dispose(); world.dispose();
  }, 60000);
});

/** a building opened, and the game's crowd and director in it, with the game's own map of what's solid and its rays; `at`: you */
const town = async (i: number, j: number, pick: (p: NonNullable<ReturnType<typeof planned>["local"][number]["plan"]>) => boolean, what: string, n = 2, nth = 0) => {
  const t = planned(i, j), at = t.local.map((l, k) => ({ l, k })).filter(({ l }) => l.plan?.enter && pick(l.plan))[nth]!.k, up = new THREE.Vector3(0, 1, 0);
  let probe: WalkWorld["probe"] | null = null, f0 = 0;
  const world = await PhysicsWorld.create(), foot = new FootMap((x, z) => terrain.heightAt(x, z)), w = new WalkWorld(world, t, at);
  probe = w.probe; f0 = w.plan.f0;
  // (the map has the houses as they are shut: an opened one's stays as it was)
  { const B = w.drawn.boxes, X = w.plan.frame.ox + i * 1000, Z = w.plan.frame.oz + j * 1000, l: Parameters<FootMap["add"]>[0][number][] = [], tris: number[] = []; for (let q = 0; q < B.length; q += 7) if (Math.hypot(B[q]! - X, B[q + 2]! - Z) < 60) l.push({ pos: { x: B[q]!, y: B[q + 1]!, z: B[q + 2]! }, size: { x: B[q + 3]! * 2, y: B[q + 4]! * 2, z: B[q + 5]! * 2 }, yaw: B[q + 6]! }); const M = w.drawn.tris; for (let q = 0; q < M.length; q += 9) if (Math.hypot(M[q]! - X, M[q + 2]! - Z) < 60) tris.push(...M.subarray(q, q + 9)); foot.add(l, tris); }
  await w.settle(16);
  const d = w.door(), me = new THREE.Vector3(d.x + d.nx * 9, f0, d.z + d.nz * 9);
  let s!: ReturnType<typeof street>;
  const visits = new Visits(w.rooms, (ax, az, bx, bz) => foot.way(ax, az, bx, bz, 0.25), () => s.crowd.now);
  const eyes = new StaticProbe(world, "sight"), ray = (q: () => StaticProbe): RayProbe => (from, dir, far) => { const l = q().cast(from, dir, far); return l === null ? null : { point: from.clone().addScaledVector(dir, l), normal: up, distance: l }; };
  const ground = (x: number, z: number, y: number, down: number) => { const g = probe!.groundY(x, y, z, down); return g === null ? null : { y: g, normal: up }; };
  s = street(n, { foot, floor: (x, z) => terrain.heightAt(x, z), ground, indoors: visits, sense: ray(() => probe!), sight: ray(() => eyes) }, 3, me);
  s.crowd.ground = ground;
  s.life.add([], [{ kind: "enter", what, x: d.x + d.nx * 0.3, y: f0, z: d.z + d.nz * 0.3, heading: Math.atan2(-d.nx, -d.nz), r: 1, room: 30 }] as never, []);
  s.step(0.05, 17);
  const L = s.life as unknown as { places: Map<number, Place[]>; doorOf(p: Place): Door; goIn(w: Walker, p: Place, d: Door): void; inside(w: Walker, t: unknown): void; comeOut(w: Walker, t: unknown): boolean; onward(w: Walker, t: unknown): void; update: unknown };
  const place = [...L.places.values()].flat().find(p => p.h.kind === "enter")!, door = L.doorOf(place), st = w.rooms.storeyOfDoor(w.rooms.doorsNear(d.x, d.z, 1)[0]!.id)!, at0 = visits.enter(door.ix, door.iz, [door.fx, door.fz])!.at;
  /** you're there (feet at y), looking along `yaw` from behind your own eyes */
  const stand = (x: number, z: number, yaw = 0, y = f0) => { me.set(x, y, z); s.camera.position.set(x, y + 1.65, z); s.camera.rotation.set(0, yaw + Math.PI, 0); s.camera.updateMatrixWorld(true); w.body.teleport({ x, y: y + 0.03, z }); };
  /** time goes by, for the people and the doors; nobody new turns up */
  const run = (secs: number, each?: () => boolean | void) => {
    for (let k = 0; k < secs / 0.05; k++) {
      (s.life as unknown as { spawnIn: number }).spawnIn = 1e9;
      s.step(0.05, 17);
      w.rooms.update(0.05, w.body.position, { x: 0, z: 1 }, true, 0, s.crowd.people.filter(q => q.ghost && !q.away).map(q => q.c.root.position));
      if (each?.()) return k * 0.05;
    }
    return secs;
  };
  /** put somebody down inside the door, about what they came for */
  const enter = (who: Walker) => { s.crowd.place(who, door.ix, door.iz, 0, f0, "same"); who.party = 0; who.task = { kind: "door", at: place, door, until: 0 }; L.inside(who, who.task); };
  return { world, w, s, L, visits, place, door, d, st, at: at0, f0, stand, run, enter, me, people: s.crowd.people, end: () => { w.dispose(); world.dispose(); } };
};
interface Place { h: { kind: string }; inside: number; let: number }
interface Door { fx: number; fz: number; ix: number; iz: number; yaw: number }
type Walker = ReturnType<typeof street>["crowd"]["people"][number];
const apart = (w: Walker, q: { x: number; z: number }): number => Math.hypot(w.c.root.position.x - q.x, w.c.root.position.z - q.z);

describe("people in the buildings, with you there", () => {
  it("lets whoever comes home across the yard and in at the villa's own door, and a man to his work in a warehouse", async () => {
    let gates = 0;
    for (const [kind, what, count] of [["villa", "home", 6], ["warehouse", "work", 2]] as const) for (let k = 0; k < count; k++) {
      const [i, j] = kind === "villa" ? [9, 6] : [-3, 6], T = await town(i, j, p => p.kind === kind, what, 1, k * 3), D = T.w.rooms.doorsNear(T.d.x, T.d.z, 40), own = D[0]!.id.slice(0, D[0]!.id.lastIndexOf("_") + 1);
      for (const g of D.filter(q => q.id.startsWith(own) && (q.kind === "gate" || kind === "warehouse"))) {
        // (from just inside it)
        const v = T.visits.visit(g.x - g.nx * 1.1, g.z - g.nz * 1.1, what, seeded(k + 3));
        expect(v, `${kind} ${T.w.at}, ${g.kind}`).not.toBeNull();
        expect(v!.legs.some(l => l.stop), "something to do there").toBe(true);
        if (g.kind === "gate") { gates++; expect(v!.legs.filter(l => l.door).length, "in at the house's door, and out").toBe(2); }
      }
      T.end();
    }
    expect(gates).toBeGreaterThan(4);
  }, 120000);

  it("waits for you in a doorway a while, and squeezes by; goes round you where there's room, never through you", async () => {
    const T = await town(9, 6, p => p.kind === "baqala", "baqala", 1), who = T.people[0]!, p = who.c.root.position;
    // right in the doorway, as they come in off the street
    T.stand(T.d.x - T.d.nx * 0.1, T.d.z - T.d.nz * 0.1);
    T.s.crowd.place(who, T.d.x + T.d.nx * 2, T.d.z + T.d.nz * 2, 0, terrain.heightAt(T.d.x + T.d.nx * 2, T.d.z + T.d.nz * 2), "same");
    T.L.goIn(who, T.place, T.door);
    let near = 9, by = -1;
    const secs = T.run(40, () => { const l = apart(who, T.me); if (T.s.crowd.now && by < 0) near = Math.min(near, l); if (by < 0 && l < 0.5) by = 1; return (p.x - T.d.x) * -T.d.nx + (p.z - T.d.z) * -T.d.nz > 0.8; });
    expect(secs, "they wait").toBeGreaterThan(4.5);
    expect(secs, "not for good").toBeLessThan(15);
    // in their way in the shop, with floor beside you
    T.stand(T.d.x + T.d.nx * 9, T.d.z + T.d.nz * 9);
    T.enter(who);
    const v = (who.task as Task).visit!;
    expect(v).toBeDefined();
    let a: [number, number] = [T.door.ix, T.door.iz], best = 0, mid: [number, number] | null = null;
    for (const l of v.legs) { const D = Math.hypot(l.x - a[0], l.z - a[1]); if (D > best) { best = D; mid = [(l.x + a[0]) / 2, (l.z + a[1]) / 2]; } a = [l.x, l.z]; if (l.stop) break; }
    T.stand(mid![0], mid![1]);
    near = 9;
    const n = v.legs.length, done = T.run(60, () => { near = Math.min(near, apart(who, T.me)); return who.mode === "stand" && (who.task as Task).visit !== undefined; });
    expect(done, "at the shelves").toBeLessThan(25);
    expect(near, "never into you").toBeGreaterThan(0.45);
    expect(n).toBeGreaterThan(0);
    T.end();
  }, 60000);

  it("doesn't push you along before them as they squeeze by: a nudge, and they're through, and solid again", async () => {
    const T = await town(9, 6, p => p.kind === "villa", "home", 1), who = T.people[0]!, C = T.s.crowd as unknown as { world: PhysicsWorld | null }, B = T.w.body, H = 1 / 60;
    C.world = T.world;
    who.body = T.world.addStandingCapsule(0.225, 1.75, who.c.root.position, { motion: "kinematic", layer: LAYER_PEOPLE });
    // in the middle of a door that's too narrow for two, and in their way in a room
    const v = T.visits.visit(T.door.ix, T.door.iz, "home", seeded(2))!, l = v.legs.findIndex(q => q.stop), a = l > 0 ? v.legs[l - 1]! : { x: T.door.ix, z: T.door.iz }, b = v.legs[l]!;
    (T.visits as unknown as { taken: Map<string, number> }).taken.clear();
    let slipped = 0;
    for (const [x, z] of [[T.d.x - T.d.nx * 0.1, T.d.z - T.d.nz * 0.1], [(a.x + b.x) / 2, (a.z + b.z) / 2]] as const) {
      T.stand(x, z);
      const f = T.d, from = [f.x + f.nx * 2, f.z + f.nz * 2] as const;
      T.s.crowd.place(who, from[0], from[1], 0, terrain.heightAt(from[0], from[1]), "same");
      T.L.goIn(who, T.place, T.door);
      let most = 0, thin = false;
      T.run(25, () => {
        for (let k = 0; k < 3; k++) { T.s.crowd.syncBodies(H); B.step(H, 0, 0); T.world.step(H); }
        T.me.set(B.position.x, B.position.y, B.position.z);
        most = Math.max(most, Math.hypot(T.me.x - x, T.me.z - z));
        if (who.thin) thin = true;
      });
      if (thin) slipped++;
      expect(most, "moved by them, m").toBeLessThan(0.45);
      expect(who.thin, "solid again").toBeUndefined();
    }
    expect(slipped, "squeezed by").toBeGreaterThan(0);
    C.world = null;
    T.end();
  }, 60000);

  it("keeps two people from walking through each other where there's room for both", async () => {
    const T = await town(9, 6, p => p.kind === "mosque", "mosque", 2), [a, b] = T.people as [Walker, Walker], spots = T.st.spots.filter(q => q.kind === "prayer");
    T.stand(T.d.x + T.d.nx * 9, T.d.z + T.d.nz * 9);
    let met = 0;
    for (let k = 0; k < 6; k++) {
      // (face to face down the hall, along a row: each to where the other started)
      const row = spots[Math.floor(k * spots.length / 6)]!, far = spots.filter(q => Math.hypot(q.x - row.x, q.z - row.z) > 5 && Math.hypot(q.x - row.x, q.z - row.z) < 11 && T.visits.clear({ at: T.at }, T.f0, row.x, row.z, q.x, q.z))[k * 3 + 1];
      if (!far) continue;
      met++;
      for (const [who, from, to] of [[a, row, far], [b, far, row]] as const) {
        T.s.crowd.place(who, from.x, from.z, 0, T.f0, "same");
        who.task = { kind: "door", at: T.place, door: T.door, until: 0, leg: 0, visit: { at: T.at, legs: [{ x: to.x, z: to.z }, { x: to.x, z: to.z, stop: { yaw: 0, secs: 60 } }] } };
        T.L.onward(who, who.task);
      }
      let near = 9;
      const secs = T.run(30, () => { near = Math.min(near, apart(a, b.c.root.position)); return a.mode === "stand" && b.mode === "stand"; });
      expect(near, `pair ${k}`).toBeGreaterThan(0.33);
      expect(secs, `pair ${k} both there`).toBeLessThan(20);
      expect(apart(a, far) + apart(b, row)).toBeLessThan(0.8);
    }
    expect(met).toBeGreaterThan(3);
    T.end();
  }, 60000);

  it("goes on up the stairs and in at a flat's own door while you look, and comes out of one: nobody's gone, or there, before your eyes", async () => {
    const T = await town(4, 3, p => p.kind === "apartment" && !p.shops.length && !!p.core && p.levels > 2, "home", 1), who = T.people[0]!, p = who.c.root.position, c = T.st.climb!;
    // at the stairs' foot, beside the way, looking up at the half landing
    const life = T.s.life as unknown as { before(x: number, y: number, z: number): boolean }, L = Math.hypot(c[0] - c[2], c[1] - c[3]), back = [(c[0] - c[2]) / L, (c[1] - c[3]) / L] as const, v: Visit = { at: T.at, legs: [] };
    let bx = 0, bz = 0;
    look: for (const u of [1.6, 1.3, 1, 0.7, 0.4]) for (const q of [0.9, -0.9, 0.6, -0.6, 0.3, -0.3, 0]) {
      bx = c[0] + back[0] * u - back[1] * q; bz = c[1] + back[1] * u + back[0] * q;
      if (!T.visits.clear(v, T.f0, c[0], c[1], bx, bz)) continue;
      T.stand(bx, bz, Math.atan2(c[2] - bx, c[3] - bz));
      T.run(0.1);
      if (life.before(c[2], T.f0 + 1.9, c[3])) break look;
    }
    expect(life.before(c[2], T.f0 + 1.9, c[3]), "you see the half landing").toBe(true);
    // (the floor above is there once you're in by the stairs)
    await T.w.settle(14);
    expect(T.w.rooms.list[0]!.storeys).toContain(1);
    T.enter(who);
    let top = 0, seen = false, last = p.clone();
    const secs = T.run(90, () => { if (who.away) return true; top = Math.max(top, p.y - T.f0); seen = life.before(p.x, p.y, p.z); last = p.clone(); });
    expect(who.away, "home in the end").toBe(true);
    expect(seen, "out of your sight as they go").toBe(false);
    expect(secs).toBeLessThan(80);
    expect(top, "a floor up").toBeGreaterThan(2.8);
    expect(T.w.rooms.roomAt(last.x, last.y + 0.1, last.z)?.kind, "in their own hall").not.toMatch(/stairs|corridor/);
    // and out again: from a flat, by the stairs, to the street door
    who.task = { kind: "inside", at: T.place, door: T.door, until: 0, self: true };
    T.place.let = -99;
    expect(T.L.comeOut(who, who.task)).toBe(true);
    expect(life.before(p.x, p.y, p.z), "out of your sight as they turn up").toBe(false);
    expect(p.y - T.f0).toBeGreaterThan(2.8);
    let low = 9;
    T.run(90, () => { low = Math.min(low, Math.hypot(p.x - T.door.ix, p.z - T.door.iz)); return low < 0.6; });
    expect(low, "down at the street door").toBeLessThan(0.6);
    expect(p.y - T.f0).toBeLessThan(0.2);
    // upstairs by that door yourself, on the way to it: nobody turns up at your elbow
    const f = T.visits.from(T.door.ix, T.door.iz, seeded(4))!;
    T.stand(f.x, f.z, 0, f.y);
    T.run(0.1);
    s: for (let k = 0; k < 20; k++) { T.s.crowd.park(who); who.task = { kind: "inside", at: T.place, door: T.door, until: 0, self: true }; T.place.let = -99; if (!T.L.comeOut(who, who.task)) continue s; expect(apart(who, T.me)).toBeGreaterThan(1.5); expect(life.before(p.x, p.y, p.z)).toBe(false); }
    T.end();
  }, 90000);

  it("has the one who went into the back room come out of it, dressed as they were", async () => {
    const T = await town(9, 6, p => p.kind === "baqala", "baqala", 1), who = T.people[0]!, as: unknown[] = [], put = T.s.crowd.place.bind(T.s.crowd);
    T.s.crowd.place = ((...a: Parameters<typeof put>) => { as.push(a[5]); put(...a); }) as never;
    T.stand(T.d.x + T.d.nx * 9, T.d.z + T.d.nz * 9, 0);
    for (const self of [true, false]) {
      T.s.crowd.park(who);
      T.place.let = -99;
      who.task = { kind: "inside", at: T.place, door: T.door, until: 0, self };
      expect(T.L.comeOut(who, who.task)).toBe(true);
      expect((who.task as Task).visit, "by the back room").toBeDefined();
      expect(as.pop()).toEqual(self ? "same" : expect.not.stringMatching(/^same$/));
    }
    T.end();
  }, 60000);

  it("doesn't step back into the shelves from you", async () => {
    const T = await town(9, 6, p => p.kind === "baqala", "baqala", 1), who = T.people[0]!, p = who.c.root.position, spots = T.st.spots.filter(q => q.kind === "browse" && q.room !== "stock");
    let tried = 0;
    for (const q of spots.slice(0, 12)) for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]] as const) {
      const v: Visit = { at: T.at, legs: [{ x: q.x, z: q.z }] };
      if (!T.visits.clear(v, T.f0, q.x, q.z, q.x + dx, q.z + dz) || !T.visits.clear(v, T.f0, q.x, q.z, q.x, q.z)) continue;
      tried++;
      T.s.crowd.place(who, q.x, q.z, q.yaw, T.f0, "same");
      who.floored = true;
      who.task = { kind: "door", at: T.place, door: T.door, until: 0, leg: 0, visit: v };
      T.s.crowd.stay(who, 30, q.yaw);
      who.floored = true;
      T.stand(q.x + dx, q.z + dz);
      for (let k = 0; k < 60; k++) T.s.crowd.update(0.05, T.s.camera);
      expect(who.dodge).toBeUndefined();
      expect(T.visits.clear(v, T.f0, p.x, p.z, p.x, p.z), `off the shelves (${q.x.toFixed(1)}, ${q.z.toFixed(1)})`).toBe(true);
    }
    expect(tried).toBeGreaterThan(12);
    T.end();
  }, 60000);

  it("finds anybody's way in a moment, in a mosque's hall or a co-op", async () => {
    for (const kind of ["mosque", "coop"] as const) {
      const t = kind === "mosque" ? [9, 6] as const : [2, 4] as const, T = await town(t[0], t[1], p => p.kind === kind, kind, 1), x = T.door.ix, z = T.door.iz;
      let grid = Infinity, way = Infinity;
      for (let k = 0; k < 9; k++) {
        const fresh = new Visits(T.w.rooms, () => true, () => k * 1e4), a = performance.now(), v = fresh.visit(x, z, kind, seeded(k)), b = performance.now();
        fresh.visit(x, z, kind, seeded(k + 50));
        grid = Math.min(grid, b - a); way = Math.min(way, performance.now() - b);
        expect(v).not.toBeNull();
      }
      // (the grid comes with the storey, out of its worker: it was 10 ms or more of the first one's frame)
      expect(T.st.walk.free.length).toBeGreaterThan(1000);
      expect(grid, `${kind}: the first of them`).toBeLessThan(5);
      expect(way, kind).toBeLessThan(3);
      T.end();
    }
  }, 60000);

  /** the place's own people, sent in together, or by themselves */
  type Town = Awaited<ReturnType<typeof town>>;
  const life = (T: Town) => T.s.life as unknown as { parties: Map<number, { id: number; who: Walker[]; turnAt: number }>; before(x: number, y: number, z: number): boolean; hidden(x: number, z: number, y?: number): boolean };
  /** you, inside, by the back of the room, looking at the door */
  const within = (T: Town, off = 3.2) => { let at: [number, number] | null = null; for (const side of [1.4, -1.4, 0.9, -0.9, 0.5, -0.5]) for (const d of [off, off - 0.8, off - 1.4]) { const x = T.d.x - T.d.nx * d + T.d.nz * side, z = T.d.z - T.d.nz * d - T.d.nx * side; if (!at && T.visits.clear({ at: T.at }, T.f0, x, z, x, z)) at = [x, z]; } expect(at, "somewhere to stand").not.toBeNull(); T.stand(at![0], at![1], Math.atan2(T.door.ix - at![0], T.door.iz - at![1])); T.run(0.1); };

  it("has two who come together both go about in there, and both leave by the door: nobody's gone before your eyes", async () => {
    const T = await town(9, 6, p => p.kind === "baqala", "baqala", 2), [a, b] = T.people as [Walker, Walker], L = life(T);
    within(T);
    for (const [w, d] of [[a, 1.6], [b, 2.4]] as const) T.s.crowd.place(w, T.d.x + T.d.nx * d, T.d.z + T.d.nz * d, 0, terrain.heightAt(T.d.x + T.d.nx * d, T.d.z + T.d.nz * d), "same");
    a.party = b.party = 99;
    L.parties.set(99, { id: 99, who: [a, b], turnAt: 1e9 });
    b.task = { kind: "with", stage: "by", until: 0 } satisfies Task;
    T.L.goIn(a, T.place, T.door);
    const stops = new Map<Walker, number>(), outs = new Set<Walker>();
    const secs = T.run(150, () => {
      for (const w of [a, b]) {
        if (w.away) return true;
        const q = w.c.root.position, t = w.task as Task | undefined, inn = (q.x - T.d.x) * -T.d.nx + (q.z - T.d.z) * -T.d.nz;
        if (t?.visit && w.mode === "stand" && t.visit.legs.some(l => l.stop)) stops.set(w, (stops.get(w) ?? 0) + 1);
        if (stops.has(w) && inn < -0.3) outs.add(w);
      }
      return outs.size === 2;
    });
    expect(!!a.away || !!b.away, "gone before your eyes").toBe(false);
    expect(stops.size, "both at something").toBe(2);
    expect(outs.size, `both out by the door, ${secs.toFixed(0)} s`).toBe(2);
    expect(T.place.inside, "nobody counted in there still").toBe(0);
    T.end();
  }, 90000);

  it("sends somebody there's no place for back out by the door while you look", async () => {
    const T = await town(9, 6, p => p.kind === "baqala", "baqala", 1), who = T.people[0]!, p = who.c.root.position;
    within(T);
    T.visits.visit = () => null;
    T.enter(who);
    let out = false;
    T.run(40, () => { if (who.away) return true; if ((p.x - T.d.x) * T.d.nx + (p.z - T.d.z) * T.d.nz > 0.5) out = true; return out; });
    expect(who.away, "gone before your eyes").toBeFalsy();
    expect(out, "out by the door").toBe(true);
    expect(T.place.inside).toBe(0);
    T.end();
  }, 60000);

  it("finds them a place to stand when everything's taken, an arm's length from anybody", async () => {
    const T = await town(9, 6, p => p.kind === "baqala", "baqala", 1), at: [number, number][] = [], rnd = seeded(8), taken = (T.visits as unknown as { taken: Map<string, { x: number; y: number; z: number; until: number }> }).taken;
    // (somebody at every shelf and every counter: till they've been sent there there's no more)
    for (let k = 0; k < 200; k++) T.visits.visit(T.door.ix, T.door.iz, "baqala", rnd);
    for (const [k, q] of taken) if (T.st.spots.every(s => Math.hypot(s.x - q.x, s.z - q.z) > 0.05)) taken.delete(k);
    for (let k = 0; k < 6; k++) {
      const v = T.visits.visit(T.door.ix, T.door.iz, "baqala", rnd);
      if (!v) continue;
      expect(clear(T.w, T.door.ix, T.door.iz, v), `visit ${k}`).toBeNull();
      const l = v.legs.filter(q => q.stop);
      expect(l.length).toBe(1);
      at.push([l[0]!.x, l[0]!.z]);
    }
    expect(at.length, "stood about").toBeGreaterThan(0);
    for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(at[i]![0] - at[j]![0], at[i]![1] - at[j]![1]), `${i}, ${j}`).toBeGreaterThan(0.55);
    T.end();
  }, 60000);

  it("sees through a shop's clear glass, that nobody walks through", async () => {
    const T = await town(9, 6, p => p.kind === "baqala", "baqala", 1), C = T.st.clear, eyes = new StaticProbe(T.world, "sight"), at = new THREE.Vector3(), dir = new THREE.Vector3();
    expect(C.length, "clear panes of its own").toBeGreaterThan(6);
    let through = 0;
    for (let q = 0; q < C.length; q += 7) {
      // (straight at the pane's middle, across the wall's thickness)
      const thin = C[q + 3]! < C[q + 5]! ? [Math.cos(C[q + 6]!), -Math.sin(C[q + 6]!)] : [Math.sin(C[q + 6]!), Math.cos(C[q + 6]!)];
      if (C[q + 4]! < 0.3) continue;
      const off = Math.min(C[q + 3]!, C[q + 5]!) + 0.05;
      dir.set(thin[0]!, 0, thin[1]!);
      at.set(C[q]! - dir.x * off, C[q + 1]!, C[q + 2]! - dir.z * off);
      expect(T.w.probe.cast(at, dir, off * 2), "solid to walk into").not.toBeNull();
      if (eyes.cast(at, dir, off * 2) === null) through++;
    }
    expect(through, "seen through").toBeGreaterThan(0);
    // and from the pavement: somebody just inside the window's seen, by the game's own reckoning
    let seen = 0, looked = 0;
    for (let q = 0; q < C.length; q += 7) {
      if (C[q + 4]! < 0.3 || Math.max(C[q + 3]!, C[q + 5]!) < 0.4) continue;
      const x = C[q]!, z = C[q + 2]!, X = x - T.d.nx * 0.9, Z = z - T.d.nz * 0.9;
      T.stand(x + T.d.nx * 4, z + T.d.nz * 4, Math.atan2(-T.d.nx, -T.d.nz));
      T.run(0.05);
      looked++;
      if (!life(T).hidden(X, Z, T.f0)) seen++;
    }
    expect(looked).toBeGreaterThan(0);
    expect(seen).toBeGreaterThan(0);
    T.end();
  }, 60000);

  it("keeps everybody's place while their building's let go and opened again: the same seat, theirs still, and they leave by the door", async () => {
    const T = await town(9, 6, p => p.kind === "villa", "home", 1), who = T.people[0]!, p = who.c.root.position;
    T.stand(T.d.x + T.d.nx * 9, T.d.z + T.d.nz * 9);
    T.enter(who);
    const v = (who.task as Task).visit!;
    expect(v).toBeDefined();
    T.run(60, () => who.mode === "stand" && (who.task as Task).leg! > 0 && !!v.legs[(who.task as Task).leg! - 1]?.stop);
    who.until = T.s.crowd.now + 25;
    const at = p.clone(), key = T.w.rooms.list[0]!.key, stop = v.legs.find(l => l.stop)!.stop!, seat = stop.seat ?? [p.x, p.z];
    T.w.rooms.clear();
    expect(T.visits.there(v), "let go").toBe(false);
    await T.w.settle(16);
    expect(T.w.rooms.list[0]!.key).toBe(key);
    expect(T.w.rooms.storeyOfDoor(T.w.rooms.doorsNear(T.d.x, T.d.z, 1)[0]!.id), "another of the same").not.toBe(T.st);
    expect(T.visits.there(v), "still the same inside").toBe(true);
    // (nobody else is sent to it)
    const rnd = seeded(12);
    for (let k = 0; k < 40; k++) for (const l of T.visits.visit(T.door.ix, T.door.iz, "home", rnd)?.legs ?? []) if (l.stop) expect(Math.hypot((l.stop.seat ?? [l.x, l.z])[0]! - seat[0]!, (l.stop.seat ?? [l.x, l.z])[1]! - seat[1]!), "somebody in their seat").toBeGreaterThan(0.3);
    within(T);
    let out = false;
    T.run(15, () => { expect(who.away ?? false).toBe(false); });
    expect(Math.hypot(p.x - at.x, p.z - at.z), "where they were").toBeLessThan(0.3);
    T.run(90, () => { if (who.away) return true; out = (p.x - T.d.x) * T.d.nx + (p.z - T.d.z) * T.d.nz > 0.3; return out; });
    expect(out, "up, and out by the door").toBe(true);
    T.end();
  }, 90000);

  it("opens the gate and the front door both where they're a step apart, and gets everybody in", async () => {
    let close = 0;
    const seen: number[] = [];
    for (const [i, j, x, z] of [[5, 5, 5410, 5950], [5, 5, 5415, 5962], [5, 5, 5377, 5993]] as const) {
      // (the villa whose gate that is, 1.15 m inside it)
      const villas = planned(i, j).local.filter(l => l.plan?.enter && l.plan.kind === "villa"), far = villas.map(l => Math.hypot(l.plan!.frame.ox + i * 1000 - x, l.plan!.frame.oz + j * 1000 - z)), nth = far.indexOf(Math.min(...far));
      const T = await town(i, j, p => p.kind === "villa", "home", 1, nth), who = T.people[0]!, p = who.c.root.position;
      const g = T.w.rooms.doorsNear(x, z, 3).find(q => q.kind === "gate");
      if (!g) { T.end(); continue; }
      const h = T.w.rooms.doorsNear(g.x, g.z, 40).find(q => q.kind !== "gate")!, step = (g.x - g.nx * 1.15 - h.x) * h.nx + (g.z - g.nz * 1.15 - h.z) * h.nz;
      seen.push(step);
      if (step > 0.95) { T.end(); continue; }
      close++;
      const inn: [number, number] = [g.x - g.nx * 1.15, g.z - g.nz * 1.15], front: [number, number] = [g.x + g.nx * 0.95, g.z + g.nz * 0.95], leaf = (q: { x: number; z: number }) => [...T.w.rooms.doors.all].filter(e => Math.hypot(e.x - q.x, e.z - q.z) < 0.6);
      T.stand(g.x + g.nx * 6, g.z + g.nz * 6, Math.atan2(-g.nx, -g.nz));
      // (through both doorways, each seen open as they pass it)
      T.s.crowd.place(who, front[0], front[1], 0, terrain.heightAt(front[0], front[1]), "same");
      T.L.goIn(who, T.place, { fx: front[0], fz: front[1], ix: inn[0], iz: inn[1], yaw: Math.atan2(-g.nx, -g.nz) });
      const was = p.clone(), shut: string[] = [];
      let sat = false;
      T.run(60, () => {
        for (const q of [g, h]) { const a = (was.x - q.x) * q.nx + (was.z - q.z) * q.nz, b = (p.x - q.x) * q.nx + (p.z - q.z) * q.nz; if (a > 0 && b <= 0 && Math.max(0, ...leaf(q).map(e => e.at)) < 0.35) shut.push(q.kind); }
        was.copy(p);
        sat ||= who.mode === "stand" && T.w.rooms.roomAt(p.x, p.y + 0.1, p.z) !== null && !!(who.task as Task).visit;
        return sat || !!who.away;
      });
      expect(shut, `through a shut door at ${x}, ${z}`).toEqual([]);
      expect(sat, `in at ${x}, ${z}`).toBe(true);
      T.end();
    }
    expect(close, `gates a step from the door (${seen.map(q => q.toFixed(2)).join()})`).toBeGreaterThan(0);
  }, 120000);

  it("gets out past you in the doorway after one wait, not waiting over and over, and you're hardly moved", async () => {
    const H = 1 / 60;
    for (const nth of [0, 1, 2, 3]) {
      const T = await town(5, 6, p => p.kind === "villa", "home", 1, nth), who = T.people[0]!, p = who.c.root.position, B = T.w.body, C = T.s.crowd as unknown as { world: PhysicsWorld | null };
      C.world = T.world;
      who.body = T.world.addStandingCapsule(0.225, 1.75, p, { motion: "kinematic", layer: LAYER_PEOPLE });
      T.stand(T.d.x + T.d.nx * 9, T.d.z + T.d.nz * 9);
      T.enter(who);
      const v = (who.task as Task).visit!;
      for (const l of v.legs) if (l.stop) { l.stop.secs = 3; delete l.stop.seat; }
      T.run(40, () => who.mode === "stand");
      // (while they're about it, you come and stand in the door)
      const x = T.d.x - T.d.nx * 0.15, z = T.d.z - T.d.nz * 0.15;
      T.stand(x, z);
      let most = 0, by = -1, waits = 0, was = 0;
      const secs = T.run(90, () => {
        for (let k = 0; k < 3; k++) { T.s.crowd.syncBodies(H); B.step(H, 0, 0); T.world.step(H); }
        T.me.set(B.position.x, B.position.y, B.position.z);
        most = Math.max(most, Math.hypot(T.me.x - x, T.me.z - z));
        if (by < 0 && who.mode === "walk" && Math.hypot(p.x - T.d.x, p.z - T.d.z) < 1.6) by = T.s.crowd.now;
        if ((who.gave ?? 0) < was - 2) waits++;
        was = who.gave ?? 0;
        return !!who.away || (p.x - T.d.x) * T.d.nx + (p.z - T.d.z) * T.d.nz > 0.9;
      });
      expect(secs, `villa ${nth}: out at all`).toBeLessThan(80);
      expect(T.s.crowd.now - by, `villa ${nth}: held up by you, s`).toBeLessThan(16);
      expect(waits, `villa ${nth}: waits`).toBeLessThan(2);
      expect(most, `villa ${nth}: you were moved, m`).toBeLessThan(0.5);
      C.world = null;
      T.end();
    }
  }, 120000);

  it("comes out over a raised floor with their feet on it, and lets whoever you keep in there go some other way", async () => {
    // (a cafe a step up from the pavement)
    const T = await town(4, 3, p => p.kind === "apartment" && p.shops.length > 3, "cafe", 1), who = T.people[0]!, p = who.c.root.position;
    const from = T.visits.from.bind(T.visits), low = terrain.heightAt(T.door.fx, T.door.fz);
    expect(T.f0 - low, "a step up").toBeGreaterThan(0.1);
    T.visits.from = () => null;
    // nobody looking: out at once, straight from the door
    T.stand(T.d.x + T.d.nx * 9, T.d.z + T.d.nz * 9, Math.atan2(T.d.nx, T.d.nz));
    T.run(0.1);
    T.place.let = -99; T.place.inside = 1;
    T.s.crowd.park(who);
    who.task = { kind: "inside", at: T.place, door: T.door, until: 0, self: true };
    expect(T.L.comeOut(who, who.task)).toBe(true);
    let sunk = 0;
    T.run(8, () => { const inn = (p.x - T.d.x) * -T.d.nx + (p.z - T.d.z) * -T.d.nz; if (inn > 0.15) sunk = Math.max(sunk, T.f0 - p.y); return inn < -0.5; });
    expect(sunk, "under the floor, m").toBeLessThan(0.08);
    // you stand and watch the door: they're due out, and can't be seen to turn up
    T.visits.from = from;
    const f = from(T.door.ix, T.door.iz, seeded(4));
    T.visits.from = () => ({ x: T.door.ix, z: T.door.iz, y: T.f0, visit: f?.visit ?? { at: T.at, legs: [] } });
    T.stand(T.d.x + T.d.nx * 3, T.d.z + T.d.nz * 3, Math.atan2(-T.d.nx, -T.d.nz));
    T.run(0.1);
    T.place.let = -99; T.place.inside = 1;
    T.s.crowd.park(who);
    who.task = { kind: "inside", at: T.place, door: T.door, until: 0, self: true };
    expect(T.L.comeOut(who, who.task), "not before your eyes").toBe(false);
    const secs = T.run(60, () => who.task === undefined || (who.task as Task).kind !== "inside");
    expect(secs, "a while").toBeGreaterThan(15);
    expect(secs, "not for as long as you stand there").toBeLessThan(30);
    expect(T.place.inside).toBe(0);
    T.end();
  }, 60000);

  it("keeps whoever stands on a raised floor up on it while their building's let go, and after", async () => {
    // (a shop near half a metre over the street, with nothing but the street under it once it's shut)
    const T = await town(3, 3, p => Math.hypot(p.frame.ox - 807, p.frame.oz - 196) < 1.5, "shop", 2), [a, b] = T.people as [Walker, Walker];
    T.stand(T.d.x + T.d.nx * 9, T.d.z + T.d.nz * 9);
    for (const w of [a, b]) T.enter(w);
    T.run(60, () => [a, b].every(w => w.mode === "stand" && (w.task as Task).leg! > 0));
    for (const w of [a, b]) { expect((w.task as Task).visit).toBeDefined(); expect(Math.abs(w.c.root.position.y - T.f0)).toBeLessThan(0.05); w.until = T.s.crowd.now + 60; }
    T.w.rooms.clear();
    T.run(4);
    let low = 0;
    for (let k = 0; k < 40 && !T.w.rooms.list[0]?.shown; k++) await T.w.settle(1);
    T.run(4, () => { for (const w of [a, b]) { expect(w.away ?? false).toBe(false); low = Math.max(low, T.f0 - w.c.root.position.y); } });
    expect(low, "sunk into it, m").toBeLessThan(0.05);
    T.end();
  }, 60000);

  it("opens a long parade on along it as you walk by: what stays in reach never shuts, nor does anybody in there go", async () => {
    // (19 bays; the shops within four of the one you're at are open)
    const world = await PhysicsWorld.create(), t = planned(2, 3), at = t.local.findIndex(l => (l.plan?.low[l.plan.front]?.n ?? 0) === 19 && l.plan!.shops.length === 18), w = new WalkWorld(world, t, at), bodies = () => world.system.GetNumBodies();
    const d0 = w.door(), own = w.rooms.doorsNear(d0.x, d0.z, 1)[0]!.id, all = () => w.rooms.doorsNear(d0.x, d0.z, 120).filter(q => q.shop && q.id.startsWith(own.slice(0, own.lastIndexOf("_") + 1))).sort((p, q) => (p.x - q.x) * d0.nz - (p.z - q.z) * d0.nx), row = all(), T = [d0.nz, -d0.nx] as const;
    expect(row.length).toBe(18);
    const front = row.filter(q => q.nx * d0.nx + q.nz * d0.nz > 0.99), go = (k: number, along = 0) => { const q = front[k]!; w.body.teleport({ x: q.x + q.nx * 3 + T[0] * along, y: terrain.heightAt(q.x + q.nx * 3, q.z + q.nz * 3) + 0.1, z: q.z + q.nz * 3 + T[1] * along }); };
    const inside = (q: { x: number; z: number; nx: number; nz: number; y: number }) => w.rooms.roomAt(q.x - q.nx * 1.5, q.y + 0.5, q.z - q.nz * 1.5)?.kind === "shop";
    go(4); await w.settle(16);
    const key = w.rooms.list[0]!.key, visits = new Visits(w.rooms, () => true, () => 0), g = front[7]!, v = visits.visit(g.x - g.nx * 1.15, g.z - g.nz * 1.15, "shop", seeded(3))!;
    expect(front.filter(inside).length, "open to begin with").toBeGreaterThan(5);
    expect(v, "somebody in a shop further on").toBeTruthy();
    const stop = v.legs.find(l => l.stop)!, steady = bodies();
    // the door you leave open behind you stays so
    const leaf = [...w.rooms.doors.all].find(q => q.outer && Math.hypot(q.x - g.x, q.z - g.z) < 0.1)!;
    let shut = 0, frames = 0, gone = 0;
    for (let k = 4; k < 11; k++) for (let e = 0; e < 8; e++) {
      const n = front[k + 1]!, q = front[k]!, L = Math.hypot(n.x - q.x, n.z - q.z);
      go(k, L * e / 8 * Math.sign((n.x - q.x) * T[0] + (n.z - q.z) * T[1]));
      for (let r = 0; r < 4; r++) {
        w.rooms.doors.open(leaf, null, 5);
        w.step(0, 0, 3); await new Promise(o => setTimeout(o, 0));
        frames++;
        if (!w.rooms.storeyAt(key, 0)) shut++;
        if (!visits.there(v, stop.x, stop.z)) gone++;
      }
      expect(w.rooms.doors.all.has(leaf), "the same door all along").toBe(true);
    }
    expect(shut, `of ${frames} looks, shut`).toBe(0);
    expect(gone, "the shop with somebody in it, not there").toBe(0);
    expect(leaf.at, "and open still").toBe(1);
    await w.settle(6);
    expect(inside(front[11]!) && inside(front[13]!), "the ones ahead are open by now").toBe(true);
    expect(inside(front[1]!), "and those far behind aren't").toBe(false);
    // (whoever was in one of those: it isn't there for them, so they're out of sight, and don't drop to the street's level)
    const old = front[1]!;
    expect(visits.there(v, old.x - old.nx * 1.5, old.z - old.nz * 1.5)).toBe(false);
    expect(bodies(), "nothing left behind in the physics").toBeLessThan(steady + 12);
    w.dispose(); world.dispose();
  }, 60000);

  it("gets a party of two or three through a doorway you stand in with one nudge between them, none of them waiting for long", async () => {
    const H = 1 / 60;
    for (const [n, off] of [[2, 0], [3, 0], [3, 0.35]] as const) {
      const T = await town(9, 6, p => p.kind === "baqala", "baqala", n), P = T.people.slice(0, n), B = T.w.body, C = T.s.crowd as unknown as { world: PhysicsWorld | null }, L = life(T);
      C.world = T.world;
      const x = T.d.x - T.d.nx * 0.1, z = T.d.z - T.d.nz * 0.1, tx = T.d.nz, tz = -T.d.nx;
      T.stand(x, z);
      T.run(1, () => { for (let k = 0; k < 3; k++) { B.step(H, 0, 0); T.world.step(H); } });
      P.forEach((w, k) => {
        const px = T.d.x + T.d.nx * (1.6 + 0.75 * k) + tx * off, pz = T.d.z + T.d.nz * (1.6 + 0.75 * k) + tz * off;
        w.body = T.world.addStandingCapsule(0.225, 1.75, w.c.root.position, { motion: "kinematic", layer: LAYER_PEOPLE });
        T.s.crowd.place(w, px, pz, 0, terrain.heightAt(px, pz), "same");
        w.party = 7;
      });
      L.parties.set(7, { id: 7, who: [...P], turnAt: 0 });
      P.forEach((w, k) => (T.L.goIn as (w: Walker, p: Place, d: Door, stage?: string) => void)(w, T.place, T.door, k ? "in" : undefined));
      const held = P.map(() => 0), inn = P.map(() => -1), was = T.s.crowd.now;
      let most = 0;
      T.run(60, () => {
        for (let k = 0; k < 3; k++) { T.s.crowd.syncBodies(H); B.step(H, 0, 0); T.world.step(H); }
        T.me.set(B.position.x, B.position.y, B.position.z);
        most = Math.max(most, Math.hypot(T.me.x - x, T.me.z - z));
        P.forEach((w, k) => { const p = w.c.root.position; if (inn[k]! < 0 && w.mode === "walk" && w.v < 0.08) held[k]! += 0.05; if (inn[k]! < 0 && (p.x - T.d.x) * -T.d.nx + (p.z - T.d.z) * -T.d.nz > 0.8) inn[k] = T.s.crowd.now; });
        return inn.every(q => q > 0);
      });
      expect(inn.every(q => q > 0), `${n} at ${off}: all in`).toBe(true);
      expect(most, `${n} at ${off}: you were moved, m`).toBeLessThan(0.5);
      P.forEach((_, k) => { expect(held[k]!, `${n} at ${off}: #${k} stood waiting, s`).toBeLessThan(7.5); expect(inn[k]! - was, `${n} at ${off}: #${k} in after, s`).toBeLessThan(20); });
      C.world = null;
      T.end();
    }
  }, 120000);

  // ---- a party at a door: who has the step, who follows whom ----

  /** a party of the town's people at the door's place, whoever leads first; and put somebody down out of the way */
  const party = (T: Town, who: Walker[], id: number) => { for (const w of who) w.party = id; const p: { id: number; who: Walker[]; turnAt: number; been?: Set<Walker> } = { id, who: [...who], turnAt: 0 }; life(T).parties.set(id, p); return p; };
  const outside = (T: Town, w: Walker, out: number, side: number) => { const x = T.door.fx + T.d.nx * out + T.d.nz * side, z = T.door.fz + T.d.nz * out - T.d.nx * side; T.s.crowd.place(w, x, z, 0, terrain.heightAt(x, z), "same"); };
  const within_ = (T: Town, w: Walker, kind: "inside" | "with", until = 1e9) => { T.s.crowd.park(w); T.place.inside++; w.task = { kind, stage: kind === "with" ? "inside" : undefined, at: T.place, door: T.door, until, self: true }; };
  const step = (T: Town, w: Walker) => (w.away ? 9 : apart(w, { x: T.door.fx, z: T.door.fz }));

  it("doesn't leave two of them on a doorstep waiting for each other", async () => {
    // (two of one party, and one each of two)
    for (const two of [false, true]) {
      const T = await town(9, 6, p => p.kind === "baqala", "baqala", 4), [a, b, c, d] = T.people as [Walker, Walker, Walker, Walker];
      T.stand(T.d.x + T.d.nx * 14, T.d.z + T.d.nz * 14);
      within_(T, a, "inside"); within_(T, d, "inside");
      if (two) { party(T, [a, b], 1); party(T, [d, c], 2); } else party(T, [a, b, c], 1);
      for (const [w, side] of [[b, 0.45], [c, -0.45]] as const) { outside(T, w, 0, side); w.task = { kind: "with", stage: "by", until: 0 }; T.s.crowd.stay(w, 2); }
      const secs = T.run(40, () => [b, c].every(w => w.away || !!(w.task as Task).visit));
      expect(secs, two ? "of two parties: both in after, s" : "of one: both in after, s").toBeLessThan(15);
      T.end();
    }
  }, 60000);

  it("has whoever waits outside do it beside the step, never on it, and the rest come out past them", async () => {
    const T = await town(9, 6, p => p.kind === "baqala", "baqala", 3), [a, b, c] = T.people as [Walker, Walker, Walker], L = T.L as unknown as { arrived(w: Walker): void; way(ax: number, az: number, bx: number, bz: number): boolean };
    T.stand(T.d.x + T.d.nx * 14, T.d.z + T.d.nz * 14, Math.atan2(T.d.nx, T.d.nz));
    // (straight from the door, not from a room at the back)
    T.visits.from = () => null;
    party(T, [a, b, c], 1);
    // whoever leads is out, and one more; the third's in there still
    within_(T, c, "with"); within_(T, b, "with");
    outside(T, a, 0, 0); a.task = { kind: "door", out: true, at: T.place, door: T.door, until: 0 }; L.arrived(a);
    T.run(0.5);
    expect((a.task as Task).for, "waiting for them").toBe(true);
    outside(T, b, 0, 0); b.task = { kind: "with", stage: "out", out: true, at: T.place, door: T.door, until: 0 }; L.arrived(b);
    const secs = T.run(20, () => !c.away && step(T, c) > 0.5 && (c.task as Task).stage === "by");
    expect(secs, "the last of them out, s").toBeLessThan(9);
    T.end();
  }, 60000);

  it("gets whoever's out before their leader off the step, though they've stopped just short of it with no straight way aside", async () => {
    const T = await town(9, 6, p => p.kind === "baqala", "baqala", 3), [a, b, c] = T.people as [Walker, Walker, Walker], L = T.L as unknown as { comeOut(w: Walker, t: Task): boolean; way(ax: number, az: number, bx: number, bz: number): boolean };
    T.stand(T.d.x + T.d.nx * 14, T.d.z + T.d.nz * 14, Math.atan2(T.d.nx, T.d.nz));
    T.visits.from = () => null;
    // (from anywhere on it but the very middle: the walls of the doorway are too near)
    const way = L.way.bind(T.L);
    L.way = (ax, az, bx, bz) => ((ax === T.door.fx && az === T.door.fz) || Math.hypot(ax - T.door.fx, az - T.door.fz) > 0.5) && way(ax, az, bx, bz);
    const p = party(T, [a, b, c], 1);
    within_(T, a, "inside"); within_(T, b, "with");
    outside(T, c, 6, 0); c.task = { kind: "with", stage: "by", until: 0 }; T.s.crowd.stay(c, 90);
    p.been = new Set([b, c]);
    expect(L.comeOut(b, b.task as Task)).toBe(true);
    T.run(10, () => (b.task as Task).stage === "by");
    expect(step(T, b)).toBeLessThan(0.3);
    expect(T.run(20, () => step(T, b) > 0.95), "off the step after, s").toBeLessThan(5);
    expect(b.away ?? false, "and not by going in again").toBe(false);
    a.task = { ...a.task as Task, until: 0 };
    expect(T.run(20, () => !a.away), "and he comes out, s").toBeLessThan(5);
    T.end();
  }, 60000);

  it("loses nobody in there when whoever leads them goes another way", async () => {
    const T = await town(9, 6, p => p.kind === "baqala", "baqala", 3), [a, b, c] = T.people as [Walker, Walker, Walker], L = T.L as unknown as { leaveParty(w: Walker, on: boolean): void };
    T.stand(T.d.x + T.d.nx * 14, T.d.z + T.d.nz * 14, Math.atan2(T.d.nx, T.d.nz));
    party(T, [a, b, c], 1);
    for (const w of [b, c]) within_(T, w, "with", 0);
    a.task = undefined; T.s.crowd.park(a);
    L.leaveParty(a, false);
    expect(life(T).parties.size).toBe(0);
    for (const w of [b, c]) { expect(w.party).toBe(0); expect((w.task as Task).kind, "in there by themselves").toBe("inside"); }
    expect(T.run(60, () => T.place.inside === 0), "both out, s").toBeLessThan(40);
    T.end();
  }, 60000);

  it("has them in after whoever leads them again, the next time he goes in there", async () => {
    const T = await town(9, 6, p => p.kind === "baqala", "baqala", 3), [a, b, c] = T.people as [Walker, Walker, Walker];
    T.stand(T.d.x + T.d.nx * 14, T.d.z + T.d.nz * 14, Math.atan2(T.d.nx, T.d.nz));
    T.visits.from = () => null;
    party(T, [a, b, c], 2);
    // out, the friends first
    within_(T, a, "inside"); for (const w of [b, c]) within_(T, w, "with");
    const L = T.L as unknown as { comeOut(w: Walker, t: Task): boolean }, out = (w: Walker) => !w.away && !["in", "out", "door"].includes((w.task as Task | undefined)?.stage ?? "") && (w.task as Task | undefined)?.kind !== "door";
    for (const w of [b, c]) { expect(L.comeOut(w, w.task as Task)).toBe(true); T.run(12, () => out(w) && step(T, w) > 0.95); }
    expect(L.comeOut(a, a.task as Task)).toBe(true);
    T.run(12, () => out(a));
    T.run(3);
    expect([b, c].every(w => w.party === 2), "together still").toBe(true);
    // and in there again: they go in with him
    outside(T, a, 0.2, 0);
    T.L.goIn(a, T.place, T.door);
    const inn = new Set<Walker>();
    const secs = T.run(60, () => { for (const w of [b, c]) if (w.away || (w.task as Task | undefined)?.visit) inn.add(w); return inn.size === 2; });
    expect(inn.size, "friends in after him").toBe(2);
    expect(secs, "s").toBeLessThan(30);
    T.end();
  }, 120000);

  it("lets a friend who's been in there go their own way from the street, not back to the door", async () => {
    const T = await town(9, 6, p => p.kind === "baqala", "baqala", 2), [a, b] = T.people as [Walker, Walker], L = T.L as unknown as { comeOut(w: Walker, t: Task): boolean; leaveParty(w: Walker, on: boolean): void };
    T.stand(T.d.x + T.d.nx * 14, T.d.z + T.d.nz * 14, Math.atan2(T.d.nx, T.d.nz));
    T.visits.from = () => null;
    // (they've been in after him, once: out, they wait by the door for him)
    party(T, [a, b], 3).been = new Set([b]);
    // both out by the door, the friend first
    within_(T, a, "inside"); within_(T, b, "with");
    expect(L.comeOut(b, b.task as Task)).toBe(true);
    T.run(12, () => (b.task as Task).stage === "by" && step(T, b) > 0.95);
    expect(L.comeOut(a, a.task as Task)).toBe(true);
    T.run(12, () => !a.away && !a.ghost);
    expect([b.party, (b.task as Task).kind, (b.task as Task).stage], "out, and with him still").toEqual([3, "with", "by"]);
    // a way off along the street, and no longer with him
    outside(T, b, 7, 1.5);
    L.leaveParty(b, true);
    expect(b.party).toBe(0);
    expect((b.task as Task | undefined)?.kind, "no door to go on through").not.toBe("door");
    let back = 0;
    T.run(8, () => { if (b.ghost || (b.task as Task | undefined)?.kind === "door") back++; });
    expect(back, "looks at them making for the door again").toBe(0);
    expect(T.place.inside).toBe(0);
    T.end();
  }, 60000);

  it("stops whoever's walking beside their leader when he's held up at a door, and has them in after him: not round and round and off alone", async () => {
    const T = await town(9, 6, p => p.kind === "baqala", "baqala", 2), [a, b] = T.people as [Walker, Walker], tx = T.d.nz, tz = -T.d.nx;
    // (you in the doorway: whoever leads waits on the step for you)
    T.stand(T.d.x - T.d.nx * 0.1, T.d.z - T.d.nz * 0.1);
    party(T, [a, b], 4);
    outside(T, a, 0.3, 0);
    T.L.goIn(a, T.place, T.door);
    expect((a.task as Task).kind).toBe("door");
    // the friend as they were a moment before, keeping up beside him: after a point ahead of his side that nobody gets to
    outside(T, b, 1.6, 0.9);
    b.task = { kind: "with", stage: "by", until: 0 };
    const q = b.c.root.position;
    T.s.crowd.go(b, [[q.x + tx * 1.4, q.z + tz * 1.4]], -1);
    let turned = 0, yaw = b.heading, inn = false;
    const secs = T.run(40, () => { turned += Math.abs(Math.atan2(Math.sin(b.heading - yaw), Math.cos(b.heading - yaw))); yaw = b.heading; if (b.party !== 4) return true; inn = !!b.away || !!(b.task as Task | undefined)?.visit; return inn; });
    expect(b.party, "with him still").toBe(4);
    expect(inn, "and in after him").toBe(true);
    expect(secs, "s").toBeLessThan(30);
    expect(turned / (2 * Math.PI), "turns on the way").toBeLessThan(1.5);
    T.end();
  }, 60000);

  it("brings whoever was on the stairs down to the floor again when their block's let go under them and opened a moment later", async () => {
    const T = await town(4, 3, p => p.kind === "apartment" && !p.shops.length && !!p.core && p.levels > 2, "home", 1), who = T.people[0]!, p = who.c.root.position;
    // (you by the door, so it's this block that opens again, looking away from it, and clear of the spot at the foot of its porch that whoever comes out is given: they come from the half landing, two metres up)
    T.stand(T.d.x + T.d.nx * 4, T.d.z + T.d.nz * 4, Math.atan2(T.d.nx, T.d.nz));
    const key = T.w.rooms.list[0]!.key, over = () => p.y - (T.w.probe.groundY(p.x, p.y + 0.3, p.z, 6) ?? T.f0);
    for (const shut of [2, 2.5, 3]) {
      T.s.crowd.park(who); who.task = { kind: "inside", at: T.place, door: T.door, until: 0, self: true }; T.place.inside = 1; T.place.let = -99;
      expect(T.L.comeOut(who, who.task), `shut ${shut} s: on their way down`).toBe(true);
      expect(p.y - T.f0, "from up the stairs").toBeGreaterThan(1.5);
      // let go as they set off, and they keep their height; open again before they're at the foot of the flight
      T.w.rooms.clear();
      T.run(shut);
      expect(who.away ?? false, `shut ${shut} s: there still`).toBe(false);
      for (let k = 0; k < 40 && !T.w.rooms.list[0]?.shown; k++) await T.w.settle(1);
      expect(T.w.rooms.storeyAt(key, 0), "open again").not.toBeNull();
      T.run(1);
      let high = 0, low = 9;
      T.run(40, () => { if (who.away) return true; high = Math.max(high, over()); low = Math.min(low, Math.hypot(p.x - T.door.ix, p.z - T.door.iz)); return low < 0.6; });
      expect(high, `shut ${shut} s: over the floor under them, m`).toBeLessThan(0.5);
      expect(low, `shut ${shut} s: down at the street door`).toBeLessThan(0.6);
      expect(p.y - T.f0).toBeLessThan(0.2);
    }
    T.end();
  }, 120000);
});

describe("at prayer in a mosque", () => {
  it("puts every kind of shoe between two boards of the rack, and never one pair into the next", () => {
    for (const lite of [false, true]) {
      const b = readFileSync(`public/assets/characters/people/people${lite ? "-lite" : ""}.bin`), blank = new THREE.Texture();
      const kit = PeopleKit.read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, { colour: blank, normal: blank, mask: blank }), all = shoesIn(kit.names);
      expect(all.length).toBeGreaterThan(lite ? 0 : 4);
      for (const n of all) {
        const g = pairOf(kit, n)!; g.computeBoundingBox(); const q = g.boundingBox!;
        expect(q.min.y, n).toBeCloseTo(0, 5); expect(q.max.x - q.min.x, n).toBeLessThan(0.255); expect(q.max.z - q.min.z, n).toBeLessThan(0.34);
        expect(q.max.y, n).toBeLessThan(RACK.room - 0.02);
      }
    }
  });
  type Stop = NonNullable<Visit["legs"][number]["stop"]> & { x: number; z: number };
  const prays = (v: Visit): Stop => { const l = v.legs.find(l => l.stop?.pray)!; return { ...l.stop!, x: l.x, z: l.z }; };
  /** does a way go over the carpet just before somebody at prayer? (m clear of him to the side, and how far before him) */
  const crosses = (way: readonly { x: number; z: number }[], q: { x: number; z: number; yaw: number }): boolean => {
    const s = Math.sin(q.yaw), c = Math.cos(q.yaw);
    for (let k = 1; k < way.length; k++) { const a = way[k - 1]!, b = way[k]!, n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1) + 1; for (let i = 0; i <= n; i++) { const x = a.x + (b.x - a.x) * i / n - q.x, z = a.z + (b.z - a.z) * i / n - q.z, on = x * s + z * c; if (on > 0 && on < 1.1 && Math.abs(x * c - z * s) < 0.3) return true; } }
    return false;
  };

  it("fills straight rows on the carpet's lines from the middle, whoever leads alone before them, nobody on or by the minbar, and nobody crosses in front", async () => {
    for (const nth of [0, 1, 2]) {
      const T = await town(9, 6, p => p.kind === "mosque", "mosque", 1, nth).catch(() => null);
      if (!T) continue;
      const here = { x: T.door.ix, z: T.door.iz }, all = T.st.spots.filter(q => q.kind === "prayer"), at: Stop[] = [], n = Math.min(60, all.length - 1);
      const s = Math.sin(all[0]!.yaw), c = Math.cos(all[0]!.yaw), depth = (q: { x: number; z: number }) => q.x * s + q.z * c, side = (q: { x: number; z: number }) => q.x * c - q.z * s;
      for (let k = 0; k < n; k++) {
        const v = T.visits.visit(here.x, here.z, "mosque", seeded(k + 9), { secs: 300 });
        if (!v) break;
        const shoes = v.legs.filter(l => l.stop?.shoes).map(l => l.stop!.shoes);
        expect(shoes, "out of his shoes going in, and into them going out").toEqual(["off", "on"]);
        const p = prays(v), i = v.legs.findIndex(l => l.stop?.pray), way = [here, ...v.legs.slice(0, i + 1)];
        // (shoes off before he's on the carpet)
        const off = v.legs.findIndex(l => l.stop?.shoes === "off");
        expect(off).toBeLessThan(i);
        expect(T.w.rooms.roomAt(v.legs[off]!.x, T.f0 + 0.1, v.legs[off]!.z)?.kind, "by the door").toBe("vestibule");
        for (const q of at) expect(crosses(way, q), `man ${k} goes across in front of somebody`).toBe(false);
        at.push(p);
      }
      expect(at.length, "a good few").toBeGreaterThan(Math.min(24, n - 1));
      for (const p of at) expect(Math.abs(Math.atan2(Math.sin(p.yaw - all[0]!.yaw), Math.cos(p.yaw - all[0]!.yaw))), "all to Mecca").toBeLessThan(1e-3);
      // whoever leads: by himself, a row ahead
      const lead = at[0]!, rows = new Map<number, number[]>();
      for (const p of at.slice(1)) { const d = (depth(lead) - depth(p)) / 1.2, r = Math.round(d); expect(Math.abs(d - r) * 1.2, "on the line").toBeLessThan(0.02); expect(r).toBeGreaterThan(0); rows.set(r, [...(rows.get(r) ?? []), side(p) - side(lead)]); }
      const nums = [...rows.keys()].sort((a, b) => a - b);
      expect(nums[0]).toBe(1);
      for (const [k, r] of nums.entries()) {
        const have = rows.get(r)!, room = all.filter(q => Math.round((depth(lead) - depth(q)) / 1.2) === r).length;
        // (the row before's full)
        if (k < nums.length - 1) expect(have.length, `row ${r}`).toBeGreaterThanOrEqual(room - 1);
        for (const x of have) expect(Math.abs(x / 0.6 - Math.round(x / 0.6)) * 0.6, "a niche each").toBeLessThan(0.02);
        // (from the middle out)
        const off = have.map(Math.abs);
        for (let q = 1; q < off.length; q++) expect(off[q]!).toBeGreaterThan(off[q - 1]! - 0.02);
      }
      // nobody in, on or against anything that stands there
      const B = T.st.things, C = T.st.boxes;
      for (const p of at) for (const b of [B, C]) for (let q = 0; q < b.length; q += 7) {
        if (b[q + 1]! - b[q + 4]! > T.f0 + 1.8) continue;
        const cs = Math.cos(b[q + 6]!), sn = Math.sin(b[q + 6]!), dx = p.x - b[q]!, dz = p.z - b[q + 2]!, u = Math.max(0, Math.abs(dx * cs - dz * sn) - b[q + 3]!), w = Math.max(0, Math.abs(dx * sn + dz * cs) - b[q + 5]!);
        expect(Math.hypot(u, w), "clear of the minbar, the walls, the columns").toBeGreaterThan(0.27);
      }
      T.end();
    }
  }, 60000);

  it("goes out behind whoever's still praying, or waits; and lets nobody in once it's full", async () => {
    const T = await town(9, 6, p => p.kind === "mosque", "mosque", 1), here = { x: T.door.ix, z: T.door.iz }, vs: Visit[] = [];
    for (let k = 0; k < 400; k++) { const v = T.visits.visit(here.x, here.z, "mosque", seeded(k), { secs: 300 }); if (!v) break; vs.push(v); }
    expect(vs.length).toBeGreaterThan(20);
    expect(T.visits.visit(here.x, here.z, "mosque", seeded(3), { secs: 300 }), "full").toBeNull();
    const still = [...vs];
    let went = 0, waited = 0;
    // (they're done in any order at all: each goes when he can)
    const rnd = seeded(4);
    for (let round = 0; round < 60 && still.length; round++) for (const v of [...still].sort(() => rnd() - 0.5)) {
      const i = v.legs.findIndex(l => l.stop?.pray);
      if (!T.visits.leave(v, i + 1)) { waited++; continue; }
      still.splice(still.indexOf(v), 1); went++;
      for (const o of still) expect(crosses(v.legs.slice(i), prays(o)), "across in front of him").toBe(false);
      expect(v.legs.slice(i).filter(l => l.stop?.shoes === "on")).toHaveLength(1);
      const e = v.legs[v.legs.length - 1]!; expect(Math.hypot(e.x - here.x, e.z - here.z)).toBeLessThan(0.8);
    }
    expect(waited).toBeGreaterThan(0);
    expect(went).toBe(vs.length);
    T.end();
  }, 60000);

  it("has them barefoot on the carpet and never out in the street, their shoes on the rack meanwhile, still and with nothing in hand in the rows", async () => {
    const T = await town(9, 6, p => p.kind === "mosque", "mosque", 7), men = T.people.slice(0, 7), racked = new Map<Walker, { x: number; y: number; z: number }>();
    const life = T.s.life as unknown as { probes: { shoes?: (w: Walker, at: { x: number; y: number; z: number } | null) => void }; amen(): number };
    life.probes.shoes = (w, at) => { if (at) racked.set(w, at); else racked.delete(w); };
    life.amen = () => 25;
    T.stand(T.d.x + T.d.nx * 9, T.d.z + T.d.nz * 9);
    let most = 0, prayed = new Set<Walker>();
    for (const m of men) { Object.assign(m.c.params, { sex: "male" }); m.carry = "bag"; T.enter(m); T.run(2.5, () => { watch(); }); }
    function watch(): void {
      let n = 0;
      for (const m of men) {
        const p = m.c.root.position, r = m.away ? null : T.w.rooms.roomAt(p.x, p.y + 0.1, p.z)?.kind;
        // (the arch between the two is anybody's)
        if (r === "prayer") expect(m.c.barefoot, "on the carpet").toBe(true);
        if (!r) expect(m.c.barefoot, "outside").toBe(false);
        expect(racked.has(m), "his shoes on the rack while they're off").toBe(m.c.barefoot);
        if (m.quiet === "prayer") { n++; prayed.add(m); expect(m.carry ?? null).toBeNull(); expect(m.fidget).toBe(0); }
      }
      most = Math.max(most, n);
    }
    T.run(260, () => { watch(); return men.every(m => m.away || !(m.task as Task | undefined)?.visit); });
    expect(prayed.size, "all of them").toBe(7);
    expect(most, "together").toBeGreaterThan(3);
    expect(racked.size, "every pair back on its feet").toBe(0);
    T.end();
  }, 60000);
});
