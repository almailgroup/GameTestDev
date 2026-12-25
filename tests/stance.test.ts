import { readFileSync } from "node:fs";
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { FOOT_IK, FootIK } from "../src/engine/animation/FootIK";
import { handsOf } from "../src/engine/animation/Hands";
import { stanceFor, StanceLayer, type Stance } from "../src/engine/animation/Stance";
import type { CharacterAssets } from "../src/engine/character/assets";
import { Character } from "../src/engine/character/Character";
import { personaOf } from "../src/engine/character/persona";
import { readUnrealPack } from "../src/engine/character/unrealPack";
import { PLAYER, playerAssets } from "./helpers/character";

/** Nobody stands like anybody else: on one leg, the arms hanging beside them, by who they are and the body they're in. */
let assets: CharacterAssets;
beforeAll(async () => {
  assets = await playerAssets();
  const b = readFileSync("public/assets/characters/ue/idle-relaxed.bin");
  for (const c of await readUnrealPack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)) assets.clips.set(c.name, c);
}, 60000);

const IDLES = ["M_Relaxed_Stand_Idle_Loop", "M_Neutral_Stand_Idle_Loop"], up = new THREE.Vector3(0, 1, 0);
function stood(st: Stance | null, clip = IDLES[0]!, seed = 5) {
  const c = new Character(assets, PLAYER), ik = new FootIK(c), layer = st && new StanceLayer(c, st, seed);
  c.play(clip, 0);
  const at = (n: string) => c.bone(n)!.getWorldPosition(new THREE.Vector3());
  const step = (dt: number) => { ik.undo(); c.update(dt); layer?.apply(dt, 1, 1, 0); const on = c.footContact(); if (layer && layer.stepping >= 0) on[layer.stepping as 0 | 1] = false; ik.apply(() => ({ y: 0, normal: up }), 1, dt, FOOT_IK, { contact: on }); c.root.updateMatrixWorld(true); };
  for (let i = 0; i < 180; i++) step(1 / 60);
  // (the hand from the hip beside it, m; how far up the hips are on the left over the right, and the shoulders)
  const look = () => ({ hand: at("hand_l").x - at("pelvis").x, other: at("pelvis").x - at("hand_r").x, hips: at("thigh_l").y - at("thigh_r").y, shoulders: at("upperarm_l").y - at("upperarm_r").y, feet: at("foot_l").x - at("foot_r").x, over: at("pelvis").x, head: at("Head"), neck: at("neck_01").z - at("pelvis").z });
  return { c, layer, step, at, look };
}

describe("standing about", () => {
  it("is the same person every time, and nobody else", () => {
    const who = Array.from({ length: 200 }, (_, i) => stanceFor(personaOf(i * 7919 + 3), { weight: ((i * 37) % 200) / 100 - 1, woman: i % 2 === 0 }));
    expect(stanceFor(personaOf(3), { weight: -1, woman: true })).toEqual(who[0]);
    expect(new Set(who.map(s => [s.rest.toFixed(1), s.width.toFixed(2), s.back.toFixed(2), s.chin.toFixed(2), s.toes[1].toFixed(1), s.drop.toFixed(2)].join())).size).toBeGreaterThan(195);
    const spread = (f: (s: Stance) => number) => { const a = who.map(f).sort((x, y) => x - y); return a[190]! - a[10]!; };
    expect(spread(s => s.width)).toBeGreaterThan(0.12);
    expect(spread(s => s.stoop + s.chin)).toBeGreaterThan(0.2);
    expect(spread(s => s.back)).toBeGreaterThan(0.09);
    expect(spread(s => s.toes[1])).toBeGreaterThan(0.3);
    expect(who.filter(s => s.leg === 0).length).toBeGreaterThan(50);
  });

  it("goes by the body and the years", () => {
    const p = { ...personaOf(40), kind: "steady" as const, age: 0.3 }, plain = stanceFor(p), heavy = stanceFor(p, { weight: 1 }), slight = stanceFor(p, { weight: -1 }), old = stanceFor({ ...p, age: 0.95 }), shy = stanceFor({ ...p, kind: "shy" }), proud = stanceFor({ ...p, kind: "proud" });
    expect(heavy.width).toBeGreaterThan(plain.width + 0.06); expect(heavy.hips + heavy.clear).toBeGreaterThan(plain.hips + plain.clear + 0.05); expect(heavy.back).toBeGreaterThan(plain.back + 0.05);
    expect(slight.width).toBeLessThan(plain.width);
    expect(old.stoop).toBeGreaterThan(plain.stoop + 0.08);
    expect(proud.width).toBeGreaterThan(shy.width + 0.1); expect(shy.chin + shy.stoop).toBeGreaterThan(proud.chin + proud.stoop + 0.2);
    expect(stanceFor(p, { belly: 1 }).back).toBeGreaterThan(plain.back + 0.03);
  });

  it("rests on one leg: that hip up, that shoulder down, the head over it level; and goes over to the other in time", () => {
    const st = stanceFor({ ...personaOf(8), kind: "easygoing", age: 0.3 }), { layer, step, look } = stood(st);
    const seen = [1, -1].map(() => { const was = layer!.side; const l = look(); for (let i = 0; i < 60 * 90 && Math.sign(layer!.side) === Math.sign(was); i++) step(1 / 60); for (let i = 0; i < 150; i++) step(1 / 60); return { side: Math.sign(was), ...l }; });
    expect(seen[0]!.side).toBe(-seen[1]!.side);
    for (const l of seen) {
      expect(l.hips * l.side).toBeGreaterThan(0.01);
      expect(l.shoulders * l.side).toBeLessThan(-0.004);
      expect(l.over * l.side).toBeGreaterThan(0.025);
      expect(Math.abs(l.head.x - l.over)).toBeLessThan(6);
    }
  }, 30000);

  it("has the arms hanging by the hips, over either idle", () => {
    for (const clip of IDLES) {
      const st = stanceFor({ ...personaOf(8), kind: "steady", age: 0.3 }), before = stood(null, clip).look(), after = stood(st, clip).look();
      for (const k of ["hand", "other"] as const) { expect(after[k], `${clip} ${k}`).toBeLessThan(Math.min(0.31, before[k])); expect(after[k], clip).toBeGreaterThan(0.17); }
      expect(after.feet, clip).toBeLessThan(0.3);
    }
  }, 30000);

  it("moves nobody's feet over the ground, and nothing in a jerk, at 20 and 165 frames a second", () => {
    for (const fps of [20, 60, 165]) {
      const { step, at } = stood(stanceFor({ ...personaOf(8), kind: "lively", age: 0.3 }));
      let hand = at("hand_r"), head = at("Head"), foot = at("ball_l"), slid = 0, fast = 0, quick = 0;
      const every = Math.round(fps / 20);
      for (let i = 1; i <= 25 * fps; i++) {
        step(1 / fps);
        const f = at("ball_l");
        if (f.y < 0.03 && foot.y < 0.03) slid += Math.hypot(f.x - foot.x, f.z - foot.z);
        foot = f;
        // (over a twentieth of a second: the clip itself jumps 4 mm where its end meets its beginning)
        if (i % every) continue;
        const h = at("hand_r"), d = at("Head");
        fast = Math.max(fast, h.distanceTo(hand) * 20); quick = Math.max(quick, d.distanceTo(head) * 20);
        hand = h; head = d;
      }
      expect(fast, `${fps} hand m/s`).toBeLessThan(0.3);
      expect(quick, `${fps} head m/s`).toBeLessThan(0.25);
      expect(slid, `${fps} m slid in 25 s`).toBeLessThan(0.05);
    }
  }, 60000);
});

describe("hands", () => {
  /** how far a finger's closed from the back of the hand to its tip, radians */
  const closed = (c: Character, f: string, s = "l") => { const w = (n: string) => c.bone(n)!.getWorldPosition(new THREE.Vector3()), a = w(`${f}_01_${s}`), b = w(`${f}_02_${s}`), e = w(`${f}_03_${s}`), k = w(`hand_${s}`); return b.clone().sub(a).angleTo(e.sub(b)) + a.clone().sub(k).angleTo(b.sub(a)); };
  it("hang a little closed, each finger more than the one before, no two people's alike; and shut round a handle", () => {
    const { c } = stood(null), h = handsOf(c), set = (g: "rest" | "handle", loose = 1, seed = 0) => { h.belongTo(loose, seed); h.pose(0, g, 1); c.root.updateMatrixWorld(true); return ["index", "middle", "ring", "pinky"].map(f => closed(c, f)); };
    const rest = set("rest");
    expect(rest[0]!).toBeGreaterThan(0.1); expect(rest[3]!).toBeLessThan(1.6); expect(rest[3]! + rest[2]!).toBeGreaterThan(rest[0]! + rest[1]! + 0.15);
    const tight = set("rest", 1.5, 3), open = set("rest", 0.6, 9);
    for (let i = 0; i < 4; i++) expect(tight[i]!).toBeGreaterThan(open[i]! + 0.1);
    const grip = set("handle");
    for (let i = 0; i < 4; i++) expect(grip[i]!).toBeGreaterThan(rest[i]! + 0.7);
    expect(handsOf(c)).toBe(h);
  });
});
