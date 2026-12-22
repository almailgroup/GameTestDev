/**
 * The asphalt's edge made into a line a kerb can follow, before its corners are curved (sides.ts):
 * the snags left where two pieces of asphalt meet are taken out; ground too narrow for two kerbs back
 * to back (where a median runs out to nothing) is asphalt, the median ending in a round nose where it's
 * wide enough; and where the road steps out or in to another's width, the kerb runs over in a long easy
 * curve. Asphalt is only ever added: what's between the old line and the new comes back as `fills`.
 * (The asphalt is on the left, going along.)
 */
import { type Fine, len2 } from "./curves";
import { KERB_W } from "./style";

export type P3 = [number, number, number];

/** ground narrower than this has no room for its two kerbs, m */
const NARROW = KERB_W * 2 + 0.04;
/** a bump of ground no wider than this, m */
const BUMP = 1.2;
/** how far a line may run past where it goes on from and come back, m: the snag's taken out */
const SNAG = 1.3;
/** a kerb shorter than this, all of it, is a scrap: none, m */
const SCRAP = 1.2;
/** what turns this much, the bends within a stride of each other together, is a step's corner; a step's two leave the way it goes within so much (more where it's at a side street's corner) */
const CORNER = 18 * Math.PI / 180, NET = 26 * Math.PI / 180, NET_IN = -80 * Math.PI / 180;
/** a step's two corners are at most so far apart, m, and a notch in a bend's outside is at most so wide; how long the curve over a step is: so many times as far as it steps, between these */
const APART = 6, NOTCH = 9, EASE = 9, EASE_MIN = 5, EASE_MAX = 16;

const dist = (a: P3, b: P3) => len2(b[0] - a[0], b[1] - a[1]);
const mix = (a: P3, b: P3, f: number): P3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
function turn(a: P3, b: P3, c: P3): number {
  const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1];
  return Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
}

/**
 * The line tidied, or null if nothing of it is left. `taken`: whether a place is another road's (the curve over a step keeps
 * a kerb's width off it); `ends`: whether an open line may be a scrap (not where the next tile has the rest); `round` gets the noses'
 * points, curved already.
 */
export function kerbLine(pts: P3[], closed: boolean, fine: Fine, fills: P3[][], taken: (x: number, z: number, y: number) => boolean, ends: boolean, round: Set<P3>): P3[] | null {
  let p = unsnag(pts, closed);
  const L = p.length ? around(p) - (closed ? 0 : dist(p[p.length - 1]!, p[0]!)) : 0;
  if (p.length < (closed ? 3 : 2) || (L < SCRAP * (closed ? 2 : 1) && (closed || ends))) { if (closed && p.length > 2) fills.push(p); return null; }
  let turned = false;
  for (let k = closed ? 0 : 1; k < (closed ? p.length : p.length - 1) && !turned; k++) turned = Math.abs(turn(p[(k + p.length - 1) % p.length]!, p[k]!, p[(k + 1) % p.length]!)) > CORNER / 2;
  if (!turned) return p;
  const q = noses(p, closed, fine, fills, round);
  if (!q) return null;
  p = q;
  if (closed && around(p) < SCRAP * 3) { fills.push(p); return null; }
  // (a ring begins anywhere: from the middle of its longest stretch, no step runs over its end)
  if (closed) { let far = 0, at = 0; p.forEach((a, k) => { const d = dist(a, p[(k + 1) % p.length]!); if (d > far) { far = d; at = k; } }); p.push(...p.splice(0, at + 1)); }
  bumps(p, fills);
  // (a notch in a corner is gone round first; one between two steps goes with them; what they leave of one is gone round, and may leave a step)
  notches(p, closed, fine, fills, 45 * Math.PI / 180);
  steps(p, closed, fine, fills, taken);
  if (notches(p, closed, fine, fills, 0.1)) steps(p, closed, fine, fills, taken);
  return unsnag(p, closed);
}

/** how long a line is, and back to where it began, m */
const around = (p: P3[]) => p.reduce((l, a, k) => l + dist(a, p[(k + 1) % p.length]!), 0);

/** short spikes, out and back again, taken out */
function unsnag(pts: P3[], closed: boolean): P3[] {
  const p = pts.slice();
  for (let k = 0; k < p.length && p.length > 2;) {
    const n = p.length;
    if (!closed && (k === 0 || k === n - 1)) { k++; continue; }
    const a = p[(k + n - 1) % n]!, b = p[k]!, c = p[(k + 1) % n]!;
    if (Math.min(dist(a, b), dist(b, c)) > SNAG || Math.abs(turn(a, b, c)) < 2.6) { k++; continue; }
    p.splice(k, 1);
    k = Math.max(0, k - 2);
  }
  return p;
}

/** a line's part from a point of it on, one way or the other, as far as `most` metres */
function away(p: P3[], closed: boolean, from: number, way: 1 | -1, most: number): P3[] {
  const n = p.length, out = [p[from]!];
  let L = 0;
  for (let q = 1; q < n && L < most; q++) {
    const k = from + q * way;
    if (!closed && (k < 0 || k >= n)) break;
    const c = p[((k % n) + n) % n]!;
    L += dist(out[out.length - 1]!, c);
    out.push(c);
  }
  return out;
}

/** the nearest place on a line to a point (from one of its points to another, of the last stretch only so much): how far off, which of its stretches, how far along that */
function nearest(l: P3[], a: P3, from: number, to: number, last = 1): { d: number; k: number; f: number } {
  let best = { d: Infinity, k: from, f: 0 };
  for (let k = from; k < Math.min(to, l.length - 1); k++) {
    const b = l[k]!, c = l[k + 1]!, dx = c[0] - b[0], dz = c[1] - b[1], f = Math.max(0, Math.min(k === to - 1 ? Math.max(0, last) : 1, 1, ((a[0] - b[0]) * dx + (a[1] - b[1]) * dz) / (dx * dx + dz * dz || 1))), d = len2(b[0] + dx * f - a[0], b[1] + dz * f - a[1]);
    if (d < best.d) best = { d, k, f };
  }
  return best;
}

/** every sharp end of open ground cut back to where it has room for two kerbs, and rounded there; null if none of it has */
function noses(p: P3[], closed: boolean, fine: Fine, fills: P3[][], done: Set<P3>): P3[] | null {
  for (let k = 0; k < p.length; k++) {
    const n = p.length;
    if (done.has(p[k]!) || (!closed && (k === 0 || k === n - 1))) continue;
    // (round the ground's end: about turned back within a kerb's width or two)
    const at = (i: number) => p[((i % n) + n) % n]!, inLine = (i: number) => closed || (i > 0 && i < n - 1);
    let t = turn(at(k - 1), at(k), at(k + 1)), d = 0, j = k;
    if (t > -0.35) continue;
    while (t > -2 && j - k < 6 && inLine(j + 1)) { d += dist(at(j), at(j + 1)); if (d > NARROW + 0.1) break; j++; t += turn(at(j - 1), at(j), at(j + 1)); }
    if (t > -2) continue;
    const back = away(p, closed, k, -1, 400), on = away(p, closed, j % n, 1, 400);
    // (side by side from there: how far till they're wide enough apart)
    let A: P3 | null = null, B: P3 | null = null, ia = 0, ib = 0, from = 0, narrow = false, gone = 0;
    // (both are about as far from the end; round a ring, the one isn't to be measured against itself come round, and where they meet it's all been narrow)
    const lens = [0], all = closed ? around(p) - d : Infinity;
    for (let q = 1; q < on.length; q++) lens.push(lens[q - 1]! + dist(on[q - 1]!, on[q]!));
    const beside = (c: P3, s: number) => {
      const most = Math.min(s * 1.3 + 2, all - s - 0.7);
      let to = Math.max(0, from - 1) + 1;
      while (to < on.length - 1 && to < from + 14 && lens[to]! < most) to++;
      return nearest(on, c, Math.max(0, from - 1), to, (most - lens[to - 1]!) / (lens[to]! - lens[to - 1]! || 1));
    };
    walk: for (let i = 0; i + 1 < back.length; i++) {
      const a = back[i]!, b = back[i + 1]!, l = dist(a, b), m = Math.max(1, Math.ceil(l));
      for (let q = i ? 1 : 0; q <= m; q++) {
        const h = beside(mix(a, b, q / m), gone + l * q / m);
        if (gone + l * q / m + lens[h.k]! + (lens[h.k + 1]! - lens[h.k]!) * h.f > all - 1.5) break walk;
        if (h.d < NARROW) { narrow = true; from = Math.max(from, h.k); continue; }
        // (between here and the last)
        let lo = Math.max(0, q - 1) / m, hi = q / m;
        for (let s = 0; s < 7; s++) { const f = (lo + hi) / 2; if (beside(mix(a, b, f), gone + l * f).d < NARROW) lo = f; else hi = f; }
        A = mix(a, b, hi); ia = i;
        const e = beside(A, gone + l * hi);
        B = mix(on[e.k]!, on[e.k + 1]!, e.f); ib = e.k;
        break walk;
      }
      gone += l;
    }
    // (nor a corner that's only sharp: that's curved by its own radius, sides.ts)
    if (!narrow || (A && j === k && t > -2.5 && dist(p[k]!, A) < 1)) continue;
    if (!A || !B) {
      if (closed) { fills.push(p); return null; }
      // (an open line's one side beside the other to its very end, at the tile's edge or a road's mouth: what's left is the other from there on)
      const end = back[back.length - 1]!, e = nearest(on, end, 0, on.length - 1), at = mix(on[e.k]!, on[e.k + 1]!, e.f), rest = [at, ...on.slice(e.k + 1)];
      fills.push([...back.slice().reverse(), ...p.slice(k + 1, j), ...on.slice(j > k ? 0 : 1, e.k + 1), at]);
      let left = 0;
      for (let q = 0; q + 1 < rest.length; q++) left += dist(rest[q]!, rest[q + 1]!);
      if (left < SCRAP) return null;
      p = rest;
      k = -1;
      continue;
    }
    if (ia + ib + 1 + (j - k) >= n) { if (closed) { fills.push(p); return null; } continue; }
    // the nose: half round, ahead of the line across
    const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2, r = dist(A, B) / 2, a0 = Math.atan2(A[1] - mz, A[0] - mx), m = fine === 0 ? 6 : 4, nose: P3[] = [];
    for (let q = 0; q <= m; q++) { const a = a0 - Math.PI * q / m; nose.push([mx + Math.cos(a) * r, mz + Math.sin(a) * r, A[2] + (B[2] - A[2]) * q / m]); }
    for (const q of nose) done.add(q);
    // (what's cut away: from A along the old line round to B, and back by the nose)
    const old: P3[] = [A];
    for (let q = ia; q >= 0; q--) old.push(back[q]!);
    for (let q = k + 1; q < j; q++) old.push(at(q));
    for (let q = j > k ? 0 : 1; q <= ib; q++) old.push(on[q]!);
    old.push(B, ...nose.slice(1, -1).reverse());
    if (old.length > 2) fills.push(old);
    // (the line anew: from past B round to before A, then the nose)
    const rest: P3[] = [];
    if (closed) {
      for (let q = j + ib + 1; q <= k - ia - 1 + n; q++) rest.push(at(q));
      p = [...nose, ...rest];
      k = nose.length - 1;
    } else {
      const head = p.slice(0, k - ia);
      p = [...head, ...nose, ...p.slice(j + ib + 1)];
      k = head.length + nose.length - 1;
    }
  }
  return p;
}

const ease = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

/** the corners in a line, those within a stride of each other together: from which of its points to which, and how much it turns there */
interface Bend { i: number; j: number; a: number }
function bends(p: P3[], closed: boolean): Bend[] {
  const n = p.length, out: Bend[] = [];
  for (let k = closed ? 0 : 1; k < (closed ? n : n - 1); k++) {
    const a = turn(p[(k + n - 1) % n]!, p[k]!, p[(k + 1) % n]!), l = out[out.length - 1];
    if (Math.abs(a) < 0.05) continue;
    if (l && l.a * a > 0 && k - l.j <= 2 && dist(p[l.j]!, p[k]!) < 1.3) { l.j = k; l.a += a; } else out.push({ i: k, j: k, a });
  }
  return out.filter(b => Math.abs(b.a) > CORNER);
}

/** ground that sticks out into the road less than a stride, and no wider, on a line that otherwise goes on: none (in place) */
function bumps(p: P3[], fills: P3[][]): void {
  for (let i = 1; i + 3 < p.length; i++) {
    let L = dist(p[i]!, p[i + 1]!);
    for (let j = i + 2; j + 1 < p.length; j++) {
      L += dist(p[j - 1]!, p[j]!);
      if (L > BUMP * 3) break;
      const A = p[i]!, B = p[j]!, D = dist(A, B), net = turn(A, [A[0] * 2 - p[i - 1]![0], A[1] * 2 - p[i - 1]![1], 0], [A[0] * 2 - p[i - 1]![0] + p[j + 1]![0] - B[0], A[1] * 2 - p[i - 1]![1] + p[j + 1]![1] - B[1], 0]);
      if (D > BUMP || L < D * 1.2 + 0.1 || Math.abs(net) > 0.9) continue;
      let a = 0;
      for (let k = i, q = j; k <= j; q = k++) a += p[q]![0] * p[k]![1] - p[k]![0] * p[q]![1];
      if (a > -0.02) continue;
      fills.push(p.slice(i, j + 1));
      p.splice(i + 1, j - i - 1);
      i = Math.max(0, i - 2);
      break;
    }
  }
}

/** a notch in the outside of a bend that turns `least` or more, where two roads' edges stop short of each other: the kerb goes round it (in place) */
function notches(p: P3[], closed: boolean, fine: Fine, fills: P3[][], least: number): boolean {
  let any = false;
  for (let guard = 0, from = 0; guard < 20; guard++) {
    const B = bends(p, closed);
    let q = from, more = 0;
    for (; q + 2 < B.length; more ? (more = 0, q++) : more = 1) {
      // (in, back, and in again; it may turn in or back at two places)
      const c = B[q + 2 + more], a = B[q]!, b = B[q + 1]!, mid = more ? B[q + 2]! : b;
      if (!c || a.a < 0 || c.a < 0 || Math.min(b.a, mid.a) > 0) continue;
      const A = p[a.i]!, C = p[c.j]!, D = dist(A, C), net = a.a + b.a + (more ? mid.a : 0) + c.a;
      // (one of a flight of steps, not a corner: theirs)
      if (least > 0.5 && [B[q - 1], B[q + 3 + more]].some((o, k) => o && o.a < -0.6 && dist(p[k ? o.i : o.j]!, k ? C : A) < APART)) continue;
      if (D > NOTCH || D < 0.1 || net < least || net > 2.4 || a.i < 1 || c.j + 1 >= p.length) continue;
      const u = p[a.i - 1]!, v = p[c.j + 1]!, lu = dist(u, A) || 1, lv = dist(C, v) || 1, ux = (A[0] - u[0]) / lu, uz = (A[1] - u[1]) / lu, vx = (v[0] - C[0]) / lv, vz = (v[1] - C[1]) / lv, dx = (C[0] - A[0]) / D, dz = (C[1] - A[1]) / D;
      // (round the outside: both roads' ways lie outside the line across)
      if (ux * dz - uz * dx < 0 || dx * vz - dz * vx < 0) continue;
      const h = D * (0.33 + 0.1 * net), m = Math.max(2, Math.ceil(net / (fine === 0 ? 0.21 : 0.35))), line: P3[] = [];
      for (let s = 1; s < m; s++) {
        const t = s / m, e = 1 - t, b0 = e * e * e, b1 = 3 * e * e * t, b2 = 3 * e * t * t, b3 = t * t * t;
        line.push([b0 * A[0] + b1 * (A[0] + ux * h) + b2 * (C[0] - vx * h) + b3 * C[0], b0 * A[1] + b1 * (A[1] + uz * h) + b2 * (C[1] - vz * h) + b3 * C[1], A[2] + (C[2] - A[2]) * t]);
      }
      fills.push([...p.slice(a.i, c.j + 1), ...line.slice().reverse()]);
      p.splice(a.i + 1, c.j - a.i - 1, ...line);
      any = true;
      break;
    }
    if (q + 2 >= B.length) break;
    from = q;
  }
  return any;
}

/** every step in a line run over in a curve along its narrower side (in place) */
function steps(p: P3[], closed: boolean, fine: Fine, fills: P3[][], taken: (x: number, z: number, y: number) => boolean): void {
  for (let guard = 0, skip = 0; guard < 40; guard++) {
    const B = bends(p, closed);
    let done = true;
    for (let q = skip; q + 1 < B.length; q++) {
      const b = B[q]!, c = B[q + 1]!;
      let g = 0;
      // (all of it, the corners' own curves too: a long curve that ends in a corner is no step)
      for (let k = b.i; k < c.j; k++) g += dist(p[k]!, p[k + 1]!);
      if (b.a * c.a > 0 || g > APART || b.a + c.a > NET || b.a + c.a < NET_IN) continue;
      // (in to the narrower road past it; or, from that side, out)
      const way = b.a > 0 ? 1 : -1, W = way > 0 ? b.i : c.j, N = way > 0 ? c.j : b.i;
      const run = over(p, W, N, way, fine, taken);
      if (!run) { skip = q + 1; continue; }
      const { line, last } = run, lo = Math.min(W, last), hi = Math.max(W, last);
      const old = p.slice(lo, hi + 1), now = way > 0 ? line : line.slice().reverse();
      fills.push([...old, ...now.slice(1, -1).reverse()]);
      p.splice(lo, hi - lo + 1, ...now);
      skip = q;
      done = false;
      break;
    }
    if (done) return;
  }
}

/** the curve from a step's outer corner over to the line past its inner one (from the one to the other), and the point of the line it ends at; null if there's no room */
function over(p: P3[], W: number, N: number, way: 1 | -1, fine: Fine, taken: (x: number, z: number, y: number) => boolean): { line: P3[]; last: number } | null {
  const n = p.length, A = p[W]!, C = p[N]!;
  // the narrower side from its corner on: as far as it's one easy line
  const side: P3[] = [C], at = [0];
  for (let k = N + way; k >= 0 && k < n; k += way) {
    const l = at[at.length - 1]! + dist(side[side.length - 1]!, p[k]!);
    side.push(p[k]!); at.push(l);
    const o = p[k + way];
    if (l > EASE_MAX + 2 || !o || Math.abs(turn(p[k - way]!, p[k]!, o)) > CORNER) break;
  }
  if (side.length < 2) return null;
  const S = side[1]!, l0 = at[1]! || 1, ux = (S[0] - C[0]) / l0, uz = (S[1] - C[1]) / l0;
  // (outward is to the right going along: how far out the step is, and how far before the corner)
  const out = (dx: number, dz: number): [number, number] => [dz * way, -dx * way], [ox, oz] = out(ux, uz);
  const d = (A[0] - C[0]) * ox + (A[1] - C[1]) * oz, e = Math.max(-2, -((A[0] - C[0]) * ux + (A[1] - C[1]) * uz)), all = at[at.length - 1]!;
  if (d < 0.12 || d > 5) return null;
  const T = Math.min(all * 0.97, Math.max(EASE_MIN, Math.min(EASE_MAX, d * EASE)) - Math.max(0, e));
  if (T < Math.max(1, d * 0.8)) return null;
  const m = fine === 0 ? 7 : 5, line: P3[] = [A];
  let k = 1;
  const put = (s: number) => {
    while (k < side.length - 1 && at[k]! < s) k++;
    const a = side[k - 1]!, b = side[k]!, l = at[k]! - at[k - 1]! || 1, q = mix(a, b, (s - at[k - 1]!) / l), [nx, nz] = out((b[0] - a[0]) / l, (b[1] - a[1]) / l), f = d * (1 - ease((s + e) / (T + e)));
    line.push([q[0] + nx * f, q[1] + nz * f, q[2]]);
    return f < 0.05 || !taken(q[0] + nx * (f + NARROW), q[1] + nz * (f + NARROW), q[2]);
  };
  for (let q = 0; q <= m; q++) { const s = -e + (T + e) * q / m; if (s > Math.max(0.05, -e + 0.3) && !put(s)) return null; }
  // (and on along the line from where it's back on it)
  let last = 1;
  while (last < side.length - 1 && at[last]! < T + 0.05) last++;
  line.push(side[last]!);
  return { line, last: N + last * way };
}
