/**
 * The one shader everything on the phone's screen is drawn with. Each piece (a box, a run of text, a
 * picture, a shadow, a patch of blurred background, a ring) is one instance of a square, with its place,
 * colours, corners and clipping in its attributes: a whole screen is a draw call or a few.
 */
/** pages of lettering, and pictures a batch can use */
export const GLYPH_PAGES = 3, PICTURES = 5;
/** numbers a piece takes */
export const STRIDE = 28;
export const KIND = { box: 0, glyph: 1, picture: 2, shadow: 3, blur: 4, edge: 5, arc: 6 } as const;

const PAGES = Array.from({ length: GLYPH_PAGES }, (_, i) => i), PICS = Array.from({ length: PICTURES }, (_, i) => i);

export const VERT = /* glsl */ `
precision highp float;
uniform vec2 uSize;
in vec2 corner;
in vec4 aRect; in vec4 aUv; in vec4 aInk; in vec4 aInk2; in vec4 aShape; in vec4 aClip; in vec4 aMore;
out vec2 vAt; out vec2 vUv; out vec2 vPx;
flat out vec2 vHalf; flat out vec4 vInk; flat out vec4 vInk2; flat out vec4 vShape; flat out vec4 vClip; flat out vec4 vMore;
void main() {
  int kind = int(aShape.z + 0.5);
  // (a little over its edges, for them to be smoothed; a shadow as far as it reaches)
  float over = kind == 1 ? 0.0 : kind == 3 ? aShape.y * 1.6 + 1.0 : 1.0;
  vec2 half_ = aRect.zw * 0.5, at = corner * (half_ + over);
  float c = cos(aMore.y), s = sin(aMore.y);
  vec2 px = aRect.xy + half_ + vec2(at.x * c - at.y * s, at.x * s + at.y * c);
  vAt = at; vPx = px; vHalf = half_;
  vUv = mix(aUv.xy, aUv.zw, at / max(aRect.zw, vec2(1e-4)) + 0.5);
  vInk = aInk; vInk2 = aInk2; vShape = aShape; vClip = aClip; vMore = aMore;
  gl_Position = vec4(px.x / uSize.x * 2.0 - 1.0, 1.0 - px.y / uSize.y * 2.0, 0.0, 1.0);
}`;

export const FRAG = /* glsl */ `
precision highp float;
precision highp int;
uniform vec2 uSize;
uniform sampler2D ${PAGES.map(i => `uPage${i}`).join(", ")};
uniform sampler2D ${PICS.map(i => `uPic${i}`).join(", ")};
uniform sampler2D uBlur;
in vec2 vAt; in vec2 vUv; in vec2 vPx;
flat in vec2 vHalf; flat in vec4 vInk; flat in vec4 vInk2; flat in vec4 vShape; flat in vec4 vClip; flat in vec4 vMore;
out vec4 outColor;
// how far outside a rounded box; a negative radius: corners that ease into the sides, as an app's icon has them
float box(vec2 p, vec2 b, float r) {
  if (r < 0.0) {
    r = min(-r * 1.28, min(b.x, b.y));
    vec2 q = abs(p) - b + r, m = max(q, 0.0) / r;
    float n = pow(m.x * m.x * m.x + m.y * m.y * m.y, 1.0 / 3.0);
    return min(max(q.x, q.y), 0.0) + n * r - r;
  }
  r = min(r, min(b.x, b.y));
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
vec4 picture(int i, vec2 uv, vec2 dx, vec2 dy) {
  ${PICS.map(i => `${i ? "else " : ""}if (i == ${i}) return textureGrad(uPic${i}, uv, dx, dy);`).join("\n  ")}
  return vec4(0.0);
}
void main() {
  int kind = int(vShape.z + 0.5), tex = int(vShape.w + 0.5);
  vec2 dx = dFdx(vUv), dy = dFdy(vUv);
  float a = 1.0;
  if (vClip.z < 1e5) {
    vec2 c = (vClip.xy + vClip.zw) * 0.5;
    a = clamp(0.5 - box(vPx - c, (vClip.zw - vClip.xy) * 0.5, vMore.x), 0.0, 1.0);
    if (a <= 0.0) discard;
  }
  vec4 ink = vInk;
  if (kind == 1) {
    // (it's drawn at its own size, a pixel for a pixel, unless it's growing or shrinking)
    ${PAGES.map(i => `${i ? "else " : ""}if (tex == ${i}) a *= textureGrad(uPage${i}, vUv, dx, dy).r;`).join("\n    ")}
  } else if (kind == 3) {
    float d = box(vAt, vHalf, vShape.x), s = vShape.y, t = clamp(0.5 - d / (s * 2.4), 0.0, 1.0);
    a *= t * t * (3.0 - 2.0 * t);
  } else if (kind == 6) {
    // a ring, or part of one, its ends round
    float R = vHalf.x - vShape.y * 0.5, w = vShape.y * 0.5, ang = atan(vAt.x, -vAt.y) - vMore.z, sweep = vMore.w;
    ang -= floor(ang / 6.28318530718) * 6.28318530718;
    float d = abs(length(vAt) - R) - w;
    if (sweep < 6.28 && ang > sweep) {
      vec2 e0 = R * vec2(sin(vMore.z), -cos(vMore.z)), e1 = R * vec2(sin(vMore.z + sweep), -cos(vMore.z + sweep));
      d = min(length(vAt - e0), length(vAt - e1)) - w;
    }
    a *= clamp(0.5 - d, 0.0, 1.0);
  } else {
    float d = box(vAt, vHalf, vShape.x);
    a *= clamp(0.5 - d, 0.0, 1.0);
    if (kind == 5) a *= clamp(0.5 + d + vShape.y, 0.0, 1.0);
    else if (kind == 2) {
      vec4 t = picture(tex, vUv, dx, dy);
      ink = vec4(t.rgb * ink.rgb, ink.a * t.a);
      if (vMore.z > 0.5) { outColor = vec4(t.rgb * vInk.rgb, t.a) * (vInk.a * a); return; }
    } else if (kind == 4) {
      vec3 b = texture(uBlur, vec2(vPx.x, uSize.y - vPx.y) / uSize).rgb;
      b = max(mix(vec3(dot(b, vec3(0.2126, 0.7152, 0.0722))), b, 1.35), 0.0);
      ink = vec4(mix(b, vInk.rgb, vInk.a), vInk2.a);
    } else if (vMore.z != 0.0 || vMore.w != 0.0) {
      float t = clamp(dot(vAt / vHalf, vMore.zw) * 0.5 + 0.5, 0.0, 1.0);
      ink = mix(vInk, vInk2, t);
      // (a long pale fade would show in bands)
      ink.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
    }
  }
  a *= ink.a;
  outColor = vec4(ink.rgb * a, a);
}`;

/** the background made small and soft, for what's laid over it: `uStep` between samples */
export const BLUR_VERT = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const BLUR_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uSrc; uniform vec2 uStep; uniform float uWide;
in vec2 vUv; out vec4 outColor;
// (only its full size: the smaller copies are still the last frame's)
vec4 look(vec2 at) { return textureLod(uSrc, at, 0.0); }
void main() {
  if (uWide < 0.5) {
    outColor = 0.25 * (look(vUv + uStep * vec2(-1.0, -1.0)) + look(vUv + uStep * vec2(1.0, -1.0)) + look(vUv + uStep * vec2(-1.0, 1.0)) + look(vUv + uStep));
    return;
  }
  vec4 c = look(vUv) * 0.1329;
  c += (look(vUv + uStep * 1.46) + look(vUv - uStep * 1.46)) * 0.2323;
  c += (look(vUv + uStep * 3.40) + look(vUv - uStep * 3.40)) * 0.1353;
  c += (look(vUv + uStep * 5.35) + look(vUv - uStep * 5.35)) * 0.0512;
  c += (look(vUv + uStep * 7.30) + look(vUv - uStep * 7.30)) * 0.0148;
  outColor = c / (0.1329 + 2.0 * (0.2323 + 0.1353 + 0.0512 + 0.0148));
}`;
