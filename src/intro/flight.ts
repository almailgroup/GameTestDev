/**
 * The way down, as plain numbers of time: from space over the Middle East, onto Kuwait, to a camera's place
 * behind the player. The Earth (earth.ts, in its own worker) and the game's camera (arrival.ts) both read it
 * by the same clock, so where one fades into the other they show the same place from the same height.
 */
/** the Earth's radius, km */
export const EARTH = 6371;
/** the camera's field of view up and down, degrees: the game's own */
export const FOV = 55;
/** how high the game takes over, km */
export const HANDOVER = 2.6;
/** how long the fall to there takes, and the one from there, s */
export const FALL = 4.8, LAND = 3.8;
export const WAY = FALL + LAND;
/** when the Earth's picture changes for the game's, in the thick of the cloud, s; and when the last of the cloud's gone by */
export const CUT = FALL, CLEAR = FALL + 1.35;
/** the cloud over Kuwait: how high its tops and its feet are, km */
export const TOP = 6.6, BASE = 0.5;
/** how fast the game's camera comes down at first: its height goes by (1 − t)^this */
const EASE = 4;

const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** how far up you wait, km: the whole Earth in the picture, whatever its shape */
export function waitHeight(aspect: number): number {
  const t = Math.min(0.8, 0.94 * aspect) * Math.tan(FOV * Math.PI / 360);
  return EARTH / Math.sin(Math.atan(t)) - EARTH;
}

/** how high the camera is `t` s into the way down, km over where it ends (0 from the end on) */
export function heightAt(t: number, from: number): number {
  if (t <= 0) return from;
  if (t < FALL) {
    // (by its logarithm: as fast to the eye all the way; gently away, and at the handover as fast as what follows)
    const all = Math.log(from / HANDOVER), s = t / FALL, end = (EASE / LAND) * FALL / all;
    return from * Math.exp(-all * ((3 - end) * s * s + (end - 2) * s * s * s));
  }
  return HANDOVER * (1 - clamp((t - FALL) / LAND)) ** EASE;
}

export interface Look { lon: number; lat: number; /** km */ height: number; /** how far the picture's middle is moved, in heights of it: the Earth beside the title */ x: number; y: number }

/** what's under the camera while it waits (`waited` s) and falls (`t` s in; 0: not yet) onto (lon, lat) */
export function lookAt(waited: number, t: number, aspect: number, lon: number, lat: number): Look {
  // (it turns slowly towards the Gulf, the slower the longer it takes, and never stands quite still)
  const near = 1 - Math.exp(-waited / 14), sway = Math.sin(waited * 0.11) * 2.6;
  const from = { lon: 30 + (lon - 6 - 30) * near + sway, lat: 17 + 5 * near }, k = smooth(0, FALL * 0.44, t), aside = 1 - smooth(0, FALL * 0.5, t);
  return {
    lon: from.lon + (lon - from.lon) * k, lat: from.lat + (lat - from.lat) * k, height: heightAt(t, waitHeight(aspect)),
    x: (aspect > 1.15 ? 0.2 * Math.min(1, aspect - 0.9) : 0) * aside, y: (aspect > 1.15 ? 0 : 0.07) * aside,
  };
}

/** how much of the cloud over Kuwait is there yet, 0 … 1: it gathers as you come near (the Earth's own clouds are gone by then) */
export const cloudAt = (t: number, height: number): number => (t <= 0 ? 0 : clamp((Math.log(150) - Math.log(height)) / (Math.log(150) - Math.log(38))) * (1 - smooth(CLEAR - 0.35, CLEAR, t)));
/** and how surely nothing's to be seen through it, 0 … 1: all white round `CUT` */
export const veilAt = (t: number): number => smooth(CUT - 0.42, CUT - 0.16, t) * (1 - smooth(CUT + 0.16, CUT + 1, t));

/** where the game's camera is round what it ends up looking at: how far off (m, on top of its own), how far up from level (radians), how much it's turned from north to its own way, and how much it's its own place already */
export function landing(t: number, own: number): { off: number; up: number; turned: number; there: number } {
  const s = clamp((t - FALL) / LAND);
  // (a little before it takes over it's a little higher, on the same curve)
  return { off: HANDOVER * (1 - Math.min(1, (t - FALL) / LAND)) ** EASE * 1000, up: Math.PI / 2 + (own - Math.PI / 2) * smooth(0.18, 0.95, s), turned: smooth(0.12, 0.9, s), there: smooth(0.6, 1, s) };
}
