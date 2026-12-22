import * as THREE from "three";
import { ENV } from "./shared";

/**
 * Dancing fountains: every jet of water a builder writes down (`plantJet`) stands up out of its pool as a
 * thin column breaking into a plume, rising and falling in time with the ones beside it (a slow wave round
 * the ring, the whole of it dropping and leaping every so often), lit white from under the water at night.
 * One draw for all of them; each is a strip turned to face the eye in the shader.
 */
export interface JetSpot {
  /** its nozzle, in the world */
  x: number; y: number; z: number;
  /** how high it throws at its highest, m */
  h: number;
  /** where it is in the dance, 0 … 1 (its place round the ring or along the line) */
  phase: number;
  /** how much it moves: 0 a steady jet, 1 the full dance */
  dance: number;
  owner: THREE.Object3D | null;
}
export const JET_SPOTS = { list: [] as JetSpot[], version: 0 };
export function plantJet(s: JetSpot): void { JET_SPOTS.list.push(s); JET_SPOTS.version++; }

/** how high a jet stands at time t, as a part of its full height (the shader's own sum: what the tests check) */
export function jetRise(t: number, phase: number, dance: number): number {
  const wave = 0.5 + 0.5 * Math.sin(t * 1.15 - phase * 6.2831853 * 2), swell = 0.5 + 0.5 * Math.sin(t * 0.21), leap = Math.pow(0.5 + 0.5 * Math.sin(t * 0.47 + 1.7), 6);
  return 1 - dance * (0.758 - 0.306 * wave * swell - 0.452 * leap);
}

const VERT = /* glsl */ `
uniform float uJetTime;
attribute vec3 aJet;
varying vec2 vJet;
varying float vPh;
vec3 jetAt(vec3 p) {
  float ph = aJet.y, d = aJet.z, t = uJetTime;
  float wave = 0.5 + 0.5 * sin(t * 1.15 - ph * 12.5663706), swell = 0.5 + 0.5 * sin(t * 0.21), leap = pow(0.5 + 0.5 * sin(t * 0.47 + 1.7), 6.0);
  float h = aJet.x * (1.0 - d * (0.758 - 0.306 * wave * swell - 0.452 * leap));
  vec3 base = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  vec2 to = cameraPosition.xz - base.xz;
  to = to / max(length(to), 1e-3);
  float w = (0.05 + 0.34 * pow(p.y, 1.7)) * (0.55 + 0.075 * h);
  vJet = vec2(p.x * 2.0, p.y);
  vPh = ph * 37.0;
  return vec3(to.y * p.x * w * 2.0, p.y * h, -to.x * p.x * w * 2.0);
}`;
const FRAG = /* glsl */ `
uniform float uJetTime, uJetNight;
varying vec2 vJet;
varying float vPh;
float jh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float jn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(jh(i), jh(i + vec2(1.0, 0.0)), f.x), mix(jh(i + vec2(0.0, 1.0)), jh(i + vec2(1.0, 1.0)), f.x), f.y); }`;

const _p = new THREE.Vector3(), _m = new THREE.Matrix4(), _eye = new THREE.Vector3();

export class Jets {
  readonly mesh: THREE.InstancedMesh;
  readonly stats = { drawn: 0 };
  private readonly time = { value: 0 };
  private readonly attr: THREE.InstancedBufferAttribute;
  private seen = -1;
  private near = false;

  constructor(scene: THREE.Scene, private readonly max = 220, private readonly range = 420) {
    const g = new THREE.PlaneGeometry(1, 1, 2, 10);
    g.translate(0, 0.5, 0);
    this.attr = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    g.setAttribute("aJet", this.attr);
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
    mat.onBeforeCompile = sh => {
      sh.uniforms.uJetTime = this.time;
      sh.uniforms.uJetNight = ENV.night;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>\n${VERT}`).replace("#include <begin_vertex>", "vec3 transformed = jetAt(position);");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\n${FRAG}`).replace("#include <color_fragment>", /* glsl */ `
        #include <color_fragment>
        float jy = vJet.y, jx = abs(vJet.x);
        // (the water: solid in the column, drops and mist in the plume, the drops running up it)
        float run = uJetTime * (2.6 - jy);
        float drops = jn(vec2(vJet.x * 5.0 + vPh, jy * 16.0 - run * 5.0)) * 0.65 + jn(vec2(vJet.x * 11.0 - vPh, jy * 34.0 - run * 9.0)) * 0.5;
        float edge = 1.0 - smoothstep(0.35, 1.0, jx);
        float body = mix(1.0, smoothstep(0.3 + jy * 0.22, 0.95, drops + 0.35 * (1.0 - jy)), smoothstep(0.12, 0.5, jy));
        float top = 1.0 - smoothstep(0.72, 1.0, jy + 0.12 * drops);
        diffuseColor.a = edge * body * top * mix(0.62, 0.85, uJetNight);
        // (day: white water in the sun; night: lit from the nozzle up)
        diffuseColor.rgb = mix(vec3(0.86, 0.93, 0.96), vec3(1.0, 0.97, 0.9) * (1.9 - 1.25 * jy), uJetNight);`);
    };
    mat.customProgramCacheKey = () => "jets";
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    this.mesh.name = "jets";
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** move the water (each frame) */
  update(camera: THREE.Camera, dt: number): void {
    this.time.value = (this.time.value + dt) % 3600;
    const list = JET_SPOTS.list;
    if (!list.length) { this.mesh.visible = false; this.stats.drawn = 0; return; }
    camera.getWorldPosition(_eye);
    let near = false;
    for (const j of list) if ((j.x - _eye.x) ** 2 + (j.z - _eye.z) ** 2 < this.range * this.range) { near = true; break; }
    if (near && (this.seen !== JET_SPOTS.version || !this.near)) {
      this.seen = JET_SPOTS.version;
      let n = 0;
      for (const j of list) {
        if (n >= this.max || (j.x - _eye.x) ** 2 + (j.z - _eye.z) ** 2 > (this.range * 1.5) ** 2) continue;
        this.mesh.setMatrixAt(n, _m.makeTranslation(_p.set(j.x, j.y, j.z)));
        this.attr.setXYZ(n++, j.h, j.phase, j.dance);
      }
      this.mesh.count = n;
      this.mesh.instanceMatrix.needsUpdate = true;
      this.attr.needsUpdate = true;
    }
    this.near = near;
    this.mesh.visible = near;
    this.stats.drawn = near ? this.mesh.count : 0;
  }

  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
