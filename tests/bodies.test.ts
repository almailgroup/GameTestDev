import { readFileSync } from "node:fs";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it, vi } from "vitest";
import type { CharacterAssets } from "../src/engine/character/assets";
import { Character } from "../src/engine/character/Character";
import { buildFigure, drapeOf } from "../src/engine/character/people/build";
import { Drape } from "../src/engine/character/people/cloak";
import { PeopleKit } from "../src/engine/character/people/kit";
import { figureOf, personFor, wearOf } from "../src/engine/character/people/look";
import { standKit } from "../src/engine/character/people/stand";
import { comb, type Coiffure, type HairJob } from "../src/engine/character/people/groom";
import { playerBody } from "../src/engine/character/people/player";
import { sew, tailorFor, unpack, type SewJob, type Sewn } from "../src/engine/character/people/tailor";
import { playerAssets } from "./helpers/character";

const buf = (f: string) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const WALK = "M_Neutral_Walk_Loop_F";

let assets: Promise<CharacterAssets> | null = null;
const load = () => assets ??= (async () => {
  await MeshoptDecoder.ready;
  const base = await playerAssets(), kit = PeopleKit.read(buf("public/assets/characters/people/people.bin"), { colour: new THREE.Texture(), normal: new THREE.Texture(), mask: new THREE.Texture() } as never);
  return { ...base, people: { kit, finest: 0, m: standKit(kit, "m", base.bodies.male!.scene), f: standKit(kit, "f", base.bodies.male!.scene) } } as unknown as CharacterAssets;
})();
/** somebody in a robe */
const robed = () => { for (let s = 1; ; s++) { const p = personFor(s * 7919, { place: "street" } as never); if (figureOf(p, wearOf(p)).parts.includes("dishdasha")) return p; } };

/** the angle between two turns, radians (the clips' aren't quite of length 1) */
const apart = (a: THREE.Quaternion, b: THREE.Quaternion) => a.clone().normalize().angleTo(b.clone().normalize());

describe("a body's bones", async () => {
  const c = new Character(await load(), robed()), scene = new THREE.Scene();
  scene.add(c.root);
  c.root.position.set(3, 1, -4);
  c.root.rotation.set(0, 2, 0);
  c.body.rotation.set(0.1, 0, 0.05);
  const held = new THREE.Object3D(), tip = new THREE.Object3D();
  held.position.set(0.1, 0.02, 0);
  tip.position.set(0, 0.3, 0);
  held.add(tip);
  c.bone("hand_r")!.add(held);
  c.play(WALK, 0);

  /** where three.js has something, worked out from the top each time */
  const plain = (o: THREE.Object3D): THREE.Matrix4 => {
    const m = new THREE.Matrix4().compose(o.position, o.quaternion, o.scale);
    return o.parent ? plain(o.parent).multiply(m) : m;
  };
  const same = (a: THREE.Matrix4, b: THREE.Matrix4) => Math.max(...a.elements.map((x, i) => Math.abs(x - b.elements[i]!)));

  it("are where three.js has them, what's in a hand too", () => {
    for (let i = 0; i < 5; i++) {
      c.update(0.13);
      scene.updateMatrixWorld();
      c.root.traverse(o => { expect(same(o.matrixWorld, plain(o)), o.name).toBeLessThan(1e-9); });
    }
  });

  it("are up to date when asked for, whatever's been moved since", () => {
    c.root.position.x += 5;
    c.bone("spine_02")!.rotateX(0.3);
    c.bone("upperarm_r")!.rotateZ(0.4);
    const at = new THREE.Vector3(), turn = new THREE.Quaternion();
    for (const o of ["hand_r", "Head", "foot_l"].map(n => c.bone(n)!)) {
      const m = plain(o), p = new THREE.Vector3(), q = new THREE.Quaternion();
      m.decompose(p, q, new THREE.Vector3());
      expect(o.getWorldPosition(at).distanceTo(p)).toBeLessThan(1e-9);
      expect(apart(o.getWorldQuaternion(turn), q)).toBeLessThan(2e-3);
    }
    expect(tip.getWorldPosition(at).distanceTo(new THREE.Vector3().setFromMatrixPosition(plain(tip)))).toBeLessThan(1e-9);
    c.bone("hand_r")!.updateMatrixWorld(true);
    expect(same(tip.matrixWorld, plain(tip))).toBeLessThan(1e-9);
  });
});

describe("somebody nobody sees", async () => {
  const A = await load(), camera = new THREE.PerspectiveCamera(60, 1.5, 0.1, 100), view = new THREE.Frustum();
  camera.position.set(0, 1.5, -6);
  const look = (z: number) => {
    camera.lookAt(0, 1.2, z);
    camera.updateMatrixWorld();
    view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  };

  it("isn't posed, and is in the pose they'd be in by the time they're seen", () => {
    const p = robed(), a = new Character(A, p), b = new Character(A, p), scene = new THREE.Scene();
    scene.add(a.root, b.root);
    for (const c of [a, b]) { c.play("M_Neutral_Stand_Idle_Loop", 0); c.update(0.1); c.play(WALK, 0.2); }
    look(-20);
    expect(b.cullTo(view)).toBe(false);
    b.resting = true;
    const thigh = b.bone("thigh_l")!, was = thigh.quaternion.clone();
    for (let i = 0; i < 40; i++) { a.update(1 / 60); b.update(1 / 60); }
    expect(thigh.quaternion.equals(was)).toBe(true);
    // (nor worked out with the rest of the scene; asked for, they are)
    b.root.position.x = 7;
    const before = thigh.matrixWorld.clone();
    scene.updateMatrixWorld();
    expect(thigh.matrixWorld.equals(before)).toBe(true);
    expect(b.bone("Head")!.getWorldPosition(new THREE.Vector3()).x).toBeGreaterThan(6);
    b.root.position.x = 0;
    look(0);
    expect(b.cullTo(view)).toBe(true);
    expect(b.resting).toBe(false);
    for (const n of ["thigh_l", "calf_r", "spine_02", "hand_l", "Head"]) expect(apart(b.bone(n)!.quaternion, a.bone(n)!.quaternion), n).toBeLessThan(2e-3);
  });
});

describe("people's meshes made out of the game's way", async () => {
  const A = await load(), kit = A.people!.kit, p = robed(), figure = figureOf(p, wearOf(p));
  /** as it goes to the worker, and comes back */
  const sent = (job: SewJob): Sewn => structuredClone(sew(kit, structuredClone(job)));
  const alike = (a: THREE.BufferGeometry, b: THREE.BufferGeometry) => {
    expect(Object.keys(a.attributes)).toEqual(Object.keys(b.attributes));
    for (const n of Object.keys(a.attributes)) {
      const x = a.attributes[n] as THREE.BufferAttribute, y = b.attributes[n] as THREE.BufferAttribute;
      expect([x.itemSize, x.normalized, x.array.constructor], n).toEqual([y.itemSize, y.normalized, y.array.constructor]);
      expect(Buffer.from(x.array.buffer).equals(Buffer.from(y.array.buffer)), n).toBe(true);
    }
    expect([...a.index!.array]).toEqual([...b.index!.array]);
    expect(a.boundingSphere).toEqual(b.boundingSphere);
  };

  it("are the same ones, on the same net", () => {
    const net = drapeOf(kit, figure, 20, 12)!, got = unpack(sent({ figure, level: 1, net: [20, 12], drape: null }));
    expect(got.drape).toBeInstanceOf(Drape);
    expect(got.drape).toEqual(net);
    alike(got.shape, buildFigure(kit, figure, 1, net));
    // (the next level, on the net they have)
    const next = unpack(sent({ figure, level: 0, net: [20, 12], drape: got.drape }));
    expect(next.drape).toBeNull();
    alike(next.shape, buildFigure(kit, figure, 0, net));
    alike(unpack(sent({ figure, level: 2, net: null, drape: null })).shape, buildFigure(kit, figure, 2));
  });

  it("are asked for two at a time, and made here once the worker stops answering", () => {
    let now = 1000;
    const sentTo: { id?: number }[] = [], got: (Sewn | null)[] = [];
    let w!: { onmessage(e: { data: unknown }): void };
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("Worker", class { constructor() { w = this as never; } postMessage(m: { id?: number }) { sentTo.push(m); } });
    try {
      const t = tailorFor(kit)!, job: SewJob = { figure, level: 2, net: null, drape: null };
      const make = () => t.make(job, s => { got.push(s); });
      make();
      expect(t.free).toBe(true);
      make();
      expect(t.free).toBe(false);
      now += 15000;
      w.onmessage({ data: { id: sentTo[1]!.id, sewn: sent(job) } });
      expect(got.length).toBe(1);
      expect(got[0]).toBeTruthy();
      // (time without anything to do isn't silence)
      now += 15000;
      expect(t.free && !t.lost).toBe(true);
      w.onmessage({ data: { id: sentTo[2]!.id, sewn: sent(job) } });
      now += 60000;
      make();
      expect(t.free && !t.lost).toBe(true);
      now += 21000;
      void t.free;
      expect(t.lost).toBe(true);
      expect(got[2]).toBeNull();
    } finally { vi.unstubAllGlobals(); vi.restoreAllMocks(); }
  });

  it("are worn when they come: till then the plainer one, and not once they've changed", () => {
    const jobs: { job: SewJob; then: (s: Sewn | null) => void }[] = [];
    const tailor = { lost: false, free: true, make: (job: SewJob, then: (s: Sewn | null) => void) => { jobs.push({ job, then }); } };
    const c = new Character({ ...A, people: { ...A.people!, tailor } } as unknown as CharacterAssets, p);
    const inside = c as unknown as { person: { want: number; level: number; cloak: unknown }; meshes: THREE.SkinnedMesh[] };
    const step = () => { c.play(WALK, 0); c.update(1 / 60); return inside.meshes[0]!.geometry.index!.count; };
    const plain = step();
    inside.person.want = 1;
    expect(step()).toBe(plain);
    expect(step()).toBe(plain);
    expect(jobs.length).toBe(1);
    jobs[0]!.then(sent(jobs[0]!.job));
    const mid = step();
    expect(mid).toBeGreaterThan(plain);
    expect(inside.person.cloak).toBeTruthy();
    // nearer: the middle one meanwhile
    inside.person.want = 0;
    expect(step()).toBe(mid);
    expect(jobs[1]!.job).toMatchObject({ level: 0 });
    // but they've changed: what was being made is nobody's now
    const other = personFor(4242, { place: "street" } as never);
    c.wear(other.look);
    const last = A.people!.kit.levels - 1, had = inside.meshes[0]!.geometry;
    jobs[1]!.then(sent(jobs[1]!.job));
    inside.person.want = 1;
    // (how they look from afar now is made elsewhere too: they keep what they had on till it comes, and nothing nearer's asked for meanwhile)
    step(); step();
    expect(inside.meshes[0]!.geometry).toBe(had);
    expect(jobs.length).toBe(3);
    expect(jobs[2]!.job).toMatchObject({ level: last, net: null });
    // changed once more before it's come: that one's nobody's either
    c.wear(personFor(977, { place: "street" } as never).look);
    jobs[2]!.then(sent(jobs[2]!.job));
    expect(inside.meshes[0]!.geometry).toBe(had);
    jobs[3]!.then(sent(jobs[3]!.job));
    expect(inside.meshes[0]!.geometry).not.toBe(had);
    expect(inside.person.level).toBe(last);
    step();
    expect(jobs.length).toBe(5);
    expect(jobs[4]!.job).toMatchObject({ level: 1 });
    // and a worker that falls over: made here
    tailor.lost = true;
    jobs[4]!.then(null);
    step();
    expect(inside.person.level).toBe(1);
  });

  it("somebody new isn't seen in the last one's clothes: not till their own are here, and never long", () => {
    vi.useFakeTimers();
    try {
      const jobs: { job: SewJob; then: (s: Sewn | null) => void }[] = [];
      const tailor = { lost: false, free: true, make: (job: SewJob, then: (s: Sewn | null) => void) => { jobs.push({ job, then }); } };
      const c = new Character({ ...A, people: { ...A.people!, tailor } } as unknown as CharacterAssets, p), model = () => (c as unknown as { model: THREE.Object3D }).model;
      const other = (seed: number) => ({ ...personFor(seed, { place: "street" } as never), sex: p.sex });
      expect(model().visible).toBe(true);
      c.apply(other(4242));
      expect(model().visible).toBe(false);
      jobs[0]!.then(sent(jobs[0]!.job));
      expect(model().visible).toBe(true);
      // the same person in other clothes is there all the while
      c.wear(other(977).look);
      expect(model().visible).toBe(true);
      // nobody answers: made here
      c.apply(other(31));
      expect(model().visible).toBe(false);
      vi.advanceTimersByTime(2000);
      expect(model().visible).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it("a photograph doesn't wait: somebody who's changing is in their new clothes at once", () => {
    const tailor = { lost: false, free: true, make: () => {} };
    const c = new Character({ ...A, people: { ...A.people!, tailor } } as unknown as CharacterAssets, p), shape = () => (c as unknown as { meshes: THREE.SkinnedMesh[] }).meshes[0]!.geometry, had = shape();
    c.wear(personFor(4242, { place: "street" } as never).look);
    expect(shape()).toBe(had);
    c.showDetail(1);
    expect(shape()).not.toBe(had);
  });

  it("the player keeps what he has on till his hair's been grown elsewhere, and never waits long for it", () => {
    vi.useFakeTimers();
    try {
      const jobs: { job: HairJob; then: (c: Coiffure | null) => void }[] = [];
      const tailor = { lost: false, free: true, make: () => {}, comb: (job: HairJob, then: (c: Coiffure | null) => void) => { jobs.push({ job, then }); } };
      const c = new Character({ ...A, people: { ...A.people!, tailor } } as unknown as CharacterAssets, playerBody("dishdasha", 4, true)), mesh = () => (c as unknown as { meshes: THREE.SkinnedMesh[] }).meshes[0]!.geometry;
      c.finest = 0;
      c.showDetail(0);
      const had = mesh();
      // a headcloth off: other hair shows
      c.wear(playerBody("dishdashaBare", 4, true).look);
      expect(jobs).toHaveLength(1);
      expect(mesh()).toBe(had);
      jobs[0]!.then(comb(jobs[0]!.job));
      const bare = mesh();
      expect(bare).not.toBe(had);
      expect(bare.index!.count).toBeGreaterThan(3 * 10000);
      // back again, which nobody answers (his other head of hair is new to it: another face)
      c.wear(playerBody("dishdasha", 11, true).look);
      expect(jobs).toHaveLength(2);
      expect(mesh()).toBe(bare);
      vi.advanceTimersByTime(2000);
      expect(mesh()).not.toBe(bare);
      jobs[1]!.then(null);
      const now = mesh();
      vi.advanceTimersByTime(5000);
      expect(mesh()).toBe(now);
    } finally { vi.useRealTimers(); }
  });
});
