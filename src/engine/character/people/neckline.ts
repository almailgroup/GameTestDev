/**
 * A band sewn round a neckline. The kit's blouses and open robes end at the neck in the edges of their own triangles, a finger
 * apart and no two at one height; here the line those make is evened out all round, and a narrow band laid along it over them.
 */
type V3 = [number, number, number];
export interface Band { at: V3[]; n: V3[]; bone: number[]; wgt: number[]; tris: number[] }
/** one garment, as it lies: its points, their bones, its triangles (those that are drawn) */
export interface Cloth { pos: Float32Array; bone: Uint8Array; wgt: Uint8Array; tris: ArrayLike<number> }
/** points it can come to at most */
export const BAND_ROOM = 200;
const TAU = Math.PI * 2;
/** no lower and no further out from the neck is a neckline, m */
const LOW = 1.395, OUT = 0.135;

export function bandOn(c: Cloth, wide: number, thick: number, steps: number, open: boolean): Band | null {
  const Z = -0.012, MANY = 72, tops: ({ a: number; r: number; y: number; i: number } | null)[] = Array.from({ length: MANY }, () => null);
  // (what's worn climbs to the neck all round and ends there: the highest of it, every way, is the edge)
  for (let t = 0; t < c.tris.length; t += 3) for (const [p, q] of [[0, 1], [1, 2], [2, 0]] as const) {
    const i = c.tris[t + p]!, j = c.tris[t + q]!;
    if (c.pos[i * 3 + 1]! < LOW) continue;
    for (const f of [0, 0.25, 0.5]) {
      const at = (k: number) => c.pos[i * 3 + k]! * (1 - f) + c.pos[j * 3 + k]! * f, x = at(0), y = at(1), z = at(2) - Z, r = Math.hypot(x, z);
      if (y < LOW || y > 1.56 || r > OUT || r < 0.035) continue;
      const a = Math.atan2(x, z), k = Math.floor((a / TAU + 1) * MANY) % MANY, was = tops[k];
      if (!was || y > was.y) tops[k] = { a, r, y, i };
    }
  }
  const ends = tops.filter(e => e !== null);
  if (ends.length < MANY * 0.3) return null;
  const line: ({ r: number; y: number; w: Map<number, number> } | null)[] = [];
  for (let s = 0; s < steps; s++) {
    const a = (s / steps) * TAU;
    let r = 0, y = 0, sum = 0, by = 9;
    const w = new Map<number, number>();
    for (const e of ends) {
      const d = Math.atan2(Math.sin(e.a - a), Math.cos(e.a - a)), k = Math.exp(-((d / 0.24) ** 2)); by = Math.min(by, Math.abs(d)); if (k < 0.01) continue;
      r += e.r * k; y += e.y * k; sum += k;
      for (let q = 0; q < 4; q++) { const b = c.bone[e.i * 4 + q]!, v = c.wgt[e.i * 4 + q]!; if (v) w.set(b, (w.get(b) ?? 0) + v * k); }
    }
    // (a robe that's open in front has none there)
    line.push(by > (open ? 0.06 : 0.5) ? null : { r: r / sum, y: y / sum, w });
  }
  const out: Band = { at: [], n: [], bone: [], wgt: [], tris: [] }, across = [-1, -0.45, 0.45, 1], up = [-0.5, 1, 1, -0.6];
  const nth = line.map(() => -1); let made = 0;
  line.forEach((l, s) => { if (l) nth[s] = made++; });
  line.forEach((l, s) => {
    if (!l) return;
    const a = (s / steps) * TAU, x = Math.sin(a), z = Math.cos(a);
    // (it lies as the shoulders do beside a neck: steep in front and behind, flatter at the sides)
    const side = Math.abs(x), flat = 0.45 + 0.4 * side, m = Math.hypot(flat, 1), n: V3 = [x / m, flat / m, z / m], d: V3 = [x * flat / m, -1 / m, z * flat / m];
    const top = [...l.w].sort((p, q) => q[1] - p[1]).slice(0, 4), all = top.reduce((p, q) => p + q[1], 0) || 1;
    const w = top.map(q => Math.round((q[1] / all) * 255)); w[0]! += 255 - w.reduce((p, q) => p + q, 0);
    across.forEach((k, c) => {
      const o = k * wide / 2 + wide * 0.2, h = up[c]! * thick;
      out.at.push([x * l.r + d[0] * o + n[0] * h, l.y + d[1] * o + n[1] * h, z * l.r + Z + d[2] * o + n[2] * h]);
      const t: V3 = [n[0] + d[0] * k * 0.8, n[1] + d[1] * k * 0.8, n[2] + d[2] * k * 0.8], q = Math.hypot(...t); out.n.push([t[0] / q, t[1] / q, t[2] / q]);
      for (let b = 0; b < 4; b++) { out.bone.push(top[b]?.[0] ?? 0); out.wgt.push(w[b] ?? 0); }
      const here = nth[s]! * 4 + c, next = nth[(s + 1) % steps]! * 4 + c;
      if (c < 3 && next >= 0) out.tris.push(here, here + 1, next, next, here + 1, next + 1);
    });
  });
  return out;
}
