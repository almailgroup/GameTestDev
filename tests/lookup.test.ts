/** Looking up at the sky from behind the player, on foot and at the wheel: never stopped by the ground, nor jerked. */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FollowCamera } from "../src/engine/core/FollowCamera";
import { ChaseCam } from "../src/playground/drive/ChaseCam";

const D = new THREE.Vector3(), up = (c: THREE.PerspectiveCamera) => Math.asin(c.getWorldDirection(D).y);
/** turned steadily up, then down again: how high it got, the most it turned in a frame, how low the camera was */
function sweep(cam: THREE.PerspectiveCamera, turn: (dy: number) => void, step: () => void): { most: number; jerk: number; low: number; back: number } {
  let most = -9, jerk = 0, low = 9; for (let i = 0; i < 90; i++) step(); const first = up(cam); let was = first;
  for (let i = 0; i < 260; i++) { if (i < 100) turn(-0.02); else if (i > 130) turn(0.02 * (i < 231 ? 1 : 0)); step(); const e = up(cam); most = Math.max(most, e); jerk = Math.max(jerk, Math.abs(e - was)); if (i < 100 && i > 5 && e < 1.2) expect(e).toBeGreaterThan(was); was = e; low = Math.min(low, cam.position.y); }
  return { most, jerk, low, back: was - first };
}
describe("looking up at the sky, third person", () => {
  it("on foot: up to nearly overhead, smoothly, the camera staying over the ground; near and far", () => {
    for (const zoom of [0.7, 1, 1.6, 3]) {
      const cam = new THREE.PerspectiveCamera(55, 1.6, 0.1, 1000), f = new FollowCamera(cam), feet = new THREE.Vector3(5, 0, 5); f.zoom = zoom; f.snapBehind(feet, 0.4, 1.8);
      const r = sweep(cam, dy => f.turn(0, dy), () => f.update(1 / 60, feet, 1.8, [], () => 0)); expect(r.most, `${zoom}`).toBeGreaterThan(1.1); expect(r.jerk).toBeLessThan(0.05); expect(r.low).toBeGreaterThan(0.19);
    }
  });
  it("at the wheel, standing: the same", () => {
    const cam = new THREE.PerspectiveCamera(58, 1.6, 0.1, 1000), c = new ChaseCam(cam), at = new THREE.Vector3(); c.snap(0.3);
    const r = sweep(cam, dy => c.turn(0, dy, 0), () => c.update(1 / 60, at, 0.3, 0, 7.6, 1.7, () => null, () => 0)); expect(r.most).toBeGreaterThan(1.2); expect(r.jerk).toBeLessThan(0.05); expect(r.low).toBeGreaterThan(0.4);
  });
});
