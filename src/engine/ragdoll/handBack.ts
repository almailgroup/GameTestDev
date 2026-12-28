import * as THREE from "three";
import type { Character } from "../character/Character";
import type { ActiveRagdoll } from "./ActiveRagdoll";

/**
 * Handing a body back from physics to animation, starting from the pose the physics left it in (the
 * Character blends from there into the clip, so there's no pop).
 */

/**
 * The clips for getting up off the floor: from where in the clip to start, when the body is up and
 * can carry on, and how fast to play it. `lies` is how the clip's body lies at its start: the chest's
 * facing (spine_03's +z) as (up, to the side) in the frame of the pelvis-to-head direction; the
 * lying body is matched to the nearest.
 */
export interface GetUpClip { name: string; from: number; end: number; rate: number; lies?: [number, number]; moves?: boolean }
export const GET_UPS: Record<"back" | "front" | "left" | "right", GetUpClip> = {
  // the Unreal sample's get-ups (ragdoll/M_ragdoll_getup_stand_*): on the back, on the front, on
  // either side; each is up and standing by the time given (the rest of the clip is standing still)
  back: { name: "M_ragdoll_getup_stand_B", from: 0, end: 2.5, rate: 1.15, lies: [0.99, 0.04] },
  front: { name: "M_ragdoll_getup_stand_F", from: 0, end: 2.8, rate: 1.15, lies: [-0.99, 0.07] },
  left: { name: "M_ragdoll_getup_stand_L", from: 0, end: 2.6, rate: 1.15, lies: [-0.16, -0.97] },
  right: { name: "M_ragdoll_getup_stand_R", from: 0, end: 2.3, rate: 1.15, lies: [-0.09, 0.97] },
};
const UE_GET_UPS = [GET_UPS.back, GET_UPS.front, GET_UPS.left, GET_UPS.right];

/**
 * The sample's get-ups that end on the move: up into a run, or up into a crouch (both carry on
 * moving, by their root motion). Same lying sides as the stand-ups.
 */
const SIDES = { back: "B", front: "F", left: "L", right: "R" } as const;
function variant(g: GetUpClip, into: "run" | "crouch", c: Character): GetUpClip | null {
  const side = (Object.entries(GET_UPS).find(([, v]) => v === g)?.[0] ?? "") as keyof typeof SIDES;
  if (!SIDES[side]) return null;
  const name = `M_ragdoll_getup_${into}_${SIDES[side]}`;
  const len = c.clipLength(name);
  return len > 0 ? { name, from: 0, end: len - 0.05, rate: 1.1, moves: true } : null;
}

/**
 * Which clip gets this body up, from how it lies as last drawn; `into` asks for the sample's
 * get-up into a run or a crouch (if it's loaded), for someone who wants to be off again at once.
 */
export function getUpClip(c: Character, _a?: ActiveRagdoll, into: "stand" | "run" | "crouch" = "stand"): GetUpClip {
  const g = standUpClip(c);
  return into === "stand" ? g : variant(g, into, c) ?? g;
}

function standUpClip(c: Character): GetUpClip {
  const ready = UE_GET_UPS.filter(g => c.clipLength(g.name) > 0);
  const pelvis = c.bone("pelvis"), head = c.bone("Head"), chest = c.bone("spine_03");
  if (!ready.length || !pelvis || !head || !chest) return GET_UPS.back;
  c.root.updateMatrixWorld(true);
  const p = pelvis.getWorldPosition(new THREE.Vector3()), h = head.getWorldPosition(new THREE.Vector3());
  const along = new THREE.Vector3(h.x - p.x, 0, h.z - p.z);
  if (along.lengthSq() < 1e-6) along.set(0, 0, 1);
  along.normalize();
  const side = new THREE.Vector3(0, 1, 0).cross(along);
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(chest.getWorldQuaternion(new THREE.Quaternion()));
  const up = fwd.y, sd = fwd.dot(side);
  let best = ready[0]!, score = -Infinity;
  for (const g of ready) {
    const s = g.lies![0] * up + g.lies![1] * sd;
    if (s > score) { score = s; best = g; }
  }
  return best;
}

/**
 * The bones' world turn as last drawn, before a hand-back changes anything; `keepDrawn` puts back
 * those the ragdoll doesn't move (neck, spine between parts, clavicles, fingers), which otherwise take
 * the new clip's pose at once and snap (the head by tens of degrees in one frame). The recovery blend
 * then starts from exactly what was on screen.
 */
interface Drawn { q: Map<THREE.Bone, THREE.Quaternion>; pelvis: THREE.Vector3 }
function drawn(c: Character): Drawn {
  c.root.updateMatrixWorld(true);
  const q = new Map<THREE.Bone, THREE.Quaternion>();
  for (const b of c.boneMap.values()) q.set(b, b.getWorldQuaternion(new THREE.Quaternion()));
  return { q, pelvis: c.bone("pelvis")!.getWorldPosition(new THREE.Vector3()) };
}

/**
 * Put every bone back exactly as it was last drawn (world turn, and the pelvis's world place), under
 * the root's new place and heading. The ragdoll may have stepped on since that frame was drawn, so
 * posing from the physics here would show a slightly different body (a whole-body twitch); the
 * recovery blend must start from what was on screen.
 */
function keepDrawn(c: Character, was: Drawn): void {
  const pq = new THREE.Quaternion();
  const pelvis = c.bone("pelvis")!;
  c.root.updateMatrixWorld(true);
  // parents before children (the map is in the skeleton's order)
  for (const [b, q] of was.q) {
    if (!b.parent) continue;
    b.parent.getWorldQuaternion(pq);
    b.quaternion.copy(pq.invert().multiply(q));
    // (once what it hangs from is back as it was: put in place first, it was swung aside with that, up to a foot)
    if (b === pelvis) b.position.copy(b.parent.worldToLocal(was.pelvis.clone()));
    b.updateMatrixWorld(true);
  }
}

/** How long a get-up clip takes, in seconds. */
export function getUpTime(g: GetUpClip): number {
  return (g.end - g.from) / g.rate;
}

/** Lying down: line the get-up clip's lying body up with the ragdoll's, and start it. Returns the heading. */
export function getUpFrom(c: Character, a: ActiveRagdoll, g: GetUpClip = GET_UPS.back): number {
  const was = drawn(c);
  const pelvis = was.pelvis.clone();
  const head = c.bone("Head")!.getWorldPosition(new THREE.Vector3());
  const floor = a.spot(new THREE.Vector3()).y;
  c.root.rotation.set(0, 0, 0);
  c.body.rotation.set(0, 0, 0);
  c.body.position.set(0, 0, 0);
  c.root.position.set(pelvis.x, floor, pelvis.z);
  c.play(g.name, 0, g.rate, g.from, true);
  c.update(0);
  c.root.updateMatrixWorld(true);
  const cp = c.bone("pelvis")!.getWorldPosition(new THREE.Vector3()), ch = c.bone("Head")!.getWorldPosition(new THREE.Vector3());
  // same direction pelvis to head, same place
  const heading = Math.atan2(head.x - pelvis.x, head.z - pelvis.z) - Math.atan2(ch.x - cp.x, ch.z - cp.z);
  c.root.rotation.set(0, heading, 0);
  c.root.updateMatrixWorld(true);
  c.bone("pelvis")!.getWorldPosition(cp);
  c.root.position.x += pelvis.x - cp.x;
  c.root.position.z += pelvis.z - cp.z;
  c.root.updateMatrixWorld(true);
  keepDrawn(c, was);
  c.recoverFrom(0.45);
  return heading;
}

/** Still on its feet: stand the character where the body stands, playing `idle` (its feet at `feet`: afloat). Returns the heading. */
export function standFrom(c: Character, a: ActiveRagdoll, idle = "M_Neutral_Stand_Idle_Loop", feet?: number): number {
  const heading = a.heading;
  const was = drawn(c);
  a.spot(c.root.position);
  if (feet !== undefined) c.root.position.y = feet;
  c.root.rotation.set(0, heading, 0);
  c.body.rotation.set(0, 0, 0);
  c.body.position.set(0, 0, 0);
  c.root.updateMatrixWorld(true);
  c.play(idle, 0);
  c.update(0);
  keepDrawn(c, was);
  c.recoverFrom(0.35);
  return heading;
}
