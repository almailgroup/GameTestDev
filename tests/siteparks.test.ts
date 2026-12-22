import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "three";
import { decodeOverview, decodeTile, TerrainGrid } from "../src/world/real/tiles";
import { tileOf } from "../src/world/real/geo";
import type { RealIndex, RealTile, TileRoad } from "../src/world/real/types";
import { allSites, footCentre, footprint, inPoly, sitePoint, type P2, type Site } from "../src/world/real/sites";
import { P2_EDGE, P2_TRACK } from "../src/world/real/siteParksData";
import { PARK_SITES } from "../src/world/real/sitesParks";
import { RealSites } from "../src/world/real/RealSites";
import { trimServiceRoads } from "../src/world/real/siteStreets";
import { TREE_SPOTS } from "../src/world/env/treeSpots";
import { Kit, type KitSolid } from "../src/world/kit/Kit";
import type { Hangout } from "../src/world/kuwait/metro/hangouts";
import { bench, table } from "../src/world/real/parkProps";
import type { Task } from "../src/playground/crowd/CityLife";
import { street } from "./helpers/puppets";

/**
 * The parks and gathering places (sitesParks.ts and its builders): Boulevard Park and its shopping
 * building, Murouj, Al Shaheed Park's second phase on its three plots, the Al-Qurain Martyrs and
 * Tareq Rajab museums. Each where it is, whole, off every street; what's solid solid, what's open
 * open; the ground, steps, bridges and decks walked from where you arrive.
 */
const DIR = "public/assets/real/";
const index = JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex;
const terrain = TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin"));
const SITES = allSites(decodeOverview(readFileSync(DIR + "overview.bin")).roads, index.borders);
const IDS = PARK_SITES.map(s => s.id), PARKS = IDS.map(id => SITES.find(s => s.id === id)!);
const heightAt = (x: number, z: number) => terrain.heightAt(x, z);

const tiles = new Map<string, RealTile | null>();
const tile = (k: string) => { if (!tiles.has(k)) { const f = `${DIR}tiles/${k}.bin`; tiles.set(k, existsSync(f) ? decodeTile(readFileSync(f)) : null); } return tiles.get(k)!; };
const tilesOf = (s: Site, grow = 30) => { const out = new Set<string>(); for (const [x, z] of footprint(s, grow)) for (const [a, b] of [[0, 0], [grow, 0], [0, grow], [-grow, 0], [0, -grow]] as const) out.add(tileOf(x + a, z + b).join("_")); return [...out]; };
const segDist = (x: number, z: number, a: readonly number[], b: readonly number[]) => { const ex = b[0]! - a[0]!, ez = b[1]! - a[1]!, t = Math.max(0, Math.min(1, ((x - a[0]!) * ex + (z - a[1]!) * ez) / (ex * ex + ez * ez || 1))); return Math.hypot(x - a[0]! - ex * t, z - a[1]! - ez * t); };
const edgeDist = (x: number, z: number, r: readonly P2[]) => { let d = Infinity; for (let i = 0; i < r.length; i++) d = Math.min(d, segDist(x, z, r[i]!, r[(i + 1) % r.length]!)); return inPoly(x, z, r) ? -d : d; };
const world = { heightAt, coastAt: () => 1000, groundDetail: () => 2 as const };

interface Made { s: Site; b: NonNullable<ReturnType<RealSites["built"]["get"]>>; trees: { x: number; z: number }[]; own: (x: number, z: number) => P2 }
const made = new Map<string, Made>();
let rs: RealSites;
beforeAll(() => {
  // (how wide a line of a sign comes out: a bold capital is about 0.7 of its letters' size, a small one or a figure 0.58, an Arabic letter 0.55, a space 0.3)
  let px = 10;
  const wide = (t: string) => [...t].reduce((w, c) => w + (c === " " ? 0.3 : /[A-Z&]/.test(c) ? 0.7 : /[\u0600-\u06ff]/.test(c) ? 0.55 : 0.58), 0) * px;
  const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : (t?: string) => ({ width: k === "measureText" ? wide(t!) : 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 })), set: (_t, k, v) => { if (k === "font") px = +(/(\d+(?:\.\d+)?)px/.exec(v as string)?.[1] ?? 10); return true; } });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
  rs = new RealSites({ scene: new THREE.Scene(), world, physics: null, lamps: null, near: 1e9, mid: 1e9 }, PARKS);
  for (const s of PARKS) { rs.build(s); const b = rs.built.get(s.id)!; made.set(s.id, { s, b, trees: TREE_SPOTS.list.filter(t => t.owner === b.group).map(t => ({ x: t.x, z: t.z })), own: (x, z) => [x - s.x, z - s.z] }); }
}, 240000);
afterAll(() => { rs.disposeAll(); vi.unstubAllGlobals(); });

/** is (x, z) in a solid (grown by `r`)? */
const inSolid = (o: KitSolid, x: number, z: number, r = 0) => { const c = Math.cos(o.yaw), s = Math.sin(o.yaw), dx = x - o.x, dz = z - o.z; return Math.abs(dx * c - dz * s) < o.w / 2 + r && Math.abs(dx * s + dz * c) < o.d / 2 + r; };
/** the made ground's floors by the metre, so one can be stood on */
class Ground {
  private readonly cells = new Map<string, number[]>();
  constructor(private readonly m: Made) {
    const f = m.b.floor;
    for (let i = 0; i < f.length; i += 9) { const x0 = Math.min(f[i]!, f[i + 3]!, f[i + 6]!), x1 = Math.max(f[i]!, f[i + 3]!, f[i + 6]!), z0 = Math.min(f[i + 2]!, f[i + 5]!, f[i + 8]!), z1 = Math.max(f[i + 2]!, f[i + 5]!, f[i + 8]!); for (let a = Math.floor(x0 / 4); a <= Math.floor(x1 / 4); a++) for (let b = Math.floor(z0 / 4); b <= Math.floor(z1 / 4); b++) { const k = `${a},${b}`; let c = this.cells.get(k); if (!c) this.cells.set(k, c = []); c.push(i); } }
  }
  /** every height something can be stood on at (x, z) */
  tops(x: number, z: number): number[] {
    const f = this.m.b.floor, out = [heightAt(x, z)];
    for (const i of this.cells.get(`${Math.floor(x / 4)},${Math.floor(z / 4)}`) ?? []) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = [f[i]!, f[i + 1]!, f[i + 2]!, f[i + 3]!, f[i + 4]!, f[i + 5]!, f[i + 6]!, f[i + 7]!, f[i + 8]!], d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) out.push(u * ay + v * by + (1 - u - v) * cy);
    }
    for (const o of this.m.b.solids) if (inSolid(o, x, z)) out.push(o.y1);
    return out;
  }
  /** walk a line of the site's own metres from the ground at its start: null, or where (and why) it stops */
  walk(line: readonly P2[]): string | null {
    const { s, b } = this.m;
    let y = Math.max(...this.tops(s.x + line[0]![0], s.z + line[0]![1]).filter(t => t < heightAt(s.x + line[0]![0], s.z + line[0]![1]) + 1.2));
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, az] = line[i]!, [bx, bz] = line[i + 1]!, n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.12);
      for (let j = 0; j <= n; j++) {
        const u = ax + (bx - ax) * j / n, v = az + (bz - az) * j / n, x = s.x + u, z = s.z + v, up = this.tops(x, z).filter(t => t <= y + 0.36);
        const next = Math.max(...up);
        if (next < y - 0.75) return `a drop of ${(y - next).toFixed(2)} at ${u.toFixed(1)}, ${v.toFixed(1)}`;
        y = next;
        const hit = b.solids.find(o => o.y1 > y + 0.37 && o.y0 < y + 1.7 && inSolid(o, x, z, 0.28));
        if (hit) return `something solid (${hit.w.toFixed(1)} × ${hit.d.toFixed(1)}, ${(hit.y0 - y).toFixed(1)} … ${(hit.y1 - y).toFixed(1)}) at ${u.toFixed(1)}, ${v.toFixed(1)}`;
      }
    }
    return null;
  }
}
const at = (id: string) => made.get(id)!;
/** what's solid at a point of the site's own metres, `h` over its ground there */
const solidAt = (id: string, u: number, v: number, h = 1.2) => { const m = at(id), x = m.s.x + u, z = m.s.z + v, y = heightAt(x, z) + h; return m.b.solids.some(o => o.y0 < y && o.y1 > y && inSolid(o, x, z)); };

describe("the parks' and museums' ground", () => {
  it("is where the real places are, on outlines that don't cross themselves", () => {
    const REAL: [string, number, number][] = [
      ["boulevard", 29.33188, 48.07372], ["boulevardmall", 29.3294, 48.0772], ["murouj", 29.25957, 48.02192], ["shaheed2", 29.3648, 47.9895], ["qurain", 29.19708, 48.07074], ["tareq", 29.31696, 48.04723],
    ];
    for (const [id, lat, lon] of REAL) { const s = SITES.find(q => q.id === id)!, x = (lon - 47.9758) * 97078.75140714366, z = -(lat - 29.3727) * 110600; expect(edgeDist(x, z, footprint(s)), id).toBeLessThan(35); }
    for (const s of PARKS) {
      const r = footprint(s), n = r.length, side = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; const [a, b, c, d] = [r[i]!, r[(i + 1) % n]!, r[j]!, r[(j + 1) % n]!]; expect(side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0, `${s.id}: sides ${i} and ${j} cross`).toBe(false); }
    }
    // (no two of them on the same ground)
    for (const a of PARKS) for (const b of PARKS) if (a !== b) for (const [x, z] of footprint(a)) expect(edgeDist(x, z, footprint(b)), `${a.id} on ${b.id}`).toBeGreaterThan(-0.5);
  });

  it("has every shape whole, within its budget", () => {
    const BIG = new Set(["boulevard", "shaheed2", "murouj", "golf"]);
    for (const { s, b } of made.values()) {
      b.group.traverse(o => { const g = (o as THREE.Mesh).geometry; if (g) for (const [n, a] of Object.entries(g.attributes)) expect(a.array.findIndex(v => !Number.isFinite(v)), `${s.id}'s ${n}`).toBe(-1); });
      expect(b.floor.every(Number.isFinite), s.id).toBe(true);
      expect(b.triangles, s.id).toBeLessThan(s.id === "boulevard" ? 75000 : BIG.has(s.id) ? 66000 : 25000);
      // (the racecourse is a kilometre long: most of its pieces are out of sight at once)
      expect(b.draws, s.id).toBeLessThan(s.id === "golf" ? 80 : 60);
      expect(b.triangles, s.id).toBeGreaterThan(1000);
      expect(b.lamps, s.id).toBeGreaterThan(0);
      expect(b.hangouts.length, s.id).toBeGreaterThan(0);
    }
  });

  it("has no sign whose words are wider than the sign", () => {
    // (Al-Qurain's name on its street board once lost both its ends)
    expect(Kit.signRoom().tight).toEqual([]);
  });

  it("keeps everything drawn and solid off every street", () => {
    for (const { s, b } of made.values()) {
      const roads: TileRoad[] = [...new Set(tilesOf(s))].flatMap(k => tile(k) ? trimServiceRoads(tile(k)!, SITES).roads : []);
      const near = (x: number, z: number, by: number) => roads.find(r => { for (let i = 0; i + 1 < r.pts.length; i++) if (segDist(x, z, r.pts[i]!, r.pts[i + 1]!) < r.width / 2 + by) return true; return false; });
      const hits: string[] = [], seen = new Set<string>();
      const look = (x: number, z: number, what: string, by = 0) => { const k = `${Math.round(x)},${Math.round(z)}`; if (seen.has(k)) return; seen.add(k); if (edgeDist(x, z, footprint(s)) < -12) return; const r = near(x, z, by); if (r) hits.push(`${what} at ${(x - s.x).toFixed(1)}, ${(z - s.z).toFixed(1)} on ${r.name ?? r.cls}`); };
      // (a covered bridge high over the lane is where it should be: a lorry passes under it)
      for (const o of b.solids) if (o.y0 < heightAt(o.x, o.z) + 5) for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]] as const) { const c = Math.cos(o.yaw), q = Math.sin(o.yaw), u = i * o.w / 2, v = j * o.d / 2; look(o.x + u * c + v * q, o.z - u * q + v * c, "a solid"); }
      b.group.updateMatrixWorld(true);
      const p = new THREE.Vector3();
      b.group.traverse(o => { const g = (o as THREE.Mesh).geometry; if (!g) return; const a = g.getAttribute("position"); for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld); look(p.x, p.z, "a corner"); } });
      expect(hits.slice(0, 5), s.id).toEqual([]);
    }
  });

  it("has no service road running into it, or cut off short at its edge", () => {
    for (const k of new Set(PARKS.flatMap(s => tilesOf(s)))) {
      const raw = tile(k);
      if (!raw) continue;
      const len = (r: TileRoad) => { let d = 0; for (let i = 0; i + 1 < r.pts.length; i++) d += Math.hypot(r.pts[i + 1]![0] - r.pts[i]![0], r.pts[i + 1]![1] - r.pts[i]![1]); return d; }, total = (t: RealTile) => t.roads.filter(r => r.cls === "service").reduce((d, r) => d + len(r), 0);
      // (the racecourse is on the map as four service roads, its track's edges: those go, and are looked at below)
      const cut = total(raw) - total(trimServiceRoads(raw, PARKS.filter(s => s.id !== "golf")));
      expect(cut, `${k}: metres of service road cut`).toBeLessThan(12);
    }
    // no piece of a road left by itself round the racecourse, both ends cut
    const golf = SITES.find(s => s.id === "golf")!;
    for (const k of tilesOf(golf)) {
      const raw = tile(k);
      if (!raw) continue;
      const t = trimServiceRoads(raw, SITES), ids = new Set(raw.nodes.map(n => n.id));
      for (const r of t.roads) expect(ids.has(r.a) || ids.has(r.b), `${r.way} at ${r.pts[0]!.map(Math.round).join()}`).toBe(true);
    }
  });

  it("puts its people and its trees where there's room for them", () => {
    for (const { s, b, trees } of made.values()) {
      const r = footprint(s), roads = [...new Set(tilesOf(s))].flatMap(k => tile(k) ? trimServiceRoads(tile(k)!, SITES).roads : []);
      for (const h of b.hangouts) {
        // (on its ground, or on the pavement by its doors; never in a street)
        const what = `${s.id}: ${h.kind} at ${(h.x - s.x).toFixed(1)}, ${(h.z - s.z).toFixed(1)}`;
        expect(edgeDist(h.x, h.z, r), what).toBeLessThan(9);
        for (const q of roads) for (let i = 0; i + 1 < q.pts.length; i++) expect(segDist(h.x, h.z, q.pts[i]!, q.pts[i + 1]!), `${what}, on ${q.name ?? q.cls}`).toBeGreaterThan(q.width / 2);
        if (h.kind === "sit" || h.kind === "stroll") continue;
        const hit = b.solids.find(o => o.y1 > h.y + 0.5 && o.y0 < h.y + 1.6 && inSolid(o, h.x, h.z, 0.15));
        expect(hit && `${s.id}: ${h.kind} at ${(h.x - s.x).toFixed(1)}, ${(h.z - s.z).toFixed(1)} in a solid ${hit.w.toFixed(1)} × ${hit.d.toFixed(1)}`, s.id).toBeUndefined();
      }
      for (const t of trees) {
        // (Murouj's car park is beside its outline, round the map's own aisles: its trees stand clear of those)
        const out = edgeDist(t.x, t.z, r), at = `${s.id}: a tree at ${(t.x - s.x).toFixed(1)}, ${(t.z - s.z).toFixed(1)}`;
        if (s.id === "murouj" && out > 0) expect(roads.some(q => q.pts.some((a, i) => i > 0 && segDist(t.x, t.z, q.pts[i - 1]!, a) < q.width / 2 + 1)), at).toBe(false); else expect(out, at).toBeLessThan(0);
        const hit = b.solids.find(o => Math.max(o.w, o.d) > 1.2 && o.y1 > heightAt(t.x, t.z) + 1.2 && inSolid(o, t.x, t.z));
        expect(hit && `${s.id}: a tree at ${(t.x - s.x).toFixed(1)}, ${(t.z - s.z).toFixed(1)} in a solid ${hit.w.toFixed(1)} × ${hit.d.toFixed(1)}`, s.id).toBeUndefined();
      }
    }
  });

  it("sits people on its benches and café chairs, not on the paving in front of them", () => {
    // (the parks' own benches and tables, on paving laid 0.4 m over the bare ground, as by Boulevard's lake)
    const PAVED = 0.4, solids: KitSolid[] = [], life = { hangouts: [] as Hangout[], lamps: [], kerbs: [] } as unknown as Parameters<typeof bench>[1];
    const k = new Kit("seats", o => { solids.push(o); });
    for (let i = 0; i < 6; i++) k.place(i * 6 - 15, PAVED, 8, i * 0.7, () => bench(k, life));
    for (let i = 0; i < 6; i++) k.place(i * 6 - 15, PAVED, 16, i * 0.9, () => table(k, life, 4, "#444"));
    const up = new THREE.Vector3(0, 1, 0);
    const top = (x: number, z: number, y: number) => Math.max(PAVED, ...solids.filter(s => s.y1 <= y && inSolid(s, x, z)).map(s => s.y1));
    const s = street(14, { known: () => true, ground: (x, z, y, down) => { const f = top(x, z, y); return y >= f && y - down <= f ? { y: f, normal: up } : null; } }, 5);
    for (const w of s.crowd.people) w.c.clipLength = () => 3;
    s.life.add([], life.hangouts);
    const sat = new Set<Hangout>();
    for (let t = 0; t < 90; t += 0.05) {
      s.step(0.05, 18);
      for (const w of s.crowd.people) {
        const k2 = w.task as Task | undefined, h = k2?.at?.h, p = w.c.root.position;
        // (down on it: they've a moment to ease back onto it first)
        if (w.away || !w.seat || !k2?.seated || !h || Math.hypot(k2.seated[0] - p.x, k2.seated[1] - p.z) > 0.02) continue;
        sat.add(h);
        // (the clip's hips are 0.16 m behind its origin)
        const f = 0.16 * w.c.scale, x = p.x - Math.sin(h.heading) * f, z = p.z - Math.cos(h.heading) * f;
        expect(Math.hypot(x - h.x, z - h.z), `hips by the seat at ${h.x.toFixed(1)}, ${h.z.toFixed(1)}`).toBeLessThan(0.15);
        expect(Math.abs(p.y - PAVED), "feet on the paving").toBeLessThan(0.03);
      }
    }
    expect([...sat].filter(h => h.z < 12).length, "benches sat on").toBeGreaterThan(2);
    expect([...sat].filter(h => h.z > 12).length, "chairs sat on").toBeGreaterThan(1);
  });

  it("has Al Shaheed Park's red track in one piece, all the way round", () => {
    // (what's too near the plot's edge isn't drawn: a bend over it once left a gap, and a loose end)
    const ends = new Map<string, number>();
    for (const l of P2_TRACK) {
      const p: P2[] = Array.from({ length: l.length / 2 }, (_, i) => [l[2 * i]!, l[2 * i + 1]!]);
      for (const q of [p[0]!, p[p.length - 1]!]) ends.set(q.join(), (ends.get(q.join()) ?? 0) + 1);
      for (let i = 0; i + 1 < p.length; i++) for (let t = 0; t <= 1; t += 0.05) { const x = p[i]![0] + (p[i + 1]![0] - p[i]![0]) * t, z = p[i]![1] + (p[i + 1]![1] - p[i]![1]) * t; expect(edgeDist(x, z, P2_EDGE), `at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(-2.1); }
    }
    expect([...ends].filter(([, n]) => n !== 2)).toEqual([]);
  });

  it("shows its water: no lawn or paving lies over it", () => {
    for (const id of ["boulevard", "murouj", "shaheed2", "shaheed2west", "golf"]) {
      const { b } = made.get(id)!, wet: number[][] = [], dry = new Map<string, number[][]>(), green = new Set<number[]>();
      b.group.traverse(o => {
        const g = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry : null, fx = g?.getAttribute("aFx"), p = g?.getAttribute("position"), ix = g?.getIndex();
        if (!fx || !p || !ix) return;
        for (let i = 0; i < ix.count; i += 3) {
          const q = [0, 1, 2].map(j => ix.getX(i + j)), t = q.flatMap(j => [p.getX(j), p.getY(j), p.getZ(j)]), area = Math.abs((t[3]! - t[0]!) * (t[8]! - t[2]!) - (t[5]! - t[2]!) * (t[6]! - t[0]!)) / 2;
          if (area < 0.05) continue;
          // (still water: level, and shining as only `sheet` makes it)
          if (q.every(j => Math.abs(fx.getY(j) - 0.9) < 0.004) && Math.max(t[1]!, t[4]!, t[7]!) - Math.min(t[1]!, t[4]!, t[7]!) < 1e-3 && area > 1) { wet.push(t); continue; }
          for (let x = Math.floor(Math.min(t[0]!, t[3]!, t[6]!) / 8); x <= Math.max(t[0]!, t[3]!, t[6]!) / 8; x++) for (let z = Math.floor(Math.min(t[2]!, t[5]!, t[8]!) / 8); z <= Math.max(t[2]!, t[5]!, t[8]!) / 8; z++) { const k = `${x},${z}`; let c = dry.get(k); if (!c) dry.set(k, c = []); c.push(t); }
          if (/lod\dg$/.test(o.name) && Math.round(fx.getY(q[0]!) * 8) === 1) green.add(t);
        }
      });
      expect(wet.length, id).toBeGreaterThan(5);
      let over = 0;
      const lawn: string[] = [];
      // (its middle, and out towards its corners)
      for (const w of wet) for (const [e, f] of [[1 / 3, 1 / 3], [0.7, 0.15], [0.15, 0.7], [0.15, 0.15]] as const) {
        const m = 1 - e - f, x = w[0]! * e + w[3]! * f + w[6]! * m, z = w[2]! * e + w[5]! * f + w[8]! * m;
        const on = (dry.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`) ?? []).filter(t => {
          const d = (t[5]! - t[8]!) * (t[0]! - t[6]!) + (t[6]! - t[3]!) * (t[2]! - t[8]!);
          if (Math.abs(d) < 1e-9) return false;
          const u = ((t[5]! - t[8]!) * (x - t[6]!) + (t[6]! - t[3]!) * (z - t[8]!)) / d, v = ((t[8]! - t[2]!) * (x - t[6]!) + (t[0]! - t[6]!) * (z - t[8]!)) / d;
          const y = u * t[1]! + v * t[4]! + (1 - u - v) * t[7]! - w[1]!;
          return u >= 0 && v >= 0 && u + v <= 1 && y > 0 && y < 0.7;
        });
        if (e === 1 / 3 && on.length) over++;
        if (on.some(t => green.has(t))) lawn.push(`${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
      // (what may stand over it: a jetty, a dock, an island's floor, the fountains' foam. Never a lawn: one lay across Boulevard's west pond)
      // (a sliver at a pond's sharp corner is under its kerb)
      expect(lawn.length, `${id}: a lawn over its water at ${lawn.slice(0, 6).join(" | ")}`).toBeLessThan(5);
      expect(over / wet.length, `${id}: ${over} of ${wet.length} of its water's faces are under something`).toBeLessThan(0.08);
    }
  });

  it("has no grass coming up through its paths", () => {
    // (Murouj's lawn and the racecourse's fairways are laid over their ground on purpose)
    for (const id of ["boulevard", "shaheed2", "shaheed2gate", "shaheed2west"]) {
      const { b } = made.get(id)!, grass = new Map<string, number[][]>(), ways: number[][] = [];
      b.group.traverse(o => {
        const g = (o as THREE.Mesh).isMesh && /lod\dg$/.test(o.name) ? (o as THREE.Mesh).geometry : null;
        if (!g) return;
        const p = g.getAttribute("position"), fx = g.getAttribute("aFx"), ix = g.getIndex()!;
        for (let i = 0; i < ix.count; i += 3) {
          const t = [0, 1, 2].flatMap(j => { const v = ix.getX(i + j); return [p.getX(v), p.getY(v), p.getZ(v)]; }), up = (t[5]! - t[2]!) * (t[6]! - t[0]!) - (t[3]! - t[0]!) * (t[8]! - t[2]!);
          if (up < 0.6) continue;
          // (grass is the first of the grains)
          if (Math.round(fx.getY(ix.getX(i)) * 8) !== 1) { if (up > 1) ways.push(t); continue; }
          for (let x = Math.floor(Math.min(t[0]!, t[3]!, t[6]!) / 8); x <= Math.max(t[0]!, t[3]!, t[6]!) / 8; x++) for (let z = Math.floor(Math.min(t[2]!, t[5]!, t[8]!) / 8); z <= Math.max(t[2]!, t[5]!, t[8]!) / 8; z++) { const k = `${x},${z}`; let c = grass.get(k); if (!c) grass.set(k, c = []); c.push(t); }
        }
      });
      expect(ways.length, id).toBeGreaterThan(50);
      let through = 0, at = "";
      for (const t of ways) for (const [u, v] of [[0.34, 0.33], [0.1, 0.1], [0.8, 0.1], [0.1, 0.8], [0.45, 0.45], [0.1, 0.45], [0.45, 0.1]] as const) {
        const w = 1 - u - v, x = u * t[0]! + v * t[3]! + w * t[6]!, y = u * t[1]! + v * t[4]! + w * t[7]!, z = u * t[2]! + v * t[5]! + w * t[8]!;
        for (const g of grass.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`) ?? []) {
          const d = (g[5]! - g[8]!) * (g[0]! - g[6]!) + (g[6]! - g[3]!) * (g[2]! - g[8]!);
          if (Math.abs(d) < 1e-9) continue;
          const a = ((g[5]! - g[8]!) * (x - g[6]!) + (g[6]! - g[3]!) * (z - g[8]!)) / d, e = ((g[8]! - g[2]!) * (x - g[6]!) + (g[0]! - g[6]!) * (z - g[8]!)) / d, up = a * g[1]! + e * g[4]! + (1 - a - e) * g[7]! - y;
          if (a >= 0 && e >= 0 && a + e <= 1 && up > 0.005 && up < 0.6) { through++; at = `${x.toFixed(0)}, ${z.toFixed(0)} by ${up.toFixed(2)} m`; break; }
        }
      }
      expect(through, `${id}: grass through a path, last at ${at}`).toBe(0);
    }
  });

  it("knows where every plain tree and prop stands, so it's put away where its model is drawn", () => {
    // (the shader hides a tree's corners by how far its foot is: see hideNearTrees)
    let corners = 0;
    for (const { s, b, trees } of made.values()) {
      const feet = new Set(trees.map(t => `${Math.round((t.x - s.x) * 4)},${Math.round((t.z - s.z) * 4)}`)), near = (x: number, z: number) => [-1, 0, 1].some(i => [-1, 0, 1].some(j => feet.has(`${Math.round(x * 4) + i},${Math.round(z * 4) + j}`)));
      b.group.traverse(o => {
        const g = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry : null, t = g?.getAttribute("aTree"), p = g?.getAttribute("position");
        if (!t || !p) return;
        for (let i = 0; i < t.count; i++) {
          if (t.getW(i) > 0.5) continue;
          corners++;
          const x: number = p.getX(i) + t.getX(i) / 256, z: number = p.getZ(i) + t.getZ(i) / 256;
          if (!near(x, z)) expect.fail(`${s.id}: ${o.name}: a tree's corner at ${p.getX(i).toFixed(1)}, ${p.getZ(i).toFixed(1)} says its foot is at ${x.toFixed(1)}, ${z.toFixed(1)}`);
        }
      });
    }
    expect(corners).toBeGreaterThan(1000);
  });

  it("lays no two floors in one plane (they'd flicker)", () => {
    for (const { s, b } of made.values()) {
      b.group.updateMatrixWorld(true);
      // each upward face over a grid of points set off the round metres; at each, the heights, colours and tilts found (two of one colour don't show; two that cross at an angle aren't in one plane)
      const G = 1.37, O = 0.313, found = new Map<string, [number, number[], number, number][]>(), clash: string[] = [], p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
      b.group.traverse(o => {
        const g = (o as THREE.Mesh).geometry;
        if (!g) return;
        // (the shared trees and props in it are as they come)
        const tree = g.getAttribute("aTree"), a = g.getAttribute("position"), col = g.getAttribute("color"), ix = g.getIndex()!;
        for (let i = 0; i < ix.count; i += 3) {
          if (tree && (tree.getW(ix.getX(i)) < 0.5 || tree.getW(ix.getX(i)) > 1.5)) continue;
          for (let j = 0; j < 3; j++) p[j]!.fromBufferAttribute(a, ix.getX(i + j)).applyMatrix4(o.matrixWorld);
          const [A, B, C] = p, d = (B.z - C.z) * (A.x - C.x) + (C.x - B.x) * (A.z - C.z);
          // (facing up: anticlockwise from above; steep ones aren't floors)
          const nx = (B.y - A.y) * (C.z - A.z) - (B.z - A.z) * (C.y - A.y), ny = (B.z - A.z) * (C.x - A.x) - (B.x - A.x) * (C.z - A.z), nz = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
          if (ny <= 0 || ny < 0.7 * Math.hypot(nx, ny, nz) || Math.abs(d) < 1e-6) continue;
          const at = (n: number) => [0, 1, 2].map(j => col.getComponent(ix.getX(i + n), j)), [ca, cb, cc] = [at(0), at(1), at(2)];
          const [x0, x1, z0, z1] = [Math.min(A.x, B.x, C.x), Math.max(A.x, B.x, C.x), Math.min(A.z, B.z, C.z), Math.max(A.z, B.z, C.z)];
          for (let gx = Math.ceil((x0 - O) / G); gx * G + O < x1; gx++) for (let gz = Math.ceil((z0 - O) / G); gz * G + O < z1; gz++) {
            const x = gx * G + O, z = gz * G + O, u = ((B.z - C.z) * (x - C.x) + (C.x - B.x) * (z - C.z)) / d, v = ((C.z - A.z) * (x - C.x) + (A.x - C.x) * (z - C.z)) / d;
            if (u < 1e-4 || v < 1e-4 || u + v > 1 - 1e-4) continue;
            const y = u * A.y + v * B.y + (1 - u - v) * C.y, hue = ca.map((q, j) => q * u + cb[j]! * v + cc[j]! * (1 - u - v)), k = `${gx},${gz}`, l = found.get(k) ?? [];
            for (const [h, q, a1, a2] of l) if (Math.abs(h - y) < 0.0025 && q.some((e, j) => Math.abs(e - hue[j]!) > 0.02) && Math.hypot(a1 - nx / ny, a2 - nz / ny) < 0.06) clash.push(`${(x - s.x).toFixed(1)}, ${(z - s.z).toFixed(1)} at ${(y - heightAt(x, z)).toFixed(2)}`);
            l.push([y, hue, nx / ny, nz / ny]); found.set(k, l);
          }
        }
      });
      expect(clash.length, `${s.id}: ${clash.slice(0, 8).join(" | ")}`).toBeLessThan(4);
    }
  });
});

/** Tareq Rajab's own frame (its front on its street) in the site's metres */
const TR = (x: number, z: number): P2 => { const A = 205.6 * Math.PI / 180; return [-3.7 + x * Math.cos(A) + z * Math.sin(A), 0.5 - x * Math.sin(A) + z * Math.cos(A)]; };

describe("arriving, and walking about", () => {
  it("puts you down clear, on the ground, facing the place", () => {
    for (const m of made.values()) {
      const s = m.s, p = rs.spotOf(s), [cx, cz] = footCentre(s);
      expect(s.spot, s.id).toBeDefined();
      expect([p.x, p.z]).toEqual([...sitePoint(s, s.spot![0], s.spot![1])]);
      const y = heightAt(p.x, p.z), hit = m.b.solids.find(o => o.y1 > y + 0.5 && o.y0 < y + 2 && inSolid(o, p.x, p.z, 0.6));
      expect(hit && `${s.id}: ${hit.w.toFixed(1)} × ${hit.d.toFixed(1)}`, s.id).toBeUndefined();
      expect(Math.cos(p.heading - Math.atan2(cx - p.x, cz - p.z)), s.id).toBeGreaterThan(0.5);
      for (const k of tilesOf(s)) for (const r of tile(k)?.roads ?? []) for (let i = 0; i + 1 < r.pts.length; i++) expect(segDist(p.x, p.z, r.pts[i]!, r.pts[i + 1]!), `${s.id}: ${r.name ?? r.cls}`).toBeGreaterThan(r.width / 2);
    }
  });

  it("walks from there to what there is to see", () => {
    const WALKS: [string, string, P2[]][] = [
      ["boulevard", "the south gate to the lake's promenade", [[231, 300], [231, 292], [236, 284]]],
      ["boulevard", "over the bridge to the island", [[318, 144], [312, 144], [301, 144], [290, 144.4], [283, 144.6]]],
      ["boulevard", "along the lake's promenade, past the bridge", [[305.5, 165], [304.6, 156], [303.6, 148], [303, 140], [302.6, 132]]],
      ["boulevard", "off the promenade to the path across the lawn", [[304.2, 144], [320, 143.6], [336, 143.2]]],
      ["boulevard", "by the pale hall's door", [[273.7, 40.8], [262.6, 34.6], [250, 27.4], [238.3, 21.6], [226, 17.8], [213, 14.8]]],
      ["boulevardmall", "to its front door", [[75, -28], [66, -22], [57, -16.5]]],
      ["murouj", "along the terraces and over to the ponds", [[4.2, -192], [4, -180], [3.8, -163], [15, -162.6]]],
      ["murouj", "the walk to the lawn's crescent", [[50, -84], [51.4, -95], [51.4, -104.6]]],
      ["murouj", "along the white pavilions", [[43, 60], [42.5, 90]]],
      ["shaheed2", "in at the gate from the street's side", [[-107.8, 8.6], [-101.8, 16.5], [-95.8, 24.6]]],
      ["shaheed2", "under the white pergolas", [[-17, 92.7], [-35, 106]]],
      ["shaheed2", "down the lake's steps", [[-176.5, 241.3], [-173.6, 237.3], [-170.9, 233.6], [-166.5, 227.6]]],
      ["shaheed2", "along the old town's lane", [[98, -21.5], [105, -13]]],
      ["shaheed2gate", "through the Shaab Gate", [[-47.5, -43.4], [-39.2, -33.4]]],
      ["qurain", "to the memorial", [[-26.4, 14.6], [-27, 21], [-25, 24]]],
      ["qurain", "in at the gate to the house", [[-21, 17], [-15.6, 15]]],
      ["tareq", "up the steps to the door", [TR(-5.4, 18.6), TR(-7.4, 14.5), TR(-7.4, 11)]],
    ];
    const g = new Map([...made].map(([id, m]) => [id, new Ground(m)]));
    for (const [id, what, line] of WALKS) expect(g.get(id)!.walk(line), `${id}: ${what}`).toBeNull();
  });

  it("leaves the ways down to Al Shaheed Park's car park open: the hill over them stays behind their stone", () => {
    const g = new Ground(at("shaheed2")), s = at("shaheed2").s, hill: string[] = [];
    // (each mouth, and which way it goes in)
    for (const [x, z, dx, dz] of [[-54.5, 16, -0.78, 0.626], [-160.5, 101, 0.813, -0.582]] as const) {
      const on = (u: number, v: number): P2 => [x - dz * u + dx * v, z + dx * u + dz * v];
      for (let u = -2.8; u <= 2.8; u += 0.7) for (let v = -5; v <= 4; v += 0.5) { const [a, b] = on(u, v), y = heightAt(s.x + a, s.z + b); if (g.tops(s.x + a, s.z + b).some(t => t > y + 0.5 && t < y + 2.4)) hill.push(`${u.toFixed(1)}, ${v.toFixed(1)} of the mouth at ${x}, ${z}`); }
      expect(g.walk([on(0, -6), on(0, 0), on(0, 3.5)]), `in at ${x}, ${z}`).toBeNull();
    }
    expect(hill).toEqual([]);
  });

  it("stops you where there's a wall, and not where there's a way through", () => {
    // Al Shaheed Park's gate: glass either side, open between
    expect(solidAt("shaheed2", -101.8 - 20 * Math.cos(0.6435), 16.5 + 20 * Math.sin(0.6435))).toBe(true);
    expect(solidAt("shaheed2", -101.8 + 20 * Math.cos(0.6435), 16.5 - 20 * Math.sin(0.6435))).toBe(true);
    expect(solidAt("shaheed2", -101.8, 16.5)).toBe(false);
    // Boulevard's bridge has its walls over the water and none over the promenade; the west club's columns stand
    for (const z of [141.7, 146.3]) { expect(solidAt("boulevard", 294, z, 0.9), `the bridge's wall at ${z}`).toBe(true); expect(solidAt("boulevard", 303.6, z, 0.9), `the promenade at ${z}`).toBe(false); }
    for (let i = 0; i < 12; i++) { const x = -24.2 + i * 4.4, z = 17.6, a = -0.09; expect(solidAt("boulevard", -222 + x * Math.cos(a) + z * Math.sin(a), -212 - x * Math.sin(a) + z * Math.cos(a), 1.5), `column ${i}`).toBe(true); }
    // Murouj's hall is solid as far as its glass
    for (const x of [-6, 0, 6]) { expect(solidAt("murouj", 0.5 + x, 8.4 - 0.3)).toBe(true); expect(solidAt("murouj", 0.5 + x, 10.6)).toBe(false); }
    // the Shaab Gate's towers, and the arch between them
    for (const s of [-5.6, 5.6]) expect(solidAt("shaheed2gate", -43.2 + s * Math.cos(0.7), -38.2 - s * Math.sin(0.7), 2)).toBe(true);
    expect(solidAt("shaheed2gate", -43.2, -38.2, 1.5)).toBe(false);
    // the mall, Murouj's hall and its white pavilions
    expect(solidAt("murouj", 0, -24)).toBe(true);
    for (const [u, v] of [[26.8, 62], [26.4, 90], [21.4, 212.4]] as const) expect(solidAt("murouj", u, v)).toBe(true);
    // the house in Al-Qurain: its walls stand, its door and its gate are ways in; the tank's a tank
    const q = (x: number, z: number): P2 => [-5 + x * Math.cos(0.45) + z * Math.sin(0.45), 11.5 - x * Math.sin(0.45) + z * Math.cos(0.45)];
    for (const [x, z] of [[-5.15, 5], [-5.15, -5.4], [5.15, 0], [-11, 6], [-11, -11], [0, 11], [8.1, 0]] as const) expect(solidAt("qurain", ...q(x, z), 1.5), `${x}, ${z}`).toBe(true);
    expect(solidAt("qurain", ...q(-5.15, -3.9), 1.5)).toBe(false);
    expect(solidAt("qurain", ...q(-11, -0.8), 1.5)).toBe(false);
    expect(solidAt("quraintank", 12.9, 42.5, 1)).toBe(true);
    // Tareq Rajab's: the villa, the entrance's walls
    for (const [x, z] of [[2, 0], [-7.4, 8], [-11, 9], [18.6, 13.6]] as const) expect(solidAt("tareq", ...TR(x, z), 1.2), `${x}, ${z}`).toBe(true);
    expect(solidAt("tareq", ...TR(-7.4, 16), 1.2)).toBe(false);
  });
});
