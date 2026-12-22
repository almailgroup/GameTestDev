/**
 * Real-size Kuwait: the ground's land cover, in its shader (terrainMesh.ts): each tile's cover
 * (cover.ts) as a small texture in the tile's own copy of the ground's material (they share one
 * program), painted over the desert's own colours.
 *
 * Per fragment: the cover's shares there (paved, green, soft ground, and what's left, bare sand),
 * each jittered by its own noise and the most of them winning, softly, so the 7.8 m cells come out as
 * patches with ragged, natural edges (sharper close up, softer far off, where they'd shimmer); then a
 * car park's asphalt over them wherever its share passes a half, with a smooth, made edge.
 * Paved ground is pale concrete and interlock (its slabs' and pavers' joints close up), asphalt the
 * dusty grey of a car park, green Kuwait's irrigated green (grass mottled with the darker shade of
 * trees), soft ground packed sand, damp and dark where it lies low by the sea or in a marsh. The sand's relief (its
 * normal map) is mostly flattened on paving and asphalt. A phone skips the joints.
 */
import * as THREE from "three";
import { blankCover, blankWild, COVER_APRON, COVER_CELL, COVER_N, coverNoise } from "./cover";

const GLSL_PARS = /* glsl */ `
  uniform sampler2D coverTex, coverNoise, wildTex;
  uniform float coverWild;
  float coverRelief = 1.0;`;

const f = (v: number) => v.toFixed(5);
/** an sRGB colour as a linear vec3 */
const lin = (hex: string): string => {
  const v = parseInt(hex.slice(1), 16), c = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map(x => x / 255).map(x => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
  return `vec3(${c.map(f).join(", ")})`;
};

/** after the vertex colour: the cover over it */
const GLSL_COVER = (lite: boolean) => /* glsl */ `
  {
    float cfar = length(vViewPosition);
    // (the texture holds COVER_APRON cells beyond the tile on each side; its texels' centres are the cells')
    vec2 cuv = (vLocal * ${f(1 / COVER_CELL)} + ${f(COVER_APRON)}) * ${f(1 / COVER_N)};
    vec4 cw = texture2D(coverTex, cuv);
    // (how wild it is here, wildLand.ts: cell by cell, so a farm over the road from the salt flats keeps its green)
    float wild = coverWild > 0.5 ? texture2D(wildTex, cuv).r : 0.0;
    // (none on the beach and under the sea: those are the desert's own; wild ground's own cover knows its beaches, and grows lower)
    cw *= smoothstep(0.6 - 0.35 * wild, 1.8 - 1.1 * wild, vY - seaLevel);
    if (cw.r + cw.g + cw.b + cw.a > 0.003) {
      vec4 nA = texture2D(coverNoise, vXZ * ${f(1 / 61)});
      vec4 nB = texture2D(coverNoise, vXZ * ${f(1 / 9.3)} + 0.37);
      // each share but the asphalt's, jittered by its own noise; the most wins (softly)
      float sSand = 1.0 - (cw.r + cw.g + cw.b + cw.a) + (nA.a - 0.5) * 0.55 + (nB.a - 0.5) * 0.3;
      vec4 s = vec4(cw.r, cw.g, -1.0, cw.a) + vec4(
        (nA.b - 0.5) * 0.45 + (nB.b - 0.5) * 0.25,
        (nA.r - 0.5) * 0.6 + (nB.r - 0.5) * 0.35,
        0.0,
        (nA.g - 0.5) * 0.55 + (nB.g - 0.5) * 0.3);
      float m = max(max(s.x, s.y), max(s.w, sSand));
      float k = 0.07 + 0.3 * smoothstep(250.0, 2500.0, cfar);
      vec4 e = clamp((s - m) / k + 1.0, 0.0, 1.0);
      float e0 = clamp((sSand - m) / k + 1.0, 0.0, 1.0);
      e *= e; e0 *= e0;
      float sum = e0 + e.x + e.y + e.w;
      // a car park's asphalt over that, where its share passes a half: its edge is a made one, so it
      // follows the cover's own smooth outline (a metre or two of blend), hardly jittered
      float aw = 0.04 + 0.2 * smoothstep(300.0, 3000.0, cfar);
      float A = smoothstep(0.5 - aw, 0.5 + aw, cw.b + (nB.g - 0.5) * 0.05);
      sum /= 1.0 - A + 1e-4;
      vec4 W = vec4(e.x, e.y, 0.0, e.w) / sum + vec4(0.0, 0.0, A, 0.0);
      e0 /= sum;
      // the ground's own grain (the sand photo's), a little
      float grain = dot(photo / sandMean, vec3(0.2126, 0.7152, 0.0722));
      float gNear = 1.0 - smoothstep(40.0, 600.0, cfar);
      // paved: pale concrete and interlock in patches of their own tone, dusted with sand here and there
      vec3 paved = vec3(0.0);
      vec4 dx = vec4(dFdx(vXZ), dFdy(vXZ)) * ${f(1 / 233)};
      if (W.x > 0.0) {
      vec4 nC = textureGrad(coverNoise, vXZ * ${f(1 / 233)} + 0.71, dx.xy, dx.zw);
      paved = mix(${lin("#a69d8e")}, ${lin("#9a9287")}, smoothstep(0.35, 0.65, nC.r));
      paved = mix(paved, ${lin("#a38d78")}, 0.55 * smoothstep(0.62, 0.8, nC.g));
      paved = mix(paved, ${lin("#bba784")}, 0.45 * smoothstep(0.55, 0.85, nA.a));
      paved *= mix(1.0, 0.86 + 0.28 * nB.b, 0.6);
      ${lite ? "" : /* glsl */ `
      if (cfar < 70.0 && W.x > 0.01) {
        float fade = 1.0 - smoothstep(18.0, 70.0, cfar);
        // pavers 20 × 10 cm, laid in a running bond; or concrete slabs, 1.5 m
        vec2 q = vXZ * vec2(5.0, 10.0);
        q.x += 0.5 * mod(floor(q.y), 2.0);
        vec2 fq = abs(fract(q) - 0.5), wq = fwidth(q);
        float pj = max(smoothstep(0.5 - 1.5 * wq.x - 0.05, 0.5, fq.x), smoothstep(0.5 - 1.5 * wq.y - 0.08, 0.5, fq.y));
        pj *= 1.0 - smoothstep(0.25, 0.5, max(wq.x, wq.y));
        vec2 q2 = vXZ * ${f(1 / 1.5)};
        vec2 f2 = abs(fract(q2) - 0.5), w2 = fwidth(q2);
        float sj = max(smoothstep(0.5 - 1.5 * w2.x - 0.006, 0.5, f2.x), smoothstep(0.5 - 1.5 * w2.y - 0.006, 0.5, f2.y));
        float brick = fract(sin(dot(floor(q), vec2(12.9898, 78.233))) * 43758.5453);
        float isPaver = smoothstep(0.45, 0.55, nC.b);
        paved *= 1.0 - fade * mix(0.2 * sj, 0.2 * pj - 0.06 * (brick - 0.5), isPaver);
      }`}
      }
      // asphalt: a car park's dusty grey, oil-stained, paler where the sand's blown over it
      vec3 asph = ${lin("#5b5955")} * (0.92 + 0.16 * nB.r);
      asph = mix(asph, ${lin("#8d8576")}, 0.3 * smoothstep(0.62, 0.85, nB.a));
      // green: grass and the darker shade of trees, mottled
      vec3 green = mix(${lin("#6f7c3f")}, ${lin("#3f4d28")}, smoothstep(0.42, 0.68, nB.a));
      green = mix(green, ${lin("#8a8550")}, 0.4 * smoothstep(0.55, 0.8, nA.b));
      // (wild ground's is nobody's lawn: the dull olive and brown of salt scrub, wildLand.ts; coming in raggedly at its edge)
      // (two sizes of the noise, turned from one another: big stretches of it are seen from the air, and one alone repeats)
      if (coverWild > 0.5) {
        float wn = texture2D(coverNoise, vec2(vXZ.x * 0.81 + vXZ.y * 0.59, vXZ.y * 0.81 - vXZ.x * 0.59) * ${f(1 / 37)}).a, wm = texture2D(coverNoise, vec2(vXZ.x * 0.47 - vXZ.y * 0.88, vXZ.y * 0.47 + vXZ.x * 0.88) * ${f(1 / 14.7)}).a;
        vec3 scrub = mix(${lin("#a3946a")}, ${lin("#6b6942")}, smoothstep(0.38, 0.66, wn * 0.45 + wm * 0.3 + nB.a * 0.25));
        green = mix(green, scrub, smoothstep(0.0, 0.55, wild - 0.35 * (1.0 - wild) * wm));
      }
      green *= 0.85 + 0.3 * nB.b;
      // soft ground: packed sand, tyre-worn; damp and dark low by the sea
      vec3 lot = mix(${lin("#c6b08b")}, ${lin("#b8a27f")}, smoothstep(0.3, 0.75, nA.b)) * (0.95 + 0.1 * nB.b);
      lot = mix(lot, ${lin("#8f7e64")}, smoothstep(3.4, 1.4, vY - seaLevel));
      // a marsh (cover.ts: both green and soft in full, which nothing else is): dark damp mud, moss and litter under the reeds
      float marsh = smoothstep(1.05, 1.45, cw.g + cw.a);
      // (and from far off or above the reeds' own colour, so the gaps between the stands don't show as a pattern)
      vec3 reeds = mix(${lin("#4f5f2b")}, ${lin("#6b6b38")}, smoothstep(0.35, 0.7, nA.g * 0.6 + nB.a * 0.4));
      float above = smoothstep(45.0, 160.0, cfar);
      lot = mix(lot, mix(mix(${lin("#6a5f46")}, ${lin("#857655")}, smoothstep(0.35, 0.75, nB.a)), reeds, 0.85 * above), marsh);
      green = mix(green, mix(mix(${lin("#59602f")}, ${lin("#6f6a42")}, smoothstep(0.4, 0.7, nA.g)), reeds, above), marsh);
      vec3 cov = W.x * paved + W.y * green + W.z * asph + W.w * lot;
      cov *= mix(1.0, grain, 0.25 + 0.35 * gNear);
      diffuseColor.rgb = diffuseColor.rgb * e0 + cov;
      coverRelief = 1.0 - 0.85 * (W.x + W.z) - 0.4 * W.y;
    }
  }`;

/** the cover into the ground's shader (its onBeforeCompile); `lite`: a phone's */
export function patchCover(shader: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }, uniforms: CoverUniforms, lite: boolean): void {
  shader.uniforms.coverTex = uniforms.coverTex;
  shader.uniforms.coverNoise = uniforms.coverNoise;
  shader.uniforms.wildTex = uniforms.wildTex;
  shader.uniforms.coverWild = uniforms.coverWild;
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${GLSL_PARS}`)
    .replace("#include <color_fragment>", `#include <color_fragment>\n${GLSL_COVER(lite)}`)
    .replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replace("mapN.xy *= normalScale;", "mapN.xy *= normalScale * coverRelief;"));
}

export interface CoverUniforms { coverTex: THREE.IUniform<THREE.Texture>; coverNoise: THREE.IUniform<THREE.Texture>; wildTex: THREE.IUniform<THREE.Texture>; coverWild: THREE.IUniform<number> }

/** `wild`: how wild each of its cells is (cover.ts wildTexture), if any is */
export function coverUniforms(cover: THREE.Texture | null, wild: THREE.Texture | null = null): CoverUniforms {
  return { coverTex: { value: cover ?? blankCover() }, coverNoise: { value: coverNoise() }, wildTex: { value: wild ?? blankWild() }, coverWild: { value: wild ? 1 : 0 } };
}
