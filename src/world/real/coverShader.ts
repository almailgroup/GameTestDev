/**
 * Real-size Kuwait: the ground's land cover, in its shader (terrainMesh.ts): each tile's cover
 * (cover.ts) as a small texture in the tile's own copy of the ground's material (they share one
 * program), painted over the desert's own colours.
 *
 * Per fragment: the cover's shares there (paved, green, soft ground, and what's left, bare sand),
 * each jittered by its own noise and the most of them winning, softly, so the 7.8 m cells come out as
 * patches with natural edges (close up grain by grain, sand lying over paving; softer far off, where
 * they'd shimmer); then a
 * car park's asphalt over them wherever its share passes a half, with a smooth, made edge.
 * Paved ground is laid plot by plot, square to the streets of its kilometre (`coverTurn`): interlock of a few
 * colours, in rows or herringbone, or plain concrete, as each house has its own before it; the blocks are
 * 20 by 10 cm everywhere, like the pavements'. Asphalt is the
 * dusty grey of a car park, green Kuwait's irrigated green (grass mottled with the darker shade of
 * trees), soft ground packed sand with the ruts of whoever parks there, damp and dark where it lies low by the sea or in a marsh. The sand's relief (its
 * normal map) is mostly flattened on paving and asphalt. A phone skips the joints.
 */
import * as THREE from "three";
import { blankCover, blankWild, COVER_APRON, COVER_CELL, COVER_N, coverNoise } from "./cover";

const GLSL_PARS = /* glsl */ `
  uniform sampler2D coverTex, coverNoise, wildTex;
  uniform float coverWild;
  uniform vec2 coverTurn;
  float coverHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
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
      // (and close up by the sand's own grain, so an edge of it is a scatter of sand, not a stain)
      float speck = (dot(photo / sandMean, vec3(0.333)) - 1.0) * (1.0 - smoothstep(12.0, 60.0, cfar));
      float sSand = 1.0 - (cw.r + cw.g + cw.b + cw.a) + (nA.a - 0.5) * 0.5 + (nB.a - 0.5) * 0.2 + speck * 0.12;
      vec4 s = vec4(cw.r, cw.g, -1.0, cw.a) + vec4(
        (nA.b - 0.5) * 0.4 + (nB.b - 0.5) * 0.12,
        (nA.r - 0.5) * 0.6 + (nB.r - 0.5) * 0.35,
        0.0,
        (nA.g - 0.5) * 0.55 + (nB.g - 0.5) * 0.3);
      float m = max(max(s.x, s.y), max(s.w, sSand));
      float k = 0.025 + 0.05 * smoothstep(20.0, 200.0, cfar) + 0.3 * smoothstep(250.0, 2500.0, cfar);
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
      // paved, plot by plot along the streets: which plot, and how its owner had it done
      vec3 paved = vec3(0.0);
      vec2 pv = mat2(coverTurn.x, -coverTurn.y, coverTurn.y, coverTurn.x) * vLocal;
      vec2 fpv = fwidth(pv);
      if (W.x > 0.0) {
        float row = floor(pv.y * ${f(1 / 27)}), slide = 23.0 * coverHash(vec2(row, 4.7));
        vec2 plot = vec2(floor((pv.x + slide) * ${f(1 / 21)}), row), in0 = vec2(pv.x + slide - plot.x * 21.0, pv.y - row * 27.0);
        float own = coverHash(plot + 0.5), tone = coverHash(plot + 17.3);
        float plain = step(0.8, own);
        paved = own < 0.36 ? vec3(0.345, 0.33, 0.3) : own < 0.62 ? vec3(0.41, 0.355, 0.275) : own < 0.8 ? vec3(0.36, 0.3, 0.245) : vec3(0.39, 0.365, 0.32);
        paved *= 0.9 + 0.17 * tone;
        // worn, stained and patched in drifts
        paved *= (0.86 + 0.28 * nB.b) * (0.94 + 0.12 * nA.g);
        ${lite ? "" : /* glsl */ `
        if (cfar < 90.0 && W.x > 0.01) {
          vec2 fq = fpv * 10.0;
          float w = max(fq.x, fq.y), fade = 1.0 - smoothstep(0.2, 0.75, w);
          if (fade > 0.0 && plain < 0.5) {
            vec2 q = pv * 10.0, c = floor(q), fc = q - c, id; float l, h;
            if (fract(own * 57.0) > 0.45) {
              float d = mod(c.x - c.y, 4.0);
              if (d < 1.5) { l = fc.x + d; h = fc.y; id = vec2(c.x - d, c.y); } else { l = fc.y + 3.0 - d; h = fc.x; id = vec2(c.x, c.y - 3.0 + d + 0.5); }
            } else { float o = c.x + mod(c.y, 2.0); l = fc.x + mod(o, 2.0); h = fc.y; id = vec2(floor(o * 0.5) + 0.25, c.y); }
            float e = min(min(l, 2.0 - l), min(h, 1.0 - h)), joint = 1.0 - smoothstep(0.03, 0.07 + 1.5 * w, e);
            paved *= mix(1.0, (0.86 + 0.28 * coverHash(id)) * (1.0 - 0.34 * joint), fade);
          } else if (plain > 0.5) {
            // (concrete, cast in bays three metres square)
            vec2 b = abs(fract(in0 * ${f(1 / 3)}) - 0.5) * 3.0;
            paved *= 1.0 - 0.3 * (1.0 - smoothstep(0.008, 0.014 + max(fpv.x, fpv.y), 1.5 - max(b.x, b.y))) * (1.0 - smoothstep(20.0, 70.0, cfar));
          }
        }`}
        // (a row of kerbstones laid flat between one plot's and the next's)
        vec2 rim = min(in0, vec2(21.0, 27.0) - in0);
        float line = 1.0 - smoothstep(0.08, 0.09 + max(fpv.x, fpv.y), min(rim.x, rim.y));
        paved = mix(paved, vec3(0.33, 0.315, 0.285), line * 0.6 * (1.0 - smoothstep(40.0, 160.0, cfar)));
        // sand blown over it, in the lee of things
        float over = smoothstep(0.68, 0.9, nA.a * 0.6 + nB.a * 0.45 + speck * 0.18);
        paved = mix(paved, ${lin("#bba784")}, 0.6 * over);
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
      // (where cars pull in and out of it: pairs of ruts, wandering, darker where the crust's broken)
      if (W.w > 0.05 && cfar < 220.0) {
        vec2 tw = pv + 5.0 * vec2(sin(pv.y * 0.071 + 1.7 * sin(pv.x * 0.023)), sin(pv.x * 0.063 + 1.3 * sin(pv.y * 0.029)));
        vec2 cell = floor(tw * ${f(1 / 14)}), at = tw - (cell + 0.5) * 14.0;
        float h1 = coverHash(vec2(cell.x, 3.0)), h2 = coverHash(vec2(cell.y, 8.0)), soft = max(fpv.x, fpv.y);
        float r1 = abs(abs(at.x + (h1 - 0.5) * 9.0) - 0.8), r2 = abs(abs(at.y + (h2 - 0.5) * 9.0) - 0.8);
        float rut = max(step(0.35, h1) * smoothstep(0.35, 0.6, nA.r) * (1.0 - smoothstep(0.08, 0.2 + soft, r1)), step(0.45, h2) * smoothstep(0.35, 0.6, nA.g) * (1.0 - smoothstep(0.08, 0.2 + soft, r2)));
        lot *= 1.0 - 0.2 * rut * (0.6 + 0.8 * nB.g) * (1.0 - smoothstep(90.0, 220.0, cfar));
      }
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
  shader.uniforms.coverTurn = uniforms.coverTurn;
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${GLSL_PARS}`)
    .replace("#include <color_fragment>", `#include <color_fragment>\n${GLSL_COVER(lite)}`)
    .replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replace("mapN.xy *= normalScale;", "mapN.xy *= normalScale * coverRelief;"));
}

export interface CoverUniforms { coverTex: THREE.IUniform<THREE.Texture>; coverNoise: THREE.IUniform<THREE.Texture>; wildTex: THREE.IUniform<THREE.Texture>; coverWild: THREE.IUniform<number>; coverTurn: THREE.IUniform<THREE.Vector2> }

/** which way a tile's streets mostly run, as an angle from x between 0 and a quarter turn (square to one another, they're one way) */
export function streetsTurn(roads: readonly { pts: readonly (readonly [number, number])[] }[]): number {
  let c = 0, s = 0;
  for (const r of roads) for (let k = 1; k < r.pts.length; k++) {
    const dx = r.pts[k]![0] - r.pts[k - 1]![0], dz = r.pts[k]![1] - r.pts[k - 1]![1], l = Math.hypot(dx, dz), a = Math.atan2(dz, dx) * 4;
    c += Math.cos(a) * l; s += Math.sin(a) * l;
  }
  const a = Math.atan2(s, c) / 4;
  return a < 0 ? a + Math.PI / 2 : a;
}

/** `wild`: how wild each of its cells is (cover.ts wildTexture), if any is; `turn`: which way its streets run (streetsTurn) */
export function coverUniforms(cover: THREE.Texture | null, wild: THREE.Texture | null = null, turn = 0): CoverUniforms {
  return { coverTex: { value: cover ?? blankCover() }, coverNoise: { value: coverNoise() }, wildTex: { value: wild ?? blankWild() }, coverWild: { value: wild ? 1 : 0 }, coverTurn: { value: new THREE.Vector2(Math.cos(turn), Math.sin(turn)) } };
}
