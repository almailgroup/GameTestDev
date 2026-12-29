import * as THREE from "three";
import type { Kit } from "../kit/Kit";
import type { WheelSpot } from "./wheels";
import type { LampSpot } from "./carMesh";
import { MODELS, CRUISE, MIX, bodyWidth, catalogModel, mixOf, paintOf, pickModel, seeded, variantsOf, type CatalogModel, type Category, type RoadKind, type Want } from "./catalog";
import { SAND_KINDS } from "./sandKinds";
import { modelLods, modelReady, modelsPending } from "./modelCars";
import { modelsInPlay } from "./carPool";
import type { PlateSpot } from "./plates";

/**
 * The vehicles as the traffic, the car parks and the driving know them: one kind for each model in
 * the catalog (catalog.ts), its size, how fast it goes, how many looks it has (its own paint and, if
 * it may be repainted, the others). Every vehicle is centred on the origin with its wheels on y = 0
 * and its front towards +z.
 */
export interface VehicleKind {
  /** the model's id (catalog.json) */
  name: string;
  model: CatalogModel;
  category: Category;
  /** what the game calls it ("full-size SUV") */
  label: string;
  /** its body's size, m (the width without its mirrors) */
  length: number;
  width: number;
  height: number;
  /** how many looks it has (its paints) */
  variants: number;
  /** how fast it goes, as a share of the road's speed */
  speed: number;
  /** its mass as it drives, kg: the real one's at the kerb and a driver (crash.ts's bodies) */
  mass: number;
}

function kindOf(m: CatalogModel): VehicleKind {
  return { name: m.id, model: m, category: m.category, label: m.label, length: m.size.length, width: bodyWidth(m), height: m.size.height, variants: variantsOf(m), speed: CRUISE[m.category], mass: m.specs.game?.mass ?? Math.round(m.specs.kg + 80) };
}

export const VEHICLES: readonly VehicleKind[] = MODELS.map(kindOf);
const BY_NAME = new Map([...VEHICLES, ...SAND_KINDS.map(kindOf)].map(v => [v.name, v]));

/** The vehicle kind of that model id. */
export function vehicleKind(name: string): VehicleKind {
  const kind = BY_NAME.get(name);
  if (!kind) throw new Error(`no vehicle called ${name}`);
  return kind;
}

/** Which of a kind's looks a random number (0 … 1) picks: its own paint and white the most. */
export function pickVariant(kind: VehicleKind, r: number): number {
  return Math.min(kind.variants - 1, Math.floor(r * r * kind.variants));
}

/**
 * Which kind a random number (0 … 1) picks for a road (catalog.ts's MIX: by category, then model),
 * out of the models in play (carPool.ts; no pool: every one) whose model is loaded (`ready`; a
 * category with none gives its share to the others). Null if none is ready yet (by default, until
 * the start's models' traffic files are all in or have failed, so the first cars out aren't all
 * the first models loaded).
 */
export function pickVehicle(r: number, road: RoadKind, ready: (id: string) => boolean = id => !modelsPending() && modelReady(id)): VehicleKind | null {
  const m = pickModel(r, MIX[road], m => ready(m.id), modelsInPlay());
  return m ? BY_NAME.get(m.id)! : null;
}

/**
 * A vehicle as the traffic draws it: its shapes at three levels of detail (near, middling, far),
 * where its wheels go, its lamps (for their glow), and the paint to put on it (null: its own).
 * Each shape carries `aPart` (what each face is, carMesh.ts) for the vehicles' material. Null until
 * its model has loaded.
 */
export interface CarLods { key: string; geometries: THREE.BufferGeometry[]; wheels: WheelSpot[]; lamps: LampSpot[]; paint: THREE.Color | null; /** its number plates' places on each shape */ plates: PlateSpot[][] }

const paints = new Map<string, THREE.Color>();

/** The shapes, wheels and lamps of a kind's look (null: its model isn't loaded). */
export function carLods(kind: VehicleKind, variant: number): CarLods | null {
  const m = modelLods(kind.name);
  if (!m) return null;
  const p = paintOf(kind.model, variant);
  let paint: THREE.Color | null = null;
  if (p) { paint = paints.get(p) ?? new THREE.Color(p); paints.set(p, paint); }
  return { key: kind.name, geometries: m.geometries, wheels: m.wheels.map(w => ({ ...w })), lamps: m.lamps, paint, plates: m.plates };
}

/** Copies of wheel spots, the front axle's marked as the steered ones. */
export function steered(wheels: readonly WheelSpot[]): WheelSpot[] {
  const front = Math.max(...wheels.map(w => w.z));
  return wheels.map(w => ({ ...w, front: w.z > front - 0.3 }));
}

/** The distance between a vehicle's front axle and the middle of its back ones, m. */
export function wheelbase(wheels: readonly WheelSpot[]): number {
  const front = wheels.filter(w => w.front), back = wheels.filter(w => !w.front);
  if (!front.length || !back.length) return 2.5;
  const mean = (l: WheelSpot[]) => l.reduce((a, w) => a + w.z, 0) / l.length;
  return mean(front) - mean(back);
}

/**
 * The kind a place parks (a category, or a mix: "car", "work", "desert"), picked by its seed from
 * the models in play as it's built (carPool.ts; no pool: every model in the catalog), whether loaded
 * or not: the place is built once; the car is drawn when its model's in, and stays what it is for
 * as long as the place stands. And which look. Null if no model of what's wanted exists.
 */
export function parkedKind(want: Want, seed: number): { kind: VehicleKind; variant: number } | null {
  // (none of what's wanted in play, its file lost: one from the whole catalog, fetched when the car's in range)
  const m = pickModel(seeded(seed), mixOf(want), undefined, modelsInPlay()) ?? pickModel(seeded(seed), mixOf(want));
  if (!m) return null;
  const kind = BY_NAME.get(m.id)!;
  return { kind, variant: pickVariant(kind, seeded(seed * 7 + 3)) };
}

/**
 * A parked vehicle, where the kit is (car parks, kerbside parking, carports, camps, yards), nose
 * along +z, and solid (unless `solid` is false): written down for the parked-car layer
 * (ParkedCars.ts), which draws it as the traffic draws its kind once its model has loaded. What it
 * is: `want` (a category, or a mix: "car", "work", "desert"), picked by `seed` (by default, by where
 * it is). Nothing if there's no model of that kind. `y`: its wheels this far up (or down: a shell
 * on blocks, `bare`). Returns the kind parked, or null.
 */
export function parked(k: Kit, want: Want, seed?: number, o: { paint?: string; bare?: boolean; y?: number; solid?: boolean } = {}): VehicleKind | null {
  if (seed === undefined) {
    const w = k.toWorld(0, 0, 0);
    seed = Math.round(w.x * 10) * 73856093 ^ Math.round(w.z * 10) * 19349663;
  }
  const p = parkedKind(want, seed);
  if (!p) return null;
  const { kind, variant } = p;
  const y = o.y ?? 0;
  k.vehicle(kind.name, variant, 0, y, 0, 0, { paint: o.paint, bare: o.bare });
  if (o.solid !== false) k.solid(0, 0, kind.width, kind.length, y, y + kind.height);
  return kind;
}

/** The kind of a model id, or null (a catalog that's changed under a saved game). */
export function kindOrNull(name: string): VehicleKind | null {
  return catalogModel(name) ? vehicleKind(name) : null;
}
