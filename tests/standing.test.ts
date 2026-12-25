import { readFileSync } from "node:fs";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Bearing, PLAIN, type Rest } from "../src/engine/animation/Bearing";
import type { CharacterAssets } from "../src/engine/character/assets";
import { Character } from "../src/engine/character/Character";
import { PeopleKit } from "../src/engine/character/people/kit";
import { playerBody } from "../src/engine/character/people/player";
import { standKit } from "../src/engine/character/people/stand";
import { personaOf } from "../src/engine/character/persona";
import type { Player } from "../src/engine/player/Player";
import { Crowd } from "../src/playground/crowd/Crowd";
import { actAssets, Bench } from "./helpers/bench";
import { PLAYER } from "./helpers/character";
import { seeded } from "./helpers/puppets";

/**
 * Standing about, three things have hold of one body: the stance (which leg the weight's on, how the back and the
 * arms hang), a fidget (a clip of its own, which has the whole body: the stance lets go for it), and something for
 * the hands (laid over whichever it is). They go one over another, whenever each begins and ends: nobody jumps,
 * and no foot's dragged along the ground.
 */
let assets: CharacterAssets;
beforeAll(async () => { assets = await actAssets(); }, 60000);
beforeEach(() => { vi.spyOn(Math, "random").mockImplementation(seeded(5)); });
afterEach(() => { vi.restoreAllMocks(); });

type Stood = { weight: number; left: number };
type Inside = { stance: Stood; bearing: Bearing; phoneFor: number; idleBreak: unknown; stillTime: number; nextBreak: number; idles: { next: () => unknown }; ik: { plants: { at: THREE.Vector3 | null; step: { t: number } | null }[] } };
const me = (p: Player) => p as unknown as Inside;

describe("one body, standing about", () => {
  it("shifts its weight while a fidget, a hand to the headdress or the phone begins and ends", async () => {
    const b = await Bench.make(assets), v = new THREE.Vector3();
    // (asked for as the game does it, when he's next ready for one)
    let ask = false;
    const fidget = (n: string) => (p: Player, on: boolean) => { if (on) { ask = true; me(p).idles.next = () => ({ kind: "clip", name: n }); } };
    const things: [string, number, (p: Player, on: boolean) => void][] = [
      ...["01", "03", "08", "11"].map(n => [`M_Relaxed_Stand_Idle_Break_v${n}`, 0, fidget(`M_Relaxed_Stand_Idle_Break_v${n}`)] as [string, number, (p: Player, on: boolean) => void]),
      ["phone", 2.5, (p, on) => { me(p).phoneFor = on ? 99 : 0; }],
      ["headdress", 2.5, (p, on) => { if (on) me(p).bearing.hands("headdress", 99); else me(p).bearing.drop(); }],
    ];
    for (const [name, secs, act] of things) for (const when of [-0.8, 0, 0.6]) {
      b.start(0, 0).persona = personaOf(1);
      b.hold(3, {}, "wait", () => { me(b.p).nextBreak = 1e9; return false; });
      const c = b.p.character, was = [new THREE.Vector3(), new THREE.Vector3()];
      let quick = 0, n = 0;
      const see = () => {
        if (ask && b.p.character.playing.includes("Break")) ask = false;
        me(b.p).nextBreak = ask ? 0 : 1e9;
        ["l", "r"].forEach((s, i) => {
          v.setFromMatrixPosition(c.bone(`ball_${s}`)!.matrixWorld);
          if (n > 1 && v.y - c.root.position.y < 0.035) quick = Math.max(quick, Math.hypot(v.x - was[i]!.x, v.z - was[i]!.z) * 60);
          was[i]!.copy(v);
        });
        n++;
        return false;
      };
      // (over onto the other leg, that long before or after it begins, and again as it ends)
      const both = (on: boolean) => {
        if (when < 0) { me(b.p).stance.left = 0; b.hold(-when, {}, "act", see); act(b.p, on); b.hold(0.5, {}, "act", see); }
        else { act(b.p, on); b.hold(when + 0.02, {}, "act", see); me(b.p).stance.left = 0; }
      };
      both(true);
      b.hold(secs || c.clipLength(name) - 1.4, {}, "act", see);
      both(false);
      b.hold(2.5, {}, "act", see);
      const w = b.worst("act");
      expect(w.snap, `${name} ${when} ${w.snapBone}`).toBeLessThan(8);
      expect(quick, `${name} ${when}: a foot on the ground, m/s`).toBeLessThan(0.75);
    }
  }, 240000);

  it("stands on the floor, not a little way into it", async () => {
    // (the game's own body for him, whose soles are its shoes')
    await MeshoptDecoder.ready;
    const f = readFileSync("public/assets/characters/people/people.bin"), blank = new THREE.Texture(), male = assets.bodies.male.scene;
    const kit = PeopleKit.read(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer, { colour: blank, normal: blank, mask: blank } as never);
    const people = { kit, finest: 0, m: standKit(kit, "m", male), f: standKit(kit, "f", male) };
    const b = await Bench.make({ ...assets, people } as unknown as CharacterAssets, playerBody("dishdasha", 1459, true)), v = new THREE.Vector3();
    for (const seed of [1, 2, 3]) {
      const p = b.start(0, 0);
      p.persona = personaOf(seed);
      b.hold(0.75, {}, "wait", () => { me(p).nextBreak = 1e9; return false; });
      // (just stood there, both feet as the clip has them)
      let under = 0, over = 0;
      b.hold(0.35, {}, "stand", () => {
        me(p).nextBreak = 1e9;
        for (const s of ["l", "r"]) { const y = v.setFromMatrixPosition(p.character.bone(`ball_${s}`)!.matrixWorld).y - p.character.root.position.y; under = Math.max(under, -y); over = Math.max(over, y); }
        return false;
      });
      expect(under, `${seed}: the sole in the floor, m`).toBeLessThan(0.004);
      expect(over, `${seed}: and off it`).toBeLessThan(0.004);
    }
  }, 60000);

  it("can set off in the middle of a foot being put right", async () => {
    const b = await Bench.make(assets);
    let tried = 0;
    for (const at of [0.2, 0.4, 0.6, 0.8]) {
      const p = b.start(0, 0);
      b.hold(3, {}, "wait", () => { me(p).nextBreak = 1e9; return false; });
      // (a foot found well off where he'd have it)
      const foot = me(p).ik.plants[1]!;
      expect(foot.at).not.toBeNull();
      foot.at!.x += 0.1; foot.at!.z -= 0.13;
      const caught = () => me(p).ik.plants.some(q => q.step && q.step.t > at);
      b.hold(1.5, {}, "shoved", caught);
      if (!caught()) continue;
      tried++;
      b.hold(1, { z: 1 }, "off");
      const w = b.worst("off");
      expect(w.snap, `${at} ${w.snapBone}`).toBeLessThan(14);
    }
    expect(tried).toBeGreaterThan(1);
  }, 60000);

  it("has its stoop, its chin and the set of its arms from the stance alone, as much of that as there is", () => {
    const stoop = (stood: number, habit = { ...PLAIN, stoop: 0.3, chin: 0.2, wide: 0.2, breath: 0 }) => {
      const c = new Character(assets, PLAYER), bear = new Bearing(c, habit, 0);
      c.play("M_Relaxed_Stand_Idle_Loop", 0);
      for (let i = 0; i < 90; i++) { c.update(i ? 0 : 0.01); bear.apply(1 / 60, { yaw: 0, v: 0, turn: 0, on: 1, arms: false, stood }); }
      c.root.updateMatrixWorld(true);
      const at = (n: string) => c.bone(n)!.getWorldPosition(new THREE.Vector3());
      return at("Head").z - at("pelvis").z;
    };
    const plain = stoop(1, { ...PLAIN, stoop: 0, chin: 0, wide: 0, breath: 0 }), over = stoop(0), stood = stoop(1), half = stoop(0.5);
    expect(over - plain).toBeGreaterThan(0.08);
    expect(Math.abs(stood - plain)).toBeLessThan(0.002);
    expect(half - plain).toBeGreaterThan(0.3 * (over - plain));
    expect(half - plain).toBeLessThan(0.7 * (over - plain));
  });

  it("has an arm go to the neck, the mouth or the phone round one way, whatever the clip has it doing", () => {
    const names = ["upperarm", "lowerarm", "hand"].flatMap(n => [`${n}_l`, `${n}_r`]), q = new THREE.Quaternion();
    for (const [what, clip] of [["neck", "08"], ["mouth", "11"], ["phone", "08"], ["call", "08"], ["stretch", "03"]] as [Rest, string][]) {
      const c = new Character(assets, PLAYER), bear = new Bearing(c, PLAIN, 0), bones = names.map(n => c.bone(n)!), last = bones.map(() => new THREE.Quaternion()), had = bones.map(() => 0);
      c.play(`M_Relaxed_Stand_Idle_Break_v${clip}`, 0);
      let worst = 0, where = "";
      for (const start of [0.3, 1.1, 2.3]) {
        bear.drop();
        for (let i = 0; i < 60 * (start + 4); i++) {
          c.update(1 / 60);
          if (i === Math.round(start * 60)) bear.hands(what, 2.4);
          bear.apply(1 / 60, { yaw: 0, v: 0, turn: 0, on: 1, arms: false });
          c.root.updateMatrixWorld(true);
          bones.forEach((o, k) => {
            o.getWorldQuaternion(q);
            const a = THREE.MathUtils.radToDeg(q.angleTo(last[k]!)), snap = Math.abs(a - had[k]!);
            if (i > 2 && snap > worst) { worst = snap; where = `${o.name} at ${(i / 60).toFixed(2)}`; }
            had[k] = a; last[k]!.copy(q);
          });
        }
      }
      expect(worst, `${what} over ${clip}: ${where}`).toBeLessThan(5);
    }
  }, 60000);

  it("does so in the street too: hands busy over a stance that shifts, neither jumping", async () => {
    const crowd = new Crowd(new THREE.Scene(), assets), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500), up = new THREE.Vector3(0, 1, 0);
    crowd.ground = () => ({ y: 0, normal: up });
    crowd.zone = { x0: -8, x1: 8, z0: -8, z1: 8 };
    crowd.avoid.set(0, 0, -300);
    crowd.fill(8, 21);
    cam.position.set(0, 5, -14); cam.lookAt(0, 1, 0); cam.updateMatrixWorld(true);
    const step = () => crowd.update(1 / 60, cam);
    for (let i = 0; i < 120; i++) step();
    const w = crowd.people.find(o => !o.away && o.persona.kind !== "jogger" && !o.carry && !o.cup)!, of = w as unknown as { stance?: Stood; bearing?: Bearing };
    const stay = () => { w.mode = "stand"; w.until = 1e9; w.phoneNext = 1e9; };
    const own = w.persona.fidget;
    expect(own).toBeGreaterThan(0);
    w.fidget = 0;
    for (let i = 0; i < 1500 && !((of.stance?.weight ?? 0) > 0.95); i++) { stay(); step(); }
    expect(of.stance!.weight).toBeGreaterThan(0.95);
    const bones = ["spine_03", "upperarm_l", "lowerarm_l", "upperarm_r", "lowerarm_r", "thigh_l", "calf_l", "thigh_r", "calf_r"].map(n => w.c.bone(n)!), last = bones.map(o => o.getWorldQuaternion(new THREE.Quaternion())), had = bones.map(() => 0), q = new THREE.Quaternion();
    let gone = false, worst = 0, where = "";
    for (let i = 0; i < 1100; i++) {
      stay();
      // (a gesture of the sample's asked for from half a second into a step on)
      if (i > 600 && !gone) gone = crowd.gesture(w, "M_Relaxed_Stand_Idle_Break_v08");
      if (i === 60 || i === 330 || i === 560) of.stance!.left = 0;
      if (i === 90) of.bearing!.hands("clasp", 4);
      if (i === 400) of.bearing!.hands("watch", 2);
      step();
      bones.forEach((o, k) => {
        o.getWorldQuaternion(q);
        const a = THREE.MathUtils.radToDeg(q.angleTo(last[k]!)), snap = Math.abs(a - had[k]!);
        if (i > 1 && snap > worst) { worst = snap; where = `${o.name} ${i}`; }
        had[k] = a; last[k]!.copy(q);
      });
    }
    expect(gone).toBe(true);
    expect(worst, where).toBeLessThan(4);
  }, 60000);
});
