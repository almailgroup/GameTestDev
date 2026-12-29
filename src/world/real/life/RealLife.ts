/**
 * Real-size Kuwait: the city's life, streamed tile by tile with the streets round the player. The
 * default game's own systems do the living; this only hands each of them a tile's share as the tile
 * comes near, and takes it back as it goes:
 *
 * - the traffic (traffic/Traffic.ts): a tile's roads as one group of the lane graph, joined to its
 *   neighbours' at the nodes on the tiles' edges, with its signalised junctions; and their poles
 *   (the Kit's traffic light, instanced) with the lit lamps on them (traffic/SignalLamps.ts)
 * - the street lamps: posts all along the roads (instanced), lit at night (env/NightLights.ts); and the
 *   lights alone of the tiles further off, as far as the world is drawn (farLamps.ts)
 * - the walks people keep to, where they cross the roads and the places they go
 *   (playground/crowd/CityLife.ts), and where a point is raised pavement
 * - the parked cars (env/carSpots.ts, drawn by traffic/ParkedCars.ts): where the buildings' worker
 *   put them (blocks/life.ts), as long as those buildings are drawn in full
 *
 * Each frame it spends at most `budget` ms (one step at least while any's waiting): a tile's traffic,
 * its poles, its lamps, its walks, its cars and places, each a step of its own.
 */
import { InSight } from "../../../engine/core/inSight";
import * as THREE from "three";
import { Kit } from "../../kit/Kit";
import { streetLamp, trafficLight } from "../../kit/lib/props";
import { ParkedPlaces, type ParkedSolids } from "./parked";
import type { Hangout } from "../../kuwait/metro/hangouts";
import type { Road } from "../../traffic/roads";
import { SignalLamps } from "../../traffic/SignalLamps";
import type { Traffic } from "../../traffic/Traffic";
import type { LampLayer } from "../RealWorld";
import type { BlockSpots } from "../blocks";
import { H, styleOf } from "../streets/style";
import type { RealTile } from "../types";
import { airside, townOf } from "../airfield/airside";
import { townRoads } from "../airfield/townRoads";
import { farLampSteps } from "./farLamps";
import type { StreetLife } from "../streetsBuilder";
import { crossingsOf, lampLight, lampPosts, signalHeads, walkRoads, walksOf, type TileCrossing } from "./roads";

/** what the life layer needs of the streamed world */
export interface LifeWorld {
  /** (`laid`: its lamp posts, walks and crossings, from the worker that laid its streets; worked out here without) */
  lifeTiles(): Iterable<{ key: string; i: number; j: number; tile: RealTile; ready: boolean; dist: number; spots: Pick<BlockSpots, "cars" | "people"> | null; owner: THREE.Object3D | null; laid?: StreetLife | null }>;
  floorAt(x: number, z: number, fromY?: number): number;
  /** the tiles drawn further off (their street lamps are lit too) */
  farTiles?(): Iterable<{ key: string; tile: RealTile; dist: number }>;
}

/** what it needs of the people's director (CityLife) */
export interface LifeDirector {
  add(roads: Road[], hangouts?: Hangout[], crossings?: TileCrossing[]): void;
  remove(roads: Road[], hangouts?: Hangout[], crossings?: TileCrossing[]): void;
}

/** the people's map of what's solid (playground/crowd/footmap.ts): told of the lamp posts and the lights' poles, which the physics leaves out */
export interface LifeFoot {
  posts(list: Iterable<{ x: number; z: number; y: number; r?: number; h?: number }>): unknown;
  remove(posts: never): void;
}

export interface RealLifeOptions {
  scene: THREE.Scene;
  world: LifeWorld;
  traffic: Traffic | null;
  life: LifeDirector | null;
  foot?: LifeFoot | null;
  /** the night lights (the street lamps' light) */
  lamps: LampLayer | null;
  /** parked cars written down (default: yes) */
  parked?: boolean;
  /** the physics, to make them solid; the time of day, for how many there are (hours: not given, every place is taken) */
  solids?: ParkedSolids | null;
  hour?: () => number;
  mobile: boolean;
  /** ms a frame */
  budget?: number;
  /** street lamp posts drawn this near, m */
  postsRange?: number;
}

interface TileLife {
  key: string;
  /** the frame it was last one of the near tiles */
  seen: number;
  /** some of what it had is gone already (dropSome) */
  leaving: boolean;
  tile: RealTile;
  dist: number;
  traffic: boolean;
  heads: number;
  poles: InSight | null;
  lights: SignalLamps | null;
  posts: InSight[];
  lamps: number;
  lampsDone: boolean;
  walks: Road[] | null;
  crossings: TileCrossing[];
  /** its posts and poles, in the people's map of what's solid */
  solid: unknown[];
  /** the spots drawn in (the buildings' at lod 0), and what was made of them */
  spots: Pick<BlockSpots, "cars" | "people"> | null;
  owner: THREE.Object3D | null;
  parked: number;
  /** its cars are still being picked */
  picking: boolean;
  places: Hangout[];
  /** the bus stops' places (from the street tile) */
  stops: Hangout[] | null;
  /** its pavements, filed (for `paved`) */
  paveKeys: number[];
  /** its ground's in; the spots its buildings have now (null: not drawn in full) */
  ready: boolean;
  want: Pick<BlockSpots, "cars" | "people"> | null;
  wantOwner: THREE.Object3D | null;
  laid?: StreetLife | null;
}

export interface LifeStats {
  tiles: number;
  roads: number;
  signals: number;
  poles: number;
  posts: number;
  lights: number;
  walks: number;
  places: number;
  parked: number;
  /** this frame's time, and the slowest step in the last few seconds, ms */
  ms: number;
  maxMs: number;
  /** what the slowest was */
  maxWhat: string;
  queued: number;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0), _view = new THREE.Frustum();
/** those of them that aren't inside the airfield's fence (the same list again, each time it's asked) */
const kept = new WeakMap<object, unknown>();
function outside<T extends { x: number; z: number }>(list: T[]): T[] {
  let o = kept.get(list) as T[] | undefined;
  if (!o) kept.set(list, o = list.some(p => airside(p.x, p.z)) ? list.filter(p => !airside(p.x, p.z)) : list);
  return o;
}
const PCELL = 32;
const pkey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);

export class RealLife {
  readonly stats: LifeStats = { tiles: 0, roads: 0, signals: 0, poles: 0, posts: 0, lights: 0, walks: 0, places: 0, parked: 0, ms: 0, maxMs: 0, maxWhat: "", queued: 0 };
  private readonly tiles = new Map<string, TileLife>();
  /** the cars parked in them */
  readonly parking: ParkedPlaces;
  /** the tiles whose street lamps are lit, near and far: the roads they were worked out from */
  private readonly lit = new Map<string, RealTile>();
  /** the far tile whose lamps are being worked out */
  private lighting: { key: string; tile: RealTile; steps: Generator<void, Float32Array> } | null = null;
  private readonly budget: number;
  private readonly geo: { pole: THREE.BufferGeometry; lamp: THREE.BufferGeometry } | null;
  private readonly mat: THREE.Material;
  /** the pavements by 32 m cell: each a road's segment and its pavement's band (from, to: m from the centre line) */
  private readonly pave = new Map<number, { ax: number; az: number; bx: number; bz: number; ya: number; yb: number; h0: number; h1: number; key: string }[]>();
  private maxAt = 0;
  private frame = 0;
  /** the near tiles with a step waiting, nearest first (this frame) */
  private readonly order: TileLife[] = [];
  /** the focus last frame (a big jump: the traffic fills in afresh round the new place) */
  private fx = NaN;
  private fz = NaN;

  constructor(private readonly o: RealLifeOptions) {
    this.budget = o.budget ?? (o.mobile ? 1.2 : 1.6);
    this.parking = new ParkedPlaces(o.solids ?? null, o.hour ?? null);
    this.mat = Kit.material();
    this.geo = { pole: Kit.geometry(k => trafficLight(k)), lamp: Kit.geometry(k => streetLamp(k)) };
    for (const g of Object.values(this.geo)) g.computeBoundingSphere();
  }

  /** Is (x, z) on a streamed town street's raised pavement? (the people's walks keep to it) */
  paved(x: number, z: number): boolean {
    return this.pavedY(x, z) !== null;
  }

  /** The top of the raised pavement at (x, z), or null where there's none. */
  pavedY(x: number, z: number): number | null {
    for (const s of this.pave.get(pkey(Math.floor(x / PCELL), Math.floor(z / PCELL))) ?? []) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - s.ax) * dx + (z - s.az) * dz) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(s.ax + dx * t - x, s.az + dz * t - z);
      if (d >= s.h0 && d <= s.h1) return s.ya + (s.yb - s.ya) * t;
    }
    return null;
  }

  /** Bring the tiles' life in and out round `focus` (call every frame). */
  update(focus: { x: number; z: number }, dt: number): void {
    const t0 = performance.now(), end = t0 + this.budget;
    const now = ++this.frame;
    for (const t of this.o.world.lifeTiles()) {
      let l = this.tiles.get(t.key);
      // (one that comes back half gone: all gone, and then in again)
      if (!l || l.tile !== t.tile || l.leaving) {
        if (l) this.drop(l);
        l = {
          key: t.key, seen: now, tile: t.tile, dist: t.dist, traffic: false, heads: 0, poles: null, lights: null, posts: [], lamps: 0, lampsDone: false, walks: null, crossings: [], solid: [],
          spots: null, owner: null, parked: 0, picking: false, places: [], stops: null, paveKeys: [], ready: false, want: null, wantOwner: null, leaving: false,
        };
        this.tiles.set(t.key, l);
      }
      l.seen = now;
      l.dist = t.dist;
      l.ready = t.ready;
      l.laid = t.laid;
      // (the buildings drawn again, or no longer in full: their cars and places go)
      if (l.spots && (t.spots !== l.spots || t.owner !== l.owner)) this.dropSpots(l);
      l.want = t.spots;
      l.wantOwner = t.owner;
    }
    // (the tiles gone out of reach: let go of, a little a frame, before anything new is put in)
    let did = 0;
    for (const l of this.tiles.values()) {
      if (l.seen === now) continue;
      for (let gone = false; !gone && (did === 0 || performance.now() <= end); did++) {
        const s = performance.now();
        gone = this.dropSome(l);
        if (gone) this.tiles.delete(l.key);
        this.note(`drop ${l.key}`, s);
      }
      if (performance.now() > end) break;
    }
    // a long way at once (a teleport): the traffic fills in round the new place
    const jump = !Number.isFinite(this.fx) || Math.hypot(focus.x - this.fx, focus.z - this.fz) > 150;
    this.fx = focus.x; this.fz = focus.z;
    // the steps waiting, nearest tile first
    const order = this.order;
    order.length = 0;
    for (const l of this.tiles.values()) if (l.seen === now && this.due(l)) order.push(l);
    if (order.length > 1) order.sort((a, b) => a.dist - b.dist);
    let queued = 0, refill = false;
    for (const l of order) {
      for (let what = this.due(l); what; what = this.due(l)) {
        if (did > 0 && performance.now() > end) { queued++; break; }
        const s = performance.now();
        if (what === "traffic") { this.addTraffic(l); if (l.dist < 450) refill = true; }
        else if (what === "signals") this.addSignals(l);
        else if (what === "lamps") this.addLamps(l);
        else if (what === "walks") this.addWalks(l);
        else this.addSpots(l, l.want!, l.wantOwner);
        this.note(`${what} ${l.key}`, s);
        did++;
      }
    }
    if (this.o.lamps) this.farLights(end);
    if (refill && (jump || (this.o.traffic?.count ?? 0) < (this.o.traffic?.max ?? 0) * 0.3)) this.o.traffic?.refill();
    // the lit lamps of the lights; the posts only near enough to be seen
    const range = this.o.postsRange ?? (this.o.mobile ? 600 : 900);
    for (const l of this.tiles.values()) {
      l.lights?.update();
      for (const p of l.posts) p.mesh.visible = l.dist < range;
      if (l.poles) l.poles.mesh.visible = l.dist < range;
      if (l.lights) l.lights.mesh.visible = l.dist < range + 300;
    }
    this.parking.update(focus, dt);
    const st = this.stats;
    st.tiles = this.tiles.size; st.queued = queued;
    let roads = 0, sig = 0, poles = 0, posts = 0, lights = 0, walks = 0, places = 0, parked = 0;
    for (const l of this.tiles.values()) {
      if (l.traffic) roads += l.tile.roads.length;
      sig += Math.max(0, l.heads); poles += l.poles?.total ?? 0; for (const p of l.posts) posts += p.total; lights += l.lamps;
      walks += l.walks?.length ?? 0; places += l.places.length + (l.stops?.length ?? 0); parked = this.parking.count;
    }
    st.roads = roads; st.signals = sig; st.poles = poles; st.posts = posts; st.lights = lights; st.walks = walks; st.places = places; st.parked = parked;
    st.ms = performance.now() - t0;
  }

  /** Leave in the posts and signals only what the player's camera can see (once it's where it'll be, before it's drawn). */
  look(camera: THREE.PerspectiveCamera): void {
    camera.updateMatrixWorld();
    _view.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    _p.setFromMatrixPosition(camera.matrixWorld);
    for (const l of this.tiles.values()) { l.poles?.update(_view, _p); for (const p of l.posts) p.update(_view, _p); }
  }

  /** the next step a tile's waiting for (null: none) */
  private due(l: TileLife): "traffic" | "signals" | "lamps" | "walks" | "spots" | null {
    if (l.ready && !l.traffic && this.o.traffic) return "traffic";
    if (l.traffic && !l.lights && l.heads === 0) return "signals";
    if (l.ready && !l.lampsDone) return "lamps";
    if (l.ready && !l.walks && this.o.life) return "walks";
    return l.want && (!l.spots || l.picking) ? "spots" : null;
  }

  /** (the slowest step lately) */
  private note(what: string, from: number): void {
    const ms = performance.now() - from;
    if (ms > this.stats.maxMs || from - this.maxAt > 3000) { this.stats.maxMs = ms; this.stats.maxWhat = what; this.maxAt = from; }
  }

  /** The lights of the tiles further off, the nearest tile's first, a millisecond's work a frame; and out with those of the tiles gone. */
  private farLights(end: number): void {
    const lamps = this.o.lamps!, here = new Set<string>();
    let next: { key: string; tile: RealTile; dist: number } | null = null;
    for (const t of this.o.world.farTiles?.() ?? []) {
      here.add(t.key);
      if (this.lit.get(t.key) !== t.tile && (!next || t.dist < next.dist)) next = t;
    }
    for (const key of this.lit.keys()) if (!here.has(key) && !this.tiles.has(key)) { this.lit.delete(key); lamps.removeGroup(`street ${key}`); }
    // (a tile's gone, or it's come near, while its lamps were being worked out)
    let job = this.lighting;
    if (job && (!here.has(job.key) || this.lit.get(job.key) === job.tile)) job = null;
    if (!job && next) job = { key: next.key, tile: next.tile, steps: farLampSteps(next.tile, this.o.mobile) };
    const from = performance.now();
    let done: Float32Array | null = null;
    for (let now = from; job && !done && now < end && now < from + 1; now = performance.now()) {
      const s = job.steps.next();
      if (s.done) done = s.value;
    }
    if (job && done) {
      this.lit.set(job.key, job.tile);
      lamps.addGroup(`street ${job.key}`, done);
      job = null;
    }
    this.lighting = job;
    if (performance.now() - from > 0.05) this.note("far lamps", from);
  }

  // ---- a tile's steps ------------------------------------------------------------------------------

  private addTraffic(l: TileLife): void {
    const t = townRoads(l.tile);
    this.o.traffic!.addRoads(l.key, t.roads, t.signals);
    l.traffic = true;
  }

  private addSignals(l: TileLife): void {
    const heads = signalHeads(townOf(l.tile));
    l.heads = heads.length || -1;
    if (!heads.length || !this.geo) return;
    const m = new THREE.InstancedMesh(this.geo.pole, this.mat, heads.length);
    heads.forEach((h, k) => {
      _q.setFromAxisAngle(_up, h.yaw);
      m.setMatrixAt(k, _m.compose(_p.set(h.x, h.y, h.z), _q, _s));
    });
    m.name = `signals ${l.key}`;
    m.castShadow = false;
    this.o.scene.add(m);
    l.poles = new InSight(m);
    if (this.o.foot) l.solid.push(this.o.foot.posts(heads.map(h => ({ x: h.x, z: h.z, y: h.y, r: 0.12 }))));
    const traffic = this.o.traffic;
    if (traffic) {
      l.lights = new SignalLamps(this.o.scene, heads, (x, z, heading) => traffic.signalAt(x, z, heading));
      l.lights.mesh.name = `signal lamps ${l.key}`;
    }
  }

  private addLamps(l: TileLife): void {
    l.lampsDone = true;
    const posts = l.laid?.lamps ?? lampPosts(l.tile, this.o.mobile);
    if (!posts.length) return;
    if (this.geo) {
      const m = new THREE.InstancedMesh(this.geo.lamp, this.mat, posts.length);
      posts.forEach((p, k) => {
        _q.setFromAxisAngle(_up, p.yaw);
        m.setMatrixAt(k, _m.compose(_p.set(p.x, p.y, p.z), _q, _s));
      });
      m.name = `street lamps ${l.key}`;
      this.o.scene.add(m);
      l.posts.push(new InSight(m));
    }
    if (this.o.foot) l.solid.push(this.o.foot.posts(posts.map(p => ({ x: p.x, z: p.z, y: p.y, r: 0.12 }))));
    if (this.o.lamps) {
      const flat = new Float32Array(posts.length * 3);
      posts.forEach((p, k) => flat.set(lampLight(p), k * 3));
      this.o.lamps.addGroup(`street ${l.key}`, flat);
      this.lit.set(l.key, l.tile);
      l.lamps = posts.length;
    }
  }

  private addWalks(l: TileLife): void {
    // (none of them goes in at the airfield's fence)
    const tile = townOf(l.tile), laid = tile === l.tile ? l.laid : null, walks = laid?.walks ?? walksOf(tile);
    l.walks = walkRoads(tile, true, walks);
    // (the pavements, for `paved`: from the kerb's back out the pavement's width)
    for (const [w, r] of l.walks.entries()) {
      if (r.ys || r.lane) continue;
      const tr = tile.roads[walks[w]![0]];
      const h = r.width / 2, side = styleOf(tr?.cls ?? "residential").side, up = H.road + H.raised;
      for (let k = 1; k < r.pts.length; k++) {
        const [ax, az] = r.pts[k - 1]!, [bx, bz] = r.pts[k]!, m = h + side + 1;
        const s = { ax, az, bx, bz, ya: (tr?.ys[k - 1] ?? 0) + up, yb: (tr?.ys[k] ?? 0) + up, h0: h + 0.25, h1: h + 0.3 + side + 0.2, key: l.key };
        for (let cx = Math.floor((Math.min(ax, bx) - m) / PCELL); cx <= Math.floor((Math.max(ax, bx) + m) / PCELL); cx++) {
          for (let cz = Math.floor((Math.min(az, bz) - m) / PCELL); cz <= Math.floor((Math.max(az, bz) + m) / PCELL); cz++) {
            const key = pkey(cx, cz);
            (this.pave.get(key) ?? this.pave.set(key, []).get(key)!).push(s);
            l.paveKeys.push(key);
          }
        }
      }
    }
    // the bus stops: people wait there
    l.crossings = laid?.crossings ?? crossingsOf(tile);
    l.stops = tile.points.filter(p => p.kind === "bus_stop").map(p => ({ kind: "wait" as const, what: "bus" as const, x: p.x, y: this.o.world.floorAt(p.x, p.z), z: p.z, heading: 0, r: 1.6, room: 3 }));
    this.o.life?.add(l.walks, l.stops, l.crossings);
  }

  private addSpots(l: TileLife, spots: Pick<BlockSpots, "cars" | "people">, owner: THREE.Object3D | null): void {
    if (!l.spots) { l.spots = spots; l.owner = owner; l.picking = true; }
    if (this.o.parked !== false) {
      if (!this.parking.add(l.key, outside(spots.cars), owner)) return;
      l.parked = this.parking.countOf(l.key);
    }
    l.picking = false;
    l.places = outside(spots.people);
    if (this.o.life && l.places.length) this.o.life.add([], l.places);
  }

  /** the doors of one kind (a mosque's) in the streets round you */
  *doorsOf(what: Hangout["what"]): Generator<Hangout> { for (const l of this.tiles.values()) for (const h of l.places) if (h.kind === "enter" && h.what === what) yield h; }
  /** where people stop, sit or go in within `r` m */
  *placesBy(x: number, z: number, r: number): Generator<Hangout> { for (const l of this.tiles.values()) for (const h of l.places) if (Math.hypot(h.x - x, h.z - z) < r) yield h; }

  private dropSpots(l: TileLife): void {
    this.parking.drop(l.key);
    if (this.o.life && l.places.length) this.o.life.remove([], l.places);
    l.spots = null; l.owner = null; l.parked = 0; l.places = []; l.picking = false;
  }

  /** take a tile's life away, all at once */
  private drop(l: TileLife): void {
    while (!this.dropSome(l)) { /* (all of it) */ }
  }

  /** take the next kind of thing of a tile's life away: is there nothing left? (all of them in one frame are 5 ms and more, in town) */
  private dropSome(l: TileLife): boolean {
    l.leaving = true;
    if (l.poles || l.lights || l.heads) {
      if (l.poles) { this.o.scene.remove(l.poles.mesh); l.poles.mesh.dispose(); l.poles = null; }
      if (l.lights) { l.lights.dispose(); l.lights = null; }
      l.heads = 0;
      return false;
    }
    if (l.traffic) { this.o.traffic?.removeRoads(l.key); l.traffic = false; return false; }
    if (l.lampsDone) {
      for (const p of l.posts) { this.o.scene.remove(p.mesh); p.mesh.dispose(); }
      l.posts = [];
      // (their lights stay for as long as the tile's drawn at all: farLights)
      l.lamps = 0;
      l.lampsDone = false;
      return false;
    }
    if (l.walks) {
      this.o.life?.remove(l.walks, l.stops ?? [], l.crossings);
      l.walks = null; l.stops = null; l.crossings = [];
      return false;
    }
    if (l.spots) { this.dropSpots(l); return false; }
    for (const s of l.solid) this.o.foot?.remove(s as never);
    l.solid = [];
    for (const key of new Set(l.paveKeys)) {
      const list = this.pave.get(key);
      if (!list) continue;
      const keep = list.filter(s => s.key !== l.key);
      if (keep.length) this.pave.set(key, keep); else this.pave.delete(key);
    }
    l.paveKeys = [];
    return true;
  }

  /** the tiles it holds, and what of each is in (the tests, the readout) */
  get tileKeys(): string[] {
    return [...this.tiles.keys()];
  }

  dispose(): void {
    for (const l of this.tiles.values()) this.drop(l);
    for (const key of this.lit.keys()) this.o.lamps?.removeGroup(`street ${key}`);
    this.lit.clear();
    this.tiles.clear();
    this.parking.dispose();
    if (this.geo) for (const g of Object.values(this.geo)) g.dispose();
  }
}
