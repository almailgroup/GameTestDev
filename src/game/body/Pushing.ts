import * as THREE from "three";
import type { Controls, Input } from "../../engine/core/Input";
import type { Player } from "../../engine/player/Player";
import type { ServiceCar } from "../../playground/drive/Drive";
import { T, type Text } from "../services/text";

/**
 * A car pushed by hand: square behind it (or in front) and facing it, both hands on it, and lean. It's slow to
 * get going and slow to stop, the stick's sideways turns its wheels, and it's hard work. Let go with the stick
 * pulled back, B, or by being out of breath.
 */
export interface PushWorld {
  input: Input; player: Player;
  toast: (t: string) => void;
  prompt: (key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null) => void;
  /** the cars stood about within `r` */
  cars: (x: number, z: number, r: number) => ServiceCar[];
  get: (id: number) => ServiceCar | null;
  hold: (id: number, on: boolean) => boolean;
  turn: (id: number) => THREE.Quaternion | null;
  carry: (id: number, at: { x: number; y: number; z: number }, turn: THREE.Quaternion, rolled: number, steer: number) => void;
  /** nothing against its leading end (`way` 1 its front, −1 its back) were it there */
  clear: (id: number, x: number, z: number, yaw: number, way: number) => boolean;
  ground: (x: number, z: number) => number | null;
  tire: (breath: number) => boolean;
  /** pushed another so many metres */
  pushed: (id: number, metres: number) => void;
}
/** m/s, flat out; how fast it's got there and how fast it's lost with nobody pushing, m/s² */
const FAST = 1.25, GAIN = 0.55, LOSE = 0.5;
/** the steepest: 15° */
const STEEP = Math.tan(15 * Math.PI / 180);
/** breath a second; how far off its end he stands, m; how far its wheels turn, and how fast */
const TIRES = 6, OFF = 0.55, LOCK = 0.42, WIND = 0.7;
const Q = new THREE.Quaternion(), E = new THREE.Euler();
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class Pushing {
  /** the one being pushed: `way` 1 from behind, −1 from in front */
  now: { id: number; way: 1 | -1; v: number; steer: number; yaw: number; up: number; length: number; t: number; set: boolean } | null = null;
  private look = 0;
  private still = 0;
  constructor(private readonly o: PushWorld) {}

  update(dt: number, real: number, free: boolean, ctl: Controls, move: { x: number; z: number }): { x: number; z: number; yaw: number } | null {
    const { o } = this, { player, input } = o, n = this.now, p = player.character.root.position;
    if (n) return this.push(dt, free, ctl, move);
    this.still = free && Math.hypot(player.move.vx, player.move.vz) < 0.3 ? this.still + real : 0;
    if ((this.look -= real) > 0) return null;
    this.look = 0.25;
    if (this.still < 0.7) { o.prompt("push", null); return null; }
    const h = player.move.heading;
    let best: { c: ServiceCar; way: 1 | -1 } | null = null, least = 1.15;
    for (const c of o.cars(p.x, p.z, 7)) {
      if (c.driven || Math.abs(c.speed) > 0.1 || c.up < 0.9 || c.deep > 0.2 || Math.abs(c.y - p.y) > 1.2) continue;
      const s = Math.sin(c.yaw), k = Math.cos(c.yaw), dx = p.x - c.x, dz = p.z - c.z, on = dx * s + dz * k, side = dx * k - dz * s, way = on < 0 ? 1 : -1;
      const off = Math.abs(on) - c.length / 2;
      if (off < 0 || off > least || Math.abs(side) > c.width * 0.32 || Math.cos(h - c.yaw) * way < 0.75) continue;
      best = { c, way }; least = off;
    }
    const b = best;
    o.prompt("push", b ? { text: T("Push the car", "ادفع السيارة"), at: () => player.character.root.position, r: 0.9, act: () => this.start(b.c, b.way) } : null);
    void input;
    return null;
  }

  private start(c: ServiceCar, way: 1 | -1): void {
    const { o } = this, g = o.ground(c.x, c.z);
    o.prompt("push", null);
    if (g === null || !o.hold(c.id, true)) return;
    this.now = { id: c.id, way, v: 0, steer: 0, yaw: c.yaw, up: c.y - g, length: c.length, t: 0, set: false };
    o.toast(o.input.lastDevice === "controller" ? "Left stick: push and steer. B: let go" : o.input.lastDevice === "touch" ? "Stick: push and steer. Pull back to let go" : "W: push, A and D: steer. S: let go");
  }

  /** Hands off it, and it's back on its own wheels. */
  stop(): void {
    const n = this.now;
    if (!n) return;
    this.now = null; this.still = 0;
    this.o.hold(n.id, false);
    this.o.player.kept = null;
    if (this.o.player.manners.doing === "brace") this.o.player.manners.drop();
  }

  private push(dt: number, free: boolean, ctl: Controls, move: { x: number; z: number }): { x: number; z: number; yaw: number } | null {
    const { o } = this, { player } = o, n = this.now!, c = o.get(n.id), p = player.character.root.position;
    const ax = Math.sin(n.yaw) * n.way, az = Math.cos(n.yaw) * n.way, on = move.x * ax + move.z * az, side = move.x * az - move.z * ax;
    if (!c || !free || ctl.jump || ctl.punch || ctl.crouch || o.input.padTapped("B") || o.input.tapped("KeyZ") || on < -0.45) { ctl.jump = ctl.punch = ctl.crouch = false; this.stop(); return null; }
    n.t += dt;
    const spot = (x: number, z: number) => ({ x: x - ax * (n.length / 2 + OFF), z: z - az * (n.length / 2 + OFF) }), at = spot(c.x, c.z), far = Math.hypot(at.x - p.x, at.z - p.z);
    const yaw = Math.atan2(ax, az);
    if (!n.set) {
      player.kept = at;
      n.set = far < 0.1 && Math.abs(wrap(yaw - player.move.heading)) < 0.25;
      if (!n.set && n.t > 2.5) this.stop();
      return { x: 0, z: 0, yaw };
    }
    if (dt <= 0) return { x: 0, z: 0, yaw };
    if (far > 1.1) { this.stop(); return null; }
    const m = player.manners;
    if (m.doing === "brace") m.keepOn(1); else if (!m.busy) m.start("brace", 1.5, undefined, 0.98);

    // ---- it: the hill's pull, his push, and what's in the way
    const half = n.length * 0.29, fx = Math.sin(n.yaw) * half, fz = Math.cos(n.yaw) * half;
    const a = o.ground(c.x + fx, c.z + fz), b = o.ground(c.x - fx, c.z - fz), tilt = a === null || b === null ? 0 : (a - b) / (2 * half), rise = tilt * n.way;
    let want = on > 0.25 ? FAST * Math.min(1, on) * Math.max(0, 1 - Math.max(0, rise) / STEEP) : 0;
    if (want && !o.tire(TIRES * dt)) { o.toast("Out of breath"); this.stop(); return null; }
    n.v += THREE.MathUtils.clamp(want - n.v, -LOSE * dt, GAIN * dt);
    n.steer += THREE.MathUtils.clamp(THREE.MathUtils.clamp(side * n.way, -1, 1) * LOCK - n.steer, -WIND * dt, WIND * dt);
    const ds = n.v * dt * n.way, turned = n.yaw + ds * Math.tan(n.steer) / (n.length * 0.58);
    const x = c.x + Math.sin(turned) * ds, z = c.z + Math.cos(turned) * ds, g = o.ground(x, z);
    // (a kerb, a wall, somebody's bumper: it stops there)
    if (Math.abs(ds) > 1e-6 && (g === null || Math.abs(g - (c.y - n.up)) > 0.11 || !o.clear(n.id, x, z, turned, n.way))) { n.v = 0; want = 0; }
    else {
      n.yaw = turned;
      const now = o.turn(n.id);
      Q.setFromEuler(E.set(-Math.atan(tilt), n.yaw, 0, "YXZ"));
      if (now) Q.copy(now.slerp(Q, 1 - Math.exp(-dt * 8)));
      const y = c.y + (g! + n.up - c.y) * (1 - Math.exp(-dt * 10));
      o.carry(n.id, { x, y, z }, Q, ds, n.steer);
      if (ds) o.pushed(n.id, Math.abs(ds));
    }
    // ---- him: along with it
    const to = spot(want || n.v > 0.02 ? x : c.x, want || n.v > 0.02 ? z : c.z), v = n.v;
    player.kept = { x: to.x, z: to.z, vx: ax * v, vz: az * v };
    return { x: ax * v / 1.2, z: az * v / 1.2, yaw };
  }
}
