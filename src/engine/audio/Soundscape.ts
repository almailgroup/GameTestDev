import { DrillSound, type DrillHeard, type Ear } from "./DrillSound";
import { rifleShot } from "./RifleSound";
import { RangeSound } from "./RangeSound";
import * as THREE from "three";
import { options } from "../core/options";
import { SOUND_SPOTS, type SoundKind } from "../../world/env/soundSpots";
import { carEnergy, emptyHearing, emptyMix, mixAt, panOf, VOICES, type Hearing, type Mix, type Source } from "./mix";
import { Density, nearestOf, SegmentIndex } from "./places";
import { TyreSound, type TyreHeard } from "./TyreSound";
import { Bank } from "./bank";
import { PlaneSound, type PlaneNear } from "./PlaneSound";
import { OwnPlane, type PlaneHeardFrom } from "./OwnPlane";
import { JetSound, type JetHeard } from "./JetSound";
import { OwnJet, type JetHeardFrom } from "./OwnJet";
import { OwnBoat, type BoatHeardFrom } from "./OwnBoat";
import { TackleSound, type TackleHeard } from "./TackleSound";
import { OwnCar, TrafficSound, type CarHeard, type Passing } from "./CarSounds";
import { CallToPrayer, RECORDINGS } from "./CallToPrayer";
import type { Mosques } from "../../world/real/mosques";
import { plain, soundOf, type CarSound } from "./engines";

/**
 * Kuwait's soundscape, in Web Audio: wind over the city's concrete and the desert's sand (and its
 * whistle over the dunes), the ring roads' distant hum, the cars going by, each its own engine and
 * tyres (CarSounds.ts), the city's hum, people talking where there's a crowd of them (on foot), Souq Al-Mubarakiya's talk and its grill, waves
 * at the Gulf Road seawall and gulls over it, birds at first light, crickets after dark, and out at
 * the winter camps a diesel generator now and then and the fire pits crackling. Then the car you
 * drive (`car`: engines.ts says what each has, its door, its starter; `tyres`: TyreSound.ts; `horn`), your footsteps,
 * and now and then a crash (`play`); the air force's jets going over (JetSound.ts) or flown (OwnJet.ts). And five times a day the call to prayer, from the mosques about (CallToPrayer.ts).
 *
 * Nearly all of it is CC0 recordings (public/assets/audio, see its CREDITS.md), fetched as they're
 * first wanted (bank.ts). Where each is heard from and how loud is worked out ~15 times a second
 * (`mix.ts`, pure); each sound is panned to its side of the camera. A browser only lets sound start
 * after a tap, a key or a controller's button, so it waits for the first (one while the game was loading will do). N (or the speaker in the phone's top bar) turns it
 * off and on, kept on this device; it's silent while the game is paused (the menu, the map) and stops while the page is
 * hidden.
 */

/** what the soundscape needs to know of the world */
export interface Surroundings {
  /** every road (only the highways and main roads are used) */
  roads: readonly { kind: string; pts: readonly (readonly [number, number])[] }[];
  /** how far inland a point is, m (− at sea) */
  coastAt(x: number, z: number): number;
  /** 0 open desert … 1 in the city */
  urbanAt(x: number, z: number): number;
  /** the ground's (or the sea's) height */
  floorAt(x: number, z: number): number;
  /** where people gather (cafés, shops, co-ops, queues): how commercial a street is */
  hangouts?: readonly { kind: string; x: number; z: number; room: number }[];
  /** the traffic, for the cars going by */
  traffic?: { near(x: number, z: number, r: number): readonly { uid: number; x: number; z: number; speed: number; wrecked: boolean; kind: { name: string; mass: number } }[] } | null;
  /** the airport's planes with their engines running */
  planes?: { readonly heard: readonly PlaneNear[] } | null;
  /** the air force's jets with their engines running (not the one you're flying: that's `jet`) */
  jets?: { readonly heard: readonly JetHeard[] } | null;
  /** how busy it is with people round a point, 0 … 1 (instead of `hangouts`, where they come and go) */
  bustleAt?(x: number, z: number): number;
  /** people sat talking close by at a camp, 0 … 1 */
  company?(): number;
  /** how far the nearest gull of a flock at sea is, m */
  flock?(): number;
  /** where the mosques are, once they're known: the call to prayer comes from them */
  mosques?(): Mosques | null;
  /** a phone: fewer of the cars going by have a voice of their own */
  mobile?: boolean;
}

/** the weather and the hour, as Environment has them */
export interface Sky { timeOfDay: number; /** how long a day lasts, real minutes */ dayMinutes?: number; now: { wind: number; windX: number; windZ: number; dust: number; rain?: number } }

const HORNS = ["hornA", "hornB", "hornC"] as const;
const NO_PLANES: readonly PlaneNear[] = [], NO_JETS: readonly JetHeard[] = [];
const NONE: readonly Passing[] = [];
/** how often the mix is worked out, s */
const TICK = 1 / 15;

interface Chan { gain: GainNode; pan: StereoPannerNode | null; filter: BiquadFilterNode | null; tc: number; lo: number; hi: number; trim: number }

export class Soundscape {
  /** whether sound is on (the player's choice, kept) */
  on = true;
  /** the player's volume, 0 … 1 */
  volume = 0.8;
  /** told when sound is turned on or off (to say so) */
  onToggle: ((on: boolean) => void) | null = null;
  /** the mix last worked out (for a look in the console) */
  readonly mix: Mix = emptyMix();
  readonly hearing: Hearing = emptyHearing();

  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  /** as loud as `master`, but on this side of the walls */
  private within: GainNode | null = null;
  private wall: BiquadFilterNode | null = null;
  private hush: GainNode | null = null;
  /** 0 out of doors … 1 well inside a building: how much of the street the walls keep out */
  indoors = 0;
  /** how far under water you are, 0 … 1: the world above goes dull and far off, and the water's heard round you */
  submerged = 0;
  /** 0 on foot … 1 in a car: people's talk isn't heard in one, and the city only as a rumble */
  driving = 0;
  private deep: GainNode | null = null;
  private readonly chans = new Map<keyof Mix, Chan>();
  private bank: Bank | null = null;
  /** the beds not playing yet: each sent for, and started, the first time it's to be heard */
  private readonly beds: { voice: keyof Mix; file: string; key: string; bus: GainNode; rate: number; from: number; wait: boolean }[] = [];
  private passing: TrafficSound | null = null;
  private jets: PlaneSound | null = null;
  private force: JetSound | null = null;
  /** the Patriots' drill: what's going on (null: none), and its sound */
  drills: readonly (DrillHeard | null)[] = []; private readonly drilled: DrillSound[] = []; private drillSound: (() => DrillSound) | null = null;
  /** the call to prayer, from the mosques about (CallToPrayer.ts) */
  calls: CallToPrayer | null = null;
  private flown: OwnPlane | null = null;
  private flownJet: OwnJet | null = null;
  private sailed: OwnBoat | null = null;
  private own: OwnCar | null = null;
  private readonly notes = new Map<string, { sound: CarSound; big: number }>();
  /** the car you're in (null: in none), and what's between its cabin and the street: open from outside */
  private mine: CarSound | null = null;
  private street: { glass: BiquadFilterNode; gain: GainNode; shut: boolean } | null = null;
  private readonly near: Passing[] = [];
  private readonly fileExt: "ogg" | "m4a";
  private readonly highways: SegmentIndex;
  private readonly mains: SegmentIndex;
  private readonly shops: Density;
  private spotsVersion = -1;
  private readonly spots: Record<SoundKind, { x: number; z: number }[]> = { chatter: [], grill: [], fire: [], generator: [] };
  private wait = 0;
  private clock = 0;
  private paused = false;
  private nudge = 0;
  private readonly dir = new THREE.Vector3();
  /** (the hearing's own sources, in the lists `nearestOf` fills) */
  private readonly grillOut: Source[] = [this.hearing.grill];
  private readonly fireOut: Source[] = [this.hearing.fire];
  private readonly genOut: Source[] = [this.hearing.generator];
  private readonly buttons: HTMLButtonElement[] = [];

  constructor(private readonly world: Surroundings) {
    // (kept with the player's other settings; changed there, by N or by a button, it's heard at once)
    this.on = options.get("sound.on");
    this.volume = options.get("sound.volume");
    options.on("sound", () => this.follow());
    this.highways = new SegmentIndex(world.roads.filter(r => r.kind === "highway"));
    this.mains = new SegmentIndex(world.roads.filter(r => r.kind === "main"));
    const busy: Record<string, number> = { browse: 1, queue: 1.4, chat: 1, sit: 0.8, stroll: 0.6, wait: 0.25 };
    this.shops = new Density((world.hangouts ?? []).map(h => ({ x: h.x, z: h.z, w: (busy[h.kind] ?? 0.3) * Math.min(h.room, 6) })));
    // (Safari on an iPhone can't always decode Opus in Ogg: it gets the AAC)
    const a = typeof Audio !== "undefined" ? new Audio() : null;
    this.fileExt = a?.canPlayType('audio/ogg; codecs="opus"') === "probably" ? "ogg" : "m4a";
    // the first tap or key lets sound start (and wakes it after the system stopped it, as iOS does for a call)
    const wake = () => { if (this.on) this.start(); };
    for (const ev of ["pointerdown", "pointerup", "touchend", "keydown", "click"]) window.addEventListener(ev, wake, { capture: true, passive: true });
    // N turns it off and on (a key handler of its own: a key press is what lets a browser start sound)
    window.addEventListener("keydown", e => {
      if (e.code !== "KeyN" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      this.toggle();
    });
    document.addEventListener("visibilitychange", () => this.settle());
  }

  /** Turn sound off or on (and keep the choice). */
  toggle(on = !this.on): boolean {
    options.set("sound.on", on);
    this.onToggle?.(on);
    return on;
  }

  setVolume(v: number): void {
    options.set("sound.volume", Math.max(0, Math.min(1, v)));
  }

  /** as the settings have it now */
  private follow(): void {
    const was = this.on;
    this.on = options.get("sound.on");
    this.volume = options.get("sound.volume");
    if (this.calls) this.calls.volume = options.get("sound.prayer");
    if (this.on && !was) this.start();
    this.settle();
    if (this.on !== was) for (const b of this.buttons) this.label(b);
  }

  /** A button that turns sound off and on, showing which it is (for the phone's top bar). */
  button(b: HTMLButtonElement): HTMLButtonElement {
    this.buttons.push(b);
    this.label(b);
    return b;
  }

  /** Once a frame: where the camera is, the hour and weather, and whether the game is paused. */
  update(dt: number, camera: THREE.Camera, sky: Sky, paused: boolean): void {
    this.clock += dt;
    if (paused !== this.paused) { this.paused = paused; this.settle(); }
    // (a tap while it was still loading came before there was anything here to hear it, and a controller's buttons
    // make no event at all: so it's looked at too, till it's playing)
    if (this.wanted && this.ctx?.state !== "running" && (this.nudge -= dt) <= 0) {
      this.nudge = 0.4;
      if (navigator.userActivation?.hasBeenActive) this.start();
    }
    if (!this.ctx || this.ctx.state !== "running") return;
    // (a camera that's nowhere for a moment is heard from nowhere: nothing's changed till it's somewhere again)
    if (!Number.isFinite(camera.position.x + camera.position.y + camera.position.z)) return;
    // (a jet goes by too fast for the rest's fifteen a second)
    this.force?.update(this.paused ? 0 : Math.min(0.3, dt), this.world.jets?.heard ?? NO_JETS, camera.position.x, camera.position.y, camera.position.z, this.side, this.hearing);
    for (let i = 0; i < this.drills.length; i++) if (this.drills[i] || this.drilled[i]) (this.drilled[i] ??= this.drillSound!()).update(this.paused ? 0 : Math.min(0.3, dt), this.drills[i]!, this.ears(camera));
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = TICK;
    const under = this.submerged;
    this.wall?.frequency.setTargetAtTime(20000 * Math.pow(0.028, Math.max(this.indoors, under)), this.ctx.currentTime, under ? 0.08 : 0.25);
    this.hush?.gain.setTargetAtTime((1 - 0.55 * this.indoors) * (1 - 0.6 * under), this.ctx.currentTime, under ? 0.08 : 0.25);
    if (under > 0 && !this.deep && this.bank && this.master) {
      const g = this.ctx.createGain();
      g.gain.value = 0;
      if (this.bank.start("water", "under", g)) { g.connect(this.master); this.deep = g; }
    }
    this.deep?.gain.setTargetAtTime(0.5 * under, this.ctx.currentTime, 0.12);
    this.listen(camera, sky);
    mixAt(this.hearing, this.mix);
    this.apply();
    const h = this.hearing, since = this.clock - this.lastPass;
    this.lastPass = this.clock;
    this.passing?.update(this.paused ? 0 : Math.min(0.3, since), h.alt < 90 ? this.near : NONE, h.lx, h.lz, (x, z) => panOf(h, x, z));
    this.calls?.update(this.paused ? 0 : Math.min(0.3, since), { hour: sky.timeOfDay, dayMinutes: sky.dayMinutes ?? 48, x: h.lx, z: h.lz, panOf: (x, z) => panOf(h, x, z), paused: this.paused, dull: this.driving });
    const eye = camera.position;
    this.jets?.update(this.paused ? 0 : Math.min(0.3, since), this.world.planes?.heard ?? NO_PLANES, eye.x, eye.y, eye.z, (x, z) => panOf(h, x, z));
  }

  /** what's heard now and how loud (for playtests in the console) */
  report(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const v of VOICES) out[v] = Math.round(this.mix[v].gain * 1000) / 1000;
    return out;
  }

  private lastPass = 0;
  private readonly ear: Ear = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 };
  /** the ears where the camera is, turned as it is */
  private ears(c: THREE.Camera): Ear { const m = c.matrixWorld.elements, e = this.ear, p = c.position; e.x = p.x; e.y = p.y; e.z = p.z; e.fx = -m[8]!; e.fy = -m[9]!; e.fz = -m[10]!; e.ux = m[4]!; e.uy = m[5]!; e.uz = m[6]!; return e; }
  private readonly side = (x: number, z: number): number => panOf(this.hearing, x, z);

  /** The car you're in, once a frame (null: on foot): its engine, its door, its starter. */
  car(dt: number, c: CarHeard | null): void {
    if (this.ctx?.state !== "running") return;
    const h = this.hearing;
    const s = this.street, shut = !!c?.inside;
    if (c) this.bank?.ready("parts");
    this.mine = c ? soundOf(c.name, c) : null;
    if (s && s.shut !== shut) { s.shut = shut; s.glass.frequency.setTargetAtTime(shut ? 1500 : 18000, this.ctx!.currentTime, 0.06); s.gain.gain.setTargetAtTime(shut ? 0.6 : 1, this.ctx!.currentTime, 0.06); }
    this.own?.update(dt, this.on ? c : null, c ? Math.hypot(c.x - h.lx, c.z - h.lz) : 0, c ? panOf(h, c.x, c.z) : 0);
  }

  /** The plane the player's flying, once a frame (null: in none), and what happens to it. */
  plane(h: PlaneHeardFrom | null): void {
    if (this.ctx?.state !== "running" || !this.bank || !this.master) return;
    if (h && !this.flown) this.flown = new OwnPlane(this.ctx, this.bank, this.master, (this.crunch ??= noise(this.ctx, 1, 0x1b873593)));
    this.flown?.update(h);
  }
  /** The air force's jet the player's flying, once a frame (null: in none). What happens to it: as a plane's, below. */
  jet(h: JetHeardFrom | null): void {
    if (this.ctx?.state !== "running" || !this.bank || !this.master) return;
    if (h && !this.flownJet) this.flownJet = new OwnJet(this.ctx, this.bank, this.master, (this.crunch ??= noise(this.ctx, 1, 0x1b873593)));
    this.flownJet?.update(h);
  }
  planeTouch(sink: number, speed: number): void { this.flown?.touch(sink, speed); this.flownJet?.touch(sink, speed); }
  planeStruck(): void { this.flown?.struck(); this.flownJet?.struck(); }
  planeClick(): void { this.flown?.click(); this.flownJet?.click(); }

  /** The boat the player's aboard, once a frame (null: none), and what happens to it. */
  boat(h: BoatHeardFrom | null): void {
    if (this.ctx?.state !== "running" || !this.bank || !this.master) return;
    if (h && !this.sailed) this.sailed = new OwnBoat(this.ctx, this.bank, this.master, (this.crunch ??= noise(this.ctx, 1, 0x1b873593)));
    this.sailed?.update(h);
  }
  boatStruck(what: Parameters<OwnBoat["struck"]>[0], k: number): void { this.sailed?.struck(what, k); }

  /** The player's rod and reel, once a frame (null: put away), and what happens at the end of the line; `at`, where. */
  fishing(h: (TackleHeard & { x: number; z: number }) | null): void { if (!h && !this.angling) return; this.anglers()?.update(h, h ? this.nearTo(h.x, h.z) : 0); }
  fished(what: string, x: number, z: number, k: number): void { this.anglers()?.did(what, k, this.nearTo(x, z)); if (what === "splash" || what === "clear" || what === "let") this.play("splash", x, z, (what === "splash" ? 0.35 : 0.5) * k); }
  private nearTo(x: number, z: number): number { return 1 / (1 + Math.max(0, Math.hypot(x - this.hearing.lx, z - this.hearing.lz) - 4) / 12); }
  private angling: TackleSound | null = null;
  private anglers(): TackleSound | null { if (this.ctx?.state !== "running" || !this.master) return null; return this.angling ??= new TackleSound(this.ctx, this.master, (this.crunch ??= noise(this.ctx, 1, 0x1b873593))); }

  private steps = 0;
  /** A foot put down at (x, z): `soft` on sand or loose ground, `hard` on paving; `loud` 0 … 1 (a walk … a landing). */
  step(x: number, z: number, soft: boolean, loud: number): void {
    // (never the same step twice running)
    this.steps = (this.steps + 1 + Math.floor(Math.random() * 6)) % 8;
    this.shot("steps", `${soft ? "sand" : "hard"}${this.steps}`, x, z, (soft ? 0.5 : 0.62) * loud, 0.94 + Math.random() * 0.12, 12);
  }

  /** One of a file's clips once, at (x, z): full within `ref` m or so and falling off past it. False if it isn't here yet. */
  private shot(file: string, key: string, x: number, z: number, loud: number, rate = 1, ref = 14): boolean {
    const ctx = this.ctx, m = this.master, b = this.bank;
    if (!ctx || !m || !b || ctx.state !== "running" || !b.ready(file)) return false;
    const h = this.hearing, d = Math.hypot(x - h.lx, z - h.lz), g = ctx.createGain(), f = ctx.createBiquadFilter();
    g.gain.value = loud / (1 + d / ref);
    f.type = "lowpass"; f.frequency.value = 1500 + 14000 * Math.exp(-d / 60); f.Q.value = 0.3;
    f.connect(g);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = panOf(h, x, z); g.connect(p).connect(m); } else g.connect(m);
    b.start(file, key, f, { rate });
    return true;
  }

  /** Thunder, from lightning `far` m off: it comes as long after the flash as sound takes, a crack close by, a long low roll further off. */
  thunder(far: number): void {
    const ctx = this.ctx, m = this.master, b = this.bank;
    if (!ctx || !m || !b || ctx.state !== "running" || !b.ready("thunder")) return;
    const g = ctx.createGain(), f = ctx.createBiquadFilter();
    g.gain.value = 0.95 / (1 + far / 2200);
    f.type = "lowpass"; f.Q.value = 0.3;
    f.frequency.value = 350 + 9000 * Math.exp(-far / 900);
    f.connect(g); g.connect(m);
    b.start("thunder", far < 1300 ? "near" : `far${Math.floor(Math.random() * 2)}`, f, { rate: 0.88 + Math.random() * 0.2, at: ctx.currentTime + Math.min(18, far / 340) });
  }

  /** a rifle fired at (x, z) (the soldiers' range): late by its distance */
  rifle(x: number, z: number): void {
    const ctx = this.ctx, m = this.master, h = this.hearing; if (!ctx || !m || ctx.state !== "running") return;
    rifleShot(ctx, m, Math.hypot(x - h.lx, z - h.lz), panOf(h, x, z));
  }

  private ranged: RangeSound | null = null;
  private get weapons(): RangeSound | null { return this.ctx?.state !== "running" || !this.master ? null : this.ranged ??= new RangeSound(this.ctx, this.master); }
  /** the flown jet's weapons at the firing range (military/Firing.ts): the cannon, something let go, and where it goes off */
  jetCannon(on: boolean, rate: number): void { (on ? this.weapons : this.ranged)?.cannon(on, rate); }
  jetLets(rocket: boolean): void { this.weapons?.let(rocket); }
  jetBlast(x: number, y: number, z: number, k: number): void { const h = this.hearing; this.weapons?.blast(Math.hypot(x - h.lx, y - h.alt, z - h.lz), panOf(h, x, z), k); }

  get state(): string { return this.ctx?.state ?? "not started"; }
  /** where a room's own sounds go in (the airport's halls): past the walls that keep the street out; null till there's sound */
  get room(): { ctx: AudioContext; out: AudioNode } | null { return this.ctx && this.within ? { ctx: this.ctx, out: this.within } : null; }

  private crunch: AudioBuffer | null = null;
  /** the last knock heard (when, where): the same crash told twice (by both cars) is heard once */
  private lastKnock = { t: -1, x: 0, z: 0 };

  /**
   * A sound once, at (x, z): a crash's thump and crunch (`strength`: the knock, m/s of change in a
   * car's speed), a car's horn held for `secs`, a speed camera's shutter, a splash or a swimmer's stroke. Quieter with distance,
   * panned to its side.
   */
  play(kind: "impact" | "horn" | "shutter" | "splash" | "stroke", x: number, z: number, strength = 1, secs = 0.6): void {
    const ctx = this.ctx, m = this.master;
    if (!ctx || !m || ctx.state !== "running") return;
    const h = this.hearing, d = Math.hypot(x - h.lx, z - h.lz);
    if (d > 260) return;
    const near = 1 / (1 + d / 14), t = ctx.currentTime;
    if (kind === "splash" || kind === "stroke") {
      this.shot("water", kind === "splash" ? "splash" : `stroke${Math.floor(Math.random() * 6)}`, x, z, (kind === "splash" ? 0.9 : 0.5) * strength, 0.93 + Math.random() * 0.14, 16);
      return;
    }
    let out: AudioNode = m;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = panOf(h, x, z); p.connect(m); out = p; }
    const env = (node: AudioNode, peak: number, attack: number, hold: number, release: number) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
      g.gain.setValueAtTime(Math.max(0.0002, peak), t + attack + hold);
      g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
      node.connect(g);
      g.connect(out);
    };
    if (kind === "impact") {
      const l = this.lastKnock;
      if (t - l.t < 0.2 && Math.hypot(x - l.x, z - l.z) < 8) return;
      l.t = t; l.x = x; l.z = z;
      const k = Math.min(1, strength / 10);
      // the thump: a low note dropping away
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(70 + 50 * k, t);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.3);
      env(o, 0.9 * (0.3 + k) * near, 0.005, 0.02, 0.35);
      o.start(t); o.stop(t + 0.45);
      if (this.shot("car", k < 0.3 ? "knock" : k < 0.65 ? "crash" : "smash", x, z, 0.3 + 0.75 * k, 0.92 + Math.random() * 0.16)) return;
      // (its recording not here yet) the crunch: noise, bright and short for a knock, longer for a smash
      this.crunch ??= noise(ctx, 1, 0x1b873593);
      const b = ctx.createBufferSource();
      b.buffer = this.crunch;
      const f = ctx.createBiquadFilter();
      f.type = "bandpass"; f.frequency.value = 900 + 1600 * k; f.Q.value = 0.7;
      b.connect(f);
      env(f, 0.7 * (0.25 + k) * near, 0.003, 0.03 + 0.1 * k, 0.12 + 0.35 * k);
      b.start(t); b.stop(t + 0.7);
    } else if (kind === "shutter") {
      // the mirror up, the shutter, the mirror down, twice over; and the flash lamp's pop
      this.crunch ??= noise(ctx, 1, 0x1b873593);
      for (const [at, hz, loud, long] of [[0, 3200, 0.5, 0.012], [0.006, 420, 0.55, 0.03], [0.055, 2300, 0.38, 0.014], [0.13, 3200, 0.5, 0.012], [0.136, 420, 0.55, 0.03], [0.185, 2300, 0.38, 0.014]] as const) {
        const b = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), s = t + at;
        b.buffer = this.crunch;
        f.type = "bandpass"; f.frequency.value = hz; f.Q.value = 1.4;
        g.gain.setValueAtTime(loud * near, s);
        g.gain.exponentialRampToValueAtTime(0.0001, s + long * 3);
        b.connect(f); f.connect(g); g.connect(out);
        b.start(s, at * 3); b.stop(s + long * 3 + 0.02);
      }
    } else {
      // a car's horn: whose it is by where it is
      const g = ctx.createGain(), n = Math.abs(Math.round(x * 13 + z * 7));
      const src = this.bank?.start("car", HORNS[n % 3]!, g, { rate: 0.93 + 0.02 * (n % 8) });
      if (!src) return;
      src.stop(t + secs + 0.3);
      env(g, 0.6 * near, 0.012, Math.max(0.05, secs - 0.04), 0.09);
    }
  }

  /** the horn of the car being driven, while it sounds: its recording, its level and its side */
  private hornVoice: { gain: GainNode; pan: StereoPannerNode | null; src: AudioBufferSourceNode } | null = null;
  private hornWait = 0;

  /**
   * The horn of the car being driven, each frame: `on` while it's pressed, heard from (x, z). It
   * comes up and dies away over a few hundredths of a second (no click) and sounds for as long as
   * it's held. `pitch`: its lower note, Hz (a small car's is higher than a truck's).
   */
  horn(on: boolean, x: number, z: number, pitch = 415, dt = 0): void {
    const ctx = this.ctx, m = this.master, v = this.hornVoice;
    if (!on) {
      if (!v) return;
      this.hornVoice = null;
      const t = ctx ? ctx.currentTime : 0;
      v.gain.gain.cancelScheduledValues(t);
      v.gain.gain.setTargetAtTime(0, t, 0.03);
      v.src.stop(t + 0.25);
      return;
    }
    if (!ctx || !m || ctx.state !== "running") return;
    const h = this.hearing, loud = 0.62 / (1 + Math.hypot(x - h.lx, z - h.lz) / 14), t = ctx.currentTime;
    if (v) {
      // (where it is now: the car moves, and the ear with it)
      if ((this.hornWait -= dt) > 0) return;
      this.hornWait = 0.05;
      v.gain.gain.setTargetAtTime(loud, t, 0.03);
      v.pan?.pan.setTargetAtTime(panOf(h, x, z), t, 0.03);
      return;
    }
    const gain = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    // (its maker's own, where there's one recorded; a big one's a shade lower)
    const own = this.mine?.horn, src = (own ? this.bank?.start("parts", own, gain, { rate: pitch < 400 ? 0.94 : 1 }) : null) ?? this.bank?.start("car", pitch < 400 ? "hornA" : pitch < 470 ? "hornB" : "hornC", gain);
    if (!src) return;
    gain.gain.setValueAtTime(0, t);
    gain.gain.setTargetAtTime(loud, t, 0.008);
    if (pan) { pan.pan.value = panOf(h, x, z); gain.connect(pan); pan.connect(m); } else gain.connect(m);
    this.hornVoice = { gain, pan, src };
    this.hornWait = 0.05;
  }

  /** An indicator's relay, in the cabin (the driver hears it, nobody else): its tick as the lamps come on, its lower tock as they go out. */
  tick(tock = false): void {
    const ctx = this.ctx, m = this.master;
    if (!ctx || !m || ctx.state !== "running") return;
    const t = ctx.currentTime, g = ctx.createGain(), relay = this.bank?.start("parts", `${tock ? "tock" : "tick"}${this.mine?.body === "Big" ? "Big" : ""}`, g);
    if (relay) { g.gain.value = 0.11; g.connect(m); relay.onended = () => g.disconnect(); return; }
    // (its recording not here yet)
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(tock ? 1250 : 1800, t);
    o.frequency.exponentialRampToValueAtTime(tock ? 520 : 760, t + 0.03);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.045, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    o.connect(g);
    g.connect(m);
    o.start(t); o.stop(t + 0.06);
  }

  private tyreSound: TyreSound | null = null;
  private tyreWait = 0;
  private readonly tyreNow: TyreHeard = { speed: 0, slide: 0, loose: 0, wet: 0, pan: 0, near: 1 };
  /** The tyres of the car being driven, each frame (TyreSound.ts): how fast they roll, how fast the hardest one's sliding on tarmac (m/s), how much of them's on loose ground, how wet it is; nothing: `speed` 0. */
  tyres(dt: number, h: { speed: number; slide: number; loose: number; x: number; z: number }, wet: number): void {
    this.tyreWait -= dt;
    if (!this.tyreSound || this.tyreWait > 0 || this.ctx?.state !== "running") return;
    this.tyreWait = 1 / 20;
    const n = this.tyreNow, l = this.hearing, d = Math.hypot(h.x - l.lx, h.z - l.lz);
    n.speed = h.speed; n.slide = h.slide; n.loose = h.loose; n.wet = wet;
    n.pan = h.speed > 0 ? panOf(l, h.x, h.z) : 0; n.near = 1 / (1 + Math.max(0, d - 6) / 18);
    this.tyreSound.set(n);
  }

  // ---- what's heard ----------------------------------------------------------------------------

  private listen(camera: THREE.Camera, sky: Sky): void {
    const h = this.hearing, w = this.world, p = camera.position;
    camera.getWorldDirection(this.dir);
    const fl = Math.hypot(this.dir.x, this.dir.z) || 1;
    h.lx = p.x; h.lz = p.z; h.fx = this.dir.x / fl; h.fz = this.dir.z / fl;
    h.hour = sky.timeOfDay; h.t = this.clock;
    h.wind = sky.now.wind; h.windX = sky.now.windX; h.windZ = sky.now.windZ; h.dust = sky.now.dust; h.rain = sky.now.rain ?? 0;
    h.alt = Math.max(0, p.y - w.floorAt(p.x, p.z));
    h.urban = w.urbanAt(p.x, p.z);
    this.highways.nearest(p.x, p.z, 1900, h.highway);
    this.mains.nearest(p.x, p.z, 560, h.main);
    // the sea: how far, and which way (down the coast's slope)
    const c = w.coastAt(p.x, p.z);
    h.sea.d = c;
    if (c > -50 && c < 260) {
      const e = 12, gx = w.coastAt(p.x + e, p.z) - w.coastAt(p.x - e, p.z), gz = w.coastAt(p.x, p.z + e) - w.coastAt(p.x, p.z - e), gl = Math.hypot(gx, gz) || 1;
      h.sea.x = p.x - gx / gl * Math.max(c, 1); h.sea.z = p.z - gz / gl * Math.max(c, 1);
    }
    // the cars going by
    let en = 0, cx = 0, cz = 0;
    this.near.length = 0;
    for (const car of w.traffic?.near(p.x, p.z, 140) ?? []) {
      const e = carEnergy(car.speed, Math.hypot(car.x - p.x, car.z - p.z));
      en += e; cx += car.x * e; cz += car.z * e;
      this.near.push({ uid: car.uid, x: car.x, z: car.z, speed: car.speed, wrecked: car.wrecked, ...this.noteOf(car.kind) });
    }
    h.cars.energy = en;
    if (en > 0) { h.cars.x = cx / en; h.cars.z = cz / en; }
    const busy = w.bustleAt ? w.bustleAt(p.x, p.z) : Math.min(1, this.shops.at(p.x, p.z, 140) / 18);
    h.driving = this.driving;
    h.company += ((w.company?.() ?? 0) - h.company) * 0.05; h.flock = w.flock?.() ?? 1e9;
    h.commercial += (busy - h.commercial) * (w.bustleAt ? 0.05 : 1);
    // the souq, its grill, the camps (as the builders wrote them down)
    if (this.spotsVersion !== SOUND_SPOTS.version) {
      this.spotsVersion = SOUND_SPOTS.version;
      for (const k of Object.keys(this.spots) as SoundKind[]) this.spots[k].length = 0;
      for (const s of SOUND_SPOTS.list) this.spots[s.kind].push({ x: s.x, z: s.z });
    }
    nearestOf(this.spots.chatter, p.x, p.z, h.chatter);
    nearestOf(this.spots.grill, p.x, p.z, this.grillOut);
    nearestOf(this.spots.fire, p.x, p.z, this.fireOut);
    h.gen = Math.max(0, nearestOf(this.spots.generator, p.x, p.z, this.genOut));
  }

  private noteOf(kind: { name: string; mass: number }): { sound: CarSound; big: number } {
    let n = this.notes.get(kind.name);
    if (!n) this.notes.set(kind.name, n = { sound: this.world.mobile ? plain(soundOf(kind.name)) : soundOf(kind.name), big: Math.min(1, Math.max(0, (kind.mass - 1200) / 1600)) });
    return n;
  }

  // ---- Web Audio -------------------------------------------------------------------------------

  /** Make the sound (the first time) and let it play: called from a tap or a key, as browsers ask. */
  private start(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC({ latencyHint: "playback" }); }
      catch { return; }
      this.build(this.ctx);
      this.ctx.addEventListener("statechange", () => this.settle());
    }
    if (this.ctx.state !== "running" && this.wanted) void this.ctx.resume().catch(() => {});
  }

  private get wanted(): boolean { return this.on && !document.hidden; }

  /** Fade to where the sound should be now: silent (off, or paused) or up; and stop the work while it's silent. */
  private settle(): void {
    const ctx = this.ctx, m = this.master;
    if (!ctx || !m) return;
    const level = this.wanted ? this.volume * (this.paused ? 0 : 1) : 0;
    m.gain.setTargetAtTime(level, ctx.currentTime, 0.12); this.within?.gain.setTargetAtTime(level, ctx.currentTime, 0.12);
    if (!this.wanted) {
      // (once it has faded: a suspended context costs nothing)
      setTimeout(() => { if (!this.wanted && ctx.state === "running") void ctx.suspend().catch(() => {}); }, 400);
    } else if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  }

  private build(ctx: AudioContext): void {
    const master = this.master = ctx.createGain();
    master.gain.value = 0;
    // (indoors the street's heard through the walls: softer, its highs gone)
    const wall = this.wall = ctx.createBiquadFilter();
    wall.type = "lowpass";
    wall.frequency.value = 20000;
    const hush = this.hush = ctx.createGain();
    master.connect(wall);
    wall.connect(hush);
    // (and held together at the top: a crash, a horn and an engine at once don't break up)
    const hold = ctx.createDynamicsCompressor();
    hold.threshold.value = -14; hold.knee.value = 10; hold.ratio.value = 5; hold.attack.value = 0.004; hold.release.value = 0.2;
    hush.connect(hold);
    this.within = ctx.createGain(); this.within.gain.value = 0; this.within.connect(hold);
    hold.connect(ctx.destination);
    this.bank = new Bank(ctx, `${import.meta.env.BASE_URL}assets/audio/`, this.fileExt);
    // (wanted at a moment's notice)
    void this.bank.load("car");
    void this.bank.load("steps");
    // the noise the synthesised sounds are made of: two loops, so the wind and the traffic don't move as one
    const air = this.loop(ctx, noise(ctx, 2.5, 0x6d2b79f5)), road = this.loop(ctx, noise(ctx, 3.1, 0x2545f491));
    const chan = (name: keyof Mix, src: AudioNode, o: { type?: BiquadFilterType; f?: number; q?: number; lo?: number; hi?: number; pan?: boolean; tc?: number; trim?: number } = {}) => {
      let node: AudioNode = src, filter: BiquadFilterNode | null = null;
      if (o.type) {
        filter = ctx.createBiquadFilter();
        filter.type = o.type;
        filter.frequency.value = o.f ?? o.lo ?? 1000;
        filter.Q.value = o.q ?? 0.7;
        node.connect(filter);
        node = filter;
      }
      const gain = ctx.createGain();
      gain.gain.value = 0;
      node.connect(gain);
      let pan: StereoPannerNode | null = null;
      if (o.pan !== false && ctx.createStereoPanner) { pan = ctx.createStereoPanner(); gain.connect(pan); pan.connect(master); }
      else gain.connect(master);
      this.chans.set(name, { gain, pan, filter, tc: o.tc ?? 0.25, lo: o.lo ?? 0, hi: o.hi ?? 0, trim: o.trim ?? 1 });
    };
    // the recordings, all at about −20 dBFS at full level
    const bed = (voice: keyof Mix, file: string, o: Parameters<typeof chan>[2] & { rate?: number; from?: number; key?: string } = {}) => {
      const bus = ctx.createGain();
      chan(voice, bus, o);
      this.beds.push({ voice, file, key: o.key ?? "loop", bus, rate: o.rate ?? 1, from: o.from ?? 0, wait: true });
    };
    bed("wind", "wind", { type: "lowpass", q: 0.4, lo: 700, hi: 5200, trim: 1.1 });
    chan("whistle", air, { type: "bandpass", q: 14, lo: 520, hi: 1150, tc: 0.7, trim: 1.8 });
    // (what the cars too far off, or too many, for a voice of their own add up to)
    chan("hiss", road, { type: "bandpass", q: 0.4, lo: 420, hi: 950, trim: 0.45 });
    bed("roar", "highway", { type: "lowpass", q: 0.4, lo: 420, hi: 5000, tc: 0.4, trim: 0.9 });
    // the city's own sound (a couple of streets off it's duller; in a car no more than a rumble), and people's talk
    bed("city", "city", { type: "lowpass", q: 0.4, lo: 380, hi: 9000, pan: false, tc: 0.6, trim: 1.25, from: 0.2 });
    bed("talk", "night", { pan: false, tc: 0.6, from: 0.5 });
    bed("generator", "generator", { type: "lowpass", q: 0.6, lo: 350, hi: 6000, tc: 0.9, trim: 0.8 });
    // (the second alley's talk starts half way through, a shade lower, so the two never line up)
    bed("chatterA", "souq-chatter");
    bed("chatterB", "souq-chatter", { rate: 0.96, from: 0.63 });
    bed("grill", "grill-sizzle");
    bed("waves", "waves", { trim: 1.1 });
    bed("fire", "fire-crackle");
    bed("birds", "birds", { pan: false });
    bed("gulls", "gulls");
    bed("crickets", "crickets", { pan: false });
    bed("rain", "rain", { pan: false, tc: 0.8 });
    bed("roof", "rain", { pan: false, tc: 0.5, key: "roof" });
    // (from a car's seat the street's behind glass)
    const glass = ctx.createBiquadFilter(), hushed = ctx.createGain();
    glass.type = "lowpass"; glass.Q.value = 0.3; glass.frequency.value = 18000;
    glass.connect(hushed).connect(master);
    this.street = { glass, gain: hushed, shut: false };
    this.tyreSound = new TyreSound(ctx, this.bank, glass, air);
    this.own = new OwnCar(ctx, this.bank, master);
    this.passing = new TrafficSound(ctx, this.bank, glass, this.world.mobile ? 3 : 6);
    this.jets = new PlaneSound(ctx, this.bank, master, this.world.mobile ? 2 : 4);
    // (through a car's glass, as the street is)
    this.drillSound = () => new DrillSound(ctx, glass, this.world.mobile, `${import.meta.env.BASE_URL}assets/audio/`, this.fileExt); this.drilled[0] = this.drillSound();
    this.force = new JetSound(ctx, this.bank, glass, this.world.mobile ? 2 : 4, this.world.mobile);
    if (this.world.mosques && RECORDINGS.length) { this.calls = new CallToPrayer(ctx, `${import.meta.env.BASE_URL}assets/audio/`, this.fileExt, master, this.world.mosques, this.world.mobile ? 2 : 3); this.calls.volume = options.get("sound.prayer"); }
    this.settle();
  }

  private loop(ctx: AudioContext, buf: AudioBuffer): AudioBufferSourceNode {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.start();
    return s;
  }

  /** The beds wanted now that aren't playing: started as their files arrive. */
  private startBeds(): void {
    const b = this.bank!;
    for (const d of this.beds) {
      if (!d.wait || this.mix[d.voice].gain < 0.002) continue;
      const buf = b.ready(d.file);
      if (!buf) continue;
      d.wait = false;
      if (b.start(d.file, d.key, d.bus, { rate: d.rate, from: d.from })) continue;
      // (the older recordings aren't in the list: their ends are found)
      const s = this.ctx!.createBufferSource(), [x, y] = loopSpan(buf);
      s.buffer = buf; s.loop = true; s.loopStart = x; s.loopEnd = y; s.playbackRate.value = d.rate;
      s.connect(d.bus);
      s.start(0, x + (y - x) * d.from);
    }
  }

  private apply(): void {
    const ctx = this.ctx!, now = ctx.currentTime;
    this.startBeds();
    for (const name of VOICES) {
      const ch = this.chans.get(name), v = this.mix[name];
      if (!ch) continue;
      ch.gain.gain.setTargetAtTime(v.gain * ch.trim, now, ch.tc);
      ch.pan?.pan.setTargetAtTime(v.pan, now, 0.08);
      if (ch.filter && ch.hi > 0) ch.filter.frequency.setTargetAtTime(ch.lo * Math.pow(ch.hi / ch.lo, v.tone), now, 0.3);
    }
  }

  private label(b: HTMLButtonElement): void {
    b.innerHTML = speaker(this.on);
    b.title = this.on ? "Sound off" : "Sound on";
    b.setAttribute("aria-label", b.title);
    b.setAttribute("aria-pressed", String(!this.on));
  }
}

/** A loop of white noise, `seconds` long (from `seed`: the same each time). */
function noise(ctx: BaseAudioContext, seconds: number, seed: number): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; d[i] = ((seed >>> 0) / 4294967296 - 0.5); }
  return buf;
}

/** Where a decoded recording's loop really starts and ends (past an encoder's silent priming and padding), s. */
function loopSpan(buf: AudioBuffer): [number, number] {
  const d = buf.getChannelData(0), n = d.length, edge = Math.min(4096, n >> 3);
  let a = 0, b = n;
  while (a < edge && Math.abs(d[a]!) < 1e-4) a++;
  while (b > n - edge && Math.abs(d[b - 1]!) < 1e-4) b--;
  return [a / buf.sampleRate, b / buf.sampleRate];
}

/** a speaker, sounding or crossed out */
function speaker(on: boolean): string {
  const body = '<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/>';
  const waves = on ? '<path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' : '<path d="M15.5 9.5l5 5m0-5l-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
  return `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${body}${waves}</svg>`;
}
