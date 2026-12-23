/**
 * FidelityFX Super Resolution 1.0 (EASU and RCAS), adapted for WebGL2 / GLSL ES 3.00.
 * Based on ffx_fsr1.h v1.20210629, https://github.com/GPUOpen-Effects/FidelityFX-FSR
 *
 * Copyright (c) 2021 Advanced Micro Devices, Inc. All rights reserved.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 *
 * What's changed from AMD's text (this is not AMD's file):
 * - twelve texelFetch taps in place of four textureGather calls (GLSL ES 3.00 has none);
 * - exact divisions and inversesqrt in place of the fast approximate reciprocals, each guarded against 0/0: a pixel
 *   whose neighbours are all pure black or pure white, common at night, would otherwise come out as no number at all;
 * - the constants of FsrEasuCon folded into two uniforms; `uSharp` is AMD's exp2(-sharpness) already worked out;
 * - SPARE_GRADIENTS in RCAS is this game's own;
 * - SHARP is not FSR 1: only its sharpening rule is AMD's.
 *
 * All of them read the picture as the screen shows it (tone mapped, sRGB encoded, 0 … 1) and write it opaque.
 */

/** One triangle that covers the whole picture: positions (-1,-1), (3,-1), (-1,3). */
export const TRIANGLE = /* glsl */`
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/**
 * FSR 1's upscale (edge-adaptive spatial upsampling; after FsrEasuF, the 32-bit path): run for each pixel of the screen's own
 * size, it finds which way the edge through it runs and filters along it. Wants edges already smoothed.
 */
export const EASU = /* glsl */`
precision highp float;
precision mediump sampler2D;

// the picture to enlarge: as the screen shows it (tone mapped, sRGB encoded, 0 … 1), edges already smoothed
uniform sampler2D uSrc;
// xy: source texels to one output pixel (render size / output size); zw: the picture's first texel inside uSrc
uniform vec4 uScale;
// the picture's first and last texel inside uSrc (x0, y0, x1, y1): taps stay within it
uniform ivec4 uRect;

out vec4 outColor;

vec3 tap(ivec2 p) { return texelFetch(uSrc, clamp(p, uRect.xy, uRect.zw), 0).rgb; }

// about twice the brightness, in two multiply-adds (AMD's own measure)
float luma2(vec3 c) { return c.b * 0.5 + (c.r * 0.5 + c.g); }

// one of the four texels round the output pixel adds what it sees of an edge: which way it runs, and how clean it is
//     a
//   b c d      c: the texel; w: its bilinear weight
//     e
void edge(inout vec2 dir, inout float len, float w, float a, float b, float c, float d, float e) {
  float lenX = max(abs(d - c), abs(c - b)), dirX = d - b;
  dir.x += dirX * w;
  lenX = clamp(abs(dirX) / max(lenX, 1.0 / 65536.0), 0.0, 1.0);
  len += lenX * lenX * w;
  float lenY = max(abs(e - c), abs(c - a)), dirY = e - a;
  dir.y += dirY * w;
  lenY = clamp(abs(dirY) / max(lenY, 1.0 / 65536.0), 0.0, 1.0);
  len += lenY * lenY * w;
}

// one tap of the filter: a Lanczos-2 curve (approximated without sin or sqrt), turned along the edge and squeezed across it
void filterTap(inout vec3 sum, inout float weight, vec2 off, vec2 dir, vec2 len, float lob, float clp, vec3 c) {
  vec2 v = vec2(off.x * dir.x + off.y * dir.y, off.y * dir.x - off.x * dir.y) * len;
  float d2 = min(dot(v, v), clp);
  float wB = 0.4 * d2 - 1.0, wA = lob * d2 - 1.0;
  wB *= wB;
  wA *= wA;
  float w = (1.5625 * wB - 0.5625) * wA;
  sum += c * w;
  weight += w;
}

void main() {
  // where this output pixel lies among the source texels: f the texel below-left of it, pp how far past it (0 … 1)
  vec2 pp = gl_FragCoord.xy * uScale.xy - 0.5 + uScale.zw;
  vec2 fp = floor(pp);
  pp -= fp;
  ivec2 f = ivec2(fp);
  // the twelve texels round it:
  //     b c
  //   e f g h
  //   i j k l
  //     n o
  vec3 cB = tap(f + ivec2(0, -1)), cC = tap(f + ivec2(1, -1));
  vec3 cE = tap(f + ivec2(-1, 0)), cF = tap(f), cG = tap(f + ivec2(1, 0)), cH = tap(f + ivec2(2, 0));
  vec3 cI = tap(f + ivec2(-1, 1)), cJ = tap(f + ivec2(0, 1)), cK = tap(f + ivec2(1, 1)), cL = tap(f + ivec2(2, 1));
  vec3 cN = tap(f + ivec2(0, 2)), cO = tap(f + ivec2(1, 2));
  float bL = luma2(cB), cL2 = luma2(cC), eL = luma2(cE), fL = luma2(cF), gL = luma2(cG), hL = luma2(cH);
  float iL = luma2(cI), jL = luma2(cJ), kL = luma2(cK), lL = luma2(cL), nL = luma2(cN), oL = luma2(cO);
  // the edge through here: its direction, and how much of an edge it is
  vec2 dir = vec2(0.0);
  float len = 0.0;
  edge(dir, len, (1.0 - pp.x) * (1.0 - pp.y), bL, eL, fL, gL, jL);
  edge(dir, len, pp.x * (1.0 - pp.y), cL2, fL, gL, hL, kL);
  edge(dir, len, (1.0 - pp.x) * pp.y, fL, iL, jL, kL, nL);
  edge(dir, len, pp.x * pp.y, gL, jL, kL, lL, oL);
  float dirR = dot(dir, dir);
  bool flat_ = dirR < 1.0 / 32768.0;
  dirR = flat_ ? 1.0 : inversesqrt(dirR);
  dir.x = flat_ ? 1.0 : dir.x;
  dir *= dirR;
  len = len * 0.5;
  len *= len;
  // the filter's shape: longer along the edge (up to √2 on a diagonal), narrower across it, its negative lobe weaker on an edge
  float stretch = dot(dir, dir) / max(abs(dir.x), abs(dir.y));
  vec2 len2 = vec2(1.0 + (stretch - 1.0) * len, 1.0 - 0.5 * len);
  float lob = 0.5 + (0.25 - 0.04 - 0.5) * len;
  float clp = 1.0 / lob;
  vec3 sum = vec3(0.0);
  float weight = 0.0;
  filterTap(sum, weight, vec2( 0.0, -1.0) - pp, dir, len2, lob, clp, cB);
  filterTap(sum, weight, vec2( 1.0, -1.0) - pp, dir, len2, lob, clp, cC);
  filterTap(sum, weight, vec2(-1.0,  1.0) - pp, dir, len2, lob, clp, cI);
  filterTap(sum, weight, vec2( 0.0,  1.0) - pp, dir, len2, lob, clp, cJ);
  filterTap(sum, weight, vec2( 0.0,  0.0) - pp, dir, len2, lob, clp, cF);
  filterTap(sum, weight, vec2(-1.0,  0.0) - pp, dir, len2, lob, clp, cE);
  filterTap(sum, weight, vec2( 1.0,  1.0) - pp, dir, len2, lob, clp, cK);
  filterTap(sum, weight, vec2( 2.0,  1.0) - pp, dir, len2, lob, clp, cL);
  filterTap(sum, weight, vec2( 2.0,  0.0) - pp, dir, len2, lob, clp, cH);
  filterTap(sum, weight, vec2( 1.0,  0.0) - pp, dir, len2, lob, clp, cG);
  filterTap(sum, weight, vec2( 1.0,  2.0) - pp, dir, len2, lob, clp, cO);
  filterTap(sum, weight, vec2( 0.0,  2.0) - pp, dir, len2, lob, clp, cN);
  // no ringing: never outside what the four nearest texels hold
  vec3 lo = min(min(cF, cG), min(cJ, cK)), hi = max(max(cF, cG), max(cJ, cK));
  outColor = vec4(clamp(sum / weight, lo, hi), 1.0);
}
`;

/** FSR 1's sharpening (robust contrast-adaptive sharpening; after FsrRcasF, the 32-bit path), on EASU's picture or on one that's the screen's size already. */
export const RCAS = /* glsl */`
precision highp float;
precision mediump sampler2D;

// the picture to sharpen, at the size it's drawn at: as the screen shows it (tone mapped, sRGB encoded, 0 … 1)
uniform sampler2D uSrc;
// how sharp: 0 none … 1 the most the picture takes without clipping
uniform float uSharp;
// the picture's first and last texel inside uSrc (x0, y0, x1, y1): taps stay within it
uniform ivec4 uRect;

out vec4 outColor;

// the most a neighbour may be taken away (AMD: "at the limit of providing unnatural results")
#define RCAS_LIMIT (0.25 - 1.0 / 16.0)

vec3 tap(ivec2 p) { return texelFetch(uSrc, clamp(p, uRect.xy, uRect.zw), 0).rgb; }
float luma2(vec3 c) { return c.b * 0.5 + (c.r * 0.5 + c.g); }

void main() {
  //    b
  //  d e f
  //    h
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 b = tap(p + ivec2(0, -1)), d = tap(p + ivec2(-1, 0)), e = tap(p), f = tap(p + ivec2(1, 0)), h = tap(p + ivec2(0, 1));
  vec3 lo = min(min(b, d), min(f, h)), hi = max(max(b, d), max(f, h));
  // out = (w·(b + d + f + h) + e) / (4w + 1), w ≤ 0: the strongest w that sends no channel below 0 or above 1
  vec3 hitMin = min(lo, e) / max(4.0 * hi, vec3(1.0 / 65536.0));
  vec3 hitMax = (1.0 - max(hi, e)) / min(4.0 * lo - 4.0, vec3(-1.0 / 65536.0));
  vec3 lobeRGB = max(-hitMin, hitMax);
  float lobe = max(-RCAS_LIMIT, min(max(lobeRGB.r, max(lobeRGB.g, lobeRGB.b)), 0.0)) * uSharp;
  #if defined(RCAS_DENOISE) || defined(SPARE_GRADIENTS)
    float bL = luma2(b), dL = luma2(d), eL = luma2(e), fL = luma2(f), hL = luma2(h);
    float range = max(max(max(bL, dL), max(eL, fL)), hL) - min(min(min(bL, dL), min(eL, fL)), hL);
  #endif
  #ifdef RCAS_DENOISE
    // a pixel that stands alone among its neighbours is more likely grain than detail: sharpened half as much
    float nz = clamp(abs(0.25 * (bL + dL + fL + hL) - eL) / max(range, 1.0 / 65536.0), 0.0, 1.0);
    lobe *= 1.0 - 0.5 * nz;
  #endif
  #ifdef SPARE_GRADIENTS
    // (ours) a step of one or two 8-bit levels is a smooth gradient's banding, not an edge: left alone, or the night sky shows lines
    lobe *= smoothstep(3.0 / 255.0, 10.0 / 255.0, range);
  #endif
  outColor = vec4((lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0), 1.0);
}
`;

/**
 * One pass in place of two, for phones and weak graphics cards: the picture enlarged by the texture's own bilinear filter
 * and sharpened by RCAS's rule in the same step. Not FSR 1 (EASU's edge-following is left out), and not to be named so in the menu.
 */
export const SHARP = /* glsl */`
precision highp float;
precision mediump sampler2D;

// the picture to enlarge and sharpen (LinearFilter, ClampToEdgeWrapping): as the screen shows it, 0 … 1
uniform sampler2D uSrc;
// xy: 1 / the output's size × the share of uSrc the picture fills; zw: where the picture starts in uSrc (0 … 1)
uniform vec4 uMap;
// the picture's edges in uSrc, half a texel in (u0, v0, u1, v1): taps stay within it
uniform vec4 uBox;
// how far apart the taps are, in uSrc's uv: start with one output pixel (uMap.xy)
uniform vec2 uStep;
// how sharp: 0 none … 1 the most the picture takes without clipping
uniform float uSharp;

out vec4 outColor;

#define RCAS_LIMIT (0.25 - 1.0 / 16.0)

vec3 tap(vec2 uv) { return texture(uSrc, clamp(uv, uBox.xy, uBox.zw)).rgb; }

void main() {
  vec2 uv = gl_FragCoord.xy * uMap.xy + uMap.zw;
  vec3 b = tap(uv - vec2(0.0, uStep.y)), d = tap(uv - vec2(uStep.x, 0.0)), e = tap(uv);
  vec3 f = tap(uv + vec2(uStep.x, 0.0)), h = tap(uv + vec2(0.0, uStep.y));
  vec3 lo = min(min(b, d), min(f, h)), hi = max(max(b, d), max(f, h));
  vec3 hitMin = min(lo, e) / max(4.0 * hi, vec3(1.0 / 65536.0));
  vec3 hitMax = (1.0 - max(hi, e)) / min(4.0 * lo - 4.0, vec3(-1.0 / 65536.0));
  vec3 lobeRGB = max(-hitMin, hitMax);
  float lobe = max(-RCAS_LIMIT, min(max(lobeRGB.r, max(lobeRGB.g, lobeRGB.b)), 0.0)) * uSharp;
  #ifdef SPARE_GRADIENTS
    // (ours) a step of one or two 8-bit levels is a smooth gradient's banding, not an edge: left alone
    vec3 w = vec3(0.5, 1.0, 0.5);
    float range = dot(max(hi, e) - min(lo, e), w);
    lobe *= smoothstep(3.0 / 255.0, 10.0 / 255.0, range);
  #endif
  outColor = vec4((lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0), 1.0);
}
`;

/** The picture as it is (enlarged by the texture's own bilinear filter if it has to be). */
export const COPY = /* glsl */`
precision highp float;
precision mediump sampler2D;
uniform sampler2D uSrc;
// xy: 1 / the output's size × the share of uSrc the picture fills; zw: where the picture starts in uSrc (0 … 1)
uniform vec4 uMap;
out vec4 outColor;
void main() { outColor = vec4(texture(uSrc, gl_FragCoord.xy * uMap.xy + uMap.zw).rgb, 1.0); }
`;
