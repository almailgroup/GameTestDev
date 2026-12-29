import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makeGraph, packGraph, unpackGraph, DriveGraph } from "../src/game/services/driveGraph";
import { toWorld } from "../src/world/real/geo";
import { townRoads } from "../src/world/real/airfield/townRoads";
import { decodeTile } from "../src/world/real/tiles";
import type { Road } from "../src/world/traffic/roads";
import { REAL, realGraph, realRoads } from "./services/streets";

const road = (a: number, b: number, pts: [number, number][], o: Partial<Road> = {}): Road => ({ a, b, pts, width: 8, lanes: 1, oneWay: false, kind: "street", speed: 10, ...o });
const go = (g: DriveGraph, a: [number, number], b: [number, number]) => g.way({ x: a[0], z: a[1] }, { x: b[0], z: b[1] }, () => 10, 10);

describe("the streets as they may be driven", () => {
  it("keeps to one-way streets, never turns back at a junction, and turns round at a dead end", () => {
    // a square block driven one way round it, and a dead end off one corner
    const g = new DriveGraph(unpackGraph(packGraph(makeGraph([
      road(1, 2, [[0, 0], [200, 0]], { oneWay: true }), road(2, 3, [[200, 0], [200, 200]], { oneWay: true }), road(3, 4, [[200, 200], [0, 200]], { oneWay: true }), road(4, 1, [[0, 200], [0, 0]], { oneWay: true }),
      road(2, 5, [[200, 0], [500, 0]]),
    ]))));
    const on = go(g, [50, 0], [150, 0])!, back = go(g, [150, 0], [50, 0])!, end = go(g, [450, 0], [480, 3])!;
    expect(on.metres).toBeCloseTo(100, 0);
    expect(back.metres).toBeCloseTo(700, -1);
    // (its other corners are only bends: joined up)
    expect(back.nodes).toEqual([2, 4]);
    expect(end.metres).toBeCloseTo(33, 0);
    // (from the dead end to the block's far side: by its corner, and on round the way it runs)
    expect(go(g, [400, 0], [0, 100])!.nodes).toEqual([2, 4]);
  });

  it("joins up what only a bend or a tile's edge parted, and keeps the way it runs", () => {
    const g = makeGraph([road(1, 2, [[0, 0], [100, 0]]), road(3, 2, [[100, 100], [100, 0]]), road(3, 4, [[100, 100], [300, 100]])]);
    expect(g.a.length).toBe(1);
    expect(g.len[0]).toBe(400);
    // (whichever end it's written from)
    expect([[100, 0, 100, 100], [100, 100, 100, 0]]).toContainEqual([...g.mid]);
  });
});

describe.skipIf(!REAL)("the real streets", () => {
  it("are the tiles' own (else: node tools/build-drive-graph.mjs)", () => {
    const g = realGraph().g, ids = new Set(g.id), names = readdirSync("public/assets/real/tiles");
    let known = 0, all = 0;
    for (const n of names.filter((f, i) => f.endsWith(".bin") && i % 97 === 0)) {
      const t = townRoads(decodeTile(readFileSync(`public/assets/real/tiles/${n}`))), ends = new Map<number, number>();
      for (const r of t.roads) for (const e of [r.a!, r.b!]) ends.set(e, (ends.get(e) ?? 0) + 1);
      for (const [id, k] of ends) if (k > 2) { all++; if (ids.has(id)) known++; }
    }
    expect(all).toBeGreaterThan(100);
    expect(known / all).toBeGreaterThan(0.99);
  });

  const AT = { towers: [29.3895, 48.003], salmiya: [29.3345, 48.0765], jabriya: [29.3195, 48.0325], jahra: [29.3375, 47.675], fahaheel: [29.0825, 48.1365], airport: [29.2405, 47.971], avenues: [29.3035, 47.9365], wafra: [28.639, 47.93], khiran: [28.665, 48.385] } as const;
  it.each([["towers", "salmiya", 8, 17], ["salmiya", "towers", 8, 17], ["towers", "avenues", 11, 22], ["jabriya", "jahra", 34, 56], ["towers", "fahaheel", 34, 50], ["airport", "salmiya", 14, 30], ["towers", "wafra", 85, 130], ["fahaheel", "khiran", 50, 85]] as const)("from %s to %s", async (a, b, least, most) => {
    const r = await realRoads(), [x0, z0] = toWorld(AT[a][0], AT[a][1]), [x1, z1] = toWorld(AT[b][0], AT[b][1]), t0 = performance.now();
    const w = r.way({ x: x0, z: z0 }, { x: x1, z: z1 }, 11), ms = performance.now() - t0, km = w!.metres / 1000;
    expect(km).toBeGreaterThan(least);
    expect(km).toBeLessThan(most);
    expect(km / (w!.secs / 3600), `${km.toFixed(1)} km in ${(w!.secs / 60).toFixed(0)} min`).toBeGreaterThan(25);
    // (in the rush it takes longer)
    expect(r.way({ x: x0, z: z0 }, { x: x1, z: z1 }, 18)!.secs).toBeGreaterThan(w!.secs * 1.1);
    expect(ms).toBeLessThan(1500);
    let leap = 0;
    for (let k = 1; k < w!.cum.length; k++) leap = Math.max(leap, Math.abs(w!.cum[k]! - w!.cum[k - 1]! - Math.hypot(w!.pts[k]![0] - w!.pts[k - 1]![0], w!.pts[k]![1] - w!.pts[k - 1]![1])));
    expect(leap).toBeLessThan(0.01);
  });

  it("nearly every street can be come to from the city", async () => {
    const g = realGraph(), r = await realRoads(), [x, z] = toWorld(29.3695, 47.9785);
    let seed = 7, none = 0;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 40; k++) { const n = Math.floor(rnd() * g.g.id.length); if (!r.way({ x, z }, { x: g.g.x[n]!, z: g.g.z[n]! }, 11)) none++; }
    expect(none).toBeLessThan(5);
  });
});
