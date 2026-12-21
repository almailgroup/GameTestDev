import * as THREE from "three";

/**
 * What the time of day and the weather give every material in the world, as shared shader uniforms
 * (the Environment sets them each frame; materials bind them once):
 *
 * - `night`: 0 in daylight … 1 at night. Street lamps, signs, windows and headlights light by it.
 * - `time`: seconds, for anything that flickers or scrolls.
 * - `wet`: 0 dry … 1 rain-soaked asphalt.
 * - the clouds' shadow: the same coverage map the sky's clouds are cut from, laid over the ground.
 */
export const ENV = {
  night: { value: 0 },
  /**
   * 0 … 1: the towers' crown lights, their LED strips and aviation beacons. On from 18:00 to 05:30 by
   * the clock (see Environment), whatever the sky: the city switches them on at a set hour.
   */
  crown: { value: 0 },
  /** the towers' lights on the clouds' undersides: x, z the skyline's middle; z its reach (m); w how bright (0 … 1) */
  skylineGlow: { value: new THREE.Vector4(15010, -80, 1300, 0) },
  time: { value: 0 },
  wet: { value: 0 },
  /** the clouds' coverage map (tileable; R: low, soft shapes), and how it lies over the ground */
  weatherTex: { value: null as THREE.Texture | null },
  /** x, z: the map's scroll (in tiles); z: tiles per metre; w: how much of the map is cloud (0 … 1) */
  cloudMap: { value: new THREE.Vector4(0, 0, 1 / 6000, 0) },
  /** x, z: metres the shadow lies from under its cloud; z: how dark a full shadow is (0 … 1) */
  cloudShadow: { value: new THREE.Vector3(0, 0, 0) },
  /** blowing dust: x, z the way the wind goes; z: how much (0 … 1) */
  dust: { value: new THREE.Vector3(1, 0, 0) },
  /** the heat of midday (0 … 1): far asphalt shimmers like water */
  heat: { value: 0 },
  /** the sky's colour overhead (linear), for wet ground to mirror */
  skyColor: { value: new THREE.Color("#4f86c6") },
};

/** the same as the shaders' envCityColour (the sky-lights layer's shifting halos use it) */
export const CITY_COLOUR_GLSL = /* glsl */ `
  vec3 envCityColour(float t) {
    float f = fract(t) * 5.0, i = floor(f), u = smoothstep(0.55, 1.0, fract(f));
    vec3 c0 = vec3(1.0, 0.56, 0.12), c1 = vec3(0.95, 0.9, 0.82), c2 = vec3(0.05, 0.75, 0.25), c3 = vec3(0.95, 0.9, 0.82), c4 = vec3(1.0, 0.1, 0.06);
    vec3 a = i < 0.5 ? c0 : i < 1.5 ? c1 : i < 2.5 ? c2 : i < 3.5 ? c3 : c4;
    vec3 b = i < 0.5 ? c1 : i < 1.5 ? c2 : i < 2.5 ? c3 : i < 3.5 ? c4 : c0;
    return mix(a, b, u);
  }`;

const PARS = /* glsl */ `
  uniform float uEnvNight, uEnvCrown, uEnvTime, uEnvWet, uEnvHeat;
  uniform vec3 uEnvDust;
  uniform sampler2D uWeatherTex;
  uniform vec4 uCloudMap;
  uniform vec3 uCloudShadow, uEnvSky;
  /** how much of the sun gets through the clouds to a point on the ground, 0 … 1 */
  float envCloudShade(vec3 wp) {
    if (uCloudShadow.z <= 0.001) return 1.0;
    vec2 uv = (wp.xz + uCloudShadow.xy) * uCloudMap.z + uCloudMap.xy;
    float c = texture2D(uWeatherTex, uv).r;
    float cover = smoothstep(1.0 - uCloudMap.w - 0.12, 1.0 - uCloudMap.w + 0.22, c);
    return 1.0 - uCloudShadow.z * cover;
  }
  /** the city's lights, for the LED crowns that shift: warm gold, white, the flag's green, white, red, round again; t in cycles */${CITY_COLOUR_GLSL}`;

export interface LitOptions {
  /** the Kit's per-vertex glow and gloss (attribute aFx) */
  kit?: boolean;
  /** asphalt and paving: darker and shinier in the rain */
  wet?: boolean;
  /** its own glow (the material's `emissive`) is a lamp's: lit at night only */
  lamp?: boolean;
  /** (with `kit`) its night glow is a tower's crown lights: on by the clock (ENV.crown), crisp and bright */
  crown?: boolean;
}

function bind(sh: { uniforms: Record<string, THREE.IUniform> }): void {
  sh.uniforms.uEnvNight = ENV.night;
  sh.uniforms.uEnvCrown = ENV.crown;
  sh.uniforms.uEnvTime = ENV.time;
  sh.uniforms.uEnvWet = ENV.wet;
  sh.uniforms.uWeatherTex = ENV.weatherTex;
  sh.uniforms.uCloudMap = ENV.cloudMap;
  sh.uniforms.uCloudShadow = ENV.cloudShadow;
  sh.uniforms.uEnvSky = ENV.skyColor;
  sh.uniforms.uEnvDust = ENV.dust;
  sh.uniforms.uEnvHeat = ENV.heat;
}

/**
 * Make a standard material part of the world's light: the clouds' shadows fall on it, rain wets it,
 * and (the Kit's) its lamps and windows light at night. Works on a material that already has a
 * shader patch of its own (it runs after it).
 */
export function lit<T extends THREE.MeshStandardMaterial>(m: T, o: LitOptions = {}): T {
  if (m.userData.envLit) return m;
  m.userData.envLit = true;
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    bind(sh);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vEnvWP;${o.kit ? "\nattribute vec2 aFx; varying vec2 vFx;" : ""}`)
      .replace("#include <project_vertex>", `#include <project_vertex>
        { vec4 ewp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            ewp = instanceMatrix * ewp;
          #endif
          vEnvWP = (modelMatrix * ewp).xyz; }${o.kit ? "\nvFx = aFx;" : ""}`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vEnvWP;${o.kit ? "\nvarying vec2 vFx;" : ""}\n${PARS}`)
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
        { float ecs = envCloudShade(vEnvWP);
          reflectedLight.directDiffuse *= ecs; reflectedLight.directSpecular *= ecs; }`);
    if (o.kit && o.crown) {
      // (a crown's LED strips: lit by the clock, at full strength straight away, a touch over white so they read through the haze)
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.14, min(vFx.y, 0.98));")
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          { float eg = vFx.x <= 0.502 ? vFx.x * 2.0 * uEnvCrown : (vFx.x - 0.5) * 2.0;
            vec3 ec = diffuseColor.rgb;
            // (a gloss of 1 is a shifting LED crown: through the city's colours, slowly, a wave rising up it)
            if (vFx.y > 0.99) ec = envCityColour(uEnvTime * 0.035 - vEnvWP.y * 0.004 + vEnvWP.x * 0.0003);
            totalEmissiveRadiance += ec * eg * 3.4; }`);
    } else if (o.kit) {
      sh.fragmentShader = sh.fragmentShader
        // gloss: glass and polished metal (the vertex says how much)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.14, vFx.y);")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.3, vFx.y);")
        // glow: up to a half, lit at night only (lamps, windows, signs); over a half, always (flames)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          { float eg = vFx.x <= 0.502 ? vFx.x * 2.0 * uEnvNight : (vFx.x - 0.5) * 2.0;
            // (a full "always" glow is a flame: it flickers)
            if (vFx.x > 0.97) eg *= 0.72 + 0.28 * sin(uEnvTime * 11.0 + vEnvWP.x * 0.7) * sin(uEnvTime * 17.3 + vEnvWP.y * 1.3);
            // (squared: a low glow is a soft floodlight, a full one a lamp)
            totalEmissiveRadiance += diffuseColor.rgb * eg * eg * 2.6; }`);
    }
    if (o.lamp) sh.fragmentShader = sh.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= uEnvNight;");
    if (o.wet) {
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.22, uEnvWet * 0.9);")
        // rain darkens it; in a dust storm sheets of sand blow across it
        .replace("#include <color_fragment>", `#include <color_fragment>
          diffuseColor.rgb *= 1.0 - 0.38 * uEnvWet;
          if (uEnvDust.z > 0.01) {
            vec2 dw = vec2(dot(vEnvWP.xz, uEnvDust.xy), dot(vEnvWP.xz, vec2(-uEnvDust.y, uEnvDust.x)));
            float sheet = texture2D(uWeatherTex, vec2(dw.x * 0.0035 - uEnvTime * 0.22, dw.y * 0.011)).g;
            sheet = smoothstep(0.5, 0.78, sheet + 0.12 * sin(dw.x * 0.21 - uEnvTime * 5.0));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.58, 0.37), sheet * uEnvDust.z * 0.9);
          }`)
        // a wet road mirrors the sky at a slant
        .replace("vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;", `vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
          { float eg = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
            outgoingLight += uEnvSky * pow(eg, 4.0) * uEnvWet * 0.55;
            // midday heat: far along the road the asphalt shimmers with the sky, like water
            float mir = uEnvHeat * smoothstep(70.0, 240.0, length(vViewPosition)) * smoothstep(0.955, 0.992, eg);
            mir *= 0.55 + 0.45 * sin(uEnvTime * 7.0 + vEnvWP.x * 0.9 + vEnvWP.z * 0.7) * sin(uEnvTime * 4.3 + vEnvWP.z * 1.7);
            outgoingLight = mix(outgoingLight, uEnvSky * 1.25, saturate(mir)); }`);
    }
  };
  m.customProgramCacheKey = () => `${key.call(m)}|env${o.kit ? "k" : ""}${o.crown ? "c" : ""}${o.wet ? "w" : ""}${o.lamp ? "l" : ""}`;
  m.needsUpdate = true;
  return m;
}
