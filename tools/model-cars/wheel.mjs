// A model's own wheel, small enough to draw hundreds of: for the traffic and the car parks.
//
// A real wheel's mesh (a tread of blocks, a rim of spokes, nuts, a brake disc behind) falls apart
// when it's simplified to a few hundred triangles, and a wheel that turns shows it. So it's drawn
// again: its face as rings round the axle, each corner as far out, and the colour, the model's wheel
// is there (the spokes stand out, the gaps go back to the disc behind); its tread the same way,
// looked at from outside in towards the axle; its back closed.

import { cross, norm } from "./lib.mjs";

/** the rings of the face (shares of the tyre's radius from the axle out), of the tread (shares of its width, outside to inside), and how many corners round */
const LEVELS = {
  lod: { round: 60, face: [0.07, 0.17, 0.28, 0.38, 0.47, 0.55, 0.615, 0.67, 0.8, 0.93], tread: [0.94, 0.66, 0.34, 0.06], blur: 0.12 },
  mid: { round: 40, face: [0.13, 0.34, 0.55, 0.68, 0.93], tread: [0.9, 0.1], blur: 0.22, turned: true },
  far: { round: 12, face: [0.3, 0.64, 0.92], tread: [0.9, 0.1], blur: 0.45, even: true },
};

/**
 * The wheel at a level ("lod", "mid", "far"), from its coloured triangles in its own frame (the
 * axle along x, its outside `side` 1: +x): the same kind of mesh the bodies are ({ P, N, C, F, I }).
 */
export function drawnWheel(tris, level) {
  const { round, face, tread, blur, even, turned } = LEVELS[level];
  let R = 0, lo = Infinity, hi = -Infinity;
  for (const t of tris) for (const v of t.v) R = Math.max(R, Math.hypot(v.p[1], v.p[2]));
  // (its width the tyre's: what's out near the tread)
  for (const t of tris) for (const v of t.v) if (Math.hypot(v.p[1], v.p[2]) > R * 0.8) { lo = Math.min(lo, v.p[0]); hi = Math.max(hi, v.p[0]); }
  // two maps of it: from outside along the axle (y, z → how far out), and from all round in (the way round, across → how far from the axle)
  const N = 420, cell = (R * 2.02) / N, front = map(N, N), A = 720, B = 96, side = map(A, B);
  tris.forEach((t, i) => {
    const q = t.v.map(v => [v.p[2] / cell + N / 2, v.p[1] / cell + N / 2, v.p[0]]);
    draw(front, q, i);
    // (the ones across the seam of the way round drawn at both ends of it)
    const a = t.v.map(v => (Math.atan2(v.p[2], v.p[1]) / (Math.PI * 2) + 0.5) * A);
    if (Math.max(...a) - Math.min(...a) > A / 2) for (let k = 0; k < 3; k++) if (a[k] < A / 2) a[k] += A;
    const p = t.v.map((v, k) => [a[k], ((v.p[0] - lo) / (hi - lo)) * B, Math.hypot(v.p[1], v.p[2])]);
    draw(side, p, i);
    if (Math.max(...a) >= A) draw(side, p.map(x => [x[0] - A, x[1], x[2]]), i);
  });
  /** what's at a place on a map, round about it: how far (the middle one of a few), its colour (their mean) and gloss */
  const look = (m, u, v, ru, rv, wrap) => {
    const d = [], c = [0, 0, 0, 0, 0, 0];
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      let x = Math.floor(u + (i / 2) * ru); const y = Math.floor(v + (j / 2) * rv);
      if (wrap) x = ((x % m.w) + m.w) % m.w;
      if (x < 0 || y < 0 || x >= m.w || y >= m.h) continue;
      const k = y * m.w + x;
      if (m.t[k] < 0) continue;
      const t = tris[m.t[k]], b = m.b[k * 2], e = m.b[k * 2 + 1];
      d.push(m.z[k]);
      for (let a = 0; a < 3; a++) c[a] += t.v[0].col[a] * (1 - b - e) + t.v[1].col[a] * b + t.v[2].col[a] * e;
      c[3] += t.gloss;
      if (t.v[0].col.length > 3) for (let a = 3; a < 5; a++) c[a + 1] += t.v[0].col[a] * (1 - b - e) + t.v[1].col[a] * b + t.v[2].col[a] * e;
    }
    if (!d.length) return null;
    d.sort((a, b) => a - b);
    return { far: d[d.length >> 1], col: c.slice(0, 3).map(x => x / d.length), gloss: c[3] / d.length, surf: [c[4] / d.length, c[5] / d.length] };
  };
  const out = { P: [], N: [], C: [], S: [], F: [], I: [] };
  const put = (p, col, gloss, surf = [0.85, 0]) => { out.P.push(...p); out.N.push(0, 0, 0); out.C.push(...col); out.S.push(...surf); out.F.push(0, gloss, 0); return out.P.length / 3 - 1; };
  let turn = 0;
  const at = (x, r, i) => { const a = ((i + turn) / round) * Math.PI * 2; return [x, Math.cos(a) * r, Math.sin(a) * r]; };
  // (its corners where they show the spokes and the gaps between them best: on them, not on their edges)
  if (turned) {
    let best = -1, its = 0;
    for (let k = 0; k < 8; k++) {
      turn = k / 8;
      let sum = 0;
      for (const s of [0.34, 0.45, 0.55]) {
        const r = s * R, d = Array.from({ length: round }, (_, i) => { const [, y, z] = at(0, r, i), l = look(front, z / cell + N / 2, y / cell + N / 2, 2, 2); return l ? l.far * 8 + l.col[1] : 0; }), m = d.reduce((a, x) => a + x, 0) / round;
        for (const x of d) sum += (x - m) ** 2;
      }
      if (sum > best) { best = sum; its = turn; }
    }
    turn = its;
  }
  // (its deepest gaps stop short of its closed back)
  const deep = lo + (hi - lo) * 0.2, held = l => (l && l.far < deep ? { ...l, far: deep } : l);
  const rings = [];
  let last = null;
  // the face, from the hub out
  const c0 = held(look(front, N / 2, N / 2, 3, 3)) ?? { far: hi * 0.5, col: [0.05, 0.05, 0.05], gloss: 0.3 }, hub = put([c0.far, 0, 0], c0.col, c0.gloss, c0.surf);
  for (const s of face) {
    const r = s * R, w = Math.max(1.5, (Math.PI * 2 * r / round) / cell * blur);
    const seen = Array.from({ length: round }, (_, i) => { const [, y, z] = at(0, r, i); return (last = held(look(front, z / cell + N / 2, y / cell + N / 2, w, w)) ?? last ?? c0); });
    // (what's set back behind the spokes is in their shade)
    const out_ = Math.max(...seen.map(l => l.far)), shade = l => Math.max(0.22, 1 - (out_ - l.far) / 0.07), mean = f => seen.reduce((a, l) => a + f(l), 0) / round;
    const all = even ? { far: [...seen].sort((a, b) => a.far - b.far)[Math.floor(round * 0.7)].far, col: [0, 1, 2].map(a => mean(l => l.col[a] * shade(l))), gloss: mean(l => l.gloss * shade(l)), surf: [0, 1].map(a => mean(l => l.surf?.[a] ?? 0.5)) } : null;
    rings.push(seen.map((l, i) => (all ? put(at(all.far, r, i), all.col, all.gloss, all.surf) : put(at(l.far, r, i), l.col.map(x => x * shade(l)), l.gloss * shade(l), l.surf))));
  }
  // the tread, across (far off it's its shoulders alone, and they stand for the whole tyre: hardly in from it)
  const least = even ? 0.95 : 0.9;
  for (const s of tread) rings.push(Array.from({ length: round }, (_, i) => {
    const l = look(side, (((i + turn) / round + 0.5) % 1) * A, s * B, (A / round) * blur, 5, true) ?? { far: R * 0.98, col: [0.02, 0.02, 0.02], gloss: 0 };
    return put(at(lo + s * (hi - lo), Math.min(R, Math.max(R * least, l.far)), i), l.col, l.gloss, l.surf);
  }));
  // its back: in to the axle, dark
  const back = put([lo + (hi - lo) * 0.12, 0, 0], [0.012, 0.012, 0.013], 0);
  for (let i = 0; i < round; i++) out.I.push(hub, rings[0][(i + 1) % round], rings[0][i]);
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < round; i++) {
    const a = rings[k][i], b = rings[k][(i + 1) % round], c = rings[k + 1][(i + 1) % round], d = rings[k + 1][i];
    // (split across the way that bends less: along a spoke's edge, not through it)
    const X = k => out.P[k * 3];
    if (Math.abs(X(a) - X(c)) <= Math.abs(X(b) - X(d))) out.I.push(a, b, c, a, c, d); else out.I.push(a, b, d, b, c, d);
  }
  const end = rings[rings.length - 1];
  for (let i = 0; i < round; i++) out.I.push(back, end[i], end[(i + 1) % round]);
  // (turned the right way: outwards)
  const q = k => [0, 1, 2].map(a => out.P[out.I[k] * 3 + a]), [a, b, c] = [q(0), q(1), q(2)], g = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
  if (g[0] < 0) for (let k = 0; k < out.I.length; k += 3) { const s = out.I[k + 1]; out.I[k + 1] = out.I[k + 2]; out.I[k + 2] = s; }
  // (across the tyre's shoulder the shading's worked out by reshade; here something, for the ones it leaves)
  for (let i = 0; i < out.N.length; i += 3) { const n = norm([out.P[i] * 0.5, out.P[i + 1], out.P[i + 2]]); out.N[i] = n[0]; out.N[i + 1] = n[1]; out.N[i + 2] = n[2]; }
  return out;
}

const map = (w, h) => ({ w, h, z: new Float32Array(w * h).fill(-Infinity), t: new Int32Array(w * h).fill(-1), b: new Float32Array(w * h * 2) });

/** a triangle ([u, v, how far] each corner) into a map: the furthest kept */
function draw(m, q, t) {
  const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = q, area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  if (Math.abs(area) < 1e-9) return;
  const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(m.w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(m.h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const X = x + 0.5 - ax, Y = y + 0.5 - ay, b = (X * (cy - ay) - (cx - ax) * Y) / area, c = ((bx - ax) * Y - X * (by - ay)) / area;
    if (b < 0 || c < 0 || b + c > 1) continue;
    const z = az + b * (bz - az) + c * (cz - az), k = y * m.w + x;
    if (z > m.z[k]) { m.z[k] = z; m.t[k] = t; m.b[k * 2] = b; m.b[k * 2 + 1] = c; }
  }
}
