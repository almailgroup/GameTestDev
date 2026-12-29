/**
 * Real-size Kuwait's buildings, opened as you come up to them: a few buildings by the player are built for
 * real (their outside walls with real holes, the rooms behind them, doors that open), storey by storey as
 * you climb, and let go again as you leave. The worker does the building (build.ts); this thread takes a
 * storey's meshes and solids in a step at a time within a budget, and once all of what's wanted first is
 * here swaps the tile's own drawing of the building for it, drawing and physics together, in one frame.
 *
 * For the people (or anything else) that would walk in: `doorsNear` (every door you can go in by, of the
 * buildings opened or not), `openDoor`, `spotsNear` (counters, tables, seats, places in a prayer row) and
 * `roomAt`. See docs/interiors.md.
 */
import * as THREE from "three";
import type { OpenResult } from "../blocksBuilder";
import { KINDS, type BuildingKind } from "../blocks/decode";
import { DOOR, GATE_PAIR, HOME } from "../blocks/draw";
import { facadeMaterial } from "../blocks/material";
import { geometryOf } from "../blocks/mesh";
import { DOOR_NAMES } from "../blocks/specs";
import { SHOP_TYPES } from "../blocks/signs";
import { TILE } from "../geo";
import type { BuiltDoor, BuiltRoom, BuiltShell, BuiltSpot, BuiltStorey, LeafKind } from "./build";
import { Doors, type CarBy, type Door, type DoorPhysics } from "./doors";
import { materialSamples, storeyMeshes, type StoreyMeshes } from "./finish";
import { Lift } from "./lift";
import { PARADE } from "./layout";
import { roomMaterial } from "./material";

type V3 = { x: number; y: number; z: number };

/** what this needs of the streamed world (RealWorld) */
export interface InteriorsWorld {
  homeTiles(): Iterable<{ i: number; j: number; dist: number; homes: Float32Array; doors: Float32Array }>;
  buildOpen(i: number, j: number, index: number, o: { shell: boolean; storeys: number[]; lite: boolean; focus: number }): Promise<OpenResult | null>;
  setOpen(i: number, j: number, row: number, on: boolean): boolean;
}
/** and of the physics (PhysicsWorld) */
export interface InteriorsPhysics extends DoorPhysics {
  addBoxes(boxes: { size: V3; pos: V3; yaw: number }[], o?: { friction?: number; layer?: number; motion?: "static" | "kinematic" | "dynamic" }): unknown;
  addMesh(tris: ArrayLike<number>, o?: { friction?: number; quick?: boolean }): unknown;
  moveKinematic?(body: never, pos: V3, rot: { x: number; y: number; z: number; w: number }, dt: number): void;
  teleport?(body: never, pos: V3): void;
}

export interface InteriorsOptions {
  scene: THREE.Scene | THREE.Group;
  /** the street lamps' real lights: one's borrowed for the room you're in */
  lamps?: { lend: { x: number; y: number; z: number; i: number } | null };
  world: InteriorsWorld;
  physics: InteriorsPhysics;
  mobile: boolean;
  /** the layer low furniture is on: it stops people, not the camera (PhysicsWorld LAYER_FURNITURE) */
  furnitureLayer?: number;
  /** and the clear glass, a shop's windows and glass doors: solid, but it hides nobody (PhysicsWorld LAYER_GLASS) */
  glassLayer?: number;
  /** no meshes (the tests) */
  bare?: boolean;
  /** has an object's shaders made ready off the frame (`renderer.compileAsync`) */
  compile?: (o: THREE.Object3D) => Promise<unknown>;
  /** how many buildings at once, how near their doors open them and how far lets them go, m; this thread's time a frame, ms */
  max?: number;
  near?: number;
  far?: number;
  budget?: number;
}

/** a door you can go in by, for whoever's asking: `open()` opens it (its building first, if it isn't yet) */
export interface DoorInfo {
  id: string;
  /** its middle at the sill, and the unit vector out of the building */
  x: number; y: number; z: number; nx: number; nz: number;
  width: number;
  /** what it goes into: the building's kind, and a shop's trade ("pharmacy"…); a lot's gate: "gate" */
  kind: BuildingKind | "gate";
  shop: string | null;
  /** is it open (enough to walk through) now? */
  isOpen: boolean;
  /** is there an inside behind it right now (its building's opened)? */
  ready: boolean;
  open(): void;
}
export interface SpotInfo { kind: string; x: number; y: number; z: number; yaw: number; room: string; shop: string | null; /** a cushion on the floor, its top this far above it */ low?: number; /** a shoe rack's shelf */ up?: number }

interface In { built: BuiltStorey; meshes: StoreyMeshes | null; bodies: unknown[]; doors: Door[] }
interface Open {
  key: string; i: number; j: number; row: number; index: number; kind: BuildingKind;
  x: number; z: number; r: number; y: number; levels: number;
  slot: number;
  shell: BuiltShell | null;
  mesh: THREE.Mesh | null;
  /** the pieces of the shell's index hidden now, by storey */
  cut: Map<number, Uint32Array | Uint16Array>;
  /** a body for each storey that's shut, one for the roofs */
  shut: Map<number, unknown[]>;
  roof: unknown[];
  storeys: Map<number, In>;
  asked: Set<number>;
  /** storeys there's nothing in to go into */
  none: Set<number>;
  shown: boolean;
  gates: Door[];
  lift: Lift | null;
  lamps: number;
  gone: boolean;
  /** the bay of its front it was opened for (a long parade opens only the shops round it; −1: all of it) */
  focus: number;
  /** the shops round another bay are on their way, to take the place of those open now */
  moving: boolean;
  /** storeys back from the worker that aren't in yet */
  coming: Set<In>;
}

/** a car going slower than this may be turning in at a gate, m/s; and a gate this near it, m */
const TURN_IN = 8, GATE_NEAR = 15;

export interface InteriorsStats { open: number; storeys: number; triangles: number; bodies: number; workerMs: number; workerMaxMs: number; stepMs: number; stepMaxMs: number; stepMaxWhat: string; frameMs: number; frameMaxMs: number; swaps: number }

export class RealInteriors {
  readonly group = new THREE.Group();
  readonly doors: Doors;
  readonly stats: InteriorsStats = { open: 0, storeys: 0, triangles: 0, bodies: 0, workerMs: 0, workerMaxMs: 0, stepMs: 0, stepMaxMs: 0, stepMaxWhat: "", frameMs: 0, frameMaxMs: 0, swaps: 0 };
  /** the room the player's in (null: outside), and whose */
  inside: { room: BuiltRoom; kind: BuildingKind; key: string } | null = null;
  /** the door (or lift) the player could use right here: what to say, null none */
  prompt: string | null = null;
  /** doors that stand open and aren't the player's to shut (a diwaniya's, while there are people in it) */
  stands: ((x: number, z: number) => boolean) | null = null;
  /** a door you're not offered this evening (somebody else's gathering) */
  shut: ((x: number, z: number) => boolean) | null = null;
  /** buildings with people in this evening, by key: their lamps are lit whoever's come in */
  lit: ((key: string) => boolean) | null = null;
  /** the player's in a building whose storey isn't in yet: hold still a moment */
  waiting = false;
  private readonly opens = new Map<string, Open>();
  private readonly slots: number[] = [];
  private readonly todo: { what: string; key: string; run: () => void }[] = [];
  /** the lamp over whoever's inside, and how bright (a light the street lamps lend: env/NightLights.ts) */
  private readonly light = { x: 0, y: 0, z: 0, i: 0 };
  private wait = 0;
  /** how long it's held you, s */
  private held = 0;
  private door: Door | null = null;
  private lift: Lift | null = null;
  /** buildings asked to open by somebody else (a door's `open`), and until when */
  private readonly wanted = new Map<string, number>();
  private clock = 0;
  /** where the car you're driving was at the last look, and when */
  private wheel: { x: number; z: number; t: number } | null = null;
  private readonly max: number;
  private readonly near: number;
  private readonly far: number;
  private readonly budget: number;

  constructor(private readonly o: InteriorsOptions) {
    this.max = o.max ?? (o.mobile ? 2 : 5);
    this.near = o.near ?? (o.mobile ? 17 : 26);
    this.far = o.far ?? this.near + 12;
    this.budget = o.budget ?? (o.mobile ? 1.5 : 2);
    for (let k = this.max - 1; k >= 0; k--) this.slots.push(k);
    this.doors = new Doors(o.physics, !o.bare, o.glassLayer);
    this.group.name = "interiors";
    if (!o.bare) { this.group.add(this.doors.group); o.scene.add(this.group); }
  }

  // ---- each frame ----------------------------------------------------------------------------------------

  /** `at`: the player's feet; `free`: on foot and in play (not driving, not on the way somewhere); `night` 0 … 1 */
  update(dt: number, at: V3, facing: { x: number; z: number }, free: boolean, night: number, people: readonly V3[] = [], cars: readonly CarBy[] = []): void {
    const t0 = performance.now();
    this.clock += dt;
    this.wait -= dt;
    this.where(at, free);
    if (free) this.warmUp();
    if (this.wait <= 0) {
      this.wait = 0.2;
      // (at the wheel, and slowly: the one house whose gate, or the workshop whose shutter, is just ahead)
      const c = cars.find(q => q.driven) ?? null, slow = !!c && !!this.wheel && Math.hypot(c.x - this.wheel.x, c.z - this.wheel.z) / Math.max(1e-3, this.clock - this.wheel.t) < TURN_IN;
      this.wheel = c ? { x: c.x, z: c.z, t: this.clock } : null;
      if (slow) this.warmUp();
      this.choose(free ? at : slow ? c! : at, free && this.warm === 2, slow && this.warm === 2);
    }
    // a step or two of building, within the budget
    let did = 0;
    while (this.todo.length && (did === 0 || performance.now() - t0 < this.budget)) {
      const t = this.todo.shift()!, s = performance.now();
      t.run();
      const ms = performance.now() - s;
      this.stats.stepMs = ms;
      if (ms > this.stats.stepMaxMs) { this.stats.stepMaxMs = ms; this.stats.stepMaxWhat = t.what; }
      did++;
    }
    this.doors.update(dt, free ? [at, ...people] : people, cars);
    for (const p of this.opens.values()) {
      const on = this.inside?.key === p.key || this.lit?.(p.key) ? 1 : 0;
      if (p.lamps !== on) { p.lamps = Math.abs(on - p.lamps) < 0.02 ? on : p.lamps + (on - p.lamps) * Math.min(1, dt * (on ? 5 : 0.8)); if (!this.o.bare && p.slot >= 0) (roomMaterial(p.slot).userData.on as { value: number }).value = p.lamps; }
      p.lift?.update(dt, at, free);
    }
    // what's to hand
    this.door = null; this.lift = null; this.prompt = null;
    if (free) {
      for (const p of this.opens.values()) if (p.shown && p.lift) { const say = p.lift.say(at, facing); if (say) { this.lift = p.lift; this.prompt = say; break; } }
      if (!this.prompt) { const d = this.doors.reach(at.x, at.y, at.z, facing.x, facing.z); if (d && !d.auto && !(d.leaf === "gate" && this.inside) && !(d.want ? this.stands?.(d.x, d.z) : this.shut?.(d.x, d.z))) { this.door = d; this.prompt = `${d.want ? "close" : "open"} the ${d.leaf === "gate" ? "gate" : d.leaf === "shutter" ? "shutter" : "door"}`; } }
    }
    this.lamp(at, night);
    const s = this.stats;
    s.frameMs = performance.now() - t0; s.frameMaxMs = Math.max(s.frameMaxMs, s.frameMs);
    s.open = 0; s.storeys = 0; s.triangles = 0;
    for (const p of this.opens.values()) if (p.shown) { s.open++; s.storeys += p.storeys.size; for (const e of p.storeys.values()) s.triangles += e.meshes?.triangles ?? 0; }
  }

  /** the insides' shaders: made off the frame, once you're in play, before the first building's opened (else that would take a long frame) */
  private warm = 0;
  private warmUp(): void {
    if (this.warm) return;
    this.warm = 1;
    const ready = (): void => { this.warm = 2; };
    if (this.o.bare || !this.o.compile) ready(); else this.o.compile(materialSamples()).then(ready, ready);
  }

  /** a fixed step of the physics is coming: the lifts move with it */
  fixedStep(dt: number): void { for (const p of this.opens.values()) p.lift?.fixedStep(dt, s => !p.shut.has(s)); }

  /** standing in a lift that's waiting to be told a floor: up and down are its own (`by`: one floor that way) */
  inLift(at: V3, by: 1 | -1 | 0 = 0): boolean {
    const l = this.lift;
    if (!l || l.target !== null || !l.holds(at)) return false;
    if (by) l.step(by);
    return true;
  }

  /** the action key: opens or shuts the door to hand, calls or sends the lift (false: nothing here) */
  act(at: V3): boolean {
    if (this.lift) { this.lift.act(at); return true; }
    if (!this.door) return false;
    if (this.door.want) this.doors.close(this.door); else this.doors.open(this.door, at, 6);
    return true;
  }

  private readonly stood: V3 = { x: 0, y: 0, z: 0 };
  private jammed = -1;
  private lost = 0;
  /**
   * Indoors, are you in a wall (a door shut on you, a room built round you)? `solid` says whether there's anything at
   * a point. After a second of it: the last spot you stood clear, to be put back at; else null.
   */
  stuck(dt: number, at: V3, solid: (x: number, y: number, z: number) => boolean): V3 | null {
    // (in a lift's shaft, and not in the lift: out on the nearest landing there's a storey behind)
    for (const p of this.opens.values()) if (p.shown && p.lift?.astray(at)) {
      if ((this.lost += dt) < 0.5) return null;
      let k = -1;
      for (const s of p.storeys.keys()) if (s < p.shell!.floors.length && s < p.levels && (k < 0 || Math.abs(p.shell!.floors[s]! - at.y) < Math.abs(p.shell!.floors[k]! - at.y))) k = s;
      if (k < 0) return null;
      this.lost = 0;
      return p.lift.spot(k);
    }
    this.lost = 0;
    if (!this.inside) { this.jammed = -1; return null; }
    if (!solid(at.x, at.y + 1.1, at.z)) { this.stood.x = at.x; this.stood.y = at.y; this.stood.z = at.z; this.jammed = 0; return null; }
    if (this.jammed < 0) return null;
    this.jammed += dt;
    return this.jammed > 1 ? this.stood : null;
  }

  /** the room the player's in */
  private where(at: V3, free: boolean): void {
    this.inside = null;
    if (!free) { this.waiting = false; return; }
    for (const p of this.opens.values()) {
      if (!p.shown || Math.hypot(at.x - p.x, at.z - p.z) > p.r + 1) continue;
      const room = this.roomIn(p, at.x, at.y, at.z);
      if (room) { this.inside = { room, kind: p.kind, key: p.key }; this.waiting = false; return; }
      if (p.lift?.holds(at)) { this.inside = { room: p.lift.room, kind: p.kind, key: p.key }; return; }
    }
  }
  /** (in a doorway, in the thickness of the wall, you're in the room nearest) */
  private roomIn(p: Open, x: number, y: number, z: number): BuiltRoom | null {
    let best: BuiltRoom | null = null, d = 0.34;
    for (const e of p.storeys.values()) for (const r of e.built.rooms) {
      if (y < r.y0 - 0.5 || y > r.y1 + 0.1) continue;
      if (inRing(x, z, r.ring)) return r;
      const q = toRing(x, z, r.ring);
      if (q < d) { d = q; best = r; }
    }
    return best;
  }

  // ---- which buildings, which storeys ----------------------------------------------------------------------

  private choose(at: V3, free: boolean, driving = false): void {
    const found: { key: string; d: number; i: number; j: number; row: number; homes: Float32Array; doors: Float32Array; bay: number }[] = [], here = new Set<string>();
    const R = this.far + 2;
    for (const t of this.o.world.homeTiles()) {
      const H = t.homes, D = t.doors;
      if (t.dist > R + 60 && ![...this.opens.values()].some(p => p.i === t.i && p.j === t.j)) continue;
      const best = new Map<number, number>(), bays = new Map<number, number>();
      for (let k = 0; k < D.length; k += DOOR.SIZE) {
        const dx = D[k + DOOR.x]! - at.x, dz = D[k + DOOR.z]! - at.z;
        if (Math.abs(dx) > R || Math.abs(dz) > R) continue;
        const d = Math.hypot(dx, dz), row = D[k + DOOR.home]!, kind = D[k + DOOR.kind]!;
        if (driving && (d > GATE_NEAR || (kind !== -2 && DOOR_NAMES[kind] !== "shutter"))) continue;
        if (d < R && d < (best.get(row) ?? Infinity)) { best.set(row, d); bays.set(row, D[k + DOOR.bay]!); }
      }
      // (only the homes with a door in reach, and those open or asked for: a tile has hundreds)
      const rows = new Set(best.keys()), mine = `${t.i}_${t.j}_`;
      for (const p of this.opens.values()) if (p.i === t.i && p.j === t.j) rows.add(p.row);
      for (const k of this.wanted.keys()) if (k.startsWith(mine)) rows.add(+k.slice(mine.length));
      for (const row of [...rows].sort((a, b) => a - b)) {
        if (row * HOME.SIZE >= H.length) continue;
        const key = `${t.i}_${t.j}_${row}`, a = row * HOME.SIZE;
        let d = best.get(row) ?? Infinity;
        // (one you're in, or by the back of, counts as near however far its door is)
        const mid = Math.hypot(H[a + HOME.x]! - at.x, H[a + HOME.z]! - at.z) - H[a + HOME.r]!;
        if (this.opens.has(key)) { here.add(key); d = Math.min(d, Math.max(0, mid) + 6); }
        if ((this.wanted.get(key) ?? 0) > this.clock) d = Math.min(d, 8);
        if (d < R) found.push({ key, d, i: t.i, j: t.j, row, homes: H, doors: D, bay: bays.get(row) ?? -1 });
      }
    }
    found.sort((a, b) => a.d - b.d);
    // let go: gone with their tile, or far off, or pushed out by nearer ones (never the one you're in)
    const mine = this.inside?.key ?? null, keep = new Set(found.slice(0, this.max).map(f => f.key));
    for (const p of [...this.opens.values()]) {
      const f = found.find(q => q.key === p.key);
      if (!here.has(p.key)) { this.shutDown(p, false); continue; }
      if (p.key === mine) continue;
      // (come along a parade of shops, past the ones opened: on to these; never with you anywhere in it)
      if (f && at.y < p.y + 1.5 && !this.inOutline(p, at) && p.focus >= 0 && f.bay >= 0 && Math.abs(f.bay - p.focus) >= PARADE - 1 && p.shown) this.moveAlong(p, f.bay);
      if (!f || f.d > this.far || (!keep.has(p.key) && f.d > this.near * 0.6)) this.shutDown(p, true);
    }
    // (standing at the door of one that isn't open, every place taken: the furthest gives way)
    // (the nearest, on foot and at the wheel: taking the nearest that's shut, with more homes in reach than
    // places, would swap them in and out for ever)
    const first = found[0];
    if (first && (driving || (free && first.d < 5)) && !this.opens.has(first.key) && this.opens.size >= this.max) {
      const far = [...this.opens.values()].filter(p => p.key !== mine && p.shown && !this.inOutline(p, at)).sort((a, b) => (found.find(f => f.key === b.key)?.d ?? 1e3) - (found.find(f => f.key === a.key)?.d ?? 1e3))[0];
      if (far) this.shutDown(far, true);
    }
    if (free || driving) for (const f of found) {
      if (this.opens.size >= this.max || !this.slots.length) break;
      if (f.d > this.near || this.opens.has(f.key)) continue;
      this.openUp(f);
      break; // (one a look: a fifth of a second apart)
    }
    // the storeys wanted
    let hold = false;
    for (const p of this.opens.values()) {
      if (!p.shell) continue;
      const want = new Set<number>(), F = p.shell.floors, up = this.storeyOf(p, at.y), close = Math.hypot(at.x - p.x, at.z - p.z) < p.r + 2.5;
      if (this.inside?.key === p.key || (close && up > 0)) {
        want.add(up);
        // (the storeys either side: the stairs go there; on a phone only once you're near them)
        const kind = this.inside?.room.kind, by = !this.o.mobile || kind === "stairs" || kind === "hall" || kind === "landing" || kind === "corridor" || kind === "lobby" || kind === "head" || kind === "lift";
        if (by) { if (up > 0) want.add(up - 1); if (up < F.length - 1) want.add(up + 1); }
        const to = p.lift?.target; if (to !== null && to !== undefined) want.add(to);
      } else want.add(0);
      for (const s of [...want]) if (s > p.levels - (p.shell.parts.length > p.levels ? 0 : 1)) want.delete(s);
      const ask = [...want].filter(s => !p.storeys.has(s) && !p.asked.has(s) && !p.none.has(s));
      if (ask.length) this.ask(p, ask, false);
      // (one left behind is kept a while on a desktop: only the furthest go)
      if (p.shown) for (const [s] of p.storeys) if (!want.has(s) && Math.abs(s - up) > (this.o.mobile ? 0 : 1)) this.dropStorey(p, s);
      if (this.inside === null && close && free) { const s = up; if (at.y > F[0]! - 0.6 && at.y < F[F.length - 1]! && !p.storeys.has(s) && this.inOutline(p, at)) hold = true; }
    }
    // (never for long: whatever happens, you can move again)
    this.held = hold ? this.held + 0.2 : 0;
    this.waiting = hold && this.held < 3;
  }
  private inOutline(p: Open, at: V3): boolean {
    for (const e of p.storeys.values()) for (const r of e.built.rooms) if (inRing(at.x, at.z, r.ring) || toRing(at.x, at.z, r.ring) < 0.4) return true;
    return false;
  }
  /** which storey a height is on */
  private storeyOf(p: Open, y: number): number {
    const F = p.shell!.floors;
    let s = 0;
    for (let k = 1; k < F.length; k++) if (y > F[k]! - 0.7) s = k;
    return s;
  }

  private openUp(f: { key: string; i: number; j: number; row: number; homes: Float32Array; doors: Float32Array; bay: number }): void {
    const H = f.homes, a = f.row * HOME.SIZE;
    let most = 0;
    for (let k = 0; k < f.doors.length; k += DOOR.SIZE) if (f.doors[k + DOOR.home] === f.row) most = Math.max(most, f.doors[k + DOOR.bay]!);
    const p: Open = {
      key: f.key, i: f.i, j: f.j, row: f.row, index: H[a + HOME.index]!, kind: KINDS[H[a + HOME.kind]!]!, x: H[a + HOME.x]!, z: H[a + HOME.z]!, r: H[a + HOME.r]!, y: H[a + HOME.y]!, levels: H[a + HOME.levels]!,
      slot: this.slots.pop()!, shell: null, mesh: null, cut: new Map(), shut: new Map(), roof: [], storeys: new Map(), asked: new Set(), none: new Set(), shown: false, gates: [], lift: null, lamps: 0, gone: false, focus: most > 2 * PARADE ? f.bay : -1, moving: false, coming: new Set(),
    };
    this.opens.set(p.key, p);
    this.ask(p, [0], true);
  }

  private ask(p: Open, storeys: number[], shell: boolean): void {
    for (const s of storeys) p.asked.add(s);
    this.o.world.buildOpen(p.i, p.j, p.index, { shell, storeys, lite: this.o.mobile, focus: p.focus }).then(r => {
      if (p.gone) return;
      if (!r || (shell && !r.shell)) { this.shutDown(p, true); return; }
      this.stats.workerMs = r.ms; this.stats.workerMaxMs = Math.max(this.stats.workerMaxMs, r.ms);
      if (r.shell) p.shell = r.shell;
      for (const s of storeys) if (!r.storeys.some(b => b.s === s)) { p.asked.delete(s); p.none.add(s); }
      for (const b of r.storeys) this.bring(p, b);
      if (shell) this.step(p, "swap", () => this.show(p));
    }, e => { if (!p.gone) { console.warn(`interiors ${p.key}`, e); this.shutDown(p, true); } });
  }

  /**
   * On along a parade: the shops round another bay opened in place of those round the last one. The street floor's
   * built again for them while what's open stays as it is, and takes its place in one go (`reveal`): the shops in
   * both, their doors and whoever's in there never go away.
   */
  private moveAlong(p: Open, bay: number): void {
    if (p.moving || !p.storeys.has(0)) return;
    p.moving = true;
    p.focus = bay;
    this.o.world.buildOpen(p.i, p.j, p.index, { shell: false, storeys: [0], lite: this.o.mobile, focus: bay }).then(r => {
      if (p.gone) return;
      const b = r?.storeys[0];
      if (!b) { p.moving = false; return; }
      this.stats.workerMs = r.ms; this.stats.workerMaxMs = Math.max(this.stats.workerMaxMs, r.ms);
      this.bring(p, b);
    }, e => { console.warn(`interiors ${p.key}`, e); p.moving = false; });
  }

  private step(p: Open, what: string, run: () => void): void { this.todo.push({ what, key: p.key, run: () => { if (!p.gone) run(); } }); }

  /** a storey back from the worker: its meshes, its solids, then in with it */
  private bring(p: Open, b: BuiltStorey): void {
    const e: In = { built: b, meshes: null, bodies: [], doors: [] };
    p.coming.add(e);
    if (!this.o.bare) this.step(p, "storey meshes", () => { e.meshes = storeyMeshes(b, p.slot); e.meshes.group.position.set(p.i * TILE, 0, p.j * TILE); e.meshes.group.visible = false; e.meshes.group.updateMatrixWorld(true); this.group.add(e.meshes.group); });
    if (p.shown) { this.step(p, "storey solids", () => this.solids(e)); this.step(p, "storey furniture", () => this.things(e)); this.step(p, "storey", () => this.reveal(p, e)); }
    else this.step(p, "storey stands by", () => { p.storeys.set(b.s, e); p.coming.delete(e); p.asked.delete(b.s); });
  }

  private solids(e: In): void {
    const b = e.built, P = this.o.physics;
    if (b.boxes.length) e.bodies.push(P.addBoxes(boxList(b.boxes), { friction: 0.7 }));
    if (b.clear.length) e.bodies.push(P.addBoxes(boxList(b.clear), { friction: 0.7, ...(this.o.glassLayer !== undefined ? { layer: this.o.glassLayer } : {}) }));
    if (b.tris.length >= 9) e.bodies.push(P.addMesh(b.tris, { friction: 0.8, quick: true }));
  }
  private things(e: In): void {
    if (e.built.things.length) e.bodies.push(this.o.physics.addBoxes(boxList(e.built.things), this.o.furnitureLayer !== undefined ? { friction: 0.6, layer: this.o.furnitureLayer } : { friction: 0.6 }));
  }

  /** a storey takes its plain self's place (or, along a parade, that of the same one with other shops open) */
  private reveal(p: Open, e: In): void {
    const s = e.built.s, was = p.storeys.get(s);
    for (const b of p.shut.get(s) ?? []) this.o.physics.remove(b as never);
    p.shut.delete(s);
    this.cut(p, s, true);
    if (e.meshes) e.meshes.group.visible = true;
    for (const d of e.built.doors) {
      // (one that's there already stays as it is, open or shut)
      const k = was && was !== e ? was.doors.findIndex(q => q.leaf === d.leaf && Math.abs(q.x - d.x) + Math.abs(q.z - d.z) < 0.02) : -1;
      if (k >= 0) { e.doors.push(was!.doors.splice(k, 1)[0]!); continue; }
      const q = this.doors.add(d); if (d.leaf === "lift") { q.locked = true; p.lift?.landing(s, q); } e.doors.push(q);
    }
    if (was && was !== e) this.free(p, was);
    if (s === 0) p.moving = false;
    p.storeys.set(s, e);
    p.coming.delete(e);
    p.asked.delete(s);
  }

  private shutStorey(p: Open, s: number): void {
    const q = p.shell!.shut[s];
    if (!q || p.shut.has(s)) return;
    const l: unknown[] = [];
    if (q.boxes.length) l.push(this.o.physics.addBoxes(boxList(q.boxes)));
    if (q.tris.length >= 9) l.push(this.o.physics.addMesh(q.tris, { quick: true }));
    p.shut.set(s, l);
  }

  private dropStorey(p: Open, s: number): void {
    const e = p.storeys.get(s);
    if (!e) return;
    this.shutStorey(p, s);
    this.cut(p, s, false);
    this.free(p, e);
    p.storeys.delete(s);
  }
  private free(p: Open, e: In): void {
    for (const b of e.bodies) this.o.physics.remove(b as never);
    for (const d of e.doors) { p.lift?.unland(d); this.doors.remove(d); }
    e.meshes?.dispose();
    e.bodies = []; e.doors = []; e.meshes = null;
  }

  /** a storey's plain wall in the shell drawn, or not */
  private cut(p: Open, s: number, out: boolean): void {
    const ix = p.mesh?.geometry.index, part = p.shell?.parts[s];
    if (!ix || !part || out === p.cut.has(s)) return;
    const a = ix.array as Uint32Array | Uint16Array, [f, n] = part;
    if (out) { p.cut.set(s, a.slice(f, f + n)); a.fill(a[f]!, f, f + n); }
    else { a.set(p.cut.get(s)!, f); p.cut.delete(s); }
    ix.addUpdateRange(f, n);
    ix.needsUpdate = true;
  }

  /** the swap: the tile's drawing of the building out, this one in, solids too, in one go */
  private show(p: Open): void {
    const sh = p.shell!, P = this.o.physics;
    if (!this.o.bare && sh.outer) {
      const m = new THREE.Mesh(geometryOf(sh.outer), facadeMaterial());
      m.name = `opened ${p.key}`; m.castShadow = m.receiveShadow = true;
      m.position.set(p.i * TILE, 0, p.j * TILE); m.updateMatrixWorld(true); m.matrixAutoUpdate = false;
      m.visible = false;
      this.group.add(m);
      p.mesh = m;
    }
    // (the solids first, in steps of their own; the swap itself last)
    for (const e of p.storeys.values()) { this.step(p, "walls", () => this.solids(e)); this.step(p, "furniture", () => this.things(e)); }
    this.step(p, "shut storeys", () => { for (let s = 0; s < sh.shut.length; s++) if (!p.storeys.has(s)) this.shutStorey(p, s); if (sh.boxes.length) p.roof.push(P.addBoxes(boxList(sh.boxes))); if (sh.tris.length >= 9) p.roof.push(P.addMesh(sh.tris)); });
    this.step(p, "swap", () => {
      if (!this.o.world.setOpen(p.i, p.j, p.row, true)) { this.shutDown(p, false); return; }
      if (sh.lift && P.moveKinematic) { p.lift = new Lift(sh.lift, sh.floors.slice(0, p.levels), P as Required<InteriorsPhysics>, this.doors, this.o.bare ? null : this.group); }
      if (p.mesh) p.mesh.visible = true;
      p.shown = true;
      this.stats.swaps++;
      for (const e of [...p.storeys.values()]) this.reveal(p, e);
      this.gatesOf(p);
    });
  }

  /** its lot's gates, as doors */
  private gatesOf(p: Open): void {
    for (const t of this.o.world.homeTiles()) {
      if (t.i !== p.i || t.j !== p.j) continue;
      const D = t.doors;
      for (let k = 0; k < D.length; k += DOOR.SIZE) {
        if (D[k + DOOR.home] !== p.row || D[k + DOOR.kind]! >= 0) continue;
        p.gates.push(this.doors.add({ x: D[k + DOOR.x]!, y: D[k + DOOR.y]!, z: D[k + DOOR.z]!, nx: D[k + DOOR.nx]!, nz: D[k + DOOR.nz]!, w: D[k + DOOR.w]!, h: D[k + DOOR.h]!, leaf: "gate", pair: D[k + DOOR.w]! > GATE_PAIR, paint: D[k + DOOR.tint]!, auto: false, into: "hall", outer: true, shop: null, seed: p.index }));
      }
    }
  }

  /** let a building go (`back`: its tile's own drawing comes back; else its tile's gone with it) */
  private shutDown(p: Open, back: boolean): void {
    if (p.gone) return;
    p.gone = true;
    // (what's coming in and what's going out change places within this one call)
    if (p.shown && back) this.o.world.setOpen(p.i, p.j, p.row, false);
    p.lift?.dispose(); p.lift = null;
    for (const e of [...p.storeys.values(), ...p.coming]) this.free(p, e);
    for (const l of p.shut.values()) for (const b of l) this.o.physics.remove(b as never);
    for (const b of p.roof) this.o.physics.remove(b as never);
    for (const d of p.gates) this.doors.remove(d);
    if (p.mesh) { p.mesh.geometry.dispose(); p.mesh.removeFromParent(); }
    p.storeys.clear(); p.coming.clear(); p.shut.clear(); p.roof = []; p.gates = []; p.mesh = null; p.shown = false;
    if (this.door && !this.doors.all.has(this.door)) this.door = null;
    for (let k = this.todo.length - 1; k >= 0; k--) if (this.todo[k]!.key === p.key) this.todo.splice(k, 1);
    this.slots.push(p.slot);
    if (!this.o.bare) (roomMaterial(p.slot).userData.on as { value: number }).value = 0;
    this.opens.delete(p.key);
  }

  /** everything let go (a teleport, the end) */
  clear(): void { for (const p of [...this.opens.values()]) this.shutDown(p, true); }
  dispose(): void { this.clear(); this.doors.dispose(); this.group.removeFromParent(); }

  /** the one real light indoors, for whoever's in there (the rooms carry their own): under the nearest ceiling lamp; from the street, in a shop you're looking into (not on a phone) */
  private lamp(at: V3, night: number): void {
    const S = this.o.lamps, L = this.light;
    if (!S) return;
    let best: V3 | null = null, d = this.inside ? 7 : 12;
    if (this.inside || !this.o.mobile) for (const p of this.opens.values()) if (this.inside ? p.key === this.inside.key : p.shown) for (const e of p.storeys.values()) {
      if (!this.inside && !e.built.rooms.some(r => r.shop) && !this.lit?.(p.key)) continue;
      const l = e.built.lamps;
      for (let k = 0; k < l.length; k += 3) { const q = Math.hypot(l[k]! - at.x, l[k + 2]! - at.z) + Math.abs(l[k + 1]! - at.y - 2.8) * 2; if (q < d) { d = q; best = { x: l[k]!, y: l[k + 1]!, z: l[k + 2]! }; } }
    }
    if (best) { const k = L.i < 0.1 ? 1 : 0.2; L.x += (best.x - L.x) * k; L.y += (best.y - 0.35 - L.y) * k; L.z += (best.z - L.z) * k; }
    L.i += ((best ? 5 * (0.5 + 0.5 * night) : 0) - L.i) * 0.15;
    S.lend = L.i > 0.02 ? L : null;
  }

  // ---- for whoever else wants to go in ---------------------------------------------------------------------

  /** every door you could go in by within `r` of (x, z), nearest first: houses', shops', mosques', lots' gates; their buildings opened or not */
  doorsNear(x: number, z: number, r: number): DoorInfo[] {
    const out: (DoorInfo & { d: number })[] = [];
    for (const t of this.o.world.homeTiles()) {
      if (x < t.i * TILE - r - 60 || x > (t.i + 1) * TILE + r + 60 || z < t.j * TILE - r - 60 || z > (t.j + 1) * TILE + r + 60) continue;
      const D = t.doors;
      for (let k = 0; k < D.length; k += DOOR.SIZE) {
        const dx = D[k + DOOR.x]! - x, dz = D[k + DOOR.z]! - z, d = Math.hypot(dx, dz);
        if (d > r) continue;
        const row = D[k + DOOR.home]!, key = `${t.i}_${t.j}_${row}`, kind = D[k + DOOR.kind]!, shop = D[k + DOOR.shop]!, p = this.opens.get(key), px = D[k + DOOR.x]!, py = D[k + DOOR.y]!, pz = D[k + DOOR.z]!;
        const real = p?.shown ? this.at(px, py, pz) : null;
        out.push({
          id: `${key}_${k / DOOR.SIZE}`, x: px, y: py, z: pz, nx: D[k + DOOR.nx]!, nz: D[k + DOOR.nz]!, width: D[k + DOOR.w]!, d,
          kind: kind < 0 ? "gate" : KINDS[t.homes[row * HOME.SIZE + HOME.kind]!]!, shop: shop >= 0 ? SHOP_TYPES[shop]! : null, isOpen: !!real && real.at > 0.6, ready: !!p?.shown,
          open: () => { this.wanted.set(key, this.clock + 12); const q = this.at(px, py, pz); if (q) this.doors.open(q, { x, z }, 4); },
        });
      }
    }
    return out.sort((a, b) => a.d - b.d);
  }
  private at(x: number, y: number, z: number): Door | null { for (const d of this.doors.all) if (Math.abs(d.x - x) < 0.05 && Math.abs(d.z - z) < 0.05 && Math.abs(d.y - y) < 0.3) return d; return null; }

  /** places to stand or sit within `r` of (x, z) in the buildings open now: counters, tables, seats, prayer rows… nearest first */
  spotsNear(x: number, z: number, r: number, kinds?: readonly string[]): SpotInfo[] {
    const out: { s: BuiltSpot; d: number }[] = [];
    for (const p of this.opens.values()) if (p.shown) for (const e of p.storeys.values()) for (const s of e.built.spots) { const d = Math.hypot(s.x - x, s.z - z); if (d <= r && (!kinds || kinds.includes(s.kind))) out.push({ s, d }); }
    return out.sort((a, b) => a.d - b.d).map(({ s }) => ({ kind: s.kind, x: s.x, y: s.y, z: s.z, yaw: s.yaw, room: s.room, shop: s.shop, up: s.up, ...(s.low ? { low: s.up } : {}) }));
  }

  /** the room at a point, if it's in a building that's open: its kind, its floor's and ceiling's levels, its outline (world x, z) */
  roomAt(x: number, y: number, z: number): { kind: string; building: BuildingKind; shop: string | null; floor: number; ceiling: number; outline: Float32Array } | null {
    for (const p of this.opens.values()) if (p.shown) { const r = this.roomIn(p, x, y, z); if (r) return { kind: r.kind, building: p.kind, shop: r.shop, floor: r.y0, ceiling: r.y1, outline: r.ring }; }
    return null;
  }
  /** is any building open within `r` of (x, z)? */
  openNear(x: number, z: number, r = 0): boolean { for (const p of this.opens.values()) if (p.shown && Math.hypot(x - p.x, z - p.z) < p.r + r) return true; return false; }

  /** a storey of an opened building, if it's in: by its building's key (a door's `id` without its last number) and which it is (visits.ts); each time it's opened it's another, just like the last */
  storeyAt(key: string, s: number): BuiltStorey | null { const p = this.opens.get(key); return p?.shown ? p.storeys.get(s)?.built ?? null : null; }
  /** the ground storey behind a door (its `id`), if it's open now */
  storeyOfDoor(id: string): BuiltStorey | null { return this.storeyAt(keyOf(id), 0); }
  /** somebody opens an inside door (a flat's), by where it is */
  openAt(x: number, y: number, z: number, from: { x: number; z: number }): boolean { const d = this.at(x, y, z); if (d) this.doors.open(d, from, 2); return !!d; }

  /** the opened buildings, for a look in the console */
  get list(): { key: string; kind: BuildingKind; storeys: number[]; shown: boolean }[] { return [...this.opens.values()].map(p => ({ key: p.key, kind: p.kind, storeys: [...p.storeys.keys()], shown: p.shown })); }
}

function boxList(B: Float32Array): { size: V3; pos: V3; yaw: number }[] {
  const l: { size: V3; pos: V3; yaw: number }[] = new Array(B.length / 7);
  for (let q = 0, k = 0; q < B.length; q += 7, k++) l[k] = { size: { x: B[q + 3]! * 2, y: B[q + 4]! * 2, z: B[q + 5]! * 2 }, pos: { x: B[q]!, y: B[q + 1]!, z: B[q + 2]! }, yaw: B[q + 6]! };
  return l;
}
/** whose door it is, by its `id` */
export const keyOf = (id: string): string => id.slice(0, id.lastIndexOf("_"));
export function inRing(x: number, z: number, r: Float32Array): boolean {
  let c = false;
  for (let k = 0, n = r.length, m = n - 2; k < n; m = k, k += 2) if ((r[k + 1]! > z) !== (r[m + 1]! > z) && x < r[k]! + ((z - r[k + 1]!) * (r[m]! - r[k]!)) / (r[m + 1]! - r[k + 1]!)) c = !c;
  return c;
}
/** how far (x, z) is from an outline */
function toRing(x: number, z: number, r: Float32Array): number {
  let best = Infinity;
  for (let k = 0, n = r.length, m = n - 2; k < n; m = k, k += 2) {
    const ax = r[m]!, az = r[m + 1]!, dx = r[k]! - ax, dz = r[k + 1]! - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}
export { DOOR_NAMES };
export type { BuiltDoor, LeafKind };
