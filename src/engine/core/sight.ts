import * as THREE from "three";
import { Skyline } from "./skyline";

/** buildings as what they hide: for each, whose it is, where its outline begins in `rows` (its corners' x, z) and how many corners it has, its top, and a circle round it */
export interface Cover {
  rows: Float32Array;
  n: number;
  of: Uint16Array;
  first: Uint32Array;
  corners: Uint16Array;
  /** four each: middle x, z, how far its corners are, its top */
  round: Float32Array;
  /** the ones that hide nothing just now (opened: they've windows to look through) */
  open: ReadonlySet<number> | null;
}

/** from rows end to end (blocks/draw.ts `covers`): whose, corners, top, then the corners */
export function coverOf(rows: Float32Array, open: ReadonlySet<number> | null = null): Cover {
  let n = 0;
  for (let q = 0; q < rows.length; q += 3 + rows[q + 1]! * 2) n++;
  const c: Cover = { rows, n, of: new Uint16Array(n), first: new Uint32Array(n), corners: new Uint16Array(n), round: new Float32Array(n * 4), open };
  for (let q = 0, k = 0; k < n; k++) {
    const m = rows[q + 1]!, a = q + 3;
    let x = 0, z = 0, r = 0;
    for (let i = 0; i < m; i++) { x += rows[a + i * 2]! / m; z += rows[a + i * 2 + 1]! / m; }
    for (let i = 0; i < m; i++) r = Math.max(r, Math.hypot(rows[a + i * 2]! - x, rows[a + i * 2 + 1]! - z));
    c.of[k] = rows[q]!; c.first[k] = a; c.corners[k] = m;
    c.round.set([x, z, r + 0.1, rows[q + 2]!], k * 4);
    q = a + m * 2;
  }
  return c;
}

/** buildings nearer than this are looked at for what they hide, m (the farther, the less they add) */
export const COVER_FAR = 420;
/** the eye higher over the ground than this looks down on it all: nothing's worked out */
const ALOFT = 90;
/** nearer than this a thing's shadow may show round the corner that it's behind itself (the sun's shadows reach some 65 m), m */
export const SHADED = 80;

/**
 * What the player's camera can see past the buildings (skyline.ts), for whatever draws a lot. It's for that camera's
 * picture alone: the sun's view, the phone's lens and the mirrors see it all.
 */
export class Sight {
  readonly skyline = new Skyline();
  /** the camera it's worked out for */
  private camera: THREE.Camera | null = null;
  /** that camera's picture's being drawn now, and the view three.js asks its meshes about */
  private drawing = false;
  private view: THREE.Frustum | null = null;
  /** false: everything's drawn (to compare) */
  enabled = true;
  /** last frame's: how long the working out took, ms; buildings that hide something; meshes left out */
  readonly stats = { ms: 0, covers: 0, hidden: 0 };

  /** what's hidden from a camera (null: nothing, as far as it's known) */
  of(camera: THREE.Camera): Skyline | null {
    if (!this.enabled || camera !== this.camera || !this.skyline.on) return null;
    // (it's been moved since: whatever was hidden may not be)
    const e = camera.matrixWorld.elements, i = this.skyline.eye, dx = e[12]! - i.x, dy = e[13]! - i.y, dz = e[14]! - i.z;
    return dx * dx + dy * dy + dz * dz < 0.0025 ? this.skyline : null;
  }

  /** Is a thing (in a ball) wholly behind buildings, and too far off for its shadow to show? For what's drawn in the picture and the shadows both, and for what needn't move unseen. */
  far(ball: THREE.Sphere): boolean {
    const s = this.skyline, c = ball.center, r = ball.radius;
    if (!s.on || !this.enabled) return false;
    const dx = c.x - s.eye.x, dz = c.z - s.eye.z;
    return dx * dx + dz * dz > (SHADED + r) ** 2 && s.hides(c.x, c.z, r, c.y + r);
  }

  /** Worked out for where the camera is now, once a frame and before anything's drawn. `covers`: the buildings round it; `height`: over the ground. */
  look(camera: THREE.PerspectiveCamera, covers: Iterable<Cover>, height = 0): void {
    const t0 = performance.now(), s = this.skyline;
    this.camera = camera;
    s.on = false;
    this.stats.covers = this.stats.hidden = 0;
    if (!this.enabled || height > ALOFT) return;
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements, ex = e[12]!, ez = e[14]!;
    s.begin(ex, e[13]!, ez);
    const [mid, half] = across(camera), full = half >= Math.PI;
    for (const c of covers) {
      const R = c.round;
      for (let k = 0, q = 0; k < c.n; k++, q += 4) {
        const dx = R[q]! - ex, dz = R[q + 1]! - ez, r = R[q + 2]!, d2 = dx * dx + dz * dz;
        if (d2 > (COVER_FAR + r) ** 2) continue;
        if (!full && d2 > r * r) {
          let a = Math.atan2(dz, dx) - mid;
          if (a > Math.PI) a -= 2 * Math.PI; else if (a < -Math.PI) a += 2 * Math.PI;
          if (Math.abs(a) - Math.asin(r / Math.sqrt(d2)) > half) continue;
        }
        if (c.open?.has(c.of[k]!)) continue;
        s.addRing(c.rows, c.first[k]!, c.corners[k]!, R[q + 3]!);
      }
    }
    s.end();
    s.on = s.count > 0;
    this.stats.covers = s.count;
    this.stats.ms = performance.now() - t0;
  }

  /** a picture's begun (three.js tells its scene, before it asks what's in view) */
  begin(camera: THREE.Camera): void { this.drawing = this.of(camera) !== null; this.view = null; }
  /** … and it's done */
  done(): void { this.drawing = false; this.view = null; }

  /** in this camera's picture, asked through this view: may a mesh be left out? (the first view asked about is the picture's; the shadows' are others) */
  leaves(view: THREE.Frustum, ball: THREE.Sphere, box?: () => THREE.Box3 | null): boolean {
    if (!this.drawing) return false;
    if (view !== (this.view ??= view)) return false;
    const c = ball.center, s = this.skyline;
    let hid = s.hides(c.x, c.z, ball.radius, c.y + ball.radius);
    // (a wide flat thing, such as a piece of the ground, isn't as high as it's wide)
    if (!hid && box && ball.radius > 4) { const b = box(); hid = !!b && s.hidesBox(b.min.x, b.min.z, b.max.x, b.max.z, b.max.y); }
    if (hid) this.stats.hidden++;
    return hid;
  }

  /** (gone: nothing's hidden) */
  forget(): void { this.skyline.on = false; this.camera = null; this.done(); }
}
export const SIGHT = new Sight();

const F = new THREE.Vector3(), BALL = new THREE.Sphere(), BOX = new THREE.Box3();
let asked: THREE.Mesh | null = null;
/** the box round the mesh that's asked about, in the world (null: it moves by its bones, or it's many) */
const boxOf = (): THREE.Box3 | null => {
  const m = asked as THREE.Mesh & { isSkinnedMesh?: boolean; isInstancedMesh?: boolean };
  if (m.isSkinnedMesh || m.isInstancedMesh || m.geometry.type === "InstancedBufferGeometry" || m.morphTargetInfluences) return null;
  if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
  // (a mesh that its shader spreads out has a wider ball than its corners say)
  const b = m.geometry.boundingBox!, s = m.geometry.boundingSphere;
  if (b.isEmpty() || !s || s.radius > b.min.distanceTo(b.max) * 0.51 + 0.01) return null;
  return BOX.copy(b).applyMatrix4(m.matrixWorld);
};
/** which way a camera looks over the ground (as an angle from x to z), and how far to either side it sees (π: all round) */
export function across(camera: THREE.PerspectiveCamera): [mid: number, half: number] {
  const m = camera.matrixWorld.elements, up = Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2), side = up * camera.aspect;
  // (straight up or down in the picture: all round)
  const f = F.set(-m[8]!, -m[9]!, -m[10]!), pitch = Math.asin(Math.min(1, Math.abs(f.y) / f.length()));
  if (pitch + Math.atan(Math.hypot(up, side)) >= Math.PI / 2 - 0.02) return [0, Math.PI];
  const mid = Math.atan2(f.z, f.x);
  let half = 0;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x = f.x + m[0]! * side * sx + m[4]! * up * sy, z = f.z + m[2]! * side * sx + m[6]! * up * sy;
    let a = Math.atan2(z, x) - mid;
    if (a > Math.PI) a -= 2 * Math.PI; else if (a < -Math.PI) a += 2 * Math.PI;
    half = Math.max(half, Math.abs(a));
  }
  return [mid, Math.min(Math.PI, half + 0.03)];
}

let fitted = false;
/** Have three.js leave out of the player's picture every mesh that's wholly behind buildings. Once is for good. */
export function fitSight(scene: THREE.Scene): void {
  const before = scene.onBeforeRender, after = scene.onAfterRender;
  scene.onBeforeRender = function (this: THREE.Scene, ...a: Parameters<typeof before>) { before.apply(this, a); SIGHT.begin(a[2]); };
  scene.onAfterRender = function (this: THREE.Scene, ...a: Parameters<typeof after>) { SIGHT.done(); after.apply(this, a); };
  if (fitted) return;
  fitted = true;
  const proto = THREE.Mesh.prototype as unknown as { intersectsFrustum(v: THREE.Frustum): boolean }, was = proto.intersectsFrustum;
  proto.intersectsFrustum = function (this: THREE.Mesh & { boundingSphere?: THREE.Sphere | null }, view: THREE.Frustum): boolean {
    if (!was.call(this, view)) return false;
    // (its ball as three.js has it: it's just made sure there is one)
    const own = this.boundingSphere !== undefined ? this.boundingSphere : this.geometry.boundingSphere;
    asked = this;
    return !own || !SIGHT.leaves(view, BALL.copy(own).applyMatrix4(this.matrixWorld), boxOf);
  };
}
