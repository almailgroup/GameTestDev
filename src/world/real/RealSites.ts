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
 * out at most one site's physics.
 */
import * as THREE from "three";
import { Kit, type KitSolid } from "../kit/Kit";
import { newLife } from "../kit/lib/places";
import { TREE_SPOTS } from "../env/treeSpots";
import { PROP_SPOTS } from "../env/propSpots";
import { FLAG_SPOTS } from "../env/flagSpots";
import { SKY_SPOTS } from "../env/skySpots";
import { SOUND_SPOTS } from "../env/soundSpots";
import { unparkCars } from "../env/carSpots";
import type { Hangout } from "../kuwait/metro/hangouts";
import type { PhysicsLike } from "./physicsStream";
import type { LampLayer } from "./RealWorld";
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

export interface RealSitesOptions {
  scene: THREE.Scene;
  world: SitesWorld;
  physics: PhysicsLike | null;
  lamps: LampLayer | null;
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
}

interface Built {
  site: Site;
  kit: Kit;
  group: THREE.Group;
  solids: KitSolid[];
  body: unknown;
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
  ms: number;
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

  constructor(private readonly o: RealSitesOptions, sites: readonly Site[]) {
    this.sites = sites;
    this.near = o.near ?? 900;
    this.mid = o.mid ?? 2400;
    this.give = o.give ?? 300;
    this.phys = o.physicsRange ?? 220;
    this.keep = o.skyline ?? (s => s.height >= 100);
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
    for (const s of this.sites) {
      const [cx, cz] = footCentre(s), d = Math.max(0, Math.hypot(cx - focus.x, cz - focus.z) - footRadius(s)), reach = this.reach(s), b = this.built.get(s.id);
      if (b) {
        if (d > reach + this.give) { this.dispose(b); continue; }
        // (set down again on the ground in full, once it's in)
        if (!b.fine && w.groundDetail(cx, cz) === 2) this.reground(b);
        continue;
      }
      if (d > reach) continue;
      // (the skyline from the start, anywhere; the rest only once their ground is in full)
      if (!this.keep(s) && w.groundDetail(cx, cz) < 2) continue;
      const score = this.keep(s) ? d * 0.25 : d;
      if (!want || score < want.d) want = { s, d: score };
    }
    if (want) this.build(want.s);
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

  private build(s: Site): void {
    const t0 = performance.now(), w = this.o.world, build = builderOf(s);
    if (!build) { console.warn(`no builder for site ${s.id}`); return; }
    const y = this.baseOf(s), fine = w.groundDetail(...footCentre(s)) === 2;
    const solids: KitSolid[] = [];
    const kit = new Kit(`site ${s.id}`, b => solids.push(b), 96, [s.x, s.z]);
    const life = newLife(), sounds0 = new Set(SOUND_SPOTS.list);
    const k = s.scale;
    const ctx: SiteCtx = {
      site: s, life, sea: (SEA - y) / k,
      ground: (u, v) => { const [x, z] = sitePoint(s, u * k, v * k); return (w.heightAt(x, z) - y) / k; },
      coast: (u, v) => { const [x, z] = sitePoint(s, u * k, v * k); return w.coastAt(x, z); },
      onRoad: (u, v, r) => { const [x, z] = sitePoint(s, u * k, v * k); return w.onRoad?.(x, z, r) ?? false; },
    };
    try { kit.place(s.x, y, s.z, s.yaw, () => build(kit, ctx), k); }
    catch (e) { console.warn(`site ${s.id}`, e); }
    const group = kit.build();
    this.group.add(group);
    const pier = this.piers.get(s.id);
    if (pier && ctx.pierTop !== undefined) pier.top = y + ctx.pierTop * k;
    // its lamps (and the stadiums' floodlights) lit at night
    const lights = [...life.lamps, ...life.floods];
    if (lights.length && this.o.lamps) this.o.lamps.addGroup(`site ${s.id}`, lights.flat(), (x, z) => w.heightAt(x, z));
    if (life.hangouts.length) this.o.people?.add([], life.hangouts);
    const sounds = SOUND_SPOTS.list.filter(p => !sounds0.has(p));
    const ms = performance.now() - t0;
    this.built.set(s.id, { site: s, kit, group, solids, body: null, y, dy: 0, fine, lamps: lights.length, hangouts: life.hangouts, sounds, triangles: kit.triangles, draws: group.children.length, ms });
    this.stats.builds++;
    this.stats.buildMs = ms;
    if (ms > this.stats.buildMaxMs) { this.stats.buildMaxMs = ms; this.stats.maxWhat = s.id; }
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
    for (const l of [TREE_SPOTS.list, PROP_SPOTS.list, FLAG_SPOTS.list, SKY_SPOTS.list] as { y: number; owner: THREE.Object3D | null }[][]) for (const p of l) if (p.owner === g) p.y += dy;
    TREE_SPOTS.version++; PROP_SPOTS.version++; FLAG_SPOTS.version++; SKY_SPOTS.version++;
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

  private removeBody(b: Built): void {
    if (b.body && this.o.physics) this.o.physics.remove(b.body as never);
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
    drop(TREE_SPOTS); drop(PROP_SPOTS); drop(FLAG_SPOTS); drop(SKY_SPOTS);
    unparkCars(c => c.owner === g);
    if (b.sounds.length) { const gone = new Set(b.sounds); if (keepOnly(SOUND_SPOTS.list, p => !gone.has(p))) SOUND_SPOTS.version++; }
    if (b.lamps) this.o.lamps?.removeGroup(`site ${b.site.id}`);
    if (b.hangouts.length) this.o.people?.remove([], b.hangouts);
    this.stats.lamps -= b.lamps;
    this.built.delete(b.site.id);
    this.stats.disposals++;
  }

  /** let everything go */
  disposeAll(): void {
    for (const b of [...this.built.values()]) this.dispose(b);
    this.o.scene.remove(this.group);
  }
}
