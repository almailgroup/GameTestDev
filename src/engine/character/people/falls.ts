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
  kind: "down" | "tail" | "plait" | "knot" | "none";
  /** what share of the triangles the head gets */
  head: number;
  /** how low it ends */
  to: number;
  /** how far it winds to either side on its way down, m, and how long a wind is */
  wave: number; each: number;
  /** how thick, times the usual */
  full: number;
  /** one on each side of the head */
  two?: boolean;
  /** what share of the triangles that aren't the head's go to long locks combed over it from its line */
  over?: number;
}
export const HANGS: Partial<Record<string, Hang>> = {
  hair_long: { kind: "down", head: 0.36, to: 1.365, wave: 0.002, each: 0.16, full: 1 },
  hair_wave: { kind: "down", head: 0.36, to: 1.425, wave: 0.008, each: 0.115, full: 1.25 },
  hair_bob: { kind: "down", head: 0.42, to: 1.548, wave: 0.0015, each: 0.09, full: 1.1 },
  hair_pony: { kind: "tail", head: 0.42, to: 1.43, wave: 0.004, each: 0.12, full: 1, over: 0.55 },
  hair_braid: { kind: "plait", head: 0.40, to: 1.315, wave: 0, each: 1, full: 1, over: 0.55 },
  hair_bun: { kind: "knot", head: 0.44, to: 0, wave: 0, each: 1, full: 1, over: 0.66 },
  hair_bunches: { kind: "tail", head: 0.42, to: 1.475, wave: 0.004, each: 0.12, full: 0.72, over: 0.55, two: true },
  hair_plaits: { kind: "plait", head: 0.40, to: 1.40, wave: 0, each: 1, full: 0.74, over: 0.5, two: true },
  hair_under: { kind: "none", head: 0.6, to: 0, wave: 0, each: 1, full: 1, over: 1 },
};

const TAU = Math.PI * 2;

/** where long hair parts over either shoulder (a share of the way round from the back; 2: nowhere, it's all behind it): behind both, one drawn forward, or both */
export function partsOf(seed: number): [number, number] {
  const k = rng(seed ^ 0x5a31)(), one = 0.52;
  return k < 0.5 ? [2, 2] : k < 0.68 ? [one, 2] : k < 0.86 ? [2, one] : [one, one];
}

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

export function fall(to: Mesh, crop: Crop, h: Hang, fine: Fineness, most: number, seed: number, clear: Clear | null, long: number, over: readonly [number, number] = [2, 2]): void {
  const { head, style } = crop, hers = head.hers, r = rng(seed), slot = crop.slot, start = to.index.length / 3, left = (share = 1) => most * share - (to.index.length / 3 - start);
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
  /** where what hangs starts: over the ears */
  const y0 = real(0, 1.668, 0)[1];
  const tone = () => 0.5 + (r() - 0.5) * (style.mixed * 2);
  // (a curtain is straight all the way down: with as much of a shine as the round of a head it's grey all over when the sun's behind who looks at it)
  const lit = style.shine([0, 1.7, -0.06]), dim = lit * (h.kind === "down" ? 0.6 : 1);
  /** a strip along a path, its strands running with it, thinning out at its end */
  const ribbon = (path: V3[], out: V3[], wide: number, light: number, deep: number, root = 0.75, soft = 0): void => {
    const K = path.length - 1, u0 = 0.05 + r() * 0.85, v0 = 0.02 + r() * 0.1;
    let gone = 0;
    const ids: number[] = [];
    for (let k = 0; k <= K; k++) {
      const p = path[k]!, d = unit(less(path[Math.min(K, k + 1)]!, path[Math.max(0, k - 1)]!)), t = k / K, s = unit(cross(d, out[k]!)), own = unit(cross(s, d)), n = unit([mix(own[0], out[k]![0], soft), mix(own[1], out[k]![1], soft), mix(own[2], out[k]![2], soft)]);
      if (k) gone += Math.hypot(...less(p, path[k - 1]!));
      const w = (wide / 2) * (t < 0.25 ? mix(root < 0.4 ? 0.2 : 0.6, 1, t / 0.25) : mix(1, 0.42, ((t - 0.25) / 0.75) ** 1.6)), much = mix(root, 0.92, ease(0, 0.2, t)) * mix(1, 0.4, ease(0.6, 1, t)), g = goes(p), down = h.kind === "down" ? (h.wave > 0.005 ? 0.4 : 0.8) * ease(y0 + 0.02, y0 - 0.03, p[1]) : 0, run = unit([d[0] * (1 - down), mix(d[1], -1, down), d[2] * (1 - down)]), glow = h.kind === "down" ? lit * mix(1, 0.6, ease(y0 + 0.03, y0 - 0.02, p[1])) : lit, way: V3 = [run[0] * glow, run[1] * glow, run[2] * glow];
      if (k === K) { ids.push(to.point(p, n, u0, v0 + gone, g, slot, much * 0.6, deep, light, 0.95, way)); continue; }
      for (const x of [-1, 1]) ids.push(to.point(add(add(p, s, x * w), own, -w * 0.22), unit(add(n, s, x * 0.45)), u0 + x * w, v0 + gone, g, slot, much * 0.85, deep * 0.95, light, 0.95, way));
    }
    for (let k = 0; k < K; k++) { const a = ids[k * 2]!, b = ids[k * 2 + 1]!; if (k === K - 1) to.index.push(a, ids[K * 2]!, b); else to.index.push(a, a + 2, b, b, a + 2, b + 2); }
  };
  /** points in rows (each as many as the next), joined up as one surface; `round`: its ends meet */
  const surface = (rows: V3[][], much: (i: number, j: number) => number, deep: (i: number, j: number) => number, way?: (i: number, j: number) => V3, round = false, faces?: (p: V3) => V3, whole?: (j: number, a: V3, b: V3) => boolean): void => {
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
        to.point(p, N, Math.min(0.98, u), Math.min(0.98, v), goes(p), slot, much(i, j), deep(i, j), 0.5, mix(0.55, 0.9, deep(i, j)), [w[0] * dim, w[1] * dim, w[2] * dim]);
      });
    });
    const joined = (i: number, j: number) => !whole || i < 1 || whole(j, rows[i]![j]!, rows[i]![j + 1]!);
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < n; j++) {
      const a = first + i * n + j, b = a + n;
      if (joined(i + 1, j)) { to.index.push(a, b, a + 1, a + 1, b, b + 1); continue; }
      if (!joined(i, j)) continue;
      // (where it parts, each side draws in to its own from a point between them: cut straight across, it was a board)
      const p = rows[i]![j]!, q = rows[i]![j + 1]!, between = (k: number) => to.nrm[a * 4 + k]! + to.nrm[a * 4 + 4 + k]!, [u0, w0] = to.lies(a), [u1, w1] = to.lies(a + 1);
      const m = to.point([0, 1, 2].map(k => (p[k]! + q[k]!) / 2) as V3, unit([between(0), between(1), between(2)]), (u0 + u1) / 2, (w0 + w1) / 2, goes(p), slot, much(i, j), deep(i, j), 0.5, mix(0.55, 0.9, deep(i, j)), [0, -dim, 0]);
      to.index.push(a, b, m, a + 1, m, b + 1);
    }
  };

  /** as few points of a path as there are (evenly along it), and its first and last */
  const fewer = (path: V3[], steps: number): V3[] => Array.from({ length: steps + 1 }, (_, k): V3 => { const x = (k / steps) * (path.length - 1), i = Math.min(path.length - 2, Math.floor(x)), f = x - i; return [0, 1, 2].map(q => mix(path[i]![q]!, path[i + 1]![q]!, f)) as V3; });
  /** the way the head's hair faces there, and a place so far over it */
  const faceOf = (p: V3): V3 => { const [i, j] = crop.over(p); return unit(crop.three(crop.face, i, j)); }, above = (p: V3, by: number): V3 => add(p, faceOf(p), by);
  /** no two locks are of one width: some a few hairs, some a finger */
  const uneven = () => mix(0.35, 1.45, r() ** 1.4);
  // combed back: long locks from the hairline all the way to where they're tied, one over the other, and some that start further in
  if (h.over && level < 3) {
    const tied = h.two ? (h.kind === "tail" ? TIES.bunch : TIES.plaits) : h.kind === "tail" ? TIES.pony : h.kind === "plait" ? TIES.braid : TIES.bun, one = h.kind === "none" ? null : real(tied[0], tied[1], tied[2]), each = [0.030, 0.042, 0.060][level]!, wide = [0.0155, 0.022, 0.032][level]!;
    const line = crop.roots([0.62, 0.9, 1.4][level]!, r, 0.007), more = crop.roots([1.5, 2.2, 3.4][level]!, r);
    for (let k = 0; k < Math.max(line.length, more.length) * 2 && left(h.over) > 12; k++) {
      const from = k % 2 ? more[k >> 1] : line[k >> 1];
      if (!from) continue;
      const root = crop.three(crop.out, ...from), tie: V3 | null = one && h.two && root[0] < 0 ? [-one[0], one[1], one[2]] : one;
      const path = crop.follow(root, 0.006, 0.30, p => (tie ? Math.hypot(...less(p, tie)) < 0.017 : crop.under(p) > 0.75));
      if (path.length < (tie ? 6 : 3)) continue;
      const steps = Math.max(2, Math.round((path.length * 0.006) / each)), by = tie ? 0.0005 + 0.0016 * r() : -0.0006 * r(), few = fewer(path, steps);
      ribbon(few.map((p, i) => above(p, i === 0 ? (k % 2 ? -0.003 : 0) : i === steps ? (tie ? -0.0015 : -0.0025) : by)), few.map(faceOf), wide * uneven(), tone(), mix(0.70, 1, r()), k % 2 ? 0.5 : level ? 0.39 : 0.30, 0.6);
    }
  }
  if (h.kind === "none") return;

  if (h.kind === "down") {
    // a curtain round the back of the head from one side of the face to the other: from under the ears' tops down, gathered behind the shoulders
    const bob = h.to > 1.5, wide = bob ? 2.05 : 1.98, z0 = real(0, 1.62, 0.004)[2], end = (u: number) => real(0, h.to + (bob ? 0.018 * (0.5 - long) + 0.012 * Math.abs(u) : (0.07 * (0.5 - long) - 0.10 * (1 - Math.abs(u) ** 2)) * 0.8), 0)[1];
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
    const lean = (r() - 0.5) * 0.012, phase = r() * TAU;
    /** (in front of a shoulder, not behind it: a full hand's breadth, or nothing; a bob ends above them) */
    const parts = bob ? [2, 2] : over, apartOf = (u: number) => parts[u < 0 ? 0 : 1]!, fore = (u: number) => Math.abs(u) > apartOf(u);
    /**
     * How it falls: from the head straight down, drawn in towards the neck, till it comes to lie on something. What's in
     * its way moves it out, and off a shoulder to the front or to the back of it, the way that side of it lies. So there's
     * no gap over the neck: it parts where the shoulder is. Worked out once, for so many places across and down.
     */
    const ACROSS = 45, DOWN = 0.010, low = Math.min(end(0), end(1)) - 0.03, deepest = Math.max(4, Math.ceil((top - low) / DOWN) + 1), lies = bob ? 0.010 : level ? 0.018 : 0.014;
    const across = (j: number) => (j / (ACROSS - 1)) * 2 - 1;
    const shoulder = real(0, 1.545, 0)[1];
    /** moves a place out of what's worn there: straight back, or straight forward where it falls in front, as far to the side as it was (over the shoulders, beside a jaw or a neck: only out, and so little) */
    const clearOff = (p: V3, u: number, by: number): void => {
      const need = (z: number) => off(Math.atan2(p[0], -z), p[1], !bob) + by - Math.hypot(p[0], z);
      if (!clear || need(p[2]) <= 0) return;
      if (bob || p[1] > shoulder) { const q = Math.hypot(p[0], p[2]), k = 1 + need(p[2]) / q; p[0] *= k; p[2] *= k; return; }
      const to = fore(u) ? 0.006 : -0.006;
      let z = p[2], t = 0;
      while (t++ < 40 && need(z + to) > 0) z += to;
      let l = 0, m = 1;
      for (let i = 0; i < 4; i++) { const h = (l + m) / 2; if (need(z + to * h) > 0) l = h; else m = h; }
      p[2] = z + to * m;
    };
    const falls = Array.from({ length: ACROSS }, (_, j): V3[] => {
      const u = across(j), a = u * wide, apart = apartOf(u), tucked = !bob && apart > 1 ? ease(0.55, 1, Math.abs(u)) : 0, back = tucked || Math.abs(u) < Math.min(1, apart) ? ease(Math.min(1, apart), 0.3, Math.abs(u)) : 0, x = (j / (ACROSS - 1)) * (many - 1), line: V3[] = [];
      let p: V3 = [0, 0, 0];
      for (let i = 0; i < deepest; i++) {
        const y = top - i * DOWN, hy = asHis(hers, 0, y, 0)[1];
        if (y > y9 || !i) { const q = reached(x, y); p = [Math.sin(a) * q, y, z0 - Math.cos(a) * q]; } else {
          p = [p[0] + lean * DOWN * 4, y, p[2]];
          if (bob) { const k = 1 - 0.010 * ease(1.620, 1.580, hy); p[0] *= k; p[2] = z0 + (p[2] - z0) * k; } else if (fore(u)) {
            // (as wide in front as a hand: in the line of the ear at its outer edge, less towards the face)
            const k = (Math.abs(u) - apart) / (1 - apart); p[0] = mix(p[0], Math.sign(u) * mix(0.118, mix(0.064, 0.044, ease(1.580, 1.500, hy)), k), 0.18 * ease(1.645, 1.590, hy));
            // (a chest leans back as she stands: straight down is a little in towards it)
            if (!clear) p[2] = mix(p[2], 0.050, 0.16 * ease(1.585, 1.530, hy)); else p[2] -= DOWN * 0.22 * ease(1.500, 1.460, hy);
          } else {
            // (what comes from beside the face goes back behind the shoulder on its way down, close along the neck)
            if (tucked) p[0] = mix(p[0], Math.sign(u) * 0.088, 0.16 * tucked * ease(1.600, 1.540, hy));
            // (in behind the neck, and then with the back: as round across as it was on the head)
            const deep = -(off(0, y, true) + mix(0.004, 0.020, ease(1.500, 1.570, hy)) + 0.005 * h.full) * Math.sqrt(Math.max(0.1, 1 - (p[0] / 0.135) ** 2));
            if (!clear) p[2] = mix(p[2], -0.105 * Math.sqrt(Math.max(0.1, 1 - (p[0] / 0.135) ** 2)), 0.16 * ease(1.600, 1.540, hy)); else if (deep > p[2]) p[2] = mix(p[2], deep, mix(mix(0.12, 0.26, tucked), 0.32, back) * ease(1.655, 1.605, hy));
          }
        }
        if (hy < 1.600) clearOff(p, u, lies);
        line.push(p);
      }
      return line;
    });
    // (hair has no elbows, and lies beside its neighbour; over the ears it stays as it is)
    const from = Math.max(1, Math.ceil((top - y9) / DOWN));
    for (let t = 0; t < 3; t++) {
      for (const line of falls) for (let i = from, was = line[from - 1]!; i + 1 < deepest; i++) { const a = was, b = was = line[i]!, c = line[i + 1]!; line[i] = [(a[0] + 2 * b[0] + c[0]) / 4, b[1], (a[2] + 2 * b[2] + c[2]) / 4]; }
      for (let i = from; i < deepest; i++) for (let j = 1, was = falls[0]![i]!; j + 1 < ACROSS; j++) { const a = was, b = was = falls[j]![i]!, c = falls[j + 1]![i]!; if (fore(across(j - 1)) === fore(across(j + 1))) falls[j]![i] = [(a[0] + 2 * b[0] + c[0]) / 4, b[1], (a[2] + 2 * b[2] + c[2]) / 4]; }
      falls.forEach((line, j) => line.forEach(p => { if (asHis(hers, 0, p[1], 0)[1] < 1.600) clearOff(p, across(j), lies); }));
    }
    // (in front of a shoulder it's no strip cut off straight: it draws together towards its end, bends out over the shoulder's round, each side its own way, and every lock is as long as it is)
    const own = rng(seed ^ 0x77), bends = [0, 1].map(() => ({ out: 0.008 + 0.022 * own(), wind: 0.005 + 0.006 * own(), from: own() * TAU, long: 0.05 * (own() - 0.6) }));
    const drawn = (u: number, v: number): number => { const apart = apartOf(u), k = (Math.min(1, Math.abs(u)) - apart) / (1 - apart); return Math.sign(u) * (apart + (1 - apart) * mix(k, 0.42, 0.5 * ease(0.45, 1, v))); };
    /** where it hangs: `u` -1 … 1 across, `v` 0 … 1 down, so far off its own surface */
    const at = (u: number, v: number, out: number, y1 = end(u)): V3 => {
      const ahead = !bob && fore(u) ? bends[u < 0 ? 0 : 1]! : null, was = u;
      if (ahead) { u = drawn(u, v); y1 += ahead.long; }
      // (between two of those lines, both on its own side of the shoulder; or a little on from the last two there)
      const y = mix(y0, y1, v), k = (Math.min(1, Math.abs(u)) + 1) / 2 * (ACROSS - 1), apart = apartOf(u), edge = ((apart + 1) / 2) * (ACROSS - 1), j = apart > 1 ? Math.min(ACROSS - 2, Math.floor(k)) : fore(u) ? Math.min(ACROSS - 2, Math.max(Math.ceil(edge), Math.floor(k))) : Math.min(Math.floor(edge) - 1, Math.floor(k)), f = k - j;
      const own = (n: number) => falls[u < 0 ? ACROSS - 1 - n : n]!, l = own(j), m = own(j + 1), g = Math.min(deepest - 1.001, Math.max(0, (top - y) / DOWN)), i = Math.floor(g);
      const p = [0, 2].map(q => mix(mix(l[i]![q]!, l[i + 1]![q]!, g - i), mix(m[i]![q]!, m[i + 1]![q]!, g - i), f)), front = fore(u);
      const swing = h.wave * Math.sin((TAU * (y0 - y)) / h.each + phase + 2.4 * Math.sin(u * 5 + seed)) * ease(0, 0.25, v) * (front ? 0.6 : 1 - 0.5 * ease(0.6, 1, Math.min(1, Math.abs(u) / apart))), full = (bob ? 0.007 : mix(0.006, 0.002, ease(0.25, 0.5, v))) * h.full * Math.sin(Math.PI * Math.min(1, v * 1.05)) * ease(0, 0.4, v);
      const a = Math.atan2(p[0]!, z0 - p[1]!), q = Math.hypot(p[0]!, p[1]! - z0) + full + out + swing, w: V3 = [Math.sin(a + (swing * 1.5) / q) * q, y, z0 - Math.cos(a + (swing * 1.5) / q) * q];
      if (ahead) { w[0] += Math.sign(was) * (ahead.out * ease(0.5, 1, v) ** 1.5 + ahead.wind * Math.sin(v * 5.2 + ahead.from) * ease(0.15, 0.5, v)); clearOff(w, was, lies + out * 0.5); }
      else if (h.wave > 0.005 && asHis(hers, 0, y, 0)[1] < 1.580) clearOff(w, u, lies + out * 0.5);
      return w;
    };
    // (lit as one body of hair: up by the crown as the head's own is, which goes over into it there, and not by every bend of it)
    const facing = (p: V3): V3 => { const l = Math.hypot(p[0], p[2] - z0) || 1, k = ease(y0 - 0.03, y0 + 0.02, p[1]), n = unit([p[0] / l, 0.12, (p[2] - z0) / l]); if (!k) return n; const f = faceOf(p); return unit([mix(n[0], f[0], k), mix(n[1], f[1], k), mix(n[2], f[2], k)]); };
    // (in three where the shoulders part it, each side of the face its own; over the neck they're still one, or the sky showed through between)
    const [inner, outer] = bob ? [[18, 12, 9, 7][level]!, 0] : [[10, 6, 4, 3][level]!, [6, 3, 2, 1][level]!], gaps = new Set<number>(), us: number[] = [];
    for (const [a, b, n] of [[-1, -parts[0]! - 0.04, outer], [-Math.min(1, parts[0]!), Math.min(1, parts[1]!), inner], [parts[1]! + 0.04, 1, outer]] as const) if (b > a) { if (us.length) gaps.add(us.length - 1); for (let j = 0; j <= n; j++) us.push(mix(a, b, j / n)); }
    const cols = us.length - 1, rows = bob ? [5, 3, 2, 2][level]! : [12, 8, 5, 6][level]!, fold = us.map(() => (r() - 0.5) * 2);
    surface(Array.from({ length: rows + 1 }, (_, i) => us.map((u, j) => { const v = mix(level < 3 ? -0.10 : 0, 1, i / rows); return at(u, v, level < 3 ? fold[j]! * (bob ? 0.0028 : 0.0016) * ease(0, 0.2, v) - mix(0.009, bob ? 0.003 : 0.001, ease(-0.05, bob ? 0.5 : 0.24, v)) : 0, fore(u) ? end(u) + 0.02 + 0.022 * fold[j]! : end(u)); })),
      (i, j) => (level === 3 ? 1 : mix(1, 0.42, ease(rows - 1.2, rows, i)) * (j === 0 || j === cols ? 0.6 : 1)), (i, j) => (0.70 + 0.14 * fold[j]!) * (bob ? mix(0.72, 1, ease(0.5, rows * 0.8, i)) : 1), undefined, false, facing, (j, p, q) => !gaps.has(j) || Math.hypot(...less(p, q)) < 0.045 || Math.min(asHis(hers, 0, p[1], 0)[1], asHis(hers, 0, q[1], 0)[1]) > 1.520);
    if (level === 3) return;
    // every lock in one piece, from the parting over the head and down to its end; some start further on
    const each = [0.030, 0.045, 0.065][level]!, hang = bob ? [3, 2, 2][level]! : h.wave > 0.005 ? [10, 7, 4][level]! : [8, 6, 4][level]!, w = (bob ? 0.016 : 0.018) * [1, 1.45, 2.1][level]!, v0 = -0.012 / (y0 - end(0));
    for (let k = 0; left() > (hang + 5) * 2; k++) {
      // (evenly over it, not in rows: by the golden section; the first few beside the face)
      const face = k < 6 - level * 2, u0 = face ? (k % 2 ? 1 : -1) * mix(0.96, 1.07, r()) : ((k * 0.618034 + 0.2 * r()) % 1) * 2 - 1, apart = apartOf(u0), u = Math.abs(Math.abs(u0) - apart) < 0.04 ? Math.sign(u0) * (apart + (fore(u0) ? 0.04 : -0.04)) : u0, out = 0.0010 + 0.0045 * r(), drift = (r() - 0.5) * 0.09, y1 = end(u) + (bob ? 0.012 : fore(u) ? 0.105 : 0.040) * (r() - (fore(u) ? 0.25 : 0.62));
      const start = at(u, v0, 0), up = crop.follow(start, -0.006, face || r() < 0.62 ? 0.30 : 0.02 + 0.10 * r()).reverse(), n = Math.max(1, Math.round((up.length * 0.006) / each));
      const over = up.length > 2 ? fewer(up, n).slice(0, -1).map((p, i) => above(p, i ? out * 0.6 : -0.0025)) : [], join = up.length > 2 ? less(up[up.length - 1]!, start) : [0, 0, 0] as V3;
      // (hair has no elbows: looked at three times as finely, evened out, and only then as few points as asked for)
      const all = Array.from({ length: hang * 3 + 1 }, (_, i) => { const v = mix(v0, 1, i / (hang * 3)), q = u + drift * Math.max(0, v) ** 2, side = fore(u) === fore(q) ? q : u; return add(at(side, v, out + 0.002 * v, y1), join, ease(0.18, 0, v)); });
      for (let t = 0; t < 2; t++) for (let i = 1, was = all[0]!; i + 1 < all.length; i++) { const a = was, b = was = all[i]!, c = all[i + 1]!; all[i] = [0, 1, 2].map(q => (a[q]! + 2 * b[q]! + c[q]!) / 4) as V3; }
      const path = over.concat(all.filter((_, i) => i % 3 === 0));
      ribbon(path, path.map(facing), w * (face ? 0.55 : uneven()), tone(), mix(0.70, 1, r()), 0.45, 0.7);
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
  const plait = h.kind === "plait";
  /** one of two, at `s`'s side of her head: from the tie out and down past the ear, a plait on in front of the shoulder, a bunch down to it */
  const beside = (s: number, low: number, girth: readonly number[]): V3[] => {
    const t = plait ? TIES.plaits : TIES.bunch, tie = real(s * t[0], t[1], t[2]), n = faceOf(tie), root = crop.three(crop.out, ...crop.over(tie));
    const down: V3[] = plait
      ? [add(root, n, -0.004), add(add(root, n, 0.012), [0, -0.022, 0]), [s * 0.080, 1.572, -0.044], [s * 0.084, 1.527, -0.012], [s * 0.080, 1.482, 0.052], [s * 0.078, 1.440, 0.096], [s * 0.074, low, 0.110]]
      : [add(root, n, -0.004), add(add(root, n, 0.018), [0, 0.006, 0]), add(add(root, n, 0.034), [0, -0.020, -0.004]), [s * 0.114, 1.606, -0.040], [s * 0.114, 1.560, -0.034], [s * 0.110, 1.520, -0.026], [s * 0.104, low, -0.018]];
    return down.map((p, k) => {
      const q = k < (plait ? 2 : 3) ? p : real(p[0], p[1], p[2]), short = () => off(Math.atan2(q[0], -q[2]), q[1], true) + girth[k]! * 0.8 - Math.hypot(q[0], q[2]);
      // (a plait goes on in front of what's worn, as far to the side as it was: pushed out from the middle, it lay along her arm; a bunch out past it, a little)
      if (plait) { if (k > 3) for (let t = 0; t < 16 && short() > 0; t++) q[2] += 0.007; } else if (k > 2) { const by = Math.min(0.03, Math.max(0, short())) / Math.hypot(q[0], q[2]); q[0] *= 1 + by; q[2] *= 1 + by; }
      return q;
    });
  };
  for (const to1 of h.two ? [1, -1] : [0]) {
    const spare = to1 > 0 ? left() / 2 : 0, room = () => left() - spare;
    const T = plait ? TIES.braid : TIES.pony, low = h.to + (plait ? 0.07 : 0.10) * (0.5 - long) * 1.2, line: V3[] = plait
      ? [[0, T[1] + 0.012, T[2] + 0.006], [0, T[1] - 0.02, T[2] - 0.012], [0, 1.56, -0.095], [0, 1.50, -0.10], [0, 1.43, -0.10], [0, 1.37, -0.10], [0, low, -0.10]]
      : [[0, T[1], T[2] + 0.004], [0, T[1] + 0.008, T[2] - 0.024], [0, T[1] - 0.026, T[2] - 0.040], [0, 1.61, T[2] - 0.030], [0, 1.55, T[2] - 0.022], [0, 1.49, T[2] - 0.018], [0, low, T[2] - 0.016]];
    const girth = (plait ? [0.012, 0.017, 0.019, 0.018, 0.016, 0.013, 0.006] : [0.010, 0.017, 0.025, 0.028, 0.026, 0.020, 0.007]).map(g => g * h.full * (0.88 + 0.26 * long));
    const side = (r() - 0.5) * 0.05, path = to1 ? beside(to1, low, girth) : line.map((p, k) => { const q = real(p[0] + side * ease(1.60, 1.40, p[1]) + (plait ? 0 : h.wave * Math.sin(k * 1.9 + seed)), p[1], p[2]); const by = -off(0, q[1]) - girth[k]! * (plait ? 0.75 : 0.95) - (plait ? 0.002 : 0.005); q[2] = k < 2 ? 0.004 - behind(q[1]) - k * 0.026 : mix(Math.min(q[2], by), Math.min(by, -0.06), k < 4 ? 0 : k < 5 ? 0.5 : 0.85); return q; });
    const along = (t: number): [V3, number] => {
      // (a smooth line through them)
      const x = t * (path.length - 1), k = Math.min(path.length - 2, Math.floor(x)), f = x - k, p = (i: number) => path[Math.min(path.length - 1, Math.max(0, i))]!, a = p(k - 1), b = p(k), c = p(k + 1), d = p(k + 2);
      return [[0, 1, 2].map(q => 0.5 * (2 * b[q]! + (c[q]! - a[q]!) * f + (2 * a[q]! - 5 * b[q]! + 4 * c[q]! - d[q]!) * f * f + (3 * b[q]! - a[q]! - 3 * c[q]! + d[q]!) * f * f * f)) as V3, mix(girth[k]!, girth[k + 1]!, f)];
    };
    /** a place on it: `t` down it, `a` round it (0: straight back), `k` times its girth out */
    const on = (t: number, a: number, k: number): V3 => { const [c, g] = along(t), d = unit(less(along(Math.min(1, t + 0.03))[0], along(Math.max(0, t - 0.03))[0])), X: V3 = unit(cross(d, [0, 0.3, -1])), Z = cross(X, d); return add(add(c, X, Math.sin(a) * g * k), Z, Math.cos(a) * g * k * (plait ? 0.72 : 0.9) * (Z[2] < 0 || to1 ? 1 : -1)); };
    const cols = [8, 6, 5, 4][level]!, rows = [10, 7, 5, 4][level]!, thin = level === 3 ? 1 : plait ? 0.86 : 0.97;
    surface(Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: cols + 1 }, (_, j) => on(i / rows, (j / cols) * TAU, thin))), i => (level === 3 ? 1 : mix(1, 0.4, ease(rows - 1.3, rows, i))), () => (plait ? 0.55 : 0.68), undefined, true);
    if (level === 3) continue;
    if (plait) {
      // three strands over one another: seen from outside, each comes over from a side and goes in under the next at the middle
      const many = [13, 9, 6][level]!, steps = [4, 3, 2][level]!;
      for (let k = 0; k < many * 2 && room() > steps * 2; k++) {
        const s = k % 2 ? 1 : -1, t0 = 0.05 + (k / (many * 2)) * 0.86, by = 1.9 / many;
        for (const x of level < 2 ? [0, 1] : [0]) {
          const p = Array.from({ length: steps + 1 }, (_, i) => { const f = i / steps; return on(t0 + by * f + x * 0.016, s * mix(1.9, -0.25, f), 0.92 + 0.34 * Math.sin(Math.PI * Math.min(1, f * 0.85 + 0.15))); });
          ribbon(p, p.map(q => unit(less(q, along(Math.min(1, t0 + by * 0.5))[0]))), (0.019 - 0.004 * x) * [1, 1.2, 1.5][level]!, tone(), x ? 0.85 : 1, 0.95);
        }
      }
      continue;
    }
    const steps = [6, 4, 3][level]!;
    for (let k = 0; room() > steps * 2; k++) {
      const a = (((k * 0.618034) % 1) * 2 - 1) * 2.6, t0 = r() < 0.6 ? 0 : r() * 0.4, t1 = 0.84 + 0.16 * r(), up = 1 + 0.10 * r(), way = (r() - 0.5) * 0.7;
      const p = Array.from({ length: steps + 1 }, (_, i) => { const f = i / steps; return on(mix(t0, t1, f), a + way * f, up + (i === steps ? 0.15 * r() : 0) - (i === 0 ? 0.12 : 0)); });
      ribbon(p, p.map((q, i) => unit(less(q, along(mix(t0, t1, i / steps))[0]))), 0.015 * [1, 1.4, 2][level]!, tone(), mix(0.85, 1, r()), 0.8);
    }
  }
}
