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
  /** the clouds' shape (noise.ts): billows, and finer cells to fray their edges */
  cloudNoise: { value: null as THREE.Data3DTexture | null },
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
  /** for what hangs in the air (smoke, dust), as the light a white sheet sends on: towards the sun or the moon, theirs, and the sky's from all round */
  lightDir: { value: new THREE.Vector3(0, 1, 0) },
  lightCol: { value: new THREE.Color(0.86, 0.82, 0.76) },
  lightSky: { value: new THREE.Color(0.32, 0.36, 0.4) },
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
  /** what glass mirrors looking along r (there's no picture of the surroundings to look up): the sky, over a low broken line of street and buildings */
  vec3 envMirror(vec3 r) {
    float up = smoothstep(0.02, 0.28, r.y + 0.05 * sin(r.x * 9.0 + r.z * 7.0));
    // (the pavement up to the skyline's foot, then house fronts, some pale, some in shade)
    float way = atan(r.x, r.z) * 7.0, front = 0.5 + 0.5 * sin(floor(way) * 5.7), edge = smoothstep(0.0, 0.12, fract(way)) * smoothstep(1.0, 0.88, fract(way));
    vec3 low = mix(vec3(0.46, 0.41, 0.33), mix(vec3(0.16, 0.17, 0.18), vec3(0.4, 0.35, 0.28), front * edge), smoothstep(-0.05, 0.0, r.y));
    low *= dot(uEnvSky, vec3(0.3, 0.5, 0.2)) * 0.9 + 0.012;
    return mix(low, uEnvSky * mix(1.15, 0.85, r.y), up);
  }
  /** the city's lights, for the LED crowns that shift: warm gold, white, the flag's green, white, red, round again; t in cycles */${CITY_COLOUR_GLSL}`;

/** three's line where a fragment's light is added up */
const OUTGOING = "vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;";

export interface LitOptions {
  /** the Kit's per-vertex glow and gloss (attribute aFx) */
  kit?: boolean;
  /** asphalt and paving: darker and shinier in the rain */
  wet?: boolean;
  /** its own glow (the material's `emissive`) is a lamp's: lit at night only */
  lamp?: boolean;
  /** (with `kit`) its night glow is a tower's crown lights: on by the clock (ENV.crown), crisp and bright */
  crown?: boolean;
  /** (with `kit`) its gloss is what it's made of instead, drawn into its colour (GRAIN_GLSL) */
  grain?: boolean;
}

/**
 * What surfaces are made of, drawn into their colour by where they are (metres), finer the closer you
 * are: grass in soft patches and, at your feet, blades; pavers of 20 × 10 cm in a running bond; slabs
 * of 60 cm; raked sand; on walls, bricks of 22 × 7.5 cm and blocks of cut stone; plain stone and
 * concrete, mottled; a clipped hedge's leaves. `k`: which (kit/Kit.ts: GRAIN_CODE), `d`: how far off. Each keeps the colour
 * it's given on the whole.
 */
const GRAIN_GLSL = /* glsl */ `
  float gHash(vec2 p) { vec3 q = fract(vec3(mod(p, 1024.0).xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float gNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), f.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), f.x), f.y); }
  float gJoint(vec2 q, vec2 w) { vec2 fq = abs(fract(q) - 0.5), aa = fwidth(q); float j = max(smoothstep(0.5 - w.x - 1.5 * aa.x, 0.5 - 0.4 * w.x, fq.x), smoothstep(0.5 - w.y - 1.5 * aa.y, 0.5 - 0.4 * w.y, fq.y)); return j * (1.0 - smoothstep(0.2, 0.5, max(aa.x, aa.y))); }
  vec3 grain(vec3 c, vec3 wp, float k, float d) {
    vec2 p = wp.xz;
    // (a wall's own way along it, from which way it faces; a flat top is as the ground)
    if (k > 0.56) {
      vec3 n = normalize(cross(dFdx(wp), dFdy(wp)));
      if (abs(n.y) < 0.7) p = vec2(dot(wp.xz, normalize(vec2(-n.z, n.x) + 1e-5)), wp.y);
    }
    float a = gNoise(p * 0.31), b = gNoise(p * 1.9 + 7.3);
    if (k < 0.19) {
      c *= 0.79 + 0.24 * a + 0.18 * b;
      c = mix(c, c * vec3(1.16, 1.0, 0.72), 0.5 * smoothstep(0.55, 0.9, a));
      float n1 = 1.0 - smoothstep(16.0, 70.0, d), n2 = 1.0 - smoothstep(5.0, 22.0, d);
      if (n1 > 0.0) c *= mix(1.0, 0.62 + 0.76 * gNoise(p * 8.7), 0.7 * n1);
      if (n2 > 0.0) c *= mix(1.0, 0.5 + 1.0 * gNoise(vec2(p.x * 46.0 + 3.0 * sin(p.y * 9.0), p.y * 31.0)), 0.75 * n2);
      return c;
    }
    if (k > 0.94) {
      float n = 1.0 - smoothstep(10.0, 45.0, d);
      c *= 0.7 + 0.3 * a + 0.3 * b;
      return c * mix(1.0, 0.35 + 0.8 * gNoise(p * 11.0) + 0.5 * gNoise(p * 27.0 + 3.1), 0.8 * n);
    }
    if (k > 0.8 || (k > 0.44 && k < 0.56)) {
      float s = k > 0.8 ? 0.5 : 1.0, n = 1.0 - smoothstep(8.0, 40.0, d);
      c *= mix(1.0, 0.9 + 0.13 * a + 0.07 * b, s + 0.2);
      if (n > 0.0) c *= mix(1.0, 0.8 + 0.22 * gNoise(p * 6.1) + 0.18 * gNoise(p * 41.0), n * s);
      return c;
    }
    c *= 0.93 + 0.09 * a + 0.05 * b;
    float n = 1.0 - smoothstep(14.0, k > 0.56 ? 90.0 : 60.0, d);
    if (n <= 0.0) return c;
    // (each one's across and up, its joint's half width of that, how much they differ, how dark the joint)
    vec4 u = k < 0.31 ? vec4(5.0, 10.0, 0.035, 0.07) : k < 0.44 ? vec4(1.667, 1.667, 0.012, 0.012) : k < 0.69 ? vec4(4.35, 12.0, 0.022, 0.065) : vec4(1.55, 2.9, 0.008, 0.014);
    vec2 v = k < 0.31 ? vec2(0.2, 0.3) : k < 0.44 ? vec2(0.1, 0.26) : k < 0.69 ? vec2(0.3, 0.26) : vec2(0.13, 0.24);
    vec2 q = p * u.xy;
    if (k < 0.31 || k > 0.56) q.x += 0.5 * mod(floor(q.y), 2.0);
    c *= mix(1.0, 1.0 - 0.5 * v.x + v.x * gHash(floor(q)), n * (1.0 - smoothstep(0.3, 0.9, fwidth(q.y))));
    return c * (1.0 - n * v.y * gJoint(q, u.zw));
  }`;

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
    } else if (o.kit && o.grain) {
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>\n${GRAIN_GLSL}`)
        .replace("#include <color_fragment>", `#include <color_fragment>
          diffuseColor.rgb = grain(diffuseColor.rgb, vEnvWP, vFx.y, length(vViewPosition));
          diffuseColor.rgb *= 1.0 - 0.3 * uEnvWet;`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.4, uEnvWet * 0.8);")
        // (ground under floodlights, a golf course's grass: lit at night, as much as its corners say)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          if (vFx.y < 0.56) { float eg = min(vFx.x, 0.5) * 2.0 * uEnvNight; totalEmissiveRadiance += diffuseColor.rgb * eg * eg * 1.25; }`);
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
            // (dark glass is lit by the rooms behind it, warm, not by its own tint)
            vec3 ec = mix(diffuseColor.rgb, vec3(0.42, 0.31, 0.19) * (0.92 + 0.08 * sin(vEnvWP.x * 0.31 + 1.7 * sin(vEnvWP.z * 0.23))),
              smoothstep(0.5, 0.75, vFx.y) * smoothstep(0.3, 0.16, dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))) * step(vFx.x, 0.502));
            // (squared: a low glow is a soft floodlight, a full one a lamp)
            totalEmissiveRadiance += ec * eg * eg * 2.6; }`)
        .replace(OUTGOING, `${OUTGOING}
          // glass: the sky and the street in it, more the flatter it's looked along; by day its lit rooms show dimly through
          if (vFx.y > 0.5) {
            vec3 gv = normalize(vEnvWP - cameraPosition), gn = transformDirectionByInverseViewMatrix(normal, viewMatrix);
            float F = smoothstep(0.5, 0.75, vFx.y) * (0.2 + 0.8 * pow(1.0 - saturate(-dot(gv, gn)), 4.0));
            outgoingLight += vec3(0.075, 0.06, 0.042) * smoothstep(0.2, 0.3, vFx.x) * step(vFx.x, 0.502) * (1.0 - uEnvNight);
            outgoingLight = mix(outgoingLight, envMirror(reflect(gv, gn)) * mix(vec3(1.0), diffuseColor.rgb / max(0.02, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))), 0.35), F);
          }`);
    }
    // (undersides: canopies, eaves, soffits have the light the ground throws back up, which the sky's lamp leaves out)
    if (o.kit && !o.crown) sh.fragmentShader = sh.fragmentShader.replace(OUTGOING, `${OUTGOING}
      outgoingLight += diffuseColor.rgb * vec3(1.0, 0.9, 0.74) * 0.9 * dot(uEnvSky, vec3(0.3, 0.5, 0.2)) * saturate(-transformDirectionByInverseViewMatrix(normal, viewMatrix).y);`);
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
        .replace(OUTGOING, `${OUTGOING}
          { float eg = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
            outgoingLight += uEnvSky * pow(eg, 4.0) * uEnvWet * 0.55;
            // midday heat: far along the road the asphalt shimmers with the sky, like water
            float mir = uEnvHeat * smoothstep(70.0, 240.0, length(vViewPosition)) * smoothstep(0.955, 0.992, eg);
            mir *= 0.55 + 0.45 * sin(uEnvTime * 7.0 + vEnvWP.x * 0.9 + vEnvWP.z * 0.7) * sin(uEnvTime * 4.3 + vEnvWP.z * 1.7);
            outgoingLight = mix(outgoingLight, uEnvSky * 1.25, saturate(mir)); }`);
    }
  };
  m.customProgramCacheKey = () => `${key.call(m)}|env${o.kit ? "k" : ""}${o.crown ? "c" : ""}${o.grain ? "g" : ""}${o.wet ? "w" : ""}${o.lamp ? "l" : ""}`;
  m.needsUpdate = true;
  return m;
}
