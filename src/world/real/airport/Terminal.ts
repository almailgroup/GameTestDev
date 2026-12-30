/**
 * A terminal's inside in the game: whichever of them (sites.ts) you come up to, and never two at once; made off the
 * page's thread as you come near (worker.ts), taken in a piece a frame, let go of, all of it, when you've left; only the halls that can be seen from where the camera is are drawn. What's
 * solid of it, its doors, moving stairs and walks, its screens and signs, and what the action key does in it.
 * docs/airport.md
 */
import * as THREE from "three";
import type { PhysicsWorld, V3 } from "../../../engine/physics/PhysicsWorld";
import type { Planes } from "../airfield/Planes";
import { standsOf } from "../airfield/ops";
import { roomGeometry } from "../interiors/finish";
import type { NightLights } from "../../env/NightLights";
import type { Chunk } from "./build";
import { Boards } from "./boards";
import type { TerminalData } from "./data";
import { HALLS, type Hall, type Level, type Place } from "./draft";
import { Flights } from "./flights";
import { G, MID, toLocal, toWorld, TURN, U, type P2, type TerminalId } from "./frame";
import { off, OPEN, SITE, stand } from "./sites";
import { CLEAR } from "./glass";
import { Greens } from "./greens";
import type { FloorMap } from "./floormap";
import { dropMaterial, layFloor, terminalMaterial } from "./materials";
import { Carriers, SlidingDoors, Steps } from "./moving";
import { flat, signBoards, type SignMesh } from "./signs";
import type { HallSounds } from "./sound";

export interface TerminalOptions {
  scene: THREE.Scene; physics: PhysicsWorld; mobile: boolean; lamps: NightLights | null; planes: Planes | null;
  furniture: number; compile?: (o: THREE.Object3D) => Promise<unknown>;
  /** the time of day, h; how many hours go by in a second */
  hour(): number;
}
/** what else there is of it once it's in: its people (People.ts), its sounds */
export interface Dweller { update(dt: number, now: { at: V3; camera: THREE.Camera; night: number; halls: ReadonlySet<Hall>; inside: Hall | null }): void; fixedStep?(dt: number): void; dispose(): void; doorsFor?(u: number, v: number): boolean; seats?(x: number, y: number, z: number, r: number): { kind: string; x: number; y: number; z: number; yaw: number }[] }

/**
 * How near one is made, how far it's let go of, and the same for what's solid of it, m from its walls. A phone holds nothing of it
 * till you're all but at its door: with the town, the planes and the people it hasn't the memory (docs/airport.md, "What it takes").
 */
export const REACH = { phone: { near: 95, far: 170, solid: 60, drop: 120 }, computer: { near: 260, far: 420, solid: 140, drop: 230 } } as const;
/** nobody looks in from up there (m over its floor), nor from a car or a plane that's only going by (m/s) */
const HIGH_UP = 90, FAST = 34;
interface Signs { bitmap: ImageBitmap; halls: [Hall, SignMesh][] }
export class Terminal {
  readonly group = new THREE.Group();
  readonly flights = new Flights();
  /** whose inside there is, or is being made; null none */
  id: TerminalId | null = null;
  /** how far you are from its walls, m */
  off = 1e9;
  /** where you are, as it's said over the mini map */
  get here(): { en: string; ar: string } { return SITE.here; }
  /** the hall you're in, null none */
  inside: Hall | null = null;
  /** what the action key would do here */
  prompt: string | null = null;
  data: TerminalData | null = null;
  /** all of it's in */
  ready = false;
  readonly halls = new Set<Hall>();
  readonly dwellers: Dweller[] = [];
  /** called once it's in, to bring its people and sounds */
  onReady: ((t: Terminal) => void) | null = null;
  readonly stats = { chunks: 0, triangles: 0, workerMs: 0, stepMaxMs: 0, slow: [] as string[] };
  private worker: Worker | null = null;
  private asked = 0;
  private done = false;
  private readonly todo: (() => void)[] = [];
  private steps: Generator<void, void, void> | null = null;
  private readonly meshes: { hall: Hall; mesh: THREE.Mesh }[] = [];
  private bodies: unknown[] = [];
  private solid = false;
  private carriers: Carriers | null = null; private stepsOf: Steps | null = null; private doors: SlidingDoors | null = null; private boards: Boards | null = null;
  greens: Greens | null = null; private readonly frustum = new THREE.Frustum(); private readonly eye = new THREE.Matrix4();
  private signMat: THREE.MeshBasicMaterial | null = null;
  private tick = 0; private minute = 0; private was = -1; private rate = 1 / 60;
  private readonly light = { x: 0, y: 0, z: 0, i: 0 };
  private at: V3 = { x: 0, y: 0, z: 0 };
  /** a ride in the lift: how far through, where to */
  private ride: { t: number; to: Place; gone: boolean } | null = null;
  private veil: HTMLElement | null = null;
  /** puts the player somewhere (the lift's ride) */
  move: ((at: V3, heading: number) => void) | null = null;
  doorSound: ((at: V3) => void) | null = null;

  constructor(private readonly o: TerminalOptions) {
    this.group.name = "airport terminal";
    o.scene.add(this.group);
    if (o.mobile && typeof document !== "undefined") document.addEventListener("webglcontextrestored", this.again, true);
  }
  /** (a phone's graphics chip lost everything: made anew, since no copy's kept) */
  private readonly again = (): void => { if (this.asked) this.clear(); };

  private start(id: TerminalId): void {
    stand(id); this.id = id; CLEAR.value.set(0, MID[0], MID[1]); this.group.position.set(MID[0], 0, MID[1]); this.group.updateMatrixWorld(true);
    this.asked = performance.now();
    const w = this.worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<{ data?: TerminalData; chunk?: Chunk; done?: boolean; error?: string; way?: { id: number; pts: P2[] | null }; sounds?: HallSounds; signs?: Signs | null; under?: FloorMap }>) => {
      if (this.worker !== w) return;
      const m = e.data;
      if (m.signs !== undefined) { this.signs = m.signs; return; }
      if (m.under) { layFloor(m.under); return; }
      if (m.sounds) { this.sounds = m.sounds; return; }
      if (m.way) { const f = this.asks.get(m.way.id); this.asks.delete(m.way.id); f?.(m.way.pts); return; }
      if (m.error) { console.warn("terminal", m.error); w.terminate(); this.worker = null; return; }
      if (m.data) { this.data = m.data; this.build(m.data); }
      if (m.chunk) { const c = m.chunk; this.todo.push(() => this.bring(c)); }
      if (m.done) { this.stats.workerMs = performance.now() - this.asked; this.done = true; }
    };
    w.postMessage({ id, lite: this.o.mobile });
  }
  private signs: Signs | null | undefined;
  /** what it sounds like, once it's been worked out (People.ts plays it) */
  sounds: HallSounds | null = null;
  private readonly asks = new Map<number, (way: P2[] | null) => void>(); private askN = 0;
  /** a way over its floors, found by the worker that laid it out */
  way(level: Level, a: P2, b: P2, taste: number, then: (way: P2[] | null) => void): void {
    if (!this.worker) { then(null); return; }
    const id = ++this.askN; this.asks.set(id, then); this.worker.postMessage({ ask: { id, level, a, b, taste } });
  }
  private bring(c: Chunk): void {
    const g = roomGeometry(c.arrays), e = new THREE.Mesh(g, terminalMaterial());
    e.name = `airport ${c.key}`; e.receiveShadow = true; e.matrixAutoUpdate = false; e.visible = this.halls.has(c.hall);
    // (on a phone, once the graphics chip has them, not kept twice: a lost picture brings them again, `clear`)
    if (this.o.mobile) for (const a of [...Object.values(g.attributes), g.index!]) (a as THREE.BufferAttribute).onUpload(function (this: THREE.BufferAttribute) { (this as { array: unknown }).array = null; });
    this.group.add(e); this.meshes.push({ hall: c.hall, mesh: e }); this.stats.chunks++; this.stats.triangles += c.arrays.idx.length / 3;
  }
  private add(hall: Hall, mesh: THREE.Mesh): void { mesh.matrixAutoUpdate = false; mesh.visible = this.halls.has(hall); this.group.add(mesh); this.meshes.push({ hall, mesh }); }
  private build(d: TerminalData): void {
    const turn = (u: number, v: number): readonly [number, number] => { const p = toWorld(u, v); return [p[0] - MID[0], p[1] - MID[1]]; };
    const self = this;
    this.steps = (function* () {
      // (the worker drew them; where it couldn't, here, one a frame)
      while (self.signs === undefined) yield;
      let tex: THREE.Texture, halls: Iterable<readonly [Hall, SignMesh]>;
      if (self.signs) { tex = new THREE.Texture(self.signs.bitmap as unknown as HTMLImageElement); tex.flipY = false; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.needsUpdate = true; if (self.o.mobile) { const sent = self.signs.bitmap; tex.onUpdate = () => sent.close(); } halls = self.signs.halls; for (const [, a] of halls) for (let k = 1; k < a.uv.length; k += 2) a.uv[k] = 1 - a.uv[k]!; }
      else { const s = yield* signBoards(d.signs, self.o.mobile, (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h })); tex = new THREE.CanvasTexture(s.canvas); halls = s.halls; }
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = self.o.mobile ? 2 : 8;
      self.signMat = new THREE.MeshBasicMaterial({ map: tex, color: 0xe2e2e2, transparent: true, alphaTest: 0.08 });
      yield;
      for (const [hall, a] of halls) { const m = new THREE.Mesh(flat(a, turn), self.signMat); m.name = `airport signs ${hall}`; self.add(hall, m); yield; }
      self.boards = new Boards(self.o.mobile);
      for (const { hall, mesh } of self.boards.meshes(d.screens, turn)) self.add(hall, mesh);
      yield;
      self.stepsOf = new Steps(d.movers); self.group.add(self.stepsOf.mesh); yield;
      self.greens = new Greens(d.greens, self.o.mobile); self.group.add(self.greens.group); yield;
      self.doors = new SlidingDoors(d.sliders); self.group.add(self.doors.mesh);
    })();
  }

  /** what's solid of it, while you're by it: made a piece a frame */
  private *solids(d: TerminalData): Generator<void, void, void> {
    const w = this.o.physics, box = (a: Float32Array, layer?: number): (() => void)[] => {
      const out: (() => void)[] = [], per = 32;
      for (let k = 0; k < a.length; k += 7 * per) out.push(() => { const l: { size: V3; pos: V3; yaw: number }[] = []; for (let q = k; q < Math.min(a.length, k + 7 * per); q += 7) { const p = toWorld(a[q]!, a[q + 1]!); l.push({ size: { x: a[q + 3]!, y: a[q + 5]!, z: a[q + 4]! }, pos: { x: p[0], y: a[q + 2]!, z: p[1] }, yaw: a[q + 6]! + TURN }); } this.bodies.push(w.addBoxes(l, { friction: 0.7, ...(layer !== undefined ? { layer } : {}) })); });
      return out;
    };
    for (const f of d.floors) {
      const t = new Float32Array(f.tris.length); for (let k = 0; k < t.length; k += 3) { const p = toWorld(f.tris[k]!, f.tris[k + 2]!); t[k] = p[0]; t[k + 1] = f.tris[k + 1]!; t[k + 2] = p[1]; }
      // (its triangles so many at a time)
      for (let k = 0; k < t.length; k += 9 * 300) { this.bodies.push(w.addMesh(t.slice(k, k + 9 * 300), { friction: 0.8, quick: true })); yield; }
    }
    for (const f of [...box(d.wall), ...box(d.low, this.o.furniture), ...box(d.glass)]) { f(); yield; }
    this.carriers = new Carriers(w as never, d.movers, 0);
    this.solid = true;
  }
  private stepN = 0;
  private bodiesOf: Generator<void, void, void> | null = null;
  private drop(): void { for (const b of this.bodies) this.o.physics.remove(b as never); this.bodies = []; this.carriers?.dispose(); this.carriers = null; this.solid = false; this.bodiesOf = null; }

  /** its floors, stairs and walls count for whoever's near (x, z) */
  near(x: number, z: number, r = 0): boolean { if (!this.solid) return false; const p = toLocal(x, z), b = SITE.box; return p[0] > b[0] - r && p[0] < b[1] + r && p[1] > b[2] - r && p[1] < b[3] + r; }
  /** you're on your way in and its floor isn't there yet: hold still a moment */
  get waiting(): boolean { const p = toLocal(this.at.x, this.at.z); return !this.solid && !!this.asked && SITE.within(p[0], p[1]) && this.at.y > G - 0.5 && this.at.y < U + 9 && this.hallAt(p[0], p[1], this.at.y) !== null; }

  /** the hall a place is in (u, v of the plan; `y` the world's) */
  hallAt(u: number, v: number, y: number): Hall | null { return SITE.hallAt(u, v, y); }
  private readonly last = { x: 0, z: 0, v: 0 };

  update(dt: number, at: V3, facing: { x: number; z: number }, free: boolean, night: number, camera: THREE.Camera, people: readonly V3[] = []): void {
    this.at = { x: at.x, y: at.y, z: at.z };
    const R = this.o.mobile ? REACH.phone : REACH.computer, went = Math.hypot(at.x - this.last.x, at.z - this.last.z) / Math.max(dt, 1e-3); this.last.x = at.x; this.last.z = at.z; if (went < 300) this.last.v += (went - this.last.v) * Math.min(1, dt * 3);
    if (this.asked) { this.off = off(this.id!, at.x, at.z); if (this.off > R.far) { this.clear(); return; } }
    else {
      let id: TerminalId | null = null, d: number = R.near; for (const k of OPEN) { const e = off(k, at.x, at.z); if (e < d) { d = e; id = k; } }
      if (!id || at.y > G + HIGH_UP || this.last.v > FAST) return;
      this.off = d; this.start(id);
    }
    const p = toLocal(at.x, at.z), far = this.off;
    const t0 = performance.now(), mark = (what: string, t: number): void => { const ms = performance.now() - t; if (ms > 12 && this.stats.slow.length < 40) this.stats.slow.push(`${what} ${ms.toFixed(0)}`); };
    // (taken in a piece at a time; the building's glass clears when the halls are there)
    const near = far < 120, budget = this.o.mobile ? 1.2 : 2;
    do { const t = performance.now(); if (this.steps) { if (this.steps.next().done) this.steps = null; mark(`step ${this.stepN++}`, t); } else { const f = this.todo.shift(); if (!f) break; f(); mark("mesh", t); } } while (performance.now() - t0 < budget * 0.5 && !(this.steps && this.signs === undefined && !this.todo.length));
    if (this.data && !this.steps && !this.todo.length && this.done && !this.ready) { const t = performance.now(); this.ready = true; this.onReady?.(this); mark("people", t); }
    if (this.data && !this.solid && far < R.solid) { const t = performance.now(); this.bodiesOf ??= this.solids(this.data); if (this.bodiesOf.next().done) this.bodiesOf = null; mark("solid", t); }
    else if (this.solid && far > R.drop) this.drop();
    this.stats.stepMaxMs = Math.max(this.stats.stepMaxMs, performance.now() - t0);
    CLEAR.value.x += ((this.ready ? 1 : 0) - CLEAR.value.x) * Math.min(1, dt * 1.5);
    this.inside = this.solid ? this.hallAt(p[0], p[1], at.y + 0.2) : null;
    // which halls can be seen: from the one the camera's in; from outside, those behind the glass it faces
    const c = toLocal(camera.position.x, camera.position.z), from = this.hallAt(c[0], c[1], camera.position.y) ?? (near ? this.inside : null), see = new Set<Hall>();
    if (this.data) { for (const h of from ? SITE.sees[from] : SITE.outside(c[0], c[1])) see.add(h); if (from) for (const h of SITE.hidden(from, c[0], c[1], camera.position.y)) see.delete(h); }
    if (see.size !== this.halls.size || [...see].some(h => !this.halls.has(h))) { this.halls.clear(); for (const h of see) this.halls.add(h); for (const m of this.meshes) m.mesh.visible = see.has(m.hall); }
    if (!this.data) return;
    const here = (u: number, v: number): boolean => Math.hypot(u - c[0], v - c[1]) < 90 && !!from;
    this.stepsOf?.update(dt, here);
    if (this.doors) { const q = people.map(w => toLocal(w.x, w.z)); if (this.doors.update(dt, (u, v) => { const r = (a: number, b: number): boolean => Math.hypot(a - u, b - v) < 4.6; return r(p[0], p[1]) || q.some(w => r(w[0], w[1])) || this.dwellers.some(w => w.doorsFor?.(u, v)); })) this.doorSound?.(this.at); this.doors.mesh.visible = this.halls.has("land"); }
    // the boards, looked at anew every so often
    if ((this.tick -= dt) <= 0) {
      this.tick = 1.5;
      const m = this.o.hour() * 60; if (this.was >= 0) { const g = (m - this.was + 1440) % 1440; if (g > 0 && g < 30) this.rate = g / 1.5; } this.was = m; this.minute = m;
      const st = standsOf(), ops = this.o.planes?.ops; this.flights.update(ops ? ops.planes : [], k => st[k]?.name ?? "", m, this.rate);
    }
    if (this.greens) { this.frustum.setFromProjectionMatrix(this.eye.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); this.greens.update(camera, this.frustum, this.halls); }
    if (this.halls.size && this.boards) this.boards.update(this.flights, this.minute);
    for (const w of this.dwellers) w.update(dt, { at, camera, night, halls: this.halls, inside: this.inside });
    this.lamp(p, at, night);
    this.lift(dt, p, at, facing, free);
  }
  fixedStep(dt: number): void { this.carriers?.fixedStep(dt, this.at); for (const w of this.dwellers) w.fixedStep?.(dt); }

  /** seats nobody has within `r` of a place, in its halls and before its doors (game/body/Rest.ts sits you down) */
  seatsNear(x: number, y: number, z: number, r: number): { kind: string; x: number; y: number; z: number; yaw: number }[] { return this.near(x, z) ? this.dwellers.flatMap(w => w.seats?.(x, y, z, r) ?? []) : []; }
  /** somebody you can talk to, buy from… (People's and the counters' own), asked before the lifts */
  readonly offers: { what(at: V3, facing: { x: number; z: number }): string | null; act(): void }[] = [];
  private offer: { act(): void } | null = null;
  private lift(dt: number, p: readonly [number, number], at: V3, facing: { x: number; z: number }, free: boolean): void {
    this.prompt = null; this.offer = null;
    if (this.ride) {
      const r = this.ride, before = r.t; r.t += dt;
      if (!this.veil && typeof document !== "undefined") { this.veil = document.createElement("div"); this.veil.style.cssText = "position:fixed;inset:0;background:#0c1112;opacity:0;pointer-events:none;z-index:4"; document.body.append(this.veil); }
      if (this.veil) this.veil.style.opacity = String(Math.min(1, Math.max(0, Math.min(r.t / 0.45, (1.6 - r.t) / 0.5))));
      if (before < 0.6 && r.t >= 0.6) { const q = toWorld(r.to.u, r.to.v); this.move?.({ x: q[0], y: r.to.y + 0.03, z: q[1] }, r.to.yaw + Math.PI + TURN); }
      if (r.t > 1.6) { this.ride = null; this.veil?.remove(); this.veil = null; }
      return;
    }
    if (!free || !this.inside || !this.data) return;
    for (const o of this.offers) { const w = o.what(at, facing); if (w) { this.prompt = w; this.offer = o; return; } }
    for (const l of this.data.places) if (l.kind === "lift" && Math.abs(l.y - at.y) < 1.2 && Math.hypot(l.u - p[0], l.v - p[1]) < 1.3) { const n = +l.of.slice(5), up = l.y < U - 1, to = this.data.places.find(q => q.kind === "lift" && +q.of.slice(5) === (n ^ 1)); if (to) { this.prompt = `take the lift ${up ? "up" : "down"}`; this.offer = { act: () => { this.ride = { t: 0, to, gone: false }; } }; } }
  }
  act(): void { this.offer?.act(); }

  /** the one real light indoors, over whoever's in there: the halls carry their own (by day they've the daylight) */
  private lamp(p: readonly [number, number], at: V3, night: number): void {
    const S = this.o.lamps, L = this.light;
    if (!S) return;
    const on = !!this.inside;
    if (on) { const y = at.y + SITE.lampY(this.inside!, p[0], p[1], at.y), k = L.i < 0.1 ? 1 : 0.12; L.x += (at.x + 0.6 - L.x) * k; L.y += (y - L.y) * k; L.z += (at.z + 0.4 - L.z) * k; }
    L.i += ((on ? 5.2 * (0.32 + 0.68 * night) : 0) - L.i) * 0.15;
    if (on || L.i > 0.02) S.lend = L.i > 0.02 ? L : null;
  }

  /** all of it let go */
  clear(): void {
    this.worker?.terminate(); this.worker = null; this.asks.clear(); this.asked = 0; layFloor(null); this.done = this.ready = false; this.todo.length = 0; this.steps = null; this.data = null; CLEAR.value.x = 0;
    for (const w of this.dwellers) w.dispose(); this.dwellers.length = 0; this.offers.length = 0;
    for (const m of this.meshes) { m.mesh.geometry.dispose(); m.mesh.removeFromParent(); } this.meshes.length = 0; this.halls.clear(); this.inside = null; this.prompt = null; this.stats.chunks = this.stats.triangles = 0;
    this.stepsOf?.mesh.removeFromParent(); this.stepsOf?.dispose(); this.stepsOf = null; this.doors?.mesh.removeFromParent(); this.doors?.dispose(); this.doors = null; this.boards?.dispose(); this.boards = null;
    dropMaterial(); this.id = null; this.off = 1e9; this.sounds = null; this.offer = null; this.stepN = 0; if (this.ride) { this.ride = null; this.veil?.remove(); this.veil = null; }
    this.greens?.dispose(); this.greens = null; this.signs?.bitmap.close(); this.signs = undefined; this.signMat?.map?.dispose(); this.signMat?.dispose(); this.signMat = null; if (this.o.lamps && this.light.i) { this.light.i = 0; this.o.lamps.lend = null; } this.drop();
  }
  dispose(): void { this.clear(); if (typeof document !== "undefined") document.removeEventListener("webglcontextrestored", this.again, true); this.group.removeFromParent(); }
}
export { HALLS };
