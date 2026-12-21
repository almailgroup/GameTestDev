/**
 * The towers' (and the palms') sparkle after dark: many tiny white strobes over a facade, each
 * flashing for a moment at random, in bursts (the way the tallest towers of the Gulf put on a
 * sparkle show), on top of the crown lights and the beacons. Shared by whatever draws them: the
 * schedule of the bursts and each point's own number, in TypeScript and the same in GLSL.
 *
 * - `sparkleSeed(x, y, z)`: a point's own number (0 … 1) from where it stands, so a point flashes
 *   the same way on every visit; hand it to the shader (an attribute) as the point's seed.
 * - `sparkleBurst(t)`: how much of a burst is on at `t` seconds (0 … 1): `SPARKLE_EVERY` s apart,
 *   each `SPARKLE_FOR` s long, fading in and out over a second or two.
 * - `sparkleFlash(t, seed)`: how bright one point is at `t` (0 … 1): a short strobe at a rate of
 *   its own, skipping beats at random, so the facade glitters rather than pulsing together.
 * - `SPARKLE_GLSL`: the same three as GLSL functions (`sparkleHash`, `sparkleBurst`, `sparkleFlash`),
 *   to paste into a shader that has a time uniform in seconds (ENV.time).
 */

/** seconds from the start of one burst to the next, and how long each lasts */
export const SPARKLE_EVERY = 90;
export const SPARKLE_FOR = 30;

/** a point's own number, 0 … 1, from where it stands (to a tenth of a metre) */
export function sparkleSeed(x: number, y: number, z: number): number {
  let h = Math.imul(Math.round(x * 10), 0x27d4eb2d) ^ Math.imul(Math.round(y * 10), 0x165667b1) ^ Math.imul(Math.round(z * 10), 0x9e3779b1);
  h = Math.imul(h ^ h >>> 15, 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const fract = (x: number) => x - Math.floor(x);
const hash1 = (n: number) => fract(Math.sin(n * 127.1) * 43758.5453);

/** how much of a burst is on at t (s): 0 … 1 */
export function sparkleBurst(t: number): number {
  const c = ((t % SPARKLE_EVERY) + SPARKLE_EVERY) % SPARKLE_EVERY;
  return smooth(0, 1.5, c) * (1 - smooth(SPARKLE_FOR - 2, SPARKLE_FOR, c));
}

/** how bright a point with this seed is at t (s), burst aside: 0 … 1 */
export function sparkleFlash(t: number, seed: number): number {
  const rate = 0.8 + 1.6 * fract(seed * 7.13), x = t * rate + seed * 13.7, beat = Math.floor(x);
  const on = hash1((beat % 997) + seed * 91) < 0.6 ? 1 : 0;
  return on * (1 - smooth(0.04, 0.2, fract(x)));
}

export const SPARKLE_GLSL = /* glsl */ `
  float sparkleHash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float sparkleBurst(float t) {
    float c = mod(t, ${SPARKLE_EVERY.toFixed(1)});
    return smoothstep(0.0, 1.5, c) * (1.0 - smoothstep(${(SPARKLE_FOR - 2).toFixed(1)}, ${SPARKLE_FOR.toFixed(1)}, c));
  }
  float sparkleFlash(float t, float seed) {
    float rate = 0.8 + 1.6 * fract(seed * 7.13), x = t * rate + seed * 13.7, beat = floor(x);
    float on = step(sparkleHash(mod(beat, 997.0) + seed * 91.0), 0.6);
    return on * (1.0 - smoothstep(0.04, 0.2, fract(x)));
  }`;
