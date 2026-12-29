/**
 * The jet bridges: where each one's gangway ends and its tunnels turn, and how they reach the front door of whatever type's at the stand.
 * Places are seen from the mark a stand's nose wheel stops on: left of it and ahead of it, as the plane faces, m.
 * Pure (no three.js): siteAirport.ts builds the gangways, Apron.ts draws the tunnels, turnround.ts moves them.
 */
import { T1, T2, T4, T5 } from "../sitesAirport";
import { AIRFIELD } from "./data";
import { placeOf, type PlaneType } from "./fleet";

export type P2 = [number, number];
export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const ease = (t: number): number => { const k = clamp(t, 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };

/** is a point inside an outline */
export function inRing(x: number, z: number, r: readonly P2[]): boolean {
  let c = false;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) { const [xa, za] = r[a]!, [xb, zb] = r[b]!; if ((za > z) !== (zb > z) && x < ((xb - xa) * (z - za)) / (zb - za) + xa) c = !c; }
  return c;
}
/** how far a point is from a line's piece, and the nearest point of it */
export function toward(p: P2, a: P2, b: P2): { d: number; q: P2 } { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1), q: P2 = [a[0] + dx * t, a[1] + dz * t]; return { d: Math.hypot(p[0] - q[0], p[1] - q[1]), q }; }

// ---- the bridges -------------------------------------------------------------------------------------------
/** a bridge: the end of its fixed gangway, that its tunnels turn on and run out from; the gangway's line to there from the terminal (none for Terminal 2's, that has its own pods); its floor over the terminal's */
export interface Bridge { stand: string; pivot: P2; line: P2[]; floor: number; ring: readonly P2[] }
export const of = (name: string): { x: number; z: number; f: P2; l: P2 } => { const s = AIRFIELD.stands.find(q => q.name === name)!, a = s.turn * Math.PI / 180, f: P2 = [Math.sin(a), Math.cos(a)]; return { x: s.x, z: s.z, f, l: [f[1], -f[0]] }; };
export const from = (s: { x: number; z: number; f: P2; l: P2 }, left: number, ahead: number): P2 => [s.x + s.l[0] * left + s.f[0] * ahead, s.z + s.l[1] * left + s.f[1] * ahead];
/** where a tunnel turns, left and ahead of the mark: a stand's own where the usual place is taken */
const PIVOT: Record<string, P2> = { "6": [17, 8], "501": [15.5, 6], "401": [19, 9], "402": [21, 9], "403": [21, 9], "404": [21, 9], "405": [21, 9] };
/** Terminal 4's fixed arms, from its wall outward: the first five each on to a stand's bridge */
export const ARMS4: readonly { arm: P2[]; stand?: string }[] = [
  { arm: [[-1542, 13277], [-1590, 13301]], stand: "401" }, { arm: [[-1517, 13331], [-1565, 13355]], stand: "402" }, { arm: [[-1483, 13404], [-1530, 13428]], stand: "403" },
  { arm: [[-1449, 13477], [-1498, 13503]], stand: "404" }, { arm: [[-1405, 13530], [-1400, 13542], [-1413, 13617], [-1438, 13629]], stand: "405" }, { arm: [[-1424, 13528], [-1444, 13550], [-1469, 13562]] },
];
let _bridges: Bridge[] | null = null;
export function bridges(): readonly Bridge[] {
  return _bridges ??= AIRFIELD.stands.filter(s => s.bridge).map(s => {
    const k = placeOf(s.name), at = of(s.name), q = PIVOT[s.name] ?? [17, 12], pivot = from(at, q[0], q[1]);
    if (k === "t2") return { stand: s.name, pivot, line: [], floor: 5.2, ring: T2 };
    if (k === "t4") { const a = ARMS4.find(v => v.stand === s.name)!; return { stand: s.name, pivot, line: [a.arm[a.arm.length - 1]!, pivot], floor: 5.2, ring: T4 }; }
    // (the shortest way from the wall)
    const own = s.name === "501" ? T5 : T1, w = T1.map((v, i) => toward(pivot, v, T1[(i + 1) % T1.length]!)).reduce((a, b) => (b.d < a.d ? b : a)).q;
    return { stand: s.name, pivot, line: [w, pivot], floor: own === T5 ? 4.8 : 4.7, ring: T1 };
  });
}
/** how a bridge is: from its pivot which way (as an angle in the world), how far to its cab's middle, the cab's floor over the ground, which way the cab looks */
export interface Reach { yaw: number; long: number; floor: number; cab: number }
/** drawn back, how far its cab is from where it turns (toward where a door usually is, left and ahead of the mark) */
const REST = 11, DOOR: P2 = [5.2, -0.5];
export function reach(b: Bridge, t: PlaneType, out: number): Reach {
  const s = of(b.stand), d = t.doors[0]!, k = ease(out), o = from(s, DOOR[0], DOOR[1]), L = Math.hypot(o[0] - b.pivot[0], o[1] - b.pivot[1]), rest = Math.min(REST, L - 3), e = from(s, d[0] + 2.35, d[2] - t.base);
  const c0: P2 = [b.pivot[0] + (o[0] - b.pivot[0]) / L * rest, b.pivot[1] + (o[1] - b.pivot[1]) / L * rest], dx = c0[0] + (e[0] - c0[0]) * k - b.pivot[0], dz = c0[1] + (e[1] - c0[1]) * k - b.pivot[1];
  return { yaw: Math.atan2(dx, dz), long: Math.hypot(dx, dz), floor: 4.3 + (d[1] - 0.04 - 4.3) * ease(out * 1.6), cab: Math.atan2(-s.l[0], -s.l[1]) };
}
/** how long each of a bridge's two tunnels is, m */
export const T_LONG = 9.8;
