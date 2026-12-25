/**
 * What's solid to someone on foot, as a map: how far every spot is from the nearest wall, parked car,
 * lamp post or tree trunk, in squares of 25 cm, kept in chunks of 32 m made when first asked for.
 * It's drawn from the very boxes the physics is given (see `tap`), so what stops you stops the people,
 * and asking it costs next to nothing: the walks, the ways people plan and every step they take are
 * checked against it many times a second.
 *
 * Only what's at the height of a body counts: a kerb, a slab's edge or a step (up to 45 cm) is walked
 * over, a roof or a bridge (from 1.9 m up) under.
 */

export type P2 = [number, number];

/** squares this size, this many to a chunk's side */
const CELL = 0.25, N = 128, SIDE = CELL * N;
/** distances are known up to this far, and kept in this unit, m */
export const REACH = 1;
const UNIT = 1 / 200, FAR = REACH / UNIT;
/** walked over below this, under from this up, m over the ground */
const STEP_UP = 0.45, HEAD = 1.9;
/** numbers a box takes: x, z, half sizes, cos and sin of its turn, bottom and top; and a triangle (a roof's: x, z three times, height) */
const B = 8, T = 7;

const key = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);

/** a box as the physics takes it */
export interface BoxLike { size: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; yaw: number }

/** some solids put in together, and taken out together */
export interface Solids {
  readonly boxes: Float32Array;
  readonly tris: Float32Array;
  /** which of them touch each chunk (a triangle's number is −1 − k) */
  readonly by: Map<number, number[]>;
}

/** what a physics world does that adds or takes away something solid */
export interface PhysicsAdds {
  addHeightField(...a: never[]): unknown;
  addMesh(tris: ArrayLike<number>, o?: { friction?: number; quick?: boolean }): unknown;
  addBoxes(boxes: BoxLike[], o?: { friction?: number }): unknown;
  addBox?(...a: never[]): unknown;
  remove(body: never): void;
}

export class FootMap {
  private readonly chunks = new Map<number, Uint8Array>();
  private readonly at = new Map<number, Set<Solids>>();
  private lastKey = NaN;
  private last: Uint8Array | null = null;
  /** told of each stretch of ground whose solids changed: x0, z0, x1, z1 */
  onChange: ((x0: number, z0: number, x1: number, z1: number) => void) | null = null;
  readonly stats = { chunks: 0, built: 0, ms: 0, maxMs: 0 };

  /** `floor`: the top of the open ground at a point */
  constructor(private readonly floor: (x: number, z: number) => number) {}

  // ---- what's solid --------------------------------------------------------------------------------

  /** Put some boxes in (and a mesh's triangles, x y z three times each: a building's walls and roof). */
  add(boxes: ArrayLike<BoxLike>, mesh: ArrayLike<number> = []): Solids {
    const b = new Float32Array(boxes.length * B);
    for (let i = 0; i < boxes.length; i++) {
      const q = boxes[i]!, o = i * B;
      b[o] = q.pos.x; b[o + 1] = q.pos.z; b[o + 2] = q.size.x / 2; b[o + 3] = q.size.z / 2;
      b[o + 4] = Math.cos(q.yaw); b[o + 5] = Math.sin(q.yaw); b[o + 6] = q.pos.y - q.size.y / 2; b[o + 7] = q.pos.y + q.size.y / 2;
    }
    return this.put(b, mesh);
  }

  /** Something thin and upright (a lamp post, a sign, a trunk): (x, z), its radius, how high. */
  posts(list: Iterable<{ x: number; z: number; y: number; r?: number; h?: number }>): Solids {
    const b: number[] = [];
    for (const p of list) { const r = p.r ?? 0.12; b.push(p.x, p.z, r, r, 1, 0, p.y - 0.5, p.y + (p.h ?? 3)); }
    return this.put(new Float32Array(b), []);
  }

  private put(walls: Float32Array, mesh: ArrayLike<number>): Solids {
    // (a mesh: its upright faces are thin walls, seen from above a line; its level ones a roof)
    const thin: number[] = [], tris: number[] = [];
    for (let i = 0; i + 8 < mesh.length; i += 9) {
      const ax = mesh[i]!, ay = mesh[i + 1]!, az = mesh[i + 2]!, bx = mesh[i + 3]!, by = mesh[i + 4]!, bz = mesh[i + 5]!, cx = mesh[i + 6]!, cy = mesh[i + 7]!, cz = mesh[i + 8]!;
      const area = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2;
      if (area > 0.02) { tris.push(ax, az, bx, bz, cx, cz, (ay + by + cy) / 3); continue; }
      // (its longest side, seen from above)
      let px = ax, pz = az, qx = bx, qz = bz, l = Math.hypot(bx - ax, bz - az);
      if (Math.hypot(cx - bx, cz - bz) > l) { l = Math.hypot(cx - bx, cz - bz); px = bx; pz = bz; qx = cx; qz = cz; }
      if (Math.hypot(ax - cx, az - cz) > l) { l = Math.hypot(ax - cx, az - cz); px = cx; pz = cz; qx = ax; qz = az; }
      if (l > 0.05) thin.push((px + qx) / 2, (pz + qz) / 2, l / 2, 0.05, (qx - px) / l, -(qz - pz) / l, Math.min(ay, by, cy), Math.max(ay, by, cy));
    }
    let b = walls;
    if (thin.length) { b = new Float32Array(walls.length + thin.length); b.set(walls); b.set(thin, walls.length); }
    const s: Solids = { boxes: b, tris: new Float32Array(tris), by: new Map() };
    const file = (k: number, x0: number, z0: number, x1: number, z1: number) => {
      for (let cx = Math.floor((x0 - REACH) / SIDE); cx <= Math.floor((x1 + REACH) / SIDE); cx++) for (let cz = Math.floor((z0 - REACH) / SIDE); cz <= Math.floor((z1 + REACH) / SIDE); cz++) {
        const c = key(cx, cz), l = s.by.get(c);
        if (l) l.push(k); else s.by.set(c, [k]);
      }
    };
    for (let i = 0; i < b.length; i += B) {
      const c = Math.abs(b[i + 4]!), n = Math.abs(b[i + 5]!), ex = b[i + 2]! * c + b[i + 3]! * n, ez = b[i + 2]! * n + b[i + 3]! * c;
      file(i / B, b[i]! - ex, b[i + 1]! - ez, b[i]! + ex, b[i + 1]! + ez);
    }
    const t = s.tris;
    for (let i = 0; i < t.length; i += T) file(-1 - i / T, Math.min(t[i]!, t[i + 2]!, t[i + 4]!), Math.min(t[i + 1]!, t[i + 3]!, t[i + 5]!), Math.max(t[i]!, t[i + 2]!, t[i + 4]!), Math.max(t[i + 1]!, t[i + 3]!, t[i + 5]!));
    for (const c of s.by.keys()) (this.at.get(c) ?? this.at.set(c, new Set()).get(c)!).add(s);
    this.touch(s);
    return s;
  }

  /** Take some solids out again. */
  remove(s: Solids): void {
    for (const c of s.by.keys()) { const set = this.at.get(c); if (set?.delete(s) && !set.size) this.at.delete(c); }
    this.touch(s);
  }

  /** its chunks are drawn again when next asked for */
  private touch(s: Solids): void {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const c of s.by.keys()) {
      if (this.chunks.delete(c)) this.stats.chunks--;
      const cx = Math.floor(c / 65536) - 32768, cz = c % 65536 - 32768;
      x0 = Math.min(x0, cx * SIDE); z0 = Math.min(z0, cz * SIDE); x1 = Math.max(x1, (cx + 1) * SIDE); z1 = Math.max(z1, (cz + 1) * SIDE);
    }
    this.lastKey = NaN;
    if (x1 > x0) this.onChange?.(x0, z0, x1, z1);
  }

  /**
   * A physics world that tells this map of every solid it's given (`addBox`, `addBoxes`, `addMesh`) and of each
   * one taken away: hand it to whatever builds the world in place of the physics itself. (A bridge's
   * deck is ground, not a wall: its level triangles are at the floor's own height, and let be.)
   * `quiet` is the physics itself, and `swap` has bodies it made stand for others that go: the map keeps what it had
   * (a building opened to be walked into: ../../world/real/interiors).
   */
  tap<W extends PhysicsAdds>(world: W): W {
    const mine = new Map<unknown, Solids>(), more = new Map<unknown, Solids[]>();
    return {
      addHeightField: (...a: never[]) => world.addHeightField(...a),
      addBox: (size: BoxLike["size"], pos: BoxLike["pos"], o?: { rotation?: { x: number; y: number; z: number; w: number } }) => {
        const b = world.addBox!(size as never, pos as never, o as never), q = o?.rotation;
        mine.set(b, this.add([{ size, pos, yaw: q ? 2 * Math.atan2(q.y, q.w) : 0 }]));
        return b;
      },
      addBoxes: (l: BoxLike[], o?: { friction?: number }) => { const b = world.addBoxes(l, o); mine.set(b, this.add(l)); return b; },
      // (kerbs and pavements: ground, a step up, nothing in the way)
      addGround: (m: ArrayLike<number>, o?: { friction?: number; quick?: boolean }) => world.addMesh(m, o),
      addMesh: (m: ArrayLike<number>, o?: { friction?: number; quick?: boolean }) => { const b = world.addMesh(m, o); mine.set(b, this.add([], m)); return b; },
      remove: (b: never) => { const s = mine.get(b); if (s) { mine.delete(b); this.remove(s); } for (const q of more.get(b) ?? []) this.remove(q); more.delete(b); world.remove(b); },
      quiet: world,
      swap: (from: never[], to: never[]) => {
        const had: Solids[] = [];
        for (const b of from) { const s = mine.get(b); if (s) { mine.delete(b); had.push(s); } had.push(...more.get(b) ?? []); more.delete(b); world.remove(b); }
        if (to.length) more.set(to[0], had); else for (const s of had) this.remove(s);
      },
    } as unknown as W;
  }

  // ---- asking ----------------------------------------------------------------------------------------

  private chunk(cx: number, cz: number): Uint8Array {
    const k = key(cx, cz);
    if (k === this.lastKey) return this.last!;
    let c = this.chunks.get(k);
    if (!c) { c = this.draw(cx, cz, k); this.chunks.set(k, c); this.stats.chunks++; }
    this.lastKey = k;
    this.last = c;
    return c;
  }

  /** How far (x, z) is from the nearest solid, up to `REACH` m (0: in one). */
  gap(x: number, z: number): number {
    const cx = Math.floor(x / SIDE), cz = Math.floor(z / SIDE), c = this.chunk(cx, cz);
    // (between the four squares' middles; at a chunk's edge its own nearest)
    let u = (x - cx * SIDE) / CELL - 0.5, v = (z - cz * SIDE) / CELL - 0.5;
    u = u < 0 ? 0 : u > N - 1.001 ? N - 1.001 : u;
    v = v < 0 ? 0 : v > N - 1.001 ? N - 1.001 : v;
    const i = u | 0, j = v | 0, fu = u - i, fv = v - j, o = j * N + i;
    const a = c[o]! + (c[o + 1]! - c[o]!) * fu, b = c[o + N]! + (c[o + N + 1]! - c[o + N]!) * fu;
    return (a + (b - a) * fv) * UNIT;
  }

  /** Can someone of radius `r` walk straight from a to b? */
  way(ax: number, az: number, bx: number, bz: number, r = 0.27): boolean {
    const l = Math.hypot(bx - ax, bz - az);
    // (from nowhere, or to nowhere, there's no way: looked for, it was never found and never given up)
    if (!Number.isFinite(l)) return false;
    for (let d = 0; ;) {
      const t = l > 0 ? d / l : 0, g = this.gap(ax + (bx - ax) * t, az + (bz - az) * t);
      if (g < r) return false;
      if (d >= l) return true;
      // (nothing nearer than g: on by what's sure to be clear)
      d = Math.min(l, d + Math.max(0.12, g - r));
    }
  }

  /** Draw a chunk within `r` of (x, z) that hasn't been yet, the nearest first; false if there's none left. */
  warm(x: number, z: number, r: number): boolean {
    const cx = Math.floor(x / SIDE), cz = Math.floor(z / SIDE), n = Math.ceil(r / SIDE);
    for (let ring = 0; ring <= n; ring++) for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== ring || this.chunks.has(key(cx + i, cz + j))) continue;
      this.chunk(cx + i, cz + j);
      return true;
    }
    return false;
  }

  /** Forget the chunks further than `r` from (x, z) (they're drawn again if asked for). */
  trim(x: number, z: number, r: number): void {
    for (const k of this.chunks.keys()) {
      const cx = Math.floor(k / 65536) - 32768, cz = k % 65536 - 32768;
      if (Math.abs((cx + 0.5) * SIDE - x) > r + SIDE || Math.abs((cz + 0.5) * SIDE - z) > r + SIDE) { this.chunks.delete(k); this.stats.chunks--; }
    }
    this.lastKey = NaN;
  }

  private draw(cx: number, cz: number, k: number): Uint8Array {
    const t0 = performance.now(), out = new Uint8Array(N * N).fill(FAR), set = this.at.get(k), x0 = cx * SIDE, z0 = cz * SIDE;
    if (set) for (const s of set) for (const q of s.by.get(k)!) if (q >= 0) this.box(out, x0, z0, s.boxes, q * B); else this.roof(out, x0, z0, s.tris, (-1 - q) * T);
    const ms = performance.now() - t0, st = this.stats;
    st.built++; st.ms += ms; st.maxMs = Math.max(st.maxMs, ms);
    return out;
  }

  private box(out: Uint8Array, x0: number, z0: number, b: Float32Array, o: number): void {
    const x = b[o]!, z = b[o + 1]!, hx = b[o + 2]!, hz = b[o + 3]!, c = b[o + 4]!, s = b[o + 5]!;
    const y = this.floor(x, z);
    if (b[o + 7]! <= y + STEP_UP || b[o + 6]! >= y + HEAD) return;
    const ex = hx * Math.abs(c) + hz * Math.abs(s) + REACH, ez = hx * Math.abs(s) + hz * Math.abs(c) + REACH;
    const i0 = Math.max(0, Math.floor((x - ex - x0) / CELL)), i1 = Math.min(N - 1, Math.floor((x + ex - x0) / CELL));
    const j0 = Math.max(0, Math.floor((z - ez - z0) / CELL)), j1 = Math.min(N - 1, Math.floor((z + ez - z0) / CELL));
    for (let j = j0; j <= j1; j++) {
      const dz = z0 + (j + 0.5) * CELL - z;
      let dx = x0 + (i0 + 0.5) * CELL - x;
      for (let i = i0; i <= i1; i++, dx += CELL) {
        // (the box's own frame: its x along (c, −s) on the ground)
        const u = Math.abs(dx * c - dz * s) - hx, v = Math.abs(dx * s + dz * c) - hz;
        const d = u <= 0 ? (v <= 0 ? 0 : v) : v <= 0 ? u : u < REACH && v < REACH ? Math.sqrt(u * u + v * v) : REACH;
        const q = (d / UNIT) | 0, at = j * N + i;
        if (q < out[at]!) out[at] = q;
      }
    }
  }

  /** (under a building's roof is inside it) */
  private roof(out: Uint8Array, x0: number, z0: number, t: Float32Array, o: number): void {
    const ax = t[o]!, az = t[o + 1]!, bx = t[o + 2]!, bz = t[o + 3]!, cx = t[o + 4]!, cz = t[o + 5]!;
    if (t[o + 6]! <= this.floor((ax + bx + cx) / 3, (az + bz + cz) / 3) + STEP_UP) return;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / CELL)), i1 = Math.min(N - 1, Math.floor((Math.max(ax, bx, cx) - x0) / CELL));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / CELL)), j1 = Math.min(N - 1, Math.floor((Math.max(az, bz, cz) - z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL;
      const u = (bx - ax) * (z - az) - (bz - az) * (x - ax), v = (cx - bx) * (z - bz) - (cz - bz) * (x - bx), w = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
      if ((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0)) out[j * N + i] = 0;
    }
  }

  // ---- finding a way -----------------------------------------------------------------------------------

  /**
   * A way on foot from a to b round what's solid, for someone of radius `r`: a search over half-metre
   * squares no further than `reach` m from the straight line, then pulled straight. `cost`, if given,
   * is what a metre at a point costs over an ordinary one (a carriageway: dear; Infinity: never).
   * Null if there's none (or it's too long a search). The points don't include a.
   */
  path(ax: number, az: number, bx: number, bz: number, o: { r?: number; reach?: number; most?: number; cost?: (x: number, z: number) => number } = {}): P2[] | null {
    const r = o.r ?? 0.3, S = 0.5, reach = o.reach ?? 14, most = o.most ?? 5000, cost = o.cost;
    if (this.way(ax, az, bx, bz, r) && !cost) return [[bx, bz]];
    const x0 = Math.min(ax, bx) - reach, z0 = Math.min(az, bz) - reach;
    const w = Math.ceil((Math.abs(bx - ax) + 2 * reach) / S) + 1, h = Math.ceil((Math.abs(bz - az) + 2 * reach) / S) + 1, n = w * h;
    if (!(n <= 60000)) return null;
    const gs = scratch(n);
    const { g, from, done, dear } = gs;
    g.fill(Infinity, 0, n); done.fill(0, 0, n);
    if (cost) dear.fill(-1, 0, n);
    const ci = (x: number, z: number) => Math.round((z - z0) / S) * w + Math.round((x - x0) / S);
    const start = ci(ax, az), goal = ci(bx, bz), gx = goal % w, gz = (goal / w) | 0;
    const heap = gs.heap, f = gs.f;
    let size = 0;
    const push = (c: number, v: number) => {
      let i = size++;
      heap[i] = c; f[i] = v;
      while (i > 0) { const p = (i - 1) >> 1; if (f[p]! <= f[i]!) break; const hc = heap[p]!, hf = f[p]!; heap[p] = heap[i]!; f[p] = f[i]!; heap[i] = hc; f[i] = hf; i = p; }
    };
    const pop = (): number => {
      const top = heap[0]!;
      size--;
      heap[0] = heap[size]!; f[0] = f[size]!;
      for (let i = 0; ;) {
        const l = 2 * i + 1, q = l + 1 < size && f[l + 1]! < f[l]! ? l + 1 : l;
        if (q >= size || f[q]! >= f[i]!) break;
        const hc = heap[q]!, hf = f[q]!; heap[q] = heap[i]!; f[q] = f[i]!; heap[i] = hc; f[i] = hf; i = q;
      }
      return top;
    };
    const est = (i: number, j: number) => { const dx = Math.abs(i - gx), dz = Math.abs(j - gz); return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) * S; };
    g[start] = 0; from[start] = -1;
    push(start, est(start % w, (start / w) | 0));
    let seen = 0, found = false;
    while (size > 0 && seen < most) {
      const c = pop();
      if (done[c]) continue;
      if (c === goal) { found = true; break; }
      done[c] = 1; seen++;
      const i = c % w, j = (c / w) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= w || b >= h) continue;
        const q = b * w + a;
        if (done[q]) continue;
        const x = x0 + a * S, z = z0 + b * S, room = this.gap(x, z);
        // (the ends may be tighter than anywhere between)
        if (room < r && q !== goal) continue;
        let k = di && dj ? S * 1.414 : S;
        // (well clear of a wall sooner than brushing along it)
        if (room < 0.7) k *= 1 + (0.7 - room) * 0.9;
        if (cost) { let m = dear[q]!; if (m < 0) m = dear[q] = cost(x, z); if (m === Infinity) continue; k *= m; }
        const v = g[c]! + k;
        if (v < g[q]! - 1e-6) { g[q] = v; from[q] = c; push(q, v + est(a, b)); }
      }
    }
    if (!found) return null;
    const raw: P2[] = [];
    for (let c = goal; c >= 0 && c !== start; c = from[c]!) raw.push([x0 + (c % w) * S, z0 + ((c / w) | 0) * S]);
    raw.reverse();
    raw[raw.length - 1] = [bx, bz];
    // pulled straight: on to the furthest point there's a clear straight walk to (and no dearer)
    const out: P2[] = [];
    let px = ax, pz = az;
    for (let i = 0; i < raw.length;) {
      let j = Math.min(raw.length - 1, i + 40);
      while (j > i && !(this.way(px, pz, raw[j]![0], raw[j]![1], r) && (!cost || this.cheap(px, pz, raw[j]!, cost)))) j -= j - i > 8 ? 4 : 1;
      out.push(raw[j]!);
      [px, pz] = raw[j]!;
      i = j + 1;
    }
    return out;
  }

  private cheap(ax: number, az: number, b: P2, cost: (x: number, z: number) => number): boolean {
    const l = Math.hypot(b[0] - ax, b[1] - az);
    for (let d = 0.5; d < l; d += 0.5) if (cost(ax + (b[0] - ax) * d / l, az + (b[1] - az) * d / l) > 1.01) return false;
    return true;
  }
}

/** the search's arrays, used again each time */
let S0: { g: Float32Array; from: Int32Array; done: Uint8Array; dear: Float32Array; heap: Int32Array; f: Float32Array } | null = null;
function scratch(n: number) {
  if (!S0 || S0.g.length < n) { const m = Math.max(n, 16384); S0 = { g: new Float32Array(m), from: new Int32Array(m), done: new Uint8Array(m), dear: new Float32Array(m), heap: new Int32Array(m * 8), f: new Float32Array(m * 8) }; }
  return S0;
}
