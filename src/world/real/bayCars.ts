import type * as THREE from "three";
import { parkCar, unparkCars, type CarSpot } from "../env/carSpots";
import { parkedKind } from "../traffic/vehicles";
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

/** the people's map of what's solid (playground/crowd/footmap.ts) */
export interface BayFoot {
  add(boxes: { size: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; yaw: number }[]): unknown;
  remove(solids: never): void;
}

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
  return { kind: p.kind.name, variant: p.variant, paint: null, bare: false, x: b.x, y, z: b.z, yaw: b.heading + (at(b.x, b.z, 3) - 0.5) * 0.06, owner };
}

export class BayCars {
  private readonly stations: { id: string; bays: ReturnType<typeof stationBays> }[];
  /** what's parked now: a station's by its id, an outskirts spot's by where it is */
  private readonly parked = new Map<string, CarSpot[]>();
  private readonly solid = new Map<string, unknown>();
  private wait = 0;

  constructor(sites: readonly Site[], private readonly o: { sites: BaySites | null; spots: BaySpots | null; ground: BayGround; foot?: BayFoot | null }) {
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
      const list: CarSpot[] = [];
      for (const bay of st.bays) { const s = bayCar(bay, y, b.group); if (s) { parkCar(s); list.push(s); } }
      this.park(key, list);
    }
    // the outskirts' spots in the tiles held now, once the ground under them is in
    for (const sp of this.o.spots?.spots(x, z, NEAR) ?? []) {
      const key = `spot:${Math.round(sp.x * 10)},${Math.round(sp.z * 10)}`;
      if (this.parked.has(key)) { seen.add(key); continue; }
      if (!this.o.ground.isLoaded(sp.x, sp.z)) continue;
      seen.add(key);
      const s = bayCar(sp, this.o.ground.floorAt(sp.x, sp.z), null);
      if (s) parkCar(s);
      this.park(key, s ? [s] : []);
    }
    for (const key of [...this.parked.keys()]) if (!seen.has(key)) this.drop(key);
  }

  /** (people walk round them) */
  private park(key: string, list: CarSpot[]): void {
    this.parked.set(key, list);
    if (list.length && this.o.foot) this.solid.set(key, this.o.foot.add(list.map(s => ({ size: { x: 1.95, y: 1.5, z: 4.8 }, pos: { x: s.x, y: s.y + 0.75, z: s.z }, yaw: s.yaw }))));
  }

  private drop(key: string): void {
    const solid = this.solid.get(key);
    if (solid) { this.solid.delete(key); this.o.foot?.remove(solid as never); }
    const l = this.parked.get(key);
    this.parked.delete(key);
    if (l?.length) { const mine = new Set(l); unparkCars(s => mine.has(s)); }
  }

  dispose(): void {
    for (const key of [...this.parked.keys()]) this.drop(key);
  }
}
