// One closed skin round a car, for the traffic's cheaper bodies.
//
// A model is thousands of loose pieces (panels, seals, clips, lettering, the grille's bars), each
// with open edges and a gap round it. Simplified as they are to a tenth or a thirtieth of their
// triangles, the pieces come apart: holes, floating shards. So the middling and the far body are
// made of a new skin first: the space round the car that can be seen from outside, along straight
// lines from all round and above (gaps too narrow to matter closed), its boundary meshed on a grid,
// each corner then moved onto the model's own surface and given what that surface is there (paint,
// glass, a lamp, its colour, its shading). It has no holes and no loose pieces, so it can be
// simplified a long way and stay whole.

import { cross, norm } from "./lib.mjs";

/** the ways it's looked at: all round, level to steep, and straight down */
function ways(round) {
  const out = round ? [[0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0]] : [[0, -1, 0]];
  // (a wheel, seen from every side)
  if (round) for (const el of [-0.9, -0.35, 0.35, 0.9]) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; out.push([Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el)]); }
  else for (const [el, n] of [[0, 14], [0.28, 12], [0.65, 12], [1.15, 6]]) for (let i = 0; i < n; i++) {
    const a = ((i + (el === 0.28 || el === 1.15 ? 0.5 : 0)) / n) * Math.PI * 2;
    out.push([Math.sin(a) * Math.cos(el), -Math.sin(el), Math.cos(a) * Math.cos(el)]);
  }
  return out;
}

/** the nearest place on a triangle (corners a, b, c in the flat array P at o) to a point: [its weights at b and c, its distance squared] */
function closest(P, o, x, y, z, out) {
  const ax = P[o], ay = P[o + 1], az = P[o + 2], abx = P[o + 3] - ax, aby = P[o + 4] - ay, abz = P[o + 5] - az, acx = P[o + 6] - ax, acy = P[o + 7] - ay, acz = P[o + 8] - az;
  const apx = x - ax, apy = y - ay, apz = z - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let v = 0, w = 0;
  if (d1 <= 0 && d2 <= 0) { v = 0; w = 0; } else {
    const bb = abx * abx + aby * aby + abz * abz, bc = abx * acx + aby * acy + abz * acz, cc = acx * acx + acy * acy + acz * acz;
    const d3 = d1 - bb, d4 = d2 - bc, d5 = d1 - bc, d6 = d2 - cc;
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) v = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3 || 1);
    else if (d6 >= 0 && d5 <= d6) w = 1;
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6 || 1);
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + (d5 - d6) || 1); v = 1 - w; }
    else { const k = 1 / (va + vb + vc || 1); v = vb * k; w = vc * k; }
  }
  const dx = apx - abx * v - acx * w, dy = apy - aby * v - acy * w, dz = apz - abz * v - acz * w;
  out[0] = v; out[1] = w; out[2] = dx * dx + dy * dy + dz * dz;
  return out;
}

/**
 * The skin of `tris` (build.mjs's coloured triangles: `part`, `gloss`, `glow`, three corners with
 * place, normal and colour, which may have more numbers after its three: traffic.mjs's surfaces), on a grid `size` m fine, gaps up to about `gap` m wide closed
 * (`round`: seen from every side, from below too; `thick`: which of them, a panel seen on both sides, by the wheels say, count as
 * a cell thick, or there'd be a hole in the skin). The same kind of triangles back.
 */
export function skin(tris, { size = 0.02, gap = 0.024, round = false, thick = null } = {}) {
  const n = tris.length, P = new Float32Array(n * 9), G = new Float32Array(n * 3);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  tris.forEach((t, i) => {
    for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { const x = t.v[k].p[a]; P[i * 9 + k * 3 + a] = x; if (x < lo[a]) lo[a] = x; if (x > hi[a]) hi[a] = x; }
    const o = i * 9, g = norm(cross([P[o + 3] - P[o], P[o + 4] - P[o + 1], P[o + 5] - P[o + 2]], [P[o + 6] - P[o], P[o + 7] - P[o + 1], P[o + 8] - P[o + 2]]));
    G[i * 3] = g[0]; G[i * 3 + 1] = g[1]; G[i * 3 + 2] = g[2];
  });
  for (let a = 0; a < 3; a++) { lo[a] -= size * 2.5; hi[a] += size * 2.5; }
  const N = [0, 1, 2].map(a => Math.ceil((hi[a] - lo[a]) / size) + 1), [nx, ny, nz] = N;
  const at = (i, j, k) => (k * ny + j) * nx + i;
  const open = new Uint8Array(nx * ny * nz);

  // ---- what can be seen into from outside
  const px = size * 0.6, mid = [0, 1, 2].map(a => (lo[a] + hi[a]) / 2), rad = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + px * 4;
  const W = Math.ceil((rad * 2) / px), zb = new Float32Array(W * W), zc = new Float32Array(W * W), R = Math.max(1, Math.round(gap / 2 / px));
  for (const f0 of ways(round)) {
    const f = norm(f0), up = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], r = norm(cross(up, f)), u = cross(f, r);
    zb.fill(Infinity);
    for (let t = 0; t < n; t++) {
      const o = t * 9, q = [];
      for (let k = 0; k < 9; k += 3) {
        const x = P[o + k] - mid[0], y = P[o + k + 1] - mid[1], z = P[o + k + 2] - mid[2];
        q.push((x * r[0] + y * r[1] + z * r[2] + rad) / px, (x * u[0] + y * u[1] + z * u[2] + rad) / px, x * f[0] + y * f[1] + z * f[2]);
      }
      fill(q, W, zb);
    }
    // (narrow gaps closed: each place as near as the nearest thing within half a gap of it)
    slide(zb, zc, W, R);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
      const y = lo[1] + j * size - mid[1], z = lo[2] + k * size - mid[2];
      let a = (y * r[1] + z * r[2] + rad + (lo[0] - mid[0]) * r[0]) / px, b = (y * u[1] + z * u[2] + rad + (lo[0] - mid[0]) * u[0]) / px, d = y * f[1] + z * f[2] + (lo[0] - mid[0]) * f[0];
      const da = r[0] * size / px, db = u[0] * size / px, dd = f[0] * size;
      let o = at(0, j, k);
      for (let i = 0; i < nx; i++, o++, a += da, b += db, d += dd) if (!open[o] && d < zb[(b | 0) * W + (a | 0)]) open[o] = 1;
    }
  }

  if (thick) for (let t = 0; t < n; t++) {
    if (!thick(tris[t])) continue;
    const o = t * 9, N = tris[t].v, e = [0, 1, 2].map(k => Math.hypot(...[0, 1, 2].map(a => P[o + k * 3 + a] - P[o + ((k + 1) % 3) * 3 + a]))), m = Math.max(1, Math.ceil(Math.max(...e) / (size * 0.5)));
    for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) {
      const w = [1 - (i + j) / m, i / m, j / m], g = norm([0, 1, 2].map(a => N[0].n[a] * w[0] + N[1].n[a] * w[1] + N[2].n[a] * w[2]));
      const q = [0, 1, 2].map(a => Math.round((P[o + a] * w[0] + P[o + 3 + a] * w[1] + P[o + 6 + a] * w[2] - g[a] * size * 0.75 - lo[a]) / size));
      open[at(...q)] = 0;
    }
  }

  // ---- its boundary: a corner in each cell the boundary crosses, a face across each grid line it cuts
  const cell = new Int32Array(nx * ny * nz).fill(-1), V = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = at(i, j, k), c = [open[o], open[o + 1], open[o + nx], open[o + nx + 1], open[o + nx * ny], open[o + nx * ny + 1], open[o + nx * ny + nx], open[o + nx * ny + nx + 1]];
    const s = c[0] + c[1] + c[2] + c[3] + c[4] + c[5] + c[6] + c[7];
    if (s === 0 || s === 8) continue;
    let x = 0, y = 0, z = 0, m = 0;
    for (const [a, b, ex, ey, ez] of EDGES) if (c[a] !== c[b]) { x += ex; y += ey; z += ez; m++; }
    cell[o] = V.length / 3;
    V.push(lo[0] + (i + x / m) * size, lo[1] + (j + y / m) * size, lo[2] + (k + z / m) * size);
  }
  const F = [];
  const quad = (a, b, c, d, way) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (way) F.push(a, b, c, a, c, d); else F.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = at(i, j, k), s = open[o];
    if (s !== open[o + 1]) quad(cell[o - nx - nx * ny], cell[o - nx * ny], cell[o], cell[o - nx], !s);
    if (s !== open[o + nx]) quad(cell[o - 1 - nx * ny], cell[o - nx * ny], cell[o], cell[o - 1], !!s);
    if (s !== open[o + nx * ny]) quad(cell[o - 1 - nx], cell[o - nx], cell[o], cell[o - 1], !s);
  }

  // ---- onto the model's own surface
  const find = nearest(P, n, lo, hi, size * 1.5);
  const nv = V.length / 3, vn = new Float32Array(nv * 3);
  const normals = () => {
    vn.fill(0);
    for (let t = 0; t < F.length; t += 3) {
      const a = F[t] * 3, b = F[t + 1] * 3, c = F[t + 2] * 3;
      const g = cross([V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]], [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]]);
      for (const i of [a, b, c]) { vn[i] += g[0]; vn[i + 1] += g[1]; vn[i + 2] += g[2]; }
    }
    for (let i = 0; i < nv * 3; i += 3) { const l = Math.hypot(vn[i], vn[i + 1], vn[i + 2]) || 1; vn[i] /= l; vn[i + 1] /= l; vn[i + 2] /= l; }
  };
  normals();
  /** the surface there: the nearest triangle, one facing about the same way (or the other: many are drawn both sides) before one edge on */
  const hit = (x, y, z, g, reach) => find(x, y, z, reach, (t, d2) => d2 + (1 - Math.abs(G[t * 3] * g[0] + G[t * 3 + 1] * g[1] + G[t * 3 + 2] * g[2])) ** 2 * size * size * 1.5);
  const free = [];
  for (let i = 0; i < nv; i++) {
    const o = i * 3, h = hit(V[o], V[o + 1], V[o + 2], [vn[o], vn[o + 1], vn[o + 2]], size * 2.2);
    if (!h) { free.push(i); continue; }
    const p = place(P, h);
    // (never through to the far side of a thin thing: at most along to it)
    V[o] = p[0]; V[o + 1] = p[1]; V[o + 2] = p[2];
  }
  // (a corner with nothing near it (across a closed gap): evened out with those round it)
  if (free.length) {
    const near = new Map(free.map(i => [i, new Set()]));
    for (let t = 0; t < F.length; t += 3) for (let k = 0; k < 3; k++) near.get(F[t + k])?.add(F[t + (k + 1) % 3]).add(F[t + (k + 2) % 3]);
    for (let it = 0; it < 6; it++) for (const [i, s] of near) {
      if (!s.size) continue;
      const m = [0, 0, 0];
      for (const j of s) for (let a = 0; a < 3; a++) m[a] += V[j * 3 + a] / s.size;
      for (let a = 0; a < 3; a++) V[i * 3 + a] = m[a];
    }
  }
  normals();

  // ---- what each face is, from the surface under its middle; odd ones out made as their neighbours are
  const nf = F.length / 3, kind = new Int32Array(nf), kinds = [], byKey = new Map(), of = new Array(nf);
  for (let t = 0; t < nf; t++) {
    const a = F[t * 3] * 3, b = F[t * 3 + 1] * 3, c = F[t * 3 + 2] * 3;
    const m = [0, 1, 2].map(x => (V[a + x] + V[b + x] + V[c + x]) / 3), g = norm([0, 1, 2].map(x => vn[a + x] + vn[b + x] + vn[c + x]));
    const h = of[t] = hit(...m, g, size * 6), s = tris[h ? h[0] : 0], key = s.part;
    let k = byKey.get(key);
    if (k === undefined) { byKey.set(key, k = kinds.length); kinds.push(s); }
    kind[t] = k;
  }
  /** the colour of a face that's a grille's bars and gaps together */
  const mix = new Map();
  // (a lamp down in a narrow slot between two dark blades is closed over with the slot: its colour brought up to the skin over it, till there's about as much of it as there was)
  const LAMP = p => p >= 3 && p <= 9, side = x => (x > 0 ? "left" : "right");
  /** each lamp of the model's (a kind, a side): its triangles, how much of it there is */
  const lamps = new Map();
  for (let t = 0; t < n; t++) if (LAMP(tris[t].part)) {
    const o = t * 9, key = `${tris[t].part} ${side(P[o] + P[o + 3] + P[o + 6])}`, l = lamps.get(key) ?? lamps.set(key, { part: tris[t].part, tris: [], area: 0 }).get(key);
    l.tris.push(t);
    l.area += Math.hypot(...cross([P[o + 3] - P[o], P[o + 4] - P[o + 1], P[o + 5] - P[o + 2]], [P[o + 6] - P[o], P[o + 7] - P[o + 1], P[o + 8] - P[o + 2]])) / 2;
  }
  const face = t => { const a = F[t * 3] * 3, b = F[t * 3 + 1] * 3, c = F[t * 3 + 2] * 3; return { m: [0, 1, 2].map(x => (V[a + x] + V[b + x] + V[c + x]) / 3), area: Math.hypot(...cross([0, 1, 2].map(x => V[b + x] - V[a + x]), [0, 1, 2].map(x => V[c + x] - V[a + x]))) / 2 }; };
  const have = new Map(), keyOf = (t, m) => `${kinds[kind[t]].part} ${side(m[0])}`;
  if (lamps.size) for (let t = 0; t < nf; t++) if (LAMP(kinds[kind[t]].part)) { const { m, area } = face(t), k = keyOf(t, m); have.set(k, (have.get(k) ?? 0) + area); }
  // (the smallest first: they've the least to spare)
  for (const [key, l] of [...lamps].sort((a, b) => a[1].area - b[1].area)) {
    if (l.area < 4e-4 || (have.get(key) ?? 0) >= Math.max(l.area * 0.4, 0.004)) continue;
    const LP = new Float32Array(l.tris.length * 9);
    l.tris.forEach((t, i) => LP.set(P.subarray(t * 9, t * 9 + 9), i * 9));
    const seek = nearest(LP, l.tris.length, lo, hi, size * 1.5), near = [];
    for (let t = 0; t < nf; t++) {
      const { m, area } = face(t), h = seek(...m, size * 3, (_, d) => d);
      if (h) { const q = place(LP, h); near.push({ t, h, m, area, d: Math.hypot(q[0] - m[0], q[1] - m[1], q[2] - m[2]) }); }
    }
    near.sort((a, b) => a.d - b.d);
    for (const f of near) {
      if ((have.get(key) ?? 0) >= Math.max(l.area * 0.7, 0.005)) break;
      const was = keyOf(f.t, f.m), other = lamps.get(was);
      // (not out of another lamp that has none too much itself)
      if (was === key || other && (have.get(was) ?? 0) - f.area < Math.max(other.area * 0.4, 0.004)) continue;
      if (other) have.set(was, have.get(was) - f.area);
      have.set(key, (have.get(key) ?? 0) + f.area);
      let q = byKey.get(l.part);
      if (q === undefined) { byKey.set(l.part, q = kinds.length); kinds.push(tris[l.tris[0]]); }
      kind[f.t] = q; of[f.t] = [l.tris[f.h[0]], f.h[1], f.h[2]];
    }
  }
  // (bright bars and the dark between them, a hand's width in: a grille. The skin lies over the bars, and
  // there aren't the faces to show them one by one: there it's all one metal, as bright as the bars and the
  // gaps between them are together, looked at square on)
  {
    const TRIM = 0, BRIGHT = 10, R = size * 3.5, bit = 0.006, views = [[2, 1], [2, -1], [0, 1], [0, -1], [1, 1]].map(([w, s]) => ({ w, s, u: (w + 1) % 3, v: (w + 2) % 3 }));
    let mixed = -1;
    for (const q of views) {
      const W = Math.ceil((hi[q.u] - lo[q.u]) / bit), H = Math.ceil((hi[q.v] - lo[q.v]) / bit), z = new Float32Array(W * H).fill(-Infinity), id = new Int32Array(W * H).fill(-1);
      for (let t = 0; t < n; t++) {
        const c = [0, 3, 6].map(k => [(P[t * 9 + k + q.u] - lo[q.u]) / bit, (P[t * 9 + k + q.v] - lo[q.v]) / bit, P[t * 9 + k + q.w] * q.s]), [A, B, C] = c, area = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
        if (Math.abs(area) < 1e-9) continue;
        for (let y = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(H - 1, Math.max(A[1], B[1], C[1])); y <= y1; y++) for (let x = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(W - 1, Math.max(A[0], B[0], C[0])); x <= x1; x++) {
          const X = x + 0.5 - A[0], Y = y + 0.5 - A[1], g = (X * (C[1] - A[1]) - (C[0] - A[0]) * Y) / area, h = ((B[0] - A[0]) * Y - X * (B[1] - A[1])) / area;
          if (g < 0 || h < 0 || g + h > 1) continue;
          const d = A[2] + g * (B[2] - A[2]) + h * (C[2] - A[2]);
          if (d > z[y * W + x]) { z[y * W + x] = d; id[y * W + x] = t; }
        }
      }
      const r = Math.ceil(R / bit);
      for (let t = 0; t < nf; t++) {
        const p = kinds[kind[t]].part;
        if (p !== TRIM && p !== BRIGHT || kinds[kind[t]].mixed) continue;
        const a = F[t * 3] * 3, b = F[t * 3 + 1] * 3, c = F[t * 3 + 2] * 3, g = [0, 1, 2].map(x => vn[a + x] + vn[b + x] + vn[c + x]);
        // (looked at from the side it faces)
        if (g[q.w] * q.s < 0.75 * Math.max(Math.abs(g[0]), Math.abs(g[1]), Math.abs(g[2]))) continue;
        const m = face(t).m, cx = Math.floor((m[q.u] - lo[q.u]) / bit), cy = Math.floor((m[q.v] - lo[q.v]) / bit), sum = [0, 0, 0, 0, 0];
        let all = 0;
        for (let y = Math.max(0, cy - r); y <= Math.min(H - 1, cy + r); y += 2) for (let x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x += 2) {
          if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
          all++;
          const o = y * W + x, i = id[o];
          if (i < 0) { sum[0]++; continue; }
          const k = tris[i], bright = k.part === BRIGHT;
          if (!bright && k.part !== TRIM || Math.abs(z[o] - m[q.w] * q.s) > 0.25) continue;
          sum[0]++; if (bright) sum[1]++;
          for (let e = 0; e < 3; e++) sum[2 + e] += (k.v[0].col[e] + k.v[1].col[e] + k.v[2].col[e]) / 3 * (bright ? 0.5 : 1);
        }
        const share = sum[1] / sum[0];
        if (sum[0] < all * 0.4 || !(share > 0.18 && share < 0.8)) continue;
        if (mixed < 0) { mixed = kinds.length; kinds.push({ part: TRIM, gloss: 0.45, glow: 0, mixed: true }); }
        kind[t] = mixed;
        mix.set(t, [2, 3, 4].map(e => sum[e] / sum[0]));
      }
    }
  }
  // (and there it's flat: a bar's front here, the back of a gap there, would shade as dents)
  if (mix.size) {
    const own = new Uint8Array(nv).fill(1), near = new Map();
    for (let t = 0; t < nf; t++) if (!kinds[kind[t]].mixed) for (let k = 0; k < 3; k++) own[F[t * 3 + k]] = 0;
    for (const t of mix.keys()) for (let k = 0; k < 3; k++) { const i = F[t * 3 + k]; if (own[i]) (near.get(i) ?? near.set(i, new Set()).get(i)).add(F[t * 3 + (k + 1) % 3]).add(F[t * 3 + (k + 2) % 3]); }
    for (let it = 0; it < 12; it++) for (const [i, s] of near) for (let a = 0; a < 3; a++) { let m = 0; for (const j of s) m += V[j * 3 + a]; V[i * 3 + a] = V[i * 3 + a] * 0.3 + 0.7 * m / s.size; }
    normals();
  }
  const edge = new Map(), next = new Int32Array(nf * 3).fill(-1);
  for (let t = 0; t < nf; t++) for (let k = 0; k < 3; k++) {
    const a = F[t * 3 + k], b = F[t * 3 + (k + 1) % 3], key = a < b ? a * nv + b : b * nv + a, e = edge.get(key);
    if (e === undefined) edge.set(key, t * 3 + k); else { next[t * 3 + k] = (e / 3) | 0; next[e] = t; }
  }
  for (let it = 0; it < 4; it++) for (let t = 0; t < nf; t++) {
    // (a lamp's own faces stay: a thin strip is all edge)
    if (LAMP(kinds[kind[t]].part)) continue;
    const s = [0, 1, 2].map(k => (next[t * 3 + k] < 0 ? kind[t] : kind[next[t * 3 + k]]));
    if (s[0] !== kind[t] && (s[0] === s[1] || s[0] === s[2])) kind[t] = s[0]; else if (s[1] !== kind[t] && s[1] === s[2]) kind[t] = s[1];
  }

  // (and little islands of one kind in another (a badge's corner, a bolt) are the kind round them: each
  // has an edge the simplifying has to keep; the lamps' stay)
  const seen = new Uint8Array(nf);
  for (let t = 0; t < nf; t++) {
    if (seen[t]) continue;
    const isle = [t], round = new Map(), k = kind[t];
    seen[t] = 1;
    for (let i = 0; i < isle.length; i++) for (let e = 0; e < 3; e++) {
      const o = next[isle[i] * 3 + e];
      if (o < 0) continue;
      if (kind[o] !== k) round.set(kind[o], (round.get(kind[o]) ?? 0) + 1);
      else if (!seen[o]) { seen[o] = 1; isle.push(o); }
    }
    if (isle.length >= 30 || !round.size || LAMP(kinds[k].part)) continue;
    const to = [...round].sort((a, b) => b[1] - a[1])[0][0];
    for (const i of isle) kind[i] = to;
  }

  // ---- the corners' shading and colour (one for each kind of face that meets there)
  const looks = new Map();
  const corner = (i, t) => {
    const key = i * 64 + kind[t];
    let v = looks.get(key);
    if (v) return v;
    const o = i * 3, k = kinds[kind[t]], g = [vn[o], vn[o + 1], vn[o + 2]];
    let h = hit(V[o], V[o + 1], V[o + 2], g, size * 3);
    if (!k.mixed && (!h || tris[h[0]].part !== k.part)) h = of[t] && tris[of[t][0]].part === k.part ? of[t] : h;
    let col = k.mixed ? [...(mix.get(t) ?? [0.12, 0.12, 0.125]), 0.42, 0.3, 0].slice(0, tris[0].v[0].col.length) : k.v[0].col, nn = g;
    if (h) {
      const s = tris[h[0]].v, w = [1 - h[1] - h[2], h[1], h[2]];
      if (tris[h[0]].part === k.part && !k.mixed) col = s[0].col.map((_, a) => w[0] * s[0].col[a] + w[1] * s[1].col[a] + w[2] * s[2].col[a]);
      const m = norm([0, 1, 2].map(a => w[0] * s[0].n[a] + w[1] * s[1].n[a] + w[2] * s[2].n[a])), d = m[0] * g[0] + m[1] * g[1] + m[2] * g[2];
      // (the model's own shading, turned outwards, where it's about the way the skin faces)
      if (Math.abs(d) > 0.6 && !k.mixed) nn = d > 0 ? m : m.map(x => -x);
    }
    looks.set(key, v = { p: [V[o], V[o + 1], V[o + 2]], n: nn, col });
    return v;
  };
  // (colours evened out with their neighbours' of the same kind: a grille's bars and gaps, a printed pattern, average out from afar)
  for (let t = 0; t < nf; t++) for (let k = 0; k < 3; k++) corner(F[t * 3 + k], t);
  for (let it = 0; it < 3; it++) {
    const sum = new Map();
    for (let t = 0; t < nf; t++) {
      const c = [0, 1, 2].map(k => looks.get(F[t * 3 + k] * 64 + kind[t]));
      for (const v of c) { const e = sum.get(v) ?? sum.set(v, [0, ...v.col.map(() => 0)]).get(v); for (const w of c) { e[0]++; for (let a = 0; a < v.col.length; a++) e[a + 1] += w.col[a]; } }
    }
    for (const [v, e] of sum) v.col = v.col.map((_, a) => e[a + 1] / e[0]);
  }
  const out = [];
  for (let t = 0; t < nf; t++) {
    const k = kinds[kind[t]], a = F[t * 3], b = F[t * 3 + 1], c = F[t * 3 + 2];
    out.push({ part: k.part, gloss: k.gloss, glow: k.glow, v: [corner(a, t), corner(b, t), corner(c, t)] });
  }
  return out;
}

/** a cell's twelve edges: its two corners (0–7: x, y, z bits), and the edge's middle */
const EDGES = [];
for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (!(a & bit)) {
  const b = a | bit, m = s => ((a >> s) & 1) / 2 + ((b >> s) & 1) / 2;
  EDGES.push([a, b, m(0), m(1), m(2)]);
}

const place = (P, [t, v, w]) => [0, 1, 2].map(a => P[t * 9 + a] * (1 - v - w) + P[t * 9 + 3 + a] * v + P[t * 9 + 6 + a] * w);

/** a triangle (x, y, depth of each corner) into a z-buffer: the nearest kept */
function fill(q, W, zb) {
  const x0 = Math.max(0, Math.floor(Math.min(q[0], q[3], q[6]))), x1 = Math.min(W - 1, Math.floor(Math.max(q[0], q[3], q[6])));
  const y0 = Math.max(0, Math.floor(Math.min(q[1], q[4], q[7]))), y1 = Math.min(W - 1, Math.floor(Math.max(q[1], q[4], q[7])));
  const area = (q[3] - q[0]) * (q[7] - q[1]) - (q[6] - q[0]) * (q[4] - q[1]);
  let any = false;
  if (Math.abs(area) > 1e-9) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const X = x + 0.5 - q[0], Y = y + 0.5 - q[1];
    const b = (X * (q[7] - q[1]) - (q[6] - q[0]) * Y) / area, c = ((q[3] - q[0]) * Y - X * (q[4] - q[1])) / area;
    if (b < 0 || c < 0 || b + c > 1) continue;
    any = true;
    const z = q[2] + b * (q[5] - q[2]) + c * (q[8] - q[2]), o = y * W + x;
    if (z < zb[o]) zb[o] = z;
  }
  // (too small or too thin to cover a pixel's middle: where its corners are)
  if (!any) for (let k = 0; k < 9; k += 3) { const o = Math.floor(q[k + 1]) * W + Math.floor(q[k]); if (q[k + 2] < zb[o]) zb[o] = q[k + 2]; }
}

/** each pixel the nearest within R of it (across, then down) */
function slide(z, tmp, W, R) {
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    let m = Infinity;
    for (let k = Math.max(0, x - R), e = Math.min(W - 1, x + R); k <= e; k++) { const v = z[y * W + k]; if (v < m) m = v; }
    tmp[y * W + x] = m;
  }
  for (let x = 0; x < W; x++) for (let y = 0; y < W; y++) {
    let m = Infinity;
    for (let k = Math.max(0, y - R), e = Math.min(W - 1, y + R); k <= e; k++) { const v = tmp[k * W + x]; if (v < m) m = v; }
    z[y * W + x] = m;
  }
}

/** finds the triangle nearest a place, by boxes `cell` m a side: find(x, y, z, reach, cost(t, distance²)) → [triangle, weight at b, weight at c] or null */
export function nearest(P, n, lo, hi, cell) {
  const N = [0, 1, 2].map(a => Math.ceil((hi[a] - lo[a]) / cell) + 1), heads = new Int32Array(N[0] * N[1] * N[2]).fill(-1), link = [], tri = [];
  const near = [0, 0, 0], half = cell * 0.87;
  for (let t = 0; t < n; t++) {
    const o = t * 9, a = [0, 1, 2].map(k => Math.max(0, Math.floor((Math.min(P[o + k], P[o + 3 + k], P[o + 6 + k]) - lo[k]) / cell))), b = [0, 1, 2].map(k => Math.min(N[k] - 1, Math.floor((Math.max(P[o + k], P[o + 3 + k], P[o + 6 + k]) - lo[k]) / cell)));
    const many = (b[0] - a[0] + 1) * (b[1] - a[1] + 1) * (b[2] - a[2] + 1) > 4;
    for (let k = a[2]; k <= b[2]; k++) for (let j = a[1]; j <= b[1]; j++) for (let i = a[0]; i <= b[0]; i++) {
      if (many && closest(P, o, lo[0] + (i + 0.5) * cell, lo[1] + (j + 0.5) * cell, lo[2] + (k + 0.5) * cell, near)[2] > half * half) continue;
      const c = (k * N[1] + j) * N[0] + i;
      link.push(heads[c]); tri.push(t); heads[c] = link.length - 1;
    }
  }
  const q = [0, 0, 0], seen = new Int32Array(n).fill(-1);
  let stamp = 0;
  return (x, y, z, reach, cost) => {
    const c = [Math.floor((x - lo[0]) / cell), Math.floor((y - lo[1]) / cell), Math.floor((z - lo[2]) / cell)], most = Math.ceil(reach / cell);
    let best = null, bd = Infinity;
    stamp++;
    for (let ring = 0; ring <= most; ring++) {
      // (nothing in the next ring out can be nearer than this)
      if (best && (ring - 1) * cell > 0 && ((ring - 1) * cell) ** 2 > bd) break;
      for (let k = c[2] - ring; k <= c[2] + ring; k++) for (let j = c[1] - ring; j <= c[1] + ring; j++) for (let i = c[0] - ring; i <= c[0] + ring; i++) {
        if (Math.max(Math.abs(i - c[0]), Math.abs(j - c[1]), Math.abs(k - c[2])) !== ring || i < 0 || j < 0 || k < 0 || i >= N[0] || j >= N[1] || k >= N[2]) continue;
        for (let e = heads[(k * N[1] + j) * N[0] + i]; e >= 0; e = link[e]) {
          const t = tri[e];
          if (seen[t] === stamp) continue;
          seen[t] = stamp;
          closest(P, t * 9, x, y, z, q);
          if (q[2] > reach * reach) continue;
          const d = cost(t, q[2]);
          if (d < bd) { bd = d; best = [t, q[0], q[1]]; }
        }
      }
    }
    return best;
  };
}
