import * as THREE from "three";
import type { PeopleKit, Sexed } from "./kit";

/**
 * Robes that hang. From the hips down a robe isn't bent with the legs' bones (that makes two stiff
 * tubes with a crease torn between them, and legs come through it): it is cloth. A coarse net of points
 * is simulated each frame, hung from the hips, pulled down by its weight, slowed by the air and pushed
 * out by the legs inside it; the shader then lays the robe's own mesh on that net (material.ts).
 *
 * The legs can't come through, by construction: every point of the net has a way that's outward (left,
 * front, back ...), and it is kept outside whatever part of a leg lies across that way, however fast
 * the leg got there.
 */

/** the pieces that hang (a saree is wrapped, with more cloth lying over it: it bends with the legs) */
export const HUNG: ReadonlySet<string> = new Set(["dishdasha", "abaya", "dress_f", "kameez_m", "kameez_f"]);

/**
 * The parts of the legs that push, left then right: thigh, shin, sole and instep. The first two are rods
 * from one joint to the next; the others lie in the foot, from one place in it to another (from its joint).
 * The sole, from the heel to under the toes, pushes only the back of the robe (it's what's behind when a
 * foot is lifted), and the instep the front (as far as the middle: toes stick out under a hem).
 */
type Place = readonly [number, number, number];
const LEGS = ["l", "r"].flatMap(s => [
  { from: `thigh_${s}`, to: `calf_${s}` }, { from: `calf_${s}`, to: `foot_${s}` },
  { from: `foot_${s}`, a: [0, -0.05, -0.05], b: [0, -0.048, 0.16], thick: 0.052 }, { from: `foot_${s}`, a: [0, 0, 0], b: [0, -0.04, 0.075], thick: 0.04 },
]) as readonly { from: string; to?: string; a?: Place; b?: Place; thick?: number }[];
const PARTS = 4, ROD = PARTS * 6;
/** how many places along a part of a leg its thickness is measured at */
const STATIONS = 6;
/** the net keeps this far off a leg, m (its threads run straight between points: across a shin that cuts in by most of this) */
const GAP = 0.012;
/** how far off the net an offset can say (they're stored as shares of this), m */
export const OFFSET = 0.25;

/** points to be hung or measured: their places at rest, and what bones they follow */
export interface Points { pos: ArrayLike<number>; bone: Uint8Array; wgt: Uint8Array; n: number; triangles?: ArrayLike<number> }

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * A robe's net at rest: `cols` points round (from the left, by the front) and `rows` down from the hips
 * to the hem, how long the threads between them are, and how thick the legs inside are.
 */
export class Drape {
  readonly n: number;
  readonly rest: Float32Array;
  readonly face: Float32Array;
  readonly bone: Uint8Array;
  readonly wgt: Float32Array;
  readonly top: number;
  readonly hem: number;
  /** the threads: to the point above, to the next one round, the two diagonals, and two points on (down, round) */
  readonly down: Float32Array;
  readonly across: Float32Array;
  readonly slantA: Float32Array;
  readonly slantB: Float32Array;
  readonly bendDown: Float32Array;
  readonly bendAcross: Float32Array;
  /** how the net curves round the body at each point: how far a point stands out from between its neighbours */
  readonly curve: Float32Array;
  /** from the hips down to each point, along the cloth */
  readonly fall: Float32Array;
  /** how near the legs each point may come (less where the robe is cut closer than GAP) */
  readonly gap: Float32Array;
  readonly round: Float32Array;
  readonly thick: Float32Array;
  /** the rods at rest, end to end, and the bones their ends go with */
  readonly rods: Float32Array;
  readonly rodBones: Int16Array;
  readonly pelvis: number;

  constructor(kit: PeopleKit, sex: Sexed, readonly cols: number, readonly rows: number, cloth: Points, legs: readonly Points[]) {
    const names = kit.header.bones, at = kit.header.skeletons[sex].p, n = this.n = cols * rows;
    const joint = (b: string) => at[names.indexOf(b)]!;
    const hip = joint("thigh_l")[1];
    this.pelvis = names.indexOf("pelvis");
    this.top = hip + 0.085;
    let hem = Infinity;
    for (let i = 0; i < cloth.n; i++) hem = Math.min(hem, cloth.pos[i * 3 + 1]!);
    this.hem = hem;
    const step = (this.top - hem) / (rows - 1);
    this.rest = new Float32Array(n * 3);
    this.face = new Float32Array(n * 3);
    this.bone = new Uint8Array(n * 4);
    this.wgt = new Float32Array(n * 4);
    this.round = new Float32Array(cols * 2);
    for (let c = 0; c < cols; c++) { const a = (c / cols) * Math.PI * 2; this.round[c * 2] = Math.cos(a); this.round[c * 2 + 1] = Math.sin(a); }
    // each point where the cloth round it is, on average, and following what that follows
    const share = new Float32Array(names.length);
    const near = Math.max(step, 0.045) * 0.75;
    for (let r = 0; r < rows; r++) {
      const y = this.top - r * step;
      const close: number[] = [];
      for (let i = 0; i < cloth.n; i++) if (Math.abs(cloth.pos[i * 3 + 1]! - y) < near * 3.2) close.push(i);
      for (let c = 0; c < cols; c++) {
        const cx = this.round[c * 2]!, cz = this.round[c * 2 + 1]!, a = Math.atan2(cz, cx);
        let sum = 0, out = 0;
        share.fill(0);
        for (const i of close) {
          const x = cloth.pos[i * 3]!, z = cloth.pos[i * 3 + 2]!, far = Math.hypot(x, z), dy = cloth.pos[i * 3 + 1]! - y;
          let da = Math.atan2(z, x) - a;
          da -= Math.round(da / (Math.PI * 2)) * Math.PI * 2;
          const d = ((da * far) ** 2 + dy * dy) / (near * near);
          if (d > 10) continue;
          const w = Math.exp(-d) + 1e-9;
          sum += w;
          out += w * far;
          for (let k = 0; k < 4; k++) share[cloth.bone[i * 4 + k]!]! += w * cloth.wgt[i * 4 + k]!;
        }
        const j = r * cols + c, far = sum ? out / sum : 0.2;
        this.rest[j * 3] = cx * far;
        this.rest[j * 3 + 1] = y;
        this.rest[j * 3 + 2] = cz * far;
        let total = 0;
        for (let k = 0; k < 4; k++) {
          let best = 0;
          for (let b = 1; b < share.length; b++) if (share[b]! > share[best]!) best = b;
          this.bone[j * 4 + k] = best;
          total += this.wgt[j * 4 + k] = share[best]!;
          share[best] = 0;
        }
        for (let k = 0; k < 4; k++) this.wgt[j * 4 + k]! /= total || 1;
      }
    }
    facesOf(this.rest, cols, rows, this.face);
    // the threads
    const P = this.rest, far = (i: number, j: number) => Math.hypot(P[i * 3]! - P[j * 3]!, P[i * 3 + 1]! - P[j * 3 + 1]!, P[i * 3 + 2]! - P[j * 3 + 2]!);
    const all = () => new Float32Array(n);
    // (hanging, a robe is gathered in folds the net is too coarse to have: it's as wide as the cloth is, folds and all)
    const full = Array.from({ length: rows }, (_, r) => {
      const y = Math.max(hem + 0.012, this.top - r * step);
      let ring = 0;
      for (let c = 0; c < cols; c++) ring += far(r * cols + c, r * cols + ((c + 1) % cols));
      // (and wide enough towards the hem to stride in: a narrower one rides up to the knees)
      return Math.min(2.1, Math.max(1, girthAt(cloth, y) / ring, (STRIDE * smooth(0.95, 0.12, y)) / ring));
    });
    this.down = all(); this.across = all(); this.slantA = all(); this.slantB = all(); this.bendDown = all(); this.bendAcross = all(); this.fall = all(); this.gap = all(); this.curve = all();
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c, next = r * cols + ((c + 1) % cols);
      this.across[i] = far(i, next) * full[r]!;
      this.bendAcross[i] = far(i, r * cols + ((c + 2) % cols)) * full[r]!;
      const l = (r * cols + ((c + cols - 1) % cols)) * 3, q = i * 3, m = next * 3;
      for (let k = 0; k < 3; k++) this.curve[i]! += (P[q + k]! - (P[l + k]! + P[m + k]!) / 2) * this.face[q + k]!;
      if (r) {
        this.down[i] = far(i, i - cols);
        const wide = (full[r]! + full[r - 1]!) / 2, extra = (wide * wide - 1) * (this.across[i]! / full[r]!) ** 2;
        this.slantA[i] = Math.sqrt(far(i, next - cols) ** 2 + extra);
        this.slantB[i] = Math.sqrt(far(next, i - cols) ** 2 + extra);
        this.fall[i] = this.fall[i - cols]! + this.down[i]!;
      }
      if (r > 1) this.bendDown[i] = far(i, i - 2 * cols);
    }
    // the legs: how far out they come, at places along each part (nearly the furthest point there)
    this.rods = new Float32Array(LEGS.length * 6);
    this.rodBones = new Int16Array(LEGS.length * 2);
    this.thick = new Float32Array(LEGS.length * STATIONS);
    LEGS.forEach(({ from, to, a: near, b: far_, thick }, s) => {
      const o = joint(from), put = (p: Place): Place => [o[0] + p[0], o[1] + p[1], o[2] + p[2]], a = near ? put(near) : o, b = to ? joint(to) : put(far_!);
      this.rods.set([...a, ...b], s * 6);
      const own = this.rodBones[s * 2] = names.indexOf(from), other = this.rodBones[s * 2 + 1] = to ? names.indexOf(to) : own;
      if (thick) { this.thick.fill(thick, s * STATIONS, (s + 1) * STATIONS); return; }
      // (a boot's shaft goes with the foot, and is round the shin)
      const also = s % PARTS === 1 ? other : own;
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, len2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, found: number[][] = Array.from({ length: STATIONS }, () => []);
      for (const q of legs) for (let i = 0; i < q.n; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (q.bone[i * 4 + k] === own || q.bone[i * 4 + k] === also) w += q.wgt[i * 4 + k]!;
        if (w < 110) continue;
        const x = q.pos[i * 3]! - a[0], y = q.pos[i * 3 + 1]! - a[1], z = q.pos[i * 3 + 2]! - a[2], t = (x * d[0] + y * d[1] + z * d[2]) / len2;
        if (t < -0.02 || t > 1) continue;
        found[Math.min(STATIONS - 1, Math.max(0, Math.round(t * (STATIONS - 1))))]!.push(Math.hypot(x - d[0] * t, y - d[1] * t, z - d[2] * t));
      }
      for (let k = 0; k < STATIONS; k++) {
        const f = found[k]!.sort((p, q) => p - q), known = f.length > 3 ? f[Math.floor(f.length * 0.97)]! : also === own ? 0.085 : 0.055;
        this.thick[s * STATIONS + k] = Math.min(known, also === own ? 0.13 : k === STATIONS - 1 ? 0.06 : 0.1);
      }
    });
    // (round the hips a robe is cut closer than that: there, as near as it's cut)
    for (let i = 0; i < n; i++) {
      const y = P[i * 3 + 1]!;
      let room = GAP + 0.002;
      for (let s = 0; s < LEGS.length; s += PARTS) {
        const o = s * 6, J = this.rods, ax = J[o]!, ay = J[o + 1]!, az = J[o + 2]!, dx = J[o + 3]! - ax, dy = J[o + 4]! - ay, dz = J[o + 5]! - az;
        const px = P[i * 3]! - ax, py = P[i * 3 + 1]! - ay, pz = P[i * 3 + 2]! - az, t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)));
        room = Math.min(room, Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - this.thickAt(s, t));
      }
      this.gap[i] = GAP + (Math.max(-0.04, room - 0.002) - GAP) * smooth(hip - 0.2, hip - 0.05, y);
    }
  }

  thickAt(s: number, t: number): number {
    const x = t * (STATIONS - 1), k = Math.min(STATIONS - 2, x | 0), f = x - k, o = s * STATIONS + k;
    return this.thick[o]! * (1 - f) + this.thick[o + 1]! * f;
  }

  /**
   * Where a point of the robe's mesh is on the net: `at` gets how far round and down (0 … 1) and how much
   * of it the net carries, `off` how far it lies from the net there (round, out, down), `face` its normal
   * told the same way. False for points above the net.
   */
  hang(x: number, y: number, z: number, nx: number, ny: number, nz: number, at: Float32Array, off: Float32Array, face: Float32Array): boolean {
    if (y >= this.top) return false;
    const { cols, rows } = this;
    let a = Math.atan2(z, x) / (Math.PI * 2);
    a -= Math.floor(a);
    const v = Math.min(1, (this.top - y) / (this.top - this.hem));
    on(this.rest, this.face, cols, rows, a, v, HERE);
    const [px, py, pz, tx, ty, tz, ox, oy, oz, bx, by, bz] = HERE;
    const dx = x - px!, dy = y - py!, dz = z - pz!;
    at[0] = a;
    at[1] = v;
    at[2] = smooth(0, 0.09, this.top - y);
    off[0] = dx * tx! + dy * ty! + dz * tz!;
    off[1] = dx * ox! + dy * oy! + dz * oz!;
    off[2] = dx * bx! + dy * by! + dz * bz!;
    // (folds pressed in deeper than the net keeps off the legs would be pressed into them)
    if (y < this.top - 0.12) off[1] = Math.max(off[1], -0.006);
    face[0] = nx * tx! + ny * ty! + nz * tz!;
    face[1] = nx * ox! + ny * oy! + nz * oz!;
    face[2] = nx * bx! + ny * by! + nz * bz!;
    return true;
  }
}

/** how far round a robe it is at a height, along every fold */
function girthAt({ pos, triangles }: Points, y: number): number {
  if (!triangles) return 0;
  let sum = 0;
  for (let i = 0; i < triangles.length; i += 3) {
    let x0 = 0, z0 = 0, hits = 0;
    for (let k = 0; k < 3; k++) {
      const a = triangles[i + k]! * 3, b = triangles[i + ((k + 1) % 3)]! * 3, ya = pos[a + 1]!, yb = pos[b + 1]!;
      if (ya < y === yb < y) continue;
      const t = (y - ya) / (yb - ya), x = pos[a]! + (pos[b]! - pos[a]!) * t, z = pos[a + 2]! + (pos[b + 2]! - pos[a + 2]!) * t;
      if (hits++) sum += Math.hypot(x - x0, z - z0);
      else { x0 = x; z0 = z; }
    }
  }
  return sum;
}

/** which way the net faces at each of its points */
export function facesOf(p: Float32Array, cols: number, rows: number, out: Float32Array): void {
  for (let r = 0; r < rows; r++) {
    const up = (r ? r - 1 : r) * cols, dn = (r < rows - 1 ? r + 1 : r) * cols;
    for (let c = 0; c < cols; c++) {
      const l = (r * cols + (c ? c - 1 : cols - 1)) * 3, n = (r * cols + (c < cols - 1 ? c + 1 : 0)) * 3, u = (up + c) * 3, d = (dn + c) * 3;
      const tx = p[n]! - p[l]!, ty = p[n + 1]! - p[l + 1]!, tz = p[n + 2]! - p[l + 2]!;
      const dx = p[d]! - p[u]!, dy = p[d + 1]! - p[u + 1]!, dz = p[d + 2]! - p[u + 2]!;
      const x = ty * dz - tz * dy, y = tz * dx - tx * dz, z = tx * dy - ty * dx, len = Math.hypot(x, y, z) || 1, o = (r * cols + c) * 3;
      out[o] = x / len;
      out[o + 1] = y / len;
      out[o + 2] = z / len;
    }
  }
}

const HERE = new Float32Array(12);
/** the net at a place on it: where that is, then which way is round, out and down (as the shader works it out) */
export function on(p: ArrayLike<number>, face: ArrayLike<number>, cols: number, rows: number, u: number, v: number, out: Float32Array): void {
  const gu = u * cols, gv = v * (rows - 1), c = Math.min(cols - 1, Math.floor(gu)), r = Math.min(rows - 2, Math.floor(gv)), fu = gu - c, fv = gv - r;
  const c1 = (c + 1) % cols, A = (r * cols + c) * 3, B = (r * cols + c1) * 3, C = A + cols * 3, D = B + cols * 3;
  let tx = 0, ty = 0, tz = 0, ox = 0, oy = 0, oz = 0;
  const g = (k: number) => {
    const top = p[A + k]! + (p[B + k]! - p[A + k]!) * fu, low = p[C + k]! + (p[D + k]! - p[C + k]!) * fu;
    out[k] = top + (low - top) * fv;
    const nt = face[A + k]! + (face[B + k]! - face[A + k]!) * fu, nl = face[C + k]! + (face[D + k]! - face[C + k]!) * fu;
    return [(p[B + k]! - p[A + k]!) * (1 - fv) + (p[D + k]! - p[C + k]!) * fv, nt + (nl - nt) * fv] as const;
  };
  [tx, ox] = g(0); [ty, oy] = g(1); [tz, oz] = g(2);
  let len = Math.hypot(ox, oy, oz) || 1;
  ox /= len; oy /= len; oz /= len;
  const k = tx * ox + ty * oy + tz * oz;
  tx -= k * ox; ty -= k * oy; tz -= k * oz;
  len = Math.hypot(tx, ty, tz) || 1;
  tx /= len; ty /= len; tz /= len;
  out[3] = tx; out[4] = ty; out[5] = tz;
  out[6] = ox; out[7] = oy; out[8] = oz;
  out[9] = oy * tz - oz * ty; out[10] = oz * tx - ox * tz; out[11] = ox * ty - oy * tx;
}

/** how far round a robe is at the ankles at least, m: a stride and the legs' own width, there and back */
const STRIDE = 1.55;
/** gravity; how much of the air's push a robe feels at the front and in the lee of the body; what a square metre of the cloth weighs, kg */
const G = 9.81, AIR_FRONT = 0.3, AIR_LEE = 0.1, WEIGHT = 0.17;
/** how strongly it keeps from crumpling, round and down, a step */
const STIFF_ROUND = 0.12, STIFF_DOWN = 0.1;
/** a step of the simulation at most, s */
const STEP = 1 / 240;

/** One robe moving. */
export class Cloak {
  /** the air's own movement, m/s: a light breeze off the Gulf, for everyone */
  static readonly air = new THREE.Vector3(0.7, 0, 0.45);
  /** the net as the shader reads it: places, then the ways it faces; a column more than it has, so that it goes round */
  readonly picture: THREE.DataTexture;
  private readonly out: Float32Array;
  /** the net now, a step ago, and how fast it moves; all measured from where the person stands */
  readonly p: Float32Array;
  private readonly q: Float32Array;
  private readonly v: Float32Array;
  private readonly face: Float32Array;
  /** where the robe would be if it bent with the bones: now and at the last frame */
  private readonly aim: Float32Array;
  private readonly aimWas: Float32Array;
  /** the legs' joints, and each row's middle, left and front: the same */
  private readonly legs = new Float32Array(LEGS.length * 6);
  private readonly legsWas = new Float32Array(LEGS.length * 6);
  private readonly legsNow = new Float32Array(LEGS.length * 6);
  private readonly ways = new Float32Array(LEGS.length * 6);
  private readonly rowsAt: Float32Array;
  private readonly rowsWas: Float32Array;
  private readonly rowsNow: Float32Array;
  private readonly stood = new THREE.Vector3();
  private readonly speed = new THREE.Vector3();
  private started = false;
  private seat = 0;
  private clock = 0;
  private turn = false;

  /** `quick`: half as many steps, for people in the street */
  constructor(readonly drape: Drape, private readonly quick = false) {
    const n = drape.n * 3;
    this.p = new Float32Array(n); this.q = new Float32Array(n); this.v = new Float32Array(n); this.face = new Float32Array(n);
    this.aim = new Float32Array(n); this.aimWas = new Float32Array(n);
    this.rowsAt = new Float32Array(drape.rows * 9); this.rowsWas = new Float32Array(drape.rows * 9); this.rowsNow = new Float32Array(drape.rows * 9);
    const w = drape.cols + 1;
    this.out = new Float32Array(w * drape.rows * 2 * 4);
    this.picture = new THREE.DataTexture(this.out, w, drape.rows * 2, THREE.RGBAFormat, THREE.FloatType);
  }

  dispose(): void {
    this.picture.dispose();
  }

  /** start again from the pose, at rest (they were moved, or haven't been seen for a while) */
  restart(): void {
    this.started = false;
  }

  /**
   * On by dt seconds, to the pose the bones are in now. `mesh`: what it's drawn with (its matrix says where
   * the picture's numbers are measured from); `stand`: where the person is; `size`: how big they are.
   */
  step(mesh: THREE.SkinnedMesh, stand: THREE.Matrix4, size: number, dt: number): void {
    const sk = mesh.skeleton, S = stand.elements, sx = S[12]!, sy = S[13]!, sz = S[14]!;
    const mx = sx - this.stood.x, my = sy - this.stood.y, mz = sz - this.stood.z, moved = Math.hypot(mx, my, mz);
    if (moved > 2.5 || dt > 0.4) this.started = false;
    this.stood.set(sx, sy, sz);
    if (this.started) { this.aimWas.set(this.aim); this.legsWas.set(this.legs); this.rowsWas.set(this.rowsAt); }
    this.pose(sk, sx, sy, sz);
    if (!this.started) {
      this.started = true;
      this.p.set(this.aim);
      this.v.fill(0);
      this.speed.set(0, 0, 0);
      this.aimWas.set(this.aim); this.legsWas.set(this.legs); this.rowsWas.set(this.rowsAt);
      facesOf(this.p, this.drape.cols, this.drape.rows, this.face);
      for (let i = 0; i < 40; i++) this.go(1 / 120, 1, size);
      this.v.fill(0);
    } else if (dt > 0) {
      const t = Math.min(dt, 0.1), steps = Math.max(1, Math.ceil(t / (this.quick ? STEP * 2 : STEP) - 0.01)), h = t / steps;
      // the ground they cover: the net stays where it is in the world, unless they're carried (a car, a boat, a lift)
      // (a frame longer than that, a stutter: only the last of it is worked out, and they're carried through the rest of it,
      // pose and all. The whole way at once, a jump's or a sprint's, left the skirt behind and a leg out of it)
      const part = t / dt, rest = 1 - part;
      const ux = mx / dt, uy = my / dt, uz = mz / dt, fast = Math.hypot(ux, uy, uz), with_ = smooth(7, 10, fast);
      const cx = ux * with_, cy = uy * with_, cz = uz * with_, sp = this.speed;
      const p = this.p, v = this.v, gx = cx - sp.x, gy = cy - sp.y, gz = cz - sp.z;
      sp.set(cx, cy, cz);
      for (let i = 0; i < p.length; i += 3) {
        p[i]! -= (mx - cx * dt) * part; p[i + 1]! -= (my - cy * dt) * part; p[i + 2]! -= (mz - cz * dt) * part;
        v[i]! -= gx; v[i + 1]! -= gy; v[i + 2]! -= gz;
      }
      if (rest > 0) for (const [was, now] of [[this.aimWas, this.aim], [this.legsWas, this.legs], [this.rowsWas, this.rowsAt]] as const) for (let i = 0; i < was.length; i++) was[i]! += (now[i]! - was[i]!) * rest;
      // (and so with where everything was a frame ago)
      for (const a of [this.aimWas, this.legsWas]) for (let i = 0; i < a.length; i += 3) { a[i]! -= (mx - cx * dt) * part; a[i + 1]! -= (my - cy * dt) * part; a[i + 2]! -= (mz - cz * dt) * part; }
      for (let i = 0; i < this.rowsWas.length; i += 9) { this.rowsWas[i]! -= (mx - cx * dt) * part; this.rowsWas[i + 1]! -= (my - cy * dt) * part; this.rowsWas[i + 2]! -= (mz - cz * dt) * part; }
      this.clock += t;
      for (let i = 1; i <= steps; i++) this.go(h, i / steps, size);
    }
    facesOf(this.p, this.drape.cols, this.drape.rows, this.face);
    this.write(mesh.matrixWorld, sx, sy, sz);
  }

  /** where the bones put everything, from where the person stands */
  private pose(sk: THREE.Skeleton, sx: number, sy: number, sz: number): void {
    const { drape, aim, legs, rowsAt } = this, D = drape, rest = D.rest;
    // (only the few bones the net follows)
    const used = MATS;
    used.clear();
    const mat = (b: number) => {
      let m = used.get(b);
      if (!m) used.set(b, m = (POOL[used.size] ??= new THREE.Matrix4()).multiplyMatrices(sk.bones[b]!.matrixWorld, sk.boneInverses[b]!));
      return m.elements;
    };
    for (let i = 0; i < D.n; i++) {
      const x = rest[i * 3]!, y = rest[i * 3 + 1]!, z = rest[i * 3 + 2]!;
      let ax = 0, ay = 0, az = 0;
      for (let k = 0; k < 4; k++) {
        const w = D.wgt[i * 4 + k]!;
        if (!w) continue;
        const e = mat(D.bone[i * 4 + k]!);
        ax += w * (e[0]! * x + e[4]! * y + e[8]! * z + e[12]! - sx);
        ay += w * (e[1]! * x + e[5]! * y + e[9]! * z + e[13]! - sy);
        az += w * (e[2]! * x + e[6]! * y + e[10]! * z + e[14]! - sz);
      }
      aim[i * 3] = ax; aim[i * 3 + 1] = ay; aim[i * 3 + 2] = az;
    }
    for (let i = 0; i < LEGS.length * 2; i++) {
      const o = (i >> 1) * 6 + (i & 1) * 3, e = mat(D.rodBones[i]!), x = D.rods[o]!, y = D.rods[o + 1]!, z = D.rods[o + 2]!;
      // (a joint is where its bone is, however the bones between have been stretched)
      const b = LEGS[i >> 1]!.to ? sk.bones[D.rodBones[i]!]!.matrixWorld.elements : null;
      legs[o] = (b ? b[12]! : e[0]! * x + e[4]! * y + e[8]! * z + e[12]!) - sx;
      legs[o + 1] = (b ? b[13]! : e[1]! * x + e[5]! * y + e[9]! * z + e[13]!) - sy;
      legs[o + 2] = (b ? b[14]! : e[2]! * x + e[6]! * y + e[10]! * z + e[14]!) - sz;
    }
    // the rows' middles go down between the two legs, and each row faces across that
    const pe = mat(D.pelvis), L = legs;
    const mid = (o: number) => (L[o]! + L[ROD + o]!) / 2, hx = mid(0), hy = mid(1), hz = mid(2);
    const kx = mid(3), ky = mid(4), kz = mid(5);
    const fx = mid(9), fy = mid(10), fz = mid(11);
    const J = D.rods, hipY = J[1]!, kneeY = J[4]!, footY = J[10]!;
    const down = (o: number, r: number) => {
      // (the two legs' ways, together)
      let x = 0, y = 0, z = 0;
      for (const s of [o, o + ROD]) { const a = L[s + 3]! - L[s]!, b = L[s + 4]! - L[s + 1]!, c = L[s + 5]! - L[s + 2]!, l = Math.hypot(a, b, c) || 1; x += a / l; y += b / l; z += c / l; }
      WAY[r] = x / 2; WAY[r + 1] = y / 2; WAY[r + 2] = z / 2;
    };
    down(0, 0);
    down(6, 3);
    const pl = Math.hypot(pe[0]!, pe[1]!, pe[2]!) || 1, xx = pe[0]! / pl, xy = pe[1]! / pl, xz = pe[2]! / pl, pd = Math.hypot(pe[4]!, pe[5]!, pe[6]!) || 1;
    for (let r = 0; r < D.rows; r++) {
      const y = D.top + ((D.hem - D.top) * r) / (D.rows - 1), o = r * 9;
      const up = smooth(hipY - 0.16, D.top, y), low = smooth(kneeY + 0.14, kneeY - 0.14, y);
      let ax = -pe[4]! / pd * up + (1 - up) * (WAY[0]! * (1 - low) + WAY[3]! * low);
      let ay = -pe[5]! / pd * up + (1 - up) * (WAY[1]! * (1 - low) + WAY[4]! * low);
      let az = -pe[6]! / pd * up + (1 - up) * (WAY[2]! * (1 - low) + WAY[5]! * low);
      let l = Math.hypot(ax, ay, az) || 1;
      ax /= l; ay /= l; az /= l;
      // front = down x left, and left again square to both
      let zx = ay * xz - az * xy, zy = az * xx - ax * xz, zz = ax * xy - ay * xx;
      l = Math.hypot(zx, zy, zz) || 1;
      zx /= l; zy /= l; zz /= l;
      const t = y > kneeY ? (hipY - y) / (hipY - kneeY) : (kneeY - y) / (kneeY - footY);
      const [ox, oy, oz, ex, ey, ez] = y > kneeY ? [hx, hy, hz, kx, ky, kz] : [kx, ky, kz, fx, fy, fz];
      rowsAt[o] = ox + (ex - ox) * t; rowsAt[o + 1] = oy + (ey - oy) * t; rowsAt[o + 2] = oz + (ez - oz) * t;
      rowsAt[o + 3] = zy * az - zz * ay; rowsAt[o + 4] = zz * ax - zx * az; rowsAt[o + 5] = zx * ay - zy * ax;
      rowsAt[o + 6] = zx; rowsAt[o + 7] = zy; rowsAt[o + 8] = zz;
    }
    // sitting (both thighs well forward): the seat isn't known here, so the robe lies as the legs do
    const level = (s: number) => 1 - Math.abs(L[s + 4]! - L[s + 1]!) / (Math.hypot(L[s + 3]! - L[s]!, L[s + 4]! - L[s + 1]!, L[s + 5]! - L[s + 2]!) || 1);
    this.seat = smooth(0.35, 0.65, Math.min(level(0), level(ROD)));
  }

  /** keep the cloth off the legs, and off the ground */
  private clear(size: number, floor: number): void {
    const { drape: D, p, q, legsNow, rowsNow, ways } = this, { cols, rows, across, round, gap, thick } = D, knee = D.rods[4]!;
    // each part's own left and front: a calf thrown up behind faces the sky, and cloth on the back of it lies on top
    // (a foot goes by its shin)
    for (let s = 0; s < LEGS.length; s++) {
      const j = (s % PARTS < 2 ? s : s - (s % PARTS) + 1) * 6, v = s * 6, lx = rowsNow[3]!, ly = rowsNow[4]!, lz = rowsNow[5]!;
      let dx = legsNow[j + 3]! - legsNow[j]!, dy = legsNow[j + 4]! - legsNow[j + 1]!, dz = legsNow[j + 5]! - legsNow[j + 2]!, l = Math.hypot(dx, dy, dz) || 1;
      dx /= l; dy /= l; dz /= l;
      const by = lx * dx + ly * dy + lz * dz;
      let ax = lx - dx * by, ay = ly - dy * by, az = lz - dz * by;
      l = Math.hypot(ax, ay, az) || 1;
      ax /= l; ay /= l; az /= l;
      ways[v] = ax; ways[v + 1] = ay; ways[v + 2] = az;
      ways[v + 3] = dy * az - dz * ay; ways[v + 4] = dz * ax - dx * az; ways[v + 5] = dx * ay - dy * ax;
    }
    for (let r = 1; r < rows; r++) {
      const o = r * 9, y = D.top + ((D.hem - D.top) * r) / (rows - 1);
      // (a thigh pushes all of it: a heel flings the hem up as high as that)
      const mask = 1 | (y < 0.72 ? 2 : 0) | (y < 0.45 ? 12 : 0);
      for (let col = 0; col < cols; col++) {
        const i = r * cols + col, w = i * 3, cx = round[col * 2]!, cz = round[col * 2 + 1]!;
        const nx = rowsNow[o + 3]! * cx + rowsNow[o + 6]! * cz, ny = rowsNow[o + 4]! * cx + rowsNow[o + 7]! * cz, nz = rowsNow[o + 5]! * cx + rowsNow[o + 8]! * cz;
        let x = p[w]!, yy = p[w + 1]!, z = p[w + 2]!;
        const wasX = x, wasY = yy, wasZ = z, wide = across[i]! * size * 0.6;
        // (front stays front and back stays back)
        const in_ = (x - rowsNow[o]!) * nx + (yy - rowsNow[o + 1]!) * ny + (z - rowsNow[o + 2]!) * nz - 0.02;
        if (in_ < 0) { x -= in_ * nx; yy -= in_ * ny; z -= in_ * nz; }
        for (let s = 0; s < LEGS.length; s++) {
          const part = s % PARTS;
          if (!(mask & (1 << part)) || (part === 2 && cz > 0.3) || (part === 3 && cz < -0.3)) continue;
          const j = s * 6, ax = legsNow[j]!, ay = legsNow[j + 1]!, az = legsNow[j + 2]!, dx = legsNow[j + 3]! - ax, dy = legsNow[j + 4]! - ay, dz = legsNow[j + 5]! - az;
          const len2 = dx * dx + dy * dy + dz * dz;
          // (a shin goes on down to the ground, with no rounded end to slip off: a hem that fell past the ankle
          // would go back under the foot)
          const end = part === 1 ? 1 + (0.115 * size) / Math.sqrt(len2) : 1;
          let t = ((x - ax) * dx + (yy - ay) * dy + (z - az) * dz) / len2;
          t = t < 0 ? 0 : t > end ? end : t;
          const g = Math.min(t, 1) * (STATIONS - 1), at = g >= STATIONS - 1 ? STATIONS - 2 : g | 0, u = s * STATIONS + at;
          const R = (thick[u]! + (thick[u + 1]! - thick[u]!) * (g - at)) * size + gap[i]!;
          // out from this part of the leg, for cloth on this side of it, and along the ring there
          const v = s * 6, ux = ways[v]! * cx + ways[v + 3]! * cz, uy = ways[v + 1]! * cx + ways[v + 4]! * cz, uz = ways[v + 2]! * cx + ways[v + 5]! * cz;
          const ax_ = ways[v + 3]! * cx - ways[v]! * cz, ay_ = ways[v + 4]! * cx - ways[v + 1]! * cz, az_ = ways[v + 5]! * cx - ways[v + 2]! * cz;
          const ex = x - ax - dx * t, ey = yy - ay - dy * t, ez = z - az - dz * t, en = ex * ux + ey * uy + ez * uz;
          // how far along the ring from the leg's middle; a leg counts as wider that way than it is, by half
          // a thread, so that two columns or more lie on it, and it can't come out between them
          const l = ex * ax_ + ey * ay_ + ez * az_, l2 = (l * R / (R + wide)) ** 2;
          if (l2 >= R * R) continue;
          const ox = ex - l * ax_, oy = ey - l * ay_, oz = ez - l * az_, m2 = ox * ox + oy * oy + oz * oz;
          if (en > 0) {
            if (m2 + l2 >= R * R || m2 < 1e-10) continue;
            // off the leg, but not sideways round it: two points that slid apart would let it out too
            const by = Math.sqrt((R * R - l2) / m2) - 1;
            x += ox * by; yy += oy * by; z += oz * by;
          } else if (part < 3) {
            // through the leg: back out on its own side, straight off the leg (not down it: a stride too long
            // for the robe draws its hem up the shin, and it mustn't slip under the foot instead); an instep only
            // holds up what lies on it
            const slip = (ux * dx + uy * dy + uz * dz) / len2, mx = ux - dx * slip, my = uy - dy * slip, mz = uz - dz * slip, m = Math.hypot(mx, my, mz);
            if (m < 0.2) continue;
            const em = (ex * mx + ey * my + ez * mz) / m, side2 = m2 - em * em + l2;
            // (the front of the thigh, over a calf thrown up behind, isn't through that calf)
            if (part === 1 && y > knee && em < -R - 0.05) continue;
            // (nor is the skirt below the knee through the raised thigh it hangs from: that lifted all of it, down to the hem,
            // into a lump on top of the knee. The thread or so just below still is: a knee swung up fast takes that with it)
            if (part === 0 && y < knee - 0.06 && em < -R * 0.3) continue;
            if (side2 < R * R) { const by = Math.min(0.2, Math.sqrt(R * R - side2) - em) / m; x += mx * by; yy += my * by; z += mz * by; }
          }
        }
        if (yy < floor) yy = floor;
        const bx = x - wasX, by = yy - wasY, bz = z - wasZ;
        if (bx || by || bz) {
          p[w] = x; p[w + 1] = yy; p[w + 2] = z;
          // it's moved aside, not thrown; and cloth against a leg doesn't slide freely
          q[w]! += bx * 0.85; q[w + 1]! += by * 0.85; q[w + 2]! += bz * 0.85;
        }
      }
    }
  }

  /** one small step; `k`: how far through the frame it ends */
  private go(h: number, k: number, size: number): void {
    const { drape: D, p, q, v, face, aim, aimWas, legs, legsWas, legsNow, rowsAt, rowsWas, rowsNow } = this;
    const { cols, rows, n } = D;
    for (let i = 0; i < legs.length; i++) legsNow[i] = legsWas[i]! + (legs[i]! - legsWas[i]!) * k;
    for (let i = 0; i < rowsAt.length; i++) rowsNow[i] = rowsWas[i]! + (rowsAt[i]! - rowsWas[i]!) * k;
    // nothing hangs below the ground they're on: under the soles, or the knees and hips of someone who's down
    let floor = Infinity;
    for (let o = 0; o < legsNow.length; o += ROD) floor = Math.min(floor, legsNow[o + 13]! - 0.041, legsNow[o + 16]! - 0.039, legsNow[o + 4]! - 0.07 * size, legsNow[o + 1]! - 0.1 * size);
    floor += 0.012;

    // the air: a breeze that comes and goes
    const c = this.clock, gust = 0.75 + 0.45 * Math.sin(c * 0.9 + 1.3) * Math.sin(c * 0.37) + 0.2 * Math.sin(c * 2.3);
    const wx = Cloak.air.x * gust, wz = Cloak.air.z * gust;
    const slow = Math.exp(-0.9 * h), push = (0.5 * 1.2 * h) / WEIGHT, still = this.seat;
    for (let r = 0; r < rows; r++) {
      const hold = r === 0 ? 1 : r === 1 ? 0.35 : 0;
      for (let col = 0; col < cols; col++) {
        const i = (r * cols + col) * 3;
        q[i] = p[i]!; q[i + 1] = p[i + 1]!; q[i + 2] = p[i + 2]!;
        if (hold === 1) {
          p[i] = aimWas[i]! + (aim[i]! - aimWas[i]!) * k; p[i + 1] = aimWas[i + 1]! + (aim[i + 1]! - aimWas[i + 1]!) * k; p[i + 2] = aimWas[i + 2]! + (aim[i + 2]! - aimWas[i + 2]!) * k;
          continue;
        }
        let vx = v[i]! * slow, vy = (v[i + 1]! - G * h * (1 - still)) * slow, vz = v[i + 2]! * slow;
        // the air presses on cloth it meets face on
        const rx = wx - vx, ry = -vy, rz = wz - vz, nx = face[i]!, ny = face[i + 1]!, nz = face[i + 2]!, on_ = rx * nx + ry * ny + rz * nz;
        const a = Math.min(0.5, push * (on_ < 0 ? AIR_FRONT : AIR_LEE) * Math.hypot(rx, ry, rz)) * on_;
        vx += a * nx; vy += a * ny; vz += a * nz;
        p[i]! += vx * h; p[i + 1]! += vy * h; p[i + 2]! += vz * h;
        const pull = hold + still * 0.12;
        if (pull) for (let x = 0; x < 3; x++) p[i + x]! += (aimWas[i + x]! + (aim[i + x]! - aimWas[i + x]!) * k - p[i + x]!) * pull;
      }
    }

    // the threads: hard to stretch, easy to fold
    const { down, across, slantA, slantB, bendDown, bendAcross, fall } = D;
    // (round one way, then the other: a pull is passed on the way it's worked through)
    const back = (this.turn = !this.turn);
    for (let r = 1; r < rows; r++) {
      const row = r * cols;
      for (let q = 0; q < cols; q++) {
        const col = back ? cols - 1 - q : q, i = row + col, e = row + (col + 1 < cols ? col + 1 : 0);
        {
          thread(p, i, i - cols, down[i]! * size, r === 1 ? 1 : 0.5, r === 1 ? 0 : 0.5, 1, 0.35);
          thread(p, i, e - cols, slantA[i]! * size, r === 1 ? 1 : 0.5, r === 1 ? 0 : 0.5, 0.16, 0.04);
          thread(p, e, i - cols, slantB[i]! * size, r === 1 ? 1 : 0.5, r === 1 ? 0 : 0.5, 0.16, 0.04);
          ringThread(p, i, e, across[i]! * size, 0.3);
          const f = row + ((col + 2) % cols);
          thread(p, i, f, bendAcross[i]! * size, 0.5, 0.5, 0, 0.05);
          if (r > 1) thread(p, i, i - 2 * cols, bendDown[i]! * size, r === 2 ? 1 : 0.5, r === 2 ? 0 : 0.5, 0, 0.07);
          // (no further from the hips than the cloth is long)
          const t = col * 3, w = i * 3, dx = p[w]! - p[t]!, dy = p[w + 1]! - p[t + 1]!, dz = p[w + 2]! - p[t + 2]!, d2 = dx * dx + dy * dy + dz * dz, most = fall[i]! * size * 1.01;
          if (d2 > most * most) { const s = most / Math.sqrt(d2) - 1; p[w]! += dx * s; p[w + 1]! += dy * s; p[w + 2]! += dz * s; }
        }
      }
    }

    // (a stride pulls a robe tight round the shins: once more there, the other way)
    for (let r = rows >> 1; r < rows; r++) for (let q = 0; q < cols; q++) { const col = back ? q : cols - 1 - q, i = r * cols + col; ringThread(p, i, r * cols + (col + 1 < cols ? col + 1 : 0), across[i]! * size, 0); }

    // cloth doesn't crumple point by point: each is drawn towards the line of its neighbours, round and down
    const { curve } = D;
    for (let r = 1; r < rows; r++) {
      const row = r * cols, last = r === rows - 1;
      for (let col = 0; col < cols; col++) {
        const i = row + col, w = i * 3, l = (row + (col ? col - 1 : cols - 1)) * 3, m = (row + (col + 1 < cols ? col + 1 : 0)) * 3, u = w - cols * 3, d = last ? w : w + cols * 3, c1 = curve[i]! * size;
        for (let k = 0; k < 3; k++) {
          const x = p[w + k]!;
          p[w + k] = x + ((p[l + k]! + p[m + k]!) / 2 + face[w + k]! * c1 - x) * STIFF_ROUND + (last ? 0 : ((p[u + k]! + p[d + k]!) / 2 - x) * STIFF_DOWN);
        }
      }
    }

    // it can gather, but not fold up over itself: each ring stays below the one above, the way the legs go there. Below
    // the knees too (less: a heel lifts it level): turned up there, it's a cuff, as stiff as a tube, that stands up to
    // the hips and never falls again
    for (let r = 1; r < rows; r++) {
      const least = 0.45 - 0.25 * smooth(0.5, 0.3, D.top + ((D.hem - D.top) * r) / (rows - 1));
      const o = r * 9, ax = rowsNow[o + 4]! * rowsNow[o + 8]! - rowsNow[o + 5]! * rowsNow[o + 7]!, ay = rowsNow[o + 5]! * rowsNow[o + 6]! - rowsNow[o + 3]! * rowsNow[o + 8]!, az = rowsNow[o + 3]! * rowsNow[o + 7]! - rowsNow[o + 4]! * rowsNow[o + 6]!;
      for (let col = 0; col < cols; col++) {
        const w = (r * cols + col) * 3, u = w - cols * 3, short = down[r * cols + col]! * size * least - (p[w]! - p[u]!) * ax - (p[w + 1]! - p[u + 1]!) * ay - (p[w + 2]! - p[u + 2]!) * az;
        if (short > 0) { p[w]! += ax * short; p[w + 1]! += ay * short; p[w + 2]! += az * short; q[w]! += ax * short * 0.8; q[w + 1]! += ay * short * 0.8; q[w + 2]! += az * short * 0.8; }
      }
    }

    // the legs; then (up close) round once more, for what they pushed aside draws the rest along, and the legs again
    this.clear(size, floor);
    if (!this.quick) {
      for (let r = rows >> 1; r < rows; r++) for (let q = 0; q < cols; q++) { const col = back ? cols - 1 - q : q, i = r * cols + col; ringThread(p, i, r * cols + (col + 1 < cols ? col + 1 : 0), across[i]! * size, 0); }
      this.clear(size, floor);
    }
    const inv = 1 / h;
    for (let i = cols * 3; i < n * 3; i += 3) {
      let vx = (p[i]! - q[i]!) * inv, vy = (p[i + 1]! - q[i + 1]!) * inv, vz = (p[i + 2]! - q[i + 2]!) * inv;
      const s = Math.hypot(vx, vy, vz);
      if (s > 9) { const l = 9 / s; vx *= l; vy *= l; vz *= l; }
      v[i] = vx; v[i + 1] = vy; v[i + 2] = vz;
    }
    for (let i = 0; i < cols * 3; i++) v[i] = (p[i]! - q[i]!) * inv;
  }

  /** into the picture, measured as the mesh's own points are */
  private write(world: THREE.Matrix4, sx: number, sy: number, sz: number): void {
    const { cols, rows } = this.drape, { p, face, out } = this, e = BACK.copy(world).invert().elements, w = cols + 1, half = w * rows * 4;
    const tx = e[0]! * sx + e[4]! * sy + e[8]! * sz + e[12]!, ty = e[1]! * sx + e[5]! * sy + e[9]! * sz + e[13]!, tz = e[2]! * sx + e[6]! * sy + e[10]! * sz + e[14]!;
    for (let r = 0; r < rows; r++) for (let c = 0; c <= cols; c++) {
      const i = (r * cols + (c === cols ? 0 : c)) * 3, o = (r * w + c) * 4;
      const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!, a = face[i]!, b = face[i + 1]!, d = face[i + 2]!;
      out[o] = e[0]! * x + e[4]! * y + e[8]! * z + tx; out[o + 1] = e[1]! * x + e[5]! * y + e[9]! * z + ty; out[o + 2] = e[2]! * x + e[6]! * y + e[10]! * z + tz;
      out[half + o] = e[0]! * a + e[4]! * b + e[8]! * d; out[half + o + 1] = e[1]! * a + e[5]! * b + e[9]! * d; out[half + o + 2] = e[2]! * a + e[6]! * b + e[10]! * d;
    }
    this.picture.needsUpdate = true;
  }
}

const MATS = new Map<number, THREE.Matrix4>(), POOL: THREE.Matrix4[] = [], BACK = new THREE.Matrix4(), WAY = new Float32Array(6);

/** how much further round a robe goes when it's pulled hard, before it pulls back as hard */
const GIVE = 1.3;
/** the thread from one point to the next one round: it gives a little (a sprint's strides are longer than a robe is wide) */
function ringThread(p: Float32Array, i: number, j: number, rest: number, push: number): void {
  const a = i * 3, b = j * 3, dx = p[b]! - p[a]!, dy = p[b + 1]! - p[a + 1]!, dz = p[b + 2]! - p[a + 2]!, l = Math.hypot(dx, dy, dz);
  if (l < 1e-6) return;
  const off = l > rest * GIVE ? l - rest * GIVE + rest * (GIVE - 1) * 0.35 : l > rest ? (l - rest) * 0.35 : (l - rest) * push, k = off / l / 2;
  p[a]! += dx * k; p[a + 1]! += dy * k; p[a + 2]! += dz * k;
  p[b]! -= dx * k; p[b + 1]! -= dy * k; p[b + 2]! -= dz * k;
}

/** Two points a thread joins: brought towards its length, `long` of the way if it's stretched, `short` if it's slack. */
function thread(p: Float32Array, i: number, j: number, len: number, wi: number, wj: number, long: number, short: number): void {
  const a = i * 3, b = j * 3, x = p[b]! - p[a]!, y = p[b + 1]! - p[a + 1]!, z = p[b + 2]! - p[a + 2]!, d2 = x * x + y * y + z * z;
  const k = d2 > len * len ? long : short;
  if (!k || d2 < 1e-12) return;
  const s = (1 - len / Math.sqrt(d2)) * k;
  p[a]! += x * s * wi; p[a + 1]! += y * s * wi; p[a + 2]! += z * s * wi;
  p[b]! -= x * s * wj; p[b + 1]! -= y * s * wj; p[b + 2]! -= z * s * wj;
}
