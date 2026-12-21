import * as THREE from "three";
import type { GroundProbe } from "../../engine/animation/FootIK";
import type { RayProbe } from "../../engine/player/Mantle";
import type { Hangout } from "../../world/kuwait/metro/hangouts";
import type { Road } from "../../world/traffic/roads";
import { activityWeight } from "../../world/life/rhythm";
import type { Crowd, Director, Persona, Walker } from "./Crowd";
import { BAND, peopleOut, pickSpawn, queueSlot, ringSlot, seen, spawnable, walkShare, WalkNet, type Band, type Leg, type P2, type Spot, type Terrain, type View } from "./walks";

/**
 * Everyday life in the city: it keeps the crowd's people around the player wherever they go, each
 * with something to do. Some walk somewhere, along a road's sidewalk (or the edge of a street that
 * has none), round corners and over side streets; the rest are at the places the city marks as it's
 * built (`Hangout`): waiting at a bus stop, queueing at a counter, looking in a shop window, talking
 * in twos and threes, sitting on a bench, ambling round a park or a market. Done with one thing they
 * go on to the next. Whoever is left far behind turns up again somewhere ahead, out of sight; fewer
 * are out in the small hours and the midday heat, most in the evening.
 *
 * The crowd (Crowd.ts) still moves them, and has them entirely while they're hit, fighting or down;
 * afterwards they come back here for something to do.
 */

/** What the director asks of the world. */
export interface LifeProbes {
  /** the floor under a point (solids' tops too) */
  ground: GroundProbe;
  /** the first solid along a ray */
  sense: RayProbe;
  /** the top of the open ground at a point: the paving, the sand (not what's built on it) */
  floor: (x: number, z: number) => number;
  /** dry land? (everywhere, if not given) */
  land?: (x: number, z: number) => boolean;
  /** raised paving beside a kerb? (a town whose sidewalks are; none, if not given) */
  paved?: (x: number, z: number) => boolean;
  /** the traffic, to look at before crossing a road */
  traffic?: { near(x: number, z: number, r: number): { x: number; z: number; yaw: number }[] } | null;
}

type Kind = Persona["kind"];
type Doing = Hangout["kind"];

/** how much each sort of person likes each thing to do at a place */
const LIKES: Record<Kind, Record<Doing, number>> = {
  stroller: { wait: 0.5, queue: 0.7, browse: 1.3, chat: 1.1, sit: 0.7, stroll: 1.4 },
  commuter: { wait: 1.2, queue: 0.9, browse: 0.3, chat: 0.3, sit: 0.6, stroll: 0.2 },
  loiterer: { wait: 1.3, queue: 0.4, browse: 0.8, chat: 1.6, sit: 1.4, stroll: 0.7 },
  jogger: { wait: 0.05, queue: 0, browse: 0, chat: 0.05, sit: 0.1, stroll: 0.5 },
  nervous: { wait: 0.6, queue: 0.5, browse: 0.7, chat: 0.3, sit: 0.4, stroll: 0.6 },
};
/** how much each walks rather than stands about; on which roads; how often they turn off, stop at a place they pass, and go on from one place to another */
const WALKS: Record<Kind, number> = { stroller: 0.9, commuter: 1.5, loiterer: 0.45, jogger: 2.1, nervous: 1.2 };
const ROADS: Record<Kind, Record<Road["kind"], number>> = {
  stroller: { highway: 0.5, main: 1, street: 0.9, track: 0 },
  commuter: { highway: 0.8, main: 1.1, street: 0.7, track: 0 },
  loiterer: { highway: 0.3, main: 0.8, street: 1, track: 0 },
  jogger: { highway: 2.4, main: 1, street: 0.3, track: 0 },
  nervous: { highway: 0.5, main: 1, street: 0.9, track: 0 },
};
const TURNS: Record<Kind, number> = { stroller: 0.35, commuter: 0.2, loiterer: 0.4, jogger: 0.08, nervous: 0.3 };
const STOPS: Record<Kind, number> = { stroller: 0.28, commuter: 0.12, loiterer: 0.5, jogger: 0.02, nervous: 0.15 };
const LINGER: Record<Kind, number> = { stroller: 0.4, commuter: 0.12, loiterer: 0.6, jogger: 0.05, nervous: 0.2 };

/** the sample's clips for talking with the hands, and for sitting on a bench */
const GESTURES = ["LookAtPOI_test_relaxed_gesture_agree_v2", "LookAtPOI_test_relaxed_gesture_disagree_v2", "LookAtPOI_test_relaxed_gesture_come_on_in"];
const SEAT = "M_interaction_bench_idle_loop";
/** sitting: how far in front of the hips (over the seat) the clip's own origin is, m, for someone 1.75 m tall */
const SEAT_FWD = 0.16;
/** people further than this are moved on; further than `LOST` if the camera isn't facing them, m */
const GONE = 140, LOST = 72;
const CELL = 64;

/**
 * How much someone of a kind wants a place at an hour: what they like doing there, the room left
 * (`free`), and for a social pocket its hours (a picnic at noon: not at all; at nine in the evening,
 * very much); a party already sitting down there (`company`) draws the rest of it. `heat`: how hot
 * the day is (0 … 1). 0: not wanted.
 */
export function placeWeight(h: Hangout, kind: Kind, hour: number, free: number, company = false, heat = 1): number {
  if (free <= 0 || h.shut) return 0;
  const when = h.does ? activityWeight(h.does, hour, heat) : 1;
  if (when <= 0.02) return 0;
  // (at its hours a pocket's seats pull even people who'd otherwise walk on)
  const like = h.does && (h.kind === "sit" || h.kind === "chat") ? Math.max(LIKES[kind][h.kind], 0.6) : LIKES[kind][h.kind];
  return like * free ** 0.7 * when * (company ? 6 : 1);
}

/** somewhere people gather, and who's there */
interface Place {
  h: Hangout;
  /** who's here or on their way (a queue's in order) */
  who: Walker[];
  /** looked at yet? and whether there's anywhere to stand; (x, z): the point, moved onto open ground if it wasn't */
  checked: boolean;
  ok: boolean;
  x: number;
  z: number;
  /** a seat by the point (looked for when first wanted) */
  seat?: P2 | null;
  /** talking: whose turn it is, until when */
  speaker?: Walker;
  turnAt: number;
  /** times nobody could be put here */
  failed: number;
}

/** what someone's doing */
interface Task {
  kind: "walk" | Doing | "idle";
  /** when they've had enough of it (the crowd's clock) */
  until: number;
  /** where they were when last looked at, and when (walking: getting nowhere, they give up on where they were going) */
  was?: [number, number, number];
  /** at a place: where they stand and the way they face; `coming`: still on their way there (`back`: back, after being called away) */
  at?: Place;
  slot?: P2;
  face?: number;
  coming?: boolean;
  back?: boolean;
  ring?: number;
  /** sitting (or about to): where on the seat */
  seated?: P2;
  /** walking: where the stretch in hand leaves them, the stretch (if it crosses a road), and whether it ends at a dead end */
  spot?: Spot;
  leg?: Leg;
  dead?: boolean;
  /** waiting at a kerb for traffic: since when, the rest of the way, and the crossing already looked at */
  kerb?: number;
  rest?: [number, number][];
  looked?: number;
}

const V = new THREE.Vector3(), D = new THREE.Vector3(), F = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
const task = (w: Walker) => w.task as Task | undefined;

export class CityLife implements Director {
  readonly net: WalkNet;
  private readonly terrain: Terrain;
  private readonly places = new Map<number, Place[]>();
  /** the places with anyone at them */
  private readonly live = new Set<Place>();
  /** where each was last (they don't go straight back) */
  private readonly lately = new WeakMap<Walker, Place>();
  private readonly rnd = Math.random;
  private view: View = { x: 0, z: 0, fx: 0, fz: 1, cos: -1 };
  private readonly eye = new THREE.Vector3();
  private px = 0;
  private pz = 0;
  private hour = 18;
  /** how hot the day is: 1 the arid summer (the midday streets near empty), 0 a winter's day */
  heat = 1;
  private began = false;
  private asleep = false;
  get awake(): boolean {
    return !this.asleep;
  }
  private cursor = 0;
  private spawnIn = 0;
  private tickIn = 0;
  /** a place someone's just started talking at alone: the next to appear joins them */
  private pair: Place | null = null;
  /** how many are out, and how many the hour wants out */
  out = 0;
  want = 0;

  constructor(private readonly crowd: Crowd, private readonly probes: LifeProbes) {
    this.terrain = {
      clear: (x, z) => this.clear(x, z),
      way: (ax, az, bx, bz) => this.way(ax, az, bx, bz),
      paved: probes.paved,
    };
    this.net = new WalkNet(this.terrain);
    crowd.director = this;
  }

  /** Take in a town's roads and the places people gather in it (any number of towns: people keep to whatever's near the player). */
  add(roads: Road[], hangouts: Hangout[] = []): void {
    this.net.add(roads);
    for (const h of hangouts) {
      const key = cellKey(Math.floor(h.x / CELL), Math.floor(h.z / CELL)), list = this.places.get(key);
      const p: Place = { h, who: [], checked: false, ok: false, x: h.x, z: h.z, turnAt: 0, failed: 0 };
      if (list) list.push(p); else this.places.set(key, [p]);
      this.byHangout.set(h, p);
    }
  }
  private readonly byHangout = new WeakMap<Hangout, Place>();

  /** Let go of some roads and places taken in with `add` (a streamed town's tile gone out of reach): anyone at those places is moved on. */
  remove(roads: Road[], hangouts: Hangout[] = []): void {
    this.net.remove(new Set(roads));
    for (const h of hangouts) {
      const p = this.byHangout.get(h);
      if (!p) continue;
      for (const w of [...p.who]) {
        this.drop(w);
        if (!w.away && w.mode !== "held" && w.mode !== "lineup") { this.crowd.park(w); this.out--; }
      }
      this.live.delete(p);
      if (this.pair === p) this.pair = null;
      const key = cellKey(Math.floor(h.x / CELL), Math.floor(h.z / CELL)), list = this.places.get(key);
      if (list) { const i = list.indexOf(p); if (i >= 0) list.splice(i, 1); if (!list.length) this.places.delete(key); }
      this.byHangout.delete(h);
    }
  }

  /** how many places it knows */
  get placeCount(): number {
    let n = 0;
    for (const l of this.places.values()) n += l.length;
    return n;
  }

  /** How many are at a place taken in with `add`, or on their way there. */
  taken(h: Hangout): number {
    return this.byHangout.get(h)?.who.length ?? 0;
  }

  /** A square people stroll about and stand talking in (Safat Square): x x0 … x1, z z0 … z1. */
  addSquare(q: { x0: number; x1: number; z0: number; z1: number }): void {
    const cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, s = Math.min(q.x1 - q.x0, q.z1 - q.z0) / 2, y = this.probes.floor(cx, cz);
    const at = (kind: Doing, u: number, v: number, room: number, r: number): Hangout => ({ kind, x: cx + u * s, y, z: cz + v * s, heading: Math.atan2(-u, -v), r, room });
    this.add([], [
      at("stroll", 0, 0, 9, s - 1), at("chat", -0.5, -0.35, 3, 1), at("chat", 0.45, 0.4, 3, 0.9), at("chat", 0.1, -0.7, 2, 0.9),
      at("wait", 0.6, -0.5, 2, 1.6), at("wait", -0.55, 0.55, 2, 1.6),
    ]);
  }

  // ---- what's solid ----------------------------------------------------------------------------

  /** Can someone stand at (x, z)? Not in the sea, on a wall, a car or a counter, or inside a building (under a roof is fine). */
  clear(x: number, z: number): boolean {
    const pr = this.probes;
    if (pr.land && !pr.land(x, z)) return false;
    const base = pr.floor(x, z), low = pr.ground(x, z, base + 1.9, 2.6);
    if (!low || low.y > base + 0.45) return false;
    const top = pr.ground(x, z, base + 80, 82);
    if (!top || top.y <= base + 1.9) return true;
    // something's overhead: a roof to stand under, or a building this is the inside of
    const hit = pr.sense(V.set(x, base + 0.9, z), UP, 80);
    return !!hit && hit.distance >= 1;
  }

  /** Is there room to stand about at (x, z): it's clear, so is a step to every side, and there's nothing (a thin partition, say) between? */
  private roomy(x: number, z: number, m = 0.32): boolean {
    return this.clear(x, z) && this.clear(x + m, z) && this.clear(x - m, z) && this.clear(x, z + m) && this.clear(x, z - m)
      && this.way(x - m, z, x + m, z) && this.way(x, z - m, x, z + m);
  }

  /** Can someone walk straight from a to b: nothing solid at shin height along the line, or at table and chest height either side of it. */
  way(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
    if (l < 0.05) return true;
    const ux = dx / l, uz = dz / l, y = Math.max(this.probes.floor(ax, az), this.probes.floor(bx, bz));
    D.set(ux, 0, uz);
    for (const [side, h] of [[0, 0.38], [0.3, 0.8], [-0.3, 0.8], [0.3, 1.15], [-0.3, 1.15]] as const) {
      if (this.probes.sense(V.set(ax - uz * side, y + h, az + ux * side), D, l)) return false;
    }
    return true;
  }

  /** Can someone walk straight from a to b, crossing no road that isn't crossed on foot? */
  private reach(ax: number, az: number, bx: number, bz: number): boolean {
    if (this.net.barred(ax, az, bx, bz) || !this.way(ax, az, bx, bz)) return false;
    // (a ray misses whatever it starts inside, or passes over or under: someone pressed up against a counter mustn't leave through the shop)
    const l = Math.hypot(bx - ax, bz - az);
    for (let d = 0.9; d < l; d += 0.6) if (!this.clear(ax + (bx - ax) * d / l, az + (bz - az) * d / l)) return false;
    return true;
  }

  // ---- each frame ------------------------------------------------------------------------------

  /** Keep the people about `player`, each with something to do; `hour` is the time of day, 0 … 24. */
  update(dt: number, player: THREE.Vector3, camera: THREE.Camera, hour: number): void {
    const crowd = this.crowd, people = crowd.people;
    this.asleep = false;
    this.hour = hour;
    // what the camera sees of the ground (looking straight down: everything about)
    camera.getWorldDirection(F);
    const flat = Math.hypot(F.x, F.z), lens = camera as THREE.PerspectiveCamera;
    const half = lens.isPerspectiveCamera ? Math.atan(Math.tan(lens.fov * Math.PI / 360) * lens.aspect) + 0.16 : 1;
    this.eye.copy(camera.position);
    this.view = { x: this.eye.x, z: this.eye.z, fx: F.x / (flat || 1), fz: F.z / (flat || 1), cos: flat < 0.35 ? -1 : Math.cos(Math.min(3.1, half)) };
    // (the first time, and after the player's been moved a long way at once, everyone turns up round them at once)
    const jumped = !this.began || Math.hypot(player.x - this.px, player.z - this.pz) > 60;
    this.began = true;
    this.px = player.x;
    this.pz = player.z;
    // a little more of the map each frame: the walks near here, and where they join
    for (let k = jumped ? 28 : 1; k > 0 && this.net.warm(this.px, this.pz, jumped ? 110 : 150); k--);
    this.want = Math.round(people.length * peopleOut(hour, this.heat));
    this.out = 0;
    for (const w of people) if (!w.away) this.out++;
    if (jumped) {
      for (const w of people) {
        if (!w.away && crowd.busy(w)) continue;
        this.drop(w);
        if (!w.away) { crowd.park(w); this.out--; }
      }
      for (const w of people) if (w.away && this.out < this.want && this.appear(w, true)) this.out++;
    }
    // a few people a frame: anyone left behind, or with nothing to do, is moved on
    for (let k = Math.min(4, people.length); k > 0; k--) this.look(people[this.cursor++ % people.length]!);
    this.spawnIn -= dt;
    if (this.spawnIn <= 0 && this.out < this.want) {
      this.spawnIn = 0.2;
      const w = people.find(o => o.away);
      if (w && this.appear(w, false)) this.out++;
    }
    for (const w of people) {
      const t = w.away ? undefined : task(w);
      if (t?.leg) this.kerb(w, t);
      // sitting down: onto the seat from where they stood in front of it
      if (t?.seated && w.seat) {
        const p = w.c.root.position, dx = t.seated[0] - p.x, dz = t.seated[1] - p.z, d = Math.hypot(dx, dz), go = Math.min(d, dt * 0.9);
        if (d > 1e-3) { p.x += dx / d * go; p.z += dz / d * go; }
      }
    }
    this.tickIn -= dt;
    if (this.tickIn <= 0) {
      this.tickIn = 0.25;
      for (const p of this.live) this.tick(p);
    }
  }

  /** Nobody's out (the player's left town): they cost nothing until `update` is next called. */
  sleep(): void {
    if (this.asleep) return;
    this.asleep = true;
    this.began = false;
    for (const w of this.crowd.people) {
      this.drop(w);
      if (!w.away && w.mode !== "held" && w.mode !== "lineup") this.crowd.park(w);
    }
  }

  /** How many are out, away, and doing what (for the readout and for tests). */
  census(): { out: number; away: number; doing: Record<string, number> } {
    const doing: Record<string, number> = {};
    let out = 0, away = 0;
    for (const w of this.crowd.people) {
      if (w.away) { away++; continue; }
      out++;
      const t = task(w), k = this.crowd.busy(w) ? "busy" : !t ? "none" : t.coming ? `to ${t.kind}` : t.kind;
      doing[k] = (doing[k] ?? 0) + 1;
    }
    return { out, away, doing };
  }

  /** One person: left far behind (or out of sight with nothing to do, or one too many for the hour), they go, to turn up elsewhere. */
  private look(w: Walker): void {
    const crowd = this.crowd;
    if (w.away || crowd.busy(w)) return;
    const t = task(w), p = w.c.root.position;
    if (!t) { this.rejoin(w); return; }
    // walking but getting nowhere (someone's standing where they're headed): that'll do as there
    if (w.mode !== "walk" || !t.was || Math.hypot(p.x - t.was[0], p.z - t.was[1]) > 0.4) t.was = [p.x, p.z, crowd.now];
    else if (crowd.now - t.was[2] > 3) { t.was = undefined; this.arrived(w); return; }
    const d = Math.hypot(p.x - this.px, p.z - this.pz), inView = seen(this.view, p.x, p.z);
    const over = this.out > this.want;
    if (d > GONE || (d > LOST && !inView) || (!inView && d > 30 && ((t.kind === "idle" && crowd.now > t.until) || (over && d > 45)))) {
      this.drop(w);
      if (over || !this.appear(w, false)) { crowd.park(w); this.out--; }
    }
  }

  // ---- turning up somewhere --------------------------------------------------------------------

  /** Put someone somewhere new round the player with something to do; false if nowhere would do just now. */
  private appear(w: Walker, fresh: boolean): boolean {
    const rnd = this.rnd, kind = w.persona.kind;
    const band: Band = fresh ? { near: 7, far: 105, shown: 0 } : BAND;
    type Cand = { x: number; z: number; w: number; place?: Place; spot?: Spot };
    const places: Cand[] = [], walks: Cand[] = [];
    // (not where they'd be left behind at once: far off and out of view)
    const lost = (x: number, z: number) => Math.hypot(x - this.px, z - this.pz) > LOST - 4 && !seen(this.view, x, z);
    const near = this.placesNear(this.px, this.pz, band.far);
    // (the parties already sat down somewhere: the rest of them join them)
    const parties = new Set<number>();
    for (const p of near) if (p.h.group !== undefined && p.who.length) parties.add(p.h.group);
    let pull = 0;
    for (const p of near) {
      const free = p.h.room - p.who.length;
      if (free <= 0 || p.h.shut || lost(p.x, p.z) || !this.usable(p)) continue;
      let wt = placeWeight(p.h, kind, this.hour, free, p.h.group !== undefined && parties.has(p.h.group), this.heat);
      if (p.h.does) pull += wt;
      // (someone talking to nobody wants company)
      if (p.h.kind === "chat" && p.who.length === 1) wt *= 4;
      if (p === this.pair) wt = Math.max(wt, 0.3) * 20;
      if (wt > 0) places.push({ x: p.x, z: p.z, w: wt, place: p });
    }
    const ws = this.net.near(this.px, this.pz, band.far, true);
    let total = 0;
    for (const k of ws) total += k.len;
    for (let n = 0; n < 14 && total > 0; n++) {
      let at = rnd() * total, k = ws[0]!;
      for (const o of ws) { k = o; at -= o.len; if (at < 0) break; }
      const i = Math.floor(rnd() * k.pts.length), [x, z] = k.pts[i]!;
      if (k.cross[i] || lost(x, z) || this.crowded(x, z, 2.5)) continue;
      walks.push({ x, z, w: ROADS[kind][k.road.kind], spot: { walk: k, i, dir: rnd() < 0.5 ? 1 : -1 } });
    }
    // walking somewhere, or standing about? by who they are, the hour, and what there's most room for
    // (fewer, with a busy pocket near by at its hours: they'd rather be there)
    const share = Math.min(0.92, walkShare(this.hour) * WALKS[kind]) / (1 + Math.min(pull, 12) / 6);
    const first = !places.length || (walks.length && rnd() < share) ? walks : places;
    const hidden = (c: Cand) => this.hidden(c.x, c.z);
    for (const list of [first, first === walks ? places : walks]) {
      for (let tries = 0; tries < 3; tries++) {
        const c = pickSpawn(list, this.px, this.pz, this.view, rnd, band, hidden);
        if (!c) break;
        if (c.spot) {
          const k = c.spot.walk, j = Math.max(0, Math.min(k.pts.length - 1, c.spot.i + c.spot.dir)), q = k.pts[j]!;
          this.crowd.place(w, c.x, c.z, j === c.spot.i ? rnd() * 6.28 : Math.atan2(q[0] - c.x, q[1] - c.z), this.probes.floor(c.x, c.z));
          this.stride(w, c.spot);
          return true;
        }
        // (the place may be big: where they'd stand in it has to do too)
        const ok = (x: number, z: number) => !lost(x, z) && (fresh || spawnable(this.px, this.pz, this.view, x, z, false, { ...band, near: band.near - 6 }) || this.hidden(x, z));
        if (this.enter(w, c.place!, true, ok)) {
          this.pair = c.place!.h.kind === "chat" && c.place!.who.length === 1 ? c.place! : this.pair === c.place ? null : this.pair;
          return true;
        }
        c.w = 0;
      }
    }
    return false;
  }

  /** Is someone at (x, z) hidden from the camera by something solid (all of them: a lamp post in the way hides nobody)? */
  private hidden(x: number, z: number): boolean {
    const base = this.probes.floor(x, z), dx = x - this.eye.x, dz = z - this.eye.z, flat = Math.hypot(dx, dz);
    if (flat < 1) return false;
    // (their chest, a knee to one side, their head to the other)
    for (const [side, h] of [[0, 1.3], [0.45, 0.5], [-0.45, 1.65]] as const) {
      D.set(dx - dz / flat * side, base + h - this.eye.y, dz + dx / flat * side);
      const l = D.length();
      if (!this.probes.sense(V.copy(this.eye), D.multiplyScalar(1 / l), l - 0.8)) return false;
    }
    return true;
  }

  /** Is anyone within `r` of (x, z)? */
  private crowded(x: number, z: number, r: number, but?: Walker): boolean {
    for (const o of this.crowd.people) {
      if (o.away || o === but) continue;
      const p = o.c.root.position;
      if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) return true;
    }
    return false;
  }

  // ---- places ----------------------------------------------------------------------------------

  private placesNear(x: number, z: number, r: number): Place[] {
    const out: Place[] = [];
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
      for (const p of this.places.get(cellKey(cx, cz)) ?? []) if ((p.h.x - x) ** 2 + (p.h.z - z) ** 2 < r * r) out.push(p);
    }
    return out;
  }

  /**
   * Is there anywhere to stand at a place? Its point was set down from a drawing of what's built
   * there, so it may be in a wall, on a counter or under a parked car: then the nearest open ground
   * within a few steps (in front of it first) is used instead, and failing that the place is left empty.
   */
  private usable(p: Place): boolean {
    if (p.checked) return p.ok;
    p.checked = true;
    // (walking up to a counter or a window they stop a little late: more room there)
    const h = p.h, m = h.kind === "queue" || h.kind === "browse" ? 0.5 : 0.32;
    // (a seat set out by the life layer was looked at as it was set out)
    if (h.seat) return p.ok = true;
    const open = (x: number, z: number) => this.roomy(x, z, m) && !this.net.onRoad(x, z, 0.3);
    if (h.kind === "stroll") return p.ok = !!this.strollPoint(p);
    if (open(h.x, h.z)) return p.ok = true;
    for (const r of [0.8, 1.5, 2.3]) for (const turn of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, 3.14]) {
      const a = h.heading + (h.kind === "browse" || h.kind === "queue" ? Math.PI : 0) + turn, x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r;
      if (open(x, z)) { p.x = x; p.z = z; return p.ok = true; }
    }
    return p.ok = false;
  }

  /** Somewhere to walk to inside a place people amble about (from `from`, if given: a straight clear walk from there). */
  private strollPoint(p: Place, from?: P2): P2 | null {
    const h = p.h, rnd = this.rnd, r = Math.max(1.5, h.r);
    for (let tries = 0; tries < 12; tries++) {
      // (from where they are: a few steps off, more likely to be a clear walk than right across the place)
      const a = rnd() * Math.PI * 2, d = from ? 2.5 + rnd() * Math.min(9, r) : Math.sqrt(rnd()) * r;
      const x = (from ? from[0] : h.x) + Math.sin(a) * d, z = (from ? from[1] : h.z) + Math.cos(a) * d;
      if (from && Math.hypot(x - h.x, z - h.z) > r) continue;
      if (!this.roomy(x, z, 0.7) || this.net.onRoad(x, z, 0.4) || this.crowded(x, z, 1.4)) continue;
      if (from && !this.reach(from[0], from[1], x, z)) continue;
      return [x, z];
    }
    return null;
  }

  /** A seat by a place's point: something knee-high to sit on within a step of it, and where on it. */
  private seatAt(p: Place): P2 | null {
    if (p.seat !== undefined) return p.seat;
    if (p.h.seat) return p.seat = p.h.seat;
    const h = p.h, base = this.probes.floor(p.h.x, p.h.z), sx = Math.sin(h.heading), sz = Math.cos(h.heading);
    let d0 = NaN, d1 = NaN;
    // (from a step in front of the point to a step and a half behind it)
    for (let d = -0.8; d <= 1.5; d += 0.1) {
      const g = this.probes.ground(h.x - sx * d, h.z - sz * d, base + 1, 1.6), up = g ? g.y - base : 0;
      if (up > 0.34 && up < 0.62) { if (isNaN(d0)) d0 = d; d1 = d; } else if (!isNaN(d0)) break;
    }
    if (isNaN(d0)) return p.seat = null;
    const d = Math.min((d0 + d1) / 2, d0 + 0.22);
    return p.seat = [h.x - sx * d, h.z - sz * d];
  }

  /**
   * Have someone take up a place: at once (`there`: they turn up at it) or by walking to it. False
   * if there's nowhere left to stand (`ok`, if given, must allow where they'd turn up).
   */
  private enter(w: Walker, p: Place, there: boolean, ok?: (x: number, z: number) => boolean): boolean {
    const h = p.h, rnd = this.rnd, at = { x: p.x, z: p.z, heading: h.heading, r: h.r };
    const t: Task = { kind: h.kind, at: p, until: 0, face: h.kind === "wait" ? h.heading + (rnd() - 0.5) * 0.8 : h.heading, coming: !there };
    let slot: P2 | null = null;
    const apart = (x: number, z: number, d: number) => p.who.every(o => { const s = task(o)?.slot; return !s || Math.hypot(s[0] - x, s[1] - z) >= d; });
    if (h.kind === "queue") {
      const k = p.who.length, s = queueSlot(at, k, 0.95), b = k ? queueSlot(at, k - 1, 0.95) : s;
      if (this.roomy(s[0], s[1]) && this.way(b[0], b[1], s[0], s[1])) slot = s;
    } else if (h.kind === "chat") {
      const n = Math.max(2, Math.min(3, h.room));
      for (let k = 0; k < n && !slot; k++) {
        if (p.who.some(o => task(o)?.ring === k)) continue;
        const s = ringSlot(at, k, n);
        if (this.roomy(s.at[0], s.at[1])) { slot = s.at; t.face = s.face; t.ring = k; }
      }
    } else if (h.kind === "stroll") {
      slot = this.strollPoint(p, there ? undefined : [w.c.root.position.x, w.c.root.position.z]);
    } else if (h.kind === "sit" && this.seatAt(p) && !p.who.some(o => task(o)?.seated)) {
      // they walk up to stand in front of it, turn, and sit (the clip's own origin is a little in front of the hips)
      const s = p.seat!, f = SEAT_FWD * w.c.scale;
      t.seated = [s[0] + Math.sin(h.heading) * f, s[1] + Math.cos(h.heading) * f];
      // (a chair at a table, or round a picnic rug: they come up beside it, not through the table)
      const side = h.seat ? (rnd() < 0.5 ? 1 : -1) * 0.62 : 0;
      slot = h.seat ? [s[0] + Math.cos(h.heading) * side, s[1] - Math.sin(h.heading) * side] : [s[0] + Math.sin(h.heading) * 0.75, s[1] + Math.cos(h.heading) * 0.75];
      if (!this.clear(slot[0], slot[1])) slot = null;
    } else {
      // waiting, looking at a stall (or standing by a seat that's taken): near the point, clear of whoever else is
      const r = h.kind === "browse" ? Math.min(h.r, 0.9) : Math.max(0.6, h.r * 0.8);
      for (let tries = 0; tries < 8 && !slot; tries++) {
        const a = rnd() * Math.PI * 2, d = tries ? Math.sqrt(rnd()) * r : 0, x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
        if (apart(x, z, 0.8) && this.roomy(x, z) && (d < 0.1 || this.way(p.x, p.z, x, z))) slot = [x, z];
      }
    }
    // (walking there: a straight clear walk to where they'll stand, not just to the place)
    const from = w.c.root.position;
    if (slot && !there && Math.hypot(slot[0] - from.x, slot[1] - from.z) > 1 && !this.reach(from.x, from.z, slot[0], slot[1])) return false;
    if (!slot || (ok && !ok(slot[0], slot[1])) || (there && this.crowded(slot[0], slot[1], 0.6, w))) {
      if (!slot && ++p.failed > 4 && !p.who.length) p.ok = false;
      return false;
    }
    t.slot = slot;
    p.who.push(w);
    this.live.add(p);
    w.task = t;
    if (there) {
      this.crowd.place(w, slot[0], slot[1], t.face!, this.probes.floor(slot[0], slot[1]));
      this.settle(w, t, true);
    } else this.crowd.go(w, [slot], h.kind === "stroll" ? 0.45 : 0.22);
    return true;
  }

  /** At their place: start on what's done there (`spawned`: they turned up part-way through it). */
  private settle(w: Walker, t: Task, spawned: boolean): void {
    const crowd = this.crowd, now = crowd.now, rnd = this.rnd;
    const some = (a: number, b: number) => (a + rnd() * (b - a)) * (spawned ? 0.25 + 0.75 * rnd() : 1);
    t.coming = false;
    t.back = false;
    w.fidget = undefined;
    // (a coffee or a tea in hand, at a café table or standing talking)
    w.cup = t.kind === "sit" || t.kind === "chat" ? t.at?.h.cup : undefined;
    switch (t.kind) {
      case "wait": t.until = now + some(35, 110); w.fidget = 1 / 10; break;
      case "browse": t.until = now + some(5, 20); break;
      // (a queue's front is served in a while: see `tick`)
      case "queue": t.until = Infinity; break;
      case "chat": t.until = now + some(30, 90); w.fidget = 0; break;
      case "sit":
        t.until = now + some(40, 130);
        // (walked up to the seat: turn round first)
        if (t.seated && !spawned) { crowd.stay(w, 1.5, t.face); return; }
        break;
      case "stroll": t.until = now + some(40, 120); this.amble(w, t); return;
    }
    this.stand(w, t, spawned);
  }

  /** Stand (or sit) at their place for what's left of their time there. */
  private stand(w: Walker, t: Task, snap = false): void {
    const crowd = this.crowd, secs = Math.min(600, Math.max(0.5, t.until - crowd.now)), face = t.face ?? w.heading;
    if (t.seated) {
      // onto the seat: at once (`snap`) if they've just turned up there, else `update` eases them back onto it
      // (the clip may not have loaded yet: then they stand by it)
      const p = w.c.root.position;
      if (crowd.sit(w, secs, face, SEAT)) {
        if (snap) { p.x = t.seated[0]; p.z = t.seated[1]; }
        return;
      }
      t.seated = undefined;
    }
    crowd.stay(w, secs, face, t.slot, t.kind === "stroll" ? 0.6 : 0.3);
  }

  /** Ambling about a place: on to another point in it. */
  private amble(w: Walker, t: Task): void {
    const p = w.c.root.position, to = this.strollPoint(t.at!, [p.x, p.z]);
    if (!to) { this.crowd.stay(w, 2 + this.rnd() * 4, undefined, t.slot, 0.6); return; }
    t.slot = to;
    this.crowd.go(w, [to], 0.45, 0.8);
  }

  /** No longer at their place (it has room for someone else; a queue moves up). */
  private drop(w: Walker): void {
    const t = task(w), p = t?.at;
    w.task = undefined;
    w.fidget = undefined;
    w.gaze = undefined;
    w.cup = undefined;
    if (!p) return;
    const i = p.who.indexOf(w);
    if (i < 0) return;
    this.lately.set(w, p);
    p.who.splice(i, 1);
    if (p.speaker === w) p.speaker = undefined;
    if (!p.who.length) this.live.delete(p);
    if (p.h.kind === "queue") {
      p.who.forEach((o, k) => {
        const ot = task(o);
        if (!ot || k < i) return;
        ot.slot = queueSlot({ x: p.x, z: p.z, heading: p.h.heading }, k, 0.95);
        if (this.crowd.busy(o) || o.away) return;
        ot.coming = true;
        ot.back = true;
        this.crowd.go(o, [ot.slot], 0.2, 0.8);
      });
    }
  }

  /** A place with people at it, four times a second: a queue's front is served, people talking take turns. */
  private tick(p: Place): void {
    const crowd = this.crowd, now = crowd.now, rnd = this.rnd;
    if (p.h.kind === "queue") {
      const w = p.who[0], t = w && task(w);
      if (w && t && !t.coming && t.until === Infinity && !crowd.busy(w)) {
        t.until = now + 4 + rnd() * 9;
        w.until = t.until;
      }
    } else if (p.h.kind === "chat") {
      const here = p.who.filter(w => !task(w)?.coming && w.mode === "stand" && !w.watch);
      if (here.length < 2) {
        // alone: they look about, and don't wait for ever
        for (const w of here) {
          const t = task(w)!;
          w.gaze = undefined;
          w.fidget = 1 / 8;
          if (p.who.length < 2 && t.until > now + 25) { t.until = now + 8 + rnd() * 14; w.until = t.until; }
        }
        p.speaker = undefined;
        return;
      }
      if (now < p.turnAt && p.speaker && here.includes(p.speaker)) return;
      // someone else's turn to talk: the rest look at them, they look at one of the rest (and may talk with their hands)
      const others = here.filter(w => w !== p.speaker), speaker = others[Math.floor(rnd() * others.length)]!;
      p.speaker = speaker;
      p.turnAt = now + 2.5 + rnd() * 5;
      const head = (w: Walker, out: THREE.Vector3) => out.copy(w.c.root.position).setY(w.c.root.position.y + 1.52 * w.c.scale);
      const listeners = here.filter(w => w !== speaker);
      for (const w of listeners) { w.fidget = 0; w.gaze = head(speaker, w.gaze ?? new THREE.Vector3()); }
      speaker.gaze = head(listeners[Math.floor(rnd() * listeners.length)]!, speaker.gaze ?? new THREE.Vector3());
      if (rnd() < 0.55) crowd.gesture(speaker, GESTURES[Math.floor(rnd() * GESTURES.length)]!);
    }
  }

  // ---- walking ---------------------------------------------------------------------------------

  /** Walk the next stretch from a spot on a walk. */
  private stride(w: Walker, spot: Spot): void {
    const rnd = this.rnd, turn = TURNS[w.persona.kind];
    let leg = this.net.leg(spot, rnd, 24 + rnd() * 22, turn);
    // (at a dead end: back the way they came)
    if (!leg.pts.length) leg = this.net.leg(leg.end, rnd, 24 + rnd() * 22, turn);
    if (!leg.pts.length) { this.idle(w); return; }
    w.task = { kind: "walk", until: 0, spot: leg.end, leg: leg.cross.some(Boolean) ? leg : undefined, dead: leg.dead } satisfies Task;
    this.crowd.go(w, leg.pts, 0.9);
  }

  /** Nothing to do and nowhere to go from here: stand about a while (out of sight, they turn up elsewhere). */
  private idle(w: Walker): void {
    const secs = 5 + this.rnd() * 8;
    w.task = { kind: "idle", until: this.crowd.now + secs };
    this.crowd.stay(w, secs);
  }

  /** From wherever they are: onto the nearest walk they can get to, or a place near by, or nothing. */
  private rejoin(w: Walker): void {
    const p = w.c.root.position, rnd = this.rnd;
    for (const c of this.net.nearest(p.x, p.z, 40).slice(0, 5)) {
      const [x, z] = c.walk.pts[c.i]!;
      if (c.d > 1.2 && !this.reach(p.x, p.z, x, z)) continue;
      const spot: Spot = { walk: c.walk, i: c.i, dir: rnd() < 0.5 ? 1 : -1 };
      if (c.d <= 1.2) this.stride(w, spot);
      else {
        w.task = { kind: "walk", until: 0, spot };
        this.crowd.go(w, [[x, z]], 0.9);
      }
      return;
    }
    if (this.visit(w, 40)) return;
    // (nowhere else to go from here, as deep in a market: they stay on where they were)
    const last = this.lately.get(w);
    if (!last || last.h.shut || last.who.length >= last.h.room || !this.enter(w, last, false)) this.idle(w);
  }

  /** Go to a place within `r` with room, a straight clear walk away (not the one they've just left); false if there's none. */
  private visit(w: Walker, r: number, which?: (k: Doing) => boolean): boolean {
    const p = w.c.root.position, kind = w.persona.kind, last = this.lately.get(w);
    const near = this.placesNear(p.x, p.z, r).filter(q => q !== last && (!which || which(q.h.kind)) && placeWeight(q.h, kind, this.hour, q.h.room - q.who.length, false, this.heat) > 0.2 && this.usable(q));
    for (let tries = 0; tries < 3 && near.length; tries++) {
      const q = near.splice(Math.floor(this.rnd() * near.length), 1)[0]!;
      if (Math.hypot(q.x - p.x, q.z - p.z) > 1 && !this.reach(p.x, p.z, q.x, q.z)) continue;
      if (this.enter(w, q, false)) return true;
    }
    return false;
  }

  /** Done at a place: on to another near by (a stall after a stall, often), or off down the street. */
  private done(w: Walker, t: Task): void {
    this.drop(w);
    if (t.kind === "browse" && this.rnd() < 0.6 && this.visit(w, 30, k => k === "browse")) return;
    if (this.rnd() < LINGER[w.persona.kind] && this.visit(w, 35)) return;
    this.rejoin(w);
  }

  /**
   * About to step onto a road they're crossing: look for traffic, and wait at the kerb if any is
   * coming (not for ever: after a few seconds they go, as people do).
   */
  private kerb(w: Walker, t: Task): void {
    const leg = t.leg!, crowd = this.crowd;
    if (w.mode !== "walk" || w.fleeing || !this.probes.traffic) return;
    const k = leg.pts.length - (w.route?.length ?? 0) - 1;
    if (k < 0 || !leg.cross[k] || (k > 0 && leg.cross[k - 1]) || t.looked === k) return;
    const p = w.c.root.position, [x, z] = leg.pts[k]!;
    if (Math.hypot(x - p.x, z - p.z) > 3.2) return;
    if (t.kerb === undefined) t.kerb = crowd.now;
    if (crowd.now - t.kerb < 7 && this.coming(k > 0 ? leg.pts[k - 1]! : [p.x, p.z], leg, k)) {
      t.rest = [[w.target.x, w.target.y], ...(w.route ?? []).map(q => [q.x, q.y] as [number, number])];
      crowd.stay(w, 1.2, Math.atan2(x - p.x, z - p.z));
      return;
    }
    t.looked = k;
    t.kerb = undefined;
  }

  /** Is a vehicle heading for the crossing that starts at point `k` of a stretch? */
  private coming(from: P2, leg: Leg, k: number): boolean {
    let e = k;
    while (e + 1 < leg.pts.length && leg.cross[e]) e++;
    const [bx, bz] = leg.pts[e]!, mx = (from[0] + bx) / 2, mz = (from[1] + bz) / 2, half = Math.hypot(bx - from[0], bz - from[1]) / 2;
    for (const v of this.probes.traffic!.near(mx, mz, 20 + half)) {
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = mx - v.x, rz = mz - v.z;
      const ahead = rx * fx + rz * fz;
      if (ahead > -3 && ahead < 20 && Math.abs(rx * fz - rz * fx) < half + 2) return true;
    }
    return false;
  }

  // ---- what the crowd asks ---------------------------------------------------------------------

  /** Someone's free (done standing, got away from a fight, let go): back to what they were doing, or on to the next thing. */
  free(w: Walker): boolean {
    const t = task(w), crowd = this.crowd, now = crowd.now, p = w.c.root.position;
    if (!t) this.rejoin(w);
    else if (t.at) {
      const s = t.slot!, off = Math.hypot(p.x - s[0], p.z - s[1]);
      if (now >= t.until && !t.coming) this.done(w, t);
      else if (t.kind === "stroll" && !t.coming) this.amble(w, t);
      else if (off < (t.seated ? 1.1 : 0.5) && !t.coming) this.stand(w, t);
      else if (off < 1 || this.reach(p.x, p.z, s[0], s[1])) {
        // (stepped aside, or called away: back to their spot)
        t.back = !t.coming;
        t.coming = true;
        crowd.go(w, [s], 0.22);
      } else { this.drop(w); this.rejoin(w); }
    } else if (t.kind === "walk" && t.rest) {
      // at the kerb: look again
      const rest = t.rest;
      t.rest = undefined;
      crowd.go(w, rest, 0.9);
    } else if (t.kind === "walk" && t.spot) {
      const s = t.spot, near = this.nearestOn(s, p.x, p.z);
      if (near >= 0) this.stride(w, { walk: s.walk, i: near, dir: s.dir });
      else this.rejoin(w);
    } else this.rejoin(w);
    return true;
  }

  /** the point of a spot's walk within a few steps of (x, z), or −1 */
  private nearestOn(s: Spot, x: number, z: number): number {
    let best = 16, at = -1;
    s.walk.pts.forEach((q, i) => { const d = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (d < best) { best = d; at = i; } });
    return at;
  }

  /** Someone reached the end of the way they were sent: at their place they start on what's done there; walking, the next stretch (or a stop at somewhere they're passing). */
  arrived(w: Walker): void {
    const t = task(w), now = this.crowd.now;
    if (!t) { this.rejoin(w); return; }
    if (t.at) {
      if (t.kind === "stroll" && !t.coming) {
        if (now >= t.until) this.done(w, t);
        else if (this.rnd() < 0.45) this.crowd.stay(w, 2 + this.rnd() * 6, undefined, t.slot, 0.6);
        else this.amble(w, t);
      } else if (t.coming && !t.back) this.settle(w, t, false);
      else { t.coming = false; t.back = false; this.stand(w, t); }
      return;
    }
    if (t.kind !== "walk" || !t.spot) { this.rejoin(w); return; }
    // somewhere to stop near here? (sooner at a dead end than turn straight round)
    const stop = STOPS[w.persona.kind] * (t.dead ? 2.5 : 1);
    if (this.rnd() < stop && this.visit(w, 28)) return;
    this.stride(w, t.spot);
  }

  /** Somewhere to run to, about (dx, dz) from where they are: that way if it's clear, or as near it as there's a clear run. */
  fleeTo(w: Walker, dx: number, dz: number): THREE.Vector2 | null {
    const p = w.c.root.position, l = Math.hypot(dx, dz) || 1, a0 = Math.atan2(dx, dz);
    for (const far of [l, l * 0.6, l * 0.35]) for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3]) {
      const x = p.x + Math.sin(a0 + turn) * far, z = p.z + Math.cos(a0 + turn) * far;
      if (this.roomy(x, z) && this.reach(p.x, p.z, x, z)) return new THREE.Vector2(x, z);
    }
    return new THREE.Vector2(p.x, p.z);
  }

  /** Can someone step from a to b (stepping round somebody): nothing solid there or in between? */
  step(ax: number, az: number, bx: number, bz: number): boolean {
    return this.clear(bx, bz) && this.way(ax, az, bx, bz);
  }

  /** Everyone's been replaced: nobody's anywhere. */
  reset(): void {
    for (const p of this.live) { p.who.length = 0; p.speaker = undefined; }
    this.live.clear();
    this.pair = null;
    this.began = false;
    this.cursor = 0;
  }
}
