import * as THREE from "three";
import { ENV } from "./shared";

/**
 * The breeze in the trees close by: a trunk leans and comes back a little, more the higher up it is,
 * and the leaves farther out from it stir on their own, quicker. It comes in gusts that cross the
 * city, so a row of palms moves one after the other; a dust storm throws them about.
 */

/** the way it blows (down the Gulf, from the north-west), x and z */
export const WIND = new THREE.Vector2(0.62, 0.785);

/** how far (m) a point `h` m up and `out` m from the trunk's line is blown at `t` s, `phase` its tree's own: the lean (along the wind) and the stir (up and down); as the shader has it */
export function blown(h: number, out: number, t: number, phase: number, storm = 0): { lean: number; stir: number } {
  const gust = 0.6 + 0.4 * Math.sin(t * 0.31 + phase * 0.5), k = 1 + 2.5 * storm, up = Math.max(0, h);
  return {
    lean: k * gust * 0.0011 * Math.min(up * up, 200) * (0.55 + 0.45 * Math.sin(t * 1.15 + phase)),
    stir: k * gust * 0.02 * Math.min(out, 4) * Math.sin(t * 2.7 + phase * 1.7 + out * 1.3 + h * 0.6),
  };
}

const GLSL = /* glsl */ `
  #ifdef USE_INSTANCING
  {
    vec3 bAt = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
    vec3 bUp = mat3(instanceMatrix) * transformed;
    float bT = uBreeze.x, bK = 1.0 + 2.5 * uBreezeDust.z, bP = dot(bAt.xz, vec2(0.043, 0.057));
    float bH = max(bUp.y, 0.0), bO = min(length(bUp.xz), 4.0), bG = 0.6 + 0.4 * sin(bT * 0.31 + bP * 0.5);
    float lean = bK * bG * 0.0011 * min(bH * bH, 200.0) * (0.55 + 0.45 * sin(bT * 1.15 + bP));
    float stir = bK * bG * 0.02 * bO * sin(bT * 2.7 + bP * 1.7 + length(bUp.xz) * 1.3 + bUp.y * 0.6);
    vec3 bBy = vec3(uBreeze.y * lean, stir, uBreeze.z * lean);
    // (back into the tree's own frame: turned and stretched, never sheared)
    mat3 bM = mat3(instanceMatrix);
    transformed += (bBy * bM) / vec3(dot(bM[0], bM[0]), dot(bM[1], bM[1]), dot(bM[2], bM[2]));
  }
  #endif`;

const blow = { value: new THREE.Vector3(0, WIND.x, WIND.y) };

/** Set the air moving (each frame, `t` s). */
export function breeze(t: number): void { blow.value.x = t % 7200; }

/** Let a tree's material (instanced) move in the breeze. */
export function inBreeze<T extends THREE.Material>(m: T): T {
  if (m.userData.breeze) return m;
  m.userData.breeze = true;
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.uniforms.uBreeze = blow;
    sh.uniforms.uBreezeDust = ENV.dust;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uBreeze, uBreezeDust;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${GLSL}`);
  };
  m.customProgramCacheKey = () => `${key.call(m)}|breeze`;
  m.needsUpdate = true;
  return m;
}
