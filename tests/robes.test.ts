import { readFileSync } from "node:fs";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import { FloorSit } from "../src/engine/animation/FloorSit";
import type { CharacterAssets } from "../src/engine/character/assets";
import { Character } from "../src/engine/character/Character";
import type { BodyParams } from "../src/engine/character/params";
import type { Cloak } from "../src/engine/character/people/cloak";
import { PeopleKit } from "../src/engine/character/people/kit";
import { personFor, type DressName } from "../src/engine/character/people/look";
import { PLAYER_SEED, playerBody } from "../src/engine/character/people/player";
import { standKit } from "../src/engine/character/people/stand";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { jumpSet, takeOff } from "../src/engine/motion/Jumps";
import { PhysicsWorld } from "../src/engine/physics/PhysicsWorld";
import { Player } from "../src/engine/player/Player";
import { playerAssets } from "./helpers/character";

const buf = (f: string) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const WALK = "M_Neutral_Walk_Loop_F", RUN = "M_Neutral_Run_Loop_F", SPRINT = "M_Neutral_Sprint_Loop_F", BENCH = "M_interaction_bench_idle_loop";

let assets: Promise<CharacterAssets> | null = null;
const load = () => assets ??= (async () => {
  await MeshoptDecoder.ready;
  const base = await playerAssets(), kit = PeopleKit.read(buf("public/assets/characters/people/people.bin"), { colour: new THREE.Texture(), normal: new THREE.Texture(), mask: new THREE.Texture() } as never);
  for (const c of await readUnrealPack(buf("public/assets/characters/ue/jump.bin"))) base.clips.set(c.name, c);
  return { ...base, people: { kit, finest: 0, m: standKit(kit, "m", base.bodies.male!.scene), f: standKit(kit, "f", base.bodies.male!.scene) } } as unknown as CharacterAssets;
})();

type Inside = { person: { cloak: Cloak; far: number; hangs: number }; meshes: THREE.SkinnedMesh[] };

/** Someone in a robe, `me` as the player is: their mesh, their cloth and a way to have them move for a frame. */
async function robed(p: BodyParams, me: boolean) {
  const c = new Character(await load(), p), inside = c as unknown as Inside;
  if (me) c.finest = 0;
  c.showDetail(0);
  inside.person.far = 2;
  const mesh = inside.meshes[0]!;
  let z = 0;
  const go = (clip: string, speed: number, frames: number, each?: () => void, dt = 1 / 60) => {
    for (let i = 0; i < frames; i++) {
      if (speed) c.playPaced(clip, speed, 0); else c.play(clip, 0);
      z += speed * dt;
      c.root.position.z = z;
      c.update(dt);
      c.root.updateMatrixWorld(true);
      mesh.skeleton.update();
      each?.();
    }
  };
  return { c, mesh, cloak: inside.person.cloak, person: inside.person, go };
}

/** the points of the legs (from the knees' and ankles' bones up to under the hips), with the bones each goes by */
function legsOf(mesh: THREE.SkinnedMesh): { i: number; from: THREE.Bone; to: THREE.Bone }[] {
  const g = mesh.geometry, P = g.attributes.position!, H = g.attributes.aHang!, B = g.attributes.skinIndex!, W = g.attributes.skinWeight!, bones = mesh.skeleton.bones, used = new Set<number>(g.index!.array as Iterable<number>);
  const named = (n: string) => bones.find(b => b.name === n)!, next: Record<string, THREE.Bone> = { thigh_l: named("calf_l"), thigh_r: named("calf_r"), calf_l: named("foot_l"), calf_r: named("foot_r") };
  const out: ReturnType<typeof legsOf> = [];
  for (const i of used) {
    if (H.getZ(i) > 0 || P.getY(i) > 0.86) continue;
    let b = 0, w = 0;
    for (let k = 0; k < 4; k++) if (W.getComponent(i, k) > w) { w = W.getComponent(i, k); b = B.getComponent(i, k); }
    const to = next[bones[b]!.name];
    if (to) out.push({ i, from: bones[b]!, to });
  }
  return out;
}

/** How far the legs stand out through the cloth just now, m: the furthest point's way out past it, from the middle of the leg. */
function through(mesh: THREE.SkinnedMesh, net: Cloak, legs: ReturnType<typeof legsOf>): number {
  const { cols, rows } = net.drape, inv = mesh.matrixWorld.clone().invert(), px = net.picture.image.data as Float32Array;
  const at = (r: number, c: number) => new THREE.Vector3().fromArray(px, (r * (cols + 1) + (c % cols)) * 4), P = Array.from({ length: rows * cols }, (_, i) => at((i / cols) | 0, i % cols));
  const ray = new THREE.Ray(), hit = new THREE.Vector3(), v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  let most = 0;
  for (const { i, from, to } of legs) {
    mesh.getVertexPosition(i, v);
    a.setFromMatrixPosition(from.matrixWorld).applyMatrix4(inv);
    b.setFromMatrixPosition(to.matrixWorld).applyMatrix4(inv).sub(a);
    a.addScaledVector(b, THREE.MathUtils.clamp(v.clone().sub(a).dot(b) / b.lengthSq(), 0, 1));
    const far = a.distanceTo(v);
    ray.origin.copy(a);
    ray.direction.copy(v).sub(a).normalize();
    for (let r = 1; r < rows - 1; r++) for (let q = 0; q < cols; q++) {
      const A = P[r * cols + q]!, B = P[r * cols + (q + 1) % cols]!, C = P[(r + 1) * cols + q]!, D = P[(r + 1) * cols + (q + 1) % cols]!;
      if (Math.min(A.distanceToSquared(a), D.distanceToSquared(a)) > 0.09) continue;
      if (ray.intersectTriangle(A, B, C, false, hit) || ray.intersectTriangle(B, D, C, false, hit)) most = Math.max(most, far - hit.distanceTo(a));
    }
  }
  return most;
}

/** How many thighs and shins are outside the cloth altogether, or cross it (then none of their skin is found coming through). */
function outside(mesh: THREE.SkinnedMesh, net: Cloak): number {
  const { cols, rows } = net.drape, inv = mesh.matrixWorld.clone().invert(), px = net.picture.image.data as Float32Array, bones = mesh.skeleton.bones;
  const at = (r: number, c: number) => new THREE.Vector3().fromArray(px, (r * (cols + 1) + (c % cols)) * 4), P = Array.from({ length: rows * cols }, (_, i) => at((i / cols) | 0, i % cols));
  const joint = (n: string) => new THREE.Vector3().setFromMatrixPosition(bones.find(b => b.name === n)!.matrixWorld).applyMatrix4(inv), hit = new THREE.Vector3();
  let n = 0;
  for (const s of ["l", "r"]) for (const [from, to] of [["thigh", "calf"], ["calf", "foot"]]) {
    const a = joint(`${from}_${s}`), b = joint(`${to}_${s}`), ray = new THREE.Ray(a, b.clone().sub(a).normalize()), far = a.distanceTo(b);
    let out = false;
    for (let r = 1; r < rows - 1; r++) for (let q = 0; q < cols; q++) {
      const A = P[r * cols + q]!, B = P[r * cols + (q + 1) % cols]!, C = P[(r + 1) * cols + q]!, D = P[(r + 1) * cols + (q + 1) % cols]!;
      if (ray.intersectTriangle(A, B, C, false, hit) || ray.intersectTriangle(B, D, C, false, hit)) { const t = hit.distanceTo(a) / far; if (t > 0.02 && t < 1) out = true; }
    }
    if (out) n++;
  }
  return n;
}

/** How much of each shin (from the knee most of the way down) has no cloth in front of it, left then right, 0 … 1. */
function bare(mesh: THREE.SkinnedMesh, net: Cloak): number[] {
  const { cols, rows } = net.drape, inv = mesh.matrixWorld.clone().invert(), px = net.picture.image.data as Float32Array, bones = mesh.skeleton.bones;
  const at = (r: number, c: number) => new THREE.Vector3().fromArray(px, (r * (cols + 1) + (c % cols)) * 4), P = Array.from({ length: rows * cols }, (_, i) => at((i / cols) | 0, i % cols));
  const joint = (n: string) => new THREE.Vector3().setFromMatrixPosition(bones.find(b => b.name === n)!.matrixWorld).applyMatrix4(inv), ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, 1)), hit = new THREE.Vector3();
  return ["l", "r"].map(s => {
    const a = joint(`calf_${s}`), b = joint(`foot_${s}`);
    let n = 0;
    for (let k = 0; k < 7; k++) {
      ray.origin.lerpVectors(a, b, k * 0.1);
      let covered = false;
      for (let r = 0; r < rows - 1 && !covered; r++) for (let q = 0; q < cols; q++) {
        const A = P[r * cols + q]!, B = P[r * cols + (q + 1) % cols]!, C = P[(r + 1) * cols + q]!, D = P[(r + 1) * cols + (q + 1) % cols]!;
        if (ray.intersectTriangle(A, B, C, false, hit) || ray.intersectTriangle(B, D, C, false, hit)) { covered = true; break; }
      }
      if (!covered) n++;
    }
    return n / 7;
  });
}

/** How many of the net's threads down are crumpled to under a third of their length: a lump of cloth. */
function lumps({ p, drape: { cols, n, down } }: Cloak): number {
  let k = 0;
  for (let i = cols; i < n; i++) if (Math.hypot(p[i * 3]! - p[(i - cols) * 3]!, p[i * 3 + 1]! - p[(i - cols) * 3 + 1]!, p[i * 3 + 2]! - p[(i - cols) * 3 + 2]!) < down[i]! / 3) k++;
  return k;
}

describe("a robe hangs", () => {
  it("with every point on the net facing out, as it does at rest", async () => {
    for (const me of [true, false]) {
      const { c } = await robed(playerBody("dishdasha", PLAYER_SEED, true), me);
      for (const mesh of (c as unknown as Inside).meshes) {
        const g = mesh.geometry, H = g.attributes.aHang, F = g.attributes.aFace, N = g.attributes.normal!, P = g.attributes.position!;
        if (!H || !F) continue;
        let hung = 0, wrong = 0;
        for (let i = 0; i < P.count; i++) {
          // (the hem's turned-in lip and the points by a seam face all ways)
          if (H.getZ(i) < 0.999 || P.getY(i) < 0.16) continue;
          hung++;
          // how far a point faces out from the net is how far it faces out from the body, near enough: never the opposite
          const x = P.getX(i), z = P.getZ(i), out = (N.getX(i) * x + N.getZ(i) * z) / Math.hypot(x, z);
          if (out > 0.6 && F.getY(i) < 0) wrong++;
        }
        expect(hung).toBeGreaterThan(100);
        expect(wrong).toBe(0);
      }
    }
  });
  for (const [how, clip, speed] of [["walking", WALK, 1.4], ["running", RUN, 4.2]] as const) it(`with no leg through the player's, ${how}`, async () => {
    const { mesh, cloak, go } = await robed(playerBody("dishdasha", PLAYER_SEED, true), true), legs = legsOf(mesh);
    expect(legs.length).toBeGreaterThan(100);
    // (from the first step on)
    let k = 0, most = 0, out = 0;
    go(clip, speed, 60, () => { if (k++ % 3 === 0) out += outside(mesh, cloak); });
    // (every few frames for more than a whole stride of either leg)
    go(clip, speed, 70, () => { if (k++ % 5 === 0) { most = Math.max(most, through(mesh, cloak, legs)); out += outside(mesh, cloak); } });
    expect(most, `${(most * 100).toFixed(1)} cm out`).toBeLessThan(0.005);
    expect(out).toBe(0);
  }, 60000);

  it("with no leg out of it in a running jump, nor out of anyone's at a run", async () => {
    const { c, mesh, cloak, go } = await robed(playerBody("dishdasha", PLAYER_SEED, true), true);
    go(RUN, 4.2, 60);
    let k = 0, out = 0;
    const look = () => { if (k++ % 2 === 0) out += outside(mesh, cloak); };
    for (let i = 0; i < 44; i++) {
      const t = i / 60;
      c.root.position.y = Math.max(0, 3.6 * t - 4.9 * t * t);
      go(i < 24 ? "M_Neutral_Jump_F_Start_Run_Lfoot" : "M_Neutral_Jump_Loop_Fall", 4.2, 1, look);
    }
    c.root.position.y = 0;
    go(RUN, 4.2, 40, look);
    expect(out).toBe(0);
    for (const dress of ["dishdasha", "abaya"] as const) {
      const him = await robed(personFor(3, { place: "street", dress }), false);
      him.go(RUN, 4, 90, () => { if (k++ % 3 === 0) out += outside(him.mesh, him.cloak); });
      expect(out, dress).toBe(0);
    }
  }, 60000);

  it("over the leg that reaches out in a sprinting jump, off either foot and at any frame rate", async () => {
    const SPRINT = "M_Neutral_Sprint_Loop_F", clips = (await load()).clips;
    for (const [foot, hz] of [[0, 60], [1, 60], [1, 15], [1, 240]] as const) {
      const { c, mesh, cloak } = await robed(playerBody("dishdasha", PLAYER_SEED, true), true), v = c.speedOf(SPRINT), start = takeOff(jumpSet(clips, c.root)!, v / c.scale, foot);
      expect(clips.has(start.name)).toBe(true);
      const joint = (n: string) => mesh.skeleton.bones.find(b => b.name === n)!.matrixWorld.elements;
      let z = 0, out = 0, reaching = 0, seen = 0;
      const tick = (y: number) => { z += v / hz; c.root.position.set(0, y, z); c.update(1 / hz); c.root.updateMatrixWorld(true); mesh.skeleton.update(); };
      for (let i = 0; i < 1.2 * hz; i++) { c.play(SPRINT, 0); tick(0); }
      for (let i = 0; i < 0.5 * hz; i++) {
        const t = i / hz;
        c.play(start.name, 0.12, 1, start.from);
        tick(Math.max(0, 3.9 * t - 4.9 * t * t));
        if (i % Math.ceil(hz / 60)) continue;
        out += outside(mesh, cloak);
        const shins = bare(mesh, cloak);
        // (the leg whose knee is well out in front)
        ["l", "r"].forEach((s, k) => { if (joint(`calf_${s}`)[14]! - joint(`thigh_${s}`)[14]! > 0.25) { reaching++; seen += shins[k]!; } });
      }
      expect(reaching).toBeGreaterThan(2);
      expect(out).toBe(0);
      expect(seen / reaching, `off foot ${foot}, ${hz} frames a second: how much of that shin is bare`).toBeLessThan(0.25);
    }
  }, 120000);

  it("over that leg even when the game stutters in the middle of the jump", async () => {
    const SPRINT = "M_Neutral_Sprint_Loop_F", clips = (await load()).clips;
    for (const gap of [10, 14, 18]) {
      const { c, mesh, cloak } = await robed(playerBody("dishdasha", PLAYER_SEED, true), true), v = c.speedOf(SPRINT), start = takeOff(jumpSet(clips, c.root)!, v / c.scale, 1);
      let z = 0;
      const tick = (y: number, drawn: boolean) => { z += v / 60; c.root.position.set(0, y, z); c.update(1 / 60); c.root.updateMatrixWorld(true); if (drawn) mesh.skeleton.update(); };
      for (let i = 0; i < 72; i++) { c.play(SPRINT, 0); tick(0, true); }
      // (nothing drawn for a sixth to a third of a second, then the pose at the end of that)
      for (let i = 1; i <= 18; i++) { const t = i / 60; c.play(start.name, 0.12, 1, start.from); tick(Math.max(0, 3.9 * t - 4.9 * t * t), i <= 18 - gap || i === 18); }
      expect(outside(mesh, cloak), `${gap} frames missed`).toBe(0);
      expect(Math.max(...bare(mesh, cloak)), `${gap} frames missed`).toBeLessThan(0.3);
      expect(lumps(cloak), `${gap} frames missed`).toBeLessThan(30);
    }
    // (and in a walk, one long frame after another, it still hangs to the ankles)
    const { c, mesh, cloak } = await robed(playerBody("dishdasha", PLAYER_SEED, true), true), { cols, rows } = cloak.drape;
    for (let i = 1; i <= 50 + 16 * 12; i++) {
      c.playPaced(WALK, 1.4, 0);
      c.root.position.z = (i * 1.4) / 60;
      c.update(1 / 60);
      c.root.updateMatrixWorld(true);
      if (i < 50 || (i - 50) % 16) continue;
      mesh.skeleton.update();
      let hem = 0;
      for (let q = 0; q < cols; q++) hem += cloak.p[((rows - 1) * cols + q) * 3 + 1]! / cols;
      expect(hem, `frame ${i}`).toBeLessThan(0.25);
    }
  }, 60000);

  it("over the knees and down the shins of somebody crouching, not in a lump on their knees", async () => {
    for (const hz of [60, 15, 240]) {
      const { c, mesh, cloak } = await robed(playerBody("dishdasha", PLAYER_SEED, true), true);
      const go = (clip: string, secs: number) => { for (let i = 0; i < secs * hz; i++) { c.play(clip, 0.2); c.update(1 / hz); c.root.updateMatrixWorld(true); mesh.skeleton.update(); } };
      go("M_Neutral_Stand_Idle_Loop", 1);
      go("M_Neutral_Transition_Stand_to_Crouch", 2.4);
      go("M_Neutral_Crouch_Idle_Loop", 1);
      expect(bare(mesh, cloak), `${hz} frames a second`).toEqual([0, 0]);
      expect(lumps(cloak), `${hz} frames a second`).toBeLessThan(10);
      expect(outside(mesh, cloak)).toBe(0);
    }
  }, 60000);

  it("and it moves: the hem swings with the stride, reaching past the back foot's heel and coming back", async () => {
    const { cloak, go } = await robed(playerBody("dishdasha", PLAYER_SEED, true), true), { cols, rows } = cloak.drape, backs: number[] = [];
    const back = () => { let z = Infinity; for (let q = 0; q < cols; q++) z = Math.min(z, cloak.p[((rows - 1) * cols + q) * 3 + 2]!); backs.push(z); };
    go(WALK, 1.4, 60);
    go(WALK, 1.4, 70, back);
    expect(Math.max(...backs) - Math.min(...backs)).toBeGreaterThan(0.12);
    // it settles once they stand still
    go("M_Neutral_Stand_Idle_Loop", 0, 150);
    const was = cloak.p.slice();
    go("M_Neutral_Stand_Idle_Loop", 0, 6);
    let most = 0;
    for (let i = 0; i < was.length; i++) most = Math.max(most, Math.abs(cloak.p[i]! - was[i]!));
    expect(most).toBeLessThan(0.03);
  }, 60000);

  it("and falls back to the ankles after a run, for everyone and at any frame rate: never left turned up over itself", async () => {
    const IDLE = "M_Neutral_Stand_Idle_Loop";
    for (const [dress, hz] of [["me", 60], ["me", 30], ["dishdasha", 60], ["abaya", 30]] as const) {
      const { c, mesh, cloak } = await robed(dress === "me" ? playerBody("dishdasha", PLAYER_SEED, true) : personFor(3, { place: "street", dress }), dress === "me"), { cols, rows, hem } = cloak.drape;
      let z = 0, folded = 0;
      const go = (clip: string, speed: number, secs: number) => {
        for (let i = 0; i < secs * hz; i++) {
          if (speed) c.playPaced(clip, speed, 0); else c.play(clip, 0.25);
          z += speed / hz;
          c.root.position.z = z;
          c.update(1 / hz);
          c.root.updateMatrixWorld(true);
          mesh.skeleton.update();
          // (turned up all the way round: the hem above the cloth a third of the way up from it)
          let up = 0;
          for (let q = 0; q < cols; q++) if (cloak.p[((rows - 1) * cols + q) * 3 + 1]! > cloak.p[((rows - 1 - Math.round(rows / 3)) * cols + q) * 3 + 1]!) up++;
          if (up > cols * 0.6) folded++;
        }
      };
      go(IDLE, 0, 1);
      go(WALK, 1.4, 1.5);
      go(RUN, 4.2, 3);
      go(IDLE, 0, 1.2);
      const who = `${dress}, ${hz} frames a second`;
      expect(folded / hz, `${who}: seconds turned up`).toBeLessThan(0.3);
      for (let q = 0; q < cols; q++) expect(cloak.p[((rows - 1) * cols + q) * 3 + 1]!, `${who}, line ${q}: how high the hem hangs`).toBeLessThan(hem * c.scale + 0.12);
    }
  }, 120000);

  it("and is the right side out after a run, whenever they stop and however long the frames are", async () => {
    // (turned up below the knees all the way round, it stayed so: the hem's ring held it)
    for (const me of [true, false]) {
      const { cloak, go } = await robed(me ? playerBody("dishdasha", PLAYER_SEED, true) : personFor(3, { place: "street", dress: "abaya" }), me), { cols, rows } = cloak.drape;
      for (const [clip, speed, secs, dt] of [[SPRINT, 6.5, 1.6, 1 / 60], [SPRINT, 6.5, 2.1, 1 / 30], [RUN, 4.2, 1.5, 1 / 120], [RUN, 3.8, 2.3, 1 / 20], [RUN, 4.6, 1.3, 1 / 60], [SPRINT, 6.5, 1.9, 1 / 120], [RUN, 3.7, 2, 1 / 60]] as const) {
        go(clip, speed, Math.round(secs / dt), undefined, dt);
        go("M_Neutral_Stand_Idle_Loop", 0, Math.round(1.5 / dt), undefined, dt);
        let up = 0;
        for (let i = cols; i < rows * cols; i++) if (cloak.p[i * 3 + 1]! > cloak.p[(i - cols) * 3 + 1]!) up++;
        expect(up, `${clip} for ${secs} s, ${Math.round(1 / dt)} frames a second`).toBe(0);
      }
    }
  }, 60000);

  it("is worked out about sixty times a second at most, and drawn between, with no leg through it there either", async () => {
    const { mesh, cloak, go } = await robed(playerBody("dishdasha", PLAYER_SEED, true), true), legs = legsOf(mesh), work = cloak as unknown as { go(...a: number[]): void };
    let steps = 0, frames = 0, most = 0, out = 0, k = 0;
    const one = work.go;
    work.go = function (...a) { steps++; one.apply(this, a); };
    go(RUN, 4.2, 120, undefined, 1 / 120);
    const px = cloak.picture.image.data as Float32Array, { cols, rows } = cloak.drape, hem = (rows - 1) * (cols + 1) * 4, moved: number[] = [];
    let was = px.slice(hem, hem + 3);
    const each = () => {
      frames++;
      const now = px.slice(hem, hem + 3);
      moved.push(Math.hypot(now[0]! - was[0]!, now[1]! - was[1]!, now[2]! - was[2]!));
      was = now;
      if (k++ % 7 === 0) { most = Math.max(most, through(mesh, cloak, legs)); out += outside(mesh, cloak); }
    };
    steps = 0;
    go(RUN, 4.2, 120, each, 1 / 120);
    // (three small steps to a move at most, a move every other frame)
    expect(steps / frames).toBeLessThanOrEqual(1.6);
    expect(most, `${(most * 100).toFixed(1)} cm out`).toBeLessThan(0.005);
    expect(out).toBe(0);
    // it moves in every frame, not in every other
    const even = moved.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0), odd = moved.filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0);
    expect(Math.min(even, odd) / Math.max(even, odd)).toBeGreaterThan(0.6);
    // and a long frame costs no more than a short one
    steps = frames = 0;
    go(RUN, 4.2, 20, () => { frames++; }, 1 / 15);
    expect(steps / frames).toBeLessThanOrEqual(3);
  }, 60000);

  it("on everyone who wears one, down to where it was cut to, without falling apart", async () => {
    for (const dress of ["dishdasha", "abaya", "kameez", "dress"] as DressName[]) {
      const { mesh, cloak, person, go } = await robed(personFor(3, { place: "street", dress }), false), D = cloak.drape;
      go(WALK, 1.3, 90);
      expect(person.hangs, dress).toBe(1);
      expect(cloak.p.every(Number.isFinite), dress).toBe(true);
      // (every line of it from the hips to the hem is about as long as it was cut)
      for (let q = 0; q < D.cols; q++) {
        let long = 0;
        for (let i = q + D.cols; i < D.n; i += D.cols) long += Math.hypot(...[0, 1, 2].map(k => cloak.p[i * 3 + k]! - cloak.p[(i - D.cols) * 3 + k]!));
        expect(long / D.fall[D.n - D.cols + q]!, `${dress}, line ${q}`).toBeLessThan(1.3);
        expect(long / D.fall[D.n - D.cols + q]!, `${dress}, line ${q}`).toBeGreaterThan(0.75);
      }
      // (points put in to let it bend follow the bones as wholly as the rest)
      const g = mesh.geometry, H = g.attributes.aHang!, W = g.attributes.skinWeight!;
      for (let i = 0; i < W.count; i++) expect(W.getX(i) + W.getY(i) + W.getZ(i) + W.getW(i)).toBeCloseTo(1, 2);
      expect(H.count).toBe(g.attributes.position!.count);
    }
  }, 60000);

  it("lies along the thighs of somebody sitting", async () => {
    const { mesh, cloak, go } = await robed(playerBody("dishdasha", PLAYER_SEED, true), true), bones = mesh.skeleton.bones, { cols, rows, top, hem } = cloak.drape;
    go(BENCH, 0, 120);
    const knee = new THREE.Vector3().setFromMatrixPosition(bones.find(b => b.name === "calf_l")!.matrixWorld).applyMatrix4(mesh.matrixWorld.clone().invert());
    // the front of the robe at the height of the knee, as it was cut: near the knee, not hanging through the seat
    const r = Math.round(((top - 0.5) / (top - hem)) * (rows - 1)), px = cloak.picture.image.data as Float32Array;
    let near = Infinity;
    for (let q = 0; q < cols; q++) near = Math.min(near, new THREE.Vector3().fromArray(px, (r * (cols + 1) + q) * 4).distanceTo(knee));
    expect(near).toBeLessThan(0.16);
  }, 60000);

  it("lies over the folded legs of somebody sat on the ground, with nothing of them out of it, and falls again as they get up", async () => {
    for (const [dress, seed] of [["dishdasha", 12], ["abaya", 9], ["dress", 5]] as const) for (const way of ["crossed", "knee", "side"] as const) {
      const { c, mesh, cloak, go } = await robed(personFor(seed, { dress: dress as DressName, winter: false }), false), sit = new FloorSit(c, way), legs = legsOf(mesh), who = `${dress} ${way}`;
      const px = cloak.picture.image.data as Float32Array, on = (secs: number, down: boolean) => { for (let i = 0; i < secs * 60; i++) { sit.undo(); c.play(BENCH, 0); c.update(1 / 60); sit.apply(1 / 60, down, 0.1, 0, 0); c.root.updateMatrixWorld(true); mesh.skeleton.update(); } };
      go(BENCH, 0, 30);
      on(1.5, true);
      expect(px.every(Number.isFinite), who).toBe(true);
      expect(through(mesh, cloak, legs), who).toBeLessThan(0.012);
      expect(outside(mesh, cloak), who).toBe(0);
      on(1.5, false);
      expect(cloak.folded, who).toBe(0);
    }
  }, 120000);

  it("falls with somebody knocked down, and lies with them: it isn't left standing where they stood", async () => {
    // (a body that's physics isn't `update`d: no time went by for its robe, which stayed up like a pillar beside it)
    const world = await PhysicsWorld.create();
    world.addBox({ x: 60, y: 1, z: 60 }, { x: 0, y: -0.5, z: 0 });
    const all = await load();
    for (const c of await readUnrealPack(buf("public/assets/characters/ue/ragdoll.bin"))) all.clips.set(c.name, c);
    const p = new Player(all, world, playerBody("dishdasha", 7, true), new THREE.Vector3(0, 0.02, 0), 0), c = p.character, inside = c as unknown as Inside;
    c.finest = 0;
    c.showDetail(0);
    inside.person.far = 2;
    const mesh = inside.meshes[0]!, cloak = inside.person.cloak, { cols, rows } = cloak.drape, px = cloak.picture.image.data as Float32Array;
    const ground = () => ({ y: 0, normal: new THREE.Vector3(0, 1, 0) }), hips = c.bone("pelvis")!, H = new THREE.Vector3(), V = new THREE.Vector3();
    /** the net's top row's middle from the hips, and how high its highest point is over the ground, m */
    const robe = () => {
      H.setFromMatrixPosition(hips.matrixWorld);
      const mid = new THREE.Vector3();
      let high = -Infinity;
      for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
        V.fromArray(px, (r * (cols + 1) + q) * 4).applyMatrix4(mesh.matrixWorld);
        if (r === 0) mid.addScaledVector(V, 1 / cols);
        high = Math.max(high, V.y);
      }
      // (and the hem's middle from between his ankles)
      const hem = new THREE.Vector3(), feet = c.bone("foot_l")!.getWorldPosition(new THREE.Vector3()).add(c.bone("foot_r")!.getWorldPosition(V)).multiplyScalar(0.5);
      for (let q = 0; q < cols; q++) hem.addScaledVector(V.fromArray(px, ((rows - 1) * (cols + 1) + q) * 4).applyMatrix4(mesh.matrixWorld), 1 / cols);
      return { off: mid.distanceTo(H), high, hem: hem.distanceTo(feet) };
    };
    const tick = () => { p.control({ x: 0, z: 0, mode: "walk", jump: false }); p.fixedStep(1 / 60); world.step(1 / 60); p.frame(1 / 60, 1, ground); c.root.updateMatrixWorld(true); mesh.skeleton.update(); };
    for (let i = 0; i < 90; i++) tick();
    expect(robe().off).toBeLessThan(0.2);
    expect(robe().high).toBeGreaterThan(0.8);
    p.takeHit(new THREE.Vector3(0, 20, -260), c.bone("Head")!.getWorldPosition(new THREE.Vector3()), "head");
    let off = 0, down = 0, low = Infinity, hem = 0;
    for (let i = 0; i < 400 && p.action !== "getup"; i++) {
      tick();
      if (!p.active) continue;
      down++;
      const now = robe();
      off = Math.max(off, now.off);
      hem = Math.max(hem, now.hem);
      if (H.y < 0.35) low = Math.min(low, now.high);
    }
    expect(down).toBeGreaterThan(40);
    // hung from his hips all the way down (it was left a metre from them)
    expect(off).toBeLessThan(0.25);
    // and round his legs wherever they're thrown: its hem at his ankles (hung straight down from him as he
    // went over, it stood on the ground with his legs out of it in the air, up to 0.36 m from them)
    expect(hem).toBeLessThan(0.2);
    // and lying with him (its top was at his waist's standing height still)
    expect(low).toBeLessThan(0.6);
    p.dispose();
  }, 60000);

  it("starts afresh when they're put somewhere else, instead of being dragged there", async () => {
    const { c, mesh, cloak, go } = await robed(playerBody("dishdasha", PLAYER_SEED, true), true);
    go(WALK, 1.4, 60);
    c.root.position.set(400, 3, -250);
    c.update(1 / 60);
    c.root.updateMatrixWorld(true);
    mesh.skeleton.update();
    const { cols, rows, n } = cloak.drape, px = cloak.picture.image.data as Float32Array;
    for (let i = 0; i < n; i++) { const o = (((i / cols) | 0) * (cols + 1) + (i % cols)) * 4; expect(Math.hypot(px[o]!, px[o + 1]! - 0.6, px[o + 2]!)).toBeLessThan(1.2); }
    expect(rows).toBeGreaterThan(8);
  }, 60000);

  it("by itself for only the nearest few in a crowd", async () => {
    const crowd = await Promise.all(Array.from({ length: 12 }, (_, i) => robed(personFor(20 + i, { place: "street", dress: "dishdasha" }), false)));
    crowd.forEach((p, i) => { p.person.far = 3 + i; });
    for (let k = 0; k < 30; k++) for (const p of crowd) p.go(WALK, 1.3, 1);
    const hung = crowd.map(p => p.person.hangs > 0);
    expect(hung.filter(Boolean).length).toBeLessThanOrEqual(Character.robes + 1);
    expect(hung.slice(0, Character.robes - 1).every(Boolean)).toBe(true);
    expect(hung[11]).toBe(false);
  }, 60000);
});
