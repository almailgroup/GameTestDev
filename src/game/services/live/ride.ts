import * as THREE from "three";
import { BACK_AT, newSample, seatedScript, type BoardSample, type Seat } from "../../../engine/animation/Boarding";
import { SteeringHands, type HandHold } from "../../../engine/animation/Seated";
import type { Character } from "../../../engine/character/Character";
import type { FollowCamera } from "../../../engine/core/FollowCamera";
import { LAYER_FOLLOW, LAYER_GHOST, type PhysicsWorld } from "../../../engine/physics/PhysicsWorld";
import type { Player } from "../../../engine/player/Player";
import { CamFeel } from "../../../playground/drive/camFeel";
import { ChaseCam } from "../../../playground/drive/ChaseCam";
import { type CabinParts, DriverBody, type Driving, personOf } from "../../../playground/drive/DriverBody";
import { SeatCam } from "../../../playground/drive/SeatCam";
import type { VehicleRig } from "../../../world/traffic/vehicleRig";
import type { HiredCar } from "./HiredCars";

/** where the phone in their hand's looked at from */
export interface PhoneShot { pos: THREE.Vector3; look: THREE.Vector3; fov: number }

/**
 * The player in the back of a hired car: sat behind the seat beside the driver, their hands in their
 * lap, seen from their own eyes (looking about as they like) or from behind the car. The car's one of
 * the traffic's the whole way; the player's body is its passenger's (its physics put away, as the
 * ferry does) till they get out at the kerb.
 */
export interface RideWorld {
  camera: THREE.PerspectiveCamera;
  player: Player;
  follow: FollowCamera;
  physics: PhysicsWorld;
  /** a traffic vehicle's rig, if it's drawn as one now */
  rigOf: (uid: number) => { rig: VehicleRig; parts: CabinParts } | null;
  floorAt: (x: number, z: number, fromY?: number) => number;
  /** how far a point is from anything solid (up to a metre) */
  gap: (x: number, z: number) => number;
  cast: (from: THREE.Vector3, dir: THREE.Vector3, far: number) => number | null;
  shake: () => number;
}

/** the back seat behind the front one, m; how far the knees are from the hips there; and how much lower the roof is */
const BEHIND = 0.84, LEGS = 0.46, LOWER = 0.05;
/** where the car's own back seat's been measured, the feet are a little further, under the seat in front */
const UNDER = 0.52;
/** both hands lying in the lap */
class Lap extends SteeringHands { override hand(_i: 0 | 1): HandHold { return LAP; } }
const LAP: HandHold = { angle: 0, lift: 0, grip: 0.18, rest: 1 };

const P = new THREE.Vector3(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

/** the back seat on the other side from the driver, if the car's model has one that's been measured */
const measured = (parts: CabinParts): Seat | undefined => parts.cabin.seats?.find(s => s.row === 1 && s.side < 0);

/** The cabin as it is round the back seat on the other side from the driver: the seat its model has, or else about where one is. */
export function backSeat(parts: CabinParts): CabinParts {
  const c = parts.cabin, there = measured(parts), at = { ...c, style: "step" as const, over: undefined, door: undefined, handle: undefined, seats: undefined };
  if (there) {
    // (the floor's the same both sides of the car: under one of them there may be the seat's rail)
    const floor = Math.min(...c.seats!.filter(s => s.row === 1).map(s => s.feet[1]));
    return { cabin: { ...at, hip: [...there.hip], feet: [there.hip[0], Math.max(floor, there.hip[1] - 0.42), there.hip[2] + UNDER], roof: there.roof }, handleOut: null, gripIn: null };
  }
  const hip: [number, number, number] = [-Math.max(0.3, Math.abs(c.hip[0])), c.hip[1] + 0.02, c.hip[2] - BEHIND];
  return { cabin: { ...at, hip, feet: [hip[0] + 0.02, c.feet[1], hip[2] + LEGS], roof: c.roof - LOWER }, handleOut: null, gripIn: null };
}

/**
 * How far forward of the clip's own slouch they sit there, radians: enough for the shoulders and the head to be
 * against the seat's back and not in it (as the traffic's own passengers do: Riders.ts `settle`). `pose` sits them with a lean.
 */
export function sitUp(parts: CabinParts, c: Character, rig: VehicleRig, pose: (lean: number, dt: number) => void): number {
  const seat = measured(parts), back = seat?.back ?? [seat ? seat.hip[2] - 0.2 : parts.cabin.hip[2] - BEHIND - 0.2, seat ? seat.hip[2] - 0.26 : parts.cabin.hip[2] - BEHIND - 0.26];
  const hip = seat?.hip[1] ?? parts.cabin.hip[1], bones = [c.bone("neck_01"), c.bone("Head")], TRY = 0.2;
  const short = bones.map(() => [0, 0]);
  // (sat down first: what they were doing a moment ago is still in their back)
  for (let i = 0; i < 8; i++) pose(0, 0.1);
  for (const k of [0, 1]) {
    pose(k * TRY, 1 / 60);
    bones.forEach((b, i) => {
      if (!b) return;
      rig.root.worldToLocal(b.getWorldPosition(P));
      const up = Math.max(BACK_AT[0] - 0.1, Math.min(BACK_AT[1] + 0.06, P.y - hip));
      short[i]![k] = back[0]! + ((back[1]! - back[0]!) / (BACK_AT[1] - BACK_AT[0])) * (up - BACK_AT[0]) + 0.095 * c.scale - P.z;
    });
  }
  return Math.min(0.55, Math.max(...short.map(([a, b]) => (a! <= 0 ? 0 : a! - b! > 0.005 ? (TRY * a!) / (a! - b!) : TRY))));
}

export class Ride {
  car: HiredCar | null = null;
  /** from their own eyes, or behind the car */
  inside = true;
  private body: DriverBody | null = null;
  private rig: VehicleRig | null = null;
  private seat: { parts: CabinParts; sample: BoardSample } | null = null;
  private readonly driving: Driving = { wheel: 0, hands: new Lap(), throttle: 0, brake: 0, look: 0, free: true };
  private readonly eyes: SeatCam;
  private readonly chase: ChaseCam;
  private readonly feel = new CamFeel();

  constructor(private readonly o: RideWorld) { this.eyes = new SeatCam(o.camera); this.chase = new ChaseCam(o.camera); }

  get on(): boolean { return this.car !== null; }
  /** the eyes are in the cabin: the rain's kept off, and the car's windows are clear */
  get inCabin(): boolean { return this.car !== null && this.inside && this.rig !== null; }

  board(car: HiredCar): void {
    const { player, physics } = this.o;
    for (const part of player.rag.ragdoll.parts) { physics.setLayer(part.body, LAYER_GHOST); physics.bodies.DeactivateBody(part.body.GetID()); }
    player.move.vx = player.move.vz = 0;
    this.body = new DriverBody(player.character);
    this.body.calibrate();
    this.car = car;
    this.inside = true;
    this.feel.still();
    this.eyes.leave();
    this.chase.snap(car.yaw);
  }

  /** Looking about, radians this frame. */
  look(dx: number, dy: number, zoom: number): void { if (this.inside) this.eyes.turn(dx, dy); else this.chase.turn(dx, dy, zoom); }
  toggle(): void { this.inside = !this.inside; this.rig?.within(this.inside); if (!this.inside && this.car) this.chase.snap(this.car.yaw); }

  private letGoOfRig(): void { this.rig?.within(false); this.rig = null; this.seat = null; }

  /** Out at the kerb (`land`), or just the body back (put somewhere else). */
  leave(land: boolean): void {
    const c = this.car;
    if (!c) return;
    const { player, physics, follow } = this.o;
    this.letGoOfRig();
    this.car = null;
    this.body = null;
    this.eyes.leave();
    this.onPhone = 0;
    player.character.headless(false);
    player.character.root.visible = true;
    for (const part of player.rag.ragdoll.parts) physics.setLayer(part.body, LAYER_FOLLOW);
    if (!land) return;
    const at = this.beside(c);
    player.respawn(at, c.yaw);
    player.character.root.position.copy(at);
    follow.snapBehind(at, c.yaw, player.params.height / 100);
  }

  /** on the pavement's side of it, wherever there's room */
  private beside(c: HiredCar): THREE.Vector3 {
    const { o } = this, lx = Math.cos(c.yaw), lz = -Math.sin(c.yaw), fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    let best: [number, number] = [c.x - lx * 1.9, c.z - lz * 1.9], room = -1;
    for (const [side, ahead] of [[-1.9, -0.6], [-2.6, -0.6], [-1.9, -3.2], [-1.9, 2.6], [0, -4.2], [1.9, -0.6]] as const) {
      const x = c.x + lx * side + fx * ahead, z = c.z + lz * side + fz * ahead, g = o.gap(x, z);
      if (g > 0.45) { best = [x, z]; break; }
      if (g > room) { room = g; best = [x, z]; }
    }
    return new THREE.Vector3(best[0], o.floorAt(best[0], best[1], c.y + 1.2) + 0.05, best[1]);
  }

  /** Each frame, once the traffic's cars are drawn where they are: the body in its seat. */
  pose(dt: number): void {
    const c = this.car;
    if (!c) return;
    c.read();
    if (c.gone) return;
    const { player } = this.o, got = this.o.rigOf(c.uid);
    if (got?.rig !== this.rig) {
      this.letGoOfRig();
      if (got) {
        const parts = backSeat(got.parts);
        this.rig = got.rig;
        const sample = seatedScript(parts.cabin, personOf(player.character)).sample(1, newSample()), { rig } = got;
        this.seat = { parts, sample };
        sample.tilt.set(0, sitUp(got.parts, player.character, rig, (lean, step) => { sample.tilt.set(0, lean); this.body!.pose(step, rig, parts, sample, this.driving); player.character.root.updateMatrixWorld(true); }));
      }
    }
    player.move.heading = c.yaw;
    player.move.vx = player.move.vz = 0;
    const ch = player.character;
    if (!this.rig || !this.seat) { ch.root.position.set(c.x, c.y + 0.3, c.z); ch.root.visible = false; return; }
    this.rig.within(this.inside);
    this.driving.look = this.inside ? 0 : Math.max(-0.5, Math.min(0.5, this.eyes.look.yaw));
    this.body!.pose(dt, this.rig, this.seat.parts, this.seat.sample, this.driving);
    ch.root.visible = true;
    ch.root.updateMatrixWorld(true);
  }

  /** The picture from the back seat, or from behind the car; over to the phone while it's out. */
  view(dt: number, phone: PhoneShot | null = null): void {
    const c = this.car, { o } = this;
    if (!c || c.gone) return;
    const m = this.rig?.root, at = m ? P.copy(m.position) : P.set(c.x, c.y, c.z), q = m ? Q.copy(m.quaternion) : Q.setFromAxisAngle(UP, c.yaw), head = o.player.character.bone("Head");
    this.feel.update(dt, c.speed, c.yaw, 0, o.shake());
    const inside = this.inCabin && !!head;
    o.player.character.headless(inside);
    if (inside) {
      head.getWorldPosition(V).add(U.set(0, 0.07 * o.player.character.scale, 0).applyQuaternion(q));
      this.eyes.update(dt, at, q, V, c.speed, this.feel);
    } else this.chase.update(dt, at, c.yaw, c.speed, 5.6, 1.5, o.cast, (x, z, y) => o.floorAt(x, z, y));
    // (from outside it's simply there and back: the way in would be through the car and their head)
    this.onPhone = inside ? Math.max(0, Math.min(1, this.onPhone + (phone ? dt : -dt) / 0.45)) : phone ? 1 : 0;
    // (kept from the car, not from the street: it drives on while they look up again)
    const s = this.shot;
    if (phone) { const back = Q2.copy(q).invert(); s.pos.copy(phone.pos).sub(at).applyQuaternion(back); s.look.copy(phone.look).sub(at).applyQuaternion(back); s.fov = phone.fov; }
    if (this.onPhone > 0) {
      const cam = o.camera, k = THREE.MathUtils.smoothstep(this.onPhone, 0, 1), pos = U.copy(s.pos).applyQuaternion(q).add(at), look = V.copy(s.look).applyQuaternion(q).add(at), { fov } = s;
      o.player.character.headless(true);
      Q2.copy(cam.quaternion);
      cam.position.lerp(pos, k);
      cam.lookAt(look);
      cam.quaternion.slerpQuaternions(Q2, V4.copy(cam.quaternion), k);
      cam.fov += (fov - cam.fov) * k;
      cam.updateProjectionMatrix();
    }
    o.camera.updateMatrixWorld();
  }
  /** how far over to the phone the picture is, and where that was last seen from (in the car's own terms) */
  private onPhone = 0;
  private readonly shot = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 60 };
}
const U = new THREE.Vector3(), V4 = new THREE.Quaternion(), Q2 = new THREE.Quaternion();
