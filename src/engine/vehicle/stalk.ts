/**
 * The indicator stalk of the car being driven: a turn signal one side or the other, the hazard
 * lights, and the stalk's own cancelling. No screen and no physics here; tested on its own.
 *
 * A signal cancels itself, as a real stalk does, once the manoeuvre it was for is over:
 * - a corner: the car has turned a real corner's worth that way (tight, not a bend in the road) and
 *   the wheel has come back to the middle;
 * - a lane change: it has moved about a lane to that side and is pointing the way it was before,
 *   the wheel back where it was. Its nose has to have swung that way and come back, which a bend
 *   in the road never does, so a signal held through a long curve stays on. On a curve it's all
 *   measured from the curve it was following, not from a straight line.
 *
 * Sides are the lamps' (carGlow.ts): +1 left, −1 right, 2 both. Headings as everywhere: 0 faces +z,
 * and turning left the heading grows.
 */

/** what the lamps show: 0 nothing, +1 left, −1 right, 2 both (the hazard lights) */
export type Signal = -1 | 0 | 1 | 2;

/** a corner: turned at least this far (rad) on a path tighter than this (m) */
const CORNER = 0.5, TIGHT = 130;
/** a lane change: this far to the side (m), having gone sideways at least this fast (m/s) and nearly stopped doing so */
const LANE = 2.3, SWUNG = 0.35;
/** the wheel's back in the middle: within this of straight (a share of lock), the car pulled sideways less than this (m/s²) or its path straighter than this (1/m), for this long (s) */
const MIDDLE = 0.06, PULL = 0.6, NEARLY = 1 / 150, SETTLED = 0.25;
/** going straight this long (s) with nothing begun, what follows is measured from there; and so it is after bending one way this long (s): it's the road that bends */
const FORGET = 1.5, BEND = 2.2;
/** s: how quickly the bend it's following is taken in */
const FEEL = 0.4;

const TAU = Math.PI * 2;

export class Stalk {
  /** the turn signal: +1 left, −1 right, 0 off */
  side: -1 | 0 | 1 = 0;
  /** the hazard lights (a switch of their own: the turn signal under them is kept) */
  hazards = false;
  /** where the manoeuvre is measured from: a point and the heading there, both carried on along the bend it was following (1/m, + left) */
  private x = 0;
  private z = 0;
  private heading = 0;
  private along = 0;
  /** the bend it's following now, evened out */
  private bend = 0;
  /** seconds it's been bending away one way */
  private bent = 0;
  private fresh = true;
  /** the heading the step before, how far it's turned on a tight path, and whether that's a corner's worth */
  private last = 0;
  private turned = 0;
  private cornered = false;
  /** the fastest it's gone to the signal's side of the way it was going (m/s) */
  private swung = 0;
  /** seconds going straight on; seconds the wheel's been back in the middle; seconds it's been following that bend */
  private straight = 0;
  private settled = 0;
  private steady = 0;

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
    const from = this.last;
    let turn = heading - from;
    turn -= Math.round(turn / TAU) * TAU;
    this.last = heading;
    const fast = Math.abs(speed), gone = fast * dt, rate = Math.abs(turn) / Math.max(1e-6, dt);
    // (its path's own bend: at a crawl there's no telling)
    const k = fast > 1 ? turn / gone : 0;
    if (Math.abs(k) < 0.2) this.bend += (k - this.bend) * Math.min(1, dt / FEEL);
    if (this.side === 0) { this.fresh = true; return false; }
    // (too slight to tell from a wander, it's a straight road)
    const bend = Math.abs(this.bend) * fast * fast > PULL / 2 ? this.bend : 0;
    if (this.fresh) { this.fresh = false; this.anchor(x, z, heading, bend); this.turned = 0; this.cornered = false; return false; }
    const side = this.side;
    // a corner: turned that way on a tight path, and the wheel's come back
    if (rate > Math.max(1, fast) / TIGHT && turn * side > 0) this.turned += Math.abs(turn);
    if (this.turned >= CORNER) this.cornered = true;
    const middle = Math.abs(steer) < MIDDLE && (rate * fast < PULL || Math.abs(k) < NEARLY);
    this.settled = middle ? this.settled + dt : 0;
    if (this.cornered && this.settled >= SETTLED) return this.done();
    // the way it was going, carried on as far as it's gone since
    this.heading += this.along * gone;
    this.x += Math.sin(this.heading) * gone * Math.sign(speed);
    this.z += Math.cos(this.heading) * gone * Math.sign(speed);
    // a lane change: across to that side, the nose back the way it was
    let dev = (heading - this.heading) * side;
    dev -= Math.round(dev / TAU) * TAU;
    const dx = x - this.x, dz = z - this.z;
    const across = (dx * Math.cos(this.heading) - dz * Math.sin(this.heading)) * side;
    const slide = dev * fast, pull = (k - this.along) * fast * fast, even = Math.abs(pull) < PULL;
    this.swung = Math.max(this.swung, slide);
    this.steady = even ? this.steady + dt : 0;
    if (across >= LANE && this.swung >= SWUNG && slide < Math.max(0.15, this.swung * 0.4) && dev > -0.06 && this.steady >= SETTLED) return this.done();
    // going straight on with nothing begun (or round a bend in the road): what follows is measured
    // from here, so a signal put on early isn't judged by a line drawn long before
    const idle = even && (Math.abs(slide) < 0.2 || Math.abs(dev) > 0.2);
    this.straight = idle ? this.straight + dt : 0;
    this.bent = even ? 0 : this.bent * pull < 0 ? dt * Math.sign(pull) : this.bent + dt * Math.sign(pull);
    if (this.straight > FORGET) { this.anchor(x, z, heading, bend); if (!this.cornered) this.turned = 0; }
    else if (Math.abs(this.bent) > BEND) this.anchor(x, z, heading, bend);
    // (gone the other way, far more than a lane, or round a corner: not a lane change)
    else if (across < -1.5 || across > 6 || Math.abs(dev) > 0.5) this.anchor(x, z, heading, this.along);
    // (drifting back the other way: that swing came to nothing, and the next is measured from here)
    else if (slide < -SWUNG) { this.x = x; this.z = z; this.swung = 0; }
    return false;
  }

  private anchor(x: number, z: number, heading: number, along: number): void {
    const was = this.along;
    this.x = x; this.z = z; this.heading = heading; this.along = Math.abs(along) < 0.02 ? along : 0;
    this.swung = 0; this.straight = 0; this.steady = 0;
    if (along !== was) this.bent = 0;
  }

  private done(): boolean {
    this.side = 0;
    this.fresh = true;
    this.settled = 0;
    return true;
  }
}
