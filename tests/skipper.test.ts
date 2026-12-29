import { readFileSync } from "node:fs";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BOAT_KINDS, BOATS, type BoatKind } from "../src/engine/boat/boats";
import type { CharacterAssets } from "../src/engine/character/assets";
import { PeopleKit } from "../src/engine/character/people/kit";
import { playerBody } from "../src/engine/character/people/player";
import { standKit } from "../src/engine/character/people/stand";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player } from "../src/engine/player/Player";
import { BoatCams, type Ride } from "../src/playground/sea/BoatCams";
import { FISHES } from "../src/playground/sea/Boats";
import { Skipper, type Going } from "../src/playground/sea/Skipper";
import { shapeOf } from "../src/world/real/sea/models";
import { playerAssets } from "./helpers/character";

/** Getting on and off each boat with the real body: from a pier, from the water, onto a pier and into the sea; and how they are at the helm. */
const buf = (f: string) => { const b = readFileSync(`public/assets/characters/${f}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const DT = 1 / 60, BONES = ["pelvis", "Head", "hand_l", "hand_r", "foot_l", "foot_r"] as const; let world: PhysicsWorld, assets: CharacterAssets;
beforeAll(async () => {
  await MeshoptDecoder.ready; const base = await playerAssets(), blank = new THREE.Texture(); for (const g of ["jump", "traversal", "ragdoll", "slide"]) for (const c of await readUnrealPack(buf(`ue/${g}.bin`))) base.clips.set(c.name, c);
  const kit = PeopleKit.read(buf("people/people.bin"), { colour: blank, normal: blank, mask: blank } as never); assets = { ...base, people: { kit, finest: 0, m: standKit(kit, "m", base.bodies.male.scene), f: standKit(kit, "f", base.bodies.male.scene) } } as unknown as CharacterAssets; world = await PhysicsWorld.create();
}, 90000);
afterAll(() => world.dispose());
const still: Going = { ahead: 0, turning: 0, heave: 0, push: 0, planing: 0, steer: 0, heel: 0 };

function aboard(kind: BoatKind, at: THREE.Vector3, yaw: number) { const p = new Player(assets, world, playerBody("capTee", 7, true), at, yaw), sh = shapeOf(kind), s = new Skipper(p.character, BOATS[kind], sh); for (let i = 0; i < 20; i++) p.frame(DT, 1, () => null); return { p, s, sh }; }
/** run it to its end; the most any bone went in a frame (m/s), and the bones at the end */
function through(k: ReturnType<typeof aboard>, secs = 20, sway = 0, each?: (t: number) => void) {
  let t = 0, most = 0, which = "", n = 0; const was = new Map<string, THREE.Vector3>(), at = new THREE.Vector3(), rot = new THREE.Quaternion(), E = new THREE.Euler(); let more = true;
  while (more && t < secs) { t += DT; at.set(0, sway * 0.12 * Math.sin(t * 1.3), 0); rot.setFromEuler(E.set(sway * 0.04 * Math.sin(t * 1.1), 0, sway * 0.06 * Math.sin(t * 0.9))); k.s.place(at, rot); more = k.s.update(DT, still); k.p.character.root.updateMatrixWorld(true); each?.(t); for (const b of BONES) { const q = k.p.character.bone(b)!.getWorldPosition(new THREE.Vector3()), w = was.get(b); if (w && n > 3) { const v = q.distanceTo(w) / DT; if (v > most) { most = v; which = `${b} at ${t.toFixed(2)}`; } } was.set(b, q); } n++; }
  return { t, most, which, was };
}

describe("getting on and off a boat", () => {
  for (const kind of BOAT_KINDS) {
    const sh = shapeOf(kind), h = sh.board, top = kind === "jetski" ? 0.5 : kind === "dhow" ? 1.6 : 1.0;
    it(`${kind}: over the rail and to the helm, foot by foot, with nothing thrown about`, () => {
      const k = aboard(kind, new THREE.Vector3(h.half + 0.4, top, h.z), -Math.PI / 2); k.s.place(new THREE.Vector3(), new THREE.Quaternion()); k.s.stepOn(1, h.z); let low = 9; const r = through(k, 24, 1, () => { low = Math.min(low, k.p.character.bone("Head")!.getWorldPosition(new THREE.Vector3()).y); });
      expect(r.t, "takes").toBeGreaterThan(1.2); expect(r.t, "takes").toBeLessThan(kind === "dhow" ? 13 : 8.5); expect(r.most, r.which).toBeLessThan(6.5); expect(low, "head").toBeGreaterThan(0.9);
    });
    it(`${kind}: out of the water and to the helm`, () => { const k = aboard(kind, new THREE.Vector3(), 0); k.s.place(new THREE.Vector3(), new THREE.Quaternion()); const e = k.s.climb(1); k.p.character.root.position.set(e.at[0] + e.out[0] * 0.5, -1.1, e.at[2] + e.out[1] * 0.5); k.p.character.root.updateMatrixWorld(true); k.s.climbOn(1); const r = through(k, 24, 1); expect(r.t).toBeLessThan(kind === "dhow" ? 16 : 12); expect(r.most, r.which).toBeLessThan(7); });
    it(`${kind}: swimming, taken hold of the side without a jump`, () => {
      for (const go of [0, 1]) for (const yaw of [0, 1.8]) {
        const k = aboard(kind, new THREE.Vector3(), 0), p = k.p, e = k.s.climb(1); k.s.place(new THREE.Vector3(), new THREE.Quaternion()); p.sea = { level: () => 0, wave: () => 0, cast: () => null }; p.respawn(new THREE.Vector3(e.at[0] + e.out[0] * 0.9, -1.2, e.at[2] + e.out[1] * 0.9), Math.atan2(-e.out[0], -e.out[1]) + yaw);
        const swum = (n: number, z: number): void => { for (let i = 0; i < n; i++) { p.control({ x: 0, z, mode: "walk", jump: false }); p.fixedStep(DT); world.step(DT); p.frame(DT, 1, () => null); } }; swum(200, 0); expect(p.swimming).toBe(true); const at = (b: string) => p.character.bone(b)!.getWorldPosition(new THREE.Vector3()), of = ["pelvis", "Head", "foot_l", "hand_r"]; if (go) swum(45, 1);
        p.character.root.updateMatrixWorld(true); const was = of.map(at); k.s.climbOn(1); k.s.place(new THREE.Vector3(), new THREE.Quaternion()); k.s.update(DT, still); p.character.root.updateMatrixWorld(true); for (const [i, b] of of.entries()) expect(at(b).distanceTo(was[i]!), b).toBeLessThan(0.05); const r = through(k, 24, 0); expect(r.most, r.which).toBeLessThan(8);
      }
    });
    it(`${kind}: from the helm to the pier, standing where it's asked`, () => {
      const k = aboard(kind, new THREE.Vector3(), 0); k.s.place(new THREE.Vector3(), new THREE.Quaternion()); k.s.atHelm(); through(k, 0.5); const to = new THREE.Vector3(-(h.half + 0.45), top, h.z); k.s.stepOff(-1, to, h.z); const r = through(k, 24, 1), l = r.was.get("foot_l")!, q = r.was.get("foot_r")!; expect(r.most, r.which).toBeLessThan(6.5); expect(Math.hypot((l.x + q.x) / 2 - to.x, (l.z + q.z) / 2 - to.z)).toBeLessThan(0.45); expect(Math.min(l.y, q.y)).toBeGreaterThan(top - 0.06);
    });
    it(`${kind}: onto the rail, for the water, and into their own body again without a jump`, () => {
      const k = aboard(kind, new THREE.Vector3(), 0), p = k.p, head = () => { p.character.root.updateMatrixWorld(true); return p.character.bone("Head")!.getWorldPosition(new THREE.Vector3()); }; k.s.place(new THREE.Vector3(), new THREE.Quaternion()); k.s.atHelm(); through(k, 0.5); k.s.stepOff(1, null, h.z); const r = through(k, 24, 0); expect(r.most, r.which).toBeLessThan(6.5);
      const was = head(), at = p.character.root.position.clone(); at.y = Math.max(at.y, h.rail + 0.03); p.respawn(at, Math.PI / 2); p.character.root.position.copy(at); p.frame(DT, 1, () => null); expect(head().distanceTo(was)).toBeLessThan(0.09);
    });
    if (kind !== "jetski") it(`${kind}: from the helm to where it's fished from, round to face the line, and back`, () => {
      const k = aboard(kind, new THREE.Vector3(), 0), { at } = FISHES[kind]!, y = at[1] || sh.board.floor, feet = () => { k.p.character.root.updateMatrixWorld(true); const l = k.p.character.bone("foot_l")!.getWorldPosition(new THREE.Vector3()), q = k.p.character.bone("foot_r")!.getWorldPosition(new THREE.Vector3()); return l.add(q).multiplyScalar(0.5); }; k.s.place(new THREE.Vector3(), new THREE.Quaternion()); k.s.atHelm(); through(k, 0.5);
      k.s.toFish([at[0], y, at[2]], 1.4); let r = through(k, 24, 0); expect(r.most, r.which).toBeLessThan(6.5); expect(r.t).toBeLessThan(kind === "dhow" ? 14 : 8); let f = feet(); expect(Math.hypot(f.x - at[0], f.z - at[2])).toBeLessThan(0.2); expect(Math.abs(f.y - y)).toBeLessThan(0.16);
      k.s.faceTo(-0.2); r = through(k, 6, 0); k.s.faceTo(-0.2); r = through(k, 6, 0); expect(r.most, r.which).toBeLessThan(6.5); f = feet(); expect(Math.hypot(f.x - at[0], f.z - at[2])).toBeLessThan(0.25);
      k.s.fromFish(); r = through(k, 24, 0); expect(r.most, r.which).toBeLessThan(6.5); expect(r.t).toBeLessThan(kind === "dhow" ? 14 : 8);
    }, 30000);
    it(`${kind}: at the helm the hands are on it, and the hips where they belong, steering and in a sea`, () => {
      const k = aboard(kind, new THREE.Vector3(), 0), g = { ...still }; k.s.place(new THREE.Vector3(), new THREE.Quaternion()); k.s.atHelm(); const w = new THREE.Vector3(...sh.wheel.at), hip = new THREE.Vector3(...BOATS[kind].helm.at); let off = 0, sat = 0;
      for (let i = 0; i < 400; i++) { g.steer = Math.sin(i * 0.02); g.ahead = 8; g.heave = 5 * Math.sin(i * 0.11); g.turning = 0.4 * g.steer; k.s.update(DT, g); if (i < 60) continue; k.p.character.root.updateMatrixWorld(true); const near = Math.min(...(["hand_l", "hand_r"] as const).map(b => k.p.character.bone(b)!.getWorldPosition(new THREE.Vector3()).distanceTo(w))); off = Math.max(off, near - sh.wheel.radius); const p = k.p.character.bone("pelvis")!.getWorldPosition(new THREE.Vector3()); sat = Math.max(sat, Math.hypot(p.x - hip.x, p.z - hip.z)); }
      expect(off, "nearer hand from the wheel").toBeLessThan(0.16); expect(sat, "hips").toBeLessThan(0.45);
    });
  }
});

describe("the camera behind a boat", () => {
  const ride = (): Ride => ({ at: new THREE.Vector3(0, 0, 0), rot: new THREE.Quaternion(), yaw: 0, speed: 0, turning: 0, push: 0, head: new THREE.Vector3(0, 1.3, 0), person: null }), place = { back: 7, over: 1.1, down: 0.24, bow: [0, 1.5, 2.8] as const };
  /** a pier's deck across behind it, 1.6 m up, from z = -1.5 back */
  const pier = (f: THREE.Vector3, d: THREE.Vector3, far: number): number | null => { const t = (1.6 - f.y) / d.y; if (!(t > 0) || t > far) return null; const z = f.z + d.z * t; return z < -1.5 && z > -9 ? t : null; };
  it("goes where the boat's seen from past a pier, without a jerk, and back behind it once it's clear and under way", () => {
    let there = true; const c = new BoatCams({ cast: (f, d, far) => (there ? pier(f, d, far) : null), floor: () => 0 }), r = ride(); c.place(r); const was = new THREE.Vector3(), v = new THREE.Vector3(), v1 = new THREE.Vector3(); let jerk = 0;
    const run = (secs: number): void => { for (let i = 0; i < secs * 60; i++) { if (there === false) { r.speed = Math.min(12, r.speed + 0.05); r.at.z += r.speed / 60; } c.update(1 / 60, r, place); v1.copy(c.pos).sub(was).multiplyScalar(60); if (was.lengthSq() && v.lengthSq() < 1e6) jerk = Math.max(jerk, v1.distanceTo(v)); v.copy(v1); was.copy(c.pos); } };
    c.update(1 / 60, r, place); was.copy(c.pos); v.set(0, 0, 0); run(6); const f = new THREE.Vector3(0, 1.1, 0), d = c.pos.clone().sub(f), far = d.length(); expect(pier(f, d.normalize(), far)).toBeNull(); expect(far).toBeGreaterThan(6); expect(c.pos.y).toBeLessThan(5.5); expect(jerk, "in").toBeLessThan(1.6);
    there = false; jerk = 0; run(12); expect(Math.abs(c.pos.x - r.at.x)).toBeLessThan(0.3); expect(c.pos.z).toBeLessThan(r.at.z - 5); expect(jerk, "in").toBeLessThan(1.6);
  });
});
