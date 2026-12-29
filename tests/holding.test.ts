import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Bearing } from "../src/engine/animation/Bearing";
import { gripAt } from "../src/engine/animation/Hands";
import { phoneIn } from "../src/engine/animation/phone";
import type { Character } from "../src/engine/character/Character";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import type { Player } from "../src/engine/player/Player";
import { Carried } from "../src/playground/crowd/Carried";
import { CityLife } from "../src/playground/crowd/CityLife";
import { Crowd, type Walker } from "../src/playground/crowd/Crowd";
import { actAssets, Bench } from "./helpers/bench";
import { playerAssets } from "./helpers/character";
import { seeded } from "./helpers/puppets";

/** What's carried is in the fingers that hold it, and the arm and the shoulder know it. */
beforeEach(() => { vi.spyOn(Math, "random").mockImplementation(seeded(5)); });
afterEach(() => { vi.restoreAllMocks(); });

const at = (c: Character, n: string) => c.bone(n)!.getWorldPosition(new THREE.Vector3());
/** how closed the left (or right) hand is: a fingertip to its own knuckle, over how long that finger is */
const closed = (c: Character, s: "l" | "r") => { let k = 0; for (const f of ["index", "middle", "ring", "pinky"]) { const a = at(c, `${f}_01_${s}`), b = at(c, `${f}_02_${s}`), d = at(c, `${f}_03_${s}`); k += b.clone().sub(a).normalize().dot(d.clone().sub(b).normalize()) / 4; } return Math.acos(k); };

/** the crowd each walker's in */
const whose = new WeakMap<Walker, Crowd>();
/** the player, standing, his phone out */
async function stood(): Promise<Player> {
  const b = await Bench.make(await actAssets()), p = b.start(0, 0);
  b.hold(2, {});
  (p as unknown as { phoneFor: number }).phoneFor = 12;
  b.hold(2.5, {});
  return p;
}

async function held(walk: boolean, carry: ("bag" | "phone" | "cup" | null)[], load = 0.9, world?: PhysicsWorld) {
  const scene = new THREE.Scene(), crowd = new Crowd(scene, await playerAssets(), world), up = new THREE.Vector3(0, 1, 0), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500);
  crowd.ground = () => ({ y: 0, normal: up }) as never;
  crowd.zone = { x0: -300, x1: 300, z0: -300, z1: 300 };
  crowd.avoid.set(0, 0, -200);
  crowd.fill(carry.length, 3);
  for (const w of crowd.people) whose.set(w, crowd);
  const carried = new Carried(scene, 8);
  crowd.people.forEach((w: Walker, i) => {
    w.c.root.position.set(i * 1.6, 0, 0); w.heading = 0; w.party = undefined; w.mode = walk ? "walk" : "stand"; w.until = 1e9; w.fidget = 0;
    // (their arms their own: nobody walking with their hands behind them, or their own phone out)
    w.persona = { ...w.persona, stops: 0, walks: null, own: null };
    if (walk) w.target.set(i * 1.6, 250);
    if (carry[i] === "cup") w.cup = "coffee"; else if (carry[i]) w.carry = carry[i] as "bag" | "phone";
    // (the same heavy bag for whoever has one)
    w.bagHue = load / 31;
  });
  // (nor folding them, whoever has nothing)
  const step = () => { crowd.people.forEach((w, i) => { const b = w.bearing; if (!carry[i] && b && !Object.hasOwn(b, "hands")) b.hands = (what, secs) => { if (what === "phone" || what === "call") Bearing.prototype.hands.call(b, what, secs); }; }); const p = crowd.people[0]!.c.root.position; cam.position.set(2, 1.6, p.z + 5); cam.lookAt(2, 1, p.z); cam.updateMatrixWorld(true); crowd.update(1 / 60, cam); for (const w of crowd.people) w.c.root.updateMatrixWorld(true); carried.update(crowd.people); };
  for (let i = 0; i < 240; i++) step();
  return { people: crowd.people, carried, step };
}
/** the nearest of what's drawn to `p`, m */
const near = (m: THREE.InstancedMesh, p: THREE.Vector3) => { let d = Infinity; const x = new THREE.Matrix4(), v = new THREE.Vector3(); for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, x); d = Math.min(d, v.setFromMatrixPosition(x).distanceTo(p)); } return d; };

describe("holding things", () => {
  it("a coffee to take away isn't for joggers: nobody runs with a paper cup", () => {
    const give = (CityLife.prototype as unknown as { give(w: Walker, what: "coffee"): void }).give, who = (kind: string) => ({ persona: { kind } }) as unknown as Walker;
    const runs = who("jogger"), walks = who("commuter");
    give(runs, "coffee"); give(walks, "coffee");
    expect(runs.cup).toBeUndefined();
    expect(walks.cup).toBe("coffee");
  });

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

  it("one phone, held one way: the player's and a walker's, read upright before the eyes and at the ear to the mouth", async () => {
    const { people, carried, step } = await held(false, ["phone", null]), [reader, caller] = people as [Walker, Walker], m = new THREE.Matrix4(), AT = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), TURN = new THREE.Quaternion(), S = new THREE.Vector3();
    const player = await stood();
    const mine = (player as unknown as { phone: THREE.Mesh }).phone;
    expect(mine.visible).toBe(true);
    // (the same thing)
    const shape = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return [g.getAttribute("position").count, ...g.boundingBox!.getSize(new THREE.Vector3()).toArray()]; };
    expect(shape(carried.phones.geometry)).toEqual(shape(mine.geometry));
    // (lying in the hand the same way, and reading, its top up and its face to theirs)
    const read = (c: Character) => {
      phoneIn(c.bone("hand_l")!, c.scale, P, Q);
      expect(AT.distanceTo(P)).toBeLessThan(0.005);
      expect(TURN.angleTo(Q)).toBeLessThan(0.02);
      expect(new THREE.Vector3(0, 1, 0).applyQuaternion(TURN).y).toBeGreaterThan(0.75);
      const face = new THREE.Vector3(0, 0, 1).applyQuaternion(TURN), eyes = at(c, "Head").sub(AT).normalize();
      expect(face.dot(eyes)).toBeGreaterThan(0.75);
    };
    mine.updateWorldMatrix(true, false); mine.matrixWorld.decompose(AT, TURN, S);
    expect(S.x).toBeCloseTo(1, 3);
    read(player.character);
    expect(carried.phones.count).toBe(1);
    carried.phones.getMatrixAt(0, m); m.decompose(AT, TURN, S);
    read(reader.c);
    // on a call: against that ear, its foot toward the mouth
    reader.carry = null; caller.phone = "call"; caller.phoneTill = 1e9; caller.persona = { ...caller.persona, own: "phone" };
    for (let i = 0; i < 150; i++) step();
    expect(carried.phones.count).toBe(1);
    carried.phones.getMatrixAt(0, m); m.decompose(AT, TURN, S);
    phoneIn(caller.c.bone("hand_l")!, caller.c.scale, P, Q);
    expect(AT.distanceTo(P)).toBeLessThan(0.005);
    expect(TURN.angleTo(Q)).toBeLessThan(0.02);
    expect(AT.distanceTo(at(caller.c, "Head"))).toBeLessThan(0.17);
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(TURN).y).toBeGreaterThan(0.5);
  }, 90000);

  it("is gone when they're knocked down, and not back in their hand the moment they're up", async () => {
    const world = await PhysicsWorld.create(), { people, carried, step } = await held(false, [null], 0.9, world), w = people[0]!, crowd = whose.get(w)!;
    world.addBox({ x: 200, y: 1, z: 200 }, { x: 0, y: -0.5, z: 0 });
    w.persona = { ...w.persona, own: "phone" }; w.phone = "read"; w.phoneTill = 1e9;
    for (let i = 0; i < 120; i++) step();
    expect(carried.phones.count).toBe(1);
    const at0 = at(w.c, "spine_03");
    crowd.struckBy(at0.clone().add(new THREE.Vector3(0, 0, 0.2)), 0.2, new THREE.Vector3(0, 30, -420));
    let shown = 0, down = 0;
    for (let i = 0; i < 60 * 12; i++) { world.step(1 / 60); crowd.physicsStep(1 / 60); step(); if (w.mode === "physical") down++; if (carried.phones.count) shown++; }
    expect(down).toBeGreaterThan(20);
    expect(w.mode).not.toBe("physical");
    expect(shown).toBe(0);
  }, 90000);
});
