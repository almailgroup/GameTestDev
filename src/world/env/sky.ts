import * as THREE from "three";

/**
 * The colour of the sky, from how sunlight scatters in the air: off the air itself (Rayleigh: blue
 * overhead, red through a long low path) and off dust and haze (Mie: a pale glow round the sun, a
 * whitened horizon). One layer of air, lit once: enough for the blue of noon, a red sunset with a
 * violet far horizon, and a hazy desert sky. The same sum runs in the sky's shader (`SKY_GLSL`) and
 * here (`skyColour`), so the fog and the light can be given the sky's own colours.
 */
export interface Air {
  /** how much the air itself scatters (1: clear air) */
  rayleigh: number;
  /** how much dust and haze is in it (1: a clear day; 3: Kuwait's summer haze; 12: a dust storm) */
  mie: number;
  /** the dust's colour */
  mieTint: THREE.Color;
  /** how tightly the dust's glow hugs the sun, 0 … 1 */
  g: number;
}

const BR = [5.8e-6, 13.6e-6, 33.1e-6], BM = 2.0e-5, HR = 8000, HM = 1200;

/** how much air a ray climbs through, in thicknesses of the sky overhead (1 straight up, ~38 along the horizon) */
export function airmass(y: number): number {
  y = Math.max(y, 0);
  return 1 / (y + 0.15 * Math.pow(y * 57.29578 + 3.885, -1.253));
}

/** how much of the sun's light gets down through the air from a height of `y` (its direction's up part) */
export function sunThrough(y: number, air: Air, out: THREE.Color): THREE.Color {
  const m = airmass(y);
  return out.setRGB(
    Math.exp(-(BR[0]! * air.rayleigh * HR + BM * air.mie * HM) * m),
    Math.exp(-(BR[1]! * air.rayleigh * HR + BM * air.mie * HM) * m),
    Math.exp(-(BR[2]! * air.rayleigh * HR + BM * air.mie * HM) * m));
}

/**
 * The sky's colour (linear) looking along a direction whose up part is `dy`, at an angle whose
 * cosine to the light is `mu`, with the light (sun or moon) at height `sy` and strength `e`.
 */
export function skyColour(dy: number, mu: number, sy: number, e: number, air: Air, out: THREE.Color): THREE.Color {
  const mv = airmass(dy), ms = airmass(sy);
  const pR = 0.0596831 * (1 + mu * mu), g = air.g;
  const pM = 0.0795775 * (1 - g * g) / Math.pow(1 + g * g - 2 * g * mu, 1.5);
  const tint = [air.mieTint.r, air.mieTint.g, air.mieTint.b];
  const c = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const bR = BR[i]! * air.rayleigh * HR, bM = BM * air.mie * HM, tz = bR + bM;
    const a = tz * ms, x = tz * mv - a;
    const gx = Math.abs(x) < 1e-3 ? 1 - 0.5 * x : (1 - Math.exp(-x)) / x;
    c[i] = e * (bR * pR + bM * tint[i]! * pM) * mv * Math.exp(-a) * gx;
  }
  return out.setRGB(c[0]!, c[1]!, c[2]!);
}

/** The same, for shaders: `vec3 skyScatter(vec3 dir, vec3 light, float strength)`. */
export const SKY_GLSL = /* glsl */ `
  uniform vec4 uAir;       // rayleigh, mie, g, -
  uniform vec3 uMieTint;
  float skyAirmass(float y) { y = max(y, 0.0); return 1.0 / (y + 0.15 * pow(y * 57.29578 + 3.885, -1.253)); }
  vec3 skyScatter(vec3 d, vec3 s, float e) {
    vec3 bR = vec3(5.8e-6, 13.6e-6, 33.1e-6) * uAir.x * 8000.0;
    vec3 bM = vec3(2.0e-5 * uAir.y * 1200.0);
    vec3 tz = bR + bM;
    float mv = skyAirmass(d.y), ms = skyAirmass(s.y), mu = dot(d, s), g = uAir.z;
    float pR = 0.0596831 * (1.0 + mu * mu);
    float pM = 0.0795775 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5);
    vec3 a = tz * ms, x = tz * mv - a;
    vec3 small = step(abs(x), vec3(1e-3));
    vec3 xs = mix(x, vec3(1.0), small);
    vec3 gx = mix((1.0 - exp(-xs)) / xs, 1.0 - 0.5 * x, small);
    return e * (bR * pR + bM * uMieTint * pM) * mv * exp(-a) * gx;
  }`;
