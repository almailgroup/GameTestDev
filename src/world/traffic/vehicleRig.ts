import * as THREE from "three";
import { LEVERS } from "./levers";
import { carLods, type VehicleKind } from "./vehicles";
import { WHEEL_DETAIL, wheelGeometry, type WheelSpot } from "./wheels";
import { CarMesh, PART, type LampSpot, type Look, type V3 } from "./carMesh";
import { addCarInstances, carGlassMaterial, carMaterialDouble, GLASS_WITHIN, LAMP_POWER } from "./carMaterial";
import { blinkAt, CarGlow, lampDark, lampLevel, stepLamp, type LampLevels } from "./carGlow";
import { signalSpots } from "./signalSpots";
import { cyberMade } from "./cybertruck";
import { linkMatrix, sandMade, type SandMade } from "./sandCars";
import { envLevel, holdNear, letNearGo, modelMade, type LampKind } from "./modelCars";
import { squashWheel, type Flat } from "./tyreSquash";
import { rimLook, rimLookOf, type RimLook } from "./rimBlur";
import { paintOf } from "./catalog";
import { dressPacked, PACKED_LAMPS, type PackedLook } from "./packed";
import { PlatePair, plateFor, type PlateNo, type PlateSpot } from "./plates";
import { LIGHTER, lighterOf } from "./lighter";
import type { Measures } from "./measures";
import { ENV } from "../env/shared";
import { lightsOf } from "../env/shadowPass";

/**
 * A driveable vehicle drawn as a rig of parts that move: the body (its glass see-through, a cabin
 * inside: seats, dashboard, carpets, door cards, headliner), the four wheels, the driver's door on
 * its hinge, the steering wheel on its column, a seat to sit in, and its lamps. For the one being
 * driven (and the few parked close by), not for the traffic (that's instanced: Traffic.ts).
 *
 * Model frame: front +z, wheels on y = 0, +x the vehicle's LEFT (the driver sits on the left:
 * Kuwait drives on the right).
 *
 * The lamps (`lights.set`) light the lamp faces (the car material's `iLamp`), a halo round each lit
 * lamp (carGlow.ts), and at night two real spot lights from the headlamps onto the road (the left one
 * throws shadows on a desktop; on a phone neither does), with the two beams seen in the air. The spot lights are kept in the scene once made
 * (adding or taking away a light makes every material rebuild its shaders) and shared: a rig takes
 * them while its headlamps are on.
 */

/** 0 … 1 each; the rig smooths `brake` itself (on in ~0.1 s, off in ~0.2 s: carGlow.ts `stepLamp`) */
export interface LightState {
  head: number; brake: number; reverse: number; indicator?: -1 | 0 | 1 | 2;
  /** the daytime running lights: 1 while the engine runs (the driven car), 0 parked (0 unless set) */
  drl?: number;
  /** false: no spot lights from its headlamps onto the road (the traffic's rigs: the shared two are for the driven car) */
  beams?: boolean;
  /** how far the headlamps, tail lamps and running lights have come up since it was started, 0 … 1 (1 unless set) */
  power?: number;
  /** the main beam flashed: 1 while it's on (brighter than dipped, and seen by day too) */
  flash?: number;
}

/** how far over a dipped headlamp's face the main beam shows (the lamp's own level is 1) */
export const MAIN_BEAM = 0.8;

export interface VehicleRig {
  /** the whole drawn vehicle: body, glass, interior, wheels, door, steering wheel. Model frame: front +z, wheels on y = 0, +x the vehicle's LEFT (the driver sits on the left: Kuwait drives on the right) */
  root: THREE.Group;
  /**
   * the four wheels' pivots in order FL, FR, RL, RR (to be posed from physics: spin about local x,
   * steer about local y, moved for suspension). Each pivot's rotation order is "YXZ", so
   * `rotation.y = steer` (+ turns the wheel's front to +x, the left) and `rotation.x = spin`
   * (+ rolls forward) compose as a real wheel's; `position.y` is the wheel's centre height (its radius at rest).
   */
  wheels: THREE.Object3D[];
  /** each of those wheels' tyres on the ground (tyreSquash.ts `pressWheel`: set after it's posed; round until then) */
  tyres: Flat[];
  /** its rims from the side, for when they're too fast to see their spokes (rimBlur.ts) */
  rim: RimLook;
  /** the driver's door (front left, +x side), or null (quads, buggies) */
  door: null | {
    pivot: THREE.Object3D;            // rotate about its local y to open; set via open()
    open(t: number): void;            // 0 shut … 1 fully open (about 65–70°)
    handleOutside: THREE.Vector3;     // model frame: where the hand grabs from outside
    handleInside: THREE.Vector3;      // model frame: the inside pull, for closing
    standAt: THREE.Vector3;           // model frame: where a person stands to open it (feet, outside, beside the door's front edge)
    top?: number;                     // the top of its frame, m
  };
  /** ridden astride (a quad) */
  saddle?: boolean;
  /** the driver's door's outside handle (model frame), whether or not the door opens (none known: null) */
  handle?: THREE.Vector3 | null;
  /** the top of its gear lever's knob (model frame), if it has one between the seats (levers.ts) */
  lever?: THREE.Vector3 | null;
  /** the steering wheel (or handlebar) */
  steering: {
    pivot: THREE.Object3D;            // turned about its own column axis by set()
    set(angle: number): void;         // radians of steering-wheel rotation (+ = turning left); about 2.5 turns lock to lock on cars
    lockAngle: number;                // the steering-wheel angle at full road-wheel lock (e.g. 1.25 turns = 7.85 rad)
    center: THREE.Vector3; radius: number;   // model frame: the rim's centre and radius (for hand placement)
    axis: THREE.Vector3;              // model frame: the column direction, pointing at the driver
    grips(angle: number, out: { left: THREE.Vector3; right: THREE.Vector3 }): void; // model frame hand points on the rim at 9-and-3 for that wheel angle
  };
  /** where the driver sits: the hip (pelvis) point in the model frame, facing +z; and the feet's resting point */
  seat: { hip: THREE.Vector3; feet: THREE.Vector3 };
  lights: {
    set(s: LightState, dt: number): void;
    /** the lamps as they show now, after smoothing (0 … 1 each; for tests and readouts) */
    readonly now?: Readonly<{ head: number; brake: number; reverse: number; indicator: number; drl: number; flash?: number }>;
  };
  /** its number plates' number (one of its own until it's given one: a traffic car's, a parked one's) */
  plate: PlateNo;
  /** how long since it was washed, 0 … 1 (carLook.ts; clean until it's said) */
  wear: number;
  /** whether its own shape casts its shadow (as made), not a plain stand-in (carShadows.ts) */
  ownShadow: boolean;
  /** As much of its shape as shows from where the eye is (lighter.ts): all of it from up close. */
  detail(eye: THREE.Vector3): void;
  /** The eye's in the cabin (or not any more): its windows are clear to look out of, however dark they are from outside. */
  within(on: boolean): void;
  /** what was measured on its model beforehand (measures.ts; null: nothing, whoever needs it measures the rig) */
  known: Measures | null;
  dispose(): void;
}

// ---- the parts ------------------------------------------------------------------------------------

/** what a rig is made of: from a model (modelCars.ts: its own materials, as three.js objects) or the Cybertruck's (cybertruck.ts: the car material's geometry) */
interface Made {
  /** the body with its cabin (a geometry: glass in group 1); the door, in its hinge's frame (null: none opens); the steering wheel, in its own frame */
  body: THREE.BufferGeometry | THREE.Object3D;
  door: THREE.BufferGeometry | THREE.Object3D | null;
  steer: THREE.BufferGeometry | THREE.Object3D;
  lamps: LampSpot[];
  hinge: V3;
  handleOut: V3;
  handleIn: V3;
  standAt: V3;
  doorTop?: number;
  wheel: { at: V3; r: number; tilt: number };
  hip: V3; feet: V3;
  /** the door opens this far, rad */
  swing: number;
  /** its own wheel (in its own frame: the axle along x, outside +x) */
  wheelMesh: THREE.BufferGeometry | THREE.Object3D;
  /** its front left brake's caliper, in the wheel's frame (a model that has one) */
  caliper?: THREE.Object3D | null;
  /** more of the body and of the door, of its own materials (the Cybertruck's cabin and its door's card) */
  cabin?: THREE.Object3D; doorCard?: THREE.Object3D;
  /** its rim's half width round from 9 o'clock (a rim that isn't round), its steering's turn at full lock */
  rimRadius?: (angle: number) => number;
  lock: number;
  /** where its number plates go */
  plates: PlateSpot[];
  known?: Measures | null;
  /** the arms and springs that go up and down with its wheels (a sand car's), and whether it's ridden astride; no door nor handle */
  sand?: SandMade;
}

/** the drawn steering wheels of the models without their own (one each size) */
const drawnSteer = new Map<number, THREE.BufferGeometry>();

/** A steering wheel: a leather rim, three spokes, the hub (airbag) — in its own frame, the rim round +z. */
function steeringWheel(m: CarMesh, r: number): void {
  const rim: V3[] = [];
  for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; rim.push([Math.cos(a) * r, Math.sin(a) * r, 0]); }
  m.tube(rim, 0.017, { color: "#151618", part: PART.INTERIOR, gloss: 0.25 }, 8, true);
  const spoke: Look = { color: "#1f2022", part: PART.INTERIOR, gloss: 0.3 };
  for (const sx of [1, -1]) m.rbox([sx * r * 0.56, -0.012, -0.028], [r * 0.4, 0.024, 0.011], 0.01, spoke, { k: 1, roll: sx * 0.12 });
  m.rbox([0, -r * 0.56, -0.028], [0.03, r * 0.4, 0.011], 0.01, spoke, { k: 1 });
  m.rbox([0, -0.008, -0.036], [0.085, 0.068, 0.032], 0.03, { color: "#18191b", part: PART.INTERIOR, gloss: 0.2 }, { k: 2 });
  // (a bright accent ring round the hub's face, as most have)
  m.rbox([0, -0.008, -0.002], [0.05, 0.03, 0.003], 0.003, { color: "#8f959b", part: PART.CHROME, gloss: 0.8 }, { k: 1 });
}


/** A kind's rig parts (throws if its model isn't loaded yet: its near file's loading is started) and its paint (null: its own). */
function partsFor(kind: VehicleKind, variant: number): { made: Made; wheels: WheelSpot[]; paint: string | null } {
  if (kind.model.format === "cyber") {
    const c = cyberMade();
    if (!c) throw new Error(`the ${kind.name}'s model isn't loaded yet`);
    const mm: Made = {
      body: c.body, door: c.door, steer: c.steer, lamps: c.lamps,
      hinge: c.hinge, handleOut: c.handleOut, handleIn: c.handleIn, standAt: c.standAt,
      wheel: { at: c.wheelAt, r: c.r, tilt: c.tilt }, hip: c.hip, feet: c.feet, swing: c.swing,
      wheelMesh: c.wheel, rimRadius: c.rimRadius, lock: c.lock, cabin: c.cabin, doorCard: c.doorCard,
      plates: carLods(kind, variant)?.plates[0] ?? [],
    };
    return { made: mm, wheels: c.spots, paint: null };
  }
  if (kind.model.format === "made") {
    const c = sandMade(kind.name)!, n: V3 = [0, 0, 0];
    return { made: { body: c.body, door: null, steer: c.steer, lamps: c.lamps, hinge: n, handleOut: n, handleIn: n, standAt: c.standAt, wheel: { at: c.wheelAt, r: c.r, tilt: c.tilt }, hip: c.hip, feet: c.feet, swing: 0, wheelMesh: c.wheel, lock: c.lock, plates: [], sand: c }, wheels: c.spots, paint: paintOf(kind.model, variant) };
  }
  const c = modelMade(kind.name);
  if (!c) throw new Error(`the ${kind.name}'s model isn't loaded yet`);
  let steer: THREE.BufferGeometry | THREE.Object3D | null = c.steer;
  if (!steer) {
    // (a model whose steering wheel couldn't be told from its dashboard: one drawn where it is)
    const key = Math.round(c.r * 100);
    let g = drawnSteer.get(key);
    if (!g) { const m = new CarMesh(); steeringWheel(m, c.r); drawnSteer.set(key, g = m.geometry()); }
    steer = g;
  }
  const mm: Made = {
    body: c.body, door: c.door, steer, lamps: c.lamps,
    hinge: c.hinge, handleOut: c.handleOut, handleIn: c.handleIn, standAt: c.standAt, doorTop: c.doorTop,
    wheel: { at: c.wheelAt, r: c.r, tilt: c.tilt }, hip: c.hip, feet: c.feet, swing: c.swing,
    wheelMesh: c.wheel, caliper: c.caliper, lock: c.lock, plates: c.plates, known: c.known,
  };
  return { made: mm, wheels: c.spots, paint: paintOf(kind.model, variant) };
}

// ---- the spot lights from the headlamps ----------------------------------------------------------

/** how much a flash adds to the dipped beams' light on the road (theirs is 1) */
const FLASHED = 4;
interface Beam { light: THREE.SpotLight; user: object | null }
const BEAMS = new WeakMap<THREE.Object3D, Beam[]>();

/** a phone (main.ts lowers the wheels' detail there): two beams still, but no shadows */
const onPhone = () => WHEEL_DETAIL.nearMax < 10;

/**
 * The two beams there are for whoever's headlamps are on (dark till then). Asked for as the world's
 * made: a light more or less in it, and every shader has to be made again, a freeze of a second or
 * more at the first headlamp lit.
 */
export function beamsIn(scene: THREE.Object3D): Beam[] {
  let b = BEAMS.get(scene);
  if (b) return b;
  b = [];
  const phone = onPhone();
  for (let i = 0; i < 2; i++) {
    // (a low beam: a wide spread from the bumper out to 30–40 m)
    const l = new THREE.SpotLight("#fff2de", 0, 60, 0.62, 0.4, 1.5);
    l.name = "headlamp beam";
    if (!phone && i === 0) {
      l.castShadow = true;
      l.shadow.mapSize.set(512, 512);
      l.shadow.camera.near = 0.3;
      l.shadow.camera.far = 50;
      l.shadow.bias = -0.0005;
      l.shadow.normalBias = 0.03;
      l.shadow.autoUpdate = false;
      lightsOf(scene).add(l);
    }
    scene.add(l, l.target);
    b.push({ light: l, user: null });
  }
  BEAMS.set(scene, b);
  return b;
}

const _v = new THREE.Vector3(), _w = new THREE.Vector3();
/** rigs built so far (each one's number, until it's given one) */
let rigs = 0;

// ---- the rig ---------------------------------------------------------------------------------------

/** A rig's rims from the side: where its own wheel's face is, in the colours of the traffic's (baked: a near one's may be in a picture). */
function rimOf(id: string, wheel: THREE.BufferGeometry | THREE.Object3D, w: WheelSpot): RimLook {
  const own = wheel instanceof THREE.Object3D ? rimLook(wheel, w.radius) : rimLookOf(wheel, w.radius), g = wheelGeometry(id, "near");
  return g ? { ...rimLookOf(g, w.radius), out: own.out } : own;
}

/** A driveable vehicle as a rig (see the top of this file). */
export function buildRig(kind: VehicleKind, variant: number): VehicleRig {
  const { made: mm, wheels: spots, paint: own } = partsFor(kind, variant);
  const root = new THREE.Group();
  root.name = `rig ${kind.name} ${variant}`;
  holdNear(kind.name);
  let gone = false;
  const owned: THREE.BufferGeometry[] = [];
  const ownMats: THREE.Material[] = [];
  const lampAttrs: THREE.InstancedBufferAttribute[] = [], cars: THREE.InstancedBufferAttribute[] = [];
  /** every material of the model's this rig shows (to dim their reflections at night) */
  const shown = new Set<THREE.MeshStandardMaterial>();
  /** its glass as it's looked out through: each one's clear copy */
  const clear = { on: false, of: new Map<THREE.Material, THREE.MeshStandardMaterial>() };
  /** its own copies of the packed ones, each with its paint and lamps (packed.ts), and which lamps are in it */
  const packs: { look: PackedLook; lamps: LampKind[] }[] = [];
  const copies = new Map<THREE.Material, THREE.Material>();
  const paint = own ? new THREE.Color(own) : null;
  let wear = 0;

  /** a part: a geometry drawn with the car material (one instance: its lamps and paint), or a model's object (its materials, this rig's own copies: its paint and lamps are its own) */
  const part = (src: THREE.BufferGeometry | THREE.Object3D, name: string, glass: boolean): THREE.Object3D => {
    if (!(src instanceof THREE.BufferGeometry)) {
      const o = src.clone(true);
      o.name = name;
      o.traverse(x => {
        const mesh = x as THREE.Mesh;
        if (!mesh.isMesh) return;
        const swap = (m: THREE.Material): THREE.Material => {
          const sm = m as THREE.MeshStandardMaterial;
          if (!sm.userData.packed) { shown.add(sm); return m; }
          let c = copies.get(m) as THREE.MeshStandardMaterial | undefined;
          if (!c) {
            copies.set(m, c = sm.clone());
            const look = dressPacked(c);
            if (paint) look.paint.set(paint.r, paint.g, paint.b, 1);
            packs.push({ look, lamps: (sm.userData.lamps ?? []) as LampKind[] });
            ownMats.push(c);
            shown.add(c);
          }
          return c;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
      });
      return o;
    }
    const g = src.clone();
    owned.push(g);
    const { lamp, paint: pa, car } = addCarInstances(g, 1);
    cars.push(car);
    if (paint) { pa.array[0] = paint.r; pa.array[1] = paint.g; pa.array[2] = paint.b; pa.array[3] = 0; }
    lampAttrs.push(lamp);
    const mesh = new THREE.InstancedMesh(g, glass ? [carMaterialDouble(), carGlassMaterial()] : carMaterialDouble(), 1);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };

  root.add(part(mm.body, "body", !mm.sand)); // (a sand car has no glass)
  if (mm.cabin) root.add(part(mm.cabin, "cabin", false));
  const plates = new PlatePair(plateFor(++rigs, kind.category), mm.plates);
  root.add(plates.mesh);

  // the wheels, FL FR RL RR (the model's own, its outside towards +x: turned round for the right side)
  const order = orderWheels(spots);
  const tyres: Flat[] = [];
  const wheels = order.map((w, i) => {
    const pivot = new THREE.Object3D();
    pivot.name = ["FL", "FR", "RL", "RR"][i]!;
    pivot.rotation.order = "YXZ";
    pivot.position.set(w.x, w.radius, w.z);
    const m = part(mm.wheelMesh, "wheel", false), mine: THREE.Material[] = [];
    tyres.push(squashWheel(m, w.width / 2, w.radius, mine));
    for (const c of mine) { ownMats.push(c); shown.add(c as THREE.MeshStandardMaterial); }
    if (w.side < 0) m.rotation.y = Math.PI;
    pivot.add(m);
    root.add(pivot);
    // (its caliper goes where the hub does and turns with the steering, but the wheel spins without it; the right one's the left's in a mirror)
    if (i < 2 && mm.caliper) {
      const still = part(mm.caliper, "caliper", false), own = still.updateMatrix;
      still.scale.x = w.side;
      still.traverse(o => { o.castShadow = false; });
      still.updateMatrix = function () { this.position.copy(pivot.position); this.rotation.y = pivot.rotation.y; own.call(this); };
      root.add(still);
    }
    return pivot;
  });
  // (a lorry's other wheels, its inner duals and its second rear axle: there, but not posed)
  for (const w of spots) {
    if (order.includes(w)) continue;
    const m = part(mm.wheelMesh, "wheel", false);
    m.position.set(w.x, w.radius, w.z);
    if (w.side < 0) m.rotation.y = Math.PI;
    root.add(m);
  }

  // a sand car's arms and springs, from its frame to wherever its wheels are
  if (mm.sand) {
    const { list, arm, spring } = mm.sand.links;
    for (const springs of [false, true]) {
      const these = list.filter(l => !!l.spring === springs), g = (springs ? spring : arm).clone(), n = these.length * 4;
      owned.push(g);
      lampAttrs.push(addCarInstances(g, n).lamp);
      const mesh = new THREE.InstancedMesh(g, carMaterialDouble(), n), own = mesh.updateMatrix, M = new THREE.Matrix4();
      mesh.name = springs ? "springs" : "arms";
      mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.updateMatrix = function () {
        wheels.forEach((w, i) => these.forEach((l, k) => mesh.setMatrixAt(i * these.length + k, linkMatrix(l, order[i]!.side, order[i]!.z, w.position.x, w.position.y, w.position.z, M))));
        mesh.instanceMatrix.needsUpdate = true;
        own.call(this);
      };
      root.add(mesh);
    }
  }

  // the driver's door, on its hinge at its front edge (opening outwards: the back edge swings to +x)
  let door: VehicleRig["door"] = null;
  if (mm.door) {
    const pivot = new THREE.Group();
    pivot.name = "door";
    pivot.position.set(...mm.hinge);
    pivot.add(part(mm.door, "door panel", true));
    if (mm.doorCard) pivot.add(part(mm.doorCard, "door card", false));
    root.add(pivot);
    const swing = mm.swing;
    door = {
      pivot,
      open(t: number) { pivot.rotation.y = -THREE.MathUtils.clamp(t, 0, 1) * swing; },
      handleOutside: new THREE.Vector3(...mm.handleOut),
      handleInside: new THREE.Vector3(...mm.handleIn),
      standAt: new THREE.Vector3(...mm.standAt),
      top: mm.doorTop,
    };
  }

  // the steering wheel on its column, tilted back towards the driver. The pivot's local +z is the
  // column (pointing at the driver), its +x the vehicle's +x (the driver's left); the rim spins about +z.
  const steerPivot = new THREE.Group();
  steerPivot.name = "steering";
  const center = new THREE.Vector3(...mm.wheel.at);
  const axis = new THREE.Vector3(0, Math.sin(mm.wheel.tilt), -Math.cos(mm.wheel.tilt)).normalize();
  steerPivot.position.copy(center);
  steerPivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
  const spin = new THREE.Group();
  spin.name = "steering rim";
  steerPivot.add(spin);
  spin.add(part(mm.steer, "steering wheel", false));
  root.add(steerPivot);
  const Z = new THREE.Vector3(0, 0, 1), r = mm.wheel.r;
  const steering: VehicleRig["steering"] = {
    pivot: steerPivot,
    // (+: anticlockwise as the driver sees it, about the column that points at them: turning left)
    set(angle: number) { spin.rotation.z = angle; },
    lockAngle: mm.lock,
    center: center.clone(),
    radius: r,
    axis: axis.clone(),
    grips(angle: number, out) {
      // 9 and 3 as the driver sees the wheel: the pivot's local +x is the driver's left
      // (a rim that isn't round: its width where the hand holds it, the hand's place on it being its
      // angle less the way the wheel is turned now)
      for (const [side, s] of [["left", 1], ["right", -1]] as const) {
        const rr = mm.rimRadius ? mm.rimRadius((s > 0 ? 0 : Math.PI) + angle - spin.rotation.z) : r;
        _v.set(s * rr, 0, 0).applyAxisAngle(Z, angle).applyQuaternion(steerPivot.quaternion);
        out[side].copy(_v).add(center);
      }
    },
  };

  // the lamps
  const lamps = signalSpots(mm.lamps);
  const heads = lamps.filter(l => l.part === PART.HEAD);
  const headAt = (side: number): V3 => {
    const mine = heads.filter(l => Math.sign(l.p[0]) === side);
    if (!mine.length) return [side * kind.width * 0.33, 0.8, kind.length / 2];
    const c: V3 = [0, 0, 0];
    for (const l of mine) { c[0] += l.p[0] / mine.length; c[1] += l.p[1] / mine.length; c[2] = Math.max(c[2], l.p[2]); }
    return c;
  };
  const beamFrom = [headAt(1), headAt(-1)];
  const now = { head: 0, brake: 0, reverse: 0, indicator: 0, drl: 0, flash: 0 };
  let headT = 0, brakeT = 0, revT = 0, flashT = 0, glow: CarGlow | null = null;
  const levels: LampLevels = { head: 0, brake: 0, reverse: 0, indicator: 0 };
  const me = {};
  const release = () => {
    const scene = topOf(root), list = scene ? BEAMS.get(scene) : undefined;
    for (const b of list ?? []) if (b.user === me) { b.user = null; b.light.intensity = 0; }
  };
  const lights: VehicleRig["lights"] = {
    now,
    set(s: LightState, dt: number) {
      headT = stepLamp(headT, s.head > 0.5 ? 1 : s.head, dt, 0.15, 0.3);
      brakeT = stepLamp(brakeT, s.brake > 0.05 ? 1 : 0, dt);
      revT = stepLamp(revT, s.reverse > 0.5 ? 1 : 0, dt, 0.08, 0.15);
      const up = s.power === undefined ? 1 : lampLevel(s.power);
      now.head = lampLevel(headT) * (s.head > 0.5 ? 1 : Math.min(1, s.head * 2)) * up;
      // (a brake lamp is on or off, as the pedal's switch is: however hard it's pressed)
      now.brake = lampLevel(brakeT);
      now.reverse = lampLevel(revT);
      now.indicator = s.indicator ?? 0;
      now.drl = (s.drl ?? 0) * up;
      // (a flash is quick on and quick off: a main beam's own switch)
      flashT = stepLamp(flashT, s.flash ? 1 : 0, dt, 0.03, 0.05);
      now.flash = lampLevel(flashT);
      // the headlamps' faces: dipped, or the main beam over them
      const lit = now.head + now.flash * (1 + MAIN_BEAM - now.head);
      plates.light(now.head);
      const w = now.indicator + 1 + (now.drl < 0.5 ? 4 : 0);
      for (const a of lampAttrs) {
        a.array[0] = lit; a.array[1] = now.brake; a.array[2] = now.reverse; a.array[3] = w;
        a.needsUpdate = true;
      }
      // (a model's lamps lit, each by its number on the corners)
      if (packs.length) {
        const blink = blinkAt(ENV.time.value);
        const level = (k: LampKind): number => k === "head" ? lit * LAMP_POWER.head
          : k === "drl" ? Math.max(now.drl, now.head) * LAMP_POWER.drl
          : k === "tail" ? Math.max(now.head * LAMP_POWER.tail, now.brake * LAMP_POWER.brake)
          : k === "brake" ? now.brake * LAMP_POWER.brake * 1.2
          : k === "reverse" ? now.reverse * LAMP_POWER.reverse
          : (k === "indL" ? now.indicator > 0 : now.indicator < 0 || now.indicator > 1.5) ? blink * LAMP_POWER.indicator : 0;
        for (const { look, lamps: has } of packs) for (const k of has) look.lamps[PACKED_LAMPS.indexOf(k)] = level(k);
      }
      // (less daylight in the cabin at night; and where the ground is, for the dust on it)
      const env = envLevel(), ground = root.matrixWorld.elements[13]!;
      for (const { look } of packs) { look.daylight(env); look.wear.y = ground; }
      const dark = lampDark();
      // the halos round the lit lamps
      const byDay = now.flash > 0.01 || now.indicator !== 0;
      if ((dark > 0.04 || byDay) && lamps.length && !glow) {
        glow = new CarGlow(root, 48);
        // (light, not a thing: no shadow, nothing to hit, whatever is done to the rig's meshes)
        glow.mesh.raycast = () => {};
        glow.mesh.name = "lamp glow";
      }
      if (glow) glow.mesh.castShadow = glow.mesh.receiveShadow = false;
      if (glow) {
        levels.head = now.head; levels.brake = now.brake; levels.reverse = now.reverse; levels.indicator = now.indicator; levels.flash = now.flash;
        // (by day only a flash and a turn signal have a halo: the other lamps' are for the dark)
        if (dark <= 0.04) levels.brake = levels.reverse = 0;
        glow.begin();
        if (dark > 0.04 || byDay) glow.add(lamps, null, 0, levels, dark);
        glow.end();
      }
      // the beams on the road
      const scene = topOf(root);
      if (!scene || !root.visible || s.beams === false) { release(); return; }
      const list = beamsIn(scene), k = now.head * (0.1 + 0.9 * dark) + FLASHED * now.flash;
      if (k < 0.01) { release(); return; }
      // (flashed: the main beam, further up the road and several times brighter; by day too, so it's seen on the road and the car ahead)
      const far = 11 + 11 * now.flash;
      root.updateWorldMatrix(true, false);
      const mw = root.matrixWorld, one = list.length === 1;
      list.forEach((b, i) => {
        if (b.user && b.user !== me) return;
        b.user = me;
        const l = b.light;
        // (from just ahead of the lamp, dipped onto the road 11 m on, as a low beam is: the light
        // starts at the bumper and runs out ahead; the right one a touch to the right, the kerb's side)
        const from = one ? mid(beamFrom[0]!, beamFrom[1]!) : beamFrom[i]!;
        _v.set(from[0], from[1], from[2] + 0.2).applyMatrix4(mw);
        l.position.copy(_v);
        const toward = one ? 0 : from[0] > 0 ? 0.3 : -0.7;
        _w.set(from[0] + toward, 0, from[2] + far).applyMatrix4(mw);
        l.target.position.copy(_w);
        l.target.updateMatrixWorld();
        l.intensity = (one ? 200 : 115) * k;
        if (l.castShadow) l.shadow.needsUpdate = true;
      });
    },
  };

  let ownShadow = true, casts: THREE.Object3D[] = [];
  /** which of its shapes show (0: all of it; else LIGHTER's, less one), and what has them */
  let level = 0;
  const shapes: { m: THREE.Mesh; full: THREE.BufferGeometry }[] = [];

  return {
    root, wheels, tyres, rim: mm.known?.rim ?? rimOf(kind.name, mm.wheelMesh, order[0]!), door, steering, handle: mm.sand ? null : new THREE.Vector3(...mm.handleOut), saddle: mm.sand?.saddle, lever: LEVERS[kind.name] ? new THREE.Vector3(...LEVERS[kind.name]!) : null,
    seat: { hip: new THREE.Vector3(...mm.hip), feet: new THREE.Vector3(...mm.feet) },
    lights,
    get plate() { return plates.plate; },
    set plate(p: PlateNo) { plates.plate = p; },
    get wear() { return wear; },
    set wear(k: number) {
      wear = k;
      for (const { look } of packs) look.wear.x = k;
      for (const a of cars) { a.array[0] = k; a.needsUpdate = true; }
    },
    get ownShadow() { return ownShadow; },
    set ownShadow(on: boolean) {
      if (on === ownShadow) return;
      ownShadow = on;
      if (!on) { casts = []; root.traverse(o => { if (o.castShadow) casts.push(o); }); }
      for (const o of casts) o.castShadow = on;
    },
    within(on: boolean) {
      if (on === clear.on) return;
      clear.on = on;
      GLASS_WITHIN.value = on ? 1 : 0;
      root.traverse(o => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (!m || Array.isArray(m)) return;
        if (on && m.userData.role === "glass") {
          let c = clear.of.get(m);
          if (!c) {
            clear.of.set(m, c = m.clone());
            c.opacity = Math.min(m.opacity, 0.12);
            c.envMapIntensity = 0.25;
            c.userData = { was: m };
            ownMats.push(c);
          }
          (o as THREE.Mesh).material = c;
        } else if (!on && m.userData.was) (o as THREE.Mesh).material = m.userData.was as THREE.Material;
      });
    },
    detail(eye: THREE.Vector3) {
      const d = root.position.distanceTo(eye) - kind.length / 2;
      let k = level;
      while (k < LIGHTER.length && d > LIGHTER[k]!.from * 1.1) k++;
      while (k > 0 && d < LIGHTER[k - 1]!.from) k--;
      if (k === level) return;
      if (!shapes.length) root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !owned.includes(m.geometry)) shapes.push({ m, full: m.geometry }); });
      // (not worked out yet: all of it, and asked again)
      if (k > 0 && !shapes.some(s => lighterOf(s.full))) k = 0;
      level = k;
      for (const { m, full } of shapes) m.geometry = (k ? lighterOf(full)?.[k - 1] : null) ?? full;
    },
    known: mm.known ?? null,
    dispose() {
      release();
      plates.dispose();
      glow?.dispose();
      glow = null;
      for (const g of owned) g.dispose();
      for (const m of ownMats) m.dispose();
      root.removeFromParent();
      if (!gone) { gone = true; letNearGo(kind.name); }
    },
  };
}

/** the lamps' colours (a lamp material without a glow picture of its own) */
function mid(a: V3, b: V3): V3 {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(a[2], b[2])];
}

/** the scene an object's in (its top ancestor), or null if it's in none */
function topOf(o: THREE.Object3D): THREE.Object3D | null {
  let p = o.parent;
  if (!p) return null;
  while (p.parent) p = p.parent;
  return p;
}

/** A vehicle's four wheels in the order FL, FR, RL, RR. */
export function orderWheels(w: readonly WheelSpot[]): WheelSpot[] {
  const front = w.filter(x => x.front), back = w.filter(x => !x.front);
  const left = (l: WheelSpot[]) => l.reduce((a, b) => (b.x > a.x ? b : a));
  const right = (l: WheelSpot[]) => l.reduce((a, b) => (b.x < a.x ? b : a));
  return [left(front), right(front), left(back), right(back)];
}
