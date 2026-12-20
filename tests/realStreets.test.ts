import { describe, expect, test } from "vitest";
import { TILE } from "../src/world/real/geo";
import type { RealTile } from "../src/world/real/types";
import { buildStreets, streetCorridors, streetParts, type StreetEnv } from "../src/world/real/streets";
import { fixtureTiles, fxGround } from "../src/world/real/streets/fixtures";
import { Seg, at } from "../src/world/real/streets/layout";
import { area, inside, intersect, S, Tag, type Poly } from "../src/world/real/streets/poly";
import { bandPoint, quadAt, type Frag } from "../src/world/real/streets/surface";

const tiles = fixtureTiles();
const env: StreetEnv = { ground: fxGround, mobile: false };
const parts = new Map([...tiles].map(([k, t]) => [k, streetParts(t, env, 0)]));

/** pairs of fragments that overlap by more than a sliver, within `tol` of each other's height */
function overlapping(frags: Frag[], tol: number): [Frag, Frag, number][] {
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
      if (A > 0.01) out.push([f, g, A]);
    }
  }
  return out;
}

const centre = (p: Poly) => { let x = 0, z = 0; const n = p.v.length / S; for (let i = 0; i < n; i++) { x += p.v[i * S]!; z += p.v[i * S + 1]!; } return [x / n, z / n].map(v => v.toFixed(1)).join(","); };

describe("real streets on the fixture tiles", () => {
  test("the fixtures have what they're meant to", () => {
    const p = parts.get("3_2")!;
    expect(p.lay.junctions.length).toBeGreaterThan(8);
    expect(p.lay.islands.length).toBe(1);
    expect(p.lay.medians.length).toBeGreaterThan(0);
    expect(p.lay.rds.some(r => r.seg.includes(Seg.Deck))).toBe(true);
    expect(p.lay.rds.some(r => r.seg.includes(Seg.Cut))).toBe(true);
  });

  test("no two surfaces overlap at the same height (asphalt, pavements, verges, medians, islands)", () => {
    for (const [k, p] of parts) {
      const bad = overlapping([...p.surf.set.frags, ...p.side.set.frags], 1.5);
      expect(bad.map(([f, g, A]) => `${k}: ${centre(f.p)} / ${centre(g.p)} ${A.toFixed(3)} m²`)).toEqual([]);
    }
  });

  test("no paint over paint", () => {
    for (const [k, p] of parts) {
      const frags: Frag[] = p.marks.map((m, i) => {
        const v = m.p.v, n = v.length / S;
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let q = 0; q < n; q++) { x0 = Math.min(x0, v[q * S]!); x1 = Math.max(x1, v[q * S]!); z0 = Math.min(z0, v[q * S + 1]!); z1 = Math.max(z1, v[q * S + 1]!); y0 = Math.min(y0, v[q * S + 2]!); y1 = Math.max(y1, v[q * S + 2]!); }
        return { p: m.p, item: i, box: { x0, z0, x1, z1 }, y0, y1, whole: true };
      });
      const bad = overlapping(frags, 1.5);
      expect(bad.map(([f, g, A]) => `${k}: ${centre(f.p)} / ${centre(g.p)} ${A.toFixed(3)} m²`)).toEqual([]);
    }
  });

  test("every piece's asphalt reaches its junction (no gap over 5 cm)", () => {
    for (const [k, p] of parts) {
      const set = p.surf.set, buf: number[] = [], gaps: string[] = [];
      for (const j of p.lay.junctions) for (const a of j.arms) {
        const rd = a.rd, st = p.surf.stations[rd.idx]!;
        // (across the seam: the junction's side and the ribbon's, 5 cm either way)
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
      expect(gaps).toEqual([]);
    }
  });

  test("the bridges have physics and their piers stand clear of the roads under them", () => {
    const p = parts.get("3_2")!, b = buildStreets(tiles.get("3_2")!, env, 0);
    expect(b.deckTris.length).toBeGreaterThan(9 * 50);
    const piers = p.solids.piers!;
    expect(piers.length).toBeGreaterThan(0);
    const set = p.surf.set, buf: number[] = [];
    for (let i = 0; i < piers.length; i += 3) {
      const x = piers[i]!, z = piers[i + 1]!, r = piers[i + 2]!, g = fxGround(x + p.lay.ox, z + p.lay.oz);
      for (const f of set.near({ x0: x - r, z0: z - r, x1: x + r, z1: z + r }, buf)) {
        const fr = set.frags[f]!;
        // (only the deck it holds up may be over it)
        if (inside(fr.p, x, z, -r)) expect(fr.y0, `pier at ${x.toFixed(1)},${z.toFixed(1)}`).toBeGreaterThan(g + 3);
      }
    }
    b.dispose();
  });

  test("the corridors cover every road on the ground", () => {
    for (const [k, t] of tiles) {
      const p = parts.get(k)!, cs = streetCorridors(t, fxGround), { ox, oz } = p.lay, miss: string[] = [];
      const covered = (x: number, z: number) => cs.some(c => {
        for (let i = 0; i + 1 < c.pts.length; i++) {
          const [ax, az] = c.pts[i]!, [bx, bz] = c.pts[i + 1]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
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
      expect(miss).toEqual([]);
    }
  });

  test("a road over the tiles' edge meets itself: the same cross-section either side", () => {
    const edge = (k: string, x: number) => {
      const out: [number, number, number, number][] = [];
      for (const f of parts.get(k)!.surf.set.frags) {
        const v = f.p.v, n = v.length / S;
        for (let i = 0; i < n; i++) {
          if (f.p.t[i] !== Tag.E) continue;
          const j = (i + 1) % n;
          if (Math.abs(v[i * S]! - x) > 1e-6 || Math.abs(v[j * S]! - x) > 1e-6) continue;
          const [za, ya, zb, yb] = v[i * S + 1]! < v[j * S + 1]! ? [v[i * S + 1]!, v[i * S + 2]!, v[j * S + 1]!, v[j * S + 2]!] : [v[j * S + 1]!, v[j * S + 2]!, v[i * S + 1]!, v[i * S + 2]!];
          out.push([za, zb, ya, yb]);
        }
      }
      // (joined up: the spans the road covers along the edge)
      out.sort((a, b) => a[0] - b[0]);
      const spans: [number, number, number, number][] = [];
      for (const s of out) {
        const l = spans[spans.length - 1];
        if (l && s[0] <= l[1] + 0.005) { if (s[1] > l[1]) { l[1] = s[1]; l[3] = s[3]; } } else spans.push([...s]);
      }
      return spans;
    };
    const a = edge("3_2", TILE), b = edge("4_2", 0);
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBe(a.length);
    a.forEach((s, i) => s.forEach((v, q) => expect(Math.abs(v - b[i]![q]!)).toBeLessThan(0.02)));
  });

  test("lod 1 is much cheaper than lod 0", () => {
    let tn = 0, tf = 0;
    for (const t of tiles.values()) {
      const n = buildStreets(t, env, 0), f = buildStreets(t, env, 1);
      tn += (n.group.userData.streets as { triangles: number }).triangles; tf += (f.group.userData.streets as { triangles: number }).triangles;
      n.dispose(); f.dispose();
    }
    expect(tf).toBeLessThan(tn * 0.4);
  });

  test("a tile with no roads builds nothing (and doesn't throw)", () => {
    const t: RealTile = { i: 9, j: 9, roads: [], nodes: [], points: [], areas: [] } as unknown as RealTile;
    const b = buildStreets(t, env, 0);
    expect(b.deckTris.length).toBe(0);
    expect(streetCorridors(t)).toEqual([]);
    b.dispose();
  });
});
