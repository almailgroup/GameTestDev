import * as THREE from "three";
import { BoatModel } from "../../engine/boat/BoatModel";
import { BOATS, type BoatSpec } from "../../engine/boat/boats";
import type { CharacterAssets } from "../../engine/character/assets";
import { BoatDraw, type BoatShapes } from "../../world/real/sea/BoatViews";
import { FERRY } from "../../world/real/sea/ferryShape";
import type { Figures } from "../../world/real/sea/figures";
import { BATHERS, isOut, LANES, Round, type Lane } from "../../world/real/sea/lanes";
import { Aboard, type Hand } from "./Aboard";
import type { Boat } from "./Boats";
import { crewOf, passengers } from "./crew";
import { holdFor, Pilot, type Thing } from "./pilot";
import { Swimmers } from "./Swimmers";
import { Wake } from "./Wake";

/**
 * The boats that go about by themselves (their rounds: world/real/sea/lanes.ts). Out of sight one's only a place on its round. In sight it's
 * steered there (pilot.ts), clear of whatever else is on the water, laid on the waves; near, it's a boat on the moving sea as yours is
 * (engine/boat), its helmsman at a real wheel. They come and go only where nobody can see it.
 */
export interface Now { day: number; hour: number; weekend: boolean; /** a hard wind: hardly anyone's out */ rough: boolean; winter: boolean }
export interface FleetOptions {
  scene: THREE.Scene; mobile: boolean; assets: CharacterAssets; camera: THREE.Camera; now(): Now; surface(x: number, z: number): number; bed(x: number, z: number): number;
  /** whatever else is on the water to keep clear of, near (x, z): put with `put` */
  /** the ferries, that somebody else sails: people aboard them, a wake behind them, and everyone out of their way */
  big?: readonly Big[];
  others?(x: number, z: number, r: number, put: (x: number, z: number, vx: number, vz: number, r: number) => void): void;
}
export interface Big { at3: THREE.Vector3; rot: THREE.Quaternion; v: number; turning: number; mesh: { visible: boolean } }
/** what a boat that sails itself has besides */
export interface Sailing { lane: Lane; pilot: Pilot; /** m/s along its bow, rad/s (+ to port) while it's not on its own water */ v: number; turning: number; /** out there now */ there: boolean; hands: Hand[] | null; day: number; wake: Wake | null; owed: { mist: number; jet: number }; /** frames; and how long since its wake was looked after, s */ tick: number; late: number }
/** how far each is seen, m; how many at once; from how near it's on its own water, and how far it's let be again; how many wakes */
const SEEN = { desktop: { dhow: 900, speedboat: 720, skiff: 620, jetski: 480, most: 9, live: 135, wakes: 6, wake: 460 }, phone: { dhow: 560, speedboat: 430, skiff: 380, jetski: 300, most: 5, live: 80, wakes: 3, wake: 280 } };
/** all that's asked of a ferry's own shape here: that it's there, and how high its deck is */
const DECK = { ready: true, shape: { board: { floor: FERRY.deck } } } as unknown as BoatDraw;
const V = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, "YXZ"), Q = new THREE.Quaternion(), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = THREE.MathUtils.clamp;

const BIG: BoatSpec = { ...BOATS.speedboat, length: 34, beam: 9, draft: 1.4, rail: 2.4, top: 22, hump: 0 };

export class Fleet {
  readonly boats: Boat[] = []; /** the ferries, as boats like the rest */ readonly big: Boat[] = []; readonly aboard: Aboard; readonly bathers: Swimmers; private readonly seen: typeof SEEN.desktop; private readonly at = { x: 0, z: 0, yaw: 0 }; private readonly wasAt = new THREE.Vector3(1e9, 0, 0); private readonly near: { boat: Boat; hands: Hand[]; lying: boolean }[] = []; private readonly things: Thing[] = []; private nThings = 0; private readonly wakes: Wake[] = []; private readonly idleWakes: Wake[] = [];
  constructor(private readonly o: FleetOptions, sea: (x: number, z: number) => number, lanes: readonly Lane[] = LANES) {
    this.seen = o.mobile ? SEEN.phone : SEEN.desktop; this.aboard = new Aboard({ scene: o.scene, assets: o.assets, mobile: o.mobile, camera: o.camera });
    this.bathers = new Swimmers({ scene: o.scene, assets: o.assets, mobile: o.mobile, camera: o.camera, surface: o.surface }, BATHERS);
    (o.big ?? []).forEach((q, i) => {
      const lane = { id: `ferry-${i + 1}`, kind: "speedboat", errand: "trip", look: 0, by: [[0, 0]], pace: 0 } as const, m = new BoatModel(BIG, { surface: sea, bed: o.bed }); this.big.push({ berth: { id: lane.id, place: "sea", kind: "speedboat", look: 0, x: 0, z: 0, yaw: 0 } as Boat["berth"], kind: "speedboat", spec: BIG, model: m, draw: null, body: null, at: q.at3, rot: q.rot, was: new THREE.Vector3(), wasRot: new THREE.Quaternion(), live: false, away: false, wheel: 0, far: 1e9, felt: [], since: 0, pilot: { lane, pilot: new Pilot(lane, new Round(lane.by), BIG, 0), v: 0, turning: 0, there: true, hands: null, day: -1, wake: null, owed: { mist: 0, jet: 0 }, tick: i, late: 0 } });
    });
    lanes.forEach((lane, i) => {
      const spec = BOATS[lane.kind], pilot = new Pilot(lane, new Round(lane.by), spec, ((i * 0.381966) % 1)), at = new THREE.Vector3(lane.by[0]![0], 0, lane.by[0]![1]);
      this.boats.push({ berth: { id: `out-${lane.id}-${lane.errand}`, place: "sea", kind: lane.kind, look: lane.look, x: at.x, z: at.z, yaw: lane.yaw ?? 0 } as Boat["berth"], kind: lane.kind, spec, model: new BoatModel(spec, { surface: sea, bed: o.bed }), draw: null, body: null, at, rot: new THREE.Quaternion().setFromAxisAngle(V.set(0, 1, 0), lane.yaw ?? 0), was: at.clone(), wasRot: new THREE.Quaternion(), live: false, away: false, wheel: 0, far: 1e9, felt: [], since: 0, pilot: { lane, pilot, v: lane.pace, turning: 0, there: false, hands: null, day: -1, wake: null, owed: { mist: 0, jet: 0 }, tick: i, late: 0 } });
    });
  }
  /** which are out, which are near enough to be drawn; `busy`: something new was drawn this frame already. True: so it was here. */
  look(me: THREE.Vector3, shapes: BoatShapes, busy: boolean): boolean {
    this.big.forEach((b, i) => {
      const q = this.o.big![i]!, p = b.pilot!, h = this.o.now(); b.far = Math.hypot(b.at.x - me.x, b.at.z - me.z); p.v = q.v; p.turning = q.turning; const y = yawOf(b.rot); b.model.vel.set(Math.sin(y) * q.v, 0, Math.cos(y) * q.v); b.draw = q.mesh.visible && b.far < 700 ? DECK : null;
      if (!b.draw && p.wake) this.dropWake(p); if (b.far > 90 && p.v < 2 || !p.hands) { const turn = h.day * 24 + Math.floor(h.hour); if (b.draw && p.day !== turn) { p.day = turn; if (p.hands) this.aboard.let(p.hands); p.hands = this.aboard.hands(passengers(i, turn, h.hour, h.weekend, h.winter, this.o.mobile)); } }
    });
    const now = this.o.now(), S = this.seen, jumped = this.wasAt.distanceTo(me) > 250; this.wasAt.copy(me); let n = 0; for (const b of this.boats) if (b.draw) n++;
    for (const b of this.boats) {
      const p = b.pilot!, reach = S[b.kind]; b.far = Math.hypot(b.at.x - me.x, b.at.z - me.z); const hidden = jumped || b.far > reach + 60;
      if (hidden && !b.draw) { const out = isOut(p.lane, now.day, now.hour, now.weekend, now.rough); if (out && p.day !== now.day) { p.day = now.day; if (p.hands) this.aboard.let(p.hands); p.hands = null; } p.there = out; }
      if (b.draw && b.far > reach + 40) { b.draw.dispose(); b.draw = null; b.live = false; if (p.hands) this.aboard.let(p.hands); if (p.wake) this.dropWake(p); n--; }
      else if (!b.draw && p.there && b.far < reach && n < S.most && !busy && shapes.ready(b.kind, b.berth.look)) { busy = true; b.draw = new BoatDraw(shapes, b.kind, b.berth.look); this.o.scene.add(b.draw.root); n++; p.hands ??= this.aboard.hands(crewOf(p.lane, p.day, now.winter)); }
    }
    return busy;
  }
  private readonly afar = (f: Figures): void => this.bathers.afar(f);
  private thing(x: number, z: number, vx: number, vz: number, r: number): void { const t = this.things[this.nThings] ??= { x: 0, z: 0, vx: 0, vz: 0, r: 0 }; this.nThings++; t.x = x; t.z = z; t.vx = vx; t.vz = vz; t.r = r; }
  /** what's about that boat */
  private about(b: Boat): readonly Thing[] {
    this.nThings = 0; const r = 90 + b.pilot!.v * 22; for (const q of this.boats) { const p = q.pilot!; if (q === b || !p.there || Math.abs(q.at.x - b.at.x) > r || Math.abs(q.at.z - b.at.z) > r) continue; const y = yawOf(q.rot), v = q.live ? q.model.ahead : p.v; this.thing(q.at.x, q.at.z, Math.sin(y) * v, Math.cos(y) * v, q.spec.length / 2); }
    for (const q of this.big) if (Math.abs(q.at.x - b.at.x) < r + 250 && Math.abs(q.at.z - b.at.z) < r + 250) this.thing(q.at.x, q.at.z, q.model.vel.x, q.model.vel.z, 24);
    for (const q of this.bathers.all) if (q.here && Math.abs(q.at.x - b.at.x) < r && Math.abs(q.at.z - b.at.z) < r) this.thing(q.at.x, q.at.z, 0, 0, 8);
    this.o.others?.(b.at.x, b.at.z, r, (x, z, vx, vz, q) => this.thing(x, z, vx, vz, q)); this.things.length = this.nThings; return this.things;
  }

  /** On by `dt`: each steered, and those far off moved along. Before the boats' own steps. `stop(b)`: is somebody on it, or in the water by it? */
  steer(dt: number, stop: (b: Boat) => boolean): void {
    if (dt <= 0) return; for (const b of this.boats) {
      const p = b.pilot!, m = b.model;
      if (!b.draw) { p.v = p.pilot.lying ? 0 : p.lane.pace; p.turning = 0; this.at.x = b.at.x; this.at.z = b.at.z; this.at.yaw = yawOf(b.rot); p.pilot.drift(dt, this.at); b.at.set(this.at.x, 0, this.at.z); b.rot.setFromAxisAngle(V.set(0, 1, 0), this.at.yaw); continue; }
      const yaw = b.live ? m.yaw : yawOf(b.rot), v = b.live ? m.ahead : p.v; p.pilot.steer(dt, b.at.x, b.at.z, yaw, v, () => this.about(b)); if (stop(b)) p.pilot.speed = 0; const still = p.pilot.speed < 0.1 && Math.abs(v) < 0.55;
      if (!b.live && b.far < this.seen.live) this.wake(b, still);
      if (b.live) { if (b.far > this.seen.live * 1.3) { b.live = false; p.v = m.ahead; p.turning = m.turning; } else { p.v = m.ahead; if (still) m.anchor ??= { x: b.at.x, z: b.at.z, yaw }; else if (p.pilot.speed >= 0.1) m.anchor = null; m.running = !still; p.pilot.helm(dt, m.yaw, m.ahead, m.turning, m.helm); continue; } }
      // laid on the waves as it goes
      const slow = b.spec.top * 0.11, L = b.spec.length; p.v += clamp(p.pilot.speed - p.v, -slow * dt, slow * dt); if (p.pilot.speed < 0.1 && p.v < 0.1) p.v = 0; const w = p.v > 0.2 ? p.pilot.turnAt(p.v) : 0; p.turning += (clamp(wrap(p.pilot.yaw - yaw) * 1.1, -w, w) - p.turning) * (1 - Math.exp(-dt * 1.8)); const y = yaw + p.turning * dt, fx = Math.sin(y), fz = Math.cos(y); b.at.x += fx * p.v * dt; b.at.z += fz * p.v * dt;
      const bow = this.o.surface(b.at.x + fx * L * 0.33, b.at.z + fz * L * 0.33), aft = this.o.surface(b.at.x - fx * L * 0.33, b.at.z - fz * L * 0.33), planes = b.spec.hump ? clamp((p.v / b.spec.hump - 1.05) / 0.9, 0, 1) : 0, e = 1 - Math.exp(-dt * 3.2); b.at.y += ((bow + aft) / 2 * (1 - 0.4 * planes) + 0.12 * planes - (b.spec.sits ?? 0) * (1 - planes) - b.at.y) * e;
      E.set(-Math.atan((bow - aft) / (L * 0.66)) * (1 - 0.5 * planes) - 0.03 * planes, y, clamp(-b.spec.lean * p.v * p.turning / 9.81, -0.45, 0.45)); b.rot.slerp(Q.setFromEuler(E), e); E.setFromQuaternion(b.rot); E.y = y; b.rot.setFromEuler(E);
    }
  }
  /** onto its own water, going as it's going */
  private wake(b: Boat, still: boolean): void { const m = b.model, p = b.pilot!, y = yawOf(b.rot); m.from(b.at, b.rot); m.vel.set(Math.sin(y) * p.v, 0, Math.cos(y) * p.v); m.spin.set(0, p.turning, 0); m.running = !still; m.planing = b.spec.hump ? clamp((p.v / b.spec.hump - 1.05) / 0.9, 0, 1) : 0; p.pilot.takeOver(p.v); m.engine = still ? 0 : holdFor(b.spec, p.v); m.anchor = still ? { x: b.at.x, z: b.at.z, yaw: y } : null; m.origin(b.at); b.was.copy(b.at); b.wasRot.copy(b.rot); b.live = true; }

  /** The people aboard, once the boats are where they'll be drawn. True: a body was made. */
  people(dt: number, eye: THREE.Vector3, you: THREE.Vector3 | null, busy: boolean): boolean {
    const l = this.near; l.length = 0; for (const b of this.boats) if (b.draw && b.pilot!.hands) l.push({ boat: b, hands: b.pilot!.hands, lying: b.pilot!.v < 0.5 }); for (const b of this.big) if (b.draw && b.pilot!.hands) l.push({ boat: b, hands: b.pilot!.hands, lying: false }); l.sort((a, b) => a.boat.far - b.boat.far); const now = this.o.now(), bathe = now.hour > 9.8 && now.hour < 17.4 && !now.rough && !now.winter && this.boats.some(b => b.pilot!.lane.errand === "anchor" && b.pilot!.there), one = this.bathers.update(dt, eye, bathe, now.day, busy); return this.aboard.update(dt, l, eye, you, busy || one, this.afar) || one;
  }
  /** a wake for that boat, if there's one to spare (one keeps its own till it's gone) */
  trail(b: Boat): Wake | null {
    const p = b.pilot!; if (p.wake) return p.wake; if (b.far > this.seen.wake || p.v < 1) return null; let w = this.idleWakes.pop() ?? null;
    if (!w && this.wakes.length < this.seen.wakes) { w = new Wake(this.o.mobile ? 14 : 20, this.o.surface, this.o.mobile ? 6 : 4.2); this.o.scene.add(w.mesh); this.wakes.push(w); } return p.wake = w;
  }
  private dropWake(p: Sailing): void { const w = p.wake!; p.wake = null; w.clear(); this.idleWakes.push(w); }
}
const yawOf = (q: THREE.Quaternion): number => Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
