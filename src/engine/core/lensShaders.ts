/**
 * The driving camera's lens (lens.ts), as the graphics card has it: what's out of focus and what's moving,
 * softened in one go. Three passes over the finished picture (tone mapped, sRGB encoded, 0 … 1) and its depth:
 *
 * - HALF: the picture at half its size, each texel with how far out of focus it is in its alpha: 0 what's kept sharp
 *   whatever (your own car, the cars by you), else ½ … 1, nearer than the focus below ¾, further above.
 * - GATHER: at that size, every texel's own blur: a disc for the focus drawn out along the way it moves. Only what's
 *   blurred that far itself comes into it, so nothing sharp bleeds out; what's very near spreads over what's behind it
 *   (its alpha: how much of that there is). Where nothing's blurred it's filled from the blurred beside it: the next
 *   pass reads across the edge there, and finds no trace of the sharp thing.
 * - LENS: the whole size again: each pixel's own depth says how much of the blurred one it takes. The air over hot
 *   asphalt wavers here too.
 *
 * Averages are taken of the light, not of the screen's numbers, and bright things count for more than white (they
 * were, before the tones were fitted to the screen): lamps stay lamps.
 */

/** how many things can be kept sharp by their box: your car, and those by it */
export const BOXES = 5;

const COMMON = /* glsl */`
precision highp float;
precision highp int;
precision mediump sampler2D;

uniform highp sampler2D uDepth;
// xy: half the view's width and height a metre off; zw: the camera's near and far planes, m
uniform vec4 uView;
// m: fully soft up to x, sharp from y to z, fully soft from w. (Photo mode: x under 0, then w is the aperture: sharp only what the middle of the picture shows.)
uniform vec4 uFocus;
// pixels of the scene: the blur very near, and far off; the longest a movement's drawn; and what a full alpha means
uniform vec4 uBlur;
// how much of the far blur the open sky gets, 0 … 1 (stars are no bigger for it; and wires, which are drawn on the sky and leave no depth, stay wires)
uniform float uSky;
// a point as the eye sees it now, where the last picture had it (clip space); and how much of that way is drawn
uniform mat4 uBack;
uniform float uShutter;
// each box: its middle as the eye sees it and half its length; its nose's way and half its width; its up and half its height; how far it's moved since the last picture
uniform vec4 uBox[${BOXES * 4}];
uniform int uBoxes;
flat in float vFocus;

float eyeDepth(float z) { return uView.z * uView.w / (uView.w - z * (uView.w - uView.z)); }
vec3 pointAt(vec2 uv, float d) { return vec3((uv * 2.0 - 1.0) * uView.xy * d, -d); }

// how far out of focus something d m off is, pixels: under 0 nearer than the focus
float focusAt(float d) {
  if (uFocus.x < 0.0) return clamp(uFocus.w * (d - vFocus) / d, -uBlur.x, uBlur.y);
  if (d > uView.w * 0.97) return uBlur.y * uSky;
  return uBlur.y * smoothstep(uFocus.z, uFocus.w, d) - uBlur.x * (1.0 - smoothstep(uFocus.x, uFocus.y, d));
}

// which box a point's in (-1: none)
int boxAt(vec3 p) {
  if (p.z < -70.0) return -1;
  for (int i = 0; i < uBoxes; i++) {
    vec4 m = uBox[i * 4], f = uBox[i * 4 + 1], u = uBox[i * 4 + 2];
    vec3 d = p - m.xyz;
    float a = dot(d, f.xyz), h = dot(d, u.xyz);
    if (abs(a) < m.w && abs(h) < u.w && dot(d, d) - a * a - h * h < f.w * f.w) return i;
  }
  return -1;
}

// how far a point's drawn out by its movement, in shares of the picture: your own car (box 0) isn't, the others only by their own
vec2 movedAt(vec2 uv, vec3 p, int box, vec2 px) {
  if (uShutter <= 0.0 || box == 0) return vec2(0.0);
  float most = uBlur.z;
  if (box > 0) { p -= uBox[box * 4 + 3].xyz; most *= 0.4; }
  vec4 q = uBack * vec4(p, 1.0);
  if (q.w < 0.05) return vec2(0.0);
  vec2 v = (uv - (q.xy / q.w * 0.5 + 0.5)) * uShutter;
  // (the longer, the less longer: never past the most)
  float l = length(v / px);
  return l < 1e-3 ? vec2(0.0) : v * (most * (1.0 - exp(-l / most)) / l);
}

// the light behind a number on the screen, bright things' brighter than white, and back
vec3 light(vec3 c) { c *= c; return c / (1.0 - 0.8 * c); }
vec3 shown(vec3 l) { return sqrt(l / (1.0 + 0.8 * l)); }
`;

/** (the middle of the picture's depth is what photo mode's focused on: read once a corner, not once a pixel) */
export const LENS_VERT = /* glsl */`
precision highp float;
uniform highp sampler2D uDepth;
uniform vec4 uView;
uniform vec4 uFocus;
in vec3 position;
flat out float vFocus;
void main() {
  vFocus = 0.0;
  if (uFocus.x < 0.0) vFocus = uView.z * uView.w / (uView.w - textureLod(uDepth, vec2(0.5), 0.0).r * (uView.w - uView.z));
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const LENS_HALF = /* glsl */`${COMMON}
uniform sampler2D uSrc;
uniform vec2 uPx;
out vec4 outColor;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) * 2, last = textureSize(uSrc, 0) - 1;
  vec3 c[4]; float b[4]; bool kept[4];
  float most = -1.0, pick = 0.0; bool all = true;
  for (int i = 0; i < 4; i++) {
    ivec2 q = min(at + ivec2(i & 1, i >> 1), last);
    float d = eyeDepth(texelFetch(uDepth, q, 0).r);
    c[i] = texelFetch(uSrc, q, 0).rgb;
    b[i] = focusAt(d);
    kept[i] = boxAt(pointAt((vec2(q) + 0.5) * uPx, d)) >= 0;
    if (!kept[i]) { all = false; if (abs(b[i]) > most) { most = abs(b[i]); pick = b[i]; } }
  }
  // (of the four, those as blurred as the most blurred: the sharp one at an edge has its own pixels)
  vec3 sum = vec3(0.0); float n = 0.0;
  for (int i = 0; i < 4; i++) {
    float w = all ? 1.0 : kept[i] ? 0.0 : max(0.02, 1.0 - abs(b[i] - pick));
    sum += c[i] * c[i] * w; n += w;
  }
  outColor = vec4(sqrt(sum / n), all ? 0.0 : 0.75 + 0.25 * clamp(pick / uBlur.w, -1.0, 1.0));
}
`;

export const LENS_GATHER = /* glsl */`${COMMON}
uniform sampler2D uSrc;
uniform vec2 uPx;
uniform vec2 uHalfPx;
// how many taps: for the blur itself, and for what's very near spreading over it
uniform ivec2 uTaps;
out vec4 outColor;
// (one texel as it is, never mixed with the next: half of a sharp one and half of a blurred one would pass for something else)
vec4 tap(vec2 uv) { return texelFetch(uSrc, clamp(ivec2(uv / uHalfPx), ivec2(0), textureSize(uSrc, 0) - 1), 0); }
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  // (in this half picture, and in the whole one: an odd size doesn't halve)
  vec2 uv = gl_FragCoord.xy * uHalfPx, whole = vec2(at * 2 + 1) * uPx;
  vec4 me = texelFetch(uSrc, at, 0);
  bool kept = me.a < 0.25;
  float c = kept ? 0.0 : (me.a - 0.75) * 4.0 * uBlur.w;
  vec3 p = pointAt(whole, eyeDepth(textureLod(uDepth, whole, 0.0).r));
  int box = kept ? boxAt(p) : -1;
  vec2 v = kept && box < 0 ? vec2(0.0) : movedAt(whole, p, box, uPx);
  float l = length(v / uPx), blurred = clamp(max(abs(c), l * 0.5) - 0.4, 0.0, 1.0);
  // (nothing blurred here: filled from what's blurred beside it)
  bool fill = blurred <= 0.0 && (kept || c > -0.4);
  float R = fill ? 3.0 : abs(c);
  vec3 sum = light(me.rgb) * (kept ? 1e-3 : fill ? 0.06 : 1.0);
  float n = kept ? 1e-3 : fill ? 0.06 : 1.0;
  float per = 1.0 / float(uTaps.x);
  for (int i = 0; i < uTaps.x; i++) {
    float k = float(i) + 0.5, r = sqrt(k * per) * R, a = k * 2.399963;
    vec2 o = vec2(cos(a), sin(a)) * r * uPx + v * (fract(k * 0.618034) - 0.5);
    vec4 s = tap(uv + o);
    float b = abs(s.a - 0.75) * 4.0 * uBlur.w, w = s.a < 0.25 ? 0.0 : 1.0;
    // (what's in front of the focus lets what's behind it through; the rest takes only what's blurred as far as this)
    w *= fill ? 0.05 + b : c < 0.0 ? 1.0 : clamp(b - r + 1.0, 0.0, 1.0);
    sum += light(s.rgb) * w; n += w;
  }
  vec3 soft = sum / n;
  // what's very near, spread over this
  float over = 0.0;
  if (uBlur.x > 0.5) {
    vec3 near = vec3(0.0); float each = 1.0 / float(uTaps.y);
    for (int i = 0; i < uTaps.y; i++) {
      float k = float(i) + 0.5, r = sqrt(k * each) * uBlur.x, a = k * 2.399963 + 1.3;
      vec4 s = tap(uv + vec2(cos(a), sin(a)) * r * uPx);
      float b = (0.75 - s.a) * 4.0 * uBlur.w, w = s.a < 0.25 ? 0.0 : smoothstep(0.3, 1.2, b) * clamp(b - r + 1.0, 0.0, 1.0);
      near += light(s.rgb) * w; over += w;
    }
    if (over > 0.0) { near /= over; over *= each; if (c > -0.4) soft = mix(soft, near, mix(1.0, over, blurred)); else over = 0.0; }
  }
  outColor = vec4(shown(soft), over);
}
`;

export const LENS = /* glsl */`${COMMON}
uniform sampler2D uSrc;
uniform sampler2D uSoft;
uniform vec2 uPx;
uniform vec2 uHalfPx;
// the heat over the road: how far it bends the picture, pixels (0: none); the eye's height over the road, m; the time, s; pixels to a thousandth of the picture's height
uniform vec4 uHeat;
// up, as the eye sees it
uniform vec3 uUp;
out vec4 outColor;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy * uPx;
  float d = eyeDepth(texelFetch(uDepth, at, 0).r);
  vec3 p = pointAt(uv, d);
  if (uHeat.x > 0.0 && d > 50.0) {
    // (how much of the way to it lies in the hot air on the road: metres of it)
    float h = uHeat.y + dot(p, uUp), way = d * clamp((1.0 + 0.004 * d - h) / max(uHeat.y - h, 0.5), 0.0, 1.0);
    float much = uHeat.x * smoothstep(50.0, 380.0, way);
    if (much > 0.05) {
      vec2 q = gl_FragCoord.xy / uHeat.w; float t = uHeat.z;
      vec2 o = much * vec2(sin(q.y * 0.52 - t * 9.0 + 1.7 * sin(q.x * 0.021 + t * 2.3)) * cos(q.x * 0.033 + t * 4.1), 0.7 * sin(q.x * 0.047 + q.y * 0.31 - t * 7.0));
      ivec2 to = clamp(ivec2(gl_FragCoord.xy + o), ivec2(0), textureSize(uSrc, 0) - 1);
      // (not across the edge of something nearer)
      float e = eyeDepth(texelFetch(uDepth, to, 0).r);
      if (e > d * 0.7) { at = to; uv += o * uPx; d = e; p = pointAt(uv, d); }
    }
  }
  vec3 own = texelFetch(uSrc, at, 0).rgb;
  int box = boxAt(p);
  float c = box >= 0 ? 0.0 : focusAt(d), l = length(movedAt(uv, p, box, uPx) / uPx);
  vec4 soft = textureLod(uSoft, (vec2(at) + 0.5) * 0.5 * uHalfPx, 0.0);
  float k = max(smoothstep(0.4, 1.8, max(abs(c), l * 0.5)), soft.a);
  if (k <= 0.0) { outColor = vec4(own, 1.0); return; }
  vec3 o = shown(mix(light(own), light(soft.rgb), k));
  // (a soft sky in 256 steps would show them: half a step of noise)
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  outColor = vec4(o + grain * k / 255.0, 1.0);
}
`;
