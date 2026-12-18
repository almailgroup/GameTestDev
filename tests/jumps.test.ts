import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { jumpSet, landing, takeOff } from "../src/engine/motion/Jumps";

const buf = (f: string) => { const b = readFileSync("public/assets/characters/" + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

describe("Unreal sample jumps", () => {
  it("picks take-offs and landings by pace, and starts landings at touchdown", async () => {
    const scene = (await new GLTFLoader().parseAsync(buf("body-male.glb"), "")).scene as THREE.Object3D;
    const clips = await readUnrealPack(buf("ue/jump.bin"));
    const set = jumpSet(new Map(clips.map(c => [c.name, c] as const)), scene)!;
    expect(set).toBeTruthy();
    expect(takeOff(set, 0, 0).name).toMatch(/F_Start_Stand_Lfoot/);
    expect(takeOff(set, 3.5, 1).name).toMatch(/F_Start_Run_Rfoot/);
    expect(landing(set, 1.5, false, 0)).toMatch(/F_Land_Walk_Light_Lfoot/);
    expect(landing(set, 5, true, 1)).toMatch(/F_Land_Sprint_Heavy_Rfoot/);
    // after its touchdown no landing clip's root runs faster than a sprint
    for (const c of set.db.clips) {
      if (!/_Land_/.test(c.name)) continue;
      const p = c.root.p, from = Math.round(set.touchdown.get(c.name)! * c.fps);
      for (let f = from + 1; f < c.n - 1; f++) {
        const v = Math.hypot(p[(f + 1) * 3]! - p[f * 3]!, p[(f + 1) * 3 + 2]! - p[f * 3 + 2]!) * c.fps;
        expect(v, c.name).toBeLessThan(7.5);
      }
    }
  }, 200000);
});
