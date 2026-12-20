import * as THREE from "three";
import { ENV } from "./shared";
import { SKY_SPOTS } from "./skySpots";

/**
 * The skyline's lights after dark, in one draw: every tower's red aviation beacons, blinking
 * together (as obstruction lights are synchronised: about 40 flashes a minute), and a soft halo
 * round every lit crown, so the tops of the towers bloom against the night sky without a bloom
 * pass. Both come on with the crown lights (ENV.crown: 18:00 to 05:30), fade into the haze with
 * distance, and are hidden behind what stands in front of them.
 */

const VERT = /* glsl */ `
attribute vec3 aCol;
attribute vec2 aSpot;
uniform float uScale, uTime, uCrown;
varying vec3 vCol;
varying float vKind, vSize;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float depth = max(-mvPosition.z, 0.1);
  float s = aSpot.y * 2.0 * uScale / depth;
  vKind = aSpot.x;
  // (a beacon is never smaller than a few pixels: a red point on the far skyline; a halo can vanish)
  vSize = s;
  gl_PointSize = aSpot.x < 0.5 ? clamp(s, 3.0, 64.0) : clamp(s, 0.0, 256.0);
  // (pulled a little towards the eye, so its own tower's top doesn't hide its near half)
  gl_Position.z -= 0.0004 * gl_Position.w;
  float k = uCrown;
  if (aSpot.x < 0.5) {
    // a flash every 1.5 s, about a third of a second long, rising and falling quickly
    float ph = fract(uTime / 1.5);
    k *= 0.06 + 0.94 * smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.18, 0.3, ph));
  }
  vCol = aCol * k;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
varying vec3 vCol;
varying float vKind, vSize;
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float a;
  if (vKind < 0.5) {
    // a bright core in a red glow; far off, as bright as its few pixels can show
    float far = clamp(4.0 / max(vSize, 3.0), 0.0, 1.0);
    a = exp(-r2 * 9.0) * 1.4 + exp(-r2 * 2.6) * (0.35 + 0.8 * far);
  } else {
    a = exp(-r2 * 3.4) * (1.0 - r2) * 0.5;
  }
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogF = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  #else
    float fogF = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
#else
  float fogF = 0.0;
#endif
  // (the haze takes a halo away sooner than a beacon: a beacon is meant to be seen)
  float fade = vKind < 0.5 ? 1.0 - fogF * 0.6 : 1.0 - fogF * 0.8;
  gl_FragColor = vec4(vCol * a * fade, 1.0);
}`;

export class SkyLights {
  readonly points: THREE.Points;
  private readonly geo = new THREE.BufferGeometry();
  private readonly uniforms = { uScale: { value: 500 }, uTime: ENV.time, uCrown: ENV.crown };
  private version = -1;
  /** how many lights there are */
  readonly stats = { beacons: 0, halos: 0 };

  constructor(scene: THREE.Scene) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false, fog: true,
    });
    Object.assign(mat.uniforms, this.uniforms);
    this.points = new THREE.Points(this.geo, mat);
    this.points.name = "sky lights";
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.points.raycast = () => {};
    scene.add(this.points);
  }

  private rebuild(): void {
    const list = SKY_SPOTS.list, n = list.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), spot = new Float32Array(n * 2);
    let beacons = 0;
    list.forEach((s, i) => {
      pos.set([s.x, s.y, s.z], i * 3);
      col.set([s.r, s.g, s.b], i * 3);
      spot.set([s.kind, s.size], i * 2);
      if (s.kind === 0) beacons++;
    });
    this.geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute("aCol", new THREE.BufferAttribute(col, 3));
    this.geo.setAttribute("aSpot", new THREE.BufferAttribute(spot, 2));
    this.geo.setDrawRange(0, n);
    this.stats.beacons = beacons;
    this.stats.halos = n - beacons;
    this.version = SKY_SPOTS.version;
  }

  /** (call each frame) */
  update(camera: THREE.PerspectiveCamera, viewHeight: number): void {
    if (this.version !== SKY_SPOTS.version) this.rebuild();
    this.points.visible = ENV.crown.value > 0.01 && SKY_SPOTS.list.length > 0;
    this.uniforms.uScale.value = viewHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }
}
