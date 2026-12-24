import * as THREE from "three";
import { weaveTile } from "./fabric";

/**
 * What skin and short hair are like close to: a mesh of fine lines with pores where they meet, and
 * hairs one by one. Small pictures that repeat, laid over everybody's face and hands at their own
 * size, since the shared pictures' texels are a millimetre wide. With the cloth's weave (fabric.ts)
 * they are the four layers of one texture.
 */

const SIZE = 256;
/** how wide a layer is on the body, m (long hair's: how long, too) */
export const PORES = 0.028, HAIRS = 0.042, STRANDS = [0.021, 0.16] as const;

const random = (h: number) => () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^= h >>> 15) >>> 0) / 2 ** 32; };
const at = (v: number) => ((v % SIZE) + SIZE) % SIZE;
const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);

/** heights as a normal's x and y, into the first two bytes of each texel */
function lean(high: Float32Array, by: number, out: Uint8Array): void {
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const g = (a: number, b: number) => high[at(b) * SIZE + at(a)]!;
    const sx = (g(x - 1, y) - g(x + 1, y)) * by, sy = (g(x, y - 1) - g(x, y + 1)) * by, l = Math.hypot(sx, sy, 1), k = (y * SIZE + x) * 4;
    out[k] = byte((sx / l) * 0.5 + 0.5);
    out[k + 1] = byte((sy / l) * 0.5 + 0.5);
  }
}

/** Skin: x and y of its normal, how high it is (pores and lines are dark), and blotches a few millimetres wide. */
export function poreTile(): Uint8Array {
  const rnd = random(0x51c3ab7), CELLS = 26, px = SIZE / CELLS;
  const spot = Array.from({ length: CELLS * CELLS }, () => ({ x: rnd(), y: rnd(), h: rnd(), pore: rnd() < 0.3 ? 0.6 + 0.8 * rnd() : 0 }));
  const high = new Float32Array(SIZE * SIZE), out = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const cx = Math.floor(x / px), cy = Math.floor(y / px);
    let one = 9, two = 9, h = 0, pit = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const s = spot[((cy + j + CELLS) % CELLS) * CELLS + ((cx + i + CELLS) % CELLS)]!;
      const dx = cx + i + s.x - x / px, dy = cy + j + s.y - y / px, d = Math.hypot(dx, dy);
      if (d < one) { two = one; one = d; h = s.h; } else if (d < two) two = d;
      if (s.pore) pit = Math.max(pit, s.pore * Math.exp(-((d / 0.3) ** 2)));
    }
    // (a line where two cells meet, each a little higher or lower than the next)
    high[y * SIZE + x] = Math.min(1, (two - one) * 2.4) * 0.55 + h * 0.25 - pit * 0.8;
  }
  lean(high, 0.55, out);
  // blotches: a few soft waves that repeat
  const waves = Array.from({ length: 14 }, () => ({ u: Math.round((rnd() - 0.5) * 12), v: Math.round((rnd() - 0.5) * 12), p: rnd() * 6.283 }));
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const k = y * SIZE + x;
    let sum = 0;
    for (const w of waves) sum += Math.sin(((w.u * x + w.v * y) / SIZE) * 6.283 + w.p);
    out[k * 4 + 2] = byte(0.55 + high[k]! * 0.4);
    out[k * 4 + 3] = byte(0.5 + sum * 0.055);
  }
  return out;
}

/**
 * Short hair, growing down the picture: x and y of its normal, which hairs show first (where a share d
 * of the skin is covered they are those over 1 - d), and how light each is.
 */
export function hairTile(): Uint8Array {
  const rnd = random(0x1d872b4), n = SIZE * SIZE;
  const rank = new Float32Array(n), high = new Float32Array(n), tone = new Float32Array(n).fill(0.35), out = new Uint8Array(n * 4);
  for (let k = 0; k < n; k++) rank[k] = rnd() * 0.02;
  const HAIRS_ = 950;
  for (let i = 0; i < HAIRS_; i++) {
    // (the first to be drawn lie deepest)
    const first = (i + 1) / HAIRS_, long = 34 + rnd() * 60, wide = 0.75 + rnd() * 0.6, light = rnd();
    const lean_ = (rnd() + rnd() - 1) * 0.42, curl = (rnd() - 0.5) * 0.012;
    let x = rnd() * SIZE, y = rnd() * SIZE, turn = lean_;
    for (let s = 0; s < long; s += 0.5) {
      const w = wide * Math.min(1, 0.45 + s * 0.15) * Math.min(1, ((long - s) / long) * 2.2 + 0.15);
      for (let d = -2; d <= 2; d++) {
        const X = Math.round(x) + d, off = Math.abs(X - x) / w;
        if (off >= 1) continue;
        const k = at(Math.floor(y)) * SIZE + at(X), round = Math.sqrt(1 - off * off), v = first * (0.55 + 0.45 * round);
        if (v < rank[k]!) continue;
        rank[k] = v;
        high[k] = 0.3 + 0.5 * first + round * 0.5;
        tone[k] = 0.25 + 0.55 * light + 0.2 * round;
      }
      turn += curl;
      x += Math.sin(turn) * 0.5; y += Math.cos(turn) * 0.5;
    }
  }
  lean(high, 0.9, out);
  // (as even a spread as there can be, so that a share d of it is over 1 - d)
  const order = Array.from(rank.keys()).sort((a, b) => rank[a]! - rank[b]!);
  order.forEach((k, i) => { out[k * 4 + 2] = byte(i / n); out[k * 4 + 3] = byte(tone[k]!); });
  return out;
}

/**
 * Longer hair, running down the picture without an end: x and y of its normal, which strands show first
 * (as above), and how light each is. A strand's rank changes along it, so where hair thins out its
 * strands end one by one.
 */
export function strandTile(): Uint8Array {
  const rnd = random(0x6b43a91), n = SIZE * SIZE;
  const rank = new Float32Array(n), high = new Float32Array(n), tone = new Float32Array(n), out = new Uint8Array(n * 4);
  const MANY = 210;
  // (they lie together in bunches, a bunch lighter or darker than the next)
  const bunch = Array.from({ length: 14 }, () => ({ x: rnd() * SIZE, tone: rnd() - 0.5, lean: (rnd() - 0.5) * 6 }));
  for (let i = 0; i < MANY; i++) {
    const first = (i + 1) / MANY, wide = 1.0 + rnd() * 1.1, light = rnd(), x0 = rnd() * SIZE;
    const b = bunch.reduce((a, c) => (Math.abs(((c.x - x0 + SIZE * 1.5) % SIZE) - SIZE / 2) < Math.abs(((a.x - x0 + SIZE * 1.5) % SIZE) - SIZE / 2) ? c : a));
    const p1 = rnd() * 6.283, p2 = rnd() * 6.283, p3 = rnd() * 6.283, a1 = 1.2 + rnd() * 2.2, a2 = 0.5 + rnd() * 0.8;
    for (let y = 0; y < SIZE; y++) {
      const w = (y / SIZE) * 6.283, x = x0 + b.lean * Math.sin(w + b.tone * 9) + a1 * Math.sin(w + p1) + a2 * Math.sin(w * 2 + p2);
      const f = first * (0.80 + 0.20 * Math.sin(w * (1 + (i % 3)) + p3));
      for (let d = -2; d <= 2; d++) {
        const X = Math.round(x) + d, off = Math.abs(X - x) / wide;
        if (off >= 1) continue;
        const k = y * SIZE + at(X), round = Math.sqrt(1 - off * off), v = f * (0.6 + 0.4 * round);
        if (v < rank[k]!) continue;
        rank[k] = v;
        high[k] = 0.4 * first + round * 0.7;
        tone[k] = 0.16 + 0.42 * light + 0.26 * round + 0.30 * b.tone;
      }
    }
  }
  lean(high, 0.9, out);
  const order = Array.from(rank.keys()).sort((a, b) => rank[a]! - rank[b]!);
  order.forEach((k, i) => { out[k * 4 + 2] = byte(i / n); out[k * 4 + 3] = byte(tone[k]!); });
  return out;
}

export const LAYER = { weave: 0, pores: 1, hairs: 2, strands: 3 } as const;
let layers: THREE.DataArrayTexture | undefined;
/** the weave, the skin, the hairs and the strands: one texture for everybody, blurring to nothing (by its mipmaps) before it could shimmer */
export function closeUp(): THREE.DataArrayTexture {
  if (!layers) {
    const all = new Uint8Array(SIZE * SIZE * 4 * 4);
    [weaveTile(), poreTile(), hairTile(), strandTile()].forEach((t, i) => all.set(t, i * SIZE * SIZE * 4));
    layers = new THREE.DataArrayTexture(all, SIZE, SIZE, 4);
    layers.format = THREE.RGBAFormat;
    layers.wrapS = layers.wrapT = THREE.RepeatWrapping;
    layers.magFilter = THREE.LinearFilter;
    layers.minFilter = THREE.LinearMipmapLinearFilter;
    layers.generateMipmaps = true;
    layers.anisotropy = 2;
    layers.needsUpdate = true;
  }
  return layers;
}
