import * as THREE from "three";
import type { VehicleRig } from "./vehicleRig";
import { pressWheel, STANDING } from "./tyreSquash";
import type { RimBlur } from "./rimBlur";

/**
 * How a standing car stands on the ground as it's drawn: tipped to the slope under its wheels, and
 * each wheel down on it (its springs taking up what's left: a kerb under one corner, a camber).
 */

/** the drawn ground's height at (x, z), about `y` (null: not there yet) */
export type StandAt = (x: number, z: number, y: number) => number | null;
/** its matrix (column-major 16), and how far each wheel's up (+) or down on its springs from where it stands on the flat, m */
export interface Stance { matrix: Float32Array; wheels: number[] }

/** the most a spring gives a wheel standing, m */
const GIVE = 0.07;

/** Stand a car at (x, y, z) facing `yaw` on the ground; null if some of it isn't there yet. `wheels`: where its wheels are, front ones first. */
export function settle(x: number, y: number, z: number, yaw: number, wheels: readonly { x: number; z: number }[], ground: StandAt): Stance | null {
  const s = Math.sin(yaw), c = Math.cos(yaw), h: number[] = [];
  for (const w of wheels) {
    const g = ground(x + c * w.x + s * w.z, z - s * w.x + c * w.z, y);
    if (g === null) return null;
    h.push(g);
  }
  // the plane nearest to the four of them: how it rises along and across (least squares: their mean and slopes)
  let mz = 0, mx = 0, mh = 0;
  const n = wheels.length;
  for (let i = 0; i < n; i++) { mx += wheels[i]!.x / n; mz += wheels[i]!.z / n; mh += h[i]! / n; }
  let xx = 1e-9, zz = 1e-9, xh = 0, zh = 0;
  for (let i = 0; i < n; i++) { const dx = wheels[i]!.x - mx, dz = wheels[i]!.z - mz, dh = h[i]! - mh; xx += dx * dx; zz += dz * dz; xh += dx * dh; zh += dz * dh; }
  const lim = (v: number) => Math.max(-0.45, Math.min(0.45, v)), a = lim(xh / xx), b = lim(zh / zz), at = mh - a * mx - b * mz;
  // its axes: forward along the rise, up square to both
  const fl = Math.hypot(1, b), ll = Math.hypot(1, a), m = new Float32Array(16);
  const fx = s / fl, fy = b / fl, fz = c / fl;
  let lx = c / ll, ly = a / ll, lz = -s / ll;
  // (up = forward × left; then left again, square to them)
  let ux = fy * lz - fz * ly, uy = fz * lx - fx * lz, uz = fx * ly - fy * lx;
  const ul = Math.hypot(ux, uy, uz);
  ux /= ul; uy /= ul; uz /= ul;
  lx = uy * fz - uz * fy; ly = uz * fx - ux * fz; lz = ux * fy - uy * fx;
  m.set([lx, ly, lz, 0, ux, uy, uz, 0, fx, fy, fz, 0, x, at, z, 1]);
  return { matrix: m, wheels: wheels.map((w, i) => Math.max(-GIVE, Math.min(GIVE, (h[i]! - (at + a * w.x + b * w.z)) * uy))) };
}

/** A rig's wheel's spokes, blurred: its middle (world), its turn (steering), which side it's on. */
export function blurRim(rims: RimBlur, rig: VehicleRig, i: number, at: THREE.Vector3, blur: number): void {
  if (blur < 0.03) return;
  const w = rig.wheels[i]!, e = rig.root.matrixWorld.elements, s = w.position.x > 0 ? 1 : -1, c = Math.cos(w.rotation.y) * s, n = -Math.sin(w.rotation.y) * s, l = rig.rim;
  rims.add(at.x, at.y, at.z, e[0]! * c + e[8]! * n, e[1]! * c + e[9]! * n, e[2]! * c + e[10]! * n, l.out, rig.tyres[i]!.hub.value.w, blur, l.r, l.g, l.b, l.full);
}

const _up = new THREE.Vector3(), _at = new THREE.Vector3();
/** Put a rig's tyres on the ground square to it (a car standing, or driving along: the traffic's): each wheel down by its squash, its tread flat. `roll`, `dip`: how its body leans on its springs (rise per metre to its left, and to its nose), which its wheels don't go up with. */
export function standRig(rig: VehicleRig, blur: number, rims: RimBlur | null = null, squash = STANDING, roll = 0, dip = 0, lifts: readonly number[] | null = null): void {
  rig.root.updateWorldMatrix(true, false);
  const e = rig.root.matrixWorld;
  _up.setFromMatrixColumn(e, 1);
  if (roll !== 0 || dip !== 0) _up.addScaledVector(_at.setFromMatrixColumn(e, 0), roll).addScaledVector(_at.setFromMatrixColumn(e, 2), dip);
  _up.normalize();
  for (let i = 0; i < rig.wheels.length; i++) {
    const w = rig.wheels[i]!, f = rig.tyres[i];
    if (!f) continue;
    w.position.y = f.hub.value.w - squash - w.position.x * roll - w.position.z * dip + (lifts?.[i] ?? 0);
    _at.copy(w.position).applyMatrix4(e);
    pressWheel(f, _at.x, _at.y, _at.z, _up.x, _up.y, _up.z, squash, blur);
    if (rims) blurRim(rims, rig, i, _at, blur);
  }
}
