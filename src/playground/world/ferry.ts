import * as THREE from "three";
import { Kit } from "../../world/kit/Kit";
import { ferryBoat } from "../../world/kit/lib/places";
import type { PierSpot } from "../../world/kuwait/metro/places";
import { LAYER_FOLLOW, LAYER_GHOST, type PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import type { Input } from "../../engine/core/Input";
import type { Player } from "../../engine/player/Player";
import type { FollowCamera } from "../../engine/core/FollowCamera";
import { handIcon, handKind } from "../ui/padIcons";

/**
 * The Failaka ferry: two boats, one waiting at each end (the Ras Salmiya pier by the Scientific
 * Center, and Failaka's pier at Az-Zour), stern to the pier's end, bows out to sea.
 *
 * Boarding is a ride, not a walk on a moving deck: at the end of the pier (E, Y, or the touch
 * screen's Get in button) the player's body is handed to the boat (its physics put away, as the
 * drive code does for a driver), stood on the open upper deck, idling, carried with the boat and
 * looking about with the camera as usual; the ferry pulls out, crosses (about four and a half
 * minutes; E again runs the crossing eight times faster), swings round off the other pier, backs
 * in, and the player is set down on that pier with their body back. The other boat leaves the
 * other end at the same time on its own lane, so there's always one waiting at each end.
 *
 * The voyage itself (`Voyage`) is plain arithmetic: the way out (a curve from one berth to a point
 * off the other pier), the swing round, the backing in; the boats' and the rider's poses come from it.
 */

/** from the boat's middle back to the pier's end, m (it's 34 m long: its stern a metre off the fenders) */
export const STERN_GAP = 18;
/** how far off the pier it turns round before backing in, m */
export const TURN_OFF = 70;
/** cruising speed, m/s (the map's sea is 40 times smaller than life: this is a fast ferry's hour in 5 minutes) */
export const CRUISE = 24;
/** how fast it gets up to speed and slows, m/s² */
export const ACCEL = 1;
/** the swing round off the pier, s */
export const TURN_TIME = 14;
/** backing in, m/s and m/s² */
export const BACK = 2.5;
const BACK_ACCEL = 0.4;
/** the crossing run faster, while asked */
export const FAST = 8;

export interface Pose { x: number; z: number; yaw: number }
export interface Berth { x: number; z: number; yaw: number; dir: [number, number]; end: [number, number] }

/** Where the boat lies at a pier: its middle, the way it faces (out to sea), and the pier's end. */
export function berthOf(p: PierSpot): Berth {
  const [dx, dz] = p.dir, ex = p.x + dx * p.len, ez = p.z + dz * p.len;
  return { x: ex + dx * STERN_GAP, z: ez + dz * STERN_GAP, yaw: Math.atan2(dx, dz), dir: [dx, dz], end: [ex, ez] };
}

/** Distance along a run that speeds up at `a` to `v`, cruises, and slows at `a` to a stop at `S`: s(t), and its time. */
export function trapezoid(S: number, v: number, a: number): { T: number; at: (t: number) => number } {
  // (too short to reach full speed: up half way, down the other half)
  const vm = Math.min(v, Math.sqrt(S * a));
  const tr = vm / a, sr = 0.5 * a * tr * tr, cruise = (S - 2 * sr) / vm;
  const T = 2 * tr + cruise;
  return {
    T,
    at: t => {
      if (t <= 0) return 0;
      if (t >= T) return S;
      if (t < tr) return 0.5 * a * t * t;
      if (t < tr + cruise) return sr + vm * (t - tr);
      const u = T - t;
      return S - 0.5 * a * u * u;
    },
  };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** the seaward end of a harbour's way out (`from` itself, none), and the way it's heading there */
function seaward(from: [number, number], dir: [number, number], out: readonly (readonly [number, number])[]): [number, number, number, number] {
  if (!out.length) return [from[0], from[1], dir[0], dir[1]];
  const p = out[out.length - 1]!, q = out[out.length - 2] ?? from, dx = p[0] - q[0], dz = p[1] - q[1], l = Math.hypot(dx, dz) || 1;
  return [p[0], p[1], dx / l, dz / l];
}
/** a line's corners rounded off, its ends kept: a boat's turns */
function rounded(line: readonly (readonly [number, number])[]): [number, number][] {
  let p = line.map(q => [q[0], q[1]] as [number, number]);
  for (let n = 0; n < 4; n++) p = [p[0]!, ...p.slice(1).flatMap((b, i) => { const a = p[i]!; return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]] as [number, number][]; }), p[p.length - 1]!];
  return p;
}

/**
 * One crossing, from one pier's berth to the other's: out along a curve to a point off the far pier
 * (arriving bows first), a swing round there, then backing in to the berth. `lane`: +1 or −1, which
 * side of the straight line between the two the way bows out to (both boats keeping to the same
 * hand, the two ways keep apart).
 */
export class Voyage {
  readonly from: Berth;
  readonly to: Berth;
  /** the curve's points, and the distance along it at each */
  private readonly pts: [number, number][] = [];
  private readonly dist: number[] = [];
  private readonly run: ReturnType<typeof trapezoid>;
  private readonly back: ReturnType<typeof trapezoid>;
  /** where it turns, and the way it faces arriving there */
  private readonly turnAt: [number, number];
  private readonly turnFrom: number;
  private readonly turnBy: number;
  /** how long each part takes, s, and the whole */
  readonly times: { run: number; turn: number; back: number };
  readonly duration: number;
  /** the curve's length, m */
  readonly length: number;

  constructor(from: PierSpot, to: PierSpot, lane = 1, cruise = CRUISE) {
    const a = this.from = berthOf(from), b = this.to = berthOf(to);
    const tx = b.end[0] + b.dir[0] * TURN_OFF, tz = b.end[1] + b.dir[1] * TURN_OFF;
    this.turnAt = [tx, tz];
    // (from a pier in a harbour, first out by its mouth; to one, in by it: the open-sea curve runs from mouth to mouth)
    const outA = from.out ?? [], outB = to.out ?? [];
    const [ax, az, adx, adz] = seaward([a.x, a.z], a.dir, outA), [bx, bz, bdx, bdz] = seaward([tx, tz], b.dir, outB);
    const L = Math.hypot(bx - ax, bz - az);
    // (the lane: the middle of the way pushed off to one side, its ends left as they are; each boat
    // keeps to its own side, so the two pass well apart)
    const cx = (bx - ax) / L, cz = (bz - az) / L, off = lane * Math.min(260, L * 0.05);
    const p1: [number, number] = [ax + adx * L * 0.3, az + adz * L * 0.3];
    const p2: [number, number] = [bx + bdx * L * 0.3, bz + bdz * L * 0.3];
    const N = 256;
    let s = 0;
    const put = (p: [number, number]) => {
      if (this.pts.length) { const l = this.pts[this.pts.length - 1]!; s += Math.hypot(p[0] - l[0], p[1] - l[1]); }
      this.pts.push(p);
      this.dist.push(s);
    };
    if (outA.length) rounded([[a.x, a.z], ...outA]).slice(0, -1).forEach(put);
    for (let i = 0; i <= N; i++) {
      const t = i / N, u = 1 - t;
      const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t, bump = 16 * t * t * u * u * off;
      const p: [number, number] = [w0 * ax + w1 * p1[0] + w2 * p2[0] + w3 * bx + cz * bump, w0 * az + w1 * p1[1] + w2 * p2[1] + w3 * bz - cx * bump];
      put(p);
    }
    if (outB.length) rounded([[tx, tz], ...outB]).reverse().slice(1).forEach(put);
    this.length = s;
    this.run = trapezoid(s, cruise, ACCEL);
    // arriving bows to the pier, it swings round (the shorter way) to face out to sea again
    this.turnFrom = b.yaw + Math.PI;
    this.turnBy = wrap(b.yaw - this.turnFrom) || Math.PI * lane;
    this.back = trapezoid(TURN_OFF - STERN_GAP, BACK, BACK_ACCEL);
    this.times = { run: this.run.T, turn: TURN_TIME, back: this.back.T };
    this.duration = this.run.T + TURN_TIME + this.back.T;
  }

  /** what it's doing at `t` s into the crossing */
  phase(t: number): "run" | "turn" | "back" | "done" {
    if (t < this.times.run) return "run";
    if (t < this.times.run + this.times.turn) return "turn";
    return t < this.duration ? "back" : "done";
  }

  /** where it is at `t` s into the crossing */
  at(t: number, out: Pose = { x: 0, z: 0, yaw: 0 }): Pose {
    const { run, turn } = this.times;
    if (t < run) {
      const s = this.run.at(t);
      // (the point that far along the curve, and the way it's heading there)
      let lo = 0, hi = this.dist.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.dist[m]! < s) lo = m; else hi = m; }
      const d0 = this.dist[lo]!, d1 = this.dist[hi]!, k = d1 > d0 ? (s - d0) / (d1 - d0) : 0;
      const p0 = this.pts[lo]!, p1 = this.pts[hi]!;
      out.x = p0[0] + (p1[0] - p0[0]) * k;
      out.z = p0[1] + (p1[1] - p0[1]) * k;
      out.yaw = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      return out;
    }
    if (t < run + turn) {
      const u = (t - run) / turn, e = u * u * (3 - 2 * u);
      out.x = this.turnAt[0];
      out.z = this.turnAt[1];
      out.yaw = wrap(this.turnFrom + this.turnBy * e);
      return out;
    }
    // backing in: astern, towards the pier, facing out to sea
    const b = this.to, s = this.back.at(t - run - turn);
    out.x = this.turnAt[0] - b.dir[0] * s;
    out.z = this.turnAt[1] - b.dir[1] * s;
    out.yaw = b.yaw;
    return out;
  }
}

/**
 * Is a point at the end of a pier, where the boat's boarded: on its deck, within the last 16 m of it
 * (or just past its end, on the boat's stern)?
 */
export function atBoarding(p: PierSpot, x: number, y: number, z: number): boolean {
  const [dx, dz] = p.dir, rx = x - p.x, rz = z - p.z;
  const along = rx * dx + rz * dz, across = Math.abs(rx * dz - rz * dx);
  return along > p.len - 16 && along < p.len + 3 && across < 5 && Math.abs(y - p.top) < 1.6;
}

/** Where someone's put down coming off the boat: on the pier, a few metres in from its end, facing the shore. */
export function landingOf(p: PierSpot): Pose & { y: number } {
  const [dx, dz] = p.dir;
  return { x: p.x + dx * (p.len - 6), y: p.top + 0.02, z: p.z + dz * (p.len - 6), yaw: Math.atan2(-dx, -dz) };
}

interface Boat {
  mesh: THREE.Mesh;
  /** the pier it's at, or heading for */
  at: number;
  trip: Voyage | null;
  t: number;
  pose: Pose;
  /** leave again once in (the other boat's coming here) */
  turnAround: boolean;
  phase: number;
}

export interface FerryOptions {
  scene: THREE.Scene;
  world: PhysicsWorld;
  stage: HTMLElement;
  input: Input;
  player: Player;
  follow: FollowCamera;
  toast: (text: string) => void;
  /** the sea's height there */
  seaAt: (x: number, z: number) => number;
  /** cruising speed, m/s (default CRUISE: the small world's) */
  cruise?: number;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, "YXZ"), _v = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);

export class Ferry {
  readonly boats: Boat[] = [];
  /** the boat the player's on */
  private ride: Boat | null = null;
  private fast = false;
  private near = -1;
  private clock = 0;
  private readonly prompt = document.createElement("div");
  private promptKey = "";
  private readonly deck: THREE.Vector3;

  constructor(private readonly o: FerryOptions, readonly piers: [PierSpot, PierSpot]) {
    let spot: [number, number, number] = [0, 5.1, -12.6];
    const geometry = Kit.geometry(k => { spot = ferryBoat(k); });
    this.deck = new THREE.Vector3(...spot);
    const material = Kit.material();
    piers.forEach((p, i) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `ferry ${i + 1}`;
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = true;
      o.scene.add(mesh);
      const b = berthOf(p);
      this.boats.push({ mesh, at: i, trip: null, t: 0, pose: { x: b.x, z: b.z, yaw: b.yaw }, turnAround: false, phase: i * 2.1 });
    });
    this.prompt.className = "drive-prompt";
    this.prompt.hidden = true;
    o.stage.append(this.prompt);
  }

  /** Is the player on board? */
  get riding(): boolean { return this.ride !== null; }
  /** Is the boarding prompt showing (or the speed-up one, on board)? */
  get prompting(): boolean { return this.near >= 0 || this.ride !== null; }

  /** the boat docked at a pier, if one is */
  docked(pier: number): Boat | null {
    return this.boats.find(b => b.at === pier && !b.trip) ?? null;
  }

  /**
   * Once a frame: the boarding prompt and boarding (E, Y), speeding the crossing up (E, Y again),
   * the boats moving. `game`: the game has the controls; `busy`: the player can't board now
   * (driving, by a car's door, the phone out, knocked over).
   */
  update(dt: number, game: boolean, busy: boolean): void {
    const { input, player } = this.o;
    this.clock += dt;
    const pressed = game && (input.tapped("KeyE") || input.padTapped("Y"));
    if (this.ride) {
      if (pressed) { this.fast = !this.fast; this.o.toast(this.fast ? "Speeding up the crossing (E to slow)" : "Crossing at the ferry's own pace"); }
      this.near = -1;
    } else {
      this.fast = false;
      const p = player.character.root.position;
      const onFeet = !player.active && player.gettingUp <= 0 && player.body.ground !== "air";
      this.near = -1;
      if (game && !busy && onFeet) this.piers.forEach((pier, i) => { if (this.docked(i) && atBoarding(pier, p.x, p.y, p.z)) this.near = i; });
      if (pressed && this.near >= 0) this.board(this.near);
    }
    const rate = this.ride && this.fast ? FAST : 1;
    for (const b of this.boats) {
      if (!b.trip) continue;
      b.t += dt * rate;
      b.trip.at(Math.min(b.t, b.trip.duration), b.pose);
      if (b.t >= b.trip.duration) this.arrive(b);
    }
    this.showPrompt();
  }

  /** On board the boat at `pier`: it leaves at once (and the other leaves the other end). */
  board(pier: number): void {
    const b = this.docked(pier);
    if (!b || this.ride) return;
    const other = 1 - pier, { player, world } = this.o;
    this.sail(b, other);
    const o = this.boats.find(x => x !== b)!;
    if (!o.trip && o.at === other) this.sail(o, pier);
    else if (o.trip && o.at === other) o.turnAround = true;
    // the body handed to the boat: its physics put away, the body itself stood on the deck
    for (const part of player.rag.ragdoll.parts) world.setLayer(part.body, LAYER_GHOST);
    for (const part of player.rag.ragdoll.parts) world.bodies.DeactivateBody(part.body.GetID());
    player.character.play("M_Neutral_Stand_Idle_Loop", 0.3);
    this.ride = b;
    this.fast = false;
    const mins = Math.round(b.trip!.duration / 60);
    this.o.toast(`All aboard for ${this.piers[other].name}: about ${mins} minutes (E to speed up)`);
  }

  private sail(b: Boat, to: number): void {
    // (each keeps to its own side of the way: the boats pass well apart)
    b.trip = new Voyage(this.piers[b.at]!, this.piers[to]!, 1, this.o.cruise ?? CRUISE);
    b.at = to;
    b.t = 0;
    b.turnAround = false;
  }

  private arrive(b: Boat): void {
    b.trip = null;
    const berth = berthOf(this.piers[b.at]!);
    b.pose.x = berth.x; b.pose.z = berth.z; b.pose.yaw = berth.yaw;
    if (this.ride === b) this.getOff(true);
    if (b.turnAround) this.sail(b, 1 - b.at);
  }

  /** Off the boat: onto the pier it's at (`land`), or just the body back (being moved elsewhere). */
  private getOff(land: boolean): void {
    const b = this.ride;
    if (!b) return;
    this.ride = null;
    this.fast = false;
    const { player, world, follow } = this.o;
    for (const part of player.rag.ragdoll.parts) world.setLayer(part.body, LAYER_FOLLOW);
    if (!land) return;
    const pier = this.piers[b.at]!, l = landingOf(pier), at = new THREE.Vector3(l.x, l.y, l.z);
    player.respawn(at, l.yaw);
    player.character.root.position.copy(at);
    follow.snapBehind(at, l.yaw, player.params.height / 100);
    this.o.toast(`Welcome to ${pier.name}`);
  }

  /** Being moved elsewhere (teleported, landed from hover mode): off the boat, wherever it is. */
  abandon(): void {
    this.getOff(false);
  }

  /** Each frame, drawing: the boats on the water, the player on the deck (instead of the player's own frame). */
  pose(dt: number): void {
    for (const b of this.boats) {
      const { x, z, yaw } = b.pose, t = this.clock + b.phase;
      const sea = this.o.seaAt(x, z);
      // (riding the swell: a little heave, roll and pitch)
      _e.set(0.006 * Math.sin(t * 0.63), yaw, 0.014 * Math.sin(t * 0.81), "YXZ");
      _q.setFromEuler(_e);
      _v.set(x, sea + 0.12 * Math.sin(t * 1.1), z);
      b.mesh.matrix.compose(_v, _q, _one);
      b.mesh.matrixWorldNeedsUpdate = true;
    }
    const b = this.ride;
    if (!b) return;
    const c = this.o.player.character;
    _m.copy(b.mesh.matrix);
    c.root.position.copy(this.deck).applyMatrix4(_m);
    c.root.rotation.set(0, b.pose.yaw, 0);
    this.o.player.move.heading = b.pose.yaw;
    c.root.updateMatrixWorld(true);
    c.play("M_Neutral_Stand_Idle_Loop", 0.3);
    c.update(dt);
  }

  private showPrompt(): void {
    const device = this.o.input.lastDevice === "controller" ? handKind() : this.o.input.lastDevice, pad = this.o.input.lastDevice === "controller";
    const what = this.ride ? (this.fast ? "slow" : "fast") : this.near >= 0 ? `board${this.near}` : "";
    const key = what ? `${what}|${device}` : "";
    if (key === this.promptKey) return;
    this.promptKey = key;
    this.prompt.hidden = !what;
    if (!what) return;
    const to = this.near >= 0 ? this.piers[1 - this.near].name : "";
    const act = this.ride ? (this.fast ? "cross at the ferry's pace" : "speed up the crossing") : `board the ferry to ${to}`;
    this.prompt.innerHTML = pad ? `${handIcon("Y")} ${act}` : device === "touch" ? `Tap <b>Get in</b> to ${act}` : `Press <kbd>E</kbd> to ${act}`;
  }
}
