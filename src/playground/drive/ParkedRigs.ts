import * as THREE from "three";
import { isDriveable } from "../../engine/vehicle/specs";
import type { CarSpot } from "../../world/env/carSpots";
import { CarShadows } from "../../world/traffic/carShadows";
import { parkedWear, restSpin, type ParkedCars } from "../../world/traffic/ParkedCars";
import { roomFor } from "../../world/traffic/rigRoom";
import { standRig } from "../../world/traffic/stance";
import { buildRig, type VehicleRig } from "../../world/traffic/vehicleRig";
import { carLods, kindOrNull, type CarLods } from "../../world/traffic/vehicles";
import { cabinOf, type CabinParts } from "./DriverBody";

/**
 * The parked cars close by as the cars the player drives are: the nearest few drawn as rigs
 * (world/traffic/vehicleRig.ts: the model in full, its glass see-through, its cabin inside) in place
 * of the parked-car layer's plainer shapes, as the traffic close by is (TrafficCabs.ts). So a car is
 * all there before anyone gets to it; and got into, it's that very one that's driven off (`give`).
 *
 * Its model's file is asked for as the car comes near, and it's drawn plain until that's in. Going
 * fast past a street of them, none are: each model's file would be here only after its car had gone.
 */

/** how many at most, and how near the player they're made and let go, m: a desktop's, a phone's (`least`: on one that's short of time) */
export const PARKED_RIGS = {
  desktop: { max: 12, near: 36, out: 45, least: { max: 5, near: 22 } },
  phone: { max: 4, near: 13, out: 18, least: { max: 3, near: 11 } },
};
/** none is made going faster than this, m/s */
const PASSING = 9;

interface Stood { rig: VehicleRig; parts: CabinParts; lods: CarLods | null; lifts: number[] }

const M = new THREE.Matrix4(), S = new THREE.Vector3();
const DARK = { head: 0, brake: 0, reverse: 0, drl: 0, beams: false };

export class ParkedRigs {
  private readonly stood = new Map<CarSpot, Stood>();
  private readonly about: CarSpot[] = [];
  /** the models that can't be made as rigs just now, and when to try them again */
  private readonly failed = new Map<string, number>();
  private readonly limits: { max: number; near: number; out: number };
  /** how much time there is for them (RigRoom.share; 1: for the most) */
  room = 1;
  private readonly was = new THREE.Vector3(NaN, 0, 0);
  private speed = 0;
  private clock = 0;

  constructor(private readonly scene: THREE.Scene, private readonly cars: ParkedCars, private readonly phone = false) {
    const { max, near, out } = phone ? PARKED_RIGS.phone : PARKED_RIGS.desktop;
    this.limits = { max, near, out };
    CarShadows.in(scene).sources.add(this.cast);
  }

  /** how many are drawn in full now */
  get count(): number { return this.stood.size; }

  /** (the sun shines in through their windows) */
  private readonly cast = (to: CarShadows): void => {
    for (const s of this.stood.values()) if (s.lods) to.rig(s.lods, s.rig, "see-through");
  };

  /** Once a frame, before the parked-car layer draws the rest. `by`: who may get into one (the player; else whoever's looking). */
  update(dt: number, camera: THREE.Camera, by: THREE.Vector3 = camera.position): void {
    const eye = camera.position, L = this.limits, most = this.phone ? PARKED_RIGS.phone : PARKED_RIGS.desktop;
    L.max = Math.round(roomFor(most.least.max, most.max, this.room));
    L.near = roomFor(most.least.near, most.near, this.room);
    L.out = L.near + most.out - most.near;
    this.clock += dt;
    if (dt > 0 && !Number.isNaN(this.was.x)) this.speed += (Math.min(60, this.was.distanceTo(by) / dt) - this.speed) * Math.min(1, dt * 4);
    this.was.copy(by);
    const d = (s: CarSpot) => Math.hypot(s.x - by.x, s.y - by.y, s.z - by.z), had = (s: CarSpot) => this.stood.has(s);
    this.about.length = 0;
    // (one its builder painted, or up on blocks, stays as it is: it's not one to get into)
    const near = this.cars.near(by.x, by.z, L.out, this.about).filter(s => !s.bare && !s.paint && isDriveable(s.kind) && d(s) < (had(s) ? L.out : L.near));
    // (one already made counts a little nearer than it is: two as near don't swap back and forth)
    const score = (s: CarSpot) => d(s) - (had(s) ? 3 : 0);
    const want = new Set(near.sort((a, b) => score(a) - score(b)).slice(0, L.max));
    for (const s of [...this.stood.keys()]) if (!want.has(s)) this.drop(s);
    // (at most one made a frame)
    if (this.speed < PASSING) for (const s of want) if (!had(s) && this.make(s)) break;
    for (const [s, r] of this.stood) this.place(s, r, eye);
  }

  private make(s: CarSpot): boolean {
    const kind = kindOrNull(s.kind), key = `${s.kind}/${s.variant}`;
    if (!kind?.model.door || (this.failed.get(key) ?? -1) > this.clock) return false;
    let rig: VehicleRig;
    // (its file's on its way: again in a moment)
    try { rig = buildRig(kind, s.variant); } catch { this.failed.set(key, this.clock + 0.25); return false; }
    rig.root.name = `parked ${s.kind}`;
    rig.door?.open(0);
    rig.plate = this.cars.number(s);
    rig.wear = parkedWear(s);
    rig.steering.set((s.steer ?? 0) / 0.6 * rig.steering.lockAngle);
    this.scene.add(rig.root);
    rig.lights.set(DARK, 10);
    this.stood.set(s, { rig, parts: cabinOf(rig, kind.category), lods: carLods(kind, s.variant), lifts: [0, 0, 0, 0] });
    this.cars.full.add(s);
    return true;
  }

  private place(s: CarSpot, r: Stood, eye: THREE.Vector3): void {
    const { rig, lifts } = r, root = rig.root;
    // (as the layer has it standing: tipped to the ground, each wheel down on it)
    const st = this.cars.standing(s, M.elements);
    M.decompose(root.position, root.quaternion, S);
    root.visible = this.cars.showing(s);
    rig.detail(eye);
    root.updateMatrixWorld(true);
    const at = r.lods?.wheels ?? [], spin = restSpin(s);
    rig.wheels.forEach((w, i) => {
      w.rotation.x = spin;
      w.rotation.y = i < 2 ? s.steer ?? 0 : 0;
      let best = -1, far = Infinity;
      at.forEach((o, k) => { const e = Math.hypot(o.x - w.position.x, o.z - w.position.z); if (e < far) { far = e; best = k; } });
      lifts[i] = st?.wheels[best] ?? 0;
    });
    standRig(rig, 0, null, undefined, 0, 0, lifts);
  }

  private drop(s: CarSpot): void {
    const r = this.stood.get(s)!;
    this.forget(s);
    r.rig.dispose();
  }

  private forget(s: CarSpot): void {
    this.stood.delete(s);
    this.cars.full.delete(s);
  }

  /** One handed over, to be driven: from now on it's somebody else's (null: it isn't drawn in full). */
  give(s: CarSpot): { rig: VehicleRig; parts: CabinParts } | null {
    const r = this.stood.get(s);
    if (!r) return null;
    this.forget(s);
    return { rig: r.rig, parts: r.parts };
  }

  dispose(): void {
    CarShadows.in(this.scene).sources.delete(this.cast);
    for (const s of [...this.stood.keys()]) this.drop(s);
  }
}
