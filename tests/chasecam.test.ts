import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { ChaseCam } from "../src/playground/drive/ChaseCam";

/** Where the camera's line of sight passes closest to the vehicle's upright axis, sideways (m). */
function offAxis(cam: THREE.PerspectiveCamera, at: THREE.Vector3): number {
  const dir = new THREE.Vector3();
  cam.getWorldDirection(dir);
  // in plan: the distance from the vehicle's middle to the camera's line of sight
  const px = at.x - cam.position.x, pz = at.z - cam.position.z;
  const len = Math.hypot(dir.x, dir.z);
  return Math.abs(px * dir.z - pz * dir.x) / len;
}

describe("the driving camera", () => {
  it("turns round the vehicle's centre: it always looks through the middle, from every side", () => {
    const at = new THREE.Vector3(120, 3, -40);
    for (const heading of [0, 0.9, -2.4]) {
      for (const turn of [0, 0.6, Math.PI / 2, 2.2, Math.PI, -1.3]) {
        const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
        const chase = new ChaseCam(cam);
        chase.snap(heading);
        chase.turn(turn, 0.2, 0);
        // standing still, so the view isn't drawn back behind
        for (let i = 0; i < 30; i++) chase.update(1 / 60, at, heading, 0, 7.6, 2.6, () => null, () => 0);
        cam.updateMatrixWorld();
        expect(offAxis(cam, at)).toBeLessThan(0.01);
        // and at the same distance whichever side it's on
        expect(Math.hypot(cam.position.x - at.x, cam.position.z - at.z)).toBeCloseTo(7.6 * Math.cos(0.36), 1);
      }
    }
  });
});
