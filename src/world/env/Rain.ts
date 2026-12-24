import * as THREE from "three";
import { ENV } from "./shared";

/**
 * Falling rain: streaks in a box that goes with the eye (each drop fixed in the world while it falls,
 * coming in again at the far side as the box moves on), slanting with the wind, lit by what light there
 * is, a street lamp's at night. One draw, no work for the processor but a few numbers.
 *
 * Under a roof, a bridge or in a car the drops near the eye are left out (`shelter`: how far off it's
 * raining, m), so it's seen falling outside.
 */
const BOX = new THREE.Vector3(34, 18, 34);
const FALL = 9.5;

const VERT = /* glsl */ `
  attribute vec4 drop;
  uniform vec3 uEye, uBox, uGo, uFell;
  uniform float uRain, uShelter, uPixel;
  varying float vA; varying float vX;
  void main() {
    vX = position.x * 2.0;
    vec3 p = mod(drop.xyz * uBox + uFell * (0.85 + 0.3 * drop.w) - uEye, uBox) - uBox * 0.5;
    float far = length(p);
    vec3 along = normalize(uGo) * (0.32 + 0.3 * drop.w), side = normalize(cross(along, p + 1e-4));
    vec4 v = viewMatrix * vec4(uEye + p + along * position.y, 1.0);
    // (never finer than a pixel: fainter instead)
    float w = 0.0045, px = -v.z * uPixel, wide = max(w, px);
    v.xyz += (viewMatrix * vec4(side, 0.0)).xyz * position.x * wide * 2.0;
    vA = step(drop.w, uRain) * clamp(w / wide * 1.7, 0.12, 1.0) * smoothstep(uShelter, uShelter + 0.8, far) * smoothstep(0.35, 1.2, far) * (1.0 - smoothstep(uBox.x * 0.3, uBox.x * 0.5, far));
    gl_Position = vA > 0.002 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const FRAG = /* glsl */ `
  uniform vec3 uLight;
  varying float vA; varying float vX;
  void main() {
    gl_FragColor = vec4(uLight, vA * 0.42 * (1.0 - vX * vX));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export class Rain {
  readonly mesh: THREE.Mesh;
  /** how far from the eye it starts: 0 out in it, more with something overhead, m */
  shelter = 0;
  private shelterNow = 0;
  private readonly u = {
    uEye: { value: new THREE.Vector3() }, uBox: { value: BOX }, uGo: { value: new THREE.Vector3(0, -1, 0) }, uFell: { value: new THREE.Vector3() },
    uRain: { value: 0 }, uShelter: { value: 0 }, uPixel: { value: 0.001 }, uLight: { value: new THREE.Color() },
  };

  private look = 0;

  /** `roof`: is there something overhead of a point (a bridge, a canopy, a ceiling)? asked a few times a second while it rains. */
  constructor(scene: THREE.Scene, drops: number, private readonly roof?: (p: THREE.Vector3) => boolean) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new Float32Array(drops * 4);
    let s = 7;
    for (let i = 0; i < a.length; i++) { s = (s * 16807) % 2147483647; a[i] = s / 2147483647; }
    g.setAttribute("drop", new THREE.InstancedBufferAttribute(a, 4));
    g.instanceCount = drops;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 60;
    this.mesh.name = "rain";
    this.mesh.visible = false;
    this.mesh.raycast = () => {};
    this.mesh.onBeforeRender = (_r, _s, cam) => { this.u.uEye.value.setFromMatrixPosition(cam.matrixWorld); };
    scene.add(this.mesh);
  }

  /** What's over the eye (each frame, before `update`): `cabin` in a car's seat, `indoors` in a room. */
  under(dt: number, eye: THREE.Vector3, cabin: boolean, indoors: boolean): void {
    if (!this.mesh.visible) return;
    if (cabin || indoors) { this.shelter = cabin ? 2.2 : 12; this.look = 0; return; }
    if ((this.look -= dt) > 0) return;
    this.look = 0.2;
    this.shelter = this.roof?.(eye) ? 9 : 0;
  }

  /** `amount` 0 … 1; `wind` m/s, x and z; `tall`: the picture's height, px, seen `fov` degrees tall. */
  update(dt: number, amount: number, windX: number, windZ: number, fov: number, tall: number): void {
    this.mesh.visible = amount > 0.01;
    if (!this.mesh.visible) return;
    const u = this.u;
    u.uRain.value = amount;
    u.uGo.value.set(windX, -FALL, windZ);
    // (kept small: wrapped by many boxes, so the wrapping never shows)
    const f = u.uFell.value.addScaledVector(u.uGo.value, dt);
    f.set(f.x % (BOX.x * 2000), f.y % (BOX.y * 2000), f.z % (BOX.z * 2000));
    this.shelterNow += (this.shelter - this.shelterNow) * (1 - Math.exp(-dt * 6));
    u.uShelter.value = this.shelterNow;
    u.uPixel.value = Math.tan((fov * Math.PI) / 360) / Math.max(200, tall);
    u.uLight.value.copy(ENV.lightSky.value).multiplyScalar(1.5).add(ENV.lightCol.value).addScalar(0.02);
  }

  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
