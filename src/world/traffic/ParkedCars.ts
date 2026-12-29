import * as THREE from "three";
import { SIGHT } from "../../engine/core/sight";
import { CAR_SPOTS, type CarSpot } from "../env/carSpots";
import { carLods, kindOrNull, type CarLods } from "./vehicles";
import { wantModel } from "./carPool";
import { addCarInstances, carMaterial } from "./carMaterial";
import { wearOf } from "./carLook";
import { parkedPlate, PlateBatch, type PlateNo } from "./plates";
import { WHEEL_DETAIL, WheelBatch } from "./wheels";
import { CarShadows } from "./carShadows";
import { GroundShade } from "./groundShade";
import { sendFirst } from "./upload";
import { settle, type Stance, type StandAt } from "./stance";

/**
 * Every still vehicle the builders parked (car parks, kerbside parking, carports, the camps' 4×4s,
 * the yards' lorries: env/carSpots), drawn as the traffic draws its own: the same models
 * (catalog.ts; each once its model has loaded), at the same levels of detail by distance (the nearest few in full, with full
 * wheels: tyre, rim and brake disc; then the middling body with plain wheels; then the far shapes),
 * in the same material (paint, glass, chrome; their lamps off). One instanced mesh per shape and
 * level of detail, so the whole map's parked cars are a few dozen draw calls round the eye.
 *
 * A car stays the model it was parked as. If that model's left play since and its shapes have been
 * given back (carPool.ts), they're asked for again when the car comes within range, and kept for as
 * long as any of it is (`uses`).
 *
 * They used to be baked into the Kit's patches as the plainest shape there is (the far body, under
 * two hundred triangles, with a flat disc for each wheel): fine across a car park, crude beside you.
 */
export interface ParkedOptions {
  /** how far parked vehicles are drawn, m */
  range: number;
  /** at most this many drawn in full detail (the nearest, within `WHEEL_DETAIL.near`) */
  nearMax: number;
}

interface Look { lods: CarLods; radius: number; mid: number; /** its fleets' names, by level of detail */ keys: string[] }
interface Fleet { mesh: THREE.InstancedMesh; model: string; n: number; lamp: THREE.InstancedBufferAttribute; paint: THREE.InstancedBufferAttribute; car: THREE.InstancedBufferAttribute }
interface Seen { s: CarSpot; look: Look; d2: number; lod: number }

const CELL = 64;
/** the ones this near are stood on the ground as it's drawn, m */
const STAND = 110;
/** the ones this near the player may cast a shadow that's seen, m */
const CAST = 80;
const cellKey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);

const _eye = new THREE.Vector3();
const _pv = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _sphere = new THREE.Sphere();

/** how long since a parked car was washed (carLook.ts; one with no wheels has been there for years) */
export const parkedWear = (s: CarSpot): number => s.bare ? 1 : wearOf(Math.round(s.x * 37) ^ Math.round(s.z * 53));
/** how far round a spot's car's wheels stopped: each with its spokes somewhere else, rad */
export const restSpin = (s: CarSpot): number => ((s.x * 7.13 + s.z * 3.71) % 6.2832 + 6.2832) % 6.2832;

/** a spot's car's matrix, upright (column-major) */
function stand(m: Float32Array | number[], s: CarSpot): void {
  const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
  m[0] = c; m[1] = 0; m[2] = -sn; m[3] = 0;
  m[4] = 0; m[5] = 1; m[6] = 0; m[7] = 0;
  m[8] = sn; m[9] = 0; m[10] = c; m[11] = 0;
  m[12] = s.x; m[13] = s.y; m[14] = s.z; m[15] = 1;
}

export class ParkedCars {
  readonly stats = { spots: 0, drawn: 0, full: 0, bodyTriangles: 0, draws: 0 };
  private readonly cells = new Map<number, CarSpot[]>();
  private version = -1;
  private readonly looks = new Map<string, Look>();
  /** each spot's look's name (not put together every frame) */
  private readonly lookKey = new WeakMap<CarSpot, string>();
  private readonly fleets = new Map<string, Fleet>();
  /** the frame each model last had a car within range, and which frame this is */
  private readonly inRange = new Map<string, number>();
  private frame = 0;
  private readonly wheels: WheelBatch;
  private readonly shade: GroundShade;
  /** the drawn ground's height by a point (null: not there yet), for a car to be stood on (none: it stays as it was placed); and how each one near stands */
  standOn: ((s: CarSpot) => StandAt | null) | null = null;
  private readonly stances = new WeakMap<CarSpot, Stance>();
  private readonly plates: PlateBatch;
  private readonly numbers = new WeakMap<CarSpot, PlateNo>();
  /** the ones drawn in full by someone else (ParkedRigs.ts): only the shade under them's drawn here */
  readonly full = new Set<CarSpot>();
  private readonly seen: Seen[] = [];
  private readonly pool: Seen[] = [];
  private readonly shownOf = new Map<THREE.Object3D, boolean>();
  private readonly mats = new Float32Array(16);
  private readonly want = new Map<string, number>();
  private readonly colours = new Map<string, THREE.Color>();

  /** the eye's in a hall, and sees them through its glass: in full, and in the middling shape, only from nearer (it comes and goes over a second or so, the nearest last) */
  behindGlass = false;
  private clear = 1;

  constructor(private readonly scene: THREE.Scene, readonly options: ParkedOptions = { range: 420, nearMax: 12 }) {
    this.wheels = new WheelBatch(scene, "parked");
    this.shade = new GroundShade(scene, 64);
    this.plates = new PlateBatch(scene, "parked");
    CarShadows.in(scene).sources.add(this.cast);
  }

  /** a model's look (made the first time it's wanted, once its model has loaded, then shared); null until then (and its model asked for, if its shapes were given back) */
  private look(s: CarSpot): Look | null {
    let key = this.lookKey.get(s);
    if (!key) this.lookKey.set(s, key = `${s.kind}/${s.variant}`);
    let l = this.looks.get(key);
    if (l) return l;
    const kind = kindOrNull(s.kind), lods = kind ? carLods(kind, s.variant) : null;
    if (!lods) { wantModel(s.kind); return null; }
    const b = lods.geometries[0]!.boundingSphere ?? (lods.geometries[0]!.computeBoundingSphere(), lods.geometries[0]!.boundingSphere!);
    l = { lods, radius: b.radius, mid: b.center.y, keys: lods.geometries.map((_, i) => `${lods.key}#${i}`) };
    this.looks.set(key, l);
    return l;
  }

  /** (carPool.ts: these don't drive off) */
  readonly stays = true;

  /** Is a car of this model parked within range (carPool.ts: a model that's left play keeps its shapes while one is)? */
  uses(id: string): boolean {
    return (this.inRange.get(id) ?? -9) >= this.frame - 1;
  }

  /** Let go of everything made of a model's shapes (none of it is within range; the shapes are about to be given back). */
  forget(id: string): void {
    for (const [key, l] of this.looks) if (l.lods.key === id) this.looks.delete(key);
    // (and the last frame's list, which had them)
    this.seen.length = this.pool.length = 0;
    for (const [key, f] of this.fleets) {
      if (f.model !== id) continue;
      this.fleets.delete(key);
      this.scene.remove(f.mesh);
      f.mesh.geometry.dispose();
      f.mesh.dispose();
    }
  }

  /** the instanced mesh a shape at one level of detail is drawn with, room for `need` (made, or grown, when wanted) */
  private fleet(l: Look, lod: number, need: number): Fleet {
    const i = Math.min(lod, l.lods.geometries.length - 1), key = l.keys[i]!;
    let f = this.fleets.get(key);
    if (f && f.mesh.instanceMatrix.count >= need) return f;
    const shape = l.lods.geometries[i]!, g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(shape.attributes)) if (name !== "iLamp" && name !== "iPaint" && name !== "iCar") g.setAttribute(name, a);
    g.setIndex(shape.index);
    g.boundingSphere = shape.boundingSphere?.clone() ?? null;
    const size = Math.max(8, need * 2, f ? f.mesh.instanceMatrix.count * 2 : 0);
    const { lamp, paint, car } = addCarInstances(g, size, shape.userData.cabin as number);
    const mesh = new THREE.InstancedMesh(g, carMaterial(), size);
    mesh.name = `parked ${key}`;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.count = 0;
    if (f) {
      this.scene.remove(f.mesh);
      f.mesh.geometry.dispose();
      f.mesh.dispose();
      f.mesh = mesh; f.lamp = lamp; f.paint = paint; f.car = car;
    } else this.fleets.set(key, f = { mesh, model: l.lods.key, n: 0, lamp, paint, car });
    this.scene.add(mesh);
    return f;
  }

  /** a builder's own paint, as a colour (made once) */
  private colour(c: string): THREE.Color {
    let v = this.colours.get(c);
    if (!v) this.colours.set(c, v = new THREE.Color(c));
    return v;
  }

  /** the spots by square of ground (again whenever more have been parked) */
  private index(): void {
    if (this.version === CAR_SPOTS.version) return;
    this.version = CAR_SPOTS.version;
    this.cells.clear();
    for (const s of CAR_SPOTS.list) {
      const k = cellKey(Math.floor(s.x / CELL), Math.floor(s.z / CELL));
      let c = this.cells.get(k);
      if (!c) this.cells.set(k, c = []);
      c.push(s);
    }
    this.stats.spots = CAR_SPOTS.list.length;
  }

  /** whether a builder's group (and everything it's in) is showing */
  private shown(o: THREE.Object3D | null): boolean {
    if (!o) return true;
    let v = this.shownOf.get(o);
    if (v === undefined) {
      v = true;
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) { v = false; break; }
      this.shownOf.set(o, v);
    }
    return v;
  }

  /** Those within `r` m of (x, z), added to `into`. */
  near(x: number, z: number, r: number, into: CarSpot[]): CarSpot[] {
    this.index();
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
      for (const s of this.cells.get(cellKey(cx, cz)) ?? []) if ((s.x - x) ** 2 + (s.z - z) ** 2 < r * r) into.push(s);
    }
    return into;
  }

  /** How a car stands: its matrix put in `m`, and how it's stood on the ground (null: not yet, or it isn't: upright where it was placed). */
  standing(s: CarSpot, m: number[]): Stance | null {
    const st = this.stances.get(s) ?? this.settled(s);
    if (!st) stand(m, s);
    else for (let k = 0; k < 16; k++) m[k] = st.matrix[k]!;
    return st;
  }

  /** a car stood on the ground as it's drawn (null: the ground isn't there yet, or it isn't to be) */
  private settled(s: CarSpot): Stance | null {
    const wheels = this.look(s)?.lods.wheels, ground = !s.bare && wheels?.length === 4 ? this.standOn?.(s) : null;
    const st = ground ? settle(s.x, s.y, s.z, s.yaw, wheels!, ground) : null;
    if (st) this.stances.set(s, st);
    return st;
  }

  /** Is what a car belongs to showing? */
  showing(s: CarSpot): boolean {
    for (let p: THREE.Object3D | null = s.owner; p; p = p.parent) if (!p.visible) return false;
    return true;
  }

  /** Draw the parked vehicles round the camera (each frame, after the camera has moved). */
  update(camera: THREE.Camera): void {
    this.index();
    const frame = ++this.frame, inRange = this.inRange;
    camera.getWorldPosition(_eye);
    _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pv);
    this.shownOf.clear();
    const range = this.options.range, r2 = range * range, seen = this.seen;
    let used = 0;
    seen.length = 0;
    const c0x = Math.floor((_eye.x - range) / CELL), c1x = Math.floor((_eye.x + range) / CELL);
    const c0z = Math.floor((_eye.z - range) / CELL), c1z = Math.floor((_eye.z + range) / CELL);
    for (let cx = c0x; cx <= c1x; cx++) for (let cz = c0z; cz <= c1z; cz++) {
      const cell = this.cells.get(cellKey(cx, cz));
      if (!cell) continue;
      for (const s of cell) {
        const dx = s.x - _eye.x, dy = s.y - _eye.y, dz = s.z - _eye.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r2) continue;
        inRange.set(s.kind, frame);
        const look = this.look(s);
        if (!look || !this.shown(s.owner)) continue;
        _sphere.center.set(s.x, s.y + look.mid, s.z);
        _sphere.radius = look.radius;
        if (!_frustum.intersectsSphere(_sphere) || SIGHT.far(_sphere)) continue;
        const o = this.pool[used] ??= { s, look, d2, lod: 3 };
        used++;
        o.s = s; o.look = look; o.d2 = d2;
        seen.push(o);
      }
    }
    // how much of each is drawn: the nearest few in full, then less and less (as the traffic is)
    // (they stand still, so nearer than the traffic's: the middling shape and plain wheels to 0.3 of
    // the wheels' range, then the far shape with the plainest wheels to its end, then no wheels)
    this.clear = this.behindGlass ? Math.max(0.4, this.clear - 0.008) : Math.min(1, this.clear + 0.008);
    const near = WHEEL_DETAIL.near * this.clear, far = WHEEL_DETAIL.far, mid2 = (far * WHEEL_DETAIL.mid * 0.75 * this.clear) ** 2;
    seen.sort((a, b) => a.d2 - b.d2);
    let full = 0;
    for (const o of seen) {
      if (this.full.has(o.s)) o.lod = 0;
      else if (o.d2 < near * near && full < this.options.nearMax) { o.lod = 0; full++; }
      else o.lod = o.d2 < mid2 ? 1 : o.d2 < far * far ? 2 : 3;
    }
    for (const f of this.fleets.values()) f.n = 0;
    // (how many of each shape at each level, so each fleet is grown once)
    const want = this.want;
    want.clear();
    for (const o of seen) {
      if (this.full.has(o.s)) continue;
      const key = o.look.keys[Math.min(o.lod, o.look.keys.length - 1)]!;
      want.set(key, (want.get(key) ?? 0) + 1);
    }
    this.wheels.begin();
    this.shade.begin();
    this.plates.begin(_eye);
    let tris = 0, fitted = 0;
    const m = this.mats;
    for (const o of seen) {
      const s = o.s, elsewhere = this.full.has(s);
      stand(m, s);
      // (close by, stood on the ground as it's drawn: tipped to its slope, each wheel down on it; a few a frame)
      let st: Stance | undefined;
      const wheels = o.look.lods.wheels;
      const ground = o.d2 < STAND * STAND && !s.bare && wheels.length === 4 ? this.standOn?.(s) : null;
      if (ground) {
        st = this.stances.get(s);
        if (!st && fitted++ < 4) { const made = settle(s.x, s.y, s.z, s.yaw, wheels, ground); if (made) this.stances.set(s, st = made); }
        if (st) for (let k = 0; k < 16; k++) m[k] = st.matrix[k]!;
      }
      if (!elsewhere) {
        const key = o.look.keys[Math.min(o.lod, o.look.keys.length - 1)]!, f = this.fleet(o.look, o.lod, want.get(key)!), i = f.n++;
        (f.mesh.instanceMatrix.array as Float32Array).set(m, i * 16);
        const p = s.paint ? this.colour(s.paint) : o.look.lods.paint, pa = f.paint.array;
        if (p) { pa[i * 4] = p.r; pa[i * 4 + 1] = p.g; pa[i * 4 + 2] = p.b; pa[i * 4 + 3] = 0; } else pa[i * 4 + 3] = 1;
        f.car.array[i * 4] = parkedWear(s);
        tris += (f.mesh.geometry.index?.count ?? 0) / 3;
      }
      // (its number: a wreck up on blocks has lost its plates)
      if (!s.bare && !elsewhere) this.plates.add(m, 0, o.look.lods.plates[Math.min(o.lod, o.look.lods.plates.length - 1)]!, this.number(s), 0);
      // its wheels: in full close by, plain ones further off, none far away
      const spin = restSpin(s);
      if (o.lod < 3 && !s.bare && !elsewhere) for (let k = 0; k < wheels.length; k++) { const w = wheels[k]!; this.wheels.add(m, 0, w, w.radius + (st?.wheels[k] ?? 0), s.steer && w.z > 0 ? s.steer : 0, spin, o.lod === 0, w.shade, o.lod === 2); }
      if (o.d2 < this.shade.reach2 && !s.bare && wheels.length > 1) {
        const b = o.look.lods.geometries[0]!.boundingBox, w = wheels[0]!, r = wheels[wheels.length - 1]!;
        this.shade.add(m, 0, Math.abs(w.x) + w.width / 2, b ? (b.max.z - b.min.z) / 2 : w.z - r.z, Math.abs(w.x), w.z, r.z, w.width / 2);
      }
    }
    this.wheels.end();
    this.shade.end();
    this.plates.end();
    let draws = 0;
    for (const f of this.fleets.values()) {
      if (f.n || f.mesh.count) {
        sendFirst(f.mesh.instanceMatrix, Math.max(1, f.n));
        sendFirst(f.paint, Math.max(1, f.n));
        sendFirst(f.car, Math.max(1, f.n));
      }
      f.mesh.count = f.n;
      f.mesh.visible = f.n > 0;
      if (f.n) draws++;
    }
    this.stats.drawn = seen.length;
    this.stats.full = full;
    this.stats.bodyTriangles = tris;
    this.stats.draws = draws;
  }

  /** each near enough to the player for its shadow to be seen: in view or not */
  private readonly cast = (to: CarShadows): void => {
    const { x, z } = to.at, m = this.mats;
    for (let cx = Math.floor((x - CAST) / CELL); cx <= Math.floor((x + CAST) / CELL); cx++) for (let cz = Math.floor((z - CAST) / CELL); cz <= Math.floor((z + CAST) / CELL); cz++) {
      for (const s of this.cells.get(cellKey(cx, cz)) ?? []) {
        if ((s.x - x) ** 2 + (s.z - z) ** 2 > CAST * CAST) continue;
        const l = this.look(s), st = this.stances.get(s);
        if (!l || this.full.has(s) || !this.shown(s.owner)) continue;
        stand(m, s);
        to.add(l.lods, st ? st.matrix : m, 0, s.bare ? "bare" : "");
      }
    }
  };

  /** a spot's car's number (its own as long as it stands there) */
  number(s: CarSpot): PlateNo {
    let p = this.numbers.get(s);
    if (!p) this.numbers.set(s, p = parkedPlate(s.x, s.z, kindOrNull(s.kind)!.category));
    return p;
  }

  /** every parked vehicle written down (for tools) */
  get spots(): readonly CarSpot[] {
    return CAR_SPOTS.list;
  }

  /** triangles in the parked vehicles' wheels now (for a readout) */
  get wheelTriangles(): number {
    return this.wheels.triangles;
  }

  dispose(): void {
    CarShadows.in(this.scene).sources.delete(this.cast);
    for (const f of this.fleets.values()) { this.scene.remove(f.mesh); f.mesh.geometry.dispose(); f.mesh.dispose(); }
    this.fleets.clear();
    this.wheels.dispose();
    this.shade.dispose();
    this.plates.dispose();
  }
}

