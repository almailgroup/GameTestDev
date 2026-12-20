import * as THREE from "three";
import { Kit, rng, type Shape } from "../kit/Kit";
import { RIM_FACE, type WheelSpot, type WheelStyle } from "./wheels";
import { buildBody, carPlan, type CarPlan } from "./carDesigns";
import { PART, type LampSpot } from "./carMesh";
import type { Lod } from "./carBody";

/**
 * Kuwait's vehicle pool: what the traffic and the car parks are made of. Low-poly, flat colours,
 * built with the Kit. No badges: the shapes are the Gulf's own all the same (the white full-size
 * 4×4 wagon and pickup that own the roads, the saloon taxi, the three bus companies' liveries, the
 * delivery scooter with its box, the water tanker, and the desert's quads and buggies).
 *
 * Every vehicle is centred on the origin with its wheels on y = 0 and its **front towards +z**.
 * Headlights and tail lights come on at night.
 *
 * Wheels: baked into the shape (a car park's still vehicles, `parked`), or left out and listed
 * (`vehicleParts`), to be drawn apart and turned (wheels.ts): the traffic's and the driven ones.
 */
export interface VehicleKind {
  name: string;
  /** the box it fills, m (the biggest of its variants) */
  length: number;
  width: number;
  height: number;
  /** how many looks it has: the first is the commonest (see `pickVariant`) */
  variants: number;
  /** how common it is in traffic, relative to the others */
  share: number;
  build(k: Kit, variant: number): void;
  where: "city" | "desert" | "both";
  /** how fast it's driven: 0 … 1 of the road's speed */
  speed: number;
}

type V = [number, number, number];
/** a corner of a side outline: z, y, half the width there, and whether the face from it to the next corner is left out */
type Prof = [number, number, number, number?];

const GLASS = "#1a2227", TYRE = "#151619", HUB = "#b4b8bd", TRIM = "#2b2d31";
const HEAD = "#fff2cf", TAIL = "#d31b1b";
const WHITE = "#f0eee8";
const glass: Shape = { gloss: 0.9 }, headlight: Shape = { night: 1 }, taillight: Shape = { night: 0.8 };
/** roughly the middle of any vehicle: faces are turned to face away from it */
const MID: V = [0, 0.9, 0];

/** A four-cornered face, turned whichever way faces away from `mid`. */
function face(k: Kit, a: V, b: V, c: V, d: V, color: string, o?: Shape, mid: V = MID): void {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const out = nx * ((a[0] + c[0]) / 2 - mid[0]) + ny * ((a[1] + c[1]) / 2 - mid[1]) + nz * ((a[2] + c[2]) / 2 - mid[2]);
  if (out >= 0) k.quad(a, b, c, d, color, o); else k.quad(a, d, c, b, color, o);
}

/** A triangle, turned to face away from `mid`. */
function tri(k: Kit, a: V, b: V, c: V, color: string, o: Shape | undefined, mid: V): void {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const out = nx * ((a[0] + b[0] + c[0]) / 3 - mid[0]) + ny * ((a[1] + b[1] + c[1]) / 3 - mid[1]) + nz * ((a[2] + b[2] + c[2]) / 3 - mid[2]);
  if (out >= 0) k.tri(a, b, c, color, o); else k.tri(a, c, b, color, o);
}

/**
 * A body panel shape: a side outline (corners going round, bulging outwards everywhere) pushed
 * across the vehicle, as wide at each corner as that corner says.
 */
function hull(k: Kit, prof: Prof[], color: string, o?: Shape): void {
  const n = prof.length;
  let cz = 0, cy = 0;
  for (const p of prof) { cz += p[0] / n; cy += p[1] / n; }
  const mid: V = [0, cy, cz];
  for (let i = 0; i < n; i++) {
    const a = prof[i]!, b = prof[(i + 1) % n]!;
    if (a[3]) continue;
    face(k, [a[2], a[1], a[0]], [b[2], b[1], b[0]], [-b[2], b[1], b[0]], [-a[2], a[1], a[0]], color, o, mid);
  }
  for (const s of [1, -1]) {
    const p = (i: number): V => [s * prof[i]![2], prof[i]![1], prof[i]![0]];
    for (let i = 1; i < n - 1; i++) tri(k, p(0), p(i), p(i + 1), color, o, mid);
  }
}

/** An eight-sided disc across the vehicle (a wheel's face) at x, facing `sx` (1: +x, −1: −x). */
function disc(k: Kit, x: number, y: number, z: number, r: number, sx: number, color: string, o?: Shape): void {
  const p = (i: number): V => [x, y + Math.sin(i * Math.PI / 4) * r, z + Math.cos(i * Math.PI / 4) * r];
  const mid: V = [x - sx, y, z];
  face(k, p(0), p(1), p(2), p(3), color, o, mid);
  face(k, p(0), p(3), p(4), p(7), color, o, mid);
  face(k, p(4), p(5), p(6), p(7), color, o, mid);
}

/** while set, wheels aren't drawn into the shape but listed here (to be drawn apart, turning) */
let collect: WheelSpot[] | null = null;

/** How an axle's wheels are: their width, their kind, a shade for the rims, and the body's side (half its width) and sill over them, for the dark of the wheel arch. */
interface AxleLook { w?: number; style?: WheelStyle; shade?: number; body?: number; sill?: number }

/** The dark of a wheel arch on the body's flank (`X` the flank), round a wheel at (z, r), above the sill. */
function arch(k: Kit, X: number, z: number, r: number, sill: number): void {
  // (filled right in: the dark of the wheel well shows between the spokes, not the paint of the side behind)
  const r0 = 0, r1 = r * 1.13, n = 8;
  const lo = Math.asin(Math.max(-1, Math.min(1, (sill - r) / r1)));
  for (const s of [1, -1]) {
    const x = s * (X + 0.003);
    const p = (rad: number, a: number): V => [x, r + Math.sin(a) * rad, z + Math.cos(a) * rad];
    for (let i = 0; i < n; i++) {
      const a0 = lo + ((Math.PI - 2 * lo) * i) / n, a1 = lo + ((Math.PI - 2 * lo) * (i + 1)) / n;
      face(k, p(r0, a0), p(r0, a1), p(r1, a1), p(r1, a0), "#0c0d0f", undefined, [x - s, r, z]);
    }
    // (and on round under it, inside the tyre: below the sill there's no side, and the spokes would show what's past it)
    for (let i = 0; i < 4; i++) {
      const a0 = Math.PI - lo + ((Math.PI + 2 * lo) * i) / 4, a1 = Math.PI - lo + ((Math.PI + 2 * lo) * (i + 1)) / 4;
      tri(k, p(0, 0), p(r * 0.9, a0), p(r * 0.9, a1), "#0c0d0f", undefined, [x - s, r, z]);
    }
  }
}

/** A baked wheel's outside face at x (facing `sx`): the tyre's side, and a rim with its spokes painted on (a still car park's: cheap). */
function wheelFace(k: Kit, x: number, y: number, z: number, r: number, sx: number, hub: string, n = 6): void {
  disc(k, x, y, z, r * 0.98, sx, "#202124");
  const rim = r * 0.6, mid: V = [x - sx, y, z];
  const p = (rad: number, a: number, dx = 0): V => [x + dx * sx, y + Math.sin(a) * rad, z + Math.cos(a) * rad];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    // the spokes and the dark between them
    tri(k, p(0, 0, 0.014), p(rim, a0, 0.01), p(rim, a1, 0.01), i % 2 ? "#2a2c2f" : hub, i % 2 ? undefined : { gloss: 0.5 }, mid);
  }
}

/** An axle's two wheels under a body: baked (tyres right across, faces with rims), or listed to be drawn apart. */
function axle(k: Kit, z: number, r: number, half: number, hub = HUB, o: AxleLook = {}): void {
  const w = o.w ?? 0.26;
  if (collect) {
    if (o.body !== undefined) arch(k, o.body, z, r, o.sill ?? 0.3);
    // (drawn apart: the rim's face proud of the body's side, by as much as its spokes or dish are set
    // back from it, so they show in front of the arch's dark)
    const deep = o.style === "truck" ? 0.036 : 0.022;
    const x = o.body !== undefined ? Math.max(half - w / 2, o.body + deep - RIM_FACE * w) : half - w / 2;
    for (const s of [1, -1]) collect.push({ x: s * x, z, radius: r, width: w, front: false, style: o.style ?? "alloy", side: s, shade: o.shade ?? 1 });
    return;
  }
  k.cyl(-half, r, z, r, half * 2, TYRE, { axis: "x", caps: false, seg: 10 });
  for (const s of [1, -1]) wheelFace(k, s * half, r, z, r, s, hub);
}

/** One wheel standing on its own (open-wheeled things): centre x, z; radius, width. */
function wheel(k: Kit, x: number, z: number, r: number, w: number, hub = HUB, style: WheelStyle = "knobby"): void {
  const s = x < 0 ? -1 : 1;
  if (collect) { collect.push({ x, z, radius: r, width: w, front: false, style, side: s, shade: 1 }); return; }
  k.cyl(x - w / 2, r, z, r, w, TYRE, { axis: "x", caps: false });
  disc(k, x - s * w / 2, r, z, r, -s, TYRE);
  wheelFace(k, x + s * w / 2, r, z, r, s, hub);
}

/** A thin bar from a to b (a cage tube, an arm), `sides` faces round and no ends. */
function bar(k: Kit, a: V, b: V, t: number, color: string, sides = 4, o?: Shape): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / L, uy = dy / L, uz = dz / L;
  let sx = -uz, sy = 0, sz = ux;
  const sl = Math.hypot(sx, sz);
  if (sl < 1e-4) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; }
  const tx = uy * sz - uz * sy, ty = uz * sx - ux * sz, tz = ux * sy - uy * sx;
  const mid: V = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const p = (e: V, i: number): V => {
    const an = (i / sides) * Math.PI * 2 + Math.PI / sides, c = Math.cos(an) * t * 0.6, s = Math.sin(an) * t * 0.6;
    return [e[0] + sx * c + tx * s, e[1] + sy * c + ty * s, e[2] + sz * c + tz * s];
  };
  for (let i = 0; i < sides; i++) face(k, p(a, i), p(a, i + 1), p(b, i + 1), p(b, i), color, o, mid);
}

/** A flat patch on both flanks (x = ±X): four z, y corners. `only`: 1 the left flank (+x), −1 the right. */
function flank(k: Kit, X: number, pts: [number, number][], color: string, o?: Shape, only = 0): void {
  for (const s of [1, -1]) {
    if (only && only !== s) continue;
    const x = s * (X + 0.008), p = (i: number): V => [x, pts[i]![1], pts[i]![0]];
    face(k, p(0), p(1), p(2), p(3), color, o);
  }
}

/** A rectangle on both flanks: from z0 to z1, y0 to y1. */
function flankRect(k: Kit, X: number, z0: number, z1: number, y0: number, y1: number, color: string, o?: Shape, only = 0): void {
  flank(k, X, [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], color, o, only);
}

/** A rectangle on the nose (Z > 0) or the tail (Z < 0): from x0 to x1, y0 to y1. */
function end(k: Kit, Z: number, x0: number, x1: number, y0: number, y1: number, color: string, o?: Shape): void {
  const z = Z + Math.sign(Z) * 0.008;
  face(k, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], color, o);
}

/** A pair of lamps on the nose or the tail, `x` from the middle, `w` wide. */
function lamps(k: Kit, Z: number, x: number, w: number, y0: number, y1: number, color: string, o: Shape): void {
  end(k, Z, x - w / 2, x + w / 2, y0, y1, color, o);
  end(k, Z, -x - w / 2, -x + w / 2, y0, y1, color, o);
}

/** A patch lying on a sloping face of the outline (from corner a to corner b, z, y each): x0 … x1 across, t0 … t1 along. */
function slope(k: Kit, a: [number, number], b: [number, number], x0: number, x1: number, t0: number, t1: number, color: string, o?: Shape): void {
  const dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy) || 1;
  let nz = dy / l, ny = -dz / l;
  if (nz * ((a[0] + b[0]) / 2 - MID[2]) + ny * ((a[1] + b[1]) / 2 - MID[1]) < 0) { nz = -nz; ny = -ny; }
  const p = (x: number, t: number): V => [x, a[1] + dy * t + ny * 0.01, a[0] + dz * t + nz * 0.01];
  face(k, p(x0, t0), p(x1, t0), p(x1, t1), p(x0, t1), color, o);
}

/** Door mirrors: a small plate each side. */
function mirrors(k: Kit, X: number, y: number, z: number, color: string, size = 0.13): void {
  for (const s of [1, -1]) k.quad([s * X, y, z], [s * (X + size * 1.3), y, z], [s * (X + size * 1.3), y + size, z - 0.02], [s * X, y + size, z - 0.02], color, { both: true });
}

/** A person sitting: hips at (z, y), hands reaching to (hz, hy) `hx` apart, feet to (fz, fy); `knees`: the legs bend. */
function rider(k: Kit, z: number, y: number, jacket: string, helmet: string, hx: number, hy: number, hz: number, fx: number, fy: number, fz: number, knees = true): void {
  k.box(0, y, z, 0.38, 0.54, 0.24, jacket);
  k.box(0, y + 0.56, z + 0.02, 0.25, 0.27, 0.27, helmet);
  end(k, z + 0.155, -0.1, 0.1, y + 0.64, y + 0.76, GLASS, glass);
  for (const s of [1, -1]) {
    bar(k, [s * 0.21, y + 0.46, z + 0.02], [s * hx, hy, hz], 0.1, jacket, 3);
    if (!knees) { bar(k, [s * 0.12, y + 0.06, z + 0.05], [s * fx, fy, fz], 0.14, "#3a3f47", 3); continue; }
    bar(k, [s * 0.12, y + 0.06, z + 0.05], [s * fx, y + 0.02, (z + fz) / 2 + 0.12], 0.14, "#3a3f47", 3);
    bar(k, [s * fx, y + 0.02, (z + fz) / 2 + 0.12], [s * fx, fy, fz], 0.12, "#3a3f47", 3);
  }
}

// ---- the vehicles ------------------------------------------------------------------------------

/**
 * The road vehicles with smooth bodies (carDesigns.ts: the 4×4s, pickups, saloons, taxis, vans and
 * buses), into the kit: their far detail (a few hundred triangles), as a car park's still vehicles
 * are, with their wheels baked in; or, while `collect` is set, their wheels listed instead.
 */
function designed(k: Kit, kind: string, variant: number): void {
  const plan = carPlan(kind, variant)!;
  const g = planLods(plan).geometries[3]!;
  const pos = g.getAttribute("position").array, nor = g.getAttribute("normal") as THREE.BufferAttribute, col = g.getAttribute("color") as THREE.BufferAttribute, fx = g.getAttribute("aFx") as THREE.BufferAttribute;
  // (the shape is shared by the variants that differ only in paint: put this one's paint on)
  const part = g.getAttribute("aPart").array, paint = new THREE.Color(plan.paint);
  const n = pos.length / 3, N = new Float32Array(n * 3), C = new Float32Array(n * 3), F = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    N[i * 3] = nor.getX(i); N[i * 3 + 1] = nor.getY(i); N[i * 3 + 2] = nor.getZ(i);
    const p = part[i] === PART.PAINT;
    C[i * 3] = p ? paint.r : col.getX(i); C[i * 3 + 1] = p ? paint.g : col.getY(i); C[i * 3 + 2] = p ? paint.b : col.getZ(i);
    F[i * 2] = fx.getX(i); F[i * 2 + 1] = fx.getY(i);
  }
  k.mesh(pos, N, C, F, g.index!.array);
  if (collect) { for (const w of plan.wheels) collect.push({ ...w }); return; }
  // (baked wheels: a plain tyre and a painted rim each side, as a still car park's are)
  const axles = new Map<number, WheelSpot[]>();
  for (const w of plan.wheels) (axles.get(w.z) ?? axles.set(w.z, []).get(w.z)!).push(w);
  for (const [z, ws] of axles) {
    const w = ws[0]!, half = Math.abs(w.x) + w.width / 2;
    k.cyl(-half, w.radius, z, w.radius, half * 2, TYRE, { axis: "x", caps: false, seg: 8 });
    for (const s of [1, -1]) wheelFace(k, s * half, w.radius, z, w.radius, s, HUB, 4);
  }
}

/** the Cybertruck's bare stainless steel (its faces drawn as brushed steel: carMaterial.ts) */
const STEEL = "#aeb2b5";

/**
 * The Cybertruck as the far traffic and a still car park see it (near, and driven, it's the real
 * model: cybertruck.ts): the flat-sided steel wedge (a low body up to the belt, the cabin's
 * triangle on it), its glass, its black cladding, the light bar across the nose (its two ends the
 * headlamps) and the red one across the tail.
 */
function cybertruck(k: Kit): void {
  const W = 0.95;
  // the body to the belt: the nose, the bonnet rising to the windscreen's foot, the belt to the tail
  hull(k, [[2.84, 0.47, W], [2.84, 1.1, W], [1.98, 1.33, W], [-2.84, 1.41, W], [-2.84, 0.5, W]], STEEL);
  // the cabin's triangle on it: up the windscreen to the roof's peak, down to the tail (its foot inside the body: left out)
  const ws: [number, number] = [1.98, 1.33], apex: [number, number] = [0.36, 1.887], tail: [number, number] = [-2.84, 1.41];
  const hw: [number, number, number] = [0.86, 0.74, 0.88];
  hull(k, [[ws[0], ws[1], hw[0]], [apex[0], apex[1], hw[1]], [tail[0], tail[1], hw[2], 1]], STEEL);
  // the side glass, on the cabin's flanks (each a plane: x worked out from z and y)
  const P = [ws, apex, tail];
  const xOn = (z: number, y: number) => {
    const [a, b, c] = P as [[number, number], [number, number], [number, number]];
    const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    const u = ((z - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d, v = ((b[0] - a[0]) * (y - a[1]) - (z - a[0]) * (b[1] - a[1])) / d;
    return hw[0] + (hw[1] - hw[0]) * u + (hw[2] - hw[0]) * v + 0.008;
  };
  const win: [number, number][] = [[1.7, 1.4], [0.4, 1.84], [-0.78, 1.7], [-0.78, 1.4]];
  for (const sx of [1, -1]) {
    const q = (i: number): V => [sx * xOn(win[i]![0], win[i]![1]), win[i]![1], win[i]![0]];
    face(k, q(0), q(1), q(2), q(3), GLASS, glass);
  }
  slope(k, ws, apex, -0.7, 0.7, 0.06, 0.9, GLASS, glass);
  slope(k, apex, tail, -0.66, 0.66, 0.02, 0.35, GLASS, glass);
  // (the bed's cover: black)
  slope(k, apex, tail, -0.8, 0.8, 0.36, 0.98, "#151619", { gloss: 0.6 });
  // the cladding low down and the bumpers' black
  flankRect(k, W, 2.6, -2.6, 0.47, 0.62, TRIM);
  end(k, 2.84, -W, W, 0.47, 0.72, TRIM);
  end(k, -2.84, -W, W, 0.5, 0.76, TRIM);
  // the light bar right across the nose (its ends the headlamps) and the red one across the tail
  end(k, 2.84, -0.5, 0.5, 1.035, 1.075, "#f6f4ee", headlight);
  lamps(k, 2.84, 0.69, 0.38, 1.03, 1.08, HEAD, headlight);
  end(k, -2.84, -0.92, 0.92, 1.33, 1.39, TAIL, taillight);
  axle(k, 1.948, 0.479, 0.99, "#3c3f43", { w: 0.32, style: "truck", body: W, sill: 0.5, shade: 0.45 });
  axle(k, -1.726, 0.479, 0.99, "#3c3f43", { w: 0.32, style: "truck", body: W, sill: 0.5, shade: 0.45 });
}

const BOX_COLOUR = ["#d0241f", "#f07a12", "#1f9a52", "#f2c414"];

/** The food-delivery scooter: a rider in the company's colours and the big insulated box behind. */
function scooter(k: Kit, variant: number): void {
  const c = BOX_COLOUR[variant % 4]!, body = variant % 2 ? "#2a2c30" : "#d9d7d0";
  for (const z of [0.66, -0.6]) {
    if (collect) { collect.push({ x: 0, z, radius: 0.24, width: 0.11, front: false, style: "moto", side: 1, shade: 1 }); continue; }
    k.cyl(-0.055, 0.24, z, 0.24, 0.11, TYRE, { axis: "x", caps: false });
    for (const s of [1, -1]) {
      disc(k, s * 0.055, 0.24, z, 0.24, s, TYRE);
      disc(k, s * 0.062, 0.24, z, 0.12, s, HUB);
    }
  }
  // the footboard, the leg shield and the body under the seat
  k.box(0, 0.2, 0.03, 0.34, 0.12, 0.72, TRIM);
  hull(k, [[0.6, 0.3, 0.19], [0.72, 0.5, 0.19], [0.56, 1.04, 0.16], [0.44, 1.04, 0.16], [0.42, 0.3, 0.19]], body);
  hull(k, [[-0.05, 0.3, 0.18], [-0.08, 0.74, 0.17], [-0.92, 0.78, 0.15], [-0.98, 0.5, 0.15], [-0.7, 0.3, 0.18]], body);
  bar(k, [-0.3, 1.04, 0.47], [0.3, 1.04, 0.47], 0.05, TRIM, 3);
  face(k, [-0.08, 0.8, 0.7], [0.08, 0.8, 0.7], [0.08, 0.94, 0.66], [-0.08, 0.94, 0.66], HEAD, headlight);
  end(k, -0.975, -0.1, 0.1, 0.56, 0.68, TAIL, taillight);
  // the box, with its lid
  k.box(0, 0.8, -0.84, 0.52, 0.5, 0.5, c);
  k.box(0, 1.3, -0.84, 0.54, 0.05, 0.52, "#f3f1ea");
  rider(k, -0.2, 0.78, c, variant % 2 ? "#e9e7e0" : "#26282c", 0.26, 1.06, 0.45, 0.17, 0.33, 0.28);
}

const TANK = ["#c4cbd0", "#2c67a8", "#e9e7e0"];

/** The water tanker: a white cab and an oval tank, polished, blue or white. */
function tanker(k: Kit, variant: number): void {
  const v = variant % 3, tank = TANK[v]!, shine: Shape = { gloss: v === 0 ? 0.85 : 0.3 };
  const sill: [number, number] = [4.3, 1.6], brow: [number, number] = [4.2, 2.8];
  hull(k, [[4.3, 0.56, 1.2], [sill[0], sill[1], 1.2], [brow[0], brow[1], 1.2], [4.0, 2.92, 1.2], [2.5, 2.92, 1.2], [2.5, 0.56, 1.2]], WHITE);
  slope(k, sill, brow, -1.08, 1.08, 0.1, 0.88, GLASS, glass);
  flankRect(k, 1.2, 4.05, 3.0, 1.74, 2.62, GLASS, glass);
  end(k, 4.3, -0.8, 0.8, 0.98, 1.5, TRIM);
  end(k, 4.3, -1.2, 1.2, 0.56, 0.9, "#55595d");
  lamps(k, 4.308, 0.88, 0.34, 0.64, 0.82, HEAD, headlight);
  if (v === 1) flankRect(k, 1.2, 4.3, 2.5, 1.2, 1.44, tank);
  // the frame, and the tank on it: twelve sides round, wider than tall
  k.box(0, 0.62, -0.9, 1.1, 0.5, 6.8, TRIM);
  const z0 = 2.28, z1 = -4.2, cy = 2.07, rx = 1.2, ry = 0.94, n = 12;
  const p = (i: number, z: number): V => [Math.cos((i / n) * Math.PI * 2) * rx, cy + Math.sin((i / n) * Math.PI * 2) * ry, z];
  const mid: V = [0, cy, (z0 + z1) / 2];
  for (let i = 0; i < n; i++) face(k, p(i, z0), p(i + 1, z0), p(i + 1, z1), p(i, z1), tank, shine, mid);
  for (const z of [z0, z1]) for (let i = 1; i < n - 1; i += 2) face(k, p(0, z), p(i, z), p(i + 1, z), p(Math.min(i + 2, n - 1), z), tank, shine, mid);
  // its bands, the hatch on top, the outlet and the lights behind
  k.cyl(0, cy + ry - 0.03, -0.9, 0.32, 0.14, "#8d9499", { seg: 6 });
  k.box(0, 0.72, -4.26, 2.3, 0.2, 0.12, TRIM);
  lamps(k, -4.32, 0.95, 0.3, 0.74, 0.9, TAIL, taillight);
  k.box(0.5, 1.0, -4.32, 0.2, 0.2, 0.3, "#8d9499");
  for (const s of [1, -1]) k.box(s * 1.05, 1.12, -2.5, 0.4, 0.06, 2.7, TRIM);
  mirrors(k, 1.2, 1.9, 4.2, TRIM, 0.26);
  axle(k, 3.2, 0.52, 1.22, "#a9aeb2", { w: 0.3, style: "truck", body: 1.2, sill: 0.56 });
  axle(k, -1.85, 0.52, 1.24, "#a9aeb2", { w: 0.3, style: "truck" });
  axle(k, -3.15, 0.52, 1.24, "#a9aeb2", { w: 0.3, style: "truck" });
}

/** The medium truck with a flat dropside bed: empty, under a blue tarpaulin, or stacked with sacks and blocks. */
function flatbed(k: Kit, variant: number): void {
  const v = variant % 3, paint = v === 2 ? "#2a5d8f" : WHITE;
  const sill: [number, number] = [3.35, 1.34], brow: [number, number] = [3.22, 2.28];
  hull(k, [[3.35, 0.5, 1.02], [sill[0], sill[1], 1.02], [brow[0], brow[1], 1.02], [3.02, 2.42, 1.02], [1.78, 2.42, 1.02], [1.78, 0.5, 1.02]], paint);
  slope(k, sill, brow, -0.92, 0.92, 0.1, 0.9, GLASS, glass);
  flankRect(k, 1.02, 3.1, 2.2, 1.44, 2.14, GLASS, glass);
  end(k, 3.35, -0.6, 0.6, 0.86, 1.22, TRIM);
  end(k, 3.35, -1.02, 1.02, 0.5, 0.8, "#55595d");
  lamps(k, 3.358, 0.74, 0.3, 0.56, 0.74, HEAD, headlight);
  k.box(0, 0.56, -0.85, 0.95, 0.44, 5.1, TRIM);
  // the deck, its headboard and its dropsides
  const wood = "#8c8f8a";
  k.box(0, 1.0, -0.87, 2.2, 0.14, 4.96, wood);
  k.box(0, 1.14, 1.57, 2.2, 0.95, 0.08, wood);
  for (const s of [1, -1]) k.box(s * 1.07, 1.14, -0.9, 0.06, 0.42, 4.84, "#a6a9a4");
  k.box(0, 1.14, -3.32, 2.2, 0.42, 0.06, "#a6a9a4");
  lamps(k, -3.36, 0.92, 0.26, 0.86, 0.99, TAIL, taillight);
  if (v === 1) {
    hull(k, [[1.45, 1.14, 1.0], [1.35, 2.2, 0.92], [-3.05, 2.1, 0.92], [-3.2, 1.14, 1.0]], "#2f66ad");
  } else if (v === 2) {
    k.box(0, 1.14, 0.55, 1.9, 0.8, 1.6, "#b9b2a4");
    k.box(0.1, 1.14, -1.15, 1.8, 1.05, 1.5, "#cdb88c");
    k.box(-0.3, 1.14, -2.55, 1.2, 0.6, 1.1, "#b9b2a4");
  }
  mirrors(k, 1.02, 1.6, 3.24, TRIM, 0.22);
  axle(k, 2.35, 0.42, 1.06, "#d4d6d2", { w: 0.28, style: "truck", body: 1.02, sill: 0.5 });
  axle(k, -1.75, 0.42, 1.1, "#d4d6d2", { w: 0.28, style: "truck" });
}

const TOY = ["#c8201e", "#f0c020", "#2456a8"];

/** The quad bike of the winter camps, with its rider (head wrapped in a ghutra against the dust). */
function quad(k: Kit, variant: number): void {
  const c = TOY[variant % 3]!;
  for (const z of [0.62, -0.58]) for (const s of [1, -1]) wheel(k, s * 0.44, z, 0.28, 0.26, "#8a8f94");
  k.box(0, 0.3, 0, 0.42, 0.34, 1.5, TRIM);
  // the mudguards and racks, front and back, and the tank between
  k.box(0, 0.6, 0.62, 1.04, 0.1, 0.62, c);
  k.box(0, 0.6, -0.6, 1.08, 0.1, 0.7, c);
  hull(k, [[0.42, 0.6, 0.2], [0.3, 0.9, 0.17], [-0.25, 0.84, 0.19], [-0.3, 0.6, 0.2]], c);
  bar(k, [-0.36, 1.02, 0.36], [0.36, 1.02, 0.36], 0.05, TRIM, 3);
  end(k, 0.93, -0.16, 0.16, 0.6, 0.7, HEAD, headlight);
  end(k, -0.95, -0.12, 0.12, 0.6, 0.7, TAIL, taillight);
  if (!riderless) {
    rider(k, -0.32, 0.84, "#e9e6dc", "#eeeae0", 0.33, 1.04, 0.34, 0.3, 0.42, 0.12, false);
    k.box(0, 1.4, -0.3, 0.27, 0.06, 0.29, "#b8322c");
  }
}

/** The side-by-side dune buggy: long-travel wheels, a roll cage, and a whip with a flag and a light on it. */
function buggy(k: Kit, variant: number): void {
  const c = ["#c8201e", "#7fbf2a", "#f1efe8"][variant % 3]!, tube = "#2a2c30";
  for (const z of [1.02, -1.0]) for (const s of [1, -1]) wheel(k, s * 0.68, z, 0.37, 0.27, "#8a8f94");
  hull(k, [[1.5, 0.4, 0.5], [1.52, 0.62, 0.5], [0.6, 1.0, 0.56], [0.4, 1.0, 0.56], [0.4, 0.4, 0.56]], c);
  k.box(0, 0.38, -0.3, 1.2, 0.36, 1.42, TRIM);
  hull(k, [[-0.9, 0.4, 0.58], [-0.9, 1.04, 0.56], [-1.5, 0.92, 0.5], [-1.55, 0.4, 0.5]], c);
  for (const s of [1, -1]) {
    face(k, [s * 0.61, 0.5, 0.4], [s * 0.61, 0.5, -0.9], [s * 0.61, 0.84, -0.9], [s * 0.61, 0.78, 0.4], c);
    // the cage: screen pillar, roof rail, back stay
    bar(k, [s * 0.56, 1.0, 0.45], [s * 0.54, 1.8, 0.08], 0.06, tube, 3);
    bar(k, [s * 0.54, 1.8, 0.08], [s * 0.54, 1.8, -0.82], 0.06, tube, 3);
    bar(k, [s * 0.54, 1.8, -0.82], [s * 0.54, 1.02, -1.2], 0.06, tube, 3);
  }
  k.quad([-0.54, 1.83, 0.08], [0.54, 1.83, 0.08], [0.54, 1.83, -0.82], [-0.54, 1.83, -0.82], c, { both: true });
  lamps(k, 1.51, 0.3, 0.2, 0.44, 0.58, HEAD, headlight);
  end(k, -1.55, -0.3, 0.3, 0.6, 0.7, TAIL, taillight);
  // the driver, and the whip
  if (!riderless) {
    k.box(0.28, 0.74, -0.42, 0.36, 0.52, 0.24, "#e9e6dc");
    k.box(0.28, 1.28, -0.4, 0.26, 0.28, 0.28, c === "#f1efe8" ? "#2456a8" : "#f1efe8");
  }
  face(k, [-0.52, 0.74, -0.6], [0.52, 0.74, -0.6], [0.52, 1.3, -0.66], [-0.52, 1.3, -0.66], "#3a3d42", undefined, [0, 1, -2]);
  bar(k, [-0.5, 1.0, -1.05], [-0.5, 3.0, -1.14], 0.035, "#ff5a36", 3, { night: 1 });
  k.tri([-0.5, 3.0, -1.14], [-0.5, 2.7, -1.14], [-0.5, 2.85, -1.52], "#1e8a4c", { both: true });
}

export const VEHICLES: VehicleKind[] = [
  { name: "suv", length: 5.0, width: 2.0, height: 1.96, variants: 6, share: 30, build: (k, v) => designed(k, "suv", v), where: "both", speed: 1 },
  { name: "pickup", length: 5.8, width: 2.04, height: 1.93, variants: 6, share: 22, build: (k, v) => designed(k, "pickup", v), where: "both", speed: 0.95 },
  { name: "sedan", length: 4.86, width: 1.86, height: 1.45, variants: 5, share: 15, build: (k, v) => designed(k, "sedan", v), where: "city", speed: 0.97 },
  { name: "van", length: 4.7, width: 1.74, height: 1.98, variants: 3, share: 6, build: (k, v) => designed(k, "van", v), where: "city", speed: 0.85 },
  { name: "taxi", length: 4.86, width: 1.86, height: 1.62, variants: 3, share: 6, build: (k, v) => designed(k, "taxi", v), where: "city", speed: 0.9 },
  { name: "bus", length: 12.0, width: 2.56, height: 3.34, variants: 3, share: 3, build: (k, v) => designed(k, "bus", v), where: "city", speed: 0.7 },
  { name: "scooter", length: 1.99, width: 0.7, height: 1.62, variants: 4, share: 8, build: scooter, where: "city", speed: 0.8 },
  { name: "tanker", length: 8.7, width: 2.5, height: 3.15, variants: 3, share: 2, build: tanker, where: "both", speed: 0.62 },
  { name: "flatbed", length: 6.72, width: 2.2, height: 2.42, variants: 3, share: 4, build: flatbed, where: "city", speed: 0.7 },
  { name: "quad", length: 1.9, width: 1.14, height: 1.7, variants: 3, share: 2, build: quad, where: "desert", speed: 0.85 },
  { name: "buggy", length: 3.1, width: 1.64, height: 1.86, variants: 3, share: 2, build: buggy, where: "desert", speed: 1 },
  // (driveable, parked about and brought on asking; not in the traffic: share 0)
  { name: "cybertruck", length: 5.68, width: 2.03, height: 1.89, variants: 1, share: 0, build: cybertruck, where: "city", speed: 1 },
];

const BY_NAME = new Map(VEHICLES.map(v => [v.name, v]));

/** The vehicle kind of that name. */
export function vehicleKind(name: string): VehicleKind {
  const kind = BY_NAME.get(name);
  if (!kind) throw new Error(`no vehicle called ${name}`);
  return kind;
}

/** Which of a kind's variants a random number (0 … 1) picks: the earlier ones come up more often. */
export function pickVariant(kind: VehicleKind, r: number): number {
  return Math.min(kind.variants - 1, Math.floor(r * r * kind.variants));
}

/**
 * Which kind a random number (0 … 1) picks, by their shares, out of those that go `where`
 * ("city": the city's and the everywhere ones; "desert": the desert's and the everywhere ones) and
 * that `allow` lets through.
 */
export function pickVehicle(r: number, where: "city" | "desert", allow?: (kind: VehicleKind) => boolean): VehicleKind {
  let total = 0;
  for (const v of VEHICLES) if ((v.where === where || v.where === "both") && (!allow || allow(v))) total += v.share;
  let at = r * total;
  for (const v of VEHICLES) {
    if ((v.where !== where && v.where !== "both") || (allow && !allow(v))) continue;
    at -= v.share;
    if (at < 0) return v;
  }
  return VEHICLES[0]!;
}

/** while true, the open vehicles (quad, buggy) are built without anyone on them */
let riderless = false;

/**
 * A vehicle's shape on its own, to draw many of at once (with `Kit.material()`), its wheels baked
 * in. `empty`: nobody riding the open ones (a parked quad or buggy).
 */
export function vehicleGeometry(kind: VehicleKind, variant: number, empty = false): THREE.BufferGeometry {
  riderless = empty;
  try {
    return Kit.geometry(k => kind.build(k, variant));
  } finally {
    riderless = false;
  }
}

/**
 * A vehicle's body without its wheels, and where its wheels go (to be drawn apart, turning; see
 * wheels.ts): front axle first, the left wheel (+x) before the right. The front axle steers.
 */
export function vehicleParts(kind: VehicleKind, variant: number, empty = false): { geometry: THREE.BufferGeometry; wheels: WheelSpot[] } {
  const wheels: WheelSpot[] = [];
  riderless = empty;
  collect = wheels;
  try {
    const geometry = Kit.geometry(k => kind.build(k, variant));
    const front = Math.max(...wheels.map(w => w.z));
    for (const w of wheels) w.front = w.z === front;
    return { geometry, wheels };
  } finally {
    riderless = false;
    collect = null;
  }
}

/**
 * A vehicle as the traffic draws it: its shapes at three levels of detail (near, middling, far;
 * the kinds still made the old way have the one), where its wheels go, its lamps (for their glow),
 * and the paint to put on it (variants that differ only in their paint share a shape: `key`).
 * Each shape carries `aPart` (what each face is, carMesh.ts) for the vehicles' material.
 */
export interface CarLods { key: string; geometries: THREE.BufferGeometry[]; wheels: WheelSpot[]; lamps: LampSpot[]; paint: THREE.Color | null }

const shapes = new Map<string, { geometries: THREE.BufferGeometry[]; lamps: LampSpot[] }>();

/** A design's three shapes (made the first time they're asked for, then shared). */
function planLods(plan: CarPlan): { geometries: THREE.BufferGeometry[]; lamps: LampSpot[] } {
  let s = shapes.get(plan.key);
  if (s) return s;
  const lods = ([0, 1, 2, 3] as Lod[]).map(l => buildBody(plan, l));
  s = { geometries: lods.map(m => m.geometry()), lamps: lods[0]!.lamps };
  shapes.set(plan.key, s);
  return s;
}

/** The colours of the old flat lamps and glass, to tell those faces in a shape made the old way. */
const OLD_PARTS: [THREE.Color, number][] = [[new THREE.Color(HEAD), PART.HEAD], [new THREE.Color(TAIL), PART.TAIL], [new THREE.Color(GLASS), PART.GLASS], [new THREE.Color(STEEL), PART.STEEL]];

/** Copies of wheel spots, the front axle's marked as the steered ones. */
export function steered(wheels: readonly WheelSpot[]): WheelSpot[] {
  const front = Math.max(...wheels.map(w => w.z));
  return wheels.map(w => ({ ...w, front: w.z === front }));
}

/** The shapes, wheels and lamps of a kind's variant. */
export function carLods(kind: VehicleKind, variant: number, empty = false): CarLods {
  const plan = carPlan(kind.name, variant);
  if (plan) {
    const s = planLods(plan);
    return { key: plan.key, geometries: s.geometries, wheels: steered(plan.wheels), lamps: s.lamps, paint: new THREE.Color(plan.paint) };
  }
  const key = `${kind.name}/${variant}/${empty ? 0 : 1}`;
  let s = shapes.get(key);
  const parts = vehicleParts(kind, variant, empty);
  if (!s) {
    // (made the old way: which faces are lamps and glass, by their colour; the lamps' glow at each lamp's middle)
    const g = parts.geometry, col = g.getAttribute("color") as THREE.BufferAttribute, pos = g.getAttribute("position") as THREE.BufferAttribute;
    const n = col.count, part = new Uint8Array(n), c = new THREE.Color(), sums = new Map<string, number[]>();
    for (let i = 0; i < n; i++) {
      c.setRGB(col.getX(i), col.getY(i), col.getZ(i));
      for (const [o, p] of OLD_PARTS) {
        if (Math.abs(o.r - c.r) + Math.abs(o.g - c.g) + Math.abs(o.b - c.b) > 0.03) continue;
        part[i] = p;
        if (p === PART.GLASS || p === PART.STEEL) break;
        const k = `${p}|${Math.sign(pos.getX(i))}`, t = sums.get(k) ?? [0, 0, 0, 0];
        t[0]! += pos.getX(i); t[1]! += pos.getY(i); t[2]! += pos.getZ(i); t[3]!++;
        sums.set(k, t);
        break;
      }
    }
    g.setAttribute("aPart", new THREE.BufferAttribute(part, 1));
    const lamps: LampSpot[] = [];
    for (const [k, t] of sums) {
      const p = Number(k.split("|")[0]) as LampSpot["part"];
      lamps.push({ p: [t[0]! / t[3]!, t[1]! / t[3]!, t[2]! / t[3]!], dir: [0, 0, p === PART.HEAD ? 1 : -1], size: kind.width * 0.18, part: p });
    }
    shapes.set(key, s = { geometries: [g], lamps });
  }
  return { key, geometries: s.geometries, wheels: parts.wheels, lamps: s.lamps, paint: null };
}

/** The distance between a vehicle's front axle and the middle of its back ones, m. */
export function wheelbase(wheels: readonly WheelSpot[]): number {
  const front = wheels.filter(w => w.front), back = wheels.filter(w => !w.front);
  if (!front.length || !back.length) return 2.5;
  const mean = (l: WheelSpot[]) => l.reduce((a, w) => a + w.z, 0) / l.length;
  return mean(front) - mean(back);
}

/** A parked vehicle, where the kit is (for car parks): seen to 420 m, and solid. */
export function parked(k: Kit, kindName: string, variant: number): void {
  const kind = vehicleKind(kindName);
  k.place(0, 0, 0, 0, () => {
    k.lod(1);
    kind.build(k, variant);
    k.solid(0, 0, kind.width, kind.length, 0, kind.height);
  });
}

/** every variant of a kind, side by side */
function row(k: Kit, kind: VehicleKind): void {
  for (let v = 0; v < kind.variants; v++) k.place((v - (kind.variants - 1) / 2) * (kind.width + 1.5), 0, 0, 0, () => kind.build(k, v));
}

/** forty vehicles in the mix the city's traffic has (with the desert's few at the end) */
function pool(k: Kit): void {
  const r = rng(965);
  let x = 0, z = 0, deep = 0;
  for (let i = 0; i < 40; i++) {
    const kind = i < 36 ? pickVehicle(r(), "city") : VEHICLES[9 + (i % 2)]!;
    const variant = pickVariant(kind, r());
    if (x + kind.width > 30) { x = 0; z -= deep + 1.5; deep = 0; }
    k.place(x + kind.width / 2 - 15, 0, z - kind.length / 2, 0, () => kind.build(k, variant));
    x += kind.width + 1.3;
    deep = Math.max(deep, kind.length);
  }
}

export const CATALOG: Record<string, (k: Kit) => void> = {
  ...Object.fromEntries(VEHICLES.map(v => [v.name, (k: Kit) => row(k, v)])),
  pool,
  parked: k => { parked(k, "suv", 0); k.place(3.4, 0, 0, 0, () => parked(k, "sedan", 1)); k.place(-3.6, 0, 0, 0, () => parked(k, "pickup", 1)); },
};
