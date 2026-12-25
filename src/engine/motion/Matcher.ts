import * as THREE from "three";
import { DIMS, MotionDatabase, rigOf, rootAt, FUTURE } from "./Database";
import { moveSpring, turnSpring, wrapAngle, type Mover, type Turner } from "./Spring";

/** (√(x² + z²): Math.hypot minds overflow, and leaves a boxed number behind it every time) */
const flat = (x: number, z: number): number => Math.sqrt(x * x + z * z);

/**
 * Motion matching, as Unreal's Game Animation Sample moves its characters: there's no state machine
 * picking "start", "loop", "stop" or "turn". Instead a simple simulation says where the controls
 * want the character to be over the next second (springs on its velocity and facing), and ten times
 * a second the database is searched for the frame whose own next second goes there most like that,
 * from a pose most like the one now. The clip plays on from that frame, and its own root motion
 * moves the character (pulled gently toward the simulation, so the controls are always obeyed).
 *
 * Everything here is in metres and radians in the world; the database is in the skeleton's own
 * units, so a body `scale` times bigger covers `scale` times the ground.
 */

export interface MatchTuning {
  /** how quickly the simulated velocity reaches what's asked for (half-life, s): a walk ... */
  moveHalflife: number;
  /** ... and a run (as quickly as the start clips get going) */
  runHalflife: number;
  /** from this speed (m/s, skeleton units) up, the run's half-life */
  runFrom: number;
  /** how quickly the simulated facing turns to what's asked for (half-life, s) */
  turnHalflife: number;
  /** seconds between searches */
  searchEvery: number;
  /** how much better (in cost) another frame must be to leave the one playing */
  stickiness: number;
  /** how quickly the body is drawn to the simulation (half-life, s) */
  pullHalflife: number;
  /** how quickly the body's facing is drawn to the simulation's (half-life, s) */
  turnPullHalflife: number;
  /** cost added to looping clips (negative: preferred), so steady movement settles into a loop */
  loopBias: number;
  /** furthest the simulation may get ahead of the body (m, before scaling) */
  maxGap: number;
  /** blend time when the search jumps to another frame (s) */
  blend: number;
  /** and how long the pace of the frame before lasts into it (s, to a third) */
  carry: number;
}

export const MATCH: MatchTuning = {
  moveHalflife: 0.15,
  runHalflife: 0.25,
  runFrom: 3.2,
  turnHalflife: 0.16,
  searchEvery: 0.1,
  stickiness: 0.2,
  pullHalflife: 2,
  turnPullHalflife: 0.3,
  loopBias: -1.5,
  maxGap: 0.45,
  blend: 0.25,
  carry: 0.08,
};

/** the clips somebody only stands in */
const IDLE = /(Stand|Crouch)_Idle_Loop/;

/** the sample's two styles of moving */
export type MoveStyle = "Neutral" | "Relaxed";
/** facing where you go, or facing one way (aiming) and going any way */
export type MoveMode = "orient" | "strafe";

const isGasp = (c: THREE.AnimationClip) => (c.userData as { source?: string }).source === "ue-gasp";
/** the strafing sets (going sideways and backwards, facing one way) */
const STRAFE_SETS = /_(Box|Diamond|Hourglass|Prism|Circle_Strafe|Loop_Strafe|Shuffle|Pivot)_/;
/** directional starts, stops and loops other than forward */
const NOT_FORWARD = /_(Loop|Start|Stop)_(?!F(_|$))/;
/** clips that are about turning to face where you go (not for strafing) */
const ORIENTING = /_(Arc|Spin|Reface|Turn)_|_Turn_[LR]_\d/;

/** the clips standing locomotion is matched from, in a style, facing where it goes or strafing */
export function locomotionClips(clips: Iterable<THREE.AnimationClip>, style: MoveStyle = "Neutral", mode: MoveMode = "orient"): THREE.AnimationClip[] {
  const out: THREE.AnimationClip[] = [];
  const pre = `M_${style}_`;
  for (const c of clips) {
    if (!isGasp(c) || !c.name.startsWith(pre)) continue;
    const folder = (c.userData as { folder?: string }).folder ?? "";
    const rest = c.name.slice(pre.length);
    if (!/^(Idle|Walk|Run|Sprint)/.test(folder) && !/^(Stand|Walk|Run|Sprint|Transition)_/.test(rest)) continue;
    // (the lean poses, loaded later than the rest, are named like walks and runs: a third of a second of
    // standing still at a lean, which a set made after they'd loaded matched to a body coming to a stop)
    if (folder === "Poses") continue;
    // standing only (crouching is its own set, but getting up from it starts here), and no idle
    // fidgets (they'd be picked at random)
    if ((/Crouch/.test(c.name) && !/Transition_Crouch_to_Stand/.test(c.name)) || /Idle_Break|Idle_turn/.test(c.name)) continue;
    // walking up or down a slope (the Relaxed set has them): leaning into a hill that isn't there,
    // the planted foot sinking below the ground. Nothing here tells flat ground from a slope.
    if (/_Slope_/.test(c.name)) continue;
    // nor the poses filed with the runs (a lean held still): picked for somebody turning on the spot, they froze them in it
    if (/_Poses?_/.test(c.name)) continue;
    // sprinting faces where it goes (the sample has no sideways or backwards sprint)
    if (/Sprint/.test(c.name) && mode === "strafe") continue;
    if (mode === "orient") {
      // facing where it goes (no strafing: walking sideways or backwards, facing one way)
      if (STRAFE_SETS.test(c.name)) continue;
      if (NOT_FORWARD.test(c.name) && !/Reface/.test(c.name)) continue;
      // Round a bend the plain loop is steered, and leant (see Player and Crowd). The sample's arcs, and its loops
      // with the head 20 degrees round, each go round one bend only: on any other the search flicked between them and
      // the loop four times a second, and the legs, forever part way from one stride to another, came down short of
      // the ground and slid
      if (/_Arc_|_Loop_F_[LR]_20/.test(c.name)) continue;
    } else {
      // strafing: every direction, facing one way (turning on the spot to follow the aim is kept)
      if (/_(Arc|Spin|Reface)_/.test(c.name) || /_(Walk|Run)_Turn_/.test(c.name)) continue;
      // nor going round somebody in a ring: a pace or two a second sideways with the feet never still, it was the
      // nearest thing there was to "hardly moving", and whoever stopped walking backwards or sideways went on drifting
      // round in it for a second and a half instead of stopping
      if (/_Circle_Strafe_/.test(c.name)) continue;
    }
    out.push(c);
  }
  return out;
}

/** the clips crouched locomotion is matched from (and going down into a crouch) */
export function crouchClips(clips: Iterable<THREE.AnimationClip>, style: MoveStyle = "Neutral", mode: MoveMode = "orient"): THREE.AnimationClip[] {
  const out: THREE.AnimationClip[] = [];
  const re = new RegExp(`^M_${style}_(Crouch_|Transition_Stand_to_Crouch)`);
  for (const c of clips) {
    if (!isGasp(c) || !re.test(c.name)) continue;
    if (/Idle_Break/.test(c.name)) continue;
    if (mode === "orient") {
      if (STRAFE_SETS.test(c.name)) continue;
      if (NOT_FORWARD.test(c.name) && !/Reface/.test(c.name)) continue;
    } else if (/_(Arc|Spin|Reface)_/.test(c.name) || /_Crouch_Turn_[LR]_\d/.test(c.name)) continue;
    out.push(c);
  }
  return out;
}
void ORIENTING;

const dbs = new WeakMap<object, Map<string, MotionDatabase>>();

/** the sets asked for ahead, still being made */
const ahead: MotionDatabase[] = [];

function databaseOf(kind: "stand" | "crouch", clips: Map<string, THREE.AnimationClip>, skeleton: THREE.Object3D, style: MoveStyle, mode: MoveMode, now: boolean): MotionDatabase | null {
  let m = dbs.get(clips);
  if (!m) dbs.set(clips, (m = new Map()));
  const key = `${kind}/${style}/${mode}`;
  const have = m.get(key);
  if (have) return have;
  const use = (kind === "stand" ? locomotionClips : crouchClips)(clips.values(), style, mode);
  if (use.length <= 20) return null;
  const db = new MotionDatabase(use, rigOf(skeleton), now);
  m.set(key, db);
  if (!now) ahead.push(db);
  return db;
}

/**
 * The matching database for standing or crouched moving, in a style, facing where it goes or
 * strafing: built once per set of clips and shared by every character. Null while its clips haven't
 * loaded (asked again later, it's built then). It takes a good many frames' time to make, all at once
 * here: a set that isn't needed at the start is better asked for with `databaseAhead`.
 */
export function matchDatabase(kind: "stand" | "crouch", clips: Map<string, THREE.AnimationClip>, skeleton: THREE.Object3D, style: MoveStyle = "Neutral", mode: MoveMode = "orient"): MotionDatabase | null {
  const db = databaseOf(kind, clips, skeleton, style, mode, true);
  db?.make();
  return db;
}

/** The same, once it's been made: until then null, and it's being made a little each frame (`makeAhead`). */
export function databaseAhead(kind: "stand" | "crouch", clips: Map<string, THREE.AnimationClip>, skeleton: THREE.Object3D, style: MoveStyle = "Neutral", mode: MoveMode = "orient"): MotionDatabase | null {
  const db = databaseOf(kind, clips, skeleton, style, mode, false);
  return db?.make(0) ? db : null;
}

/** Go on making the sets asked for ahead, for about `ms`. Once a frame. */
export function makeAhead(ms: number): void {
  while (ahead.length && ahead[0]!.make(0)) ahead.shift();
  if (ahead[0]?.make(ms)) ahead.shift();
}

/** The standing-locomotion database for a set of clips (built once, shared by every character). */
export function locomotionDatabase(clips: Map<string, THREE.AnimationClip>, skeleton: THREE.Object3D): MotionDatabase | null {
  return matchDatabase("stand", clips, skeleton);
}

/** The crouched-locomotion database (built once, shared). */
export function crouchDatabase(clips: Map<string, THREE.AnimationClip>, skeleton: THREE.Object3D): MotionDatabase | null {
  return matchDatabase("crouch", clips, skeleton);
}

export interface RootStep {
  /** the body's move this step (world, m) */
  dx: number;
  dz: number;
  /** its turn this step (rad) */
  dyaw: number;
}

const r0 = { x: 0, z: 0, yaw: 0 }, r1 = { x: 0, z: 0, yaw: 0 };

/** how far (radians) the way to go must be from the way the body faces before a turn clip may be chosen */
const TURN_MOVING = 1.0;
const TURN_STANDING = 0.6;
/** seconds a turn clip plays before the search may leave it for another */
const TURN_COMMIT = 0.35;
const turnSets = new WeakMap<MotionDatabase, Uint8Array>();
/** the quickest a body's steered onto its way, beyond what its clip turns it (radians a second) */
const STEER = 6;

/** 1 for each of a database's clips that turns the body (a turn, pivot, reface or spin) */
function turningClips(db: MotionDatabase): Uint8Array {
  let t = turnSets.get(db);
  if (!t) {
    t = new Uint8Array(db.clips.length);
    db.clips.forEach((c, i) => { if (/_(Turn|Reface|Spin|Pivot)_/.test(c.name)) t![i] = 1; });
    turnSets.set(db, t);
  }
  return t;
}

export class MotionMatcher {
  /** the clip playing (index in the database), and how far into it (s) */
  clip = -1;
  time = 0;
  /** the clip's time before the last step, and whether that step jumped (for drawing in between) */
  prevTime = 0;
  jumped = true;
  /** bumped each time the search moves to another frame */
  jumps = 0;
  private readonly foot = { x: 0, z: 0, w: 0 };
  readonly sim: Mover = { x: 0, z: 0, vx: 0, vz: 0, ax: 0, az: 0 };
  readonly face: Turner = { yaw: 0, w: 0 };
  /** what the last search cost (lower is a better match) */
  cost = 0;
  tuning = MATCH;
  private since = Infinity;
  /** seconds since the search last moved to another clip */
  private inClip = 0;
  private readonly query = new Float32Array(DIMS);
  /** the pace of the last step (m/s, world), and what's left of the one before the last change of clip */
  private readonly over = { vx: NaN, vz: NaN, x: 0, z: 0 };
  private lastGoal = { vx: 0, vz: 0, yaw: 0 };

  constructor(public db: MotionDatabase) {}

  /**
   * Match from another set of clips (standing, crouched) from the next step on. The pose playing now is
   * what the first search there starts from, so the change blends from wherever the body is.
   */
  use(db: MotionDatabase, start?: string, hold = 0): void {
    if (db === this.db) return;
    const old = this.db, q = this.query;
    const row = this.clip >= 0 ? old.row(this.clip, this.time) : -1;
    for (let d = 12; d < DIMS; d++) q[d] = db.norm(d, row >= 0 ? old.raw(row, d) : old.mean[d]!);
    this.db = db;
    this.clip = -1;
    this.since = Infinity;
    this.inClip = 0;
    // a clip to begin with (going down into a crouch, standing up), played through for `hold` seconds
    // unless the controls ask for something else
    const first = start !== undefined ? this.find(start) : undefined;
    if (first !== undefined) {
      this.clip = first;
      this.time = this.prevTime = 0;
      this.jumped = true;
      this.jumps++;
      this.hold = hold;
      this.firm = false;
      this.since = 0;
    }
  }
  /** seconds the clip playing is kept without searching (a transition played through) */
  private hold = 0;
  /** a hold the controls don't cut short (a landing) */
  private firm = false;

  /** Play the clip on for `seconds` without searching, whatever the controls ask (a landing). */
  keep(seconds: number): void {
    this.hold = seconds;
    this.firm = true;
  }

  /**
   * The body at (x, z) has been stopped by something that faces (nx, nz): the simulation doesn't go on through it
   * either. Left ahead of the body, inside the wall, it went on asking for a walk towards it, and they walked on the
   * spot. (Its pace is left to die away as it does at any stop, for the search to find the stop that goes with it.)
   */
  blocked(x: number, z: number, nx: number, nz: number): void {
    const s = this.sim, off = (s.x - x) * nx + (s.z - z) * nz;
    if (off < 0) { s.x -= off * nx; s.z -= off * nz; }
  }

  /** a clip by name, or the same move in this set's other style (Neutral ↔ Relaxed) */
  private find(name: string): number | undefined {
    const db = this.db;
    const i = db.byName.get(name);
    if (i !== undefined) return i;
    const m = /^M_(Neutral|Relaxed)_(.*)$/.exec(name);
    return m ? db.byName.get(`M_${m[1] === "Neutral" ? "Relaxed" : "Neutral"}_${m[2]}`) : undefined;
  }

  get clipName(): string {
    return this.clip >= 0 ? this.db.clips[this.clip]!.name : "";
  }

  /** Start over at (x, z) facing `yaw`, standing still, playing `clip` (or the first idle). */
  reset(x: number, z: number, yaw: number, vx = 0, vz = 0, clip?: string, at = 0): void {
    Object.assign(this.sim, { x, z, vx, vz, ax: 0, az: 0 });
    Object.assign(this.face, { yaw, w: 0 });
    Object.assign(this.over, { vx, vz, x: 0, z: 0 });
    const idle = clip ?? this.db.clips.find(c => /(Stand|Crouch)_Idle_Loop/.test(c.name))?.name ?? this.db.clips[0]!.name;
    this.clip = this.find(idle) ?? this.find("M_Neutral_Stand_Idle_Loop") ?? 0;
    this.time = this.prevTime = Math.min(at, this.db.clips[this.clip]!.duration);
    this.since = Infinity;
    this.inClip = 0;
    this.jumped = true;
    // (a hold left over from before, a landing cut short, doesn't carry into this)
    this.hold = 0;
    this.firm = false;
  }

  /** how fast (m/s, skeleton units) a clip's root goes on average */
  clipSpeed(name: string): number {
    const i = this.db.byName.get(name);
    if (i === undefined) return 0;
    const c = this.db.clips[i]!;
    const a = rootAt(c, 0), b = rootAt(c, c.n - 1);
    return flat(b.x - a.x, b.z - a.z) / Math.max(1e-3, (c.n - 1) / c.fps);
  }

  /**
   * One fixed step. `body` is where the character is now; `goal` the velocity (m/s, world) and
   * facing the controls ask for. Writes how the clip's root moves the body this step into `out`,
   * already pulled toward the simulation.
   */
  step(dt: number, body: { x: number; z: number; yaw: number }, goal: { vx: number; vz: number; yaw: number }, scale: number, out: RootStep): RootStep {
    // (no time gone by, the game paused or the ground not in yet: nobody moves, and nothing's chosen that would have to
    // be blended into over no time at all. A clip taken in such a frame left them at no pace and no place, for good)
    if (!(dt > 0) && this.clip >= 0) {
      this.jumped = false; this.prevTime = this.time;
      out.dx = out.dz = out.dyaw = 0;
      return out;
    }
    const t = this.tuning, db = this.db;
    // the simulation: where the controls would take a body that obeyed them perfectly
    const hl = this.halflife(goal, scale);
    moveSpring(this.sim, goal.vx, goal.vz, hl, dt, this.sim);
    turnSpring(this.face, goal.yaw, t.turnHalflife, dt, this.face);
    // ...but never far from where the body really is (a wall stops the body, not the simulation)
    const gx = this.sim.x - body.x, gz = this.sim.z - body.z, gap = flat(gx, gz), most = t.maxGap * scale;
    if (gap > most) { this.sim.x = body.x + (gx / gap) * most; this.sim.z = body.z + (gz / gap) * most; }

    // search: every so often, at once when the controls change sharply, and before a clip runs out
    this.since += dt;
    this.inClip += dt;
    const info = this.clip >= 0 ? db.clips[this.clip]! : null;
    const ending = info && !info.loops && this.time > info.duration - 0.25;
    const changed = flat(goal.vx - this.lastGoal.vx, goal.vz - this.lastGoal.vz) > 0.5 * scale
      || Math.abs(wrapAngle(goal.yaw - this.lastGoal.yaw)) > 0.6;
    this.jumped = false;
    this.hold = Math.max(0, this.hold - dt);
    if (this.hold > 0 && !this.firm && (changed || flat(goal.vx, goal.vz) > 0.3 * scale)) this.hold = 0;
    if (this.hold <= 0) this.firm = false;
    if (this.clip < 0 || (this.hold <= 0 && (this.since >= t.searchEvery || ending || (changed && this.since > 0.03)))) {
      this.since = 0;
      this.lastGoal = { ...goal };
      this.search(body, goal, scale, !!ending);
    }

    // play on, and move the body as the clip's root moves
    const c = db.clips[this.clip]!;
    this.prevTime = this.time;
    const f0 = this.time * c.fps;
    let t1 = this.time + dt;
    rootAt(c, f0, r0);
    rootAt(c, t1 * c.fps, r1);
    if (c.loops) t1 %= c.duration;
    else t1 = Math.min(t1, c.duration);
    this.time = t1;
    // the clip's move, in its own frame at the start of the step, then into the world by the body's facing
    const lx = r1.x - r0.x, lz = r1.z - r0.z;
    const cs = Math.cos(r0.yaw), sn = Math.sin(r0.yaw);
    const fx = lx * cs - lz * sn, fz = lx * sn + lz * cs;
    const bc = Math.cos(body.yaw), bs = Math.sin(body.yaw);
    let dx = (fx * bc + fz * bs) * scale;
    let dz = (-fx * bs + fz * bc) * scale;
    let dyaw = wrapAngle(r1.yaw - r0.yaw);
    // Drawn toward the simulation, so the controls win in the end. Moving, mostly by turning: the clip's
    // own path is turned onto the simulation's heading (a recorded walk rarely goes exactly where its
    // root faces), which costs the feet far less than sliding the body sideways. Then a little of any
    // gap left, by moving.
    const clipV = dt > 0 ? flat(dx, dz) / dt : 0, simV = flat(this.sim.vx, this.sim.vz);
    const kt = 1 - Math.exp((-Math.LN2 * dt) / t.turnPullHalflife);
    let turn: number;
    // (not coming to a stop: a few centimetres past the place, it lay behind them, and they spun round to it and back)
    if (clipV > 0.4 * scale && simV > 0.4 * scale && flat(goal.vx, goal.vz) > 0.1 * scale) {
      // aim at where the simulation will be shortly (its heading, and the gap to it)
      const ax = this.sim.x + this.sim.vx * 0.5 - body.x, az = this.sim.z + this.sim.vz * 0.5 - body.z;
      const off = wrapAngle(Math.atan2(ax, az) - Math.atan2(dx, dz));
      turn = Math.max(-STEER * dt, Math.min(STEER * dt, off * kt * 2));
      const tc = Math.cos(turn), ts = Math.sin(turn);
      const nx = dx * tc + dz * ts, nz = -dx * ts + dz * tc;
      dx = nx; dz = nz;
    } else {
      turn = wrapAngle(this.face.yaw - (body.yaw + dyaw)) * kt;
    }
    dyaw += turn;
    // A foot on the ground stays put: the extra turn swings the body about that foot, not about its
    // middle, and the pull toward the simulation waits for the steps (mostly done while both feet...
    // well, while the planted foot is light).
    const foot = db.planted(db.row(this.clip, this.time), this.foot);
    if (foot.w > 0) {
      // the foot in the world (relative to the body), before the turn
      const y1 = body.yaw + dyaw - turn;
      const fx = (foot.x * Math.cos(y1) + foot.z * Math.sin(y1)) * scale;
      const fz = (-foot.x * Math.sin(y1) + foot.z * Math.cos(y1)) * scale;
      // turning by `turn` about the foot instead of the body moves the body by (I - R)·foot
      const tc = Math.cos(turn * foot.w), ts = Math.sin(turn * foot.w);
      dx += fx - (fx * tc + fz * ts);
      dz += fz - (-fx * ts + fz * tc);
    }
    const k = 1 - Math.exp((-Math.LN2 * dt) / t.pullHalflife);
    const kk = Math.min(1, k * (1.6 - 1.2 * foot.w));
    dx += (this.sim.x - (body.x + dx)) * kk;
    dz += (this.sim.z - (body.z + dz)) * kk;
    // into another clip the pose is blended, and the pace with it: a body has weight, and doesn't go from standing to
    // a walk (or stop dead) between one frame and the next
    const o = this.over;
    if (dt > 0) {
      if (this.jumped && Number.isFinite(o.vx)) { o.x = o.vx - dx / dt; o.z = o.vz - dz / dt; }
      else { const less = Math.exp(-dt / t.carry); o.x *= less; o.z *= less; }
      dx += o.x * dt; dz += o.z * dt;
      o.vx = dx / dt; o.vz = dz / dt;
    }
    out.dx = dx;
    out.dz = dz;
    out.dyaw = dyaw;
    return out;
  }

  /** the velocity spring's half-life for a goal: quicker to a walk, slower to a run */
  private halflife(goal: { vx: number; vz: number }, scale: number): number {
    const t = this.tuning;
    const v = Math.max(flat(goal.vx, goal.vz), flat(this.sim.vx, this.sim.vz)) / scale;
    const k = Math.min(1, Math.max(0, (v - (t.runFrom - 1)) / 1));
    return t.moveHalflife + (t.runHalflife - t.moveHalflife) * k;
  }

  private search(body: { x: number; z: number; yaw: number }, goal: { vx: number; vz: number; yaw: number }, scale: number, force: boolean): void {
    const db = this.db, q = this.query;
    if (db.biasFor !== this.tuning.loopBias) {
      db.biasFor = this.tuning.loopBias;
      db.clips.forEach((c, i) => { db.clipBias[i] = c.loops ? this.tuning.loopBias : 0; });
    }
    const current = this.clip >= 0 ? db.row(this.clip, this.time) : -1;
    // the pose now: the frame playing's own (feet, their speeds, the hips' speed)
    if (current >= 0) for (let d = 12; d < DIMS; d++) q[d] = db.features[current * DIMS + d]!;
    // where the simulation goes over the next second, seen from the body
    const m = { ...this.sim }, f = { ...this.face };
    let at = 0;
    const bc = Math.cos(body.yaw), bs = Math.sin(body.yaw);
    FUTURE.forEach((k, i) => {
      const step = k / 30 - at;
      at = k / 30;
      moveSpring(m, goal.vx, goal.vz, this.halflife(goal, scale), step, m);
      turnSpring(f, goal.yaw, this.tuning.turnHalflife, step, f);
      const wx = (m.x - body.x) / scale, wz = (m.z - body.z) / scale;
      q[i * 2] = db.norm(i * 2, wx * bc - wz * bs);
      q[i * 2 + 1] = db.norm(i * 2 + 1, wx * bs + wz * bc);
      const a = f.yaw - body.yaw;
      q[6 + i * 2] = db.norm(6 + i * 2, Math.sin(a));
      q[6 + i * 2 + 1] = db.norm(7 + i * 2, Math.cos(a));
    });
    // turns, pivots, refaces and spins are for changing direction, not for steering: they're left out
    // unless the way to go is well away from the way the body faces (so walking or running round a
    // curve, or with the camera turning, stays on the loop and steers), and one under way plays on
    // for a moment before another can take over (it isn't swapped every search for the next)
    const turns = turningClips(db);
    if (!force && this.clip >= 0 && turns[this.clip] === 1 && this.inClip < TURN_COMMIT) return;
    const moving = flat(goal.vx, goal.vz) > 0.15 * scale;
    const noTurns = Math.abs(wrapAngle(goal.yaw - body.yaw)) < (moving ? TURN_MOVING : TURN_STANDING);
    // a clip running out must be left: not for its own last moments (they'd hold its final pose)
    const r = db.search(q, force ? -1 : current, force || noTurns ? c => (force && c === this.clip) || (noTurns && turns[c] === 1) : undefined);
    this.cost = r.currentCost;
    if (r.row < 0) return;
    const ci = db.clipOf[r.row]!;
    const ct = (r.row - db.clips[ci]!.start) / db.clips[ci]!.fps;
    // already there (the same clip, a moment away): carry on
    if (ci === this.clip && Math.abs(ct - this.time) < 0.2) return;
    // (standing, and asked to go: nothing holds them in the idle. By a hair's breadth it did, and they stood a tenth
    // of a second longer before setting off)
    const rooted = moving && this.clip >= 0 && IDLE.test(db.clips[this.clip]!.name);
    if (!force && r.cost > r.currentCost - (rooted ? 0 : this.tuning.stickiness)) return;
    this.cost = r.cost;
    if (ci !== this.clip) this.inClip = 0;
    this.clip = ci;
    this.time = ct;
    this.jumped = true;
    this.jumps++;
  }
}
