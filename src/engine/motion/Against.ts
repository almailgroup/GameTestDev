/** Something solid touched: which way it faces (level, out of it), where (p · (x, z) on its face), and whether it could be pushed. */
export interface Touch { x: number; z: number; at?: number; loose?: boolean }

/** how long (s) something touched is remembered without touching it again */
const KEEP = 0.12;
/** the speed (m/s) kept into it while standing at it, so that it's felt as long as it's there */
const FEEL = 0.12;
/** going along it: none of the pace is left this near to square on (the sine), and all of it from there */
const SQUARE = 0.3, ALONG = 0.72;

/**
 * Walking into a wall. The body is stopped by it, but whoever asked to go there still asked, so the legs
 * walked on the spot against it. This takes the part into the wall off what's asked: square on, you stop
 * and stand; at an angle, you go along it, slower the squarer you came.
 */
export class Against {
  /** what's asked for, once the walls have had their say */
  x = 0;
  z = 0;
  /** the pace the body should have on top, to go on feeling what it stands at */
  feelX = 0;
  feelZ = 0;
  private readonly held = [{ x: 0, z: 0, at: NaN, left: 0 }, { x: 0, z: 0, at: NaN, left: 0 }];
  private stood = false;
  /** stopped by what's in the way (not going along it) */
  get standing(): boolean { return this.stood; }
  /** the face stood at, or gone along (the one touched last), if where it is was told: null for none */
  get face(): { x: number; z: number; at: number } | null {
    const [a, b] = this.held as [{ x: number; z: number; at: number; left: number }, { x: number; z: number; at: number; left: number }], h = a.left >= b.left ? a : b;
    return h.left > 0 && h.at === h.at ? h : null;
  }

  /** What the body touched in this step (`vx`, `vz`: how it was asked to go). */
  touched(walls: readonly Touch[], vx: number, vz: number, dt: number): void {
    for (const h of this.held) h.left = Math.max(0, h.left - dt);
    const a = this.held[0]!, b = this.held[1]!;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i]!;
      if (w.loose || vx * w.x + vz * w.z >= 0) continue;
      // (the same one again, or the one that's been away longest)
      const same = a.left > 0 && a.x * w.x + a.z * w.z > 0.95 ? a : b.left > 0 && b.x * w.x + b.z * w.z > 0.95 ? b : a.left <= b.left ? a : b;
      same.x = w.x; same.z = w.z; same.at = w.at ?? NaN; same.left = KEEP;
    }
  }

  /** What to go for instead of `wx`, `wz` (m/s): in `x`, `z`. */
  steer(wx: number, wz: number): void {
    this.x = wx; this.z = wz;
    this.feelX = this.feelZ = 0;
    const speed = Math.hypot(wx, wz);
    if (speed < 0.05) { this.stood = false; return; }
    let met = false;
    for (let round = 0; round < 2; round++) for (const h of this.held) {
      const into = this.x * h.x + this.z * h.z;
      if (h.left <= 0 || into >= -1e-6) continue;
      met = true;
      this.x -= into * h.x; this.z -= into * h.z;
      if (round === 0) { this.feelX -= h.x * FEEL; this.feelZ -= h.z * FEEL; }
      // (in a corner, along the one is into the other: that's square on)
      else { this.x = this.z = 0; }
    }
    if (!met) { this.stood = false; return; }
    const left = Math.hypot(this.x, this.z) / speed, from = this.stood ? SQUARE + 0.12 : SQUARE;
    const t = Math.min(1, Math.max(0, (left - from) / (ALONG - from))), pace = t * t * (3 - 2 * t);
    this.stood = pace <= 0;
    if (this.stood) { this.x = this.z = 0; return; }
    this.x *= pace / left; this.z *= pace / left;
  }

  clear(): void { this.held[0]!.left = this.held[1]!.left = 0; this.stood = false; this.feelX = this.feelZ = 0; }
}
