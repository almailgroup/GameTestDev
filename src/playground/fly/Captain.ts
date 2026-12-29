import * as THREE from "three";
import { newSample, seatedScript, type BoardScript, type BoardSample, type Cabin } from "../../engine/animation/Boarding";
import type { Character } from "../../engine/character/Character";
import type { VehicleRig } from "../../world/traffic/vehicleRig";
import { DriverBody, personOf, type CabinParts, type Driving } from "../drive/DriverBody";
import { FOG } from "../../world/env/fog3d";
import { FLOOR, NEAR_SLOPE, SEAT, SLIVER } from "./FlightDeck";

/**
 * The player in the captain's seat, seen from their own eyes: the same seated body a car's driver has
 * (drive/DriverBody.ts), its hands on the yoke's horns, the right one over on the throttles when they're worked. It's
 * drawn into the same first sliver of the picture's depth as the flight deck round it.
 */
const X = SEAT.x, HIP: [number, number, number] = [X, SEAT.top + 0.095, SEAT.z - 0.09], FEET: [number, number, number] = [X, FLOOR + 0.02, HIP[2] + 0.66];
const GRIP = [new THREE.Vector3(0.181, 0.03, -0.008), new THREE.Vector3(-0.181, 0.03, -0.008)] as const;
const V = new THREE.Vector3(), M = new THREE.Matrix4(), clamp = THREE.MathUtils.clamp;

export class Captain {
  private body: DriverBody | null = null;
  private script: BoardScript | null = null; private readonly sample: BoardSample = newSample();
  private readonly root = new THREE.Group();
  private readonly cabin: Cabin = { style: "door", side: X + 0.6, hip: HIP, feet: FEET, sill: FLOOR, top: Infinity, roof: Infinity };
  /** (where the right hand finds the levers is worked out by the pose from the hips: so hips told that put it on the throttles) */
  private readonly parts: CabinParts = { cabin: { ...this.cabin, hip: [...HIP] }, handleOut: null, gripIn: null };
  private readonly drive: Driving = { wheel: 0, throttle: 0, brake: 0, look: 0, nod: 0.12, shift: 0 };
  private readonly rig: VehicleRig;
  private readonly hooked = new Map<THREE.Object3D, { before: THREE.Object3D["onBeforeRender"]; after: THREE.Object3D["onAfterRender"]; shadow: boolean; culled: boolean }>();
  private reach = 0; private up = 0; private fwd = 0;

  constructor(private readonly wheel: THREE.Object3D) {
    const center = new THREE.Vector3(), axis = new THREE.Vector3(0, 0, -1), root = this.root;
    const local = (p: THREE.Vector3, to: THREE.Vector3) => to.copy(p).applyMatrix4(wheel.matrixWorld).applyMatrix4(M.copy(root.matrixWorld).invert());
    const steering = { pivot: wheel, set: () => {}, lockAngle: 1.05, get center() { return local(V.set(0, 0, 0), center); }, radius: 0.18, axis, grips: (_a: number, out: { left: THREE.Vector3; right: THREE.Vector3 }) => { local(GRIP[0], out.left); local(GRIP[1], out.right); } };
    this.rig = { root, wheels: [], tyres: [], door: null, handle: null, steering, seat: { hip: new THREE.Vector3(...HIP), feet: new THREE.Vector3(...FEET) } } as unknown as VehicleRig;
  }

  /** Each frame it's in sight. `deck`: the flight deck's own group, already placed; `knob`: the throttles' heads (the deck's frame); `working`: the hand's on them. */
  update(dt: number, c: Character, deck: THREE.Object3D, knob: THREE.Vector3, working: boolean, ease: number): void {
    if (this.body?.c !== c) { this.body = new DriverBody(c); this.script = seatedScript(this.cabin, personOf(c)); this.up = this.fwd = 0; this.body.calibrate(); }
    this.root.position.copy(deck.position); this.root.quaternion.copy(deck.quaternion); this.root.updateMatrixWorld(true); this.wheel.updateWorldMatrix(true, false);
    this.reach += clamp((working ? 1 : 0) - this.reach, -dt / 0.5, dt / 0.5); const k = this.reach; this.drive.shift = k * k * (3 - 2 * k);
    const h = this.parts.cabin.hip; h[0] = knob.x + 0.36; h[1] = knob.y - 0.132; h[2] = knob.z - 0.318;
    const s = this.script!.sample(1, this.sample); s.hip.y += this.up; s.hip.z += this.fwd; s.tilt.set(0, 0); s.twist = 0; this.drive.look = 0;
    this.body.pose(dt, this.rig, this.parts, s, this.drive); c.root.visible = true;
    // (the seat's wound up or down, back or on, till the eyes are where the windows were made for)
    const head = c.bone("Head"); if (head) { head.getWorldPosition(V).applyMatrix4(M.copy(this.root.matrixWorld).invert()); const e = 1 - Math.exp(-ease * 4); this.up = clamp(this.up + (-0.085 - V.y) * e, -0.14, 0.14); this.fwd = clamp(this.fwd + (-0.115 - V.z) * e, -0.12, 0.12); }
    c.root.traverse(o => { if ((o as THREE.Mesh).isMesh && !this.hooked.has(o)) this.hook(o as THREE.Mesh); });
  }

  /** Drawn as if everything were so many times bigger and as many times further: the same picture, and past the camera's near end; its depth then in the deck's sliver. */
  private hook(m: THREE.Mesh): void {
    const was = { before: m.onBeforeRender, after: m.onAfterRender, shadow: m.castShadow, culled: m.frustumCulled }; this.hooked.set(m, was); m.castShadow = false; m.frustumCulled = false;
    m.onBeforeRender = (r, s, cam, g, mat, group) => {
      was.before.call(m, r, s, cam, g, mat, group); const k = (cam as THREE.PerspectiveCamera).near / NEAR_SLOPE; INV.copy(cam.matrixWorldInverse); cam.matrixWorldInverse.premultiply(BIG.makeScale(k, k, k)); r.getContext().depthRange(0.00446 * SLIVER, 1.00446 * SLIVER);
      // (no haze between the eye and its own hands, however far off they're drawn; and indoors only some of the day's light)
      HAZE.set(FOG.fogHeight.value.y, FOG.fogEdge.value.z, FOG.fogEdge.value.w); FOG.fogHeight.value.y = 0; FOG.fogEdge.value.z = 1e9; FOG.fogEdge.value.w = 2e9;
      const c = (mat as THREE.MeshStandardMaterial).color; if (c) { OWN.copy(c); c.multiplyScalar(INDOORS); }
    };
    m.onAfterRender = (r, s, cam, g, mat, group) => {
      FOG.fogHeight.value.y = HAZE.x; FOG.fogEdge.value.z = HAZE.y; FOG.fogEdge.value.w = HAZE.z; (mat as THREE.MeshStandardMaterial).color?.copy(OWN);
      cam.matrixWorldInverse.copy(INV); r.getContext().depthRange(0, 1); was.after.call(m, r, s, cam, g, mat, group); };
  }
  /** Out of the seat (or seen from outside): the body as it was. */
  leave(): void { for (const [m, w] of this.hooked) { m.onBeforeRender = w.before; m.onAfterRender = w.after; m.castShadow = w.shadow; m.frustumCulled = w.culled; } this.hooked.clear(); this.reach = 0; }
}
const INDOORS = 0.5, HAZE = new THREE.Vector3(), OWN = new THREE.Color();
const INV = new THREE.Matrix4(), BIG = new THREE.Matrix4();
