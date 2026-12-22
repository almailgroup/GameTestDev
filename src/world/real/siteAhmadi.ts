/**
 * Al Ahmadi, the oil town, and its Ahmad Al-Jaber Oil and Gas Exhibition.
 *
 * The town was laid out on its ridge in 1947 for the oil company: low houses of pale brick under red
 * tiles, each in its own garden behind clipped hedges, streets lined with trees, green roundabouts. Three
 * of its blocks round one of those roundabouts stand here as they lie: each house on its real outline and
 * at its real turn (sitesSouth.ts has the ground), its look from the old photographs of the town.
 *
 * The exhibition (2016) stands off the road north of the town: a round building, a ring of pale stone
 * galleries about a grey metal roof that rises like a shallow cone to a glass viewing drum, and sweeps out
 * to the east over the entrance; before it a paved court and a long walk between lantern bollards, palms
 * and cycads, the car park's white tensioned shades either side.
 */
import * as THREE from "three";
import { rng, type Kit } from "../kit/Kit";
import * as props from "../kit/lib/props";
import { inRing, offsetRing, ringFill } from "../kit/lib/malls";
import { parked } from "../traffic/vehicles";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { hang, palm, plaque, tree } from "./siteBuildersExtra";
import { AHMADI_BLOCKS, EXHIBITION_GROUND, EXHIBITION_WALK } from "./sitesSouth";
import { archWall, box4, clip, coping, deck, eachEdge, hedgeRow, hip, mass, ngon, onWall, scatter, slab, steps, TAU, turf, turned, type V3 } from "./southParts";

type Builder = (k: Kit, c: SiteCtx) => void | Generator<void, void, unknown>;

const LAWN = "#6f9546", ROUGH = "#a39a6b", PATH = "#cbbfa6", GRAVEL = "#c4b18d", HEDGE = "#476b31", TILE = ["#a5523c", "#9b4936", "#ad5c44", "#914333"], BRICK = ["#d0b48c", "#c8a67c", "#d8c29c", "#c09a72"], WHITE = "#f2efe6";

// ---- the company's houses -----------------------------------------------------------------------------------------

/** how far it is from (x, z) towards (dx, dz) to the ring's edge */
function toEdge(x: number, z: number, dx: number, dz: number, r: readonly P2[]): number {
  let best = Infinity;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!, ex = b[0] - a[0], ez = b[1] - a[1], den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-6) continue;
    const t = ((a[0] - x) * ez - (a[1] - z) * ex) / den, u = ((a[0] - x) * dz - (a[1] - z) * dx) / den;
    if (t > 0 && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best;
}

/** and to where it leaves it for good (0: it never meets it) */
function farEdge(x: number, z: number, dx: number, dz: number, r: readonly P2[]): number {
  let far = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!, b = r[(i + 1) % r.length]!, ex = b[0] - a[0], ez = b[1] - a[1], den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-6) continue;
    const t = ((a[0] - x) * ez - (a[1] - z) * ex) / den, u = ((a[0] - x) * dz - (a[1] - z) * dx) / den;
    if (t > far && u >= -1e-6 && u <= 1 + 1e-6) far = t;
  }
  return far;
}

/** a window looking +z at (x, y): white frame, a bar, shutters either side */
function shuttered(k: Kit, x: number, y: number, w: number, h: number, shut: string): void {
  k.quad([x - w / 2, y, 0.02], [x + w / 2, y, 0.02], [x + w / 2, y + h, 0.02], [x - w / 2, y + h, 0.02], "#38454c", { night: 0.65, gloss: 0.7 });
  k.lod(1);
  slab(k, x, y - 0.1, 0, w + 0.3, 0.1, 0.12, WHITE); slab(k, x, y + h, 0, w + 0.2, 0.1, 0.07, WHITE);
  for (const s of [-1, 1]) slab(k, x + s * (w / 2 + 0.26), y - 0.02, 0, 0.46, h + 0.04, 0.05, shut);
  k.lod(2);
  slab(k, x, y, 0.02, 0.06, h, 0.03, WHITE); slab(k, x, y + h * 0.55, 0.02, w, 0.05, 0.03, WHITE);
  k.lod(0);
}

/**
 * One house, `L` along its front (which looks +z) and `W` deep, its floor at y = 0: pale brick, a deep
 * porch on white posts along part of its front, a gabled wing at one end, red tiles; `up`: two floors
 * under a low hipped roof, a white balcony over the door.
 */
function house(k: Kit, c: SiteCtx, L: number, W: number, seed: number, up: boolean): void {
  const r = rng(seed), brick = BRICK[Math.floor(r() * 4)]!, course = "#" + new THREE.Color(brick).lerp(new THREE.Color("#8f7750"), 0.22).getHexString(), tile = TILE[Math.floor(r() * 4)]!, shut = ["#3f6a56", "#f0ede2", "#3c5a78", "#6b3f2c"][Math.floor(r() * 4)]!, fl = r() < 0.5 ? -1 : 1;
  k.place(0, 0, 0, 0, () => {
    // (drawn with the wing at +x; the other way about for half of them)
    const X = (x: number): number => x * fl, H = up ? 6.1 : 3.1, porch = up ? 0 : Math.min(2.4, W * 0.24), wing = Math.min(5.4, L * 0.3), z1 = W / 2 - porch;
    const body = box4(-L / 2, -W / 2, L / 2, z1);
    mass(k, body, -1.2, H, "#8d8168", 30);
    eachEdge(k, body, 0, (len, i) => {
      k.quad([0, -1.2, 0], [len, -1.2, 0], [len, 0.25, 0], [0, 0.25, 0], "#a08a6c"); k.quad([0, 0.25, 0], [len, 0.25, 0], [len, H, 0], [0, H, 0], brick);
      k.lod(2); for (let y = 0.48; y < H - 0.15; y += 0.23) k.quad([0, y, 0.011], [len, y, 0.011], [len, y + 0.03, 0.011], [0, y + 0.03, 0.011], course); k.lod(0);
      const n = Math.max(1, Math.round(len / 4.2)), door = i === 1 ? Math.floor(n / 2) : -1;
      for (let f = 0; f < (up ? 2 : 1); f++) for (let j = 0; j < n; j++) if (!(f === 0 && j === door)) shuttered(k, (j + 0.5) * len / n, f * 3 + 1.0, 1.25, 1.35, shut);
      if (i === 1) {
        const m = (door + 0.5) * len / n;
        k.quad([m - 0.55, 0.02, 0.03], [m + 0.55, 0.02, 0.03], [m + 0.55, 2.2, 0.03], [m - 0.55, 2.2, 0.03], shut === "#f0ede2" ? "#5a3a26" : shut);
        k.lod(1); slab(k, m, 2.2, 0, 1.5, 0.28, 0.06, WHITE); k.box(m + 1.0, 1.9, 0.12, 0.16, 0.26, 0.16, "#ffe6b0", { night: 1 }); k.lampLight(c.life.lamps, m + 1.0, 2.0, 0.2);
        k.lod(0);
        if (up) {
          // (the balcony on its posts over the door)
          k.box(m, 2.85, 1.1, 5.4, 0.18, 2.2, WHITE); for (const s of [-1, 1]) k.box(m + s * 2.55, -0.6, 2.05, 0.2, 3.5, 0.2, WHITE);
          k.lod(1); for (const y of [3.35, 3.9]) { k.box(m, y, 2.12, 5.4, 0.07, 0.07, WHITE); for (const s of [-1, 1]) k.box(m + s * 2.66, y, 1.1, 0.07, 0.07, 2.1, WHITE); }
          for (let j = 0; j <= 12; j++) k.box(m - 2.6 + j * 5.2 / 12, 3.0, 2.12, 0.05, 0.92, 0.05, WHITE); k.lod(0);
        }
      }
    });
    if (up) hip(k, -L / 2, -W / 2, L / 2, W / 2, H, W * 0.19, tile, { eave: 0.8, under: "#c9743a" });
    else {
      hip(k, -L / 2, -W / 2, L / 2, W / 2, H, W * 0.23, tile, { eave: 0.6, under: WHITE });
      // (the porch's floor and posts, the wing coming forward past it under its own gable)
      const p0 = -L / 2 + 0.3, p1 = L / 2 - wing, z2 = W / 2 + 1.1, a = X((p0 + p1) / 2);
      k.lod(0); k.box(a, -0.8, z1 + porch / 2, p1 - p0, 0.82, porch, "#c9bda4"); k.solid(a, z1 + porch / 2, p1 - p0, porch, -1.2, 0.02);
      const np = Math.max(2, Math.round((p1 - p0) / 3.2));
      for (let j = 0; j < np; j++) k.box(X(p0 + 0.3 + (p1 - p0 - 0.6) * j / Math.max(1, np - 0.4)), 0, W / 2 - 0.2, 0.18, H, 0.18, WHITE);
      const w0 = X(L / 2 - wing), w1 = X(L / 2 + 0.02), xa = Math.min(w0, w1), xb = Math.max(w0, w1), wb = box4(xa, z1 - 0.1, xb, z2);
      mass(k, wb, -1.2, H, "#8d8168", 30);
      eachEdge(k, wb, 0, (len, i) => { k.quad([0, -1.2, 0], [len, -1.2, 0], [len, 0.25, 0], [0, 0.25, 0], "#a08a6c"); k.quad([0, 0.25, 0], [len, 0.25, 0], [len, H, 0], [0, H, 0], brick); if (i === 1) shuttered(k, len / 2, 0.9, 1.9, 1.5, shut); }, i => i !== 3);
      hip(k, xa, 0, xb, z2, H, Math.min(W * 0.2, wing * 0.42), tile, { eave: 0.5, gable: true, wall: brick, under: WHITE });
      k.lod(1); k.cyl((xa + xb) / 2, H + 0.75, z2 + 0.22, 0.32, 0.1, "#5b4a3a", { seg: 10, axis: "z" }); k.lod(0);
      steps(k, 0.01, 0.02, -0.3, 1, 0.3, PATH);
    }
    // the chimney, a water tank behind the ridge, the coolers on the back wall
    k.box(X(-L * 0.24), H, -W * 0.14, 0.8, W * 0.23 + 1.0, 0.6, brick); k.lod(1); k.box(X(-L * 0.24), H + W * 0.23 + 1.0, -W * 0.14, 1.0, 0.16, 0.8, WHITE);
    for (const x of [-L * 0.3, L * 0.12]) k.box(x, 0.2, -W / 2 - 0.35, 0.9, 0.8, 0.5, "#dcdcd6");
    k.lod(0);
  });
}

/** a block of the town: its houses in their gardens, a clipped hedge along every street with a way in to each, the trees over it */
function* ahmadiBlock(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const { poly, houses } = AHMADI_BLOCKS[c.site.id]!, g = c.ground, seed0 = Math.round(Math.abs(poly[0]![0]) * 10);
  turf(k, c, poly, ROUGH, 0.06, 13);
  yield;
  const inner = offsetRing(poly, -2);
  const gaps: [P2, number][] = [], keep: [number, number, number][] = [];
  for (const [i, [deg, x, z, w, d]] of houses.entries()) {
    const L = Math.max(w, d), W = Math.min(w, d), seed = seed0 + i * 17, up = (i * 7 + seed0) % 4 === 1 && L > 14;
    let yaw = (w >= d ? deg : deg + 90) * Math.PI / 180;
    // (its front to the nearer street)
    const out = (a: number): number => toEdge(x, z, Math.sin(a), Math.cos(a), poly);
    if (out(yaw + Math.PI) < out(yaw)) yaw += Math.PI;
    const F = Math.min(46, out(yaw) - W / 2), cs = Math.cos(yaw), sn = Math.sin(yaw), at = (u: number, v: number): P2 => [x + u * cs + v * sn, z - u * sn + v * cs];
    const corners = [at(-L / 2, -W / 2), at(L / 2, -W / 2), at(L / 2, W / 2), at(-L / 2, W / 2)], fy = Math.max(...corners.map(p => g(...p))) + 0.3;
    keep.push([x, z, L * 0.62]);
    // the lawn round it, hedged off from next door
    const m = 5.2, back = Math.min(7, toEdge(x, z, -sn, -cs, poly) - W / 2 - 2);
    // (the plot, square to the house, cut to the block's edge where that runs across it)
    const own = inner.map(([px, pz]): P2 => [(px - x) * cs - (pz - z) * sn, (px - x) * sn + (pz - z) * cs]);
    const plot = clip(own, -L / 2 - m, -W / 2 - back, L / 2 + m, W / 2 + F - 2.4).map(([u, v]) => at(u, v));
    if (plot.length > 2) turf(k, c, plot, LAWN, 0.1, 9);
    k.place(x, fy, z, yaw, () => { house(k, c, L, W, seed, up); });
    // its path from the door to the street, the drive and the shade over the car
    const n = Math.max(1, Math.round(L / 4.2)), door = (Math.floor(n / 2) + 0.5) * L / n - L / 2, drive = (i % 2 ? 1 : -1) * (L / 2 + 2.6);
    const strip = (u: number, ww: number, v0: number, v1: number, col: string, lift: number): void => { if (v1 - v0 > 1) turf(k, c, [at(u - ww / 2, v0), at(u - ww / 2, v1), at(u + ww / 2, v1), at(u + ww / 2, v0)], col, lift, 6); };
    if (inRing(...at(door, W / 2 + F - 0.6), poly)) { strip(door, 1.5, W / 2 + 0.05, W / 2 + F - 0.3, PATH, 0.13); gaps.push([at(door, W / 2 + F - 1.4), 1.5]); }
    if (inRing(...at(drive - 1.6, W / 2 + F - 1), poly) && inRing(...at(drive + 1.6, W / 2 + F - 1), poly)) {
      strip(drive, 3.2, -W * 0.3, W / 2 + F - 0.3, GRAVEL, 0.13); gaps.push([at(drive, W / 2 + F - 1.4), 2.3]);
      const p = at(drive, W * 0.05), y = g(...p) + 0.13;
      k.place(p[0], y, p[1], yaw, () => { k.place(0, 0, 0, 0, () => props.carport(k, 3.4, 5.6)); if (i % 3 !== 2) parked(k, "car", seed * 31 + 7); });
    }
    // flower beds under the porch, garden trees behind and beside it
    k.lod(1);
    for (const s of [-1, 1]) { const u = door + s * (1.3 + L * 0.13), p = at(u, W / 2 + (up ? 0.6 : 1.7)); k.place(p[0], g(...p), p[1], yaw, () => { k.box(0, -0.2, 0, L * 0.2, 0.55, 0.8, HEDGE); k.box(0, 0.35, 0, L * 0.19, 0.1, 0.7, ["#c8437c", "#d97a2e", "#e4d0dc", "#b03a4a"][(i + (s > 0 ? 1 : 0)) % 4]!); }); }
    k.lod(0);
    for (const [u, v, kind] of [[-L * 0.36, -W / 2 - 4.4, "shade"], [L * 0.3, -W / 2 - 4.8, "garden"], [L * 0.38, W / 2 + F * 0.6, "shade"], [-L * 0.3, W / 2 + F * 0.55, "garden"]] as const) { const p = at(u, v); if (inRing(p[0], p[1], poly) && Math.abs(u - drive) > 3 && Math.abs(u - door) > 2.4) { tree(k, p[0], p[1], seed + Math.round(u * 3), kind, g(...p)); keep.push([p[0], p[1], 3.4]); } }
    if (i % 3 === 0) { const p = at(L * 0.3, W / 2 + F * 0.4); hang(k, c.life, "chat", p[0], p[1], yaw, 3, 1.3); }
    for (const s of [-1, 1]) { const a = at(s * (L / 2 + m), -W / 2 - back), b = at(s * (L / 2 + m), W / 2 + F - 3); if (inRing(...a, poly) && inRing(...b, poly) && !houses.some(([, hx, hz, hw, hd], j) => j !== i && Math.hypot(hx - (a[0] + b[0]) / 2, hz - (a[1] + b[1]) / 2) < Math.max(hw, hd) * 0.62)) hedgeRow(k, a, b, Math.min(g(...a), g(...b)), 1.15, 0.8, HEDGE); }
    yield;
  }
  // the hedge along the streets, broken at each way in; behind it, all along, the old trees
  const rim = offsetRing(poly, -1.3), line = offsetRing(poly, -3.6);
  let nTree = 0;
  for (let i = 0; i < rim.length; i++) {
    const a = rim[i]!, b = rim[(i + 1) % rim.length]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 3));
    let from: P2 | null = null;
    const at = (j: number): P2 => [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n];
    for (let j = 0; j <= n; j++) {
      const p = at(j), m = at(j + 0.5), open = j === n || gaps.some(([q, w]) => Math.hypot(q[0] - m[0], q[1] - m[1]) < w + 1.6);
      if (!open && !from) from = p;
      if (open && from) { if (Math.hypot(p[0] - from[0], p[1] - from[1]) > 0.8) for (let q = 0, s = Math.max(1, Math.round(Math.hypot(p[0] - from[0], p[1] - from[1]) / 14)); q < s; q++) { const e: P2 = [from[0] + (p[0] - from[0]) * q / s, from[1] + (p[1] - from[1]) * q / s], f: P2 = [from[0] + (p[0] - from[0]) * (q + 1) / s, from[1] + (p[1] - from[1]) * (q + 1) / s]; hedgeRow(k, e, f, Math.min(g(...e), g(...f)), 1.25, 0.95, i % 2 ? HEDGE : "#4f7436"); } from = null; }
    }
    const la = line[i]!, lb = line[(i + 1) % line.length]!, ln = Math.hypot(lb[0] - la[0], lb[1] - la[1]), m = Math.floor(ln / 11);
    for (let j = 0; j < m; j++) { const t = (j + 0.5) / m, p: P2 = [la[0] + (lb[0] - la[0]) * t, la[1] + (lb[1] - la[1]) * t]; if (gaps.some(([q, w]) => Math.hypot(q[0] - p[0], q[1] - p[1]) < w + 2.6) || keep.some(([x, z, r]) => Math.hypot(x - p[0], z - p[1]) < r)) continue; nTree++; tree(k, p[0], p[1], seed0 + 400 + nTree, nTree % 5 === 4 ? "garden" : "shade", g(...p)); }
    if (i % 2) yield;
  }
  yield;
  // (and here and there in the open ground between the gardens)
  for (const [i, [x, z]] of scatter(offsetRing(poly, -6), 15, seed0).entries()) { if (i % 14 === 13) yield; if (!keep.some(([kx, kz, r]) => Math.hypot(kx - x, kz - z) < r + 2.2)) tree(k, x, z, seed0 + 600 + i, i % 3 ? "shade" : "tamarisk", g(x, z)); }
}

/** a green roundabout: a lawn inside a low clipped hedge, a ring of flowers, palms round a raised bed */
function ahmadiCircle(k: Kit, c: SiteCtx): void {
  const g = c.ground, y = g(0, 0) + 0.18, n = 24, seed = Math.round(Math.abs(c.site.x));
  k.lod(0);
  const R = 8.1;
  turned(k, 0, y, 0, [[R + 0.6, -0.5], [R + 0.4, 0.0], [R * 0.5, 0.28], [0, 0.36]], n, LAWN);
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, b = (i + 0.86) / 16 * TAU; hedgeRow(k, [Math.sin(a) * 7.4, Math.cos(a) * 7.4], [Math.sin(b) * 7.4, Math.cos(b) * 7.4], y, 0.7, 0.8, HEDGE, undefined, i % 2 === 0); }
  k.lod(1);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, b = (i + 1) / 12 * TAU; onWall(k, [Math.sin(a) * 5.2, Math.cos(a) * 5.2], [Math.sin(b) * 5.2, Math.cos(b) * 5.2], y, L => k.box(L / 2, 0, 0, L, 0.42, 1.1, i % 2 ? "#c8437c" : "#e0b030")); }
  k.lod(0);
  turned(k, 0, y, 0, [[2.5, 0], [2.5, 0.75], [2.2, 0.75], [2.2, 0.6]], 12, "#e4dccb"); turned(k, 0, y + 0.6, 0, [[2.2, 0], [0, 0.12]], 12, "#5b4a34");
  k.solid(0, 0, 4.4, 4.4, y - 0.5, y + 0.75);
  palm(k, 0, 0, 8.5, seed, y + 0.6);
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * TAU; palm(k, Math.sin(a) * 3.7, Math.cos(a) * 3.7, 6.2 + (i % 2), seed + i + 1, y + 0.3); }
  // two low lanterns in the beds, throwing their light up the palms
  k.lod(1);
  for (const s of [-1, 1]) { k.box(s * 6.2, y, s * 0.8, 0.36, 0.9, 0.36, "#2b2b2b"); k.box(s * 6.2, y + 0.9, s * 0.8, 0.3, 0.34, 0.3, "#ffe6b0", { night: 1 }); k.box(s * 6.2, y + 1.24, s * 0.8, 0.42, 0.06, 0.42, "#2b2b2b"); k.lampLight(c.life.lamps, s * 6.2, y + 1.1, s * 0.8); }
  k.lod(0);
}

// ---- the exhibition -------------------------------------------------------------------------------------------------

const PALE = "#d6d4cb", PALE2 = "#c3c1b7", METAL = "#7c848a", METAL2 = "#6c747a", GLASS = "#2e3b44", SLATE = "#59636a", FLAG = "#d9d1c1", RED = "#9a5a48";
/** the ring's middle and its outer and inner edges, the roof's disc, the drum's foot */
const RC: P2 = [-45.5, -2], RO = 44, RI = 27, DC: P2 = [-52, 4], DR = 26, DRUM: P2 = [-51, 8];
const ang = (deg: number): number => deg * Math.PI / 180;
const onRing = (deg: number, r: number): P2 => [RC[0] + Math.sin(ang(deg)) * r, RC[1] + Math.cos(ang(deg)) * r];
/** the roof's sweep over the entrance: from the disc out to the point at its north, along the eaves, back at its south */
const SWEEP: P2[] = [[-41, -19.6], [-34, 19.2], [-8, 13.6], [1.6, 11.4], [10, 7.8], [9.9, -14], [6.4, -26], [-1.5, -34.2]];

/** the grey roof: from the drum's foot down to its edge, rib by rib */
function* coneRoof(k: Kit, y: number): Generator<void, void, unknown> {
  const N = 72, top = 16.4, r0 = 9.6;
  const disc = (a: number): number => { const dx = Math.sin(a), dz = Math.cos(a), px = DRUM[0] - DC[0], pz = DRUM[1] - DC[1], b = px * dx + pz * dz; return -b + Math.sqrt(b * b - (px * px + pz * pz - DR * DR)); };
  const reach = (a: number): number => Math.max(disc(a), farEdge(DRUM[0], DRUM[1], Math.sin(a), Math.cos(a), SWEEP));
  // (steep by the drum, easing to the eaves: 10.8 m at the disc's edge, 7.6 m over the entrance)
  const h = (r: number): number => y + 7.6 + (top - 7.6) * (1 - Math.min(1, (r - r0) / 51)) ** 2.2;
  const A = Array.from({ length: N + 1 }, (_, i) => i / N * TAU), rr = A.map(reach), at = (i: number, r: number): V3 => [DRUM[0] + Math.sin(A[i]!) * r, h(r), DRUM[1] + Math.cos(A[i]!) * r];
  for (let i = 0; i < N; i++) {
    const m = Math.max(3, Math.ceil(Math.max(rr[i]!, rr[i + 1]!) / 9)), step = (j: number, R: number): number => r0 + (R - r0) * j / m;
    k.lod(0);
    for (let j = 0; j < m; j++) k.quad(at(i, step(j + 1, rr[i]!)), at(i + 1, step(j + 1, rr[i + 1]!)), at(i + 1, step(j, rr[i + 1]!)), at(i, step(j, rr[i]!)), i % 2 ? METAL : METAL2, { gloss: 0.45 });
    // (its edge: a deep fascia, and the soffit under it)
    const a = at(i, rr[i]!), b = at(i + 1, rr[i + 1]!), f = 0.7;
    k.quad([a[0], a[1] - f, a[2]], [b[0], b[1] - f, b[2]], b, a, "#a9afb2");
    const wide = rr[i]! > DR + 14 || rr[i + 1]! > DR + 14, s = wide ? 14 : 3, p = at(i, rr[i]! - s), q = at(i + 1, rr[i + 1]! - s);
    k.quad([p[0], a[1] - f, p[2]], [q[0], b[1] - f, q[2]], [b[0], b[1] - f, b[2]], [a[0], a[1] - f, a[2]], "#8f959a", { night: wide ? 0.2 : 0 });
    if (i % 12 === 11) yield;
  }
  // the drum: a wide ledge, a dark neck, the glass of the viewing gallery all round, its flat top
  k.lod(0);
  const [x, z] = DRUM;
  turned(k, x, y, z, [[8.2, top - 1], [8.2, top - 0.1], [10.4, top + 0.2], [10.4, top + 0.75], [7.6, top + 0.9]], 32, "#8b9398", { gloss: 0.4 });
  turned(k, x, y, z, [[7.4, top + 0.8], [7.4, top + 2.1]], 24, "#2a3136");
  turned(k, x, y, z, [[7.4, top + 2.1], [8.3, top + 2.1], [8.3, top + 2.5]], 32, "#9aa2a6");
  turned(k, x, y, z, [[8.2, top + 2.5], [8.2, top + 5.0]], 32, "#86aebb", { gloss: 0.9, night: 0.75 });
  turned(k, x, y, z, [[8.4, top + 5.0], [8.4, top + 5.7], [7.9, top + 5.7], [7.9, top + 5.3], [0, top + 5.4]], 32, "#b9c0c3");
  k.lod(1);
  for (let i = 0; i < 32; i++) { const a = i / 32 * TAU; k.box(x + Math.sin(a) * 8.25, y + top + 2.5, z + Math.cos(a) * 8.25, 0.09, 2.5, 0.09, "#dfe5e7", { yaw: a }); }
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; k.box(x + Math.sin(a) * 9.9, y + top + 0.75, z + Math.cos(a) * 9.9, 0.35, 0.4, 0.35, "#3a4247", { yaw: a }); }
  k.lod(0);
}

/** a pale block wall looking +z, `L` long from y0 to y1: its courses, two rows of small windows (`skip` none) */
function blockWall(k: Kit, L: number, y0: number, y1: number, windows = true): void {
  k.lod(0);
  k.quad([0, y0 - 1.2, 0], [L, y0 - 1.2, 0], [L, y1, 0], [0, y1, 0], PALE);
  coping(k, L, y1, "#e6e4dc", 0.3, 0.12, 0.5);
  if (!windows) return;
  const n = Math.max(1, Math.round(L / 2.6));
  for (const [y, h] of [[2.3, 0.9], [6.0, 1.0]] as const) for (let i = 0; i < n; i++) { const x = (i + 0.5) * L / n; k.quad([x - 0.65, y0 + y, 0.02], [x + 0.65, y0 + y, 0.02], [x + 0.65, y0 + y + h, 0.02], [x - 0.65, y0 + y + h, 0.02], GLASS, { gloss: 0.8, night: (i * 5) % 3 ? 0.55 : 0.1 }); }
  k.lod(1);
  for (let y = 0.9; y < y1 - y0 - 0.4; y += 0.9) k.quad([0, y0 + y, 0.012], [L, y0 + y, 0.012], [L, y0 + y + 0.05, 0.012], [0, y0 + y + 0.05, 0.012], PALE2);
  k.lod(0);
}

/** the exhibition: the galleries' ring, the hall under the roof's sweep with the oil fields' map on its table, the court before it */
function* exhibition(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const g = c.ground, life = c.life, Y = Math.max(g(-10, -6), g(2, -6), g(-46, 40), g(-88, 0)) + 0.18, RH = 10;
  turf(k, c, EXHIBITION_GROUND, "#b9ae90", 0.05, 12);
  yield;
  // ---- the ring of galleries: 71 degrees round by the south, the west and the north to 115 ----
  const A0 = 115, A1 = 431, N = 40, seg = Array.from({ length: N + 1 }, (_, i) => A0 + (A1 - A0) * i / N);
  for (let i = 0; i < N; i++) {
    const a = seg[i]!, b = seg[i + 1]!, high = i % 13 === 5 || i % 13 === 6 ? 1.6 : 0, top = Y + RH + high;
    const o0 = onRing(a, RO), o1 = onRing(b, RO), i0 = onRing(a, RI), i1 = onRing(b, RI);
    onWall(k, o0, o1, 0, L => blockWall(k, L, Y, top));
    k.lod(0);
    k.quad([i0[0], top - 0.1, i0[1]], [o0[0], top - 0.1, o0[1]], [o1[0], top - 0.1, o1[1]], [i1[0], top - 0.1, i1[1]], "#cfcabb");
    if (high) for (const [p, q, s] of [[o0, i0, i % 13 === 5], [i1, o1, i % 13 === 6]] as const) if (s) k.quad([p[0], Y + RH - 0.2, p[1]], [q[0], Y + RH - 0.2, q[1]], [q[0], top, q[1]], [p[0], top, p[1]], PALE, { both: true });
    onWall(k, o0, o1, 0, L => k.solid(L / 2, -(RO - RI) / 2, L + 0.1, RO - RI, Y - 1.2, top));
    if (i % 8 === 7) yield;
  }
  // (its two ends, the glazed lights and the plant on its roof)
  for (const [a, s] of [[A0, 1], [A1, -1]] as const) { const o = onRing(a, RO), n = onRing(a, RI); onWall(k, s > 0 ? n : o, s > 0 ? o : n, 0, L => { k.quad([0, Y - 1, 0], [L, Y - 1, 0], [L, Y + RH, 0], [0, Y + RH, 0], PALE); }); }
  for (const [x, z, t] of [[-22, -20, 0.6], [-21, 24, -0.6]] as const) k.box(x, Y + RH - 0.1, z, 7, 1.5, 7, "#eef0ec", { yaw: t, night: 0.35 });
  for (const [x, z, t] of [[-74, -28, 0.8], [-60, 34, 0.2]] as const) { k.box(x, Y + RH, z, 6, 2.2, 4, "#a9adaa", { yaw: t }); }
  mass(k, ngon(DC[0], DC[1], DR - 0.6, 24), Y - 1, Y + 9.8, "#8f959a", 7);
  yield;
  yield* coneRoof(k, Y);
  yield;
  // ---- the hall under the sweep: a dark glass front set back behind its columns, the great square of yellow stone hung before the doors ----
  const hall: P2[] = [[-21.4, -13], [-20.2, 6.6], [-4.2, 11.6], [1.4, 9.8], [1.4, -21], [-5.8, -20.4]];
  deck(k, hall, Y, Y - 1, "#4a5055", SLATE);
  ringFill(k, hall, Y + 6.5, "#23282c", { down: true, night: 0.25 });
  const front: P2[] = [[1.4, 9.8], [1.4, -21]];
  onWall(k, front[0]!, front[1]!, 0, L => {
    archWall(k, 0, L, Y, Y + 7.0, "#3a444b", { n: 9, w: L / 9 - 0.24, sill: 0.35, spring: 6.4, kind: "flat", deep: 0.25, back: "#4d6470", night: 0.5, gloss: 0.9, only: i => i !== 3 && i !== 6 });
    // (glass but for the two ways in, either side of the middle: those open, wall over them)
    const w = L / 9; for (const [a, b] of [[0, 3], [4, 6], [7, 9]] as const) k.solid(w * (a + b) / 2, -0.12, w * (b - a), 0.3, Y - 0.5, Y + 7);
  });
  yield;
  const stoneL = Y + 7.3;
  for (const [a, b] of [[[-5.8, -20.6], [1.4, -21]], [[-0.8, -32.2], [-5.8, -20.6]], [[1.4, -21], [2.4, -25.4]], [[2.4, -25.4], [-0.8, -32.2]]] as [P2, P2][]) onWall(k, a, b, 0, L => { k.lod(0); k.quad([0, Y - 1.2, 0], [L, Y - 1.2, 0], [L, stoneL, 0], [0, stoneL, 0], PALE); if (L > 5) for (const y of [2.0, 4.6]) for (let i = 0; i < 2; i++) { const x = (i + 0.5) * L / 2; k.quad([x - 0.6, Y + y, 0.02], [x + 0.6, Y + y, 0.02], [x + 0.6, Y + y + 0.9, 0.02], [x - 0.6, Y + y + 0.9, 0.02], GLASS, { gloss: 0.8, night: 0.5 }); } });
  k.solid(-1.2, -25, 4.6, 8.6, Y - 1, stoneL);
  onWall(k, [-4.2, 11.8], [1.4, 9.8], 0, L => { k.quad([0, Y - 1.2, 0], [L, Y - 1.2, 0], [L, stoneL, 0], [0, stoneL, 0], PALE); k.solid(L / 2, -0.3, L, 0.6, Y - 1, stoneL); });
  for (let i = 0; i < 6; i++) { const z = -20 + i * 5.6; if (i === 2 || i === 3) continue; k.cyl(6.4, Y - 0.6, z, 0.28, 8.0, "#d9dcda", { seg: 10 }); k.solid(6.4, z, 0.5, 0.5, Y - 0.6, Y + 7); }
  k.box(4.6, Y + 0.7, -6.2, 0.4, 5.7, 5.7, "#d3c39a", { night: 0.12 }); k.solid(4.6, -6.2, 0.4, 5.7, Y, Y + 6.4); k.lod(1); for (const s of [-1, 1]) k.beam(4.6, Y + 6.4, -6.2 + s * 2.4, 4.6, Y + 8.2, -6.2 + s * 2.4, 0.08, "#3a444b"); for (const [y, z] of [[2.6, -8.3], [4.5, -6.6]] as const) k.box(4.6, Y + y, z, 0.43, 0.05, 3.9, "#b9a878"); k.box(4.6, Y, -6.2, 0.6, 0.7, 3, SLATE);
  k.lod(0);
  k.sign(1.62, Y + 5.55, 3.6, 8.6, 0.86, { ar: "معرض أحمد الجابر للنفط والغاز", en: "AHMAD AL-JABER OIL & GAS EXHIBITION", style: "plate", bg: "#2a3238", fg: "#eef0ea" }, { night: 0.8, yaw: Math.PI / 2 });
  for (const z of [-15, -5.6, 4]) k.lampLight(life.lamps, 5, Y + 6.4, z);
  yield;
  // inside: the back wall's long picture of the fields, the map on its winding table, the desk
  const back = Y + 6.5;
  for (const [a, b] of [[[-20.2, 6.6], [-21.4, -13]], [[-4.2, 11.6], [-20.2, 6.6]], [[-21.4, -13], [-5.8, -20.4]]] as [P2, P2][]) onWall(k, a, b, 0, L => {
    k.quad([0, Y, 0.06], [L, Y, 0.06], [L, back, 0.06], [0, back, 0.06], "#1d2125", { both: true });
    k.quad([0.5, Y + 2.6, 0.1], [L - 0.5, Y + 2.6, 0.1], [L - 0.5, Y + 4.6, 0.1], [0.5, Y + 4.6, 0.1], "#c9a878", { always: 0.55 });
    for (let i = 0; i < 6; i++) { const x = 1.2 + i * (L - 2.4) / 6, w = (L - 2.4) / 6 - 0.3; k.tri([x, Y + 2.7, 0.12], [x + w, Y + 2.7, 0.12], [x + w * 0.55, Y + 3.3 + (i % 3) * 0.3, 0.12], "#8a6a45", { night: 0.5 }); }
    k.sign(L / 2, Y + 5.2, 0.12, 5, 0.6, { ar: "اكتشاف النفط", en: "THE DISCOVERY OF OIL", style: "plate", bg: "#1d2125", fg: "#f2efe6" }, { night: 0.9 });
  });
  k.place(-11.5, Y, -4, 0.2, () => {
    const t: P2[] = ngon(0, 0, 1, 14).map(([x, z], i) => [x * (3.6 + 0.5 * Math.sin(i * 1.4)), z * (2.6 + 0.4 * Math.cos(i * 1.1))] as P2);
    deck(k, t, 0.85, 0, "#30363b", "#1f2427");
    // Kuwait, white on the dark sea: the land's outline, the wells' little derricks lit on it
    const land: P2[] = [[-1.9, -0.7], [-2.3, 0.0], [-1.7, 1.2], [-0.4, 1.35], [1.5, 1.4], [1.3, 0.6], [0.9, 0.05], [0.4, -0.35], [0.75, -0.55], [0.6, -1.1], [0.1, -1.5], [-0.8, -1.5]];
    ringFill(k, land, 0.87, "#e8edee", { always: 0.5 });
    k.lod(1);
    for (const [x, z] of [[0.7, 0.6], [0.9, 0.95], [-0.7, 0.4], [-0.2, -0.9], [0.1, -1.1], [-1.0, -0.2]] as const) { k.beam(x, 0.87, z, x, 1.12, z, 0.05, "#5a6268"); k.box(x, 1.12, z, 0.06, 0.05, 0.06, "#6f8cff", { night: 1 }); }
    k.lod(0);
    for (const [x, z, a] of [[0, 4.2, Math.PI], [-4.6, 0.6, Math.PI / 2], [1, -3.9, 0]] as const) hang(k, life, "chat", x, z, a, 2, 1.0);
  });
  k.box(-3.2, Y, 6.4, 5, 1.1, 1.0, "#d9d6cc"); k.solid(-3.2, 6.4, 5, 1.0, Y, Y + 1.1);
  k.lampLight(life.lamps, -11.5, Y + 5.8, -4); k.box(-11.5, Y + 6.2, -4, 2.6, 0.12, 2.6, "#fff2d6", { always: 0.9 }); k.lod(1); for (let i = 0; i < 8; i++) { k.box(-10, Y + 6.3, -18.6 + i * 3.9, 20, 0.12, 0.08, "#4a5258"); if (i < 6) k.box(-18.4 + i * 3.7, Y + 6.34, -5, 0.08, 0.12, 26, "#4a5258"); }
  yield;
  // ---- the court: pale flags, a dark strip down its middle, red-brown sectors either side ----
  const court: P2[] = [[2, -33], [2, 12], [16.6, 15.4], [22.4, 2.4], [26.8, -3.6], [26.8, -16.6], [25, -28.6], [17.6, -40.4], [4, -42]];
  k.lod(0); { const f: P2[] = [[1.4, -20.8], [1.4, 9.6], [4.4, 9], [4.4, -20.2]]; deck(k, f, Y, Y - 0.8, FLAG, PALE2); }
  // (up onto it from the flags: as many steps as the ground's fall takes)
  { const lo = Math.min(g(5.6, 6), g(5.6, -6), g(5.6, -18)) + 0.1, n = Math.max(2, Math.round((Y - lo) / 0.16)); onWall(k, [4.4, 9], [4.4, -20.2], 0, L => k.place(L / 2, 0, 0, 0, () => steps(k, L, Y, lo, n, 0.36, FLAG, PALE2))); }
  turf(k, c, court, FLAG, 0.1, 7);
  turf(k, c, [[4.6, -39.6], [4.6, -24], [17, -19], [24.4, -24.6], [24, -28.6], [17, -39.4]], RED, 0.13, 7); turf(k, c, [[4.6, 1], [4.6, 11.6], [16, 14], [21.4, 2.4], [22.4, 0.6], [14, -2.4]], RED, 0.13, 7);
  turf(k, c, [[4.8, -6.8], [4.8, -3.6], [26.8, -6.6], [26.8, -9.8]], SLATE, 0.14, 7);
  hang(k, life, "stroll", 14, -12, 0, 6, 4); hang(k, life, "wait", 9, -2, Math.PI / 2, 2, 1.2); hang(k, life, "chat", 20, -14, 0, 3, 1.4);
  plaque(k, 23.2, -1.2, 4.4, { ar: "معرض النفط والغاز", en: "Oil & Gas Exhibition" }, "#2a3238", "#f0eee6", g(23.2, -1.2) + 0.1);
  k.place(16, g(16, 8) + 0.12, 8, 0, () => props.flagpole(k, 12)); k.place(16, g(16, -31) + 0.12, -31, 0, () => props.flagpole(k, 12));
  yield;
  yield* walk(k, c, EXHIBITION_GROUND, 28.6, 67, -3.8);
  yield;
  // lawns and trees round the ring
  for (const [i, [x, z]] of scatter(EXHIBITION_GROUND, 9, 12).entries()) { const d = Math.hypot(x - RC[0], z - RC[1]); if (x < 0 && d > RO + 2.4 && d < RO + 5) { if (i % 2) tree(k, x, z, 300 + i, "garden", g(x, z)); } }
  for (let a = 130; a < 420; a += 9) { const p = onRing(a, RO + 1.5), q = onRing(a + 7.6, RO + 1.5); if (inRing(...p, EXHIBITION_GROUND)) hedgeRow(k, p, q, g(...p), 0.7, 1.0, "#54793a", undefined, false); }
}

/** the long walk to the road: pale flags with the dark strip down them, lantern bollards, and beds of white stones, cycads, clipped green and palms either side */
function* walk(k: Kit, c: SiteCtx, poly: readonly P2[], x0: number, x1: number, phase: number): Generator<void, void, unknown> {
  // (its line, a little off square to the building's front: midway between the two car parks, from the court to the middle of the roundabout)
  const g = c.ground, zc = (x: number): number => -8.2 - (x - 27) * 0.136, W = 3.7;
  const strip = (a: number, b: number, col: string, lift: number): void => turf(k, c, [[x0, zc(x0) + a], [x0, zc(x0) + b], [x1, zc(x1) + b], [x1, zc(x1) + a]], col, lift, 8);
  strip(-W, W, FLAG, 0.1); strip(-0.8, 0.8, SLATE, 0.13);
  yield;
  for (const s of [-1, 1]) {
    const B = s > 0 && x0 > 70 ? 1.9 : 2.7, near = s * (W + 0.1), far = s * (W + B), a = Math.min(near, far), b = Math.max(near, far);
    // (the bed, as far as this side's ground goes)
    const bed = (x: number): boolean => inRing(x, zc(x) + s * (W + B + 0.05), poly);
    for (let x = x0; x < x1 - 0.5; x += 4) { const e = Math.min(x + 4, x1); if (bed(x + 0.1) && bed(e - 0.1)) turf(k, c, [[x, zc(x) + a], [x, zc(x) + b], [e, zc(e) + b], [e, zc(e) + a]], "#7d9a52", 0.11, 8); }
    let i = 0;
    for (let x = x0 + 2.4 + (phase % 2); x < x1 - 1.5; x += 4.6, i++) {
      const z = zc(x) + s * (W - 0.5), y = g(x, z) + 0.1;
      // a black lantern standing on the paving, lit
      k.lod(1); k.box(x, y, z, 0.42, 0.12, 0.42, "#1c1e20"); k.box(x, y + 0.12, z, 0.3, 0.5, 0.3, "#ffe2a0", { night: 1 }); for (const u of [-0.17, 0.17]) for (const v of [-0.17, 0.17]) k.box(x + u, y + 0.12, z + v, 0.05, 0.5, 0.05, "#1c1e20"); k.box(x, y + 0.62, z, 0.46, 0.1, 0.46, "#1c1e20"); k.solid(x, z, 0.4, 0.4, y, y + 0.72);
      if (i % 3 === 0) k.lampLight(c.life.lamps, x, y + 0.5, z);
      const zb = zc(x + 2.2) + s * (W + B / 2), yb = g(x + 2.2, zb);
      if (!bed(x + 1) || !bed(x + 3.4)) continue;
      if (i % 2) { k.lod(1); k.cyl(x + 2.2, yb, zb, 1.1, 0.24, "#f0f0ea", { seg: 8 }); cycad(k, x + 2.2, yb + 0.2, zb, 40 + i * 3 + (s > 0 ? 1 : 0)); } else palm(k, x + 2.2, zb, 5.6 + (i % 3) * 0.7, 500 + i * 2 + (s > 0 ? 1 : 0), yb);
    }
    k.lod(0);
    yield;
    for (let x = x0 + 0.4; x < x1 - 4; x += 7.6) if (bed(x - 0.2) && bed(x + 7)) hedgeRow(k, [x, zc(x) + s * (W + B - 0.35)], [x + 6.8, zc(x + 6.8) + s * (W + B - 0.35)], g(x + 3, zc(x) + s * (W + 2)), 0.6, 1.0, "#557b38");
  }
}
/** a cycad: a short trunk and a crown of stiff dark fronds */
function cycad(k: Kit, x: number, y: number, z: number, seed: number): void {
  const r = rng(seed);
  k.lod(1);
  k.cyl(x, y, z, 0.22, 0.5, "#5b4630", { seg: 6 });
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU + r() * 0.3, L = 0.95 + r() * 0.35, sx = Math.sin(a), sz = Math.cos(a), w = 0.13, m: V3 = [x + sx * L * 0.6, y + 0.5 + L * 0.5, z + sz * L * 0.6], e: V3 = [x + sx * L, y + 0.5 + L * (0.2 + r() * 0.25), z + sz * L];
    k.quad([x - sz * 0.04, y + 0.5, z + sx * 0.04], [x + sz * 0.04, y + 0.5, z - sx * 0.04], [m[0] + sz * w, m[1], m[2] - sx * w], [m[0] - sz * w, m[1], m[2] + sx * w], "#33582c", { both: true });
    k.tri([m[0] - sz * w, m[1], m[2] + sx * w], [m[0] + sz * w, m[1], m[2] - sx * w], e, "#3f6a34", { both: true });
  }
  k.lod(0);
}

/** the rest of the walk to the roundabout, and the car park's shades: white cloth on rows of masts, hung from their tops */
function* exhibitionWalk(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  turf(k, c, EXHIBITION_WALK, "#b9ae90", 0.05, 12);
  yield* walk(k, c, EXHIBITION_WALK, 78.9, 127.6, 1);
  yield;
  // (each along its drive, clear of its kerb: four rows to each half of the north park, the rest to the south)
  const rows: [number, number, number, number][] = [
    [63.5, -64.5, 103, -73.6], [67, -54.6, 110, -65.3], [71, -43.8, 114, -54.5], [75.5, -33.2, 117, -40.3],
    [24.8, -48.1, 50.2, -64], [22.7, -58.9, 46.4, -73.8], [31.7, -38.9, 58, -55.4], [38, -30.7, 60.9, -45],
    [36, 6, 67.5, 8.5], [31.5, 16, 65.3, 28.4], [26.6, 26.3, 62.2, 39.4], [25.1, 36.2, 57.9, 48.3], [26.9, 45.1, 58.4, 57.8],
    [78, 1.3, 120, -1.7], [77, 11.3, 124, 16.5], [76, 22.6, 122, 27.7], [75, 32.1, 117.1, 48.1], [70, 42.4, 113, 58.8], [67.5, 60.5, 112, 68.5],
  ];
  for (const [i, [x0, z0, x1, z1]] of rows.entries()) { shade(k, c, [x0, z0], [x1, z1]); if (i % 3 === 2) yield; }
}
/** one row of shade from a to b, 5.4 m wide */
function shade(k: Kit, c: SiteCtx, a: P2, b: P2): void {
  const y = Math.max(c.ground(...a), c.ground(...b));
  onWall(k, a, b, y, L => {
    const n = Math.max(1, Math.round(L / 9)), s = L / n, w = 2.7;
    for (let i = 0; i <= n; i++) {
      const x = i * s;
      k.lod(0); k.box(x, -0.8, 0, 0.2, 7.0, 0.2, "#f0f0ec"); k.solid(x, 0, 0.3, 0.3, -0.8, 6);
      k.lod(1); for (const e of [-1, 1]) { k.beam(x, 6.1, 0, x, 2.62, e * w, 0.05, "#d8dad8"); k.beam(x, 2.5, 0, x, 2.6, e * w, 0.12, "#f0f0ec"); }
    }
    k.lod(0);
    for (let i = 0; i < n; i++) for (const e of [-1, 1]) {
      const p = i * s, q = p + s, m = p + s / 2;
      for (const [u, v] of [[p, m], [m, q]] as const) { const hu = u === m ? 2.95 : 2.62, hv = v === m ? 2.95 : 2.62; k.quad([u, hu + 0.35, 0], [v, hv + 0.35, 0], [v, hv, e * w], [u, hu, e * w], "#f4f3ee", { both: true, night: 0.08 }); }
    }
  });
}

export const AHMADI_BUILDERS: Record<string, Builder> = { ahmadiBlock, ahmadiCircle, exhibition, exhibitionWalk };
