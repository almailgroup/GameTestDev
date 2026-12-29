import * as THREE from "three";
import type { BoatSpec } from "./boats";

/**
 * A boat on the moving sea. The hull is a dozen columns of water, each pushed up by as much of it as is under the surface where it is now
 * (the very surface that's drawn), so it heaves, pitches and rolls with the waves it lies on, all of them and at its own pace. Under way
 * the water under its after body carries it as well, more and more the faster it goes: the bow comes up, then the boat's over its own wave
 * and planing. What it's steered by pushes its stern out; it goes on where it was going till its hull has turned it, which is the slide.
 * Sand holds it by degrees, and what's hard pushes back.
 *
 * Steps of 1/120 s, whatever the picture does. No randomness, nothing drawn: tests sail it as the game does.
 */
export interface Water {
  /** how high the sea's surface is at (x, z), and how fast that's changing isn't asked: it's found from the steps */
  surface(x: number, z: number): number;
  /** the bed there (or the beach), and how it holds a keel: 0 sand … 1 rock */
  bed(x: number, z: number): number;
  rock?(x: number, z: number): number;
}
export interface Helm { /** −1 full astern … 1 full ahead */ throttle: number; /** + to the left */ steer: number }
/** something solid against the hull: where (the world), the way it pushes (level, away from it), how deep it's in */
export interface Fend { x: number; y: number; z: number; nx: number; nz: number; deep: number; /** still short of it by this much, m: it only slows, to come in gently */ gap?: number; /** which way it's going itself, m/s */ vx?: number; vz?: number }

export const STEP = 1 / 120;
const RHO = 1025, G = 9.81, clamp = THREE.MathUtils.clamp, sat = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
interface Column { x: number; y: number; z: number; /** its height on the ground */ floor: number; /** m² */ area: number; share: number; /** the depth over which its V fills out, m */ vee: number; wet: number; was: number; rate: number; bed: number }

const V = new THREE.Vector3(), W = new THREE.Vector3(), F = new THREE.Vector3(), R = new THREE.Vector3(), Q = new THREE.Quaternion();

export class BoatModel {
  /** the middle of its weight (over the still waterline's middle, `up` above the frame's origin) */
  readonly pos = new THREE.Vector3();
  readonly rot = new THREE.Quaternion();
  readonly vel = new THREE.Vector3();
  /** rad/s, about the world's axes */
  readonly spin = new THREE.Vector3();
  readonly helm: Helm = { throttle: 0, steer: 0 };
  /** as the engine and the drive have got to (they take a moment) */
  engine = 0; drive = 0;
  /** 0 … 1, revolutions between ticking over and flat out */
  revs = 0;
  /** its way along its bow, sideways (+ to its left), m/s; how fast it turns, rad/s (+ left) */
  ahead = 0; aside = 0; turning = 0;
  /** how much of the hull is in the water (1: as it lies), and whether the screw is */
  wet = 1; bite = 1;
  /** 0 … 1: how much the ground's got hold of it; how much water's under its keel, m */
  aground = 0; under = 9;
  /** the hardest it came down on the water, and ran into something, since last asked, m/s */
  slam = 0; knock = 0;
  /** up and planing, 0 … 1 */
  planing = 0;
  running = false;
  /** kept where it is (moored, anchored): where, or null */
  anchor: { x: number; z: number; yaw: number } | null = null;
  readonly columns: Column[] = [];
  readonly fends: Fend[] = [];
  /** the way off what it last touched, and how lately, s */
  private offX = 0; private offZ = 0; private offT = 0;
  /** the water left between its bow and a beach it's heading for, m, and the steps till it's looked for again */
  private shoreAt = 1e9; private lookN = 0;
  /** the hull's frame over its weight's middle */
  readonly up: number; readonly along: number;
  private readonly inertia = new THREE.Vector3();
  private readonly roll: number;

  private left = 0;
  /** how much hold the water has of it (a hop off a crest doesn't let go of it all at once) */
  private soak = 1;
  private readonly force = new THREE.Vector3(); private readonly torque = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3(0, 0, 1); private readonly port = new THREE.Vector3(1, 0, 0);

  constructor(readonly s: BoatSpec, readonly water: Water) {
    const L = s.length, B = s.beam, rows = [[-0.42, 0.92, 1], [-0.2, 1, 1], [0.04, 0.96, 1], [0.24, 0.66, 0.86], [0.4, 0.26, 0.55]] as const;
    // (what share of the plan each row stands for, narrowing to the bow; the keel rising to it)
    const all = rows.reduce((a, [, w]) => a + w, 0), need = s.mass / RHO;
    for (const [z, w, d] of rows) for (const [side, part] of [[-1, 0.36], [0, 0.28], [1, 0.36]] as const) {
      const share = (w / all) * part, vee = s.draft * (side ? 0.55 : 0.35);
      this.columns.push({ x: side * B * 0.34 * w, y: -s.draft * d * (side ? 0.78 : 1), floor: 0, z: z * L, area: 0, share, vee, wet: 0, was: 0, rate: 0, bed: -99 });
    }
    { let i = 0; for (const c of this.columns) { const n = Math.floor(i++ / 3), keel = s.floor?.[0][n]; c.floor = keel === undefined ? c.y : c.x ? keel + (s.floor![1][n]! - keel) * 0.55 : keel; } }
    // as much area as carries it at its draft, with those shares; and its weight over the middle of what carries it: it lies level
    const fill = (c: Column, d: number) => (d <= 0 ? 0 : d < c.vee ? (d * d) / (2 * c.vee) : d - c.vee / 2);
    let vol = 0, mid = 0;
    for (const c of this.columns) { const v = c.share * fill(c, -c.y); vol += v; mid += v * c.z; }
    for (const c of this.columns) c.area = (c.share * need) / vol;
    this.along = mid / vol; this.up = s.rail * 0.18; if (s.sits) for (const c of this.columns) c.y += s.sits;

    this.inertia.set(s.mass * (0.26 * L) ** 2, s.mass * (0.27 * L) ** 2, s.mass * (0.38 * B) ** 2);
    this.roll = RHO * G * this.columns.reduce((a, c) => a + c.area * c.x * c.x, 0);
  }

  /** Put somewhere, still, floating. */
  put(x: number, z: number, yaw: number): void {
    this.rot.setFromAxisAngle(W.set(0, 1, 0), yaw); this.vel.set(0, 0, 0); this.spin.set(0, 0, 0); this.engine = this.drive = this.revs = 0; this.helm.throttle = this.helm.steer = 0; this.left = 0;
    this.pos.set(x, this.water.surface(x, z) + this.up - (this.s.sits ?? 0), z).add(W.set(0, 0, this.along).applyQuaternion(this.rot));
    for (const c of this.columns) c.rate = NaN;
    this.fends.length = 0; this.slam = this.knock = this.aground = 0; this.sense();
  }
  /** Set off from how it's drawn lying at its berth: no jump. */
  from(at: THREE.Vector3, rot: THREE.Quaternion, vy = 0): void { this.put(at.x, at.z, 0); this.rot.copy(rot); this.pos.copy(at).add(W.set(0, this.up, this.along).applyQuaternion(rot)); this.vel.set(0, vy, 0); this.sense(); }
  /** the frame's origin: the still waterline, amidships */
  origin(out: THREE.Vector3): THREE.Vector3 { return out.set(0, -this.up, -this.along).applyQuaternion(this.rot).add(this.pos); }
  get yaw(): number { const f = this.fwd; return Math.atan2(f.x, f.z); }
  get speed(): number { return Math.hypot(this.vel.x, this.vel.z); }
  /** its bow up, and its left side up, rad */
  get pitch(): number { return Math.asin(clamp(this.fwd.y, -1, 1)); }
  get heel(): number { return Math.asin(clamp(this.port.y, -1, 1)); }

  /** On by `dt` s; the share of a step left over (0 … 1), for drawing between the last two. `each`: before every step. */
  update(dt: number, each?: () => void): number {
    this.left = Math.min(this.left + dt, 0.25);
    while (this.left >= STEP) { this.left -= STEP; each?.(); this.step(STEP); }
    return this.left / STEP;
  }

  private sense(): void { this.fwd.set(0, 0, 1).applyQuaternion(this.rot); this.port.set(1, 0, 0).applyQuaternion(this.rot); const f = this.fwd, h = Math.hypot(f.x, f.z) || 1; this.ahead = (this.vel.x * f.x + this.vel.z * f.z) / h; this.aside = (this.vel.x * f.z - this.vel.z * f.x) / h; this.turning = this.spin.y; }
  private push(f: THREE.Vector3, r: THREE.Vector3): void { this.force.add(f); this.torque.x += r.y * f.z - r.z * f.y; this.torque.y += r.z * f.x - r.x * f.z; this.torque.z += r.x * f.y - r.y * f.x; }

  private step(dt: number): void {
    const s = this.s, m = s.mass, weight = m * G; this.sense();
    const f = this.fwd, h = Math.hypot(f.x, f.z) || 1, fx = f.x / h, fz = f.z / h, u = this.ahead, fast = Math.abs(u);
    this.force.set(0, -weight, 0); this.torque.set(0, 0, 0);
    // ---- the engine and what it's steered by take a moment ----
    const ask = this.running ? clamp(this.helm.throttle, -1, 1) : 0;
    this.engine += (ask - this.engine) * (1 - Math.exp(-dt / (Math.sign(ask) * this.engine < -0.02 ? s.spool * 0.6 : s.spool)));
    this.drive += clamp(clamp(this.helm.steer, -1, 1) - this.drive, -dt * 2.6, dt * 2.6);
    // ---- the water it lies on ----
    // (a short sea met fast isn't ridden up and down every bit of: the hull goes through the tops of it)
    const through = 1 - s.cuts * sat((fast - 1.5) / Math.max(3.5, s.top * 0.34)), x = s.hump ? fast / s.hump : 0, x2 = x * x;
    const lifts = s.hump ? s.plane * weight * Math.min(1.35, (u > 0 ? u : 0) ** 2 / (s.top * 0.62) ** 2) : 0;
    let wet = 0, held = 0, under = 99, nWet = 0, dryAt = 0;
    for (const c of this.columns) {
      R.set(c.x, c.y - this.up, c.z - this.along).applyQuaternion(this.rot);
      const px = this.pos.x + R.x, py = this.pos.y + R.y, pz = this.pos.z + R.z, there = this.water.surface(px, pz), top = there * through;
      if (Number.isNaN(c.rate)) { c.was = top; c.rate = 0; }
      const rate = clamp((top - c.was) / dt, -2, 2); c.rate += (rate - c.rate) * 0.35; c.was = top;
      const d = top - py, vy = this.vel.y + this.spin.z * R.x - this.spin.x * R.z, sink = vy - c.rate;
      const fill = d <= 0 ? 0 : d < c.vee ? (d * d) / (2 * c.vee) : Math.min(d, s.draft + s.rail) - c.vee / 2, soak = clamp(d / c.vee, 0, 1);
      if (soak > 0 && c.wet <= 0 && sink < -1) this.slam = Math.max(this.slam, -sink);
      c.wet = soak; nWet += c.share * soak; wet += fill * c.area;
      let up = RHO * G * c.area * fill;
      // (the water it moves aside coming down or going up through it: a boat doesn't bob on and on)
      up -= c.share * m * (s.hump ? 8.5 : 2.6) * sink * soak;
      if (lifts > 0 && soak > 0 && c.z < s.length * 0.3) {
        // carried by its speed: by how steeply it meets the water, less as it rises off it
        const steep = clamp(this.pitch + 0.055 - sink / Math.max(fast, 4), -0.02, 0.24) / 0.09;
        up += lifts * c.share * 1.28 * steep * Math.min(1, soak * 1.3);
      }
      // (no water over the sand, none under the hull)
      const bed = this.water.bed(px, pz), some = clamp((there - bed) / 0.22 + 0.25, 0, 1);
      F.set(0, clamp(up * some, -c.share * weight * 0.8, c.share * weight * 1.9), 0); this.push(F, R);
      // the ground
      // (by the hull's own bottom, not by what floats it: its forefoot's well clear of the sand its keel lies on, so it lies on that along its
      // length, and out of the water it goes over on its side a little)
      R.set(c.x, c.floor - this.up, c.z - this.along).applyQuaternion(this.rot); const deep = bed - (this.pos.y + R.y); c.bed = bed; under = Math.min(under, -deep); dryAt += c.share * clamp((bed - there + 0.15) / 0.3, 0, 1);
      if (deep > 0) {
        const n = clamp(c.share * m * (deep * 210 - 13 * Math.min(0, vy)), 0, c.share * weight * 7), vx = this.vel.x + this.spin.y * R.z - this.spin.z * R.y, vz = this.vel.z + this.spin.x * R.y - this.spin.y * R.x, v = Math.hypot(vx, vz);
        // (backed off it, it comes: whoever's aboard has shifted their weight aft)
        // (and sand that's out of the water holds harder than what's awash)
        const off = ask < -0.2 && u < 0.6, dry = off ? 0 : clamp((bed - there + 0.12) / 0.4, 0, 1), rub = (0.42 + 0.75 * dry + 0.35 * (this.water.rock?.(px, pz) ?? 0)) * (off ? 0.3 : 0.55 + 0.45 * sat(v / 5)) * Math.min(n, c.share * weight * 1.1) * Math.min(1, v / 0.35);
        F.set(v > 1e-4 ? (-vx / v) * rub : 0, n, v > 1e-4 ? (-vz / v) * rub : 0); this.push(F, R); held += (c.share * n) / (c.share * weight);
      }
    }
    this.wet = wet / (m / RHO); this.under = under; this.aground += (clamp(held / this.columns.length * 3, 0, 1) - this.aground) * Math.min(1, dt * 8);
    this.soak += (Math.min(1, nWet * 1.9) - this.soak) * Math.min(1, dt * 5); const inIt = this.soak;
    // ---- its way through it ----
    if (inIt > 0) {
      const t = fast / s.top, shoal = 1 + 0.8 * Math.exp(-Math.max(0, under) / (s.draft * 0.9));
      // (up its own wave, over it, and then the water dragging along its bottom, more and more)
      let drag = s.hump ? 0.062 * x2 * Math.exp(1 - x2) + 0.05 * (1 - Math.exp(-x2)) + (this.most - 0.05) * t * t : this.most * (0.42 * t * t + 0.58 * t ** 6);
      drag = weight * drag * shoal * inIt + m * 0.035 * fast * inIt;
      if (u < 0) drag *= 2.2;
      // (with next to nothing under it, it drags the water along the bottom with it)
      drag += weight * Math.min(0.26, s.push * 0.5) * Math.exp(-Math.max(0, under) / 0.45) * Math.tanh(fast / 4) * inIt;
      F.set(fx * -Math.sign(u) * drag, 0, fz * -Math.sign(u) * drag); this.force.add(F);
      // sideways: the hull holding its line at its bow and its stern
      for (const [z, part] of [[0.28, 0.485], [-0.3, 0.515]] as const) {
        const rz = z * s.length, v = this.aside + this.turning * rz, most = part * s.hold * weight, hold = part * m * (s.grip * fast + 0.55) * v, n = -Math.tanh(hold / most) * most * inIt;
        F.set(fz * n, 0, -fx * n); R.set(fx * rz, 0, fz * rz); this.push(F, R);
      }
      this.torque.y -= this.inertia.y * (s.steady[0] + s.steady[1] * fast) * this.turning * inIt;
      // over its own wave the stern sits down in the trough of it
      if (s.hump && u > 0) { const q = weight * s.length * 0.92 * s.squat * (x2 * Math.exp(1 - x2) * clamp(this.engine * 1.4 + 0.2, 0, 1) + 0.42 * this.planing); this.torque.x -= this.port.x * q; this.torque.z -= this.port.z * q; }
      // and it leans in the turn
      const g = clamp((u * this.turning) / G, -1.1, 1.1), firm = this.roll * (s.hump ? 0.25 + 0.75 * this.planing : 1), far = Math.max(0, Math.abs(this.heel) - (s.hump ? 0.3 : 0.45)), nose = Math.max(0, Math.abs(this.pitch) - 0.32);
      this.torque.addScaledVector(f, (firm * (-s.lean * g - (s.hump ? this.heel : 0)) - Math.sign(this.heel) * far * (s.hump ? 14 : 5) * this.roll) * inIt);
      // (a light one whose crew shift their weight before it goes too far: it never goes over)
      if (nose > 0) this.torque.addScaledVector(this.port, Math.sign(this.pitch) * nose * 5 * this.roll * inIt);
      // what's left of a roll, a pitch
      const about = this.spin.dot(f); this.torque.addScaledVector(f, -about * this.inertia.z * (s.hump ? 4.6 : 3.2) * inIt); const nod = this.spin.dot(this.port); this.torque.addScaledVector(this.port, -nod * this.inertia.x * (s.hump ? 4.6 : 1.4) * inIt);
    }
    // ---- a beach ----
    // (the water shoals and its own wave piles up under it: heading straight for sand it's slowed over the last of the water, as late as it can
    // be without a jolt, to a pace its bow rides up at; steered away in time, never. What's up on dry sand digs in, the more of it the harder)
    if (fast > 3) {
      const wx = this.vel.x / fast, wz = this.vel.z / fast, nose = s.length * 0.5; if (--this.lookN <= 0) { this.lookN = 8; this.shoreAt = this.sandAhead(wx, wz, nose, (fast * fast) / 10 + 3); } else this.shoreAt -= fast * dt;
      const soft = 1.62 * s.length, a = clamp((fast * fast - soft) / (2 * Math.max(0.4, this.shoreAt)), 0, 15), k = m * a * sat((a - 5) / 3); if (k > 0) { F.set(-wx * k, 0, -wz * k); this.force.add(F); }
    }
    if (dryAt > 0 && fast > 1e-4) { const k = (weight * (ask < -0.2 && u < 0.6 ? 0.1 : 1.5) * dryAt * Math.min(1, fast / 0.4)) / fast; F.set(-this.vel.x * k, 0, -this.vel.z * k); this.force.add(F); }
    // (run up on the sand, it's shoved off with a foot over the side: the screw alone, out of the water, wouldn't)
    if (ask < -0.2 && this.aground > 0.02 && u > -2) { const q = weight * 0.26 * Math.min(1, this.aground * 8) * Math.min(1, 2 + u) * -ask; F.set(-fx * q, 0, -fz * q); this.force.add(F); }
    // ---- the screw (or the jet): as long as it's in the water ----
    R.set(0, s.drive.y - this.up, s.drive.z - this.along).applyQuaternion(this.rot);
    { const px = this.pos.x + R.x, pz = this.pos.z + R.z, there = this.water.surface(px, pz) * through, y = Math.min(there - (this.pos.y + R.y), there - this.water.bed(px, pz) - 0.1); this.bite += ((y > 0.06 ? 1 : y > -0.1 ? (y + 0.1) / 0.16 : 0) - this.bite) * Math.min(1, dt * 14); }
    { const e = this.engine, back = e < 0, t = clamp(back ? -u / (s.top * 0.35) : u / s.top, 0, 1.2), pull = weight * s.push * (back ? s.astern : 1) * Math.sign(e) * Math.abs(e) ** 1.25 * (1 - s.fade * t) * this.bite;
      F.set(fx * pull, 0, fz * pull); R.y *= 0.35; this.push(F, R);
      // whoever's steering puts the stern over as much as the turn they're after takes, no more: as hard round as the boat can hold at this
      // speed. The stern's what's pushed, out of the turn; and only by a stream of water past the drive: its own, or the boat's way
      const flow = clamp(Math.abs(e) * 1.6 * this.bite + s.rudder * (u / (s.top * 0.35)) ** 2, 0, 1), way = u < -0.25 || (e < -0.15 && u < 0.4) ? -1 : 1;
      const want = way * this.drive * Math.min(s.turn[0] * (0.4 + 0.6 * sat(fast / (s.top * 0.2))), (s.turn[1] * G) / Math.max(1, fast));
      const by = clamp(this.inertia.y * 3.6 * (want - this.turning) - this.torque.y, -this.inertia.y * s.turn[2], this.inertia.y * s.turn[2]) * flow * inIt * Math.min(1, Math.abs(this.drive) * 6), arm = s.drive.z - this.along;
      F.set((fz * by) / arm, 0, (-fx * by) / arm); R.set(fx * arm, 0, fz * arm); this.push(F, R); }
    // ---- against something solid: pushed off it, softly at first ----
    let ax = 0, az = 0; for (const e of this.fends) {
      R.set(e.x - this.pos.x, clamp(e.y - this.pos.y, -0.3, 0.3), e.z - this.pos.z);
      const vx = this.vel.x + this.spin.y * R.z - (e.vx ?? 0), vz = this.vel.z - this.spin.y * R.x - (e.vz ?? 0), into = -(vx * e.nx + vz * e.nz), n = clamp(m * (e.deep * 46 + Math.max(0, into) * 7.5), 0, m * 52);
      if (e.gap) { const a = clamp((into * into - 0.6) / (2 * e.gap), 0, 20); if (into > 0) { F.set(e.nx * a * m, 0, e.nz * a * m); this.force.add(F); } continue; }
      ax += e.nx; az += e.nz; if (into > 0.4) this.knock = Math.max(this.knock, into);
      const rx = vx + e.nx * into, rz = vz + e.nz * into, v = Math.hypot(rx, rz), rub = 0.07 * n * Math.min(1, v / 0.4);
      F.set(e.nx * n - (v > 1e-4 ? (rx / v) * rub : 0), 0, e.nz * n - (v > 1e-4 ? (rz / v) * rub : 0)); this.push(F, R);
    }
    // (Steered away from what it lies along, its bow's shoved off it: a long keel can't swing its stern into a pier to turn from one.)
    if (ax || az) { const l = Math.hypot(ax, az); this.offX = ax / l; this.offZ = az / l; this.offT = 1.6; } else this.offT = Math.max(0, this.offT - dt);
    if (this.offT > 0 && Math.abs(this.helm.throttle) > 0.1 && this.speed < 4) {
      const c = Math.cos(this.yaw), q = Math.sin(this.yaw), away = this.helm.steer * (c * this.offX - q * this.offZ); if (away > 0.15) { const k = 0.32 * m * away * Math.min(1, this.offT); F.set(this.offX * k, 0, this.offZ * k); R.set(q * s.length * 0.36, 0, c * s.length * 0.36); this.push(F, R); }
    }
    // ---- its lines, or its anchor ----
    if (this.anchor) {
      const a = this.anchor, o = this.origin(V), w = 0.9, off = Math.atan2(Math.sin(a.yaw - this.yaw), Math.cos(a.yaw - this.yaw));
      this.force.x += m * (w * w * clamp(a.x - o.x, -2, 2) - 2 * w * this.vel.x); this.force.z += m * (w * w * clamp(a.z - o.z, -2, 2) - 2 * w * this.vel.z);
      this.torque.y += this.inertia.y * (0.5 * off - 1.4 * this.turning);
    }
    // ---- on it goes ----
    this.vel.addScaledVector(this.force, dt / m); this.pos.addScaledVector(this.vel, dt);
    Q.copy(this.rot).conjugate(); V.copy(this.torque).applyQuaternion(Q); V.set(V.x / this.inertia.x, V.y / this.inertia.y, V.z / this.inertia.z).applyQuaternion(this.rot); this.spin.addScaledVector(V, dt).multiplyScalar(Math.exp(-dt * 0.12));
    const w = this.spin.length(); if (w > 1e-7) this.rot.premultiply(Q.setFromAxisAngle(V.copy(this.spin).divideScalar(w), w * dt)).normalize();
    this.planing += ((s.hump ? sat((u - s.hump * 1.05) / (s.hump * 0.9)) : 0) - this.planing) * Math.min(1, dt * 3);
    const spin = this.running ? Math.abs(this.engine) * (0.55 + 0.45 * Math.min(1, fast / s.top)) + (1 - this.bite) * 0.45 * Math.abs(this.engine) : 0; this.revs += (Math.min(1, spin) - this.revs) * Math.min(1, dt * 9);
    this.sense();
  }
  /** how far on the water ends, past the bow (1e9: not within `far`) */
  private sandAhead(wx: number, wz: number, nose: number, far: number): number {
    const at = (d: number): boolean => this.water.bed(this.pos.x + wx * (nose + d), this.pos.z + wz * (nose + d)) > -0.12;
    for (let d = 0; d < far; d += 3) if (at(d)) { let lo = Math.max(0, d - 3), hi = d; for (let k = 0; k < 4; k++) { const q = (lo + hi) / 2; if (at(q)) hi = q; else lo = q; } return hi; }
    return 1e9;
  }
  /** the drag at its top speed (its push's what it is there), times its weight */
  private get most(): number { return this.s.push * (1 - this.s.fade) - (0.035 * this.s.top) / G; }
}
