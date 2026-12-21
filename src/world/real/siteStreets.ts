/**
 * Real-size Kuwait's streets round the landmarks: the per-site rules the street tiles get as they're
 * loaded (the tiles themselves, built by tools/kuwait/build_streets.py, are left as they are).
 *
 * A site's footprint is kept clear of the streets by where it's put (tests/realsites.test.ts checks
 * every one), but not of the service roads: a car park's aisle, a mall's drive, a garage ramp often
 * runs on into the building OpenStreetMap draws over it. Those are cut back here to stop short of
 * the site's walls (a dead end at the kerb, the way a drive meets a garage door): each stretch of a
 * service road that's on a site's ground goes, and the stretches either side of it end there, at
 * an end of their own (a node no other piece has, so the street layout ends it as a dead end).
 * A service road wholly on a site's ground is dropped. (A site's round plaza, where it's wider than
 * its footprint, counts as its ground here: `SiteDef.plaza`.)
 */
import type { RealTile, TileRoad } from "./types";
import { TILE } from "./geo";
import { edgeDist, footprint, inPoly, onFoot, type P2, type Site } from "./sites";

/** how far short of a site's walls a service road's kerb stops, m */
export const SERVICE_STOP = 2;

/** the sites whose footprints reach tile (i, j) (and a little past it): each its outline (world) and box, grown by the stop */
function sitesOver(sites: readonly Site[], i: number, j: number): { s: Site; p: P2[]; box: [number, number, number, number] }[] {
  const M = 60, x0 = i * TILE - M, z0 = j * TILE - M, x1 = (i + 1) * TILE + M, z1 = (j + 1) * TILE + M, out = [];
  for (const s of sites) {
    // (the border posts stand across the highways; an overlay leaves the streets crossing it as they are)
    if (s.kind === "border" || s.overlay) continue;
    const p = footprint(s);
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const [x, z] of p) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, z); d = Math.max(d, z); }
    if (s.plaza) { a = Math.min(a, s.x - s.plaza); c = Math.max(c, s.x + s.plaza); b = Math.min(b, s.z - s.plaza); d = Math.max(d, s.z + s.plaza); }
    if (c < x0 || a > x1 || d < z0 || b > z1) continue;
    out.push({ s, p, box: [a - SERVICE_STOP, b - SERVICE_STOP, c + SERVICE_STOP, d + SERVICE_STOP] as [number, number, number, number] });
  }
  return out;
}

/** the service roads of a tile cut back off the sites' ground (in place; the same tile back) */
export function trimServiceRoads(tile: RealTile, sites: readonly Site[]): RealTile {
  const here = sitesOver(sites, tile.i, tile.j);
  if (!here.length) return tile;
  const on = (x: number, z: number, g: number) => here.some(({ s, p, box }) => x >= box[0] - g && x <= box[2] + g && z >= box[1] - g && z <= box[3] + g &&
    ((s.poly ? inPoly(x, z, p) || edgeDist(x, z, p) <= g : onFoot(s, x, z, g)) || (!!s.plaza && Math.hypot(x - s.x, z - s.z) <= s.plaza + g)));
  const near = (r: TileRoad) => here.some(({ box }) => r.pts.some(([x, z], k) => {
    const [x2, z2] = r.pts[k + 1] ?? [x, z];
    const g = r.width / 2;
    return Math.max(x, x2) >= box[0] - g && Math.min(x, x2) <= box[2] + g && Math.max(z, z2) >= box[1] - g && Math.min(z, z2) <= box[3] + g;
  }));
  const out: TileRoad[] = [];
  let fresh = 0;
  for (const r of tile.roads) {
    if (r.cls !== "service" || r.tunnel || r.bridge || !near(r)) { out.push(r); continue; }
    // (along it a metre at a time: on a site's ground or off it)
    // (its kerb that far short of the walls)
    const g = SERVICE_STOP + r.width / 2, pts: P2[] = [], ys: number[] = [], inside: boolean[] = [];
    for (let k = 0; k + 1 < r.pts.length; k++) {
      const [ax, az] = r.pts[k]!, [bx, bz] = r.pts[k + 1]!, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
      for (let q = 0; q < n; q++) {
        const t = q / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        pts.push([x, z]); ys.push(r.ys[k]! + (r.ys[k + 1]! - r.ys[k]!) * t); inside.push(on(x, z, g));
      }
    }
    const last = r.pts[r.pts.length - 1]!;
    pts.push(last); ys.push(r.ys[r.ys.length - 1]!); inside.push(on(last[0], last[1], g));
    if (!inside.some(Boolean)) { out.push(r); continue; }
    // the stretches off the sites' ground that keep one of its own ends (the rest, between two sites, go)
    const runs: [number, number][] = [];
    for (let k = 0; k < pts.length;) {
      if (inside[k]) { k++; continue; }
      let e = k;
      while (e + 1 < pts.length && !inside[e + 1]) e++;
      runs.push([k, e]);
      k = e + 1;
    }
    for (const [s0, s1] of runs) {
      if (s0 !== 0 && s1 !== pts.length - 1) continue;
      if (s1 - s0 < 2) continue;
      // (its own points, but for the dense ones between, and the cut end)
      const keep: number[] = [];
      for (let k = s0; k <= s1; k++) if (k === s0 || k === s1 || r.pts.some(p => p[0] === pts[k]![0] && p[1] === pts[k]![1])) keep.push(k);
      const id = 0x7f000000 + ((r.way * 7 + fresh++) & 0xffffff);
      out.push({ ...r, pts: keep.map(k => pts[k]!), ys: keep.map(k => ys[k]!), a: s0 === 0 ? r.a : id, b: s1 === pts.length - 1 ? r.b : id });
    }
  }
  tile.roads = out;
  return tile;
}
