import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { existsSync, readFileSync } from "node:fs";
import { CUT_IN, roundBends, STRAY } from "../src/world/real/bends";
import { Decks } from "../src/world/real/decks";
import { TILE } from "../src/world/real/geo";
import { buildStreets, streetParts, type StreetEnv } from "../src/world/real/streets";
import { kerbLine, type P3 } from "../src/world/real/streets/kerbline";
import { KERB_FOOT } from "../src/world/real/streets/meshes";
import { inside, sampleAt } from "../src/world/real/streets/poly";
import type { Chain } from "../src/world/real/streets/sides";
import { STREET_HEIGHTS } from "../src/world/real/streets";
import { decodeTile, mappedTile, TerrainGrid } from "../src/world/real/tiles";
import type { RealIndex, RealTile, TileRoad } from "../src/world/real/types";

/**
 * Real-size Kuwait's kerbs are curves: the roads' bends are rounded as a tile is read (bends.ts), the
 * junctions' corners, the medians' noses and the turning circles as they're laid (streets/curves.ts,
 * junctions.ts, sides.ts), where the line it follows is tidied first (kerbline.ts), and a kerb has a rounded edge and slopes to the ground where it stops. Here,
 * on real tiles: the kerbs' lines have hardly a corner left in them, no road leaves its mapped line by
 * more than it may, two tiles agree on a road that runs from one into the other, and what's stood on is
 * what's drawn. (That nothing overlaps: realStreets.test.ts.)
 */
const DIR = "public/assets/real/", HAVE = existsSync(DIR + "index.json");
/** the old town by Safat, an interchange, the biggest tile, Jabriya, Salmiya, Jahra, Fahaheel, Shuwaikh, Rumaithiya */
const KEYS = ["0_0", "2_7", "1_-1", "5_6", "9_4", "-31_3", "14_32", "3_3", "6_4"];
type P = readonly number[];
const dist = (a: P, b: P) => Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
const turn = (a: P, b: P, c: P) => { const ux = b[0]! - a[0]!, uz = b[1]! - a[1]!, vx = c[0]! - b[0]!, vz = c[1]! - b[1]!; return Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)) * 180 / Math.PI; };
/** how far p is from a line */
function off(line: P[], p: P): number {
  let d = Infinity;
  for (let k = 0; k + 1 < line.length; k++) {
    const [ax, az] = line[k] as [number, number], dx = line[k + 1]![0]! - ax, dz = line[k + 1]![1]! - az, l2 = dx * dx + dz * dz;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0]! - ax) * dx + (p[1]! - az) * dz) / l2)) : 0;
    d = Math.min(d, Math.hypot(ax + dx * t - p[0]!, az + dz * t - p[1]!));
  }
  return d;
}
/** points along a line, half a metre apart */
function along(line: P[]): P[] {
  const out: P[] = [];
  for (let k = 0; k + 1 < line.length; k++) { const a = line[k]!, b = line[k + 1]!, n = Math.max(1, Math.ceil(dist(a, b) / 0.5)); for (let q = 0; q < n; q++) out.push([a[0]! + (b[0]! - a[0]!) * q / n, a[1]! + (b[1]! - a[1]!) * q / n]); }
  out.push(line[line.length - 1]!);
  return out;
}

/** a tile with one road along the given points */
function one(pts: [number, number][], width = 7.5): TileRoad {
  const road = { a: 1, b: 2, way: 1, cls: "residential", bridge: false, tunnel: false, roundabout: false, oneWay: false, link: false, lanes: 2, layer: 0, width, maxspeed: 40, pts: pts.map(p => [...p] as [number, number]), ys: pts.map(() => 0) } as unknown as TileRoad;
  const node = (id: number, p: [number, number]) => ({ id, x: p[0], z: p[1], y: 0, kind: "end" as const, signals: false, degree: 1 });
  roundBends({ i: 0, j: 0, ground: 1, coast: [], roads: [road], nodes: [node(1, pts[0]!), node(2, pts[pts.length - 1]!)], points: [], areas: [] });
  return road;
}

describe("a road's bend", () => {
  it("is a curve that starts and ends along the road, its ends where they were", () => {
    const pts: [number, number][] = [[100, 100], [160, 100], [200, 140]], r = one(pts);
    expect(r.pts[0]).toEqual(pts[0]);
    expect(r.pts[r.pts.length - 1]).toEqual(pts[2]);
    expect(r.pts.length).toBeGreaterThan(5);
    expect(r.ys.length).toBe(r.pts.length);
    for (let k = 1; k + 1 < r.pts.length; k++) expect(turn(r.pts[k - 1]!, r.pts[k]!, r.pts[k + 1]!)).toBeLessThan(10.5);
    for (const p of along(r.pts)) expect(off(pts, p)).toBeLessThan(STRAY);
    for (const p of along(pts)) expect(off(r.pts, p)).toBeLessThan(STRAY);
  });
  it("takes no more points than it needs: a straight road none, a slight bend one", () => {
    expect(one([[100, 100], [150, 100], [200, 100]]).pts.length).toBe(2);
    expect(one([[100, 100], [150, 100], [200, 103]]).pts.length).toBe(3);
  });
  it("is never so tight that its inner kerb folds, square corners too", () => {
    const r = one([[100, 100], [160, 100], [160, 160]]), h = r.width / 2;
    for (let k = 1; k + 2 < r.pts.length; k++) {
      // (each stretch's inner edge still runs the way the road does)
      const [a, b, c, d] = [r.pts[k - 1]!, r.pts[k]!, r.pts[k + 1]!, r.pts[k + 2]!], l = dist(b, c);
      const in0 = Math.tan(turn(a, b, c) * Math.PI / 360) * h, in1 = Math.tan(turn(b, c, d) * Math.PI / 360) * h;
      expect(l - in0 - in1).toBeGreaterThan(0.1);
    }
    // (its corner cut as a road's is: the inner edge a metre in from where it was at the most, along each side)
    expect(off(r.pts, [160, 100])).toBeLessThan((h + 3) * (Math.SQRT2 - 1));
    expect(CUT_IN).toBeLessThanOrEqual(1);
  });
});

describe("the line a kerb follows", () => {
  const run = (p: [number, number][], closed: boolean, taken = false) => {
    const fills: P3[][] = [], round = new Set<P3>();
    return { line: kerbLine(p.map(([x, z]) => [x, z, 0]), closed, 0, fills, () => taken, true, round), fills, round };
  };
  /** (the open ground is on a line's right: a ring round it runs that way about) */
  const ring = (w: number): [number, number][] => [[0, 0], [0, w], [30, w], [30, 0]];
  it("leaves no kerb round ground too narrow for two, nor a scrap of one", () => {
    const n = run(ring(0.5), true);
    expect(n.line).toBeNull();
    expect(n.fills.length).toBe(1);
    expect(run([[0, 0], [0.5, 0], [0.9, 0.2]], false).line).toBeNull();
    expect(run([[0, 0], [10, 0], [20, 1]], false).line).not.toBeNull();
  });
  it("ends a median that runs out to nothing in a round nose, both its sides there", () => {
    const { line, round } = run([[0, 0], [30, 1.5], [30, -1.5]], true);
    expect(round.size).toBe(7);
    const x = Math.min(...line!.map(p => p[0]));
    // (two kerbs wide where it's cut)
    expect(x).toBeGreaterThan(4);
    expect(x).toBeLessThan(8);
  });
  it("keeps an island that's only narrow at its ends, and a median's wide part", () => {
    const eye = run([[0, 0], [15, 3], [30, 0], [15, -3]], true).line!, xs = eye.map(p => p[0]);
    expect(Math.min(...xs)).toBeLessThan(3);
    expect(Math.max(...xs)).toBeGreaterThan(27);
    expect(run([[0, 0], [0, 5], [26, 5], [26, 0.3], [25.7, 0]], true).line!.length).toBeGreaterThan(4);
    // (half a metre wide for 60 m, then five: the narrow part goes, and nothing of the rest)
    const tail = run([[0, 0], [0, 0.5], [60, 0.5], [60, 5], [80, 5], [80, 0]], true).line!.map(p => p[0]);
    expect(Math.min(...tail)).toBeGreaterThan(58);
    expect(Math.min(...tail)).toBeLessThan(61);
    expect(Math.max(...tail)).toBe(80);
  });
  it("runs over a step to another width in a long curve, on the asphalt's side only", () => {
    // (the asphalt is on the left, going along: at greater z)
    const { line, fills } = run([[0, 0], [20, 0], [20, -1.5], [50, -1.5]], false), out = run([[0, -1.5], [30, -1.5], [30, 0], [50, 0]], false);
    for (const l of [line!, out.line!]) {
      for (let k = 1; k + 1 < l.length; k++) expect(turn(l[k - 1]!, l[k]!, l[k + 1]!)).toBeLessThan(18);
      for (const p of l) { expect(p[1]).toBeLessThanOrEqual(1e-6); expect(p[1]).toBeGreaterThanOrEqual(-1.5 - 1e-6); }
    }
    expect(fills.length).toBeGreaterThan(0);
    // (not where the curve would take another road's room)
    expect(run([[0, 0], [20, 0], [20, -1.5], [50, -1.5]], false, true).line!.length).toBe(4);
  });
});

describe.skipIf(!HAVE)("real tiles' kerbs", () => {
  const index = HAVE ? JSON.parse(readFileSync(DIR + "index.json", "utf8")) as RealIndex : null!;
  const terrain = HAVE ? TerrainGrid.fromBytes(index.terrain, readFileSync(DIR + "terrain.bin")) : null!;
  const env: StreetEnv = { ground: (x, z) => terrain.heightAt(x, z), mobile: false };
  const bytes = (k: string) => existsSync(`${DIR}tiles/${k}.bin`) ? readFileSync(`${DIR}tiles/${k}.bin`) : null;
  const tiles = new Map(HAVE ? KEYS.map(k => [k, bytes(k)] as const).filter(e => e[1]).map(([k, b]) => [k, { was: mappedTile(b!), now: decodeTile(b!), bent: roundBends(mappedTile(b!)) }] as const) : []);
  const cache = new Map<string, ReturnType<typeof streetParts>>();
  const parts = (k: string, t: RealTile) => cache.get(k) ?? cache.set(k, streetParts(t, env, 0)).get(k)!;

  it("no road leaves its mapped line by more than it may, and the nodes stay", () => {
    let streets = 0, over = 0;
    // (the bends alone: the roads' heights are made level after, level.ts, and that's roadseams.test.ts's)
    for (const { was, bent } of tiles.values()) was.roads.forEach((o, i) => {
      const r = bent.roads[i]!, n = r.pts.length, m = o.pts.length;
      expect([r.pts[0], r.pts[n - 1], r.ys[0], r.ys[n - 1]]).toEqual([o.pts[0], o.pts[m - 1], o.ys[0], o.ys[m - 1]]);
      if (o.cls === "service") return;
      streets++;
      let far = 0, at: P = o.pts[0]!;
      for (const [a, b] of [[o.pts, r.pts], [r.pts, o.pts]] as const) for (const p of along(a)) { const d = off(b, p); if (d > far) { far = d; at = p; } }
      if (far <= STRAY + 0.01) return;
      over++;
      // (only at a sharp turn, whose corner is cut as a road's is: one of 40 degrees or more within its own two widths)
      const near = o.pts.filter(p => dist(p, at) < o.width * 2);
      let t = 0;
      o.pts.forEach((p, k) => { if (k > 0 && k + 1 < m && near.includes(p)) t += turn(o.pts[k - 1]!, p, o.pts[k + 1]!); });
      expect(far, `${o.way} at ${at.map(v => v.toFixed(1))}, turning ${t.toFixed(0)}`).toBeLessThan(3);
      expect(t, `${o.way} at ${at.map(v => v.toFixed(1))}, ${far.toFixed(2)} m off`).toBeGreaterThan(40);
    });
    expect(streets).toBeGreaterThan(1000);
    expect(over / streets).toBeLessThan(0.01);
  });

  it("a kerb's line has no corner sharper than 12 degrees (but in a curve a metre or two long): under 1 in 1000 of its points", () => {
    let points = 0, corners = 0, sharp = 0;
    const seen: string[] = [];
    for (const [k, { now }] of tiles) for (const c of parts(k, now).chains as Chain[]) {
      if (c.kind !== "kerb") continue;
      const n = c.pts.length;
      for (let i = c.closed ? 0 : 1; i < (c.closed ? n : n - 1); i++) {
        const a = c.pts[(i + n - 1) % n]!, b = c.pts[i]!, d = c.pts[(i + 1) % n]!, t = turn(a, b, d);
        points++;
        // (a corner to the eye: a turn with two metres straight either side of it)
        if (t <= 12 || Math.min(dist(a, b), dist(b, d)) < 2) continue;
        corners++;
        if (t > 20) { sharp++; seen.push(`${k} ${b[0].toFixed(0)},${b[1].toFixed(0)}: ${t.toFixed(0)}`); }
      }
    }
    expect(points).toBeGreaterThan(20_000);
    expect(corners / points).toBeLessThan(0.001);
    expect(sharp, seen.join(" | ")).toBeLessThan(10);
  });

  it("no kerb is a scrap or folds back over itself, and none runs in to where two streets meet", () => {
    const loops: string[] = [], scraps: string[] = [], dents: string[] = [];
    let two = 0;
    for (const k of [...KEYS, "2_-1", "4_4", "10_19", "17_46"]) {
      const b = tiles.get(k)?.now ?? decodeTile(bytes(k)!), { chains, lay } = parts(k, b), kerbs = (chains as Chain[]).filter(c => c.kind === "kerb");
      const say = (p: P) => `${k} ${p[0]!.toFixed(0)},${p[1]!.toFixed(0)}`, edge = (p: P) => Math.min(p[0]!, p[1]!) < 1 || Math.max(p[0]!, p[1]!) > TILE - 1;
      for (const c of kerbs) {
        const p = c.pts, n = p.length, way = (i: number) => { const a = p[i % n]!, b = p[(i + 1) % n]!; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
        let L = 0;
        for (let i = 0; i + 1 < n; i++) L += dist(p[i]!, p[i + 1]!);
        if (L < 1.2 && !edge(p[0]!) && !edge(p[n - 1]!)) scraps.push(say(p[0]!));
        // (how much it turns within 0.8 m: half round is a nose, more is a fold)
        for (let i = 1; i + 1 < n; i++) {
          let s = 0, d = 0;
          for (let j = i; j + 1 < n && d < 0.8; j++) { let t = way(j) - way(j - 1); t -= Math.round(t / (2 * Math.PI)) * 2 * Math.PI; s += t; d += dist(p[j]!, p[j + 1]!); if (Math.abs(s) > 200 * Math.PI / 180) { loops.push(say(p[i]!)); break; } }
        }
      }
      for (const j of lay.junctions) {
        if (j.arms.length !== 2 || j.inner.length || j.arms.some(a => a.rd.r.cls === "service")) continue;
        two++;
        if (kerbs.some(c => off(c.pts, [j.x, j.z]) < 1.5)) dents.push(say([j.x, j.z]));
      }
    }
    expect(two).toBeGreaterThan(30);
    expect(scraps).toEqual([]);
    expect(loops).toEqual([]);
    expect(dents).toEqual([]);
  });

  it("two tiles run a road over their shared edge the same way", () => {
    let nodes = 0;
    for (const [a, b] of [["0_0", "1_0"], ["5_6", "5_7"], ["9_4", "9_5"]] as const) {
      const A = tiles.get(a)!.now, ab = tiles.get(a)!.was, raw = bytes(b);
      if (!raw) continue;
      const B = decodeTile(raw), bb = mappedTile(raw);
      const out = (t: RealTile, id: number) => t.roads.flatMap((r, i) => r.a === id ? [{ i, d: [r.pts[1]![0] - r.pts[0]![0], r.pts[1]![1] - r.pts[0]![1]] }] : r.b === id ? [{ i, d: [r.pts[r.pts.length - 2]![0] - r.pts[r.pts.length - 1]![0], r.pts[r.pts.length - 2]![1] - r.pts[r.pts.length - 1]![1]] }] : []);
      for (const n of A.nodes) {
        const m = n.kind === "edge" ? B.nodes.find(q => q.id === n.id) : null;
        if (!m) continue;
        nodes++;
        expect([m.x, m.z, m.y]).toEqual([n.x, n.z, n.y]);
        // (each side sets out along the stretch that was mapped over the edge: so both have the one direction there)
        for (const [now, was] of [[A, ab], [B, bb]] as const) out(now, n.id).forEach((e, q) => {
          const o = out(was, n.id)[q]!;
          expect(e.i).toBe(o.i);
          expect(turn([0, 0], o.d, [o.d[0]! + e.d[0]!, o.d[1]! + e.d[1]!])).toBeLessThan(0.3);
        });
      }
    }
    expect(nodes).toBeGreaterThan(10);
  });

  it("a kerb's foot reaches the asphalt beside it, and the middle of a crossing is open to drive over", () => {
    let spots = 0, over = 0;
    const seen: string[] = [], buf: number[] = [];
    for (const [k, { now }] of tiles) {
      const { chains, surf } = parts(k, now), set = surf.set;
      for (const c of chains as Chain[]) if (c.kind === "kerb") for (let i = 0; i + 1 < c.pts.length; i++) {
        const a = c.pts[i]!, b = c.pts[i + 1]!, l = dist(a, b);
        if (l < 0.2) continue;
        // (either side of its middle: whichever side the road is)
        for (const s of [0.06, -0.06]) {
          const x = (a[0] + b[0]) / 2 + (b[1] - a[1]) / l * s, z = (a[1] + b[1]) / 2 - (b[0] - a[0]) / l * s;
          let under = Infinity;
          for (const j of set.near({ x0: x, x1: x, z0: z, z1: z }, buf)) { const g = set.frags[j]!.p; if (inside(g, x, z)) { const d = (a[2] + b[2]) / 2 + 0.05 - sampleAt(g, x, z, 2); if (Math.abs(d) < Math.abs(under)) under = d; } }
          if (under > 0.6) continue;
          spots++;
          if (under > KERB_FOOT) { over++; seen.push(`${k} ${x.toFixed(1)},${z.toFixed(1)}: ${under.toFixed(2)}`); }
        }
      }
    }
    expect(spots).toBeGreaterThan(10_000);
    expect(over / spots, seen.join(" | ")).toBeLessThan(0.0002);
    // (two dual carriageways crossing: the square between their four lines)
    const raw = bytes("2_-2");
    if (!raw) return;
    const { surf, side } = streetParts(decodeTile(raw), env, 0);
    expect(surf.set.frags.some(f => inside(f.p, 623, 936))).toBe(true);
    expect(side.set.frags.some(f => side.items[f.item]!.raised && inside(f.p, 623, 936))).toBe(false);
  });

  it("the paving behind a kerb stays behind its face (a narrow median's comes from its other side)", () => {
    let spots = 0;
    const out: string[] = [], buf: number[] = [];
    for (const [k, { now }] of tiles) {
      const { chains, side } = parts(k, now), set = side.set;
      for (const c of chains as Chain[]) if (c.kind === "kerb") for (let i = 0; i + 1 < c.pts.length; i++) {
        const a = c.pts[i]!, b = c.pts[i + 1]!, l = dist(a, b);
        if (l < 0.5) continue;
        spots++;
        // (three centimetres back from the middle of its face)
        const x = (a[0] + b[0]) / 2 + (b[1] - a[1]) / l * 0.03, z = (a[1] + b[1]) / 2 - (b[0] - a[0]) / l * 0.03, y = (a[2] + b[2]) / 2;
        if (set.near({ x0: x, x1: x, z0: z, z1: z }, buf).some(j => { const f = set.frags[j]!; return side.items[f.item]!.raised && f.y0 > y - 0.3 && f.y1 < y + 0.6 && inside(f.p, x, z); })) out.push(`${k} ${x.toFixed(1)},${z.toFixed(1)}`);
      }
    }
    expect(spots).toBeGreaterThan(10_000);
    expect(out.length / spots, out.slice(0, 20).join(" | ")).toBeLessThan(0.001);
  });

  it("a kerb that simply stops comes down to the road, and what's stood on is the kerb that's drawn", () => {
    const { now } = tiles.get("9_4")!, b = buildStreets(now, env, 0), decks = new Decks(new Float32Array(b.laidTris));
    let mesh: THREE.Mesh | null = null;
    b.group.traverse(o => { if (o.name === "streets: kerbs") mesh = o as THREE.Mesh; });
    const g = (mesh as unknown as THREE.Mesh).geometry, p = g.attributes.position!, ix = g.index!;
    const x0 = now.i * TILE, z0 = now.j * TILE;
    // (the flush edging along a drive is no kerb: its top's the asphalt's)
    const drives = new Set<string>(), cell = (x: number, z: number) => `${Math.floor(x)},${Math.floor(z)}`;
    for (const c of parts("9_4", now).chains as Chain[]) if (c.edging) for (let i = 0; i + 1 < c.pts.length; i++) { const a = c.pts[i]!, q = c.pts[i + 1]!, l = dist(a, q); for (let s = 0; s <= l; s += 0.25) for (const [u, v] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]] as const) drives.add(cell(a[0] + (q[0] - a[0]) * s / l + u, a[1] + (q[1] - a[1]) * s / l + v)); }
    // (the middles of what's drawn facing up)
    let tops = 0, same = 0;
    for (let t = 0; t < ix.count; t += 3 * 7) {
      const [q, r, s] = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)], v = (f: (i: number) => number) => (f(q) + f(r) + f(s)) / 3;
      const n = new THREE.Vector3(p.getX(r) - p.getX(q), p.getY(r) - p.getY(q), p.getZ(r) - p.getZ(q)).cross(new THREE.Vector3(p.getX(s) - p.getX(q), p.getY(s) - p.getY(q), p.getZ(s) - p.getZ(q)));
      if (n.y < 0.9 * n.length() || drives.has(cell(v(i => p.getX(i)), v(i => p.getZ(i))))) continue;
      tops++;
      const y = v(i => p.getY(i)), on = decks.top(v(i => p.getX(i)) + x0, v(i => p.getZ(i)) + z0, y + 0.3);
      if (on !== null && Math.abs(on - y) < 0.03) same++;
    }
    expect(tops).toBeGreaterThan(500);
    expect(same / tops).toBeGreaterThan(0.97);
    const cs = parts("9_4", now).chains as Chain[], stops = cs.flatMap(c => c.kind === "kerb" ? [[c, 0], [c, c.pts.length - 1]] as [Chain, number][] : []).filter(([c, k]) => c.lift[k] === 0);
    expect(stops.length).toBeGreaterThan(20);
    for (const [c, k] of stops) {
      const [x, z, y] = c.pts[k]!, u = c.nrm[k]!, on = decks.top(x + u[0] * 0.12 + x0, z + u[1] * 0.12 + z0, y + 0.4);
      if (on !== null) expect(on - y - STREET_HEIGHTS.road).toBeLessThan(0.08);
    }
    b.dispose();
  });
});
