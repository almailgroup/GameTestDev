import * as THREE from "three";

const D = new THREE.Quaternion();

/**
 * `to`, taken `k` (0 … 1) of the way there from `from`, round the side it set out on. A hand hanging and the same
 * hand at the back of the neck are half a turn apart at the shoulder: the shorter way round (slerp's) changed sides
 * on the way up, as the arm under it moved, and the arm flew over in a frame. `went` keeps the turn it was last at,
 * one for each bone: all noughts to begin with, and set so again when it's over.
 */
export function roundOneWay(from: THREE.Quaternion, to: THREE.Quaternion, k: number, went: THREE.Quaternion): void {
  D.copy(from).conjugate().multiply(to);
  const same = D.x * went.x + D.y * went.y + D.z * went.z + D.w * went.w;
  // (there, or not yet begun: whichever way is shorter)
  if (k > 0.99 || (same === 0 && !went.w) ? D.w < 0 : same < 0) D.set(-D.x, -D.y, -D.z, -D.w);
  went.copy(D);
  if (k >= 0.999) return;
  const n = Math.hypot(D.x, D.y, D.z), half = Math.atan2(n, D.w) * k, s = n > 1e-9 ? Math.sin(half) / n : 0;
  to.copy(from).multiply(D.set(D.x * s, D.y * s, D.z * s, Math.cos(half)));
}
