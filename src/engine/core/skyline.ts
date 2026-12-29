/**
 * What the houses hide. From where the eye is, each direction round it has a skyline: how high a line of
 * sight must point to clear every building nearer than some distance. A thing whose top lies under that
 * line in every direction it takes up can't be seen, and isn't drawn (nor, where it pays, moved).
 *
 * It only holds for what stands on the ground and is solid to its top (`addRing`: a building's outline), and it
 * errs one way: a direction counts as shut off only where the whole of it is, by the lowest line that
 * does it. So nothing that shows is ever left out; some of what's hidden is drawn all the same.
 *
 * It doesn't depend on which way the eye looks: made again only once the eye has moved.
 */

/** directions round the eye, and the distances (m) that a skyline's kept for */
export const DIRS = 1024;
export const SHELLS = [10, 14, 20, 28, 40, 56, 80, 112, 160, 224, 320, 450, 640, 900] as const;
const TAU = Math.PI * 2, STEP = TAU / DIRS;
/** (each direction's edge, as a vector) */
const EX = new Float64Array(DIRS + 1), EZ = new Float64Array(DIRS + 1);
for (let i = 0; i <= DIRS; i++) { EX[i] = Math.cos(i * STEP); EZ[i] = Math.sin(i * STEP); }

/** so much lower than worked out is the line taken to be, m at the building: a ledge, a moment's movement */
const GIVE = 0.05;
const SIDE = new Float64Array(256);

export class Skyline {
  /** nothing's hidden while it's off (or before it's been made) */
  on = false;
  readonly eye = { x: 0, y: 0, z: 0 };
  /** buildings taken in the last time */
  count = 0;
  /** per shell, per direction: how high a line of sight must point (its rise over its run) to clear all that's nearer */
  private readonly line = SHELLS.map(() => new Float32Array(DIRS));

  /** Begin again from this eye. */
  begin(x: number, y: number, z: number): void {
    this.eye.x = x; this.eye.y = y; this.eye.z = z;
    this.count = 0;
    for (const l of this.line) l.fill(-Infinity);
  }

  /**
   * Something solid from the ground to `top`, by its outline: `n` corners (x, z) in `v` from `o` on, going
   * round so that x·z' − x'·z adds up to more than nothing. Below its top nothing's seen through it: a line
   * of sight that rises is stopped by the walls turned to the eye; one that falls (it may come down on the
   * roof), before it's out by the walls turned away.
   */
  addRing(v: ArrayLike<number>, o: number, n: number, top: number): void {
    const ex = this.eye.x, ez = this.eye.z, rise = top - GIVE - this.eye.y, side = rise > 0 ? -1 : 1, last = SHELLS[SHELLS.length - 1]!;
    // (in it, or against it: it hides nothing that can be told for sure)
    let within = true, far = true;
    for (let k = 0; k < n; k++) {
      const a = o + k * 2, b = o + ((k + 1) % n) * 2, ax = v[a]! - ex, az = v[a + 1]! - ez, dx = v[b]! - v[a]!, dz = v[b + 1]! - v[a + 1]!, L2 = dx * dx + dz * dz || 1;
      const c = ax * dz - az * dx, t = Math.min(1, Math.max(0, -(ax * dx + az * dz) / L2)), q = (ax + dx * t) ** 2 + (az + dz * t) ** 2;
      if (q < 0.36) return;
      if (q < last * last) far = false;
      if (c < 0) within = false;
      SIDE[k] = c;
    }
    if (within || far) return;
    this.count++;
    // the runs of walls turned the right way, each walked from end to end in the way the directions are numbered
    let k0 = 0;
    while (k0 < n && SIDE[k0]! * side > 0) k0++;
    if (k0 === n) return;
    for (let q = 1; q <= n; q++) {
      let k = (k0 + q) % n;
      if (!(SIDE[k]! * side > 0)) continue;
      let m = 1;
      while (q + m <= n && SIDE[(k0 + q + m) % n]! * side > 0) m++;
      this.walk(v, o, n, k, m, side > 0, rise);
      q += m;
    }
  }

  /** a run of `m` walls from corner `k`, all seen from the same side (`along`: their corners go the way the directions do) */
  private walk(v: ArrayLike<number>, o: number, n: number, k: number, m: number, along: boolean, rise: number): void {
    const ex = this.eye.x, ez = this.eye.z, at = (q: number) => o + ((along ? k + q : k + m - q) % n) * 2;
    let a = at(0), px = v[a]! - ex, pz = v[a + 1]! - ez, pa = Math.atan2(pz, px), dir = 0, open = false, near = 0, far = 0;
    for (let q = 1; q <= m; q++) {
      a = at(q);
      const x = v[a]! - ex, z = v[a + 1]! - ez, dx = x - px, dz = z - pz;
      let to = Math.atan2(z, x);
      while (to < pa - Math.PI) to += TAU;
      while (to > pa + Math.PI) to -= TAU;
      // (seen edge on: nothing between its ends)
      if (to > pa) {
        const c = px * dz - pz * dx;
        for (let i = Math.ceil(pa / STEP); i <= to / STEP; i++) {
          const j = ((i % DIRS) + DIRS) % DIRS, d = c / (EX[j]! * dz - EZ[j]! * dx);
          if (open && i === dir + 1) this.shutOff(dir, near < d ? near : d, far > d ? far : d, rise);
          open = true; dir = i; near = far = d;
        }
      }
      // (the corner may be nearer, or farther, than the walls where the directions' edges cross them)
      const r = Math.sqrt(x * x + z * z);
      if (r < near) near = r; if (r > far) far = r;
      px = x; pz = z; pa = to;
    }
  }

  /** the whole of a direction stopped between `near` and `far`: by the lower of its lines, from the farther on */
  private shutOff(dir: number, near: number, far: number, rise: number): void {
    let k = 0;
    while (k < SHELLS.length && SHELLS[k]! < far) k++;
    if (k === SHELLS.length) return;
    const t = rise / (rise > 0 ? far : near), l = this.line[k]!, b = ((dir % DIRS) + DIRS) % DIRS;
    if (t > l[b]!) l[b] = t;
  }

  /** All of them in: each distance's line has the nearer ones' too. */
  end(): void {
    for (let k = 1; k < SHELLS.length; k++) {
      const a = this.line[k - 1]!, b = this.line[k]!;
      for (let i = 0; i < DIRS; i++) if (a[i]! > b[i]!) b[i] = a[i]!;
    }
  }

  /** Is a thing within `r` of (x, z), no higher than `top`, wholly behind buildings? */
  hides(x: number, z: number, r: number, top: number): boolean {
    if (!this.on) return false;
    const dx = x - this.eye.x, dz = z - this.eye.z, d = Math.sqrt(dx * dx + dz * dz), near = d - r;
    if (near < SHELLS[0]) return false;
    const mid = Math.atan2(dz, dx), half = Math.asin(Math.min(1, r / d));
    return this.shut(mid - half, mid + half, near, top - this.eye.y > 0 ? (top - this.eye.y) / near : (top - this.eye.y) / (d + r));
  }

  /** The same of an upright box (its lowest and highest x and z, its top). */
  hidesBox(x0: number, z0: number, x1: number, z1: number, top: number): boolean {
    if (!this.on) return false;
    const { eye } = this, nx = Math.max(x0 - eye.x, 0, eye.x - x1), nz = Math.max(z0 - eye.z, 0, eye.z - z1), near = Math.hypot(nx, nz);
    if (near < SHELLS[0]) return false;
    const fx = Math.max(eye.x - x0, x1 - eye.x), fz = Math.max(eye.z - z0, z1 - eye.z);
    const mid = Math.atan2((z0 + z1) / 2 - eye.z, (x0 + x1) / 2 - eye.x);
    let lo = 0, hi = 0;
    for (let k = 0; k < 4; k++) {
      let a = Math.atan2((k & 2 ? z1 : z0) - eye.z, (k & 1 ? x1 : x0) - eye.x) - mid;
      if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU;
      if (a < lo) lo = a; if (a > hi) hi = a;
    }
    const up = top - eye.y;
    return this.shut(mid + lo, mid + hi, near, up > 0 ? up / near : up / Math.hypot(fx, fz));
  }

  /** every direction from `a0` to `a1` shut off, nearer than `near`, to a line rising `t` */
  private shut(a0: number, a1: number, near: number, t: number): boolean {
    let k = SHELLS.length - 1;
    while (k > 0 && SHELLS[k]! > near) k--;
    const l = this.line[k]!, i0 = Math.floor(a0 / STEP), i1 = Math.floor(a1 / STEP);
    for (let i = i0; i <= i1; i++) if (!(l[((i % DIRS) + DIRS) % DIRS]! > t)) return false;
    return true;
  }
}
