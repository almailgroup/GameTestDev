import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { RouteFinder } from "../src/playground/ui/route";
import { toWorld } from "../src/world/real/geo";
import { overviewRoads } from "../src/world/real/game";
import { decodeOverview } from "../src/world/real/tiles";

/**
 * The mini map's way through real-size Kuwait: the main roads' map (overview.bin) keeps every point
 * where two of them meet, so there's a way from anywhere to anywhere on the mainland, about as long as
 * it really is; and it's made quickly and small, before the game begins (a phone hasn't the memory to
 * spare: it used to be over a gigabyte).
 */
const FILE = "public/assets/real/overview.bin";
describe.skipIf(!existsSync(FILE))("finding the way across real-size Kuwait", () => {
  const roads = overviewRoads(decodeOverview(readFileSync(FILE))), f = new RouteFinder(roads);

  it("is small", () => {
    const own = f as unknown as Record<string, unknown>;
    const bytes = Object.values(own).reduce<number>((a, v) => a + (ArrayBuffer.isView(v) ? v.byteLength : v instanceof Map ? v.size * 40 : 0), 0);
    expect(roads.length).toBeGreaterThan(10000);
    expect(bytes / 1e6).toBeLessThan(12);
  });

  // (lat, lon; how far it is by road, km)
  const PLACES = { towers: [29.3895, 48.003], salmiya: [29.3345, 48.0765], jabriya: [29.3195, 48.0325], jahra: [29.3375, 47.675], fahaheel: [29.0825, 48.1365], airport: [29.2405, 47.971], avenues: [29.3035, 47.9365], ahmadi: [29.0765, 48.0835], wafra: [28.639, 47.93], khiran: [28.665, 48.385], subiya: [29.565, 48.17] } as const;
  const TRIPS: [keyof typeof PLACES, keyof typeof PLACES, number, number][] = [
    ["towers", "salmiya", 8, 16], ["towers", "avenues", 11, 20], ["jabriya", "jahra", 34, 52], ["towers", "fahaheel", 34, 48], ["salmiya", "airport", 14, 27],
    ["jahra", "ahmadi", 48, 80], ["towers", "wafra", 85, 125], ["fahaheel", "khiran", 50, 80], ["towers", "subiya", 30, 110],
  ];
  it.each(TRIPS)("from %s to %s", (a, b, least, most) => {
    const [x0, z0] = toWorld(...PLACES[a] as unknown as [number, number]), [x1, z1] = toWorld(...PLACES[b] as unknown as [number, number]);
    const w = f.find(x0, z0, x1, z1);
    expect(w).not.toBeNull();
    expect(w!.length / 1000).toBeGreaterThan(least);
    expect(w!.length / 1000).toBeLessThan(most);
    // (all of it along the roads: no leap from one to another)
    const p = w!.pts;
    let leap = 0;
    for (let k = 2; k < p.length - 1; k++) {
      const mx = (p[k - 1]![0] + p[k]![0]) / 2, mz = (p[k - 1]![1] + p[k]![1]) / 2;
      leap = Math.max(leap, f.nearest(mx, mz, 500)?.d ?? 500);
    }
    expect(leap).toBeLessThan(3);
  });

  it("nearly every main road joins the rest", () => {
    let seed = 7, none = 0;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, from = toWorld(29.3195, 48.0325);
    for (let k = 0; k < 60; k++) { const r = roads[Math.floor(rnd() * roads.length)]!, p = r.pts[r.pts.length >> 1]!; if (!f.find(from[0], from[1], p[0], p[1])) none++; }
    expect(none).toBeLessThan(5);
  });
});
