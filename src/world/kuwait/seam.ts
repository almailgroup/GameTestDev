/**
 * Where Kuwait City's own ground (city-ground: fine, 3.5 m a cell) meets the country's (the survey
 * laid out round it, 71 m a cell), so no edge shows between them:
 *
 * - the sea: the city's own survey keeps its sea floor within a few metres of the surface (its
 *   shallows are what it was drawn for), while the country's Gulf is tens of metres deep round it.
 *   Out from the city's shore its floor goes down to the country's, so the water's colour (it comes
 *   from the depth) is the same either side of the edge;
 * - the land: the city's built flat, a metre over the sea, and the desert round it stands higher.
 *   The country comes down to the city's level round it, over a band whose width wanders (so its
 *   foot never draws the city's square);
 * - the edge itself: the last couple of hundred metres of the city's ground fade into the country's
 *   ground (its heights and its coast) as the country draws it, so the two meet exactly, for the
 *   eye and for the physics.
 */

/** The country's survey as it's laid in the world, before anything's built on it: natural heights and distances to the coast. */
export interface Survey {
  n: number; x0: number; z0: number; cell: number; sea: number;
  height: Float32Array; coast: Float32Array;
}

export interface Layout { scale: number; rise: number; from: [number, number]; at: [number, number] }

/** the country's survey (kuwait.json / .bin), laid in the world as `lay` says */
export function surveyOf(info: { n: number; x0: number; z0: number; cell: number; sea: number }, bin: ArrayBuffer, lay: Layout): Survey {
  const { n, sea } = info, nn = n * n, raw = new Int16Array(bin), S = lay.scale, R = lay.rise;
  const height = new Float32Array(nn), coast = new Float32Array(nn);
  for (let k = 0; k < nn; k++) { height[k] = sea + (raw[k]! / 100 - sea) * R; coast[k] = raw[nn + k]! / 2 * S; }
  return { n, sea, cell: info.cell * S, x0: lay.at[0] + (info.x0 - lay.from[0]) * S, z0: lay.at[1] + (info.z0 - lay.from[1]) * S, height, coast };
}

/**
 * A grid's value at (x, z), across the two triangles each cell is drawn as (as KuwaitMap samples
 * it): they meet along the cell's diagonal from (i, j) to (i + 1, j + 1), as in Jolt's height field.
 */
export function sampleGrid(a: Float32Array, n: number, x0: number, z0: number, cell: number, x: number, z: number, outside: number): number {
  const fx = (x - x0) / cell, fz = (z - z0) / cell;
  if (fx < 0 || fz < 0 || fx > n - 1 || fz > n - 1) return outside;
  const i = Math.min(n - 2, Math.floor(fx)), j = Math.min(n - 2, Math.floor(fz)), u = fx - i, v = fz - j;
  const k = j * n + i, p = a[k]!, q = a[k + 1]!, r = a[k + n]!, t = a[k + n + 1]!;
  return u >= v ? p + (q - p) * u + (t - q) * v : p + (r - p) * v + (t - r) * u;
}

const sm = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

/** the city's square: x0, z0, x1, z1 */
export type Square = [number, number, number, number];

/** how far (x, z) is outside the square (0 inside it), m */
export function outside(sq: Square, x: number, z: number): number {
  return Math.hypot(Math.max(0, sq[0] - x, x - sq[2]), Math.max(0, sq[1] - z, z - sq[3]));
}

/** how far (x, z) is in from the square's edge (0 outside it), m */
export function inside(sq: Square, x: number, z: number): number {
  return Math.max(0, Math.min(x - sq[0], sq[2] - x, z - sq[1], sq[3] - z));
}

/**
 * How much of the city's level the country's land takes at (x, z): 1 at the city's edge, none a
 * kilometre or so out (the band's width wanders between about 650 m and 1.6 km along it).
 */
export function feather(sq: Square, x: number, z: number): number {
  const d = outside(sq, x, z);
  if (d <= 0) return 1;
  const band = 650 + 950 * fbm(x / 1700 + 4.1, z / 1700 + 1.3);
  return 1 - sm(0, band, d);
}

/** the height of the city's land over the sea, m (it's built flat, a metre up) */
export const CITY_LAND = 1;

/**
 * Ground at height `h` brought `w` of the way to the city's level: land comes down (or up) to the
 * city's metre over the sea, the sea floor is left as it is, and the shore between eases from one to the other.
 */
export function toCityLevel(h: number, w: number, sea: number): number {
  if (w <= 0) return h;
  const t = sm(sea, sea + CITY_LAND, h);
  return h + w * t * (sea + CITY_LAND - h);
}

/** how far in from the city's edge its sea floor fades from the country's to its own, m */
export const EDGE_FADE = 280;

/** The city's ground, as `meetCountry` works on it (in place). */
export interface CityGrid { n: number; x0: number; z0: number; cell: number; sea: number; height: Float32Array; coast: Float32Array; solid: Float32Array }

/**
 * Where the two grids meet: the country's grid points within a cell of the city's edge (either
 * side), and the height and the distance to the coast each is to have (keyed by j × n + i on the
 * country's grid). The country draws its ground from these up to the city's edge, and the city's
 * edge is the country's ground between them, so the two meet exactly.
 */
export type Seam = Map<number, [number, number]>;

/**
 * The city's own ground made to meet the country's (`s`, laid round it), in place:
 * - out from its shore, its sea floor goes down to the country's (from 60 m out to 500 m out);
 * - the country's grid points along its edge take the city's ground there (its highest within a
 *   cell and a half along the edge, so the coarse grid holds every bit of the city's land that
 *   reaches the edge), and the city's sea floor within `EDGE_FADE` of its edge fades into the
 *   country's ground between those points, wholly so within a country cell (its land's left as it's
 *   built, and the country's ground never stands over it there).
 * Returns where the two grids meet (see Seam).
 */
export function meetCountry(g: CityGrid, s: Survey): Seam {
  const { n, x0, z0, cell, sea, height, coast, solid } = g;
  const size = cell * (n - 1), sq: Square = [x0, z0, x0 + size, z0 + size];
  const h0 = height.slice();
  // the open sea: the country's depth, the shallows the city's own
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, c = coast[k]!;
    if (c >= -60) continue;
    const nat = sampleGrid(s.height, s.n, s.x0, s.z0, s.cell, x0 + i * cell, z0 + j * cell, sea - 20);
    if (nat < height[k]!) height[k] = height[k]! + (nat - height[k]!) * sm(60, 500, -c);
  }
  // the country's grid points along the edge: the city's ground there, its highest within reach
  const seam: Seam = new Map(), C = s.cell, reach = 1.5 * C;
  const edge: number[] = [];
  for (let i = 0; i < n; i++) edge.push(i, (n - 1) * n + i, i * n, i * n + n - 1);
  const i0 = Math.max(0, Math.floor((sq[0] - C - s.x0) / C)), i1 = Math.min(s.n - 1, Math.ceil((sq[2] + C - s.x0) / C));
  const j0 = Math.max(0, Math.floor((sq[1] - C - s.z0) / C)), j1 = Math.min(s.n - 1, Math.ceil((sq[3] + C - s.z0) / C));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = s.x0 + i * C, z = s.z0 + j * C;
    if (outside(sq, x, z) >= C || inside(sq, x, z) >= C) continue;
    // (and the distance to the coast where it's highest, so the two agree)
    let h = -Infinity, c = -Infinity;
    for (const k of edge) {
      const ex = x0 + (k % n) * cell, ez = z0 + Math.floor(k / n) * cell;
      if (Math.abs(ex - x) > reach || Math.abs(ez - z) > reach) continue;
      if (height[k]! > h || (height[k]! === h && coast[k]! > c)) { h = height[k]!; c = coast[k]!; }
    }
    if (h > -Infinity) seam.set(j * s.n + i, [h, c]);
  }
  // the city's sea floor near its edge: the country's ground between those points
  const deep = height.slice(), wet = coast.slice();
  const vertex = (i: number, j: number, which: 0 | 1): number => {
    const v = seam.get(j * s.n + i);
    if (v) return v[which];
    const x = s.x0 + i * C, z = s.z0 + j * C;
    if (outside(sq, x, z) > 0) return which ? s.coast[j * s.n + i]! : toCityLevel(s.height[j * s.n + i]!, feather(sq, x, z), sea);
    return sampleGrid(which ? wet : deep, n, x0, z0, cell, x, z, sea);
  };
  const country = (x: number, z: number, which: 0 | 1): number => {
    const fx = (x - s.x0) / C, fz = (z - s.z0) / C, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const p = vertex(i, j, which), q = vertex(i + 1, j, which), r = vertex(i, j + 1, which), t = vertex(i + 1, j + 1, which);
    return u >= v ? p + (q - p) * u + (t - q) * v : p + (r - p) * v + (t - r) * u;
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * cell, z = z0 + j * cell, u = inside(sq, x, z);
    if (u >= EDGE_FADE) continue;
    // (wholly the country's over the two rows of its grid either side of the edge)
    const k = j * n + i, e = 1 - sm(2 * C, EDGE_FADE + C, u);
    const land = deep[k]! > sea && wet[k]! > 0, h = deep[k]! + (country(x, z, 0) - deep[k]!) * e;
    const c = wet[k]! + (country(x, z, 1) - wet[k]!) * e;
    // (the land's never lowered: it's built on. Where it dips at the edge, it's filled up to meet the country's)
    height[k] = land ? Math.max(deep[k]!, h) : h;
    coast[k] = land ? Math.max(c, Math.min(wet[k]!, 0.5)) : c;
  }
  for (let k = 0; k < n * n; k++) solid[k] = solid[k]! + (height[k]! - h0[k]!);
  return seam;
}

function hash(i: number, j: number): number { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); }
function noise(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** smooth noise, 0 … 1 */
export function fbm(x: number, z: number): number { return 0.55 * noise(x, z) + 0.3 * noise(x * 2.1 + 5, z * 2.1 + 9) + 0.15 * noise(x * 4.3 + 17, z * 4.3 + 3); }
