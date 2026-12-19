import * as THREE from "three";
import { ENV } from "../env/shared";
import { SIGNAL_HEADS, SIGNAL_LAMPS } from "../kit/lib/props";
import type { Light, SignalHead } from "./signals";

/**
 * The lamps of the traffic lights. The poles and their dark glass are part of the city's fixed
 * geometry; the one lamp that's lit on each head is drawn here, as a small bright disc with a glow
 * round it, moved up or down the head and recoloured when the junction's lights change. All of
 * them are one mesh (three lit lamps a pole), and nothing's touched while no light changes.
 *
 * Each pole shows the light for the traffic that faces it: `ask(x, z, heading)` is asked for the
 * junction at the pole's (jx, jz) and the heading of traffic driving at its face
 * (`Traffic.signalAt` answers exactly that).
 */
const COLOUR: Record<Light, THREE.Color> = { red: new THREE.Color("#ff2613"), amber: new THREE.Color("#ffab0a"), green: new THREE.Color("#19f07c") };
const ROW: Record<Light, number> = { red: 0, amber: 1, green: 2 };
/** the quad a lamp and its glow are drawn on is this many lamp radii across (half) */
const SPREAD = 4.5;

export class SignalLamps {
  readonly mesh: THREE.Mesh;
  private readonly heads: SignalHead[];
  private readonly state: (Light | null)[];
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly tint: THREE.InstancedBufferAttribute;

  constructor(private readonly scene: THREE.Scene, heads: SignalHead[], private readonly ask: (x: number, z: number, heading: number) => Light | null) {
    this.heads = heads.slice();
    this.state = this.heads.map(() => null);
    const per = SIGNAL_HEADS.length, n = this.heads.length * per;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = n;
    const at = new Float32Array(n * 3), face = new Float32Array(n * 2), tint = new Float32Array(n * 3);
    this.heads.forEach((h, i) => {
      const s = Math.sin(h.yaw), c = Math.cos(h.yaw);
      SIGNAL_HEADS.forEach(([lx, , lz], j) => {
        const k = i * per + j, z = lz + SIGNAL_LAMPS.out + 0.012;
        at[k * 3] = h.x + lx * c + z * s;
        at[k * 3 + 2] = h.z - lx * s + z * c;
        face[k * 2] = s; face[k * 2 + 1] = c;
      });
    });
    this.at = new THREE.InstancedBufferAttribute(at, 3);
    this.tint = new THREE.InstancedBufferAttribute(tint, 3);
    this.at.setUsage(THREE.DynamicDrawUsage);
    this.tint.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aAt", this.at);
    g.setAttribute("aFace", new THREE.InstancedBufferAttribute(face, 2));
    g.setAttribute("aTint", this.tint);
    const material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uRadius: { value: SIGNAL_LAMPS.r } }]),
      vertexShader: /* glsl */ `
        attribute vec3 aAt;
        attribute vec2 aFace;
        attribute vec3 aTint;
        uniform float uRadius;
        varying vec2 vAt;
        varying vec3 vTint;
        varying float vFar, vDepth;
        void main() {
          vec3 face = vec3(aFace.x, 0.0, aFace.y), side = vec3(aFace.y, 0.0, -aFace.x);
          vec3 eye = cameraPosition - aAt;
          float dist = length(eye);
          // far off it's drawn a little bigger than life (a lit lamp carries); from behind, not at all
          float grow = clamp(dist / 55.0, 1.0, 5.0);
          vFar = grow;
          vec3 wp = aAt + (side * position.x + vec3(0.0, position.y, 0.0)) * uRadius * ${SPREAD.toFixed(1)} * grow;
          vec4 mv = viewMatrix * vec4(wp, 1.0);
          vDepth = -mv.z;
          gl_Position = dot(face, eye) > 0.02 * dist && dot(aTint, vec3(1.0)) > 0.0 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
          vAt = position.xy * ${SPREAD.toFixed(1)};
          vTint = aTint;
        }`,
      fragmentShader: /* glsl */ `
        #ifdef USE_FOG
          uniform float fogNear, fogFar, fogDensity;
        #endif
        uniform float uEnvNight;
        varying vec2 vAt;
        varying vec3 vTint;
        varying float vFar, vDepth;
        void main() {
          // (in lamp radii: the glass out to 1, the glow beyond: wider after dark)
          float r = length(vAt);
          float glass = 1.0 - smoothstep(0.86, 1.0, r);
          float glow = pow(max(0.0, 1.0 - r / ${SPREAD.toFixed(1)}), 2.4) * mix(0.42, 0.95, uEnvNight) * (0.65 + 0.35 * vFar);
          float hot = 1.0 - smoothstep(0.0, 0.9, r);
          vec3 col = vTint * (glass * (1.05 + 0.5 * hot) + glow) + vec3(glass * hot * 0.22);
          float keep = 1.0;
          #ifdef USE_FOG
            #ifdef FOG_EXP2
              keep = exp(-fogDensity * fogDensity * vDepth * vDepth * 0.5);
            #else
              keep = 1.0 - 0.8 * smoothstep(fogNear, fogFar, vDepth);
            #endif
          #endif
          // (the glass covers what's behind it; the glow is added to it)
          gl_FragColor = vec4(col * keep, glass * keep);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      fog: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    material.uniforms.uEnvNight = ENV.night;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.name = "signal lamps";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = n > 0;
    scene.add(this.mesh);
    this.update();
  }

  /** how many poles it lights */
  get count(): number {
    return this.heads.length;
  }

  /** Show what the junctions' lights are now (call every frame: it only writes when one has changed). */
  update(): void {
    const per = SIGNAL_HEADS.length, at = this.at.array as Float32Array, tint = this.tint.array as Float32Array;
    let changed = false;
    for (let i = 0; i < this.heads.length; i++) {
      const h = this.heads[i]!, light = this.ask(h.jx, h.jz, h.yaw + Math.PI);
      if (light === this.state[i]) continue;
      this.state[i] = light;
      changed = true;
      for (let j = 0; j < per; j++) {
        const k = (i * per + j) * 3;
        // (no lights known at its junction: dark)
        if (light) { at[k + 1] = h.y + SIGNAL_HEADS[j]![1] + SIGNAL_LAMPS.up[ROW[light]]!; COLOUR[light].toArray(tint, k); }
        else tint[k] = tint[k + 1] = tint[k + 2] = 0;
      }
    }
    if (changed) { this.at.needsUpdate = true; this.tint.needsUpdate = true; }
  }

  dispose(): void {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
