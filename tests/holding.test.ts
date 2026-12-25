import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gripAt } from "../src/engine/animation/Hands";
import type { Character } from "../src/engine/character/Character";
import { Carried } from "../src/playground/crowd/Carried";
import { Crowd, type Walker } from "../src/playground/crowd/Crowd";
import { playerAssets } from "./helpers/character";
import { seeded } from "./helpers/puppets";

/** What's carried is in the fingers that hold it, and the arm and the shoulder know it. */
beforeEach(() => { vi.spyOn(Math, "random").mockImplementation(seeded(5)); });
afterEach(() => { vi.restoreAllMocks(); });

const at = (c: Character, n: string) => c.bone(n)!.getWorldPosition(new THREE.Vector3());
/** how closed the left (or right) hand is: a fingertip to its own knuckle, over how long that finger is */
const closed = (c: Character, s: "l" | "r") => { let k = 0; for (const f of ["index", "middle", "ring", "pinky"]) { const a = at(c, `${f}_01_${s}`), b = at(c, `${f}_02_${s}`), d = at(c, `${f}_03_${s}`); k += b.clone().sub(a).normalize().dot(d.clone().sub(b).normalize()) / 4; } return Math.acos(k); };

async function held(walk: boolean, carry: ("bag" | "phone" | "cup" | null)[], load = 0.9) {
  const scene = new THREE.Scene(), crowd = new Crowd(scene, await playerAssets()), up = new THREE.Vector3(0, 1, 0), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500);
  crowd.ground = () => ({ y: 0, normal: up }) as never;
  crowd.zone = { x0: -300, x1: 300, z0: -300, z1: 300 };
  crowd.avoid.set(0, 0, -200);
  crowd.fill(carry.length, 3);
  const carried = new Carried(scene, 8);
  crowd.people.forEach((w: Walker, i) => {
    w.c.root.position.set(i * 1.6, 0, 0); w.heading = 0; w.party = undefined; w.mode = walk ? "walk" : "stand"; w.until = 1e9; w.fidget = 0;
    w.persona = { ...w.persona, stops: 0 };
    if (walk) w.target.set(i * 1.6, 250);
    if (carry[i] === "cup") w.cup = "coffee"; else if (carry[i]) w.carry = carry[i] as "bag" | "phone";
    // (the same heavy bag for whoever has one)
    w.bagHue = load / 31;
  });
  const step = () => { const p = crowd.people[0]!.c.root.position; cam.position.set(2, 1.6, p.z + 5); cam.lookAt(2, 1, p.z); cam.updateMatrixWorld(true); crowd.update(1 / 60, cam); for (const w of crowd.people) w.c.root.updateMatrixWorld(true); carried.update(crowd.people); };
  for (let i = 0; i < 240; i++) step();
  return { people: crowd.people, carried, step };
}
/** the nearest of what's drawn to `p`, m */
const near = (m: THREE.InstancedMesh, p: THREE.Vector3) => { let d = Infinity; const x = new THREE.Matrix4(), v = new THREE.Vector3(); for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, x); d = Math.min(d, v.setFromMatrixPosition(x).distanceTo(p)); } return d; };

describe("holding things", () => {
  it("shows for whoever has one, met anybody or not, in the hook of the fingers", async () => {
    const { people, carried } = await held(false, ["bag", "phone", "cup", null]), p = new THREE.Vector3();
    expect(carried.bags.count + carried.thin.count).toBe(1);
    expect(carried.phones.count).toBe(1);
    expect(carried.cups.count).toBe(1);
    const [bag, phone, cup, free] = people.map(w => w.c) as [Character, Character, Character, Character];
    expect(Math.min(near(carried.bags, gripAt(bag.bone("hand_l")!, true, "handle", bag.scale, p)), near(carried.thin, p))).toBeLessThan(0.005);
    expect(near(carried.phones, gripAt(phone.bone("hand_l")!, true, "phone", phone.scale, p))).toBeLessThan(0.005);
    expect(near(carried.cups, at(cup, "middle_02_r"))).toBeLessThan(0.11);
    // (fingers shut round a handle, open for nothing)
    expect(closed(bag, "l")).toBeGreaterThan(closed(free, "l") + 0.5);
    expect(closed(cup, "r")).toBeGreaterThan(closed(free, "r") + 0.12);
  }, 60000);

  it("a heavy bag pulls that shoulder down and stills that arm; the other swings on", async () => {
    // (the same man, with it and without)
    const swing: { l: number[]; r: number[]; low: number }[] = [];
    for (const what of ["bag", null] as const) {
      vi.spyOn(Math, "random").mockImplementation(seeded(5));
      const { people, step } = await held(true, [what]), w = people[0]!, s = { l: [1e9, -1e9], r: [1e9, -1e9], low: 0 };
      swing.push(s);
      for (let i = 0; i < 180; i++) {
        step();
        for (const e of ["l", "r"] as const) { const z = at(w.c, `hand_${e}`).z - at(w.c, `upperarm_${e}`).z; s[e] = [Math.min(s[e][0]!, z), Math.max(s[e][1]!, z)]; } s.low += (at(w.c, "upperarm_r").y - at(w.c, "upperarm_l").y) / 180;
      }
    }
    const [bag, free] = swing.map(s => ({ l: s.l[1]! - s.l[0]!, r: s.r[1]! - s.r[0]!, low: s.low })) as [{ l: number; r: number; low: number }, { l: number; r: number; low: number }];
    expect(bag.l).toBeLessThan(free.l * 0.6);
    expect(bag.r).toBeGreaterThan(bag.l * 1.5);
    expect(bag.low).toBeGreaterThan(free.low + 0.015);
  }, 60000);
});
