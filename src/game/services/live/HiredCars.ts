import type { Traffic } from "../../../world/traffic/Traffic";
import type { CarLook, LiveCar, Spot } from "../world";

/** One of the traffic's cars on an errand, as the services know it. */
export class HiredCar implements LiveCar {
  x = 0; y = 0; z = 0;
  yaw = 0;
  speed = 0;
  gone = false;

  constructor(private readonly traffic: Traffic, readonly uid: number) { this.read(); }

  /** Where it is now (a few times a second; every frame while the player's in it). */
  read(): void {
    const c = this.gone ? null : this.traffic.find(this.uid);
    if (!c || c.wrecked) { this.gone = true; return; }
    this.x = c.x; this.y = c.y; this.z = c.z; this.yaw = c.yaw; this.speed = c.speed;
  }

  get there(): boolean { return !this.gone && this.traffic.errand(this.uid)?.state === "there"; }
  left(): number { return this.traffic.errandLeft(this.uid); }
  lost(): boolean { return this.traffic.errand(this.uid)?.lost ?? true; }
  send(aim: { x: number; z: number; via?: readonly number[]; stop: boolean }): void { if (!this.gone) this.traffic.sendTo(this.uid, aim); }
  /** what it stands and waits for before it drives off, let go or not (its rider, coming back to it) */
  keep: (() => boolean) | null = null;
  /** let go, but waiting */
  due = false;
  dismiss(): void { if (!this.gone && !(this.due = this.keep !== null && !this.keep())) { this.traffic.dismiss(this.uid); this.gone = true; } }
  remove(): void { if (!this.gone) { this.traffic.release(this.uid); this.gone = true; } }
}

/** The vehicles on hire now: put on the streets, and followed. */
export class HiredCars {
  readonly cars: HiredCar[] = [];
  constructor(private readonly traffic: Traffic) {}

  hire(look: CarLook, near: Spot, within: number, aim: { x: number; z: number; stop: boolean }, seen = false): HiredCar | null {
    const uid = this.traffic.hire({ kind: look.model, variant: look.variant, x: near.x, z: near.z, within, aim, seen });
    if (uid === null) return null;
    const c = new HiredCar(this.traffic, uid);
    this.cars.push(c);
    return c;
  }

  update(): void {
    for (let i = this.cars.length - 1; i >= 0; i--) { this.cars[i]!.read(); if (this.cars[i]!.due) this.cars[i]!.dismiss(); if (this.cars[i]!.gone) this.cars.splice(i, 1); }
  }
}
