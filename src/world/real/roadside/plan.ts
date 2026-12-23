/**
 * Real-size Kuwait's road signs and flagpoles, placed tile by tile from the street tile (its roads,
 * nodes and mapped points, laid out as the street builder lays them: streets/layout.ts) and the tile's
 * roadside file (data.ts: the overhead signs before the exits, the known speed limits, the civic
 * flagpoles). Pure and repeatable (the tests run it on the real tiles); no three.js.
 *
 * What goes where (Kuwait drives on the right: every sign stands on the right of the traffic it's for,
 * facing it):
 * - the overhead signs before the motorways' and trunk roads' exits (the file's, as they are);
 * - a speed limit sign 40 m into a road from a junction, where OpenStreetMap knows the limit (45, 60, 80,
 *   100, 120: the limits Kuwait posts), each way of a two-way road, and again every 1.5 km on the long ones;
 * - street name plates on the corners of the town's junctions, the street's Arabic name over its English
 *   (green on the main roads, blue on the streets), one or two a junction;
 * - give way where a little street meets a main road (no lights), stop and give way where OpenStreetMap
 *   maps them, a roundabout sign (and give way) on the way into a roundabout, a warning before a big one,
 *   no entry at the far end of a one-way street;
 * - speed cameras where OpenStreetMap maps them, and along the motorways and main roads (one every three to
 *   six kilometres each way), the limit posted again before each;
 * - as there's room: lights, bends, camels and slip roads warned of, the way onto a motorway, the crossings on
 *   the main roads, streets with no other end;
 * - flagpoles: by the civic buildings (the file's), on the big roundabouts of the main roads, in rows
 *   along the Gulf Road at its showpiece points, and along the approach to the border posts.
 *
 * Nothing stands on a carriageway, on a pavement's walking line (the town's signs stand on the kerb's
 * edge of it), on another road's verge where it would be in the way, in a building (the outlines given),
 * on a landmark's or a station's ground (the sites' footprints), or on what's there already (the street
 * lamps, the traffic lights, each other). Counts are capped per tile (lower on a phone).
 */
import { TILE } from "../geo";
import type { RealTile, TileRoad } from "../types";
import { at, layout, yAt, type Rd } from "../streets/layout";
import { H, hash, KERB_W } from "../streets/style";
import { lampPosts, signalHeads } from "../life/roads";
import { LINE, postedLimit, type WatchingCamera } from "./cameras";
import type { FlagRec, GantryRec, Panel, RoadsideTile } from "./data";
import type { SignId } from "./signArt";

export type P2 = [number, number];

/** a post of road signs (signArt.ts ids, top down); `note`: the speed cameras' plate under them */
export interface PostSign { x: number; y: number; z: number; yaw: number; signs: SignId[]; scale: number; note?: boolean }
/** a street name plate: the plate flagged out along the street (yaw: the Kit's, its +x along the street) */
export interface NamePlate { x: number; y: number; z: number; yaw: number; ar: string; en: string; main: boolean }
export interface Gantry { x: number; y: number; z: number; yaw: number; half: number; kind: 0 | 1; panels: Panel[]; /** over a motorway (its signs are green, the other roads' blue) */ motorway: boolean }
/** a speed camera, facing the traffic it watches (cameras.ts says what each part's for) */
export type Camera = WatchingCamera & { yaw: number };
/** a flagpole: its foot (y: NaN, the ground's, found by the layer), its height */
export interface Pole { x: number; y: number; z: number; h: number; why: "civic" | "roundabout" | "gulf" | "border" }

export interface RoadsidePlan {
  posts: PostSign[];
  names: NamePlate[];
  gantries: Gantry[];
  cameras: Camera[];
  poles: Pole[];
}

export interface PlanInput {
  tile: RealTile;
  data: RoadsideTile;
  /** the landmarks' and stations' ground (footprints, world): nothing's put there */
  clear?: P2[][];
  /** the buildings' outlines (world), when known */
  outlines?: P2[][];
  /** the border posts: the road's middle just inside each, and the way on into the country (unit) */
  borders?: { x: number; z: number; dx: number; dz: number }[];
  mobile: boolean;
}

/** the caps per tile (a phone's) */
export const CAPS = {
  desktop: { names: 28, posts: 40, cameras: 6, poles: 14 },
  phone: { names: 12, posts: 18, cameras: 6, poles: 6 },
};

const LIMITS = new Set([45, 60, 80, 100, 120]);
const MAIN = new Set(["motorway", "trunk", "primary", "secondary"]);
const NAMED = new Set(["primary", "secondary", "tertiary", "unclassified", "residential", "living_street"]);
const MINOR = new Set(["tertiary", "unclassified", "residential", "living_street"]);
const BIG = new Set(["trunk", "primary", "secondary"]);
const LINK = (c: string) => c.endsWith("_link");

/**
 * The Gulf Road's showpiece points (where a row of flags flies on the seaward verge): by the Kuwait
 * Towers, Souq Sharq, the Seif Palace's shore, the Marina, Green Island's causeway, the Scientific
 * Centre, Ras Salmiya.
 */
export const GULF_SHOWPIECES: [number, number][] = [
  [29.3871, 47.9985], [29.3896, 47.9853], [29.3825, 47.9668], [29.3418, 48.0705], [29.3631, 48.0263], [29.3483, 48.0857], [29.3557, 48.0464],
];
const GULF_EN = /arabian gulf|gulf road|gulf street/i, GULF_AR = /الخليج العربي/;

function inPoly(x: number, z: number, r: readonly P2[]): boolean {
  let c = false;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
    const [xa, za] = r[a]!, [xb, zb] = r[b]!;
    if ((za > z) !== (zb > z) && x < ((xb - xa) * (z - za)) / (zb - za) + xa) c = !c;
  }
  return c;
}

function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(ax + dx * t - x, az + dz * t - z);
}

/** the roads' segments by 32 m cell (world), to keep things off them */
class Roads {
  private readonly cells = new Map<number, { rd: Rd; ax: number; az: number; bx: number; bz: number }[]>();
  constructor(rds: Rd[], ox: number, oz: number) {
    for (const rd of rds) {
      if (rd.r.tunnel) continue;
      for (let k = 1; k < rd.pts.length; k++) {
        const ax = rd.pts[k - 1]![0] + ox, az = rd.pts[k - 1]![1] + oz, bx = rd.pts[k]![0] + ox, bz = rd.pts[k]![1] + oz;
        const m = rd.h + rd.st.side + 3, seen = new Set<number>();
        for (let cx = Math.floor((Math.min(ax, bx) - m) / 32); cx <= Math.floor((Math.max(ax, bx) + m) / 32); cx++) {
          for (let cz = Math.floor((Math.min(az, bz) - m) / 32); cz <= Math.floor((Math.max(az, bz) + m) / 32); cz++) {
            const key = cx * 100003 + cz;
            if (seen.has(key)) continue;
            seen.add(key);
            (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push({ rd, ax, az, bx, bz });
          }
        }
      }
    }
  }
  /**
   * Is (x, z) a place a thing `r` round may stand? Off every carriageway and kerb by `r` (+ 0.15), off
   * the town's pavements' walking lines, and (`verge`) for a road other than `own`, off its verge too.
   */
  ok(x: number, z: number, r: number, own: Rd | null, verge = false): boolean {
    for (const s of this.cells.get(Math.floor(x / 32) * 100003 + Math.floor(z / 32)) ?? []) {
      const d = segDist(x, z, s.ax, s.az, s.bx, s.bz), rd = s.rd;
      if (rd.r.bridge && !own?.r.bridge) { if (d < rd.h + 0.5) return false; continue; }
      const kerb = rd.h + (rd.urban ? KERB_W : 0.4);
      if (d < kerb + r + 0.15) return false;
      // (the walking line: the middle of the pavement)
      if (rd.urban && rd.st.side >= 1.8 && d > kerb + 0.85 && d < kerb + rd.st.side - 0.45) return false;
      if (verge && rd !== own && d < kerb + rd.st.side + r) return false;
    }
    return true;
  }
}

/** things placed so far (and the lamps, the lights), each a circle */
class Room {
  private readonly cells = new Map<number, [number, number, number][]>();
  take(x: number, z: number, r: number, test = true): boolean {
    if (test) {
      const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
        for (const [ox, oz, or] of this.cells.get(i * 100003 + j) ?? []) if (Math.hypot(ox - x, oz - z) < or + r) return false;
      }
    }
    const key = Math.floor(x / 16) * 100003 + Math.floor(z / 16);
    (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push([x, z, r]);
    return true;
  }
}

/** what stands by the roads already (the street lamps, the traffic lights): x, z, room round it (kept a tile, as a plan's made again when its buildings come) */
const STANDING = new WeakMap<RealTile, [number, number, number][][]>();
function standing(tile: RealTile, sparse: boolean): [number, number, number][] {
  let s = STANDING.get(tile);
  if (!s) STANDING.set(tile, s = []);
  const k = sparse ? 1 : 0;
  return s[k] ??= [...lampPosts(tile, sparse).map(l => [l.x, l.z, 0.6] as [number, number, number]), ...signalHeads(tile).map(h => [h.x, h.z, 0.7] as [number, number, number])];
}

/** Place a tile's signs and flagpoles. */
export function planRoadside(p: PlanInput): RoadsidePlan {
  const { tile, data } = p;
  const caps = p.mobile ? CAPS.phone : CAPS.desktop;
  const lay = layout(tile), ox = lay.ox, oz = lay.oz;
  const roads = new Roads(lay.rds, ox, oz), room = new Room();
  const out: RoadsidePlan = { posts: [], names: [], gantries: [], cameras: [], poles: [] };
  const inTile = (x: number, z: number) => x >= ox && x < ox + TILE && z >= oz && z < oz + TILE;
  const builtAt = new Outlines(p.outlines ?? []);
  const blocked = (x: number, z: number, r: number) => !!p.clear?.some(c => inPoly(x, z, c)) || builtAt.hit(x, z, r);
  for (const [x, z, r] of standing(tile, p.mobile)) room.take(x, z, r, false);
  const nodes = lay.nodes;
  const degree = (id: number) => nodes.get(id)?.degree ?? 0;
  const junction = (id: number) => { const n = nodes.get(id); return !!n && n.kind !== "edge" && n.degree >= 3; };
  const armsAt = new Map<number, Rd[]>(), rings = new Set<number>();
  for (const rd of lay.rds) for (const id of [rd.r.a, rd.r.b]) {
    (armsAt.get(id) ?? armsAt.set(id, []).get(id)!).push(rd);
    if (rd.r.roundabout) rings.add(id);
  }
  const roundaboutAt = (id: number) => rings.has(id);

  /** a point on a road's right (side 1) or left (-1) going along it (dir 1: towards b), its verge or kerb, world */
  const beside = (rd: Rd, s: number, dir: 1 | -1, side: 1 | -1, extra = 0): { x: number; z: number; y: number; yaw: number; tx: number; tz: number } => {
    const [x, z, dx, dz] = at(rd.pts, rd.len, s), tx = dx * dir, tz = dz * dir;
    const off = rd.h + (rd.st.fast || !rd.urban ? 2.0 : KERB_W + 0.6) + extra;
    // (right of the way it goes: (-tz, tx))
    const px = x + ox - tz * off * side, pz = z + oz + tx * off * side;
    const y = yAt(rd, s) + H.road + (rd.urban && !rd.r.bridge ? H.raised : 0) - 0.03;
    return { x: px, z: pz, y, yaw: Math.atan2(-tx, -tz), tx, tz };
  };
  const post = (rd: Rd, s: number, dir: 1 | -1, signs: SignId[], side: 1 | -1 = 1, note = false): boolean => {
    if ((out.posts.length >= caps.posts && !note) || s < 2 || s > rd.L - 2) return false;
    const b = beside(rd, s, dir, side);
    if (!inTile(b.x, b.z) || !roads.ok(b.x, b.z, 0.35, rd) || blocked(b.x, b.z, 0.5) || !room.take(b.x, b.z, 0.9)) return false;
    // (facing the traffic it's for; on the left of a one-way road, still facing it)
    out.posts.push({ x: b.x, y: b.y, z: b.z, yaw: b.yaw, signs, scale: rd.st.fast ? 1.5 : rd.r.cls === "primary" || rd.r.cls === "trunk" ? 1.2 : 1, ...(note ? { note } : {}) });
    return true;
  };

  // -- the overhead signs before the exits
  for (const g of data.g ?? []) {
    const [x, z, y, yaw, half, kind, panels] = g as GantryRec;
    if (blocked(x, z, 0)) continue;
    room.take(x, z, half + 3, false);
    let motorway = false, best = 8;
    for (const rd of lay.rds) for (let k = 1; k < rd.pts.length; k++) {
      const d = segDist(x, z, rd.pts[k - 1]![0] + ox, rd.pts[k - 1]![1] + oz, rd.pts[k]![0] + ox, rd.pts[k]![1] + oz);
      if (d < best) { best = d; motorway = rd.r.cls.startsWith("motorway"); }
    }
    out.gantries.push({ x, y, z, yaw, half, kind, panels, motorway });
  }

  // -- the speed cameras: the mapped ones, then more of them along the motorways and the main roads, each with
  // its limit posted before it (put in before the other signs, so there's room)
  const camera = (rd: Rd, s: number, dir: 1 | -1): boolean => {
    if (out.cameras.length >= caps.cameras || s < 5 || s > rd.L - 5) return false;
    const r = rd.r, b = beside(rd, s, dir, 1, rd.urban && !rd.st.fast ? 0.15 : 0.6);
    // (on a stretch straight enough to be watched from there)
    const back = Math.max(1, Math.min(rd.L - 1, s - dir * 45)), [, , bx, bz] = at(rd.pts, rd.len, back);
    if ((bx * b.tx + bz * b.tz) * dir < 0.97) return false;
    if (!inTile(b.x, b.z) || !roads.ok(b.x, b.z, 0.5, rd, true) || blocked(b.x, b.z, 0.6)) return false;
    if (out.cameras.some(c => Math.hypot(c.x - b.x, c.z - b.z) < 60) || !room.take(b.x, b.z, 1.4)) return false;
    const ref = (r.ref ?? "").split(";")[0]!.trim(), limit = postedLimit(r.speed);
    out.cameras.push({
      id: ((Math.round(b.x) * 73856093) ^ (Math.round(b.z) * 19349663)) >>> 0 || 1, x: b.x, y: b.y, z: b.z, yaw: b.yaw, dirX: b.tx, dirZ: b.tz, limit,
      reach: 2 * rd.h + 3.4, kind: rd.st.fast ? "pole" : "column",
      road: { ar: r.nameAr || (ref ? `طريق ${ref}` : ""), en: r.name || (ref ? `Road ${ref}` : "") },
    });
    // (the limit again, 130 m before: nearer where the road's shorter)
    const from = dir > 0 ? s : rd.L - s, before = Math.min(130, from - 12);
    if (before > LINE + 25) for (const d of [before, before - 8, before - 18]) if (post(rd, s - dir * d, dir, [`speed-${limit}`], 1, true)) break;
    return true;
  };
  for (const q of tile.points) {
    if (q.kind !== "speed_camera") continue;
    let best: { rd: Rd; s: number; d: number; right: boolean } | null = null;
    for (const rd of lay.rds) {
      if (rd.r.cls === "service" || rd.r.tunnel || rd.r.bridge || LINK(rd.r.cls)) continue;
      for (let k = 1; k < rd.pts.length; k++) {
        const ax = rd.pts[k - 1]![0] + ox, az = rd.pts[k - 1]![1] + oz, bx = rd.pts[k]![0] + ox, bz = rd.pts[k]![1] + oz;
        const d = segDist(q.x, q.z, ax, az, bx, bz);
        if (d < 40 && (!best || d < best.d)) {
          const l2 = (bx - ax) ** 2 + (bz - az) ** 2, t = l2 ? Math.max(0, Math.min(1, ((q.x - ax) * (bx - ax) + (q.z - az) * (bz - az)) / l2)) : 0;
          best = { rd, s: rd.len[k - 1]! + t * (rd.len[k]! - rd.len[k - 1]!), d, right: (q.x - ax) * -(bz - az) + (q.z - az) * (bx - ax) > -Math.sqrt(l2) };
        }
      }
    }
    if (!best) continue;
    // (it watches the traffic on its own side; moved along a little where it can't stand just there)
    const { rd, s } = best, dir: 1 | -1 = rd.r.oneWay || best.right ? 1 : -1;
    for (const d of [0, 12, -12, 25, -25, 40, -40]) if (camera(rd, Math.max(5, Math.min(rd.L - 5, s + d)), dir)) break;
  }
  for (const rd of lay.rds) {
    const r = rd.r, every = r.cls === "motorway" || r.cls === "trunk" ? 450 : r.cls === "primary" ? 2600 : r.cls === "secondary" && r.speed > 16 ? 6000 : 0;
    // (on the fast roads in one tile of five, no two of them neighbours, so that none's straight after another)
    if (r.cls === "motorway" || r.cls === "trunk") { if ((((Math.round(ox / TILE) + 2 * Math.round(oz / TILE)) % 5) + 5) % 5) continue; }
    if (!every || r.bridge || r.tunnel || r.roundabout || rd.L < 180 || out.cameras.length >= 4) continue;
    for (const dir of r.oneWay ? [1] as const : [1, -1] as const) {
      const h = hash(r.way * 31 + Math.round(rd.pts[0]![0] + ox * 0.37 + oz * 0.71) + dir * 17);
      if (h > rd.L / every) continue;
      const at0 = rd.L * (0.45 + 0.35 * hash(r.way + 7 + dir + Math.round(ox * 0.013)));
      if (out.cameras.some(c => Math.hypot(c.x - at(rd.pts, rd.len, at0)[0] - ox, c.z - at(rd.pts, rd.len, at0)[1] - oz) < 450)) continue;
      const s = dir > 0 ? at0 : rd.L - at0;
      for (const d of [0, 25, -25, 60, -60]) if (camera(rd, s + d, dir)) break;
    }
  }

  // -- the speed limits, where known
  const known = new Set(data.s ?? []);
  for (const rd of lay.rds) {
    const r = rd.r;
    if (!known.has(r.way) || r.roundabout || r.tunnel || r.bridge || LINK(r.cls) || r.cls === "service" || rd.L < 70) continue;
    const kmh = Math.round(r.speed * 3.6 / 5) * 5;
    if (!LIMITS.has(kmh)) continue;
    const sign = `speed-${kmh}` as SignId;
    // (into the road from each end that's a junction; and every 1.5 km along)
    if (junction(r.a)) post(rd, 40, 1, [sign]);
    if (!r.oneWay && junction(r.b)) post(rd, rd.L - 40, -1, [sign]);
    for (let s = 1500; s < rd.L - 300; s += 1500) {
      post(rd, s, 1, [sign]);
      if (!r.oneWay) post(rd, rd.L - s, -1, [sign]);
    }
  }

  // -- give way, stop, roundabouts, no entry
  const mapped = tile.points.filter(q => q.kind === "stop" || q.kind === "give_way");
  for (const rd of lay.rds) {
    const r = rd.r;
    if (r.cls === "service" || r.tunnel || rd.L < 18) continue;
    for (const end of [1, 0] as const) {
      const id = end ? r.b : r.a, dir: 1 | -1 = end ? 1 : -1;
      if (!junction(id) || (r.oneWay && dir < 0) || r.roundabout) continue;
      const n = nodes.get(id)!, s = end ? rd.L - Math.max(8, rd.ends[1].t + 4) : Math.max(8, rd.ends[0].t + 4);
      if (s < 3 || s > rd.L - 3) continue;
      // (into a roundabout)
      if (roundaboutAt(id)) {
        post(rd, s, dir, ["roundabout", "give-way"]);
        if (BIG.has(r.cls) && rd.L > 180) post(rd, end ? rd.L - 120 : 120, dir, ["warn-roundabout"]);
        continue;
      }
      // (a mapped stop or give way, at this end)
      const m = mapped.find(q => Math.hypot(q.x - n.x, q.z - n.z) < 30);
      if (m) { post(rd, s, dir, [m.kind === "stop" ? "stop" : "give-way"]); continue; }
      // (a little street meeting a main road, no lights)
      if (MINOR.has(r.cls) && !n.signals && (armsAt.get(id) ?? []).some(o => o !== rd && BIG.has(o.r.cls))) post(rd, s, dir, hash(r.way * 5) < 0.3 ? ["give-way", "give-way-plate"] : ["give-way"]);
    }
    // no entry: where a one-way street ends at a junction (to anyone who'd turn into it the wrong way)
    if (r.oneWay && !r.roundabout && !LINK(r.cls) && !rd.st.fast && junction(r.b) && !roundaboutAt(r.b) && rd.L > 30) {
      const s = rd.L - Math.max(7, rd.ends[1].t + 3);
      const sides: (1 | -1)[] = rd.h > 5 ? [-1, 1] : [-1];
      for (const side of sides) post(rd, s, -1, ["no-entry"], side === -1 ? 1 : -1);
    }
  }

  // -- the street name plates on the town's corners
  {
    const byNode = new Map<number, { rd: Rd; end: 0 | 1 }[]>();
    for (const rd of lay.rds) for (const end of [0, 1] as const) {
      if (!rd.urban || !NAMED.has(rd.r.cls) || rd.r.tunnel || rd.r.bridge) continue;
      const id = end ? rd.r.b : rd.r.a;
      if (junction(id) && !roundaboutAt(id)) (byNode.get(id) ?? byNode.set(id, []).get(id)!).push({ rd, end });
    }
    // (the busier junctions first)
    const order = [...byNode.entries()].sort((a, b) => degree(b[0]) - degree(a[0]) || a[0] - b[0]);
    for (const [id, arms] of order) {
      if (out.names.length >= caps.names) break;
      const done = new Set<string>();
      let here = 0;
      for (const { rd, end } of arms.sort((a, b) => a.rd.r.way - b.rd.r.way)) {
        const r = rd.r, en = r.name ?? "", ar = r.nameAr ?? "";
        if (!en && !ar) continue;
        const key = `${ar}|${en}`;
        if (done.has(key) || here >= 2) continue;
        // (on the corner: a few metres into the street from where its kerbs start, on its right going in)
        const s0 = Math.max(rd.ends[end].t + 2.5, 6);
        if (s0 > rd.L - 4) continue;
        const s = end ? rd.L - s0 : s0, dir: 1 | -1 = end ? -1 : 1;
        for (const side of [1, -1] as const) {
          const b = beside(rd, s, dir, side, 0.05);
          if (!inTile(b.x, b.z) || !roads.ok(b.x, b.z, 0.3, rd) || blocked(b.x, b.z, 0.5) || !room.take(b.x, b.z, 1.2)) continue;
          // (the plate along the street: its +x the street's way)
          out.names.push({ x: b.x, y: b.y, z: b.z, yaw: Math.atan2(-b.tz * side, b.tx * side), ar, en, main: MAIN.has(r.cls) || r.cls === "secondary" });
          done.add(key);
          here++;
          break;
        }
        if (out.names.length >= caps.names) break;
      }
      void id;
    }
  }

  // -- the rest, as there's room: what a driver's warned of on the main roads, and the town's small signs
  const crossings = tile.points.filter(q => q.kind === "crossing");
  for (const rd of lay.rds) {
    const r = rd.r, link = LINK(r.cls), main = BIG.has(r.cls) || r.cls === "motorway";
    if (r.cls === "service" || r.tunnel || r.bridge || r.roundabout || rd.L < 25) continue;
    const h = hash(r.way * 13 + Math.round(rd.L));
    for (const dir of r.oneWay ? [1] as const : [1, -1] as const) {
      const into = dir > 0 ? r.b : r.a, from = dir > 0 ? r.a : r.b, s = (d: number) => (dir > 0 ? d : rd.L - d);
      // (lights ahead)
      if (main && rd.L > 220 && nodes.get(into)?.signals) post(rd, s(rd.L - 130), dir, ["warn-signals"]);
      if (rd.urban && r.cls === "primary" && rd.L > 90 && nodes.get(into)?.signals && h < 0.5) post(rd, s(rd.L - 34), dir, ["no-u-turn"], r.oneWay ? -1 : 1);
      // (a road off, or a crossroads, on the open road)
      if (main && !rd.urban && !rd.st.fast && rd.L > 320 && !nodes.get(into)?.signals && !roundaboutAt(into)) {
        const arms = (armsAt.get(into) ?? []).filter(o => o !== rd && o.r.cls !== "service" && !LINK(o.r.cls));
        const [, , dx, dz] = at(rd.pts, rd.len, s(rd.L - 5));
        let left = false, right = false;
        for (const o of arms) {
          const out = o.r.a === into, [, , ox1, oz1] = at(o.pts, o.len, out ? 5 : o.L - 5), k = (out ? 1 : -1) * dir, turn = (dx * oz1 - dz * ox1) * k;
          if (turn > 0.5) right = true; else if (turn < -0.5) left = true;
        }
        if (left || right) post(rd, s(rd.L - 150), dir, [left && right ? "warn-crossroads" : left ? "warn-side-left" : "warn-side-right"]);
      }
      // (a slip road coming in from the right)
      if (rd.st.fast && !link && rd.L > 220 && (armsAt.get(into) ?? []).some(o => LINK(o.r.cls) && o.r.b === into)) post(rd, s(rd.L - 160), dir, ["warn-merge"]);
      // (onto a motorway)
      if (r.cls === "motorway_link" && rd.L > 40 && (armsAt.get(from) ?? []).some(o => o !== rd && BIG.has(o.r.cls))) post(rd, s(18), dir, ["motorway"]);
      if (link) continue;
      // (camels, out in the desert)
      if (main && !rd.urban && rd.L > 900 && h < 0.5) post(rd, s(rd.L * 0.3), dir, ["warn-animals"]);
      // (a bend sharper than the road's been till there)
      if (!rd.urban && rd.L > 240 && r.speed > 12) for (let d = 90; d < rd.L - 90; d += 30) {
        const [, , ax, az] = at(rd.pts, rd.len, s(d)), [, , bx, bz] = at(rd.pts, rd.len, s(d + 80));
        if (ax * bx + az * bz < 0.72) { post(rd, s(d - 60), dir, r.oneWay ? ["warn-bends"] : ["warn-bends", "no-overtaking"]); break; }
      }
      // (a street with no other end)
      if (MINOR.has(r.cls) && junction(from) && nodes.get(into)?.kind !== "edge" && degree(into) === 1 && rd.L > 60) post(rd, s(rd.ends[dir > 0 ? 0 : 1].t + 9), dir, ["no-through-road"]);
      if (r.oneWay && MINOR.has(r.cls) && rd.L > 60 && junction(from) && h < 0.3) post(rd, s(rd.ends[0].t + 8), dir, ["ahead-only"]);
      if (rd.urban && (r.cls === "secondary" || r.cls === "primary") && rd.L > 120 && h > 0.72) post(rd, s(rd.L * 0.5), dir, ["no-parking"]);
      // (the mapped crossings on the main roads)
      if (main && rd.urban) for (const q of crossings) {
        const [ax, az] = rd.pts[0]!, near = Math.hypot(q.x - ox - ax, q.z - oz - az) < rd.L + 5;
        if (!near) continue;
        for (let k = 1; k < rd.pts.length; k++) {
          const [px, pz] = rd.pts[k - 1]!, [cx, cz] = rd.pts[k]!;
          if (segDist(q.x - ox, q.z - oz, px, pz, cx, cz) > 2) continue;
          post(rd, rd.len[k - 1]! + Math.hypot(q.x - ox - px, q.z - oz - pz) - dir * 3, dir, ["crossing"]);
          break;
        }
      }
    }
  }

  // -- the flagpoles
  const pole = (x: number, z: number, h: number, why: Pole["why"], verge = true): boolean => {
    if (out.poles.length >= caps.poles || !inTile(x, z) || !roads.ok(x, z, 0.4, null, verge) || blocked(x, z, 0.8) || !room.take(x, z, 1.2)) return false;
    out.poles.push({ x, y: NaN, z, h, why });
    return true;
  };
  for (const f of data.f ?? []) {
    const [x, z, n, yaw, h] = f as FlagRec, ax = Math.cos(yaw), az = -Math.sin(yaw);
    for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * 4; pole(x + ax * u, z + az * u, h, "civic"); }
  }
  // (the big roundabouts of the main roads: flags round the middle, between the palms' rings)
  for (const is of lay.islands) {
    if (is.r < 12) continue;
    const big = lay.rds.some(rd => rd.r.roundabout && BIG.has(rd.r.cls) && Math.hypot(at(rd.pts, rd.len, rd.L / 2)[0] - is.cx, at(rd.pts, rd.len, rd.L / 2)[1] - is.cz) < is.r + rd.h + 12);
    if (!big) continue;
    const n = is.r >= 24 ? 3 : 1, R = n === 1 ? is.r * 0.52 : is.r * 0.52, a0 = hash(Math.round(is.cx) * 7 + Math.round(is.cz)) * Math.PI * 2;
    for (let q = 0; q < n; q++) {
      const a = a0 + q * Math.PI * 2 / n;
      const x = is.cx + ox + Math.cos(a) * R, z = is.cz + oz + Math.sin(a) * R;
      if (out.poles.length >= caps.poles || !inTile(x, z) || blocked(x, z, 0.5)) continue;
      // (on the island: off the ring's carriageway is all)
      if (!roads.ok(x, z, 0.4, null, false) || !room.take(x, z, 1)) continue;
      out.poles.push({ x, y: NaN, z, h: n === 3 ? 14 : 12, why: "roundabout" });
    }
  }
  // (the Gulf Road's showpieces: a row of five on the seaward verge)
  for (const [lat, lon] of GULF_SHOWPIECES) {
    const gx = (lon - 47.9758) * 97078.75140714366, gz = -(lat - 29.3727) * 110600;
    if (!inTile(gx, gz)) continue;
    let best: { rd: Rd; s: number; d: number } | null = null;
    for (const rd of lay.rds) {
      if (!(GULF_EN.test(rd.r.name ?? "") || GULF_AR.test(rd.r.nameAr ?? "")) || rd.r.tunnel || rd.r.bridge) continue;
      for (let s = 0; s <= rd.L; s += 5) {
        const [x, z] = at(rd.pts, rd.len, s), d = Math.hypot(x + ox - gx, z + oz - gz);
        if (d < 250 && (!best || d < best.d)) best = { rd, s, d };
      }
    }
    if (!best) continue;
    const rd = best.rd, side = seaSide(tile, rd, best.s, ox, oz);
    for (let q = -2; q <= 2; q++) {
      const s = best.s + q * 12;
      if (s < 2 || s > rd.L - 2) continue;
      for (const extra of [rd.st.side + 1.6, rd.st.side + 3, rd.st.side + 5]) {
        const b = beside(rd, s, 1, side, extra);
        if (pole(b.x, b.z, 12, "gulf", false)) break;
      }
    }
  }
  // (the approach to a border post: a pair every 30 m for 150 m in, either side of the road)
  for (const bp of p.borders ?? []) {
    for (let q = 0; q < 5; q++) {
      const cx = bp.x + bp.dx * q * 30, cz = bp.z + bp.dz * q * 30;
      if (!inTile(cx, cz)) continue;
      for (const side of [1, -1]) {
        for (let off = 10; off <= 40; off += 3) {
          const x = cx - bp.dz * off * side, z = cz + bp.dx * off * side;
          if (roads.ok(x, z, 0.4, null, true)) { pole(x, z, 12, "border"); break; }
        }
      }
    }
  }
  return out;
}

/** the buildings' outlines by 50 m cell */
class Outlines {
  private readonly cells = new Map<number, number[]>();
  constructor(private readonly rings: readonly P2[][]) {
    rings.forEach((r, k) => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      for (let i = Math.floor((x0 - 2) / 50); i <= Math.floor((x1 + 2) / 50); i++) for (let j = Math.floor((z0 - 2) / 50); j <= Math.floor((z1 + 2) / 50); j++) {
        const key = i * 100003 + j;
        (this.cells.get(key) ?? this.cells.set(key, []).get(key)!).push(k);
      }
    });
  }
  hit(x: number, z: number, m: number): boolean {
    for (const k of this.cells.get(Math.floor(x / 50) * 100003 + Math.floor(z / 50)) ?? []) {
      const r = this.rings[k]!;
      if (inPoly(x, z, r) || ringNear(x, z, r, m)) return true;
    }
    return false;
  }
}

function ringNear(x: number, z: number, r: readonly P2[], m: number): boolean {
  if (m <= 0) return false;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) if (segDist(x, z, r[b]![0], r[b]![1], r[a]![0], r[a]![1]) < m) return true;
  return false;
}

/** which side of a road (1 its right, −1 its left, going along) the sea is: the side nearer the tile's coast */
function seaSide(tile: RealTile, rd: Rd, s: number, ox: number, oz: number): 1 | -1 {
  const [x, z, dx, dz] = at(rd.pts, rd.len, s);
  const wx = x + ox, wz = z + oz;
  let best = Infinity, side: 1 | -1 = 1;
  for (const piece of tile.coast) for (let k = 1; k < piece.length; k++) {
    const [ax, az] = piece[k - 1]!, [bx, bz] = piece[k]!;
    const d = segDist(wx, wz, ax, az, bx, bz);
    if (d < best) {
      best = d;
      const mx = (ax + bx) / 2 - wx, mz = (az + bz) / 2 - wz;
      side = mx * -dz + mz * dx >= 0 ? 1 : -1;
    }
  }
  return side;
}

/** a road's own data, for the tests: the TileRoad a plan's thing stands by isn't kept, so this finds the nearest */
export function nearestRoad(tile: RealTile, x: number, z: number): { r: TileRoad; d: number } | null {
  let best: { r: TileRoad; d: number } | null = null;
  for (const r of tile.roads) for (let k = 1; k < r.pts.length; k++) {
    const d = segDist(x, z, r.pts[k - 1]![0], r.pts[k - 1]![1], r.pts[k]![0], r.pts[k]![1]);
    if (!best || d < best.d) best = { r, d };
  }
  return best;
}
