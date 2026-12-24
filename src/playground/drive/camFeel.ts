/**
 * What the driving camera feels of the drive, on top of where it is (ChaseCam.ts): the hum of the road, growing with
 * speed and far stronger on loose ground; a dip at a landing or a kerb; a lean out of a corner, and in towards the
 * car under braking. It's put on last and it's about nothing: the camera goes on turning round the car's middle, and
 * looks at it.
 *
 * All of it is smooth in time (noise that's eased from value to value, springs), and the same at any frame rate.
 */

/** the noise's own values, −1 … 1 */
function at(i: number, row: number): number {
  let h = Math.imul(i, 374761393) + Math.imul(row, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
}
/** Noise: −1 … 1, a new value every whole `t`, its pace and its change of pace without a jump. */
export function hum(t: number, row: number): number {
  const i = Math.floor(t), u = t - i, k = u * u * u * (u * (u * 6 - 15) + 10), a = at(i, row);
  return a + (at(i + 1, row) - a) * k;
}

/** The hum's size, radians, at `v` m/s with this share of the wheels on loose ground: nothing pottering about, a few hundredths of a degree on a fast road. */
export function humOf(v: number, loose: number): number {
  const fast = Math.min(1.6, Math.max(0, v - 15) / 25), road = 0.0021 * fast * Math.sqrt(fast), rough = 0.005 * Math.min(1, v / 14);
  return road + (rough - road) * Math.min(1, Math.max(0, loose));
}

const G = 9.81;
/** the most it leans, radians, and comes in or drops back, a share of its distance */
const LEAN = 0.022, IN = 0.055, BACK = 0.035;
/** the dip's spring: how quick, how damped, and the furthest it goes, m */
const QUICK = 15, DAMP = 0.42, DIP = 0.2;

const T = { side: 0, back: 0 };

export class CamFeel {
  /** turned by (radians, its own axes), moved up by (m), and further off by (a share) */
  pitch = 0;
  yaw = 0;
  roll = 0;
  lift = 0;
  off = 0;
  private t = 0;
  private size = 0;
  private slow = 0;
  private lean = 0;
  private near = 0;
  private dip = 0;
  private dipV = 0;
  private nod = 0;
  private nodV = 0;
  private heading = 0;
  private turning = 0;
  private known = false;

  /** Put somewhere else: nothing carried over. */
  still(): void {
    this.known = false;
    this.size = this.lean = this.near = this.dip = this.dipV = this.nod = this.nodV = this.turning = this.slow = 0;
    this.pitch = this.yaw = this.roll = this.lift = this.off = 0;
  }

  /** Come down on its wheels at `v` m/s (a landing, or a kerb). */
  land(v: number): void { this.dipV -= Math.min(2.6, v * 0.55); }

  /** A gear goes in, `hard` (0 … 1) as it was pulling: the smallest of nods. */
  shift(hard: number): void { this.nodV += 0.035 * Math.max(0, Math.min(1, hard)); }

  /** How hard it's being thrown about, eased: + to its right (it's turning left), and + back into the seat (− forward, braking); −1 … 1 each. */
  get thrown(): { side: number; back: number } {
    T.side = this.lean / LEAN; T.back = this.near < 0 ? this.near / IN : this.near / BACK;
    return T;
  }

  /** Once a frame: the car's speed along its nose (m/s) and its heading, how much of it's on loose ground, and how much of all this is wanted. */
  update(dt: number, speed: number, yaw: number, loose: number, much: number): void {
    if (!(dt > 0)) return;
    if (!this.known) { this.slow = speed; this.heading = yaw; this.known = true; }
    const ease = (s: number) => 1 - Math.exp(-dt / s);
    this.t += dt;
    this.size += (humOf(Math.abs(speed), loose) - this.size) * ease(0.3);
    // its braking and its turning, from what they do to its speed and heading (behind by a little: no jump gets through)
    this.slow += (speed - this.slow) * ease(0.18);
    const along = (speed - this.slow) / 0.18;
    let d = yaw - this.heading;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    this.heading = yaw;
    this.turning += (d / dt - this.turning) * ease(0.18);
    const side = speed * this.turning, k = ease(0.35);
    this.lean += (Math.max(-1, Math.min(1, side / (0.9 * G))) * LEAN - this.lean) * k;
    this.near += ((along < 0 ? Math.max(-1, along / G) * IN : Math.min(1, along / (0.6 * G)) * BACK) - this.near) * k;
    for (let left = Math.min(dt, 0.1); left > 1e-6;) {
      const h = Math.min(left, 1 / 240);
      this.dipV += (-this.dip * QUICK * QUICK - 2 * DAMP * QUICK * this.dipV) * h;
      this.dip += this.dipV * h;
      this.nodV += (-this.nod * 196 - 14 * this.nodV) * h;
      this.nod += this.nodV * h;
      left -= h;
    }
    const s = this.size * much, t = this.t;
    this.pitch = s * (hum(t * 5.1, 1) + 0.35 * hum(t * 9.7, 2)) - this.nod * much;
    this.yaw = s * 0.6 * (hum(t * 4.3, 3) + 0.35 * hum(t * 8.9, 4));
    this.roll = s * 0.5 * hum(t * 3.7, 5) + this.lean * much;
    this.lift = Math.max(-DIP, Math.min(DIP, this.dip)) * much;
    this.off = this.near * much;
  }
}
