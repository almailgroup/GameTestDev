/**
 * The sea's waves as the water's shader moves its surface (water.ts), worked out here for the few
 * things that float on it: how far over the still water a point of the surface is now.
 */

/** each wave: direction x, z, steepness 0-1, wavelength in metres (the "ShoreLine" Tropical preset) */
export const WAVES: readonly (readonly [number, number, number, number])[] = [[1, 0, 0.2, 12], [0.6, 0.8, 0.15, 7], [-0.4, 0.9, 0.1, 4], [0.9, -0.3, 0.08, 2.5]];

const TOTAL = WAVES.reduce((s, w) => s + w[2], 0), NORM = TOTAL > 1 ? 1 / TOTAL : 1;
/** the same, ready to add up: direction, wave number, speed, height */
const READY = WAVES.map(([x, z, q, l]) => { const d = Math.hypot(x, z), k = 6.28318 / l; return { x: x / d, z: z / d, k, c: Math.sqrt(9.8 / k), a: (q * NORM) / k }; });

/** how much of the waves there is over water this deep, m (they calm down in the shallows) */
export const shoaled = (depth: number): number => { const d = Math.min(1, Math.max(0, depth / 2)); return d * d * (3 - 2 * d); };

/** How far the surface is over the still water at (x, z) at `time` (the shader's), with `k` of the waves there (0 … 1). */
export function waveAt(x: number, z: number, time: number, k = 1): number {
  if (k <= 0) return 0;
  // (the waves move the surface sideways as well: what's over this spot started a little to one side)
  let ox = 0, oz = 0, y = 0;
  for (let i = 0; i < READY.length; i++) {
    const w = READY[i]!, s = Math.cos(w.k * (w.x * x + w.z * z - w.c * time)) * w.a * k;
    ox += w.x * s;
    oz += w.z * s;
  }
  for (let i = 0; i < READY.length; i++) {
    const w = READY[i]!;
    y += w.a * k * Math.sin(w.k * (w.x * (x - ox) + w.z * (z - oz) - w.c * time));
  }
  return y;
}
