/**
 * Real-size Kuwait: a street tile's roads as the default game's life layers want them. The traffic's
 * (traffic/roads.ts `Road`: lanes each way, the asphalt's height at every point, the nodes at its ends
 * so cars turn only where pieces meet, never off a flyover onto the junction under it), the junctions
 * with traffic lights and where their poles stand, the walks people keep to (the kerbed streets of
 * town, on the ground), and the street lamps all along them.
 *
 * Everything here is worked out from the tile alone (pure, no three.js), once per tile as it comes near.
 */
import type { Road } from "../../traffic/roads";
import { STOP_LINE, type SignalHead, type SignalPoint } from "../../traffic/signals";
import { TILE } from "../geo";
import { layout } from "../streets/layout";
import { wayIn } from "../streets/waysIn";
import { H, KERB_W, hash, styleOf } from "../streets/style";
import { onFailaka } from "../wildLand";
import type { RealTile, RoadClass, TileNode, TileRoad } from "../types";
import { lampStations } from "./lampPlan";

/** where a way's lamps start, 0 … 1 of a gap (the same for every piece of it) */
export const lampPhase = (way: number): number => hash(way * 7 + 3);

const KIND: Partial<Record<RoadClass, Road["kind"]>> = {
  motorway: "highway", trunk: "highway", motorway_link: "highway", trunk_link: "highway",
  primary: "main", secondary: "main", primary_link: "main", secondary_link: "main", tertiary: "main", tertiary_link: "main",
};
const LINK = (c: RoadClass) => c.endsWith("_link");

/** a tile's roads for traffic: one per piece; also where each came from */
export interface TrafficRoads {
  roads: Road[];
  from: TileRoad[];
  /** the signalised nodes, as traffic wants them */
  signals: SignalPoint[];
}

/** lanes each way (all, if one-way) that fit the width: no narrower than 2.7 m */
export function lanesEach(r: Pick<TileRoad, "lanes" | "oneWay" | "width">): number {
  const ways = r.oneWay ? 1 : 2;
  let n = Math.max(1, r.oneWay ? Math.round(r.lanes) : Math.round(r.lanes / 2));
  while (n > 1 && r.width / (n * ways) < 2.7) n--;
  return n;
}

/** how fast traffic goes on a piece, m/s */
export function speedOf(r: TileRoad): number {
  let v = r.speed > 0 ? r.speed : r.cls === "motorway" ? 33 : r.cls === "trunk" ? 25 : r.cls === "residential" || r.cls === "living_street" ? 11 : 16;
  if (r.roundabout) v = Math.min(v, 9);
  else if (LINK(r.cls)) v = Math.min(v, 16);
  else if (r.cls === "residential" || r.cls === "living_street" || r.cls === "unclassified") v = Math.min(v, 13);
  return v;
}

export function trafficRoads(tile: RealTile): TrafficRoads {
  const nodes = new Map<number, TileNode>();
  for (const n of tile.nodes) nodes.set(n.id, n);
  const roads: Road[] = [], from: TileRoad[] = [];
  for (const r of tile.roads) {
    // (no traffic on the service roads: drives, car parks' aisles, back lanes)
    if (r.pts.length < 2 || r.cls === "service") continue;
    const oneWay = r.oneWay || r.roundabout;
    const ys = r.ys.map(y => y + H.road);
    roads.push({
      pts: r.pts, width: r.width, lanes: lanesEach({ ...r, oneWay }), oneWay, kind: KIND[r.cls] ?? "street", speed: speedOf(r),
      // (Failaka: a few people and their cars on a whole town's streets)
      ...(onFailaka(r.pts[0]![0], r.pts[0]![1]) ? { share: 0.12 } : null),
      ...(r.roundabout ? { ring: true } : null),
      ys, name: r.name, a: r.a, b: r.b, open: [nodes.get(r.a)?.kind === "edge", nodes.get(r.b)?.kind === "edge"],
    });
    from.push(r);
  }
  const signals = tile.nodes.filter(n => n.signals).map(n => ({ x: n.x, z: n.z, node: n.id }));
  return { roads, from, signals };
}

// ---- the traffic lights' poles --------------------------------------------------------------------

/** signal nodes this near are one junction (as traffic/Traffic.ts takes them) */
const MERGE = 55;

/**
 * The traffic lights' poles: for each road coming into a signalised junction, one on its right-hand
 * kerb just past its stop line, facing the traffic coming (the lamps' heads over the lanes). `heads`
 * come with the junction's centre each faces for (SignalLamps asks Traffic.signalAt there).
 */
export function signalHeads(tile: RealTile): SignalHead[] {
  const sig = tile.nodes.filter(n => n.signals);
  if (!sig.length) return [];
  // the junctions: signal nodes close together
  const grp = sig.map((_, i) => i);
  const find = (i: number): number => (grp[i] === i ? i : (grp[i] = find(grp[i]!)));
  for (let i = 0; i < sig.length; i++) for (let j = i + 1; j < sig.length; j++) if (Math.hypot(sig[i]!.x - sig[j]!.x, sig[i]!.z - sig[j]!.z) < MERGE) grp[find(j)] = find(i);
  const clusterOf = new Map<number, number>();
  sig.forEach((n, i) => clusterOf.set(n.id, find(i)));
  const heads: SignalHead[] = [];
  const at = new Map<number, { r: TileRoad; end: 0 | 1 }[]>();
  const roads = tile.roads.filter(r => r.cls !== "service");
  for (const r of roads) for (const end of [0, 1] as const) {
    const id = end ? r.b : r.a;
    if (clusterOf.has(id)) (at.get(id) ?? at.set(id, []).get(id)!).push({ r, end });
  }
  // (every piece's ends, by node: to go back along a way in made of short pieces)
  const ends = new Map<number, { r: TileRoad; end: 0 | 1 }[]>();
  for (const r of roads) for (const end of [0, 1] as const) { const id = end ? r.b : r.a; (ends.get(id) ?? ends.set(id, []).get(id)!).push({ r, end }); }
  for (const [id, list] of at) {
    const node = sig.find(n => n.id === id)!, c = clusterOf.get(id)!;
    for (const { r, end } of list) {
      // (the bits of road between two of the junction's nodes are inside it)
      const other = end ? r.a : r.b;
      if (clusterOf.get(other) === c) continue;
      // traffic coming in along it: dir +1 (towards b) ends at b; -1 (towards a) at a
      const dir = end ? 1 : -1;
      if ((r.oneWay || r.roundabout) && dir < 0) continue;
      // the stop line: short of the widest road crossing it here
      const d = away(r, end);
      let wide = 0;
      for (const o of list) if (o.r !== r) { const e = away(o.r, o.end); if (Math.abs(e[0] * d[0] + e[1] * d[1]) < 0.8) wide = Math.max(wide, o.r.width); }
      if (!wide) continue;
      // (back along the way in, onto the piece before where this one's short)
      let q = r, qe: 0 | 1 = end, back = wide / 2 + STOP_LINE - 0.8, len = length(q), hops = 0;
      while (len < back + 2 && hops++ < 4) {
        const far = qe ? q.a : q.b, next = (ends.get(far) ?? []).filter(o => o.r !== q);
        if (next.length !== 1 || clusterOf.has(far)) break;
        back -= len;
        const n = next[0]!;
        q = n.r; qe = n.end === 0 ? 0 : 1;
        // (the way in runs on towards `far`: its end there is the one nearer the junction)
        len = length(q);
      }
      if (len < back + 2) continue;
      const qdir = qe ? 1 : -1;
      if ((q.oneWay || q.roundabout) && qdir < 0) continue;
      const s = qe ? len - back : back;
      const [x, z, tx0, tz0, y] = along(q, s), tx = tx0 * qdir, tz = tz0 * qdir;
      // (the right of the way they drive: (-tz, tx) … the kerb, a little out on the pavement)
      const off = q.width / 2 + 0.9, px = x - tz * off, pz = z + tx * off;
      if (px < tile.i * TILE - 30 || px > (tile.i + 1) * TILE + 30 || pz < tile.j * TILE - 30 || pz > (tile.j + 1) * TILE + 30) continue;
      heads.push({ x: px, y: y + H.road + H.raised, z: pz, yaw: Math.atan2(-tx, -tz), jx: node.x, jz: node.z });
    }
  }
  return heads;
}

/** the way a road leaves one of its ends (unit, x z) */
function away(r: TileRoad, end: 0 | 1): [number, number] {
  const n = r.pts.length, o = end ? r.pts[n - 1]! : r.pts[0]!;
  const len = length(r), [x, z] = along(r, end ? Math.max(0, len - Math.min(8, len / 2)) : Math.min(8, len / 2));
  const dx = x - o[0], dz = z - o[1], l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

function length(r: TileRoad): number {
  let l = 0;
  for (let k = 1; k < r.pts.length; k++) l += Math.hypot(r.pts[k]![0] - r.pts[k - 1]![0], r.pts[k]![1] - r.pts[k - 1]![1]);
  return l;
}

/** the point s along a road: x, z, its direction (unit) and the surface's height */
export function along(r: Pick<TileRoad, "pts" | "ys">, s: number): [number, number, number, number, number] {
  let acc = 0;
  for (let k = 1; k < r.pts.length; k++) {
    const a = r.pts[k - 1]!, b = r.pts[k]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) continue;
    if (acc + l >= s || k === r.pts.length - 1) {
      const u = Math.max(0, Math.min(1, (s - acc) / l));
      return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) / l, (b[1] - a[1]) / l, r.ys[k - 1]! + (r.ys[k]! - r.ys[k - 1]!) * u];
    }
    acc += l;
  }
  const p = r.pts[0]!;
  return [p[0], p[1], 1, 0, r.ys[0] ?? 0];
}

// ---- the walks -------------------------------------------------------------------------------------

/** a road on the ground, by its place in the tile's list: is it one people walk beside? */
export type Walk = [road: number, walked: boolean];

/** a tile's roads on the ground, and which of them have walks (from its layout: the streets' worker's share, streetsBuilder.ts) */
export function walksOf(tile: RealTile): Walk[] {
  const at = new Map(tile.roads.map((r, k) => [r, k])), out: Walk[] = [];
  for (const rd of layout(tile).rds) {
    const r = rd.r;
    if (r.bridge || r.tunnel || r.layer !== 0) continue;
    out.push([at.get(r)!, !rd.st.fast && !LINK(r.cls) && !r.roundabout && rd.urban]);
  }
  return out;
}

/**
 * The roads people walk beside: the town's kerbed streets on the ground (not the motorways, the
 * flyovers and underpasses, or the slip roads), as the crowd's walks want them (no heights of their
 * own: they're on the ground); and the other roads on the ground, given their heights (so they have
 * no walks of their own: they're only there to be crossed, or not). `lanes`: and the lanes between
 * the buildings, the car parks' aisles and the back ways, marked as what they are.
 */
export function walkRoads(tile: RealTile, lanes = false, walks: readonly Walk[] = walksOf(tile)): Road[] {
  return walks.map(([k, walked]) => {
    const r = tile.roads[k]!;
    // (the rest on the ground only as carriageways to cross, or not: a height of their own, so no walks of their own)
    return { pts: r.pts, width: r.width, lanes: lanesEach(r), oneWay: r.oneWay || r.roundabout, kind: KIND[r.cls] ?? "street", speed: speedOf(r), name: r.name, ys: walked ? undefined : r.ys, ...(lanes && r.cls === "service" ? { lane: true } : {}) };
  });
}

/** where a town's roads are crossed on foot: at (x, z) on the road's middle, the road running (hx, hz) there; `lit`: at its traffic lights */
export interface TileCrossing { x: number; z: number; hx: number; hz: number; lit: boolean }

/**
 * The crossings on foot, where the zebras are painted (streets/paint.ts): on each way into a junction
 * with traffic lights, just past its stop line, across some of the side streets that come out on to a
 * bigger one (streets/waysIn.ts), and wherever the map has a crossing.
 */
export function crossingsOf(tile: RealTile): TileCrossing[] {
  const lay = layout(tile), out: TileCrossing[] = [];
  const add = (rd: (typeof lay.rds)[number], s: number, lit: boolean) => {
    const [x, z, hx, hz] = along({ pts: rd.pts, ys: rd.ys }, s);
    out.push({ x: x + lay.ox, z: z + lay.oz, hx, hz, lit });
  };
  for (const j of lay.junctions) for (const a of j.arms) {
    const way = wayIn(j, a);
    if (!way.zebra) continue;
    const rd = a.rd, e0 = rd.ends[0].kind === "junction" ? rd.ends[0].t : 0, e1 = rd.L - (rd.ends[1].kind === "junction" ? rd.ends[1].t : 0);
    if (e1 - e0 < 10 || !rd.urban) continue;
    // (on the zebra; or on the near edge of it, where the cars' line comes that close to the junction)
    let wide = 0;
    for (const b of j.arms) if (b !== a && Math.abs(a.d[0] * b.d[0] + a.d[1] * b.d[1]) < 0.8) wide = Math.max(wide, b.h * 2);
    const t = a.end === 0 ? e0 : rd.L - e1, s = Math.max(t + 0.7, Math.min(t + 2.4, wide ? wide / 2 + STOP_LINE - 1.5 : t + 2.4));
    add(rd, a.end === 0 ? s : rd.L - s, way.lights);
  }
  for (const p of tile.points) {
    if (p.kind !== "crossing") continue;
    const x = p.x - lay.ox, z = p.z - lay.oz;
    let best: (typeof lay.rds)[number] | null = null, bs = 0, bd = Infinity;
    for (const rd of lay.rds) {
      if (rd.st.fast) continue;
      for (let k = 1; k < rd.pts.length; k++) {
        const [ax, az] = rd.pts[k - 1]!, [bx, bz] = rd.pts[k]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (d < rd.h + 1 && d < bd) { bd = d; best = rd; bs = rd.len[k - 1]! + t * Math.sqrt(l2); }
      }
    }
    if (best && !out.some(c => Math.hypot(c.x - p.x, c.z - p.z) < 6)) add(best, Math.max(2, Math.min(best.L - 2, bs)), false);
  }
  return out;
}

/** the width of a walk road's pavement, from its kerb out (m) */
export const pavementOf = (cls: RoadClass): number => styleOf(cls).side;

// ---- the street lamps --------------------------------------------------------------------------------

/** a street lamp: where its foot is, which way its arm reaches (yaw: +z of the lamp), and its light */
export interface LampPost { x: number; y: number; z: number; yaw: number }

/**
 * The lamp posts along a tile's roads: on the kerb every 30–45 m (both sides of the bigger roads, one
 * side, then the other, of a street), the tall two-armed ones in a divided highway's median. Not in
 * junctions, not on another road, not in the desert's lanes. `sparse` (a phone): further apart.
 */
export function lampPosts(tile: RealTile, sparse = false): LampPost[] {
  const lay = layout(tile), out: LampPost[] = [];
  const nodes = lay.nodes;
  // (every road's centre line by 32 m cell: a lamp mustn't stand on another road)
  const cells = new Map<number, { r: TileRoad; ax: number; az: number; bx: number; bz: number }[]>();
  const key = (x: number, z: number) => Math.floor(x / 32) * 100003 + Math.floor(z / 32);
  for (const r of tile.roads) for (let k = 1; k < r.pts.length; k++) {
    const a = r.pts[k - 1]!, b = r.pts[k]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 16));
    const seen = new Set<number>();
    for (let q = 0; q <= n; q++) {
      const x = a[0] + (b[0] - a[0]) * q / n, z = a[1] + (b[1] - a[1]) * q / n;
      for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
        const kk = key(x + dx * 16, z + dz * 16);
        if (seen.has(kk)) continue;
        seen.add(kk);
        (cells.get(kk) ?? cells.set(kk, []).get(kk)!).push({ r, ax: a[0], az: a[1], bx: b[0], bz: b[1] });
      }
    }
  }
  const onRoad = (x: number, z: number, own: TileRoad) => {
    for (const s of cells.get(key(x, z)) ?? []) {
      if (s.r === own || s.r.tunnel) continue;
      if (segDist(x, z, s.ax, s.az, s.bx, s.bz) < s.r.width / 2 + 1.2) return true;
    }
    return false;
  };
  const junction = (id: number) => { const n = nodes.get(id); return !!n && n.kind !== "edge" && n.degree >= 3; };
  for (const rd of lay.rds) {
    const r = rd.r;
    if (r.tunnel || r.pts.length < 2) continue;
    const fast = rd.st.fast, h = r.width / 2;
    const plan = lampStations({ ...r, urban: rd.urban, ja: junction(r.a), jb: junction(r.b) }, length(r), lampPhase(r.way), sparse);
    for (const { s, side } of plan) {
      const [x, z, tx, tz, y] = along(r, s);
      // (right of the points: (-tz, tx); a one-way fast road's lamps on its left, the median)
      const off = h + (fast ? 1.4 : KERB_W + 0.12);
      const px = x - tz * off * side, pz = z + tx * off * side;
      if (px < tile.i * TILE || px >= (tile.i + 1) * TILE || pz < tile.j * TILE || pz >= (tile.j + 1) * TILE) continue;
      if (onRoad(px, pz, r)) continue;
      // (the arm reaches back over the road)
      const yaw = Math.atan2(tz * side, -tx * side);
      out.push({ x: px, y: y + (fast || r.bridge ? H.road : H.road + H.raised), z: pz, yaw });
    }
  }
  return out;
}

function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

/** where a street lamp's light is, from its foot (props.streetLamp: 7.9 m up, 1.7 m out along its +z) */
export function lampLight(p: LampPost): [number, number, number] {
  return [p.x + Math.sin(p.yaw) * 1.7, p.y + 7.9, p.z + Math.cos(p.yaw) * 1.7];
}
