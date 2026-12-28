import type { ServiceClock } from "./clock";
import { alongAt, pointAlong, type Roads, type Way } from "./roads";
import type { CarLook, LiveCar, Role, ServicesWorld, Spot } from "./world";

/**
 * A run: one hired vehicle on its way to somebody. While it's far off it's only numbers: how far along
 * its way it is, at the speed of the roads at this hour. Once it's within reach it's one of the
 * traffic's own cars, driving the last of the way through the streets to the kerb nearest where it's
 * wanted. Should the streets let it down (its road goes, somebody crashes into it, there's no way
 * through), it's numbers again and comes another way; and at the last it's simply there, or whoever
 * was driving comes on foot. So a run always ends.
 *
 * The one it's going to may walk or drive off meanwhile: it follows.
 */
export type RunState =
  /** on its way (numbers, or real) */
  | "coming"
  /** pulled up as near as it can get (`car` is the vehicle, if it's a real one) */
  | "there"
  /** called off, or done */
  | "over";

export interface RunOrder {
  role: Role;
  look: CarLook;
  from: Spot;
  /** where it's to go: asked again as it goes */
  to: () => Spot;
  /** it takes no longer than this however far it starts from, real s (a long way off, it "was already on the road") */
  most?: number;
}

/** within this of where it's going (straight, m) it can be real; it's put no nearer than the traffic does */
const REACH = 400;
/** the goal's moved this far: on to there instead, m */
const MOVED = 45;
/** how long it's tried to make one real, s; how long a real one may take to get there, s; and how many times that's tried */
const TRYING = 14, SLOW = 150, TRIES = 2;
/** this near (m) counts as there, if it can get no nearer */
const NEAR = 70;

const _p = { x: 0, z: 0, hx: 0, hz: 0 };

export class Run {
  state: RunState = "coming";
  car: LiveCar | null = null;
  /** where it is, for the map */
  x: number;
  z: number;
  /** real seconds till it's there, as near as anybody can say */
  secs: number;
  private way: Way | null;
  private done = 0;
  private aim: Spot;
  /** how much quicker than the traffic it goes while it's numbers (so it's there by `most`) */
  private haste = 1;
  private trying = 0;
  private live = 0;
  private tries = 0;
  private look = 0;
  private waited = 0;

  constructor(readonly order: RunOrder, private readonly world: ServicesWorld, private readonly roads: Roads, private readonly clock: ServiceClock) {
    this.x = order.from.x; this.z = order.from.z;
    const to = order.to();
    this.aim = { x: to.x, z: to.z };
    this.way = roads.way(order.from, this.aim, clock.hour);
    this.secs = this.way?.secs ?? 60;
    this.hurry();
  }

  private hurry(): void {
    const secs = this.way?.secs ?? 0, { most } = this.order;
    if (most && secs > most) { this.haste = secs / most; this.secs = most; }
  }

  /** On with it, `dt` real seconds (a few times a second). */
  tick(dt: number): void {
    if (this.state !== "coming") return;
    const to = this.order.to();
    if (this.car) this.drive(dt, to); else this.reckon(dt, to);
  }

  private reckon(dt: number, to: Spot): void {
    if (Math.hypot(to.x - this.aim.x, to.z - this.aim.z) > MOVED && (this.look -= dt) <= 0) { this.look = 3; this.route(to); }
    const w = this.way;
    // (the streets aren't in yet: on its way all the same; if they never come, it's there in the end)
    if (!w && !this.roads.ready && (this.waited += dt) < 40) { this.secs = Math.max(20, this.secs - dt); if ((this.look -= dt) <= 0) { this.look = 1; this.route(to); if (this.way) this.hurry(); } return; }
    const pace = w ? w.metres / Math.max(1, w.secs) * this.haste : 12;
    const left = w ? w.metres - this.done : 0;
    let near = Math.hypot(this.x - to.x, this.z - to.z);
    // (no way there that anybody knows of: it's come from somewhere round there, then)
    if (!w && near > REACH) { const k = REACH * 0.8 / near; this.x = to.x + (this.x - to.x) * k; this.z = to.z + (this.z - to.z) * k; near = REACH * 0.8; }
    this.secs = left / pace;
    // (as near as it can be told without being seen: the real thing, from here)
    if ((near < REACH && left < REACH * 3) || left <= 0) {
      this.trying += dt;
      if (this.tries < TRIES && this.world.loaded(to)) {
        const car = this.world.hire(this.order.role, this.order.look, this, REACH + 60, { x: to.x, z: to.z, stop: true });
        if (car) { this.car = car; this.live = 0; this.trying = 0; this.tries++; this.aim = { x: to.x, z: to.z }; this.x = car.x; this.z = car.z; return; }
      }
      // (no street it could come by, or no room on any: it's there all the same, round the corner)
      if (this.trying > TRYING || this.tries >= TRIES) { this.x = to.x; this.z = to.z; this.secs = 0; this.state = "there"; return; }
      // (it doesn't come right up while it's only numbers)
      if (near < 160) return;
    }
    if (!w) return;
    this.done = Math.min(w.metres, this.done + pace * dt);
    pointAlong(w, this.done, _p);
    this.x = _p.x; this.z = _p.z;
  }

  private route(to: Spot): void {
    this.aim = { x: to.x, z: to.z };
    this.way = this.roads.way(this, this.aim, this.clock.hour);
    this.done = 0;
  }

  private drive(dt: number, to: Spot): void {
    const c = this.car!;
    if (c.gone) { this.car = null; this.route(to); return; }
    this.x = c.x; this.z = c.z;
    this.live += dt;
    const moved = Math.hypot(to.x - this.aim.x, to.z - this.aim.z), d = Math.hypot(c.x - to.x, c.z - to.z);
    if (moved > MOVED && (this.look -= dt) <= 0) { this.look = 3; this.aim = { x: to.x, z: to.z }; c.send({ x: to.x, z: to.z, stop: true }); this.live = Math.min(this.live, SLOW * 0.5); }
    this.secs = c.there ? 0 : Math.max(4, c.left() / 7.5);
    if (c.there && moved <= MOVED) { this.state = "there"; this.secs = 0; return; }
    // (left far behind, or held up for good: by another way)
    if (d > REACH * 2.2 || (this.live > SLOW && d > NEAR)) { c.dismiss(); this.car = null; this.route(to); }
    else if (this.live > SLOW) { this.state = "there"; this.secs = 0; }
  }

  /** Called off, or done with: the vehicle drives away. */
  end(): void {
    this.car?.dismiss();
    this.car = null;
    this.state = "over";
  }
}

/** it's given the junctions of its way this far on, m; and pulls up at the end once that's this near */
const ON = 900, END = 420;

/**
 * A hired car with the player in the back, taking them somewhere along the real roads: the streets
 * come and go round it as it goes, so it's told the junctions still to come and makes for the
 * furthest of them there's a street to.
 */
export class Trip {
  /** how far along the way it is, m; real seconds still to go; and metres in all */
  done = 0;
  secs = 0;
  metres = 0;
  there = false;
  /** the car's gone from under them (a crash) */
  failed = false;
  way: Way | null = null;
  to: Spot;
  private wait = 0;
  private astray = 0;
  private final = false;

  constructor(readonly car: LiveCar, to: Spot, private readonly roads: Roads, private readonly clock: ServiceClock) {
    this.to = { x: to.x, z: to.z };
    this.route();
  }

  /** Somewhere else instead. */
  send(to: Spot): void { this.to = { x: to.x, z: to.z }; this.route(); }

  private route(): void {
    const c = this.car;
    this.way = this.roads.way(c, this.to, this.clock.hour, { hx: Math.sin(c.yaw), hz: Math.cos(c.yaw) });
    this.metres = this.way?.metres ?? Math.hypot(this.to.x - c.x, this.to.z - c.z);
    this.secs = this.way?.secs ?? this.metres / 8;
    this.done = 0; this.there = false; this.final = false; this.astray = 0;
    this.lead();
  }

  tick(dt: number): void {
    if (this.there || this.failed) return;
    const c = this.car, w = this.way;
    if (c.gone) { this.failed = true; return; }
    if (w) {
      const at = alongAt(w, c.x, c.z, Math.max(0, this.done - 40), 500);
      // (off it for a while: the way from here)
      this.astray = !this.final && (at.off > 45 || c.lost()) ? this.astray + dt : 0;
      if (this.astray > 4) { this.route(); return; }
      if (at.m > this.done && at.off < 45) this.done = at.m;
      this.secs = this.final ? Math.max(3, c.left() / 8) : w.secs * (1 - this.done / Math.max(1, w.metres));
    }
    if (c.there) {
      if (this.final) { this.there = true; this.secs = 0; } else this.lead();
      return;
    }
    if ((this.wait -= dt) <= 0) { this.wait = 1.5; this.lead(); }
  }

  private lead(): void {
    const w = this.way, c = this.car;
    if (!w || w.metres - this.done < END) {
      if (!this.final) { this.final = true; c.send({ x: this.to.x, z: this.to.z, stop: true }); }
      return;
    }
    this.final = false;
    const via: number[] = [];
    for (let k = 0; k < w.nodes.length && w.nodeAt[k]! < this.done + ON; k++) if (w.nodeAt[k]! > this.done + 5) via.push(w.nodes[k]!);
    c.send(via.length ? { x: this.to.x, z: this.to.z, via, stop: false } : { x: this.to.x, z: this.to.z, stop: false });
  }
}
