// The driver's door cut out of a body along its shut lines.
//
// Most models' doors are loose pieces of their own (the skin, the card, the glass, the frame round
// it), though nothing says so but where they are; some models' skins run on into the next door or
// the cladding along the sill. A car's `door` rule (cars.mjs) draws the door's outline as it's seen
// from its side (`outline`: [z, y] points, along the gaps round it): every loose piece inside it is
// the door's, and the ones named in `cut` that cross it are cut along it. Between the skin and the
// card a cut door is open at its edge, and so is the body it came out of: both are given an edge
// (`edges`), the door's as deep as it is there, the body's jamb facing it.

import { cross, norm } from "./lib.mjs";

/** is (z, y) inside the outline? */
export function inside(outline, z, y) {
  let s = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [zi, yi] = outline[i], [zj, yj] = outline[j];
    if (yi > y !== yj > y && z < ((zj - zi) * (y - yi)) / (yj - yi) + zi) s = !s;
  }
  return s;
}

/** how far (z, y) is from the outline's line */
export function offLine(outline, z, y) {
  let best = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const [az, ay] = outline[i], [bz, by] = outline[(i + 1) % outline.length], dz = bz - az, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((z - az) * dz + (y - ay) * dy) / (dz * dz + dy * dy || 1)));
    best = Math.min(best, Math.hypot(z - az - dz * t, y - ay - dy * t));
  }
  return best;
}

/** is a loose piece all inside the outline (give or take `slack` m)? */
export function pieceInside(p, c, outline, slack = 0.02) {
  // (a tall narrow strip up its back edge is the seat belt on the pillar)
  if (c.hi[1] - c.lo[1] > 0.6 && c.hi[2] - c.lo[2] < 0.24 && c.hi[0] - c.lo[0] < 0.26 && c.lo[2] < Math.min(...outline.map(q => q[0])) + 0.2) return false;
  const seen = new Set();
  let out = 0;
  for (const t of c.tris) for (let k = 0; k < 3; k++) {
    const i = p.I[t + k];
    if (seen.has(i)) continue;
    seen.add(i);
    const y = p.P[i * 3 + 1], z = p.P[i * 3 + 2];
    if (!inside(outline, z, y) && offLine(outline, z, y) > slack) out++;
  }
  return out <= seen.size * 0.02;
}

/**
 * Cut the primitives a door's `cut` names (each { match, x: only faces further out than this, line: an
 * outline of its own: a card ends before the skin does }) along its outline: the part inside comes back as primitives of its own (`isDoor`), the rest stays.
 */
export function cutOut(prims, door, tagOf, log = () => {}) {
  const made = [];
  for (const rule of door.cut ?? []) {
   const L = rule.line ?? door.outline, zs = L.map(q => q[0]), ys = L.map(q => q[1]), box = [Math.min(...zs), Math.max(...zs), Math.min(...ys), Math.max(...ys)];
   for (const p of prims) {
    if (p.isDoor || !rule.match.test(tagOf(p))) continue;
    const P = Array.from(p.P), N = Array.from(p.N), UV = p.UV ? Array.from(p.UV) : null, stay = [], go = [];
    const mids = new Map();
    /** a new corner on the edge i–j, `s` of the way */
    const between = (i, j, s) => {
      const key = i < j ? `${i},${j},${Math.round(s * 1e4)}` : `${j},${i},${Math.round((1 - s) * 1e4)}`;
      let k = mids.get(key);
      if (k !== undefined) return k;
      k = P.length / 3;
      for (let a = 0; a < 3; a++) P.push(P[i * 3 + a] + (P[j * 3 + a] - P[i * 3 + a]) * s);
      N.push(...norm([0, 1, 2].map(a => N[i * 3 + a] + (N[j * 3 + a] - N[i * 3 + a]) * s)));
      if (UV) for (let a = 0; a < 2; a++) UV.push(UV[i * 2 + a] + (UV[j * 2 + a] - UV[i * 2 + a]) * s);
      mids.set(key, k);
      return k;
    };
    const zy = i => [P[i * 3 + 2], P[i * 3 + 1]];
    for (let t = 0; t < p.I.length; t += 3) {
      let tris = [[p.I[t], p.I[t + 1], p.I[t + 2]]];
      const q = tris[0].map(zy), xs = tris[0].map(i => P[i * 3]);
      const lo = [Math.min(...q.map(a => a[0])), Math.min(...q.map(a => a[1]))], hi = [Math.max(...q.map(a => a[0])), Math.max(...q.map(a => a[1]))];
      if (Math.min(...xs) < (rule.x ?? 0.6) || hi[0] < box[0] || lo[0] > box[1] || hi[1] < box[2] || lo[1] > box[3]) { stay.push(...tris[0]); continue; }
      for (let e = 0; e < L.length; e++) {
        const [az, ay] = L[e], [bz, by] = L[(e + 1) % L.length], dz = bz - az, dy = by - ay, len = Math.hypot(dz, dy);
        if (len < 1e-6) continue;
        const next = [];
        for (const tr of tris) {
          const d = tr.map(i => { const [z, y] = zy(i); return ((z - az) * dy - (y - ay) * dz) / len; });
          const side = d.map(x => (x > 2e-4 ? 1 : x < -2e-4 ? -1 : 0));
          // (across this line, and where the line's piece is, not where it would run on to)
          if (!(side.includes(1) && side.includes(-1)) || !meets(tr.map(zy), [az, ay], [bz, by])) { next.push(tr); continue; }
          const k0 = [0, 1, 2].find(k => side[k] !== 0 && side[(k + 1) % 3] !== side[k] && side[(k + 2) % 3] !== side[k]);
          const [a, b, c] = [tr[k0], tr[(k0 + 1) % 3], tr[(k0 + 2) % 3]], [da, db, dc] = [d[k0], d[(k0 + 1) % 3], d[(k0 + 2) % 3]];
          const ab = side[(k0 + 1) % 3] === 0 ? b : between(a, b, da / (da - db)), ac = side[(k0 + 2) % 3] === 0 ? c : between(a, c, da / (da - dc));
          next.push([a, ab, ac]);
          if (ab !== b) next.push([ab, b, c]);
          if (ac !== c) next.push([ab, c, ac]);
        }
        tris = next;
      }
      for (const tr of tris) {
        const m = tr.map(zy), z = (m[0][0] + m[1][0] + m[2][0]) / 3, y = (m[0][1] + m[1][1] + m[2][1]) / 3;
        (inside(L, z, y) ? go : stay).push(...tr);
      }
    }
    if (!go.length) continue;
    p.P = Float32Array.from(P); p.N = Float32Array.from(N); if (UV) p.UV = Float32Array.from(UV);
    p.I = Uint32Array.from(stay);
    made.push({ ...p, P: p.P.slice(), N: p.N.slice(), I: Uint32Array.from(go), isDoor: true });
    log(`  the door: ${go.length / 3} triangles cut out of ${tagOf(p).split("/").pop()}`);
   }
  }
  return made;
}

/** does a triangle ([z, y] corners) meet the stretch a–b? */
function meets(t, a, b) {
  if (within(t, a) || within(t, b)) return true;
  for (let i = 0; i < 3; i++) if (crosses(t[i], t[(i + 1) % 3], a, b)) return true;
  return false;
}
const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const crosses = (a, b, c, d) => turn(a, b, c) * turn(a, b, d) <= 0 && turn(c, d, a) * turn(c, d, b) <= 0;
function within(t, p) { const s = [0, 1, 2].map(i => turn(t[i], t[(i + 1) % 3], p)); return s.every(x => x >= 0) || s.every(x => x <= 0); }

/** the outline as points every `step` m, moved `by` m in (or, less than 0, out) */
export function trace(outline, step, by = 0) {
  let area = 0;
  for (let i = 0; i < outline.length; i++) { const [a, b] = [outline[i], outline[(i + 1) % outline.length]]; area += a[0] * b[1] - b[0] * a[1]; }
  const s = Math.sign(area), out = [];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length], dz = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dz, dy), n = Math.max(1, Math.round(len / step));
    // (inwards: to the left of the way round, if it goes anticlockwise)
    const nz = (-dy / len) * s, ny = (dz / len) * s;
    for (let k = 0; k < n; k++) out.push({ z: a[0] + dz * (k / n) + nz * by, y: a[1] + dy * (k / n) + ny * by, nz, ny });
  }
  return out;
}

/**
 * The edges: a strip round the outline, `inset` m inside it (the door's) or outside (the body's jamb),
 * from the skin in to the card (or `depth` m in). `tris`: the corners (nine numbers each) of the
 * faces it's to join: the door's, or the body's. `bare`: boxes ([z0, z1, y0, y1]) of the outline left
 * without one: a pillar so thin the strip would show in the windscreen. `over`: [y, m]: above that
 * height no more than so deep (a pillar's jamb would stand across the windscreen). Returns { P, N, I }
 * (both sides drawn).
 */
export function edge(outline, tris, { inset = 0.004, depth = 0.07, most = 0.12, seek = 0.012, xMin = 0.55, step = 0.03, facing = 1, top = Infinity, bare = [], over = null } = {}) {
  const line = trace(outline, step, inset), look = trace(outline, step, Math.sign(inset) * (Math.abs(inset) + seek));
  const n = line.length, outX = new Float32Array(n).fill(-Infinity), inX = new Float32Array(n).fill(Infinity);
  for (let t = 0; t < tris.length; t += 9) {
    const z = [tris[t + 2], tris[t + 5], tris[t + 8]], y = [tris[t + 1], tris[t + 4], tris[t + 7]], x = [tris[t], tris[t + 3], tris[t + 6]];
    if (Math.max(...x) < xMin) continue;
    const z0 = Math.min(...z), z1 = Math.max(...z), y0 = Math.min(...y), y1 = Math.max(...y), area = (z[1] - z[0]) * (y[2] - y[0]) - (z[2] - z[0]) * (y[1] - y[0]);
    if (Math.abs(area) < 1e-10) continue;
    for (let i = 0; i < n; i++) {
      const q = look[i];
      if (q.z < z0 || q.z > z1 || q.y < y0 || q.y > y1) continue;
      const b = ((q.z - z[0]) * (y[2] - y[0]) - (z[2] - z[0]) * (q.y - y[0])) / area, c = ((z[1] - z[0]) * (q.y - y[0]) - (q.z - z[0]) * (y[1] - y[0])) / area;
      if (b < 0 || c < 0 || b + c > 1) continue;
      const X = x[0] + b * (x[1] - x[0]) + c * (x[2] - x[0]);
      if (X < xMin) continue;
      outX[i] = Math.max(outX[i], X); inX[i] = Math.min(inX[i], X);
    }
  }
  // (how many places along the line the nearest one is that met a skin)
  const met = Float32Array.from(outX, x => (x > -Infinity ? 0 : Infinity));
  for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { const a = (i + n - 1) % n, b = n - 1 - i, c = (b + 1) % n; met[i] = Math.min(met[i], met[a] + 1); met[b] = Math.min(met[b], met[c] + 1); }
  // (where nothing's met (the window's corner, a gap), as at the next place that has something)
  const fill = (a, bad) => { for (let i = 0; i < n; i++) if (a[i] === bad) for (let k = 1; k < n; k++) { const l = a[(i - k + n) % n], r = a[(i + k) % n]; if (l !== bad && !Object.is(l, NaN)) { a[i] = l; break; } if (r !== bad) { a[i] = r; break; } } };
  fill(outX, -Infinity);
  // (a skin turns in as it goes up to the roof, but doesn't jump: a mirror stands over the line as it's seen from the side)
  { const far = Float32Array.from(outX); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const y = Math.abs(look[i].y - look[j].y), z = Math.abs(look[i].z - look[j].z); if (y + z < 0.6) outX[i] = Math.min(outX[i], far[j] + 0.012 + y * 0.7 + z * 0.15); } }
  for (let i = 0; i < n; i++) { if (!(inX[i] < outX[i] - 0.015)) inX[i] = outX[i] - depth; inX[i] = Math.max(inX[i], outX[i] - most); if (over && line[i].y > over[0]) inX[i] = Math.max(inX[i], outX[i] - over[1]); }
  // (evened out a little: a handle's or a fold's face caught here and there)
  const even = a => { const b = Float32Array.from(a); for (let i = 0; i < n; i++) { const w = [-2, -1, 0, 1, 2].map(k => b[(i + k + n) % n]).sort((x, y) => x - y); a[i] = w[2]; } };
  even(outX); even(inX);
  const P = [], N = [], I = [];
  for (let i = 0; i < n; i++) {
    const a = line[i], b = line[(i + 1) % n], j = (i + 1) % n, o = P.length / 3;
    // (`top`: none over that height, where a door's glass has no frame round it)
    if (Math.max(a.y, b.y) > top) continue;
    // (nor where there's no skin near for it to join: it would stand in the air)
    if (Math.max(met[i], met[j]) > 3) continue;
    if (bare.some(r => (a.z + b.z) / 2 >= r[0] && (a.z + b.z) / 2 <= r[1] && (a.y + b.y) / 2 >= r[2] && (a.y + b.y) / 2 <= r[3])) continue;
    P.push(outX[i] - 0.002, a.y, a.z, outX[j] - 0.002, b.y, b.z, inX[j], b.y, b.z, inX[i], a.y, a.z);
    // (the door's edge faces out of the outline, the jamb into it)
    const nn = [0, -a.ny * facing, -a.nz * facing];
    for (let k = 0; k < 4; k++) N.push(...nn);
    const g = cross([P[o * 3 + 3] - P[o * 3], P[o * 3 + 4] - P[o * 3 + 1], P[o * 3 + 5] - P[o * 3 + 2]], [P[o * 3 + 6] - P[o * 3], P[o * 3 + 7] - P[o * 3 + 1], P[o * 3 + 8] - P[o * 3 + 2]]);
    if (g[0] * nn[0] + g[1] * nn[1] + g[2] * nn[2] > 0) I.push(o, o + 1, o + 2, o, o + 2, o + 3); else I.push(o, o + 2, o + 1, o, o + 3, o + 2);
  }
  return { P: Float32Array.from(P), N: Float32Array.from(N), I: Uint32Array.from(I) };
}
