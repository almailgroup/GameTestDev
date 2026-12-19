import { Kit, rng, type Shape } from "../Kit";

/**
 * Kuwait City's landmarks and coastal structures: the Kuwait Towers, the Liberation Tower, Al Hamra,
 * the striped water towers, the Grand Mosque, the National Assembly, Seif Palace, the bay causeway
 * and the Corniche. Each is built centred on its frame's origin, ground at y = 0, front to +z.
 */

type V3 = [number, number, number];
type Opt = Shape & { both?: boolean };
type Paint = string | [string, Opt] | null;

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const WARM = "#ffd9a0", COOL = "#cfe6ff", LAMP = "#fff1cf", RED = "#ff3a26";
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

/** A flagpole flying the flag of Kuwait (to +x of the pole). */
function flagpole(k: Kit, x: number, z: number, h: number): void {
  k.beam(x, 0, z, x, h, z, 0.18, "#d5d8da");
  const w = 3.6, fh = 1.8, y = h - fh - 0.15, q = w / 4, x0 = x + 0.1, o = { both: true };
  k.quad([x0, y, z], [x0 + q, y + fh / 3, z], [x0 + q, y + fh * 2 / 3, z], [x0, y + fh, z], "#1b1b1b", o);
  k.quad([x0, y + fh, z], [x0 + q, y + fh * 2 / 3, z], [x0 + w, y + fh * 2 / 3, z], [x0 + w, y + fh, z], "#12804a", o);
  k.quad([x0 + q, y + fh / 3, z], [x0 + w, y + fh / 3, z], [x0 + w, y + fh * 2 / 3, z], [x0 + q, y + fh * 2 / 3, z], "#f4f4f1", o);
  k.quad([x0, y, z], [x0 + w, y, z], [x0 + w, y + fh / 3, z], [x0 + q, y + fh / 3, z], "#c8202c", o);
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

const MOSAIC = ["#1f4fa3", "#2f8fb5", "#8fc3e0", "#f3f5f7"];

/** A sphere clad in painted discs of blues and white in spiralling bands; `bands` are rows of windows. */
function mosaicBall(k: Kit, x: number, y: number, z: number, r: number, lon: number, lat: number, rnd: () => number, bands: number[] = []): void {
  const prof: [number, number][] = [];
  for (let j = 0; j <= lat; j++) { const t = -Math.PI / 2 + Math.PI * j / lat; prof.push([Math.cos(t) * r, Math.sin(t) * r]); }
  lathe(k, x, y, z, prof, lon, (i, j) => {
    if (bands.includes(j)) return [i % 4 === 3 ? "#9db9d6" : COOL, { night: 0.65, gloss: 0.6 }];
    const c = rnd() < 0.34 ? Math.floor(rnd() * 4) : (i + j) % 4;
    return [MOSAIC[c]!, { gloss: 0.3, night: 0.16 }];
  });
}

/**
 * The three Kuwait Towers on their round plaza (110 m across): the main tower with two spheres at
 * the origin, the water tower with one sphere at (-38, 14), the floodlight needle at (22, 30).
 */
export function kuwaitTowers(k: Kit): void {
  const rnd = rng(1979), shaft = "#f1f0ea", fl: Shape = { night: 0.25 };
  k.lod(0);
  disc(k, 0, 0.17, 0, 55, 20, "#a3ab80");
  disc(k, 0, 0.34, 0, 38, 20, "#e2d8c0");
  roundSolid(k, 0, 0, 55, 0, 0.17);
  roundSolid(k, 0, 0, 38, 0.17, 0.34);

  // the main tower: restaurant sphere below, viewing sphere above
  stack(k, 0, 0, 0, [[0, 7.6, shaft, fl], [9, 5.2, shaft, fl], [46, 3.9]], 10);
  stack(k, 0, 0, 0, [[64, 3.5, shaft, fl], [80, 3.1]], 10);
  stack(k, 0, 0, 0, [[90, 2.6, shaft, fl], [104, 1.3, shaft, fl], [120, 0.15]], 10);
  mosaicBall(k, 0, 55, 0, 10.8, 14, 8, rnd, [4]);
  mosaicBall(k, 0, 85, 0, 6.8, 10, 6, rnd, [3]);
  k.box(0, 120, 0, 0.9, 0.9, 0.9, RED, { always: 0.6 });
  k.solid(0, 0, 11, 11, 0, 46);

  // the water tower
  stack(k, -38, 0, 14, [[0, 6.6, shaft, fl], [8, 4.6, shaft, fl], [42, 3.5]], 10);
  stack(k, -38, 0, 14, [[58, 3.3, shaft, fl], [76, 1.6, shaft, fl], [95, 0.15]], 10);
  mosaicBall(k, -38, 50, 14, 9.8, 14, 8, rnd);
  k.solid(-38, 14, 9.5, 9.5, 0, 42);

  // the needle that floodlights the other two
  stack(k, 22, 0, 30, [[0, 4.6, shaft, fl], [6, 3.3, shaft, fl], [40, 2, shaft, fl], [75, 0.2]], 8);
  k.solid(22, 30, 7, 7, 0, 40);

  k.lod(1);
  mosaicBall(k, 0, 55, 0, 11.1, 28, 14, rnd, [8]);
  mosaicBall(k, 0, 85, 0, 7.05, 20, 10, rnd, [5, 6]);
  mosaicBall(k, -38, 50, 14, 10.1, 28, 14, rnd);
  k.box(-38, 95, 14, 0.8, 0.8, 0.8, RED, { always: 0.6 });
  k.box(22, 75, 30, 0.8, 0.8, 0.8, RED, { always: 0.6 });
  k.box(0, 92.1, 2.4, 0.6, 0.6, 0.6, RED, { always: 0.6 });
  for (const [h, r] of [[22, 2.75], [34, 2.3], [46, 1.8]] as const) stack(k, 22, h, 30, [[0, r, "#8d9296"], [0.05, r + 1.3, LAMP, { night: 1 }], [0.9, r + 1.3, "#8d9296"], [0.95, r]], 8);
  // the plaza's steps, the entrance pavilion, paths and palms
  stack(k, 0, 0, 0, [[0, 55, "#cfc5ad"], [0.17, 55]], 20);
  stack(k, 0, 0.17, 0, [[0, 38, "#cfc5ad"], [0.17, 38]], 20);
  lathe(k, 0, 0.34, 0, [[12.5, 0], [12.5, 4.2]], 16, i => i % 4 === 3 ? "#e9e4d6" : rnd() < 0.5 ? [COOL, { night: 0.6, gloss: 0.6 }] : [GLASS, { gloss: 0.8 }]);
  stack(k, 0, 4.54, 0, [[0, 12.5, "#f1f0ea"], [0.05, 13.4, "#f1f0ea"], [0.6, 13.4, "#d9d5c8"], [0.65, 5]], 16);
  for (let i = 0; i < 4; i++) k.place(0, 0, 0, i * TAU / 4 + 0.5, () => slab(k, 0, 0.2, 46.5, 5, 17, "#e2d8c0"));
  for (let i = 0; i < 10; i++) { const a = i * TAU / 10 + 0.2; palm(k, Math.cos(a) * 47, Math.sin(a) * 47, 7 + rnd() * 3, rnd, 5); }
  k.lod(2);
  for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + 0.6; lampPost(k, Math.cos(a) * 36, Math.sin(a) * 36, 5.5, false); }
}

// ---- the Liberation Tower --------------------------------------------------------------------------

/** The Liberation Tower: a ribbed concrete telecom shaft, 230 m, with its flaring pod of decks at two-thirds height. */
export function liberationTower(k: Kit): void {
  const rnd = rng(1996), conc = "#dcd8cb", clad = "#b7c2cc", blue = "#6a8fb4", roofc = "#c9c6bb", fl: Shape = { night: 0.14 };
  const lit: Shape = { night: 0.65, gloss: 0.6 };
  k.lod(0);
  // the round base building, in two tiers
  stack(k, 0, 0, 0, [[0, 30, "#e7e0cf"], [7, 30, roofc], [7.05, 17, "#e7e0cf"], [14, 16, roofc], [14.05, 9.2]], 12);
  stack(k, 0, 0, 0, [[14, 9.2, conc, fl], [80, 7.4, conc, fl], [142, 6.4]], 10);
  // the pod: three decks, each wider than the one below, then the upper drum
  stack(k, 0, 0, 0, [
    [142, 6.4, conc], [150, 13.5, clad, { gloss: 0.4 }], [153.5, 14.6, COOL, lit], [155.3, 15, blue, { gloss: 0.4 }], [159.5, 18.2, COOL, lit],
    [161.5, 18.8, clad, { gloss: 0.4 }], [166.5, 21.5, roofc], [166.55, 14.5, clad, { gloss: 0.4 }], [171.5, 13.2, COOL, lit], [173.2, 13, roofc],
    [173.25, 5, conc, fl], [185, 3.6],
  ], 12);
  // the mast
  stack(k, 0, 0, 0, [[185, 3.6, conc, fl], [205, 2.2, conc, fl], [218, 1.1, "#d23b2c"], [222, 0.9, "#f1f0ea"], [226, 0.7, "#d23b2c"], [230, 0.3]], 6);
  k.box(0, 230, 0, 0.9, 0.9, 0.9, RED, { always: 0.6 });
  roundSolid(k, 0, 0, 30, 0, 7);
  roundSolid(k, 0, 0, 16.5, 7, 14);
  k.solid(0, 0, 13, 13, 14, 142);

  k.lod(1);
  for (let i = 0; i < 10; i++) { const c = Math.cos(i * TAU / 10), s = Math.sin(i * TAU / 10); k.beam(c * 9.2, 14, s * 9.2, c * 6.45, 142, s * 6.45, 1, "#cfcabb", fl); }
  // struts under the pod, antenna galleries on the mast
  for (let i = 0; i < 12; i++) { const c = Math.cos(i * TAU / 12), s = Math.sin(i * TAU / 12); k.beam(c * 6.2, 134, s * 6.2, c * 13, 149.6, s * 13, 0.6, "#c4bfb0"); }
  for (const [h, r] of [[179, 4.3], [190, 3.3], [200, 2.6]] as const) stack(k, 0, h, 0, [[0, r, "#9aa0a4"], [0.05, r + 1.7, "#b9bec2"], [1.2, r + 1.7, "#9aa0a4"], [1.25, r]], 8);
  // windows of the base building
  lathe(k, 0, 0, 0, [[30.06, 1.4], [30.06, 5.6]], 36, i => i % 3 === 0 ? null : rnd() < 0.35 ? [COOL, { night: 0.55, gloss: 0.6 }] : [GLASS, { gloss: 0.8 }]);
  lathe(k, 0, 0, 0, [[16.9, 8.4], [16.25, 12.8]], 24, i => i % 2 ? null : rnd() < 0.4 ? [WARM, { night: 0.55 }] : [GLASS, { gloss: 0.8 }]);
  k.box(0, 0, 31.5, 12, 4.6, 3, "#e7e0cf");
  panel(k, 0, 0, 33.02, 8, 3.4, GLASS, { gloss: 0.8, night: 0.2 });
  for (let i = 0; i < 4; i++) { const c = Math.cos(i * TAU / 4 + 0.4), s = Math.sin(i * TAU / 4 + 0.4); k.box(c * 21, 166.5, s * 21, 0.7, 0.7, 0.7, RED, { always: 0.6 }); }
  k.box(0, 205, 2.3, 0.6, 0.6, 0.6, RED, { always: 0.6 });
  k.box(0, 205, -2.3, 0.6, 0.6, 0.6, RED, { always: 0.6 });
  k.lod(2);
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6 + 0.3, h = [179, 190, 200][i % 3]!, r = [6.2, 5.2, 4.5][i % 3]!;
    k.place(Math.cos(a) * r, h + 1.3, Math.sin(a) * r, Math.PI / 2 - a, () => k.cyl(0, 1.1, 0, 1.1, 0.5, "#f1f0ea", { axis: "z", seg: 8 }));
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
 * Al Hamra Tower, 250 m: a glass tower with a quarter of its plan cut away, the cut turning a
 * quarter-turn anticlockwise from the south-west at the foot to the south-east at the top, between
 * two flared limestone walls that rise to a sloping peak. Its podium lies behind and to the right.
 */
export function alHamra(k: Kit): void {
  const H = 250, R = 27.5, C = 9.5, N = 32, I0 = 26, Y0 = 204, Q = Math.PI / 2, E = 7 * DEG;
  const rnd = rng(2011), stone = "#eadfc5", stone2 = "#dfd3b6";
  const top = (x: number, z: number) => H + 0.6 * (z - R) + 0.3 * x;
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
    const crown = i >= N - 3, glow = crown ? 0.5 : rnd() < 0.16 ? 0.2 : 0;
    const glass = crown ? "#b4d0e3" : i % 2 ? "#7f9fb7" : "#8aa9bf";
    // the glass, with its floor bands and a few lit floors
    skin(R, i, lo0 + E, hi0 - E, lo1 + E, hi1 - E, pts => {
      draw(pts, glass, { gloss: 0.6, night: glow });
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
  // the sloping roof
  const lo = cut(N) + Q / 2, hi = lo + 3 * Q, mid: V3 = [0, top(0, 0), 0];
  k.tri(mid, sq(R, lo, N), sq(R, lo + E, N), stone);
  k.tri(mid, sq(R, hi - E, N), sq(R, hi, N), stone);
  skin(R, N - 1, lo + E, hi - E, lo + E, hi - E, pts => k.tri(mid, pts[3]!, pts[2]!, "#b9c1c4"));
  skin(C, N - 1, hi - TAU, lo, hi - TAU, lo, pts => k.tri(mid, pts[3]!, pts[2]!, stone));
  k.box(0, H, R - 0.6, 1, 1, 1, RED, { always: 0.6 });
  // the podium
  k.box(12, 0, -26, 80, 14, 44, "#e3dac4");
  k.solid(13.75, 0, 27.5, 55, 0, 204);
  k.solid(-13.75, -13.75, 27.5, 27.5, 0, 204);
  k.solid(-4.75, 4.75, 9.5, 9.5, 0, 204);
  k.solid(12, -26, 80, 44, 0, 14);

  k.lod(1);
  faces(k, 12, -26, 80, 44, (len, side) => {
    if (side === 2) return;
    for (let s = 0; s < 3; s++) panel(k, 0, 1.2 + s * 4.4, 0.05, len - 3, 2.6, s === 0 ? COOL : GLASS, { gloss: 0.8, night: s === 0 ? 0.5 : 0.12 });
  });
  slab(k, -16, 0.06, 16, 26, 26, "#d9d0bc");
  k.box(42, 14, -30, 12, 3, 10, "#cfc8b6");
  k.box(-18, 14, -36, 8, 2.2, 8, "#cfc8b6");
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
  slab(k, 0, 0.04, 0, hw * 2, hd * 2, "#d6c49b");
  for (const [px, pz] of own) {
    const x = px - cx, z = pz - cz;
    k.lod(0);
    stack(k, x, 0, z, [[0, 3.1 * s, white], [4 * s, 2.3 * s, white], [15.2 * s, 2.2 * s]], 8);
    lathe(k, x, 0, z, sc([[2.2, 15], [2.9, 19.5], [4.6, 23.5], [7.6, 27], [11.2, 30], [14, 32.6]]), 24, i => i % 2 ? paint : white);
    lathe(k, x, 0, z, sc([[14, 32.6], [14.15, 34.4], [0, 36.5]]), 24, (_i, j) => j ? "#dedbd0" : "#eceae2");
    k.solid(x, z, 5 * s, 5 * s, 0, 36 * s);
    k.lod(1);
    k.box(x, 36.4 * s, z, 0.6, 0.6, 0.6, RED, { always: 0.6 });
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
 * and the 74 m minaret at the hall's front left corner.
 */
export function grandMosque(k: Kit, w: number, d: number): void {
  const rnd = rng(1986), stone = "#dcc9a3", pale = "#e8dcc0", dark = "#c9b58c", teak = "#5a3a22", fl: Shape = { night: 0.2 };
  const s = Math.min(w * 0.52, d * 0.62), hh = 16, zb = -d / 2 + 4, hz = zb + s / 2, zf = zb + s;   // the hall: side, height, back, centre, front
  const pd = 6, ph = 11;                                                                           // the portico: depth, height
  const cl = Math.max(8, d / 2 - 5 - zf), ax = s / 2 - 3;                                           // the court's depth; the arcades' centre line

  k.lod(0);
  slab(k, 0, 0.05, 0, w, d, "#e3d8bf");
  k.box(0, 0, hz, s, hh, s, stone, fl);
  k.box(0, hh, hz, s * 0.46, 6, s * 0.46, stone, fl);
  stack(k, 0, hh + 6, hz, [[0, 14, pale, fl], [4.5, 13.6]], 12);
  k.ball(0, hh + 10.5, hz, 13.6, "#e9dfc6", { seg: 12, to: 0.5, squash: 0.62, night: 0.2 });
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
  k.box(mx, 0, mz, 8, 6, 8, stone, fl);
  k.box(mx, 6, mz, 6.2, 34, 6.2, pale, { night: 0.25 });
  k.box(mx, 40, mz, 8.6, 1.4, 8.6, stone, { night: 0.3 });
  stack(k, mx, 0, mz, [[41.4, 2.9, pale, { night: 0.25 }], [56, 2.7]], 8);
  k.cyl(mx, 56, mz, 4, 1.2, stone, { seg: 8, night: 0.3 });
  stack(k, mx, 0, mz, [[57.2, 2.1, pale, { night: 0.25 }], [65, 2, "#e9dfc6", { night: 0.25 }], [70.5, 0.25]], 8);
  k.solid(mx, mz, 8, 8, 0, 40);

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
  k.beam(0, hh + 18.7, hz, 0, hh + 22, hz, 0.3, "#d9aa2e");
  crescent(k, 0, hh + 22, hz, 1.1, "#e8bb3a", { night: 0.8, gloss: 0.6 });
  // the minaret's panels, lit balconies and crescent
  faces(k, mx, mz, 6.2, 6.2, () => {
    for (const y of [9, 20, 31]) {
      panel(k, 0, y, 0.05, 2.4, 6.4, dark);
      k.tri([-1.2, y + 6.4, 0.05], [1.2, y + 6.4, 0.05], [0, y + 8.2, 0.05], dark);
    }
    panel(k, 0, 40.2, 1.26, 8.6, 0.5, WARM, { night: 0.7 });
  });
  stack(k, mx, 0, mz, [[56.3, 4.06, WARM, { night: 0.7 }], [56.8, 4.06]], 8);
  stack(k, mx, 0, mz, [[60, 2.16, WARM, { night: 0.6 }], [63, 2.12]], 8);
  k.beam(mx, 70.3, mz, mx, 72.2, mz, 0.25, "#d9aa2e");
  crescent(k, mx, 72.2, mz, 0.9, "#e8bb3a", { night: 0.9, gloss: 0.6 });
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
  slab(k, 0, 0.05, 0, w, d, "#ddd3bb");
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
    slab(k, x, bh + 0.04, z, 8, 8, "#8f8a7c");
    slab(k, x, bh + 0.07, z, 5, 5, "#6f8257");
  }
  k.box(0, bh, (zb + zf) / 2, bw + 0.6, 0.5, bd + 0.6, shade);
  // the plaza: paving lines, flags, palms
  for (let i = 0; i <= strips; i++) slab(k, -cw / 2 + i * pitch, 0.09, zf + cd / 2 + 2, 0.5, cd + 4, "#c8bda3");
  for (let i = -2; i <= 2; i++) flagpole(k, i * 8, d / 2 - 7, 14);
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) palm(k, sx * (cw / 2 + 9 + i * 9), zf + 12 + (i % 2) * 9, 8 + rnd() * 2, rnd);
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
    panel(k, -2.6, 20.2, 0.06, 1.2, 2.6, "#8fc3e0");
    panel(k, 2.6, 20.2, 0.06, 1.2, 2.6, "#8fc3e0");
    panel(k, 0, 31.9, -1.14, 2.4, 2.6, "#20303f");
    k.tri([-1.2, 34.5, -1.14], [1.2, 34.5, -1.14], [0, 35.1, -1.14], "#20303f");
  });
  panel(k, 0, 0, tz + (wd + 3) / 2 + 0.05, 3.4, 5, door);
  k.tri([-1.7, 5, tz + (wd + 3) / 2 + 0.05], [1.7, 5, tz + (wd + 3) / 2 + 0.05], [0, 7.2, tz + (wd + 3) / 2 + 0.05], WARM, { night: 0.6 });
  k.place(0, 0, tz + (wd + 3) / 2, 0, () => crenels(k, tw, 14, -0.05, trim));
  k.beam(0, 39.2, tz, 0, 42, tz, 0.22, gold, { gloss: 0.9 });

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
  k.box(22, 150, 0, 1, 1, 1, RED, { always: 0.6 });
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
    k.box(x, Y + 0.5, 5.9, 1.9, 0.5, 0.75, "#6f8a50");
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
  causewaySpan: k => causewaySpan(k, 160),
  causewayPylon,
  causewayMainSpan: k => { causewayPylon(k); causewaySpan(k, 360); },
  corniche: k => corniche(k, 100, 1),
  cornicheLong: k => corniche(k, 240, 5),
};
