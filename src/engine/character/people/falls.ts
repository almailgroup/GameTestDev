import { rng } from "../params";
import { TIES } from "./cuts";
import { asHers, asHis, cross, ease, mix, unit, type Crop, type Fineness, type Mesh, type V3 } from "./groom";

/**
 * What of a woman's hair hangs free of her head: let down over the back, tied in a tail, plaited, or wound in a knot.
 * groom.ts grows the rest of it, on the head, combed to where this starts. The same three things make it: a dark mass
 * with no holes, locks laid over that, thinner and looser towards the end. Places are given on the kit's own (his) head,
 * as the haircuts are, m.
 */
export interface Hang {
  kind: "down" | "tail" | "plait" | "knot";
  /** what share of the triangles the head gets */
  head: number;
  /** how low it ends */
  to: number;
  /** how far it winds to either side on its way down, m, and how long a wind is */
  wave: number; each: number;
  /** how thick, times the usual */
  full: number;
}
export const HANGS: Partial<Record<string, Hang>> = {
  hair_long: { kind: "down", head: 0.5, to: 1.365, wave: 0.002, each: 0.16, full: 1 },
  hair_wave: { kind: "down", head: 0.5, to: 1.425, wave: 0.008, each: 0.115, full: 1.25 },
  hair_bob: { kind: "down", head: 0.58, to: 1.548, wave: 0.0015, each: 0.09, full: 1.1 },
  hair_pony: { kind: "tail", head: 0.62, to: 1.43, wave: 0.004, each: 0.12, full: 1 },
  hair_braid: { kind: "plait", head: 0.58, to: 1.315, wave: 0, each: 1, full: 1 },
  hair_bun: { kind: "knot", head: 0.66, to: 0, wave: 0, each: 1, full: 1 },
};

const TAU = Math.PI * 2;

/** how far out what's worn lies, from the middle line of the body, round it (from the back) and down: what hanging hair keeps off */
export type Clear = (angle: number, y: number, tight?: boolean) => number;
/** that as it's measured (build.ts): so many ways round, so many rows of so much down from the top, m */
export const ROUND = { ways: 32, top: 1.66, step: 0.015, rows: 32 };
export function clearBy(far: Float32Array): Clear {
  const { ways: WAYS, top: TOP, step: STEP, rows: ROWS } = ROUND;
  // (`tight`: no way round lends its reach to the next, or a shoulder held the hair beside it off the back)
  const at = (r: number, a: number, tight = false) => { let m = 0; for (const [i, j] of tight ? [[0, 0], [1, 0], [-1, 0]] as const : [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]] as const) { const q = r + i; if (q >= 0 && q < ROWS) m = Math.max(m, far[q * WAYS + ((a + j + WAYS) % WAYS)]!); } return m; };
  return (a, y, tight) => {
    const x = ((a / TAU + 1) % 1) * WAYS - 0.5, r = Math.min(ROWS - 1.001, Math.max(0, (TOP - y) / STEP - 0.5)), i = Math.floor(x), j = Math.floor(r), g = x - i, h = r - j, q = (k: number, l: number) => at(k, ((l % WAYS) + WAYS) % WAYS, tight);
    return y > TOP ? 0 : (q(j, i) * (1 - g) + q(j, i + 1) * g) * (1 - h) + (q(j + 1, i) * (1 - g) + q(j + 1, i + 1) * g) * h;
  };
}

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const less = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export function fall(to: Mesh, crop: Crop, h: Hang, fine: Fineness, most: number, seed: number, clear: Clear | null, long: number): void {
  const { head, style } = crop, hers = head.hers, r = rng(seed), slot = crop.slot, start = to.index.length / 3, left = () => most - (to.index.length / 3 - start);
  const real = (x: number, y: number, z: number): V3 => asHers(hers, [x, y, z]);
  /** what a height (real) goes with: the neck, the chest */
  const goes = (p: V3): number[] => { const y = asHis(hers, p[0], p[1], p[2])[1], chest = ease(1.555, 1.475, y); return [ease(1.605, 1.555, y) * (1 - chest) * 0.7, chest, 0, 0]; };
  /** how far in front of the body's middle line, or behind it, what's worn comes, at a height: never nearer than that */
  const off = (a: number, y: number, tight = false): number => (clear ? clear(a, y, tight) : 0);
  /** how far behind the middle line the hair on her own head comes at a height, whatever its shape: where a tie or a knot sits */
  const behind = (y: number): number => {
    let aim = y, p: V3 = [0, y, 0];
    for (let k = 0; k < 6; k++) { const [i, j] = crop.over([0, aim, head.mid[2] - 0.12]); p = crop.three(crop.out, i, j); aim += y - p[1]; }
    return -p[2];
  };
  const level = fine.strays ? 0 : fine.layers.length > 1 ? 1 : fine.layers.length ? 2 : 3;
  to.curl = h.wave > 0.005 ? 1 : 0; to.brow = 0;
  const tone = () => 0.5 + (r() - 0.5) * (style.mixed * 2);
  // (a curtain is straight all the way down: with as much of a shine as the round of a head it's grey all over when the sun's behind who looks at it)
  const lit = style.shine([0, 1.7, -0.06]) * (h.kind === "down" ? 0.6 : 1);
  /** a strip along a path, its strands running with it, thinning out at its end */
  const ribbon = (path: V3[], out: V3[], wide: number, light: number, deep: number, root = 0.75, soft = 0): void => {
    const K = path.length - 1, u0 = 0.05 + r() * 0.85, v0 = 0.02 + r() * 0.1;
    let gone = 0;
    const ids: number[] = [];
    for (let k = 0; k <= K; k++) {
      const p = path[k]!, d = unit(less(path[Math.min(K, k + 1)]!, path[Math.max(0, k - 1)]!)), t = k / K, s = unit(cross(d, out[k]!)), own = unit(cross(s, d)), n = unit([mix(own[0], out[k]![0], soft), mix(own[1], out[k]![1], soft), mix(own[2], out[k]![2], soft)]);
      if (k) gone += Math.hypot(...less(p, path[k - 1]!));
      const w = (wide / 2) * (t < 0.25 ? mix(0.6, 1, t / 0.25) : mix(1, 0.42, ((t - 0.25) / 0.75) ** 1.6)), much = mix(root, 0.92, ease(0, 0.2, t)) * mix(1, 0.4, ease(0.6, 1, t)), g = goes(p), down = h.kind === "down" ? (h.wave > 0.005 ? 0.4 : 0.8) : 0, run = unit([d[0] * (1 - down), mix(d[1], -1, down), d[2] * (1 - down)]), way: V3 = [run[0] * lit, run[1] * lit, run[2] * lit];
      if (k === K) { ids.push(to.point(p, n, u0, v0 + gone, g, slot, much * 0.6, deep, light, 0.95, way)); continue; }
      for (const x of [-1, 1]) ids.push(to.point(add(add(p, s, x * w), own, -w * 0.22), unit(add(n, s, x * 0.45)), u0 + x * w, v0 + gone, g, slot, much * 0.85, deep * 0.95, light, 0.95, way));
    }
    for (let k = 0; k < K; k++) { const a = ids[k * 2]!, b = ids[k * 2 + 1]!; if (k === K - 1) to.index.push(a, ids[K * 2]!, b); else to.index.push(a, a + 2, b, b, a + 2, b + 2); }
  };
  /** points in rows (each as many as the next), joined up as one surface; `round`: its ends meet */
  const surface = (rows: V3[][], much: (i: number, j: number) => number, deep: (i: number, j: number) => number, way?: (i: number, j: number) => V3, round = false, faces?: (p: V3) => V3): void => {
    const n = rows[0]!.length, first = to.n, at = (i: number, j: number): V3 => rows[Math.min(rows.length - 1, Math.max(0, i))]![round ? (j + n - 1) % (n - 1) : Math.min(n - 1, Math.max(0, j))]!;
    let v = 0.02;
    rows.forEach((row, i) => {
      if (i) v += Math.hypot(...less(row[n >> 1]!, rows[i - 1]![n >> 1]!));
      let u = 0.05;
      row.forEach((p, j) => {
        if (j) u += Math.hypot(...less(p, row[j - 1]!));
        const down = unit(less(at(i + 1, j), at(i - 1, j))), across = less(at(i, j + 1), at(i, j - 1)), N = unit(cross(across, down)), w = way ? unit(way(i, j)) : unit([down[0] * 0.3, mix(-1, down[1], 0.3), down[2] * 0.3]), c = less(p, [0, p[1], 0]);
        if (!round && N[0] * c[0] + N[2] * c[2] < 0) for (let q = 0; q < 3; q++) N[q]! *= -1;
        if (faces) { const f = faces(p); for (let q = 0; q < 3; q++) N[q] = mix(N[q]!, f[q]!, 0.7); unit(N); }
        to.point(p, N, Math.min(0.98, u), Math.min(0.98, v), goes(p), slot, much(i, j), deep(i, j), 0.5, mix(0.55, 0.9, deep(i, j)), [w[0] * lit, w[1] * lit, w[2] * lit]);
      });
    });
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < n; j++) { const a = first + i * n + j, b = a + n; to.index.push(a, b, a + 1, a + 1, b, b + 1); }
  };

  if (h.kind === "down") {
    // a curtain round the back of the head from one side of the face to the other: from under the ears' tops down, gathered behind the shoulders
    const bob = h.to > 1.5, wide = bob ? 2.05 : 1.98, z0 = real(0, 1.62, 0.004)[2], y0 = real(0, 1.668, 0)[1], end = (u: number) => real(0, h.to + (bob ? 0.018 * (0.5 - long) + 0.012 * Math.abs(u) : (0.07 * (0.5 - long) - 0.10 * (1 - Math.abs(u) ** 2)) * 0.8), 0)[1];
    /** out to the outside of what's on the head at a height */
    const radius = (a: number, y: number): number => {
      let q = 0.10;
      for (let k = 0; k < 7; k++) {
        const p: V3 = [Math.sin(a) * q, y, z0 - Math.cos(a) * q], [i, j] = crop.over(p), S = crop.three(crop.out, i, j), m = head.mid;
        q *= Math.hypot(...less(S, m)) / Math.hypot(...less(p, m));
      }
      return q;
    };
    // (by the half centimetre from over the ears down to where the head turns in under it: there it hangs on straight)
    const many = 33, tall = 9, y9 = real(0, 1.622, 0)[1], top = real(0, 1.700, 0)[1], reach = Array.from({ length: tall }, (_, i) => Array.from({ length: many }, (_, k) => radius(((k / (many - 1)) * 2 - 1) * wide, mix(top, y9, i / (tall - 1)))));
    for (const row of reach) for (let t = 0; t < 3; t++) for (let k = 1; k + 1 < many; k++) row[k] = 0.25 * row[k - 1]! + 0.5 * row[k]! + 0.25 * row[k + 1]!;
    for (let i = 1; i < tall; i++) for (let k = 0; k < many; k++) reach[i]![k] = Math.max(reach[i]![k]!, reach[i - 1]![k]! - 0.0022);
    const reached = (x: number, y: number): number => { const k = Math.min(many - 2, Math.floor(x)), h = Math.min(tall - 1.001, Math.max(0, ((top - y) / (top - y9)) * (tall - 1))), i = Math.floor(h), f = x - k, g = h - i; return mix(mix(reach[i]![k]!, reach[i]![k + 1]!, f), mix(reach[i + 1]![k]!, reach[i + 1]![k + 1]!, f), g); };
    const lean = (r() - 0.5) * 0.12, phase = r() * TAU;
    /** where it hangs: `u` -1 … 1 across, `v` 0 … 1 down, so far off its own surface */
    const at = (u: number, v: number, out: number, y1 = end(u)): V3 => {
      const y = mix(y0, y1, v), hy = asHis(hers, 0, y, 0)[1], back = bob ? 0 : ease(1.600, 1.480, hy), a0 = u * wide, x = ((u + 1) / 2) * (many - 1);
      const swing = h.wave * Math.sin((TAU * (y0 - y)) / h.each + phase + 2.4 * Math.sin(u * 5 + seed)) * ease(0, 0.25, v), full = (bob ? 0.007 : 0.006) * h.full * Math.sin(Math.PI * Math.min(1, v * 1.05)) * ease(0, 0.4, v);
      // (it turns in at the ends of a bob, and lies in to the neck a little before the shoulders carry it)
      const free = reached(x, y) * (1 - (bob ? 0.10 * ease(0.6, 1, v) : 0.10 * ease(0.15, 0.6, v))) + full, over = (a: number): number => Math.max(free, (off(a, y, !bob) + (bob ? 0.010 : 0.013)) * ease(1.600, 1.565, hy));
      // (long hair falls straight: as wide on the back as on the head, less only towards its ends, and all of it behind the shoulders)
      let a = a0, q = over(a);
      if (back) {
        const flat = Math.sign(u) * Math.abs(u) ** 0.85 * mix(0.098, 0.074 + 0.012 * h.full, ease(0.35, 1, v)) + lean * 0.10 * back;
        for (let k = 0; k < 3; k++) { a = mix(a0, Math.asin(Math.min(0.92, Math.max(-0.92, flat / q))), back); q = mix(q, over(a), k ? 0.6 : 1); }
        q = Math.max(q, over(a));
      }
      q += out + swing;
      return [Math.sin(a + (swing * 1.5) / q) * q, y, z0 - Math.cos(a + (swing * 1.5) / q) * q];
    };
    // (lit as one body of hair: up by the crown as the head's own is, which goes over into it there, and not by every bend of it)
    const facing = (p: V3): V3 => { const l = Math.hypot(p[0], p[2] - z0) || 1; return unit([p[0] / l, mix(0.10, 0.70, ease(y0 - 0.045, top + 0.02, p[1])), (p[2] - z0) / l]); };
    const cols = [18, 12, 9, 7][level]!, rows = bob ? [5, 3, 2, 2][level]! : [10, 6, 4, 3][level]!, fold = Array.from({ length: cols + 1 }, () => (r() - 0.5) * 2);
    surface(Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: cols + 1 }, (_, j) => { const v = mix(level < 3 ? -0.10 : 0, 1, i / rows); return at((j / cols) * 2 - 1, v, level < 3 ? fold[j]! * 0.0028 * ease(0, 0.2, v) - mix(0.009, 0.003, ease(-0.05, bob ? 0.5 : 0.24, v)) : 0); })),
      (i, j) => (level === 3 ? 1 : mix(1, 0.42, ease(rows - 1.2, rows, i)) * (j === 0 || j === cols ? 0.6 : 1)), (i, j) => (0.70 + 0.14 * fold[j]!) * (bob ? mix(0.72, 1, ease(0.5, rows * 0.8, i)) : 1), undefined, false, facing);
    if (level === 3) return;
    // (each comes out from under the head's own at a place of its own: all along one line that was a dark band across the back)
    const rise = bob ? 0.3 : 0.2;
    const steps = bob ? [4, 3, 2][level]! : h.wave > 0.005 ? [9, 6, 4][level]! : [6, 4, 3][level]!, w = (bob ? 0.017 : 0.021) * [1, 1.45, 2.1][level]!;
    for (let k = 0; left() > steps * 2; k++) {
      // (evenly over it, not in rows: by the golden section; a third of them start lower down)
      const u = (((k * 0.618034 + 0.2 * r()) % 1) * 2 - 1) * 0.99, from = r() < 0.6 ? (bob ? -0.22 + 0.55 * r() : -0.10 + 0.24 * r()) : r() * 0.5, out = 0.0015 + 0.0045 * r(), way = (r() - 0.5) * 0.10, y1 = end(u) + (bob ? 0.012 : 0.040) * (r() - 0.62);
      const path = Array.from({ length: steps + 1 }, (_, i) => { const v = mix(from, 1, i / steps); return at(Math.min(1, Math.max(-1, u + way * v * v)), Math.max(bob ? -0.22 : -0.12, v), out * ease(from, from + rise, v) - 0.0045 * ease(from + rise, from, v) + (i === steps ? 0.002 : 0), y1); });
      ribbon(path, path.map(facing), w * (0.7 + 0.6 * r()), tone(), mix(0.86, 1, r()), 0.5, 0.7);
    }
    return;
  }

  if (h.kind === "knot") {
    const c = real(TIES.bun[0], TIES.bun[1] + 0.006 * (long - 0.5) * 3, TIES.bun[2] - 0.016), R = 0.036 * h.full * (0.9 + 0.25 * long), cols = [10, 7, 6, 5][level]!, rows = [6, 4, 3, 3][level]!;
    // (on her own head, whatever its shape: against the hair, a little into it)
    c[2] = -behind(c[1]) - R * 0.5;
    // (wound round the line it stands out along: from the head outward)
    const X: V3 = [1, 0, 0], Z = unit([0, 0.18, -1]), Y = cross(Z, X), put = (a: number, b: number, k: number): V3 => { const s = Math.sin(b) * R * k * (1 + 0.05 * Math.sin(a * 3 + b * 4)), d = Math.cos(b) * R * 0.78 * k; return [c[0] + X[0] * Math.cos(a) * s + Y[0] * Math.sin(a) * s + Z[0] * d, c[1] + X[1] * Math.cos(a) * s + Y[1] * Math.sin(a) * s + Z[1] * d, c[2] + X[2] * Math.cos(a) * s + Y[2] * Math.sin(a) * s + Z[2] * d]; };
    const grid = Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: cols + 1 }, (_, j) => put((j / cols) * TAU, (1 - i / rows) * Math.PI * 0.97, 0.96)));
    surface(grid, () => 1, i => 0.62 + 0.2 * ease(0, rows, i), (i, j) => less(put(((j + 0.6) / cols) * TAU, (1 - i / rows) * Math.PI * 0.97 - 0.12, 1), grid[i]![j]!), true, p => unit(less(p, c)));
    if (level === 3) return;
    const steps = [6, 4, 3][level]!;
    for (let k = 0; left() > steps * 2 && k < 60; k++) {
      const a0 = k * 2.4, b0 = mix(0.35, 2.1, ((k * 0.618) % 1)), by = 1.8 + r() * 1.4, up = 1 + 0.05 * r();
      const path = Array.from({ length: steps + 1 }, (_, i) => put(a0 + (by * i) / steps, b0 - 0.35 * (i / steps), up + (i === 0 || i === steps ? -0.06 : 0)));
      ribbon(path, path.map(p => unit(less(p, c))), 0.011 * [1, 1.4, 2][level]!, tone(), 1, 0.8);
    }
    return;
  }

  // a tail or a plait: a path down from the tie, clear of the neck and of what's worn
  const plait = h.kind === "plait", T = plait ? TIES.braid : TIES.pony, low = h.to + (plait ? 0.07 : 0.10) * (0.5 - long) * 1.2, line: V3[] = plait
    ? [[0, T[1] + 0.012, T[2] + 0.006], [0, T[1] - 0.02, T[2] - 0.012], [0, 1.56, -0.095], [0, 1.50, -0.10], [0, 1.43, -0.10], [0, 1.37, -0.10], [0, low, -0.10]]
    : [[0, T[1], T[2] + 0.004], [0, T[1] + 0.012, T[2] - 0.026], [0, T[1] - 0.020, T[2] - 0.052], [0, 1.61, T[2] - 0.055], [0, 1.55, T[2] - 0.050], [0, 1.49, T[2] - 0.045], [0, low, T[2] - 0.040]];
  const girth = (plait ? [0.012, 0.017, 0.019, 0.018, 0.016, 0.013, 0.006] : [0.010, 0.017, 0.025, 0.028, 0.026, 0.020, 0.007]).map(g => g * h.full * (0.88 + 0.26 * long));
  const side = (r() - 0.5) * 0.05, path = line.map((p, k) => { const q = real(p[0] + side * ease(1.60, 1.40, p[1]) + (plait ? 0 : h.wave * Math.sin(k * 1.9 + seed)), p[1], p[2]); const by = -off(0, q[1]) - girth[k]! * 0.75 - 0.002; q[2] = k < 2 ? 0.004 - behind(q[1]) - k * 0.026 : mix(Math.min(q[2], by), Math.min(by, -0.06), k < 4 ? 0 : k < 5 ? 0.5 : 0.85); return q; });
  const along = (t: number): [V3, number] => {
    // (a smooth line through them)
    const x = t * (path.length - 1), k = Math.min(path.length - 2, Math.floor(x)), f = x - k, p = (i: number) => path[Math.min(path.length - 1, Math.max(0, i))]!, a = p(k - 1), b = p(k), c = p(k + 1), d = p(k + 2);
    return [[0, 1, 2].map(q => 0.5 * (2 * b[q]! + (c[q]! - a[q]!) * f + (2 * a[q]! - 5 * b[q]! + 4 * c[q]! - d[q]!) * f * f + (3 * b[q]! - a[q]! - 3 * c[q]! + d[q]!) * f * f * f)) as V3, mix(girth[k]!, girth[k + 1]!, f)];
  };
  /** a place on it: `t` down it, `a` round it (0: straight back), `k` times its girth out */
  const on = (t: number, a: number, k: number): V3 => { const [c, g] = along(t), d = unit(less(along(Math.min(1, t + 0.03))[0], along(Math.max(0, t - 0.03))[0])), X: V3 = unit(cross(d, [0, 0.3, -1])), Z = cross(X, d); return add(add(c, X, Math.sin(a) * g * k), Z, Math.cos(a) * g * k * (plait ? 0.72 : 0.9) * (Z[2] < 0 ? 1 : -1)); };
  const cols = [8, 6, 5, 4][level]!, rows = [10, 7, 5, 4][level]!, thin = level === 3 ? 1 : plait ? 0.86 : 0.97;
  surface(Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: cols + 1 }, (_, j) => on(i / rows, (j / cols) * TAU, thin))), i => (level === 3 ? 1 : mix(1, 0.4, ease(rows - 1.3, rows, i))), () => (plait ? 0.55 : 0.68), undefined, true);
  if (level === 3) return;
  if (plait) {
    // three strands over one another: seen from outside, each comes over from a side and goes in under the next at the middle
    const many = [13, 9, 6][level]!, steps = [4, 3, 2][level]!;
    for (let k = 0; k < many * 2 && left() > steps * 2; k++) {
      const s = k % 2 ? 1 : -1, t0 = 0.05 + (k / (many * 2)) * 0.86, by = 1.9 / many;
      for (const x of level < 2 ? [0, 1] : [0]) {
        const p = Array.from({ length: steps + 1 }, (_, i) => { const f = i / steps; return on(t0 + by * f + x * 0.016, s * mix(1.9, -0.25, f), 0.92 + 0.34 * Math.sin(Math.PI * Math.min(1, f * 0.85 + 0.15))); });
        ribbon(p, p.map(q => unit(less(q, along(Math.min(1, t0 + by * 0.5))[0]))), (0.019 - 0.004 * x) * [1, 1.2, 1.5][level]!, tone(), x ? 0.85 : 1, 0.95);
      }
    }
    return;
  }
  const steps = [6, 4, 3][level]!;
  for (let k = 0; left() > steps * 2; k++) {
    const a = (((k * 0.618034) % 1) * 2 - 1) * 2.6, t0 = r() < 0.6 ? 0 : r() * 0.4, t1 = 0.84 + 0.16 * r(), up = 1 + 0.10 * r(), way = (r() - 0.5) * 0.7;
    const p = Array.from({ length: steps + 1 }, (_, i) => { const f = i / steps; return on(mix(t0, t1, f), a + way * f, up + (i === steps ? 0.15 * r() : 0) - (i === 0 ? 0.12 : 0)); });
    ribbon(p, p.map((q, i) => unit(less(q, along(mix(t0, t1, i / steps))[0]))), 0.015 * [1, 1.4, 2][level]!, tone(), mix(0.85, 1, r()), 0.8);
  }
}
