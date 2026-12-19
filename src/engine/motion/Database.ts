import * as THREE from "three";

/**
 * The motion-matching database: for every frame of a set of clips, a short list of numbers that
 * says what's happening there, the same "features" Unreal's Game Animation Sample searches:
 *
 *   where the root will be 1/3, 2/3 and 1 s on (x, z) and which way it will face then (x, z),
 *   both feet's positions and velocities, and the hips' velocity,
 *
 * all in the character's own frame at that moment (+z ahead, +x to its left), in the skeleton's
 * own units. Each feature is scaled by how much it varies over the whole database, then weighted,
 * so a search is simply the frame with the smallest sum of squared differences to a query.
 *
 * Clips must be dense (one key per frame at `fps`) with their root's path in userData.root, as
 * the Unreal clips (unrealPack.ts) are.
 */

/** frames ahead (at 30 fps) the trajectory is sampled at: 1/3, 2/3 and 1 s */
export const FUTURE = [10, 20, 30] as const;
export const DIMS = 27;
/** where each kind of feature starts, how many numbers it has, and how much it counts */
export const GROUPS = [
  { name: "trajectory", at: 0, size: 6, weight: 1.0 },
  { name: "facing", at: 6, size: 6, weight: 1.5 },
  { name: "feet", at: 12, size: 6, weight: 0.75 },
  { name: "foot speed", at: 18, size: 6, weight: 1.0 },
  { name: "hip speed", at: 24, size: 3, weight: 1.0 },
] as const;
/** how far from the end of a clip that plays once a search may still land (s) */
const END_MARGIN = 0.5;

export interface Rig {
  /** from the model's space to the root bone's parent */
  base: THREE.Matrix4;
  names: string[];
  parent: number[];
  pos: THREE.Vector3[];
  quat: THREE.Quaternion[];
  index: Map<string, number>;
}

/** The skeleton of a body as it's built (its rest pose), for working out poses without drawing them. */
export function rigOf(scene: THREE.Object3D): Rig {
  scene.updateMatrixWorld(true);
  let root: THREE.Object3D | null = null;
  scene.traverse(o => { if (!root && (o as THREE.Bone).isBone) root = o; });
  if (!root) throw new Error("no skeleton");
  const r = root as THREE.Object3D;
  const base = scene.matrixWorld.clone().invert().multiply(r.parent!.matrixWorld);
  const rig: Rig = { base, names: [], parent: [], pos: [], quat: [], index: new Map() };
  const add = (o: THREE.Object3D, parent: number) => {
    if (!(o as THREE.Bone).isBone) return;
    const i = rig.names.length;
    rig.names.push(o.name);
    rig.parent.push(parent);
    rig.pos.push(o.position.clone());
    rig.quat.push(o.quaternion.clone());
    rig.index.set(o.name, i);
    for (const c of o.children) add(c, i);
  };
  add(r, -1);
  return rig;
}

export interface RootPath {
  p: ArrayLike<number>;
  yaw: ArrayLike<number>;
}

export interface DbClip {
  name: string;
  /** first frame's row in the database */
  start: number;
  n: number;
  fps: number;
  duration: number;
  loops: boolean;
  root: RootPath;
}

/** the bones the features need, root first, each after its parent */
const CHAIN = ["root", "pelvis", "thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r"];

/** Where a clip's root is at frame `f` (may be fractional, before 0 or past the end): x, z, yaw. */
export function rootAt(c: { n: number; loops: boolean; root: RootPath }, f: number, out = { x: 0, z: 0, yaw: 0 }) {
  const { p, yaw } = c.root;
  const last = c.n - 1;
  if (f < 0) {
    // before the start: carry the first step's motion backwards
    const vx = p[3]! - p[0]!, vz = p[5]! - p[2]!;
    out.x = p[0]! + vx * f;
    out.z = p[2]! + vz * f;
    out.yaw = yaw[0]!;
    return out;
  }
  if (f > last) {
    const end = { x: p[last * 3]!, z: p[last * 3 + 2]!, yaw: yaw[last]! };
    const m = f - last;
    if (c.loops && last > 0) {
      // a loop carries on from its end as it began
      const laps = Math.floor(m / last);
      let x = end.x, z = end.z, a = end.yaw;
      const lap = { x: p[last * 3]!, z: p[last * 3 + 2]!, yaw: yaw[last]! };
      for (let i = 0; i < laps; i++) {
        const cs = Math.cos(a), sn = Math.sin(a);
        x += lap.x * cs + lap.z * sn;
        z += -lap.x * sn + lap.z * cs;
        a += lap.yaw;
      }
      const rest = rootAt(c, m - laps * last);
      const cs = Math.cos(a), sn = Math.sin(a);
      out.x = x + rest.x * cs + rest.z * sn;
      out.z = z - rest.x * sn + rest.z * cs;
      out.yaw = a + rest.yaw;
      return out;
    }
    // a clip that ends: carries on as its last step went
    const vx = p[last * 3]! - p[(last - 1) * 3]!, vz = p[last * 3 + 2]! - p[(last - 1) * 3 + 2]!;
    const speed = Math.hypot(vx, vz);
    // (one that's come to a stop stays stopped)
    const k = speed < 0.002 ? 0 : m;
    out.x = end.x + vx * k;
    out.z = end.z + vz * k;
    out.yaw = end.yaw;
    return out;
  }
  const i = Math.floor(f), j = Math.min(last, i + 1), t = f - i;
  out.x = p[i * 3]! + (p[j * 3]! - p[i * 3]!) * t;
  out.z = p[i * 3 + 2]! + (p[j * 3 + 2]! - p[i * 3 + 2]!) * t;
  let dy = yaw[j]! - yaw[i]!;
  dy = Math.atan2(Math.sin(dy), Math.cos(dy));
  out.yaw = yaw[i]! + dy * t;
  return out;
}

/** (x, z) turned by -yaw: from the world into a frame facing `yaw` */
const unturn = (x: number, z: number, a: number): [number, number] => {
  const c = Math.cos(a), s = Math.sin(a);
  return [x * c - z * s, x * s + z * c];
};

export class MotionDatabase {
  readonly clips: DbClip[] = [];
  readonly byName = new Map<string, number>();
  /** features, scaled and weighted, DIMS per frame */
  features!: Float32Array;
  /** which clip each frame is from */
  clipOf!: Uint16Array;
  /** added to the cost of every frame of a clip (negative: preferred), like Pose Search's cost biases */
  clipBias = new Float32Array(0);
  /** the loop bias `clipBias` was filled for (NaN: not yet); kept here, as the player and the crowd swap databases */
  biasFor = NaN;
  /** 1 where a search may land */
  searchable!: Uint8Array;
  frames = 0;
  /** per feature: the mean, and what to multiply the difference from it by */
  readonly mean = new Float32Array(DIMS);
  readonly scale = new Float32Array(DIMS);

  constructor(clips: THREE.AnimationClip[], rig: Rig) {
    const usable = clips.filter(c => {
      const d = c.userData as { root?: RootPath; fps?: number };
      return d.root && d.fps && d.root.yaw.length >= 2;
    });
    let total = 0;
    for (const c of usable) {
      const d = c.userData as { root: RootPath; fps: number; loops?: boolean };
      const n = d.root.yaw.length;
      this.byName.set(c.name, this.clips.length);
      this.clips.push({ name: c.name, start: total, n, fps: d.fps, duration: c.duration, loops: d.loops === true, root: d.root });
      total += n;
    }
    this.frames = total;
    this.clipBias = new Float32Array(this.clips.length);
    const raw = new Float32Array(total * DIMS);
    this.clipOf = new Uint16Array(total);
    this.searchable = new Uint8Array(total);
    usable.forEach((clip, ci) => this.fill(clip, this.clips[ci]!, ci, rig, raw));
    this.normalise(raw);
  }

  private fill(clip: THREE.AnimationClip, info: DbClip, ci: number, rig: Rig, raw: Float32Array): void {
    const n = info.n;
    // the tracks the chain needs (dense: one key per frame)
    const rot = new Map<string, ArrayLike<number>>();
    let hips: ArrayLike<number> | null = null;
    for (const t of clip.tracks) {
      const [bone, prop] = t.name.split(".");
      if (prop === "quaternion" && t.values.length >= n * 4) rot.set(bone!, t.values);
      if (bone === "pelvis" && prop === "position" && t.values.length >= n * 3) hips = t.values;
    }
    // the chain's positions in the model's space, every frame: feet (l, r) and hips
    const feet = new Float32Array(n * 9);
    const ids = CHAIN.map(b => rig.index.get(b) ?? -1);
    const world = CHAIN.map(() => new THREE.Matrix4());
    const local = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    for (let f = 0; f < n; f++) {
      CHAIN.forEach((name, k) => {
        const bi = ids[k]!;
        if (bi < 0) { world[k]!.identity(); return; }
        const r = rot.get(name);
        if (r) q.set(r[f * 4]!, r[f * 4 + 1]!, r[f * 4 + 2]!, r[f * 4 + 3]!);
        else q.copy(rig.quat[bi]!);
        if (name === "pelvis" && hips) p.set(hips[f * 3]!, hips[f * 3 + 1]!, hips[f * 3 + 2]!);
        else p.copy(rig.pos[bi]!);
        local.compose(p, q, one);
        const parentName = rig.parent[bi]! >= 0 ? rig.names[rig.parent[bi]!]! : null;
        const pk = parentName ? CHAIN.indexOf(parentName) : -1;
        world[k]!.multiplyMatrices(pk >= 0 ? world[pk]! : rig.base, local);
      });
      const put = (k: number, at: number) => { p.setFromMatrixPosition(world[k]!); feet[f * 9 + at] = p.x; feet[f * 9 + at + 1] = p.y; feet[f * 9 + at + 2] = p.z; };
      put(4, 0);
      put(7, 3);
      put(1, 6);
    }
    const r0 = { x: 0, z: 0, yaw: 0 }, r1 = { x: 0, z: 0, yaw: 0 }, ra = { x: 0, z: 0, yaw: 0 }, rb = { x: 0, z: 0, yaw: 0 };
    const dt = 1 / info.fps;
    for (let f = 0; f < n; f++) {
      const row = (info.start + f) * DIMS;
      this.clipOf[info.start + f] = ci;
      this.searchable[info.start + f] = info.loops || f * dt <= info.duration - END_MARGIN ? 1 : 0;
      rootAt(info, f, r0);
      // where the root goes, and which way it faces, in this frame's own frame
      FUTURE.forEach((k, i) => {
        rootAt(info, f + (k * info.fps) / 30, r1);
        const [x, z] = unturn(r1.x - r0.x, r1.z - r0.z, r0.yaw);
        raw[row + i * 2] = x;
        raw[row + i * 2 + 1] = z;
        const a = r1.yaw - r0.yaw;
        raw[row + 6 + i * 2] = Math.sin(a);
        raw[row + 6 + i * 2 + 1] = Math.cos(a);
      });
      // feet
      for (let i = 0; i < 6; i++) raw[row + 12 + i] = feet[f * 9 + i]!;
      // speeds: of the feet and hips over the ground (the root's motion counted), in this frame's frame
      const fa = Math.max(0, f - 1), fb = Math.min(n - 1, f + 1);
      const span = (fb - fa) * dt;
      rootAt(info, fa, ra);
      rootAt(info, fb, rb);
      const overGround = (at: number, out: number) => {
        const wa = this.place(ra, feet[fa * 9 + at]!, feet[fa * 9 + at + 2]!);
        const wb = this.place(rb, feet[fb * 9 + at]!, feet[fb * 9 + at + 2]!);
        const [vx, vz] = unturn((wb[0] - wa[0]) / span, (wb[1] - wa[1]) / span, r0.yaw);
        raw[row + out] = vx;
        raw[row + out + 1] = (feet[fb * 9 + at + 1]! - feet[fa * 9 + at + 1]!) / span;
        raw[row + out + 2] = vz;
      };
      overGround(0, 18);
      overGround(3, 21);
      overGround(6, 24);
    }
  }

  /** a point in a frame's own space (x, z), placed in the clip's world by that frame's root */
  private place(r: { x: number; z: number; yaw: number }, x: number, z: number): [number, number] {
    const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
    return [r.x + x * c + z * s, r.z - x * s + z * c];
  }

  private normalise(raw: Float32Array): void {
    const n = Math.max(1, this.frames);
    for (let d = 0; d < DIMS; d++) {
      let s = 0;
      for (let f = 0; f < this.frames; f++) s += raw[f * DIMS + d]!;
      this.mean[d] = s / n;
    }
    for (const g of GROUPS) {
      // one spread for the whole group, so (x, z) pairs stay in proportion
      let v = 0;
      for (let d = g.at; d < g.at + g.size; d++) {
        for (let f = 0; f < this.frames; f++) { const e = raw[f * DIMS + d]! - this.mean[d]!; v += e * e; }
      }
      const std = Math.sqrt(v / (n * g.size)) || 1;
      for (let d = g.at; d < g.at + g.size; d++) this.scale[d] = g.weight / std;
    }
    this.features = new Float32Array(raw.length);
    for (let f = 0; f < this.frames; f++) {
      for (let d = 0; d < DIMS; d++) this.features[f * DIMS + d] = (raw[f * DIMS + d]! - this.mean[d]!) * this.scale[d]!;
    }
  }

  /** a feature in skeleton units, scaled and weighted as the database's are */
  norm(d: number, v: number): number {
    return (v - this.mean[d]!) * this.scale[d]!;
  }

  /** a feature's value in skeleton units (undoing the scale and weight) */
  raw(row: number, d: number): number {
    return this.features[row * DIMS + d]! / this.scale[d]! + this.mean[d]!;
  }

  /**
   * The foot that's on the ground at a row, if one is: its position in the root's frame (x, z) and how
   * firmly it's planted (0 … 1, from how slowly it moves over the ground and how low it is).
   */
  planted(row: number, out: { x: number; z: number; w: number }): { x: number; z: number; w: number } {
    const yl = this.raw(row, 13), yr = this.raw(row, 16);
    const side = yl <= yr ? 0 : 1;
    const v = Math.hypot(this.raw(row, 18 + side * 3), this.raw(row, 20 + side * 3));
    out.x = this.raw(row, 12 + side * 3);
    out.z = this.raw(row, 14 + side * 3);
    // still (under 0.15 m/s) counts fully, moving at 0.6 m/s not at all; and only the lower foot, low enough
    const still = Math.min(1, Math.max(0, (0.6 - v) / 0.45));
    const low = Math.min(1, Math.max(0, (Math.abs(yl - yr) - 0.01) / 0.03)) || (v < 0.2 ? 1 : 0);
    out.w = still * Math.max(low, v < 0.15 ? 1 : 0);
    return out;
  }

  /** the row of a clip's frame at time t (seconds) */
  row(clip: number, t: number): number {
    const c = this.clips[clip]!;
    const f = Math.min(c.n - 1, Math.max(0, Math.round(t * c.fps)));
    return c.start + f;
  }

  /**
   * The frame most like `query` (DIMS numbers, already normalised), its cost, and the cost of
   * `current` (a row, or -1). Rows where `skip(row)` is true aren't considered.
   */
  search(query: Float32Array, current = -1, skip?: (clip: number) => boolean): { row: number; cost: number; currentCost: number } {
    const F = this.features;
    const cost = (r: number, limit: number) => {
      let s = 0;
      const o = r * DIMS;
      for (let d = 0; d < DIMS; d++) {
        const e = F[o + d]! - query[d]!;
        s += e * e;
        if (s > limit) return s;
      }
      return s;
    };
    const B = this.clipBias;
    const currentCost = current >= 0 ? cost(current, Infinity) + B[this.clipOf[current]!]! : Infinity;
    let best = -1, bestCost = currentCost;
    let skipped = -1, skipping = false;
    for (let r = 0; r < this.frames; r++) {
      if (!this.searchable[r]) continue;
      const c = this.clipOf[r]!;
      if (skip) {
        if (c !== skipped) { skipped = c; skipping = skip(c); }
        if (skipping) continue;
      }
      const b = B[c]!;
      const s = cost(r, bestCost - b) + b;
      if (s < bestCost) { bestCost = s; best = r; }
    }
    return { row: best, cost: bestCost, currentCost };
  }
}
