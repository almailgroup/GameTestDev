/**
 * Al Shaheed Park, on its real ground plans (shaheedData.ts, from OpenStreetMap; the satellite picture
 * for where the buildings stand), in two of its phases along the line of the old city wall:
 *
 * - Phase 1, the museums' phase (by Dasman): a wooded park cut by winding paths, the Green Belt Lake,
 *   the botanic garden, the Habitat Museum and the Remembrance Museum half sunk under their green
 *   roofs (the park's famous over-structure green roofs) with glass skylights, the north pavilions,
 *   an open-air amphitheatre, fountain plazas and sculptures.
 * - Phase 3, Al Soor Gardens (by the Shamiya Gate; the site `shaheed`): the great white membrane
 *   canopy over its plaza, the red drum pavilion, the hedge garden round its fountain, the white
 *   hall, the ice rink under its sloping green roof and long skylight, the round plazas, the red
 *   rubber jogging track and the paths, palms and groves.
 *
 * The sites keep the city's own trees off their ground (flora), so each plants its own.
 */
import { rng, type Kit } from "../kit/Kit";
import { inPoly, type P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { fan, hang, lamp, palm, laid, pathStrip, plaque, riser, roundel, sector, tree, upQuad, upTri } from "./siteBuildersExtra";
import { jet as spout } from "./parkLand";
import { jet, onWall } from "./southParts";
import { fin, strip } from "../kit/lib/bars";
import { ringSolids } from "../kit/lib/malls";
import { entrance } from "../kit/lib/street";
import { P1_EDGE, P1_FOOT, P1_GARDEN, P1_LAKE, P1_TRACK, P3_CANOPY, P3_FOOT, P3_HALL, P3_HEDGE, P3_RINK, P3_TRACK } from "./shaheedData";

type V3 = [number, number, number];
const TAU = Math.PI * 2;
const LAWNS = ["#6a9244", "#6c9446", "#689043", "#6d9548"], WALK = "#ddd2bb", TRACK = "#b4543b", ROOF_GREEN = "#5d8a3c", GLASS = "#7fa3b8", WHITE = "#f1efe9", STONE = "#e2d8c6", DARK = "#2a2c30", WATER = "#2c7f93";

/** a polygon rasterised on a grid of `cell` m (rows filled between its edges' crossings): is a point in it, `m` m in from its edge? */
class Mask {
  private readonly x0: number; private readonly z0: number; private readonly nx: number; private readonly nz: number; private readonly bits: Uint8Array;
  constructor(poly: readonly P2[], private readonly cell = 1.5) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    this.x0 = x0; this.z0 = z0;
    this.nx = Math.max(1, Math.ceil((x1 - x0) / cell)); this.nz = Math.max(1, Math.ceil((z1 - z0) / cell));
    this.bits = new Uint8Array(this.nx * this.nz);
    for (let j = 0; j < this.nz; j++) {
      const z = z0 + (j + 0.5) * cell, xs: number[] = [];
      for (let i = 0; i < poly.length; i++) {
        const [ax, az] = poly[i]!, [bx, bz] = poly[(i + 1) % poly.length]!;
        if ((az > z) !== (bz > z)) xs.push(ax + (z - az) / (bz - az) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil((xs[q]! - x0) / cell - 0.5)), i1 = Math.min(this.nx - 1, Math.floor((xs[q + 1]! - x0) / cell - 0.5));
        for (let i = i0; i <= i1; i++) this.bits[j * this.nx + i] = 1;
      }
    }
  }
  at(x: number, z: number): boolean {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell);
    return i >= 0 && j >= 0 && i < this.nx && j < this.nz && this.bits[j * this.nx + i] === 1;
  }
  in(x: number, z: number, m = 0): boolean {
    return this.at(x, z) && (m === 0 || (this.at(x + m, z) && this.at(x - m, z) && this.at(x, z + m) && this.at(x, z - m)));
  }
}

/** the paths as lines of points, cut to the runs inside the park's ground (`m` m in from its edge) */
function lines(ls: readonly number[][], edge: Mask, m = 2): P2[][] {
  const inside = (x: number, z: number) => edge.in(x, z, m);
  const out: P2[][] = [];
  for (const l of ls) {
    let run: P2[] = [];
    for (let i = 0; i + 1 < l.length; i += 2) {
      const p: P2 = [l[i]!, l[i + 1]!];
      if (run.length) {
        // (every 2 m between, so a run stops where it leaves)
        const q = run[run.length - 1]!, n = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 2);
        let cut = false;
        for (let j = 1; j < n && !cut; j++) { const x = q[0] + (p[0] - q[0]) * j / n, z = q[1] + (p[1] - q[1]) * j / n; if (!inside(x, z)) { run.push([x, z]); cut = true; } }
        if (cut) { if (run.length > 1) out.push(run); run = []; continue; }
      }
      if (inside(p[0], p[1])) run.push(p);
      else { if (run.length > 1) out.push(run); run = []; }
    }
    if (run.length > 1) out.push(run);
  }
  return out;
}

/** what's in the way of a tree: the paths (a grid of their points) and the rest (polygons, circles) */
class Clear {
  private cells = new Map<string, P2[]>();
  constructor(paths: readonly P2[][], private polys: readonly P2[][], private discs: readonly [number, number, number][]) {
    for (const p of paths) for (let i = 0; i + 1 < p.length; i++) {
      const [ax, az] = p[i]!, [bx, bz] = p[i + 1]!, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
      for (let j = 0; j <= n; j++) { const x = ax + (bx - ax) * j / n, z = az + (bz - az) * j / n, key = `${Math.floor(x / 8)},${Math.floor(z / 8)}`; let c = this.cells.get(key); if (!c) this.cells.set(key, c = []); c.push([x, z]); }
    }
  }
  ok(x: number, z: number, r: number): boolean {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [px, pz] of this.cells.get(`${Math.floor(x / 8) + i},${Math.floor(z / 8) + j}`) ?? []) if (Math.hypot(px - x, pz - z) < r) return false;
    if (this.polys.some(p => inPoly(x, z, p))) return false;
    return !this.discs.some(([cx, cz, cr]) => Math.hypot(cx - x, cz - z) < cr);
  }
}

/** a small square with what's outside an outline cut off it, along each side of the outline that crosses it */
function cutBy(sq: P2[], edge: readonly P2[], mask: Mask): P2[] {
  let out = sq;
  const [x0, z0] = sq[0]!, [x1, z1] = sq[2]!;
  for (let i = 0; i < edge.length && out.length > 2; i++) {
    const [ax, az] = edge[i]!, [bx, bz] = edge[(i + 1) % edge.length]!;
    if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(az, bz) < z0 || Math.min(az, bz) > z1) continue;
    const L = Math.hypot(bx - ax, bz - az); if (L < 0.01) continue;
    let nx = -(bz - az) / L, nz = (bx - ax) / L;
    if (!mask.at((ax + bx) / 2 + nx * 3, (az + bz) / 2 + nz * 3)) { nx = -nx; nz = -nz; }
    const d = (p: P2) => (p[0] - ax) * nx + (p[1] - az) * nz, next: P2[] = [];
    out.forEach((p, j) => { const q = out[(j + 1) % out.length]!, a = d(p), b = d(q); if (a >= 0) next.push(p); if (a >= 0 !== b >= 0) { const t = a / (a - b); next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } });
    out = next;
  }
  return out === sq && !mask.at((x0 + x1) / 2, (z0 + z1) / 2) ? [] : out;
}

/** a park's lawn over its outline, cell by cell on the terrain (cells the edge cuts split, and the bits inside kept) */
function* lawn(k: Kit, c: SiteCtx, edge: readonly P2[], mask: Mask, cell: number): Generator<void, void, unknown> {
  const LIFT = 0.06;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of edge) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const one = (x: number, z: number, w: number, depth: number): void => {
    const corners = [[x, z], [x + w, z], [x, z + w], [x + w, z + w]].map(([a, b]) => mask.at(a!, b!));
    if (corners.every(Boolean)) {
      // (the grass a shade lighter or darker in broad drifts, not cell by cell)
      const col = LAWNS[Math.floor((Math.sin(x / 97) + Math.sin(z / 131 + 1.7) + 2) * 1.0) & 3]!;
      laid(k, c, x, z, x + w, z + w, LIFT, col);
      return;
    }
    if (depth > 0 && (corners.some(Boolean) || mask.at(x + w / 2, z + w / 2) || edge.some(p => p[0] > x && p[0] < x + w && p[1] > z && p[1] < z + w))) { const h = w / 2; for (const [dx, dz] of [[0, 0], [h, 0], [0, h], [h, h]] as const) one(x + dx, z + dz, h, depth - 1); return; }
    // (the smallest squares on the edge are cut along it: they made it a flight of steps)
    if (depth === 0) {
      const cut = cutBy([[x, z], [x + w, z], [x + w, z + w], [x, z + w]], edge, mask), g = c.ground, on = (p: P2): V3 => [p[0], g(p[0], p[1]) + LIFT, p[1]];
      for (let i = 1; i + 1 < cut.length; i++) upTri(k, on(cut[0]!), on(cut[i]!), on(cut[i + 1]!), LAWNS[0]!);
    }
  };
  let n = 0;
  for (let x = Math.floor(x0 / cell) * cell; x < x1; x += cell) {
    for (let z = Math.floor(z0 / cell) * cell; z < z1; z += cell) one(x, z, cell, 3);
    if (++n % 2 === 0) yield;
  }
}

/** the paths (pale stone) and the jogging track (red rubber), lamps along them every so often */
function* paths(k: Kit, c: SiteCtx, foot: readonly P2[][], track: readonly P2[][]): Generator<void, void, unknown> {
  k.lod(0);
  let n = 0;
  for (const p of foot) { pathStrip(k, c, p, 3.2, WALK, 0.1); if (++n % 6 === 0) yield; }
  for (const p of track) pathStrip(k, c, p, 2.6, TRACK, 0.125);
  yield;
  let run = 0, lamps = 0;
  for (const p of [...foot, ...track]) for (let i = 0; i + 1 < p.length; i++) {
    if (lamps > 16) { lamps = 0; yield; }
    const [ax, az] = p[i]!, [bx, bz] = p[i + 1]!, L = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s < L; s += 4) {
      run += 4;
      if (run < 42) continue;
      run = 0;
      const x = ax + (bx - ax) * s / L, z = az + (bz - az) * s / L, nx = -(bz - az) / L * 2.3, nz = (bx - ax) / L * 2.3;
      lamp(k, c.life, x + nx, z + nz, 4.4, c.ground(x + nx, z + nz));
      lamps++;
      // (a bench by every other lamp)
      if ((Math.round(x * 7 + z * 3) & 1) === 0) {
        k.lod(2);
        k.place(x - nx * 0.9, c.ground(x - nx, z - nz), z - nz * 0.9, Math.atan2(nx, nz), () => { k.box(0, 0.42, 0, 1.8, 0.08, 0.5, "#8a6a48"); k.box(0, 0, 0, 1.6, 0.42, 0.3, "#5a5d60"); });
        hang(k, c.life, "chat", x - nx * 1.2, z - nz * 1.2, 0, 2, 1.2, c.ground(x, z));
      }
    }
  }
}

/** a grove: `n` trees (and palms, `palms` of them) in the park, clear of what's in the way */
function* grove(k: Kit, c: SiteCtx, edge: readonly P2[], mask: Mask, clear: Clear, n: number, palms: number, seed: number): Generator<void, void, unknown> {
  const rnd = rng(seed);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of edge) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const kinds = ["shade", "shade", "garden", "tamarisk"] as const;
  let put = 0, tries = 0, done: P2[] = [];
  k.lod(1);
  while (put < n + palms && tries++ < (n + palms) * 30) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
    // (edges stay clear of the street side by a few metres)
    if (!mask.in(x, z, 4) || !clear.ok(x, z, 3.6) || done.some(([a, b]) => Math.hypot(a - x, b - z) < 6)) continue;
    const y = c.ground(x, z);
    if (put < palms) palm(k, x, z, 7 + rnd() * 4, Math.floor(rnd() * 1e6), y);
    else tree(k, x, z, Math.floor(rnd() * 1e6), kinds[Math.floor(rnd() * kinds.length)]!, y);
    done.push([x, z]);
    if (++put % 12 === 0) yield;
  }
}

/** a lake: still water level with the lawn (the ground isn't dug for it: sitePads.ts lays it flat), a raised stone rim round it, `jet` a fountain in it */
function lake(k: Kit, c: SiteCtx, edge: readonly P2[], jet: P2 | null): void {
  let cx = 0, cz = 0;
  for (const [x, z] of edge) { cx += x; cz += z; }
  cx /= edge.length; cz /= edge.length;
  const y = Math.max(c.ground(cx, cz), ...edge.map(([x, z]) => c.ground(x, z))) + 0.08, top = y + 0.16;
  k.lod(0);
  fan(k, edge, y, WATER, { gloss: 0.95 });
  for (let i = 0; i < edge.length; i++) {
    const a = edge[i]!, b = edge[(i + 1) % edge.length]!;
    const da = Math.hypot(a[0] - cx, a[1] - cz) || 1, db = Math.hypot(b[0] - cx, b[1] - cz) || 1;
    const oa: P2 = [a[0] + (a[0] - cx) / da * 1.2, a[1] + (a[1] - cz) / da * 1.2], ob: P2 = [b[0] + (b[0] - cx) / db * 1.2, b[1] + (b[1] - cz) / db * 1.2];
    upQuad(k, [a[0], top, a[1]], [b[0], top, b[1]], [ob[0], top, ob[1]], [oa[0], top, oa[1]], STONE);
    k.quad([a[0], y - 0.1, a[1]], [b[0], y - 0.1, b[1]], [b[0], top, b[1]], [a[0], top, a[1]], "#7f8a86", { both: true });
    k.quad([oa[0], y - 0.5, oa[1]], [ob[0], y - 0.5, ob[1]], [ob[0], top, ob[1]], [oa[0], top, oa[1]], "#cfc7b6", { both: true });
  }
  if (jet) {
    k.lod(1);
    k.cyl(jet[0], y - 0.05, jet[1], 0.5, 0.3, STONE, { seg: 14 });
    spout(k, jet[0], y + 0.2, jet[1], 6, 0.45);
  }
}

/**
 * a museum under a green roof: the roof a slope of lawn from the ground at the back up to `h` over its
 * glass front (facing +z of its frame), `w` wide and `d` deep; a skylight in the roof
 */
function greenRoofMuseum(k: Kit, c: SiteCtx, x: number, z: number, yaw: number, w: number, d: number, h: number, name: { ar: string; en: string }, sky: [number, number, number, number]): void {
  const y = c.ground(x, z);
  k.place(x, y, z, yaw, () => {
    k.lod(0);
    // the roof (a slope down to the lawn behind), its sides banked
    upQuad(k, [-w / 2, h, d / 2], [w / 2, h, d / 2], [w / 2, 0.1, -d / 2], [-w / 2, 0.1, -d / 2], ROOF_GREEN);
    for (const s of [-1, 1]) k.tri([s * w / 2, 0, d / 2], [s * w / 2, h, d / 2], [s * w / 2, 0, -d / 2], "#cfc5b0", { both: true });
    // the glass front under the roof's edge, mullions, the deep fascia
    k.box(0, h - 0.6, d / 2 + 0.3, w + 0.4, 0.9, 0.6, "#d9d0bf");
    k.quad([-w / 2 + 0.5, 0, d / 2 - 0.4], [w / 2 - 0.5, 0, d / 2 - 0.4], [w / 2 - 0.5, h - 0.6, d / 2 - 0.4], [-w / 2 + 0.5, h - 0.6, d / 2 - 0.4], GLASS, { gloss: 0.8, night: 0.55 });
    k.solid(0, 0, w, d, 0, h);
    // the skylight in the roof: a glass box sunk in the lawn
    const [sx, sz, sw, sd] = sky, sy = h * (0.5 + sz / d);
    k.box(sx, sy - 0.4, sz, sw, 1.4, sd, "#5c8fb0", { gloss: 0.9, night: 0.6 });
    k.lod(1);
    for (let i = 1; i < 10; i++) k.box(-w / 2 + w * i / 10, 0, d / 2 - 0.35, 0.16, h - 0.6, 0.16, "#3c3f42");
    k.lod(2);
    k.sign(0, h + 0.4, d / 2 + 0.62, Math.min(14, w * 0.5), 1.1, { ...name, style: "plate", bg: "#20262b", fg: "#e9e2cf" }, { night: 0.5 });
    hang(k, c.life, "browse", 0, d / 2 + 4, 0, 4, 3);
  });
}

/** a low white pavilion (a café, a visitor centre): flat roof, deep eaves, glass all round */
function pavilion(k: Kit, c: SiteCtx, x: number, z: number, yaw: number, w: number, d: number, h: number, roof = WHITE): void {
  const y = c.ground(x, z);
  k.place(x, y, z, yaw, () => {
    k.lod(0);
    k.box(0, 0, 0, w, 0.4, d, STONE);
    k.box(0, 0.4, 0, w - 2.4, h - 0.9, d - 2.4, GLASS, { gloss: 0.8, night: 0.55 });
    k.box(0, h - 0.5, 0, w, 0.7, d, roof);
    k.solid(0, 0, w - 2.4, d - 2.4, 0, h);
    k.lod(1);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) k.box(sx * (w / 2 - 0.6), 0.4, sz * (d / 2 - 0.6), 0.3, h - 0.9, 0.3, "#3c3f42");
    hang(k, c.life, "sit", 0, d / 2 + 3, 0, 4, 3);
  });
}

/** an open-air amphitheatre: grass tiers in a half ring round a stage at (x, z), facing the stage at bearing `a` */
function amphitheatre(k: Kit, c: SiteCtx, x: number, z: number, a: number, r: number): void {
  const y = c.ground(x, z) + 0.1;
  k.lod(0);
  sector(k, x, z, y + 0.02, 0, 8, a - 1.6, a + 1.6, STONE, 14);
  for (let i = 0; i < 6; i++) {
    const r0 = 10 + i * 2.6, yy = y + 0.45 * (i + 1);
    sector(k, x, z, yy, r0, r0 + 2.6, a + Math.PI - 1.5, a + Math.PI + 1.5, i % 2 ? "#6a9244" : "#d9cfba", 16);
    riser(k, x, z, yy - 0.45, yy, r0, a + Math.PI - 1.5, a + Math.PI + 1.5, "#cfc5b0", 16);
  }
  k.solid(x, z, 8, 8, 0, 0.6);
  hang(k, c.life, "sit", x + Math.sin(a + Math.PI) * 16, z + Math.cos(a + Math.PI) * 16, 0, 8, 6, y + 1.5);
  void r;
}

/** a sculpture: a steel ring on its edge, or a tilted red blade */
function sculpture(k: Kit, c: SiteCtx, x: number, z: number, kind: 0 | 1, yaw: number): void {
  const y = c.ground(x, z);
  k.place(x, y, z, yaw, () => {
    k.lod(1);
    k.box(0, 0, 0, 3.2, 0.5, 3.2, STONE);
    if (kind === 0) {
      for (let i = 0; i < 16; i++) { const p = i / 16 * TAU, q = (i + 1) / 16 * TAU; k.beam(Math.sin(p) * 2.6, 3.1 + Math.cos(p) * 2.6, 0, Math.sin(q) * 2.6, 3.1 + Math.cos(q) * 2.6, 0, 0.4, "#b9bfc4", { gloss: 0.6 }); }
    } else {
      k.place(0, 0.5, 0, 0, () => { k.beam(0, 0, 0, 1.4, 6.5, 0.4, 0.9, "#b0302a", { tall: 0.2 }); k.beam(0.4, 0, 0.6, -1.2, 4.8, -0.2, 0.7, "#b0302a", { tall: 0.2 }); });
    }
    k.solid(0, 0, 3.2, 3.2, 0, 1.2);
  });
}

// ---- Phase 1 ------------------------------------------------------------------------------------

export function* shaheedMuseums(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const mask = new Mask(P1_EDGE);
  yield;
  const foot = lines(P1_FOOT, mask), track = lines(P1_TRACK, mask);
  yield;
  yield* lawn(k, c, P1_EDGE, mask, 20);
  yield;
  lake(k, c, P1_LAKE, [6, 238]);
  yield;
  // the botanic garden: beds of flowers in rows across its plot, a glasshouse
  {
    const rnd = rng(2015), cols = ["#c9405a", "#e0a43a", "#8e5fb0", "#f2efe6", "#d96a3a", "#4f7d3a"];
    k.lod(1);
    for (let x = -24; x < 82; x += 6) for (let z = -30; z < 64; z += 4.5) {
      if (!inPoly(x, z, P1_GARDEN) || !inPoly(x + 3, z + 2, P1_GARDEN)) continue;
      const y = c.ground(x, z);
      k.box(x, y, z, 3.8, 0.3, 2.4, "#8a6a4a");
      k.box(x, y + 0.3, z, 3.5, 0.14, 2.1, cols[Math.floor(rnd() * cols.length)]!);
    }
    const gx = 40, gz = 12, gy = c.ground(gx, gz);
    k.place(gx, gy, gz, 0.6, () => {
      k.lod(0);
      k.box(0, 0, 0, 16, 0.4, 10, STONE);
      for (let i = 0; i < 10; i++) {
        const p = Math.PI * i / 10, q = Math.PI * (i + 1) / 10;
        k.quad([Math.cos(p) * 7.6, 0.4 + Math.sin(p) * 6, 4.8], [Math.cos(q) * 7.6, 0.4 + Math.sin(q) * 6, 4.8], [Math.cos(q) * 7.6, 0.4 + Math.sin(q) * 6, -4.8], [Math.cos(p) * 7.6, 0.4 + Math.sin(p) * 6, -4.8], "#a9cdd6", { gloss: 0.9, night: 0.35, both: true });
      }
      k.solid(0, 0, 16, 10, 0, 6.4);
    });
  }
  yield;
  // the museums under their green roofs: the Habitat Museum by the lake, the Remembrance Museum at the south end
  greenRoofMuseum(k, c, 62, 188, -Math.PI / 2 + 0.25, 62, 42, 8, { ar: "متحف الموائل", en: "Habitat Museum" }, [0, -2, 22, 10]);
  greenRoofMuseum(k, c, -86, 462, Math.PI - 0.5, 70, 46, 7.5, { ar: "متحف الذكرى", en: "Remembrance Museum" }, [2, -4, 20, 14]);
  // the north pavilions: the visitor centre, the café, the education building
  pavilion(k, c, 42, -362, 0, 34, 58, 6.5);
  pavilion(k, c, 104, -332, 0.05, 28, 56, 5.5, "#dcd3c2");
  pavilion(k, c, 41, -270, 0, 40, 52, 5.2, "#9c968b");
  yield;
  // the amphitheatre, the round fountain plaza, the water-jet plaza, the sculptures
  amphitheatre(k, c, -10, -178, 0, 26);
  {
    const x = 25, z = -68, y = c.ground(x, z) + 0.11;
    k.lod(0);
    roundel(k, c, x, z, 0, 15, STONE, 0.14);
    k.lod(1);
    k.cyl(x, y, z, 5, 0.5, STONE, { seg: 16 });
    k.cyl(x, y + 0.42, z, 4.6, 0.05, WATER, { seg: 16, gloss: 0.9 });
    jet(k, x, y + 0.47, z, 3.6); for (let i = 0; i < 6; i++) jet(k, x + Math.cos(i / 6 * TAU) * 2.9, y + 0.47, z + Math.sin(i / 6 * TAU) * 2.9, 1.5, i / 6);
    hang(k, c.life, "chat", x + 8, z, 0, 4, 3, y);
    const fx = -55, fz = 115, fy = c.ground(fx, fz) + 0.11;
    k.lod(0);
    upQuad(k, [fx - 12, fy, fz - 9], [fx + 12, fy, fz - 9], [fx + 12, fy, fz + 9], [fx - 12, fy, fz + 9], STONE);
    upQuad(k, [fx - 6, fy + 0.03, fz - 4], [fx + 6, fy + 0.03, fz - 4], [fx + 6, fy + 0.03, fz + 4], [fx - 6, fy + 0.03, fz + 4], "#3d96b3", { gloss: 0.9 });
    k.lod(2);
    for (let i = 0; i < 6; i++) jet(k, fx - 5 + i * 2, fy + 0.03, fz, 1.6 + (i % 3) * 0.6);
    hang(k, c.life, "sit", fx, fz + 7, Math.PI, 6, 3, fy);
  }
  for (const [x, z, kind, yaw] of [[-30, -300, 0, 0.4], [70, -120, 1, 1.2], [-60, 40, 1, 2.2], [40, 300, 0, -0.6], [-110, 330, 1, 0.3], [-20, 520, 0, 1]] as const) sculpture(k, c, x, z, kind, yaw);
  yield;
  yield* paths(k, c, foot, track);
  // the entrance boards
  k.place(-40, c.ground(-40, 560), 560, Math.PI - 0.6, () => plaque(k, 0, 0, 4.4, { ar: "حديقة الشهيد", en: "Al Shaheed Park" }, "#2f4f3a", "#ffffff"));
  k.place(60, c.ground(60, -440), -440, 0.2, () => plaque(k, 0, 0, 4.4, { ar: "حديقة الشهيد", en: "Al Shaheed Park" }, "#2f4f3a", "#ffffff"));
  yield;
  // the trees: the park's woods, palms by the paths
  const clear = new Clear([...foot, ...track], [P1_LAKE], [[62, 188, 42], [-86, 462, 45], [42, -362, 32], [104, -332, 30], [41, -270, 33], [-10, -178, 30], [25, -68, 17], [-55, 115, 15], [40, 12, 10]]);
  yield* grove(k, c, P1_EDGE, mask, clear, 240, 40, 2015);
}

// ---- Phase 3: Al Soor Gardens ------------------------------------------------------------------

/** a polyline at fraction t of its length */
function along(p: readonly V3[], t: number): V3 {
  const L: number[] = [0];
  for (let i = 1; i < p.length; i++) L.push(L[i - 1]! + Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![2] - p[i - 1]![2]));
  const s = t * L[L.length - 1]!;
  let i = 1;
  while (i < p.length - 1 && L[i]! < s) i++;
  const f = (s - L[i - 1]!) / ((L[i]! - L[i - 1]!) || 1), a = p[i - 1]!, b = p[i]!;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/** the great white membrane over the plaza: a smooth sheet between its four curved edges, high at the north corners, on masts */
function canopy(k: Kit, c: SiteCtx): void {
  const R = P3_CANOPY, g = (x: number, z: number) => c.ground(x, z);
  const H = (i: number) => [30, 0, 0, 0, 15, 0, 0, 0, 0, 13, 31, 0, 0, 0, 0][i]!;
  // the corners: A (0), B (4), C (9), D (10); the edges D→A, C→B (the two long sides), D→C, A→B
  const pt = (i: number, h: number): V3 => [R[i]![0], h, R[i]![1]];
  const edge = (idx: number[], h0: number, h1: number, sag: number): V3[] => idx.map((i, j) => { const t = j / (idx.length - 1); return pt(i, h0 + (h1 - h0) * t - sag * Math.sin(Math.PI * t)); });
  const base = g(0, -300);
  const e0 = edge([10, 11, 12, 13, 14, 0], H(10), H(0), 5).map(p => [p[0], p[1] + base, p[2]] as V3);
  const e1 = edge([9, 8, 7, 6, 5, 4], H(9), H(4), 3).map(p => [p[0], p[1] + base, p[2]] as V3);
  const d0 = edge([10, 9], H(10), H(9), 2).map(p => [p[0], p[1] + base, p[2]] as V3);
  const d1 = edge([0, 1, 2, 3, 4], H(0), H(4), 4).map(p => [p[0], p[1] + base, p[2]] as V3);
  const N = 12, P: V3[][] = [];
  const A = e0[0]!, B = e0[e0.length - 1]!, C = e1[0]!, D = e1[e1.length - 1]!;
  for (let i = 0; i <= N; i++) {
    const s = i / N, row: V3[] = [];
    for (let j = 0; j <= N; j++) {
      const t = j / N, a = along(e0, s), b = along(e1, s), l = along(d0, t), r = along(d1, t);
      const q: V3 = [0, 0, 0];
      for (let m = 0; m < 3; m++) q[m] = (1 - t) * a[m]! + t * b[m]! + (1 - s) * l[m]! + s * r[m]! - ((1 - s) * (1 - t) * A[m]! + s * (1 - t) * B[m]! + (1 - s) * t * C[m]! + s * t * D[m]!);
      // (and a gentle belly in the middle)
      q[1] -= 3 * Math.sin(Math.PI * s) * Math.sin(Math.PI * t);
      row.push(q);
    }
    P.push(row);
  }
  k.lod(0);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) k.quad(P[i]![j]!, P[i + 1]![j]!, P[i + 1]![j + 1]!, P[i]![j + 1]!, "#f6f5f1", { both: true, night: 0.15 });
  // the masts at the corners, raking out, and their ties to the ground
  for (const [i, out] of [[0, 1], [4, 1], [9, -1], [10, -1]] as const) {
    const [x, z] = R[i]!, top = base + H(i), y = g(x, z);
    k.beam(x, y, z, x, top + 1.5, z, 1.1, "#d7dadc");
    k.beam(x, top + 1.5, z, x + out * 14, g(x + out * 14, z) + 0.2, z + (i < 5 ? -10 : 10), 0.18, "#8d9499");
    k.solid(x, z, 1.4, 1.4, 0, top - y);
  }
  // the plaza under it
  fan(k, R, base + 0.12, "#e6dccb");
  hang(k, c.life, "sit", 10, -300, 0, 12, 18, base + 0.1);
}

export function* soorGardens(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const edge = (c.site.poly ?? []) as P2[];
  const mask = new Mask(edge);
  yield;
  const foot = lines(P3_FOOT, mask), track = lines(P3_TRACK, mask);
  yield;
  yield* lawn(k, c, edge, mask, 20);
  yield;
  canopy(k, c);
  yield;
  // the red drum pavilion by the canopy
  {
    const x = 80, z = -200, y = c.ground(x, z);
    k.lod(0);
    k.cyl(x, y, z, 19, 0.4, STONE, { seg: 24 });
    k.cyl(x, y + 0.4, z, 17, 4.6, GLASS, { seg: 24, gloss: 0.8, night: 0.5 });
    k.cyl(x, y + 5, z, 19.5, 1.6, "#c4362c", { seg: 24 });
    k.cyl(x, y + 6.6, z, 19.5, 1.4, "#d2453a", { seg: 24, top: 15 });
    k.solid(x, z, 30, 30, 0, 8);
    hang(k, c.life, "sit", x - 22, z, 0, 6, 4, y);
  }
  // the hedge garden round its fountain
  {
    k.lod(0);
    const y = c.ground(-30, -60);
    fan(k, P3_HEDGE, y + 0.14, "#7aa152");
    k.lod(1);
    for (let x = -58; x <= -12; x += 4) for (let z = -84; z <= -44; z += 4) {
      if (!inPoly(x, z, P3_HEDGE) || Math.hypot(x + 20, z + 57) < 7) continue;
      if (((x + z) / 4 & 1) === 0) k.box(x, y, z, 3.4, 1.1, 0.9, "#3f6b2f", { grain: "leaf" });
      else k.box(x, y, z, 0.9, 1.1, 3.4, "#3f6b2f", { grain: "leaf" });
    }
    k.cyl(-20, y, -57, 4.4, 0.6, STONE, { seg: 14 });
    k.cyl(-20, y + 0.55, -57, 4, 0.07, WATER, { seg: 14, gloss: 0.9 });
    jet(k, -20, y + 0.62, -57, 2.8);
    hang(k, c.life, "stroll", -36, -64, 0, 4, 6, y);
  }
  yield;
  // the white hall, the ice rink under its green roof and skylight
  {
    const [a, b, cc, d] = P3_HALL as [P2, P2, P2, P2], y = Math.min(...P3_HALL.map(([x, z]) => c.ground(x, z)));
    k.lod(0);
    const top = (p: P2, h: number): V3 => [p[0], y + h, p[1]];
    for (const [p, q] of [[a, b], [b, cc], [cc, d], [d, a]] as const) k.quad(top(p, 0), top(q, 0), top(q, 11), top(p, 11), GLASS, { both: true, gloss: 0.7, night: 0.5 });
    upQuad(k, top(a, 11), top(b, 11), top(cc, 11), top(d, 11), "#f4f4f2");
    k.solid((a[0] + cc[0]) / 2, (a[1] + cc[1]) / 2, Math.abs(cc[0] - a[0]) - 2, Math.abs(cc[1] - a[1]) - 2, 0, 11);
    // (the rink: its roof a lawn rising from the east edge to 9 m over the glass on the west)
    const R = P3_RINK, ry = Math.min(...R.map(([x, z]) => c.ground(x, z)));
    const hAt = (x: number) => Math.max(0.3, Math.min(9, (40 - x) / 140 * 9 + 0.3));
    const cxz = R.reduce((s, p) => [s[0] + p[0] / R.length, s[1] + p[1] / R.length], [0, 0]);
    for (let i = 0; i < R.length; i++) {
      const p = R[i]!, q = R[(i + 1) % R.length]!;
      upTri(k, [cxz[0], ry + hAt(cxz[0]), cxz[1]], [p[0], ry + hAt(p[0]), p[1]], [q[0], ry + hAt(q[0]), q[1]], ROOF_GREEN);
      k.quad([p[0], ry, p[1]], [q[0], ry, q[1]], [q[0], ry + hAt(q[0]), q[1]], [p[0], ry + hAt(p[0]), p[1]], hAt(p[0]) > 4 ? GLASS : "#cfc5b0", { both: true, gloss: 0.6, night: 0.45 });
    }
    for (let i = 0; i < 6; i++) {
      const x = -68 + i * 9;
      // (a skylight in its kerb, lying to the roof's slope)
      k.place(x, 0, 362, 0.33, () => {
        const h = (u: number) => ry + hAt(x + u), at = (u: number, v: number, up: number): [number, number, number] => [u, h(u) + up, v], Q = [[-3.2, 27], [3.2, 27], [3.2, -27], [-3.2, -27]] as const;
        upQuad(k, at(-3.2, 27, 0.75), at(3.2, 27, 0.75), at(3.2, -27, 0.75), at(-3.2, -27, 0.75), "#9cc3d6", { gloss: 0.9, night: 0.5 });
        for (let j = 0; j < 4; j++) { const p = Q[j]!, q = Q[(j + 1) % 4]!; k.quad(at(p[0], p[1], -0.9), at(q[0], q[1], -0.9), at(q[0], q[1], 0.75), at(p[0], p[1], 0.75), "#cfc5b0"); }
        k.lod(1);
        for (let v = -27; v <= 27; v += 4.5) k.beam(-3.25, h(-3.25) + 0.78, v, 3.25, h(3.25) + 0.78, v, 0.12, "#e4e8e8");
        for (const u of [-3.2, 0, 3.2]) k.beam(u, h(u) + 0.78, -27, u, h(u) + 0.78, 27, 0.14, "#e4e8e8");
        k.lod(0);
      });
    }
    // the glass in its frames: a stone foot, posts up to the roof's edge, a rail, the edge itself; the ways in on the west
    for (let i = 0; i < R.length; i++) {
      const p = R[i]!, q = R[(i + 1) % R.length]!, hp = hAt(p[0]), hq = hAt(q[0]);
      k.lod(0);
      k.beam(p[0], ry + hp - 0.1, p[1], q[0], ry + hq - 0.1, q[1], 0.5, "#d8cfba", { tall: 0.7 });
      if (Math.max(hp, hq) < 3) continue;
      const east = (p[0] + q[0]) / 2 > -30;
      onWall(k, p, q, ry, L => {
        const h = (u: number) => hp + (hq - hp) * u / L, n = Math.round(L / 4.5);
        k.lod(1);
        k.box(L / 2, -0.5, 0.1, L, 1.0, 0.4, "#b7ab92", { sat: true });
        for (let j = 0; j <= n; j++) { const u = L * j / n; if (h(u) > 0.9) fin(k, u, 0, 0.02, j % 4 ? 0.14 : 0.5, h(u) - 0.35, j % 4 ? 0.22 : 0.45, j % 4 ? "#dfe3e4" : "#cfc5b0"); }
        const far = hp > hq ? L * (hp - 3.9) / (hp - hq || 1) : L, near = hp > hq ? 0 : L * (3.9 - hp) / (hq - hp || 1), u0 = Math.max(0, hp >= 3.9 ? 0 : near), u1 = Math.min(L, hq >= 3.9 ? L : far);
        if (u1 - u0 > 3) strip(k, (u0 + u1) / 2, 3.3, 0.16, u1 - u0, 0.2, "#dfe3e4");
        if (!east && L > 100) for (const u of [L * 0.3, L * 0.62]) if (h(u) > 5) k.place(u, 0, 0.1, 0, () => entrance(k, 9, "#d8cfba", 4.4));
      });
    }
    // (solid as it's drawn: the lawn's slope in strips, the lowest of them stepped up onto)
    for (let x = -108; x < 30; x += 8) {
      const cut: P2[] = [];
      for (const [side, at] of [[1, x], [-1, x + 8]] as const) {
        const from = side > 0 ? R : cut.splice(0);
        for (let i = 0; i < from.length; i++) {
          const p = from[i]!, q = from[(i + 1) % from.length]!, a = (p[0] - at) * side, b = (q[0] - at) * side;
          if (a >= 0) cut.push(p);
          if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); cut.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
        }
      }
      if (cut.length > 2) ringSolids(k, cut, ry - 0.5, ry + hAt(x + 4), 4, 0);
    }
  }
  yield;
  // the café and the restaurant, the round plazas, the red sail by the hall, sculptures
  pavilion(k, c, -96, -200, 0, 20, 14, 4.8);
  pavilion(k, c, -44, -486, 0, 16, 11, 4.5);
  pavilion(k, c, 68, 371, 0, 28, 30, 5);
  for (const [x, z, r] of [[80, 435, 17], [40, 255, 28]] as const) {
    const y = c.ground(x, z) + 0.11;
    k.lod(0);
    roundel(k, c, x, z, 0, r, "#e9e0cf", 0.14, 22);
    roundel(k, c, x, z, r - 1.4, r, "#b9ad96", 0.16, 22);
    k.lod(1);
    for (let i = 0; i < 3; i++) riser(k, x, z, y, y + 0.45 * (i + 1), r - 2 - i * 1.8, 0.6, 2.6, "#cfc5b0", 8);
    hang(k, c.life, "chat", x, z, 0, 6, r * 0.6, y);
  }
  {
    const x = 38, z = 135, y = c.ground(x, z);
    k.lod(0);
    for (let i = 0; i < 8; i++) {
      const t0 = i / 8, t1 = (i + 1) / 8, s0 = Math.sin(Math.PI * t0) * 7, s1 = Math.sin(Math.PI * t1) * 7;
      k.quad([x - 3, y + s0, z - 30 + 60 * t0], [x - 3, y + s1, z - 30 + 60 * t1], [x + 3, y + s1 * 0.8, z - 30 + 60 * t1], [x + 3, y + s0 * 0.8, z - 30 + 60 * t0], "#c23b2e", { both: true });
    }
  }
  sculpture(k, c, 40, 255, 0, 0.5);
  sculpture(k, c, -68, 290, 1, 1.4);
  sculpture(k, c, -10, 417, 0, 2.1);
  yield;
  yield* paths(k, c, foot, track);
  k.place(-20, c.ground(-20, -520), -520, Math.PI, () => plaque(k, 0, 0, 5, { ar: "حدائق السور · حديقة الشهيد", en: "Al Soor Gardens · Al Shaheed Park" }, "#2f4f3a", "#ffffff"));
  yield;
  const clear = new Clear([...foot, ...track], [P3_CANOPY, P3_HALL, P3_RINK, P3_HEDGE], [[80, -200, 23], [-96, -200, 14], [-44, -486, 11], [68, 371, 20], [80, 435, 19], [40, 255, 30], [38, 135, 6]]);
  yield* grove(k, c, edge, mask, clear, 170, 80, 2023);
  void DARK;
}
