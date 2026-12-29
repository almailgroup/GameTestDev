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
 * In the real-size world (`runs`) they keep a timetable of their own, whoever's aboard: they lie a while at the piers, then both cross
 * at once, at a ferry's own pace, on the moving sea, with passengers. Come near a pier with no boat in sight and one's on its way.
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
/** with nobody of ours aboard, how soon one's in once somebody's by its pier, s */
export const DUE = 160;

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
  /** as it's drawn; its pace and its turning, m/s, rad/s */
  at3: THREE.Vector3; rot: THREE.Quaternion; v: number; turning: number; was: Pose; /** how it lies on the waves: height, pitch, roll, and how fast each is changing */ lie: [number, number, number]; rate: [number, number, number]; way: number;
}
/** the real-size world's: how they run by themselves, and what they're seen as */
export interface Runs {
  /** how long they lie at the piers, s; the pace with nobody of ours aboard, m/s */
  dwell: number; pace: number;
  /** the sea's moving surface */
  surface(x: number, z: number): number;
  /** the boat's shape; where a passenger stands on its deck */
  shape(k: Kit): [number, number, number];
  /** what else is on it */
  dress?(n: number): THREE.Object3D[];
  /** whether something's in its way just ahead: it waits */
  blocked?(b: Pose, v: number): boolean;
  /** seen from how far, m */
  seen: number;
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
  runs?: Runs;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, "YXZ"), _v = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);

export class Ferry {
  readonly boats: Boat[] = [];
  /** the boat the player's on */
  private ride: Boat | null = null;
  private fast = false;
  private near = -1; /** at that pier's end, with no boat in */ private waits = -1;
  private clock = 0;
  private readonly prompt = document.createElement("div");
  private promptKey = "";
  private readonly deck: THREE.Vector3;

  constructor(private readonly o: FerryOptions, readonly piers: [PierSpot, PierSpot]) {
    let spot: [number, number, number] = [0, 5.1, -12.6];
    const geometry = Kit.geometry(k => { spot = o.runs ? o.runs.shape(k) : ferryBoat(k); }), material = Kit.material();
    piers.forEach((p, i) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `ferry ${i + 1}`;
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = true;
      if (o.runs?.dress) mesh.add(...o.runs.dress(i + 1));
      o.scene.add(mesh);
      const b = berthOf(p);
      this.boats.push({ mesh, at: i, trip: null, t: 0, pose: { x: b.x, z: b.z, yaw: b.yaw }, turnAround: false, phase: i * 2.1, at3: new THREE.Vector3(b.x, 0, b.z), rot: new THREE.Quaternion(), v: 0, turning: 0, was: { x: b.x, z: b.z, yaw: b.yaw }, lie: [0, 0, 0], rate: [0, 0, 0], way: 1 });
    });
    this.deck = new THREE.Vector3(...spot); this.lies = o.runs?.dwell ?? 0;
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
    this.clock += dt; this.waits = -1;
    const pressed = game && (input.tapped("KeyE") || input.padTapped("Y"));
    if (this.ride) {
      if (pressed) { this.fast = !this.fast; this.o.toast(this.fast ? "Speeding up the crossing" : "Crossing at the ferry's own pace"); }
      this.near = -1;
    } else {
      this.fast = false;
      const p = player.character.root.position;
      const onFeet = !player.active && player.gettingUp <= 0 && player.body.ground !== "air";
      this.near = -1;
      if (game && !busy && onFeet) this.piers.forEach((pier, i) => { if (atBoarding(pier, p.x, p.y, p.z)) { if (this.docked(i)) this.near = i; else if (this.o.runs) this.waits = i; } });
      if (pressed && this.near >= 0) this.board(this.near);
    }
    const rate = this.ride && this.fast ? FAST : 1; if (this.o.runs) this.run(dt * rate, this.o.runs, player.character.root.position);
    for (const b of this.boats) {
      if (!b.trip) continue;
      // (it doesn't run anyone down: it eases off till they're out of the way)
      const wait = this.o.runs?.blocked?.(b.pose, b.v); { const to = (wait ? 0 : 1) - b.way, step = (dt * (wait ? 1.7 : 1.1)) / (this.o.runs?.pace ?? 1); b.way += Math.max(-step, Math.min(step, to)); } b.t += dt * rate * (this.o.runs ? b.way : 1);
      b.trip.at(Math.min(b.t, b.trip.duration), b.pose);
      if (b.t >= b.trip.duration) this.arrive(b);
    }
    this.showPrompt();
  }

  /** On board the boat at `pier`: it leaves at once (and the other leaves the other end). */
  board(pier: number): void {
    const b = this.docked(pier);
    if (!b || this.ride) return;
    const other = 1 - pier, { player, world, runs } = this.o, o = this.boats.find(x => x !== b)!;
    if (runs) this.lies = Math.min(this.lies, 7); else {
      this.sail(b, other);
      if (!o.trip && o.at === other) this.sail(o, pier);
      else if (o.trip && o.at === other) o.turnAround = true;
    }
    // the body handed to the boat: its physics put away, the body itself stood on the deck
    for (const part of player.rag.ragdoll.parts) world.setLayer(part.body, LAYER_GHOST);
    for (const part of player.rag.ragdoll.parts) world.bodies.DeactivateBody(part.body.GetID());
    player.character.play("M_Neutral_Stand_Idle_Loop", 0.3);
    this.ride = b;
    this.fast = false;
    const mins = Math.round(this.way(pier, true).duration / 60);
    this.o.toast(`All aboard for ${this.piers[other].name}: about ${mins} minutes`);
  }

  private sail(b: Boat, to: number): void {
    // (each keeps to its own side of the way: the boats pass well apart)
    b.trip = this.way(b.at, !this.o.runs || this.ride !== null); b.way = 1;
    b.at = to;
    b.t = 0;
    b.turnAround = false;
  }

  /** the crossing from that pier; `ours`: with the player aboard one of them */
  private way(from: number, ours: boolean): Voyage { const cruise = ours ? this.o.cruise ?? CRUISE : this.o.runs!.pace, key = `${from}|${cruise}`; let v = this.ways.get(key); if (!v) this.ways.set(key, v = new Voyage(this.piers[from]!, this.piers[1 - from]!, 1, cruise)); return v; }
  private readonly ways = new Map<string, Voyage>();
  /** how long yet till they leave, s (both lying) */
  private lies = 0;
  /** The timetable: both lie, both leave, both come in; and with the player near a pier, no boat in sight and none due, one's a couple of minutes off. */
  private run(dt: number, r: Runs, me: { x: number; z: number }): void {
    const [a, b] = this.boats as [Boat, Boat]; if (!a.trip && !b.trip) { if ((this.lies -= dt) <= 0) { this.lies = r.dwell; this.sail(a, 1 - a.at); this.sail(b, 1 - b.at); } return; }
    if (this.ride || a.t < 40 || b.t < 40) return; const near = this.piers.findIndex(p => Math.hypot(p.x - me.x, p.z - me.z) < 900); if (near < 0) return; const c = this.boats.find(q => q.at === near)!; if (!c.trip || c.trip.duration - c.t < DUE) return;
    // (put on from where nobody can see it, the other as well)
    const t = c.trip.duration - DUE; if (this.boats.some(q => Math.hypot(q.pose.x - me.x, q.pose.z - me.z) < r.seen + 50)) return; for (const q of this.boats) if (q.trip) q.t = Math.min(q.trip.duration - 1, Math.max(q.t, t)); this.fresh = true;
  }
  private fresh = true;
  /** when there's next a boat at that pier, s (0: there is one now) */
  due(pier: number): number { if (this.docked(pier)) return 0; const c = this.boats.find(q => q.at === pier), r = this.o.runs; if (!c?.trip) return 0; const left = c.trip.duration - c.t; if (!r) return left;
    // (sooner than that: once the last one's out of sight, `run` has the next one on its way in)
    const p = this.piers[pier]!, gone = Math.max(40 - c.t, ...this.boats.map(q => (r.seen + 50 - Math.hypot(q.pose.x - p.x, q.pose.z - p.z)) / r.pace)); return Math.min(left, Math.max(0, gone) + DUE); }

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
      const { x, z, yaw } = b.pose, t = this.clock + b.phase; if (this.o.runs) { this.float(b, dt, this.o.runs); continue; }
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

  /** on the sea as it is: five places along and across it, and a big boat's slow way of following them */
  private float(b: Boat, dt: number, r: Runs): void {
    const { x, z, yaw } = b.pose, s = Math.sin(yaw), c = Math.cos(yaw), me = this.o.player.character.root.position, jump = this.fresh || Math.hypot(x - b.was.x, z - b.was.z) > 60, far = Math.hypot(x - me.x, z - me.z); b.mesh.visible = far < r.seen;
    if (dt > 0) { const v = jump ? 0 : ((x - b.was.x) * s + (z - b.was.z) * c) / dt, w = jump ? 0 : wrap(yaw - b.was.yaw) / dt, e = 1 - Math.exp(-dt * 3); b.v += (v - b.v) * e; b.turning += (w - b.turning) * e; b.was.x = x; b.was.z = z; b.was.yaw = yaw; }
    if (far < 700) { const h = (f: number, q: number) => r.surface(x + s * f + c * q, z + c * f - s * q), bow = h(11, 0), aft = h(-11, 0), port = h(0, 3.4), star = h(0, -3.4), want = [(bow + aft + port + star + h(0, 0)) / 5 * 0.8, -Math.atan((bow - aft) / 22) * 0.7 - 0.012 * Math.min(1, b.v / 15), -Math.atan((port - star) / 6.8) * -0.45 + b.turning * b.v * 0.02], stiff = [2.6, 1.7, 1.9]; for (let i = 0, d = Math.min(0.05, dt); i < 3; i++) { const k = stiff[i]!; b.rate[i] += ((want[i]! - b.lie[i]!) * k * k - 2 * 0.55 * k * b.rate[i]!) * d; b.lie[i] += b.rate[i]! * d; } }
    b.at3.set(x, b.lie[0], z); b.rot.setFromEuler(_e.set(b.lie[1], yaw, b.lie[2], "YXZ")); b.mesh.matrix.compose(b.at3, b.rot, _one); b.mesh.matrixWorldNeedsUpdate = true; if (b === this.boats[1]) this.fresh = false;
  }

  private showPrompt(): void {
    const device = this.o.input.lastDevice === "controller" ? handKind() : this.o.input.lastDevice, pad = this.o.input.lastDevice === "controller";
    const soon = !this.ride && this.near < 0 && this.waits >= 0, wait = soon ? Math.max(1, Math.round(this.due(this.waits) / 60)) : 0, what = soon ? `soon${wait}` : this.ride ? (this.fast ? "slow" : "fast") : this.near >= 0 ? `board${this.near}` : "";
    const key = what ? `${what}|${device}` : "";
    if (key === this.promptKey) return;
    this.promptKey = key;
    this.prompt.hidden = !what;
    if (!what) return;
    if (soon) { this.prompt.innerHTML = `The next ferry to ${this.piers[1 - this.waits]!.name} is in ${wait <= 1 ? "about a minute" : `about ${wait} minutes`}`; return; }
    const to = this.near >= 0 ? this.piers[1 - this.near].name : "";
    const act = this.ride ? (this.fast ? "cross at the ferry's pace" : "speed up the crossing") : `board the ferry to ${to}`;
    this.prompt.innerHTML = pad ? `${handIcon("Y")} ${act}` : device === "touch" ? `Tap <b>${this.ride ? "Hurry" : "Get in"}</b> to ${act}` : `Press <kbd>E</kbd> to ${act}`;
  }
}
