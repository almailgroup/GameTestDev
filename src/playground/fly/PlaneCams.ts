import * as THREE from "three";
import type { View } from "../../engine/core/Handover";

/**
 * The cameras on a flown airliner: behind it, well back, so all fifty metres of wing are in the picture and the sky ahead
 * is too; closer behind; from the captain's seat; out of a window over the wing; from the top of its fin; and one it flies
 * past, set down ahead of it again and again. Those outside keep the horizon level and come round after the plane a
 * little late, which is what makes it look as heavy as it is. The right stick looks round in every one, and let go of, the
 * view comes back by itself. A fighter's followed closer and quicker, and right over on its back.
 */
export const PLANE_VIEWS = ["chase", "close", "cockpit", "wing", "tail", "flyby"] as const;
export type PlaneView = (typeof PLANE_VIEWS)[number];
export const VIEW_NAMES: Record<PlaneView, string> = { chase: "Behind the plane", close: "Closer behind", cockpit: "Flight deck", wing: "Over the wing", tail: "From the tail", flyby: "Fly-by" };

type Spot = readonly [number, number, number];
export interface Flown {
  /** the ground point under its main wheels, how it's turned; its heading, its climb and bank (rad); over the ground, m/s */
  at: THREE.Vector3; rot: THREE.Quaternion; yaw: number; path: number; roll: number; speed: number; vel: THREE.Vector3;
  onGround: boolean; /** 0 … 1: how the air (or the ground) shakes it */ rough: number; /** m/s² along */ push: number; /** times its weight */ g: number;
  dt: number;
}

const D = Math.PI / 180;
/** the outside ones, for a plane 55 m long: how far back, how far over its middle it looks, down by how much, the field of view */
const OUT = { chase: { back: 62, over: 7.5, down: 0.17, fov: 50, low: 7 }, close: { back: 41, over: 5.2, down: 0.12, fov: 58, low: 4 } } as const;
/** s the look's left alone before it comes back, and how long that takes about */
const IDLE = 1.6, HOME = 0.55;
const clamp = THREE.MathUtils.clamp;
const wrap = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

export class PlaneCams {
  view: PlaneView = "chase";
  /** how much the camera shakes, 0 … 1 (the settings') */
  shake = 1;
  private lookYaw = 0;
  private lookPitch = 0;
  private idle = 9;
  private zoom = 1;
  /** behind it: where it's come round to, and how fast it's coming; its climb the same; how far back */
  private yaw = 0; private yawV = 0; private tilt = 0; private tiltV = 0; private back = 0;
  private placed = false;
  /** from one outside view to another, eased: the last picture's share */
  private t = 1;
  private readonly was = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 50 };
  /** the fly-by's place, and whether it's got one */
  private readonly stand = new THREE.Vector3();
  private stood = false;
  private side = 1;
  private clock = 0;
  /** where the captain's eyes are, the cabin window over the wing, the camera on the fin, the middle that's looked at (the plane's frame, over the main wheels' ground point); how big it is beside a DC-10 */
  private readonly eyes = new THREE.Vector3(0.28, 6.95, 27.42); private readonly window = new THREE.Vector3(2.3, 7.05, -8.4); private readonly fin = new THREE.Vector3(-0.25, 19.3, -21.2); private readonly middle = new THREE.Vector3(-0.25, 5.4, 2); private big = 1;
  readonly pos = new THREE.Vector3();
  readonly quat = new THREE.Quaternion();
  fov = 50;
  /** the head's own little give, inside */
  private readonly head = new THREE.Vector3();
  private readonly headV = new THREE.Vector3();
  /** a fighter's: the way behind it, and which way is up there */
  private agile = false; private readonly ahead = new THREE.Vector3(0, 0, 1); private readonly over = new THREE.Vector3(0, 1, 0);
  /** m: nothing of the plane is nearer the camera than this (Infinity: not worked out) */
  clear = Infinity;

  get inside(): boolean { return this.view === "cockpit"; }
  /** fixed to the plane itself */
  get aboard(): boolean { return this.view === "cockpit" || this.view === "wing" || this.view === "tail"; }
  /** The plane they're on from now on. */
  fit(p: { eye: Spot; window: Spot; fin: Spot; middle: Spot; big: number; agile?: boolean }): void { this.agile = !!p.agile; this.eyes.set(...p.eye); this.window.set(...p.window); this.fin.set(...p.fin); this.middle.set(...p.middle); this.big = p.big; }
  /** On to the next view. */
  next(): PlaneView { this.set(PLANE_VIEWS[(PLANE_VIEWS.indexOf(this.view) + 1) % PLANE_VIEWS.length]!); return this.view; }
  set(v: PlaneView): void {
    if (v === this.view && this.placed) return;
    const out = (q: PlaneView) => q === "chase" || q === "close";
    // (between the two behind it, over smoothly; to anywhere else it's a cut, as in a film)
    if (this.placed && out(v) && out(this.view)) { this.was.pos.copy(this.pos); this.was.quat.copy(this.quat); this.was.fov = this.fov; this.t = 0; } else this.t = 1;
    if (!(out(v) && out(this.view))) this.lookYaw = this.lookPitch = 0;
    this.view = v; this.stood = false; this.head.set(0, 0, 0); this.headV.set(0, 0, 0);
  }
  /** Set down behind it as it is now, with nothing to come round from. */
  place(f: Flown): void { this.ahead.set(0, 0, 1).applyQuaternion(f.rot); this.over.set(0, 1, 0).applyQuaternion(f.rot); this.yaw = f.yaw; this.yawV = 0; this.tilt = f.path; this.tiltV = 0; this.back = 0; this.lookYaw = this.lookPitch = 0; this.idle = 9; this.t = 1; this.placed = true; this.stood = false; }

  turn(x: number, y: number, zoom: number): void {
    if (x || y) { this.idle = 0; }
    const k = this.aboard ? 0.8 : 1; this.lookYaw += x * k; this.lookPitch += y * k;
    const v = this.view;
    if (v === "cockpit") { const w = this.agile ? 2.45 : 2.1; this.lookYaw = clamp(this.lookYaw, -w, w); this.lookPitch = clamp(this.lookPitch, this.agile ? -1.35 : -1.05, 0.85); }
    else if (v === "wing") { this.lookYaw = clamp(this.lookYaw, -0.75, 0.85); this.lookPitch = clamp(this.lookPitch, -0.4, 0.55); }
    else if (v === "tail") { this.lookYaw = clamp(this.lookYaw, -1.9, 1.9); this.lookPitch = clamp(this.lookPitch, -0.5, 0.75); }
    else if (v === "flyby") { this.lookYaw = clamp(this.lookYaw, -0.6, 0.6); this.lookPitch = clamp(this.lookPitch, -0.4, 0.4); }
    else { this.lookYaw = wrap(this.lookYaw); this.lookPitch = clamp(this.lookPitch, -0.55, 1.15); }
    if (zoom) this.zoom = clamp(this.zoom * (1 + zoom * 0.08), 0.62, 1.5);
  }

  /** Each frame, `dt` real seconds: `ground(x, z)` what it mustn't go under. Leaves `pos`, `quat`, `fov`. */
  update(dt: number, f: Flown, ground: (x: number, z: number) => number): void {
    if (!this.placed) this.place(f);
    this.clock += dt; this.idle += dt;
    // (stood on the ground there's nowhere to be looking: aboard, it's left where it was turned to, as a car's seat has it)
    if (this.idle > IDLE && (f.speed > 3 || !this.aboard)) { const k = 1 - Math.exp(-dt / HOME * Math.min(1, (this.idle - IDLE) / 0.6)); this.lookYaw -= this.lookYaw * k; this.lookPitch -= this.lookPitch * k; }
    const v = this.view, shake = this.shake * f.rough, n = this.clock; this.clear = Infinity;
    if (this.agile && (v === "chase" || v === "close")) { this.behind(dt, f, OUT[v], shake, ground); return; }
    if (v === "chase" || v === "close") {
      const o = OUT[v];
      // round after it on a spring, just stiff enough not to swing past
      const w = f.onGround ? 1.9 : 1.55; for (let left = dt; left > 1e-5;) { const h = Math.min(left, 0.02); left -= h; this.yawV += (w * w * wrap(f.yaw - this.yaw) - 2 * w * this.yawV) * h; this.yaw = wrap(this.yaw + this.yawV * h); this.tiltV += (1.7 * 1.7 * (f.path * 0.72 - this.tilt) - 2 * 1.7 * this.tiltV) * h; this.tilt += this.tiltV * h; }
      const fast = clamp((f.speed - 40) / 210, 0, 1);
      this.back += (clamp(f.push * 1.5, -5, 6) - this.back) * (1 - Math.exp(-dt / 0.9));
      const reach = ((o.back + 5 * fast) * this.big + this.back) * this.zoom, yaw = this.yaw - this.lookYaw, down = clamp(o.down - this.tilt + this.lookPitch, -0.9, 1.35);
      P.copy(this.middle).applyQuaternion(f.rot).add(f.at); P.y += o.over * this.big;
      this.pos.set(P.x - Math.sin(yaw) * Math.cos(down) * reach, P.y + Math.sin(down) * reach, P.z - Math.cos(yaw) * Math.cos(down) * reach);
      const floor = ground(this.pos.x, this.pos.z) + 2.4; if (this.pos.y < floor) this.pos.y = floor;
      this.pos.y += shake * 0.16 * Math.sin(n * 31) * Math.sin(n * 7.3); P.y += shake * 0.1 * Math.sin(n * 27 + 1);
      M.lookAt(this.pos, P, UP); this.quat.setFromRotationMatrix(M);
      // (and leaning a little the way it's banked: a hint of it)
      this.quat.multiply(Q.setFromAxisAngle(Z, -f.roll * 0.09 * (Math.abs(this.lookYaw) < 1.2 ? 1 : 0.4)));
      this.fov = o.fov + 7 * fast;
      this.across(dt, f); return;
    }
    if (v === "flyby") {
      const near = this.stood ? Math.hypot(this.stand.x - f.at.x, this.stand.y - f.at.y, this.stand.z - f.at.z) : 1e9, past = (f.at.x - this.stand.x) * Math.sin(f.yaw) + (f.at.z - this.stand.z) * Math.cos(f.yaw);
      if (!this.stood || past > (this.agile ? Math.max(70, f.speed * 1.7) : Math.max(130, f.speed * 3.4)) || near > Math.max(420, f.speed * 9)) {
        // (a few seconds ahead of it, off to one side, then the other)
        const ahead = this.agile ? Math.max(45, f.speed * 2.1) : Math.max(75, f.speed * 4.4), off = (34 + Math.min(34, f.speed * 0.16)) * Math.max(this.agile ? 0.45 : 0.7, this.big); this.side = -this.side; this.stood = true;
        this.stand.set(f.at.x + Math.sin(f.yaw) * ahead + Math.cos(f.yaw) * off * this.side, f.at.y + f.vel.y * ahead / Math.max(30, f.speed), f.at.z + Math.cos(f.yaw) * ahead - Math.sin(f.yaw) * off * this.side);
        const g = ground(this.stand.x, this.stand.z); this.stand.y = Math.max(g + 2.2, f.onGround ? g + 2.2 : this.stand.y + (Math.sin(this.clock * 3) * 7 + 1));
      }
      this.pos.copy(this.stand); P.copy(this.middle).applyQuaternion(f.rot).add(f.at);
      const d = this.pos.distanceTo(P); M.lookAt(this.pos, P, UP); this.quat.setFromRotationMatrix(M);
      this.quat.multiply(Q.setFromAxisAngle(Y, -this.lookYaw)).multiply(Q.setFromAxisAngle(X, -this.lookPitch));
      this.fov = clamp(2 * Math.atan(46 * this.big / Math.max(this.agile ? 12 : 30, d)) / D, this.agile ? 7 : 13, 62) * this.zoom; if (this.agile) this.clear = Math.max(0.6, 0.5 * (d - 25 * this.big));
      return;
    }
    // ---- fixed to it ----
    // (out over the wing, or off the fin: the plane itself is only metres away, however high up it is)
    if (v !== "cockpit") this.clear = v === "wing" ? 2 : 4;
    const at = v === "cockpit" ? this.eyes : v === "wing" ? this.window : this.fin;
    if (v === "cockpit") {
      // the head gives a little: pressed back, pressed down, and settles
      for (let left = dt; left > 1e-5;) { const h = Math.min(left, 0.02); left -= h; W.set(0, -(f.g - 1) * (this.agile ? 0.007 : 0.035), -clamp(f.push, -4, 4) * 0.009); this.headV.addScaledVector(W.sub(this.head), 60 * h).multiplyScalar(Math.exp(-h * 13)); this.head.addScaledVector(this.headV, h); }
      this.head.clampLength(0, 0.07);
    } else this.head.set(0, 0, 0);
    this.pos.copy(at).add(this.head);
    // (to look behind them they lean out to that side and off the seat's back, clear of their own shoulder)
    if (v === "cockpit") { const far = 0.5 - 0.5 * Math.cos(clamp((Math.abs(this.lookYaw) - 0.8) / 1.3, 0, 1) * Math.PI); this.pos.x -= Math.sign(this.lookYaw) * 0.07 * far; this.pos.z += 0.13 * far; this.pos.y += 0.02 * far; }
    this.pos.y += shake * 0.012 * Math.sin(n * 41) * Math.sin(n * 11);
    this.pos.applyQuaternion(f.rot).add(f.at);
    // (a camera looks down −z: turned about to look along the nose; the wing's out of the left side, a little ahead)
    const yaw = Math.PI - this.lookYaw + (v === "wing" ? 1.22 : 0), pitch = -this.lookPitch + (v === "wing" ? this.agile ? -0.26 : -0.13 : v === "tail" ? -0.33 : this.agile ? -0.075 : -0.2);
    this.quat.copy(f.rot).multiply(Q.setFromAxisAngle(Y, yaw)).multiply(Q.setFromAxisAngle(X, pitch));
    this.fov = (v === "cockpit" ? this.agile ? 60 : 68 : v === "wing" ? 58 : 62) * clamp(this.zoom, 0.62, 1.15);
  }
  /** from the last outside view into this one, eased */
  private across(dt: number, f: Flown): void {
    if (this.t >= 1) return; this.t = Math.min(1, this.t + dt / 0.7); const k = this.t * this.t * (3 - 2 * this.t);
    if (this.t < 1) { this.was.pos.addScaledVector(f.vel, f.dt); this.pos.lerp(this.was.pos, 1 - k); this.quat.slerp(this.was.quat, 1 - k); this.fov += (this.was.fov - this.fov) * (1 - k); }
  }
  /**
   * Behind a fighter: it goes straight up and over on its back, so there's no "level" to keep to. The camera comes round after the way the
   * plane's going, a little late, whichever way that is; what's up to it is mostly the sky's up while the plane's more or less the right way
   * up, and the plane's own when it isn't, with no jump between.
   */
  private behind(dt: number, f: Flown, o: { back: number; over: number; down: number; fov: number }, shake: number, ground: (x: number, z: number) => number): void {
    const n = this.clock, D1 = W.set(0, 0, 1).applyQuaternion(f.rot), U1 = P.set(0, 1, 0).applyQuaternion(f.rot); if (f.speed > 30) D1.addScaledVector(F.copy(f.vel).divideScalar(f.speed), 1.4).normalize();
    // (over so many little steps: the same at any rate of frames)
    for (let left = dt; left > 1e-5;) {
      const h = Math.min(left, 0.02); left -= h; F.copy(this.ahead); this.ahead.lerp(D1, 1 - Math.exp(-h * (f.onGround ? 3 : 4.2))).normalize();
      Q.setFromUnitVectors(F, this.ahead); this.over.applyQuaternion(Q);
      const steep = Math.abs(this.ahead.y), right = THREE.MathUtils.smoothstep(U1.y, -0.25, 0.35) * (1 - THREE.MathUtils.smoothstep(steep, 0.55, 0.92)); S.copy(U1).multiplyScalar(1 - 0.72 * right).addScaledVector(UP, 0.72 * right);
// (round to it, about the way it's going, no quicker than an eye likes)
      S.addScaledVector(this.ahead, -S.dot(this.ahead)); if (S.lengthSq() > 1e-3) { S.normalize(); const by = Math.atan2(F.crossVectors(this.over, S).dot(this.ahead), this.over.dot(S)), most = 1.7 * h; this.over.applyAxisAngle(this.ahead, clamp(by * (1 - Math.exp(-h * 3.4)), -most, most)); }
      this.over.addScaledVector(this.ahead, -this.over.dot(this.ahead)).normalize();
    }
    const fast = clamp((f.speed - 60) / 400, 0, 1); this.back += (clamp(f.push * 0.35, -2.2, 4) - this.back) * (1 - Math.exp(-dt / 0.5));
    const reach = ((o.back + 9 * fast) * this.big + this.back) * this.zoom, level = f.onGround ? 1 : 0; if (level) this.over.lerp(UP, 1 - Math.exp(-dt * 6)).normalize();
    // (round about its up by the look, then down on it)
    S.copy(this.ahead).applyAxisAngle(this.over, -this.lookYaw); F.crossVectors(this.over, S).normalize(); S.applyAxisAngle(F, clamp(o.down + this.lookPitch, -1.3, 1.45));
    P.copy(this.middle).applyQuaternion(f.rot).add(f.at).addScaledVector(this.over, o.over * this.big * 0.8);
    this.pos.copy(P).addScaledVector(S, -reach); const floor = ground(this.pos.x, this.pos.z) + 1.3; if (this.pos.y < floor) this.pos.y = floor;
    this.pos.addScaledVector(this.over, shake * 0.09 * Math.sin(n * 33) * Math.sin(n * 7.3)); P.addScaledVector(this.over, shake * 0.07 * Math.sin(n * 29 + 1));
    M.lookAt(this.pos, P, this.over); this.quat.setFromRotationMatrix(M); this.fov = o.fov + 9 * fast; this.clear = Math.max(0.6, 0.6 * (reach - 29 * this.big)); this.across(dt, f);
  }
  /** what it shows, to hand over to the walking camera */
  shown(): View {
    W.set(0, 0, -1).applyQuaternion(this.quat);
    const look = this.pos.clone().addScaledVector(W, 12);
    return { pos: this.pos.clone(), look, fov: this.fov, yaw: Math.atan2(W.x, W.z), pitch: Math.asin(clamp(-W.y, -1, 1)), vel: { look: new THREE.Vector3(), arm: new THREE.Vector3(), fov: 0 } };
  }
  /** looking round just now (not straight ahead) */
  get aside(): number { return Math.abs(this.lookYaw) + Math.abs(this.lookPitch); }
}
const P = new THREE.Vector3(), W = new THREE.Vector3(), F = new THREE.Vector3(), S = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
