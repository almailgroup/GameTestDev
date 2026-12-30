import * as THREE from "three";
import type { Input } from "../../../engine/core/Input";
import type { Player } from "../../../engine/player/Player";
import { SWIM } from "../../../engine/player/Swim";
import type { CityLife } from "../../../playground/crowd/CityLife";
import type { Crowd } from "../../../playground/crowd/Crowd";
import type { FootMap } from "../../../playground/crowd/footmap";
import type { Drive, ServiceCar } from "../../../playground/drive/Drive";
import { handIcon, handKind } from "../../../playground/ui/padIcons";
import type { NightLights } from "../../../world/env/NightLights";
import { Kit } from "../../../world/kit/Kit";
import { SPEED_CAMERAS, type SpeedCamera } from "../../../world/real/roadside/cameras";
import { modelsInPlay, wantModel } from "../../../world/traffic/carPool";
import { modelReady } from "../../../world/traffic/modelCars";
import type { Traffic } from "../../../world/traffic/Traffic";
import { kindOrNull } from "../../../world/traffic/vehicles";
import { STATIONS } from "../music";
import { join, T, type Text } from "../text";
import type { CarLook, CarState, LiveCar, OwnCar, Role, ServicesWorld, Spot, You } from "../world";
import { Crane } from "./crane";
import { Extras } from "./extras";
import { Fade } from "./fade";
import { Gather } from "./gather";
import { HandOver } from "./handOver";
import { HiredCar, HiredCars } from "./HiredCars";
import { lookFor } from "./look";
import { type Loudness, Radio } from "./radio";
import { Ride, type RideWorld } from "./ride";
import { streetNear, type StreetPiece } from "./street";
import { Things, type ThingsWorld } from "./things";

/** What the services' side of the game is made from: the real world's own parts (game.ts hands them over). */
export interface LiveOptions {
  scene: THREE.Scene; stage: HTMLElement; camera: THREE.PerspectiveCamera; input: Input; player: Player; follow: RideWorld["follow"];
  physics: RideWorld["physics"]; solids: ThingsWorld["physics"]; drive: Drive; traffic: Traffic; crowd: Crowd; life: CityLife; foot: FootMap; lamps: NightLights | null;
  cabs: { rigOf: RideWorld["rigOf"] };
  /** the drawn ground's top (a deck's, under `fromY`), what a wheel stands on, and what it's made of */
  floorAt: (x: number, z: number, fromY?: number) => number;
  wheelAt: (x: number, z: number, y: number) => number | null;
  groundKind: (x: number, z: number) => string;
  /** the streets about, and are they in round here? */
  roads: () => Iterable<StreetPiece>;
  loaded: (x: number, z: number) => boolean;
  /** a ray against what's solid */
  cast: RideWorld["cast"];
  indoors: () => boolean;
  /** out on the ferry */
  aboardFerry: () => boolean;
  /** something else has the action button just now (a door, a car to get into, the ferry) */
  busy: () => boolean;
  sky: { timeOfDay: number; readonly dayMinutes: number; readonly weather: string; readonly night: number };
  setWeather: (name: string) => void; weatherShared?: () => boolean;
  mark: { get: () => (Spot & { name: string }) | null; set: (d: (Spot & { name: string }) | null) => void };
  teleport: (x: number, z: number, name: string) => Promise<void>;
  loud: () => Loudness;
  shake: () => number;
  mobile: boolean;
  /** in the player's language */
  say: (t: Text) => string;
}

/** a speed camera's warning begins this far off, m, and it's on your road if it's no further to the side than this */
const AHEAD = 600, ASIDE = 26;
const SLOPE = 0.075;

export class LiveWorld implements ServicesWorld {
  readonly things: Things;
  readonly ride: Ride;
  readonly radio: Radio;
  private readonly band: Radio;
  private readonly hired: HiredCars;
  private readonly extras: Extras;
  private readonly gathering: Gather;
  private readonly fade: Fade;
  private readonly me: You = { x: 0, z: 0, yaw: 0, indoors: false, afloat: false, down: false, driving: false, speed: 0, ownCar: null };
  /** where they last stood outdoors */
  private readonly out: Spot = { x: 0, z: 0 };
  /** the player's own cars that are out: each one's number among the vehicles */
  private readonly own = new Map<string, number>();
  private readonly hands: HandOver[] = [];
  private readonly cranes: { crane: Crane; truck: number }[] = [];
  /** recovery trucks done with, on their way out of sight */
  private readonly spent: { id: number; t: number }[] = [];
  private readonly prompts = new Map<string, { text: Text; at: () => Spot; r: number; act: () => void }>();
  private readonly promptEl = document.createElement("div");
  private promptSaid = "";
  private near: { act: () => void; text: Text } | null = null;
  private slow = 0;
  private turn = 0;
  private seenAt = 0;
  private readonly base = { sprint: 0, tuning: null as Player["tuning"] | null, fast: SWIM.fast, flat: SWIM.flatOut };
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly cams: SpeedCamera[] = [];
  private justOut = false;
  private seed = 1;

  constructor(private readonly o: LiveOptions) {
    this.hired = new HiredCars(o.traffic);
    this.extras = new Extras(o.crowd, (x, z) => o.floorAt(x, z), fits => o.life.lend(fits));
    this.things = new Things({ scene: o.scene, physics: o.solids, lamps: o.lamps, floorAt: o.floorAt, car: () => lookFor("valet", { model: "", variant: 0 }, this.luck(), { ready: modelReady, ask: () => {}, models: modelsInPlay() }) });
    this.ride = new Ride({ camera: o.camera, player: o.player, follow: o.follow, physics: o.physics, rigOf: uid => o.cabs.rigOf(uid), floorAt: o.floorAt, gap: (x, z) => o.foot.gap(x, z), cast: o.cast, shake: o.shake });
    const base = import.meta.env.BASE_URL;
    this.radio = new Radio(o.loud, base);
    this.band = new Radio(o.loud, base);
    this.gathering = new Gather({
      extras: this.extras, things: this.things, foot: o.foot, you: () => this.you(), night: () => o.sky.night > 0.3, most: o.mobile ? 6 : 14, open: (at, r) => this.open(at, r, 3),
      band: near => { if (near <= 0) this.band.play(null); else if (!this.band.playing) { const t = STATIONS[1]!.tracks[0]!; this.band.play({ file: t.file, at: 0, volume: near, through: "car" }); } else this.band.louder(near); },
    });
    this.fade = new Fade(o.stage);
    this.promptEl.className = "drive-prompt";
    this.promptEl.hidden = true;
    o.stage.append(this.promptEl);
  }
  private luck(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  // ---- the player, and the hour ---------------------------------------------------------------------------

  you(): You {
    const { player, drive } = this.o, u = this.me, at = drive.at ?? player.character.root.position;
    u.x = at.x; u.z = at.z; u.yaw = player.move.heading;
    u.indoors = !drive.driving && !this.ride.on && this.o.indoors();
    u.afloat = player.swimming || this.o.aboardFerry();
    u.down = !!player.active || player.gettingUp > 0;
    u.driving = drive.driving;
    u.speed = drive.driving ? Math.abs(drive.status?.speed ?? 0) : 0;
    u.ownCar = null;
    if (drive.driving) { const l = drive.services.last(); if (l?.driven) for (const [id, n] of this.own) if (n === l.id) u.ownCar = id; }
    if (!u.indoors) { this.out.x = u.x; this.out.z = u.z; }
    return u;
  }
  hour(): number { return this.o.sky.timeOfDay; }
  clockRuns(): boolean { return this.o.sky.dayMinutes > 0; }
  setHour(h: number): void { this.o.sky.timeOfDay = ((h % 24) + 24) % 24; }

  // ---- the streets and what's on them ---------------------------------------------------------------------

  hire(role: Role, look: CarLook, near: Spot, within: number, aim: { x: number; z: number; stop: boolean }): LiveCar | null {
    const as = lookFor(role, look, this.luck(), { ready: modelReady, ask: wantModel, models: modelsInPlay() });
    const car = as && this.hired.hire(as, near, within, aim);
    if (car && role === "taxi" && look.model !== "limo") this.sign(car, kindOrNull(as.model)?.height ?? 1.45);
    return car;
  }
  /** The lit sign on a taxi's roof (the catalog's cars have none): how you tell which one's yours. */
  private readonly signs: { car: HiredCar; g: THREE.Group; high: number }[] = [];
  private sign(car: HiredCar, high: number): void {
    const k = new Kit("taxi sign", () => {}, 1e9, [0, 0]);
    k.box(0, 0, 0, 0.62, 0.035, 0.17, "#17181b");
    k.box(0, 0.035, 0, 0.56, 0.15, 0.13, "#f3c52e", { always: 0.35, night: 1 });
    for (const yaw of [0, Math.PI]) k.sign(0, 0.045, yaw ? -0.075 : 0.075, 0.5, 0.13, { en: "TAXI", ar: "تاكسي", bg: "#f3c52e", fg: "#17181b" }, { yaw, night: 1, thick: 0.01 });
    const g = k.build();
    this.o.scene.add(g);
    this.signs.push({ car, g, high });
  }
  private follow(): void {
    for (let i = this.signs.length - 1; i >= 0; i--) {
      const { car, g, high } = this.signs[i]!;
      // (gone with its car; one that's been let go drives off with it still on, till it's out of sight)
      const at = this.o.cabs.rigOf(car.uid)?.rig.root ?? null, seen = this.o.traffic.find(car.uid);
      if (!seen || seen.wrecked || (car.gone && Math.hypot(seen.x - this.me.x, seen.z - this.me.z) > 150)) {
        g.removeFromParent();
        g.traverse(m => { if ((m as THREE.Mesh).isMesh) (m as THREE.Mesh).geometry.dispose(); });
        this.signs.splice(i, 1);
        continue;
      }
      if (at) { g.position.set(0, high - 0.02, -0.15).applyQuaternion(at.quaternion).add(at.position); g.quaternion.copy(at.quaternion); }
      else { g.position.set(seen.x - Math.sin(seen.yaw) * 0.15, seen.y + high - 0.02, seen.z - Math.cos(seen.yaw) * 0.15); g.rotation.set(0, seen.yaw, 0); }
    }
  }
  loaded(at: Spot): boolean { return this.o.loaded(at.x, at.z); }
  street(at: Spot, within: number): (Spot & { yaw: number; off: number }) | null { return streetNear(this.o.roads(), at.x, at.z, within); }
  desert(at: Spot): boolean { const g = this.o.groundKind(at.x, at.z); return (g === "sand" || g === "dune" || g === "gravel" || g === "dirt" || g === "sabkha") && !this.street(at, 45); }

  handOver(from: Spot | null, _what: Text, done: (taken: boolean) => void): { cancel(): void } {
    const h = new HandOver({ extras: this.extras, foot: this.o.foot, you: () => this.you(), door: () => this.out }, from, done);
    if (from instanceof HiredCar) from.keep = () => h.over;
    this.hands.push(h);
    return h;
  }

  // ---- in the back ------------------------------------------------------------------------------------------

  get aboard(): boolean { return this.ride.on; }
  board(car: LiveCar): boolean {
    const you = this.you();
    if (this.ride.on || you.driving || you.down || this.o.drive.boarding || car.gone) return false;
    void this.fade.through("", true, async () => {}, 1);
    this.ride.board(car as HiredCar);
    return true;
  }
  alight(): void { this.ride.leave(true); this.justOut = true; }
  fadeTo(at: Spot, name: Text, then: () => void): void {
    // (straight from the back seat: dark at once, not after a glimpse of the kerb)
    const now = this.justOut;
    this.justOut = false;
    void this.fade.through(this.o.say(name), now, async () => { then(); await this.o.teleport(at.x, at.z, this.o.say(name)); });
  }

  /** A patrol's officer, on foot there. */
  officer(at: Spot, face: number): ReturnType<Extras["come"]> { return this.extras.come(at, face, { men: true, as: "patrol" }); }

  /** Somebody or other, stood there. */
  stranger(at: Spot, face: number): ReturnType<Extras["come"]> { return this.extras.come(at, face, { men: true }); }

  /** Somebody at a camp, who's to be dressed for it (game/camp). */
  camper(at: Spot, face: number, women: boolean): ReturnType<Extras["come"]> { return this.extras.come(at, face, { men: !women, women, as: "corniche" }); }

  // ---- the player's own cars ----------------------------------------------------------------------------------

  private state(c: ServiceCar, key: string): CarState {
    return { key, x: c.x, z: c.z, over: c.up < 0.5, sunk: c.deep > 0.9, bogged: c.bogged, wrecked: false, driven: c.driven, upright: c.up > 0.5, yaw: c.yaw, speed: c.speed };
  }
  private readonly owned: OwnCar[] = [];
  ownCars(): readonly OwnCar[] {
    this.owned.length = 0;
    for (const [id, n] of this.own) { const c = this.o.drive.services.get(n); if (c) this.owned.push({ id, ...this.state(c, id) }); else this.own.delete(id); }
    return this.owned;
  }
  lastCar(): CarState | null {
    const c = this.o.drive.services.last();
    if (!c) return null;
    for (const [id, n] of this.own) if (n === c.id) return this.state(c, id);
    return this.state(c, `d${c.id}`);
  }
  private number(key: string): number { return this.own.get(key) ?? (/^d\d+$/.test(key) ? Number(key.slice(1)) : -1); }
  car(key: string): CarState | null { const c = this.o.drive.services.get(this.number(key)); return c && this.state(c, key); }
  putCar(id: string, look: CarLook, plate: { code: number; serial: number }, at: Spot & { yaw: number }): boolean {
    if (this.own.has(id) && this.o.drive.services.get(this.own.get(id)!)) return true;
    const s = this.o.drive.services;
    // (there, or a car's length along from there if something's in the way)
    for (const m of [0, 6.5, -6.5, 13]) {
      const n = s.put(look.model, look.variant, { ...plate, public: false }, at.x + Math.sin(at.yaw) * m, at.z + Math.cos(at.yaw) * m, at.yaw);
      if (n !== null) { this.own.set(id, n); return true; }
    }
    return false;
  }
  takeCar(id: string): void { const n = this.own.get(id); if (n !== undefined) { this.o.drive.services.take(n); if (!this.o.drive.services.get(n)) this.own.delete(id); } }

  liftCar(key: string, truck: LiveCar | null, to: Spot & { yaw: number }, done: () => void): boolean {
    const { drive, scene } = this.o, s = drive.services, n = this.number(key), c = s.get(n);
    if (!c || c.driven || drive.boarding) return false;
    const ground = (x: number, z: number, y?: number) => this.o.wheelAt(x, z, y ?? this.o.floorAt(x, z)) ?? this.o.floorAt(x, z);
    const w = { get: s.get, hold: s.hold, carry: s.carry, ground };
    if (!truck || truck.gone) {
      // (nobody's there to see it done)
      if (!s.hold(n, true)) return false;
      s.carry(n, { x: to.x, y: ground(to.x, to.z), z: to.z }, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), to.yaw));
      s.hold(n, false);
      done();
      return true;
    }
    const uid = (truck as HiredCar).uid, id = s.borrow(uid);
    if (id === null) return false;
    truck.gone = true;
    this.cranes.push({ truck: id, crane: new Crane(w, scene, id, n, to, { car: s.turn(n)! }, (x, z) => !this.inView(x, z), done) });
    return true;
  }

  private inView(x: number, z: number): boolean {
    const { camera } = this.o;
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    return Math.hypot(x - camera.position.x, z - camera.position.z) < 260 && this.frustum.intersectsSphere(S.set(C.set(x, camera.position.y - 1, z), 4));
  }

  // ---- the map, the sky, what food does ---------------------------------------------------------------------

  mark(to: (Spot & { name: Text }) | null): void { this.o.mark.set(to && { x: to.x, z: to.z, name: this.o.say(to.name) }); }
  marked(): (Spot & { name: string }) | null { return this.o.mark.get(); }
  weatherShared(): boolean { return this.o.weatherShared?.() ?? false; }
  weather(): string { return this.o.sky.weather; }
  setWeather(name: string): void { this.o.setWeather(name); }
  setEnergy(k: number): void {
    const t = this.o.player.tuning, b = this.base;
    if (b.tuning !== t) { b.tuning = t; b.sprint = t.sprintPace; }
    t.sprintPace = b.sprint * k;
    SWIM.fast = b.fast * k; SWIM.flatOut = b.flat * k;
  }

  cameraAhead(): { limit: number; metres: number; key: string } | null {
    const u = this.me, s = Math.sin(this.heading()), c = Math.cos(this.heading());
    let best: SpeedCamera | null = null, least = AHEAD;
    this.cams.length = 0;
    for (const cam of SPEED_CAMERAS.near(u.x, u.z, AHEAD, this.cams)) {
      const dx = cam.x - u.x, dz = cam.z - u.z, on = dx * s + dz * c;
      // (one that watches the way you're going, and ahead; further off, the road may bend a little)
      if (cam.dirX * s + cam.dirZ * c < 0.7 || on < 5 || on > least || Math.abs(dx * c - dz * s) > ASIDE + on * 0.12) continue;
      best = cam; least = on;
    }
    return best && { limit: best.limit, metres: Math.round(least), key: String(best.id) };
  }
  private heading(): number { return this.o.drive.services.last()?.yaw ?? this.me.yaw; }

  // ---- things set down, and people about them -----------------------------------------------------------------

  /** level, dry, clear of anything solid, and off the streets by `off` m */
  private open(at: Spot, r: number, off: number): boolean {
    const { floorAt, foot, loaded } = this.o;
    if (!loaded(at.x, at.z)) return false;
    const st = this.street(at, r + off + 4);
    if (st && st.off < r + off) return false;
    let lo = Infinity, hi = -Infinity;
    for (const [k, n] of [[0, 1], [0.5, 6], [1, 10]] as const) for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, x = at.x + Math.sin(a) * r * k, z = at.z + Math.cos(a) * r * k, y = floorAt(x, z);
      if (foot.gap(x, z) < 0.8) return false;
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    return lo > 0.4 && hi - lo < r * 2 * SLOPE;
  }
  readonly props = {
    canSetUp: (at: Spot, r: number): boolean => this.open(at, r, 6),
    show: (key: string, what: string, at: Spot & { yaw: number }): void => {
      if (what === "person") { if (!this.people.has(key)) this.people.set(key, { e: null, at }); } else this.things.show(key, what, at);
    },
    hide: (key: string): void => { const p = this.people.get(key); if (p) { p.e?.leave(); this.people.delete(key); } else this.things.hide(key); },
  };
  private readonly people = new Map<string, { e: ReturnType<Extras["come"]>; at: Spot & { yaw: number } }>();
  gather(key: string, at: Spot | null, o?: { people: number; kind: string }): void { this.gathering.set(key, at, o); }

  // ---- what's to do here, and what's heard ----------------------------------------------------------------------

  prompt(key: string, p: { text: Text; at: () => Spot; r: number; act: () => void } | null): void { if (p) this.prompts.set(key, p); else this.prompts.delete(key); }
  get prompting(): boolean { return this.near !== null; }
  /** the action button's ours, on foot: a car parked by you waits till you turn to it, as it does by a door */
  first = false;
  /** how long the player's been pulled up at a job, s */
  private stood = 0;
  /** what the touch screen's button says */
  get action(): string | null { return this.near && this.o.say(this.near.text); }

  music(o: Parameters<ServicesWorld["music"]>[0]): void { this.radio.play(o); }
  sound(name: "notice" | "ring" | "paid" | "message"): void { this.radio.sound(name); }

  // ---- each frame --------------------------------------------------------------------------------------------------

  /** What's to be done here with the action button (`game`: the game has the controls), and the slower things in turn, one a frame. */
  early(dt: number, real: number, game: boolean, extra: { text: Text; act: () => void } | null): void {
    const { o } = this, you = this.me;
    let near: { act: () => void; text: Text } | null = null, least = Infinity;
    if (game && this.prompts.size && !o.busy() && !o.drive.boarding && !this.ride.on && !you.down) {
      for (const p of this.prompts.values()) { const at = p.at(), d = Math.hypot(at.x - you.x, at.z - you.z); if (d < p.r && d < least) { least = d; near = p; } }
    }
    if (this.ride.on && extra && game) near = extra;
    // (at the wheel the button's the car's: a job's done by pulling up there)
    this.first = near !== null && !this.ride.on && least < (near === this.prompts.get("taxi") ? 5 : 3.4);
    if (you.driving) {
      const job = near !== null && near === this.prompts.get("job");
      this.stood = job && you.speed < 1 ? this.stood + dt : 0;
      if (!job) near = null; else if (near && this.stood > 1.4) { this.stood = -5; near.act(); near = null; }
    }
    this.near = near;
    // (a car parked right there gave its own prompt this frame: it stands back from the next)
    if (near && !this.ride.on && o.drive.prompting) near = this.near = null;
    if (near && !you.driving && (o.input.tapped("KeyE") || o.input.padTapped("Y"))) { this.near = null; near.act(); }
    this.showPrompt();
    // (in turn: none of them's wanted oftener than this, and nothing's done when there's nothing going on)
    this.radio.pause(dt <= 0); this.band.pause(dt <= 0);
    this.slow += dt; this.seenAt += real;
    if (this.slow < 0.05) return;
    const every = this.slow * 4;
    this.slow = 0;
    this.you();
    switch (this.turn = (this.turn + 1) % 4) {
      case 0: this.hired.update(); break;
      case 1:
        for (let i = this.hands.length - 1; i >= 0; i--) { this.hands[i]!.tick(every); if (this.hands[i]!.over) this.hands.splice(i, 1); }
        for (const p of this.people.values()) if (!p.e?.here && Math.hypot(p.at.x - you.x, p.at.z - you.z) < 120) p.e = this.extras.come(p.at, p.at.yaw, { as: "corniche" });
        break;
      case 2: this.gathering.tick(every); this.radio.tick(); this.band.tick(); break;
      default:
        if (you.driving) o.drive.services.dig(every);
        for (let i = this.spent.length - 1; i >= 0; i--) this.away(this.spent[i]!, every, i);
    }
  }

  /** A recovery truck that's done: one of the traffic again and off down the street, or gone once nobody sees. */
  private away(t: { id: number; t: number }, dt: number, i: number): void {
    const s = this.o.drive.services, c = s.get(t.id), look = s.model(t.id);
    if (!c || !look) { this.spent.splice(i, 1); return; }
    t.t += dt;
    if (t.t > 1.5 && t.t < 20) {
      const uid = this.o.traffic.hire({ kind: look.model, variant: look.variant, x: c.x, z: c.z, within: 12, aim: { x: c.x + Math.sin(c.yaw) * 300, z: c.z + Math.cos(c.yaw) * 300, stop: false }, seen: true });
      if (uid !== null) { s.take(t.id); this.o.traffic.dismiss(uid); this.spent.splice(i, 1); return; }
    }
    if (t.t > 3 && !this.inView(c.x, c.z)) { s.take(t.id); this.spent.splice(i, 1); }
  }

  /** Once the vehicles are where they are this frame. */
  late(dt: number): void {
    for (let i = this.cranes.length - 1; i >= 0; i--) { const c = this.cranes[i]!; c.crane.update(dt); if (c.crane.over) { this.cranes.splice(i, 1); this.spent.push({ id: c.truck, t: 0 }); } }
    this.things.update(dt);
    if (this.signs.length) this.follow();
    if (this.ride.on) this.ride.pose(dt);
  }

  /** Put somewhere else, whatever they were doing. */
  abandon(): void { this.ride.leave(false); }

  private showPrompt(): void {
    const last = this.o.input.lastDevice, device = this.me.driving ? "wheel" : last === "keyboard" && document.body.classList.contains("touch-ui") ? "touch" : last, what = this.action, key = what ? `${what}|${device}|${handKind()}` : "";
    if (key === this.promptSaid) return;
    this.promptSaid = key;
    this.promptEl.hidden = !what;
    if (what) this.promptEl.innerHTML = device === "controller" ? `${handIcon("Y")} ${what}` : device === "touch" ? `Tap: ${what}` : device === "wheel" ? this.o.say(join(T("Stop here: ", "وقف هني: "), this.near!.text)) : `<kbd>E</kbd> ${what}`;
  }
}
const S = new THREE.Sphere(), C = new THREE.Vector3();
