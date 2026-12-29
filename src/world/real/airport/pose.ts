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
import { personFor } from "../../../engine/character/people/look";
import { Bearing, habitOf, type Rest } from "../../../engine/animation/Bearing";
import { bend, face } from "../../../engine/animation/FootIK";
import { holdOf, type Held } from "../../../engine/animation/HandHold";
import { type Grip, GRIPS, gripAt, handsOf } from "../../../engine/animation/Hands";
import { phoneIn } from "../../../engine/animation/phone";
import { rng, type Stance } from "./folk";

export type Body = "m" | "f" | "boy" | "girl";
/** what's kept of the hands at each moment, beside the bones: a phone's place in the left one and how it lies (7 numbers), a cup's in the right (3); from the feet, facing z */
export const HELD = 10;
/**
 * Where what they push, pull or hold up comes to their hands, for a body of the ordinary size: to their right, up,
 * ahead, m (People.ts puts the things there, as much larger or smaller as they are).
 */
export const HANDLES = { pull: [0.3, 0.888, -0.23], stand: [0.36, 1.035, -0.12], push: [0.2, 1.03, 0.36], board: [0.17, 1.08, 0.32], cup: [0.15, 0.81, 0.27] } as const;
/** a way of standing: where its rows start, how many (one more follows, the first again), how long it takes, s, or (walking) how far it goes, m, at the size it's kept in; and how tall that body is */
export interface Clip { row: number; n: number; time: number; stride: number; loop: boolean }
export interface Kept { clips: Map<string, Clip>; tall: number; /** how large a body it is, by the ordinary one (Character.scale) */ s: number }

const BONES = 65;
export const ACROSS = BONES * 3;
interface Way { name: string; clip: string; from?: number; time?: number; n: number; v?: number; rest?: Rest; hands?: "pull" | "stand" | "push" | "board" | "reach" | "type" | "eat"; nod?: number; sit?: number; seed: number; once?: boolean; kids?: boolean }
const WALK = "M_Neutral_Walk_Loop_F", STROLL = "M_Relaxed_Walk_Loop_F", IDLE = "M_Relaxed_Stand_Idle_Loop", STILL = "M_Neutral_Stand_Idle_Loop", SIT = "M_interaction_bench_idle_loop", DOWN = "M_interaction_bench_into_F_Lfoot";
const WAYS: readonly Way[] = [
  { name: "walk0", clip: WALK, n: 64, v: 1.3, seed: 3, kids: true }, { name: "walk1", clip: STROLL, n: 64, v: 1.1, seed: 11, kids: true }, { name: "walk2", clip: WALK, n: 64, v: 1.3, seed: 27 },
  { name: "walkPull", clip: WALK, n: 64, v: 1.3, hands: "pull", seed: 5 }, { name: "walkPush", clip: STROLL, n: 64, v: 1, hands: "push", seed: 8 }, { name: "walkPhone", clip: STROLL, n: 64, v: 1, rest: "phone", seed: 13 }, { name: "walkCall", clip: STROLL, n: 64, v: 1, rest: "call", seed: 21 }, { name: "walkBehind", clip: STROLL, n: 64, v: 1, rest: "behind", seed: 33 },
  { name: "easy0", clip: IDLE, n: 44, seed: 4, kids: true }, { name: "easy1", clip: STILL, n: 44, seed: 9, kids: true }, { name: "easy2", clip: "M_Relaxed_Stand_Idle_Break_v02", n: 44, seed: 15 }, { name: "easy3", clip: "M_Neutral_Stand_Idle_Break_v03", n: 44, seed: 22 },
  { name: "look", clip: "M_Relaxed_Stand_Idle_Break_v05", n: 44, seed: 31, kids: true },
  { name: "phone", clip: IDLE, n: 26, rest: "phone", seed: 6, kids: true }, { name: "call", clip: STILL, n: 26, rest: "call", seed: 7 }, { name: "clasp", clip: STILL, n: 26, rest: "clasp", seed: 12 }, { name: "behind", clip: STILL, n: 26, rest: "behind", seed: 14 },
  { name: "hips", clip: IDLE, n: 26, rest: "hips", seed: 16 }, { name: "fold", clip: IDLE, n: 26, rest: "fold", seed: 17 }, { name: "type", clip: STILL, n: 26, hands: "type", seed: 18 }, { name: "reach", clip: IDLE, n: 26, hands: "reach", seed: 19, kids: true },
  { name: "pull", clip: IDLE, n: 26, hands: "stand", seed: 20 }, { name: "push", clip: STILL, n: 26, hands: "push", seed: 23 }, { name: "board", clip: STILL, n: 26, hands: "board", seed: 24 },
  { name: "sit0", clip: SIT, n: 40, sit: 0.02, seed: 25, kids: true }, { name: "sit1", clip: SIT, n: 26, sit: 0.12, rest: "phone", seed: 26 },
  { name: "eat", clip: SIT, n: 48, time: 5.5, sit: 0.1, hands: "eat", seed: 29 }, { name: "doze", clip: SIT, n: 20, sit: 0.05, rest: "fold", nod: 0.55, seed: 30 },
  { name: "down", clip: DOWN, from: 3.4, n: 26, seed: 28, once: true, kids: true },
];
/** what a stance is called here (some have a few); whatever they have with them, their hands are on it as they walk, and on nothing that's gone */
export function wayOf(p: { id: number; stance: Stance; child: boolean; case_?: boolean; trolley?: boolean; cart?: boolean }, walking: boolean): string {
  if (p.child) return walking ? `walk${p.id % 2}` : p.stance === "phone" ? "phone" : p.stance === "reach" ? "reach" : p.stance === "look" ? "look" : `easy${p.id % 2}`;
  const push = p.trolley || p.cart; if (walking && (push || p.case_)) return push ? "walkPush" : "walkPull";
  if ((p.stance === "pull" && !p.case_) || (p.stance === "push" && !push)) return walking ? `walk${p.id % 3}` : `easy${p.id % 4}`;
  if (walking) switch (p.stance) { case "phone": return "walkPhone"; case "call": return "walkCall"; case "behind": return "walkBehind"; default: return `walk${p.id % 3}`; }
  return p.stance === "easy" ? `easy${p.id % 4}` : p.stance === "pray" ? "clasp" : p.stance === "eat" || p.stance === "doze" ? `easy${p.id % 4}` : p.stance;
}

const R = new THREE.Vector3(-1, 0, 0), T = new THREE.Vector3(), M = new THREE.Matrix4(), INV = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3();
interface Arm { thigh: THREE.Bone; calf: THREE.Bone; foot: THREE.Bone }

export class Poses {
  readonly of = {} as Record<Body, Kept>;
  /** HELD numbers a row */
  hands = new Float32Array(0);
  picture: THREE.DataTexture | null = null;
  rows = 0;

  *bake(assets: CharacterAssets): Generator<boolean, void, void> {
    const bodies: readonly Body[] = ["m", "f", "boy", "girl"];
    for (const b of bodies) for (const w of WAYS) if (b === "m" || b === "f" || w.kids) this.rows += w.n + 1;
    const out = new Uint16Array(this.rows * ACROSS * 4), H = THREE.DataUtils.toHalfFloat; this.hands = new Float32Array(this.rows * HELD);
    let row = 0;
    for (const b of bodies) {
      const kid = b === "boy" || b === "girl", man = b === "m" || b === "boy", p = structuredClone(man ? personFor(965, { sex: "male", dress: "teeJeans" }) : personFor(12, { sex: "female", dress: "teeJeansF" }));
      // (only their bones are wanted: in as little as can be, unpacked a piece at a time)
      p.look.wear!.figure.parts = man ? ["tshirt_m", "jeans_m", "sneakers_m"] : ["tshirt_f", "jeans_f", "sneakers_f"]; if (assets.people) for (const n of p.look.wear!.figure.parts) { assets.people.kit.piece(n); yield false; }
      Object.assign(p, { height: kid ? 156 : b === "m" ? 175 : 162, weight: 0, muscle: 0.1, shoulders: kid ? -0.6 : 0, legs: kid ? -1 : 0, arms: kid ? -0.7 : 0, head: 0, belly: 0, frame: 0, aged: 0 });
      const c = new Character(assets, p), kept: Kept = { clips: new Map(), tall: p.height / 100, s: c.scale }; this.of[b] = kept;
      yield false;
      let mesh: THREE.SkinnedMesh | null = null; c.root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh ??= o as THREE.SkinnedMesh; });
      const sk = mesh!.skeleton, s = c.scale, head = c.bone("Head"), arms = (["l", "r"] as const).map(q => ({ thigh: c.bone(`upperarm_${q}`)!, calf: c.bone(`lowerarm_${q}`)!, foot: c.bone(`hand_${q}`)! })) as [Arm, Arm];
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
        yield false;
        const clip: Clip = { row, n: w.n, time: span, stride: w.v ? c.strideOf(name) : 0, loop: !w.once }; kept.clips.set(w.name, clip);
        for (let k = 0; k <= w.n; k++) {
          pose(w.once ? k / w.n * 0.999 : (k % w.n) / w.n, 0);
          INV.copy(c.root.matrixWorld).invert(); let o = row * ACROSS * 4;
          for (let q = 0; q < sk.bones.length; q++) { M.multiplyMatrices(INV, sk.bones[q]!.matrixWorld).multiply(sk.boneInverses[q]!).multiply(mesh!.bindMatrix); const e = M.elements; for (let i = 0; i < 3; i++) { out[o++] = H(e[i]!); out[o++] = H(e[i + 4]!); out[o++] = H(e[i + 8]!); out[o++] = H(e[i + 12]!); } }
          phoneIn(arms[0].foot, s, T, Q1); T.applyMatrix4(INV); Q1.premultiply(Q2.setFromRotationMatrix(INV)); this.hands.set([T.x, T.y, T.z, Q1.x, Q1.y, Q1.z, Q1.w], row * HELD);
          gripAt(arms[1].foot, false, "cup", s, T).applyMatrix4(INV); this.hands.set([T.x, T.y, T.z], row * HELD + 7);
          row++;
          if (k % 3 === 2) yield false;
        }
        if (kid && head) head.scale.setScalar(1);
        yield false;
      }
      c.dispose();
      yield false;
    }
    const t = this.picture = new THREE.DataTexture(out, ACROSS, this.rows, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  }

  /** the arms put to something: a handle behind them, a bar before them, a board, a counter */
  private reach(c: Character, arms: readonly [Arm, Arm], what: NonNullable<Way["hands"]>, s: number, t: number): void {
    const wave = Math.sin(t * Math.PI * 2), fingers = handsOf(c);
    /** a hand (0 the left) with its fingers that way and its palm this way (across, up, ahead; across: away from the middle), the middle of what's held at `to`, or (`grip`) held as this grip has it */
    const at = (side: 0 | 1, [out, up, ahead]: readonly [number, number, number], along: readonly [number, number, number], palm: readonly [number, number, number], what: Held | Grip): void => {
      const a = arms[side], o = side ? -1 : 1; for (const b of [a.thigh, a.calf, a.foot]) put(b);
      Y.set(along[0] * o, along[1], along[2]).normalize(); X.set(palm[0] * o, palm[1], palm[2]).addScaledVector(Y, -(palm[0] * o * Y.x + palm[1] * Y.y + palm[2] * Y.z)).normalize(); if (side) X.negate(); Z.crossVectors(X, Y); Q1.setFromRotationMatrix(M.makeBasis(X, Y, Z));
      T.set(out * o, up, ahead).multiplyScalar(s);
      const hold = what === "bar" || what === "pull" ? holdOf(null, s, what, !side) : null, g = hold ? null : what === "cup" ? GRIPS.cup : null;
      if (hold) T.add(P.copy(hold.at).multiplyScalar(s).applyQuaternion(Q1)); else if (g) T.sub(P.set(side ? -g[0] : g[0], g[1], g[2]).multiplyScalar(s).applyQuaternion(Q1));
      bend(a, T, R); // (to the right, given as the left: so an elbow points back, not forward as a knee does)
      a.thigh.updateMatrixWorld(true); face(a.foot, Q1); fingers.unwring(side);
      if (hold) fingers.set(side, hold.angles); else fingers.pose(side, what as Grip, 1);
    };
    switch (what) {
      // (the arm trailing, the bar in the fingers' hook, the palm behind; stood still, the hand over the top of it)
      case "pull": at(1, HANDLES.pull, [0, -0.88, -0.47], [0, 0.47, -0.88], "pull"); break;
      case "stand": at(1, HANDLES.stand, [-0.12, -0.35, 0.94], [0, -0.94, -0.35], "bar"); break;
      case "push": for (const k of [0, 1] as const) at(k, HANDLES.push, [-0.1, 0.42, 0.9], [0, -0.9, 0.42], "bar"); break;
      // (its lower edge in both hands, the fingers up in front of it, the thumbs behind)
      case "board": for (const k of [0, 1] as const) at(k, HANDLES.board, [0.05, -0.2, 0.98], [0, 0.98, 0.2], "pull"); break;
      case "type": at(0, [0.12, 1.035 + 0.008 * Math.sin(t * 50), 0.31], [-0.12, -0.1, 0.98], [0, -1, -0.1], "rest"); at(1, [0.12, 1.035 + 0.008 * Math.cos(t * 44), 0.31], [-0.12, -0.1, 0.98], [0, -1, -0.1], "rest"); break;
      // (a hand on the table's edge, the other's cup up to the mouth and down again)
      case "eat": { const e = Math.max(0, Math.sin(t * Math.PI * 4 - 0.6)), k = e * e * (3 - 2 * e), [x, y, z] = HANDLES.cup; at(0, [0.2, 0.79, 0.16], [-0.35, 0, 0.94], [0, -1, 0], "rest"); at(1, [x - 0.12 * k, y + 0.35 * k, z - 0.07 * k], [-0.25 - 0.6 * k, 0.1 + 0.15 * k, 0.95 - 0.3 * k], [-1, 0, -0.25 - 0.5 * k], "cup"); break; }
      case "reach": at(1, [0.12, 1.13 + 0.03 * wave, 0.36], [-0.15, 0.05, 1], [-0.75, 0.65, 0], "open"); break;
    }
  }
  dispose(): void { this.picture?.dispose(); this.picture = null; }
}
export const WALKS: ReadonlySet<string> = new Set(WAYS.filter(w => w.v).map(w => w.name));
