import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { CharacterAssets } from "../src/engine/character/assets";
import { actAssets, Bench } from "./helpers/bench";
import { seeded } from "./helpers/puppets";

/**
 * Running round something (to a car's door from its far side), he leans into the turn, by the run's poses or the
 * sprint's, whichever clip is playing; and the clip goes back and forth between the two in a turn. Changed over as
 * it did, his head and hands went 20 cm in a single frame, with the hips going evenly on.
 */
let assets: CharacterAssets;
beforeAll(async () => { assets = await actAssets(["jump", "ragdoll", "idle-relaxed", "idle", "walk-neutral", "run-neutral", "sprint", "poses"]); }, 60000);

describe("running round corners", () => {
  it("nothing of him jumps between one frame and the next, whichever clip is playing", async () => {
    const chance = vi.spyOn(Math, "random").mockImplementation(seeded(5));
    const b = await Bench.make(assets), names = ["Head", "hand_l", "hand_r", "foot_l", "foot_r"], at = new THREE.Vector3();
    let over = 0, frames = 0, worst = 0, said = "", leant = 0, swaps = 0;
    for (let run = 0; run < 40; run++) {
      // from all sides of a car's length and width round to its door, as Drive walks him there
      const a = run * 2.4, far = 7 + (run % 5) * 1.7, x0 = Math.sin(a) * far, z0 = Math.cos(a) * far, end = z0 >= 0 ? 3.7 : -3.7;
      const path = x0 < -1 ? [[-1.7, end], [1.7, end]] : x0 <= 1.1 || Math.abs(z0) > 3 ? [[1.7, end]] : [];
      path.push([1.6, -0.4]);
      b.start(-100 + x0, 60 + z0, a * 3);
      b.hold(0.5);
      let was: THREE.Vector3[] | null = null, before: THREE.Vector3[] | null = null, clip = false;
      const p = b.p as unknown as { lean: number; matcher: { clipName: string } | null };
      for (let f = 0; f < 400; f++) {
        const r = b.p.character.root.position, to = (q: number[]) => Math.hypot(-100 + q[0]! - r.x, 60 + q[1]! - r.z);
        while (path.length > 1 && to(path[0]!) < 0.5) path.shift();
        const d = to(path[0]!), last = path.length === 1, much = last ? Math.min(1, Math.max(0.35, d / 0.9)) : 1;
        if (last && d < 0.3) break;
        const left = path.slice(1).reduce((n, q, k) => n + Math.hypot(q[0]! - path[k]![0]!, q[1]! - path[k]![1]!), d);
        b.tick({ x: ((-100 + path[0]![0]! - r.x) / d) * much, z: ((60 + path[0]![1]! - r.z) / d) * much, mode: left > 2.6 ? "sprint" : "walk" });
        const now = names.map(n => b.p.character.bone(n)!.getWorldPosition(at).clone()), sprint = /Sprint/.test(p.matcher?.clipName ?? "");
        if (Math.abs(p.lean) > 0.4) { leant++; if (sprint !== clip) swaps++; }
        clip = sprint;
        if (was && before) {
          frames++;
          now.slice(0, 3).forEach((q, k) => {
            const j = q.distanceTo(was![k]!.clone().multiplyScalar(2).sub(before![k]!));
            if (j > 0.13) over++;
            if (j > worst) { worst = j; said = `${names[k]} ${(j * 100).toFixed(0)} cm, run ${run} frame ${f}, ${b.p.character.playing}`; }
          });
        }
        before = was; was = now;
      }
    }
    chance.mockRestore();
    // (it does lean, and the clip does change over as it does)
    expect(leant).toBeGreaterThan(400);
    expect(swaps).toBeGreaterThan(12);
    expect(over, said).toBe(0);
  }, 90000);
});
