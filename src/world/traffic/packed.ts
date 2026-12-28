import * as THREE from "three";
import type { LampKind } from "./modelCars";
import { lit } from "../env/shared";
import { CAR_LOOK, carLights, carReflects, GLASS_MIRRORS, lookKey, noDots } from "./carLook";

/**
 * A near model's materials made one (tools/model-cars/pack.mjs): the pictures side by side in an
 * atlas, and what differed from material to material written on the corners. This draws them: each
 * corner's colour, roughness, metal, shine and glow, the paint in a rig's own colour, and the lamps
 * as bright as the rig says, all in one draw call for whatever's solid.
 */

/** the lamps by their number on the corners (1 is paint, 9 the cabin's inside, 0 anything else) */
export const PACKED_LAMPS: readonly (LampKind | null)[] = [null, null, "head", "drl", "tail", "brake", "reverse", "indL", "indR", null];
const INSIDE = 9;
/** a corner's third number: what it is, and ten times how much it shines at a glance (0 … SHINE: KHR_materials_specular's strength, for what isn't metal) */
const SHINE = 24;
export const packedKind = (z: number): number => Math.round(z * 255) % 10;
/** how much of the daylight outside there is in a cabin wherever a shadow falls: light comes in at every window, and off the seats, which no lamp here does */
const FILL = 0.36;
/** (the red ones all red: as bright as they are, a touch of green comes out orange) */
const LAMP_COLOUR: Record<LampKind, string> = { head: "#fff3e2", drl: "#f4f8ff", tail: "#ff0502", brake: "#ff0401", reverse: "#ffffff", indL: "#ff8a10", indR: "#ff8a10" };
const COLOURS = PACKED_LAMPS.map(k => new THREE.Color(k ? LAMP_COLOUR[k] : 0));

/**
 * The bumps' picture, as three reads it, but level where it's as good as level: plain paint sits on
 * one dot of the atlas, where which way across the picture runs is anyone's guess, and the least
 * slope there would come out as grain all over a glossy door. (A material with pictures of its own,
 * `own`, has no such dot.)
 */
const BUMPS = THREE.ShaderChunk.normal_fragment_maps.replace("mapN.xy *= normalScale;", "mapN.xy *= normalScale * smoothstep(0.025, 0.06, length(mapN.xy));");

/** a rig's own: its paint (w 1: painted; 0: the model's own colour), how bright each lamp is, and `daylight` in its cabin (0 … 1) */
export interface PackedLook { paint: THREE.Vector4; lamps: Float32Array; daylight(k: number): void; /** its own wear (carLook.ts), and how high the ground it stands on is */ wear: THREE.Vector2 }

/** Make a packed material draw what's on its corners; returns what may be changed on it. (A copy of one has to be dressed itself.) */
export function dressPacked(m: THREE.MeshStandardMaterial): PackedLook {
  const lamps = new Float32Array(PACKED_LAMPS.length), look: PackedLook = { paint: new THREE.Vector4(1, 1, 1, 0), lamps, wear: new THREE.Vector2(), daylight(k) { lamps[INSIDE] = k * FILL; } };
  look.daylight(1);
  const own = !!m.userData.own;
  const glass = m.userData.role === "glass";
  carReflects(m, !glass);
  m.onBeforeCompile = sh => {
    carLights(sh);
    sh.uniforms.uPackWear = { value: look.wear };
    sh.uniforms.uPackPaint = { value: look.paint };
    sh.uniforms.uPackLamps = { value: look.lamps };
    sh.uniforms.uPackColours = { value: COLOURS };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
        attribute vec4 _tint; attribute vec4 _look;
        uniform vec4 uPackPaint; uniform float uPackLamps[${PACKED_LAMPS.length}]; uniform vec3 uPackColours[${PACKED_LAMPS.length}];
        varying vec4 vPackTint; varying vec4 vPackLook; varying vec4 vPackLamp; varying vec2 vPackMore; varying vec4 vPackAt; uniform vec2 uPackWear;`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPackAt = vec4(position, (modelMatrix * vec4(position, 1.0)).y - uPackWear.y);")
      .replace("#include <uv_vertex>", `#include <uv_vertex>
        { int kind = int(_look.z * 255.0 + 0.5);
          vPackMore.x = float(kind / 10) / ${SHINE}.0;
          kind = kind % 10;
          vPackTint = vec4(_tint.rgb * _tint.rgb, _tint.a);
          if (kind == 1 && uPackPaint.w > 0.5) vPackTint.rgb = uPackPaint.rgb;
          vPackLook = vec4(_look.x, _look.y, _look.w * 4.0, kind == ${INSIDE} ? uPackLamps[${INSIDE}] : 0.0);
          bool lamp = kind > 1 && kind != ${INSIDE};
          vPackLamp = lamp ? vec4(uPackColours[kind], 1.0) * uPackLamps[kind] : vec4(0.0);
          // (how a lamp lights: 1 as the picture it has of its own light, 5 the same but red (some tail lamps' pictures are nearer orange); else all of it, 2 in its own colour (some running lights are amber), 3 a reflector's, its bright parts the most)
          vPackMore.y = kind == 1 ? -1.0 : !lamp ? 0.0 : _look.w > 0.0 ? (kind == 4 || kind == 5 ? 5.0 : 1.0) : kind == 3 ? 2.0 : kind == 2 || kind == 6 ? 3.0 : 4.0; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${CAR_LOOK}\nvarying vec4 vPackTint; varying vec4 vPackLook; varying vec4 vPackLamp; varying vec2 vPackMore; varying vec4 vPackAt; uniform vec2 uPackWear;`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        // (paint's fourth number: a panel's lip, in the gap by its neighbour, in shade. tools/model-cars/gaps.mjs)
        { float lip = carLip(1.0 - vPackTint.a, vPackAt.xyz);
          diffuseColor *= vPackMore.y < -0.5 ? vec4(vPackTint.rgb * (1.0 - lip), 1.0) : vPackTint; }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor *= vPackLook.x;")
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
        metalnessFactor *= vPackLook.y;
        // (many a model's black leather is dark metal, which only mirrors: by day it's leather, and as grey as black leather is)
        { float inside = min(1.0, vPackLook.w * ${(1 / FILL).toFixed(3)}), b = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
          metalnessFactor *= 1.0 - inside * (1.0 - smoothstep(0.12, 0.4, b));
          diffuseColor.rgb += inside * 0.024 * (1.0 - smoothstep(0.0, 0.12, b)); }`)
      .replace("#include <normal_fragment_maps>", own ? "#include <normal_fragment_maps>" : BUMPS)
      // (as MeshPhysicalMaterial has a specular strength, corner by corner: metals shine as they do)
      .replace("#include <lights_physical_fragment>", `
        bool painted = vPackMore.y < -0.5;
        { float up = transformDirectionByInverseViewMatrix(normal, viewMatrix).y;
          carIn = step(0.0005, vPackLook.w);
          ${glass ? "" : "if (vPackMore.y > 0.5) "}carMirrors = ${GLASS_MIRRORS.toFixed(2)};
          if (painted) carPaint(diffuseColor.rgb, roughnessFactor, metalnessFactor, vPackAt.xyz, vPackAt.w, up, uPackWear.x);
          else if (vPackMore.y > 0.5) carCoat = 1.0;
          else if (carIn < 0.01) { float d = 0.3 * carDust(vPackAt.xyz, vPackAt.w, up, uPackWear.x); diffuseColor.rgb = mix(diffuseColor.rgb, CAR_DUST, d); roughnessFactor = mix(roughnessFactor, 0.9, d); metalnessFactor *= 1.0 - d; } }
        #include <lights_physical_fragment>
        float shine = painted ? 1.0 : vPackMore.x;
        material.specularColor = vec3(0.04 * shine);
        material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);
        material.specularF90 = mix(shine, 1.0, metalnessFactor);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        { float glows = vPackLook.z;
          #ifdef USE_ROUGHNESSMAP
            glows *= texelRoughness.r;
          #endif
          // (a lamp lit: its reflector and its strips brighter than the dark between them; a smoked cover all of it)
          float bright = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
          bool smoked = vPackMore.y > -0.5 && vPackTint.a < 0.95 && max(vPackTint.r, max(vPackTint.g, vPackTint.b)) < 0.1;
          vec3 hue = vPackMore.y < 2.5 && bright > 0.02 ? diffuseColor.rgb / bright : vec3(1.0);
          vec3 lit = vPackMore.y < 1.5 ? diffuseColor.rgb * glows * vPackLamp.a
            : vPackMore.y > 4.5 ? vPackLamp.rgb * bright * glows
            : vPackLamp.rgb * hue * (smoked ? 1.0 : vPackMore.y < 3.5 && vPackMore.y > 2.5 ? 0.05 + 0.95 * min(1.0, 1.3 * bright * bright) : 0.12 + 0.88 * min(1.0, 1.8 * bright));
          // (daylight in the cabin: on what's dull, not on chrome or a mirror; less on what's pale already; fainter edge on, so a seam or a weave still shows)
          float dull = 1.0 - smoothstep(0.45, 0.75, metalnessFactor * (1.0 - roughnessFactor));
          float day = vPackLook.w * dull * mix(1.0, 0.35, smoothstep(0.08, 0.5, bright)) * (0.4 + 0.6 * abs(dot(normal, normalize(vViewPosition))));
          totalEmissiveRadiance += vPackMore.y > 0.5 ? lit : diffuseColor.rgb * (glows + day); }`);
    noDots(sh);
  };
  m.customProgramCacheKey = () => `packed${own ? " own" : ""}${glass ? " glass" : ""}${lookKey()}`;
  if (glass) mirrorsToo(m);
  // (the clouds' shadows, as everything out in the world has them)
  delete m.userData.envLit;
  lit(m);
  m.needsUpdate = true;
  return look;
}

/**
 * A window's reflections in full over what's seen through it: blended as three.js does it, they'd be
 * as thin as its tint. (Seen flat along, it's a mirror; straight through, only its tint and the
 * brightest of what it reflects.)
 */
export function mirrorsToo(m: THREE.MeshStandardMaterial): void {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `
      { float fres = 0.04 + 0.96 * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 5.0), was = diffuseColor.a;
        float shows = clamp(max(fres, max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b)) * 0.8), 0.0, 1.0);
        diffuseColor.a = 1.0 - (1.0 - was) * (1.0 - shows);
        outgoingLight = (outgoingLight - totalSpecular) * was / diffuseColor.a + totalSpecular / max(diffuseColor.a, 0.15); }
      #include <opaque_fragment>`);
  };
}
