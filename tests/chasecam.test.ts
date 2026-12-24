import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { ChaseCam } from "../src/playground/drive/ChaseCam";
import { chaseDistance } from "../src/engine/vehicle/specs";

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

  it("is never further back than it's framed, at any speed or zoom, and the car never looks smaller than at 84 km/h", () => {
    const at = new THREE.Vector3(0, 0, 0), body = { length: 4.975, width: 1.87, top: 1.44, mid: 0 }, far = chaseDistance(body.length);
    // (measured against the player's own picture: 3.4 m behind the bumper)
    expect(far).toBeCloseTo(5.86, 1);
    const seen = (kmh: number, zoom = 0): { d: number; size: number } => {
      const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000), chase = new ChaseCam(cam);
      chase.snap(0);
      chase.turn(0, 0, zoom);
      let d = 0;
      for (let i = 0; i < 240; i++) { chase.update(1 / 60, at, 0, Math.min(1, i / 60) * (kmh / 3.6), far, 2.23, () => null, () => 0, body); d = Math.max(d, cam.position.distanceTo(new THREE.Vector3(0, 2.23 * 0.62, 0))); }
      return { d, size: 1 / ((-cam.position.z - body.length / 2) * Math.tan((cam.fov * Math.PI) / 360)) };
    };
    const like = seen(84);
    for (const kmh of [0, 40, 84, 120, 180, 260]) for (const zoom of [0, 5]) {
      const s = seen(kmh, zoom);
      expect(s.d, `${kmh} km/h`).toBeLessThan(far + 0.15);
      expect(s.size, `${kmh} km/h`).toBeGreaterThan(like.size * 0.97);
    }
    expect(seen(60, -3).d).toBeLessThan(far * 0.75);
  });

  it("swings round late into a corner, so the car shows its side, never past it, and is back behind soon after, at any frame rate", () => {
    const run = (hz: number, speed: number): { most: number; after: number; over: number } => {
      const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000), chase = new ChaseCam(cam), at = new THREE.Vector3(), dir = new THREE.Vector3();
      chase.snap(0);
      let yaw = 0, most = 0, over = 0, after = 0;
      // (a right angle taken in 2.5 s, then straight on for 2 s)
      for (let t = 0; t < 4.5; t += 1 / hz) {
        if (t < 2.5) yaw += Math.PI / 5 / hz;
        chase.update(1 / hz, at, yaw, speed, 5.86, 2.23, () => null, () => 0);
        cam.getWorldDirection(dir);
        after = yaw - Math.atan2(dir.x, dir.z);
        most = Math.max(most, after); over = Math.min(over, after);
      }
      return { most, after, over };
    };
    const at60 = run(60, 9);
    expect(at60.most).toBeGreaterThan(0.2);
    expect(at60.most).toBeLessThan(0.62);
    expect(Math.abs(at60.after)).toBeLessThan(0.05);
    expect(at60.over).toBeGreaterThan(-0.03);
    for (const hz of [24, 120]) expect(Math.abs(run(hz, 9).most - at60.most)).toBeLessThan(0.04);
  });

  /** Drive along +z at `speed` for `secs` s: every frame's camera, relative to the car, and how far it moved in the frame. */
  const drive = (hz: number, speed: number, secs: number, cast: (from: THREE.Vector3, dir: THREE.Vector3, far: number) => number | null,
    floor: (x: number, z: number, fromY: number) => number) => {
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000), chase = new ChaseCam(cam), at = new THREE.Vector3(), out: { z: number; y: number; back: number; moved: number; down: number }[] = [];
    chase.snap(0);
    const dir = new THREE.Vector3(), was = new THREE.Vector3();
    for (let i = 0; i < secs * hz; i++) {
      at.z = i * speed / hz;
      chase.update(1 / hz, at, 0, speed, 5.86, 2.23, cast, floor);
      cam.getWorldDirection(dir);
      const rel = cam.position.clone().sub(at);
      out.push({ z: at.z, y: rel.y, back: -rel.z, moved: i ? rel.distanceTo(was) : 0, down: -dir.y });
      was.copy(rel);
    }
    return out;
  };

  it("stays behind the car driving under a bridge: a deck overhead isn't the ground", () => {
    // (a deck 5.5 to 6.5 m up, from 60 to 90 m along)
    const bridge = (_x: number, z: number, fromY: number) => z > 60 && z < 90 && fromY >= 6.5 ? 6.5 : 0;
    const cast = (from: THREE.Vector3, dir: THREE.Vector3, far: number): number | null => {
      if (dir.y <= 0) return null;
      const t = (5.5 - from.y) / dir.y, z = from.z + dir.z * t;
      return t > 0 && t < far && z > 60 && z < 90 ? t : null;
    };
    for (const hz of [30, 60, 165]) {
      const open = drive(hz, 20, 7, () => null, () => 0), under = drive(hz, 20, 7, cast, bridge);
      for (let i = 0; i < open.length; i++) {
        expect(Math.abs(under[i]!.y - open[i]!.y), `${hz} Hz, ${under[i]!.z.toFixed(0)} m`).toBeLessThan(0.01);
        expect(under[i]!.down).toBeLessThan(0.4);
      }
    }
    // up on the bridge, the deck is the ground
    const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 1000), chase = new ChaseCam(cam);
    chase.snap(0);
    chase.turn(0, -0.31, 0);
    for (let i = 0; i < 30; i++) chase.update(1 / 60, new THREE.Vector3(0, 6.5, 75), 0, 0, 5.86, 2.23, () => null, bridge);
    expect(cam.position.y).toBeGreaterThan(6.6);
  });

  it("isn't jolted by a post, comes in for a wall in a few frames, and goes back out gently once it's past", () => {
    // a post 15 cm across, straight behind, at 40 m
    const post = drive(60, 15, 5, (from, dir, far) => { const t = (40 - from.z) / dir.z; return Math.abs(from.x + dir.x * t) < 0.075 && t > 0 && t < far ? t : null; }, () => 0);
    const free = drive(60, 15, 5, () => null, () => 0);
    for (let i = 0; i < post.length; i++) expect(Math.abs(post[i]!.back - free[i]!.back)).toBeLessThan(1e-6);
    // walls across behind the car, 2.6 m off, for half a second at a time with a tenth's gaps: in once, and not in and out at each gap
    let n = 0;
    const walls = drive(60, 15, 6, (_f, _d, far) => { const t = Math.floor(n++ / 2) / 60; return t > 2 && t < 4 && t % 0.6 < 0.5 ? Math.min(2.6, far) : null; }, () => 0);
    const inside = walls.filter((_, i) => i / 60 > 2.4 && i / 60 < 3.9).map(o => o.back);
    expect(Math.max(...inside) - Math.min(...inside)).toBeLessThan(0.15);
    const after = walls.slice(60 * 4);
    for (const o of after) expect(o.moved).toBeLessThan(0.08);
    expect(after.at(-1)!.back).toBeGreaterThan(free.at(-1)!.back - 0.2);
  });

  it("goes over a step in the ground without a jump", () => {
    // looking along the ground from low down, over a step 30 cm high
    const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 1000), chase = new ChaseCam(cam), at = new THREE.Vector3();
    chase.snap(0);
    let was = 0, most = 0;
    for (let i = 0; i < 240; i++) {
      chase.turn(0, -0.02, 0);
      at.z = i * 0.1;
      const step = (_x: number, z: number) => (z > 4 && z < 9 ? 0.3 : 0);
      chase.update(1 / 60, at, 0, 6, 5.86, 2.23, () => null, step);
      if (i > 60) most = Math.max(most, Math.abs(cam.position.y - was));
      expect(cam.position.y).toBeGreaterThan(step(0, cam.position.z) + 0.05);
      was = cam.position.y;
    }
    expect(most).toBeLessThan(0.2);
  });
});
