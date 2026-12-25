import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FootIK, KNEE_SPREAD, solveTwoBone } from "../src/engine/animation/FootIK";
import { Character } from "../src/engine/character/Character";
import { actAssets } from "./helpers/bench";
import { PLAYER } from "./helpers/character";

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

  /** the knee's way out of the hip-to-foot line, as an angle from straight ahead (+: to the body's left) */
  function kneeTurn(l: ReturnType<typeof leg>): number {
    l.root.updateMatrixWorld(true);
    const hip = world(l.thigh), knee = world(l.calf), foot = world(l.foot);
    const u = foot.clone().sub(hip).normalize(), off = knee.clone().sub(hip);
    off.addScaledVector(u, -off.dot(u));
    return Math.atan2(off.x, off.z);
  }

  it("bending a nearly straight leg whose knee is turned well out, keeps the knee near straight ahead", () => {
    const l = leg();
    // the knee nearly straight, turned 60° out (as a swinging leg can be in the clips)
    l.thigh.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), 1.05);
    l.root.updateMatrixWorld(true);
    // and the foot pulled in a good way, so the knee has to bend
    const t = world(l.foot).add(new THREE.Vector3(0, 0.18, 0.05));
    solveTwoBone(l, t, new THREE.Vector3(1, 0, 0), KNEE_SPREAD);
    expect(world(l.foot).distanceTo(t)).toBeLessThan(0.01);
    expect(Math.abs(kneeTurn(l))).toBeLessThan(KNEE_SPREAD + 0.02);
  });

  it("gives the same knee on every frame for the same pose and target (no flicking)", () => {
    const turns: number[] = [];
    for (let i = 0; i < 4; i++) {
      const l = leg();
      // a straight leg, with a hair's breadth of noise in the pose
      l.calf.position.z = 1e-5 * (i % 2 ? 1 : -1);
      l.calf.updateMatrixWorld(true);
      solveTwoBone(l, new THREE.Vector3(0.1, 0.15, 0.02), new THREE.Vector3(1, 0, 0), KNEE_SPREAD);
      turns.push(kneeTurn(l));
    }
    for (const a of turns) expect(Math.abs(a - turns[0]!)).toBeLessThan(0.02);
    expect(Math.abs(turns[0]!)).toBeLessThan(0.05);
  });

  it("never spins the thigh round as a leg straightens, a clip's knee a little past straight included", () => {
    const left = new THREE.Vector3(1, 0, 0), was = new THREE.Quaternion();
    let most = 0;
    for (let i = 0; i <= 60; i++) {
      // a runner's leg pushing off behind: the shin comes up into line with a thigh turned a little out, and 3 degrees past it
      const l = leg(), k = i / 60;
      l.thigh.rotation.set(0.35 + 0.2 * k, 0.2, 0);
      l.calf.rotation.x = 0.45 - 0.7 * k;
      l.root.updateMatrixWorld(true);
      solveTwoBone(l, world(l.foot).add(new THREE.Vector3(0, -0.01, -0.03)), left, KNEE_SPREAD);
      if (i) most = Math.max(most, was.angleTo(l.thigh.quaternion));
      was.copy(l.thigh.quaternion);
      const hip = world(l.thigh), knee = world(l.calf), foot = world(l.foot);
      // (nor does the knee ever bend backwards)
      expect(knee.clone().sub(hip).cross(foot.clone().sub(knee)).x).toBeGreaterThan(-1e-3);
    }
    expect(most * 57.3).toBeLessThan(6);
  });

  it("turns a bent knee that points sideways, rather than opening it the wrong way", () => {
    // side-stepping: the shin well folded, the thigh turned out past where the knee may point
    const l = leg();
    l.thigh.rotation.set(-0.5, 1.9, 0);
    l.calf.rotation.x = 1.1;
    l.root.updateMatrixWorld(true);
    const foot = world(l.foot), wants = foot.clone().add(new THREE.Vector3(0, 0.01, 0.01)), angle = () => { const h = world(l.thigh), k = world(l.calf); return h.sub(k).angleTo(world(l.foot).sub(k)); }, was = angle();
    solveTwoBone(l, wants, new THREE.Vector3(1, 0, 0), KNEE_SPREAD);
    l.root.updateMatrixWorld(true);
    expect(world(l.foot).distanceTo(wants)).toBeLessThan(0.01);
    expect(Math.abs(angle() - was)).toBeLessThan(0.1);
  });

  it("works on a scaled body", () => {
    const l = leg(1.2);
    const t = new THREE.Vector3(0.12, 0.3, 0.06);
    solveTwoBone(l, t, new THREE.Vector3(1, 0, 0));
    l.root.updateMatrixWorld(true);
    expect(world(l.foot).distanceTo(t)).toBeLessThan(0.01);
  });
});

describe("the feet let go, or taken up", () => {
  it("a leg goes back to the clip's own by degrees: at the last of it, a hundredth, there's next to nothing left to jump", async () => {
    const c = new Character(await actAssets(), PLAYER), ground = () => ({ y: 0, normal: new THREE.Vector3(0, 1, 0) });
    let seen = 0, most = 0;
    for (const name of [...c.clipNames].filter(n => /Slide|Vault|Hurdle|Mantle|Jump|Get_?up/i.test(n)).slice(0, 40)) {
      c.play(name, 0);
      const len = c.clipLength(name);
      for (let k = 1; k < 8; k++) {
        c.update(len / 8);
        c.root.updateMatrixWorld(true);
        const legs = ["thigh_l", "calf_l", "thigh_r", "calf_r"].map(n => c.bone(n)!), was = legs.map(b => b.quaternion.clone());
        const ik = new FootIK(c);
        ik.apply(ground, 0.01, 1 / 60);
        legs.forEach((b, i) => { most = Math.max(most, b.quaternion.angleTo(was[i]!)); });
        ik.undo();
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(50);
    expect(most * 180 / Math.PI).toBeLessThan(2);
  }, 60000);
});
