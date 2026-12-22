import { beforeAll, describe, expect, it } from "vitest";
import { PhysicsWorld, type Body } from "../src/engine/physics/PhysicsWorld";
import { driveSpec } from "../src/engine/vehicle/specs";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { Vehicle } from "../src/engine/vehicle/Vehicle";
import { drawArrays, HOME } from "../src/world/real/blocks/draw";
import { TILE } from "../src/world/real/geo";
import { patchSolids, PhysicsStream } from "../src/world/real/physicsStream";
import { env, planned, WalkWorld } from "./helpers/rooms";

/**
 * The physics' memory (a heap of a fixed size, the whole game's in it) comes back when what was in it
 * is taken out: a city streams through it all the time, so anything kept fills it in the end, and
 * then every new body fails and the game stops.
 */
describe("the physics' memory comes back", () => {
  let w: PhysicsWorld;
  beforeAll(async () => { w = await PhysicsWorld.create(); w.addBox({ x: 400, y: 2, z: 400 }, { x: 0, y: -1, z: 0 }); });
  const free = () => (w.J.JoltInterface.prototype as unknown as { sGetFreeMemory(): number }).sGetFreeMemory();

  const N = 65, field = new Float32Array(N * N).map((_, i) => Math.sin(i * 0.37) * 0.4);
  const boxes = Array.from({ length: 300 }, (_, i) => ({ size: { x: 3, y: 6, z: 4 }, pos: { x: (i % 20) * 9, y: 3, z: Math.floor(i / 20) * 9 }, yaw: i * 0.1 }));
  const tris = Array.from({ length: 400 }, (_, i) => { const x = (i % 20) * 2, z = Math.floor(i / 20) * 2; return [x, 0, z, x, 0, z + 2, x + 2, 0.1, z]; }).flat();
  const makes: [string, () => Body][] = [
    ["a height field (a patch of ground)", () => w.addHeightField(field, N, 0, 0, 2)],
    ["many boxes (a street's houses)", () => w.addBoxes(boxes)],
    ["a mesh (a road, a bridge)", () => w.addMesh(tris)],
    ["a box", () => w.addBox({ x: 2, y: 2, z: 2 }, { x: 0, y: 5, z: 0 })],
    ["a standing capsule", () => w.addStandingCapsule(0.3, 1.8, { x: 0, y: 5, z: 0 })],
  ];
  for (const [name, make] of makes) it(name, () => {
    const once = (n: number) => { for (let i = 0; i < n; i++) { const b = make(); if (i % 10 === 0) w.step(1 / 60); w.remove(b); } w.step(1 / 60); };
    const b = make();
    // (held by its body and nobody else)
    expect((b.GetShape() as unknown as { GetRefCount(): number }).GetRefCount()).toBe(1);
    w.remove(b);
    once(20);
    const before = free();
    once(200);
    expect(before - free(), "bytes not given back by 200 of them").toBeLessThan(4096);
  });

  it("a car driven off in and let go of, and the room asked for beside it", () => {
    const probe = new StaticProbe(w), P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0, w: 1 };
    const once = (n: number) => {
      for (let i = 0; i < n; i++) {
        const car = new Vehicle(w, driveSpec("lc300"), { x: 0, y: 0.4, z: 0 }, 0);
        for (let k = 0; k < 6; k++) { car.input({ forward: 1, right: 0, brake: 0, handBrake: 0 }); w.step(1 / 60); }
        car.read(P, Q);
        probe.boxHits({ x: 3, y: 1, z: 0 }, 0.6, 1.5, 0.6, 0);
        car.dispose();
      }
      w.step(1 / 60);
    };
    once(10);
    const before = free();
    once(40);
    // (a car's settings leave a little behind: under 2 KB each time one's got into)
    expect((before - free()) / 40, "bytes a car").toBeLessThan(2048);
    probe.dispose();
  });

  it("a house opened and shut, its walls taken out of the street's and put back, its rooms and furniture in and out", async () => {
    const t = planned(9, 6), at = t.local.findIndex((l, k) => k > 60 && l.plan?.enter && l.plan.kind === "villa" && !!l.plan.core), h = new WalkWorld(w, t, at), rooms = h.rooms, far = { x: h.body.position.x + 400, y: 0, z: h.body.position.z };
    const once = async (): Promise<number> => {
      for (let k = 0; k < 60 && !rooms.stats.open; k++) { rooms.update(1 / 60, h.body.position, { x: 0, z: 1 }, true, 0); await new Promise(r => setTimeout(r, 0)); }
      const n = rooms.stats.open;
      for (let k = 0; k < 40 && rooms.stats.open; k++) { rooms.update(1 / 60, far, { x: 0, z: 1 }, true, 0); await new Promise(r => setTimeout(r, 0)); }
      return n;
    };
    for (let k = 0; k < 4; k++) expect(await once(), "opened").toBe(1);
    expect(rooms.stats.open).toBe(0);
    w.step(1 / 60);
    const before = free();
    for (let k = 0; k < 20; k++) await once();
    w.step(1 / 60);
    expect((before - free()) / 20, "bytes a visit").toBeLessThan(256);
    h.dispose();
  }, 60000);

  it("a building opened on a patch of the streamed city: only the body it's in is made again, and nothing's left behind", () => {
    const t = planned(9, 6), a = drawArrays(t.tile, t.bt, env, 0), solids = patchSolids(9, 6, a.boxes, a.tris, a.boxOf, a.triOf), open = new Set<number>(), row = a.homes.length / HOME.SIZE >> 1, id = a.homes[row * HOME.SIZE + HOME.index]! + 1, x = a.homes[row * HOME.SIZE + HOME.x]!, z = a.homes[row * HOME.SIZE + HOME.z]!;
    let boxes = 0;
    const tap = { addHeightField: () => w.addBox({ x: 1, y: 1, z: 1 }, { x: 0, y: -900, z: 0 }), addMesh: (m: ArrayLike<number>) => w.addMesh(m), addBoxes: (l: never[]) => { boxes += l.length; return w.addBoxes(l); }, remove: (b: never) => w.remove(b) };
    const stream = new PhysicsStream(tap as never, 150, 260), src = { fine: () => ({ i: 9, j: 6, cells: 512, apron: 0, heights: new Float32Array(513 * 513) }), decks: () => null, solids: (i: number, j: number) => (i === 9 && j === 6 ? solids : null), opened: () => open };
    for (let k = 0; k < 40; k++) stream.update([{ x, z }], src as never, () => true);
    const patch = solids[(Math.min(3, Math.floor((z - 6 * TILE) / 250))) * 4 + Math.min(3, Math.floor((x - 9 * TILE) / 250))]!.boxes.length / 7;
    const swing = (): void => { open.add(id); stream.refresh(src as never, x, z, 5); open.delete(id); stream.refresh(src as never, x, z, 5); };
    boxes = 0;
    swing();
    expect(boxes, `of the ${patch} on the patch`).toBeGreaterThan(0);
    expect(boxes / 2).toBeLessThan(patch / 4);
    for (let k = 0; k < 10; k++) swing();
    w.step(1 / 60);
    const before = free();
    for (let k = 0; k < 200; k++) swing();
    w.step(1 / 60);
    expect((before - free()) / 400, "bytes an opening").toBeLessThan(64);
    stream.clear();
  }, 60000);
});
