import type { Kit } from "../../Kit";
import { cone, face, tube, type V3 as V } from "../desert";
import { Cloth, type Lamp, type Piece } from "./cloth";
import { benches, hearthOf, SEAT, seeded, type Tent } from "./plan";

/**
 * A camp's tents, and what's in them. Each in its own frame, its door on +z: canvas on poles, a peak or two, walls that
 * hang in folds, a printed band round the inside; the long black house of hair, its roof up and down over its poles; the
 * small round ones to sleep in. Lamplight's worked out for every corner of the cloth as it's cut.
 */
const WOOD = "#8f6f47", ROPE = "#cfc3a4", STEEL = "#b9bfc3", DARK = "#2b2a2c", BRASS = "#c79a45", TEA = "#8a3210";
const span = (r: () => number, a: number, b: number): number => a + (b - a) * r();
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** where a tent's lamps hang (its own metres) */
export function lampsOf(t: Tent): Lamp[] {
  if (!t.lit) return [];
  if (t.kind === "bell") return [[0, t.top - 0.75, 0, 1.4]];
  const n = Math.max(1, Math.round(t.w / 5)), y = t.kind === "hair" ? t.top - 0.55 : t.wall + 0.35;
  return Array.from({ length: n }, (_, i) => [((i + 0.5) / n - 0.5) * t.w * 0.86, y, t.kind === "hair" ? 0.15 : 0, 2.1] as const);
}
/** half as long as its ridge */
const ridge = (t: Tent): number => t.peaks > 1 ? Math.max(0.6, (t.w - t.d) / 2 * 0.86) : 0;

function rope(k: Kit, a: V, b: V, peg = true): void {
  tube(k, a, b, 0.022, ROPE);
  if (peg) tube(k, [b[0], b[1] - 0.02, b[2]], [b[0] * 1.004, b[1] + 0.16, b[2] * 1.004], 0.04, WOOD);
}

// ---- canvas on poles -------------------------------------------------------------------------------------------------------

function poleTent(k: Kit, c: Cloth, t: Tent): void {
  const r = seeded(t.seed), W = t.w / 2, D = t.d / 2, wall = t.wall, R = ridge(t), O = 0.16, seam = 1.5, lit = t.lit ? -0.55 : 0;
  const cloth: Piece = { weave: "canvas", dye: t.canvas, lamps: lit };
  const bays = Math.max(2, Math.round(t.w / 2.4)), side = Math.max(2, Math.round(t.d / 2.4));
  // the roof hangs from its poles: steeper towards them, a dip between two, and scalloped between the ropes along the eaves
  const over = (x: number, v: number, along: number, n: number): number => wall + (t.top - wall) * Math.pow(v, 1.16) - (t.peaks > 1 ? 0.16 * v * (1 - Math.min(1, Math.abs(x) / Math.max(R, 0.1)) ** 2) : 0) - 0.05 * (1 - v) * Math.abs(Math.sin(along * Math.PI * n));
  const roof = (inside: number): ((s: 0 | 1 | 2 | 3) => (u: number, v: number) => V) => s => (u0, v) => {
    const u = inside ? 1 - u0 : u0, w = W + O - inside * 0.5, d = D + O - inside * 0.5, y = -inside * 0.28;
    if (s === 0 || s === 2) { const g = s ? -1 : 1, ex = mix(-w, w, u) * g, rx = mix(-R, R, u) * g; return [mix(ex, rx, v), over(rx, v, u, bays) + y * (0.3 + 0.7 * v), g * d * (1 - v)]; }
    const g = s === 1 ? 1 : -1, ez = mix(d, -d, u) * g;
    return [g * mix(w, R, v), over(R, v, u, side) + y * (0.3 + 0.7 * v), ez * (1 - v)];
  };
  const out = roof(0), under = roof(0.2);
  for (const s of [0, 1, 2, 3] as const) { const long = s % 2 === 0; c.sheet({ ...cloth, across: Math.round((long ? t.w : t.d) / seam), up: Math.max(1, Math.round(D * 1.1 / seam)) }, (long ? bays : side) * 2, 3, out(s)); }
  // the walls, hanging in folds; the front one stops either side of the door
  const run = (ax: number, az: number, bx: number, bz: number, p: Piece, inset = 0, y0 = 0, y1 = wall - 0.02, folds = 0.035): void => {
    const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, nx = -dz, nz = dx, n = Math.max(1, Math.round(L / 0.62)), ph = r() * 6;
    c.sheet({ ...p, across: Math.max(1, Math.round(L / seam)) }, n, 2, (u, v) => {
      const f = folds * Math.sin(u * L * 2.7 + ph + Math.sin(u * L * 1.1)) * (1 - v * 0.8) - inset, y = mix(y0, y1, v) + (v === 0 && y0 === 0 ? 0.01 : 0);
      return [ax + dx * L * u - nx * f, y, az + dz * L * u - nz * f];
    });
  };
  const x0 = t.off - t.door / 2, x1 = t.off + t.door / 2;
  run(W, D, W, -D, cloth); run(W, -D, -W, -D, cloth); run(-W, -D, -W, D, cloth);
  if (t.door > 0) { run(-W, D, x0, D, cloth); run(x1, D, W, D, cloth); } else run(-W, D, W, D, cloth);
  c.put(0);
  // a band sewn on all round under the eaves, hanging a hand's width over the wall
  const e = O + 0.015, hang = 0.27, trim: Piece = { weave: t.trim, both: true, glow: t.lit ? 0.22 : 0 };
  for (const [ax, az, bx, bz, n] of [[-W - e, D + e, W + e, D + e, bays], [W + e, D + e, W + e, -D - e, side], [W + e, -D - e, -W - e, -D - e, bays], [-W - e, -D - e, -W - e, D + e, side]] as const) {
    const L = Math.hypot(bx - ax, bz - az);
    c.sheet({ ...trim, across: Math.max(1, Math.round(L / 1.1)) }, n * 2, 1, (u, v) => [mix(ax, bx, u), wall - 0.05 * Math.abs(Math.sin(u * Math.PI * n)) - (1 - v) * hang + 0.015, mix(az, bz, u)]);
  }
  c.put(1);
  if (t.door > 0) {
    // inside: the lining, darker folds of it over the walls, the printed band at the top, the ceiling
    const lining: Piece = { weave: "canvas", dye: t.lining, lamps: 0.8 }, i = 0.09;
    const inner = (ax: number, az: number, bx: number, bz: number) => { run(bx, bz, ax, az, lining, 0, 0, wall - 0.36, 0.025); run(bx, bz, ax, az, { weave: t.band, lamps: 0.8, up: 1 }, 0, wall - 0.36, wall - 0.02, 0); };
    inner(W - i, D, W - i, -D + i); inner(W - i, -D + i, -W + i, -D + i); inner(-W + i, -D + i, -W + i, D);
    if (x0 > -W + 0.3) inner(-W + i, D - i, x0, D - i);
    if (x1 < W - 0.3) inner(x1, D - i, W - i, D - i);
    for (const s of [0, 1, 2, 3] as const) { const long = s % 2 === 0; c.sheet({ weave: "canvas", dye: t.lining === "wine" ? "cream" : t.lining, lamps: 0.7, across: Math.round((long ? t.w : t.d) / seam), up: 1 }, long ? bays * 2 : side * 2, 3, under(s)); }
    c.put(1);
    // the door's two halves, tied back; and the one that's let down over it, on an awning's poles
    for (const s of [-1, 1]) {
      const x = s < 0 ? x0 : x1, g = Math.min(0.55, t.door * 0.24);
      c.sheet({ ...cloth, both: true, across: 1, up: 1 }, 5, 6, (u, v) => { const tie = 1 - 0.72 * Math.exp(-(((v - 0.42) / 0.2) ** 2)); return [x - s * (s < 0 ? -1 : 1) * 0 + (s < 0 ? 1 : -1) * u * g * tie, 0.02 + v * (wall - 0.06), D + 0.05 + 0.07 * Math.sin(u * 9) * tie]; });
    }
    if (t.awning > 0) {
      const w = Math.min(t.w, t.door + 1.8) / 2, z1 = D + t.awning, y1 = wall + 0.12, n = Math.max(2, Math.round(w * 2 / 2));
      c.sheet({ ...cloth, both: true, lamps: t.lit ? 0.5 : 0, across: Math.round(w * 2 / seam), up: Math.round(t.awning / seam) }, n * 2, 3, (u, v) => { const z = mix(z1, D + O, v); return [t.off + mix(-w, w, u) * (1 + 0.04 * (1 - v)), mix(y1, wall + 0.1, v) - 0.14 * Math.sin(v * Math.PI) - 0.06 * (1 - v) * Math.abs(Math.sin(u * Math.PI * n)), z]; });
      c.sheet({ ...trim, across: Math.round(w * 2 / 1.1) }, n * 2, 1, (u, v) => [t.off + mix(-w, w, u) * 1.04, y1 - 0.06 * Math.abs(Math.sin(u * Math.PI * n)) - (1 - v) * 0.24, z1 + 0.01]);
      c.put(1);
      k.lod(1);
      for (let q = 0; q <= n; q++) { const x = t.off + mix(-w, w, q / n) * 1.04; if (n > 2 && q === n / 2) continue; tube(k, [x, 0, z1], [x, y1 + 0.05, z1], 0.06, WOOD, 5); k.solid(x, z1, 0.09, 0.09, 0, y1); }
      k.lod(2);
      for (const s of [-1, 1]) { rope(k, [t.off + s * w * 1.04, y1, z1], [t.off + s * (w + 0.9), 0, z1 + 1.1]); }
    } else c.put(1);
    // the poles it stands on, a band wound round them
    k.lod(1);
    for (const x of R ? [-R, R] : [0]) { tube(k, [x, 0, 0], [x, t.top + 0.02, 0], 0.09, WOOD, 6); k.solid(x, 0, 0.12, 0.12, 0, t.top); k.lod(2); k.cyl(x, 0.95, 0, 0.062, 0.5, t.trim === "band" ? "#24305a" : "#8a2a2c", { seg: 6, caps: false }); k.lod(1); }
  } else {
    // shut: the flap that laces over, its toggles down the edge
    c.sheet({ ...cloth, both: true, across: 1, up: 1 }, 2, 2, (u, v) => [mix(-0.35, 0.4, u), v * (wall - 0.05), D + 0.05 + 0.02 * u]);
    c.put(1);
    k.lod(2);
    for (let q = 0; q < 6; q++) tube(k, [-0.44, 0.2 + q * 0.28, D + 0.07], [-0.3, 0.2 + q * 0.28, D + 0.08], 0.025, ROPE);
  }
  // finials, ropes and pegs, and the flaps over its windows rolled up
  k.lod(1);
  for (const x of R ? [-R, R] : [0]) { tube(k, [x, t.top - 0.05, 0], [x, t.top + 0.3, 0], 0.06, WOOD, 5); }
  k.lod(2);
  for (let q = 0; q <= bays; q++) { const x = mix(-W - O, W + O, q / bays); for (const s of [-1, 1]) { if (s > 0 && t.door > 0 && Math.abs(x - t.off) < t.door / 2 + (t.awning ? 0.9 : 0.15)) continue; rope(k, [x, wall, s * (D + O)], [x * 1.05, 0, s * (D + 1.35 + 0.2 * r())]); } }
  for (let q = 1; q < side; q++) for (const s of [-1, 1]) rope(k, [s * (W + O), wall, mix(-D, D, q / side)], [s * (W + 1.4), 0, mix(-D, D, q / side)]);
  if (t.use !== "cook") for (const s of [-1, 1]) for (let q = 0; q < side - 1; q++) {
    const z = mix(-D, D, (q + 1) / side);
    k.quad([s * (W + 0.05), 1.0, z + s * 0.3], [s * (W + 0.05), 1.0, z - s * 0.3], [s * (W + 0.05), 1.42, z - s * 0.3], [s * (W + 0.05), 1.42, z + s * 0.3], t.lit ? "#6d5a3c" : "#3b352c", t.lit ? { night: 0.55 } : undefined);
    k.place(s * (W + 0.08), 1.44, z - 0.34, 0, () => k.cyl(0, 0, 0, 0.045, 0.68, "#e6dfcc", { axis: "z", seg: 6 }));
  }
  // its walls, for whoever walks into them; its roof, for the camera and what's thrown
  const S = (ax: number, az: number, bx: number, bz: number) => k.solid((ax + bx) / 2, (az + bz) / 2, Math.abs(bx - ax) + 0.12, Math.abs(bz - az) + 0.12, 0, wall);
  S(W, -D, W, D); S(-W, -D, -W, D); S(-W, -D, W, -D);
  if (t.door > 0) { S(-W, D, x0, D); S(x1, D, W, D); } else S(-W, D, W, D);
  for (let q = 0; q < 3; q++) { const v = q / 3, y = mix(wall, t.top, v); k.solid(0, 0, mix(t.w + O * 2, R * 2 + 0.2, v), (t.d + O * 2) * (1 - v) + 0.2, y + 0.1, y + 0.22); }
}

// ---- a house of hair ----------------------------------------------------------------------------------------------------------

function hairTent(k: Kit, c: Cloth, t: Tent): void {
  const W = t.w / 2, D = t.d / 2, n = Math.max(2, t.peaks), hb = t.wall - 0.25, hf = t.wall + 0.22, lamps = t.lit ? 0.9 : 0;
  // up at each row of poles, sagging between them; lower behind than in front
  const rise = (u: number, k2: number) => k2 * (0.5 + 0.5 * Math.cos(u * n * Math.PI * 2)) ;
  const at = (u: number, v: number): V => {
    const x = mix(-W, W, u), z = mix(D, -D, v), f = z > 0 ? z / D : -z / D, edge = z > 0 ? hf : hb, end = Math.pow(Math.abs(2 * u - 1), 6) * 0.34;
    return [x * (1 + 0.012 * f), edge + (t.top - edge) * (1 - Math.pow(f, 1.25)) - (0.22 - rise(u, 0.22)) * (1 - 0.45 * f) - end, z];
  };
  const hair: Piece = { weave: "hair", across: Math.round(t.w / 1.6), up: 3 };
  c.sheet(hair, n * 6, 6, at);
  c.sheet({ ...hair, lamps }, n * 4, 6, (u, v) => { const p = at(1 - u, v); return [p[0], p[1] - 0.05, p[2]]; });
  // behind and at the ends, the woven walls let down from it
  const back = (u: number, v: number): V => { const p = at(1 - u, 1); return [p[0], mix(0.01, p[1], v), -D - 0.32 * (1 - v)]; };
  c.sheet({ ...hair, up: 1 }, n * 4, 1, back);
  for (const s of [-1, 1]) for (const face2 of [1, -1]) c.sheet({ weave: face2 === s ? "hair" : "saduB", up: 1, across: 3, lamps: face2 === s ? 0 : lamps }, 4, 2, (u0, v) => {
    const u = face2 > 0 ? u0 : 1 - u0, z = mix(D * 0.55, -D, u) , p = at(s > 0 ? 1 : 0, (D - z) / (2 * D));
    return [p[0] - s * (face2 === s ? 0 : 0.03), mix(0.01, p[1], v), z - 0.3 * (1 - v) * u];
  });
  c.put(0);
  const inside = (u: number, v: number, off: number): V => { const p = back(1 - u, v); return [p[0], p[1], p[2] + off]; };
  c.sheet({ weave: "saduB", across: Math.round(t.w / 1.2), up: 1, lamps }, n * 4, 2, (u, v) => inside(u, v * 0.62, 0.05));
  c.sheet({ weave: "saduA", across: Math.round(t.w / 0.8), up: 1, lamps }, n * 4, 1, (u, v) => inside(u, 0.62 + v * 0.36, 0.05));
  // the pale band sewn along its front, tasselled
  c.sheet({ weave: t.trim, across: Math.round(t.w / 0.9), both: true, glow: t.lit ? 0.25 : 0 }, n * 8, 1, (u, v) => { const p = at(u, 0); return [p[0], p[1] - 0.3 * (1 - v) + 0.01, p[2] + 0.015]; });
  // the divide between the guests' side and the household's
  const q = W - 1.75;
  for (const s of [1, -1]) c.sheet({ weave: "saduA", across: 3, up: 1, lamps }, 4, 2, (u0, v) => { const u = s > 0 ? u0 : 1 - u0, z = mix(D * 0.62, -D + 0.05, u), p = at((q + W) / t.w, (D - z) / (2 * D)); return [q - s * -0.015, v * Math.min(1.55, p[1] - 0.1), z]; });
  c.put(1);
  k.lod(1);
  for (let i = 0; i <= n; i++) {
    const u = i / n, x = mix(-W + 0.12, W - 0.12, u), p = at(u, 0), m = at(u, 0.5);
    tube(k, [p[0] * 0.985, 0, D - 0.06], [p[0] * 0.985, p[1], D - 0.04], 0.07, WOOD, 5); k.solid(p[0] * 0.985, D - 0.06, 0.09, 0.09, 0, hf);
    if (i && i < n) { tube(k, [x, 0, 0], [m[0], m[1] - 0.03, 0], 0.08, WOOD, 5); k.solid(x, 0, 0.1, 0.1, 0, t.top); }
  }
  k.lod(2);
  for (let i = 0; i <= n; i++) {
    const p = at(i / n, 0), b = at(i / n, 1);
    rope(k, p, [p[0] * 1.03, 0, D + 2.6]); rope(k, b, [b[0] * 1.03, 0, -D - 2]);
    // tassels between
    if (i < n) for (let j = 1; j < 8; j++) { const w = at((i + j / 8) / n, 0); tube(k, [w[0], w[1] - 0.28, w[2] + 0.02], [w[0], w[1] - 0.42, w[2] + 0.02], 0.035, j & 1 ? "#a5281f" : "#efe6d2"); }
  }
  for (const s of [-1, 1]) { const m = at(s > 0 ? 1 : 0, 0.5); rope(k, m, [s * (W + 2.3), 0, 0]); }
  k.solid(0, -D - 0.12, t.w, 0.3, 0, hb);
  for (const s of [-1, 1]) k.solid(s * W, -D * 0.22, 0.14, D * 1.5, 0, hb);
  k.solid(q, -D * 0.2, 0.08, D * 1.6, 0, 1.5);
  for (const [z, d, y] of [[0, D * 0.9, t.top - 0.1], [D * 0.72, D * 0.55, hf + 0.18], [-D * 0.72, D * 0.55, hb + 0.18]] as const) k.solid(0, z, t.w, d, y, y + 0.12);
}

// ---- round, one pole ------------------------------------------------------------------------------------------------------------

function bellTent(k: Kit, c: Cloth, t: Tent): void {
  const R = t.w / 2, n = 12, gap = t.door > 0 ? 0.16 : 0, cloth: Piece = { weave: "canvas", dye: t.canvas, lamps: t.lit ? -0.6 : 0, across: 8, up: 2 };
  // (round from the door's one side to its other)
  const ang = (u: number) => (gap + u * (1 - gap * 2)) * Math.PI * 2, P = (a: number, q: number, y: number): V => [Math.sin(a) * q, y, Math.cos(a) * q];
  const cone2 = (u: number, v: number, low = 0): V => { const a = u * Math.PI * 2; return P(a, mix(R + 0.14, 0.05, v), t.wall + (t.top - t.wall) * Math.pow(v, 1.12) - 0.05 * (1 - v) * Math.abs(Math.sin(a * 6)) - low); };
  c.sheet(cloth, n * 2, 3, (u, v) => cone2(u, v));
  c.sheet({ ...cloth, up: 1 }, n, 1, (u, v) => P(ang(u), R + 0.05 * (1 - v), 0.01 + v * t.wall));
  c.put(0);
  c.sheet({ weave: t.trim, across: 10, both: true, glow: t.lit ? 0.2 : 0 }, n * 2, 1, (u, v) => { const p = cone2(u, 0); return [p[0] * 1.01, p[1] - (1 - v) * 0.2, p[2] * 1.01]; });
  if (gap) {
    c.sheet({ weave: "canvas", dye: t.lining, lamps: 0.8, across: 8, up: 1 }, n, 1, (u, v) => P(ang(1 - u), R - 0.05, 0.01 + v * t.wall));
    c.sheet({ weave: "canvas", dye: t.lining, lamps: 0.8, across: 8, up: 1 }, n, 3, (u, v) => cone2(1 - u, v, 0.05));
    // (the flaps, pulled aside)
    for (const s of [-1, 1]) c.sheet({ ...cloth, both: true, across: 1, up: 1 }, 2, 2, (u, v) => { const a = s * mix(gap * Math.PI * 2, gap * Math.PI * 2 - 0.35 * (1 - v * 0.6), u); return P(a, R + 0.12 * u, 0.01 + v * t.wall); });
  }
  c.put(1);
  k.lod(1);
  tube(k, [0, 0, 0], [0, t.top + 0.28, 0], 0.07, WOOD, 5);
  k.lod(2);
  for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2; if (gap && Math.cos(a) > 0.9) continue; rope(k, P(a, R + 0.14, t.wall), P(a, R + 1.3, 0)); }
  for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI * 2; if (gap && Math.cos(a) > 0.8) continue; k.solid(Math.sin(a) * R * 0.95, Math.cos(a) * R * 0.95, R * 0.95, 0.14, 0, t.wall, a); }
  k.solid(0, 0, 0.1, 0.1, 0, t.top);
  k.solid(0, 0, R * 1.3, R * 1.3, t.top - 0.5, t.top - 0.36);
}

// ---- what's in them ----------------------------------------------------------------------------------------------------------------

/** a coffee pot: a full belly, a waist, a lid with a spike, a beak of a spout */
export function dallah(k: Kit, x: number, y: number, z: number, h: number, yaw: number, col = BRASS): void {
  k.place(x, y, z, yaw, () => {
    const s = h / 0.3, o = { gloss: 0.75, seg: 8, caps: false } as const, ring: [number, number, number][] = [[0, 0.062, 0.03], [0.03, 0.078, 0.05], [0.08, 0.07, 0.045], [0.125, 0.036, 0.035], [0.16, 0.044, 0.03]];
    for (let i = 0; i < ring.length; i++) { const [y0, r0, dh] = ring[i]!, r1 = ring[i + 1]?.[1] ?? 0.046; k.cyl(0, y0 * s, 0, r0 * s, dh * s, col, { ...o, top: r1 * s }); }
    cone(k, 0, 0.19 * s, 0, 0.05 * s, 0.075 * s, col, 8, { gloss: 0.75 }); k.cyl(0, 0.255 * s, 0, 0.007 * s, 0.045 * s, col, { seg: 4, gloss: 0.7 });
    k.beam(0, 0.135 * s, 0.03 * s, 0, 0.19 * s, 0.115 * s, 0.022 * s, col, { gloss: 0.7, tall: 0.03 * s });
    for (const [a, b] of [[[0.18, -0.04], [0.185, -0.1]], [[0.185, -0.1], [0.075, -0.112]], [[0.075, -0.112], [0.06, -0.07]]] as const) tube(k, [0, a[0] * s, a[1] * s], [0, b[0] * s, b[1] * s], 0.014 * s, col, 4, { gloss: 0.7 });
  });
}
/** a finger glass of tea on its saucer (istikana): a waist to hold it by */
export function istikana(k: Kit, x: number, y: number, z: number, full = true): void {
  k.cyl(x, y, z, 0.04, 0.008, "#e9e4d6", { seg: 8, top: 0.05, gloss: 0.4 });
  k.cyl(x, y + 0.009, z, 0.023, 0.03, full ? TEA : "#d9dedd", { seg: 7, top: 0.017, caps: false, gloss: 0.7 });
  k.cyl(x, y + 0.039, z, 0.017, 0.026, full ? TEA : "#d9dedd", { seg: 7, top: 0.024, gloss: 0.7 });
  k.cyl(x, y + 0.065, z, 0.024, 0.012, "#dfe6e6", { seg: 7, top: 0.026, caps: false, gloss: 0.8 });
}
/** a tray with its glasses, a sugar bowl, a thermos by it */
export function tray(k: Kit, x: number, z: number, y: number, glasses: number, seed: number): void {
  const r = seeded(seed);
  k.cyl(x, y, z, 0.24, 0.014, STEEL, { seg: 14, top: 0.26, gloss: 0.7 });
  for (let i = 0; i < glasses; i++) { const a = (i / glasses) * 6.28 + 0.4; istikana(k, x + Math.sin(a) * 0.165, y + 0.015, z + Math.cos(a) * 0.165, r() < 0.7); }
  k.cyl(x, y + 0.015, z, 0.045, 0.05, "#f0ece2", { seg: 8, top: 0.055, gloss: 0.4 });
}
export function flask(k: Kit, x: number, y: number, z: number, col: string): void {
  k.cyl(x, y, z, 0.07, 0.24, col, { seg: 9, gloss: 0.5 }); k.cyl(x, y + 0.24, z, 0.066, 0.06, DARK, { seg: 9, top: 0.05 }); k.beam(x, y + 0.25, z + 0.05, x, y + 0.27, z + 0.11, 0.025, DARK);
}
/** the coals: a steel trough on legs, sand in it, embers, a grid at one end with the pots keeping warm */
export function coals(k: Kit, x: number, z: number, y: number, yaw: number, seed: number): void {
  const r = seeded(seed);
  k.place(x, y, z, yaw, () => {
    const o = { gloss: 0.35 };
    k.lod(1);
    for (const s of [-1, 1]) { k.box(0, 0.16, s * 0.27, 0.98, 0.17, 0.02, STEEL, o); k.box(s * 0.48, 0.16, 0, 0.02, 0.17, 0.54, STEEL, o); }
    k.box(0, 0.17, 0, 0.94, 0.09, 0.52, "#b59a72");
    k.lod(2);
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.beam(a * 0.46, 0, b * 0.25, a * 0.46, 0.2, b * 0.25, 0.03, STEEL, o);
    // (glowing through their own ash)
    for (let i = 0; i < 16; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * 0.2, s = span(r, 0.03, 0.055), hot = r() < 0.6; k.box(-0.18 + Math.cos(a) * q * 1.2, 0.255 + r() * 0.02, Math.sin(a) * q * 0.85, s * 1.5, s, s, hot ? "#ff5a18" : "#4a4441", { yaw: r() * 3, ...(hot ? { always: 0.45 + 0.3 * r() } : null) }); }
    for (let i = 0; i < 7; i++) k.beam(0.12 + i * 0.05, 0.335, -0.26, 0.12 + i * 0.05, 0.335, 0.26, 0.01, STEEL, o);
    dallah(k, 0.2, 0.34, -0.13, 0.3, 0.6); dallah(k, 0.36, 0.34, 0.02, 0.25, -0.4, "#d3d6d8"); dallah(k, 0.2, 0.34, 0.14, 0.22, 1.4);
    k.beam(0.05, 0.31, 0.2, -0.42, 0.29, 0.13, 0.014, DARK);
  });
  k.solid(x, z, 0.98, 0.56, y, y + 0.34, yaw);
}
function heater(k: Kit, x: number, z: number, y: number, yaw: number): void {
  k.place(x, y, z, yaw, () => {
    k.lod(1);
    k.box(0, 0.05, 0, 0.44, 0.7, 0.34, "#3a3b3f", { gloss: 0.25 });
    k.lod(2);
    face(k, 0, 0.3, 0.175, 0.36, 0.34, "#201c1a");
    for (let i = 0; i < 3; i++) face(k, -0.115 + i * 0.115, 0.32, 0.18, 0.1, 0.3, "#ff7a2c", { night: 0.8 });
    for (let i = 0; i < 5; i++) k.box(0, 0.33 + i * 0.065, 0.195, 0.37, 0.008, 0.008, STEEL);
    k.box(0, 0.75, 0, 0.46, 0.02, 0.36, "#55575c"); dallah(k, 0.05, 0.77, 0, 0.2, 0.5, "#c9ccd0");
  });
  k.solid(x, z, 0.46, 0.36, y, y + 0.77, yaw);
}
/** a football match on: a pitch with its lines, a score in the corner */
function screen(k: Kit, x: number, z: number, y: number, yaw: number): void {
  k.place(x, y, z, yaw, () => {
    k.lod(1);
    k.box(0, 0, 0, 1.25, 0.42, 0.4, "#2f2a28", { gloss: 0.3 }); k.box(0, 0.5, 0, 1.18, 0.7, 0.05, "#141416", { gloss: 0.5 });
    face(k, 0, 0.53, 0.027, 1.12, 0.64, "#2f8a3c", { always: 0.32 });
    k.lod(2);
    k.box(0, 0.42, 0, 0.3, 0.09, 0.16, DARK);
    const L = "#cfe6cf", o = { always: 0.42 };
    for (const [u, v, w, h] of [[0, 0.56, 0.012, 0.5], [-0.42, 0.7, 0.2, 0.012], [-0.42, 0.95, 0.2, 0.012], [0.42, 0.7, 0.2, 0.012], [0.42, 0.95, 0.2, 0.012], [0, 0.55, 1.05, 0.01], [0, 1.07, 1.05, 0.01]] as const) face(k, u, v, 0.03, w, h, L, o);
    for (const [u, v, c] of [[-0.3, 0.8, "#d8382c"], [-0.12, 0.66, "#d8382c"], [0.08, 0.9, "#f4f2ea"], [0.26, 0.74, "#f4f2ea"], [0.33, 0.98, "#d8382c"], [-0.05, 0.98, "#f4f2ea"]] as const) face(k, u, v, 0.031, 0.022, 0.045, c, o);
    face(k, -0.42, 1.1, 0.031, 0.22, 0.045, "#1c2c50", o);
    k.box(0.42, 0.42, 0.05, 0.3, 0.05, 0.2, DARK);
  });
  k.solid(x, z, 1.25, 0.42, y, y + 1.2, yaw);
}
/** the board flicked at with a finger, its pieces about it */
function carrom(k: Kit, x: number, z: number, y: number, seed: number): void {
  const r = seeded(seed);
  k.place(x, y, z, span(r, -0.4, 0.4), () => {
    k.lod(2);
    k.box(0, 0, 0, 0.5, 0.12, 0.5, "#5a4230"); k.box(0, 0.12, 0, 0.8, 0.025, 0.8, "#d9b377", { gloss: 0.3 });
    for (const s of [-1, 1]) { k.box(0, 0.12, s * 0.385, 0.8, 0.055, 0.035, "#5a3520", { gloss: 0.3 }); k.box(s * 0.385, 0.12, 0, 0.035, 0.055, 0.8, "#5a3520", { gloss: 0.3 }); }
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.cyl(a * 0.335, 0.146, b * 0.335, 0.026, 0.002, "#1c1714", { seg: 8 });
    for (const s of [-1, 1]) { k.box(0, 0.1455, s * 0.25, 0.44, 0.002, 0.006, "#8a2a2c"); k.box(s * 0.25, 0.1455, 0, 0.006, 0.002, 0.44, "#8a2a2c"); }
    for (let i = 0; i < 13; i++) { const a = r() * 6.28, q = 0.03 + Math.sqrt(r()) * 0.24; k.cyl(Math.cos(a) * q, 0.146, Math.sin(a) * q, 0.016, 0.009, i === 0 ? "#b0282a" : i & 1 ? "#221d1a" : "#efe2c4", { seg: 7, gloss: 0.3 }); }
  });
}
function cards(k: Kit, x: number, z: number, y: number, seed: number): void {
  const r = seeded(seed);
  k.lod(2);
  for (let i = 0; i < 11; i++) k.box(x + span(r, -0.28, 0.28), y + 0.002 * i, z + span(r, -0.24, 0.24), 0.062, 0.002, 0.09, i % 4 === 0 ? "#8a2a2c" : "#f5f2ea", { yaw: r() * 3 });
}

function sitting(k: Kit, c: Cloth, t: Tent): void {
  const r = seeded(t.seed + 9), hair = t.kind === "hair", w = t.w - 0.24, d = t.d - 0.2, lamps = 0.9, L = SEAT;
  c.rug(hair ? { weave: "mat", dye: "red", across: Math.round(w / 1.2), up: 3, lamps } : { weave: "pile", dye: t.floor, across: Math.round(w / 1.4), up: 4, lamps }, 0, 0.022, 0, w, d, 0, Math.round(w / 1.3), 4);
  // the rugs, laid by hand: end to end down the middle, one lapped over the next
  const n = Math.max(1, Math.round((w - 1.2) / 3)), rw = (w - 1.1) / n + 0.12, rd = Math.min(d - 1.5, 2.6);
  for (let i = 0; i < n; i++) c.rug({ weave: i % 2 && t.rug !== "stripes" ? "stripes" : t.rug, across: t.rug === "persian" && !(i % 2) ? 1 : 2, up: 1, lamps }, ((i + 0.5) / n - 0.5) * (w - 1.1), 0.032 + 0.006 * (i % 2), 0.28 + span(r, -0.08, 0.08), rw, rd, span(r, -0.035, 0.035), 3, 3);
  if (hair) c.rug({ weave: "kilim", across: 2, up: 1, lamps }, -w * 0.18, 0.026, d / 2 + 1.1, w * 0.4, 1.9, 0.03, 3, 2);
  c.put(1);
  // the mattresses against the walls, their back cushions, an arm rest to every two
  for (const b of benches(t)) k.place(b.x, 0.03, b.z, b.yaw, () => {
    c.lamps = lampsOf(t).map(([x, y, z, q]) => { const co = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z; return [dx * co - dz * s, y, dx * s + dz * co, q] as const; });
    const parts = Math.max(1, Math.round(b.w / 2)), pw = b.w / parts;
    for (let i = 0; i < parts; i++) {
      const x = ((i + 0.5) / parts - 0.5) * b.w;
      c.block({ weave: t.cover, across: Math.round(pw / 0.8), up: 1, lamps }, x, 0, 0.02, pw - 0.04, L.high, b.d, span(r, -0.012, 0.012), 0.03);
      for (let j = 0; j < 2; j++) c.block({ weave: t.cover === "velvet" ? "velvet" : "cushion", across: 1, up: 1, lamps }, x + (j - 0.5) * pw * 0.5, L.high, -b.d / 2 + 0.17, pw * 0.5 - 0.05, 0.4, 0.17, span(r, -0.03, 0.03), 0.02, 0.2);
      if (i < parts - 1 || r() < 0.5) c.block({ weave: "velvet", across: 1, up: 1, lamps }, x + pw / 2 - (i < parts - 1 ? 0 : 0.16), L.high + 0.02, 0.06, 0.2, 0.22, 0.52, span(r, -0.08, 0.08), 0.035);
    }
    c.put(2);
  });
  c.lamps = lampsOf(t);
  // what they sit round
  const [hx, hz] = hearthOf(t), y = 0.04;
  if (t.heat === "coals") coals(k, hx, hz, y, 0.06, t.seed); else if (t.heat === "heater") heater(k, hx, hz - 0.2, y, 0);
  k.lod(2);
  tray(k, hx - 0.95, hz + 0.35, y, 6, t.seed + 1); flask(k, hx - 1.3, y, hz + 0.15, "#a83232"); flask(k, hx - 1.25, y, hz + 0.42, "#d8d4c8");
  tray(k, -w * 0.3, -d * 0.12, y, 4, t.seed + 2);
  // (dates, a box of tissues)
  k.cyl(-w * 0.3 + 0.4, y, -d * 0.12 + 0.1, 0.09, 0.05, "#8a6a3c", { seg: 9, top: 0.13 }); for (let i = 0; i < 8; i++) k.box(-w * 0.3 + 0.4 + span(r, -0.07, 0.07), y + 0.045 + 0.008 * (i & 1), -d * 0.12 + 0.1 + span(r, -0.07, 0.07), 0.035, 0.018, 0.018, "#4a2614", { yaw: r() * 3, gloss: 0.3 });
  k.box(w * 0.18, y, -d * 0.1, 0.24, 0.08, 0.12, "#5c7fa8"); k.box(w * 0.18, y + 0.08, -d * 0.1, 0.09, 0.03, 0.02, "#ffffff");
  if (t.game === "carrom") carrom(k, -w * 0.26, d * 0.16, y, t.seed); else if (t.game === "cards") cards(k, -w * 0.24, d * 0.12, y + 0.004, t.seed);
  if (t.tv) screen(k, t.w / 2 - 1.05, -t.d / 2 + 0.62, 0.03, -0.42);
  if (hair) {
    // behind the divide: the bedding piled up, a chest, the big water jug
    for (let i = 0; i < 5; i++) c.block({ weave: (["stripes", "velvet", "kilim", "stripes", "cushion"] as const)[i]!, across: 1, up: 1, lamps: 0.6 }, t.w / 2 - 0.95 + span(r, -0.03, 0.03), 0.03 + i * 0.15, -t.d / 2 + 0.75, 1.2, 0.13, 0.7, span(r, -0.05, 0.05), 0.02);
    c.put(2);
    k.lod(2);
    k.box(t.w / 2 - 0.85, 0.03, 0.35, 0.9, 0.42, 0.45, "#6b4226", { gloss: 0.3 }); for (const s of [-1, 1]) k.box(t.w / 2 - 0.85 + s * 0.3, 0.03, 0.35, 0.05, 0.43, 0.46, BRASS, { gloss: 0.6 });
  }
}

function sleeping(k: Kit, c: Cloth, t: Tent): void {
  if (!(t.door > 0)) return;
  const r = seeded(t.seed + 4), lamps = 0.9, bell = t.kind === "bell", w = bell ? t.w * 0.68 : t.w - 0.3, d = bell ? t.d * 0.68 : t.d - 0.3;
  c.rug({ weave: "mat", dye: r() < 0.5 ? "green" : "blue", across: 3, up: 2, lamps }, 0, 0.022, 0, w, d, 0, 3, 3);
  c.rug({ weave: "stripes", across: 1, up: 1, lamps }, 0, 0.032, d * 0.16, w * 0.6, d * 0.5, span(r, -0.1, 0.1), 2, 2);
  const beds = w > 3.2 ? 3 : 2;
  for (let i = 0; i < beds; i++) {
    const x = ((i + 0.5) / beds - 0.5) * (w - 0.2), z = -d / 2 + 1.02, made = r() < 0.6;
    c.block({ weave: "canvas", dye: "white", lamps }, x, 0.03, z, 0.82, 0.15, 1.9, 0, 0.02);
    c.block({ weave: "canvas", dye: "plain", lamps }, x, 0.18, z - 0.72, 0.6, 0.1, 0.34, span(r, -0.1, 0.1), 0.05);
    c.block({ weave: (["velvet", "stripes", "kilim"] as const)[i % 3]!, across: 1, up: made ? 2 : 1, lamps }, x + (made ? 0 : 0.03), 0.18, made ? z + 0.28 : z + 0.7, 0.86, made ? 0.05 : 0.24, made ? 1.36 : 0.46, span(r, -0.06, 0.06), 0.03);
  }
  c.put(2);
  k.lod(2);
  k.box(w / 2 - 0.35, 0.03, d / 2 - 0.6, 0.5, 0.3, 0.32, "#3f5a78"); k.box(w / 2 - 0.35, 0.33, d / 2 - 0.6, 0.3, 0.02, 0.05, DARK);
}

function cooking(k: Kit, c: Cloth, t: Tent): void {
  const W = t.w / 2, D = t.d / 2;
  c.rug({ weave: "mat", dye: "green", across: 3, up: 2, lamps: 0.9 }, 0, 0.022, 0, t.w - 0.2, t.d - 0.2, 0, 3, 3); c.put(1);
  k.lod(1);
  k.box(0, 0.72, -D + 0.42, t.w - 0.5, 0.04, 0.6, "#c7cbcd", { gloss: 0.4 }); k.solid(0, -D + 0.42, t.w - 0.5, 0.6, 0, 0.76);
  k.box(-W + 0.4, 0.03, 0.4, 0.55, 1.35, 0.6, "#eceae4", { gloss: 0.3 }); k.solid(-W + 0.4, 0.4, 0.55, 0.6, 0, 1.4);
  k.lod(2);
  for (const s of [-1, 1]) for (const z of [0.15, 0.69]) k.beam(s * (W - 0.35), 0, -D + z, s * (W - 0.35), 0.72, -D + z, 0.035, STEEL);
  k.box(-0.3, 0.76, -D + 0.42, 0.7, 0.09, 0.38, "#3a3b3f", { gloss: 0.3 });
  for (const [x, q, h] of [[-0.47, 0.15, 0.2], [-0.13, 0.12, 0.14], [0.55, 0.2, 0.3], [0.98, 0.1, 0.1]] as const) { k.cyl(x, x < 0.2 ? 0.86 : 0.76, -D + 0.42, q, h, "#c9cdd0", { seg: 10, gloss: 0.65 }); k.cyl(x, (x < 0.2 ? 0.86 : 0.76) + h, -D + 0.42, q * 1.03, 0.02, "#aeb3b6", { seg: 10, top: q * 0.5, gloss: 0.6 }); }
  for (let i = 0; i < 3; i++) k.box(W - 0.4, 0.03 + i * 0.17, 0.2 + (i & 1) * 0.04, 0.42, 0.16, 0.7, ["#e3d9bf", "#d9ccaa", "#e8e0cc"][i]!);
  for (let i = 0; i < 4; i++) k.cyl(W - 0.35 - i * 0.02, 0.03, 0.78 + i * 0.24, 0.1, 0.3, "#cfe2ea", { seg: 7, gloss: 0.5 });
}

/** One of them, pitched, with all that's in it. `out`: its lamps, in the world, for the ground and whoever's in it. */
export function tent(k: Kit, t: Tent, out?: [number, number, number][] | null): void {
  k.place(t.x, 0, t.z, t.yaw, () => {
    const c = new Cloth(k), lamps = lampsOf(t);
    c.lamps = lamps;
    if (t.kind === "pole") poleTent(k, c, t); else if (t.kind === "hair") hairTent(k, c, t); else bellTent(k, c, t);
    if (t.use === "sit" || t.use === "women") sitting(k, c, t); else if (t.use === "sleep") sleeping(k, c, t); else cooking(k, c, t);
    k.lod(2);
    for (const [x, y, z] of lamps) {
      tube(k, [x, y + 0.08, z], [x, t.kind === "hair" ? t.top - 0.1 : Math.min(t.top - 0.1, y + 0.6), z], 0.012, DARK);
      k.cyl(x, y + 0.03, z, 0.018, 0.06, DARK, { seg: 5 });
      k.ball(x, y, z, 0.038, "#ffe0a0", { night: 1, seg: 6 });
      if (t.door > 0) k.lampLight(out, x, y, z);
    }
  });
}
