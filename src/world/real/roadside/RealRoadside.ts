/**
 * Real-size Kuwait's road signs and flagpoles, drawn tile by tile round you (plan.ts places them; this
 * builds them): the overhead signs before the motorways' exits, the speed limits, the give way, stop,
 * roundabout and no entry signs, the street name plates on the town's corners, the speed cameras, and
 * the flagpoles by the civic buildings, on the big roundabouts, along the Gulf Road and at the borders.
 *
 * Each near tile (the world's life tiles, within `range`) gets one Kit (its levels of detail by the eye),
 * one picture of its lettering with its quads (text.ts), its flags written down for the flag layer, and
 * one static body of boxes for the gantries' legs and the posts (a car hits them). A tile's plan is made
 * in a worker, its lettering drawn and its posts built a few a frame, one tile at a time; a tile gone
 * out of reach is let go of, the flags, the body and the picture with it. A tile whose buildings'
 * outlines come in after it was built is built again once, so nothing stands in a building.
 */
import * as THREE from "three";
import { FLAG_SPOTS } from "../../env/flagSpots";
import { Kit, type KitSolid } from "../../kit/Kit";
import { flagpole, gantry, signPost, speedCamera } from "../../kit/lib/props";
import type { RoadSignId } from "../../kit/roadSigns";
import type { PhysicsWorld } from "../../../engine/physics/PhysicsWorld";
import { TILE } from "../geo";
import { footprint, type Site } from "../sites";
import type { RealTile } from "../types";
import { loadRoadsideTile, type Panel, type RoadsideIndex, type RoadsideTile } from "./data";
import type { P2, RoadsidePlan } from "./plan";
import { runSigns, type SignsJob } from "../streetsBuilder";
import { drawPage, pageMaterial, Quads, type PageItem } from "./text";

export interface RoadsideWorld {
  lifeTiles(): Iterable<{ key: string; i: number; j: number; tile: RealTile; ready: boolean; dist: number }>;
  blockOutlines(): Iterable<{ i: number; j: number; outlines: Float32Array }>;
  floorAt(x: number, z: number, fromY?: number): number;
  /** a tile's plan, worked out in a worker (streetsBuilder.ts); here without */
  planSigns?(tile: RealTile, job: SignsJob): Promise<RoadsidePlan>;
}

export interface RealRoadsideOptions {
  scene: THREE.Scene;
  world: RoadsideWorld;
  index: RoadsideIndex | null;
  sites: readonly Site[];
  physics: PhysicsWorld | null;
  mobile: boolean;
  /** tiles this near (their nearest point) have their signs, m */
  range?: number;
}

interface Built {
  key: string;
  tile: RealTile;
  data: RoadsideTile | null;
  loading: boolean;
  kit: Kit | null;
  text: THREE.Mesh | null;
  body: unknown;
  /** built with its buildings' outlines */
  outlined: boolean;
  /** the plan made for the next build (a step of its own), and whether it had the outlines */
  next: RoadsidePlan | null;
  nextOutlined: boolean;
  /** its plan's being made (in the worker) */
  planning: boolean;
  /** its lettering, drawn for the next build (a step of its own too) */
  page: Page | null;
  lettering: Generator<void, Page, unknown> | null;
  /** the next build, under way */
  making: { kit: Kit; steps: Generator<void, void, unknown> } | null;
  counts: { posts: number; names: number; gantries: number; cameras: number; poles: number; triangles: number };
}

interface Page { texture: THREE.CanvasTexture | null; rects: [number, number, number, number][]; panels: { panel: Panel; pw: number }[][] }

const STEEL = "#8d9499", GALV = "#aab0b4", CONC = "#b9b2a4", BOARD = "#5c6468";
/** the overhead panels: how high their bottom is over the road, their height, m */
const PANEL_Y = 6.0, PANEL_H = 3.0, PLATE_W = 1.2, PLATE_H = 0.42;

export class RealRoadside {
  readonly group = new THREE.Group();
  readonly stats = { tiles: 0, posts: 0, names: 0, gantries: 0, cameras: 0, poles: 0, triangles: 0, planMs: 0, planMaxMs: 0, letterMs: 0, letterMaxMs: 0, buildMs: 0, buildMaxMs: 0 };
  /** false: none drawn (for comparing) */
  enabled = true;
  private readonly tiles = new Map<string, Built>();
  private readonly range: number;
  private readonly foots: { ring: P2[]; x0: number; z0: number; x1: number; z1: number }[];
  private readonly borders: { x: number; z: number; dx: number; dz: number }[];

  constructor(private readonly o: RealRoadsideOptions) {
    this.group.name = "real roadside";
    o.scene.add(this.group);
    this.range = o.range ?? (o.mobile ? 600 : 900);
    this.foots = o.sites.map(s => {
      const ring = footprint(s, s.plaza ? Math.min(s.plaza, 30) : 2);
      const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
      return { ring, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
    });
    this.borders = o.sites.filter(s => s.kind === "border").map(s => {
      const k = Math.sign(s.spot?.[1] ?? 1) || 1, dx = Math.sin(s.yaw) * k, dz = Math.cos(s.yaw) * k, out = s.foot[1] / 2 + 25;
      return { x: s.x + dx * out, z: s.z + dz * out, dx, dz };
    });
  }

  /** Bring the tiles' signs in and out round you (call every frame). */
  update(eye: THREE.Vector3): void {
    this.group.visible = this.enabled;
    const seen = new Set<string>();
    let todo: Built | null = null, todoDist = Infinity;
    const outlined = new Set<string>();
    for (const o of this.o.world.blockOutlines()) outlined.add(`${o.i}_${o.j}`);
    for (const t of this.o.world.lifeTiles()) {
      if (t.dist > this.range) continue;
      seen.add(t.key);
      let b = this.tiles.get(t.key);
      if (b && b.tile !== t.tile) { this.drop(b); b = undefined; }
      if (!b) {
        b = { key: t.key, tile: t.tile, data: null, loading: false, kit: null, text: null, body: null, outlined: false, next: null, nextOutlined: false, planning: false, page: null, lettering: null, making: null, counts: { posts: 0, names: 0, gantries: 0, cameras: 0, poles: 0, triangles: 0 } };
        this.tiles.set(t.key, b);
      }
      if (!b.data && !b.loading) {
        b.loading = true;
        const bb = b;
        void loadRoadsideTile(this.o.index, t.i, t.j).then(d => { bb.data = d; bb.loading = false; });
      }
      const want = t.ready && b.data && !b.planning && (!b.kit || (!b.outlined && outlined.has(t.key)));
      if (want && t.dist < todoDist) { todo = b; todoDist = t.dist; }
    }
    for (const b of [...this.tiles.values()]) if (!seen.has(b.key)) { this.drop(b); this.tiles.delete(b.key); }
    if (todo && this.enabled) {
      const t0 = performance.now();
      // (a little a frame: its plan, its lettering, then the posts)
      const w = outlined.has(todo.key);
      const st = this.stats;
      if (!todo.next || todo.nextOutlined !== w) {
        this.unmake(todo);
        this.plan(todo, w);
        todo.page?.texture?.dispose();
        todo.page = null;
        todo.lettering = null;
        st.planMs = performance.now() - t0;
        st.planMaxMs = Math.max(st.planMaxMs * 0.99, st.planMs);
      } else if (!todo.page) {
        const pen = todo.lettering ??= this.letter(todo.next);
        for (const end = t0 + 1.5; !todo.page && performance.now() < end;) { const r = pen.next(); if (r.done) { todo.page = r.value; todo.lettering = null; } }
        st.letterMs = performance.now() - t0;
        st.letterMaxMs = Math.max(st.letterMaxMs * 0.99, st.letterMs);
      } else {
        todo.making ??= this.build(todo, todo.next, todo.page, w);
        const end = t0 + 1.5;
        let done = false;
        while (!done && performance.now() < end) done = !!todo.making.steps.next().done;
        if (done) { todo.making = null; todo.next = null; todo.page = null; }
        st.buildMs = performance.now() - t0;
        st.buildMaxMs = Math.max(st.buildMaxMs * 0.99, st.buildMs);
      }
      this.count();
    }
    for (const b of this.tiles.values()) b.kit?.update(eye);
  }

  /** the plan of a near tile (for the checks in the console) */
  planOf(key: string): RoadsidePlan | null {
    const b = this.tiles.get(key);
    return b?.data ? runSigns(b.tile, this.job(b, null)) : null;
  }

  private outlinesOf(key: string): Float32Array | null {
    for (const o of this.o.world.blockOutlines()) if (`${o.i}_${o.j}` === key) return o.outlines;
    return null;
  }

  /** have a tile's plan made for its next build */
  private plan(b: Built, outlined: boolean): void {
    const job = this.job(b, outlined ? this.outlinesOf(b.key) : null);
    b.nextOutlined = outlined;
    if (!this.o.world.planSigns) { b.next = runSigns(b.tile, job); return; }
    b.next = null;
    b.planning = true;
    this.o.world.planSigns(b.tile, job).then(p => { b.next = p; b.planning = false; }, e => {
      // (none, rather than asked for again and again)
      if (this.tiles.get(b.key) === b) console.warn(`signs ${b.key}`, e);
      b.next = { posts: [], names: [], gantries: [], cameras: [], poles: [] };
      b.planning = false;
    });
  }

  private job(b: Built, outlines: Float32Array | null): SignsJob {
    const [i, j] = b.key.split("_").map(Number) as [number, number];
    const x0 = i * TILE - 40, z0 = j * TILE - 40, x1 = x0 + TILE + 80, z1 = z0 + TILE + 80;
    const clear = this.foots.filter(f => f.x1 > x0 && f.x0 < x1 && f.z1 > z0 && f.z0 < z1).map(f => f.ring);
    return { data: b.data ?? {}, clear, outlines, borders: this.borders, mobile: this.o.mobile };
  }

  /** the overhead panels' and the name plates' lettering, one picture */
  private *letter(p: RoadsidePlan): Generator<void, Page, unknown> {
    const items: PageItem[] = [];
    const panels = p.gantries.map(g => {
      // (ahead on the left, the exit on the right: over the lanes it leaves from)
      const ps = [...g.panels].sort((a, c) => a[3] - c[3]);
      const span = 2 * (g.half + 2.2), n = ps.length;
      const pw = g.kind === 0 ? Math.min(6.2, (span - 1.2) / Math.max(1, n) - 0.3) : Math.min(6.2, Math.max(3.6, g.half * 0.9));
      return ps.map(panel => { items.push({ kind: "panel", panel, aspect: pw / PANEL_H }); return { panel, pw }; });
    });
    for (const nm of p.names) items.push({ kind: "plate", ar: nm.ar, en: nm.en, main: nm.main, aspect: PLATE_W / PLATE_H });
    return { ...(yield* drawPage(items)), panels };
  }

  /** a tile's signs built, a few posts a step */
  private build(b: Built, p: RoadsidePlan, page: Page, withOutlines: boolean): { kit: Kit; steps: Generator<void, void, unknown> } {
    const [i, j] = b.key.split("_").map(Number) as [number, number];
    const origin: [number, number] = [i * TILE, j * TILE];
    const solids: KitSolid[] = [];
    const k = new Kit(`roadside ${b.key}`, s => solids.push(s), 250, origin);
    return { kit: k, steps: this.building(b, p, page, withOutlines, k, solids, origin) };
  }

  private *building(b: Built, p: RoadsidePlan, page: Page, withOutlines: boolean, k: Kit, solids: KitSolid[], origin: [number, number]): Generator<void, void, unknown> {
    const panelsOf = page.panels;
    const quads = new Quads(origin);
    let item = 0;
    // -- the overhead signs
    for (const [gi, g] of p.gantries.entries()) {
      const off = g.half + 2.2, ps = panelsOf[gi]!;
      k.place(g.x, g.y, g.z, g.yaw, () => {
        if (g.kind === 0) {
          gantry(k, 2 * off, []);
          // (footings down to the verge, which may be lower than the road)
          k.lod(1);
          for (const s of [-1, 1]) k.box(s * off, -2, 0, 0.8, 2, 1.7, CONC);
          const n = ps.length, gap = 0.3;
          ps.forEach(({ panel, pw }, q) => {
            const x = n === 1 && panel[3] === 1 ? Math.max(0, g.half - pw / 2) : (q - (n - 1) / 2) * (pw + gap);
            this.board(k, quads, g, x, pw, page.rects[item++]!);
          });
        } else {
          // (a cantilever: one post on the right-hand verge, its arm out over the right-hand lanes)
          const { pw } = ps[0]!, xc = Math.max(-g.half + pw / 2, g.half - pw / 2 - 0.4), xa = xc - pw / 2 - 0.3;
          k.lod(0);
          k.cyl(off, -1.5, 0, 0.24, 10.1, STEEL, { seg: 10 });
          k.lod(1);
          k.box(off, -2, 0, 1.1, 2.4, 1.1, CONC);
          k.lod(0);
          for (const y of [6.9, 8.5]) k.beam(off, y, 0, xa, y, 0, 0.2, STEEL);
          k.lod(1);
          const m = Math.max(2, Math.round((off - xa) / 2));
          for (let q = 0; q < m; q++) {
            const xA = off - q * (off - xa) / m, xB = off - (q + 1) * (off - xa) / m;
            k.beam(xA, q % 2 ? 8.5 : 6.9, 0, xB, q % 2 ? 6.9 : 8.5, 0, 0.08, STEEL);
          }
          k.solid(off, 0, 0.6, 0.6, -1, 8.6);
          this.board(k, quads, g, xc, pw, page.rects[item++]!);
          for (let q = 1; q < ps.length; q++) item++;
        }
      });
      yield;
    }
    // -- the posts of road signs
    for (const s of p.posts) {
      k.place(s.x, s.y, s.z, s.yaw, () => {
        k.lod(s.signs.length > 1 || s.scale > 1.2 ? 1 : 2);
        if (s.signs[0] === "no-entry") noEntry(k);
        else signPost(k, s.signs as RoadSignId[], { scale: s.scale, clear: s.scale > 1.2 ? 2.4 : 2.1 });
        k.solid(0, 0, 0.12, 0.12, 0, 2.6);
      });
      yield;
    }
    // -- the street name plates (the plate out along +x, both sides lettered)
    for (const nm of p.names) {
      const r = page.rects[item++]!;
      k.place(nm.x, nm.y, nm.z, nm.yaw, () => {
        k.lod(2);
        k.cyl(0, 0, 0, 0.04, 2.95, GALV, { seg: 6 });
        k.box(PLATE_W / 2 + 0.06, 2.45, 0, PLATE_W + 0.04, PLATE_H + 0.04, 0.03, BOARD);
        for (const y of [2.52, 2.78]) k.box(0.05, y, 0, 0.1, 0.04, 0.07, STEEL);
      });
      quads.add(nm.x, nm.y, nm.z, nm.yaw, PLATE_W / 2 + 0.06, 2.45, 0.017, PLATE_W, PLATE_H, r);
      quads.add(nm.x, nm.y, nm.z, nm.yaw, PLATE_W / 2 + 0.06, 2.45, -0.017, PLATE_W, PLATE_H, r, true);
      yield;
    }
    // -- the speed cameras
    for (const c of p.cameras) k.place(c.x, c.y, c.z, c.yaw, () => { speedCamera(k); k.solid(0, 0, 0.6, 0.6, 0, 5.4); });
    yield;
    // -- the flagpoles, on the ground where they stand
    for (const f of p.poles) {
      const y = this.o.world.floorAt(f.x, f.z);
      k.place(f.x, y, f.z, 0, () => { flagpole(k, f.h); k.solid(0, 0, 0.4, 0.4, 0, f.h); });
      yield;
    }
    yield* k.finishing();
    // (in place of the one there was, all at once)
    if (b.kit) this.clear(b);
    b.outlined = withOutlines;
    b.kit = k;
    const g = k.group;
    this.group.add(g);
    if (page.texture) {
      b.text = quads.mesh(pageMaterial(page.texture), 0.3);
      if (b.text) { b.text.name = `roadside ${b.key} lettering`; g.attach(b.text); }
    }
    if (this.o.physics && solids.length) {
      const boxes = solids.filter(s => s.w > 0.02 && s.d > 0.02 && s.y1 - s.y0 > 0.02)
        .map(s => ({ size: { x: s.w, y: s.y1 - s.y0, z: s.d }, pos: { x: s.x, y: (s.y0 + s.y1) / 2, z: s.z }, yaw: s.yaw }));
      if (boxes.length) b.body = this.o.physics.addBoxes(boxes, { friction: 0.6 });
    }
    b.counts = { posts: p.posts.length, names: p.names.length, gantries: p.gantries.length, cameras: p.cameras.length, poles: p.poles.length, triangles: k.triangles + quads.count * 2 };
  }

  /** an overhead panel: its board on the truss's front, its lettered face (the frame: the sign's) */
  private board(k: Kit, quads: Quads, g: { x: number; y: number; z: number; yaw: number }, x: number, pw: number, r: [number, number, number, number]): void {
    const zf = 0.45 + 0.16;
    k.lod(0);
    k.box(x, PANEL_Y - 0.05, zf - 0.06, pw + 0.12, PANEL_H + 0.1, 0.1, BOARD);
    k.lod(1);
    for (const u of [-pw / 3, pw / 3]) k.box(x + u, PANEL_Y + 0.2, 0.25, 0.12, PANEL_H - 0.4, 0.3, STEEL);
    quads.add(g.x, g.y, g.z, g.yaw, x, PANEL_Y, zf + 0.002, pw, PANEL_H, r);
  }

  private clear(b: Built): void {
    if (b.kit) {
      const g = b.kit.group;
      this.group.remove(g);
      this.scrap(b.kit);
    }
    if (b.text) {
      const m = b.text.material as THREE.MeshStandardMaterial;
      m.map?.dispose();
      m.dispose();
    }
    if (b.body && this.o.physics) this.o.physics.remove(b.body as never);
    b.kit = null; b.text = null; b.body = null;
  }

  /** a kit's meshes and flags let go of */
  private scrap(k: Kit): void {
    const g = k.group;
    g.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    if (keepOnly(FLAG_SPOTS.list, s => s.owner !== g)) FLAG_SPOTS.version++;
  }

  /** a build under way given up */
  private unmake(b: Built): void {
    if (b.making) this.scrap(b.making.kit);
    b.making = null;
  }

  private drop(b: Built): void {
    this.unmake(b);
    this.clear(b);
    b.page?.texture?.dispose();
    b.page = null;
    this.count();
  }

  private count(): void {
    const s = this.stats;
    s.tiles = s.posts = s.names = s.gantries = s.cameras = s.poles = s.triangles = 0;
    for (const b of this.tiles.values()) {
      if (!b.kit) continue;
      s.tiles++;
      s.posts += b.counts.posts; s.names += b.counts.names; s.gantries += b.counts.gantries;
      s.cameras += b.counts.cameras; s.poles += b.counts.poles; s.triangles += b.counts.triangles;
    }
  }
}

/** drop what `keep` doesn't want, in place: whether any went */
function keepOnly<T>(list: T[], keep: (t: T) => boolean): boolean {
  let n = 0;
  for (const t of list) if (keep(t)) list[n++] = t;
  const gone = n !== list.length;
  list.length = n;
  return gone;
}

/** No entry: the red disc with its white bar, on a post (facing +z) */
function noEntry(k: Kit): void {
  k.cyl(0, 0, 0, 0.038, 2.9, GALV, { seg: 6 });
  k.cyl(0, 2.45, 0.05, 0.38, 0.02, "#c8102e", { axis: "z", seg: 20, night: 0.12 });
  k.box(0, 2.38, 0.072, 0.5, 0.14, 0.006, "#f6f6f2", { night: 0.12 });
  k.cyl(0, 2.45, 0.03, 0.39, 0.02, "#9ea5a9", { axis: "z", seg: 20 });
}
