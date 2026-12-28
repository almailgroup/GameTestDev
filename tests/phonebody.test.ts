import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { LIT, PHONE } from "../src/engine/phone/body";
import { facing, hitScreen } from "../src/engine/phone/Phone";
import { PhoneModel } from "../src/engine/phone/PhoneModel";
import { SCREEN } from "../src/engine/phone/PhoneUI";

describe("a finger's ray and the phone's plane", () => {
  const at = new THREE.Matrix4().compose(new THREE.Vector3(3, 1.4, -8), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5, 0.9, 0.2)), new THREE.Vector3(1, 1, 1));
  /** a place on the screen, points, in the world */
  const point = (x: number, y: number) => new THREE.Vector3((x / SCREEN.w - 0.5) * LIT.w, (0.5 - y / SCREEN.h) * LIT.h, PHONE.d / 2).applyMatrix4(at);
  it("finds the same place from wherever it's looked at", () => {
    for (const from of [[0, 0, 0.4], [0.2, 0.15, 0.3], [-0.35, -0.2, 0.12]] as const) {
      const eye = new THREE.Vector3(...from).applyMatrix4(at);
      for (const [x, y] of [[0, 0], [300, 640], [150, 320], [31, 600], [290, 12]] as const) {
        const p = hitScreen(eye, point(x, y).sub(eye), at)!;
        expect(p[0]).toBeCloseTo(x, 3); expect(p[1]).toBeCloseTo(y, 3);
      }
    }
  });
  it("through a camera, as the page has it", () => {
    const cam = new THREE.PerspectiveCamera(28, 16 / 9, 0.05, 100);
    cam.position.copy(new THREE.Vector3(0.15, 0.1, 0.45).applyMatrix4(at)); cam.lookAt(3, 1.4, -8); cam.updateMatrixWorld();
    const seen = point(77, 505).project(cam), dir = new THREE.Vector3(seen.x, seen.y, 0.5).unproject(cam).sub(cam.position);
    const p = hitScreen(cam.position, dir, at)!;
    expect(p[0]).toBeCloseTo(77, 2); expect(p[1]).toBeCloseTo(505, 2);
  });
  it("not from behind it, nor looking away", () => {
    const back = new THREE.Vector3(0, 0, -0.4).applyMatrix4(at);
    expect(hitScreen(back, point(150, 320).sub(back), at)).toBe(null);
    const front = new THREE.Vector3(0, 0, 0.4).applyMatrix4(at);
    expect(hitScreen(front, front.clone().sub(point(150, 320)), at)).toBe(null);
  });
});

describe("the phone's body", () => {
  it("has a flagship's size, and no more triangles than it's allowed", () => {
    expect(PHONE.w).toBeCloseTo(0.0715, 4); expect(PHONE.h).toBeCloseTo(0.147, 4); expect(PHONE.d).toBeLessThan(0.0085);
    const big = new PhoneModel(false), small = new PhoneModel(true);
    expect(big.triangles).toBeLessThanOrEqual(12_000);
    expect(small.triangles).toBeLessThanOrEqual(4_000);
    big.closely = false;
    expect(big.triangles).toBeLessThan(1_000);
  });
});

describe("which way a body faces", () => {
  it("is so for every heading, standing or tipped with a car's seat", () => {
    const o = new THREE.Object3D();
    for (let h = -3.1; h < 3.14; h += 0.1) {
      o.rotation.set(0, h, 0);
      expect(facing(o)).toBeCloseTo(h, 5);
      // (as a car's body is: turned whole, its nose up a little and leaning)
      o.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), h).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 0, 0.06)));
      expect(Math.abs(Math.atan2(Math.sin(facing(o) - h), Math.cos(facing(o) - h)))).toBeLessThan(0.02);
    }
  });
});
