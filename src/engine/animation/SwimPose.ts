import * as THREE from "three";
import type { Character } from "../character/Character";

/**
 * Swimming, drawn on the skeleton: the Unreal sample has no swimming clips, so the strokes are made
 * here. Three of them, mixed by weight: treading water (upright, the hands sculling, the legs going
 * round like an eggbeater), a breaststroke (arms out and round, a frog kick, a glide) and a front
 * crawl (one arm pulling under the chest while the other comes over the water, the body rolling from
 * side to side with them, a flutter kick, a breath to the side every other stroke).
 *
 * Each stroke is a few places a hand and a foot go through in turn, as a swimming teacher would draw
 * them, told in the body's own frame (x left, y up to the head, z out of the chest) and as shares of
 * the limb's length; the elbow or knee points towards a pole. Between the places the path is a smooth
 * closed curve, so there's no seam from one stroke to the next. The limbs' bones are then turned to
 * fit (worked out, not searched for), whoever's arms they are.
 *
 * Laid over whatever clip plays, by `amount` 0 … 1, each frame after the character's own update
 * (which puts the clip's pose back first, so nothing needs undoing). No garbage: one set of numbers.
 */

/** a place a hand (or foot) goes through: when in the stroke (0 … 1), where, where its elbow (or knee) points, and how far the palm is turned in from the way the elbow has it */
type Key = readonly [t: number, x: number, y: number, z: number, px: number, py: number, pz: number, turn: number];

/** the left arm's crawl: in ahead of the head, a glide, the catch (elbow high), the pull under the chest, the push out by the thigh, and over the water, elbow first */
const CRAWL_ARM: readonly Key[] = [
  [0.0, 0.08, 0.985, 0.1, 0.8, 0, -0.55, 0],
  [0.13, 0.1, 0.98, 0.17, 0.9, 0, -0.45, 0],
  [0.27, 0.2, 0.74, 0.5, 1, 0.1, -0.35, 0],
  [0.39, 0.1, 0.26, 0.72, 1, -0.05, -0.3, 0],
  [0.5, 0.06, -0.3, 0.62, 0.9, -0.1, -0.6, 0],
  [0.6, 0.26, -0.86, 0.1, 0.6, 0, -1, 0.1],
  [0.69, 0.56, -0.55, -0.22, 0.45, 0.1, -1, 0.3],
  [0.79, 0.66, 0.05, -0.26, 0.35, 0.05, -1, 0.35],
  [0.89, 0.42, 0.62, -0.2, 0.55, 0, -0.9, 0.2],
];
/** the left arm's breaststroke: stretched out ahead, out to the sides, round and in under the chin, and forward again */
const BREAST_ARM: readonly Key[] = [
  [0.0, -0.08, 0.98, 0.1, 0.9, 0, -0.3, 0],
  [0.14, 0.24, 0.94, 0.12, 0.9, 0.1, -0.4, 0],
  [0.3, 0.66, 0.62, 0.3, 0.6, 0.5, -0.7, 0],
  [0.42, 0.42, 0.22, 0.58, 1, 0.1, -0.5, 0.1],
  [0.52, -0.1, 0.22, 0.56, 0.9, -0.6, -0.1, 0.5],
  [0.66, -0.16, 0.66, 0.36, 0.9, -0.5, -0.1, 0.4],
  [0.82, -0.12, 0.96, 0.14, 0.9, -0.1, -0.2, 0.1],
];
/** the left arm treading water: the hand sweeps out and back in at chest height, palm down */
const TREAD_ARM: readonly Key[] = [
  [0.0, 0.2, -0.32, 0.64, 0.7, -0.8, -0.5, 1.15],
  [0.25, 0.48, -0.36, 0.55, 0.6, -0.8, -0.6, 1.05],
  [0.5, 0.72, -0.34, 0.34, 0.4, -0.9, -0.6, 0.85],
  [0.75, 0.46, -0.27, 0.58, 0.6, -0.8, -0.6, 1.3],
];
/** the left foot's frog kick: legs stretched, the heels drawn up, the knees out, a whip round and together */
const BREAST_LEG: readonly Key[] = [
  [0.0, -0.02, -0.98, -0.06, 0.2, 0, 1, 0],
  [0.36, 0.0, -0.96, -0.08, 0.25, 0, 1, 0],
  [0.52, 0.16, -0.6, -0.26, 0.6, 0, 0.9, 0],
  [0.6, 0.34, -0.54, -0.22, 0.7, 0, 0.8, 0],
  [0.68, 0.48, -0.78, -0.12, 0.6, 0, 0.9, 0],
  [0.77, 0.2, -0.96, -0.08, 0.35, 0, 1, 0],
  [0.86, -0.01, -0.985, -0.05, 0.2, 0, 1, 0],
];
/** up for an edge overhead: both hands a little apart */
const REACH: readonly number[] = [0.12, 0.93, 0.3, 0.9, 0, -0.35, 0];
/** and treading: the foot goes round under a raised knee */
const TREAD_LEG: readonly Key[] = [
  [0.0, 0.14, -0.86, 0.22, 0.3, 0, 1, 0],
  [0.25, 0.24, -0.76, 0.02, 0.4, 0, 1, 0],
  [0.5, 0.16, -0.7, -0.14, 0.35, 0, 1, 0],
  [0.75, 0.08, -0.84, 0.06, 0.25, 0, 1, 0],
];

/** the place on the closed curve through `keys` at `t` (0 … 1): seven numbers into `out` */
export function along(keys: readonly Key[], t: number, out: Float64Array): Float64Array {
  const n = keys.length;
  t -= Math.floor(t);
  let i = n - 1;
  while (i > 0 && keys[i]![0] > t) i--;
  const a = keys[i]!, b = keys[(i + 1) % n]!, z = keys[(i + n - 1) % n]!, c = keys[(i + 2) % n]!;
  // (when each is, unrolled from round the end)
  const ta = a[0], tb = b[0] + (i + 1 >= n ? 1 : 0), tz = z[0] - (i === 0 ? 1 : 0), tc = c[0] + (i + 2 >= n ? 1 : 0);
  const h = tb - ta, u = (t - ta) / h, u2 = u * u, u3 = u2 * u;
  const h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = 3 * u2 - 2 * u3, h3 = u3 - u2;
  for (let k = 1; k < 8; k++) {
    const s = (b[k]! - a[k]!) / h, before = (a[k]! - z[k]!) / (ta - tz), after = (c[k]! - b[k]!) / (tc - tb);
    // (as fast as either side of it on average, the nearer side counting for more)
    const ma = (before * h + s * (ta - tz)) / (h + ta - tz), mb = (s * (tc - tb) + after * h) / (h + tc - tb);
    out[k - 1] = h0 * a[k]! + h1 * h * ma + h2 * b[k]! + h3 * h * mb;
  }
  return out;
}

/** What the swimmer is doing, for the pose. */
export interface Strokes {
  /** how much of each stroke, summing to 1 */
  tread: number;
  breast: number;
  crawl: number;
  /** where in the arms' stroke (whole strokes counted, so that every other one has a breath) */
  phase: number;
  /** where in the flutter kick, and in the treading, the same way */
  kick: number;
  /** leaning into a turn: − right … + left, radians */
  bank: number;
  /** the way through the water tipped down, radians (diving; up: negative) */
  dip: number;
  /** wholly under water, 0 … 1: the head stays down, in line */
  under: number;
  /** lowered by this, m (where the water's shallower than the body floats) */
  sink: number;
  /** the arms up over the head, for the edge of a wall, 0 … 1 */
  reach: number;
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const TAU = Math.PI * 2;
const KEYS = Array.from({ length: 3 }, () => new Float64Array(7)), MIX = new Float64Array(7);
const Q = new THREE.Quaternion(), R = new THREE.Quaternion(), W = new THREE.Quaternion(), P = new THREE.Vector3();
const DIR = new THREE.Vector3(), POLE = new THREE.Vector3(), N = new THREE.Vector3(), MID = new THREE.Vector3(), END = new THREE.Vector3(), SIDE = new THREE.Vector3(), BASIS = new THREE.Matrix4();

/** the bones it turns, each after the one it hangs from */
const NAMES = [
  "pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "Head",
  "clavicle_l", "upperarm_l", "lowerarm_l", "hand_l", "clavicle_r", "upperarm_r", "lowerarm_r", "hand_r",
  "thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r",
] as const;
type Name = (typeof NAMES)[number];

interface Posed {
  bone: THREE.Bone;
  /** the one it hangs from, of these (the hips: none) */
  parent: Posed | null;
  /** how it's turned at rest (arms out, facing +z), in the model's own frame */
  rest: THREE.Quaternion;
  /** how much it's turned from that, and how it's turned altogether */
  turn: THREE.Quaternion;
  now: THREE.Quaternion;
}
/** each limb's bones: where it goes at rest, and what's at its far end */
const LIMBS = [["upperarm_l", "lowerarm_l", 1, 0], ["lowerarm_l", "hand_l", 1, 0], ["upperarm_r", "lowerarm_r", -1, 0], ["lowerarm_r", "hand_r", -1, 0], ["thigh_l", "calf_l", 0, -1], ["calf_l", "foot_l", 0, -1], ["thigh_r", "calf_r", 0, -1], ["calf_r", "foot_r", 0, -1]] as const;

/** the head over the water, treading: how high the waterline is on them, a share of their height (the neck) */
export const FLOATS = 0.815;

export class SwimPose {
  private bones: Record<Name, Posed> | null = null;
  private readonly list: Posed[] = [];
  private of: THREE.Bone | undefined;
  /** the limbs' lengths, as made: upper arm, forearm, thigh, shin */
  private readonly long = [0, 0, 0, 0];
  private hipRest = 0.92;

  /** find the bones (again, when the body's changed) */
  private find(c: Character): Record<Name, Posed> | null {
    const pelvis = c.bone("pelvis");
    if (this.bones && this.of === pelvis) return this.bones;
    this.of = pelvis;
    this.bones = null;
    this.list.length = 0;
    if (!pelvis) return null;
    let mesh: THREE.SkinnedMesh | null = null;
    c.body.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh && !mesh) mesh = o as THREE.SkinnedMesh; });
    if (!mesh) return null;
    const sk = (mesh as THREE.SkinnedMesh).skeleton, made = {} as Record<Name, Posed>, m = new THREE.Matrix4(), s = new THREE.Vector3(), at = new Map<Name, THREE.Vector3>();
    for (const n of NAMES) {
      const bone = c.bone(n), i = bone ? sk.bones.indexOf(bone) : -1;
      if (!bone || i < 0) return null;
      const rest = new THREE.Quaternion(), p = new THREE.Vector3();
      m.copy(sk.boneInverses[i]!).invert().decompose(p, rest, s);
      at.set(n, p);
      const up = NAMES.find(q => c.bone(q) === bone.parent);
      this.list.push(made[n] = { bone, parent: up ? made[up] : null, rest, turn: new THREE.Quaternion(), now: new THREE.Quaternion() });
    }
    const far = (a: Name, b: Name) => at.get(a)!.distanceTo(at.get(b)!);
    // (a body made with its arms lowered, or its legs apart: told as if they were straight out and straight
    // down, which is what `face` turns from)
    const go = new THREE.Vector3(), fix = new THREE.Quaternion();
    for (const [n, end, x, y] of LIMBS) made[n].rest.premultiply(fix.setFromUnitVectors(go.subVectors(at.get(end)!, at.get(n)!).normalize(), new THREE.Vector3(x, y, 0)));
    for (const s of ["l", "r"] as const) made[`hand_${s}`].rest.premultiply(fix.setFromUnitVectors(go.subVectors(at.get(`hand_${s}`)!, at.get(`lowerarm_${s}`)!).normalize(), new THREE.Vector3(s === "l" ? 1 : -1, 0, 0)));
    this.long[0] = far("upperarm_l", "lowerarm_l"); this.long[1] = far("lowerarm_l", "hand_l");
    this.long[2] = far("thigh_l", "calf_l"); this.long[3] = far("calf_l", "foot_l");
    this.hipRest = at.get("pelvis")!.y;
    return (this.bones = made);
  }

  apply(c: Character, amount: number, s: Strokes): void {
    if (amount < 0.002) return;
    const B = this.find(c);
    if (!B) return;
    const { tread, breast, crawl, under } = s, swim = breast + crawl;
    const p = s.phase - Math.floor(s.phase), kick = s.kick * TAU;
    // the breaststroke's rise for its breath, as the hands come in, and its dive after them
    const lift = Math.max(0, Math.cos((p - 0.5) * TAU)) * breast * (1 - under);

    // ---- the trunk: how far it lies forward (0 upright … a quarter turn), rolling to the arm that reaches
    const roll = crawl * 0.56 * Math.cos((p - 0.82) * TAU) + s.bank * (0.35 + 0.65 * swim);
    const lie = tread * (0.16 + 0.03 * Math.sin(kick)) + breast * (1.34 - 0.24 * lift + 0.16 * under) + crawl * (1.4 + 0.1 * under) + s.dip * swim;
    // (arched, so the head's over the water and the legs aren't dragged too deep)
    const arch = breast * (0.16 + 0.3 * lift) * (1 - under * 0.8) + crawl * 0.3 * (1 - under * 0.8) - tread * 0.05;
    const hips = B.pelvis, chest = B.spine_03;
    hips.turn.setFromAxisAngle(X, lie).multiply(Q.setFromAxisAngle(Y, roll * 0.5));
    for (let k = 1; k <= 3; k++) {
      const b = this.list[k]!;
      b.turn.copy(hips.turn).multiply(Q.setFromAxisAngle(Y, (roll * 0.5 * k) / 3)).multiply(Q.setFromAxisAngle(X, (-arch * k) / 3));
    }
    // the head: looking ahead over the water, or turned to the side to breathe as that side comes up
    // (every other stroke, to the left; the body's roll does part of it); under water, along the way
    const twice = s.phase / 2 - Math.floor(s.phase / 2), breath = crawl * (1 - under) * Math.max(0, 1 - Math.abs(twice - 0.39) / 0.13);
    const look = tread * 0.02 + (1 - under) * (breast * (0.2 - 0.12 * lift) + crawl * 0.42) + under * swim * (lie - 0.35);
    B.Head.turn.setFromAxisAngle(Y, breath * breath * (3 - 2 * breath) * 0.95 + s.bank * 0.5).multiply(Q.setFromAxisAngle(X, look)).multiply(Q.setFromAxisAngle(Z, crawl * roll * -0.12));
    B.neck_01.turn.copy(chest.turn).slerp(B.Head.turn, 0.5);

    // ---- the arms
    for (let side = 0; side < 2; side++) {
      const left = side === 0, k = left ? 1 : -1, off = left ? 0 : 0.5;
      const a = KEYS[0]!, b = KEYS[1]!, d = KEYS[2]!;
      if (tread > 0.001) along(TREAD_ARM, s.kick * 0.5 + off * 0.12, a);
      if (breast > 0.001) along(BREAST_ARM, p, b);
      if (crawl > 0.001) along(CRAWL_ARM, p + off, d);
      this.mix(tread, breast, crawl);
      if (s.reach > 0.001) for (let q = 0; q < 7; q++) MIX[q] = MIX[q]! + (REACH[q]! - MIX[q]!) * s.reach;
      const collar = left ? B.clavicle_l : B.clavicle_r, upper = left ? B.upperarm_l : B.upperarm_r, lower = left ? B.lowerarm_l : B.lowerarm_r, hand = left ? B.hand_l : B.hand_r;
      const turn = MIX[6]!;
      this.limb(k, this.long[0]!, this.long[1]!, chest.turn, upper, lower, true);
      // the collarbone goes with an arm that reaches up or forward
      const up = Math.max(0, MIX[1]!), out = Math.max(0, MIX[2]!);
      collar.turn.copy(chest.turn).multiply(Q.setFromAxisAngle(Z, k * 0.42 * up)).multiply(Q.setFromAxisAngle(Y, -k * 0.18 * out));
      // the palm: turned in from how the elbow leaves it, half of that in the forearm
      R.setFromAxisAngle(X, k * turn * 0.5);
      lower.turn.multiply(R);
      hand.turn.copy(lower.turn).multiply(R);
    }

    // ---- the legs
    for (let side = 0; side < 2; side++) {
      const left = side === 0, k = left ? 1 : -1, off = left ? 0 : 0.5;
      const a = KEYS[0]!, b = KEYS[1]!, d = KEYS[2]!;
      if (tread > 0.001) along(TREAD_LEG, s.kick * (left ? 1 : -1) * 0.5 + off, a);
      if (breast > 0.001) along(BREAST_LEG, p, b);
      // the flutter kick: from the hip, the knee giving a little as the foot goes down and straight as it comes up
      const w = kick + off * TAU, beat = Math.sin(w), bent = 0.5 + 0.5 * Math.cos(w);
      d[0] = -0.04; d[1] = -0.985 + 0.04 * bent; d[2] = 0.12 * beat - 0.1; d[3] = 0.12; d[4] = 0; d[5] = 1; d[6] = 0;
      this.mix(tread, breast, crawl);
      const thigh = left ? B.thigh_l : B.thigh_r, calf = left ? B.calf_l : B.calf_r, foot = left ? B.foot_l : B.foot_r;
      this.limb(k, this.long[2]!, this.long[3]!, hips.turn, thigh, calf, false);
      // toes pointed (but not as the frog's heels push), loose in the kick
      const push = breast * Math.max(0, 1 - Math.abs(p - 0.63) / 0.12);
      foot.turn.copy(calf.turn).multiply(Q.setFromAxisAngle(X, tread * 0.45 + breast * 0.95 - push * 1.1 + crawl * (1.0 + 0.2 * Math.cos(w + 0.6))));
      if (push > 0) foot.turn.multiply(Q.setFromAxisAngle(Y, k * 0.6 * push));
    }

    // ---- onto the bones: each one's turn told from the one it hangs from
    const e = Math.min(1, amount), top = B.pelvis.bone.parent!;
    c.root.updateWorldMatrix(true, false);
    c.body.updateWorldMatrix(false, false);
    top.updateWorldMatrix(true, false);
    // (the model's own frame: the body's)
    c.body.getWorldQuaternion(W);
    top.getWorldQuaternion(R).invert().multiply(W);
    for (const b of this.list) {
      b.now.copy(b.turn).multiply(b.rest);
      if (b.parent) Q.copy(b.parent.now).invert().multiply(b.now);
      else Q.copy(R).multiply(b.now);
      if (e >= 1) b.bone.quaternion.copy(Q); else b.bone.quaternion.slerp(Q, e);
    }
    // the hips: how far under the water, and how far back (lying, the middle of the body is over the place it swims at)
    const H = c.params.height / 100, k = c.scale, water = H * FLOATS;
    const deep = tread * (0.485 + 0.012 * Math.sin(kick * 2)) + breast * (0.25 - 0.05 * lift) + crawl * 0.155 + under * swim * 0.35;
    P.set(crawl * 0.03 * Math.sin((p - 0.82) * TAU), water / k - deep - s.sink / k, tread * -0.05 - breast * 0.36 - crawl * 0.38);
    // (upright and shallow, no lower than standing)
    P.multiplyScalar(k).applyMatrix4(c.body.matrixWorld);
    top.worldToLocal(P);
    const at = B.pelvis.bone.position;
    if (e >= 1) at.copy(P); else at.lerp(P, e);
    B.pelvis.bone.updateMatrixWorld(true);
  }

  /** how high the hips are standing at rest, m as made */
  get hips(): number { return this.hipRest; }

  /** the three strokes' places, by how much of each */
  private mix(tread: number, breast: number, crawl: number): void {
    const [a, b, c] = KEYS as [Float64Array, Float64Array, Float64Array];
    for (let k = 0; k < 7; k++) MIX[k] = (tread > 0.001 ? tread * a[k]! : 0) + (breast > 0.001 ? breast * b[k]! : 0) + (crawl > 0.001 ? crawl * c[k]! : 0);
  }

  /**
   * Bend a limb so its end is where MIX says (a share of its length from its top, `side` 1 left, −1
   * right, in `frame`), its elbow or knee towards MIX's pole.
   */
  private limb(side: number, a: number, b: number, frame: THREE.Quaternion, upper: Posed, lower: Posed, arm: boolean): void {
    const L = a + b;
    DIR.set(MIX[0]! * side, MIX[1]!, MIX[2]!);
    POLE.set(MIX[3]! * side, MIX[4]!, MIX[5]!);
    const far = Math.min(DIR.length(), 0.997), d = far * L;
    DIR.normalize();
    POLE.addScaledVector(DIR, -POLE.dot(DIR)).normalize();
    // how far along the straight line to its end the joint is, and how far off it
    const on = (a * a - b * b + d * d) / (2 * d), offl = Math.sqrt(Math.max(0, a * a - on * on));
    MID.copy(DIR).multiplyScalar(on).addScaledVector(POLE, offl);
    END.copy(DIR).multiplyScalar(d).sub(MID).normalize();
    MID.normalize();
    // the plane it bends in: at rest an arm points out to its side, its elbow back; a leg down, its knee forward
    N.crossVectors(DIR, POLE);
    this.face(upper.turn, MID, side, arm);
    this.face(lower.turn, END, side, arm);
    upper.turn.premultiply(frame);
    lower.turn.premultiply(frame);
  }

  /** the turn that takes a limb's bone from rest to pointing along `dir`, bending in the plane square to N */
  private face(out: THREE.Quaternion, dir: THREE.Vector3, side: number, arm: boolean): void {
    // (the way the joint points, square to this bone)
    SIDE.crossVectors(N, dir);
    // rest: arm  dir = (side, 0, 0), joint = (0, 0, −1), so N = (0, side, 0); leg  dir = (0, −1, 0), joint = (0, 0, 1), N = (−1, 0, 0)
    const e = BASIS.elements;
    if (arm) {
      e[0] = dir.x * side; e[1] = dir.y * side; e[2] = dir.z * side;
      e[4] = N.x * side; e[5] = N.y * side; e[6] = N.z * side;
      e[8] = -SIDE.x; e[9] = -SIDE.y; e[10] = -SIDE.z;
    } else {
      e[0] = -N.x; e[1] = -N.y; e[2] = -N.z;
      e[4] = -dir.x; e[5] = -dir.y; e[6] = -dir.z;
      e[8] = SIDE.x; e[9] = SIDE.y; e[10] = SIDE.z;
    }
    out.setFromRotationMatrix(BASIS);
  }
}
