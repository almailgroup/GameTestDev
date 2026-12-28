/**
 * What a desert camp is made of, painted in code: tent canvas, goat hair, Sadu bands, carpets, cushion covers, floor
 * mats, corrugated iron, cabin panels, shade net and chain-link. Sixteen square pictures, each of them repeating both ways,
 * that one material reads as one texture (cloth.ts). A texel of a woven one is about a thread, so its patterns
 * are stepped as a loom steps them.
 *
 * Red, green, blue: its colour (sRGB; the neutral ones take a tint). Alpha: how high it stands (128: flat), for the light
 * to catch; in the chain-link, how much of it is wire.
 *
 * Pure: no three.js, no canvas.
 */
export const SIDE = 256;
export const WEAVE = {
  canvas: 0, hair: 1, saduA: 2, saduB: 3, persian: 4, stripes: 5, kilim: 6, cushion: 7, velvet: 8, pile: 9, mat: 10, tin: 11, panel: 12, band: 13, link: 14, net: 15,
} as const;
export type Weave = keyof typeof WEAVE;
export const WEAVES = 16;

type RGB = readonly [number, number, number];
const BLACK: RGB = [34, 27, 25], RED: RGB = [150, 32, 30], DEEP: RGB = [104, 20, 26], CREAM: RGB = [232, 220, 192], ORANGE: RGB = [196, 96, 34], GREEN: RGB = [38, 78, 56], NAVY: RGB = [34, 44, 78], GOLD: RGB = [198, 156, 78], BROWN: RGB = [92, 62, 44], PLUM: RGB = [84, 36, 74];

/** a number of its own for a whole-numbered spot, 0 … 1 */
const hash = (x: number, y: number, s = 0): number => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** soft noise that repeats every `n` cells over the picture */
function soft(x: number, y: number, n: number, s: number): number {
  const u = x / SIDE * n, v = y / SIDE * n, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), m = (k: number) => ((k % n) + n) % n;
  const h = (p: number, q: number) => hash(m(p), m(q), s);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}
/** how far along a wave that goes there and back every `n`: 0 … 1 … 0 */
const zig = (x: number, n: number): number => 1 - Math.abs(((x % n) + n) % n / n * 2 - 1);
const wire = (d: number, w: number): number => Math.max(0, 1 - Math.abs(d) / w);

type Paint = (x: number, y: number, out: Float32Array) => void;
const put = (o: Float32Array, c: RGB, k = 1, h = 128): void => { o[0] = c[0] * k; o[1] = c[1] * k; o[2] = c[2] * k; o[3] = h; };

/** the threads of a loom: the weft over, the warp under, a little of each thread's own shade */
function threads(o: Float32Array, x: number, y: number, deep: number, s: number): void {
  const k = 1 - deep * ((x + y) & 1) - deep * 0.7 * (hash(x >> 1, y, s) - 0.5);
  o[0] = o[0]! * k; o[1] = o[1]! * k; o[2] = o[2]! * k; o[3] = o[3]! + (((x + y) & 1) ? -14 : 14);
}

/** Sadu rows, by which of 64 cells across the band (`v`) and along it (`u`) a thread's in */
function sadu(u: number, v: number, kind: 0 | 1): RGB {
  const e = Math.min(v, 63 - v);
  // (the same edges either side: plain stripes, then a row of teeth)
  if (e < 2) return BLACK;
  if (e < 4) return RED;
  if (e < 5) return CREAM;
  if (e < 6) return BLACK;
  if (e < 11) return zig(u, 8) * 5 > e - 6 ? (kind ? CREAM : ORANGE) : BLACK;
  if (e < 12) return kind ? RED : CREAM;
  if (e < 14) return kind ? BLACK : RED;
  if (e < 15) return BLACK;
  const m = Math.abs(v - 31.5), t = (u + 0.5) % 32 - 16;
  if (kind === 0) {
    // the tree: diamonds in diamonds, a comb of teeth between them
    const d = Math.abs(t) + m;
    if (d < 3) return RED;
    if (d < 6) return CREAM;
    if (d < 9) return BLACK;
    if (d < 12) return RED;
    if (d < 14.5) return CREAM;
    if (Math.abs(t) > 12.5 && m < 12) return (Math.floor(m / 2) & 1) ? CREAM : BLACK;
    return m > 14 && (u & 3) < 2 ? ORANGE : DEEP;
  }
  // the teeth: triangles point to point, small crosses down the middle
  const w = zig(u + 8, 16) * 13;
  if (m > 3.5 && m - 3.5 < w - 5) return RED;
  if (m > 3.5 && m - 3.5 < w) return CREAM;
  if (m <= 3) { const q = u % 8; return q > 1 && q < 6 && (m < 1 || (q > 2 && q < 5)) ? CREAM : BLACK; }
  return m <= 3.5 ? RED : BLACK;
}

/** a town carpet, all of it in one picture: a border of rosettes, a field of small flowers, a stepped medallion and its corners */
function persian(x: number, y: number): RGB {
  const ex = Math.min(x, 255 - x), ey = Math.min(y, 255 - y), e = Math.min(ex, ey);
  if (e < 5) return CREAM;
  if (e < 8) return NAVY;
  if (e < 12) return (x + y >> 2) & 1 ? GOLD : DEEP;
  if (e < 36) {
    const along = ex < ey ? y : x, a = ((along - 12) % 29) - 14.5, b = e - 24, r = Math.hypot(a, b), p = Math.atan2(b, a);
    if (r < 2.5) return GOLD;
    if (r < 8 + 1.8 * Math.cos(p * 8)) return r < 5 ? RED : CREAM;
    if (Math.abs(b - 6 * Math.sin((along - 12) / 29 * Math.PI * 2)) < 1.2) return GOLD;
    return NAVY;
  }
  if (e < 40) return (x + y >> 2) & 1 ? GOLD : DEEP;
  if (e < 43) return CREAM;
  const cx = Math.abs(x - 127.5), cy = Math.abs(y - 127.5), d = Math.floor(cx / 3) * 3 / 62 + Math.floor(cy / 3) * 3 / 44, k = (84 - cx) / 34 + (84 - cy) / 34;
  if (d < 0.22) return GOLD;
  if (d < 0.34) return NAVY;
  if (d < 0.62) return hash(x >> 2, y >> 2, 5) < 0.14 ? GOLD : RED;
  if (d < 0.7) return CREAM;
  if (d < 0.94) return (Math.floor(cx / 3) + Math.floor(cy / 3)) % 4 === 0 ? CREAM : NAVY;
  if (d < 1) return GOLD;
  if (k < 0.9) return k > 0.78 ? GOLD : NAVY;
  const fx = x % 21 - 10, fy = (y + (Math.floor(x / 21) & 1) * 10) % 21 - 10, f = Math.hypot(fx, fy);
  if (f < 1.6) return GOLD;
  if (f < 3.8) return Math.abs(fx) < 1 || Math.abs(fy) < 1 ? CREAM : ORANGE;
  if (Math.abs(fx) < 0.8 && fy > 0 && fy < 9) return GREEN;
  return DEEP;
}

/** a flat-woven rug in stripes the length of it, some plain, some patterned */
const RUNS: readonly [number, RGB, number][] = [[8, BLACK, 0], [14, RED, 0], [3, CREAM, 0], [20, PLUM, 1], [3, CREAM, 0], [16, RED, 0], [6, ORANGE, 0], [6, BLACK, 0], [24, DEEP, 2], [6, BLACK, 0], [6, GREEN, 0], [16, RED, 0]];
function stripes(x: number, y: number): RGB {
  let q = y & 127;
  for (const [w, c, how] of RUNS) {
    if (q < w) {
      if (how === 1) return Math.abs(q - w / 2 + 0.5) < zig(x, 16) * 9 - 1 ? (Math.abs(q - w / 2 + 0.5) < zig(x, 16) * 9 - 5 ? RED : CREAM) : c;
      if (how === 2) { const d = Math.abs((x % 32) - 15.5) * 0.75 + Math.abs(q - w / 2 + 0.5); return d < 3 ? CREAM : d < 6 ? BLACK : d < 9 ? ORANGE : d < 11 ? CREAM : c; }
      return c;
    }
    q -= w;
  }
  return BLACK;
}

/** stepped hexagons, combs and hooks in cream on black and red: the covers of floor cushions, and (`big`) rugs to match */
function kilim(x: number, y: number, n: number): RGB {
  const cell = 256 / n, i = Math.floor(x / cell), j = Math.floor(y / cell), c = 32, u = Math.floor((x % cell) / cell * c), v = Math.floor((y % cell) / cell * c), a = Math.abs(u - 15.5), b = Math.abs(v - 15.5), odd = (i + j) & 1;
  if (a > 14.5 || b > 14.5) return CREAM;
  if (a > 13.5 || b > 13.5) return BLACK;
  const ground = odd ? DEEP : BLACK, d = Math.max(a, (a + b) * 0.75);
  if (d < 2) return odd ? CREAM : RED;
  if (d < 4) return CREAM;
  if (d < 6) return odd ? BLACK : DEEP;
  if (d < 7.5) return CREAM;
  if (d < 9) return ground;
  // (combs in the corners)
  if (a + b > 19 && b > 8) return u % 3 === 0 || a + b < 20.5 ? CREAM : ground;
  return a + b > 17 && a > 11 ? RED : ground;
}

const PAINT: Record<Weave, Paint> = {
  canvas(x, y, o) {
    // a cloth's width across the picture: two rows of stitching down its seam, the rest plain, washed and creased
    const n = soft(x, y, 4, 1) * 0.5 + soft(x, y, 9, 2) * 0.3 + soft(x, y, 23, 3) * 0.2, s = Math.min(x, 255 - x), c = soft(x * 0.5 + y, y - x * 0.5, 16, 4);
    const k = (0.88 + 0.12 * n) * (s < 1 ? 0.8 : s < 6 ? 0.955 : 1) * (s === 4 && y % 5 < 3 ? 0.88 : 1);
    put(o, [250, 247, 240], k, 108 + 50 * n + 26 * c + (s < 6 ? 16 : 0));
    threads(o, x, y, 0.035, 1);
  },
  hair(x, y, o) {
    // strips of black goat hair, thin brown and white lines where they're sewn together
    const q = y % 64, w = 0.75 + 0.5 * soft(x, y, 32, 6) + 0.25 * (hash(x >> 3, y, 7) - 0.5);
    put(o, q < 2 ? CREAM : q < 5 ? BROWN : q === 34 || q === 38 ? [128, 104, 80] : BLACK, q < 5 ? 0.9 * w : w * 1.15, 128 + (q < 5 ? 14 : 0) + 18 * soft(x, y, 16, 8));
    threads(o, x, y, 0.14, 2);
  },
  saduA(x, y, o) { put(o, sadu(x >> 2, y >> 2, 0)); threads(o, x, y, 0.1, 3); },
  saduB(x, y, o) { put(o, sadu(x >> 2, y >> 2, 1)); threads(o, x, y, 0.1, 4); },
  persian(x, y, o) { put(o, persian(x, y), 0.93 + 0.14 * soft(x, y, 7, 9)); threads(o, x, y, 0.07, 5); },
  stripes(x, y, o) { put(o, stripes(x, y), 0.92 + 0.16 * soft(x, y, 11, 10)); threads(o, x, y, 0.1, 6); },
  kilim(x, y, o) {
    const e = Math.min(y, 255 - y);
    put(o, e < 6 ? BLACK : e < 9 ? CREAM : e < 22 ? (zig(x, 16) * 12 > e - 9 ? RED : BLACK) : e < 25 ? CREAM : kilim(x, Math.floor((y - 25) * 256 / 206), 4), 0.95 + 0.1 * soft(x, y, 9, 11));
    threads(o, x, y, 0.09, 7);
  },
  cushion(x, y, o) { put(o, kilim(x, y, 2), 0.95 + 0.1 * soft(x, y, 5, 12), 118 + 26 * soft(x, y, 6, 13)); threads(o, x, y, 0.07, 8); },
  velvet(x, y, o) {
    const u = x % 64 - 31.5, v = y % 64 - 31.5, d = Math.abs(u) + Math.abs(v), f = Math.hypot(u, v), g = Math.abs(d - 27) < 1.6 || (f < 12 && f > 8.4 + 2.4 * Math.cos(Math.atan2(v, u) * 6)) || f < 2.5;
    put(o, g ? GOLD : [128, 24, 30], (g ? 0.9 : 0.8 + 0.4 * soft(x, y, 14, 14)), g ? 142 : 112 + 26 * soft(x, y, 14, 14));
    threads(o, x, y, 0.05, 9);
  },
  pile(x, y, o) { const n = 0.8 + 0.12 * soft(x, y, 5, 15) + 0.12 * hash(x, y, 16) + 0.06 * soft(x, y, 40, 17); put(o, [246, 243, 236], n, 90 + 80 * hash(x, y, 16)); },
  mat(x, y, o) {
    // a woven plastic mat: broad stripes with a zigzag between them, its straws lying across
    const q = y & 63, z = Math.abs(q - 32) < 7 ? Math.abs(q - 32 + 5 * (zig(x, 24) - 0.5) * 2) < 2.4 : q < 14 || q > 50;
    const straw = (x >> 1) & 1;
    put(o, z ? [118, 118, 118] : [250, 248, 240], (straw ? 0.9 : 1) * (0.94 + 0.08 * hash(x >> 1, y >> 2, 18)), straw ? 112 : 144);
  },
  tin(x, y, o) {
    // corrugated iron, ten ribs to the picture's width; rust creeping up from the ground and down from the nails
    const a = x / SIDE * Math.PI * 20, up = y / SIDE, n = soft(x, y, 6, 19) * 0.55 + soft(x, y, 17, 20) * 0.3 + soft(x, y, 50, 21) * 0.15, lap = x < 3 ? 0.6 : 1;
    const low = Math.max(0, 1 - up * 3.4), run = Math.max(0, up - 0.62) * 1.3 * soft(x, 0, 28, 22), rust = Math.min(1, Math.max(0, (low * 0.75 + run + n * 0.75 - 0.62) * 4));
    const nail = (Math.abs(y - 36) < 2.5 || Math.abs(y - 226) < 2.5) && x % 51 < 4 ? 0.5 : 1, k = (0.86 + 0.14 * Math.sin(a)) * lap * nail * (0.92 + 0.14 * n);
    put(o, [226 - 74 * rust, 230 - 128 * rust, 232 - 164 * rust], k, 128 + 88 * Math.cos(a));
  },
  panel(x, y, o) {
    const q = x % 32, rib = q < 3 ? 1 : 0, n = soft(x, y, 5, 23), low = Math.max(0, 1 - y / 40);
    put(o, [240, 239, 234], (0.93 + 0.07 * n) * (rib ? 0.84 : 1) * (1 - 0.22 * low * soft(x, y, 13, 24)), rib ? 90 : 128);
  },
  band(x, y, o) {
    // the printed band round the top of a tent's lining: cream, with small stars and steps in blue, black and gold
    const v = y >> 2, u = x >> 2, e = Math.min(v, 63 - v), t = u % 16 - 7.5, m = Math.abs(v - 31.5), d = Math.abs(t) + m * 0.8;
    const c: RGB = e < 3 ? NAVY : e < 5 ? GOLD : e < 7 ? CREAM : e < 13 ? (zig(u, 8) * 6 > e - 7 ? NAVY : CREAM) : e < 15 ? GOLD : e < 16 ? NAVY : d < 2.5 ? RED : d < 5 ? GOLD : d < 7.5 ? NAVY : Math.abs(t) > 6.5 && (v & 1) ? GOLD : CREAM;
    put(o, c, 0.95); threads(o, x, y, 0.05, 10);
  },
  link(x, y, o) {
    // four diamonds of wire each way
    const a = ((x + y) % 64 + 64) % 64 - 32, b = ((x - y) % 64 + 64) % 64 - 32, w = Math.max(wire(a, 3.4), wire(b, 3.4));
    put(o, [196, 200, 202], 0.7 + 0.3 * w, Math.min(1, w * 1.7) * 255);
  },
  net(x, y, o) {
    const f = 0.5 + 0.5 * Math.sin(x / SIDE * Math.PI * 6 + 1.4 * Math.sin(y / SIDE * Math.PI * 2)), n = soft(x, y, 8, 25);
    put(o, [236, 238, 232], (0.62 + 0.26 * f + 0.12 * n) * ((x & 3) === 0 || (y & 3) === 0 ? 1 : 0.86), 96 + 64 * f);
  },
};

/** One of them, into its place in the texture's bytes (all sixteen, one after another). */
export function paintWeave(name: Weave, into: Uint8Array): void {
  const o = new Float32Array(4), f = PAINT[name];
  for (let y = 0, i = WEAVE[name] * SIDE * SIDE * 4; y < SIDE; y++) for (let x = 0; x < SIDE; x++, i += 4) {
    f(x, y, o);
    for (let c = 0; c < 4; c++) into[i + c] = Math.max(0, Math.min(255, o[c]! + 0.5));
  }
}
