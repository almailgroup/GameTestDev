import * as THREE from "three";
import { newSample, seatedScript, type BoardScript, type BoardSample, type Cabin } from "../../engine/animation/Boarding";
import type { Character } from "../../engine/character/Character";
import type { VehicleRig } from "../../world/traffic/vehicleRig";
import { DriverBody, personOf, type CabinParts, type Driving } from "../drive/DriverBody";
import { FLOOR, SEAT } from "./FlightDeck";

/**
 * The player in the captain's seat, seen from their own eyes: the same seated body a car's driver has
 * (drive/DriverBody.ts), its hands on the yoke's horns, the right one over on the throttles when they're worked. It's
 * drawn with the flight deck round it, by itself over the world (engine/core/innerView.ts).
 */
const X = SEAT.x, HIP: [number, number, number] = [X, SEAT.top + 0.095, SEAT.z + 0.05], FEET: [number, number, number] = [X, FLOOR + 0.02, HIP[2] + 0.86];
/** where the hands take the horns (the yoke's own frame): how far up them, and how far out from the middle */
const GRIP = { up: 0.03, out: 0.181 };
const V = new THREE.Vector3(), M = new THREE.Matrix4(), clamp = THREE.MathUtils.clamp;

export class Captain {
  private body: DriverBody | null = null;
  private script: BoardScript | null = null; private readonly sample: BoardSample = newSample();
  private readonly root = new THREE.Group();
  private readonly cabin: Cabin = { style: "door", side: X + 0.6, hip: HIP, feet: FEET, sill: FLOOR, top: Infinity, roof: Infinity };
  private readonly parts: CabinParts = { cabin: this.cabin, handleOut: null, gripIn: null };
  private readonly drive: Driving = { wheel: 0, throttle: 0, brake: 0, look: 0, nod: 0.12, shift: 0 };
  private readonly rig: VehicleRig;
  private readonly hooked = new Map<THREE.Object3D, { before: THREE.Object3D["onBeforeRender"]; after: THREE.Object3D["onAfterRender"]; culled: boolean }>();
  private reach = 0; private sat = 0; private up = 0; private fwd = 0;

  /** the yoke as a car's wheel is told to the hands: its axle z, toward the pilot, x to their left; the horns, all there is of its rim, felt for on the shape that's drawn */
  private readonly pivot = new THREE.Group();
  private readonly steering: VehicleRig["steering"];
  private readonly lever = new THREE.Vector3();

  constructor(private readonly wheel: THREE.Mesh) {
    const { pivot, root } = this, spin = new THREE.Group(), felt = new THREE.Mesh(wheel.geometry), axis = new THREE.Vector3();
    felt.quaternion.copy(OVER); felt.position.y = GRIP.up; spin.add(felt); pivot.add(spin); root.add(pivot);
    const steering = this.steering = {
      pivot, set: () => {}, lockAngle: 1.05, center: pivot.position, radius: GRIP.out, axis,
      grips: (a: number, out: { left: THREE.Vector3; right: THREE.Vector3 }) => { for (const [side, s] of [["left", 1], ["right", -1]] as const) out[side].set(s * GRIP.out * Math.cos(a), s * GRIP.out * Math.sin(a), 0).applyQuaternion(pivot.quaternion).add(pivot.position); },
    };
    const rig: Pick<VehicleRig, "root" | "wheels" | "tyres" | "door" | "handle" | "lever" | "steering" | "seat"> = { root, wheels: [], tyres: [], door: null, handle: null, lever: this.lever, steering, seat: { hip: new THREE.Vector3(...HIP), feet: new THREE.Vector3(...FEET) } };
    // (the rest of what a car has, its lamps and plates, no pose asks for)
    this.rig = rig as VehicleRig;
  }

  /** Each frame it's in sight. `deck`: the flight deck's own group, already placed; `knob`: the throttles' heads (the deck's frame); `working`: the hand's on them. */
  update(dt: number, c: Character, deck: THREE.Object3D, knob: THREE.Vector3, working: boolean, ease: number): void {
    if (this.body?.c !== c) { this.body = new DriverBody(c); this.script = seatedScript(this.cabin, personOf(c)); this.up = this.fwd = 0; this.body.calibrate(); }
    this.root.position.copy(deck.position); this.root.quaternion.copy(deck.quaternion); this.root.updateMatrixWorld(true); this.wheel.updateWorldMatrix(true, false);
    M.copy(this.root.matrixWorld).invert().multiply(this.wheel.matrixWorld).decompose(this.pivot.position, this.pivot.quaternion, V);
    this.pivot.position.add(V.set(0, GRIP.up, 0).applyQuaternion(this.pivot.quaternion)); this.pivot.quaternion.multiply(OVER); this.steering.axis.set(0, 0, 1).applyQuaternion(this.pivot.quaternion); this.pivot.updateMatrixWorld(true);
    this.reach += clamp((working ? 1 : 0) - this.reach, -dt / 0.5, dt / 0.5); const k = this.reach; this.drive.shift = k * k * (3 - 2 * k);
    this.lever.copy(knob); this.lever.y += 0.0165;
    const s = this.script!.sample(1, this.sample); s.hip.y += this.up; s.hip.z += this.fwd; s.tilt.set(0, UPRIGHT); s.twist = 0; this.drive.look = 0;
    this.body.pose(dt, this.rig, this.parts, s, this.drive); c.root.visible = true;
    // (the seat's wound up or down, back or on, till the eyes are where the windows were made for; not while they stretch for something)
    const head = c.bone("Head"), easy = this.reach < 0.01 && Math.abs(this.wheel.rotation.z) < 0.2; if (head && ((this.sat += dt) < 1.2 || easy)) { head.getWorldPosition(V).applyMatrix4(M.copy(this.root.matrixWorld).invert()); const e = 1 - Math.exp(-ease * 4); this.up = clamp(this.up + (-0.085 - V.y) * e, -0.14, 0.14); this.fwd = clamp(this.fwd + (-0.115 - V.z) * e, -0.16, 0.16); }
    c.root.traverse(o => { if ((o as THREE.Mesh).isMesh && !this.hooked.has(o)) this.hook(o as THREE.Mesh); });
  }

  private hook(m: THREE.Mesh): void {
    const was = { before: m.onBeforeRender, after: m.onAfterRender, culled: m.frustumCulled }; this.hooked.set(m, was); m.frustumCulled = false; if (!(m as THREE.SkinnedMesh).isSkinnedMesh) return;
    m.onBeforeRender = (r, s, cam, g, mat, group) => { was.before.call(m, r, s, cam, g, mat, group); this.close(m as THREE.SkinnedMesh, r.info.render.frame); };
    m.onAfterRender = (r, s, cam, g, mat, group) => { (m as THREE.SkinnedMesh).bindMatrixInverse.copy(BIND); was.after.call(m, r, s, cam, g, mat, group); };
  }
  /**
   * The bones told from the flight deck and not from the middle of the map: the graphics card counts in single precision, which
   * sixty kilometres out goes by 4 mm at a time, and hands half a metre from the eye shook by as much.
   */
  private close(m: THREE.SkinnedMesh, frame: number): void {
    BIND.copy(m.bindMatrixInverse); if (m.bindMode !== THREE.AttachedBindMode) return;
    const sk = m.skeleton, from = this.root.matrixWorld;
    if (this.told !== sk || this.toldAt !== frame) {
      this.told = sk; this.toldAt = frame; M.copy(from).invert();
      for (let i = 0; i < sk.bones.length; i++) BONE.multiplyMatrices(M, sk.bones[i]!.matrixWorld).multiply(sk.boneInverses[i]!).toArray(sk.boneMatrices!, i * 16);
      if (sk.boneTexture) sk.boneTexture.needsUpdate = true;
    }
    m.bindMatrixInverse.copy(m.matrixWorld).invert().multiply(from);
  }
  private told: THREE.Skeleton | null = null; private toldAt = -1;
  /** Out of the seat (or seen from outside): the body as it was. */
  leave(): void { for (const [m, w] of this.hooked) { m.onBeforeRender = w.before; m.onAfterRender = w.after; m.frustumCulled = w.culled; } this.hooked.clear(); this.reach = this.sat = 0; }
}
/** (from the yoke's own way round to a car's wheel's: the axle toward the pilot, their left still x) */
const OVER = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
/** (a car's seat leans back further than a captain's) */
const UPRIGHT = 0.28;
const BIND = new THREE.Matrix4(), BONE = new THREE.Matrix4();
