import * as THREE from "three";
import { CITY_COLOUR_GLSL, ENV } from "./shared";
import { SPARKLE_GLSL } from "../real/sparkle";
import { SKY_SPOTS } from "./skySpots";

/**
 * The skyline's lights after dark, in one draw: every tower's aviation beacons, each in its own
 * colour and its own time (a flash every second or two, or a slow breathing glow), so the far
 * skyline twinkles, and a soft halo round every lit crown (a few shifting through the city's
 * colours with their LED crowns), and the sparkle of the tallest towers' facades (white strobes in
 * bursts: real/sparkle.ts), so the tops of the towers bloom against the night sky without a bloom
 * pass. Both come on with the crown lights (ENV.crown: 18:00 to 05:30), fade into the haze with
 * distance, and are hidden behind what stands in front of them.
 */

const VERT = /* glsl */ `
attribute vec3 aCol;
attribute vec4 aSpot;
uniform float uScale, uTime, uCrown, uSparkle;
${CITY_COLOUR_GLSL}
${SPARKLE_GLSL}
varying vec3 vCol;
varying float vKind, vSize;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float depth = max(-mvPosition.z, 0.1);
  float s = aSpot.y * 2.0 * uScale / depth;
  // (a lighthouse's looks like a beacon's, only brighter: it's its timing that's its own)
  bool lighthouse = aSpot.x > 3.5;
  vKind = lighthouse ? 0.0 : aSpot.x;
  // (a beacon is never smaller than a few pixels: a red point on the far skyline; a halo can vanish)
  vSize = s;
  gl_PointSize = lighthouse ? clamp(s, 5.0, 160.0) : aSpot.x < 0.5 ? clamp(s, 4.0, 64.0) : aSpot.x > 2.5 ? clamp(s, 3.0, 14.0) : clamp(s, 0.0, 256.0);
  // (pulled a little towards the eye, so its own tower's top doesn't hide its near half)
  gl_Position.z -= 0.0004 * gl_Position.w;
  float k = uCrown;
  vec3 col = aCol;
  if (aSpot.x < 0.5) {
    float ph = fract(uTime / abs(aSpot.z) + aSpot.w);
    // a flash, about a fifth of its period long, rising and falling quickly; or a slow breath
    if (aSpot.z > 0.0) k *= 0.06 + 0.94 * smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.16, 0.28, ph));
    else k *= 0.12 + 0.88 * pow(0.5 - 0.5 * cos(ph * 6.2831853), 1.6);
  } else if (lighthouse) {
    // two flashes, half a second each, 2.5 s apart; then dark till the next pair
    float t = fract(uTime / aSpot.z + aSpot.w) * aSpot.z;
    if (t > 2.5) t -= 2.5;
    k *= smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.4, 0.62, t));
    if (k < 0.004) gl_PointSize = 0.0;
  } else if (aSpot.x > 2.5) {
    // a sparkle: a white strobe, in the bursts (or always, uSparkle 1)
    k *= sparkleFlash(uTime, aSpot.w) * max(sparkleBurst(uTime), uSparkle);
    if (k < 0.01) gl_PointSize = 0.0;
  } else if (aSpot.x > 1.5) {
    // (the halo of a shifting LED crown: the crown's colour, as its shader has it at the halo's height)
    col = envCityColour(uTime * 0.035 - position.y * 0.004 + position.x * 0.0003) * dot(aCol, vec3(0.3333));
  }
  vCol = col * k;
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
  if (vKind > 2.5) {
    // a sparkle: a hard white point and a little glint round it
    a = exp(-r2 * 14.0) * 1.8 + exp(-r2 * 4.0) * 0.4;
  } else if (vKind < 0.5) {
    // a bright core in a red glow; far off, as bright as its few pixels can show
    float far = clamp(4.0 / max(vSize, 3.0), 0.0, 1.0);
    a = exp(-r2 * 9.0) * 1.4 + exp(-r2 * 2.6) * (0.35 + 0.8 * far);
  } else {
    a = exp(-r2 * 3.4) * (1.0 - r2) * 0.5;
  }
#ifdef USE_FOG
  float fogF = fogAmount();
#else
  float fogF = 0.0;
#endif
  // (the haze takes a halo away sooner than a beacon: a beacon is meant to be seen)
  float fade = vKind < 0.5 || vKind > 2.5 ? 1.0 - fogF * 0.6 : 1.0 - fogF * 0.8;
  gl_FragColor = vec4(vCol * a * fade, 1.0);
}`;

export class SkyLights {
  readonly points: THREE.Points;
  private readonly geo = new THREE.BufferGeometry();
  private readonly uniforms = { uScale: { value: 500 }, uTime: ENV.time, uCrown: ENV.crown, uSparkle: { value: 0 } };
  /** the share of the facades' sparkle points drawn (fewer on a phone) */
  private readonly sparkleShare: number;
  /** keep the towers' sparkle on all night, not in bursts (a look at it) */
  sparkleAlways = false;
  private version = -1;
  /** how many lights there are */
  readonly stats = { beacons: 0, halos: 0, sparkles: 0 };

  constructor(scene: THREE.Scene, o: { sparkle?: number } = {}) {
    this.sparkleShare = o.sparkle ?? 1;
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
    // (a phone draws a share of the sparkle points: those whose seed is under the share)
    const list = this.sparkleShare < 1 ? SKY_SPOTS.list.filter(s => s.kind !== 3 || (s.phase ?? 0) < this.sparkleShare) : SKY_SPOTS.list, n = list.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), spot = new Float32Array(n * 4);
    let beacons = 0, sparkles = 0;
    list.forEach((s, i) => {
      pos.set([s.x, s.y, s.z], i * 3);
      col.set([s.r, s.g, s.b], i * 3);
      spot.set([s.kind, s.size, s.period ?? 1.5, s.phase ?? 0], i * 4);
      if (s.kind === 0) beacons++;
      else if (s.kind === 3) sparkles++;
    });
    this.geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute("aCol", new THREE.BufferAttribute(col, 3));
    this.geo.setAttribute("aSpot", new THREE.BufferAttribute(spot, 4));
    this.geo.setDrawRange(0, n);
    this.stats.beacons = beacons;
    this.stats.sparkles = sparkles;
    this.stats.halos = n - beacons - sparkles;
    this.version = SKY_SPOTS.version;
  }

  /** (call each frame) */
  update(camera: THREE.PerspectiveCamera, viewHeight: number): void {
    if (this.version !== SKY_SPOTS.version) this.rebuild();
    this.points.visible = ENV.crown.value > 0.01 && SKY_SPOTS.list.length > 0;
    this.uniforms.uSparkle.value = this.sparkleAlways ? 1 : 0;
    this.uniforms.uScale.value = viewHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }
}
