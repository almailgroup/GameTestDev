import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CharacterBody, STEP_UP, capsuleFor } from "../src/engine/physics/CharacterBody";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { StaticProbe } from "../src/engine/vehicle/probe";

const DT = 1 / 60;
let world: PhysicsWorld;

/** a person of 1.75 m, 75 kg */
const person = () => capsuleFor(1.75, 0, 0.3, 75);

/** run a body for `seconds`, asking for (vx, vz) */
function run(b: CharacterBody, seconds: number, vx = 0, vz = 0, jump = 0): void {
  for (let t = 0; t < seconds; t += DT) {
    b.step(DT, vx, vz, t === 0 ? jump : 0);
    world.step(DT);
  }
}

beforeAll(async () => {
  world = await PhysicsWorld.create();
  // ground: top at y = 0
  world.addBox({ x: 200, y: 2, z: 200 }, { x: 0, y: -1, z: 0 });
  // stairs going +x from x = 10: 12 steps of 1/6 m rise, 0.3 m run, 2 m wide at z = 0
  for (let i = 0; i < 12; i++) {
    const top = (i + 1) / 6;
    world.addBox({ x: 0.3, y: top, z: 2 }, { x: 10 + 0.15 + i * 0.3, y: top / 2, z: 0 });
  }
  // a wall at z = 20 (across x -5 … 5)
  world.addBox({ x: 10, y: 3, z: 0.4 }, { x: 0, y: 1.5, z: 20 });
  // a slope too steep to walk up (60°), going up towards -x from x = -10, at z = 0
  const a = (60 * Math.PI) / 180;
  world.addBox({ x: 6, y: 0.2, z: 3 }, { x: -10 - Math.cos(a) * 3, y: Math.sin(a) * 3 - 0.1, z: 0 },
    { rotation: { x: 0, y: 0, z: Math.sin(-a / 2), w: Math.cos(-a / 2) } });
  // a kerb too high to step (0.5 m) at z = -10, and one low enough (0.15 m) at z = -20
  world.addBox({ x: 4, y: 0.5, z: 1 }, { x: 0, y: 0.25, z: -10.5 });
  world.addBox({ x: 4, y: 0.15, z: 1 }, { x: 0, y: 0.075, z: -20.5 });
});

afterAll(() => world.dispose());

describe("a mesh made of triangles", () => {
  it("is where its triangles say, and the same however quickly it's made", () => {
    // (rolling ground at x 1000: 40 × 40 m in metre squares, each point's height known)
    const h = (x: number, z: number) => Math.sin(x * 0.4) * 0.8 + Math.cos(z * 0.3) * 0.6, t: number[] = [];
    for (let x = 1000; x < 1040; x++) for (let z = 0; z < 40; z++) {
      const p = (a: number, b: number) => [x + a, h(x + a, z + b), z + b];
      t.push(...p(0, 0), ...p(0, 1), ...p(1, 1), ...p(0, 0), ...p(1, 1), ...p(1, 0));
    }
    const probe = new StaticProbe(world), down = { x: 0, y: -1, z: 0 }, asked = (quick: boolean) => {
      const m = world.addMesh(new Float32Array(t), { friction: 0.8, quick }), out: number[] = [];
      world.step(DT);
      for (let k = 0; k < 400; k++) {
        const x = 1000.5 + (k % 20) * 1.95, z = 0.5 + Math.floor(k / 20) * 1.95, far = probe.cast({ x, y: 5, z }, down, 10)!;
        // (on the triangle's plane: near enough the curve it's cut from)
        expect(Math.abs(5 - far - h(x, z))).toBeLessThan(0.05);
        out.push(far);
      }
      world.remove(m);
      return out;
    };
    const slow = asked(false);
    asked(true).forEach((far, k) => expect(far).toBeCloseTo(slow[k]!, 5));
  });
});

describe("a person's body (character controller)", () => {
  it("drops onto the ground and stands on it", () => {
    const b = new CharacterBody(world, person(), { x: 0, y: 1, z: 0 });
    run(b, 1.5);
    expect(b.ground).toBe("ground");
    expect(b.position.y).toBeGreaterThan(-0.01);
    expect(b.position.y).toBeLessThan(0.05);
    b.dispose();
  });

  it("walks at the speed asked for, and is stopped by a wall", () => {
    const b = new CharacterBody(world, person(), { x: 0, y: 0, z: 10 });
    run(b, 0.5);
    run(b, 1, 0, 3);
    expect(b.velocity.z).toBeGreaterThan(2.8);
    expect(b.velocity.z).toBeLessThan(3.2);
    run(b, 4, 0, 3);
    // the wall's near face is at z = 19.8
    expect(b.position.z).toBeLessThan(19.8 - b.size.radius + 0.05);
    expect(Math.abs(b.velocity.z)).toBeLessThan(0.2);
    b.dispose();
  });

  it("walks up stairs", () => {
    const b = new CharacterBody(world, person(), { x: 8, y: 0, z: 0 });
    run(b, 0.5);
    // walk until on the top step (13.3 … 13.6)
    for (let i = 0; i < 400 && b.position.x < 13.35; i++) run(b, DT, 1.6, 0);
    run(b, 0.3);
    expect(b.position.x).toBeGreaterThan(13.3);
    expect(b.position.y).toBeGreaterThan(1.9);
    expect(b.ground).toBe("ground");
    b.dispose();
  });

  it(`steps up a low kerb but not one higher than ${STEP_UP} m`, () => {
    const low = new CharacterBody(world, person(), { x: 0, y: 0, z: -18 });
    run(low, 0.5);
    run(low, 2, 0, -2);
    expect(low.position.z).toBeLessThan(-21);
    low.dispose();
    const high = new CharacterBody(world, person(), { x: 0, y: 0, z: -8 });
    run(high, 0.5);
    run(high, 2, 0, -2);
    expect(high.position.z).toBeGreaterThan(-10);
    expect(high.position.y).toBeLessThan(0.1);
    high.dispose();
  });

  it("can't walk up a 60° slope", () => {
    const b = new CharacterBody(world, person(), { x: -8, y: 0, z: 0 });
    run(b, 0.5);
    run(b, 3, -3, 0);
    expect(b.position.y).toBeLessThan(0.6);
    b.dispose();
  });

  it("jumps about as high as the jump speed says", () => {
    const b = new CharacterBody(world, person(), { x: 5, y: 0, z: 5 });
    run(b, 0.5);
    const v = Math.sqrt(2 * world.gravity * 0.5);
    let top = 0;
    b.step(DT, 0, 0, v);
    world.step(DT);
    expect(b.ground).toBe("air");
    for (let i = 0; i < 90; i++) { run(b, DT); top = Math.max(top, b.position.y); }
    expect(top).toBeGreaterThan(0.42);
    expect(top).toBeLessThan(0.56);
    expect(b.ground).toBe("ground");
    b.dispose();
  });

  it("notices landing, and how hard", () => {
    const b = new CharacterBody(world, person(), { x: -5, y: 3, z: 5 });
    let landed = false;
    for (let i = 0; i < 120 && !landed; i++) { b.step(DT, 0, 0); world.step(DT); landed = b.landed; }
    expect(landed).toBe(true);
    // from 3 m: about √(2·9.81·3) ≈ 7.7 m/s
    expect(b.landingSpeed).toBeGreaterThan(6.5);
    expect(b.landingSpeed).toBeLessThan(8.5);
    b.dispose();
  });

  it("pushes a light crate but not a heavy one", () => {
    const light = world.addBox({ x: 0.6, y: 0.6, z: 0.6 }, { x: 30, y: 0.3, z: 2 }, { motion: "dynamic", mass: 15 });
    const heavy = world.addBox({ x: 1, y: 1, z: 1 }, { x: 30, y: 0.5, z: -2 }, { motion: "dynamic", mass: 400 });
    const a = new CharacterBody(world, person(), { x: 27, y: 0, z: 2 });
    const b = new CharacterBody(world, person(), { x: 27, y: 0, z: -2 });
    run(a, 0.5); run(b, 0.5);
    for (let t = 0; t < 3; t += DT) { a.step(DT, 2, 0); b.step(DT, 2, 0); world.step(DT); }
    const pl = { x: 0, y: 0, z: 0 }, ph = { x: 0, y: 0, z: 0 };
    world.read(light, pl);
    world.read(heavy, ph);
    expect(pl.x).toBeGreaterThan(31.5);
    expect(ph.x).toBeLessThan(30.3);
    a.dispose(); b.dispose();
    world.remove(light); world.remove(heavy);
  });

  it("frees everything it makes (no leaks)", () => {
    const before = world.count;
    const freeBefore = world.jolt.sGetFreeMemory();
    for (let i = 0; i < 40; i++) {
      const b = new CharacterBody(world, person(), { x: 50, y: 0, z: 50 });
      b.resize(capsuleFor(1.9, 0.8, 0.5, 110));
      run(b, DT * 3, 1, 0);
      b.dispose();
      world.remove(world.addBox({ x: 1, y: 1, z: 1 }, { x: 60, y: 2, z: 60 }, { motion: "dynamic" }));
    }
    world.step(DT);
    expect(world.count).toBe(before);
    // allow a little for Jolt's own caches
    expect(freeBefore - world.jolt.sGetFreeMemory()).toBeLessThan(64 * 1024);
  });
});
