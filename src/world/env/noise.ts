import * as THREE from "three";

/** a repeatable hash of three whole numbers, 0 … 1 */
function hash3(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Perlin noise that repeats every `period` cells, about −1 … 1. */
function perlin(x: number, y: number, z: number, period: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = fade(xf), v = fade(yf), w = fade(zf);
  let sum = 0;
  for (let c = 0; c < 8; c++) {
    const dx = c & 1, dy = (c >> 1) & 1, dz = (c >> 2) & 1;
    const px = (((xi + dx) % period) + period) % period, py = (((yi + dy) % period) + period) % period, pz = (((zi + dz) % period) + period) % period;
    // a gradient from 12 edge directions
    const g = Math.floor(hash3(px, py, pz, seed) * 12);
    const gx = g < 8 ? (g & 1 ? -1 : 1) : 0, gy = g < 4 ? (g & 2 ? -1 : 1) : g < 8 ? 0 : (g & 1 ? -1 : 1), gz = g < 4 ? 0 : (g & 2 ? -1 : 1);
    const d = gx * (xf - dx) + gy * (yf - dy) + gz * (zf - dz);
    sum += d * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
  }
  return sum;
}

/** Cell (Worley) noise's feature points, one per cell of an n³ grid. */
function cellPoints(n: number, seed: number): Float32Array {
  const p = new Float32Array(n * n * n * 3);
  for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    p[i++] = x + hash3(x, y, z, seed); p[i++] = y + hash3(x, y, z, seed + 1); p[i++] = z + hash3(x, y, z, seed + 2);
  }
  return p;
}

/** 1 at a feature point, falling to 0 a cell away; repeats every n cells. */
function worley(pts: Float32Array, n: number, x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let best = 9;
  for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const cx = xi + dx, cy = yi + dy, cz = zi + dz;
    const wx = ((cx % n) + n) % n, wy = ((cy % n) + n) % n, wz = ((cz % n) + n) % n;
    const i = ((wz * n + wy) * n + wx) * 3;
    const ex = pts[i]! + (cx - wx) - x, ey = pts[i + 1]! + (cy - wy) - y, ez = pts[i + 2]! + (cz - wz) - z;
    const d = ex * ex + ey * ey + ez * ez;
    if (d < best) best = d;
  }
  return 1 - Math.min(1, Math.sqrt(best));
}

/**
 * The clouds' shape, as a block of noise that repeats in every direction:
 * R: billows (Perlin noise swollen with cell noise: "Perlin-Worley"), G: finer cells, to fray edges.
 */
export function makeCloudNoise(size = 48): THREE.Data3DTexture {
  const data = new Uint8Array(size * size * size * 4);
  const a = cellPoints(4, 11), b = cellPoints(8, 23), c = cellPoints(10, 37), d = cellPoints(20, 41);
  for (let z = 0, i = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    const u = x / size, v = y / size, w = z / size;
    const p = 0.5 + 0.5 * (perlin(u * 4, v * 4, w * 4, 4, 5) + 0.5 * perlin(u * 8, v * 8, w * 8, 8, 6) + 0.25 * perlin(u * 16, v * 16, w * 16, 16, 7)) / 1.1;
    const wl = 0.65 * worley(a, 4, u * 4, v * 4, w * 4) + 0.35 * worley(b, 8, u * 8, v * 8, w * 8);
    // the Perlin noise, lifted so its floor is the cells' shape
    const pw = Math.max(0, Math.min(1, (p - (wl - 1) * 0.6) / (1 - (wl - 1) * 0.6) * 0.5 + wl * 0.6));
    const fine = 0.6 * worley(c, 10, u * 10, v * 10, w * 10) + 0.4 * worley(d, 20, u * 20, v * 20, w * 20);
    data[i] = Math.round(pw * 255);
    data[i + 1] = Math.round(fine * 255);
    data[i + 2] = Math.round(p * 255);
    data[i + 3] = 255;
  }
  const t = new THREE.Data3DTexture(data, size, size, size);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** how far round each point (in texels, each way) the weather map's B and A give the most of its R: the clouds' rays step over clear sky by them (Clouds.ts) */
export const NEARBY = [40, 104] as const;

/** the greatest value within `r` each way (a square) of what's already the greatest within `had`, on a map that repeats */
function mostWithin(v: Uint8Array<ArrayBuffer>, size: number, r: number, had: number): Uint8Array<ArrayBuffer> {
  for (let k = had; k < r;) {
    // (three squares side by side make one three times as wide)
    const d = Math.min(2 * k + 1, r - k);
    for (const [step, across] of [[1, size], [size, 1]] as const) {
      const out = new Uint8Array(v.length), at = (line: number, i: number) => v[line * across + (((i % size) + size) % size) * step]!;
      for (let line = 0; line < size; line++) for (let i = 0; i < size; i++) out[line * across + i * step] = Math.max(at(line, i - d), at(line, i), at(line, i + d));
      v = out;
    }
    k += d;
  }
  return v;
}

/**
 * Where the clouds are: a map that repeats, R: broad soft patches (the more of the map counts as
 * cloud, the more sky is covered), G: long streaks (for dust blowing over roads), B and A: the most
 * R there is anywhere near (`NEARBY`).
 */
export function makeWeatherMap(size = 256): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  let lo = 9, hi = -9;
  const v = new Float32Array(size * size);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const u = x / size, w = y / size;
    let s = 0, amp = 1, f = 3;
    for (let o = 0; o < 5; o++, amp *= 0.5, f *= 2) s += amp * perlin(u * f, w * f, o * 3.7, f, 50 + o);
    v[i] = s;
    lo = Math.min(lo, s); hi = Math.max(hi, s);
  }
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const u = x / size, w = y / size;
    const streak = 0.5 + 0.5 * (perlin(u * 4, w * 48, 0.5, 48, 71) * 0.6 + perlin(u * 8, w * 96, 1.5, 96, 72) * 0.4) / 0.7;
    data[i * 4] = Math.round(((v[i]! - lo) / (hi - lo)) * 255);
    data[i * 4 + 1] = Math.round(Math.max(0, Math.min(1, streak)) * 255);
  }
  let most = new Uint8Array(size * size).map((_, i) => data[i * 4]!), had = 0;
  NEARBY.forEach((far, k) => { const r = Math.round(far * size / 256); most = mostWithin(most, size, r, had); had = r; for (let i = 0; i < most.length; i++) data[i * 4 + 2 + k] = most[i]!; });
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
