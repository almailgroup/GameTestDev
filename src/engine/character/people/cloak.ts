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
export const HUNG: ReadonlySet<string> = new Set(["dishdasha", "abaya", "abaya_wide", "abaya_open", "abaya_ras", "bisht", "cardigan_f", "dress_f", "dress_f_shirt", "skirt_f", "kameez_m", "kameez_f", "kurta_m", "lungi_m"]);

/**
 * The parts of the legs that push, left then right: thigh, shin, sole and instep. The first two are rods
 * from one joint to the next; the others lie in the foot, from one place in it to another (from its joint).
 * The sole, from the heel to under the toes, pushes only the back of the robe (it's what's behind when a
 * foot is lifted), and the instep the front (as far as the middle: toes stick out under most hems).
 */
type Place = readonly [number, number, number];
const LEGS = ["l", "r"].flatMap(s => [
  { from: `thigh_${s}`, to: `calf_${s}` }, { from: `calf_${s}`, to: `foot_${s}` },
  { from: `foot_${s}`, a: [0, -0.05, -0.05], b: [0, -0.048, 0.16], thick: 0.052 }, { from: `foot_${s}`, a: [0, 0, 0], b: [0, -0.04, 0.075], thick: 0.04 },
]) as readonly { from: string; to?: string; a?: Place; b?: Place; thick?: number }[];
/** a hem that comes down to the floor, m, has no toes sticking out under it: it lies over them, and the instep pushes to there */
const FLOOR = 0.06, TOES: Place = [0, -0.045, 0.135];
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
  /** the bones it follows, and which of those each point, each rod's end and the hips go with */
  readonly used: number[];
  readonly slot: Uint8Array;
  readonly rodSlots: Uint8Array;
  readonly pelvisSlot: number;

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
      const o = joint(from), put = (p: Place): Place => [o[0] + p[0], o[1] + p[1], o[2] + p[2]], a = near ? put(near) : o, b = to ? joint(to) : put(s % PARTS === 3 && this.hem < FLOOR ? TOES : far_!);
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
    this.used = [...new Set([this.pelvis, ...this.rodBones, ...this.bone.filter((_, k) => this.wgt[k]! > 0)])];
    this.slot = this.bone.map((b, k) => (this.wgt[k]! > 0 ? this.used.indexOf(b) : 0));
    this.rodSlots = Uint8Array.from(this.rodBones, b => this.used.indexOf(b));
    this.pelvisSlot = this.used.indexOf(this.pelvis);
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
/** under water: how much more it's slowed (a second), and how much it goes with the legs' own bones, a step (wet cloth clings) */
const SOAK = 5, HOLD = 0.012;
/** how strongly it keeps from crumpling, round and down, a step */
const STIFF_ROUND = 0.12, STIFF_DOWN = 0.1;
/** how much further round a robe goes when it's pulled hard, before it pulls back as hard (a sprint's strides are longer than a robe is wide) */
const GIVE = 1.3;
/**
 * The cloth moves at most this often, s: on a screen that shows more frames than that, those between are
 * drawn part of the way from how it lay to how it lies (and off the legs as they are by then).
 */
const BEAT = 0.0099;
/** a small step of the simulation, s, and how many at most a move is made in: the player's robe, and anybody else's */
const STEP_FINE = 1 / 240, STEP_QUICK = 1 / 120, MOST_FINE = 3, MOST_QUICK = 2;
/** going up or down faster than this, m/s, they're in a leap: in a long frame of one the player's robe takes as many small steps as it's long (with fewer, a leg that reaches out came through it), so many at most; and for `AFTER` seconds more, over the top of it and as they land */
const LEAP = 0.5, MOST_LEAP = 16, AFTER = 0.25;
/** legs that move no further than this from one move to the next do with the quick steps, m: walking, standing, at the wheel */
const EASY = 0.07;
/** the small steps it settles in when it starts (somebody in the street is still bending with their legs then, for the most part) */
const SETTLE_FINE = 40, SETTLE_QUICK = 8;

/** which parts of the legs may push a row: near the hem all of them, up to over the knees the thighs and shins, and the thighs all the way up (a heel flings the hem as high as that) */
const LOW = [0, 1, 2, 3, 4, 5, 6, 7], KNEES = [0, 1, 4, 5], HIGH = [0, 4];
/** what's worked out once for a part of a leg before going through the points: its joint, its way, one over its length squared, where it ends, and as thick as it gets */
const ROD_NOW = 9, RODS = new Float64Array(LEGS.length * ROD_NOW);
/** and for each column, which way is out from a leg there and which along the ring (a foot goes by its shin) */
let WAYS = new Float64Array(4 * 32 * 6);
/** a point's threads, one after another: how long they are to the points up, up and on, on and up, on, two on, two up; how far it may be from the hips; and how much wider a leg counts for it */
const THREADS = 8;

/** One robe moving. */
export class Cloak {
  /** the air's own movement, m/s: a light breeze off the Gulf, for everyone */
  static readonly air = new THREE.Vector3(0.7, 0, 0.45);
  /** the net as the shader reads it: places, then the ways it faces; a column more than it has, so that it goes round */
  readonly picture: THREE.DataTexture;
  private readonly out: Float32Array;
  /** the net now, a small step ago, how fast it moves, and how it was a move ago; all measured from where the person stands (then) */
  readonly p: Float64Array;
  private readonly q: Float64Array;
  private readonly v: Float64Array;
  private readonly was: Float64Array;
  /** the net as it's drawn, and the ways that faces */
  private readonly drawn: Float64Array;
  private readonly face: Float64Array;
  /** where the robe would be if it bent with the bones: now, and at the last move (only as many rows as are asked for) */
  private readonly aim: Float64Array;
  private readonly aimWas: Float64Array;
  private aimed = 0;
  /** the legs' joints, and each row's middle, left and front: the same, and in between */
  private readonly legs = new Float64Array(LEGS.length * 6);
  private readonly legsWas = new Float64Array(LEGS.length * 6);
  private readonly legsNow = new Float64Array(LEGS.length * 6);
  private readonly rowsAt: Float64Array;
  private readonly rowsWas: Float64Array;
  private readonly rowsNow: Float64Array;
  /** the threads' lengths on somebody of this size */
  private readonly threads: Float64Array;
  private sized = 0;
  private readonly stood = new THREE.Vector3();
  private readonly speed = new THREE.Vector3();
  private started = false;
  private seat = 0;
  /**
   * 0 … 1: under water. Cloth hardly weighs anything there, and the water it's in holds it back, however
   * the body goes: it trails behind the legs and swings slowly after them. There's no ground under it.
   */
  wet = 0;
  /**
   * 0 … 1: thrown about, a body that's physics (knocked down). The robe goes with the legs as it does on
   * somebody sitting: hung from the hips it stood on its hem beside them, and their legs came out of it bare.
   */
  thrown = 0;
  /**
   * 0 … 1: sat on the ground, legs folded (FloorSit). Which side of a leg the cloth's on can't be told there from the
   * way the legs go, both together: followed like that, it bunched round the knees with the shins bare. So it's laid
   * over them instead, as a blanket is: outward from the hips over whatever stands highest, and down to the ground past it.
   */
  folded = 0;
  private readonly laid: Float64Array;
  private readonly laidFor = new Float64Array(LEGS.length * 6).fill(Infinity);
  private clock = 0;
  private turn = false;
  /** time gone by since the last move, how long that move was, and how far into it the drawing is, s */
  private owed = 0;
  /** seconds left of a leap */
  private leapt = 0;
  /** how much more room than usual the cloth keeps round the legs, m */
  private room = 0;
  private beat = 1;
  private shown = 1;

  /** `quick`: half as many steps, for people in the street */
  constructor(readonly drape: Drape, private readonly quick = false) {
    const n = drape.n * 3, all = () => new Float64Array(n), rows = () => new Float64Array(drape.rows * 9);
    this.p = all(); this.q = all(); this.v = all(); this.was = all(); this.drawn = all(); this.face = all(); this.aim = all(); this.aimWas = all(); this.laid = all();
    this.rowsAt = rows(); this.rowsWas = rows(); this.rowsNow = rows();
    this.threads = new Float64Array(drape.n * THREADS);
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
    const S = stand.elements, sx = S[12]!, sy = S[13]!, sz = S[14]!;
    const mx = sx - this.stood.x, my = sy - this.stood.y, mz = sz - this.stood.z, gone = this.owed += dt;
    // (a stutter too: over a frame longer than it's worked out for, a sprint or a jump left the skirt behind, and a leg out of it)
    if (Math.sqrt(mx * mx + my * my + mz * mz) > 2.5 || dt > 0.12 || gone > 0.4) this.started = false;
    if (this.sized !== size) this.measure(size);
    const p = this.p;
    if (!this.started) {
      this.pose(mesh.skeleton, sx, sy, sz, true);
      this.started = true;
      p.set(this.aim);
      this.v.fill(0);
      this.speed.set(0, 0, 0);
      this.keep(sx, sy, sz);
      this.lay(this.settled(p, size), mesh.matrixWorld, sx, sy, sz);
      for (let i = this.quick ? SETTLE_QUICK : SETTLE_FINE; i > 0; i--) this.go(1 / 120, 1, size);
      this.v.fill(0);
      this.was.set(p);
      this.beat = this.shown = 1;
    } else {
      this.pose(mesh.skeleton, sx, sy, sz, false);
      if (gone > BEAT) {
        this.was.set(p);
        // the ground they cover: the net stays where it is in the world, unless they're carried (a car, a boat, a lift)
        const ux = mx / gone, uy = my / gone, uz = mz / gone, with_ = smooth(7, 10, Math.sqrt(ux * ux + uy * uy + uz * uz));
        const cx = ux * with_, cy = uy * with_, cz = uz * with_, sp = this.speed, v = this.v, gx = cx - sp.x, gy = cy - sp.y, gz = cz - sp.z;
        const bx = mx - cx * gone, by = my - cy * gone, bz = mz - cz * gone;
        sp.set(cx, cy, cz);
        for (let i = 0; i < p.length; i += 3) {
          p[i]! -= bx; p[i + 1]! -= by; p[i + 2]! -= bz;
          v[i]! -= gx; v[i + 1]! -= gy; v[i + 2]! -= gz;
        }
        // (and so with where everything was at the last move)
        back(this.aimWas, this.aimed * this.drape.cols * 3, 3, bx, by, bz);
        back(this.legsWas, this.legsWas.length, 3, bx, by, bz);
        back(this.rowsWas, this.rowsWas.length, 9, bx, by, bz);
        const brisk = stirred(this.legs, this.legsWas, EASY), quick = this.quick || !brisk, t = Math.min(gone, 0.1);
        this.leapt = Math.abs(uy) > LEAP ? AFTER : this.leapt - gone;
        const leap = gone > 0.02 && this.leapt > 0;
        // (in a leap, or in someone else's run with half the steps, a shin crosses a hand's width of cloth in a move)
        this.room += ((this.quick && brisk ? 0.03 : this.leapt > 0 ? 0.012 : 0) - this.room) * (this.leapt > 0 ? 1 : Math.min(1, gone * 15));
        const steps = Math.min(quick ? MOST_QUICK : leap ? MOST_LEAP : MOST_FINE, Math.max(1, Math.ceil(t / (quick ? STEP_QUICK : STEP_FINE) - 0.01))), h = t / steps;
        this.clock += t;
        for (let i = 1; i <= steps; i++) this.go(h, i / steps, size);
        this.keep(sx, sy, sz);
        this.beat = gone;
        this.shown = 0;
      }
      this.shown += dt;
    }
    const k = this.shown / this.beat;
    if (k > 0.99 && this.owed === 0) { this.lay(this.settled(p, size), mesh.matrixWorld, sx, sy, sz); return; }
    // between two moves: some of the way from the one to the other, hung from the hips and clear of the legs as they are now
    const { drawn, was, aim } = this, to = Math.min(1, k), top = this.drape.cols * 3;
    for (let i = 0; i < top; i++) drawn[i] = aim[i]!;
    for (let i = top; i < p.length; i++) drawn[i] = was[i]! + (p[i]! - was[i]!) * to;
    // (twice: pushed off one leg it may be on the other)
    const floor = this.wet > 0.3 ? -Infinity : floorOf(this.legs, size);
    this.clear(drawn, null, this.legs, this.rowsAt, size, floor);
    this.clear(drawn, null, this.legs, this.rowsAt, size, floor);
    this.lay(this.settled(drawn, size), mesh.matrixWorld, sx, sy, sz);
  }

  /**
   * How the robe lies over a place on a leg (`x`, `y`, `z` from where the person stands), for a hand to rest on: into
   * `out`, how high over it along `up`, how much that rises along `on` and along `side`, and (four numbers asked for) how
   * far a fold stands up out of that there. False: none there.
   */
  over(x: number, y: number, z: number, up: THREE.Vector3, on: THREE.Vector3, side: THREE.Vector3, out: Float32Array): boolean {
    if (!this.started) return false;
    const p = this.folded > 0.5 ? this.laid : this.p;
    let n = 0, w = 0, a = 0, b = 0, h = 0, aa = 0, ab = 0, bb = 0, ah = 0, bh = 0;
    for (let i = 0; i < p.length; i += 3) {
      const dx = p[i]! - x, dy = p[i + 1]! - y, dz = p[i + 2]! - z;
      const u = dx * on.x + dy * on.y + dz * on.z, v = dx * side.x + dy * side.y + dz * side.z, t = dx * up.x + dy * up.y + dz * up.z;
      if (t < 0.05 || t > 0.3 || u < -0.11 || u > 0.15 || v < -0.11 || v > 0.07) continue;
      // (the thumb's side, `side` less than nothing, counts for more: the cloth climbs there)
      const k = 1 / (0.0016 + (u - 0.02) * (u - 0.02) * 0.5 + (v + 0.02) * (v + 0.02));
      n++; w += k; a += k * u; b += k * v; h += k * t; aa += k * u * u; ab += k * u * v; bb += k * v * v; ah += k * u * t; bh += k * v * t;
    }
    if (n < 5) return false;
    // (the flat that's nearest to it all)
    a /= w; b /= w; h /= w;
    const uu = aa / w - a * a + 1e-5, vv = bb / w - b * b + 1e-5, uv = ab / w - a * b, uh = ah / w - a * h, vh = bh / w - b * h, d = uu * vv - uv * uv;
    out[1] = Math.max(-0.6, Math.min(0.6, (uh * vv - vh * uv) / d));
    out[2] = Math.max(-0.7, Math.min(0.7, (vh * uu - uh * uv) / d));
    out[0] = h - out[1]! * a - out[2]! * b;
    if (out.length > 3) {
      let most = 0;
      for (let i = 0; i < p.length; i += 3) {
        const dx = p[i]! - x, dy = p[i + 1]! - y, dz = p[i + 2]! - z, u = dx * on.x + dy * on.y + dz * on.z, v = dx * side.x + dy * side.y + dz * side.z, t = dx * up.x + dy * up.y + dz * up.z;
        if (t > 0.05 && t < 0.3 && Math.abs(u) < 0.12 && Math.abs(v) < 0.06) most = Math.max(most, t - out[0]! - out[1]! * u - out[2]! * v);
      }
      out[3] = most;
    }
    return true;
  }

  /**
   * How far out to one side the robe stands beside a hand (`x`, `y`, `z` from where the person stands), along `side`:
   * less than nothing, the cloth is short of it. Null: none there. (Cloth further up, down, before or behind counts for
   * less the further it is, so that it changes smoothly as either moves.)
   */
  beside(x: number, y: number, z: number, side: THREE.Vector3, ahead: THREE.Vector3): number | null {
    if (!this.started) return null;
    const { p } = this;
    let most = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      const dy = p[i + 1]! - y;
      if (dy > 0.2 || dy < -0.2) continue;
      const dx = p[i]! - x, dz = p[i + 2]! - z, u = dx * ahead.x + dz * ahead.z, off = dx * side.x + dz * side.z - 8 * u * u - 3 * dy * dy;
      if (off > most) most = off;
    }
    return most > -0.4 ? most : null;
  }

  /** the net as it's drawn: as it hangs (`p`), or laid over folded legs, or some of the way from the one to the other */
  private settled(p: Float64Array, size: number): Float64Array {
    const k = this.folded * (1 - this.thrown) * (1 - this.wet);
    if (k <= 0) return p;
    if (stirred(this.legs, this.laidFor, 0.002)) { this.laidFor.set(this.legs); this.cover(size); }
    if (k >= 1) return this.laid;
    const { drawn, laid } = this;
    for (let i = 0; i < drawn.length; i++) drawn[i] = p[i]! + (laid[i]! - p[i]!) * k;
    return drawn;
  }

  /** lay it over the legs as they are, into `laid` */
  private cover(size: number): void {
    const { drape: D, legs: L, laid: p, aim, rowsAt: at, threads } = this, { cols, rows, round, thick } = D, B = BALLS, floor = floorOf(L, size), last = (rows - 1) * cols;
    // the legs, as balls along them (a foot's rounder than it is: a sandal and the toes stand out past the middle of it)
    let n = 0;
    for (let s = 0; s < LEGS.length; s++) for (let i = 0; i < STATIONS; i++, n += 4) { const t = i / (STATIONS - 1), o = s * 6; for (let k = 0; k < 3; k++) B[n + k] = L[o + k]! + (L[o + 3 + k]! - L[o + k]!) * t; B[n + 3] = thick[s * STATIONS + i]! * size + GAP + (s % PARTS > 1 ? 0.03 : 0.006); }
    /** how high the cloth has to be there: over them, and sloping off beside them */
    const high = (x: number, z: number): number => { let h = floor; for (let i = 0; i < n; i += 4) { const R = B[i + 3]!, dx = x - B[i]!, dz = z - B[i + 2]!, d = Math.sqrt(dx * dx + dz * dz), y = B[i + 1]! + (d < R * 0.9 ? Math.sqrt(R * R - d * d) : R * 0.436 - (d - R * 0.9) * 2.1); if (y > h) h = y; } return h; };
    // out from the middle of the hips, the way each column is
    const cx = (L[0]! + L[ROD]!) / 2, cz = (L[2]! + L[ROD + 2]!) / 2, fl = Math.hypot(at[6]!, at[8]!) || 1, fx = at[6]! / fl, fz = at[8]! / fl, step = (Math.PI * 2) / cols;
    for (let c = 0; c < cols; c++) {
      const a = round[c * 2]!, b = round[c * 2 + 1]!, wx = fz * a + fx * b, wz = -fx * a + fz * b, x0 = aim[c * 3]!, z0 = aim[c * 3 + 2]!, r0 = (x0 - cx) * wx + (z0 - cz) * wz;
      let far = r0 + 0.07 * size;
      for (let i = 0; i < n; i += 4) { const x = B[i]! - cx, z = B[i + 2]! - cz, along = x * wx + z * wz, side = Math.abs(x * wz - z * wx), R = B[i + 3]! + Math.max(0, along) * step * 0.6; if (along > 0 && side < R) far = Math.max(far, along + Math.sqrt(R * R - side * side)); }
      REACH[c] = far + 0.05 * size;
    }
    // (its hem runs round them in one sweep: out past a foot, not in and out again beside it)
    for (let t = 0; t < 4; t++) for (let c = 0, was = REACH[cols - 1]!; c < cols; c++) { const now = REACH[c]!; REACH[c] = Math.max(now, (was + REACH[(c + 1) % cols]!) / 2 - 0.01); was = now; }
    for (let c = 0; c < cols; c++) {
      const a = round[c * 2]!, b = round[c * 2 + 1]!, wx = fz * a + fx * b, wz = -fx * a + fz * b, x0 = aim[c * 3]!, y0 = aim[c * 3 + 1]!, z0 = aim[c * 3 + 2]!, r0 = (x0 - cx) * wx + (z0 - cz) * wz, run = REACH[c]! - r0;
      LONG[0] = 0; HIGH_[0] = y0;
      for (let i = 1; i <= MARCH; i++) {
        const d = (run * i) / MARCH, x = x0 + wx * d, z = z0 + wz * d;
        HIGH_[i] = Math.max(high(x, z), y0 - 2.6 * d, floor);
        LONG[i] = LONG[i - 1]! + Math.hypot(run / MARCH, HIGH_[i]! - HIGH_[i - 1]!);
      }
      // (as far as there's cloth for: past that the feet are seen)
      const end = Math.min(LONG[MARCH]!, threads[(last + c) * THREADS + 6]! * 1.2);
      for (let r = 0, i = 0; r < rows; r++) {
        const l = (end * r) / (rows - 1);
        while (i < MARCH - 1 && LONG[i + 1]! < l) i++;
        const f = Math.min(1, (l - LONG[i]!) / (LONG[i + 1]! - LONG[i]! || 1)), d = (run * (i + f)) / MARCH, o = (r * cols + c) * 3;
        p[o] = x0 + wx * d; p[o + 1] = HIGH_[i]! + (HIGH_[i + 1]! - HIGH_[i]!) * f; p[o + 2] = z0 + wz * d;
      }
    }
    // cloth has no corners: evened out, and up off the legs again
    const W = cols * 3;
    for (let t = 0; t < 3; t++) for (let r = 1; r < rows; r++) for (let c = 0; c < cols; c++) {
      const o = (r * cols + c) * 3, l = (r * cols + (c + cols - 1) % cols) * 3, m = (r * cols + (c + 1) % cols) * 3, u = o - W, d = r < rows - 1 ? o + W : o;
      for (let k = 0; k < 3; k++) p[o + k] = p[o + k]! * 0.4 + (p[l + k]! + p[m + k]!) * 0.2 + (r < rows - 1 ? (p[u + k]! + p[d + k]!) * 0.1 : p[o + k]! * 0.2);
      const h = high(p[o]!, p[o + 2]!);
      if (p[o + 1]! < h) p[o + 1] = h;
    }
  }

  /** that's where everything was at the last move */
  private keep(sx: number, sy: number, sz: number): void {
    this.owed = 0;
    this.stood.set(sx, sy, sz);
    this.aimWas.set(this.aim);
    this.legsWas.set(this.legs);
    this.rowsWas.set(this.rowsAt);
  }

  /** the threads as long as they are on somebody this big */
  private measure(size: number): void {
    const { down, slantA, slantB, across, bendAcross, bendDown, fall, n } = this.drape, L = this.threads;
    this.sized = size;
    for (let i = 0, o = 0; i < n; i++, o += THREADS) {
      L[o] = down[i]! * size; L[o + 1] = slantA[i]! * size; L[o + 2] = slantB[i]! * size; L[o + 3] = across[i]! * size;
      L[o + 4] = bendAcross[i]! * size; L[o + 5] = bendDown[i]! * size; L[o + 6] = fall[i]! * size * 1.01; L[o + 7] = across[i]! * size * 0.6;
    }
  }

  /** where the bones put everything, from where the person stands (`whole`: all of the robe, not just what it hangs from) */
  private pose(sk: THREE.Skeleton, sx: number, sy: number, sz: number, whole: boolean): void {
    const { drape: D, aim, legs: L, rowsAt } = this, { rest, used, slot, wgt, cols } = D, M = BONES;
    // (only the few bones the net follows)
    for (let k = 0; k < used.length; k++) {
      const a = sk.bones[used[k]!]!.matrixWorld.elements, b = sk.boneInverses[used[k]!]!.elements, o = k * 12;
      for (let c = 0; c < 4; c++) {
        const b0 = b[c * 4]!, b1 = b[c * 4 + 1]!, b2 = b[c * 4 + 2]!, last = c === 3 ? 1 : 0;
        M[o + c * 3] = a[0]! * b0 + a[4]! * b1 + a[8]! * b2 + last * (a[12]! - sx);
        M[o + c * 3 + 1] = a[1]! * b0 + a[5]! * b1 + a[9]! * b2 + last * (a[13]! - sy);
        M[o + c * 3 + 2] = a[2]! * b0 + a[6]! * b1 + a[10]! * b2 + last * (a[14]! - sz);
      }
    }
    for (let i = 0; i < LEGS.length * 2; i++) {
      const o = (i >> 1) * 6 + (i & 1) * 3;
      // (a joint is where its bone is, however the bones between have been stretched)
      if (LEGS[i >> 1]!.to) { const b = sk.bones[D.rodBones[i]!]!.matrixWorld.elements; L[o] = b[12]! - sx; L[o + 1] = b[13]! - sy; L[o + 2] = b[14]! - sz; continue; }
      const m = D.rodSlots[i]! * 12, x = D.rods[o]!, y = D.rods[o + 1]!, z = D.rods[o + 2]!;
      L[o] = M[m]! * x + M[m + 3]! * y + M[m + 6]! * z + M[m + 9]!;
      L[o + 1] = M[m + 1]! * x + M[m + 4]! * y + M[m + 7]! * z + M[m + 10]!;
      L[o + 2] = M[m + 2]! * x + M[m + 5]! * y + M[m + 8]! * z + M[m + 11]!;
    }
    // sitting (both thighs well forward): the seat isn't known here, so the robe lies as the legs do
    // (in the water level thighs are a swimmer's)
    this.seat = Math.max(this.thrown, smooth(0.35, 0.65, Math.min(level(L, 0), level(L, ROD)))) * (1 - this.wet);
    const aimed = whole || this.seat > 0 || this.wet > 0 ? D.rows : 2;
    for (let i = 0; i < aimed * cols; i++) {
      const x = rest[i * 3]!, y = rest[i * 3 + 1]!, z = rest[i * 3 + 2]!;
      let ax = 0, ay = 0, az = 0;
      for (let k = i * 4; k < i * 4 + 4; k++) {
        const w = wgt[k]!, m = slot[k]! * 12;
        if (!w) continue;
        ax += w * (M[m]! * x + M[m + 3]! * y + M[m + 6]! * z + M[m + 9]!);
        ay += w * (M[m + 1]! * x + M[m + 4]! * y + M[m + 7]! * z + M[m + 10]!);
        az += w * (M[m + 2]! * x + M[m + 5]! * y + M[m + 8]! * z + M[m + 11]!);
      }
      aim[i * 3] = ax; aim[i * 3 + 1] = ay; aim[i * 3 + 2] = az;
    }
    // (rows nobody asked for at the last move: they were where they are)
    if (aimed > this.aimed) for (let i = this.aimed * cols * 3; i < aimed * cols * 3; i++) this.aimWas[i] = aim[i]!;
    this.aimed = aimed;
    // the rows' middles go down between the two legs, and each row faces across that
    const pe = D.pelvisSlot * 12, hx = (L[0]! + L[ROD]!) / 2, hy = (L[1]! + L[ROD + 1]!) / 2, hz = (L[2]! + L[ROD + 2]!) / 2;
    const kx = (L[3]! + L[ROD + 3]!) / 2, ky = (L[4]! + L[ROD + 4]!) / 2, kz = (L[5]! + L[ROD + 5]!) / 2;
    const fx = (L[9]! + L[ROD + 9]!) / 2, fy = (L[10]! + L[ROD + 10]!) / 2, fz = (L[11]! + L[ROD + 11]!) / 2;
    const hipY = D.rods[1]!, kneeY = D.rods[4]!, footY = D.rods[10]!;
    legsWay(L, 0, 0);
    legsWay(L, 6, 3);
    const pl = long(M[pe]!, M[pe + 1]!, M[pe + 2]!), xx = M[pe]! / pl, xy = M[pe + 1]! / pl, xz = M[pe + 2]! / pl, pd = long(M[pe + 3]!, M[pe + 4]!, M[pe + 5]!);
    for (let r = 0; r < D.rows; r++) {
      const y = D.top + ((D.hem - D.top) * r) / (D.rows - 1), o = r * 9;
      const up = smooth(hipY - 0.16, D.top, y), low = smooth(kneeY + 0.14, kneeY - 0.14, y);
      let ax = -M[pe + 3]! / pd * up + (1 - up) * (WAY[0]! * (1 - low) + WAY[3]! * low);
      let ay = -M[pe + 4]! / pd * up + (1 - up) * (WAY[1]! * (1 - low) + WAY[4]! * low);
      let az = -M[pe + 5]! / pd * up + (1 - up) * (WAY[2]! * (1 - low) + WAY[5]! * low);
      let l = long(ax, ay, az);
      ax /= l; ay /= l; az /= l;
      // front = down x left, and left again square to both
      let zx = ay * xz - az * xy, zy = az * xx - ax * xz, zz = ax * xy - ay * xx;
      l = long(zx, zy, zz);
      zx /= l; zy /= l; zz /= l;
      if (y > kneeY) { const t = (hipY - y) / (hipY - kneeY); rowsAt[o] = hx + (kx - hx) * t; rowsAt[o + 1] = hy + (ky - hy) * t; rowsAt[o + 2] = hz + (kz - hz) * t; }
      else { const t = (kneeY - y) / (kneeY - footY); rowsAt[o] = kx + (fx - kx) * t; rowsAt[o + 1] = ky + (fy - ky) * t; rowsAt[o + 2] = kz + (fz - kz) * t; }
      rowsAt[o + 3] = zy * az - zz * ay; rowsAt[o + 4] = zz * ax - zx * az; rowsAt[o + 5] = zx * ay - zy * ax;
      rowsAt[o + 6] = zx; rowsAt[o + 7] = zy; rowsAt[o + 8] = zz;
    }
  }

  /** keep the cloth (`p`; `q`: where it was a small step ago) off the legs, and off the ground */
  private clear(p: Float64Array, q: Float64Array | null, legs: Float64Array, ats: Float64Array, size: number, floor: number): void {
    const { drape: D, threads } = this, { cols, rows, round, gap, thick } = D, spare = this.room, knee = D.rods[4]!, K = RODS, last = STATIONS - 1;
    if (WAYS.length < 24 * cols) WAYS = new Float64Array(24 * cols);
    const T = WAYS, lx = ats[3]!, ly = ats[4]!, lz = ats[5]!;
    // each part's own left and front: a calf thrown up behind faces the sky, and cloth on the back of it lies on top
    // (a foot goes by its shin)
    for (let s = 0; s < LEGS.length; s++) {
      const j = s * 6, o = s * ROD_NOW, dx = legs[j + 3]! - legs[j]!, dy = legs[j + 4]! - legs[j + 1]!, dz = legs[j + 5]! - legs[j + 2]!, len2 = dx * dx + dy * dy + dz * dz;
      let most = 0;
      for (let k = s * STATIONS; k < (s + 1) * STATIONS; k++) if (thick[k]! > most) most = thick[k]!;
      K[o] = legs[j]!; K[o + 1] = legs[j + 1]!; K[o + 2] = legs[j + 2]!; K[o + 3] = dx; K[o + 4] = dy; K[o + 5] = dz; K[o + 6] = 1 / (len2 || 1e-9);
      // (a shin goes on down to the ground, with no rounded end to slip off: a hem that fell past the ankle
      // would go back under the foot)
      K[o + 7] = s % PARTS === 1 ? 1 + (0.115 * size) / Math.sqrt(len2 || 1e-9) : 1;
      K[o + 8] = most * size + GAP + spare;
      if (s % PARTS > 1) continue;
      const l = long(dx, dy, dz), ex = dx / l, ey = dy / l, ez = dz / l, by = lx * ex + ly * ey + lz * ez;
      let ax = lx - ex * by, ay = ly - ey * by, az = lz - ez * by;
      const m = long(ax, ay, az);
      ax /= m; ay /= m; az /= m;
      const bx = ey * az - ez * ay, bY = ez * ax - ex * az, bz = ex * ay - ey * ax;
      for (let c = 0, w = ((s >> 2) * 2 + (s & 1)) * cols * 6; c < cols; c++, w += 6) {
        const cx = round[c * 2]!, cz = round[c * 2 + 1]!;
        T[w] = ax * cx + bx * cz; T[w + 1] = ay * cx + bY * cz; T[w + 2] = az * cx + bz * cz;
        T[w + 3] = bx * cx - ax * cz; T[w + 4] = bY * cx - ay * cz; T[w + 5] = bz * cx - az * cz;
      }
    }
    for (let r = 1; r < rows; r++) {
      const o = r * 9, y = D.top + ((D.hem - D.top) * r) / (rows - 1), some = y < 0.45 ? LOW : y < 0.72 ? KNEES : HIGH, n = some.length;
      const mx = ats[o]!, my = ats[o + 1]!, mz = ats[o + 2]!, ax = ats[o + 3]!, ay = ats[o + 4]!, az = ats[o + 5]!, bx = ats[o + 6]!, bY = ats[o + 7]!, bz = ats[o + 8]!;
      for (let col = 0, i = r * cols, w = i * 3; col < cols; col++, i++, w += 3) {
        const cx = round[col * 2]!, cz = round[col * 2 + 1]!, nx = ax * cx + bx * cz, ny = ay * cx + bY * cz, nz = az * cx + bz * cz;
        const wasX = p[w]!, wasY = p[w + 1]!, wasZ = p[w + 2]!, wide = threads[i * THREADS + 7]!, near = gap[i]! + spare;
        let x = wasX, yy = wasY, z = wasZ;
        // (front stays front and back stays back)
        const in_ = (x - mx) * nx + (yy - my) * ny + (z - mz) * nz - 0.02;
        if (in_ < 0) { x -= in_ * nx; yy -= in_ * ny; z -= in_ * nz; }
        for (let a = 0; a < n; a++) {
          const s = some[a]!, part = s & 3, k = s * ROD_NOW, e = ((s >> 2) * 2 + (part ? 1 : 0)) * cols * 6 + col * 6;
          if (part > 1 && (part === 2 ? cz > 0.3 : cz < -0.3)) continue;
          // out from this part of the leg, for cloth on this side of it, and along the ring there
          const ux = T[e]!, uy = T[e + 1]!, uz = T[e + 2]!, vx = T[e + 3]!, vy = T[e + 4]!, vz = T[e + 5]!;
          const px = x - K[k]!, py = yy - K[k + 1]!, pz = z - K[k + 2]!, dx = K[k + 3]!, dy = K[k + 4]!, dz = K[k + 5]!, most = K[k + 8]!;
          let l = px * vx + py * vy + pz * vz, en = px * ux + py * uy + pz * uz;
          // (most points are well to one side of it or well out from it: a thigh and a shin lie square to both ways)
          if (part < 2 && (en >= most || l >= most + wide || l <= -most - wide)) continue;
          const along = (px * dx + py * dy + pz * dz) * K[k + 6]!, end = K[k + 7]!, t = along < 0 ? 0 : along > end ? end : along;
          const g = t >= 1 ? last : t * last, at = g >= last ? last - 1 : g | 0, u = s * STATIONS + at;
          const R = (thick[u]! + (thick[u + 1]! - thick[u]!) * (g - at)) * size + near, R2 = R * R;
          let ex = 0, ey = 0, ez = 0;
          if (part > 1) {
            ex = px - dx * t; ey = py - dy * t; ez = pz - dz * t;
            l = ex * vx + ey * vy + ez * vz; en = ex * ux + ey * uy + ez * uz;
          }
          // how far along the ring from the leg's middle; a leg counts as wider that way than it is, by half
          // a thread, so that two columns or more lie on it, and it can't come out between them
          const l1 = (l * R) / (R + wide), l2 = l1 * l1;
          if (l2 >= R2) continue;
          // (what's left without that: straight out, and past an end)
          let ox: number, oy: number, oz: number;
          if (part > 1) { ox = ex - l * vx; oy = ey - l * vy; oz = ez - l * vz; }
          else { const past = along - t; ox = ux * en + dx * past; oy = uy * en + dy * past; oz = uz * en + dz * past; }
          const m2 = ox * ox + oy * oy + oz * oz;
          if (en > 0) {
            if (m2 + l2 >= R2 || m2 < 1e-10) continue;
            // off the leg, but not sideways round it: two points that slid apart would let it out too
            const by = Math.sqrt((R2 - l2) / m2) - 1;
            x += ox * by; yy += oy * by; z += oz * by;
          } else if (part < 2) {
            // through the leg: back out on its own side, straight off the leg (not down it: a stride too long
            // for the robe draws its hem up the shin, and it mustn't slip under the foot instead)
            // (the front of the thigh, over a calf thrown up behind, isn't through that calf)
            // (nor, sitting with the feet drawn back, is what lies over the knee: pushed out by the shin, it was a lump hung on the front of that)
            if (part === 1 && y > knee && (en < -R - 0.05 || (this.seat > 0.5 && along < 0))) continue;
            // (nor is the skirt below the knee through the raised thigh it hangs from: that lifted all of it, down to the hem,
            // into a lump on top of the knee. The thread or so just below still is: a knee swung up fast takes that with it)
            if (part === 0 && y < knee - 0.06 && en < -R * 0.3) continue;
            const side2 = m2 - en * en + l2;
            if (side2 < R2) { const by = Math.min(0.2, Math.sqrt(R2 - side2) - en); x += ux * by; yy += uy * by; z += uz * by; }
          } else if (part === 2) {
            // (an instep only holds up what lies on it)
            const slip = (ux * dx + uy * dy + uz * dz) * K[k + 6]!, qx = ux - dx * slip, qy = uy - dy * slip, qz = uz - dz * slip, m = Math.sqrt(qx * qx + qy * qy + qz * qz);
            if (m < 0.2) continue;
            const em = (ex * qx + ey * qy + ez * qz) / m, side2 = m2 - em * em + l2;
            if (side2 < R2) { const by = Math.min(0.2, Math.sqrt(R2 - side2) - em) / m; x += qx * by; yy += qy * by; z += qz * by; }
          }
        }
        if (yy < floor) yy = floor;
        if (x === wasX && yy === wasY && z === wasZ) continue;
        p[w] = x; p[w + 1] = yy; p[w + 2] = z;
        // it's moved aside, not thrown; and cloth against a leg doesn't slide freely
        if (q) { q[w]! += (x - wasX) * 0.85; q[w + 1]! += (yy - wasY) * 0.85; q[w + 2]! += (z - wasZ) * 0.85; }
      }
    }
  }

  /** the rings from half way down, pulled in where they're stretched */
  private rings(from: number, back: boolean): void {
    const { p, threads: L } = this, { cols, rows } = this.drape;
    for (let r = from; r < rows; r++) {
      const row = r * cols;
      for (let q = 0; q < cols; q++) {
        const col = back ? cols - 1 - q : q, i = row + col, rest = L[i * THREADS + 3]!, a = i * 3, b = (row + (col + 1 < cols ? col + 1 : 0)) * 3;
        const dx = p[b]! - p[a]!, dy = p[b + 1]! - p[a + 1]!, dz = p[b + 2]! - p[a + 2]!, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 <= rest * rest) continue;
        const l = Math.sqrt(d2), k = (l > rest * GIVE ? l - rest * GIVE + rest * (GIVE - 1) * 0.35 : (l - rest) * 0.35) / l / 2;
        p[a]! += dx * k; p[a + 1]! += dy * k; p[a + 2]! += dz * k;
        p[b]! -= dx * k; p[b + 1]! -= dy * k; p[b + 2]! -= dz * k;
      }
    }
  }

  /** one small step; `k`: how far through the move it ends */
  private go(h: number, k: number, size: number): void {
    const { drape: D, p, q, v, face, aim, aimWas, legs, legsWas, legsNow, rowsAt, rowsWas, rowsNow, threads: L } = this;
    const { cols, rows, n } = D, W = cols * 3;
    for (let i = 0; i < legs.length; i++) legsNow[i] = legsWas[i]! + (legs[i]! - legsWas[i]!) * k;
    for (let i = 0; i < rowsAt.length; i++) rowsNow[i] = rowsWas[i]! + (rowsAt[i]! - rowsWas[i]!) * k;
    const wet = this.wet, floor = wet > 0.3 ? -Infinity : floorOf(legsNow, size);

    // the air: a breeze that comes and goes
    const c = this.clock, gust = 0.75 + 0.45 * Math.sin(c * 0.9 + 1.3) * Math.sin(c * 0.37) + 0.2 * Math.sin(c * 2.3);
    const wx = Cloak.air.x * gust * (1 - wet), wz = Cloak.air.z * gust * (1 - wet);
    // (water: the cloth all but floats, and moves through it a good deal more slowly than through air)
    const slow = Math.exp(-(0.9 + SOAK * wet) * h), push = ((0.5 * 1.2 * h) / WEIGHT) * (1 + 8 * wet), still = this.seat, weight = G * h * (1 - still) * (1 - 0.94 * wet);
    q.set(p);
    for (let i = 0; i < W; i++) p[i] = aimWas[i]! + (aim[i]! - aimWas[i]!) * k;
    for (let r = 1; r < rows; r++) {
      const pull = (r === 1 ? 0.35 : 0) + still * 0.12 + wet * HOLD;
      for (let i = r * W; i < (r + 1) * W; i += 3) {
        let vx = v[i]! * slow, vy = (v[i + 1]! - weight) * slow, vz = v[i + 2]! * slow;
        // the air presses on cloth it meets face on
        const rx = wx - vx, ry = -vy, rz = wz - vz, nx = face[i]!, ny = face[i + 1]!, nz = face[i + 2]!, on_ = rx * nx + ry * ny + rz * nz;
        const a = Math.min(0.5, push * (on_ < 0 ? AIR_FRONT : AIR_LEE) * Math.sqrt(rx * rx + ry * ry + rz * rz)) * on_;
        vx += a * nx; vy += a * ny; vz += a * nz;
        let x = p[i]! + vx * h, y = p[i + 1]! + vy * h, z = p[i + 2]! + vz * h;
        if (pull) {
          x += (aimWas[i]! + (aim[i]! - aimWas[i]!) * k - x) * pull;
          y += (aimWas[i + 1]! + (aim[i + 1]! - aimWas[i + 1]!) * k - y) * pull;
          z += (aimWas[i + 2]! + (aim[i + 2]! - aimWas[i + 2]!) * k - z) * pull;
        }
        p[i] = x; p[i + 1] = y; p[i + 2] = z;
      }
    }

    // The threads: hard to stretch, easy to fold. Each point's in turn, from the one above it on: two points a
    // thread joins are brought towards its length, all the way if it's stretched, a little if it's slack.
    // (round one way, then the other: a pull is passed on the way it's worked through)
    const back = (this.turn = !this.turn);
    for (let r = 1; r < rows; r++) {
      const row = r * W, wi = r === 1 ? 1 : 0.5, wj = r === 1 ? 0 : 0.5, bi = r === 2 ? 1 : 0.5, bj = r === 2 ? 0 : 0.5;
      for (let s = 0; s < cols; s++) {
        const col = back ? cols - 1 - s : s, I = row + col * 3, E = row + (col + 1 < cols ? col + 1 : 0) * 3, U = I - W, V = E - W, o = (I / 3) * THREADS;
        let x = p[I]!, y = p[I + 1]!, z = p[I + 2]!, ux = p[U]!, uy = p[U + 1]!, uz = p[U + 2]!, ex = p[E]!, ey = p[E + 1]!, ez = p[E + 2]!;
        // to the one above
        let len = L[o]!, dx = ux - x, dy = uy - y, dz = uz - z, d2 = dx * dx + dy * dy + dz * dz + 1e-12;
        let f = (1 - len / Math.sqrt(d2)) * (d2 > len * len ? 1 : 0.35), fi = f * wi, fj = f * wj;
        x += dx * fi; y += dy * fi; z += dz * fi;
        ux -= dx * fj; uy -= dy * fj; uz -= dz * fj;
        // the slants
        len = L[o + 1]!; dx = p[V]! - x; dy = p[V + 1]! - y; dz = p[V + 2]! - z; d2 = dx * dx + dy * dy + dz * dz + 1e-12;
        f = (1 - len / Math.sqrt(d2)) * (d2 > len * len ? 0.16 : 0.04); fi = f * wi; fj = f * wj;
        x += dx * fi; y += dy * fi; z += dz * fi;
        p[V]! -= dx * fj; p[V + 1]! -= dy * fj; p[V + 2]! -= dz * fj;
        len = L[o + 2]!; dx = ux - ex; dy = uy - ey; dz = uz - ez; d2 = dx * dx + dy * dy + dz * dz + 1e-12;
        f = (1 - len / Math.sqrt(d2)) * (d2 > len * len ? 0.16 : 0.04); fi = f * wi; fj = f * wj;
        ex += dx * fi; ey += dy * fi; ez += dz * fi;
        p[U] = ux - dx * fj; p[U + 1] = uy - dy * fj; p[U + 2] = uz - dz * fj;
        // to the next one round: it gives a little
        len = L[o + 3]!; dx = ex - x; dy = ey - y; dz = ez - z; d2 = Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-12);
        f = (d2 > len * GIVE ? d2 - len * GIVE + len * (GIVE - 1) * 0.35 : d2 > len ? (d2 - len) * 0.35 : (d2 - len) * 0.3) / d2 / 2;
        x += dx * f; y += dy * f; z += dz * f;
        p[E] = ex - dx * f; p[E + 1] = ey - dy * f; p[E + 2] = ez - dz * f;
        // (it keeps from folding tight, round and down)
        const F = row + (col + 2 < cols ? col + 2 : col + 2 - cols) * 3;
        len = L[o + 4]!; dx = p[F]! - x; dy = p[F + 1]! - y; dz = p[F + 2]! - z; d2 = dx * dx + dy * dy + dz * dz + 1e-12;
        if (d2 < len * len) {
          f = (1 - len / Math.sqrt(d2)) * 0.025;
          x += dx * f; y += dy * f; z += dz * f;
          p[F]! -= dx * f; p[F + 1]! -= dy * f; p[F + 2]! -= dz * f;
        }
        if (r > 1) {
          const Z = U - W;
          len = L[o + 5]!; dx = p[Z]! - x; dy = p[Z + 1]! - y; dz = p[Z + 2]! - z; d2 = dx * dx + dy * dy + dz * dz + 1e-12;
          if (d2 < len * len) {
            f = (1 - len / Math.sqrt(d2)) * 0.07; fi = f * bi; fj = f * bj;
            x += dx * fi; y += dy * fi; z += dz * fi;
            p[Z]! -= dx * fj; p[Z + 1]! -= dy * fj; p[Z + 2]! -= dz * fj;
          }
        }
        // (no further from the hips than the cloth is long)
        len = L[o + 6]!; dx = x - p[col * 3]!; dy = y - p[col * 3 + 1]!; dz = z - p[col * 3 + 2]!; d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > len * len) { f = len / Math.sqrt(d2) - 1; x += dx * f; y += dy * f; z += dz * f; }
        p[I] = x; p[I + 1] = y; p[I + 2] = z;
      }
    }

    // (a stride pulls a robe tight round the shins: once more there, the other way)
    this.rings(rows >> 1, !back);

    // cloth doesn't crumple point by point: each is drawn towards the line of its neighbours, round and down
    const { curve } = D;
    for (let r = 1; r < rows; r++) {
      const row = r * W, down = r === rows - 1 ? 0 : STIFF_DOWN, D3 = r === rows - 1 ? 0 : W;
      // (the one before it, as it's just been put)
      let lx = p[row + W - 3]!, ly = p[row + W - 2]!, lz = p[row + W - 1]!;
      for (let col = 0; col < cols; col++) {
        const w = row + col * 3, m = row + (col + 1 < cols ? col + 1 : 0) * 3, u = w - W, d = w + D3, c1 = curve[w / 3]! * size, x = p[w]!, y = p[w + 1]!, z = p[w + 2]!;
        p[w] = lx = x + ((lx + p[m]!) / 2 + face[w]! * c1 - x) * STIFF_ROUND + ((p[u]! + p[d]!) / 2 - x) * down;
        p[w + 1] = ly = y + ((ly + p[m + 1]!) / 2 + face[w + 1]! * c1 - y) * STIFF_ROUND + ((p[u + 1]! + p[d + 1]!) / 2 - y) * down;
        p[w + 2] = lz = z + ((lz + p[m + 2]!) / 2 + face[w + 2]! * c1 - z) * STIFF_ROUND + ((p[u + 2]! + p[d + 2]!) / 2 - z) * down;
      }
    }

    // it can gather, but not fold up over itself: each ring stays below the one above, the way the legs go there. Below
    // the knees too (less: a heel lifts it level): turned up there, it's a cuff, as stiff as a tube, that stands up to
    // the hips and never falls again
    for (let r = 1; r < rows; r++) {
      const least = 0.45 - 0.25 * smooth(0.5, 0.3, D.top + ((D.hem - D.top) * r) / (rows - 1));
      const o = r * 9, ax = rowsNow[o + 4]! * rowsNow[o + 8]! - rowsNow[o + 5]! * rowsNow[o + 7]!, ay = rowsNow[o + 5]! * rowsNow[o + 6]! - rowsNow[o + 3]! * rowsNow[o + 8]!, az = rowsNow[o + 3]! * rowsNow[o + 7]! - rowsNow[o + 4]! * rowsNow[o + 6]!;
      for (let w = r * W, i = r * cols * THREADS; w < (r + 1) * W; w += 3, i += THREADS) {
        const u = w - W, short = L[i]! * least - (p[w]! - p[u]!) * ax - (p[w + 1]! - p[u + 1]!) * ay - (p[w + 2]! - p[u + 2]!) * az;
        if (short > 0) { p[w]! += ax * short; p[w + 1]! += ay * short; p[w + 2]! += az * short; q[w]! += ax * short * 0.8; q[w + 1]! += ay * short * 0.8; q[w + 2]! += az * short * 0.8; }
      }
    }

    // the legs; then (up close, at the end of a move) round once more, for what they pushed aside draws the rest along,
    // and the legs again (in a leap, twice more)
    this.clear(p, q, legsNow, rowsNow, size, floor);
    if (!this.quick && k === 1) for (let i = this.leapt > 0 ? 3 : 1; i > 0; i--) {
      this.rings(rows >> 1, back);
      this.clear(p, q, legsNow, rowsNow, size, floor);
    }
    // (a heel lifts the hem level, not a little past it: what's turned up by a hair is on its way to being a cuff)
    for (let w = (rows - 1) * W + 1; w < rows * W; w += 3) { const over = p[w]! - p[w - W]!; if (over > -0.002 && over < 0.012) p[w] = p[w - W]! - 0.002; }
    const inv = 1 / h;
    for (let i = 0; i < n * 3; i += 3) {
      let vx = (p[i]! - q[i]!) * inv, vy = (p[i + 1]! - q[i + 1]!) * inv, vz = (p[i + 2]! - q[i + 2]!) * inv;
      const s = vx * vx + vy * vy + vz * vz;
      if (s > 81) { const l = 9 / Math.sqrt(s); vx *= l; vy *= l; vz *= l; }
      v[i] = vx; v[i + 1] = vy; v[i + 2] = vz;
    }
  }

  /** a net (`p`) into the picture, measured as the mesh's own points are, with the ways it faces */
  private lay(p: Float64Array, world: THREE.Matrix4, sx: number, sy: number, sz: number): void {
    const { cols, rows } = this.drape, { face, out } = this, W = cols * 3, w = (cols + 1) * 4, half = w * rows, e = BACK.copy(world).invert().elements;
    const e0 = e[0]!, e1 = e[1]!, e2 = e[2]!, e4 = e[4]!, e5 = e[5]!, e6 = e[6]!, e8 = e[8]!, e9 = e[9]!, e10 = e[10]!;
    const tx = e0 * sx + e4 * sy + e8 * sz + e[12]!, ty = e1 * sx + e5 * sy + e9 * sz + e[13]!, tz = e2 * sx + e6 * sy + e10 * sz + e[14]!;
    for (let r = 0; r < rows; r++) {
      const row = r * W, up = r ? -W : 0, dn = r < rows - 1 ? W : 0;
      for (let c = 0; c < cols; c++) {
        const i = row + c * 3, l = c ? i - 3 : row + W - 3, m = c < cols - 1 ? i + 3 : row, u = i + up, d = i + dn, o = r * w + c * 4;
        const ax = p[m]! - p[l]!, ay = p[m + 1]! - p[l + 1]!, az = p[m + 2]! - p[l + 2]!, bx = p[d]! - p[u]!, by = p[d + 1]! - p[u + 1]!, bz = p[d + 2]! - p[u + 2]!;
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const s = 1 / long(nx, ny, nz), x = p[i]!, y = p[i + 1]!, z = p[i + 2]!;
        face[i] = nx *= s; face[i + 1] = ny *= s; face[i + 2] = nz *= s;
        out[o] = e0 * x + e4 * y + e8 * z + tx; out[o + 1] = e1 * x + e5 * y + e9 * z + ty; out[o + 2] = e2 * x + e6 * y + e10 * z + tz;
        out[half + o] = e0 * nx + e4 * ny + e8 * nz; out[half + o + 1] = e1 * nx + e5 * ny + e9 * nz; out[half + o + 2] = e2 * nx + e6 * ny + e10 * nz;
      }
      // (and the first column again, to go round)
      for (let k = 0, o = r * w; k < 3; k++) { out[o + w - 4 + k] = out[o + k]!; out[half + o + w - 4 + k] = out[half + o + k]!; }
    }
    this.picture.needsUpdate = true;
  }
}

/** a bone's matrix each for as many bones as a net follows, three numbers a column */
const BONES = new Float64Array(12 * 64), BACK = new THREE.Matrix4(), WAY = new Float64Array(6);

/** (laying one over folded legs: the balls the legs are taken for, how far out each column goes, and a way out over them: how long it is and how high) */
const MARCH = 26, BALLS = new Float64Array(LEGS.length * STATIONS * 4), REACH = new Float64Array(128), LONG = new Float64Array(MARCH + 1), HIGH_ = new Float64Array(MARCH + 1);

const long = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z) || 1;

/** has any of these places moved by more than `far` since */
function stirred(a: Float64Array, was: Float64Array, far: number): boolean {
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i]! - was[i]!) > far) return true;
  return false;
}

/** places that stay put in the world while what they're measured from moves on by (x, y, z) */
function back(a: Float64Array, n: number, each: number, x: number, y: number, z: number): void {
  for (let i = 0; i < n; i += each) { a[i]! -= x; a[i + 1]! -= y; a[i + 2]! -= z; }
}

/** how level a thigh lies, 0 … 1 */
function level(L: Float64Array, s: number): number {
  const x = L[s + 3]! - L[s]!, y = L[s + 4]! - L[s + 1]!, z = L[s + 5]! - L[s + 2]!;
  return 1 - Math.abs(y) / long(x, y, z);
}

/** the way a part of the two legs goes, both together, into WAY at `r` */
function legsWay(L: Float64Array, o: number, r: number): void {
  let x = 0, y = 0, z = 0;
  for (let s = o; s <= o + ROD; s += ROD) { const a = L[s + 3]! - L[s]!, b = L[s + 4]! - L[s + 1]!, c = L[s + 5]! - L[s + 2]!, l = long(a, b, c); x += a / l; y += b / l; z += c / l; }
  WAY[r] = x / 2; WAY[r + 1] = y / 2; WAY[r + 2] = z / 2;
}

/** nothing hangs below the ground they're on: under the soles, or the knees and hips of someone who's down */
function floorOf(legs: Float64Array, size: number): number {
  let floor = Infinity;
  for (let o = 0; o < legs.length; o += ROD) floor = Math.min(floor, legs[o + 13]! - 0.041, legs[o + 16]! - 0.039, legs[o + 4]! - 0.07 * size, legs[o + 1]! - 0.1 * size);
  return floor + 0.012;
}
