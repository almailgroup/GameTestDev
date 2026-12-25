import type { PhysicsWorld } from "../physics/PhysicsWorld";
import { StaticProbe } from "../vehicle/probe";

/** An upright face: (x, z) points out of it; what's in front of it has p · (x, z) over `at`. */
export interface Face { x: number; z: number; at: number }

/** looked for at this height (m, for a body of ordinary size): over kerbs, steps and benches, that a foot goes onto or under */
const HEIGHT = 0.62;
/** and again just over the highest step there is to walk up (m, whatever the body's size: the step is the same for all): a bench, a planter, the bonnet of a low car */
const LOW = 0.4;
/** and, for something only seen low down, at the height of a first step (m): stairs have one, nearer; a bench hasn't */
const FOOT = 0.09;
/** the two rays, this far to either side of the middle, m, and this far ahead */
const APART = 0.13, FAR = 0.95;
/** a ramp or a flight of stairs is this much nearer low down than higher up (m), and a wall isn't */
const SLOPED = 0.12;
/** a pace under this doesn't take a foot anywhere */
const STILL = 0.15;
/** a face is one they stand at: so far from where it was last seen (m), it's another place altogether */
const LEFT = 0.6;

/**
 * The wall somebody's walking up to. The body stops a hand's breadth or two short of it, but the step it stops
 * with was recorded with nothing there, and put the foot down inside. Known a pace ahead, no toe goes past it.
 */
export class WallAhead {
  /** null: nothing near */
  face: Face | null = null;
  private readonly found: Face = { x: 0, z: 0, at: 0 };
  /** where they were when it was last seen */
  private fromX = 0;
  private fromZ = 0;
  private readonly probe: StaticProbe;
  private readonly from = { x: 0, y: 0, z: 0 };
  private readonly dir = { x: 0, y: 0, z: 1 };

  constructor(world: PhysicsWorld) { this.probe = new StaticProbe(world, true); }

  /** Look the way they're going: from their feet at (x, y, z), at (vx, vz) m/s, a body `s` times the ordinary size. */
  look(x: number, y: number, z: number, vx: number, vz: number, s: number): void {
    const v = Math.sqrt(vx * vx + vz * vz), f = this.found;
    if (v < STILL) {
      // (stood at it: it's still there, till they've gone from it, or been put down somewhere else: the far side of
      // it, or along it further than anybody stands from where they stopped)
      if (!this.face) return;
      const off = x * f.x + z * f.z - f.at, dx = x - this.fromX, dz = z - this.fromZ;
      if (off > FAR * s || off < 0 || dx * dx + dz * dz > LEFT * LEFT * s * s) this.face = null;
      return;
    }
    const dx = vx / v, dz = vz / v, far = FAR * s;
    let a = this.cast(x, y + HEIGHT * s, z, dx, dz, 1, far), b = this.cast(x, y + HEIGHT * s, z, dx, dz, -1, far);
    // (a post, a trunk, a bollard: between the two)
    if (a === null && b === null) a = b = this.cast(x, y + HEIGHT * s, z, dx, dz, 0, far);
    const c = this.cast(x, y + LOW, z, dx, dz, 1, far), d = this.cast(x, y + LOW, z, dx, dz, -1, far);
    const high = Math.min(a ?? Infinity, b ?? Infinity), low = Math.min(c ?? Infinity, d ?? Infinity);
    if (high === Infinity) {
      // nothing at that height: something low, or the stairs they're on, two steps up (and then a first step is nearer)
      if (low === Infinity) { this.face = null; return; }
      const first = this.cast(x, y + FOOT, z, dx, dz, 0, low);
      if (first !== null && first < low - SLOPED * s) { this.face = null; return; }
      a = c; b = d;
    }
    // (nearer low down than higher up: a ramp, or stairs, that they'll go up)
    else if (low < high - SLOPED * s) { this.face = null; return; }
    // (both on one face: how it lies, by how much further one got; a corner, or a post: as if square on)
    const on = a !== null && b !== null && Math.abs(a - b) < 0.45, near = Math.min(a ?? FAR, b ?? FAR);
    const skew = on ? (a! - b!) / (2 * APART) : 0, l = Math.sqrt(1 + skew * skew);
    // out of the face: back the way they came, turned by the skew
    f.x = (-dx + dz * skew) / l; f.z = (-dz - dx * skew) / l;
    const at = on ? (a! + b!) / 2 : near;
    f.at = (x + dx * at) * f.x + (z + dz * at) * f.z;
    this.fromX = x; this.fromZ = z;
    this.face = f;
  }

  /** how far a ray gets, from `side` (1 or −1) of the middle */
  private cast(x: number, y: number, z: number, dx: number, dz: number, side: number, far: number): number | null {
    const { from, dir } = this;
    dir.x = dx; dir.z = dz;
    from.x = x + side * dz * APART; from.y = y; from.z = z - side * dx * APART;
    return this.probe.cast(from, dir, far);
  }

  /** Something they've walked into that the rays went past (a post, a bollard): its face is where the body touched it. */
  touch(x: number, z: number, t: Face): void {
    const f = this.found;
    f.x = t.x; f.z = t.z; f.at = t.at;
    this.fromX = x; this.fromZ = z;
    this.face = f;
  }

  clear(): void { this.face = null; }
  dispose(): void { this.probe.dispose(); }
}
