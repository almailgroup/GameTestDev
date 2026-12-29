/**
 * The terminal's moving stairs, moving walks and stairs: their shape (drawn into the hall's meshes: trusses,
 * glass sides, handrails; a stair's own steps), where a step is as it goes round, and what's solid of them.
 */
import { mat, type Mesher } from "../interiors/mesher";
import { Layer } from "../blocks/textures";
import type { Draft, Mover } from "./draft";
import { BELT, CHAR, CREAM, STEEL, STONE, TIMBER } from "./things";

/** how fast they run, m/s; how long a step is, m; how much is flat at each end of a stair */
export const RUN = 0.5, STEP_L = 0.4, FLAT = 1.35;
export const lengthOf = (m: Mover): number => Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]);
/** how high it is `s` m along, over its first end: flat, eased into the slope, and out again */
export function rise(m: Mover, s: number): number {
  const H = m.yb - m.ya, L = lengthOf(m);
  if (!H) return 0;
  const a = FLAT, b = L - FLAT, e = 1.1, t = Math.min(1, Math.max(0, (s - a) / (b - a))), k = e / (b - a), q = t < k ? t * t / (2 * k) : t > 1 - k ? 1 - k - (1 - t) ** 2 / (2 * k) + 0 : t - k / 2;
  return H * Math.min(1, Math.max(0, q / (1 - k)));
}
/** each mover's place: from its first end, X along it, up, Z across */
export const frameOf = (m: Mover): { u: number; v: number; yaw: number; L: number } => ({ u: m.a[0], v: m.a[1], L: lengthOf(m), yaw: Math.atan2(-(m.b[1] - m.a[1]), m.b[0] - m.a[0]) });

const GLASS_SIDE = mat("#9fb9c0", Layer.Plain, 0.9), RUBBER = mat("#1d1f23", Layer.Plain, 0.35);
/** drawn along its own X from its first end; `y` 0 is its first end's floor */
function shape(m: Mesher, q: Mover): void {
  const L = lengthOf(q), W = q.w, up = q.yb !== q.ya, n = up ? 14 : Math.max(2, Math.round(L / 3)), y = (s: number): number => rise(q, s), low = Math.min(0, q.yb - q.ya);
  if (!q.run) {
    // a stair: stone steps, a rail each side and one down the middle
    const H = q.yb - q.ya, k = 34, a = FLAT, d = (L - 2 * FLAT) / k, dir = H > 0 ? 1 : -1, base = Math.min(0, H);
    for (let i = 0; i < k; i++) { const top = H > 0 ? H * (i + 1) / k : H * i / k, x = a + d * (i + 0.5); m.box(x, top - 0.34 < base ? base : top - 0.34, 0, d + 0.01, Math.min(0.34, top - base) || 0.02, W, STONE, { under: true }); m.box(x - dir * (d / 2 - 0.02), top - 0.004, 0, 0.05, 0.01, W, CHAR, { skip: "b" }); }
    for (const [x0, x1, h] of [[0, FLAT, 0], [L - FLAT, L, H]] as const) if (h > base + 0.1) m.box((x0 + x1) / 2, h - 0.34, 0, x1 - x0, 0.338, W, STONE, { under: true });
    for (const z of [-W / 2 + 0.05, 0, W / 2 - 0.05]) { m.bar([a, 0.95, z], [L - a, H + 0.95, z], 0.05, TIMBER); m.bar([a - 0.5, 0.95, z], [a, 0.95, z], 0.05, TIMBER); m.bar([L - a, H + 0.95, z], [L - a + 0.5, H + 0.95, z], 0.05, TIMBER); for (let i = 0; i <= 8; i++) { const x = a + (L - 2 * a) * i / 8, h = H * i / 8; m.box(x, h, z, 0.04, 0.95, 0.04, STEEL); } }
    return;
  }
  for (const s of [-1, 1]) {
    const z = s * (W / 2 + 0.11);
    for (let k = 0; k < n; k++) {
      const a = L * k / n, b = L * (k + 1) / n, ya = y(a), yb = y(b), P = (x: number, h: number, dz: number): number[] => [x, h, z + dz], o = s * 0.1;
      // (the skirt, the glass over it, the handrail; its cheek outside, down to the floor or to the truss's foot)
      const side = (h0: number, h1: number, dz: number, c: typeof STEEL, out: boolean): void => { const p = P(a, ya + h0, dz), q1 = P(b, yb + h0, dz), r = P(b, yb + h1, dz), t = P(a, ya + h1, dz); if ((s > 0) === out) m.quad(p, q1, r, t, c); else m.quad(q1, p, t, r, c); };
      side(0, 0.14, -o, STEEL, false); side(0.14, 0.86, -s * 0.012, GLASS_SIDE, false); side(0.14, 0.86, s * 0.012, GLASS_SIDE, true);
      const foot = up ? 0.55 : 0; side(-foot, 0.14, o, up ? CREAM : STEEL, true);
      const T = (dz: number): number[][] => [P(a, ya + 0.14, dz), P(b, yb + 0.14, dz)], [i0, i1] = T(-o) as [number[], number[]], [o0, o1] = T(o) as [number[], number[]];
      if (s > 0) m.quad(o0, o1, i1, i0, STEEL); else m.quad(i0, i1, o1, o0, STEEL);
      m.bar([a, ya + 0.9, z], [b, yb + 0.9, z], 0.075, RUBBER);
      if (up && s > 0 && ya + yb > 2 * low + 1.3) m.quad(P(a, ya - 0.55, -W - 0.22 - 0.1), P(b, yb - 0.55, -W - 0.22 - 0.1), P(b, yb - 0.55, 0.1), P(a, ya - 0.55, 0.1), CREAM);
    }
  }
  if (!up) m.quad([0, 0.02, W / 2], [L, 0.02, W / 2], [L, 0.02, -W / 2], [0, 0.02, -W / 2], mat("#33363b", Layer.Plain, 0.25, 0, BELT), q.run > 0 ? [0, 0, 0, L, W, L, W, 0] : [0, L, 0, 0, W, 0, W, L]);
  // (the comb plates)
  if (up) for (const [x, h] of [[0.35, 0], [L - 0.35, q.yb - q.ya]] as const) m.box(x, h - 0.02, 0, 0.7, 0.035, W, STEEL, { skip: "b" });
}
/** each drawn with its hall, its sides made solid */
export function drawMovers(d: Draft): void {
  for (const q of d.movers) {
    const f = frameOf(q);
    d.draws.push({ hall: q.hall, u: f.u, v: f.v, y: q.ya, yaw: f.yaw, f: m => shape(m, q) });
    const n = q.ya === q.yb ? 1 : 9, c = Math.cos(f.yaw), s = Math.sin(f.yaw), z = q.run ? q.w / 2 + 0.11 : q.w / 2;
    for (let k = 0; k < n; k++) for (const e of [-1, 1]) {
      const x = f.L * (k + 0.5) / n, a = rise(q, f.L * k / n), b = rise(q, f.L * (k + 1) / n), y0 = q.ya + Math.min(a, b) - (n > 1 ? 0.5 : 0), y1 = q.ya + Math.max(a, b) + 0.9, w = f.L / n;
      d.solids.push({ u: f.u + x * c + e * z * s, v: f.v - x * s + e * z * c, w, d: 0.16, y0, y1, yaw: f.yaw, kind: "low" });
    }
  }
}
