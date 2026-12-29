import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Character } from "../src/engine/character/Character";
import type { CharacterAssets } from "../src/engine/character/assets";
import { personFor } from "../src/engine/character/people/look";
import type { Cloak } from "../src/engine/character/people/cloak";
import { playerBody } from "../src/engine/character/people/player";
import { Crowd, IDLE_BREAKS } from "../src/playground/crowd/Crowd";
import { actAssets, Bench } from "./helpers/bench";
import { seeded } from "./helpers/puppets";
import { RobeOverHands, withPeople } from "./helpers/robe";

/**
 * A robe stands well off the hips. The hands hang outside it, in sight: hung beside the hips themselves, as in
 * trousers, they were inside the cloth, and somebody standing in a dishdasha had no hands at all.
 */
let assets: CharacterAssets;
beforeAll(async () => { assets = await withPeople(await actAssets(["idle", "idle-relaxed", "lookat"])); }, 60000);

describe("the hands of somebody in a robe", () => {
  it("are outside it, the player's, standing about and walking off", async () => {
    const b = await Bench.make(assets, playerBody("dishdasha", 1459, true)), p = b.start(0, 0), robe = new RobeOverHands(p.character);
    const most = [0, 0], held = p as unknown as { nextBreak: number };
    let n = 0;
    const see = () => {
      held.nextBreak = 1e9;
      robe.frame();
      if (n++ % 20 || n < 60) return false;
      robe.hidden().share.forEach((x, i) => { most[i] = Math.max(most[i]!, x); });
      return false;
    };
    b.hold(14, {}, "stand", see);
    expect(Math.max(...most), "standing").toBeLessThan(0.1);
    // (92 … 98 of each hundred points of both hands were inside it)
    most.fill(0);
    b.hold(3, { z: 1, mode: "walk" }, "walk", see);
    expect(Math.max(...most), "walking").toBeLessThan(0.1);
    b.p.dispose();
  }, 90000);

  it("and those of the people in the street, thin and heavy, in dishdashas and abayas", () => {
    const chance = vi.spyOn(Math, "random").mockImplementation(seeded(7)), up = new THREE.Vector3(0, 1, 0), eye = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500), crowd = new Crowd(new THREE.Scene(), assets);
    crowd.ground = () => ({ y: 0, normal: up });
    crowd.zone = { x0: -400, x1: 400, z0: -5000, z1: 5000 };
    crowd.avoid.set(0, 0, -3000);
    const N = 10;
    crowd.fill(N, 3);
    const robes = crowd.people.map((w, i) => {
      const woman = i >= 7, p = personFor(100 + i * 7, { sex: woman ? "female" : "male", dress: woman ? "abaya" : "dishdasha" });
      p.weight = [0, 0.8, -0.6, 0.3, 0, 1, -0.2, 0, 0.7, -0.5][i]!;
      w.c.apply(p);
      w.stance = w.bearing = undefined;
      w.c.root.position.set((i - N / 2) * 1.6, 0, 0);
      Object.assign(w, { heading: 0, face: 0, mode: "stand", v: 0, party: undefined, until: 1e9, carry: undefined, cup: undefined, fidget: 0 });
      return new RobeOverHands(w.c);
    });
    const sum = robes.map(() => [0, 0]);
    let n = 0;
    for (let i = 0; i < 60 * 8; i++) {
      // (nothing done with the hands but hang)
      for (const w of crowd.people) { w.mode = "stand"; w.fidgetUntil = 0; if (w.bearing) w.bearing.hands = () => {}; }
      eye.position.set(0, 2, -6); eye.lookAt(0, 1, 0); eye.updateMatrixWorld(true);
      crowd.update(1 / 60, eye);
      if (i > 180) for (const r of robes) r.frame();
      if (i > 240 && i % 40 === 0) { n++; robes.forEach((r, k) => r.hidden().share.forEach((x, s) => { sum[k]![s]! += x; })); }
    }
    chance.mockRestore();
    sum.forEach((s, k) => expect(Math.max(...s) / n, `person ${k}: ${s.map(x => (x / n).toFixed(2))}`).toBeLessThan(0.15));
  }, 90000);

  it.each([["on the flat", 0], ["with a foot up on a step", 0.16]] as const)("and through every fidget, look round and stretch they're given while they stand, %s", (_, step) => {
    const chance = vi.spyOn(Math, "random").mockImplementation(seeded(11)), up = new THREE.Vector3(0, 1, 0), eye = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500), crowd = new Crowd(new THREE.Scene(), assets);
    // (the step's under one foot, or under the toes: a leg that's up spreads the robe)
    crowd.ground = (x: number, z: number) => { const k = Math.round(x / 1.6 + 4.5), dx = x - (k - 4.5) * 1.6, dz = z - Math.round(z / 1.6) * 1.6; return { y: (k % 2 ? dx > 0.02 : dz > 0.05) ? step : 0, normal: up }; };
    crowd.zone = { x0: -400, x1: 400, z0: -5000, z1: 5000 };
    crowd.avoid.set(0, 0, -3000);
    const clips = IDLE_BREAKS.filter(n => assets.clips.has(n)), N = clips.length;
    expect(N).toBeGreaterThan(15);
    crowd.fill(N, 3);
    // (every robe hangs, not just the eight nearest)
    const hung = Character.robes;
    Character.robes = N;
    const robes = crowd.people.map((w, i) => {
      const p = personFor(300 + i * 7, { dress: (["abaya", "dishdasha", "niqab"] as const)[i % 3]! });
      w.c.apply(p);
      w.stance = w.bearing = undefined;
      // (all of them near enough for their hands to be seen to)
      w.c.root.position.set(((i % 10) - 4.5) * 1.6, 0, Math.floor(i / 10) * 1.6);
      w.c.root.rotation.y = 0;
      Object.assign(w, { heading: 0, face: 0, mode: "stand", v: 0, party: undefined, until: 1e9, carry: undefined, cup: undefined, fidget: 0 });
      return new RobeOverHands(w.c);
    });
    const most = robes.map(() => [0, 0]), sum = robes.map(() => [0, 0]);
    let n = 0;
    for (let i = 0; i < 60 * 9; i++) {
      crowd.people.forEach((w, k) => {
        w.mode = "stand"; w.fidgetUntil = 1e9;
        if (w.bearing) w.bearing.hands = () => {};
        if (i === 0) w.c.play(clips[k]!, 0);
      });
      eye.position.set(0, 2, -6); eye.lookAt(0, 1, 0); eye.updateMatrixWorld(true);
      crowd.update(1 / 60, eye);
      if (i > 60) for (const r of robes) r.frame();
      if (i > 120 && i % 30 === 0) { n++; robes.forEach((r, k) => r.hidden().share.forEach((x, s) => { sum[k]![s]! += x; most[k]![s] = Math.max(most[k]![s]!, x); })); }
    }
    chance.mockRestore();
    Character.robes = hung;
    // (as the clips have them, up to 84 of each hundred points of a hand went in)
    const bad = clips.map((c, k) => [Math.max(...most[k]!), Math.max(...sum[k]!) / n, `${c} ${crowd.people[k]!.c.params.look.wear!.dress}`] as const).filter(([m, a]) => m > 0.15 || a > 0.05);
    expect(bad).toEqual([]);
  }, 180000);
});

describe("the robe of somebody sitting", () => {
  it("goes over the knees and down, with the feet drawn back too: no lump of it hung on the front of a shin", async () => {
    const b = await Bench.make(assets, playerBody("dishdasha", 965, false)), p = b.start(-10, 0.95, 0), robe = new RobeOverHands(p.character), see = () => { robe.frame(); return false; };
    b.hold(0.4, {}, "stand", see);
    expect(p.sitDown({ x: -10, y: 0, z: 0, yaw: 0 })).toBe(true);
    b.hold(5, {}, "sit", see);
    // (over the thighs and the knees it lies as they do: 19 cm from there, a hand's length down the shin, before)
    const { p: at, aim, drape: { cols } } = (p.character as unknown as { person: { cloak: { p: Float64Array; aim: Float64Array; drape: Cloak["drape"] } } }).person.cloak, y = (q: number) => at[(5 * cols + q) * 3 + 1]!;
    let mean = 0, most = 0;
    for (let q = 0; q < cols; q++) mean += y(q) / cols;
    for (let q = 0; q < cols; q++) if (y(q) > mean) for (let i = (4 * cols + q) * 3; i < 9 * cols * 3; i += cols * 3) most = Math.max(most, Math.hypot(at[i]! - aim[i]!, at[i + 1]! - aim[i + 1]!, at[i + 2]! - aim[i + 2]!));
    expect(most).toBeLessThan(0.13);
    b.p.dispose();
  }, 90000);

  it("has the hands lying on it: neither up in the air nor in under it", async () => {
    for (const body of [playerBody("dishdasha", 965, false), personFor(12, { dress: "dishdasha", winter: false }), personFor(41, { dress: "dishdasha", winter: true })]) {
      const b = await Bench.make(assets, body), p = b.start(-10, 0.95, 0), robe = new RobeOverHands(p.character), see = () => { robe.frame(); return false; };
      b.hold(0.4, {}, "stand", see);
      expect(p.sitDown({ x: -10, y: 0, z: 0, yaw: 0 })).toBe(true);
      b.hold(5, {}, "sit", see);
      expect(Math.max(...robe.under()), `${body.weight}`).toBeLessThan(0.12);
      const net = (p.character as unknown as { person: { cloak: { p: Float64Array } } }).person.cloak.p, root = p.character.root.position;
      for (const side of ["l", "r"]) {
        const palm = p.character.bone(`middle_01_${side}`)!.getWorldPosition(new THREE.Vector3()).sub(root);
        let near = Infinity;
        for (let i = 0; i < net.length; i += 3) near = Math.min(near, Math.hypot(net[i]! - palm.x, net[i + 1]! - palm.y, net[i + 2]! - palm.z));
        expect(near, `${body.weight} ${side}`).toBeLessThan(0.07);
      }
      b.p.dispose();
    }
  }, 120000);
});
