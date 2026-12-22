import * as THREE from "three";
import type { LampKind } from "./modelCars";

/**
 * A near model's materials made one (tools/model-cars/pack.mjs): the pictures side by side in an
 * atlas, and what differed from material to material written on the corners. This draws them: each
 * corner's colour, roughness, metal and glow, the paint in a rig's own colour, and the lamps as
 * bright as the rig says, all in one draw call for whatever's solid.
 */

/** the lamps by their number on the corners (1 is paint, 9 the cabin's inside, 0 anything else) */
export const PACKED_LAMPS: readonly (LampKind | null)[] = [null, null, "head", "drl", "tail", "brake", "reverse", "indL", "indR", null];
const INSIDE = 9;
/** how much of the daylight outside there is in a cabin wherever a shadow falls: light comes in at every window, and off the seats, which no lamp here does */
const FILL = 0.3;
/** (the red ones all red: as bright as they are, a touch of green comes out orange) */
const LAMP_COLOUR: Record<LampKind, string> = { head: "#fff3e2", drl: "#f4f8ff", tail: "#ff0502", brake: "#ff0401", reverse: "#ffffff", indL: "#ff8a10", indR: "#ff8a10" };
const COLOURS = PACKED_LAMPS.map(k => new THREE.Color(k ? LAMP_COLOUR[k] : 0));

/**
 * The bumps' picture, as three reads it, but level where it's as good as level: plain paint sits on
 * one dot of the atlas, where which way across the picture runs is anyone's guess, and the least
 * slope there would come out as grain all over a glossy door.
 */
const BUMPS = THREE.ShaderChunk.normal_fragment_maps.replace("mapN.xy *= normalScale;", "mapN.xy *= normalScale * smoothstep(0.025, 0.06, length(mapN.xy));");

/** a rig's own: its paint (w 1: painted; 0: the model's own colour), how bright each lamp is, and `daylight` in its cabin (0 … 1) */
export interface PackedLook { paint: THREE.Vector4; lamps: Float32Array; daylight(k: number): void }

/** Make a packed material draw what's on its corners; returns what may be changed on it. (A copy of one has to be dressed itself.) */
export function dressPacked(m: THREE.MeshStandardMaterial): PackedLook {
  const lamps = new Float32Array(PACKED_LAMPS.length), look: PackedLook = { paint: new THREE.Vector4(1, 1, 1, 0), lamps, daylight(k) { lamps[INSIDE] = k * FILL; } };
  look.daylight(1);
  m.onBeforeCompile = sh => {
    sh.uniforms.uPackPaint = { value: look.paint };
    sh.uniforms.uPackLamps = { value: look.lamps };
    sh.uniforms.uPackColours = { value: COLOURS };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec4 _tint; attribute vec4 _look;
        uniform vec4 uPackPaint; uniform float uPackLamps[${PACKED_LAMPS.length}]; uniform vec3 uPackColours[${PACKED_LAMPS.length}];
        varying vec4 vPackTint; varying vec4 vPackLook; varying vec3 vPackLamp;`)
      .replace("#include <uv_vertex>", `#include <uv_vertex>
        { int kind = int(_look.z * 255.0 + 0.5);
          vPackTint = vec4(_tint.rgb * _tint.rgb, _tint.a);
          if (kind == 1 && uPackPaint.w > 0.5) vPackTint.rgb = uPackPaint.rgb;
          vPackLook = vec4(_look.x, _look.y, _look.w * 4.0, kind == ${INSIDE} ? uPackLamps[${INSIDE}] : 0.0);
          vPackLamp = kind > 1 ? uPackColours[kind] * uPackLamps[kind] : vec3(0.0); }`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec4 vPackTint; varying vec4 vPackLook; varying vec3 vPackLamp;")
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor *= vPackTint;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor *= vPackLook.x;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= vPackLook.y;")
      .replace("#include <normal_fragment_maps>", BUMPS)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        { float glows = vPackLook.z;
          #ifdef USE_ROUGHNESSMAP
            glows *= texelRoughness.r;
          #endif
          // (a lamp lit: its reflector and its strips brighter than the dark between them)
          totalEmissiveRadiance += diffuseColor.rgb * (glows + vPackLook.w) + vPackLamp * (0.12 + 0.88 * min(1.0, 1.8 * max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)))); }`);
  };
  m.customProgramCacheKey = () => "packed";
  m.needsUpdate = true;
  return look;
}
