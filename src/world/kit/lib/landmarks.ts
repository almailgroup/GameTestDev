import * as THREE from "three";
import { Kit, rng, type Shape } from "../Kit";
import { dhow } from "./props";
import { sparkleRound } from "./malls";
import { flatRoof } from "./roofs";
import { entrance, groundFloor, podiumBlock } from "./street";

/**
 * Kuwait City's landmarks and coastal structures: the Kuwait Towers, the Liberation Tower, Al Hamra,
 * the striped water towers, the Grand Mosque, the National Assembly, Seif Palace, Souq Sharq, the
 * bay causeway and the Corniche. Each is built centred on its frame's origin, ground at y = 0, front to +z.
 */

type V3 = [number, number, number];
type Opt = Shape & { both?: boolean };
type Paint = string | [string, Opt] | null;

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const WARM = "#ffd9a0", COOL = "#cfe6ff", LAMP = "#fff1cf";
const GLASS = "#2c4259", FROND = "#62804a", TRUNK = "#8c7654";

// ---- shared parts ----------------------------------------------------------------------------------

/**
 * A turned shape (a vase, a mushroom, a ball) in flat facets: rings of [radius, height] from the
 * bottom up, `seg` facets round; `paint` gives each facet (i round, j up) its colour, or null for none.
 */
function lathe(k: Kit, x: number, y: number, z: number, prof: [number, number][], seg: number, paint: (i: number, j: number) => Paint): void {
  for (let j = 0; j < prof.length - 1; j++) {
    const [r0, h0] = prof[j]!, [r1, h1] = prof[j + 1]!;
    for (let i = 0; i < seg; i++) {
      const p = paint(i, j);
      if (!p) continue;
      const [col, o] = typeof p === "string" ? [p, undefined] : p;
      const a = (i / seg) * TAU, b = ((i + 1) / seg) * TAU, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const A: V3 = [x + r0 * ca, y + h0, z + r0 * sa], B: V3 = [x + r0 * cb, y + h0, z + r0 * sb];
      const C: V3 = [x + r1 * cb, y + h1, z + r1 * sb], D: V3 = [x + r1 * ca, y + h1, z + r1 * sa];
      if (r0 < 1e-3) k.tri(A, D, C, col, o);
      else if (r1 < 1e-3) k.tri(A, D, B, col, o);
      else k.quad(A, D, C, B, col, o);
    }
  }
}

/**
 * A stack of smooth round tubes through rings of [height, radius, colour, shape]; each ring's colour
 * paints the tube above it. A ring barely above the last makes a flat ledge or soffit.
 */
function stack(k: Kit, x: number, y: number, z: number, rings: [number, number, string?, Shape?][], seg: number): void {
  for (let i = 0; i < rings.length - 1; i++) {
    const [h0, r0, col, o] = rings[i]!, [h1, r1] = rings[i + 1]!;
    if (col) k.cyl(x, y + h0, z, r0, Math.max(0.02, h1 - h0), col, { ...o, top: r1, seg, caps: false, smooth: true });
  }
}

/** A flat round disc, facing up (or `down`). */
function disc(k: Kit, x: number, y: number, z: number, r: number, seg: number, col: string, o?: Shape & { down?: boolean }): void {
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * TAU, b = ((i + 1) / seg) * TAU;
    const p: V3 = [x + Math.cos(a) * r, y, z + Math.sin(a) * r], q: V3 = [x + Math.cos(b) * r, y, z + Math.sin(b) * r];
    if (o?.down) k.tri([x, y, z], p, q, col, o); else k.tri([x, y, z], q, p, col, o);
  }
}

/** A square column, tapering from `w0` across at the bottom to `w1` at the top (sides only). */
function column(k: Kit, x: number, z: number, y0: number, y1: number, w0: number, w1: number, col: string, o?: Shape, d0 = w0, d1 = w1): void {
  const c = (sx: number, sz: number, top: boolean): V3 => [x + sx * (top ? w1 : w0) / 2, top ? y1 : y0, z + sz * (top ? d1 : d0) / 2];
  k.quad(c(-1, 1, false), c(1, 1, false), c(1, 1, true), c(-1, 1, true), col, o);
  k.quad(c(1, -1, false), c(-1, -1, false), c(-1, -1, true), c(1, -1, true), col, o);
  k.quad(c(1, 1, false), c(1, -1, false), c(1, -1, true), c(1, 1, true), col, o);
  k.quad(c(-1, -1, false), c(-1, 1, false), c(-1, 1, true), c(-1, -1, true), col, o);
}

/** An upright flat panel facing +z: centre x, base y, z; width, height. */
function panel(k: Kit, x: number, y: number, z: number, w: number, h: number, col: string, o?: Opt): void {
  k.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], col, o);
}

/** A flat panel lying face up: centre x, y, centre z; width, depth. */
function slab(k: Kit, x: number, y: number, z: number, w: number, d: number, col: string, o?: Opt): void {
  k.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], col, o);
}

/** The paved ground a place stands on, w by d about the frame's middle, its edge going down into the ground however that falls away. */
function plot(k: Kit, w: number, d: number, y: number, col: string): void {
  slab(k, 0, y, 0, w, d, col);
  for (const [a, b] of [[[-1, 1], [1, 1]], [[1, 1], [1, -1]], [[1, -1], [-1, -1]], [[-1, -1], [-1, 1]]] as const) {
    const p = [a[0] * w / 2, a[1] * d / 2] as const, q = [b[0] * w / 2, b[1] * d / 2] as const;
    k.quad([p[0], y - 1.3, p[1]], [q[0], y - 1.3, q[1]], [q[0], y, q[1]], [p[0], y, p[1]], "#b7ae9b");
  }
}

/** Frames on the four outer faces of a block (centre x, z; w by d): in each, x runs along the wall and +z points out. */
function faces(k: Kit, x: number, z: number, w: number, d: number, each: (len: number, side: number) => void): void {
  k.place(x, 0, z + d / 2, 0, () => each(w, 0));
  k.place(x + w / 2, 0, z, Math.PI / 2, () => each(d, 1));
  k.place(x, 0, z - d / 2, Math.PI, () => each(w, 2));
  k.place(x - w / 2, 0, z, -Math.PI / 2, () => each(d, 3));
}

/** A round thing's solid, near enough: three square blocks, each turned a twelfth from the last. */
function roundSolid(k: Kit, x: number, z: number, r: number, y0: number, y1: number): void {
  for (let i = 0; i < 3; i++) k.solid(x, z, r * 1.5, r * 1.5, y0, y1, i * Math.PI / 6);
}

/** A date palm (or, close by, a fan palm: `kind`), `h` to its crown. */
function palm(k: Kit, x: number, z: number, h: number, rnd: () => number, fronds = 6, kind: "date" | "fan" = "date"): void {
  k.tree(kind, x, z, h, fronds, () => palmShape(k, x, z, h, rnd, fronds));
}

function palmShape(k: Kit, x: number, z: number, h: number, rnd: () => number, fronds: number): void {
  const tx = x + (rnd() - 0.5) * 0.9, tz = z + (rnd() - 0.5) * 0.9, a0 = rnd() * TAU;
  k.beam(x, 0, z, tx, h, tz, 0.42, TRUNK);
  for (let i = 0; i < fronds; i++) {
    const a = a0 + (i / fronds) * TAU + (rnd() - 0.5) * 0.4, c = Math.cos(a), s = Math.sin(a), r = 3.1 + rnd() * 0.9;
    const m: V3 = [tx + c * r * 0.5, h + 0.8, tz + s * r * 0.5], hw = 0.5;
    const l: V3 = [m[0] - s * hw, m[1], m[2] + c * hw], rr: V3 = [m[0] + s * hw, m[1], m[2] - c * hw];
    k.quad([tx - s * 0.2, h, tz + c * 0.2], [tx + s * 0.2, h, tz - c * 0.2], rr, l, i % 2 ? FROND : "#6f8a50", { both: true });
    k.tri(l, rr, [tx + c * r, h - 0.7 - rnd() * 0.8, tz + s * r], i % 2 ? FROND : "#6f8a50", { both: true });
  }
  for (let i = 0; i < 3; i++) {
    const a = a0 + 0.5 + i * TAU / 3, c = Math.cos(a), s = Math.sin(a);
    k.tri([tx - s * 0.35, h, tz + c * 0.35], [tx + s * 0.35, h, tz - c * 0.35], [tx + c * 1.5, h + 2.1, tz + s * 1.5], "#7a9457", { both: true });
  }
}

/** A lamp column with one or two lanterns. */
function lampPost(k: Kit, x: number, z: number, h: number, two = true, col = "#6b7075"): void {
  k.beam(x, 0, z, x, h, z, 0.16, col);
  if (two) { k.box(x - 0.55, h - 0.25, z, 0.5, 0.3, 0.5, LAMP, { night: 1 }); k.box(x + 0.55, h - 0.25, z, 0.5, 0.3, 0.5, LAMP, { night: 1 }); }
  else k.box(x, h, z, 0.55, 0.45, 0.55, LAMP, { night: 1 });
}

/** A flagpole flying the flag of Kuwait, waving downwind (the flag layer draws it). */
function flagpole(k: Kit, x: number, z: number, h: number): void {
  k.beam(x, 0, z, x, h, z, 0.18, "#d5d8da");
  k.flag(x, h - 0.15, z, 3.6, 0.1);
}

/** A crescent, horns up, standing on (x, y, z) and seen from +z and -z. */
function crescent(k: Kit, x: number, y: number, z: number, r: number, col: string, o?: Shape): void {
  const pt = (t: number, inner: boolean): V3 => {
    const a = (190 + 160 * t) * DEG, rr = inner ? r * (0.94 - 0.4 * Math.sin(Math.PI * t)) : r;
    return [x + Math.cos(a) * rr, y + r + Math.sin(a) * rr, z];
  };
  for (let i = 0; i < 5; i++) k.quad(pt(i / 5, false), pt((i + 1) / 5, false), pt((i + 1) / 5, true), pt(i / 5, true), col, { ...o, both: true });
}

/**
 * An arcade front along x (centred on the frame), facing +z: piers and pointed arches up to `h`,
 * and on the wall `back` metres behind it a door under a lit fanlight in every bay.
 */
function arcade(k: Kit, len: number, h: number, bays: number, back: number, stone: string, o: { door?: string; glow?: number; pier?: number } = {}): void {
  const bw = len / bays, pw = o.pier ?? 0.9, hs = h * 0.56, ha = h - 0.45, both = { both: true };
  for (let i = 0; i <= bays; i++) column(k, -len / 2 + i * bw, -pw / 2, 0, h, pw, pw, stone);
  for (let i = 0; i < bays; i++) {
    const xl = -len / 2 + i * bw + pw / 2, xr = xl + bw - pw, xm = (xl + xr) / 2, q = (xr - xl) * 0.17, hq = hs + (ha - hs) * 0.66;
    k.quad([xl, hs, 0], [xl + q, hq, 0], [xl + q, h, 0], [xl, h, 0], stone, both);
    k.quad([xl + q, hq, 0], [xm, ha, 0], [xm, h, 0], [xl + q, h, 0], stone, both);
    k.quad([xr, hs, 0], [xr, h, 0], [xr - q, h, 0], [xr - q, hq, 0], stone, both);
    k.quad([xr - q, hq, 0], [xr - q, h, 0], [xm, h, 0], [xm, ha, 0], stone, both);
    if (!o.door) continue;
    const dw = Math.min(2.6, (xr - xl) * 0.6), dh = Math.min(hs * 0.82, 4.6), zb = -back + 0.06;
    panel(k, xm, 0, zb, dw, dh, o.door);
    k.tri([xm - dw / 2, dh + 0.15, zb], [xm + dw / 2, dh + 0.15, zb], [xm, dh + 0.15 + dw * 0.75, zb], WARM, { night: o.glow ?? 0.6 });
  }
}

/** A row of square battlements along x (centred), their feet at y, as thin upright slabs. */
function crenels(k: Kit, len: number, y: number, z: number, col: string, size = 1): void {
  const n = Math.max(1, Math.round(len / (size * 2.2))), p = len / n;
  for (let i = 0; i < n; i++) panel(k, -len / 2 + (i + 0.5) * p, y, z, p * 0.5, Math.min(1, size * 0.9), col, { both: true });
}

// ---- the Kuwait Towers -----------------------------------------------------------------------------

// (the spheres' enamelled steel discs: eight shades of blue, green and grey, as the towers have them)
const MOSAIC = ["#14356b", "#1d4d8f", "#2662a3", "#2b7d9b", "#3b8f8c", "#5aa3a8", "#94b8bd", "#d3dde0"];
const _mc = new THREE.Color();

/**
 * A sphere clad in painted steel discs in spiralling bands of blues, greens and greys (smoothly
 * shaded, each panel one disc's colour); `bands` are rows of windows (lit after dark), `glow` how
 * much the floodlights light its discs at night.
 */
function mosaicBall(k: Kit, x: number, y: number, z: number, r: number, lon: number, lat: number, rnd: () => number, bands: number[] = [], glow = 0.16): void {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], fx: number[] = [], idx: number[] = [];
  const at = (i: number, j: number): V3 => { const t = -Math.PI / 2 + Math.PI * j / lat, a = (i / lon) * TAU; return [Math.cos(t) * Math.cos(a), Math.sin(t), Math.cos(t) * Math.sin(a)]; };
  for (let j = 0; j < lat; j++) for (let i = 0; i < lon; i++) {
    let c: string, g: number, gl: number;
    if (bands.includes(j)) { c = i % 4 === 3 ? "#9db9d6" : COOL; g = 0.32; gl = 0.6; }
    else {
      // (two spirals winding round it, crossing: each disc the shade its place on them gives, a few out of turn)
      const u = i / lon, v = j / lat, s1 = Math.floor((u * 3 + v * 2.2) * 8), s2 = Math.floor((u * 3 - v * 2.2) * 8 + 64);
      c = MOSAIC[rnd() < 0.18 ? Math.floor(rnd() * 8) : (s1 % 2 ? s1 % 8 : (s2 + 3) % 8)]!; g = glow * 0.5; gl = 0.5;
    }
    _mc.set(c);
    const n0 = pos.length / 3;
    for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as const) {
      const d = at(a, b);
      pos.push(x + d[0] * r, y + d[1] * r, z + d[2] * r); nor.push(...d); col.push(_mc.r, _mc.g, _mc.b); fx.push(g, gl);
    }
    idx.push(n0, n0 + 3, n0 + 2, n0, n0 + 2, n0 + 1);
  }
  k.mesh(pos, nor, col, fx, idx);
}

/**
 * The three Kuwait Towers (VBB / Malene Bjørn, 1979) on their round plaza: the main tower, 187 m, with
 * the restaurant sphere (32 m across, centred 82 m up) and the turning viewing sphere (20 m, at 123 m)
 * at the origin; the water tower, 147 m, with one sphere at (-38, 14); the bare floodlight needle,
 * 113 m, at (22, 30). At six tenths, like the rest of the skyline.
 */
export function kuwaitTowers(k: Kit): void {
  const rnd = rng(1979), shaft = "#f1f0ea", fl: Shape = { night: 0.25 }, S = 0.6;
  const R1 = 16.2 * S, Y1 = 82 * S, R2 = 10 * S, Y2 = 123 * S, H = 187 * S;
  const RW = 14.4 * S, YW = 73 * S, HW = 147 * S, HN = 113 * S;
  k.lod(0);
  disc(k, 0, 0.17, 0, 55, 44, "#a3ab80");
  disc(k, 0, 0.34, 0, 38, 40, "#e2d8c0");
  roundSolid(k, 0, 0, 55, 0, 0.17);
  roundSolid(k, 0, 0, 38, 0.17, 0.34);

  // the main tower: a tapering shaft through the restaurant sphere, the viewing sphere and the spire
  stack(k, 0, 0, 0, [[0, 7.2, shaft, fl], [8, 4.9, shaft, fl], [Y1 - R1 * 0.9, 3.7]], 26);
  stack(k, 0, 0, 0, [[Y1 + R1 * 0.9, 3.4, shaft, fl], [Y2 - R2 * 0.9, 3.0]], 26);
  stack(k, 0, 0, 0, [[Y2 + R2 * 0.85, 2.5, shaft, fl], [Y2 + 14, 1.3, shaft, fl], [H, 0.15]], 26);
  mosaicBall(k, 0, Y1, 0, R1, 24, 12, rnd, [6]);
  mosaicBall(k, 0, Y2, 0, R2, 18, 10, rnd, [5]);
  k.beacon(0, H + 0.4, 0);
  k.beacon(0, Y2 + 14, 1.4, 2.6);
  k.solid(0, 0, 11, 11, 0, Y1);
  // (after dark the spheres glow in the city's colours, shifting slowly, floodlit warm from below)
  k.halo(0, Y1, 0, R1 * 4.2, "#7fc0e0", 0.55, true);
  k.halo(0, Y2, 0, R2 * 4.2, "#9fd0ec", 0.55, true);
  k.halo(0, Y1 - R1 * 0.85, 0, R1 * 2.6, "#ffcf8a", 0.4);
  k.halo(0, Y2 - R2 * 0.85, 0, R2 * 2.6, "#ffcf8a", 0.35);

  // the water tower
  stack(k, -38, 0, 14, [[0, 6.4, shaft, fl], [8, 4.4, shaft, fl], [YW - RW * 0.9, 3.4]], 26);
  stack(k, -38, 0, 14, [[YW + RW * 0.9, 3.1, shaft, fl], [YW + 30, 1.5, shaft, fl], [HW, 0.15]], 26);
  mosaicBall(k, -38, YW, 14, RW, 24, 12, rnd);
  k.solid(-38, 14, 9.5, 9.5, 0, YW);
  k.beacon(-38, HW + 0.4, 14);
  k.halo(-38, YW, 14, RW * 4.2, "#7fc0e0", 0.5, true);
  k.halo(-38, YW - RW * 0.85, 14, RW * 2.6, "#ffcf8a", 0.35);

  // the needle that floodlights the other two
  stack(k, 22, 0, 30, [[0, 4.4, shaft, fl], [6, 3.2, shaft, fl], [HN * 0.55, 1.9, shaft, fl], [HN, 0.2]], 20);
  k.solid(22, 30, 7, 7, 0, 40);
  k.beacon(22, HN + 0.3, 30);

  k.lod(1);
  mosaicBall(k, 0, Y1, 0, R1 + 0.12, 56, 28, rnd, [14]);
  mosaicBall(k, 0, Y2, 0, R2 + 0.1, 40, 20, rnd, [10, 11]);
  mosaicBall(k, -38, YW, 14, RW + 0.12, 56, 28, rnd);
  // (after dark a ring of light round each sphere's waist: the restaurant's and the viewing deck's)
  stack(k, 0, Y1 + 0.6, 0, [[0, R1 + 0.45, "#d8f0ff", { crown: 0.9, shift: true }], [0.5, R1 + 0.45]], 24);
  stack(k, 0, Y2 + 0.4, 0, [[0, R2 + 0.4, "#d8f0ff", { crown: 0.9, shift: true }], [0.4, R2 + 0.4]], 20);
  stack(k, -38, YW + 0.6, 14, [[0, RW + 0.45, "#d8f0ff", { crown: 0.9, shift: true }], [0.5, RW + 0.45]], 24);
  for (const [h, r] of [[20, 2.75], [31, 2.3], [41, 1.9]] as const) stack(k, 22, h, 30, [[0, r, "#8d9296"], [0.05, r + 1.3, LAMP, { night: 1 }], [0.9, r + 1.3, "#8d9296"], [0.95, r]], 16);
  // the plaza's steps, the entrance pavilion, paths and palms
  // (the lawn's kerb goes down into the ground, which falls away to the road)
  stack(k, 0, -1.2, 0, [[0, 55, "#cfc5ad"], [1.37, 55]], 44);
  stack(k, 0, 0.17, 0, [[0, 38, "#cfc5ad"], [0.17, 38]], 40);
  lathe(k, 0, 0.34, 0, [[12.5, 0], [12.5, 4.2]], 32, i => i % 4 === 3 ? "#e9e4d6" : rnd() < 0.5 ? [COOL, { night: 0.6, gloss: 0.6 }] : [GLASS, { gloss: 0.8 }]);
  stack(k, 0, 4.54, 0, [[0, 12.5, "#f1f0ea"], [0.05, 13.4, "#f1f0ea"], [0.6, 13.4, "#d9d5c8"], [0.65, 5]], 32);
  for (let i = 0; i < 4; i++) k.place(0, 0, 0, i * TAU / 4 + 0.5, () => slab(k, 0, 0.2, 46.5, 5, 17, "#e2d8c0"));
  for (let i = 0; i < 10; i++) { const a = i * TAU / 10 + 0.2; palm(k, Math.cos(a) * 47, Math.sin(a) * 47, 7 + rnd() * 3, rnd, 5); }
  k.lod(2);
  for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + 0.6; lampPost(k, Math.cos(a) * 36, Math.sin(a) * 36, 5.5, false); }
}

// ---- the Liberation Tower --------------------------------------------------------------------------

/**
 * The Liberation Tower (1996), 372 m to the tip of its mast: a fluted concrete shaft tapering up from
 * a round two-tier base building to the pod 252 to 297 m up (a flat saucer, the ribbed drum of the
 * restaurant and viewing decks, a blue-grey dome and a small gold lantern), then a concrete stem and
 * a red-and-white antenna mast. At six tenths, like the rest of the skyline. After dark the flutes'
 * edges and the drum glow, and beacons blink on the saucer and the mast.
 */
export function liberationTower(k: Kit): void {
  const rnd = rng(1996), conc = "#dcd8cb", ribc = "#c9c4b4", roofc = "#c9c6bb", fl: Shape = { night: 0.14 };
  const lit: Shape = { night: 0.65, gloss: 0.6 }, H = 372 * 0.6, P0 = 151, F = 8;
  k.lod(0);
  // the round base building, in two tiers
  stack(k, 0, 0, 0, [[0, 22, "#e7e0cf"], [7, 22, roofc], [7.05, 14, "#e7e0cf"], [14, 13.4, roofc], [14.05, 9]], 12);
  // the shaft: eight flutes between eight ribs, tapering from 9 m round to 6 under the pod
  const shaftR = (y: number) => 8.2 - 3.3 * (y - 14) / (P0 - 14);
  for (let i = 0; i < F; i++) {
    const a = i * TAU / F, c = Math.cos(a), s2 = Math.sin(a);
    // (a rib: a narrow fin standing proud of the core)
    k.beam(c * shaftR(14), 14, s2 * shaftR(14), c * shaftR(P0), P0, s2 * shaftR(P0), 1.9, ribc, fl);
  }
  stack(k, 0, 0, 0, [[14, 7.6, conc, fl], [P0, 4.3]], 16);
  // the pod: saucer, ribbed drum, white ring, dome, lantern
  stack(k, 0, 0, 0, [
    [P0 - 6, 4.6, conc], [P0, 13.2, "#e9e7df"], [P0 + 2.6, 13.2, "#e9e7df"], [P0 + 2.65, 8.6, "#c2b48c", lit],
    [P0 + 4, 9.2, "#c2b48c", lit], [P0 + 15, 9.0, "#f1f0ea"], [P0 + 16.4, 9.6, "#f1f0ea"], [P0 + 16.45, 8.8, "#5d7590", { gloss: 0.5 }],
    [P0 + 19, 7.6, "#5d7590", { gloss: 0.5 }], [P0 + 21.5, 4.4, "#cdb36b", { gloss: 0.7 }], [P0 + 22, 2.4, "#cdb36b", { gloss: 0.7 }], [P0 + 26.5, 2.1, conc, fl], [P0 + 27, 2.3],
  ], 16);
  // the stem and the mast
  stack(k, 0, 0, 0, [[P0 + 27, 2.3, conc, fl], [P0 + 44, 1.6, "#d23b2c"], [P0 + 52, 1.2, "#f1f0ea"], [P0 + 60, 0.9, "#d23b2c"], [P0 + 66, 0.6, "#f1f0ea"], [H, 0.25]], 6);
  k.beacon(0, H + 0.4, 0);
  for (let i = 0; i < 4; i++) { const c = Math.cos(i * TAU / 4 + 0.4), s2 = Math.sin(i * TAU / 4 + 0.4); k.beacon(c * 13, P0 + 3.1, s2 * 13, 2.6); }
  k.beacon(0, P0 + 52, 1.35, 2.6);
  // (the drum lights by the clock: a band of amber and a cool ring round the saucer's rim)
  stack(k, 0, 0, 0, [[P0 + 0.6, 13.3, "#dff1ff", { crown: 1, shift: true }], [P0 + 1.3, 13.3]], 16);
  stack(k, 0, 0, 0, [[P0 + 14.2, 9.06, "#ffd59a", { crown: 0.85 }], [P0 + 14.9, 9.06]], 16);
  k.halo(0, P0 + 9, 0, 46, "#a9d4ff", 0.55, true);
  k.halo(0, P0 + 24, 0, 14, "#ffd38a", 0.55);
  roundSolid(k, 0, 0, 22, 0, 7);
  roundSolid(k, 0, 0, 14, 7, 14);
  k.solid(0, 0, 13, 13, 14, P0);
  // (the sparkle: white strobes up the fluted shaft and round the pod, in the night's bursts)
  sparkleRound(k, 0, 0, y => shaftR(y) + 0.8, 16, P0 - 8, 300, 3720);
  sparkleRound(k, 0, 0, () => 9.4, P0 + 3, P0 + 15, 60, 3721);

  k.lod(1);
  // the flutes' lit edges, up the whole shaft (lit by the clock)
  for (let i = 0; i < F; i++) {
    const a = i * TAU / F + TAU / (2 * F), c = Math.cos(a), s2 = Math.sin(a), r0 = 7.75, r1 = 4.45;
    k.beam(c * r0, 16, s2 * r0, c * r1, P0 - 7, s2 * r1, 0.35, "#e8f3ff", { crown: 0.75 });
  }
  // the drum's ribs, struts under the saucer, antenna galleries on the mast
  for (let i = 0; i < 24; i++) { const c = Math.cos(i * TAU / 24), s2 = Math.sin(i * TAU / 24); k.beam(c * 9.35, P0 + 3, s2 * 9.35, c * 9.2, P0 + 15, s2 * 9.2, 0.45, "#e9e7df"); }
  for (let i = 0; i < 16; i++) { const c = Math.cos(i * TAU / 16), s2 = Math.sin(i * TAU / 16); k.beam(c * 4.8, P0 - 9, s2 * 4.8, c * 12.5, P0 - 0.2, s2 * 12.5, 0.5, "#c4bfb0"); }
  for (const [h, r] of [[P0 + 30, 2.6], [P0 + 40, 2.1]] as const) stack(k, 0, h, 0, [[0, r, "#9aa0a4"], [0.05, r + 1.4, "#b9bec2"], [1.2, r + 1.4, "#9aa0a4"], [1.25, r]], 8);
  // windows of the base building
  groundFloor(k, Array.from({ length: 12 }, (_, i) => [Math.cos(i * TAU / 12) * 22, Math.sin(i * TAU / 12) * 22] as [number, number]), { h: 6, stone: "#b3a88f", metal: "#cfc6b0", doors: false });
  lathe(k, 0, 0, 0, [[14.3, 8.4], [13.7, 12.8]], 24, i => i % 2 ? null : rnd() < 0.4 ? [WARM, { night: 0.55 }] : [GLASS, { gloss: 0.8 }]);
  k.box(0, 0, 23.5, 12, 5.4, 3, "#e7e0cf");
  k.place(0, 0, 24.9, 0, () => entrance(k, 8, "#b9ae95", 4.6));
  k.lod(2);
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6 + 0.3, h = P0 + (i % 2 ? 31 : 41), r = i % 2 ? 4.3 : 3.8;
    k.place(Math.cos(a) * r, h, Math.sin(a) * r, Math.PI / 2 - a, () => k.cyl(0, 1.1, 0, 1.1, 0.5, "#f1f0ea", { axis: "z", seg: 8 }));
  }
}

// ---- Al Hamra --------------------------------------------------------------------------------------

/** A stretch of a four-sided face, `off` proud of it: u across (0 … 1), v up. */
function patch(a: V3, b: V3, c: V3, d: V3, u0: number, u1: number, v0: number, v1: number, off: number): [V3, V3, V3, V3] {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = (Math.hypot(nx, ny, nz) || 1) / off;
  nx /= l; ny /= l; nz /= l;
  const at = (u: number, v: number): V3 => [0, 1, 2].map(i => (a[i]! * (1 - u) + b[i]! * u) * (1 - v) + (d[i]! * (1 - u) + c[i]! * u) * v + [nx, ny, nz][i]!) as V3;
  return [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
}

/**
 * Al Hamra Tower (SOM, 2011), 413 m, at six tenths like the rest of the skyline: a glass tower with
 * a quarter of its plan cut away, the cut turning a quarter-turn anticlockwise from the south-west at
 * the foot to the south-east at the top, between two flared limestone walls that rise to a sloping
 * peak. Its podium (the Al Hamra mall) lies behind and to the right. After dark LEDs trace the sloping
 * top's rim and the stone wings' edges up the top floors.
 */
export function alHamra(k: Kit): void {
  const H = 413 * 0.6, R = 18.5, C = 6.4, N = 32, I0 = 26, Y0 = 0.82 * H, Q = Math.PI / 2, E = 7 * DEG;
  const rnd = rng(2011), stone = "#eadfc5", stone2 = "#dfd3b6";
  const top = (x: number, z: number) => H + 0.62 * (z - R) + 0.3 * x;
  const yAt = (i: number, x: number, z: number) => i <= I0 ? (i / I0) * Y0 : Y0 + (top(x, z) - Y0) * ((i - I0) / (N - I0));
  /** a point of a square ring `half` across at angle a (0: front, turning anticlockwise seen from above), on level i */
  const sq = (half: number, a: number, i: number): V3 => {
    const s = Math.sin(a), c = Math.cos(a), m = half / Math.max(Math.abs(s), Math.abs(c));
    return [s * m, yAt(i, s * m, c * m), c * m];
  };
  const cut = (i: number) => (-45 + 90 * i / N) * DEG;
  const flare = (i: number) => R * (1 + 0.15 * (1 - i / N) ** 2);
  /** the faces of a square ring between two angles, which differ at the bottom (b) and top (t) of level i */
  const skin = (half: number, i: number, b0: number, b1: number, t0: number, t1: number, face: (pts: V3[]) => void) => {
    for (let p = Math.floor((Math.min(b0, t0) - Q / 2) / Q); ; p++) {
      const p0 = Q / 2 + p * Q, p1 = p0 + Q;
      if (p0 >= Math.max(b1, t1)) break;
      const cl = (v: number) => Math.min(p1, Math.max(p0, v));
      const u0 = cl(b0), u1 = cl(b1), v0 = cl(t0), v1 = cl(t1);
      if (u1 - u0 < 1e-4 && v1 - v0 < 1e-4) continue;
      if (u1 - u0 < 1e-4) face([sq(half, u0, i), sq(half, v1, i + 1), sq(half, v0, i + 1)]);
      else if (v1 - v0 < 1e-4) face([sq(half, u0, i), sq(half, u1, i), sq(half, v0, i + 1)]);
      else face([sq(half, u0, i), sq(half, u1, i), sq(half, v1, i + 1), sq(half, v0, i + 1)]);
    }
  };
  const draw = (pts: V3[], col: string, o?: Opt) => pts.length === 4 ? k.quad(pts[0]!, pts[1]!, pts[2]!, pts[3]!, col, o) : k.tri(pts[0]!, pts[1]!, pts[2]!, col, o);
  const slit = (q: V3[], u: number, lit: boolean) => {
    k.lod(1);
    const [a, b, c, d] = patch(q[0]!, q[1]!, q[2]!, q[3]!, u, u + 0.025, 0.3, 0.72, 0.07);
    k.quad(a, b, c, d, lit ? WARM : "#4a5560", lit ? { night: 0.55 } : undefined);
    k.lod(0);
  };

  k.lod(0);
  for (let i = 0; i < N; i++) {
    const lo0 = cut(i) + Q / 2, lo1 = cut(i + 1) + Q / 2, hi0 = lo0 + 3 * Q, hi1 = lo1 + 3 * Q;
    const crown = i >= N - 3, glow = crown ? 0 : rnd() < 0.16 ? 0.2 : 0;
    const glass = crown ? "#b4d0e3" : i % 2 ? "#7f9fb7" : "#8aa9bf";
    // the glass, with its floor bands and a few lit floors (the top floors lit by the clock)
    skin(R, i, lo0 + E, hi0 - E, lo1 + E, hi1 - E, pts => {
      draw(pts, glass, crown ? { gloss: 0.6, crown: 0.16 } : { gloss: 0.6, night: glow });
      if (pts.length < 4) return;
      k.lod(1);
      for (let b = 0; b < 3; b++) {
        const [a1, b1, c1, d1] = patch(pts[0]!, pts[1]!, pts[2]!, pts[3]!, 0, 1, b / 3, b / 3 + 0.07, 0.06);
        k.quad(a1, b1, c1, d1, "#c3cfd6");
        if (rnd() < 0.15 && !crown) {
          const u = rnd() * 0.5, [a2, b2, c2, d2] = patch(pts[0]!, pts[1]!, pts[2]!, pts[3]!, u, u + 0.3 + rnd() * 0.2, b / 3 + 0.09, b / 3 + 0.3, 0.05);
          k.quad(a2, b2, c2, d2, rnd() < 0.6 ? COOL : WARM, { night: 0.55 });
        }
      }
      k.lod(0);
    });
    // the stone ends of the two wings, the cut walls and the core between them
    const fl0 = flare(i), fl1 = flare(i + 1);
    k.quad(sq(fl0, lo0, i), sq(R, lo0 + E, i), sq(R, lo1 + E, i + 1), sq(fl1, lo1, i + 1), stone);
    k.quad(sq(R, hi0 - E, i), sq(fl0, hi0, i), sq(fl1, hi1, i + 1), sq(R, hi1 - E, i + 1), stone);
    const wa: V3[] = [sq(C, lo0, i), sq(fl0, lo0, i), sq(fl1, lo1, i + 1), sq(C, lo1, i + 1)];
    const wb: V3[] = [sq(fl0, hi0, i), sq(C, hi0, i), sq(C, hi1, i + 1), sq(fl1, hi1, i + 1)];
    draw(wa, stone2, { night: 0.1 });
    draw(wb, stone2, { night: 0.1 });
    if (i < N - 2) { slit(wa, 0.25 + rnd() * 0.5, rnd() < 0.25); slit(wb, 0.25 + rnd() * 0.5, rnd() < 0.25); }
    skin(C, i, hi0 - TAU, lo0, hi1 - TAU, lo1, pts => {
      draw(pts, stone);
      if (pts.length === 4 && i < N - 1) slit(pts, 0.2 + rnd() * 0.6, rnd() < 0.25);
    });
  }
  // (the sparkle: white strobes over the glass of the two wings, in the night's bursts)
  { const sp = rng(4130);
    for (let m = 0; m < 520; m++) {
      const li = sp() * (N - 3), lo = cut(li) + Q / 2 + E, hi = lo + 3 * Q - 2 * E;
      const p = sq(R + 0.5, lo + (hi - lo) * sp(), li);
      k.sparkle(p[0], p[1], p[2]);
    } }
  // the sloping roof
  const lo = cut(N) + Q / 2, hi = lo + 3 * Q, mid: V3 = [0, top(0, 0), 0];
  k.tri(mid, sq(R, lo, N), sq(R, lo + E, N), stone);
  k.tri(mid, sq(R, hi - E, N), sq(R, hi, N), stone);
  skin(R, N - 1, lo + E, hi - E, lo + E, hi - E, pts => k.tri(mid, pts[3]!, pts[2]!, "#b9c1c4"));
  skin(C, N - 1, hi - TAU, lo, hi - TAU, lo, pts => k.tri(mid, pts[3]!, pts[2]!, stone));
  // the LEDs round the sloping top's rim, and up the wings' edges over the top floors
  const rim: number[] = [lo + E];
  for (let p = Math.ceil((lo + E - Q / 2) / Q); Q / 2 + p * Q < hi - E; p++) rim.push(Q / 2 + p * Q);
  rim.push(hi - E);
  for (let i = 0; i < rim.length - 1; i++) {
    const a = sq(R + 0.2, rim[i]!, N), b = sq(R + 0.2, rim[i + 1]!, N);
    k.beam(a[0], a[1] + 0.2, a[2], b[0], b[1] + 0.2, b[2], 0.45, "#eef6ff", { crown: 1, shift: true });
  }
  for (const [ang, j] of [[lo + E, 0], [hi - E, 0], [lo, 1], [hi, 1]] as const) {
    for (let i = N - 6; i < N; i++) {
      const r = j ? flare(i) + 0.2 : R + 0.2, r1 = j ? flare(i + 1) + 0.2 : R + 0.2;
      const a = sq(r, ang + cut(i) - cut(N), i), b = sq(r1, ang + cut(i + 1) - cut(N), i + 1);
      k.beam(a[0], a[1], a[2], b[0], b[1], b[2], 0.35, "#eef6ff", { crown: 0.4 + 0.6 * (i - N + 7) / 6 });
    }
  }
  const peak = sq(R, lo, N);
  k.beacon(peak[0], peak[1] + 0.4, peak[2]);
  const back = sq(R, hi, N);
  k.beacon(back[0], back[1] + 0.4, back[2], 2.6);
  k.halo(0, H - 14, R * 0.5, 44, "#d8e8ff", 0.55, true);
  // the podium
  const pw = 54, pd = 30, px = 8, pz = -R - pd / 2 + 4;
  podiumBlock(k, px, pz, pw, pd, 12, "#e3dac4");
  k.lod(0);
  k.solid(R / 2, 0, R, 2 * R, 0, Y0);
  k.solid(-R / 2, -R / 2, R, R, 0, Y0);
  k.solid(-C / 2, C / 2, C, C, 0, Y0);
  // the tower's ground floor, round its three glass sides and the half of its front that's there
  groundFloor(k, [[0, R], [R, R], [R, -R], [-R, -R], [-R, 0], [0, 0]], { h: 6, stone: "#cfc5ac", on: i => i < 4 });
  k.lod(1);
  slab(k, -11, 0.06, 11, 18, 18, "#d9d0bc");
  flatRoof(k, px, pz, pw, pd, 12, { wall: "#e3dac4", high: 0, seed: 5, hall: true });
}

// ---- the water towers ------------------------------------------------------------------------------

/**
 * A group of n striped "mushroom" water towers, 38 m apart on an offset grid, in a fenced sandy
 * plot with a pump house; the seed picks the stripe colour (blue, sand yellow or teal) and height.
 */
export function waterTowers(k: Kit, n: number, seed: number): void {
  const rnd = rng(seed), white = "#f3f1ea";
  const paint = ["#86b6f0", "#86b6f0", "#ffdc82", "#74d9cf"][Math.abs(Math.round(seed)) % 4]!;
  const s = (35 + rnd() * 4) / 36.5;
  const spots: [number, number][] = [];
  for (let r = -5; r <= 5; r++) for (let c = -5; c <= 5; c++) spots.push([(c + (r & 1 ? 0.5 : 0)) * 38, r * 33]);
  spots.sort((a, b) => (a[0] - 9) ** 2 + (a[1] - 10) ** 2 - (b[0] - 9) ** 2 - (b[1] - 10) ** 2);
  const own = spots.slice(0, Math.max(1, Math.round(n)));
  const xs = own.map(p => p[0]), zs = own.map(p => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const hw = (Math.max(...xs) - Math.min(...xs)) / 2 + 24, hd = (Math.max(...zs) - Math.min(...zs)) / 2 + 24;
  const sc = (p: [number, number][]): [number, number][] => p.map(([r, h]) => [r * s, h * s]);

  k.lod(0);
  plot(k, hw * 2, hd * 2, 0.04, "#d6c49b");
  for (const [px, pz] of own) {
    const x = px - cx, z = pz - cz;
    k.lod(0);
    stack(k, x, 0, z, [[0, 3.1 * s, white], [4 * s, 2.3 * s, white], [15.2 * s, 2.2 * s]], 8);
    lathe(k, x, 0, z, sc([[2.2, 15], [2.9, 19.5], [4.6, 23.5], [7.6, 27], [11.2, 30], [14, 32.6]]), 24, i => i % 2 ? paint : white);
    lathe(k, x, 0, z, sc([[14, 32.6], [14.15, 34.4], [0, 36.5]]), 24, (_i, j) => j ? "#dedbd0" : "#eceae2");
    k.solid(x, z, 5 * s, 5 * s, 0, 36 * s);
    k.lod(1);
    k.beacon(x, 36.9 * s, z, 2.2);
    panel(k, x, 0, z + 2.75 * s, 1.1, 2.1, "#7c8388");
    k.lod(2);
    k.beam(x + 2.4 * s, 0.3, z, x + 2.3 * s, 15 * s, z, 0.5, "#9aa0a4", { tall: 0.12 });
  }
  // the pump house, by the gate
  const gx = Math.min(hw - 10, 14), gz = hd - 7;
  k.lod(0);
  k.box(gx, 0, gz, 9, 3.6, 6, "#e3d9c0");
  k.solid(gx, gz, 9, 6, 0, 3.6);
  k.lod(1);
  k.box(gx, 3.6, gz, 9.6, 0.25, 6.6, "#c9c0a8");
  panel(k, gx - 2, 0, gz + 3.03, 1.6, 2.2, "#4f6e86");
  panel(k, gx + 2, 1.2, gz + 3.03, 1.8, 1.1, GLASS, { gloss: 0.7 });
  k.box(gx, 0, gz, 9.12, 0.35, 6.12, "#a49a84");
  k.lod(2);
  // (the door's frame and its louvres, the window's frame, sill and middle; louvred openings in the ends for the pumps' air)
  for (const e of [-0.86, 0.86]) k.box(gx - 2 + e, 0, gz + 3.05, 0.12, 2.3, 0.14, "#d8d2c2");
  k.box(gx - 2, 2.2, gz + 3.05, 1.84, 0.12, 0.14, "#d8d2c2");
  for (let i = 0; i < 6; i++) k.box(gx - 2, 0.55 + i * 0.12, gz + 3.05, 1.1, 0.05, 0.05, "#3f5a70");
  k.box(gx + 2, 1.1, gz + 3.08, 2.1, 0.1, 0.24, "#d8d2c2"); k.box(gx + 2, 2.28, gz + 3.05, 1.96, 0.1, 0.12, "#d8d2c2");
  for (const e of [-0.93, 0, 0.93]) k.box(gx + 2 + e, 1.2, gz + 3.05, 0.08, 1.1, 0.1, "#d8d2c2");
  for (const e of [-1, 1]) for (let i = 0; i < 7; i++) k.box(gx + e * 4.52, 1.5 + i * 0.17, gz, 0.1, 0.07, 2.6, "#8f8a7c");
  // the fence: a low wall and rails, open at the gate on the street side
  const gate = 7, side = (len: number, front: boolean) => {
    for (const [a, b] of front ? [[-len / 2, -gate / 2], [gate / 2, len / 2]] : [[-len / 2, len / 2]]) {
      k.lod(1);
      k.box((a! + b!) / 2, 0, 0, b! - a!, 0.5, 0.3, "#cfc5ab");
      k.box((a! + b!) / 2, 2.1, 0, b! - a!, 0.08, 0.08, "#aab0b4");
      k.box((a! + b!) / 2, 1.3, 0, b! - a!, 0.06, 0.06, "#aab0b4");
      k.solid((a! + b!) / 2, 0, b! - a!, 0.3, 0, 2.1);
      k.lod(2);
      const posts = Math.max(1, Math.round((b! - a!) / 8));
      for (let i = 0; i <= posts; i++) panel(k, a! + (b! - a!) * i / posts, 0.5, 0, 0.12, 1.7, "#aab0b4", { both: true });
    }
  };
  faces(k, 0, 0, hw * 2 - 1, hd * 2 - 1, (len, f) => side(len, f === 0));
  k.lod(2);
  k.beam(gx + 4.5, 0.5, gz, gx + 10, 0.5, gz - 6, 0.5, "#8d9aa3");
  k.cyl(gx + 6, 0, gz + 1, 1.1, 2.4, "#b8bdc0", { seg: 8 });
}

// ---- the Grand Mosque ------------------------------------------------------------------------------

/**
 * The Grand Mosque in a lot w by d (about 130 by 110): the square prayer hall under its broad dome at
 * the back, a portico of pointed arches and teak doors, the forecourt between two arcades in front,
 * and the minaret (74 m; here 45, at six tenths like the skyline) at the hall's front left corner.
 */
export function grandMosque(k: Kit, w: number, d: number): void {
  const rnd = rng(1986), stone = "#dcc9a3", pale = "#e8dcc0", dark = "#c9b58c", teak = "#5a3a22", fl: Shape = { night: 0.2 };
  const s = Math.min(w * 0.52, d * 0.62), hh = 16, zb = -d / 2 + 4, hz = zb + s / 2, zf = zb + s;   // the hall: side, height, back, centre, front
  const pd = 6, ph = 11;                                                                           // the portico: depth, height
  const cl = Math.max(8, d / 2 - 5 - zf), ax = s / 2 - 3;                                           // the court's depth; the arcades' centre line

  k.lod(0);
  plot(k, w, d, 0.05, "#e3d8bf");
  k.box(0, 0, hz, s, hh, s, stone, fl);
  k.box(0, hh, hz, s * 0.46, 6, s * 0.46, stone, fl);
  stack(k, 0, hh + 6, hz, [[0, 14, pale, fl], [4.5, 13.6]], 12);
  k.ball(0, hh + 10.5, hz, 13.6, "#e9dfc6", { seg: 16, to: 0.5, squash: 0.62, night: 0.2 });
  k.box(0, ph, zf + pd / 2, s, 2.2, pd, stone, fl);
  k.solid(0, hz, s, s, 0, hh);
  k.solid(0, hz, s * 0.46, s * 0.46, hh, hh + 6);
  // the two arcades along the forecourt
  for (const sx of [-1, 1]) {
    k.box(sx * ax, 0, zf + cl / 2, 6, 7.4, cl, stone, fl);
    k.solid(sx * ax, zf + cl / 2, 6, cl, 0, 7.4);
  }

  // the minaret: square shaft, balcony, eight-sided upper stages, dome and crescent
  const mx = -s / 2 - 7, mz = zf - 5;
  k.box(mx, 0, mz, 6.6, 4, 6.6, stone, fl);
  k.box(mx, 4, mz, 4.8, 21, 4.8, pale, { night: 0.25 });
  k.box(mx, 25, mz, 6.6, 1.1, 6.6, stone, { night: 0.3 });
  stack(k, mx, 0, mz, [[26.1, 2.2, pale, { crown: 0.16 }], [35, 2.05]], 8);
  k.cyl(mx, 35, mz, 3.1, 0.9, stone, { seg: 8, night: 0.3 });
  stack(k, mx, 0, mz, [[35.9, 1.6, pale, { crown: 0.18 }], [40.5, 1.5, "#e9dfc6", { crown: 0.18 }], [44, 0.2]], 8);
  k.solid(mx, mz, 6.6, 6.6, 0, 25);
  // (floodlit after dark: a soft glow round the minaret's upper stages and the dome)
  k.halo(mx, 37, mz, 16, "#ffe2b0", 0.4);
  k.halo(0, hh + 14, hz, 40, "#ffe2b0", 0.3);

  k.lod(1);
  // the portico and the arcades
  k.place(0, 0, zf + pd, 0, () => arcade(k, s, ph, Math.max(3, Math.round(s / 5.2)), pd, stone, { door: teak, pier: 1.1 }));
  for (const sx of [-1, 1]) k.place(sx * (ax - 3.5), 0, zf + cl / 2, -sx * Math.PI / 2, () => {
    const bays = Math.max(2, Math.round(cl / 5));
    arcade(k, cl, 6.2, bays, 0.5, pale);
    for (let i = 0; i < bays; i++) panel(k, -cl / 2 + (i + 0.5) * cl / bays, 0, -0.44, cl / bays - 1.2, 5.9, i % 3 === 1 ? WARM : "#8a765a", { night: i % 3 === 1 ? 0.6 : 0.25 });
    k.box(0, 6.2, -0.25, cl, 0.5, 0.5, dark);
  });
  // cornices, and the tall pointed windows of the other three walls
  k.box(0, hh, hz, s + 0.8, 0.9, s + 0.8, dark);
  k.box(0, hh + 6, hz, s * 0.46 + 0.7, 0.8, s * 0.46 + 0.7, dark);
  faces(k, 0, hz, s, s, (len, side) => {
    if (side === 0) return;
    const n = Math.round(len / 7.5);
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * len / n, lit = rnd() < 0.55, col = lit ? WARM : "#6e6250", o = lit ? { night: 0.6 } : undefined;
      panel(k, x, 3.2, 0.05, 2.2, 7, col, o);
      k.tri([x - 1.1, 10.2, 0.05], [x + 1.1, 10.2, 0.05], [x, 12.4, 0.05], col, o);
    }
  });
  // the windows of the drum, the corner domes
  lathe(k, 0, hh + 6, hz, [[14.06, 1], [13.75, 3.6]], 24, i => i % 2 ? null : [WARM, { night: 0.65 }]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (s / 2 - 6), z = hz + sz * (s / 2 - 6);
    stack(k, x, hh, z, [[0.9, 4, pale, fl], [3, 3.9]], 8);
    k.ball(x, hh + 3, z, 3.9, "#e9dfc6", { seg: 8, to: 0.5, squash: 0.75, night: 0.2 });
  }
  // (the dome's band of blue and gold tiles round its drum, its ribs, and its gilded finial)
  stack(k, 0, hh + 6, hz, [[3.2, 14.08, "#1f4f8f", { night: 0.25, gloss: 0.4 }], [3.75, 14.08, "#d6a531", { gloss: 0.7 }], [4.15, 14.08, "#1f4f8f", { night: 0.25, gloss: 0.4 }], [4.5, 14.08]], 24);
  for (let i = 0; i < 16; i++) {
    const a = i * TAU / 16;
    for (let j = 0; j < 8; j++) {
      const t0 = j / 8 * Math.PI / 2, t1 = (j + 1) / 8 * Math.PI / 2, R = 13.7;
      k.beam(Math.cos(a) * R * Math.cos(t0), hh + 10.5 + R * 0.62 * Math.sin(t0), hz + Math.sin(a) * R * Math.cos(t0), Math.cos(a) * R * Math.cos(t1), hh + 10.5 + R * 0.62 * Math.sin(t1), hz + Math.sin(a) * R * Math.cos(t1), 0.28, "#d4c7a8");
    }
  }
  k.ball(0, hh + 18.9, hz, 1.1, "#d9aa2e", { seg: 8, gloss: 0.8 });
  k.beam(0, hh + 18.7, hz, 0, hh + 22, hz, 0.3, "#d9aa2e");
  crescent(k, 0, hh + 22, hz, 1.1, "#e8bb3a", { night: 0.8, gloss: 0.6 });
  // the minaret's panels, lit balconies and crescent
  faces(k, mx, mz, 4.8, 4.8, () => {
    for (const y of [6, 12.5, 19]) {
      panel(k, 0, y, 0.05, 1.8, 3.8, dark);
      k.tri([-0.9, y + 3.8, 0.05], [0.9, y + 3.8, 0.05], [0, y + 5, 0.05], dark);
    }
    panel(k, 0, 25.15, 0.96, 6.6, 0.4, WARM, { night: 0.7 });
  });
  stack(k, mx, 0, mz, [[35.2, 3.16, WARM, { night: 0.7 }], [35.6, 3.16]], 8);
  stack(k, mx, 0, mz, [[37.5, 1.66, WARM, { night: 0.6 }], [39.5, 1.63]], 8);
  k.beam(mx, 43.8, mz, mx, 45.2, mz, 0.22, "#d9aa2e");
  crescent(k, mx, 45.2, mz, 0.7, "#e8bb3a", { night: 0.9, gloss: 0.6 });
  // the forecourt: paving bands, palms, the boundary wall and its gate
  const cw = 2 * ax - 6;
  for (let i = 1; i < 4; i++) slab(k, 0, 0.08, zf + pd + (cl - pd) * i / 4, cw, 0.8, "#c9a47c");
  slab(k, 0, 0.08, zf + cl / 2, 0.8, cl, "#c9a47c");
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) palm(k, sx * cw * 0.3, zf + pd + (cl - pd) * (i + 0.5) / 3, 8 + rnd() * 2, rnd);
  for (const sx of [-1, 1]) {
    const len = (cw - 9) / 2, x = sx * (4.5 + len / 2), z = zf + cl + 0.4;
    k.box(x, 0, z, len, 2.6, 0.8, stone, fl);
    k.solid(x, z, len, 0.8, 0, 2.6);
    k.box(sx * 5.2, 0, z, 1.6, 5.2, 1.6, pale, fl);
    k.ball(sx * 5.2, 5.2, z, 0.8, "#e9dfc6", { seg: 6, to: 0.5 });
  }
  // gardens down both sides of the hall
  for (const sx of [-1, 1]) {
    const gw = Math.max(3, (w - s) / 2 - 12), gx = sx * (w / 2 - 4 - gw / 2);
    slab(k, gx, 0.08, hz + 4, gw, s - 16, "#9aa57c");
    if (sx > 0 || gw > 12) for (let i = 0; i < 4; i++) palm(k, gx + (i % 2 ? 2 : -2) * Math.min(1, gw / 8), hz - s / 2 + 14 + i * (s - 22) / 3, 8 + rnd() * 2, rnd, 5);
  }
  // the low wall round the lot
  faces(k, 0, 0, w - 1, d - 1, (len, side) => {
    for (const [a, b] of side === 0 ? [[-len / 2, -cw / 2 - 3], [cw / 2 + 3, len / 2]] : [[-len / 2, len / 2]]) {
      k.box((a! + b!) / 2, 0, -0.25, b! - a!, 1.5, 0.5, pale);
      k.solid((a! + b!) / 2, -0.25, b! - a!, 0.5, 0, 1.5);
    }
  });
  k.lod(2);
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) lampPost(k, sx * cw * 0.12, zf + pd + (cl - pd) * (i + 0.15) / 3, 6, true, "#7a6a4c");
  for (const sx of [-1, 1]) lampPost(k, sx * (cw / 2 + 12), d / 2 - 3, 6, true, "#7a6a4c");
}

// ---- the National Assembly -------------------------------------------------------------------------

/**
 * A draped concrete canopy: strips side by side along x from x0, each hanging along the curve
 * `prof` (t → [z, y], t from 0 to t1); at close range each strip gets upturned edges.
 */
function drape(k: Kit, x0: number, pitch: number, strips: number, segs: number, t1: number, prof: (t: number) => [number, number], col: string): void {
  const o = { both: true, night: 0.1 };
  for (let i = 0; i < strips; i++) {
    const xa = x0 + i * pitch + pitch * 0.06, xb = x0 + (i + 1) * pitch - pitch * 0.06;
    for (let j = 0; j < segs; j++) {
      const [z0, y0] = prof(t1 * j / segs), [z1, y1] = prof(t1 * (j + 1) / segs);
      k.lod(0);
      k.quad([xa, y0, z0], [xb, y0, z0], [xb, y1, z1], [xa, y1, z1], col, o);
      k.lod(1);
      for (const x of [xa, xb]) k.quad([x, y0, z0], [x, y1, z1], [x, y1 + 1.3, z1], [x, y0 + 1.3, z0], "#e6e1d4", o);
    }
  }
}

/**
 * The National Assembly in a lot w by d (about 150 by 90), the sea to +z: the long white block of
 * offices round its courtyards, the hall under a draped roof in the middle, and on the sea side the
 * great tent-like canopy of sagging concrete strips over the ceremonial plaza.
 */
export function nationalAssembly(k: Kit, w: number, d: number): void {
  const rnd = rng(1982), white = "#f2eee4", shade = "#e4dfd2";
  const cd = Math.min(35, d * 0.39), cw = Math.min(80, w * 0.54), T = 1.13;   // the canopy: depth, width; how far past the columns it runs
  const zb = -d / 2 + 4, zf = d / 2 - 10 - cd, bw = w - 16, bd = zf - zb, bh = 11;
  const strips = 10, pitch = cw / strips, zc = zf + cd / T;
  const sag = (t: number): [number, number] => [zf + cd * t / T, 15 + 6.5 * t - 20 * t * (1 - t)];

  k.lod(0);
  plot(k, w, d, 0.05, "#ddd3bb");
  k.box(0, 0, (zb + zf) / 2, bw, bh, bd, white);
  k.box(0, 0, zf - 4, cw + 4, 15, 8, white);
  drape(k, -cw / 2, pitch, strips, 8, T, sag, white);
  k.lod(0);
  for (let i = 0; i <= strips; i++) column(k, -cw / 2 + i * pitch, zc, 0, 21.5, 2, 0.8, white, { night: 0.14 }, 2.6, 1.2);
  // the hall and its lower canopy
  const hz = (zb + zf) / 2 - 2, hw = Math.min(36, bw * 0.3), hd = Math.min(26, bd - 12);
  const sag2 = (t: number): [number, number] => [hz - hd / 2 + 0.5 + (hd - 1) * t, 20.3 - 2 * t - 14 * t * (1 - t)];
  k.box(0, 0, hz, hw, 14, hd, white);
  k.box(0, 14, hz - hd / 2 + 0.6, hw, 6, 1.2, white);
  k.box(0, 14, hz + hd / 2 - 0.6, hw, 4, 1.2, white);
  drape(k, -hw / 2, hw / 6, 6, 6, 1, sag2, white);
  k.solid(0, (zb + zf) / 2, bw, bd, 0, bh);
  k.solid(0, hz, hw, hd, bh, 14);
  k.solid(0, zf - 4, cw + 4, 8, bh, 15);

  k.lod(1);
  // deep-set slit windows, storey by storey
  faces(k, 0, (zb + zf) / 2, bw, bd, (len, side) => {
    const n = Math.floor(len / 3.2);
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * len / n;
      if (side === 0 && Math.abs(x) < cw / 2 + 3) continue;
      for (let st = 0; st < 3; st++) {
        const lit = rnd() < 0.2;
        panel(k, x, 1 + st * 3.4, 0.05, 1.1, 2.4, lit ? (rnd() < 0.5 ? COOL : WARM) : GLASS, lit ? { night: 0.55 } : { gloss: 0.7 });
      }
    }
  });
  // the portal's openings under the canopy
  for (let i = 0; i < strips; i++) panel(k, -cw / 2 + (i + 0.5) * pitch, 0, zf + 0.05, pitch - 2.4, 9, i % 3 === 1 ? WARM : "#55636e", { night: i % 3 === 1 ? 0.5 : 0.15, gloss: 0.6 });
  // courtyards sunk in the roof
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) for (const fz of [0.27, 0.73]) {
    const x = sx * (hw / 2 + 8 + i * (bw / 2 - hw / 2 - 12) / 3), z = zb + bd * fz;
    for (const e of [-1, 1]) { k.box(x + e * 4, bh + 0.5, z, 0.4, 0.7, 8.4, shade); k.box(x, bh + 0.5, z + e * 4, 7.6, 0.7, 0.4, shade); }
    slab(k, x, bh + 0.54, z, 7.6, 7.6, "#5f5b52");
    slab(k, x, bh + 0.57, z, 5, 5, "#6f8257");
  }
  k.box(0, bh, (zb + zf) / 2, bw + 0.6, 0.5, bd + 0.6, shade);
  // the plaza: paving lines, flags, palms
  for (let i = 0; i <= strips; i++) slab(k, -cw / 2 + i * pitch, 0.09, zf + cd / 2 + 2, 0.5, cd + 4, "#c8bda3");
  for (let i = -2; i <= 2; i++) flagpole(k, i * 8, d / 2 - 7, 14);
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) palm(k, sx * Math.min(w / 2 - 4, cw / 2 + 7 + i * 7), zf + 12 + (i % 2) * 9, 8 + rnd() * 2, rnd);
  // the fence, the gate and its guard posts
  faces(k, 0, 0, w - 1, d - 1, (len, side) => {
    for (const [a, b] of side === 0 ? [[-len / 2, -7], [7, len / 2]] : [[-len / 2, len / 2]]) {
      k.lod(1);
      k.box((a! + b!) / 2, 0, -0.2, b! - a!, 0.6, 0.4, shade);
      k.box((a! + b!) / 2, 2.3, -0.2, b! - a!, 0.1, 0.1, "#3d4347");
      k.box((a! + b!) / 2, 1.4, -0.2, b! - a!, 0.07, 0.07, "#3d4347");
      k.solid((a! + b!) / 2, -0.2, b! - a!, 0.4, 0, 2.3);
      k.lod(2);
      const posts = Math.max(1, Math.round((b! - a!) / 6));
      for (let i = 0; i <= posts; i++) panel(k, a! + (b! - a!) * i / posts, 0.6, -0.2, 0.14, 1.8, "#3d4347", { both: true });
    }
  });
  k.lod(1);
  for (const sx of [-1, 1]) {
    const x = sx * 9.5, z = d / 2 - 2.6;
    k.box(x, 0, z, 2.6, 2.7, 2.6, white);
    k.box(x, 2.7, z, 3.4, 0.2, 3.4, shade);
    panel(k, x, 1.1, z + 1.32, 1.8, 1, GLASS, { gloss: 0.7, night: 0.4 });
    k.solid(x, z, 2.6, 2.6, 0, 2.9);
  }
  k.lod(2);
  for (let i = 0; i <= strips; i += 2) k.box(-cw / 2 + i * pitch, 6, zc - 1.4, 0.5, 0.4, 0.3, LAMP, { night: 1 });
}

// ---- Seif Palace -----------------------------------------------------------------------------------

/**
 * Seif Palace's waterfront range in a lot w by d (about 120 by 60): arcaded sand-brick wings with
 * battlements round a palm court, the blue-tiled clock tower with its gold dome in the middle of
 * the back range, and a round watch tower at the front right.
 */
export function seifPalace(k: Kit, w: number, d: number): void {
  const rnd = rng(1904), brick = "#dcc391", trim = "#c7ab78", tile = "#3a7cc0", turq = "#3fa3b4", gold = "#dcaa2c", door = "#5a3f28";
  const wl = w - 8, zb = -d / 2 + 3, wd = 11, wh = 7.5, ad = 3.2, tw = 10;
  /** a wing along x (centred), its arcade front on z = 0 and its rooms behind */
  const wing = (len: number, depth: number, h: number) => {
    k.lod(0);
    k.box(0, 0, -(depth + ad) / 2, len, h, depth - ad, brick, { night: 0.12 });
    k.box(0, h - 1.3, -ad / 2, len, 1.3, ad, brick, { night: 0.12 });
    k.solid(0, -(depth + ad) / 2, len, depth - ad, 0, h);
    k.lod(1);
    arcade(k, len, h - 1.3, Math.max(2, Math.round(len / 5)), ad, brick, { door, glow: 0.5, pier: 0.8 });
    crenels(k, len, h, -0.05, trim, 1.2);
    k.box(0, h - 0.25, 0.1, len, 0.25, 0.25, trim);
  };
  const side = (wl - tw) / 2, rl = Math.max(8, d - 3 - wd - 14), rx = wl / 2 - 9;
  for (const sx of [-1, 1]) {
    k.place(sx * (tw / 2 + side / 2), 0, zb + wd, 0, () => wing(side, wd, wh));
    k.place(sx * rx, 0, zb + wd + rl / 2, -sx * Math.PI / 2, () => wing(rl, 9, 6.5));
  }

  // the clock tower: brick below, blue tiles above, an open pavilion under the gold dome
  const tz = zb + wd / 2 + 1.5;
  k.lod(0);
  k.box(0, 0, tz, tw, 14, wd + 3, brick, { night: 0.15 });
  k.box(0, 14, tz, 8.4, 16.5, 8.4, tile, { night: 0.2, gloss: 0.35 });
  k.box(0, 30.5, tz, 9.6, 0.9, 9.6, "#f1ece0");
  k.box(0, 31.4, tz, 6, 3.8, 6, tile, { night: 0.2, gloss: 0.35 });
  k.ball(0, 35.2, tz, 3.5, gold, { seg: 10, to: 0.5, squash: 1.15, gloss: 0.9, night: 0.3 });
  k.solid(0, tz, tw, wd + 3, 0, 30);
  k.lod(1);
  for (const [y, c] of [[14, "#f1ece0"], [19, turq], [23.5, "#f1ece0"]] as const) k.box(0, y, tz, 8.7, 0.6, 8.7, c);
  faces(k, 0, tz, 8.4, 8.4, () => {
    for (let i = 0; i < 8; i++) k.tri([0, 27, 0.08], [Math.cos((i + 1) * TAU / 8) * 2.3, 27 + Math.sin((i + 1) * TAU / 8) * 2.3, 0.08], [Math.cos(i * TAU / 8) * 2.3, 27 + Math.sin(i * TAU / 8) * 2.3, 0.08], "#fbf6e6", { night: 0.8, both: true });
    k.quad([-0.1, 27, 0.12], [0.1, 27, 0.12], [1, 28.3, 0.12], [0.8, 28.3, 0.12], "#222");
    k.quad([0, 26.9, 0.12], [0, 27.1, 0.12], [-1.6, 27.5, 0.12], [-1.6, 27.3, 0.12], "#222");
    panel(k, 0, 15.5, 0.06, 1.6, 2.8, turq);
    // (the blue tiles' pattern: rows of pale diamonds between the windows, as the tower's faience has it)
    for (let r = 0; r < 3; r++) for (const x of [-3.2, 3.2, ...(r === 1 ? [] : [-1.8, 1.8]).filter(() => r < 2)]) {
      const y = r < 2 ? 15.2 + r * 2.2 : 25.8, q = 0.55;
      k.quad([x, y - q, 0.07], [x + q, y, 0.07], [x, y + q, 0.07], [x - q, y, 0.07], r % 2 ? "#e6d9a6" : "#9fd2e0");
    }
    panel(k, -2.6, 20.2, 0.06, 1.2, 2.6, "#8fc3e0");
    panel(k, 2.6, 20.2, 0.06, 1.2, 2.6, "#8fc3e0");
    panel(k, 0, 31.9, -1.14, 2.4, 2.6, "#20303f");
    k.tri([-1.2, 34.5, -1.14], [1.2, 34.5, -1.14], [0, 35.1, -1.14], "#20303f");
  });
  panel(k, 0, 0, tz + (wd + 3) / 2 + 0.05, 3.4, 5, door);
  k.tri([-1.7, 5, tz + (wd + 3) / 2 + 0.05], [1.7, 5, tz + (wd + 3) / 2 + 0.05], [0, 7.2, tz + (wd + 3) / 2 + 0.05], WARM, { night: 0.6 });
  k.place(0, 0, tz + (wd + 3) / 2, 0, () => crenels(k, tw, 14, -0.05, trim));
  k.beam(0, 39.2, tz, 0, 42, tz, 0.22, gold, { gloss: 0.9 });
  // (the floodlit clock tower and its gold dome after dark)
  k.halo(0, 33, tz, 18, "#ffd890", 0.4);

  // the watch tower
  const wx = rx + 4.5, wz = Math.min(d / 2 - 7, zb + wd + rl + 5.5);
  k.lod(0);
  stack(k, wx, 0, wz, [[0, 4.6, brick, { night: 0.15 }], [17, 3.7, trim], [17.05, 4.3, brick], [19, 4.3]], 10);
  disc(k, wx, 18.2, wz, 4.3, 10, trim);
  roundSolid(k, wx, wz, 4.6, 0, 18.2);
  k.lod(1);
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) * TAU / 8; column(k, wx + Math.cos(a) * 4.1, wz + Math.sin(a) * 4.1, 19, 20, 1.3, 1.3, trim); }
  for (let i = 0; i < 4; i++) k.place(wx, 0, wz, i * TAU / 4 + 0.4, () => panel(k, 0, 11, 4.2, 0.7, 2, "#4a3b2a"));
  flagpole(k, wx, wz, 27);

  // the palm court and the wall on the street
  k.lod(1);
  const cz = zb + wd + rl / 2, cwid = 2 * rx - 4;
  slab(k, 0, 0.06, cz + 2, cwid, rl + 6, "#e6dcc4");
  slab(k, 0, 0.09, cz + 2, 4, rl + 6, "#c9a47c");
  stack(k, 0, 0.06, cz, [[0, 4.2, "#cdbf9f"], [0.6, 4.2, "#7fb2c4"], [0.62, 0.1]], 10);
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) palm(k, sx * (8 + (i % 2) * 11 + cwid * 0.08), zb + wd + 5 + i * (rl - 6) / 2, 8 + rnd() * 3, rnd, 5);
  // shuttered windows along the back
  for (let x = -wl / 2 + 5; x < wl / 2 - 3; x += 9) if (Math.abs(x) > tw / 2 + 1) k.place(x, 0, zb - 0.05, Math.PI, () => panel(k, 0, 3, 0, 1.3, 2.2, door));
  for (const sx of [-1, 1]) {
    const len = wl / 2 - 6, x = sx * (4 + len / 2), z = d / 2 - 2;
    k.box(x, 0, z, len, 2.4, 0.7, brick);
    k.solid(x, z, len, 0.7, 0, 2.4);
    k.place(x, 0, z, 0, () => crenels(k, len, 2.4, 0.3, trim, 1.4));
    k.box(sx * 4.6, 0, z, 1.4, 4.4, 1.4, brick);
  }
  k.lod(2);
  for (const sx of [-1, 1]) for (let i = 0; i < 2; i++) lampPost(k, sx * 4, cz - rl / 4 + i * rl / 2, 5, false, "#3f3a33");
}

// ---- Souq Sharq -------------------------------------------------------------------------------------

/** A small motor launch afloat (7 m, bow to +x): y = 0 is the waterline. */
function launch(k: Kit, col: string): void {
  const hull = "#f2f1ec";
  k.box(-0.6, -0.4, 0, 5.4, 1.3, 2.4, hull);
  k.tri([2.1, -0.4, -1.2], [3.6, 0.9, 0], [2.1, 0.9, -1.2], hull);
  k.tri([2.1, -0.4, 1.2], [2.1, 0.9, 1.2], [3.6, 0.9, 0], hull);
  k.quad([2.1, 0.9, -1.2], [3.6, 0.9, 0], [2.1, 0.9, 1.2], [2.1, 0.9, -1.2], hull);
  k.box(-0.6, 0.3, 0, 5.42, 0.25, 2.42, col);
  k.box(-0.8, 0.9, 0, 2, 1, 1.9, "#e6e4dc");
  k.box(-0.8, 1.2, 0, 2.02, 0.45, 1.92, "#33414d", { gloss: 0.8, night: 0.2 });
}

/**
 * Souq Sharq (1998) in a lot w by d (about 100 by 44), its front (+z) on the sea: a long, low market
 * hall in ochre render, arcaded on both long sides, with square wind towers (badgirs) along its
 * roof, a palm promenade along the quay and, if `marina`, the marina's pontoons, dhows and launches
 * out over the water in front (the sea a metre and a bit under the lot).
 */
export function souqSharq(k: Kit, w: number, d: number, marina = true): void {
  const rnd = rng(1998), ochre = "#d9b47c", trim = "#c29660", roofc = "#cdbf9f", wood = "#6b4a2c";
  const bl = Math.min(w - 10, 88), bd = Math.min(d - 18, 24), z0 = -d / 2 + 2 + bd / 2, h = 10, ad = 3.4, ah = 5.4;
  const towers = [-36, -18, 0, 18, 36].filter(x => Math.abs(x) < bl / 2 - 4), water = -1.16;
  k.lod(0);
  plot(k, w, d, 0.05, "#d9cfb8");
  k.box(0, 0, z0, bl, h, bd, ochre, { night: 0.1 });
  k.box(0, h, z0, bl - 8, 0.6, bd - 6, roofc);
  for (const sz of [-1, 1]) k.box(0, ah, z0 + sz * (bd / 2 + ad / 2), bl, 0.7, ad, trim);
  k.solid(0, z0, bl, bd, 0, h);
  // the wind towers, the middle one tallest (over the entrance)
  for (const x of towers) {
    const th = x === 0 ? 11 : 8;
    k.box(x, h, z0, 4.6, th, 4.6, ochre, { night: 0.12 });
    k.box(x, h + th, z0, 5.4, 0.6, 5.4, trim);
    k.box(x, h + th + 0.6, z0, 3.2, 0.9, 3.2, ochre);
  }
  k.halo(0, h + 8, z0, 22, "#ffd9a0", 0.3);

  k.lod(1);
  for (const sz of [-1, 1]) k.place(0, 0, z0 + sz * (bd / 2 + ad), sz > 0 ? 0 : Math.PI, () => {
    arcade(k, bl, ah, Math.round(bl / 4.4), ad, ochre, { door: wood, glow: 0.55, pier: 0.9 });
    crenels(k, bl, ah + 0.7, -0.1, trim, 0.8);
  });
  // the upper floor's windows and the roof's parapet
  faces(k, 0, z0, bl, bd, (len, side) => {
    const n = Math.round(len / 4.4);
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * len / n, lit = rnd() < 0.5;
      panel(k, x, 6.9, 0.05, 1.3, 2.1, lit ? WARM : "#5d4a36", lit ? { night: 0.55 } : undefined);
      k.tri([x - 0.65, 9, 0.05], [x + 0.65, 9, 0.05], [x, 9.6, 0.05], side % 2 ? "#5d4a36" : trim);
    }
    crenels(k, len, h, 0.02, "#e6d6b6", 0.9);
  });
  // the wind towers' slatted openings, lit from inside after dark
  for (const x of towers) {
    const th = x === 0 ? 11 : 8;
    faces(k, x, z0, 4.6, 4.6, () => {
      for (let i = 0; i < 4; i++) panel(k, -1.5 + i, h + th - 4.6, 0.05, 0.45, 3.8, i % 2 ? "#4a3826" : WARM, i % 2 ? undefined : { night: 0.5 });
    });
  }
  k.sign(0, h + 1.6, z0 + bd / 2 + 0.1, 9, 1.8, { ar: "سوق شرق", en: "Souq Sharq", style: "shop", bg: "#f3ead6", fg: "#3a6f9a" });
  // the promenade along the quay
  const qz = d / 2;
  for (let i = 0; i < 9; i++) palm(k, -w / 2 + 8 + i * (w - 16) / 8, qz - 4, 7 + rnd() * 2.5, rnd, 6);
  for (let i = 0; i < 6; i++) lampPost(k, -w / 2 + 14 + i * (w - 28) / 5, qz - 1.6, 4.6);
  k.box(0, water - 0.5, qz - 0.5, w, -water + 0.6, 1.2, "#c9c2b0");
  k.lod(2);
  for (let i = 0; i < 12; i++) k.box(-w / 2 + 4 + i * (w - 8) / 11, 0, qz - 0.3, 0.25, 1, 0.25, "#8a8f92");

  if (!marina) return;
  // the marina: a pier out to sea, finger pontoons both sides, and the boats moored between them
  const deck = water + 0.6, len = 48;
  k.lod(0);
  k.box(0, deck - 0.4, qz + len / 2, 4, 0.4, len, "#a8916f");
  for (let f = 0; f < 4; f++) {
    const fz = qz + 8 + f * 11;
    for (const sx of [-1, 1]) k.box(sx * 9, deck - 0.35, fz, 14, 0.35, 1.8, "#b29b78");
  }
  // (two dhows on the outer berths, launches on the inner ones)
  k.place(-10, water, qz + 8 + 3 * 11 + 5.4, 0, () => dhow(k));
  k.place(11, water, qz + 8 + 3 * 11 + 5.4, Math.PI, () => dhow(k));
  k.lod(1);
  for (let f = 0; f < 3; f++) for (const sx of [-1, 1]) {
    const fz = qz + 8 + f * 11 + 5.5;
    if (rnd() < 0.8) k.place(sx * 8, water, fz - 1.8, sx > 0 ? Math.PI : 0, () => launch(k, ["#2f6fa8", "#b8402f", "#2f8f8a", "#d9a13a"][Math.floor(rnd() * 4)]!));
    if (rnd() < 0.6) k.place(sx * 8.5, water, fz + 1.8, sx > 0 ? Math.PI : 0, () => launch(k, ["#2f6fa8", "#b8402f", "#2f8f8a"][Math.floor(rnd() * 3)]!));
  }
  k.lod(2);
  for (let i = 0; i <= 8; i++) for (const sx of [-1, 1]) k.cyl(sx * 2.2, water - 1.5, qz + 3 + i * (len - 4) / 8, 0.22, deck - water + 2.4, "#7a6a55", { seg: 6 });
  for (let i = 0; i < 6; i++) k.box(i % 2 ? 1.9 : -1.9, deck, qz + 6 + i * 8, 0.3, 1.1, 0.3, LAMP, { night: 1 });
}

// ---- the bay causeway ------------------------------------------------------------------------------

/**
 * A stretch of the sea causeway along x, `length` long: a 28 m deck with its top at 18 m on paired
 * piers every 40 m or so, parapets, a median barrier with double-arm lamps, and lane markings.
 */
export function causewaySpan(k: Kit, length: number): void {
  const conc = "#c4beb1", dark = "#aaa496", L = length, bays = Math.max(1, Math.round(L / 40)), bl = L / bays;
  k.lod(0);
  k.box(0, 17, 0, L, 1, 28, conc);
  for (const sz of [-1, 1]) {
    k.box(0, 14.8, sz * 7, L, 2.2, 8.5, dark);
    slab(k, 0, 18.02, sz * 6.95, L, 13.3, "#4a4a4c");
  }
  for (let i = 0; i < bays; i++) {
    const x = -L / 2 + (i + 0.5) * bl;
    for (const sz of [-1, 1]) {
      column(k, x, sz * 7, -8, 13.2, 3, 3, conc, undefined, 4.4, 4.4);
      column(k, x, sz * 7, 13.2, 14.8, 3.2, 3.6, conc, undefined, 4.4, 11.5);
      k.solid(x, sz * 7, 3, 4.4, -8, 14.8);
    }
    k.box(x, -1.4, 0, 6.5, 2.8, 24, dark);
    k.solid(x, 0, 6.5, 24, -1.4, 1.4);
  }
  for (let a = -L / 2; a < L / 2 - 0.01; a += 160) {
    const b = Math.min(L / 2, a + 160), m = (a + b) / 2;
    k.solid(m, 0, b - a, 28, 17, 18);
    k.solid(m, 0, b - a, 0.6, 18, 18.9);
    for (const sz of [-1, 1]) k.solid(m, sz * 13.75, b - a, 0.5, 18, 19.1);
  }

  k.lod(1);
  for (const sz of [-1, 1]) {
    k.box(0, 18, sz * 13.75, L, 1.1, 0.5, "#d2ccbf");
    slab(k, 0, 18.04, sz * 1.3, L, 0.15, "#d8b43a");
    slab(k, 0, 18.04, sz * 12.6, L, 0.15, "#e8e6df");
    for (const z of [5.05, 8.8]) for (let x = -L / 2 + 2; x < L / 2 - 3; x += 12) slab(k, x + 1.5, 18.04, sz * z, 3, 0.15, "#e8e6df");
  }
  k.box(0, 18, 0, L, 0.9, 0.6, "#d2ccbf");
  for (let i = 0; i < bays; i++) {
    const x = -L / 2 + (i + 0.5) * bl;
    k.beam(x, 18.9, 0, x, 29, 0, 0.28, "#9aa0a4");
    for (const sz of [-1, 1]) {
      k.beam(x, 28.6, 0, x, 29.4, sz * 3, 0.16, "#9aa0a4");
      k.box(x, 29.25, sz * 3.4, 0.5, 0.18, 1.3, LAMP, { night: 1 });
    }
  }
}

/**
 * The causeway's cable-stayed pylon, 150 m, to stand astride a deck drawn with `causewaySpan`: two
 * legs either side of the deck join into a white sail-shaped mast leaning along +x, with a slender
 * back rib down to the median and a fan of stays to both edges of the deck for 170 m each way.
 */
export function causewayPylon(k: Kit): void {
  const white = "#f1f0ea", fl: Shape = { night: 0.3 };
  const bez = (t: number, a: number, b: number, c: number) => (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c;
  const mast = (t: number, sz: number): V3 => [bez(t, -24, -14, 22), bez(t, -8, 80, 150), sz * 20 * (t < 0.2 ? 1 : Math.max(0, 1 - ((t - 0.2) / 0.4) ** 2))];
  k.lod(0);
  for (const sz of [-1, 1]) for (let i = 0; i < 6; i++) {
    const a = mast(i * 0.1, sz), b = mast((i + 1) * 0.1 + 0.004, sz);
    k.beam(...a, ...b, 4.6 - i * 0.2, white, { ...fl, tall: 9.5 - i * 0.35 });
  }
  for (let i = 0; i < 5; i++) {
    const a = mast(0.6 + i * 0.08, 0), b = mast(0.684 + i * 0.08, 0);
    k.beam(...a, ...b, 5 - i * 0.65, white, { ...fl, tall: 8 - i * 1.15 });
  }
  for (let i = 0; i < 5; i++) {
    const p = (t: number): V3 => [bez(t, 22, 46, 64), bez(t, 150, 70, 19), 0];
    k.beam(...p(i / 5), ...p((i + 1) / 5 + 0.004), 1.6 + i * 0.15, white, { ...fl, tall: 2.2 + i * 0.3 });
  }
  k.beam(-21.5, 11, -20, -21.5, 11, 20, 3.4, white, fl);
  k.beacon(22, 150.4, 0);
  for (const sz of [-1, 1]) k.solid(-22, sz * 20, 9.5, 4.6, -8, 30);
  k.solid(64, 0, 3, 2.4, 18, 24);

  k.lod(1);
  for (const dir of [-1, 1]) for (let j = 0; j < 10; j++) {
    const top = mast(0.56 + 0.42 * j / 9, 0), x = dir * (26 + 16 * j);
    for (const sz of [-1, 1]) {
      k.beam(top[0], top[1], top[2], x, 18.6, sz * 13.2, 0.3, "#e9e9e4");
      panel(k, x, 18.3, sz * 13.2 + sz * 0.3, 1.2, 1.2, LAMP, { night: 1, both: true });
    }
  }
}

// ---- the Corniche ----------------------------------------------------------------------------------

const KIOSKS = [{ ar: "شاي وقهوة", en: "Tea & Coffee" }, { ar: "مرطبات", en: "Refreshments" }, { ar: "آيس كريم", en: "Ice Cream" }];

/**
 * A strip of the Gulf Road seafront promenade along x, `length` long and 14 m deep, the sea to -z and
 * the road to +z: banded paving on a kerb, a sea wall with steps to the beach, lamps, palms, benches
 * and planters, and every 80 m or so a pergola, a kiosk, exercise bars or a play spot (by seed).
 */
export function corniche(k: Kit, length: number, seed: number): void {
  const rnd = rng(seed), L = length, x0 = -L / 2, cream = "#e6dcc4", terra = "#c98a63", grey = "#b9b2a4", Y = 0.17;
  const ns = Math.floor(L / 60), sw = 6, steps: number[] = [];
  for (let i = 0; i < ns; i++) steps.push(x0 + (i + 0.5) * L / ns + (rnd() - 0.5) * 8);
  const nf = Math.round(L / 80), spots: number[] = [];
  for (let i = 0; i < nf; i++) spots.push(x0 + (i + 0.5) * L / nf + (rnd() - 0.5) * 10);
  const clear = (x: number) => spots.every(s => Math.abs(s - x) > 6.5);

  k.lod(0);
  k.box(0, 0, 1.2, L, Y, 11.6, cream);
  k.solid(0, 1.2, L, 11.6, 0, Y);
  let a = x0;
  for (const sx of [...steps, L / 2 + sw / 2]) {
    const b = sx - sw / 2;
    if (b - a > 0.5) {
      const m = (a + b) / 2;
      k.lod(0);
      k.box(m, 0, -5.8, b - a, Y, 2.4, cream);
      k.solid(m, -5.8, b - a, 2.4, 0, Y);
      k.lod(1);
      k.box(m, Y, -6.72, b - a, 0.75, 0.45, "#d8d0bd");
      k.box(m, Y + 0.75, -6.72, b - a, 0.1, 0.6, grey);
      k.solid(m, -6.72, b - a, 0.5, 0, Y + 0.85);
    }
    a = sx + sw / 2;
  }
  k.lod(1);
  for (const sx of steps) for (let j = 0; j < 4; j++) k.box(sx, -0.9, -4.9 - j * 0.6, sw, 0.9 + Y - (j + 1) * 0.17, 0.6, grey);
  // bands of tile
  slab(k, 0, Y + 0.012, 5.2, L, 1, terra);
  slab(k, 0, Y + 0.012, 6.75, L, 0.5, grey);
  slab(k, 0, Y + 0.012, -4.1, L, 0.8, grey);
  for (let x = x0 + 6.25; x < L / 2; x += 12.5) slab(k, x, Y + 0.012, 0.5, 0.7, 8.4, terra);
  // lamps, palms
  for (let x = x0 + 12.5; x < L / 2; x += 25) lampPost(k, x, -5.3, 6.5, true, "#5d6a70");
  for (let x = x0 + 5 + rnd() * 6; x < L / 2 - 2; x += 17 + rnd() * 8) if (clear(x)) palm(k, x, 2.6 + rnd(), 6.5 + rnd() * 2.5, rnd, 5, "fan");

  for (const sx of spots) {
    const kind = rnd();
    if (kind < 0.4) {
      // a shade pergola over a bench
      k.lod(1);
      for (const dx of [-2.8, 2.8]) for (const dz of [-1.6, 1.6]) column(k, sx + dx, 1.2 + dz, Y, 2.9, 0.22, 0.22, "#f1ece0");
      k.lod(0);
      k.box(sx, 2.9, 1.2, 6.6, 0.14, 4.2, "#8a5a3c");
      k.lod(2);
      for (let i = 0; i < 6; i++) k.box(sx - 2.9 + i * 1.16, 3.04, 1.2, 0.14, 0.12, 4.6, "#75492f");
      k.box(sx, Y + 0.4, 1.2, 3, 0.08, 0.5, "#8a5a3c");
    } else if (kind < 0.65) {
      // a kiosk
      k.lod(0);
      k.box(sx, Y, 2.6, 3.4, 2.7, 2.8, "#f1ece0");
      k.solid(sx, 2.6, 3.4, 2.8, 0, 2.9);
      k.lod(1);
      k.box(sx, Y + 2.7, 2.6, 4, 0.16, 3.4, "#2f8fb5");
      k.quad([sx - 1.9, Y + 2.1, -0.1], [sx + 1.9, Y + 2.1, -0.1], [sx + 1.9, Y + 2.65, 1.2], [sx - 1.9, Y + 2.65, 1.2], "#2f8fb5", { both: true });
      k.place(sx, 0, 1.19, Math.PI, () => {
        panel(k, 0, Y + 1, 0, 2.4, 1, WARM, { night: 0.6 });
        k.sign(0, Y + 2.86, 0.26, 3, 0.6, { ...KIOSKS[Math.floor(rnd() * KIOSKS.length)]!, style: "shop", bg: "#1f4fa3", fg: "#ffffff" });
      });
    } else if (kind < 0.85) {
      // exercise bars on a rubber mat
      k.lod(1);
      slab(k, sx, Y + 0.02, 1.4, 9, 5, "#4f7f86");
      k.lod(2);
      for (const dx of [-3.4, -1.6]) k.beam(sx + dx, Y, 1.4, sx + dx, 2.5, 1.4, 0.1, "#d8b43a");
      k.beam(sx - 3.4, 2.45, 1.4, sx - 1.6, 2.45, 1.4, 0.07, "#aab0b4");
      for (const dz of [-0.35, 0.35]) {
        k.beam(sx + 0.2, 1.2, 1.4 + dz, sx + 2.2, 1.2, 1.4 + dz, 0.07, "#aab0b4");
        for (const dx of [0.3, 2.1]) k.beam(sx + dx, Y, 1.4 + dz, sx + dx, 1.2, 1.4 + dz, 0.09, "#d8b43a");
      }
      k.box(sx + 3.5, Y, 1.4, 0.9, 0.45, 1.2, "#2f8fb5");
    } else {
      // a play spot: a slide and a swing
      k.lod(1);
      slab(k, sx, Y + 0.02, 1.4, 10, 5.4, "#b5674a");
      k.lod(2);
      k.box(sx - 3, 1.5, 1.4, 1.4, 0.1, 1.4, "#d8b43a");
      for (const dx of [-0.6, 0.6]) for (const dz of [-0.6, 0.6]) column(k, sx - 3 + dx, 1.4 + dz, Y, 2.6, 0.1, 0.1, "#c8202c");
      k.quad([sx - 2.3, 1.55, 1], [sx - 2.3, 1.55, 1.8], [sx + 0.4, Y + 0.1, 1.8], [sx + 0.4, Y + 0.1, 1], "#2f8fb5", { both: true });
      for (const dx of [2, 4.6]) { k.beam(sx + dx, Y, 0.4, sx + dx, 2.4, 1.4, 0.09, "#c8202c"); k.beam(sx + dx, Y, 2.4, sx + dx, 2.4, 1.4, 0.09, "#c8202c"); }
      k.beam(sx + 2, 2.4, 1.4, sx + 4.6, 2.4, 1.4, 0.09, "#c8202c");
      for (const dx of [2.8, 3.8]) { k.beam(sx + dx, 2.4, 1.4, sx + dx, 0.75, 1.4, 0.03, "#555"); k.box(sx + dx, 0.7, 1.4, 0.45, 0.05, 0.2, "#222"); }
    }
  }
  // benches facing the sea, planters by the road
  k.lod(2);
  for (let x = x0 + 4 + rnd() * 4; x < L / 2 - 2; x += 18 + rnd() * 6) {
    if (!clear(x) || steps.some(s => Math.abs(s - x) < 4)) continue;
    k.box(x, Y + 0.4, -2.9, 1.9, 0.08, 0.5, "#8a5a3c");
    k.box(x, Y + 0.48, -2.68, 1.9, 0.45, 0.06, "#8a5a3c");
    k.box(x, Y, -2.9, 1.5, 0.4, 0.3, grey);
  }
  for (let x = x0 + 9 + rnd() * 5; x < L / 2 - 2; x += 20 + rnd() * 6) {
    k.box(x, Y, 5.9, 2.2, 0.5, 1, "#d8d0bd");
    k.box(x, Y + 0.5, 5.9, 1.9, 0.5, 0.75, "#6f8a50", { grain: "leaf" });
  }
}

// ---- the catalogue ---------------------------------------------------------------------------------

export const CATALOG: Record<string, (k: Kit) => void> = {
  kuwaitTowers,
  liberationTower,
  alHamra,
  waterTowers: k => waterTowers(k, 6, 0),
  waterTowersTeal: k => waterTowers(k, 9, 3),
  waterTowersSand: k => waterTowers(k, 3, 2),
  grandMosque: k => grandMosque(k, 130, 110),
  nationalAssembly: k => nationalAssembly(k, 150, 90),
  seifPalace: k => seifPalace(k, 120, 60),
  souqSharq: k => souqSharq(k, 100, 44),
  causewaySpan: k => causewaySpan(k, 160),
  causewayPylon,
  causewayMainSpan: k => { causewayPylon(k); causewaySpan(k, 360); },
  corniche: k => corniche(k, 100, 1),
  cornicheLong: k => corniche(k, 240, 5),
};
