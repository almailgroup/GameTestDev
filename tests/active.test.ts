import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as THREE from "three";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { ActiveRagdoll, type Reflex } from "../src/engine/ragdoll/ActiveRagdoll";
import { skeleton } from "./helpers/skeleton";

let world: PhysicsWorld;
beforeAll(async () => {
  world = await PhysicsWorld.create();
  world.addBox({ x: 200, y: 1, z: 200 }, { x: 0, y: -0.5, z: 0 });
});
afterAll(() => world.dispose());

/** a person standing at x (each test on its own patch of ground) */
const person = (x: number, y = 0, start?: Reflex) =>
  new ActiveRagdoll(world, skeleton(new THREE.Vector3(x, y, 0)), { mass: 75, facing: new THREE.Quaternion(), start });

/** Run for `secs`, noting every state it went through. */
function run(a: ActiveRagdoll, secs: number, each?: (a: ActiveRagdoll) => void): Set<Reflex> {
  const seen = new Set<Reflex>();
  for (let t = 0; t < secs; t += 1 / 60) {
    a.step(1 / 60);
    world.step(1 / 60);
    seen.add(a.state);
    each?.(a);
  }
  return seen;
}

const chest = (a: ActiveRagdoll) => a.ragdoll.where("chest", new THREE.Vector3());
const pelvisY = (a: ActiveRagdoll) => a.ragdoll.where("pelvis", new THREE.Vector3()).y;

describe("active ragdoll", () => {
  it("stands on its own: holds itself up, still, and is ready to hand back to animation", () => {
    const a = person(0);
    const h0 = pelvisY(a);
    const seen = run(a, 3);
    expect([...seen]).toEqual(["balance"]);
    expect(pelvisY(a)).toBeGreaterThan(h0 - 0.08);
    expect(a.debug.tilt).toBeLessThan(10);
    expect(a.recovered).toBe(true);
    a.dispose();
  });

  it("a shove: steps to catch itself, then stands steady again", () => {
    const a = person(6);
    a.hit({ x: 0, y: 0, z: 45 }, chest(a), 0.5);
    let most = 0;
    const seen = run(a, 4, b => { most = Math.max(most, b.steps); });
    expect(most).toBeGreaterThanOrEqual(1);
    expect(seen.has("fall")).toBe(false);
    expect(a.recovered).toBe(true);
    // it was pushed: it ends up further along than it started
    expect(a.debug.com.z).toBeGreaterThan(0.02);
    a.dispose();
  });

  it("a hard shove: falls with its arms out ahead to break the fall, then lies still", () => {
    const a = person(12);
    a.hit({ x: 0, y: 0, z: 170 }, chest(a), 0.9);
    let reached = false;
    const seen = run(a, 6, b => {
      if (b.state !== "fall") return;
      // the hands reach for the floor ahead of the chest
      const c = chest(b);
      if (b.debug.hands.length === 2 && b.debug.hands.every(h => h.z > c.z && h.y < c.y)) reached = true;
    });
    expect(seen.has("fall")).toBe(true);
    expect(seen.has("ground")).toBe(true);
    expect(reached).toBe(true);
    expect(pelvisY(a)).toBeLessThan(0.35);
    expect(a.resting).toBe(true);
    a.dispose();
  });

  it("lands face down and rolls over onto its back to get up", () => {
    const a = person(18);
    a.hit({ x: 0, y: 0, z: 200 }, chest(a), 1);
    let wasDown = false;
    run(a, 6, b => { if (b.state === "ground" && !b.ragdoll.faceUp) wasDown = true; });
    expect(wasDown).toBe(true);
    expect(a.ragdoll.faceUp).toBe(true);
    expect(a.resting).toBe(true);
    a.dispose();
  });

  it("falling from a height: flails, braces just before landing, and ends up lying there", () => {
    const a = person(24, 6, "air");
    let bracedAt = Infinity;
    const seen = run(a, 6, b => { if (b.state === "fall" && bracedAt === Infinity) bracedAt = pelvisY(b); });
    expect(seen.has("air")).toBe(true);
    // braced in the last moments before the ground (not at the top)
    expect(bracedAt).toBeLessThan(2.5);
    expect(bracedAt).toBeGreaterThan(0.6);
    expect(seen.has("ground")).toBe(true);
    expect(a.resting).toBe(true);
    a.dispose();
  });

  it("knocked out: no muscles at all, falls in a heap", () => {
    const a = person(30);
    a.knockOut();
    a.hit({ x: 0, y: 0, z: -40 }, chest(a), 0);
    const seen = run(a, 4);
    expect([...seen]).toEqual(["limp"]);
    expect(a.ragdoll.toneOf("legs")).toBe(0);
    expect(pelvisY(a)).toBeLessThan(0.35);
    a.dispose();
  });

  it("leaves nothing behind in the physics world", () => {
    const bodies = world.count, free = world.jolt.sGetFreeMemory();
    for (let i = 0; i < 10; i++) {
      const a = person(40 + i * 2);
      run(a, 0.2);
      a.dispose();
    }
    expect(world.count).toBe(bodies);
    expect(free - world.jolt.sGetFreeMemory()).toBeLessThan(128 * 1024);
  });
});
