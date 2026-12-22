/**
 * The insides' materials: `roomMaterial` for everything solid in a room (its surface from the buildings'
 * array texture, its light worked out beforehand and carried by the corners, the sun coming in at the
 * windows with the scene's own shadows; no lamp in the world lights it through a wall), `paneMaterial` for
 * the glass (the sky in it seen from the street, nearly clear from inside) and the soft dark under the
 * furniture, `leafMaterial` for the doors that swing. Each open building has a room material of its own, so
 * its lamps can come on as somebody goes in; they share one program.
 */
import * as THREE from "three";
import { lit } from "../../env/shared";
import { buildingTextures, SCALE_GLSL } from "../blocks/material";

const chunk = (): string => {
  let s = THREE.ShaderChunk.lights_fragment_begin;
  // (no point or spot lights: a street lamp would shine through the wall; the room's lamps are in its light already)
  const a = s.indexOf("#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )"), b = s.indexOf("#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )");
  if (a > 0 && b > a) s = s.slice(0, a) + s.slice(b);
  // the sky's light, less what the walls keep out: the room's own instead
  const c = s.indexOf("vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );"), d = s.indexOf("#if NUM_LIGHT_PROBE_GRIDS > 0");
  if (c > 0 && d > c) s = `${s.slice(0, c)}vec3 irradiance = rIrr;\n${s.slice(d)}`;
  return s;
};

const LIGHT = /* glsl */ `
  // the evening's lamps: on where they're seen lit from the street, or once somebody's in; a little by day
  float rOn = max(vRLit.w, uIn) * uEnvNight + 0.4 * uIn * (1.0 - uEnvNight);
  vec3 rDay = mix(vec3(1.0, 0.975, 0.93), uEnvSky / max(max(uEnvSky.r, max(uEnvSky.g, uEnvSky.b)), 0.02), 0.12) * (0.8 * (1.0 - uEnvNight) + 0.02);
  vec3 rIrr = 3.14159 * 2.008 * (vRLit.x * rDay + vRLit.y * rOn * vec3(0.74, 0.6, 0.43) + vRLit.z * vec3(0.72, 0.665, 0.58));`;

const rooms: THREE.MeshLambertMaterial[] = [];

/** the material of the `slot`-th open building's rooms (`userData.on`: its lamps, 0 … 1) */
export function roomMaterial(slot: number): THREE.MeshLambertMaterial {
  const had = rooms[slot];
  if (had) return had;
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const on = { value: 0 }, tex = buildingTextures();
  m.userData.on = on;
  m.onBeforeCompile = sh => {
    sh.uniforms.uSurf = { value: tex.surf }; sh.uniforms.uIn = on;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aSurf, aLit; attribute vec2 aUv;\nvarying vec2 vRUv; flat varying vec4 vRSurf; varying vec4 vRLit;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvRUv = aUv; vRSurf = aSurf; vRLit = aLit;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vRUv; flat varying vec4 vRSurf; varying vec4 vRLit;\nuniform highp sampler2DArray uSurf; uniform float uIn;\n${SCALE_GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec4 rTex = texture(uSurf, vec3(vRUv * SURF[int(vRSurf.x + 0.5)], vRSurf.x));
        diffuseColor.rgb *= rTex.rgb * 1.4;
        // (a pierced screen's holes)
        if (vRSurf.x > 28.5 && vRSurf.x < 29.5 && rTex.r < 0.34) discard;
        ${LIGHT}`)
      .replace("#include <lights_fragment_begin>", chunk())
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        { float g = vRSurf.z / 255.0;
          // (a full glow is a home's lamp: lit when its lamps are)
          float k = g > 0.98 ? max(rOn, 0.06) : g;
          totalEmissiveRadiance += diffuseColor.rgb * k * step(0.01, g) * 1.7; }`)
      .replace("#include <opaque_fragment>", `
        { // polish: the room's light on a glossy surface seen at a slant
          float gl = vRSurf.y / 255.0, sl = 1.0 - abs(dot(normalize(vViewPosition), normal));
          float fr = gl * (0.05 + 0.6 * sl * sl * sl * sl);
          outgoingLight += (rIrr * 0.3183) * fr * (0.55 + 0.45 * fract(sin(dot(floor(vRUv * 1.7), vec2(12.98, 78.2))) * 43758.5)); }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "realRoom1";
  // (the scene's sky, clouds' shade and time, as every material has them)
  rooms[slot] = lit(m as unknown as THREE.MeshStandardMaterial) as unknown as THREE.MeshLambertMaterial;
  return rooms[slot]!;
}

let pane: THREE.MeshBasicMaterial | null = null;
/** the windows' glass, and (where the surface's layer is 255) the soft dark under the furniture */
export function paneMaterial(): THREE.MeshBasicMaterial {
  if (pane) return pane;
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexColors: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, premultipliedAlpha: false });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aSurf;\nflat varying vec4 vRSurf; varying vec3 vRN;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvRSurf = aSurf; vRN = normalize(mat3(modelMatrix) * normal);");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nflat varying vec4 vRSurf; varying vec3 vRN;")
      .replace("#include <opaque_fragment>", `
        float pA; vec3 pC;
        if (vRSurf.x > 254.0) { pA = diffuseColor.r; pC = vec3(0.0); }
        else {
          vec3 V = normalize(vEnvWP - cameraPosition), N = normalize(vRN);
          float dn = dot(V, N), c = abs(dn), F = 0.05 + 0.9 * pow(1.0 - c, 4.0);
          vec3 R = reflect(V, N);
          float up = smoothstep(0.02, 0.28, R.y + 0.05 * sin(R.x * 9.0 + R.z * 7.0));
          vec3 sky = mix(vec3(0.42, 0.37, 0.3) * (dot(uEnvSky, vec3(0.3, 0.5, 0.2)) * 0.9 + 0.012), uEnvSky * mix(1.15, 0.85, R.y), up);
          // (from the street by day the room behind is darker than the wall round it; from inside it's clear)
          float out1 = step(dn, 0.0), tint = out1 * diffuseColor.r * (1.0 - 0.75 * uEnvNight) + 0.03;
          F *= out1 > 0.5 ? 1.0 : 0.35;
          pC = sky * F; pA = F + (1.0 - F) * tint;
        }
        gl_FragColor = vec4(pC, 1.0);`)
      .replace("#include <fog_fragment>", "#include <fog_fragment>\ngl_FragColor = vec4(vRSurf.x > 254.0 ? vec3(0.0) : gl_FragColor.rgb, pA);");
  };
  m.customProgramCacheKey = () => "realPane1";
  pane = lit(m as unknown as THREE.MeshStandardMaterial) as unknown as THREE.MeshBasicMaterial;
  return pane;
}

let leaf: THREE.MeshLambertMaterial | null = null;
/** the doors that open, instanced: lit as anything out of doors is on the street's side, by the room's light inside (`iIn`: how much, 0 … 1) */
export function leafMaterial(): THREE.MeshLambertMaterial {
  if (leaf) return leaf;
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), tex = buildingTextures();
  m.onBeforeCompile = sh => {
    sh.uniforms.uSurf = { value: tex.surf };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aSurf; attribute vec2 aUv; attribute vec4 iTint;\nvarying vec2 vRUv; flat varying vec4 vRSurf; varying vec4 vRTint;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvRUv = aUv; vRSurf = aSurf; vRTint = iTint;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vRUv; flat varying vec4 vRSurf; varying vec4 vRTint;\nuniform highp sampler2DArray uSurf;\n${SCALE_GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb *= mix(vRTint.rgb, vec3(1.0), step(0.5, vRSurf.w)) * texture(uSurf, vec3(vRUv * SURF[int(vRSurf.x + 0.5)], vRSurf.x)).rgb * 1.4;`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vRTint.a * vec3(0.42, 0.39, 0.33);");
  };
  m.customProgramCacheKey = () => "realLeaf1";
  leaf = lit(m as unknown as THREE.MeshStandardMaterial) as unknown as THREE.MeshLambertMaterial;
  return leaf;
}
