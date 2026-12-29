import * as THREE from "three";
import { Handover, Picture, type View } from "../../engine/core/Handover";
import { hum } from "../drive/camFeel";

/**
 * The cameras on a boat: behind it, from the helm (the eyes of whoever's steering), and from over the bow. The sea's under all of them, so
 * none takes the whole of its movement: the one behind rides the swell late and level, and the two aboard hold the horizon steadier than the
 * deck, as a person does. The right stick looks round in every one, and under way the view comes back by itself.
 */
export const BOAT_VIEWS = ["chase", "helm", "bow"] as const;
export type BoatView = (typeof BOAT_VIEWS)[number];
export const BOAT_VIEW_NAMES: Record<BoatView, string> = { chase: "Behind the boat", helm: "At the helm", bow: "Over the bow" };
export interface CamPlace { /** how far behind, how far over the boat's middle it looks, how far down */ back: number; over: number; down: number; /** the bow's camera, the boat's frame */ bow: readonly [number, number, number] }
export interface Ride {
  /** the boat as it's drawn, its heading, its way (m/s), the way it turns (rad/s, + left), m/s² along */
  at: THREE.Vector3; rot: THREE.Quaternion; yaw: number; speed: number; turning: number; push: number;
  /** the middle of the skipper's head, in the world */
  head: THREE.Vector3;
  /** getting on or off: what's looked at then (their chest), and 0 … 1 how far it's gone over to the boat; null: at the helm */
  person: { at: THREE.Vector3; k: number } | null;
}
const IDLE = 1.8, clamp = THREE.MathUtils.clamp, wrap = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2)), smooth = (u: number): number => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };

export class BoatCams {
  view: BoatView = "chase";
  /** the settings': how much it shakes 0 … 1; the field of view (55 is the game's); wider with speed */
  shake = 1; setting = 55; widen = true;
  readonly pos = new THREE.Vector3(); readonly quat = new THREE.Quaternion(); fov = 55;
  private lookYaw = 0; private lookPitch = 0; private idle = 9; private zoom = 1;
  private yaw = 0; private yawV = 0; private y = 0; private yV = 0; private near = 1; private lean = 0; private pull = 0; private jolt = 0; private joltV = 0; private clock = 0;
  private readonly head = new THREE.Vector3(); private nod = 0; private roll = 0; private placed = false; private from = 0;
  /** how much higher than it would be it has gone, to see over a pier or a wall (rad), and off a floor under it (m) */
  private lift = 0; private want = 0; private clear = 9; private over0 = 0;
  private readonly look = new THREE.Vector3(); private readonly picture = new Picture(); private readonly over = new Handover();
  /** solid things between it and the boat: how far along the ray, or null; the lowest it may be there */
  constructor(private readonly o: { cast(from: THREE.Vector3, dir: THREE.Vector3, far: number): number | null; floor(x: number, z: number): number }) {}

  get inside(): boolean { return this.view === "helm" && this.placed; }
  next(): BoatView { this.set(BOAT_VIEWS[(BOAT_VIEWS.indexOf(this.view) + 1) % BOAT_VIEWS.length]!); return this.view; }
  /** (another view's a cut, as it is in the cars) */
  set(v: BoatView): void { if (v === this.view) return; this.view = v; this.lookYaw = this.lookPitch = 0; this.over.clear(); this.picture.cut(); this.head.set(0, 0, 0); this.fresh = true; }
  private fresh = true;
  /** On from what the walking camera shows. */
  begin(v: View, r: Ride): void { this.place(r); this.from = wrap(v.yaw); this.yaw = this.from; this.over.start(v, 0.9); }
  place(r: Ride): void { this.yaw = r.yaw; this.yawV = 0; this.y = r.at.y; this.yV = 0; this.near = 1; this.lift = this.want = this.over0 = 0; this.lean = this.pull = this.jolt = this.joltV = this.nod = this.roll = 0; this.lookYaw = this.lookPitch = 0; this.idle = 9; this.zoom = 1; this.placed = true; this.fresh = true; this.over.clear(); this.picture.cut(); }
  /** (a button's worth: near, further, furthest and round again) */
  zoomNext(): void { this.zoomTo = this.zoomTo < 0.9 ? 1 : this.zoomTo < 1.2 ? 1.4 : 0.75; this.zooming = true; }
  private zoomTo = 1; private zooming = false;
  /** the way it's seen comes back behind by itself from here */
  idleNow(): void { this.idle = 9; }
  leave(): void { this.placed = false; }
  /** it came down hard, or bumped something, at `v` m/s */
  hit(v: number): void { this.joltV -= Math.min(1.1, v * 0.16); }

  turn(x: number, y: number, zoom: number): void {
    if (x || y) this.idle = 0; const aboard = this.view !== "chase"; this.lookYaw += x * (aboard ? 0.8 : 1); this.lookPitch += y * (aboard ? 0.8 : 1);
    if (this.view === "helm") { this.lookYaw = clamp(this.lookYaw, -2.5, 2.5); this.lookPitch = clamp(this.lookPitch, -0.7, 0.9); } else if (this.view === "bow") { this.lookYaw = clamp(this.lookYaw, -2.9, 2.9); this.lookPitch = clamp(this.lookPitch, -0.5, 0.7); } else { this.lookYaw = wrap(this.lookYaw); this.lookPitch = clamp(this.lookPitch, -0.3, 1.1); }
    if (zoom) { this.zoom = this.zoomTo = clamp(this.zoom * (1 + zoom * 0.08), 0.6, 1.7); this.zooming = false; }
  }

  /** Each frame, `dt` real seconds on. Leaves `pos`, `quat`, `fov`. */
  update(dt: number, r: Ride, p: CamPlace): void {
    if (!this.placed) this.place(r); this.clock += dt; this.idle += dt; const fast = Math.abs(r.speed), e = (s: number) => 1 - Math.exp(-dt / s);
    if (this.zooming) { this.zoom += (this.zoomTo - this.zoom) * e(0.22); if (Math.abs(this.zoomTo - this.zoom) < 0.004) this.zooming = false; }
    if (this.idle > IDLE && fast > 2.5 && !r.person) { const k = e(0.55 / Math.min(1, (this.idle - IDLE) / 0.7 + 0.01)); this.lookYaw -= this.lookYaw * k; this.lookPitch -= this.lookPitch * k; }
    for (let left = Math.min(dt, 0.25); left > 1e-5;) {
      const h = Math.min(left, 0.02), w = 2.5 + fast * 0.03; left -= h; const m = r.person ? smooth(r.person.k) : 1; this.yawV += (w * w * m * wrap(r.yaw - this.yaw) - 2 * w * this.yawV) * h; this.yaw = wrap(this.yaw + this.yawV * h);
      this.yV += (3.2 * 3.2 * (r.at.y - this.y) - 2 * 3.2 * this.yV) * h; this.y += this.yV * h; this.joltV += (-190 * this.jolt - 15 * this.joltV) * h; this.jolt += this.joltV * h;
    }
    const v = r.person ? "chase" : this.view, wide = this.widen ? smooth(fast / 26) : 0, set = (this.setting / 55) ** 0.6; this.lean += (clamp(r.speed * r.turning * 0.0045, -0.05, 0.05) - this.lean) * e(0.5); this.pull += (clamp(r.push * 0.12, -0.7, 0.9) - this.pull) * e(0.7);
    // (what of the deck's own tipping the ones aboard take)
    E.setFromQuaternion(r.rot, "YXZ"); this.nod += (E.x - this.nod) * e(0.16); this.roll += (E.z - this.roll) * e(0.16);
    if (v === "chase") {
      const k = r.person ? smooth(r.person.k) : 1, yaw = this.yaw - this.lookYaw, down0 = clamp(THREE.MathUtils.lerp(0.2, p.down, k) + this.lookPitch, -0.35, 1.3), aim = (up: number): THREE.Vector3 => { const down = Math.min(1.35, down0 + up); return D.set(-Math.sin(yaw) * Math.cos(down), Math.sin(down), -Math.cos(yaw) * Math.cos(down)); };
      F.set(r.at.x, this.y + p.over, r.at.z); if (r.person) F.lerpVectors(r.person.at, F, k);
      let reach = THREE.MathUtils.lerp(3.7, (p.back + this.pull + 1.6 * wide) * this.zoom, k);
      // (a pier or a wall in the way: up, to look over it, and down again a while after it's clear; only what there's no seeing over brings it in)
      const sees = (up: number): boolean => this.o.cast(F, aim(up), reach + 0.4) === null; let want = 0; while (want < 0.95 && !sees(want)) want += 0.19;
      if (want >= this.want) { this.want = want; this.clear = 0; } else if ((this.clear += dt) > 1.2) { this.want = want; this.clear = 0; }
      this.lift += (this.want - this.lift) * e(this.want > this.lift ? 0.4 : 1.1);
      const hit = this.o.cast(F, aim(this.lift), reach + 0.4), room = hit === null ? 1 : clamp((hit - 0.4) / reach, 0.3, 1); this.near += (room - this.near) * e(room < this.near ? 0.3 : 0.9); reach *= this.near;
      this.pos.copy(F).addScaledVector(D, reach); const floor = this.o.floor(this.pos.x, this.pos.z) + 0.55; { const need = Math.max(0, floor - this.pos.y); this.over0 += (need - this.over0) * e(need > this.over0 ? 0.16 : 0.6); this.pos.y += this.over0; }
      this.look.copy(F); this.look.y += this.jolt * 0.6 * this.shake; this.fov = THREE.MathUtils.lerp(55, 54 + 8 * wide, k) * set; this.fov = this.over.apply(dt, this.pos, this.look, this.fov, yaw); this.picture.note(dt, this.pos, this.look, this.fov, yaw);
      M.lookAt(this.pos, this.look, UP); this.quat.setFromRotationMatrix(M); const s = 0.0022 * wide * this.shake; this.quat.multiply(Q.setFromAxisAngle(Z, this.lean * k + hum(this.clock * 7, 3) * s)).multiply(Q.setFromAxisAngle(X, hum(this.clock * 8, 1) * s));
      this.fresh = true; return;
    }
    const helm = v === "helm", part = helm ? 0.6 : 0.5; Q.copy(r.rot).invert();
    if (helm) { H.copy(r.head).sub(r.at).applyQuaternion(Q); H.y -= 0.06; if (this.fresh || H.distanceToSquared(this.head) > 0.3) this.head.copy(H); else this.head.lerp(H, e(0.12)); } else this.head.set(...p.bow);
    this.fresh = false; this.pos.copy(this.head); if (helm) { this.pos.x += Math.sin(-this.lookYaw) * 0.07; this.pos.z += Math.cos(this.lookYaw) * 0.07; } this.pos.applyQuaternion(r.rot).add(r.at); this.pos.y += this.jolt * 0.5 * this.shake;
    const s = 0.003 * wide * this.shake; E.set(this.nod * part, r.yaw, this.roll * part, "YXZ"); this.quat.setFromEuler(E).multiply(Q.setFromAxisAngle(UP, Math.PI - this.lookYaw)).multiply(Q.setFromAxisAngle(X, -this.lookPitch - (helm ? 0.1 : 0.16) + this.jolt * 0.12 * this.shake + hum(this.clock * 8, 1) * s)).multiply(Q.setFromAxisAngle(Z, hum(this.clock * 7, 3) * s));
    const least = this.o.floor(this.pos.x, this.pos.z) + 0.3; if (this.pos.y < least) this.pos.y = least; this.fov = (helm ? 68 : 62) * clamp(this.zoom, 0.6, 1.12) * set + 5 * wide;
    F.set(0, 0, -1).applyQuaternion(this.quat); this.look.copy(this.pos).addScaledVector(F, 8); this.picture.note(dt, this.pos, this.look, this.fov, Math.atan2(F.x, F.z));
  }
  /** what it shows, for the walking camera to take over from */
  shown(): View { return this.picture.view(); }
}
const F = new THREE.Vector3(), D = new THREE.Vector3(), H = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ"), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
