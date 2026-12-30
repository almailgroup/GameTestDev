/** The firing range (src/world/real/military/range.ts): on empty desert, far from everything, all its targets well inside. */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { inRange, nearestTarget, OUTLINE, RANGE, rangeDepth, rangeToPlan, rangeToWorld, TARGETS } from "../src/world/real/military/range";
import { BASE } from "../src/world/real/military/base/layout";
import { PADS } from "../src/world/real/sitePads";
import { M_PER_LAT, M_PER_LON, ORIGIN } from "../src/world/real/geo";
import { SITE_DEFS } from "../src/world/real/sites";
import { decodeTile, TerrainGrid } from "../src/world/real/tiles";

const DIR = "public/assets/real/";
describe("the firing range", () => {
  it("knows what's in it", () => {
    expect(inRange(RANGE.x, RANGE.z)).toBe(true); expect(inRange(0, 0)).toBe(false); expect(inRange(BASE.x, BASE.z)).toBe(false);
    for (const p of OUTLINE) { expect(Math.abs(rangeDepth(p[0], p[1]))).toBeLessThan(0.01); expect(Math.hypot(p[0] - RANGE.x, p[1] - RANGE.z)).toBeLessThan(RANGE.reach); }
    const [x, z] = rangeToWorld(RANGE.hu + 50, 0); expect(inRange(x, z)).toBe(false); expect(inRange(x, z, 60)).toBe(true); expect(rangeToPlan(x, z)[0]).toBeCloseTo(RANGE.hu + 50, 6);
  });
  it("its targets are well inside, clear of one another, each found from beside it", () => {
    expect(new Set(TARGETS.map(t => t.id)).size).toBe(TARGETS.length);
    for (const t of TARGETS) { expect(rangeDepth(t.x, t.z), t.id).toBeGreaterThan(1000); if (!t.up && t.kind !== "circle") expect(nearestTarget(t.x + 0.3, t.z).away).toBeLessThan(0.4); }
    const low = TARGETS.filter(t => !t.up && t.kind !== "circle" && t.kind !== "container"); low.forEach((a, i) => low.slice(i + 1).forEach(b => expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.id} ${b.id}`).toBeGreaterThan(8)));
  });
  it("has no road, building, military area, camp, farm or site within 2 km of its edge, and lies in Kuwait", () => {
    let roads = Infinity, areas = Infinity;
    for (const f of readdirSync(`${DIR}tiles`)) {
      const [i, j] = f.slice(0, -4).split("_").map(Number) as [number, number]; if (Math.hypot((i + 0.5) * 1000 - RANGE.x, (j + 0.5) * 1000 - RANGE.z) > 14000) continue;
      const t = decodeTile(readFileSync(`${DIR}tiles/${f}`));
      for (const r of t.roads) for (const p of r.pts) roads = Math.min(roads, -rangeDepth(p[0], p[1]));
      for (const a of t.areas) for (const p of a.ring) areas = Math.min(areas, -rangeDepth(p[0], p[1]) - (a.kind === "military" ? 3000 : 0));
    }
    expect(roads).toBeGreaterThan(2000); expect(areas).toBeGreaterThan(2000);
    for (let x = -48000; x <= -38000; x += 1000) for (let z = -25000; z <= -15000; z += 1000) if (inRange(x, z, 2000)) expect(existsSync(`${DIR}buildings/${Math.floor(x / 1000)}_${Math.floor(z / 1000)}.bin`), `${x},${z}`).toBe(false);
    for (const p of PADS) expect(-rangeDepth(p[1], p[2]), p[0]).toBeGreaterThan(2000);
    for (const s of SITE_DEFS) if (!s.id.startsWith("range")) expect(-rangeDepth((s.lon - ORIGIN.lon) * M_PER_LON, -(s.lat - ORIGIN.lat) * M_PER_LAT), s.id).toBeGreaterThan(2000);
    const farms = (JSON.parse(readFileSync(`${DIR}map.json`, "utf8")) as { farms: number[][] }).farms; for (const r of farms) for (let k = 0; k + 1 < r.length; k += 2) expect(-rangeDepth(r[k]!, r[k + 1]!)).toBeGreaterThan(2000);
  });
  it("is dry and gently falling", () => {
    const I = JSON.parse(readFileSync(`${DIR}index.json`, "utf8")), g = TerrainGrid.fromBytes(I.terrain, readFileSync(`${DIR}terrain.bin`)); let lo = 1e9, hi = -1e9;
    for (let u = -3400; u <= 3400; u += 200) for (let v = -2800; v <= 2800; v += 200) { const [x, z] = rangeToWorld(u, v), h = g.heightAt(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    expect(lo).toBeGreaterThan(60); expect(hi - lo).toBeLessThan(20);
  });
});
