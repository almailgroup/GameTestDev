import * as THREE from "three";
import { ENV, lit } from "../env/shared";

/**
 * The vehicles' material: the Kit's flat colours, glow and gloss by vertex (so it shares the
 * world's light: cloud shadows, night glow), and on top, by what each face is (`aPart`, carMesh.ts):
 *
 * - paint: a clear coat (glossy, reflecting the sky at a slant), metallic where the paint is; a
 *   traffic instance may repaint it (`iPaint`: rgb, and w 0 to repaint, 1 to keep the vertex colour);
 * - glass: near black tint, a mirror of the sky at a slant (Fresnel), the sun's glint; see-through
 *   (`seeThrough`) for the driven car's rig, where the cabin shows;
 * - chrome and lamp lenses: polished, reflecting the sky in their own colour;
 * - brushed stainless steel (the Cybertruck): metallic but not a mirror, the sky's reflection
 *   blurred, and a fine grain of streaks along its length (faded out where it's too fine to see);
 * - the lamps, lit by `iLamp` (per instance: x the headlamps, y the brake, z reverse, w the
 *   indicator + 1 (0 right, 1 none, 2 left, 3 both: the hazard lights), plus 4 with the daytime lights off). Lit lamps are far
 *   brighter than anything lit by the sun, as real ones are: the tone mapping takes them to white
 *   hot cores (headlamps), deep red going pink-white (brake lamps), amber.
 *
 * There's no environment map in the world, so the sky the paint and glass reflect is made here: the
 * sky's colour overhead (ENV.skyColor) down to the haze at the horizon (`CAR_ENV.horizon`, the fog's
 * colour) and the ground below it.
 */
export const CAR_ENV = {
  horizon: { value: new THREE.Color("#c9d3dc") },
  ground: { value: new THREE.Color("#6a5f4e") },
};

/** what the lamps put out, in the material's units (multiples of a white face in full sun) */
export const LAMP_POWER = { head: 9, drl: 3.2, tail: 0.22, brake: 0.7, reverse: 4, indicator: 1.6 };

const VERT_PARS = /* glsl */ `
attribute float aPart;
attribute vec4 iLamp;
attribute vec4 iPaint;
varying float vPart;
varying vec3 vCarPos;
varying vec4 vLamp;
varying vec4 vPaint;`;

const FRAG_PARS = /* glsl */ `
varying float vPart;
varying vec4 vLamp;
varying vec4 vPaint;
varying vec3 vCarPos;
uniform vec3 uCarHorizon, uCarGround;
uniform vec4 uLampPower;
uniform vec2 uLampPower2;
uniform float uWithin;
// brushed steel's grain: streaks along z, a millimetre or two wide (0 … 1), grey where they'd be finer than a pixel
float carGrain(vec3 p) {
  float u = p.y * 520.0 + p.x * 260.0, w = fwidth(u);
  float h = fract(sin(floor(u) * 12.9898 + floor(p.z * 3.0) * 4.1414) * 43758.5453);
  return mix(h, 0.5, smoothstep(0.35, 1.0, w));
}
vec3 carSky(vec3 d) {
  float y = d.y;
  vec3 up = mix(uCarHorizon, uEnvSky, pow(clamp(y, 0.0, 1.0), 0.55));
  vec3 down = mix(uCarHorizon * 0.55, uCarGround, smoothstep(0.0, 0.22, -y));
  return y > 0.0 ? up : down;
}`;

/** 1: the eye's inside the car, its windows seen out of (value) */
export const GLASS_WITHIN = { value: 0 };

function patch(sh: THREE.WebGLProgramParametersWithUniforms, see: boolean): void {
  sh.uniforms.uCarHorizon = CAR_ENV.horizon;
  sh.uniforms.uCarGround = CAR_ENV.ground;
  sh.uniforms.uLampPower = LAMP_UNIFORMS.a;
  sh.uniforms.uLampPower2 = LAMP_UNIFORMS.b;
  sh.uniforms.uWithin = GLASS_WITHIN;
  sh.vertexShader = sh.vertexShader
    .replace("#include <common>", `#include <common>\n${VERT_PARS}`)
    .replace("#include <begin_vertex>", `#include <begin_vertex>
      vPart = aPart;
      vCarPos = position;
      #ifdef USE_INSTANCING
        vLamp = iLamp; vPaint = iPaint;
      #else
        vLamp = vec4(0.0, 0.0, 0.0, 5.0); vPaint = vec4(0.0, 0.0, 0.0, 1.0);
      #endif`);
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", `#include <common>\n${FRAG_PARS}`)
    .replace("#include <color_fragment>", `#include <color_fragment>
      int carPart = int(vPart + 0.5);
      if (carPart == 1 && vPaint.w < 0.5) diffuseColor.rgb = vPaint.rgb;`)
    .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
      if (carPart == 1) { roughnessFactor = 0.3; metalnessFactor = vFx.y * 0.5; }
      else if (carPart == 2) { roughnessFactor = 0.05; metalnessFactor = 0.0; }
      else if (carPart == 10) { roughnessFactor = 0.14; metalnessFactor = 0.85; }
      else if (carPart == 12 || (carPart >= 3 && carPart <= 9)) { roughnessFactor = 0.1; metalnessFactor = 0.0; }
      else if (carPart == 11) { roughnessFactor = 0.9; metalnessFactor = 0.0; }
      else if (carPart == 14) { roughnessFactor = 0.34 + 0.12 * carGrain(vCarPos); metalnessFactor = 0.82; }`)
    .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      {
        float ind = mod(vLamp.w, 4.0) - 1.0, drlOn = vLamp.w < 3.5 ? 1.0 : 0.0;
        // (indicators: about 1.5 flashes a second, on a little longer than off, easing on and off as a bulb does)
        float blink = smoothstep(-0.25, 0.35, sin(uEnvTime * 9.4));
        vec3 ec = vec3(0.0); float e = 0.0;
        if (carPart == 3) { ec = vec3(1.0, 0.94, 0.82); e = vLamp.x * uLampPower.x; }
        else if (carPart == 4) { ec = vec3(0.86, 0.91, 1.0); e = drlOn * uLampPower.y * (1.0 - 0.45 * vLamp.x); }
        else if (carPart == 5) { ec = vec3(1.0, 0.0, 0.012); e = vLamp.x * uLampPower.z + vLamp.y * uLampPower.w; }
        else if (carPart == 6) { ec = vec3(1.0, 0.0, 0.012); e = vLamp.y * uLampPower.w; }
        else if (carPart == 7) { ec = vec3(1.0, 0.97, 0.92); e = vLamp.z * uLampPower2.x; }
        else if (carPart == 8) { ec = vec3(1.0, 0.4, 0.03); e = (ind > 0.5 ? blink : 0.0) * uLampPower2.y; }
        else if (carPart == 9) { ec = vec3(1.0, 0.4, 0.03); e = (ind < -0.5 || ind > 1.5 ? blink : 0.0) * uLampPower2.y; }
        // (a lit lamp's lens glows through its own colour: brightest in the middle of the face)
        totalEmissiveRadiance += ec * e;
      }`)
    .replace("#include <opaque_fragment>", `
      {
        vec3 vd = normalize(vViewPosition);
        float ndv = clamp(dot(normal, vd), 0.0, 1.0), fres = pow(1.0 - ndv, 5.0);
        vec3 rw = inverseTransformDirection(reflect(-vd, normal), viewMatrix);
        vec3 sky = carSky(rw);
        if (carPart == 2) {
          outgoingLight += sky * (0.05 + 0.85 * fres);
          ${see ? "diffuseColor.a = mix(mix(0.62, 0.98, fres), 0.12, uWithin);" : ""}
        } else if (carPart == 1) {
          outgoingLight += sky * ((0.035 + 0.6 * fres) + 0.45 * vFx.y * diffuseColor.rgb);
        } else if (carPart == 10) {
          outgoingLight += sky * diffuseColor.rgb * 0.85;
        } else if (carPart == 14) {
          // (no mirror: the sky the steel reflects blurred, half toward what's straight out from it, its streaks a little brighter and darker)
          vec3 nw = inverseTransformDirection(normal, viewMatrix);
          vec3 soft = mix(sky, carSky(normalize(nw + rw)), 0.55);
          outgoingLight += soft * diffuseColor.rgb * (0.5 + 0.3 * fres) * (0.85 + 0.3 * carGrain(vCarPos));
        } else if (carPart == 12 || (carPart >= 3 && carPart <= 9)) {
          outgoingLight += sky * (0.06 + 0.7 * fres) * (carPart == 12 ? 1.0 : 0.6);
        }
      }
      #include <opaque_fragment>`);
}

/** the lamps' power, shared by every car material (see LAMP_POWER) */
const LAMP_UNIFORMS = { a: { value: new THREE.Vector4() }, b: { value: new THREE.Vector2() } };
function syncPower(): void {
  LAMP_UNIFORMS.a.value.set(LAMP_POWER.head, LAMP_POWER.drl, LAMP_POWER.tail, LAMP_POWER.brake);
  LAMP_UNIFORMS.b.value.set(LAMP_POWER.reverse, LAMP_POWER.indicator);
}
syncPower();

let opaque: THREE.MeshStandardMaterial | null = null, seeThrough: THREE.MeshStandardMaterial | null = null;
let doubleSided: THREE.MeshStandardMaterial | null = null;

function make(see: boolean, side: THREE.Side): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side });
  if (see) { m.transparent = true; m.depthWrite = false; }
  // (its shadow cast by both sides of its faces: a body is a shell with no floor, and by its insides
  // alone, as three.js casts them, the sun would shine through its roof onto the road)
  m.shadowSide = THREE.DoubleSide;
  m.onBeforeCompile = sh => patch(sh, see);
  m.customProgramCacheKey = () => `car${see ? "-see" : ""}`;
  return lit(m, { kit: true });
}

/** The vehicles' material (opaque glass): for the traffic, and anything drawn with an `iLamp` / `iPaint` instance. */
export function carMaterial(): THREE.MeshStandardMaterial {
  return opaque ??= make(false, THREE.FrontSide);
}

/** The same, both sides of each face (a rig's body, seen from inside the cabin and through an open door). */
export function carMaterialDouble(): THREE.MeshStandardMaterial {
  return doubleSided ??= make(false, THREE.DoubleSide);
}

/** See-through glass (a rig's windows: tinted, the cabin showing through). */
export function carGlassMaterial(): THREE.MeshStandardMaterial {
  return seeThrough ??= make(true, THREE.DoubleSide);
}

/** Set the lamps' power (for tuning: playground). */
export function setLampPower(p: Partial<typeof LAMP_POWER>): void {
  Object.assign(LAMP_POWER, p);
  syncPower();
}

/** Keep the reflected sky's horizon and ground with the world's haze (call once a frame with the fog's colour). */
export function syncCarSky(fog: THREE.Color | null | undefined): void {
  if (!fog) return;
  CAR_ENV.horizon.value.copy(fog);
  CAR_ENV.ground.value.copy(fog).multiply(GROUND_TINT);
}
const GROUND_TINT = new THREE.Color(0.5, 0.43, 0.34);

/** Instance attributes for `n` instances of a car geometry: lamps (off, daytime lights off) and paint (kept). */
export function addCarInstances(g: THREE.BufferGeometry, n: number): { lamp: THREE.InstancedBufferAttribute; paint: THREE.InstancedBufferAttribute } {
  const lamp = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  const paint = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  for (let i = 0; i < n; i++) { lamp.array[i * 4 + 3] = 5; paint.array[i * 4 + 3] = 1; }
  lamp.setUsage(THREE.DynamicDrawUsage);
  paint.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("iLamp", lamp);
  g.setAttribute("iPaint", paint);
  return { lamp, paint };
}

/** ENV for the material's users (re-exported so a caller needn't reach into env/) */
export { ENV };
