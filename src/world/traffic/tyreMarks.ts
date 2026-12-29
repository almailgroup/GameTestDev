import * as THREE from "three";
import { ENV } from "../env/shared";
import { send } from "./upload";

/**
 * What tyres leave behind them: dark rubber on tarmac where one really slid (hard braking, a spinning
 * wheel, a slide), and tracks pressed into sand and soft ground, their tread in them. A ribbon laid
 * a hand's length at a time behind each wheel, all of them in one mesh with a fixed number of places:
 * when they're all taken the oldest goes. They fade with time (in the shader: nothing's done to one
 * once it's down).
 */

/** what a mark is */
export const RUBBER = 0, TRACK = 1;
/** how long each lasts, s: rubber fading all the while, a track holding, then blown over */
const LIFE = [55, 80] as const;
/** and one pressed into a dune, laid in longer lengths, seen from further off, and there till the wind's had a good while at it: its own mesh (`deep`) */
const DEEP = { life: 420, step: 0.5, far: 260 } as const;
/** a new length is laid once the wheel's gone this far, m; and one's never stretched further than this (it's been put somewhere) */
const STEP = 0.16, JUMP = 2.5;

const VERT = /* glsl */ `
attribute vec4 aMark;
attribute float aKind;
varying vec3 vM;
varying float vKind;
varying float vAge;
varying float vFar;
uniform float uTime;
uniform float uOut;
void main() {
  // (across −1 … 1, along m, how dark)
  vM = aMark.xyz;
  vKind = aKind;
  vAge = uTime - aMark.w;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float far = distance(wp.xyz, cameraPosition);
  vFar = far;
  vM.z *= 1.0 - smoothstep(uOut * 0.54, uOut, far);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG = /* glsl */ `
varying vec3 vM;
varying float vKind;
varying float vAge;
varying float vFar;
uniform float uLast;
uniform float uDeep;
uniform float uDay;
void main() {
  float x = abs(vM.x), a;
  vec3 c;
  if (vKind < 0.5) {
    // rubber: ribs along it, its edges the darkest, broken up a little
    float rib = 0.72 + 0.28 * smoothstep(-0.2, 0.5, cos(vM.x * 15.0));
    float grain = 0.82 + 0.18 * sin(vM.y * 41.0) * sin(vM.y * 17.3 + vM.x * 9.0);
    a = (1.0 - smoothstep(0.86, 1.0, x)) * rib * grain * (0.75 + 0.35 * smoothstep(0.4, 0.85, x));
    a *= 1.0 - smoothstep(${(LIFE[0] * 0.35).toFixed(1)}, ${LIFE[0].toFixed(1)}, vAge);
    c = vec3(0.012);
  } else {
    // a track: the ground pressed darker, its tread's blocks in it (two rows, slanted, the one between the
    // other's; run together where they're too small to see), a little ridge of thrown sand each side
    float lug = smoothstep(-0.35, 0.35, sin((vM.y + x * 0.07) * 74.0 + step(0.0, vM.x) * 3.14159)) * smoothstep(0.04, 0.12, x);
    lug = mix(lug, 0.5, smoothstep(9.0, 26.0, vFar));
    float bed = 1.0 - smoothstep(0.74, 0.84, x), ridge = smoothstep(0.78, 0.88, x) * (1.0 - smoothstep(0.9, 1.0, x));
    a = bed * (0.5 + 0.24 * lug) + ridge * (0.42 + 0.3 * uDeep);
    a *= 1.0 - smoothstep(uLast * 0.6, uLast, vAge);
    // (the ridges are lit sand: dark as the rest of it is at night)
    c = mix(vec3(0.07, 0.05, 0.03) + 0.05 * uDeep, vec3(0.62, 0.5, 0.34) * uDay, ridge * 0.8) * (0.25 + 0.75 * uDay);
    a *= 0.62;
  }
  a *= vM.z;
  if (a < 0.004) discard;
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`;

/** one wheel's ribbon as it's laid: where its last whole length ended, that edge, how far along it is */
export interface Trail { on: boolean; kind: number; x: number; y: number; z: number; lx: number; ly: number; lz: number; rx: number; ry: number; rz: number; along: number; dark: number; /** the length being drawn out now, or −1 */ open: number }
export const newTrail = (): Trail => ({ on: false, kind: RUBBER, x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, rx: 0, ry: 0, rz: 0, along: 0, dark: 0, open: -1 });

export class TyreMarks {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly mark: THREE.BufferAttribute;
  private readonly kind: THREE.BufferAttribute;
  private readonly time = { value: 0 };
  private readonly step: number;
  private readonly day = { value: 1 };
  private at = 0;
  /** lengths laid in all, and how many there are now */
  laid = 0;
  private lo = Infinity;
  private hi = -1;

  /** `max`: how many lengths there's room for */
  constructor(parent: THREE.Object3D, readonly max: number, deep = false) {
    this.step = deep ? DEEP.step : STEP;
    const g = new THREE.BufferGeometry(), n = max * 4;
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.mark = new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.kind = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", this.pos);
    g.setAttribute("aMark", this.mark);
    g.setAttribute("aKind", this.kind);
    const idx = n > 65535 ? new Uint32Array(max * 6) : new Uint16Array(max * 6);
    for (let i = 0; i < max; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 3, i * 4, i * 4 + 3, i * 4 + 2], i * 6);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTime: this.time, uDay: this.day, uDeep: { value: deep ? 1 : 0 }, uLast: { value: deep ? DEEP.life : LIFE[1] }, uOut: { value: deep ? DEEP.far : 130 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = deep ? "tracks in the dunes" : "tyre marks";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  /** how many lengths are down (never more than `max`) */
  get count(): number { return Math.min(this.laid, this.max); }

  /** Start a ribbon afresh from the next `lay` (the wheel left the ground, or stopped marking it). */
  lift(t: Trail): void { t.on = false; t.open = -1; }

  /**
   * Carry a wheel's ribbon on to (x, y, z), `half` its half width across the way it's going (lx, lz:
   * a unit vector to its left on the ground), the ground's normal there (nx, ny, nz), how dark it is
   * (0 … 1). The length under way is drawn out to the tyre each time; far enough, and another's begun.
   * `now`: s.
   */
  lay(t: Trail, kind: number, x: number, y: number, z: number, lx: number, lz: number, nx: number, ny: number, nz: number, half: number, dark: number, now: number): void {
    // (its left edge along the ground's own slope)
    const ly = -(nx * lx + nz * lz) / Math.max(0.3, ny), up = 0.008;
    const ax = x + lx * half + nx * up, ay = y + ly * half + ny * up, az = z + lz * half + nz * up, bx = x - lx * half + nx * up, by = y - ly * half + ny * up, bz = z - lz * half + nz * up;
    const d = Math.hypot(x - t.x, y - t.y, z - t.z);
    if (!t.on || t.kind !== kind || d > JUMP) {
      t.on = true; t.kind = kind; t.dark = 0; t.along %= 100; t.open = -1;
    } else {
      // (begun only once there's a hand's length of it: a moment's scrub leaves nothing)
      if (d < (t.open < 0 && t.dark === 0 ? this.step * 0.8 : 0.01)) return;
      if (t.open < 0) { t.open = this.at; this.at = (this.at + 1) % this.max; this.laid++; }
      const i = t.open, along = t.along + d;
      this.corner(i, 0, t.lx, t.ly, t.lz, -1, t.along, t.dark, now, kind);
      this.corner(i, 1, t.rx, t.ry, t.rz, 1, t.along, t.dark, now, kind);
      this.corner(i, 2, ax, ay, az, -1, along, dark, now, kind);
      this.corner(i, 3, bx, by, bz, 1, along, dark, now, kind);
      this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i);
      if (d < this.step) return;
      t.along = along; t.dark = dark; t.open = -1;
    }
    t.x = x; t.y = y; t.z = z;
    t.lx = ax; t.ly = ay; t.lz = az; t.rx = bx; t.ry = by; t.rz = bz;
  }

  private corner(i: number, k: number, x: number, y: number, z: number, across: number, along: number, dark: number, now: number, kind: number): void {
    const v = i * 4 + k, P = this.pos.array, M = this.mark.array;
    P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
    M[v * 4] = across; M[v * 4 + 1] = along; M[v * 4 + 2] = dark; M[v * 4 + 3] = now;
    this.kind.array[v] = kind;
  }

  /** Once a frame: what's been laid goes to the graphics card (only that), and the clock on. */
  update(now: number): void {
    this.time.value = now;
    this.day.value = 1 - 0.93 * ENV.night.value;
    if (this.hi < 0) return;
    const from = this.lo * 4, n = (this.hi - this.lo + 1) * 4;
    for (const a of [this.pos, this.mark, this.kind]) send(a, from * a.itemSize, n * a.itemSize);
    this.lo = Infinity; this.hi = -1;
    this.mesh.geometry.setDrawRange(0, this.count * 6);
    this.mesh.visible = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
