/**
 * A block's lift: a car that really goes up and down its shaft with whoever's in it (a kinematic body: the
 * player's controller rides it), the landing doors opening only where it stands. Called with the action
 * key at a landing; inside, the same key (or a tap on the panel) picks the floor, and it goes once you've
 * stopped choosing.
 */
import * as THREE from "three";
import { LAYER_STATIC } from "../../../engine/physics/PhysicsWorld";
import type { BuiltRoom } from "./build";
import type { Door, Doors } from "./doors";
import { roomGeometry } from "./finish";
import { cellUV } from "./items";
import { Layer, PIC } from "../blocks/textures";
import { mat, Mesher, pic, RoomLight } from "./mesher";
import { roomMaterial } from "./material";

type V3 = { x: number; y: number; z: number };
interface LiftPhysics {
  addBoxes(boxes: { size: V3; pos: V3; yaw: number }[], o?: { friction?: number; motion?: "static" | "kinematic" | "dynamic"; layer?: number }): unknown;
  moveKinematic(body: never, pos: V3, rot: { x: number; y: number; z: number; w: number }, dt: number): void;
  teleport(body: never, pos: V3): void;
  remove(body: never): void;
}
const SPEED = 2.4, STILL = { x: 0, y: 0, z: 0, w: 1 }, HIGH = 2.35;

let shape: { car: THREE.BufferGeometry; leaf: THREE.BufferGeometry; w: number; d: number } | null = null;
function shapes(w: number, d: number): { car: THREE.BufferGeometry; leaf: THREE.BufferGeometry } {
  if (shape && Math.abs(shape.w - w) < 0.01 && Math.abs(shape.d - d) < 0.01) return shape;
  const m = new Mesher(0, 0, 1, 0, 0, 512), steel = mat("#a9aeb1", Layer.Plain, 0.75), dark = mat("#6b4a33", Layer.Wood, 0.4), rail = mat("#cfd3d6", Layer.Plain, 0.9), floor = mat("#4a4744", Layer.Marble, 0.7);
  m.light = new RoomLight([], [{ x: 0, y: HIGH - 0.1, z: 0, i: 1.6, always: true }], w * d);
  const x = w / 2 - 0.04, z = d / 2 - 0.04, zf = z - 0.12;
  m.quad([-x, 0.01, zf], [x, 0.01, zf], [x, 0.01, -z], [-x, 0.01, -z], floor);
  m.quad([-x, HIGH, -z], [x, HIGH, -z], [x, HIGH, zf], [-x, HIGH, zf], steel);
  for (const [y0, y1, a] of [[0, 0.95, dark], [0.95, HIGH, steel]] as const) { m.quad([-x, y0, -z], [x, y0, -z], [x, y1, -z], [-x, y1, -z], a); m.quad([-x, y0, zf], [-x, y0, -z], [-x, y1, -z], [-x, y1, zf], a); m.quad([x, y0, -z], [x, y0, zf], [x, y1, zf], [x, y1, -z], a); }
  // the front's sides and head, the mirror, the rail, the light, the buttons
  for (const s of [-1, 1]) m.quad(s > 0 ? [x, 0, zf] : [-0.5, 0, zf], s > 0 ? [0.5, 0, zf] : [-x, 0, zf], s > 0 ? [0.5, HIGH, zf] : [-x, HIGH, zf], s > 0 ? [x, HIGH, zf] : [-0.5, HIGH, zf], steel);
  m.quad([0.5, 2.1, zf], [-0.5, 2.1, zf], [-0.5, HIGH, zf], [0.5, HIGH, zf], steel);
  m.quad([-x + 0.12, 1.02, -z + 0.012], [x - 0.12, 1.02, -z + 0.012], [x - 0.12, 2.15, -z + 0.012], [-x + 0.12, 2.15, -z + 0.012], mat("#b9c8ce", Layer.Plain, 1));
  for (const s of [-1, 1]) m.bar([s * (x - 0.07), 0.92, -z + 0.1], [s * (x - 0.07), 0.92, zf - 0.2], 0.035, rail);
  m.bar([-x + 0.07, 0.92, -z + 0.07], [x - 0.07, 0.92, -z + 0.07], 0.035, rail);
  m.quad([-0.5, HIGH - 0.02, -0.35], [0.5, HIGH - 0.02, -0.35], [0.5, HIGH - 0.02, 0.35], [-0.5, HIGH - 0.02, 0.35], mat("#fff6e4", Layer.Plain, 0, 0.95));
  m.quad([0.86, 0.95, zf - 0.015], [0.58, 0.95, zf - 0.015], [0.58, 1.55, zf - 0.015], [0.86, 1.55, zf - 0.015], pic(Layer.Pictures, 0.4, 0.2), cellUV(PIC.buttons));
  const l = new Mesher(0, 0, 1, 0, 0, 64);
  l.light = m.light;
  l.quad([0, 0, 0.012], [0.52, 0, 0.012], [0.52, 2.1, 0.012], [0, 2.1, 0.012], steel); l.quad([0.52, 0, -0.012], [0, 0, -0.012], [0, 2.1, -0.012], [0.52, 2.1, -0.012], steel);
  shape = { car: roomGeometry(m.arrays()!), leaf: roomGeometry(l.arrays()!), w, d };
  return shape;
}

export class Lift {
  /** the floor it's going to (null: it's standing) */
  target: number | null = null;
  readonly room: BuiltRoom;
  private y: number;
  private v = 0;
  private at = 0;
  private body: unknown;
  /** the car's doors: 0 shut … 1 open */
  private gap = 0;
  private pick: number | null = null;
  private wait = 0;
  private stay = 0;
  private called = -1;
  private readonly landings = new Map<number, Door>();
  private readonly group: THREE.Group | null;
  private readonly leaves: THREE.Mesh[] = [];
  private panel: HTMLElement | null = null;
  private shown = "";
  private ride = false;
  private moving = false;
  /** somebody's in the car; and how long it's waited between floors for a storey that isn't in yet */
  private manned = false;
  private held = 0;

  constructor(private readonly s: { x: number; z: number; yaw: number; w: number; d: number; nx: number; nz: number }, private readonly floors: number[], private readonly physics: LiftPhysics, private readonly doors: Doors, parent: THREE.Group | null) {
    this.y = floors[0]!;
    const { w, d } = s, c = Math.cos(s.yaw), sn = Math.sin(s.yaw), at = (x: number, y: number, z: number): V3 => ({ x: s.x + x * c + z * sn, y, z: s.z - x * sn + z * c }), t = 0.06, x = w / 2 - 0.02, z = d / 2 - 0.02;
    this.body = physics.addBoxes([
      // (its floor a finger's breadth under the storeys', so no foot catches on its edge coming in)
      { size: { x: w, y: 0.2, z: d }, pos: at(0, -0.115, 0), yaw: s.yaw }, { size: { x: w, y: 0.1, z: d }, pos: at(0, HIGH + 0.05, 0), yaw: s.yaw },
      { size: { x: w, y: HIGH, z: t }, pos: at(0, HIGH / 2, -z), yaw: s.yaw }, { size: { x: t, y: HIGH, z: d }, pos: at(-x, HIGH / 2, 0), yaw: s.yaw }, { size: { x: t, y: HIGH, z: d }, pos: at(x, HIGH / 2, 0), yaw: s.yaw },
      { size: { x: w / 2 - 0.5, y: HIGH, z: t }, pos: at(-(w / 4 + 0.25), HIGH / 2, z - 0.1), yaw: s.yaw }, { size: { x: w / 2 - 0.5, y: HIGH, z: t }, pos: at(w / 4 + 0.25, HIGH / 2, z - 0.1), yaw: s.yaw },
      // (on the building's own layer, though it moves: the body under your animation passes walls and floors by and is
      // knocked by moving things, and the lift you're standing in isn't one that hits you; and the camera keeps in it)
    ], { friction: 0.9, motion: "kinematic", layer: LAYER_STATIC });
    physics.teleport(this.body as never, { x: 0, y: this.y, z: 0 });
    const ring = new Float32Array(8);
    [[-x, z], [x, z], [x, -z], [-x, -z]].forEach(([a, b], k) => { const q = at(a!, 0, b!); ring[k * 2] = q.x; ring[k * 2 + 1] = q.z; });
    this.room = { kind: "lift", unit: 0, ring, y0: this.y, y1: this.y + HIGH, shop: null, windows: 0 };
    this.group = parent ? new THREE.Group() : null;
    if (this.group && parent) {
      const g = shapes(w, d), m = roomMaterial(0), car = new THREE.Mesh(g.car, m);
      this.group.add(car);
      for (const e of [-1, 1]) { const l = new THREE.Mesh(g.leaf, m); l.position.set(0, 0, d / 2 - 0.13); l.rotation.y = e < 0 ? 0 : Math.PI; this.leaves.push(l); this.group.add(l); }
      this.group.position.set(s.x, this.y, s.z);
      this.group.rotation.y = s.yaw;
      this.group.name = "lift";
      parent.add(this.group);
    }
  }

  landing(floor: number, d: Door): void { this.landings.set(floor, d); }
  unland(d: Door): void { for (const [k, q] of this.landings) if (q === d) this.landings.delete(k); }

  /** is somebody in the car? */
  holds(p: V3): boolean {
    const dx = p.x - this.s.x, dz = p.z - this.s.z, u = dx * this.s.nz - dz * this.s.nx, v = dx * this.s.nx + dz * this.s.nz;
    return Math.abs(u) < this.s.w / 2 && Math.abs(v) < this.s.d / 2 + 0.02 && p.y > this.y - 0.4 && p.y < this.y + 1.6;
  }
  /** is somebody in the shaft and not in the car (over it, under it)? */
  astray(p: V3): boolean {
    const dx = p.x - this.s.x, dz = p.z - this.s.z, u = dx * this.s.nz - dz * this.s.nx, v = dx * this.s.nx + dz * this.s.nz;
    return Math.abs(u) < this.s.w / 2 && Math.abs(v) < this.s.d / 2 - 0.05 && p.y > this.floors[0]! - 2 && p.y < this.floors[this.floors.length - 1]! + 3 && !this.holds(p);
  }
  /** a spot before the doors of floor `k` */
  spot(k: number): V3 { return { x: this.s.x + this.s.nx * (this.s.d / 2 + 0.75), y: this.floors[k]!, z: this.s.z + this.s.nz * (this.s.d / 2 + 0.75) }; }

  /** at a landing, before its doors: which floor (−1: no) */
  private before(p: V3, f: { x: number; z: number } | null): number {
    const dx = p.x - this.s.x, dz = p.z - this.s.z, u = dx * this.s.nz - dz * this.s.nx, v = dx * this.s.nx + dz * this.s.nz - this.s.d / 2;
    if (Math.abs(u) > 1.1 || v < -0.1 || v > 1.7 || (f && f.x * this.s.nx + f.z * this.s.nz > 0.3)) return -1;
    return this.floors.findIndex(y => Math.abs(y - p.y) < 0.6);
  }

  /** what the action key would do here (null: nothing) */
  say(p: V3, f: { x: number; z: number }): string | null {
    if (this.holds(p)) return this.target !== null ? null : this.pick === null ? "choose a floor" : `floor ${this.name(this.pick)}: again for the next`;
    const k = this.before(p, f);
    return k < 0 || (k === this.at && this.gap > 0.5) ? null : this.called === k ? null : "call the lift";
  }
  private name(k: number): string { return k === 0 ? "G" : String(k); }

  act(p: V3): void {
    if (this.holds(p)) { if (this.target === null) this.choose(((this.pick ?? this.at) + 1) % this.floors.length); return; }
    const k = this.before(p, null);
    if (k >= 0) this.call(k);
  }
  /** a floor up or down from the one picked (a controller's D-pad) */
  step(by: 1 | -1): void { if (this.target === null) this.choose(Math.max(0, Math.min(this.floors.length - 1, (this.pick ?? this.at) + by))); }
  choose(k: number): void { this.pick = k; this.wait = 1.4; }
  private call(k: number): void { this.called = k; if (this.target === null && k !== this.at) this.go(k); }
  private go(k: number): void { this.target = k; this.pick = null; }

  update(dt: number, p: V3, free: boolean): void {
    const inCar = this.manned = free && this.holds(p);
    // (a landing's doors are shut wherever the car isn't standing)
    for (const [k, d] of this.landings) if (k !== this.at || this.target !== null) d.want = 0;
    if (this.target === null) {
      // standing: open for whoever called it or is in it; off once somebody's chosen
      const here = this.landings.get(this.at);
      if (this.pick !== null && inCar) { this.wait -= dt; if (this.wait <= 0) { if (this.pick === this.at) this.pick = null; else if (this.pick !== null) { this.go(this.pick); return; } } }
      const want = this.called === this.at || inCar || (this.stay -= dt) > 0;
      if (this.called === this.at) { this.stay = 6; if (this.gap >= 1) this.called = -1; }
      if (this.called >= 0 && this.called !== this.at && !inCar) { this.go(this.called); return; }
      this.move(want && !!here ? 1 : 0, dt, here);
    } else {
      // (the doors shut first, the landing's too, solid again and nobody in them: they open again for somebody who is)
      const here = this.ride ? undefined : this.landings.get(this.at);
      if (!this.ride) { this.move(0, dt, here); if (here) this.gap = Math.max(this.gap, here.at); if (this.gap <= 0 && (!here || here.body)) this.ride = true; }
      else this.gap = 0;
    }
    if (this.group) { this.group.position.y = this.y; this.leaves.forEach((l, k) => { l.position.x = (k ? 1 : -1) * (0.51 + this.gap * 0.48); }); }
    this.room.y0 = this.y; this.room.y1 = this.y + HIGH;
    this.show(inCar);
  }

  private move(to: number, dt: number, landing: Door | undefined): void {
    this.gap = to > this.gap ? Math.min(to, this.gap + dt / 0.9) : Math.max(to, this.gap - dt / 0.9);
    if (!landing) return;
    if (this.gap > 0.02 && to > 0) { landing.locked = false; this.doors.open(landing, null, 1); landing.locked = true; } else if (to === 0) landing.want = 0;
  }

  /** `open`: is a storey in, to pass through (one that isn't is a solid block, the shaft and all)? The car waits for it with somebody in it */
  fixedStep(dt: number, open: (storey: number) => boolean = () => true): void {
    // (just come to rest: the body's told so, or it would drift on at the speed it had)
    if (this.moving && this.target === null) { this.moving = false; this.physics.teleport(this.body as never, { x: 0, y: this.y, z: 0 }); }
    if (this.target === null || !this.ride) return;
    this.moving = true;
    const F = this.floors;
    let to = F[this.target]!;
    if (this.manned) {
      // as far as it can go now: down to the lowest floor, or up to the highest, with every storey in between in
      let k = 0;
      while (k + 1 < F.length && F[k + 1]! <= this.y + 0.02) k++;
      if (to < this.y) { while (k > 0 && F[k]! > to && open(k - 1)) k--; to = Math.max(to, Math.min(this.y, F[k]!)); }
      else { while (k + 1 < F.length && F[k]! < to && open(k + 1)) k++; to = Math.min(to, Math.max(this.y, F[k]!)); }
      if (to !== F[this.target] && Math.abs(to - this.y) < 0.02) {
        // (there: it stands till the next one's in; never for long, or it lets you out where it is)
        this.v = 0;
        if ((this.held += dt) > 8) { this.held = 0; this.target = F.reduce((b, y, q) => (Math.abs(y - this.y) < Math.abs(F[b]! - this.y) ? q : b), 0); }
        this.physics.moveKinematic(this.body as never, { x: 0, y: this.y, z: 0 }, STILL, dt);
        return;
      }
    }
    this.held = 0;
    const left = to - this.y, dir = Math.sign(left), last = to === F[this.target];
    // (up to speed and down again, gently)
    const top = Math.min(SPEED, Math.sqrt(2 * 1.1 * Math.abs(left)) + 0.04);
    this.v = Math.min(top, this.v + 1.3 * dt);
    let y = this.y + dir * this.v * dt;
    if (!last && (to - y) * dir <= 0) y = to;
    if (last && (Math.abs(left) < 0.004 || (to - y) * dir <= 0)) { y = to; this.at = this.target; this.target = null; this.ride = false; this.v = 0; this.stay = 5; if (this.called === this.at) this.called = this.at; }
    this.physics.moveKinematic(this.body as never, { x: 0, y, z: 0 }, STILL, dt);
    this.y = y;
  }

  /** the floors to choose from, on the screen while you're in it */
  private show(on: boolean): void {
    if (typeof document === "undefined" || !this.group) return;
    if (!on) { if (this.panel) { this.panel.remove(); this.panel = null; this.shown = ""; } return; }
    if (!this.panel) {
      this.panel = document.createElement("div");
      this.panel.className = "lift-panel";
      this.floors.forEach((_, k) => { const b = document.createElement("button"); b.type = "button"; b.textContent = this.name(k); b.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); if (this.target === null) { this.pick = k; this.wait = 0.15; } }); this.panel!.prepend(b); });
      (document.querySelector(".stage") ?? document.body).append(this.panel);
    }
    const near = this.floors.reduce((b, y, k) => (Math.abs(y - this.y) < Math.abs(this.floors[b]! - this.y) ? k : b), 0), key = `${near}|${this.pick}|${this.target}`;
    if (key === this.shown) return;
    this.shown = key;
    const n = this.floors.length;
    [...this.panel.children].forEach((b, i) => { const k = n - 1 - i; b.classList.toggle("here", k === near); b.classList.toggle("to", k === (this.target ?? this.pick)); });
  }

  dispose(): void {
    this.physics.remove(this.body as never);
    this.group?.removeFromParent();
    this.panel?.remove();
  }
}
