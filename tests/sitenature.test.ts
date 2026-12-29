import { LANES } from "../src/world/real/sea/lanes";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { fakeCanvas } from "./helpers/cityMap";
import { realGround } from "./helpers/realGround";
import { berthOf, Voyage } from "../src/playground/world/ferry";
import type { KitSolid } from "../src/world/kit/Kit";
import { FLAG, decodeBuildings } from "../src/world/real/blocks/decode";
import { COVER_CLASSES, decodeCover, WILD_CLASSES } from "../src/world/real/cover";
import { tileOf, toWorld } from "../src/world/real/geo";
import { RealSites } from "../src/world/real/RealSites";
import type { RealWorld } from "../src/world/real/RealWorld";
import { HOUSES, LAKE, PADDOCK } from "../src/world/real/siteFailaka";
import { allSites, footCentre, footprint, inPoly, pierOf, resolve, sitePoint, type P2, type Site } from "../src/world/real/sites";
import { trimServiceRoads } from "../src/world/real/siteStreets";
import { decodeOverview, decodeTile } from "../src/world/real/tiles";
import type { RealIndex } from "../src/world/real/types";
import { TREE_SPOTS } from "../src/world/env/treeSpots";
import { dens } from "../src/world/real/wildlife";
import { dug, islandRise, wildClass } from "../src/world/real/wildLand";

/**
 * The landmarks out of town: the Jahra Pools Reserve, Kubbar and Failaka (siteNature.ts, siteFailaka.ts,
 * wildLand.ts), built on the real ground: whole and in budget, solid where they should be, off every
 * street, the way in clear and the arrival facing the place; Failaka's empty houses; the ferry's way
 * through the harbour mouth; the right plants, and the animals' ground.
 */
const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
const SITES = allSites(decodeOverview(readFileSync(DIR + "overview.bin")).roads, index.borders);
const MINE: [string, number][] = [["reserve", 60000], ["reserve-south", 30000], ["reserve-east", 25000], ["reserve-centre", 25000], ["reserve-lodge", 25000], ["kubbar", 60000], ["ferry-failaka", 25000], ["failaka-village", 67000], ["ikaros", 45000], ["dilmun", 25000], ["tell-saad", 25000]];
const site = (id: string): Site => SITES.find(s => s.id === id)!;

interface Place { rw: RealWorld; rs: RealSites }
/** each site's lamps, x y z after x y z */
const LAMPS = new Map<string, number[]>();
const grounds = new Map<string, Promise<Place>>();
/** the real ground round a site, and that site built on it */
async function placed(id: string): Promise<{ s: Site; rw: RealWorld; solids: KitSolid[]; built: NonNullable<ReturnType<RealSites["built"]["get"]>> }> {
  const s = site(id), group = id.startsWith("reserve") ? id : id === "kubbar" || id === "failaka-village" ? id : "ruins";
  let g = grounds.get(group);
  if (!g) grounds.set(group, g = (async () => {
    const [x, z] = group === "ruins" ? toWorld(29.4303, 48.2745) : [s.x, s.z], { rw } = await realGround(x, z, false);
    return { rw, rs: new RealSites({ scene: new THREE.Scene(), world: rw, physics: null, lamps: { addGroup: (k, f) => { LAMPS.set(k, Array.from(f)); }, removeGroup: () => {} }, near: 1e9, mid: 1e9 }, SITES) };
  })());
  const { rw, rs } = await g;
  if (!rs.built.has(id)) rs.build(s);
  const built = rs.built.get(id)!;
  return { s, rw, built, solids: built.solids };
}
/** is there something solid at (x, z), within `r`, between the heights y0 and y1? */
const hits = (solids: readonly KitSolid[], x: number, z: number, r: number, y0: number, y1: number): KitSolid | undefined => solids.find(b => {
  const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw), n = Math.sin(b.yaw), u = dx * c - dz * n, v = dx * n + dz * c;
  return Math.abs(u) < b.w / 2 + r && Math.abs(v) < b.d / 2 + r && b.y0 < y1 && b.y1 > y0;
});
/** a point in the site's own frame, to say where */
const sitePointBack = (s: Site, x: number, z: number): string => { const c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = x - s.x, dz = z - s.z; return `${(dx * c - dz * n).toFixed(1)},${(dx * n + dz * c).toFixed(1)}`; };
/** the top of what's solid under (x, z) up to `y`, or the ground */
const standing = (solids: readonly KitSolid[], rw: RealWorld, x: number, z: number, y: number): number => {
  let top = rw.heightAt(x, z);
  for (const b of solids) if (b.y1 <= y && b.y1 > top && hits([b], x, z, 0, -99, 99)) top = b.y1;
  return top;
};
/** walk from a to b (the site's frame), a step at a time: where it's too high to step up, or shut */
function walk(s: Site, solids: readonly KitSolid[], rw: RealWorld, line: readonly P2[], up = 0.45): string[] {
  const out: string[] = [];
  let y: number | null = null;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!, n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25);
    for (let k = 0; k <= n; k++) {
      const u = a[0] + (b[0] - a[0]) * k / n, v = a[1] + (b[1] - a[1]) * k / n, [x, z] = sitePoint(s, u, v);
      y = standing(solids, rw, x, z, (y ?? rw.heightAt(x, z)) + up);
      if (hits(solids, x, z, 0.25, y + up + 0.02, y + 1.7)) out.push(`${u.toFixed(1)},${v.toFixed(1)}`);
    }
  }
  return out;
}

beforeAll(() => fakeCanvas());
afterAll(() => vi.unstubAllGlobals());

describe("the reserve, Kubbar and Failaka, on the real ground", () => {
  for (const [id, most] of MINE) it(`${id}: whole, in its budget, off the streets, its arrival clear`, async () => {
    const { s, rw, solids, built } = await placed(id);
    // (whole: every corner a number, a few materials, its triangles kept to)
    built.group.traverse(o => { const g = (o as THREE.Mesh).geometry; if (g) for (const [n, a] of Object.entries(g.attributes)) expect(a.array.findIndex(v => !Number.isFinite(v)), `${id}'s ${n}`).toBe(-1); });
    expect(built.triangles).toBeGreaterThan(id === "reserve-lodge" ? 1500 : 3000);
    expect(built.triangles).toBeLessThan(most);
    // (those with rubble walls, mud plaster or clear water draw those in skins of their own)
    expect(built.draws).toBeLessThanOrEqual(8);
    // an outline of its own goes the way the maker's checks and the clearing need: anticlockwise from above
    if (s.poly) { let a = 0; s.poly.forEach((p, i) => { const q = s.poly![(i + 1) % s.poly!.length]!; a += p[0] * q[1] - q[0] * p[1]; }); expect(a).toBeLessThan(0); }
    // nothing solid over a road (what's left of the service roads once they're cut back, too), but overhead
    const near = new Set<string>();
    for (const b of solids) near.add(tileOf(b.x, b.z).join("_"));
    const over: string[] = [], lamps = LAMPS.get(`site ${id}`) ?? [];
    const posts: [string, number, number][] = [...Array.from({ length: lamps.length / 3 }, (_, i) => ["lamp", lamps[i * 3]!, lamps[i * 3 + 2]!] as [string, number, number]), ...TREE_SPOTS.list.filter(t => t.owner === built.group).map(t => [t.kind, t.x, t.z] as [string, number, number])];
    for (const p of posts) near.add(tileOf(p[1], p[2]).join("_"));
    for (const k of near) {
      const f = `${DIR}tiles/${k}.bin`;
      if (!existsSync(f)) continue;
      for (const r of trimServiceRoads(decodeTile(readFileSync(f)), SITES).roads) for (let i = 0; i + 1 < r.pts.length; i++) {
        const [ax, az] = r.pts[i]!, [bx, bz] = r.pts[i + 1]!, L = Math.hypot(bx - ax, bz - az) || 1;
        const ex = (bx - ax) / L, ez = (bz - az) / L;
        // (the lamp posts and the trees: not solids of the site's own, but off the road all the same)
        for (const [what, x, z] of posts) {
          const t = (x - ax) * ex + (z - az) * ez, d = Math.abs((z - az) * ex - (x - ax) * ez);
          if (t >= 0 && t <= L && d < r.width / 2 + 0.15) over.push(`${r.cls} ${r.way}: a ${what} at ${sitePointBack(s, x, z)}`);
        }
        for (const b of solids) {
          const y = r.ys[i]!;
          if (b.y0 > y + 3.5 || b.y1 < y + 0.12) continue;
          // (how far its nearest corner or its middle comes into the carriageway, beside this stretch of it)
          let deep = -Infinity;
          for (const [u, v] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
            const c = Math.cos(b.yaw), n = Math.sin(b.yaw), px = b.x + u * b.w / 2 * c + v * b.d / 2 * n, pz = b.z - u * b.w / 2 * n + v * b.d / 2 * c, t = (px - ax) * ex + (pz - az) * ez;
            if (t >= 0 && t <= L) deep = Math.max(deep, r.width / 2 - Math.abs((pz - az) * ex - (px - ax) * ez));
          }
          if (deep > 0.1) over.push(`${r.cls} ${r.way}: ${(b.x - s.x).toFixed(1)},${(b.z - s.z).toFixed(1)} ${b.w.toFixed(1)}x${b.d.toFixed(1)} ${(b.y0 - y).toFixed(1)}-${(b.y1 - y).toFixed(1)}, ${deep.toFixed(1)} m in`);
        }
      }
    }
    expect([...new Set(over)].slice(0, 6)).toEqual([]);
    if (!s.spot) return expect(s.listed).toBe(false);
    // you arrive on dry ground, with room about you, on nobody's wall
    const [x, z] = sitePoint(s, ...s.spot), y = standing(solids, rw, x, z, rw.heightAt(x, z) + 0.5);
    expect(rw.coastAt(x, z)).toBeGreaterThan(1.5);
    expect(y).toBeGreaterThan(0.1);
    expect(hits(solids, x, z, 0.8, y + 0.3, y + 1.9)).toBeUndefined();
    // people have places there
    expect(built.hangouts.length).toBeGreaterThan(0);
    // (and nothing solid's up in the air by itself: each piece reaches the ground, the sea's bed, or another piece under it)
    // (a boat lies in the water, not on its bed)
    const afloat = solids.filter(b => { if (rw.coastAt(b.x, b.z) < 0 && b.y0 < 0.3) return false; const g = Math.min(rw.heightAt(b.x, b.z), 0.4); return b.y0 > rw.heightAt(b.x, b.z) + 0.35 && b.y0 > g + 0.35 && !solids.some(q => q !== b && q.y0 < b.y0 - 0.05 && q.y1 > b.y0 - 0.45 && Math.hypot(q.x - b.x, q.z - b.z) < (Math.hypot(q.w, q.d) + Math.hypot(b.w, b.d)) / 2 + 0.3); });
    expect(afloat.map(b => `${(b.x - s.x).toFixed(1)},${(b.z - s.z).toFixed(1)} at ${b.y0.toFixed(1)}`).slice(0, 5)).toEqual([]);
  }, 180000);

  it("each arrival looks at the thing named, near enough to know it", () => {
    for (const [id, what, far] of [["failaka-village", [-69, -126], 25], ["ikaros", [-5.6, 9.6], 24], ["dilmun", [6, -4], 45], ["ferry-failaka", [0, -9], 30], ["kubbar", [0, 0], 110]] as [string, P2, number][]) {
      const s = site(id), [x, z] = sitePoint(s, ...s.spot!), [cx, cz] = footCentre(s), [tx, tz] = sitePoint(s, ...what);
      const turn = Math.atan2(cx - x, cz - z) - Math.atan2(tx - x, tz - z);
      expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))), id).toBeLessThan(0.3);
      expect(Math.hypot(tx - x, tz - z), id).toBeLessThan(far);
    }
  });
});

describe("Kubbar", () => {
  it("is a low round rise, its shore all round it, with no step or pit", async () => {
    const { s, rw } = await placed("kubbar");
    const edge: number[] = [];
    for (let a = 0; a < 48; a++) {
      const f = a / 48 * Math.PI * 2, at = (r: number) => rw.heightAt(s.x + 10 + Math.sin(f) * r, s.z + 12 + Math.cos(f) * r);
      let last = at(0), shore = 0;
      for (let r = 4; r <= 260; r += 4) {
        const h = at(r);
        if (r < 150) { expect(h, `${a} at ${r}`).toBeGreaterThan(0.7); expect(Math.abs(h - last), `${a} at ${r}`).toBeLessThan(0.45); expect(h).toBeLessThan(4); }
        if (!shore && h < 0) shore = r;
        last = h;
      }
      expect(shore, `direction ${a}`).toBeGreaterThan(150);
      edge.push(shore);
    }
    // (some 380 m across, longer to its north-east corner; no spikes: each direction's shore near its neighbours')
    const across = edge.slice(0, 24).map((r, a) => r + edge[a + 24]!);
    expect(across.reduce((p, q) => p + q, 0) / 24).toBeGreaterThan(340);
    expect(across.reduce((p, q) => p + q, 0) / 24).toBeLessThan(440);
    edge.forEach((r, a) => expect(Math.abs(r - (edge[(a + 1) % 48]! + edge[(a + 47) % 48]!) / 2), `direction ${a}: ${edge.join(" ")}`).toBeLessThan(16));
    // (its scrub stops short of the next tile, which has no ground cover to carry it on)
    for (let z = s.z - 300; z < s.z + 300; z += 5) expect(wildClass("sand", 50004, z)).toBe("sand");
    // (and nowhere else in the country is moved)
    expect(islandRise(0, 0)).toBe(-Infinity);
    expect(islandRise(...toWorld(29.4362, 48.2812))).toBe(-Infinity);
  }, 180000);
  it("has its light tower to climb round, not through, and its boats on the water", async () => {
    const { s, rw, solids } = await placed("kubbar");
    expect(Math.max(...solids.map(b => b.y1))).toBeGreaterThan(1.5);
    // (those lie at anchor for the day: sea/lanes.ts, and none stands in the sea for good)
    const lie = LANES.filter(l => l.errand === "anchor" && Math.hypot(l.by[0]![0] - s.x, l.by[0]![1] - s.z) < 400);
    expect(lie.length).toBeGreaterThanOrEqual(6); for (const l of lie) expect(rw.coastAt(...(l.by[0] as [number, number]))).toBeLessThan(-8);
    expect(solids.filter(b => rw.coastAt(b.x, b.z) < -8 && b.w > 1)).toEqual([]);
    // (from the arrival to the tower's foot, along the track)
    expect(walk(s, solids, rw, [[-84, 36], [-47, 19], [-22, 12]])).toEqual([]);
  }, 180000);
});

describe("Failaka's heritage village", () => {
  it("is walled all round, with one way in: through the gate, which stands open", async () => {
    const { s, rw, solids } = await placed("failaka-village");
    const at = (u: number, v: number) => { const [x, z] = sitePoint(s, u, v), y = rw.heightAt(x, z); return !!hits(solids, x, z, 0.35, y + 0.5, y + 1.6); };
    const gaps: string[] = [], sides: [P2, P2][] = [[[-116, -98.5], [-115.6, 195]], [[-115.6, 195], [112.6, 198]], [[112.6, 198], [118, -197]], [[118, -197], [-114.8, -197]], [[-114.8, -197], [-116, -153.5]], [[-116, -153.5], [-69, -153.5]], [[-69, -98.5], [-116, -98.5]]];
    for (const [a, b] of sides) { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); for (let k = 1; k < n; k++) { const u = a[0] + (b[0] - a[0]) * k / n, v = a[1] + (b[1] - a[1]) * k / n; if (!at(u, v)) gaps.push(`${u.toFixed(0)},${v.toFixed(0)}`); } }
    expect(gaps).toEqual([]);
    expect(at(-69, -140)).toBe(true); expect(at(-69, -110)).toBe(true);
    // in from the car park, down the traders' lane to the houses' court and to the lake
    expect(walk(s, solids, rw, [[-86, -126], [-64, -126], [-31.4, -126], [-30.6, -142], [-26, -154.6], [4, -155.2], [18, -149]])).toEqual([]);
    expect(walk(s, solids, rw, [[-31.4, -126], [-31.6, -112], [-24, -96], [8, -92], [13, -80], [11.5, 40]])).toEqual([]);
  }, 180000);
  it("has a lane of shops from its gate to a house's front, and trees in belts along its walls", async () => {
    const { s, rw, solids, built } = await placed("failaka-village");
    // (the traders' counters down both hands of it; its end the doors under the porch)
    for (const u of [-52, -45, -38]) for (const v of [-131.6, -120.4]) { const [x, z] = sitePoint(s, u, v), y = rw.heightAt(x, z); expect(hits(solids, x, z, 0.6, y + 0.2, y + 0.9), `${u},${v}`).toBeDefined(); }
    const [dx, dz] = sitePoint(s, -26.9, -126), dy = rw.heightAt(dx, dz);
    expect(hits(solids, dx, dz, 0.4, dy + 0.5, dy + 1.6)).toBeDefined();
    const trees = TREE_SPOTS.list.filter(t => t.owner === built.group && t.kind !== "date");
    expect(trees.length).toBeGreaterThan(110);
    expect(trees.filter(t => t.h > 7).length).toBeGreaterThan(80);
    // (none in a house, on the lane, or in the lake)
    for (const t of trees) for (const [x, z, yaw, w, d] of HOUSES) { const [hx, hz] = sitePoint(s, x, z), a = s.yaw + yaw, ex = t.x - hx, ez = t.z - hz, u = ex * Math.cos(a) - ez * Math.sin(a), v = ex * Math.sin(a) + ez * Math.cos(a); expect(Math.abs(u) < w / 2 + 0.6 && Math.abs(v) < d / 2 + 0.6, sitePointBack(s, t.x, t.z)).toBe(false); }
    for (const t of trees) expect(dug(t.x, t.z)).toBe(0);
  }, 180000);
  it("digs the lake a bed to wade in, its water over it", async () => {
    const { s, rw } = await placed("failaka-village"), at = (u: number, v: number) => rw.heightAt(...sitePoint(s, u, v));
    for (const [u, v] of [[60, -40], [62, 40], [60, 140]] as const) { expect(dug(...sitePoint(s, u, v))).toBeCloseTo(0.95, 2); expect(at(u, v)).toBeLessThan(at(15, v) - 0.6); }
    expect(dug(...sitePoint(s, 10, 40))).toBe(0);
    // (and in the reserve, wading deep)
    const [x, z] = toWorld(29.364425, 47.692737);
    expect(dug(x - 90, z - 48)).toBeGreaterThan(0.1); expect(dug(x + 30, z + 30)).toBe(0);
  }, 180000);
  it("lets you into its houses' courts, and not through their walls", async () => {
    const { s, rw, solids } = await placed("failaka-village");
    const doors = [4, -5, 0, 0];
    HOUSES.forEach(([x, z, yaw, , d, r], i) => {
      const P = (u: number, v: number): P2 => [x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw)];
      expect(walk(s, solids, rw, [P(doors[i]!, d / 2 + 2.5), P(doors[i]!, 0)]), `house ${i}`).toEqual([]);
      expect(walk(s, solids, rw, [P(doors[i]! + 3.2, d / 2 + 2.5), P(doors[i]! + 3.2, d / 2 - r)]).length, `house ${i}'s wall`).toBeGreaterThan(0);
    });
  }, 180000);
  it("keeps the lake in its banks and the camels in their paddock", async () => {
    const { s, rw, solids } = await placed("failaka-village");
    for (const [ring, tall] of [[LAKE, 0.25], [PADDOCK, 0.9]] as const) ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]!, n = 12;
      for (let k = 1; k < n; k++) {
        const [x, z] = sitePoint(s, a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n), y = rw.heightAt(x, z);
        if (ring === PADDOCK && Math.hypot(a[0] + (b[0] - a[0]) * k / n + 40, a[1] + (b[1] - a[1]) * k / n + 83.4) < 5) continue;
        expect(hits(solids, x, z, 2.4, y + tall - 0.1, y + 3), `${i} ${k}`).toBeDefined();
      }
    });
    const homes = dens(SITES, rw).filter(d => d.kind === "herd");
    expect(homes.length).toBe(3);
    for (const d of homes) { let n = 0; for (let k = 0; k < 200; k++) { const a = k * 2.4, r = d.r * Math.sqrt(k / 200), x = d.x + Math.sin(a) * r, z = d.z + Math.cos(a) * r; if (d.ground.ok(x, z)) { n++; const y = rw.heightAt(x, z); expect(hits(solids, x, z, 0.2, y + 0.3, y + 1.5)).toBeUndefined(); } } expect(n).toBeGreaterThan(30); }
  }, 180000);
});

describe("Failaka's harbour and ruins", () => {
  it("lets you walk from the arrival up onto the pier and out to its end", async () => {
    const { s, rw, solids, built } = await placed("ferry-failaka");
    expect(walk(s, solids, rw, [[-1.9, 12], [1.6, 6], [1.6, -112]])).toEqual([]);
    // (the map's shore is drawn round the pier itself: beside it and past its end is the sea)
    const p = pierOf(s)!, along = (d: number): P2 => [p.x + p.dir[0] * d, p.z + p.dir[1] * d], [ex, ez] = along(p.len - 4);
    expect(rw.coastAt(...along(p.len + 45))).toBeLessThan(-20);
    for (const q of [-20, 20]) expect(rw.coastAt(...sitePoint(s, q, -100))).toBeLessThan(-8);
    expect(standing(solids, rw, ex, ez, 4)).toBeGreaterThan(1);
    expect(built.hangouts.length).toBeGreaterThan(4);
  }, 180000);
  it("walls the basin and paves its yards, with a slipway you can walk down into the water", async () => {
    const { s, rw, solids } = await placed("ferry-failaka");
    // (nothing of the ground's 2 m mesh through the pier's or the quay's sides)
    for (let v = -20; v > -118; v -= 7) for (const u of [-4.9, 0, 4.9]) expect(rw.heightAt(...sitePoint(s, u, v)), `${u},${v}`).toBeLessThan(-2);
    for (const [u, v] of [[100, 11], [25, -4], [-30, 6], [-60, 15.5]] as const) { const [x, z] = sitePoint(s, u, v); expect(standing(solids, rw, x, z, 9), `${u},${v}`).toBeGreaterThan(0.9); }
    expect(walk(s, solids, rw, [[-96, 24], [-93.2, 13.5], [-90, 1.2]])).toEqual([]);
    expect(walk(s, solids, rw, [[84, 65], [98, 24], [99, 11]])).toEqual([]);
    const [wx, wz] = sitePoint(s, -88.6, -4), foot = standing(solids, rw, wx, wz, 0.3);
    expect(foot).toBeLessThan(-0.3);
  }, 180000);
  it("lets you in at the fort's north gate and round its temple, and keeps you out at its walls", async () => {
    const { s, rw, solids } = await placed("ikaros");
    expect(walk(s, solids, rw, [[0.6, -60], [0.4, -50], [-0.6, -34], [-1.2, -26], [-4.4, -20.5], [-3.4, -8], [1.5, 0], [3, 5]])).toEqual([]);
    for (const [u, v] of [[-20, -39.1], [15, -37.4], [-31, -20], [28.2, -8], [32.3, -8], [-20, 37.5]] as const) { const [x, z] = sitePoint(s, u, v), y = rw.heightAt(x, z); expect(hits(solids, x, z, 0.3, y + 0.3, y + 0.8), `${u},${v}`).toBeDefined(); }
    // nothing left of it over a man's chest but the towers' corners; the temple's walls to his knee
    const low = (u: number, v: number, r: number) => solids.filter(b => { const [x, z] = sitePoint(s, u, v); return Math.hypot(b.x - x, b.z - z) < r && b.w > 0.5; }).map(b => b.y1 - rw.heightAt(b.x, b.z));
    expect(Math.max(...low(0, 0, 60))).toBeLessThan(1.8);
    expect(Math.max(...low(-6.6, 9.6, 5))).toBeLessThan(1.3);
    // (the small rooms packed inside: as many walls as the satellite picture shows)
    expect(solids.length).toBeGreaterThan(260);
    // the temple's step up, its columns
    const [tx, tz] = sitePoint(s, -5.6, 9.6);
    expect(standing(solids, rw, tx, tz, rw.heightAt(tx, tz) + 1)).toBeGreaterThan(rw.heightAt(tx, tz) + 0.3);
  }, 180000);
  it("takes the ferry in and out by the harbour's mouth, clear of its breakwaters", async () => {
    const { rw } = await placed("ferry-failaka"), a = pierOf(site("ferry-salmiya"))!, b = pierOf(site("ferry-failaka"))!;
    expect(b.out!.length).toBeGreaterThan(3);
    expect(a.out).toBeUndefined();
    for (const [from, to] of [[a, b], [b, a]] as const) {
      const v = new Voyage(from, to, 1), hit: string[] = [];
      let last = { ...v.at(0) }, seen = 0;
      for (let t = 0; t <= v.duration; t += 0.5) {
        const p = v.at(t), off = Math.hypot(p.x - b.x, p.z - b.z);
        expect(Math.hypot(p.x - last.x, p.z - last.z)).toBeLessThan(12.1);
        last = { ...p };
        // (the water's edge is known round the harbour: the breakwaters are land there)
        if (off > 480) continue;
        seen++;
        if (rw.coastAt(p.x, p.z) > -7) hit.push(`${t}s ${p.x.toFixed(0)},${p.z.toFixed(0)}: ${rw.coastAt(p.x, p.z).toFixed(0)}`);
      }
      expect(seen).toBeGreaterThan(20);
      expect(hit.slice(0, 5), `${from.name} to ${to.name}`).toEqual([]);
      const end = v.at(v.duration), B = berthOf(to);
      expect(Math.hypot(end.x - B.x, end.z - B.z)).toBeLessThan(0.02);
    }
  }, 180000);
});

describe("Failaka's houses", () => {
  const tiles = [[28, -8], [29, -8], [28, -7], [29, -7], [30, -8]].filter(([i, j]) => existsSync(`${DIR}buildings/${i}_${j}.bin`));
  it("are mostly empty and low, the map's own mosques and stores kept", () => {
    let empty = 0, homes = 0, kept = 0;
    for (const [i, j] of tiles) for (const b of decodeBuildings(readFileSync(`${DIR}buildings/${i}_${j}.bin`)).buildings) {
      if (b.kind === "villa") { homes++; if (b.flags & FLAG.EMPTY) empty++; expect(b.levels).toBeLessThanOrEqual(2); }
      if (b.flags & FLAG.EMPTY) { expect(["villa", "diwaniya"]).toContain(b.kind); expect(b.flags & (FLAG.SHOPS | FLAG.CARPORT | FLAG.SITE)).toBe(0); }
      if (b.kind === "mosque") kept++;
      // (the gaps' little parks are bare ground now, each with its lot for an outline)
      if (b.kind !== "park") expect(b.ring.length).toBeGreaterThanOrEqual(3); else expect(b.flags & FLAG.REAL).not.toBe(0);
    }
    expect(homes).toBeGreaterThan(150);
    expect(empty / homes).toBeGreaterThan(0.8);
    expect(empty / homes).toBeLessThan(0.97);
    expect(kept).toBeGreaterThan(0);
  });
  it("nowhere else", () => {
    for (const k of ["0_0", "3_4", "-28_1", "5_5"]) { const f = `${DIR}buildings/${k}.bin`; if (existsSync(f)) expect(decodeBuildings(readFileSync(f)).buildings.some(b => b.flags & FLAG.EMPTY), k).toBe(false); }
  });
});

describe("the wild ground's cover", () => {
  it("has no woods or fields at the Jahra pools: reeds round the water, salt scrub beyond", async () => {
    const [x, z] = toWorld(29.3632, 47.6959), [i, j] = tileOf(x, z), names = [...COVER_CLASSES, ...WILD_CLASSES] as string[], n: Record<string, number> = {};
    const t = await decodeCover(readFileSync(`${DIR}cover/${i}_${j}.bin`));
    for (const c of t.cls) n[names[c]!] = (n[names[c]!] ?? 0) + 1;
    expect(n["trees"] ?? 0).toBe(0);
    expect(n["crop"] ?? 0).toBe(0);
    expect(n["marsh"]!).toBeGreaterThan(300);
  });
  it("keeps the outlines of what's built clear of each other", () => {
    const feet = MINE.filter(([id]) => !site(id).overlay).map(([id]) => [id, footprint(resolve(SITES.find(s => s.id === id)!))] as const);
    for (const [a, p] of feet) for (const [b, q] of feet) if (a < b) expect(p.some(([x, z]) => inPoly(x, z, q)) || q.some(([x, z]) => inPoly(x, z, p)), `${a} and ${b}`).toBe(false);
  });
});
