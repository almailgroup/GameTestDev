/**
 * Real-size Kuwait: a small made-up world in the street tiles' own format, for working on the
 * streaming world before the real tiles exist (`?world=real&fixture=1`) and for the tests. Round
 * the spawn by the Kuwait Towers: a coastline (land to the south), a Gulf Road along it, a crossroads,
 * a road bridged over another (ramps up and down), a roundabout, an island off the shore, and a land
 * border to the west.
 */
import { TILE, tileKey, toWorld } from "./geo";
import { TerrainGrid, type RealOverview } from "./tiles";
import type { NodeKind, RealIndex, RealTile, RoadClass, TileNode, TileRoad } from "./types";
import { fbm } from "./ground";

/** the spawn on Gulf Road by the Kuwait Towers */
export const SPAWN = toWorld(29.3895, 48.001);

/** the made-up coast's line: z of the shore at x (the sea is north of it, at smaller z) */
export function fixtureCoastZ(x: number): number {
  const [sx, sz] = SPAWN;
  return sz - 70 + 110 * (Math.sin(x / 600) - Math.sin(sx / 600)) + 30 * (Math.sin(x / 170) - Math.sin(sx / 170));
}

/** the island off the shore: centre and radius */
export const ISLE = { x: SPAWN[0] + 900, z: SPAWN[1] - 700, r: 140 };

/** the made-up bare ground: low land rising gently inland, the sea floor falling away offshore */
export function fixtureBare(x: number, z: number): number {
  const c = fixtureCoastZ(x), off = z - c;
  const d = Math.hypot(x - ISLE.x, z - ISLE.z);
  if (d < ISLE.r + 60) return Math.max(-3, 2.2 - (d / ISLE.r) * 2.6);
  if (off < 0) return 1.0 + off * 0.02;
  return 1.2 + off * 0.0025 + 2.5 * (fbm(x / 2400, z / 2400) - 0.5);
}

/** a TerrainGrid that answers with the made-up ground */
export class FixtureGrid extends TerrainGrid {
  constructor(index: RealIndex) { super(index.terrain, new Float32Array(1)); }
  override heightAt(x: number, z: number): number { return fixtureBare(x, z); }
}

interface Line { pts: [number, number][]; ys: number[]; road?: Omit<TileRoad, "pts" | "ys" | "a" | "b"> }

/**
 * Cut a line at every tile edge it crosses (the point on the edge shared by both pieces), each piece
 * in the tile its middle is in.
 */
export function cutIntoTiles(pts: [number, number][], ys: number[]): { i: number; j: number; pts: [number, number][]; ys: number[] }[] {
  const out: { i: number; j: number; pts: [number, number][]; ys: number[] }[] = [];
  let cur: { i: number; j: number; pts: [number, number][]; ys: number[] } | null = null;
  const push = (a: [number, number], ya: number, b: [number, number], yb: number) => {
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, i = Math.floor(mx / TILE), j = Math.floor(mz / TILE);
    if (!cur || cur.i !== i || cur.j !== j) { cur = { i, j, pts: [a], ys: [ya] }; out.push(cur); }
    cur.pts.push(b); cur.ys.push(yb);
  };
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k]!, b = pts[k + 1]!, ya = ys[k]!, yb = ys[k + 1]!;
    const cuts: { t: number; p: [number, number] }[] = [];
    for (const axis of [0, 1] as const) {
      const lo = Math.min(a[axis], b[axis]), hi = Math.max(a[axis], b[axis]);
      for (let m = Math.floor(lo / TILE) + 1; m * TILE < hi; m++) {
        const t = (m * TILE - a[axis]) / (b[axis] - a[axis]);
        const p: [number, number] = axis === 0 ? [m * TILE, a[1] + (b[1] - a[1]) * t] : [a[0] + (b[0] - a[0]) * t, m * TILE];
        cuts.push({ t, p });
      }
    }
    cuts.sort((p, q) => p.t - q.t);
    let pa = a, pya = ya;
    for (const c of cuts) { const yc = ya + (yb - ya) * c.t; push(pa, pya, c.p, yc); pa = c.p; pya = yc; }
    push(pa, pya, b, yb);
  }
  return out;
}

const ROAD = (cls: RoadClass, width: number, lanes: number, speed: number, extra: Partial<TileRoad> = {}): Omit<TileRoad, "pts" | "ys" | "a" | "b"> =>
  ({ way: 0, cls, width, lanes, oneWay: false, speed, bridge: false, tunnel: false, layer: 0, roundabout: false, ...extra });

/** every made-up road, before it's cut into tiles */
function fixtureLines(): Line[] {
  const lines: Line[] = [];
  const gulfZ = (x: number) => fixtureCoastZ(x) + 70;
  const ground = (pts: [number, number][]) => pts.map(([x, z]) => fixtureBare(x, z));
  const range = (a: number, b: number, step: number) => { const o: number[] = []; for (let v = a; step > 0 ? v <= b : v >= b; v += step) o.push(v); return o; };
  // Gulf Road, west to east, split where the crossroads' road leaves it
  const X = 2600;
  const gw = range(-3000, X, 25).map(x => [x, gulfZ(x)] as [number, number]), ge = range(X, 8000, 25).map(x => [x, gulfZ(x)] as [number, number]);
  for (const p of [gw, ge]) lines.push({ pts: p, ys: ground(p), road: ROAD("trunk", 14, 4, 22, { name: "Arabian Gulf Street", nameAr: "شارع الخليج العربي", ref: "25" }) });
  // a road south from it to a crossroads, and on
  const top = gulfZ(X), cross = -1000;
  const ns1 = [[X, top] as [number, number], ...range(Math.ceil(top / 25) * 25, cross, 25).filter(z => z > top + 1).map(z => [X, z] as [number, number])];
  const ns2 = range(cross, 1200, 25).map(z => [X, z] as [number, number]);
  for (const p of [ns1, ns2]) lines.push({ pts: p, ys: ground(p), road: ROAD("secondary", 10, 2, 16, { name: "Fixture Street" }) });
  // the crossing road, west of the crossroads and east of it to a roundabout
  const R = 30, RX = 3600;
  const ew1 = range(1000, X, 25).map(x => [x, cross] as [number, number]);
  const ew2 = [...range(X, RX - R - 5, 25).map(x => [x, cross] as [number, number]), [RX - R, cross] as [number, number]];
  const ew3 = [[RX + R, cross] as [number, number], ...range(RX + R + 20, 5200, 25).map(x => [x, cross] as [number, number])];
  for (const p of [ew1, ew2, ew3]) lines.push({ pts: p, ys: ground(p), road: ROAD("tertiary", 8, 2, 14) });
  // the roundabout: four arcs between its four entries (anticlockwise as seen on the map: in the
  // world's x east, z south, that's clockwise)
  for (let q = 0; q < 4; q++) {
    const arc: [number, number][] = [];
    for (let s = 0; s <= 12; s++) { const a = Math.PI - (q * Math.PI) / 2 - (s / 12) * (Math.PI / 2); arc.push([RX + Math.cos(a) * R, cross + Math.sin(a) * R]); }
    // (the ends exactly at the entries)
    for (const e of [0, 12]) { const p = arc[e]!; p[0] = Math.round(p[0] * 1e6) / 1e6; p[1] = Math.round(p[1] * 1e6) / 1e6; }
    lines.push({ pts: arc, ys: ground(arc), road: ROAD("tertiary", 8, 1, 10, { oneWay: true, roundabout: true }) });
  }
  // a spoke south from the roundabout
  const sp = [[RX, cross + R] as [number, number], ...range(cross + R + 20, -200, 25).map(z => [RX, z] as [number, number])];
  lines.push({ pts: sp, ys: ground(sp), road: ROAD("residential", 7, 2, 11) });
  // a road bridged over the crossroads' road: ramps up and down, the deck between
  const BZ = -300, DECK = fixtureBare(X, BZ) + 6.5;
  const ramp = (a: number, b: number, up: boolean) => {
    const p = range(a, b, 25).map(x => [x, BZ] as [number, number]);
    return { p, ys: p.map(([x, z], k) => { const t = k / (p.length - 1), g = fixtureBare(x, z); return g + (DECK - g) * (up ? t : 1 - t); }) };
  };
  const w0 = range(1500, 2250, 25).map(x => [x, BZ] as [number, number]);
  lines.push({ pts: w0, ys: ground(w0), road: ROAD("primary", 12, 4, 19, { name: "Fixture Flyover" }) });
  const up = ramp(2250, 2450, true), down = ramp(2750, 2950, false);
  lines.push({ pts: up.p, ys: up.ys, road: ROAD("primary", 12, 4, 19, { name: "Fixture Flyover" }) });
  const deck = range(2450, 2750, 25).map(x => [x, BZ] as [number, number]);
  lines.push({ pts: deck, ys: deck.map(() => DECK), road: ROAD("primary", 12, 4, 19, { name: "Fixture Flyover", bridge: true, layer: 1 }) });
  lines.push({ pts: down.p, ys: down.ys, road: ROAD("primary", 12, 4, 19, { name: "Fixture Flyover" }) });
  const w1 = range(2950, 3700, 25).map(x => [x, BZ] as [number, number]);
  lines.push({ pts: w1, ys: ground(w1), road: ROAD("primary", 12, 4, 19, { name: "Fixture Flyover" }) });
  return lines;
}

/** the coastline: the mainland's (east to west, land on the left) and the island's (a loop) */
function fixtureCoasts(): [number, number][][] {
  const main: [number, number][] = [];
  for (let x = 9000; x >= -6000; x -= 20) main.push([x, fixtureCoastZ(x)]);
  const isle: [number, number][] = [];
  // (land on the left going round: on the map, anticlockwise; in x east, z south, the angle falls)
  for (let s = 0; s <= 48; s++) { const a = -(s / 48) * Math.PI * 2; isle.push([ISLE.x + Math.cos(a) * ISLE.r, ISLE.z + Math.sin(a) * ISLE.r]); }
  isle[48] = isle[0]!;
  return [main, isle];
}

export interface Fixture {
  index: RealIndex;
  tiles: Map<string, RealTile>;
  overview: RealOverview;
  grid: TerrainGrid;
}

let made: Fixture | null = null;

/** the made-up world (made once) */
export function makeFixture(): Fixture {
  if (made) return made;
  const tiles = new Map<string, RealTile>();
  const tile = (i: number, j: number): RealTile => {
    const k = tileKey(i, j);
    let t = tiles.get(k);
    if (!t) { t = { i, j, ground: 1, coast: [], roads: [], nodes: [], points: [], areas: [] }; tiles.set(k, t); }
    return t;
  };
  // the nodes: wherever a piece starts or ends (the same id for the same point)
  const ids = new Map<string, TileNode>();
  const node = (p: [number, number], y: number, kind: NodeKind): number => {
    const k = `${p[0]},${p[1]}`;
    let n = ids.get(k);
    if (!n) { n = { id: ids.size + 1, x: p[0], z: p[1], y, kind, signals: false, degree: 0 }; ids.set(k, n); tile(Math.floor(p[0] / TILE), Math.floor(p[1] / TILE)).nodes.push(n); }
    else if (kind === "junction" || (kind === "roundabout" && n.kind !== "junction")) n.kind = kind;
    n.degree++;
    return n.id;
  };
  let way = 1000;
  const overview: RealOverview = { roads: [] };
  for (const l of fixtureLines()) {
    const r = l.road!;
    way++;
    overview.roads.push({ cls: r.cls, name: r.name, ref: r.ref, pts: l.pts });
    const pieces = cutIntoTiles(l.pts, l.ys);
    pieces.forEach((p, k) => {
      const first = k === 0, last = k === pieces.length - 1;
      const a = node(p.pts[0]!, p.ys[0]!, first ? (r.roundabout ? "roundabout" : "junction") : "edge");
      const b = node(p.pts[p.pts.length - 1]!, p.ys[p.ys.length - 1]!, last ? (r.roundabout ? "roundabout" : "junction") : "edge");
      tile(p.i, p.j).roads.push({ ...r, way, pts: p.pts, ys: p.ys, a, b });
    });
  }
  // (a node only one piece reaches is a road's end)
  for (const n of ids.values()) if (n.degree === 1 && n.kind !== "edge") n.kind = "end";
  // the coast, cut into the tiles
  for (const c of fixtureCoasts()) for (const p of cutIntoTiles(c, c.map(() => 0))) tile(p.i, p.j).coast.push(p.pts);
  // street lamps along Gulf Road, a park by the towers
  for (const t of tiles.values()) for (const r of t.roads) if (r.cls === "trunk") r.pts.forEach(([x, z], k) => { if (k % 2 === 0) t.points.push({ kind: "street_lamp", x, z: z + r.width / 2 + 1.5 }); });
  {
    const [sx, sz] = SPAWN, t = tile(Math.floor(sx / TILE), Math.floor(sz / TILE));
    t.areas.push({ kind: "park", name: "Fixture Park", ring: [[sx - 60, sz + 30], [sx + 60, sz + 30], [sx + 60, sz + 110], [sx - 60, sz + 110]] });
  }
  // every tile's ground, from the made-up shore (and its island)
  const ground: [number, number, 0 | 1 | 2][] = [];
  const I0 = -6, I1 = 10, J0 = -8, J1 = 5;
  const landAt = (x: number, z: number) => z > fixtureCoastZ(x) || Math.hypot(x - ISLE.x, z - ISLE.z) < ISLE.r;
  for (let j = J0; j <= J1; j++) for (let i = I0; i <= I1; i++) {
    let land = 0, n = 0;
    for (let b = 0; b <= 10; b++) for (let a = 0; a <= 10; a++) { n++; if (landAt((i + a / 10) * TILE, (j + b / 10) * TILE)) land++; }
    const t = tiles.get(tileKey(i, j));
    const g: 0 | 1 | 2 = t?.coast.length ? 2 : land === n ? 1 : land === 0 ? 0 : 2;
    if (t) t.ground = g;
    ground.push([i, j, g]);
  }
  const index: RealIndex = {
    version: 1, tile: TILE, origin: { lat: 29.3727, lon: 47.9758 },
    tiles: [...tiles.values()].map(t => [t.i, t.j, 0, t.roads.length]),
    ground,
    terrain: { x0: I0 * TILE, z0: J0 * TILE, cell: 100, n: (I1 - I0 + 1) * 10, m: (J1 - J0 + 1) * 10 },
    borders: [[[I0 * TILE + 500, J0 * TILE], [I0 * TILE + 500, (J1 + 1) * TILE]]],
  };
  made = { index, tiles, overview, grid: new FixtureGrid(index) };
  return made;
}
