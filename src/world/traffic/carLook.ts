import * as THREE from "three";
import { carEnvMap } from "./carSky";

/**
 * What a car's surfaces do with the light, the same words in every material a car is drawn with:
 * the near models' (packed.ts), the traffic's and the parked cars' (carMaterial.ts) and the wheels'
 * (wheelShapes.ts). So a car's paint is the same colour and has the same shine whichever draws it.
 *
 * - Paint: its colour under a clear lacquer. Light colours are plain; from silver down there's metal
 *   in them, with a faint sparkle close by. `wear` (0 … 1, each car's own) is how long since it was
 *   washed: none to about a half, then a film of dust, most of it low down and on what faces up; from
 *   0.93 an old car's paint, chalky from the sun, its lacquer gone dull.
 * - Everything mirrors one picture of the sky and the town (carSky.ts), and takes a little of its
 *   light all round; the cabin only a little of either.
 */

/** how much of the mirrored sky's own light a car's surfaces take besides the world's sky lamp, which has most of it already */
const BOUNCE = 0.22;

/** glass and lamps mirror less of the sky than paint: a dark window stays dark, a tail lamp red */
export const GLASS_MIRRORS = 0.45;

/** the lacquer: a computer draws it as a layer of its own; a phone puts it in the paint's own shine */
export const LACQUER = { on: true };

/** in the fragment shader's head */
export const CAR_LOOK = /* glsl */ `
float carCoat = 0.0, carCoatRough = 0.05, carIn = 0.0, carMirrors = 1.0;
float carHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
/** the dust on it: h above the ground, up how much it faces the sky */
float carDust(vec3 p, float h, float up, float wear) {
  float d = smoothstep(0.45, 0.95, wear);
  if (d <= 0.0) return 0.0;
  float blot = 0.5 + 0.25 * (sin(p.x * 5.1 + p.z * 3.7) * sin(p.z * 6.3 - p.y * 4.1) + sin(p.y * 9.7 + p.z * 2.3));
  return d * (0.36 * smoothstep(1.05, 0.15, h) + 0.2 * max(up, 0.0) + 0.06) * (0.78 + 0.28 * blot);
}
// how much shade a panel's lip (in the gap by the next panel) is drawn in: a gap's a few millimetres
// wide, so where a pixel's wider than that it's fainter, or it would be a row of black dots along the panel
float carLip(float shade, vec3 p) { return shade * min(1.0, 0.018 / max(length(dFdx(p)) + length(dFdy(p)), 1e-5)); }
const vec3 CAR_DUST = vec3(0.47, 0.38, 0.27);
void carPaint(inout vec3 c, inout float rough, inout float metal, vec3 p, float h, float up, float wear) {
  float old = smoothstep(0.92, 0.96, wear), l = dot(c, vec3(0.3, 0.5, 0.2)), flakes = 1.0 - smoothstep(0.4, 0.66, l);
  c = mix(c, vec3(l) * 1.08 + 0.05, 0.36 * old);
  flakes *= 1.0 - 0.8 * old;
  // (its flakes: one a square millimetre or so, gone where they'd be finer than a pixel)
  vec3 q = p * 1500.0;
  float w = max(fwidth(q.x), max(fwidth(q.y), fwidth(q.z))), sparkle = flakes * (1.0 - smoothstep(0.5, 1.6, w));
  if (sparkle > 0.0) c *= 1.0 + sparkle * (0.42 * carHash(floor(q)) - 0.21);
  float d = carDust(p, h, up, wear);
  c = mix(c, CAR_DUST, d);
  // (light colours have none of the metal: a white car is white)
  metal = 0.52 * flakes * (1.0 - d);
  #ifdef USE_CLEARCOAT
    rough = mix(mix(0.62, 0.42, flakes), 0.85, max(d, 0.6 * old));
    carCoat = (1.0 - 0.75 * d) * (1.0 - 0.7 * old);
    carCoatRough = 0.045 + 0.35 * d + 0.25 * old;
  #else
    rough = mix(mix(0.2, 0.26, flakes), 0.75, max(d, 0.7 * old));
  #endif
}`;

/** give the lacquer's numbers to three.js's own clear coat, and the mirrored sky its place among the lights */
export function carLights(sh: THREE.WebGLProgramParametersWithUniforms): void {
  sh.uniforms.clearcoat ??= { value: 1 };
  sh.uniforms.clearcoatRoughness ??= { value: 0.05 };
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>
      #ifdef USE_CLEARCOAT
        material.clearcoat = carCoat;
        material.clearcoatRoughness = min(1.0, max(carCoatRough, 0.045) + geometryRoughness);
      #endif`)
    // (under its lacquer the colour's never seen at a glancing angle, as light bends going in: the edge of a dark car goes pale once, not twice)
    .replace("#include <lights_fragment_begin>", `
      #ifdef USE_CLEARCOAT
        material.specularF90 *= 1.0 - 0.8 * carCoat;
      #endif
      #include <lights_fragment_begin>`)
    .replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
      #ifdef USE_ENVMAP
        iblIrradiance *= ${BOUNCE.toFixed(2)} * (1.0 - 0.7 * carIn);
        radiance *= (1.0 - 0.72 * carIn) * carMirrors;
        #ifdef USE_CLEARCOAT
          clearcoatRadiance *= carMirrors;
        #endif
      #endif`);
}

/** Make a material ready for `carLights`: the picture it mirrors, and the lacquer if it's drawn as a layer. */
export function carReflects(m: THREE.MeshStandardMaterial, lacquer: boolean): void {
  m.envMap = carEnvMap();
  m.envMapIntensity = 1;
  if (lacquer && LACQUER.on) m.defines = { ...m.defines, USE_CLEARCOAT: "" };
}
/** which of the two a program is (for its key) */
export const lookKey = (): string => (LACQUER.on ? "+" : "-");

/**
 * How long since a car was washed, 0 … 1 (`wear` above), by its own number: most are clean or near
 * enough, a fifth have a film of dust, one in twenty-five or so is an old one the sun has faded.
 */
export function wearOf(uid: number): number {
  let t = Math.imul(uid ^ 0x2f6b51a3, 0x9e3779b1);
  t ^= t >>> 15; t = Math.imul(t, 0x85ebca6b); t ^= t >>> 13;
  const r = (t >>> 0) / 4294967296;
  return r < 0.72 ? r * 0.7 : r < 0.955 ? 0.504 + (r - 0.72) * 1.75 : 0.93 + (r - 0.955) * 1.5;
}

const EDGED = ["uv_pars", "normal_pars", "color_pars"] as const;
/**
 * Along a face's edge a pixel's only partly on it, and what's carried across the face would be read at
 * the pixel's middle, off it: past the end of its picture, its shading turned too far. That's a dark
 * or a bright dot, and a row of them along every line of the car. Read inside the face instead.
 * (Last in a car material's onBeforeCompile: it goes over what's declared by then.)
 */
export function noDots(sh: { vertexShader: string; fragmentShader: string }): void {
  const inside = (s: string): string => s.replace(/(?<!(?:flat|centroid) )\bvarying (?=(?:float|vec[234]|mat[34]) )/g, "centroid varying ");
  for (const [k, end] of [["vertexShader", "vertex"], ["fragmentShader", "fragment"]] as const) {
    for (const c of EDGED) sh[k] = sh[k].replace(`#include <${c}_${end}>`, THREE.ShaderChunk[`${c}_${end}`]);
    sh[k] = inside(sh[k]);
  }
}
