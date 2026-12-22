import * as THREE from "three";

/**
 * A body's bones, worked out quickly. Asked where a bone is, three.js works out everything it hangs from
 * again, and told that one has moved, everything that hangs from it, one call each; and each turn it's
 * given is worked out a second time as three angles nobody reads. A street full of people does that some
 * hundred thousand times a second. So a body's bones do the same here, in one go, along a list.
 *
 * The answers are the same (a bone's place in the world is always up to date when it's asked for); only
 * `rotation` isn't: a bone's turn is its quaternion.
 */
interface Listed extends THREE.Object3D {
  /** the body's bones, each before those that hang from it: this one's place, and where those that hang from it end */
  line: Listed[];
  at: number;
  past: number;
  /** how many of its children are in the list too */
  kids: number;
  /** (the first one) nobody's looking at them: left as they are when the whole scene's worked out */
  asleep?: boolean;
}

const quiet = () => {};

/** Have everything from `top` down to the last bone work itself out like that. (Once, before it's used.) */
export function quicken(top: THREE.Object3D): void {
  const line: Listed[] = [];
  const add = (o: Listed): boolean => {
    const at = line.push(o) - 1;
    let bones = (o as unknown as THREE.Bone).isBone === true, kids = 0;
    for (const c of o.children) if (!(c as THREE.Mesh).isMesh && add(c as Listed)) { kids++; bones = true; }
    if (!bones) { line.length = at; return false; }
    Object.assign(o, { line, at, past: line.length, kids, updateMatrixWorld: down, updateWorldMatrix: both, getWorldPosition: placeOf, getWorldQuaternion: turnOf });
    (o.quaternion as unknown as { _onChange(f: () => void): void })._onChange(quiet);
    return true;
  };
  add(top as Listed);
}

/** Where `o` is in the world, from where what it hangs from is (taken as it is). */
export function put(o: THREE.Object3D): void {
  const q = o.quaternion, s = o.scale, t = o.position, m = o.matrix.elements, w = o.matrixWorld.elements, p = o.parent!.matrixWorld.elements;
  const x = q.x, y = q.y, z = q.z, r = q.w, x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = r * x2, wy = r * y2, wz = r * z2, sx = s.x, sy = s.y, sz = s.z;
  const a0 = (1 - (yy + zz)) * sx, a1 = (xy + wz) * sx, a2 = (xz - wy) * sx, b0 = (xy - wz) * sy, b1 = (1 - (xx + zz)) * sy, b2 = (yz + wx) * sy;
  const c0 = (xz + wy) * sz, c1 = (yz - wx) * sz, c2 = (1 - (xx + yy)) * sz, tx = t.x, ty = t.y, tz = t.z;
  m[0] = a0; m[1] = a1; m[2] = a2; m[4] = b0; m[5] = b1; m[6] = b2; m[8] = c0; m[9] = c1; m[10] = c2; m[12] = tx; m[13] = ty; m[14] = tz;
  const p0 = p[0]!, p1 = p[1]!, p2 = p[2]!, p4 = p[4]!, p5 = p[5]!, p6 = p[6]!, p8 = p[8]!, p9 = p[9]!, p10 = p[10]!;
  w[0] = p0 * a0 + p4 * a1 + p8 * a2; w[1] = p1 * a0 + p5 * a1 + p9 * a2; w[2] = p2 * a0 + p6 * a1 + p10 * a2;
  w[4] = p0 * b0 + p4 * b1 + p8 * b2; w[5] = p1 * b0 + p5 * b1 + p9 * b2; w[6] = p2 * b0 + p6 * b1 + p10 * b2;
  w[8] = p0 * c0 + p4 * c1 + p8 * c2; w[9] = p1 * c0 + p5 * c1 + p9 * c2; w[10] = p2 * c0 + p6 * c1 + p10 * c2;
  w[12] = p0 * tx + p4 * ty + p8 * tz + p[12]!; w[13] = p1 * tx + p5 * ty + p9 * tz + p[13]!; w[14] = p2 * tx + p6 * ty + p10 * tz + p[14]!;
  o.matrixWorldNeedsUpdate = false;
}

/** Leave a body's bones out when the scene they're in is worked out, or not any more. (One that's asked for is worked out all the same.) */
export function sleep(top: THREE.Object3D, yes: boolean): void { (top as Listed).asleep = yes; }

/** it and everything that hangs from it (what's been put in its hands too) */
function down(this: Listed): void {
  if (this.asleep) return;
  const { line, past } = this;
  for (let i = this.at; i < past; i++) {
    const o = line[i]!, c = o.children;
    put(o);
    if (c.length !== o.kids) for (let k = 0; k < c.length; k++) if ((c[k] as Listed).line !== line) c[k]!.updateMatrixWorld(true);
  }
}

/** it and everything it hangs from */
function up(o: Listed): void {
  if (o.at) up(o.parent as Listed);
  else o.parent?.updateWorldMatrix(true, false);
  put(o);
}

function both(this: Listed, parents: boolean, children: boolean): void {
  if (parents) up(this); else put(this);
  if (children) down.call(this);
}

function placeOf(this: Listed, out: THREE.Vector3): THREE.Vector3 {
  up(this);
  return out.setFromMatrixPosition(this.matrixWorld);
}

function turnOf(this: Listed, out: THREE.Quaternion): THREE.Quaternion {
  up(this);
  return turned(this, out);
}

/** Which way `o` is turned in the world, as its matrix has it now (nothing about a body is mirrored). */
export function turned(o: THREE.Object3D, out: THREE.Quaternion): THREE.Quaternion {
  const e = o.matrixWorld.elements;
  const i = 1 / Math.sqrt(e[0]! * e[0]! + e[1]! * e[1]! + e[2]! * e[2]!), j = 1 / Math.sqrt(e[4]! * e[4]! + e[5]! * e[5]! + e[6]! * e[6]!), k = 1 / Math.sqrt(e[8]! * e[8]! + e[9]! * e[9]! + e[10]! * e[10]!);
  const a = e[0]! * i, b = e[4]! * j, c = e[8]! * k, d = e[1]! * i, f = e[5]! * j, g = e[9]! * k, h = e[2]! * i, l = e[6]! * j, m = e[10]! * k, t = a + f + m;
  if (t > 0) { const s = 0.5 / Math.sqrt(t + 1); return out.set((l - g) * s, (c - h) * s, (d - b) * s, 0.25 / s); }
  if (a > f && a > m) { const s = 2 * Math.sqrt(1 + a - f - m); return out.set(0.25 * s, (b + d) / s, (c + h) / s, (l - g) / s); }
  if (f > m) { const s = 2 * Math.sqrt(1 + f - a - m); return out.set((b + d) / s, 0.25 * s, (g + l) / s, (c - h) / s); }
  const s = 2 * Math.sqrt(1 + m - a - f);
  return out.set((c + h) / s, (g + l) / s, 0.25 * s, (d - b) / s);
}
