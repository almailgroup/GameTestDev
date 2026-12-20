import * as THREE from "three";
import type { FlagSettings } from "../../playground/world/flag";
import { lit } from "./shared";
import { FLAG_SPOTS, type FlagSpot } from "./flagSpots";

/**
 * Every flag of Kuwait in the world but Safat Square's, waving: the same flag (its picture) in the
 * same wind (its speed, gusts and direction, `settings.flag`) as Safat's cloth flag. Each flies
 * downwind from its pole, rippling more and faster the harder it blows, and hangs limp when the wind
 * drops. Safat's flag is real cloth; these are the cheap kind, moved in the shader: one draw for all
 * the flags round the eye, the nearest few hundred metres (more for a big flag).
 */

const SEG_X = 24;
const SEG_Y = 10;

/** the flag's motion, in the flag's frame: x 0 at the hoist … 1 at the fly, y 0 at the top … -0.5 at the foot */
const WAVE = /* glsl */ `
uniform float uFlagTime;
uniform float uFlagWind;
uniform float uFlagGust;
vec3 flagWave(vec3 p, out vec3 n) {
  float u = p.x, v = p.y;
  // (each flag its own: a phase from where it stands)
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float ph = fract(sin(dot(floor(ip.xz), vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
  float t = uFlagTime + ph * 3.0;
  float g = 1.0 + uFlagGust * (0.55 * sin(t * 0.63) + 0.3 * sin(t * 1.71 + 1.3) + 0.15 * sin(t * 3.9 + 0.4));
  float w = max(0.0, uFlagWind * g);
  // (how far it flies out: limp in a calm, straight out from about 4 m/s)
  float limp = 1.0 - smoothstep(0.3, 4.0, w);
  // (ripples running down the fly, faster in a stronger wind; none at the hoist, most at the fly)
  float k = 6.5, f = 2.2 + 0.9 * uFlagWind;
  float A = (0.03 + 0.05 * (1.0 - limp)) * (0.6 + 0.4 * g);
  float a1 = u * k - uFlagTime * f + v * 2.0 - ph;
  float a2 = u * k * 1.9 - uFlagTime * f * 1.6 + v * 3.4 + 1.3 - ph;
  float s = sin(a1) + 0.3 * sin(a2);
  float e = pow(max(u, 1e-4), 1.1);
  float z = A * e * s;
  float dzdu = A * (e * k * (cos(a1) + 0.57 * cos(a2)) + 1.1 * pow(max(u, 1e-4), 0.1) * s);
  float dzdv = A * e * (2.0 * cos(a1) + 1.02 * cos(a2));
  // (limp: the fly falls in along the pole, the hoist held straight)
  float su = sqrt(max(u, 0.0));
  float x = u * (1.0 - 0.8 * limp * su);
  float y = v - 0.9 * limp * u * u;
  float dxdu = 1.0 - 1.2 * limp * su, dydu = -1.8 * limp * u;
  n = normalize(vec3(dydu * dzdv - dzdu, -dxdu * dzdv, dxdu));
  return vec3(x, y, z);
}`;

function flagMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.82, metalness: 0 });
  // (the picture: Safat's flag's own; only in a page, not in the tests)
  if (typeof document !== "undefined") {
    const tex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/props/flag-kuwait.png`);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    m.map = tex;
  }
  m.onBeforeCompile = sh => {
    sh.uniforms.uFlagTime = FLAG_WAVE.uFlagTime;
    sh.uniforms.uFlagWind = FLAG_WAVE.uFlagWind;
    sh.uniforms.uFlagGust = FLAG_WAVE.uFlagGust;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${WAVE}`)
      .replace("#include <beginnormal_vertex>", "vec3 fwN; vec3 fwP = flagWave(position, fwN);\nvec3 objectNormal = fwN;")
      .replace("#include <begin_vertex>", "vec3 transformed = fwP;");
  };
  m.customProgramCacheKey = () => "flag-wave";
  return lit(m);
}

/** the shader's clock and wind (shared by every flag material) */
export const FLAG_WAVE = {
  uFlagTime: { value: 0 },
  uFlagWind: { value: 3.5 },
  uFlagGust: { value: 0.4 },
};

const _eye = new THREE.Vector3();
const _pv = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _sphere = new THREE.Sphere();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export interface FlagsOptions {
  /** how far a flag is drawn, per metre of its length (a 2.4 m flag: 2.4 × this) */
  range: number;
  /** at most this many at once (the nearest) */
  max: number;
}

export class Flags {
  readonly mesh: THREE.InstancedMesh;
  readonly stats = { drawn: 0, spots: 0 };
  private t = 0;
  private readonly seen = new Map<THREE.Object3D, boolean>();
  private readonly near: { s: FlagSpot; d2: number }[] = [];

  constructor(scene: THREE.Scene, readonly settings: FlagSettings, readonly options: FlagsOptions = { range: 240, max: 160 }) {
    const g = new THREE.PlaneGeometry(1, 0.5, SEG_X, SEG_Y);
    g.translate(0.5, -0.25, 0);
    this.mesh = new THREE.InstancedMesh(g, flagMaterial(), options.max);
    this.mesh.name = "flags";
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // (always round the eye; each flag in it was tested against the view)
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  /** whether a builder's group (and everything it's in) is showing */
  private shown(o: THREE.Object3D | null): boolean {
    if (!o) return true;
    let v = this.seen.get(o);
    if (v === undefined) {
      v = true;
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) { v = false; break; }
      this.seen.set(o, v);
    }
    return v;
  }

  /** Wave the flags round the camera (each frame, after the camera has moved). */
  update(camera: THREE.Camera, dt: number): void {
    const s = this.settings;
    // (the clock wraps once an hour, before the shader's sums lose their precision)
    this.t = (this.t + dt) % 3600;
    FLAG_WAVE.uFlagTime.value = this.t;
    FLAG_WAVE.uFlagWind.value = s.wind;
    FLAG_WAVE.uFlagGust.value = s.gusts;
    const list = FLAG_SPOTS.list;
    this.stats.spots = list.length;
    camera.getWorldPosition(_eye);
    _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pv);
    this.seen.clear();
    // downwind: where the flags fly (0° east, 90° north, as Safat's flag)
    const a = (s.direction * Math.PI) / 180, dx = Math.cos(a), dz = -Math.sin(a);
    _q.setFromAxisAngle(UP, a);
    const near = this.near;
    near.length = 0;
    for (const f of list) {
      const ex = f.x - _eye.x, ey = f.y - _eye.y, ez = f.z - _eye.z, d2 = ex * ex + ey * ey + ez * ez;
      const r = f.len * this.options.range;
      if (d2 > r * r || !this.shown(f.owner)) continue;
      _sphere.center.set(f.x + dx * f.len * 0.5, f.y - f.len * 0.25, f.z + dz * f.len * 0.5);
      _sphere.radius = f.len * 0.75;
      if (!_frustum.intersectsSphere(_sphere)) continue;
      near.push({ s: f, d2 });
    }
    if (near.length > this.options.max) near.sort((p, q) => p.d2 - q.d2);
    const n = Math.min(near.length, this.options.max);
    for (let i = 0; i < n; i++) {
      const f = near[i]!.s;
      _p.set(f.x + dx * f.off, f.y, f.z + dz * f.off);
      _s.setScalar(f.len);
      this.mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n) {
      this.mesh.instanceMatrix.clearUpdateRanges();
      this.mesh.instanceMatrix.addUpdateRange(0, n * 16);
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    this.stats.drawn = n;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    const m = this.mesh.material as THREE.MeshStandardMaterial;
    m.map?.dispose();
    m.dispose();
  }
}
