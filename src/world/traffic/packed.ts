import * as THREE from "three";
import type { LampKind } from "./modelCars";

/**
 * A near model's materials made one (tools/model-cars/pack.mjs): the pictures side by side in an
 * atlas, and what differed from material to material written on the corners. This draws them: each
 * corner's colour, roughness, metal and glow, the paint in a rig's own colour, and the lamps as
 * bright as the rig says, all in one draw call for whatever's solid.
 */

/** the lamps by their number on the corners (1 is paint, 0 anything else) */
export const PACKED_LAMPS: readonly (LampKind | null)[] = [null, null, "head", "drl", "tail", "brake", "reverse", "indL", "indR"];
export const LAMP_COLOUR: Record<LampKind, string> = { head: "#fff3e2", drl: "#f4f8ff", tail: "#ff1a10", brake: "#ff1408", reverse: "#ffffff", indL: "#ff8a10", indR: "#ff8a10" };
const COLOURS = PACKED_LAMPS.map(k => new THREE.Color(k ? LAMP_COLOUR[k] : 0));

/** a rig's own: its paint (w 1: painted; 0: the model's own colour), and how bright each lamp is */
export interface PackedLook { paint: THREE.Vector4; lamps: Float32Array }

/** Make a packed material draw what's on its corners; returns what may be changed on it. (A copy of one has to be dressed itself.) */
export function dressPacked(m: THREE.MeshStandardMaterial): PackedLook {
  const look: PackedLook = { paint: new THREE.Vector4(1, 1, 1, 0), lamps: new Float32Array(PACKED_LAMPS.length) };
  m.onBeforeCompile = sh => {
    sh.uniforms.uPackPaint = { value: look.paint };
    sh.uniforms.uPackLamps = { value: look.lamps };
    sh.uniforms.uPackColours = { value: COLOURS };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec4 _tint; attribute vec4 _look;
        uniform vec4 uPackPaint; uniform float uPackLamps[${PACKED_LAMPS.length}]; uniform vec3 uPackColours[${PACKED_LAMPS.length}];
        varying vec4 vPackTint; varying vec3 vPackLook; varying vec3 vPackLamp;`)
      .replace("#include <uv_vertex>", `#include <uv_vertex>
        { int kind = int(_look.z * 255.0 + 0.5);
          vPackTint = vec4(_tint.rgb * _tint.rgb, _tint.a);
          if (kind == 1 && uPackPaint.w > 0.5) vPackTint.rgb = uPackPaint.rgb;
          vPackLook = vec3(_look.x, _look.y, _look.w * 4.0);
          vPackLamp = kind > 1 ? uPackColours[kind] * uPackLamps[kind] : vec3(0.0); }`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec4 vPackTint; varying vec3 vPackLook; varying vec3 vPackLamp;")
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor *= vPackTint;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor *= vPackLook.x;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= vPackLook.y;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        { float glows = vPackLook.z;
          #ifdef USE_ROUGHNESSMAP
            glows *= texelRoughness.r;
          #endif
          // (a lamp lit: its reflector and its strips brighter than the dark between them)
          totalEmissiveRadiance += diffuseColor.rgb * glows + vPackLamp * (0.12 + 0.88 * min(1.0, 1.8 * max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)))); }`);
  };
  m.customProgramCacheKey = () => "packed";
  m.needsUpdate = true;
  return look;
}
