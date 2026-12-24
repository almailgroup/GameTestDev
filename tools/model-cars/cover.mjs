// Makers' marks covered over, so nothing looks cut out: where a rule says there's a badge or some
// lettering (`covers` in cars.mjs), what stands on the surface there goes, and the surface itself is
// laid across the place again, smooth from edge to edge, in the material round it.
//
// Each cover: { on, at: [u, v], r (or [r across, r up]) | size: [half u, half v], like, … }
//   on     which way it's looked at: "front", "rear" (u across, v up), "left", "right" (u along the
//          car, v up), "top" (u across, v along), "wheel" (every wheel's outside, from its axle: u
//          along the car, v up), "steer" (the steering wheel's face, from its middle)
//   like   the material that's laid (matched against the primitives' tags): the nearest of it to the place
//   cell   how big its faces are (0.03 m): big ones for a sheet seen only in slits, or most of it's taken for hidden
//   deep   how far behind the surface the mark's own pieces go too (0.02 m)
//   w      the surface's own shape where there's none round it to follow (a grille's middle bar that
//          was the letters): [[u, w], …], how far out it is along u; `thick`: and how thick the bar is
//   lift   how far over what was there it lies (0.0015 m)

import { cross, lin, norm, texel } from "./lib.mjs";

/** the frames: a point → [u, v, w] (w towards the looker), and back; `o` the origin, axes U, V, W */
function frameOf(on, spot) {
  const f = { front: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], rear: [[1, 0, 0], [0, 1, 0], [0, 0, -1]], left: [[0, 0, 1], [0, 1, 0], [1, 0, 0]], right: [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], top: [[1, 0, 0], [0, 0, 1], [0, 1, 0]] }[on];
  const [U, V, W] = spot?.axes ?? f, o = spot?.o ?? [0, 0, 0], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return { to: p => { const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; return [dot(d, U), dot(d, V), dot(d, W)]; }, from: (u, v, w) => [0, 1, 2].map(a => o[a] + U[a] * u + V[a] * v + W[a] * w), W, U, V };
}

/**
 * Lay a cover over the primitives (in the vehicle frame; changed in place): returns the primitive
 * that's the laid surface, and how many triangles went. `spot`: the place's own frame (a wheel's, the
 * steering wheel's: { o, axes }).
 */
export function cover(prims, c, { spot = null, pieces, tagOf }) {
  const F = frameOf(c.on, spot), [hu, hv] = c.size ?? (Array.isArray(c.r) ? c.r : [c.r, c.r]), [cu, cv] = c.at ?? [0, 0];
  const inside = (u, v, m = 0) => (c.r ? Math.hypot((u - cu) / (hu + m), (v - cv) / (hv + m)) <= 1 : Math.abs(u - cu) <= hu + m && Math.abs(v - cv) <= hv + m);
  const see = p => !(p.role === "glass" || p.role === "lens-clear") && (!c.over || c.over.test(tagOf(p)));
  // ---- the surface as it's seen from there, on a grid a little wider than the place
  // (a wheel's and the steering wheel's only what's at them: from there the whole car's in the way)
  const only = c.within ?? { wheel: [-0.15, 0.25], steer: [-0.05, 0.09] }[c.on] ?? null;
  const step = c.step ?? Math.max(0.0025, Math.min(0.012, Math.min(hu, hv) / 7)), ring = 4, nu = Math.ceil((hu * 2) / step) + ring * 2 + 1, nv = Math.ceil((hv * 2) / step) + ring * 2 + 1;
  const u0 = cu - ((nu - 1) / 2) * step, v0 = cv - ((nv - 1) / 2) * step, w = new Float32Array(nu * nv).fill(-Infinity);
  const near = [];
  for (const p of prims) {
    if (!see(p)) continue;
    let any = false;
    for (let t = 0; t < p.I.length; t += 3) {
      const q = [0, 1, 2].map(k => { const i = p.I[t + k] * 3; return F.to([p.P[i], p.P[i + 1], p.P[i + 2]]); });
      if (Math.max(...q.map(a => a[0])) < u0 || Math.min(...q.map(a => a[0])) > u0 + nu * step || Math.max(...q.map(a => a[1])) < v0 || Math.min(...q.map(a => a[1])) > v0 + nv * step) continue;
      if (only && (Math.max(...q.map(a => a[2])) < only[0] || Math.min(...q.map(a => a[2])) > only[1])) continue;
      any = true;
      const [a, b, d] = q, area = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(area) < 1e-12) continue;
      const i0 = Math.max(0, Math.ceil((Math.min(a[0], b[0], d[0]) - u0) / step)), i1 = Math.min(nu - 1, Math.floor((Math.max(a[0], b[0], d[0]) - u0) / step)), j0 = Math.max(0, Math.ceil((Math.min(a[1], b[1], d[1]) - v0) / step)), j1 = Math.min(nv - 1, Math.floor((Math.max(a[1], b[1], d[1]) - v0) / step));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const X = u0 + i * step - a[0], Y = v0 + j * step - a[1], s = (X * (d[1] - a[1]) - (d[0] - a[0]) * Y) / area, r = ((b[0] - a[0]) * Y - X * (b[1] - a[1])) / area;
        if (s < 0 || r < 0 || s + r > 1) continue;
        const z = a[2] + s * (b[2] - a[2]) + r * (d[2] - a[2]);
        if (z > w[j * nu + i]) w[j * nu + i] = z;
      }
    }
    if (any) near.push(p);
  }
  // ---- the place itself: its own shape, or evened across from what's round it
  const lift = c.lift ?? (c.on === "steer" ? 0.0025 : 0.0015), shape = u => { const l = c.w; let k = 0; while (k < l.length - 2 && u > l[k + 1][0]) k++; const [a, b] = [l[k], l[k + 1]]; return a[1] + ((u - a[0]) / (b[0] - a[0])) * (b[1] - a[1]); };
  const mine = new Uint8Array(nu * nv);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) if (inside(u0 + i * step, v0 + j * step)) mine[j * nu + i] = 1;
  if (c.w) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) w[j * nu + i] = shape(u0 + i * step);
  else {
    // (the ring round it: a gap or a stray high bit there left out by its middle value)
    const edge = [];
    for (let k = 0; k < nu * nv; k++) if (!mine[k] && Number.isFinite(w[k])) edge.push(w[k]);
    edge.sort((a, b) => a - b);
    const mid = edge[Math.floor(edge.length * 0.6)] ?? 0, far = c.slope ?? 0.03;
    for (let k = 0; k < nu * nv; k++) if (mine[k] || !Number.isFinite(w[k]) || Math.abs(w[k] - mid) > far) { mine[k] ||= 2; w[k] = mid; }
    for (let it = 0; it < 800; it++) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = j * nu + i;
      if (!mine[k]) continue;
      let s = 0, n = 0;
      if (i > 0) { s += w[k - 1]; n++; } if (i < nu - 1) { s += w[k + 1]; n++; } if (j > 0) { s += w[k - nu]; n++; } if (j < nv - 1) { s += w[k + nu]; n++; }
      w[k] += (s / n - w[k]) * 1.6;
    }
  }
  const at = (u, v) => { const x = Math.max(0, Math.min(nu - 1.001, (u - u0) / step)), y = Math.max(0, Math.min(nv - 1.001, (v - v0) / step)), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j; return w[j * nu + i] * (1 - a) * (1 - b) + w[j * nu + i + 1] * a * (1 - b) + w[(j + 1) * nu + i] * (1 - a) * b + w[(j + 1) * nu + i + 1] * a * b; };

  // ---- the mark's own pieces go, and whatever stands up through the place
  const deep = c.deep ?? 0.02;
  let gone = 0;
  for (const p of near) {
    const drop = new Set();
    for (const x of pieces([p])) {
      let all = true;
      for (const t of x.tris) { for (let k = 0; k < 3 && all; k++) { const i = p.I[t + k] * 3, q = F.to([p.P[i], p.P[i + 1], p.P[i + 2]]); if (!inside(q[0], q[1], c.margin ?? (c.on === "steer" ? 0.014 : 0.004)) || q[2] < at(q[0], q[1]) - deep) all = false; } if (!all) break; }
      if (all) for (const t of x.tris) drop.add(t);
    }
    for (let t = 0; t < p.I.length; t += 3) {
      if (drop.has(t)) continue;
      const q = [0, 1, 2].map(k => { const i = p.I[t + k] * 3; return F.to([p.P[i], p.P[i + 1], p.P[i + 2]]); }), m = [0, 1, 2].map(a => (q[0][a] + q[1][a] + q[2][a]) / 3);
      // (a fused mark's faces: over the place, or (`cut`) anywhere just behind it)
      if (inside(m[0], m[1]) && (m[2] > at(m[0], m[1]) + lift * 0.5 && m[2] < at(m[0], m[1]) + 0.08 || c.cut && m[2] > at(m[0], m[1]) - deep && q.every(x => inside(x[0], x[1], 0.02)))) drop.add(t);
    }
    if (!drop.size) continue;
    gone += drop.size;
    const out = [];
    for (let t = 0; t < p.I.length; t += 3) if (!drop.has(t)) out.push(p.I[t], p.I[t + 1], p.I[t + 2]);
    p.I = Uint32Array.from(out);
  }

  // ---- the surface laid: rings of corners for a round place, rows for a square one
  const P = [], N = [], I = [], put = (u, v, dw = 0) => {
    const e = step * 0.6, gu = (at(u + e, v) - at(u - e, v)) / (2 * e), gv = (at(u, v + e) - at(u, v - e)) / (2 * e), n = norm([0, 1, 2].map(a => F.W[a] - F.U[a] * gu - F.V[a] * gv));
    P.push(...F.from(u, v, at(u, v) + lift + dw)); N.push(...n);
    return P.length / 3 - 1;
  };
  if (c.r) {
    const round = 28, dome = c.dome ?? 0, rings = [0.35, 0.7, 0.93, 1], hub = put(cu, cv, dome);
    // (`skirt`: and on under what's round it, 4 mm down: made simpler, the two edges draw apart, and that shows between them)
    if (c.skirt) rings.push(1.35);
    let last = null;
    for (const s of rings) {
      // (down to the surface at its rim, so no edge shows)
      const row = Array.from({ length: round }, (_, i) => put(cu + Math.cos((i / round) * Math.PI * 2) * hu * s, cv + Math.sin((i / round) * Math.PI * 2) * hv * s, s > 1 ? -lift - 0.004 : s === 1 ? -lift * 1.3 : dome * (1 - s * s)));
      for (let i = 0; i < round; i++) { const j = (i + 1) % round; if (last) I.push(last[i], row[i], row[j], last[i], row[j], last[j]); else I.push(hub, row[i], row[j]); }
      last = row;
    }
  } else {
    const cell = c.cell ?? Math.min(0.03, hu * 2 / 6), a = Math.max(2, Math.min(40, Math.round((hu * 2) / cell))), b = Math.max(2, Math.min(16, Math.round((hv * 2) / cell))), rows = [];
    for (let j = 0; j <= b; j++) rows.push(Array.from({ length: a + 1 }, (_, i) => put(cu - hu + (hu * 2 * i) / a, cv - hv + (hv * 2 * j) / b, c.w ? 0 : i === 0 || j === 0 || i === a || j === b ? -lift * 1.3 : 0)));
    for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) I.push(rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j][i], rows[j + 1][i + 1], rows[j + 1][i]);
    // (a bar of its own: its top and bottom, back into the grille)
    if (c.thick) for (const j of [0, b]) {
      const v = cv + (j ? hv : -hv), n = F.V.map(x => x * (j ? 1 : -1)), front = [], back = [];
      for (let i = 0; i <= a; i++) { const u = cu - hu + (hu * 2 * i) / a; for (const [row, dw] of [[front, 0], [back, -c.thick]]) { P.push(...F.from(u, v, at(u, v) + lift + dw)); N.push(...n); row.push(P.length / 3 - 1); } }
      for (let i = 0; i < a; i++) I.push(front[i], front[i + 1], back[i + 1], front[i], back[i + 1], back[i]);
    }
  }
  // (each face turned the way its corners face)
  for (let t = 0; t < I.length; t += 3) {
    const [x, y, z] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], g = cross([0, 1, 2].map(a => P[y + a] - P[x + a]), [0, 1, 2].map(a => P[z + a] - P[x + a]));
    if (g[0] * N[x] + g[1] * N[x + 1] + g[2] * N[x + 2] < 0) { const s = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = s; }
  }
  // ---- in the material round it: the nearest of what's named (and its place in its picture)
  const centre = F.from(cu, cv, at(cu, cv));
  let like = null, li = 0, best = Infinity;
  for (const p of prims) {
    if (c.like ? !c.like.test(tagOf(p)) : !near.includes(p)) continue;
    for (const i of p.I) { const d = (p.P[i * 3] - centre[0]) ** 2 + (p.P[i * 3 + 1] - centre[1]) ** 2 + (p.P[i * 3 + 2] - centre[2]) ** 2; if (d < best) { best = d; like = p; li = i; } }
  }
  if (!like) throw new Error(`a cover on the ${c.on} at ${cu}, ${cv}: no material like ${c.like}`);
  const UV = like.UV ? Float32Array.from({ length: (P.length / 3) * 2 }, (_, i) => like.UV[li * 2 + (i % 2)]) : null;
  // (plain, in the colour the picture has there: the bumps at one spot of a picture would come out as grain)
  // (the middling one of what's round it: the corner that's nearest may be the mark's own edge)
  let x = like.mat.baseTex && like.UV && !like.flat ? texel(like.mat.baseTex, UV[0], UV[1]) : null;
  if (x) {
    const reach = (Math.max(hu, hv) * 2.2 + 0.01) ** 2, round = [];
    for (const i of new Set(like.I)) {
      if ((like.P[i * 3] - centre[0]) ** 2 + (like.P[i * 3 + 1] - centre[1]) ** 2 + (like.P[i * 3 + 2] - centre[2]) ** 2 > reach) continue;
      const q = F.to([like.P[i * 3], like.P[i * 3 + 1], like.P[i * 3 + 2]]);
      if (!inside(q[0], q[1], 0.003)) round.push(texel(like.mat.baseTex, like.UV[i * 2], like.UV[i * 2 + 1]));
    }
    if (round.length > 6) { round.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]); x = round[round.length >> 1]; }
  }
  const flat = like.flat ?? (x ? [0, 1, 2].map(a => lin(x[a]) * like.mat.base[a]) : !like.mat.baseTex && like.UV ? like.mat.base.slice(0, 3) : undefined);
  const prim = { ...like, flat, node: `cover ${c.on}`, skirt: !!c.skirt, P: Float32Array.from(P), N: Float32Array.from(N), UV, I: Uint32Array.from(I), isDoor: false, onSteer: c.on === "steer" };
  return { prim, gone };
}
