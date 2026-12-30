/**
 * How the base's soldiers carry their rifles: across the chest, muzzle down and to the left, the right hand round the grip with its
 * first finger laid along the frame (never on the trigger), the left hand under the handguard; or slung on the back. The hands close
 * on the rifle by their own skin (Grasp.ts), once for a body and kept. Nobody here aims or fires: there's no pose for it.
 *
 * A rifle's own frame: the muzzle +z, up +y, the middle of the grip at 0 (jetModel.ts `loadRifle`).
 */
import * as THREE from "three";
import { handsOf } from "../../../../engine/animation/Hands";
import { type Hold, type Taking, taking, type Thing, Touching } from "../../../../engine/animation/Grasp";
import { type HandShape, LEAST, shapesOf } from "../../../../engine/animation/HandShape";
import { reach, setWorldQuaternion, turnWorld } from "../../../../engine/animation/Seated";
import type { Character } from "../../../../engine/character/Character";

export type RifleId = "m4a1" | "ak47";
export type Carry = "ready" | "back";

// ---- the rifles, as hands feel them ----------------------------------------------------------------------
/** a rounded box: its middle, half sizes, the rounding, and how far its top leans to the muzzle, rad */
type Lump = [x: number, y: number, z: number, hx: number, hy: number, hz: number, round: number, lean?: number];
const V = THREE.Vector3;
export class Lumps implements Thing {
  constructor(readonly lumps: readonly Lump[]) {}
  distance(x: number, y: number, z: number): number {
    let d = Infinity;
    for (const [a, b, c, hx, hy, hz, r, lean = 0] of this.lumps) {
      let py = y - b, pz = z - c;
      if (lean) { const s = Math.sin(lean), k = Math.cos(lean), q = py * k + pz * s; pz = pz * k - py * s; py = q; }
      const dx = Math.abs(x - a) - hx + r, dy = Math.abs(py) - hy + r, dz = Math.abs(pz) - hz + r;
      d = Math.min(d, Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) + Math.min(0, Math.max(dx, dy, dz)) - r);
    }
    return d;
  }
}
interface Form {
  /** what's there of it for the right hand and the left, and the rest (drawn plain from far off) */
  grip: Lump[]; fore: Lump[]; rest: Lump[];
  /** how the grip leans, rad; where the middle of the palm goes on it, and under the handguard (y, z); how far the fingers tip up across it, for the first to lie along the frame, rad */
  lean: number; hold: [number, number]; tip: number; under: [number, number];
  /** where its sling's fixed: behind and in front (y, z) */
  sling: [[number, number], [number, number]];
  plain: string;
}
export const FORMS: Record<RifleId, Form> = {
  m4a1: {
    lean: 0.51, hold: [-0.027, -0.0165], tip: 0.38, under: [0.063, 0.25], sling: [[0.03, -0.27], [0.055, 0.36]], plain: "#24262a",
    grip: [[0, -0.032, -0.0185, 0.012, 0.056, 0.0195, 0.0105, 0.51], [0, 0.052, 0.06, 0.016, 0.028, 0.12, 0.005], [0, -0.012, 0.062, 0.004, 0.003, 0.03, 0.002]],
    fore: [[0, 0.063, 0.255, 0.029, 0.029, 0.076, 0.0285], [0, -0.03, 0.12, 0.012, 0.075, 0.055, 0.004]],
    rest: [[0, 0.055, -0.17, 0.014, 0.03, 0.12, 0.006], [0, 0.065, 0.42, 0.009, 0.009, 0.12, 0.008], [0, 0.11, 0.05, 0.012, 0.016, 0.07, 0.004]],
  },
  ak47: {
    lean: 0.03, hold: [-0.028, -0.002], tip: 0.25, under: [0.079, 0.327], sling: [[0.03, -0.24], [0.06, 0.4]], plain: "#4a3322",
    // (its grip's a short one: the last two fingers close as they would if it went on)
    grip: [[0, -0.025, -0.0015, 0.0118, 0.051, 0.0205, 0.0095, 0.03], [0, 0.076, 0.05, 0.016, 0.052, 0.16, 0.006], [0, -0.004, 0.056, 0.004, 0.003, 0.034, 0.002]],
    fore: [[0, 0.079, 0.327, 0.0185, 0.0215, 0.06, 0.012], [0, -0.03, 0.195, 0.012, 0.09, 0.055, 0.004], [0, 0.113, 0.33, 0.012, 0.014, 0.06, 0.01]],
    rest: [[0, 0.05, -0.2, 0.014, 0.028, 0.09, 0.006], [0, 0.085, 0.47, 0.009, 0.009, 0.1, 0.008]],
  },
};

const turned = (fingers: THREE.Vector3, palm: THREE.Vector3, left: boolean): THREE.Quaternion => {
  const y = fingers.clone().normalize(), x = palm.clone().addScaledVector(y, -palm.dot(y)).normalize().multiplyScalar(left ? 1 : -1);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new V().crossVectors(x, y)));
};
/** how each hand goes on it */
export function ways(id: RifleId): [Taking, Taking] {
  const f = FORMS[id], c = Math.cos(f.lean), s = Math.sin(f.lean), on = new V(0, -s, c);
  // the right: the palm on the back of the grip and its right side, the fingers round its front
  const bear = 0.24, palm = new V(Math.cos(bear), 0, 0).addScaledVector(on, Math.sin(bear)), fingers = on.clone().multiplyScalar(Math.cos(bear)).add(new V(-Math.sin(bear), 0, 0));
  const right: Taking = { turn: turned(fingers, palm, false).premultiply(new THREE.Quaternion().setFromAxisAngle(new V(1, 0, 0), -f.tip)), on: new V(0, f.hold[0], f.hold[1]), along: 0.92, across: 0.004, leave: [0], spread: [0.24, 0, -0.03, -0.06], thumb: { way: new V(0.35, -0.15, 0.9), from: [0.1, 0.2, 0.3, 0.6, 0] } };
  // the left: under the handguard and a little to its left, the fingers across and forward
  const roll = 0.42, skew = 0.5, up = new V(-Math.sin(roll), Math.cos(roll), 0), over = new V(-Math.cos(roll), -Math.sin(roll), 0).multiplyScalar(Math.cos(skew)).add(new V(0, 0, Math.sin(skew)));
  const left: Taking = { turn: turned(over, up, true), on: new V(0, f.under[0], f.under[1]), along: 0.82, across: 0, thumb: { way: new V(0.12, 0.35, 1), touch: 1 } };
  return [left, right];
}

/** the holds of a body's two hands on a rifle, worked out a step at a time */
export function* holding(shapes: readonly [HandShape, HandShape], scale: number, id: RifleId): Generator<undefined, [Hold, Hold]> {
  const f = FORMS[id], [l, r] = ways(id), left = yield* taking(shapes[0], scale, new Lumps(f.fore), l), thing = new Lumps(f.grip), right = yield* taking(shapes[1], scale, thing, r);
  // (the first finger: straight, brought in till it lies on the frame)
  const t = new Touching(shapes[1], scale, thing), a = right.angles; t.at.copy(right.at); t.turn.copy(right.turn);
  const clear = (k: number): boolean => { a[0] = k; a[1] = 0.1; a[2] = 0.08; shapes[1].pose(a, 0); return Math.min(t.least(shapes[1].all[0]!), t.least(shapes[1].all[1]!), t.least(shapes[1].all[2]!)) > -0.0004; };
  let k = LEAST[0]!; while (k < 0.7 && clear(k + 0.03)) k += 0.03;
  clear(k); shapes[1].pose(a);
  return [left, right];
}
const HELD = new WeakMap<HandShape, Map<string, Generator<undefined, [Hold, Hold]> | [Hold, Hold]>>();
/** the same, kept; null while it's still being worked out (a step each time it's asked for) */
export function heldOf(c: Character, id: RifleId): [Hold, Hold] | null {
  const s = shapesOf(c); if (!s) return null;
  let of = HELD.get(s[1]); if (!of) HELD.set(s[1], (of = new Map()));
  const g = of.get(id);
  if (Array.isArray(g)) return g;
  if (!g) { of.set(id, holding(s, c.scale, id)); return null; }
  const n = g.next(); if (n.done) { of.set(id, n.value); return n.value; }
  return null;
}
/** (from too far off for a hand to be worked out: about where they'd be) */
const PLAIN: Record<RifleId, [Hold, Hold]> = { m4a1: rough("m4a1"), ak47: rough("ak47") };
function rough(id: RifleId): [Hold, Hold] {
  const [l, r] = ways(id), one = (w: Taking, left: boolean): Hold => ({ turn: w.turn, at: new V(left ? -0.034 : 0.026, -0.075, 0).applyQuaternion(w.turn).add(w.on), angles: Float32Array.from([0.7, 0.9, 0.4, 0.75, 0.9, 0.4, 0.8, 0.9, 0.4, 0.8, 0.9, 0.4, 0, 0.3, 0.2, 0, 0, 0, 0, 0.3, 0]) as Hold["angles"] });
  return [one(l, true), one(r, false)];
}

// ---- the carry -------------------------------------------------------------------------------------------
/** the grip from between the shoulders (ahead, to the right, up: m, for somebody 1.8 m tall), and which way the muzzle and the rifle's top are (right, up, ahead) */
export const READY = { at: [0.215, 0.115, -0.275], muzzle: [-0.68, -0.6, 0.42], top: [-0.36, 0.72, 0.6] } as const;
const BACK = { at: [-0.148, 0.03, -0.2], muzzle: [-0.55, -0.83, 0], top: [0.83, -0.55, -0.1] } as const;
/** up at the shoulder, the body turned a third to the right of what it's aimed at (posts.ts BLADED) */
const AIM = { at: [0.315, -0.03, 0.035], muzzle: [-Math.sin(0.62), 0, Math.cos(0.62)], top: [0, 1, 0] } as const;
const BONES = ["upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "hand_r", "clavicle_l", "clavicle_r", "neck_01", "head", ...["l", "r"].flatMap(s => ["index", "middle", "ring", "pinky", "thumb"].flatMap(f => [1, 2, 3].map(j => `${f}_0${j}_${s}`)))];
const V1 = new V(), F = new V(), R = new V(), U = new V(), O = new V(), P = new V(), D = new V(), T = new V(), X = new V(), POLE = new V(), Q = new THREE.Quaternion(), H = new THREE.Quaternion(), M = new THREE.Matrix4();

/** One soldier with a rifle: put on a Walker as its `layer`, it poses the arms after everything else has. */
export class Bearer {
  /** the rifle, in the world */
  readonly at = new V(); readonly turn = new THREE.Quaternion();
  carry: Carry = "ready";
  /** the left hand's let go of it, 0 … 1 (to raise a palm): the arm's the body's own again, or `palm` holds it up */
  free = 0; palm = 0;
  /** the rifle raised to the shoulder, 0 … 1; how far it's just been knocked back, 1 … 0 (only the range's men: firing.ts) */
  aim = 0; kick = 0; mark: THREE.Vector3 | null = null;
  /** how far short of it each hand fell, m */
  readonly short: [number, number] = [0, 0];
  /** has it been posed since it was last asked? */
  posed = false; exact = false;
  private readonly saved: { b: THREE.Object3D; q: THREE.Quaternion; on: boolean }[] = [];
  private bones: (THREE.Bone | undefined)[] = []; private spine?: THREE.Bone; private neck?: THREE.Bone; private head?: THREE.Bone;
  private t: number; private readonly own: number;
  constructor(readonly c: Character, public id: RifleId, seed: number) { this.t = seed % 97; this.own = ((seed * 7919) % 1000) / 1000 - 0.5; this.know(); }
  private know(): void {
    this.saved.length = 0; for (const n of BONES) { const b = this.c.bone(n); if (b) this.saved.push({ b, q: new THREE.Quaternion(), on: false }); }
    this.bones = BONES.slice(0, 8).map(n => this.c.bone(n)); this.spine = this.c.bone("spine_03"); this.neck = this.c.bone("neck_01"); this.head = this.c.bone("head");
  }
  undo(): void { for (const s of this.saved) if (s.on) { s.b.quaternion.copy(s.q); s.on = false; } }

  apply(dt: number): void {
    const c = this.c; this.undo();
    if (this.c.bone("hand_r") !== this.bones[5]) this.know();
    this.t += dt;
    const [ul, ll, hl, ur, lr, hr, cl, cr] = this.bones, m = c.scale; if (!ul || !ll || !hl || !ur || !lr || !hr || !this.spine) return;
    c.root.updateWorldMatrix(true, true);
    // the chest's own way round: the root's, turned as the shoulders are
    ul.getWorldPosition(O); ur.getWorldPosition(P); c.root.getWorldQuaternion(Q); U.set(0, 1, 0);
    R.subVectors(P, O); R.y *= 0.4; R.normalize(); F.crossVectors(U, R).normalize(); U.crossVectors(R, F).normalize(); O.add(P).multiplyScalar(0.5);
    const p = this.carry === "ready" ? READY : BACK; let sway = this.carry === "ready" ? 0.006 * Math.sin(this.t * 1.5) : 0, own = this.own * (this.carry === "ready" ? 0.03 : 0.015);
    const a = this.carry === "ready" ? this.aim * this.aim * (3 - 2 * this.aim) : 0, mix = (k: "at" | "muzzle" | "top", i: 0 | 1 | 2): number => p[k][i] + (AIM[k][i] - p[k][i]) * a, still = 1 - 0.8 * a;
    own *= 1 - a; sway *= still;
    this.at.copy(O).addScaledVector(F, mix("at", 0) * m).addScaledVector(R, (mix("at", 1) + own * 0.5) * m).addScaledVector(U, (mix("at", 2) + own + sway) * m);
    D.copy(R).multiplyScalar(mix("muzzle", 0)).addScaledVector(U, mix("muzzle", 1) + own + sway * (1 - a) + 0.022 * this.kick * a).addScaledVector(F, mix("muzzle", 2)).normalize();
    // (as he aims: at what he's to hit, whatever way his shoulders have settled; never anywhere else)
    if (a > 0 && this.mark) { X.copy(this.mark).sub(this.at).normalize(); X.y += 0.022 * this.kick; D.lerp(X, a * a).normalize(); }
    this.at.addScaledVector(D, -0.022 * this.kick * a);
    T.copy(R).multiplyScalar(mix("top", 0)).addScaledVector(U, mix("top", 1)).addScaledVector(F, mix("top", 2)); T.addScaledVector(D, -T.dot(D)).normalize(); X.crossVectors(T, D);
    this.turn.setFromRotationMatrix(M.makeBasis(X, T, D)); this.posed = true;
    if (this.carry === "back") return;
    for (const s of this.saved) { s.q.copy(s.b.quaternion); s.on = true; }
    // (his head down and over to the stock)
    if (a > 0.01) { const n = this.neck, h = this.head; if (n) { turnWorld(n, D, 0.17 * a); turnWorld(n, V1.crossVectors(U, D), 0.14 * a); } if (h) { turnWorld(h, D, 0.15 * a); turnWorld(h, V1.crossVectors(U, D), 0.08 * a); } }
    // (the shoulders brought forward a little to it)
    if (cl) turnWorld(cl, U, -0.12); if (cr) turnWorld(cr, U, 0.06);
    const held = heldOf(c, this.id), [l, r] = held ?? PLAIN[this.id]; this.exact = !!held;
    this.short[1] = this.hand(1, r, ur, lr, hr, 1, POLE.copy(R).multiplyScalar(0.62).addScaledVector(U, -0.72).addScaledVector(F, -0.5));
    const hold = 1 - this.free;
    if (hold > 0.01) this.short[0] = this.hand(0, l, ul, ll, hl, hold, POLE.copy(R).multiplyScalar(-0.75).addScaledVector(U, -0.8).addScaledVector(F, 0.05));
    if (this.palm > 0.01) this.raise(ul, ll, hl, this.palm);
  }
  private hand(side: 0 | 1, h: Hold, up: THREE.Bone, low: THREE.Bone, hand: THREE.Bone, k: number, pole: THREE.Vector3): number {
    const was = P.copy(up.position), q0 = up.quaternion.clone(), q1 = low.quaternion.clone(), q2 = hand.quaternion.clone(); void was;
    P.copy(h.at).applyQuaternion(this.turn).add(this.at);
    const short = reach(up, low, hand, P, pole); setWorldQuaternion(hand, H.copy(this.turn).multiply(h.turn));
    const hands = handsOf(this.c); hands.unwring(side);
    if (k < 1) { up.quaternion.slerpQuaternions(q0, up.quaternion.clone(), k); low.quaternion.slerpQuaternions(q1, low.quaternion.clone(), k); hand.quaternion.slerpQuaternions(q2, hand.quaternion.clone(), k); up.updateMatrixWorld(true); }
    hands.set(side, h.angles, k);
    return short;
  }
  /** The left palm up and out to somebody: hold on a moment. */
  private raise(up: THREE.Bone, low: THREE.Bone, hand: THREE.Bone, k: number): void {
    const m = this.c.scale, q0 = up.quaternion.clone(), q1 = low.quaternion.clone(), q2 = hand.quaternion.clone();
    P.copy(O).addScaledVector(F, 0.4 * m).addScaledVector(R, -0.2 * m).addScaledVector(U, -0.02 * m); reach(up, low, hand, P, POLE.copy(U).multiplyScalar(-1).addScaledVector(R, -0.55));
    // (the palm to them, the fingers up: the left hand's palm is its +x)
    D.copy(U).addScaledVector(F, 0.12).normalize(); T.copy(F).addScaledVector(D, -F.dot(D)).normalize(); X.crossVectors(T, D); setWorldQuaternion(hand, H.setFromRotationMatrix(M.makeBasis(T, D, X)));
    const hands = handsOf(this.c); hands.unwring(0);
    up.quaternion.slerpQuaternions(q0, up.quaternion.clone(), k); low.quaternion.slerpQuaternions(q1, low.quaternion.clone(), k); hand.quaternion.slerpQuaternions(q2, hand.quaternion.clone(), k); up.updateMatrixWorld(true);
    hands.set(0, OPEN, k);
  }
}
const OPEN = Float32Array.from([4, 7, 4, 5, 8, 4, 6, 9, 5, 7, 9, 5, -14, 6, 4, 6, 1, -4, -10, 2, 6], d => d * Math.PI / 180);
