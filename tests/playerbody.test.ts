import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CharacterAssets } from "../src/engine/character/assets";
import { PeopleKit } from "../src/engine/character/people/kit";
import type { BodyParams } from "../src/engine/character/params";
import type { DressName } from "../src/engine/character/people/look";
import { playerBody } from "../src/engine/character/people/player";
import { standKit } from "../src/engine/character/people/stand";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player } from "../src/engine/player/Player";
import { Crowd } from "../src/playground/crowd/Crowd";
import { driverOf, TrafficCabs } from "../src/playground/drive/TrafficCabs";

/** The player as a person of the kit (engine/character/people/player.ts): the real body, clips and physics, no drawing. */

const dir = "public/assets/characters/";
const buf = (f: string) => { const b = readFileSync(dir + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const STEP = 1 / 60;
let world: PhysicsWorld, scene: THREE.Group, kit: PeopleKit;
const clips = new Map<string, THREE.AnimationClip>();

beforeAll(async () => {
  await MeshoptDecoder.ready;
  world = await PhysicsWorld.create();
  world.addBox({ x: 200, y: 1, z: 200 }, { x: 0, y: -0.5, z: 0 });
  scene = (await new GLTFLoader().parseAsync(buf("body-male.glb"), "")).scene;
  for (const g of ["idle", "walk-neutral", "run-neutral", "ragdoll"]) for (const c of await readUnrealPack(buf(`ue/${g}.bin`))) clips.set(c.name, c);
  const blank = new THREE.Texture();
  kit = PeopleKit.read(buf("people/people.bin"), { colour: blank, normal: blank, mask: blank });
}, 60000);
afterAll(() => world.dispose());

const people = () => ({ kit, finest: 0, m: standKit(kit, "m", scene), f: standKit(kit, "f", scene) });
function assets(here: boolean): CharacterAssets {
  const body = { sex: "male" as const, scene, height: 1.8, marks: { neckY: 1.5, neckZ: 0, waistY: 1, kneeY: 0.5, ankleY: 0.1, armX: 0.2, elbowX: 0.45, wristX: 0.7 } };
  return { bodies: { male: body, female: { ...body, sex: "female" } }, mannequin: null, clips, more: Promise.resolve(), waiting: new Set(), people: here ? people() : null };
}
const ground = () => ({ y: 0, normal: new THREE.Vector3(0, 1, 0) });
function run(p: Player, secs: number, each?: () => void): void {
  for (let t = 0; t < secs; t += STEP) { p.fixedStep(STEP); world.step(STEP); p.frame(STEP, 1, ground); each?.(); }
}
const height = (p: Player, bone: string) => { p.character.root.updateMatrixWorld(true); return p.character.bone(bone)!.getWorldPosition(new THREE.Vector3()).y; };

describe("people whose clothes come late", () => {
  it("someone knocked down changes once they're up again, never standing with their arms out", () => {
    const a = assets(false), crowd = new Crowd(new THREE.Scene(), a, world), camera = new THREE.PerspectiveCamera(55, 1.6, 0.1, 500);
    crowd.ground = ground;
    crowd.fill(2, 5);
    camera.position.set(crowd.people[0]!.c.root.position.x, 1.7, crowd.people[0]!.c.root.position.z - 6);
    camera.lookAt(crowd.people[0]!.c.root.position);
    const step = (secs: number, each?: () => void) => { for (let t = 0; t < secs; t += STEP) { crowd.update(STEP, camera); world.step(STEP); crowd.physicsStep(STEP); crowd.draw(1); each?.(); } };
    step(0.5);
    const [w, other] = [crowd.people[0]!, crowd.people[1]!], was = w.c.bone("Head"), theirs = other.c.bone("Head");
    (crowd as unknown as { blow(w: unknown, j: THREE.Vector3, at: THREE.Vector3, stun: number): void }).blow(w, new THREE.Vector3(0, 0, 160), w.c.bone("spine_03")!.getWorldPosition(new THREE.Vector3()), 1);
    step(0.2);
    expect(w.active).toBeDefined();
    a.people = people();
    for (const tell of a.waiting) tell();
    // how far out sideways both hands are from their shoulders, the nearer in of the two: in the pose a body's made in, both are straight
    // out (over half a metre; one alone is thrown out as far as 43 cm by whoever runs off round a corner)
    const wide = (x: typeof w) => { x.c.root.updateMatrixWorld(true); const at = (n: string) => x.c.bone(n)!.getWorldPosition(new THREE.Vector3()), l = at("upperarm_l"), r = at("upperarm_r"), out = l.clone().sub(r).normalize(); return Math.min(at("hand_l").sub(l).dot(out), -at("hand_r").sub(r).dot(out)); };
    let most = 0, down = false;
    step(12, () => { if (w.active) { down = true; expect(w.c.bone("Head")).toBe(was); } if (other.c.bone("Head") !== theirs) most = Math.max(most, wide(other)); if (!w.active && w.c.bone("Head") !== was) most = Math.max(most, wide(w)); });
    expect(down).toBe(true);
    expect(w.c.bone("Head")).not.toBe(was);
    expect(other.c.bone("Head")).not.toBe(theirs);
    expect(most).toBeLessThan(0.4);
  }, 60000);
});

describe("the player in people's clothes", () => {
  it.each([["dishdashaShemagh", 0], ["abaya", 8], ["suit", 16]] as [DressName, number][])("%s: walks, trips, falls about as a body does, and gets up again", (dress, x) => {
    const p = new Player(assets(true), world, playerBody(dress, 7, false), new THREE.Vector3(x, 0, 0));
    run(p, 0.6);
    expect(height(p, "Head")).toBeGreaterThan(1.35);
    p.control({ x: 0, z: 1, mode: "walk", jump: false });
    run(p, 2);
    expect(p.character.root.position.z).toBeGreaterThan(1.5);
    expect(Math.min(height(p, "foot_l"), height(p, "foot_r"))).toBeLessThan(0.2);
    p.control({ x: 0, z: 1, mode: "run", jump: false });
    run(p, 1);
    p.trip();
    expect(p.active).not.toBeNull();
    let low = 9, high = 0;
    p.control({ x: 0, z: 0, mode: "walk", jump: false });
    run(p, 10, () => { const y = height(p, "pelvis"); low = Math.min(low, y); high = Math.max(high, y); });
    // (never through the floor, nor thrown up off it by parts too big for the body)
    expect(low).toBeGreaterThan(0.03);
    expect(high).toBeLessThan(1.35);
    expect(p.active).toBeNull();
    expect(height(p, "Head")).toBeGreaterThan(1.3);
    p.dispose();
  }, 60000);

  it("is dressed when the files come late, on the spot, and its physics goes with the new body", () => {
    const a = assets(false), p = new Player(a, world, playerBody("dishdasha", 7, false), new THREE.Vector3(24, 0, 0));
    run(p, 0.5);
    const was = p.character.bone("Head");
    a.people = people();
    for (const tell of a.waiting) tell();
    expect(p.character.bone("Head")).not.toBe(was);
    run(p, 0.5);
    expect(p.character.root.position.distanceTo(new THREE.Vector3(24, 0, 0))).toBeLessThan(0.1);
    p.trip();
    let moved = 0;
    const at = p.character.bone("Head")!.getWorldPosition(new THREE.Vector3());
    run(p, 1.2, () => { moved = Math.max(moved, p.character.bone("Head")!.getWorldPosition(new THREE.Vector3()).distanceTo(at)); });
    expect(moved).toBeGreaterThan(0.2);
    p.dispose();
  }, 60000);
});

describe("the traffic's drivers", () => {
  it("the car says who's driving: the same person each time, man or woman, whichever body they're given", () => {
    const cabs = new TrafficCabs({ scene: new THREE.Scene(), traffic: { near: () => [] } as never, assets: assets(true), winter: () => true }) as unknown as {
      drivers: unknown[]; takeDriver(cab: { uid: number; wheel: number; parts: object }, now: boolean): { c: { params: BodyParams; dispose(): void }; person: { pelvis: number } }; retire(d: unknown): void;
    };
    const parts = { cabin: { style: "door", side: 0.92, hip: [0.38, 0.62, -0.1], feet: [0.38, 0.28, 0.72], sill: 0.36, top: 1.34, roof: 1.42, door: { hinge: [0.92, 0, 0.98], angle: -1.2, handleOut: [0.95, 0.79, -0.06], gripIn: [0.84, 0.87, 0.45] } } };
    const uids = [1, 4, 5, 8, 11, 12], first = new Map<number, string>();
    expect(new Set(uids.map(u => driverOf(u, true).params.sex)).size).toBe(2);
    // two bodies between six cars, over and over, in another order each time
    for (let round = 0; round < 3; round++) for (let k = 0; k < uids.length; k += 2) {
      const pair = [uids[(k * (round + 1) + round) % 6]!, uids[(k * (round + 1) + round + 1) % 6]!].map(uid => ({ uid, d: cabs.takeDriver({ uid, wheel: 0, parts }, true) }));
      for (const { uid, d } of pair) {
        const is = JSON.stringify([d.c.params, d.person.pelvis.toFixed(4)]);
        expect(JSON.parse(is)[0]).toEqual(JSON.parse(JSON.stringify(driverOf(uid, true).params)));
        expect(is).toBe(first.get(uid) ?? is);
        first.set(uid, is);
      }
      for (const { d } of round % 2 ? pair : pair.reverse()) cabs.retire(d);
    }
    expect(cabs.drivers.length).toBeLessThanOrEqual(2);
  }, 60000);
});
