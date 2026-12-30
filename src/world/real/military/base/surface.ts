/**
 * Al-Bariq's pavement and what's painted and spilled on it, as triangles in the plan's own metres (layout.ts): the runway, the
 * taxiways with their rounded corners and shoulders, the aprons, the roads and yards; every line, number and name on them; and
 * what use leaves there: oil under the stands, soot behind them, tyre tracks, sand blown over the edges, tar in the cracks.
 * And where the lights stand. Pavement.ts draws it.
 *
 * Pure: made once as the base comes near, a part at a time.
 */
import { rng } from "../../../kit/Kit";
import { planOut } from "./field";
import { APRONS, BATTERY, GATE, HANGARS, HOLD, PLOTS, ROADS, RUN, SHELTER, SHELTERS, STANDS_AT, TAXI, TAXIWAYS, type P2 } from "./layout";

/** what a corner's of: the pavements under 8, the paint from 8 */
export const KIND = { taxi: 0, runway: 1, runwayConcrete: 2, apron: 3, shoulder: 4, road: 5, paving: 6, gravel: 7, white: 8, yellow: 9, black: 10, red: 11, turf: 12 } as const;
/** … and of the stains lying over them */
export const STAIN = { oil: 0, tyre: 1, sand: 2, soot: 3, tar: 4, patch: 5 } as const;
/** which lies over which (more: nearer the eye) */
const LAYER: Record<number, number> = { 4: 0, 7: 0.12, 6: 0.23, 12: 0.34, 5: 0.45, 0: 0.56, 3: 0.67, 1: 0.78, 2: 0.78, 8: 1, 9: 1, 10: 0.89, 11: 1 };

/** triangles on their way to a mesh: u, v; the kind; how far up it lies among the others */
export class Sheet {
  readonly pos: number[] = []; readonly kind: number[] = []; readonly idx: number[] = [];
  constructor(readonly paint: boolean) {}
}
/** a square of the plan 500 m a side: its pavement, its paint */
export interface SurfaceCell { u: number; v: number; pave: Sheet; paint: Sheet }
export interface Stains { pos: number[]; at: number[]; kind: number[]; idx: number[] }
export interface FieldLight { u: number; v: number; y: number; col: readonly [number, number, number]; aim?: readonly [number, number, number]; day?: true }

const CELL = 500, STEP = 125, PI = Math.PI;
interface Seg { a: P2; b: P2; w: number; name: string }
/** a line's straight runs, those that follow on in one direction joined */
function runs(pts: readonly P2[], w: number, name: string): Seg[] {
  const out: Seg[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!, was = out[out.length - 1];
    if (was && Math.abs(Math.atan2(was.b[0] - was.a[0], was.b[1] - was.a[1]) - Math.atan2(b[0] - a[0], b[1] - a[1])) < 1e-6) was.b = b; else out.push({ a, b, w, name });
  }
  return out;
}

export class Surface {
  readonly cells = new Map<string, SurfaceCell>();
  readonly stains: Stains = { pos: [], at: [], kind: [], idx: [] };
  readonly lights: FieldLight[] = [];
  private readonly r = rng(965);
  private readonly taxi = TAXIWAYS.flatMap(t => runs(t.pts, t.width, t.name));
  private readonly roads = ROADS.flatMap(r => runs(r.pts, r.width, r.name));
  /** what's paved, as rectangles: middle, half sides, turn (lines stop at another's) */
  private readonly solid: { u: number; v: number; a: number; b: number; c: number; s: number; name: string; road: boolean }[] = [];

  // ---- shapes --------------------------------------------------------------------------------------
  private cell(u: number, v: number): SurfaceCell {
    const i = Math.floor(u / CELL), j = Math.floor(v / CELL), k = `${i},${j}`;
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, c = { u: (i + 0.5) * CELL, v: (j + 0.5) * CELL, pave: new Sheet(false), paint: new Sheet(true) });
    return c;
  }
  /** a flat shape whose corners go round (any way), in one square */
  private poly(p: readonly P2[], kind: number): void {
    let u = 0, v = 0, area = 0;
    p.forEach(([x, z], i) => { const [a, b] = p[(i + 1) % p.length]!; u += x / p.length; v += z / p.length; area += x * b - a * z; });
    const c = this.cell(u, v), s = kind >= 8 && kind < 12 ? c.paint : c.pave, o = s.pos.length / 2;
    for (const [x, z] of p) { s.pos.push(x, z); s.kind.push(kind); }
    // (up is towards the eye: anticlockwise from above, x east and z south)
    for (let i = 1; i + 1 < p.length; i++) if (area > 0) s.idx.push(o, o + i + 1, o + i); else s.idx.push(o, o + i, o + i + 1);
  }
  /** a rectangle: its middle, its sides, its turn; cut small enough to be let go square by square */
  rect(u: number, v: number, w: number, d: number, kind: number, turn = 0): void {
    const nx = Math.max(1, Math.ceil(w / STEP)), nz = Math.max(1, Math.ceil(d / STEP)), c = Math.cos(turn), s = Math.sin(turn);
    const at = (x: number, z: number): P2 => [u + x * c + z * s, v - x * s + z * c];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x0 = -w / 2 + w * i / nx, x1 = -w / 2 + w * (i + 1) / nx, z0 = -d / 2 + d * j / nz, z1 = -d / 2 + d * (j + 1) / nz;
      this.poly([at(x0, z0), at(x1, z0), at(x1, z1), at(x0, z1)], kind);
    }
  }
  /** a strip along a straight line */
  strip(a: P2, b: P2, w: number, kind: number, past = 0): void {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L > 0.01) this.rect((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, w, L + 2 * past, kind, Math.atan2(b[0] - a[0], b[1] - a[1]));
  }
  /** a band along a bent line */
  band(p: readonly P2[], w: number, kind: number): void {
    const n = p.map((_, i): P2 => { const a = p[Math.max(0, i - 1)]!, b = p[Math.min(p.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l * w / 2, -(b[0] - a[0]) / l * w / 2]; });
    for (let i = 1; i < p.length; i++) { const [a, b] = [p[i - 1]!, p[i]!], [m, q] = [n[i - 1]!, n[i]!]; this.poly([[a[0] + m[0], a[1] + m[1]], [b[0] + q[0], b[1] + q[1]], [b[0] - q[0], b[1] - q[1]], [a[0] - m[0], a[1] - m[1]]], kind); }
  }
  /** dashes along a straight line: `on` m painted, `off` m not, those `skip` says no to left out */
  private dashes(a: P2, b: P2, w: number, kind: number, on: number, off: number, skip?: (u: number, v: number) => boolean): void {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L;
    let from = -1;
    for (let s = 0; s < L; s += on + off) {
      const e = Math.min(L, s + on), m = (s + e) / 2, out = skip?.(a[0] + du * m, a[1] + dv * m) ?? false;
      // (with no gaps between: one long piece, not hundreds)
      if (off === 0) { if (!out && from < 0) from = s; if (from >= 0 && (out || e >= L)) { const to = out ? s : e; this.strip([a[0] + du * from, a[1] + dv * from], [a[0] + du * to, a[1] + dv * to], w, kind); from = -1; } }
      else if (!out) this.strip([a[0] + du * s, a[1] + dv * s], [a[0] + du * e, a[1] + dv * e], w, kind);
    }
  }
  /** on any pavement but `name`'s own? */
  private paved(u: number, v: number, name: string, by: number, roads = true): boolean {
    for (const r of this.solid) { if (r.name === name || !roads && r.road) continue; const du = u - r.u, dv = v - r.v; if (Math.abs(du * r.c - dv * r.s) < r.a + by && Math.abs(du * r.s + dv * r.c) < r.b + by) return true; }
    return false;
  }
  private pave(name: string, road: boolean, u: number, v: number, w: number, d: number, kind: number, turn = 0): void {
    this.rect(u, v, w, d, kind, turn);
    this.mark(name, road, u, v, w, d, turn);
  }
  private mark(name: string, road: boolean, u: number, v: number, w: number, d: number, turn = 0): void { this.solid.push({ u, v, a: w / 2, b: d / 2, c: Math.cos(turn), s: Math.sin(turn), name, road }); }
  private paveSeg(s: Seg, road: boolean, kind: number, past: number): void {
    this.pave(s.name, road, (s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, s.w, Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) + 2 * past, kind, Math.atan2(s.b[0] - s.a[0], s.b[1] - s.a[1]));
  }

  // ---- letters: strokes on a grid 2 wide, 4 high, from the bottom left -------------------------------
  private static readonly GLYPH: Record<string, number[][]> = {
    "0": [[0, 0, 0, 4, 2, 4, 2, 0, 0, 0]], "1": [[0.4, 3.2, 1.1, 4, 1.1, 0]], "2": [[0, 4, 2, 4, 2, 2, 0, 2, 0, 0, 2, 0]], "3": [[0, 4, 2, 4, 2, 0, 0, 0], [0.5, 2, 2, 2]], "4": [[1.5, 0, 1.5, 4, 0, 1.2, 2, 1.2]],
    "5": [[2, 4, 0, 4, 0, 2, 2, 2, 2, 0, 0, 0]], "6": [[2, 4, 0, 4, 0, 0, 2, 0, 2, 2, 0, 2]], "7": [[0, 4, 2, 4, 0.7, 0]], "8": [[0, 0, 0, 4, 2, 4, 2, 0, 0, 0], [0, 2, 2, 2]], "9": [[0, 0, 2, 0, 2, 4, 0, 4, 0, 2, 2, 2]],
    A: [[0, 0, 0, 3, 1, 4, 2, 3, 2, 0], [0, 1.7, 2, 1.7]], C: [[2, 4, 0, 4, 0, 0, 2, 0]], S: [[2, 4, 0, 4, 0, 2, 2, 2, 2, 0, 0, 0]], H: [[0, 0, 0, 4], [2, 0, 2, 4], [0, 2, 2, 2]], N: [[0, 0, 0, 4, 2, 0, 2, 4]], O: [[0, 0, 0, 4, 2, 4, 2, 0, 0, 0]], T: [[0, 4, 2, 4], [1, 4, 1, 0]], P: [[0, 0, 0, 4, 2, 4, 2, 2, 0, 2]], R: [[0, 0, 0, 4, 2, 4, 2, 2, 0, 2], [0.7, 2, 2, 0]], E: [[2, 4, 0, 4, 0, 0, 2, 0], [0, 2, 1.6, 2]], W: [[0, 4, 0.5, 0, 1, 2.6, 1.5, 0, 2, 4]], B: [[0, 0, 0, 4, 1.7, 4, 1.7, 2, 0, 2], [1.7, 2, 2, 2, 2, 0, 0, 0]], "-": [[0.3, 2, 1.7, 2]],
  };
  /** painted words, `h` high, their middle's foot at (u, v), read by somebody looking the way `up` points (rad, 0 towards +v) */
  text(word: string, u: number, v: number, up: number, h: number, kind: number, stroke = h * 0.13): void {
    const fu = Math.sin(up), fv = Math.cos(up), ru = -fv, rv = fu, k = h / 4, pitch = 2 * k + stroke + h * 0.14, n = word.length;
    for (let i = 0; i < n; i++) for (const g of Surface.GLYPH[word[i]!] ?? []) {
      const x0 = (i - (n - 1) / 2) * pitch - k;
      const at = (q: number): P2 => { const x = x0 + g[q]! * k, y = g[q + 1]! * k; return [u + ru * x + fu * y, v + rv * x + fv * y]; };
      for (let q = 0; q + 3 < g.length; q += 2) this.strip(at(q), at(q + 2), stroke, kind, stroke / 2);
    }
  }

  // ---- stains ---------------------------------------------------------------------------------------
  /** a stain over a turned rectangle, thinning out to its edges */
  stain(kind: number, u: number, v: number, w: number, d: number, turn = 0, k = 1): void {
    const { pos, at, kind: ks, idx } = this.stains, o = pos.length / 2, c = Math.cos(turn), s = Math.sin(turn), seed = this.r() * 60;
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { pos.push(u + x * w / 2 * c + z * d / 2 * s, v - x * w / 2 * s + z * d / 2 * c); at.push(x, z, seed); ks.push(kind + Math.min(0.95, k * 0.95)); }
    idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
  }
  /** a stain along a line: across it −1 … 1, along it in metres (fading in and out at its ends) */
  trail(kind: number, p: readonly P2[], w: number, k = 1): void {
    if (p.length < 2) return;
    const { pos, at, kind: ks, idx } = this.stains, seed = this.r() * 60;
    let s = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[Math.max(0, i - 1)]!, b = p[Math.min(p.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nu = (b[1] - a[1]) / l * w / 2, nv = -(b[0] - a[0]) / l * w / 2, o = pos.length / 2;
      if (i) s += Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]);
      const e = kind + (i === 0 || i === p.length - 1 ? 0 : Math.min(0.95, k * 0.95));
      pos.push(p[i]![0] + nu, p[i]![1] + nv, p[i]![0] - nu, p[i]![1] - nv); at.push(-1, s, seed, 1, s, seed); ks.push(e, e);
      if (i) idx.push(o - 2, o, o - 1, o - 1, o, o + 1);
    }
  }

  // ---- all of it --------------------------------------------------------------------------------------
  *build(): Generator<void, void, unknown> {
    yield* this.paving();
    yield* this.painting();
    yield* this.use();
    this.lamps();
  }

  private *paving(): Generator<void, void, unknown> {
    const K = KIND, { u0, u1, v, width, shoulder, blast } = RUN;
    // ---- the runway: concrete where they touch down and turn, asphalt between, its shoulders, the blast pads ----
    this.mark("runway", false, 0, v, u1 - u0, width);
    this.rect(0, v, u1 - u0 + 2 * blast, width + 2 * shoulder, K.shoulder);
    this.rect(0, v, u1 - u0 - 1200, width, K.runway);
    for (const s of [-1, 1]) this.rect(s * 1200, v, 600, width, K.runwayConcrete);
    yield;
    // ---- the taxiways, their shoulders, a fillet in every corner ----
    for (const s of this.taxi) { const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); this.rect((s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, s.w + 2 * TAXI.shoulder, L + s.w + 2 * TAXI.shoulder, K.shoulder, Math.atan2(s.b[0] - s.a[0], s.b[1] - s.a[1])); this.paveSeg(s, false, K.taxi, s.w / 2); }
    yield;
    const all: Seg[] = [...this.taxi, { a: [u0 - 60, v], b: [u1 + 60, v], w: width, name: "runway" }];
    for (const [p, q, su, sv] of corners(all)) {
      const cu = p.at[0] + su * q.w / 2, cv = p.at[1] + sv * p.w / 2;
      for (const [R, kind] of [[26, K.taxi], [18, K.shoulder]] as const) {
        const out = kind === K.shoulder ? TAXI.shoulder : 0, eu = cu + su * out, ev = cv + sv * out, n = 8;
        const arc = Array.from({ length: n + 1 }, (_, i): P2 => { const t = i / n * PI / 2; return [eu + su * R * (1 - Math.sin(t)), ev + sv * R * (1 - Math.cos(t))]; });
        for (let i = 0; i < n; i++) this.poly([[eu, ev], arc[i]!, arc[i + 1]!], kind);
      }
    }
    yield;
    // ---- the aprons, the pads before the shelters and through them, the hangars' floors ----
    for (const { name, box: [a, b, c, d] } of APRONS) { this.rect((a + c) / 2, (b + d) / 2, c - a + 12, d - b + 12, K.shoulder); this.pave(`apron ${name}`, false, (a + c) / 2, (b + d) / 2, c - a, d - b, K.apron); }
    for (const s of SHELTERS) {
      const fu = Math.sin(s.turn), fv = Math.cos(s.turn), out = Math.abs((-150 - s.v) / fv) - 6, L = out + SHELTER.long, m = (out - SHELTER.long) / 2;
      this.rect(s.u + fu * out / 2, s.v + fv * out / 2, SHELTER.clear + 9, out + 4, K.shoulder, s.turn);
      this.pave(`pad ${s.name}`, false, s.u + fu * m, s.v + fv * m, SHELTER.clear, L, K.apron, s.turn);
    }
    for (const h of HANGARS) this.pave(`hangar ${h.name}`, false, h.u, h.v + h.d / 2 - 1.5, h.w - 2, h.d, K.apron);
    // (the shades' slab runs on back to the roadway behind)
    yield;
    // ---- the roads, their pavements, the yards ----
    for (const s of this.roads) this.paveSeg(s, true, K.road, s.w / 2 * (s.name === "avenue" ? 0 : 1));
    for (const r of ROADS) if (r.town) for (const s of runs(r.pts, r.width, r.name)) {
      const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), du = (s.b[0] - s.a[0]) / L, dv = (s.b[1] - s.a[1]) / L;
      for (const sd of [-1, 1]) { const o = sd * (s.w / 2 + 1.25), nu = dv * o, nv = -du * o; this.dashes([s.a[0] + nu, s.a[1] + nv], [s.b[0] + nu, s.b[1] + nv], 2.1, K.paving, 4, 0, (u, w) => this.paved(u, w, s.name, 1.4) || w > GATE.v - 40); }
    }
    yield;
    const yard: Record<string, [number, number, number]> = { tower: [K.apron, 0, 0], fuel: [K.apron, 6, 6], motorpool: [K.apron, 10, 14], stores: [K.apron, 14, 24], racks: [K.apron, 6, 6], rifles: [K.gravel, 0, 0], carpark: [K.road, 6, 8], power: [K.gravel, 0, 0], workshops: [K.apron, 8, 14], engines: [K.apron, 10, 16], fire: [K.apron, 6, 10], parade: [K.paving, 8, 8], pitch: [K.turf, 0, 0], igloo: [K.apron, 4, 0], barracks: [K.paving, 6, 7], watertower: [K.gravel, 0, 0], mosque: [K.paving, 12, 14] };
    for (const p of PLOTS) { const y = yard[p.id.replace(/\d+$/, "")] ?? yard[p.what] ?? [K.paving, 7, 8]; this.rect(p.u, p.v, p.w + y[1], p.d + y[2], y[0], p.turn); }
    for (const b of BATTERY) this.rect(b.u, b.v, 44, 44, K.gravel, b.turn);
    // (short ways from the roads to what stands off them)
    const way = (a: P2, b: P2, w: number, kind: number = K.road): void => this.strip(a, b, w, kind);
    way([-700, 502], [-700, 452], 14, K.paving); way([-1010, 1060], [-900, 1060], 8); way([-1010, 1140], [-900, 1140], 8);
    for (const p of PLOTS) {
      if (p.what === "igloo") way([p.u, p.v + Math.cos(p.turn) * 17], [p.u, 840 - Math.cos(p.turn) * 26], 12, K.apron);
      else if (p.what === "barracks") way([p.u - 22, p.v + Math.cos(p.turn) * 8], [p.u - 22, 790], 3, K.paving);
    }
    // (the barracks give on to a walk between their two rows)
    way([-1557, 790], [-1243, 790], 4, K.paving); way([-1237, 790], [-985, 790], 4, K.paving);
    way([1130, 150], [1243, 150], 6); way([1130, 840], [1330, 840], 9, K.apron); way([1000, -150], [1000, -36], 9, K.apron); way([1070, -150], [1070, -36], 9, K.apron);
    way([315, -240], [315, -305], 26, K.apron); way([420, 420], [420, 440], 12, K.apron);
    // (the way out to each battery off the road round the edge)
    for (const b of BATTERY) { const v1 = b.what === "radar" ? 1200 : Math.abs(b.u) > 1700 ? b.v : b.v > 0 ? 1200 : -1200, u1b = Math.abs(b.u) > 1700 ? Math.sign(b.u) * 1950 : b.u; way([b.u, b.v], [u1b, v1], 6, K.gravel); }
    yield;
  }

  private *painting(): Generator<void, void, unknown> {
    const K = KIND, { u0, u1, v, width } = RUN, W = K.white, Y = K.yellow;
    // ---- the runway ----
    for (const sd of [-1, 1]) this.dashes([u0, v + sd * (width / 2 - 0.9)], [u1, v + sd * (width / 2 - 0.9)], 0.9, W, 30, 0);
    this.dashes([u0 + 90, v], [u1 - 90, v], 0.9, W, 30, 20);
    for (const [end, sd, name] of [[u0, 1, "32"], [u1, -1, "14"]] as const) {
      const at = (s: number, c: number): P2 => [end + sd * s, v + c], up = sd > 0 ? PI / 2 : -PI / 2;
      this.strip(at(0.9, -width / 2), at(0.9, width / 2), 1.8, W);
      for (let i = 0; i < 6; i++) for (const q of [-1, 1]) this.strip(at(6, q * (3.2 + i * 3.4)), at(36, q * (3.2 + i * 3.4)), 1.8, W);
      this.text(name, ...at(48, 0), up, 14, W, 1.5);
      for (const q of [-1, 1]) this.strip(at(400, q * 10), at(460, q * 10), 9, W);
      for (const [s, n] of [[150, 3], [300, 2], [600, 2], [750, 1], [900, 1]] as const) for (const q of [-1, 1]) for (let i = 0; i < n; i++) this.strip(at(s, q * (10.2 + i * 3.3)), at(s + 22.5, q * (10.2 + i * 3.3)), 1.8, W);
      // (the blast pad's yellow chevrons)
      for (let s = 12; s < 90; s += 26) for (const q of [-1, 1]) this.strip(at(-s, 0), at(-s - 22, q * 22), 1.2, Y);
    }
    yield;
    // ---- the taxiways: the line down the middle, round every corner; double lines at the edges; the holding lines ----
    for (const s of this.taxi) {
      this.strip(s.a, s.b, 0.3, Y, 0);
      const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), du = (s.b[0] - s.a[0]) / L, dv = (s.b[1] - s.a[1]) / L;
      for (const sd of [-1, 1]) for (const e of [0.35, 0.85]) { const o = sd * (s.w / 2 - e); this.dashes([s.a[0] + dv * o, s.a[1] - du * o], [s.b[0] + dv * o, s.b[1] - du * o], 0.16, Y, 5, 0, (a, b) => this.paved(a, b, s.name, 26, false) || this.taxi.some(t => t !== s && toSeg(a, b, t) < t.w / 2 + 26)); }
    }
    for (const [p, , su, sv] of corners([...this.taxi, { a: [u0 - 60, v], b: [u1 + 60, v], w: width, name: "runway" }])) {
      const R = 42, n = 14; this.band(Array.from({ length: n + 1 }, (_, i): P2 => { const t = i / n * PI / 2; return [p.at[0] + su * R * (1 - Math.sin(t)), p.at[1] + sv * R * (1 - Math.cos(t))]; }), 0.3, Y);
    }
    yield;
    for (const t of TAXIWAYS) if (/^A\d$/.test(t.name)) {
      const u = t.pts[0]![0], h = v + HOLD, w = t.width / 2;
      for (const o of [0, 0.6]) this.strip([u - w, h + o], [u + w, h + o], 0.3, Y);
      for (const o of [1.2, 1.8]) this.dashes([u - w, h - o], [u + w, h - o], 0.3, Y, 0.9, 0.9);
      this.text("32-14", u - 6.5, h + 6, PI, 2.2, W, 0.28); this.text(t.name, u + 6.5, h + 6, PI, 2.2, Y, 0.28);
    }
    // ---- the stands ----
    for (const s of STANDS_AT) {
      const fu = Math.sin(s.turn), fv = Math.cos(s.turn), at = (f: number, r: number): P2 => [s.u + fu * f - fv * r, s.v + fv * f + fu * r], big = s.size === "heavy";
      if (s.shade || big) {
        const back = big ? 90 : 55, out = big ? 178 : 55;
        this.strip(at(-back, 0), at(out, 0), 0.25, Y);
        // (where the wheels stop, the box round it, its name to read as he turns in)
        const nose = big ? 17 : 5.4; for (const f of [nose, nose + 1]) this.strip(at(f, -1.6), at(f, 1.6), 0.3, Y);
        const hw = big ? 36 : 10.6, hl = big ? 32 : 13.5;
        for (const q of [-1, 1]) this.strip(at(-hl, q * hw), at(hl, q * hw), 0.2, K.red);
        this.text(s.name, ...at(big ? 42 : 21, big ? -5 : -3.4), s.turn + PI, big ? 5 : 2.6, Y); this.text(s.name, ...at(big ? -46 : -22, big ? 5 : 3.4), s.turn, big ? 5 : 2.6, Y);
      } else if (s.name[0] === "S") {
        const far = Math.abs((-150 - s.v) / fv);
        this.strip(at(-9, 0), at(far, 0), 0.25, Y); this.strip(at(4.6, -1.4), at(4.6, 1.4), 0.3, Y);
        this.text(s.name, ...at(27, 0), s.turn + PI, 3.2, W);
        for (const q of [-1, 1]) this.strip(at(19.6, q * 9.6), at(far - 12, q * 9.6), 0.15, W);
      } else { this.strip(at(-10, 0), at(34, 0), 0.25, Y); this.strip(at(5, -1.4), at(5, 1.4), 0.3, Y); }
    }
    // (the road for the trucks across the fighters' apron, and red round the heavies')
    this.dashes([-338, -302], [-340, -266], 0.15, W, 3, 1.5);
    yield;
    // ---- the roads ----
    for (const s of this.roads) {
      const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), du = (s.b[0] - s.a[0]) / L, dv = (s.b[1] - s.a[1]) / L, off = (u: number, w: number) => this.paved(u, w, s.name, 1.5);
      if (s.w >= 6.5) this.dashes(s.a, s.b, 0.12, W, 3, 6, off);
      for (const sd of [-1, 1]) { const o = sd * (s.w / 2 - 0.3); this.dashes([s.a[0] + dv * o, s.a[1] - du * o], [s.b[0] + dv * o, s.b[1] - du * o], 0.12, W, 2, 0, off); }
      yield;
    }
    // ---- the car park's bays, the parade ground's lines, the pitch's ----
    const cp = PLOTS.find(p => p.id === "carpark")!;
    for (const row of [-36, -6, 6, 36]) for (let i = 0; i <= 48; i++) this.strip([cp.u - 72 + i * 3, cp.v + row - 2.6], [cp.u - 72 + i * 3, cp.v + row + 2.6], 0.12, W);
    const pg = PLOTS.find(p => p.id === "parade")!;
    for (let i = -7; i <= 7; i++) this.strip([pg.u + i * 10, pg.v - 40], [pg.u + i * 10, pg.v + 24], 0.1, W);
    for (const d of [-40, 24]) this.strip([pg.u - 76, pg.v + d], [pg.u + 76, pg.v + d], 0.25, W);
    const p = PLOTS.find(q => q.id === "pitch")!, a = p.w / 2 - 5, b = p.d / 2 - 4, box = (x0: number, z0: number, x1: number, z1: number): void => { for (const [m, n] of [[[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [x0, z1]], [[x0, z1], [x0, z0]]] as [P2, P2][]) this.strip([p.u + m[0], p.v + m[1]], [p.u + n[0], p.v + n[1]], 0.12, W, 0.06); };
    box(-a, -b, a, b); this.strip([p.u, p.v - b], [p.u, p.v + b], 0.12, W); box(-a, -16.5, -a + 14, 16.5); box(a - 14, -16.5, a, 16.5); box(-a, -7, -a + 5, 7); box(a - 5, -7, a, 7);
    this.band(Array.from({ length: 33 }, (_, i): P2 => [p.u + Math.sin(i / 16 * PI) * 8.5, p.v + Math.cos(i / 16 * PI) * 8.5]), 0.12, W);
    // (loading bays before the weapons stores, hatched)
    for (const q of PLOTS) if (q.what === "igloo") for (let i = -4; i <= 4; i++) { const w = q.v + Math.cos(q.turn) * 21; this.strip([q.u + i * 1.2 - 0.8, w - 1.4], [q.u + i * 1.2 + 0.8, w + 1.4], 0.16, Y); }
    yield;
  }

  private *use(): Generator<void, void, unknown> {
    const r = this.r, S = STAIN, { u0, u1, v } = RUN;
    for (const s of STANDS_AT) {
      const fu = Math.sin(s.turn), fv = Math.cos(s.turn), at = (f: number, q: number): P2 => [s.u + fu * f - fv * q, s.v + fv * f + fu * q], big = s.size === "heavy", k = big ? 3 : 1;
      for (let i = 0; i < (big ? 14 : 8); i++) { const z = 0.4 + r() * r() * (big ? 3 : 2); this.stain(S.oil, ...at((r() - 0.62) * 11 * k, (r() - 0.5) * 5 * k), z, z * (0.7 + r() * 0.8), r() * 6, 0.4 + r() * 0.6); }
      if (s.shade || s.open) this.stain(S.soot, ...at(s.shade ? -17 : -14, 0), 7, 15, s.turn, 0.7);
      if (big) for (const q of [-22, -12, 12, 22]) this.stain(S.soot, ...at(-26, q), 6, 26, s.turn, 0.45);
      // (the tracks the main wheels leave on their way out)
      const out = planOut(s, "32").slice(0, big ? 34 : 24), half = big ? 5 : 1.35;
      const by = (o: number): P2[] => out.map((p, i) => { const a = out[Math.max(0, i - 1)]!, b = out[Math.min(out.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] + (b[1] - a[1]) / l * o, p[1] - (b[0] - a[0]) / l * o]; });
      for (const o of [-half, half]) this.trail(S.tyre, by(o + (r() - 0.5) * 0.3), big ? 1.1 : 0.42, 0.55);
      yield;
    }
    // ---- rubber where they turn off the runway, a long smear or two either side of its middle ----
    for (let i = 0; i < 90; i++) { const e = r() < 0.6, s = 130 + r() * 620, L = 25 + r() * 90, c = (r() < 0.5 ? -1 : 1) * (1 + r() * 4.4), a = e ? u0 + s : u1 - s, d = e ? 1 : -1; this.trail(S.tyre, [[a, v + c], [a + d * L * 0.4, v + c + (r() - 0.5) * 0.3], [a + d * L, v + c + (r() - 0.5) * 0.6]], 0.35 + r() * 0.3, 0.5 + r() * 0.5); }
    yield;
    // ---- sand blown over the edges: tongues of it lying across the shoulders and the roads, on the side the shamal comes from most ----
    const drift = (a: P2, b: P2, half: number, every: number, big: number): void => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L;
      for (let s = r() * every; s < L; s += every * (0.5 + r())) for (const sd of [-1, 1]) {
        if (r() < 0.35) continue;
        const o = sd * (half + (r() - 0.35) * big * 0.35), w = big * (0.5 + r()), l = big * (1.6 + 3 * r());
        this.stain(S.sand, a[0] + du * s + dv * o, a[1] + dv * s - du * o, w, l, Math.atan2(du, dv) + (r() - 0.5) * 0.5, 0.6 + 0.4 * r());
      }
    };
    drift([u0 - 90, v], [u1 + 90, v], RUN.width / 2 + RUN.shoulder, 34, 7);
    for (const s of this.taxi) drift(s.a, s.b, s.w / 2 + TAXI.shoulder, 34, 7);
    yield;
    for (const s of this.roads) drift(s.a, s.b, s.w / 2, s.w < 6.4 ? 16 : 26, s.w < 6.4 ? 4.4 : 3);
    for (const b of BATTERY) for (let i = 0; i < 6; i++) { const a = r() * 6.28; this.stain(S.sand, b.u + Math.sin(a) * 21, b.v + Math.cos(a) * 21, 6, 12, a, 0.8); }
    yield;
    // ---- tar in the cracks, squares dug up and laid again ----
    const crack = (u: number, w: number, a: number, L: number): void => { const p: P2[] = [[u, w]]; for (let s = 0; s < L; s += 3) { a += (r() - 0.5) * 0.7; const q = p[p.length - 1]!; p.push([q[0] + Math.sin(a) * 3, q[1] + Math.cos(a) * 3]); } this.trail(S.tar, p, 0.14, 0.9); };
    for (const s of [...this.taxi, ...this.roads]) {
      const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), du = (s.b[0] - s.a[0]) / L, dv = (s.b[1] - s.a[1]) / L;
      for (let q = r() * 60; q < L; q += 25 + r() * 70) { const o = (r() - 0.5) * s.w * 0.7, u = s.a[0] + du * q + dv * o, w = s.a[1] + dv * q - du * o; if (r() < 0.75) crack(u, w, Math.atan2(du, dv) + (r() < 0.4 ? PI / 2 : 0), s.w > 15 ? 18 : 6); else this.stain(S.patch, u, w, 1.2 + r() * 2.4, 1.6 + r() * 4, Math.atan2(du, dv), 0.8); }
    }
    for (let i = 0; i < 70; i++) crack((r() - 0.5) * 1700, v + (r() - 0.5) * 40, r() < 0.7 ? PI / 2 : 0, 24);
    // (the motor pool and the car park drip too)
    for (const id of ["motorpool", "carpark", "fire", "stores", "fuel", "engines"]) { const p = PLOTS.find(q => q.id === id)!; for (let i = 0; i < 26; i++) { const z = 0.4 + r() * 1.3; this.stain(S.oil, p.u + (r() - 0.5) * p.w, p.v + (r() - 0.5) * p.d, z, z * (0.7 + 0.6 * r()), r() * 6, 0.3 + 0.5 * r()); } }
    yield;
  }

  private lamps(): void {
    const { u0, u1, v, width } = RUN, L = this.lights, WARM = [1, 0.86, 0.6] as const, WHITE = [1, 0.95, 0.85] as const, BLUE = [0.12, 0.3, 1] as const;
    for (const [end, sd] of [[u0, 1], [u1, -1]] as const) {
      // (the plan's direction somebody coming in is seen from: turned into the world by whoever draws them)
      for (let c = -width / 2; c <= width / 2 + 0.1; c += 2.5) L.push({ u: end - sd * 1.5, v: v + c, y: 0.3, col: [0.1, 1, 0.35], aim: [-sd, 0, 0], day: true });
      for (let s = 30; s <= 420; s += 30) for (const o of s === 300 ? [-13.5, -11.5, -9.5, -7.5, -4, -2, 0, 2, 4, 7.5, 9.5, 11.5, 13.5] : [-2, -1, 0, 1, 2]) L.push({ u: end - sd * s, v: v + o, y: s > 90 ? 0.9 : 0.25, col: WHITE, day: true });
      for (let i = 0; i < 4; i++) L.push({ u: end + sd * 330, v: v - sd * (width / 2 + 15 + i * 9), y: 0.7, col: [1, 1, 1], aim: [3 - i, 1, sd > 0 ? -PI / 2 : PI / 2], day: true });
    }
    for (let u = u0; u <= u1; u += 60) for (const s of [-1, 1]) L.push({ u, v: v + s * (width / 2 + 3), y: 0.4, col: Math.min(u - u0, u1 - u) < 600 ? [1, 0.72, 0.3] : WARM });
    for (const s of this.taxi) {
      const n = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), du = (s.b[0] - s.a[0]) / n, dv = (s.b[1] - s.a[1]) / n;
      for (let q = 0; q <= n; q += 30) for (const sd of [-1, 1]) { const o = sd * (s.w / 2 + 2), a = s.a[0] + du * q + dv * o, b = s.a[1] + dv * q - du * o; if (!this.paved(a, b, "", 1)) L.push({ u: a, v: b, y: 0.4, col: BLUE }); }
    }
  }
}

const toSeg = (u: number, v: number, s: Seg): number => { const x = s.b[0] - s.a[0], z = s.b[1] - s.a[1], t = Math.min(1, Math.max(0, ((u - s.a[0]) * x + (v - s.a[1]) * z) / (x * x + z * z || 1))); return Math.hypot(u - s.a[0] - x * t, v - s.a[1] - z * t); };
/** where a line along u and one along v meet, and each corner between them there's pavement both sides of: [the one along u, the one along v, which way along u, which way along v] */
function* corners(all: readonly Seg[]): Generator<[Seg & { at: P2 }, Seg, number, number]> {
  for (const p of all) for (const q of all) {
    if (Math.abs(p.a[1] - p.b[1]) > 0.1 || Math.abs(q.a[0] - q.b[0]) > 0.1) continue;
    const u = q.a[0], v = p.a[1], pu = [Math.min(p.a[0], p.b[0]), Math.max(p.a[0], p.b[0])], qv = [Math.min(q.a[1], q.b[1]), Math.max(q.a[1], q.b[1])];
    if (u < pu[0]! - 0.1 || u > pu[1]! + 0.1 || v < qv[0]! - 0.1 || v > qv[1]! + 0.1) continue;
    for (const su of [-1, 1]) for (const sv of [-1, 1]) if ((su > 0 ? pu[1]! - u : u - pu[0]!) > 44 && (sv > 0 ? qv[1]! - v : v - qv[0]!) > 44) yield [{ ...p, at: [u, v] }, q, su, sv];
  }
}
/** how far over the ground a corner's drawn among the others, 0 … 1 (its depth's nudge) */
export const layerOf = (kind: number): number => LAYER[kind] ?? 0;
