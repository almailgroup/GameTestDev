/**
 * Al-Bariq Air Base for the aeroplanes: its runway, taxiways, holding places and stands in the world's metres (x east, z south),
 * as plain data. Worked out from the plan (layout.ts).
 *
 * The frame is a plane's own: its nose +z, its left wing +x, turned by `yaw` about y (three.js's); its x and z are the
 * ground under its main wheels. All of it is level: the ground's at `FIELD.y`, the pavement's top at `FIELD.top`.
 *
 *   FIELD.runway            both ends (a: the threshold of 32, b: of 14), the numbers painted there, width, length
 *   TAXI_LINES              each taxiway's name and middle line
 *   STANDS                  every place a jet can stand
 *   HOLDS                   where to stop short of the runway, and the way one faces there
 *   wayOut(stand, "32")     from the stand to lined up on the runway, corners rounded, a point every few metres
 *   wayIn(stand, "32")      after landing on 32: from the runway's middle line at its exit to the stand
 *
 * The usual end is 32 (into the shamal, the north-westerly). C1 to C12 (under the sunshades) and H1 to H3 (the heavies') are driven
 * straight into from behind and straight out of ahead: use these for what comes and goes. S1 to S12 (the shelters) and N1 (a hangar)
 * are left nose first; `wayIn` for one of those ends on the concrete before its doors, facing in, and it's put in tail first by a tug.
 */
import { BASE, HOLD, RUN, STANDS_AT, TAXIWAYS, toWorldUV, type P2, type StandAt } from "./layout";

export interface MilStand {
  name: string; x: number; z: number; /** rad, three.js's about y: the nose +z */ yaw: number;
  size: "fighter" | "heavy"; /** in a hardened shelter or a hangar */ shelter?: boolean; /** … and its doors are open: a jet in it can be seen, and taken */ open?: boolean; /** under a sunshade */ shade?: boolean;
  /** driven into from behind and out of ahead */ through: boolean;
}
export interface Hold { name: string; x: number; z: number; yaw: number }
export type RunwayEnd = "32" | "14";

const at = (u: number, v: number): { x: number; z: number } => { const [x, z] = toWorldUV(u, v); return { x, z }; };
const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export const FIELD = {
  name: BASE.name, nameAr: BASE.nameAr,
  x: BASE.x, z: BASE.z, yaw: BASE.yaw,
  /** the ground's height, all over it, and the pavement's */
  y: BASE.y, top: BASE.y + 0.02,
  /** how far from its middle all of it is, m */
  reach: Math.hypot(BASE.hu, BASE.hv),
  runway: { names: ["32", "14"] as [RunwayEnd, RunwayEnd], a: at(RUN.u0, RUN.v), b: at(RUN.u1, RUN.v), length: RUN.u1 - RUN.u0, width: RUN.width, /** taking off from a towards b (rad) */ yaw: wrap(BASE.yaw + Math.PI / 2) },
} as const;
/** a taxiway's middle line: x, z, x, z … */
export const TAXI_LINES: { name: string; width: number; pts: number[] }[] = TAXIWAYS.map(t => ({ name: t.name, width: t.width, pts: t.pts.flatMap(p => toWorldUV(p[0], p[1])) }));
export const STANDS: MilStand[] = STANDS_AT.map(s => ({ name: s.name, ...at(s.u, s.v), yaw: wrap(BASE.yaw + s.turn), size: s.size, ...(s.shelter ? { shelter: true, open: !!s.open } : null), ...(s.shade ? { shade: true } : null), through: s.through }));
/** short of the runway on each of the ways to it, facing it */
export const HOLDS: Hold[] = TAXIWAYS.filter(t => /^A\d$/.test(t.name)).map(t => ({ name: t.name, ...at(t.pts[0]![0], RUN.v + HOLD), yaw: wrap(BASE.yaw + Math.PI) }));

// ---- the ways: the taxiways as a graph, the shortest, its corners rounded ---------------------------------
const key = (p: P2): string => `${p[0]},${p[1]}`;
const graph = new Map<string, { p: P2; to: P2[] }>();
for (const t of TAXIWAYS) t.pts.forEach((p, i) => {
  const n = graph.get(key(p)) ?? { p, to: [] };
  graph.set(key(p), n);
  for (const q of [t.pts[i - 1], t.pts[i + 1]]) if (q) n.to.push(q);
});
function shortest(from: P2, to: P2, starts: P2[], ends: P2[]): P2[] {
  // (the two ends are part-way along lines: joined to that line's own two points)
  const cost = new Map<string, number>(), back = new Map<string, P2 | null>(), open: P2[] = [], done = new Set<string>();
  const len = (a: P2, b: P2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (const s of starts) { cost.set(key(s), len(from, s)); back.set(key(s), null); open.push(s); }
  for (;;) {
    let b = -1;
    open.forEach((p, i) => { if (!done.has(key(p)) && (b < 0 || cost.get(key(p))! < cost.get(key(open[b]!))!)) b = i; });
    if (b < 0) break;
    const p = open.splice(b, 1)[0]!;
    if (done.has(key(p))) continue;
    done.add(key(p));
    // (not along the runway, nor across it)
    for (const q of graph.get(key(p))!.to) { if (q[1] === RUN.v && key(q) !== key(to)) continue; const c = cost.get(key(p))! + len(p, q); if (c < (cost.get(key(q)) ?? Infinity)) { cost.set(key(q), c); back.set(key(q), p); open.push(q); } }
  }
  let end: P2 | null = null, least = Infinity;
  for (const e of ends) { const c = (cost.get(key(e)) ?? Infinity) + len(e, to); if (c < least) { least = c; end = e; } }
  const out: P2[] = [];
  for (let p = end; p; p = back.get(key(p)) ?? null) out.unshift(p);
  return [from, ...out, to];
}
/** corners rounded to `r` (less where the line's too short), a point every `step` along the bends and at most 24 m apart between them */
export function rounded(p: readonly P2[], r: number, step = 2): P2[] {
  const pts = p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1]![0], q[1] - p[i - 1]![1]) > 0.01), out: P2[] = [pts[0]!];
  const go = (q: P2): void => { const l = out[out.length - 1]!, d = Math.hypot(q[0] - l[0], q[1] - l[1]), n = d < 0.05 ? 0 : Math.ceil(d / 24); for (let k = 1; k <= n; k++) out.push([l[0] + (q[0] - l[0]) * k / n, l[1] + (q[1] - l[1]) * k / n]); };
  for (let i = 1; i + 1 < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!, c = pts[i + 1]!, la = Math.hypot(b[0] - a[0], b[1] - a[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const ux = (b[0] - a[0]) / la, uz = (b[1] - a[1]) / la, wx = (c[0] - b[0]) / lc, wz = (c[1] - b[1]) / lc, t = Math.acos(Math.min(1, Math.max(-1, ux * wx + uz * wz)));
    if (t < 0.01) { go(b); continue; }
    const cut = Math.min(r * Math.tan(t / 2), la * 0.5, lc * 0.5), R = cut / Math.tan(t / 2), s = Math.sign(ux * wz - uz * wx), ax = b[0] - ux * cut, az = b[1] - uz * cut;
    go([ax, az]);
    const ox = ax - uz * R * s, oz = az + ux * R * s, n = Math.max(2, Math.ceil(R * t / step));
    for (let k = 1; k <= n; k++) { const q = t * k / n * s, px = ax - ox, pz = az - oz; out.push([ox + px * Math.cos(q) - pz * Math.sin(q), oz + px * Math.sin(q) + pz * Math.cos(q)]); }
  }
  go(pts[pts.length - 1]!);
  return out;
}
/** the point straight ahead of (or behind) a stand that's on a taxiway's line, and that line's two points either side */
function meets(s: StandAt, ahead: number): { p: P2; ends: P2[] } {
  const dx = Math.sin(s.turn) * ahead, dz = Math.cos(s.turn) * ahead;
  let best: { p: P2; ends: P2[] } | null = null, least = Infinity;
  for (const t of TAXIWAYS) for (let i = 1; i < t.pts.length; i++) {
    const [ax, az] = t.pts[i - 1]!, [bx, bz] = t.pts[i]!, ex = bx - ax, ez = bz - az, q = dx * ez - dz * ex;
    if (Math.abs(q) < 1e-6) continue;
    const d = ((ax - s.u) * ez - (az - s.v) * ex) / q, k = ((ax - s.u) * dz - (az - s.v) * dx) / q;
    if (d > 1 && d < least && k > -1e-6 && k < 1 + 1e-6) { least = d; best = { p: [ax + ex * k, az + ez * k], ends: [t.pts[i - 1]!, t.pts[i]!] }; }
  }
  return best!;
}
const flat = (p: readonly P2[]): number[] => p.flatMap(q => toWorldUV(q[0], q[1]));
const standAt = (name: string): StandAt => { const s = STANDS_AT.find(q => q.name === name); if (!s) throw new Error(`no stand ${name}`); return s; };
/** how tight their corners are taken, m */
const BEND = { fighter: 24, heavy: 44 } as const;
/** in the plan: from a stand to lined up at a runway's end, 60 m along it */
export function planOut(s: StandAt, end: RunwayEnd = "32"): P2[] {
  const u = end === "32" ? RUN.u0 : RUN.u1, on: P2 = [u, RUN.v], m = meets(s, 1), link: P2 = [u, TAXIWAYS[0]!.pts[0]![1]];
  return rounded([[s.u, s.v], ...shortest(m.p, link, m.ends, [link]), on, [u + (end === "32" ? 90 : -90), RUN.v]], BEND[s.size]);
}
/** in the plan: from the runway's middle, slowed down, off by the first way it can be (fighters half-way or later, heavies at the end), to the stand */
export function planIn(s: StandAt, end: RunwayEnd = "32"): P2[] {
  const d = end === "32" ? 1 : -1, u = (s.size === "heavy" ? RUN.u1 : 750) * d, link: P2 = [u, TAXIWAYS[0]!.pts[0]![1]], m = meets(s, s.through ? -1 : 1);
  const way = shortest(link, m.p, [link], m.ends), last: P2 = s.through ? [s.u, s.v] : [s.u + Math.sin(s.turn) * 42, s.v + Math.cos(s.turn) * 42];
  return rounded([[u - 90 * d, RUN.v], [u, RUN.v], ...way, last], BEND[s.size]);
}
/** the same, in the world: x, z, x, z … */
export const wayOut = (stand: string, end: RunwayEnd = "32"): number[] => flat(planOut(standAt(stand), end));
export const wayIn = (stand: string, end: RunwayEnd = "32"): number[] => flat(planIn(standAt(stand), end));
