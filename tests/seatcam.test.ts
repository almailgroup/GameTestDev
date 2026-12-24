import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { seatFov, SeatCam } from "../src/playground/drive/SeatCam";
import { CamFeel } from "../src/playground/drive/camFeel";

/** The view from the driver's seat (playground/drive/SeatCam.ts): wide, at the driver's eyes, looking where they do. */
const across = (aspect: number, tall: number) => (2 * Math.atan(Math.tan((tall * Math.PI) / 360) * aspect) * 180) / Math.PI;

describe("the view from the driver's seat", () => {
  it("is wide on every screen: never zoomed in", () => {
    for (const aspect of [4 / 3, 16 / 10, 16 / 9, 19.5 / 9]) {
      expect(across(aspect, seatFov(aspect, 55)), `${aspect}`).toBeGreaterThan(95);
      expect(seatFov(aspect, 55)).toBeLessThanOrEqual(82);
    }
    // (a phone held upright: as tall as it may be)
    expect(seatFov(9 / 19.5, 55)).toBe(82);
    // the player's own setting widens it
    expect(seatFov(16 / 9, 70)).toBeGreaterThan(seatFov(16 / 9, 55));
  });

  const run = (secs: number, speed: number, turn: [number, number] | null, hz = 60) => {
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.08, 1000), seat = new SeatCam(cam), feel = new CamFeel(), at = new THREE.Vector3(5, 1, -3), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7);
    const head = new THREE.Vector3(0.4, 1.3, 0.2).applyQuaternion(q).add(at), dir = new THREE.Vector3();
    if (turn) seat.turn(...turn);
    for (let i = 0; i < secs * hz; i++) seat.update(1 / hz, at, q, head, speed, feel);
    cam.getWorldDirection(dir);
    return { cam, seat, head, dir: dir.applyQuaternion(q.clone().invert()) };
  };

  it("is at the driver's eyes, looking ahead over the bonnet", () => {
    const r = run(1, 0, null);
    expect(r.cam.position.distanceTo(r.head)).toBeLessThan(0.15);
    expect(r.dir.z).toBeGreaterThan(0.98);
    expect(r.dir.y).toBeLessThan(0);
    expect(r.dir.y).toBeGreaterThan(-0.15);
  });

  it("looks round as far as a head turns, stays there standing still, and comes back to the road on the move", () => {
    const still = run(4, 0, [-9, 0]);
    expect(still.seat.look.yaw).toBeCloseTo(2.5, 5);
    expect(run(6, 15, [-1, 0.4]).seat.look.yaw).toBeLessThan(0.05);
    // (left is left: the driver's window)
    expect(run(0.1, 0, [-1, 0]).dir.x).toBeGreaterThan(0.5);
    expect(run(0.1, 0, [0, 9]).seat.look.pitch).toBeCloseTo(1, 5);
  });
});
