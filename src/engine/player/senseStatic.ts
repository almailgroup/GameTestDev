import * as THREE from "three";
import type { RayHit, RayProbe } from "./Mantle";

/**
 * What a ray meets in the solid world, and which way the face it met looks: for climbing and vaulting
 * (engine/player/Mantle.ts), which have to know a wall from a slope and a flat top from a sloping one.
 *
 * `cast` only tells how far the first solid thing is (vehicle/probe.ts's does), so the face is worked
 * out from two more rays close beside the first: three points on it. `floor` is ground that isn't a
 * solid body (the real world's terrain and bridge decks are heights, not shapes): its top under (x, z),
 * looking down from `fromY`.
 *
 * A hit is good until `KEPT` more rays have been cast: the hits are that many, kept and used in turn
 * (looked for several times a second on the run, they'd otherwise be so much litter).
 */
export function staticSense(
  cast: (from: THREE.Vector3, dir: THREE.Vector3, far: number) => number | null,
  floor?: (x: number, z: number, fromY: number) => number,
): RayProbe {
  const hits: RayHit[] = [];
  for (let i = 0; i < KEPT; i++) hits.push({ point: new THREE.Vector3(), normal: new THREE.Vector3(), distance: 0 });
  let next = 0;
  return (from, dir, far) => {
    let d = cast(from, dir, far), flat = false;
    if (floor && dir.y < -1e-6) {
      // the ground under the ray's start, taken as level (a ray going down is all but straight down)
      const y = floor(from.x, from.z, from.y), t = (y - from.y) / dir.y;
      if (from.y >= y && t <= far && (d === null || t < d)) { d = t; flat = true; }
    }
    if (d === null) return null;
    const hit = hits[next = (next + 1) % KEPT]!, point = hit.point.copy(from).addScaledVector(dir, d), normal = hit.normal.set(0, 1, 0);
    hit.distance = d;
    if (flat) return hit;
    // two more, a few centimetres to each side of it
    U.crossVectors(dir, Math.abs(dir.y) > 0.9 ? X : Y).normalize();
    V.crossVectors(dir, U);
    const a = cast(A.copy(from).addScaledVector(U, NEAR), dir, far + 0.5), b = cast(B.copy(from).addScaledVector(V, NEAR), dir, far + 0.5);
    // (an edge or a corner: one of them missed, or met something else well behind. Facing the ray, then:
    // flat on for a wall, up for something under it)
    if (a === null || b === null || Math.abs(a - d) > 3 * NEAR || Math.abs(b - d) > 3 * NEAR) {
      if (dir.y > -0.7) normal.set(-dir.x, 0, -dir.z).normalize();
      return hit;
    }
    A.addScaledVector(dir, a).sub(point);
    B.addScaledVector(dir, b).sub(point);
    normal.crossVectors(A, B).normalize();
    if (normal.dot(dir) > 0) normal.negate();
    return hit;
  };
}

const NEAR = 0.04;
/** how many hits are kept (a look for a ledge holds on to one of its own for a dozen rays at most) */
const KEPT = 32;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const U = new THREE.Vector3(), V = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
