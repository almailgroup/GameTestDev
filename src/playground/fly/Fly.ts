import * as THREE from "three";
import type { Firing } from "../../world/real/military/Firing";
import { ENV } from "../../world/env/shared";
import type { Controls, Input } from "../../engine/core/Input";
import type { FollowCamera } from "../../engine/core/FollowCamera";
import { COMFORT } from "../../engine/core/FollowCamera";
import type { Options, SpeedUnit } from "../../engine/core/options";
import { Crew } from "../../engine/flight/crew";
import { IDLE, type Broke } from "../../engine/flight/FlightModel";
import { cueFor, onto, takeoffFlaps, type Cue, type Strip } from "../../engine/flight/pilot";
import { wrap } from "../../engine/flight/law";
import { LAYER_FOLLOW, LAYER_GHOST, type PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import type { Player } from "../../engine/player/Player";
import { AIRFIELD } from "../../world/real/airfield/data";
import { FIELD_BOX } from "../../world/real/airfield/near";
import { basePaved } from "../../world/real/military/base/ground";
import type { Planes } from "../../world/real/airfield/Planes";
import type { Plane } from "../../world/real/airfield/ops";
import type { PlaneHeardFrom } from "../../engine/audio/OwnPlane";
import type { JetHeardFrom } from "../../engine/audio/OwnJet";
import { handIcon, handKind } from "../ui/padIcons";
import { Flown as Drawn, flownFrom } from "./Flown";
import { over, rideOf, type Ride } from "./types";
import { FlightDeck } from "./FlightDeck";
import { InnerView } from "../../engine/core/innerView";
import { Captain } from "./Captain";
import { Displays, type Told } from "./Displays";
import { compass, FlightHud, type Shown } from "./FlightHud";
import { jetTrails, trailStrength, Vapour } from "./Vapour";
import { GlassHud, type GlassTold } from "./GlassHud";
import type { FlownJet, JetStand, StoodJet } from "./hangar";
import type { JetPose } from "../../world/real/military/jetModel";
import { PlaneCams, VIEW_NAMES, type Flown, type PlaneView } from "./PlaneCams";

/**
 * The player at the controls of an airliner, or of one of the air force's: up to any of them on its stand, in at the front
 * door (or up into the cockpit), off the stand, up, round the country, down on a runway and out again. The flying itself is engine/flight's; here it's tied to the game: the
 * plane taken from the airport's own traffic (ops.ts) and given back, the thumbs read, the cameras, the display, what
 * it can hit, and a gentle way on after it has.
 */
export interface FlyOptions {
  scene: THREE.Scene; stage: HTMLElement; input: Input; player: Player; follow: FollowCamera; world: PhysicsWorld; planes: Planes; options: Options;
  /** the air force's planes, once they're there, and the runways of their base */
  jets?(): JetStand | null; strips?: readonly Strip[];
  toast(t: string): void;
  /** a warplane's weapons (world/real/military/Firing.ts) */
  arms?(): Firing | null;
  /** the ground's (or the sea's) height, and whether that's sea; nothing under a plane's wheels is higher than its top */
  heightAt(x: number, z: number): number; seaAt(x: number, z: number): boolean;
  /** something solid that stands there along a ray (m to it), or null */
  cast(from: THREE.Vector3, dir: THREE.Vector3, far: number): number | null;
  /** the wind on the ground, m/s, and how wet it is */
  air(): { wet: number; damp: number; windX: number; windZ: number };
  /** the map's edges */
  bounds: { x0: number; x1: number; z0: number; z1: number };
  /** the world made ready round there (resolves when it can be seen) */
  ready(x: number, z: number): Promise<void>;
  /** where somebody can stand by (x, z), or null: dry, open ground */
  footing(x: number, y: number, z: number, yaw: number): THREE.Vector3 | null;
  mobile: boolean;
  /** the time of day, 0 … 24 */
  hour?(): number;
  /** have these things' shaders made, on the side */
  prepare?(things: THREE.Object3D[]): Promise<void>;
}
type Phase = "none" | "in" | "fly" | "out" | "moving" | "broken";
/** about where the hands are (the flight deck's frame) */
const LAP = new THREE.Vector3(0.53, -0.45, 0.42);
/** how much of the sky's light gets in to them */
const SKY = 0.55;
const KNOB = new THREE.Vector3(), ENGINES = new THREE.Vector3(), BACK = new THREE.Quaternion();
const REST = 0.04, D = Math.PI / 180, clamp = THREE.MathUtils.clamp;
const WHY: Record<Broke, string> = { hard: "That was too hard a landing", "gear up": "Down without its wheels", wing: "A wing touched the ground", tail: "The tail touched the ground", nose: "Nose first", sea: "Down in the sea", struck: "It hit something" };

export class Fly {
  readonly crew: Crew;
  readonly cams = new PlaneCams();
  readonly hud: FlightHud;
  readonly strips: Strip[] = [];
  phase: Phase = "none";
  plane: Plane | null = null;
  /** what kind it is */
  ride: Ride = rideOf("dc10");
  /** drawn: between the model's last two steps */
  readonly at = new THREE.Vector3();
  readonly rot = new THREE.Quaternion();
  private readonly from = { at: new THREE.Vector3(), rot: new THREE.Quaternion() };
  private near: Plane | StoodJet | null = null;
  /** the warplane it is, if it's one: whose it is, what's written on its glass; its canopy open 0 … 1 */
  private war: StoodJet | null = null; private glass: GlassHud | null = null; private canopy = 0; private readonly grey = document.createElement("div"); private greyed = 0;
  private deck: FlightDeck | null = null; private captain: Captain | null = null; private leverT = 9; private leverWas = 0;
  private readonly vapour: Vapour;
  /** the plane as it's drawn from outside, its wing at work; `ready`: its shaders are, too */
  readonly drawn: Drawn; private drawnReady = false;
  private readonly prompt = document.createElement("div");
  private readonly dark = document.createElement("div");
  private readonly card = document.createElement("div");
  private promptKey = ""; private cardKey = "";
  private shade = 0; private shadeTo = 0; private shadeIn = 0.4; private shadeOut = 0.6;
  private then: (() => void | Promise<void>) | null = null;
  private busyDark = false;
  private lights = true;
  private struckT = 0;
  private wasV = 0; private push = 0;
  private flew = false;
  private touchSeen: unknown = null;
  private touchT = 0;
  private groundT = 0; private soft = 0;
  private readonly flown: Flown = { at: this.at, rot: this.rot, yaw: 0, path: 0, roll: 0, speed: 0, vel: new THREE.Vector3(), onGround: true, rough: 0, push: 0, g: 1, dt: 0 };
  private readonly learned: Record<string, number>;
  private hintNow = ""; private hintT = 0;
  private rumbleT = 0; private jolt = 0;
  /** told when the wheels meet the ground (m/s down), and of anything it hits */
  onTouch: ((sink: number, at: THREE.Vector3) => void) | null = null;
  /** as he gets in */
  onBoard: (() => void) | null = null;
  /** a lever or a switch moved */
  onSwitch: (() => void) | null = null;
  onStruck: ((at: THREE.Vector3, sea: boolean) => void) | null = null;

  constructor(private readonly o: FlyOptions) {
    const T = o;
    this.crew = new Crew({ height: (x, z) => T.heightAt(x, z), sea: (x, z) => T.seaAt(x, z) }, (_x, _y, _z, h, out) => { const a = T.air(), k = Math.min(2.6, (Math.max(h, 2) / 10) ** 0.17); out.set(a.windX * k, 0, a.windZ * k); });
    for (const r of AIRFIELD.runways) for (const back of [false, true]) {
      const [a, b] = back ? [r.b, r.a] : [r.a, r.b];
      this.strips.push({ name: r.names[back ? 1 : 0] ?? "", x: a[0]!, z: a[1]!, y: T.heightAt(a[0]!, a[1]!), yaw: Math.atan2(b[0]! - a[0]!, b[1]! - a[1]!), length: Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!), width: r.width });
    }
    this.strips.push(...o.strips ?? []); this.crew.strips = this.strips; this.crew.bounds = o.bounds;
    this.crew.onStop = lit => { this.onSwitch?.(); this.o.input.rumble(lit ? 0.75 : 0.3, lit ? 0.9 : 0.3, lit ? 190 : 90); this.jolt = Math.max(this.jolt, lit ? 0.4 : 0); this.learn(lit ? "burner" : "burnerOff"); };
    this.crew.before = () => { this.crew.model.origin(this.from.at); this.from.rot.copy(this.crew.model.rot); };
    this.hud = new FlightHud(o.stage); this.vapour = new Vapour(o.scene); this.drawn = new Drawn(o.scene, o.mobile);
    for (const [e, c] of [[this.prompt, "drive-prompt"], [this.dark, "flight-dark"], [this.card, "flight-card"], [this.grey, "flight-g"]] as const) { e.className = c; e.hidden = true; o.stage.append(e); }
    let kept: Record<string, number> = {}; try { kept = JSON.parse(localStorage.getItem("flight-learned") ?? "{}") as Record<string, number>; } catch { /* (nowhere to keep it: told afresh) */ }
    this.learned = kept && typeof kept === "object" ? kept : {};
  }

  /** in it (or on the way in or out): the game's other controls are put by */
  get aboard(): boolean { return this.phase !== "none"; }
  get prompting(): boolean { return this.near !== null; }
  /** low enough over the ground to need what's solid there */
  get low(): boolean { return this.crew.model.above < 420; }
  get speed(): number { return this.crew.model.speed; }
  get velocity(): THREE.Vector3 { return this.crew.model.vel; }
  get above(): number { return this.crew.model.above; }
  /** the ground at the runway it's being taken to isn't in yet */
  get waiting(): boolean { return this.phase === "moving" && this.busyDark; }
  /** what a touch screen's buttons need to know */
  get touch(): { ground: boolean; stopped: boolean; range: boolean } { const m = this.crew.model; this.felt.range = !!this.war && !!this.o.arms?.()?.armed(this.jet); this.felt.ground = m.grounded; this.felt.stopped = m.settled && m.speed < 0.6; return this.felt; }
  private readonly felt = { ground: true, stopped: true, range: false };
  /** the trigger: gone down just now, in play; still down (read by `arms`, frame by frame) */
  private pulled = false; private pulling = false;
  private get arming(): boolean { return !!this.war && this.phase === "fly" && !!this.o.arms?.()?.armed(this.jet); }
  /** the trigger, once a frame */
  trigger(): { pressed: boolean; held: boolean } { const t = this.trig; t.pressed = this.pulled; t.held = this.pulling || this.pulled; this.pulled = false; return t; }
  private readonly trig = { pressed: false, held: false };
  /** seen from inside it */
  get inside(): boolean { return this.phase !== "none" && !!this.plane && this.cams.inside; }
  /** what's looked at and streamed round: ahead of it the faster it goes */
  focus(out: THREE.Vector3): THREE.Vector3 { const v = this.crew.model.vel, t = clamp(this.speed / 60, 0, 1) * 4.5; return out.set(this.at.x + v.x * t, this.at.y, this.at.z + v.z * t); }

  /** where it'll be in a moment and a half */
  ahead(out: THREE.Vector3): THREE.Vector3 { const v = this.crew.model.vel; return out.set(this.at.x + v.x * 1.6, this.at.y, this.at.z + v.z * 1.6); }

  // ---- once a frame, before the controls -------------------------------------------------------------------
  update(dt: number, game: boolean, busy: boolean): void {
    const { input, player } = this.o, pressed = game && (input.tapped("KeyE") || input.padTapped("Y"));
    this.shading(dt);
    if (this.phase === "none") {
      const p = player.character.root.position, onFeet = !player.active && player.gettingUp <= 0 && player.body.ground !== "air";
      this.near = game && !busy && onFeet ? this.o.planes.boardable(p.x, p.z) ?? this.o.jets?.()?.nearest(p.x, p.z) ?? null : null;
      this.showPrompt();
      if (pressed && this.near) this.board(this.near);
      return;
    }
    this.near = null; this.showPrompt();
    if (this.phase === "broken") { this.after(game); return; }
    if (this.phase !== "fly") return;
    const c = this.crew, m = c.model, L = m.levers;
    if (game) {
      if (pressed) { if (m.settled && m.speed < 0.6) this.alight(); else { this.o.toast(m.grounded ? "Stop first, then get out" : "Land first, then get out"); } }
      const tap = (k: string, b: Parameters<Input["padTapped"]>[0]) => input.tapped(k) || input.padTapped(b);
      if (input.tapped("KeyV") || input.padTapped("Touchpad") || input.padTapped("RS")) { const v = this.cams.next(); this.o.options.set("gameplay.planeView", v as PlaneView); this.o.toast(VIEW_NAMES[v]); this.learn("view"); }
      if (tap("KeyG", "Up")) { if (m.settled) this.o.toast("The gear stays down on the ground"); else { L.gear = !L.gear; this.onSwitch?.(); this.learn(L.gear ? "gearDown" : "gearUp"); } }
      if (tap("KeyF", "Right")) { c.flaps(1); this.onSwitch?.(); this.learn("flapsOut"); }
      if (tap("KeyR", "Left")) { c.flaps(-1); this.onSwitch?.(); this.learn("flapsIn"); }
      if (tap("KeyB", "Down")) { this.onSwitch?.(); L.spoilers = L.spoilers > 0.05 ? 0 : 1; }
      if (tap("KeyX", "X")) {
        if (m.settled && m.speed < 4) this.toRunway();
        else if (!m.grounded) { const on = c.pilot.on; c.toggle(); this.o.toast(on ? "You have it" : c.pilot.strip ? `Autopilot: landing on runway ${c.pilot.strip.name}` : c.pilot.on ? "Autopilot on: it keeps its height and heading" : "Too low for the autopilot"); this.learn("pilot"); }
      }
      // (in the air with its wheels up: the wheel brakes' button fires, the landing cross's chooses what)
      if (this.arming) { if (input.tapped("Space") || input.padTapped("A")) this.pulled = true; if (tap("KeyC", "B")) { this.onSwitch?.(); this.o.arms!()!.next(this.jet, this.inside && !this.glass); } }
      else if (input.padTapped("B")) this.cross();
      if (tap("KeyL", "LS")) { this.lights = !this.lights; this.onSwitch?.(); }
      if (input.tapped("KeyH")) this.cross();
      if (this.war && input.tapped("KeyI")) { this.listing = !this.listing; try { localStorage.setItem("flight-list", this.listing ? "1" : "0"); } catch { /* (not kept) */ } }
    }
  }

  private cross(): void { const on = !this.o.options.get("gameplay.landingGuide"); this.o.options.set("gameplay.landingGuide", on); this.o.toast(on ? "Landing cross on: it shows once you're lined up with a runway" : "Landing cross off"); }

  /** The controls: read each frame in place of walking. */
  steer(ctl: Controls, paused: boolean): void {
    const { input, player } = this.o, h = this.crew.hands, live = this.phase === "fly" && !paused;
    player.control({ x: 0, z: 0, mode: "walk", jump: false, aim: false, aimYaw: player.move.heading });
    if (this.phase !== "in" || this.shade < 0.5) this.cams.turn(paused ? 0 : ctl.lookX, paused ? 0 : ctl.lookY, paused ? 0 : ctl.zoom);
    if (!live) { this.pulling = false; h.pitch = h.roll = h.yaw = h.up = h.down = 0; h.brake = this.phase !== "fly"; return; }
    const key = (a: string) => (input.keyHeld(a) ? 1 : 0), pull = (b: "RT" | "LT") => Math.max(0, (input.padValue(b) - REST) / (1 - REST));
    const l = input.padStick("L"), t = input.touchStickNow, sign = this.o.options.get("controls.invertPitch") ? -1 : 1;
    // (the stick back lifts the nose; the controller gives down as +)
    const pick = (...v: number[]) => v.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
    h.pitch = clamp(pick(l.y, -t.y, key("ArrowDown") - key("ArrowUp")) * sign, -1, 1);
    h.roll = clamp(pick(l.x, t.x, key("ArrowRight") - key("ArrowLeft")), -1, 1);
    h.yaw = clamp(pick(input.padValue("RB") - input.padValue("LB"), key("KeyD") - key("KeyA")), -1, 1);
    h.up = Math.max(pull("RT"), key("KeyW")); h.down = Math.max(pull("LT"), key("KeyS")); h.brake = !!key("Space") || input.padHeld("A"); this.pulling = h.brake;
  }

  /** Each frame the game goes on by `dt`: it flies, and the plane's put where it is (before the planes are drawn). */
  frame(dt: number): void {
    const p = this.plane; if (!p || this.phase === "none") { this.vapour.rest(dt); this.pulled = this.pulling = false; return; }
    const c = this.crew, m = c.model;
    c.help = this.o.options.get("gameplay.flightHelp");
    if (dt > 0 && this.phase !== "broken") {
      m.wet = this.o.air().wet;
      if ((this.groundT -= dt) <= 0) { this.groundT = 0.2; this.soft = m.above < 30 && !hard(m.pos.x, m.pos.z) ? 1 : 0; }
      m.soft = this.soft;
      if (this.phase === "moving") c.hands.brake = true;
      const k = c.update(dt); m.origin(this.at); this.at.lerpVectors(this.from.at, this.at, k); this.rot.slerpQuaternions(this.from.rot, m.rot, k);
      this.solid();
      if (m.broke && this.phase === "fly") this.break();
    }
    const damp = Math.max(m.wet, this.o.air().damp), most = m.spec.jet?.most ?? 2.5, w = this.ride.agile ? jetTrails(m.pos.y, m.engine, m.g, most, m.air, damp) : trailStrength(m.pos.y, m.engine, m.g, m.air, m.flapDeg / m.spec.flaps.at(-1)!.deg, damp); this.vapour.update(dt, this.at, this.rot, w.engines, w.tips, w.flaps, this.ride.wing ? this.drawn.tips : 0);
    this.stepped = this.phase === "broken" ? 0 : dt;
    if (dt > 0 && m.grounded && this.phase === "fly") this.vapour.roll(dt, this.at, this.rot, m.vel, this.soft, m.wet);
    this.push += ((dt > 0 ? (m.air - this.wasV) / dt : 0) - this.push) * Math.min(1, dt * 2.5); this.wasV = m.air;
    // ---- as it's drawn, and told to the airport ----
    E.setFromQuaternion(this.rot, "YXZ");
    p.x = this.at.x; p.y = this.at.y; p.z = this.at.z; p.pitch = -E.x; p.yaw = E.y; p.roll = E.z; p.speed = m.speed;
    p.gear = m.gear; p.flaps = m.flapDeg / m.spec.flaps.at(-1)!.deg; p.thrust = m.engine < 0.01 ? 0 : m.engine < IDLE ? 0.12 * m.engine / IDLE : 0.12 + 0.88 * (m.engine - IDLE) / (1 - IDLE); p.brake = m.doors;
    p.elevator = m.surfaces.elevator; p.rudder = m.surfaces.rudder; p.beacon = m.running; p.strobe = m.running && (!m.grounded || m.speed > 25); p.landing = this.lights && m.running && p.stage === "yours" && (m.speed > 0.5 || !m.grounded);
    if (m.touch && m.touch !== this.touchSeen) { this.touchSeen = m.touch; p.touched = 0; this.landed(m.touch.sink); }
    if (m.above > 40) this.flew = true;
    this.stand(dt);
    // the player's own body goes with it, unseen
    const r = this.o.player.character.root; r.position.set(this.at.x, this.at.y + 1, this.at.z); r.rotation.y = E.y; this.o.player.move.heading = E.y; r.visible = false;
    this.feel(dt);
  }

  /** The camera, `dt` real seconds on; false: not in it. */
  view(dt: number, camera: THREE.PerspectiveCamera): boolean {
    if (this.phase === "none" || (this.phase === "in" && !this.plane)) return false;
    const m = this.crew.model, f = this.flown, want = this.o.options.get("gameplay.planeView");
    if (want !== this.cams.view) this.cams.set(want);
    f.yaw = m.yaw; f.path = m.path; f.roll = m.roll; f.speed = m.speed; f.vel.copy(m.vel); f.onGround = m.grounded; f.push = this.push; f.g = m.g; f.dt = dt;
    const felt = this.o.options.get("gameplay.gForce"), j = m.spec.jet;
    f.rough = Math.max(m.buffet, felt && j?.fights ? Math.max(clamp((m.g - 0.55 * j.most) / (0.5 * j.most), 0, 1) * 0.5, m.burner * 0.12, Math.exp(-(((m.mach - 0.98) / 0.03) ** 2)) * 0.35) : 0, m.scrape * 0.8, m.grounded ? clamp(m.speed / 90, 0, 1) * (0.22 + 0.6 * this.soft) : 0, this.jolt);
    this.cams.shake = COMFORT.shake;
    this.cams.update(dt, f, this.o.heightAt);
    const own = this.ride.agile, within = this.cams.inside && !own ? this.plane : null; this.outside(dt, camera); this.dim(dt, felt && !!j?.fights ? m.g / j.most : 0);
    if (own) this.aboardJet();
    // (the yoke goes with whoever's hands it's in: the autopilot moves it by the surfaces; in the player's it follows the stick, and what's being done for them shows only a little)
    const by = (surface: number, hand: number) => (this.crew.pilot.on || this.crew.turningBack ? surface : hand * 0.8 + surface * 0.2);
    // (the trim's wheels take up, slowly, whatever's being held)
    if (!m.grounded) this.trim += (m.surfaces.elevator - this.trim) * Math.min(1, dt / 3);
    if (within) this.fit().update(dt, this.at, this.rot, this.cams.pos, this.tell(), { pitch: by(m.surfaces.elevator, this.crew.hands.pitch), roll: by(m.surfaces.aileron, this.crew.hands.roll), flaps: m.levers.flaps, gearDown: m.levers.gear, trim: this.trim });
    if (within) {
      // (the right hand stays on the throttles taking off and low down coming in, and a moment after they're moved)
      const L = m.levers, v = L.thrust - (L.reverse ? 1 : 0); if (Math.abs(v - this.leverWas) > 0.004) this.leverT = 0; else this.leverT += dt; this.leverWas = v;
      const on = this.leverT < 2 || (m.grounded && m.speed > 3 && m.speed < 62) || (!m.grounded && L.gear && m.above < 300 && this.flew);
      this.sit(dt, on);
    } else this.captain?.leave();
    this.vapour.resolution(innerHeight); camera.position.copy(this.cams.pos); camera.quaternion.copy(this.cams.quat);
    const fov = this.cams.fov * (this.o.options.get("display.fov") / 55) ** 0.6;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    return true;
  }

  /** The plane from outside: the airport's drawing of it till ours is ready, then ours. */
  private outside(dt: number, camera: THREE.PerspectiveCamera): void {
    const p = this.plane, d = this.drawn, seen = !this.cams.inside || this.strayed; if (!p) return;
    if (this.war) { this.war.jet.root.visible = seen || this.ride.agile; d.group.visible = false; this.o.planes.within = null; return; }
    if (!d.mesh && this.ride.wing) {
      const from = flownFrom(this.o.planes, p, this.o.mobile);
      if (from) { const mesh = d.take(from, this.ride.wing); this.drawnReady = !this.o.prepare; d.settle(!this.crew.model.grounded); void this.o.prepare?.([mesh]).catch(() => { /* (they'll be made as it's drawn, then) */ }).then(() => { if (d.mesh === mesh) this.drawnReady = true; }); }
    }
    const ours = d.mesh !== null && this.drawnReady; this.o.planes.within = ours || !seen ? p : null;
    d.update(dt, this.at, this.rot, this.crew.model, { seen: seen && ours, near: camera.position.distanceTo(this.at), lights: this.lights, tall: innerHeight, fov: camera.fov });
  }

  /** the flight deck: made while it's dark on the way in, and its shaders with it, so the view's there at once whenever it's asked for */
  private fit(): FlightDeck {
    const kind = this.ride.deck ?? { stick: false, engines: 2 }; if (this.deck && (this.deck.kind.engines !== kind.engines || this.deck.kind.stick !== kind.stick)) { this.captain?.leave(); this.captain = null; this.inner.things.length = 0; this.deck.dispose(); this.deck = null; }
    if (this.deck) this.deck.place(this.ride.eye);
    if (!this.deck) { const d = this.deck = new FlightDeck(new Displays(this.strips, { heightAt: this.o.heightAt, ...this.o.bounds }, { engines: kind.engines, fine: this.o.mobile ? 0.75 : 1 }), kind, this.o.mobile); d.place(this.ride.eye); void this.o.prepare?.([d.group]); }
    return this.deck;
  }
  private trim = 0;
  private readonly inner = new InnerView();
  /** What's drawn by itself over the world: the flight deck and the captain, seen from there (null: from anywhere else). */
  get indoors(): InnerView | null { return this.strayed || this.phase === "none" || !this.plane ? null : this.ride.agile ? (this.cams.aboard ? this.inner : null) : this.inside && this.deck ? this.inner : null; }
  /** m: nothing of the plane's nearer to the camera than that, seen from outside (the picture's near end needn't be) */
  get clear(): number { return this.ride.agile && this.cams.aboard ? Infinity : this.cams.clear; }
  /** Photo mode's camera (null: not in it): out of the seat and away, it's the plane from outside that it sees. */
  photo(eye: THREE.Vector3 | null): void { this.strayed = !!eye && (this.inside || (this.ride.agile && this.cams.aboard && !!this.plane)) && eye.distanceToSquared(this.cams.pos) > 0.36; if (this.strayed) this.o.player.character.root.visible = false; }
  private strayed = false;

  /** The player's body in the captain's seat. If it ever can't be posed the view goes on without it: nothing thrown here may hold up the picture. */
  private sit(dt: number, working: boolean): void {
    const { inner } = this, body = this.o.player.character.root; inner.things.length = 0; inner.things.push(this.deck!.group); inner.hidden.length = 1; inner.hidden[0] = body; inner.far = 12; inner.sun += (this.deck!.sunAt(LAP) - inner.sun) * (1 - Math.exp(-dt * 6)); inner.sky = SKY;
    if (this.unseated) { inner.hidden.length = 0; return; }
    try { this.captain ??= new Captain(this.deck!.yoke); this.captain.update(dt, this.o.player.character, this.deck!.group, this.deck!.knob(KNOB), working, dt); }
    catch (e) { this.unseated = true; this.captain?.leave(); body.visible = false; inner.hidden.length = 0; console.error("Flying: no captain in the seat", e); }
  }
  private unseated = false;

  /** What's on the screen. `shown`: nothing else is over the game. */
  display(dt: number, shown: boolean, unit: SpeedUnit): void {
    const c = this.crew, m = c.model, L = m.levers, on = this.phase === "fly" && shown;
    this.cue = this.lined(); const s = this.data; s.cue = this.cue; s.speed = m.grounded ? m.speed : m.air; s.unit = unit;
    // (the mark on the dial: to lift off at, or to come in at; as the dial reads it, through the air)
    const thin = Math.sqrt(1.225 / m.airNow.density); s.want = m.grounded && !m.touch ? c.rotate * thin : !m.grounded && L.gear && this.flew ? c.approach * thin : null;
    s.power = clamp((m.engine - IDLE) / (1 - IDLE), 0, 1); s.lever = L.thrust; s.reverse = m.doors > 0.5; s.height = this.at.y; s.above = m.above; s.climb = m.vel.y; s.heading = compass(m.yaw);
    s.gear = m.gear; s.gearDown = L.gear; s.flaps = L.flaps; s.flapDeg = m.flapDeg; s.spoilers = m.spoilers; s.brake = m.grounded && L.brake > 0.2; s.parked = c.parked && m.grounded; s.lights = this.lights;
    if (c.pilot.wentRound) { c.pilot.wentRound = false; this.o.toast("Not ready to land: it flies round for another go"); }
    s.pilot = c.turningBack ? "TURN" : c.pilot.on ? (c.pilot.strip ? "LAND" : c.pilot.round ? "CIRCUIT" : "AUTO") : c.autoThrust ? "A·THR" : "";
    s.jet = this.fighting();
    s.arms = this.war ? this.o.arms?.()?.told(this.jet) ?? null : null;
    this.keysList(on);
    this.hud.deck = this.cams.inside; this.hud.update(dt, on ? s : null);
    this.hints(dt, on);
  }
  private readonly data: Shown = { speed: 0, want: null, power: 0, lever: 0, reverse: false, height: 0, above: 0, climb: 0, heading: 0, gear: 1, gearDown: true, flaps: 0, flapDeg: 0, spoilers: 0, brake: false, parked: true, lights: true, pilot: "", unit: "kmh", cue: null, jet: null, arms: null };
  /** what the flight deck's screens show */
  private tell(): Told {
    const c = this.crew, m = c.model, s = this.told, p = c.pilot;
    s.pitch = m.pitch; s.roll = m.roll; s.heading = compass(m.yaw); s.track = m.speed > 3 ? compass(m.track) : s.heading; s.cas = m.cas; s.tas = m.speed; s.mach = m.mach; s.height = this.at.y; s.above = m.above; s.climb = m.vel.y;
    s.engines = clamp((m.engine - IDLE) / (1 - IDLE), 0, 1); s.lever = m.levers.thrust; s.reverse = m.doors > 0.5; s.gear = m.gear; s.flapDeg = m.flapDeg; s.spoilers = m.spoilers; s.slow = m.grounded ? 0 : m.stallSpeed() * 1.08; s.fast = Math.min(m.spec.flaps[m.levers.flaps]!.most, m.levers.gear ? m.spec.gearMost : m.spec.most);
    s.want = m.grounded && !m.touch ? c.rotate : m.levers.gear ? c.approach : null; s.unit = this.o.options.get("gameplay.speed"); s.x = m.pos.x; s.z = m.pos.z; s.pilot = this.data.pilot;
    if (p.on) { this.holds.speed = p.strip ? p.asked : p.speed; this.holds.heading = compass(p.strip ? p.strip.yaw : p.heading); this.holds.height = p.strip ? p.strip.y : p.height; s.hold = this.holds; } else s.hold = null;
    s.guide = this.cue; s.hour = this.o.hour?.() ?? 12; return s;
  }
  private readonly told: Told = { hour: 12, pitch: 0, roll: 0, heading: 0, track: 0, cas: 0, tas: 0, mach: 0, height: 0, above: 0, climb: 0, engines: 0, lever: 0, reverse: false, gear: 1, flapDeg: 0, spoilers: 0, slow: 0, fast: 200, want: null, unit: "kmh", x: 0, z: 0, pilot: "", hold: null, guide: null };
  private readonly holds = { speed: 0, heading: 0, height: 0 };
  private readonly path: Cue = { right: 0, over: 0, out: 0, name: "" };
  /** the landing cross, while it's lined up with a runway in front of it */
  private cue: Cue | null = null;
  private lined(): Cue | null {
    const m = this.crew.model; if (m.grounded || m.above < 6 || this.phase !== "fly" || this.crew.pilot.round || !this.o.options.get("gameplay.landingGuide")) return null;
    const r = this.coming(); return r && cueFor(r, m.pos.x, this.at.y, m.pos.z, m.track, !!this.cue, this.path);
  }
  /** the runway it's coming in to, if it's before one */
  private coming(): Strip | null {
    const m = this.crew.model, held = this.held;
    if (held) { const p = onto(held, m.pos.x, 0, m.pos.z), off = Math.abs(wrap(m.track - held.yaw)); if (p.out > -200 && p.out < 27000 && off < 80 * D && Math.abs(p.right) < 900 + p.out * 0.6) return held; }
    return this.held = this.crew.pilot.strip ?? this.crew.pilot.round?.strip ?? (this.flew && m.pos.y < 3500 ? this.crew.ahead4landing() : null);
  }
  private held: Strip | null = null;

  /** as it's heard from the camera (null: in none) */
  heard(camera: THREE.Camera): PlaneHeardFrom | null {
    if (!this.plane || this.phase === "none") return null;
    const m = this.crew.model, h = this.ears, L = m.levers, e = ENGINES.set(0, 4, 0).applyQuaternion(this.rot).add(this.at).sub(camera.position), flaps = m.flapDeg / m.spec.flaps.at(-1)!.deg;
    h.inside = this.cams.inside; h.far = e.length(); h.side = e.applyQuaternion(BACK.copy(camera.quaternion).invert()).x / Math.max(1, h.far);
    h.engine = clamp((m.engine - IDLE) / (1 - IDLE), 0, 1) * 0.86 + 0.14 * clamp(m.engine / IDLE, 0, 1); h.running = m.running; h.reverse = m.doors; h.air = m.cas; h.ground = m.speed; h.onGround = m.grounded;
    h.gearMoves = m.gear > 0.01 && m.gear < 0.99 && !m.broke; h.gear = m.gear; h.flapsMove = Math.abs(flaps - h.flaps) > 1e-5 && !m.broke; h.flaps = flaps; h.spoilers = m.spoilers; h.buffet = m.buffet; h.scrape = m.scrape; h.soft = this.soft; h.brake = L.brake;
    return h;
  }
  /** The same of a warplane (null: he's in none), with its burner, and from which side of it the eye is. */
  heardJet(camera: THREE.Camera): JetHeardFrom | null {
    const w = this.war, h = w ? this.heard(camera) as JetHeardFrom | null : null; if (!w || !h) return null;
    const m = this.crew.model; h.type = w.id; h.burner = m.burner; h.mach = m.mach; h.g = m.g;
    const e = ENGINES.copy(camera.position).sub(this.at), l = e.length(); h.ahead = l > 1 ? e.applyQuaternion(BACK.copy(this.rot).invert()).z / l : 0; return h;
  }
  private readonly ears: PlaneHeardFrom = { inside: false, far: 60, side: 0, engine: 0, running: true, reverse: 0, air: 0, ground: 0, onGround: true, gear: 1, gearMoves: false, flaps: 0, flapsMove: false, spoilers: 0, buffet: 0, scrape: 0, soft: 0, brake: 0 };

  // ---- in, out, and moved ------------------------------------------------------------------------------------
  private board(to: Plane | StoodJet): void {
    const war = "jet" in to ? to : null, p = war ? standing(war) : to as Plane;
    this.phase = "in"; this.near = null; this.onBoard?.(); this.showPrompt();
    this.fade(0.42, 0.7, () => {
      const { player, world, planes } = this.o, c = this.crew, m = c.model;
      if (war) { this.o.jets!()!.take(war); this.war = war; this.canopy = 1; } else planes.ops!.take(p);
      this.plane = p; this.is(rideOf(war ? war.id : p.type));
      m.stand(p.x, p.z, p.yaw);
      m.running = true; m.levers.flaps = takeoffFlaps(m); c.take(); c.parked = true; this.flew = false; this.touchSeen = null; this.held = null; this.lights = true;
      this.settle();
      for (const part of player.rag.ragdoll.parts) world.setLayer(part.body, LAYER_GHOST);
      for (const part of player.rag.ragdoll.parts) world.bodies.DeactivateBody(part.body.GetID());
      player.character.root.visible = false;
      this.phase = "fly";
    });
  }
  /** What it is from now on (standing, before `stand`). */
  private is(ride: Ride): void { const m = this.crew.model; this.ride = ride; m.spec = ride.spec; m.mass = ride.spec.usual; this.cams.fit(ride); this.vapour.fit(ride.trails);
    this.glass?.dispose(); this.glass = null; const w = this.war; if (!w) return;
    const inner = this.inner; w.jet.level("near", this.o.mobile ? "half" : "sharp");
    if (ride.agile) {
      this.glass = new GlassHud(w.jet, EYE.set(...ride.eye), this.o.mobile); void this.o.prepare?.([w.jet.root]);
      inner.things.length = 0; inner.hidden.length = 0; inner.hidden.push(w.jet.root); inner.sun = inner.sky = 1; inner.far = 60; this.captain?.leave();
    }
  }
  /** The warplane where the model is, its parts as they stand, and its glass with it. */
  private stand(dt: number): void {
    const w = this.war, m = this.crew.model; if (!w) return;
    // (its canopy's shut once he's in and it's to go, and opens for him to get out)
    this.canopy = clamp(this.canopy + (this.phase === "out" ? dt / 1.6 : -dt / 2.6), 0, 1);
    w.jet.root.position.copy(this.at); w.jet.root.quaternion.copy(this.rot); w.x = this.at.x; w.y = this.at.y; w.z = this.at.z; w.yaw = this.plane!.yaw;
    const q = this.pose, s = m.surfaces; q.gear = m.gear; q.canopy = this.canopy; q.pitch = s.elevator; q.roll = -s.aileron; q.yaw = s.rudder; q.flap = clamp(m.flapDeg / m.spec.flaps.at(-1)!.deg, 0, 1); w.jet.pose(q);
  }
  private readonly pose: JetPose = { gear: 1, canopy: 0, pitch: 0, roll: 0, yaw: 0, flap: 0 };
  /** The player's warplane as it is, for its flame, its lamps and its noise (null: he's in none). */
  get jet(): FlownJet | null {
    const w = this.war, m = this.crew.model, s = this.told_; if (!w || this.phase === "none") return null;
    s.id = w.id; s.jet = w.jet; s.vel = m.vel; s.thrust = clamp((m.engine - IDLE) / (1 - IDLE), 0, 1); s.burner = m.burner; s.running = m.running; s.gear = m.gear; s.lights = this.lights && m.running && (m.speed > 0.5 || !m.grounded); s.onGround = m.grounded; s.mach = m.mach; s.g = this.phase === "broken" ? 1 : m.g; s.air = m.air; s.dt = this.stepped; s.height = this.at.y; s.inside = this.cams.inside; return s;
  }
  /** the last frame's length, s */
  private stepped = 0;
  private readonly told_ = { at: this.at, rot: this.rot } as FlownJet;
  /** seen from on the plane: what's written on the glass, as the eye is now */
  private aboardJet(): void {
    const g = this.glass, m = this.crew.model, c = this.crew, s = this.glassTold; if (!g) return; g.seen = this.cams.inside; this.inner.sky = this.cams.inside ? 1.8 + 5 * ENV.night.value : 1; if (!this.cams.inside) return;
    const thin = Math.sqrt(1.225 / m.airNow.density);
    s.pitch = m.pitch; s.roll = m.roll; s.alpha = m.speed > 20 ? m.alpha : 0; s.beta = m.speed > 20 ? m.beta : 0; s.heading = compass(m.yaw); s.speed = m.grounded ? m.speed : m.air; s.mach = m.mach; s.g = m.g; s.height = this.at.y; s.above = m.above; s.climb = m.vel.y; s.burner = m.levers.burner; s.gear = m.gear; s.flaps = m.flapDeg; s.brake = m.spoilers > 0.05 || (m.grounded && m.levers.brake > 0.2);
    s.warn = c.told === "slow" ? "SLOW" : c.told === "sink" ? "PULL UP" : c.told === "gear" ? "GEAR" : c.told === "fast" ? "FAST" : ""; s.pilot = this.data.pilot; s.unit = this.o.options.get("gameplay.speed"); s.arms = this.data.arms; s.cue = this.cue; s.want = m.grounded && !m.touch ? c.rotate * thin : !m.grounded && m.levers.gear && this.flew ? c.approach * thin : null;
    g.update(EYE.copy(this.cams.pos).sub(this.at).applyQuaternion(BACK.copy(this.rot).invert()), s, performance.now() / 1000);
  }
  private readonly glassTold: GlassTold = { pitch: 0, roll: 0, alpha: 0, beta: 0, heading: 0, speed: 0, mach: 0, g: 1, height: 0, above: 0, climb: 0, burner: 0, gear: 1, flaps: 0, brake: false, warn: "", pilot: "", unit: "kmh", arms: null, cue: null, want: null };
  /** a warplane's own figures for the display */
  private fighting(): Shown["jet"] {
    const m = this.crew.model, j = m.spec.jet, s = this.figures; if (!j) return null;
    s.g = m.g; s.most = j.most; s.mach = m.mach; s.burner = j.burner ? m.burner : null; s.past = m.levers.burner; s.top = m.spec.mach > 1.2 ? 2600 : 1000; return s;
  }
  private readonly figures: NonNullable<Shown["jet"]> = { g: 1, most: 9, mach: 0, burner: null, past: 0, top: 1000 };
  /** the edge of sight going grey, a second or so after it's been turned as hard as it goes, and coming back */
  private dim(dt: number, share: number): void {
    const to = clamp((share - 0.68) / 0.32, 0, 1) * 0.62; this.greyed += (to - this.greyed) * (1 - Math.exp(-dt / (to > this.greyed ? 1.3 : 0.6)));
    const v = this.greyed < 0.01 ? "" : this.greyed.toFixed(2); this.grey.hidden = !v; if (this.grey.style.opacity !== v) this.grey.style.opacity = v;
  }
  /** the drawn place and the cameras at once where the model is */
  private settle(): void {
    this.fit();
    const m = this.crew.model; this.vapour.clear(); m.origin(this.at); this.rot.copy(m.rot); this.from.at.copy(this.at); this.from.rot.copy(this.rot); this.wasV = m.air; this.push = 0; this.jolt = 0; this.struckT = 0;
    this.cams.view = this.o.options.get("gameplay.planeView"); m.sense();
    const f = this.flown; f.yaw = m.yaw; f.path = m.path; f.roll = m.roll; f.speed = m.speed; f.vel.copy(m.vel); f.onGround = true; this.cams.place(f);
  }
  private alight(): void {
    this.phase = "out"; this.crew.parked = true;
    this.fade(this.ride.agile ? 1.1 : 0.42, 0.6, () => { const at = this.door(); this.leave(); this.setDown(at.at, at.yaw); });
  }
  /** beside the front door, or the nearest clear ground to it */
  private door(): { at: THREE.Vector3; yaw: number } {
    const p = this.plane!, s = Math.sin(p.yaw), c = Math.cos(p.yaw), DOOR = this.ride.door, big = this.ride.big;
    for (const [l, a] of [[DOOR.left, DOOR.ahead], [-DOOR.left, DOOR.ahead], [8 * big, 14 * big], [-8 * big, 14 * big], [0, 36 * big], [12 * big, 30 * big]] as const) {
      const x = p.x + c * l + s * a, z = p.z - s * l + c * a, q = this.o.footing(x, p.y, z, p.yaw); if (q) return { at: q, yaw: Math.atan2(-c * Math.sign(l || 1), s * Math.sign(l || 1)) };
    }
    const x = p.x + c * DOOR.left + s * DOOR.ahead, z = p.z - s * DOOR.left + c * DOOR.ahead; return { at: new THREE.Vector3(x, this.o.heightAt(x, z) + 0.05, z), yaw: p.yaw };
  }
  /** the plane let go of, where it is */
  private leave(gone = false): void {
    const m = this.crew.model, p = this.plane; m.running = false;
    if (p) { p.speed = 0; p.thrust = 0; p.landing = p.strobe = p.beacon = false; if (!this.war) this.o.planes.ops?.leave(); if (gone) p.stage = "gone"; }
    const w = this.war; if (w) { this.glass?.dispose(); this.glass = null; this.inner.hidden.length = this.inner.things.length = 0; w.jet.root.visible = true; this.war = null; this.o.jets?.()?.give(w, gone); } this.grey.hidden = true; this.greyed = 0;
    this.o.planes.within = null; this.captain?.leave(); this.drawn.drop(); this.drawnReady = false;
    this.phase = "none"; this.plane = null; this.hud.update(0, null); this.hud.say(null); this.cue = null; this.card.hidden = true; this.cardKey = "";
  }
  private setDown(at: THREE.Vector3, yaw: number): void {
    const { player, world, follow } = this.o;
    for (const part of player.rag.ragdoll.parts) world.setLayer(part.body, LAYER_FOLLOW);
    player.respawn(at, yaw); player.character.root.position.copy(at); player.character.root.visible = true;
    follow.snapBehind(at, yaw, player.params.height / 100);
  }
  /** To the start of a runway, lined up and ready: the nearest that leads into the wind, more or less. */
  private toRunway(near = false): void {
    if (this.phase === "moving") return;
    this.phase = "moving"; this.learn("runway");
    this.fade(0.42, 0.8, async () => {
      const m = this.crew.model, a = this.o.air(), taken = (s: Strip) => (this.o.planes.ops?.planes ?? []).some(q => { if (q === this.plane || q.stage === "parked") return false; const p = onto(s, q.x, q.y, q.z); return q.y - s.y < 120 && Math.abs(p.right) < 90 && p.along > -2500 && p.along < s.length; });
      const score = (s: Strip) => Math.hypot(s.x - m.pos.x, s.z - m.pos.z) / 1000 + (a.windX * Math.sin(s.yaw) + a.windZ * Math.cos(s.yaw)) * 0.5 + (taken(s) ? 50 : 0);
      const s = [...this.strips].sort((p, q) => score(p) - score(q))[0]!, x = s.x + Math.sin(s.yaw) * 70, z = s.z + Math.cos(s.yaw) * 70;
      const far = Math.hypot(x - m.pos.x, z - m.pos.z) > 1500, mass = m.mass;
      m.stand(x, z, s.yaw); m.mass = mass; m.running = true; m.engine = IDLE; m.levers.flaps = takeoffFlaps(m); m.flapDeg = m.spec.flaps[m.levers.flaps]!.deg; this.crew.take(); this.crew.parked = true; this.touchSeen = null; this.flew = false; this.held = null;
      this.settle(); if (this.plane) { this.plane.stage = "yours"; const y = this.war ? null : this.o.planes.ops?.yours; if (y) y.atStand = false; }
      if (far || near) await Promise.race([this.o.ready(x, z), new Promise<void>(r => setTimeout(r, 6000))]);
      this.phase = "fly"; this.o.toast(`Runway ${s.name}: ready`);
    });
  }
  /** Being moved elsewhere (a teleport): the body back, the plane left. */
  abandon(): void {
    if (this.phase === "none") return;
    const { player, world } = this.o; for (const part of player.rag.ragdoll.parts) world.setLayer(part.body, LAYER_FOLLOW);
    player.character.root.visible = true; const up = this.crew.model.above > 3; this.leave(up); this.then = null; this.shadeTo = 0;
  }

  // ---- when it goes wrong ---------------------------------------------------------------------------------------
  /** What stands in its way: felt for from its edges along the way they're going. */
  private solid(): void {
    const m = this.crew.model; if (m.broke || m.above > 420) return;
    const v = m.vel, s = v.length(); if (s < 0.25) return;
    DIR.copy(v).divideScalar(s); const far = Math.max(0.9, s * 0.06);
    for (const [x, y, z] of this.ride.edges) {
      if (m.above < 1 && y < this.ride.low) continue;
      FROM.set(x, y, z).applyQuaternion(this.rot).add(this.at); if (m.grounded) { DIR.y = 0; DIR.normalize(); }
      const d = this.o.cast(FROM, DIR, far); if (d === null) continue;
      if (s > 9) { m.breaks("struck", s); return; }
      // (slowly, on the ground: it's stopped by it)
      m.vel.set(0, 0, 0); m.spin.set(0, 0, 0); m.levers.thrust = 0; if (this.struckT <= 0) { this.struckT = 4; this.o.toast("Something's in the way"); this.jolt = 0.5; }
      return;
    }
    // (another plane)
    if (s > 0.3) for (const q of this.o.planes.ops?.planes ?? []) {
      if (q === this.plane || Math.abs(q.y - this.at.y) > 13 || Math.hypot(q.x - this.at.x, q.z - this.at.z) > 85) continue;
      const qs = Math.sin(q.yaw), qc = Math.cos(q.yaw), { shape } = rideOf(q.type);
      for (const [x, y, z] of this.ride.edges) {
        FROM.set(x, y, z).applyQuaternion(this.rot).add(this.at).addScaledVector(DIR, 1.5); const dx = FROM.x - q.x, dz = FROM.z - q.z, a = dx * qs + dz * qc, l = Math.abs(dx * qc - dz * qs);
        if (over(shape, l, a)) {
          if (s > 9) m.breaks("struck", s); else { m.vel.set(0, 0, 0); m.levers.thrust = 0; if (this.struckT <= 0) { this.struckT = 4; this.o.toast("There's another plane in the way"); } }
          return;
        }
      }
    }
  }
  private break(): void {
    const m = this.crew.model, sea = m.broke === "sea" || this.o.seaAt(m.pos.x, m.pos.z);
    this.phase = "broken"; this.jolt = 1; this.shadeIn = 0.9; this.shadeTo = 0.8; this.hud.say(null);
    m.running = false; m.levers.thrust = 0; this.o.input.rumble(1, 0.8, 420); this.onStruck?.(this.at, sea); this.vapour.burst(this.at, m.vel, sea);
  }
  /** Broken: a card with two ways on. */
  private after(game: boolean): void {
    const { input } = this.o, dev = input.lastDevice, pad = dev === "controller", key = `${pad ? handKind() : dev}|${this.crew.model.broke}`;
    if (key !== this.cardKey) {
      this.cardKey = key; const b = (p: "A" | "B", k: string) => (pad ? handIcon(p) : dev === "touch" ? "" : `<kbd>${k}</kbd>`);
      this.card.innerHTML = `<h2>${WHY[this.crew.model.broke ?? "hard"]}</h2><p>Nobody's hurt.</p><div><button type="button">${b("A", "Enter")} Back to the runway</button><button type="button">${b("B", "E")} Step out</button></div>`;
      const [one, two] = [...this.card.querySelectorAll("button")]; one!.onclick = () => this.again(); two!.onclick = () => this.stepOut();
    }
    this.card.hidden = this.shade < 0.35 || this.busyDark;
    if (!game || this.card.hidden) return;
    if (input.tapped("Enter") || input.tapped("NumpadEnter") || input.padTapped("A")) this.again();
    else if (input.tapped("KeyE") || input.tapped("Escape") || input.padTapped("B") || input.padTapped("Y")) this.stepOut();
  }
  private again(): void { if (this.phase !== "broken" || this.busyDark) return; this.card.hidden = true; this.toRunway(true); }
  private stepOut(): void {
    if (this.phase !== "broken" || this.busyDark) return; this.card.hidden = true;
    this.fade(0.3, 0.8, async () => {
      const m = this.crew.model, dry = !this.o.seaAt(m.pos.x, m.pos.z); let to = dry && m.above < 12 ? this.door() : null;
      if (!to || (dry && this.o.footing(to.at.x, to.at.y, to.at.z, 0) === null)) {
        // (from the sea, from a roof: by a plane that's standing at the airport)
        const q = this.o.planes.ops?.planes.find(p => p.stage === "parked"), s = this.strips[0]!, x = q ? q.x + Math.sin(q.yaw) * 36 : s.x, z = q ? q.z + Math.cos(q.yaw) * 36 : s.z;
        this.at.set(x, this.o.heightAt(x, z), z); this.o.player.character.root.position.copy(this.at); m.pos.set(x, this.at.y + 5, z); m.vel.set(0, 0, 0);
        await Promise.race([this.o.ready(x, z), new Promise<void>(r => setTimeout(r, 6000))]); to = { at: this.o.footing(x, this.at.y, z, 0) ?? new THREE.Vector3(x, this.o.heightAt(x, z) + 0.05, z), yaw: 0 };
      }
      this.leave(true); this.setDown(to.at, to.yaw);
    });
  }

  // ---- the dark between ---------------------------------------------------------------------------------------------
  private fade(into: number, out: number, then: () => void | Promise<void>): void { this.shadeIn = into; this.shadeOut = out; this.shadeTo = 1; this.then = then; }
  private shading(dt: number): void {
    this.struckT -= dt; this.touchT += dt; const up = this.shadeTo > this.shade; this.shade = up ? Math.min(this.shadeTo, this.shade + dt / this.shadeIn) : Math.max(this.shadeTo, this.shade - dt / this.shadeOut);
    if (this.then && this.shade >= 1 && !this.busyDark) {
      const f = this.then; this.then = null; this.busyDark = true;
      void Promise.resolve(f()).catch(e => console.warn("flying", e)).then(() => new Promise<void>(r => setTimeout(r, 160))).then(() => { this.busyDark = false; if (!this.then) this.shadeTo = this.phase === "broken" ? 0.8 : 0; });
    }
    const k = this.shade, s = k * k * (3 - 2 * k), v = s.toFixed(3); this.dark.hidden = s < 0.004; if (this.dark.style.opacity !== v) this.dark.style.opacity = v;
  }

  // ---- felt, and said ------------------------------------------------------------------------------------------------
  private landed(sink: number): void {
    const t = this.crew.model.spec.touch; this.jolt = clamp(sink / 4, 0.08, 1); this.touchT = 0; this.o.input.rumble(clamp(sink / 5, 0.12, 1), clamp(sink / 7, 0.08, 0.7), 160 + sink * 40); this.onTouch?.(sink, this.at); this.vapour.touch(this.at, this.rot, this.crew.model.vel, sink, this.soft > 0.5, this.crew.model.wet);
    if (this.flew && !this.crew.model.broke) { this.o.toast(sink < t.soft ? "A landing you'd hardly feel" : sink < t.firm ? "Good landing" : sink < 3.6 ? "Firm landing" : "Hard landing"); this.learn("landed"); }
  }
  private feel(dt: number): void {
    this.jolt = Math.max(0, this.jolt - dt * 1.6); if ((this.rumbleT -= dt) > 0 || dt <= 0) return; this.rumbleT = 0.09;
    const m = this.crew.model, v = m.speed, on = m.grounded ? clamp(v / 85, 0, 1) : 0;
    const strong = 0.05 * on + 0.3 * this.soft * on + 0.35 * m.buffet + 0.3 * m.scrape + (m.doors > 0.5 && m.engine > 0.4 ? 0.12 : 0), weak = 0.04 * on + 0.2 * this.soft * on + 0.28 * m.buffet + (m.grounded && m.levers.thrust > 0.8 ? 0.05 : 0) + (m.levers.brake > 0.7 && v > 10 ? 0.12 : 0);
    if (strong > 0.02 || weak > 0.02) this.o.input.hum(Math.min(0.7, strong), Math.min(0.7, weak), 160);
  }
  private learn(k: string): void { if ((this.learned[k] ?? 0) >= 9) return; this.learned[k] = (this.learned[k] ?? 0) + 1; try { localStorage.setItem("flight-learned", JSON.stringify(this.learned)); } catch { /* (not kept) */ } }

  /** One line of help at a time, only what's wanted now, and not again once it's been done twice; warnings always. */
  private hints(dt: number, on: boolean): void {
    const c = this.crew, m = c.model, L = m.levers;
    if (!on) { this.hud.say(null); return; }
    const kind = this.o.input.lastDevice, b = (pad: Parameters<typeof handIcon>[0], k: string, touch: string) => (kind === "controller" ? handIcon(pad) : kind === "touch" ? `<b>${touch}</b>` : `<kbd>${k}</kbd>`);
    const warn: Record<string, string> = { slow: "Too slow: more power", sink: "Too low: climb", fast: "Too fast: less power", gear: `Gear down ${b("↑", "G", "Gear")}`, flaps: "Too fast for the flaps", edge: "The edge of the map: turning back" };
    if (c.told) { this.hud.say(warn[c.told]!, c.told !== "edge"); this.hintNow = ""; return; }
    const wants = this.o.options.get("controls.hints"), new_ = (k: string, n = 2) => (this.learned[k] ?? 0) < n;
    const back = this.o.options.get("controls.invertPitch") ? "forward" : "back", unit = this.o.options.get("gameplay.speed"), kmh = (v: number) => `${Math.round(v * Math.sqrt(1.225 / m.airNow.density) * (unit === "mph" ? 2.237 : 3.6) / 5) * 5} ${unit === "mph" ? "mph" : "km/h"}`;
    const lined = this.strips.some(s => { const p = onto(s, m.pos.x, 0, m.pos.z); return Math.abs(p.right) < s.width / 2 && p.along > -20 && p.along < s.length * 0.55 && Math.abs(wrap(m.yaw - s.yaw)) < 0.12; }), y = this.war ? null : this.o.planes.ops?.yours, lights = !!m.spec.jet?.burner;
    let say = "", key = "";
    if (m.grounded && !m.touch) {
      if (lined && m.cas < c.rotate * 0.8) { if (new_("up")) { key = "go"; say = `Hold ${b("RT", "W", "Power")} to take off${lights ? ", and on, for the afterburner" : ""}`; } }
      else if (lined || m.speed > 45) { if (new_("up", 3)) { key = "lift"; say = `At ${kmh(c.rotate)}, pull ${back} on ${kind === "controller" ? handIcon("LS") : kind === "touch" ? "the stick" : `<kbd>${back === "back" ? "↓" : "↑"}</kbd>`} and hold`; } }
      else if (m.speed < 0.5 && new_("runway")) { key = "runway"; say = `${b("X", "X", "Runway")} takes you to the runway${y?.atStand ? `, or ${b("LT", "S", "Brake")} held backs you out` : ""}`; }
      else if (m.speed < 0.5 && new_("taxi")) { key = "taxi"; say = y?.atStand ? `Hold ${b("LT", "S", "Brake")} to be pushed back` : `${b("RT", "W", "Power")} rolls it on, a little is enough`; }
    } else if (!m.grounded) {
      if (L.burner > 0 && m.above > 60 && new_("burnerOff")) { key = "burner"; say = `${b("LT", "S", "Brake")} puts the afterburner out`; } else
      if (m.above > 25 && L.gear && !this.held && m.vel.y > 1.5 && new_("gearUp")) { key = "gearUp"; say = `${b("↑", "G", "Gear")} puts the gear up`; }
      else if (m.above > 350 && L.flaps > 0 && !this.held && new_("flapsIn")) { key = "flapsIn"; say = `${b("←", "R", "Flaps −")} brings the flaps in`; }
      else if (m.above > 500 && new_("view", 1)) { key = "view"; say = `${b("Touchpad", "V", "View")} changes the view`; }
      else if (m.above > 700 && new_("pilot", 1)) { key = "pilot"; say = `${b("X", "X", "Auto")} lets the plane fly itself`; }
      else if (this.held && this.flew && !c.pilot.on) { const p = onto(this.held, m.pos.x, 0, m.pos.z); if (p.out < 11000 && !L.gear && new_("gearDown")) { key = "gd"; say = `${b("↑", "G", "Gear")} puts the gear down`; } else if (p.out < 10000 && L.flaps < 3 && new_("flapsOut", 4)) { key = "fo"; say = `${b("→", "F", "Flaps +")} puts the flaps out, to fly slowly`; } else if (p.out < 9000 && p.out > 1500 && this.cue && new_("landed")) { key = "cross"; say = "Fly towards the two lines till they cross in the middle"; } }
    } else if (m.touch && m.speed > 12 && !c.pilot.on && new_("landed", 4)) { key = "stop"; say = `Hold ${b("LT", "S", "Brake")} to brake`; }
    else if (m.settled && m.speed < 0.4 && this.flew && new_("out", 2)) { key = "out"; say = `${b("Y", "E", "Get out")} gets you out, ${b("X", "X", "Runway")} takes you back to the start`; }
    if (key !== this.hintNow) { this.hintNow = key; this.hintT = 0; if (key === "lift") this.learn("up"); if (key === "taxi") this.learn("taxi"); if (key === "out") this.learn("out"); }
    this.hintT += dt;
    this.hud.say(wants && say && this.hintT > 0.4 && this.hintT < 14 ? say : null);
  }

  private listing = (() => { try { return localStorage.getItem("flight-list") !== "0"; } catch { return true; } })();
  /** A fighter's controls down the left side, its weapons first: for the hands that fly it, keys or controller (a touch screen's buttons say it themselves). */
  private keysList(on: boolean): void {
    const dev = this.o.input.lastDevice, F = this.o.arms?.(); if (!on || !this.war || !this.jet || !this.listing || dev === "touch" || !this.o.options.get("controls.hints")) { this.hud.list(null); return; }
    const pad = dev === "controller", i = (n: Parameters<typeof handIcon>[0]) => handIcon(n), k = (...n: string[]) => n.map(q => `<kbd>${q}</kbd>`).join(""), row = (what: string, a: string, b: string) => `<p>${what}<span>${pad ? a : b}</span></p>`;
    const kit = F?.kit(this.jet) ?? [], ready = !!F?.armed(this.jet);
    const arms = kit.length ? `<h3>Weapons</h3><div class="arms">${kit.map(q => `<b class="${q.on ? "on" : ""}">${q.name}<i>${q.left}</i></b>`).join("")}</div>${ready ? row("Fire (hold for the cannon)", i("A"), k("Space")) + row(kit.length > 1 ? "Change weapon" : "", i("B"), k("C")) : `<p class="note">Take off, then gear up to fire<span>${pad ? i("↑") : k("G")}</span></p>`}` : "";
    this.hud.list(arms + "<h3>Flying</h3>" + row("Nose and bank", i("LS"), k("↑", "↓", "←", "→")) + row("Power; held, afterburner", i("RT"), k("W")) + row("Less power; brake", i("LT"), k("S")) + row("Rudder", i("LB") + i("RB"), k("A", "D"))
      + row("Gear", i("↑"), k("G")) + row("Flaps in, out", i("← →"), k("R", "F")) + row("Autopilot", i("X"), k("X")) + row("Change view", i("Touchpad"), k("V")) + row("Get out, once stopped", i("Y"), k("E")) + (pad ? "" : row("Hide this list", "", k("I"))));
  }

  private showPrompt(): void {
    const dev = this.o.input.lastDevice, pad = dev === "controller", key = this.near ? `${pad ? handKind() : dev}` : ""; if (key === this.promptKey) return;
    this.promptKey = key; this.prompt.hidden = !key; if (!key) return;
    this.prompt.innerHTML = pad ? `${handIcon("Y")} Enter Plane` : dev === "touch" ? "Tap <b>Enter Plane</b>" : "<kbd>E</kbd> Enter Plane";
  }
}

/** pavement under a plane here: a runway, a taxiway, a stand */
export function hard(x: number, z: number): boolean {
  if (basePaved(x, z)) return true;
  if (x < FIELD_BOX.x0 || x > FIELD_BOX.x1 || z < FIELD_BOX.z0 || z > FIELD_BOX.z1) return false;
  const by = (ax: number, az: number, bx: number, bz: number, w: number) => { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / Math.max(1, dx * dx + dz * dz), 0, 1); return Math.hypot(x - ax - dx * t, z - az - dz * t) < w; };
  for (const r of AIRFIELD.runways) if (by(r.a[0]!, r.a[1]!, r.b[0]!, r.b[1]!, r.width / 2 + 8)) return true;
  for (const t of AIRFIELD.taxiways) for (let i = 2; i < t.pts.length; i += 2) if (by(t.pts[i - 2]!, t.pts[i - 1]!, t.pts[i]!, t.pts[i + 1]!, 24)) return true;
  for (const s of AIRFIELD.stands) if (Math.hypot(s.x - x, s.z - z) < 85) return true;
  return false;
}
/** a warplane as the rest of it here goes by: the airport's own kind of record, which nobody at the airport has */
const standing = (j: StoodJet): Plane => ({ id: -1, airline: "none" as Plane["airline"], type: "dc10", stage: "yours", stand: -1, x: j.x, y: j.y, z: j.z, yaw: j.yaw, pitch: 0, roll: 0, speed: 0, gear: 1, flaps: 0, thrust: 0, brake: 0, elevator: 0, rudder: 0, beacon: false, strobe: false, landing: false, touched: 1e9 });
const EYE = new THREE.Vector3();
const E = new THREE.Euler(), DIR = new THREE.Vector3(), FROM = new THREE.Vector3();
