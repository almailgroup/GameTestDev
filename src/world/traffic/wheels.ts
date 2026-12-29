import * as THREE from "three";
import { madeSize, WHEEL_TRIANGLES, wheelGeometry, wheelMaterial, wheelRow, wheelsGeometry, type WheelLevel } from "./wheelShapes";
import { RimBlur, rimLookOf } from "./rimBlur";
import { STANDING } from "./tyreSquash";
import { sendFirst } from "./upload";

export { madeSize, wheelGeometry, type WheelLevel };

/**
 * Wheels that turn. Drawn apart from the vehicles' bodies, instanced: every wheel in the traffic is
 * three draw calls in all, one for each level of detail (wheelShapes.ts), each vehicle on its own
 * model's wheels (and one more while any's too fast for its spokes to be seen: rimBlur.ts).
 *
 * - `near`: the wheel in full (about 1,700 triangles), for vehicles close by; `mid`: a plain one
 *   (about 400), still with its spokes, further off; `far`: the plainest (about 100: tyre and rim),
 *   for still cars further still; none beyond.
 * - A wheel's own frame: its axle along x with the outside face towards +x, its middle at the
 *   origin, rolling forward (towards +z) as it turns about +x.
 */

/** A wheel of a vehicle, in the vehicle's own frame (front +z, +x its left, ground y = 0). */
export interface WheelSpot {
  /** its middle, across and along, m */
  x: number;
  z: number;
  radius: number;
  width: number;
  /** it steers */
  front: boolean;
  /** which wheel: its model's id (wheelShapes.ts) */
  style: string;
  /** 1: on the left (+x), its outside face that way; −1 on the right */
  side: number;
  /** its shade: 1 as made, less for darker */
  shade?: number;
}

/**
 * How near a car's wheels, and the car itself, are drawn as they are close by, m, and the most vehicles
 * at once that get them (past the ones that are their real models: TrafficCabs.ts, ParkedRigs.ts);
 * plain ones out to `far`, their bodies the middling ones as far as `mid` of the way there (a phone draws less).
 */
export const WHEEL_DETAIL = { near: 40, nearMax: 16, far: 230, mid: 0.5 };

/** How many triangles a kind of wheel has at a level of detail. */
export function wheelTriangles(id: string, level: WheelLevel): number {
  const g = wheelGeometry(id, level);
  return g ? g.index!.count / 3 : 0;
}

// ---- where a wheel is ---------------------------------------------------------------------------

/**
 * The matrix of a wheel (column-major, into `out` at `o`): the vehicle's own matrix `car` (at `co`),
 * then the wheel's place in it (x, y, z), its steering (`steer`, radians, + turns its front
 * towards +x, the vehicle's left), its spin about its axle (`spin`, radians, + rolls it forward),
 * and its size. A wheel on the right is turned round (its outside face to −x) rather than mirrored.
 */
export function wheelMatrix(out: ArrayLike<number> & { [i: number]: number }, o: number, car: ArrayLike<number>, co: number,
  w: WheelSpot, y: number, steer: number, spin: number, roll = true): void {
  // (as made, unless its vehicle's says another size)
  const mk = madeSize(w.style);
  const sx = mk ? w.width / mk.w : 1, sr = mk ? w.radius / mk.r : 1;
  const psi = steer + (w.side < 0 ? Math.PI : 0), th = roll ? (w.side < 0 ? -spin : spin) : 0;
  const cp = Math.cos(psi), sp = Math.sin(psi), ct = Math.cos(th), st = Math.sin(th);
  // the wheel's own axes in the vehicle's frame: R_y(psi) · R_x(th), each scaled
  const l0x = cp * sx, l0y = 0, l0z = -sp * sx;
  const l1x = sp * st * sr, l1y = ct * sr, l1z = cp * st * sr;
  const l2x = sp * ct * sr, l2y = -st * sr, l2z = cp * ct * sr;
  const ax = car[co]!, ay = car[co + 1]!, az = car[co + 2]!;
  const bx = car[co + 4]!, by = car[co + 5]!, bz = car[co + 6]!;
  const cx = car[co + 8]!, cy = car[co + 9]!, cz = car[co + 10]!;
  const set = (k: number, x: number, yy: number, z: number) => {
    out[o + k] = ax * x + bx * yy + cx * z;
    out[o + k + 1] = ay * x + by * yy + cy * z;
    out[o + k + 2] = az * x + bz * yy + cz * z;
  };
  set(0, l0x, l0y, l0z); out[o + 3] = 0;
  set(4, l1x, l1y, l1z); out[o + 7] = 0;
  set(8, l2x, l2y, l2z); out[o + 11] = 0;
  set(12, w.x, y, w.z);
  out[o + 12] += car[co + 12]!; out[o + 13] += car[co + 13]!; out[o + 14] += car[co + 14]!;
  out[o + 15] = 1;
}

/** Wheel spin: the angle a wheel of radius `r` turns through rolling `distance` m, kept within one turn. */
export function rollAngle(angle: number, distance: number, r: number): number {
  const a = angle + distance / r, T = Math.PI * 2;
  return a - Math.floor(a / T) * T;
}

/**
 * The steering a vehicle's front wheels show, from how its heading changed (`turned`, radians, +
 * to its left) over the `distance` it went, for a wheelbase `base` m: the angle of a bicycle on
 * that arc. Limited to `lock`.
 */
export function steerFromArc(turned: number, distance: number, base: number, lock = 0.6): number {
  if (Math.abs(distance) < 1e-4) return 0;
  const a = Math.atan(base * turned / distance);
  return Math.max(-lock, Math.min(lock, a));
}

// ---- drawing many ---------------------------------------------------------------------------------

interface Slot { mesh: THREE.InstancedMesh; kind: THREE.InstancedBufferAttribute; flat: THREE.InstancedBufferAttribute; wide: THREE.InstancedBufferAttribute; n: number }

/**
 * Every wheel of a set of vehicles, drawn instanced: call `begin`, `add` each wheel, then `end`.
 * (Meshes grow as needed; a level nothing's at costs nothing. Their shadows are their vehicles': carShadows.ts.)
 */
export class WheelBatch {
  private readonly slots = new Map<WheelLevel, Slot>();

  /** the fast ones' spokes, blurred (and a rig's: its owner adds them between `begin` and `end`) */
  readonly rims: RimBlur;

  constructor(private readonly scene: THREE.Scene, private readonly name: string) { this.rims = new RimBlur(scene); }

  private slot(level: WheelLevel, need: number): Slot {
    let s = this.slots.get(level);
    if (s && s.mesh.instanceMatrix.count >= need) return s;
    const size = Math.max(16, need * 2, s ? s.mesh.instanceMatrix.count * 2 : 0), { geometry, kind } = wheelsGeometry(level, size);
    const flat = new THREE.InstancedBufferAttribute(new Float32Array(size * 4), 4).setUsage(THREE.DynamicDrawUsage), wide = new THREE.InstancedBufferAttribute(new Float32Array(size * 2), 2).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aFlat", flat);
    geometry.setAttribute("aWide", wide);
    const mesh = new THREE.InstancedMesh(geometry, wheelMaterial(level), size);
    mesh.name = `${this.name} wheels ${level}`;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.count = 0;
    // (its corners are the shader's to place: nothing for a ray to meet)
    mesh.raycast = () => {};
    if (s) {
      mesh.instanceMatrix.array.set(s.mesh.instanceMatrix.array.subarray(0, s.n * 16));
      mesh.instanceColor.array.set(s.mesh.instanceColor!.array.subarray(0, s.n * 3));
      kind.array.set(s.kind.array.subarray(0, s.n));
      flat.array.set(s.flat.array.subarray(0, s.n * 4));
      wide.array.set(s.wide.array.subarray(0, s.n * 2));
      this.drop(s);
      s.mesh = mesh;
      s.kind = kind; s.flat = flat; s.wide = wide;
    } else this.slots.set(level, s = { mesh, kind, flat, wide, n: 0 });
    this.scene.add(mesh);
    return s;
  }

  private drop(s: Slot): void {
    this.scene.remove(s.mesh);
    s.mesh.geometry.dispose();
    s.mesh.dispose();
  }

  begin(): void {
    for (const s of this.slots.values()) s.n = 0;
    this.rims.begin();
  }

  /**
   * One wheel: its vehicle's matrix (column-major 16, at `co`), where on it, how high its middle is
   * (y, in the vehicle's frame), its steering and spin, `near` for the full wheel (`far` for the
   * plainest, otherwise the plain one), a shade for its rim (1 as made; less for darker), how much its
   * tyre's squashed (m: its middle's drawn that much lower, its tread flat on the ground under it),
   * and how blurred its spokes are (tyreSquash.ts `spokeBlur`).
   */
  add(car: ArrayLike<number>, co: number, w: WheelSpot, y: number, steer: number, spin: number, near: boolean, shade = 1, far = false, squash = STANDING, blur = 0): void {
    const level = near ? "near" : far ? "far" : "mid", row = wheelRow(w.style);
    if (row < 0) return;
    const s = this.slots.get(level);
    const slot = s && s.n < s.mesh.instanceMatrix.count ? s : this.slot(level, (s?.n ?? 0) + 1);
    const i = slot.n++;
    const mats = slot.mesh.instanceMatrix.array as Float32Array, o = i * 16, F = slot.flat.array, W = slot.wide.array;
    wheelMatrix(mats, o, car, co, w, y - squash, steer, spin);
    // (the ground's plane under it: square to the car's own up, a squashed tyre's radius below its middle)
    const ux = car[co + 4]!, uy = car[co + 5]!, uz = car[co + 6]!;
    F[i * 4] = ux; F[i * 4 + 1] = uz; F[i * 4 + 2] = ux * mats[o + 12]! + uy * mats[o + 13]! + uz * mats[o + 14]! - (w.radius - squash); F[i * 4 + 3] = w.radius;
    W[i * 2] = w.width / 2; W[i * 2 + 1] = blur;
    if (blur > 0 && !far) {
      // (its axle out of the car: the wheel's own +x, turned with the steering)
      const g = wheelGeometry(w.style, "near"), l = 1 / Math.hypot(mats[o]!, mats[o + 1]!, mats[o + 2]!);
      if (g) { const c = rimLookOf(g, w.radius); this.rims.add(mats[o + 12]!, mats[o + 13]!, mats[o + 14]!, mats[o]! * l, mats[o + 1]! * l, mats[o + 2]! * l, c.out, w.radius, blur, c.r * shade, c.g * shade, c.b * shade, c.full); }
    }
    slot.mesh.instanceColor!.array[i * 3] = shade; slot.mesh.instanceColor!.array[i * 3 + 1] = shade; slot.mesh.instanceColor!.array[i * 3 + 2] = shade;
    slot.kind.array[i] = row;
  }

  end(): void {
    this.rims.end();
    for (const s of this.slots.values()) {
      if (s.n || s.mesh.count) for (const a of [s.mesh.instanceMatrix, s.mesh.instanceColor!, s.kind, s.flat, s.wide]) sendFirst(a, Math.max(1, s.n));
      s.mesh.count = s.n;
      s.mesh.visible = s.n > 0;
    }
  }

  /** triangles drawn now (for a readout) */
  get triangles(): number {
    let t = 0;
    for (const [level, s] of this.slots) t += WHEEL_TRIANGLES[level] * s.n;
    return t;
  }

  dispose(): void {
    for (const s of this.slots.values()) this.drop(s);
    this.slots.clear();
    this.rims.dispose();
  }
}
