/**
 * Real-size Kuwait's road signs and flagpoles, drawn tile by tile round you (plan.ts places them; this
 * builds them): the overhead signs before the motorways' exits, the speed limits, the give way, stop,
 * roundabout and no entry signs, the street name plates on the town's corners, the speed cameras, and
 * the flagpoles by the civic buildings, on the big roundabouts, along the Gulf Road and at the borders.
 *
 * Each near tile (the world's life tiles, within `range`) gets one picture of its lettering (lettering.ts)
 * and one material (signMaterial.ts), its signs and cameras (signParts.ts) joined into one mesh a 250 m
 * patch (two: the overhead signs and the cameras stay in sight from further off), its flagpoles in a Kit
 * with their flags written down for the flag layer, and one static body of boxes for the gantries' legs and
 * the posts (a car hits them). A patch you come up to is swapped for one with the plates' folded rims, the
 * clamps and bolts behind them, the gantries' walkways and lamps, joined as you near it and freed as you
 * leave: none of it's a pixel across from where it changes. A tile's plan is made
 * in a worker, its lettering drawn and its posts built a few a frame, one tile at a time; a tile gone
 * out of reach is let go of, the flags, the body and the picture with it. A tile whose buildings'
 * outlines come in after it was built is built again once, so nothing stands in a building.
 */
import * as THREE from "three";
import { FLAG_SPOTS } from "../../env/flagSpots";
import { Kit, type KitSolid } from "../../kit/Kit";
import { flagpole } from "../../kit/lib/props";
import type { PhysicsWorld } from "../../../engine/physics/PhysicsWorld";
import { TILE } from "../geo";
import { footprint, type Site } from "../sites";
import type { RealTile } from "../types";
import { loadRoadsideTile, type Panel, type RoadsideIndex, type RoadsideTile } from "./data";
import type { P2, RoadsidePlan } from "./plan";
import { runSigns, type SignsJob } from "../streetsBuilder";
import { beamsIn } from "../../traffic/vehicleRig";
import { SPEED_CAMERAS } from "./cameras";
import { drawPage, lettersReady, type PageItem } from "./lettering";
import { HEAD, signMaterial } from "./signMaterial";
import { join, joining, type BatchArrays, type Part, type Stamp } from "./signMesh";
import { cameraPart, cantileverPart, gantryPart, NAME, namePart, NOTE, PANEL, postPart } from "./signParts";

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

/** a thing of a patch: plain, and (made when it's first wanted) close */
interface Placed extends Omit<Stamp, "part"> { plain: Part; near: Part | null; close: () => Part }

/** a patch's things, joined: plain, and close while you're by them */
interface Patch {
  things: Placed[];
  x: number; z: number; /** from its middle to its furthest thing */ r: number;
  /** close within this, and seen as far as that, m */
  near: number; far: number;
  plain: THREE.Mesh; close: THREE.Mesh | null;
  /** the close one, being joined */
  joining: Generator<void, BatchArrays | null, unknown> | null;
}

interface Built {
  key: string;
  tile: RealTile;
  data: RoadsideTile | null;
  loading: boolean;
  /** its signs (null: not built yet), and the flagpoles */
  signs: THREE.Group | null;
  patches: Patch[];
  material: THREE.MeshStandardMaterial | null;
  kit: Kit | null;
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
  making: { kit: Kit; made: THREE.Mesh[]; steps: Generator<void, void, unknown> } | null;
  counts: { posts: number; names: number; gantries: number; cameras: number; poles: number; triangles: number };
}

type Rect = readonly [number, number, number, number];
interface Page { texture: THREE.Texture | null; /** each gantry's panels' places in the picture and widths, m; each name's; the note's */ panels: { panel: Panel; pw: number; rect: Rect }[][]; names: Rect[]; note: Rect | null }

/** a patch's side, m */
const PATCH = 250;
/** the corner of the patch that things are in, which their mesh is measured from */
const corner = (things: readonly { x: number; z: number }[]): [number, number] => [Math.floor(things[0]!.x / PATCH) * PATCH, Math.floor(things[0]!.z / PATCH) * PATCH];
/** how near a patch's things are shown close (the small ones; the overhead signs), and how far the small ones are seen at all, m */
const SHOWN = { desktop: { near: 75, tall: 150, far: 480 }, phone: { near: 42, tall: 90, far: 320 } };

/** the kinds of post made so far, close and plain (the same few dozen all over the country) */
const PARTS = new Map<string, Part>();
function part(key: string, near: boolean, make: (near: boolean) => Part): Part {
  const k = `${key}|${near ? 1 : 0}`;
  let p = PARTS.get(k);
  if (!p) PARTS.set(k, p = make(near));
  return p;
}

export class RealRoadside {
  readonly group = new THREE.Group();
  readonly stats = { tiles: 0, posts: 0, names: 0, gantries: 0, cameras: 0, poles: 0, triangles: 0, planMs: 0, planMaxMs: 0, letterMs: 0, letterMaxMs: 0, buildMs: 0, buildMaxMs: 0, closeMs: 0, closeMaxMs: 0 };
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
        b = { key: t.key, tile: t.tile, data: null, loading: false, signs: null, patches: [], material: null, kit: null, body: null, outlined: false, next: null, nextOutlined: false, planning: false, page: null, lettering: null, making: null, counts: { posts: 0, names: 0, gantries: 0, cameras: 0, poles: 0, triangles: 0 } };
        this.tiles.set(t.key, b);
      }
      if (!b.data && !b.loading) {
        b.loading = true;
        const bb = b;
        void loadRoadsideTile(this.o.index, t.i, t.j).then(d => { bb.data = d; bb.loading = false; });
      }
      const want = t.ready && b.data && !b.planning && (!b.signs || (!b.outlined && outlined.has(t.key)));
      if (want && t.dist < todoDist) { todo = b; todoDist = t.dist; }
    }
    for (const b of [...this.tiles.values()]) if (!seen.has(b.key)) { this.drop(b); this.tiles.delete(b.key); }
    if (todo && this.enabled && lettersReady()) {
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
        const end = t0 + 1.2;
        let done = false;
        while (!done && performance.now() < end) done = !!todo.making.steps.next().done;
        if (done) { todo.making = null; todo.next = null; todo.page = null; }
        st.buildMs = performance.now() - t0;
        st.buildMaxMs = Math.max(st.buildMaxMs * 0.99, st.buildMs);
      }
      this.count();
    }
    for (const b of this.tiles.values()) b.kit?.update(eye);
    this.detail(eye);
    this.headlamps();
  }

  /** each patch close or plain, seen or not, by how near its nearest thing is (one patch joined a frame at most) */
  private detail(eye: THREE.Vector3): void {
    let one = true;
    for (const b of this.tiles.values()) for (const p of b.patches) {
      const out = Math.hypot(p.x - eye.x, p.z - eye.z) - p.r;
      let d = out;
      if (out < p.near) { d = Infinity; for (const t of p.things) d = Math.min(d, (t.x - eye.x) ** 2 + (t.y + 3 - eye.y) ** 2 + (t.z - eye.z) ** 2); d = Math.sqrt(d); }
      if (d < p.near && !p.close && one) {
        // (its shapes first, a few a frame where they're new, then the joining, a few of its things a frame)
        one = false;
        const t0 = performance.now(), end = t0 + 0.7;
        if (!p.joining) {
          let made = true;
          for (const t of p.things) if (!t.near) { if (performance.now() > end) { made = false; break; } t.near = t.close(); }
          if (made) p.joining = joining(p.things.map(t => ({ ...t, part: t.near! })), corner(p.things));
        } else while (performance.now() < end) {
          const r = p.joining.next();
          if (!r.done) continue;
          p.joining = null;
          p.close = this.mesh(r.value, corner(p.things), b, b.material!, p.plain);
          break;
        }
        this.stats.closeMs = performance.now() - t0;
        this.stats.closeMaxMs = Math.max(this.stats.closeMaxMs, this.stats.closeMs);
        if (p.close) b.signs!.add(p.close);
      } else if (d > p.near * 1.6) {
        p.joining = null;
        if (p.close) { b.signs!.remove(p.close); p.close.geometry.dispose(); p.close = null; }
      }
      const close = !!p.close && d < p.near * 1.15;
      if (p.close) p.close.visible = close;
      p.plain.visible = !close && out < p.far;
    }
  }

  /** where your car's headlamps are, for the signs to send their light back */
  private headlamps(): void {
    const beams = beamsIn(this.o.scene), l = beams[0]!.light, k = Math.min(2.2, l.intensity / 130);
    HEAD.at.value.set(l.position.x, l.position.y, l.position.z, k);
    if (k > 0) HEAD.way.value.set(l.target.position.x - l.position.x, 0, l.target.position.z - l.position.z).normalize();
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
      const all = [...g.panels].sort((a, c) => a[3] - c[3]), ps = g.kind === 0 ? all : all.slice(-1);
      const span = 2 * (g.half + 2.2), n = ps.length;
      const pw = g.kind === 0 ? Math.min(PANEL.most, (span - 1.2) / Math.max(1, n) - PANEL.gap) : Math.min(PANEL.most, Math.max(3.6, g.half * 0.9));
      return ps.map(panel => ({ panel, pw, item: items.push({ kind: "panel", panel, aspect: pw / PANEL.h }) - 1 }));
    });
    const names = p.names.map(nm => items.push({ kind: "plate", ar: nm.ar, en: nm.en, aspect: NAME.w / NAME.h }) - 1);
    const note = p.posts.some(s => s.note) ? items.push({ kind: "note", aspect: NOTE.w / NOTE.h }) - 1 : -1;
    const { texture, rects } = yield* drawPage(items, this.o.mobile);
    return { texture, panels: panels.map(ps => ps.map(q => ({ panel: q.panel, pw: q.pw, rect: rects[q.item]! }))), names: names.map(i => rects[i]!), note: rects[note] ?? null };
  }

  /** a tile's signs built, a few posts a step */
  private build(b: Built, p: RoadsidePlan, page: Page, withOutlines: boolean): NonNullable<Built["making"]> {
    const [i, j] = b.key.split("_").map(Number) as [number, number];
    const solids: KitSolid[] = [], made: THREE.Mesh[] = [];
    const k = new Kit(`roadside ${b.key}`, s => solids.push(s), PATCH, [i * TILE, j * TILE]);
    return { kit: k, made, steps: this.building(b, p, page, withOutlines, k, solids, made) };
  }

  private *building(b: Built, p: RoadsidePlan, page: Page, withOutlines: boolean, k: Kit, solids: KitSolid[], made: THREE.Mesh[]): Generator<void, void, unknown> {
    const lots = new Map<string, { tall: boolean; things: Placed[] }>();
    const put = (tall: boolean, x: number, y: number, z: number, yaw: number, make: { key: string; part: (near: boolean) => Part } | ((near: boolean) => Part), rects?: Rect[]) => {
      const key = `${Math.floor(x / PATCH)}_${Math.floor(z / PATCH)}_${tall}`, lot = lots.get(key) ?? lots.set(key, { tall, things: [] }).get(key)!;
      const of = typeof make === "function" ? make : (near: boolean) => part(make.key, near, make.part);
      lot.things.push({ x, y, z, yaw, seed: ((Math.round(x * 10) * 73856093) ^ (Math.round(z * 10) * 19349663)) >>> 5 & 255, plain: of(false), near: null, close: () => of(true), ...(rects ? { rects } : {}) });
    };
    // -- the overhead signs
    for (const [gi, g] of p.gantries.entries()) {
      const off = g.half + 2.2, ps = page.panels[gi]!, rects = ps.map(q => q.rect), n = ps.length;
      // (green on a motorway, but for a way off it that's only to a street)
      const green = (q: Panel) => g.motorway && (q[3] === 0 || !!q[2]);
      if (g.kind === 0) {
        const xs = ps.map(({ panel, pw }, q) => ({ x: n === 1 && panel[3] === 1 ? Math.max(0, g.half - pw / 2) : (q - (n - 1) / 2) * (pw + PANEL.gap), w: pw, green: green(panel) }));
        put(true, g.x, g.y, g.z, g.yaw, near => gantryPart(off, xs, near), rects);
        k.place(g.x, g.y, g.z, g.yaw, () => { for (const s of [-1, 1]) k.solid(s * off, 0, 0.8, 2.7, -1, 8.2); });
      } else {
        // (one post on the right-hand verge, its arms out over the right-hand lanes)
        const { pw, panel } = ps[0]!, xc = Math.max(-g.half + pw / 2, g.half - pw / 2 - 0.4);
        put(true, g.x, g.y, g.z, g.yaw, near => cantileverPart(off, xc, pw, green(panel), near), rects);
        k.place(g.x, g.y, g.z, g.yaw, () => k.solid(off, 0, 0.9, 0.9, -1, 8.8));
      }
      yield;
    }
    // -- the posts of road signs
    for (const s of p.posts) {
      const clear = s.scale > 1.2 ? 2.3 : 2.1, note = !!s.note && !!page.note;
      put(false, s.x, s.y, s.z, s.yaw, { key: `${s.signs.join()}|${s.scale}|${note}`, part: near => postPart(s.signs, s.scale, clear, near, note) }, note ? [page.note!] : undefined);
      k.place(s.x, s.y, s.z, s.yaw, () => k.solid(0, 0, 0.12, 0.12, 0, 2.6));
      yield;
    }
    // -- the street name plates (the plate out along +x, both sides lettered)
    for (const [i, nm] of p.names.entries()) {
      put(false, nm.x, nm.y, nm.z, nm.yaw, { key: "name", part: namePart }, [page.names[i]!]);
      yield;
    }
    // -- the speed cameras
    for (const c of p.cameras) {
      put(true, c.x, c.y, c.z, c.yaw, { key: c.kind, part: near => cameraPart(c.kind, near) });
      k.place(c.x, c.y, c.z, c.yaw, () => k.solid(0, 0, 0.5, 0.5, 0, c.kind === "pole" ? 4.9 : 3.4));
    }
    yield;
    // -- joined, a patch at a time
    const material = signMaterial(page.texture, this.o.mobile), patches: Patch[] = [], shown = this.o.mobile ? SHOWN.phone : SHOWN.desktop;
    let triangles = 0;
    for (const { tall, things } of lots.values()) {
      const at = corner(things), plain = this.mesh(join(things.map(t => ({ ...t, part: t.plain })), at), at, b, material);
      if (!plain) continue;
      made.push(plain);
      triangles += plain.geometry.index!.count / 3;
      let x = 0, z = 0;
      for (const t of things) { x += t.x / things.length; z += t.z / things.length; }
      patches.push({ things, x, z, r: Math.max(...things.map(t => Math.hypot(t.x - x, t.z - z))) + (tall ? 12 : 1), near: tall ? shown.tall : shown.near, far: tall ? Infinity : shown.far, plain, close: null, joining: null });
      yield;
    }
    // -- the flagpoles, on the ground where they stand
    for (const f of p.poles) {
      const y = this.o.world.floorAt(f.x, f.z);
      k.place(f.x, y, f.z, 0, () => { flagpole(k, f.h); k.solid(0, 0, 0.4, 0.4, 0, f.h); });
      yield;
    }
    yield* k.finishing();
    // (in place of the one there was, all at once)
    this.clear(b);
    b.outlined = withOutlines;
    b.kit = k;
    this.group.add(k.group);
    b.signs = new THREE.Group();
    b.signs.name = `roadside ${b.key} signs`;
    b.patches = patches;
    b.material = material;
    for (const m of made) b.signs.add(m);
    this.group.add(b.signs);
    SPEED_CAMERAS.set(b.key, p.cameras);
    if (this.o.physics && solids.length) {
      const boxes = solids.filter(s => s.w > 0.02 && s.d > 0.02 && s.y1 - s.y0 > 0.02)
        .map(s => ({ size: { x: s.w, y: s.y1 - s.y0, z: s.d }, pos: { x: s.x, y: (s.y0 + s.y1) / 2, z: s.z }, yaw: s.yaw }));
      if (boxes.length) b.body = this.o.physics.addBoxes(boxes, { friction: 0.6 });
    }
    b.counts = { posts: p.posts.length, names: p.names.length, gantries: p.gantries.length, cameras: p.cameras.length, poles: p.poles.length, triangles: k.triangles + triangles };
  }

  /** joined things as a mesh of a tile's (`like`: as big as this one) */
  private mesh(a: BatchArrays | null, [ox, oz]: readonly [number, number], b: Built, material: THREE.Material, like?: THREE.Mesh): THREE.Mesh | null {
    if (!a) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(a.pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(a.nor, 4, true));
    g.setAttribute("color", new THREE.BufferAttribute(a.col, 4, true));
    g.setAttribute("uv", new THREE.BufferAttribute(a.uv, 2, true));
    g.setAttribute("aSg", new THREE.BufferAttribute(a.sg, 4, true));
    g.setIndex(new THREE.BufferAttribute(a.idx, 1));
    if (like) { g.boundingSphere = like.geometry.boundingSphere!.clone(); g.boundingSphere.radius += 0.5; } else g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.name = `roadside ${b.key} signs`;
    m.position.set(ox, 0, oz);
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  private clear(b: Built): void {
    if (b.kit) {
      const g = b.kit.group;
      this.group.remove(g);
      this.scrap(b.kit);
    }
    if (b.signs) {
      this.group.remove(b.signs);
      for (const m of b.signs.children) (m as THREE.Mesh).geometry.dispose();
      (b.material!.userData.page as THREE.Texture | null)?.dispose();
      b.material!.dispose();
      SPEED_CAMERAS.set(b.key, null);
    }
    if (b.body && this.o.physics) this.o.physics.remove(b.body as never);
    b.kit = null; b.signs = null; b.material = null; b.patches = []; b.body = null;
  }

  /** a kit's meshes and flags let go of */
  private scrap(k: Kit): void {
    const g = k.group;
    g.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    if (keepOnly(FLAG_SPOTS.list, s => s.owner !== g)) FLAG_SPOTS.version++;
  }

  /** a build under way given up */
  private unmake(b: Built): void {
    if (b.making) { this.scrap(b.making.kit); for (const m of b.making.made) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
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
      if (!b.signs) continue;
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
