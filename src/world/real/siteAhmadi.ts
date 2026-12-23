/**
 * Al Ahmadi, the oil town, and its Ahmad Al-Jaber Oil and Gas Exhibition.
 *
 * The town was laid out on its ridge in 1947 for the oil company: low houses of pale brick under red
 * tiles, each in its own garden behind clipped hedges, streets lined with trees, green roundabouts. The
 * seven blocks between five of those roundabouts stand here as they lie: each house on its real outline and
 * at its real turn (sitesSouth.ts has the ground), its look from the old photographs of the town; one of
 * them has the company's hall round its court and its car park. Down the other sides of the streets that
 * run into the roundabouts stand the street trees and hedges.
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
import { AHMADI_BLOCKS, AHMADI_VERGE, EXHIBITION_GROUND, EXHIBITION_WALK } from "./sitesSouth";
import { archWall, box4, clip, coping, deck, eachEdge, hedgeRow, hip, mass, ngon, onWall, scatter, slab, steps, TAU, turf, turned, type V3 } from "./southParts";

type Builder = (k: Kit, c: SiteCtx) => void | Generator<void, void, unknown>;

const LAWN = "#6f9546", ROUGH = "#b3a479", PATH = "#cbbfa6", GRAVEL = "#c4b18d", TAR = "#5b5955", HEDGE = "#476b31", TILE = ["#a5523c", "#9b4936", "#ad5c44", "#914333"], BRICK = ["#cba87c", "#c29a6c", "#d3b88c", "#b98a60"], PLINTH = "#94795a", WHITE = "#f2efe6";
/** what lies in the open ground between the gardens: dry grass, thin green, bare sand, gravel */
const GROUND: readonly (readonly [string, "grass" | "sand"])[] = [["#8f9356", "grass"], ["#c9b78c", "sand"], ["#7e9450", "grass"], ["#a89a72", "sand"], ["#99985f", "grass"]];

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

/** a brick wall looking +z, `len` long from the ground to `H`: a darker foot, a soldier course under the eaves */
function brickWall(k: Kit, len: number, H: number, brick: string): void {
  k.quad([0, -1.2, 0], [len, -1.2, 0], [len, 0.25, 0], [0, 0.25, 0], PLINTH, { grain: "brick" });
  k.quad([0, 0.25, 0], [len, 0.25, 0], [len, H, 0], [0, H, 0], brick, { grain: "brick" });
}

/**
 * One house, `L` along its front (which looks +z) and `W` deep, its floor at y = 0: pale brick, a deep
 * porch on white posts along part of its front, a gabled wing at one end, red tiles; `up`: two floors
 * under a low hipped roof, a white balcony over the door.
 */
function house(k: Kit, c: SiteCtx, L: number, W: number, seed: number, up: boolean): void {
  const r = rng(seed), brick = BRICK[Math.floor(r() * 4)]!, tile = TILE[Math.floor(r() * 4)]!, shut = ["#3f6a56", "#f0ede2", "#3c5a78", "#6b3f2c"][Math.floor(r() * 4)]!, fl = r() < 0.5 ? -1 : 1;
  k.place(0, 0, 0, 0, () => {
    // (drawn with the wing at +x; the other way about for half of them)
    const X = (x: number): number => x * fl, H = up ? 6.1 : 3.1, porch = up ? 0 : Math.min(2.4, W * 0.24), wing = Math.min(5.4, L * 0.3), z1 = W / 2 - porch;
    const body = box4(-L / 2, -W / 2, L / 2, z1);
    mass(k, body, -1.2, H, "#8d8168", 30);
    eachEdge(k, body, 0, (len, i) => {
      brickWall(k, len, H, brick);
      if (up) { k.lod(1); slab(k, len / 2, 2.86, 0, len, 0.16, 0.05, WHITE); k.lod(0); }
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
    const rise = Math.min(W * (up ? 0.19 : 0.23), 3.6);
    if (up) hip(k, -L / 2, -W / 2, L / 2, W / 2, H, rise, tile, { eave: 0.8, under: "#c9743a" });
    else {
      hip(k, -L / 2, -W / 2, L / 2, W / 2, H, rise, tile, { eave: 0.6, under: WHITE });
      // (the porch's floor and posts, the wing coming forward past it under its own gable)
      const p0 = -L / 2 + 0.3, p1 = L / 2 - wing, z2 = W / 2 + 1.5, a = X((p0 + p1) / 2);
      k.lod(0); k.box(a, -0.8, z1 + porch / 2, p1 - p0, 0.82, porch, "#c9bda4"); k.solid(a, z1 + porch / 2, p1 - p0, porch, -1.2, 0.02);
      const np = Math.max(2, Math.round((p1 - p0) / 3.2));
      for (let j = 0; j < np; j++) k.box(X(p0 + 0.3 + (p1 - p0 - 0.6) * j / Math.max(1, np - 0.4)), 0, W / 2 - 0.2, 0.18, H, 0.18, WHITE);
      const w0 = X(L / 2 - wing), w1 = X(L / 2 + 0.02), xa = Math.min(w0, w1), xb = Math.max(w0, w1), wb = box4(xa, z1 - 0.1, xb, z2);
      mass(k, wb, -1.2, H, "#8d8168", 30);
      eachEdge(k, wb, 0, (len, i) => { brickWall(k, len, H, brick); if (i === 1) shuttered(k, len / 2, 0.9, 1.9, 1.5, shut); else shuttered(k, len / 2 + (i ? -0.1 : 0.1), 1.0, 1.0, 1.35, shut); }, i => i !== 3);
      wingRoof(k, L, W, wing, z2, H, rise, fl, tile, brick);
      k.lod(1); k.cyl((xa + xb) / 2, H + 0.45, z2 + 0.06, 0.26, 0.08, "#5b4a3a", { seg: 10, axis: "z" }); k.lod(0);
      steps(k, 0.01, 0.02, -0.3, 1, 0.3, PATH);
    }
    // the chimney, a water tank behind the ridge, the coolers on the back wall
    k.box(X(-L * 0.24), H, -W * 0.14, 0.8, rise + 1.0, 0.6, brick, { grain: "brick" }); k.lod(1); k.box(X(-L * 0.24), H + rise + 1.0, -W * 0.14, 1.0, 0.16, 0.8, WHITE);
    for (const x of [-L * 0.3, L * 0.12]) { k.box(x, 0.2, -W / 2 - 0.35, 0.9, 0.8, 0.5, "#dcdcd6"); k.box(x, 0.28, -W / 2 - 0.61, 0.7, 0.64, 0.02, "#9a9c98"); }
    k.lod(0);
  });
}

/**
 * The front wing's own roof: its ridge runs back over it and dies into the corner of the main roof, its outer
 * side one plane with the main roof's hipped end, its inner side down to the valley where the two meet.
 * (the main roof: L by W, its eaves at H and 0.6 proud, rising `rise`; the wing: `w` wide at the +x end, or -x
 * if `fl` < 0, its front wall at z2)
 */
function wingRoof(k: Kit, L: number, W: number, w: number, z2: number, H: number, rise: number, fl: number, tile: string, brick: string): void {
  const e = 0.6, h = rise / (W / 2 + e) * (w / 2 + e), out = L / 2 + e, inn = L / 2 - w - e, m = L / 2 - w / 2, zf = z2 + 0.5, zb = W / 2 + e, zd = W / 2 - w / 2, y = H + 0.01;
  const q = (a: V3, b: V3, c: V3, d: V3, col: string): void => { const f = ([x, u, z]: V3): V3 => [x * fl, u, z]; if (fl > 0) k.quad(f(a), f(b), f(c), f(d), col); else k.quad(f(b), f(a), f(d), f(c), col); };
  const A: V3 = [out, y, zb], B: V3 = [out, y, zf], C: V3 = [m, y + h, zf], D: V3 = [m, y + h, zd], E: V3 = [inn, y, zb], F: V3 = [inn, y, zf];
  k.lod(0);
  q(B, A, D, C, tile); q(E, F, C, D, tile);
  // (its eaves' underside; the gable in the front wall's own brick)
  q([inn, H, zb], [out, H, zb], [out, H, zf], [inn, H, zf], WHITE);
  const g: [V3, V3, V3] = [[(L / 2 - w - e * 0.8) * fl, H, z2], [(L / 2 + e * 0.8) * fl, H, z2], [m * fl, y + h * 0.95, z2]];
  if (fl > 0) k.tri(g[0], g[1], g[2], brick, { grain: "brick" }); else k.tri(g[1], g[0], g[2], brick, { grain: "brick" });
  k.lod(1);
  // (the boards down the gable's two edges, those along its eaves, the ridge)
  for (const x of [out, inn]) { k.beam(x * fl, H - 0.02, zf, m * fl, H + h - 0.02, zf, 0.18, WHITE); k.box(x * fl, H - 0.12, (zb + zf) / 2, 0.08, 0.2, zf - zb, WHITE); }
  k.beam(m * fl, y + h + 0.02, zf, m * fl, y + h + 0.02, zd, 0.18, tile);
  k.lod(2);
  const n = Math.round(Math.hypot(w / 2 + e, h) / 0.75), at = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + 0.015, a[2] + (b[2] - a[2]) * t];
  for (let i = 1; i < n; i++) { const t = i / n, u = t + 0.09 / n; q(at(B, C, t), at(A, D, t), at(A, D, u), at(B, C, u), "#7c3728"); q(at(E, D, t), at(F, C, t), at(F, C, u), at(E, D, u), "#7c3728"); }
  k.lod(0);
}

/** a plain brick range under a hipped roof (a bent house's other arm, the hall's wings): `L` by `W` about its middle, shuttered windows along it */
function range(k: Kit, L: number, W: number, H: number, seed: number, roof = true): void {
  const brick = BRICK[seed % 4]!, shut = ["#3f6a56", "#f0ede2", "#3c5a78", "#6b3f2c"][seed % 4]!, b = box4(-L / 2, -W / 2, L / 2, W / 2);
  mass(k, b, -1.2, H, "#8d8168", 30);
  eachEdge(k, b, 0, len => { brickWall(k, len, H, brick); const n = Math.max(1, Math.round(len / 4)); for (let j = 0; j < n; j++) shuttered(k, (j + 0.5) * len / n, 1.0, 1.25, 1.45, shut); });
  if (roof) hip(k, -L / 2, -W / 2, L / 2, W / 2, H, Math.min(W, L) * 0.23, TILE[seed % 4]!, { eave: 0.6, under: WHITE });
}

/**
 * The company's hall: four long brick ranges under red tiles round a court, a white verandah right round
 * it, a gateway through the front one (which looks +z), a lawn, palms and a flag in the middle.
 */
function* companyHall(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const H = 3.8, LX = 66, W = 10, D = 40, zs = D / 2 - W / 2, white = WHITE;
  // the back range; the two either side; the front one, open at its middle under the same roof
  k.place(0, 0, -zs, Math.PI, () => range(k, LX, W, H, 1)); yield;
  for (const s of [-1, 1]) k.place(s * (LX / 2 - W / 2), 0, 0, s * Math.PI / 2, () => range(k, D - 2 * W, W, H, 1)); yield;
  for (const s of [-1, 1]) k.place(s * (LX / 4 + 1.6), 0, zs, 0, () => range(k, LX / 2 - 3.2, W, H, 1, false));
  k.place(0, 0, zs, 0, () => {
    hip(k, -LX / 2, -W / 2, LX / 2, W / 2, H, W * 0.23, TILE[1]!, { eave: 0.6, under: WHITE });
    // the gateway: a gabled porch on four white posts, a lantern under it, its floor
    k.lod(0); k.box(0, -0.8, 0.6, 6.4, 0.82, W + 5.2, "#c9bda4"); k.solid(0, 0.6, 6.4, W + 5.2, -1.2, 0.02);
    hip(k, -3.4, 1, 3.4, W / 2 + 3, H + 0.05, 2.2, TILE[1]!, { eave: 0.5, gable: true, wall: white, under: white });
    for (const s of [-1, 1]) for (const z of [W / 2 + 0.4, W / 2 + 2.7]) { k.box(s * 2.9, 0, z, 0.32, H, 0.32, white); k.solid(s * 2.9, z, 0.32, 0.32, 0, H); }
    k.lod(1); k.box(0, H - 0.9, 0, 0.4, 0.6, 0.4, "#ffe6b0", { night: 1 }); k.box(0, H - 0.3, 0, 0.06, 0.3, 0.06, "#3a3d42"); k.lampLight(c.life.lamps, 0, H - 0.8, 0); k.lampLight(c.life.lamps, 0, H - 0.8, W / 2 + 2);
    k.place(0, 0.02, W / 2 + 3, 0, () => steps(k, 6.4, 0, -0.45, 3, 0.34, PATH));
  });
  yield;
  // the verandah: a lean-to roof on posts all round the court, a step down to the lawn
  const cx = LX / 2 - W, cz = D / 2 - W, court = box4(-cx, -cz, cx, cz), V = 2.2;
  ringDeck(k, court, V);
  for (let i = 0; i < 4; i++) {
    const a = court[(i + 1) % 4]!, b = court[i]!;
    onWall(k, a, b, 0, L => {
      const n = Math.round(L / 3.4);
      k.lod(0); k.quad([V, H - 0.95, V + 0.3], [L - V, H - 0.95, V + 0.3], [L, H - 0.25, 0.02], [0, H - 0.25, 0.02], TILE[1]!); k.quad([L - V, H - 0.97, V + 0.3], [V, H - 0.97, V + 0.3], [0, H - 0.27, 0.02], [L, H - 0.27, 0.02], WHITE);
      for (let j = 0; j <= n; j++) { const x = V + (L - 2 * V) * j / n; k.box(x, 0, V, 0.18, H - 0.95, 0.18, WHITE); }
      k.box(L / 2, H - 1.1, V, L - 2 * V, 0.2, 0.14, WHITE);
      if (i % 2) k.lampLight(c.life.lamps, L / 2, H - 1.2, 1);
    });
  }
  const lawn = box4(-cx + V, -cz + V, cx - V, cz - V);
  k.lod(0); ringFill(k, lawn, -0.12, LAWN, { grain: "grass" });
  k.box(0, -0.5, 0, 2, 0.4, 2 * (cz - V), PATH); k.box(0, -0.5, 0, 2 * (cx - V), 0.405, 1.8, PATH);
  k.solid(0, 0, 2 * (cx - V), 2 * (cz - V), -1.2, -0.1);
  for (const s of [-1, 1]) for (const z of [-4.4, 4.4]) { palm(k, s * 9, z, 7.5, 40 + s + z, -0.12); hedgeRow(k, [s * 12, z - 1], [s * 12, z + 1], -0.12, 0.7, 5, HEDGE, "#c8437c", false); }
  k.place(0, -0.1, -5, 0, () => props.flagpole(k, 9));
  for (const s of [-1, 1]) { k.place(s * 5, -0.1, 1.8, Math.PI, () => props.bench(k)); hang(k, c.life, "sit", s * 5, 1.8, Math.PI, 2, 1, -0.1); hang(k, c.life, "chat", s * 14, 0, 0, 3, 1.3, -0.1); }
}
/** a paved walk `w` wide inside a ring, at y = 0, to be walked on */
function ringDeck(k: Kit, r: readonly P2[], w: number): void {
  for (let i = 0; i < r.length; i++) onWall(k, r[(i + 1) % r.length]!, r[i]!, 0, L => { const b = i % 2 ? L - 2 * w : L; k.lod(0); k.box(L / 2, -0.8, w / 2, b, 0.8, w, "#c9bda4"); k.solid(L / 2, w / 2, b, w, -1.2, 0); });
}

/** the hall's car park: rows of bays under white tensioned shades, about its middle; 44 by 32 */
function* shadedCars(k: Kit, c: SiteCtx, at: (u: number, v: number) => P2, yaw: number): Generator<void, void, unknown> {
  const g = c.ground;
  turf(k, c, [at(-22, -16), at(-22, 16), at(22, 16), at(22, -16)], TAR, 0.14, 6, "sand");
  for (const [row, v] of [-12.8, 0, 12.8].entries()) for (const s of row === 1 ? [-1, 1] : [row ? 1 : -1]) for (let u = -16.5; u <= 16.6; u += 11) {
    const p = at(u, v + s * 2.7), y = g(...p) + 0.14, a = yaw + (s > 0 ? Math.PI : 0) + (row === 1 ? Math.PI : 0);
    k.place(p[0], y, p[1], a, () => {
      props.carport(k, 9.6, 5.2);
      k.lod(1); for (let j = 0; j <= 4; j++) k.quad([-4.86 + j * 2.4, 0.035, 2.6], [-4.74 + j * 2.4, 0.035, 2.6], [-4.74 + j * 2.4, 0.035, -2.4], [-4.86 + j * 2.4, 0.035, -2.4], "#e9e7e0"); k.lod(0);
      for (let j = 0; j < 4; j++) if ((j * 7 + Math.round(u) + row * 5) % 3) k.place(-3.6 + j * 2.4, 0, 0, 0, () => parked(k, "car", 900 + row * 40 + j * 7 + Math.round(u)));
    });
    yield;
  }
  for (const u of [-11, 11]) { const p = at(u, 6.6), y = g(...p) + 0.14; k.place(p[0], y, p[1], 0, () => { k.lod(1); k.cyl(0, 0, 0, 0.09, 6, "#8d9296", { seg: 6 }); k.box(0, 6, 0, 1.2, 0.16, 0.4, "#ffe9b8", { night: 1 }); k.lampLight(c.life.lamps, 0, 5.8, 0); k.lod(0); k.solid(0, 0, 0.3, 0.3, 0, 6); }); }
}

/** a low rounded bush, clipped by nobody: oleander, bougainvillea */
function bush(k: Kit, x: number, z: number, y: number, r: number, i: number): void {
  k.ball(x, y - r * 0.15, z, r, ["#5b7a3a", "#6b8245", "#4f6f37", "#8a8f55"][i % 4]!, { seg: 7, from: 0, to: 0.62, squash: 0.85, grain: "leaf" });
  if (i % 3 === 0) k.ball(x + r * 0.2, y + r * 0.1, z + r * 0.15, r * 0.8, ["#c2447a", "#d98aa8", "#e2dfd4"][i % 3]!, { seg: 6, from: 0.1, to: 0.5, squash: 0.85, grain: "leaf" });
}

/** a house's place in its block: long side `L`, short side `W`, turned to face the nearer street (away from a neighbour it stands against), its door's place along the front, `at` from its own (u along the front, v out of it) to the block's */
function front([deg, x, z, w, d]: readonly [number, number, number, number, number], poly: readonly P2[], houses: readonly (readonly [number, number, number, number, number])[]): { x: number; z: number; L: number; W: number; yaw: number; door: number; at: (u: number, v: number) => P2 } {
  const L = Math.max(w, d), W = Math.min(w, d), n = Math.max(1, Math.round(L / 4.2));
  let yaw = (w >= d ? deg : deg + 90) * Math.PI / 180;
  const out = (a: number): number => toEdge(x, z, Math.sin(a), Math.cos(a), poly);
  const shut = (a: number): boolean => { const px = x + Math.sin(a) * (W / 2 + 2), pz = z + Math.cos(a) * (W / 2 + 2); return houses.some(([t, hx, hz, hw, hd]) => { const q = t * Math.PI / 180, u = px - hx, v = pz - hz; return (hx !== x || hz !== z) && Math.abs(u * Math.cos(q) - v * Math.sin(q)) < hw / 2 && Math.abs(u * Math.sin(q) + v * Math.cos(q)) < hd / 2; }); };
  if (shut(yaw) || (!shut(yaw + Math.PI) && out(yaw + Math.PI) < out(yaw))) yaw += Math.PI;
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  return { x, z, L, W, yaw, door: (Math.floor(n / 2) + 0.5) * L / n - L / 2, at: (u, v) => [x + u * cs + v * sn, z - u * sn + v * cs] };
}

/** a block of the town: its houses in their gardens, a clipped hedge along every street with a way in to each, the trees over it */
function* ahmadiBlock(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const { poly, houses, arms = [], hall, cars } = AHMADI_BLOCKS[c.site.id]!, g = c.ground, seed0 = Math.round(Math.abs(poly[0]![0]) * 10);
  turf(k, c, poly, ROUGH, 0.05, 13, "sand");
  yield;
  const inner = offsetRing(poly, -2);
  const gaps: [P2, number][] = [], keep: [number, number, number][] = [], plots: P2[][] = [], tau = Math.PI / 180;
  // the company's hall and its car park, a drive to it from the street
  if (hall) {
    const [deg, x, z] = hall, a = deg * tau, cs = Math.cos(a), sn = Math.sin(a), at = (u: number, v: number): P2 => [x + u * cs + v * sn, z - u * sn + v * cs];
    const fy = Math.max(...[[-33, -20], [33, -20], [33, 20], [-33, 20], [0, 0]].map(([u, v]) => g(...at(u!, v!)))) + 0.28;
    turf(k, c, [at(-37, -24), at(-37, 34), at(37, 34), at(37, -24)], LAWN, 0.11, 8, "grass"); plots.push([at(-37, -24), at(-37, 34), at(37, 34), at(37, -24)]);
    turf(k, c, [at(-1.6, 27.6), at(-1.6, 54), at(1.6, 54), at(1.6, 27.6)], PATH, 0.145, 5, "slab");
    yield* k.steps(x, fy, z, a, companyHall(k, c));
    for (const u of [-24, 0, 24]) keep.push([...at(u, 0), 24]);
    for (const u of [-32, -22, -12, 12, 22, 32]) { const p = at(u, 29.5); tree(k, p[0], p[1], seed0 + 90 + u, u % 4 ? "shade" : "garden", g(...p)); keep.push([p[0], p[1], 4]); }
    for (const s of [-1, 1]) hedgeRow(k, at(s * 2.6, 26), at(s * 36, 26), Math.min(g(...at(s * 3, 26)), g(...at(s * 36, 26))), 0.9, 0.9, HEDGE);
    yield;
  }
  if (cars) {
    const [deg, x, z] = cars, a = deg * tau, cs = Math.cos(a), sn = Math.sin(a), at = (u: number, v: number): P2 => [x + u * cs + v * sn, z - u * sn + v * cs];
    let far = 22; while (far < 60 && inRing(...at(-far - 0.7, 0), poly)) far += 0.5;
    turf(k, c, [at(-far, -2.8), at(-far, 2.8), at(-21.9, 2.8), at(-21.9, -2.8)], TAR, 0.14, 6, "sand"); gaps.push([at(-far + 0.8, 0), 3.6]);
    yield* shadedCars(k, c, at, a);
    keep.push([x, z, 30]); for (let u = 22; u < far; u += 6) keep.push([...at(-u, 0), 6]);
    plots.push([at(-24, -18), at(-24, 18), at(24, 18), at(24, -18)]);
    yield;
  }
  // the houses well inside the block, or with the block's corner across their front: a gravel lane to each, straight to the street the shortest way that's clear of the others
  const lanes: [P2, P2][] = [], offLane = (x: number, z: number): number => Math.min(99, ...lanes.map(([a, b]) => { const ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez))); return Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t); }));
  for (const [i, h] of houses.entries()) {
    const { W, yaw, at, door } = front(h, poly, houses), D = toEdge(...at(door, 0), Math.sin(yaw), Math.cos(yaw), poly) - W / 2;
    // (what a way out mustn't run through: the others' houses, the hall, the car park)
    const others: (readonly [number, number, number, number, number])[] = [...houses.filter((_, j) => j !== i), ...arms, ...(hall ? [[...hall, 68, 50] as const] : []), ...(cars ? [[...cars, 44, 34] as const] : [])];
    const past = (px: number, pz: number): boolean => others.every(([t, hx, hz, hw, hd]) => { const a = t * tau, u = px - hx, v = pz - hz; return Math.abs(u * Math.cos(a) - v * Math.sin(a)) > hw / 2 + 2.6 || Math.abs(u * Math.sin(a) + v * Math.cos(a)) > hd / 2 + 2.6; });
    let free = true;
    for (let v = W / 2 + 1; v < W / 2 + D && free; v += 1) free = past(...at(door, v));
    if (D < 46 && free && inRing(...at(door, W / 2 + D - 0.6), poly)) continue;
    const q = at(door, W / 2 + 4.5);
    let best = Infinity, end: P2 | null = null;
    for (let j = 0; j < 72; j++) {
      const a = j / 72 * TAU, dx = Math.sin(a), dz = Math.cos(a), r = toEdge(...q, dx, dz, poly);
      if (r >= best || Math.cos(a - yaw) < 0.12) continue;
      let ok = true;
      for (let t = 0; t < r && ok; t += 1) ok = past(q[0] + dx * t, q[1] + dz * t);
      if (ok) { best = r; end = [q[0] + dx * (r - 0.6), q[1] + dz * (r - 0.6)]; }
    }
    if (!end) continue;
    const dx = (end[0] - q[0]) / (best - 0.6), dz = (end[1] - q[1]) / (best - 0.6), side = (p: P2, e: number): P2 => [p[0] + dz * e, p[1] - dx * e], from: P2 = [q[0] - dx, q[1] - dz], ring = [side(from, -1.5), side(end, -1.5), side(end, 1.5), side(from, 1.5)];
    lanes.push([q, end]); gaps.push([[end[0] - dx * 0.8, end[1] - dz * 0.8], 2.8]); plots.push(ring);
    turf(k, c, ring, GRAVEL, 0.16, 7, "sand");
    for (let t = 0; t < best; t += 4) keep.push([q[0] + dx * t, q[1] + dz * t, 3.2]);
    yield;
  }
  // (no tree in a house, this one's or next door's)
  const indoors = (px: number, pz: number): boolean => [...houses, ...arms].some(([t, hx, hz, hw, hd]) => { const a = t * tau, u = px - hx, v = pz - hz; return Math.abs(u * Math.cos(a) - v * Math.sin(a)) < hw / 2 + 1.6 && Math.abs(u * Math.sin(a) + v * Math.cos(a)) < hd / 2 + 1.6; });
  for (const [i, h] of houses.entries()) {
    const { x, z, L, W, yaw, at, door } = front(h, poly, houses), seed = seed0 + i * 17, up = (i * 7 + seed0) % 4 === 1 && L > 14, cs = Math.cos(yaw), sn = Math.sin(yaw), F = Math.min(46, toEdge(x, z, sn, cs, poly) - W / 2);
    const corners = [at(-L / 2, -W / 2), at(L / 2, -W / 2), at(L / 2, W / 2), at(-L / 2, W / 2)], fy = Math.max(...corners.map(p => g(...p))) + 0.3;
    keep.push([x, z, L * 0.62]);
    // the lawn round it, hedged off from next door
    const m = 5.2, back = Math.min(7, toEdge(x, z, -sn, -cs, poly) - W / 2 - 2);
    // (the plot, square to the house, cut to the block's edge where that runs across it)
    const own = inner.map(([px, pz]): P2 => [(px - x) * cs - (pz - z) * sn, (px - x) * sn + (pz - z) * cs]);
    const plot = clip(own, -L / 2 - m, -W / 2 - back, L / 2 + m, W / 2 + F - 2.4).map(([u, v]) => at(u, v));
    if (plot.length > 2) { turf(k, c, plot, LAWN, 0.11, 9, "grass"); plots.push(plot); }
    k.place(x, fy, z, yaw, () => { house(k, c, L, W, seed, up); });
    // its path from the door to the street, the drive and the shade over the car
    // (the drive on whichever side it's all on the block's own ground)
    const side = (i % 2 ? 1 : -1) * (L / 2 + 2.6), open = (u: number): boolean => { for (let v = -W * 0.3; v < W / 2 + F - 0.3; v += 0.8) if (!inRing(...at(u - 1.6, v), poly) || !inRing(...at(u + 1.6, v), poly)) return false; return inRing(...at(u - 1.6, W / 2 + F - 1), poly) && inRing(...at(u + 1.6, W / 2 + F - 1), poly); }, drive = open(side) || !open(-side) ? side : -side;
    const strip = (u: number, ww: number, v0: number, v1: number, col: string, lift: number): void => { if (v1 - v0 > 1) turf(k, c, [at(u - ww / 2, v0), at(u - ww / 2, v1), at(u + ww / 2, v1), at(u + ww / 2, v0)], col, lift, 6, col === PATH ? "slab" : "sand"); };
    // (the path as far as the block's edge is out from the door: it needn't be as far as from the house's middle)
    const D = Math.min(46, toEdge(...at(door, 0), sn, cs, poly) - W / 2);
    if (offLane(...at(door, W / 2 + 4.5)) < 0.1) strip(door, 1.5, W / 2 + 0.05, W / 2 + 4.5, PATH, 0.145);
    else if (inRing(...at(door, W / 2 + D - 0.6), poly)) { strip(door, 1.5, W / 2 + 0.05, W / 2 + D - 0.5, PATH, 0.145); gaps.push([at(door, W / 2 + D - 1.4), 1.5]); }
    if (open(drive)) {
      strip(drive, 3.2, -W * 0.3, W / 2 + F - 0.3, GRAVEL, 0.16); gaps.push([at(drive, W / 2 + F - 1.4), 2.3]);
      const p = at(drive, W * 0.05), y = g(...p) + 0.145;
      k.place(p[0], y, p[1], yaw, () => { k.place(0, 0, 0, 0, () => props.carport(k, 3.4, 5.6)); if (i % 3 !== 2) parked(k, "car", seed * 31 + 7); });
    }
    // (its other arm, where it has one)
    for (const [t, ax, az, aw, ad] of arms) if (Math.hypot(ax - x, az - z) < 22) { k.place(ax, fy, az, t * tau, () => range(k, aw, ad, 3.1, seed)); keep.push([ax, az, Math.max(aw, ad) * 0.7]); }
    // flower beds under the porch, garden trees behind and beside it
    k.lod(1);
    for (const s of [-1, 1]) { const u = door + s * (1.3 + L * 0.13), p = at(u, W / 2 + (up ? 0.6 : 1.7)); k.place(p[0], g(...p), p[1], yaw, () => { k.box(0, -0.2, 0, L * 0.2, 0.55, 0.8, HEDGE); k.box(0, 0.35, 0, L * 0.19, 0.1, 0.7, ["#c8437c", "#d97a2e", "#e4d0dc", "#b03a4a"][(i + (s > 0 ? 1 : 0)) % 4]!); }); }
    k.lod(0);
    for (const [u, v, kind] of [[-L * 0.36, -W / 2 - 4.4, "shade"], [L * 0.3, -W / 2 - 4.8, "garden"], [L * 0.38, W / 2 + F * 0.6, "shade"], [-L * 0.3, W / 2 + F * 0.55, "garden"]] as const) { const p = at(u, v); if (inRing(p[0], p[1], poly) && !indoors(...p) && Math.abs(u - drive) > 3 && Math.abs(u - door) > 2.4 && offLane(...p) > 3.2) { tree(k, p[0], p[1], seed + Math.round(u * 3), kind, g(...p)); keep.push([p[0], p[1], 3.4]); } }
    if (i % 3 === 0) { const p = at(L * 0.3, W / 2 + F * 0.4); hang(k, c.life, "chat", p[0], p[1], yaw, 3, 1.3); }
    for (const s of [-1, 1]) { const a = at(s * (L / 2 + m), -W / 2 - back), b = at(s * (L / 2 + m), W / 2 + F - 3); if (inRing(...a, poly) && inRing(...b, poly) && !houses.some(([, hx, hz, hw, hd], j) => j !== i && Math.hypot(hx - (a[0] + b[0]) / 2, hz - (a[1] + b[1]) / 2) < Math.max(hw, hd) * 0.62)) {
        // (broken where a lane goes by)
        const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.2), on = (j: number): P2 => [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n];
        for (let j = 0, j0 = 0; j <= n; j++) if (j === n || offLane(...on(j)) < 2.6) { if (j - j0 > 2) { const e = on(j0), f = on(j === n ? n : j - 1); hedgeRow(k, e, f, Math.min(g(...e), g(...f)), 1.15, 0.8, HEDGE); } j0 = j + 1; }
      } }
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
  // the open ground between the gardens: worn patches of dry grass, thin green and bare sand, bushes in twos and threes, a tree here and there
  const inPlot = (x: number, z: number, m: number): boolean => plots.some(p => inRing(x, z, p) || p.some(([a, b], i) => { const [e, f] = p[(i + 1) % p.length]!, L2 = (e - a) ** 2 + (f - b) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - a) * (e - a) + (z - b) * (f - b)) / L2)); return Math.hypot(x - a - (e - a) * t, z - b - (f - b) * t) < m; }));
  for (const [i, [x, z]] of scatter(offsetRing(poly, -9), 17, seed0 + 3, 0.12).entries()) {
    if (i % 6 === 5) yield;
    if (inPlot(x, z, 1)) continue;
    const r = rng(seed0 + i * 13), R = 4.6 + r() * 2, turn = r() * TAU, lean = 0.55 + r() * 0.35, blob: P2[] = Array.from({ length: 13 }, (_, j) => { const a = j / 13 * TAU, q = R * (0.7 + r() * 0.42), u = Math.sin(a) * q * 1.12, v = Math.cos(a) * q * lean; return [x + u * Math.cos(turn) + v * Math.sin(turn), z - u * Math.sin(turn) + v * Math.cos(turn)] as P2; }), [col, grain] = GROUND[i % 5]!;
    turf(k, c, blob, col, 0.09, 9, grain);
    if (i % 2) { k.lod(1); for (let j = 0; j < 2 + i % 3; j++) { const a = r() * TAU, q = R * (0.3 + r() * 0.6), bx = x + Math.sin(a) * q, bz = z + Math.cos(a) * q; if (!inPlot(bx, bz, 1)) bush(k, bx, bz, g(bx, bz), 0.5 + r() * 0.45, i + j); } k.lod(0); }
  }
  yield;
  for (const [i, [x, z]] of scatter(offsetRing(poly, -6), 15, seed0).entries()) { if (i % 14 === 13) yield; if (!keep.some(([kx, kz, r]) => Math.hypot(kx - x, kz - z) < r + 2.2) && !indoors(x, z)) tree(k, x, z, seed0 + 600 + i, i % 3 ? "shade" : "tamarisk", g(x, z)); }
}

/** a street's verge on the villas' side: a strip of grass between the pavement and their walls, a tree every few metres, a clipped hedge between the trees where no gate's near */
function* ahmadiVerge(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const g = c.ground, seed = Math.round(Math.abs(c.site.foot[2]! * 7 + c.site.foot[3]! * 3));
  let n = 0;
  for (const [hedge, ...line] of AHMADI_VERGE[c.site.id]!) for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 2.5) continue;
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, at = (s: number, o = 0): P2 => [a[0] + dx * s - dz * o, a[1] + dz * s + dx * o];
    turf(k, c, [at(0, 1.25), at(L, 1.25), at(L, -1.25), at(0, -1.25)], n % 3 === 2 ? "#87984f" : LAWN, 0.09, 6, "grass");
    const m = Math.max(1, Math.round(L / 8.5)), w = L / m;
    for (let j = 0; j < m; j++) {
      const p = at((j + 0.5) * w, 0.15);
      if (!c.onRoad(p[0], p[1], 2)) tree(k, p[0], p[1], seed + n * 5, n % 6 === 5 ? "tamarisk" : n % 4 === 3 ? "garden" : "shade", g(...p));
      n++;
      if (hedge && w > 5) for (const [s0, s1] of [[j * w + 0.4, (j + 0.5) * w - 0.9], [(j + 0.5) * w + 0.9, (j + 1) * w - 0.4]] as const) if (s1 - s0 > 1.2) { const u = at(s0, 0.55), v = at(s1, 0.55); hedgeRow(k, u, v, Math.min(g(...u), g(...v)), 0.95, 0.75, n % 2 ? HEDGE : "#4f7436"); }
    }
    yield;
  }
}

/** a green roundabout: grass from its kerb's pavement in, a low clipped hedge, a ring of flowers, palms round a raised bed */
function ahmadiCircle(k: Kit, c: SiteCtx): void {
  const g = c.ground, y = g(0, 0) + 0.27, seed = Math.round(Math.abs(c.site.x)), N = 32;
  // (how far out it's clear of the pavement that runs round inside the kerb: these islands aren't quite round)
  const reach = Array.from({ length: N }, (_, i) => { const a = i / N * TAU; let r = 6.2; while (r < 10.4 && !c.onRoad(Math.sin(a) * (r + 0.1), Math.cos(a) * (r + 0.1), 1.7)) r += 0.1; return r; }), R = reach.map((r, i) => (reach[(i + N - 1) % N]! + r * 2 + reach[(i + 1) % N]!) / 4);
  const at = (i: number, o: number, h: number): V3 => { const a = i / N * TAU, r = Math.max(0, R[i % N]! + o); return [Math.sin(a) * r, y + h, Math.cos(a) * r]; };
  k.lod(0);
  for (let i = 0; i < N; i++) {
    // a low stone edge, the lawn rising inside it to the flowers
    k.quad(at(i, 0, -0.5), at(i + 1, 0, -0.5), at(i + 1, 0, 0.1), at(i, 0, 0.1), "#cfc6b2"); k.quad(at(i, 0, 0.1), at(i + 1, 0, 0.1), at(i + 1, -0.22, 0.1), at(i, -0.22, 0.1), "#dcd4c2");
    k.quad(at(i, -0.22, 0.06), at(i + 1, -0.22, 0.06), [Math.sin((i + 1) / N * TAU) * 4.6, y + 0.26, Math.cos((i + 1) / N * TAU) * 4.6], [Math.sin(i / N * TAU) * 4.6, y + 0.26, Math.cos(i / N * TAU) * 4.6], LAWN, { grain: "grass" });
    k.tri([Math.sin(i / N * TAU) * 4.6, y + 0.26, Math.cos(i / N * TAU) * 4.6], [Math.sin((i + 1) / N * TAU) * 4.6, y + 0.26, Math.cos((i + 1) / N * TAU) * 4.6], [0, y + 0.34, 0], LAWN, { grain: "grass" });
  }
  for (let i = 0; i < N; i += 2) { const p = at(i, -1.3, 0), q = at(i + 2, -1.3, 0), t = 0.94; hedgeRow(k, [p[0], p[2]], [p[0] + (q[0] - p[0]) * t, p[2] + (q[2] - p[2]) * t], y + 0.08, 0.6, 0.75, HEDGE, undefined, i % 4 === 0); }
  k.lod(1);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, b = (i + 1) / 12 * TAU; onWall(k, [Math.sin(a) * 4.7, Math.cos(a) * 4.7], [Math.sin(b) * 4.7, Math.cos(b) * 4.7], y, L => k.box(L / 2, 0, 0, L, 0.42, 1.1, i % 2 ? "#c8437c" : "#e0b030", { grain: "leaf" })); }
  k.lod(0);
  turned(k, 0, y, 0, [[2.5, 0], [2.5, 0.75], [2.2, 0.75], [2.2, 0.6]], 12, "#e4dccb"); turned(k, 0, y + 0.6, 0, [[2.2, 0], [0, 0.12]], 12, "#5b4a34");
  k.solid(0, 0, 4.4, 4.4, y - 0.5, y + 0.75);
  palm(k, 0, 0, 8.5, seed, y + 0.6);
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * TAU; palm(k, Math.sin(a) * 3.5, Math.cos(a) * 3.5, 6.2 + (i % 2), seed + i + 1, y + 0.28); }
  // two low lanterns in the beds, throwing their light up the palms
  k.lod(1);
  for (const s of [-1, 1]) { k.box(s * 5.7, y + 0.1, s * 0.8, 0.36, 0.9, 0.36, "#2b2b2b"); k.box(s * 5.7, y + 1.0, s * 0.8, 0.3, 0.34, 0.3, "#ffe6b0", { night: 1 }); k.box(s * 5.7, y + 1.34, s * 0.8, 0.42, 0.06, 0.42, "#2b2b2b"); k.lampLight(c.life.lamps, s * 5.7, y + 1.2, s * 0.8); }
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

// ---- the hall's three pictures: drawn on the wall, x along it from its left, y up from its foot, 3.6 m high ----

const PICH = 3.6;
/** a flat shape of a picture, `n` layers off the wall, lit from behind (its corners anticlockwise as you look at it) */
function cut(k: Kit, q: readonly P2[], n: number, col: string, glow = 0.55): void {
  // (what runs over its top edge, smoke mostly, is cut off there)
  const z = 0.02 + n * 0.012, p = q.some(v => v[1] > PICH) ? clip(q, -1e3, -1e3, 1e3, PICH) : q;
  if (p.length < 3) return;
  if (p.length === 4) { k.quad([p[0]![0], p[0]![1], z], [p[1]![0], p[1]![1], z], [p[2]![0], p[2]![1], z], [p[3]![0], p[3]![1], z], col, { always: glow }); return; }
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(p.map(([x, y]) => new THREE.Vector2(x, y)), [])) k.tri([p[a!]![0], p[a!]![1], z], [p[b!]![0], p[b!]![1], z], [p[c!]![0], p[c!]![1], z], col, { always: glow });
}
/** a bar of a picture from (x0, y0) to (x1, y1), `w` thick */
function bar(k: Kit, x0: number, y0: number, x1: number, y1: number, w: number, n: number, col: string, glow = 0.55): void {
  const L = Math.hypot(x1 - x0, y1 - y0) || 1, u = -(y1 - y0) / L * w / 2, v = (x1 - x0) / L * w / 2;
  cut(k, [[x0 - u, y0 - v], [x1 - u, y1 - v], [x1 + u, y1 + v], [x0 + u, y0 + v]], n, col, glow);
}
const rect = (x0: number, y0: number, x1: number, y1: number): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const disc = (x: number, y: number, r: number, n = 14, sy = 1): P2[] => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * TAU) * r, y + Math.sin(i / n * TAU) * r * sy] as P2);
/** the sky in bands from the horizon at y up, and the land or sea under it to the foot */
function ground2(k: Kit, L: number, y: number, sky: readonly string[], land: readonly string[]): void {
  sky.forEach((c, i) => cut(k, rect(0, y + (PICH - y) * i / sky.length, L, y + (PICH - y) * (i + 1) / sky.length), 0, c));
  land.forEach((c, i) => cut(k, rect(0, y * (land.length - 1 - i) / land.length, L, y * (land.length - i) / land.length), 0, c));
}
/** a man in a dishdasha or overalls, `h` tall, standing at (x, y) */
function man(k: Kit, x: number, y: number, h: number, col: string, n: number): void {
  cut(k, [[x - h * 0.13, y], [x + h * 0.13, y], [x + h * 0.1, y + h * 0.82], [x - h * 0.1, y + h * 0.82]], n, col); cut(k, disc(x, y + h * 0.9, h * 0.085, 8), n, "#7a5136"); cut(k, [[x - h * 0.1, y + h * 0.9], [x + h * 0.1, y + h * 0.9], [x + h * 0.07, y + h], [x - h * 0.07, y + h]], n + 1, col);
}
/** a drilling derrick, its foot's middle at (x, y), `h` tall: four stages of crossed braces, the crown, the hut at its foot */
function derrick(k: Kit, x: number, y: number, h: number, n: number, col = "#3a2c22"): void {
  const w = h * 0.17, half = (t: number): number => w * (1 - t * 0.78), t = h * 0.018;
  for (const s of [-1, 1]) bar(k, x + s * w, y, x + s * half(1), y + h, t * 1.5, n, col);
  for (let i = 0; i < 5; i++) { const a = i / 5, b = (i + 1) / 5; bar(k, x - half(b), y + h * b, x + half(b), y + h * b, t, n, col); bar(k, x - half(a), y + h * a, x + half(b), y + h * b, t * 0.8, n, col); bar(k, x + half(a), y + h * a, x - half(b), y + h * b, t * 0.8, n, col); }
  cut(k, rect(x - w * 0.5, y + h, x + w * 0.5, y + h * 1.04), n, col); cut(k, rect(x - w * 1.5, y - h * 0.01, x + w * 1.5, y + h * 0.05), n + 1, "#5a4230"); bar(k, x, y, x, y + h, t * 0.7, n, "#8a7a60");
  cut(k, rect(x + w * 1.2, y, x + w * 3.0, y + h * 0.15), n + 1, "#8a5a3a"); cut(k, [[x + w * 1.05, y + h * 0.15], [x + w * 3.15, y + h * 0.15], [x + w * 2.1, y + h * 0.23]], n + 1, "#5b3626");
}
/** Burgan, 1938: the gusher over the first derrick, others along the skyline, the camp's tents, the lorry, a string of camels, men looking on */
function wellScene(k: Kit, L: number): void {
  ground2(k, L, 1.25, ["#f2d9a2", "#ecc888", "#dfb179", "#c79a78"], ["#c99b62", "#bb8a52", "#a87844"]);
  cut(k, disc(L * 0.8, 1.95, 0.42, 18), 1, "#fff2c8", 0.9);
  cut(k, [[0, 1.2], [L * 0.22, 1.2], [L * 0.34, 1.25], [L * 0.2, 1.52], [L * 0.09, 1.44], [0, 1.6]], 1, "#d3a76e"); cut(k, [[L * 0.52, 1.24], [L, 1.2], [L, 1.5], [L * 0.86, 1.4], [L * 0.7, 1.55]], 1, "#cfa268");
  derrick(k, L * 0.61, 1.28, 0.95, 2, "#8a6a4a"); derrick(k, L * 0.7, 1.26, 0.8, 2, "#947352"); derrick(k, L * 0.92, 1.27, 0.7, 2, "#9c7c5a");
  const x = L * 0.36;
  // (the oil blowing over the crown and falling away on the wind)
  cut(k, [[x - 0.06, 2.4], [x + 0.06, 2.4], [x + 0.22, 3.1], [x + 0.95, 3.02], [x + 1.5, 2.5], [x + 1.3, 3.2], [x + 0.6, 3.5], [x - 0.2, 3.45], [x - 0.5, 3.05], [x - 0.12, 3.12]], 2, "#2a1f18", 0.4);
  derrick(k, x, 0.95, 1.75, 4);
  for (const [i, u] of [0.05, 0.115, 0.175].entries()) { const a = L * u, y = 0.72 + i * 0.14, w = 0.72 - i * 0.12, h = 0.5 - i * 0.07; cut(k, [[a - w, y], [a + w, y], [a, y + h]], 4 - i, "#efe3c6"); cut(k, [[a - w * 0.2, y], [a + w * 0.12, y], [a, y + h * 0.6]], 5 - i, "#7c6a50"); }
  // (the lorry)
  { const a = L * 0.5, y = 0.55; cut(k, rect(a - 0.75, y + 0.16, a + 0.35, y + 0.52), 5, "#5d6b4a"); cut(k, [[a + 0.35, y + 0.16], [a + 0.95, y + 0.16], [a + 0.95, y + 0.36], [a + 0.72, y + 0.4], [a + 0.66, y + 0.62], [a + 0.35, y + 0.62]], 5, "#4b5a3c"); cut(k, rect(a + 0.42, y + 0.42, a + 0.6, y + 0.56), 6, "#d9d2b4"); for (const u of [-0.5, 0.66]) { cut(k, disc(a + u, y + 0.14, 0.15), 6, "#241f1b"); cut(k, disc(a + u, y + 0.14, 0.06, 8), 7, "#a89a80"); } }
  // (camels, nose to tail)
  for (let i = 0; i < 4; i++) { const a = L * 0.7 + i * 1.02, y = 0.5, c = i % 2 ? "#8a5f38" : "#7a5230"; cut(k, [[a - 0.36, y + 0.42], [a + 0.3, y + 0.42], [a + 0.34, y + 0.62], [a + 0.12, y + 0.68], [a - 0.02, y + 0.9], [a - 0.16, y + 0.68], [a - 0.38, y + 0.6]], 5, c); for (const u of [-0.32, -0.22, 0.18, 0.27]) bar(k, a + u, y, a + u, y + 0.46, 0.05, 5, c); cut(k, [[a + 0.26, y + 0.48], [a + 0.36, y + 0.46], [a + 0.56, y + 0.86], [a + 0.7, y + 0.86], [a + 0.7, y + 0.95], [a + 0.48, y + 0.97]], 5, c); }
  for (const [u, y, h, c] of [[0.27, 0.42, 0.62, "#f0ead8"], [0.295, 0.4, 0.66, "#e6dcc4"], [0.42, 0.4, 0.62, "#6a7a86"], [0.445, 0.44, 0.6, "#f0ead8"], [0.585, 0.36, 0.64, "#f0ead8"]] as const) man(k, L * u, y, h, c, 6);
}
/** the first cargo, 1946: a tanker lying at the long pier, hung with flags, tugs and dhows about her, the tanks and the ridge behind */
function shipScene(k: Kit, L: number): void {
  ground2(k, L, 1.5, ["#e8e2c8", "#cfdcd6", "#a9c8d4", "#86b0c8"], ["#3f8297", "#2f7088", "#235c74"]);
  cut(k, [[0, 1.5], [L * 0.3, 1.5], [L * 0.22, 1.66], [L * 0.12, 1.72], [0, 1.86]], 1, "#c8a877"); for (const [i, u] of [0.03, 0.075, 0.12, 0.165].entries()) { cut(k, rect(L * u, 1.62 + (3 - i) * 0.02, L * u + 0.58, 1.95 + (3 - i) * 0.02), 2, "#e9e6da"); cut(k, [[L * u, 1.95 + (3 - i) * 0.02], [L * u + 0.58, 1.95 + (3 - i) * 0.02], [L * u + 0.29, 2.02 + (3 - i) * 0.02]], 2, "#c9c5b6"); }
  // (the pier on its legs, the loading arms' gantry)
  cut(k, rect(L * 0.1, 1.42, L * 0.78, 1.52), 3, "#5b4a3a"); for (let u = 0.12; u < 0.78; u += 0.022) bar(k, L * u, 1.12, L * u, 1.44, 0.05, 2, "#4a3b2e"); for (const u of [0.46, 0.52, 0.58]) { bar(k, L * u, 1.5, L * u, 2.25, 0.05, 3, "#6d5a46"); bar(k, L * u, 2.25, L * u + 0.4, 1.9, 0.04, 3, "#6d5a46"); }
  // the tanker: black over red, white houses amidships and aft, her funnel aft, masts
  const a = L * 0.28, w = L * 0.56, y = 0.78, at = (u: number, v: number): P2 => [a + w * u, y + v];
  cut(k, [at(0.03, -0.06), at(0.95, -0.06), at(0.965, 0.14), at(0.012, 0.14)], 5, "#8c2f28"); cut(k, [at(0.012, 0.14), at(0.965, 0.14), at(1, 0.74), at(0.93, 0.66), at(0.86, 0.5), at(0.2, 0.5), at(0.14, 0.62), at(0, 0.66)], 5, "#22262b");
  cut(k, rect(a + w * 0.46, y + 0.5, a + w * 0.55, y + 0.98), 5, "#f1eee4"); cut(k, rect(a + w * 0.445, y + 0.98, a + w * 0.565, y + 1.14), 5, "#e2ddcf"); cut(k, rect(a + w * 0.03, y + 0.6, a + w * 0.17, y + 1.0), 5, "#f1eee4"); cut(k, [at(0.07, 1.0), at(0.125, 1.0), at(0.12, 1.5), at(0.075, 1.5)], 6, "#d8a63a"); cut(k, rect(a + w * 0.075, y + 1.38, a + w * 0.12, y + 1.5), 7, "#1f2226");
  for (let i = 0; i < 6; i++) { cut(k, disc(a + w * (0.045 + i * 0.022), y + 0.78, 0.035, 8), 6, "#3a4a56"); if (i < 4) cut(k, rect(a + w * (0.452 + i * 0.027), y + 1.02, a + w * (0.47 + i * 0.027), y + 1.1), 6, "#3a4a56"); }
  for (const u of [0.3, 0.72]) { bar(k, ...at(u, 0.5), ...at(u, 1.75), 0.05, 5, "#c9b48c"); bar(k, ...at(u, 0.95), ...at(u + 0.08, 1.3), 0.03, 5, "#c9b48c"); }
  bar(k, ...at(0.18, 0.56), ...at(0.86, 0.56), 0.04, 6, "#b9432f");
  // (dressed overall: flags from stem to stern over her masts)
  for (const [p, q] of [[at(0.0, 0.7), at(0.3, 1.75)], [at(0.3, 1.75), at(0.72, 1.75)], [at(0.72, 1.75), at(1, 0.78)]] as const) for (let i = 1; i < 12; i++) { const t = i / 12, fx = p[0] + (q[0] - p[0]) * t, fy = p[1] + (q[1] - p[1]) * t - Math.sin(t * Math.PI) * 0.08; cut(k, [[fx - 0.07, fy], [fx, fy - 0.17], [fx + 0.07, fy]], 7, ["#c8322e", "#f3f0e6", "#2f6f4a", "#e0b030", "#2f5f98"][i % 5]!); }
  // a tug at her bow, a dhow under sail, gulls, the glitter on the water
  { const x = L * 0.9, v = 0.55; cut(k, [[x - 0.6, v + 0.02], [x - 0.5, v - 0.12], [x + 0.5, v - 0.12], [x + 0.68, v + 0.16], [x - 0.6, v + 0.1]], 8, "#7d2a24"); cut(k, rect(x - 0.1, v + 0.1, x + 0.3, v + 0.42), 7, "#f1eee4"); cut(k, rect(x - 0.34, v + 0.1, x - 0.18, v + 0.55), 7, "#1f2226"); }
  { const x = L * 0.13, v = 0.62; cut(k, [[x - 0.8, v + 0.22], [x - 0.5, v - 0.05], [x + 0.55, v - 0.05], [x + 1.0, v + 0.34], [x + 0.5, v + 0.14], [x - 0.5, v + 0.12]], 8, "#6b4326"); bar(k, x + 0.05, v + 0.1, x + 0.1, v + 1.25, 0.05, 7, "#4a3020"); cut(k, [[x - 0.65, v + 0.3], [x + 0.62, v + 0.42], [x + 0.32, v + 1.55]], 6, "#f4ecd6"); }
  for (let i = 0; i < 16; i++) { const x = L * ((i * 0.377 + 0.05) % 0.92), v = 0.1 + (i % 5) * 0.09; bar(k, x, v, x + 0.5 + (i % 3) * 0.2, v, 0.025, 1, "#8fc3cf"); }
  for (const [u, v] of [[0.2, 2.9], [0.24, 3.05], [0.66, 3.1], [0.9, 2.7]] as const) { bar(k, L * u - 0.14, v + 0.06, L * u, v, 0.03, 2, "#f6f4ec"); bar(k, L * u, v, L * u + 0.14, v + 0.06, 0.03, 2, "#f6f4ec"); }
}
/** 1991: the wells alight under black smoke, oil lying on the sand, the crews with their hoses and the water going in */
function fireScene(k: Kit, L: number): void {
  ground2(k, L, 1.05, ["#d9742e", "#a5482a", "#5e302a", "#33242a"], ["#7a5636", "#63452d", "#4a3526"]);
  const plume = (x: number, y: number, s: number, n: number): void => {
    // (the smoke leaning away on the wind, puff on puff; the flame under it)
    for (let i = 0; i < 6; i++) cut(k, disc(x + s * (0.12 + i * 0.3), y + s * (1.0 + i * 0.36), s * (0.26 + i * 0.13), 11, 0.8), n, i % 2 ? "#1d191b" : "#262022", 0.3);
    const fl = (w: number, h: number, c: string, m: number): void => cut(k, [[x - w * 0.3, y], [x + w * 0.3, y], [x + w * 0.75, y + h * 0.42], [x + w * 0.42, y + h * 0.5], [x + w * 0.62, y + h * 0.8], [x + w * 0.14, y + h * 0.7], [x + w * 0.1, y + h], [x - w * 0.24, y + h * 0.66], [x - w * 0.5, y + h * 0.74], [x - w * 0.42, y + h * 0.4], [x - w * 0.7, y + h * 0.36]], m, c, 1);
    fl(s * 0.42, s * 1.35, "#e2521c", n + 1); fl(s * 0.27, s * 1.0, "#f79a24", n + 2); fl(s * 0.14, s * 0.62, "#ffe07a", n + 3); cut(k, rect(x - s * 0.06, y - s * 0.12, x + s * 0.06, y + s * 0.02), n + 3, "#2a2422");
  };
  plume(L * 0.63, 1.1, 0.42, 1); plume(L * 0.76, 1.08, 0.36, 1); plume(L * 0.09, 1.06, 0.55, 1); plume(L * 0.88, 0.98, 0.66, 5); plume(L * 0.37, 0.86, 1.25, 5);
  for (const [u, y, r] of [[0.2, 0.62, 0.9], [0.55, 0.5, 1.2], [0.8, 0.34, 1.0], [0.05, 0.3, 0.7]] as const) { cut(k, disc(L * u, y, r, 14, 0.13), 6, "#15120f", 0.3); cut(k, disc(L * u + r * 0.1, y + 0.02, r * 0.5, 10, 0.09), 7, "#c0602a", 0.6); }
  // (three men behind a heat shield, their two jets going in at the fire's foot; a crane with its hook over the well)
  const s = L * 0.56, m = L * 0.37; cut(k, rect(s - 0.3, 0.5, s - 0.2, 1.15), 10, "#a9a69c"); for (const [i, u] of [0.1, 0.42, 0.74].entries()) man(k, s + u, 0.46 + i * 0.03, 0.72, i % 2 ? "#c98a2a" : "#b23a26", 10);
  for (const [y0, y1] of [[0.98, 1.12], [0.86, 0.96]] as const) for (let i = 0; i < 7; i++) { const t = i / 7, u = (i + 1) / 7, yy = (q: number): number => y0 + (y1 - y0) * q + Math.sin(q * Math.PI) * 0.34; bar(k, s - 0.25 + (m + 0.15 - s) * t, yy(t), s - 0.25 + (m + 0.15 - s) * u, yy(u), 0.05 + t * 0.07, 11, i > 4 ? "#dfe9ea" : "#b7d3dc", 0.8); }
  { const x = L * 0.17; cut(k, rect(x - 0.7, 0.42, x + 0.7, 0.8), 9, "#c9982a"); cut(k, rect(x - 0.62, 0.8, x - 0.1, 1.2), 9, "#d8a836"); cut(k, rect(x - 0.52, 0.9, x - 0.22, 1.12), 10, "#33434d"); for (const u of [-0.45, 0, 0.45]) cut(k, disc(x + u, 0.4, 0.17), 10, "#1b1a19"); bar(k, x + 0.1, 0.85, m - 0.5, 2.75, 0.12, 9, "#d8a836"); bar(k, m - 0.5, 2.75, m - 0.5, 1.95, 0.03, 9, "#1b1a19"); }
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
  // (polished, lit from the ceiling: a paler field round the table, a bright line in the floor about it)
  { const pad = ngon(-11.5, -4, 6.4, 28), rim = ngon(-11.5, -4, 6.6, 28); ringFill(k, rim, Y + 0.02, "#e9dcb8", { night: 0.55 }); ringFill(k, pad, Y + 0.035, "#878d90", { night: 0.42, gloss: 0.4 }); for (const p of [hall.map(([x, z]) => [-10 + (x + 10) * 0.94, -4 + (z + 4) * 0.94] as P2)]) ringFill(k, p, Y + 0.01, "#70787d", { night: 0.3, gloss: 0.4 }); }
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
  k.box(4.6, Y + 0.7, -6.2, 0.4, 5.7, 5.7, "#d3c39a", { night: 0.12 }); k.solid(4.6, -6.2, 0.4, 5.7, Y, Y + 6.4); k.lod(1); for (const s of [-1, 1]) k.beam(4.6, Y + 6.4, -6.2 + s * 2.4, 4.6, Y + 8.2, -6.2 + s * 2.4, 0.08, "#3a444b"); for (const [y, z] of [[2.6, -7.1], [4.5, -5.3]] as const) k.box(4.6, Y + y, z, 0.43, 0.05, 3.9, "#b9a878"); k.box(4.6, Y, -6.2, 0.6, 0.7, 3, SLATE);
  k.lod(0);
// (its name on a board across the faces of the two columns at the porch's north end, nothing before it)
  k.sign(6.78, Y + 5.3, 5.2, 7.4, 0.86, { ar: "معرض أحمد الجابر للنفط والغاز", en: "AHMAD AL-JABER OIL & GAS EXHIBITION", style: "plate", bg: "#2a3238", fg: "#eef0ea" }, { night: 0.8, yaw: Math.PI / 2, thick: 0.12 });
  for (const z of [-15, -5.6, 4]) k.lampLight(life.lamps, 5, Y + 6.4, z);
  yield;
  // inside: a long lit picture on each wall with its own story, the map on its winding table, the desk
  const back = Y + 6.5;
  for (const [a, b, scene, ar, en] of [[[-20.2, 6.6], [-21.4, -13], wellScene, "اكتشاف النفط، برقان ١٩٣٨", "THE DISCOVERY OF OIL, BURGAN 1938"], [[-4.2, 11.6], [-20.2, 6.6], shipScene, "أول شحنة نفط، الأحمدي ١٩٤٦", "THE FIRST SHIPMENT, 1946"], [[-21.4, -13], [-5.8, -20.4], fireScene, "حرائق الآبار ١٩٩١", "THE WELL FIRES, 1991"]] as [P2, P2, (k: Kit, L: number) => void, string, string][]) {
    onWall(k, a, b, 0, L => {
      k.lod(0); k.quad([0, Y, 0.06], [L, Y, 0.06], [L, back, 0.06], [0, back, 0.06], "#2a2f34", { both: true, night: 0.1 });
      // (the picture in its dark frame, a strip of light under it and over it)
      k.box(L / 2, Y + 1.0, 0.1, L - 1, 0.12, 0.16, "#14171a"); k.box(L / 2, Y + 4.78, 0.1, L - 1, 0.12, 0.16, "#14171a");
      for (const y of [0.92, 4.9]) k.box(L / 2, Y + y, 0.12, L - 1.4, 0.05, 0.1, "#fff0d0", { always: 0.8 });
      k.place(0.6, Y + 1.12, 0.09, 0, () => scene(k, L - 1.2));
      k.sign(L / 2, Y + 5.3, 0.16, 5.6, 0.7, { ar, en, style: "plate", bg: "#1d2125", fg: "#f2efe6" }, { night: 0.9 });
    });
    // (its light falls on the floor before it)
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; k.lampLight(life.lamps, mx - (b[1] - a[1]) / n * 2.6, Y + 4.4, mz + (b[0] - a[0]) / n * 2.6);
    yield;
  }
  k.place(-11.5, Y, -4, 0.2, () => {
    const t: P2[] = ngon(0, 0, 1, 14).map(([x, z], i) => [x * (3.6 + 0.5 * Math.sin(i * 1.4)), z * (2.6 + 0.4 * Math.cos(i * 1.1))] as P2);
    deck(k, t, 0.85, 0, "#30363b", "#1f2427");
    // (a lit band round its side under the top, the sea of its map faintly lit)
    eachEdge(k, t, 0, L => { k.quad([0, 0.6, 0.02], [L, 0.6, 0.02], [L, 0.72, 0.02], [0, 0.72, 0.02], "#9fd0e6", { always: 0.75 }); k.quad([0, 0.02, 0.02], [L, 0.02, 0.02], [L, 0.1, 0.02], [0, 0.1, 0.02], "#ffe6b0", { always: 0.6 }); });
    ringFill(k, t.map(([x, z]) => [x * 0.95, z * 0.95] as P2), 0.862, "#27485c", { always: 0.35 });
    // Kuwait, white on the dark sea: the land's outline, the wells' little derricks lit on it
    const land: P2[] = [[-1.9, -0.7], [-2.3, 0.0], [-1.7, 1.2], [-0.4, 1.35], [1.5, 1.4], [1.3, 0.6], [0.9, 0.05], [0.4, -0.35], [0.75, -0.55], [0.6, -1.1], [0.1, -1.5], [-0.8, -1.5]];
    ringFill(k, land, 0.875, "#e8edee", { always: 0.5 });
    k.lod(1);
    for (const [x, z] of [[0.7, 0.6], [0.9, 0.95], [-0.7, 0.4], [-0.2, -0.9], [0.1, -1.1], [-1.0, -0.2]] as const) { k.beam(x, 0.87, z, x, 1.12, z, 0.05, "#5a6268"); k.box(x, 1.12, z, 0.06, 0.05, 0.06, "#6f8cff", { night: 1 }); }
    k.lod(0);
    for (const [x, z, a] of [[0, 4.2, Math.PI], [-4.6, 0.6, Math.PI / 2], [1, -3.9, 0]] as const) hang(k, life, "chat", x, z, a, 2, 1.0);
  });
  k.box(-3.2, Y, 6.4, 5, 1.1, 1.0, "#d9d6cc"); k.solid(-3.2, 6.4, 5, 1.0, Y, Y + 1.1);
  k.lampLight(life.lamps, -11.5, Y + 4.6, -4); for (const [x, z] of [[-16, -9], [-7, -14], [-15, 3], [-5, 4]] as const) { k.lampLight(life.lamps, x, Y + 4.8, z); k.cyl(x, Y + 5.7, z, 0.22, 0.5, "#14171a", { seg: 8 }); k.cyl(x, Y + 5.68, z, 0.17, 0.03, "#fff0d0", { seg: 8, always: 1 }); } k.box(-11.5, Y + 6.2, -4, 2.6, 0.12, 2.6, "#fff2d6", { always: 0.9 }); k.lod(1); for (let i = 0; i < 8; i++) { k.box(-10, Y + 6.3, -18.6 + i * 3.9, 20, 0.12, 0.08, "#4a5258"); if (i < 6) k.box(-18.4 + i * 3.7, Y + 6.34, -5, 0.08, 0.12, 26, "#4a5258"); }
  yield;
  // ---- the court: pale flags, a dark strip down its middle, red-brown sectors either side ----
  const court: P2[] = [[2, -33], [2, 12], [16.6, 15.4], [22.4, 2.4], [26.8, -3.6], [26.8, -16.6], [25, -28.6], [17.6, -40.4], [4, -42]];
  k.lod(0); { const f: P2[] = [[1.4, -20.8], [1.4, 9.6], [4.4, 9], [4.4, -20.2]]; deck(k, f, Y, Y - 0.8, FLAG, PALE2); }
  // (up onto it from the flags: as many steps as the ground's fall takes)
  { const lo = Math.min(g(5.6, 6), g(5.6, -6), g(5.6, -18)) + 0.1, n = Math.max(2, Math.round((Y - lo) / 0.16)); onWall(k, [4.4, 9], [4.4, -20.2], 0, L => k.place(L / 2, 0, 0, 0, () => steps(k, L, Y, lo, n, 0.36, FLAG, PALE2))); }
  turf(k, c, court, FLAG, 0.1, 7, "slab");
  turf(k, c, [[4.6, -39.6], [4.6, -24], [17, -19], [24.4, -24.6], [24, -28.6], [17, -39.4]], RED, 0.13, 7, "pave"); turf(k, c, [[4.6, 1], [4.6, 11.6], [16, 14], [21.4, 2.4], [22.4, 0.6], [14, -2.4]], RED, 0.13, 7, "pave");
  turf(k, c, [[4.8, -6.8], [4.8, -3.6], [26.8, -6.6], [26.8, -9.8]], SLATE, 0.14, 7, "slab");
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
  const strip = (a: number, b: number, col: string, lift: number): void => turf(k, c, [[x0, zc(x0) + a], [x0, zc(x0) + b], [x1, zc(x1) + b], [x1, zc(x1) + a]], col, lift, 8, "slab");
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

export const AHMADI_BUILDERS: Record<string, Builder> = { ahmadiBlock, ahmadiVerge, ahmadiCircle, exhibition, exhibitionWalk };
