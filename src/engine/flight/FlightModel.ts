import * as THREE from "three";
import { AIRLINER, airAt, needle, thrustLeft } from "./airliner";
import { along, type Warplane } from "./jets";

/**
 * How the airliner flies: a rigid body with six ways to move, worked out in short even steps (the picture's drawn
 * between the last two), with nothing in it that draws or listens. Its weight, its wing's lift and drag at whatever
 * angle the air meets them, the air's thinness and the wind, the ground's cushion, three engines that take their time,
 * legs with springs and dampers, tyres that hold and slip.
 *
 * Its frame is the game's for a plane: its nose +z, its left wing +x, up +y; `at` and the pose it gives are of the ground
 * point under its main wheels. The hands on it are law.ts's: what's asked here is how far each surface is over.
 */
export interface Surfaces { /** −1 … 1: nose up, right wing down, nose right */ elevator: number; aileron: number; rudder: number }
export interface Levers {
  /** 0 … 1; engines turned round (on the ground); each brake pedal 0 … 1; the nose wheel's turn −1 … 1 (+ right) */
  thrust: number; reverse: boolean; brake: number; steer: number;
  gear: boolean; /** the flap lever's place, 0 … */ flaps: number; /** 0 … 1 */ spoilers: number;
  /** past the throttles' stop: how much of the afterburner, 0 … 1 */ burner: number;
}
export interface Ground {
  /** the height of what it would stand on at (x, z): the sea's top over water */
  height(x: number, z: number): number;
  /** the same place is the sea */
  sea(x: number, z: number): boolean;
}
/** the wind at a height over the ground (m/s, the way it blows), into `out` */
export type Wind = (x: number, y: number, z: number, above: number, out: THREE.Vector3) => void;
export interface Touch { /** m/s down as the wheels met it, and along; how it was held */ sink: number; speed: number; pitch: number; roll: number; x: number; z: number; /** bounced: up again within a few seconds, and the hardest of them counts */ bounces: number }
export type Broke = "hard" | "gear up" | "wing" | "tail" | "nose" | "sea" | "struck";

const G = 9.80665, RHO0 = 1.225;
/** a thin wing's slope of lift by Mach, of what it is slowly: steeper as the air's squeezed, less and less past the speed of sound */
const SLOPES = [[0, 1], [0.4, 1.04], [0.7, 1.14], [0.95, 1.3], [1.1, 1.28], [1.5, 0.98], [2, 0.74], [2.6, 0.56]] as const;
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** the longest step it's worked out in, s */
export const FLIGHT_STEP = 1 / 120;
/** the steepest a leg's tyre holds before it slides, m/s across */
const SLIP = 0.55;

export class FlightModel {
  /** which plane it is: changed only standing (`stand`, after) */
  spec: Warplane = AIRLINER;
  /** the centre of gravity, how fast that goes, which way the plane's turned and how fast (its own axes) */
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  readonly rot = new THREE.Quaternion();
  readonly spin = new THREE.Vector3();
  mass: number = AIRLINER.usual;
  /** how far over each surface is now (−1 … 1), and the tailplane's trim (as elevator) */
  readonly surfaces: Surfaces = { elevator: 0, aileron: 0, rudder: 0 };
  readonly asked: Surfaces = { elevator: 0, aileron: 0, rudder: 0 };
  readonly levers: Levers = { thrust: 0, reverse: false, brake: 1, steer: 0, gear: true, flaps: 0, spoilers: 0, burner: 0 };
  /** the engines' speed 0 … 1 (0 stopped, IDLE idling), whether they've fuel, and the thrust reversers' doors 0 … 1 */
  engine = 0;
  running = false;
  doors = 0;
  /** how much of the afterburner's lit, 0 … 1 */
  burner = 0;
  /** what's out: gear 0 … 1, flaps in degrees, spoilers 0 … 1, the nose wheel's turn (rad, + right) */
  gear = 1;
  flapDeg = 0;
  spoilers = 0;
  noseWheel = 0;
  wet = 0;
  /** off the pavement: 0 … 1, how soft it is */
  soft = 0;
  /** pushed along its nose by a tug, N (− back) */
  shove = 0;

  // ---- as it is this moment (worked out each step) -------------------------------------------------------
  /** through the air, m/s; as the needle shows it; against sound's */
  air = 0; cas = 0; mach = 0;
  /** the angle the air meets the wing at, and from the side (rad); what the wing stalls at with what's out now */
  alpha = 0; beta = 0; stall: number = AIRLINER.flaps[0].stall;
  /** lift over drag's parts, for the instruments and the tests: coefficients, forces (N) */
  cl = 0; cd = 0; lift = 0; drag = 0; push = 0;
  /** what it carries against its weight; how much the wing's shaking (0 … 1) */
  g = 1; buffet = 0;
  /** legs pressed (m, + in), and which stand on the ground; the ground under it, and how high the wheels are over it */
  readonly legs = AIRLINER.legs.map(() => ({ in: 0, load: 0, down: false, slip: 0 }));
  floor = 0; above = 0;
  /** the last time the wheels met the ground, and what broke it (null: nothing) */
  touch: Touch | null = null;
  broke: Broke | null = null;
  brokeAt = 0;
  /** the body, not the wheels, on the ground: scraping (0 … 1) */
  scrape = 0;
  private aloft = 0;
  private down = 0;
  /** the turning moment the legs put on it last step (about its left axis) */
  private legPitch = 0;
  readonly airNow = { density: RHO0, sound: 340, pressure: 1 };
  private readonly windNow = new THREE.Vector3();

  constructor(private readonly ground: Ground, private readonly wind: Wind | null = null) {}

  get inertia(): [number, number, number] {
    const s = this.spec, [r, p, y] = s.gyration, m = this.mass;
    return [m * (s.length * p / 2) ** 2, m * ((s.span + s.length) / 2 * y / 2) ** 2, m * (s.span * r / 2) ** 2];
  }
  /** standing on any wheel */
  get grounded(): boolean { return this.legs.some(l => l.down); }
  /** on both main legs */
  get settled(): boolean { return this.legs[1]!.down && this.legs[2]!.down; }
  get yaw(): number { F.set(0, 0, 1).applyQuaternion(this.rot); return Math.atan2(F.x, F.z); }
  /** nose up, right wing down (rad) */
  get pitch(): number { return Math.asin(clamp(F.set(0, 0, 1).applyQuaternion(this.rot).y, -1, 1)); }
  get roll(): number { const l = F.set(1, 0, 0).applyQuaternion(this.rot).y, u = F.set(0, 1, 0).applyQuaternion(this.rot).y; return Math.atan2(l, u); }
  /** the way it's going: up (rad), and round (as `yaw`) */
  get path(): number { const v = this.vel, h = Math.hypot(v.x, v.z); return h < 1 && Math.abs(v.y) < 1 ? 0 : Math.atan2(v.y, h); }
  get track(): number { const v = this.vel; return Math.hypot(v.x, v.z) < 1 ? this.yaw : Math.atan2(v.x, v.z); }
  /** over the ground, m/s */
  get speed(): number { return Math.hypot(this.vel.x, this.vel.z); }

  /** Stood on its wheels at the ground point (x, z), facing `yaw`, its engines off. */
  stand(x: number, z: number, yaw: number): void {
    this.vel.set(0, 0, 0); this.spin.set(0, 0, 0);
    this.rot.setFromEuler(E.set(Math.atan2(this.spec.legs[0]!.y, this.spec.legs[0]!.z), yaw, 0, "YXZ"));
    this.place(x, this.ground.height(x, z), z);
    this.engine = 0; this.running = false; this.gear = 1; this.flapDeg = 0; this.spoilers = 0; this.doors = 0; this.noseWheel = 0;
    Object.assign(this.levers, { thrust: 0, reverse: false, brake: 1, steer: 0, gear: true, flaps: 0, spoilers: 0, burner: 0 }); this.burner = 0;
    Object.assign(this.surfaces, { elevator: 0, aileron: 0, rudder: 0 }); Object.assign(this.asked, this.surfaces);
    this.touch = null; this.broke = null; this.aloft = 0; this.scrape = 0; this.buffet = 0; this.shove = 0;
  }
  /** In the air at (x, y, z) (its wheels' point), going `speed` along `yaw`, nose `pitch` up. */
  launch(x: number, y: number, z: number, yaw: number, speed: number, pitch = 0.05, path = 0): void {
    this.stand(x, z, yaw);
    this.rot.setFromEuler(E.set(-pitch, yaw, 0, "YXZ"));
    this.place(x, y, z);
    this.vel.set(Math.sin(yaw) * Math.cos(path) * speed, Math.sin(path) * speed, Math.cos(yaw) * Math.cos(path) * speed);
    this.levers.brake = 0; this.levers.gear = false; this.gear = 0; this.engine = 0.6; this.aloft = 60; this.running = true;
  }
  private place(x: number, y: number, z: number): void { this.pos.set(0, this.spec.cg.up, this.spec.cg.ahead).applyQuaternion(this.rot); this.pos.x += x; this.pos.y += y; this.pos.z += z; }
  /** the ground point under its main wheels (or that point, in the air) */
  origin(out: THREE.Vector3): THREE.Vector3 { return out.set(0, -this.spec.cg.up, -this.spec.cg.ahead).applyQuaternion(this.rot).add(this.pos); }

  /** what the flaps are doing just now: lift, drag, the angle it stalls at, the speed not to pass */
  flapNow(out: { lift: number; drag: number; stall: number; most: number } = FLAP): typeof out {
    const f = this.spec.flaps; let i = 0;
    while (i < f.length - 2 && this.flapDeg > f[i + 1]!.deg) i++;
    const a = f[i]!, b = f[i + 1]!, k = clamp((this.flapDeg - a.deg) / (b.deg - a.deg), 0, 1);
    // (the slats run out with the first of them, and it's they that put the stall off)
    out.lift = a.lift + (b.lift - a.lift) * k; out.drag = a.drag + (b.drag - a.drag) * k; out.stall = a.stall + (b.stall - a.stall) * k; out.most = a.most + (b.most - a.most) * k;
    return out;
  }
  /** the slowest it flies level as it is (the needle's m/s), carrying `g` times its weight */
  stallSpeed(g = 1): number {
    const f = this.flapNow(), l = this.spec.lift;
    return Math.sqrt(2 * this.mass * G * g / (RHO0 * this.spec.area * (l.zero + f.lift + l.slope * (f.stall - 0.02))));
  }
  /** how much of the wing's upwash the ground takes away: 1 high up, less within a span of it */
  private cushion(): number { const r = 16 * Math.max(1, this.above + 4) / this.spec.span; return r * r / (1 + r * r); }
  /** the wing's slope of lift at this Mach (air presses harder as it's squeezed) */
  slope(): number { const j = this.spec.jet; if (j) return this.spec.lift.slope * along(SLOPES, this.mach); return this.spec.lift.slope / Math.sqrt(1 - Math.min(0.72, this.mach * this.mach * 0.75)); }

  /**
   * The turning the air does by itself (N·m; about left, up, nose), and what each surface at its full reach adds: worked
   * out here once, used by the step and by the hands (law.ts), which so know just how far to put each one.
   */
  readonly turning = { x: 0, y: 0, z: 0, elevator: 0, aileron: 0, rudder: 0, legs: 0 };
  private moments(q: number): void {
    const s = this.spec, t = this.turning, S = s.area, c = s.chord, b = s.span, V = Math.max(20, this.air), w = this.spin;
    const p = w.z, pitch = -w.x, r = -w.y, f = this.flapNow();
    // (past the stall the nose drops by itself, and the surfaces bite less)
    const over = smooth(f.stall - 0.01, f.stall + 0.12, this.alpha), bite = 1 - 0.45 * over;
    const Cm = s.pitch.zero + s.pitch.alpha * this.alpha - 0.35 * over + s.pitch.flap * f.lift + s.pitch.rate * pitch * c / (2 * V);
    const Cl = s.roll.beta * this.beta + (s.roll.p * p + s.roll.r * r) * b / (2 * V);
    const Cn = s.yaw.beta * this.beta + (s.yaw.p * p + s.yaw.r * r) * b / (2 * V);
    t.x = -(q * S * c * Cm + this.push * s.thrustArm); t.y = -q * S * b * Cn; t.z = q * S * b * Cl;
    t.elevator = q * S * c * s.pitch.elevator * s.surfaces.elevator * bite;
    t.aileron = q * S * b * s.roll.aileron * s.surfaces.aileron * bite;
    t.rudder = -q * S * b * s.yaw.rudder * s.surfaces.rudder;
    t.legs = this.legPitch;
  }
  /** the air's press now (½ρV²), and the wing's angles in it: call before asking for `turning` */
  sense(): number {
    const o = this.origin(O);
    this.floor = this.ground.height(o.x, o.z);
    this.above = o.y - this.floor;
    this.windNow.set(0, 0, 0);
    this.wind?.(this.pos.x, this.pos.y, this.pos.z, Math.max(0, this.above), this.windNow);
    const a = airAt(Math.max(0, this.pos.y), this.airNow);
    U.copy(this.vel).sub(this.windNow).applyQuaternion(Q.copy(this.rot).invert());
    this.air = U.length(); this.mach = this.air / a.sound; this.cas = needle(this.mach, a.pressure);
    const live = smooth(4, 16, this.air);
    this.alpha = Math.atan2(-U.y, Math.max(1e-3, U.z)) * live; this.beta = Math.atan2(-U.x, Math.max(1e-3, Math.abs(U.z))) * live;
    this.stall = this.flapNow().stall;
    const q = 0.5 * a.density * this.air * this.air;
    this.push = this.thrustNow();
    this.moments(q);
    return q;
  }
  private thrustNow(): number {
    const s = this.spec, n = this.engine, share = !n ? 0 : Math.max(0, s.idle + (1 - s.idle) * Math.max(0, (n - IDLE) / (1 - IDLE)) ** 1.55) * Math.min(1, n / IDLE);
    if (s.jet) {
      // (what's published for a height is as high as it goes: there the air's too thin to burn in)
      const j = s.jet, h = this.pos.y / j.ceiling, dry = s.thrust * along(j.dry, this.mach) * share, wet = j.burner && this.burner ? this.burner * Math.max(0, j.burner * along(j.wet, this.mach) - s.thrust * along(j.dry, this.mach)) : 0;
      return (dry + wet) * (this.airNow.density / 1.225) ** j.thin * (1 - 0.94 * smooth(0.95, 1.035, h)) * (1 - this.doors * (1 + s.reverse));
    }
    return s.thrust * share * thrustLeft(this.mach, this.airNow.density) * (1 - this.doors * (1 + s.reverse));
  }

  /** the wing's lift (as a coefficient) at an angle, as the plane is now (rad) */
  liftAt(alpha: number): number {
    const s = this.spec, f = this.flapNow(), over = smooth(f.stall - 0.025, f.stall + 0.05, Math.abs(alpha)), base = s.lift.zero + f.lift;
    return (base + this.slope() * (1 + 0.06 * (1 - this.cushion())) * alpha) * (1 - over) + (s.lift.plate * Math.sin(2 * alpha) + 0.25 * base) * over;
  }
  /** On by one step of at most FLIGHT_STEP. */
  step(dt: number): void {
    const s = this.spec, L = this.levers, q = this.sense(), S = s.area;
    this.machinery(dt, L);
    // ---- the air's forces, in its own frame ----
    const f = this.flapNow(), over = smooth(f.stall - 0.025, f.stall + 0.05, Math.abs(this.alpha)), jet = s.jet, sin = Math.sin(this.alpha), cos = Math.cos(this.alpha);
    const kick = this.cushion(), air = this.spoilers;
    const flying = s.lift.zero + f.lift + this.slope() * (1 + 0.06 * (1 - kick)) * this.alpha, plate = s.lift.plate * Math.sin(2 * this.alpha) + 0.25 * (s.lift.zero + f.lift);
    const spoiled = 1 - air * (jet?.fights ? (this.settled ? 0.4 : 0.04) : this.settled ? 0.85 : 0.32);
    this.cl = (flying * (1 - over) + plate * over) * spoiled;
    const wave = jet ? 0 : Math.max(0, this.mach - (s.drag.wave - 0.1 * Math.max(0, this.cl - 0.45)));
    this.cd = (jet ? along(jet.clean, this.mach) : s.drag.clean) + f.drag + s.drag.gear * this.gear + s.drag.induced * (jet ? 1 + jet.grows * Math.max(0, this.mach - 1) : 1) * kick * this.cl * this.cl + (this.settled ? s.drag.ground : s.drag.spoilers) * air + 22 * wave * wave + over * 1.1 * sin * sin + 0.35 * this.beta * this.beta;
    this.lift = q * S * this.cl; this.drag = q * S * this.cd;
    const side = q * S * (s.side.beta * this.beta - s.side.rudder * this.surfaces.rudder * s.surfaces.rudder);
    // (lift stands on the air's way, drag lies along it; + side is to the right, −x)
    FB.set(-side, this.lift * cos + this.drag * sin, this.lift * sin - this.drag * cos);
    FB.z += this.push + (this.legs[0]!.down ? this.shove : 0);
    const t = this.turning, u = this.surfaces;
    MB.set(t.x + t.elevator * u.elevator, t.y + t.rudder * u.rudder + q * S * s.span * s.yaw.aileron * u.aileron, t.z + t.aileron * u.aileron - q * S * s.span * s.roll.rudder * u.rudder);
    // near the stall the air comes off the wing in lumps: felt, not thrown about by
    const near = smooth(f.stall - 0.045, f.stall + 0.03, this.alpha) * smooth(25, 45, this.air);
    this.buffet += (Math.max(near, smooth(s.mach, s.mach + 0.05, this.mach) * 0.8) - this.buffet) * Math.min(1, dt * 6);
    if (this.buffet > 0.01) { this.shaken += dt; const k = this.buffet * q * S; FB.y += k * 0.02 * Math.sin(this.shaken * 58) * Math.sin(this.shaken * 13.1); MB.z += k * s.span * 0.0011 * Math.sin(this.shaken * 21.7) * Math.sin(this.shaken * 5.3); }
    FW.copy(FB).applyQuaternion(this.rot);
    this.g = FB.y / (this.mass * G);
    FW.y -= this.mass * G;
    // ---- the ground's ----
    this.stands(dt, L);
    // ---- and so it goes ----
    const [ix, iy, iz] = this.inertia, w = this.spin;
    this.vel.addScaledVector(FW, dt / this.mass);
    this.pos.addScaledVector(this.vel, dt);
    w.set(w.x + dt * (MB.x - (iz - iy) * w.y * w.z) / ix, w.y + dt * (MB.y - (ix - iz) * w.z * w.x) / iy, w.z + dt * (MB.z - (iy - ix) * w.x * w.y) / iz);
    // (stood on its brakes it stands: tyres hold as well as they slide)
    if (this.settled && L.brake > 0.8 && !this.shove && Math.hypot(this.vel.x, this.vel.z) < 0.12 && Math.abs(this.push) < 0.3 * this.mass * G) { this.vel.x = this.vel.z = 0; w.y = 0; }
    const a = w.length() * dt;
    if (a > 1e-9) this.rot.multiply(Q.setFromAxisAngle(F.copy(w).normalize(), a)).normalize();
  }
  private shaken = 0;

  /** Engines, gear, flaps, surfaces: each at its own pace. */
  private machinery(dt: number, L: Levers): void {
    const s = this.spec, to = (v: number, w: number, by: number) => v + clamp(w - v, -by, by);
    // (a big fan gathers speed slowly from idle, briskly once it's half way: six or seven seconds from one end to the other)
    const back = L.reverse && this.settled && s.reverse > 0, lever = back ? Math.max(0, L.thrust) * 0.85 : L.thrust, want = this.running ? IDLE + (1 - IDLE) * (back && s.jet && this.doors < 0.8 ? 0 : clamp(lever, 0, 1)) : 0;
    const n = this.engine, jet = s.jet, quick = jet ? (n < IDLE ? 0.09 : (0.35 + 1.3 * smooth(IDLE, 0.7, n)) * (1 - IDLE) / jet.spool) : !this.running ? 0.045 : n < IDLE ? 0.05 : 0.045 + 0.27 * smooth(IDLE, 0.72, n);
    this.engine = to(n, want, dt * Math.min(quick, 0.02 + Math.abs(want - n) * (jet ? 4 : 1.8)));
    // (it only lights with the engine at its fullest)
    this.burner = jet?.burner ? to(this.burner, L.thrust > 0.97 && n > 0.95 && this.running ? clamp(L.burner, 0, 1) : 0, dt / jet.light) : 0;
    // (the reversers only open with the engines near idle, and forward thrust only comes on with them shut)
    this.doors = to(this.doors, back && s.reverse > 0 && this.engine < IDLE + 0.25 + this.doors ? 1 : 0, dt / 1.3);
    this.gear = to(this.gear, L.gear || this.settled ? 1 : 0, dt / s.gearTime);
    const deg = s.flaps[clamp(L.flaps, 0, s.flaps.length - 1)]!.deg;
    this.flapDeg = to(this.flapDeg, deg, dt * s.flapRate);
    this.spoilers = to(this.spoilers, clamp(L.spoilers, 0, 1), dt * (jet?.fights ? 0.7 : this.settled ? 1.8 : 0.6));
    const r = dt * s.surfaces.rate;
    for (const k of ["elevator", "aileron", "rudder"] as const) this.surfaces[k] = to(this.surfaces[k], clamp(this.asked[k], -1, 1), r / s.surfaces[k]);
    const v = Math.abs(this.speed), most = steerMost(v);
    this.noseWheel = to(this.noseWheel, clamp(L.steer, -1, 1) * most, dt * (0.12 + 0.35 * smooth(20, 2, v)));
  }

  /** Its legs' springs and tyres; its body where that touches instead; and whether that broke anything. */
  private stands(dt: number, L: Levers): void {
    const s = this.spec, o = this.origin(O), g = this.ground, hold = this.wet;
    this.legPitch = 0; this.scrape = 0;
    if (this.above > 26 || this.above > 3 && this.gear < 0.01 && this.above > this.spec.span / 2) { for (const l of this.legs) { l.in = l.load = l.slip = 0; l.down = false; } this.aloft += dt; this.down = 0; return; }
    const brake = s.tyre.dry + (s.tyre.wet - s.tyre.dry) * hold, out = this.gear > 0.92;
    let any = false, sunk = 0;
    F.set(0, 0, 1).applyQuaternion(this.rot); const flat = Math.hypot(F.x, F.z) || 1, fx = F.x / flat, fz = F.z / flat;
    s.legs.forEach((leg, i) => {
      const l = this.legs[i]!;
      // (set a little low, by what it goes in under the usual weight: standing, its wheels are where they're drawn)
      const rest = leg.share * s.usual * G / leg.k;
      A.set(leg.x, leg.y - rest, leg.z).applyQuaternion(this.rot).add(o);
      const h = g.height(A.x, A.z), press = out ? h - A.y : 0;
      l.in = Math.max(0, press); l.load = 0; l.slip = 0; l.down = press > 0;
      if (!l.down) return;
      any = true;
      // how fast that point goes
      R.copy(A).sub(this.pos); A2.copy(this.spin).applyQuaternion(this.rot).cross(R).add(this.vel);
      sunk = Math.max(sunk, -A2.y);
      const hard = Math.max(0, l.in - s.stroke), rate = clamp(-A2.y, -4, 12);
      let N = leg.k * l.in + leg.k * 7 * hard + leg.c * rate * (rate > 0 ? 1 : 0.9) * Math.min(1, l.in / 0.05);
      N = Math.max(0, N); l.load = N;
      const turn = leg.steers ? this.noseWheel : 0, c = Math.cos(turn), z = Math.sin(turn);
      // (+ turn is to the right: −x with the nose along +z)
      const dx = fx * c - fz * z, dz = fz * c + fx * z, along = A2.x * dx + A2.z * dz, across = A2.x * dz - A2.z * dx;
      const roll = (s.tyre.roll + 0.05 * this.soft + (leg.name === "nose" ? 0 : brake * L.brake)) * N * clamp(along / 0.35, -1, 1);
      const slide = clamp(across / (SLIP + 0.045 * Math.abs(along)), -1, 1), grip = s.tyre.side * (1 - 0.45 * hold) * N, sideways = grip * slide;
      l.slip = Math.abs(slide) > 0.95 ? Math.abs(across) : 0;
      // (no more of both than the tyre has)
      const k = Math.min(1, s.tyre.side * 1.1 * N / Math.max(1, Math.hypot(roll, sideways)));
      N2.set((-dx * roll - dz * sideways) * k, N, (-dz * roll + dx * sideways) * k);
      FW.add(N2); this.g += N / (this.mass * G);
      T.copy(R).cross(N2).applyQuaternion(Q.copy(this.rot).invert());
      MB.add(T); this.legPitch += T.x;
    });
    if (any) {
      if (this.aloft > 0.7) {
        const again = this.touch && this.down > 0 && this.sinceTouch < 6;
        const t: Touch = { sink: sunk, speed: this.speed, pitch: this.pitch, roll: this.roll, x: o.x, z: o.z, bounces: again ? this.touch!.bounces + 1 : 0 };
        if (again) t.sink = Math.max(t.sink, this.touch!.sink);
        this.touch = t; this.sinceTouch = 0; this.down++;
        if (sunk > s.touch.hard) this.breaks("hard", sunk);
        else if (g.sea(o.x, o.z)) this.breaks("sea", sunk);
      }
      this.aloft = 0;
    } else this.aloft += dt;
    this.sinceTouch += dt;
    // the body itself
    for (const p of s.body) {
      A.set(p.x, p.y, p.z).applyQuaternion(this.rot).add(o);
      const h = g.height(A.x, A.z), press = h - A.y;
      if (press <= 0) continue;
      R.copy(A).sub(this.pos); A2.copy(this.spin).applyQuaternion(this.rot).cross(R).add(this.vel);
      const v = Math.hypot(A2.x, A2.z), fall = -A2.y;
      if (g.sea(A.x, A.z)) { this.breaks("sea", Math.hypot(v, fall)); }
      else if (fall > 3.5 || press > 1.2) this.breaks(p.name === "wing" ? "wing" : p.name === "nose" ? "nose" : p.name === "tail" ? "tail" : "gear up", Math.hypot(v, fall));
      else if (p.name === "wing" && v > 25) this.breaks("wing", v);
      this.scrape = Math.max(this.scrape, smooth(1, 40, v));
      const N = this.mass / 178e3 * Math.max(0, 5e6 * press + 6e5 * clamp(fall, -2, 8)), m = 0.38 * N * Math.min(1, v / 0.5) / Math.max(v, 1e-3);
      N2.set(-A2.x * m, N, -A2.z * m); FW.add(N2);
      MB.add(T.copy(R).cross(N2).applyQuaternion(Q.copy(this.rot).invert()));
    }
  }
  private sinceTouch = 99;

  /** Something gave: the first thing that did is what's told. */
  breaks(why: Broke, speed: number): void { if (!this.broke) { this.broke = why; this.brokeAt = speed; } }
}
/** the engines' speed as they idle, of their most */
export const IDLE = 0.26;
/** how far the nose wheel turns, at a speed over the ground (rad): sharp at a walk, a touch on the runway */
export function steerMost(v: number): number { return 1.13 * Math.min(1, 3.4 / Math.max(3.4, v)) ** 1.55 + 0.012; }

const FLAP = { lift: 0, drag: 0, stall: 0, most: 0 };
const F = new THREE.Vector3(), U = new THREE.Vector3(), O = new THREE.Vector3(), A = new THREE.Vector3(), A2 = new THREE.Vector3(), R = new THREE.Vector3(), T = new THREE.Vector3(), N2 = new THREE.Vector3();
const FB = new THREE.Vector3(), FW = new THREE.Vector3(), MB = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler();
