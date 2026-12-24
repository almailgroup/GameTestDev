import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Bearing, habitOf, PLAIN, type Now, type Rest } from "../src/engine/animation/Bearing";
import { rng } from "../src/engine/character/params";
import type { Character } from "../src/engine/character/Character";
import { player } from "./helpers/character";

const NOW: Now = { yaw: 0, v: 0, turn: 0, on: 1, arms: false };
const at = (c: Character, n: string) => c.bone(n)!.getWorldPosition(new THREE.Vector3());
/** which way the face points: round to the left, and up, against how it does with nothing on it */
const faces = (c: Character) => new THREE.Vector3(0, 0, 1).applyQuaternion(c.bone("Head")!.getWorldQuaternion(new THREE.Quaternion()).multiply(REST));
const REST = new THREE.Quaternion();
const yawOf = (v: THREE.Vector3) => Math.atan2(v.x, v.z);

describe("how somebody carries themselves", () => {
  it("looks round at a thing beside them, the same at any frame rate, without a jolt; and not at what's behind", async () => {
    const c = await player();
    c.bone("Head")!.getWorldQuaternion(REST).invert();
    const ends: number[] = [];
    for (const fps of [20, 60, 165]) {
      const b = new Bearing(c, PLAIN);
      const thing = new THREE.Vector3(4, 1.6, 4);
      let was = 0, most = 0, half = 0;
      for (let i = 1; i <= 2 * fps; i++) {
        c.update(0);
        b.look(thing, 1, 0);
        b.apply(1 / fps, NOW);
        const y = yawOf(faces(c));
        most = Math.max(most, Math.abs(y - was) * fps);
        if (i === Math.round(0.3 * fps)) half = y;
        was = y;
      }
      expect(was).toBeGreaterThan(0.7);
      expect(was).toBeLessThan(0.87);
      // (a head turns three or four hundred degrees a second at the most)
      expect(most * 57.3).toBeLessThan(250);
      ends.push(half);
      // behind them: they look ahead
      for (let i = 0; i < 2 * fps; i++) { c.update(0); b.look(thing.set(0.5, 1.6, -5), 1, 0); b.apply(1 / fps, NOW); }
      expect(Math.abs(yawOf(faces(c)))).toBeLessThan(0.08);
    }
    expect(Math.max(...ends) - Math.min(...ends)).toBeLessThan(0.03);
  });

  it("puts the hands where they belong, and lets them go, without a jump", async () => {
    const c = await player(), s = c.scale;
    c.root.updateMatrixWorld(true);
    const hung = at(c, "hand_l");
    for (const what of ["behind", "clasp", "hips", "chin", "headdress", "watch"] as Rest[]) {
      const b = new Bearing(c, PLAIN), was = { l: hung.clone(), r: at(c, "hand_r") };
      b.hands(what, 3);
      let fastest = 0;
      for (let i = 0; i < 4 * 60; i++) {
        c.update(0);
        b.apply(1 / 60, NOW);
        const l = at(c, "hand_l"), r = at(c, "hand_r");
        if (i) fastest = Math.max(fastest, l.distanceTo(was.l) * 60, r.distanceTo(was.r) * 60);
        was.l.copy(l); was.r.copy(r);
        if (i !== 100) continue;
        const hips = at(c, "spine_02"), head = at(c, "Head"), chest = at(c, "spine_03");
        if (what === "behind") { expect(l.z).toBeLessThan(hips.z - 0.12 * s); expect(r.z).toBeLessThan(hips.z - 0.12 * s); expect(l.distanceTo(r)).toBeLessThan(0.2 * s); }
        else if (what === "clasp") { expect(l.z).toBeGreaterThan(hips.z + 0.15 * s); expect(l.distanceTo(r)).toBeLessThan(0.2 * s); }
        else if (what === "hips") expect(l.x - r.x).toBeGreaterThan(0.33 * s);
        else if (what === "chin") expect(r.distanceTo(head)).toBeLessThan(0.25 * s);
        else if (what === "headdress") { expect(l.distanceTo(head)).toBeLessThan(0.25 * s); expect(r.distanceTo(head)).toBeLessThan(0.25 * s); }
        else { expect(l.z).toBeGreaterThan(chest.z + 0.2 * s); expect(Math.abs(l.y - chest.y)).toBeLessThan(0.1 * s); }
      }
      expect(fastest, what).toBeLessThan(4.5);
      expect(b.doing).toBe(null);
      expect(was.l.distanceTo(hung), what).toBeLessThan(0.03);
    }
  });

  it("jumps at a horn and gets over it", async () => {
    const c = await player(), b = new Bearing(c, PLAIN), up: number[] = [];
    for (let i = 0; i < 180; i++) {
      if (i === 30) b.startle(0, 3, 1);
      c.update(0);
      b.apply(1 / 60, NOW);
      up.push(at(c, "Head").z);
    }
    // (back from it, and up again)
    expect(Math.min(...up.slice(30, 60))).toBeLessThan(up[29]! - 0.02);
    expect(Math.abs(up[179]! - up[29]!)).toBeLessThan(0.01);
  });

  it("makes everyone their own way, and the same one every time", () => {
    const all = Array.from({ length: 40 }, (_, i) => habitOf(rng(i * 7919 + 1), { elder: i % 7 === 0, woman: i % 2 === 0 }));
    expect(habitOf(rng(7920), { woman: false })).toEqual(habitOf(rng(7920), { woman: false }));
    const spread = (f: (h: (typeof all)[number]) => number) => { const x = all.map(f); return Math.max(...x) - Math.min(...x); };
    expect(spread(h => h.stoop)).toBeGreaterThan(0.08);
    expect(spread(h => h.swing[0])).toBeGreaterThan(0.5);
    expect(spread(h => h.swing[0] - h.swing[1])).toBeGreaterThan(0.4);
    for (const h of all) expect(h.stand.length).toBeGreaterThan(0);
  });
});
