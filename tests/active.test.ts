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

describe("following the animation", () => {
  /** a person whose skeleton walks forward (+z) at `speed`, the body following it */
  const walker = (x: number) => {
    const bones = skeleton(new THREE.Vector3(x, 0, -20));
    const root = bones.get("pelvis")!.parent!;
    const a = new ActiveRagdoll(world, bones, { mass: 75, facing: new THREE.Quaternion(), start: "animated" });
    const go = (secs: number, speed: number, each?: () => void) => {
      for (let t = 0; t < secs; t += 1 / 60) {
        a.step(1 / 60);
        world.step(1 / 60);
        root.position.z += speed / 60;
        root.updateMatrixWorld(true);
        a.track(1 / 60);
        each?.();
      }
    };
    /** how far the part is from where the animation has its bone */
    const off = (name: string) => {
      const p = a.ragdoll.part(name)!, at = new THREE.Vector3(), q = new THREE.Quaternion();
      a.ragdoll.boneAt(p, at, q);
      return at.distanceTo(p.bone.getWorldPosition(new THREE.Vector3()));
    };
    return { a, go, off };
  };
  /** throw a ball at a point from 3 m in front */
  const ball = (at: THREE.Vector3, mass: number, speed: number) => {
    const from = at.clone().add(new THREE.Vector3(0, 0, 3));
    const b = world.addSphere(0.12, from, { motion: "dynamic", mass, fast: true });
    world.setVelocity(b, { x: 0, y: 0, z: -speed });
    return b;
  };

  it("keeps up with the animation, walking, within a few centimetres", () => {
    const { a, go, off } = walker(60);
    go(0.5, 0);
    let worst = 0;
    go(2, 1.5, () => { worst = Math.max(worst, ...["pelvis", "chest", "head", "forearm_l", "foot_r"].map(off)); });
    expect(a.state).toBe("animated");
    expect(worst).toBeLessThan(0.05);
    // its feet don't drag on the floor (the animation keeps them on it)
    expect(a.following("foot_l")).toBe(1);
    a.dispose();
  });

  it("a light knock: only the part it hit gives, and it comes back", () => {
    const { a, go } = walker(66);
    go(0.5, 0);
    // at the face (a little above the head part's middle: below that is the top of the chest)
    const b = ball(a.ragdoll.where("head", new THREE.Vector3()).add(new THREE.Vector3(0, 0.08, 0)), 0.45, 20);
    let least = 1, others = 1;
    go(0.4, 0, () => {
      least = Math.min(least, a.following("head"));
      others = Math.min(others, a.following("thigh_l"), a.following("calf_r"));
    });
    expect(a.state).toBe("animated");
    expect(least).toBeLessThan(0.7);
    expect(others).toBe(1);
    go(1, 0);
    expect(a.following("head")).toBe(1);
    world.remove(b);
    a.dispose();
  });

  it("a big knock: its reflexes take over", () => {
    const { a, go } = walker(72);
    go(0.5, 0);
    const b = ball(a.ragdoll.where("chest", new THREE.Vector3()), 8, 14);
    const seen = new Set<Reflex>();
    go(0.5, 0, () => seen.add(a.state));
    expect(seen.has("balance")).toBe(true);
    expect(a.knock.dv).toBeGreaterThan(0.45);
    world.remove(b);
    a.dispose();
  });
});
