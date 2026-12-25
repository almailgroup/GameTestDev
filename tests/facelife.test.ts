import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FACE_SEEN, FaceLife, faceHabitOf, type FaceNow } from "../src/engine/character/faceLife";
import { personaOf } from "../src/engine/character/persona";
import type { Bearing } from "../src/engine/animation/Bearing";
import { Crowd, type Walker } from "../src/playground/crowd/Crowd";
import { actAssets, Bench } from "./helpers/bench";
import { playerAssets } from "./helpers/character";
import { seeded } from "./helpers/puppets";

const AHEAD: FaceNow = { lookYaw: 0, lookPitch: 0, headYaw: 0, headPitch: 0, talking: false };
/** when each blink of `secs` began, s, and how long each took */
function blinks(seed: number, secs: number, fps = 60, now = AHEAD) {
  const f = new FaceLife(faceHabitOf(personaOf(seed)), seed), at: number[] = [], long: number[] = [];
  let shut = false, since = 0;
  for (let i = 0; i < secs * fps; i++) {
    f.update(1 / fps, now);
    const s = f.state.blink > 0.5;
    if (s && !shut) { at.push(i / fps); since = i; }
    if (!s && shut) long.push((i - since) / fps);
    shut = s;
  }
  return { at, long };
}

describe("a face that lives", () => {
  it("blinks some ten to thirty times a minute, never at even times, for a tenth of a second or so", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const { at, long } = blinks(seed * 977, 240), n = at.length / 4, gaps = at.slice(1).map((t, i) => t - at[i]!), mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      expect(n, `${seed}`).toBeGreaterThan(5); expect(n, `${seed}`).toBeLessThan(35);
      expect(Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length) / mean, `${seed}`).toBeGreaterThan(0.3);
      for (const d of long) { expect(d).toBeGreaterThan(0.03); expect(d).toBeLessThan(0.25); }
    }
  });

  it("is never two people's at once, and the same person's every time", () => {
    const all = Array.from({ length: 20 }, (_, i) => blinks(i * 31 + 5, 120).at);
    expect(blinks(5, 120).at).toEqual(all[0]);
    for (let i = 1; i < all.length; i++) {
      const same = all[i]!.filter(t => all[i - 1]!.some(u => Math.abs(t - u) < 0.05)).length;
      expect(same / all[i]!.length).toBeLessThan(0.2);
    }
    expect(new Set(all.map(a => a.length)).size).toBeGreaterThan(8);
  });

  it("blinks about as often at any frame rate", () => {
    const n = [20, 60, 165].map(fps => Array.from({ length: 12 }, (_, i) => blinks(i * 13 + 1, 180, fps).at.length).reduce((a, b) => a + b, 0));
    for (const x of n) expect(Math.abs(x - n[1]!) / n[1]!).toBeLessThan(0.2);
  });

  it("has the eyes on a thing before the head's round to it, and back in the middle once it is", () => {
    const f = new FaceLife(faceHabitOf(personaOf(9)), 9);
    for (let i = 0; i < 6; i++) f.update(1 / 60, { ...AHEAD, lookYaw: 0.9 });
    expect(f.state.gazeX).toBeGreaterThan(0.4);
    let most = 0, sum = 0;
    for (let i = 0; i < 600; i++) { f.update(1 / 60, { ...AHEAD, lookYaw: 0.9, headYaw: 0.9 }); if (i > 20) { most = Math.max(most, Math.abs(f.state.gazeX)); sum += f.state.gazeX; } }
    expect(most).toBeGreaterThan(0.03); expect(most).toBeLessThan(0.4); expect(Math.abs(sum / 580)).toBeLessThan(0.1);
  });

  it("opens its mouth for its turn to speak, syllable by syllable with rests between, and keeps it shut otherwise", () => {
    const f = new FaceLife(faceHabitOf(personaOf(9)), 9), jaw: number[] = [];
    for (let i = 0; i < 1200; i++) { f.update(1 / 60, { ...AHEAD, talking: true }); jaw.push(f.state.jaw); }
    let beats = 0, shut = 0;
    for (let i = 1; i < jaw.length - 1; i++) { if (jaw[i]! > 0.07 && jaw[i]! > jaw[i - 1]! && jaw[i]! >= jaw[i + 1]!) beats++; if (jaw[i]! < 0.03) shut++; }
    expect(Math.max(...jaw)).toBeLessThan(0.5);
    expect(beats / 20).toBeGreaterThan(1.8); expect(beats / 20).toBeLessThan(6);
    expect(shut / 1200).toBeGreaterThan(0.08); expect(shut / 1200).toBeLessThan(0.6);
    for (let i = 0; i < 60; i++) f.update(1 / 60, AHEAD);
    expect(f.state.jaw).toBeLessThan(0.01);
    for (let i = 0; i < 60; i++) f.update(1 / 60, { ...AHEAD, yawn: 1 });
    expect(f.state.jaw).toBeGreaterThan(0.8); expect(f.state.blink).toBeGreaterThan(0.8);
  });
});

describe("whose face it is", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("in the street: each one's once a frame near you, a yawn on it when they yawn; none further off, and left still", async () => {
    vi.spyOn(Math, "random").mockImplementation(seeded(7));
    const crowd = new Crowd(new THREE.Scene(), await playerAssets()), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500), up = new THREE.Vector3(0, 1, 0);
    crowd.ground = () => ({ y: 0, normal: up });
    crowd.zone = { x0: -9, x1: 9, z0: -9, z1: 9 };
    crowd.avoid.set(0, 0, -300);
    crowd.fill(10, 21);
    const told = new Map<object, number>(), real = FaceLife.prototype.update;
    vi.spyOn(FaceLife.prototype, "update").mockImplementation(function (this: FaceLife, dt: number, now: FaceNow) { told.set(this.state, (told.get(this.state) ?? 0) + 1); real.call(this, dt, now); });
    const go = (z: number, n: number, each?: () => void) => { cam.position.set(0, 3, z); cam.lookAt(0, 1, 0); cam.updateMatrixWorld(true); for (let i = 0; i < n; i++) { told.clear(); crowd.update(1 / 60, cam); each?.(); } };
    let near = 0;
    go(-12, 180, () => {
      for (const w of crowd.people) {
        const d = w.c.root.position.distanceTo(cam.position), n = told.get(w.c.face) ?? 0;
        expect(n).toBeLessThanOrEqual(1);
        if (d < FACE_SEEN - 0.5 && !w.away && !w.c.resting) { expect(n).toBe(1); near++; }
        if (d > FACE_SEEN + 0.5) expect(n).toBe(0);
      }
    });
    expect(near).toBeGreaterThan(200);
    // a yawn: the jaw down and the eyes shut, and then not
    const w = crowd.people.filter(o => !o.away && (o as { bearing?: Bearing }).bearing).sort((a, b) => a.c.root.position.distanceTo(cam.position) - b.c.root.position.distanceTo(cam.position))[0]! as Walker & { bearing: Bearing };
    w.mode = "stand"; w.until = 1e9; w.phoneNext = 1e9; w.carry = w.cup = null as never;
    let jaw = 0, lids = 0;
    go(-12, 60);
    w.bearing.drop(); go(-12, 60); w.bearing.reset(); w.bearing.hands("yawn", 3);
    go(-12, 240, () => { jaw = Math.max(jaw, w.c.face.jaw); if (w.bearing.yawning > 0.9) lids = Math.max(lids, w.c.face.blink); });
    expect(jaw).toBeGreaterThan(0.6);
    expect(lids).toBeGreaterThan(0.8);
    // you're gone from there: nothing worked out for any of them, and no mouth left open
    go(-60, 30, () => expect(told.size).toBe(0));
    for (const o of crowd.people) expect(o.c.face).toEqual({ blink: 0, gazeX: 0, gazeY: 0, jaw: 0, smile: 0 });
  }, 90000);

  it("the player's too, once a frame; still when he's knocked out", async () => {
    const b = await Bench.make(await actAssets()), p = b.start(0, 0);
    let n = 0;
    const real = FaceLife.prototype.update;
    vi.spyOn(FaceLife.prototype, "update").mockImplementation(function (this: FaceLife, dt: number, now: FaceNow) { if (this.state === p.character.face) n++; real.call(this, dt, now); });
    let shut = 0;
    b.hold(20, {}, "stand", () => { shut = Math.max(shut, p.character.face.blink); return false; });
    expect(n).toBe(Math.round(20 * 60));
    expect(shut).toBeGreaterThan(0.8);
    p.takeHit(new THREE.Vector3(0, 20, -260), p.character.bone("Head")!.getWorldPosition(new THREE.Vector3()), "head");
    b.hold(1, {}, "down");
    expect(p.active).not.toBeNull();
    expect(p.character.face.jaw + p.character.face.blink + Math.abs(p.character.face.gazeX)).toBe(0);
  }, 60000);
});
