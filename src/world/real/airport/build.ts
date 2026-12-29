/**
 * The terminal's plan made into meshes: each hall in squares of 48 m, everything in a square joined, each
 * corner with its light (daylight from the glass, falling off into the hall; the lamps, that are always lit).
 * No three.js objects: it runs in a worker (worker.ts), or here a square at a time.
 */
import type { InteriorArrays } from "../interiors/mesher";
import { Mesher, RoomLight } from "../interiors/mesher";
import { HALLS, type Draft, type Hall } from "./draft";
import { F0, G, MID, TURN, U } from "./frame";
import { FRONT, GATES, WEST } from "./plan";
import { FLOOR, FLOOR_HIGH } from "./things";

const SQUARE = 48;
/** a hall's light: how bright its lamps are, how high its ceiling, and how far it is to the glass */
class HallLight extends RoomLight {
  constructor(private readonly hall: Hall, private readonly m: Mesher) { super([], [], 100); }
  override at(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: number[]): void {
    void this.m;
    const h = this.hall, lift = 0.78 + 0.22 * ny;
    let day = 0.03, lamp = 0.55;
    if (h === "land") { const d = Math.max(0, FRONT.line.near([x, z]).d), out1 = z > 162 && d < 0.3; day = (out1 ? 0.9 : 0.09 + 0.56 * Math.exp(-d / 20)) * (0.86 + 0.14 * nz); lamp = 0.58 + (y > U ? -0.12 : 0.05); if (y > F0 + 11) { day *= 1.1; lamp *= 0.78; } }
    else if (h === "air") { const p = GATES.line.near([x, z]).d; day = 0.03 + 0.7 * Math.exp(-p / 19); lamp = 0.54; if (y > U + 9) lamp = 0.38; else if (p > 45) lamp = 0.58; if (nx < -0.5 && p < 45) day *= 0.7; }
    else if (h === "corr") { const p = WEST.line.near([x, z]).d; day = 0.06 + 0.8 * Math.exp(-p / 9); lamp = 0.5; }
    else if (h === "duty") lamp = 0.62;
    else if (h === "bag") lamp = 0.56;
    // (a little uneven from lamp to lamp, less under the ceiling; dimmer low down on what stands upright)
    const f = (h === "bag" || h === "land" && z > 90 && y < U - 1 ? G : U), low = Math.min(1, 0.8 + Math.max(0, y - f) * 0.11);
    lamp *= (1 + 0.07 * Math.cos(x * 2.094) * Math.cos(z * 1.4)) * (ny > 0.5 ? 1 : ny < -0.5 ? 0.82 : low);
    out[0] = day * lift; out[1] = 0; out[2] = lamp * lift;
  }
}

export interface Chunk { hall: Hall; key: string; arrays: InteriorArrays }

/** one hall's meshes, a square at a time */
export function* buildHall(d: Draft, hall: Hall, lite: boolean): Generator<Chunk, void, void> {
  const jobs = new Map<string, ((m: Mesher) => void)[]>();
  const job = (u: number, v: number, y: number, f: (m: Mesher) => void): void => { const k = `${Math.floor(u / SQUARE)},${Math.floor(v / SQUARE)},${y > F0 + 11 ? 2 : y > U - 0.9 ? 1 : 0}`; const l = jobs.get(k); if (l) l.push(f); else jobs.set(k, [f]); };
  const high = hall === "land" || hall === "air" || hall === "corr";
  for (const p of d.patches) if (p.hall === hall) for (let i = 0; i < p.nu; i++) for (let j = 0; j < p.nv; j++) {
    const q = (a: number, b: number): number[] => { const r = p.at((i + a) / p.nu, (j + b) / p.nv); return [r[0], p.y + (r[2] ?? 0), r[1]]; }, a = q(0, 0), b = q(1, 0), c = q(1, 1), e = q(0, 1);
    const t = p.uv, uv = t ? [...t(i / p.nu, j / p.nv), ...t((i + 1) / p.nu, j / p.nv), ...t((i + 1) / p.nu, (j + 1) / p.nv), ...t(i / p.nu, (j + 1) / p.nv)] : [a, b, c, e].flatMap(r => [r[0]!, r[2]!]);
    // (which way round its corners go, for it to face up, or down)
    const up = (b[0]! - a[0]!) * (e[2]! - a[2]!) - (b[2]! - a[2]!) * (e[0]! - a[0]!) < 0, same = up === p.up, M = high && p.m.pat === FLOOR ? { ...p.m, pat: FLOOR_HIGH } : p.m;
    job((a[0]! + c[0]!) / 2, (a[2]! + c[2]!) / 2, a[1]!, m => { if (same) m.quad(a, b, c, e, M, uv); else m.quad(a, e, c, b, M, [uv[0]!, uv[1]!, uv[6]!, uv[7]!, uv[4]!, uv[5]!, uv[2]!, uv[3]!]); });
  }
  // (a wall that goes straight on in another has no end there: its edge would show as a bright thread down the joint)
  const here = d.walls.filter(w => w.hall === hall), way = here.map(w => { const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]); return [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l] as const; });
  const goesOn = (i: number, end: "a" | "b"): boolean => { const w = here[i]!, p = w[end]; return here.some((o, k) => { if (k === i) return false; const q = o[end === "a" ? "b" : "a"]; return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 0.06 && way[i]![0] * way[k]![0] + way[i]![1] * way[k]![1] > 0.9999 && Math.abs(o.y0 - w.y0) < 0.02 && (o.y1 > w.y1 - 0.02 || w.y1 > U + 5 && o.y1 > U + 5); }); };
  for (const [at, w] of here.entries()) {
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), n = Math.max(1, Math.round(L / 5)), nx = -(w.b[1] - w.a[1]) / L, nz = (w.b[0] - w.a[0]) / L, ys = [w.y0];
    for (const s of [1.2, 4.5, 10]) if (w.y1 - w.y0 > s * 1.35) ys.push(w.y0 + s);
    ys.push(w.y1);
    for (let k = 0; k < n; k++) {
      const s0 = L * k / n, s1 = L * (k + 1) / n, P = (s: number, y: number, o: number): number[] => [w.a[0] + (w.b[0] - w.a[0]) * s / L + nx * o, y, w.a[1] + (w.b[1] - w.a[1]) * s / L + nz * o];
      const mid = P((s0 + s1) / 2, w.y0, 0);
      job(mid[0]! + nx * 0.4, mid[2]! + nz * 0.4, w.y0, m => {
        const o = w.thick / 2;
        for (let i = 0; i + 1 < ys.length; i++) {
          const y0 = ys[i]!, y1 = ys[i + 1]!;
          m.quad(P(s0, y0, o), P(s1, y0, o), P(s1, y1, o), P(s0, y1, o), w.m, [w.s + s0, y0 - w.y0, w.s + s1, y0 - w.y0, w.s + s1, y1 - w.y0, w.s + s0, y1 - w.y0], i ? 1 : 0.92);
          if (w.back) m.quad(P(s1, y0, -o), P(s0, y0, -o), P(s0, y1, -o), P(s1, y1, -o), w.back, [s1, y0 - w.y0, s0, y0 - w.y0, s0, y1 - w.y0, s1, y1 - w.y0]);
        }
        m.quad(P(s0, w.y1, o), P(s1, w.y1, o), P(s1, w.y1, -o), P(s0, w.y1, -o), w.back ?? w.m);
        m.quad(P(s1, w.y0, o), P(s0, w.y0, o), P(s0, w.y0, -o), P(s1, w.y0, -o), w.back ?? w.m);
        if (k === 0 && !goesOn(at, "a")) m.quad(P(0, w.y0, -o), P(0, w.y0, o), P(0, w.y1, o), P(0, w.y1, -o), w.m); if (k === n - 1 && !goesOn(at, "b")) m.quad(P(L, w.y0, o), P(L, w.y0, -o), P(L, w.y1, -o), P(L, w.y1, o), w.m);
      });
    }
  }
  for (const q of d.draws) if (q.hall === hall) job(q.u, q.v, q.y, m => m.at(q.u, q.y, q.v, q.yaw, () => q.f(m)));
  const c = Math.cos(TURN), s = Math.sin(TURN);
  for (const [k, l] of jobs) {
    const m = new Mesher(0, 0, c, -s, 0, 4096);
    m.lite = lite; m.light = new HallLight(hall, m); m.seen = 255;
    for (const f of l) f(m);
    const arrays = m.arrays();
    if (arrays) yield { hall, key: `${hall}|${k}`, arrays };
  }
}
export const ORIGIN = [MID[0], 0, MID[1]] as const;
export { HALLS };
