// Is a traffic body the same shape as the near one? Both looked at from the front, the back, the two
// sides and above, along a grid of parallel lines: how far along each line its first face is. Where
// the traffic body's is well behind the near one's (or there's none), it has a hole: a piece left
// out, or a panel broken up by the simplifying. The build prints it, and tests/modelcars.test.ts
// holds every model in public/assets/vehicles to it.

/** the ways looked: which axis along, which end from, and the two across */
export const VIEWS = {
  front: { axis: 2, from: 1, u: 0, v: 1 },
  rear: { axis: 2, from: -1, u: 0, v: 1 },
  left: { axis: 0, from: 1, u: 2, v: 1 },
  right: { axis: 0, from: -1, u: 2, v: 1 },
  top: { axis: 1, from: 1, u: 0, v: 2 },
};

/**
 * The first face each line meets: `meshes` ({ P: corners, I: indices, double: both sides drawn }),
 * lines `step` m apart over `box` ({ lo, hi }), from the view's end; faces turned away from the
 * looker only count where both sides are drawn. The hits along the axis, as distances from the box's
 * end (Infinity: nothing met).
 */
export function depths(meshes, view, box, step) {
  const { axis, from, u, v } = VIEWS[view];
  const nu = Math.ceil((box.hi[u] - box.lo[u]) / step), nv = Math.ceil((box.hi[v] - box.lo[v]) / step);
  const out = new Float32Array(nu * nv).fill(Infinity), end = from > 0 ? box.hi[axis] : box.lo[axis];
  // (which way round a face turned towards the looker goes in (u, v))
  const turn = [[0, 1, 2], [1, 2, 0], [2, 0, 1]].some(([a, b, c]) => a === axis && b === u && c === v) ? 1 : -1;
  for (const { P, I, double } of meshes) for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const au = (P[a + u] - box.lo[u]) / step - 0.5, av = (P[a + v] - box.lo[v]) / step - 0.5;
    const bu = (P[b + u] - box.lo[u]) / step - 0.5, bv = (P[b + v] - box.lo[v]) / step - 0.5;
    const cu = (P[c + u] - box.lo[u]) / step - 0.5, cv = (P[c + v] - box.lo[v]) / step - 0.5;
    const area = (bu - au) * (cv - av) - (cu - au) * (bv - av);
    if (Math.abs(area) < 1e-9 || !double && area * turn * from < 0) continue;
    const u0 = Math.max(0, Math.ceil(Math.min(au, bu, cu))), u1 = Math.min(nu - 1, Math.floor(Math.max(au, bu, cu)));
    const v0 = Math.max(0, Math.ceil(Math.min(av, bv, cv))), v1 = Math.min(nv - 1, Math.floor(Math.max(av, bv, cv)));
    for (let j = v0; j <= v1; j++) for (let i = u0; i <= u1; i++) {
      const wb = ((i - au) * (cv - av) - (cu - au) * (j - av)) / area, wc = ((bu - au) * (j - av) - (i - au) * (bv - av)) / area;
      if (wb < 0 || wc < 0 || wb + wc > 1) continue;
      const d = (end - ((1 - wb - wc) * P[a + axis] + wb * P[b + axis] + wc * P[c + axis])) * from;
      if (d < out[j * nu + i]) out[j * nu + i] = d;
    }
  }
  return { d: out, nu, nv };
}

/**
 * How a body differs from the one it stands in for, from each side: `hole`, the share of the lines
 * that meet the near body whose first face on this one is over `tol` m further in than any of the
 * near one's round there (or missing); `out`, the share where it sticks out as far (a stray shard).
 */
export function compareBodies(near, body, { step = 0.04, tol = 0.1 } = {}) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const m of [...near, ...body]) for (const i of m.I) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], m.P[i * 3 + a]); hi[a] = Math.max(hi[a], m.P[i * 3 + a]); }
  const box = { lo: lo.map(x => x - step), hi: hi.map(x => x + step) }, report = {};
  for (const view of Object.keys(VIEWS)) {
    const A = depths(near, view, box, step), B = depths(body, view, box, step), { nu, nv } = A;
    let lines = 0, hole = 0, out = 0;
    for (let j = 1; j < nv - 1; j++) for (let i = 1; i < nu - 1; i++) {
      const k = j * nu + i;
      // (the nearest and furthest of the near body's faces round there: an edge half a line over isn't a hole)
      let far = -Infinity, close = Infinity;
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const d = A.d[k + y * nu + x]; far = Math.max(far, d); close = Math.min(close, d); }
      if (Number.isFinite(far)) { lines++; if (B.d[k] > far + tol) hole++; }
      if (Number.isFinite(B.d[k]) && B.d[k] < close - tol) out++;
    }
    report[view] = { lines, hole: hole / lines, out: out / lines };
  }
  return report;
}

/**
 * Where a body has holes from one side, as `compareBodies` counts them: the box and grid looked
 * along, for each line how far in the near body's furthest face round there is (0: no hole), and
 * whether the body has a face on it at all.
 */
export function holesFrom(near, body, view, { step = 0.04, tol = 0.1 } = {}) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const m of [...near, ...body]) for (const i of m.I) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], m.P[i * 3 + a]); hi[a] = Math.max(hi[a], m.P[i * 3 + a]); }
  const box = { lo: lo.map(x => x - step), hi: hi.map(x => x + step) };
  const A = depths(near, view, box, step), B = depths(body, view, box, step), { nu, nv } = A, far = new Float32Array(nu * nv), has = Uint8Array.from(B.d, d => (Number.isFinite(d) ? 1 : 0));
  for (let j = 1; j < nv - 1; j++) for (let i = 1; i < nu - 1; i++) {
    const k = j * nu + i;
    let f = -Infinity;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) f = Math.max(f, A.d[k + y * nu + x]);
    if (Number.isFinite(f) && B.d[k] > f + tol) far[k] = f;
  }
  return { box, step, tol, nu, nv, far, has };
}

/**
 * Where a line of sight goes right through a traffic body that the near one stops (a grille's mesh
 * worn away with nothing behind it, a gap with only the cabin beyond): a square for each such line,
 * facing the looker, as far in as the furthest of the near one's faces round there. Each: four
 * corners (drawn a, b, c and a, c, d) and the way it faces. `closed`: only where the body's all round
 * it (a much simpler body's a little smaller than the near one: beside it is no hole).
 */
export function plugs(near, body, { step = 0.04, behind = 0.01, closed = false } = {}) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const m of [...near, ...body]) for (const i of m.I) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], m.P[i * 3 + a]); hi[a] = Math.max(hi[a], m.P[i * 3 + a]); }
  const box = { lo: lo.map(x => x - step), hi: hi.map(x => x + step) }, out = [];
  for (const view of Object.keys(VIEWS)) {
    const { axis, from, u, v } = VIEWS[view], A = depths(near, view, box, step), B = depths(body, view, box, step), { nu, nv } = A;
    const turn = [[0, 1, 2], [1, 2, 0], [2, 0, 1]].some(([a, b, c]) => a === axis && b === u && c === v) ? 1 : -1;
    // (open to the side: reached from the picture's edge without crossing the body)
    const open = new Uint8Array(nu * nv), next = [];
    if (closed) {
      const go = (i, j) => { const k = j * nu + i; if (i >= 0 && j >= 0 && i < nu && j < nv && !open[k] && !Number.isFinite(B.d[k])) { open[k] = 1; next.push(k); } };
      for (let i = 0; i < nu; i++) { go(i, 0); go(i, nv - 1); }
      for (let j = 0; j < nv; j++) { go(0, j); go(nu - 1, j); }
      while (next.length) { const k = next.pop(), i = k % nu, j = (k - i) / nu; go(i - 1, j); go(i + 1, j); go(i, j - 1); go(i, j + 1); }
    }
    for (let j = 1; j < nv - 1; j++) for (let i = 1; i < nu - 1; i++) {
      const k = j * nu + i;
      if (Number.isFinite(B.d[k]) || open[k]) continue;
      let far = -Infinity;
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) far = Math.max(far, A.d[k + y * nu + x]);
      if (!Number.isFinite(far)) continue;
      const at = (du, dv) => { const p = [0, 0, 0]; p[axis] = (from > 0 ? box.hi[axis] : box.lo[axis]) - (far + behind) * from; p[u] = box.lo[u] + (i + 0.5 + du * 0.55) * step; p[v] = box.lo[v] + (j + 0.5 + dv * 0.55) * step; return p; };
      const ring = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)], n = [0, 0, 0];
      n[axis] = from;
      out.push({ p: turn * from > 0 ? ring : ring.reverse(), n });
    }
  }
  return out;
}

/** the worst of a report, in a few words ("front 0.4 %, top 1.2 %") */
export const holesText = r => Object.entries(r).map(([k, x]) => `${k} ${(x.hole * 100).toFixed(1)}${x.out > 0.002 ? `+${(x.out * 100).toFixed(1)}` : ""}`).join(", ") + " %";
