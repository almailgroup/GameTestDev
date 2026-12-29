/**
 * Real-size Kuwait: a tile's streets, as meshes and physics (asphalt, paint, kerbs, pavements,
 * junctions, roundabouts, bridges, underpasses).
 *
 * How it goes (streets/): the tile's roads are planned (layout.ts: each piece's ends cut back to its
 * junctions, what it stands on, the medians and islands), their asphalt laid as convex polygons cut
 * against each other so nothing overlaps (surface.ts), painted (paint.ts), edged with kerbs and
 * pavements, shoulders, parapets or walls wherever the asphalt has an open edge (sides.ts), and the
 * concrete built (structures.ts). Two or three draw calls a tile: the flat surfaces in the game's road
 * material, the concrete, the kerbs.
 */
import * as THREE from "three";
import { TILE } from "./geo";
import type { RealTile } from "./types";
import { clearOf, layout, layoutBeside, Seg, yAt, type Rd } from "./streets/layout";
import { buildSurface, trimmed } from "./streets/surface";
import { buildPaint } from "./streets/paint";
import { parkingBays } from "./streets/bays";
import { chains, sideItems, trimmedChains } from "./streets/sides";
import { barriers, bridges, edgings, kerbs, laid, raisedSides, walls, type Solids } from "./streets/structures";
import { FlatBuilder, SolidBuilder, streetMesh, type MeshArrays } from "./streets/meshes";
import { C, H, KERB_W } from "./streets/style";

/** what the street builder needs to know about the ground */
export interface StreetEnv {
  /** the bare ground's height (TerrainGrid.heightAt: before any road is laid) */
  ground(x: number, z: number): number;
  /** the ground's height as it's laid (the roads' corridors in it), if known: the car parks' bays are painted on it */
  surface?(x: number, z: number): number;
  mobile: boolean;
}

/**
 * Where the ground has to make way for a road: the terrain builder lays the ground to `ys` (`flatten`),
 * digs down to it (`cut`, an underpass), banks up to it (`raise`, a ramp) or only keeps under it (`under`, a bridge) within `half` of the line,
 * blending back to the bare ground over `blend` more.
 */
export interface Corridor {
  pts: [number, number][];
  ys: number[];
  half: number;
  blend: number;
  mode: "flatten" | "cut" | "raise" | "land" | "under";
  /** the ground's kept from coming up over `ys` this near the line, whatever other road would lift it there */
  clear?: number;
}

export interface StreetBuild {
  /** the tile's street meshes, placed at the tile's corner (i·TILE, 0, j·TILE) */
  group: THREE.Group;
  /** world triangles (x, y, z × 3 each) for the physics: bridge decks and anything else not on the ground */
  deckTris: Float32Array;
  /** and of the streets on the ground as they're drawn: asphalt, verges, kerbs, pavements, medians, islands (none at lod 1) */
  laidTris: Float32Array;
  dispose(): void;
}

/** what a build cost (also in group.userData.streets) */
export interface StreetStats { ms: number; triangles: number; drawCalls: number; pieces: number; junctions: number }

/** the height `e` past a road's end by its last piece's slope alone (the ground beyond a tile's edge takes the lower of this and the road's own: a steep one would lift it through the next tile's road) */
function pastEnd(rd: Rd, end: 0 | 1, e: number): number {
  const { len, ys } = rd, n = ys.length, a = end ? n - 1 : 0, b = end ? n - 2 : 1;
  return ys[a]! + (ys[a]! - ys[b]!) * e / (Math.abs(len[a]! - len[b]!) || 1);
}

/** a deck's surface is at least this far over the ground, m */
const UNDER_DECK = 0.25;

/**
 * The corridors of a tile's roads (cheap: the terrain needs them before it's built). With the bare
 * ground's height (`ground`, the same as StreetEnv's) it can tell ramps and cuttings the map doesn't
 * tag; without, it goes by the tags (bridge, tunnel, layer).
 */
export function streetCorridors(tile: RealTile, ground?: (x: number, z: number) => number): Corridor[] {
  const lay = layout(tile, ground), out: Corridor[] = [], { ox, oz } = lay;
  const W = (x: number, z: number): [number, number] => [x + ox, z + oz];
  for (const rd of lay.rds) {
    const sideW = (rd.urban ? KERB_W : 0) + rd.st.side + 1, clear = clearOf(rd);
    // (runs of the same footing; nothing under a deck)
    let k0 = 0;
    for (let k = 1; k <= rd.seg.length; k++) {
      if (k < rd.seg.length && rd.seg[k] === rd.seg[k0]) continue;
      const mode = rd.seg[k0]!;
      {
        const pts: [number, number][] = [], ys: number[] = [];
        for (let q = k0; q <= k; q++) { pts.push(W(rd.pts[q]![0], rd.pts[q]![1])); ys.push(rd.ys[q]!); }
        // (run on past the tile's edge, so the ground meets the next tile's)
        if (k0 === 0 && rd.ends[0].ext > 0) { const e = rd.ends[0].ext, [a, b] = [rd.pts[0]!, rd.pts[1]!], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; pts.unshift(W(a[0] - (b[0] - a[0]) / l * e, a[1] - (b[1] - a[1]) / l * e)); ys.unshift(Math.min(yAt(rd, -e), pastEnd(rd, 0, e))); }
        if (k === rd.seg.length && rd.ends[1].ext > 0) { const e = rd.ends[1].ext, n = rd.pts.length, [a, b] = [rd.pts[n - 2]!, rd.pts[n - 1]!], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; pts.push(W(b[0] + (b[0] - a[0]) / l * e, b[1] + (b[1] - a[1]) / l * e)); ys.push(Math.min(yAt(rd, rd.L + e), pastEnd(rd, 1, e))); }
        if (mode === Seg.Deck) out.push({ pts, ys: ys.map(y => y - UNDER_DECK), half: 0, blend: 0, mode: "under", clear: rd.h + 0.5 });
        else if (mode === Seg.Cut) out.push({ pts, ys, half: rd.h + 0.6, blend: 1.5, mode: "cut" });
        else if (mode === Seg.Bank && rd.r.cls !== "service") out.push({ pts, ys, half: rd.h + sideW, blend: 8, mode: "raise", clear });
        // (a service road, a quay's or a beach car park's aisle, levels the land only: its edge is often
        // the water's, and its blend would pull the sea up level with it)
        else if (rd.r.cls === "service") out.push({ pts, ys, half: rd.h + sideW, blend: 6, mode: "land", clear });
        else out.push({ pts, ys, half: rd.h + sideW, blend: 6, mode: "flatten", clear });
      }
      k0 = k;
    }
  }
  // junctions: the ground flat under the corners too
  for (const j of lay.junctions) {
    if (j.deck) continue;
    // (at the top of a rise its asphalt goes straight across from arm to arm, lower than their own lines meet: the ground's kept under that)
    const ends = j.arms.map(a => a.rd.ys[a.end ? a.rd.ys.length - 1 : 0]!), dip = Math.max(...ends) - j.arms.reduce((m, a) => m + yAt(a.rd, a.end ? Math.max(0, a.rd.L - a.t) : Math.min(a.rd.L, a.t)), 0) / j.arms.length;
    j.arms.forEach((a, i) => {
      const rd = a.rd, reach = Math.min(rd.L, a.t + 2), n = Math.max(2, Math.ceil(reach / 5)), pts: [number, number][] = [], ys: number[] = [];
      for (let q = 0; q <= n; q++) {
        const s = a.end ? rd.L - reach * q / n : reach * q / n;
        let x = 0, z = 0;
        { const { pts: P, len } = rd; let m = 1; while (m < P.length - 1 && len[m]! < s) m++; const A = P[m - 1]!, B = P[m]!, f = Math.max(0, Math.min(1, (s - len[m - 1]!) / (len[m]! - len[m - 1]! || 1))); x = A[0] + (B[0] - A[0]) * f; z = A[1] + (B[1] - A[1]) * f; }
        pts.push(W(x, z)); ys.push(yAt(rd, s));
      }
      const cut = rd.seg[a.end ? rd.seg.length - 1 : 0] === Seg.Cut;
      out.push({ pts, ys, half: Math.max(j.reach[i]!, rd.h) + (cut ? 0.6 : (rd.urban ? KERB_W : 0) + rd.st.side + 1), blend: cut ? 1.5 : 6, mode: cut ? "cut" : rd.r.cls === "service" ? "land" : "flatten" });
      if (dip > 0.02) out.push({ pts, ys: ys.map(y => y - dip * 1.5), half: 0, blend: 0, mode: "under", clear: rd.h });
    });
  }
  // medians, islands
  for (const m of lay.medians) {
    const pts: [number, number][] = [], ys: number[] = [];
    let half = 0, least = Infinity;
    for (let q = 0; q < m.s.length; q++) {
      const { pts: P, len } = m.owner, s = m.s[q]!;
      let i = 1;
      while (i < P.length - 1 && len[i]! < s) i++;
      const A = P[i - 1]!, B = P[i]!, l = len[i]! - len[i - 1]! || 1, f = (s - len[i - 1]!) / l, dx = (B[0] - A[0]) / l, dz = (B[1] - A[1]) / l;
      const o = (m.o0[q]! + m.o1[q]!) / 2;
      pts.push(W(A[0] + (B[0] - A[0]) * f - dz * o * m.side, A[1] + (B[1] - A[1]) * f + dx * o * m.side));
      ys.push((m.y0[q]! + m.y1[q]!) / 2);
      half = Math.max(half, (m.o1[q]! - m.o0[q]!) / 2 + 0.5); least = Math.min(least, (m.o1[q]! - m.o0[q]!) / 2);
    }
    out.push({ pts, ys, half, blend: 4, mode: "flatten", clear: Math.max(0.1, least) });
  }
  for (const is of lay.islands) {
    const g = Math.hypot(is.gx, is.gz), r = is.r;
    if (g * r < 0.03) { out.push({ pts: [W(is.cx, is.cz), W(is.cx + 0.01, is.cz)], ys: [is.y, is.y], half: r + 1, blend: 4, mode: "flatten", clear: r }); continue; }
    // (on a slope: strips up it, side by side)
    const ux = is.gx / g, uz = is.gz / g, n = Math.max(3, Math.min(9, Math.ceil(r / 5))), w = r / n;
    for (let q = 0; q < n; q++) {
      const o = (2 * q + 1 - n) * w, e = Math.max(0.01, Math.sqrt(Math.max(0, r * r - o * o)) - w);
      const P = (t: number) => W(is.cx + ux * t - uz * o, is.cz + uz * t + ux * o);
      out.push({ pts: [P(-e), P(e)], ys: [is.y - g * e, is.y + g * e], half: w + 1, blend: 4, mode: "flatten", clear: w });
    }
  }
  return out;
}

/** the parts of a tile's streets before they're meshes (for buildStreets, and for checking them); `near`: the tiles round it, whose roads reach into it */
export function streetParts(tile: RealTile, env: StreetEnv, lod: 0 | 1, near: readonly RealTile[] = []) {
  const lay = layoutBeside(tile, near, env.ground);
  const over = buildSurface(lay, lod, env.mobile);
  const marks = buildPaint(lay, over, lod, env.mobile);
  const lines = chains(over, lod === 1, env.mobile);
  const sides = sideItems(lay, over, lines, lod);
  // (all of it worked out a little past the tile's edges, so it's the same as the next tile's there; and cut to them)
  const surf = { ...over, set: trimmed(over.set) }, cs = trimmedChains(lines), side = { items: sides.items, set: trimmed(sides.set) };
  const o: Solids = { big: new SolidBuilder(), small: new SolidBuilder(), phys: [], laid: [], piers: [] };
  kerbs(cs, o, lod);
  if (!lod) edgings(cs, o);
  if (!lod) { laid(surf, side.set, side.items, o, marks); raisedSides(side.set, side.items, o, env.mobile); }
  bridges(lay, surf, cs, env.ground, o, lod);
  walls(lay, surf, cs, env.ground, o, side.set);
  barriers(lay, surf, o, lod);
  return { lay, surf, marks, chains: cs, side, solids: o };
}

/** a tile's streets as plain arrays: what a worker hands back (streetsBuilder.ts), for `finishStreets` to wrap */
export interface StreetArrays {
  i: number;
  j: number;
  meshes: MeshArrays[];
  deckTris: Float32Array;
  laidTris: Float32Array;
  stats: StreetStats;
}

/** a tile's streets worked out (all of the work; pure). lod 0: everything (near); 1: the asphalt, its main paint and the bridges' bare structure (far) */
export function streetArrays(tile: RealTile, env: StreetEnv, lod: 0 | 1, near: readonly RealTile[] = []): StreetArrays {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const { lay, surf, marks, side, solids: o } = streetParts(tile, env, lod, near);

  // the flat surfaces: sand and gravel, asphalt, paint, raised paving (in that order)
  const flat = new FlatBuilder(4);
  for (const f of surf.set.frags) { const it = surf.items[f.item]!; flat.add(f.p, 1, it.colour, it.w, it.finish); }
  for (const m of marks) flat.add(m.p, m.layer ?? 2, m.colour, m.w, m.finish);
  if (!lod) for (const b of parkingBays(lay, (x, z) => env.surface ? env.surface(x, z) : env.ground(x, z), [surf.set, side.set], env.mobile ? 2500 : 6000)) flat.add(b.p, 2, b.colour, 0);
  for (const f of side.set.frags) { const it = side.items[f.item]!; flat.add(f.p, it.raised ? 3 : 0, it.colour, it.w, it.finish); }

  const meshes = [flat.arrays("streets: surfaces"), o.big.arrays("streets: concrete", true), o.small.arrays("streets: kerbs", false)].filter((m): m is MeshArrays => !!m);
  // (the decks' triangles, then the laid ones, in world metres: one array between them)
  const all = new Float32Array(o.phys.length + o.laid.length);
  let n = 0;
  for (const t of [o.phys, o.laid]) for (let i = 0; i < t.length; i += 3) { all[n++] = t[i]! + lay.ox; all[n++] = t[i + 1]!; all[n++] = t[i + 2]! + lay.oz; }
  const ms = (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
  return {
    i: tile.i, j: tile.j, meshes, deckTris: all.subarray(0, o.phys.length), laidTris: all.subarray(o.phys.length),
    stats: { ms, triangles: flat.triangles + o.big.triangles + o.small.triangles, drawCalls: meshes.length, pieces: lay.rds.length, junctions: lay.junctions.length },
  };
}

/** the streets' arrays made into meshes (next to nothing: the arrays are used as they are) */
export function finishStreets(a: StreetArrays): StreetBuild {
  const group = new THREE.Group(), meshes = a.meshes.map(streetMesh);
  group.name = `streets ${a.i},${a.j}`;
  group.position.set(a.i * TILE, 0, a.j * TILE);
  for (const m of meshes) group.add(m);
  group.userData.streets = a.stats;
  return { group, deckTris: a.deckTris, laidTris: a.laidTris, dispose: () => { for (const m of meshes) m.geometry.dispose(); } };
}

/** lod 0: everything (near); 1: the asphalt, its main paint and the bridges' bare structure (far) */
export function buildStreets(tile: RealTile, env: StreetEnv, lod: 0 | 1, near: readonly RealTile[] = []): StreetBuild {
  return finishStreets(streetArrays(tile, env, lod, near));
}

export { C as STREET_COLOURS, H as STREET_HEIGHTS };
