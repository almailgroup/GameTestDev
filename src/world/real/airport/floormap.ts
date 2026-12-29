/**
 * What the terminal's floors have on them, seen from straight above, in one small picture for both floors: how
 * dark the floor is by what stands on it, how high that is (so the polished stone can have its foot in it), and
 * where lamps hang low over seats, desks and shops. Worked out once, off the page's thread; the material reads it
 * (materials.ts), so none of it's a light or a pass of its own. Pure (no three.js).
 */
import type { Draft, Level } from "./draft";
import { LEVEL } from "./draft";

/** a floor's place on the plan, and in the picture (its first row) */
export interface Sheet { u0: number; v0: number; w: number; h: number; row: number }
export interface FloorMap { w: number; h: number; /** m a texel */ step: number; sheets: readonly [Sheet, Sheet]; px: Uint8Array }
/** a height of 255 is so many metres */
export const HIGH_M = 5;
const AREA: readonly (readonly [number, number, number, number])[] = [[-152, 36, 118, 200], [-262, -204, 296, 100]];
/** how far a lamp's pool goes, m, and how strong, by what it's over */
const POOL: Record<string, readonly [number, number]> = { seat: [2.6, 0.2], table: [2.4, 0.42], till: [3, 0.6], desk: [2.8, 0.4], counter: [2.2, 0.3], browse: [2.2, 0.25] };

export function floorMap(d: Draft, step: number): FloorMap {
  const size = AREA.map(a => [Math.ceil((a[2] - a[0]) / step), Math.ceil((a[3] - a[1]) / step)] as const), w = Math.max(size[0]![0], size[1]![0]), h = size[0]![1] + size[1]![1];
  const sheets = AREA.map((a, k) => ({ u0: a[0], v0: a[1], w: size[k]![0], h: size[k]![1], row: k ? size[0]![1] : 0 })) as unknown as [Sheet, Sheet];
  const n = w * h, dark = new Float32Array(n), high = new Float32Array(n), warm = new Float32Array(n);
  const spot = (l: Level, u: number, v: number, r: number, f: (u: number, v: number, i: number) => void): void => {
    const s = sheets[l]!, i0 = Math.max(0, Math.floor((u - r - s.u0) / step)), i1 = Math.min(s.w - 1, Math.ceil((u + r - s.u0) / step)), j0 = Math.max(0, Math.floor((v - r - s.v0) / step)), j1 = Math.min(s.h - 1, Math.ceil((v + r - s.v0) / step));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(s.u0 + (i + 0.5) * step, s.v0 + (j + 0.5) * step, (s.row + j) * w + i);
  };
  for (const q of d.solids) {
    if (q.kind === "glass" || Math.min(q.w, q.d) < 0.1) continue;
    for (const l of [0, 1] as const) {
      const y = LEVEL[l]!; if (q.y0 > y + 0.4 || q.y1 < y + 0.25 || q.y0 < y - 3) continue;
      const c = Math.cos(q.yaw), s = Math.sin(q.yaw), a = q.w / 2, b = q.d / 2, R = Math.hypot(a, b) + 1.2, up = Math.min(1, (q.y1 - y) / HIGH_M), reach = Math.min(0.9, 0.35 + (q.y1 - y) * 0.3);
      spot(l, q.u, q.v, R, (u, v, i) => {
        const x = (u - q.u) * c - (v - q.v) * s, z = (u - q.u) * s + (v - q.v) * c, ex = Math.abs(x) - a, ez = Math.abs(z) - b, out = Math.hypot(Math.max(0, ex), Math.max(0, ez)), e = out > 0 ? out : Math.max(ex, ez);
        const k = Math.min(1, Math.max(0, 1 - e / reach)); dark[i] = Math.max(dark[i]!, k * k * 0.9); if (e < step * 0.6) high[i] = Math.max(high[i]!, up * Math.min(1, Math.max(0, 0.6 - e / step)));
      });
    }
  }
  const pool = (l: Level, u: number, v: number, r: number, k: number, wide = 0, yaw = 0): void => { const c = Math.cos(yaw), s = Math.sin(yaw); spot(l, u, v, r * 1.6 + wide, (a, b, i) => { const x = Math.max(0, Math.abs((a - u) * c - (b - v) * s) - wide), z = (a - u) * s + (b - v) * c; const g = k * Math.exp(-(x * x + z * z) / (r * r) * 1.6); warm[i] = 1 - (1 - warm[i]!) * (1 - g); }); };
  for (const p of d.places) { const q = POOL[p.kind]; if (q) pool(p.level, p.u, p.v, q[0], q[1]); }
  // (each shop's front throws its light out before it)
  for (const s of d.signs) if (s.style === "shop") { const l: Level = s.y > LEVEL[1] ? 1 : 0; pool(l, s.u + Math.sin(s.yaw) * 1.2, s.v + Math.cos(s.yaw) * 1.2, 3.4, 0.7, s.w * 0.5, s.yaw); }
  for (const p of d.pools) pool(p.level, p.u, p.v, p.r, p.k);
  const px = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { px[i * 4] = Math.round(dark[i]! * 255); px[i * 4 + 1] = Math.round(high[i]! * 255); px[i * 4 + 2] = Math.round(Math.min(1, warm[i]!) * 255); px[i * 4 + 3] = 255; }
  return { w, h, step, sheets, px };
}
