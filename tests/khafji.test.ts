/** Al Khafji, joined to Kuwait at Nuwaiseeb: the border, the road over, and that what's shipped of it fits together. */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeBuildings } from "../src/world/real/blocks";
import { inBasra, inKhafji } from "../src/world/real/blocks/styles";
import { Desert } from "../src/world/real/military/desert";
import { abroadFrom, inRegions } from "../src/world/real/realMap";
import { builderOf } from "../src/world/real/siteBuilders";
import { allSites, sitePoint } from "../src/world/real/sites";
import { decodeOverview, decodeTile, TerrainGrid } from "../src/world/real/tiles";

const DIR = "public/assets/real/", json = (f: string) => JSON.parse(readFileSync(DIR + f, "utf8"));
const I = json("index.json"), map = json("map.json"), B = I.regions[1] as { id: string; crossing: [number, number]; ring: [number, number][] };
const at = (lat: number, lon: number): [number, number] => [(lon - 47.9758) * 97078.75140714366, (29.3727 - lat) * 110600];
const off = (p: readonly number[], l: readonly (readonly number[])[]): number => {
  let d = Infinity;
  for (let k = 1; k < l.length; k++) { const [a, b] = [l[k - 1]!, l[k]!], ex = b[0]! - a[0]!, ez = b[1]! - a[1]!, t = Math.max(0, Math.min(1, ((p[0]! - a[0]!) * ex + (p[1]! - a[1]!) * ez) / (ex * ex + ez * ez || 1))); d = Math.min(d, Math.hypot(p[0]! - a[0]! - ex * t, p[1]! - a[1]! - ez * t)); }
  return d;
};
const tile = (i: number, j: number) => decodeTile(readFileSync(`${DIR}tiles/${i}_${j}.bin`));

const KH = { city: at(28.4225, 48.4928), customs: at(28.5186, 48.4147), jawhara: at(28.437, 48.4283), north: at(28.4845, 48.4896), south: at(28.3908, 48.4539) };

describe("the border", () => {
  const abroad = abroadFrom(I.borders, map.land)!, inside = inRegions([B] as never);
  it("has Kuwait's south on its side, all of Al Khafji on the other, and runs from the shore as the real one does", () => {
    expect(B.id).toBe("khafji");
    for (const p of [at(29.3727, 47.9758), at(28.5696, 48.382), at(28.5629, 48.4136), at(28.6103, 48.0967), at(28.5464, 48.1740)]) { expect(abroad(...p), String(p)).toBe(false); expect(inside(...p), String(p)).toBe(false); }
    for (const p of Object.values(KH)) { expect(abroad(...p), String(p)).toBe(true); expect(inside(...p), String(p)).toBe(true); }
    // (OpenStreetMap's points of it: the shore, by Wafra, the corner in the west)
    for (const p of [at(28.5343, 48.4304), at(28.5261, 47.8098), at(28.7027, 47.5919), at(28.9897, 47.4757), at(29.0463, 47.0503), at(29.1003, 46.5527)]) expect(off(p, I.borders[0]), String(p)).toBeLessThan(15);
    expect(off(B.crossing, I.borders[0])).toBeLessThan(5);
  });
  it("leaves the rest of Saudi Arabia out", () => { for (const p of [at(28.1, 48.5), at(28.43, 48.2), at(28.4, 47.5), at(26.4, 50.1)]) expect(inside(...p), String(p)).toBe(false); });
  it("is a wall but for the crossing's road, all the way round, with no way past its ends", () => {
    expect(Math.min(...I.limits.map((l: [number, number][]) => off(B.crossing, l)))).toBeGreaterThan(60);
    expect(Math.min(...I.limits.map((l: [number, number][]) => off(at(28.5307, 48.1322), l)))).toBeLessThan(5);
    const own = I.limits.at(-1) as [number, number][]; expect(off(own[0]!, I.borders[0])).toBeLessThan(1);
    for (const p of [[36000, 100000], [50000, 114000], [60000, 100000]]) expect(off(p, own)).toBeLessThan(5);
  });
  it("leaves both carriageways open, there and through the posts on Kuwait's side: no wall, booth nor column on them", () => {
    const sites = allSites(decodeOverview(readFileSync(`${DIR}overview.bin`)).roads as never, I.borders).filter(s => Math.hypot(s.x - B.crossing[0], s.z - B.crossing[1]) < 4000), solids: [number, number, number][] = [];
    expect(sites.filter(s => s.id === "border-nuwaiseeb").length).toBe(1);
    const lanes = [38, 39, 40, 41, 42].flatMap(i => [89, 90, 91, 92, 93, 94].flatMap(j => existsSync(`${DIR}tiles/${i}_${j}.bin`) ? tile(i, j).roads : [])).filter(r => (r.cls === "trunk" || r.cls === "motorway") && r.pts.length > 1);
    expect(lanes.length).toBeGreaterThanOrEqual(4);
    for (const s of sites) {
      const kit: unknown = new Proxy({}, { get: (_, k) => k === "solid" ? (u: number, v: number, w: number, d: number) => { const p = sitePoint(s, u, v); solids.push([p[0], p[1], Math.min(w, d) / 2]); } : () => kit });
      builderOf(s)?.(kit as never, { site: s, onRoad: (u: number, v: number, r: number) => { const p = sitePoint(s, u, v); return lanes.some(l => off(p, l.pts as never) - l.width / 2 < r); } } as never);
      expect(abroad(...sitePoint(s, 0, 0)), s.id).toBe(false);
    }
    expect(solids.length).toBeGreaterThan(5);
    for (const r of lanes) for (const [x, z, R] of solids) expect(off([x, z], r.pts as never) - R, `${x},${z}`).toBeGreaterThan(r.width / 2 - 0.1);
    for (const r of lanes) for (const p of r.pts) if (Math.hypot(p[0] - B.crossing[0], p[1] - B.crossing[1]) < 100) for (const l of I.limits) expect(off(p, l)).toBeGreaterThan(8);
  });
  it("tells Al Khafji's houses from Kuwait's and Basra's", () => {
    for (const p of Object.values(KH)) { expect(inKhafji(...p)).toBe(true); expect(inBasra(...p)).toBe(false); }
    for (const p of [at(28.5629, 48.4136), at(28.5696, 48.382), at(30.38, 47.70), [0, 0] as [number, number]]) expect(inKhafji(...p)).toBe(false);
  });
});

describe("the ground and the roads", () => {
  it("a road can be driven from Kuwait's Route 40 over the border into every part of the city", () => {
    const nodes = new Map<string, { x: number; z: number }>(), next = new Map<string, string[]>(), key = (x: number, z: number) => `${Math.round(x * 4)},${Math.round(z * 4)}`;
    for (const [i, j] of I.tiles as number[][]) if (i! >= 30 && i! <= 60 && j! >= 80) for (const r of tile(i!, j!).roads) {
      const a = r.pts[0]!, b = r.pts.at(-1)!, ka = key(a[0], a[1]), kb = key(b[0], b[1]);
      nodes.set(ka, { x: a[0], z: a[1] }); nodes.set(kb, { x: b[0], z: b[1] });
      (next.get(ka) ?? next.set(ka, []).get(ka)!).push(kb); (next.get(kb) ?? next.set(kb, []).get(kb)!).push(ka);
    }
    // (the highway, well inside Kuwait)
    const start = (I.tiles as number[][]).filter(([i, j]) => i! >= 30 && i! <= 42 && j! >= 80 && j! <= 85).flatMap(([i, j]) => tile(i!, j!).roads).find(r => (r.cls === "motorway" || r.cls === "trunk") && r.pts.length > 1)!;
    const seen = new Set([key(start.pts[0]![0], start.pts[0]![1])]), all = [...seen];
    while (all.length) for (const q of next.get(all.pop()!) ?? []) if (!seen.has(q)) { seen.add(q); all.push(q); }
    for (const p of Object.values(KH)) expect([...seen].reduce((d, k) => Math.min(d, Math.hypot(nodes.get(k)!.x - p[0], nodes.get(k)!.z - p[1])), Infinity), String(p)).toBeLessThan(500);
    const mine = [...nodes].filter(([, n]) => inRegions([B] as never)(n.x, n.z)); expect(mine.filter(([k]) => seen.has(k)).length).toBeGreaterThan(mine.length * 0.9);
  }, 60_000);
  it("is dry, low and level in the city, and the sea's off its shore, on Kuwait's own grid", () => {
    const T = TerrainGrid.fromBytes(I.terrain, readFileSync(`${DIR}terrain.bin`));
    for (const p of [...Object.values(KH), B.crossing]) { const h = T.heightAt(...p); expect(h).toBeGreaterThan(1); expect(h).toBeLessThan(60); }
    expect(T.heightAt(...at(28.45, 48.53))).toBeLessThan(-1);
  });
});

it("its houses stand clear of its streets, inside it", () => {
  const list = (json("buildings/index.json").tiles as number[][]).filter(t => t[1]! >= 92 && t[0]! >= 36), inside = inRegions([B] as never); let bad = 0, n = 0;
  expect(list.reduce((q, t) => q + t[3]!, 0)).toBeGreaterThan(15_000); expect(Math.max(...list.map(t => t[3]!))).toBeLessThan(1300);
  for (const [i, j] of list.filter((_, k) => k % 6 === 0)) {
    const roads = existsSync(`${DIR}tiles/${i}_${j}.bin`) ? tile(i!, j!).roads : [];
    for (const b of decodeBuildings(readFileSync(`${DIR}buildings/${i}_${j}.bin`)).buildings) { n++; const c = b.ring[0]!; expect(inside(c[0], c[1])).toBe(true); for (const r of roads) if (off(c, r.pts as never) < r.width / 2) { bad++; break; } }
  }
  expect(n).toBeGreaterThan(500); expect(bad).toBe(0);
}, 60_000);

it("nothing over the border can be picked for the HIMARS", () => {
  const d = Desert.read(readFileSync(`${DIR}desert.bin`)), abroad = abroadFrom(I.borders, map.land)!;
  for (let x = -140000; x <= 62000; x += 400) for (let z = 28000; z <= 114000; z += 400) if (d.has(x, z)) expect(abroad(x, z), `${x},${z}`).toBe(false);
});
