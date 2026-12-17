import * as THREE from "three";
import type { Character } from "../character/Character";
import type { ActiveRagdoll } from "./ActiveRagdoll";

/**
 * Handing a body back from physics to animation, starting from the pose the physics left it in (the
 * Character blends from there into the clip, so there's no pop).
 */

/** Lying down: line the get-up clip's lying body up with the ragdoll's, and start it. Returns the heading. */
export function getUpFrom(c: Character, a: ActiveRagdoll): number {
  const r = a.ragdoll;
  const pelvis = r.where("pelvis", new THREE.Vector3());
  const head = r.where("head", new THREE.Vector3());
  const floor = a.spot(new THREE.Vector3()).y;
  c.root.rotation.set(0, 0, 0);
  c.body.rotation.set(0, 0, 0);
  c.body.position.set(0, 0, 0);
  c.root.position.set(pelvis.x, floor, pelvis.z);
  c.play("LayToIdle", 0);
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
  a.pose();
  c.recoverFrom(0.45);
  return heading;
}

/** Still on its feet: stand the character where the body stands, playing `idle`. Returns the heading. */
export function standFrom(c: Character, a: ActiveRagdoll, idle = "Idle_Loop"): number {
  const heading = a.heading;
  a.spot(c.root.position);
  c.root.rotation.set(0, heading, 0);
  c.body.rotation.set(0, 0, 0);
  c.body.position.set(0, 0, 0);
  c.root.updateMatrixWorld(true);
  c.play(idle, 0);
  c.update(0);
  a.pose();
  c.recoverFrom(0.35);
  return heading;
}
