import * as THREE from "three";
import { rng } from "../kit/Kit";
import { sendFirst } from "../traffic/upload";
import { lit } from "../env/shared";
import type { Hangout } from "../kuwait/metro/hangouts";
import { activityWeight, type Activity } from "./rhythm";
import { chairShape, dallahShape, grassShape, rugShape, rugTexture, tableShape } from "./shapes";

/**
 * The city's social pockets: the café terraces of the old souq and the Marina, families picnicking
 * on the grass along the Gulf Road and in Al Shaheed Park after sunset, groups standing talking on
 * the Corniche with a tea in hand. Each pocket is a named place with a plan (so many café tables
 * here, so many picnics there, in this part of it); when the player first comes near, the plan is
 * laid out on whatever open ground there is (off the roads, clear of walls and stalls), the
 * furniture is set out (tables, plastic chairs, rugs, a dallah; drawn instanced, near the camera
 * only) and its seats and standing spots are handed to the crowd's director as `Hangout`s with
 * their hours (`does`), so who's there follows the time of day. A picnic is set out for the evening
 * and packed away by day, each only while nobody's looking and nobody's on it.
 */

export type P2 = [number, number];

/** what the pockets ask of the world */
export interface PocketWorld {
  /** room to stand at a point (not in a wall, not in the sea) */
  clear(x: number, z: number): boolean;
  /** on (or within `r` of) a road? */
  onRoad(x: number, z: number, r: number): boolean;
  /** the top of the open ground at a point */
  floor(x: number, z: number): number;
  /** someone else's place there already (a stall's counter, a bus stop) */
  busy?(x: number, z: number, r: number): boolean;
}

/** where the people at the pockets come from: the crowd's director */
export interface PocketLife {
  add(roads: [], hangouts: Hangout[]): void;
  taken(h: Hangout): number;
}

/** One part of a pocket's plan: `n` of a kind of group, in a box of the pocket's own ground (x0, x1, z0, z1: its +z its front). */
export interface Spec {
  kind: "cafe" | "picnic" | "chat" | "stroll";
  n: number;
  box: [number, number, number, number];
  does: Activity;
  /** the share of cups that are tea (the rest coffee); none: no cups */
  tea?: number;
  /** a patch of grass laid under each picnic (where the ground has none of its own) */
  grass?: boolean;
  /** how many the stroll or the talk holds */
  room?: number;
}

export interface PocketDef {
  name: string;
  x: number;
  z: number;
  yaw: number;
  specs: Spec[];
  seed: number;
  /** a stand-in (registered by the life layer itself, to be replaced if the place's builder registers it) */
  stand?: boolean;
}

/** a piece of furniture: what it is, where (world), its turn and size */
export interface Item { what: Furniture; x: number; z: number; yaw: number; s: number }
type Furniture = "table" | "chair" | "rug" | "dallah" | "grass";
const FURNITURE: Furniture[] = ["grass", "rug", "table", "chair", "dallah"];

/** a group laid out: its furniture and its seats (each facing `heading`) */
export interface Layout { items: Item[]; seats: { x: number; z: number; heading: number }[] }

/** a café table and its `n` chairs (2 … 4), round (x, z), turned `yaw` */
export function cafeLayout(x: number, z: number, yaw: number, n: number): Layout {
  const items: Item[] = [{ what: "table", x, z, yaw, s: 1 }], seats: Layout["seats"] = [];
  for (let i = 0; i < n; i++) {
    const a = yaw + (n === 2 ? i * Math.PI : i * Math.PI * 2 / n), cx = x + Math.sin(a) * 0.74, cz = z + Math.cos(a) * 0.74;
    const heading = Math.atan2(x - cx, z - cz);
    items.push({ what: "chair", x: cx, z: cz, yaw: heading, s: 1 });
    seats.push({ x: cx, z: cz, heading });
  }
  return { items, seats };
}

/** chairs round a picnic rug, in the rug's own frame */
const RUG_SEATS: P2[] = [[-1.75, 0.1], [1.75, -0.1], [0.2, 1.4], [-0.3, -1.4], [1.3, 1.25]];

/** a family's picnic: a rug, `n` plastic chairs round it (3 … 5) facing in, the dallah, and (`grass`) a patch of grass under it all */
export function picnicLayout(x: number, z: number, yaw: number, n: number, grass: boolean): Layout {
  const c = Math.cos(yaw), s = Math.sin(yaw), w = (lx: number, lz: number): P2 => [x + lx * c + lz * s, z - lx * s + lz * c];
  const items: Item[] = [], seats: Layout["seats"] = [];
  if (grass) items.push({ what: "grass", x, z, yaw, s: 4.4 });
  items.push({ what: "rug", x, z, yaw, s: 1 });
  const [dx, dz] = w(0.3, 0.2);
  items.push({ what: "dallah", x: dx, z: dz, yaw: yaw + 1, s: 1 });
  for (let i = 0; i < Math.min(n, RUG_SEATS.length); i++) {
    const [cx, cz] = w(...RUG_SEATS[i]!), heading = Math.atan2(x - cx, z - cz);
    items.push({ what: "chair", x: cx, z: cz, yaw: heading, s: 1 });
    seats.push({ x: cx, z: cz, heading });
  }
  return { items, seats };
}

/** the points of a layout that must be open ground (every piece, a rug's corners, and room beside each chair to get to it) */
export function footprint(l: Layout): P2[] {
  const out: P2[] = [];
  for (const it of l.items) {
    if (it.what === "grass" || it.what === "dallah") continue;
    out.push([it.x, it.z]);
    if (it.what === "rug") for (const [u, v] of [[-1.3, -0.95], [1.3, -0.95], [1.3, 0.95], [-1.3, 0.95]] as const) out.push([it.x + u * Math.cos(it.yaw) + v * Math.sin(it.yaw), it.z - u * Math.sin(it.yaw) + v * Math.cos(it.yaw)]);
  }
  return out;
}

/** Does a layout fit at its place: all of it open ground, off the roads (by `margin`), with a way up to each chair from one side or the other? */
export function fits(l: Layout, w: PocketWorld, margin = 0.8): boolean {
  for (const [x, z] of footprint(l)) if (w.onRoad(x, z, margin) || !w.clear(x, z) || w.busy?.(x, z, 1.2)) return false;
  return l.seats.every(s => [0.62, -0.62].some(d => {
    const x = s.x + Math.cos(s.heading) * d, z = s.z - Math.sin(s.heading) * d;
    return !w.onRoad(x, z, 0.3) && w.clear(x, z);
  }));
}

interface Group {
  kind: Spec["kind"];
  does: Activity;
  x: number;
  z: number;
  items: (Item & { y: number })[];
  hangouts: Hangout[];
  /** set out now (a picnic packed away isn't) */
  up: boolean;
}

interface Pocket {
  def: PocketDef;
  resolved: boolean;
  dead: boolean;
  groups: Group[];
}

/** draw the furniture within this of the camera, m (phones nearer) */
const DRAW = 110, DRAW_PHONE = 70;
/** lay a pocket out when the player first comes this near, m */
const RESOLVE = 260;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4(), _sphere = new THREE.Sphere(), _eye = new THREE.Vector3();

let groupIds = 1 << 20;

export class Pockets {
  readonly group = new THREE.Group();
  private readonly pockets: Pocket[] = [];
  private readonly meshes = new Map<Furniture, THREE.InstancedMesh>();
  private readonly draw: number;
  /** what was drawn last frame */
  readonly stats = { pockets: 0, groups: 0, drawn: 0, calls: 0 };

  constructor(scene: THREE.Scene, private readonly world: PocketWorld, private readonly life: PocketLife, mobile = false) {
    this.group.name = "pockets";
    this.draw = mobile ? DRAW_PHONE : DRAW;
    const max = mobile ? 160 : 320;
    const shapes: Record<Furniture, () => THREE.BufferGeometry> = { table: tableShape, chair: chairShape, rug: rugShape, dallah: dallahShape, grass: grassShape };
    for (const f of FURNITURE) {
      const mat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: f === "dallah" ? 0.35 : 0.85, metalness: f === "dallah" ? 0.55 : 0, map: f === "rug" ? rugTexture() : null }));
      if (f === "grass" || f === "rug") { mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -2; }
      const m = new THREE.InstancedMesh(shapes[f](), mat, f === "chair" ? max : Math.ceil(max / 3));
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = f === "chair" || f === "table";
      m.receiveShadow = true;
      m.count = 0;
      m.name = `pocket ${f}`;
      this.meshes.set(f, m);
      this.group.add(m);
    }
    scene.add(this.group);
  }

  /** Plan a pocket (laid out when the player first comes near). */
  add(def: PocketDef): void {
    this.pockets.push({ def, resolved: false, dead: false, groups: [] });
  }

  /** The place's builder has registered it: its stand-ins go (whoever's there leaves as they would). */
  replace(name: string): void {
    for (const p of this.pockets) if (p.def.name === name && p.def.stand && !p.dead) {
      p.dead = true;
      for (const g of p.groups) for (const h of g.hangouts) h.shut = true;
    }
  }

  /** every pocket planned: name, laid out yet, groups (for tests and the readout) */
  list(): { name: string; resolved: boolean; groups: number; x: number; z: number }[] {
    return this.pockets.map(p => ({ name: p.def.name, resolved: p.resolved, groups: p.groups.length, x: p.def.x, z: p.def.z }));
  }

  /** Lay out the pocket `p` now: each part of its plan wherever it fits. */
  resolve(p: Pocket): void {
    p.resolved = true;
    const d = p.def, rnd = rng(d.seed), c = Math.cos(d.yaw), s = Math.sin(d.yaw);
    const taken: { x: number; z: number; r: number }[] = [];
    const free = (x: number, z: number, r: number) => taken.every(t => Math.hypot(t.x - x, t.z - z) > t.r + r);
    const all: Hangout[] = [];
    for (const spec of d.specs) {
      const [x0, x1, z0, z1] = spec.box;
      for (let i = 0; i < spec.n; i++) {
        for (let tries = 0; tries < 10; tries++) {
          const lx = x0 + rnd() * (x1 - x0), lz = z0 + rnd() * (z1 - z0), x = d.x + lx * c + lz * s, z = d.z - lx * s + lz * c;
          const r = spec.kind === "picnic" ? 2.6 : spec.kind === "cafe" ? 1.3 : spec.kind === "chat" ? 1.4 : 3;
          if (!free(x, z, r)) continue;
          const g = this.lay(spec, x, z, d.yaw, rnd);
          if (!g) continue;
          taken.push({ x, z, r });
          p.groups.push(g);
          all.push(...g.hangouts);
          break;
        }
      }
    }
    if (all.length) this.life.add([], all);
  }

  /** One group of a pocket's plan at (x, z), if it fits there. */
  private lay(spec: Spec, x: number, z: number, yaw: number, rnd: () => number): Group | null {
    const w = this.world, cup = (): Hangout["cup"] => spec.tea === undefined ? undefined : rnd() < spec.tea ? "tea" : "coffee";
    const id = groupIds++, y = w.floor(x, z);
    const base = { kind: spec.kind, does: spec.does, x, z, up: true };
    if (spec.kind === "chat" || spec.kind === "stroll") {
      if (w.onRoad(x, z, spec.kind === "stroll" ? 2 : 1) || !w.clear(x, z) || w.busy?.(x, z, 2)) return null;
      const h: Hangout = spec.kind === "chat"
        ? { kind: "chat", x, y, z, heading: rnd() * 6.28, r: 1 + rnd() * 0.15, room: spec.room ?? 3, cup: cup(), does: spec.does, group: id }
        : { kind: "stroll", x, y, z, heading: yaw, r: Math.min(spec.box[1] - spec.box[0], spec.box[3] - spec.box[2]) / 2, room: spec.room ?? 4, does: spec.does };
      return { ...base, items: [], hangouts: [h] };
    }
    const l = spec.kind === "cafe"
      ? cafeLayout(x, z, rnd() * Math.PI, 2 + Math.floor(rnd() * 3))
      : picnicLayout(x, z, yaw + (rnd() - 0.5) * 0.8, 3 + Math.floor(rnd() * 3), !!spec.grass);
    if (!fits(l, w)) return null;
    const hangouts: Hangout[] = l.seats.map(st => ({
      kind: "sit", x: st.x, y: w.floor(st.x, st.z), z: st.z, heading: st.heading, r: 0.6, room: 1, seat: [st.x, st.z] as P2, cup: cup(), does: spec.does, group: id,
    }));
    // (a picnic's children and whoever's standing about: a word by the rug)
    if (spec.kind === "picnic") {
      const a = yaw + Math.PI / 2, sx = x + Math.sin(a) * 2.6, sz = z + Math.cos(a) * 2.6;
      if (!w.onRoad(sx, sz, 0.8) && w.clear(sx, sz)) hangouts.push({ kind: "chat", x: sx, y: w.floor(sx, sz), z: sz, heading: 0, r: 0.9, room: 2, does: spec.does, group: id });
    }
    return { ...base, items: l.items.map(it => ({ ...it, y: w.floor(it.x, it.z) })), hangouts };
  }

  /** Each frame: lay out the pockets coming near, set out or pack away the picnics, and draw the furniture near the camera. */
  update(camera: THREE.Camera, focus: THREE.Vector3, hour: number, heat = 1): void {
    camera.getWorldPosition(_eye);
    _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pv);
    // (one a frame: a pocket's layout asks the world a few hundred questions)
    let best: Pocket | null = null, bd = RESOLVE * RESOLVE;
    for (const p of this.pockets) {
      if (p.resolved || p.dead) continue;
      const d = (p.def.x - focus.x) ** 2 + (p.def.z - focus.z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    if (best) this.resolve(best);
    const picnic = activityWeight("picnic", hour, heat) > 0.05;
    const counts = new Map<Furniture, number>();
    for (const f of FURNITURE) counts.set(f, 0);
    let groups = 0, drawn = 0, pockets = 0;
    const D2 = this.draw * this.draw;
    for (const p of this.pockets) {
      if (!p.resolved || p.dead) continue;
      const pd = (p.def.x - _eye.x) ** 2 + (p.def.z - _eye.z) ** 2;
      if (pd > (this.draw + 120) ** 2) {
        // (far off: nothing's drawn, and the picnics are set out or packed away unseen)
        for (const g of p.groups) if (g.kind === "picnic" && g.up !== picnic && g.hangouts.every(h => this.life.taken(h) === 0)) {
          g.up = picnic;
          for (const h of g.hangouts) h.shut = !picnic;
        }
        continue;
      }
      pockets++;
      for (const g of p.groups) {
        groups++;
        const dx = g.x - _eye.x, dz = g.z - _eye.z, d2 = dx * dx + dz * dz;
        _sphere.center.set(g.x, g.items[0]?.y ?? 0, g.z);
        _sphere.radius = 3;
        const inView = d2 < D2 && _frustum.intersectsSphere(_sphere);
        if (g.kind === "picnic" && g.up !== picnic) {
          // set out or packed away: only unseen, and with nobody on it
          const unseen = !inView && d2 > 30 * 30 || d2 > 70 * 70;
          if (unseen && g.hangouts.every(h => this.life.taken(h) === 0)) {
            g.up = picnic;
            for (const h of g.hangouts) h.shut = !picnic;
          }
        }
        if (!g.up || !inView) continue;
        drawn++;
        for (const it of g.items) {
          const m = this.meshes.get(it.what)!, n = counts.get(it.what)!;
          if (n >= m.instanceMatrix.count) continue;
          _m.compose(_p.set(it.x, it.y, it.z), _q.setFromAxisAngle(_up, it.yaw), _s.set(it.s, it.what === "grass" ? 1 : it.s, it.s));
          m.setMatrixAt(n, _m);
          counts.set(it.what, n + 1);
        }
      }
    }
    let calls = 0;
    for (const [f, m] of this.meshes) {
      m.count = counts.get(f)!;
      m.visible = m.count > 0;
      if (m.visible) { sendFirst(m.instanceMatrix, m.count); calls++; }
    }
    Object.assign(this.stats, { pockets, groups, drawn, calls });
  }
}
