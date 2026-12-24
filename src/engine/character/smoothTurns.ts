import * as THREE from "three";

/**
 * A bone's turns between a clip's frames, along a smooth curve through them. The clips have thirty frames a
 * second and three.js goes straight from each to the next: on a screen of sixty or more, every limb then turns
 * at one speed for two or three pictures and jerks to another. This passes through the same frames, at the same
 * times, without the corners (Catmull and Rom's curve, through the four frames about the moment), and with no sines or
 * arc-cosines to work out it's also the cheaper of the two; there are some sixty of these to a body.
 *
 * The frames must be a steady time apart and each on the same side as the last (no q next to a −q: `smooth` sees to that).
 */
export class SmoothTurns extends THREE.Interpolant {
  /** the frame before the first and the one after the last: for a clip that comes round, from its other end */
  private readonly before: number;
  private readonly after: number;
  /** (and if that's the other of the two ways to write it, turned round) */
  private readonly flip: number;

  constructor(times: Float32Array, values: Float32Array, size: number, result?: Float32Array) {
    super(times, values, size, result);
    const n = times.length, e = (n - 1) * 4, dot = values[0]! * values[e]! + values[1]! * values[e + 1]! + values[2]! * values[e + 2]! + values[3]! * values[e + 3]!, round = n > 3 && Math.abs(dot) > 0.9995;
    this.before = round ? n - 2 : 0;
    this.after = round ? 1 : n - 1;
    this.flip = round && dot < 0 ? -1 : 1;
  }

  interpolate_(i1: number, t0: number, t: number, t1: number): Float32Array {
    const v = this.sampleValues as Float32Array, out = this.resultBuffer as Float32Array, end = this.parameterPositions.length - 1;
    const x = (t - t0) / (t1 - t0), x2 = x * x, x3 = x2 * x;
    const a = (i1 < 2 ? this.before : i1 - 2) * 4, b = (i1 - 1) * 4, c = i1 * 4, d = (i1 === end ? this.after : i1 + 1) * 4;
    const ka = (-0.5 * x3 + x2 - 0.5 * x) * (i1 < 2 ? this.flip : 1), kb = 1.5 * x3 - 2.5 * x2 + 1, kc = -1.5 * x3 + 2 * x2 + 0.5 * x, kd = (0.5 * x3 - 0.5 * x2) * (i1 === end ? this.flip : 1);
    const p = v[a]! * ka + v[b]! * kb + v[c]! * kc + v[d]! * kd, q = v[a + 1]! * ka + v[b + 1]! * kb + v[c + 1]! * kc + v[d + 1]! * kd;
    const r = v[a + 2]! * ka + v[b + 2]! * kb + v[c + 2]! * kc + v[d + 2]! * kd, s = v[a + 3]! * ka + v[b + 3]! * kb + v[c + 3]! * kc + v[d + 3]! * kd;
    const l = 1 / Math.sqrt(p * p + q * q + r * r + s * s);
    out[0] = p * l; out[1] = q * l; out[2] = r * l; out[3] = s * l;
    return out;
  }
}

/** Have a track of turns go that way. */
export function smooth(track: THREE.QuaternionKeyframeTrack): THREE.QuaternionKeyframeTrack {
  if (track.times.length < 3) return track;
  const v = track.values;
  for (let i = 4; i < v.length; i += 4) if (v[i]! * v[i - 4]! + v[i + 1]! * v[i - 3]! + v[i + 2]! * v[i - 2]! + v[i + 3]! * v[i - 1]! < 0) for (let k = i; k < i + 4; k++) v[k]! *= -1;
  // (three's own way in, that its types leave out)
  (track as unknown as { createInterpolant(result: Float32Array): THREE.Interpolant }).createInterpolant = result => new SmoothTurns(track.times, track.values, 4, result);
  return track;
}
