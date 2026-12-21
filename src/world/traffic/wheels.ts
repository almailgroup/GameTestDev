import * as THREE from "three";
import { Kit } from "../kit/Kit";
import { squashed, STANDING } from "./tyreSquash";
import { RimBlur } from "./rimBlur";

/**
 * Wheels that turn: tyres with rounded shoulders, sidewalls and a tread of blocks; rims with spokes
 * and a dark barrel, and a brake disc (with its caliper, which steers but doesn't spin) behind the
 * spokes. Drawn apart from the vehicles' bodies, instanced: one mesh for each kind of wheel and how
 * close it is, so every wheel in the traffic is a few draw calls in all.
 *
 * - `near`: the full wheel (about 1,300 triangles; a quad's knobbly one about 1,500), for vehicles
 *   close by; `mid`: a plain one (about 150), still with its spokes, further off; `far`: the
 *   plainest (about 60: tyre and rim), for still cars further still; none beyond.
 * - A wheel's own frame: its axle along x with the outside face towards +x, its middle at the
 *   origin, rolling forward (towards +z) as it turns about +x. Each kind is made at one size and
 *   stretched to each vehicle's.
 *
 * Colours are the Kit's (flat, by vertex, with gloss), so the wheels share its material (with the
 * tyres pressed flat where they meet the ground, and a fast one's spokes run together: tyreSquash.ts).
 */

/** the kinds of wheel: road alloys, pressed steel, a truck's deep steel ones, a scooter's, and knobbly desert ones */
export type WheelStyle = "alloy" | "steel" | "truck" | "moto" | "knobby";
export const WHEEL_STYLES: readonly WheelStyle[] = ["alloy", "steel", "truck", "moto", "knobby"];

/** A wheel of a vehicle, in the vehicle's own frame (front +z, +x its left, ground y = 0). */
export interface WheelSpot {
  /** its middle, across and along, m (where it's drawn: the outside face just proud of the body) */
  x: number;
  z: number;
  radius: number;
  width: number;
  /** it steers */
  front: boolean;
  style: WheelStyle;
  /** 1: on the left (+x), its outside face that way; −1 on the right */
  side: number;
  /** its rim's shade: 1 as made, less for darker (a black vehicle's dark alloys) */
  shade?: number;
}

/** How near wheels are drawn in full, m, and the most vehicles at once that get them; plain ones out to `far` (a phone draws less). */
export const WHEEL_DETAIL = { near: 40, nearMax: 16, far: 230 };

/** The make of a style: its size as made, its rim's radius, and the parts' colours. */
interface Make { r: number; w: number; rim: number; tyre: string; wall: string; rimCol: string; barrel: string; disc: boolean; caliper?: string }
const MAKES: Record<WheelStyle, Make> = {
  alloy: { r: 0.36, w: 0.235, rim: 0.218, tyre: "#1b1c1e", wall: "#222326", rimCol: "#c7cacd", barrel: "#2c2e31", disc: true, caliper: "#8e2a25" },
  steel: { r: 0.34, w: 0.22, rim: 0.19, tyre: "#1b1c1e", wall: "#232427", rimCol: "#b9bcbf", barrel: "#3a3c3f", disc: true, caliper: "#4a4d51" },
  truck: { r: 0.5, w: 0.3, rim: 0.29, tyre: "#1c1d1f", wall: "#232426", rimCol: "#a9aeb2", barrel: "#3b3e41", disc: false },
  moto: { r: 0.24, w: 0.11, rim: 0.16, tyre: "#1b1c1e", wall: "#202124", rimCol: "#2e3034", barrel: "#26282b", disc: true, caliper: "#55585c" },
  knobby: { r: 0.32, w: 0.26, rim: 0.155, tyre: "#1e1f21", wall: "#242528", rimCol: "#3b3e43", barrel: "#26282b", disc: false },
};

/** The size a style is made at (an instance is stretched from it): radius, width. */
export function madeSize(style: WheelStyle): { r: number; w: number } {
  const m = MAKES[style];
  return { r: m.r, w: m.w };
}

/** How far out from its middle a style's rim face is, as a share of the tyre's width (the body's side must be behind it). */
export const RIM_FACE = 0.4;

// ---- making the shapes ---------------------------------------------------------------------------

const _c = new THREE.Color();

/** A little mesh builder with the Kit's attributes (colour, glow and gloss). */
class Mesher {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly fx: number[] = [];
  readonly idx: number[] = [];
  private r = 1; private g = 1; private b = 1; private gl = 0;

  paint(color: string, gloss = 0): void {
    _c.set(color);
    this.r = _c.r; this.g = _c.g; this.b = _c.b; this.gl = gloss;
  }

  v(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(x, y, z);
    this.nor.push(nx / l, ny / l, nz / l);
    this.col.push(this.r, this.g, this.b);
    this.fx.push(0, this.gl);
    return this.pos.length / 3 - 1;
  }

  /** a flat face through four corners, anticlockwise seen from its front */
  quad(a: V, b: V, c: V, d: V): void {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.hypot(nx, ny, nz) < 1e-12) {
      const wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      nx = uy * wz - uz * wy; ny = uz * wx - ux * wz; nz = ux * wy - uy * wx;
    }
    const i = this.v(...a, nx, ny, nz);
    this.v(...b, nx, ny, nz); this.v(...c, nx, ny, nz); this.v(...d, nx, ny, nz);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** a flat face turned to face along `n` (whichever way its corners go) */
  faceTo(a: V, b: V, c: V, d: V, n: V): void {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * n[0] + ny * n[1] + nz * n[2] >= 0) this.quad(a, b, c, d); else this.quad(a, d, c, b);
  }

  /**
   * Turn a profile (x across, radius out) round the x axis, `seg` steps round. The profile runs
   * from the inside of the wheel over its outside so that its faces look outwards (or along `in`
   * for faces looking towards the axle, as a barrel's inside). Each point: x, radius, colour, gloss,
   * and 1 for a sharp edge there.
   */
  lathe(prof: Prof[], seg: number): void {
    const n = prof.length;
    // each stretch of the profile's own normal (in x, radius)
    const sn: [number, number][] = [];
    for (let j = 0; j < n - 1; j++) {
      const dx = prof[j + 1]![0] - prof[j]![0], dr = prof[j + 1]![1] - prof[j]![1], l = Math.hypot(dx, dr) || 1;
      sn.push([-dr / l, dx / l]);
    }
    for (let j = 0; j < n - 1; j++) {
      const p0 = prof[j]!, p1 = prof[j + 1]!;
      this.paint(p0[2], p0[3] ?? 0);
      const smooth0 = j > 0 && !p0[4] && prof[j - 1]![2] === p0[2], smooth1 = j < n - 2 && !p1[4] && p1[2] === p0[2];
      const n0 = smooth0 ? avg(sn[j - 1]!, sn[j]!) : sn[j]!, n1 = smooth1 ? avg(sn[j]!, sn[j + 1]!) : sn[j]!;
      const base = this.pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        this.v(p0[0], p0[1] * c, p0[1] * s, n0[0], n0[1] * c, n0[1] * s);
        this.v(p1[0], p1[1] * c, p1[1] * s, n1[0], n1[1] * c, n1[1] * s);
      }
      for (let i = 0; i < seg; i++) {
        const a = base + i * 2, b = a + 2;
        // (round the axle and out along the profile: anticlockwise from outside)
        this.idx.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
  }

  /** a flat disc (or ring, from `r0`) square to the axle at x, facing +x (`dir` 1) or −x */
  disc(x: number, r0: number, r1: number, seg: number, dir: number, color: string, gloss = 0, a0 = 0): void {
    this.paint(color, gloss);
    for (let i = 0; i < seg; i++) {
      const a = a0 + (i / seg) * Math.PI * 2, b = a0 + ((i + 1) / seg) * Math.PI * 2;
      const p = (r: number, t: number): V => [x, r * Math.cos(t), r * Math.sin(t)];
      if (r0 < 1e-5) {
        const k = this.v(x, 0, 0, dir, 0, 0);
        this.v(...p(r1, a), dir, 0, 0); this.v(...p(r1, b), dir, 0, 0);
        if (dir > 0) this.idx.push(k, k + 1, k + 2); else this.idx.push(k, k + 2, k + 1);
      } else this.faceTo(p(r0, a), p(r0, b), p(r1, b), p(r1, a), [dir, 0, 0]);
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute("aFx", new THREE.BufferAttribute(new Float32Array(this.fx), 2));
    const n = this.pos.length / 3;
    g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

type V = [number, number, number];
/** x, radius, colour, gloss, sharp */
type Prof = [number, number, string, number?, number?];

function avg(a: [number, number], b: [number, number]): [number, number] {
  const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
}

/** a point at radius r, angle a round the axle, x across */
function at(x: number, r: number, a: number): V {
  return [x, r * Math.cos(a), r * Math.sin(a)];
}

/**
 * The tyre's body: inner bead, sidewall, rounded shoulder, the tread's base (at `base`, under the
 * blocks), the other shoulder and the outer sidewall. `ribs`: grooves round it (a truck's tread).
 */
function tyreProfile(m: Make, base: number, ribs = 0): Prof[] {
  const w = m.w / 2, R = base, a = m.rim, h = R - a, T = m.tyre, S = m.wall;
  const side = (s: number): Prof[] => {
    // (the inside wall, rarely seen, plainer)
    const pts: Prof[] = s < 0 ? [
      [s * w * 0.86, a + 0.004, S, 0, 1],
      [s * w * 1.0, a + h * 0.5, S],
      [s * w * 0.92, R - h * 0.08, T, 0, 1],
      [s * w * 0.8, R - 0.002, T],
    ] : [
      [s * w * 0.86, a + 0.004, S, 0, 1],
      [s * w * 0.96, a + h * 0.28, S],
      [s * w * 1.0, a + h * 0.58, S],
      [s * w * 0.97, a + h * 0.82, S],
      [s * w * 0.9, R - h * 0.05, T, 0, 1],
      [s * w * 0.8, R - 0.002, T],
    ];
    return s < 0 ? pts : pts.reverse();
  };
  const tread: Prof[] = [];
  if (ribs) {
    // grooves straight round, evenly across
    for (let i = 0; i < ribs; i++) {
      const g0 = -0.62 + (1.24 * (i + 1)) / (ribs + 1) - 0.035, g1 = g0 + 0.07;
      tread.push([g0 * w, R, T, 0, 1], [g0 * w, R - 0.012, T, 0, 1], [g1 * w, R - 0.012, T, 0, 1], [g1 * w, R, T, 0, 1]);
    }
  }
  return [...side(-1), [-0.7 * w, R, T], ...tread, [0.7 * w, R, T], ...side(1)];
}

/** the radius of the tyre's body at x (between shoulders, the tread's base) */
function bodyRadiusAt(prof: Prof[], x: number): number {
  let best = 0;
  for (let i = 1; i < prof.length; i++) {
    const a = prof[i - 1]!, b = prof[i]!;
    const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]);
    if (x < lo - 1e-6 || x > hi + 1e-6) continue;
    const t = hi - lo < 1e-6 ? 0 : (x - a[0]) / (b[0] - a[0]);
    best = Math.max(best, a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, t)));
  }
  return best;
}

/**
 * A tread block standing on the tyre's body: from x0 to x1 across, angles a0 to a1 round, its top
 * at r (r0, r1 at its two sides: a shoulder block slopes off), down to the body under it.
 */
function block(M: Mesher, prof: Prof[], x0: number, x1: number, a0: number, a1: number, r0: number, r1: number): void {
  const b0 = bodyRadiusAt(prof, x0) - 0.004, b1 = bodyRadiusAt(prof, x1) - 0.004, am = (a0 + a1) / 2;
  const t00 = at(x0, r0, a0), t10 = at(x1, r1, a0), t11 = at(x1, r1, a1), t01 = at(x0, r0, a1);
  const d00 = at(x0, b0, a0), d10 = at(x1, b1, a0), d11 = at(x1, b1, a1), d01 = at(x0, b0, a1);
  const out: V = [0, Math.cos(am), Math.sin(am)], fwd: V = [0, -Math.sin(a1), Math.cos(a1)], back: V = [0, Math.sin(a0), -Math.cos(a0)];
  // (the top leans out with the shoulder's slope)
  const slope = (r1 - r0) / (x1 - x0 || 1);
  M.faceTo(t00, t10, t11, t01, [-slope, out[1], out[2]]);
  M.faceTo(t01, t11, d11, d01, fwd);
  M.faceTo(t00, d00, d10, t10, back);
  M.faceTo(t10, d10, d11, t11, [1, 0, 0]);
  M.faceTo(t00, t01, d01, d00, [-1, 0, 0]);
}

/** The road tread: a rib of blocks down the middle and a row along each shoulder, cut across by grooves. */
function roadTread(M: Mesher, m: Make, prof: Prof[], seg: number, depth: number): void {
  const w = m.w / 2, R = m.r, step = (Math.PI * 2) / seg;
  M.paint(m.tyre);
  for (let i = 0; i < seg; i++) {
    const a = i * step;
    // the shoulders: big blocks, their outer ends rounding off
    for (const s of [1, -1]) {
      const x0 = s * 0.3 * w, x1 = s * 0.9 * w;
      block(M, prof, Math.min(x0, x1), Math.max(x0, x1), a + step * 0.06, a + step * 0.86, s > 0 ? R : R - depth * 1.6, s > 0 ? R - depth * 1.6 : R);
    }
    // the middle rib, staggered half a block
    block(M, prof, -0.2 * w, 0.2 * w, a + step * 0.5, a + step * 1.36, R, R);
  }
}

/** Knobbly desert tread: two staggered rows of tall square knobs, and knobs over the shoulders. */
function knobTread(M: Mesher, m: Make, prof: Prof[], seg: number, depth: number): void {
  const w = m.w / 2, R = m.r, step = (Math.PI * 2) / seg;
  M.paint(m.tyre);
  for (let i = 0; i < seg; i++) {
    const a = i * step;
    block(M, prof, 0.06 * w, 0.52 * w, a + step * 0.05, a + step * 0.5, R, R);
    block(M, prof, -0.52 * w, -0.06 * w, a + step * 0.55, a + step * 1.0, R, R);
    // shoulder knobs, sloping off
    block(M, prof, 0.6 * w, 0.98 * w, a + step * 0.5, a + step * 0.92, R - depth * 0.15, R - depth * 0.9);
    block(M, prof, -0.98 * w, -0.6 * w, a + step * 0.02, a + step * 0.44, R - depth * 0.9, R - depth * 0.15);
  }
}

/**
 * A spoke from the hub out to the rim: `a` its angle round, `half` its half-width in angle at the
 * hub and the rim, from radius r0 (face at x0) to r1 (face at x1), `deep` thick.
 */
function spoke(M: Mesher, a: number, h0: number, h1: number, r0: number, r1: number, x0: number, x1: number, deep: number, color: string, gloss: number): void {
  M.paint(color, gloss);
  const rows: [number, number, number][] = [[r0, x0, h0], [r1, x1, h1]];
  for (let k = 0; k < 1; k++) {
    const [ra, xa, ha] = rows[k]!, [rb, xb, hb] = rows[k + 1]!;
    // its face
    M.faceTo(at(xa, ra, a - ha), at(xa, ra, a + ha), at(xb, rb, a + hb), at(xb, rb, a - hb), [1, 0, 0]);
    // its two sides
    for (const s of [1, -1]) {
      const aa = a + s * ha, ab = a + s * hb;
      const n: V = [0, -Math.sin(a) * s, Math.cos(a) * s];
      M.faceTo(at(xa, ra, aa), at(xb, rb, ab), at(xb - deep, rb, ab), at(xa - deep, ra, aa), n);
    }
  }
}

/** The rim, its barrel, and what's behind the spokes (the disc's hat and the back of the hub). */
function rimNear(M: Mesher, m: Make, style: WheelStyle): void {
  const w = m.w / 2, a = m.rim, face = RIM_FACE * m.w, C = m.rimCol;
  const gloss = style === "alloy" ? 0.75 : style === "moto" || style === "knobby" ? 0.35 : 0.45;
  // the lip, out to the tyre's bead, and the barrel inside
  M.lathe([
    [-w * 0.78, a * 0.93, m.barrel, 0, 1], [w * 0.62, a * 0.93, m.barrel],
    [face - 0.006, a * 0.92, C, gloss, 1], [face, a * 0.97, C, gloss], [face + 0.002, a + 0.006, C, gloss], [face - 0.012, a + 0.01, C, gloss, 1],
  ].reverse() as Prof[], 20);
  // the back of the barrel, closed (no sky through the wheel)
  M.disc(-w * 0.78, 0, a * 0.93, 12, 1, "#151618");
  M.disc(-w * 0.78, 0, a * 0.93, 12, -1, "#151618");
  const hub = a * (style === "truck" ? 0.42 : 0.24);
  if (m.disc) {
    // the brake disc, in the gaps between the spokes, and its hat
    M.disc(w * 0.05, hub * 1.1, a * 0.8, 18, 1, "#8b8f93", 0.55);
    M.disc(w * 0.12, 0, hub * 1.15, 10, 1, "#5d6165", 0.3);
  } else M.disc(w * 0.1, 0, a * 0.9, 16, 1, m.barrel);
  if (style === "alloy") {
    // five twin spokes, a little dished
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) {
      const an = (i / 5) * Math.PI * 2 + s * 0.13;
      spoke(M, an, 0.2, 0.065, hub * 0.9, a * 0.95, face - 0.018, face - 0.006, 0.03, C, gloss);
    }
  } else if (style === "steel") {
    // a pressed disc with eight windows, and a plain cap
    const n = 8, holeR0 = a * 0.55, holeR1 = a * 0.78;
    M.paint(C, gloss);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am0 = a0 + 0.12, am1 = a1 - 0.12;
      const x = face - 0.014;
      // the ring outside the windows, the web between them, and the centre
      M.faceTo(at(x, holeR1, a0), at(x, holeR1, a1), at(face - 0.006, a * 0.93, a1), at(face - 0.006, a * 0.93, a0), [1, 0, 0]);
      M.faceTo(at(x, holeR0, a0), at(x, holeR0, am0), at(x, holeR1, am0), at(x, holeR1, a0), [1, 0, 0]);
      M.faceTo(at(x, holeR0, am1), at(x, holeR0, a1), at(x, holeR1, a1), at(x, holeR1, am1), [1, 0, 0]);
      M.faceTo(at(face - 0.004, hub, a0), at(face - 0.004, hub, a1), at(x, holeR0, a1), at(x, holeR0, a0), [1, 0, 0]);
    }
  } else if (style === "truck") {
    // a deep dish with ten round hand-holes (dark), and a big hub with its studs
    const n = 10, x = face - 0.032;
    M.paint(C, gloss);
    M.lathe([[face - 0.008, a * 0.93, C, gloss, 1], [face - 0.02, a * 0.8, C, gloss], [x, a * 0.62, C, gloss], [x, hub, C, gloss, 1]], 20);
    for (let i = 0; i < n; i++) {
      const an = (i / n) * Math.PI * 2;
      const c = at(x + 0.002, a * 0.7, an);
      M.paint("#1d1f21");
      const s = 0.03;
      M.faceTo([c[0] + 0.012, c[1] - s, c[2] - s], [c[0] + 0.012, c[1] + s, c[2] - s], [c[0] + 0.012, c[1] + s, c[2] + s], [c[0] + 0.012, c[1] - s, c[2] + s], [1, 0, 0]);
    }
    M.disc(x + 0.004, 0, hub, 12, 1, "#7d8287", 0.4);
    for (let i = 0; i < 10; i++) {
      const c = at(x + 0.022, hub * 0.75, (i / 10) * Math.PI * 2);
      M.paint("#c4c7ca", 0.6);
      const s = 0.012;
      M.faceTo([c[0], c[1] - s, c[2] - s], [c[0], c[1] + s, c[2] - s], [c[0], c[1] + s, c[2] + s], [c[0], c[1] - s, c[2] + s], [1, 0, 0]);
    }
    M.lathe([[x, hub * 0.55, "#8e9398", 0.4, 1], [x + 0.03, hub * 0.5, "#8e9398", 0.4], [x + 0.034, 0.001, "#8e9398", 0.4]], 10);
  } else if (style === "moto") {
    // five thin spokes, both faces the same
    for (let i = 0; i < 5; i++) spoke(M, (i / 5) * Math.PI * 2, 0.3, 0.08, hub, a * 0.95, face * 0.4, face * 0.2, face * 0.6, C, gloss);
  } else {
    // a desert wheel: six fat spokes, dark, and a bright bead-lock ring round the lip
    for (let i = 0; i < 6; i++) spoke(M, (i / 6) * Math.PI * 2, 0.35, 0.16, hub * 0.9, a * 0.95, face - 0.03, face - 0.008, 0.035, C, gloss);
    M.disc(face + 0.004, a * 0.9, a + 0.012, 18, 1, "#a3a7ab", 0.6);
    for (let i = 0; i < 8; i++) {
      const c = at(face + 0.008, a * 0.955, (i / 8) * Math.PI * 2), s = 0.005;
      M.paint("#d0d3d6", 0.6);
      M.faceTo([c[0], c[1] - s, c[2] - s], [c[0], c[1] + s, c[2] - s], [c[0], c[1] + s, c[2] + s], [c[0], c[1] - s, c[2] + s], [1, 0, 0]);
    }
  }
  if (style !== "truck") {
    // the centre: the hub's face and its nuts
    const hx = style === "moto" ? face * 0.45 : face - 0.012;
    M.lathe([[hx - 0.02, hub, C, gloss, 1], [hx, hub * 0.98, C, gloss], [hx + 0.004, hub * 0.6, C, gloss], [hx + 0.006, 0.001, C, gloss]], 12);
    if (style !== "moto") {
      const nuts = style === "knobby" ? 4 : 5;
      for (let i = 0; i < nuts; i++) {
        const c = at(hx + 0.007, hub * 0.68, (i / nuts) * Math.PI * 2 + 0.3), s = Math.max(0.006, hub * 0.11);
        M.paint("#d6d9dc", 0.7);
        M.faceTo([c[0], c[1] - s, c[2] - s], [c[0], c[1] + s, c[2] - s], [c[0], c[1] + s, c[2] + s], [c[0], c[1] - s, c[2] + s], [1, 0, 0]);
      }
    }
  }
}

function buildNear(style: WheelStyle): THREE.BufferGeometry {
  const m = MAKES[style], M = new Mesher();
  const knobby = style === "knobby", truck = style === "truck";
  const depth = knobby ? 0.032 : style === "moto" ? 0.006 : 0.011;
  const base = truck ? m.r : m.r - depth;
  const prof = tyreProfile(m, base, truck ? 3 : 0);
  M.lathe(prof, knobby ? 18 : 24);
  if (knobby) knobTread(M, m, prof, 14, depth);
  else if (!truck) roadTread(M, m, prof, style === "moto" ? 16 : 20, depth);
  rimNear(M, m, style);
  return M.geometry();
}

/** a few-sided wheel's corners' distance out, for its tread to be as far from its middle as a round one's on average (its flats no more than the tyre's squash short of the ground) */
const round = (r: number, sides: number): number => (2 * r) / (1 + Math.cos(Math.PI / sides));

/** The plain wheel: a dozen sides round, the rim a disc with its spokes painted dark between them. */
function buildMid(style: WheelStyle): THREE.BufferGeometry {
  const m = MAKES[style], M = new Mesher(), w = m.w / 2, a = m.rim, R = round(m.r, 12), face = RIM_FACE * m.w;
  const h = R - a;
  M.lathe([
    [-w * 0.86, a, m.wall, 0, 1], [-w, a + h * 0.55, m.wall], [-w * 0.8, R, m.tyre, 0, 1], [w * 0.8, R, m.tyre, 0, 1],
    [w, a + h * 0.55, m.wall, 0, 1], [w * 0.86, a, m.wall],
  ], 12);
  const spokes = style === "knobby" ? 6 : style === "steel" ? 8 : style === "truck" ? 10 : 5;
  const gloss = style === "alloy" ? 0.7 : 0.4;
  // the rim: a ring, then alternate spoke and gap round the hub
  M.disc(face, a * 0.78, a + 0.004, 12, 1, m.rimCol, gloss);
  for (let i = 0; i < spokes * 2; i++) {
    const a0 = (i / (spokes * 2)) * Math.PI * 2, a1 = ((i + 1) / (spokes * 2)) * Math.PI * 2;
    const gap = i % 2 === 1 && style !== "truck";
    M.paint(gap ? "#2a2c2f" : m.rimCol, gap ? 0 : gloss);
    const x = gap ? face - 0.012 : face;
    M.faceTo(at(x, a * 0.25, a0), at(x, a * 0.25, a1), at(x, a * 0.78, a1), at(x, a * 0.78, a0), [1, 0, 0]);
  }
  M.disc(face + 0.002, 0, a * 0.25, 6, 1, m.rimCol, gloss);
  // (and its back, seen from under the vehicle)
  M.disc(-w * 0.86, 0, a, 12, -1, "#151618");
  return M.geometry();
}

/** The plainest wheel (about 60 triangles), for a still car a long way off: the tyre's tread and shoulders, the rim's face in its colour round a dark hub. */
function buildFar(style: WheelStyle): THREE.BufferGeometry {
  const m = MAKES[style], M = new Mesher(), w = m.w / 2, a = m.rim, R = round(m.r, 8), face = RIM_FACE * m.w;
  M.lathe([[-w * 0.86, a, m.wall, 0, 1], [-w * 0.8, R, m.tyre, 0, 1], [w * 0.8, R, m.tyre, 0, 1], [w * 0.86, a, m.wall]], 8);
  M.disc(face, a * 0.3, a + 0.004, 8, 1, m.rimCol, style === "alloy" ? 0.6 : 0.35);
  M.disc(face - 0.006, 0, a * 0.3, 4, 1, "#2a2c2f");
  return M.geometry();
}

/** A brake caliper: a curved block hugging the disc's edge, above and behind the axle (it doesn't spin). */
function buildCaliper(style: WheelStyle): THREE.BufferGeometry | null {
  const m = MAKES[style];
  if (!m.caliper) return null;
  const M = new Mesher(), a = m.rim, w = m.w / 2;
  M.paint(m.caliper, 0.25);
  const r0 = a * 0.66, r1 = a * 0.86, x0 = -w * 0.15, x1 = w * 0.25;
  const a0 = -Math.PI * 0.42, a1 = -Math.PI * 0.14;
  const steps = 3;
  for (let i = 0; i < steps; i++) {
    const t0 = a0 + ((a1 - a0) * i) / steps, t1 = a0 + ((a1 - a0) * (i + 1)) / steps, tm = (t0 + t1) / 2;
    M.faceTo(at(x1, r0, t0), at(x1, r0, t1), at(x1, r1, t1), at(x1, r1, t0), [1, 0, 0]);
    M.faceTo(at(x0, r1, t0), at(x1, r1, t0), at(x1, r1, t1), at(x0, r1, t1), [0, Math.cos(tm), Math.sin(tm)]);
    M.faceTo(at(x0, r0, t0), at(x0, r0, t1), at(x1, r0, t1), at(x1, r0, t0), [0, -Math.cos(tm), -Math.sin(tm)]);
  }
  for (const [t, s] of [[a0, -1], [a1, 1]] as const) M.faceTo(at(x0, r0, t), at(x1, r0, t), at(x1, r1, t), at(x0, r1, t), [0, -Math.sin(t) * s, Math.cos(t) * s]);
  return M.geometry();
}

const made = new Map<string, THREE.BufferGeometry | null>();

/** The shared shape of a style at a level of detail ("near", "mid", "far", or "caliper": null if it has none). */
export function wheelGeometry(style: WheelStyle, part: "near" | "mid" | "far" | "caliper"): THREE.BufferGeometry | null {
  const key = `${style}/${part}`;
  if (made.has(key)) return made.get(key)!;
  const g = part === "near" ? buildNear(style) : part === "mid" ? buildMid(style) : part === "far" ? buildFar(style) : buildCaliper(style);
  made.set(key, g);
  return g;
}

/** How many triangles a style's wheel has at a level of detail (caliper included in "near"). */
export function wheelTriangles(style: WheelStyle, part: "near" | "mid"): number {
  const t = (g: THREE.BufferGeometry | null) => (g ? g.index!.count / 3 : 0);
  return t(wheelGeometry(style, part)) + (part === "near" ? t(wheelGeometry(style, "caliper")) : 0);
}

// ---- where a wheel is ---------------------------------------------------------------------------

/**
 * The matrix of a wheel (column-major, into `out` at `o`): the vehicle's own matrix `car` (at `co`),
 * then the wheel's place in it (x, y, z), its steering (`steer`, radians, + turns its front
 * towards +x, the vehicle's left), its spin about its axle (`spin`, radians, + rolls it forward),
 * and its size. A wheel on the right is turned round (its outside face to −x) rather than mirrored.
 */
export function wheelMatrix(out: ArrayLike<number> & { [i: number]: number }, o: number, car: ArrayLike<number>, co: number,
  w: WheelSpot, y: number, steer: number, spin: number, roll = true): void {
  const mk = MAKES[w.style];
  const sx = w.width / mk.w, sr = w.radius / mk.r;
  const psi = steer + (w.side < 0 ? Math.PI : 0), th = roll ? (w.side < 0 ? -spin : spin) : 0;
  const cp = Math.cos(psi), sp = Math.sin(psi), ct = Math.cos(th), st = Math.sin(th);
  // the wheel's own axes in the vehicle's frame: R_y(psi) · R_x(th), each scaled
  const l0x = cp * sx, l0y = 0, l0z = -sp * sx;
  const l1x = sp * st * sr, l1y = ct * sr, l1z = cp * st * sr;
  const l2x = sp * ct * sr, l2y = -st * sr, l2z = cp * ct * sr;
  const ax = car[co]!, ay = car[co + 1]!, az = car[co + 2]!;
  const bx = car[co + 4]!, by = car[co + 5]!, bz = car[co + 6]!;
  const cx = car[co + 8]!, cy = car[co + 9]!, cz = car[co + 10]!;
  const set = (k: number, x: number, yy: number, z: number) => {
    out[o + k] = ax * x + bx * yy + cx * z;
    out[o + k + 1] = ay * x + by * yy + cy * z;
    out[o + k + 2] = az * x + bz * yy + cz * z;
  };
  set(0, l0x, l0y, l0z); out[o + 3] = 0;
  set(4, l1x, l1y, l1z); out[o + 7] = 0;
  set(8, l2x, l2y, l2z); out[o + 11] = 0;
  set(12, w.x, y, w.z);
  out[o + 12] += car[co + 12]!; out[o + 13] += car[co + 13]!; out[o + 14] += car[co + 14]!;
  out[o + 15] = 1;
}

/** Wheel spin: the angle a wheel of radius `r` turns through rolling `distance` m, kept within one turn. */
export function rollAngle(angle: number, distance: number, r: number): number {
  const a = angle + distance / r, T = Math.PI * 2;
  return a - Math.floor(a / T) * T;
}

/**
 * The steering a vehicle's front wheels show, from how its heading changed (`turned`, radians, +
 * to its left) over the `distance` it went, for a wheelbase `base` m: the angle of a bicycle on
 * that arc. Limited to `lock`.
 */
export function steerFromArc(turned: number, distance: number, base: number, lock = 0.6): number {
  if (Math.abs(distance) < 1e-4) return 0;
  const a = Math.atan(base * turned / distance);
  return Math.max(-lock, Math.min(lock, a));
}

// ---- drawing many ---------------------------------------------------------------------------------

const rimColours = new Map<WheelStyle, THREE.Color>();
function rimColour(s: WheelStyle): THREE.Color {
  let c = rimColours.get(s);
  if (!c) rimColours.set(s, c = new THREE.Color(MAKES[s].rimCol));
  return c;
}

interface Slot { mesh: THREE.InstancedMesh; n: number; flat: THREE.InstancedBufferAttribute; wide: THREE.InstancedBufferAttribute }

let wheelMat: THREE.MeshStandardMaterial | null = null;
/** the Kit's material, its tyres pressed onto the ground (per instance: `aFlat`, `aWide`) */
function wheelMaterial(): THREE.MeshStandardMaterial {
  return (wheelMat ??= squashed(Kit.material().clone(), Kit.material(), null));
}

/**
 * Every wheel of a set of vehicles, drawn instanced: call `begin`, `add` each wheel, then `end`.
 * (Meshes grow as needed; a style's nothing costs nothing.)
 */
export class WheelBatch {
  private readonly slots = new Map<string, Slot>();
  private readonly material = wheelMaterial();
  /** the fast ones' spokes, blurred (and a rig's: its owner adds them between `begin` and `end`) */
  readonly rims: RimBlur;

  constructor(private readonly scene: THREE.Scene, private readonly name: string) { this.rims = new RimBlur(scene); }

  private slot(style: WheelStyle, part: "near" | "mid" | "far" | "caliper", need: number): Slot | null {
    const key = `${style}/${part}`;
    let s = this.slots.get(key);
    if (s && s.mesh.instanceMatrix.count >= need) return s;
    const g = wheelGeometry(style, part);
    if (!g) return null;
    const size = Math.max(16, need * 2, s ? s.mesh.instanceMatrix.count * 2 : 0);
    // (the shape's own buffers, shared; this batch's own tyres' numbers for each instance)
    const own = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(g.attributes)) own.setAttribute(k, a);
    own.setIndex(g.index);
    own.boundingSphere = g.boundingSphere;
    own.boundingBox = g.boundingBox;
    const flat = new THREE.InstancedBufferAttribute(new Float32Array(size * 4), 4).setUsage(THREE.DynamicDrawUsage), wide = new THREE.InstancedBufferAttribute(new Float32Array(size * 2), 2).setUsage(THREE.DynamicDrawUsage);
    own.setAttribute("aFlat", flat);
    own.setAttribute("aWide", wide);
    const mesh = new THREE.InstancedMesh(own, this.material, size);
    mesh.name = `${this.name} wheels ${key}`;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = part !== "mid" && part !== "far";
    mesh.receiveShadow = true;
    mesh.count = 0;
    if (s) {
      mesh.instanceMatrix.array.set(s.mesh.instanceMatrix.array.subarray(0, s.n * 16));
      mesh.instanceColor.array.set(s.mesh.instanceColor!.array.subarray(0, s.n * 3));
      flat.array.set(s.flat.array.subarray(0, s.n * 4));
      wide.array.set(s.wide.array.subarray(0, s.n * 2));
      this.scene.remove(s.mesh);
      s.mesh.geometry.dispose();
      s.mesh.dispose();
      s.mesh = mesh; s.flat = flat; s.wide = wide;
    } else this.slots.set(key, s = { mesh, n: 0, flat, wide });
    this.scene.add(mesh);
    return s;
  }

  begin(): void {
    for (const s of this.slots.values()) s.n = 0;
    this.rims.begin();
  }

  /**
   * One wheel: its vehicle's matrix (column-major 16, at `co`), where on it, how high its middle is
   * (y, in the vehicle's frame), its steering and spin, `near` for the full wheel (`far` for the
   * plainest, otherwise the plain one), a shade for its rim (1 as made; less for darker), how much its
   * tyre's squashed (m: its middle's drawn that much lower, its tread flat on the ground under it),
   * and how blurred its spokes are (tyreSquash.ts `spokeBlur`).
   */
  add(car: ArrayLike<number>, co: number, w: WheelSpot, y: number, steer: number, spin: number, near: boolean, shade = 1, far = false, squash = STANDING, blur = 0): void {
    const part = near ? "near" : far ? "far" : "mid";
    const s = this.slots.get(`${w.style}/${part}`);
    const slot = s && s.n < s.mesh.instanceMatrix.count ? s : this.slot(w.style, part, (s?.n ?? 0) + 1);
    if (!slot) return;
    const i = slot.n++;
    const mats = slot.mesh.instanceMatrix.array as Float32Array;
    wheelMatrix(mats, i * 16, car, co, w, y - squash, steer, spin);
    // (the ground's plane under it: square to the car's own up, a squashed tyre's radius below its middle)
    const ux = car[co + 4]!, uy = car[co + 5]!, uz = car[co + 6]!, F = slot.flat.array, W = slot.wide.array;
    F[i * 4] = ux; F[i * 4 + 1] = uz; F[i * 4 + 2] = ux * mats[i * 16 + 12]! + uy * mats[i * 16 + 13]! + uz * mats[i * 16 + 14]! - (w.radius - squash); F[i * 4 + 3] = w.radius;
    W[i * 2] = w.width / 2; W[i * 2 + 1] = blur;
    if (blur > 0 && !far) {
      // (its axle out of the car: the wheel's own +x, turned with the steering)
      const o = i * 16, l = 1 / Math.hypot(mats[o]!, mats[o + 1]!, mats[o + 2]!), c = rimColour(w.style);
      this.rims.add(mats[o + 12]!, mats[o + 13]!, mats[o + 14]!, mats[o]! * l, mats[o + 1]! * l, mats[o + 2]! * l, w.width * RIM_FACE, w.radius, blur, c.r * shade, c.g * shade, c.b * shade);
    }
    slot.mesh.instanceColor!.array[i * 3] = shade; slot.mesh.instanceColor!.array[i * 3 + 1] = shade; slot.mesh.instanceColor!.array[i * 3 + 2] = shade;
    if (!near || !MAKES[w.style].caliper) return;
    const c = this.slots.get(`${w.style}/caliper`);
    const cs = c && c.n < c.mesh.instanceMatrix.count ? c : this.slot(w.style, "caliper", (c?.n ?? 0) + 1);
    if (!cs) return;
    const j = cs.n++;
    wheelMatrix(cs.mesh.instanceMatrix.array as Float32Array, j * 16, car, co, w, y - squash, steer, 0, false);
    // (it's nowhere near the ground)
    cs.flat.array[j * 4] = 0; cs.flat.array[j * 4 + 1] = 0; cs.flat.array[j * 4 + 2] = -1e6; cs.flat.array[j * 4 + 3] = w.radius;
    cs.mesh.instanceColor!.array[j * 3] = cs.mesh.instanceColor!.array[j * 3 + 1] = cs.mesh.instanceColor!.array[j * 3 + 2] = 1;
  }

  end(): void {
    this.rims.end();
    for (const s of this.slots.values()) {
      if (s.n || s.mesh.count) { s.mesh.instanceMatrix.needsUpdate = true; s.mesh.instanceColor!.needsUpdate = true; s.flat.needsUpdate = true; s.wide.needsUpdate = true; }
      s.mesh.count = s.n;
      s.mesh.visible = s.n > 0;
    }
  }

  /** triangles drawn now (for a readout) */
  get triangles(): number {
    let t = 0;
    for (const s of this.slots.values()) t += (s.mesh.geometry.index!.count / 3) * s.n;
    return t;
  }

  dispose(): void {
    for (const s of this.slots.values()) { this.scene.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.dispose(); }
    this.slots.clear();
    this.rims.dispose();
  }
}
