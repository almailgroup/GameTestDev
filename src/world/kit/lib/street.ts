import type { Kit } from "../Kit";
import { fin, strip } from "./bars";
import { flatRoof } from "./roofs";

/** the street's end of a tower: what's seen walking past it (its ground floor, its doors, the posts between its panes, its podium) */

type P2 = [number, number];

/** each wall of an outline in turn, in a frame at its middle on the ground: x along it, +z out of it. `fn`: its length, its place round, how far it looks south (1) or north (−1) */
export function walls(k: Kit, pts: readonly P2[], fn: (len: number, i: number, south: number) => void): void {
  const n = pts.length, cx = pts.reduce((a, p) => a + p[0], 0) / n, cz = pts.reduce((a, p) => a + p[1], 0) / n;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!, b = pts[(i + 1) % n]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (L < 0.3) continue;
    let nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L;
    if (nx * (mx - cx) + nz * (mz - cz) < 0) { nx = -nx; nz = -nz; }
    k.place(mx, 0, mz, Math.atan2(nx, nz), () => fn(L, i, nz));
  }
}

/** the boards under a dark canopy's frame, w × d about (x, z) at y, looking down: pale timber, which holds the light */
export function soffit(k: Kit, x: number, y: number, z: number, w: number, d: number, col = "#a08a6c"): void {
  k.quad([x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2], col, { night: 0.22 });
}

/** the way in, in a wall facing +z: doors in pairs in their frame, a canopy out over them, mats and two bollard lights before it */
export function entrance(k: Kit, w: number, metal = "#c9ced2", h = 5): void {
  k.lod(1);
  k.box(0, 0.02, 0.24, w, h - 0.7, 0.3, "#5b7480", { gloss: 0.85, night: 0.75 });
  k.box(0, h - 0.68, 1.7, w + 1.6, 0.3, 3.6, metal);
  for (const s of [-1, 1]) { k.cyl(s * (w / 2 + 0.3), 0, 3.1, 0.14, h - 0.68, metal, { seg: 10 }); k.box(s * w / 2, 0, 0.32, 0.16, h - 0.7, 0.32, metal); }
  k.lod(2);
  k.box(0, 2.6, 0.4, w, 0.12, 0.12, metal);
  for (let i = 0, n = Math.max(1, Math.floor(w / 2.6)); i < n; i++) { const x = (i - (n - 1) / 2) * 2.5; for (const s of [-1, 1]) { k.box(x + s * 0.55, 0.04, 0.41, 1.04, 2.5, 0.05, "#7d97a3", { gloss: 0.9, night: 0.85 }); k.box(x + s * 0.12, 0.85, 0.46, 0.04, 0.9, 0.05, "#e4e8ea"); } k.box(x, 0.03, 1.6, 2.2, 0.03, 1.5, "#4c4a48"); }
}

/** a glass tower's ground floor round its outline: a granite foot, tall glass between posts, a band over it, a way in north and south */
export function groundFloor(k: Kit, pts: readonly P2[], o: { h?: number; stone?: string; metal?: string; doors?: boolean; on?: (wall: number) => boolean } = {}): void {
  const h = o.h ?? 5.2, stone = o.stone ?? "#8f8a82", metal = o.metal ?? "#c9ced2";
  let best = [0, 0];
  walls(k, pts, (L, i, s) => { const q = s > 0 ? 0 : 1; if (Math.abs(s) > 0.8 && (!o.on || o.on(i))) best[q] = Math.max(best[q]!, L); });
  walls(k, pts, (L, i, s) => {
    if (o.on && !o.on(i)) return;
    k.lod(1);
    k.box(0, -0.4, 0.12, L + 0.24, 0.95, 0.4, stone, { sat: true });
    k.box(0, 0.5, 0.06, L, h - 0.9, 0.14, "#4a6370", { gloss: 0.8, night: 0.55, sat: true });
    k.box(0, h - 0.5, 0.2, L + 0.4, 0.6, 0.6, metal);
    for (let i = 0, n = Math.max(1, Math.round(L / 2.4)); i <= n; i++) fin(k, -L / 2 + L * i / n, 0.5, 0.05, 0.12, h - 0.9, 0.2, metal);
    if (o.doors !== false && Math.abs(s) > 0.8 && L > 7 && L >= best[s > 0 ? 0 : 1]! - 0.01) { best[s > 0 ? 0 : 1] = Infinity; entrance(k, Math.min(10, L * 0.6), metal, h); }
  });
}

/** the posts between a straight tower's panes, all the way up from y0 to y1, about every `gap` m (`on`: which walls have them) */
export function mullions(k: Kit, pts: readonly P2[], y0: number, y1: number, gap: number, col: string, on: (i: number) => boolean = () => true): void {
  k.lod(1);
  walls(k, pts, (L, i) => { if (on(i)) for (let q = 0, n = Math.max(1, Math.round(L / gap)); q < n; q++) fin(k, -L / 2 + L * (q + 0.5) / n, y0, 0, 0.1, y1 - y0, 0.16, col); });
}

/** a podium of shops and offices, w × d × h about (x, z): piers, shop windows under a canopy, glass over them, its roof behind a parapet */
export function podiumBlock(k: Kit, x: number, z: number, w: number, d: number, h: number, wall: string): void {
  k.lod(0);
  k.box(x, 0, z, w, h, d, wall, { night: 0.06, grain: "ashlar" });
  k.solid(x, z, w, d, 0, h);
  flatRoof(k, x, z, w, d, h, { wall, deck: "#c6bda9", high: 1.1, plant: 0 });
  walls(k, [[x - w / 2, z + d / 2], [x + w / 2, z + d / 2], [x + w / 2, z - d / 2], [x - w / 2, z - d / 2]], (L, _i, s) => {
    const n = Math.max(2, Math.round(L / 6)), b = L / n, door = Math.abs(s) > 0.8;
    k.lod(0);
    k.box(0, 6.1, 0.04, L - 1.2, h - 7.6, 0.1, "#45606e", { gloss: 0.75, night: 0.3 });
    k.lod(1);
    k.box(0, -0.4, 0.14, L + 0.3, 0.9, 0.32, "#8f8a82");
    for (let i = 0; i <= n; i++) k.box(-L / 2 + i * b + (i ? i === n ? -0.42 : 0 : 0.42), 0, 0.22, 0.8, h - 0.1, 0.5, wall, { sat: true });
    for (let i = 0; i < n; i++) {
      const c = -L / 2 + (i + 0.5) * b;
      if (!(door && Math.abs(c) < 5.2)) k.box(c, 0.5, 0.06, b - 1, 3.6, 0.14, i % 3 ? "#4f6875" : "#6b7f86", { gloss: 0.8, night: 0.75 });
      for (const q of [-1, 1]) strip(k, c + q * (b - 0.8) / 6, 6.1, 0.12, 0.1, h - 7.6, "#c9ced2");
      strip(k, c, 6.1 + (h - 7.6) / 2, 0.13, b - 0.8, 0.12, "#c9ced2");
    }
    k.box(0, 4.35, 0.7, L - 0.4, 0.9, 0.16, "#3c444a"); k.box(0, 4.2, 0.9, L + 0.6, 0.16, 1.5, "#b8b3a8");
    k.box(0, h - 1.4, 0.32, L + 0.6, 0.35, 0.5, wall);
    if (door) entrance(k, 8, "#c9ced2", 5.2);
  });
}
