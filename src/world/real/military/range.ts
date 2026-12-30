/**
 * The firing range (ميدان السراب للرماية), made up, on empty desert west of the Mutla Ridge, 32 km from Al-Bariq and 47 from the city: the one
 * place anything's fired. Where it is, its edge, and what stands on it to be aimed at, in the world's metres (x east, z south) as plain
 * data: old lorries and tanks gone to rust, stacks of containers, cloth panels before a bank, and circles painted on the sand. Nobody
 * lives, works or grazes anything within two kilometres of its fence. Pure (no three.js): the jets' weapons and the tests read it.
 *
 *   inRange(x, z)            whether that is over it: weapons work there and nowhere else (`grow`: so many m past its edge too)
 *   TARGETS                  each thing: its middle, the way it faces, its size, and what it stands with
 *   nearestTarget(x, z)      … and how far off it is
 *
 * The ground's the desert's own (it falls 12 m from west to east): stand things at RealWorld's `heightAt`.
 */
export type V2 = readonly [number, number];

export const RANGE = {
  id: "range", name: "Al-Sarab Firing Range", nameAr: "ميدان السراب للرماية",
  /** its middle, and its turn (rad, three.js's about y): the plan's u runs along (cos, -sin), v along (sin, cos) */
  x: -43000, z: -20000, yaw: 0.35,
  /** half its length and depth; its corners are cut off at 45°, by this much */
  hu: 3400, hv: 2800, cut: 1100,
  /** how far from its middle all of it is, m */
  reach: 3950,
} as const;
const C = Math.cos(RANGE.yaw), S = Math.sin(RANGE.yaw);
export const rangeToWorld = (u: number, v: number): V2 => [RANGE.x + u * C + v * S, RANGE.z - u * S + v * C];
export const rangeToPlan = (x: number, z: number): V2 => { const dx = x - RANGE.x, dz = z - RANGE.z; return [dx * C - dz * S, dx * S + dz * C]; };

/** its edge, in the world, once round */
export const OUTLINE: readonly V2[] = (() => { const { hu, hv, cut } = RANGE; return ([[hu - cut, -hv], [hu, cut - hv], [hu, hv - cut], [hu - cut, hv], [cut - hu, hv], [-hu, hv - cut], [-hu, cut - hv], [cut - hu, -hv]] as const).map(([u, v]) => rangeToWorld(u, v)); })();
/** how far inside its edge (x, z) is, m; less than nothing: outside */
export function rangeDepth(x: number, z: number): number {
  const dx = x - RANGE.x, dz = z - RANGE.z; if (dx * dx + dz * dz > 1e9) return -1e4;
  const [u, v] = rangeToPlan(x, z), a = RANGE.hu - Math.abs(u), b = RANGE.hv - Math.abs(v);
  return Math.min(a, b, (a + b - RANGE.cut) * Math.SQRT1_2);
}
/** is that over the range? (`grow`: so many metres past its edge too) */
export const inRange = (x: number, z: number, grow = 0): boolean => rangeDepth(x, z) >= -grow;

export type TargetKind = "tank" | "lorry" | "carrier" | "container" | "panel" | "circle";
export interface Target {
  id: string; kind: TargetKind; /** what it stands with */ group: "convoy" | "park" | "stacks" | "panels" | "circle1" | "circle2";
  x: number; z: number; /** three.js's about y: its front +z */ yaw: number;
  /** wide, high, long, m (a circle: twice its outer ring) */ size: readonly [number, number, number];
  /** how high its foot is over the ground, m (a container on another) */ up?: number;
}
/** a painted circle's rings, m from its middle */
export const RINGS = [15, 45, 90] as const;
const SIZES: Record<Exclude<TargetKind, "circle">, readonly [number, number, number]> = { tank: [3.4, 2.4, 6.6], lorry: [2.5, 3, 7.4], carrier: [2.9, 2.2, 5.6], container: [2.44, 2.59, 6.06], panel: [6, 6, 0.12] };

export const TARGETS: readonly Target[] = (() => {
  const out: Target[] = [];
  const put = (group: Target["group"], kind: TargetKind, u: number, v: number, turn: number, up?: number): void => {
    const [x, z] = rangeToWorld(u, v);
    out.push({ id: `${group}-${out.filter(t => t.group === group).length + 1}`, kind, group, x, z, yaw: RANGE.yaw + turn, size: kind === "circle" ? [180, 0, 180] : SIZES[kind], ...(up ? { up } : null) });
  };
  const q = Math.PI / 2;
  // two circles, a hulk on the middle of each
  put("circle1", "circle", -1150, -900, 0); put("circle1", "tank", -1150, -900, 0.7);
  put("circle2", "circle", 1250, -1000, 0); put("circle2", "carrier", 1250, -1000, -0.4);
  // a column of lorries and carriers, stopped along a track
  for (const [i, k, du, dv, t] of [[0, "carrier", 0, 0, 0.05], [1, "lorry", 1, 0.4, -0.06], [2, "lorry", -1, -0.5, 0.04], [3, "tank", 0, 1.6, 0.35], [4, "lorry", 2, 0, -0.03], [5, "lorry", 0, -0.6, 0.9], [6, "carrier", 1, 0.2, 0.08], [7, "lorry", -2, 0.3, -0.05], [8, "tank", 0, -0.2, 0.02]] as const) put("convoy", k, -150 + i * 34 + du, 150 + dv, q + t);
  // old armour, parked apart in two rows
  for (const [i, k, t] of [[0, "tank", 0.1], [1, "tank", -0.2], [2, "carrier", 0.5], [3, "tank", 0], [4, "lorry", -0.4], [5, "tank", 2.8], [6, "carrier", 0.2]] as const) put("park", k, -1500 + (i % 4) * 58 + (i > 3 ? 27 : 0), 1050 + Math.floor(i / 4) * 64, t);
  // containers set out as a few low buildings round a yard
  for (const [u, v, t, n] of [[0, 0, 0, 2], [2.6, 0, 0, 2], [0, 26, 0, 1], [24, 4, q, 3], [24, 6.6, q, 1], [30, 30, q, 2], [-26, 14, 0.12, 1], [-22, 40, q, 2], [8, 48, 0, 1], [10.6, 48, 0, 2]] as const) for (let k = 0; k < n; k++) put("stacks", "container", 1500 + u, 900 + v, t + k * 0.03, k * 2.6);
  // cloth panels in a row before their bank, for the gun: come at them from the south (+v)
  for (let i = 0; i < 6; i++) put("panels", "panel", -250 + i * 24, -1500, 0);
  return out;
})();
/** the bank behind the panels: its middle, turn, and size (long, high, deep), m */
export const BANK = { x: rangeToWorld(-190, -1546)[0], z: rangeToWorld(-190, -1546)[1], yaw: RANGE.yaw, long: 190, high: 5.5, deep: 22 } as const;
/** the watching tower and its hut, just inside the east side: nobody's on it while anything's fired */
export const TOWER = { x: rangeToWorld(3180, 300)[0], z: rangeToWorld(3180, 300)[1], yaw: RANGE.yaw - Math.PI / 2 } as const;

export function nearestTarget(x: number, z: number): { target: Target; away: number } {
  let target = TARGETS[0]!, away = Infinity;
  for (const t of TARGETS) { const d = Math.hypot(t.x - x, t.z - z); if (d < away) { away = d; target = t; } }
  return { target, away };
}

/** the tracks worn between them, each a line of points in the world, and how wide, m */
export const TRACKS: readonly { pts: readonly V2[]; width: number }[] = ([
  [[3180, 300], [2300, 180], [1500, 210], [600, 158], [160, 152], [-150, 146], [-420, 152], [-900, 420], [-1420, 960]],
  [[1500, 210], [1530, 560], [1510, 880]], [[600, 158], [760, -300], [1180, -900]], [[-420, 152], [-700, -300], [-1080, -830]], [[-150, 146], [-190, -500], [-190, -1440]],
] as [number, number][][]).map((l, i) => ({ pts: l.map(([u, v]) => rangeToWorld(u, v)), width: i ? 3.4 : 5 }));

/** where the desert's ripples and dunes are smoothed out, so that what's painted on it lies true: the circles, and round the rest */
const SMOOTH: readonly (readonly [x: number, z: number, r: number])[] = [
  ...TARGETS.filter(t => t.kind === "circle").map(t => [t.x, t.z, 100] as const),
  ...([[-15, 150, 175], [-1385, 1085, 130], [1505, 925, 80], [-190, -1510, 120], [3180, 300, 40]] as const).map(([u, v, r]) => { const [x, z] = rangeToWorld(u, v); return [x, z, r] as const; }),
];
/** 0 where it's smoothed … 1 the desert's own (the ground's worker asks) */
export function rangeEase(x: number, z: number): number {
  const dx = x - RANGE.x, dz = z - RANGE.z; if (dx * dx + dz * dz > RANGE.reach * RANGE.reach) return 1;
  let e = 1; for (const [a, b, r] of SMOOTH) { const t = Math.min(1, Math.max(0, (Math.hypot(x - a, z - b) - r) / 70)); e = Math.min(e, t * t * (3 - 2 * t)); }
  return e;
}
