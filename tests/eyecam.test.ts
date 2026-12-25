import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { EyeCam, eyeFov, sidestep } from "../src/engine/core/EyeCam";
import { EYE_PITCH, FollowCamera } from "../src/engine/core/FollowCamera";
import { Options } from "../src/engine/core/options";

/** On foot, seen from the player's own eyes (engine/core/EyeCam.ts). */
describe("first person on foot", () => {
  const rig = () => { const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.08, 1000); return { camera, follow: new FollowCamera(camera), eyes: new EyeCam(camera) }; };

  it("is wide enough to see round you, on a screen and on a phone, never a fish-eye", () => {
    for (const aspect of [4 / 3, 16 / 9, 2.17, 21 / 9]) {
      const tall = eyeFov(aspect, 55), across = (2 * Math.atan(Math.tan((tall * Math.PI) / 360) * aspect) * 180) / Math.PI;
      expect(across, `${aspect}`).toBeGreaterThan(88);
      expect(across, `${aspect}`).toBeLessThan(110);
    }
    expect(eyeFov(16 / 9, 70)).toBeGreaterThan(eyeFov(16 / 9, 55));
  });

  it("goes in and comes out as one smooth movement, and looks where the camera behind did", () => {
    const { camera, follow, eyes } = rig(), feet = new THREE.Vector3(), head = new THREE.Vector3(0, 1.6, 0.03), dt = 1 / 60;
    follow.snapBehind(feet, 0.6, 1.75);
    let was: THREE.Vector3 | null = null, far = 0;
    for (let i = 0; i < 120; i++) {
      follow.eyes = i >= 10 && i < 70;
      follow.update(dt, feet, 1.75, []);
      eyes.update(dt, follow.eyes, feet, head, 1, follow.yaw, follow.pitch, 0);
      if (was) far = Math.max(far, camera.position.distanceTo(was));
      was = camera.position.clone();
      if (i === 60) {
        expect(eyes.share).toBe(1);
        expect(camera.position.y).toBeCloseTo(1.675, 2);
        const way = camera.getWorldDirection(new THREE.Vector3());
        // facing the way they do, and near enough level
        expect(way.x).toBeCloseTo(Math.sin(0.6), 1);
        expect(way.z).toBeCloseTo(Math.cos(0.6), 1);
        expect(Math.abs(way.y)).toBeLessThan(0.1);
      }
    }
    expect(eyes.share).toBe(0);
    expect(far).toBeLessThan(0.35);
  });

  it("you can look nearly straight up and down in it, and behind them it comes back to where it may", () => {
    const { follow } = rig(), feet = new THREE.Vector3();
    follow.eyes = true;
    follow.turn(0, 9);
    expect(follow.pitch - EYE_PITCH.level).toBeGreaterThan(1.3);
    follow.turn(0, -9);
    expect(follow.pitch - EYE_PITCH.level).toBeLessThan(-1.15);
    follow.eyes = false;
    const was = follow.pitch;
    follow.update(1 / 60, feet, 1.75, []);
    expect(Math.abs(follow.pitch - was)).toBeLessThan(0.12);
    for (let i = 0; i < 90; i++) follow.update(1 / 60, feet, 1.75, []);
    expect(follow.pitch).toBeCloseTo(-0.55, 2);
  });

  it("the head's bob is mostly taken out of the picture, and a stair doesn't jolt it", () => {
    const { camera, follow, eyes } = rig(), feet = new THREE.Vector3(), head = new THREE.Vector3(), dt = 1 / 60;
    follow.eyes = true;
    const ys: number[] = [];
    for (let i = 0; i < 240; i++) {
      feet.set(0, i > 180 ? 0.18 : 0, i * dt * 1.5);
      head.set(0, feet.y + 1.6 + 0.03 * Math.sin(i * dt * 2 * Math.PI * 2), feet.z);
      follow.update(dt, feet, 1.75, []);
      eyes.update(dt, true, feet, head, 1, Math.PI, 0.16, 1.5);
      ys.push(camera.position.y);
    }
    const walk = ys.slice(100, 180);
    expect(Math.max(...walk) - Math.min(...walk)).toBeLessThan(0.036);
    expect(Math.max(...walk) - Math.min(...walk)).toBeGreaterThan(0.008);
    for (let i = 101; i < 240; i++) expect(Math.abs(ys[i]! - ys[i - 1]!)).toBeLessThan(0.055);
  });

  it("a running jump throws his head down and forward, and not the picture with it", () => {
    const { camera, follow, eyes } = rig(), feet = new THREE.Vector3(), head = new THREE.Vector3(), dt = 1 / 60;
    follow.snapBehind(feet, 0, 1.75);
    // (as the sample's jump goes: his head a foot forward and down within seven frames of leaving the ground, up at 3 m/s)
    const throwing = [0, 0, 0.17, 0.45, 0.73, 0.92, 1], seen: THREE.Vector3[] = [];
    let y = 0, v = 0;
    for (let i = 0; i < 170; i++) {
      if (i === 100) v = 3;
      y = Math.max(0, y + v * dt); v = y > 0 ? v - 9.8 * dt : 0;
      const k = i < 100 ? 0 : throwing[Math.min(6, i - 100)]!;
      feet.set(0, y, i * dt * 4.5); head.set(0, y + 1.6 - 0.35 * k, feet.z + 0.03 + 0.33 * k);
      camera.position.set(0, 2, feet.z - 3);
      eyes.update(dt, true, feet, head, 1, Math.PI, EYE_PITCH.level, 4.5);
      if (i > 60) seen.push(camera.position.clone());
    }
    const jolt = Math.max(...seen.slice(2).map((q, i) => q.clone().addScaledVector(seen[i + 1]!, -2).add(seen[i]!).length() / dt / dt));
    // (it was 110 m/s²)
    expect(jolt).toBeLessThan(90);
  });

  it("steps sideways and back facing the way you look, and simply goes on ahead", () => {
    expect(sidestep(0, 1, true)).toBe(false);
    expect(sidestep(1, 0, false)).toBe(true);
    expect(sidestep(0, -1, false)).toBe(true);
    expect(sidestep(0, 0, false)).toBe(true);
    // (in between, on with what it's doing)
    expect(sidestep(Math.sin(0.5), Math.cos(0.5), true)).toBe(true);
    expect(sidestep(Math.sin(0.5), Math.cos(0.5), false)).toBe(false);
  });

  it("starts behind you, and is kept", () => {
    const kept = new Map<string, string>(), store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } as unknown as Storage;
    const o = new Options(store);
    expect(o.get("gameplay.walkView")).toBe("behind");
    o.set("gameplay.walkView", "eyes");
    expect(new Options(store).get("gameplay.walkView")).toBe("eyes");
  });
});
