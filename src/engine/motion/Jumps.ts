import * as THREE from "three";
import { MotionDatabase, rigOf } from "./Database";

/**
 * The Unreal sample's jumps: a take-off for each pace (standing, walking, running, sprinting) and foot,
 * the fall loop, and a landing for each pace, light or heavy. Each take-off is started at its push-off
 * (the last moment a foot is on the ground before the body rises) and each landing at its touchdown,
 * which is where the sample's landings begin.
 */
export interface JumpSet {
  /** the take-offs and landings, for their root motion and foot positions */
  readonly db: MotionDatabase;
  /** where each take-off pushes off (s) */
  readonly pushOff: Map<string, number>;
  /** where each landing touches down (s): its first moments are still in the air */
  readonly touchdown: Map<string, number>;
  /** the fall loop */
  readonly fall: string;
}

const cache = new WeakMap<object, JumpSet | null>();

export function jumpSet(clips: Map<string, THREE.AnimationClip>, skeleton: THREE.Object3D): JumpSet | null {
  if (cache.has(clips)) return cache.get(clips)!;
  // forward take-offs and landings for each pace; the stumbling and rolling landings; and the jumps
  // backwards and to each side (for jumping while aiming)
  const use = [...clips.values()].filter(c => /^M_Neutral_Jump_(F_(Start_(Stand|Walk|Run|Sprint)|Land_(Stand|Walk|Run|Sprint)_(Light|Heavy)|Land_(Stumble|Roll))_[LR]foot|Loop_Fall|(B|LL|RL)_(Start_[LR]foot|Off_(Walk|Run)_[LR]foot|Land_Stand_(Light|Heavy)_[LR]foot|Land_(Walk|Run)_(Light|Heavy)))$/.test(c.name));
  const fall = "M_Neutral_Jump_Loop_Fall";
  if (use.length < 20 || !clips.has(fall)) {
    cache.set(clips, null);
    return null;
  }
  const db = new MotionDatabase(use, rigOf(skeleton));
  const pushOff = new Map<string, number>();
  const touchdown = new Map<string, number>();
  for (const c of db.clips) {
    if (/_Land_/.test(c.name)) {
      // The root still flies on at the jump's speed until the feet meet the ground; there it slows to
      // the pace the landing goes on at. Touchdown: the first frame its speed falls well below that.
      const p = c.root.p, sp = (f: number) => Math.hypot(p[(f + 1) * 3]! - p[f * 3]!, p[(f + 1) * 3 + 2]! - p[f * 3 + 2]!) * c.fps;
      let v0 = 0;
      for (let f = 0; f < 4; f++) v0 += sp(f) / 4;
      let at = 0;
      if (v0 > 0.5) for (let f = 4; f < Math.min(c.n - 1, c.fps * 1.2); f++) if (sp(f) < 0.7 * v0) { at = f; break; }
      // Better, where the clip has it: the root comes down through the air and stops falling the
      // moment the feet take the weight. (The speed alone misses the landings that keep running at
      // about the pace they flew at, which then played a second of falling along the ground; and it
      // starts the standing ones a frame early, with a last lurch of the flight still to come.)
      const y = (f: number) => p[f * 3 + 1]!;
      for (let f = 1; f < Math.min(c.n - 1, c.fps * 1.5); f++) {
        if (y(f) < y(0) - 0.05 && y(f + 1) >= y(f) - 1e-4) { at = f; break; }
      }
      touchdown.set(c.name, at / c.fps);
    }
    if (!/_(Start|Off)_/.test(c.name)) continue;
    // the lower foot's height, over the clip (from its lowest)
    const low = (f: number) => Math.min(db.raw(c.start + f, 13), db.raw(c.start + f, 16));
    let floor = Infinity;
    for (let f = 0; f < c.n; f++) floor = Math.min(floor, low(f));
    // the last frame, in the first 60% of the clip, with a foot down
    let at = 0;
    for (let f = 0; f < c.n * 0.6; f++) if (low(f) < floor + 0.03) at = f;
    pushOff.set(c.name, at / c.fps);
  }
  const set = { db, pushOff, touchdown, fall };
  cache.set(clips, set);
  return set;
}

const PACES = ["Stand", "Walk", "Run", "Sprint"] as const;
/** a pace's name for a speed over the ground (m/s, skeleton units) */
function pace(v: number): (typeof PACES)[number] {
  return v < 0.6 ? "Stand" : v < 2.6 ? "Walk" : v < 4.6 ? "Run" : "Sprint";
}

/** which way a jump goes, from the way the body faces: forward, backward, to its left or right */
export type JumpWay = "F" | "B" | "LL" | "RL";

/** The take-off for a speed, pushing off from a foot (0 left, 1 right): its name and where to start it. */
export function takeOff(set: JumpSet, speed: number, foot: 0 | 1, way: JumpWay = "F"): { name: string; from: number } {
  const f = foot ? "R" : "L", p = pace(speed);
  let name = `M_Neutral_Jump_F_Start_${p}_${f}foot`;
  if (way !== "F") {
    const side = p === "Stand" ? `M_Neutral_Jump_${way}_Start_${f}foot` : `M_Neutral_Jump_${way}_Off_${p === "Walk" ? "Walk" : "Run"}_${f}foot`;
    if (set.db.byName.has(side)) name = side;
  }
  // start a little before the push-off, so the legs are seen to drive
  return { name, from: Math.max(0, (set.pushOff.get(name) ?? 0) - 0.08) };
}

/**
 * The landing for a speed, coming down hard (`heavy`) or not, the first foot down (0 left, 1 right).
 * `way` the way the jump went; `hard` a landing at speed too hard to run out of: a roll when
 * running or faster, a stumble from a walk.
 */
export function landing(set: JumpSet, speed: number, heavy: boolean, foot: 0 | 1, way: JumpWay = "F", hard = false): string {
  const f = foot ? "R" : "L", p = pace(speed), hl = heavy ? "Heavy" : "Light";
  if (hard && way === "F" && p !== "Stand") {
    const name = `M_Neutral_Jump_F_Land_${p === "Walk" ? "Stumble" : "Roll"}_${f}foot`;
    if (set.db.byName.has(name)) return name;
  }
  if (way !== "F") {
    const name = p === "Stand" ? `M_Neutral_Jump_${way}_Land_Stand_${hl}_${f}foot` : `M_Neutral_Jump_${way}_Land_${p === "Walk" ? "Walk" : "Run"}_${hl}`;
    if (set.db.byName.has(name)) return name;
  }
  const name = `M_Neutral_Jump_F_Land_${p}_${hl}_${f}foot`;
  return set.db.byName.has(name) ? name : `M_Neutral_Jump_F_Land_${pace(speed)}_${heavy ? "Heavy" : "Light"}_Lfoot`;
}
