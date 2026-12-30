import * as THREE from "three";
import { BoatModel, STEP, type Fend } from "../../engine/boat/BoatModel";
import { BOATS, type BoatKind, type BoatSpec } from "../../engine/boat/boats";
import type { BoatHeardFrom } from "../../engine/audio/OwnBoat";
import { COMFORT, type FollowCamera } from "../../engine/core/FollowCamera";
import type { Controls, Input } from "../../engine/core/Input";
import type { Options, SpeedUnit } from "../../engine/core/options";
import { LAYER_FOLLOW, LAYER_GHOST, LAYER_VEHICLE, type PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import type { Player } from "../../engine/player/Player";
import { heldPush, pushedAway, type HeldPush } from "../../engine/vehicle/logic";
import type { StaticProbe } from "../../engine/vehicle/probe";
import { BoatDraw, BoatShapes, Lamps } from "../../world/real/sea/BoatViews";
import { Floats } from "../../world/real/sea/floats";
import type { Berth } from "../../world/real/sea/moorings";
import { handIcon, handKind } from "../ui/padIcons";
import { Speedometer } from "../ui/Speedometer";
import { BOAT_VIEW_NAMES, BoatCams, type BoatView, type CamPlace, type Ride } from "./BoatCams";
import { Fleet, type FleetOptions, type Sailing } from "./Fleet";
import { Gulls, type Fed } from "./Gulls";
import { Skipper, type Going } from "./Skipper";
import type { V3 } from "./steps";
import { RIM_POINTS, Spray, Wake, type Wash } from "./Wake";
import { Shades, type Hull } from "./Shade";

/**
 * The boats that can be taken out: lying at their berths about the coast, each on its own patch of the moving sea; got onto from a pier, a beach
 * or the water, driven, and left wherever they're got off. The sailing is engine/boat's; here it's tied to the game: the thumbs read, what's
 * solid felt for, the body put at the helm (Skipper.ts), the cameras, the wake, the dial and the lamps.
 */
export interface BoatsOptions {
  scene: THREE.Scene; stage: HTMLElement; input: Input; player: Player; follow: FollowCamera; world: PhysicsWorld; options: Options; probe: StaticProbe; berths: readonly Berth[]; mobile: boolean;
  toast(t: string): void;
  /** the sea's surface at (x, z) at a time (its own clock's), and that clock */
  surface(x: number, z: number, t: number): number; clock(): number;
  /** the land's or the sea bed's height */
  bed(x: number, z: number): number;
  bounds: { x0: number; x1: number; z0: number; z1: number };
  night(): number;
  splash(x: number, z: number, k: number, y: number): void;
  compile?(o: THREE.Object3D): Promise<unknown>;
  /** those that go about by themselves (Fleet.ts): what they need besides (none: there are none) */
  fleet?: Pick<FleetOptions, "assets" | "camera" | "now" | "others" | "big">;
}
type Phase = "none" | "to" | "on" | "sail" | "off" | "fish" | "back";
/** where on the deck it's fished from, and where the box goes (the boat's frame; none: it can't be, astride) */
export const FISHES: Partial<Record<BoatKind, { at: V3; box: V3 }>> = { speedboat: { at: [0, 0, -1.45], box: [0.62, 0, -1.75] }, skiff: { at: [0, 0, -1.5], box: [0.52, 0, -1.0] }, /* (amidships by the port rail: over the poop there's the awning) */ dhow: { at: [1.3, 0.78, -0.55], box: [1.5, 0.78, -1.5] } };
interface Body3 { b: ReturnType<PhysicsWorld["addBoxes"]> }
/** another player's boat, as he told of it: `up`, how high it rides over the sea there */
export interface LentBoat { helm: boolean; x: number; z: number; up: number; q: [number, number, number, number]; v: [number, number, number]; steer: number; turned: number }
export interface Boat {
  berth: Berth; kind: BoatKind; spec: BoatSpec; model: BoatModel; draw: BoatDraw | null; body: Body3 | null;
  /** as it's drawn; at the last step but one */
  at: THREE.Vector3; rot: THREE.Quaternion; was: THREE.Vector3; wasRot: THREE.Quaternion;
  /** on its own water now, step by step (else only put on it) */ live: boolean; away: boolean; wheel: number; far: number;
  /** lying at its lines it's hardly moving: what's solid by it as it was last felt, and how many frames ago */ felt: Fend[]; since: number;
  /** it sails itself */ pilot?: Sailing;
  /** another player has it (playing online): how it goes; `helm`, he's aboard */ lent?: LentBoat | null; trail?: { wake: Wake; owed: { mist: number; jet: number } };
}
/** how each is seen from behind */
const SEEN: Record<BoatKind, CamPlace> = { speedboat: { back: 9.4, over: 1.75, down: 0.2, bow: [0, 1.55, 2.5] }, jetski: { back: 5.7, over: 1.15, down: 0.2, bow: [0, 1.02, 0.95] }, skiff: { back: 8.6, over: 1.7, down: 0.21, bow: [0, 1.5, 2.4] }, dhow: { back: 19.5, over: 3.6, down: 0.2, bow: [0.55, 3.4, 5.2] } };
/** along the boat, where the rail can be crossed */
const CROSS: Record<BoatKind, readonly number[]> = { speedboat: [-1.35, -0.9, -1.75], skiff: [-1.05, -0.75, -1.4], jetski: [-0.3], dhow: [-0.9, -0.4, 0.3, 1.9] };
/** what's solid of it: middle and size */
const SOLID: Record<BoatKind, readonly (readonly [number, number, number, number, number, number])[]> = {
  speedboat: [[0, -0.12, -0.9, 2.1, 0.5, 4.3], [1.09, 0.4, -1.0, 0.18, 0.95, 4.6], [-1.09, 0.4, -1.0, 0.18, 0.95, 4.6], [0, 0.4, 2.0, 1.8, 1.1, 1.5], [0, 0.45, 3.0, 0.9, 1.1, 0.9], [0, 0.35, -3.15, 2.1, 1.05, 0.7], [0, 0.15, -3.83, 2, 0.2, 0.7], [0, 0.5, 1.05, 2.0, 0.85, 0.55]],
  skiff: [[0, -0.1, -0.6, 1.75, 0.44, 4.7], [0.93, 0.3, -0.9, 0.15, 0.78, 4.4], [-0.93, 0.3, -0.9, 0.15, 0.78, 4.4], [0, 0.45, 2.1, 1.3, 0.85, 1.3], [0, 0.5, 0.0, 0.6, 0.85, 0.5], [0, 0.35, -2.85, 1.7, 0.6, 0.4]],
  jetski: [[0, 0, -0.35, 1.05, 0.24, 2.5], [0, 0.36, -0.5, 0.42, 0.5, 1.6], [0, 0.4, 0.75, 0.8, 0.8, 1.1]],
  dhow: [[0, 0.28, -0.4, 3.9, 1, 7.2], [1.95, 1.1, -0.6, 0.25, 0.95, 6.6], [-1.95, 1.1, -0.6, 0.25, 0.95, 6.6], [0, 1.1, -5.0, 2.9, 1.04, 2.9], [1.45, 1.95, -5.0, 0.2, 0.8, 2.8], [-1.45, 1.95, -5.0, 0.2, 0.8, 2.8], [0, 1.0, 4.9, 1.9, 1.0, 1.6], [1.2, 1.2, 3.9, 0.3, 1.4, 1.9], [-1.2, 1.2, 3.9, 0.3, 1.4, 1.9], [0, 1.3, -2.35, 1.95, 1.05, 1.95], [0, 3, 1.1, 0.32, 5, 0.32]],
};
/** heights the hull's felt at */
const FELT: Record<BoatKind, readonly number[]> = { speedboat: [0.35, 1.3], skiff: [0.3, 1.2], jetski: [0.15, 0.85], dhow: [0.5, 1.6, 3.4] };
const REST = 0.04, clamp = THREE.MathUtils.clamp, smooth = (a: number, b: number, x: number): number => THREE.MathUtils.smoothstep(x, a, b);
const V = new THREE.Vector3(), W = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Quaternion(), QI = new THREE.Quaternion(), BACK = new THREE.Vector3(), AWAY = new THREE.Vector3(), AT2 = new THREE.Vector2(), UP = new THREE.Vector3(0, 1, 0);

export class Boats {
  /** those to be taken out; and with them, those that sail themselves */
  readonly all: Boat[] = []; readonly every: Boat[] = []; /** and the ferries */ private readonly hulls: Boat[] = []; readonly fleet: Fleet | null = null; readonly gulls: Gulls | null = null;
  readonly cams: BoatCams;
  readonly shapes = new BoatShapes(); private readonly floats: Floats; readonly lamps: Lamps; readonly wake: Wake; readonly spray: Spray; readonly shades: Shades; readonly dial: Speedometer;
  phase: Phase = "none"; boat: Boat | null = null; skipper: Skipper | null = null;
  /** the lamps, as they were put: null, on when it's dark */
  private lit: boolean | null = null;
  private readonly hint = document.createElement("div"); private hinted = "";
  private near: Boat | null = null; private from: "pier" | "deck" | "water" = "pier"; private side: 1 | -1 = 1; private cross = 0; private toT = 0; private held: HeldPush | null = null; private readonly way: THREE.Vector3[] = []; private readonly wish = new THREE.Vector2();
  private leaving = false; private ashore: THREE.Vector3 | null = null; private steered = false; private readonly hand = { throttle: 0, steer: 0 }; private simT = NaN; private wasV = 0; private push = 0; private heave = 0; private wasVy = 0; private struck = 0; private owed = { mist: 0, jet: 0 }; private rumbleT = 0;
  private readonly wash: Wash = { x: 0, z: 0, dx: 0, dz: 1, speed: 0, width: 2, churn: 0, planing: 0, wet: 1 }; private readonly learned: Record<string, number>; private hintT = 0; private hintKey = ""; private compiled = false; private clock = 0; 
  private readonly ride: Ride = { at: new THREE.Vector3(), rot: new THREE.Quaternion(), yaw: 0, speed: 0, turning: 0, push: 0, head: new THREE.Vector3(), person: null }; private readonly chest = { at: new THREE.Vector3(), k: 0 };
  private readonly going: Going = { ahead: 0, turning: 0, heave: 0, push: 0, planing: 0, steer: 0, heel: 0 };
  /** something heard: down on the water, against something, a foot on the deck, the engine started or stopped */
  onSound: ((what: "slam" | "knock" | "step" | "start" | "stop", at: THREE.Vector3, k: number) => void) | null = null;

  constructor(private readonly o: BoatsOptions) {
    for (const b of o.berths) { const spec = BOATS[b.kind], model = new BoatModel(spec, { surface: (x, z) => this.sea(x, z), bed: o.bed }), y = 0; this.all.push({ berth: b, kind: b.kind, spec, model, draw: null, body: null, at: new THREE.Vector3(b.x, y, b.z), rot: new THREE.Quaternion().setFromAxisAngle(UP, b.yaw), was: new THREE.Vector3(b.x, y, b.z), wasRot: new THREE.Quaternion().setFromAxisAngle(UP, b.yaw), live: false, away: false, wheel: 0, far: 1e9, felt: [], since: 0 }); }
    this.every.push(...this.all); this.hulls.push(...this.all); if (o.fleet) { this.fleet = new Fleet({ scene: o.scene, mobile: o.mobile, bed: o.bed, surface: (x, z) => o.surface(x, z, o.clock()), ...o.fleet, others: (x, z, r, put) => this.about(x, z, r, put) }, (x, z) => this.sea(x, z)); this.every.push(...this.fleet.boats); this.hulls.push(...this.fleet.boats, ...this.fleet.big); this.gulls = new Gulls(o.scene, (x, z) => o.surface(x, z, o.clock()), o.mobile); }
    this.floats = new Floats(o.scene, o.world, this.shapes.material, o.mobile ? 180 : 260); this.lamps = new Lamps(o.mobile ? 36 : 72); this.wake = new Wake(o.mobile ? 40 : 64, (x, z) => o.surface(x, z, o.clock())); this.spray = new Spray(o.mobile ? 64 : 150); this.shades = new Shades(o.mobile ? 5 : 9, (x, z) => o.surface(x, z, o.clock()), o.bed); o.scene.add(this.lamps.points, this.wake.mesh, this.spray.mesh, this.shades.mesh);
    this.cams = new BoatCams({ /* (a pier's deck is only there from above: looked for from the far end too) */ cast: (f, d, far) => { const a = o.probe.cast(f, d, far); if (a !== null) return a; const b = o.probe.cast(BACK.copy(f).addScaledVector(d, far), AWAY.copy(d).negate(), far); return b === null ? null : Math.max(0, far - b); }, floor: (x, z) => Math.max(o.surface(x, z, o.clock()), o.bed(x, z)) }); this.dial = new Speedometer(o.stage); this.hint.className = "flight-hint boat"; this.hint.hidden = true; o.stage.append(this.hint);
    let kept: unknown = {}; try { kept = JSON.parse(localStorage.getItem("boats-learned") ?? "{}"); } catch { /* (nowhere to keep it: told afresh) */ } this.learned = kept && typeof kept === "object" ? kept as Record<string, number> : {};
  }
  /** the sea as the boats' own steps have it */
  private sea(x: number, z: number): number { return this.o.surface(x, z, this.simT) + (this.phase === "sail" ? this.wake.bump(x, z) : 0); }

  // ---- playing online ---------------------------------------------------------------------------------------------
  /** The boat of berth `id` is another player's: where he has it, or has left it. */
  lend(id: string, s: LentBoat): void {
    const b = this.all.find(q => q.berth.id === id); if (!b || (b === this.boat && this.phase !== "to")) return; if (b === this.boat) { this.phase = "none"; this.boat = null; }
    if (b.lent) s.turned = b.lent.turned; b.lent = s; b.live = false; b.away = true; b.at.set(s.x, this.o.surface(s.x, s.z, this.o.clock()) + s.up, s.z); b.rot.set(...s.q); b.model.vel.set(...s.v);
  }
  /** nobody else's any more: it lies where it was left, till nobody's by (then it's back at its berth) */
  unlend(id: string): void { const b = this.all.find(q => q.berth.id === id); if (!b?.lent) return; b.lent = null; b.model.vel.set(0, 0, 0); if (b.trail) { b.trail.wake.clear(); b.trail.wake.mesh.removeFromParent(); delete b.trail; } }
  /** those you've had out, for the others: `mine`, the one whose helm you're at */
  get out(): { id: string; x: number; z: number; up: number; rot: THREE.Quaternion; mine: boolean; steer: number; vel: THREE.Vector3 }[] { return this.all.filter(b => b.away && !b.lent).map(b => ({ id: b.berth.id, x: b.at.x, z: b.at.z, up: b.at.y - this.o.surface(b.at.x, b.at.z, this.o.clock()), rot: b.rot, mine: b === this.boat && this.aboard, steer: b.model.drive, vel: b.model.vel })); }
  /** the boat of that berth, for whoever's to be drawn at its helm (null: it isn't drawn) */
  deckOf(id: string): Boat | null { const b = this.all.find(q => q.berth.id === id); return b?.lent?.helm && b.draw?.ready ? b : null; }

  /** aboard, or on the way on or off: the game's other controls are put by */
  /** one's near enough to get on */
  get offering(): boolean { return !!this.near; }
  get aboard(): boolean { return this.phase !== "none" && this.phase !== "to"; }
  get coming(): boolean { return this.phase === "to"; }
  /** seen from the helm, whose head's then out of the way */
  get inside(): boolean { return this.phase === "sail" && this.cams.view === "helm"; }
  /** what the on-screen buttons go by */
  get touch(): { off: boolean; fish: boolean } { return this.pad; }
  private readonly pad = { off: false, fish: false };
  get speed(): number { return this.boat ? this.boat.model.speed : 0; }
  get at(): THREE.Vector3 { return this.boat ? this.boat.at : this.o.player.character.root.position; }

  // ---- once a frame, before the controls ----------------------------------------------------------------------
  /** What there is to get on, for the game's own prompt (null: none). `free`: nothing else has them. */
  offer(free: boolean): { name: { en: string; ar: string }; at: { x: number; z: number }; r: number; act: () => void } | null {
    this.near = null; const p = this.o.player, me = p.character.root.position; if (!free || this.phase !== "none" || p.active || p.gettingUp > 0) return null; let best = 2.4;
    for (const b of this.all) { if (b.far > 24 || b.lent || !b.draw?.ready) continue; const d = this.gap(b, me); if (d < best && Math.abs(me.y - b.at.y) < 2.6 && this.how(b, me)) { best = d; this.near = b; } }
    if (!this.near) return null; const n = this.near, l = this.local(n, me, V); l.x = clamp(l.x, -n.spec.beam * 0.42, n.spec.beam * 0.42); l.z = clamp(l.z, -n.spec.length * 0.45, n.spec.length * 0.45); const w = l.applyQuaternion(n.rot).add(n.at); this.spot.x = w.x; this.spot.z = w.z; this.offered.name = n.spec.name; this.offered.act = () => this.begin(n); return this.offered;
  }
  /** whether what the world asks (`text`) is to get on one of these */
  offers(text: string | null | undefined): boolean { const n = this.near?.spec.name; return !!n && !!text && (text.includes(n.en) || text.includes(n.ar)); }
  private readonly spot = { x: 0, z: 0 }; private readonly offered = { name: BOATS.skiff.name, at: this.spot, r: 2.6, act: (): void => {} };
  /** Before the controls are read: the buttons. */
  update(game: boolean): void {
    const { input } = this.o; if (this.phase !== "sail" || !game) return; const tap = (k: string, b: Parameters<Input["padTapped"]>[0]) => input.tapped(k) || input.padTapped(b), b = this.boat!;
    if (tap("KeyE", "Y")) { if (this.leaving) this.leaving = false; else { this.leaving = true; this.learn("off"); if (b.model.speed > 2.5) this.o.toast("Slowing down to let you off"); } }
    if (input.tapped("KeyV") || input.padTapped("Touchpad") || input.padTapped("RS")) { const v = this.cams.next(); this.o.options.set("gameplay.boatView", v as BoatView); this.o.toast(BOAT_VIEW_NAMES[v]); this.learn("view"); }
    if (input.padTapped("RB")) this.cams.zoomNext();
    if (tap("KeyL", "LS")) { this.lit = !this.lamping; this.o.toast(this.lit ? "Lights on" : "Lights off"); }
  }
  private get lamping(): boolean { return this.lit ?? true; }

  /** The controls, in place of walking. False: they're not the boats'. */
  steer(ctl: Controls, paused: boolean): boolean {
    const { input, player, follow } = this.o; if (this.phase === "none") return false; const stand = () => player.control({ x: 0, z: 0, mode: "walk", jump: false, aim: false, aimYaw: player.move.heading });
    if (this.phase === "to") {
      if (!paused) { this.held ??= heldPush(ctl.moveX, ctl.moveY); if (pushedAway(this.held, ctl.moveX, ctl.moveY)) { this.phase = "none"; this.boat = null; return false; } }
      follow.turn(ctl.lookX, ctl.lookY); follow.zoomBy(ctl.zoom); const k = paused ? 0 : 1; player.control({ x: this.wish.x * k, z: this.wish.y * k, mode: "walk", jump: false, aim: false, aimYaw: player.move.heading }); return true;
    }
    stand(); if (this.phase === "fish") { this.hand.throttle = this.hand.steer = 0; follow.turn(ctl.lookX, ctl.lookY); follow.zoomBy(ctl.zoom); return true; } this.steered = true; const h = this.hand; if (!paused && this.fishable && (input.tapped("KeyF") || input.padTapped("X"))) { this.goFish(); return true; } if (paused || this.phase !== "sail") { h.throttle = h.steer = 0; if (!paused) this.cams.turn(ctl.lookX, ctl.lookY, ctl.zoom); return true; }
    const key = (a: string, b: string) => (input.keyHeld(a) || input.keyHeld(b) ? 1 : 0), pull = (b: "RT" | "LT") => Math.max(0, (input.padValue(b) - REST) / (1 - REST)), go = Math.max(key("KeyW", "ArrowUp"), pull("RT")), back = Math.max(key("KeyS", "ArrowDown"), pull("LT"));
    h.throttle = go - back; { /* (a thumb's stick on the glass by itself: its pedals stand for W and S, which hide it) */ const x = input.touchStickNow.x; h.steer = clamp(-(Math.abs(x) > Math.abs(ctl.steer) ? Math.sign(x) * Math.abs(x) ** 1.4 : ctl.steer), -1, 1); } if (this.leaving && go > 0.3) this.leaving = false; if (go > 0.5) this.learn("go"); if (Math.abs(h.steer) > 0.6) this.learn("steer"); if (back > 0.5) this.learn("back"); this.cams.turn(ctl.lookX, ctl.lookY, ctl.zoom); return true;
  }

  /** The game goes on by `dt` (0: it's waiting); `real` seconds went by. After the player's own walking's worked out, before anything's drawn. */
  frame(dt: number, real: number, eye: THREE.Vector3): void {
    const o = this.o, me = o.player.character.root.position; this.clock += dt; this.look(real, me); if (this.phase === "to") this.walkUp(dt, me);
    // the boats' own steps run on the sea's clock
    const now = o.clock(); if (!(Math.abs(this.simT - now) < 0.12)) this.simT = now; const t0 = this.simT; let after = t0, woke = false; this.fleet?.steer(dt, b => this.onIt(b, me));
    for (const b of this.every) {
      if (!b.draw) continue; const m = b.model, mine = b === this.boat; this.simT = t0;
      if (b.lent) { const l = b.lent; b.wheel += (l.turned - b.wheel) * (1 - Math.exp(-dt * 10)); b.draw.set(b.at, b.rot, b.at.distanceTo(eye), b.wheel, l.steer, b.spec.drive.swing, o.mobile ? 0.3 : 0.4); this.solidOf(b, me, dt); continue; }
      if (b.pilot && !b.live) { b.draw.set(b.at, b.rot, b.at.distanceTo(eye), 0, 0, b.spec.drive.swing, o.mobile ? 0.25 : 0.32); continue; }
      if (!b.live) { if (b.far < 110 && (!woke || b.far < 40)) { woke = true; this.wakeUp(b); } else { const y = o.surface(b.at.x, b.at.z, now) - (b.spec.sits ?? 0); b.at.y += (y - b.at.y) * Math.min(1, dt * 1.5); b.draw.set(b.at, b.rot, b.at.distanceTo(eye), 0, 0, b.spec.drive.swing, o.mobile ? 0.3 : 0.4); continue; } }
      else if (b.far > 130 && !mine && !b.pilot) { b.live = false; continue; }
      if (dt > 0) {
        if (mine) this.command(b, dt); else if (!b.pilot) { m.helm.throttle = m.helm.steer = 0; }
        const idle = !mine && m.speed < 0.6, look = !idle || ++b.since > 5, touch = look && !b.pilot && this.close(b, dt); if (idle && look) { b.since = 0; m.fends.length = 0; if (touch) this.feel(b); b.felt = m.fends.map(f => ({ ...f })); }
        const k = m.update(dt, () => { this.simT += STEP; m.origin(b.was); b.wasRot.copy(m.rot); m.fends.length = 0; if (idle) m.fends.push(...b.felt); else if (touch) this.feel(b); this.others(b); }); after = Math.max(after, this.simT);
        m.origin(V); b.at.lerpVectors(b.was, V, k); b.rot.slerpQuaternions(b.wasRot, m.rot, k);
      }
      if (mine && this.phase !== "to") this.aboardFrame(b, dt); else if (!b.pilot) b.wheel *= Math.exp(-dt * 2);
      b.draw.set(b.at, b.rot, b.at.distanceTo(eye), b.wheel, m.drive, b.spec.drive.swing, o.mobile ? 0.3 : 0.4); this.solidOf(b, me, dt);
      if (m.slam > 0 || m.knock > 0) this.bumps(b, mine);
    }
    this.simT = after; this.shades.begin(); for (const b of this.every) if (b.draw?.ready && b.far < 105) this.shades.add(this.hullOf(b)); if (this.fleet) for (const b of this.fleet.big) if (b.draw && b.far < 105) this.shades.add(this.hullOf(b)); this.shades.end(); this.trail(dt); this.spray.update(dt); this.fleet?.people(dt, eye, this.aboard ? this.boat!.at : me, this.shapes.turn === false); this.birds(dt, eye); const night = o.night(); this.lamps.begin(); if (night > 0.2) for (const b of this.every) if (b.draw?.ready && (b === this.boat ? this.lamping : b.pilot || !b.away || b.live)) this.lamps.add(b.draw); this.lamps.end(night, innerHeight * Math.min(2, globalThis.devicePixelRatio || 1));
    this.steered = false;
  }

  /** which are near enough to be there */
  private look(real: number, me: THREE.Vector3): void {
    // (one new thing a frame: a float, a boat, or a hull drawn for the first time)
    const made = this.floats.update(me.x, me.z), o = this.o, reach = o.mobile ? 230 : 330, most = o.mobile ? 4 : 7; let n = 0, any = false, one = made; for (const b of this.all) { b.far = Math.hypot(b.at.x - me.x, b.at.z - me.z); if (b.draw) n++; if (b.far < 700) any = true; }
    if (any && !this.compiled) { this.compiled = true; const g = this.shapes.sample(); g.add(this.shades.mesh.clone(), this.wake.mesh.clone(), this.spray.mesh.clone(), this.lamps.points.clone()); g.traverse(q => { q.visible = true; }); void o.compile?.(g); }
    for (const b of this.all) {
      const far = b.kind === "dhow" ? reach * 1.7 : reach;
      if (b.draw && b.far > far + 40 && b !== this.boat) { b.draw.dispose(); b.draw = null; b.live = false; this.unsolid(b); n--; }
      // (left somewhere, and nobody by: back at its berth by the time anyone looks)
      if (b.away && !b.lent && b !== this.boat && b.far > 420 && Math.hypot(b.berth.x - me.x, b.berth.z - me.z) > 420) { b.away = false; b.at.set(b.berth.x, 0, b.berth.z); b.rot.setFromAxisAngle(UP, b.berth.yaw); b.live = false; }
      if (!b.draw && b.far < far && n < most) { let nearer = 0; for (const q of this.all) if (q.far < b.far) nearer++; if (nearer < most && this.shapes.ready(b.kind, b.berth.look) && !one) { one = true; b.draw = new BoatDraw(this.shapes, b.kind, b.berth.look); o.scene.add(b.draw.root); n++; } }
      else if (b.draw && n >= most && b !== this.boat && b.far > 60) { let nearer = 0; for (const q of this.all) if (q !== b && q.far < b.far) nearer++; if (nearer >= most) { b.draw.dispose(); b.draw = null; b.live = false; this.unsolid(b); n--; } }
    }
    if (this.fleet?.look(me, this.shapes, one)) one = true; if (this.fleet && !any) any = this.fleet.boats.some(b => b.far < 1100 && b.pilot!.there); this.shapes.turn = !one; if (any || this.shapes.hired) this.shapes.work(o.mobile ? 1.2 : 1.6, real);
  }
  private wakeUp(b: Boat): void { const m = b.model; m.from(b.at, b.rot); m.origin(b.at); b.was.copy(b.at); b.wasRot.copy(b.rot); m.anchor = b.away ? { x: b.at.x, z: b.at.z, yaw: yawOf(b.rot) } : { x: b.berth.x, z: b.berth.z, yaw: b.berth.yaw }; b.live = true; }
  /** something for feet and hands to meet, of those close by */
  private solidOf(b: Boat, me: THREE.Vector3, dt: number): void {
    const want = b.far < 26 && !(b === this.boat && this.phase !== "to" && this.phase !== "none") && !(b === this.jumped && (this.jumpT -= dt) > 0); if (!want) { if (b.body && (b.far > 34 || b === this.boat || b === this.jumped)) this.unsolid(b); return; }
    if (!b.body) { if (this.gap(b, me) < 0.05 && !this.o.player.swimming && me.y < b.at.y + 0.1) return; b.body = { b: this.o.world.addBoxes(SOLID[b.kind].map(([x, y, z, w, h, l]) => ({ pos: { x, y, z }, size: { x: w, y: h, z: l }, yaw: 0 })), { motion: "kinematic", layer: LAYER_VEHICLE, friction: 0.8 }) }; this.o.world.teleport(b.body.b, b.at, b.rot); return; }
    if (dt > 0) this.o.world.moveKinematic(b.body.b, b.at, b.rot, Math.max(dt, 1 / 120));
  }
  private jumped: Boat | null = null; private jumpT = 0;
  private unsolid(b: Boat): void { if (b.body) { this.o.world.remove(b.body.b); b.body = null; } }

  // ---- what's about the hull ------------------------------------------------------------------------------------
  /** in the boat's own frame */
  private local(b: Boat, p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 { return out.copy(p).sub(b.at).applyQuaternion(QI.copy(b.rot).invert()); }
  private world(b: Boat, x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 { return out.set(x, y, z).applyQuaternion(b.rot).add(b.at); }
  /** level, from the hull's side to them; under 0 in it */
  private gap(b: Boat, p: THREE.Vector3): number { const l = this.local(b, p, W), dx = Math.abs(l.x) - b.spec.beam / 2, dz = Math.abs(l.z) - b.spec.length / 2; return dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz); }
  /** half its breadth along it, m: `t` 0 at the stern, 1 at the stem */
  private half(b: Boat, t: number): number { return b.spec.beam * 0.5 * (1 - Math.max(0, (t - 0.45) / 0.55) ** 2.2) * (b.kind === "dhow" ? 1 - 0.8 * Math.max(0, (0.2 - t) / 0.2) ** 1.6 : 1); }
  private readonly lying: Hull & { b: Boat | null } = { b: null, at: V, rot: Q, length: 1, far: 0, draft: 0, ashore: false, half: t => this.half(this.lying.b!, t) * (this.lying.b!.kind === "dhow" ? 0.86 : 0.9) };
  private hullOf(b: Boat): Hull { const h = this.lying; h.b = b; h.at = b.at; h.rot = b.rot; h.length = b.spec.length * 0.96; h.far = b.far; h.draft = b.spec.draft; h.ashore = b.live && b.model.under < 0.35; return h; }
  /** is there anything solid it could touch in the next moment? (its middle over any pier's deck: from under one there's none) */
  private close(b: Boat, dt: number): boolean { const v = b.model.speed * dt + 0.5, on = b.model.speed * 0.95 + 0.5, s = b.spec; return this.o.probe.boxHits(V.set(b.at.x, b.at.y + 2.2, b.at.z), s.beam + v * 2, 4.2, s.length + on * 2, yawOf(b.rot)); }
  /** what those that sail themselves keep clear of: the boats that lie here, yours, you in the water, and whatever else the game says is out there */
  private about(x: number, z: number, r: number, put: (x: number, z: number, vx: number, vz: number, r: number) => void): void {
    for (const q of this.all) if (Math.abs(q.at.x - x) < r && Math.abs(q.at.z - z) < r) put(q.at.x, q.at.z, q === this.boat ? q.model.vel.x : 0, q === this.boat ? q.model.vel.z : 0, q.spec.length / 2 + (q === this.boat ? 5 : 0));
    const p = this.o.player, me = p.character.root.position; if (p.swimming && Math.abs(me.x - x) < r && Math.abs(me.z - z) < r) put(me.x, me.z, 0, 0, 7); this.o.fleet?.others?.(x, z, r, put);
  }
  /** you're stood on it, or in the water by it: it waits */
  private onIt(b: Boat, me: THREE.Vector3): boolean { return b.far < 30 && this.phase === "none" && (this.o.player.swimming ? this.gap(b, me) < 9 : this.gap(b, me) < 0.1 && me.y > b.at.y - 0.4 && me.y < b.at.y + 4); }
  private readonly pool: Fend[] = Array.from({ length: 48 }, () => ({ x: 0, y: 0, z: 0, nx: 0, nz: 0, deep: 0, gap: 0 }));
  /** From inside the hull out to its sides, its bow and its stern: what's come in past them. */
  private feel(b: Boat): void {
    const m = b.model, s = b.spec, n = Math.max(5, Math.round(s.length)), L = s.length; let k = 0; m.origin(V); const base = V.clone();
    for (const [j, h] of FELT[b.kind].entries()) for (let i = 0; i <= n; i++) {
      const t = 0.03 + 0.92 * i / n, z = (t - 0.5) * L, w = this.half(b, t) + 0.07;
      for (const side of [-1, 1]) { D.set(side, 0, 0).applyQuaternion(m.rot); D.y = 0; D.normalize(); W.set(0, h, z).applyQuaternion(m.rot).add(base); const d = this.wall(b, W, D, w, j === 0); if (d === null || k >= this.pool.length) continue; const f = this.pool[k++]!; f.x = W.x + D.x * d; f.y = W.y; f.z = W.z + D.z * d; f.nx = -D.x; f.nz = -D.z; f.deep = Math.min(0.5, w - d) * (4 / n); f.gap = 0; m.fends.push(f); }
      if (i) continue;
      for (const end of [-1, 1]) { D.set(0, 0, end).applyQuaternion(m.rot); D.y = 0; D.normalize(); W.set(0, h, end * L * 0.2).applyQuaternion(m.rot).add(base); const w2 = L * 0.3 + 0.1, ahead = m.ahead * end, far = w2 + (j === 0 && ahead > 2 ? ahead * 0.95 : 0), d = this.wall(b, W, D, far, j === 0); if (d === null || k >= this.pool.length) continue; const f = this.pool[k++]!; f.x = W.x + D.x * d; f.y = W.y; f.z = W.z + D.z * d; f.nx = -D.x; f.nz = -D.z; f.deep = clamp(w2 - d, 0, 0.7); /* (still short of it: it comes in on an easy hand, not at a run) */ f.gap = d > w2 ? d - w2 : 0; m.fends.push(f); }
    }
  }
  /** how far to something solid that way; or (`decks`) to where a pier's deck begins over it, a deck being only there from above */
  private wall(b: Boat, from: THREE.Vector3, dir: THREE.Vector3, far: number, decks: boolean): number | null {
    const d = this.o.probe.cast(from, dir, far); if (d !== null || !decks) return d; const y0 = b.at.y + 0.15, y1 = b.at.y + (b.kind === "dhow" ? 3.3 : 2.5);
    return edgeOf(far, u => { const x = from.x + dir.x * u, z = from.z + dir.z * u, y = this.o.probe.groundY(x, y1, z, y1 - y0); return y !== null && y - this.o.bed(x, z) > 0.5; });
  }
  /** and the other boats: each as long and as round as it is (headed for one, it comes in on an easy hand too) */
  private others(b: Boat): void {
    const v = b.model.vel, on = Math.max(0, b.model.speed * 0.95);
    for (const q of this.hulls) {
      if (q === b || !q.draw || Math.hypot(q.at.x - b.at.x, q.at.z - b.at.z) > (q.spec.length + b.spec.length) / 2 + 1 + on) continue; const hit = nearest(ends(b), ends(q)), deep = b.spec.beam * 0.48 + q.spec.beam * 0.48 - hit.d; if (hit.d < 1e-3) continue;
      const nx = (hit.ax - hit.bx) / hit.d, nz = (hit.az - hit.bz) / hit.d, to = -(v.x * nx + v.z * nz); if (deep <= 0 && (to < 0.8 || -deep > to * 0.95)) continue;
      b.model.fends.push({ x: hit.ax - nx * b.spec.beam * 0.48, y: b.at.y + 0.4, z: hit.az - nz * b.spec.beam * 0.48, nx, nz, deep: Math.max(0, deep), gap: Math.max(0, -deep), vx: q.model.vel.x, vz: q.model.vel.z });
    }
  }
  /** Whoever's steering doesn't run it into a wall: with something solid ahead they ease off, and go astern if it's close. */
  private command(b: Boat, dt: number): void {
    const m = b.model, h = this.hand, s = b.spec; if (!this.steered || this.phase !== "sail") h.throttle = h.steer = 0; let t = h.throttle; const v = m.speed;
    if (this.leaving && this.phase === "sail") { const u = m.ahead; t = clamp(-u * 0.35, -1, 0.6); h.steer *= 0.6; if (v < 1.1) this.alight(); }
    if (v > 1.5 || t > 0.05) {
      const along = v > 1 ? Math.atan2(m.vel.x, m.vel.z) : yawOf(b.rot), need = v * v / (2 * s.top * 0.13) + v * 0.5 + 2.5; D.set(Math.sin(along), 0, Math.cos(along)); let room = Infinity;
      for (const x of [0, -0.45, 0.45]) for (const y of FELT[b.kind]) { W.set(x * s.beam, y, s.length * 0.3).applyQuaternion(b.rot).add(b.at); const d = this.o.probe.cast(W, D, need + s.length * 0.2); if (d !== null) room = Math.min(room, d - s.length * 0.2); }
      const B = this.o.bounds, edge = Math.min(b.at.x - B.x0, B.x1 - b.at.x, b.at.z - B.z0, B.z1 - b.at.z) - 60; if (edge < need && (D.x * (b.at.x - (B.x0 + B.x1) / 2) + D.z * (b.at.z - (B.z0 + B.z1) / 2)) > 0) { room = Math.min(room, Math.max(0, edge)); if (this.struck <= 0) { this.struck = 6; this.o.toast("The edge of the map"); } }
      if (room < need) { const most = Math.max(1.2, Math.sqrt(2 * s.top * 0.13 * Math.max(0, room - 1.2))); t = v > most ? Math.min(t, -clamp((v - most) / 2.5, 0, 1)) : Math.min(t, clamp((most - v) / 2.5, 0.12, 1)); }
    }
    this.struck -= dt; m.helm.throttle = t; m.helm.steer = h.steer;
  }
  private bumps(b: Boat, mine: boolean): void {
    const m = b.model, s = m.slam, k = m.knock; m.slam = m.knock = 0; if (!mine) return;
    if (s > 1.7) { this.world(b, 0, 0, b.spec.length * 0.2, V); const big = clamp((s - 1.4) / 4, 0.1, 1); this.cams.hit(s); this.o.input.rumble(0.55 * big, 0.3 * big, 90 + 90 * big); this.onSound?.("slam", V, big); this.burst(b, big); if (s > 2.6) this.o.splash(V.x, V.z, 0.6 + big, this.o.surface(V.x, V.z, this.o.clock())); }
    if (k > 0.7) { this.cams.hit(k * 1.3); this.o.input.rumble(Math.min(1, k * 0.25), Math.min(0.7, k * 0.16), 140); this.onSound?.("knock", b.at, clamp(k / 6, 0.1, 1)); }
  }

  // ---- on, and off --------------------------------------------------------------------------------------------------
  /** a place to stand by the rail there (the world), or null */
  private footing(b: Boat, side: 1 | -1, z: number): THREE.Vector3 | null {
    const h = b.draw!.shape.board, s = b.at.y; for (const g of [0.36, 0.55, 0.8]) {
      const p = this.world(b, side * (h.half + g), 0, z), y = this.o.probe.groundY(p.x, s + 2.6, p.z, 3.4), q = y ?? (this.o.bed(p.x, p.z) > s - 0.9 ? this.o.bed(p.x, p.z) : null); if (q === null || q < s - 0.35 || q > s + h.rail + 1.0) continue; if (this.o.probe.boxHits(V.set(p.x, q + 1.05, p.z), 0.4, 1.4, 0.4, yawOf(b.rot))) continue; return p.setY(q);
    } return null;
  }
  /** how it can be got onto from where they are, or null */
  private how(b: Boat, me: THREE.Vector3): "pier" | "deck" | "water" | null {
    const p = this.o.player, l = this.local(b, me, V), h = b.draw!.shape.board; if (Math.abs(l.x) < b.spec.beam * 0.45 && Math.abs(l.z) < b.spec.length * 0.42 && l.y > h.floor - 0.3 && !p.swimming) return "deck";
    if (p.swimming || p.waterDepth > 0.3 || me.y < b.at.y - 0.25) return "water"; const sd: 1 | -1 = l.x > 0 ? 1 : -1; for (const side of [sd, -sd] as (1 | -1)[]) for (const z of CROSS[b.kind]) { const f = this.footing(b, side, z); if (f && Math.hypot(f.x - me.x, f.z - me.z) < 4.5 && Math.abs(f.y - me.y) < 0.6) return "pier"; } return null;
  }
  /** Asked to get on: walk (or swim) to where that's done from. */
  begin(b: Boat): void {
    const p = this.o.player, me = p.character.root.position, how = this.phase === "none" && b.draw?.ready && !p.active ? this.how(b, me) : null; if (!how) return; if (!b.live) this.wakeUp(b); this.boat = b; this.from = how; this.phase = "to"; this.toT = 0; this.held = null; this.way.length = 0; const l = this.local(b, me, new THREE.Vector3());
    if (how === "pier") { let best = 1e9; for (const side of [1, -1] as const) for (const z of CROSS[b.kind]) { const f = this.footing(b, side, z); if (!f) continue; const d = Math.hypot(f.x - me.x, f.z - me.z); if (d < best) { best = d; this.side = side; this.cross = z; } } this.way.push(new THREE.Vector3(this.side * (b.draw!.shape.board.half + 0.36), 0, this.cross)); }
    else if (how === "water") {
      this.skipper = this.make(b); const L = b.spec.length / 2, w = b.spec.beam / 2 + 0.8, sd: 1 | -1 = l.x > 0 ? 1 : -1; this.side = sd; const e = this.skipper.climb(sd);
      if (e.out[0]) { /* (from off an end: round the corner of it, clear of its side, and along) */ const out = b.spec.beam / 2 + 0.9; if (Math.abs(l.x) < out) { if (Math.abs(l.z) < L) this.way.push(new THREE.Vector3(sd * out, 0, l.z)); else this.way.push(new THREE.Vector3(sd * out, 0, Math.sign(l.z) * (L + 0.4))); } this.way.push(new THREE.Vector3(sd * out, 0, e.at[2] + Math.sign(l.z - e.at[2]) * 0.8), new THREE.Vector3(e.at[0] + e.out[0] * 0.85, 0, e.at[2])); } else { if (l.z > -L) this.way.push(new THREE.Vector3(sd * w, 0, Math.min(l.z, -L * 0.5)), new THREE.Vector3(sd * w, 0, -L - 0.7)); this.way.push(new THREE.Vector3(e.at[0], 0, e.at[2] - 0.55)); }
    }
  }
  private make(b: Boat): Skipper { const s = new Skipper(this.o.player.character, b.spec, b.draw!.shape); s.place(b.at, b.rot); s.onFoot = (at, ashore) => this.onSound?.("step", at, ashore ? 0.5 : 0.7); return s; }
  private walkUp(dt: number, me: THREE.Vector3): void {
    const b = this.boat!, p = this.o.player; this.toT += dt; this.wish.set(0, 0); if (p.active || p.gettingUp > 0 || !b.draw) { this.phase = "none"; this.boat = null; return; }
    const wet = this.from === "water", close = wet ? 0.45 : 0.2; while (this.way.length) { const t = this.world(b, this.way[0]!.x, 0, this.way[0]!.z, V), dx = t.x - me.x, dz = t.z - me.z, d = Math.hypot(dx, dz); if (d > (this.way.length > 1 ? 0.7 : close)) { const k = Math.min(1, 0.35 + d * 0.8) / d; this.wish.set(dx * k, dz * k); break; } this.way.shift(); }
    if (this.way.length && this.toT < 20) return; if (this.way.length && Math.hypot(this.wish.x, this.wish.y) > 0) { const t = this.world(b, this.way[this.way.length - 1]!.x, 0, this.way[this.way.length - 1]!.z, V); if (Math.hypot(t.x - me.x, t.z - me.z) > 1.4) { this.phase = "none"; this.boat = null; return; } }
    this.stepAboard(b);
  }
  private stepAboard(b: Boat): void {
    const { player, world, follow } = this.o, s = this.skipper = this.make(b); this.unsolid(b); const l = this.local(b, player.character.root.position, V);
    // (the way they stand is read before their body's given over)
    if (this.from === "deck") s.walkIn(); else if (this.from === "water") s.climbOn(l.x >= 0 || !b.draw!.shape.climb.out[0] ? 1 : -1); else s.stepOn(this.side, this.cross);
    for (const part of player.rag.ragdoll.parts) { world.setLayer(part.body, LAYER_GHOST); world.bodies.DeactivateBody(part.body.GetID()); } if (player.swimming) player.swim.leave(); player.move.vx = player.move.vz = 0;
    this.phase = "on"; this.leaving = false; this.hand.throttle = this.hand.steer = 0; this.wasV = 0; this.push = this.heave = 0; this.wasVy = 0; this.lit = null; this.cams.view = "chase"; this.toRide(b); this.chest.k = 0; this.chestAt(); this.ride.person = this.chest; this.cams.begin(follow.view(), this.ride);
  }
  /** Straight to the helm, wherever they are (a playtest's). */
  take(b: Boat): void {
    const { player, world, follow } = this.o; if (this.aboard || !b.draw?.ready) return; if (!b.live) this.wakeUp(b); this.boat = b; this.skipper = this.make(b); this.unsolid(b); for (const part of player.rag.ragdoll.parts) { world.setLayer(part.body, LAYER_GHOST); world.bodies.DeactivateBody(part.body.GetID()); } if (player.swimming) player.swim.leave(); this.toRide(b); this.cams.begin(follow.view(), this.ride); this.sail(b);
  }
  private sail(b: Boat): void { this.phase = "sail"; b.model.anchor = null; b.model.running = true; b.away = true; this.wake.clear(); this.simT = this.o.clock(); this.skipper!.atHelm(); this.ride.person = null; this.cams.set(this.o.options.get("gameplay.boatView")); if (this.cams.view === "chase") this.cams.idleNow(); this.onSound?.("start", b.at, 1); this.hintT = 0; this.hintKey = ""; }
  private alight(): void {
    const b = this.boat!, me = b.at; this.leaving = false; b.model.anchor = { x: me.x, z: me.z, yaw: yawOf(b.rot) }; let best: { p: THREE.Vector3; side: 1 | -1; z: number; d: number } | null = null;
    for (const side of [1, -1] as const) for (const [i, z] of CROSS[b.kind].entries()) { const p = this.footing(b, side, z); if (!p) continue; const dry = p.y > b.at.y + 0.05, d = i * 0.3 + (dry ? 0 : 3) + Math.abs(p.y - b.at.y - b.draw!.shape.board.rail) * 0.3; if (!best || d < best.d) best = { p, side, z, d }; }
    // (a drop of more than a stride is jumped, not stepped)
    if (best && best.p.y < b.at.y + b.draw!.shape.board.rail - 0.95) best = { ...best, p: best.p, d: 99 }; this.side = best?.side ?? 1; this.cross = best?.z ?? CROSS[b.kind][0]!; this.ashore = best && best.d < 99 ? best.p : null; if (b.model.running) this.onSound?.("stop", b.at, 1); b.model.running = false; this.phase = "off"; this.skipper!.stepOff(this.side, this.ashore, this.cross); this.cams.set("chase"); this.chest.k = 1; this.ride.person = this.chest;
  }
  /** lying still, over water enough, on a boat with room to stand and cast */
  get fishable(): boolean { const b = this.boat; return this.phase === "sail" && !this.leaving && !!b && !!FISHES[b.kind] && b.model.speed < 1.6 && b.model.aground < 0.1 && this.o.bed(b.at.x, b.at.z) < -1.1; }
  /** told as they leave the helm to fish */ onFish: (() => void) | null = null;
  private goFish(): void {
    const b = this.boat!, f = FISHES[b.kind]!, y = f.at[1] || b.draw!.shape.board.floor, look = V.set(0, 0, -1).applyQuaternion(this.cams.quat), seen = Math.atan2(look.x, look.z) - yawOf(b.rot), at = Math.atan2(Math.sin(seen), Math.cos(seen)), /* (out over the side: not across its own bow, and where there's water for it) */ side = Math.abs(at) < 0.9 ? (at < 0 ? -1.35 : 1.35) : at, open = (a: number): boolean => [9, 16, 23, 30].every(d => { const w = a + yawOf(b.rot), x = b.at.x + Math.sin(w) * d, z = b.at.z + Math.cos(w) * d; return this.o.bed(x, z) < -0.8 && this.o.probe.groundY(x, 4, z, 3.7) === null; }), yaw = b.kind === "dhow" ? 1.5 : !open(side) && open(-side) ? -side : side; b.model.anchor = { x: b.at.x, z: b.at.z, yaw: yawOf(b.rot) }; if (b.model.running) this.onSound?.("stop", b.at, 1); b.model.running = false; this.phase = "fish"; this.say(null); this.dial.update(0, null); this.skipper!.toFish([f.at[0], y, f.at[2]], yaw); this.decked.yaw = yaw + yawOf(b.rot);
    this.decked.box.set(f.box[0], f.box[1] || y, f.box[2]); this.o.follow.takeOver(this.cams.shown()); this.cams.leave(); this.learn("fish"); this.onFish?.();
  }
  private readonly decked = { at: new THREE.Vector3(), rot: new THREE.Quaternion(), ready: false, yaw: 0, box: new THREE.Vector3(), turn: (yaw: number): void => { if (this.phase === "fish" && this.boat) this.skipper!.faceTo(yaw - yawOf(this.boat.rot)); }, done: (): void => { if (this.phase !== "fish") return; this.phase = "back"; this.skipper!.fromFish(); this.chest.k = 1; this.chestAt(); this.ride.person = this.chest; this.cams.begin(this.o.follow.view(), this.ride); } };
  /** the deck they're fishing from, or null */
  get deck(): Boats["decked"] | null { const b = this.boat, d = this.decked; if (this.phase !== "fish" || !b) return null; d.at.copy(b.at); d.rot.copy(b.rot); d.ready = !this.skipper!.busy || this.skipper!.through >= 1; return d; }
  /** The end of getting off: they have their body back. */
  private stand(b: Boat): void {
    const { player, world, follow } = this.o, h = b.draw!.shape.board, yaw = yawOf(b.rot) + this.side * Math.PI / 2, at = player.character.root.position.clone(); /* (into the water: off the rail from where they stand on it, the boat no wall to them till they're clear) */ if (this.ashore) at.y = this.ashore.y + 0.02; else { at.y = Math.max(at.y, this.world(b, this.side * h.half, h.rail, this.cross).y + 0.03); this.jumped = b; this.jumpT = 0.9; }
    for (const part of player.rag.ragdoll.parts) world.setLayer(part.body, LAYER_FOLLOW); player.respawn(at, yaw); player.character.root.position.copy(at); player.character.root.visible = true; if (!this.ashore) { player.move.vx = Math.sin(yaw) * 2.4; player.move.vz = Math.cos(yaw) * 2.4; }
    follow.takeOver(this.cams.shown()); this.cams.leave(); this.phase = "none"; this.boat = null; this.skipper = null; this.ashore = null; this.dial.update(0, null); this.say(null);
  }
  /** Being moved elsewhere (a teleport): the body back, the boat left where it is. */
  abandon(): void {
    if (this.phase === "to") { this.phase = "none"; this.boat = null; return; } if (this.phase === "none") return; const b = this.boat!, { player, world } = this.o; for (const part of player.rag.ragdoll.parts) world.setLayer(part.body, LAYER_FOLLOW); player.character.root.visible = true;
    b.model.running = false; b.model.anchor = { x: b.at.x, z: b.at.z, yaw: yawOf(b.rot) }; this.cams.leave(); this.phase = "none"; this.boat = null; this.skipper = null; this.dial.update(0, null); this.say(null); this.wake.clear();
  }

  private aboardFrame(b: Boat, dt: number): void {
    const m = b.model, s = this.skipper!, g = this.going, e = (r: number) => 1 - Math.exp(-dt * r); if (dt > 0) { this.push += ((m.ahead - this.wasV) / dt - this.push) * e(4); this.heave += ((m.vel.y - this.wasVy) / dt - this.heave) * e(18); } this.wasV = m.ahead; this.wasVy = m.vel.y;
    g.ahead = m.ahead; g.turning = m.turning; g.heave = this.heave; g.push = this.push; g.planing = m.planing; g.steer = m.drive; g.heel = m.heel; s.place(b.at, b.rot); const more = s.update(dt, g); b.wheel = s.turned; const yaw = yawOf(b.rot); this.o.player.move.heading = yaw;
    if (!more) { if (this.phase === "on" || this.phase === "back") this.sail(b); else if (this.phase === "off") this.stand(b); }
    this.feelIt(dt, m);
  }
  private feelIt(dt: number, m: BoatModel): void { if (this.phase !== "sail" || (this.rumbleT -= dt) > 0 || dt <= 0) return; this.rumbleT = 0.09; const v = m.speed / m.s.top, strong = 0.1 * m.revs * m.revs + clamp(Math.abs(this.heave) * 0.012, 0, 0.3) * v, weak = 0.05 + 0.1 * m.revs + 0.3 * m.aground; if (m.running && (strong > 0.02 || m.revs > 0.03)) this.o.input.hum(Math.min(0.5, strong), Math.min(0.5, weak), 160); }

  // ---- seen ----------------------------------------------------------------------------------------------------------
  private toRide(b: Boat): void { const r = this.ride, m = b.model; r.at.copy(b.at); r.rot.copy(b.rot); r.yaw = yawOf(b.rot); r.speed = m.ahead; r.turning = m.turning; r.push = this.push; }
  private chestAt(): void { const h = this.o.player.character.bone("pelvis"); if (h) h.getWorldPosition(this.chest.at); else this.chest.at.copy(this.o.player.character.root.position); this.chest.at.y += 0.35; }
  /** The camera, `dt` real seconds on; false: not the boats'. */
  view(dt: number, camera: THREE.PerspectiveCamera): boolean {
    const b = this.boat; if (!b || !this.aboard || this.phase === "fish") return false; const c = this.cams, r = this.ride, s = this.skipper!; this.toRide(b); s.head(r.head); const opt = this.o.options; c.shake = COMFORT.shake; c.setting = opt.get("display.fov"); c.widen = COMFORT.widen;
    if (this.phase === "sail") { const want = opt.get("gameplay.boatView"); if (want !== c.view) c.set(want); r.person = null; }
    else { this.chestAt(); const u = s.through; this.chest.k = this.phase === "on" || this.phase === "back" ? smooth(0.45, 1, u) : 1 - smooth(0, 0.55, u); r.person = this.chest; }
    c.update(dt, r, SEEN[b.kind]); camera.position.copy(c.pos); camera.quaternion.copy(c.quat); if (Math.abs(camera.fov - c.fov) > 0.01) { camera.fov = c.fov; camera.updateProjectionMatrix(); } return true;
  }
  /** The dial, and a word of help. `shown`: nothing else is over the game. */
  display(dt: number, shown: boolean, unit: SpeedUnit): void {
    this.pad.off = this.phase === "sail" && !this.leaving; this.pad.fish = this.fishable;
    const on = this.phase === "sail" && shown, b = this.boat; if (!on || !b) { if (!this.dial.el.hidden) this.dial.update(dt, null); this.say(null); return; }
    const v = b.model.speed * (unit === "mph" ? 2.236936 : 3.6), g = this.gauge; g.exact = v; g.shown = Math.round(v); g.unit = unit; g.revs = b.model.running ? 0.12 + 0.74 * b.model.revs : 0; const e = b.model.engine; g.gear = this.leaving ? "STOP" : e > 0.04 ? "F" : e < -0.04 ? "R" : "N"; g.top = b.kind === "dhow" ? (unit === "mph" ? 20 : 40) : unit === "mph" ? 80 : 120; this.dial.update(dt, g); this.hints(dt, b);
  }
  private readonly gauge = { shown: 0, exact: 0, unit: "kmh" as SpeedUnit, gear: "N", revs: 0, top: 120 };
  private learn(k: string): void { if ((this.learned[k] ?? 0) >= 9) return; const was = this.learned[k] ?? 0; if (k === "go" || k === "steer" || k === "back") { if (this.clock - (this.last[k] ?? -99) < 8) return; this.last[k] = this.clock; } this.learned[k] = was + 1; try { localStorage.setItem("boats-learned", JSON.stringify(this.learned)); } catch { /* (not kept) */ } }
  private readonly last: Record<string, number> = {};
  private readonly told = new Set<string>(); private wayT = 0;
  private hints(dt: number, b: Boat): void {
    const kind = this.o.input.lastDevice, i = (p: Parameters<typeof handIcon>[0], k: string, t: string) => (kind === "controller" ? handIcon(p) : kind === "touch" ? `<b>${t}</b>` : `<kbd>${k}</kbd>`), fresh = (k: string, n = 2) => (this.learned[k] ?? 0) < n, v = b.model.speed; let key = "", say = "";
    if (b.model.aground > 0.35 && v < 1) { key = "sand"; say = `On the sand: ${i("LT", "S", "Astern")} backs it off`; } else if (fresh("go") && !this.told.has("go")) { key = "go"; say = `${i("RT", "W", "Gas")} goes, ${i("LT", "S", "Astern")} slows it and goes astern`; } else if (fresh("view", 1) && v > 4 && kind !== "touch" && !this.told.has("view")) { key = "view"; say = `${i("Touchpad", "V", "View")} changes the view`; } else if (fresh("fish", 1) && !this.told.has("fish") && this.fishable && this.clock - (this.last.go ?? 0) > 5) { key = "fish"; say = `${i("X", "F", "Fish")} casts a line from here`; } else if (fresh("off", 1) && !this.told.has("off") && v < 1.5 && this.clock - (this.last.go ?? 0) > 12) { key = "off"; say = `${i("Y", "E", "Get off")} gets you off: onto a pier, a beach, or into the water`; }
    // (each is let go of after a few seconds, the first sooner once he's under way, and not said again on this trip)
    if (key !== this.hintKey) { this.hintKey = key; this.hintT = this.wayT = 0; } this.hintT += dt; if (v > 1.5) this.wayT += dt; if (key && key !== "sand" && (this.hintT > 9 || (key === "go" && this.wayT > 3))) this.told.add(key);
    this.say(say && this.o.options.get("controls.hints") && this.hintT > 0.5 && !this.told.has(key) ? say : null);
  }
  private say(html: string | null): void { const k = `${this.o.input.lastDevice === "controller" ? handKind() : ""}${html ?? ""}`; if (k === this.hinted) return; this.hinted = k; this.hint.hidden = !html; if (html) this.hint.innerHTML = html; }

  // ---- the water it moves -----------------------------------------------------------------------------------------------
  private trail(dt: number): void {
    const mine = this.aboard ? this.boat : null; if (mine?.draw) this.foam(mine, dt, this.wake, this.owed, this.o.mobile ? 0.45 : 1); else this.wake.update(dt, null, null);
    for (const b of this.all) if (b.lent && b.draw?.ready) { if (!b.trail) { if (Math.hypot(...b.lent.v) < 1) continue; b.trail = { wake: new Wake(this.o.mobile ? 14 : 24, (x, z) => this.o.surface(x, z, this.o.clock())), owed: { mist: 0, jet: 0 } }; this.o.scene.add(b.trail.wake.mesh); } this.foam(b, dt, b.trail.wake, b.trail.owed, b.far < 90 ? (this.o.mobile ? 0.2 : 0.6) : 0); }
    // (the others': coarser, no drops but close by, and further off looked after every third frame)
    if (this.fleet) for (const b of this.fleet.boats) { const p = b.pilot!; if (!b.draw?.ready) continue; const w = this.fleet.trail(b); if (!w) continue; p.tick++; p.late += dt; if (b.far > 170 && p.tick % 3) continue; this.foam(b, p.late, w, p.owed, b.far < 80 ? (this.o.mobile ? 0.15 : 0.45) : 0); p.late = 0; }
    if (this.fleet) for (const b of this.fleet.big) if (b.draw) { const w = this.fleet.trail(b); if (w) this.foam(b, dt, w, b.pilot!.owed, b.far < 90 ? (this.o.mobile ? 0.3 : 0.8) : 0); }
  }
  private foam(b: Boat, dt: number, wake: Wake, owed: { mist: number; jet: number }, much: number): void {
    const m = b.live ? b.model : this.afar(b), w = this.wash, s = b.spec, f = V.set(0, 0, 1).applyQuaternion(b.rot), h = Math.hypot(f.x, f.z) || 1; w.dx = f.x / h; w.dz = f.z / h;
    const z = b.kind === "jetski" ? -1.75 : -s.length * 0.5; w.x = b.at.x + w.dx * z; w.z = b.at.z + w.dz * z; w.speed = m.ahead; w.width = b.kind === "dhow" ? 2.4 : s.beam * (0.75 + 0.2 * m.planing); w.churn = Math.abs(m.engine) * m.bite; w.planing = m.planing; w.wet = clamp(m.wet, 0, 1) * 0.5 + 0.5 * m.bite;
    wake.update(dt, w, b.far > 90 && b.pilot ? null : (i, side, out) => {
      // (along the waterline from the stem aft; planing, only the after half is in the water)
      const u = i / (RIM_POINTS - 1), start = 0.93 - 0.44 * m.planing, t = start - u * (start - 0.02), z1 = (t - 0.5) * s.length, x = side * this.half(b, t) * (b.kind === "dhow" ? 0.8 : 0.86); W.set(x, 0, z1).applyQuaternion(b.rot).add(b.at); AT2.set(W.x, W.z); out.copy(AT2); return smooth(0, 0.12, u) * (1 - 0.35 * u) * (1 - smooth(0.86, 1, u));
    });
    if (dt <= 0 || much <= 0) return; const v = Math.abs(m.ahead), sea = (x: number, z: number) => this.o.surface(x, z, this.o.clock()), r = Math.random;
    // thrown off the bow either side: low sheets, and a mist over them that the wind of its going carries aft
    if (v > 3.2 && b.kind !== "dhow" || v > 4) {
      owed.mist += dt * much * clamp((v - 2.5) * 3.4, 0, 46) * (0.4 + 0.6 * m.wet) * (1 + Math.abs(m.turning) * 0.8); while (owed.mist >= 1) {
        owed.mist--; const side = r() < 0.5 + 0.35 * clamp(-m.turning, -1, 1) ? 1 : -1, t = 0.86 - 0.42 * m.planing - r() * 0.12, x = side * this.half(b, t) * 0.92; W.set(x, 0, (t - 0.5) * s.length).applyQuaternion(b.rot).add(b.at); const out = (0.16 + 0.12 * r()) * v, along = (0.5 + 0.2 * r()) * m.ahead, up = (0.08 + 0.12 * r()) * v, size = s.beam * (0.08 + 0.13 * r()), fine = r();
        this.spray.throw(W.x, sea(W.x, W.z) + 0.05, W.z, w.dz * side * out + w.dx * along, up, -w.dx * side * out + w.dz * along, size * (0.75 + fine), 0.5 + 2.4 * fine, 0.5 + 0.26 * (1 - fine), 0.55 + 0.6 * r());
      }
    }
    // the jet's own tail, or the screw's boil
    if (m.engine > 0.25 && v > 4 && b.kind !== "dhow") { const jet = b.kind === "jetski"; owed.jet += dt * much * (jet ? 34 : 12) * m.engine * m.bite; while (owed.jet >= 1) { owed.jet--; const k = r(), side = (r() - 0.5) * 0.35 - m.drive * 0.3; this.spray.throw(w.x, sea(w.x, w.z) + 0.08, w.z, w.dx * v * (0.35 + 0.2 * k) + w.dz * side * 4, (jet ? 0.13 : 0.06) * v * (0.7 + 0.6 * k), w.dz * v * (0.35 + 0.2 * k) - w.dx * side * 4, (jet ? 0.16 : 0.2) + 0.16 * k, 0.9 + 1.6 * k, 0.4, 0.6 + 0.5 * r()); } }
  }
  /** the gulls: behind the nearest dhows out fishing, and yours once you've some way on */
  private birds(dt: number, eye: THREE.Vector3): void {
    if (!this.gulls) return; const l = this.fed; l.length = 0; const add = (b: Boat, v: number) => { const q = this.feds.get(b) ?? { key: b, to: { at: b.at, yaw: 0, v: 0 }, far: 0 }; this.feds.set(b, q); q.to.yaw = Math.atan2(2 * (b.rot.x * b.rot.z + b.rot.w * b.rot.y), 1 - 2 * (b.rot.x ** 2 + b.rot.y ** 2)); q.to.v = v; q.far = b.at.distanceTo(eye); l.push(q); };
    if (this.aboard && this.boat?.kind === "dhow" && this.sailing > 25) add(this.boat, this.boat.model.ahead); this.sailing = this.aboard && this.boat?.kind === "dhow" && this.boat.model.ahead > 1 ? this.sailing + dt : this.aboard ? this.sailing : 0;
    for (const b of this.fleet!.boats) if (b.kind === "dhow" && b.draw?.ready && b.at.distanceTo(eye) < 330) add(b, b.pilot!.v); l.sort((a, b) => a.far - b.far); const h = this.o.fleet!.now().hour; this.gulls.update(dt, l, eye, h > 5.6 && h < 18.2);
  }
  private readonly feds = new Map<Boat, { key: Boat; to: Fed; far: number }>(); private readonly fed: { key: Boat; to: Fed; far: number }[] = []; private sailing = 0;
  /** one that's not on its own water, as its wake takes it */
  private afar(b: Boat): typeof this.stood { const s = this.stood, v = b.lent ? Math.hypot(b.lent.v[0], b.lent.v[2]) : b.pilot!.v; s.ahead = s.speed = v; s.turning = b.pilot?.turning ?? 0; s.planing = b.spec.hump ? clamp((v / b.spec.hump - 1.05) / 0.9, 0, 1) : 0; s.engine = clamp(v / b.spec.top + 0.1, 0, 0.9); return s; }
  private readonly stood = { ahead: 0, speed: 0, turning: 0, planing: 0, engine: 0, bite: 1, wet: 1, drive: 0 };
  /** down hard: water out from under it on both sides */
  private burst(b: Boat, k: number): void { const n = Math.round((this.o.mobile ? 6 : 14) * (0.4 + k)), m = b.model; for (let i = 0; i < n; i++) { const side = i % 2 ? 1 : -1, t = 0.45 + Math.random() * 0.35; W.set(side * this.half(b, t), 0, (t - 0.5) * b.spec.length).applyQuaternion(b.rot).add(b.at); D.set(side, 0, 0).applyQuaternion(b.rot); const out = (1.6 + 3 * Math.random()) * (0.6 + k); this.spray.throw(W.x, this.o.surface(W.x, W.z, this.o.clock()) + 0.05, W.z, D.x * out + m.vel.x * 0.7, (1 + 2 * Math.random()) * (0.6 + k), D.z * out + m.vel.z * 0.7, 0.16 + 0.24 * Math.random(), 0.6 + 1.5 * Math.random(), 0.5, 0.6 + 0.5 * Math.random()); } }

  /** as it's heard from the camera (null: aboard none) */
  heard(camera: THREE.Camera): BoatHeardFrom | null {
    const mine = this.aboard, b = mine ? this.boat : this.passing(); if (!b) return null; const m = b.live ? b.model : this.stood, h = this.ears, e = V.set(0, 0.4, -b.spec.length * 0.35).applyQuaternion(b.rot).add(b.at).sub(camera.position); h.kind = b.kind; h.far = e.length(); h.side = e.applyQuaternion(Q.copy(camera.quaternion).invert()).x / Math.max(1, h.far); h.passing = !mine; h.running = !b.live || b.model.running; h.revs = b.live ? b.model.revs : m.engine; h.load = Math.abs(m.engine); h.speed = Math.abs(m.speed); h.top = b.spec.top; h.planing = m.planing; h.wet = m.bite; h.turning = Math.abs(m.turning); return h;
  }
  /** the one of the others that's heard: the nearest under way (the one that was, till another's well nearer) */
  private passing(): Boat | null { let best: Boat | null = null, d = 150; if (this.fleet) for (const b of this.fleet.boats) { const far = b.far * (b === this.was ? 0.7 : 1); if (b.draw?.ready && b.pilot!.v > 0.6 && far < d) { d = far; best = b; } } if (this.fleet) for (const b of this.fleet.big) if (b.draw && b.far * 0.6 < d) { d = b.far * 0.6; best = b; } if (best && !best.live) this.afar(best); return this.was = best; }
  private was: Boat | null = null;
  private readonly ears: BoatHeardFrom = { kind: "skiff", far: 5, side: 0, running: false, revs: 0, load: 0, speed: 0, top: 10, planing: 0, wet: 1, turning: 0 };
}
export const yawOf = (q: THREE.Quaternion): number => Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
interface Seg { ax: number; az: number; bx: number; bz: number }
function ends(b: Boat): Seg { const y = yawOf(b.rot), h = (b.spec.length - b.spec.beam) / 2, s = Math.sin(y) * h, c = Math.cos(y) * h; return { ax: b.at.x - s, az: b.at.z - c, bx: b.at.x + s, bz: b.at.z + c }; }
/** Out along a line `far` long: where what's `over` it begins (0: it's under it already), or null. */
export function edgeOf(far: number, over: (u: number) => boolean): number | null { if (!over(far)) return null; if (over(0)) return 0; let a = 0, b = far; for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (over(m)) b = m; else a = m; } return a; }
/** the nearest points of two level lines */
export function nearest(p: Seg, q: Seg): { ax: number; az: number; bx: number; bz: number; d: number } {
  const ux = p.bx - p.ax, uz = p.bz - p.az, vx = q.bx - q.ax, vz = q.bz - q.az, wx = p.ax - q.ax, wz = p.az - q.az, a = ux * ux + uz * uz, b = ux * vx + uz * vz, c = vx * vx + vz * vz, d = ux * wx + uz * wz, e = vx * wx + vz * wz, den = a * c - b * b;
  let s = den > 1e-6 ? clamp((b * e - c * d) / den, 0, 1) : 0.5, t = c > 1e-9 ? clamp((b * s + e) / c, 0, 1) : 0; s = a > 1e-9 ? clamp((b * t - d) / a, 0, 1) : 0; t = c > 1e-9 ? clamp((b * s + e) / c, 0, 1) : 0;
  const ax = p.ax + ux * s, az = p.az + uz * s, bx = q.ax + vx * t, bz = q.az + vz * t; return { ax, az, bx, bz, d: Math.hypot(ax - bx, az - bz) };
}
