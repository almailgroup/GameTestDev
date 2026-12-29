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
    it(`${kind}: out of the water and to the helm`, () => { const k = aboard(kind, new THREE.Vector3(), 0); k.s.place(new THREE.Vector3(), new THREE.Quaternion()); const e = k.s.climb(1); k.p.character.root.position.set(e.at[0] + e.out[0] * 0.5, -1.1, e.at[2] + e.out[1] * 0.5); k.p.character.root.updateMatrixWorld(true); k.s.climbOn(1); const r = through(k, 24, 1); expect(r.t).toBeLessThan(kind === "dhow" ? 15 : 11); expect(r.most, r.which).toBeLessThan(7); });
    it(`${kind}: from the helm to the pier, standing where it's asked`, () => {
      const k = aboard(kind, new THREE.Vector3(), 0); k.s.place(new THREE.Vector3(), new THREE.Quaternion()); k.s.atHelm(); through(k, 0.5); const to = new THREE.Vector3(-(h.half + 0.45), top, h.z); k.s.stepOff(-1, to, h.z); const r = through(k, 24, 1), l = r.was.get("foot_l")!, q = r.was.get("foot_r")!; expect(r.most, r.which).toBeLessThan(6.5); expect(Math.hypot((l.x + q.x) / 2 - to.x, (l.z + q.z) / 2 - to.z)).toBeLessThan(0.45); expect(Math.min(l.y, q.y)).toBeGreaterThan(top - 0.06);
    });
    it(`${kind}: at the helm the hands are on it, and the hips where they belong, steering and in a sea`, () => {
      const k = aboard(kind, new THREE.Vector3(), 0), g = { ...still }; k.s.place(new THREE.Vector3(), new THREE.Quaternion()); k.s.atHelm(); const w = new THREE.Vector3(...sh.wheel.at), hip = new THREE.Vector3(...BOATS[kind].helm.at); let off = 0, sat = 0;
      for (let i = 0; i < 400; i++) { g.steer = Math.sin(i * 0.02); g.ahead = 8; g.heave = 5 * Math.sin(i * 0.11); g.turning = 0.4 * g.steer; k.s.update(DT, g); if (i < 60) continue; k.p.character.root.updateMatrixWorld(true); const near = Math.min(...(["hand_l", "hand_r"] as const).map(b => k.p.character.bone(b)!.getWorldPosition(new THREE.Vector3()).distanceTo(w))); off = Math.max(off, near - sh.wheel.radius); const p = k.p.character.bone("pelvis")!.getWorldPosition(new THREE.Vector3()); sat = Math.max(sat, Math.hypot(p.x - hip.x, p.z - hip.z)); }
      expect(off, "nearer hand from the wheel").toBeLessThan(0.16); expect(sat, "hips").toBeLessThan(0.45);
    });
  }
});
