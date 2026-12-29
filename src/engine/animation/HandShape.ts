import * as THREE from "three";
import type { Character } from "../character/Character";

/**
 * One person's hand as a thing in the world: where its joints are, how far each bends, and its skin, so that a
 * hold can be worked out from what the skin touches (Grasp.ts) and not from a guess at how closed a hand looks.
 *
 * A pose is `ANGLES` numbers, radians from the hand held out flat, the same for a left hand as for a right one:
 *   0-14   how far each joint's bent toward the palm: knuckle, middle and tip of the index, middle, ring and
 *          little finger, then the thumb's three
 *   15-18  how far each finger's swung toward the thumb at its knuckle
 *   19     the thumb out from the palm, at its root (+: across in front of it), and 20 rolled about its own length
 */
export const ANGLES = 21;
export type HandAngles = Float32Array;
export const SIDE = 15, THUMB = 12, THUMB_OUT = 19, THUMB_ROLL = 20;
const deg = Math.PI / 180;
/** how far a person's joints go: none of a finger's bends back more than ten degrees, or sideways more than fifteen */
export const LEAST = Float32Array.from([-10, 0, -5, -10, 0, -5, -10, 0, -5, -10, 0, -5, -45, -5, -10, -15, -15, -15, -15, -30, -50], d => d * deg);
export const MOST = Float32Array.from([90, 110, 80, 90, 110, 80, 90, 110, 80, 90, 110, 80, 55, 60, 80, 15, 15, 15, 15, 60, 50], d => d * deg);
export const FINGERS = ["index", "middle", "ring", "pinky", "thumb"] as const;

/** Joint `i` turned as `a` has it, from how it lies in a flat hand (`flat`). */
export function jointTurn(out: THREE.Quaternion, flat: THREE.Quaternion, i: number, a: ArrayLike<number>, left: boolean): THREE.Quaternion {
  const x = a[i]! / 2, s = Math.sin(x), c = Math.cos(x);
  let qx = flat.x, qy = flat.y, qz = flat.z, qw = flat.w;
  if (i % 3 === 0) {
    // sideways first (about the way the palm faces, the bone's z), then bent (about its x)
    const z = ((left ? 1 : -1) * a[SIDE + i / 3]!) / 2, sz = Math.sin(z), cz = Math.cos(z);
    const x0 = qx * cz + qy * sz, y0 = qy * cz - qx * sz, z0 = qz * cz + qw * sz, w0 = qw * cz - qz * sz;
    qx = x0; qy = y0; qz = z0; qw = w0;
  }
  let ox = qx * c + qw * s, oy = qy * c + qz * s, oz = qz * c - qy * s, ow = qw * c - qx * s;
  if (i === THUMB) {
    const y = ((left ? 1 : -1) * a[THUMB_ROLL]!) / 2, sy = Math.sin(y), cy = Math.cos(y);
    const x0 = ox * cy - oz * sy, y0 = oy * cy + ow * sy, z0 = oz * cy + ox * sy, w0 = ow * cy - oy * sy;
    ox = x0; oy = y0; oz = z0; ow = w0;
  }
  return out.set(ox, oy, oz, ow);
}

/** Within what a hand can do. */
export function within(a: HandAngles): HandAngles {
  for (let i = 0; i < ANGLES; i++) a[i] = Math.min(MOST[i]!, Math.max(LEAST[i]!, a[i]!));
  return a;
}

const M = new THREE.Matrix4(), I = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);

export class HandShape {
  /** each joint's place and turn in the one before it (the hand for a knuckle), in a flat hand; metres of a body as made */
  readonly at: THREE.Vector3[] = [];
  readonly flat: THREE.Quaternion[] = [];
  /** how thick the hand's skin is spread: points in the hand's own frame, each with its joints (0 the hand, 1 + joint) and their shares */
  points = 0;
  skin = new Float32Array(0);
  /** the skin's triangles, by its points */
  readonly faces: number[] = [];
  private who = new Uint8Array(0);
  private share = new Float32Array(0);
  /** the skin's samples, two points each (the same twice: a point; or the ends of a side, its middle being meant) */
  readonly pairs: number[] = [];
  /** the palm's samples, and each joint's: all of them, and a few spread over the side that touches what's held, for searching with */
  readonly palm: number[] = [];
  readonly all: number[][] = Array.from({ length: 15 }, () => []);
  readonly few: number[][] = [];
  palmFew: number[] = [];
  /** how the hand lies on the forearm in the body as made */
  readonly wrist = new THREE.Quaternion();
  /** from the wrist to the middle finger's knuckle */
  readonly palmLength: number;

  constructor(mesh: THREE.SkinnedMesh, readonly left: boolean) {
    const { bones, boneInverses } = mesh.skeleton, side = left ? "l" : "r", index = new Map(bones.map((b, i) => [b.name, i]));
    const hand = index.get(`hand_${side}`), ids = FINGERS.flatMap(f => [1, 2, 3].map(j => index.get(`${f}_0${j}_${side}`)));
    if (hand === undefined || ids.some(i => i === undefined)) throw new Error("a body without hands");
    ids.forEach((id, i) => {
      const up = i % 3 ? ids[i - 1]! : hand, p = new THREE.Vector3(), q = new THREE.Quaternion();
      M.copy(boneInverses[up]!).multiply(I.copy(boneInverses[id!]!).invert()).decompose(p, q, S);
      this.at.push(p); this.flat.push(q);
    });
    this.palmLength = this.at[3]!.length();
    const fore = index.get(`lowerarm_${side}`);
    if (fore !== undefined) M.copy(boneInverses[fore]!).multiply(I.copy(boneInverses[hand]!).invert()).decompose(P, this.wrist, S);
    this.read(mesh, hand, ids as number[], index);
  }

  /** the skin: whatever of the mesh goes with the hand or a finger, the hand itself only where it's all hand (no cuff, no watch) */
  private read(mesh: THREE.SkinnedMesh, hand: number, ids: number[], index: Map<string, number>): void {
    const g = mesh.geometry, pos = g.getAttribute("position"), bone = g.getAttribute("skinIndex"), wgt = g.getAttribute("skinWeight"), kind = g.getAttribute("aMeta"), ix = g.index;
    if (!pos || !bone || !wgt || !ix) return;
    const joint = new Map<number, number>([[hand, 0]]), side = this.left ? "l" : "r";
    ids.forEach((id, i) => joint.set(id, i + 1));
    FINGERS.forEach((f, i) => { const leaf = index.get(`${f}_04_leaf_${side}`); if (leaf !== undefined) joint.set(leaf, i * 3 + 3); });
    const put: number[] = [], who: number[] = [], share: number[] = [], main: number[] = [], here = new Map<number, number>();
    const toHand = M.copy(mesh.skeleton.boneInverses[hand]!).multiply(mesh.bindMatrix);
    const ofHand = new Uint8Array(256), bones = bone.array, each = bone.itemSize;
    for (const id of joint.keys()) ofHand[id] = 1;
    // (most of a body's points are nowhere near its hands: passed over quickly, it's thousands)
    const quick = !(bone as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute && each === 4;
    for (let i = 0; i < pos.count; i++) {
      if (quick && !(ofHand[bones[i * 4]!] || ofHand[bones[i * 4 + 1]!] || ofHand[bones[i * 4 + 2]!] || ofHand[bones[i * 4 + 3]!])) continue;
      // (skin: what everybody's own is, not a ring or a sleeve; material.ts's slot 1)
      if (kind && kind.getX(i) !== 1) continue;
      let all = 0, best = 0, bestAt = 0;
      const js = [0, 0, 0, 0], ws = [0, 0, 0, 0];
      for (let c = 0; c < 4; c++) {
        const w = wgt.getComponent(i, c), j = joint.get(bone.getComponent(i, c));
        if (!w || j === undefined) continue;
        js[c] = j; ws[c] = w; all += w;
        if (w > best) { best = w; bestAt = j; }
      }
      if (all < 0.97) continue;
      P.fromBufferAttribute(pos, i).applyMatrix4(toHand);
      here.set(i, main.length);
      put.push(P.x, P.y, P.z); who.push(...js); share.push(...ws.map(w => w / all)); main.push(bestAt);
    }
    this.points = main.length;
    this.skin = Float32Array.from(put); this.who = Uint8Array.from(who); this.share = Float32Array.from(share);
    // how each point faces: toward the palm's side or the back
    const n = new Float32Array(put.length), sides = new Set<number>(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let t = 0; t < ix.count; t += 3) {
      const i = here.get(ix.getX(t)), j = i === undefined ? undefined : here.get(ix.getX(t + 1)), l = j === undefined ? undefined : here.get(ix.getX(t + 2));
      if (l === undefined) continue;
      this.faces.push(i!, j!, l!);
      a.fromArray(this.skin, i! * 3); b.fromArray(this.skin, j! * 3).sub(a); c.fromArray(this.skin, l! * 3).sub(a);
      b.cross(c);
      for (const v of [i!, j!, l!]) { n[v * 3] = n[v * 3]! + b.x; n[v * 3 + 1] = n[v * 3 + 1]! + b.y; n[v * 3 + 2] = n[v * 3 + 2]! + b.z; }
      for (const [u, v] of [[i!, j!], [j!, l!], [l!, i!]] as const) sides.add(Math.min(u, v) * 65536 + Math.max(u, v));
    }
    const out = this.left ? 1 : -1;
    const near: number[][] = Array.from({ length: 15 }, () => []);
    const add = (u: number, v: number) => {
      const s = this.pairs.length / 2, m = main[u]!, x = (n[u * 3]! / Math.hypot(n[u * 3]!, n[u * 3 + 1]!, n[u * 3 + 2]!) || 0) * out;
      this.pairs.push(u, v);
      if (!m) { if (x > 0.35 && this.skin[u * 3 + 1]! > this.palmLength * 0.3) this.palm.push(s); return; }
      this.all[m - 1]!.push(s);
      if (x > -0.3 || m > THUMB) near[m - 1]!.push(s);
    };
    for (let i = 0; i < main.length; i++) add(i, i);
    // (and between them, where they're far enough apart for something to come between)
    for (const s of sides) {
      const u = Math.floor(s / 65536), v = s % 65536, d = Math.hypot(this.skin[u * 3]! - this.skin[v * 3]!, this.skin[u * 3 + 1]! - this.skin[v * 3 + 1]!, this.skin[u * 3 + 2]! - this.skin[v * 3 + 2]!);
      if (d > 0.004) add(u, v);
    }
    this.palmFew = this.spread(this.palm, 40);
    near.forEach((list, i) => this.few.push(this.spread(list, i < THUMB ? 16 : i === THUMB ? 14 : 20)));
  }

  /** `n` of these samples, as far from each other as can be */
  private spread(list: number[], n: number): number[] {
    if (list.length <= n) return list.slice();
    const at = list.map(s => { const u = this.pairs[s * 2]! * 3, v = this.pairs[s * 2 + 1]! * 3; return [0, 1, 2].map(c => (this.skin[u + c]! + this.skin[v + c]!) / 2); }), far = at.map(() => Infinity), out: number[] = [];
    for (let k = 0, next = 0; k < n; k++) {
      const p = at[next]!;
      out.push(list[next]!);
      let most = -1;
      at.forEach((q, i) => { far[i] = Math.min(far[i]!, (q[0]! - p[0]!) ** 2 + (q[1]! - p[1]!) ** 2 + (q[2]! - p[2]!) ** 2); if (far[i]! > most) { most = far[i]!; next = i; } });
    }
    return out;
  }

  /** each joint's move from the flat hand to the pose last set: sixteen 3 by 4 matrices, the hand's own (none) first */
  readonly moves = new Float32Array(16 * 12);
  /** and each joint's place and turn in the hand's frame then */
  readonly posed: THREE.Matrix4[] = Array.from({ length: 15 }, () => new THREE.Matrix4());
  private rest: THREE.Matrix4[] | null = null;

  /** Pose it: all of it, or finger `f` alone. */
  pose(a: ArrayLike<number>, f = -1): void {
    this.rest ??= this.flat.map((_, i) => new THREE.Matrix4().compose(this.at[i]!, this.flat[i]!, ONE)).map((m, i, all) => { if (i % 3) m.premultiply(all[i - 1]!); return m; }).map(m => m.clone().invert());
    if (f < 0) { this.moves.fill(0, 0, 12); this.moves[0] = this.moves[5] = this.moves[10] = 1; }
    for (let i = f < 0 ? 0 : f * 3, end = f < 0 ? 15 : i + 3; i < end; i++) {
      const m = this.posed[i]!.compose(this.at[i]!, jointTurn(Q, this.flat[i]!, i, a, this.left), ONE);
      if (i % 3) m.premultiply(this.posed[i - 1]!);
      const e = M.multiplyMatrices(m, this.rest[i]!).elements, o = (i + 1) * 12;
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) this.moves[o + r * 4 + c] = e[c * 4 + r]!;
    }
  }

  /** Where the middle of sample `s` is, in the hand's frame, as posed. */
  sample(s: number, out: THREE.Vector3): THREE.Vector3 {
    const u = this.pairs[s * 2]!, v = this.pairs[s * 2 + 1]!;
    out.set(0, 0, 0);
    this.add(u, u === v ? 1 : 0.5, out);
    if (u !== v) this.add(v, 0.5, out);
    return out;
  }

  private add(i: number, k: number, out: THREE.Vector3): void {
    const x = this.skin[i * 3]!, y = this.skin[i * 3 + 1]!, z = this.skin[i * 3 + 2]!, m = this.moves;
    for (let c = i * 4; c < i * 4 + 4; c++) {
      const w = this.share[c]! * k;
      if (!w) continue;
      const o = this.who[c]! * 12;
      out.x += w * (m[o]! * x + m[o + 1]! * y + m[o + 2]! * z + m[o + 3]!);
      out.y += w * (m[o + 4]! * x + m[o + 5]! * y + m[o + 6]! * z + m[o + 7]!);
      out.z += w * (m[o + 8]! * x + m[o + 9]! * y + m[o + 10]! * z + m[o + 11]!);
    }
  }
}

const LEAST_POINTS = 60;
/** the hands of a shape of body, by its geometry (every one drawn from it has them) */
const SHAPES = new WeakMap<THREE.BufferGeometry, [HandShape, HandShape] | null>();

/** The left and right hand of `c`, as its body is drawn now (null: it has none). */
export function shapesOf(c: Character): [HandShape, HandShape] | null {
  const mesh = c.drawnAs, g = mesh?.geometry;
  if (!mesh || !g?.getAttribute("skinIndex")) return null;
  let s = SHAPES.get(g);
  if (s === undefined) {
    try { s = [new HandShape(mesh, true), new HandShape(mesh, false)]; } catch { s = null; }
    // (seen from far off a hand's a few triangles: nothing to work a hold out from)
    if (s && (s[0].points < LEAST_POINTS || s[1].points < LEAST_POINTS)) s = null;
    SHAPES.set(g, s);
  }
  return s;
}
