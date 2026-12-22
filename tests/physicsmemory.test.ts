import { beforeAll, describe, expect, it } from "vitest";
import { PhysicsWorld, type Body } from "../src/engine/physics/PhysicsWorld";
import { driveSpec } from "../src/engine/vehicle/specs";
import { StaticProbe } from "../src/engine/vehicle/probe";
import { Vehicle } from "../src/engine/vehicle/Vehicle";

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
});
