import * as THREE from "three";
import type { Character } from "../character/Character";
import type { ActiveRagdoll } from "./ActiveRagdoll";

/**
 * Handing a body back from physics to animation, starting from the pose the physics left it in (the
 * Character blends from there into the clip, so there's no pop).
 */

/**
 * The clips for getting up off the floor: from where in the clip to start (the Mixamo ones lie still
 * for a moment first), when the body is up and can carry on, and how fast to play it.
 */
export interface GetUpClip { name: string; from: number; end: number; rate: number }
export const GET_UPS: Record<"faceUp" | "faceDown" | "old", GetUpClip> = {
  // Mixamo "Stand Up": from flat on the back, sits up, turns onto a knee and stands
  faceUp: { name: "Stand_Up", from: 0.8, end: 4.3, rate: 1.2 },
  // Mixamo "Standing Up": from face down, pushes up onto hands and knees and stands
  faceDown: { name: "Standing_Up", from: 0.5, end: 3.2, rate: 1.1 },
  // the built-in clip (from the back)
  old: { name: "LayToIdle", from: 0, end: 1.53, rate: 1 },
};

/** Which clip gets this body up, from how it lies (Mixamo clips when there are any and `mixamo`). */
export function getUpClip(c: Character, a: ActiveRagdoll, mixamo = true): GetUpClip {
  const has = (g: GetUpClip) => c.clipLength(g.name) > 0;
  if (mixamo && has(GET_UPS.faceUp) && has(GET_UPS.faceDown)) return a.ragdoll.upness >= 0 ? GET_UPS.faceUp : GET_UPS.faceDown;
  return GET_UPS.old;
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
  if (pelvis.parent) pelvis.position.copy(pelvis.parent.worldToLocal(was.pelvis.clone()));
  // parents before children (the map is in the skeleton's order)
  for (const [b, q] of was.q) {
    if (!b.parent) continue;
    b.parent.getWorldQuaternion(pq);
    b.quaternion.copy(pq.invert().multiply(q));
    b.updateMatrixWorld(true);
  }
}

/** How long a get-up clip takes, in seconds. */
export function getUpTime(g: GetUpClip): number {
  return (g.end - g.from) / g.rate;
}

/** Lying down: line the get-up clip's lying body up with the ragdoll's, and start it. Returns the heading. */
export function getUpFrom(c: Character, a: ActiveRagdoll, g: GetUpClip = GET_UPS.old): number {
  const was = drawn(c);
  const pelvis = was.pelvis.clone();
  const head = c.bone("Head")!.getWorldPosition(new THREE.Vector3());
  const floor = a.spot(new THREE.Vector3()).y;
  c.root.rotation.set(0, 0, 0);
  c.body.rotation.set(0, 0, 0);
  c.body.position.set(0, 0, 0);
  c.root.position.set(pelvis.x, floor, pelvis.z);
  c.play(g.name, 0, g.rate, g.from);
  c.update(0);
  c.root.updateMatrixWorld(true);
  const cp = c.bone("pelvis")!.getWorldPosition(new THREE.Vector3()), ch = c.bone("Head")!.getWorldPosition(new THREE.Vector3());
  // same direction pelvis to head, same place
  const heading = Math.atan2(head.x - pelvis.x, head.z - pelvis.z) - Math.atan2(ch.x - cp.x, ch.z - cp.z);
  c.root.rotation.y = heading;
  c.root.updateMatrixWorld(true);
  c.bone("pelvis")!.getWorldPosition(cp);
  c.root.position.x += pelvis.x - cp.x;
  c.root.position.z += pelvis.z - cp.z;
  c.root.updateMatrixWorld(true);
  keepDrawn(c, was);
  c.recoverFrom(0.45);
  return heading;
}

/** Still on its feet: stand the character where the body stands, playing `idle`. Returns the heading. */
export function standFrom(c: Character, a: ActiveRagdoll, idle = "Idle_Loop"): number {
  const heading = a.heading;
  const was = drawn(c);
  a.spot(c.root.position);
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
