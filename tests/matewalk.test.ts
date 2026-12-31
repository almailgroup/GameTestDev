import * as THREE from "three";
import { expect, it } from "vitest";
import { Character } from "../src/engine/character/Character";
import { MateWalk, strideFor } from "../src/playground/online/mateWalk";
import { PLAYER, playerAssets } from "./helpers/character";

/** how far a foot that's down slides over the ground, m a second, for another player walking or running (`own`: finished as the player's own body is) */
async function slide(clip: string, own: boolean): Promise<number> {
  const c = new Character(await playerAssets(), PLAYER), k = strideFor(clip)!, v = c.speedOf(clip) * k, up = new THREE.Vector3(0, 1, 0), w = new MateWalk(c, () => ({ y: 0, normal: up })), len = c.clipLength(clip), dt = 1 / 60;
  const was = [new THREE.Vector3(), new THREE.Vector3()], at = new THREE.Vector3(); let slid = 0, time = 0;
  for (let i = 0; i < 240; i++) {
    c.root.position.z = v * i * dt; if (own) w.before(); c.playAt(clip, (i * dt) % len, i ? 0.18 : 0); c.update(dt); if (own) w.after(dt, clip, 0, v, true); c.root.updateMatrixWorld(true);
    const down = c.footContact(); ["ball_l", "ball_r"].forEach((n, f) => { c.bone(n)!.getWorldPosition(at); if (i > 60 && down[f]) { slid += Math.hypot(at.x - was[f]!.x, at.z - was[f]!.z); time += dt; } was[f]!.copy(at); });
  }
  expect(v).toBeGreaterThan(0.5); expect(time).toBeGreaterThan(0.5); return slid / time;
}
it("another player's feet stay where they're put, walking and running", async () => {
  for (const clip of ["M_Neutral_Walk_Loop_F", "M_Neutral_Run_Loop_F"]) { const bare = await slide(clip, false), now = await slide(clip, true); console.log(clip, bare.toFixed(2), now.toFixed(2)); expect(now).toBeLessThan(bare * 0.5); expect(now).toBeLessThan(0.4); }
}, 60_000);
it("a jump, a swim or a wave isn't a walk", () => { for (const n of ["M_Neutral_Jump_F_Start", "Swim_Fwd_Loop", "M_interaction_bench_idle_loop"]) expect(strideFor(n)).toBeNull(); expect(strideFor("M_Neutral_Sprint_Loop_F")).toBeGreaterThan(strideFor("M_Neutral_Walk_Loop_F")!); });
