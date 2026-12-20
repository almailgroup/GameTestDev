import * as THREE from "three";
import { ENV } from "../env/shared";
import { PART, type LampSpot } from "./carMesh";

/**
 * What lit lamps do to the air and the road (there's no bloom pass in the game, so it's drawn):
 *
 * - `CarGlow`: a soft halo round each lit lamp, as a camera sees one at night: a bright core, a wide
 *   faint skirt, a thin horizontal streak; strongest seen head-on, gone from behind the lamp. One
 *   instanced mesh of camera-facing quads, additive, for every lamp of every vehicle.
 * - `RoadPools`: the pool of light a pair of headlamps throws on the road ahead (two lobes, brighter
 *   near, fading out over 25 m), and the red wash behind a braking car. Additive quads lying on the
 *   road under each of the nearest vehicles.
 */

/** the state of one vehicle's lamps (0 … 1 each; indicator +1 left, −1 right) */
export interface LampLevels { head: number; brake: number; reverse: number; indicator?: number }

const HALO_VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec3 iDir;
attribute vec4 iCol;
uniform float uFar;
varying vec2 vUv;
varying vec3 vCol;
void main() {
  vec3 wp = (modelMatrix * vec4(iPos, 1.0)).xyz;
  vec3 wd = normalize((modelMatrix * vec4(iDir, 0.0)).xyz);
  vec3 toCam = cameraPosition - wp;
  float d = max(0.01, length(toCam));
  vec3 v = toCam / d;
  // (seen from in front of the lamp: full; from the side: a little; from behind: none)
  float k = smoothstep(-0.15, 0.55, dot(wd, v));
  float fade = 1.0 - smoothstep(uFar * 0.4, uFar, d);
  // (a halo grows a little with distance, so far lamps still read as lamps, not specks)
  float size = iCol.w * (1.0 + d * 0.012);
  vec4 mv = viewMatrix * vec4(wp + v * min(0.35, d * 0.5), 1.0);
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
  vUv = position.xy;
  vCol = iCol.rgb * k * fade;
  if (k * fade <= 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const HALO_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec3 vCol;
void main() {
  float r2 = dot(vUv, vUv);
  if (r2 > 1.0) discard;
  float core = exp(-r2 * 38.0), skirt = exp(-r2 * 5.5) * 0.32, streak = exp(-vUv.y * vUv.y * 420.0) * exp(-vUv.x * vUv.x * 2.2) * 0.22;
  float a = (core + skirt + streak) * (1.0 - r2);
  gl_FragColor = vec4(vCol * a, 1.0);
}`;

const HEAD_C = new THREE.Color(1.0, 0.93, 0.8), RED_C = new THREE.Color(1.0, 0.07, 0.04), WHITE_C = new THREE.Color(0.95, 0.95, 1.0), AMBER_C = new THREE.Color(1.0, 0.5, 0.08);

/** the indicators' flash, as the material has it (0 … 1) */
export function blinkAt(time: number): number {
  const s = Math.sin(time * 9.4);
  const t = Math.max(0, Math.min(1, (s + 0.25) / 0.6));
  return t * t * (3 - 2 * t);
}

/**
 * A lamp switching on or off as a real one seems to: a ramp (`t`, 0 … 1) moved towards `target` at
 * `1 / rise` a second going up and `1 / fall` coming down; show it through `lampLevel`, which eases
 * both ends. Brake lamps: on in about 0.1 s, off in about 0.2 s (an LED's own switch is instant, but
 * the lens, the eye and a camera's exposure all lag, and a filament lamp takes about that long).
 */
export function stepLamp(t: number, target: number, dt: number, rise = 0.1, fall = 0.2): number {
  if (target > t) return Math.min(target, t + dt / rise);
  if (target < t) return Math.max(target, t - dt / fall);
  return t;
}

/** How bright a lamp on a ramp of `t` (`stepLamp`) shows: eased in and out (0 … 1). */
export function lampLevel(t: number): number {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

/** how dark it is for lamps: night, or a dust storm or rain by day (0 … 1) */
export function lampDark(): number {
  return Math.max(ENV.night.value, ENV.dust.value.z * 0.85, ENV.wet.value * 0.6);
}

export class CarGlow {
  readonly mesh: THREE.InstancedMesh;
  private readonly pos: THREE.InstancedBufferAttribute;
  private readonly dir: THREE.InstancedBufferAttribute;
  private readonly col: THREE.InstancedBufferAttribute;
  private n = 0;
  readonly uniforms = { uFar: { value: 700 } };

  constructor(parent: THREE.Object3D, readonly max = 640) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.dir = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("iPos", this.pos);
    g.setAttribute("iDir", this.dir);
    g.setAttribute("iCol", this.col);
    const m = new THREE.ShaderMaterial({
      vertexShader: HALO_VERT, fragmentShader: HALO_FRAG, uniforms: this.uniforms,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: true, toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(g, m, max);
    this.mesh.name = "lamp glow";
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 10;
    parent.add(this.mesh);
  }

  begin(): void { this.n = 0; }

  /**
   * One vehicle's lamps: their spots (the vehicle's frame), its matrix (column-major, at `o`; null:
   * the spots are in the mesh's own frame), how its lamps are, and how dark it is (`dark`, 0 … 1).
   */
  add(lamps: readonly LampSpot[], m: ArrayLike<number> | null, o: number, s: LampLevels, dark = lampDark(), blink = blinkAt(ENV.time.value)): void {
    const day = 0.25 + 0.75 * dark;
    for (const l of lamps) {
      let c: THREE.Color, k: number, size = l.size;
      switch (l.part) {
        case PART.HEAD: c = HEAD_C; k = s.head * (0.15 + 0.85 * dark) * 0.85; size *= 1.5; break;
        case PART.TAIL: c = RED_C; k = (s.head * 0.32 * dark + s.brake * 0.85) * day; size *= 1.1; break;
        case PART.BRAKE: c = RED_C; k = s.brake * 0.7 * day; size *= 1.3; break;
        case PART.REVERSE: c = WHITE_C; k = s.reverse * 0.55 * day; size *= 1.4; break;
        case PART.IND_L: c = AMBER_C; k = (s.indicator ?? 0) > 0.5 ? blink * 0.75 * day : 0; size *= 2.2; break;
        case PART.IND_R: c = AMBER_C; k = (s.indicator ?? 0) < -0.5 ? blink * 0.75 * day : 0; size *= 2.2; break;
        default: continue;
      }
      if (k < 0.01 || this.n >= this.max) continue;
      const i = this.n++, p = l.p, d = l.dir;
      if (m) {
        this.pos.array[i * 3] = m[o]! * p[0] + m[o + 4]! * p[1] + m[o + 8]! * p[2] + m[o + 12]!;
        this.pos.array[i * 3 + 1] = m[o + 1]! * p[0] + m[o + 5]! * p[1] + m[o + 9]! * p[2] + m[o + 13]!;
        this.pos.array[i * 3 + 2] = m[o + 2]! * p[0] + m[o + 6]! * p[1] + m[o + 10]! * p[2] + m[o + 14]!;
        this.dir.array[i * 3] = m[o]! * d[0] + m[o + 4]! * d[1] + m[o + 8]! * d[2];
        this.dir.array[i * 3 + 1] = m[o + 1]! * d[0] + m[o + 5]! * d[1] + m[o + 9]! * d[2];
        this.dir.array[i * 3 + 2] = m[o + 2]! * d[0] + m[o + 6]! * d[1] + m[o + 10]! * d[2];
      } else {
        this.pos.array.set(p, i * 3);
        this.dir.array.set(d, i * 3);
      }
      this.col.array[i * 4] = c.r * k; this.col.array[i * 4 + 1] = c.g * k; this.col.array[i * 4 + 2] = c.b * k; this.col.array[i * 4 + 3] = size;
    }
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const a of [this.pos, this.dir, this.col]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const POOL_VERT = /* glsl */ `
attribute vec4 iPool;
varying vec2 vUv;
varying vec4 vPool;
varying float vFade;
uniform float uFar;
void main() {
  vUv = position.xz;
  vPool = iPool;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vFade = 1.0 - smoothstep(uFar * 0.5, uFar, distance(wp.xyz, cameraPosition));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const POOL_FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vPool;
varying float vFade;
void main() {
  // across: −1 … 1 (lamps at ±0.32); along: 0 at the lamps … 1 at the far end
  float x = vUv.x, z = vUv.y;
  float spread = 0.16 + 0.55 * z;
  float lobes = exp(-pow((x - 0.32) / spread, 2.0)) + exp(-pow((x + 0.32) / spread, 2.0));
  float along = smoothstep(0.0, 0.07, z) * pow(1.0 - z, 1.7) * (0.55 + 0.45 * exp(-z * 3.0));
  float a = lobes * along * (1.0 - smoothstep(0.75, 1.0, abs(x)));
  gl_FragColor = vec4(vPool.rgb * a * vFade, 1.0);
}`;

export class RoadPools {
  readonly mesh: THREE.InstancedMesh;
  private readonly pool: THREE.InstancedBufferAttribute;
  private n = 0;
  private readonly m = new THREE.Matrix4();
  private readonly l = new THREE.Matrix4();
  readonly uniforms = { uFar: { value: 220 } };

  constructor(parent: THREE.Object3D, readonly max = 24) {
    // (a quad in its own frame: x across −1 … 1, z along 0 … 1, lying flat)
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 0, 1, -1, 0, 1]), 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    this.pool = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("iPool", this.pool);
    const mat = new THREE.ShaderMaterial({
      vertexShader: POOL_VERT, fragmentShader: POOL_FRAG, uniforms: this.uniforms,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    this.mesh.name = "headlamp pools";
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 9;
    parent.add(this.mesh);
  }

  begin(): void { this.n = 0; }

  /**
   * A vehicle's pools: its matrix (column-major at `o`), its nose and tail (z), how far apart its
   * lamps are, how bright its headlamps are and its brake lamps, and how dark it is.
   */
  add(car: ArrayLike<number>, o: number, front: number, rear: number, width: number, head: number, brake: number, dark: number): void {
    this.m.fromArray(car as number[], o);
    if (head * dark > 0.02 && this.n < this.max) {
      const i = this.n++;
      // (ahead: 26 m long, 3.3 × the lamps' spread across at its far end)
      this.l.makeScale(width * 2.4, 1, 26).setPosition(0, 0.05, front + 0.3);
      this.mesh.setMatrixAt(i, this.l.premultiply(this.m));
      const k = head * dark * 0.2;
      this.pool.array.set([1.0 * k, 0.92 * k, 0.78 * k, 0], i * 4);
    }
    const red = (0.06 * head + 0.25 * brake) * dark;
    if (red > 0.02 && this.n < this.max) {
      const i = this.n++;
      // (turned round to lie behind: a half turn about y is x and z negated)
      this.l.makeScale(-width * 1.2, 1, -3.2).setPosition(0, 0.05, rear - 0.2);
      this.mesh.setMatrixAt(i, this.l.premultiply(this.m));
      this.pool.array.set([1.0 * red, 0.04 * red, 0.02 * red, 0], i * 4);
    }
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.pool.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

// ---- the beams themselves, seen in the air -------------------------------------------------------

const SHAFT_VERT = /* glsl */ `
attribute vec4 iShaft;
uniform float uFar;
varying float vAlong;
varying vec3 vCol;
varying vec3 vN;
varying vec3 vV;
varying float vLift;
void main() {
  vAlong = position.z;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  // (how high over the road: the beam fades out as it nears it, so it never shows a hard line there)
  vLift = wp.y - iShaft.w;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  vV = cameraPosition - wp.xyz;
  vCol = iShaft.rgb * (1.0 - smoothstep(uFar * 0.45, uFar, length(vV)));
  if (dot(iShaft.rgb, vec3(1.0)) <= 0.0005) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const SHAFT_FRAG = /* glsl */ `
varying float vAlong;
varying vec3 vCol;
varying vec3 vN;
varying vec3 vV;
varying float vLift;
void main() {
  // thickest (brightest) looking through its middle, soft to nothing at its edges; bright near the
  // lamp, fading out along it
  float face = abs(dot(normalize(vN), normalize(vV)));
  float body = pow(face, 2.2);
  float along = smoothstep(0.0, 0.05, vAlong) * pow(1.0 - vAlong, 1.8);
  float lift = smoothstep(0.0, 0.45, vLift);
  gl_FragColor = vec4(vCol * body * along * lift, 1.0);
}`;

/**
 * The beams as you see them in the air at night: a soft cone of light from each headlamp, two to a
 * car, stronger in dust or rain (more in the air to catch the light). Additive, instanced: one draw
 * for every beam in view.
 */
export class LightShafts {
  readonly mesh: THREE.InstancedMesh;
  private readonly shaft: THREE.InstancedBufferAttribute;
  private n = 0;
  private readonly m = new THREE.Matrix4();
  private readonly l = new THREE.Matrix4();
  private readonly r = new THREE.Matrix4();
  private readonly e = new THREE.Euler(0, 0, 0, "YXZ");
  readonly uniforms = { uFar: { value: 160 } };
  /** how long a beam is, m, and how far it spreads across and up at its far end, per metre along */
  static LENGTH = 16;
  static ACROSS = 0.3;
  static UP = 0.075;

  constructor(parent: THREE.Object3D, readonly max = 32) {
    // (a cone along +z from 0 to 1: a narrow mouth at the lamp opening to a radius of 1)
    const g = new THREE.CylinderGeometry(1, 0.06, 1, 20, 6, true);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, 0.5);
    this.shaft = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("iShaft", this.shaft);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SHAFT_VERT, fragmentShader: SHAFT_FRAG, uniforms: this.uniforms,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    this.mesh.name = "headlamp beams";
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 10;
    this.mesh.castShadow = this.mesh.receiveShadow = false;
    this.mesh.raycast = () => {};
    parent.add(this.mesh);
  }

  begin(): void { this.n = 0; }

  /** how much a beam shows: its lamp's level (0 … 1) in how dark it is, more with dust or rain in the air */
  static strength(head: number, dark: number): number {
    const haze = Math.max(ENV.dust.value.z, ENV.wet.value * 0.8);
    return head * dark * (0.12 + 0.18 * haze);
  }

  /**
   * One car's pair of beams: its matrix (column-major at `o`; null: the mesh's own frame), its lamps'
   * spot (x either side of the middle, y up, z its front), how strongly they show (`strength`), and
   * how high the road is under it (world y).
   */
  add(car: ArrayLike<number> | null, o: number, x: number, y: number, z: number, k: number, ground: number): void {
    if (k < 0.002) return;
    if (car) this.m.fromArray(car as number[], o); else this.m.identity();
    const L = LightShafts.LENGTH;
    for (const side of [1, -1]) {
      if (this.n >= this.max) return;
      const i = this.n++;
      // (aimed a touch down and out, as a low beam is, the kerb's side a little wider)
      this.l.makeScale(L * LightShafts.ACROSS, L * LightShafts.UP, L);
      this.r.makeRotationFromEuler(this.e.set(0.035, side * 0.05, 0));
      this.l.premultiply(this.r).setPosition(side * Math.abs(x), y, z + 0.05);
      this.mesh.setMatrixAt(i, this.l.premultiply(this.m));
      this.shaft.array.set([1.0 * k, 0.94 * k, 0.82 * k, ground + 0.03], i * 4);
    }
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.shaft.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
