import type * as THREE from "three";
import type { PhysicsWorld } from "../../engine/physics/PhysicsWorld";
import { parkCar, unparkCars, type CarSpot } from "../env/carSpots";
import { parkedKind, vehicleKind } from "../traffic/vehicles";
import type { Want } from "../traffic/catalog";
import { stationBays } from "./roadside/stations";
import type { Site } from "./sites";

/**
 * The catalog's vehicles in the places left for them: the fuel stations' pumps and parking bays and
 * the bus station's bays (roadside/stations.ts), and the outskirts' spots (infra/RealInfra.ts: a
 * farm's pickup, the lorries' bays at Nuwaiseeb). Each is filled (or not: a station's pumps aren't
 * all busy) by where it is, with a vehicle of its category from the models there are: a bus or lorry
 * bay stays empty while the catalog has none. A station's are parked while it's built, on its slab
 * (and drawn only while it's shown); the outskirts' while their tile's held and its ground is in.
 * No two stand in each other's way (`clearOf`: a pump is left empty if the car at the next one
 * reaches it), and each is solid.
 */
export interface BaySites {
  readonly built: ReadonlyMap<string, { y: number; dy: number; group: THREE.Object3D }>;
}
export interface BaySpots {
  spots(x?: number, z?: number, r?: number): { x: number; z: number; heading: number; category: "car" | "pickup" | "truck" }[];
}
export interface BayGround {
  floorAt(x: number, z: number): number;
  isLoaded(x: number, z: number): boolean;
}

type Body = ReturnType<PhysicsWorld["addBox"]>;

/** how many of each kind of bay are taken */
const FULL: Record<string, number> = { car: 0.6, bus: 0.7, pickup: 0.85, truck: 0.7 };
/** what each bay wants: the city's parked mix for a car's, else its category */
const WANT: Record<string, Want> = { car: "car", bus: "bus", pickup: "pickup", truck: "truck" };
/** the stations' slabs: their top over the site's 0 */
const SLAB = 0.06;
/** how near (m) the outskirts' spots are filled */
const NEAR = 900;

/** a number 0 … 1 from a place and a salt */
function at(x: number, z: number, n: number): number {
  let h = (Math.round(x * 10) * 73856093) ^ (Math.round(z * 10) * 19349663) ^ (n * 83492791);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** what's parked at a bay (null: it's left empty, or the catalog has nothing of its kind) */
export function bayCar(b: { x: number; z: number; heading: number; category: string }, y: number, owner: THREE.Object3D | null): CarSpot | null {
  if (at(b.x, b.z, 1) >= (FULL[b.category] ?? 0.6)) return null;
  const p = parkedKind(WANT[b.category] ?? "car", Math.floor(at(b.x, b.z, 2) * 2 ** 31));
  if (!p) return null;
  return { kind: p.kind.name, variant: p.variant, paint: null, bare: false, x: b.x, y, z: b.z, yaw: b.heading + (at(b.x, b.z, 3) - 0.5) * 0.06, owner, ...(owner ? null : { ground: true }) };
}

/** a parked car's footprint: its middle, its axes, half its width and length */
const box = (s: CarSpot) => {
  const k = vehicleKind(s.kind), sn = Math.sin(s.yaw), cs = Math.cos(s.yaw);
  return { x: s.x, z: s.z, axes: [[sn, cs], [cs, -sn]] as const, half: [k.length / 2, k.width / 2] as const };
};

/** Do two parked cars stand clear of each other, with `gap` m between them? */
export function clearOf(a: CarSpot, b: CarSpot, gap = 0.4): boolean {
  const p = box(a), q = box(b), dx = q.x - p.x, dz = q.z - p.z;
  for (const [ax, az] of [...p.axes, ...q.axes]) {
    const reach = (o: typeof p) => o.half[0] * Math.abs(ax * o.axes[0][0] + az * o.axes[0][1]) + o.half[1] * Math.abs(ax * o.axes[1][0] + az * o.axes[1][1]);
    if (Math.abs(dx * ax + dz * az) >= reach(p) + reach(q) + gap) return true;
  }
  return false;
}

/** the cars at a station's bays: each bay in turn, left empty if its car would stand in one already there */
export function stationCars(bays: readonly { x: number; z: number; heading: number; category: string }[], y: number, owner: THREE.Object3D | null): CarSpot[] {
  const list: CarSpot[] = [];
  for (const bay of bays) { const s = bayCar(bay, y, owner); if (s && list.every(o => clearOf(o, s))) list.push(s); }
  return list;
}

export class BayCars {
  private readonly stations: { id: string; bays: ReturnType<typeof stationBays> }[];
  /** what's parked now: a station's by its id, an outskirts spot's by where it is */
  private readonly parked = new Map<string, CarSpot[]>();
  private readonly boxes = new Map<string, Body[]>();
  private wait = 0;

  constructor(sites: readonly Site[], private readonly o: { sites: BaySites | null; spots: BaySpots | null; ground: BayGround; /** the physics, to make them solid */ solids?: Pick<PhysicsWorld, "addBox" | "remove"> | null }) {
    this.stations = sites.filter(s => s.build === "fuelStation" || s.build === "busHub").map(s => ({ id: s.id, bays: stationBays(s) }));
  }

  /** how many vehicles it has parked */
  get count(): number {
    let n = 0;
    for (const l of this.parked.values()) n += l.length;
    return n;
  }

  /** Park and unpark round (x, z) (every half second or so; `dt` s since the last call). */
  update(dt: number, x: number, z: number, force = false): void {
    this.wait -= dt;
    if (this.wait > 0 && !force) return;
    this.wait = 0.5;
    const seen = new Set<string>();
    // the stations: while built, on their slab (moved with it if it's set down again)
    const built = this.o.sites?.built;
    for (const st of this.stations) {
      const b = built?.get(st.id);
      const key = `site:${st.id}`;
      if (!b) continue;
      seen.add(key);
      const y = b.y + b.dy + SLAB, had = this.parked.get(key);
      if (had && Math.abs((had[0]?.y ?? y) - y) < 0.05) continue;
      if (had) this.drop(key);
      const list = stationCars(st.bays, y, b.group);
      for (const s of list) parkCar(s);
      this.parked.set(key, list);
      this.solid(key, list);
    }
    // the outskirts' spots in the tiles held now, once the ground under them is in
    for (const sp of this.o.spots?.spots(x, z, NEAR) ?? []) {
      const key = `spot:${Math.round(sp.x * 10)},${Math.round(sp.z * 10)}`;
      if (this.parked.has(key)) { seen.add(key); continue; }
      if (!this.o.ground.isLoaded(sp.x, sp.z)) continue;
      seen.add(key);
      const s = bayCar(sp, this.o.ground.floorAt(sp.x, sp.z), null);
      if (s) parkCar(s);
      this.parked.set(key, s ? [s] : []);
      if (s) this.solid(key, [s]);
    }
    for (const key of [...this.parked.keys()]) if (!seen.has(key)) this.drop(key);
  }

  private solid(key: string, list: readonly CarSpot[]): void {
    const world = this.o.solids;
    if (!world || !list.length) return;
    this.boxes.set(key, list.map(s => {
      const k = vehicleKind(s.kind), h = k.height - 0.25;
      return world.addBox({ x: k.width, y: h, z: k.length }, { x: s.x, y: s.y + 0.25 + h / 2, z: s.z }, { rotation: { x: 0, y: Math.sin(s.yaw / 2), z: 0, w: Math.cos(s.yaw / 2) } });
    }));
  }

  private drop(key: string): void {
    for (const b of this.boxes.get(key) ?? []) this.o.solids!.remove(b);
    this.boxes.delete(key);
    const l = this.parked.get(key);
    this.parked.delete(key);
    if (l?.length) { const mine = new Set(l); unparkCars(s => mine.has(s)); }
  }

  dispose(): void {
    for (const key of [...this.parked.keys()]) this.drop(key);
  }
}
