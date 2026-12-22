import * as THREE from "three";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Character } from "../src/engine/character/Character";
import type { CharacterAssets } from "../src/engine/character/assets";
import { Crowd } from "../src/playground/crowd/Crowd";
import { playerAssets } from "./helpers/character";
import { seeded } from "./helpers/puppets";

/** What a crowd does without when nobody would see it (playground/crowd/Crowd.ts). */

let assets: CharacterAssets;
beforeAll(async () => { assets = await playerAssets() as CharacterAssets; }, 60000);
// (chance the same every run)
beforeEach(() => { vi.spyOn(Math, "random").mockImplementation(seeded(77)); });
afterEach(() => { vi.restoreAllMocks(); Character.robesOff = 0; });

const STEP = 1 / 60;

describe("a crowd", () => {
  it("goes about behind your back without being posed, and is walking when you turn round", () => {
    const crowd = new Crowd(new THREE.Scene(), assets), camera = new THREE.PerspectiveCamera(55, 1.6, 0.1, 500), view = new THREE.Frustum();
    crowd.ground = () => ({ y: 0, normal: new THREE.Vector3(0, 1, 0) });
    crowd.fill(8, 5);
    const all = crowd.people, mid = all.reduce((a, w) => a.add(w.c.root.position), new THREE.Vector3()).divideScalar(all.length);
    camera.position.set(mid.x, 1.7, mid.z - 40);
    const step = (secs: number, to: number, each?: () => void) => {
      camera.lookAt(mid.x, 1.2, mid.z - 40 + to);
      for (let t = 0; t < secs; t += STEP) {
        crowd.update(STEP, camera);
        camera.updateMatrixWorld();
        view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        for (const w of all) w.c.cullTo(view);
        each?.();
      }
    };
    step(1, 40);
    step(0.5, -40);
    const thigh = all.map(w => w.c.bone("thigh_l")!.quaternion.clone()), was = all.map(w => w.c.root.position.clone());
    step(3, -40);
    expect(all.every(w => w.c.resting)).toBe(true);
    all.forEach((w, i) => expect(w.c.bone("thigh_l")!.quaternion.equals(thigh[i]!), `${i}`).toBe(true));
    expect(all.filter((w, i) => w.c.root.position.distanceTo(was[i]!) > 0.8).length).toBeGreaterThan(3);
    // in sight again: posed that very frame, and on their feet from the first
    let low = 9, high = 0;
    const seen = new Set<number>(), last = all.map(w => w.c.bone("thigh_l")!.quaternion.clone());
    step(1, 40, () => {
      all.forEach((w, i) => {
        if (!w.c.inView) return;
        expect(w.c.resting).toBe(false);
        const q = w.c.bone("thigh_l")!.quaternion;
        if (!seen.has(i) && w.v > 0.5) expect(q.equals(last[i]!)).toBe(false);
        seen.add(i);
        // (walking, one foot or the other is down: its ankle's joint a few cm above the ground, up to a hand with the heel up)
        if (w.v > 2) return;
        const foot = Math.min(...["foot_l", "foot_r"].map(n => w.c.bone(n)!.getWorldPosition(new THREE.Vector3()).y));
        low = Math.min(low, foot);
        high = Math.max(high, foot);
      });
    });
    expect(seen.size).toBeGreaterThan(3);
    expect(low).toBeGreaterThan(0.02);
    expect(high).toBeLessThan(0.2);
  }, 60000);

  it("has fewer robes hang by themselves while frames run long, and all of them again after", () => {
    const crowd = new Crowd(new THREE.Scene(), assets), camera = new THREE.PerspectiveCamera();
    let now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const frames = (n: number, ms: number) => { for (let i = 0; i < n; i++) { now += ms; crowd.update(ms / 1000, camera); } };
    frames(120, 16);
    expect(Character.robesOff).toBe(0);
    // (a single hitch is nothing)
    frames(1, 150);
    frames(60, 16);
    expect(Character.robesOff).toBe(0);
    frames(100, 60);
    expect(Character.robesOff).toBeGreaterThan(2);
    frames(1000, 60);
    expect(Character.robesOff).toBe(Character.robes);
    frames(1500, 16);
    expect(Character.robesOff).toBe(0);
  });
});
