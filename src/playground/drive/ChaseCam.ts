import * as THREE from "three";
import { Handover, Picture, type View } from "../../engine/core/Handover";
import { CAMERA, COMFORT, nextOf, tiltUp } from "../../engine/core/FollowCamera";
import { chaseYaw, turnToward } from "../../engine/vehicle/logic";
import { CamFeel } from "./camFeel";

/** the view at the wheel is this much wider than on foot, degrees */
const WIDER = 58 - CAMERA.fov;

/**
 * The camera with a vehicle: getting in, driving, getting out, one orbit throughout.
 *
 * Driving, it's behind the vehicle and above it, swinging round after it through the corners (not
 * locked to it, which makes you seasick), wider the faster it goes but never further back: what it's told
 * is the furthest it goes, and the car never looks smaller than it does there. The mouse or
 * right stick looks round; let go and, on the move, it drifts back behind. It comes in rather than go
 * through a wall, and stays above the ground (the road it's on: not a bridge over it) and out of the vehicle's own body.
 * A thin thing going by between them (a lamp post, a pillar's edge) doesn't move it; and once it has come in, it waits a moment and goes back out by degrees. A hard knock (`shake`)
 * shakes it for a moment, harder the harder the knock; the road, the corners and the brakes are felt a little all
 * the time (camFeel.ts).
 *
 * Getting in and out (`Boarding`), it goes round whoever's doing it, as the walking camera does, and
 * by degrees round the vehicle instead (or back): it takes over from the walking camera at exactly
 * what that shows (`takeOver`), and hands back the same way (`view`). The look is the player's all
 * the way: whatever they turn it to, it stays at. Only if they leave it alone, and it's looking from
 * where little can be seen (from over the far side of the vehicle, or from ahead), does it drift
 * gently round to the driver's side.
 */

/** Getting in or out: who it follows, framed as the walking camera frames them, and how far over to the driving view it is (0 … 1). */
export interface Boarding {
  at: THREE.Vector3;
  height: number;
  shoulder: number;
  distance: number;
  fov: number;
  over: number;
}

/**
 * How far over to the driving view it is, `t` s into getting in or out (`total` s long): on foot's while
 * they're at the door, over as they sit down; the other way getting out. One with nothing to watch (no
 * room for it: straight into the seat) goes over at once.
 */
export function drivingShare(way: "in" | "out", t: number, total: number): number {
  if (total < 0.8) return way === "in" ? 1 : 0;
  const u = t / total;
  return way === "in" ? THREE.MathUtils.smootherstep(u, 0.36, 1) : 1 - THREE.MathUtils.smootherstep(u, 0.12, 0.92);
}

/** The vehicle's outside (to keep the camera out of it), m. */
export interface Outside { length: number; width: number; top: number; mid: number }

/** it looks back over the tail reversing faster than this (m/s), forwards again slower than that; and the seconds it takes to swing round */
const AFT_AT = -4, AFT_OFF = -2, AFT_SWING = 1.1;
/** how far down it looks, driving, left alone, and how far the look turns up and down from that; it goes no lower than `LOWEST` behind the car: looking up further it tilts up from there */
const PITCH = 0.16, LOOK = { min: -1.46, max: 0.9 }, LOWEST = 0.01;
/** how far in the wheel zooms (a share of the distance): never further out than 1 */
const NEAREST = 0.7;
/** how much wider the view gets with speed, degrees: by this much a m/s, up to `most`; past `free` it comes in as it widens, so the car looks no smaller */
const WIDEN = { by: 0.22, most: 14, free: 5.1 };
/** how it swings round behind: its spring's pace (rad/s) at a crawl, and by how much a m/s that quickens; and the furthest behind the car's turn it's let get, rad */
const SWING = { w: 3.3, by: 0.075, most: 0.62 };
/** further off its way than this it's sliding, rad, and how much of the rest the view goes round by */
const SLID = 0.09, INTO = 0.45;
/** it looks at a point this far over what it goes round */
const RAISE = 0.2;
/** a deck higher than this over what it goes round is a bridge overhead, not the ground it must stay above, m */
const OVERHEAD = 1.2;
/** what's behind it is felt for by three rays this far apart, m; and once it's clear, how long it waits, s, and its spring's pace going back out, rad/s */
const FEEL = 0.4, WAIT = 0.3, BACK_OUT = 2.8;
/** the furthest it's let get above or below what it follows (a fall, a jump), m */
const BEHIND = 2;

export class ChaseCam {
  /** radians: the way it looks (0 along +z) */
  private yaw = 0;
  /** how fast that's swinging round after the vehicle, rad/s */
  private yawV = 0;
  /** looking back over the tail (reversing fast): asked for, and how far round it's swung, 0 … 1 */
  private aftWant = false;
  private aft = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private idle = 0;
  /** seconds it's been drifting back behind */
  private homing = 0;
  private zoom = 1;
  private placed = false;
  private readonly pivot = new THREE.Vector3();
  private readonly want = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private dist = 0;
  /** how much nearer than it would be, for a wall */
  private near = 0;
  private nearV = 0;
  /** seconds more it stays in close, with the way clear again */
  private wait = 0;
  /** how far the ground is holding it up, m */
  private held = 0;
  /** the shake: how hard (m of jolt), and its clock */
  private jolt = 0;
  private joltT = 0;
  /** the drive as it's felt: of the car being driven, how much is on loose ground (0 … 1) is told each frame */
  readonly feel = new CamFeel();
  loose = 0;
  /** how far the way it's going is off its nose, rad, + to its right */
  slide = 0;
  /** who it's following getting in or out (eased), and whether the player's looked round since it began */
  private readonly who = new THREE.Vector3();
  private following = false;
  private touched = false;
  /** how fast it's drifting round for them, and up or down, rad/s */
  private drift = 0;
  private driftUp = 0;
  /** further back, m, looking at them from over the far side of the vehicle, and how fast that's changing */
  private back = 0;
  private backV = 0;
  /** how far it's kept out of the vehicle's body, 0 … 1 (the walking camera it takes over from may have been in it: out by degrees) */
  private clear = 1;
  private readonly handover = new Handover();
  private readonly picture = new Picture();

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  /** Start behind a vehicle facing `yaw` (no easing in). */
  snap(yaw: number): void {
    this.yaw = yaw;
    this.lookYaw = this.lookPitch = 0;
    this.placed = false;
    this.feel.still();
    this.handover.clear();
    this.picture.cut();
    this.clear = 1;
  }

  /** Carry on from what another camera shows, with a vehicle facing `yaw`: looking the same way, easing over in `dur` s (`touched`: the player's been looking round: it's never moved for them). */
  takeOver(v: View, yaw: number, dur = 0.5, touched = false): void {
    this.yaw = yaw;
    this.lookYaw = wrap(v.yaw - yaw);
    this.lookPitch = v.pitch - PITCH;
    this.placed = false;
    this.feel.still();
    this.following = false;
    this.touched = touched;
    this.idle = this.homing = this.drift = this.driftUp = this.near = this.nearV = this.wait = this.held = this.clear = this.back = this.backV = 0;
    this.handover.start(v, dur);
  }

  /** What it's showing (to hand over to another camera). */
  view(): View {
    return { ...this.picture.view(), drift: -this.drift };
  }

  /** Something it follows is about to jump (skipped to the end of getting in): carry on from what it shows now. */
  hold(dur = 0.9): void {
    if (this.placed) this.handover.start(this.view(), dur);
  }

  /** Getting in or out begins (from a view of its own: getting out): the player's not touched the look yet. */
  begin(): void {
    this.touched = false;
    this.following = false;
    this.back = this.backV = 0;
  }

  /** A knock of `dv` m/s (the vehicle's change of speed): shakes the view for a moment. */
  shake(dv: number): void {
    if (dv < 1.2) return;
    this.jolt = Math.max(this.jolt, Math.min(0.45, 0.025 * dv));
  }

  /** The next of three distances, for a controller: near, between, as far as it goes, and round again. */
  zoomNext(): void { this.zoom = nextOf([NEAREST, 0.85, 1], this.zoom); }

  /** The mouse or right stick (radians this frame), and the wheel (zoom steps). */
  turn(dx: number, dy: number, zoomSteps: number): void {
    if (dx || dy) { this.idle = 0; this.touched = true; this.drift = this.driftUp = 0; }
    this.lookYaw -= dx;
    // (the walking camera looks further up and down than this one: come over from there, it's never pulled back at a touch)
    this.lookPitch = THREE.MathUtils.clamp(this.lookPitch + dy, Math.min(LOOK.min, this.lookPitch), Math.max(LOOK.max, this.lookPitch));
    if (zoomSteps) this.zoom = THREE.MathUtils.clamp(this.zoom * Math.pow(1.15, zoomSteps), NEAREST, 1);
  }

  /**
   * Follow a vehicle: `at` its origin (the ground under its middle), `yaw` its heading, `speed` along
   * its nose (m/s), `distance` and `height` how it's framed. `cast` says how far a ray gets before
   * something solid (null: nothing), `floor` the ground's height, or a deck's (none higher than `fromY`). `body`: the vehicle's outside.
   * `board`: someone's getting in or out of it.
   */
  update(dt: number, at: THREE.Vector3, yaw: number, speed: number, distance: number, height: number,
    cast: (from: THREE.Vector3, dir: THREE.Vector3, far: number) => number | null, floor: (x: number, z: number, fromY: number) => number,
    body: Outside | null = null, board: Boarding | null = null): void {
    const fast = Math.abs(speed), s = board ? THREE.MathUtils.clamp(board.over, 0, 1) : 1;
    this.idle += dt;
    // (left alone on the move, the look drifts back to straight behind, gathering way)
    if (this.idle > 1.2 && fast > 3) {
      this.homing += dt;
      const k = 1 - Math.exp(-dt * 1.6 * THREE.MathUtils.smoothstep(this.homing, 0, 1.2));
      this.lookYaw = turnToward(this.lookYaw, 0, k);
      this.lookPitch += (0 - this.lookPitch) * k;
    } else this.homing = 0;
    if (!this.touched) this.settle(dt, board ? s : null);
    if (!board) this.lookPitch += (THREE.MathUtils.clamp(this.lookPitch, LOOK.min, LOOK.max) - this.lookPitch) * (1 - Math.exp(-dt * 2));
    // reversing fast it looks back over the tail, and forwards again once that's over: swung round
    // in about a second, gathering way and easing in (all at once, it's a lurch of the whole picture)
    if (speed < AFT_AT) this.aftWant = true; else if (speed > AFT_OFF) this.aftWant = false;
    this.aft = this.placed ? THREE.MathUtils.clamp(this.aft + (this.aftWant ? dt : -dt) / AFT_SWING, 0, 1) : this.aftWant ? 1 : 0;
    // (in a slide, some of the way round to where it's going: you look where you'll be, not at the verge its nose is pointing at)
    const off = Math.max(0, Math.min(1, Math.abs(this.slide)) - SLID) * Math.sign(this.slide) * INTO;
    const target = chaseYaw(yaw - off, 0, 0);
    // swings round after it, as something with weight would: late into a corner, so the car shows its
    // side, and drifting back behind as it straightens up; quicker the faster it goes
    if (this.placed && dt > 0) {
      const w = SWING.w + SWING.by * Math.min(fast, 45), n = Math.max(1, Math.ceil(dt * w * 4)), h = dt / n;
      for (let i = 0; i < n; i++) { this.yawV += (wrap(target - this.yaw) * w - 2 * this.yawV) * w * h; this.yaw += this.yawV * h; }
      const late = wrap(target - this.yaw);
      if (Math.abs(late) > SWING.most) this.yaw += (late - Math.sign(late) * SWING.most) * (1 - Math.exp(-dt * 6));
    } else if (!this.placed) { this.yaw = target; this.yawV = 0; }
    const yawNow = this.yaw + this.lookYaw + Math.PI * THREE.MathUtils.smoothstep(this.aft, 0, 1), tilt = PITCH + this.lookPitch, pitch = Math.max(tilt, LOWEST - 0.21 * (1 - s));
    // what it goes round: the vehicle's middle; getting in or out, from over the shoulder of whoever's doing it to that
    const want = this.want.set(at.x, at.y + height * 0.62, at.z);
    if (board) {
      if (!this.following) { this.who.copy(board.at); this.following = true; }
      else this.who.lerp(board.at, 1 - Math.exp(-dt * 9));
      A.set(this.who.x - Math.cos(yawNow) * board.shoulder, this.who.y + board.height, this.who.z + Math.sin(yawNow) * board.shoulder);
      want.lerp(A, 1 - s);
    } else this.following = false;
    if (!this.placed) this.pivot.copy(want);
    else {
      this.pivot.x = want.x; this.pivot.z = want.z;
      // (softer up and down: bumps don't shake it)
      this.pivot.y += (want.y - this.pivot.y) * (1 - Math.exp(-dt * 6));
      this.pivot.y = THREE.MathUtils.clamp(this.pivot.y, want.y - BEHIND, want.y + BEHIND);
    }
    const base = COMFORT.fov + WIDER, wide = COMFORT.widen ? Math.min(WIDEN.most, fast * WIDEN.by) : 0, half = body ? body.length / 2 : 0;
    const tan = (deg: number): number => Math.tan((deg * Math.PI) / 360);
    let d = (half + (distance - half) * Math.min(1, tan(base + WIDEN.free) / tan(base + wide))) * this.zoom;
    if (board) {
      // (from the vehicle's far side, further back: over it to whoever's at the door, not its roof filling the view)
      const far = 2 * THREE.MathUtils.smoothstep(Math.sin(this.lookYaw), 0.1, 0.9);
      this.backV += ((far - this.back) * 7 - this.backV * 5.3) * dt;
      this.back += this.backV * dt;
      const w = board.distance + this.back;
      d = w + (d - w) * s;
    }
    this.dist = this.placed ? this.dist + (d - this.dist) * (1 - Math.exp(-dt * (8 - 6 * s))) : d;
    const dir = this.dir.set(-Math.sin(yawNow) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yawNow) * Math.cos(pitch));
    // kept in front of a wall behind it, with room to spare: in quickly (a few frames, not a cut, when
    // something comes between all at once), and out again, after a moment, by degrees. (The middle one of
    // three rays side by side: a post is in the way of one, a wall of two)
    const far = this.dist + 0.6, sx = -Math.cos(yawNow) * FEEL, sz = Math.sin(yawNow) * FEEL;
    const a = cast(this.pivot, dir, far) ?? Infinity, b = cast(A.set(this.pivot.x + sx, this.pivot.y, this.pivot.z + sz), dir, far) ?? Infinity;
    const c = a === b ? a : cast(A.set(this.pivot.x - sx, this.pivot.y, this.pivot.z - sz), dir, far) ?? Infinity;
    const mid = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c)), hit = mid === Infinity ? null : mid;
    const less = hit === null ? 0 : this.dist - Math.max(Math.min(1.2, this.dist), hit - 0.5);
    if (!this.placed) { this.near = Math.max(0, less); this.nearV = this.wait = 0; }
    else if (less > this.near) { this.near += (less - this.near) * (1 - Math.exp(-dt * 28)); this.nearV = 0; this.wait = WAIT; }
    else if ((this.wait -= dt) <= 0 && dt > 0) {
      const to = Math.max(0, less), n = Math.max(1, Math.ceil(dt * 30)), h = dt / n;
      for (let i = 0; i < n; i++) { this.nearV += ((to - this.near) * BACK_OUT - 2 * this.nearV) * BACK_OUT * h; this.near += this.nearV * h; }
      this.near = Math.max(to, this.near);
    }
    const pos = this.pos.copy(this.pivot).addScaledVector(dir, this.dist - this.near);
    const clear = 0.2 + 0.25 * s;
    // (what's under it, looking down from a little over the vehicle: a bridge it's passing beneath isn't ground. Up with
    // the ground in a few frames, never through it, and down again by degrees: a kerb or a deck's edge doesn't bump it)
    const under = (): number => floor(pos.x, pos.z, this.pivot.y + OVERHEAD), g = under(), up = Math.max(0, g + clear - pos.y);
    this.held += (up - this.held) * (this.placed ? 1 - Math.exp(-dt * (up > this.held ? 22 : 5)) : 1);
    pos.y = Math.max(pos.y + this.held, g + 0.16);
    const outside = (soft: number) => { if (body) pos.y = higher(pos.y, at.y + over(body, at, yaw, pos.x, pos.z) * THREE.MathUtils.smoothstep(this.clear, 0, 1), soft); };
    this.clear = Math.min(1, this.clear + dt / 0.5);
    outside(0.5);
    // looks at the vehicle's middle, a little over the pivot (framing it just below the centre of the
    // picture, as looking a little ahead of it did from behind): what it circles round and what it
    // looks at are on the same upright line through the middle, so turning the view round swings it
    // evenly about the vehicle's centre, not about a point off its nose
    this.look.set(this.pivot.x, this.pivot.y + RAISE * s, this.pivot.z);
    tiltUp(pos, this.look, pitch - tilt);
    let fov = base + wide;
    if (board) fov = board.fov + (fov - board.fov) * s;
    if (this.handover.active) {
      fov = this.handover.apply(dt, pos, this.look, fov, yawNow);
      pos.y = Math.max(pos.y, under() + 0.2);
    }
    outside(0.2);
    this.picture.note(dt, pos, this.look, fov, yawNow);
    this.camera.position.copy(pos);
    A.copy(this.look);
    // (shaken: a quick wobble of the eye and where it looks, dying away)
    if (this.jolt > 1e-3) {
      this.joltT += dt;
      const j = this.jolt * COMFORT.shake, t = this.joltT * 31;
      this.camera.position.x += Math.sin(t) * j; this.camera.position.y += Math.sin(t * 1.37 + 1) * j * 0.6; this.camera.position.z += Math.sin(t * 0.83 + 2) * j;
      A.y += Math.sin(t * 1.13 + 3) * j * 0.4;
      this.jolt *= Math.exp(-dt * 5);
    } else this.jolt = 0;
    this.camera.lookAt(A);
    // (last of all, about where it is and what it looks at: the car's still in the middle)
    const f = this.feel;
    f.update(dt, speed, yaw, this.loose, COMFORT.shake * s);
    // (in under braking; never further back than it's framed)
    if (f.off < 0) this.camera.position.addScaledVector(dir, (this.dist - this.near) * f.off);
    this.camera.position.y += f.lift;
    this.camera.rotateZ(f.roll);
    this.camera.rotateX(f.pitch);
    this.camera.rotateY(f.yaw);
    if (Math.abs(this.camera.fov - fov) > 1e-3) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.placed = true;
  }

  /**
   * Getting in or out, the look left alone: if it's from over the far side of the vehicle or from
   * ahead of it, gently round to the driver's side, where the door and
   * whoever's at it can be seen; sat down, on toward behind. From anywhere on that side, it stays.
   */
  private settle(dt: number, s: number | null): void {
    let off = 0, up = 0;
    if (s !== null) {
      const from = -wrap(this.lookYaw), most = 2.0 - 1.1 * THREE.MathUtils.smoothstep(s, 0.4, 1);
      // (from the far side, by the tail or by the nose, whichever's nearer)
      const byTail = 0.1 - from, byNose = most - from - (from < 0 ? Math.PI * 2 : 0);
      off = from >= 0.1 && from <= most ? 0 : from > most ? byNose : byTail < -byNose ? byTail : byNose;
      const tilt = PITCH + this.lookPitch;
      up = THREE.MathUtils.clamp(tilt, 0.1, 0.6) - tilt;
    }
    // (gathering way and losing it: and losing it still once they've sat down)
    const k = 1 - Math.exp(-dt * 2.5);
    this.drift += (THREE.MathUtils.clamp(off * 1.1, -0.5, 0.5) - this.drift) * k;
    this.driftUp += (THREE.MathUtils.clamp(up * 0.8, -0.3, 0.3) - this.driftUp) * k;
    this.lookYaw -= this.drift * dt;
    this.lookPitch += this.driftUp * dt;
  }
}

const A = new THREE.Vector3();

/** an angle within half a turn of 0 */
function wrap(a: number): number {
  return a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
}

/** the higher of two heights, one easing into the other within `soft` m of each other */
function higher(a: number, b: number, soft: number): number {
  const h = Math.max(0, soft - Math.abs(a - b));
  return Math.max(a, b) + (h * h) / (4 * soft);
}

/**
 * How high over the vehicle's ground the camera must be at (x, z) to be out of its body: over its
 * roof within it, falling away to nothing by a metre outside it (so going round close by, it rises
 * over the vehicle as an operator would, and never jumps).
 */
function over(b: Outside, at: THREE.Vector3, yaw: number, x: number, z: number): number {
  const c = Math.cos(yaw), s = Math.sin(yaw), dx = x - at.x, dz = z - at.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c - b.mid;
  const out = Math.hypot(Math.max(0, Math.abs(lx) - b.width / 2), Math.max(0, Math.abs(lz) - b.length / 2));
  return (b.top + 0.3) * (1 - THREE.MathUtils.smoothstep(out, 0.3, 1.1));
}
