import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Crowd } from "../src/playground/crowd/Crowd";
import { playerAssets } from "./helpers/character";
import { seeded, street } from "./helpers/puppets";

/** What people notice: a horn, a car that nearly had them, each other. */
beforeEach(() => { vi.spyOn(Math, "random").mockImplementation(seeded(5)); });
afterEach(() => { vi.restoreAllMocks(); });

/** `n` of them stood in a row up +z from (0, 5), 5 m apart, the rest left out of it */
function row(n: number) {
  const s = street(n, {}, 3), people = s.crowd.people;
  people.forEach((w, i) => { s.crowd.place(w, 0, 5 + i * 5, 0, 0); w.away = false; });
  return { ...s, people };
}

describe("people notice", () => {
  it("a horn: those near look round at it, whoever's in the road before it hurries, and nobody a street away minds", () => {
    const { crowd, people } = row(12);
    people[1]!.onRoad = true;
    crowd.horn(0, 0, 0);
    expect(people.slice(0, 3).every(w => (w.alertTill ?? 0) > 0)).toBe(true);
    expect(people.filter(w => w.c.root.position.z > 27).some(w => (w.alertTill ?? 0) > 0)).toBe(false);
    expect(people[1]!.hurry ?? 0).toBeGreaterThan(2);
    expect(people[0]!.hurry ?? 0).toBe(0);
    // (leant on, it doesn't set them off again and again)
    const till = people[0]!.alertTill;
    crowd.horn(0, 0, 0);
    expect(people[0]!.alertTill).toBe(till);
  });

  it("you: a face a few steps ahead, for a moment, then not again for a while; never one behind", () => {
    const { crowd, people, camera } = row(1);
    const me = new THREE.Vector3(0, 0, 2.5), looks: boolean[] = [];
    void people;
    for (let i = 0; i < 20 * 20; i++) { crowd.update(1 / 20, camera); people[0]!.c.root.position.set(0, 0, 5); looks.push(!!crowd.met(me, 0)); }
    const on = looks.filter(Boolean).length / 20;
    expect(on).toBeGreaterThan(1);
    expect(on).toBeLessThan(7);
    for (let i = 0; i < 200; i++) { crowd.update(1 / 20, camera); people[0]!.c.root.position.set(0, 0, 5); expect(crowd.met(me, Math.PI)).toBe(null); }
  });

  it("with bodies: a horn turns their heads to it, and at no picture does a head jump", async () => {
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500);
    cam.position.set(0, 1.8, -3); cam.lookAt(0, 1.2, 12); cam.updateMatrixWorld(true);
    const crowd = new Crowd(scene, await playerAssets()), up = new THREE.Vector3(0, 1, 0);
    crowd.ground = () => ({ y: 0, normal: up }) as never;
    crowd.zone = { x0: -5, x1: 5, z0: 1, z1: 12 };
    crowd.avoid.set(0, 0, -30);
    crowd.fill(8, 3);
    for (let i = 0; i < 1500 && (i < 240 || !crowd.people.some(w => w.mode === "stand" && w.bearing)); i++) crowd.update(1 / 60, cam);
    const still = crowd.people.filter(w => w.mode === "stand" && w.bearing), q = new THREE.Quaternion(), was = new Map(still.map(w => [w, w.c.bone("Head")!.getWorldQuaternion(new THREE.Quaternion())]));
    expect(still.length).toBeGreaterThan(0);
    // from their left, close by each: the first of them
    const w = still[0]!, p = w.c.root.position, h = w.heading;
    crowd.horn(p.x + Math.sin(h + 1) * 4, p.z + Math.cos(h + 1) * 4, 0);
    // (somebody who sets off meanwhile turns as their recorded start has it, head first: quick, but it gathers and dies down
    // over a third of a second. A jump is a speed that's there all at once, for anybody)
    const went = new Map<object, number>();
    let most = 0, round = 0, jolt = 0;
    for (let i = 0; i < 60; i++) {
      crowd.update(1 / 60, cam);
      scene.updateMatrixWorld(true);
      for (const [x, o] of was) { x.c.bone("Head")!.getWorldQuaternion(q); const v = q.angleTo(o) * 57.3 * 60; if (x.mode === "stand") most = Math.max(most, v); jolt = Math.max(jolt, Math.abs(v - (went.get(x) ?? 0))); went.set(x, v); o.copy(q); }
      round = Math.max(round, w.bearing?.lookYaw ?? 0);
    }
    expect(round).toBeGreaterThan(0.6);
    expect(most).toBeLessThan(500);
    // (setting off is the quickest there is: some 270)
    expect(jolt).toBeLessThan(300);
  });
});
