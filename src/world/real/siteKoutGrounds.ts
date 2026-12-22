/**
 * What lies round Al Kout (siteSouth.ts): its two big car parks, islands of marked bays nose to nose either
 * side of a kerbed row of trees, between the lanes the map has; the walks by the water beside them, by the
 * marina and by the fishing harbour; and the garden on the north wing's landward side. All read off the
 * satellite picture; places and outlines in sitesSouth.ts.
 */
import { rng, type Kit } from "../kit/Kit";
import * as props from "../kit/lib/props";
import { parked } from "../traffic/vehicles";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { hang, lamp, palm, tree, upQuad } from "./siteBuildersExtra";
import { KOUT_GARDEN, KOUT_LAWN, KOUT_LAWN_S, KOUT_PARKS, KOUT_WALK_N, KOUT_WALKS, parkRing, walkPoint } from "./sitesSouth";
import { chained, deck, hedgeRow, steps, turf, turned } from "./southParts";

type Builder = (k: Kit, c: SiteCtx) => void | Generator<void, void, unknown>;

const TAR = "#5b5955", LINE = "#dcdad2", KERB = "#cfc9ba", GRASS = "#66883f", PAVE = "#bfb29b", PAVE2 = "#a8987f", COPE = "#b3aa97", LEAF = "#4f7434";
/** a bay's width and depth */
const BAY = 2.6, DEEP = 5.0;

/** a painted line on the ground from a to b (own x, z), `w` wide */
function painted(k: Kit, c: SiteCtx, a: P2, b: P2, lift: number, w = 0.12): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L * w / 2, nz = (b[0] - a[0]) / L * w / 2, at = (p: P2, s: number): [number, number, number] => { const x = p[0] + nx * s, z = p[1] + nz * s; return [x, c.ground(x, z) + lift, z]; };
  upQuad(k, at(a, 1), at(b, 1), at(b, -1), at(a, -1), LINE);
}
/** a kerbed bed at (x, z), its long side along the frame's z: earth and a low clipped hedge, or grass */
function bed(k: Kit, w: number, d: number, y: number, o: { hedge?: string; h?: number } = {}): void {
  k.lod(0);
  k.box(0, y - 0.35, 0, w, 0.52, d, KERB, { grain: "stone" });
  k.solid(0, 0, w, d, y - 0.35, y + 0.17);
  k.lod(1);
  k.box(0, y + 0.17, 0, w - 0.32, o.hedge ? o.h ?? 0.4 : 0.04, d - 0.32, o.hedge ?? GRASS, { grain: o.hedge ? "leaf" : "grass" });
  k.lod(0);
}
/** a lamp mast with two arms */
function mast(k: Kit, c: SiteCtx, x: number, z: number, y: number, yaw: number, h = 8.5): void {
  k.place(x, y, z, yaw, () => {
    k.lod(1);
    k.cyl(0, 0, 0, 0.12, h, "#6a7074", { seg: 6, caps: false, top: 0.07 }); k.box(0, 0, 0, 0.42, 0.5, 0.42, "#8d9092");
    k.box(0, h - 0.06, 0, 2.6, 0.1, 0.1, "#6a7074");
    for (const e of [-1, 1]) { k.box(e * 1.45, h - 0.1, 0, 0.7, 0.14, 0.3, "#4d5256"); k.box(e * 1.45, h - 0.14, 0, 0.6, 0.05, 0.24, "#fff1d0", { night: 1 }); }
    k.solid(0, 0, 0.4, 0.4, 0, h);
    k.lampLight(c.life.lamps, 0, h - 0.3, 0);
    k.lod(0);
  });
}

/** one island of a car park: tarmac, two rows of bays nose to nose, a planted strip between them, a planted bed at each end, cars in rather more than a third of the bays */
function* carPark(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const i = Number(c.site.id.slice(-1)) - 1, p = KOUT_PARKS[i]!, { a, b, w } = p, L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, yaw = Math.atan2(dx, dz), r = rng(8800 + i);
  // (s along it, q across: +q is the frame's own +x at `yaw`)
  const at = (s: number, q: number): P2 => [a[0] + dx * s + dz * q, a[1] + dz * s - dx * q];
  turf(k, c, parkRing(p), TAR, 0.05, 7, "sand");
  yield;
  const STRIP = Math.min(1.7, w - 2 * DEEP - 0.6), END = 5.2, n = Math.floor((L - 2 * END) / BAY), s0 = (L - n * BAY) / 2, f = STRIP / 2;
  k.lod(1);
  for (let j = 0; j <= n; j++) for (const e of [-1, 1]) painted(k, c, at(s0 + j * BAY, e * (f + 0.05)), at(s0 + j * BAY, e * (f + DEEP)), 0.085);
  yield;
  // the strip: beds of 4 bays with a tree in each, a gap to step through between
  for (let j = 0; j + 1 < n; j += 4) {
    const m = Math.min(4, n - j), d = m * BAY - 1.1, s = s0 + (j + m / 2) * BAY, [x, z] = at(s, 0), y = c.ground(x, z) + 0.05;
    k.place(x, 0, z, yaw, () => bed(k, STRIP, d, y, (j / 4) % 2 ? { hedge: LEAF, h: 0.45 } : {}));
    if ((j / 4) % 4 === 1 && L > 60) mast(k, c, ...at(s + d / 2 - 0.5, 0), y + 0.17, yaw);
    if (i < 4 || (j / 4) % 2) tree(k, x, z, 40 + i * 31 + j, j % 3 ? "shade" : "garden", y + 0.1); else palm(k, x, z, 6.4 + r() * 1.6, 70 + i * 13 + j, y + 0.1);
    if (j % 8 === 4) yield;
  }
  yield;
  for (const [s, e] of [[1.9, 1], [L - 1.9, -1]] as const) {
    const [x, z] = at(s, 0), y = c.ground(x, z) + 0.05, W = w - 7.2;
    k.place(x, 0, z, yaw, () => { bed(k, W, 2.4, y); k.lod(1); k.box(0, y + 0.21, e * 0.5, W - 0.9, 0.5, 0.8, "#b14a78", { grain: "leaf" }); k.lod(0); });
    for (const q of [-1, 1]) palm(k, ...at(s, q * (W / 2 - 1.2)), 6.8 + r() * 1.4, 300 + i * 7 + (e > 0 ? 0 : 3) + q, y + 0.15);
  }
  yield;
  let cars = 0;
  for (let j = 0; j < n; j++) for (const e of [-1, 1]) {
    if (r() > 0.42) continue;
    const [x, z] = at(s0 + (j + 0.5) * BAY + (r() - 0.5) * 0.2, e * (f + DEEP / 2 + 0.15)), y = c.ground(x, z) + 0.06;
    k.place(x, y, z, yaw + (r() < 0.75 ? -e : e) * Math.PI / 2 + (r() - 0.5) * 0.05, () => parked(k, "car", 5000 + i * 200 + j * 2 + (e > 0 ? 1 : 0)));
    if (++cars % 8 === 0) yield;
  }
}

/** big pale rocks tipped along the water's edge (as the marina's banks are), from q0 to q1 off a line */
function* riprap(k: Kit, c: SiteCtx, l: { a: P2; b: P2 }, s0: number, s1: number, q0: number, q1: number, seed: number, not?: (x: number, z: number) => boolean): Generator<void, void, unknown> {
  const r = rng(seed);
  let n = 0;
  for (let s = s0; s < s1; s += 1.55) {
    const q = q0 + r() * (q1 - q0), [x, z] = walkPoint(l, s + r(), q), y = c.ground(x, z), h = 0.5 + r() * 0.5;
    if (y < c.sea - 0.8 || not?.(x, z)) continue;
    k.lod(1);
    k.place(x, y - h * 0.35, z, r() * 6, () => {
      // (a rough block: a box with its corners pushed about, three sides and a top seen)
      const w = h * (0.9 + r() * 0.7), d = h * (0.7 + r() * 0.5), j = (): number => 0.78 + r() * 0.44, P = [[-w, -d], [-w, d], [w, d], [w, -d]].map(([u, v]) => [u! * j(), v! * j()] as P2), T = P.map(([u, v]): [number, number, number] => [u * 0.62, h * j(), v * 0.62]), col = ["#cfc6b2", "#bdb39f", "#d9d1bf", "#aba08c"][Math.floor(r() * 4)]!;
      for (let i = 0; i < 4; i++) { const u = P[i]!, v = P[(i + 1) % 4]!; k.quad([u[0], -0.2, u[1]], [v[0], -0.2, v[1]], T[(i + 1) % 4]!, T[i]!, col, { grain: "stone" }); }
      upQuad(k, T[0]!, T[1]!, T[2]!, T[3]!, col, { grain: "stone" });
    });
    k.lod(0);
    if (++n % 24 === 0) yield;
  }
}

/** the walk between the north car park and the marina: a row of bays along the lane, a lawn of palms, the paved walk with its seats and lamps, grass to the rocks; paved right across before the marina's gate, and on to the north quay's steps */
function* walkNorth(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const l = KOUT_WALKS.north, L = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]), dx = (l.b[0] - l.a[0]) / L, dz = (l.b[1] - l.a[1]) / L, yaw = Math.atan2(dx, dz), r = rng(4242), at = (s: number, q: number): P2 => walkPoint(l, s, q), g = (p: P2): number => c.ground(p[0], p[1]);
  const strip = (s0: number, s1: number, q0: number, q1: number, col: string, lift: number, grain: "sand" | "grass" | "pave", cell = 6.5): void => turf(k, c, [at(s0, q0), at(s1, q0), at(s1, q1), at(s0, q1)], col, lift, cell, grain);
  // (where the marina's gate stands off it)
  const G0 = 37, G1 = 66, BAYS = 7.2;
  strip(0, L, 1.8, BAYS, TAR, 0.05, "sand"); yield;
  strip(0, L, 10.4, 14.6, PAVE, 0.075, "pave"); yield;
  strip(0, G0, 14.6, 18.2, GRASS, 0.05, "grass"); strip(G1, L, 14.6, 18.2, GRASS, 0.05, "grass"); strip(G0, G1, 14.6, 19.6, PAVE2, 0.07, "pave"); yield;
  // the paved end of it, up to the north quay's steps
  turf(k, c, [at(L, 1.8), ...KOUT_WALK_N.slice(2, 6), at(L, 18.2)], PAVE, 0.075, 6, "pave");
  yield;
  k.lod(1);
  for (let s = 1; s < L - 1; s += BAY) painted(k, c, at(s, 2.2), at(s, 7.0), 0.085);
  yield;
  // the lawn between the bays and the walk: kerbed, broken where paths cross it
  let cars = 0;
  for (let i = 0, s = 0.6; s + 7 < L; s += 10.4, i++) {
    const d = 8.6, m = s + d / 2, [x, z] = at(m, 8.8), y = c.ground(x, z) + 0.05;
    k.place(x, 0, z, yaw, () => { bed(k, 3.0, d, y); k.lod(1); if (i % 2) k.box(0.7, y + 0.2, 0, 0.8, 0.6, d - 1.4, i % 4 === 1 ? "#a9446f" : LEAF, { grain: "leaf" }); k.lod(0); });
    for (const e of [-2.4, 2.4]) if (i % 3 === 2) { if (e < 0) tree(k, ...at(m, 8.7), 90 + i, "shade", y + 0.1); } else palm(k, ...at(m + e, 8.5), 7 + r() * 1.8, 400 + i * 2 + (e > 0 ? 1 : 0), y + 0.1);
    strip(s + d, s + 10.4, BAYS, 10.4, PAVE2, 0.07, "pave", 9);
    if (i % 2) lamp(k, c.life, ...at(m, 14.2), 4.6, g(at(m, 14.2)) + 0.05);
    else { const [bx, bz] = at(m, 13.9); k.place(bx, g([bx, bz]) + 0.075, bz, yaw + Math.PI / 2, () => props.bench(k)); hang(k, c.life, "sit", bx, bz, yaw + Math.PI / 2, 2, 1, g([bx, bz])); }
    if (i % 4 === 1) mast(k, c, ...at(m + 4.0, 7.55), y, yaw, 8);
    if (i % 2) yield;
  }
  for (let s = 1 + BAY / 2, j = 0; s < L - 2; s += BAY, j++) if (r() < 0.45) { const [x, z] = at(s, 4.7), y = c.ground(x, z) + 0.06; k.place(x, y, z, yaw + Math.PI / 2 * (r() < 0.8 ? 1 : -1), () => parked(k, "car", 7100 + j)); if (++cars % 8 === 0) yield; }
  yield;
  for (const s of [12, 30, 78, 96, 118]) hang(k, c.life, "stroll", ...at(s, 12.5), 0, 4, 1.6, g(at(s, 12.5)));
  // the end: urns of the way through, a bed of palms in its middle
  { const m = at(L + 2.4, 11.4), y = g(m) + 0.05; k.place(m[0], 0, m[1], yaw, () => bed(k, 4.6, 3.4, y, { hedge: LEAF, h: 0.5 })); palm(k, m[0], m[1], 8.4, 777, y + 0.2); hang(k, c.life, "chat", ...at(L + 2.2, 15), 0, 3, 1.2, g(at(L + 2, 12))); }
  yield;
  // the rocks down to the water, either side of the gate
  yield* riprap(k, c, l, 0, G0 - 1, 19.2, 27.4, 11); yield* riprap(k, c, l, 2, G0 - 1, 21, 27.4, 12); yield* riprap(k, c, l, G1 + 1, L + 6, 19.2, 27.4, 13); yield* riprap(k, c, l, G1 + 1, L + 6, 21, 27.4, 14);
}

/** the walk between the south car park and the fishing harbour: palms and lawn along the lane, and a stone quay over the water with its seats, lamps and chain */
function* walkSouth(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const l = KOUT_WALKS.south, L = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]), dx = (l.b[0] - l.a[0]) / L, dz = (l.b[1] - l.a[1]) / L, yaw = Math.atan2(dx, dz), r = rng(515), at = (s: number, q: number): P2 => walkPoint(l, s, q), D = c.sea + 2.45, Q = 11.6, g = (p: P2): number => c.ground(p[0], p[1]);
  turf(k, c, [at(0, 3.1), at(L, 3.1), at(L, 5), at(0, 5)], PAVE2, 0.07, 6.5, "pave"); turf(k, c, [at(0, 10), at(L, 10), at(L, 11), at(0, 11)], PAVE2, 0.07, 6.5, "pave");
  yield;
  for (let i = 0, s = 0.4; s + 8 < L; s += 11, i++) {
    const d = 9, m = s + d / 2, [x, z] = at(m, 7.5), y = c.ground(x, z) + 0.05;
    k.place(x, 0, z, yaw, () => { bed(k, 5.0, d, y); k.lod(1); if (i % 2) { k.box(-1.5, y + 0.2, 0, 0.8, 0.6, d - 1.4, i % 4 === 1 ? "#a9446f" : LEAF, { grain: "leaf" }); } k.lod(0); });
    for (const [e, q] of [[-2.8, 7.2], [2.8, 7.9]] as const) if (i % 3 === 1) { if (e < 0) tree(k, ...at(m, 7.5), 190 + i, "shade", y + 0.1); } else palm(k, ...at(m + e, q), 7.4 + r() * 1.8, 600 + i * 2 + (e > 0 ? 1 : 0), y + 0.1);
    if (s + 11 < L) turf(k, c, [at(s + d, 5), at(s + 11, 5), at(s + 11, 10), at(s + d, 10)], PAVE2, 0.07, 9, "pave");
    if (i % 2) yield;
  }
  yield;
  deck(k, [at(0, Q), at(L, Q), at(L, 20.4), at(0, 20.4)], D, c.sea - 2.2, PAVE, COPE, "slab");
  // (two or three steps up onto it, all along)
  for (let i = 0; i < 6; i++) { const s = (i + 0.5) * L / 6, m = at(s, Q), lo = g(at(s, Q - 0.7)) + 0.07, n = Math.max(2, Math.round((D - lo) / 0.16)); k.place(m[0], 0, m[1], yaw - Math.PI / 2, () => steps(k, L / 6 + 0.02, D, lo, n, 0.36, "#c9c1b0", "#a89f8c")); }
  chained(k, at(0.6, 20), at(L - 0.6, 20), D, 6);
  for (let i = 0; i < 8; i++) { const s = (i + 0.5) * L / 8, p = at(s, 13.2); if (i % 2) lamp(k, c.life, p[0], p[1], 4.6, D); const b = at(s + 4, 18.6); k.place(b[0], D, b[1], yaw + Math.PI / 2, () => props.bench(k)); hang(k, c.life, "sit", b[0], b[1], yaw + Math.PI / 2, 2, 1, D); }
  for (const s of [20, 55, 92]) hang(k, c.life, "stroll", ...at(s, 16), 0, 4, 1.8, D);
  yield;
  // small boats along it
  for (let i = 0; i < 6; i++) { const [x, z] = at(9 + i * 17.5 + r() * 3, 21.9); if (c.coast(x, z) < 0) k.place(x, c.sea + 0.1, z, yaw + (r() - 0.5) * 0.08, () => props.fishingBoat(k, 700 + i)); yield; }
}

/** the lawns along the main road (one before the north car park, one before the mall): palms in a row down the road's side, shade trees, round beds of flowers, a paved path across where people come over from the bus stop */
function* lawn(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const south = c.site.id === "kout-lawn-s", P = south ? KOUT_LAWN_S : KOUT_LAWN, g = (x: number, z: number): number => c.ground(x, z), r = rng(61);
  turf(k, c, P, GRASS, 0.05, 6.5, "grass");
  yield;
  // (a kerb round it, laid in short lengths over the ground's rise and fall)
  for (let i = 0; i < P.length; i++) {
    const a = P[i]!, b = P[(i + 1) % P.length]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 7));
    for (let j = 0; j < n; j++) { const x = a[0] + (b[0] - a[0]) * (j + 0.5) / n, z = a[1] + (b[1] - a[1]) * (j + 0.5) / n; k.lod(1); k.box(x, g(x, z) - 0.15, z, 0.24, 0.27, L / n + 0.05, KERB, { grain: "stone", yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) }); k.lod(0); }
  }
  yield;
  if (south) {
    // (two paths across to the mall's front, a bench by each; the kerb's no more than a step)
    for (const p of [[[-147.2, -21.5], [-147.2, -18], [-130.6, -18], [-132, -21.5]], [[-120, 51.4], [-118.6, 54.8], [-92.6, 54.8], [-94.2, 51.4]]] as P2[][]) turf(k, c, p, PAVE, 0.085, 6, "pave");
    for (const [x, z, a] of [[-140, -16.9, 0], [-108, 56, 0], [-138, -22.8, Math.PI]] as const) { k.place(x, g(x, z) + 0.05, z, a, () => props.bench(k)); hang(k, c.life, "sit", x, z, a, 2, 1, g(x, z) + 0.05); }
    hang(k, c.life, "stroll", -106, 53, 0, 3, 1.5, g(-106, 53));
    yield;
    // (the row down the road's side, its line a step in from the kerb)
    const W = P.slice(0, 10); let s = 3, n = 0;
    for (let i = 0; i + 1 < W.length; i++) {
      const a = W[i]!, b = W[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
      for (; s < L; s += 8.5) { const x = a[0] + dx * s + dz * 1.9, z = a[1] + dz * s - dx * 1.9; if (Math.abs(z + 19.7) > 3 && Math.abs(z - 53) > 3) palm(k, x, z, 7.6 + r() * 1.6, 960 + n, g(x, z)); if (++n % 4 === 3) yield; }
      s -= L;
    }
    yield;
    for (const [i, [x, z]] of ([[-141, -48], [-140.6, -34], [-136.4, -8], [-129.8, 2], [-134, 14], [-124.6, 14], [-129, 28], [-117.6, 25.6], [-119.6, 38], [-109.6, 40], [-108.4, 66], [-98.4, 62], [-104, 75.6], [-93.4, 71]] as P2[]).entries()) { tree(k, x, z, 980 + i, i % 3 === 1 ? "garden" : "shade", g(x, z)); if (i % 5 === 4) yield; }
    yield;
  } else {
    for (let i = 0; i < 9; i++) { const z = -128 + i * 8, x = -147.2 + (i > 3 ? 1.8 : 0.4 + i * 0.3) + 1.2; palm(k, x, z, 7.6 + r() * 1.6, 900 + i, g(x, z)); if (i % 3 === 2) yield; }
    for (const [i, [x, z]] of ([[-137.4, -92], [-136.4, -79], [-139, -67], [-142.4, -108]] as P2[]).entries()) tree(k, x, z, 940 + i, i % 2 ? "garden" : "shade", g(x, z));
  }
  for (const [i, [x, z]] of ((south ? [[-142.4, -41], [-142, -28], [-136.2, 3], [-129.6, 20.6], [-114.6, 32], [-111, 47], [-111.6, 60.4], [-101, 69]] : [[-141.6, -99], [-140.6, -85.5], [-139.6, -73]]) as P2[]).entries()) { k.lod(1); k.place(x, g(x, z), z, 0, () => { turned(k, 0, 0, 0, [[2.3, 0], [2.2, 0.34], [1.7, 0.42]], 12, LEAF, { grain: "leaf" }); turned(k, 0, 0.36, 0, [[1.75, 0], [1.6, 0.26], [0, 0.36]], 12, ["#b8447a", "#c9762c", "#b8447a", "#d8d2c4"][i % 4]!, { grain: "leaf" }); }); k.lod(0); }
}

/** the garden on the north wing's landward side: lawns and beds behind a clipped hedge, a path along the shops' windows and one across, palms and shade trees */
function* garden(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const g = (x: number, z: number): number => c.ground(x, z), P = KOUT_GARDEN, r = rng(99);
  turf(k, c, [[-68.4, -104.2], [-68.4, -59.6], [-64, -59.6], [-64, -104.2]], PAVE, 0.075, 6, "pave");
  turf(k, c, [[-87.8, -83.4], [-87.8, -80.2], [-68.4, -80.2], [-68.4, -83.4]], PAVE, 0.075, 6, "pave");
  yield;
  turf(k, c, [[-87.6, -80.2], [-87.6, -59.6], [-68.4, -59.6], [-68.4, -80.2]], GRASS, 0.05, 6, "grass"); turf(k, c, [[-84.8, -98.8], [-87.6, -92], [-87.6, -83.4], [-68.4, -83.4], [-68.4, -104.2], [-80, -104.2]], GRASS, 0.05, 6, "grass");
  yield;
  // the hedge along the street's side, a gap where the path comes in
  for (const [a, b] of [[P[5]!, P[0]!], [P[0]!, P[1]!], [P[1]!, [-88, -84]], [[-88, -79.6], P[2]!]] as [P2, P2][]) { const m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 7)); for (let i = 0; i < m; i++) { const p: P2 = [a[0] + (b[0] - a[0]) * i / m, a[1] + (b[1] - a[1]) * i / m], q: P2 = [a[0] + (b[0] - a[0]) * (i + 1) / m, a[1] + (b[1] - a[1]) * (i + 1) / m]; hedgeRow(k, [p[0] + 0.5, p[1]], [q[0] + 0.5, q[1]], g((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), 0.95, 0.9, LEAF); } }
  yield;
  // beds of flowers along the path, round pools of colour in the lawns
  for (const [x, z, w, d, col] of [[-78, -85.2, 14, 1.4, "#b8447a"], [-78, -78.4, 14, 1.4, "#c9762c"], [-70.2, -70, 1.4, 14, "#b8447a"], [-70.2, -93.5, 1.4, 14, "#c9762c"]] as const) { const y = g(x, z); k.lod(1); k.box(x, y - 0.2, z, w, 0.42, d, "#5b7d3a", { grain: "leaf" }); k.box(x, y + 0.22, z, w - 0.4, 0.14, d - 0.4, col, { grain: "leaf" }); k.lod(0); }
  for (const [i, [x, z]] of ([[-84, -63], [-84, -69.5], [-84, -76], [-84, -87.5], [-83, -94], [-76, -101.5], [-71.5, -101]] as P2[]).entries()) { palm(k, x, z, 7.4 + r() * 2, 820 + i, g(x, z)); if (i % 3 === 2) yield; }
  for (const [i, [x, z]] of ([[-77, -65], [-75.5, -74], [-77, -91], [-75, -97]] as P2[]).entries()) tree(k, x, z, 860 + i, i % 2 ? "garden" : "shade", g(x, z));
  yield;
  for (const [x, z] of [[-67.8, -66], [-67.8, -98], [-86, -79.4], [-74, -84.1]] as const) lamp(k, c.life, x, z, 4.4, g(x, z));
  for (const [x, z, a] of [[-66.6, -74, -Math.PI / 2], [-66.6, -90, -Math.PI / 2], [-80, -80.8, Math.PI]] as const) { k.place(x, g(x, z) + 0.075, z, a, () => props.bench(k)); hang(k, c.life, "sit", x, z, a, 2, 1, g(x, z)); }
  hang(k, c.life, "stroll", -66.2, -82, 0, 4, 2, g(-66.2, -82));
}

export const KOUT_GROUNDS_BUILDERS: Record<string, Builder> = { koutPark: carPark, koutWalkN: walkNorth, koutWalkS: walkSouth, koutGarden: garden, koutLawn: lawn };

