import type { JetId } from "../../world/real/military/types";

/** how fast sound goes, m/s */
export const SOUND = 343;

/** a military jet with its engines running: where it is, how it's going, the way its nose points, and its power */
export interface JetHeard {
  id: number; type: JetId;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** the way its nose points */
  fx: number; fy: number; fz: number;
  /** its engines without the burner, 0 (off) … 1; idling's about 0.06 */
  thrust: number;
  /** its afterburner, 0 … 1 */
  burner: number;
  airborne: boolean;
}

/** a jet as it was when what's heard now left it */
export interface Then {
  /** how many moments of its flight are heard at once: 0, before a jet faster than sound has gone by; 1; and 3 (or 2) inside its cone */
  many: number;
  /** when that was (the latest, if there are several), on the path's own clock */
  t: number;
  x: number; y: number; z: number; vx: number; vy: number; vz: number; fx: number; fy: number; fz: number;
  thrust: number; burner: number;
  /** m from there to the ear, and how fast it was coming nearer, m/s */
  d: number; closing: number;
  /** what it does to the pitch: how fast that moment goes by, over how fast time does here */
  shift: number;
}
export const emptyThen = (): Then => ({ many: 0, t: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fx: 0, fy: 0, fz: 1, thrust: 0, burner: 0, d: 0, closing: 0, shift: 1 });

/** numbers kept for each moment: t, x y z, vx vy vz, fx fy fz, thrust, burner */
const W = 12, KEEP = 640, STEP = 1 / 15;

/**
 * Where one jet has been this last three quarters of a minute, and so where it's heard from: sound takes its time
 * (a jet 700 m up is heard two seconds behind itself), so what's heard now left it when it was that much
 * further back. Before it was first seen it's taken to have come straight.
 */
export class JetPath {
  /** a ring of moments, about fifteen a second, and the last one always now */
  private readonly a = new Float64Array(KEEP * W);
  private first = 0;
  private n = 0;
  /** the last moment it went faster than sound */
  private fast = -1e9;

  get last(): number { return this.n ? this.a[this.at(this.n - 1)]! : -1e9; }
  private at(k: number): number { return ((this.first + k) % KEEP) * W; }

  /** Where it is now, `t` (and its burner, as it's come up so far). True if it's starting afresh: just seen, or put somewhere else. */
  add(t: number, j: JetHeard, burner = j.burner): boolean {
    const { a } = this; let fresh = !this.n;
    if (this.n) {
      const o = this.at(this.n - 1), dt = t - a[o]!;
      if (dt < 0) this.n = 0;
      // (put somewhere else, not flown there: what it was before isn't on its way from here)
      else if (Math.hypot(j.x - a[o + 1]! - a[o + 4]! * dt, j.y - a[o + 2]! - a[o + 5]! * dt, j.z - a[o + 3]! - a[o + 6]! * dt) > 40 + 130 * dt) { this.n = 0; this.fast = -1e9; fresh = true; }
    }
    // (the last one's moved along till it's a step past the one before)
    if (this.n > 1 && t - a[this.at(this.n - 2)]! < STEP) this.n--;
    else if (this.n === KEEP) { this.first = (this.first + 1) % KEEP; this.n--; }
    const o = this.at(this.n++);
    a[o] = t; a[o + 1] = j.x; a[o + 2] = j.y; a[o + 3] = j.z; a[o + 4] = j.vx; a[o + 5] = j.vy; a[o + 6] = j.vz;
    a[o + 7] = j.fx; a[o + 8] = j.fy; a[o + 9] = j.fz; a[o + 10] = j.thrust; a[o + 11] = burner;
    if (Math.hypot(j.vx, j.vy, j.vz) > SOUND * 0.985) this.fast = t;
    return fresh;
  }

  private readonly p = new Float64Array(3);
  /** where it was at `t`, between the k'th moment and the next: along the curve its speeds make */
  private place(k: number, t: number): Float64Array {
    const { a, p } = this, i = this.at(k), j = this.at(k + 1), h = a[j]! - a[i]!, u = h > 0 ? (t - a[i]!) / h : 0, u2 = u * u, u3 = u2 * u;
    const A = 2 * u3 - 3 * u2 + 1, B = (u3 - 2 * u2 + u) * h, C = 3 * u2 - 2 * u3, D = (u3 - u2) * h;
    for (let q = 0; q < 3; q++) p[q] = A * a[i + 1 + q]! + B * a[i + 4 + q]! + C * a[j + 1 + q]! + D * a[j + 4 + q]!;
    return p;
  }
  /** m the jet at that moment is beyond what sound has covered since (negative: heard already) */
  private short(k: number, te: number, t: number, x: number, y: number, z: number): number {
    const p = this.place(k, te); return Math.hypot(p[0]! - x, p[1]! - y, p[2]! - z) - SOUND * (t - te);
  }
  private shortAt(k: number, t: number, x: number, y: number, z: number): number {
    const { a } = this, o = this.at(k); return Math.hypot(a[o + 1]! - x, a[o + 2]! - y, a[o + 3]! - z) - SOUND * (t - a[o]!);
  }

  /**
   * What's heard of it at (x, y, z) at `t`, the ear moving at (ux, uy, uz): the moment te for which
   * |where it was at te − here| = 343 (t − te). Slower than sound there's just the one.
   */
  hear(t: number, x: number, y: number, z: number, ux: number, uy: number, uz: number, out: Then): Then {
    const { a, n } = this; out.many = 0;
    if (!n) return out;
    let found = -1, te = 0; const slow = t - this.fast > n * STEP + 1;
    if (this.shortAt(n - 1, t, x, y, z) < 0) {
      // (gone from the list, and the last of it's been heard)
      return out;
    }
    if (n > 1 && slow) {
      // slower than sound all along: `short` only ever grows, so it's halved down to
      if (this.shortAt(0, t, x, y, z) < 0) {
        let lo = 0, hi = n - 1;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.shortAt(m, t, x, y, z) < 0) lo = m; else hi = m; }
        found = lo; te = this.cross(lo, t, x, y, z); out.many = 1;
      }
    } else for (let k = n - 1, g = this.shortAt(k, t, x, y, z); k > 0; k--) {
      const b = this.shortAt(k - 1, t, x, y, z);
      if ((b < 0) !== (g < 0)) { if (!out.many++) { found = k - 1; te = this.cross(k - 1, t, x, y, z); } }
      g = b;
    }
    const o0 = this.at(0);
    let vx: number, vy: number, vz: number;
    if (found < 0 || !slow) {
      // before it was first seen: straight along its first heading. |D − v s| = c (A + s), s seconds before
      const Dx = a[o0 + 1]! - x, Dy = a[o0 + 2]! - y, Dz = a[o0 + 3]! - z, A = t - a[o0]!; vx = a[o0 + 4]!; vy = a[o0 + 5]!; vz = a[o0 + 6]!;
      const qa = vx * vx + vy * vy + vz * vz - SOUND * SOUND, qb = -(Dx * vx + Dy * vy + Dz * vz + SOUND * SOUND * A), qc = Dx * Dx + Dy * Dy + Dz * Dz - SOUND * SOUND * A * A, det = qb * qb - qa * qc;
      if (det >= 0 && Math.abs(qa) > 1) {
        const r = Math.sqrt(det), s1 = (-qb - r) / qa, s2 = (-qb + r) / qa; let s = Infinity;
        for (const q of [s1, s2]) if (q >= 0 && A + q >= 0) { out.many++; if (q < s) s = q; }
        if (found < 0 && s < Infinity) { te = a[o0]! - s; out.x = a[o0 + 1]! - vx * s; out.y = a[o0 + 2]! - vy * s; out.z = a[o0 + 3]! - vz * s; this.rest(0, 0, 0, out); found = -2; }
      }
    }
    if (found === -1) { out.many = 0; return out; }
    if (found >= 0) {
      const p = this.place(found, te), i = this.at(found), j = this.at(found + 1), u = a[j]! > a[i]! ? (te - a[i]!) / (a[j]! - a[i]!) : 0;
      out.x = p[0]!; out.y = p[1]!; out.z = p[2]!; this.rest(found, found + 1, u, out);
    }
    out.t = te;
    const nx = x - out.x, ny = y - out.y, nz = z - out.z, d = Math.hypot(nx, ny, nz), k = d > 0.01 ? 1 / d : 0;
    out.d = d; out.closing = (out.vx * nx + out.vy * ny + out.vz * nz) * k;
    // (d te / d t, from the equation itself; the ear's own going away takes from it)
    const under = SOUND - out.closing, over = SOUND - (ux * nx + uy * ny + uz * nz) * k;
    out.shift = under > 1 ? over / under : over; return out;
  }

  private rest(i: number, j: number, u: number, out: Then): void {
    const { a } = this, p = this.at(i), q = this.at(j), f = (k: number) => a[p + k]! + (a[q + k]! - a[p + k]!) * u;
    out.vx = f(4); out.vy = f(5); out.vz = f(6); out.fx = f(7); out.fy = f(8); out.fz = f(9); out.thrust = f(10); out.burner = f(11);
  }

  /** the moment between the k'th and the next that's just now heard */
  private cross(k: number, t: number, x: number, y: number, z: number): number {
    const { a } = this; let lo = a[this.at(k)]!, hi = a[this.at(k + 1)]!, gl = this.short(k, lo, t, x, y, z), gh = this.short(k, hi, t, x, y, z), te = lo;
    for (let i = 0; i < 24 && hi - lo > 1e-7; i++) {
      // (a straight line's guess, and a halving every third time in case it hugs one end)
      te = i % 3 === 2 || gl === gh ? (lo + hi) / 2 : lo + (hi - lo) * gl / (gl - gh); const g = this.short(k, te, t, x, y, z);
      if (Math.abs(g) < 1e-4) break;
      if ((g < 0) === (gl < 0)) { lo = te; gl = g; } else { hi = te; gh = g; }
    }
    return te;
  }
}
