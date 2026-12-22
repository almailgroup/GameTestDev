/**
 * The indicator stalk of the car being driven: a turn signal one side or the other, the hazard
 * lights, and the stalk's own cancelling. No screen and no physics here; tested on its own.
 *
 * A signal cancels itself, as a real stalk does, once the manoeuvre it was for is over:
 * - a corner: the car has turned a real corner's worth that way (tight, not a bend in the road) and
 *   the wheel has come back to the middle;
 * - a lane change: it has moved about a lane to that side and is pointing the way it was before,
 *   the wheel back near the middle. Its nose has to have swung that way and come back, which a bend
 *   in the road never does, so a signal held through a long curve stays on.
 *
 * Sides are the lamps' (carGlow.ts): +1 left, −1 right, 2 both. Headings as everywhere: 0 faces +z,
 * and turning left the heading grows.
 */

/** what the lamps show: 0 nothing, +1 left, −1 right, 2 both (the hazard lights) */
export type Signal = -1 | 0 | 1 | 2;

/** a corner: turned at least this far (rad) on a path tighter than this (m) */
const CORNER = 0.6, TIGHT = 80;
/** a lane change: this far to the side (m), the nose having swung at least this far that way (rad) and come most of the way back */
const LANE = 2.3, SWUNG = 0.02;
/** the wheel's back in the middle: within this of straight (a share of lock), the car pulled sideways less than this (m/s²), for this long (s) */
const MIDDLE = 0.06, PULL = 0.6, SETTLED = 0.25;
/** going straight this long (s) with nothing begun, what follows is measured from there */
const FORGET = 1.5;

export class Stalk {
  /** the turn signal: +1 left, −1 right, 0 off */
  side: -1 | 0 | 1 = 0;
  /** the hazard lights (a switch of their own: the turn signal under them is kept) */
  hazards = false;
  /** where the manoeuvre is measured from: a point and the heading there */
  private x = 0;
  private z = 0;
  private heading = 0;
  private fresh = true;
  /** the heading the step before, how far it's turned on a tight path, and whether that's a corner's worth */
  private last = 0;
  private turned = 0;
  private cornered = false;
  /** the furthest the nose has swung to the signal's side of where it started (rad) */
  private swung = 0;
  /** seconds going straight; seconds the wheel's been back in the middle */
  private straight = 0;
  private settled = 0;

  /** what the lamps show now */
  get lamps(): Signal {
    return this.hazards ? 2 : this.side;
  }

  /** The stalk pushed to a side: that signal on; the same side again, off; the other side, over to it. */
  press(side: 1 | -1): void {
    this.side = this.side === side ? 0 : side;
    this.fresh = true;
  }

  /** The hazard switch pressed: on, or off again. */
  toggleHazards(): void {
    this.hazards = !this.hazards;
  }

  /** The turn signal off (the driver's got out; the hazard lights stay as they are). */
  cancel(): void {
    this.side = 0;
    this.fresh = true;
  }

  /**
   * One step of driving with it: where the car is (x, z), its heading, its speed along its nose
   * (m/s) and where its steering is (−1 … 1 of its lock). Returns true the step a signal cancels itself.
   */
  step(dt: number, x: number, z: number, heading: number, speed: number, steer: number): boolean {
    if (this.side === 0) { this.fresh = true; return false; }
    if (this.fresh) { this.fresh = false; this.anchor(x, z, heading); this.last = heading; this.turned = 0; this.cornered = false; }
    const side = this.side;
    let turn = heading - this.last;
    turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
    this.last = heading;
    const fast = Math.abs(speed), rate = Math.abs(turn) / Math.max(1e-6, dt);
    const middle = Math.abs(steer) < MIDDLE && rate * fast < PULL;
    this.settled = middle ? this.settled + dt : 0;
    // a corner: turned that way on a tight path, and the wheel's come back
    if (rate > Math.max(1, fast) / TIGHT && turn * side > 0) this.turned += Math.abs(turn);
    if (this.turned >= CORNER) this.cornered = true;
    if (this.cornered && this.settled >= SETTLED) return this.done();
    // a lane change: across to that side, the nose back the way it was
    let dev = (heading - this.heading) * side;
    dev -= Math.round(dev / (Math.PI * 2)) * Math.PI * 2;
    const dx = x - this.x, dz = z - this.z;
    const across = (dx * Math.cos(this.heading) - dz * Math.sin(this.heading)) * side;
    this.swung = Math.max(this.swung, dev);
    const back = dev < Math.max(0.012, this.swung * 0.4) && dev > -0.06;
    if (across >= LANE && this.swung >= SWUNG && back && this.settled >= SETTLED) return this.done();
    // going straight with nothing begun (or after a bend in the road): what follows is measured
    // from here, so a signal put on early isn't judged by a line drawn long before
    const idle = middle && (Math.abs(dev) < 0.012 || Math.abs(dev) > 0.2);
    this.straight = idle ? this.straight + dt : 0;
    if (this.straight > FORGET) { this.anchor(x, z, heading); if (!this.cornered) this.turned = 0; }
    // (gone the other way, far more than a lane, or round a corner: not a lane change)
    else if (across < -1.5 || across > 6 || Math.abs(dev) > 0.5) this.anchor(x, z, heading);
    return false;
  }

  private anchor(x: number, z: number, heading: number): void {
    this.x = x; this.z = z; this.heading = heading;
    this.swung = 0; this.straight = 0;
  }

  private done(): boolean {
    this.side = 0;
    this.fresh = true;
    this.settled = 0;
    return true;
  }
}
