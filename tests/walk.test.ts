import * as THREE from "three";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { UPRIGHT, UPRIGHT_RUN, uprightFor } from "../src/engine/animation/Posture";
import { locomotionClips } from "../src/engine/motion/Matcher";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : [];
  });
}

describe("a character's heading", () => {
  it("survives being saved and put back (the trap: a quaternion put back past 90° flips the Euler angles)", () => {
    const o = new THREE.Object3D();
    o.rotation.set(0, 2.5, 0);
    o.quaternion.copy(o.quaternion.clone());
    // three.js now holds it as x = z = π: setting only y would face the body the mirror way
    expect(Math.abs(o.rotation.x)).toBeCloseTo(Math.PI, 5);
    o.rotation.y = 2.5;
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(o.quaternion);
    expect(Math.abs(Math.atan2(f.x, f.z) - 2.5)).toBeGreaterThan(1);
    // setting the whole rotation faces it right
    o.rotation.set(0, 2.5, 0);
    f.set(0, 0, 1).applyQuaternion(o.quaternion);
    expect(Math.atan2(f.x, f.z)).toBeCloseTo(2.5, 5);
  });

  it("is always set as a whole rotation, never by its y alone", () => {
    const bad = files(join(__dirname, "../src")).filter(p => /root\.rotation\.y\s*[+-]?=(?!=)/.test(readFileSync(p, "utf8")));
    expect(bad).toEqual([]);
  });
});

describe("walking upright", () => {
  it("straightens a walk, and a run more, not standing still", () => {
    expect(uprightFor(0)).toBe(0);
    expect(uprightFor(1.4)).toBeCloseTo(UPRIGHT, 5);
    // (the sample's run bends 25 degrees forward)
    expect(uprightFor(4)).toBeCloseTo(UPRIGHT_RUN, 5);
    // a smaller body walks the same way at its own pace
    expect(uprightFor(1.4 * 0.9, 0.9)).toBeCloseTo(UPRIGHT, 5);
  });
});

describe("the clips people walk with", () => {
  const clip = (name: string) => Object.assign(new THREE.AnimationClip(name, 1, []), { userData: { source: "ue-gasp", folder: "Walk" } });
  it("leave out walking up and down slopes on flat ground", () => {
    const names = locomotionClips([clip("M_Relaxed_Walk_Loop_F"), clip("M_Relaxed_Walk_Slope_up_Loop_F"), clip("M_Relaxed_Run_Slope_down_Loop_F")], "Relaxed").map(c => c.name);
    expect(names).toEqual(["M_Relaxed_Walk_Loop_F"]);
  });
});
