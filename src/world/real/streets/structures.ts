/**
 * The solid parts of the streets: kerbs (raised, painted), the sides of pavements, medians and
 * islands; bridges (the deck's slab under the asphalt, New Jersey parapets along its open edges, piers
 * every 30 m or so on to the ground, clear of any road under them, abutments where it comes down);
 * underpasses' retaining walls; the concrete barriers down motorway medians. And the physics for all
 * of it that isn't on the ground.
 */
import { clearOfChannel } from "../causeway";
import { TILE } from "../geo";
import { mitres, thinned } from "./curves";
import type { Layout, Rd } from "./layout";
import { Seg } from "./layout";
import { inside, S, sampleAt, segmentInside, Tag } from "./poly";
import type { Mark } from "./paint";
import type { Chain } from "./sides";
import { C, H, hash, KERB_W, streetHash } from "./style";
import type { FragSet, Item, Surface } from "./surface";
import { bareStone, KERB_FOOT, KERB_ROUND, paintedStone, type SolidBuilder } from "./meshes";

export interface Solids {
  /** concrete: decks, piers, walls, barriers (casts shadows) */
  big: SolidBuilder;
  /** kerbs and the sides of raised paving */
  small: SolidBuilder;
  /** physics triangles of what's not on the ground (decks, parapets, walls, barriers), in the tile's frame */
  phys: number[];
  /** physics triangles of what's laid on the ground: asphalt and verges, kerbs, the tops and sides of pavements, medians and islands */
  laid: number[];
  /** where the piers stand (x, z, half their width), for checking */
  piers?: number[];
}

type V3 = [number, number, number];

/** a wall for the physics, a → b (x, z), from y0 to y1 at each end */
function physWall(out: number[], ax: number, az: number, ay0: number, ay1: number, bx: number, bz: number, by0: number, by1: number): void {
  out.push(ax, ay0, az, bx, by0, bz, bx, by1, bz, ax, ay0, az, bx, by1, bz, ax, ay1, az);
}

/** a face (its corners as SolidBuilder.quad's) for the physics */
function physQuad(out: number[], a: number[], b: number[], c: number[], d: number[]): void {
  out.push(a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!, c[0]!, c[1]!, c[2]!, a[0]!, a[1]!, a[2]!, c[0]!, c[1]!, c[2]!, d[0]!, d[1]!, d[2]!);
}

/** a flat piece as it's drawn, for the physics (facing up) */
function physTop(out: number[], v: ArrayLike<number>): void {
  for (let i = 1; i + 1 < v.length / S; i++) out.push(v[0]!, v[2]!, v[1]!, v[(i + 1) * S]!, v[(i + 1) * S + 2]!, v[(i + 1) * S + 1]!, v[i * S]!, v[i * S + 2]!, v[i * S + 1]!);
}

/** the asphalt on the ground and on banks (a deck's and a cutting's are `phys`'s: bridges, walls), and the verges, for the physics */
export function laid(surf: Surface, set: FragSet, items: (Item & { raised: boolean })[], o: Solids, marks: Mark[] = []): void {
  // (and the speed humps, which are the paint's: paint.ts)
  for (const m of marks) if (m.layer === 1) physTop(o.laid, m.p.v);
  for (const f of surf.set.frags) if (surf.items[f.item]!.seg === Seg.Ground || surf.items[f.item]!.seg === Seg.Bank) physTop(o.laid, f.p.v);
  for (const f of set.frags) if (!items[f.item]!.raised) physTop(o.laid, f.p.v);
}

/**
 * A kerb from the road up its face and back over its top: how far back each line of it is, how high (of
 * its height over the road, and less), and which way it faces there (to the road, up). Its edge is
 * rounded, as a cast one's is (KERB_ROUND): the line between face and top lies on that curve, and the
 * light turns over it (meshes.ts), so two strips look round. Where it stops it comes down to FOOT, just
 * into the road.
 */
type Line = readonly [back: number, up: number, less: number, out: number, y: number];
const EDGE = KERB_ROUND * (1 - Math.SQRT1_2), FOOT = -0.03, SHAPE: readonly Line[] = [[0, 0, KERB_FOOT + FOOT, 1, 0], [EDGE, 1, EDGE, Math.SQRT1_2, Math.SQRT1_2], [KERB_W, 1, 0, 0, 1]];

/** a kerb's three lines at one of its points, its height there so much of its own */
const section = (p: V3, out: [number, number], lift: number): V3[] => SHAPE.map(([back, up, less]) => [p[0] + out[0] * back, p[2] + H.road + FOOT + (up * (H.kerb - FOOT) - less) * lift, p[1] + out[1] * back]);

/** the kerbs as the wheels feel them: their face and top, along a line of fewer points (a tyre can't tell) */
const FELT = 0.06;
function rolled(cs: Chain[], o: Solids): void {
  for (const c of cs) {
    if (c.kind !== "kerb") continue;
    const on = thinned(c.pts, c.closed, FELT, k => c.lift[k]! < 1 || (c.lift[k - 1] ?? 1) < 1 || (c.lift[k + 1] ?? 1) < 1), pts = on.map(k => c.pts[k]!), nrm = mitres(pts, c.closed), n = pts.length;
    const rows = pts.map((p, k) => section(p, nrm[k]!, c.lift[on[k]!]!));
    for (let k = 0; k < (c.closed ? n : n - 1); k++) for (let q = 0; q < 2; q++) { const a = rows[k]!, b = rows[(k + 1) % n]!; physQuad(o.laid, a[q]!, b[q]!, b[q + 1]!, a[q + 1]!); }
  }
}

/** where a kerb is painted, m along it: [from, to, how worn (0 … 15)]. Yellow and black is for where nobody may stop: round the corners of junctions, the noses of islands, roundabouts, a few metres to each side; and all along one main road in five */
const REACH = 7, CURVED = 0.09;
function painted(c: Chain): [number, number, number][] {
  if (!c.paintedKerb || !c.rd) return [];
  const n = c.pts.length, own = streetHash(c.rd.r), worn = (k: number) => Math.min(15, Math.floor(16 * (0.15 + 0.85 * hash(Math.floor(own * 1e6) + k * 131))));
  let L = 0;
  const s = c.pts.map((p, k) => { if (k) L += Math.hypot(p[0] - c.pts[k - 1]![0], p[1] - c.pts[k - 1]![1]); return L; });
  if (c.closed) L += Math.hypot(c.pts[0]![0] - c.pts[n - 1]![0], c.pts[0]![1] - c.pts[n - 1]![1]);
  if (c.rd.r.roundabout || (c.rd.st.rank <= 3.5 && own < 0.2)) return [[0, L, worn(0)]];
  const out: [number, number, number][] = [];
  for (let k = c.closed ? 0 : 1; k < (c.closed ? n : n - 1); k++) {
    const a = c.pts[(k + n - 1) % n]!, b = c.pts[k]!, d = c.pts[(k + 1) % n]!, ux = b[0] - a[0], uz = b[1] - a[1], vx = d[0] - b[0], vz = d[1] - b[1];
    // (a corner's curve: its points are close and turn; a road's own wide bend turns as much, but over a long way)
    if (Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)) < CURVED || Math.min(Math.hypot(ux, uz), Math.hypot(vx, vz)) > 2.6) continue;
    const from = Math.max(0, s[k]! - REACH), to = Math.min(L, s[k]! + REACH), last = out[out.length - 1];
    if (last && from <= last[1] + 4) last[1] = to; else out.push([from, to, worn(out.length + 1)]);
  }
  // (some corners were never painted)
  return out.filter((_, k) => hash(Math.floor(own * 1e6) + k * 977) < (c.rd!.st.rank <= 4.5 ? 0.85 : 0.6)).map(([p, q, w]) => [Math.ceil(p), Math.max(Math.ceil(p) + 1, Math.floor(q)), w]);
}

export function kerbs(cs: Chain[], o: Solids, lod: 0 | 1): void {
  if (lod) return;
  rolled(cs, o);
  for (const c0 of cs) {
    if (c0.kind !== "kerb") continue;
    const paint = painted(c0), c = paint.length ? withPoints(c0, paint.flatMap(([a, b]) => [a, b])) : c0;
    const n = c.pts.length, m = c.closed ? n : n - 1;
    const seg = (k: number): [number, number, number] => { const a = c.pts[k]!, b = c.pts[(k + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, l]; };
    // (a ring's stones meet: its metres a hair longer or shorter)
    let run = 0, metre = 1;
    if (c.closed) { let L = 0; for (let k = 0; k < m; k++) L += seg(k)[2]; metre = Math.max(1, Math.round(L / 2)) * 2 / L; }
    const look = (at: number): number => { const w = paint.find(([a, b]) => at > a && at < b); return w ? w[2] : -1; };
    // a cross-section at each point, its corners shared by the stretches either side: the light runs smoothly along the bend (but not round a sharp corner) and over the edge
    const row = (p: V3[], nx: number, nz: number, worn: number): number => {
      let last = 0;
      for (let q = 0; q < 3; q++) { const [x, y, z] = p[q]!, s = SHAPE[q]!; last = o.small.corner(x, y, z, -nx * s[3], s[4], -nz * s[3], C.kerbPlain, worn < 0 ? bareStone(run * metre) : paintedStone(run * metre, worn)); }
      return last - 2;
    };
    let was = -1, u = c.closed ? seg(n - 1) : seg(0), is = look(0.01);
    for (let k = 0; k <= m; k++) {
      const i = k % n, v = k < m || c.closed ? seg(k % m) : u, sharp = u[0] * v[0] + u[1] * v[1] < 0.85;
      const x = u[0] + v[0], z = u[1] + v[1], l = Math.hypot(x, z) || 1, p = section(c.pts[i]!, c.nrm[i]!, c.lift[i]!), next = k < m ? look(run + v[2] / 2) : is;
      let r = sharp ? row(p, u[0], u[1], is) : row(p, x / l, z / l, is);
      if (was >= 0) for (let q = 0; q < 2; q++) o.small.face(was + q, r + q, r + q + 1, was + q + 1);
      if (k === m) break;
      if (sharp) r = row(p, v[0], v[1], next); else if (next !== is) r = row(p, x / l, z / l, next);
      was = r; u = v; is = next; run += v[2];
    }
  }
}

/** a line with more points in it, at these distances along */
function withPoints(c: Chain, at: number[]): Chain {
  const n = c.pts.length, out: Chain = { ...c, pts: [], nrm: [], lift: [] }, want = at.slice().sort((a, b) => a - b);
  let s = 0, w = 0;
  for (let k = 0; k < n; k++) {
    const a = c.pts[k]!, b = c.pts[(k + 1) % n]!, u = c.nrm[k]!, v = c.nrm[(k + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    out.pts.push(a); out.nrm.push(u); out.lift.push(c.lift[k]!);
    if (k === n - 1 && !c.closed) break;
    while (w < want.length && want[w]! < s + l - 0.02) {
      const f = (want[w++]! - s) / l;
      if (f * l < 0.02) continue;
      out.pts.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
      out.nrm.push([u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f]);
      out.lift.push(c.lift[k]! + (c.lift[(k + 1) % n]! - c.lift[k]!) * f);
    }
    s += l;
  }
  return out;
}

/** a drive's or a car park's edge: a flush concrete edging, its top just over the asphalt, its outer side down to the ground. (Out in the sand there's none: the asphalt just breaks off.) */
const EDGING = 0.16, EDGING_THIN = 0.07;
export function edgings(cs: Chain[], o: Solids): void {
  for (const c of cs) {
    if (c.kind !== "verge" || c.side > 0 || !c.edging) continue;
    const on = thinned(c.pts, c.closed, EDGING_THIN), pts = on.map(k => c.pts[k]!), n = pts.length, nrm = mitres(pts, c.closed);
    if (n < 2) continue;
    let was = -1, run = 0;
    for (let k = 0; k <= (c.closed ? n : n - 1); k++) {
      const p = pts[k % n]!, m = nrm[k % n]!, l = Math.hypot(m[0], m[1]) || 1, y = p[2] + H.road, s = bareStone(run);
      const K = (out: number, up: number, side: number, ny: number) => o.small.corner(p[0] + m[0] * out, y + up, p[1] + m[1] * out, m[0] / l * side, ny, m[1] / l * side, C.kerbPlain, s);
      const r = K(-0.01, 0.004, 0, 1); K(EDGING, 0.028, 0.25, 0.97); K(EDGING + 0.01, -H.road - 0.06, 0.97, 0.25);
      if (was >= 0) for (let q = 0; q < 2; q++) o.small.face(was + q, r + q, r + q + 1, was + q + 1);
      was = r;
      const b = pts[(k + 1) % n]!;
      run += Math.hypot(b[0] - p[0], b[1] - p[1]);
    }
  }
}

/** the sides of raised paving (pavements, medians, islands): where it ends at something lower */
export function raisedSides(set: FragSet, items: (Item & { raised: boolean })[], o: Solids, mobile: boolean): void {
  const buf: number[] = [];
  /** is there paving as high just past an edge? (then nothing of it shows) */
  const against = (a: number[], b: number[], nx: number, nz: number): boolean => {
    const x0 = a[0]! + nx * 0.03, z0 = a[1]! + nz * 0.03, x1 = b[0]! + nx * 0.03, z1 = b[1]! + nz * 0.03, y = Math.max(a[2]!, b[2]!) - 0.02;
    for (const g of set.near({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) }, buf)) {
      const q = set.frags[g]!;
      if (q.y0 < y || q.y0 > y + 0.5 || !items[q.item]!.raised) continue;
      const r = segmentInside(q.p, x0, z0, x1, z1);
      if (r && r[0] < 0.02 && r[1] > 0.98) return true;
    }
    return false;
  };
  for (const f of set.frags) {
    const it = items[f.item]!;
    if (!it.raised) continue;
    const v = f.p.v, n = v.length / S;
    // (its top, for the physics)
    physTop(o.laid, v);
    const colour = it.colour === C.paving ? "#a8a193" : it.colour === C.grass ? "#8f8a7c" : "#a9a08c";
    for (let i = 0; i < n; i++) {
      const t = f.p.t[i]!;
      if (t !== Tag.O && t !== Tag.C) continue;
      const j = (i + 1) % n;
      const a = [v[i * S]!, v[i * S + 1]!, v[i * S + 2]!, v[i * S + 3]!], b = [v[j * S]!, v[j * S + 1]!, v[j * S + 2]!, v[j * S + 3]!];
      const l = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
      if (l < 0.02) continue;
      // (facing out: the polygon runs anticlockwise, so out is to the right of a → b)
      const nx = (b[1]! - a[1]!) / l, nz = -(b[0]! - a[0]!) / l;
      if (against(a, b, nx, nz)) continue;
      const q = [[b[0]!, b[3]!, b[1]!], [a[0]!, a[3]!, a[1]!], [a[0]!, a[2]!, a[1]!], [b[0]!, b[2]!, b[1]!]] as [V3, V3, V3, V3];
      physQuad(o.laid, ...q);
      // (its own edge leans out to its foot, and its top line catches the light as a worn one does; a cut's is plain)
      if (t === Tag.O) {
        const K = (p: number[], up: number, off: number, ny: number, out: number) => o.small.corner(p[0]! + nx * off, p[up]!, p[1]! + nz * off, nx * out, ny, nz * out, colour);
        o.small.face(K(b, 3, 0.04, 0.1, 0.995), K(a, 3, 0.04, 0.1, 0.995), K(a, 2, 0, 0.8, 0.6), K(b, 2, 0, 0.8, 0.6));
      } else if (!mobile) o.small.quad(...q, colour);
    }
  }
}

/** a New Jersey parapet along a bridge's open edge, the slab's side under it, and the slab's underside along it */
const PROFILE: [number, number][] = [[0, 0], [0.06, 0.08], [0.2, 0.33], [0.26, H.parapet], [0.5, H.parapet]];

export function bridges(lay: Layout, surf: Surface, cs: Chain[], ground: (x: number, z: number) => number, o: Solids, lod: 0 | 1): void {
  const g = (x: number, z: number) => ground(x + lay.ox, z + lay.oz);
  // the deck's underside
  for (const f of surf.set.frags) {
    const it = surf.items[f.item]!;
    if (it.seg !== Seg.Deck) continue;
    const v = f.p.v, n = v.length / S, dy = H.road + H.deck;
    for (let i = 1; i + 1 < n; i++) o.big.tri([v[0]!, v[2]! - dy, v[1]!], [v[i * S]!, v[i * S + 2]! - dy, v[i * S + 1]!], [v[(i + 1) * S]!, v[(i + 1) * S + 2]! - dy, v[(i + 1) * S + 1]!], C.concreteDark);
    // (and for the physics, the deck's top)
    for (let i = 1; i + 1 < n; i++) o.phys.push(v[0]!, v[2]!, v[1]!, v[(i + 1) * S]!, v[(i + 1) * S + 2]!, v[(i + 1) * S + 1]!, v[i * S]!, v[i * S + 2]!, v[i * S + 1]!);
  }
  // the parapets
  for (const c of cs) {
    if (c.kind !== "parapet") continue;
    const n = c.pts.length, m = c.closed ? n : n - 1;
    for (let k = 0; k < m; k++) {
      const a = c.pts[k]!, b = c.pts[(k + 1) % n]!, na = c.nrm[k]!, nb = c.nrm[(k + 1) % n]!;
      // (a retaining wall's: down to the lower ground beside it, not a slab's depth)
      const j = (k + 1) % n, sa = c.back?.[k] ?? 0, sb = c.back?.[j] ?? 0, da = c.drop?.[k] || H.deck, db = c.drop?.[j] || H.deck, held = !!(c.drop?.[k] && c.drop[j]);
      const P = (p: V3, nn: [number, number], o: number, up: number, off = o + (p === a ? sa : sb)): number[] => [p[0] + nn[0] * off, p[2] + H.road + up, p[1] + nn[1] * off];
      const prof = lod ? [PROFILE[0]!, [0, H.parapet] as [number, number], PROFILE[4]!] : PROFILE;
      for (let q = 0; q + 1 < prof.length; q++) {
        const [o0, u0] = prof[q]!, [o1, u1] = prof[q + 1]!;
        // (facing the road and up: a, b along the lower line, then the upper)
        o.big.quad(P(a, na, o0, u0), P(b, nb, o0, u0), P(b, nb, o1, u1), P(a, na, o1, u1), q === prof.length - 2 ? "#c9c2b4" : C.barrier);
      }
      // the outside, down to the slab's underside, and the underside's strip under the parapet
      const top = H.parapet;
      o.big.quad(P(b, nb, 0.5, -db), P(a, na, 0.5, -da), P(a, na, 0.5, top), P(b, nb, 0.5, top), C.concrete);
      if (!held) o.big.quad(P(a, na, 0, -da), P(a, na, 0.5, -da), P(b, nb, 0.5, -db), P(b, nb, 0, -db), C.concreteDark);
      const wall = (w: number, da: number, db: number) => physWall(o.phys, a[0] + na[0] * (w + sa), a[1] + na[1] * (w + sa), a[2] - da, a[2] + 1.0, b[0] + nb[0] * (w + sb), b[1] + nb[1] * (w + sb), b[2] - db, b[2] + 1.0);
      wall(0.12, 0, 0);
      if (held) wall(0.5, da, db);
      // (where a wall begins or ends out in the open, its end)
      if (c.drop && !c.closed) for (const [on, p, nn, d] of [[k === 0, a, na, da], [k === m - 1, b, nb, db]] as const) if (on) {
        const q = PROFILE.map(([w, u]) => P(p, nn, w, u)), foot = [P(p, nn, 0, -d), P(p, nn, 0.5, -d)] as const, tri = (x: number[], y: number[], z: number[]) => { o.big.tri(x, y, z, C.concrete); o.big.tri(x, z, y, C.concrete); };
        for (let i = 0; i + 1 < q.length; i++) tri(foot[1], q[i + 1]!, q[i]!);
        tri(foot[1], q[0]!, foot[0]);
      }
    }
  }
  // piers and abutments, piece by piece
  for (const rd of lay.rds) {
    const st = surf.stations[rd.idx]!, n = st.s.length;
    const deckAt = (i: number) => { const it = st.item[i]!; return it >= 0 && surf.items[it]!.seg === Seg.Deck; };
    let run0 = -1;
    for (let i = 0; i <= n - 1; i++) {
      const on = i < n - 1 && deckAt(i);
      if (on && run0 < 0) { run0 = i; abutment(rd, st, i, g, o, surf, lay); }
      if (!on && run0 >= 0) {
        abutment(rd, st, i, g, o, surf, lay);
        piers(rd, st.s[run0]!, st.s[i]!, g, o, surf, lay);
        run0 = -1;
      }
    }
  }
}

function abutment(rd: Rd, st: Surface["stations"][number], i: number, g: (x: number, z: number) => number, o: Solids, surf: Surface, lay: Layout): void {
  const x = st.x[i]!, z = st.z[i]!, y = st.y[i]!;
  if (x < 0 || x >= TILE || z < 0 || z >= TILE) return;
  // (where it comes down onto a junction on a deck, or another deck, there's nothing to hold up)
  if (rd.ends.some((e, k) => e.kind === "junction" && Math.abs(st.s[i]! - (k ? rd.L - e.t : e.t)) < 0.1 && lay.junctions.some(j => j.deck && j.arms.some(a => a.rd === rd && a.end === k)))) return;
  const ground = g(x, z), bottom = y - H.deck;
  if (bottom - ground < 0.3) return;
  const cx = st.cx[i]!, cz = st.cz[i]!, yaw = Math.atan2(cx, cz);
  void surf;
  o.big.box(x, (bottom + ground - 1) / 2, z, rd.h * 2 + 1, bottom - ground + 1, 1.2, yaw - Math.PI / 2, C.wall);
}

/** piers along a deck from s0 to s1, about every 30 m, each moved along until it's clear of the roads under it
 * (none in the causeway's shipping channel: its pylon and end piers are the landmark's, causeway.ts) */
function piers(rd: Rd, s0: number, s1: number, g: (x: number, z: number) => number, o: Solids, surf: Surface, lay: Layout): void {
  // (one in the middle of each of k equal lengths: a short deck between two junctions still gets one)
  const span = s1 - s0, k = Math.max(1, Math.round(span / 30));
  if (span < 12) return;
  const set = surf.set, buf: number[] = [];
  const at = (s: number): [number, number, number, number, number] => {
    const { pts, len } = rd;
    let i = 1;
    while (i < pts.length - 1 && len[i]! < s) i++;
    const a = pts[i - 1]!, b = pts[i]!, l = len[i]! - len[i - 1]! || 1, f = Math.max(0, Math.min(1, (s - len[i - 1]!) / l));
    const ys = rd.ys[i - 1]! + (rd.ys[i]! - rd.ys[i - 1]!) * f;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, (b[0] - a[0]) / l, (b[1] - a[1]) / l, ys];
  };
  const clear = (x: number, z: number, y: number, r: number) => {
    for (const f of set.near({ x0: x - r, z0: z - r, x1: x + r, z1: z + r }, buf)) {
      const fr = set.frags[f]!;
      if (fr.y0 - H.road > y - 0.6) continue;
      // (a road under it, or a lower one alongside: anything there that isn't the deck itself)
      if (inside(fr.p, x, z, -r) && sampleAt(fr.p, x, z, 2) - H.road < y - 0.6) return false;
    }
    return true;
  };
  for (let q = 0; q < k; q++) {
    const ideal = s0 + span * (q + 0.5) / k;
    for (const shift of [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10, 12, -12]) {
      const s = ideal + shift;
      if (s < s0 + 3 || s > s1 - 3) continue;
      const [x, z, dx, dz, y] = at(s);
      if (x < 0 || x >= TILE || z < 0 || z >= TILE) break;
      if (!clearOfChannel(x + lay.ox, z + lay.oz)) break;
      const bottom = y - H.deck, cols = rd.h * 2 > 16 ? [-rd.h / 2, rd.h / 2] : [0];
      const spots = cols.map(c => [x - dz * c, z + dx * c] as [number, number]);
      if (!spots.every(([px, pz]) => clear(px, pz, y, 1.6))) continue;
      const ground = Math.min(...spots.map(([px, pz]) => g(px, pz)));
      if (bottom - ground < 2) break;
      // (the box's own x across the deck)
      const yaw = Math.atan2(-dx, -dz);
      for (const [px, pz] of spots) o.piers?.push(px, pz, 1.0);
      for (const [px, pz] of spots) o.big.box(px, (ground - 0.5 + bottom - 1.2) / 2, pz, 2.0, bottom - 1.2 - ground + 0.5, 1.3, yaw, C.concrete);
      o.big.box(x, bottom - 0.6, z, rd.h * 2 - 1, 1.2, 1.8, yaw, C.concrete);
      break;
    }
  }
}

/** an underpass's retaining walls: from the road up past the ground, a parapet's height over it (and under a road crossing it, up to that road's deck) */
export function walls(lay: Layout, surf: Surface, cs: Chain[], ground: (x: number, z: number) => number, o: Solids, over?: FragSet): void {
  const set = surf.set, buf: number[] = [];
  for (const c0 of cs) {
    if (c0.kind !== "wall") continue;
    /** the wall's top at one of its points, and whether something over it holds it down there */
    const topAt = (p: V3, nn: [number, number]): [number, boolean] => {
      const x = p[0] + nn[0] * 0.2, z = p[1] + nn[1] * 0.2, free = Math.max(ground(x + lay.ox, z + lay.oz), p[2] + H.road) + 0.9;
      let top = free;
      for (const f of set.near({ x0: x - 0.5, z0: z - 0.5, x1: x + 0.5, z1: z + 0.5 }, buf)) {
        const fr = set.frags[f]!;
        if (fr.y0 - H.road < p[2] + 3) continue;
        if (inside(fr.p, x, z, -0.6)) top = Math.min(top, sampleAt(fr.p, x, z, 2) - H.road - H.deck);
      }
      // (and under what's laid over a tunnel: a roundabout's island, pavements)
      if (over) for (const f of over.near({ x0: x - 0.5, z0: z - 0.5, x1: x + 0.5, z1: z + 0.5 }, buf)) {
        const fr = over.frags[f]!;
        if (fr.y0 < p[2] + 3) continue;
        if (inside(fr.p, x, z, -0.6)) top = Math.min(top, sampleAt(fr.p, x, z, 2) - 0.4);
      }
      return [top, top < free - 0.3];
    };
    // (every 4 m at most: the wall's top follows what's over it; and right where that begins and ends, so it never runs up through a road's edge)
    const c = { ...c0, pts: [] as V3[], nrm: [] as [number, number][] }, tops: number[] = [];
    {
      const n0 = c0.pts.length, m0 = c0.closed ? n0 : n0 - 1;
      const put = (p: V3, nn: [number, number], top: number) => { c.pts.push(p); c.nrm.push(nn); tops.push(top); };
      for (let k = 0; k < m0; k++) {
        const a = c0.pts[k]!, b = c0.pts[(k + 1) % n0]!, na = c0.nrm[k]!, nb = c0.nrm[(k + 1) % n0]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const q = Math.max(1, Math.ceil(l / 4)), P = (f: number): V3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f], N = (f: number): [number, number] => f ? [na[0] + (nb[0] - na[0]) * f, na[1] + (nb[1] - na[1]) * f] : na;
        let was = topAt(a, na);
        for (let u = 0; u < q; u++) {
          put(P(u / q), N(u / q), was[0]);
          const next = topAt(P((u + 1) / q), N((u + 1) / q));
          if (next[1] !== was[1]) {
            let lo = u / q, hi = (u + 1) / q;
            for (let r = 0; r < 9; r++) { const f = (lo + hi) / 2; if (topAt(P(f), N(f))[1] === was[1]) lo = f; else hi = f; }
            for (const f of [lo, hi]) put(P(f), N(f), topAt(P(f), N(f))[0]);
          }
          was = next;
        }
      }
      if (!c0.closed) { const p = c0.pts[n0 - 1]!, nn = c0.nrm[n0 - 1]!; put(p, nn, topAt(p, nn)[0]); }
    }
    const n = c.pts.length, m = c.closed ? n : n - 1;
    for (let k = 0; k < m; k++) {
      const a = c.pts[k]!, b = c.pts[(k + 1) % n]!, na = c.nrm[k]!, nb = c.nrm[(k + 1) % n]!, ta = tops[k]!, tb = tops[(k + 1) % n]!;
      const ga = ground(a[0] + na[0] * 0.4 + lay.ox, a[1] + na[1] * 0.4 + lay.oz) - 0.3, gb = ground(b[0] + nb[0] * 0.4 + lay.ox, b[1] + nb[1] * 0.4 + lay.oz) - 0.3;
      const lo = (p: V3) => p[2] + H.road - 0.05;
      o.big.quad([a[0], lo(a), a[1]], [b[0], lo(b), b[1]], [b[0], tb, b[1]], [a[0], ta, a[1]], C.wall);
      o.big.quad([a[0], ta, a[1]], [b[0], tb, b[1]], [b[0] + nb[0] * 0.4, tb, b[1] + nb[1] * 0.4], [a[0] + na[0] * 0.4, ta, a[1] + na[1] * 0.4], "#cfc7b6");
      o.big.quad([b[0] + nb[0] * 0.4, Math.min(gb, tb), b[1] + nb[1] * 0.4], [a[0] + na[0] * 0.4, Math.min(ga, ta), a[1] + na[1] * 0.4], [a[0] + na[0] * 0.4, ta, a[1] + na[1] * 0.4], [b[0] + nb[0] * 0.4, tb, b[1] + nb[1] * 0.4], C.wall);
      physWall(o.phys, a[0], a[1], a[2], ta, b[0], b[1], b[2], tb);
    }
  }
  // (over a tunnel, what's laid on its roof has an underside: the tunnel's ceiling)
  if (over) for (const f of over.frags) {
    let under = false;
    for (const g of set.near(f.box, buf)) {
      const r = set.frags[g]!;
      if (surf.items[r.item]!.seg !== Seg.Cut || r.y1 > f.y0 - 3) continue;
      if (r.box.x0 < f.box.x1 && r.box.x1 > f.box.x0 && r.box.z0 < f.box.z1 && r.box.z1 > f.box.z0) { under = true; break; }
    }
    if (!under) continue;
    const v = f.p.v, n = v.length / S, dy = 0.6;
    for (let i = 1; i + 1 < n; i++) o.big.tri([v[0]!, v[2]! - dy, v[1]!], [v[i * S]!, v[i * S + 2]! - dy, v[i * S + 1]!], [v[(i + 1) * S]!, v[(i + 1) * S + 2]! - dy, v[(i + 1) * S + 1]!], C.concreteDark);
  }
  // (the road at the cutting's bottom, for the physics too: in case the ground's grid is coarser than the cutting)
  for (const f of set.frags) {
    if (surf.items[f.item]!.seg !== Seg.Cut) continue;
    const v = f.p.v, n = v.length / S;
    for (let i = 1; i + 1 < n; i++) o.phys.push(v[0]!, v[2]!, v[1]!, v[(i + 1) * S]!, v[(i + 1) * S + 2]!, v[(i + 1) * S + 1]!, v[i * S]!, v[i * S + 2]!, v[i * S + 1]!);
  }
}

/** a concrete barrier down the middle of a motorway's narrow median (stopping where a road crosses it) */
export function barriers(lay: Layout, surf: Surface, o: Solids, lod: 0 | 1): void {
  const set = surf.set, buf: number[] = [];
  for (const m of lay.medians) {
    if (!m.barrier) continue;
    const rd = m.owner, pts: V3[] = [];
    for (let q = 0; q < m.s.length; q++) {
      const s = m.s[q]!, { len } = rd;
      let i = 1;
      while (i < rd.pts.length - 1 && len[i]! < s) i++;
      const a = rd.pts[i - 1]!, b = rd.pts[i]!, l = len[i]! - len[i - 1]! || 1, f = (s - len[i - 1]!) / l, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
      const off = (m.o0[q]! + m.o1[q]!) / 2;
      pts.push([a[0] + (b[0] - a[0]) * f - dz * off * m.side, a[1] + (b[1] - a[1]) * f + dx * off * m.side, (m.y0[q]! + m.y1[q]!) / 2 + 0.03]);
    }
    for (let k = 0; k + 1 < pts.length; k++) {
      const A = pts[k]!, B = pts[k + 1]!;
      // (where a road crosses the median, the barrier opens)
      let keep: [number, number][] = [[0, 1]];
      // (as far as the tile goes: the next one has the rest)
      for (const q of [0, 1] as const) for (const [f, d] of [[A[q], B[q] - A[q]], [TILE - A[q], A[q] - B[q]]] as const) {
        const [a, b] = keep[0] ?? [1, 0];
        if (f < 0 || f + d < 0) keep = f < 0 && f + d < 0 ? [] : f < 0 ? [[Math.max(a, -f / d), b]] : [[a, Math.min(b, -f / d)]];
      }
      if (!keep.length) continue;
      for (const f of set.near({ x0: Math.min(A[0], B[0]) - 1, z0: Math.min(A[1], B[1]) - 1, x1: Math.max(A[0], B[0]) + 1, z1: Math.max(A[1], B[1]) + 1 }, buf)) {
        const fr = set.frags[f]!;
        if (Math.abs(fr.y0 - H.road - A[2]) > 2) continue;
        const r = segmentInside(fr.p, A[0], A[1], B[0], B[1], -0.4);
        if (!r) continue;
        const next: [number, number][] = [];
        for (const [a, b] of keep) { if (r[1] <= a || r[0] >= b) next.push([a, b]); else { if (r[0] > a) next.push([a, r[0]]); if (r[1] < b) next.push([r[1], b]); } }
        keep = next;
      }
      for (const [t0, t1] of keep) {
        if (t1 - t0 < 0.02) continue;
        const a: V3 = [A[0] + (B[0] - A[0]) * t0, A[1] + (B[1] - A[1]) * t0, A[2] + (B[2] - A[2]) * t0];
        const b: V3 = [A[0] + (B[0] - A[0]) * t1, A[1] + (B[1] - A[1]) * t1, A[2] + (B[2] - A[2]) * t1];
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l;
        const prof: [number, number][] = lod ? [[0.3, 0], [0.15, 0.81]] : [[0.3, 0], [0.3, 0.08], [0.13, 0.33], [0.08, 0.81]];
        for (const side of [1, -1]) for (let q = 0; q + 1 < prof.length; q++) {
          const [o0, u0] = prof[q]!, [o1, u1] = prof[q + 1]!;
          const P = (p: V3, off: number, up: number) => [p[0] + nx * off * side, p[2] + up, p[1] + nz * off * side];
          if (side > 0) o.big.quad(P(b, o0, u0), P(a, o0, u0), P(a, o1, u1), P(b, o1, u1), C.barrier);
          else o.big.quad(P(a, o0, u0), P(b, o0, u0), P(b, o1, u1), P(a, o1, u1), C.barrier);
        }
        const t = prof[prof.length - 1]![0], u = prof[prof.length - 1]![1];
        o.big.quad([a[0] - nx * t, a[2] + u, a[1] - nz * t], [b[0] - nx * t, b[2] + u, b[1] - nz * t], [b[0] + nx * t, b[2] + u, b[1] + nz * t], [a[0] + nx * t, a[2] + u, a[1] + nz * t], "#c9c2b4");
        for (const side of [1, -1]) physWall(o.phys, a[0] + nx * 0.2 * side, a[1] + nz * 0.2 * side, a[2], a[2] + 0.81, b[0] + nx * 0.2 * side, b[1] + nz * 0.2 * side, b[2], b[2] + 0.81);
      }
    }
  }
}
