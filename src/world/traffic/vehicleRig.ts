import * as THREE from "three";
import { Kit } from "../kit/Kit";
import type { VehicleKind } from "./vehicles";
import { carLods, steered } from "./vehicles";
import { madeSize, wheelGeometry, WHEEL_DETAIL, type WheelSpot } from "./wheels";
import { buildBody, carPlan, type CarPlan } from "./carDesigns";
import { shapeOf, surfaceX, type Shape, type Zone } from "./carBody";
import { CarMesh, PART, type LampSpot, type Look, type V3 } from "./carMesh";
import { addCarInstances, carGlassMaterial, carMaterialDouble } from "./carMaterial";
import { CarGlow, lampDark, lampLevel, stepLamp, type LampLevels } from "./carGlow";
import { cyberMade, type CyberMade } from "./cybertruck";
import { isModelCar, modelCarMade, modelCarPaint } from "./modelCars";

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
}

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
  /** the driver's door (front left, +x side), or null (quads, buggies) */
  door: null | {
    pivot: THREE.Object3D;            // rotate about its local y to open; set via open()
    open(t: number): void;            // 0 shut … 1 fully open (about 65–70°)
    handleOutside: THREE.Vector3;     // model frame: where the hand grabs from outside
    handleInside: THREE.Vector3;      // model frame: the inside pull, for closing
    standAt: THREE.Vector3;           // model frame: where a person stands to open it (feet, outside, beside the door's front edge)
  };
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
    readonly now?: Readonly<{ head: number; brake: number; reverse: number; indicator: number; drl: number }>;
  };
  dispose(): void;
}

// ---- where the driver sits ------------------------------------------------------------------------

/**
 * A driving position, from real ones (SAE J1100 package numbers for cars of each kind): the hip
 * (H-point) about 0.25 m over the heel on a saloon, 0.35–0.4 m on an SUV or pickup, 1.3–1.45 m behind
 * the front axle; the wheel's centre 0.35–0.45 m ahead of the hip and 0.33–0.38 m above it, 370–
 * 390 mm across, its column 22–30° up from level (steeper in an old truck).
 */
interface Position {
  /** the driver's centre line (x), hip (y, z), floor (y), feet (y, z) */
  x: number; hip: [number, number]; floor: number; feet: [number, number];
  /** the wheel's centre (y, z), radius, the column's angle up from level (rad) */
  wheel: [number, number]; r: number; tilt: number;
  /** a rear bench this far behind the front hip, or none */
  rear?: number;
}

const POSITIONS: Record<string, Position> = {
  // (a big modern SUV: high seat, upright)
  "suv/modern": { x: 0.42, hip: [0.92, 0.12], floor: 0.52, feet: [0.54, 0.92], wheel: [1.28, 0.55], r: 0.19, tilt: 0.42, rear: 0.9 },
  // (an old square SUV)
  "suv/old": { x: 0.42, hip: [0.93, 0.04], floor: 0.54, feet: [0.56, 0.82], wheel: [1.28, 0.47], r: 0.2, tilt: 0.4, rear: 0.86 },
  "pickup/crew": { x: 0.42, hip: [0.9, 0.44], floor: 0.52, feet: [0.54, 1.22], wheel: [1.26, 0.87], r: 0.19, tilt: 0.42, rear: 0.82 },
  // (a single cab work truck: a low roof, so a lower, more upright seat and a flatter wheel)
  "pickup/work": { x: 0.38, hip: [0.74, 0.36], floor: 0.46, feet: [0.48, 1.06], wheel: [1.1, 0.78], r: 0.19, tilt: 0.5 },
  "saloon": { x: 0.37, hip: [0.52, 0.0], floor: 0.31, feet: [0.33, 0.86], wheel: [0.88, 0.44], r: 0.185, tilt: 0.4, rear: 0.9 },
};

function positionOf(plan: CarPlan): Position | null {
  const k = plan.key;
  if (k.startsWith("suv/modern")) return POSITIONS["suv/modern"]!;
  if (k.startsWith("suv/old")) return POSITIONS["suv/old"]!;
  if (k.startsWith("pickup/crew")) return POSITIONS["pickup/crew"]!;
  if (k.startsWith("pickup/work")) return POSITIONS["pickup/work"]!;
  if (k.startsWith("sedan") || k.startsWith("taxi")) return POSITIONS["saloon"]!;
  return null;
}

/** the kinds with no doors, made the old way: where the wheel (or bars) and the seat are */
const OPEN: Record<string, { wheel: V3; r: number; tilt: number; hip: V3; feet: V3; bars?: boolean }> = {
  quad: { wheel: [0, 1.02, 0.36], r: 0.36, tilt: 1.35, hip: [0, 0.92, -0.3], feet: [0, 0.42, 0.12], bars: true },
  buggy: { wheel: [0.28, 1.12, 0.12], r: 0.17, tilt: 0.6, hip: [0.28, 0.66, -0.42], feet: [0.28, 0.42, 0.55] },
};

// ---- the parts, made once for each shape ----------------------------------------------------------

interface Made {
  /** the body with its cabin (glass in group 1), the door (in its hinge's frame, glass in group 1), the steering wheel (in its own frame) */
  body: THREE.BufferGeometry;
  door: THREE.BufferGeometry | null;
  steer: THREE.BufferGeometry;
  lamps: LampSpot[];
  hinge: V3;
  handleOut: V3;
  handleIn: V3;
  standAt: V3;
  wheel: { at: V3; r: number; tilt: number; bars: boolean };
  hip: V3; feet: V3;
  /** the door opens this far, rad */
  swing: number;
  /** a vehicle made from a model (cybertruck.ts): its own wheel (in its own frame, drawn with the car material), its rim's half width round from 9 o'clock (not round), its steering's turn at full lock */
  wheelMesh?: THREE.BufferGeometry;
  rimRadius?: (angle: number) => number;
  lock?: number;
}

const made = new Map<string, Made>();

const DOOR_ZONES = new Set<Zone>(["side", "shoulder", "trim", "glass"]);

/** The cabin's trim: dark for dark paint, a warm beige for light (both common in the Gulf). */
function trimFor(paint: string): { base: string; seat: string; dash: string; head: string; carpet: string } {
  const c = new THREE.Color(paint), dark = c.r + c.g + c.b < 0.9;
  return dark
    ? { base: "#2a2a2c", seat: "#1e1e20", dash: "#1b1c1e", head: "#3a3a3c", carpet: "#151516" }
    : { base: "#8f8371", seat: "#a8987e", dash: "#2b2a29", head: "#c9c0b0", carpet: "#3a342d" };
}

function makeParts(plan: CarPlan, p: Position): Made {
  const s = shapeOf(plan.body), d = plan.door!;
  const door = new CarMesh();
  const inDoor = (z: number, y: number) => z < d.z0 && z > d.z1 && y > d.y0;
  const m = buildBody(plan, 0, {
    into: (zone, z, y, side) => (side > 0 && DOOR_ZONES.has(zone) && inDoor(z, y) ? door : null),
    // (the door's mirror and handle go with it)
    bits: c => {
      if (c[0] < 0.3 || !inDoor(c[2], c[1]) || c[1] > s.belt(c[2]) + 0.35) return null;
      return c[0] > surfaceX(s, Math.min(c[1], s.belt(c[2]) - 0.01), c[2]) - 0.05 ? door : null;
    },
  });
  const t = trimFor(plan.paint);
  const look = (color: string, gloss = 0): Look => ({ color, part: PART.INTERIOR, gloss });
  const beltAt = (z: number) => s.belt(z);
  const inner = (y: number, z: number, by = 0.06) => Math.max(0.2, surfaceX(s, y, z) - by);

  // the door's inside: its card (following the skin, a door's depth in), the edges round it, an armrest and the pull
  const yTop = (z: number) => beltAt(z) - 0.012;
  const z0 = d.z0 - 0.02, z1 = d.z1 + 0.012, y0 = d.y0 + 0.012;
  const DEPTH = 0.085;
  {
    const zs = steps(z0, z1, 7), ys = (z: number) => steps(y0, yTop(z), 6);
    const P: V3[][] = zs.map(z => ys(z).map((y): V3 => [inner(y, z, DEPTH), y, z]));
    door.grid(P, (_i, j) => (j === 4 ? look(t.seat) : look(t.base)), {});
    // (the back edge, the bottom and the front edge: from the skin in to the card)
    const edge = (pts: [number, number][], lk: Look) => {
      const Q: V3[][] = pts.map(([y, z]) => [[surfaceX(s, y, z) - 0.004, y, z], [inner(y, z, DEPTH), y, z]]);
      door.grid(Q, () => lk, {});
    };
    edge(ys(z1).map(y => [y, z1] as [number, number]), look(t.base));
    edge(zs.map(z => [y0, z] as [number, number]).reverse(), look(t.base));
    edge(ys(z0).map(y => [y, z0] as [number, number]).reverse(), look(t.base));
    // (the window sill along the top)
    door.grid(zs.map(z => [[surfaceX(s, yTop(z), z) - 0.004, yTop(z), z], [inner(yTop(z), z, DEPTH), yTop(z), z]] as V3[]), () => look(t.dash), { flip: true });
    // the armrest, the pull cup in it, the window switches, the opening lever, a speaker low down
    const yArm = p.hip[0] + 0.2, zArm = (z0 + z1) / 2 - 0.05;
    const xArm = inner(yArm, zArm, DEPTH);
    door.rbox([xArm - 0.04, yArm, zArm], [0.045, 0.03, (z0 - z1) * 0.3], 0.02, look(t.seat), { k: 2 });
    door.rbox([xArm - 0.02, yArm + 0.055, zArm + (z0 - z1) * 0.22], [0.025, 0.012, 0.06], 0.008, look("#18191b", 0.4), { k: 1 });
    const yLever = yArm + 0.13, zLever = z0 - 0.24;
    door.rbox([inner(yLever, zLever, DEPTH) - 0.012, yLever, zLever], [0.012, 0.018, 0.05], 0.009, { color: "#9ea3a8", part: PART.CHROME, gloss: 0.8 }, { k: 1 });
    const ySpk = y0 + 0.16, zSpk = z0 - 0.22;
    door.lathe([inner(ySpk, zSpk, DEPTH) - 0.004, ySpk, zSpk], [-1, 0, 0], [[0.0, 0.008], [0.075, 0.006], [0.085, 0.0]], 12, look("#111214"), true);
  }
  // the hinge: at the door's front edge, just inside the skin
  const hx = surfaceX(s, beltAt(d.z0) - 0.15, d.z0 - 0.02) - 0.01;
  const hinge: V3 = [hx, 0, d.z0];
  const handle = d.handle ?? [d.z1 + 0.16, beltAt(d.z1) - 0.1];
  const handleOut: V3 = [surfaceX(s, handle[1], handle[0]) + 0.025, handle[1], handle[0]];
  const yLever = p.hip[0] + 0.33;
  const handleIn: V3 = [inner(yLever, z0 - 0.24, DEPTH) - 0.03, yLever, z0 - 0.24];
  const standAt: V3 = [surfaceX(s, beltAt(d.z0) - 0.2, d.z0) + 0.55, 0, d.z0 - 0.1];
  door.shift(0, [-hinge[0], 0, -hinge[2]]);
  door.lamps.length = 0;

  // the cabin
  const x = p.x, [hipY, hipZ] = p.hip, ws = plan.body.windshield;
  const cowl = ws[1], roofFront = ws[0];
  const wheelAt: V3 = [x, p.wheel[0], p.wheel[1]];
  const rearEnd = cabinRear(plan, p);
  cabin(m, s, plan, p, t, { cowl, roofFront, rearEnd, wheelAt, doorZ: [d.z0, d.z1] });

  // the steering wheel (its own frame: the rim in x-y, +z the column towards the driver)
  const sw = new CarMesh();
  steeringWheel(sw, p.r);

  return {
    body: m.geometry(true), door: door.geometry(true), steer: sw.geometry(), lamps: m.lamps,
    hinge, handleOut, handleIn, standAt,
    wheel: { at: wheelAt, r: p.r, tilt: p.tilt, bars: false },
    hip: [x, hipY, hipZ], feet: [x, p.feet[0], p.feet[1]],
    swing: THREE.MathUtils.degToRad(plan.key.startsWith("pickup/work") ? 65 : 68),
  };
}

/** How far back the cabin goes: to the back of the last seats (or the cab's back wall). */
function cabinRear(plan: CarPlan, p: Position): number {
  const b = plan.body;
  if (plan.bed || b.cabBack) return b.zr + 0.06;
  const rg = b.rearGlass;
  return Math.max(b.zr + 0.25, Math.min(rg ? rg[1] + 0.1 : b.zr + 0.3, p.hip[1] - (p.rear ?? 0) - 0.4));
}

/** `n` + 1 evenly spaced values from a to b */
function steps(a: number, b: number, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) out.push(a + ((b - a) * i) / n);
  return out;
}

/** The inside: carpets, the firewall, the dashboard and its binnacle and screen, the console, the seats, the door cards on the other side, the headliner, visors, mirror, the column and pedals. */
function cabin(m: CarMesh, s: Shape, plan: CarPlan, p: Position, t: ReturnType<typeof trimFor>, o: { cowl: number; roofFront: number; rearEnd: number; wheelAt: V3; doorZ: [number, number] }): void {
  const look = (color: string, gloss = 0, glow = 0): Look => ({ color, part: PART.INTERIOR, gloss, glow });
  const floor = p.floor, [hipY, hipZ] = p.hip, sx = p.x;
  const inner = (y: number, z: number, by = 0.07) => Math.max(0.2, surfaceX(s, y, z) - by);
  const toe = p.feet[1] + 0.2;
  const dashRear = o.wheelAt[2] + 0.13;
  const dashTop = Math.min(s.belt(dashRear) + 0.09, s.top(dashRear) - 0.12);

  // the floor (carpet), from the toe board back
  {
    const zs = steps(toe, o.rearEnd, 6);
    const P: V3[][] = zs.map(z => { const w = inner(floor + 0.08, z, 0.08); return [[-w, floor, z], [0, floor + 0.01, z], [w, floor, z]]; });
    m.grid(P, () => look(t.carpet), { flip: true });
    // (the toe board, rising to the dash)
    const w = inner(floor + 0.2, toe, 0.1);
    m.quad([-w, floor, toe], [w, floor, toe], [w, dashTop - 0.3, Math.min(o.cowl - 0.08, toe + 0.3)], [-w, dashTop - 0.3, Math.min(o.cowl - 0.08, toe + 0.3)]);
    m.look(look(t.carpet));
  }
  // the dashboard: a profile (side view) carried across the cabin, under the windscreen
  {
    const front = Math.min(o.cowl - 0.04, dashRear + 0.55);
    const yFront = Math.min(dashTop - 0.02, s.top(front) - 0.03);
    const prof: [number, number][] = [
      [yFront, front], [dashTop, dashRear + 0.18], [dashTop - 0.01, dashRear + 0.05], [dashTop - 0.05, dashRear],
      [dashTop - 0.22, dashRear + 0.03], [dashTop - 0.3, dashRear + 0.12], [floor + 0.28, dashRear + 0.3], [floor + 0.2, front],
    ];
    const w = inner(dashTop - 0.1, dashRear + 0.1, 0.05);
    extrudeX(m, prof, -w, w, look(t.dash, 0.1));
    // (a soft-touch band in the trim colour along the dash's face)
    extrudeX(m, [[dashTop - 0.07, dashRear - 0.004], [dashTop - 0.14, dashRear + 0.005]], -w + 0.02, w - 0.02, look(t.base, 0.2), true);
    // the binnacle over the dials, in front of the driver
    m.rbox([sx, dashTop + 0.035, dashRear + 0.12], [0.17, 0.045, 0.1], 0.04, look(t.dash, 0.1), { k: 2 });
    m.panel([sx, dashTop - 0.0, dashRear + 0.035], [-1, 0, 0], [0, 0.94, 0.34], 0.15, 0.05, 0.03, look("#07080a", 0.9, 0.25), 2);
    // the screen in the middle, the vents
    m.rbox([0, dashTop + 0.06, dashRear + 0.1], [0.14, 0.075, 0.012], 0.01, look("#0a0b0d", 0.95, 0.2), { k: 1, pitch: -0.25 });
    for (const vx of [-w + 0.12, -0.1, 0.1, w - 0.12]) m.panel([vx, dashTop - 0.1, dashRear - 0.006], [-1, 0, 0], [0, 1, 0], 0.06, 0.025, 0.012, look("#0c0d0f"), 2);
  }
  // the centre console between the seats, the gear lever on it
  {
    const zf = dashRear + 0.15, zb = hipZ - 0.3, mid = (zf + zb) / 2;
    m.rbox([0, floor + (hipY - floor) * 0.5, mid], [0.12, (hipY - floor) * 0.5 + 0.04, (zf - zb) / 2], 0.05, look(t.dash, 0.15), { k: 2 });
    m.rbox([0, hipY + 0.13, zb + 0.18], [0.1, 0.035, 0.18], 0.03, look(t.seat), { k: 2 });
    m.tube([[0, hipY + 0.08, hipZ + 0.42], [0, hipY + 0.2, hipZ + 0.44]], 0.012, look("#1a1b1d", 0.5), 6);
    m.rbox([0, hipY + 0.22, hipZ + 0.445], [0.025, 0.03, 0.03], 0.02, look("#1a1b1d", 0.5), { k: 1 });
  }
  // the seats: front pair, and a bench behind
  const seat = (cx: number, cz: number, y: number, half: number, back = true) => {
    m.rbox([cx, y - 0.05, cz + 0.2], [half, 0.065, 0.25], 0.05, look(t.seat, 0.15), { k: 2, pitch: -0.08 });
    m.rbox([cx, y - 0.16, cz + 0.2], [half - 0.03, 0.06, 0.22], 0.02, look(t.carpet), { k: 1 });
    if (!back) return;
    m.rbox([cx, y + 0.3, cz - 0.1], [half, 0.33, 0.07], 0.06, look(t.seat, 0.15), { k: 2, pitch: -0.3 });
    // (the headrest)
    m.rbox([cx, y + 0.72, cz - 0.24], [Math.min(half, 0.14), 0.09, 0.05], 0.045, look(t.seat, 0.15), { k: 2, pitch: -0.2 });
  };
  seat(sx, hipZ, hipY, 0.25);
  seat(-sx, hipZ, hipY, 0.25);
  if (p.rear) {
    const rz = hipZ - p.rear, w = Math.min(0.62, inner(hipY, rz, 0.12));
    seat(0, rz, hipY + 0.03, w);
  }
  // the door cards on the other side, and behind the driver's door on this one (the inside of the skin)
  const card = (side: 1 | -1, za: number, zb: number) => {
    if (za - zb < 0.05) return;
    const zs = steps(za, zb, 8);
    const P: V3[][] = zs.map(z => steps(floor + 0.03, s.belt(z) - 0.015, 4).map((y): V3 => [side * inner(y, z, 0.075), y, z]));
    m.grid(P, (_i, j) => (j === 3 ? look(t.seat) : look(t.base)), { flip: side < 0 });
    m.grid(zs.map(z => { const y = s.belt(z) - 0.015; return [[side * (surfaceX(s, y, z) - 0.004), y, z], [side * inner(y, z, 0.075), y, z]] as V3[]; }), () => look(t.dash), { flip: side > 0 });
  };
  card(-1, o.cowl - 0.05, o.rearEnd);
  card(1, o.doorZ[1] - 0.01, o.rearEnd);
  card(1, o.cowl - 0.05, o.doorZ[0] + 0.005);
  // the back wall of a cab (pickups), or the parcel shelf / boot wall behind the rear seat
  {
    const z = o.rearEnd, yTop = Math.min(s.belt(z) + 0.02, s.top(z) - 0.06), w = inner(floor + 0.2, z, 0.06);
    m.quad([-w, floor, z], [-w, yTop, z], [w, yTop, z], [w, floor, z]);
    m.look(look(t.base));
  }
  // the headliner, under the roof from the windscreen's top back
  {
    const rg = plan.body.rearGlass, back = plan.bed || plan.body.cabBack ? plan.body.zr + 0.03 : rg ? rg[0] : plan.body.zr + 0.2;
    const zs = steps(o.roofFront - 0.02, back, 8);
    const P: V3[][] = zs.map(z => {
      const y = s.top(z) - 0.035, w = Math.max(0.2, s.roofHalf(z) - 0.03);
      return [-1, -0.5, 0, 0.5, 1].map((f): V3 => [f * w, y - 0.012 * (1 - Math.abs(f)) - 0.02 * f * f, z]);
    });
    m.grid(P, () => look(t.head), {});
    // (sun visors, and the mirror)
    const vz = o.roofFront - 0.08, vy = s.top(vz) - 0.06;
    for (const vx of [sx, -sx]) m.rbox([vx, vy, vz], [0.17, 0.012, 0.075], 0.01, look(t.head), { k: 1, pitch: 0.2 });
    m.rbox([0, vy - 0.04, vz + 0.03], [0.12, 0.035, 0.012], 0.01, look("#1a1b1d", 0.3), { k: 1, pitch: 0.15 });
    m.panel([0, vy - 0.04, vz + 0.017], [-1, 0, 0], [0, 1, 0], 0.11, 0.028, 0.008, { color: "#9fb0bd", part: PART.CHROME, gloss: 0.98 }, 1);
  }
  // the steering column (from the wheel's hub down into the dash), and the pedals
  {
    const [cx, cy, cz] = o.wheelAt, tilt = p.tilt;
    const ax: V3 = [0, Math.sin(tilt), -Math.cos(tilt)];
    const at = (k: number): V3 => [cx - ax[0] * k, cy - ax[1] * k, cz - ax[2] * k];
    m.tube([at(0.06), at(0.32)], 0.032, look("#141517", 0.2), 8);
    m.rbox(at(0.1), [0.05, 0.045, 0.06], 0.03, look("#141517", 0.2), { k: 1, pitch: -tilt });
    for (const [px, w] of [[sx - 0.07, 0.035], [sx + 0.07, 0.05]] as const) m.rbox([px, p.feet[0] + 0.1, p.feet[1] + 0.12], [w, 0.04, 0.01], 0.008, look("#232427", 0.3), { k: 1, pitch: -0.5 });
  }
}

/** A side-view profile ([y, z] points, a closed loop) carried across from x0 to x1, its ends capped (unless `open`). */
function extrudeX(m: CarMesh, prof: [number, number][], x0: number, x1: number, l: Look, open = false): void {
  const P: V3[][] = prof.map(([y, z]) => [[x0, y, z], [x1, y, z]]);
  if (!open) P.push(P[0]!);
  m.grid(P, () => l, {});
  if (open) return;
  m.cap(prof.map(([y, z]): V3 => [x0, y, z]), [-1, 0, 0], l);
  m.cap(prof.map(([y, z]): V3 => [x1, y, z]), [1, 0, 0], l);
}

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

function handlebar(m: CarMesh, r: number): void {
  m.tube([[-r, 0.03, 0], [-r * 0.5, 0.0, 0.02], [r * 0.5, 0.0, 0.02], [r, 0.03, 0]], 0.014, { color: "#222326", part: PART.CHROME, gloss: 0.5 }, 8);
  for (const sx of [1, -1]) m.rbox([sx * (r - 0.06), 0.03, 0], [0.065, 0.02, 0.02], 0.018, { color: "#121314", part: PART.INTERIOR }, { k: 2, roll: 0 });
  m.rbox([0, -0.02, 0.0], [0.07, 0.03, 0.05], 0.02, { color: "#1a1b1d", part: PART.INTERIOR }, { k: 1 });
}

function partsFor(kind: VehicleKind, variant: number): { made: Made; plan: CarPlan | null; legacy: THREE.BufferGeometry | null; wheels: WheelSpot[]; paint?: string | null } {
  if (kind.name === "cybertruck" || isModelCar(kind.name)) {
    // (made from its model, once that has loaded: until then there's no rig, and Drive.ts draws the plain one)
    const c: CyberMade | null = kind.name === "cybertruck" ? cyberMade() : modelCarMade(kind.name as Parameters<typeof modelCarMade>[0]);
    if (!c) throw new Error(`the ${kind.name}'s model isn't loaded yet`);
    const mm: Made = {
      body: c.body, door: c.door, steer: c.steer, lamps: c.lamps,
      hinge: c.hinge, handleOut: c.handleOut, handleIn: c.handleIn, standAt: c.standAt,
      wheel: { at: c.wheelAt, r: c.r, tilt: c.tilt, bars: false }, hip: c.hip, feet: c.feet, swing: c.swing,
      wheelMesh: c.wheel, rimRadius: c.rimRadius, lock: c.lock,
    };
    const paint = isModelCar(kind.name) ? modelCarPaint(kind.name, variant) : null;
    return { made: mm, plan: null, legacy: null, wheels: c.spots, paint };
  }
  const plan = carPlan(kind.name, variant), pos = plan && plan.door ? positionOf(plan) : null;
  if (plan && pos) {
    const key = plan.key;
    let mm = made.get(key);
    if (!mm) made.set(key, mm = makeParts(plan, pos));
    return { made: mm, plan, legacy: null, wheels: steered(plan.wheels) };
  }
  const open = OPEN[kind.name];
  if (!open) throw new Error(`${kind.name} has no driving position`);
  const lods = carLods(kind, variant, true);
  const key = `open/${kind.name}`;
  let mm = made.get(key);
  if (!mm) {
    const sw = new CarMesh();
    if (open.bars) handlebar(sw, open.r); else steeringWheel(sw, open.r);
    mm = {
      body: new THREE.BufferGeometry(), door: null, steer: sw.geometry(), lamps: [],
      hinge: [0, 0, 0], handleOut: [0, 0, 0], handleIn: [0, 0, 0], standAt: [0, 0, 0],
      wheel: { at: open.wheel, r: open.r, tilt: open.tilt, bars: !!open.bars }, hip: open.hip, feet: open.feet, swing: 0,
    };
    made.set(key, mm);
  }
  return { made: { ...mm, lamps: lods.lamps }, plan: null, legacy: lods.geometries[0]!, wheels: lods.wheels };
}

// ---- the spot lights from the headlamps ----------------------------------------------------------

interface Beam { light: THREE.SpotLight; user: object | null }
const BEAMS = new WeakMap<THREE.Object3D, Beam[]>();

/** a phone (main.ts lowers the wheels' detail there): two beams still, but no shadows */
const onPhone = () => WHEEL_DETAIL.nearMax < 10;

function beamsIn(scene: THREE.Object3D): Beam[] {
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
    }
    scene.add(l, l.target);
    b.push({ light: l, user: null });
  }
  BEAMS.set(scene, b);
  return b;
}

const _v = new THREE.Vector3(), _w = new THREE.Vector3();

// ---- the rig ---------------------------------------------------------------------------------------

/** A driveable vehicle as a rig (see the top of this file). */
export function buildRig(kind: VehicleKind, variant: number): VehicleRig {
  const { made: mm, plan, legacy, wheels: spots, paint: own } = partsFor(kind, variant);
  const root = new THREE.Group();
  root.name = `rig ${kind.name} ${variant}`;
  const owned: THREE.BufferGeometry[] = [];
  const lampAttrs: THREE.InstancedBufferAttribute[] = [];
  const paint = plan ? new THREE.Color(plan.paint) : own ? new THREE.Color(own) : null;

  /** a part drawn with the car material (one instance: its lamps and paint) */
  const part = (src: THREE.BufferGeometry, name: string, glass: boolean): THREE.InstancedMesh => {
    const g = src.clone();
    owned.push(g);
    const { lamp, paint: pa } = addCarInstances(g, 1);
    if (paint) { pa.array[0] = paint.r; pa.array[1] = paint.g; pa.array[2] = paint.b; pa.array[3] = 0; }
    lampAttrs.push(lamp);
    const mesh = new THREE.InstancedMesh(g, glass ? [carMaterialDouble(), carGlassMaterial()] : carMaterialDouble(), 1);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };

  const body = part(legacy ?? mm.body, "body", !legacy);
  root.add(body);

  // the wheels, FL FR RL RR
  const order = orderWheels(spots);
  const material = Kit.material();
  const wheels = order.map((w, i) => {
    const pivot = new THREE.Object3D();
    pivot.name = ["FL", "FR", "RL", "RR"][i]!;
    pivot.rotation.order = "YXZ";
    pivot.position.set(w.x, w.radius, w.z);
    const g = mm.wheelMesh ? null : wheelGeometry(w.style, "near");
    if (mm.wheelMesh) {
      // (the model's own wheel, its outside towards +x: turned round for the right side)
      const m = part(mm.wheelMesh, "wheel", false);
      if (w.side < 0) m.rotation.y = Math.PI;
      pivot.add(m);
    } else if (g) {
      const m = new THREE.Mesh(g, material), size = madeSize(w.style);
      m.scale.set(w.width / size.w, w.radius / size.r, w.radius / size.r);
      if (w.side < 0) m.rotation.y = Math.PI;
      m.castShadow = true;
      pivot.add(m);
    }
    root.add(pivot);
    return pivot;
  });
  // (a lorry's other wheels, its inner duals and its second rear axle: there, but not posed)
  for (const w of spots) {
    if (order.includes(w) || mm.wheelMesh) continue;
    const g = wheelGeometry(w.style, "near");
    if (!g) continue;
    const m = new THREE.Mesh(g, material), size = madeSize(w.style);
    m.position.set(w.x, w.radius, w.z);
    m.scale.set(w.width / size.w, w.radius / size.r, w.radius / size.r);
    if (w.side < 0) m.rotation.y = Math.PI;
    m.castShadow = true;
    root.add(m);
  }

  // the driver's door, on its hinge at its front edge (opening outwards: the back edge swings to +x)
  let door: VehicleRig["door"] = null;
  if (mm.door) {
    const pivot = new THREE.Group();
    pivot.name = "door";
    pivot.position.set(...mm.hinge);
    pivot.add(part(mm.door, "door panel", true));
    root.add(pivot);
    const swing = mm.swing;
    door = {
      pivot,
      open(t: number) { pivot.rotation.y = -THREE.MathUtils.clamp(t, 0, 1) * swing; },
      handleOutside: new THREE.Vector3(...mm.handleOut),
      handleInside: new THREE.Vector3(...mm.handleIn),
      standAt: new THREE.Vector3(...mm.standAt),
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
    lockAngle: mm.lock ?? (mm.wheel.bars ? 0.6 : 1.25 * Math.PI * 2),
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
  const lamps = mm.lamps;
  const heads = lamps.filter(l => l.part === PART.HEAD);
  const headAt = (side: number): V3 => {
    const mine = heads.filter(l => Math.sign(l.p[0]) === side);
    if (!mine.length) return [side * kind.width * 0.33, 0.8, kind.length / 2];
    const c: V3 = [0, 0, 0];
    for (const l of mine) { c[0] += l.p[0] / mine.length; c[1] += l.p[1] / mine.length; c[2] = Math.max(c[2], l.p[2]); }
    return c;
  };
  const beamFrom = [headAt(1), headAt(-1)];
  const now = { head: 0, brake: 0, reverse: 0, indicator: 0, drl: 0 };
  let headT = 0, brakeT = 0, revT = 0, glow: CarGlow | null = null;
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
      now.head = lampLevel(headT) * (s.head > 0.5 ? 1 : Math.min(1, s.head * 2));
      // (a brake lamp is on or off, as the pedal's switch is: however hard it's pressed)
      now.brake = lampLevel(brakeT);
      now.reverse = lampLevel(revT);
      now.indicator = s.indicator ?? 0;
      now.drl = s.drl ?? 0;
      const w = now.indicator + 1 + (now.drl < 0.5 ? 4 : 0);
      for (const a of lampAttrs) {
        a.array[0] = now.head; a.array[1] = now.brake; a.array[2] = now.reverse; a.array[3] = w;
        a.needsUpdate = true;
      }
      const dark = lampDark();
      // the halos round the lit lamps
      if (dark > 0.04 && lamps.length && !glow) {
        glow = new CarGlow(root, 48);
        // (light, not a thing: no shadow, nothing to hit, whatever is done to the rig's meshes)
        glow.mesh.raycast = () => {};
        glow.mesh.name = "lamp glow";
      }
      if (glow) glow.mesh.castShadow = glow.mesh.receiveShadow = false;
      if (glow) {
        levels.head = now.head; levels.brake = now.brake; levels.reverse = now.reverse; levels.indicator = now.indicator;
        glow.begin();
        if (dark > 0.04) glow.add(lamps, null, 0, levels, dark);
        glow.end();
      }
      // the beams on the road
      const scene = topOf(root);
      if (!scene || !root.visible || s.beams === false) { release(); return; }
      const list = beamsIn(scene), k = now.head * (0.1 + 0.9 * dark);
      if (k < 0.01) { release(); return; }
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
        _w.set(from[0] + toward, 0, from[2] + 11).applyMatrix4(mw);
        l.target.position.copy(_w);
        l.target.updateMatrixWorld();
        l.intensity = (one ? 200 : 115) * k;
        if (l.castShadow) l.shadow.needsUpdate = true;
      });
    },
  };

  return {
    root, wheels, door, steering,
    seat: { hip: new THREE.Vector3(...mm.hip), feet: new THREE.Vector3(...mm.feet) },
    lights,
    dispose() {
      release();
      glow?.dispose();
      glow = null;
      for (const g of owned) g.dispose();
      root.removeFromParent();
    },
  };
}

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
