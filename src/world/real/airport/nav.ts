/**
 * Where people can walk in the terminal: each floor as squares of half a metre, open where there's floor and
 * nothing solid within a shoulder's width, dearer where nobody would choose to walk (through a queue, close by
 * a wall); the ways between two places over them, drawn straight wherever that's open. Pure.
 */
import { Draft, LEVEL, type Level, type Patch, type PlanSolid } from "./draft";
import type { P2 } from "./frame";

export const CELL = 0.5;
/** how far a person's middle keeps from what's solid, m */
export const BODY = 0.26;

export class NavFloor {
  private g = new Float32Array(0); private from = new Int32Array(0); private mark = new Uint32Array(0); private stamp = 1;
  /** `c`: 0 no floor there, 1 something solid, 2 … how dear it is to walk over */
  constructor(readonly level: Level, readonly u0: number, readonly v0: number, readonly w: number, readonly h: number, readonly c: Uint8Array) {}
  static of(d: Draft, level: Level): NavFloor {
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    const floors = d.patches.filter(p => p.walk && Math.abs(p.y - LEVEL[level]!) < 1);
    for (const p of floors) for (let i = 0; i <= p.nu; i++) for (let j = 0; j <= p.nv; j++) { const q = p.at(i / p.nu, j / p.nv); u0 = Math.min(u0, q[0]); u1 = Math.max(u1, q[0]); v0 = Math.min(v0, q[1]); v1 = Math.max(v1, q[1]); }
    u0 = Math.floor(u0) - 1; v0 = Math.floor(v0) - 1;
    const w = Math.ceil((u1 - u0 + 1) / CELL), h = Math.ceil((v1 - v0 + 1) / CELL), n = new NavFloor(level, u0, v0, w, h, new Uint8Array(w * h)), c = n.c;
    for (const p of floors) n.lay(p);
    for (const s of d.soft) if (s.level === level) n.box(s.u, s.v, s.w, s.d, s.yaw, k => { if (c[k]! >= 2) c[k] = Math.min(60, c[k]! + 8); });
    // (dearer close by a wall: people keep an arm's length from one if they can)
    const hard = d.solids.filter(s => s.y1 > Math.min(LEVEL[level]!, Math.max(s.y0, LEVEL[level]! - 0.6)) + 0.25 && s.y0 < LEVEL[level]! + 1.7);
    for (const s of hard) n.box(s.u, s.v, s.w + 1.7, s.d + 1.7, s.yaw, k => { if (c[k]! >= 2 && c[k]! < 5) c[k] = 5; });
    for (const s of hard) n.stop(s);
    // (and the moving stairs' and walks' places: nobody walks across them)
    for (const m of d.movers) if (Math.min(m.ya, m.yb) < LEVEL[level]! + 0.5 && Math.max(m.ya, m.yb) > LEVEL[level]! - 0.5) { const l = Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]); n.box((m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2, l + (m.ya === m.yb ? 0 : 0.2), m.w + 0.4 + BODY, Math.atan2(-(m.b[1] - m.a[1]), m.b[0] - m.a[0]), k => { c[k] = 1; }); }
    return n;
  }
  private lay(p: Patch): void {
    // (each of its squares, as two triangles)
    const tri = (a: readonly number[], b: readonly number[], c: readonly number[]): void => {
      const i0 = Math.floor((Math.min(a[0]!, b[0]!, c[0]!) - this.u0) / CELL), i1 = Math.floor((Math.max(a[0]!, b[0]!, c[0]!) - this.u0) / CELL), j0 = Math.floor((Math.min(a[1]!, b[1]!, c[1]!) - this.v0) / CELL), j1 = Math.floor((Math.max(a[1]!, b[1]!, c[1]!) - this.v0) / CELL);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const u = this.u0 + (i + 0.5) * CELL, v = this.v0 + (j + 0.5) * CELL, s = (p1: readonly number[], p2: readonly number[]): number => (p2[0]! - p1[0]!) * (v - p1[1]!) - (p2[1]! - p1[1]!) * (u - p1[0]!), x = s(a, b), y = s(b, c), z = s(c, a);
        if ((x >= -1e-6 && y >= -1e-6 && z >= -1e-6) || (x <= 1e-6 && y <= 1e-6 && z <= 1e-6)) { const k = j * this.w + i; if (!this.c[k]) this.c[k] = 2; }
      }
    };
    for (let i = 0; i < p.nu; i++) for (let j = 0; j < p.nv; j++) { const q = (a: number, b: number): number[] => [...p.at((i + a) / p.nu, (j + b) / p.nv)] as number[], a = q(0, 0), b = q(1, 0), c = q(1, 1), e = q(0, 1); tri(a, b, c); tri(a, c, e); }
  }
  private box(u: number, v: number, w: number, d: number, yaw: number, f: (k: number) => void): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), R = Math.hypot(w, d) / 2 + CELL;
    const i0 = Math.max(0, Math.floor((u - R - this.u0) / CELL)), i1 = Math.min(this.w - 1, Math.floor((u + R - this.u0) / CELL)), j0 = Math.max(0, Math.floor((v - R - this.v0) / CELL)), j1 = Math.min(this.h - 1, Math.floor((v + R - this.v0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const du = this.u0 + (i + 0.5) * CELL - u, dv = this.v0 + (j + 0.5) * CELL - v; if (Math.abs(du * c - dv * s) <= w / 2 && Math.abs(du * s + dv * c) <= d / 2) f(j * this.w + i); }
  }
  private stop(s: PlanSolid): void { this.box(s.u, s.v, s.w + 2 * BODY, s.d + 2 * BODY, s.yaw, k => { if (this.c[k]) this.c[k] = 1; }); }

  cell(u: number, v: number): number { const i = Math.floor((u - this.u0) / CELL), j = Math.floor((v - this.v0) / CELL); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
  mid(k: number): P2 { return [this.u0 + (k % this.w + 0.5) * CELL, this.v0 + (Math.floor(k / this.w) + 0.5) * CELL]; }
  open(u: number, v: number): boolean { const k = this.cell(u, v); return k >= 0 && this.c[k]! >= 2; }
  /** open, and nothing near it: no wall, no line of people */
  free(u: number, v: number): boolean { const k = this.cell(u, v); return k >= 0 && this.c[k] === 2; }
  /** the open square nearest a place (itself, mostly), −1 none within `r` m */
  near(u: number, v: number, r = 2.5): number {
    const k0 = this.cell(u, v);
    if (k0 >= 0 && this.c[k0]! >= 2) return k0;
    let best = -1, bd = r * r;
    const n = Math.ceil(r / CELL), i0 = Math.floor((u - this.u0) / CELL), j0 = Math.floor((v - this.v0) / CELL);
    for (let j = j0 - n; j <= j0 + n; j++) for (let i = i0 - n; i <= i0 + n; i++) { if (i < 0 || j < 0 || i >= this.w || j >= this.h) continue; const k = j * this.w + i; if (this.c[k]! < 2) continue; const m = this.mid(k), q = (m[0] - u) ** 2 + (m[1] - v) ** 2; if (q < bd) { bd = q; best = k; } }
    return best;
  }
  /** is the straight way between two places open, and no dearer than `dear`? */
  clear(a: P2, b: P2, dear = 255): boolean {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / (CELL * 0.45)));
    for (let k = 0; k <= n; k++) { const q = this.cell(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); if (q < 0 || this.c[q]! < 2 || this.c[q]! > dear) return false; }
    return true;
  }
  private heap: number[] = []; private keys: number[] = [];
  private push(k: number, f: number): void { const h = this.heap, q = this.keys; let i = h.length; h.push(k); q.push(f); while (i > 0) { const p = (i - 1) >> 1; if (q[p]! <= f) break; h[i] = h[p]!; q[i] = q[p]!; i = p; } h[i] = k; q[i] = f; }
  private pop(): number { const h = this.heap, q = this.keys, top = h[0]!, k = h.pop()!, f = q.pop()!, n = h.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && q[c + 1]! < q[c]!) c++; if (q[c]! >= f) break; h[i] = h[c]!; q[i] = q[c]!; i = c; } h[i] = k; q[i] = f; } return top; }
  /**
   * The way from one place to another (null: there's none), a stretch of the looking at each `next()`. `taste`: a
   * number of theirs, that makes one square a little dearer than another for them: no two take quite the same way.
   */
  *way(a: P2, b: P2, taste = 0, each = 2500): Generator<void, P2[] | null, unknown> {
    const s = this.near(a[0], a[1], 3), e = this.near(b[0], b[1], 1.6);
    if (s < 0 || e < 0) return null;
    if (this.clear(a, b, 5)) return [b];
    // (what the looking's kept in: only where ways are looked for)
    if (!this.g.length) { const n = this.w * this.h; this.g = new Float32Array(n); this.from = new Int32Array(n); this.mark = new Uint32Array(n); }
    const { w, c, g, from, mark } = this, st = ++this.stamp, ei = e % w, ej = Math.floor(e / w);
    this.heap = []; this.keys = [];
    const H = (k: number): number => { const di = Math.abs(k % w - ei), dj = Math.abs(Math.floor(k / w) - ej); return (Math.max(di, dj) + 0.414 * Math.min(di, dj)) * 1.35; };
    const hash = (k: number): number => { const x = Math.imul((k % w >> 3) * 73856093 ^ (Math.floor(k / w) >> 3) * 19349663, taste | 1); return ((x ^ (x >>> 13)) & 255) / 255; };
    g[s] = 0; from[s] = -1; mark[s] = st; this.push(s, H(s));
    let n = 0, found = false;
    while (this.heap.length) {
      const k = this.pop();
      if (k === e) { found = true; break; }
      if (++n % each === 0) { const save = [this.heap, this.keys] as const; yield; if (this.stamp !== st) return yield* this.way(a, b, taste, each); this.heap = save[0]; this.keys = save[1]; }
      const i = k % w, gk = g[k]!;
      for (let q = 0; q < 8; q++) {
        const di = q < 3 ? -1 : q < 5 ? 0 : 1, dj = q < 3 ? q - 1 : q === 3 ? -1 : q === 4 ? 1 : q - 6, m = k + di + dj * w;
        if (i + di < 0 || i + di >= w || m < 0 || m >= c.length) continue;
        const cm = c[m]!;
        if (cm < 2 || (di && dj && (c[k + di]! < 2 || c[k + dj * w]! < 2))) continue;
        // (as it's kept: a sum that's rounded up in the keeping would be found again and again)
        const cost = Math.fround(gk + (di && dj ? 1.414 : 1) * (1 + (cm - 2) * 0.22 + (taste ? hash(m) * 0.5 : 0)));
        if (mark[m] === st && g[m]! <= cost) continue;
        mark[m] = st; g[m] = cost; from[m] = k; this.push(m, cost + H(m));
      }
    }
    if (!found) return null;
    const pts: P2[] = [b];
    for (let k = from[e]!; k >= 0 && k !== s; k = from[k]!) pts.push(this.mid(k));
    pts.push(a); pts.reverse();
    // (drawn straight, as far as each point can see the way ahead)
    const out: P2[] = [];
    let i = 0;
    while (i < pts.length - 1) { let j = Math.min(pts.length - 1, i + 60); const dear = Math.max(5, this.c[Math.max(0, this.cell(...pts[i]!))]!); while (j > i + 1 && !this.clear(pts[i]!, pts[j]!, dear)) j -= j - i > 12 ? 4 : 1; out.push(pts[j]!); i = j; }
    return out;
  }
}
/** the whole of a way at once */
export function run<T>(g: Generator<void, T, unknown>): T { for (;;) { const r = g.next(); if (r.done) return r.value; } }
