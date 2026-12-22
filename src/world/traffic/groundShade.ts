import * as THREE from "three";

/**
 * Where cars meet the ground: the light that doesn't get under one. A soft dark pool under each car's
 * body and a darker, tighter one under each tyre, so it sits on the road, day and night, in the sun
 * and in shade (the sun's own shadow is the renderer's; this is the sky's). One flat quad a car, all of
 * a set of cars in one draw call, the shape worked out in the shader; only near the eye, fading out.
 */

const VERT = /* glsl */ `
attribute vec4 iBox;
attribute vec4 iWheels;
varying vec2 vP;
varying vec4 vBox;
varying vec4 vWheels;
varying float vFade;
uniform float uFar;
void main() {
  vec2 half_ = iBox.xy + 0.7;
  vP = position.xz * half_;
  vBox = iBox;
  vWheels = iWheels;
  vec4 wp = modelMatrix * instanceMatrix * vec4(vP.x, 0.0, vP.y, 1.0);
  vFade = 1.0 - smoothstep(uFar * 0.55, uFar, distance(wp.xyz, cameraPosition));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG = /* glsl */ `
varying vec2 vP;
varying vec4 vBox;
varying vec4 vWheels;
varying float vFade;
void main() {
  // the body: full under its middle, gone a little way out from its sides
  vec2 q = abs(vP) - (vBox.xy - 0.42);
  float out_ = length(max(q, 0.0)), body = 1.0 - smoothstep(0.0, 0.85, out_);
  body *= body * vBox.z;
  // the tyres: a dark patch where each touches, soft round its edges
  vec2 w = vec2(abs(vP.x) - vWheels.x, vP.y > (vWheels.y + vWheels.z) * 0.5 ? vP.y - vWheels.y : vP.y - vWheels.z);
  vec2 e = w / vec2(vWheels.w + 0.05, 0.2);
  float r = dot(e, e), tyre = exp(-r * 0.9) * 0.62 + exp(-r * 3.2) * 0.3;
  float a = 1.0 - (1.0 - body) * (1.0 - tyre * vBox.w);
  gl_FragColor = vec4(0.012, 0.013, 0.016, a * vFade);
}`;

let shared: THREE.ShaderMaterial | null = null;

export class GroundShade {
  readonly mesh: THREE.InstancedMesh;
  private readonly box: THREE.InstancedBufferAttribute;
  private readonly wheels: THREE.InstancedBufferAttribute;
  private n = 0;
  private readonly to = 85;

  /** `max`: the most cars at once */
  constructor(parent: THREE.Object3D, readonly max: number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3));
    g.setIndex([0, 2, 1, 0, 3, 2]);
    this.box = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.wheels = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("iBox", this.box);
    g.setAttribute("iWheels", this.wheels);
    shared ??= new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uFar: { value: this.to } }, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12, toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(g, shared, max);
    this.mesh.name = "car ground shadow";
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    // (over the road and its marks, under everything else see-through)
    this.mesh.renderOrder = 3;
    parent.add(this.mesh);
  }

  /** how far off one's drawn, m (squared) */
  get reach2(): number { return this.to * this.to; }

  begin(): void { this.n = 0; }

  /**
   * One car: its matrix (column-major 16, at `o`; its origin on the ground, `lift` m over it), its
   * body's half width and half length, its wheels' distance from its middle across and along (front,
   * back), a tyre's half width; `near`: 1 standing on the ground, less off it.
   */
  add(m: ArrayLike<number>, o: number, halfW: number, halfL: number, across: number, front: number, back: number, tyre: number, near = 1, lift = 0): void {
    if (this.n >= this.max || near <= 0.02) return;
    const i = this.n++, a = this.mesh.instanceMatrix.array, up = 0.012 + lift;
    for (let k = 0; k < 16; k++) a[i * 16 + k] = m[o + k]!;
    for (let k = 0; k < 3; k++) a[i * 16 + 12 + k]! += m[o + 4 + k]! * up;
    const b = this.box.array, w = this.wheels.array;
    b[i * 4] = halfW; b[i * 4 + 1] = halfL; b[i * 4 + 2] = 0.6 * near; b[i * 4 + 3] = near;
    w[i * 4] = across; w[i * 4 + 1] = front; w[i * 4 + 2] = back; w[i * 4 + 3] = tyre;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    for (const a of [this.mesh.instanceMatrix, this.box, this.wheels]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}
