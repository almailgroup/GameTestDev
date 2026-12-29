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
 * The sites are built in a worker (sitesBuilder.ts), once the ground there is in, and what comes back
 * is made into meshes here a few ms a frame, one site at a time, and sent to the graphics card a bit at
 * a time (uploads.ts). Without a worker (the tests) a site's built here: a part a frame, about `budget`
 * ms of it, then the frame after goes on with it, until it's all there. At most one site's physics goes
 * in or out a frame.
 */
import * as THREE from "three";
import { Kit, type KitSolid } from "../kit/Kit";
import { newLife, type Life } from "../kit/lib/places";
import { TREE_SPOTS } from "../env/treeSpots";
import { JET_SPOTS } from "../env/Jets";
import { PROP_SPOTS } from "../env/propSpots";
import { FLAG_SPOTS } from "../env/flagSpots";
import { SKY_SPOTS } from "../env/skySpots";
import { SOUND_SPOTS } from "../env/soundSpots";
import { CAR_SPOTS, unparkCars } from "../env/carSpots";
import type { Hangout } from "../kuwait/metro/hangouts";
import type { PhysicsLike } from "./physicsStream";
import type { LampKind } from "../env/lampMap";
import type { LampGround } from "../env/NightLights";
import { SEA } from "./ground";
import { footCentre, footprint, footRadius, pierOf, sitePoint, type Site } from "./sites";
import { builderOf } from "./siteBuilders";
import { siteCtx, siteSteps, type SiteResult, type SitesBuilder } from "./sitesBuilder";
import type { SiteGround } from "./siteGround";
import type { Uploads } from "./uploads";
import { TILE, tileKey } from "./geo";

/** what the sites need of the streamed world */
export interface SitesWorld {
  heightAt(x: number, z: number): number;
  coastAt(x: number, z: number): number;
  /** how fine the ground known there is (2: a near tile's own) */
  groundDetail(x: number, z: number): 0 | 1 | 2;
  /** is (x, z) within r of a road (the street tiles in)? */
  onRoad?(x: number, z: number, r: number): boolean;
  /** (for the worker) these tiles' ground, and roads */
  siteGround?(ground: Iterable<string>, roads: Iterable<string>): SiteGround;
}

/** what the lamps at night need (env/NightLights) */
export interface SiteLamps {
  /** x, y, z of each lamp's bulb, flat; how high what it stands on is; `kind`: what they're on (env/lampMap `LampKind`) */
  addGroup(key: string, flat: ArrayLike<number>, ground?: LampGround, kind?: LampKind, glow?: boolean): void;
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
  /** the worker that builds them (none: they're built here), and the way to the graphics card (none: sent as they're first drawn) */
  builder?: SitesBuilder | null;
  uploads?: Uploads | null;
}

interface Built {
  site: Site;
  kit: Kit;
  group: THREE.Group;
  solids: KitSolid[];
  body: unknown;
  /** the ground it makes of its own (world), and its physics: a patch of it at a time (`FLOOR`) */
  floor: Float32Array | number[];
  floors: FloorPatch[];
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

/** a patch of the ground a site makes of its own: its triangles, its middle and how far it reaches, and its physics once it's in */
interface FloorPatch { tris: Float32Array; x: number; z: number; r: number; body: unknown }
/** how big a patch, m (a park's thousands of triangles, as one mesh of the physics', were tens of ms in one frame) */
const FLOOR = 48;

/** a site's own ground in patches, each triangle whole in one of them */
export function floorPatches(tris: ArrayLike<number>): FloorPatch[] {
  const cells = new Map<string, number[]>();
  for (let k = 0; k + 8 < tris.length; k += 9) {
    const key = `${Math.floor((tris[k]! + tris[k + 3]! + tris[k + 6]!) / 3 / FLOOR)},${Math.floor((tris[k + 2]! + tris[k + 5]! + tris[k + 8]!) / 3 / FLOOR)}`;
    (cells.get(key) ?? cells.set(key, []).get(key)!).push(k);
  }
  return [...cells.values()].map(at => {
    const t = new Float32Array(at.length * 9);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    at.forEach((k, i) => { for (let q = 0; q < 9; q += 3) { const x = tris[k + q]!, z = tris[k + q + 2]!, o = i * 9 + q; t[o] = x; t[o + 1] = tris[k + q + 1]!; t[o + 2] = z; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } });
    return { tris: t, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2, body: null };
  });
}

/** a site being built, a part a frame (or being made of what the worker sent back) */
interface Pending {
  s: Site;
  kit: Kit;
  /** what its builder was told and wrote down (`pierTop`, `floor`) */
  ctx: { pierTop?: number; floor?: Float32Array | number[] };
  solids: KitSolid[];
  life: Life;
  y: number;
  fine: boolean;
  steps: Generator<void, void, unknown>;
  sounds: object[];
  ms: number;
  worst: number;
  slices: number;
  /** … of them running its builder, not joining its meshes */
  parts: number;
  /** all its builder's parts run: its meshes being joined, one after another */
  joining?: boolean;
  /** all its meshes made: on their way to the graphics card, or there */
  sent?: "going" | "there";
}

/** a site out at the worker: how high it stands, on what ground, and the tiles whose ground (roads) it may ask for */
interface Out { s: Site; y: number; fine: boolean; ground: Set<string>; roads: Set<string>; had: [ground: Set<string>, roads: Set<string>]; tries: number }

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
  /** each site's footprint's middle and how far it reaches from it */
  private readonly feet = new Map<Site, { x: number; z: number; r: number }>();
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
  /** the sites out at the worker, and those back from it (to be made into meshes, one after another) */
  private readonly out = new Map<string, Out>();
  private readonly back: Pending[] = [];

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
    for (const s of sites) {
      const p = pierOf(s), [x, z] = footCentre(s);
      if (p) this.piers.set(s.id, p);
      this.feet.set(s, { x, z, r: footRadius(s) });
    }
  }

  /**
   * How far a site's built (from its footprint's edge), m: a tower to `mid`; the rest to `near`, and
   * farther the taller they are, so what comes in is as small on the screen whatever it is.
   */
  reach(s: Site): number {
    return this.keep(s) ? Infinity : s.height >= 25 ? this.mid : Math.min(this.mid, this.near * Math.min(1.8, Math.max(1, s.height / 11)));
  }

  /** (call each frame) `focus`: where the world streams round; `bodies`: what needs the physics; `eye`: the camera */
  update(focus: { x: number; z: number }, bodies: readonly { x: number; z: number }[], eye: THREE.Vector3 | null): void {
    const w = this.o.world;
    let want: { s: Site; d: number } | null = null;
    // (one site at a time: the one being built goes on being built first)
    this.pending ??= this.back.shift() ?? null;
    const busy = !!this.pending && !this.advance(this.pending, this.budget), W = this.o.builder;
    for (const s of this.sites) {
      const { x: cx, z: cz, r } = this.feet.get(s)!, d = Math.max(0, Math.hypot(cx - focus.x, cz - focus.z) - r), reach = this.reach(s), b = this.built.get(s.id);
      if (b) {
        if (d > reach + this.give) { this.dispose(b); continue; }
        // (set down again on the ground in full, once it's in)
        if (!b.fine && w.groundDetail(cx, cz) === 2) this.reground(b);
        continue;
      }
      if (d > reach || (W ? W.free <= 0 || this.out.has(s.id) || this.back.some(p => p.s === s) : busy) || this.pending?.s === s) continue;
      // (the skyline from the start, anywhere; the rest only once their ground is in full)
      if (!this.keep(s) && w.groundDetail(cx, cz) < 2) continue;
      // (the site you're at, then the skyline, seen from all over town, then the rest: a palace of many parts mustn't keep the towers waiting)
      const score = this.keep(s) ? d * 0.25 : d < 60 ? d : d + 1500;
      if (!want || score < want.d) want = { s, d: score };
    }
    // (begun, and as much of it built as there's time for)
    if (want && W) this.send(want.s);
    else if (want && !busy) { const p = this.start(want.s); if (p) this.advance(p, this.budget); }
    // the physics: in while a body's near, out past that with give (one change a frame)
    for (const b of this.built.values()) {
      const { x: cx, z: cz, r } = this.feet.get(b.site)!;
      let d = Infinity;
      for (const p of bodies) d = Math.min(d, Math.hypot(p.x - cx, p.z - cz) - r);
      if (!b.body && b.solids.length && b.fine && d < this.phys) { this.addBody(b); this.addFloor(b, bodies, false); break; }
      if (b.body && b.fine && d < this.phys && this.addFloor(b, bodies, true)) break;
      if (b.body && d > this.phys + 200) { this.removeBody(b); break; }
    }
    if (eye) { _eye.copy(eye); for (const b of this.built.values()) b.kit.update(_eye); }
    let tris = 0, draws = 0, bodies2 = 0, kept = 0;
    for (const b of this.built.values()) { tris += b.triangles; draws += b.draws; if (b.body) bodies2++; if (this.keep(b.site)) kept++; }
    const st = this.stats;
    st.built = this.built.size; st.kept = kept; st.triangles = tris; st.draws = draws; st.bodies = bodies2;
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
    // (what the worker's making of it, let go)
    this.out.delete(s.id);
    const at = this.back.findIndex(p => p.s === s), p = at < 0 ? this.start(s) : this.back.splice(at, 1)[0]!;
    if (p) this.advance(p, Infinity);
  }

  /** begin building a site: its Kit, its frame and its builder, nothing run yet */
  private start(s: Site): Pending | null {
    const w = this.o.world;
    if (!builderOf(s)) { console.warn(`no builder for site ${s.id}`); return null; }
    const t0 = performance.now();
    const y = this.baseOf(s), fine = w.groundDetail(...footCentre(s)) === 2;
    const solids: KitSolid[] = [];
    const kit = new Kit(`site ${s.id}`, b => solids.push(b), 96, [s.x, s.z]);
    const life = newLife(), ctx = siteCtx(s, y, life, w);
    // (a builder that's a generator stops after each part: the rest's run on in the frames after; then its meshes, one at a time)
    const all = function* (): Generator<void, void, unknown> { yield* siteSteps(kit, ctx, y); p.joining = true; yield; yield* kit.finishing(); };
    const p: Pending = { s, kit, ctx, solids, life, y, fine, steps: all(), sounds: [], ms: performance.now() - t0, worst: 0, slices: 0, parts: 0 };
    this.pending = p;
    return p;
  }

  /** have the worker build a site: on the ground there is under it now */
  private send(s: Site): void {
    const w = this.o.world, [cx, cz] = footCentre(s), i = Math.floor(cx / TILE), j = Math.floor(cz / TILE), R = footRadius(s) + 150;
    if (!builderOf(s)) { console.warn(`no builder for site ${s.id}`); return; }
    const o: Out = { s, y: this.baseOf(s), fine: w.groundDetail(cx, cz) === 2, ground: new Set(), roads: new Set(), had: [new Set(), new Set()], tries: 0 };
    // (the tiles round it that have their ground: those it stands on are sent with it, the others if it turns out to ask)
    for (let b = j - 8; b <= j + 8; b++) for (let a = i - 8; a <= i + 8; a++) {
      const d = w.groundDetail((a + 0.5) * TILE, (b + 0.5) * TILE), k = tileKey(a, b);
      if (!d) continue;
      o.had[0].add(k);
      if (d === 2) o.had[1].add(k);
      if (a * TILE < cx + R && (a + 1) * TILE > cx - R && b * TILE < cz + R && (b + 1) * TILE > cz - R) { o.ground.add(k); if (d === 2) o.roads.add(k); }
    }
    this.out.set(s.id, o);
    this.ask(o);
  }

  private ask(o: Out): void {
    o.tries++;
    this.o.builder!.build({ site: o.s, y: o.y, ground: this.o.world.siteGround?.(o.ground, o.roads) ?? { grids: [], roads: [] } }).then(r => {
      if (this.out.get(o.s.id) !== o) return;
      const g = r.missing.ground.filter(k => o.had[0].has(k)), q = r.missing.roads.filter(k => o.had[1].has(k));
      if ((g.length || q.length) && o.tries < 3) { for (const k of g) o.ground.add(k); for (const k of q) o.roads.add(k); this.ask(o); return; }
      this.out.delete(o.s.id);
      this.back.push(this.unpack(o, r));
    }, e => {
      if (this.out.get(o.s.id) !== o) return;
      // (left out, as a site whose builder fails here is: built empty, so it isn't asked for for ever)
      console.warn(`site ${o.s.id}`, e);
      this.out.delete(o.s.id);
      this.back.push(this.unpack(o, { parts: [], solids: new Float64Array(0), life: newLife(), trees: [], props: [], flags: [], sky: [], jets: [], floor: new Float32Array(0), cars: [], sounds: [], missing: { ground: [], roads: [] }, ms: 0 }));
    });
  }

  /** a site back from the worker, to be made into meshes; what it wrote down goes on the lists as it's finished */
  private unpack(o: Out, r: SiteResult): Pending {
    const { s } = o, kit = new Kit(`site ${s.id}`, null, 96, [s.x, s.z]), a = r.solids, solids: KitSolid[] = [];
    for (let k = 0; k < a.length; k += 8) solids.push({ x: a[k]!, z: a[k + 1]!, w: a[k + 2]!, d: a[k + 3]!, y0: a[k + 4]!, y1: a[k + 5]!, yaw: a[k + 6]!, piece: a[k + 7]! });
    const steps = function* (): Generator<void, void, unknown> {
      yield* kit.finishing(r.parts);
      for (const [to, from] of [[TREE_SPOTS, r.trees], [PROP_SPOTS, r.props], [FLAG_SPOTS, r.flags], [SKY_SPOTS, r.sky], [JET_SPOTS, r.jets], [CAR_SPOTS, r.cars]] as [{ list: object[]; version: number }, { owner: THREE.Object3D | null }[]][]) {
        for (const p of from) { p.owner = kit.group; to.list.push(p); }
        if (from.length) to.version++;
      }
      if (r.sounds.length) { SOUND_SPOTS.list.push(...r.sounds); SOUND_SPOTS.version++; }
    };
    return { s, kit, ctx: r, solids, life: r.life, y: o.y, fine: o.fine, steps: steps(), sounds: [], ms: r.ms, worst: 0, slices: 0, parts: 0, joining: true };
  }

  /** run a site's building on for up to `budget` ms (it always gets one part in): has it been built? */
  private advance(p: Pending, budget: number): boolean {
    const t0 = performance.now();
    if (!p.joining) p.parts++;
    let done = !!p.sent;
    while (!done) {
      const sounds0 = SOUND_SPOTS.list.length;
      try { done = !!p.steps.next().done; }
      catch (e) { console.warn(`site ${p.s.id}`, e); done = true; }
      for (let k = sounds0; k < SOUND_SPOTS.list.length; k++) p.sounds.push(SOUND_SPOTS.list[k]!);
      if (performance.now() - t0 >= budget) break;
    }
    // (then its meshes go to the graphics card, a frame at a time, before it's shown)
    if (done && !p.sent && this.o.uploads && budget !== Infinity) {
      p.sent = "going";
      this.o.uploads.add((p.kit.group.children as THREE.Mesh[]).map(m => m.geometry), () => { p.sent = "there"; });
    }
    if (p.sent === "going") done = false;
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
      if (posts.length) this.o.lamps.addGroup(`site ${s.id}`, posts.flat(), on, "post", s.build !== "camp"); // (a camp's bulbs glow by themselves: campFires.ts)
      if (decks.length) this.o.lamps.addGroup(`site ${s.id} decks`, decks.flat(), on, "deck");
      if (life.floods.length) this.o.lamps.addGroup(`site ${s.id} floods`, life.floods.flat(), (x, z) => w.heightAt(x, z), "mast");
    }
    if (life.hangouts.length) this.o.people?.add([], life.hangouts);
    this.built.set(s.id, { site: s, kit, group, solids: p.solids, body: null, floor: ctx.floor ?? [], floors: floorPatches(ctx.floor ?? []), y, dy: 0, fine: p.fine, lamps: lights.length, hangouts: life.hangouts, sounds: p.sounds, triangles: kit.triangles, draws: group.children.length, ms: p.ms, slices: p.slices, parts: p.parts });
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
    this.stats.boxes += boxes.length;
    this.stats.physicsMaxMs = Math.max(this.stats.physicsMaxMs, performance.now() - t0);
  }

  /** the physics of a site's own ground: every patch by a body, and (`more`) the next nearest one. Did any go in? */
  private addFloor(b: Built, bodies: readonly { x: number; z: number }[], more: boolean): boolean {
    let next: FloorPatch | null = null, least = Infinity, any = false;
    const put = (p: FloorPatch) => {
      const f = b.dy ? p.tris.map((v, i) => (i % 3 === 1 ? v + b.dy : v)) : p.tris;
      p.body = (this.o.physics!.addGround ?? this.o.physics!.addMesh).call(this.o.physics, f, { friction: 0.8 });
      any = true;
    };
    for (const p of b.floors) {
      if (p.body || !this.o.physics) continue;
      let d = Infinity;
      for (const q of bodies) d = Math.min(d, Math.hypot(q.x - p.x, q.z - p.z) - p.r);
      if (d < 25) put(p);
      else if (d < least) { least = d; next = p; }
    }
    if (more && next && !any) put(next);
    return any;
  }

  private removeBody(b: Built): void {
    if (b.body && this.o.physics) this.o.physics.remove(b.body as never);
    for (const p of b.floors) { if (p.body && this.o.physics) this.o.physics.remove(p.body as never); p.body = null; }
    if (b.body) this.stats.boxes -= b.solids.length;
    b.body = null;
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
    this.out.clear();
    this.back.length = 0;
    if (this.pending) this.advance(this.pending, Infinity);
    for (const b of [...this.built.values()]) this.dispose(b);
    this.o.builder?.dispose();
    this.o.scene.remove(this.group);
  }
}
