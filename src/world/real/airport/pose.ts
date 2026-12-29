/**
 * How the terminal's people stand, walk and sit, worked out once and kept in a picture: for a man, a woman and
 * two children, each way of standing or walking a few seconds of it, every bone's place at every moment a row
 * of the picture. The graphics card reads anybody's pose from it (Bodies.ts), between two moments and between
 * two ways of standing, so two hundred people cost no bones to work out.
 *
 * The clips are the game's own (Character), carried as the people in the streets carry themselves (Bearing), with
 * the hands put where they're wanted for a case, a trolley, a board. A piece at each `next()` of `bake`.
 */
import * as THREE from "three";
import type { CharacterAssets } from "../../../engine/character/assets";
import { put } from "../../../engine/character/bones";
import { Character } from "../../../engine/character/Character";
import { fromSeed } from "../../../engine/character/params";
import { Bearing, habitOf, type Rest } from "../../../engine/animation/Bearing";
import { bend } from "../../../engine/animation/FootIK";
import { gripAt, handsOf } from "../../../engine/animation/Hands";
import { rng, type Stance } from "./folk";

export type Body = "m" | "f" | "boy" | "girl";
/** a way of standing: where its rows start, how many (one more follows, the first again), how long it takes, s, or (walking) how far it goes, m, at the size it's kept in; and how tall that body is */
export interface Clip { row: number; n: number; time: number; stride: number; loop: boolean }
export interface Kept { clips: Map<string, Clip>; tall: number }

const BONES = 65;
export const ACROSS = BONES * 3;
interface Way { name: string; clip: string; from?: number; time?: number; n: number; v?: number; rest?: Rest; hands?: "pull" | "push" | "board" | "reach" | "type" | "eat"; nod?: number; sit?: number; seed: number; once?: boolean; kids?: boolean }
const WALK = "M_Neutral_Walk_Loop_F", STROLL = "M_Relaxed_Walk_Loop_F", IDLE = "M_Relaxed_Stand_Idle_Loop", STILL = "M_Neutral_Stand_Idle_Loop", SIT = "M_interaction_bench_idle_loop", DOWN = "M_interaction_bench_into_F_Lfoot";
const WAYS: readonly Way[] = [
  { name: "walk0", clip: WALK, n: 64, v: 1.3, seed: 3, kids: true }, { name: "walk1", clip: STROLL, n: 64, v: 1.1, seed: 11, kids: true }, { name: "walk2", clip: WALK, n: 64, v: 1.3, seed: 27 },
  { name: "walkPull", clip: WALK, n: 64, v: 1.3, hands: "pull", seed: 5 }, { name: "walkPush", clip: STROLL, n: 64, v: 1, hands: "push", seed: 8 }, { name: "walkPhone", clip: STROLL, n: 64, v: 1, rest: "phone", seed: 13 }, { name: "walkCall", clip: STROLL, n: 64, v: 1, rest: "call", seed: 21 }, { name: "walkBehind", clip: STROLL, n: 64, v: 1, rest: "behind", seed: 33 },
  { name: "easy0", clip: IDLE, n: 44, seed: 4, kids: true }, { name: "easy1", clip: STILL, n: 44, seed: 9, kids: true }, { name: "easy2", clip: "M_Relaxed_Stand_Idle_Break_v02", n: 44, seed: 15 }, { name: "easy3", clip: "M_Neutral_Stand_Idle_Break_v03", n: 44, seed: 22 },
  { name: "look", clip: "M_Relaxed_Stand_Idle_Break_v05", n: 44, seed: 31, kids: true },
  { name: "phone", clip: IDLE, n: 26, rest: "phone", seed: 6, kids: true }, { name: "call", clip: STILL, n: 26, rest: "call", seed: 7 }, { name: "clasp", clip: STILL, n: 26, rest: "clasp", seed: 12 }, { name: "behind", clip: STILL, n: 26, rest: "behind", seed: 14 },
  { name: "hips", clip: IDLE, n: 26, rest: "hips", seed: 16 }, { name: "fold", clip: IDLE, n: 26, rest: "fold", seed: 17 }, { name: "type", clip: STILL, n: 26, hands: "type", seed: 18 }, { name: "reach", clip: IDLE, n: 26, hands: "reach", seed: 19, kids: true },
  { name: "pull", clip: IDLE, n: 26, hands: "pull", seed: 20 }, { name: "push", clip: STILL, n: 26, hands: "push", seed: 23 }, { name: "board", clip: STILL, n: 26, hands: "board", seed: 24 },
  { name: "sit0", clip: SIT, n: 40, sit: 0.02, seed: 25, kids: true }, { name: "sit1", clip: SIT, n: 26, sit: 0.12, rest: "phone", seed: 26 },
  { name: "eat", clip: SIT, n: 48, time: 5.5, sit: 0.1, hands: "eat", seed: 29 }, { name: "doze", clip: SIT, n: 20, sit: 0.05, rest: "fold", nod: 0.55, seed: 30 },
  { name: "down", clip: DOWN, from: 3.4, n: 26, seed: 28, once: true, kids: true },
];
/** what a stance is called here (some have a few) */
export function wayOf(p: { id: number; stance: Stance; child: boolean }, walking: boolean): string {
  if (p.child) return walking ? `walk${p.id % 2}` : p.stance === "phone" ? "phone" : p.stance === "reach" ? "reach" : p.stance === "look" ? "look" : `easy${p.id % 2}`;
  if (walking) switch (p.stance) { case "pull": return "walkPull"; case "push": return "walkPush"; case "phone": return "walkPhone"; case "call": return "walkCall"; case "behind": return "walkBehind"; default: return `walk${p.id % 3}`; }
  return p.stance === "easy" ? `easy${p.id % 4}` : p.stance === "pray" ? "clasp" : p.stance === "eat" || p.stance === "doze" ? `easy${p.id % 4}` : p.stance;
}

const F = new THREE.Vector3(0, 0, 1), R = new THREE.Vector3(-1, 0, 0), T = new THREE.Vector3(), M = new THREE.Matrix4(), INV = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion();

export class Poses {
  readonly of = {} as Record<Body, Kept>;
  /** both hands' grips at each row: [left x, y, z, right x, y, z], from the feet, facing z */
  hands = new Float32Array(0);
  picture: THREE.DataTexture | null = null;
  rows = 0;

  *bake(assets: CharacterAssets): Generator<void, void, void> {
    const bodies: readonly Body[] = ["m", "f", "boy", "girl"];
    for (const b of bodies) for (const w of WAYS) if (b === "m" || b === "f" || w.kids) this.rows += w.n + 1;
    const out = new Uint16Array(this.rows * ACROSS * 4), H = THREE.DataUtils.toHalfFloat; this.hands = new Float32Array(this.rows * 6);
    let row = 0;
    for (const b of bodies) {
      const kid = b === "boy" || b === "girl", p = fromSeed(b === "m" || b === "boy" ? 965 : 12, b === "m" || b === "boy" ? "male" : "female");
      Object.assign(p, { height: kid ? 156 : b === "m" ? 175 : 162, weight: 0, muscle: 0.1, shoulders: kid ? -0.6 : 0, legs: kid ? -1 : 0, arms: kid ? -0.7 : 0, head: 0 });
      const c = new Character(assets, p), kept: Kept = { clips: new Map(), tall: p.height / 100 }; this.of[b] = kept;
      yield;
      let mesh: THREE.SkinnedMesh | null = null; c.root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh ??= o as THREE.SkinnedMesh; });
      const sk = mesh!.skeleton, s = c.scale, head = c.bone("Head"), arms = (["l", "r"] as const).map(q => ({ thigh: c.bone(`upperarm_${q}`)!, calf: c.bone(`lowerarm_${q}`)!, foot: c.bone(`hand_${q}`)! }));
      for (const w of WAYS) {
        if (kid && !w.kids) continue;
        const name = assets.clips.has(w.clip) ? w.clip : w.v ? WALK : IDLE, len = c.clipLength(name), from = Math.min(w.from ?? 0, len * 0.8), span = Math.min(w.time ?? 99, len - from), r = rng(w.seed * 7919);
        const habit = { ...habitOf(r, { woman: b === "f" }), breath: 0 }; if (w.hands) habit.wide = 0;
        const bear = new Bearing(c, habit, r());
        const pose = (t: number, dt: number): void => {
          c.playAt(name, from + t * span, 0); c.update(0); c.root.updateMatrixWorld(true);
          if (w.rest) bear.hands(w.rest, 1e6);
          bear.apply(dt, { yaw: 0, v: w.v ?? 0, turn: 0, on: 1, arms: false, ...(w.sit !== undefined ? { sit: w.sit } : {}) });
          c.root.updateMatrixWorld(true);
          if (w.nod && head) { for (const [b, k] of [[head.parent, 0.45], [head, 0.55]] as const) if (b) { b.getWorldQuaternion(Q1); Q2.setFromAxisAngle(R, -w.nod * k); Q1.premultiply(Q2); b.parent!.getWorldQuaternion(Q2); b.quaternion.copy(Q2.invert().multiply(Q1)); b.updateMatrixWorld(true); } }
          if (w.hands) { this.reach(c, arms, w.hands, s, t); c.root.updateMatrixWorld(true); }
          if (kid && head) { head.scale.setScalar(1.3); head.updateMatrixWorld(true); }
        };
        for (let k = 0; k < 14; k++) pose(0, 0.1);
        yield;
        const clip: Clip = { row, n: w.n, time: span, stride: w.v ? c.strideOf(name) : 0, loop: !w.once }; kept.clips.set(w.name, clip);
        for (let k = 0; k <= w.n; k++) {
          pose(w.once ? k / w.n * 0.999 : (k % w.n) / w.n, 0);
          INV.copy(c.root.matrixWorld).invert(); let o = row * ACROSS * 4;
          for (let q = 0; q < sk.bones.length; q++) { M.multiplyMatrices(INV, sk.bones[q]!.matrixWorld).multiply(sk.boneInverses[q]!).multiply(mesh!.bindMatrix); const e = M.elements; for (let i = 0; i < 3; i++) { out[o++] = H(e[i]!); out[o++] = H(e[i + 4]!); out[o++] = H(e[i + 8]!); out[o++] = H(e[i + 12]!); } }
          for (const [i, a] of arms.entries()) { gripAt(a.foot, i === 0, "phone", s, T).applyMatrix4(INV); this.hands.set([T.x, T.y, T.z], row * 6 + i * 3); }
          row++;
          if (k % 3 === 2) yield;
        }
        if (kid && head) head.scale.setScalar(1);
        yield;
      }
      c.dispose();
      yield;
    }
    const t = this.picture = new THREE.DataTexture(out, ACROSS, this.rows, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  }

  /** the arms put to something: a handle behind them, a bar before them, a board, a counter */
  private reach(c: Character, arms: { thigh: THREE.Bone; calf: THREE.Bone; foot: THREE.Bone }[], what: NonNullable<Way["hands"]>, s: number, t: number): void {
    const wave = Math.sin(t * Math.PI * 2), at = (side: number, right: number, up: number, ahead: number): void => {
      const a = arms[side]!; for (const b of [a.thigh, a.calf, a.foot]) put(b);
      T.copy(R).multiplyScalar(right * s).addScaledVector(F, ahead * s); T.y = up * s;
      bend(a, T, R); // (to the right, given as the left: so an elbow points back, not forward as a knee does)
      a.thigh.updateMatrixWorld(true); handsOf(c).pose(side as 0 | 1, what === "type" || what === "reach" || what === "eat" ? "rest" : "handle", 1);
    };
    switch (what) {
      case "pull": at(1, 0.27, 0.83, -0.2); break;
      case "push": at(0, -0.21, 1.03, 0.36); at(1, 0.21, 1.03, 0.36); break;
      case "board": at(0, -0.2, 1.16, 0.3); at(1, 0.2, 1.16, 0.3); break;
      case "type": at(0, -0.13, 1.0 + 0.012 * Math.sin(t * 50), 0.38); at(1, 0.13, 1.0 + 0.012 * Math.cos(t * 44), 0.38); break;
      case "eat": { const e = Math.max(0, Math.sin(t * Math.PI * 4 - 0.6)), k = e * e * (3 - 2 * e); at(0, -0.17, 0.81, 0.2); at(1, 0.15 - 0.08 * k, 0.83 + 0.29 * k, 0.24 - 0.16 * k); break; }
      case "reach": at(1, 0.14, 1.13 + 0.03 * wave, 0.43); break;
    }
  }
  dispose(): void { this.picture?.dispose(); this.picture = null; }
}
export const WALKS: ReadonlySet<string> = new Set(WAYS.filter(w => w.v).map(w => w.name));
