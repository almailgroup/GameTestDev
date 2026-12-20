import * as THREE from "three";
import type { Controls, Input } from "../../engine/core/Input";
import { LAYER_FOLLOW, LAYER_GHOST, type Body, type PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import type { Player } from "../../engine/player/Player";
import {
  ALIGHT_SPEED, canBoard, crowded, distanceToBox, distanceToLine, driverInput, exitSpots, nearestVehicle, parkingCandidates,
  shoreStop, stranded, uprightness, waterDepth, type DriverWish, type VehicleSpot,
} from "../../engine/vehicle/logic";
import { StaticProbe } from "../../engine/vehicle/probe";
import { driveSpec, type DriveableName, type DriveSpec } from "../../engine/vehicle/specs";
import { Vehicle, type WheelPose } from "../../engine/vehicle/Vehicle";
import { Kit, rng } from "../../world/kit/Kit";
import type { Road } from "../../world/traffic/roads";
import { pickVariant, vehicleKind, vehicleParts, type VehicleKind } from "../../world/traffic/vehicles";
import { WHEEL_DETAIL, WheelBatch, type WheelSpot } from "../../world/traffic/wheels";
import { padIcon } from "../ui/padIcons";
import { ChaseCam } from "./ChaseCam";

/**
 * Driving: vehicles parked about the map that the player can walk up to, get into, drive anywhere
 * (the city's streets, the highways, the causeway, the desert) and get out of again.
 *
 * - Where they are: a few by where the player starts, a couple by each place on the test-spot list
 *   (the city's districts, the country's towns), and quads and buggies at the desert camps. Each
 *   place's vehicles are parked the first time the player comes within reach of it, on clear, level,
 *   dry ground off the traffic's lanes. `summon` brings one alongside wherever the player is.
 * - Physics: a parked vehicle is a static box while the player's near it (nothing at all further
 *   off). The one being driven, and any just left that are still rolling, are Jolt vehicles
 *   (engine/vehicle/Vehicle.ts); once one's stopped, it's parked again where it stands.
 * - The sea: the shore stops a vehicle (it won't drive into water deeper than `WADE`); one that ends
 *   up in the sea anyway (off the causeway) is put back where it last stood on dry ground, as is one
 *   that falls out of the world. One on its side or roof is put back on its wheels.
 * - Wheels: drawn apart (world/traffic/wheels.ts). A live vehicle's follow Jolt's exactly (each
 *   one's roll, steering and suspension, drawn between the last two steps as the body is); a
 *   parked one's stay as they were left.
 * - While driving, the player's own body is put away (hidden, and its physics in a layer that meets
 *   nothing) and "where the player is" is the driver's seat, so the traffic, the crowd, the lights
 *   and the map all follow the vehicle.
 */

export interface DriveOptions {
  scene: THREE.Scene;
  world: PhysicsWorld;
  stage: HTMLElement;
  camera: THREE.PerspectiveCamera;
  input: Input;
  player: Player;
  /** the walking camera: put back behind the player on getting out */
  follow: { snapBehind(target: THREE.Vector3, heading: number, personHeight: number): void };
  toast: (text: string) => void;
  /** the places on the test-spot list (the first is where the player starts) */
  spots: readonly { name: string; at: THREE.Vector3; heading: number }[];
  /** the desert camps: quads and buggies are parked there */
  camps?: readonly { x: number; z: number }[];
  /** every road the traffic drives (nothing's parked on them) */
  roads: readonly Road[];
  /** the ground's height (or the sea's top) at a point */
  floorAt: (x: number, z: number) => number;
  /** the sea's level at a point (-Infinity where there's none) */
  seaAt: (x: number, z: number) => number;
  /** is (x, z) in the city (rather than the country)? */
  cityAt: (x: number, z: number) => boolean;
  /** how dark it is, 0 … 1 (headlights) */
  night: () => number;
  /** the traffic: told where the driven vehicle is (it brakes for it), and asked where it is (summoning) */
  traffic?: {
    obstacles: { x: number; y: number; z: number; r: number }[];
    near(x: number, z: number, r: number): readonly { x: number; z: number; kind: { length: number } }[];
  } | null;
  /** the crowd: knocked over by a vehicle driven into them */
  crowd?: { barge(at: THREE.Vector3, vel: THREE.Vector3, mass: number, radius: number): unknown } | null;
}

/** a vehicle in the world */
interface Car {
  id: number;
  kind: VehicleKind;
  variant: number;
  spec: DriveSpec;
  mesh: THREE.Mesh;
  /** where it is (its origin: the ground under its middle) and how it's turned */
  pos: THREE.Vector3;
  rot: THREE.Quaternion;
  /** parked: a static box while the player's near */
  box: Body | null;
  /** being driven, or rolling on after: a Jolt vehicle */
  live: Vehicle | null;
  /** the last two physics steps' poses, to draw between */
  prevPos: THREE.Vector3;
  prevRot: THREE.Quaternion;
  /** seconds it's been still (live, nobody in it) */
  still: number;
  /** brought by `summon` (only one of those at a time) */
  summoned: boolean;
  /** where its wheels are drawn, and how each is (the last two steps', to draw between) */
  wheels: WheelSpot[];
  /** which of the physics' wheels (`spec.wheels`, and `pose`) each drawn one is */
  wheelOf: number[];
  pose: WheelPose[];
  prevPose: WheelPose[];
}

/** a place vehicles get parked round, the first time the player comes near */
interface Site {
  x: number;
  z: number;
  heading: number;
  kinds: DriveableName[];
  r0: number;
  r1: number;
  seed: number;
  done: boolean;
}

/** a site's vehicles are parked when the player's this near, m */
const SITE_NEAR = 380;
/** a parked vehicle is solid this near the player, and stops being beyond `SOLID_OUT`, m */
const SOLID_IN = 70, SOLID_OUT = 90;
/** drawn this near, m */
const DRAWN = 900;
/** the most Jolt vehicles at once (the one driven and those still rolling after) */
const LIVE_MAX = 3;
/** hold the right stick this long to bring a vehicle, s */
const SUMMON_HOLD = 0.8;
/** the road grid's square, m */
const CELL = 64;

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);

export class Drive {
  private readonly cars: Car[] = [];
  private readonly sites: Site[] = [];
  private readonly probe: StaticProbe;
  private readonly geoms = new Map<string, { geometry: THREE.BufferGeometry; wheels: WheelSpot[] }>();
  private readonly wheelBatch: WheelBatch;
  private readonly drawnPose: WheelPose = { steer: 0, angle: 0, spin: 0, y: 0 };
  private readonly material = Kit.material();
  private readonly roadCells = new Map<string, Road[]>();
  private readonly chase: ChaseCam;
  private readonly prompt = document.createElement("div");
  private readonly gauge = document.createElement("div");
  private readonly lamp: THREE.SpotLight;
  private driven: Car | null = null;
  private nearCar: Car | null = null;
  private wish: DriverWish = { throttle: 0, brake: 0, steer: 0, handbrake: true };
  private steerNow = 0;
  /** asked to get out: braking until slow enough */
  private leaving = false;
  private siteWait = 0;
  private summonHeld = 0;
  private nextId = 1;
  private readonly safe = { pos: new THREE.Vector3(), yaw: 0, set: false, wait: 0 };
  private wet = 0;
  private onSide = 0;
  private promptKey = "";
  private gaugeKey = "";
  private readonly random = rng(96501);

  constructor(private readonly o: DriveOptions) {
    this.probe = new StaticProbe(o.world);
    this.chase = new ChaseCam(o.camera);
    this.wheelBatch = new WheelBatch(o.scene, "driveable");
    o.world.onStep(() => this.afterStep());
    // the roads, by square, to keep parked vehicles off them
    for (const r of o.roads) {
      const seen = new Set<string>();
      for (const [x, z] of r.pts) for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
        const key = `${Math.floor(x / CELL) + dx},${Math.floor(z / CELL) + dz}`;
        if (seen.has(key)) continue;
        seen.add(key);
        (this.roadCells.get(key) ?? this.roadCells.set(key, []).get(key)!).push(r);
      }
    }
    // where vehicles are parked: by the start, by each place, at the camps
    o.spots.forEach((s, i) => {
      const city = o.cityAt(s.at.x, s.at.z);
      const kinds: DriveableName[] = i === 0 ? ["suv", "sedan", "taxi"]
        : city ? (i % 3 === 0 ? ["taxi", "suv"] : i % 3 === 1 ? ["sedan", "pickup"] : ["suv", "sedan"])
        : (i % 2 ? ["pickup", "suv"] : ["suv", "pickup"]);
      this.sites.push({ x: s.at.x, z: s.at.z, heading: s.heading, kinds, r0: i === 0 ? 5 : 7, r1: i === 0 ? 20 : 26, seed: 31 + i * 7, done: false });
    });
    (o.camps ?? []).forEach((c, i) => this.sites.push({ x: c.x, z: c.z, heading: i, kinds: ["quad", "buggy", "quad"], r0: 22, r1: 44, seed: 501 + i * 13, done: false }));
    // the headlights' beam (always there, dark by day: turning a light on or off would rebuild every material)
    this.lamp = new THREE.SpotLight("#fff1d6", 0, 80, 0.55, 0.55, 1.4);
    o.scene.add(this.lamp, this.lamp.target);
    this.prompt.className = "drive-prompt";
    this.prompt.hidden = true;
    this.gauge.className = "drive-gauge";
    this.gauge.hidden = true;
    o.stage.append(this.prompt, this.gauge);
  }

  /** Is the player driving? */
  get driving(): boolean {
    return this.driven !== null;
  }

  /** Is there a vehicle the player could get into right here (the prompt's showing)? */
  get prompting(): boolean {
    return this.nearCar !== null;
  }

  /** The vehicle being driven: what it is, how fast (m/s), its gear. */
  get status(): { name: string; speed: number; gear: number; rpm: number } | null {
    const c = this.driven;
    if (!c?.live) return null;
    return { name: c.spec.label, speed: c.live.forwardSpeed, ...c.live.engine };
  }

  /**
   * Once a frame, before the controls: getting in and out (E, or Y on a controller), bringing a
   * vehicle (B, or the right stick held), the prompt, and parking the vehicles of places drawing near.
   * `game`: the game has the controls (no menu, no hover mode); `busy`: the player can't get in now
   * (the phone's out, they're knocked down or getting up).
   */
  update(dt: number, game: boolean, busy: boolean): void {
    const { input, player } = this.o;
    const p = player.character.root.position;
    this.siteWait -= dt;
    if (this.siteWait <= 0) { this.siteWait = 0.5; this.parkSites(p); }
    this.solidify(p);
    const pressed = game && (input.tapped("KeyE") || input.padTapped("Y"));
    // (a menu or hover mode has the controls: foot off, handbrake on, until `steer` says otherwise)
    if (!game) this.wish = { throttle: 0, brake: 0, steer: 0, handbrake: true };
    if (this.driven) {
      if (pressed) this.leaving = true;
      const live = this.driven.live;
      if (this.leaving && live && Math.abs(live.forwardSpeed) <= ALIGHT_SPEED) this.getOut();
      this.showPrompt(null);
    } else {
      const onFeet = !player.active && player.gettingUp <= 0 && player.body.ground !== "air";
      this.nearCar = game && onFeet && !busy ? this.nearest(p, player.move.heading) : null;
      this.showPrompt(this.nearCar);
      if (pressed && this.nearCar && canBoard({ onFeet, busy, vehicleSpeed: this.speedOf(this.nearCar) })) this.getIn(this.nearCar);
    }
    // bring a vehicle: B, or the right stick held in
    this.summonHeld = game && input.padHeld("RS") ? this.summonHeld + dt : 0;
    if (game && !this.driven && (input.tapped("KeyB") || (this.summonHeld >= SUMMON_HOLD && this.summonHeld - dt < SUMMON_HOLD))) this.summon();
    this.showGauge();
  }

  /**
   * The controls while driving (call instead of moving the player): W/S or RT/LT, A/D or the left
   * stick, Space or A for the handbrake; the mouse or right stick looks round. Returns false when
   * not driving (the controls are the player's).
   */
  steer(ctl: Controls, paused: boolean): boolean {
    if (!this.driven) return false;
    const input = this.o.input;
    const key = (a: string, b: string) => input.keyHeld(a) || input.keyHeld(b);
    const rt = Math.max(0, (input.padValue("RT") - 0.05) / 0.95), lt = Math.max(0, (input.padValue("LT") - 0.05) / 0.95);
    const throttle = Math.max(key("KeyW", "ArrowUp") ? 1 : 0, rt);
    const brake = Math.max(key("KeyS", "ArrowDown") ? 1 : 0, lt);
    const stopping = this.leaving || paused;
    this.wish = {
      throttle: stopping ? 0 : throttle,
      brake: stopping ? 1 : brake,
      steer: paused ? 0 : ctl.moveX,
      handbrake: !paused && (input.keyHeld("Space") || input.padHeld("A")),
    };
    // (a moment's brake while getting out: the brake pedal only reverses once stopped)
    if (this.leaving && this.driven.live && Math.abs(this.driven.live.forwardSpeed) < 1.2) this.wish.brake = 0, this.wish.handbrake = true;
    this.chase.turn(ctl.lookX, ctl.lookY, ctl.zoom);
    return true;
  }

  /** Before each physics step: the driver's input, the sea's edge, and trouble. */
  fixedStep(dt: number): void {
    for (const c of this.cars) {
      const live = c.live;
      if (!live) continue;
      if (c === this.driven) {
        const d = driverInput(this.currentWish, live.forwardSpeed, this.steerNow, dt, c.spec.top_speed);
        this.steerNow = d.right;
        live.input(d);
      } else live.input({ forward: 0, right: 0, brake: 1, handBrake: 1 });
      this.keepDry(c, live, dt);
    }
  }

  /** After each physics step: the pose to draw between. */
  private afterStep(): void {
    for (const c of this.cars) {
      if (!c.live) continue;
      c.prevPos.copy(c.pos);
      c.prevRot.copy(c.rot);
      c.live.read(c.pos, c.rot);
      for (let i = 0; i < c.pose.length; i++) {
        Object.assign(c.prevPose[i]!, c.pose[i]!);
        c.live.wheel(i, c.pose[i]!);
      }
    }
  }

  /**
   * Once a frame, after the physics: draw the vehicles (between the last two steps, by `alpha`), put
   * "the player" in the driver's seat, and let go of vehicles that have stopped.
   */
  frame(dt: number, alpha: number): void {
    const { player } = this.o;
    const p = player.character.root.position;
    for (const c of this.cars) {
      const m = c.mesh;
      if (c.live) {
        m.position.lerpVectors(c.prevPos, c.pos, alpha);
        m.quaternion.slerpQuaternions(c.prevRot, c.rot, alpha);
      } else {
        m.position.copy(c.pos);
        m.quaternion.copy(c.rot);
      }
      m.visible = (m.position.x - p.x) ** 2 + (m.position.z - p.z) ** 2 < DRAWN * DRAWN;
      // stopped with nobody in it: parked again
      if (c.live && c !== this.driven) {
        const v = c.live.velocity(V);
        c.still = Math.hypot(v.x, v.y, v.z) < 0.25 ? c.still + dt : 0;
        if (c.still > 1.2 || c.live.asleep) this.park(c);
      }
    }
    this.drawWheels(alpha);
    const c = this.driven;
    const traffic = this.o.traffic;
    if (traffic) traffic.obstacles.length = 0;
    if (!c) { this.lamp.intensity = 0; return; }
    const m = c.mesh, yaw = yawOf(m.quaternion);
    // the player is where the driver sits
    V.set(c.spec.seat[0], 0, c.spec.seat[2]).applyQuaternion(m.quaternion).add(m.position);
    p.copy(V);
    player.character.root.rotation.set(0, yaw, 0);
    player.move.heading = yaw;
    // the traffic brakes for it (its nose and its tail), and people in its way are knocked over
    const live = c.live!;
    live.velocity(V2);
    const fx = Math.sin(yaw), fz = Math.cos(yaw), reach = c.spec.length / 2 - c.spec.width / 2;
    if (traffic) for (const s of [1, -1]) traffic.obstacles.push({ x: m.position.x + fx * reach * s, y: m.position.y, z: m.position.z + fz * reach * s, r: c.spec.width / 2 + 0.3 });
    const going = live.forwardSpeed;
    if (this.o.crowd && Math.abs(going) > 2) {
      const s = going > 0 ? 1 : -1;
      const at = V.set(m.position.x + fx * reach * s, m.position.y, m.position.z + fz * reach * s);
      this.o.crowd.barge(at, V2, Math.min(c.spec.mass, 200), c.spec.width / 2 + 0.15);
    }
    // the headlights' beam at night
    const night = this.o.night();
    this.lamp.intensity = night > 0.05 ? 260 * night : 0;
    if (night > 0.05) {
      this.lamp.position.set(m.position.x + fx * (c.spec.length / 2 - 0.2), m.position.y + 0.9, m.position.z + fz * (c.spec.length / 2 - 0.2));
      this.lamp.target.position.set(m.position.x + fx * 24, m.position.y - 0.5, m.position.z + fz * 24);
      this.lamp.target.updateMatrixWorld();
    }
  }

  /** Every vehicle's wheels: in full close by (and the one driven), plain further off, none far away. */
  private drawWheels(alpha: number): void {
    const eye = this.o.camera.position, near = Math.max(60, WHEEL_DETAIL.near), far = WHEEL_DETAIL.far, d = this.drawnPose;
    this.wheelBatch.begin();
    for (const c of this.cars) {
      const m = c.mesh;
      if (!m.visible) continue;
      const d2 = m.position.distanceToSquared(eye);
      if (d2 > far * far && c !== this.driven) continue;
      m.updateMatrix();
      const full = c === this.driven || d2 < near * near;
      for (let i = 0; i < c.wheels.length; i++) {
        const w = c.wheels[i]!, a = c.prevPose[c.wheelOf[i]!]!, b = c.pose[c.wheelOf[i]!]!;
        if (c.live) {
          // (between the last two steps; the roll unwound by how fast it was turning, so a fast
          // wheel doesn't seem to go backwards)
          const step = (b.spin + a.spin) / 2 / 60;
          let turn = b.angle - a.angle - step;
          turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
          d.angle = a.angle + (turn + step) * alpha;
          d.steer = a.steer + (b.steer - a.steer) * alpha;
          d.y = a.y + (b.y - a.y) * alpha;
        } else Object.assign(d, b);
        this.wheelBatch.add(m.matrix.elements, 0, w, d.y, w.front ? d.steer : 0, d.angle, full, w.shade);
      }
    }
    this.wheelBatch.end();
  }

  /** The chase camera, while driving (call instead of the walking camera). Returns false when not driving. */
  view(dt: number): boolean {
    const c = this.driven;
    if (!c?.live) return false;
    const m = c.mesh;
    this.chase.update(dt, m.position, yawOf(m.quaternion), c.live.forwardSpeed, c.spec.chase.distance, c.spec.chase.height,
      (from, dir, far) => this.probe.cast(from, dir, far), this.o.floorAt);
    return true;
  }

  /** Out of the vehicle at once, where it is (the player's about to be moved somewhere else). */
  abandon(): void {
    if (this.driven) this.getOut(true);
  }

  // ---- getting in and out ----------------------------------------------------------------------

  private getIn(c: Car): void {
    const { player, world } = this.o;
    // the walking body is put away: hidden, its physics meeting nothing and still
    for (const part of player.rag.ragdoll.parts) world.setLayer(part.body, LAYER_GHOST);
    for (const part of player.rag.ragdoll.parts) world.bodies.DeactivateBody(part.body.GetID());
    player.character.root.visible = false;
    if (!c.live) this.wake(c);
    this.driven = c;
    this.leaving = false;
    this.steerNow = 0;
    this.wish = { throttle: 0, brake: 0, steer: 0, handbrake: false };
    this.nearCar = null;
    this.showPrompt(null);
    // an open vehicle shows its rider
    if (c.spec.open) c.mesh.geometry = this.geometry(c.kind, c.variant, false).geometry;
    this.chase.snap(yawOf(c.rot));
    this.safe.pos.copy(c.pos);
    this.safe.yaw = yawOf(c.rot);
    this.safe.set = true;
    this.wet = this.onSide = 0;
  }

  private getOut(now = false): void {
    const c = this.driven!;
    const { player, world, follow } = this.o;
    this.driven = null;
    this.leaving = false;
    this.steerNow = 0;
    if (c.spec.open) c.mesh.geometry = this.geometry(c.kind, c.variant, true).geometry;
    const yaw = yawOf(c.rot);
    const spot: VehicleSpot = { x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw, length: c.spec.length, width: c.spec.width, speed: 0 };
    let at: THREE.Vector3 | null = null;
    if (!now) {
      for (const [x, z] of exitSpots(spot, c.spec.seat[2])) {
        const y = this.probe.groundY(x, c.pos.y + 2.2, z, 6);
        if (y === null || waterDepth(y, this.o.seaAt(x, z)) > 0.3) continue;
        if (this.probe.boxHits(V.set(x, y + 1.0, z), 0.6, 1.5, 0.6, yaw)) continue;
        at = new THREE.Vector3(x, y + 0.02, z);
        break;
      }
    }
    // (nowhere clear: on the ground beside it anyway)
    if (!at) { const [x, z] = exitSpots(spot, c.spec.seat[2])[0]!; at = new THREE.Vector3(x, this.o.floorAt(x, z) + 0.02, z); }
    for (const part of player.rag.ragdoll.parts) world.setLayer(part.body, LAYER_FOLLOW);
    player.respawn(at, yaw);
    player.character.root.position.copy(at);
    player.character.root.visible = true;
    follow.snapBehind(at, yaw, player.params.height / 100);
    if (this.o.traffic) this.o.traffic.obstacles.length = 0;
    this.lamp.intensity = 0;
  }

  /** The vehicle in reach of someone at `p` facing `heading`, if any. */
  private nearest(p: THREE.Vector3, heading: number): Car | null {
    const list: VehicleSpot[] = [], cars: Car[] = [];
    for (const c of this.cars) {
      if ((c.pos.x - p.x) ** 2 + (c.pos.z - p.z) ** 2 > 100) continue;
      list.push({ x: c.pos.x, y: c.pos.y, z: c.pos.z, yaw: yawOf(c.rot), length: c.spec.length, width: c.spec.width, speed: this.speedOf(c) });
      cars.push(c);
    }
    const i = nearestVehicle(p.x, p.y, p.z, heading, list);
    return i < 0 ? null : cars[i]!;
  }

  private speedOf(c: Car): number {
    if (!c.live) return 0;
    c.live.velocity(V2);
    return V2.length();
  }

  // ---- the vehicles' physics -------------------------------------------------------------------

  /** A parked vehicle becomes a Jolt vehicle (it's being got into, or something's to move it). */
  private wake(c: Car): void {
    const { world } = this.o;
    if (c.box) { world.remove(c.box); c.box = null; }
    // (no more than a few at once: the furthest of the others is parked where it is)
    const live = this.cars.filter(o => o.live && o !== this.driven);
    while (live.length >= LIVE_MAX) {
      live.sort((a, b) => b.pos.distanceToSquared(c.pos) - a.pos.distanceToSquared(c.pos));
      this.park(live.shift()!);
    }
    const yaw = yawOf(c.rot);
    c.pos.y += 0.04;
    c.live = new Vehicle(world, c.spec, c.pos, yaw);
    c.rot.setFromAxisAngle(UPV, yaw);
    c.prevPos.copy(c.pos);
    c.prevRot.copy(c.rot);
    c.still = 0;
    // (its wheels as they were: Jolt's start straight and unrolled)
    for (let i = 0; i < c.pose.length; i++) { c.pose[i]!.spin = 0; Object.assign(c.prevPose[i]!, c.pose[i]!); }
  }

  /** A Jolt vehicle that's stopped becomes a parked one, where it stands. */
  private park(c: Car): void {
    if (!c.live) return;
    c.live.read(c.pos, c.rot);
    for (let i = 0; i < c.pose.length; i++) { c.live.wheel(i, c.pose[i]!); c.pose[i]!.spin = 0; Object.assign(c.prevPose[i]!, c.pose[i]!); }
    c.live.dispose();
    c.live = null;
    c.prevPos.copy(c.pos);
    c.prevRot.copy(c.rot);
    this.solidify(this.o.player.character.root.position);
  }

  /** Parked vehicles near the player are solid; further off they're only drawn. */
  private solidify(p: THREE.Vector3): void {
    const { world } = this.o;
    for (const c of this.cars) {
      if (c.live) continue;
      const d2 = (c.pos.x - p.x) ** 2 + (c.pos.z - p.z) ** 2;
      if (!c.box && d2 < SOLID_IN * SOLID_IN) {
        const s = c.spec, h = s.top - s.bottom;
        V.set(0, s.bottom + h / 2, s.mid).applyQuaternion(c.rot).add(c.pos);
        c.box = world.addBox({ x: s.width, y: h, z: s.length }, V, { rotation: { x: c.rot.x, y: c.rot.y, z: c.rot.z, w: c.rot.w }, friction: 0.5 });
      } else if (c.box && d2 > SOLID_OUT * SOLID_OUT) {
        world.remove(c.box);
        c.box = null;
      }
    }
  }

  /** Keep a live vehicle out of the sea and on the map; put one on its side back on its wheels. */
  private keepDry(c: Car, live: Vehicle, dt: number): void {
    const v = live.velocity(V2), sp = Math.hypot(v.x, v.z), pos = c.pos;
    // the water's depth a little ahead of where it's going: deep, and it stops as at a wall
    if (sp > 0.3) {
      const ahead = c.spec.length / 2 + 0.8 + sp * 0.12;
      const ax = pos.x + (v.x / sp) * ahead, az = pos.z + (v.z / sp) * ahead;
      const depth = this.depthAt(ax, pos.y, az);
      const kept = shoreStop(v.x, v.z, depth);
      if (kept.stopped) live.setVelocity({ x: kept.vx, y: Math.min(v.y, 0), z: kept.vz });
    }
    if (c !== this.driven) return;
    const up = uprightness(c.rot), depth = this.depthAt(pos.x, pos.y, pos.z);
    const floor = this.o.floorAt(pos.x, pos.z);
    // where it last stood safely: on its wheels, on dry ground
    this.safe.wait -= dt;
    if (this.safe.wait <= 0 && live.grounded >= 3 && up > 0.9 && depth <= 0.05) {
      this.safe.wait = 0.5;
      this.safe.pos.copy(pos);
      this.safe.yaw = yawOf(c.rot);
      this.safe.set = true;
    }
    this.wet = depth > 1.0 ? this.wet + dt : 0;
    this.onSide = stranded(up, sp) ? this.onSide + dt : 0;
    const lost = !Number.isFinite(pos.y) || pos.y < floor - 40;
    if ((this.wet > 1 || lost) && this.safe.set) {
      live.place(V.copy(this.safe.pos).setY(this.safe.pos.y + 0.6), this.safe.yaw);
      c.pos.copy(V); c.rot.setFromAxisAngle(UPV, this.safe.yaw); c.prevPos.copy(c.pos); c.prevRot.copy(c.rot);
      this.wet = 0;
      this.o.toast(lost ? "Back on solid ground" : "Pulled out of the sea");
    } else if (this.onSide > 1.5) {
      const yaw = yawOf(c.rot);
      live.place(V.copy(pos).setY(Math.max(pos.y, floor) + 1.0), yaw);
      c.pos.copy(V); c.rot.setFromAxisAngle(UPV, yaw); c.prevPos.copy(c.pos); c.prevRot.copy(c.rot);
      this.onSide = 0;
      this.o.toast("Back on its wheels");
    }
  }

  /** How deep the sea is over whatever's under (x, z) (a bridge's deck counts as dry), m. */
  private depthAt(x: number, y: number, z: number): number {
    const sea = this.o.seaAt(x, z);
    if (!Number.isFinite(sea)) return 0;
    const g = this.probe.groundY(x, Math.max(y, sea) + 3, z, 40);
    return waterDepth(g ?? -Infinity, sea);
  }

  // ---- parking ---------------------------------------------------------------------------------

  /** The vehicles of places the player's drawing near, parked (one place at a time). */
  private parkSites(p: THREE.Vector3): void {
    for (const s of this.sites) {
      if (s.done || (s.x - p.x) ** 2 + (s.z - p.z) ** 2 > SITE_NEAR * SITE_NEAR) continue;
      s.done = true;
      const r = rng(s.seed);
      const spots = parkingCandidates(s.x, s.z, s.heading, s.r0, s.r1, s.seed, 40);
      let k = 0;
      for (const name of s.kinds) {
        const spec = driveSpec(name);
        for (; k < spots.length; k++) {
          const c = spots[k]!;
          if (!this.fits(c.x, c.z, c.yaw, spec, false)) continue;
          const kind = vehicleKind(name);
          this.add(kind, pickVariant(kind, r()), c.x, this.groundAt(c.x, c.z)!, c.z, c.yaw);
          k++;
          break;
        }
      }
      return;
    }
  }

  /** Bring a vehicle alongside the player: a saloon or 4×4 in the city, a pickup on the country's roads, a buggy in the desert. */
  summon(): void {
    const { player } = this.o;
    const p = player.character.root.position, h = player.move.heading;
    const name: DriveableName = this.o.cityAt(p.x, p.z) ? (this.random() < 0.5 ? "suv" : "sedan") : this.onRoad(p.x, p.z, 25) ? "pickup" : "buggy";
    const kind = vehicleKind(name);
    const variant = name === "pickup" ? 0 : pickVariant(kind, this.random());
    const spec = driveSpec(name, variant);
    // (the one brought last goes: there's only ever the one)
    const old = this.cars.find(c => c.summoned && c !== this.driven);
    if (old) this.remove(old);
    const rx = -Math.cos(h), rz = Math.sin(h), fx = Math.sin(h), fz = Math.cos(h);
    const side = spec.width / 2 + 1.6;
    const tries: [number, number][] = [[side, 0], [-side, 0], [0, spec.length / 2 + 2], [0, -spec.length / 2 - 2], [side + 2, 0], [-side - 2, 0], [side, 4], [-side, 4], [side, -4], [-side, -4], [side + 4, 2], [-side - 4, 2]];
    for (const [a, b] of tries) {
      const x = p.x + rx * a + fx * b, z = p.z + rz * a + fz * b;
      if (!this.fits(x, z, h, spec, true)) continue;
      const c = this.add(kind, variant, x, this.groundAt(x, z)!, z, h);
      c.summoned = true;
      this.o.toast(`A ${spec.label} is here: press E (or Y) beside it to get in`);
      return;
    }
    this.o.toast("No room for a vehicle here");
  }

  /** Would a vehicle fit at (x, z) facing `yaw`: level, dry, clear of buildings, other vehicles and (unless `onRoads`) the roads? */
  private fits(x: number, z: number, yaw: number, spec: DriveSpec, onRoads: boolean): boolean {
    const g = this.groundAt(x, z);
    if (g === null) return false;
    const s = Math.sin(yaw), c = Math.cos(yaw), hl = spec.length / 2, hw = spec.width / 2;
    // level and dry under all four corners
    for (const [a, b] of [[hw, hl], [-hw, hl], [hw, -hl], [-hw, -hl]] as const) {
      const cx = x + c * a + s * b, cz = z - s * a + c * b;
      const y = this.probe.groundY(cx, g + 2, cz, 4);
      if (y === null || Math.abs(y - g) > 0.35 || waterDepth(y, this.o.seaAt(cx, cz)) > 0) return false;
    }
    if (waterDepth(g, this.o.seaAt(x, z)) > 0) return false;
    // nothing in the way (from just above the kerbs to its roof)
    const h = spec.top - 0.3;
    if (this.probe.boxHits(V.set(x + s * spec.mid, g + 0.3 + h / 2 + 0.02, z + c * spec.mid), spec.width + 0.3, h, spec.length + 0.3, yaw)) return false;
    if (crowded({ x, z, r: hl }, this.cars.map(o => ({ x: o.pos.x, z: o.pos.z, r: o.spec.length / 2 })), 0.6)) return false;
    if (!onRoads && this.onRoad(x, z, Math.max(hl, hw) + 1)) return false;
    if (this.o.traffic?.near(x, z, hl + 6).some(t => Math.hypot(t.x - x, t.z - z) < hl + t.kind.length / 2 + 1)) return false;
    return true;
  }

  /** The top of the ground (or a deck, a kerb) at (x, z), or null. */
  private groundAt(x: number, z: number): number | null {
    const top = this.o.floorAt(x, z);
    return this.probe.groundY(x, top + 2.5, z, 8);
  }

  /** Is (x, z) within `margin` m of a road's carriageway? */
  private onRoad(x: number, z: number, margin: number): boolean {
    for (const r of this.roadCells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      if (distanceToLine(x, z, r.pts) < r.width / 2 + margin) return true;
    }
    return false;
  }

  private add(kind: VehicleKind, variant: number, x: number, y: number, z: number, yaw: number): Car {
    const spec = driveSpec(kind.name, variant);
    const parts = this.geometry(kind, variant, spec.open);
    const mesh = new THREE.Mesh(parts.geometry, this.material);
    mesh.name = `parked ${kind.name}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const pos = new THREE.Vector3(x, y + 0.01, z), rot = new THREE.Quaternion().setFromAxisAngle(UPV, yaw);
    mesh.position.copy(pos);
    mesh.quaternion.copy(rot);
    this.o.scene.add(mesh);
    // (the wheels drawn where the model has them; at rest, standing on the ground)
    const pose = spec.wheels.map(w => ({ steer: 0, angle: 0, spin: 0, y: w.radius }));
    const wheelOf = parts.wheels.map(w => {
      let best = 0;
      spec.wheels.forEach((p, i) => { if (Math.hypot(p.x - w.x, p.z - w.z) < Math.hypot(spec.wheels[best]!.x - w.x, spec.wheels[best]!.z - w.z)) best = i; });
      return best;
    });
    const c: Car = {
      id: this.nextId++, kind, variant, spec, mesh, pos, rot, box: null, live: null, prevPos: pos.clone(), prevRot: rot.clone(), still: 0, summoned: false,
      wheels: parts.wheels, wheelOf, pose, prevPose: pose.map(p => ({ ...p })),
    };
    this.cars.push(c);
    this.solidify(this.o.player.character.root.position);
    return c;
  }

  private remove(c: Car): void {
    if (c.live) { c.live.dispose(); c.live = null; }
    if (c.box) { this.o.world.remove(c.box); c.box = null; }
    this.o.scene.remove(c.mesh);
    this.cars.splice(this.cars.indexOf(c), 1);
  }

  private geometry(kind: VehicleKind, variant: number, empty: boolean): { geometry: THREE.BufferGeometry; wheels: WheelSpot[] } {
    const key = `${kind.name}/${variant}/${empty ? 0 : 1}`;
    let g = this.geoms.get(key);
    if (!g) this.geoms.set(key, g = vehicleParts(kind, variant, empty));
    return g;
  }

  // ---- what's shown ----------------------------------------------------------------------------

  private showPrompt(c: Car | null): void {
    const device = this.o.input.lastDevice, pad = device === "controller";
    const key = c ? `${c.id}|${device}` : "";
    if (key === this.promptKey) return;
    this.promptKey = key;
    this.prompt.hidden = !c;
    if (!c) return;
    const what = c.spec.label;
    this.prompt.innerHTML = pad ? `${padIcon("Y")} get in the ${what}` : device === "touch" ? `Tap <b>Get in</b> to drive the ${what}` : `Press <kbd>E</kbd> to get in the ${what}`;
  }

  private showGauge(): void {
    const s = this.status;
    const key = s ? `${Math.round(Math.abs(s.speed) * 3.6)}|${s.gear}|${this.leaving}` : "";
    if (key === this.gaugeKey) return;
    this.gaugeKey = key;
    this.gauge.hidden = !s;
    if (!s) return;
    const gear = s.gear < 0 ? "R" : s.gear === 0 ? "N" : String(s.gear);
    this.gauge.innerHTML = `<b>${Math.round(Math.abs(s.speed) * 3.6)}</b> km/h <span>${gear}</span>${this.leaving ? "<small>getting out…</small>" : ""}`;
  }

  /** for playtests: the vehicles, where they are and whether they're live */
  get debug(): { kind: string; x: number; y: number; z: number; live: boolean; solid: boolean; driven: boolean }[] {
    return this.cars.map(c => ({ kind: c.kind.name, x: c.pos.x, y: c.pos.y, z: c.pos.z, live: !!c.live, solid: !!c.box, driven: c === this.driven }));
  }

  /** for playtests: get into the nearest vehicle within `r` m, whatever the rules say */
  enterNearest(r = 30): boolean {
    const p = this.o.player.character.root.position;
    let best: Car | null = null, d = r;
    for (const c of this.cars) { const dd = distanceToBox(p.x, p.z, { x: c.pos.x, z: c.pos.z, yaw: yawOf(c.rot), length: c.spec.length, width: c.spec.width }); if (dd < d) { d = dd; best = c; } }
    if (best && !this.driven) this.getIn(best);
    return !!best;
  }

  /** for playtests: get out now */
  exit(): void {
    if (this.driven) this.getOut();
  }

  /** for playtests: what the driver's asking for (held until changed) */
  set testWish(w: DriverWish | null) {
    this.forced = w;
  }

  private forced: DriverWish | null = null;

  /** the wish to use this step (a playtest's, if one's set) */
  get currentWish(): DriverWish {
    return this.forced ?? this.wish;
  }
}

/** the heading a vehicle turned by `q` faces (0 along +z) */
function yawOf(q: THREE.Quaternion): number {
  const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
  return Math.atan2(fx, fz);
}

