/**
 * What's worn on a strap, laid on whoever wears it. The kit's bags are made to clear the fullest clothes on the usual
 * build; on somebody thin in a T-shirt they hung in the air, a hand's breadth off the back. Here each point of a strap is
 * brought in to what's really under it, its shift evened out with its neighbours' (a strap doesn't kink), and each bag,
 * all of a piece, until it touches.
 */

/** the pieces this goes for */
export const ON_STRAPS = /^(backpack|crossbag|shoulderbag|lanyard|toolbelt)_/;

/** how near a strap lies, and a bag, m */
const LIES = 0.0045, TOUCHES = 0.002;
/** a strap further off than this lies on nothing: it hangs free there, from the shoulder to the bag */
const FREE = 0.12;
const CELL = 0.03;

/** how far off some cloth a point is; the way out from it, into `out` */
function offOf(pos: Float32Array, on: ArrayLike<number>, out: number[]): (x: number, y: number, z: number) => number {
  // (a point with its facing every two centimetres)
  const cells = new Map<number, number[]>(), S: number[] = [];
  const cell = (i: number, j: number, k: number) => (i + 64) * 65536 + (j + 8) * 256 + k + 64;
  for (let t = 0; t < on.length; t += 3) {
    const a = on[t]! * 3, b = on[t + 1]! * 3, c = on[t + 2]! * 3;
    const ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!, vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) continue;
    const m = Math.min(5, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) / 0.02));
    for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) {
      const p = i / m, q = j / m, x = pos[a]! + ux * p + vx * q, y = pos[a + 1]! + uy * p + vy * q, z = pos[a + 2]! + uz * p + vz * q;
      const key = cell(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL)), was = cells.get(key);
      if (was) was.push(S.length); else cells.set(key, [S.length]);
      S.push(x, y, z, nx / l, ny / l, nz / l);
    }
  }
  return (x, y, z) => {
    const ci = Math.floor(x / CELL), cj = Math.floor(y / CELL), ck = Math.floor(z / CELL), near: number[] = [];
    let best = Infinity, by = -1;
    for (let r = 0; r <= 5 && (by < 0 || (r - 1) * CELL <= Math.sqrt(best)); r++) for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
      if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== r) continue;
      for (const o of cells.get(cell(ci + i, cj + j, ck + k)) ?? []) {
        const d = (S[o]! - x) ** 2 + (S[o + 1]! - y) ** 2 + (S[o + 2]! - z) ** 2;
        near.push(o);
        if (d < best) { best = d; by = o; }
      }
    }
    if (by < 0) return Infinity;
    const far = Math.sqrt(best), nx = S[by + 3]!, ny = S[by + 4]!, nz = S[by + 5]!;
    let h = (x - S[by]!) * nx + (y - S[by + 1]!) * ny + (z - S[by + 2]!) * nz;
    // (over the outermost of what's layered there)
    for (const o of near) {
      if (S[o + 3]! * nx + S[o + 4]! * ny + S[o + 5]! * nz < 0.6) continue;
      const dx = x - S[o]!, dy = y - S[o + 1]!, dz = z - S[o + 2]!, e = dx * nx + dy * ny + dz * nz;
      if (e < h && e > h - 0.03 && dx * dx + dy * dy + dz * dz - e * e < 0.00014) h = e;
    }
    // (close by, straight off the cloth; from further, straight from the nearest of it)
    const k = h > 0 ? Math.min(1, Math.max(0, (far - 0.02) / 0.02)) : 0;
    const dx = nx * (1 - k) + ((x - S[by]!) / (far || 1)) * k, dy = ny * (1 - k) + ((y - S[by + 1]!) / (far || 1)) * k, dz = nz * (1 - k) + ((z - S[by + 2]!) / (far || 1)) * k, l = Math.hypot(dx, dy, dz) || 1;
    out[0] = dx / l; out[1] = dy / l; out[2] = dz / l;
    return h * (1 - k) + far * k;
  };
}

/**
 * `pos`: everybody's points; the piece's own are `n` from `at`, joined by `tris` (by its own numbers). `on`: the triangles
 * (three numbers each, by `pos`) that it can lie on. `over`: a scarf's, that hangs over it. A `ribbon` goes round
 * the neck inside whatever collar there is: there it stays as it's made. `solid`: it's
 * the bag alone (its strap is made elsewhere: strap.ts). Gives which of its points are under that (1), and which lie on the cloth (2).
 */
export function seat(pos: Float32Array, at: number, n: number, tris: ArrayLike<number>, on: ArrayLike<number>, over: ArrayLike<number> = [], ribbon = false, solid = false): Uint8Array {
  const out = [0, 0, 0], off = offOf(pos, on, out), veil = over.length ? offOf(pos, over, [0, 0, 0]) : null;

  // ---- its pieces, each joined up
  const P = (i: number, c: number) => pos[(at + i) * 3 + c]!;
  const of = Int32Array.from({ length: n }, (_, i) => i), top = (i: number): number => { while (of[i] !== i) i = of[i] = of[of[i]!]!; return i; };
  const same = new Map<string, number>(), used = new Set<number>();
  for (let t = 0; t < tris.length; t++) used.add(tris[t]!);
  for (const i of used) { const k = `${Math.round(P(i, 0) * 5000)},${Math.round(P(i, 1) * 5000)},${Math.round(P(i, 2) * 5000)}`, w = same.get(k); if (w === undefined) same.set(k, i); else of[top(i)] = top(w); }
  for (let t = 0; t < tris.length; t += 3) { of[top(tris[t + 1]!)] = top(tris[t]!); of[top(tris[t + 2]!)] = top(tris[t]!); }
  const parts = new Map<number, number[]>();
  for (const i of used) { const p = parts.get(top(i)); if (p) p.push(i); else parts.set(top(i), [i]); }
  /** a bag, a buckle, a card; or a strap: long, and nothing of it anywhere near its own middle */
  const lump = (p: number[], lo: number[], hi: number[]): boolean => {
    const c = lo.map((v, k) => (v + hi[k]!) / 2), far = Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / 2;
    if (far < 0.12 || p.length <= 24) return true;
    const near = Math.min(...p.map(i => Math.hypot(P(i, 0) - c[0]!, P(i, 1) - c[1]!, P(i, 2) - c[2]!))) / far;
    return near < 0.2 || (near < 0.3 && Math.max(...lo.map((v, k) => hi[k]! - v)) < 0.38);
  };
  const strap: number[] = [], bags: { p: number[]; lo: number[]; hi: number[] }[] = [];
  for (const p of parts.values()) {
    const lo = [9, 9, 9], hi = [-9, -9, -9];
    for (const i of p) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c]!, P(i, c)); hi[c] = Math.max(hi[c]!, P(i, c)); }
    if (!solid && !lump(p, lo, hi)) { strap.push(...p); continue; }
    // (a pocket, a flap, a clasp go with the bag they're on)
    const it = { p, lo, hi };
    for (let k = bags.length - 1; k >= 0; k--) {
      const b = bags[k]!;
      if (![0, 1, 2].every(c => b.lo[c]! < it.hi[c]! + 0.02 && b.hi[c]! > it.lo[c]! - 0.02)) continue;
      it.p = [...it.p, ...b.p];
      it.lo = it.lo.map((v, c) => Math.min(v, b.lo[c]!));
      it.hi = it.hi.map((v, c) => Math.max(v, b.hi[c]!));
      bags.splice(k, 1);
    }
    bags.push(it);
  }

  if (ribbon) {
    const nape = Math.max(...strap.map(i => P(i, 1))) - 0.05;
    for (let k = strap.length - 1; k >= 0; k--) if (P(strap[k]!, 1) > nape) strap.splice(k, 1);
  }

  // ---- each bag: level, in until it touches
  const by = new Float32Array(n * 3), rests = new Uint8Array(n);
  for (const { p } of bags) {
    let least = Infinity, tx = 0, tz = 0;
    for (const i of p) { const d = off(P(i, 0), P(i, 1), P(i, 2)); if (d < least) { least = d; tx = out[0]!; tz = out[2]!; } }
    const l = Math.hypot(tx, tz);
    for (const i of p) rests[i] = 1;
    if (!(least < FREE) || l < 0.3) continue;
    for (const i of p) { by[i * 3] = (-tx / l) * (least - TOUCHES); by[i * 3 + 2] = (-tz / l) * (least - TOUCHES); }
  }
  // ---- the straps: each point to where it lies, then evened out along it, next to a bag with the bag
  for (const i of strap) {
    const d = off(P(i, 0), P(i, 1), P(i, 2));
    if (d > FREE) continue;
    rests[i] = 1;
    for (let c = 0; c < 3; c++) by[i * 3 + c] = -out[c]! * (d - LIES);
  }
  const all = [...used], to = new Map<number, [number, number, number]>();
  for (const i of strap) {
    let w = 0;
    const s: [number, number, number] = [0, 0, 0];
    for (let wide = 0.0009; w < 1e-3 && wide < 0.2; wide *= 5) for (const j of all) {
      if (!rests[j]) continue;
      const d = (P(j, 0) - P(i, 0)) ** 2 + (P(j, 1) - P(i, 1)) ** 2 + (P(j, 2) - P(i, 2)) ** 2;
      if (d > wide * 9) continue;
      const k = Math.exp(-d / wide);
      w += k;
      for (let c = 0; c < 3; c++) s[c]! += by[j * 3 + c]! * k;
    }
    if (w > 0) to.set(i, [s[0] / w, s[1] / w, s[2] / w]);
  }
  for (const i of strap) { const s = to.get(i); if (s) for (let c = 0; c < 3; c++) pos[(at + i) * 3 + c]! += s[c]!; }
  for (const b of bags) for (const i of b.p) for (let c = 0; c < 3; c++) pos[(at + i) * 3 + c]! += by[i * 3 + c]!;
  // (and where the evening-out left it under the cloth, out again; but under a scarf, well in under it)
  const under = new Uint8Array(n), hem = new Map<number, number>(), way = (x: number, z: number) => Math.floor(((Math.atan2(x, z) / Math.PI + 1) / 2) * 24) % 24;
  // (how low the scarf hangs, all round: from there up a strap is under it, however it lies)
  for (let t = 0; t < over.length; t++) { const p = over[t]! * 3, k = way(pos[p]!, pos[p + 2]!); hem.set(k, Math.min(hem.get(k) ?? 9, pos[p + 1]!)); }
  for (const i of strap) {
    const d = off(P(i, 0), P(i, 1), P(i, 2)), v = veil ? veil(P(i, 0), P(i, 1), P(i, 2)) : Infinity;
    if (v > -0.012 && v < 0.05) for (let c = 0; c < 3; c++) pos[(at + i) * 3 + c]! -= out[c]! * 0.022;
    else if (d < 0.002) for (let c = 0; c < 3; c++) pos[(at + i) * 3 + c]! += out[c]! * (0.003 - d);
  }
  // (then exactly, by the cloth's own triangles: how far out along `out` its outermost face is from here, to 4 cm)
  for (const i of used) if (P(i, 1) > (hem.get(way(P(i, 0), P(i, 2))) ?? 9) + 0.012) under[i] = 1;
  const free = new Set(strap.filter(i => !under[i])), lo = [9, 9, 9], hi = [-9, -9, -9], by_: number[] = [];
  for (const i of free) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c]!, P(i, c) - 0.04); hi[c] = Math.max(hi[c]!, P(i, c) + 0.04); }
  for (let t = 0; t < on.length; t += 3) if ([0, 1, 2].every(c => { const a = pos[on[t]! * 3 + c]!, b = pos[on[t + 1]! * 3 + c]!, d = pos[on[t + 2]! * 3 + c]!; return Math.max(a, b, d) > lo[c]! && Math.min(a, b, d) < hi[c]!; })) by_.push(on[t]! * 3, on[t + 1]! * 3, on[t + 2]! * 3);
  const outermost = (x: number, y: number, z: number): number => {
    const [dx, dy, dz] = out as [number, number, number];
    let most = -Infinity;
    for (let t = 0; t < by_.length; t += 3) {
      const a = by_[t]!, b = by_[t + 1]!, c = by_[t + 2]!, ax = pos[a]! - x, ay = pos[a + 1]! - y, az = pos[a + 2]! - z;
      if (ax * ax + ay * ay + az * az > 0.0225) continue;
      const ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!, vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, det = nx * dx + ny * dy + nz * dz;
      if (det < 1e-10) continue;
      const far = (nx * ax + ny * ay + nz * az) / det;
      if (far > 0.04 || far < most) continue;
      const px = far * dx - ax, py = far * dy - ay, pz = far * dz - az, qx = py * dz - pz * dy, qy = pz * dx - px * dz, qz = px * dy - py * dx;
      const v = (ux * qx + uy * qy + uz * qz) / det, u = -(vx * qx + vy * qy + vz * qz) / det;
      if (u > -0.01 && v > -0.01 && u + v < 1.01) most = far;
    }
    return most;
  };
  const clear = (x: number, y: number, z: number, all: readonly number[]): void => {
    if (!(off(x, y, z) < 0.05)) return;
    const most = outermost(x, y, z) + 0.0035;
    if (most > 0.0005) for (const q of all) for (let c = 0; c < 3; c++) pos[(at + q) * 3 + c]! += out[c]! * most;
  };
  for (const i of free) clear(P(i, 0), P(i, 1), P(i, 2), [i]);
  // (between two of its points the chest comes further forward than a straight ribbon: both out by what's missing there)
  for (let again = 0; again < 2; again++) for (let t = 0; t < tris.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
    const i = tris[t + a]!, j = tris[t + b]!;
    if (free.has(i) && free.has(j) && (P(i, 0) - P(j, 0)) ** 2 + (P(i, 1) - P(j, 1)) ** 2 + (P(i, 2) - P(j, 2)) ** 2 > 0.0004) for (const k of [0.35, 0.65]) clear(P(i, 0) * (1 - k) + P(j, 0) * k, P(i, 1) * (1 - k) + P(j, 1) * k, P(i, 2) * (1 - k) + P(j, 2) * k, [i, j]);
  }
  // (2: it lies on the cloth, and goes with it)
  for (const i of free) if (rests[i]) under[i] = 2;
  return under;
}
