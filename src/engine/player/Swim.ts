import * as THREE from "three";
import type { Character } from "../character/Character";
import { FLOATS, SwimPose, type Strokes } from "../animation/SwimPose";
import type { CharacterBody } from "../physics/CharacterBody";
import type { V3 } from "../physics/PhysicsWorld";
import type { MoveState } from "./locomotion";
import type { MoveIntent } from "./Player";
import type { Ledge } from "./Mantle";
import { TraversalMove, type TraversalClip } from "./Traversal";

/**
 * In the water. Wading, it only slows the legs (`wade`); once it's about chest deep the water has the
 * body: it floats at the neck, goes up and down with the waves, treads water, swims a breaststroke at
 * a walk and a crawl at a run, and turns as something in water turns. Dropped in, it goes under, is
 * slowed, and comes up. Its feet finding the bottom again, it walks.
 *
 * Out over an edge (a seawall, a quay, a pier's deck, rocks): `findExit` feels for somewhere dry to
 * stand just ahead, the arms go up, the legs kick the body up the wall, and the sample's own climb
 * takes it from where the hands hold the edge. Rocks and steep banks are scrambled up.
 *
 * Nothing's worked out on dry land but the water's level where you stand.
 */

/** The sea as someone in it needs it. */
export interface Sea {
  /** the still water's height at (x, z), m (-Infinity: no water there) */
  level(x: number, z: number): number;
  /** how far over that a wave has it now, m */
  wave(x: number, z: number): number;
  /** how far along a ray (`dir` a unit vector) the first solid thing is; null: nothing within `far` m */
  cast(from: V3, dir: V3, far: number): number | null;
}

/** What it needs of whoever swims. */
export interface Swimmer {
  readonly character: Character;
  readonly body: CharacterBody;
  readonly move: MoveState;
  /** the clips for climbing (none: a plain climb without) */
  climbs(): readonly TraversalClip[];
  /** the climb has it from here */
  climbBy(move: TraversalMove): void;
  onSplash: ((x: number, z: number, strength: number) => void) | null;
  onStroke: ((x: number, z: number) => void) | null;
}

export const SWIM = {
  /** m/s: at a walk, a run, and flat out */
  easy: 1.15, fast: 1.9, flatOut: 2.5,
  /** afloat once the water's this deep, afoot again once it's this shallow (× height) */
  floats: 0.76, stands: 0.66,
  /** radians a second, at most */
  turns: 2.6,
  /** how far down a dive goes, m, and how long before it comes up for air, s */
  dive: 1.5, breath: 22,
  /** the highest over the water you can get out at, m */
  reach: 3.6,
};

const DOWN: V3 = { x: 0, y: -1, z: 0 }, UPWARD: V3 = { x: 0, y: 1, z: 0 };
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
/** which ways to look for a way out when there's none straight ahead, radians from it */
const ROUND = [0, 0.45, -0.45, 0.95, -0.95, 1.6, -1.6, 2.4, -2.4, Math.PI];
/** the ground ahead is felt every so many metres, this many times */
const EVERY = 0.2, FEELS = 20;

/** on the way out: up to where the hands have the edge, or over the rocks on hands and feet */
interface Out {
  t: number;
  time: number;
  readonly from: THREE.Vector3;
  readonly to: THREE.Vector3;
  heading: number;
  /** the climb that takes over at the end (null: none, `to` is where it stands) */
  move: TraversalMove | null;
  /** rocks: their height every EVERY m ahead, up to where it stands */
  slope: Float64Array | null;
  length: number;
}

export class Swimming {
  /** the water has the body */
  on = false;
  /** water over the feet, m (0 on dry land) */
  depth = 0;
  /** how much of the clips' stride, and of their pace, the water leaves the legs (1: all) */
  wade = 1;
  /** how much of the swimming's drawn, 0 … 1 */
  shown = 0;
  /** where `shown` is headed on the way out (it follows this, so it starts gently) */
  private going = 0;
  /** how far under it wants to be, m */
  diving = false;
  out: Out | null = null;
  readonly strokes: Strokes = { tread: 1, breast: 0, crawl: 0, phase: 0, kick: 0, bank: 0, dip: 0, under: 0, sink: 0, reach: 0 };
  private readonly pose = new SwimPose();
  /** the water's surface here, waves and all, last step, and how fast it's going up */
  private surf = 0;
  private rising = 0;
  private vy = 0;
  private crawls = 0;
  private held = 0;
  private stuck = 0;
  private tries = 0;
  private ahead = Infinity;
  private feel = 0;
  private lastPhase = 0;
  private was = 0;
  private drawn = 0;
  private readonly tops = new Float64Array(FEELS + 1);
  private readonly from: V3 = { x: 0, y: 0, z: 0 };
  private readonly way: V3 = { x: 0, y: 0, z: 1 };

  constructor(private readonly who: Swimmer) {}

  private get H(): number { return this.who.character.params.height / 100; }

  /** the water's level at (x, z) now, waves and all */
  private surface(sea: Sea, x: number, z: number): number { return sea.level(x, z) + sea.wave(x, z); }

  /** the first solid thing straight down from `y` at (x, z), its height (-Infinity: none within `far`) */
  private under(sea: Sea, x: number, y: number, z: number, far: number): number {
    const f = this.from;
    f.x = x; f.y = y; f.z = z;
    const d = sea.cast(f, DOWN, far);
    return d === null ? -Infinity : y - d;
  }

  /** out of the water for good (a respawn, a car, a knock): nothing carries on */
  leave(): void {
    this.on = false;
    this.out = null;
    this.diving = false;
    this.shown = this.going = 0;
    this.depth = 0;
    this.wade = 1;
    this.was = 0;
    this.stuck = 0;
    this.strokes.reach = this.strokes.under = this.strokes.bank = 0;
    this.who.character.soak(0);
  }

  /** The body's in the water now, at this speed. */
  enter(sea: Sea, vy: number): void {
    const b = this.who.body, s = this.strokes;
    if (this.on) return;
    this.on = true;
    this.vy = vy;
    this.surf = this.surface(sea, b.position.x, b.position.z);
    this.rising = 0;
    this.held = this.stuck = 0;
    this.ahead = Infinity;
    this.diving = false;
    s.reach = 0;
    if (this.shown < 0.01) { s.tread = 1; s.breast = s.crawl = 0; }
  }

  /**
   * Is a body fallen in, its hips at `p`, in water deep enough to float in?
   */
  floats(sea: Sea, p: V3): boolean {
    const level = sea.level(p.x, p.z);
    return p.y < level - 0.3 && level - this.under(sea, p.x, p.y + 0.3, p.z, 40) > SWIM.floats * this.H;
  }

  /** Is there water below `p` deep enough to drop into? */
  overDeep(sea: Sea, p: V3): boolean {
    const level = sea.level(p.x, p.z);
    return p.y > level - 3 && level - this.under(sea, p.x, p.y + 0.5, p.z, 80) > SWIM.floats * this.H;
  }

  /**
   * One fixed step. True: the water moved the body (and the legs have no say); false: they walk, by
   * `wade` of their pace.
   */
  step(dt: number, sea: Sea, intent: MoveIntent, jump: boolean): boolean {
    const b = this.who.body, m = this.who.move, p = b.position, H = this.H, s = this.strokes;
    if (this.out) return this.climbOut(dt);
    const level = sea.level(p.x, p.z), depth = level - p.y;
    this.depth = Math.max(0, depth);
    if (!(depth > 0)) {
      this.on = false;
      this.was = 0;
      this.wade += (1 - this.wade) * ease(dt, 0.2);
      return false;
    }
    // through the surface, falling
    if (this.was <= 0 && b.velocity.y < -1.5 && !this.on) this.who.onSplash?.(p.x, p.z, clamp(-b.velocity.y / 9, 0.15, 1));
    this.was = depth;
    if (!this.on) {
      this.wade += (1 - 0.42 * smooth(depth / H, 0.03, 0.62) - this.wade) * ease(dt, 0.15);
      // at the foot of a wall, or of rocks too steep to walk up, wading: up and out (there's no run-up to jump from)
      if (depth > 0.1 * H && b.ground !== "air") {
        this.tries = Math.max(0, this.tries - dt);
        this.stuck = Math.hypot(intent.x, intent.z) > 0.4 && Math.hypot(b.velocity.x, b.velocity.z) < 0.15 ? this.stuck + dt : 0;
        if ((jump || this.stuck > 0.5) && this.tries <= 0) {
          this.tries = 0.3;
          this.vy = 0;
          this.surf = level;
          if (this.findExit(sea, level, false, 0.4)) return this.climbOut(dt);
        }
      } else this.stuck = 0;
      const air = b.ground === "air";
      if (depth < (air ? 0.42 : SWIM.floats) * H) return false;
      if (air && level - this.under(sea, p.x, p.y + 0.5 * H, p.z, 40) < SWIM.floats * H) return false;
      this.enter(sea, b.velocity.y);
    }

    // ---- where to, and how fast
    const push = Math.min(1, Math.hypot(intent.x, intent.z)), hurry = intent.mode === "sprint" || intent.mode === "dash" || intent.mode === "run";
    let want = push < 0.05 ? 0 : hurry ? (intent.mode === "dash" ? SWIM.flatOut : SWIM.fast) * push : SWIM.easy * clamp(push / 0.5, 0.4, 1);
    const yaw = push > 0.05 ? Math.atan2(intent.x, intent.z) : m.heading, off = wrap(yaw - m.heading);
    const speed = Math.hypot(m.vx, m.vz);
    // (turning is slower with speed on, and eases in and out)
    const turn = clamp(off * 3.2, -SWIM.turns, SWIM.turns) * (1 - 0.25 * smooth(speed, 0.5, 2));
    m.heading = wrap(m.heading + turn * dt);
    s.bank += (clamp(turn * 0.22, -0.5, 0.5) * s.crawl + clamp(turn * 0.14, -0.3, 0.3) * (1 - s.crawl) - s.bank) * ease(dt, 0.25);
    const fx = Math.sin(m.heading), fz = Math.cos(m.heading);
    // a wall ahead: slow down for it, so the arms aren't swung through it
    if (want > 0 && ++this.feel % 5 === 0) {
      const f = this.from, w = this.way;
      f.x = p.x; f.y = this.surf - 0.25; f.z = p.z; w.x = fx; w.y = 0; w.z = fz;
      this.ahead = sea.cast(f, w, 1.8) ?? Infinity;
    } else if (want <= 0) this.ahead = Infinity;
    const asked = want;
    want *= clamp((this.ahead - 0.5) / 1.1, 0.14, 1) * Math.max(0.12, Math.cos(off));
    // (each stroke's push and glide)
    want *= 1 + 0.16 * s.breast * Math.cos((s.phase - 0.84) * Math.PI * 2);
    const k = ease(dt, want > speed ? 0.45 : 0.7);
    m.vx += (fx * want - m.vx) * k;
    m.vz += (fz * want - m.vz) * k;

    // ---- up and down: it floats, and the water holds back whatever goes through it
    const surf = this.surface(sea, p.x, p.z);
    this.rising += (clamp((surf - this.surf) / dt, -3, 3) - this.rising) * ease(dt, 0.05);
    this.surf = surf;
    if (this.diving) {
      this.held += dt;
      if (this.held > SWIM.breath) this.diving = false;
    } else this.held = 0;
    const float = surf - FLOATS * H, err = float - (this.diving ? SWIM.dive : 0) - p.y, v = this.vy - this.rising;
    this.vy += (clamp(err * 26, -9, 7) - Math.sign(v) * (Math.min(9 * Math.abs(v), 7) + 0.42 * v * v)) * dt;
    this.vy = clamp(this.vy, -16, 6);
    m.leanFwd = m.leanSide = 0;
    const floor = b.swim(dt, m.vx, this.vy, m.vz);
    this.vy = b.velocity.y;
    // (sliding along what's in the way)
    for (const w of b.walls) {
      const into = m.vx * w.x + m.vz * w.z;
      if (into < 0) { m.vx -= into * w.x; m.vz -= into * w.z; }
    }

    // ---- the strokes
    // (as fast as it's really going: up against rocks underwater, not at all)
    const v2 = Math.min(Math.hypot(m.vx, m.vz), Math.hypot(b.velocity.x, b.velocity.z) + 0.05), over = Math.max(0, float - p.y);
    this.crawls += ((hurry && !this.diving ? 1 : 0) - this.crawls) * ease(dt, 0.4);
    const swim = smooth(v2, 0.25, 0.8), t = ease(dt, 0.28);
    // (setting off, from the hands going forward)
    if (s.tread > 0.97) s.phase = Math.floor(s.phase) + 0.72;
    s.tread += (1 - swim - s.tread) * t;
    s.crawl += (swim * this.crawls - s.crawl) * t;
    s.breast = Math.max(0, 1 - s.tread - s.crawl);
    s.kick = (s.kick + dt * (s.tread * 1.15 + s.crawl * 2.3)) % 1024;
    s.phase = (s.phase + dt * (s.breast * (0.3 + 0.24 * v2) + s.crawl * (0.3 + 0.24 * v2))) % 1024;
    s.under += (smooth(over, 0.1, 0.45) - s.under) * ease(dt, 0.15);
    s.dip += (clamp(-Math.atan2(this.vy - this.rising, Math.max(0.7, v2)), -0.7, 0.8) * s.under - s.dip) * ease(dt, 0.2);
    s.sink = Math.max(0, p.y - float);
    this.wade = 0.58;
    if (s.under < 0.5) this.splashes(fx, fz);

    // ---- out: asked for, or swimming against something there's a way up
    const blocked = asked > 0.4 && v2 < 0.35 * asked && Math.abs(off) < 0.8;
    this.stuck = blocked ? this.stuck + dt : 0;
    this.tries = Math.max(0, this.tries - dt);
    if (jump && this.diving) this.diving = false;
    else if (over < 0.35 && this.tries <= 0 && (jump || this.stuck > 0.6)) {
      this.tries = 0.3;
      if (this.findExit(sea, level, jump, 0)) return true;
    }
    // the feet have found the bottom
    if (depth < SWIM.stands * H && (floor || depth < 0.5 * H)) {
      this.on = false;
      this.diving = false;
    }
    return true;
  }

  /** the hands going in: a little splash each */
  private splashes(fx: number, fz: number): void {
    const s = this.strokes, a = this.lastPhase, b = (this.lastPhase = s.phase), tell = this.who.onStroke;
    if (!tell || b < a || s.tread > 0.6) return;
    const p = this.who.body.position, k = this.who.character.scale;
    const past = (at: number) => Math.floor(b - at) > Math.floor(a - at);
    if (s.crawl > 0.5) for (let i = 0; i < 2; i++) {
      // (the left hand, then the right)
      if (past(0.96 + i * 0.5)) { const side = i ? -0.16 : 0.16; tell(p.x + (fx * 1.0 + fz * side) * k, p.z + (fz * 1.0 - fx * side) * k); }
    } else if (past(0.3)) tell(p.x + fx * 0.5 * k, p.z + fz * 0.5 * k);
  }

  /**
   * Somewhere to get out, ahead (or, `round`, any way): dry, level enough to stand on, with room to
   * stand, no higher than SWIM.reach, and nothing in the way up to it. Starts on it if there is.
   */
  private findExit(sea: Sea, level: number, round: boolean, rise: number): boolean {
    for (let i = 0, n = round ? ROUND.length : 3; i < n; i++) if (this.exitAt(sea, level, this.who.move.heading + ROUND[i]!, rise)) return true;
    return false;
  }

  private exitAt(sea: Sea, level: number, heading: number, least: number): boolean {
    const b = this.who.body, p = b.position, H = this.H, r = b.size.radius, fx = Math.sin(heading), fz = Math.cos(heading), y = this.tops;
    const high = level + SWIM.reach + 0.4;
    let land = -1, face = -1;
    for (let i = 0; i <= FEELS; i++) {
      const d = i * EVERY + 0.1;
      y[i] = Math.max(level - 3, this.under(sea, p.x + fx * d, high, p.z + fz * d, SWIM.reach + 3.4));
      if (face < 0 && y[i]! > level + 0.12) face = i;
      // (three in a row at about one height: somewhere to stand)
      if (i > 1 && y[i - 2]! > level + 0.06 && Math.abs(y[i - 1]! - y[i - 2]!) < 0.16 && Math.abs(y[i]! - y[i - 1]!) < 0.16) { land = i - 1; break; }
    }
    if (land < 0 || face < 0) return false;
    let crest = y[land]!;
    for (let i = face; i < land; i++) crest = Math.max(crest, y[i]!);
    const top = y[land]!, d = land * EVERY + 0.1, f = this.from, w = this.way;
    if (crest > level + SWIM.reach || crest - top > 1.6 || top - p.y < least) return false;
    // room to stand there, and nothing over the water on the way up, nor between
    f.x = p.x + fx * d; f.y = top + 0.15; f.z = p.z + fz * d;
    if (sea.cast(f, UPWARD, H) !== null) return false;
    f.x = p.x; f.y = level + 0.1; f.z = p.z;
    if (sea.cast(f, UPWARD, crest - level + 1.2) !== null) return false;
    w.x = fx; w.y = 0; w.z = fz;
    // (low down only as far as it stands: past that the bank may go on up)
    f.y = crest + 0.12;
    if (sea.cast(f, w, d) !== null) return false;
    f.y = crest + 1;
    if (sea.cast(f, w, d + r) !== null) return false;

    // a wall, or rocks? (how much of the way up is in one step)
    let step = 0;
    for (let i = face; i <= land; i++) step = Math.max(step, y[i]! - Math.max(level - 0.3, i ? y[i - 1]! : level - 0.3));
    const steep = step > 0.55 * (crest - level + 0.3) || crest - top > 0.3;
    this.diving = false;
    const from = new THREE.Vector3(p.x, p.y, p.z), at = new THREE.Vector3(p.x + fx * d, top, p.z + fz * d);
    this.who.move.vx = this.who.move.vz = 0;
    if (!steep) {
      const slope = new Float64Array(land + 1);
      for (let i = 0; i <= land; i++) slope[i] = y[i]!;
      this.on = true;
      this.out = { t: 0, time: d / 0.95, from, to: at, heading, move: null, slope, length: d };
      return true;
    }
    // the wall's face, just under its top (a deck on piles has none: its edge is where it starts)
    f.x = p.x; f.z = p.z; f.y = crest - 0.1;
    let edge = face * EVERY;
    const hit = sea.cast(f, w, d + 0.4);
    if (hit !== null) edge = Math.min(hit, face * EVERY + 0.3);
    const move = this.climbFrom(from, heading, edge, crest, at, d);
    const to = move ? move.at(move.begin, new THREE.Vector3()) : at;
    this.on = true;
    this.out = { t: 0, time: clamp((to.y - p.y) / 1.9 + Math.hypot(to.x - p.x, to.z - p.z) / 3, 0.35, 1.6) + (move ? 0 : 0.8), from, to, heading, move, slope: null, length: edge };
    return true;
  }

  /**
   * The sample's climb for an edge `crest` high, `edge` m ahead, as from the ground it was recorded
   * on, wound on to where the hands have the edge (the swimmer's kicked up to there).
   */
  private climbFrom(from: THREE.Vector3, heading: number, edge: number, crest: number, land: THREE.Vector3, room: number): TraversalMove | null {
    const c = this.who.character, k = c.scale;
    let clip: TraversalClip | null = null;
    // (the high climb, hanging by the hands, for whatever's well over the water; else a push up onto it)
    const want = crest - this.surf > 0.55 ? 2.5 : 1;
    for (const x of this.who.climbs()) if (x.kind === "mantle" && x.from === "stand" && (!clip || Math.abs(x.height - want) < Math.abs(clip.height - want))) clip = x;
    if (!clip) return null;
    const rise = clip.height * k * 0.94, foot = new THREE.Vector3(from.x, crest - rise, from.z), fwd = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
    const ledge: Ledge = { kind: "climb", edge: foot.clone().addScaledVector(fwd, edge).setY(crest), land: land.clone().setY(crest), normal: fwd.clone().negate(), rise, dist: edge, room: Math.max(0.3, room - edge) };
    const move = new TraversalMove(clip, foot, heading, ledge, c.clipLength(clip.name));
    const warps = clip.data.warps ?? [];
    let hold = 0;
    for (const x of warps) if (x.target === "FrontLedge") hold = Math.max(hold, x.end);
    move.from(hold || move.duration * 0.3);
    // (and its own again once it's up and has its balance: the clip goes on a while after)
    for (let t = move.begin; t < move.duration; t += 0.05) if (move.at(t, TO).y > crest - 0.03) { move.duration = Math.min(move.duration, t + 0.75); break; }
    return move;
  }

  /** one step of getting out */
  private climbOut(dt: number): boolean {
    const o = this.out!, b = this.who.body, m = this.who.move, s = this.strokes;
    o.t += dt;
    const u = Math.min(1, o.t / o.time);
    m.heading = wrap(m.heading + clamp(wrap(o.heading - m.heading), -5 * dt, 5 * dt));
    const at = TO;
    if (o.slope) {
      // over the rocks, as high as they are under the body's front
      const d = u * o.length, i = Math.min(o.slope.length - 1, Math.max(0, (d - 0.1) / EVERY)), j = Math.floor(i), n = Math.min(o.slope.length - 1, j + 1);
      const y = o.slope[j]! + (o.slope[n]! - o.slope[j]!) * (i - j);
      at.set(o.from.x + Math.sin(o.heading) * d, Math.max(o.from.y, y), o.from.z + Math.cos(o.heading) * d);
      at.y = Math.min(at.y, b.position.y + 2.2 * dt);
    } else {
      // the kick: up first, and in to the wall
      const up = o.move ? u * u * (3 - 2 * u) : smooth(u, 0, 0.62), along = o.move ? up : smooth(u, 0.5, 1);
      at.set(o.from.x + (o.to.x - o.from.x) * along, o.from.y + (o.to.y - o.from.y) * up, o.from.z + (o.to.z - o.from.z) * along);
    }
    b.teleport(at);
    b.ground = o.slope && u > 0.2 ? "ground" : "air";
    s.reach += ((o.slope ? 0 : 1) - s.reach) * ease(dt, 0.12);
    s.tread += (1 - s.tread) * ease(dt, 0.15);
    s.crawl *= 1 - ease(dt, 0.15);
    s.breast = Math.max(0, 1 - s.tread - s.crawl);
    s.under = s.dip = s.bank = s.sink = 0;
    s.kick += dt * 2.6;
    m.vx = m.vz = 0;
    if (u < 1 || (o.slope && b.position.y < o.to.y - 0.05 && o.t < o.time + 3)) return true;
    this.out = null;
    this.on = false;
    this.vy = 0;
    this.depth = 0;
    if (o.move) { this.who.onSplash?.(o.from.x, o.from.z, 0.2); this.who.climbBy(o.move); }
    else { at.copy(o.to); at.y += 0.02; b.teleport(at); }
    return true;
  }

  /** scrambling over rocks: on hands and feet, not hauling up by the arms */
  get scrambling(): boolean { return !!this.out?.slope; }

  /** Draw it over the pose, `dt` on. */
  draw(dt: number): void {
    const c = this.who.character, want = this.on && !this.scrambling ? 1 : 0;
    if (!want && this.shown < 0.004) { if (this.drawn) { this.drawn = this.shown = this.going = 0; c.soak(0); } return; }
    // (in quickly; out as the feet take the weight)
    // Out, it gathers way first: a body lying in the water doesn't swing upright from the first frame at
    // its fastest (the shins turned 40 degrees in one, as the feet found the bottom)
    this.going += (want - this.going) * ease(dt, 0.1);
    this.shown += ((want ? want : this.going) - this.shown) * ease(dt, want ? 0.14 : 0.1);
    this.drawn = this.shown;
    c.soak(clamp(this.depth / (0.6 * this.H), 0, 1));
    this.pose.apply(c, this.shown > 0.995 ? 1 : this.shown, this.strokes);
  }
}

const TO = new THREE.Vector3();
