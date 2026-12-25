import * as THREE from "three";
import { ANGLES, type HandAngles, type HandShape, LEAST, MOST, SIDE, THUMB, THUMB_OUT, THUMB_ROLL } from "./HandShape";
import type { RimShape } from "../../world/traffic/rimShape";

/**
 * How a hand takes hold of something, worked out from its own skin: laid on it till the palm touches, each finger
 * closed joint by joint till that part of it touches, and the thumb laid where a thumb goes. Done once for a hold
 * and kept; what's done each frame is only easing from one to the next (HandHold.ts).
 */

/** Something to hold: how far a place in its own frame is from its surface, m (inside: less than nothing). */
export interface Thing { distance(x: number, y: number, z: number): number }

export interface Hold {
  /** the wrist in the thing's frame, m, and the hand's turn there */
  at: THREE.Vector3;
  turn: THREE.Quaternion;
  angles: HandAngles;
}

export interface Taking {
  /** the hand's turn in the thing's frame */
  turn: THREE.Quaternion;
  /** what the palm's laid on, in the thing's frame, m: the hand comes at it the way the palm faces */
  on: THREE.Vector3;
  /** which part of the palm goes there: along the fingers (of the way from the wrist to the knuckles) and toward the thumb, m of a hand as made */
  along: number;
  across: number;
  /** how far each finger's spread toward the thumb, radians */
  spread?: readonly number[];
  /** the furthest each knuckle, middle and tip joint may close (12 numbers), and how far each has at the start */
  most?: readonly number[];
  open?: readonly number[];
  /** the thumb: the way it should lie (the thing's frame), how it starts, whether it has to touch, and, for one closed over what's held and a little bent, how far round from where its pad belongs a place is (radians) */
  thumb?: { way: THREE.Vector3; from?: readonly number[]; touch?: number; still?: boolean; face?: (at: THREE.Vector3) => number };
  /** how far in the skin gives where it's pressed, m */
  press?: number;
  /** the palm needn't touch: how far off it's held, m */
  off?: number;
  /** fingers left as they start (their number, 0 the index) */
  leave?: readonly number[];
}

const V = new THREE.Vector3(), W = new THREE.Vector3(), D = new THREE.Vector3(), Y = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), E = new THREE.Vector3();
/** how thick a finger is, by its joints, m of a hand as made: for keeping the thumb out of it */
const THICK = [0.0095, 0.0085, 0.0075];

/** One hand's skin against one thing. */
export class Touching {
  readonly at = new THREE.Vector3();
  readonly turn = new THREE.Quaternion();
  /** the few places of each joint that are looked at while searching, and what's been found between them */
  readonly few: number[][];
  constructor(readonly hand: HandShape, readonly scale: number, readonly thing: Thing) { this.few = hand.few.map(l => l.slice()); }

  /** Is any of joint `i` further in than `deep`? Then the furthest in is one of the places to look at from now on. */
  missed(i: number, deep: number): boolean { return this.furthest(this.hand.all[i]!, this.few[i]!, deep); }

  furthest(all: readonly number[], few: number[], deep: number): boolean {
    let d = -deep, at = -1;
    for (const s of all) {
      this.hand.sample(s, V).multiplyScalar(this.scale).applyQuaternion(this.turn).add(this.at);
      const e = this.thing.distance(V.x, V.y, V.z);
      if (e < d) { d = e; at = s; }
    }
    if (at < 0 || few.includes(at)) return false;
    few.push(at);
    return true;
  }

  /** the least distance of these samples of the skin to the thing, m (stopping as soon as one's further in than `enough`) */
  least(samples: readonly number[], enough = -Infinity): number {
    let d = Infinity;
    for (const s of samples) {
      this.hand.sample(s, V).multiplyScalar(this.scale).applyQuaternion(this.turn).add(this.at);
      const e = this.thing.distance(V.x, V.y, V.z);
      if (e < d) { d = e; if (d < enough) return d; }
    }
    return d;
  }
}

/** how a finger is before it closes, and how much more bent it may be to start with, by its joints; what each part's touching is worth */
const OPEN = [0.02, 0.12, 0.08], BENT = [0, 0.45, 0.9, 1.3], PART = [0, 1, 0.45], WORTH = [1, 1, 1.2];

/** the furthest a palm's eased off what it holds, m */
const EASE = 0.0034;
/** a finger come out straight behind something (a spoke): the knuckle stopped sooner than that, for the middle joint to do the wrapping */
const STOPS = [0.75, 0.9, 1.05], AGAIN = [0.45, 1.3];

/** Close joint `j` of finger `f` till something of it from there on touches. */
function close(t: Touching, a: HandAngles, f: number, j: number, press: number, limit = Infinity): void {
  const { hand, scale } = t, i = f * 3 + j, most = Math.min(MOST[i]!, limit, j === 2 ? 0.3 + 0.75 * a[i - 1]! : Infinity);
  const near = (x: number): number => {
    a[i] = x;
    hand.pose(a, f);
    let d = Infinity;
    for (let q = j; q < 3; q++) d = Math.min(d, t.least(t.few[f * 3 + q]!));
    return d + press;
  };
  let lo = Math.min(a[i]!, most), d = near(lo);
  // (in it already: back out as far as it goes)
  while (d <= 0 && lo > LEAST[i]!) { lo = Math.max(LEAST[i]!, lo - 0.07); d = near(lo); }
  if (d <= 0) return;
  let hi = lo;
  while (hi < most) {
    hi = Math.min(most, lo + Math.max(0.03, Math.min(0.25, d / (0.075 * scale))));
    d = near(hi);
    if (d <= 0) break;
    lo = hi;
  }
  if (d <= 0) for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2; if (near(m) > 0) lo = m; else hi = m; }
  near(lo);
}

/** Take hold of `thing` with a hand (`scale`: how much bigger the body is than as made), at once. */
export function take(hand: HandShape, scale: number, thing: Thing, how: Taking): Hold {
  const steps = taking(hand, scale, thing, how);
  for (;;) { const r = steps.next(); if (r.done) return r.value; }
}

/** The same a bit at a time: the palm, each finger, the thumb; each a millisecond or so, for a frame of a game to do one of. */
export function* taking(hand: HandShape, scale: number, thing: Thing, how: Taking): Generator<undefined, Hold> {
  const t = new Touching(hand, scale, thing), a = new Float32Array(ANGLES), press = how.press ?? 0.0007, out = hand.left ? 1 : -1;
  for (let i = 0; i < 12; i++) a[i] = how.open?.[i] ?? OPEN[i % 3]!;
  for (let f = 0; f < 4; f++) a[SIDE + f] = how.spread?.[f] ?? [0.03, 0, -0.03, -0.07][f]!;
  const first = how.thumb?.from ?? [-0.45, 0.1, 0, 0.05, 0];
  for (let j = 0; j < 3; j++) a[THUMB + j] = first[j]!;
  a[THUMB_OUT] = first[3]!; a[THUMB_ROLL] = first[4]!;
  hand.pose(a);
  t.turn.copy(how.turn);
  // the palm to it: from well off, the way it faces, as far as the skin lets it
  const palm = A.set(out, 0, 0).applyQuaternion(t.turn).clone();
  t.at.set(0, how.along * hand.palmLength * scale, how.across * scale).applyQuaternion(t.turn).negate().add(how.on).addScaledVector(palm, -0.1 * scale);
  const flat = [...hand.palmFew, ...hand.few[THUMB]!], whole = [...hand.palm, ...hand.all[THUMB]!];
  const was = new THREE.Vector3();
  /** how far the palm's eased off it for the fingers to get round, m */
  let ease = 0;
  const seat = (all: number) => {
    was.copy(t.at);
    for (let again = 0; again < 5; again++) {
      for (let k = 0; k < 30; k++) {
        const d = t.least(flat) - (how.off ?? ease - press);
        t.at.addScaledVector(palm, d < 0 ? d * 1.3 : d);
        if (Math.abs(d) < 1e-4) break;
      }
      if (how.off !== undefined || !t.furthest(whole, flat, press - ease + 0.0003)) break;
    }
    t.at.lerp(was, 1 - all);
  };
  seat(1);
  // the fingers: each closed from the knuckle on, joint by joint, from a little more bent and a little less, and the
  // way that has most of it on what's held
  const from = [0, 0, 0, 0], stop = [Infinity, Infinity, Infinity, Infinity];
  const shut = (f: number, bent: number, knuckle: number) => {
    for (let j = 0; j < 3; j++) a[f * 3 + j] = (how.open?.[f * 3 + j] ?? OPEN[j]!) + bent * PART[j]!;
    for (let j = 0; j < 3; j++) close(t, a, f, j, press, Math.min(how.most?.[f * 3 + j] ?? Infinity, j ? Infinity : knuckle));
    // (still in it, straight as it is: the knuckle opens till it's not)
    const mine = [0, 1, 2].map(j => t.few[f * 3 + j]!);
    while (a[f * 3]! > LEAST[f * 3]! && mine.some(l => t.least(l) < -press - 0.0004)) { a[f * 3] = Math.max(LEAST[f * 3]!, a[f * 3]! - 0.05); hand.pose(a, f); }
  };
  // (how unlike the finger beside it, and whether it's as no finger lies: straight out, or hooked at the middle)
  const beside = (f: number) => (f && !how.leave?.includes(f - 1) ? Math.max(Math.abs(a[f * 3]! - a[f * 3 - 3]!), Math.abs(a[f * 3 + 1]! - a[f * 3 - 2]!)) : 0);
  const odd = (f: number) => a[f * 3 + 1]! < 0.5 || a[f * 3]! > 1.15 || a[f * 3 + 1]! > a[f * 3]! + 0.7 || beside(f) > 0.5;
  /** nothing of it on what's held: it stopped at something the few places thought was there */
  const off = (f: number) => Math.min(t.least(t.few[f * 3]!), t.least(t.few[f * 3 + 1]!), t.least(t.few[f * 3 + 2]!)) > 0.0012;
  const choose = (f: number) => {
    let least = Infinity;
    const look = (bent: number, knuckle: number) => {
      shut(f, bent, knuckle);
      let k = 0, near = 12;
      for (let j = 0; j < 3; j++) { const d = Math.min(12, Math.abs(t.least(t.few[f * 3 + j]!) + press) * 1000); k += d * WORTH[j]!; near = Math.min(near, d); }
      // (some of it's on it, whatever else)
      k += Math.max(0, near - 1) * 20;
      // (wrapped round it sooner than laid across it straight; none folded much more than the one beside it)
      const knuckled = a[f * 3]!, middle = a[f * 3 + 1]!;
      k += Math.max(0, 0.9 - middle) * 5 + Math.max(0, 0.5 - middle) * 25 + Math.max(0, knuckled - 1.1) * 15 + Math.max(0, middle - knuckled - 0.6) * 15;
      if (f && !how.leave?.includes(f - 1)) for (let j = 0; j < 2; j++) { const d = Math.abs(a[f * 3 + j]! - a[f * 3 + j - 3]!); k += d * 8 + Math.max(0, d - 0.5) * 25; }
      if (k < least) { least = k; from[f] = bent; stop[f] = knuckle; }
      return odd(f);
    };
    let bad = true;
    for (const bent of how.open ? [0] : BENT) { const o = look(bent, how.open ? Infinity : 1.3); if (from[f] === bent) bad = o; }
    if (bad && !how.open) for (const knuckle of STOPS) for (const bent of AGAIN) look(bent, knuckle);
    shut(f, from[f]!, stop[f]!);
  };
  for (let f = 0; f < 4; f++) {
    if (how.leave?.includes(f)) continue;
    yield;
    hand.pose(a);
    choose(f);
  }
  // the palm's skin has gone with the knuckles: down to it again, and the fingers from there, minding what the few places looked at missed
  for (let round = 0; round < 7; round++) {
    yield;
    hand.pose(a);
    if (how.off === undefined) seat(round < 3 ? 0.55 : 0.35);
    let caught = false;
    for (let f = 0; f < 4; f++) {
      if (how.leave?.includes(f)) continue;
      // (come out wrong now that the palm's where it is: chosen again)
      if (!how.open && round > 1) { shut(f, from[f]!, stop[f]!); if (odd(f) || off(f)) choose(f); }
      for (let again = round < 5 ? 5 : 0; again < 6; again++) {
        shut(f, from[f]!, stop[f]!);
        let more = false;
        for (let j = 0; j < 3; j++) more = t.missed(f * 3 + j, press + 0.0003) || more;
        if (!more) break;
      }
      // (stopped at its root, the rest of it hooked round: the hand's too far onto it)
      if (!how.open && (a[f * 3 + 1]! > a[f * 3]! + 0.6 || (beside(f) > 0.65 && a[f * 3]! < 0.7))) caught = true;
    }
    if (caught && round < 6) ease = Math.min(EASE, ease + EASE / 2);
  }
  if (how.thumb && !how.thumb.still) { yield; hand.pose(a); }
  if (how.thumb && !how.thumb.still) yield* thumb(t, a, how.thumb.way, how.thumb.touch ?? 1, press, how.thumb.face);
  return { at: t.at.clone(), turn: t.turn.clone(), angles: a };
}

/** how near two lines come, m */
function apart(a0: THREE.Vector3, a1: THREE.Vector3, b0: THREE.Vector3, b1: THREE.Vector3): number {
  const u = V.subVectors(a1, a0), v = W.subVectors(b1, b0), w = D.subVectors(a0, b0);
  const a = u.dot(u), b = u.dot(v), c = v.dot(v), d = u.dot(w), e = v.dot(w), den = a * c - b * b;
  let s = den > 1e-12 ? Math.min(1, Math.max(0, (b * e - c * d) / den)) : 0;
  const t = Math.min(1, Math.max(0, (b * s + e) / (c || 1)));
  s = Math.min(1, Math.max(0, (b * t - d) / (a || 1)));
  return w.addScaledVector(u, s).addScaledVector(v, -t).length();
}

const TIP = new THREE.Vector3(), F0 = new THREE.Vector3(), F1 = new THREE.Vector3();
/** The thumb to where it touches, lying as near `way` as it can, out of the fingers' way: searched for from how it is. */
function* thumb(t: Touching, a: HandAngles, way: THREE.Vector3, touch: number, press: number, face?: (at: THREE.Vector3) => number): Generator<undefined, void> {
  const { hand } = t, on = [THUMB, THUMB + 1, THUMB + 2, THUMB_OUT, THUMB_ROLL], ease = [-0.1, 0.2, 0.25, 0.1, 0];
  const lie = E.copy(way).applyQuaternion(t.turn.clone().invert()).normalize().clone();
  const tip = hand.at[THUMB + 2]!.length() * 0.9;
  const cost = (): number => {
    hand.pose(a, 4);
    let k = 0;
    // each part of it on the thing: the end's what matters most
    for (const [j, w] of [[1, 0.35], [2, 1]] as const) {
      const d = t.least(t.few[THUMB + j]!) + press;
      k += d < 0 ? (d * 1000) ** 2 * (face ? 14 : 3) : w * touch * Math.min(400, (d * 1000) ** 2 * 0.25);
    }
    const root = t.least(t.few[THUMB]!) + press * 2;
    if (root < 0) k += (root * 1000) ** 2;
    const p1 = A.setFromMatrixPosition(hand.posed[THUMB + 1]!), p2 = B.setFromMatrixPosition(hand.posed[THUMB + 2]!);
    const y = Y.setFromMatrixColumn(hand.posed[THUMB + 2]!, 1);
    k += (1 - y.dot(lie)) * (face ? 130 : 45);
    if (face) {
      for (const j of [1, 2]) k += Math.max(0, 0.22 - a[THUMB + j]!) ** 2 * 260;
      // (laid down along it as far as the pad, not hung out past its edge, and the pad turned to it, not the thumb's side)
      TIP.copy(p2).addScaledVector(y, tip * 0.7).multiplyScalar(t.scale).applyQuaternion(t.turn).add(t.at);
      const d = t.thing.distance(TIP.x, TIP.y, TIP.z);
      k += Math.max(0, Math.abs(face(TIP)) - 0.2) ** 2 * 120;
      TIP.addScaledVector(F0.setFromMatrixColumn(hand.posed[THUMB + 2]!, 2).applyQuaternion(t.turn), 0.002);
      k += (Math.max(0, d - 0.0095 * t.scale) * 1000) ** 2 * 1.5 + Math.max(0, 1 - (d - t.thing.distance(TIP.x, TIP.y, TIP.z)) / 0.002) * 45;
    }
    TIP.copy(p2).addScaledVector(y, tip);
    // not into the fingers
    for (let f = 0; f < 2; f++) for (let j = 0; j < 3; j++) {
      F0.setFromMatrixPosition(hand.posed[f * 3 + j]!);
      if (j < 2) F1.setFromMatrixPosition(hand.posed[f * 3 + j + 1]!); else F1.setFromMatrixColumn(hand.posed[f * 3 + 2]!, 1).multiplyScalar(0.02).add(F0);
      const r = THICK[j]! + 0.0095, x = Math.min(apart(p2, TIP, F0, F1), apart(p1, p2, F0, F1) - 0.001);
      if (x < r) k += ((r - x) * 1000) ** 2 * 1.5;
    }
    // and no further from easy than it must
    on.forEach((i, n) => { const span = MOST[i]! - LEAST[i]!; k += ((a[i]! - ease[n]!) / span) ** 2 * 9; });
    return k;
  };
  let now = 0;
  const look = (from: number) => {
    now = cost();
    for (let step = from; step > 0.012; step /= 1.9) for (const i of on) for (const s of [1, -1]) {
      const was = a[i]!, to = Math.min(MOST[i]!, Math.max(LEAST[i]!, was + s * step));
      a[i] = to;
      const c = cost();
      if (c < now - 1e-6) { now = c; break; }
      a[i] = was;
    }
  };
  // from each way it might start, to the end of it (what's found to be further in than the few places looked at is looked at from then on), and the best of them
  const starts = [[0.1, 0.2, 0.25, 0.1, 0], [-0.5, 0.1, 0.1, 0, 0], ...(face ? [[-0.5, 0.25, 0.25, 0.05, -0.35]] : [])], ends: HandAngles[] = [];
  for (const start of starts) {
    on.forEach((i, n) => { a[i] = start[n]!; });
    look(0.24);
    yield;
    // (all of it: something else may have posed the hand meanwhile)
    hand.pose(a);
    for (let again = 0; again < 6; again++) {
      let more = false;
      for (let j = 0; j < 3; j++) more = t.missed(THUMB + j, press + 0.0004) || more;
      if (!more) break;
      look(0.06);
      hand.pose(a, 4);
    }
    ends.push(a.slice());
    yield;
    hand.pose(a);
  }
  let best = Infinity, least = ends[0]!;
  for (const e of ends) { a.set(e); const c = cost(); if (c < best) { best = c; least = e; } }
  a.set(least);
  hand.pose(a, 4);
}

// ---- a rim -------------------------------------------------------------------------------------

/** The rim of a steering wheel at an angle round it, as a frame of its own: x out from the wheel's middle, y on round it, z toward the driver; its middle there. */
export function rimFrame(rim: RimShape, angle: number, at: THREE.Vector3, turn: THREE.Quaternion): void {
  const o = M2;
  rim.middle(angle, o);
  at.set(Math.cos(angle) * o.r, Math.sin(angle) * o.r, o.z);
  turn.setFromAxisAngle(Z, angle);
}
const M2 = { r: 0, z: 0 }, Z = new THREE.Vector3(0, 0, 1);
const BX = new THREE.Vector3(), BY = new THREE.Vector3(), BZ = new THREE.Vector3(), BM = new THREE.Matrix4();

/**
 * How a hand's turned on a rim, in the rim's own frame there (`rimFrame`). `roll`: how far round it the palm is, radians:
 * 0 flat on its face (toward the driver), π/2 on its outside; `tilt`: the fingers slanting on toward the thumb's side
 * across it, as a fist holds a stick.
 */
export function turnOnRim(left: boolean, roll: number, tilt: number, out: THREE.Quaternion): THREE.Quaternion {
  const s = Math.sin(roll), c = Math.cos(roll), t = left ? -1 : 1, k = Math.cos(tilt), l = Math.sin(tilt);
  BY.set(c * k, t * l, -s * k);
  BX.set(left ? -s : s, 0, left ? -c : c);
  BZ.crossVectors(BX, BY);
  return out.setFromRotationMatrix(BM.makeBasis(BX, BY, BZ));
}

/** A hand round the rim at `angle` (the wheel's own frame), rolled and tilted so: the hold in the rim's frame there. */
export function holdRim(hand: HandShape, scale: number, rim: RimShape, angle: number, roll: number, tilt: number, loose = false): Hold {
  return take(hand, scale, ...onRim(hand, rim, angle, roll, tilt, loose));
}

/** The rim at `angle` as something to take, and how: the palm's heel on it and the thumb closed over its face; or `loose`, the thumb open along it. */
export function onRim(hand: HandShape, rim: RimShape, angle: number, roll: number, tilt: number, loose = false): [Thing, Taking] {
  const at = new THREE.Vector3(), turn = new THREE.Quaternion(), back = new THREE.Quaternion(), p = new THREE.Vector3();
  rimFrame(rim, angle, at, turn);
  const thing: Thing = { distance(x, y, z) { p.set(x, y, z).applyQuaternion(turn).add(at); return rim.distance(p.x, p.y, p.z); } };
  turnOnRim(hand.left, roll, tilt, back);
  const on = new THREE.Vector3(), y = hand.left ? -1 : 1;
  if (loose) return [thing, { turn: back, on, along: 0.88 - 0.26 * tilt, across: 0.002, thumb: { way: new THREE.Vector3(-0.45 * Math.cos(roll) - 0.15, y, 0.15).normalize() } }];
  // (the thumb: on up the rim and in across its face, its end over the inside)
  const face = (v: THREE.Vector3): number => { p.copy(v).applyQuaternion(turn).add(at); rim.middle(Math.atan2(p.y, p.x), M2); return Math.atan2(Math.hypot(p.x, p.y) - M2.r, p.z - M2.z); };
  return [thing, { turn: back, on, along: 0.75 - 0.2 * tilt, across: 0.002, thumb: { way: new THREE.Vector3(-0.8, 0.6 * y, -0.3).normalize(), face } }];
}
