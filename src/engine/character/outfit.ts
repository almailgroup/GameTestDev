import * as THREE from "three";
import { skinColor, type Look } from "./params";

/**
 * The skin and clothes, painted onto the body by the graphics card.
 *
 * There's no clothes texture to stretch: each point of the body knows where it sits in the body's
 * resting pose (arms out), and the shader decides from that whether it's skin, top, bottoms or
 * shoes, and draws the fabric's pattern there. Because it's worked out on the resting body, the
 * clothes stay put as the body moves and stretch with every height and build. Hem lines,
 * sleeve lengths and colours are numbers per person, so everyone shares one shader.
 */

/** Where things are on a body in its resting pose (the mesh's own coordinates, metres). */
export interface Landmarks {
  neckY: number;
  /** how far forward the neck is (the neckline goes round it) */
  neckZ: number;
  waistY: number;
  kneeY: number;
  ankleY: number;
  /** where the arm leaves the body, the elbow and the wrist, sideways from the middle */
  armX: number;
  elbowX: number;
  wristX: number;
}

const STYLE_TOP = { plain: 0, stripes: 1, twoTone: 2, check: 3 } as const;
const STYLE_BOTTOM = { plain: 0, jeans: 1, shorts: 0, skirt: 2 } as const;

type Uniforms = Record<string, THREE.IUniform>;

/** One material per person (they share the shader; only the numbers differ). */
export function outfitMaterial(marks: Landmarks): THREE.MeshStandardMaterial & { setLook(look: Look): void } {
  const u: Uniforms = {
    uSkin: { value: new THREE.Color() },
    uTopA: { value: new THREE.Color() },
    uTopB: { value: new THREE.Color() },
    uTopStyle: { value: 0 },
    uSleeveX: { value: 0 },
    uBottom: { value: new THREE.Color() },
    uBottomStyle: { value: 0 },
    uHemY: { value: 0 },
    uShoe: { value: new THREE.Color() },
    uShoeY: { value: marks.ankleY + 0.02 },
    uNeckY: { value: marks.neckY },
    uNeckZ: { value: marks.neckZ },
    uWaistY: { value: marks.waistY },
    uArmX: { value: marks.armX },
    uWristX: { value: marks.wristX },
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 }) as THREE.MeshStandardMaterial & { setLook(look: Look): void };
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vRest;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec3 vRest;
uniform vec3 uSkin, uTopA, uTopB, uBottom, uShoe;
uniform float uTopStyle, uSleeveX, uBottomStyle, uHemY, uShoeY, uNeckY, uNeckZ, uWaistY, uArmX, uWristX;
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// 0 skin, 1 top, 2 bottoms, 3 shoes; and how close to an edge (for a hem line)
vec2 region(vec3 p) {
  float ax = abs(p.x);
  bool arm = ax > uArmX && p.y > uWaistY;
  if (p.y < uShoeY) return vec2(3.0, uShoeY - p.y);
  if (arm) {
    if (ax > uWristX) return vec2(0.0, 1.0);
    return ax < uSleeveX ? vec2(1.0, uSleeveX - ax) : vec2(0.0, 1.0);
  }
  // the neckline goes round the neck: it is lowest at the neck and rises over the shoulders,
  // dipping a little at the front
  float r = length(vec2(p.x, p.z - uNeckZ));
  float neck = uNeckY + max(0.0, r - 0.062) * 1.8 - 0.018 * smoothstep(0.0, 0.06, p.z - uNeckZ);
  if (p.y > neck) return vec2(0.0, 1.0);
  if (p.y > uWaistY) return vec2(1.0, min(neck - p.y, p.y - uWaistY));
  if (p.y > uHemY) return vec2(2.0, min(uWaistY - p.y + 0.02, p.y - uHemY));
  return vec2(0.0, 1.0);
}`)
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", `
vec2 reg = region(vRest);
float ax = abs(vRest.x);
vec3 col = uSkin;
float rough = 0.55;
float fabric = noise3(vRest * 380.0) * 0.06 + noise3(vRest * 40.0) * 0.05;
if (reg.x > 0.5 && reg.x < 1.5) {
  vec3 a = uTopA, b = uTopB;
  float along = ax > uArmX ? ax : vRest.y;
  if (uTopStyle > 0.5 && uTopStyle < 1.5) col = mod(floor(along * 28.0), 2.0) < 1.0 ? a : b;
  else if (uTopStyle > 1.5 && uTopStyle < 2.5) col = (ax > uArmX || vRest.y > uNeckY - 0.11) ? b : a;
  else if (uTopStyle > 2.5) { float c = mod(floor(vRest.x * 22.0) + floor(vRest.y * 22.0), 2.0); col = mix(a, b, 0.25 + 0.5 * c); }
  else col = a;
  col *= 1.0 - fabric;
  rough = 0.85;
} else if (reg.x > 1.5 && reg.x < 2.5) {
  col = uBottom;
  if (uBottomStyle > 0.5 && uBottomStyle < 1.5) col *= 0.88 + 0.24 * noise3(vec3(vRest.x * 900.0, vRest.y * 60.0, vRest.z * 900.0));
  col *= 1.0 - fabric;
  rough = 0.9;
} else if (reg.x > 2.5) {
  col = uShoe * (vRest.y < 0.018 ? 0.55 : 1.0);
  rough = 0.45;
}
// a darker line along every hem and seam
if (reg.x > 0.5) col *= mix(0.72, 1.0, smoothstep(0.0, 0.008, reg.y));
vec4 diffuseColor = vec4( col, opacity );`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = rough;");
  };
  // every person shares the compiled shader; only the numbers differ
  mat.customProgramCacheKey = () => "outfit-v2";
  mat.setLook = (look: Look) => {
    (u.uSkin!.value as THREE.Color).set(skinColor(look.skin));
    (u.uTopA!.value as THREE.Color).set(look.top.color);
    (u.uTopB!.value as THREE.Color).set(look.top.color2);
    u.uTopStyle!.value = STYLE_TOP[look.top.style];
    // sleeve: 0 vest, ~0.3 short, 1 long (to the wrist)
    u.uSleeveX!.value = look.top.sleeve <= 0.02 ? marks.armX : marks.armX + (marks.wristX - marks.armX) * look.top.sleeve;
    (u.uBottom!.value as THREE.Color).set(look.bottom.color);
    u.uBottomStyle!.value = STYLE_BOTTOM[look.bottom.style];
    // bottoms from the waist down to between the knee (length ~0.4) and the ankle (1)
    const hem = marks.waistY - (marks.waistY - marks.ankleY) * look.bottom.length;
    u.uHemY!.value = Math.max(marks.ankleY + 0.04, hem);
    (u.uShoe!.value as THREE.Color).set(look.shoes);
  };
  return mat;
}
