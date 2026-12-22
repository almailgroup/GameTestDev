import * as THREE from "three";

/**
 * What cloth is like close to: threads over and under one another, some thicker than the next, a
 * soft surface that light lies fuller on, a fuzz that catches it at the edges, and hardly any mirror.
 * One small picture of a plain weave serves every cloth, drawn at its own size and strength.
 */

export interface Fabric {
  /** how much the threads stand up, 0 (none: skin, leather, glass) … 1 */
  thread: number;
  /** from one thread to the next, mm (a shirt's own are finer than any screen shows) */
  pitch: number;
  /** how uneven the yarn is: threads lighter and darker than the rest */
  uneven: number;
  /** how much fuller light from the side lies on it, and how much of a fuzz it has at the edges */
  soft: number;
  fuzz: number;
  /** how much of the sun comes through it from behind, where it hangs clear of the body */
  thin: number;
}

export const FABRICS = {
  /** not cloth */
  none: { thread: 0, pitch: 1, uneven: 0, soft: 0, fuzz: 0, thin: 0 },
  /** a summer dishdasha: crisp, close, a little see-through */
  poplin: { thread: 0.55, pitch: 0.45, uneven: 1.4, soft: 0.2, fuzz: 0.12, thin: 0.1 },
  /** a ghutra's, a scarf's */
  voile: { thread: 0.5, pitch: 0.42, uneven: 0.8, soft: 0.25, fuzz: 0.16, thin: 0.1 },
  cotton: { thread: 0.45, pitch: 0.45, uneven: 0.7, soft: 0.2, fuzz: 0.14, thin: 0.05 },
  /** trousers and jeans */
  twill: { thread: 0.6, pitch: 0.6, uneven: 1, soft: 0.15, fuzz: 0.12, thin: 0 },
  /** abayas, sarees, dresses */
  crepe: { thread: 0.35, pitch: 0.4, uneven: 0.45, soft: 0.2, fuzz: 0.16, thin: 0.03 },
  /** winter dishdashas, suits, sweaters */
  wool: { thread: 0.65, pitch: 0.65, uneven: 1, soft: 0.3, fuzz: 0.3, thin: 0 },
} as const satisfies Record<string, Fabric>;
export type FabricName = keyof typeof FABRICS;

const SIZE = 256;
/** how many threads the picture is across */
export const THREADS = 64;

/**
 * The weave: x and y of its surface's normal, how light it is, and (to be drawn far larger than the
 * rest) the streaks uneven yarn leaves along and across. It repeats without a seam.
 */
export function weaveTile(): Uint8Array {
  let h = 0x2f6e2b1;
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^= h >>> 15) >>> 0) / 2 ** 32; };
  const px = SIZE / THREADS, at = (v: number) => ((v % SIZE) + SIZE) % SIZE;
  // each thread's thickness, and how it wanders
  const thread = () => Array.from({ length: THREADS }, () => ({ wide: 0.8 + 0.4 * rnd(), sway: (rnd() - 0.5) * 0.5, phase: rnd() * Math.PI * 2 }));
  const warp = thread(), weft = thread();
  const high = new Float32Array(SIZE * SIZE);
  const strand = (t: (typeof warp)[number], i: number, across: number, along: number, over: number) => {
    const mid = (i + 0.5) * px + t.sway * Math.sin((along / SIZE) * Math.PI * 2 + t.phase);
    const d = (across - mid) / (px * 0.5 * t.wide), round = Math.sqrt(Math.max(0, 1 - d * d));
    return round * (0.62 + 0.38 * over);
  };
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    let best = 0;
    for (let k = -1; k <= 1; k++) {
      const i = Math.floor(x / px) + k, j = Math.floor(y / px) + k, wi = (i + THREADS) % THREADS, wj = (j + THREADS) % THREADS;
      // (over one, under the next)
      const over = Math.cos(((y + 0.5) / px - 0.5) * Math.PI) * (wi % 2 ? -1 : 1), under = -Math.cos(((x + 0.5) / px - 0.5) * Math.PI) * (wj % 2 ? -1 : 1);
      best = Math.max(best, strand(warp[wi]!, i, x + 0.5, y, over), strand(weft[wj]!, j, y + 0.5, x, under));
    }
    high[y * SIZE + x] = best;
  }
  // the streaks: threads thicker for a stretch, both ways
  const streaks = new Float32Array(SIZE * SIZE);
  for (let n = 0; n < 520; n++) {
    const down = rnd() < 0.5, x0 = Math.floor(rnd() * SIZE), y0 = Math.floor(rnd() * SIZE), long = 10 + rnd() * rnd() * 90, by = (rnd() - 0.5) * 2;
    for (let i = 0; i < long; i++) {
      const v = by * Math.sin((Math.PI * i) / long);
      const k = down ? at(y0 + i) * SIZE + x0 : y0 * SIZE + at(x0 + i);
      streaks[k] = streaks[k]! + v;
    }
  }
  // (less what a few threads round it come to: a thick one next to a thin one would show as a grid from where no
  // thread can be told from the next)
  const flat = new Float32Array(high), wide = Math.round(px * 2);
  for (const down of [false, true]) {
    const from = flat.slice();
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      let sum = 0;
      for (let k = -wide; k <= wide; k++) sum += (k === -wide || k === wide ? 0.5 : 1) * from[down ? at(y + k) * SIZE + x : y * SIZE + at(x + k)]!;
      flat[y * SIZE + x] = sum / (2 * wide);
    }
  }
  for (let k = 0; k < high.length; k++) high[k] = high[k]! - flat[k]!;
  const out = new Uint8Array(SIZE * SIZE * 4);
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const k = y * SIZE + x, g = (a: number, b: number) => high[at(b) * SIZE + at(a)]!;
    const sx = (g(x - 1, y) - g(x + 1, y)) * 0.8, sy = (g(x, y - 1) - g(x, y + 1)) * 0.8, l = Math.hypot(sx, sy, 1);
    out[k * 4] = byte((sx / l) * 0.5 + 0.5);
    out[k * 4 + 1] = byte((sy / l) * 0.5 + 0.5);
    out[k * 4 + 2] = byte(0.5 + high[k]! * 0.5);
    out[k * 4 + 3] = byte(0.5 + streaks[k]! * 0.22);
  }
  return out;
}

let tile: THREE.DataTexture | undefined;
/** the weave as a texture: one for everybody, blurring to nothing (by its mipmaps) before it could shimmer */
export function weaveTexture(): THREE.DataTexture {
  if (!tile) {
    tile = new THREE.DataTexture(weaveTile(), SIZE, SIZE, THREE.RGBAFormat);
    tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
    tile.magFilter = THREE.LinearFilter;
    tile.minFilter = THREE.LinearMipmapLinearFilter;
    tile.generateMipmaps = true;
    tile.anisotropy = 2;
    tile.needsUpdate = true;
  }
  return tile;
}
