/**
 * The street builder's plan of a tile, before any mesh: each road piece in the tile's own frame, what
 * it stands on along its length (the ground, a bridge, a cutting, an embankment), how each of its ends
 * is finished (cut back to a junction, mitred into the next piece, run on past the tile's edge, a dead
 * end), the junctions' corners, the medians between carriageways side by side, and the roundabouts'
 * islands. The ground's corridors and the meshes are both made from it, so they agree.
 */
import { TILE } from "../geo";
import type { RealTile, TileNode, TileRoad } from "../types";
import { withBeside } from "./beside";
import { Grid } from "./grid";
import { hash, KERB_W, styleOf, TOWN, type Style } from "./style";

export type P2 = [number, number];

/** what a stretch of road stands on */
export const Seg = { Ground: 0, Deck: 1, Cut: 2, Bank: 3 } as const;

export interface End {
  kind: "junction" | "join" | "dead" | "edge" | "open";
  node: TileNode | null;
  /** how far back from the node the road's own ribbon starts (the rest is the junction's), m */
  t: number;
  /** the cross-section's direction at the end (unit, pointing to the road's right), when not square to it */
  cut: P2 | null;
  /** how far the ribbon runs on past the end (past the tile's edge: it's cut off there) */
  ext: number;
  /** a turning circle at a dead end: its radius */
  circle: number;
  /** half its width right at the end, where it runs on into a narrower piece (else `h`), and how far in it's back to its own */
  half: number;
  taper: number;
}

export interface Rd {
  idx: number;
  r: TileRoad;
  st: Style;
  /** the centre line in the tile's frame, and the surface's height at each point */
  pts: P2[];
  ys: number[];
  /** how far along each point is */
  len: number[];
  L: number;
  h: number;
  /** kerbs and pavements (else sand or gravel shoulders) */
  urban: boolean;
  /** a town's round it (a service road's never `urban`: it has no kerbs) */
  inTown: boolean;
  /** what each segment (point k to k + 1) stands on (Seg) */
  seg: Uint8Array;
  ends: [End, End];
  /** the band's place along (for the shader and the dashes' rhythm) at s = 0 */
  anchor: number;
}

export interface Arm {
  rd: Rd;
  /** which end of the piece is at the junction */
  end: 0 | 1;
  /** the way out from the node (unit), its angle */
  d: P2;
  theta: number;
  h: number;
  /** cut back this far */
  t: number;
  /** where its node is (a cluster's arms start at different nodes) */
  ox: number;
  oz: number;
  /** the arm it carries straight on as, through the junction */
  on?: Arm;
}

/** the corner between two arms: a curb's curve (arc points from one arm's edge to the next's) or a rounded outside of a bend */
export interface Corner {
  /** the corner's outline, from the first arm's edge round to the next one's (x, z, y each) */
  pts: [number, number, number][];
  kind: "fillet" | "round";
  /** it's between arm i and arm i + 1 (round the node, anticlockwise) */
  i: number;
  /** where it leaves arm i's edge and meets arm i + 1's: how far out along each from its node */
  sa: number;
  sb: number;
}

export interface Junction {
  node: TileNode;
  x: number;
  z: number;
  y: number;
  arms: Arm[];
  corners: Corner[];
  rank: number;
  /** on a bridge (needs a deck under it) */
  deck: boolean;
  /** how far out the corners reach from each arm's line (for the ground under it) */
  reach: number[];
  /** the short pieces between the nodes of a cluster of junctions: wholly the junction's */
  inner: Rd[];
}

export interface Median {
  owner: Rd;
  other: Rd;
  /** to the owner's right (1) or left (-1) */
  side: 1 | -1;
  /** samples: s along the owner, inner and outer offsets from its centre line (positive: the side's way), heights at each */
  s: number[];
  o0: number[];
  o1: number[];
  y0: number[];
  y1: number[];
  /** a raised, kerbed median (town) or flush sand (a motorway's) */
  raised: boolean;
  /** a concrete barrier down its middle */
  barrier: boolean;
}

export interface Island {
  /** its outline (anticlockwise, x, z), its height in the middle, and how that rises along x and z (its ring's: a roundabout on a slope leans) */
  ring: P2[];
  y: number;
  gx: number;
  gz: number;
  cx: number;
  cz: number;
  r: number;
}

export interface Layout {
  tile: RealTile;
  ox: number;
  oz: number;
  rds: Rd[];
  junctions: Junction[];
  medians: Median[];
  islands: Island[];
  nodes: Map<number, TileNode>;
  hasGround: boolean;
}

/** how far from its line a road's ground is its own: no other road's bank comes up there (its pavement too; of a shoulder, the part by the road) */
export const clearOf = (rd: Rd): number => rd.h + (rd.urban ? KERB_W + rd.st.side : rd.st.side ? 1.2 : 0.3);

const service = (rd: Rd) => rd.r.cls === "service";

const lengths = (pts: P2[]): number[] => { const o = [0]; for (let i = 1; i < pts.length; i++) o.push(o[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])); return o; };

/** the point s along a line, and its direction there: x, z, dx, dz, segment */
export function at(pts: P2[], len: number[], s: number): [number, number, number, number, number] {
  const n = pts.length;
  let i = 1;
  if (s <= 0) i = 1; else if (s >= len[n - 1]!) i = n - 1; else { let lo = 1, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (len[m]! < s) lo = m + 1; else hi = m; } i = lo; }
  const a = pts[i - 1]!, b = pts[i]!, l = len[i]! - len[i - 1]! || 1, t = (s - len[i - 1]!) / l;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l, i - 1];
}
/** half a piece's width s along it (drawn in to a narrower one's where it runs on into that) */
export function halfAt(rd: Rd, s: number): number {
  const [a, b] = rd.ends;
  let h = rd.h;
  if (s < a.taper) h = Math.min(h, a.half + (rd.h - a.half) * ease(s / a.taper));
  if (rd.L - s < b.taper) h = Math.min(h, b.half + (rd.h - b.half) * ease((rd.L - s) / b.taper));
  return h;
}
const ease = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
/** a bend's point so near s that a cross-section there would run across the bend's own: how far along it is, or null */
export function bendBy(rd: Rd, s: number): number | null {
  const { pts, len } = rd;
  for (let k = 1; k < pts.length - 1; k++) {
    const d = Math.abs(len[k]! - s);
    if (d > 2) continue;
    const a = pts[k - 1]!, b = pts[k]!, c = pts[k + 1]!, ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1];
    if (d < rd.h * Math.tan(Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)) / 2) * 1.5 + 0.08) return len[k]!;
  }
  return null;
}
/** the height s along a piece (straight on past its ends) */
export function yAt(rd: Rd, s: number): number {
  const { len, ys } = rd, n = ys.length;
  if (n < 2) return ys[0] ?? 0;
  // (past an end by how it lies over its last stretch of some length: half a metre's worth of slope says nothing, and the next tile goes by its own side's)
  const L = len[n - 1]!;
  if (s < 0) { let k = 1; while (k < n - 1 && len[k]! < 6) k++; return ys[0]! + (ys[k]! - ys[0]!) * s / (len[k]! || 1); }
  if (s > L) { let k = n - 2; while (k > 0 && L - len[k]! < 6) k--; return ys[n - 1]! + (ys[n - 1]! - ys[k]!) * (s - L) / (L - len[k]! || 1); }
  let i = 1;
  if (s <= 0) i = 1; else if (s >= len[n - 1]!) i = n - 1; else { let lo = 1, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (len[m]! < s) lo = m + 1; else hi = m; } i = lo; }
  const l = len[i]! - len[i - 1]! || 1, t = (s - len[i - 1]!) / l;
  return ys[i - 1]! + (ys[i]! - ys[i - 1]!) * t;
}

function inRing(ring: [number, number][], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!, [xj, zj] = ring[j]!;
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** how big a dead end's turning circle is, on a street so wide */
export const turningRadius = (width: number): number => Math.max(Math.max(1.2, width / 2) + 3.5, 7);

/**
 * Which of a tile's roads are in town (kerbs and pavements beside them): where there are streets about
 * (the map has few town areas: a stretch of the tile, 250 m square, with 600 m or more of streets in it or
 * next to it is town). (From the roads alone: cheap enough to do as a tile's buildings are sent to be drawn.)
 */
export function urbanRoads(tile: RealTile): boolean[] {
  const ox = tile.i * TILE, oz = tile.j * TILE;
  const towns = tile.areas.filter(a => TOWN.has(a.kind));
  const mid = (r: TileRoad): [number, number, number] => {
    let L = 0;
    for (let k = 1; k < r.pts.length; k++) L += Math.hypot(r.pts[k]![0] - r.pts[k - 1]![0], r.pts[k]![1] - r.pts[k - 1]![1]);
    let acc = 0;
    for (let k = 1; k < r.pts.length; k++) {
      const a = r.pts[k - 1]!, b = r.pts[k]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (acc + l >= L / 2 && l > 0) { const t = (L / 2 - acc) / l; return [a[0] + (b[0] - a[0]) * t - ox, a[1] + (b[1] - a[1]) * t - oz, L]; }
      acc += l;
    }
    return [r.pts[0]![0] - ox, r.pts[0]![1] - oz, L];
  };
  const N = 4, cell = TILE / N, dens = new Float64Array(N * N);
  const ci = (x: number, z: number) => Math.min(N - 1, Math.max(0, Math.floor(x / cell))) + N * Math.min(N - 1, Math.max(0, Math.floor(z / cell)));
  for (const r of tile.roads) if (!styleOf(r.cls).fast && r.cls !== "service") for (let k = 0; k + 1 < r.pts.length; k++) {
    const a = r.pts[k]!, b = r.pts[k + 1]!;
    dens[ci((a[0] + b[0]) / 2 - ox, (a[1] + b[1]) / 2 - oz)] += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return tile.roads.map(r => {
    const st = styleOf(r.cls);
    if (st.fast || r.cls === "service" || r.pts.length < 2) return false;
    const [mx, mz] = mid(r);
    if (r.cls === "residential" || r.cls === "living_street" || towns.some(a => inRing(a.ring, mx + ox, mz + oz))) return true;
    const c = ci(mx, mz), cx = c % N, cz = (c / N) | 0;
    let m = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const x = cx + dx, z = cz + dz; if (x >= 0 && z >= 0 && x < N && z < N) m = Math.max(m, dens[x + N * z]! * (dx || dz ? 0.7 : 1)); }
    return m >= 600;
  });
}

const cache = new WeakMap<RealTile, Layout>();

/** which of a tile's roads are in town, worked out once */
const towns = new WeakMap<RealTile, boolean[]>();
const inTown = (tile: RealTile): boolean[] => { let u = towns.get(tile); if (!u) towns.set(tile, u = urbanRoads(tile)); return u; };

const wide = new WeakMap<RealTile, { near: readonly RealTile[]; lay: Layout }>();
/** the plan of a tile and of what reaches into it from its neighbours (`near`, those there are): what its streets are laid by. `layout`'s is its own roads' alone */
export function layoutBeside(tile: RealTile, near: readonly RealTile[], ground: (x: number, z: number) => number): Layout {
  if (!near.length) return layout(tile, ground);
  const was = wide.get(tile);
  if (was && was.near.length === near.length && was.near.every((t, k) => t === near[k])) return was.lay;
  const { tile: all, from } = withBeside(tile, near), at = new Map<RealTile, number>();
  // (whether a road's in town goes by what's round it in its own tile: the same whichever tile it's laid from)
  const urban = from.map(t => { const k = at.get(t) ?? 0; at.set(t, k + 1); return t === tile ? inTown(t)[k]! : false; });
  all.roads.forEach((r, k) => { if (from[k] !== tile) urban[k] = inTown(from[k]!)[from[k]!.roads.indexOf(r)]!; });
  const lay = plan(all, ground, urban);
  wide.set(tile, { near: near.slice(), lay });
  return lay;
}

/** the plan of a tile (made once; with the bare ground's height if known, without it from the roads' tags) */
export function layout(tile: RealTile, ground?: (x: number, z: number) => number): Layout {
  const was = cache.get(tile);
  if (was && (was.hasGround || !ground)) return was;
  const lay = plan(tile, ground);
  cache.set(tile, lay);
  return lay;
}

function plan(tile: RealTile, ground?: (x: number, z: number) => number, town: boolean[] = inTown(tile)): Layout {
  const ox = tile.i * TILE, oz = tile.j * TILE;
  const nodes = new Map<number, TileNode>();
  for (const n of tile.nodes) nodes.set(n.id, n);
  const rds: Rd[] = [];
  for (const [k0, r] of tile.roads.entries()) {
    if (r.pts.length < 2) continue;
    // (points closer than 5 cm are one)
    const pts: P2[] = [], ys: number[] = [];
    for (let k = 0; k < r.pts.length; k++) {
      const p = r.pts[k]!, q: P2 = [p[0] - ox, p[1] - oz];
      const last = pts[pts.length - 1];
      if (last && Math.hypot(q[0] - last[0], q[1] - last[1]) < 0.05) { if (k === r.pts.length - 1) { pts[pts.length - 1] = q; ys[ys.length - 1] = r.ys[k]!; } continue; }
      pts.push(q); ys.push(r.ys[k] ?? 0);
    }
    if (pts.length < 2) continue;
    simplify(pts, ys);
    const st = styleOf(r.cls), len = lengths(pts), L = len[len.length - 1]!;
    const urban = town[k0]!;
    const h = Math.max(1.2, r.width / 2);
    const end = (): End => ({ kind: "open", node: null, t: 0, cut: null, ext: 0, circle: 0, half: h, taper: 0 });
    rds.push({ idx: rds.length, r, st, pts, ys, len, L, h, urban, inTown: urban, seg: new Uint8Array(pts.length - 1), ends: [end(), end()], anchor: 0 });
  }

  // what each stretch stands on
  for (const rd of rds) {
    const { r, pts, ys, seg } = rd;
    const elev = ground ? pts.map((p, k) => ys[k]! - ground(p[0] + ox, p[1] + oz)) : null;
    for (let k = 0; k < seg.length; k++) {
      if (r.bridge) seg[k] = Seg.Deck;
      else if (elev) {
        const e0 = elev[k]!, e1 = elev[k + 1]!;
        seg[k] = Math.max(e0, e1) > 4 ? Seg.Deck : r.tunnel || Math.min(e0, e1) < -1 ? Seg.Cut : Math.max(e0, e1) > 0.4 ? Seg.Bank : Seg.Ground;
      } else seg[k] = r.tunnel || r.layer < 0 ? Seg.Cut : r.layer > 0 ? Seg.Bank : Seg.Ground;
    }
  }
  overCuts(rds);
  // (a service road's in town where the streets round it are)
  const streets = new Grid(100), about: number[] = [];
  rds.forEach((rd, k) => { if (rd.urban) for (const p of rd.pts) streets.add(k, { x0: p[0], z0: p[1], x1: p[0], z1: p[1] }); });
  for (const rd of rds) if (service(rd)) { const p = rd.pts[rd.pts.length >> 1]!; rd.inTown = streets.query({ x0: p[0] - 90, z0: p[1] - 90, x1: p[0] + 90, z1: p[1] + 90 }, about).length > 0; }

  // the ends
  const armsAt = new Map<number, { rd: Rd; end: 0 | 1 }[]>();
  for (const rd of rds) for (const end of [0, 1] as const) {
    const id = end ? rd.r.b : rd.r.a;
    (armsAt.get(id) ?? armsAt.set(id, []).get(id)!).push({ rd, end });
  }
  const junctions: Junction[] = [];
  const turning = tile.points.filter(p => p.kind === "turning_circle").map(p => [p.x - ox, p.z - oz] as P2);
  for (const [id, all] of armsAt) {
    let list = all;
    const node = nodes.get(id) ?? null;
    const first = list[0]!, fp = first.end ? first.rd.pts[first.rd.pts.length - 1]! : first.rd.pts[0]!;
    const onEdge = Math.min(Math.abs(fp[0]), Math.abs(fp[0] - TILE), Math.abs(fp[1]), Math.abs(fp[1] - TILE)) < 0.05;
    if (list.length === 1) {
      const e = first.rd.ends[first.end];
      e.node = node;
      if (onEdge || node?.kind === "edge") { e.kind = "edge"; e.ext = edgeExt(first.rd, first.end, fp); }
      else if (!node || node.degree <= 1 || node.kind === "end") {
        e.kind = "dead";
        const tc = turning.find(p => Math.hypot(p[0] - fp[0], p[1] - fp[1]) < 6);
        if (tc) e.circle = turningRadius(first.rd.r.width);
      }
      continue;
    }
    // a service road (a drive, a car park's aisle) that comes into a street's node only abuts it: the
    // street's pieces meet as if it weren't there, and its ribbon runs on to the node, under the
    // street's asphalt (cut away there)
    if (list.filter(a => !service(a.rd)).length >= 2) {
      for (const a of list) if (service(a.rd)) a.rd.ends[a.end].node = node;
      list = list.filter(a => !service(a.rd));
    }
    const arms = list.map(({ rd, end }) => arm(rd, end));
    if (arms.length === 2) {
      const [a1, a2] = arms as [Arm, Arm];
      if (off(a1, a2) < 35 * Math.PI / 180 && Math.abs(a1.h - a2.h) <= WIDEN) {
        joined(a1, a2);
        for (const a of arms) { const e = a.rd.ends[a.end]; e.kind = "join"; e.node = node; }
        continue;
      }
    }
    through(arms);
    junctions.push(junction([node], arms, [], fp));
  }
  // junctions so close their cut-backs overlap (four nodes where two dual carriageways cross, a
  // slip road's ends by a roundabout …) are one: planned again together
  clusters(junctions);
  for (const rd of rds) rd.anchor = anchorOf(rd, ox, oz);

  const medians = findMedians(rds);
  const islands = findIslands(rds);
  return { tile, ox, oz, rds, junctions, medians, islands, nodes, hasGround: !!ground };
}

/** a road's end at the tile's edge runs on past it far enough for its slanted end to fill the edge */
function edgeExt(rd: Rd, end: 0 | 1, p: P2): number {
  const n = rd.pts.length, q = end ? rd.pts[n - 2]! : rd.pts[1]!;
  const dx = p[0] - q[0], dz = p[1] - q[1], l = Math.hypot(dx, dz) || 1;
  // (the edge's normal: across x = 0 / TILE, or z)
  const onX = Math.min(Math.abs(p[0]), Math.abs(p[0] - TILE)) < Math.min(Math.abs(p[1]), Math.abs(p[1] - TILE));
  const c = Math.abs(onX ? dx / l : dz / l);
  return Math.min(40, rd.h * Math.sqrt(Math.max(0, 1 - c * c)) / Math.max(c, 0.05) + 1.5);
}

/** two pieces whose widths differ by no more than this (each side, m) run on into each other, the wider drawn in to the narrower */
const WIDEN = 3.6;

/** the way a piece leaves its end (unit, out from the node) */
function out(rd: Rd, end: 0 | 1): P2 {
  const n = rd.pts.length, a = end ? rd.pts[n - 1]! : rd.pts[0]!, b = end ? rd.pts[n - 2]! : rd.pts[1]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}
/** how far from straight on the one's end is from the other's (an angle) */
function off(a: Arm, b: Arm): number {
  const u = out(a.rd, a.end), v = out(b.rd, b.end);
  return Math.PI - Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
}

/** two arms that are one road going on: both end on the same cross-section, square to the way between them, at the narrower one's width */
function joined(a1: Arm, a2: Arm): void {
  const u = out(a1.rd, a1.end), v = out(a2.rd, a2.end), bx = v[0] - u[0], bz = v[1] - u[1], bl = Math.hypot(bx, bz) || 1;
  for (const [a, d, b] of [[a1, u, a2], [a2, v, a1]] as const) {
    const e = a.rd.ends[a.end];
    // (the cross direction, pointing to the piece's right: the piece runs out along d at end 0, in at end 1)
    const tx = a.end ? -d[0] : d[0], tz = a.end ? -d[1] : d[1];
    let cx = -bz / bl, cz = bx / bl;
    if (cx * -tz + cz * tx < 0) { cx = -cx; cz = -cz; }
    e.cut = [cx, cz];
    const more = a.h - b.h;
    if (more > 0.01) { e.half = b.h; e.taper = Math.min(a.rd.L * 0.45, Math.max(3, more * 9)); }
  }
}

/** the arms of a junction that carry straight on through it (a street past a side street's end) meet at the node as a join's do */
function through(arms: Arm[]): void {
  const used = new Set<Arm>();
  for (const a of arms) for (const b of arms) {
    if (a === b || used.has(a) || used.has(b) || a.rd === b.rd || Math.hypot(a.ox - b.ox, a.oz - b.oz) > 0.05 || Math.abs(a.h - b.h) > 0.75 || off(a, b) > 0.02) continue;
    used.add(a); used.add(b);
    joined(a, b);
    a.on = b; b.on = a;
  }
}

function arm(rd: Rd, end: 0 | 1): Arm {
  const reach = Math.min(8, rd.L * 0.5), s = end ? rd.L - reach : reach;
  const [x, z] = at(rd.pts, rd.len, s), o = end ? rd.pts[rd.pts.length - 1]! : rd.pts[0]!;
  const dx = x - o[0], dz = z - o[1], l = Math.hypot(dx, dz) || 1;
  return { rd, end, d: [dx / l, dz / l], theta: Math.atan2(dz / l, dx / l), h: rd.h, t: 0, ox: o[0], oz: o[1] };
}

function clusters(js: Junction[]): void {
  const at = new Map<Rd, [Junction | null, Junction | null]>();
  for (const j of js) for (const a of j.arms) { const v = at.get(a.rd) ?? [null, null]; v[a.end] = j; at.set(a.rd, v); }
  const ix = new Map<Junction, number>();
  js.forEach((j, i) => ix.set(j, i));
  const parent = js.map((_, i) => i);
  const find = (i: number): number => parent[i] === i ? i : (parent[i] = find(parent[i]!));
  const inner = new Set<Rd>();
  for (const [rd, [a, b]] of at) {
    if (!a || !b || a === b) continue;
    if (rd.L > 60 || rd.L > rd.ends[0].t + rd.ends[1].t + 1) continue;
    inner.add(rd);
    parent[find(ix.get(a)!)] = find(ix.get(b)!);
  }
  if (!inner.size) return;
  const groups = new Map<number, Junction[]>();
  js.forEach((j, i) => { const g = find(i); (groups.get(g) ?? groups.set(g, []).get(g)!).push(j); });
  const out: Junction[] = [];
  for (const g of groups.values()) {
    if (g.length === 1) { out.push(g[0]!); continue; }
    // (too big to be one junction: leave them be)
    const xs = g.map(j => j.x), zs = g.map(j => j.z);
    if (Math.max(...xs) - Math.min(...xs) > 120 || Math.max(...zs) - Math.min(...zs) > 120) { out.push(...g); continue; }
    const mine = new Set<Rd>(), arms: Arm[] = [], inside: Rd[] = [];
    for (const j of g) for (const a of j.arms) {
      if (inner.has(a.rd) && g.includes(at.get(a.rd)![0]!) && g.includes(at.get(a.rd)![1]!)) { if (!mine.has(a.rd)) { mine.add(a.rd); inside.push(a.rd); } continue; }
      arms.push(arm(a.rd, a.end));
    }
    if (arms.length < 1) { out.push(...g); continue; }
    const cx = xs.reduce((p, q) => p + q, 0) / g.length, cz = zs.reduce((p, q) => p + q, 0) / g.length;
    const nodes = g.map(j => j.node);
    for (const rd of inside) for (const e of rd.ends) { e.kind = "junction"; e.t = rd.L; }
    through(arms);
    out.push(junction(nodes, arms, inside, [cx, cz]));
  }
  js.length = 0;
  js.push(...out);
}

function junction(nodes: (TileNode | null)[], arms: Arm[], inner: Rd[], at0: P2): Junction {
  const [cx, cz] = at0, n = arms.length;
  // (round the junction's middle, anticlockwise: by where each arm goes out)
  const ang = (a: Arm) => Math.atan2(a.oz + a.d[1] * (a.h + 6) - cz, a.ox + a.d[0] * (a.h + 6) - cx);
  if (inner.length) arms.sort((a, b) => ang(a) - ang(b)); else arms.sort((a, b) => a.theta - b.theta);
  const cy = arms.reduce((m, a) => m + (a.end ? a.rd.ys[a.rd.ys.length - 1]! : a.rd.ys[0]!), 0) / n;
  const corners: Corner[] = [], need = arms.map(() => 0);
  const cap = arms.map(a => Math.min(a.rd.L, Math.max(20, 2.5 * Math.max(...arms.map(b => b.h * 2)))));
  const reach = arms.map(a => a.h);
  const yOf = (a: Arm, t: number) => yAt(a.rd, a.end ? a.rd.L - t : t);
  const STEP = 15 * Math.PI / 180;
  const plans: (() => void)[] = [];
  for (let i = 0; i < n; i++) {
    const A = arms[i]!, B = arms[(i + 1) % n]!, j = (i + 1) % n;
    if (n === 1) break;
    const same = Math.hypot(A.ox - B.ox, A.oz - B.oz) < 0.05;
    let alpha = B.theta - A.theta;
    while (alpha <= 0) alpha += Math.PI * 2;
    while (alpha > Math.PI * 2) alpha -= Math.PI * 2;
    const ni: P2 = [-A.d[1], A.d[0]], nj: P2 = [-B.d[1], B.d[0]];
    const ring = A.rd.r.roundabout && B.rd.r.roundabout;
    if (ring || A.on === B || Math.abs(alpha - Math.PI) < 0.02) continue;
    if (alpha > Math.PI) {
      if (!same) continue;
      // the outside of a bend: round it off about the node
      plans.push(() => {
        const span = alpha - Math.PI, k = Math.max(2, Math.ceil(span / STEP)), pts: [number, number, number][] = [];
        for (let q = 0; q <= k; q++) {
          const f = q / k, a = A.theta + Math.PI / 2 + span * f, r = A.h + (B.h - A.h) * f;
          pts.push([A.ox + Math.cos(a) * r, A.oz + Math.sin(a) * r, cy]);
        }
        corners.push({ pts, kind: "round", i, sa: 0, sb: 0 });
      });
      continue;
    }
    // the two edges facing each other: A's (to its left, seen going out) and B's (to its right)
    const ax0 = A.ox + A.h * ni[0], az0 = A.oz + A.h * ni[1], bx0 = B.ox - B.h * nj[0], bz0 = B.oz - B.h * nj[1];
    const rx = bx0 - ax0, rz = bz0 - az0;
    const det = A.d[0] * -B.d[1] - A.d[1] * -B.d[0];
    if (Math.abs(det) < (same ? 1e-6 : 0.08)) {
      // (side by side: a median's end between them, or one squeezed onto the other)
      if (!same && rx * ni[0] + rz * ni[1] > 0.3) continue;
      need[i] = Math.max(need[i]!, cap[i]!); need[j] = Math.max(need[j]!, cap[j]!);
      continue;
    }
    const a = (rx * -B.d[1] - rz * -B.d[0]) / det, b = (A.d[0] * rz - A.d[1] * rx) / det;
    if (!same && (a < -2 || b < -2)) continue;
    const fast = A.rd.st.fast || B.rd.st.fast;
    let R = Math.min(A.rd.st.radius, B.rd.st.radius);
    if (fast) R = Math.min(R, 2);
    R = Math.max(0.5, Math.min(R, 0.4 * Math.min(A.rd.L, B.rd.L)));
    const T = R / Math.tan(alpha / 2);
    if (alpha < 15 * Math.PI / 180 || a + T > cap[i]! || b + T > cap[j]!) {
      // (a sharp merge: the two run side by side for a way; the junction takes as much as it may, and the rest is cut where they overlap)
      need[i] = Math.max(need[i]!, Math.min(cap[i]!, a + T)); need[j] = Math.max(need[j]!, Math.min(cap[j]!, b + T));
      continue;
    }
    need[i] = Math.max(need[i]!, a + T); need[j] = Math.max(need[j]!, b + T);
    plans.push(() => {
      const px = ax0 + a * A.d[0], pz = az0 + a * A.d[1];
      const ux = A.d[0] + B.d[0], uz = A.d[1] + B.d[1], ul = Math.hypot(ux, uz) || 1, oc = R / Math.sin(alpha / 2);
      const Ox = px + ux / ul * oc, Oz = pz + uz / ul * oc;
      const ti: P2 = [px + A.d[0] * T, pz + A.d[1] * T], tj: P2 = [bx0 + B.d[0] * (b + T), bz0 + B.d[1] * (b + T)];
      const yi = yOf(A, a + T), yj = yOf(B, b + T);
      const f0 = Math.atan2(ti[1] - Oz, ti[0] - Ox), f1 = Math.atan2(tj[1] - Oz, tj[0] - Ox);
      // (the short way round: the arc nearest the node)
      let df = f1 - f0;
      while (df > Math.PI) df -= Math.PI * 2;
      while (df < -Math.PI) df += Math.PI * 2;
      const k = Math.max(2, Math.ceil(Math.abs(df) / STEP)), pts: [number, number, number][] = [];
      for (let q = 0; q <= k; q++) { const f = f0 + df * q / k; pts.push([Ox + Math.cos(f) * R, Oz + Math.sin(f) * R, yi + (yj - yi) * q / k]); }
      corners.push({ pts, kind: "fillet", i, sa: a + T, sb: b + T });
      // (how far it reaches out from each arm's line)
      for (const p of pts) {
        reach[i] = Math.max(reach[i]!, Math.abs((p[0] - A.ox) * -A.d[1] + (p[1] - A.oz) * A.d[0]));
        reach[j] = Math.max(reach[j]!, Math.abs((p[0] - B.ox) * -B.d[1] + (p[1] - B.oz) * B.d[0]));
      }
    });
  }
  // (a road inside the junction that meets an arm at its node: the arm begins past that road's edge, and the corner's curve)
  for (const rd of inner) for (const end of [0, 1] as const) {
    const o = end ? rd.pts[rd.pts.length - 1]! : rd.pts[0]!, d = out(rd, end);
    arms.forEach((A, i) => {
      if (Math.hypot(A.ox - o[0], A.oz - o[1]) > 0.05) return;
      const c = A.d[0] * d[0] + A.d[1] * d[1], s = Math.sqrt(Math.max(0, 1 - c * c));
      if (s < 0.4) return;
      const R = Math.min(A.rd.st.fast || rd.st.fast ? 2 : 3, A.rd.st.radius, rd.st.radius);
      need[i] = Math.max(need[i]!, Math.min(cap[i]!, 0.6 * A.rd.L, (rd.h + A.h * c) / s + R * (1 + c) / s));
    });
  }
  for (let i = 0; i < n; i++) {
    const A = arms[i]!;
    // (at least a little, so the junction's own surface is there to hold the corners)
    A.t = Math.min(A.rd.L, Math.max(need[i]!, Math.min(1.5, A.rd.L)));
    const v = bendBy(A.rd, A.end ? A.rd.L - A.t : A.t);
    if (v !== null) A.t = A.end ? A.rd.L - v : v;
    const e = A.rd.ends[A.end];
    e.kind = "junction"; e.node = nodes[0] ?? null; e.t = A.t;
  }
  for (const p of plans) p();
  const rank = Math.min(...arms.map(a => a.rd.st.rank), ...inner.map(r => r.st.rank));
  const deck = arms.some(a => a.rd.seg[a.end ? a.rd.seg.length - 1 : 0] === Seg.Deck) || inner.some(r => r.seg.some(v => v === Seg.Deck));
  const n0 = nodes.find(x => x) ?? null;
  const node: TileNode = n0 ? { ...n0, signals: nodes.some(x => x?.signals) } : { id: -1, x: cx, z: cz, y: cy, kind: "junction", signals: false, degree: n };
  return { node, x: cx, z: cz, y: cy, arms, corners, rank, deck, reach, inner };
}

/** the dashes' rhythm and the shader's s run on unbroken from one tile into the next */
function anchorOf(rd: Rd, ox: number, oz: number): number {
  const phase = (p: P2) => { const v = ((p[0] + ox) * 0.731 + (p[1] + oz) * 0.577) % 1320; return v < 0 ? v + 1320 : v; };
  const n = rd.pts.length;
  // (where it runs over a tile's edge, by its place there: the next tile's half is, too)
  const over = (e: End) => e.kind === "edge" || e.node?.kind === "edge";
  if (over(rd.ends[0]) || !over(rd.ends[1])) return 2000 + phase(rd.pts[0]!);
  // (anchored at the far end: s there is the edge's own phase)
  return 2000 + phase(rd.pts[n - 1]!) - rd.L;
}

/**
 * A road at ground level that crosses over a cutting (an underpass) needs a deck there: its stretch
 * over the cutting (and as far again as its own half width) is cut out of it and marked Deck.
 */
function overCuts(rds: Rd[]): void {
  const zones: { rd: Rd; k: number; x0: number; z0: number; x1: number; z1: number; h: number; y: number }[] = [];
  for (const rd of rds) for (let k = 0; k < rd.seg.length; k++) if (rd.seg[k] === Seg.Cut) {
    const [x0, z0] = rd.pts[k]!, [x1, z1] = rd.pts[k + 1]!;
    zones.push({ rd, k, x0, z0, x1, z1, h: rd.h + 0.8, y: Math.max(rd.ys[k]!, rd.ys[k + 1]!) });
  }
  if (!zones.length) return;
  for (const rd of rds) {
    if (rd.r.tunnel) continue;
    const cuts: [number, number][] = [];
    for (let k = 0; k < rd.seg.length; k++) {
      if (rd.seg[k] === Seg.Cut || rd.seg[k] === Seg.Deck) continue;
      const [ax, az] = rd.pts[k]!, [bx, bz] = rd.pts[k + 1]!, sl = rd.len[k + 1]! - rd.len[k]!;
      for (const zn of zones) {
        if (zn.rd === rd) continue;
        const y = Math.min(rd.ys[k]!, rd.ys[k + 1]!);
        if (y < zn.y + 3) continue;
        // (where this segment's centre line comes within the cutting's half width and its own of the cutting's line)
        const hit = segSegRange(ax, az, bx, bz, zn.x0, zn.z0, zn.x1, zn.z1, zn.h + rd.h + 0.5);
        if (hit) cuts.push([rd.len[k]! + hit[0] * sl, rd.len[k]! + hit[1] * sl]);
      }
    }
    if (!cuts.length) continue;
    cuts.sort((p, q) => p[0] - q[0]);
    // (merge, then cut the line at each stretch's ends and mark what's between)
    const m: [number, number][] = [];
    for (const c of cuts) { const l = m[m.length - 1]; if (l && c[0] <= l[1] + 1) l[1] = Math.max(l[1], c[1]); else m.push([c[0], c[1]]); }
    const pts: P2[] = [], ys: number[] = [], segs: number[] = [];
    const brk = m.flatMap(([a, b]) => [Math.max(0, a), Math.min(rd.L, b)]);
    const all = [...rd.len.map((s, i) => ({ s, i })), ...brk.map(s => ({ s, i: -1 }))].sort((p, q) => p.s - q.s || p.i - q.i);
    let lastS = -1;
    for (const { s, i } of all) {
      if (s - lastS < 0.05 && i < 0) continue;
      if (i < 0 && rd.len.some(l => Math.abs(l - s) < 0.05)) continue;
      const [x, z] = at(rd.pts, rd.len, s);
      if (pts.length && s - lastS < 0.05) { pts[pts.length - 1] = i >= 0 ? rd.pts[i]! : [x, z]; continue; }
      pts.push(i >= 0 ? rd.pts[i]! : [x, z]); ys.push(i >= 0 ? rd.ys[i]! : yAt(rd, s)); lastS = s;
    }
    const len = lengths(pts);
    for (let k = 0; k + 1 < pts.length; k++) {
      const mid = (len[k]! + len[k + 1]!) / 2, [, , , , ok] = at(rd.pts, rd.len, mid);
      segs.push(m.some(([a, b]) => mid > a && mid < b) ? Seg.Deck : rd.seg[ok]!);
    }
    rd.pts = pts; rd.ys = ys; rd.len = len; rd.L = len[len.length - 1]!; rd.seg = Uint8Array.from(segs);
  }
}

/** the part (0 … 1) of segment a→b within `w` of segment c→d (approximately: sampled), or null */
function segSegRange(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number, w: number): [number, number] | null {
  const l = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(l / 0.5));
  let t0 = -1, t1 = -1;
  const ex = dx - cx, ez = dz - cz, el = ex * ex + ez * ez || 1;
  for (let q = 0; q <= n; q++) {
    const t = q / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    const u = Math.max(0, Math.min(1, ((x - cx) * ex + (z - cz) * ez) / el));
    if (Math.hypot(x - cx - ex * u, z - cz - ez * u) < w) { if (t0 < 0) t0 = t; t1 = t; }
  }
  return t0 < 0 ? null : [Math.max(0, t0 - 0.5 / n), Math.min(1, t1 + 0.5 / n)];
}

/**
 * Carriageways side by side (a dual carriageway's two halves, a road and its service road): the
 * ground between them is filled, a kerbed median in town or sand on a motorway. Each pair is filled
 * once, by the piece that comes first.
 */
function findMedians(rds: Rd[]): Median[] {
  const grid = new Grid(24), segs: { rd: Rd; k: number }[] = [];
  // (not a service road: a car park's aisles beside a street are behind its pavement, not a median's width off)
  for (const rd of rds) if (!service(rd)) for (let k = 0; k + 1 < rd.pts.length; k++) {
    const [x0, z0] = rd.pts[k]!, [x1, z1] = rd.pts[k + 1]!;
    // (a long segment in short lengths: it's only in the cells it passes through)
    const m = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 20));
    for (let q = 0; q < m; q++) {
      const ax = x0 + (x1 - x0) * q / m, az = z0 + (z1 - z0) * q / m, bx = x0 + (x1 - x0) * (q + 1) / m, bz = z0 + (z1 - z0) * (q + 1) / m;
      grid.add(segs.length, { x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz) });
    }
    segs.push({ rd, k });
  }
  const out: Median[] = [], buf: number[] = [];
  for (const p of rds) {
    if (p.L < 10 || p.r.roundabout || service(p)) continue;
    // (a one-way carriageway's other half, or the main road beside a slip road, is to its left: traffic keeps right)
    for (const side of p.r.oneWay ? [-1] as const : [1, -1] as const) {
      let cur: Median | null = null;
      const step = 6, n = Math.max(2, Math.ceil(p.L / step));
      for (let q = 0; q <= n; q++) {
        const s = p.L * q / n, [x, z, dx, dz] = at(p.pts, p.len, s);
        // (to the right of the way it runs: -dz, dx)
        const nx = -dz * side, nz = dx * side, reach = p.h + (p.r.oneWay ? 30 + 12 : 12 + 10);
        const ex = x + nx * reach, ez = z + nz * reach;
        let best = Infinity, hit: { rd: Rd; k: number; u: number } | null = null;
        for (const id of grid.query({ x0: Math.min(x, ex), z0: Math.min(z, ez), x1: Math.max(x, ex), z1: Math.max(z, ez) }, buf)) {
          const sg = segs[id]!;
          if (sg.rd === p) continue;
          const [ax, az] = sg.rd.pts[sg.k]!, [bx, bz] = sg.rd.pts[sg.k + 1]!;
          const d = (ex - x) * (bz - az) - (ez - z) * (bx - ax);
          if (Math.abs(d) < 1e-9) continue;
          const t = ((ax - x) * (bz - az) - (az - z) * (bx - ax)) / d, u = ((ax - x) * (ez - z) - (az - z) * (ex - x)) / d;
          if (t <= 0 || t > 1 || u < 0 || u > 1) continue;
          if (t * reach < best) { best = t * reach; hit = { rd: sg.rd, k: sg.k, u }; }
        }
        let ok = false;
        if (hit && !hit.rd.r.roundabout) {
          const o = hit.rd, [ax, az] = o.pts[hit.k]!, [bx, bz] = o.pts[hit.k + 1]!, ol = Math.hypot(bx - ax, bz - az) || 1;
          const dot = (dx * (bx - ax) + dz * (bz - az)) / ol;
          // (each pair once: two halves of a dual carriageway, or two two-way roads, by the lower index; a one-way and a two-way by the two-way)
          const mine = p.r.oneWay ? o.r.oneWay && (dot > 0 || o.idx > p.idx) : o.r.oneWay || o.idx > p.idx;
          if (mine) {
          const anti = dot < 0, dual = p.r.oneWay && o.r.oneWay && anti;
          const ph = halfAt(p, s), gap = best - ph - halfAt(o, o.len[hit.k]! + hit.u * ol), yo = o.ys[hit.k]! + (o.ys[hit.k + 1]! - o.ys[hit.k]!) * hit.u, yp = yAt(p, s);
          const max = dual ? 30 : 12;
          if (Math.abs(dot) > 0.94 && gap > 0.4 && gap < max && Math.abs(yo - yp) < 1.2 && p.seg[Math.min(p.seg.length - 1, at(p.pts, p.len, s)[4])] !== Seg.Deck) {
            ok = true;
            if (!cur || cur.other !== o) {
              const raised: boolean = !p.st.fast || !o.st.fast;
              cur = { owner: p, other: o, side, s: [], o0: [], o1: [], y0: [], y1: [], raised, barrier: !raised && gap < 12 };
              out.push(cur);
            }
            const k0 = p.urban ? KERB_W : 0, k1 = o.urban ? KERB_W : 0;
            cur.s.push(s); cur.o0.push(ph + k0); cur.o1.push(ph + Math.max(k0 + 0.2, gap - k1)); cur.y0.push(yp); cur.y1.push(yo);
          }
          }
        }
        if (!ok) cur = null;
      }
    }
  }
  return out.filter(m => m.s.length >= 2);
}

/** each roundabout's island: inside its ring's inner edge */
function findIslands(rds: Rd[]): Island[] {
  const ring = rds.filter(r => r.r.roundabout);
  if (!ring.length) return [];
  // (the ring's pieces, grouped by the nodes they share)
  const parent = ring.map((_, i) => i);
  const find = (i: number): number => parent[i] === i ? i : (parent[i] = find(parent[i]!));
  const byNode = new Map<number, number>();
  ring.forEach((rd, i) => { for (const id of [rd.r.a, rd.r.b]) { const j = byNode.get(id); if (j === undefined) byNode.set(id, i); else parent[find(i)] = find(j); } });
  const groups = new Map<number, Rd[]>();
  ring.forEach((rd, i) => { const g = find(i); (groups.get(g) ?? groups.set(g, []).get(g)!).push(rd); });
  const out: Island[] = [];
  for (const g of groups.values()) {
    const pts: P2[] = [], ys: number[] = [];
    for (const rd of g) { rd.pts.forEach((p, k) => { pts.push(p); ys.push(rd.ys[k]!); }); }
    if (pts.length < 4) continue;
    // a circle through the ring (least squares), then the island inside it
    let mx = 0, mz = 0;
    for (const p of pts) { mx += p[0]; mz += p[1]; }
    mx /= pts.length; mz /= pts.length;
    let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
    for (const [x, z] of pts) { const u = x - mx, v = z - mz; suu += u * u; svv += v * v; suv += u * v; suuu += u * u * u; svvv += v * v * v; suvv += u * v * v; svuu += v * u * u; }
    const det = suu * svv - suv * suv;
    if (Math.abs(det) < 1e-6) continue;
    const bu = (suuu + suvv) / 2, bv = (svvv + svuu) / 2;
    const uc = (bu * svv - bv * suv) / det, vc = (svv === 0 ? 0 : (suu * bv - suv * bu) / det);
    const cx = mx + uc, cz = mz + vc;
    const rs = pts.map(p => Math.hypot(p[0] - cx, p[1] - cz)), R = rs.reduce((a, b) => a + b, 0) / rs.length;
    const spread = Math.max(...rs.map(r => Math.abs(r - R)));
    const h = Math.max(...g.map(r => r.h));
    const ri = R - h - (g[0]!.urban ? KERB_W : 0.3);
    if (ri < 1.5 || spread > R * 0.35 || R > 160) continue;
    // (an oval ring: its own shape, pulled in; a circle otherwise)
    // (with a pavement round it, to the middle of that; round an uneven ring, on in under it: it's cut to what's left)
    const rr = !g[0]!.urban ? ri : spread < 0.7 ? Math.max(1.2, ri - 0.75) : Math.max(ri, Math.min(ri + spread + 0.9, R - spread + h - 0.5));
    const n = Math.max(16, Math.min(64, Math.round(Math.PI * 2 / Math.sqrt(8 * 0.05 / rr))));
    const ringPts: P2[] = [];
    for (let q = 0; q < n; q++) { const a = q / n * Math.PI * 2; ringPts.push([cx + Math.cos(a) * rr, cz + Math.sin(a) * rr]); }
    // (the plane its ring lies in)
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let suy = 0, svy = 0;
    pts.forEach(([x, z], k) => { suy += (x - mx) * (ys[k]! - my); svy += (z - mz) * (ys[k]! - my); });
    const gx = (suy * svv - svy * suv) / det, gz = (svy * suu - suy * suv) / det;
    out.push({ ring: ringPts, y: my + gx * uc + gz * vc, gx, gz, cx, cz, r: ri });
  }
  return out;
}

export { hash };

/** Douglas–Peucker, in place: drop the points that lie within 1 cm of the line (a bend's own points stay: bends.ts) and 4 cm of its height */
function simplify(pts: P2[], ys: number[]): void {
  const n = pts.length;
  if (n < 3) return;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  // (over the tile's edge just as it came: the next tile's half has the same cross-section there)
  const edge = (p: P2) => p.some(v => Math.abs(v) < 1e-6 || Math.abs(v - TILE) < 1e-6), i0 = edge(pts[0]!) ? 1 : 0, i1 = edge(pts[n - 1]!) ? n - 2 : n - 1;
  keep[i0] = keep[i1] = 1;
  const stack = i1 > i0 ? [i0, i1] : [];
  while (stack.length) {
    const b = stack.pop()!, a = stack.pop()!;
    const [ax, az] = pts[a]!, [bx, bz] = pts[b]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-12;
    let worst = 1, at = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, z] = pts[i]!, t = ((x - ax) * dx + (z - az) * dz) / l2;
      const ex = Math.hypot(ax + dx * Math.max(0, Math.min(1, t)) - x, az + dz * Math.max(0, Math.min(1, t)) - z) / 0.01;
      const ey = Math.abs(ys[a]! + (ys[b]! - ys[a]!) * Math.max(0, Math.min(1, t)) - ys[i]!) / 0.04;
      const e = Math.max(ex, ey);
      if (e > worst) { worst = e; at = i; }
    }
    if (at >= 0) { keep[at] = 1; stack.push(a, at, at, b); }
  }
  let w = 0;
  for (let i = 0; i < n; i++) if (keep[i]) { pts[w] = pts[i]!; ys[w] = ys[i]!; w++; }
  pts.length = w; ys.length = w;
}
