import * as THREE from "three";
import { solveTwoBone, type Limb } from "../animation/FootIK";
import { handsOf } from "../animation/Hands";
import { orientHand } from "../animation/Seated";
import type { Character } from "../character/Character";
import type { Ledge, RayProbe } from "./Mantle";
import { TraversalMove, type TraversalClip } from "./Traversal";

/**
 * Hanging from an edge by the hands: a roof's, a balcony's, a pier's. It's the sample's high climb
 * (Climb_Start_2_5: up, catch the top, pull up) stopped where the hands have the edge, and let down
 * from the top by running it backwards. Hanging, you go along the edge hand over hand as far as it goes,
 * pull up where there's room on top, or let go.
 */

/** how fast along, m/s; a hand's reach, m: it moves once the body's this far from it */
const ALONG = 0.62, REACH = 0.2;
/** how much of a second a hand's in the air for */
const HAND = 0.26;
/** how far to a side of him the edge must go on, m */
const SPAN = 0.34;
const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);
const A = new THREE.Vector3(), E = new THREE.Vector3(), T = new THREE.Vector3(), L = new THREE.Vector3(), Q = new THREE.Quaternion();

/** The climb that hangs by the hands, among the ones that are loaded. */
export function hangClip(clips: readonly TraversalClip[]): TraversalClip | null {
  let best: TraversalClip | null = null;
  for (const c of clips) if (c.kind === "mantle" && c.from === "stand" && c.height >= 2 && (!best || c.height > best.height)) best = c;
  return best;
}

/** Is that a real edge: the top's height within a hand or so of `y`, just past the face at (x, z)? */
function edgeAt(ray: RayProbe, x: number, y: number, z: number, n: THREE.Vector3, far = 0): boolean {
  const top = ray(A.set(x - n.x * (0.12 + far), y + 0.35, z - n.z * (0.12 + far)), DOWN, 0.6);
  return !!top && Math.abs(top.point.y - y) < 0.07 && top.normal.y > 0.8;
}

export interface Drop { ledge: Ledge; /** how far down it goes, m */ deep: number; /** where he stands to turn round and go over */ stand: THREE.Vector3; yaw: number }

/**
 * The edge he's standing at, if there's one the way (fx, fz) within `far` and it's a long way down: `H` his
 * height. Null where it's lower than he could just as well step or jump down, or there's no clear air to hang in.
 */
export function findDrop(ray: RayProbe, foot: THREE.Vector3, fx: number, fz: number, H: number, far = 0.95): Drop | null {
  // the last of the floor: a step at a time, then halved
  const floor = (d: number) => { const h = ray(A.set(foot.x + fx * d, foot.y + 0.35, foot.z + fz * d), DOWN, 0.75); return !!h && Math.abs(h.point.y - foot.y) < 0.2; };
  let near = 0, off = 0;
  for (let d = 0.12; d <= far; d += 0.12) { if (!floor(d)) { off = d; break; } near = d; }
  if (!off) return null;
  for (let i = 0; i < 5; i++) { const m = (near + off) / 2; if (floor(m)) near = m; else off = m; }
  // its face, seen from outside and a little below: which way the edge runs
  const back = ray(T.set(foot.x + fx * (off + 0.7), foot.y - 0.1, foot.z + fz * (off + 0.7)), L.set(-fx, 0, -fz), 0.95);
  if (!back || Math.abs(back.normal.y) > 0.4) return null;
  const n = new THREE.Vector3(back.normal.x, 0, back.normal.z).normalize();
  if (n.x * fx + n.z * fz < 0.6) return null;
  const edge = new THREE.Vector3(back.point.x, foot.y, back.point.z);
  // clear air to hang in, as wide as he is, and a real way down
  const out = 0.32;
  if (ray(A.set(edge.x + n.x * 0.05, edge.y + 0.12, edge.z + n.z * 0.05), n, out + 0.35)) return null;
  for (const s of [-0.25, 0, 0.25]) if (ray(A.set(edge.x + n.x * out - n.z * s, edge.y + 0.1, edge.z + n.z * out + n.x * s), DOWN, 1.2 * H)) return null;
  if (!edgeAt(ray, edge.x - n.z * SPAN, edge.y, edge.z + n.x * SPAN, n) || !edgeAt(ray, edge.x + n.z * SPAN, edge.y, edge.z - n.x * SPAN, n)) return null;
  const ground = ray(A.set(edge.x + n.x * out, edge.y, edge.z + n.z * out), DOWN, 60), stand = edge.clone().addScaledVector(n, -0.42);
  return { deep: ground ? ground.distance : Infinity, stand, yaw: Math.atan2(-n.x, -n.z), ledge: { kind: "climb", edge, land: stand.clone(), normal: n, rise: 2.5, dist: 0.6, room: 1 } };
}

interface HandAt { limb: Limb; wrist: THREE.Bone; at: number; from: number; to: number; t: number }

export class Hang {
  /** how far along the edge he's gone since he caught it, m (+ to his right, facing the wall) */
  along = 0;
  private v = 0;
  private want = 0;
  private stopped = 0;
  private age = 0;
  private swing = 0;
  private readonly hands: HandAt[];
  private readonly legs: THREE.Bone[];
  private readonly was: [THREE.Bone, THREE.Quaternion][] = [];
  /** his right along the wall */
  private readonly side: THREE.Vector3;

  constructor(private readonly c: Character, readonly move: TraversalMove, readonly ledge: Ledge, private readonly ray: RayProbe) {
    const n = ledge.normal;
    this.side = new THREE.Vector3(n.z, 0, -n.x);
    const b = (k: string) => c.bone(k)!;
    this.hands = (["l", "r"] as const).map(s => ({ limb: { thigh: b(`upperarm_${s}`), calf: b(`lowerarm_${s}`), foot: b(`hand_${s}`) }, wrist: b(`hand_${s}`), at: 0, from: 0, to: 0, t: 1 }));
    this.legs = [b("thigh_l"), b("thigh_r")];
  }

  /** the edge over his head now */
  edge(out: THREE.Vector3): THREE.Vector3 { return out.copy(this.ledge.edge).addScaledVector(this.side, this.along); }

  /** The way he's asked to go, −1 … 1 along the edge (from the way the stick points in the world). */
  ask(x: number, z: number): void { this.want = THREE.MathUtils.clamp(x * this.side.x + z * this.side.z, -1, 1); if (Math.abs(this.want) < 0.25) this.want = 0; }

  /** Is there somewhere to stand on top here? */
  canClimb(H: number, radius: number): boolean {
    const e = this.edge(new THREE.Vector3()), n = this.ledge.normal;
    if (!edgeAt(this.ray, e.x, e.y, e.z, n) || !edgeAt(this.ray, e.x, e.y, e.z, n, 0.15 + 2 * radius)) return false;
    return !this.ray(A.set(e.x - n.x * 0.45, e.y + 0.05, e.z - n.z * 0.45), UP, H * 0.95) && !this.ray(A.set(e.x + n.x * 0.3, e.y + 0.45, e.z + n.z * 0.3), L.copy(n).negate(), 0.9);
  }

  /** a fixed step: the way he's asked (in the world), and how far that takes him along the edge */
  goAlong(dt: number, x: number, z: number): { side: THREE.Vector3; go: number } { this.ask(x, z); return { side: this.side, go: this.step(dt) }; }
  /** a fixed step of it: how far along he goes in it, m */
  step(dt: number): number {
    if (!this.move.hanging) { this.v = 0; return 0; }
    this.age += dt;
    let go = this.want * ALONG;
    if (go) {
      // (the edge goes on past his hand that way, no corner or wall's in the way, and there's still air under him)
      const s = Math.sign(go), e = this.edge(T), n = this.ledge.normal, k = s * SPAN + go * dt;
      const x = e.x + this.side.x * k, z = e.z + this.side.z * k;
      if (!edgeAt(this.ray, x, e.y, z, n) || this.ray(A.set(e.x + n.x * 0.28, e.y - 0.7, e.z + n.z * 0.28), L.copy(this.side).multiplyScalar(s), SPAN + 0.06)) { this.stopped = s; go = 0; }
      else this.stopped = 0;
    }
    // (hand over hand: quicker as a hand pulls, slower as it changes)
    const busy = this.hands.some(h => h.t < 1);
    this.v += (go * (busy ? 1.15 : 0.8) - this.v) * (1 - Math.exp(-dt / 0.09));
    if (Math.abs(this.v) < 1e-3) this.v = 0;
    this.along += this.v * dt;
    return this.v * dt;
  }
  /** at the end of the edge, that way (−1, 1), or 0 */
  get atEnd(): number { return this.stopped; }

  /** Put back what `pose` turned (before the clip's drawn again: a still clip writes nothing). */
  undo(): void { for (const [b, q] of this.was) b.quaternion.copy(q); this.was.length = 0; }

  /** Over the clip: each hand laid on the top, over the edge, where it stays till it's its turn to go; and the legs hang behind the way he's going. */
  pose(dt: number, on: number): void {
    if (on < 0.01) return;
    const keep = (b: THREE.Bone) => this.was.push([b, b.quaternion.clone()]);
    this.swing += (-this.v * 0.5 - this.swing) * (1 - Math.exp(-dt / 0.18));
    const h = this.c.root.rotation.y, fwd = L.set(Math.sin(h), 0, Math.cos(h));
    this.legs.forEach((b, i) => {
      keep(b);
      const a = (this.swing + 0.028 * Math.sin(this.age * 1.7 + i * 1.1)) * on;
      b.parent!.getWorldQuaternion(Q);
      b.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(A.copy(fwd).applyQuaternion(Q.invert()), a));
    });
    const left = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
    this.hands.forEach((g, i) => {
      const other = this.hands[1 - i]!, off = this.along - g.at;
      if (g.t < 1) { g.t = Math.min(1, g.t + dt / HAND); const u = g.t; g.at = g.from + (g.to - g.from) * (u * u * (3 - 2 * u)); }
      // (the one ahead goes first, then the one behind comes after it)
      else if (other.t >= 1 && Math.abs(off) > REACH * ((i === 1) === off > 0 ? 0.35 : 0.75)) { g.from = g.at; g.to = this.along + Math.sign(off) * REACH * 0.55; g.t = 0; }
      const lift = Math.sin(Math.PI * g.t) * 0.06 * (g.t < 1 ? 1 : 0), d = g.at - this.along, n = this.ledge.normal, e = this.ledge.edge, z = this.c.scale;
      for (const b of [g.limb.thigh, g.limb.calf, g.limb.foot]) keep(b as THREE.Bone);
      // (the clip's own hands are over a ledge a hand higher, and further on: over this one they lay on the air)
      g.wrist.getWorldPosition(T);
      E.copy(T).addScaledVector(n, 0.004 * z - (T.x - e.x) * n.x - (T.z - e.z) * n.z).addScaledVector(this.side, d);
      E.y = e.y + 0.028 * z + lift;
      solveTwoBone(g.limb, T.lerp(E, on), A.copy(left).multiplyScalar(i ? -1 : 1));
      orientHand(g.wrist, i ? "r" : "l", E.copy(n).negate(), A.set(0, -1, 0), on);
      handsOf(this.c).pose(i ? 1 : 0, "flat", on, 0, 1.7);
    });
  }
}
