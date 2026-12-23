/**
 * What the roadside's signs and speed cameras are drawn with: one material a tile, for its sheet
 * aluminium and zinc, its concrete, its lamps and glass, the signs' faces (from their distance fields,
 * signArt.ts) and the tile's own lettering (lettering.ts), so that a patch of road's signs are one draw
 * however many there are.
 *
 * On top of the world's light (env/shared.ts `lit`):
 * - metal mirrors the sky and the ground (there's no environment map to do it), roughly or sharply;
 * - a sign's edges are as sharp as the screen is, whatever the distance; from afar they melt into their
 *   average, as they should;
 * - weather: a film of dust, streaks of it down from the top, colours the sun has bleached, a scratch or
 *   two; each sign's own amount (the number stamped into it), and none of it from afar;
 * - at night: a little light from the street on the faces, more on the lamp-lit overhead signs; and the
 *   sheeting sends headlamps' light back to whoever sits behind them (`HEAD`: the player's car's), which
 *   is what lights a sign on a dark road long before the beam's own light reaches it.
 */
import * as THREE from "three";
import { lit } from "../../env/shared";
import { SIGN_FIELDS } from "./signArt";

/** the headlamps the signs send light back from: where they are, how bright (0: off); and the way they point */
export const HEAD = { at: { value: new THREE.Vector4(0, 0, 0, 0) }, way: { value: new THREE.Vector3(0, 0, 1) } };

const BASE = import.meta.env?.BASE_URL ?? "/";
let fields: THREE.Texture | null = null;

/** the signs' distance fields (loaded once, for the visit) */
export function signFields(mobile: boolean): THREE.Texture {
  if (fields) return fields;
  // (white till it comes: a face is its bare sheeting)
  const t = fields = new THREE.DataTexture(new Uint8Array(4), 1, 1) as THREE.Texture;
  if (typeof document === "undefined") return t;
  t.needsUpdate = true;
  new THREE.TextureLoader().load(`${BASE}assets/signs/${SIGN_FIELDS.file}`, got => {
    got.colorSpace = THREE.NoColorSpace;
    got.generateMipmaps = true;
    got.minFilter = THREE.LinearMipmapLinearFilter;
    got.anisotropy = mobile ? 4 : 8;
    FIELD.value = got;
    fields = got;
    t.dispose();
  }, undefined, () => { /* (bare signs, rather than none) */ });
  return t;
}
const FIELD: { value: THREE.Texture | null } = { value: null };

const VARY = "varying vec4 vSg; varying vec2 vSgUv; varying vec3 vSgN;";
const PARS = /* glsl */ `
  uniform sampler2D uField, uPage;
  uniform vec4 uHead; uniform vec3 uHeadWay;
  ${VARY}
  float sgHash(vec2 p) { vec3 q = fract(vec3(mod(p, 512.0).xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float sgNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(sgHash(i), sgHash(i + vec2(1.0, 0.0)), f.x), mix(sgHash(i + vec2(0.0, 1.0)), sgHash(i + vec2(1.0, 1.0)), f.x), f.y); }
  float sgGlow, sgFace, sgMetal;
`;

const COLOUR = /* glsl */ `
  {
    vec3 base = pow(vColor.rgb, vec3(2.2));
    float kind = floor(vSg.x * 15.94 + 0.5), seed = vColor.a, dist = length(vViewPosition);
    sgFace = step(0.5, kind) * step(kind, 3.5);
    sgGlow = vSg.w; sgMetal = vSg.z;
    // (texels a pixel, in each picture)
    vec2 du = fwidth(vSgUv);
    float tf = max(du.x * ${SIGN_FIELDS.w.toFixed(1)}, du.y * ${SIGN_FIELDS.h.toFixed(1)});
    vec2 ps = vec2(textureSize(uPage, 0));
    float tp = max(du.x * ps.x, du.y * ps.y);
    vec3 f = texture2D(uField, vSgUv, -0.7).rgb;
    float ink = texture2D(uPage, vSgUv, -0.6).r;
    const vec3 SHEET = vec3(0.86, 0.86, 0.83);
    if (kind > 2.5 && kind < 3.5) {
      base = mix(base, SHEET, clamp(0.5 + (ink - 0.5) / clamp(tp, 0.4, 1.0), 0.0, 1.0));
    } else if (kind > 0.5 && kind < 2.5) {
      vec3 a = clamp(0.5 + (f - 0.5) / clamp(tf / ${(2 * SIGN_FIELDS.reach).toFixed(1)}, 0.03, 0.9), 0.0, 1.0);
      vec3 c = mix(SHEET, base, a.b);
      c = mix(c, kind > 1.5 ? vec3(0.0, 0.2, 0.085) : vec3(0.012), a.g);
      base = mix(c, vec3(0.56, 0.012, 0.018), a.r);
    }
    // ---- weather
    vec3 n0 = normalize(vSgN);
    vec2 q = vec2(dot(vEnvWP.xz, normalize(vec2(-n0.z, n0.x) + 1e-5)), vEnvWP.y);
    float close = 1.0 - smoothstep(10.0, 38.0, dist);
    if (sgFace > 0.5) {
      // (bleached by the sun, some more than others, all over)
      float grey = dot(base, vec3(0.3, 0.55, 0.15));
      base = mix(base, vec3(grey) * 0.75 + 0.075, (0.02 + 0.09 * seed * seed));
    }
    const vec3 SAND = vec3(0.5, 0.38, 0.24);
    float film = 0.015 + 0.045 * seed;
    if (close > 0.0) {
      float blot = sgNoise(q * 4.3 + seed * 91.0), run = sgNoise(vec2(q.x * 34.0 + seed * 57.0, q.y * 1.6)) * sgNoise(vec2(q.x * 7.0, q.y * 0.9 + seed * 13.0));
      film += close * ((blot - 0.5) * 0.06 + smoothstep(0.32, 0.72, run) * 0.085 * (0.3 + seed));
      // (a scratch here and there: short, thin, bare)
      vec2 sq = mat2(0.83, 0.56, -0.56, 0.83) * q * vec2(5.0, 210.0) + seed * 300.0;
      float scr = step(0.9965, sgHash(floor(sq))) * (1.0 - smoothstep(4.0, 11.0, dist));
      base = mix(base, vec3(0.55), scr * 0.35);
      // (zinc's spangle: patches of it brighter and duller)
      if (sgMetal > 0.3) { vec2 zq = vec2(abs(n0.x) > abs(n0.z) ? vEnvWP.z : vEnvWP.x, abs(n0.y) > 0.8 ? vEnvWP.z : vEnvWP.y); base *= 1.0 + close * 0.2 * (sgNoise(zq * 27.0) + sgNoise(zq * 63.0) - 1.0); }
    }
    film += 0.12 * smoothstep(0.4, 1.0, n0.y) * (1.0 - step(3.5, kind));
    if (kind > 3.5) film = 0.02;
    base = mix(base, SAND, clamp(film, 0.0, 0.5));
    sgMetal *= 1.0 - clamp(film * 1.6, 0.0, 0.5);
    base *= 1.0 - 0.14 * uEnvWet;
    diffuseColor = vec4(base, 1.0);
  }`;

const GLOW = /* glsl */ `
  {
    float kind = floor(vSg.x * 15.94 + 0.5);
    if (kind > 4.5) totalEmissiveRadiance += diffuseColor.rgb * uEnvNight * 5.0;
    else if (sgFace > 0.5) {
      // (the street's own light; the lamps under an overhead sign, from below)
      totalEmissiveRadiance += diffuseColor.rgb * uEnvNight * (0.035 + 0.55 * sgGlow);
      if (uHead.w > 0.001) {
        vec3 toH = uHead.xyz - vEnvWP; float d = length(toH); toH /= d;
        float onto = clamp(dot(normalize(vSgN), toH), 0.0, 1.0);
        // (in the lamps' spread: bright ahead, a skirt of stray light above and beside)
        float a = max(dot(-toH, uHeadWay), 0.0), beam = 0.12 * smoothstep(0.55, 0.95, a) + 0.88 * pow(a, 60.0);
        // (sent back the way it came: seen from by the lamps, not from the side)
        float back = smoothstep(0.93, 0.9985, dot(toH, normalize(cameraPosition - vEnvWP)));
        totalEmissiveRadiance += diffuseColor.rgb * uHead.w * sqrt(onto) * beam * back * 3.2 / (1.0 + d * d * 0.0009);
      }
    }
  }`;

const MIRROR = /* glsl */ `
  #if NUM_HEMI_LIGHTS > 0
  {
    // (what a surface mirrors: the sky over it, the ground under it, blurred as rough as it is)
    float rough = roughnessFactor, up = dot(reflect(-geometryViewDir, geometryNormal), hemisphereLights[0].direction);
    float mixUp = mix(smoothstep(-0.12, 0.12, up), 0.5 + 0.5 * up, clamp(rough * 1.5, 0.0, 1.0));
    vec3 lo = hemisphereLights[0].groundColor * RECIPROCAL_PI * 0.9, hi = mix(vec3(dot(uEnvSky, vec3(0.25, 0.5, 0.25))) * 1.25, uEnvSky, 0.3) * (1.3 - 0.35 * max(up, 0.0));
    vec3 seen = mix(lo, hi, mixUp);
    float fres = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 5.0) * (1.0 - rough);
    reflectedLight.indirectSpecular += seen * mix(material.specularColorBlended, vec3(1.0), fres * 0.6);
  }
  #endif`;

/** a tile's material, for its picture of lettering */
export function signMaterial(page: THREE.Texture | null, mobile: boolean): THREE.MeshStandardMaterial {
  FIELD.value ??= signFields(mobile);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  const uPage = { value: page ?? blank() };
  m.userData.page = page;
  m.onBeforeCompile = sh => {
    sh.uniforms.uField = FIELD;
    sh.uniforms.uPage = uPage;
    sh.uniforms.uHead = HEAD.at;
    sh.uniforms.uHeadWay = HEAD.way;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec4 aSg;\n${VARY}`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSg = aSg; vSgUv = uv; vSgN = mat3(modelMatrix) * normal;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${PARS}`)
      .replace("#include <color_fragment>", COLOUR)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(vSg.y + (1.0 - step(3.5, vSg.x * 15.94)) * 0.12 * vColor.a, 0.04, 1.0);\nroughnessFactor = mix(roughnessFactor, 0.2, uEnvWet * 0.5);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = sgMetal;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>${GLOW}`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>${MIRROR}`);
  };
  m.customProgramCacheKey = () => "roadside signs";
  return lit(m);
}

let none: THREE.DataTexture | null = null;
function blank(): THREE.DataTexture {
  if (!none) { none = new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat); none.needsUpdate = true; }
  return none;
}
