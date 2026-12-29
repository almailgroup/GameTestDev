/**
 * The gold a girl of the Gulf wears on her hair for a feast (Gergean, the National Day): a band round the brow with small discs
 * hanging from it, and over the crown a strip along the parting, a net of discs, or a chain down either side. It's no piece of the
 * kit: it's laid here on the hair she has, whatever that is, as straps are on what's worn (strap.ts).
 */
type V3 = [number, number, number];
export interface Gold { at: V3[]; n: V3[]; tris: number[] }
/** points it can come to at most */
export const GOLD_ROOM = 1100;

const ROUND = 40, UP = 26, TAU = Math.PI * 2;
/** how far out from the middle of the head what's on it comes, every way: `turn` round from the front to her left, `up` from level */
function dome(pos: Float32Array, tris: readonly number[], c: V3): (turn: number, up: number) => number {
  const far = new Float32Array(ROUND * (UP + 1));
  const put = (x: number, y: number, z: number): void => {
    x -= c[0]; y -= c[1]; z -= c[2];
    const r = Math.hypot(x, y, z); if (r > 0.2 || r < 0.04) return;
    const u = Math.asin(y / r); if (u < -0.7) return;
    const i = Math.round(((Math.atan2(x, z) / TAU + 1) % 1) * ROUND) % ROUND, j = Math.min(UP, Math.round(((u + 0.7) / (Math.PI / 2 + 0.7)) * UP)), q = j * ROUND + i;
    if (r > far[q]!) far[q] = r;
  };
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t]! * 3, b = tris[t + 1]! * 3, d = tris[t + 2]! * 3;
    if (Math.max(pos[a + 1]!, pos[b + 1]!, pos[d + 1]!) < c[1] - 0.09) continue;
    for (let i = 0; i <= 4; i++) for (let j = 0; i + j <= 4; j++) { const u = i / 4, v = j / 4, w = 1 - u - v; put(pos[a]! * u + pos[b]! * v + pos[d]! * w, pos[a + 1]! * u + pos[b + 1]! * v + pos[d + 1]! * w, pos[a + 2]! * u + pos[b + 2]! * v + pos[d + 2]! * w); }
  }
  // (what no point fell in is as its neighbours are; and it lies over the highest near by, evenly)
  for (let t = 0; t < 3; t++) for (let j = 0; j <= UP; j++) for (let i = 0; i < ROUND; i++) if (!far[j * ROUND + i]) { let s = 0, n = 0; for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const v = far[Math.min(UP, Math.max(0, j + q)) * ROUND + ((i + p + ROUND) % ROUND)]!; if (v) { s += v; n++; } } if (n) far[j * ROUND + i] = s / n; }
  const top = far.slice(UP * ROUND).reduce((a, b) => Math.max(a, b), 0);
  far.fill(top, UP * ROUND);
  const even = far.slice();
  for (let j = 0; j <= UP; j++) for (let i = 0; i < ROUND; i++) { let s = 0, m = 0; for (const [p, q] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const v = far[Math.min(UP, Math.max(0, j + q)) * ROUND + ((i + p + ROUND) % ROUND)]!; s += v / 5; m = Math.max(m, v); } even[j * ROUND + i] = Math.max(far[j * ROUND + i]!, (s + m) / 2); }
  return (turn, up) => {
    const x = ((turn / TAU % 1) + 1) % 1 * ROUND, y = Math.min(UP - 0.001, Math.max(0, ((up + 0.7) / (Math.PI / 2 + 0.7)) * UP)), i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, at = (p: number, q: number) => even[q * ROUND + (p % ROUND)]!;
    return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
  };
}

/** `which`: 1 a strip over the parting, 2 a net of discs, 3 a chain down either side of the face. `fine`: 0 close by, 1 a few steps off, 2 afar. */
export function goldOn(pos: Float32Array, tris: readonly number[], middle: V3, which: number, fine: 0 | 1 | 2): Gold {
  const g: Gold = { at: [], n: [], tris: [] }, far = dome(pos, tris, middle);
  const way = (turn: number, up: number): V3 => [Math.sin(turn) * Math.cos(up), Math.sin(up), Math.cos(turn) * Math.cos(up)];
  const put = (turn: number, up: number, off: number): V3 => { const w = way(turn, up), r = far(turn, up) + off; return [middle[0] + w[0] * r, middle[1] + w[1] * r, middle[2] + w[2] * r]; };
  const push = (p: V3, n: V3): number => { const l = Math.hypot(...n) || 1; g.at.push(p); g.n.push([n[0] / l, n[1] / l, n[2] / l]); return g.at.length - 1; };
  const less = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  /** a band along a path of (turn, up), so wide, rounded over its width */
  const band = (path: readonly (readonly [number, number])[], wide: number, thick: number): void => {
    let was: number[] | null = null;
    path.forEach(([t, u], i) => {
      const a = path[Math.max(0, i - 1)]!, b = path[Math.min(path.length - 1, i + 1)]!, p = put(t, u, thick), along = less(put(b[0], b[1], 0), put(a[0], a[1], 0)), n = way(t, u), s = cross(along, n), l = Math.hypot(...s) || 1, k = wide / 2 / l;
      const at = (x: number): V3 => [p[0] + s[0] * k * x, p[1] + s[1] * k * x, p[2] + s[2] * k * x], tip = (x: number): V3 => [n[0] + (s[0] / l) * x, n[1] + (s[1] / l) * x, n[2] + (s[2] / l) * x], low = (x: number): V3 => { const q = at(x); return [q[0] - n[0] * thick * 0.8, q[1] - n[1] * thick * 0.8, q[2] - n[2] * thick * 0.8]; };
      const row = fine ? [push(low(-1), tip(-0.7)), push(low(1), tip(0.7))] : [push(low(-1), tip(-1.2)), push(at(-0.55), tip(-0.35)), push(at(0.55), tip(0.35)), push(low(1), tip(1.2))];
      if (was) for (let c = 0; c + 1 < row.length; c++) g.tris.push(was[c]!, row[c]!, was[c + 1]!, was[c + 1]!, row[c]!, row[c + 1]!);
      was = row;
    });
  };
  /** a disc lying on what's there, a little domed */
  const disc = (t: number, u: number, size: number, off = 0.003): void => {
    const p = put(t, u, off), n = way(t, u), x = cross([0, 1, 0], n), l = Math.hypot(...x) || 1, X: V3 = l < 0.05 ? [1, 0, 0] : [x[0] / l, x[1] / l, x[2] / l], Y = cross(n, X), many = fine ? 4 : size > 0.007 ? 10 : 6, c = push([p[0] + n[0] * size * 0.22, p[1] + n[1] * size * 0.22, p[2] + n[2] * size * 0.22], n), first = g.at.length;
    for (let i = 0; i < many; i++) { const a = (i / many) * TAU, d: V3 = [0, 1, 2].map(k => X[k]! * Math.cos(a) + Y[k]! * Math.sin(a)) as V3; push([0, 1, 2].map(k => p[k]! + d[k]! * size) as V3, [0, 1, 2].map(k => n[k]! + d[k]! * 0.6) as V3); }
    for (let i = 0; i < many; i++) g.tris.push(c, first + i, first + ((i + 1) % many));
  };
  // round the head: over the hairline in front, level over the ears, a little lower behind
  const line = (t: number): number => 0.20 + 0.16 * Math.cos(t) - 0.03 * Math.cos(2 * t), steps = [36, 20, 12][fine]!;
  band(Array.from({ length: steps + 1 }, (_, i) => [(i / steps) * TAU, line((i / steps) * TAU)] as const), 0.010, 0.0035);
  if (fine < 2) for (let i = -8; i <= 8; i += fine ? 2 : 1) { const t = i * 0.115; disc(t, line(t) - 0.085 - 0.03 * Math.cos(t * 1.6), fine ? 0.0055 : i ? 0.0045 : 0.007, 0.0022); }
  const crown = 1.32;
  if (which === 1) { band(Array.from({ length: [12, 7, 4][fine]! + 1 }, (_, i) => [0, line(0) + (i / [12, 7, 4][fine]!) * (crown - line(0))] as const), 0.014, 0.004); disc(0, crown + 0.05, 0.019, 0.004); }
  else if (which === 2) {
    disc(0, crown + 0.05, 0.016, 0.004);
    if (fine < 2) for (const t0 of [0, 0.62, -0.62, 1.24, -1.24, 1.95, -1.95, Math.PI]) for (let i = 1, n = fine ? 3 : 6; i < n; i++) disc(t0, line(t0) + (i / n) * (crown - 0.12 - line(t0)), fine ? 0.008 : 0.0058);
  } else {
    band(Array.from({ length: [16, 8, 5][fine]! + 1 }, (_, i, m = [16, 8, 5][fine]!) => { const x = (i / m) * 2 - 1; return [Math.sign(x) * 1.45, line(1.45) + (1 - Math.abs(x)) * (Math.PI / 2 - line(1.45))] as const; }), 0.008, 0.0035);
    if (fine < 2) for (const s of [1, -1]) for (let i = 1; i <= (fine ? 2 : 4); i++) disc(s * 1.18, line(1.18) - i * (fine ? 0.16 : 0.085), i === (fine ? 2 : 4) ? 0.008 : 0.0045);
  }
  return g;
}
