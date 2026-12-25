import { Bank } from "../../src/engine/phone/bank";
import { allSites } from "../../src/world/real/sites";
import { ServiceClock } from "../../src/game/services/clock";
import type { DriveWay } from "../../src/game/services/driveGraph";
import { Money } from "../../src/game/services/money";
import { Notices } from "../../src/game/services/notices";
import { Places } from "../../src/game/services/places";
import type { Roads } from "../../src/game/services/roads";
import { ServiceSave } from "../../src/game/services/save";
import type { Shared } from "../../src/game/services/service";
import type { Text } from "../../src/game/services/text";
import type { CarLook, CarState, LiveCar, OwnCar, Role, ServicesWorld, Spot, You } from "../../src/game/services/world";

/** Storage in memory, that can be looked at and begun from. */
export function memory(from: Record<string, string> = {}): Storage & { dump(): Record<string, string> } {
  const m = new Map(Object.entries(from));
  return {
    getItem: k => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: k => void m.delete(k), clear: () => m.clear(), key: () => null,
    get length() { return m.size; }, dump: () => Object.fromEntries(m),
  };
}

/** A car that goes straight to where it's sent, at 10 m/s. */
export class FakeCar implements LiveCar {
  yaw = 0; speed = 0; there = false; gone = false; how = "";
  x: number; z: number;
  private aim: { x: number; z: number; stop: boolean };
  constructor(readonly role: Role, readonly look: CarLook, at: Spot, aim: { x: number; z: number; stop: boolean }) { this.x = at.x; this.z = at.z; this.aim = aim; }
  left(): number { return Math.hypot(this.aim.x - this.x, this.aim.z - this.z); }
  lost(): boolean { return false; }
  send(aim: { x: number; z: number; stop: boolean }): void { this.aim = aim; this.there = false; }
  dismiss(): void { this.gone = true; this.how = "dismissed"; }
  remove(): void { this.gone = true; this.how = "removed"; }
  step(dt: number): void {
    if (this.gone) return;
    const d = this.left(), m = Math.min(d, 10 * dt);
    if (d > 0) { this.yaw = Math.atan2(this.aim.x - this.x, this.aim.z - this.z); this.x += (this.aim.x - this.x) / d * m; this.z += (this.aim.z - this.z) / d * m; }
    this.speed = d > 0.01 ? 10 : 0;
    if (d <= 0.01 && this.aim.stop) this.there = true;
  }
}

/** A made-up world: open ground with a street everywhere (or nowhere), that remembers what was done in it. */
export class FakeWorld implements ServicesWorld {
  readonly me: You = { x: 0, z: 0, yaw: 0, indoors: false, afloat: false, down: false, driving: false, speed: 0, ownCar: null };
  sky = 9; runs = true;
  streets = true;
  cars: FakeCar[] = [];
  own = new Map<string, OwnCar>();
  last: CarState | null = null;
  shown = new Map<string, string>();
  gathered = new Map<string, number>();
  prompts = new Map<string, { text: Text; at: () => Spot; r: number; act: () => void }>();
  marking: (Spot & { name: string }) | null = null;
  sounds: string[] = [];
  energy = 1;
  sky2 = "clear";
  handing: { done: (taken: boolean) => void; what: Text } | null = null;
  aboardOf: FakeCar | null = null;
  camera: { limit: number; metres: number; key: string } | null = null;
  roomForCars = true;

  you(): You { return this.me; }
  hour(): number { return this.sky; }
  clockRuns(): boolean { return this.runs; }
  setHour(h: number): void { this.sky = h; }
  hire(role: Role, look: CarLook, near: Spot, _within: number, aim: { x: number; z: number; stop: boolean }): LiveCar | null {
    if (!this.streets) return null;
    const c = new FakeCar(role, look, near, aim);
    this.cars.push(c);
    return c;
  }
  loaded(at: Spot): boolean { return this.streets && Math.hypot(at.x - this.me.x, at.z - this.me.z) < 1000; }
  street(at: Spot): (Spot & { yaw: number; off: number }) | null { return this.streets ? { x: at.x, z: at.z + 5, yaw: 0, off: 5 } : null; }
  handOver(_from: Spot | null, what: Text, done: (taken: boolean) => void): { cancel(): void } { this.handing = { done, what }; return { cancel: () => { this.handing = null; } }; }
  /** take what's held out */
  take(ok = true): void { const h = this.handing; this.handing = null; h?.done(ok); }
  board(car: LiveCar): boolean { this.aboardOf = car as FakeCar; return true; }
  alight(): void { this.aboardOf = null; }
  get aboard(): boolean { return this.aboardOf !== null; }
  fadeTo(at: Spot, _name: Text, then: () => void): void { this.me.x = at.x; this.me.z = at.z; then(); }
  ownCars(): readonly OwnCar[] { return [...this.own.values()]; }
  lastCar(): CarState | null { return this.last; }
  putCar(id: string, _look: CarLook, _plate: { code: number; serial: number }, at: Spot & { yaw: number }): boolean {
    if (!this.roomForCars) return false;
    this.own.set(id, { id, key: id, x: at.x, z: at.z, yaw: at.yaw, over: false, sunk: false, bogged: false, wrecked: false, driven: false, upright: true, speed: 0 });
    return true;
  }
  takeCar(id: string): void { this.own.delete(id); }
  car(key: string): CarState | null { return this.own.get(key) ?? (this.last?.key === key ? this.last : null); }
  /** how long the truck's work takes, s (Infinity: it never finishes) */
  lifting = 8;
  private lift: { left: number; done: () => void } | null = null;
  liftCar(key: string, _truck: LiveCar | null, to: Spot & { yaw: number }, done: () => void): boolean {
    const c = this.car(key);
    if (!c || c.driven) return false;
    this.lift = { left: this.lifting, done: () => { Object.assign(c, { x: to.x, z: to.z, yaw: to.yaw, over: false, sunk: false, bogged: false, wrecked: false, upright: true }); done(); } };
    return true;
  }
  mark(to: (Spot & { name: Text }) | null): void { this.marking = to && { x: to.x, z: to.z, name: to.name.en }; }
  marked(): (Spot & { name: string }) | null { return this.marking; }
  weather(): string { return this.sky2; }
  setWeather(name: string): void { this.sky2 = name; }
  setEnergy(k: number): void { this.energy = k; }
  props = { canSetUp: () => !this.streets, show: (key: string, what: string) => void this.shown.set(key, what), hide: (key: string) => void this.shown.delete(key) };
  gather(key: string, at: Spot | null, o?: { people: number }): void { if (at) this.gathered.set(key, o?.people ?? 0); else this.gathered.delete(key); }
  prompt(key: string, o: { text: Text; at: () => Spot; r: number; act: () => void } | null): void { if (o) this.prompts.set(key, o); else this.prompts.delete(key); }
  cameraAhead(): { limit: number; metres: number; key: string } | null { return this.camera; }
  radio: { file: string; at: number; volume: number; through: string } | null = null;
  music(o: { file: string; at: number; volume: number; through: "hand" | "car" } | null): void { this.radio = o; }
  sound(name: string): void { this.sounds.push(name); }
  desert(): boolean { return !this.streets; }

  step(dt: number): void {
    if (this.runs) this.sky = (this.sky + dt / 120) % 24;
    for (const c of this.cars) c.step(dt);
    if (this.lift && (this.lift.left -= dt) <= 0) { const { done } = this.lift; this.lift = null; done(); }
    if (this.aboardOf) { this.me.x = this.aboardOf.x; this.me.z = this.aboardOf.z; }
  }
}

/** Straight roads from anywhere to anywhere, at 12 m/s. */
export function straightRoads(ready = true): Roads {
  const way = (a: Spot, b: Spot): DriveWay => {
    const metres = Math.hypot(b.x - a.x, b.z - a.z);
    return { pts: [[a.x, a.z], [b.x, b.z]], cum: Float64Array.from([0, metres]), metres, secs: metres / 12, nodes: [], nodeAt: [] };
  };
  return { ready, load: async () => ready, way: (a: Spot, b: Spot) => (ready ? way(a, b) : null), far: (a: Spot, b: Spot) => way(a, b), street: (at: Spot) => ({ x: at.x, z: at.z, off: 5, busy: 0.2, kind: "street" as const }) } as unknown as Roads;
}

/** Everything a service is given, made up; and a way to let time go by. */
export function bench(from: Record<string, string> = {}, o: { ready?: boolean; real?: boolean } = {}) {
  const store = memory(from), world = new FakeWorld(), save = new ServiceSave(store), clock = new ServiceClock(9 * 60), notices = new Notices(save, () => clock.now);
  const places = new Places([
    { en: "Salmiya", ar: "السالمية", x: 0, z: 0, tier: 1, kind: "city", pop: 0 }, { en: "Hawally", ar: "حولي", x: -4000, z: 300, tier: 1, kind: "city", pop: 0 }, { en: "Jahra", ar: "الجهراء", x: -38000, z: 0, tier: 1, kind: "city", pop: 0 },
  ], [{ id: "towers", name: "Kuwait Towers", kind: "landmark", listed: true, x: -5000, z: -5000 }, { id: "souq", name: "Souq Al-Mubarakiya", kind: "heritage", listed: true, x: -9000, z: -3000 }, { id: "camp1", name: "Camp", kind: "desert", listed: true, x: -30000, z: -12000 }, ...(o.real ? allSites().filter(s => s.id !== "towers" && s.id !== "souq" && s.id !== "camp1") : [])]);
  let seed = 7;
  const shared: Shared = { world, clock, save, notices, places, roads: straightRoads(o.ready ?? true), money: new Money(new Bank(store), save, notices), random: () => (seed = (seed * 16807) % 2147483647) / 2147483647 };
  const run = (secs: number, tick: (dt: number) => void, each = 0.25, stop?: () => boolean) => {
    for (let t = 0; t < secs - 1e-9; t += each) { world.step(each); clock.tick(each, world.sky, world.runs); tick(each); if (stop?.()) break; }
  };
  return { ...shared, shared, store, fake: world, run, balance: () => shared.money.balance, saved: () => { save.touch(); save.write(); return store.dump(); } };
}
