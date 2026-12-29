import type { BoatKind } from "../../../engine/boat/boats";

/**
 * Where the boats that sail by themselves go, and when: each a closed round of its own over open water, clear of the land, the breakwaters and
 * the piers (tests/fleet.test.ts holds them to the real coast), at the pace of what it's out for; a dhow lies a while over its traps, a small
 * boat over its lines, a family where the view is. Off Kubbar some only lie at anchor for the day.
 */
export type Errand = "dhow" | "lines" | "trip" | "ski" | "anchor";
export interface Lane {
  id: string; kind: BoatKind; errand: Errand; look: number;
  /** round it, metres of the world; at anchor, the one place */
  by: readonly (readonly [number, number])[];
  /** its pace, m/s */ pace: number;
  /** how much of the way along it lies a while, and for how long, s */ stops?: readonly (readonly [number, number])[];
  /** at anchor, the way it lies */ yaw?: number;
  /** out by night too, its lamps lit */ night?: boolean;
}
const dhow = (id: string, look: number, by: Lane["by"], stops: Lane["stops"], night = false): Lane => ({ id, kind: "dhow", errand: "dhow", look, by, pace: 3.6, stops, night });
const lines = (id: string, look: number, by: Lane["by"], stops: Lane["stops"]): Lane => ({ id, kind: "skiff", errand: "lines", look, by, pace: 7, stops });
const trip = (id: string, look: number, by: Lane["by"], stops: Lane["stops"] = [], pace = 11.5): Lane => ({ id, kind: "speedboat", errand: "trip", look, by, pace, stops });
const ski = (id: string, look: number, by: Lane["by"], pace = 14): Lane => ({ id, kind: "jetski", errand: "ski", look, by, pace });
const lies = (id: string, kind: BoatKind, look: number, x: number, z: number, yaw: number): Lane => ({ id, kind, errand: "anchor", look, by: [[x, z]], pace: 0, yaw });

export const LANES: readonly Lane[] = [
  // Kuwait Bay, off Souq Sharq and the towers
  dhow("bay", 0, [[150, -2280], [1300, -2450], [2500, -2800], [2300, -3400], [900, -3200], [-250, -2700]], [[0.18, 150], [0.62, 210]], true),
  trip("bay", 1, [[50, -2180], [420, -2250], [900, -2340], [1700, -2440], [3000, -2620], [3420, -2000], [3500, -1250], [4050, -700], [4700, -300], [4500, -1100], [3900, -2100], [3300, -3050], [1800, -2900], [500, -2650], [-200, -2400]], [[0.42, 70]]),
  lines("bay", 1, [[-350, -1880], [60, -1960], [180, -2180], [560, -2360], [700, -2600], [50, -2720], [-480, -2350]], [[0.3, 160], [0.75, 220]]),
  ski("towers", 0, [[3150, -1750], [3330, -1950], [3420, -1600], [3260, -1300], [3480, -1050], [3620, -1350], [3560, -1850], [3380, -2250], [3180, -2150]]),
  // Salmiya, Marina Crescent and round Ras al-Ard
  dhow("salmiya", 1, [[6500, 1750], [7600, 2350], [8900, 2300], [10000, 1700], [9100, 1050], [7400, 950]], [[0.3, 180], [0.8, 200]], true),
  trip("salmiya", 2, [[5600, 900], [6200, 1950], [7150, 2720], [8150, 2720], [9300, 2620], [10300, 2100], [11200, 1650], [10600, 1050], [8700, 1500], [7000, 850]], [[0.33, 80]]),
  trip("point", 3, [[11300, 1800], [12150, 1900], [12480, 2400], [12500, 3400], [12200, 4500], [12750, 5000], [13300, 3700], [13050, 2100], [12200, 1150]], [[0.5, 60]]),
  ski("salmiya", 1, [[9500, 2850], [10050, 2650], [10550, 2400], [10450, 2150], [9900, 2330], [9650, 2180], [9200, 2500], [9250, 2800]]),
  lines("salmiya", 2, [[5500, 1200], [5850, 1950], [6550, 2450], [6400, 1500], [5900, 600]], [[0.25, 200], [0.7, 170]]),
  // Messila's beaches
  dhow("messila", 1, [[11750, 6200], [11720, 7800], [11800, 9300], [12700, 9100], [12700, 6500]], [[0.2, 190], [0.6, 160]]),
  trip("messila", 0, [[11680, 5700], [11400, 7200], [11350, 8800], [11500, 10300], [12300, 10000], [12250, 7600], [12400, 5600]], [[0.3, 60]]),
  ski("messila", 2, [[11380, 6600], [11330, 7050], [11360, 7500], [11560, 7750], [11640, 7300], [11500, 6950], [11640, 6500], [11540, 6250]]),
  ski("messila-2", 3, [[11330, 8250], [11300, 8900], [11420, 9300], [11580, 9000], [11470, 8650], [11600, 8250], [11480, 8000]], 12.5),
  // Fahaheel and Al Kout
  dhow("fahaheel", 0, [[16450, 29000], [16600, 30600], [16900, 32100], [17750, 32300], [17600, 29900]], [[0.24, 170], [0.7, 220]], true),
  trip("fahaheel", 1, [[16180, 28700], [16230, 30100], [16480, 31100], [16680, 32500], [17450, 33300], [17450, 31500], [17050, 29200]], [[0.35, 70]]),
  ski("fahaheel", 0, [[16050, 28600], [16040, 29200], [16080, 29900], [16270, 30350], [16370, 29700], [16210, 29300], [16370, 28800], [16240, 28350]]),
  lines("fahaheel", 0, [[16650, 31700], [16850, 32500], [17300, 32900], [17200, 31900], [16900, 31000]], [[0.3, 210], [0.7, 180]]),
  // Failaka's west side
  dhow("failaka", 0, [[27800, -5600], [27750, -6700], [28000, -7900], [27200, -8300], [26800, -6500]], [[0.25, 200], [0.7, 180]], true),
  trip("failaka", 2, [[28050, -5550], [27960, -6200], [28180, -7100], [28400, -7900], [28700, -8900], [28100, -9000], [27500, -6900], [27500, -5300], [28500, -5000], [29700, -5550], [28800, -5720]], [[0.4, 60]]),
  lines("failaka", 3, [[28500, -5750], [29500, -5850], [30500, -6230], [30600, -5500], [29200, -5200]], [[0.2, 190], [0.6, 240]]),
  // round Kubbar, and what lies off its beach
  dhow("kubbar", 1, [[49300, 32300], [50100, 32000], [50800, 32500], [50600, 31500], [49400, 31400]], [[0.15, 200], [0.6, 240]]),
  trip("kubbar", 3, [[49750, 32850], [50150, 32720], [50520, 32900], [50650, 33300], [50480, 33680], [50050, 33720], [49720, 33500], [49640, 33150]], [[0.6, 50]], 10),
  ski("kubbar", 1, [[50430, 33000], [50480, 33250], [50440, 33480], [50580, 33560], [50760, 33250], [50680, 32900], [50500, 32780]], 13),
  lies("kubbar-1", "speedboat", 1, 49921, 33238, -2.2), lies("kubbar-2", "speedboat", 3, 49912, 33322, -2.6), lies("kubbar-3", "skiff", 0, 49922, 33374, -2.35),
  lies("kubbar-4", "dhow", 0, 49868, 33270, -2.45), lies("kubbar-5", "speedboat", 0, 49957, 33441, -2.05), lies("kubbar-6", "skiff", 2, 49905, 33284, -2.5),
  // Khiran
  dhow("khiran", 0, [[40950, 79600], [41050, 81000], [41450, 82200], [42200, 81900], [42000, 79900]], [[0.22, 180], [0.65, 210]]),
  trip("khiran", 0, [[41150, 78300], [40850, 79300], [40780, 80400], [41050, 81500], [41350, 82700], [41000, 83500], [41800, 83300], [41900, 81300], [41500, 79300]], [[0.4, 60]]),
  ski("khiran", 2, [[40680, 79700], [40620, 80250], [40700, 80700], [40900, 80950], [40980, 80500], [40850, 80100], [40980, 79700], [40850, 79350]]),
  ski("khiran-2", 3, [[41050, 81900], [41150, 82400], [41250, 82800], [41450, 82500], [41330, 82100], [41420, 81700], [41200, 81500]], 12.5),
];

/** people in the water off Kubbar's beach, between it and the boats: their own few metres of it */
export interface Bather { x: number; z: number; r: number; woman?: boolean }
export const BATHERS: readonly Bather[] = [{ x: 49936, z: 33304, r: 7 }, { x: 49939, z: 33349, r: 6 }, { x: 49946, z: 33262, r: 7, woman: true }, { x: 49950, z: 33396, r: 6 }];

/** A closed round through its points, smooth, every few metres of it: where it is so far along, and which way it goes there. */
export class Round {
  readonly length: number; private readonly P: Float32Array; private readonly n: number; private readonly step: number;
  constructor(by: Lane["by"], every = 6) {
    const N = by.length, fine: [number, number][] = [], at = (i: number) => by[(i % N + N) % N]!;
    if (N < 2) { this.length = 0; this.n = 1; this.step = 1; this.P = new Float32Array([by[0]![0], by[0]![1]]); return; }
    for (let i = 0; i < N; i++) {
      // (centripetal: no loops or cusps between points unevenly apart)
      const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), k = (p: readonly [number, number], q: readonly [number, number]) => Math.sqrt(Math.hypot(p[0] - q[0], p[1] - q[1])), t1 = k(a, b), t2 = t1 + k(b, c), t3 = t2 + k(c, d);
      for (let j = 0; j < 40; j++) { const t = t1 + (t2 - t1) * j / 40, L = (p: readonly [number, number], q: readonly [number, number], u0: number, u1: number): [number, number] => { const w = (t - u0) / (u1 - u0); return [p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w]; }, A = L(a, b, 0, t1), B = L(b, c, t1, t2), C = L(c, d, t2, t3); fine.push(L(L(A, B, 0, t2), L(B, C, t1, t3), t1, t2)); }
    }
    let all = 0; const s = [0]; for (let i = 1; i <= fine.length; i++) { const p = fine[i - 1]!, q = fine[i % fine.length]!; all += Math.hypot(q[0] - p[0], q[1] - p[1]); s.push(all); }
    this.length = all; this.n = Math.max(8, Math.round(all / every)); this.step = all / this.n; this.P = new Float32Array(this.n * 2); let k = 0;
    for (let i = 0; i < this.n; i++) { const w = i * this.step; while (k < fine.length - 1 && s[k + 1]! < w) k++; const u = (w - s[k]!) / Math.max(1e-6, s[k + 1]! - s[k]!), p = fine[k]!, q = fine[(k + 1) % fine.length]!; this.P[i * 2] = p[0] + (q[0] - p[0]) * u; this.P[i * 2 + 1] = p[1] + (q[1] - p[1]) * u; }
  }
  at(s: number, out: { x: number; z: number; yaw: number }): void {
    if (!this.length) { out.x = this.P[0]!; out.z = this.P[1]!; return; } const w = ((s / this.length) % 1 + 1) % 1 * this.n, i = Math.floor(w) % this.n, j = (i + 1) % this.n, u = w - Math.floor(w), P = this.P, ax = P[i * 2]!, az = P[i * 2 + 1]!, bx = P[j * 2]!, bz = P[j * 2 + 1]!;
    out.x = ax + (bx - ax) * u; out.z = az + (bz - az) * u; out.yaw = Math.atan2(bx - ax, bz - az);
  }
  /** How far along the nearest of it to (x, z) is, looked for a little either side of `s`; `off`: and how far it is from it. */
  along(x: number, z: number, s: number, off: { d: number }): number {
    let best = Infinity, at = s; for (let k = -2; k <= 9; k++) { this.at(s + k * this.step, Q); const d = (Q.x - x) ** 2 + (Q.z - z) ** 2; if (d < best) { best = d; at = s + k * this.step; } }
    this.at(at, Q); const fx = Math.sin(Q.yaw), fz = Math.cos(Q.yaw); at += Math.max(-this.step, Math.min(this.step, (x - Q.x) * fx + (z - Q.z) * fz)); off.d = Math.sqrt(best); return at;
  }
}
const Q = { x: 0, z: 0, yaw: 0 };

const dice = (id: string, n: number): number => { let h = n * 374761393; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x5bd1e995); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };
/** Is it out just now? Fishermen from before dawn, those out for pleasure by day and most of all on Friday and Saturday, jet skis in the warm afternoons. */
export function isOut(l: Lane, day: number, hour: number, weekend: boolean, rough = false): boolean {
  const d = dice(l.id + l.errand, day + 1), between = (a: number, b: number) => hour >= a && hour < b;
  if (rough) return l.errand === "dhow" && d < 0.3 && between(6, 17);
  switch (l.errand) {
    case "dhow": return between(4 + d, 17.5 + 2 * d) || (!!l.night && (hour >= 19 || hour < 4 + d) && dice(l.id, day + 99 + (hour < 12 ? -1 : 0)) < 0.75);
    case "lines": return between(5 + d, 11.5 + d) || between(14.5 + d, 18.6);
    case "trip": return weekend ? between(8.5 + d, 18.4) : d < 0.62 ? between(14.5 + d, 18.4) : between(9 + d, 12.5);
    case "ski": return weekend ? between(10 + d, 18) : d < 0.5 && between(15.2 + d, 17.8);
    case "anchor": return (weekend || d < 0.45) && between(9 + d * 1.5, 17.2 + d);
  }
}
