/**
 * Made-up tiles for trying the street builder before (and besides) the real ones: a signalised
 * crossroads of two dual carriageways, residential T junctions, a dead end with a turning circle, a
 * grid of residential blocks, a roundabout, a motorway with a flyover and slip roads, an underpass, a
 * curving coast road, and a road that runs on into the next tile. Ways are cut into pieces the way the
 * tile tool cuts them: at every shared point, at their ends, and at the tiles' edges.
 */
import { roundBends } from "../bends";
import { TILE } from "../geo";
import type { RealTile, RoadClass, TileNode, TilePoint, TileRoad, TileArea } from "../types";

export interface FxWay {
  cls: RoadClass;
  pts: [number, number][];
  width?: number;
  lanes?: number;
  oneWay?: boolean;
  bridge?: boolean;
  tunnel?: boolean;
  layer?: number;
  roundabout?: boolean;
  /** the surface's height along the whole way (s from its start), over the ground */
  lift?: (s: number) => number;
  name?: string;
}

/** the fixtures' bare ground: a gentle slope */
export const fxGround = (x: number, z: number): number => 3 + x * 0.0015 - z * 0.001;

/** cut ways into tiles' pieces */
export function makeTiles(ways: FxWay[], extra: { signals?: [number, number][]; points?: TilePoint[]; areas?: TileArea[] } = {}): Map<string, RealTile> {
  const key = (x: number, z: number) => `${Math.round(x * 100)},${Math.round(z * 100)}`;
  // the ways, with points added where they cross the tiles' edges, and each point's height
  interface W { w: FxWay; id: number; pts: [number, number][]; ys: number[] }
  const ws: W[] = ways.map((w, id) => {
    const pts: [number, number][] = [], ss: number[] = [];
    let s = 0;
    for (let k = 0; k < w.pts.length; k++) {
      const p = w.pts[k]!;
      if (k) {
        const q = w.pts[k - 1]!, cuts: number[] = [];
        for (const ax of [0, 1] as const) {
          const a = q[ax], b = p[ax];
          for (let e = Math.ceil(Math.min(a, b) / TILE); e * TILE < Math.max(a, b); e++) { const t = (e * TILE - a) / (b - a); if (t > 1e-6 && t < 1 - 1e-6) cuts.push(t); }
        }
        cuts.sort((a, b) => a - b);
        const l = Math.hypot(p[0] - q[0], p[1] - q[1]);
        for (const t of cuts) { pts.push([q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t]); ss.push(s + l * t); }
        s += l;
      }
      pts.push(p); ss.push(s);
    }
    const ys = pts.map((p, k) => fxGround(p[0], p[1]) + (w.lift ? w.lift(ss[k]!) : 0));
    return { w, id: 9000 + id, pts, ys };
  });
  // nodes: ends, shared points, points on a tile's edge
  const uses = new Map<string, number>();
  for (const w of ws) w.pts.forEach(p => uses.set(key(p[0], p[1]), (uses.get(key(p[0], p[1])) ?? 0) + 1));
  const onEdge = (p: [number, number]) => Math.abs(p[0] / TILE - Math.round(p[0] / TILE)) < 1e-6 || Math.abs(p[1] / TILE - Math.round(p[1] / TILE)) < 1e-6;
  const ids = new Map<string, number>(), nodeAt = new Map<number, { x: number; z: number; y: number; deg: number; ring: boolean; edge: boolean }>();
  const idOf = (p: [number, number], y: number) => { const k = key(p[0], p[1]); let id = ids.get(k); if (id === undefined) { id = 1 + ids.size; ids.set(k, id); nodeAt.set(id, { x: p[0], z: p[1], y, deg: 0, ring: false, edge: onEdge(p) }); } return id; };
  const pieces: { road: TileRoad; tile: string }[] = [];
  for (const w of ws) {
    let start = 0;
    for (let k = 1; k < w.pts.length; k++) {
      const p = w.pts[k]!, isNode = k === w.pts.length - 1 || (uses.get(key(p[0], p[1])) ?? 0) > 1 || onEdge(p);
      if (!isNode) continue;
      const pts = w.pts.slice(start, k + 1), ys = w.ys.slice(start, k + 1);
      const a = idOf(pts[0]!, ys[0]!), b = idOf(pts[pts.length - 1]!, ys[ys.length - 1]!);
      const mid = pts.length > 2 ? pts[1]! : [(pts[0]![0] + pts[1]![0]) / 2, (pts[0]![1] + pts[1]![1]) / 2];
      const tile = `${Math.floor(mid[0] / TILE)}_${Math.floor(mid[1] / TILE)}`;
      const lanes = w.w.lanes ?? (w.w.oneWay ? 2 : 2);
      const road: TileRoad = {
        way: w.id, cls: w.w.cls, name: w.w.name, width: w.w.width ?? lanes * 3.5, lanes, oneWay: !!w.w.oneWay || !!w.w.roundabout, speed: 16,
        bridge: !!w.w.bridge, tunnel: !!w.w.tunnel, layer: w.w.layer ?? (w.w.bridge ? 1 : w.w.tunnel ? -1 : 0), roundabout: !!w.w.roundabout, pts, ys, a, b,
      };
      pieces.push({ road, tile });
      nodeAt.get(a)!.deg++; nodeAt.get(b)!.deg++;
      if (w.w.roundabout) { nodeAt.get(a)!.ring = true; nodeAt.get(b)!.ring = true; }
      start = k;
    }
  }
  const sig = new Set((extra.signals ?? []).map(p => key(p[0], p[1])));
  const tiles = new Map<string, RealTile>();
  const tileOfKey = (k: string) => { let t = tiles.get(k); if (!t) { const [i, j] = k.split("_").map(Number) as [number, number]; t = { i, j, ground: 1, coast: [], roads: [], nodes: [], points: [], areas: [] }; tiles.set(k, t); } return t; };
  for (const p of pieces) tileOfKey(p.tile).roads.push(p.road);
  for (const [id, n] of nodeAt) {
    const node: TileNode = { id, x: n.x, z: n.z, y: n.y, kind: n.edge ? "edge" : n.deg === 1 ? "end" : n.ring ? "roundabout" : "junction", signals: sig.has(key(n.x, n.z)), degree: n.deg };
    // (a node on an edge is listed in the tiles either side; else in its own)
    for (const t of tiles.values()) {
      const x0 = t.i * TILE, z0 = t.j * TILE;
      if (n.x >= x0 - 1e-6 && n.x <= x0 + TILE + 1e-6 && n.z >= z0 - 1e-6 && n.z <= z0 + TILE + 1e-6 && (n.edge || (n.x < x0 + TILE && n.z < z0 + TILE))) t.nodes.push(node);
    }
  }
  for (const t of tiles.values()) {
    const x0 = t.i * TILE, z0 = t.j * TILE, inT = (x: number, z: number) => x >= x0 && x < x0 + TILE && z >= z0 && z < z0 + TILE;
    t.points = (extra.points ?? []).filter(p => inT(p.x, p.z));
    t.areas = (extra.areas ?? []).filter(a => a.ring.some(([x, z]) => inT(x, z)));
    // (as a tile read from its file)
    roundBends(t);
  }
  return tiles;
}

const line = (x0: number, z0: number, x1: number, z1: number, n = 1): [number, number][] => {
  const out: [number, number][] = [];
  for (let k = 0; k <= n; k++) out.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n]);
  return out;
};
/** a smooth bump 0 → h → 0 over [a, d], flat at h over [b, c] */
const ramp = (a: number, b: number, c: number, d: number, h: number) => (s: number) => {
  const sm = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  return h * (s < b ? sm((s - a) / (b - a)) : s > c ? 1 - sm((s - c) / (d - c)) : 1);
};

/** the composite fixture: tile (3, 2) and its neighbour (4, 2) */
export function fixtureTiles(): Map<string, RealTile> {
  const X = 3 * TILE, Z = 2 * TILE;
  const P = (pts: [number, number][]) => pts.map(([x, z]) => [x + X, z + Z] as [number, number]);
  const ways: FxWay[] = [];
  const signals: [number, number][] = [];
  // 1. a signalised crossroads of two dual carriageways (3 lanes each way), in town
  ways.push({ cls: "primary", oneWay: true, lanes: 3, width: 11, pts: P([[210, 380], [210, 210], [210, 190], [210, 20]]), name: "N" });
  ways.push({ cls: "primary", oneWay: true, lanes: 3, width: 11, pts: P([[190, 20], [190, 190], [190, 210], [190, 380]]), name: "S" });
  ways.push({ cls: "secondary", oneWay: true, lanes: 3, width: 11, pts: P([[20, 210], [190, 210], [210, 210], [380, 210]]), name: "E" });
  ways.push({ cls: "secondary", oneWay: true, lanes: 3, width: 11, pts: P([[380, 190], [210, 190], [190, 190], [20, 190]]), name: "W" });
  signals.push(...P([[190, 190], [190, 210], [210, 190], [210, 210]]));
  // 2. residential streets: a T junction, and a dead end with a turning circle
  ways.push({ cls: "residential", width: 7.5, pts: P(line(450, 150, 750, 150, 3)) });
  ways.push({ cls: "residential", width: 6.5, pts: P([[600, 150], [600, 220], [605, 300]]) });
  ways.push({ cls: "tertiary", width: 9, pts: P([[700, 150], [700, 40]]) });
  // 3. a roundabout (anticlockwise seen from above, north up), four streets in
  const rc: [number, number] = [600, 500], R = 26, ring: [number, number][] = [];
  for (let k = 0; k <= 32; k++) { const a = -k / 32 * Math.PI * 2; ring.push([rc[0] + Math.cos(a) * R, rc[1] + Math.sin(a) * R]); }
  ways.push({ cls: "secondary", roundabout: true, lanes: 2, width: 8, pts: P(ring) });
  for (const k of [0, 8, 16, 24]) {
    const p = ring[k]!, dx = p[0] - rc[0], dz = p[1] - rc[1], l = Math.hypot(dx, dz);
    ways.push({ cls: "secondary", lanes: 2, width: 10, pts: P([p, [p[0] + dx / l * 140, p[1] + dz / l * 140]]) });
  }
  // 4. a motorway (two carriageways, 4 lanes), a primary road over it on a bridge, and slip roads
  // (right-hand traffic: the carriageway going east is the southern one)
  ways.push({ cls: "motorway", oneWay: true, lanes: 4, width: 15, pts: P([[20, 812], [150, 812], [450, 812], [700, 812]]), name: "eastbound" });
  ways.push({ cls: "motorway", oneWay: true, lanes: 4, width: 15, pts: P([[700, 790], [450, 790], [150, 790], [20, 790]]), name: "westbound" });
  const crossLift = ramp(60, 170, 230, 330, 8.5);
  ways.push({ cls: "primary", lanes: 4, width: 13, pts: P(line(300, 600, 300, 965, 73)), lift: crossLift, name: "cross" });
  // (an off-ramp leaves the eastbound carriageway to its right and climbs to the cross road; an on-ramp comes down from it onto the westbound one)
  const offEnd = crossLift(305), onStart = crossLift(100);
  ways.push({ cls: "motorway_link", oneWay: true, lanes: 1, width: 5.5, pts: P([[150, 812], [200, 822], [250, 850], [285, 882], [300, 905]]), lift: s => Math.min(1, s / 190) * offEnd, name: "off-ramp" });
  ways.push({ cls: "motorway_link", oneWay: true, lanes: 1, width: 5.5, pts: P([[300, 700], [280, 725], [245, 760], [200, 782], [150, 790]]), lift: s => Math.max(0, 1 - s / 175) * onStart, name: "on-ramp" });
  // 5. an underpass: a road down under a street that runs on into the next tile
  ways.push({ cls: "trunk", lanes: 2, oneWay: false, width: 10, pts: P(line(850, 560, 850, 940, 19)), lift: s => -ramp(70, 160, 220, 310, 7.2)(s), name: "under" });
  ways.push({ cls: "secondary", lanes: 2, width: 9, pts: P(line(700, 750, 1150, 760, 6)), name: "over" });
  // 6. a curving coast road (Gulf Road): the cross road ends on it
  const coast: [number, number][] = [];
  for (let x = 0; x <= 600; x += 25) coast.push([x, 965 + 12 * Math.sin(x / 90) * (x === 300 ? 0 : 1)]);
  ways.push({ cls: "primary", lanes: 4, width: 14, pts: P(coast), name: "Gulf Road" });
  // 7. a residential grid (as in Rumaithiya)
  for (let z = 440; z <= 620; z += 45) ways.push({ cls: "residential", width: 7, pts: P(line(30, z, 380, z, 7)) });
  for (let x = 30; x <= 380; x += 50) ways.push({ cls: "residential", width: 7, pts: P(line(x, 440, x, 620, 4)) });
  const points: TilePoint[] = [
    { kind: "turning_circle", x: X + 605, z: Z + 300 },
    { kind: "crossing", x: X + 525, z: Z + 150 },
    { kind: "stop", x: X + 600, z: Z + 160 },
  ];
  const areas: TileArea[] = [
    { kind: "commercial", ring: P([[0, 0], [400, 0], [400, 400], [0, 400]]) },
    { kind: "residential", ring: P([[420, 0], [1000, 0], [1000, 700], [420, 700]]) },
    { kind: "residential", ring: P([[0, 420], [400, 420], [400, 650], [0, 650]]) },
  ];
  return makeTiles(ways, { signals, points, areas });
}
