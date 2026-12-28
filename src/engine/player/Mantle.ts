import * as THREE from "three";
import { solveTwoBone } from "../animation/FootIK";
import type { Character } from "../character/Character";

/**
 * Mantling: getting up onto (or over) something in front of you with your hands, the way a person
 * does. Jump facing a ledge, a crate, a wall or a fence you can reach the top of and you go up it:
 *
 * - step:  up to about hip height: a hand on the top, a knee up, and you're on it
 * - climb: up to about 1.25 × your height: both hands on the edge, pull up, swing a leg over
 * - vault: something thin and no higher than your waist-and-a-bit (a fence, a rail, a low wall):
 *          hands on it and over, landing on the far side
 *
 * The ledge is found with rays (no special markers on anything): a wall in front, a flat top
 * within reach, room to stand on it (or, for a vault, ground beyond). The body then follows a path
 * up and over it in the time the move takes, while the hands are held on the edge by IK.
 * No physics engine in here: tested with a fake world of rays.
 */

export interface RayHit { point: THREE.Vector3; normal: THREE.Vector3; distance: number }
/** The first solid hit along a ray (`dir` unit length), no further than `far`. */
export type RayProbe = (from: THREE.Vector3, dir: THREE.Vector3, far: number) => RayHit | null;

export type MantleKind = "step" | "climb" | "vault";

export interface Ledge {
  kind: MantleKind;
  /** on the top, at the front edge, straight ahead */
  edge: THREE.Vector3;
  /** where the feet end up */
  land: THREE.Vector3;
  /** the way it faces (horizontal, out of the wall, towards you) */
  normal: THREE.Vector3;
  /** the top above the feet, m */
  rise: number;
  /** how far in front the wall is, m (from the feet) */
  dist: number;
  /**
   * How far past the edge the way is clear and level (on the top for a step or a climb, on the far
   * side's ground for a vault), m: the move doesn't carry the body further than this.
   */
  room?: number;
}

export interface MantleSettings {
  /** the highest you can climb, × your height */
  reach: number;
  /** the highest you can vault, × your height */
  vault: number;
  /** how quickly you climb (1 normal) */
  speed: number;
  /** climb by itself when you run or jump into a ledge you can reach (no button) */
  auto: boolean;
}

export const MANTLE: MantleSettings = { reach: 1.42, vault: 0.75, speed: 1, auto: true };

/** Anything lower than this is just stepped up (the body's own step). */
export const MANTLE_MIN = 0.42;
/** Anything up to this (× height) is a step-up rather than a full climb. */
const STEP_MAX = 0.6;

const A = new THREE.Vector3(), B = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0), UPV = new THREE.Vector3(0, 1, 0);

/**
 * What's in front to climb, if anything: `foot` the feet, `fwd` the way you face (horizontal unit),
 * `H` your height, `radius` your body's. `min` the lowest top that counts (lower in the air).
 */
export function findLedge(ray: RayProbe, foot: THREE.Vector3, fwd: THREE.Vector3, H: number, radius: number, s: MantleSettings = MANTLE, min = MANTLE_MIN, ahead = 0.6): Ledge | null {
  const maxRise = s.reach * H;
  const reachFwd = radius + ahead;
  // 1. a wall in front, low down (something to climb at all): the nearest face, roughly upright and
  //    facing us, at any of a few heights from the knee up to chest height
  let wall: RayHit | null = null;
  for (const h of [0.25, 0.45, 0.7, 0.95, 1.2]) {
    const y = h * H;
    if (y > maxRise) break;
    const hit = ray(A.set(foot.x, foot.y + y, foot.z), fwd, reachFwd);
    if (!hit || Math.abs(hit.normal.y) > 0.5 || hit.normal.x * fwd.x + hit.normal.z * fwd.z > -0.5) continue;
    if (!wall || hit.distance < wall.distance) wall = hit;
  }
  if (!wall) return null;
  const d = wall.distance;
  const normal = new THREE.Vector3(wall.normal.x, 0, wall.normal.z).normalize();
  // 2. its top: straight down from above, just past the face
  const over = 0.12;
  const px = foot.x + fwd.x * (d + over), pz = foot.z + fwd.z * (d + over);
  const fromY = foot.y + maxRise + 0.3;
  const top = ray(A.set(px, fromY, pz), DOWN, maxRise + 0.3);
  if (!top || top.distance < 0.02 || top.normal.y < 0.75) return null;
  const rise = top.point.y - foot.y;
  if (rise < min || rise > maxRise) return null;
  // 3. nothing in the way up there: no overhang above the edge, and the way over it is open
  if (ray(A.set(px, top.point.y + 0.03, pz), UPV, H * 0.6)) return null;
  if (ray(A.set(foot.x, top.point.y + 0.3, foot.z), fwd, d + over + radius)) return null;
  const edge = new THREE.Vector3(foot.x + fwd.x * d, top.point.y, foot.z + fwd.z * d);
  // 4. deep enough to stand on (room for the body past the edge, the same height)?
  const deepAt = d + over + 2 * radius + 0.1;
  const beyond = ray(A.set(foot.x + fwd.x * deepAt, top.point.y + 0.3, foot.z + fwd.z * deepAt), DOWN, 0.6);
  if (beyond && Math.abs(beyond.point.y - top.point.y) < 0.2) {
    // and headroom to stand up there
    const at = B.set(foot.x + fwd.x * (d + radius + over), top.point.y + 0.03, foot.z + fwd.z * (d + radius + over));
    if (ray(at, UPV, H * 0.95)) return null;
    const land = new THREE.Vector3(at.x, top.point.y, at.z);
    return { kind: rise <= STEP_MAX * H ? "step" : "climb", edge, land, normal, rise, dist: d, room: clearPast(ray, foot, fwd, d, top.point.y, H, radius, over + 2 * radius + 0.1) };
  }
  // 5. thin (a fence, a rail, a low wall): over it, if it's low enough and there's ground beyond
  if (rise > s.vault * H) return null;
  // how thick it is: the far side's face, looking back
  const backFrom = A.set(foot.x + fwd.x * (d + 1.2), top.point.y - 0.08, foot.z + fwd.z * (d + 1.2));
  const back = ray(backFrom, B.copy(fwd).negate(), 1.2);
  const thick = back ? Math.max(0.05, 1.2 - back.distance) : 0.3;
  if (thick > 0.6) return null;
  const landAt = d + thick + radius + 0.35;
  // (and nothing rising behind it: steep steps, taken at a jog, were a low wall with the ground beyond, and he went in
  // under them)
  // (on from where 3. left off)
  const seen = d + over + radius;
  if (ray(A.set(foot.x + fwd.x * seen, top.point.y + 0.3, foot.z + fwd.z * seen), fwd, landAt + radius - seen)) return null;
  const lx = foot.x + fwd.x * landAt, lz = foot.z + fwd.z * landAt;
  const ground = ray(A.set(lx, top.point.y + 0.2, lz), DOWN, rise + 1.6);
  if (!ground || ground.normal.y < 0.75) return null;
  if (ray(A.set(lx, ground.point.y + 0.03, lz), UPV, H * 0.95)) return null;
  return { kind: "vault", edge, land: new THREE.Vector3(lx, ground.point.y, lz), normal, rise, dist: d, room: clearPast(ray, foot, fwd, d, ground.point.y, H, radius, landAt - d) };
}

/** how far a running move may carry the body past the edge, at most (m) */
const MAX_PAST = 3.4;

/**
 * How far past the edge (`d` ahead of the feet) the body can go at floor height `y`: level floor
 * under it and nothing in its way. `known` is how far has been checked already.
 */
function clearPast(ray: RayProbe, foot: THREE.Vector3, fwd: THREE.Vector3, d: number, y: number, H: number, radius: number, known: number): number {
  // a wall, a post, a drop: whichever comes first
  let room = MAX_PAST;
  for (const h of [0.35, 0.8]) {
    const hit = ray(A.set(foot.x + fwd.x * d, y + h * H, foot.z + fwd.z * d), fwd, MAX_PAST + radius);
    if (hit) room = Math.min(room, hit.distance - radius);
  }
  for (let at = known + 0.3; at < room + 0.3; at += 0.3) {
    const floor = ray(A.set(foot.x + fwd.x * (d + at), y + 0.3, foot.z + fwd.z * (d + at)), DOWN, 0.6);
    if (!floor || Math.abs(floor.point.y - y) > 0.2) { room = Math.min(room, at - 0.3); break; }
  }
  return Math.max(known, room);
}

const smooth = (u: number) => u * u * (3 - 2 * u);
const seg = (u: number, a: number, b: number) => smooth(THREE.MathUtils.clamp((u - a) / (b - a), 0, 1));

/** The move: where the feet go, and the hands on the edge, from start to finish. */
export class Mantle {
  /** 0 … 1 through the move */
  u = 0;
  readonly duration: number;
  private readonly start: THREE.Vector3;
  private readonly fwd: THREE.Vector3;
  private readonly side: THREE.Vector3;
  private readonly H: number;

  constructor(readonly ledge: Ledge, foot: THREE.Vector3, H: number, radius: number, s: MantleSettings = MANTLE) {
    this.start = foot.clone();
    this.H = H;
    this.fwd = ledge.normal.clone().negate();
    this.side = new THREE.Vector3(-this.fwd.z, 0, this.fwd.x);
    const r = ledge.rise / H;
    this.duration = (ledge.kind === "vault" ? 0.62 + 0.3 * r : ledge.kind === "step" ? 0.5 + 0.5 * r : 0.75 + 0.75 * r) / Math.max(0.2, s.speed);
    // up against the wall to start (if not already)
    this.contact = ledge.edge.clone().addScaledVector(this.fwd, -(radius + 0.04));
    this.contact.y = foot.y;
  }

  private readonly contact: THREE.Vector3;

  get done(): boolean { return this.u >= 1; }

  /** Move on by `dt`: the feet's new place in `out`. */
  step(dt: number, out: THREE.Vector3): THREE.Vector3 {
    this.u = Math.min(1, this.u + dt / this.duration);
    return this.at(this.u, out);
  }

  /** The feet at `u` (0 … 1). */
  at(u: number, out: THREE.Vector3): THREE.Vector3 {
    const L = this.ledge, top = L.edge.y;
    if (L.kind === "vault") {
      // in to it (hands on), up and over the top (feet tucked, just clearing it), down the far side
      const inK = seg(u, 0, 0.3), acrossK = seg(u, 0.25, 1);
      out.lerpVectors(this.start, this.contact, inK);
      if (u > 0.25) out.lerpVectors(out, B.lerpVectors(this.contact, L.land, acrossK), seg(u, 0.25, 0.35));
      const upK = seg(u, 0.05, 0.45), downK = seg(u, 0.6, 1);
      const peak = top + 0.12 - this.start.y;
      out.y = this.start.y + peak * upK * (1 - downK) + (L.land.y - this.start.y) * downK;
      return out;
    }
    // up: in to the wall, the body rises as the arms pull (the feet up the wall, below the edge),
    // the feet over the edge, then forward onto the top
    const step = L.kind === "step";
    const inK = seg(u, 0, step ? 0.25 : 0.2);
    const upK = seg(u, step ? 0.1 : 0.15, step ? 0.6 : 0.68);
    const overK = seg(u, step ? 0.5 : 0.62, 1);
    out.lerpVectors(this.start, this.contact, inK);
    out.y = this.start.y + (top + 0.02 - this.start.y) * upK;
    out.addScaledVector(A.subVectors(L.land, this.contact).setY(0), overK);
    return out;
  }

  /**
   * The body over its animation: hands on the edge while they're needed, leaning over it.
   * Call after the animation and the foot IK (both hands are left as they were otherwise).
   */
  pose(c: Character, leanHips: (a: number) => void): void {
    const L = this.ledge, u = this.u;
    const vault = L.kind === "vault", step = L.kind === "step";
    // the hands: on by a fifth of the way, off as the body comes over the top
    const on = seg(u, 0.02, vault ? 0.2 : 0.18) * (1 - seg(u, vault ? 0.55 : step ? 0.62 : 0.78, vault ? 0.75 : step ? 0.82 : 0.95));
    // leaning in over the edge as it pulls up, upright again on top
    leanHips((vault ? 0.55 : 0.45) * Math.sin(Math.PI * Math.min(1, u / 0.9)));
    if (on < 0.01) return;
    c.root.updateMatrixWorld(true);
    const left = this.side;
    const grip = 0.21 * (this.H / 1.75);
    for (const [s, k] of [["l", 1], ["r", -1]] as const) {
      // a step-up uses one hand (the left), a vault and a climb both
      if (step && s === "r") continue;
      const upper = c.bone(`upperarm_${s}`), lower = c.bone(`lowerarm_${s}`), hand = c.bone(`hand_${s}`);
      if (!upper || !lower || !hand) continue;
      const want = L.edge.clone().addScaledVector(left, k * grip).addScaledVector(this.fwd, 0.06);
      want.y += 0.04;
      const now = hand.getWorldPosition(B);
      const target = now.lerp(want, on);
      solveTwoBone({ thigh: upper, calf: lower, foot: hand }, target, left.clone().multiplyScalar(-k));
    }
  }
}
