import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { DIMS, MotionDatabase, rigOf, rootAt } from "../src/engine/motion/Database";
import { moveSpring, turnSpring } from "../src/engine/motion/Spring";

const dir = "public/assets/characters/";
const buf = (f: string) => { const b = readFileSync(dir + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

async function body(): Promise<THREE.Object3D> {
  const gltf = await new GLTFLoader().parseAsync(buf("body-male.glb"), "");
  return gltf.scene;
}

async function locomotion(): Promise<THREE.AnimationClip[]> {
  const out: THREE.AnimationClip[] = [];
  for (const g of ["idle", "walk-neutral", "run-neutral", "sprint"]) out.push(...(await readUnrealPack(buf(`ue/${g}.bin`))));
  return out.filter(c => c.name.startsWith("M_Neutral_"));
}

describe("springs", () => {
  it("move to the goal velocity and settle", () => {
    const m = { x: 0, z: 0, vx: 0, vz: 0, ax: 0, az: 0 };
    for (let i = 0; i < 120; i++) moveSpring(m, 2, 0, 0.2, 1 / 60, m);
    expect(m.vx).toBeCloseTo(2, 2);
    expect(m.x).toBeGreaterThan(3);
    const t = { yaw: 0, w: 0 };
    for (let i = 0; i < 120; i++) turnSpring(t, 3, 0.15, 1 / 60, t);
    expect(t.yaw).toBeCloseTo(3, 2);
  });
});

describe("motion database", async () => {
  const rig = rigOf(await body());
  const clips = await locomotion();
  const db = new MotionDatabase(clips, rig);

  it("holds every frame of the standing locomotion clips", () => {
    expect(db.clips.length).toBeGreaterThan(100);
    expect(db.frames).toBeGreaterThan(10000);
    expect(db.features.length).toBe(db.frames * DIMS);
    for (let i = 0; i < db.features.length; i += 997) expect(Number.isFinite(db.features[i])).toBe(true);
  });

  it("a walk loop's root goes forward at walking pace, and loops on past its end", () => {
    const c = db.clips[db.byName.get("M_Neutral_Walk_Loop_F")!]!;
    expect(c.loops).toBe(true);
    const a = rootAt(c, 0), b = rootAt(c, c.fps), far = rootAt(c, c.n * 2.5);
    const speed = Math.hypot(b.x - a.x, b.z - a.z);
    expect(speed).toBeGreaterThan(1.2);
    expect(speed).toBeLessThan(2.2);
    expect(far.z).toBeGreaterThan(b.z * 2);
  });

  it("finds a frame of its own: a frame's features find that frame", () => {
    for (const name of ["M_Neutral_Walk_Loop_F", "M_Neutral_Run_Loop_F", "M_Neutral_Stand_Idle_Loop"]) {
      const ci = db.byName.get(name)!;
      const row = db.row(ci, 0.4);
      const q = db.features.slice(row * DIMS, row * DIMS + DIMS);
      const r = db.search(q);
      expect(r.cost).toBeLessThan(1e-6);
    }
  });

  it("finds the same frame as looking at every one of them", () => {
    const F = db.features, all = (q: Float32Array, limit: number, skip: (c: number) => boolean) => {
      let row = -1, best = limit;
      for (let r = 0; r < db.frames; r++) {
        const c = db.clipOf[r]!;
        if (!db.searchable[r] || skip(c)) continue;
        let s = db.clipBias[c]!;
        for (let d = 0; d < DIMS; d++) s += (F[r * DIMS + d]! - q[d]!) ** 2;
        if (s < best) { best = s; row = r; }
      }
      return row;
    };
    db.clips.forEach((c, i) => { db.clipBias[i] = c.loops ? -1.5 : 0; });
    for (let i = 0; i < 60; i++) {
      // (somewhere between two frames, and off to a side)
      const a = (i * 7919) % db.frames, b = (i * 104729) % db.frames, q = new Float32Array(DIMS);
      for (let d = 0; d < DIMS; d++) q[d] = F[a * DIMS + d]! * 0.7 + F[b * DIMS + d]! * 0.3 + Math.sin(i * 3 + d) * 0.2;
      const skip = (c: number) => i % 3 === 0 && c % 4 === 1, from = i % 2 ? a : -1, r = { ...db.search(q, from, skip) };
      expect(r.row).toBe(all(q, from < 0 ? Infinity : r.currentCost, skip));
    }
    db.clipBias.fill(0);
  });

  it("can be made a little at a time, and comes out the same", () => {
    const slow = new MotionDatabase(clips.slice(0, 30), rig, false), whole = new MotionDatabase(clips.slice(0, 30), rig);
    let goes = 0;
    while (!slow.make(0)) goes++;
    expect(goes).toBeGreaterThan(100);
    expect(slow.features).toEqual(whole.features);
    const q = whole.features.slice(DIMS * 100, DIMS * 101);
    expect(slow.search(q)).toEqual(whole.search(q));
  });

  it("standing still, asked to walk ahead, picks a walk start", () => {
    const idle = db.byName.get("M_Neutral_Stand_Idle_Loop")!;
    const row = db.row(idle, 0.5);
    const q = db.features.slice(row * DIMS, row * DIMS + DIMS);
    // future path: speeding up to 1.75 m/s straight ahead, facing ahead
    const m = { x: 0, z: 0, vx: 0, vz: 0, ax: 0, az: 0 };
    let t = 0;
    for (let i = 0; i < 3; i++) {
      while (t < (i + 1) / 3 - 1e-9) { moveSpring(m, 0, 1.75, 0.25, 1 / 60, m); t += 1 / 60; }
      q[i * 2] = db.norm(i * 2, m.x);
      q[i * 2 + 1] = db.norm(i * 2 + 1, m.z);
      q[6 + i * 2] = db.norm(6 + i * 2, 0);
      q[6 + i * 2 + 1] = db.norm(6 + i * 2 + 1, 1);
    }
    const r = db.search(q);
    const name = db.clips[db.clipOf[r.row]!]!.name;
    expect(name).toMatch(/Walk_Start|Walk_Loop|Start/);
  });
});

describe("motion matcher", async () => {
  const { locomotionDatabase, MotionMatcher } = await import("../src/engine/motion/Matcher");
  const clips = new Map((await locomotion()).map(c => [c.name, c] as const));
  const db = locomotionDatabase(clips, await body())!;
  const second = locomotionDatabase(clips, await body())!;

  it("sets off with a start clip, follows the controls, and stops", () => {
    const mm = new MotionMatcher(db);
    const p = { x: 0, z: 0, yaw: 0 }, out = { dx: 0, dz: 0, dyaw: 0 };
    const seen: string[] = [];
    const run = (secs: number, vx: number, vz: number, yaw: number) => {
      for (let t = 0; t < secs; t += 1 / 60) {
        mm.step(1 / 60, p, { vx, vz, yaw }, 1, out);
        p.x += out.dx; p.z += out.dz; p.yaw += out.dyaw;
        if (seen[seen.length - 1] !== mm.clipName) seen.push(mm.clipName);
      }
    };
    mm.reset(0, 0, 0);
    run(0.5, 0, 0, 0);
    run(3, 0, 1.95, 0);
    expect(seen.some(n => /Walk_Start/.test(n))).toBe(true);
    expect(p.z).toBeGreaterThan(4);
    expect(Math.abs(p.x)).toBeLessThan(0.3);
    run(3, 0, 0, 0);
    const z = p.z;
    run(1, 0, 0, 0);
    expect(Math.abs(p.z - z)).toBeLessThan(0.05);
    run(3, 1.95, 0, Math.PI / 2);
    expect(p.x).toBeGreaterThan(3);
    // a run, then letting go: it stops, and ends standing (not frozen at the end of a stop or turn clip)
    run(3, 4.86, 0, Math.PI / 2);
    run(4, 0, 0, p.yaw);
    expect(mm.clipName).toMatch(/Idle/);
    expect(Math.abs(Math.atan2(Math.sin(p.yaw - Math.PI / 2), Math.cos(p.yaw - Math.PI / 2)))).toBeLessThan(0.15);
  });
  it("keeps settling into the walk and run loops after being handed another set of clips", () => {
    // the player swaps sets (standing, crouching, landing): each must keep the preference for loops
    const mm = new MotionMatcher(db);
    const p = { x: 0, z: 0, yaw: 0 }, out = { dx: 0, dz: 0, dyaw: 0 };
    mm.reset(0, 0, 0);
    for (let t = 0; t < 1; t += 1 / 60) { mm.step(1 / 60, p, { vx: 0, vz: 1.95, yaw: 0 }, 1, out); p.x += out.dx; p.z += out.dz; p.yaw += out.dyaw; }
    mm.db = second;
    mm.reset(p.x, p.z, p.yaw, 0, 1.95);
    let onLoop = 0, n = 0, changes = 0, last = "";
    for (let t = 0; t < 6; t += 1 / 60) {
      mm.step(1 / 60, p, { vx: 0, vz: t < 3 ? 1.95 : 4.86, yaw: 0 }, 1, out);
      p.x += out.dx; p.z += out.dz; p.yaw += out.dyaw;
      if (t > 1.2 && t < 3 || t > 4.2) { n++; if (/_(Walk|Run)_Loop_F$/.test(mm.clipName)) onLoop++; }
      if (mm.clipName !== last) { changes++; last = mm.clipName; }
    }
    expect(onLoop / n).toBeGreaterThan(0.9);
    expect(changes).toBeLessThan(7);
  });
});
