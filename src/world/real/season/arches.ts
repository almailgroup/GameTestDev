/**
 * Where the lit arches stand over the main streets in Ramadan: on a few of them (`DRESSED`, and one named
 * secondary street in six besides), about a hundred metres apart and no two alike running. Worked out with
 * the tile's streets, off the main thread (streetsBuilder.ts), whatever the season: it's a few numbers,
 * and only the season puts them up (SeasonStreets.ts).
 *
 * Where a street's two ways run side by side one arch goes over both, from pavement to pavement. A foot
 * stands just behind the kerb, clear of the lamps, the trees and what else the pavement has, and of
 * every other road; an arch stays well short of a junction, so it hides no signal and no sign.
 */
import type { TileRoad } from "../types";
import { layout, type Rd } from "../streets/layout";
import { H, KERB_W } from "../streets/style";
import { lampPhase, lampStations } from "../life/lampPlan";
import { lengthOf, streetside } from "../life/streetside";
import type { RealTile } from "../types";

/** `x`, `z`: over the middle of the road; `yaw`: its own +x across the street, its front to whoever drives along; `w`: from foot to foot, m; `ya`, `yb`: the pavement at the foot on −x and on +x; `look`: which it is (0 … 999); `or`: where else near there it could stand as well (the trees are planted by another worker: the season's streets choose, clear of those) */
export interface ArchSpot { x: number; z: number; yaw: number; w: number; ya: number; yb: number; look: number; or?: ArchSpot[] }

const DRESSED = /^(Arabian Gulf Street|Al Soor Street|Fahad Al.?Salem Street|Cairo Street|Beirut Street|Tunis Street|Salem Al.?Mubarak Street|Hamad Al.?Mubarak Street|Al.?Taawon Street|Al Masjid Al Aqssa Street|Ebrahim Bin Abdullah Al Mzain Street|Khalaf Al.?Ahmer Street|Mekrad Al.?Mekrad Street|Khalifa Talal AlJeri Street)$/i;
/** one to the next, m; nothing this near a road's end; a foot's middle behind the kerb; the widest there is */
export const APART = 104, ENDS = 34, FOOT = 0.42, WIDEST = 40;
const text = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
export function dressed(r: Pick<TileRoad, "cls" | "name">): boolean {
  if (!r.name || !(r.cls === "primary" || r.cls === "secondary" || r.cls === "tertiary")) return false;
  return DRESSED.test(r.name) || (r.cls === "secondary" && !/^(Street|Road) \d/.test(r.name) && text(r.name) % 6 === 0);
}

/** a point `s` along: x, z (world), the way's direction, how high the road is */
function along(rd: Rd, s: number, ox: number, oz: number): [number, number, number, number, number] {
  const { pts, len, ys } = rd;
  let k = 1;
  while (k < pts.length - 1 && len[k]! < s) k++;
  const a = pts[k - 1]!, b = pts[k]!, l = len[k]! - len[k - 1]! || 1, u = (s - len[k - 1]!) / l;
  return [a[0] + (b[0] - a[0]) * u + ox, a[1] + (b[1] - a[1]) * u + oz, (b[0] - a[0]) / l, (b[1] - a[1]) / l, ys[k - 1]! + (ys[k]! - ys[k - 1]!) * u];
}
const segDist = (x: number, z: number, a: readonly number[], b: readonly number[]): number => {
  const dx = b[0]! - a[0]!, dz = b[1]! - a[1]!, t = Math.max(0, Math.min(1, ((x - a[0]!) * dx + (z - a[1]!) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(a[0]! + dx * t - x, a[1]! + dz * t - z);
};

export function archSpots(tile: RealTile, mobile = false): ArchSpot[] {
  if (!tile.roads.some(dressed)) return [];
  const lay = layout(tile), { ox, oz } = lay, out: ArchSpot[] = [];
  const junction = (id: number) => { const n = lay.nodes.get(id); return !!n && n.kind !== "edge" && n.degree >= 3; };
  // what stands along the pavements already, and the junctions
  const stood: [number, number, number][] = [];
  for (const rd of lay.rds) {
    const r = rd.r;
    if (r.tunnel || !rd.urban) continue;
    const big = r.cls === "primary" || r.cls === "secondary" || r.cls === "tertiary";
    if (!big) continue;
    const q = { ...r, urban: rd.urban, ja: junction(r.a), jb: junction(r.b), flat: !r.bridge }, len = lengthOf(r.pts), phase = lampPhase(r.way), off = rd.h + KERB_W;
    for (const m of [false, true]) for (const { s, side } of lampStations(q, rd.L, phase, m)) { const [x, z, tx, tz] = along(rd, s, ox, oz); stood.push([x - tz * (off + 0.12) * side, z + tx * (off + 0.12) * side, 0.9]); }
    for (const t of streetside(q, len, phase, mobile)) { const [x, z, tx, tz] = along(rd, t.s, ox, oz), o = rd.h + t.off; stood.push([x - tz * o * t.side, z + tx * o * t.side, 0.7 + t.half]); }
  }
  const crossings = tile.points.filter(p => p.kind !== "motorway_junction");
  const pair = new Map<Rd, (typeof lay.medians)[number]>(), under = new Set<Rd>();
  for (const m of lay.medians) if (m.owner.r.oneWay && m.other.r.oneWay && m.s.length > 1 && m.other.r.name === m.owner.r.name && !pair.has(m.owner)) { pair.set(m.owner, m); under.add(m.other); }
  const taken: [number, number][] = [];
  for (const rd of lay.rds) {
    const r = rd.r;
    if (!dressed(r) || !rd.urban || r.bridge || r.tunnel || r.layer || r.roundabout ) continue;
    // (its ends: a junction's kept clear of; the tile's edge, half the way to the next one; where the street just runs on, nothing)
    const from = junction(r.a) ? ENDS : lay.nodes.get(r.a)?.kind === "edge" ? APART / 3 : 5, to = rd.L - (junction(r.b) ? ENDS : lay.nodes.get(r.b)?.kind === "edge" ? APART / 3 : 5), room = to - from;
    if (room < 0) continue;
    const m = pair.get(rd);
    if (!m && under.has(rd)) continue;
    const seed = text(r.name!) ^ Math.imul(Math.round(rd.pts[0]![0] * 3 + rd.pts[0]![1] * 7 + tile.i * 131 + tile.j * 977), 40503), n = Math.max(1, Math.floor(room / APART) + 1), gap = n > 1 ? room / (n - 1) : 0;
    for (let k = 0; k < n; k++) {
      const s0 = n > 1 ? from + k * gap : (from + to) / 2;
      let first: ArchSpot | null = null;
      for (const nudge of [0, 1.6, -1.6, 3.2, -3.2, 4.8, -4.8, 6.4, -6.4, 8.4, -8.4, 10.4, -10.4]) {
        const s = s0 + nudge;
        if (s < from || s > to) continue;
        const [x, z, tx, tz, y] = along(rd, s, ox, oz);
        // (to the right of the way it goes: (−tz, tx); from its own outer kerb over to the far one's)
        let a = -(rd.h + KERB_W + FOOT), b = -a;
        if (m) {
          if (s < m.s[0]! || s > m.s[m.s.length - 1]!) continue;
          const q = m.s.findIndex(v => v >= s), kerb = Math.max(m.o1[q]!, m.o1[Math.max(0, q - 1)]!) + m.other.r.width + KERB_W + FOOT;
          // (the two aren't quite side by side everywhere: just behind the far one's own kerb)
          let off = Infinity;
          for (let i = 1; i < m.other.pts.length; i++) { const A = m.other.pts[i - 1]!, B = m.other.pts[i]!; off = Math.min(off, segDist(x - tz * kerb * m.side - ox, z + tx * kerb * m.side - oz, A, B)); }
          const far = kerb + (m.other.h + KERB_W + FOOT - off);
          if (Math.abs(far - kerb) > 2) continue;
          if (m.side > 0) b = far; else a = -far;
        }
        const w = b - a;
        if (w > WIDEST) continue;
        const mid = (a + b) / 2, cx = x - tz * mid, cz = z + tx * mid, feet = [[x - tz * a, z + tx * a], [x - tz * b, z + tx * b]] as const;
        const own = (o: Rd) => o === rd || o === m?.other;
        const clash = lay.rds.some(o => {
          if (o.r.tunnel) return false;
          for (let i = 1; i < o.pts.length; i++) {
            const A = [o.pts[i - 1]![0] + ox, o.pts[i - 1]![1] + oz], B = [o.pts[i]![0] + ox, o.pts[i]![1] + oz];
            for (const f of feet) if (segDist(f[0], f[1], A, B) < o.h + (own(o) ? KERB_W + FOOT - 0.08 : 0.9)) return true;
            if (!own(o)) for (const u of [0.2, 0.35, 0.5, 0.65, 0.8]) if (segDist(feet[0][0] + (feet[1][0] - feet[0][0]) * u, feet[0][1] + (feet[1][1] - feet[0][1]) * u, A, B) < o.h + 1) return true;
          }
          return false;
        });
        if (clash || feet.some(f => stood.some(q => Math.hypot(q[0] - f[0], q[1] - f[1]) < q[2] + 0.35)) || crossings.some(p => Math.hypot(p.x - cx, p.z - cz) < w / 2 + 6)) continue;
        if (!first && taken.some(p => Math.hypot(p[0] - cx, p[1] - cz) < APART * 0.7)) continue;
        const up = y + H.road + H.raised;
        // (its +x is to the right of the way it goes: three.js turns +x to (cos, −sin))
        const spot: ArchSpot = { x: cx, z: cz, yaw: Math.atan2(-tx, -tz), w: Math.round(w * 2) / 2 >= w ? Math.round(w * 2) / 2 : Math.round(w * 2) / 2 + 0.5, ya: up, yb: up, look: ((seed >>> 3) + k * 337) % 1000 };
        if (first) { (first.or ??= []).push(spot); continue; }
        taken.push([cx, cz]); out.push(first = spot);
      }
    }
  }
  return out;
}
