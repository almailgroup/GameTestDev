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
 * (three numbers each, by `pos`) that it can lie on. `over`: a scarf's, that hangs over it.
 */
export function seat(pos: Float32Array, at: number, n: number, tris: ArrayLike<number>, on: ArrayLike<number>, over: ArrayLike<number> = []): void {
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
  /** a bag, a buckle, a card; or a strap: long, and nothing of it over its own middle on one side or another */
  const lump = (p: number[], lo: number[], hi: number[]): boolean => {
    const c = lo.map((v, k) => (v + hi[k]!) / 2), far = Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / 2;
    if (far < 0.12 || p.length <= 24) return true;
    for (let q = 0; q < 3; q++) for (const s of [1, -1]) if (!p.some(i => (P(i, q) - c[q]!) * s > 0.008 && Math.hypot(P(i, (q + 1) % 3) - c[(q + 1) % 3]!, P(i, (q + 2) % 3) - c[(q + 2) % 3]!) < far * 0.75)) return false;
    return true;
  };
  const strap: number[] = [], bags: { p: number[]; lo: number[]; hi: number[] }[] = [];
  for (const p of parts.values()) {
    const lo = [9, 9, 9], hi = [-9, -9, -9];
    for (const i of p) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c]!, P(i, c)); hi[c] = Math.max(hi[c]!, P(i, c)); }
    if (!lump(p, lo, hi)) { strap.push(...p); continue; }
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
  for (const i of strap) {
    const d = off(P(i, 0), P(i, 1), P(i, 2)), v = veil ? veil(P(i, 0), P(i, 1), P(i, 2)) : -1;
    if (veil && v > -0.012 && v < 0.05) for (let c = 0; c < 3; c++) pos[(at + i) * 3 + c]! -= out[c]! * 0.022;
    else if (d < 0.002) for (let c = 0; c < 3; c++) pos[(at + i) * 3 + c]! += out[c]! * (0.003 - d);
  }
}
