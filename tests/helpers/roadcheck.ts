/**
 * Everything that could be wrong with how a tile's streets lie together, measured on the street
 * builder's own surfaces (streets.ts streetParts) and the ground made for them (ground.ts), for the
 * tests (roadseams.test.ts) and for going over the whole country by hand:
 *
 * - `overlap`: two drivable surfaces one over the other with too little between them to drive through;
 * - `step`, `gap`: two pieces of asphalt side by side that aren't level, or with a crack between them;
 * - `edge`: a road over a tile's edge that doesn't meet itself in the next tile;
 * - `ground`: ground up through the asphalt, a pavement or a verge, close by; `groundfar`: from further off;
 * - `solid`: a kerb, a pavement, a median, a wall, a parapet, a barrier or a pier in a lane;
 * - `paint`: paint in or under the asphalt it's on.
 */
import { existsSync, readFileSync } from "node:fs";
import { TILE, tileKey } from "../../src/world/real/geo";
import { APRON, buildGrid, coarsen, Ground, gridHeight, packTile, unpackInput, type GroundGrid } from "../../src/world/real/ground";
import { streetCorridors, streetParts, type StreetEnv } from "../../src/world/real/streets";
import { Seg } from "../../src/world/real/streets/layout";
import { area, inside, intersect, S, sampleAt, segmentInside } from "../../src/world/real/streets/poly";
import { H, KERB_W } from "../../src/world/real/streets/style";
import { chunkGeometry, CHUNKS } from "../../src/world/real/terrainMesh";
import { decodeTile, TerrainGrid } from "../../src/world/real/tiles";
import type { RealIndex, RealTile } from "../../src/world/real/types";

export type Kind = "overlap" | "step" | "gap" | "edge" | "ground" | "groundfar" | "solid" | "paint";
/** one fault: where (world metres), how big (m² or m of it), how much (m of height, or of gap), what */
export interface Fault { kind: Kind; tile: string; x: number; z: number; size: number; by: number; what: string }

type Parts = ReturnType<typeof streetParts>;

const DIR = "public/assets/real/";
export const HAVE_REAL = existsSync(DIR + "index.json") && existsSync(DIR + "terrain.bin");

/** the real tiles, their streets and their ground, each made once and kept */
export class RealStreets {
  readonly index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
  readonly terrain = TerrainGrid.fromBytes(this.index.terrain, readFileSync(DIR + "terrain.bin"));
  readonly bare = (x: number, z: number): number => this.terrain.heightAt(x, z);
  readonly env: StreetEnv = { ground: this.bare, mobile: false };
  private readonly flags = new Map(this.index.ground.map(([i, j, g]) => [tileKey(i, j), g]));
  private readonly density = new Map(this.index.tiles.map(([i, j, , r]) => [tileKey(i, j), r]));
  private readonly tiles = new Map<string, RealTile | null>();
  private readonly made = new Map<string, Parts | null>();

  tile(i: number, j: number): RealTile | null {
    const k = tileKey(i, j);
    let t = this.tiles.get(k);
    if (t === undefined) { const f = `${DIR}tiles/${k}.bin`; this.tiles.set(k, t = existsSync(f) ? decodeTile(readFileSync(f)) : null); }
    return t;
  }
  /** the tiles round one, those with roads */
  beside(i: number, j: number): RealTile[] { const out: RealTile[] = []; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const t = a || b ? this.tile(i + a, j + b) : null; if (t?.roads.length) out.push(t); } return out; }
  parts(i: number, j: number, lod: 0 | 1 = 0): Parts | null {
    const k = `${tileKey(i, j)}/${lod}`;
    let p = this.made.get(k);
    if (p === undefined) { const t = this.tile(i, j); this.made.set(k, p = t?.roads.length ? streetParts(t, this.env, lod, this.beside(i, j)) : null); }
    return p;
  }
  grid(i: number, j: number): GroundGrid {
    const tiles = [], flags: number[] = [], density: number[] = [];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const t = this.tile(i + di, j + dj), k = tileKey(i + di, j + dj);
      if (t) tiles.push(packTile(streetCorridors(t, this.bare), t.coast));
      flags.push(this.flags.get(k) ?? -1); density.push(this.density.get(k) ?? 0);
    }
    return buildGrid(new Ground(unpackInput({ i, j, tiles, flags, density }), this.bare), 1, APRON);
  }
  /** let go of what's further than a tile from (i, j) */
  keepNear(i: number, j: number): void {
    const far = (k: string) => { const [a, b] = k.split("/")[0]!.split("_").map(Number) as [number, number]; return Math.abs(a - i) > 2 || Math.abs(b - j) > 2; };
    for (const m of [this.tiles, this.made]) for (const k of m.keys()) if (far(k)) m.delete(k);
  }
}

/** a height between two roads that a car can drive through, the upper one's deck and all, m */
export const HEADROOM = 4.1;
/** two pieces side by side are level if they're within this, m; nearer than this in plan they meet, m */
const LEVEL = 0.03, MEET = 0.02;

const name = (p: Parts, item: number): string => { const it = p.surf.items[item]!; return it.junction ? `junction(${[...new Set(it.junction.arms.map(a => a.rd.r.cls))].join("+")})` : it.rd ? it.rd.r.cls : "?"; };

/** the faults among a tile's own streets */
export function streetFaults(i: number, j: number, p: Parts): Fault[] {
  const out: Fault[] = [], tile = tileKey(i, j), ox = i * TILE, oz = j * TILE, set = p.surf.set, buf: number[] = [];
  const at = (kind: Kind, x: number, z: number, size: number, by: number, what: string) => out.push({ kind, tile, x: x + ox, z: z + oz, size, by, what });
  // ---- one over another ----
  set.frags.forEach((f, a) => {
    for (const b of set.near(f.box, buf)) {
      if (b <= a) continue;
      const g = set.frags[b]!;
      if (g.y0 - f.y1 > HEADROOM || f.y0 - g.y1 > HEADROOM) continue;
      const q = intersect(f.p, g.p);
      if (!q) continue;
      const A = area(q);
      if (A < 0.05) continue;
      const n = q.v.length / S;
      let x = 0, z = 0;
      for (let k = 0; k < n; k++) { x += q.v[k * S]! / n; z += q.v[k * S + 1]! / n; }
      const dy = Math.abs(sampleAt(f.p, x, z, 2) - sampleAt(g.p, x, z, 2));
      if (dy < HEADROOM) at("overlap", x, z, A, dy, [name(p, f.item), name(p, g.item)].sort().join(" / "));
    }
  });
  // ---- side by side ----
  const under = (x: number, z: number, y: number, m = -1e-3): number | null => {
    let best: number | null = null;
    for (const k of set.near({ x0: x, z0: z, x1: x, z1: z }, buf)) { const g = set.frags[k]!; if (inside(g.p, x, z, m)) { const h = sampleAt(g.p, x, z, 2); if (best === null || Math.abs(h - y) < Math.abs(best - y)) best = h; } }
    return best;
  };
  /** where a retaining wall stands: a step there is the wall's */
  const walls = new Set<number>(), cell = (x: number, z: number) => Math.round(x) * 4096 + Math.round(z);
  for (const c of p.chains) if (c.kind === "parapet") for (let k = 0; k + 1 < c.pts.length + (c.closed ? 1 : 0); k++) { const a = c.pts[k]!, b = c.pts[(k + 1) % c.pts.length]!, m = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2) || 1; for (let q = 0; q <= m; q++) for (const [u, w] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]] as const) walls.add(cell(a[0] + (b[0] - a[0]) * q / m + u, a[1] + (b[1] - a[1]) * q / m + w)); }
  for (const f of set.frags) {
    const v = f.p.v, n = v.length / S;
    for (let k = 0; k < n; k++) {
      const q = (k + 1) % n, ax = v[k * S]!, az = v[k * S + 1]!, dx = v[q * S]! - ax, dz = v[q * S + 1]! - az, l = Math.hypot(dx, dz);
      if (l < 0.15) continue;
      const nx = dz / l, nz = -dx / l, m = Math.max(1, Math.round(l));
      for (let e = 0; e < m; e++) {
        const t = (e + 0.5) / m, x = ax + dx * t, z = az + dz * t, y = v[k * S + 2]! + (v[q * S + 2]! - v[k * S + 2]!) * t;
        if (x < 0.3 || z < 0.3 || x > TILE - 0.3 || z > TILE - 0.3) continue;
        const h = under(x + nx * MEET, z + nz * MEET, y);
        if (h !== null && Math.abs(h - y) < HEADROOM) { if (Math.abs(h - y) > LEVEL && !walls.has(cell(x, z))) at("step", x, z, l / m, Math.abs(h - y), name(p, f.item)); continue; }
        // (nothing just past it: a crack, if there's more asphalt within a foot, too near for a kerb to stand between)
        for (const w of [0.05, 0.1, 0.2, 0.3]) { const g = under(x + nx * w, z + nz * w, y); if (g !== null && Math.abs(g - y) < 0.4) { at("gap", x, z, l / m, w, name(p, f.item)); break; } }
      }
    }
  }
  // ---- things in a lane ----
  /** the asphalt at a place, by at least `m` from its fragment's edges, whose height over it `ok` takes */
  const lane = (x: number, z: number, m: number, ok: (y: number) => boolean): boolean => {
    // (`m` in from the edge of all of it that's level there, not of the piece it happens to be cut into)
    let y0: number | null = null;
    for (let a = 0; a < 7; a++) {
      const X = x + (a ? Math.cos(a * Math.PI / 3) * m : 0), Z = z + (a ? Math.sin(a * Math.PI / 3) * m : 0);
      let on = false;
      for (const k of set.near({ x0: X, z0: Z, x1: X, z1: Z }, buf)) { const g = set.frags[k]!; if (!inside(g.p, X, Z, -1e-3)) continue; const h = sampleAt(g.p, X, Z, 2); if (ok(h) && (y0 === null || Math.abs(h - y0) < 0.3)) { y0 ??= h; on = true; break; } }
      if (!on) return false;
    }
    return true;
  };
  for (const c of p.chains) {
    const n = c.pts.length;
    for (let k = 0; k < (c.closed ? n : n - 1); k++) {
      const a = c.pts[k]!, b = c.pts[(k + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(l));
      if (l < 0.05) continue;
      const nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l;
      for (let e = 0; e < m; e++) {
        const t = (e + 0.5) / m, off = c.kind === "kerb" ? KERB_W / 2 : 0.25, x = a[0] + (b[0] - a[0]) * t + nx * off, z = a[1] + (b[1] - a[1]) * t + nz * off, y = a[2] + (b[2] - a[2]) * t + H.road;
        if (c.kind === "kerb") { if (lane(x, z, 0.2, h => h < y + H.kerb + 0.2 && h > y - 1.2)) at("solid", x, z, l / m, 0.15, "kerb"); }
        else if (c.kind === "parapet") { if (lane(x, z, 0.3, h => h < y + 0.8 && h > y - H.deck - 2.4)) at("solid", x, z, l / m, 0.9, "parapet"); }
      }
    }
  }
  for (const f of p.side.set.frags) {
    const it = p.side.items[f.item]!;
    if (!it.raised) continue;
    for (const k of set.near(f.box, buf)) {
      const g = set.frags[k]!;
      if (g.y1 < f.y0 - HEADROOM || g.y0 > f.y1 + 0.1) continue;
      const q = intersect(f.p, g.p), A = q ? area(q) : 0;
      if (A > 0.3) { const x = q!.v[0]!, z = q!.v[1]!, dy = sampleAt(f.p, x, z, 2) - sampleAt(g.p, x, z, 2); if (dy > -0.1 && dy < HEADROOM) at("solid", x, z, A, dy, "raised"); }
    }
  }
  // (the concrete: every face, looked at every half metre, that's in the air over a lane)
  const big = p.solids.big.arrays("big", true);
  if (big) {
    const P = big.pos, I = big.idx!;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t]! * 3, b = I[t + 1]! * 3, c = I[t + 2]! * 3;
      const la = Math.hypot(P[b]! - P[a]!, P[b + 1]! - P[a + 1]!, P[b + 2]! - P[a + 2]!), lb = Math.hypot(P[c]! - P[a]!, P[c + 1]! - P[a + 1]!, P[c + 2]! - P[a + 2]!), n = Math.min(40, Math.max(1, Math.ceil(la / 0.7))), m = Math.min(40, Math.max(1, Math.ceil(lb / 0.7)));
      let hits = 0, hx = 0, hz = 0, tests = 0;
      for (let e = 0; e < n; e++) for (let g = 0; g < m; g++) {
        const u = (e + 0.5) / n, w = (g + 0.5) / m;
        if (u + w > 1 && n * m > 1) continue;
        tests++;
        const x = P[a]! + (P[b]! - P[a]!) * u + (P[c]! - P[a]!) * w, y = P[a + 1]! + (P[b + 1]! - P[a + 1]!) * u + (P[c + 1]! - P[a + 1]!) * w, z = P[a + 2]! + (P[b + 2]! - P[a + 2]!) * u + (P[c + 2]! - P[a + 2]!) * w;
        if (lane(x, z, 0.35, h => y > h + 0.2 && y < h + 2.4)) { hits++; hx = x; hz = z; }
      }
      if (hits) at("solid", hx, hz, hits * la * lb / 2 / tests, 1, "concrete");
    }
  }
  // ---- the paint ----
  for (const m of p.marks) {
    // (a speed hump's asphalt, not paint: it comes down to the road all round)
    if (m.layer) continue;
    const v = m.p.v, n = v.length / S;
    let low = Infinity, x = 0, z = 0;
    for (let k = 0; k < n; k++) {
      const q = (k + 1) % n, X = (v[k * S]! + v[q * S]!) / 2, Z = (v[k * S + 1]! + v[q * S + 1]!) / 2, y = (v[k * S + 2]! + v[q * S + 2]!) / 2;
      const h = under(X, Z, y);
      if (h !== null && y - h < low) { low = y - h; x = X; z = Z; }
    }
    if (low < 0.006) at("paint", x, z, area(m.p), 0.014 - low, "sunk");
  }
  return out;
}

/** a road over the edge into the next tile (`dir` 0: the one to the east, 1: to the south): both sides of it looked at every half metre */
export function edgeFaults(i: number, j: number, A: Parts, B: Parts, dir: 0 | 1): Fault[] {
  const out: Fault[] = [], buf: number[] = [];
  const tops = (p: Parts, x: number, z: number): number[] => { const h: number[] = []; for (const k of p.surf.set.near({ x0: x, z0: z, x1: x, z1: z }, buf)) { const f = p.surf.set.frags[k]!; if (inside(f.p, x, z, -1e-3)) h.push(sampleAt(f.p, x, z, 2)); } return h; };
  const D = 0.02, look = (t: number): [number[], number[]] => dir ? [tops(A, t, TILE - D), tops(B, t, D)] : [tops(A, TILE - D, t), tops(B, D, t)];
  for (let t = 0.25; t < TILE; t += 0.5) {
    const [a, b] = look(t);
    if (!a.length && !b.length) continue;
    const x = i * TILE + (dir ? t : TILE), z = j * TILE + (dir ? TILE : t), tile = tileKey(i, j);
    for (const [one, two] of [[a, b], [b, a]] as const) for (const y of one) {
      const d = Math.min(Infinity, ...two.map(h => Math.abs(h - y)));
      if (d < 0.4) { if (d > LEVEL && one === a) out.push({ kind: "edge", tile, x, z, size: 0.5, by: d, what: "step" }); continue; }
      // (no road on the other side: but an edge a hand's breadth further along is the same edge)
      if ([-0.25, 0.25].some(o => (one === a ? look(t + o)[1] : look(t + o)[0]).some(h => Math.abs(h - y) < 0.4))) continue;
      out.push({ kind: "edge", tile, x, z, size: 0.5, by: 0, what: "ends" });
    }
  }
  return out;
}

/** the ground as it's drawn at (x, z) of the tile, every `s`th sample */
export function drawnGround(g: GroundGrid, s: number): (x: number, z: number) => number {
  if (s === 1) return (x, z) => gridHeight(g, g.i * TILE + x, g.j * TILE + z);
  const chunks: Float32Array[] = [], side = TILE / CHUNKS, n = g.cells / CHUNKS / s, cell = side / n;
  for (let cj = 0; cj < CHUNKS; cj++) for (let ci = 0; ci < CHUNKS; ci++) chunks.push(chunkGeometry(g, ci, cj, s).attributes.position!.array as Float32Array);
  return (x, z) => {
    const ci = Math.min(CHUNKS - 1, Math.floor(x / side)), cj = Math.min(CHUNKS - 1, Math.floor(z / side)), P = chunks[cj * CHUNKS + ci]!;
    const fx = (x - ci * side) / cell, fz = (z - cj * side) / cell, a = Math.min(n - 1, Math.floor(fx)), b = Math.min(n - 1, Math.floor(fz)), u = fx - a, v = fz - b, k = b * (n + 1) + a, h = (q: number) => P[q * 3 + 1]!;
    const p = h(k), q = h(k + 1), r = h(k + n + 1), t = h(k + n + 2);
    return u >= v ? p + (q - p) * u + (t - q) * v : p + (r - p) * v + (t - r) * u;
  };
}

/** where the ground comes up through what's laid on it: close by (every sample), and further off (each coarser level) */
export function groundFaults(i: number, j: number, p: Parts, g: GroundGrid, steps: number[] = [1, 2, 4, 8]): Fault[] {
  const out: Fault[] = [], tile = tileKey(i, j), ox = i * TILE, oz = j * TILE;
  for (const s of steps) {
    const H0 = drawnGround(g, s), kind: Kind = s === 1 ? "ground" : "groundfar";
    const look = (frags: Parts["surf"]["set"]["frags"], what: (item: number) => string | null) => {
      for (const f of frags) {
        const w = what(f.item);
        if (!w) continue;
        // (every metre over it, and just in from its corners)
        const b = f.box, v = f.p.v, n = v.length / S;
        let most = -Infinity, mx = 0, mz = 0, bad = 0, all = 0;
        const one = (x: number, z: number) => { if (x < 0 || z < 0 || x > TILE || z > TILE) return; all++; const d = H0(x, z) - sampleAt(f.p, x, z, 2); if (d > 0) bad++; if (d > most) { most = d; mx = x; mz = z; } };
        for (let x = Math.ceil(b.x0); x <= b.x1; x++) for (let z = Math.ceil(b.z0); z <= b.z1; z++) if (inside(f.p, x, z)) one(x, z);
        let cx = 0, cz = 0;
        for (let k = 0; k < n; k++) { cx += v[k * S]! / n; cz += v[k * S + 1]! / n; }
        for (let k = 0; k < n; k++) one(v[k * S]! + (cx - v[k * S]!) * 0.02, v[k * S + 1]! + (cz - v[k * S + 1]!) * 0.02);
        if (most > 0) out.push({ kind, tile, x: mx + ox, z: mz + oz, size: Math.max(0.02, area(f.p)) * bad / all, by: most, what: `${w}${s > 1 ? ` /${s}` : ""}` });
      }
    };
    look(p.surf.set.frags, k => (p.surf.items[k]!.seg === Seg.Deck ? "deck" : "asphalt"));
    if (s <= 2) look(p.side.set.frags, k => (p.side.items[k]!.raised ? "paving" : "verge"));
  }
  return out;
}

/** the same for a tile as seen from afar: its asphalt (lod 1) on its coarse ground */
export function farFaults(i: number, j: number, p: Parts, g: GroundGrid): Fault[] {
  const c = coarsen(g), W = c.cells + 1, cell = TILE / c.cells, low = c.low!, out: Fault[] = [];
  const h = (x: number, z: number) => { const a = Math.min(c.cells - 1, Math.floor(x / cell)), b = Math.min(c.cells - 1, Math.floor(z / cell)), u = x / cell - a, v = z / cell - b, k = b * W + a, q = low[k + 1]!, r = low[k + W]!, t = low[k + W + 1]!, o = low[k]!; return u >= v ? o + (q - o) * u + (t - q) * v : o + (r - o) * v + (t - r) * u; };
  for (const f of p.surf.set.frags) {
    if (p.surf.items[f.item]!.seg === Seg.Deck) continue;
    let most = 0, x0 = 0, z0 = 0;
    for (let x = Math.ceil(f.box.x0 / 2) * 2; x <= f.box.x1; x += 2) for (let z = Math.ceil(f.box.z0 / 2) * 2; z <= f.box.z1; z += 2) if (inside(f.p, x, z)) { const d = h(x, z) - sampleAt(f.p, x, z, 2); if (d > most) { most = d; x0 = x; z0 = z; } }
    if (most > 0.02) out.push({ kind: "groundfar", tile: tileKey(i, j), x: x0 + i * TILE, z: z0 + j * TILE, size: area(f.p), by: most, what: "asphalt /16" });
  }
  return out;
}

/** faults within `r` metres of each other are one place */
export function places(faults: Fault[], r = 10): { at: Fault; n: number; size: number; by: number }[] {
  const cells = new Map<string, { at: Fault; n: number; size: number; by: number }>();
  for (const f of faults) {
    const k = `${f.kind} ${Math.floor(f.x / r)} ${Math.floor(f.z / r)}`, c = cells.get(k);
    if (!c) cells.set(k, { at: f, n: 1, size: f.size, by: f.by }); else { c.n++; c.size += f.size; if (f.by > c.by) { c.by = f.by; c.at = f; } }
  }
  return [...cells.values()].sort((a, b) => b.size * b.by - a.size * a.by);
}
export { segmentInside };
