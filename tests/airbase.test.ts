/**
 * Al-Bariq Air Base (src/world/real/military/base): the plan holds together. Its stands stand clear of one another and of what's
 * built, a jet can get from each to the runway and back without a sharp turn or a wing in anything, nothing is on a road, and
 * all of it is on empty ground, well away from every military area on the map.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FIELD, HOLDS, STANDS, planIn, planOut, wayOut } from "../src/world/real/military/base/field";
import { APRONS, BASE, BATTERY, GATE, HANGARS, PLOTS, ROADS, RUN, SHADES, SHELTER, SHELTERS, STANDS_AT, STUB, TOWERS, toUV, toWorldUV, type P2 } from "../src/world/real/military/base/layout";
import { baseEase, baseOut, basePaved } from "../src/world/real/military/base/ground";
import { listBase, WAY_IN, withBaseRoad } from "../src/world/real/military/base/road";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";
import type { RealIndex } from "../src/world/real/types";

const DIR = "public/assets/real/";
const INDEX = JSON.parse(readFileSync(`${DIR}index.json`, "utf8")) as RealIndex, TERRAIN = readFileSync(`${DIR}terrain.bin`), grid = TerrainGrid.fromBytes(INDEX.terrain, TERRAIN);
type Box = { id: string; u: number; v: number; w: number; d: number; turn: number };
const corners = (b: Box, grow = 0): P2[] => { const c = Math.cos(b.turn), s = Math.sin(b.turn), w = b.w / 2 + grow, d = b.d / 2 + grow; return ([[-w, -d], [w, -d], [w, d], [-w, d]] as P2[]).map(([x, z]): P2 => [b.u + x * c + z * s, b.v - x * s + z * c]); };
/** do two turned boxes meet? (separating axes) */
function meet(a: P2[], b: P2[]): boolean {
  for (const [p, q] of [[a, b], [b, a]] as const) for (let i = 0; i < 4; i++) {
    const e = p[(i + 1) % 4]!, o = p[i]!, n: P2 = [e[1] - o[1], o[0] - e[0]], f = (r: P2[]) => r.map(t => t[0] * n[0] + t[1] * n[1]), A = f(p), B = f(q);
    if (Math.max(...A) <= Math.min(...B) || Math.max(...B) <= Math.min(...A)) return false;
  }
  return true;
}
const shelters: Box[] = SHELTERS.map(s => ({ id: `shelter ${s.name}`, u: s.u - Math.sin(s.turn) * SHELTER.long / 2, v: s.v - Math.cos(s.turn) * SHELTER.long / 2, w: SHELTER.width, d: SHELTER.long, turn: s.turn }));
const hangars: Box[] = HANGARS.map(h => ({ id: `hangar ${h.name}`, u: h.u, v: h.v + h.d / 2, w: h.w, d: h.d, turn: 0 }));
const built: Box[] = [...PLOTS.map(p => ({ id: p.id, u: p.u, v: p.v, w: p.w, d: p.d, turn: p.turn })), ...shelters, ...hangars, ...BATTERY.map(b => ({ id: b.name, u: b.u, v: b.v, w: 44, d: 44, turn: b.turn })), ...TOWERS.map(([u, v], i) => ({ id: `watchtower ${i}`, u, v, w: 5, d: 5, turn: 0 }))];
/** the widest and longest that stands there, m */
const SIZE = { fighter: [17.6, 19.6], heavy: [56.5, 49] } as const;
const toLine = (u: number, v: number, p: readonly P2[]): number => { let d = Infinity; for (let i = 1; i < p.length; i++) { const [a, b] = p[i - 1]!, [c, e] = p[i]!, x = c - a, z = e - b, t = Math.min(1, Math.max(0, ((u - a) * x + (v - b) * z) / (x * x + z * z || 1))); d = Math.min(d, Math.hypot(u - a - x * t, v - b - z * t)); } return d; };

describe("Al-Bariq Air Base", () => {
  it("has a runway of 3,000 m, and places for them all", () => {
    expect(FIELD.runway.length).toBe(3000); expect(FIELD.runway.width).toBe(45);
    expect(Math.hypot(FIELD.runway.b.x - FIELD.runway.a.x, FIELD.runway.b.z - FIELD.runway.a.z)).toBeCloseTo(3000, 3);
    // (the runway's way is its ends', and a stand's frame the world's)
    const { a, b, yaw } = FIELD.runway; expect(Math.sin(yaw)).toBeCloseTo((b.x - a.x) / 3000, 6); expect(Math.cos(yaw)).toBeCloseTo((b.z - a.z) / 3000, 6);
    expect(STANDS.filter(s => s.shelter && s.name[0] === "S").length).toBe(12); expect(STANDS.filter(s => s.size === "heavy").length).toBeGreaterThanOrEqual(2);
    expect(new Set(STANDS.map(s => s.name)).size).toBe(STANDS.length); expect(HOLDS.length).toBe(5);
  });
  it("stands clear of one another and of what's built", () => {
    const boxes = STANDS_AT.map(s => ({ id: s.name, u: s.u, v: s.v, w: SIZE[s.size][0], d: SIZE[s.size][1], turn: s.turn }));
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => expect(meet(corners(a, 1.5), corners(b, 1.5)), `${a.id} ${b.id}`).toBe(false)));
    const near = built.filter(b => !/^(shelter|hangar)/.test(b.id));
    for (const a of boxes) for (const b of near) expect(meet(corners(a, 3), corners(b)), `${a.id} ${b.id}`).toBe(false);
    built.forEach((a, i) => built.slice(i + 1).forEach(b => expect(meet(corners(a, 1), corners(b, 1)), `${a.id} ${b.id}`).toBe(false)));
  });
  it("lets every jet out to the runway and back in, on the taxiways, round no sharp bend, its wings clear", () => {
    for (const s of STANDS_AT) for (const end of ["32", "14"] as const) for (const [what, way] of [["out", planOut(s, end)], ["in", planIn(s, end)]] as const) {
      const id = `${s.name} ${what} ${end}`, half = SIZE[s.size][0] / 2;
      let len = 0, sharp = 0, step = 0;
      for (let i = 1; i < way.length; i++) {
        const dx = way[i]![0] - way[i - 1]![0], dz = way[i]![1] - way[i - 1]![1], l = Math.hypot(dx, dz);
        len += l; step = Math.max(step, l);
        if (i > 1) { const a = Math.atan2(dx, dz) - Math.atan2(way[i - 1]![0] - way[i - 2]![0], way[i - 1]![1] - way[i - 2]![1]); sharp = Math.max(sharp, Math.abs(a - 2 * Math.PI * Math.round(a / 2 / Math.PI))); }
      }
      expect(step, id).toBeLessThan(24.1); expect(sharp, id).toBeLessThan(0.17); expect(len, id).toBeLessThan(5200);
      const at = what === "out" ? way[0]! : way[way.length - 1]!;
      if (what === "out" || s.through) expect(Math.hypot(at[0] - s.u, at[1] - s.v), id).toBeLessThan(0.01);
      const on = what === "out" ? way[way.length - 1]! : way[0]!; expect(on[1], id).toBeCloseTo(RUN.v, 6);
      // (its own shelter or hangar it goes through the doors of)
      for (const b of built) { if (b.id === `shelter ${s.name}` || b.id === "hangar N1" && s.name === "N1") continue; const c = corners(b), ring = [...c, c[0]!]; let near = Infinity; for (const p of way) if (Math.abs(p[0] - b.u) < 120 && Math.abs(p[1] - b.v) < 120) near = Math.min(near, toLine(p[0], p[1], ring)); expect(near, `${id} by ${b.id}`).toBeGreaterThan(half + 2); }
      if (!s.shade) for (const p of way) expect(Math.abs(p[1] - SHADES.v) > SHADES.depth / 2 + half || p[0] < SHADES.u0 - half - 2 || p[0] > SHADES.u0 + SHADES.n * SHADES.pitch + half + 2, id).toBe(true);
    }
    expect(wayOut("H1").length).toBeGreaterThan(20);
  });
  it("keeps what's built off the roads, the aprons and the runway's strip", () => {
    for (const b of built) {
      const c = corners(b); c.push(c[0]!);
      for (const r of ROADS) for (let i = 1; i < r.pts.length; i++) {
        const [a, e] = [r.pts[i - 1]!, r.pts[i]!], n = Math.ceil(Math.hypot(e[0] - a[0], e[1] - a[1]) / 2);
        for (let k = 0; k <= n; k++) expect(toLine(a[0] + (e[0] - a[0]) * k / n, a[1] + (e[1] - a[1]) * k / n, c), `${b.id} by ${r.name}`).toBeGreaterThan(r.width / 2 + (b.id === "motorpool" ? 0 : 0.5));
      }
      expect(Math.min(...c.map(p => Math.abs(p[1] - RUN.v))), b.id).toBeGreaterThan(150);
      expect(c.every(p => Math.abs(p[0]) < BASE.hu - 20 && Math.abs(p[1]) < BASE.hv - 20), b.id).toBe(true);
      if (!/^(tower|shelter|hangar)/.test(b.id)) for (const a of APRONS) { const [u0, v0, u1, v1] = a.box; expect(meet(corners({ id: "", u: (u0 + u1) / 2, v: (v0 + v1) / 2, w: u1 - u0, d: v1 - v0, turn: 0 }), corners(b)), `${b.id} on ${a.name}`).toBe(false); }
    }
  });
  it("is on empty desert, 20 to 45 km from the city, far from any mapped military area", () => {
    const d = Math.hypot(BASE.x, BASE.z); expect(d).toBeGreaterThan(20000); expect(d).toBeLessThan(45000);
    let mil = Infinity, roads = Infinity, other = Infinity;
    for (const f of readdirSync(`${DIR}tiles`)) {
      const [i, j] = f.slice(0, -4).split("_").map(Number) as [number, number];
      if (Math.hypot((i + 0.5) * 1000 - BASE.x, (j + 0.5) * 1000 - BASE.z) > 24000) continue;
      const t = decodeTile(readFileSync(`${DIR}tiles/${f}`));
      for (const a of t.areas) for (const p of a.ring) { const [u, v] = toUV(p[0], p[1]), q = Math.hypot(Math.max(0, Math.abs(u) - BASE.hu), Math.max(0, Math.abs(v) - BASE.hv)); if (a.kind === "military") mil = Math.min(mil, q); else other = Math.min(other, q); }
      for (const r of t.roads) for (const p of r.pts) { const [u, v] = toUV(p[0], p[1]); roads = Math.min(roads, Math.hypot(Math.max(0, Math.abs(u) - BASE.hu), Math.max(0, Math.abs(v) - BASE.hv))); }
    }
    expect(mil).toBeGreaterThan(20000); expect(roads).toBeGreaterThan(500); expect(other).toBeGreaterThan(500);
    // (not a building of the map's on it)
    for (let u = -BASE.hu; u <= BASE.hu; u += 500) for (let v = -BASE.hv; v <= BASE.hv; v += 420) { const [x, z] = toWorldUV(u, v); expect(existsSync(`${DIR}buildings/${Math.floor(x / 1000)}_${Math.floor(z / 1000)}.bin`), `${u},${v}`).toBe(false); }
  });
  it("stands on ground graded level, eased into the desert's own", () => {
    for (let u = -BASE.hu; u <= BASE.hu; u += 67) for (let v = -BASE.hv; v <= BASE.hv; v += 63) { const [x, z] = toWorldUV(u, v); if (Math.abs(grid.heightAt(x, z) - BASE.y) > 0.01) throw new Error(`${u} ${v}: ${grid.heightAt(x, z)}`); }
    // (no bank round it steeper than 1 in 20, and nothing changed a kilometre off)
    let steep = 0;
    for (let a = 0; a < 360; a += 3) for (let r = 0; r < 700; r += 20) { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180), m = Math.max(Math.abs(c) / BASE.hu, Math.abs(s) / BASE.hv), h = (k: number) => { const [x, z] = toWorldUV(c / m + c * k, s / m + s * k); return grid.heightAt(x, z); }; steep = Math.max(steep, Math.abs(h(r + 20) - h(r)) / 20); }
    expect(steep).toBeLessThan(0.05);
    const raw = new DataView(TERRAIN.buffer, TERRAIN.byteOffset, TERRAIN.byteLength), t = INDEX.terrain;
    let far = 0; for (let k = 0; k < t.n * t.m; k++) { const x = t.x0 + (k % t.n) * t.cell, z = t.z0 + Math.floor(k / t.n) * t.cell; if (baseOut(x, z) > 720 && Math.abs(grid.heights[k]! - raw.getInt16(k * 2, true) / 100) > 1e-4) far++; }
    expect(far).toBe(0);
    // paved where it's paved: the runway, a taxiway, the avenue; not the desert between, nor off the base
    const paved = (u: number, v: number) => basePaved(...toWorldUV(u, v));
    expect([paved(0, RUN.v), paved(-1000, -500), paved(-900, 900), paved(-900, 1290)]).toEqual([true, true, true, true]); expect([paved(300, -600), paved(1500, 0), paved(9000, 0)]).toEqual([false, false, false]);
    expect(baseEase(...toWorldUV(0, RUN.v))).toBe(0); expect(baseEase(...toWorldUV(0, 4000))).toBe(1); expect(baseEase(0, 0)).toBe(1);
  });
  it("is joined to the map's own streets by one paved road, whole from tile to tile", () => {
    const index = structuredClone(INDEX), had = new Set(INDEX.tiles.map(t => `${t[0]}_${t[1]}`)); const ours = listBase(index); expect([...ours].sort()).toEqual(index.tiles.map(t => `${t[0]}_${t[1]}`).filter(k => !had.has(k)).sort());
    const at = (x: number, z: number) => grid.heightAt(x, z), nodes = new Map<number, { x: number; z: number; y: number; n: number }>();
    let len = 0, joined = false, made = 0, steep = 0;
    for (const [i, j] of index.tiles) {
      if (Math.abs(i + 10) > 6 || Math.abs(j + 23) > 6) continue;
      const file = `${DIR}tiles/${i}_${j}.bin`, tile = existsSync(file) ? decodeTile(readFileSync(file)) : null, t = withBaseRoad(i, j, tile, at);
      if (!had.has(`${i}_${j}`)) { expect(t, `${i} ${j}`).toBeTruthy(); made++; }
      if (!t || t === tile) continue;
      for (const r of t.roads.filter(r => r.name === "Al-Bariq Road")) {
        for (const [x, z] of r.pts) { expect(x >= i * 1000 - 1e-6 && x <= (i + 1) * 1000 + 1e-6 && z >= j * 1000 - 1e-6 && z <= (j + 1) * 1000 + 1e-6).toBe(true); }
        for (let k = 1; k < r.pts.length; k++) { const l = Math.hypot(r.pts[k]![0] - r.pts[k - 1]![0], r.pts[k]![1] - r.pts[k - 1]![1]); len += l; steep = Math.max(steep, Math.abs(r.ys[k]! - r.ys[k - 1]!) / Math.max(l, 3)); }
        for (const [id, k] of [[r.a, 0], [r.b, r.pts.length - 1]] as const) { const p = r.pts[k]!, q = nodes.get(id); expect(t.nodes.some(n => n.id === id), `node ${id}`).toBe(true); if (q) { expect(Math.hypot(q.x - p[0], q.z - p[1])).toBeLessThan(0.01); expect(Math.abs(q.y - r.ys[k]!)).toBeLessThan(0.01); q.n++; } else nodes.set(id, { x: p[0], z: p[1], y: r.ys[k]!, n: 1 }); }
        if (t.roads.some(o => o.way === STUB.way && (o.a === r.a || o.b === r.a))) { joined = true; expect(t.nodes.find(n => n.id === r.a)!.kind).toBe("junction"); }
      }
    }
    expect(joined).toBe(true); expect(made).toBeGreaterThan(0); expect(len).toBeGreaterThan(1800); expect(len).toBeLessThan(3000); expect(steep).toBeLessThan(0.06);
    // (one end at the map's street, the other at the turning place; every other node shared by two)
    expect([...nodes.values()].filter(n => n.n === 1).length).toBe(2);
    const end = WAY_IN[WAY_IN.length - 1]!, [u, v] = toUV(end[0], end[1]); expect(Math.hypot(u - GATE.u, v - GATE.v - 150)).toBeLessThan(0.1);
  });
});
