import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { FootMap } from "../src/playground/crowd/footmap";
import type { Visit } from "../src/playground/crowd/indoors";
import type { Task } from "../src/playground/crowd/CityLife";
import { Visits } from "../src/world/real/interiors/visits";
import { seeded, street } from "./helpers/puppets";
import { planned, WalkWorld } from "./helpers/rooms";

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
    // (from the half landing it's down the stairs first)
    if (f) { const flats = name === "a block of flats", l0 = f.visit.legs[0]!, [fx, fz] = flats ? [l0.x, l0.z] : [f.x, f.z]; expect(clear(w, fx, fz, { ...f.visit, legs: flats ? f.visit.legs.slice(1) : f.visit.legs })).toBeNull(); }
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
