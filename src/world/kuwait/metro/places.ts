import type { Kit, KitSolid } from "../../kit/Kit";
import * as places from "../../kit/lib/places";
import type { Life, StadiumSpec } from "../../kit/lib/places";
import type { Road } from "../../traffic/roads";
import { RoadGrid } from "../../traffic/roadnet";
import type { KuwaitMap } from "../KuwaitMap";
import { along, lengths, type P2 } from "./Ground";
import { bearing, polar, type Net } from "./net";

/**
 * Where Kuwait City's parks, cultural hubs and hangouts go (the pieces are in kit/lib/places): Al
 * Shaheed Park in the old town, Green Island off the Gulf Road, the Cultural Centre and the
 * Scientific Center (with the ferry to Failaka beside it) on the Salmiya side, and the football
 * stadiums. Each is put on ground the city's districts left free, on land, clear of every road and
 * of what's already built; the ground each takes is claimed, so what's built after keeps off it.
 * See docs/places.md for where each really is, and the references.
 */

/** a rectangle of ground: centred (x, z), turned by yaw (its own x is (cos, −sin), as the Kit turns), w along its own x, d along its own z */
export interface Rect { x: number; z: number; yaw: number; w: number; d: number }

/** what the city lends the places while it's being built */
export interface PlaceHost {
  kit: Kit;
  map: KuwaitMap;
  net: Net;
  /** the roads laid so far */
  roads: Road[];
  /** everything solid placed so far within r of (x, z) */
  solidsNear(x: number, z: number, r: number): KitSolid[];
  /** the ground taken so far (the districts' blocks), and taking more */
  taken: Rect[];
  claim(r: Rect, name: string): void;
  life: Life;
  spots: { name: string; x: number; z: number; heading: number }[];
}

/** the ferry's pier: where it leaves the shore, which way it points (out to sea), how long, its deck's height; `out`: the way out from its end to open water, where it lies in a harbour */
export interface PierSpot { x: number; z: number; dir: P2; len: number; top: number; name: string; out?: readonly P2[] }

export interface PlacesBuilt {
  /** where each one went (for the tests, and the map) */
  sites: Record<string, Rect>;
  pier: PierSpot | null;
}

/**
 * Al Shaheed Park's ground: the long curving strip between the old town's ring roads (Soor Street and
 * the First Ring Road, east of Al Hamra) where the park really is, clear of every street by a
 * sidewalk's width and a little more (tests/places.test.ts checks it against city.json's roads).
 * [z, x west, x east], north to south.
 */
export const SHAHEED: readonly (readonly [number, number, number])[] = [
  [80, 15204, 15213.5], [85, 15203.5, 15217], [90, 15203, 15220.5], [95, 15202.5, 15224.5], [100, 15202, 15228], [105, 15201.5, 15229.5],
  [110, 15201, 15230], [115, 15201, 15230.5], [120, 15200, 15230], [125, 15199.5, 15229.5], [130, 15199, 15229.5], [135, 15198, 15229],
  [140, 15197, 15228.5], [145, 15196, 15228], [150, 15195, 15227.5], [155, 15193.5, 15226.5], [160, 15192, 15225.5], [165, 15190.5, 15224],
  [170, 15188.5, 15223], [175, 15187, 15221.5], [180, 15185, 15220.5], [185, 15183.5, 15219], [190, 15181.5, 15218], [195, 15180, 15216.5],
  [200, 15178.5, 15215.5], [205, 15176.5, 15214], [210, 15175, 15213], [215, 15173, 15211.5], [220, 15171.5, 15209.5], [225, 15169.5, 15208],
  [230, 15168, 15206], [235, 15166, 15204], [240, 15163.5, 15202], [245, 15159.5, 15199.5], [250, 15155.5, 15197.5], [255, 15151.5, 15195.5],
  [260, 15147.5, 15193], [265, 15143, 15190], [270, 15138.5, 15186.5], [275, 15134, 15183], [280, 15129.5, 15179.5], [285, 15126.5, 15176],
  [290, 15126, 15172.5], [295, 15130, 15169], [300, 15135, 15164.5], [305, 15140, 15158.5],
];

/** Whether (x, z) is in Al Shaheed Park (or within `grow` of it): the old town builds nothing there. */
export function inShaheedPark(x: number, z: number, grow = 0): boolean {
  const s = SHAHEED;
  if (z < s[0]![0] - grow || z > s[s.length - 1]![0] + grow) return false;
  const zz = Math.min(s[s.length - 1]![0], Math.max(s[0]![0], z));
  return x > places.lerpStrip(s, zz, 1) - grow && x < places.lerpStrip(s, zz, 2) + grow;
}

/** Green Island's middle (the island itself is in the city's ground: OSM's coast) */
export const GREEN_ISLAND: P2 = [16012, 332];
/** the old town's ground is raised to the kerb's height */
const KERB_Y = 0.17;

// ---- rectangles ----------------------------------------------------------------------------------

/** a point of a rectangle (its own u, v from its middle), in the world */
export function rectPoint(r: Rect, u: number, v: number): P2 {
  const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
  return [r.x + u * c + v * s, r.z - u * s + v * c];
}

/** points over a rectangle (grown by `grow`), at most `step` apart, its edges included */
export function rectSamples(r: Rect, grow: number, step: number): P2[] {
  const out: P2[] = [], w = r.w + 2 * grow, d = r.d + 2 * grow;
  const nu = Math.max(1, Math.ceil(w / step)), nv = Math.max(1, Math.ceil(d / step));
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) out.push(rectPoint(r, -w / 2 + w * i / nu, -d / 2 + d * j / nv));
  return out;
}

/** Whether two turned rectangles overlap (separating axes), `gap` metres apart counting as touching. */
export function rectsOverlap(a: Rect, b: Rect, gap = 0): boolean {
  const axes = [a.yaw, b.yaw];
  const corners = (r: Rect) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => rectPoint(r, u! * (r.w / 2 + gap / 2), v! * (r.d / 2 + gap / 2)));
  const ca = corners(a), cb = corners(b);
  for (const yaw of axes) for (const [ax, az] of [[Math.cos(yaw), -Math.sin(yaw)], [Math.sin(yaw), Math.cos(yaw)]] as const) {
    const pa = ca.map(p => p[0] * ax + p[1] * az), pb = cb.map(p => p[0] * ax + p[1] * az);
    if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
  }
  return true;
}

const solidRect = (s: KitSolid): Rect => ({ x: s.x, z: s.z, yaw: s.yaw, w: s.w, d: s.d });

/**
 * Whether a rectangle is free to build on: on land (`land` metres clear of the sea), `margin`
 * clear of every road, and of every block and solid already there.
 */
export function freeRect(host: PlaceHost, grid: RoadGrid, r: Rect, margin: number, land: number): boolean {
  for (const [x, z] of rectSamples(r, 0, 8)) if (!host.net.land(x, z, land)) return false;
  for (const [x, z] of rectSamples(r, margin, 5)) if (grid.on(x, z, 0) >= 0) return false;
  if (host.taken.some(t => rectsOverlap(t, r, 2))) return false;
  const reach = Math.hypot(r.w, r.d) / 2 + 40;
  return !host.solidsNear(r.x, r.z, reach).some(s => rectsOverlap(solidRect(s), r, 1));
}

/**
 * The free rectangle nearest `want` (within `reach`), turned by one of `yaws` (each a number, or
 * "out": its front, +z, away from the rings' centre, "in": towards it), or null.
 */
export function findSite(host: PlaceHost, grid: RoadGrid, want: P2, w: number, d: number, yaws: (number | "out" | "in")[], reach: number, margin = 10, land = 8): Rect | null {
  const tries: { x: number; z: number; d: number }[] = [];
  for (let x = -reach; x <= reach; x += 12) for (let z = -reach; z <= reach; z += 12) { const dd = Math.hypot(x, z); if (dd <= reach) tries.push({ x: want[0] + x, z: want[1] + z, d: dd }); }
  tries.sort((a, b) => a.d - b.d);
  for (const t of tries) for (const y of yaws) {
    const yaw = y === "out" ? bearing(t.x, t.z) : y === "in" ? bearing(t.x, t.z) + Math.PI : y;
    const r = { x: t.x, z: t.z, yaw, w, d };
    if (freeRect(host, grid, r, margin, land)) return r;
  }
  return null;
}

/**
 * Somewhere to arrive at a place: just outside its rectangle (its front first, then its sides, its
 * back, its corners), off the roads, on land, clear of everything built; facing the place.
 */
export function clearSpot(host: PlaceHost, grid: RoadGrid, r: Rect, gap = 10): [number, number, number] | null {
  const u = r.w / 2 + gap, v = r.d / 2 + gap;
  for (const [a, b] of [[0, v], [u, 0], [-u, 0], [0, -v], [u * 0.5, v], [-u * 0.5, v], [u, v], [-u, v], [u, -v], [-u, -v]] as const) {
    const [x, z] = rectPoint(r, a, b), me: Rect = { x, z, yaw: 0, w: 2, d: 2 };
    if (grid.on(x, z, 3) >= 0 || !host.net.land(x, z, 3)) continue;
    if (host.taken.some(t => rectsOverlap(t, me)) || host.solidsNear(x, z, 30).some(s => rectsOverlap(solidRect(s), me))) continue;
    return [x, z, Math.atan2(r.x - x, r.z - z)];
  }
  return null;
}

// ---- the places -------------------------------------------------------------------------------------

/** Build them all (once the districts are laid, before the coast and the outskirts). */
export function buildPlaces(host: PlaceHost): PlacesBuilt {
  const out: PlacesBuilt = { sites: {}, pier: null };
  const k = host.kit, grid = new RoadGrid(host.roads);
  const spot = (name: string, x: number, z: number, heading: number) => host.spots.push({ name, x, z, heading });
  const claim = (name: string, r: Rect) => { host.claim(r, name); out.sites[name] = r; };

  // Al Shaheed Park, in the old town (its ground left free by the old town: see inShaheedPark)
  {
    k.place(0, KERB_Y, 0, 0, () => places.shaheedPark(k, SHAHEED, host.life, 965));
    const [z, a, b] = SHAHEED[5]!, hx = 15171.41, hz = -59.78;
    // (from the north tip: Al Hamra framed in the portal)
    const x = (a + b) / 2;
    spot("Al Shaheed Park", x, z + 12, Math.atan2(hx - x, hz - z));
    out.sites["Al Shaheed Park"] = { x: (15140 + 15215) / 2, z: 192, yaw: 0, w: 90, d: 230 };
  }

  // Green Island: the round island the coast already has, joined to the shore by a neck of land
  // where the bridge goes; the amphitheatre looks out the way the sea's most open
  {
    const [cx, cz] = GREEN_ISLAND, m = host.map, N = 72, CAP = 95;
    const raw: number[] = [];
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2;
      let d = 10;
      while (d < CAP && m.coastAt(cx + Math.sin(a) * d, cz + Math.cos(a) * d) > 0) d += 1;
      raw.push(d);
    }
    const shore = raw.filter(d => d < CAP).sort((p, q) => p - q), R = shore[shore.length >> 1] ?? 55;
    // (the neck: the directions the land runs on into the mainland; the bridge down its middle)
    let sx = 0, sz = 0, open = 0, most = -Infinity;
    raw.forEach((d, i) => {
      const a = i / N * Math.PI * 2;
      if (d >= CAP) { sx += Math.sin(a); sz += Math.cos(a); }
      const far = m.coastAt(cx + Math.sin(a) * (R + 140), cz + Math.cos(a) * (R + 140));
      if (-far > most) { most = -far; open = a; }
    });
    const bridge = sx || sz ? Math.atan2(sx, sz) : -Math.PI / 2;
    const edge = (a: number) => {
      const f = ((a / (Math.PI * 2)) % 1 + 1) % 1 * N, i = Math.floor(f) % N, t = f - Math.floor(f);
      const e0 = Math.min(raw[i]!, R * 1.15), e1 = Math.min(raw[(i + 1) % N]!, R * 1.15);
      return e0 + (e1 - e0) * t;
    };
    k.place(cx, 0, cz, 0, () => places.greenIsland(k, edge, open, bridge, host.life, 1988));
    const len = 26, d0 = edge(bridge) - 4, bx = cx + Math.sin(bridge) * (d0 + len / 2), bz = cz + Math.cos(bridge) * (d0 + len / 2);
    k.place(bx, 0, bz, bridge, () => places.islandBridge(k, len, host.life));
    claim("Green Island", { x: cx, z: cz, yaw: 0, w: R * 2 + 30, d: R * 2 + 30 });
    claim("Green Island bridge", { x: bx, z: bz, yaw: bridge, w: 14, d: len + 10 });
    spot("Green Island", bx + Math.sin(bridge) * (len / 2 + 5), bz + Math.cos(bridge) * (len / 2 + 5), bridge + Math.PI);
  }

  // the Gulf Road's run down the Salmiya coast: the Scientific Center on the waterfront, the ferry beside it
  const gulf = host.net.gulf, glen = lengths(gulf.pts), gtotal = glen[glen.length - 1]!;
  const sideOf = (x: number, z: number, dx: number, dz: number) => (host.map.coastAt(x - dz * 40, z + dx * 40) < host.map.coastAt(x + dz * 40, z - dx * 40) ? 1 : -1);
  {
    const W = 104, D = 46;
    let best: { r: Rect; deck: number; score: number } | null = null;
    for (let s = gtotal * 0.62; s < gtotal - 50; s += 8) {
      const [x, z, dx, dz] = along(gulf.pts, glen, s), side = sideOf(x, z, dx, dz), sx = -dz * side, sz = dx * side;
      for (const off of [12, 18, 24]) {
        const o = gulf.half + off + D / 2, r: Rect = { x: x + sx * o, z: z + sz * o, yaw: Math.atan2(-sx, -sz), w: W, d: D };
        if (!freeRect(host, grid, r, 4, 2)) continue;
        // (how far from its back to the water: the boardwalk reaches out over it)
        const [bx, bz] = rectPoint(r, 0, -D / 2);
        let reachSea = 0;
        while (reachSea < 40 && host.map.coastAt(bx + sx * reachSea, bz + sz * reachSea) > -1) reachSea += 1;
        if (reachSea >= 40) continue;
        const score = reachSea + Math.abs(s - gtotal * 0.86) * 0.05;
        if (!best || score < best.score) best = { r, deck: Math.max(7, Math.min(24, reachSea + 6)), score };
      }
    }
    if (best) {
      const { r, deck } = best;
      k.place(r.x, 0, r.z, r.yaw, () => places.scientificCenter(k, r.w, r.d, deck, host.life, 2000));
      // (its boardwalk reaching out behind it over the water)
      const [cx, cz] = rectPoint(r, 0, -deck / 2);
      claim("The Scientific Center", { ...r, x: cx, z: cz, d: r.d + deck });
      const [fx, fz] = rectPoint(r, 0, r.d / 2 + 6);
      spot("The Scientific Center", fx, fz, r.yaw + Math.PI);
      // the ferry terminal and its pier, just along the shore
      for (const u of [r.w / 2 + 22, -r.w / 2 - 22, r.w / 2 + 40, -r.w / 2 - 40]) {
        const t: Rect = { x: rectPoint(r, u, 0)[0], z: rectPoint(r, u, 0)[1], yaw: r.yaw, w: 22, d: 18 };
        if (!freeRect(host, grid, t, 3, 1)) continue;
        // (the pier: from the terminal's back, out along −z of it, as far as the water's a few metres deep)
        const ox = -Math.sin(r.yaw), oz = -Math.cos(r.yaw), [px, pz] = rectPoint(t, 0, -t.d / 2);
        let len = 30;
        while (len < 110 && host.map.coastAt(px + ox * len, pz + oz * len) > -28) len += 4;
        k.place(t.x, 0, t.z, r.yaw, () => places.ferryTerminal(k, host.life, () => 0.5));
        const name = { ar: "عبارة فيلكا", en: "Ferry to Failaka" };
        k.place(px, 0, pz, r.yaw + Math.PI, () => places.ferryPier(k, len, 7, 1.4, host.life, name));
        const [cx, cz] = rectPoint(t, 0, -len / 2);
        claim("Ferry terminal", { ...t, x: cx, z: cz, d: t.d + len });
        out.pier = { x: px, z: pz, dir: [ox, oz], len, top: 1.4, name: "Ras Salmiya" };
        spot("Ferry to Failaka (Ras Salmiya)", t.x - ox * (t.d / 2 + 5), t.z - oz * (t.d / 2 + 5), r.yaw + Math.PI);
        break;
      }
    }
  }

  // the Cultural Centre: inland of the Gulf Road, between the coast and Salmiya's blocks
  {
    const W = 150, D = 88;
    let site: Rect | null = null;
    for (let s = gtotal * 0.5; s < gtotal - 40 && !site; s += 12) {
      const [x, z, dx, dz] = along(gulf.pts, glen, s), side = -sideOf(x, z, dx, dz), sx = -dz * side, sz = dx * side;
      for (const off of [14, 24, 40, 60] as const) {
        const o = gulf.half + off + D / 2, r: Rect = { x: x + sx * o, z: z + sz * o, yaw: Math.atan2(-sx, -sz), w: W, d: D };
        if (freeRect(host, grid, r, 8, 10)) { site = r; break; }
      }
    }
    site ??= findSite(host, grid, [16330, 920], W, D, ["in", "out"], 420, 8, 10);
    if (site) {
      const r = site;
      k.place(r.x, 0, r.z, r.yaw, () => places.culturalCentre(k, r.w, r.d, host.life, 2018));
      claim("Sheikh Abdullah Al Salem Cultural Centre", r);
      const at = clearSpot(host, grid, r, 8);
      if (at) spot("Sheikh Abdullah Al Salem Cultural Centre", ...at);
    }
  }

  // Jaber Al-Ahmad International Stadium: past the Seventh Ring, south-west, towards Ardiya
  {
    const spec: StadiumSpec = { L: 184, W: 150, depth: 24, height: 26, roof: true, track: true, seats: ["#1f5fa8", "#2f7fc8"], name: { ar: "استاد جابر الأحمد الدولي", en: "Jaber Al-Ahmad International Stadium" } };
    const r = findSite(host, grid, polar(2010, -40 * Math.PI / 180), spec.L + 16, spec.W + 16, ["in", Math.PI / 2 + bearing(...polar(2010, -40 * Math.PI / 180)), 0, Math.PI / 2], 420, 10, 10);
    if (r) {
      k.place(r.x, 0, r.z, r.yaw, () => places.stadium(k, spec, host.life));
      claim("Jaber Al-Ahmad International Stadium", r);
      const at = clearSpot(host, grid, r, 10);
      if (at) spot("Jaber Al-Ahmad International Stadium", ...at);
    }
  }
  return out;
}

/** the club stadium's district, and the stadium (Kazma SC's ground, in Adailiya) */
export const CLUB_DISTRICT = "Adailiya";
const CLUB: StadiumSpec = { L: 150, W: 118, depth: 18, height: 17, roof: false, track: false, seats: ["#e8a317", "#f2c94c"], name: { ar: "استاد الصداقة والسلام", en: "Al-Sadaqua Walsalam Stadium" } };

/**
 * A district block given over to the club stadium (the first of its district's blocks that's big
 * enough): true if it took the block. `b`: the block (its own +z points away from the rings' centre).
 */
export function clubStadium(host: Pick<PlaceHost, "kit" | "life" | "spots">, b: Rect & { district: string }, done: { club?: boolean }): boolean {
  if (done.club || b.district !== CLUB_DISTRICT || b.w < CLUB.L + 20 || b.d < CLUB.W + 16) return false;
  done.club = true;
  const k = host.kit;
  k.place(b.x, 0, b.z, b.yaw, () => {
    k.place(0, 0, 0, 0, () => places.stadium(k, CLUB, host.life));
    // the car park round it
    k.lod(0);
    k.quad([-b.w / 2 + 2, 0.015, b.d / 2 - 2], [b.w / 2 - 2, 0.015, b.d / 2 - 2], [b.w / 2 - 2, 0.015, -b.d / 2 + 2], [-b.w / 2 + 2, 0.015, -b.d / 2 + 2], "#6f6c66");
  });
  const [fx, fz] = rectPoint(b, 0, -CLUB.W / 2 - 6);
  host.spots.push({ name: "Al-Sadaqua Walsalam Stadium", x: fx, z: fz, heading: b.yaw });
  return true;
}
