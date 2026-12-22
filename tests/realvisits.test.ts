import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LAYER_PEOPLE, PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { FootMap } from "../src/playground/crowd/footmap";
import type { Visit } from "../src/playground/crowd/indoors";
import type { Task } from "../src/playground/crowd/CityLife";
import { Visits } from "../src/world/real/interiors/visits";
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
      const stops = v.legs.filter(l => l.stop);
      if (kinds.length) expect(stops.length).toBeGreaterThan(0); else expect(v.gone).toBe(true);
      for (const l of stops) {
        // (nobody else is sent to the same place meanwhile)
        const at = l.stop!.seat ?? [l.x, l.z], key = at.map(q => q.toFixed(2)).join();
        expect(seen.has(key), key).toBe(false);
        seen.add(key);
        const s = w.rooms.spotsNear(at[0]!, at[1]!, 0.75)[0];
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
      if (sex === "female") expect(v, "a woman among the men").toBeUndefined();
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
  const ground = (x: number, z: number, y: number, down: number) => { const g = probe!.groundY(x, y, z, down); return g === null ? null : { y: g, normal: up }; };
  s = street(n, { foot, floor: (x, z) => terrain.heightAt(x, z), ground, indoors: visits, sense: (from, dir, far) => { const l = probe!.cast(from, dir, far); return l === null ? null : { point: from.clone().addScaledVector(dir, l), normal: up, distance: l }; } }, 3, me);
  s.crowd.ground = ground;
  s.life.add([], [{ kind: "enter", what, x: d.x + d.nx * 0.3, y: f0, z: d.z + d.nz * 0.3, heading: Math.atan2(-d.nx, -d.nz), r: 1, room: 30 }] as never, []);
  s.step(0.05, 17);
  const L = s.life as unknown as { places: Map<number, Place[]>; doorOf(p: Place): Door; goIn(w: Walker, p: Place, d: Door): void; inside(w: Walker, t: unknown): void; comeOut(w: Walker, t: unknown): boolean; onward(w: Walker, t: unknown): void; update: unknown };
  const place = [...L.places.values()].flat().find(p => p.h.kind === "enter")!, door = L.doorOf(place), st = w.rooms.storeyOfDoor(w.rooms.doorsNear(d.x, d.z, 1)[0]!.id)!;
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
  return { world, w, s, L, visits, place, door, d, st, f0, stand, run, enter, me, people: s.crowd.people, end: () => { w.dispose(); world.dispose(); } };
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
      const row = spots[Math.floor(k * spots.length / 6)]!, far = spots.filter(q => Math.hypot(q.x - row.x, q.z - row.z) > 5 && T.visits.clear({ at: T.st, legs: [] }, T.f0, row.x, row.z, q.x, q.z))[k * 3];
      if (!far) continue;
      met++;
      for (const [who, from, to] of [[a, row, far], [b, far, row]] as const) {
        T.s.crowd.place(who, from.x, from.z, 0, T.f0, "same");
        who.task = { kind: "door", at: T.place, door: T.door, until: 0, leg: 0, visit: { at: T.st, legs: [{ x: to.x, z: to.z }, { x: to.x, z: to.z, stop: { yaw: 0, secs: 60 } }] } };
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
    const life = T.s.life as unknown as { before(x: number, y: number, z: number): boolean }, L = Math.hypot(c[0] - c[2], c[1] - c[3]), back = [(c[0] - c[2]) / L, (c[1] - c[3]) / L] as const, v: Visit = { at: T.st, legs: [] };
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
      const v: Visit = { at: T.st, legs: [{ x: q.x, z: q.z }] };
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
});
