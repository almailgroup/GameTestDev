import * as THREE from "three";
import { ENV, lit } from "../env/shared";
import { CABIN_PARS, cabinPicture } from "./cabins";
import { CAR_LOOK, carLights, carReflects, GLASS_MIRRORS, lookKey, noDots } from "./carLook";
import { CAR_ENV, syncCarSky } from "./carSky";

export { CAR_ENV, syncCarSky };

/**
 * The vehicles' material: the colour, the shine and the metal at each corner, taken from the near
 * model (`aSurf`: how much it glows at night, roughness, metalness), in the world's light and
 * mirroring the sky and the town as the near models do (carLook.ts, carSky.ts); and by what each
 * face is (`aPart`, carMesh.ts):
 *
 * - paint: under its lacquer (carLook.ts); a traffic instance may repaint it (`iPaint`: rgb, and w 0
 *   to repaint, 1 to keep the corner's colour);
 * - glass: tinted, and behind it the car's cabin with whoever's aboard, worked out dot by dot along
 *   the line of sight (cabins.ts): no more triangles or draws than a painted-over window; see-through
 *   (`seeThrough`) for the Cybertruck's rig, where the real cabin shows;
 * - chrome, rims, trim: as their corners say; the lamps' lenses with a clear cover's shine;
 * - brushed stainless steel (the Cybertruck): metallic but not a mirror, with a fine grain of
 *   streaks along its length (faded out where it's too fine to see);
 * - the lamps, lit by `iLamp` (per instance: x the headlamps, y the brake, z reverse, w the
 *   indicator + 1 (0 right, 1 none, 2 left, 3 both: the hazard lights), plus 4 with the daytime lights off). Lit lamps are far
 *   brighter than anything lit by the sun, as real ones are: the tone mapping takes them to white
 *   hot cores (headlamps), deep red going pink-white (brake lamps), amber.
 *
 * `iCar`: each instance's own dust (carLook.ts `wear`), who's aboard (cabins.ts), its own number
 * (0 … 1: what they wear), and its model's row in the cabins' picture.
 */

/** what the lamps put out, in the material's units (multiples of a white face in full sun) */
export const LAMP_POWER = { head: 5.4, drl: 2.56, tail: 0.63, brake: 1.8, reverse: 2.4, indicator: 3 };

const VERT_PARS = /* glsl */ `
attribute float aPart;
attribute vec3 aSurf;
attribute vec4 iLamp;
attribute vec4 iPaint;
attribute vec4 iCar;
varying float vPart;
varying vec3 vCarPos;
varying vec3 vCarRay;
varying vec3 vSurf;
varying float vCarHigh;
varying vec4 vLamp;
varying vec4 vPaint;
flat varying vec4 vCar;`;

const FRAG_PARS = /* glsl */ `
varying float vPart;
varying vec3 vCarPos;
varying vec3 vCarRay;
varying vec3 vSurf;
varying float vCarHigh;
varying vec4 vLamp;
varying vec4 vPaint;
flat varying vec4 vCar;
uniform vec4 uLampPower;
uniform vec2 uLampPower2;
uniform float uWithin;
// brushed steel's grain: streaks along z, a millimetre or two wide (0 … 1), grey where they'd be finer than a pixel
float carGrain(vec3 p) {
  float u = p.y * 520.0 + p.x * 260.0, w = fwidth(u);
  float h = fract(sin(floor(u) * 12.9898 + floor(p.z * 3.0) * 4.1414) * 43758.5453);
  return mix(h, 0.5, smoothstep(0.35, 1.0, w));
}`;

/** 1: the eye's inside the car, its windows seen out of (value) */
export const GLASS_WITHIN = { value: 0 };

function patch(sh: THREE.WebGLProgramParametersWithUniforms, see: boolean): void {
  sh.uniforms.uLampPower = LAMP_UNIFORMS.a;
  sh.uniforms.uLampPower2 = LAMP_UNIFORMS.b;
  sh.uniforms.uWithin = GLASS_WITHIN;
  sh.uniforms.uCabins = cabinPicture;
  carLights(sh);
  sh.vertexShader = sh.vertexShader
    .replace("#include <common>", `#include <common>\n${VERT_PARS}`)
    // (the colours are kept as their square roots: more steps for the dark ones)
    .replace("#include <color_vertex>", "#include <color_vertex>\nvColor.rgb *= vColor.rgb;")
    .replace("#include <begin_vertex>", `#include <begin_vertex>
      vPart = aPart; vSurf = aSurf; vCarPos = position;
      {
        mat4 cm = modelMatrix;
        #ifdef USE_INSTANCING
          cm = modelMatrix * instanceMatrix;
          vLamp = iLamp; vPaint = iPaint; vCar = iCar;
        #else
          vLamp = vec4(0.0, 0.0, 0.0, 5.0); vPaint = vec4(0.0, 0.0, 0.0, 1.0); vCar = vec4(0.0);
        #endif
        vCarHigh = (cm * vec4(position, 1.0)).y - cm[3].y;
        vCarRay = position - (cameraPosition - cm[3].xyz) * mat3(cm);
      }`);
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", `#include <common>\n${CAR_LOOK}\n${FRAG_PARS}\n${see ? "" : CABIN_PARS}`)
    .replace("#include <color_fragment>", `#include <color_fragment>
      int carPart = int(vPart + 0.5);
      float carLipped = carLip(vSurf.x, vCarPos);
      if (carPart == 1) {
        if (vPaint.w < 0.5) diffuseColor.rgb = vPaint.rgb;
        // (a panel's lip, turned in under the next one's: in its shade)
        diffuseColor.rgb *= 1.0 - carLipped;
      }
      if (carPart == 2) diffuseColor.rgb = vec3(0.004, 0.0045, 0.005);`)
    .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
      roughnessFactor = vSurf.y; metalnessFactor = vSurf.z;
      if (carPart == 2) { roughnessFactor = 0.05; metalnessFactor = 0.0; }
      else if (carPart == 11) carIn = 1.0;
      else if (carPart == 14) { roughnessFactor = 0.34 + 0.12 * carGrain(vCarPos); metalnessFactor = 0.82; }`)
    .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      {
        float up = transformDirectionByInverseViewMatrix(normal, viewMatrix).y;
        if (carPart == 2 || carPart == 12 || (carPart >= 3 && carPart <= 9)) carMirrors = ${GLASS_MIRRORS.toFixed(2)};
        if (carPart == 1) carPaint(diffuseColor.rgb, roughnessFactor, metalnessFactor, vCarPos, vCarHigh, up, vCar.x);
        else if (carPart == 12 || (carPart >= 3 && carPart <= 9)) { carCoat = 1.0; carCoatRough = 0.05; }
        else if (carPart != 2 && carPart != 11) {
          float d = 0.3 * carDust(vCarPos, vCarHigh, up, vCar.x);
          diffuseColor.rgb = mix(diffuseColor.rgb, CAR_DUST, d); roughnessFactor = mix(roughnessFactor, 0.9, d); metalnessFactor *= 1.0 - d;
        }
        float ind = mod(vLamp.w, 4.0) - 1.0, drlOn = vLamp.w < 3.5 ? 1.0 : 0.0;
        // (indicators: about 1.5 flashes a second, on a little longer than off, easing on and off as a bulb does)
        float blink = smoothstep(-0.25, 0.35, sin(uEnvTime * 9.4));
        vec3 ec = vec3(0.0); float e = 0.0;
        if (carPart == 3) { ec = vec3(1.0, 0.94, 0.82); e = vLamp.x * uLampPower.x; }
        else if (carPart == 4) {
          // (white, or a few cars' own amber, as close by)
          vec3 own = diffuseColor.rgb;
          ec = own.r > 0.04 && own.b < own.r * 0.35 ? own / own.r : vec3(0.86, 0.91, 1.0); e = max(drlOn, vLamp.x) * uLampPower.y;
        }
        else if (carPart == 5) { ec = vec3(1.0, 0.002, 0.001); e = max(vLamp.x * uLampPower.z, vLamp.y * uLampPower.w); }
        else if (carPart == 6) { ec = vec3(1.0, 0.002, 0.001); e = vLamp.y * uLampPower.w * 1.2; }
        else if (carPart == 7) { ec = vec3(1.0, 0.97, 0.92); e = vLamp.z * uLampPower2.x; }
        else if (carPart == 8) { ec = vec3(1.0, 0.4, 0.03); e = (ind > 0.5 ? blink : 0.0) * uLampPower2.y; }
        else if (carPart == 9) { ec = vec3(1.0, 0.4, 0.03); e = (ind < -0.5 || ind > 1.5 ? blink : 0.0) * uLampPower2.y; }
        // (each corner of a lamp gives as much of it as it does on the near model: its reflector and its strips most)
        totalEmissiveRadiance += ec * e * vSurf.x;
        if (carPart != 1 && e <= 0.0 && !(carPart >= 3 && carPart <= 9)) totalEmissiveRadiance += diffuseColor.rgb * vSurf.x * uEnvNight * 2.0;
      }`)
    .replace("#include <opaque_fragment>", `
      if (carPart == 2) {
        float fres = 0.04 + 0.96 * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 5.0);
        ${see
          ? "diffuseColor.a = mix(1.0 - (1.0 - 0.5) * (1.0 - fres), 0.12, uWithin); outgoingLight = totalDiffuse + totalSpecular / diffuseColor.a;"
          : `// (looking out through the far windows: the street and the sky the other side; this one's tint takes half of it, as close by)
        vec3 way = normalize(vCarRay), beyond = textureLod(envMap, normalize(vEnvWP - cameraPosition), 1.0).rgb;
        // (a roof of black glass has the lining under it: nobody's seen from above)
        float roofY = texelFetch(uCabins, ivec2(0, int(vCar.w + 0.5)), 0).z,
          lined = smoothstep(0.93, 0.97, transformDirectionByInverseViewMatrix(normal, viewMatrix).y) * smoothstep(roofY - 0.17, roofY - 0.1, vCarPos.y);
        outgoingLight = carCabin(vCarPos, way, vCar, beyond * 0.5, 1.0 - 0.9 * uEnvNight) * 0.52 * (1.0 - fres) * (1.0 - 0.88 * lined) + totalSpecular;`}
      }
      #include <opaque_fragment>`);
  noDots(sh);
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
  carReflects(m, true);
  if (see) { m.transparent = true; m.depthWrite = false; }
  // (its shadow cast by both sides of its faces: a body is a shell with no floor, and by its insides
  // alone, as three.js casts them, the sun would shine through its roof onto the road)
  m.shadowSide = THREE.DoubleSide;
  m.onBeforeCompile = sh => patch(sh, see);
  m.customProgramCacheKey = () => `car${see ? "-see" : ""}${lookKey()}`;
  return lit(m);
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

export interface CarInstances { lamp: THREE.InstancedBufferAttribute; paint: THREE.InstancedBufferAttribute; /** wear, who's aboard, its own number, its cabin's row */ car: THREE.InstancedBufferAttribute }

/** Instance attributes for `n` instances of a car geometry: lamps (off, daytime lights off), paint (kept), and what's each one's own (clean, nobody aboard; `cabin`: its model's row in the cabins' picture). */
export function addCarInstances(g: THREE.BufferGeometry, n: number, cabin = 0): CarInstances {
  const lamp = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  const paint = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  const car = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  for (let i = 0; i < n; i++) { lamp.array[i * 4 + 3] = 5; paint.array[i * 4 + 3] = 1; car.array[i * 4 + 3] = cabin; }
  for (const a of [lamp, paint, car]) a.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("iLamp", lamp);
  g.setAttribute("iPaint", paint);
  g.setAttribute("iCar", car);
  if (!g.getAttribute("aSurf")) g.setAttribute("aSurf", surfacesOf(g));
  return { lamp, paint, car };
}

/** The surfaces of a shape drawn by hand (carMesh.ts: glow and gloss in `aFx`, and what each face is), and its colours made their square roots, as the material has them. */
export function surfacesOf(g: THREE.BufferGeometry): THREE.BufferAttribute {
  const fx = g.getAttribute("aFx"), part = g.getAttribute("aPart"), col = g.getAttribute("color"), n = g.getAttribute("position").count, out = new Uint8Array(n * 3), c = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = part ? Math.round(part.getX(i)) : 0, gloss = fx ? fx.getY(i) : 0;
    // (a lamp's face: how much of its light it gives)
    out[i * 3] = Math.round((p >= 3 && p <= 9 ? (p === 5 || p === 6 ? 0.4 : p === 8 || p === 9 ? 0.55 : 1) : fx ? fx.getX(i) : 0) * 255);
    out[i * 3 + 1] = Math.round((p === 10 ? 0.16 : p === 11 ? 0.88 : 0.8 + (0.14 - 0.8) * gloss) * 255);
    out[i * 3 + 2] = Math.round((p === 10 ? 0.9 : p === 11 ? 0 : 0.3 * gloss) * 255);
    for (let a = 0; a < 3; a++) c[i * 3 + a] = Math.round(Math.sqrt(Math.max(0, col ? col.getComponent(i, a) : 1)) * 255);
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3, true));
  return new THREE.BufferAttribute(out, 3, true);
}

/** ENV for the material's users (re-exported so a caller needn't reach into env/) */
export { ENV };
