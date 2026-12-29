import * as THREE from "three";
import type { Controls, Input } from "../../engine/core/Input";
import type { Player } from "../../engine/player/Player";
import { handIcon, handKind } from "../../playground/ui/padIcons";
import { list, num, obj, type ServiceSave } from "../services/save";
import { join, T, type Text } from "../services/text";
import { Angler } from "./Angler";
import { Coolbox } from "./Coolbox";
import { BOX, comes, FISH, FISH_IDS, longOf, partOf, waitFor, weighs, type Caught, type Ground } from "./fish";
import { FishMesh } from "./fishShape";
import { Rod } from "./Rod";
import { BREAKS, Tackle, type TackleEvent } from "./Tackle";

/**
 * Fishing with a rod, wherever the sea's within a cast of where he stands: off a pier, along the corniche, from a beach, or on the deck of his
 * own boat. The box is put down by him and the rod drawn out; it's cast, waited on, struck and wound in with one button held or let go of, and
 * what's caught is held up, kept on the ice or let go. Nothing's counted and nothing's timed: how hard the line's pulled is in the rod's bend,
 * the reel's click and the hum of the controller.
 */
export interface Deck { /** as it's drawn */ at: THREE.Vector3; rot: THREE.Quaternion; /** stood where it's fished from */ ready: boolean; /** the way he's turned to begin with */ yaw: number; /** where the box goes, in its own frame */ box: THREE.Vector3; turn(yaw: number): void; done(): void }
export interface FishingWorld {
  scene: THREE.Object3D; stage: HTMLElement; input: Input; player: Player; camera: THREE.PerspectiveCamera; save: ServiceSave; mobile: boolean;
  has(): boolean; day(): number; hour(): number; sun(): { rise: number; set: number }; /** 0 night … 1 day */ light(): number;
  prompt(key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null): void; toast(t: Text): void; say(t: Text): string; hints(): boolean;
  /** the sea's top as it's drawn, the ground or the bed, and how far in from the shore (under 0: sea) */
  top(x: number, z: number): number; bed(x: number, z: number): number; coast(x: number, z: number): number;
  cast(from: THREE.Vector3, dir: THREE.Vector3, far: number): number | null; soft(x: number, z: number): boolean; reef(x: number, z: number): boolean;
  /** the way the camera looks, level, rad */ look(): number; splash(x: number, z: number, k: number): void; did(what: TackleEvent | "keep" | "let" | "draw", at: THREE.Vector3, k: number): void; deck(): Deck | null; /** the picture's height, px */ tall(): number; /** a good one's been landed: those by look over */ landed(kg: number): void;
}
export interface FishingHeard { x: number; z: number; winds: number; gives: number; strain: number; tension: number }
type Phase = "none" | "set" | "rod" | "held" | "box" | "loose" | "pack";
export interface Spot { yaw: number; out: { x: number; z: number }; on: Ground }
interface Kept { box: Caught[]; knows: Record<string, number>; told: boolean }
const ease = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)), wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const V = new THREE.Vector3(), W = new THREE.Vector3(), UP = new THREE.Vector3(), SIDE = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Vector3();
const HIGH = 6.5, REACH = 8.5;

/** is this on the steep of a bank: up behind and down before within a step (not at the top edge of a wall or at its foot, where it's only one of them)? */
const steepAt = (bed: (x: number, z: number) => number, x: number, z: number): boolean => { const y = bed(x, z); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, u = Math.sin(a) * 0.7, v = Math.cos(a) * 0.7; if (bed(x + u, z + v) - y > 0.36 && y - bed(x - u, z - v) > 0.36) return true; } return false; };
/** Where he can fish from here, going by the way he faces: the water's near enough ahead, deep enough, and nothing's in the way of a cast. */
export function spotAt(o: Pick<FishingWorld, "bed" | "coast" | "cast" | "soft" | "reef">, p: THREE.Vector3, heading: number, sea = 0): Spot | null {
  if (p.y > sea + HIGH || p.y < sea - 0.6) return null; const wet = (x: number, z: number, deep: number) => o.coast(x, z) < -0.4 && o.bed(x, z) < sea - deep;
  // (stood on the ground itself, not a deck: not on the steep of a stone bank, where he'd slide in; its top's the place)
  if (Math.abs(p.y - o.bed(p.x, p.z)) < 0.5 && steepAt(o.bed, p.x, p.z)) return null;
  for (const a of [0, 0.5, -0.5]) {
    const yaw = heading + a, sx = Math.sin(yaw), sz = Math.cos(yaw), over = wet(p.x, p.z, 0.3); let d = 0.8; while (d < REACH && !wet(p.x + sx * d, p.z + sz * d, 0.35)) d += 0.6; if (d >= REACH) continue;
    // (stood out over the water he's to be at the edge of what he stands on: the line's not to go down through it)
    if (over && p.y > sea + 0.35) { const deck = o.cast(V.set(p.x + sx * 2.1, p.y + 0.6, p.z + sz * 2.1), W.set(0, -1, 0), 1.4); if (deck !== null) continue; d = 1.6; }
    if (!wet(p.x + sx * (d + 9), p.z + sz * (d + 9), 0.6) || !wet(p.x + sx * (d + 17), p.z + sz * (d + 17), 0.6)) continue;
    if (o.cast(V.set(p.x, p.y + 1.5, p.z), W.set(sx, 0.12, sz).normalize(), d + 7) !== null) continue;
    return { yaw, out: { x: p.x + sx * (d + 0.9), z: p.z + sz * (d + 0.9) }, on: "sand" };
  }
  return null;
}
/** What it is he's fishing over, where the float lies. */
export function groundAt(o: Pick<FishingWorld, "bed" | "coast" | "soft" | "reef">, x: number, z: number, from: THREE.Vector3): Ground { const deep = -o.bed(x, z); if (o.reef(x, z)) return "reef"; if (deep > 6.5) return "deep"; if (o.coast(from.x, from.z) < -0.4) return "harbour"; return o.soft(from.x, from.z) ? "sand" : "rocks"; }

export class Fishing {
  private phase: Phase = "none"; private t = 0; private readonly state: Kept;
  private rod: Rod | null = null; private box: Coolbox | null = null; private angler: Angler | null = null; private readonly tackle: Tackle;
  private readonly hand = { pull: false, pressed: false, let: false, lean: 0 }; private armed = false; private was = false; private back = false; private ask = false;
  private spot: Spot | null = null; private place = { x: 0, z: 0 }; private yaw = 0; private aim = 0; private crouched = false; private packs = false;
  private fish: FishMesh | null = null; private caught: Caught | null = null; private readonly from = new THREE.Vector3(); private readonly fromQ = new THREE.Quaternion(); private kick = 0; private clock = 0; private turning = 0; private rumbleT = 0; private lookIn = 0; private near: Spot | null = null; private idle = 0; private rnd = Math.random;
  private readonly boxAt = new THREE.Vector3(); private readonly boxQ = new THREE.Quaternion(); private readonly ears: FishingHeard = { x: 0, z: 0, winds: 0, gives: 0, strain: 0, tension: 0 };
  private readonly hint = document.createElement("div"); private hinted = ""; private readonly buttons = { reel: "Cast", busy: false, held: false, room: true, on: false };

  constructor(private readonly o: FishingWorld) {
    this.state = o.save.part<Kept>({ name: "fishing", fresh: () => ({ box: [], knows: {}, told: false }), mend: raw => { const r = obj(raw), k = obj(r.knows); return { box: list(r.box, (c): Caught | null => { const id = FISH_IDS.find(i => i === c.id); return id ? { id, kg: num(c.kg, FISH[id].kg[1], 0.05, FISH[id].kg[2]) } : null; }).slice(0, BOX), knows: Object.fromEntries(Object.keys(k).slice(0, 12).map(n => [n, num(k[n], 0, 0, 99)])), told: r.told === true }; } });
    this.tackle = new Tackle({ top: o.top, bed: o.bed, wet: (x, z) => o.coast(x, z) < -0.2 && o.bed(x, z) < o.top(x, z) - 0.28, cast: o.cast });
    this.tackle.next = () => { const e = this.tackle.end, on = groundAt(o, e.x, e.z, o.player.character.root.position), part = partOf(o.hour(), o.sun()), month = monthOf(o.day()); return { fish: comes(on, part, month, this.rnd), wait: waitFor(on, part, month, this.rnd) }; };
    this.tackle.on = (e, at) => this.heard2(e, at); this.hint.className = "flight-hint boat fishing"; this.hint.hidden = true; o.stage.append(this.hint);
  }
  /** has he the rod out (or is about to)? */
  get on(): boolean { return this.phase !== "none"; }
  /** his catch, on the ice */
  get catch(): readonly Caught[] { return this.state.box; }
  /** All of it handed over. */
  empty(): Caught[] { const all = this.state.box; this.state.box = []; this.o.save.touch(); this.box?.fill([]); return all; }
  /** the phone's buttons (null: he isn't fishing) */
  get touch(): { reel: string; busy: boolean; held: boolean; room: boolean; on: boolean } | null { if (!this.on) return null; const b = this.buttons, s = this.tackle.stage; b.busy = this.phase !== "rod" && this.phase !== "held"; b.held = this.phase === "held"; b.on = this.phase === "rod" && s === "fight"; b.room = this.state.box.length < BOX; b.reel = s === "up" || s === "back" ? "Cast" : s === "out" && this.tackle.taken ? "Strike" : "Reel"; return b; }
  heard(): FishingHeard | null { if (this.phase !== "rod") return null; const e = this.ears, k = this.tackle, p = this.o.player.character.root.position; e.x = p.x; e.z = p.z; e.winds = k.stage === "flying" ? 0 : k.winds; e.gives = k.stage === "flying" ? 0 : k.gives; e.strain = k.strain; e.tension = k.tension; return e; }

  // ---- beginning, and leaving off ------------------------------------------------------------------------------------
  /** Whether there's fishing to be done here, asked a few times a second (`free`: on his feet with nothing in hand). */
  offer(real: number, free: boolean): void {
    const { o } = this; if (this.on || !free) { if (this.ask) { this.ask = false; o.prompt("fish", null); } this.near = null; this.idle = 0; return; } if ((this.lookIn -= real) > 0) return; this.lookIn = 0.22; const p = o.player.character.root.position, has = o.has();
    this.near = Math.hypot(o.player.move.vx, o.player.move.vz) < 2.4 ? spotAt(o, p, o.player.move.heading) : null; this.idle = this.near && !has ? this.idle + 0.22 : 0;
    // (said once, to somebody who stops to look out at the water)
    if (!has && this.idle > 3.5 && !this.state.told) { this.state.told = true; o.save.touch(); o.toast(T("You could fish here. Rods are sold at the Sharq fish market, or on your phone from Baitna Supplies", "تقدر تحدق هني. الخيط والسنارة بسوق السمك بشرق أو من تموين بيتنا بالتلفون")); }
    const s = this.near; this.ask = !!s && has; o.prompt("fish", s && has ? { text: T("Fish here", "حداق"), at: () => ({ x: p.x + Math.sin(s.yaw) * 1.4, z: p.z + Math.cos(s.yaw) * 1.4 }), r: 1.8, act: () => this.begin(s) } : null);
  }
  /** is there anywhere to fish where he stands? (nothing's leant on then) */
  get offering(): boolean { return this.ask && !this.on; }
  /** The box down and the rod out (`spot` null: on his own boat's deck). */
  begin(spot: Spot | null): void {
    const { o } = this, c = o.player.character, p = c.root.position; if (this.on) return; this.ask = false; o.prompt("fish", null); this.rod ??= new Rod(o.scene); this.box ??= new Coolbox(o.scene); this.angler ??= new Angler(c); this.spot = spot; this.phase = "set"; this.t = 0; this.packs = false; this.armed = false; this.was = true; this.turning = 0; this.yaw = spot?.yaw ?? o.deck()?.yaw ?? o.look(); if (!spot) this.turning = 1.6;
    this.place = { x: p.x, z: p.z }; this.angler.begin(); this.angler.shown = false; this.rod.shown = false; this.box.fill(this.state.box); this.crouched = !spot || o.player.crouched; if (!this.crouched) o.player.toggleCrouch(); this.sets(0);
  }
  /** Everything away at once: he's been knocked down, or carried off somewhere. */
  abandon(): void {
    if (!this.on) return; this.phase = "none"; this.angler?.undo(); if (this.angler) this.angler.shown = false; if (this.rod) this.rod.shown = false; if (this.box) this.box.shown = 0; this.drop(); this.o.prompt("keep", null); this.say(null); if (!this.crouched && this.o.player.crouched) this.o.player.toggleCrouch(); this.crouched = true; const d = this.o.deck(); d?.done();
  }
  private drop(): void { this.fish?.dispose(); this.fish = null; this.caught = null; }
  /** Pack up: the line in first, if it's out. */
  leave(): void { if (this.phase !== "rod") return; const s = this.tackle.stage; if (s === "fight" || s === "lift" || s === "ready") return; this.packs = true; this.tackle.windIn(); }

  /** Before he's told what's asked of him: the buttons read, and what they'd do on foot held off. */
  hold(ctl: Controls, game: boolean): void {
    const h = this.hand, { input } = this.o; if (!this.on) return; const pull = game && (input.padHeld("RT") || input.keyHeld("Space") || input.punchHeld), back = game && (input.padTapped("B") || input.tapped("KeyZ")); if (!pull) this.armed = true; h.pull = pull && this.armed && this.phase === "rod" && !this.packs; h.pressed = h.pull && !this.was; h.let = !h.pull && this.was; this.was = h.pull; this.back = back;
    const s = this.tackle.stage, free = this.phase === "rod" && s === "up" && !this.packs; h.lean = this.phase === "rod" && s === "fight" ? THREE.MathUtils.clamp(-ctl.moveX, -1, 1) : 0; if (free) { ctl.moveX *= 0.6; ctl.moveY *= 0.6; this.idle = ctl.moveX || ctl.moveY ? 0 : 1; } else ctl.moveX = ctl.moveY = 0; ctl.jump = ctl.punch = ctl.crouch = ctl.sprint = ctl.dash = false; ctl.aim = 0;
  }
  /** Where that has him: stood there, turned to his line (null: he goes as he likes, the rod in his hand). */
  get kept(): { x: number; z: number; yaw: number } | null { if (!this.on || (this.phase === "rod" && this.tackle.stage === "up" && !this.packs && !this.idle)) return null; return { x: 0, z: 0, yaw: this.yaw }; }
  /** the way the camera's to come round to: to see what he's caught, and back out over the water after (null: wherever it's turned) */
  turn(): number | null { return this.phase === "held" ? this.yaw + 2.55 : this.turning > 0 ? this.yaw : null; }
  /** how far to the side of the view he's stood, and how close it's in (FollowCamera's `apart`, `aim`) */
  get apart(): number { return !this.on || this.phase === "pack" ? 0 : this.phase === "held" || this.phase === "box" ? 0.12 : 1; }
  get close(): number { return this.phase === "held" ? 0.55 : 0; }
  undo(): void { this.angler?.undo(); }

  // ---- once a frame, after he's drawn -----------------------------------------------------------------------------------
  /** `free`: still on his feet (or the deck), nothing else having hold of him. */
  frame(dt: number, real: number, free: boolean): void {
    if (!this.on) { if (this.angler && this.angler.k > 0) { this.angler.step(dt); this.angler.apply(this.rod!); } return; } if (!free) { this.abandon(); return; }
    const { o } = this, a = this.angler!, rod = this.rod!, k = this.tackle, deck = o.deck(); this.t += dt; this.clock += dt; this.turning = Math.max(0, this.turning - real);
    if (this.phase === "set") { if (deck && !deck.ready) this.t = Math.min(this.t, 0.3); this.sets(Math.min(1, this.t / 0.75)); if (this.t > 0.75 && !this.crouched) { this.crouched = true; o.player.toggleCrouch(); } if (this.t > (deck ? 0.8 : 1.15)) { this.phase = "rod"; this.t = 0; a.begin(); rod.begin(); a.shown = true; k.stage = "up"; this.fresh = true; } }
    else this.sets(1);
    if (this.phase === "rod") this.fishes(dt, a, rod, k, deck);
    else if (this.phase === "held") this.shows(a);
    else if (this.phase === "box") this.stows(a);
    else if (this.phase === "loose") this.frees(a);
    else if (this.phase === "pack") { a.want = "away"; rod.out = 1 - ease((this.t - 0.1) / 0.6); if (this.t > 0.65) a.shown = false; if (this.t > 0.7 && !this.crouched) { /* (down for the box) */ } this.sets(1 - ease((this.t - 1.0) / 0.5)); if (this.t > 0.6 && this.t < 0.7 + dt && this.stoop) { this.stoop = false; if (!deck && !o.player.crouched) { o.player.toggleCrouch(); this.crouched = false; } } if (this.t > 1.55) { this.phase = "none"; if (!this.crouched && o.player.crouched) o.player.toggleCrouch(); this.crouched = true; this.box!.shown = 0; rod.shown = false; this.say(null); deck?.done(); return; } }
    // ---- drawn: his arms to the rod, the rod bent by its line, the line to what's on it
    if (this.phase !== "set") {
      a.load = k.stage === "fight" ? Math.min(1, k.tension / 34) : k.stage === "lift" || k.stage === "ready" ? Math.min(0.35, k.tension / 80) : 0; a.lean = this.hand.lean; const at = this.phase === "held" ? a.fist : k.stage === "up" || k.stage === "back" ? null : k.end; a.looks = at; a.step(dt); a.apply(rod); rod.shown = a.k > 0.35;
      const held = this.phase !== "rod", end = held && this.fish ? this.mouth(W) : k.end; rod.hold(a.seat, a.rodQ, end, held ? 0.6 : k.tension, dt); if (this.phase === "rod" && !this.packed) k.update(dt, this.hand, rod.tip, this.aim); this.line(rod, k, held);
    }
    this.feels(real, k); this.hints(k, real);
  }
  private fresh = false; private stoop = false; private packed = false;
  private fishes(dt: number, a: Angler, rod: Rod, k: Tackle, deck: Deck | null): void {
    const { o } = this, p = o.player.character.root.position; if (this.fresh) { a.want = this.t < 0.3 ? "away" : "carry"; rod.out = ease((this.t - 0.38) / 0.7); if (this.t > 0.38 && this.t - dt <= 0.38) o.did("draw", p, 1); this.packed = true; if (this.t < 1.1) { this.hand.pull = this.hand.pressed = this.hand.let = false; return; } this.fresh = false; this.packed = false; rod.out = 1; k.begin(rod.tip); }
    const s = k.stage; if (s === "back") { this.aim = o.look(); this.yaw = this.toward(this.yaw, this.aim, dt * 5); } else if (s !== "up") { const e = k.end; if (Math.hypot(e.x - p.x, e.z - p.z) > 2.5) this.yaw = this.toward(this.yaw, Math.atan2(e.x - p.x, e.z - p.z), dt * 2.4); } else this.yaw = o.player.move.heading;
    if (deck && s !== "up") deck.turn(this.yaw); a.want = s === "back" ? "back" : s === "flying" && this.t - this.threw < 0.5 ? "forth" : s === "fight" ? "fight" : s === "lift" || s === "ready" ? "lift" : s === "up" ? (this.idle ? "wait" : "carry") : "wait";
    rod.turn += Math.min(14, k.winds * 9) * dt;
    if (this.back) { if (s === "fight") { k.letGo(); o.did("off", k.end, 0.4); } else this.leave(); }
    if (!deck && Math.hypot(p.x - this.place.x, p.z - this.place.z) > 6 && s === "up") this.packs = true; if (this.packs && s === "up") { this.phase = "pack"; this.t = 0; this.stoop = Math.hypot(p.x - this.place.x, p.z - this.place.z) < 1.6; this.crouched = true; return; }
    // the fish on it, as it's seen: under the water when it's near, and up out of it
    if (k.fish && (s === "fight" || s === "lift" || s === "ready")) { if (this.caught !== k.fish) { this.drop(); this.caught = k.fish; this.fish = new FishMesh(k.fish.id, longOf(k.fish) / 100); o.scene.add(this.fish.mesh); this.kick = 1; } this.hangs(k, rod, s === "fight"); } else if (this.fish) this.drop();
    if (s === "ready" && this.t - this.readied > 0.3) { this.phase = "held"; this.soon = null; this.t = 0; this.from.copy(this.fish!.mesh.position); this.fromQ.copy(this.fish!.mesh.quaternion); this.armed = false; this.asks(); if (this.caught!.kg > 0.9) o.landed(this.caught!.kg); }
    if (s !== "ready") this.readied = this.t; if (s === "back" || s === "up") this.threw = this.t;
  }
  private threw = 0; private readied = 0;
  private toward(a: number, b: number, k: number): number { return a + wrap(b - a) * Math.min(1, k); }

  /** the fish on the line: swimming its own way under it, or hanging from it by the mouth */
  private hangs(k: Tackle, rod: Rod, swims: boolean): void {
    const f = this.fish!, m = f.mesh; m.position.copy(k.end); if (swims) { const v = k.vel, far = Math.hypot(v.x, v.z); W.set(rod.tip.x - k.end.x, 0, rod.tip.z - k.end.z).normalize().multiplyScalar(0.7); if (far > 0.05) W.addScaledVector(V.set(v.x, 0, v.z), 0.9); this.lie(m.quaternion, W.normalize(), UP.set(0, 1, 0), 0.12); m.position.y -= 0.1 * f.long; f.flex(0.55 * Math.sin(this.clock * (k.run ? 17 : 8)) * (0.3 + 0.7 * k.left)); return; }
    W.subVectors(rod.tip, k.end).normalize(); const right = UP.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)); this.lie(m.quaternion, W, right, 0.25); this.kick = Math.max(0.12, this.kick - 0.004); f.flex(0.75 * this.kick * Math.sin(this.clock * 15) * Math.max(0, Math.sin(this.clock * 1.9)) + 0.1);
  }
  /** turned so that its head's toward `head` and its back toward `back`, eased */
  private lie(q: THREE.Quaternion, head: THREE.Vector3, back: THREE.Vector3, k: number): void { SIDE.crossVectors(back, head).normalize(); E.crossVectors(head, SIDE); q.slerp(Q.setFromRotationMatrix(M.makeBasis(SIDE, E, head)), k); }
  private mouth(out: THREE.Vector3): THREE.Vector3 { return out.copy(this.fish!.mesh.position); }

  private asks(): void { const c = this.caught!, { o } = this, f = FISH[c.id]; o.prompt("keep", this.state.box.length < BOX ? { text: join(T("Keep the ", "خذ ال"), f.name), at: () => this.boxAt, r: 2.6, act: () => this.keep() } : null); }
  /** Held up by the line at its mouth, turned a little this way and that, kicking now and then. */
  private shows(a: Angler): void {
    const f = this.fish!, k = ease(this.t / 0.55), m = f.mesh; a.want = "hold"; W.copy(a.fist).y -= 0.035; m.position.lerpVectors(this.from, W, k); const sw = 0.1 * Math.sin(this.clock * 1.7) * Math.exp(-this.t * 0.35) + 0.03 * Math.sin(this.clock * 0.9); V.set(Math.sin(this.yaw) * sw, 1, Math.cos(this.yaw) * sw).normalize(); UP.set(-Math.cos(this.yaw + 0.35), 0, Math.sin(this.yaw + 0.35)); this.lie(Q, V, UP, 1); m.quaternion.slerpQuaternions(this.fromQ, Q, k); this.kick = Math.max(0.05, this.kick * 0.996); f.flex(0.1 + 0.6 * this.kick * Math.sin(this.clock * 13) * Math.max(0, Math.sin(this.clock * 1.35) - 0.35)); if (this.back) this.soon = "let"; if (this.soon && this.t > 0.5) { if (this.soon === "keep") this.keep(); else this.letGo(); }
  }
  /** asked for as his hand was still going to it: done once he has it */
  private soon: "keep" | "let" | null = null;
  keep(): void { if (this.phase !== "held") return; if (this.t < 0.5) { this.soon = "keep"; return; } const { o } = this; o.prompt("keep", null); this.phase = "box"; this.t = 0; this.from.copy(this.fish!.mesh.position); this.fromQ.copy(this.fish!.mesh.quaternion); if (!o.deck() && !o.player.crouched) { this.crouched = false; o.player.toggleCrouch(); } }
  /** Down onto the ice, tail over the edge if it's a long one. */
  private stows(a: Angler): void {
    const { o } = this, f = this.fish, box = this.box!; if (f) { const u = ease((this.t - 0.3) / 0.6), m = f.mesh; box.slot(this.state.box.length, f.long, W, Q); W.applyQuaternion(this.boxQ).add(this.boxAt); Q.premultiply(this.boxQ); m.position.lerpVectors(this.from, W, u); m.position.y += 0.16 * Math.sin(Math.PI * u) - 0.25 * ease(this.t / 0.3) * (1 - u); m.quaternion.slerpQuaternions(this.fromQ, Q, u); f.flex(0.12 + 0.2 * u);
      if (this.t > 0.95) { this.state.box.push({ ...this.caught! }); o.save.touch(); box.fill(this.state.box); o.did("keep", this.boxAt, 1); this.drop(); this.know("keep"); } }
    a.want = this.t > 0.6 ? "carry" : "hold"; if (this.t > 1.0) this.again();
  }
  letGo(): void { if (this.phase !== "held") return; this.o.prompt("keep", null); this.phase = "loose"; this.t = 0; this.from.copy(this.fish!.mesh.position); this.fromQ.copy(this.fish!.mesh.quaternion); this.know("let"); }
  /** Swung out and let go of: over the edge, or into the shallows. */
  private frees(a: Angler): void {
    const { o } = this, f = this.fish; a.want = this.t < 0.45 ? "hold" : "carry"; if (!f) { if (this.t > 0.6) this.again(); return; } const p = o.player.character.root.position, far = this.spot ? Math.min(6.5, Math.max(1.5, Math.hypot(this.spot.out.x - p.x, this.spot.out.z - p.z))) : 1.9, x = p.x + Math.sin(this.yaw) * far, z = p.z + Math.cos(this.yaw) * far, top = o.top(x, z), u = (this.t - 0.25) / (0.42 + 0.09 * far); if (u <= 0) { this.shows(a); return; } this.t = Math.max(this.t, 0.26);
    const y0 = this.from.y, y = y0 + (top - y0) * u + (0.5 + 0.12 * far) * 4 * u * (1 - u) * 0.5; f.mesh.position.set(this.from.x + (x - this.from.x) * u, y, this.from.z + (z - this.from.z) * u); this.lie(f.mesh.quaternion, W.set(Math.sin(this.yaw), 0.6 - 1.5 * u, Math.cos(this.yaw)).normalize(), UP.set(0, 1, 0), 0.16); f.flex(0.5 * Math.sin(this.clock * 19)); if (u >= 1) { const k = Math.min(1, 0.25 + 0.25 * this.caught!.kg); o.splash(x, z, k); o.did("let", f.mesh.position, k); this.drop(); }
  }
  private again(): void { const { o } = this; if (!this.crouched && o.player.crouched) o.player.toggleCrouch(); this.crouched = true; this.phase = "rod"; this.t = 1.2; this.fresh = false; this.readied = this.threw = this.t; this.tackle.unhook(this.rod!.tip); this.armed = false; this.turning = 1.3; }

  /** the box beside him, `k` of the way down from his hand to the ground */
  private sets(k: number): void {
    const { o } = this, b = this.box!, d = o.deck(); if (d) { this.boxAt.copy(d.box).applyQuaternion(d.rot).add(d.at); this.boxQ.copy(d.rot); b.set(this.boxAt, this.boxQ, ease(k * 1.6)); return; }
    if (this.phase === "set" && this.t < 0.05) { const f = this.footing(); this.boxAt.set(f.x, f.y, f.z); this.boxQ.setFromAxisAngle(UP.set(0, 1, 0), f.yaw); }
    V.copy(this.boxAt); V.y += 0.3 * (1 - ease(k)); b.set(V, this.boxQ, ease(k * 3));
  }

  /** where the box stands beside him, all of it on what he's stood on: to his left if it can be, else further round behind him */
  private footing(): { x: number; y: number; z: number; yaw: number } {
    const { o } = this, p = o.player.character.root.position; let best = { x: p.x, y: p.y, z: p.z, yaw: this.yaw, off: Infinity };
    for (const [round, far] of [[1.45, 0.64], [1.9, 0.64], [2.3, 0.66], [-1.6, 0.68], [2.75, 0.7], [-2.1, 0.68], [3.14, 0.74]] as const) {
      const a = this.yaw + round, x = p.x + Math.sin(a) * far, z = p.z + Math.cos(a) * far, yaw = this.yaw + 0.22, s = Math.sin(yaw), c = Math.cos(yaw); let lo = Infinity, hi = -Infinity;
      for (const [u, v] of [[0.3, 0.2], [-0.3, 0.2], [0.3, -0.24], [-0.3, -0.24], [0, 0]] as const) { const dn = o.cast(V.set(x + c * u + s * v, p.y + 1, z - s * u + c * v), W.set(0, -1, 0), 2.6), y = dn === null ? p.y - 1.6 : p.y + 1 - dn; lo = Math.min(lo, y); hi = Math.max(hi, y); }
      const off = hi - lo + Math.max(0, Math.abs(hi - p.y) - 0.25); if (off < best.off - 0.05) best = { x, y: (hi + lo) / 2, z, yaw, off }; if (off < 0.05) break;
    }
    return best;
  }

  private line(rod: Rod, k: Tackle, held: boolean): void {
    const { o } = this, s = k.stage, at = held && this.fish ? this.mouth(W) : k.end, light = o.light(), tall = o.tall(), fishOn = held || s === "fight" || s === "lift" || s === "ready"; if (held && !this.fish) at.copy(rod.tip).y -= 0.7; const d = rod.tip.distanceTo(at), slack = s === "flying" ? d * 0.05 : s === "out" ? (k.taken ? 0 : 0.02 + Math.min(0.02, Math.max(0, k.length - d) * 0.3)) : s === "fight" ? Math.max(0, k.length - d) : held ? 0.35 * ease((this.phase === "held" ? this.t : 1) / 0.8) + 0.004 : 0.004;
    rod.draw(at, slack, s === "out" || s === "fight" || s === "flying" ? this.under : null, o.camera, tall, light, s === "fight" ? k.strain : 0); if (fishOn) { rod.drop(rod.short(at, slack, 0.75, E), 0, 0, o.camera, 1 - light, true); } else { const lean = s === "out" ? Math.min(0.5, k.winds * 0.25 + k.dip) : 0, l = Math.hypot(rod.tip.x - at.x, rod.tip.z - at.z) || 1; rod.drop(at, ((rod.tip.x - at.x) / l) * lean, ((rod.tip.z - at.z) / l) * lean, o.camera, 1 - light, s === "out"); }
  }
  private readonly under = (x: number, z: number): number => (this.o.coast(x, z) < -0.2 ? this.o.top(x, z) : this.o.bed(x, z));

  // ---- felt, heard and said ------------------------------------------------------------------------------------------------
  private heard2(e: TackleEvent, at: THREE.Vector3): void {
    const { o } = this, i = o.input; o.did(e, at, e === "splash" ? Math.min(1, 0.3 + 0.25 * (this.tackle.fish?.kg ?? 0.5)) : 1); if (e === "plop") o.splash(at.x, at.z, 0.12); else if (e === "nibble") { i.rumble(0, 0.22, 70); i.buzz(20); o.splash(at.x, at.z, 0.03); } else if (e === "take") { i.rumble(0.5, 0.55, 240); i.buzz(120); o.splash(at.x, at.z, 0.12); } else if (e === "set") { i.rumble(0.35, 0.3, 140); this.know("set"); } else if (e === "splash") o.splash(at.x, at.z, Math.min(0.9, 0.2 + 0.22 * (this.tackle.fish?.kg ?? 0.5))); else if (e === "clear") o.splash(at.x, at.z, 0.4); else if (e === "broke") { i.rumble(0.8, 0.4, 160); i.buzz(60); this.tell(T("The line's parted. Let it run when it pulls that hard", "انقطع الخيط. رخّه إذا سحب جذي")); } else if (e === "off") this.tell(T("It's off the hook: keep the line tight", "فلتت: خل الخيط مشدود")); else if (e === "missed") this.tell(T("It's had the bait", "أكل الطعم وراح")); else if (e === "dry") this.tell(T("Cast it out over the water", "ارمه على الماي")); else if (e === "whoosh") { i.rumble(0.12, 0.3, 90); this.know("cast"); }
  }
  /** the line's pull in the hands: a low hum that grows with it, ticking as line's taken */
  private feels(real: number, k: Tackle): void { if (this.phase !== "rod" || (this.rumbleT -= real) > 0) return; this.rumbleT = 0.085; if (k.stage !== "fight") return; const f = k.tension / BREAKS; this.o.input.hum(Math.min(0.75, 0.04 + 0.3 * f * f + 0.55 * k.strain), Math.min(0.6, 0.05 + 0.18 * f + (k.gives > 0.2 ? 0.28 : 0)), 150); if (k.strain > 0.5 || k.gives > 0.4) this.o.input.buzz(18); }
  private word: Text | null = null; private wordT = 0; private tell(t: Text): void { this.word = t; this.wordT = 3.6; }
  private know(what: string): void { const n = this.state.knows[what] ?? 0; if (n < 9) { this.state.knows[what] = n + 1; this.o.save.touch(); } }
  private hints(k: Tackle, real: number): void {
    const { o } = this, dev = o.input.lastDevice, i = (p: Parameters<typeof handIcon>[0], key: string, t: string) => (dev === "controller" ? handIcon(p) : dev === "touch" ? `<b>${t}</b>` : `<kbd>${key}</kbd>`), new_ = (what: string, n = 3) => o.hints() && (this.state.knows[what] ?? 0) < n, s = k.stage; this.wordT -= real; let say: string | null = null;
    if (this.phase === "held" && this.caught) { const c = this.caught, f = FISH[c.id]; say = `<span><strong>${o.say(f.name)}</strong> ${o.say(weighs(c.kg))}, ${Math.round(longOf(c))} cm</span>${this.t > 0.5 ? `${this.state.box.length < BOX ? "" : `<span>${o.say(T("the box is full", "الثلاجة متروسة"))}</span>`}${dev === "touch" ? "" : `<span>${i("B", "Z", "Let go")} ${o.say(T("Let it go", "هدها"))}</span>`}` : ""}`; }
    else if (this.wordT > 0 && this.word) say = o.say(this.word);
    else if (this.phase === "rod" && !this.fresh && !this.packs) {
      if ((s === "up" || s === "back") && new_("cast")) say = s === "up" ? `Hold ${i("RT", "Space", "Cast")} to draw back, let go to cast` : "The further back, the further out"; else if (s === "out" && new_("set")) say = k.taken ? `${i("RT", "Space", "Strike")} now, while it's under` : "Wait till the float goes under"; else if (s === "fight" && new_("keep", 2) && new_("let", 2)) say = k.strain > 0.35 ? "Ease off: let it run" : `Hold ${i("RT", "Space", "Reel")} to reel it in${dev === "touch" ? "" : `, ${i("LS", "A D", "")} leans the rod`}`; else if (s === "up" && this.t < 12 && new_("cast", 6)) say = `${i("B", "Z", "Put away")} puts the rod away`;
    }
    this.say(say);
  }
  private say(html: string | null): void { const k = `${this.o.input.lastDevice === "controller" ? handKind() : ""}${html ?? ""}`; if (k === this.hinted) return; this.hinted = k; this.hint.hidden = !html; this.hint.classList.toggle("held", this.phase === "held"); if (html) this.hint.innerHTML = html; }
}
/** the month a day of the game's falls in, January 0 (its first day's the first of March) */
export function monthOf(day: number): number { let d = (((Math.floor(day) + 59) % 365) + 365) % 365, m = 0; for (const n of [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]) { if (d < n) break; d -= n; m++; } return m; }
