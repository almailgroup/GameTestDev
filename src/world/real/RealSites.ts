/**
 * Real-size Kuwait's landmarks and sites, streamed (sites.ts says where, siteBuilders.ts what):
 *
 * - the skyline (the towers, and anything else 100 m and up) is built once, when the game starts, one
 *   tower a frame, and kept: its Kit draws the small things only near (the Kit's levels of detail),
 *   so from the sea, from the Gulf Road, from anywhere in the far ring, the real towers stand there;
 *   built before the ground under them is in full, each is set down again when it is
 * - the middling landmarks (the Grand Mosque, the Assembly, the stadiums: 25 m and up) are built
 *   within `mid` and let go past it with some give; everything else within `near`
 * - each one's physics (its Kit's solids, as boxes) goes in while a body's within `physics` of it,
 *   and out past that with give; its lamps go to the night lights; the places people gather in it
 *   go to the people's director; the trees, props, flags, parked cars and sky lights it wrote down
 *   are forgotten with it
 *
 * Each frame it builds at most one site (and only once the ground there is in), and puts in or takes
 * out at most one site's physics. A big site (the souq, Al Shaheed Park) is built a part a frame: a
 * frame spends about `budget` ms on it, then the frame after goes on with it, until it's all there.
 */
import * as THREE from "three";
import { Kit, type KitSolid } from "../kit/Kit";
import { newLife } from "../kit/lib/places";
import { TREE_SPOTS } from "../env/treeSpots";
import { JET_SPOTS } from "../env/Jets";
import { PROP_SPOTS } from "../env/propSpots";
import { FLAG_SPOTS } from "../env/flagSpots";
import { SKY_SPOTS } from "../env/skySpots";
import { SOUND_SPOTS } from "../env/soundSpots";
import { unparkCars } from "../env/carSpots";
import type { Hangout } from "../kuwait/metro/hangouts";
import type { PhysicsLike } from "./physicsStream";
import type { LampKind } from "../env/lampMap";
import type { LampGround } from "../env/NightLights";
import { SEA } from "./ground";
import { footCentre, footprint, footRadius, pierOf, sitePoint, type Site } from "./sites";
import { builderOf, type SiteCtx } from "./siteBuilders";

/** what the sites need of the streamed world */
export interface SitesWorld {
  heightAt(x: number, z: number): number;
  coastAt(x: number, z: number): number;
  /** how fine the ground known there is (2: a near tile's own) */
  groundDetail(x: number, z: number): 0 | 1 | 2;
  /** is (x, z) within r of a road (the street tiles in)? */
  onRoad?(x: number, z: number, r: number): boolean;
}

/** what the lamps at night need (env/NightLights) */
export interface SiteLamps {
  /** x, y, z of each lamp's bulb, flat; how high what it stands on is; `kind`: what they're on (env/lampMap `LampKind`) */
  addGroup(key: string, flat: ArrayLike<number>, ground?: LampGround, kind?: LampKind): void;
  removeGroup(key: string): void;
}

/**
 * How high what a site's lamp stands on is: the top of the highest solid thing of the site under it (a deck, a terrace,
 * a pier, a roof), or the ground where there's none. (Not its own post, nor the canopy it hangs from: nothing narrower
 * than 1.2 m, nothing nearer under it than 1.5 m.)
 */
export function standsOn(solids: readonly KitSolid[], ground: (x: number, z: number) => number): LampGround {
  const wide = solids.filter(o => Math.min(o.w, o.d) >= 1.2);
  // (how far a solid's corners are from its middle: most are told apart by that alone, without turning anything)
  const far = wide.map(o => Math.hypot(o.w, o.d) / 2);
  return (x, z, y) => {
    let top = ground(x, z);
    for (let i = 0; i < wide.length; i++) {
      const o = wide[i]!, r = far[i]!, dx = x - o.x, dz = z - o.z;
      if (o.y1 <= top || o.y1 > y - 1.5 || Math.abs(dx) > r || Math.abs(dz) > r) continue;
      const c = Math.cos(o.yaw), q = Math.sin(o.yaw);
      if (Math.abs(dx * c - dz * q) <= o.w / 2 && Math.abs(dx * q + dz * c) <= o.d / 2) top = o.y1;
    }
    return top;
  };
}

/** a floor this far over the ground (or the water) is a deck, m */
const DECK = 1.2;

export interface RealSitesOptions {
  scene: THREE.Scene;
  world: SitesWorld;
  physics: PhysicsLike | null;
  lamps: SiteLamps | null;
  /** the people's director: the places they gather */
  people?: { add(roads: never[], hangouts?: Hangout[]): void; remove(roads: never[], hangouts?: Hangout[]): void } | null;
  /** build within, m (from the footprint's edge) */
  near?: number;
  /** the middling landmarks: within, m */
  mid?: number;
  /** let go this much further out, m */
  give?: number;
  /** physics within, m (from the footprint's edge) */
  physicsRange?: number;
  /** kept from the start (default: 100 m and up) */
  skyline?: (s: Site) => boolean;
  /** how long a frame may spend building, ms (default 5; a site's parts aren't split) */
  budget?: number;
}

interface Built {
  site: Site;
  kit: Kit;
  group: THREE.Group;
  solids: KitSolid[];
  body: unknown;
  /** the ground it makes of its own (world), and its physics */
  floor: number[];
  floorBody: unknown;
  /** the frame's 0, world y, as built; and how much it's been moved since (set down again) */
  y: number;
  dy: number;
  /** built on the ground in full? */
  fine: boolean;
  lamps: number;
  hangouts: Hangout[];
  sounds: object[];
  triangles: number;
  draws: number;
  /** how long it took to build, ms, and over how many frames */
  ms: number;
  slices: number;
  /** … of them running its builder, not joining its meshes */
  parts: number;
}

/** a site being built, a part a frame */
interface Pending {
  s: Site;
  kit: Kit;
  ctx: SiteCtx;
  solids: KitSolid[];
  life: ReturnType<typeof newLife>;
  y: number;
  fine: boolean;
  steps: Generator<void, void, unknown>;
  sounds: object[];
  ms: number;
  worst: number;
  slices: number;
  /** … of them running its builder, not joining its meshes */
  parts: number;
  /** all its parts built: its meshes being joined, one after another (how far that's got) */
  joins?: Generator<void, void, unknown>;
}

const _eye = new THREE.Vector3();

/** keep only what passes, in place (the layers hold the lists themselves): did any go? */
function keepOnly<T>(list: T[], keep: (t: T) => boolean): boolean {
  let n = 0;
  for (const t of list) if (keep(t)) list[n++] = t;
  const gone = n !== list.length;
  list.length = n;
  return gone;
}

export class RealSites {
  readonly sites: readonly Site[];
  readonly built = new Map<string, Built>();
  /** the ferry's piers, by site id (their `top` put right when the site's built) */
  readonly piers = new Map<string, NonNullable<ReturnType<typeof pierOf>>>();
  readonly stats = { built: 0, kept: 0, triangles: 0, draws: 0, bodies: 0, boxes: 0, buildMs: 0, buildMaxMs: 0, maxWhat: "", physicsMaxMs: 0, lamps: 0, builds: 0, disposals: 0 };
  private readonly near: number;
  private readonly mid: number;
  private readonly give: number;
  private readonly phys: number;
  private readonly keep: (s: Site) => boolean;
  private readonly group = new THREE.Group();
  /** the site being built (a big one's spread over a few frames) */
  private pending: Pending | null = null;
  /** how long a frame may spend building a site, ms (it always gets one part in) */
  private readonly budget: number;

  constructor(private readonly o: RealSitesOptions, sites: readonly Site[]) {
    this.sites = sites;
    this.near = o.near ?? 900;
    this.mid = o.mid ?? 2400;
    this.give = o.give ?? 300;
    this.phys = o.physicsRange ?? 220;
    this.keep = o.skyline ?? (s => s.height >= 100);
    this.budget = o.budget ?? 5;
    this.group.name = "real sites";
    o.scene.add(this.group);
    for (const s of sites) { const p = pierOf(s); if (p) this.piers.set(s.id, p); }
  }

  /** how far a site's built (from its footprint's edge), m */
  reach(s: Site): number {
    return this.keep(s) ? Infinity : s.height >= 25 ? this.mid : this.near;
  }

  /** (call each frame) `focus`: where the world streams round; `bodies`: what needs the physics; `eye`: the camera */
  update(focus: { x: number; z: number }, bodies: readonly { x: number; z: number }[], eye: THREE.Vector3 | null): void {
    const w = this.o.world;
    let want: { s: Site; d: number } | null = null;
    // (one site at a time: the one being built goes on being built first)
    const busy = !!this.pending && !this.advance(this.pending, this.budget);
    for (const s of this.sites) {
      const [cx, cz] = footCentre(s), d = Math.max(0, Math.hypot(cx - focus.x, cz - focus.z) - footRadius(s)), reach = this.reach(s), b = this.built.get(s.id);
      if (b) {
        if (d > reach + this.give) { this.dispose(b); continue; }
        // (set down again on the ground in full, once it's in)
        if (!b.fine && w.groundDetail(cx, cz) === 2) this.reground(b);
        continue;
      }
      if (d > reach || busy || this.pending?.s === s) continue;
      // (the skyline from the start, anywhere; the rest only once their ground is in full)
      if (!this.keep(s) && w.groundDetail(cx, cz) < 2) continue;
      // (the site you're at, then the skyline, seen from all over town, then the rest: a palace of many parts mustn't keep the towers waiting)
      const score = this.keep(s) ? d * 0.25 : d < 60 ? d : d + 1500;
      if (!want || score < want.d) want = { s, d: score };
    }
    // (begun, and as much of it built as there's time for)
    if (want && !busy) { const p = this.start(want.s); if (p) this.advance(p, this.budget); }
    // the physics: in while a body's near, out past that with give (one change a frame)
    for (const b of this.built.values()) {
      const [cx, cz] = footCentre(b.site), R = footRadius(b.site) + 450;
      const d = bodies.reduce((m, p) => Math.min(m, Math.hypot(p.x - cx, p.z - cz)), Infinity) - R + 450;
      if (!b.body && b.solids.length && b.fine && d < this.phys) { this.addBody(b); break; }
      if (b.body && d > this.phys + 200) { this.removeBody(b); break; }
    }
    if (eye) { _eye.copy(eye); for (const b of this.built.values()) b.kit.update(_eye); }
    let tris = 0, draws = 0, bodies2 = 0, kept = 0;
    for (const b of this.built.values()) { tris += b.triangles; draws += b.draws; if (b.body) bodies2++; if (this.keep(b.site)) kept++; }
    Object.assign(this.stats, { built: this.built.size, kept, triangles: tris, draws, bodies: bodies2 });
  }

  /** where to stand coming to a site: its own spot, or beside it (the side nearest the focus's roads is the caller's to choose) */
  spotOf(s: Site): { x: number; z: number; heading: number } {
    const [cx, cz] = footCentre(s);
    if (s.spot) { const [x, z] = sitePoint(s, s.spot[0], s.spot[1]); return { x, z, heading: Math.atan2(cx - x, cz - z) }; }
    // (in front of its footprint)
    const [x, z] = sitePoint(s, s.foot[2] ?? 0, (s.foot[3] ?? 0) + s.foot[1] / 2 + 12);
    return { x, z, heading: Math.atan2(cx - x, cz - z) };
  }

  /** the ground a site stands on: the middle of its footprint's heights (the lowest, for `low`), over the sea */
  baseOf(s: Site): number {
    const w = this.o.world, [cx, cz] = footCentre(s);
    if (s.build === "kubbar") return SEA;
    if (s.build === "green" || s.pier) return Math.max(SEA + 0.4, w.heightAt(cx, cz) - (s.pier ? 0 : 0.2));
    const pts = [...footprint(s, -Math.min(s.foot[0], s.foot[1]) * 0.15), [cx, cz]];
    const hs = pts.map(([x, z]) => w.heightAt(x, z)).filter(h => h > SEA + 0.2).sort((a, b) => a - b);
    if (!hs.length) return SEA + 0.6;
    return s.low ? hs[0]! : hs[hs.length >> 1]!;
  }

  /** build a site all at once, now (the one being built, if any, finished first) */
  build(s: Site): void {
    if (this.pending) this.advance(this.pending, Infinity);
    if (this.built.has(s.id)) return;
    const p = this.start(s);
    if (p) this.advance(p, Infinity);
  }

  /** begin building a site: its Kit, its frame and its builder, nothing run yet */
  private start(s: Site): Pending | null {
    const w = this.o.world, build = builderOf(s);
    if (!build) { console.warn(`no builder for site ${s.id}`); return null; }
    const t0 = performance.now();
    const y = this.baseOf(s), fine = w.groundDetail(...footCentre(s)) === 2;
    const solids: KitSolid[] = [];
    const kit = new Kit(`site ${s.id}`, b => solids.push(b), 96, [s.x, s.z]);
    const life = newLife();
    const k = s.scale;
    const ctx: SiteCtx = {
      site: s, life, sea: (SEA - y) / k, floor: [],
      ground: (u, v) => { const [x, z] = sitePoint(s, u * k, v * k); return (w.heightAt(x, z) - y) / k; },
      coast: (u, v) => { const [x, z] = sitePoint(s, u * k, v * k); return w.coastAt(x, z); },
      onRoad: (u, v, r) => { const [x, z] = sitePoint(s, u * k, v * k); return w.onRoad?.(x, z, r) ?? false; },
    };
    // (a builder that's a generator stops after each part: the rest's run on in the frames after)
    const all = function* (): Generator<void, void, unknown> { const parts = build(kit, ctx); if (parts) yield* parts; };
    const p: Pending = { s, kit, ctx, solids, life, y, fine, steps: kit.steps(s.x, y, s.z, s.yaw, all(), k), sounds: [], ms: performance.now() - t0, worst: 0, slices: 0, parts: 0 };
    this.pending = p;
    return p;
  }

  /** run a site's building on for up to `budget` ms (it always gets one part in): has it been built? */
  private advance(p: Pending, budget: number): boolean {
    const t0 = performance.now();
    let done = false;
    const joining = !!p.joins;
    if (!joining) p.parts++;
    while (!done && !joining) {
      const sounds0 = new Set(SOUND_SPOTS.list);
      try { done = !!p.steps.next().done; }
      catch (e) { console.warn(`site ${p.s.id}`, e); done = true; }
      for (const q of SOUND_SPOTS.list) if (!sounds0.has(q)) p.sounds.push(q);
      if (performance.now() - t0 >= budget) break;
    }
    // (its parts all built: the Kit's meshes made of them, a mesh at a time, in the frames after if there's no time left in this one)
    if (done) p.joins = p.kit.meshing();
    done = false;
    if (p.joins && (joining || performance.now() - t0 < budget / 2)) do done = !!p.joins.next().done; while (!done && performance.now() - t0 < budget);
    if (done) this.finish(p);
    return this.after(p, t0, done);
  }

  /** a frame's building of a site done: what it cost */
  private after(p: Pending, t0: number, done: boolean): boolean {
    const ms = performance.now() - t0;
    p.ms += ms; p.slices++;
    const b = done ? this.built.get(p.s.id) : null;
    if (b) { b.ms = p.ms; b.slices = p.slices; b.parts = p.parts; }
    if (ms > p.worst) p.worst = ms;
    if (ms > this.stats.buildMaxMs) { this.stats.buildMaxMs = ms; this.stats.maxWhat = p.s.id; }
    if (done) this.stats.buildMs = p.ms;
    return done;
  }

  /** a site's parts all built: draw it, light it, people it */
  private finish(p: Pending): void {
    const { s, kit, ctx, life, y } = p, w = this.o.world;
    this.pending = null;
    const group = kit.build();
    this.group.add(group);
    const pier = this.piers.get(s.id);
    if (pier && ctx.pierTop !== undefined) pier.top = y + ctx.pierTop * s.scale;
    // its lamps lit at night, each as strong as its height over what it stands on makes it: the ground, or the deck, terrace or
    // roof under it (taken from the ground far below, a lamp on a pier or a terrace came out many times too strong);
    // and the stadiums' floodlights, made for the ground far under their masts
    const lights = [...life.lamps, ...life.floods];
    if (this.o.lamps) {
      // (those on a deck or a terrace, up over the ground or the water, aren't a garden's or a gate's: they're all it's lit by)
      const on = standsOn(p.solids, (x, z) => w.heightAt(x, z)), up = life.lamps.map(([x, y, z]) => on(x, z, y) - Math.max(w.heightAt(x, z), SEA) > DECK);
      const posts = life.lamps.filter((_, q) => !up[q]), decks = life.lamps.filter((_, q) => up[q]);
      if (posts.length) this.o.lamps.addGroup(`site ${s.id}`, posts.flat(), on);
      if (decks.length) this.o.lamps.addGroup(`site ${s.id} decks`, decks.flat(), on, "deck");
      if (life.floods.length) this.o.lamps.addGroup(`site ${s.id} floods`, life.floods.flat(), (x, z) => w.heightAt(x, z), "mast");
    }
    if (life.hangouts.length) this.o.people?.add([], life.hangouts);
    this.built.set(s.id, { site: s, kit, group, solids: p.solids, body: null, floor: ctx.floor ?? [], floorBody: null, y, dy: 0, fine: p.fine, lamps: lights.length, hangouts: life.hangouts, sounds: p.sounds, triangles: kit.triangles, draws: group.children.length, ms: p.ms, slices: p.slices, parts: p.parts });
    this.stats.builds++;
    this.stats.lamps += lights.length;
  }

  /** set a site built on the rough ground down again on the ground in full */
  private reground(b: Built): void {
    b.fine = true;
    const y = this.baseOf(b.site), dy = y - (b.y + b.dy);
    if (Math.abs(dy) < 0.05) return;
    b.dy += dy;
    b.group.position.y = b.dy;
    const g = b.group;
    for (const l of [TREE_SPOTS.list, PROP_SPOTS.list, FLAG_SPOTS.list, SKY_SPOTS.list, JET_SPOTS.list] as { y: number; owner: THREE.Object3D | null }[][]) for (const p of l) if (p.owner === g) p.y += dy;
    TREE_SPOTS.version++; PROP_SPOTS.version++; FLAG_SPOTS.version++; SKY_SPOTS.version++; JET_SPOTS.version++;
    const pier = this.piers.get(b.site.id);
    if (pier) pier.top += dy;
  }

  private addBody(b: Built): void {
    if (!this.o.physics) return;
    const t0 = performance.now();
    const boxes = b.solids.filter(s => s.w > 0.02 && s.d > 0.02 && s.y1 - s.y0 > 0.02)
      .map(s => ({ size: { x: s.w, y: s.y1 - s.y0, z: s.d }, pos: { x: s.x, y: (s.y0 + s.y1) / 2 + b.dy, z: s.z }, yaw: s.yaw }));
    b.body = boxes.length ? this.o.physics.addBoxes(boxes, { friction: 0.8 }) : null;
    if (b.floor.length) {
      const f = new Float32Array(b.floor);
      if (b.dy) for (let i = 1; i < f.length; i += 3) f[i]! += b.dy;
      b.floorBody = (this.o.physics.addGround ?? this.o.physics.addMesh).call(this.o.physics, f, { friction: 0.8 });
    }
    this.stats.boxes += boxes.length;
    this.stats.physicsMaxMs = Math.max(this.stats.physicsMaxMs, performance.now() - t0);
  }

  private removeBody(b: Built): void {
    if (b.body && this.o.physics) this.o.physics.remove(b.body as never);
    if (b.floorBody && this.o.physics) this.o.physics.remove(b.floorBody as never);
    if (b.body) this.stats.boxes -= b.solids.length;
    b.body = b.floorBody = null;
  }

  private dispose(b: Built): void {
    this.removeBody(b);
    this.group.remove(b.group);
    b.group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    const g = b.group;
    // (what it wrote down, forgotten)
    const drop = <T extends { owner: THREE.Object3D | null }>(r: { list: T[]; version: number }) => { if (keepOnly(r.list, p => p.owner !== g)) r.version++; };
    drop(TREE_SPOTS); drop(PROP_SPOTS); drop(FLAG_SPOTS); drop(SKY_SPOTS); drop(JET_SPOTS);
    unparkCars(c => c.owner === g);
    if (b.sounds.length) { const gone = new Set(b.sounds); if (keepOnly(SOUND_SPOTS.list, p => !gone.has(p))) SOUND_SPOTS.version++; }
    if (b.lamps) for (const k of ["", " decks", " floods"]) this.o.lamps?.removeGroup(`site ${b.site.id}${k}`);
    if (b.hangouts.length) this.o.people?.remove([], b.hangouts);
    this.stats.lamps -= b.lamps;
    this.built.delete(b.site.id);
    this.stats.disposals++;
  }

  /** let everything go */
  disposeAll(): void {
    if (this.pending) this.advance(this.pending, Infinity);
    for (const b of [...this.built.values()]) this.dispose(b);
    this.o.scene.remove(this.group);
  }
}
