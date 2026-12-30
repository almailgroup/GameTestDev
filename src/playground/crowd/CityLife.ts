import * as THREE from "three";
import { modest, type Place as PlaceKind } from "../../engine/character/people/look";
import type { GroundProbe } from "../../engine/animation/FootIK";
import { RISE, RISE_GO, SEAT, SEAT_FWD, SIT } from "../../engine/character/seat";
import type { RayProbe } from "../../engine/player/Mantle";
import type { Hangout, What } from "../../world/kuwait/metro/hangouts";
import type { Road } from "../../world/traffic/roads";
import type { Light } from "../../world/traffic/signals";
import { activityWeight } from "../../world/life/rhythm";
import { fasting, lateOut } from "../../world/life/season";
import { callFor, leadFor, prayerPull, PRAYERS, stayFor, TODAY, type Prayer } from "../../world/life/prayer";
import { atPrayer, carries, company, staysFor, wants, whatOf, type Who } from "./agenda";
import type { Crowd, Director, Persona, Walker } from "./Crowd";
import type { FootMap } from "./footmap";
import type { Indoors, Inside, Leg, Visit } from "./indoors";
import { Router, type Access } from "./routes";
import { bond, Social } from "./social";
import { Boxes, Way, type Footing } from "./steer";
import { BAND, peopleOut, pickSpawn, queueSlot, ringSlot, seen, spawnable, walkShare, WalkNet, type Band, type Crossing, type P2, type Spot, type Terrain, type View } from "./walks";

/**
 * Everyday life in the city: it keeps the crowd's people around the player wherever they go, each
 * out for something. They've somewhere to go, chosen by who they are and the hour (agenda.ts): a
 * shop, the baqala or the co-op, a café, the mall, the souq, work, a bus, a park or the Corniche, the
 * mosque as each prayer comes round, home. They walk there along the pavements, over the roads at the
 * crossings and with the lights (routes.ts), go in at the door and come out again later, some with a
 * bag or a coffee, and on to something else; or, at a place out of doors, they do what's done there:
 * wait at a bus stop, queue at a counter, look in a window, stand and talk, sit on a bench, amble round
 * a park or a market. Some have company, and keep together; people who know each other stop to say
 * hello (social.ts). Whoever is left far behind turns up again somewhere ahead: out of a door, or out
 * of sight; fewer are out in the small hours and the midday heat, most in the evening.
 *
 * The crowd (Crowd.ts) still moves them (steer.ts says which way), and has them entirely while they're
 * hit, fighting or down; afterwards they come back here for something to do.
 */

/** A vehicle, as people see it. */
export interface Vehicle { x: number; z: number; yaw: number; speed?: number; kind?: { length: number; width: number } }

/** What the director asks of the world. */
export interface LifeProbes {
  /** the floor under a point (solids' tops too) */
  ground: GroundProbe;
  /** the first solid along a ray */
  sense: RayProbe;
  /** and the first that hides what's behind it (`sense`, if there's no clear glass to tell apart) */
  sight?: RayProbe;
  /** the top of the open ground at a point: the paving, the sand (not what's built on it) */
  floor: (x: number, z: number) => number;
  /** what's solid on foot, as a map (footmap.ts): without one the probes are asked instead, dearly, and people only go where there's a clear straight way */
  foot?: FootMap | null;
  /** is what's solid round a point known yet (a streamed town)? yes, if not given */
  known?: (x: number, z: number) => boolean;
  /** dry land? (everywhere, if not given) */
  land?: (x: number, z: number) => boolean;
  /** ground nobody's to be on (an airfield inside its fence)? nobody goes or runs in, no place there is anybody's, and whoever's got there all the same is gone */
  shut?: (x: number, z: number) => boolean;
  /** raised paving beside a kerb? (a town whose sidewalks are; none, if not given) */
  paved?: (x: number, z: number) => boolean;
  /** the traffic: what to look out for before crossing a road, and the lights that hold it */
  traffic?: { near(x: number, z: number, r: number): Vehicle[]; signalAt?(x: number, z: number, heading: number): Light | null } | null;
  /** your own vehicles standing or creeping within `r` m, added to `to` (they come and go); true: the first of them's the one you're in */
  yours?: (to: Boxes, x: number, z: number, r: number) => boolean;
  /** its buildings' insides, if they've any (indoors.ts) */
  indoors?: Indoors | null;
  /** somebody's left his shoes on a mosque's rack at (x, y, z), its front the way he faced (`yaw`) the other way round; or (null) has them on again */
  shoes?: (w: Walker, at: { x: number; y: number; z: number; yaw: number } | null) => void;
  /** most time a frame spends on learning the ground somewhere just come to, ms (5, if not given) */
  haste?: number;
  /** chance (the tests give their own) */
  random?: () => number;
}

/** A way in and out of a building: in front of it, the threshold, and inside out of sight; `yaw`: the way in. */
export interface Door { fx: number; fz: number; ix: number; iz: number; yaw: number }

type Kind = Persona["kind"];
type Doing = Hangout["kind"];

/** how much each sort of person likes each thing to do at a place */
const LIKES: Record<Kind, Record<Doing, number>> = {
  stroller: { wait: 0.5, queue: 0.7, browse: 1.3, chat: 1.1, sit: 0.7, stroll: 1.4, enter: 1 },
  commuter: { wait: 1.2, queue: 0.9, browse: 0.3, chat: 0.3, sit: 0.6, stroll: 0.2, enter: 1 },
  loiterer: { wait: 1.3, queue: 0.4, browse: 0.8, chat: 1.6, sit: 1.4, stroll: 0.7, enter: 1 },
  jogger: { wait: 0.05, queue: 0, browse: 0, chat: 0.05, sit: 0.1, stroll: 0.5, enter: 1 },
  nervous: { wait: 0.6, queue: 0.5, browse: 0.7, chat: 0.3, sit: 0.4, stroll: 0.6, enter: 1 },
};
const ROADS: Record<Kind, Record<Road["kind"], number>> = {
  stroller: { highway: 0.5, main: 1, street: 0.9, track: 0 },
  commuter: { highway: 0.8, main: 1.1, street: 0.7, track: 0 },
  loiterer: { highway: 0.3, main: 0.8, street: 1, track: 0 },
  jogger: { highway: 2.4, main: 1, street: 0.3, track: 0 },
  nervous: { highway: 0.5, main: 1, street: 0.9, track: 0 },
};
const WALKS: Record<Kind, number> = { stroller: 0.9, commuter: 1.5, loiterer: 0.45, jogger: 2.1, nervous: 1.2 };

/** does the rain bother them? (as in `Crowd`: the careful and the timid; the hardy shrug it off) */
const minds = (w: Walker): boolean => w.persona.is.careful > 0.55 || w.persona.is.bold < 0.4;
/** what has a window worth a look on the way in */
const WINDOWS: ReadonlySet<string> = new Set(["shop", "mall", "souq", "eat", "cafe"]);
/** people further than this are moved on; further than `LOST` if the camera isn't facing them, m */
const GONE = 150, LOST = 84;
/** how long somebody's kept inside for your watching the door, before they've left some other way, s */
const KEPT = 20;
/** what's open late on a Ramadan evening, and draws people out */
const NIGHTLIFE = new Set<string>(["cafe", "eat", "shop", "mall", "souq", "baqala", "promenade"]);
/** the most of them who are at the mosque at once, as a share of everybody */
const AT_PRAYER = 0.35;
/** where somebody waits by a door for the others: how far to one side of the step in front of it, how far out, m; and how far off it they're out of the way */
const ASIDE = [[1.4, 0.3], [-1.4, 0.3], [1.2, 1.2], [-1.2, 1.2], [2.2, 0.4], [-2.2, 0.4], [0.6, 1.8], [-0.6, 1.8]] as const, CLEAR = 1;
/** and how long somebody done in there waits for whoever they came with, s */
const LINGER = 70;
/** how far off somebody will set out for, m */
const FAR = 190;
const CELL = 64;

/** how often somebody kept waiting shifts about (an idle break), a second, by how they wait (Persona.waits) */
const RESTLESS = { still: 1 / 28, shifts: 1 / 6, paces: 1 / 14, clock: 1 / 12 } as const;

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
export interface Place {
  h: Hangout;
  what: What | null;
  /** who's here or on their way (a queue's in order) */
  who: Walker[];
  /** looked at yet? and whether there's anywhere to stand; (x, z): the point, moved onto open ground if it wasn't */
  checked: boolean;
  ok: boolean;
  x: number;
  z: number;
  /** a seat by the point (looked for when first wanted) */
  seat?: P2 | null;
  /** you're sat there */
  yours?: boolean;
  /** its way in (looked for when first wanted; null: none) */
  door?: Door | null;
  /** when somebody last came out, and how many are inside */
  let: number;
  inside: number;
  /** where it joins the pavements */
  access?: Access[];
  /** somebody serving there, and where they'd stand (null: nowhere) */
  server?: Walker;
  counter?: P2 | null;
  /** talking: whose turn it is, until when */
  speaker?: Walker;
  turnAt: number;
  /** times nobody could be put here, or find a way to it; not tried again until */
  failed: number;
  later: number;
}

/** Where somebody's off to: a place, or just a spot to walk to. */
interface Goal { place: Place | null; x: number; z: number }

/** The floor of a building somebody of the game's own is in (game/diwaniya): what's clear on it, another way round, and what they do at the end of a leg (`next`: true if they've been sent on). */
export interface Hall {
  clear(ax: number, az: number, bx: number, bz: number): boolean;
  round(w: Walker, x: number, z: number, r: number): boolean;
}
/** what someone's doing */
export interface Task {
  hall?: Hall;
  next?: () => boolean;
  kind: "trip" | "door" | "inside" | "with" | "meet" | "serve" | "idle" | Doing;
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
  /** in a building: sent back to a point of their visit they were kept from */
  again?: boolean;
  /** and how often they've gone round somebody since they last got to one */
  rounds?: number;
  /** a trip: where to, how often they've been held up on it, and whether they're waiting for the way to be worked out */
  goal?: Goal;
  stuck?: number;
  thinking?: boolean;
  /** in a mosque: they were there for a prayer, and it's over */
  prayed?: boolean;
  /** a door: going in, or coming out */
  out?: boolean;
  door?: Door;
  /** a trip to a shop: stopped at its window on the way in (walking up to it, then looking: which way they face) */
  window?: { face: number; at: boolean; door: Door };
  /** at a kerb: the point of the way it's before, since when, and the crossing already begun */
  kerb?: number;
  since?: number;
  over?: number;
  /** when they were last clear to go over it */
  went?: number;
  /** (by traffic lights: the cars needn't be stopped for them) */
  lit?: boolean;
  /** going with someone: where they've got to (`by` their side; in at a door after them; inside; out again) */
  stage?: "by" | "door" | "in" | "inside" | "out";
  /** inside: they went in themselves (so it's them who come out) */
  self?: boolean;
  /** in a building there's an inside of: what they've come for, and how far they've got with it (see `onward`) */
  visit?: Visit;
  leg?: number;
  /** in at a real door, or out of it: whose floor they're on */
  on?: Inside | null;
  /** out of sight in there, and due out, but you'd see them come: since when (with somebody: done in there themselves, and waiting for them) */
  held?: number;
  /** waiting for the others by the door */
  for?: boolean;
}

/** People out together: whoever leads is first. */
export interface Party {
  id: number;
  who: Walker[];
  speaker?: Walker;
  turnAt: number;
  /** who's been in after whoever leads since he last went in somewhere */
  been?: Set<Walker>;
}

/** the lights at a crossing: what they showed when last looked at, and since when (NaN: since before) */
interface Watch { x: number; z: number; yaw: number; light: Light | null; since: number; asked: number }

/** a place whose own ways of dressing go before the neighbourhood's (engine/character/people/look.ts) */
const placeOf = (p: Place): PlaceKind | undefined => (p.what === "mosque" ? "mosque" : undefined);
/** so few of one sort (men, women) go to a place that nobody turns up rather than one of them for want of others */
const FEW = 0.15;
const V = new THREE.Vector3(), D = new THREE.Vector3(), F = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
export const task = (w: Walker): Task | undefined => w.task as Task | undefined;
/** The next kerb along a way, after its point `k`: the last point before a road (within a few points; Infinity: none). */
function kerbAfter(way: Way, k: number): number {
  for (let i = k + 1, e = Math.min(way.n, k + 9); i < e; i++) if (way.road[i] && !way.road[i - 1]) return i - 1;
  return Infinity;
}
/** (always red for at least this long, s: signals.ts) */
const RED = 23;

export class CityLife implements Director {
  readonly net: WalkNet;
  readonly router: Router;
  readonly footing: Footing;
  readonly cars = new Boxes();
  readonly social: Social;
  private readonly terrain: Terrain;
  private readonly foot: FootMap | null;
  private readonly places = new Map<number, Place[]>();
  /** the places with anyone at them */
  private readonly live = new Set<Place>();
  /** where each was last (they don't go straight back) */
  private readonly lately = new WeakMap<Walker, Place>();
  private readonly rnd: () => number;
  private view: View = { x: 0, z: 0, fx: 0, fz: 1, cos: -1 };
  private readonly eye = new THREE.Vector3();
  private px = 0;
  private pz = 0;
  hour = 18;
  /** real seconds an hour of the game's day takes, as it's been going */
  private hourSecs = 120;
  private hourWas = NaN;
  private hourAt = 0;
  private pull = prayerPull(18);
  private pullIn = 0;
  /** how hot the day is: 1 the arid summer (the midday streets near empty), 0 a winter's day */
  heat = 1;
  /** how hard it's raining and how thick the blowing dust is, 0 … 1 (see `Crowd.rain`) */
  rain = 0;
  dust = 0;
  private began = false;
  private asleep = false;
  get awake(): boolean {
    return !this.asleep;
  }
  /** just come somewhere new: people turn up anywhere about, not only out of sight, until then */
  private freshTill = -1;
  /** when they last arrived somewhere new */
  private cameAt = -1;
  private cursor = 0;
  private spawnIn = 0;
  private tickIn = 0;
  private carsIn = 0;
  private lookIn = 0;
  private townIn = 0;
  private trimIn = 8;
  /** a place someone's just started talking at alone: the next to appear joins them */
  private pair: Place | null = null;
  /** people waiting for their way to be worked out, one a frame */
  private readonly thinking: Walker[] = [];
  private readonly parties = new Map<number, Party>();
  private partyId = 0;
  private readonly watches: Watch[] = [];
  /** (a way being worked out) */
  private draft = new Way();
  /** the last place looked at's (scratch) */
  private readonly circles: { x: number; y: number; z: number; r: number; person: true }[] = [];
  /** how many are out, how many the hour wants out, and how lively the streets here are (0 … 1) */
  out = 0;
  want = 0;
  /** playing online: is there anybody else nearer (x, z) than you, whose people turn up there? */
  nearerOther: ((x: number, z: number) => boolean) | null = null;
  town = 1;
  /** what's happened so far, for the readout and the tests: trips set out on, ended where they were meant to, given up; in at doors, out of them; ways searched for, and the slowest, ms */
  readonly tally = { trips: 0, arrived: 0, gaveUp: 0, ins: 0, outs: 0, ways: 0, wayMs: 0, wayMax: 0, greetings: 0, waits: 0, hails: 0, windows: 0 };

  constructor(readonly crowd: Crowd, private readonly probes: LifeProbes) {
    const foot = (this.foot = probes.foot ?? null);
    this.rnd = probes.random ?? Math.random;
    this.terrain = {
      clear: (x, z) => this.clear(x, z),
      way: (ax, az, bx, bz) => this.way(ax, az, bx, bz),
      paved: probes.paved,
      known: probes.known,
      path: foot ? (ax, az, bx, bz, cost) => foot.path(ax, az, bx, bz, { reach: 5, most: 2500, cost }) : undefined,
    };
    this.net = new WalkNet(this.terrain);
    this.router = new Router(this.net, foot, (ax, az, bx, bz) => this.way(ax, az, bx, bz));
    if (foot) foot.onChange = (x0, z0, x1, z1) => this.net.invalidate(x0, z0, x1, z1);
    this.footing = {
      gap: (x, z) => ((probes.land && !probes.land(x, z)) || probes.shut?.(x, z) ? 0 : foot ? foot.gap(x, z) : this.clear(x, z) ? 1 : 0),
      road: (x, z) => !!this.net.onRoad(x, z, 0),
    };
    this.social = new Social(crowd, this, this.rnd);
    crowd.director = this;
  }

  /** Take in a town's roads, the places people gather in it and where its roads are crossed (any number of towns: people keep to whatever's near the player). */
  add(roads: Road[], hangouts: Hangout[] = [], crossings: Crossing[] = []): void {
    if (crossings.length) this.net.addCrossings(crossings);
    if (roads.length) this.net.add(roads);
    for (const h of hangouts) {
      if (this.probes.shut?.(h.x, h.z)) continue;
      const key = cellKey(Math.floor(h.x / CELL), Math.floor(h.z / CELL)), list = this.places.get(key);
      const p: Place = { h, what: whatOf(h), who: [], checked: false, ok: false, x: h.x, z: h.z, let: -99, inside: 0, turnAt: 0, failed: 0, later: 0 };
      if (list) list.push(p); else this.places.set(key, [p]);
      this.byHangout.set(h, p);
    }
  }
  private readonly byHangout = new WeakMap<Hangout, Place>();

  /** Let go of some roads, places and crossings taken in with `add` (a streamed town's tile gone out of reach): anyone at those places is moved on. */
  remove(roads: Road[], hangouts: Hangout[] = [], crossings: Crossing[] = []): void {
    if (crossings.length) this.net.removeCrossings(crossings);
    if (roads.length) this.net.remove(new Set(roads));
    for (const h of hangouts) {
      const p = this.byHangout.get(h);
      if (!p) continue;
      for (const w of [...p.who]) {
        this.drop(w);
        if (!w.away && w.mode !== "held" && w.mode !== "lineup") this.retire(w);
      }
      this.live.delete(p);
      if (this.pair === p) this.pair = null;
      p.ok = false; p.checked = true;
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
    if ((pr.land && !pr.land(x, z)) || pr.shut?.(x, z)) return false;
    if (this.foot) return this.foot.gap(x, z) >= 0.3;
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
    if (this.foot) return this.foot.way(ax, az, bx, bz, 0.27);
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
    if (l < 0.05) return true;
    const ux = dx / l, uz = dz / l, y = Math.max(this.probes.floor(ax, az), this.probes.floor(bx, bz));
    D.set(ux, 0, uz);
    for (const [side, h] of [[0, 0.38], [0.3, 0.8], [-0.3, 0.8], [0.3, 1.15], [-0.3, 1.15]] as const) {
      if (this.probes.sense(V.set(ax - uz * side, y + h, az + ux * side), D, l)) return false;
    }
    return true;
  }

  /** Can someone walk straight from a to b, over no road (`over`: none that isn't crossed on foot)? */
  private reach(ax: number, az: number, bx: number, bz: number, over = false): boolean {
    if (this.net.barred(ax, az, bx, bz) || (!over && this.net.crossed) || !this.way(ax, az, bx, bz)) return false;
    // (a ray misses whatever it starts inside, or passes over or under: someone pressed up against a counter mustn't leave through the shop)
    const l = Math.hypot(bx - ax, bz - az);
    for (let d = 0.9; d < l; d += 0.6) if (!this.clear(ax + (bx - ax) * d / l, az + (bz - az) * d / l)) return false;
    return true;
  }

  // ---- each frame ------------------------------------------------------------------------------

  /** Keep the people about `player`, each with something to do; `hour` is the time of day, 0 … 24. */
  update(dt: number, player: THREE.Vector3, camera: THREE.Camera, hour: number): void {
    const crowd = this.crowd, people = crowd.people, now = crowd.now;
    this.asleep = false;
    this.clockOn(dt, hour);
    // (how hot it is out, for whoever's standing in it: the middle of a summer's day, not a winter's one or the night)
    crowd.heat = this.heat * Math.max(0, 1 - Math.abs(hour - 13.5) / 7);
    crowd.rain = this.rain;
    crowd.dust = this.dust;
    // it's come on to rain: whoever's sat or stood about out in it, and minds, gives it up in a moment (and goes for a door: see `choose`)
    if (this.rain > 0.4 && now >= this.shelterIn) {
      this.shelterIn = now + 1.5;
      for (const w of people) {
        const t = w.away || w.floored || !minds(w) ? undefined : task(w);
        if (!t || t.coming || t.at?.what === "bus" || (t.kind !== "sit" && t.kind !== "stroll" && t.kind !== "browse" && t.kind !== "chat" && t.kind !== "wait")) continue;
        if (t.until - now > 8) { t.until = now + 1 + this.rnd() * 7; if (w.mode === "stand" && !crowd.busy(w)) w.until = Math.min(w.until, t.until + (w.seatRise ?? 0)); }
      }
    }
    // what the camera sees of the ground (looking straight down: everything about)
    camera.getWorldDirection(F);
    const flat = Math.hypot(F.x, F.z), lens = camera as THREE.PerspectiveCamera;
    const half = lens.isPerspectiveCamera ? Math.atan(Math.tan(lens.fov * Math.PI / 360) * lens.aspect) + 0.16 : 1;
    this.eye.copy(camera.position);
    const v = this.view;
    v.x = this.eye.x; v.z = this.eye.z; v.fx = F.x / (flat || 1); v.fz = F.z / (flat || 1); v.cos = flat < 0.35 ? -1 : Math.cos(Math.min(3.1, half));
    // (the first time, and after the player's been moved a long way at once, everyone turns up round them at once)
    const jumped = !this.began || Math.hypot(player.x - this.px, player.z - this.pz) > 60;
    this.began = true;
    const vx = jumped || dt <= 0 ? 0 : (player.x - this.px) / dt, vz = jumped || dt <= 0 ? 0 : (player.z - this.pz) / dt;
    this.px = player.x;
    this.pz = player.z;
    if (jumped) {
      this.freshTill = now + 3;
      this.cameAt = now;
      this.thinking.length = 0;
      this.watches.length = 0;
      this.social.clear();
      for (const w of people) {
        if (!w.away && crowd.busy(w)) continue;
        if (w.away && !w.task) continue;
        this.retire(w);
      }
    }
    const fresh = now < this.freshTill;
    this.learn(fresh);
    this.out = 0;
    for (const w of people) if (!w.away) this.out++;
    this.townIn -= dt;
    if (this.townIn <= 0 || jumped) { this.townIn = 2; this.town = this.lively(); }
    this.want = Math.round(people.length * peopleOut(hour, this.heat) * this.town);
    // one or two a frame: anyone left behind, or with nothing to do, is moved on
    for (let k = Math.min(3, people.length); k > 0; k--) this.look(people[this.cursor++ % people.length]!);
    // somebody's way worked out
    const w0 = this.thinking.shift();
    if (w0) this.setOut(w0);
    this.spawnIn -= dt;
    if (this.out < this.want && (fresh || this.spawnIn <= 0)) {
      this.spawnIn = 0.2;
      // (the buildings say who's about there: just arrived, and they aren't in yet, a moment)
      if (now < this.cameAt + 10 && crowd.whereAt?.(this.px, this.pz).unsure) this.freshTill = now + 3;
      else for (let k = fresh ? 5 : 1; k > 0 && this.out < this.want; k--) {
        const w = this.spare();
        if (!w) { this.hurry(); break; }
        if (!this.appear(w, fresh)) break;
      }
    }
    for (const w of people) {
      const t = w.away ? undefined : task(w);
      // sitting down: onto the seat from where they stood in front of it
      // (unless they're walking onto it or up off it by the clip's own steps: see `Crowd.sit`)
      if (t?.seated && w.seat && !w.seatWay) {
        const p = w.c.root.position, dx = t.seated[0] - p.x, dz = t.seated[1] - p.z, d = Math.hypot(dx, dz), go = Math.min(d, dt * 0.9);
        if (d > 1e-3) { p.x += dx / d * go; p.z += dz / d * go; }
      }
    }
    this.carsIn -= dt;
    if (this.carsIn <= 0) { this.carsIn = 0.15; this.seeCars(vx, vz); }
    this.lookIn -= dt;
    if (this.lookIn <= 0) {
      this.lookIn = 0.12;
      for (const p of this.parties.values()) this.together(p);
      this.social.update();
    }
    this.tickIn -= dt;
    if (this.tickIn <= 0) {
      this.tickIn = 0.25;
      for (const p of this.live) this.tick(p);
      // (in a mosque they stay through the prayer: and whoever's there early waits for it, rather than walk out again before
      // the call. But not whoever's still in there from the last one, waiting their turn at the door: a full mosque takes
      // longer to empty than the next call is off, and half of Maghrib's stood in there till Isha)
      const early = this.pull.go > 0;
      for (const w of people) {
        const t = w.away ? task(w) : undefined;
        if (t?.kind !== "inside") continue;
        const mosque = t.at!.what === "mosque";
        if (mosque && this.pull.pray) t.prayed = true;
        if (now >= t.until && !(mosque && (this.pull.pray || (early && !t.prayed)))) this.comeOut(w, t);
      }
      this.watchLights();
      // (in Ramadan nobody has a glass in their hand by day)
      if (fasting(hour)) for (const w of people) if (w.cup) w.cup = undefined;
    }
  }

  private pullAt(hour: number): ReturnType<typeof prayerPull> { const s = this.hourSecs; return prayerPull(hour, leadFor(s), TODAY.times, callFor(s), stayFor(s)); }
  private hourSaid = NaN;
  /** The hour, and how fast the day's going (for how early people set out for the prayers). */
  private clockOn(dt: number, hour: number): void {
    this.hour = hour;
    if ((this.pullIn -= dt) <= 0) { this.pullIn = 0.25; this.pull = this.pullAt(hour); }
    if (Number.isNaN(this.hourWas)) this.hourWas = hour;
    this.hourAt += dt;
    if (this.hourAt < 4) return;
    let d = hour - this.hourWas;
    if (d < -12) d += 24;
    // (the clock set by hand: a day of 48 minutes; stood still: a prayer's only as long as it is, or it'd never end)
    // (and a pace is believed once it's been seen twice running: a clock that skipped a few seconds isn't a quicker day, and sent people off to the next prayer early)
    const secs = d > 1e-4 && d < 0.5 ? this.hourAt / d : Math.abs(d) < 1e-6 ? 3600 : 120;
    if (Number.isNaN(this.hourSaid) || Math.abs(secs - this.hourSaid) < 0.1 * secs) this.hourSecs = secs;
    this.hourSaid = secs;
    this.hourWas = hour;
    this.hourAt = 0;
  }

  /** A little more of the ground round here: what's solid, the walks, where they join (all there's time for, just come somewhere). */
  private learn(fresh: boolean): void {
    if (this.learnt.v === this.net.version && Math.hypot(this.px - this.learnt.x, this.pz - this.learnt.z) < 10 && !fresh) { if (--this.learnt.again > 0) return; }
    const t0 = performance.now(), foot = this.foot, most = this.probes.haste ?? 5;
    let more = true;
    for (let k = 0; more && (k < 1 || (fresh && performance.now() - t0 < most)); k++) {
      more = false;
      if (foot?.warm(this.px, this.pz, fresh ? 90 : 130)) more = true;
      if (this.net.warm(this.px, this.pz, fresh ? 110 : 165)) more = true;
    }
    // (all known for now: looked at again when you've gone on a bit, or something's changed)
    if (!more) { this.learnt.v = this.net.version; this.learnt.x = this.px; this.learnt.z = this.pz; this.learnt.again = 40; }
    if (foot && --this.trimIn < 0) { this.trimIn = 900; foot.trim(this.px, this.pz, 260); }
  }
  private readonly learnt = { v: -1, x: NaN, z: NaN, again: 0 };

  /** How lively the streets are round here: a town's shops and doors about, or a road through the desert. */
  private lively(): number {
    let n = 0;
    for (const p of this.placesNear(this.px, this.pz, 120)) n += p.h.kind === "enter" && p.what === "home" ? 0.45 : 1;
    // (a late Ramadan evening by the shops and the cafés: whoever's out is out here, before you, and not off down the side streets)
    const l = lateOut(this.hour);
    if (l > 0) { let open = 0; for (const p of this.placesNear(this.px, this.pz, 75)) if (p.what && NIGHTLIFE.has(p.what)) open++; this.late = l * Math.min(1, open / 6); } else this.late = 0;
    return Math.min(1, 0.4 + n / 45);
  }
  /** 0 … 1: how much of that it is just now, here */
  private late = 0;
  /** how much sooner than elsewhere somebody turns up, or sets out for, (x, z) then: before you and near, not behind you or far off (1: no sooner) */
  private drawn(x: number, z: number): number {
    if (!this.late) return 1;
    const dx = x - this.px, dz = z - this.pz, d = Math.hypot(dx, dz), on = (dx * this.view.fx + dz * this.view.fz) / Math.max(d, 1), k = (d < 10 || on > 0.6 ? 3 : on > 0 ? 1.2 : 0.4) * (d < 48 ? 1 : d < 70 ? 0.6 : 0.2);
    return 1 + (k - 1) * this.late;
  }

  /** The vehicles near, for the steering and for looking out: the traffic's, and yours as you drive it. */
  private seeCars(vx: number, vz: number): void {
    const b = this.cars, tr = this.probes.traffic;
    b.n = 0;
    const sp = Math.hypot(vx, vz);
    // (you at a car's speed: you're in one)
    if (sp > 6.5 && sp < 80) b.add(this.px, this.pz, Math.atan2(vx, vz), 1, 2.4, sp);
    // (one left on a pavement, or sat in there: walked round, or they'd shove it off its wheels)
    const first = b.n;
    if (this.probes.yours?.(b, this.px, this.pz, 40)) this.makeWay(b, first);
    if (tr) for (const v of tr.near(this.px, this.pz, 62)) {
      const k = v.kind;
      b.add(v.x, v.z, v.yaw, k ? k.width / 2 : 0.95, k ? k.length / 2 : 2.3, v.speed ?? 8);
    }
    // whoever's in the way of something coming fast gets out of it
    for (let i = 0; i < b.n; i++) {
      const v = b.v[i]!;
      if (v < 5) continue;
      const s = b.s[i]!, c = b.c[i]!, hw = b.hw[i]! + 0.45, far = b.hl[i]! + v * 1.1;
      for (const w of this.crowd.people) {
        if (w.away || w.mode === "physical" || w.fleeing || w.ghost || this.crowd.busy(w)) continue;
        const p = w.c.root.position, dx = p.x - b.x[i]!, dz = p.z - b.z[i]!;
        if (Math.abs(dx) > 40 || Math.abs(dz) > 40) continue;
        const on = dx * s + dz * c, side = dx * c - dz * s;
        if (on < 0 || on > far || Math.abs(side) > hw) {
          // (gone by within a stride of them, fast: enough to make anybody jump)
          if (v > 9 && Math.abs(on) < b.hl[i]! + 1 && Math.abs(side) < hw + 0.9) this.crowd.alertTo(w, b.x[i]! + s * v * 0.5, b.z[i]! + c * v * 0.5, 1.6, Math.min(1, v / 18));
          continue;
        }
        // (sideways, off its line)
        const to = side >= 0 ? 1 : -1;
        this.crowd.scare(w, p.x + c * to * 3.2 + s * 0.8, p.z - s * to * 3.2 + c * 0.8, p.x - c * to, p.z + s * to);
      }
    }
  }

  /** Whoever's right before or behind your car as it creeps along steps out of its way, to the nearer side: it can't push them, and they'd hold it there. */
  private makeWay(b: Boxes, i: number): void {
    const s = b.s[i]!, c = b.c[i]!, hw = b.hw[i]! + 0.3, hl = b.hl[i]! + 0.35;
    for (const w of this.crowd.people) {
      if (w.away || w.mode === "physical" || w.ghost || w.seat) continue;
      const p = w.c.root.position, dx = p.x - b.x[i]!, dz = p.z - b.z[i]!, side = dx * c - dz * s;
      if (Math.abs(side) > hw || Math.abs(dx * s + dz * c) > hl) continue;
      // (a wall that way: the other)
      const to = (side >= 0 ? 1 : -1) * (this.footing.gap(p.x + c * Math.sign(side || 1) * 0.6, p.z - s * Math.sign(side || 1) * 0.6) < 0.25 ? -1 : 1);
      this.crowd.stepAside(w, c * to, -s * to);
    }
  }

  /** Nobody's out (the player's left town): they cost nothing until `update` is next called. */
  sleep(): void {
    if (this.asleep) return;
    this.asleep = true;
    this.began = false;
    this.thinking.length = 0;
    this.social.clear();
    for (const w of this.crowd.people) {
      if (w.mode === "held" || w.mode === "lineup") { this.drop(w); continue; }
      if (!w.away || w.task) this.retire(w);
    }
  }

  /** How many are out, away, and doing what (for the readout and for tests). */
  census(): { out: number; away: number; doing: Record<string, number> } {
    const doing: Record<string, number> = {};
    let out = 0, away = 0;
    for (const w of this.crowd.people) {
      const t = task(w);
      if (w.away) { away++; if (t?.kind === "inside") doing.inside = (doing.inside ?? 0) + 1; continue; }
      out++;
      const k = this.crowd.busy(w) ? "busy" : !t ? "none" : t.kind === "trip" ? (t.thinking ? "thinking" : `to ${t.goal?.place ? t.goal.place.what ?? "meet" : "stroll"}`) : t.coming ? `to ${t.kind}` : t.kind;
      doing[k] = (doing[k] ?? 0) + 1;
    }
    return { out, away, doing };
  }

  /** One person: left far behind (or out of sight with nothing to do, or one too many for the hour), they go, to turn up elsewhere. */
  private look(w: Walker): void {
    const crowd = this.crowd, now = crowd.now;
    if (w.away || crowd.busy(w)) return;
    const t = task(w), p = w.c.root.position;
    if (!w.floored && t?.kind !== "serve" && this.probes.shut?.(p.x, p.z)) { this.retire(w); return; }
    if (!t) { this.think(w); return; }
    // walking but getting nowhere (someone's standing where they're headed, or there's no way through after all)
    if (w.mode !== "walk" || w.hold || w.ghost || !t.was || Math.hypot(p.x - t.was[0], p.z - t.was[1]) > 0.5) t.was = [p.x, p.z, now];
    // (stopped dead, with nothing they're waiting for: that's known sooner than a shuffle is)
    else if (now - t.was[2] > (w.v < 0.1 ? 2 : 3.5)) {
      t.was = undefined;
      if (t.kind === "trip") {
        this.tally.gaveUp += (t.stuck ?? 0) >= 2 ? 1 : 0;
        // (no way on from here whatever they try, and nobody looking: they turn up somewhere else)
        if ((t.stuck ?? 0) >= 2 && !w.party && !seen(this.view, p.x, p.z)) this.retire(w); else this.think(w, (t.stuck ?? 0) + 1);
      }
      else if (t.kind === "with") this.leaveParty(w, true);
      else if (t.kind === "meet") this.social.abandon(w);
      else this.arrived(w);
      return;
    }
    if (this.pull.go > 0 && this.called(w, t)) return;
    const d = Math.hypot(p.x - this.px, p.z - this.pz), inView = seen(this.view, p.x, p.z), over = this.out > this.want;
    // (at a doorway, or going along with somebody who isn't left behind: not now)
    if (t.kind === "door" || t.kind === "with" || t.kind === "meet") { if (d < GONE + 30) return; }
    // (nearly where they were going, near you: let them get there)
    const g = t.kind === "trip" ? t.goal : undefined, lost = g && Math.hypot(g.x - this.px, g.z - this.pz) < 85 ? LOST + 32 : LOST - 22 * this.late;
    if ((d > GONE && !inView) || d > GONE + 50 || (d > lost && !inView) || (!inView && d > 30 && ((t.kind === "idle" && now > t.until) || (over && d > 40)))) this.retire(w);
  }

  /**
   * The call to prayer's out (or about to be): most of the men drop what they're about and make for the
   * nearest mosque, some sooner than others; each makes up their mind once.
   */
  private called(w: Walker, t: Task): boolean {
    if (t.thinking || t.coming || t.kind === "door" || t.kind === "with" || t.kind === "meet" || t.kind === "serve" || t.kind === "queue" || t.goal?.place?.what === "mosque" || t.at?.what === "mosque" || w.ghost || w.hold || w.onRoad) return false;
    const now = this.crowd.now, was = this.heard.get(w), k = bond(w.seed, PRAYERS.indexOf(this.pull.next) * 7919 + 3);
    if (was && was.for === this.pull.next && now - was.at < 900) return false;
    // (some set out at the first of it, some only as it's called)
    if (this.pull.go < 0.34 + 0.42 * k) return false;
    this.heard.set(w, { for: this.pull.next, at: now });
    const who = this.who(w);
    if (who.immodest) return false;
    if (bond(w.seed + 13, PRAYERS.indexOf(this.pull.next) * 104729 + 5) > (who.woman ? 0.2 : who.elder ? 0.92 : who.kind === "jogger" ? 0.3 : 0.74)) return false;
    // (not everybody: the streets go on)
    let ins = 0;
    for (const o of this.crowd.people) if (task(o)?.at?.what === "mosque" || task(o)?.goal?.place?.what === "mosque") ins++;
    if (ins >= Math.max(5, this.crowd.people.length * AT_PRAYER)) return false;
    return this.toMosque(w, t);
  }
  /** Off to the nearest mosque there's a way to; false: there's none. */
  toMosque(w: Walker, t = task(w)): boolean {
    const p = w.c.root.position, now = this.crowd.now;
    let best: Place | null = null, bd = 170;
    for (const q of this.placesNear(p.x, p.z, 170)) {
      if (q.what !== "mosque" || q.h.kind !== "enter" || (q.checked && !q.ok) || now < q.later || q.inside >= q.h.room) continue;
      const d = Math.hypot(q.h.x - p.x, q.h.z - p.z);
      if (d < bd && Math.hypot(q.h.x - this.px, q.h.z - this.pz) < 140) { bd = d; best = q; }
    }
    if (!best || !this.usable(best) || !this.joins(this.from(w), this.accessOf(best))) return false;
    if (t?.at) this.drop(w);
    this.resume(w, { place: best, x: best.x, z: best.z });
    // (the prayer won't wait for them)
    w.keen = now + 300;
    return true;
  }
  private readonly heard = new WeakMap<Walker, { for: Prayer; at: number }>();

  /** Playing online: whoever's nobody's business but their own now (strolling along, or far off) and nearer another player goes on in that one's game. */
  handOver(w: Walker, always = false): boolean {
    if (always && !w.away) { this.leaveParty(w, false); this.drop(w); w.task = undefined; return true; }
    const t = task(w); if (w.away || w.guest || w.party || this.crowd.busy(w) || w.floored || w.ghost || (t && t.kind !== "trip" && t.kind !== "idle")) return false;
    this.drop(w); w.task = undefined; return true;
  }

  /** They go (out of sight), and whoever's with them; to turn up elsewhere, as someone's wanted. */
  private retire(w: Walker): void {
    const party = w.party ? this.parties.get(w.party) : undefined;
    this.social.forget(w);
    if (party && party.who[0] === w) for (const o of [...party.who]) if (o !== w) { this.leaveParty(o, false); if (!this.crowd.busy(o) || o.away) { this.drop(o); this.putAway(o); } else this.drop(o); }
    this.leaveParty(w, false);
    this.drop(w);
    this.putAway(w);
  }
  /** Everybody's out, and one's wanted for a part of somebody else's (game/services: a rider with your dinner): whoever `fits`, is out of sight and furthest off comes home early. */
  lend(fits: (w: Walker) => boolean): Walker | null {
    let best: Walker | null = null, most = 18;
    for (const w of this.crowd.people) {
      const p = w.c.root.position, d = Math.hypot(p.x - this.px, p.z - this.pz);
      if (w.away || d <= most || w.party || w.mode === "held" || w.mode === "lineup" || this.crowd.busy(w) || task(w)?.kind === "serve" || !fits(w) || (d < 90 && seen(this.view, p.x, p.z))) continue;
      best = w; most = d;
    }
    if (best) this.retire(best);
    return best;
  }
  private putAway(w: Walker): void {
    if (!w.away) this.out--;
    this.crowd.park(w);
    w.carry = null;
    w.cup = undefined;
  }

  /**
   * Somebody who isn't out, nor in anywhere, to turn up about (x, z): a man or a woman as likely as
   * they'd be there. Where hardly any of one sort go (women at the works), nobody rather than them.
   */
  private spare(x = this.px, z = this.pz): Walker | null {
    const share = this.crowd.womenAt(x, z), woman = share !== null && this.rnd() < share, works = this.crowd.whereAt?.(x, z).place === "works";
    let other: Walker | null = null;
    for (const w of this.crowd.people) {
      if (!w.away || w.task || w.mode === "held" || w.mode === "lineup") continue;
      // (nobody goes for a run among the workshops)
      if (works && w.persona.kind === "jogger") continue;
      if (share === null || (w.c.params.sex === "female") === woman) return w;
      other ??= w;
    }
    return share !== null && (woman ? 1 - share : share) < FEW ? null : other;
  }

  /** (more wanted out than there are to spare: somebody who's been in somewhere a while comes out) */
  private hurry(): void {
    let best: Task | null = null;
    for (const w of this.crowd.people) { const t = w.away ? task(w) : undefined; if (t?.kind === "inside" && (!best || t.until < best.until)) best = t; }
    if (best) best.until = Math.min(best.until, this.crowd.now);
  }

  // ---- turning up somewhere --------------------------------------------------------------------

  /** Put someone somewhere new round the player with something to do; false if nowhere would do just now. */
  private appear(w: Walker, fresh: boolean): boolean {
    const rnd = this.rnd, kind = w.persona.kind;
    // out of a door: in view or not (nobody sees who's behind it)
    if (rnd() < (fresh ? 0.12 : 0.62) && this.outOfDoor(w)) { this.gather(w); return true; }
    const was = fresh ? FRESH : BAND, band: Band = this.late ? { ...was, far: was.far - 45 * this.late } : was;
    type Cand = { x: number; z: number; w: number; place?: Place; spot?: Spot };
    const places: Cand[] = [], walks: Cand[] = [];
    // (not where they'd be left behind at once: far off and out of view)
    const lost = (x: number, z: number) => Math.hypot(x - this.px, z - this.pz) > LOST - 4 - 22 * this.late && !seen(this.view, x, z) || !!this.nearerOther?.(x, z);
    const near = this.placesNear(this.px, this.pz, band.far), who = this.who(w);
    // (the parties already sat down somewhere: the rest of them join them)
    const parties = new Set<number>();
    for (const p of near) if (p.h.group !== undefined && p.who.length) parties.add(p.h.group);
    let pull = 0;
    for (const p of near) {
      const free = p.h.room - p.who.length;
      if (p.h.kind === "enter" || free <= 0 || p.h.shut || (p.checked && !p.ok) || lost(p.x, p.z)) continue;
      let wt = placeWeight(p.h, kind, this.hour, free, p.h.group !== undefined && parties.has(p.h.group), this.heat) * (p.h.does ? 1 : wants(p.what, who, this.hour, this.heat, this.pull.go));
      if (p.h.does) pull += wt;
      // (someone talking to nobody wants company)
      if (p.h.kind === "chat" && p.who.length === 1) wt *= 4;
      if (p === this.pair) wt = Math.max(wt, 0.3) * 20;
      wt *= this.drawn(p.x, p.z);
      if (wt > 0) places.push({ x: p.x, z: p.z, w: wt, place: p });
    }
    const ws = this.net.near(this.px, this.pz, band.far, true);
    let total = 0;
    for (const k of ws) total += k.len;
    for (let n = 0; n < 14 && total > 0; n++) {
      let at = rnd() * total, k = ws[0]!;
      for (const o of ws) { k = o; at -= o.len; if (at < 0) break; }
      const i = Math.floor(rnd() * k.pts.length), [x, z] = k.pts[i]!;
      if (k.cross[i] || (k.links && !k.links.length && k.len < 60) || lost(x, z) || this.crowded(x, z, 2.5)) continue;
      walks.push({ x, z, w: ROADS[kind][k.road.kind] * this.drawn(x, z), spot: { walk: k, i, dir: rnd() < 0.5 ? 1 : -1 } });
    }
    // walking somewhere, or standing about? by who they are, the hour, and what there's most room for
    // (fewer, with a busy pocket near by at its hours: they'd rather be there)
    const share = Math.min(0.92, walkShare(this.hour) * 1.5 * WALKS[kind]) / (1 + Math.min(pull, 12) / 6);
    const first = !places.length || (walks.length && rnd() < share) ? walks : places;
    const hidden = (c: Cand) => this.hidden(c.x, c.z);
    for (const list of [first, first === walks ? places : walks]) {
      for (let tries = 0; tries < 3; tries++) {
        const c = pickSpawn(list, this.px, this.pz, this.view, rnd, band, hidden);
        if (!c) break;
        if (c.spot) {
          const k = c.spot.walk, j = Math.max(0, Math.min(k.pts.length - 1, c.spot.i + c.spot.dir)), q = k.pts[j]!;
          this.crowd.place(w, c.x, c.z, j === c.spot.i ? rnd() * 6.28 : Math.atan2(q[0] - c.x, q[1] - c.z), this.probes.floor(c.x, c.z));
          this.out++;
          this.think(w);
          // (nobody saw them come: some have their hands full already)
          if (rnd() < 0.18) this.give(w, rnd() < 0.7 ? "bag" : "coffee");
          else if (rnd() < 0.12) w.carry = "phone";
          this.gather(w);
          return true;
        }
        // (the place may be big: where they'd stand in it has to do too)
        const ok = (x: number, z: number) => !lost(x, z) && (fresh || spawnable(this.px, this.pz, this.view, x, z, false, { ...band, near: band.near - 6 }) || this.hidden(x, z));
        if (this.usable(c.place!) && this.enter(w, c.place!, true, ok)) {
          this.out++;
          this.pair = c.place!.h.kind === "chat" && c.place!.who.length === 1 ? c.place! : this.pair === c.place ? null : this.pair;
          return true;
        }
        c.w = 0;
      }
    }
    return false;
  }

  /** Somebody comes out of a door near by: out of the shops, the offices at two, the mosque after a prayer, home. False: no door will do. */
  private outOfDoor(w: Walker): boolean {
    const who = this.who(w), rnd = this.rnd;
    let total = 0;
    const near: Place[] = [], ws: number[] = [], over = !this.pull.pray && this.pullAt(this.hour - 0.3).pray;
    for (const p of this.placesNear(this.px, this.pz, 95)) {
      if (p.h.kind !== "enter" || p.h.shut || (p.checked && !p.ok) || this.crowd.now - p.let < 5 || this.crowd.now < p.later) continue;
      const d = Math.hypot(p.x - this.px, p.z - this.pz);
      if (d < 9 || this.nearerOther?.(p.x, p.z)) continue;
      if (p.what === "mosque" && !over) continue;
      // (whoever went in an hour ago; from home, about as many as are out and about; a mosque's, once they've prayed)
      // (whose way out of a mosque it'd be: a man's, mostly)
      const k = (p.what === "home" ? 0.35 : p.what === "mosque" ? (who.kind === "jogger" ? 0 : who.woman ? 0.2 : 1.6) : 0.15 + wants(p.what, who, this.hour - 0.7, this.heat, 0)) * Math.exp(-d / 48) * this.drawn(p.x, p.z);
      near.push(p); ws.push(k); total += k;
    }
    for (let tries = 0; tries < 3 && total > 1e-6; tries++) {
      let at = rnd() * total, i = 0;
      for (; i < near.length - 1; i++) { at -= ws[i]!; if (at < 0) break; }
      const p = near[i]!;
      total -= ws[i]!; ws[i] = 0;
      const door = this.usable(p) ? this.doorOf(p) : null;
      if (!door || !this.reachable(p)) continue;
      const t: Task = { kind: "inside", at: p, until: 0, door };
      p.inside++;
      w.task = t;
      if (this.comeOut(w, t)) return true;
      p.inside--;
      w.task = undefined;
    }
    return false;
  }

  /** Whether they've company, and who: others who aren't out join them. */
  private gather(w: Walker): void {
    const n = company(this.who(w), this.hour, this.rnd);
    if (n < 2) return;
    const party: Party = { id: ++this.partyId, who: [w], turnAt: 0 };
    const sex = w.c.params.sex, p = w.c.root.position, share = this.crowd.womenAt(p.x, p.z);
    // (a couple or a family: one of each at least; but where hardly any women go, it's workmates)
    const family = share === null || share >= FEW, couple = n === 2 && this.rnd() < 0.55;
    for (const o of this.crowd.people) {
      if (party.who.length >= n || this.out >= this.want + 2) break;
      if (!o.away || o.task || o === w || o.persona.kind === "jogger" || o.mode === "held" || o.mode === "lineup") continue;
      // (or friends of a sort)
      if (family && (couple || n > 3) ? party.who.length === 1 && o.c.params.sex === sex : o.c.params.sex !== sex) continue;
      const inside = task(w)?.kind === "door", at = task(w)?.at;
      // (in a mosque with them: as they'd have gone in, not as they were last seen out in the street)
      if (inside && at?.what === "mosque" && !modest(o.c.params)) continue;
      // (beside them, or behind; no room there: they come by themselves)
      const k = party.who.length, a = w.heading + (k % 2 ? -1 : 1) * 1.5, r = 0.62 + 0.2 * (k >> 1);
      let x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
      if (!inside && !this.clear(x, z)) { x = p.x - Math.sin(w.heading) * 0.8 * k; z = p.z - Math.cos(w.heading) * 0.8 * k; if (!this.clear(x, z)) break; }
      party.who.push(o);
      o.party = party.id;
      o.match = undefined;
      o.task = { kind: "with", until: 0, stage: inside ? "inside" : "by", at: inside ? at : undefined, door: inside ? task(w)!.door : undefined } satisfies Task;
      if (inside) { (party.been ??= new Set()).add(o); at!.inside++; continue; }
      this.crowd.place(o, x, z, w.heading, this.probes.floor(p.x, p.z));
      this.crowd.stay(o, 4, w.heading);
      this.out++;
    }
    if (party.who.length < 2) return;
    w.party = party.id;
    this.parties.set(party.id, party);
  }

  /** Is someone at (x, z) hidden from the camera by something solid (all of them: a lamp post in the way hides nobody)? `base`: what they stand on, in a building. */
  hidden(x: number, z: number, base = this.probes.floor(x, z)): boolean {
    const dx = x - this.eye.x, dz = z - this.eye.z, flat = Math.hypot(dx, dz);
    if (flat < 1) return false;
    // (their chest, a knee to one side, their head to the other)
    for (const [side, h] of HIDES) {
      D.set(dx - dz / flat * side, base + h - this.eye.y, dz + dx / flat * side);
      const l = D.length();
      if (!(this.probes.sight ?? this.probes.sense)(V.copy(this.eye), D.multiplyScalar(1 / l), l - 0.8)) return false;
    }
    return true;
  }

  /** Would you see somebody on the floor at (x, y, z) come or go, or be right next to them? */
  private before(x: number, y: number, z: number): boolean {
    const d = Math.hypot(x - this.px, z - this.pz);
    return (d < 1.5 && Math.abs(y + 1.6 - this.eye.y) < 2.2) || (d < 60 && seen(this.view, x, z) && !this.hidden(x, z, y));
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

  placesNear(x: number, z: number, r: number): Place[] {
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
  usable(p: Place): boolean {
    if (p.checked) return p.ok;
    p.checked = true;
    const h = p.h;
    if (h.kind === "enter") { const d = this.doorOf(p); if (d) { p.x = d.fx; p.z = d.fz; } return p.ok = !!d; }
    // (walking up to a counter or a window they stop a little late: more room there)
    const m = h.kind === "queue" || h.kind === "browse" ? 0.5 : 0.32;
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

  /**
   * The way into a building at a place, or null if there's none: the one spot in here that knows
   * where a door is (a world with doors of its own answers here instead). At a door or a gate (`enter`)
   * it's just there, the step in front of it clear; at a shop's window or a counter, the wall behind
   * it does, if it's a building's: tall, and thick enough to be out of sight in.
   */
  doorOf(p: Place): Door | null {
    if (p.door !== undefined) return p.door;
    const h = p.h, sx = Math.sin(h.heading), sz = Math.cos(h.heading), foot = this.foot;
    if (h.kind === "enter") {
      for (const d of [0.7, 1, 1.4, 0.5, 1.9]) {
        const x = h.x - sx * d, z = h.z - sz * d;
        if (this.clear(x, z) && !this.net.onRoad(x, z, 0)) return p.door = { fx: x, fz: z, ix: h.x + sx * 1.45, iz: h.z + sz * 1.45, yaw: h.heading };
      }
      return p.door = null;
    }
    if (h.kind !== "browse" && h.kind !== "queue") return p.door = null;
    // (a shop's real door, where there are such)
    const real = this.probes.indoors?.door(p.x, p.z, 4.5);
    if (real && this.clear(real.x + real.nx * 0.9, real.z + real.nz * 0.9)) return p.door = { fx: real.x + real.nx * 0.9, fz: real.z + real.nz * 0.9, ix: real.x - real.nx * 1.1, iz: real.z - real.nz * 1.1, yaw: Math.atan2(-real.nx, -real.nz) };
    if (!foot) return p.door = null;
    for (let d = 0.4; d < 4.5; d += 0.15) {
      if (foot.gap(p.x + sx * d, p.z + sz * d) > 0.02) continue;
      for (const e of [0.4, 0.8, 1.2, 1.6]) if (foot.gap(p.x + sx * (d + e), p.z + sz * (d + e)) > 0.02) return p.door = null;
      const y = this.probes.floor(p.x, p.z);
      if (!this.probes.sense(V.set(p.x, y + 2.3, p.z), D.set(sx, 0, sz), d + 0.4)) return p.door = null;
      const f = Math.max(0, d - 0.85);
      if (!this.clear(p.x + sx * f, p.z + sz * f)) return p.door = null;
      return p.door = { fx: p.x + sx * f, fz: p.z + sz * f, ix: p.x + sx * (d + 1.1), iz: p.z + sz * (d + 1.1), yaw: h.heading };
    }
    return p.door = null;
  }

  /** where a place joins the pavements (looked for again if they've changed) */
  private accessOf(p: Place): Access[] {
    const a = p.access;
    if (a && a.length && a.every(q => !q.walk.gone)) return a;
    if (a && !a.length && this.crowd.now < p.later) return a;
    const [x, z] = p.h.kind === "enter" && p.door ? [p.door.fx, p.door.fz] : [p.x, p.z];
    p.access = this.router.access(x, z, 60, 2);
    if (!p.access.length) p.later = this.crowd.now + 25;
    return p.access;
  }
  private reachable(p: Place): boolean {
    return this.accessOf(p).length > 0;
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
    const h = p.h, sx = Math.sin(h.heading), sz = Math.cos(h.heading);
    let base = this.probes.floor(h.x, h.z), d0 = NaN, d1 = NaN;
    if (this.probes.known) {
      // (on the real map a place's own paving lies over the bare ground, and well over it by a lake: knee-high
      // is over the paving in front of the seat, or it's the paving itself that's taken for one)
      const g = this.probes.ground(h.x + sx * 0.75, h.z + sz * 0.75, Math.max(base, h.y) + 1, 1.6);
      if (g && g.y > base) base = g.y;
    }
    // (from a step in front of the point to a step and a half behind it)
    for (let d = -0.8; d <= 1.5; d += 0.1) {
      const g = this.probes.ground(h.x - sx * d, h.z - sz * d, base + 1, 1.6), up = g ? g.y - base : 0;
      if (up > 0.34 && up < 0.62) { if (isNaN(d0)) d0 = d; d1 = d; } else if (!isNaN(d0)) break;
    }
    if (isNaN(d0)) return p.seat = null;
    const d = Math.min((d0 + d1) / 2, d0 + 0.22);
    return p.seat = [h.x - sx * d, h.z - sz * d];
  }

  /** The nearest seat to (x, z) nobody has, or is on their way to: on the ground at `y` or near it. */
  freeSeat(x: number, y: number, z: number, r = 1.6): { x: number; z: number; yaw: number; tight: boolean; place: Place } | null {
    let best: ReturnType<CityLife["freeSeat"]> = null, least = r;
    for (const p of this.placesNear(x, z, r + 1.6)) {
      if (p.h.kind !== "sit" || p.yours || Math.abs(p.h.y - y) > 1.2 || p.who.some(o => task(o)?.seated)) continue;
      const s = this.seatAt(p);
      if (!s) continue;
      const d = Math.hypot(s[0] - x, s[1] - z);
      if (d < least) { least = d; best = { x: s[0], z: s[1], yaw: p.h.heading, tight: !!p.h.seat, place: p }; }
    }
    return best;
  }

  /** The hatch of a tea stall within `r`: where its queue starts, people sat by it with a cup. */
  hatch(x: number, y: number, z: number, r = 2.5): { x: number; z: number } | null {
    const near = this.placesNear(x, z, r + 4.5);
    for (const p of near) if (p.h.kind === "queue" && Math.abs(p.h.y - y) < 1.2 && Math.hypot(p.x - x, p.z - z) < r && near.some(q => q.h.cup === "tea" && q.h.kind === "sit" && Math.hypot(q.x - p.x, q.z - p.z) < 4)) return { x: p.x, z: p.z };
    return null;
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
    } else if (h.kind === "sit" && !p.yours && this.seatAt(p) && !p.who.some(o => task(o)?.seated)) {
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
      this.crowd.place(w, slot[0], slot[1], t.face!, this.probes.floor(slot[0], slot[1]), placeOf(p));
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
      // (kept waiting, each as they wait: stock still, from foot to foot, up and down, a look at the time)
      case "wait": t.until = now + some(35, 110); w.fidget = RESTLESS[w.persona.waits]; if (!w.carry && w.persona.own !== "beads" && rnd() < (w.persona.own === "phone" ? 0.7 : 0.25) && !crowd.phoneBy(w, "read")) w.carry = "phone"; break;
      case "browse": t.until = now + some(5, 20); break;
      // (a queue's front is served in a while: see `tick`)
      case "queue": t.until = Infinity; w.fidget = RESTLESS[w.persona.waits] * 0.7; break;
      case "chat": t.until = now + some(30, 90); w.fidget = 0; break;
      case "sit":
        t.until = now + some(40, 130);
        break;
      case "stroll": t.until = now + some(40, 120); this.amble(w, t); return;
    }
    w.waiting = t.kind === "wait" || t.kind === "queue";
    this.stand(w, t, spawned);
  }

  /** Stand (or sit) at their place for what's left of their time there. */
  private stand(w: Walker, t: Task, snap = false): void {
    const crowd = this.crowd, secs = Math.min(600, Math.max(0.5, t.until - crowd.now)), face = t.face ?? w.heading;
    if (t.seated) {
      // onto the seat: at once (`snap`) if they've just turned up there, else `update` eases them back onto it
      // (the clip may not have loaded yet: then they stand by it)
      const p = w.c.root.position;
      // (somebody found already sitting just sits; whoever walks up to it sits down, their own way of the ten, and
      // gets up when they're done: the hurried straight into a walk)
      // (a bench has room in front of it to step off into; a chair at a table hasn't)
      const quick = w.persona.is.hurry > 0.6, room = !t.at?.h.seat;
      if (crowd.sit(w, secs, face, SEAT, snap ? undefined : SIT, 0, quick ? RISE_GO : RISE, quick ? 1.45 : 1.9, t.seated, room)) {
        if (snap) {
          // (and up from the bare ground they were put on to the paving over it: nobody seated is moved onto it later)
          const g = this.probes.known && t.slot ? this.probes.ground(t.slot[0], t.slot[1], Math.max(p.y, t.at?.h.y ?? p.y) + 0.6, 1.6) : null;
          if (g) p.y = g.y;
          p.x = t.seated[0]; p.z = t.seated[1];
        }
        return;
      }
      t.seated = undefined;
    }
    // (somebody who can't stand still while they wait: a moment here, a few steps along and back; see `free`)
    if (this.paces(w, t)) {
      const p = w.c.root.position, off = Math.hypot(p.x - t.slot![0], p.z - t.slot![1]) > 0.5;
      crowd.stay(w, Math.min(secs, off ? 1.5 + this.rnd() * 3 : 3 + this.rnd() * 7), face, off ? undefined : t.slot);
      return;
    }
    crowd.stay(w, secs, face, t.slot, t.kind === "stroll" ? 0.6 : 0.3);
  }

  /** do they walk up and down while they're kept waiting (not in a queue, nor with company, nor with something to read) */
  private paces(w: Walker, t: Task): boolean {
    return t.kind === "wait" && !t.seated && !w.party && !w.carry && w.persona.waits === "paces";
  }

  /** A few steps along the kerb from where they wait (and `free` has them back): false if there's no room for it. */
  private paceAbout(w: Walker, t: Task): boolean {
    const s = t.slot!, f = t.face ?? w.heading, side = this.rnd() < 0.5 ? -1 : 1;
    for (const k of [side, -side]) {
      const d = 1.4 + this.rnd() * 1.6, x = s[0] + Math.cos(f) * k * d, z = s[1] - Math.sin(f) * k * d;
      if (!this.roomy(x, z, 0.5) || this.net.onRoad(x, z, 0.4) || this.crowded(x, z, 0.9) || !this.reach(s[0], s[1], x, z)) continue;
      this.crowd.go(w, [[x, z]], 0.3, 0.7);
      return true;
    }
    return false;
  }

  /** Ambling about a place: on to another point in it. */
  private amble(w: Walker, t: Task): void {
    const p = w.c.root.position, to = this.strollPoint(t.at!, [p.x, p.z]);
    if (!to) { this.crowd.stay(w, 2 + this.rnd() * 4, undefined, t.slot, 0.6); return; }
    t.slot = to;
    this.crowd.go(w, [to], 0.45, 0.8);
  }

  /** No longer at their place (it has room for someone else; a queue moves up), nor doing anything. */
  private drop(w: Walker): void {
    const t = task(w), p = t?.at;
    w.task = undefined;
    w.fidget = undefined;
    w.waiting = false;
    w.gaze = undefined;
    w.eyes = undefined;
    w.near2 = undefined;
    w.cup = undefined;
    w.hold = w.ghost = false;
    if (!p) return;
    if (t.kind === "inside" || t.stage === "inside" || t.visit) p.inside = Math.max(0, p.inside - 1);
    if (p.server === w) p.server = undefined;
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

  /** Something in their hands from now on. */
  private give(w: Walker, what: "bag" | "coffee" | null): void {
    if (what === "bag") { w.carry = "bag"; w.bagHue = this.rnd(); }
    // (nobody runs with a paper cup: a jogger drinks it there)
    else if (what === "coffee" && w.persona.kind !== "jogger") w.cup = "coffee";
  }

  /** A place with people at it, four times a second: a queue's front is served, people talking take turns. */
  private tick(p: Place): void {
    const crowd = this.crowd, now = crowd.now, rnd = this.rnd;
    if (p.h.kind === "queue") {
      const w = p.who[0], t = w && task(w);
      if (w && !p.server && p.counter !== null) this.serve(p);
      if (w && t && !t.coming && t.until === Infinity && !crowd.busy(w)) {
        const secs = 5 + rnd() * 8, s = p.server;
        t.until = now + secs;
        w.until = t.until;
        // what they'd like, asked for; and handed over at the end of it
        const m = crowd.mannersOf(w);
        m.start("talk", 1.8);
        if (s && !s.away) { s.eyes = w; w.eyes = s; crowd.mannersOf(s).nod(1.2); }
        this.later.push({ at: t.until - 1.3, w, s: s && !s.away ? s : null });
      }
      for (let i = this.later.length - 1; i >= 0; i--) {
        const l = this.later[i]!;
        if (now < l.at) continue;
        this.later.splice(i, 1);
        if (!l.w.away && l.w.mode === "stand") crowd.mannersOf(l.w).start("give", 1.3);
        if (l.s && !l.s.away && l.s.mode === "stand") crowd.mannersOf(l.s).start("give", 1.3);
      }
    } else if (p.h.kind === "chat") {
      let here = 0;
      for (const w of p.who) if (!task(w)?.coming && w.mode === "stand" && !w.watch) here++;
      if (here < 2) {
        // alone: they look about, and don't wait for ever
        for (const w of p.who) {
          const t = task(w)!;
          if (t.coming || w.mode !== "stand") continue;
          w.eyes = undefined;
          w.fidget = 1 / 8;
          if (p.who.length < 2 && t.until > now + 25) { t.until = now + 8 + rnd() * 14; w.until = t.until; }
        }
        p.speaker = undefined;
        return;
      }
      this.social.converse(p, p.who);
    }
  }
  private readonly later: { at: number; w: Walker; s: Walker | null }[] = [];

  /** Somebody behind the counter, if there's room there and nobody'd see them come. */
  private serve(p: Place): void {
    const h = p.h, sx = Math.sin(h.heading), sz = Math.cos(h.heading);
    if (p.counter === undefined) {
      p.counter = null;
      for (const d of [1.3, 1.6, 2, 2.5]) if (this.clear(p.x + sx * d, p.z + sz * d) && !this.net.onRoad(p.x + sx * d, p.z + sz * d) && !this.way(p.x, p.z, p.x + sx * d, p.z + sz * d)) { p.counter = [p.x + sx * d, p.z + sz * d]; break; }
    }
    if (!p.counter) return;
    const [x, z] = p.counter;
    if (Math.hypot(x - this.px, z - this.pz) > 55 || (seen(this.view, x, z) && !this.hidden(x, z) && this.crowd.now > this.freshTill)) return;
    const w = this.spare(x, z);
    if (!w) return;
    this.crowd.place(w, x, z, h.heading + Math.PI, this.probes.floor(x, z));
    this.out++;
    w.task = { kind: "serve", at: p, until: Infinity, slot: p.counter, face: h.heading + Math.PI } satisfies Task;
    this.crowd.stay(w, 600, h.heading + Math.PI, p.counter);
    p.server = w;
  }

  // ---- where they're going -----------------------------------------------------------------------

  private who(w: Walker): Who {
    // (someone who's away is dressed for wherever they turn up; but a jogger's always out for a run)
    const with_ = (w.party && this.parties.get(w.party)?.who) || [w];
    const immodest = w.away ? w.persona.kind === "jogger" : with_.some(o => !modest(o.c.params));
    return { kind: w.persona.kind, woman: w.c.params.sex === "female", elder: w.persona.elder, immodest };
  }

  /** They stop a moment; what next's worked out as soon as there's time (one person a frame). `stuck`: how often they've been held up on the way they were going. */
  think(w: Walker, stuck = 0): void {
    const was = task(w), goal = stuck && stuck < 3 ? was?.goal : undefined;
    if (was && was.kind !== "trip") this.drop(w);
    w.task = { kind: "trip", until: 0, thinking: true, stuck, goal } satisfies Task;
    this.crowd.stay(w, 3);
    if (!this.thinking.includes(w)) this.thinking.push(w);
  }

  /**
   * Setting out late: somebody in a hurry runs for their bus as often as not (nobody who takes their time does),
   * and now and then one of them runs wherever they're going; never the old, nobody with company, a cup or a
   * bag, and joggers are running anyway.
   */
  private lateFor(w: Walker, goal: Goal): void {
    w.late = undefined;
    const who = w.persona, h = who.is.hurry, bus = goal.place?.what === "bus";
    if (who.elder || who.kind === "jogger" || w.party || w.cup || w.carry === "bag" || (!bus && h < 0.72)) return;
    // (for a bus, the more of a hurry they're in; nobody who takes their time)
    if (this.rnd() < (bus ? 1.5 * (h - 0.45) : 0.05)) w.late = this.crowd.now + 120;
  }

  /** Off again to where they were going (after stopping to talk, or getting out of the way). */
  resume(w: Walker, goal: Goal | undefined): void {
    w.task = { kind: "trip", until: 0, thinking: true, goal } satisfies Task;
    this.crowd.stay(w, 3);
    if (!this.thinking.includes(w)) this.thinking.push(w);
  }

  /** Decide where someone's going, and set them on their way. */
  private setOut(w: Walker): void {
    const t = task(w);
    if (!t?.thinking || w.away || this.crowd.busy(w)) return;
    const from = this.from(w), goal = t.goal ?? this.choose(w, from);
    t.goal = undefined;
    if (goal && this.travel(w, goal, t.stuck ?? 0, from)) { this.lateFor(w, goal); return; }
    if (goal?.place) { goal.place.failed++; goal.place.later = this.crowd.now + 15 * goal.place.failed; }
    // (another next frame; no way anywhere: they stand about a bit)
    t.stuck = (t.stuck ?? 0) + 1;
    // (caught out on a road: off it first, the nearest way)
    if (w.onRoad && this.offRoad(w)) return;
    if (t.stuck < 6) this.thinking.push(w);
    else this.idle(w);
  }

  /** Off the road they've been caught out on, to the nearest pavement. */
  private offRoad(w: Walker): boolean {
    const p = w.c.root.position;
    let best: P2 | null = null, bd = 1e9;
    for (const c of this.net.nearest(p.x, p.z, 30)) {
      const q = c.walk.pts[c.i]!;
      // (not on the far side of a car)
      const d = c.d + (this.cars.gap((p.x + q[0]) / 2, (p.z + q[1]) / 2, 0.5) < 0.3 ? 8 : 0);
      if (!c.walk.cross[c.i] && d < bd && this.way(p.x, p.z, q[0], q[1])) { bd = d; best = q; }
    }
    if (!best) return false;
    w.task = { kind: "trip", until: 0, goal: { place: null, x: best[0], z: best[1] }, over: 0 } satisfies Task;
    (w.way ??= new Way()).clear(p.x, p.z).add(best[0], best[1], 1);
    this.crowd.walk(w, 0.6, 1.1);
    return true;
  }

  /** Where they'd join the pavements from here (just out of a place, as it does). */
  private from(w: Walker): Access[] {
    const p = w.c.root.position, last = this.lately.get(w);
    if (last && last.checked && last.ok && (last.x - p.x) ** 2 + (last.z - p.z) ** 2 < 1.5 * 1.5) return this.accessOf(last);
    return this.router.access(p.x, p.z, 60, 2);
  }
  /** can one of these be walked to from one of those? */
  private joins(a: readonly Access[], b: readonly Access[]): boolean {
    for (const q of a) for (const r of b) if (this.net.isleOf(q.walk) === this.net.isleOf(r.walk)) return true;
    return false;
  }

  /** Somewhere to go: what for by who they are and the hour, then one of the places for it, the nearer the likelier; or just along to somewhere else. */
  private choose(w: Walker, from: Access[]): Goal | null {
    const p = w.c.root.position, who = this.who(w), kind = w.persona.kind, rnd = this.rnd, now = this.crowd.now;
    const size = w.party ? this.parties.get(w.party)?.who.length ?? 1 : 1, last = this.lately.get(w), wet = minds(w) ? 1 - 0.9 * Math.min(1, this.rain * 1.6) : 1 - 0.4 * this.rain;
    const near = this.placesNear(p.x, p.z, FAR).filter(q => q !== last && !q.h.shut && now >= q.later && !(q.checked && !q.ok) && !(q.h.kind === "enter" && this.keeperOut(q)));
    const by = new Map<What | null, { w: number; sum: number; list: Place[]; ks: number[] }>();
    const groups = new Set<number>();
    for (const q of near) if (q.h.group !== undefined && q.who.length) groups.add(q.h.group);
    for (const q of near) {
      const d = Math.hypot(q.h.x - p.x, q.h.z - p.z), free = q.h.room - q.who.length - q.inside;
      if (d < 5 || free < (q.h.kind === "enter" ? 1 : size)) continue;
      // (in the rain, whoever minds it makes for a door: not a bench, a stall or a walk in the park)
      const like = q.h.kind === "enter" ? 1 : placeWeight(q.h, kind, this.hour, free, q.h.group !== undefined && groups.has(q.h.group), this.heat) * (q.what === "bus" ? 1 : wet);
      // (not off where nobody'd see them)
      const away = Math.hypot(q.h.x - this.px, q.h.z - this.pz), k = like * Math.exp(-d / 75) * (away > 105 ? 0.08 : away > 78 ? 0.35 : 1) * this.drawn(q.h.x, q.h.z);
      if (!(k > 1e-5)) continue;
      let b = by.get(q.what);
      if (!b) by.set(q.what, b = { w: wants(q.what, who, this.hour, this.heat, this.pull.go), sum: 0, list: [], ks: [] });
      b.sum += k; b.list.push(q); b.ks.push(k);
    }
    // (only out for the walk: more, the fewer places there are)
    const spot = kind === "jogger" ? 2.5 : 0.35 + 0.5 * walkShare(this.hour);
    let total = spot;
    for (const b of by.values()) total += b.w *= Math.min(1.3, b.sum) ** 0.6;
    for (let tries = 0; tries < 4; tries++) {
      let at = rnd() * total;
      if ((at -= spot) >= 0) for (const b of by.values()) {
        if ((at -= b.w) >= 0 || !(b.sum > 0)) continue;
        let u = rnd() * b.sum, i = 0;
        for (; i < b.list.length - 1; i++) { u -= b.ks[i]!; if (u < 0) break; }
        const q = b.list[i]!;
        b.sum -= b.ks[i]!; b.ks[i] = 0;
        if (this.usable(q) && (this.joins(from, this.accessOf(q)) || Math.hypot(q.x - p.x, q.z - p.z) < 38)) return { place: q, x: q.x, z: q.z };
        break;
      } else break;
    }
    return this.elsewhere(w, from);
  }

  /** the shop's quiet for a few minutes: its keeper's gone to pray */
  private keeperOut(q: Place): boolean { const { pull } = this; return (pull.pray || pull.go > 0) && atPrayer(q.what, Math.round(q.h.x + q.h.z * 3), PRAYERS.indexOf(pull.next), pull); }

  /** Somewhere along the pavements a minute or two's walk off, near enough to you. */
  private elsewhere(w: Walker, from: Access[]): Goal | null {
    const p = w.c.root.position, rnd = this.rnd, isles = from.map(a => this.net.isleOf(a.walk)), ws = this.net.near(this.px, this.pz, 125, true).filter(q => isles.includes(this.net.isleOf(q)));
    let best: Goal | null = null, bs = -1;
    for (let k = 0; k < 10 && ws.length; k++) {
      const q = ws[Math.floor(rnd() * ws.length)]!, i = Math.floor(rnd() * q.pts.length);
      if (q.cross[i]) continue;
      const [x, z] = q.pts[i]!, d = Math.hypot(x - p.x, z - p.z), away = Math.hypot(x - this.px, z - this.pz);
      if (d < 35 || away > 115) continue;
      // (a good step off, and the kind of road they like)
      const s = (away > 80 ? 0.5 : 1) * (1 - Math.abs(d - 100) / 160) * ROADS[w.persona.kind][q.road.kind] * (0.6 + 0.8 * rnd()) * this.drawn(x, z);
      if (s > bs) { bs = s; best = { place: null, x, z }; }
    }
    return best;
  }

  /** Set someone on the way to somewhere; false if there isn't one. */
  private travel(w: Walker, goal: Goal, stuck: number, from = this.from(w)): boolean {
    const p = w.c.root.position, q = goal.place, t0 = performance.now(), R = this.router, d = this.draft;
    if (q && (q.h.shut || !this.usable(q))) return false;
    const door = q ? this.doorOf(q) : null, enters = q?.h.kind === "enter";
    const x = enters ? door!.fx : q ? q.x : goal.x, z = enters ? door!.fz : q ? q.z : goal.z;
    let ok = false;
    const straight = R.direct(p.x, p.z, x, z, 40);
    if (straight) { d.clear(p.x, p.z); for (const s of straight) d.add(s[0], s[1]); ok = true; }
    else {
      const to = q ? this.accessOf(q) : R.access(x, z, 20, 1);
      if (this.joins(from, to)) ok = R.find(p.x, p.z, from, to, d, w.persona.side);
    }
    const ms = performance.now() - t0, y = this.tally;
    y.ways++; y.wayMs += ms; y.wayMax = Math.max(y.wayMax, ms);
    if (!ok || !d.n) return false;
    this.draft = w.way ?? new Way();
    w.way = d;
    w.task = { kind: "trip", goal, until: 0, stuck } satisfies Task;
    y.trips++;
    this.crowd.walk(w, enters ? 0.4 : q ? 1.1 : 1.2);
    const party = w.party ? this.parties.get(w.party) : undefined;
    // (the slowest of them sets the pace)
    if (party) { let v = w.persona.speed; for (const o of party.who) v = Math.min(v, o.persona.speed); w.match = Math.max(0.95, v); }
    else w.match = undefined;
    return true;
  }

  /** Nothing to do and nowhere to go from here: stand about a while (out of sight, they turn up elsewhere). */
  private idle(w: Walker): void {
    const secs = 5 + this.rnd() * 8;
    const t = w.task = { kind: "idle", until: this.crowd.now + secs } satisfies Task;
    this.crowd.stay(w, secs);
    // (not on the step of the door they've just come out by: whoever's next out has to get past)
    const p = w.c.root.position, q = this.lately.get(w), d = q?.h.kind === "enter" ? this.doorOf(q) : null;
    if (d && Math.hypot(p.x - d.fx, p.z - d.fz) < CLEAR) this.byDoor(w, t, d);
  }

  /** On to another place within `r` with room, a straight clear walk away (not the one they've just left); false if there's none. */
  private visit(w: Walker, r: number, which?: (k: Doing) => boolean): boolean {
    const p = w.c.root.position, kind = w.persona.kind, last = this.lately.get(w);
    const near = this.placesNear(p.x, p.z, r).filter(q => q !== last && q.h.kind !== "enter" && (!which || which(q.h.kind)) && placeWeight(q.h, kind, this.hour, q.h.room - q.who.length, false, this.heat) > 0.2 && this.usable(q));
    for (let tries = 0; tries < 3 && near.length; tries++) {
      const q = near.splice(Math.floor(this.rnd() * near.length), 1)[0]!;
      if (Math.hypot(q.x - p.x, q.z - p.z) > 1 && !this.reach(p.x, p.z, q.x, q.z)) continue;
      if (this.enter(w, q, false)) return true;
    }
    return false;
  }

  /** Done at a place: in at its door, if it has one; on to another near by (a stall after a stall, often), or off somewhere else. */
  private done(w: Walker, t: Task): void {
    const p = t.at!, door = (t.kind === "browse" || t.kind === "queue") && !w.party ? this.doorOf(p) : null;
    this.drop(w);
    if (t.kind === "queue") this.give(w, carries(p.what, this.rnd));
    if (door && this.rnd() < 0.45 && p.inside < 8) {
      w.task = { kind: "trip", until: 0, goal: { place: p, x: door.fx, z: door.fz }, door } satisfies Task;
      this.crowd.go(w, [[door.fx, door.fz]], 0.25);
      return;
    }
    if (t.kind === "browse" && this.rnd() < 0.55 && !w.party && this.visit(w, 30, k => k === "browse")) return;
    this.think(w);
  }

  /**
   * At a shop's door: those who like to look and aren't pressed, as often as not, look in at its window first: a
   * few steps along the front from the door, facing it. False if they don't (or there's no room to).
   */
  private window(w: Walker, t: Task, q: Place, door: Door): boolean {
    const who = w.persona, rnd = this.rnd;
    if (w.party || w.late || !WINDOWS.has(q.what ?? "") || who.is.hurry > 0.55 || this.looked.get(w) === q || rnd() > 0.5 * LIKES[who.kind].browse) return false;
    this.looked.set(w, q);
    const ox = door.ix - door.fx, oz = door.iz - door.fz, d = Math.hypot(ox, oz);
    if (d < 0.2) return false;
    for (const side of rnd() < 0.5 ? [1, -1] : [-1, 1]) {
      const along = (1.6 + rnd() * 1.5) * side, x = door.fx + oz / d * along, z = door.fz - ox / d * along;
      if (!this.roomy(x, z) || this.net.onRoad(x, z, 0.4) || this.crowded(x, z, 0.8) || !this.reach(door.fx, door.fz, x, z)) continue;
      t.window = { face: Math.atan2(ox, oz) + (rnd() - 0.5) * 0.5, at: false, door };
      this.tally.windows++;
      this.crowd.go(w, [[x, z]], 0.25);
      return true;
    }
    return false;
  }
  private readonly looked = new WeakMap<Walker, Place>();
  private shelterIn = 0;

  // ---- in at a door, and out again ------------------------------------------------------------------

  /** In at a door: straight through, and out of sight inside. (With `comeOut`, all there is to entering a building.) */
  private goIn(w: Walker, p: Place, door: Door, stage?: Task["stage"]): void {
    this.lately.set(w, p);
    const with_ = w.party ? this.parties.get(w.party) : undefined;
    if (with_) { if (with_.who[0] === w) with_.been = undefined; else (with_.been ??= new Set()).add(w); }
    const on = this.probes.indoors?.enter(door.ix, door.iz, [door.fx, door.fz]) ?? null;
    w.task = { kind: stage ? "with" : "door", at: p, door, until: 0, stage, on } satisfies Task;
    this.crowd.through(w, door.ix, door.iz, !!on);
  }

  /** On with what they came in for (`Task.visit`): to the next thing, or out again by the door. */
  private onward(w: Walker, t: Task): void {
    const p = t.at!, d = t.door!, v = t.visit!, real = this.probes.indoors!, q = w.c.root.position, there = real.there(v, q.x, q.z);
    let leg = v.legs[t.leg!];
    t.seated = undefined;
    const did = v.legs[t.leg! - 1]?.stop;
    // (at the racks: out of his shoes, or into them, once it can be done; a moment more there, and on)
    if (there && did?.shoes) {
      const off = did.shoes === "off";
      if (w.c.barefoot !== off) {
        if (!w.c.feet(off, true) && (t.stuck = (t.stuck ?? 0) + 1) < 40) { this.crowd.stay(w, 0.15, did.yaw); return; }
        if (w.c.barefoot !== off) w.c.feet(off, true, true);
        t.stuck = 0;
        this.probes.shoes?.(w, off && did.shelf ? { x: did.shelf[0], y: did.shelf[1], z: did.shelf[2], yaw: did.yaw } : null);
        this.crowd.stay(w, did.secs * 0.4, did.yaw);
        return;
      }
    }
    // (done praying: up and out behind whoever isn't yet, never before them; till there's a way he stays in his place)
    if (there && did?.pray && !real.leave(v, t.leg!)) { this.crowd.stay(w, 1 + this.rnd() * 2, did.yaw); return; }
    w.quiet = undefined;
    leg = v.legs[t.leg!];
    // (his other feet are made ready as he walks up to the racks)
    const rack = v.legs.slice(t.leg!, t.leg! + 5).find(l => l.stop)?.stop?.shoes;
    if (rack) w.c.feet(rack === "off", false);
    // (let go of behind them, or they've gone up the stairs: out of sight then, as everywhere)
    if ((!there || (!leg && v.gone)) && !this.before(q.x, q.y, q.z)) { t.visit = undefined; p.inside = Math.max(0, p.inside - 1); this.vanish(w, t); return; }
    // (up the stairs, and you can see them there: on up, and in at their own door; you're after them: they wait till you aren't, and in the end go back down)
    if (!leg && v.gone) {
      const on = there ? real.further(v) : null;
      if (on) { v.legs.push(...on); this.onward(w, t); return; }
      if ((t.stuck = (t.stuck ?? 0) + 1) < 8) { this.crowd.stay(w, 1.5); return; }
      v.gone = false;
      v.legs.push(...v.legs.slice(0, -1).map(({ x, z }, k) => ({ x, z, door: v.legs[k + 1]!.door })).reverse(), { x: d.ix, z: d.iz });
      this.onward(w, t);
      return;
    }
    if (leg) {
      if (leg.door) real.open(leg.door[0], leg.door[1], leg.door[2]);
      this.crowd.through(w, leg.x, leg.z, true);
      return;
    }
    // (somebody in the doorway: after them)
    if (this.crowd.now - p.let < 1.2 || this.crowded(d.fx, d.fz, 0.7)) { this.crowd.stay(w, 0.8); return; }
    p.inside = Math.max(0, p.inside - 1);
    this.tally.outs++;
    // (whatever kept him from the racks: nobody goes out into the street barefoot)
    if (w.c.barefoot) { if (!w.c.feet(false, true) && (t.stuck = (t.stuck ?? 0) + 1) < 40) { p.inside++; this.tally.outs--; this.crowd.stay(w, 0.15); return; } if (w.c.barefoot) w.c.feet(false, true, true); this.probes.shoes?.(w, null); }
    this.give(w, carries(p.what, this.rnd));
    this.goOut(w, t);
  }

  /** From just inside a door out of it again, to the step in front. */
  private goOut(w: Walker, t: Task): void {
    const p = t.at!, d = t.door!, by = t.kind === "with", on = this.probes.indoors?.enter(d.ix, d.iz, [d.fx, d.fz], true) ?? null;
    p.let = this.crowd.now;
    this.lately.set(w, p);
    w.task = { kind: by ? "with" : "door", stage: by ? "out" : undefined, out: true, at: p, door: d, until: 0, on } satisfies Task;
    this.crowd.through(w, d.fx, d.fz, !!on);
  }
  /** who the party they're in is led by */
  private leads(w: Walker): Walker | null { return (w.party ? this.parties.get(w.party)?.who[0] : undefined) ?? null; }
  /** on their way out of a building again: done with all they came for */
  private leaving(w: Walker, t: Task | undefined): boolean {
    const v = t?.visit;
    return !!v && !v.gone && w.mode === "walk" && !v.legs.slice(t!.leg).some(l => l.stop);
  }
  /** out, and the others of their party aren't yet */
  private others(w: Walker): boolean {
    const p = this.probes.indoors && w.party ? this.parties.get(w.party) : undefined;
    return !!p && p.who[0] === w && p.who.some(o => { const s = task(o)?.stage; return o !== w && (s === "in" || s === "inside" || s === "out"); });
  }
  // A party at a door (where there are insides): the step in front of it is for going in and coming out by, one
  // after another; whoever isn't doing either waits beside it, never on it. Each time whoever leads goes in, the
  // rest go in after them, once (`Party.been`); once they've been, or whoever leads is on the way out or out and
  // waiting for them (`Task.for`), they wait by the door too, not at the leader's side.

  /** The door whoever leads a party is at: on the way in or out, in there, or by it till the rest are out (null: none; or there are no insides, and they've simply gone). */
  private doorstep(lead: Walker): Door | null {
    const t = task(lead);
    return this.probes.indoors && (t?.kind === "inside" || t?.kind === "door" || t?.for) ? t.door ?? null : null;
  }
  /** Is it somebody's turn on the step of a door? Nobody's on it; or only such as stand there waiting to go in themselves, further off it than they are. */
  private turn(w: Walker, d: Door): boolean {
    const p = w.c.root.position, mine = Math.hypot(p.x - d.fx, p.z - d.fz);
    let first = false;
    for (const o of this.crowd.people) {
      if (o === w) { first = true; continue; }
      if (o.away) continue;
      const q = o.c.root.position, l = Math.hypot(q.x - d.fx, q.z - d.fz);
      if (l < 0.6 && !(o.mode === "stand" && task(o)?.stage === "by" && (l > mine || (first && l === mine)))) return false;
    }
    return true;
  }
  /** Waiting outside a door for the others: off its step, if they're on it, to one side (from the step itself, where the walls are too close to go straight). They've nowhere to wait, and they go on by themselves. */
  private byDoor(w: Walker, t: Task, d: Door): void {
    const p = w.c.root.position, ox = -Math.sin(d.yaw), oz = -Math.cos(d.yaw);
    if (Math.hypot(p.x - d.fx, p.z - d.fz) >= CLEAR) { t.stuck = 0; this.crowd.stay(w, 1.5); return; }
    for (const [side, on] of ASIDE) {
      const x = d.fx + ox * on + oz * side, z = d.fz + oz * on - ox * side;
      if (!this.clear(x, z) || this.net.onRoad(x, z, 0.3) || this.crowded(x, z, 0.6, w)) continue;
      const straight = this.way(p.x, p.z, x, z);
      if (!straight && !this.way(d.fx, d.fz, x, z)) continue;
      this.crowd.go(w, straight ? [[x, z]] : [[d.fx, d.fz], [x, z]], 0.25, 0.8);
      return;
    }
    // (standing about, and no room beside it: where they are, as long as they'd have stood)
    if (t.kind === "idle" && !t.for) return;
    if ((t.stuck = (t.stuck ?? 0) + 1) < 4) this.crowd.stay(w, 1.5);
    else if (t.kind === "with") this.leaveParty(w, true);
    else this.think(w);
  }

  /** At a point of their visit: a while at what's there, or on. */
  private reached(w: Walker, t: Task): void {
    const v = t.visit!, leg = v.legs[t.leg!], stop = leg?.stop, p = w.c.root.position, off = leg ? Math.hypot(leg.x - p.x, leg.z - p.z) : 0;
    // (they've had to go round somebody: back onto their way first, unless it's clear from here)
    if (off > 0.35 && !t.again) {
      const next = v.legs[t.leg! + 1];
      if (stop || (next && !this.probes.indoors?.clear(v, p.y, p.x, p.z, next.x, next.z))) { t.again = true; this.crowd.through(w, leg!.x, leg!.z, true); return; }
    }
    t.again = false;
    t.leg = t.leg! + 1;
    // (and somebody's at the seat they were going to)
    if (stop) t.rounds = 0;
    if (!stop || (stop.seat && off > 0.7)) { this.onward(w, t); return; }
    w.fidget = stop.still || stop.shoes ? 0 : undefined;
    w.quiet = stop.pray ? "prayer" : stop.shoes ? "shoes" : undefined;
    if (stop.still) { w.carry = null; w.cup = undefined; }
    t.seated = stop.seat;
    // (down onto it as anybody sits down, and up off it where they sat: there's a table in front as often as not)
    if (stop.seat && this.crowd.sit(w, stop.secs, stop.yaw, SEAT, SIT, 0, RISE, 1.9, stop.seat, false)) return;
    t.seated = undefined;
    // (in the rows, right on his place: the last hand's breadth shuffled, as men close up a row)
    this.crowd.stay(w, stop.shoes ? stop.secs * 0.6 : stop.secs, stop.yaw, stop.pray ? [leg!.x, leg!.z] : undefined, stop.pray ? 0.03 : undefined);
  }

  /** How long somebody who's come to pray is in there, s: till the prayer's over, and a moment more or less than the next man; undefined: it isn't time. */
  private amen(): number | undefined { const { pray, left, go } = this.pull; return pray ? Math.min(420, left * this.hourSecs) + this.rnd() * 16 : go > 0 ? Math.min(300, stayFor(this.hourSecs) * this.hourSecs) + 20 + this.rnd() * 20 : undefined; }

  /** They've gone in: out of sight till they've done what they came for. */
  private inside(w: Walker, t: Task): void {
    const p = t.at!, door = t.door!, real = this.probes.indoors, by = t.kind === "with";
    // somewhere there's an inside of: on to what they came for, in plain view
    if (real) {
      // (whoever they came with is on their way out again: so are they)
      const lead = by ? this.leads(w) : null, lt = lead && task(lead), off = by && (lt?.at !== p || !!lt.out || this.leaving(lead!, lt));
      const stop = lt?.visit?.legs.slice(Math.max(0, lt.leg! - 1)).find(l => l.stop);
      // (a mosque's hall is the men's: a woman goes on to the women's, out of sight)
      const visit = off ? null : real.visit(door.ix, door.iz, p.what, this.rnd, { front: [door.fx, door.fz], beside: by ? stop?.stop?.seat ?? (stop ? [stop.x, stop.z] : [door.ix, door.iz]) : undefined, aside: p.what === "mosque" && w.c.params.sex === "female", secs: p.what === "mosque" ? this.amen() : undefined });
      if (visit) {
        this.tally.ins++;
        p.inside++;
        // (to pray with nothing in hand)
        if (p.what === "mosque") { w.carry = null; w.cup = undefined; }
        w.task = { kind: t.kind, stage: t.stage, at: p, door, until: 0, visit, leg: 0 } satisfies Task;
        this.onward(w, w.task as Task);
        return;
      }
      const q = w.c.root.position;
      if (this.before(q.x, q.y, q.z)) {
        // nowhere for them in there, and you're looking: a look round, and out again by the door
        t.stuck = (t.stuck ?? 0) + 1;
        if (!off && t.stuck < 2) { this.crowd.stay(w, 1.5); return; }
        if (this.crowd.now - p.let < 1.2 || this.crowded(door.fx, door.fz, 0.7)) { this.crowd.stay(w, 0.8); return; }
        if (!off) p.later = Math.max(p.later, this.crowd.now + 20 + this.rnd() * 20);
        this.goOut(w, t);
        return;
      }
    }
    // (seen in there after all, over a low wall, say: a step further in, and they wait till they aren't)
    else if (Math.hypot(door.ix - this.px, door.iz - this.pz) < 60 && seen(this.view, door.ix, door.iz) && !this.hidden(door.ix, door.iz) && (t.stuck ?? 0) < 8) {
      t.stuck = (t.stuck ?? 0) + 1;
      this.crowd.stay(w, 1.5);
      return;
    }
    this.tally.ins++;
    this.vanish(w, t);
  }

  /** Out of sight in there, till they've done what they came for. */
  private vanish(w: Walker, t: Task): void {
    const p = t.at!, door = t.door!, now = this.crowd.now, by = t.kind === "with";
    p.inside++;
    if (!w.away) this.out--;
    if (w.c.barefoot) this.probes.shoes?.(w, null);
    this.crowd.park(w);
    w.carry = w.carry === "phone" ? "phone" : null;
    w.cup = undefined;
    w.task = { kind: by ? "with" : "inside", at: p, door, until: now + staysFor(p.what, this.rnd), stage: by ? "inside" : undefined, self: true } satisfies Task;
    // (home for the day, often)
    if (!by && !w.party && p.what === "home" && this.rnd() < 0.5) { p.inside--; w.task = undefined; }
  }

  /** Out again: from inside the door to the step in front of it, once there's nobody in the way. */
  private comeOut(w: Walker, t: Task): boolean {
    const p = t.at!, d = t.door!, now = this.crowd.now, real = this.probes.indoors, front: P2 = [d.fx, d.fz];
    if (now - p.let < 1.4 || this.crowded(d.fx, d.fz, 0.85) || this.crowded(d.ix, d.iz, 0.7) || Math.hypot(d.fx - this.px, d.fz - this.pz) < 1.2) return false;
    const far = Math.hypot(d.ix - this.px, d.iz - this.pz);
    if (far > GONE) { p.inside--; w.task = undefined; this.leaveParty(w, false); return false; }
    // (an inside that's there to be seen: from a room at the back of it, on their own feet)
    const way = far < 60 ? real?.from(d.ix, d.iz, this.rnd, front) : null;
    if (way) {
      // (not out of the air before your eyes, nor at your elbow: a little later, or from another room)
      if (this.crowded(way.x, way.z, 0.7)) { t.until = now + 1; return false; }
      if (this.before(way.x, way.y, way.z)) { this.keptIn(w, t); return false; }
      this.crowd.place(w, way.x, way.z, way.visit.legs.length ? Math.atan2(way.visit.legs[0]!.x - way.x, way.visit.legs[0]!.z - way.z) : d.yaw + Math.PI, way.y, t.self ? "same" : placeOf(p));
      this.out++;
      const by = t.kind === "with";
      w.task = { kind: by ? "with" : "door", stage: by ? "in" : undefined, at: p, door: d, until: 0, visit: way.visit, leg: 0 } satisfies Task;
      this.onward(w, w.task as Task);
      return true;
    }
    if (far < 60 && seen(this.view, d.ix, d.iz) && !this.hidden(d.ix, d.iz)) { this.keptIn(w, t); return false; }
    p.inside = Math.max(0, p.inside - 1);
    this.tally.outs++;
    // (and somebody who's just prayed goes about their evening: with a quick day people are already setting out for the next one, and they'd turn round on the step)
    if (t.prayed && this.pull.go > 0) for (const o of this.crowd.people) if (o === w || (w.party && o.party === w.party)) this.heard.set(o, { for: this.pull.next, at: now });
    // (whoever went in comes out; or it's somebody who was in there all along; on the floor in there, not the pavement's)
    this.crowd.place(w, d.ix, d.iz, d.yaw + Math.PI, real?.floor(d.ix, d.iz, front) ?? this.probes.floor(d.fx, d.fz), t.self ? "same" : placeOf(p));
    this.out++;
    this.give(w, carries(p.what, this.rnd));
    this.goOut(w, t);
    return true;
  }
  /** Due out, but not before your eyes: they wait, a while; and then they've gone some other way, to turn up somewhere else. */
  private keptIn(w: Walker, t: Task): void {
    if (!this.probes.indoors) return;
    const now = this.crowd.now;
    t.until = Math.max(t.until, now + 0.8);
    if (now - (t.held ??= now) < KEPT) return;
    t.at!.inside = Math.max(0, t.at!.inside - 1);
    w.task = undefined;
    this.leaveParty(w, false);
  }

  // ---- company ----------------------------------------------------------------------------------------

  /** They go their own way from now on. */
  private leaveParty(w: Walker, on: boolean): void {
    const p = w.party ? this.parties.get(w.party) : undefined;
    w.party = 0;
    w.beside = undefined;
    w.match = undefined;
    if (!p) return;
    const i = p.who.indexOf(w);
    if (i >= 0) p.who.splice(i, 1);
    const t = task(w);
    if (t?.kind === "with") {
      if (t.stage === "inside") { t.kind = "inside"; t.until = this.crowd.now; }
      // (in a building, or in its doorway: on with that by themselves; `on` outlasts the doorway, so it's by where they've got to: out in the street again they've no door to go on through)
      else if (t.visit || (t.on && (t.stage === "in" || t.stage === "out"))) { t.kind = "door"; t.out = t.stage === "out"; t.stage = undefined; }
      else { w.task = undefined; if (on && !w.away && !this.crowd.busy(w)) this.think(w); }
    }
    if (p.who.length < 2 || i === 0) {
      // (each on with what they're about by themselves, those inside too; the party's gone once they've all left it)
      if (this.probes.indoors) for (const o of [...p.who]) if (o.party === p.id) this.leaveParty(o, true);
      this.parties.delete(p.id);
      for (const o of [...p.who]) this.leaveParty(o, true);
    }
  }

  /** People out together, a few times a second: whoever's standing about sets off after whoever leads; in at a door after them, and out. */
  private together(p: Party): void {
    const lead = p.who[0]!, lt = task(lead), crowd = this.crowd, now = crowd.now;
    if (crowd.busy(lead) && !lead.away) return;
    const q = lead.c.root.position;
    for (let k = p.who.length - 1; k > 0; k--) {
      const w = p.who[k];
      if (!w) continue;
      const t = task(w);
      if (!w.away && crowd.busy(w)) continue;
      if (!t || t.kind !== "with") { this.leaveParty(w, false); continue; }
      const step = this.doorstep(lead), off = !lead.away && !!step && (!!lt!.out || this.leaving(lead, lt));
      if (t.stage === "inside") { if (!lead.away && (lt?.kind !== "door" || off)) this.comeOut(w, t); continue; }
      if (t.stage === "in" || t.stage === "out") { if (t.visit) this.along(w, t, !lead.away && (off || lt?.at !== t.at)); continue; }
      const at = w.c.root.position, d = lead.away ? 0 : Math.hypot(at.x - q.x, at.z - q.z);
      if (d > 28) { this.leaveParty(w, true); continue; }
      // (gone in: in after them)
      if (lt?.kind === "inside" || (lt?.kind === "door" && !lt.out && (d < 3 || lt.visit)) || (step && (lt!.out || lt!.for))) {
        // (not dressed for a mosque: they don't follow whoever's gone in to pray, but go their own way)
        if (lt?.at?.what === "mosque" && !p.been?.has(w) && !modest(w.c.params)) { this.leaveParty(w, true); continue; }
        // (still after a point ahead of the leader's side, which nobody ever gets to and nothing moves on now they're at a door: they stop, and it's their turn at the step or their place beside it)
        if (step && t.stage === "by" && w.mode === "walk" && w.near === -1) crowd.stay(w, 0.4);
        // (been in already, or they're on their way out again, or out: by the door, till they're all out)
        if (step && (off || lt!.for || p.been?.has(w))) {
          if (t.stage === "door") { t.stage = "by"; crowd.stay(w, 0); }
          if (w.mode === "stand" && w.until < now + 0.3) this.byDoor(w, t, step);
        } else if (t.stage !== "door" && (step ? this.turn(w, step) : !this.crowded(lt!.door!.fx, lt!.door!.fz, 0.6, w))) { t.stage = "door"; t.door = lt!.door; t.at = lt!.at; w.beside = undefined; crowd.go(w, [[lt!.door!.fx, lt!.door!.fz]], 0.3, 0.9); }
        continue;
      }
      if (t.stage === "door") t.stage = "by";
      if (w.mode === "stand" && !w.seat) {
        const s = this.slotBy(lead, k), off = Math.hypot(s[0] - at.x, s[1] - at.z), still = lead.mode !== "walk" || lead.hold;
        if (still ? off > 0.75 && (lead.v < 0.2) : off > 0.45) {
          (w.way ??= new Way()).clear(at.x, at.z).add(s[0], s[1]);
          crowd.walk(w, 0.15);
        } else if (still && w.until < now + 0.5) crowd.stay(w, 3, lead.mode === "stand" ? Math.atan2(q.x - at.x, q.z - at.z) : lead.heading);
      }
    }
    if (p.who.length > 1 && !lead.away) this.social.chatter(p);
  }

  /** Somebody in a building with whoever leads them: done there when they are (`out`: they're on their way out). */
  private along(w: Walker, t: Task, out: boolean): void {
    const legs = t.visit!.legs, now = this.crowd.now, at = w.mode === "stand" && !!legs[t.leg! - 1]?.stop;
    if (out) {
      for (let k = t.leg!; k < legs.length; k++) legs[k]!.stop = undefined;
      if (at) w.until = Math.min(w.until, now + 0.3 + this.rnd() * 1.5);
    } else if (at && w.until < now + 1 && !legs.slice(t.leg).some(l => l.stop) && now - (t.held ??= now) < LINGER) w.until = now + 1.2;
  }

  /** Where the `k`th of a party goes: at the leader's side where there's room for it, else behind them. */
  private slotBy(lead: Walker, k: number): P2 {
    const q = lead.c.root.position, yaw = lead.mode === "walk" && lead.wantYaw !== undefined ? lead.heading + 0.5 * Math.atan2(Math.sin(lead.wantYaw - lead.heading), Math.cos(lead.wantYaw - lead.heading)) : lead.heading;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), side = (k % 2 ? -1 : 1), wide = 0.68;
    // (their right is (−cos, sin): the first on one side, the second on the other, the rest behind)
    const back = k > 2 ? 0.95 : 0.05;
    const x = q.x - Math.cos(yaw) * wide * side * (k > 2 ? 0.55 : 1) - fx * back, z = q.z + Math.sin(yaw) * wide * side * (k > 2 ? 0.55 : 1) - fz * back;
    if (this.footing.gap(x, z) > 0.33 && (lead.onRoad || !this.footing.road(x, z)) && this.cars.gap(x, z, 0.5) > 0.3) return SLOT(x, z);
    return SLOT(q.x - fx * 0.85 * k, q.z - fz * 0.85 * k);
  }

  /** Keeping up with whoever leads: on to their place at the leader's side, a little quicker or slower to be there. */
  private keepBy(w: Walker, t: Task): void {
    const p = w.party ? this.parties.get(w.party) : undefined, lead = p?.who[0];
    if (!p || !lead || t.stage !== "by" || lead.away || this.doorstep(lead)) return;
    const k = p.who.indexOf(w), at = w.c.root.position, s = this.slotBy(lead, k), [x, z] = s;
    const way = w.way!.clear(at.x, at.z), d = Math.hypot(x - at.x, z - at.z);
    if (lead.mode === "walk" && !lead.hold && lead.v > 0.15) {
      const yaw = lead.heading, fx = Math.sin(yaw), fz = Math.cos(yaw), on = (x - at.x) * fx + (z - at.z) * fz, beside = Math.hypot(x - lead.c.root.position.x, z - lead.c.root.position.z) < 0.8;
      way.add(x + fx * 1.4, z + fz * 1.4);
      w.match = Math.max(0.25, Math.min(lead.v * 1.35 + 0.35, lead.v + on * 0.9));
      w.near = -1;
      w.beside = beside && Math.abs(on) < 0.6 ? lead : undefined;
      // (well behind, or round a corner from them: at a brisk walk, then a trot; and no dawdling on a road)
      if (d > 1.8) w.match = Math.max(w.match, Math.min(on > 4 || d > 6 ? 2 : 1.7, lead.v * 1.35 + 0.2));
      if (w.onRoad) w.match = Math.max(w.match, d > 0.8 ? 1.25 : 0);
    } else { way.add(x, z); w.near = 0.2; w.match = Math.min(1.6, (w.onRoad ? 1.1 : 0.8) + 0.3 * Math.max(0, d - 1.5)); w.beside = undefined; }
  }

  // ---- crossing a road ----------------------------------------------------------------------------------

  /** What the crowd asks before each look ahead of somebody walking. */
  guide(w: Walker): void {
    const t = task(w);
    if (!t) return;
    if (t.kind === "with") { this.keepBy(w, t); return; }
    if (t.kind === "trip" && w.way) this.kerb(w, t, w.way);
    else w.hold = false;
  }

  /** About to step onto a road: they stop at the kerb and look both ways, and go when it's safe (and the light's with them). */
  private kerb(w: Walker, t: Task, way: Way): void {
    let k = way.k;
    if (k >= way.n) return;
    if (!way.road[k]) k++;
    if (k >= way.n || !way.road[k] || (k > 0 && way.road[k - 1])) { way.gate = kerbAfter(way, way.k); if (w.hold) { w.hold = false; w.gaze = undefined; } return; }
    const p = w.c.root.position, kx = way.px(k), kz = way.pz(k), d = Math.hypot(kx - p.x, kz - p.z), now = this.crowd.now;
    if (t.over === k) {
      // (clear to go a while ago, and still here: they stopped for somebody. They look again)
      if (w.onRoad || now - (t.went ?? now) < 3 || k === 0) { way.gate = kerbAfter(way, k); return; }
      t.over = undefined;
    }
    // (no cutting the corner out onto it: to the kerb first)
    way.gate = k - 1;
    // (well on it already: over they go. Unless it's the road before they're still coming off; a step over the edge is still the kerb)
    if (this.footing.road(p.x, p.z)) {
      const ax = way.x[k]! - kx, az = way.z[k]! - kz, l = Math.hypot(ax, az) || 1, on = ((p.x - kx) * ax + (p.z - kz) * az) / l, by = Math.abs((p.x - kx) * az - (p.z - kz) * ax) / l;
      if (k === 0 || (on > 1.1 && by < 0.9 && this.net.crossing(p.x, p.z, ax / l, az / l))) {
        t.over = k; way.gate = kerbAfter(way, k); w.hold = false; w.gaze = undefined;
        return;
      }
      if (d > 1.4) return;
    }
    // (there; or as near as those already waiting let them; or one of those, shoved back a little)
    if (d > (t.kerb === k ? 3.5 : w.v < 0.25 ? 2.5 : 0.75 + 0.55 * w.v) && way.k !== k) { w.hold = false; w.gaze = undefined; return; }
    const waited = t.kerb === k ? now - t.since! : 0, safe = this.safe(way, k, w.match ?? w.persona.speed, waited);
    t.lit = this.byLights;
    if (safe) {
      t.over = k; t.went = now; t.kerb = undefined;
      way.gate = kerbAfter(way, k);
      w.hold = false;
      w.gaze = undefined;
      return;
    }
    if (t.kerb !== k) { t.kerb = k; t.since = now; this.tally.waits++; }
    w.hold = true;
    // (one way, then the other)
    const ax = way.x[k]! - kx, az = way.z[k]! - kz, l = Math.hypot(ax, az) || 1, s = Math.floor(now * 0.7 + (w.seed % 7)) % 2 ? 1 : -1;
    (w.gaze ??= new THREE.Vector3()).set(kx + ax / l * 4 - az / l * 9 * s, p.y + 1.35, kz + az / l * 4 + ax / l * 9 * s);
  }

  /** Is it safe to cross from point `k − 1` of a way, the crossing ending where its road does? `waited`: s at the kerb so far. */
  private safe(way: Way, k: number, pace: number, waited: number): boolean {
    const tr = this.probes.traffic;
    if (!tr) return true;
    let e = k;
    while (e + 1 < way.n && way.road[e + 1]) e++;
    const ax = way.px(k), az = way.pz(k), bx = way.x[e]!, bz = way.z[e]!, dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1, mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const secs = len / Math.max(0.8, pace);
    // the lights, if the crossing's by any
    let lit = this.byLights = false;
    for (const c of this.net.crossingsNear(mx, mz, 15)) {
      if (!c.lit || Math.abs(c.hx * dx + c.hz * dz) / len > 0.55) continue;
      const g = this.watch(c.x, c.z, Math.atan2(c.hx, c.hz));
      if (g.light === null) continue;
      lit = this.byLights = true;
      if (g.light !== "red") return false;
      // (red a while already: not enough of it left; not known how long, they wait for the next)
      const been = Number.isNaN(g.since) ? (waited > 45 ? 0 : 99) : this.crowd.now - g.since;
      if (been + secs > RED) return false;
      break;
    }
    const need = lit ? 1.6 : waited > 9 ? 2.4 : waited > 4 ? secs * 0.75 : secs * 0.9 + 0.8;
    for (const v of tr.near(mx, mz, 46)) {
      const sp = v.speed ?? 8;
      if (sp < 0.5) continue;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = mx - v.x, rz = mz - v.z, on = rx * fx + rz * fz;
      if (on < -2 || Math.abs(rx * fz - rz * fx) > len / 2 + 1.4) continue;
      if ((on - 2.6) / sp < need) return false;
    }
    // (and you, at the wheel)
    for (let i = 0; i < this.cars.n; i++) if (this.cars.x[i] === this.px && this.cars.z[i] === this.pz) {
      const on = (mx - this.px) * this.cars.s[i]! + (mz - this.pz) * this.cars.c[i]!, side = Math.abs((mx - this.px) * this.cars.c[i]! - (mz - this.pz) * this.cars.s[i]!);
      if (on > -2 && side < len / 2 + 1.5 && (on - 2.6) / this.cars.v[i]! < secs + 1) return false;
    }
    return true;
  }

  /** (whether the crossing last looked at has lights) */
  private byLights = false;

  /** The light for the road at a crossing, and how long it's shown it. */
  private watch(x: number, z: number, yaw: number): Watch {
    for (const g of this.watches) if (g.x === x && g.z === z) { g.asked = this.crowd.now; return g; }
    const g: Watch = { x, z, yaw, light: this.probes.traffic!.signalAt?.(x, z, yaw) ?? null, since: NaN, asked: this.crowd.now };
    this.watches.push(g);
    return g;
  }
  private watchLights(): void {
    const at = this.probes.traffic?.signalAt;
    if (!at) return;
    // (the lit crossings near you, whether anybody's waiting or not: so it's known when they changed)
    if (this.lights.length === 0 || Math.hypot(this.px - this.lightsAt[0], this.pz - this.lightsAt[1]) > 30 || this.crowd.now > this.lightsAt[2]) {
      this.lights = this.net.crossingsNear(this.px, this.pz, 140).filter(c => c.lit);
      this.lightsAt = [this.px, this.pz, this.crowd.now + 10];
    }
    for (const c of this.lights) this.watch(c.x, c.z, Math.atan2(c.hx, c.hz));
    for (let i = this.watches.length - 1; i >= 0; i--) {
      const g = this.watches[i]!, l = this.probes.traffic!.signalAt!(g.x, g.z, g.yaw);
      if (l !== g.light) { g.light = l; g.since = this.crowd.now; }
      if (this.crowd.now - g.asked > 30) this.watches.splice(i, 1);
    }
  }
  private lights: Crossing[] = [];
  private lightsAt: [number, number, number] = [NaN, NaN, 0];

  /**
   * Tell the traffic who's on the road, or has waited long enough at the kerb to be let over: call it
   * just before the traffic moves, with the list its drivers brake for (Traffic.obstacles). Each is a
   * row of small circles across what's left of their way over, so a driver sees where they're going
   * and stops short of it, not only for where they are.
   */
  warn(list: { x: number; y: number; z: number; r: number }[]): void {
    for (let i = list.length - 1; i >= 0; i--) if ((list[i] as { person?: boolean }).person) { list[i] = list[list.length - 1]!; list.length--; }
    if (this.asleep) return;
    let n = 0;
    const put = (x: number, y: number, z: number, r: number) => {
      const c = this.circles[n] ?? (this.circles[n] = { x: 0, y: 0, z: 0, r: 0, person: true });
      n++;
      c.x = x; c.y = y; c.z = z; c.r = r;
      list.push(c);
    };
    for (const w of this.crowd.people) {
      if (w.away || n > 60) continue;
      const p = w.c.root.position, t = task(w);
      // (a child by the road: drivers know they're there, wherever they are)
      if (w.cared) { put(p.x, p.y, p.z, 0.35); continue; }
      // (no lights, and a while at the kerb: a driver lets them over; not for ever, if they don't take it, nor over a wide road)
      let waits = false;
      if (w.hold && t?.kerb !== undefined && !t.lit && w.way) {
        const s = (this.crowd.now - t.since!) % 24;
        waits = s > 6 && s < 14 && Math.hypot(w.way.x[t.kerb]! - w.way.px(t.kerb), w.way.z[t.kerb]! - w.way.pz(t.kerb)) < 10;
      }
      // (stepping off the kerb: a driver sees it coming, from further off the faster they come)
      const way = w.way, off = !w.onRoad && !w.hold && w.mode === "walk" && t?.over !== undefined && !!way && t.over < way.n && way.k <= t.over && way.k >= t.over - 1 && Math.hypot(way.px(t.over) - p.x, way.pz(t.over) - p.z) < Math.max(1.6, 1.25 * w.v);
      if (!w.onRoad && !waits && !off) continue;
      put(p.x, p.y, p.z, w.onRoad ? 0.45 : 0.2);
      if (!way || w.mode !== "walk" || w.fleeing || t?.kind !== "trip") continue;
      // on from here, a circle every metre and a half, as far as the far kerb (a driver who's let them wait: the near half)
      let x = p.x, z = p.z, left = waits ? 4.5 : 7;
      for (let k = waits ? t!.kerb! : off ? t!.over! : way.k; k < way.n && way.road[k] && left > 0; k++) {
        const l = Math.hypot(way.x[k]! - x, way.z[k]! - z);
        for (let s = 1.4; s < l && left > 0; s += 1.5, left -= 1.5) put(x + (way.x[k]! - x) * s / l, p.y, z + (way.z[k]! - z) * s / l, 0.3);
        x = way.x[k]!; z = way.z[k]!;
      }
    }
  }

  // ---- what the crowd asks ---------------------------------------------------------------------

  /** Someone's free (done standing, got away from a fight, let go): back to what they were doing, or on to the next thing. */
  free(w: Walker): boolean {
    const t = task(w), crowd = this.crowd, now = crowd.now, p = w.c.root.position;
    if (!t) { this.think(w); return true; }
    switch (t.kind) {
      case "trip":
        if (t.thinking) { crowd.stay(w, 2); if (!this.thinking.includes(w)) this.thinking.push(w); }
        // (looked in at the window: in at the door beside it)
        else if (t.window?.at && t.goal?.place) { const door = t.window.door; w.task = { kind: "trip", until: 0, goal: t.goal, door } satisfies Task; w.fidget = undefined; crowd.go(w, [[door.fx, door.fz]], 0.25); }
        // (called away on the way somewhere: on there from here)
        else this.resume(w, t.goal);
        return true;
      case "idle": case "door": if (t.for && now < t.until && this.others(w)) this.byDoor(w, t, t.door!); else if (t.visit) this.onward(w, t); else if (t.kind === "door" && !t.out && t.stuck) this.inside(w, t); else this.think(w); return true;
      case "inside": return true;
      case "with":
        if (t.visit) { this.onward(w, t); return true; }
        if (t.stage === "in" && t.stuck) { this.inside(w, t); return true; }
        if (t.stage !== "by" && t.stage !== "door") t.stage = "by";
        crowd.stay(w, 3);
        return true;
      case "meet": this.social.free(w); return true;
      case "serve":
        if (t.next?.()) return true;
        // (nobody to serve, and nobody looking: gone)
        if (!t.at!.who.length && !seen(this.view, p.x, p.z)) this.retire(w); else crowd.stay(w, 20, t.face, t.slot);
        return true;
    }
    const s = t.slot!, off = Math.hypot(p.x - s[0], p.z - s[1]);
    if (now >= t.until && !t.coming) this.done(w, t);
    else if (t.kind === "stroll" && !t.coming) this.amble(w, t);
    else if (off < (t.seated ? 1.1 : 0.5) && !t.coming) { if (!this.paces(w, t) || !this.paceAbout(w, t)) this.stand(w, t); }
    else if (off < 1 || this.reach(p.x, p.z, s[0], s[1])) {
      // (stepped aside, or called away: back to their spot)
      t.back = !t.coming;
      t.coming = true;
      crowd.go(w, [s], 0.22);
    } else { this.drop(w); this.think(w); }
    return true;
  }

  /** Someone reached the end of the way they were sent: in at the door, or at their place they start on what's done there. */
  arrived(w: Walker): void {
    const t = task(w), now = this.crowd.now;
    w.late = w.keen = undefined;
    if (!t) { this.think(w); return; }
    switch (t.kind) {
      case "trip": {
        const q = t.goal?.place;
        this.tally.arrived++;
        if (!q) { this.think(w); return; }
        // (come up to its window: a look in at it, then in at the door)
        if (t.window && !t.window.at) { t.window.at = true; w.fidget = 0.3; this.crowd.stay(w, 3.5 + this.rnd() * (4 + 8 * LIKES[w.persona.kind].browse), t.window.face); return; }
        const door = t.door ?? (q.h.kind === "enter" ? this.doorOf(q) : null);
        if (door && !t.door && this.window(w, t, q, door)) return;
        if (door) { this.goIn(w, q, door); return; }
        if (!this.enter(w, q, false)) this.think(w);
        return;
      }
      case "door": if (t.visit) this.reached(w, t); else if (t.out) {
        this.lately.set(w, t.at!);
        this.drop(w);
        // (the others are still in there: by the door till they come)
        if (this.others(w)) { const by = w.task = { kind: "idle", until: now + 15, for: true, door: t.door } satisfies Task; this.byDoor(w, by, t.door!); } else this.think(w);
      } else this.inside(w, t); return;
      case "with":
        if (t.visit) { this.reached(w, t); return; }
        if (t.stage === "door") { this.goIn(w, t.at!, t.door!, "in"); return; }
        if (t.stage === "in") { this.inside(w, t); return; }
        t.stage = "by";
        // (out before whoever leads them, or while they're waiting for the rest: off the step at once)
        { const lead = t.out ? this.leads(w) : null, d = lead && this.doorstep(lead); t.out = undefined; if (d) this.byDoor(w, t, d); else this.crowd.stay(w, 2.5); }
        return;
      case "meet": this.social.arrived(w); return;
      case "idle": case "inside": if (t.for) this.crowd.stay(w, 1); else if (t.kind === "idle" && now < t.until) this.crowd.stay(w, t.until - now); else this.think(w); return;
      case "serve": if (!t.next?.()) this.crowd.stay(w, 20, t.face, t.slot); return;
    }
    if (t.kind === "stroll" && !t.coming) {
      if (now >= t.until) this.done(w, t);
      else if (this.rnd() < 0.45) this.crowd.stay(w, 2 + this.rnd() * 6, undefined, t.slot, 0.6);
      else this.amble(w, t);
    } else if (t.coming && !t.back) this.settle(w, t, false);
    else { t.coming = false; t.back = false; this.stand(w, t); }
  }

  /** Somebody on a visit: is there clear floor for them at (bx, bz), and straight on to it? */
  indoors(w: Walker, ax: number, az: number, bx: number, bz: number): boolean | null {
    const v = task(w)?.visit, real = this.probes.indoors, hall = task(w)?.hall;
    if (hall) return hall.clear(ax, az, bx, bz);
    return !v || !real?.there(v) ? null : real.clear(v, w.c.root.position.y, ax, az, bx, bz);
  }

  /** Somebody in a building, or in its doorway: is there clear floor (or open ground) for them at (x, z)? */
  room(w: Walker, x: number, z: number): boolean {
    const t = task(w), v = t?.visit ?? t?.on;
    if (t?.hall) return t.hall.clear(x, z, x, z);
    return !!v && !!this.probes.indoors?.clear(v, w.c.root.position.y, x, z, x, z);
  }

  /** Somebody on a visit: has the building been let go behind them? */
  letGo(w: Walker): boolean {
    const v = task(w)?.visit, p = w.c.root.position;
    return !!v && !this.probes.indoors?.there(v, p.x, p.z);
  }

  /** Somebody in the way of a visitor who stays there: on by another way, to the point they were making for or the next they can get to. */
  round(w: Walker, x: number, z: number, r: number): boolean {
    const t = task(w), v = t?.visit, real = this.probes.indoors, p = w.c.root.position;
    if (t?.hall) return t.hall.round(w, x, z, r);
    if (!v || !real?.there(v) || (t.rounds ?? 0) >= 4) return false;
    for (let k = t.leg!; k < v.legs.length; k++) {
      const leg = v.legs[k]!, way = leg.door ? null : real.round(v, p.y, p.x, p.z, leg.x, leg.z, x, z, r);
      if (way) {
        const on: Leg[] = way.slice(1, -1).map(([a, b]) => ({ x: a, z: b }));
        v.legs.splice(t.leg!, k - t.leg!, ...on);
        t.rounds = (t.rounds ?? 0) + 1;
        const next = v.legs[t.leg!]!;
        this.crowd.through(w, next.x, next.z, true);
        return true;
      }
      if (leg.door || leg.stop) break;
    }
    return false;
  }

  /** Somewhere to run to, about (dx, dz) from where they are: that way if it's clear, or as near it as there's a clear run. */
  fleeTo(w: Walker, dx: number, dz: number): THREE.Vector2 | null {
    const p = w.c.root.position, l = Math.hypot(dx, dz) || 1, a0 = Math.atan2(dx, dz);
    for (const far of [l, l * 0.6, l * 0.35]) for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3]) {
      const x = p.x + Math.sin(a0 + turn) * far, z = p.z + Math.cos(a0 + turn) * far;
      if (this.roomy(x, z) && this.reach(p.x, p.z, x, z, true)) return new THREE.Vector2(x, z);
    }
    return new THREE.Vector2(p.x, p.z);
  }

  /** Everyone's been replaced: nobody's anywhere. */
  reset(): void {
    for (const p of this.live) { p.who.length = 0; p.inside = 0; p.speaker = p.server = undefined; }
    this.live.clear();
    this.parties.clear();
    this.thinking.length = 0;
    this.social.clear();
    this.pair = null;
    this.began = false;
    this.cursor = 0;
  }
}

const FRESH: Band = { near: 7, far: 105, shown: 0 };
/** (the parts of somebody that must be hidden: how far to one side, how high) */
const HIDES = [[0, 1.3], [0.45, 0.5], [-0.45, 1.65]] as const;
const _slot: P2 = [0, 0];
const SLOT = (x: number, z: number): P2 => { _slot[0] = x; _slot[1] = z; return _slot; };
