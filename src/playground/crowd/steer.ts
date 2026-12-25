/**
 * How someone on foot gets along a way: where they look ahead to on it, how they go round whoever and
 * whatever's in the way, how fast. Pure sums on plain arrays, nothing made while it runs: the crowd
 * asks it some ten times a second for everyone walking near you and moves the bodies to match, and
 * the tests drive points with it.
 *
 * They aim at a spot a step or two ahead along the way, so corners come out as curves; they see who
 * they'd brush against in the next couple of seconds and shift a little to one side early (the right,
 * when it's all the same, as traffic keeps), slow behind someone slower, wait where there's no way
 * through; they keep off walls, parked cars and, except where they're crossing, the road.
 */

/** A way to walk: its points in order, and which of them are reached over a road. */
export class Way {
  x = new Float32Array(32);
  z = new Float32Array(32);
  /** 1: the stretch that ends at this point is on a carriageway */
  road = new Uint8Array(32);
  n = 0;
  /** the point being walked to */
  k = 0;
  /** a kerb they mustn't look past yet (a point's number; Infinity: none) */
  gate = Infinity;
  /** where it started */
  ox = 0;
  oz = 0;

  clear(ox: number, oz: number): this {
    this.n = 0; this.k = 0; this.gate = Infinity; this.ox = ox; this.oz = oz;
    return this;
  }

  add(x: number, z: number, road = 0): this {
    if (this.n >= this.x.length) {
      const m = this.x.length * 2, gx = new Float32Array(m), gz = new Float32Array(m), gr = new Uint8Array(m);
      gx.set(this.x); gz.set(this.z); gr.set(this.road);
      this.x = gx; this.z = gz; this.road = gr;
    }
    this.x[this.n] = x; this.z[this.n] = z; this.road[this.n] = road;
    this.n++;
    return this;
  }

  /** the point before the one being walked to */
  px(k = this.k): number { return k > 0 ? this.x[k - 1]! : this.ox; }
  pz(k = this.k): number { return k > 0 ? this.z[k - 1]! : this.oz; }

  get endX(): number { return this.x[this.n - 1] ?? this.ox; }
  get endZ(): number { return this.z[this.n - 1] ?? this.oz; }

  /** how far there is still to go from (x, z), m */
  left(x: number, z: number): number {
    if (this.k >= this.n) return 0;
    let l = Math.hypot(this.x[this.k]! - x, this.z[this.k]! - z);
    for (let k = this.k + 1; k < this.n; k++) l += Math.hypot(this.x[k]! - this.x[k - 1]!, this.z[k]! - this.z[k - 1]!);
    return l;
  }
}

/** the most people it can tell apart */
const MOST = 160;

/** Who's about: everyone's place, speed (world, m/s) and size, and their party (0: on their own). */
export class Bodies {
  n = 0;
  readonly x = new Float32Array(MOST);
  readonly z = new Float32Array(MOST);
  readonly vx = new Float32Array(MOST);
  readonly vz = new Float32Array(MOST);
  readonly r = new Float32Array(MOST);
  readonly party = new Int32Array(MOST);

  add(x: number, z: number, vx: number, vz: number, r: number, party = 0): number {
    if (this.n >= MOST) return -1;
    const i = this.n++;
    this.x[i] = x; this.z[i] = z; this.vx[i] = vx; this.vz[i] = vz; this.r[i] = r; this.party[i] = party;
    return i;
  }
}

/** Vehicles standing or moving near: boxes on the ground (half width and length; cos and sin of the yaw, nose +z), and their speed. */
export class Boxes {
  n = 0;
  readonly x = new Float32Array(48);
  readonly z = new Float32Array(48);
  readonly c = new Float32Array(48);
  readonly s = new Float32Array(48);
  readonly hw = new Float32Array(48);
  readonly hl = new Float32Array(48);
  readonly v = new Float32Array(48);

  add(x: number, z: number, yaw: number, hw: number, hl: number, v: number): void {
    if (this.n >= 48) return;
    const i = this.n++;
    this.x[i] = x; this.z[i] = z; this.c[i] = Math.cos(yaw); this.s[i] = Math.sin(yaw); this.hw[i] = hw; this.hl[i] = hl; this.v[i] = v;
  }

  /** how far (x, z) is from the nearest that's standing or crawling (0: in it; up to `far`) */
  gap(x: number, z: number, far = 1): number {
    let best = far;
    for (let i = 0; i < this.n; i++) {
      if (Math.abs(this.v[i]!) > 1.2) continue;
      const dx = x - this.x[i]!, dz = z - this.z[i]!, reach = this.hl[i]! + this.hw[i]! + far;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
      const u = Math.abs(dx * this.c[i]! - dz * this.s[i]!) - this.hw[i]!, w = Math.abs(dx * this.s[i]! + dz * this.c[i]!) - this.hl[i]!;
      const d = u <= 0 ? (w <= 0 ? 0 : w) : w <= 0 ? u : Math.hypot(u, w);
      if (d < best) best = d;
    }
    return best;
  }
}

/** What the ground's like, as far as a step goes. */
export interface Footing {
  /** how far (x, z) is from the nearest solid, up to 1 m (0: in one) */
  gap(x: number, z: number): number;
  /** is (x, z) on a road's carriageway? */
  road(x: number, z: number): boolean;
}

/** Someone walking, as the steering sees them. */
export interface Goer {
  x: number;
  z: number;
  yaw: number;
  /** how fast they're going, and would like to (m/s) */
  v: number;
  pace: number;
  r: number;
  way: Way;
  /** how near the way's end counts as there, m */
  near: number;
  /** which of `Bodies` they are (−1: none), and their party */
  self: number;
  party: number;
  /** more room than most like to keep, m */
  room: number;
  /** held up a while with no way through: they squeeze past, sideways if need be, a step off the kerb if that does it */
  squeeze?: boolean;
}

/** What they do next: which way, how fast; whether they're there, and whether there's no way through just now. */
export interface Stride { yaw: number; speed: number; there: boolean; blocked: boolean }

const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** the turns tried, from straight on (a turn to the right is less than nothing) */
const TURNS = [0, -0.22, 0.22, -0.45, 0.45, -0.75, 0.75, -1.15, 1.15, -1.7, 1.7, -2.4, 2.4];
/** seconds ahead people see who they'd meet */
const AHEAD = 2.8;
/** radius kept from what's solid at a step, and a stride, ahead */
const TIGHT = 0.24;

const close = new Int32Array(24);

/** On along the way: past the points already reached or passed. */
export function follow(w: Way, x: number, z: number): void {
  while (w.k < w.n - 1 && w.k < w.gate) {
    const ax = w.px(), az = w.pz(), bx = w.x[w.k]!, bz = w.z[w.k]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const t = l2 > 1e-6 ? ((x - ax) * dx + (z - az) * dz) / l2 : 1, d2 = (bx - x) ** 2 + (bz - z) ** 2;
    // (past it, or at it; or already well on towards the next)
    const nx = w.x[w.k + 1]! - bx, nz = w.z[w.k + 1]! - bz;
    if ((t >= 1 && d2 < 9) || d2 < 0.12 || ((x - bx) * nx + (z - bz) * nz > 0 && d2 < 4)) w.k++;
    else break;
  }
}

/** Where on the way they're looking: `l` m on from beside where they are (LX, LZ), and whether that's over a road. */
let LX = 0, LZ = 0, LROAD = false;
function lookOn(w: Way, x: number, z: number, l: number): void {
  const ax = w.px(), az = w.pz(), bx = w.x[w.k]!, bz = w.z[w.k]!, dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
  let t = len > 1e-3 ? ((x - ax) * dx + (z - az) * dz) / len : len;
  t = t < 0 ? 0 : t > len ? len : t;
  let left = l - (len - t), k = w.k;
  LROAD = w.road[k]! > 0;
  if (k >= w.gate && left > 0) left = 0, l = len - t;
  if (left <= 0) { const u = len > 1e-3 ? (t + l) / len : 1; LX = ax + dx * u; LZ = az + dz * u; return; }
  for (k++; k < w.n; k++) {
    const px = w.x[k - 1]!, pz = w.z[k - 1]!, ex = w.x[k]! - px, ez = w.z[k]! - pz, s = Math.hypot(ex, ez);
    LROAD ||= w.road[k]! > 0;
    if (k >= w.gate && left > s) left = s;
    if (left <= s) { const u = s > 1e-3 ? left / s : 1; LX = px + ex * u; LZ = pz + ez * u; return; }
    left -= s;
  }
  LX = w.endX; LZ = w.endZ;
}

/** Is it a clear straight step from a to b for someone of radius r? */
function clearTo(f: Footing, cars: Boxes | null, ax: number, az: number, bx: number, bz: number, r: number): boolean {
  const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 0.35));
  for (let i = 1; i <= n; i++) {
    const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
    if (f.gap(x, z) < r || (cars && cars.n && cars.gap(x, z, r + 0.05) < r)) return false;
  }
  return true;
}

/** Work out someone's next stride into `out`. */
export function steer(m: Goer, f: Footing, who: Bodies, cars: Boxes | null, out: Stride): Stride {
  const w = m.way;
  out.there = out.blocked = false;
  if (w.k >= w.n) { out.there = true; out.speed = 0; out.yaw = m.yaw; return out; }
  follow(w, m.x, m.z);
  const last = w.k >= w.n - 1, end = Math.hypot(w.endX - m.x, w.endZ - m.z);
  if (last && end < m.near + 0.22 * m.v) { out.there = true; out.speed = 0; out.yaw = m.yaw; return out; }
  // a step or two on along the way (less, where the straight line there cuts a corner off something)
  let look = Math.min(2.4, 0.9 + 0.75 * m.v);
  lookOn(w, m.x, m.z, look);
  while (look > 0.5 && !clearTo(f, null, m.x, m.z, LX, LZ, TIGHT * 0.9)) { look *= 0.6; lookOn(w, m.x, m.z, look); }
  let want = Math.atan2(LX - m.x, LZ - m.z);
  if (Math.hypot(LX - m.x, LZ - m.z) < 0.05) want = m.yaw;
  const crossing = LROAD || w.road[w.k]! > 0 || f.road(m.x, m.z), tight = m.squeeze ? 0.15 : TIGHT;
  // the strip they're crossing on: along it (ex, ez) from (w.px(), w.pz())
  const over = w.road[w.k]! > 0, ox = w.px(), oz = w.pz();
  let ex = w.x[w.k]! - ox, ez = w.z[w.k]! - oz;
  const strip = Math.hypot(ex, ez);
  if (strip > 1e-3) { ex /= strip; ez /= strip; }
  // (running, they look further ahead)
  const far = Math.max(1, m.v / 1.5);
  // who's near enough to matter (and coming nearer)
  let n = 0;
  for (let i = 0; i < who.n && n < close.length; i++) {
    if (i === m.self) continue;
    const dx = who.x[i]! - m.x, dz = who.z[i]! - m.z;
    if (dx * dx + dz * dz < 36) close[n++] = i;
  }
  let best = Infinity, yaw = want, worst = 0;
  for (let c = 0; c < TURNS.length; c++) {
    const turn = TURNS[c]!, a = want + turn, sx = Math.sin(a), sz = Math.cos(a);
    let cost = Math.abs(turn) * 0.9 + Math.abs(wrap(a - m.yaw)) * 0.12;
    if (cost >= best) { if (c > 0 && Math.abs(turn) * 0.9 >= best) break; continue; }
    // solid things: a step ahead, two, and three
    const g0 = f.gap(m.x + sx * 0.45 * far, m.z + sz * 0.45 * far), g1 = f.gap(m.x + sx * 0.95 * far, m.z + sz * 0.95 * far);
    if (g0 < tight) cost += 7 * (1 - g0 / tight) + 1.5;
    if (g1 < tight) cost += 3.5; else if (g1 < 0.42) cost += (0.42 - g1) * 1.5;
    if (cars?.n) {
      // (running, they see it from further off, as with walls)
      const h0 = cars.gap(m.x + sx * 0.5, m.z + sz * 0.5, 0.4), h1 = cars.gap(m.x + sx * 1.1, m.z + sz * 1.1, 0.4), h2 = cars.gap(m.x + sx * 1.8 * far, m.z + sz * 1.8 * far, 0.4);
      if (h0 < 0.28) cost += 8; if (h1 < 0.28) cost += 4; if (h2 < 0.2) cost += 1.2;
    }
    // (not out onto the road to get round somebody)
    if (turn && !crossing && f.road(m.x + sx * 1.1, m.z + sz * 1.1)) cost += m.squeeze ? 0.6 : 2.2;
    // (nor off the crossing, on it: a metre to either side is room to pass, and past that is the junction, with cars turning through it)
    if (turn && over) { const out = Math.abs((m.x + sx * 1.1 - ox) * ez - (m.z + sz * 1.1 - oz) * ex) - 0.9; if (out > 0) cost += 0.6 + 4 * out; }
    // who they'd come up against, going that way
    let hit = 0;
    const vx = sx * Math.max(0.7, m.v), vz = sz * Math.max(0.7, m.v);
    for (let q = 0; q < n; q++) {
      const i = close[q]!, px = who.x[i]! - m.x, pz = who.z[i]! - m.z, ux = who.vx[i]! - vx, uz = who.vz[i]! - vz, u2 = ux * ux + uz * uz;
      const mate = m.party !== 0 && who.party[i] === m.party, R = mate || m.squeeze ? (m.r + who.r[i]!) * (m.squeeze ? 0.75 : 0.95) : m.r + who.r[i]! + 0.1 + m.room;
      let t = u2 > 1e-4 ? -(px * ux + pz * uz) / u2 : 0;
      t = t < 0 ? 0 : t > AHEAD ? AHEAD : t;
      const d = Math.hypot(px + ux * t, pz + uz * t);
      if (d >= R) continue;
      const near = 1 - d / R, soon = 1 - t / (AHEAD * 1.25);
      // (someone they're already against: any way but into them)
      const now = Math.hypot(px, pz);
      if (now < R && px * sx + pz * sz < 0) continue;
      let k = (0.35 + 1.9 * near) * soon * (mate ? 0.45 : 1);
      // (head on, both keep right)
      if (who.vx[i]! * sx + who.vz[i]! * sz < -0.3) k += turn > 0 ? 0.12 : 0;
      cost += k;
      hit = Math.max(hit, near * soon * soon);
    }
    if (cost < best) { best = cost; yaw = a; worst = hit; }
    if (c === 0 && cost < 0.18) break;
  }
  out.yaw = wrap(yaw);
  // slower round a sharp turn, behind someone slow, and for the last steps
  const off = Math.min(1, Math.abs(wrap(yaw - m.yaw)) / 1.8);
  let v = m.pace * (1 - 0.5 * off * off) * (1 - 0.75 * Math.min(1, worst * 1.25));
  // (nobody runs through a tight spot; with a metre clear on either side they run as they run)
  if (v > 1.2 && (best > 1.6 || far > 1)) { const g = Math.max(0, f.gap(m.x, m.z) - 0.2); v = Math.min(v, Math.max(1, 0.8 + 2.4 * g + 4 * Math.max(0, g - 0.55))); }
  // (nor past a car's corner: a runner can't turn as sharply as it asks)
  if (v > 1.2 && cars?.n) v = Math.min(v, 1 + 2.6 * cars.gap(m.x + Math.sin(yaw) * 0.6, m.z + Math.cos(yaw) * 0.6, 1));
  if (last && end < 3) v = Math.min(v, Math.max(0.55, Math.min(m.pace * (0.45 + 0.35 * end), 0.5 + 0.8 * end)));
  // (coming up to a kerb they may have to stop at: not at a run)
  if (w.k === w.gate) v = Math.min(v, Math.max(0.55, 0.5 + 0.9 * Math.hypot(w.x[w.k]! - m.x, w.z[w.k]! - m.z)));
  if (best > 6.5) { v = 0; out.blocked = true; }
  out.speed = v;
  return out;
}
