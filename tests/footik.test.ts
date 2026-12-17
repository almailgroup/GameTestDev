import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { solveTwoBone } from "../src/engine/animation/FootIK";

/** a leg like the model's: hip at 0.9 m, knee a little forward, foot on the ground; facing +z */
function leg(scale = 1, turn = 0) {
  const root = new THREE.Group();
  root.rotation.y = turn;
  root.scale.setScalar(scale);
  const hips = new THREE.Bone();
  hips.position.set(0, 0.9, 0);
  const thigh = new THREE.Bone();
  thigh.position.set(0.1, 0, 0);
  const calf = new THREE.Bone();
  calf.position.set(0, -0.44, 0.03);
  const foot = new THREE.Bone();
  foot.position.set(0, -0.42, -0.03);
  root.add(hips); hips.add(thigh); thigh.add(calf); calf.add(foot);
  root.updateMatrixWorld(true);
  return { root, thigh, calf, foot };
}

const world = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());

describe("two-bone leg IK", () => {
  for (const [name, target] of [
    ["onto a higher step", new THREE.Vector3(0.1, 0.25, 0.05)],
    ["up a slope ahead", new THREE.Vector3(0.1, 0.3, 0.3)],
    ["a little lower", new THREE.Vector3(0.1, 0.03, 0)],
    ["out of reach (straightens towards it)", new THREE.Vector3(0.1, -0.5, 0)],
  ] as const) {
    for (const turn of [0, 2.1]) {
      it(`reaches ${name} (facing ${turn})`, () => {
        const l = leg(1, turn);
        const t = target.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
        const left = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
        solveTwoBone(l, t, left);
        l.root.updateMatrixWorld(true);
        const foot = world(l.foot), hip = world(l.thigh), knee = world(l.calf);
        if (name.startsWith("out of reach")) {
          // as far as it goes, in the right direction
          expect(foot.y).toBeLessThan(0.05);
          expect(foot.y).toBeGreaterThan(-0.1);
        } else expect(foot.distanceTo(t)).toBeLessThan(0.01);
        // the leg still hangs down from the hip and the knee bends forward
        expect(foot.y).toBeLessThan(hip.y);
        expect(knee.y).toBeLessThan(hip.y);
        const fwd = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn));
        const mid = hip.clone().add(foot).multiplyScalar(0.5);
        expect(knee.clone().sub(mid).dot(fwd)).toBeGreaterThan(-0.005);
      });
    }
  }

  it("works on a scaled body", () => {
    const l = leg(1.2);
    const t = new THREE.Vector3(0.12, 0.3, 0.06);
    solveTwoBone(l, t, new THREE.Vector3(1, 0, 0));
    l.root.updateMatrixWorld(true);
    expect(world(l.foot).distanceTo(t)).toBeLessThan(0.01);
  });
});
