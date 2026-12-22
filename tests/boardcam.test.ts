import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { approachSpot, boardingScript, newSample, type BoardScript, type Cabin, type Person } from "../src/engine/animation/Boarding";
import { FollowCamera } from "../src/engine/core/FollowCamera";
import { heldPush, pushedAway } from "../src/engine/vehicle/logic";
import { ChaseCam, drivingShare, type Outside } from "../src/playground/drive/ChaseCam";

/**
 * The camera getting in, driving and getting out (playground/drive/ChaseCam.ts), handed over from and
 * back to the walking camera (engine/core/FollowCamera.ts): the look the player's all the way, and no
 * jump anywhere. Played here as Drive.ts plays it, frame by frame, with no screen.
 */

const LC: Cabin = {
  style: "door", side: 0.96, hip: [0.44, 0.96, -0.04], feet: [0.44, 0.62, 0.73], sill: 0.67, top: 1.79, roof: 1.77,
  door: { hinge: [0.95, 0, 0.9], angle: -THREE.MathUtils.degToRad(65), handleOut: [0.99, 1.16, 0.01], gripIn: [0.77, 1.21, 0.31], reach: 0.6 },
};
const ME: Person = { pelvis: 0.985, ankle: 0.106, stance: 0.144 };
const BODY: Outside = { length: 4.98, width: 2, top: 1.96, mid: 0 };
const TALL = 1.8, CHASE = { distance: 7.6, height: 2.6 };

type Phase = "approach" | "in" | "drive" | "out" | "walk";
interface Shown { phase: Phase; pos: THREE.Vector3; dir: THREE.Vector3; fov: number; yaw: number }

/** the car (standing, then driven off if `go`), the player walking up, getting in, sitting, getting out and walking off */
class Play {
  readonly camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 1000);
  readonly follow = new FollowCamera(this.camera);
  readonly chase = new ChaseCam(this.camera);
  readonly car = { at: new THREE.Vector3(40, 0, -12), yaw: 0.7 };
  phase = "approach" as Phase;
  t = 0;
  speed = 0;
  private script: BoardScript | null = null;
  private readonly me = new THREE.Vector3();
  private readonly s = newSample();
  looked = false;

  constructor(readonly o: { floor?: (x: number, z: number) => number; from?: number; pitch?: number; cast?: (f: THREE.Vector3, d: THREE.Vector3, far: number) => number | null; pull?: number } = {}) {
    const a = approachSpot(LC);
    this.me.copy(this.world(a.at[0] + 1.6, a.at[1] - 0.6));
    this.me.y = this.floor(this.me.x, this.me.z);
    this.follow.yaw = this.car.yaw + Math.PI + (o.from ?? -Math.PI / 2);
    this.follow.pitch = o.pitch ?? 0.22;
    this.follow.update(0, this.me, TALL, [], this.floor);
  }

  readonly floor = (x: number, z: number) => this.o.floor?.(x, z) ?? 0;

  private world(x: number, z: number): THREE.Vector3 {
    const { at, yaw } = this.car, c = Math.cos(yaw), s = Math.sin(yaw);
    return new THREE.Vector3(at.x + x * c + z * s, at.y, at.z - x * s + z * c);
  }

  /** the player's look this frame, as Drive.steer and the game hand it on */
  look(dx: number, dy: number, zoom = 0): void {
    if (dx || dy) this.looked = true;
    if (this.phase === "approach" || this.phase === "walk") { this.follow.turn(dx, dy); this.follow.zoomBy(zoom); return; }
    this.chase.turn(dx, dy, zoom);
    if (this.phase !== "drive") this.follow.zoomBy(zoom);
  }

  frame(dt: number): Shown {
    this.t += dt;
    const a = approachSpot(LC), door = this.world(...a.at);
    if (this.phase === "approach") {
      const d = Math.hypot(door.x - this.me.x, door.z - this.me.z), step = Math.min(d, 1.3 * dt);
      this.me.lerp(door.setY(this.me.y), d > 1e-6 ? step / d : 1);
      if (d < 0.3) {
        this.script = boardingScript(LC, "in", ME, { at: [a.at[0] + 0.1, 0, a.at[1] - 0.05], yaw: a.yaw + 0.4 });
        this.phase = "in";
        this.t = 0;
        this.chase.takeOver(this.follow.view(), this.car.yaw, 0.5, this.looked);
      }
    } else if ((this.phase === "in" || this.phase === "out") && this.t >= this.script!.total) this.end();
    if (this.phase === "drive" && this.speed) {
      this.car.at.x += Math.sin(this.car.yaw) * this.speed * dt;
      this.car.at.z += Math.cos(this.car.yaw) * this.speed * dt;
    }
    this.car.at.y = this.floor(this.car.at.x, this.car.at.z);
    this.me.y = this.floor(this.me.x, this.me.z);
    if (this.phase === "approach" || this.phase === "walk") this.follow.update(dt, this.me, TALL, [], this.floor);
    else {
      const b = this.phase === "drive" ? null : this.script!;
      let board = null;
      if (b) {
        b.sample(this.t, this.s);
        board = { at: this.world(this.s.body.x, this.s.body.z), over: drivingShare(b.way, this.t, b.total), ...this.follow.framing(TALL) };
      }
      this.chase.update(dt, this.car.at, this.car.yaw, this.speed, CHASE.distance, CHASE.height, this.o.cast ?? (() => null), this.floor, BODY, board);
    }
    this.camera.updateMatrixWorld();
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    return { phase: this.phase, pos: this.camera.position.clone(), dir, fov: this.camera.fov, yaw: Math.atan2(dir.x, dir.z) };
  }

  /** the end of getting in or out (reached, or skipped to: as Drive does it) */
  end(skipped = false): void {
    if (this.phase === "in") { if (skipped) this.chase.hold(); this.phase = "drive"; this.t = 0; return; }
    const o = this.script!.outside;
    this.me.copy(this.world(o.at[0], o.at[2]));
    this.phase = "walk";
    this.t = 0;
    this.follow.takeOver(this.chase.view());
  }

  out(): void {
    this.script = boardingScript(LC, "out", ME);
    this.phase = "out";
    this.t = 0;
    this.chase.begin();
  }
}

/** the whole of it at `fps`: in, sat a while, out, stood a while */
function whole(fps: number, o: ConstructorParameters<typeof Play>[0] = {}): Shown[] {
  const p = new Play(o), dt = 1 / fps, out: Shown[] = [];
  while (p.phase !== "drive") out.push(p.frame(dt));
  for (let t = 0; t < 1.5; t += dt) out.push(p.frame(dt));
  p.out();
  while ((p.phase as Phase) !== "walk") out.push(p.frame(dt));
  for (let t = 0; t < 1.5; t += dt) out.push(p.frame(dt));
  return out;
}

const turned = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** the fastest it moves (m/s) and turns (rad/s), the biggest change of either from one frame to the next, and of the field of view (°/s) */
function pace(shots: Shown[], fps: number) {
  let v = 0, w = 0, dv = 0, dw = 0, f = 0, last: { v: THREE.Vector3; w: number } | null = null;
  for (let i = 1; i < shots.length; i++) {
    const a = shots[i - 1]!, b = shots[i]!, vel = b.pos.clone().sub(a.pos).multiplyScalar(fps), turn = a.dir.angleTo(b.dir) * fps;
    v = Math.max(v, vel.length()); w = Math.max(w, turn); f = Math.max(f, Math.abs(b.fov - a.fov) * fps);
    if (last) { dv = Math.max(dv, last.v.distanceTo(vel)); dw = Math.max(dw, Math.abs(last.w - turn)); }
    last = { v: vel, w: turn };
  }
  return { v, w, dv, dw, f };
}

describe("the camera from walking up to a car to driving it, and out again", () => {
  it("never jumps with the look left alone, at 60 or 20 frames a second, from any side", () => {
    for (const fps of [60, 20]) for (const from of [-Math.PI / 2, -0.3, -2.6, 1.4, 2.7]) for (const pitch of [0.22, -0.3, 1.1]) {
      const m = pace(whole(fps, { from, pitch }), fps), what = `${fps} fps from ${from}, ${pitch}`;
      // it drifts and draws back: no faster than an operator would, and no change of pace in a frame
      // like a cut's (a jump of 10 cm would be 6 m/s at 60 fps)
      expect(m.v, `${what}: speed`).toBeLessThan(5);
      // (looking up from low over the car's far side, it has to climb over the car)
      expect(m.dv, `${what}: change of speed`).toBeLessThan((fps === 60 ? 0.35 : 0.7) + (pitch < 0 ? 1.4 : 0));
      expect(m.w, `${what}: turning`).toBeLessThan(1.6);
      expect(m.dw, `${what}: change of turning`).toBeLessThan((fps === 60 ? 0.06 : 0.12) + (pitch < 0 ? 0.4 : 0));
      expect(m.f, `${what}: field of view`).toBeLessThan(12);
    }
  });

  it("starts at exactly what the walking camera showed", () => {
    const p = new Play({ from: -1.2, pitch: 0.4 });
    let last = p.frame(1 / 60), now = last;
    while (now.phase !== "in") { last = now; now = p.frame(1 / 60); }
    // (the player walking on at 1.3 m/s meanwhile: 2 cm a frame, and it with them)
    expect(now.pos.distanceTo(last.pos)).toBeLessThan(0.025);
    expect(now.dir.angleTo(last.dir)).toBeLessThan(0.01);
    expect(now.fov).toBeCloseTo(last.fov, 1);
  });

  it("the look turns it by the same amount as driving, at once, in every phase, and it stays where it's put", () => {
    const dt = 1 / 60, turn = 0.21;
    const at = (phase: Phase, t: number) => {
      const p = new Play();
      for (let n = 0; n < 5000; n++) {
        if (p.phase === "drive" && phase === "out") p.out();
        if (p.phase === "drive" && phase === "walk") { p.out(); p.end(true); }
        if (p.phase === phase && p.t >= t) return p;
        p.frame(dt);
      }
      throw new Error(phase);
    };
    for (const [phase, times] of [["drive", [1]], ["approach", [0.2]], ["in", [0.1, 0.8, 1.6, 2.4, 3.2]], ["out", [0.1, 1, 2, 3]], ["walk", [0.1, 0.8]]] as [Phase, number[]][]) for (const t of times) {
      const a = at(phase, t), b = at(phase, t);
      // (the same but for the look: how far it's turned is the look's doing)
      a.looked = b.looked = true;
      a.look(1e-9, 0); b.look(turn, 0);
      const fa = a.frame(dt), fb = b.frame(dt);
      expect(turned(fa.yaw, fb.yaw), `${phase} at ${t}`).toBeCloseTo(-turn, 2);
      // left there: it stays, to the end of getting in or out and on (standing)
      let ga = fa, gb = fb;
      for (let i = 0; i < 240; i++) { ga = a.frame(dt); gb = b.frame(dt); }
      expect(turned(ga.yaw, gb.yaw), `${phase} at ${t}, 4 s on`).toBeCloseTo(-turn, 1);
    }
  });

  it("once the player's looked round it isn't moved for them; left alone from the far side, it drifts gently round to the driver's", () => {
    const run = (from: number, touch: boolean) => {
      const p = new Play({ from });
      let first = NaN, now: Shown;
      do { now = p.frame(1 / 60); } while (p.phase !== "in");
      if (touch) p.look(0.01, 0);
      first = now.yaw;
      while (p.phase === "in") now = p.frame(1 / 60);
      return { turned: turned(first, now.yaw), behind: turned(p.car.yaw, now.yaw) };
    };
    // from over the bonnet's far side (looking from the passenger's side)
    const far = run(1.4, false);
    expect(Math.abs(far.turned)).toBeGreaterThan(0.6);
    expect(Math.abs(run(1.4, true).turned + 0.01)).toBeLessThan(0.03);
    // from where the door's in view, it stays about there
    expect(Math.abs(run(-1, false).turned)).toBeLessThan(0.35);
  });

  it("zooms at once getting in, and keeps the zoom", () => {
    const d = (zoom: number) => {
      const p = new Play();
      while (p.phase !== "in") p.frame(1 / 60);
      p.look(0, 0, zoom);
      for (let i = 0; i < 40; i++) p.frame(1 / 60);
      const near = p.camera.position.distanceTo(p.car.at);
      while ((p.phase as Phase) !== "drive" || p.t < 1.5) p.frame(1 / 60);
      return [near, p.camera.position.distanceTo(p.car.at)] as const;
    };
    const a = d(0), b = d(2);
    expect(b[0]).toBeGreaterThan(a[0] + 0.4);
    expect(b[1]).toBeGreaterThan(a[1] + 1.2);
  });

  it("skipping to the end glides over: no jump", () => {
    for (const fps of [60, 20]) for (const at of [0.3, 1.5, 3]) {
      const p = new Play(), dt = 1 / fps, shots: Shown[] = [];
      while (p.phase !== "in" || p.t < at) shots.push(p.frame(dt));
      p.end(true);
      for (let t = 0; t < 1.2; t += dt) shots.push(p.frame(dt));
      p.out();
      while (p.t < at) shots.push(p.frame(dt));
      p.end(true);
      for (let t = 0; t < 1.2; t += dt) shots.push(p.frame(dt));
      const m = pace(shots, fps);
      // (4 m further back in 0.7 s: brisk, but a glide)
      expect(m.v, `${fps} at ${at}`).toBeLessThan(16);
      expect(m.dv, `${fps} at ${at}`).toBeLessThan(fps === 60 ? 0.9 : 2.7);
    }
  });

  it("drives off with no jerk, coming round behind by degrees", () => {
    const p = new Play({ from: -1.3 }), dt = 1 / 60, shots: Shown[] = [];
    while (p.phase !== "drive") p.frame(dt);
    for (let t = 0; t < 6; t += dt) { p.speed = Math.min(15, t * 4); shots.push(p.frame(dt)); }
    const m = pace(shots, 60);
    expect(m.dw).toBeLessThan(0.12);
    expect(m.w).toBeLessThan(1.6);
    expect(Math.abs(turned(p.car.yaw, shots[shots.length - 1]!.yaw))).toBeLessThan(0.15);
  });

  it("stays over the ground (a slope, a bank beside it) and out of the car's body, however it's turned", () => {
    const floor = (x: number, z: number) => 0.12 * (x - 40) + (z > -10 ? Math.min(1.6, (z + 10) * 0.8) : 0);
    for (const [dx, dy] of [[0.06, -0.02], [-0.05, 0.01], [0.09, 0], [0.03, -0.05]] as const) {
      const p = new Play({ floor, pitch: -0.2 }), dt = 1 / 30;
      let outs = 0;
      const check = () => {
        p.look(dx, dy);
        const s = p.frame(dt);
        expect(s.pos.y - floor(s.pos.x, s.pos.z), s.phase).toBeGreaterThan(0.15);
        const c = Math.cos(p.car.yaw), n = Math.sin(p.car.yaw), x = s.pos.x - p.car.at.x, z = s.pos.z - p.car.at.z;
        const lx = x * c - z * n, lz = x * n + z * c;
        // (the walking camera, turned anyhow, may have been in it: out within half a second)
        if ((s.phase === "in" && p.t > 0.5) || s.phase === "out" || s.phase === "drive") {
          const inside = Math.abs(lx) < BODY.width / 2 && Math.abs(lz) < BODY.length / 2 && s.pos.y - p.car.at.y < BODY.top;
          expect(inside, `${s.phase} at ${p.t.toFixed(2)}`).toBe(false);
        }
        if (p.phase === "drive" && p.t > 1 && !outs++) p.out();
      };
      for (let i = 0; i < 420; i++) check();
    }
  });

  it("comes in before a wall behind it, by degrees, and never goes through it", () => {
    // (a wall across the far side of the player, 2 m off the car's side)
    const wall = (car: { at: THREE.Vector3; yaw: number }) => (f: THREE.Vector3, d: THREE.Vector3, far: number) => {
      const nx = Math.cos(car.yaw), nz = -Math.sin(car.yaw), at = (car.at.x + nx * 3.4) * nx + (car.at.z + nz * 3.4) * nz;
      const v = d.x * nx + d.z * nz, t = (at - f.x * nx - f.z * nz) / v;
      return v > 1e-6 && t > 0 && t < far ? t : null;
    };
    const car = { at: new THREE.Vector3(40, 0, -12), yaw: 0.7 };
    const p = new Play({ cast: wall(car), from: -Math.PI / 2 }), nx = Math.cos(0.7), nz = -Math.sin(0.7);
    while (p.phase !== "in") p.frame(1 / 60);
    const shots: Shown[] = [];
    while (p.phase === "in") {
      const s = p.frame(1 / 60);
      shots.push(s);
      if (p.t > 0.55) expect((s.pos.x - 40) * nx + (s.pos.z + 12) * nz, p.t.toFixed(2)).toBeLessThan(3.4);
    }
    expect(pace(shots, 60).dv).toBeLessThan(1.5);
  });
});

describe("changing your mind walking up to the door", () => {
  it("a push at the controls takes you back; one held from before the button doesn't, till it's let go or turned", () => {
    const none = heldPush(0, 0);
    expect(pushedAway(none, 0, 0)).toBe(false);
    expect(pushedAway(none, 0.1, 0.1)).toBe(false);
    expect(pushedAway(none, 0, 0.6)).toBe(true);
    // ran up to it with W held, pressed E: on it goes; still held: still on; let go and pressed again: back
    const w = heldPush(0, 1);
    expect(pushedAway(w, 0, 1)).toBe(false);
    expect(pushedAway(w, 0.3, 0.9)).toBe(false);
    expect(pushedAway(w, 0, 0)).toBe(false);
    expect(pushedAway(w, 0, 1)).toBe(true);
    // or turned away
    expect(pushedAway(heldPush(0, 1), 0, -1)).toBe(true);
    expect(pushedAway(heldPush(0, 1), 1, 0)).toBe(true);
  });
});
