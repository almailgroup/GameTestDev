/** Basra, joined to Kuwait at Abdali and Safwan: the borders, the road over, and that what's shipped of it fits together. */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeBuildings } from "../src/world/real/blocks";
import { inBasra } from "../src/world/real/blocks/styles";
import { Desert } from "../src/world/real/military/desert";
import { abroadFrom, inRegions } from "../src/world/real/realMap";
import { builderOf } from "../src/world/real/siteBuilders";
import { allSites, sitePoint } from "../src/world/real/sites";
import { decodeOverview, decodeTile, TerrainGrid } from "../src/world/real/tiles";

const DIR = "public/assets/real/", json = (f: string) => JSON.parse(readFileSync(DIR + f, "utf8"));
const I = json("index.json"), map = json("map.json"), B = I.regions[0] as { id: string; crossing: [number, number]; ring: [number, number][] };
const at = (lat: number, lon: number): [number, number] => [(lon - 47.9758) * 97078.75140714366, (29.3727 - lat) * 110600];
const off = (p: readonly number[], l: readonly (readonly number[])[]): number => {
  let d = Infinity;
  for (let k = 1; k < l.length; k++) { const [a, b] = [l[k - 1]!, l[k]!], ex = b[0]! - a[0]!, ez = b[1]! - a[1]!, t = Math.max(0, Math.min(1, ((p[0]! - a[0]!) * ex + (p[1]! - a[1]!) * ez) / (ex * ex + ez * ez || 1))); d = Math.min(d, Math.hypot(p[0]! - a[0]! - ex * t, p[1]! - a[1]! - ez * t)); }
  return d;
};
const tile = (i: number, j: number) => decodeTile(readFileSync(`${DIR}tiles/${i}_${j}.bin`));

describe("the borders", () => {
  const abroad = abroadFrom(I.borders, map.land)!, basra = inRegions(I.regions);
  it("have Kuwait's towns on its side, Basra's on the other, and pass where the crossing and Umm Qasr are", () => {
    for (const p of [at(29.3727, 47.9758), at(30.02, 47.72), at(29.34, 47.67), at(28.65, 48.38)]) { expect(abroad(...p), String(p)).toBe(false); expect(basra(...p), String(p)).toBe(false); }
    for (const p of [at(30.11, 47.72), at(30.38, 47.70), at(30.51, 47.82), at(30.04, 47.93), at(30.55, 47.66)]) { expect(abroad(...p), String(p)).toBe(true); expect(basra(...p), String(p)).toBe(true); }
    expect(off(B.crossing, I.borders[0])).toBeLessThan(5);
    expect(off(at(30.0, 47.95), I.borders[0])).toBeLessThan(2500);
  });
  it("leave Iran's bank and the rest of Iraq out", () => { for (const p of [at(30.44, 48.19), at(31.0, 47.4), at(30.4, 47.2), at(30.35, 48.29)]) expect(basra(...p), String(p)).toBe(false); });
  it("are walls but for the crossing's road", () => {
    expect(Math.min(...I.limits.map((l: [number, number][]) => off(B.crossing, l)))).toBeGreaterThan(60);
    expect(Math.min(...I.limits.map((l: [number, number][]) => off(at(30.09, 47.80), l)))).toBeLessThan(3500);
  });
  it("leave both carriageways open through the border post: no wall, booth nor column on them", () => {
    const post = allSites(decodeOverview(readFileSync(`${DIR}overview.bin`)).roads as never, I.borders).find(s => s.id === "border-abdali")!, solids: [number, number, number][] = [];
    expect(Math.hypot(post.x - B.crossing[0], post.z - B.crossing[1])).toBeLessThan(120);
    const kit: unknown = new Proxy({}, { get: (_, k) => k === "solid" ? (u: number, v: number, w: number, d: number) => solids.push([u, v, Math.hypot(w, d) / 2]) : () => kit });
    builderOf(post)!(kit as never, { site: post } as never);
    expect(solids.length).toBe(9);
    const lanes = [tile(-26, -80)].flatMap(t => t.roads).filter(r => r.cls === "trunk" && r.pts.length > 1 && off(B.crossing, r.pts as never) < 60);
    expect(lanes.length).toBeGreaterThanOrEqual(2);
    for (const r of lanes) for (const [u, v, R] of solids) expect(off(sitePoint(post, u, v), r.pts as never) - R).toBeGreaterThan(r.width / 2 - 0.1);
    for (const r of lanes) for (const p of r.pts) if (Math.hypot(p[0] - B.crossing[0], p[1] - B.crossing[1]) < 80) for (const l of I.limits) expect(off(p, l)).toBeGreaterThan(8);
  });
  it("tell Basra's houses from Kuwait's", () => { expect(inBasra(...at(30.38, 47.70))).toBe(true); expect(inBasra(...at(30.11, 47.72))).toBe(true); expect(inBasra(...at(30.04, 47.72))).toBe(false); expect(inBasra(0, 0)).toBe(false); });
});

describe("the ground and the roads", () => {
  it("a road can be driven from Abdali over the border to Safwan, Az Zubayr and Basra", () => {
    const nodes = new Map<string, { x: number; z: number }>(), next = new Map<string, string[]>(), key = (x: number, z: number) => `${Math.round(x * 4)},${Math.round(z * 4)}`;
    for (const [i, j] of I.tiles as number[][]) if (i! >= -45 && i! <= 15 && j! <= -74) for (const r of tile(i!, j!).roads) {
      const a = r.pts[0]!, b = r.pts.at(-1)!, ka = key(a[0], a[1]), kb = key(b[0], b[1]);
      nodes.set(ka, { x: a[0], z: a[1] }); nodes.set(kb, { x: b[0], z: b[1] });
      (next.get(ka) ?? next.set(ka, []).get(ka)!).push(kb); (next.get(kb) ?? next.set(kb, []).get(kb)!).push(ka);
    }
    const near = (p: [number, number]): string => { let k = "", d = Infinity; for (const [q, n] of nodes) { const e = Math.hypot(n.x - p[0], n.z - p[1]); if (e < d) { d = e; k = q; } } return k; };
    const seen = new Set([near([B.crossing[0], B.crossing[1] + 1500])]), all = [...seen];
    while (all.length) for (const q of next.get(all.pop()!) ?? []) if (!seen.has(q)) { seen.add(q); all.push(q); }
    for (const p of [at(30.11, 47.72), at(30.385, 47.70), at(30.51, 47.82), at(30.04, 47.93)]) expect([...seen].reduce((d, k) => Math.min(d, Math.hypot(nodes.get(k)!.x - p[0], nodes.get(k)!.z - p[1])), Infinity), String(p)).toBeLessThan(600);
    expect(seen.size).toBeGreaterThan(nodes.size * 0.88);
  }, 60_000);
  it("is dry, low and level there, on Kuwait's own grid", () => {
    const T = TerrainGrid.fromBytes(I.terrain, readFileSync(`${DIR}terrain.bin`));
    for (const p of [at(30.38, 47.70), at(30.51, 47.82), B.crossing]) { const h = T.heightAt(...p); expect(h).toBeGreaterThan(0); expect(h).toBeLessThan(100); }
  });
});

it("Basra's houses stand clear of its streets, inside it", () => {
  const list = (json("buildings/index.json").tiles as number[][]).filter(t => t[1]! <= -84 && t[0]! >= -40 && t[0]! <= 12);
  expect(list.reduce((n, t) => n + t[3]!, 0)).toBeGreaterThan(50_000);
  const basra = inRegions(I.regions); let bad = 0, n = 0;
  for (const [i, j] of list.filter((_, k) => k % 40 === 0)) {
    const roads = existsSync(`${DIR}tiles/${i}_${j}.bin`) ? tile(i!, j!).roads : [];
    for (const b of decodeBuildings(readFileSync(`${DIR}buildings/${i}_${j}.bin`)).buildings) { n++; const c = b.ring[0]!; expect(basra(c[0], c[1])).toBe(true); for (const r of roads) if (off(c, r.pts as never) < r.width / 2) { bad++; break; } }
  }
  expect(n).toBeGreaterThan(500); expect(bad).toBe(0);
}, 60_000);

it("nothing over the border can be picked for the HIMARS", () => {
  const d = Desert.read(readFileSync(`${DIR}desert.bin`)), basra = inRegions(I.regions), abroad = abroadFrom(I.borders, map.land)!;
  for (let x = -60000; x <= 14000; x += 400) for (let z = -140000; z <= -62000; z += 400) if (basra(x, z) || abroad(x, z)) expect(d.has(x, z)).toBe(false);
});
