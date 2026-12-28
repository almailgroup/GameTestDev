import * as THREE from "three";
import { Kit } from "../../../world/kit/Kit";
import type { ServiceCar } from "../../../playground/drive/Drive";
import type { Spot } from "../world";

/**
 * A recovery truck at work: it comes over the ground to the car (round in a half circle, so its tail's
 * to it), its rope's hooked on, the car's rolled back onto its wheels if it's off them, and drawn
 * after the truck to where it's wanted. There it's set down straight along the street. All of it's
 * moved by hand, along ways laid out beforehand: what a truck does in sand's no place for surprises.
 */
export interface CraneWorld {
  get(id: number): ServiceCar | null;
  hold(id: number, on: boolean): boolean;
  carry(id: number, at: { x: number; y: number; z: number }, turn: THREE.Quaternion, rolled?: number, steer?: number): void;
  /** the ground a wheel stands on there, about `y` (undefined: whatever's on top) */
  ground(x: number, z: number, y?: number): number;
}
/** how far behind the truck's tail the car's nose is, on the rope, m; the half circle's radius; the speeds, m/s; how long the car takes to be put on its wheels, s */
const ROPE = 3.4, TURN = 6, FAST = 9, TOW = 5.5, RIGHT = 2.6, HOOK = 1.3;
/** what's further than this to be taken isn't drawn there all the way: as soon as nobody sees, or by now, s */
const HAUL = 90, LONG = 24;
type Way = { pts: [number, number][]; cum: number[] };

const UP = new THREE.Vector3(0, 1, 0), F = new THREE.Vector3(), R = new THREE.Vector3(), N = new THREE.Vector3(), M = new THREE.Matrix4();
const smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

export function way(pts: [number, number][]): Way {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  return { pts, cum };
}
export function at(w: Way, m: number): { x: number; z: number; yaw: number } {
  const { pts, cum } = w;
  let i = 1;
  while (i < cum.length - 1 && cum[i]! < m) i++;
  const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!, l = cum[i]! - cum[i - 1]! || 1, t = Math.min(1.5, (m - cum[i - 1]!) / l);
  return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, yaw: Math.atan2(bx - ax, bz - az) };
}
/** a smooth way from one pose to another */
export function bend(a: Spot & { yaw: number }, b: Spot & { yaw: number }, n = 28): [number, number][] {
  const k = Math.hypot(b.x - a.x, b.z - a.z) * 0.9, out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, t2 = t * t, t3 = t2 * t, h0 = 2 * t3 - 3 * t2 + 1, h1 = t3 - 2 * t2 + t, h2 = 3 * t2 - 2 * t3, h3 = t3 - t2;
    out.push([h0 * a.x + h1 * k * Math.sin(a.yaw) + h2 * b.x + h3 * k * Math.sin(b.yaw), h0 * a.z + h1 * k * Math.cos(a.yaw) + h2 * b.z + h3 * k * Math.cos(b.yaw)]);
  }
  return out;
}

export class Crane {
  over = false;
  private stage: "come" | "hook" | "right" | "tow" | "set" = "come";
  private t = 0;
  private s = 0;
  private v = 0;
  private way: Way;
  private readonly towed: { x: number; z: number; yaw: number; tail: boolean };
  private readonly rope: THREE.Mesh;
  private readonly lamp: THREE.Mesh;
  private readonly truck: { yaw: number; len: number; wid: number; h: number; q: THREE.Quaternion; p: THREE.Vector3 };
  private readonly car: { len: number; wid: number; h: number; from: THREE.Quaternion; y0: number; q: THREE.Quaternion; p: THREE.Vector3 };
  private readonly to: Spot & { yaw: number };

  constructor(private readonly o: CraneWorld, private readonly scene: THREE.Scene, private readonly truckId: number, private readonly carId: number, to: Spot & { yaw: number }, pose: { car: THREE.Quaternion },
    private readonly hidden: (x: number, z: number) => boolean, private readonly done: () => void) {
    const t = o.get(truckId)!, c = o.get(carId)!;
    o.hold(truckId, true); o.hold(carId, true);
    this.truck = { yaw: t.yaw, len: t.length, wid: t.width, h: t.height, q: new THREE.Quaternion(), p: new THREE.Vector3(t.x, t.y, t.z) };
    this.car = { len: c.length, wid: c.width, h: c.height, from: pose.car.clone(), y0: c.y, q: pose.car.clone(), p: new THREE.Vector3(c.x, c.y, c.z) };
    // (drawn out toward where it's to go, or back the way the truck came if that's close by)
    const far = Math.hypot(to.x - c.x, to.z - c.z) > 6 ? to : t, ux = far.x - c.x, uz = far.z - c.z, l = Math.hypot(ux, uz) || 1, u = Math.atan2(ux / l, uz / l);
    const back = c.length / 2 + ROPE + t.length / 2, ex = c.x + Math.sin(u) * back, ez = c.z + Math.cos(u) * back;
    // (the half circle on the side the truck comes from)
    const side = (t.x - c.x) * Math.cos(u) - (t.z - c.z) * Math.sin(u) >= 0 ? 1 : -1, nx = Math.cos(u) * side, nz = -Math.sin(u) * side;
    const start = { x: ex + nx * TURN * 2, z: ez + nz * TURN * 2, yaw: u + Math.PI };
    const pts = Math.hypot(start.x - t.x, start.z - t.z) > 3 ? bend(t, start) : [[t.x, t.z] as [number, number]];
    for (let i = 1; i <= 14; i++) { const a = i / 14 * Math.PI, cx = ex + nx * TURN, cz = ez + nz * TURN; pts.push([cx + (nx * Math.cos(a) - Math.sin(u) * Math.sin(a)) * TURN, cz + (nz * Math.cos(a) - Math.cos(u) * Math.sin(a)) * TURN]); }
    this.way = way(pts);
    // (by whichever end's nearer the truck)
    const tail = Math.sin(c.yaw) * Math.sin(u) + Math.cos(c.yaw) * Math.cos(u) < 0;
    this.towed = { x: c.x, z: c.z, yaw: c.yaw, tail };
    const turned = Math.cos(to.yaw - (tail ? u + Math.PI : u)) < 0 && tail;
    this.to = { x: to.x, z: to.z, yaw: to.yaw + (turned ? Math.PI : 0) };
    this.rope = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1, 5).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#c9b48a", roughness: 0.9 }));
    this.rope.visible = false; this.rope.castShadow = true; this.rope.frustumCulled = false; this.rope.name = "recovery rope";
    this.lamp = new THREE.Mesh(Kit.geometry(k => k.box(0, 0, 0, 0.62, 0.11, 0.16, "#ff9a1a", { always: 1 })), Kit.material());
    this.lamp.name = "recovery lamp";
    scene.add(this.rope, this.lamp);
  }

  /** how far along it all is, for whoever asks */
  get doing(): string { return this.stage; }

  update(dt: number): void {
    if (this.over || dt <= 0) return;
    const { o } = this;
    // (one of them's gone, or somebody's got in: left as it is)
    if (!o.get(this.truckId) || !o.get(this.carId)) { this.finish(false); return; }
    this.t += dt;
    switch (this.stage) {
      case "come": {
        const L = this.way.cum[this.way.cum.length - 1]!, left = L - this.s, most = Math.min(Math.max(FAST, L / 14), 18), want = left < Math.PI * TURN + 1 ? 4 : most;
        this.v += Math.max(-6 * dt, Math.min(3.2 * dt, Math.min(want, Math.sqrt(2 * 2.4 * Math.max(0, left)) + 0.15) - this.v));
        this.roll(this.v * dt);
        if (left < 0.05 || this.t > 40) this.next("hook");
        break;
      }
      // (a moment, while it's hooked on)
      case "hook": this.roll(0); this.rope.visible = this.t > HOOK * 0.4; if (this.t > HOOK) this.next(new THREE.Vector3(0, 1, 0).applyQuaternion(this.car.from).y < 0.93 || this.car.y0 < o.ground(this.car.p.x, this.car.p.z) - 0.3 ? "right" : "tow"); break;
      case "right": {
        this.roll(0);
        const k = smooth(this.t / RIGHT), c = this.car;
        this.stand(this.towed.x, this.towed.z, this.towed.yaw, c.len, c.wid, N, Q);
        c.q.slerpQuaternions(c.from, Q, k);
        // (over on its side it stands higher than on its wheels)
        c.p.set(this.towed.x, c.y0 + (N.y - c.y0) * k + Math.sin(Math.PI * k) * c.wid * 0.32, this.towed.z);
        o.carry(this.carId, c.p, c.q);
        if (this.t > RIGHT) this.next("tow");
        break;
      }
      case "tow": {
        const L = this.way.cum[this.way.cum.length - 1]!, left = L - this.s;
        this.v += Math.max(-5 * dt, Math.min(1.6 * dt, Math.min(TOW, Math.sqrt(2 * 1.2 * Math.max(0, left)) + 0.12) - this.v));
        this.roll(this.v * dt);
        this.follow(this.v * dt);
        const off = Math.hypot(this.to.x - this.towed.x, this.to.z - this.towed.z);
        if (off > HAUL ? this.t > LONG || (this.t > 6 && this.hidden(this.towed.x, this.towed.z)) : left < 0.05 || this.t > 45) this.next("set");
        break;
      }
      case "set": {
        const k = smooth(this.t / 2.4), c = this.car, w = this.towed;
        if (this.t <= dt * 1.5 && Math.hypot(this.to.x - w.x, this.to.z - w.z) > 14) { w.x = this.to.x; w.z = this.to.z; w.yaw = this.to.yaw; this.finish(true); return; }
        this.roll(0);
        const turn = Math.atan2(Math.sin(this.to.yaw - w.yaw), Math.cos(this.to.yaw - w.yaw));
        this.stand(w.x + (this.to.x - w.x) * k, w.z + (this.to.z - w.z) * k, w.yaw + turn * k, c.len, c.wid, c.p, c.q);
        o.carry(this.carId, c.p, c.q, 0);
        this.rope.visible = this.t < 1;
        if (this.t > 2.4) { this.finish(true); return; }
      }
    }
    this.draw();
  }

  private next(s: Crane["stage"]): void {
    this.stage = s;
    this.t = 0; this.v = 0;
    if (s === "tow") {
      const t = this.truck, on = this.car.len / 2 + ROPE + t.len / 2, { to } = this, y = this.towed.tail ? to.yaw + Math.PI : to.yaw;
      // (on past where the car's to stand, along the street: so it's drawn up straight in it)
      const end = { x: to.x + Math.sin(y) * on, z: to.z + Math.cos(y) * on, yaw: y };
      this.way = way(bend({ x: t.p.x, z: t.p.z, yaw: t.yaw }, end));
      this.s = 0;
      this.stand(this.towed.x, this.towed.z, this.towed.yaw, this.car.len, this.car.wid, this.car.p, this.car.q);
    }
  }

  /** the truck, on along its way */
  private roll(m: number): void {
    const t = this.truck;
    this.s += m;
    const p = at(this.way, this.s), q = at(this.way, this.s + 2.8);
    if (m > 0) { const want = Math.atan2(q.x - p.x, q.z - p.z), d = Math.atan2(Math.sin(want - t.yaw), Math.cos(want - t.yaw)); t.yaw += d * Math.min(1, m * 0.9); }
    this.stand(p.x, p.z, t.yaw, t.len, t.wid, t.p, t.q);
    const steer = Math.max(-0.5, Math.min(0.5, Math.atan2(Math.sin(q.yaw - t.yaw), Math.cos(q.yaw - t.yaw)) * 0.8));
    this.o.carry(this.truckId, t.p, t.q, m, steer);
  }

  /** the car, after the truck's hook */
  private follow(m: number): void {
    const t = this.truck, c = this.car, w = this.towed, hx = t.p.x - Math.sin(t.yaw) * t.len / 2, hz = t.p.z - Math.cos(t.yaw) * t.len / 2;
    const rope = ROPE + c.len / 2, dx = hx - w.x, dz = hz - w.z, d = Math.hypot(dx, dz);
    if (d > rope) { const k = (d - rope) / d; w.x += dx * k; w.z += dz * k; }
    const want = Math.atan2(dx, dz) + (w.tail ? Math.PI : 0), off = Math.atan2(Math.sin(want - w.yaw), Math.cos(want - w.yaw));
    w.yaw += off * Math.min(1, m * 0.45);
    this.stand(w.x, w.z, w.yaw, c.len, c.wid, c.p, c.q);
    this.o.carry(this.carId, c.p, c.q, w.tail ? -m : m);
  }

  /** on the ground there: its height, and tipped as the ground is */
  private stand(x: number, z: number, yaw: number, len: number, wid: number, p: THREE.Vector3, q: THREE.Quaternion): void {
    const { o } = this, a = len * 0.31, b = wid * 0.42, s = Math.sin(yaw), c = Math.cos(yaw);
    const f = o.ground(x + s * a, z + c * a), r = o.ground(x - s * a, z - c * a), l = o.ground(x + c * b, z - s * b), g = o.ground(x - c * b, z + s * b);
    F.set(s * 2 * a, f - r, c * 2 * a).normalize();
    R.set(c * 2 * b, l - g, -s * 2 * b).normalize();
    N.crossVectors(F, R).normalize();
    if (N.y < 0.3) N.copy(UP);
    R.crossVectors(N, F);
    q.setFromRotationMatrix(M.makeBasis(R, N, F));
    p.set(x, (f + r + l + g) / 4, z);
    N.copy(p);
  }

  private draw(): void {
    const t = this.truck, c = this.car, a = F.set(0, 0.62, -t.len / 2).applyQuaternion(t.q).add(t.p), b = R.set(0, 0.42, (this.towed.tail ? -1 : 1) * c.len * 0.49).applyQuaternion(c.q).add(c.p);
    this.rope.position.addVectors(a, b).multiplyScalar(0.5);
    this.rope.scale.z = Math.max(0.1, a.distanceTo(b));
    this.rope.lookAt(b);
    this.lamp.position.set(0, t.h + 0.01, t.len * 0.03).applyQuaternion(t.q).add(t.p);
    this.lamp.quaternion.copy(t.q);
    this.lamp.visible = performance.now() % 700 < 380;
  }

  private finish(ok: boolean): void {
    if (this.over) return;
    this.over = true;
    this.scene.remove(this.rope, this.lamp);
    this.rope.geometry.dispose(); (this.rope.material as THREE.Material).dispose(); this.lamp.geometry.dispose();
    if (ok) { const c = this.car; this.stand(this.to.x, this.to.z, this.to.yaw, c.len, c.wid, c.p, c.q); this.o.carry(this.carId, c.p, c.q); }
    this.o.hold(this.carId, false);
    this.done();
  }
}
const Q = new THREE.Quaternion();
