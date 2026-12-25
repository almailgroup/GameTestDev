import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { CharacterAssets } from "../src/engine/character/assets";
import { Crowd, type Walker } from "../src/playground/crowd/Crowd";
import { FootMap } from "../src/playground/crowd/footmap";
import { playerAssets } from "./helpers/character";
import { seeded } from "./helpers/puppets";

/**
 * Frames in which no time goes by: the game paused, or waiting for the ground to come in. The animation is asked for
 * them all the same, with a step of 0. Nobody may move in them, and nobody may come out of them without a place.
 * (A clip taken in such a frame divided nothing by nothing: that person's position was no number from then on, and the
 * next one to look for a way to them looked for ever.)
 */
let assets: CharacterAssets;
beforeAll(async () => { assets = await playerAssets(); }, 60000);

const UP = new THREE.Vector3(0, 1, 0), N = 10, STEP = 1 / 60;
const placed = (w: Walker): boolean => {
  const p = w.c.root.position;
  let ok = Number.isFinite(p.x + p.y + p.z + w.heading + w.v);
  w.c.root.traverse(b => { if ((b as THREE.Bone).isBone && !Number.isFinite(b.quaternion.x + b.quaternion.w + b.position.x)) ok = false; });
  return ok;
};

/** Ten people, half of them setting off and the other half stopping every 2 s, with a frame's length of `dtOf(i)`. */
function street(dtOf: (i: number) => number, frames = 420, each?: (i: number, crowd: Crowd) => void): Crowd {
  const chance = vi.spyOn(Math, "random").mockImplementation(seeded(9));
  const crowd = new Crowd(new THREE.Scene(), assets), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500);
  crowd.ground = () => ({ y: 0, normal: UP });
  crowd.zone = { x0: -200, x1: 200, z0: -5000, z1: 5000 };
  crowd.avoid.set(0, 0, -3000);
  crowd.fill(N, 3);
  crowd.people.forEach((w, i) => { w.c.root.position.set((i - N / 2) * 0.9, 0, 0); Object.assign(w, { heading: 0, mode: i % 2 ? "walk" : "stand", v: 0, party: undefined, until: 0 }); });
  for (let i = 0; i < frames; i++) {
    let z = 0;
    crowd.people.forEach((w, k) => {
      const p = w.c.root.position, walk = (Math.floor(i / 130) + k) % 2;
      w.mode = walk ? "walk" : "stand";
      w.target.set((k - N / 2) * 0.9, walk ? p.z + 60 : p.z);
      z += (p.z || 0) / N;
    });
    cam.position.set(0, 2, z - 6); cam.lookAt(0, 1, z); cam.updateMatrixWorld(true);
    crowd.update(dtOf(i), cam);
    each?.(i, crowd);
  }
  chance.mockRestore();
  return crowd;
}

describe("frames in which no time goes by", () => {
  const cases: [string, (i: number) => number][] = [
    ["the ground isn't in yet as they're made", i => (i < 5 ? 0 : STEP)],
    ["paused just as they set off", i => (i >= 129 && i < 160 ? 0 : STEP)],
    ["one frame of none as they set off", i => (i === 130 ? 0 : STEP)],
    ["one now and then", i => (i % 7 === 3 ? 0 : STEP)],
    ["next to none now and then", i => (i % 5 ? STEP : 1e-7)],
  ];
  for (const [name, dtOf] of cases) it(`${name}: everybody still has a place, and gets on`, () => {
    const crowd = street(dtOf);
    expect(crowd.people.filter(w => !placed(w)).length).toBe(0);
    expect(crowd.people.filter(w => w.c.root.position.z > 1).length).toBeGreaterThan(N / 2);
  }, 60000);

  it("nobody moves while it's paused, and they go on after at the pace they had", () => {
    let was: number[] = [], pace: number[] = [], most = 0, jolt = 0;
    street(i => (i >= 200 && i < 230 ? 0 : STEP), 236, (i, crowd) => {
      const at = crowd.people.map(w => w.c.root.position.z);
      if (i >= 200 && i < 230) at.forEach((z, k) => { most = Math.max(most, Math.abs(z - was[k]!)); });
      if (i === 199) pace = at.map((z, k) => (z - was[k]!) / STEP);
      if (i === 230) at.forEach((z, k) => { jolt = Math.max(jolt, Math.abs((z - was[k]!) / STEP - pace[k]!)); });
      was = at;
    });
    expect(Math.max(...pace)).toBeGreaterThan(0.8);
    expect(most).toBe(0);
    expect(jolt).toBeLessThan(0.35);
  }, 60000);

  it("a way asked for from nowhere, or to nowhere, is given up at once", () => {
    const foot = new FootMap(() => 0);
    expect(foot.way(NaN, 0, 5, 5)).toBe(false);
    expect(foot.way(0, 0, NaN, 5)).toBe(false);
    expect(foot.path(NaN, 0, 5, 5)).toBe(null);
    expect(foot.path(0, 0, 5, NaN)).toBe(null);
  });
});
