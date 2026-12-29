import { describe, expect, test } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { TILE } from "../src/world/real/geo";
import type { RealIndex, RealTile } from "../src/world/real/types";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { buildStreets, streetCorridors, streetParts, type StreetEnv } from "../src/world/real/streets";
import { fixtureTiles, fxGround } from "../src/world/real/streets/fixtures";
import { Seg, at } from "../src/world/real/streets/layout";
import { area, inside, intersect, sampleAt, S, Tag, type Poly } from "../src/world/real/streets/poly";
import { bandPoint, quadAt, type Frag } from "../src/world/real/streets/surface";

/**
 * The street builder (src/world/real/streets/): on synthetic tiles (a dual-carriageway crossroads with
 * lights, a T, a dead end, a roundabout, a motorway with a flyover and slip roads, an underpass, a
 * coast road, a tile edge) and on real ones (public/assets/real/): nothing overlaps, every piece meets
 * its junction, piers stand clear of the roads under them, the ground is laid under every road, a road
 * over a tile's edge meets itself, and the far version is much cheaper.
 */
type Parts = ReturnType<typeof streetParts>;
interface Set_ { tiles: Map<string, RealTile>; env: StreetEnv; parts: Map<string, Parts> }

function fixtures(): Set_ {
  const tiles = fixtureTiles(), env: StreetEnv = { ground: fxGround, mobile: false };
  return { tiles, env, parts: new Map([...tiles].map(([k, t]) => [k, streetParts(t, env, 0)])) };
}

const DIR = "public/assets/real/";
const HAVE_REAL = existsSync(DIR + "index.json") && existsSync(DIR + "terrain.bin");
/** the old town by Safat (two), interchanges on the ring roads, the biggest tile, Arabian Gulf Street, Jabriya, Rumaithiya, Jahra, Fahaheel */
const REAL_KEYS = ["0_0", "-1_0", "0_7", "2_7", "1_-1", "-2_1", "4_5", "9_6", "-31_3", "14_32"];
function real(): Set_ {
  const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
  const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
  const env: StreetEnv = { ground: (x, z) => terrain.heightAt(x, z), mobile: false };
  const tiles = new Map<string, RealTile>();
  for (const k of REAL_KEYS) if (existsSync(`${DIR}tiles/${k}.bin`)) tiles.set(k, decodeTile(readFileSync(`${DIR}tiles/${k}.bin`)));
  return { tiles, env, parts: new Map([...tiles].map(([k, t]) => [k, streetParts(t, env, 0)])) };
}

/** pairs of fragments that overlap by more than a sliver, within `tol` of each other's height */
function overlapping(frags: Frag[], tol: number, min = 0.01): [Frag, Frag, number][] {
  const out: [Frag, Frag, number][] = [];
  const order = frags.map((_, i) => i).sort((a, b) => frags[a]!.box.x0 - frags[b]!.box.x0);
  for (let a = 0; a < order.length; a++) {
    const f = frags[order[a]!]!;
    for (let b = a + 1; b < order.length; b++) {
      const g = frags[order[b]!]!;
      if (g.box.x0 >= f.box.x1) break;
      if (g.box.z0 >= f.box.z1 || g.box.z1 <= f.box.z0) continue;
      if (g.y0 > f.y1 + tol || g.y1 < f.y0 - tol) continue;
      const q = intersect(f.p, g.p);
      const A = q ? Math.abs(area(q)) : 0;
      // (two long slopes, one high where the other's low: how far apart they are where they cross is what counts)
      if (A > min && Array.from({ length: q!.v.length / S }, (_, i) => Math.abs(sampleAt(f.p, q!.v[i * S]!, q!.v[i * S + 1]!, 2) - sampleAt(g.p, q!.v[i * S]!, q!.v[i * S + 1]!, 2))).some(d => d < tol)) out.push([f, g, A]);
    }
  }
  return out;
}

const centre = (p: Poly) => { let x = 0, z = 0; const n = p.v.length / S; for (let i = 0; i < n; i++) { x += p.v[i * S]!; z += p.v[i * S + 1]!; } return [x / n, z / n].map(v => v.toFixed(1)).join(","); };

function surfacesOverlap(k: string, p: Parts): string[] {
  return overlapping([...p.surf.set.frags, ...p.side.set.frags], 1.5, 0.02).map(([f, g, A]) => `${k}: ${centre(f.p)} / ${centre(g.p)} ${A.toFixed(3)} m²`);
}

function paintOverlaps(k: string, p: Parts): string[] {
  // (a speed hump's asphalt's no paint: its stripes lie on it)
  const frags: Frag[] = p.marks.filter(m => m.layer !== 1).map((m, i) => {
    const v = m.p.v, n = v.length / S;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let q = 0; q < n; q++) { x0 = Math.min(x0, v[q * S]!); x1 = Math.max(x1, v[q * S]!); z0 = Math.min(z0, v[q * S + 1]!); z1 = Math.max(z1, v[q * S + 1]!); y0 = Math.min(y0, v[q * S + 2]!); y1 = Math.max(y1, v[q * S + 2]!); }
    return { p: m.p, item: i, box: { x0, z0, x1, z1 }, y0, y1, whole: true };
  });
  return overlapping(frags, 1.5, 0.02).map(([f, g, A]) => `${k}: ${centre(f.p)} / ${centre(g.p)} ${A.toFixed(3)} m²`);
}

/** across each seam between a piece's asphalt and its junction's, 5 cm either way: asphalt everywhere */
function seamGaps(k: string, p: Parts): string[] {
  const set = p.surf.set, buf: number[] = [], gaps: string[] = [];
  for (const j of p.lay.junctions) for (const a of j.arms) {
    // (not where only service roads meet: two drives merging at a sharp angle may leave a sliver between them)
    if (j.arms.every(b => b.rd.r.cls === "service")) break;
    const rd = a.rd, st = p.surf.stations[rd.idx]!;
    for (let d = -0.05; d <= 0.0501; d += 0.025) {
      const s = a.end ? rd.L - a.t + d : a.t + d;
      if (s < 0 || s > rd.L) continue;
      for (const o of [-0.95, -0.5, 0, 0.5, 0.95]) {
        const [x, z] = bandPoint(st, quadAt(st, s), s, o * rd.h);
        if (x < 0.1 || z < 0.1 || x > TILE - 0.1 || z > TILE - 0.1) continue;
        const ok = set.near({ x0: x - 0.1, z0: z - 0.1, x1: x + 0.1, z1: z + 0.1 }, buf).some(f => inside(set.frags[f]!.p, x, z, -0.05));
        if (!ok) gaps.push(`${k}: piece ${rd.idx} at ${x.toFixed(2)},${z.toFixed(2)}`);
      }
    }
  }
  return gaps;
}

/** piers standing on a road that's well below the deck they hold up */
function badPiers(k: string, p: Parts, ground: (x: number, z: number) => number): string[] {
  const piers = p.solids.piers!, set = p.surf.set, buf: number[] = [], out: string[] = [];
  for (let i = 0; i < piers.length; i += 3) {
    const x = piers[i]!, z = piers[i + 1]!, r = piers[i + 2]!, g = ground(x + p.lay.ox, z + p.lay.oz);
    for (const f of set.near({ x0: x - r, z0: z - r, x1: x + r, z1: z + r }, buf)) {
      const fr = set.frags[f]!;
      if (inside(fr.p, x, z, -r) && sampleAt(fr.p, x, z, 2) < g + 3) out.push(`${k}: pier at ${x.toFixed(1)},${z.toFixed(1)}`);
    }
  }
  return out;
}

function uncovered(k: string, t: RealTile, p: Parts, ground: (x: number, z: number) => number): string[] {
  const cs = streetCorridors(t, ground), { ox, oz } = p.lay, miss: string[] = [];
  const covered = (x: number, z: number) => cs.some(c => {
    for (let i = 0; i + 1 < c.pts.length; i++) {
      const [ax, az] = c.pts[i]!, [bx, bz] = c.pts[i + 1]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      if (Math.min(ax, bx) - c.half > x || Math.max(ax, bx) + c.half < x || Math.min(az, bz) - c.half > z || Math.max(az, bz) + c.half < z) continue;
      const f = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      if (Math.hypot(ax + dx * f - x, az + dz * f - z) <= c.half + 0.01) return true;
    }
    return false;
  });
  for (const rd of p.lay.rds) for (let s = 0; s <= rd.L; s += 2) {
    const [x, z, dx, dz, k2] = at(rd.pts, rd.len, s);
    if (rd.seg[Math.min(rd.seg.length - 1, k2)] === Seg.Deck) continue;
    for (const o of [-rd.h, 0, rd.h]) {
      const wx = x - dz * o + ox, wz = z + dx * o + oz;
      if (!covered(wx, wz)) miss.push(`${k}: piece ${rd.idx} at ${wx.toFixed(1)},${wz.toFixed(1)}`);
    }
  }
  return miss;
}

/** the road's spans along a tile's edge x = const (z from, z to, y there) */
function edgeSpans(p: Parts, x: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const f of p.surf.set.frags) {
    const v = f.p.v, n = v.length / S;
    for (let i = 0; i < n; i++) {
      if (f.p.t[i] !== Tag.E) continue;
      const j = (i + 1) % n;
      if (Math.abs(v[i * S]! - x) > 1e-6 || Math.abs(v[j * S]! - x) > 1e-6) continue;
      out.push(v[i * S + 1]! < v[j * S + 1]! ? [v[i * S + 1]!, v[j * S + 1]!, v[i * S + 2]!, v[j * S + 2]!] : [v[j * S + 1]!, v[i * S + 1]!, v[j * S + 2]!, v[i * S + 2]!]);
    }
  }
  out.sort((a, b) => a[0] - b[0]);
  const spans: [number, number, number, number][] = [];
  for (const s of out) {
    const l = spans[spans.length - 1];
    if (l && s[0] <= l[1] + 0.005) { if (s[1] > l[1]) { l[1] = s[1]; l[3] = s[3]; } } else spans.push([...s]);
  }
  return spans;
}

const tris = (t: RealTile, env: StreetEnv, lod: 0 | 1) => { const b = buildStreets(t, env, lod); const n = (b.group.userData.streets as { triangles: number }).triangles; b.dispose(); return n; };

describe("real streets on the fixture tiles", () => {
  const F = fixtures();

  test("the fixtures have what they're meant to", () => {
    const p = F.parts.get("3_2")!;
    expect(p.lay.junctions.length).toBeGreaterThan(8);
    expect(p.lay.islands.length).toBe(1);
    expect(p.lay.medians.length).toBeGreaterThan(0);
    expect(p.lay.rds.some(r => r.seg.includes(Seg.Deck))).toBe(true);
    expect(p.lay.rds.some(r => r.seg.includes(Seg.Cut))).toBe(true);
  });
  test("no two surfaces overlap at the same height (asphalt, pavements, verges, medians, islands)", () => {
    for (const [k, p] of F.parts) expect(surfacesOverlap(k, p)).toEqual([]);
  });
  test("no paint over paint", () => {
    for (const [k, p] of F.parts) expect(paintOverlaps(k, p)).toEqual([]);
  });
  test("every piece's asphalt meets its junction's (no gap over 5 cm)", () => {
    for (const [k, p] of F.parts) expect(seamGaps(k, p)).toEqual([]);
  });
  test("the bridges have physics and their piers stand clear of the roads under them", () => {
    const p = F.parts.get("3_2")!, b = buildStreets(F.tiles.get("3_2")!, F.env, 0);
    expect(b.deckTris.length).toBeGreaterThan(9 * 50);
    expect(p.solids.piers!.length).toBeGreaterThan(0);
    expect(badPiers("3_2", p, fxGround)).toEqual([]);
    b.dispose();
  });
  test("the corridors cover every road on the ground", () => {
    for (const [k, t] of F.tiles) expect(uncovered(k, t, F.parts.get(k)!, fxGround)).toEqual([]);
  });
  test("a road over the tiles' edge meets itself: the same cross-section either side", () => {
    const a = edgeSpans(F.parts.get("3_2")!, TILE), b = edgeSpans(F.parts.get("4_2")!, 0);
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBe(a.length);
    a.forEach((s, i) => s.forEach((v, q) => expect(Math.abs(v - b[i]![q]!)).toBeLessThan(0.02)));
  });
  test("lod 1 is much cheaper than lod 0", () => {
    let tn = 0, tf = 0;
    for (const t of F.tiles.values()) { tn += tris(t, F.env, 0); tf += tris(t, F.env, 1); }
    expect(tf).toBeLessThan(tn * 0.4);
  });
  test("a tile with no roads builds nothing (and doesn't throw)", () => {
    const t: RealTile = { i: 9, j: 9, ground: 1, coast: [], roads: [], nodes: [], points: [], areas: [] };
    const b = buildStreets(t, F.env, 0);
    expect(b.deckTris.length).toBe(0);
    expect(streetCorridors(t)).toEqual([]);
    b.dispose();
  });
});

describe.skipIf(!HAVE_REAL)("real streets on real tiles", () => {
  const R = HAVE_REAL ? real() : null!;

  test("the tiles are there", () => {
    expect(R.tiles.size).toBeGreaterThanOrEqual(8);
  });
  test("no two surfaces overlap at the same height", () => {
    for (const [k, p] of R.parts) expect(surfacesOverlap(k, p)).toEqual([]);
  });
  test("no paint over paint", () => {
    for (const [k, p] of R.parts) expect(paintOverlaps(k, p)).toEqual([]);
  });
  test("every piece's asphalt meets its junction's", () => {
    for (const [k, p] of R.parts) expect(seamGaps(k, p)).toEqual([]);
  });
  test("bridges have decks and physics, and piers stand clear of the roads under them", () => {
    for (const k of ["0_7", "2_7"]) {
      const p = R.parts.get(k)!;
      expect(p.lay.rds.some(r => r.seg.includes(Seg.Deck))).toBe(true);
      expect(p.solids.phys.length).toBeGreaterThan(0);
      expect(p.solids.piers!.length).toBeGreaterThan(0);
    }
    for (const [k, p] of R.parts) expect(badPiers(k, p, R.env.ground)).toEqual([]);
  });
  test("the corridors cover every road on the ground", () => {
    for (const k of ["0_0", "0_7"]) expect(uncovered(k, R.tiles.get(k)!, R.parts.get(k)!, R.env.ground)).toEqual([]);
  }, 60_000);
  test("roads over a tile's edge meet themselves (old town, 0_0 into 1_0)", () => {
    if (!existsSync(`${DIR}tiles/1_0.bin`)) return;
    const b = streetParts(decodeTile(readFileSync(`${DIR}tiles/1_0.bin`)), R.env, 0);
    const sa = edgeSpans(R.parts.get("0_0")!, TILE), sb = edgeSpans(b, 0);
    expect(sa.length).toBeGreaterThan(3);
    expect(sb.length).toBe(sa.length);
    // (the same, but where a junction's corner by the edge reaches over it: that's cut off at the edge, so
    // the tile it's in has a little more asphalt along the edge than the next)
    let same = 0;
    sa.forEach((s, i) => {
      const t = sb[i]!;
      expect(Math.min(s[1], t[1]) - Math.max(s[0], t[0])).toBeGreaterThan(1);
      if (s.every((v, q) => Math.abs(v - t[q]!) < 0.02)) same++;
    });
    expect(same).toBeGreaterThanOrEqual(sa.length - 1);
  });
  test("costs: within budget, and lod 1 much cheaper", () => {
    for (const k of ["1_-1", "0_7"]) {
      const t = R.tiles.get(k)!, n = tris(t, R.env, 0), f = tris(t, R.env, 1);
      expect(n).toBeLessThan(150_000);
      expect(f).toBeLessThan(25_000);
      expect(f).toBeLessThan(n * 0.6);
    }
  });
});
