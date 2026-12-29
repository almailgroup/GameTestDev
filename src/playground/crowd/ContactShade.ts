import * as THREE from "three";
import { ENV } from "../../world/env/shared";

/**
 * The shade a body keeps off the ground it stands on: a soft dark patch round the feet, under
 * everybody on foot, in one draw for all of them.
 *
 * It's the sky's light a body keeps off the ground, not the sun's (that's their shadow, which the
 * sun's map draws). So where the sun reaches the ground the patch is faint, the sky being a small
 * share of the light there, and in a building's shade, under cloud and at night under the lamps,
 * which throw no shadows, it's what stands people on the ground. The patch asks the sun's map which
 * it is, pixel by pixel.
 */

/** how many people at most, and how far off the last of them (m): it fades out before that */
const MOST = 64, FAR = 45;
/** half as wide as a pair of shoulders and half as deep as a stride, with the soft edge (m); how dark its middle is where there's no sun */
const ACROSS = 0.46, ALONG = 0.36, DARK = 0.5;
/** over the ground by this, m: or it would flicker in it */
const LIFT = 0.012;

/** where a patch's light is all the sky's: 1; in full sun, the sky's share of what reaches level ground */
export function skyShare(): number {
  const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const sky = lum(ENV.lightSky.value), sun = lum(ENV.lightCol.value) * Math.max(ENV.lightDir.value.y, 0);
  return sky + sun > 1e-6 ? sky / (sky + sun) : 1;
}

/** somebody who may stand on the ground: the crowd's walkers are these */
export interface Stander { c: { root: THREE.Object3D }; away?: boolean }
/** somebody else: the player. Whether they're on foot just now, and how far off the ground their feet are (a jump, a ledge: m; none given, on it) */
export interface Other { root: THREE.Object3D; onFoot: () => boolean; up?: () => number }

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

/**
 * three.js names whatever it makes from Math.random. The shade is made in the middle of a game, whenever a scene first
 * asks for it, and must take nothing from the dice the game throws (a test that seeds them had its whole day changed
 * by these four throws): what's made here is named from a count of its own.
 */
let made = 0;
function quietly<T>(make: () => T): T {
  const dice = Math.random;
  Math.random = () => (made = (made * 1664525 + 1013904223) >>> 0) / 4294967296;
  try { return make(); } finally { Math.random = dice; }
}

export class ContactShade {
  readonly mesh: THREE.InstancedMesh;
  private readonly strength: THREE.InstancedBufferAttribute;
  private readonly sky = { value: 1 };
  /** others than the crowd's: the player */
  readonly others: Other[] = [];
  /** how many patches so far this frame, how far off each is, and which is the furthest once there's no room left */
  private n = 0;
  private readonly far = new Float32Array(MOST);
  private last = -1;

  constructor(scene: THREE.Scene) {
    this.strength = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1);
    this.strength.setUsage(THREE.DynamicDrawUsage);
    this.mesh = quietly(() => {
      // (a square lying on the ground: x across, z along, its middle at the feet)
      const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
      g.setAttribute("aStrength", this.strength);
      const m = new THREE.ShadowMaterial({ color: 0x000000, opacity: DARK, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      m.onBeforeCompile = shader => {
        shader.uniforms.uSkyShare = this.sky;
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", "#include <common>\nattribute float aStrength;\nvarying vec3 vPatch;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPatch = vec3( uv * 2.0 - 1.0, aStrength );");
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\nuniform float uSkyShare;\nvarying vec3 vPatch;")
          // (darkest in the middle, nothing at the rim; and of the light here, only the sky's share is kept off)
          .replace("gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );", `float soft = 1.0 - smoothstep( 0.0, 1.0, length( vPatch.xy ) );
	gl_FragColor = vec4( color, opacity * vPatch.z * soft * soft * mix( 1.0, uSkyShare, getShadowMask() ) );`);
      };
      m.customProgramCacheKey = () => "contact-shade";
      return new THREE.InstancedMesh(g, m, MOST);
    });
    const mesh = this.mesh;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    // (before glass and water, which don't write depth and would be darkened through)
    mesh.renderOrder = -1;
    scene.add(mesh);
  }

  /** One more patch, under `root`, whose feet are `up` off the ground: the nearest ones are kept if there are too many. */
  private put(root: THREE.Object3D, eye: THREE.Vector3, up: number): void {
    if (!root.visible) return;
    const p = root.position, far = Math.hypot(p.x - eye.x, p.z - eye.z);
    if (far > FAR) return;
    let at = this.n;
    if (at >= MOST) {
      // (full: this one takes the furthest one's place if it's nearer. Which is furthest is looked for once, and again when it's replaced)
      if (this.last < 0) { this.last = 0; for (let i = 1; i < MOST; i++) if (this.far[i]! > this.far[this.last]!) this.last = i; }
      if (far >= this.far[this.last]!) return;
      at = this.last;
      this.last = -1;
    } else this.n++;
    this.far[at] = far;
    // (off the ground, a jump: the patch stays on the ground, wider and fainter the higher they are, and gone by a man's height)
    const high = Math.max(up, 0), wide = 1 + 0.5 * Math.min(high, 2);
    M.compose(P.set(p.x, p.y - high + LIFT, p.z), Q.setFromAxisAngle(UP, root.rotation.y), S.set(ACROSS * root.scale.x * wide, 1, ALONG * root.scale.z * wide));
    this.mesh.setMatrixAt(at, M);
    this.strength.array[at] = (1 - THREE.MathUtils.smoothstep(far, FAR * 0.7, FAR)) * (1 - THREE.MathUtils.smoothstep(high, 0.1, 1.8));
  }

  /** Once a frame: under everybody on foot within sight of `eye`. */
  update(people: Iterable<Stander>, eye: THREE.Vector3): void {
    this.sky.value = skyShare();
    this.n = 0;
    this.last = -1;
    for (const w of people) if (!w.away) this.put(w.c.root, eye, 0);
    for (const o of this.others) if (o.onFoot()) this.put(o.root, eye, o.up ? o.up() : 0);
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.strength.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const shades = new WeakMap<THREE.Scene, ContactShade>();
/** The one for a scene (made when first asked for). */
export function contactShade(scene: THREE.Scene): ContactShade {
  let s = shades.get(scene);
  if (!s) shades.set(scene, s = new ContactShade(scene));
  return s;
}
