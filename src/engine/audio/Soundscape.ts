import * as THREE from "three";
import { options } from "../core/options";
import { SOUND_SPOTS, type SoundKind } from "../../world/env/soundSpots";
import { carEnergy, emptyHearing, emptyMix, mixAt, panOf, VOICES, type Hearing, type Mix, type Source } from "./mix";
import { Density, nearestOf, SegmentIndex } from "./places";
import { TyreSound, type TyreHeard } from "./TyreSound";

/**
 * Kuwait's soundscape, in Web Audio: wind over the city's concrete and the desert's sand (and its
 * whistle over the dunes), the ring roads' distant tyre hum and the cars going by, the city's hum
 * (loudest late at night along the commercial strips, lowest before dawn), Souq Al-Mubarakiya's
 * talk and its grill, waves at the Gulf Road seawall, and out at the winter camps a diesel generator
 * now and then and the fire pits crackling. And now and then a crash (`play`: the thump and crunch
 * of a knock, a car's horn after); and the tyres of the car you drive (`tyres`: TyreSound.ts).
 *
 * The wind, the hums and the generator are made here from noise and oscillators; the souq, the
 * grill, the waves and the fire are short CC0 recordings (public/assets/audio, see its CREDITS.md).
 * Where each is heard from and how loud is worked out ~15 times a second (`mix.ts`, pure); each
 * sound is panned to its side of the camera. A browser only lets sound start after a tap or a key,
 * so it waits for the first. N (or the speaker in the phone's top bar) turns it off and on, kept on
 * this device; it fades down while the game is paused and stops while the page is hidden.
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
  traffic?: { near(x: number, z: number, r: number): readonly { x: number; z: number; speed: number }[] } | null;
}

/** the weather and the hour, as Environment has them */
export interface Sky { timeOfDay: number; now: { wind: number; windX: number; windZ: number; dust: number } }

/** the recordings: file name, and the voices that play it */
const CLIPS = { chatter: "souq-chatter", grill: "grill-sizzle", waves: "waves-seawall", fire: "fire-crackle" } as const;
type Clip = keyof typeof CLIPS;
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
  private wall: BiquadFilterNode | null = null;
  private hush: GainNode | null = null;
  /** 0 out of doors … 1 well inside a building: how much of the street the walls keep out */
  indoors = 0;
  private readonly chans = new Map<keyof Mix, Chan>();
  private readonly files = new Map<Clip, Promise<ArrayBuffer | null>>();
  private readonly fileExt: "ogg" | "m4a";
  private readonly highways: SegmentIndex;
  private readonly mains: SegmentIndex;
  private readonly shops: Density;
  private spotsVersion = -1;
  private readonly spots: Record<SoundKind, { x: number; z: number }[]> = { chatter: [], grill: [], fire: [], generator: [] };
  private wait = 0;
  private clock = 0;
  private paused = false;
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
    if (!this.ctx || this.ctx.state !== "running") return;
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = TICK;
    this.wall?.frequency.setTargetAtTime(20000 * Math.pow(0.028, this.indoors), this.ctx.currentTime, 0.25);
    this.hush?.gain.setTargetAtTime(1 - 0.55 * this.indoors, this.ctx.currentTime, 0.25);
    this.listen(camera, sky);
    mixAt(this.hearing, this.mix);
    this.apply();
  }

  /** what's heard now and how loud (for playtests in the console) */
  report(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const v of VOICES) out[v] = Math.round(this.mix[v].gain * 1000) / 1000;
    return out;
  }

  get state(): string { return this.ctx?.state ?? "not started"; }

  private crunch: AudioBuffer | null = null;
  /** the last knock heard (when, where): the same crash told twice (by both cars) is heard once */
  private lastKnock = { t: -1, x: 0, z: 0 };

  /**
   * A sound once, at (x, z): a crash's thump and crunch (`strength`: the knock, m/s of change in a
   * car's speed), a car's horn held for `secs`, or a speed camera's shutter. Quieter with distance,
   * panned to its side.
   */
  play(kind: "impact" | "horn" | "shutter", x: number, z: number, strength = 1, secs = 0.6): void {
    const ctx = this.ctx, m = this.master;
    if (!ctx || !m || ctx.state !== "running") return;
    const h = this.hearing, d = Math.hypot(x - h.lx, z - h.lz);
    if (d > 260) return;
    const near = 1 / (1 + d / 14), t = ctx.currentTime;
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
      // the crunch: noise, bright and short for a knock, longer for a smash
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
      // a car's horn: two notes a third apart, a little buzzy
      const f = ctx.createBiquadFilter();
      f.type = "lowpass"; f.frequency.value = 2400; f.Q.value = 0.8;
      for (const hz of [415, 520]) {
        const o = ctx.createOscillator();
        o.type = "square"; o.frequency.value = hz * (0.98 + 0.04 * ((x * 13 + z * 7) % 1 + 1) % 1);
        o.connect(f);
        o.start(t); o.stop(t + secs + 0.1);
      }
      env(f, 0.16 * near, 0.02, Math.max(0.05, secs - 0.06), 0.06);
    }
  }

  /** the horn of the car being driven, while it sounds: its notes, its level and its side */
  private hornVoice: { gain: GainNode; pan: StereoPannerNode | null; notes: OscillatorNode[] } | null = null;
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
      v.gain.gain.setTargetAtTime(0, t, 0.012);
      for (const o of v.notes) o.stop(t + 0.1);
      return;
    }
    if (!ctx || !m || ctx.state !== "running") return;
    const h = this.hearing, near = 1 / (1 + Math.hypot(x - h.lx, z - h.lz) / 14), t = ctx.currentTime;
    if (v) {
      // (where it is now: the car moves, and the ear with it)
      if ((this.hornWait -= dt) > 0) return;
      this.hornWait = 0.05;
      v.gain.gain.setTargetAtTime(0.16 * near, t, 0.03);
      v.pan?.pan.setTargetAtTime(panOf(h, x, z), t, 0.03);
      return;
    }
    const gain = ctx.createGain(), f = ctx.createBiquadFilter(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    f.type = "lowpass"; f.frequency.value = pitch * 5.8; f.Q.value = 0.8;
    gain.gain.setValueAtTime(0, t);
    gain.gain.setTargetAtTime(0.16 * near, t, 0.008);
    // two notes a third apart, a little buzzy, as the crashed cars' are
    const notes = [pitch, pitch * 1.253].map(hz => {
      const o = ctx.createOscillator();
      o.type = "square"; o.frequency.value = hz;
      o.connect(f);
      o.start(t);
      return o;
    });
    f.connect(gain);
    if (pan) { pan.pan.value = panOf(h, x, z); gain.connect(pan); pan.connect(m); } else gain.connect(m);
    this.hornVoice = { gain, pan, notes };
    this.hornWait = 0.05;
  }

  /** An indicator's relay, in the cabin (the driver hears it, nobody else): its tick as the lamps come on, its lower tock as they go out. */
  tick(tock = false): void {
    const ctx = this.ctx, m = this.master;
    if (!ctx || !m || ctx.state !== "running") return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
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
    h.wind = sky.now.wind; h.windX = sky.now.windX; h.windZ = sky.now.windZ; h.dust = sky.now.dust;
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
    for (const car of w.traffic?.near(p.x, p.z, 140) ?? []) {
      const e = carEnergy(car.speed, Math.hypot(car.x - p.x, car.z - p.z));
      en += e; cx += car.x * e; cz += car.z * e;
    }
    h.cars.energy = en;
    if (en > 0) { h.cars.x = cx / en; h.cars.z = cz / en; }
    h.commercial = Math.min(1, this.shops.at(p.x, p.z, 140) / 18);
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

  /** Fade to where the sound should be now: off, down while paused, or up; and stop the work while it's silent. */
  private settle(): void {
    const ctx = this.ctx, m = this.master;
    if (!ctx || !m) return;
    const level = this.wanted ? this.volume * (this.paused ? 0.18 : 1) : 0;
    m.gain.setTargetAtTime(level, ctx.currentTime, 0.12);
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
    hush.connect(ctx.destination);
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
    // (each trimmed to about −20 dBFS at full level, as the recordings are: measured in an OfflineAudioContext.
    // The low hums are kept above 200 Hz or so, where a phone's speaker still plays them)
    chan("wind", air, { type: "bandpass", q: 0.55, lo: 320, hi: 950, trim: 1.4 });
    chan("whistle", air, { type: "bandpass", q: 22, lo: 650, hi: 1400, tc: 0.6, trim: 6 });
    chan("hiss", road, { type: "bandpass", q: 0.6, lo: 700, hi: 1600 });
    chan("roar", road, { type: "lowpass", q: 0.5, lo: 220, hi: 900, tc: 0.4, trim: 2 });
    chan("city", road, { type: "lowpass", q: 0.4, f: 420, pan: false, tc: 0.6, trim: 1.8 });
    // the generator: a diesel's 50 Hz firing and its half, through a lowpass, chugging
    const osc = (f: number, type: OscillatorType) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    const engine = ctx.createGain(), chug = ctx.createGain(), half = ctx.createGain();
    engine.gain.value = 0.55;
    osc(49.5, "sawtooth").connect(engine);
    half.gain.value = 0.5;
    osc(24.75, "square").connect(half).connect(engine);
    chug.gain.value = 0.18;
    osc(6.2, "sine").connect(chug).connect(engine.gain);
    chan("generator", engine, { type: "lowpass", q: 1.2, lo: 200, hi: 700, tc: 0.9, trim: 0.3 });
    this.tyreSound = new TyreSound(ctx, master, road);
    // the recordings, each as it arrives
    const clip = (c: Clip, names: (keyof Mix)[], rates: number[]) => {
      const bus: GainNode[] = names.map(() => ctx.createGain());
      names.forEach((n, i) => chan(n, bus[i]!));
      void this.decode(ctx, c).then(buf => {
        if (!buf) return;
        names.forEach((_, i) => {
          const s = ctx.createBufferSource();
          s.buffer = buf;
          s.loop = true;
          const [a, b] = loopSpan(buf);
          s.loopStart = a; s.loopEnd = b;
          s.playbackRate.value = rates[i] ?? 1;
          s.connect(bus[i]!);
          // (the second alley's talk starts half way through, so the two never line up)
          s.start(0, a + (b - a) * (i / names.length + 0.13 * (i % 2)));
        });
      });
    };
    clip("chatter", ["chatterA", "chatterB"], [1, 0.96]);
    clip("grill", ["grill"], [1]);
    clip("waves", ["waves"], [1]);
    clip("fire", ["fire"], [1]);
    this.settle();
  }

  private loop(ctx: AudioContext, buf: AudioBuffer): AudioBufferSourceNode {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.start();
    return s;
  }

  private decode(ctx: AudioContext, c: Clip): Promise<AudioBuffer | null> {
    const get = (ext: string) => fetch(`${import.meta.env.BASE_URL}assets/audio/${CLIPS[c]}.${ext}`).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    const other = this.fileExt === "ogg" ? "m4a" : "ogg";
    const first = this.files.get(c) ?? get(this.fileExt);
    this.files.set(c, first);
    const dec = (ab: ArrayBuffer | null) => (ab ? new Promise<AudioBuffer | null>(res => { ctx.decodeAudioData(ab, b => res(b), () => res(null)); }) : Promise.resolve(null));
    // (if this browser can't decode the one, the other)
    return first.then(dec).then(b => b ?? get(other).then(dec));
  }

  private apply(): void {
    const ctx = this.ctx!, now = ctx.currentTime;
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
