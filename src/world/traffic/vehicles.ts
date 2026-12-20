import * as THREE from "three";
import { Kit, rng, type Shape } from "../kit/Kit";
import { RIM_FACE, type WheelSpot, type WheelStyle } from "./wheels";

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

const GLASS = "#1a2227", TYRE = "#151619", HUB = "#b4b8bd", TRIM = "#2b2d31", CHROME = "#c3c7ca";
const HEAD = "#fff2cf", TAIL = "#d31b1b", AMBER = "#ffab2e", PLATE = "#eceae2";
const WHITE = "#f0eee8", PEARL = "#e6dfcd", SILVER = "#b2b7bb", GREY = "#777c81", BLACK = "#1d1e21", SAND = "#c8b68f";
const NAVY = "#1f2e4b", CHAMPAGNE = "#c9b78f", RED = "#a52520";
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
function wheelFace(k: Kit, x: number, y: number, z: number, r: number, sx: number, hub: string): void {
  disc(k, x, y, z, r * 0.98, sx, "#202124");
  const n = 6, rim = r * 0.6, mid: V = [x - sx, y, z];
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

interface Cabin {
  /** the glass house's foot and head, front and back (z), its sill and roof (y), half its width at each */
  zb0: number; zt0: number; zt1: number; zb1: number; yb: number; yt: number; wb: number; wt: number;
  /** where the pillars between the side windows stand (z) */
  posts?: number[];
  /** how thick the first and the last pillars are */
  a?: number; c?: number;
}

/** A cabin: dark glass all round, a painted roof on it and painted pillars. */
function cabin(k: Kit, paint: string, c: Cabin): void {
  hull(k, [[c.zb0, c.yb, c.wb], [c.zt0, c.yt, c.wt, 1], [c.zt1, c.yt, c.wt], [c.zb1, c.yb, c.wb, 1]], GLASS, glass);
  hull(k, [[c.zt0 + 0.04, c.yt - 0.012, c.wt + 0.016], [c.zt0 - 0.05, c.yt + 0.07, c.wt - 0.03], [c.zt1 + 0.05, c.yt + 0.07, c.wt - 0.03], [c.zt1 - 0.04, c.yt - 0.012, c.wt + 0.016]], paint);
  const a = c.a ?? 0.09, e = c.c ?? 0.12;
  for (const s of [1, -1]) {
    const lo = (z: number): V => [s * (c.wb + 0.008), c.yb, z], hi = (z: number): V => [s * (c.wt + 0.008), c.yt, z];
    face(k, lo(c.zb0), lo(c.zb0 - a), hi(c.zt0 - a * 0.8), hi(c.zt0), paint);
    face(k, lo(c.zb1 + e), lo(c.zb1), hi(c.zt1), hi(c.zt1 + e * 0.8), paint);
    for (const z of c.posts ?? []) face(k, lo(z + 0.05), lo(z - 0.05), hi(z - 0.05), hi(z + 0.05), paint);
  }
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

const SUV_PAINT = [WHITE, WHITE, PEARL, SILVER, BLACK, SAND];

/** The full-size 4×4 wagon: the modern rounded one (even variants) and the older square one (odd). */
function suv(k: Kit, variant: number): void {
  const paint = SUV_PAINT[variant % SUV_PAINT.length]!, dark = paint === BLACK;
  if (variant % 2 === 0) {
    const W = 0.99;
    hull(k, [[2.5, 0.34, W], [2.5, 0.98, W], [2.36, 1.08, W], [1.15, 1.17, W], [-2.42, 1.17, W], [-2.5, 1.06, W], [-2.5, 0.36, W]], paint);
    cabin(k, paint, { zb0: 1.15, zt0: 0.6, zt1: -2.28, zb1: -2.47, yb: 1.16, yt: 1.84, wb: 0.95, wt: 0.83, posts: [-0.28, -1.32], a: 0.1, c: 0.16 });
    end(k, 2.5, -0.52, 0.52, 0.6, 0.97, dark ? "#3a3c40" : CHROME, { gloss: 0.6 });
    end(k, 2.508, -0.44, 0.44, 0.66, 0.9, TRIM);
    lamps(k, 2.5, 0.75, 0.36, 0.78, 0.96, HEAD, headlight);
    end(k, 2.5, -0.99, 0.99, 0.34, 0.54, TRIM);
    lamps(k, -2.5, 0.86, 0.22, 0.78, 1.14, TAIL, taillight);
    end(k, -2.5, -0.99, 0.99, 0.36, 0.56, TRIM);
    end(k, -2.5, -0.27, 0.27, 0.66, 0.79, PLATE);
    for (const s of [1, -1]) {
      k.box(s * 1.0, 0.33, 0.02, 0.14, 0.05, 1.75, TRIM);
      bar(k, [s * 0.7, 1.95, 0.3], [s * 0.7, 1.95, -2.0], 0.05, dark ? "#55585c" : CHROME);
    }
    mirrors(k, 0.97, 1.18, 1.02, paint, 0.14);
    const look: AxleLook = { style: "alloy", body: W, sill: 0.34, shade: dark ? 0.42 : 1 };
    axle(k, 1.52, 0.4, 1.0, HUB, look);
    axle(k, -1.45, 0.4, 1.0, HUB, look);
  } else {
    const W = 0.95;
    hull(k, [[2.38, 0.42, W], [2.38, 1.04, W], [2.3, 1.1, W], [1.05, 1.14, W], [-2.3, 1.14, W], [-2.3, 0.42, W]], paint);
    cabin(k, paint, { zb0: 1.05, zt0: 0.86, zt1: -2.2, zb1: -2.29, yb: 1.13, yt: 1.82, wb: 0.92, wt: 0.86, posts: [-0.12, -1.2], a: 0.09, c: 0.12 });
    // the stripe along the flank that the old ones wear
    flankRect(k, W, 2.3, -2.3, 0.86, 0.98, dark ? "#8a8d91" : paint === SAND ? "#7b5a34" : "#b08d5a");
    k.box(0, 0.4, 2.44, 1.94, 0.2, 0.14, dark ? TRIM : CHROME, { gloss: 0.5 });
    k.box(0, 0.4, -2.36, 1.94, 0.2, 0.14, dark ? TRIM : CHROME, { gloss: 0.5 });
    end(k, 2.38, -0.5, 0.5, 0.68, 1.0, TRIM);
    lamps(k, 2.38, 0.7, 0.3, 0.72, 1.0, HEAD, headlight);
    lamps(k, -2.3, 0.84, 0.18, 0.66, 1.02, TAIL, taillight);
    // the spare on the back door
    k.cyl(0.22, 1.02, -2.52, 0.37, 0.22, TYRE, { axis: "z", caps: false });
    for (const i of [0, 1, 2]) {
      const p = (j: number): V => [0.22 + Math.cos(j * Math.PI / 4) * 0.37, 1.02 + Math.sin(j * Math.PI / 4) * 0.37, -2.52];
      const q = [[0, 1, 2, 3], [0, 3, 4, 7], [4, 5, 6, 7]][i]!;
      face(k, p(q[0]!), p(q[1]!), p(q[2]!), p(q[3]!), paint);
    }
    // a roof rack
    for (const s of [1, -1]) bar(k, [s * 0.74, 1.97, 0.5], [s * 0.74, 1.97, -1.9], 0.05, TRIM);
    for (const z of [0.5, -1.9]) bar(k, [-0.74, 1.97, z], [0.74, 1.97, z], 0.05, TRIM);
    mirrors(k, 0.93, 1.16, 0.95, TRIM, 0.15);
    const look: AxleLook = { style: "steel", body: W, sill: 0.42, shade: dark ? 0.5 : 1 };
    axle(k, 1.5, 0.41, 0.97, "#d9dbd6", look);
    axle(k, -1.4, 0.41, 0.97, "#d9dbd6", look);
  }
}

/** A load frame over a pickup's bed: two hoops and the rails between them. */
function bedFrame(k: Kit, w: number, y0: number, y1: number, z0: number, z1: number): void {
  const steel = "#5d6368";
  for (const z of [z0, z1]) {
    for (const s of [1, -1]) bar(k, [s * w, y0, z], [s * w, y1, z], 0.06, steel, 3);
    bar(k, [-w, y1, z], [w, y1, z], 0.06, steel, 3);
  }
  for (const s of [1, -1]) bar(k, [s * w, y1, z0], [s * w, y1, z1], 0.06, steel, 3);
}

/** The pickups: the full-size crew cab (variants 0, 2, 5) and the small single-cab work truck (1, 3, 4). */
function pickup(k: Kit, variant: number): void {
  const v = variant % 6;
  if (v === 0 || v === 2 || v === 5) {
    const paint = v === 2 ? SILVER : v === 5 ? BLACK : WHITE, W = 1.0;
    hull(k, [[2.85, 0.38, W], [2.85, 1.04, W], [2.72, 1.14, W], [1.5, 1.2, W], [-0.62, 1.2, W], [-0.62, 0.38, W]], paint);
    cabin(k, paint, { zb0: 1.5, zt0: 1.02, zt1: -0.5, zb1: -0.6, yb: 1.19, yt: 1.86, wb: 0.96, wt: 0.86, posts: [0.38], a: 0.1, c: 0.2 });
    // the bed: a floor, two sides and the tailgate
    k.box(0, 0.38, -1.735, W * 2, 0.4, 2.23, paint);
    for (const s of [1, -1]) k.box(s * (W - 0.04), 0.78, -1.735, 0.08, 0.46, 2.23, paint);
    k.box(0, 0.78, -2.81, W * 2 - 0.16, 0.46, 0.08, paint);
    face(k, [-0.92, 0.79, -0.63], [0.92, 0.79, -0.63], [0.92, 0.79, -2.77], [-0.92, 0.79, -2.77], "#3b3d40");
    end(k, 2.85, -0.6, 0.6, 0.62, 1.02, paint === BLACK ? "#3a3c40" : CHROME, { gloss: 0.6 });
    end(k, 2.858, -0.52, 0.52, 0.68, 0.96, TRIM);
    lamps(k, 2.85, 0.8, 0.3, 0.74, 1.02, HEAD, headlight);
    k.box(0, 0.36, 2.9, 2.02, 0.2, 0.14, paint === BLACK ? TRIM : CHROME, { gloss: 0.5 });
    k.box(0, 0.36, -2.9, 2.02, 0.18, 0.12, paint === BLACK ? TRIM : CHROME, { gloss: 0.5 });
    lamps(k, -2.85, 0.9, 0.16, 0.8, 1.22, TAIL, taillight);
    mirrors(k, 0.98, 1.22, 1.38, TRIM, 0.17);
    const look: AxleLook = { style: "alloy", body: W, sill: 0.38, shade: paint === BLACK ? 0.42 : 1 };
    axle(k, 1.82, 0.41, 1.01, HUB, look);
    axle(k, -1.62, 0.41, 1.01, HUB, look);
  } else {
    const paint = v === 4 ? RED : WHITE, W = 0.86;
    hull(k, [[2.5, 0.34, W], [2.5, 0.88, W], [2.38, 0.98, W], [1.3, 1.04, W], [0.1, 1.04, W], [0.1, 0.34, W]], paint);
    cabin(k, paint, { zb0: 1.3, zt0: 0.92, zt1: 0.2, zb1: 0.12, yb: 1.03, yt: 1.62, wb: 0.83, wt: 0.75, a: 0.09, c: 0.2 });
    k.box(0, 0.36, -1.23, W * 2, 0.36, 2.66, paint);
    for (const s of [1, -1]) k.box(s * (W - 0.035), 0.72, -1.23, 0.07, 0.36, 2.66, paint);
    k.box(0, 0.72, -2.525, W * 2 - 0.14, 0.36, 0.07, paint);
    face(k, [-0.8, 0.73, 0.1], [0.8, 0.73, 0.1], [0.8, 0.73, -2.5], [-0.8, 0.73, -2.5], "#4a4a48");
    end(k, 2.5, -0.44, 0.44, 0.58, 0.84, TRIM);
    lamps(k, 2.5, 0.63, 0.3, 0.62, 0.84, HEAD, headlight);
    end(k, 2.5, -0.86, 0.86, 0.34, 0.5, "#6a6e72");
    lamps(k, -2.56, 0.74, 0.14, 0.6, 0.98, TAIL, taillight);
    if (v !== 4) bedFrame(k, 0.8, 1.08, 1.78, -0.02, -2.44);
    mirrors(k, 0.84, 1.06, 1.18, TRIM);
    axle(k, 1.6, 0.35, 0.87, "#d9dbd6", { style: "steel", body: W, sill: 0.34 });
    axle(k, -1.5, 0.35, 0.87, "#d9dbd6", { style: "steel", body: W, sill: 0.36 });
  }
}

/** The mid-size saloon the rest of the country drives; `doors` paints its doors, `sign` puts a lit box on the roof. */
function saloon(k: Kit, paint: string, doors?: string, sign?: string): void {
  const W = 0.91;
  hull(k, [[2.43, 0.26, W], [2.43, 0.74, W], [2.3, 0.82, W], [1.0, 0.94, W], [-1.52, 0.97, W], [-2.36, 0.94, W], [-2.43, 0.86, W], [-2.43, 0.28, W]], paint);
  cabin(k, paint, { zb0: 1.0, zt0: 0.26, zt1: -1.0, zb1: -1.74, yb: 0.94, yt: 1.38, wb: 0.87, wt: 0.7, posts: [-0.32], a: 0.1, c: 0.3 });
  if (doors) flankRect(k, W, 0.92, -1.42, 0.36, 0.92, doors);
  lamps(k, 2.43, 0.62, 0.46, 0.58, 0.72, HEAD, headlight);
  end(k, 2.43, -0.36, 0.36, 0.56, 0.7, TRIM);
  end(k, 2.43, -0.82, 0.82, 0.3, 0.45, TRIM);
  lamps(k, -2.43, 0.62, 0.5, 0.66, 0.82, TAIL, taillight);
  end(k, -2.43, -0.26, 0.26, 0.48, 0.61, PLATE);
  end(k, -2.43, -0.86, 0.86, 0.28, 0.4, TRIM);
  if (sign) {
    k.box(0, 1.45, -0.3, 0.6, 0.17, 0.22, sign, { night: 1 });
    k.box(0, 1.445, -0.3, 0.7, 0.03, 0.3, TRIM);
  }
  mirrors(k, 0.9, 0.96, 0.84, paint);
  axle(k, 1.48, 0.33, 0.925, HUB, { w: 0.22, style: "alloy", body: W, sill: 0.26 });
  axle(k, -1.42, 0.33, 0.925, HUB, { w: 0.22, style: "alloy", body: W, sill: 0.28 });
}

const SEDAN_PAINT = [WHITE, SILVER, GREY, NAVY, CHAMPAGNE];

function sedan(k: Kit, variant: number): void {
  saloon(k, SEDAN_PAINT[variant % SEDAN_PAINT.length]!);
}

/** The taxis: all yellow, white with coloured doors, all orange; the roof sign lights at night. */
function taxi(k: Kit, variant: number): void {
  const v = variant % 3;
  if (v === 0) saloon(k, "#f0c21c", undefined, "#fff3b0");
  else if (v === 1) saloon(k, WHITE, "#1d6f9f", "#ffe9a0");
  else saloon(k, "#e8791e", undefined, "#fff3b0");
}

const VAN_STRIPE = ["", "#1f5fa8", "#d2402a"];

/** The compact flat-nosed cargo van of every delivery round; some wear their company's stripe. */
function van(k: Kit, variant: number): void {
  const W = 0.85, stripe = VAN_STRIPE[variant % 3]!;
  const nose: [number, number] = [2.24, 1.06], brow: [number, number] = [1.74, 1.9];
  hull(k, [[2.35, 0.3, W], [2.35, 0.94, W], [nose[0], nose[1], W], [brow[0], brow[1], W], [1.3, 1.98, W], [-2.3, 1.98, W], [-2.35, 1.9, W], [-2.35, 0.32, W]], WHITE);
  slope(k, nose, brow, -0.76, 0.76, 0.1, 0.94, GLASS, glass);
  const zAt = (y: number) => nose[0] + (brow[0] - nose[0]) * (y - nose[1]) / (brow[1] - nose[1]);
  flank(k, W, [[zAt(1.16) - 0.1, 1.16], [0.95, 1.16], [0.95, 1.8], [zAt(1.8) - 0.1, 1.8]], GLASS, glass);
  if (stripe) {
    flankRect(k, W, 2.3, -2.35, 0.78, 1.02, stripe);
    flankRect(k, W, 0.6, -2.0, 1.25, 1.7, stripe);
  }
  lamps(k, 2.35, 0.6, 0.34, 0.7, 0.88, HEAD, headlight);
  end(k, 2.35, -0.38, 0.38, 0.74, 0.86, TRIM);
  end(k, 2.35, -0.85, 0.85, 0.3, 0.5, "#6a6e72");
  lamps(k, -2.35, 0.75, 0.16, 0.66, 1.18, TAIL, taillight);
  lamps(k, -2.35, 0.36, 0.56, 1.22, 1.74, GLASS, glass);
  end(k, -2.35, -0.85, 0.85, 0.32, 0.48, "#6a6e72");
  end(k, -2.35, -0.24, 0.24, 0.72, 0.84, PLATE);
  mirrors(k, 0.84, 1.2, 1.86, TRIM, 0.18);
  axle(k, 1.5, 0.33, 0.865, "#d4d6d2", { w: 0.21, style: "steel", body: W, sill: 0.3 });
  axle(k, -1.3, 0.33, 0.865, "#d4d6d2", { w: 0.21, style: "steel", body: W, sill: 0.32 });
}

/** The 12 m city bus, in the colours of Kuwait's three operators: blue bands, a red-and-green sweep, orange and yellow. */
function bus(k: Kit, variant: number): void {
  const W = 1.275, v = variant % 3;
  const sill: [number, number] = [6.0, 1.28], brow: [number, number] = [5.88, 2.92];
  hull(k, [[6.0, 0.36, W], [sill[0], sill[1], W], [brow[0], brow[1], W], [5.6, 3.1, W], [-5.94, 3.1, W], [-6.0, 2.9, W], [-6.0, 0.4, W]], WHITE);
  slope(k, sill, brow, -1.17, 1.17, 0.06, 0.7, GLASS, glass);
  // the destination board
  slope(k, sill, brow, -0.95, 0.95, 0.75, 0.96, AMBER, { night: 1 });
  // the livery, under the windows
  if (v === 0) {
    flankRect(k, W, 6.0, -6.0, 0.98, 1.36, "#1c4f9c");
    flankRect(k, W, 6.0, -6.0, 0.74, 0.98, "#6fb3e0");
    end(k, 6.0, -1.275, 1.275, 0.98, 1.24, "#1c4f9c");
  } else if (v === 1) {
    flank(k, W, [[4.0, 0.44], [-6.0, 0.44], [-6.0, 1.36], [-1.2, 1.36]], "#c8202a");
    flank(k, W, [[5.0, 0.44], [4.3, 0.44], [-0.9, 1.36], [-0.2, 1.36]], "#1e8a4c");
    end(k, -6.0, -1.275, 1.275, 0.44, 1.36, "#c8202a");
  } else {
    flankRect(k, W, 6.0, -6.0, 0.42, 0.96, "#ec7a1c");
    flankRect(k, W, 6.0, -6.0, 0.96, 1.14, "#f5c518");
    flankRect(k, W, 6.0, -6.0, 2.66, 2.92, "#ec7a1c");
    end(k, 6.0, -1.275, 1.275, 0.42, 0.96, "#ec7a1c");
  }
  // rows of windows (lit inside at night); the doors are on the kerb side, which is the right (−x)
  const pane = "#46565f", lit: Shape = { gloss: 0.7, night: 0.55 };
  for (let i = 0; i < 7; i++) {
    const z = 4.62 - i * 1.5;
    flankRect(k, W, z, z - 1.3, 1.46, 2.56, pane, lit, 1);
    if (i !== 0 && i !== 3) flankRect(k, W, z, z - 1.3, 1.46, 2.56, pane, lit, -1);
  }
  for (const z of [4.62, 0.12]) {
    flankRect(k, W + 0.008, z, z - 1.3, 0.46, 2.56, "#2c363c", glass, -1);
    flankRect(k, W + 0.016, z - 0.62, z - 0.68, 0.46, 2.56, WHITE, undefined, -1);
  }
  flankRect(k, W, 5.8, 4.8, 1.46, 2.56, GLASS, glass, 1);
  lamps(k, 6.0, 0.95, 0.4, 0.62, 0.84, HEAD, headlight);
  end(k, 6.0, -1.275, 1.275, 0.36, 0.56, TRIM);
  lamps(k, -6.0, 1.02, 0.22, 0.9, 1.5, TAIL, taillight);
  end(k, -6.0, -0.9, 0.9, 1.7, 2.6, GLASS, glass);
  end(k, -6.0, -1.275, 1.275, 0.4, 0.56, TRIM);
  // the air-conditioning on the roof
  k.box(0, 3.1, -1.2, 1.9, 0.24, 3.2, "#dcdad3");
  // mirrors on stalks
  for (const s of [1, -1]) {
    bar(k, [s * 1.2, 2.86, 5.92], [s * 1.5, 2.5, 6.12], 0.05, TRIM, 3);
    k.quad([s * 1.42, 2.05, 6.12], [s * 1.62, 2.05, 6.12], [s * 1.62, 2.52, 6.12], [s * 1.42, 2.52, 6.12], TRIM, { both: true });
  }
  axle(k, 3.35, 0.5, 1.28, "#9ea3a8", { w: 0.3, style: "truck", body: W, sill: 0.36 });
  axle(k, -2.95, 0.5, 1.28, "#9ea3a8", { w: 0.3, style: "truck", body: W, sill: 0.4 });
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
  { name: "suv", length: 5.0, width: 2.0, height: 1.96, variants: 6, share: 30, build: suv, where: "both", speed: 1 },
  { name: "pickup", length: 5.8, width: 2.04, height: 1.93, variants: 6, share: 22, build: pickup, where: "both", speed: 0.95 },
  { name: "sedan", length: 4.86, width: 1.86, height: 1.45, variants: 5, share: 15, build: sedan, where: "city", speed: 0.97 },
  { name: "van", length: 4.7, width: 1.74, height: 1.98, variants: 3, share: 6, build: van, where: "city", speed: 0.85 },
  { name: "taxi", length: 4.86, width: 1.86, height: 1.62, variants: 3, share: 6, build: taxi, where: "city", speed: 0.9 },
  { name: "bus", length: 12.0, width: 2.56, height: 3.34, variants: 3, share: 3, build: bus, where: "city", speed: 0.7 },
  { name: "scooter", length: 1.99, width: 0.7, height: 1.62, variants: 4, share: 8, build: scooter, where: "city", speed: 0.8 },
  { name: "tanker", length: 8.7, width: 2.5, height: 3.15, variants: 3, share: 2, build: tanker, where: "both", speed: 0.62 },
  { name: "flatbed", length: 6.72, width: 2.2, height: 2.42, variants: 3, share: 4, build: flatbed, where: "city", speed: 0.7 },
  { name: "quad", length: 1.9, width: 1.14, height: 1.7, variants: 3, share: 2, build: quad, where: "desert", speed: 0.85 },
  { name: "buggy", length: 3.1, width: 1.64, height: 1.86, variants: 3, share: 2, build: buggy, where: "desert", speed: 1 },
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
