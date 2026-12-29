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

/** goes to where it's sent without a start or a stop to be seen (critically damped) */
class Ease {
  v = 0;
  constructor(public x = 0) {}
  set(x: number): void { this.x = x; this.v = 0; }
  to(want: number, w: number, dt: number): void { for (let left = Math.min(dt, 0.25); left > 1e-5;) { const h = Math.min(left, 0.02); left -= h; this.v += (w * w * (want - this.x) - 2 * w * this.v) * h; this.x += this.v * h; } }
}
/** what's tried when something's in the way: how far round, how far up, rad */
const ROUND = [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.25, -1.25, 1.6, -1.6], UPS = [0, 0.15, 0.3, 0.45, 0.6];

export class BoatCams {
  view: BoatView = "chase";
  /** the settings': how much it shakes 0 … 1; the field of view (55 is the game's); wider with speed */
  shake = 1; setting = 55; widen = true;
  readonly pos = new THREE.Vector3(); readonly quat = new THREE.Quaternion(); fov = 55;
  private lookYaw = 0; private lookPitch = 0; private idle = 9; private zoom = 1;
  private yaw = 0; private yawV = 0; private y = 0; private yV = 0; private lean = 0; private pull = 0; private jolt = 0; private joltV = 0; private clock = 0;
  private readonly head = new THREE.Vector3(); private nod = 0; private roll = 0; private placed = false; private from = 0;
  /** how much higher than it would be it has gone, to see over a pier or a wall (rad), and off a floor under it (m) */
  private readonly lift = new Ease(); private readonly round = new Ease(); private readonly near = new Ease(1); private readonly raise = new Ease(); private wantUp = 0; private wantRound = 0; private clear = 9; private asked = 9; private shut = false;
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
  place(r: Ride): void { this.yaw = r.yaw; this.yawV = 0; this.y = r.at.y; this.yV = 0; this.near.set(1); this.lift.set(0); this.round.set(0); this.raise.set(0); this.wantUp = this.wantRound = 0; this.lean = this.pull = this.jolt = this.joltV = this.nod = this.roll = 0; this.lookYaw = this.lookPitch = 0; this.idle = 9; this.zoom = 1; this.placed = true; this.fresh = true; this.over.clear(); this.picture.cut(); }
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
      const k = r.person ? smooth(r.person.k) : 1, yaw = this.yaw - this.lookYaw, down0 = clamp(THREE.MathUtils.lerp(0.2, p.down, k) + this.lookPitch, -0.35, 1.3), aim = (up: number, round: number): THREE.Vector3 => { const down = Math.min(1.35, down0 + up), y = yaw + round; return D.set(-Math.sin(y) * Math.cos(down), Math.sin(down), -Math.cos(y) * Math.cos(down)); };
      F.set(r.at.x, this.y + p.over, r.at.z); if (r.person) F.lerpVectors(r.person.at, F, k);
      let reach = THREE.MathUtils.lerp(3.7, (p.back + this.pull + 1.6 * wide) * this.zoom, k);
      // (a pier or a wall in the way: up a little or round a little, whichever's least, to where the boat's seen from, and back a while after it's
      // clear; under way only a little of either, the way ahead being what's looked at; what there's no seeing round brings it in)
      // (seen: down to the deck, not only as far as what it looks at)
      const low = Math.max(r.at.y + 0.25, F.y - 0.65), sees = (up: number, round: number): boolean => { S.copy(aim(up, round)).multiplyScalar(reach + 0.4); S.y += F.y - low; const far = S.length(); return this.o.cast(H.set(F.x, low, F.z), S.divideScalar(far), far) === null; }, slow = 1 - smooth((fast - 1.5) / 3);
      if (sees(0, 0)) { if ((this.clear += dt) > 1.1) this.wantUp = this.wantRound = 0; this.shut = false; }
      else {
        this.clear = 0; if ((this.asked += dt) > 0.25 || !sees(this.wantUp, this.wantRound)) {
          this.asked = 0; let best = Infinity; const side = this.wantRound < 0 ? -1 : 1;
          for (const [i, r] of ROUND.entries()) { if (r && (Math.abs(r) > 0.3 && slow < 0.5 || this.idle < IDLE)) break; for (const up of UPS) { if (up > 0.3 && slow < 0.5) break; const cost = Math.abs(r) * 0.42 + up * 1.5 + i * 1e-3 + (this.wantRound && r * side < 0 ? 0.25 : 0); if (cost < best && sees(up, r)) { best = cost; this.wantUp = up; this.wantRound = r; } } }
          this.shut = best === Infinity; if (this.shut) { this.wantUp = slow < 0.5 ? 0.15 : 0.6; this.wantRound = 0; }
        }
      }
      this.lift.to(this.wantUp, 2.6, dt); this.round.to(this.wantRound, 1.9, dt);
      const hit = this.o.cast(F, aim(this.lift.x, this.round.x), reach + 0.4), room = hit === null || !this.shut ? 1 : clamp((hit - 0.4) / reach, 0.35, 1); this.near.to(room, room < this.near.x ? 3 : 1.4, dt); reach *= this.near.x;
      this.pos.copy(F).addScaledVector(D, reach); const floor = this.o.floor(this.pos.x, this.pos.z) + 0.55; { const need = Math.max(0, floor - this.pos.y); this.raise.to(need, need > this.raise.x ? 9 : 2, dt); this.pos.y += this.raise.x; }
      this.look.copy(F); this.look.y += this.jolt * 0.6 * this.shake; this.fov = THREE.MathUtils.lerp(55, 54 + 8 * wide, k) * set; this.fov = this.over.apply(dt, this.pos, this.look, this.fov, yaw + this.round.x); this.picture.note(dt, this.pos, this.look, this.fov, yaw + this.round.x);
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
const F = new THREE.Vector3(), S = new THREE.Vector3(), D = new THREE.Vector3(), H = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ"), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
