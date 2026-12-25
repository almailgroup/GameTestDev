import { readFileSync } from "node:fs";
import * as THREE from "three";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player } from "../src/engine/player/Player";
import { PLAYER, playerAssets } from "./helpers/character";
import { seeded } from "./helpers/puppets";

const STEP = 1 / 60;
let world: PhysicsWorld, p: Player;

beforeAll(async () => {
  vi.spyOn(Math, "random").mockImplementation(seeded(3));
  const assets = await playerAssets(), b = readFileSync("public/assets/characters/ue/idle-relaxed.bin");
  for (const c of await readUnrealPack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)) assets.clips.set(c.name, c);
  world = await PhysicsWorld.create();
  world.addBox({ x: 200, y: 1, z: 200 }, { x: 0, y: -0.5, z: 0 });
  p = new Player(assets, world, PLAYER, new THREE.Vector3(0, 0.02, 0), 0);
}, 60000);
afterAll(() => { vi.restoreAllMocks(); world.dispose(); });

const up = new THREE.Vector3(0, 1, 0);
const run = (secs: number, z: number, each?: () => void) => {
  for (let t = 0; t < secs; t += STEP) {
    p.control({ x: 0, z, mode: "walk", jump: false } as never);
    p.fixedStep(STEP); world.step(STEP); p.frame(STEP, 1, () => ({ y: 0, normal: up }));
    each?.();
  }
};
const at = (n: string) => { p.character.root.updateMatrixWorld(true); return p.character.bone(n)!.getWorldPosition(new THREE.Vector3()); };
/** how far one foot is ahead of the other, m */
const apart = () => Math.abs(at("foot_l").z - at("foot_r").z);

it("stops, and after a moment stands at ease, feet side by side; and is off again at once", () => {
  run(2, 1);
  // (where the stop leaves the feet: one ahead of the other. They're brought together inside the second after it
  // now, so that's read as the stop ends, not after)
  run(0.6, 0);
  const stopped = apart();
  run(0.6, 0);
  let was = at("Head"), quickest = 0;
  run(4, 0, () => { const h = at("Head"); quickest = Math.max(quickest, h.distanceTo(was) / STEP); was = h; });
  expect(p.character.playing).toBe("M_Relaxed_Stand_Idle_Loop");
  expect(stopped).toBeGreaterThan(0.2);
  expect(apart()).toBeLessThan(Math.min(0.12, stopped));
  // (settling, not hopping)
  expect(quickest).toBeLessThan(0.5);
  run(0.6, 1);
  expect(p.character.playing).not.toContain("Idle");
  expect(Math.hypot(p.move.vx, p.move.vz)).toBeGreaterThan(0.7);
  // stood again a good while: they do something with themselves
  const seen = new Set<string>();
  const doing = (p as unknown as { bearing: { doing: string | null } }).bearing;
  run(60, 0, () => { if (doing.doing) seen.add(doing.doing); if (/Break/.test(p.character.playing)) seen.add("fidget"); });
  expect(seen.size).toBeGreaterThan(1);
}, 60000);
