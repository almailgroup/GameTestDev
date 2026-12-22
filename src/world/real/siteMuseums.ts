/**
 * Two small museums among the houses, as they stand (photographs and the satellite picture to look
 * at, OpenStreetMap for where):
 *
 * - `qurain`: the house in Al-Qurain where nineteen men of the Messilah group held out for ten hours
 *   on 24 February 1991 and twelve died, kept as the tanks left it: three storeys of yellow brick with
 *   their corner shot away, floors hanging, blockwork bared; the low range by the gate with a shell
 *   hole through it; the garden wall with its broken end; and on the green before it the memorial, a
 *   slab of sandstone on a stepped plinth with a verse and a fingerprint, and the flag.
 *   `qurainTank`, a site of its own across the street: the T-55 behind its railing.
 * - `tareq`: the Tareq Rajab Museum in Jabriya, the family's villa: the white stone entrance built
 *   out in front of it, its carved Indian door under a pointed arch, arched windows behind bronze
 *   lattice either side; and the house over it, honey stone under green tiles, its tall arched
 *   window, its band of lattice, its carved timber oriel.
 */
import { rng, type Kit, type Shape } from "../kit/Kit";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { hang } from "./siteBuildersExtra";
import { bed, clump, drape, Land, Planting, slabs, TAU, type V3 } from "./parkLand";
import { bench, flagPole } from "./parkProps";
import { rect } from "./siteBoulevard";
import { QURAIN_AT, TAREQ_AT } from "./sitesParks";

type Gen = Generator<void, void, unknown>;
const WALLED: Shape = { grain: "brick" }, ROUGH: Shape = { grain: "stone" }, CUT: Shape = { grain: "ashlar" };
const BRICK = ["#cbab72", "#c9a970", "#ccac74", "#caa96f"], BLOCK = "#a7a094", CONCRETE = "#b3aca0", STEEL = "#6f757a", RUST = "#7a5a44";

/**
 * A wall of brick standing as a shell left it: `L` along x from its left end, `T` thick, `H` high,
 * laid course by course where `there` says there's still wall, so its broken edges step like brick;
 * the blockwork shows where it's broken. Solid wherever it stands at walking height. Laid a few
 * courses at a time, each lot in the frame `frame` opens.
 */
function* brickwork(k: Kit, frame: (fn: () => void) => void, L: number, H: number, T: number, there: (u: number, y: number) => boolean, o: { back?: string; seed?: number; course?: number } = {}): Gen {
  const C = o.course ?? 0.25, B = 0.24, seed = o.seed ?? 0, y0 = -0.5, runs: [number, number, number][] = [], n = Math.round(L / B), rows = Math.ceil((H - 0.02) / C);
  const row = (y: number, h: number, i: number): void => {
    let from = -1;
    for (let j = 0; j <= n; j++) {
      const on = j < n && there((j + 0.5) * L / n, y + h / 2);
      if (on && from < 0) from = j;
      if (on || from < 0) continue;
      // (courses break half a brick apart)
      const a = from === 0 ? 0 : from * L / n + ((i & 1) ? 0.09 : 0), b = j === n ? L : j * L / n - ((i & 1) ? 0 : 0.09), c = BRICK[(i * 7 + seed) % 4]!;
      from = -1;
      if (b - a < 0.1) continue;
      k.quad([a, y, T / 2], [b, y, T / 2], [b, y + h, T / 2], [a, y + h, T / 2], c, WALLED);
      k.quad([b, y, -T / 2], [a, y, -T / 2], [a, y + h, -T / 2], [b, y + h, -T / 2], o.back ?? "#bdb3a2", ROUGH);
      k.quad([a, y + h, T / 2], [b, y + h, T / 2], [b, y + h, -T / 2], [a, y + h, -T / 2], BLOCK);
      k.quad([a, y, -T / 2], [a, y, T / 2], [a, y + h, T / 2], [a, y + h, -T / 2], BLOCK); k.quad([b, y, T / 2], [b, y, -T / 2], [b, y + h, -T / 2], [b, y + h, T / 2], BLOCK);
      if (y > 0.3 && !there((a + b) / 2, y - 0.05)) k.quad([a, y, -T / 2], [b, y, -T / 2], [b, y, T / 2], [a, y, T / 2], BLOCK);
      // (solid to the top where there's wall at chest height; to the sill under a window)
      if (y <= 0.5 && y + h > 0.5) runs.push([a, b, 0.9]); if (y <= 1.3 && y + h > 1.3) runs.push([a, b, H * 0.96]);
    }
  };
  for (let i = 0; i < rows; i += 10) {
    frame(() => { k.lod(0); for (let j = i; j < Math.min(rows, i + 10); j++) if (j) row(j * C, Math.min(C, H - j * C), j); else row(y0, C - y0, 0); });
    yield;
  }
  frame(() => { for (const [a, b, top] of runs) k.solid((a + b) / 2, 0, b - a, T, y0, top); });
}

/** a hole a shell made: is (u, y) in it? round `u0`, `y0`, `r` × `s`, its edge ragged */
function hole(u: number, y: number, u0: number, y0: number, r: number, s: number, seed: number): boolean {
  const a = Math.atan2(y - y0, u - u0), q = 1 + 0.17 * Math.sin(a * 3 + seed) + 0.11 * Math.sin(a * 7 + seed * 2.3);
  return Math.hypot((u - u0) / r, (y - y0) / s) < q;
}
const within = (u: number, y: number, a: number, b: number, c: number, d: number): boolean => u > a && u < b && y > c && y < d;

/** iron bars across an opening, w × h, from its bottom left */
function bars(k: Kit, x: number, y: number, z: number, w: number, h: number): void {
  k.lod(1);
  for (let i = 0; i <= Math.round(w / 0.16); i++) k.box(x + i * w / Math.round(w / 0.16), y, z, 0.025, h, 0.025, "#2b2d2f");
  for (let i = 0; i <= 3; i++) k.box(x + w / 2, y + i * h / 3 - 0.012, z, w, 0.025, 0.025, "#2b2d2f");
}

/** a run of the steel railing round the place: square posts, a crossed panel between each two */
function steelFence(k: Kit, L: number, h = 1.75, gate = false): void {
  const n = Math.max(1, Math.round(L / 2.1));
  k.lod(0);
  for (let i = 0; i <= n; i++) k.box(-L / 2 + L * i / n, -0.2, 0, 0.12, h + 0.25, 0.12, STEEL);
  k.box(0, h - 0.12, 0, L, 0.07, 0.07, STEEL); k.box(0, 0.12, 0, L, 0.07, 0.07, STEEL);
  k.lod(1);
  for (let i = 0; i < n; i++) {
    const a = -L / 2 + L * i / n + 0.08, b = -L / 2 + L * (i + 1) / n - 0.08, m = (a + b) / 2;
    k.beam(a, 0.2, 0, b, h - 0.15, 0, 0.035, STEEL); k.beam(a, h - 0.15, 0, b, 0.2, 0, 0.035, STEEL);
    k.cyl(m, h / 2 + 0.02 - 0.02, -0.03, 0.16, 0.06, STEEL, { axis: "z", seg: 8 });
    for (const t of [0.25, 0.5, 0.75]) k.box(a + (b - a) * t, 0.15, 0, 0.03, h - 0.25, 0.03, STEEL);
  }
  if (!gate) k.solid(0, 0, L, 0.16, -0.2, h);
}

/** a heap of what fell: blocks and slabs, not to be climbed */
function rubble(k: Kit, r: number, h: number, seed: number): void {
  const q = rng(seed);
  k.lod(0);
  clump(k, 0, 0, 0, r, h, "#a89c88", "#b5a992");
  k.lod(1);
  for (let i = 0; i < 9; i++) { const a = q() * TAU, d = r * (0.3 + q() * 0.8), s = 0.18 + q() * 0.4; k.place(Math.cos(a) * d, Math.max(0, h * (0.85 - d / r)) - 0.06, Math.sin(a) * d, q() * 6, () => k.box(0, 0, 0, s * 1.7, s * 0.8, s, i % 3 ? BRICK[i % 4]! : CONCRETE)); }
  k.beam(-r * 0.4, 0.1, 0.1, r * 0.6, h + 0.5, 0.4, 0.03, RUST); k.beam(r * 0.1, 0.1, -0.2, -r * 0.3, h + 0.7, -0.5, 0.025, RUST);
  k.solid(0, 0, r * 1.3, r * 1.3, 0, h * 0.7);
}

export function* qurain(k: Kit, c: SiteCtx): Gen {
  const life = c.life, land = new Land(c, { edge: c.site.poly!, cell: 6 });
  yield* land.make();
  yield* land.draw(k, (x, z) => (Math.floor(x / 6) + Math.floor(z / 6)) % 2 ? "#c9bca4" : "#c4b69d");
  const at = (x: number, z: number) => land.at(x, z), P = new Planting(k, land, 1991), { x: CX, z: CZ, yaw: CA } = QURAIN_AT, own = (x: number, z: number): P2 => [CX + x * Math.cos(CA) + z * Math.sin(CA), CZ - x * Math.sin(CA) + z * Math.cos(CA)];
  const put = (x: number, z: number, yaw: number, fn: () => void, up = 0.04): void => k.place(x, at(x, z) + up, z, yaw, fn);
  const Y = Math.max(at(...own(-11, 11)), at(...own(-11, -11)), at(...own(5, 7)), at(...own(5, -7))) + 0.05;

  // ---- the green, the paving round it ---------------------------------------------------------
  const green: P2[] = [[-27.4, 17], [-27.4, 20], [-26.2, 26.4], [-22.9, 30.2], [-20.6, 32], [-13.4, 28.4], [-17.8, 18.4], [-19.6, 16.6]];
  drape(k, land, green, "#4f8a3c", 0.05);
  yield* slabs(k, land, { ring: [[-27.6, 6], [-27.8, 16], [-19.6, 15.8], [-17.6, 17.6], [-13, 28], [-10, 26.6], [-20.6, 7]], yaw: CA }, ["#c79a86", "#bd8f7c", "#cfa592"], 0.045, 0.9, 0.9, 0.7);
  P.shape(green, 0.3);
  yield;

  // ---- the house ----------------------------------------------------------------------------------------------
  k.place(CX, Y, CZ, CA, () => {
    k.lod(0);
    // (its own floor and yard: from the gate to the back wall)
    k.box(-1.2, -0.7, -0.6, 19.4, 0.72, 23, "#b9ab92"); k.solid(-1.2, -0.6, 19.4, 23, -0.7, 0.02);
  });
  yield;
  const H1 = 3.3, H2 = 6.6, H3 = 10.2, X = 5.15, Z = 7.05;
  const frame = (fn: () => void) => { k.patch(CX, CZ); k.place(CX, Y, CZ, CA, fn); };
  // its west front, the one the guns faced: u from its north end to its south
  yield* brickwork(k, q => frame(() => k.place(-X, 0, -Z, -Math.PI / 2, q)), 14.1, 11.2, 0.32, (u, y) => {
    const top = u < 0.9 ? 8.9 - u * 1.2 : u < 1.9 ? 7.7 - (u - 0.9) * 0.6 : u < 3.7 ? 6.75 : u < 4.1 ? 6.9 + (u - 3.7) * 9 : u < 6.5 ? 11.1 - Math.max(0, u - 5.9) * 1.6 : u < 9 ? 6.9 + 0.35 * Math.sin(u * 5) : u < 9.6 ? 8.2 + (u - 9) * 3 : 10.2;
    if (y > top) return false;
    if (within(u, y, 0.8, 3.5, 3.9, 6.25) || within(u, y, 2.5, 3.9, 0, 2.5)) return false;                      // the first floor's open room; the door
    if (within(u, y, 4.4, 5.5, 7.3, 9.7) || hole(u, y, 4.7, 7.4, 0.8, 0.7, 2)) return false;                      // the stair's tall window, its foot blown out
    if (hole(u, y, 8.1, 5.6, 1.9, 1.15, 5) || hole(u, y, 10.6, 5.4, 0.62, 0.55, 1) || hole(u, y, 6.5, 4.4, 0.7, 0.55, 9)) return false;
    if (within(u, y, 5.9, 7.3, 0.9, 2.2) || hole(u, y, 9.8, 1.9, 1.1, 0.9, 7)) return false;
    return !(hole(u, y, 12.4, 8.1, 0.34, 0.3, 3) || hole(u, y, 11.6, 6.9, 0.2, 0.2, 4) || hole(u, y, 4.9, 4.4, 0.28, 0.32, 6) || hole(u, y, 13, 4.1, 0.24, 0.2, 8));
  }, { seed: 1 });
  yield* brickwork(k, q => frame(() => k.place(X, 0, -Z, Math.PI, q)), 2 * X, 9, 0.32, (u, y) => {
    if (y > (u < 6 ? 9 : 9 - (u - 6) * 0.45 - 0.3 * Math.sin(u * 6))) return false;
    if (within(u, y, 1.4, 2.8, 1, 2.4) || within(u, y, 6, 7.4, 1, 2.4) || within(u, y, 1.4, 2.8, 4.3, 5.8)) return false;
    return !(hole(u, y, 7.1, 5.2, 1.3, 0.95, 4) || hole(u, y, 4.6, 7.6, 0.5, 0.42, 2));
  }, { seed: 2 });
  yield* brickwork(k, q => frame(() => k.place(-X, 0, Z, 0, q)), 2 * X, 10.2, 0.32, (u, y) => {
    if (y > (u < 3.4 ? 10.2 : u < 5 ? 10.2 - (u - 3.4) * 1.9 - 0.3 * Math.sin(u * 9) : 7.1 + 0.2 * Math.sin(u * 4))) return false;
    if (within(u, y, 1.6, 3, 1, 2.4) || within(u, y, 7, 8.6, 0, 2.4) || within(u, y, 1.6, 3, 4.3, 5.8) || within(u, y, 7, 8.4, 4.3, 5.8)) return false;
    return !(hole(u, y, 5.1, 5.1, 1.0, 1.1, 8) || hole(u, y, 4.4, 2, 0.45, 0.4, 1) || hole(u, y, 2.2, 8.3, 0.7, 0.6, 5));
  }, { seed: 3 });
  yield* brickwork(k, q => frame(() => k.place(X, 0, Z, Math.PI / 2, q)), 14.1, 9.6, 0.32, (u, y) => {
    if (y > (u < 5 ? 7.2 : u < 9.6 ? 9.6 : 9)) return false;
    for (const a of [1.4, 5.2, 9.2, 11.8]) for (const b of [1, 4.3]) if (within(u, y, a, a + 1.3, b, b + 1.4)) return false;
    return !hole(u, y, 7.6, 7.9, 0.6, 0.5, 3);
  }, { seed: 0 });
  // the wall across the middle, seen through the holes, and the stair's tower
  yield* brickwork(k, q => frame(() => k.place(-X + 0.2, 0, -1.4, 0, q)), 2 * X - 0.4, 6.6, 0.24, (u, y) => !(within(u, y, 4, 5.2, 0, 2.3) || within(u, y, 6, 7.2, 3.4, 5.6) || hole(u, y, 2.2, 5.2, 1.1, 0.8, 2)), { seed: 5, back: "#c8bda9", course: 0.6 });
  yield* brickwork(k, q => frame(() => k.place(-X + 0.2, 0, -3.3, 0, q)), 2.6, 10.9, 0.24, (u, y) => !(within(u, y, 0.6, 1.7, 0, 2.3) || within(u, y, 0.6, 1.7, 7, 9.2)) && !(u > 2.1 && y > 9.4), { seed: 6, back: "#c8bda9", course: 0.6 });
  frame(() => {
    // the floors: the first whole but for its south-west bite, the second broken back to its beams, the last a shelf on props
    const slab = (r: readonly P2[], y: number, t = 0.28): void => { const n = r.length; for (let i = 1; i + 1 < n; i++) { const a = r[0]!, b = r[i]!, d = r[i + 1]!; k.tri([a[0], y, a[1]], [b[0], y, b[1]], [d[0], y, d[1]], CONCRETE); k.tri([a[0], y - t, a[1]], [d[0], y - t, d[1]], [b[0], y - t, b[1]], "#8f887c"); } for (let i = 0; i < n; i++) { const a = r[i]!, b = r[(i + 1) % n]!; k.quad([a[0], y - t, a[1]], [b[0], y - t, b[1]], [b[0], y, b[1]], [a[0], y, a[1]], "#9d968a", { both: true }); } };
    k.lod(0);
    slab([[-4.9, -6.9], [-4.9, -0.5], [-3.9, 0.4], [-3.2, 2.6], [-3.9, 4.2], [-4.9, 4.8], [-4.9, 6.9], [4.9, 6.9], [4.9, -6.9]], H1);
    slab([[-5.6, -6.9], [-5.6, -3.4], [-4.9, -1.2], [-3.1, -0.7], [-1.9, 1.3], [-2.2, 3.4], [-4.7, 4.6], [-4.9, 6.9], [4.9, 6.9], [4.9, -6.9]], H2 + 0.015);
    slab([[-5.5, -0.9], [-5.6, 2.1], [-2.6, 2.6], [-1.2, 1.4], [-0.6, -1], [-3, -1.2]], H3 + 0.7, 0.34);
    k.solid(0, 0, 9.8, 13.8, H1 - 0.28, H1); k.solid(1.6, 0, 6.6, 13.8, H2 - 0.28, H2);
    // slabs that came down and stayed
    k.quad([-5.9, H2 - 0.1, 0.2], [-5.7, H2 - 1.5, 3.3], [-3.6, H2 - 0.4, 3.5], [-3.7, H2 + 0.1, 0.3], "#9d968a", { both: true });
    k.quad([-6.0, H1 + 0.1, 0.4], [-6.3, H1 - 1.0, 2.6], [-4.2, H1 - 0.1, 3], [-4.1, H1, 0.4], "#a59e92", { both: true });
    k.box(-5.6, H2 - 0.58, -5.0, 1.0, 0.55, 3.6, CONCRETE); k.box(-5.5, H1 - 0.05, -5.0, 0.9, 0.4, 3.6, CONCRETE);
    // columns, and the steel props put in since to keep it standing
    for (const [x, z, a, b] of [[-4.7, -0.6, 0, H3 + 0.4], [-4.7, 1.9, H2 - 0.2, H3 + 0.4], [-1.1, 0.4, H2, H3 + 0.4], [4.6, -0.6, 0, H2 - 0.03], [0, 4, 0, H2 - 0.03]] as const) { k.box(x, a, z, 0.34, b - a, 0.34, CONCRETE); if (!a) k.solid(x, z, 0.36, 0.36, 0, b); }
    k.lod(1);
    for (const [x, z, a, b] of [[-5.1, 0.6, H2, H3 + 0.4], [-3.4, 1.6, H2, H3 + 0.4], [-4.4, 3.2, 0, H1 - 0.4], [-3, 1.2, 0, H1 - 0.3], [-3.4, 1, H1, H2 - 0.3]] as const) { k.cyl(x, a, z, 0.05, b - a, "#6f8296", { seg: 5, caps: false }); k.box(x, b - 0.06, z, 0.3, 0.06, 0.3, "#6f8296"); }
    // its roof's blue rail; reinforcement hanging out of the broken floors
    for (const h of [0.45, 0.95]) k.beam(-5.4, H2 + h, -6.8, -5.4, H2 + h, -3.7, 0.05, "#3e5a78"); for (let i = 0; i < 5; i++) k.box(-5.4, H2, -6.8 + i * 0.77, 0.05, 1, 0.05, "#3e5a78");
    const q = rng(24);
    for (let i = 0; i < 16; i++) { const y = i % 3 ? H2 - 0.14 : H3 + 0.5, x = i % 3 ? -3.6 + q() * 1.2 : -5.6, z = i % 3 ? -0.4 + q() * 4 : q() * 2; k.beam(x, y, z, x - 0.4 - q() * 0.6, y - 0.3 - q() * 0.7, z + (q() - 0.5) * 0.6, 0.022, RUST); }
    // a roller blind still hanging, the scorch over the windows
    k.quad([-5.36, 1.9, -1.1], [-5.36, 2.0, 0.2], [-5.36, 2.6, 0.2], [-5.36, 2.6, -1.1], "#8f8a80", { both: true });
  });
  yield;
  // what fell, inside and at the foot of the front
  frame(() => { for (const [x, z, r, h, s] of [[-3.2, 4.6, 1.5, 0.8, 3], [-6.6, 2.4, 1.3, 0.6, 5], [2.6, 5, 1.3, 0.7, 8], [-2.6, -5.4, 1, 0.5, 9], [-7.4, -3.2, 0.8, 0.35, 11]] as const) k.place(x, 0.02, z, s, () => rubble(k, r, h, s)); });
  yield;

  // ---- the low range by the gate, a shell through it --------------------------------------------------------------
  yield* brickwork(k, q => frame(() => k.place(-11, 0, -11.6, -Math.PI / 2, q)), 6.4, 3.5, 0.32, (u, y) => {
    if (y > (u < 1.5 ? 2.75 + 0.2 * Math.sin(u * 8) : u < 2.4 ? 2.75 + (u - 1.5) * 0.7 : 3.5)) return false;
    return !(hole(u, y, 3, 1.75, 1.25, 1.0, 5) || within(u, y, 5.2, 5.6, 2.1, 2.6) || (y > 2.7 && hole(u, y, 3.4, 3.2, 0.9, 0.7, 2)));
  }, { seed: 2 });
  yield* brickwork(k, q => frame(() => k.place(-6, 0, -11.6, Math.PI, q)), 5, 3.5, 0.32, (u, y) => !(within(u, y, 1.2, 2.2, 1.2, 2.3) || hole(u, y, 3.6, 2.5, 0.5, 0.45, 3)), { seed: 3 });
  yield* brickwork(k, q => frame(() => k.place(-11, 0, -5.2, 0, q)), 5, 3.5, 0.32, (u, y) => !(within(u, y, 0.8, 1.6, 1.3, 2.2) || within(u, y, 3, 3.5, 2.3, 2.7)), { seed: 0 });
  frame(() => {
    k.place(-11, 0, -11.6, -Math.PI / 2, () => {
      bars(k, 2.3, 1.1, -0.3, 1.4, 1.35);
      k.lod(0); k.box(3, 1, -0.45, 2.2, 1.7, 0.1, "#2a2724"); k.box(3, 0.4, -0.5, 2.6, 0.7, 0.2, BLOCK);
      for (const [x, y, w] of [[1.7, 2.9, 1.7], [0.7, 2.65, 1.1]] as const) k.box(x, y, 0.1, w, 0.34, 0.9, CONCRETE);
      k.lod(1); const q = rng(6); for (let i = 0; i < 7; i++) k.beam(0.6 + i * 0.35, 2.95, 0.3, 0.4 + i * 0.35 + q() * 0.3, 2.5 + q() * 0.8, 0.8 + q() * 0.4, 0.022, RUST);
    });
    k.lod(0); k.box(-8.2, 3.2, -8.4, 5, 0.26, 6.1, "#c2b8a4"); k.solid(-8.5, -8.4, 4.6, 6, 0, 3.4);
  });
  yield;
  // the garden wall: high yellow brick from its broken end by the gate down to the street, and round
  yield* brickwork(k, q => frame(() => k.place(-11, 0, 0.6, -Math.PI / 2, q)), 10.4, 4.1, 0.34, (u, y) => { const e = 0.5 + 0.45 * Math.sin(y * 3.1) + 0.3 * Math.sin(y * 7) + (y > 2.6 ? (y - 2.6) * 0.35 : 0); return u > e && !hole(u, y, 5.6, 3.2, 0.22, 0.2, 2) && !hole(u, y, 7.6, 1.8, 0.16, 0.16, 4); }, { seed: 1 });
  yield* brickwork(k, q => frame(() => k.place(-11, 0, 11, 0, q)), 15.4, 4.1, 0.34, (u, y) => !within(u, y, 11.2, 13.4, 0, 2.6), { seed: 2 });
  yield* brickwork(k, q => frame(() => k.place(8.1, 0, 11, Math.PI / 2, q)), 22.4, 2.5, 0.3, () => true, { seed: 3, course: 0.36 });
  yield* brickwork(k, q => frame(() => k.place(8.1, 0, -11.6, Math.PI, q)), 14.1, 2.5, 0.3, (u, y) => y < (u > 5 && u < 7.6 ? 1.7 + 0.3 * Math.sin(u * 7) : 2.5), { seed: 1, course: 0.36 });
  frame(() => {
    k.lod(0); k.box(-10.95, 4.1, 6.3, 0.5, 0.14, 9.4, "#b9ab92"); k.box(-3.3, 4.1, 11, 15.4, 0.14, 0.5, "#b9ab92");
    // the name of the place in iron letters' stead: the plate by the visitors' door in the south wall, the door open
    k.sign(-2, 2.1, 11.24, 4, 0.9, { ar: "متحف شهداء القرين", en: "AL-QURAIN MARTYRS MUSEUM", style: "plate", bg: "#c79f60", fg: "#3a2a18" }, { night: 0.4 });
    k.box(1.3, 0, 12, 0.08, 2.4, 2, "#4a4d50"); k.lampLight(life.lamps, 1.3, 2.9, 11.6);
    hang(k, life, "enter", 1.3, 11.8, Math.PI, 4, 1, 0.05);
    // the gate between the two, of grey steel, one leaf open
    k.place(-11, 0, -3.9, -Math.PI / 2, () => steelFence(k, 2.4)); k.place(-10.2, 0, 0.5, 0, () => steelFence(k, 1.8, 1.75, true));
  });
  yield;

  // ---- the memorial on the green -----------------------------------------------------------------------------------
  const MZ = 24.2, MX = -20.4;
  k.patch(MX, MZ);
  P.shape(rect(MX, MZ, 5, 10), 1);
  k.place(MX, at(MX, MZ) + 0.03, MZ, -Math.PI / 2 + 0.16, () => {
    // (front to the west, where you come to it from)
    const S = "#cf9a5f", S2 = "#c78f54", W = 7.6;
    k.lod(0);
    k.box(-1.6, -0.3, 0.2, W + 2.6, 0.52, 3.6, S2, ROUGH); k.box(0.4, 0.22, 0.1, W, 0.42, 2.4, S, ROUGH);
    k.solid(-1.6, 0.2, W + 2.6, 3.6, -0.3, 0.22); k.solid(0.4, 0.1, W, 2.4, 0, 0.64);
    k.lod(1); for (const [y, z, w, x] of [[0.05, 2.02, W + 2.4, -1.6], [0.42, 1.32, W - 0.2, 0.4]] as const) for (let i = 0; i < 4; i++) k.quad([x - w / 2 + i * w / 4, y - 0.03, z], [x - w / 2 + (i + 0.8) * w / 4, y + 0.05, z], [x - w / 2 + (i + 0.8) * w / 4, y + 0.09, z], [x - w / 2 + i * w / 4, y, z], "#a9703c");
    // the slab: its left end cut on the slant, its top not quite level, leaning back a hair
    k.lod(0);
    const o: P2[] = [[-2.9, 0.64], [3.3, 0.64], [3.3, 3.42], [0.2, 3.32], [-1.9, 3.1], [-2.6, 2.62]], zf = (y: number) => 0.28 - (y - 0.64) * 0.05, zb = -0.22;
    for (let i = 1; i + 1 < o.length; i++) { const [a, b, d] = [o[0]!, o[i]!, o[i + 1]!]; k.tri([a[0], a[1], zf(a[1])], [b[0], b[1], zf(b[1])], [d[0], d[1], zf(d[1])], "#dcb684", ROUGH); k.tri([b[0], b[1], zb], [a[0], a[1], zb], [d[0], d[1], zb], "#cfa873"); }
    for (let i = 0; i < o.length; i++) { const a = o[i]!, b = o[(i + 1) % o.length]!; k.quad([a[0], a[1], zb], [b[0], b[1], zb], [b[0], b[1], zf(b[1])], [a[0], a[1], zf(a[1])], "#c69c66", { both: true }); }
    k.solid(0.2, 0, 6.2, 0.6, 0.6, 3.3);
    // the verse, cut into it (Al Imran, 169)
    k.lod(1);
    for (const [i, t] of ["ولا تحسبن الذين", "قتلوا في سبيل الله", "أمواتا بل أحياء", "عند ربهم يرزقون"].entries()) { const y = 2.62 - i * 0.5; k.sign(-0.75, y, zf(y) + 0.045, 2.5, 0.44, { ar: t, style: "shop", bg: "#dcb684", fg: "#7a5a38" }, { night: 0.04, thick: 0.02 }); }
    // the fingerprint, white on a grey panel, a red line through it
    k.lod(0);
    const p = (x: number, y: number): V3 => [x, y, zf(y) + 0.05];
    k.quad(p(1.15, 0.86), p(2.95, 0.86), p(2.95, 3.2), p(1.15, 3.2), "#7d8083");
    k.lod(1);
    for (let r = 0; r < 7; r++) for (let i = 0; i < 12; i++) {
      if ((i * 5 + r * 3) % 13 === 0) continue;
      const a = i / 12 * TAU + r * 0.3, b = (i + 0.9) / 12 * TAU + r * 0.3, R = 0.12 + r * 0.115, e = (t: number, q: number): V3 => { const v = p(2.05 + Math.cos(t) * q * 0.78, 2.0 + Math.sin(t) * q * 1.12); return [v[0], v[1], v[2] + 0.02]; };
      k.quad(e(a, R), e(a, R + 0.06), e(b, R + 0.06), e(b, R), "#f4f2ec", { both: true, night: 0.25 });
    }
    for (let i = 0; i < 4; i++) { const v = (x: number, y: number): V3 => { const q = p(x, y); return [q[0], q[1], q[2] + 0.035]; }; const u = (j: number) => 1.72 + 0.62 * Math.sin(j * 0.36), w = (j: number) => 1.42 + j * 0.24, t = (j: number) => 0.05 * Math.sin((j + 0.4) / 4.8 * Math.PI); k.quad(v(u(i) - t(i), w(i)), v(u(i) + t(i), w(i)), v(u(i + 1) + t(i + 1), w(i + 1)), v(u(i + 1) - t(i + 1), w(i + 1)), "#a3262a", { both: true, night: 0.2 }); }
    // its lights along the foot
    for (let i = 0; i < 5; i++) { k.box(-2.4 + i * 1.3, 0.64, 0.95, 0.2, 0.16, 0.16, "#2f3234"); k.box(-2.4 + i * 1.3, 0.78, 0.9, 0.14, 0.05, 0.08, "#fff0cf", { night: 1 }); if (i % 2 === 0) k.lampLight(life.lamps, -2.4 + i * 1.3, 0.9, 1.1); }
    hang(k, life, "browse", 0.6, 4.6, Math.PI, 4, 1.6);
  });
  // the flag beside it, and two more by the south wall
  put(-18.4, 18.6, 0, () => flagPole(k, 11, 3));
  for (const [x, z] of [[-9.6, 11.9], [-5.4, 11.9]] as const) { const [u, v] = own(x, z); put(u, v, 0, () => flagPole(k, 8, 1.9)); }
  yield;
  // the council's board on its two posts at the corner of the street: one blue board edged in white, the council's
  // name along the top, the museum's in Arabic and then in English under it, each a line of its own
  put(-26.9, 8.9, -1.35, () => {
    k.lod(0);
    for (const s of [-1, 1]) { k.cyl(s * 1.45, -0.2, -0.02, 0.055, 3.7, "#a9adaf", { seg: 6 }); k.solid(s * 1.45, 0, 0.14, 0.14, 0, 3.5); }
    const BLUE = "#1c4f9c", line = (y: number, h: number, t: { ar?: string; en?: string }): void => k.sign(0, y, 0.135, 3.3, h, { ...t, style: "shop", bg: BLUE, fg: "#ffffff" }, { night: 0.25, thick: 0.02 });
    k.box(0, 1.92, 0.05, 3.6, 1.62, 0.05, "#eef1f3"); k.box(0, 1.97, 0.07, 3.5, 1.52, 0.05, BLUE);
    line(3.06, 0.34, { ar: "المجلس الوطني للثقافة والفنون والآداب" }); line(2.46, 0.54, { ar: "متحف شهداء القرين" }); line(2.06, 0.36, { en: "AL-QURAIN MARTYRS MUSEUM" });
  });
  for (const [x, z] of [[-28, 7.6], [-28.1, 10.6], [-28.1, 13.4]] as const) put(x, z, 0, () => { k.lod(1); k.cyl(0, -0.1, 0, 0.08, 0.35, "#2f2f2e", { seg: 6 }); k.cyl(0, 0.25, 0, 0.08, 0.25, "#e0b52c", { seg: 6 }); k.cyl(0, 0.5, 0, 0.08, 0.3, "#c8482f", { seg: 6 }); k.solid(0, 0, 0.2, 0.2, 0, 0.8); });
  // a board by the gate with the day's story, a seat facing it
  { const [x, z] = own(-13.2, -6.6); put(x, z, CA - Math.PI / 2, () => { k.lod(0); for (const s of [-1, 1]) k.box(s * 0.95, -0.1, 0, 0.08, 1.9, 0.08, "#4a4d50"); k.sign(0, 0.85, 0.06, 1.8, 0.95, { ar: "٢٤ فبراير ١٩٩١", en: "24 FEBRUARY 1991", style: "plate", bg: "#efe8da", fg: "#3a2a18" }, { night: 0.3 }); k.solid(0, 0, 2, 0.14, 0, 1.8); hang(k, life, "browse", 0, 1.5, Math.PI, 3, 1.2); }); P.disc(x, z, 2); }
  { const [x, z] = own(-17.4, -6.2); put(x, z, CA + Math.PI / 2, () => bench(k, life, "#6d5a48"), 0.06); P.disc(x, z, 1.4); }
  put(-22.6, 8.2, 2.2, () => { k.lod(0); k.cyl(0, -0.2, 0, 0.09, 5.2, "#9aa0a3", { seg: 6, top: 0.06, caps: false }); k.cyl(0, 4.9, 0, 0.14, 0.4, "#f1ead8", { seg: 8, top: 0.3, night: 1 }); k.cyl(0, 5.3, 0, 0.55, 0.1, "#5f6b5f", { seg: 10, top: 0.1 }); k.lampLight(life.lamps, 0, 5, 0); k.solid(0, 0, 0.2, 0.2, 0, 5); });
  yield;
  // date palms along the north side, the bush at the annex's corner
  for (const [x, z, h] of [[-15.2, -8.4, 7.5], [-15.6, -3.4, 6.8], [-19.6, -3.6, 7.2]] as const) { const [u, v] = own(x, z); if (land.inside(u, v) > 0.8) P.one(u, v, "date", h, 0.3, 1); }
  { const [x, z] = own(-12.6, -11); const y = at(x, z); k.lod(0); k.ball(x, y + 0.85, z, 0.95, "#4f6f34", { seg: 9, from: 0, to: 0.86, grain: "leaf" }); k.lod(1); for (const [a, r, h, c] of [[0.6, 0.62, 0.7, "#5c7f3d"], [2.4, 0.7, 1.05, "#567839"], [4.2, 0.58, 1.3, "#648746"], [5.4, 0.66, 0.6, "#4a6931"]] as const) k.ball(x + Math.cos(a) * 0.5, y + h, z + Math.sin(a) * 0.5, r, c, { seg: 8, grain: "leaf" }); }
  yield* bed(k, land, [own(-12.6, -4.6), own(-12.6, -11), own(-11.4, -11), own(-11.4, -4.6)], ["#5f7838", "#7f8a45", "#b0455a"], { gap: 0.8, h: 0.4 });
}

/** a T-55 left where it was put, sand-painted: five wheels a side, the round turret, the long gun with its evacuator */
function t55(k: Kit): void {
  const S = "#c9b48c", S2 = "#bfa97f", D = "#4a443a";
  k.lod(0);
  // hull: the glacis, the deck, the stern
  const h: [number, number][] = [[-3.1, 0.55], [-3.2, 1.05], [-3.0, 1.36], [1.9, 1.36], [3.15, 0.86], [2.5, 0.42], [-2.6, 0.42]];
  for (const s of [-1, 1]) for (let i = 1; i + 1 < h.length; i++) { const [a, b, c] = [h[0]!, h[i]!, h[i + 1]!]; k.tri([s * 1.0, a[1], a[0]], [s * 1.0, b[1], b[0]], [s * 1.0, c[1], c[0]], S2, { both: true }); }
  for (let i = 0; i < h.length; i++) { const a = h[i]!, b = h[(i + 1) % h.length]!; k.quad([-1, a[1], a[0]], [1, a[1], a[0]], [1, b[1], b[0]], [-1, b[1], b[0]], i === 3 ? "#d3bf97" : S, { both: true }); }
  for (const s of [-1, 1]) {
    // the track guard, bent over at each end, its boxes and drums
    k.box(s * 1.36, 1.16, -0.1, 0.72, 0.06, 5.7, S); k.quad([s * 1.0, 1.19, 2.7], [s * 1.72, 1.19, 2.7], [s * 1.72, 0.92, 3.3], [s * 1.0, 0.92, 3.3], S, { both: true });
    k.box(s * 1.45, 1.22, -0.9, 0.46, 0.24, 1.5, S2); k.box(s * 1.45, 1.22, 0.9, 0.46, 0.2, 1.2, S2);
    // the track: round the idler, along the ground, round the sprocket, back over the wheels
    const T: [number, number][] = [[2.95, 0.75], [2.86, 0.98], [2.5, 1.02], [-2.6, 0.98], [-3.0, 0.9], [-3.1, 0.62], [-2.7, 0.2], [-2.3, 0], [2.0, 0], [2.6, 0.32]];
    for (let i = 0; i < T.length; i++) { const a = T[i]!, b = T[(i + 1) % T.length]!; k.quad([s * 1.1, a[1], a[0]], [s * 1.66, a[1], a[0]], [s * 1.66, b[1], b[0]], [s * 1.1, b[1], b[0]], i % 2 ? D : "#3f3a32", { both: true }); }
    k.lod(1);
    for (const z of [1.85, 0.75, -0.2, -1.1, -2.0]) { k.cyl(s > 0 ? 1.18 : -1.6, 0.45, z, 0.41, 0.42, "#5a5346", { axis: "x", seg: 12 }); k.cyl(s > 0 ? 1.6 : -1.63, 0.45, z, 0.3, 0.03, S, { axis: "x", seg: 10 }); k.cyl(s > 0 ? 1.62 : -1.69, 0.45, z, 0.1, 0.07, S2, { axis: "x", seg: 6 }); }
    for (const [z, y, r] of [[2.62, 0.68, 0.3], [-2.76, 0.6, 0.32]] as const) k.cyl(s > 0 ? 1.18 : -1.6, y, z, r, 0.42, S2, { axis: "x", seg: 10 });
    for (let z = -2.2; z < 2; z += 0.28) k.box(s * 1.38, -0.02, z, 0.58, 0.06, 0.12, D);
    k.box(s * 0.62, 1.08, 2.36, 0.24, 0.24, 0.16, "#d9d3bf"); k.lod(0);
  }
  k.lod(1); for (let i = 0; i < 5; i++) k.box(0, 1.37, -1.4 - i * 0.3, 1.5, 0.05, 0.16, S2); k.box(0, 0.78, 2.72, 1.6, 0.05, 0.5, S2);
  // the turret and what's on it
  k.lod(0);
  k.place(0, 1.34, 0.35, 0.0, () => {
    k.cyl(0, 0, 0, 1.12, 0.12, S2, { seg: 14 }); k.ball(0, 0.08, 0, 1.14, S, { seg: 14, from: 0, to: 0.5, squash: 0.7 });
    k.lod(1);
    k.cyl(-0.42, 0.68, -0.25, 0.32, 0.17, S2, { seg: 10 }); k.cyl(0.45, 0.62, -0.25, 0.3, 0.18, S2, { seg: 10 }); k.cyl(0.62, 0.62, 0.75, 0.17, 0.2, "#8f8468", { axis: "z", seg: 8 }); k.cyl(-0.3, 1.02, 0.1, 0.13, 0.18, "#8f8468", { axis: "z", seg: 8 });
    k.beam(-0.42, 0.95, -0.1, -0.42, 1.12, 0.9, 0.05, D); for (const s of [-1, 1]) k.beam(s * 0.95, 0.4, 0.4, s * 1.02, 0.36, -0.5, 0.05, S2);
    k.lod(0);
    const y = 0.42, z0 = 0.95, up = 0.13, g = (t: number): V3 => [0, y + t * up, z0 + t];
    k.box(0, 0.22, 0.98, 0.66, 0.46, 0.35, S2);
    for (const [a, b, r] of [[0, 3.9, 0.115], [3.9, 4.75, 0.16], [4.75, 5.35, 0.115]] as const) { const p = g(a), q = g(b), N = 8; for (let i = 0; i < N; i++) { const A = i / N * TAU, B = (i + 1) / N * TAU; k.quad([Math.cos(B) * r, p[1] + Math.sin(B) * r, p[2]], [Math.cos(A) * r, p[1] + Math.sin(A) * r, p[2]], [Math.cos(A) * r, q[1] + Math.sin(A) * r, q[2]], [Math.cos(B) * r, q[1] + Math.sin(B) * r, q[2]], r > 0.12 ? S2 : S); } }
    { const p = g(5.35); k.cyl(0, p[1], p[2], 0.06, 0.02, "#1d1b18", { axis: "z", seg: 8 }); k.cyl(0, p[1], p[2] - 0.005, 0.115, 0.012, S2, { axis: "z", seg: 8 }); }
  });
  k.solid(0, 0, 3.4, 6.4, 0, 1.4); k.solid(0, 0.35, 2.2, 2.2, 1.3, 2.3); k.solid(0, 4, 0.3, 5, 1.6, 2.6);
}

/** the court across the street where the tank stands */
export function* qurainTank(k: Kit, c: SiteCtx): Gen {
  const life = c.life, r = c.site.poly!, land = new Land(c, { edge: r, cell: 5 });
  yield* land.make();
  yield* land.draw(k, () => "#bd8f86");
  const [a, b, d, e] = r as [P2, P2, P2, P2], cx = (a[0] + b[0] + d[0] + e[0]) / 4, cz = (a[1] + b[1] + d[1] + e[1]) / 4, yaw = Math.atan2(-(e[1] - a[1]), e[0] - a[0]);
  yield* slabs(k, land, { ring: r, yaw }, ["#c79a90", "#b38379", "#c4a196", "#a97d74"], 0.02, 0.7, 0.7, 0.75);
  // the railing round it, a gap to go in by on the street's side; the corrugated fence behind
  for (const [i, [p, q]] of ([[a, b], [d, e], [e, a]] as const).entries()) {
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]), w = Math.atan2(-(q[1] - p[1]), q[0] - p[0]), at2 = (t: number): P2 => [p[0] + (q[0] - p[0]) * t / L, p[1] + (q[1] - p[1]) * t / L], inn = 0.35;
    const run = (t0: number, t1: number): void => { const m = at2((t0 + t1) / 2), x = m[0] - Math.sin(w) * inn, z = m[1] - Math.cos(w) * inn; k.place(x, land.at(x, z) + 0.03, z, w, () => steelFence(k, t1 - t0)); };
    if (i === 2) { run(0.4, L / 2 - 1.6); run(L / 2 + 1.6, L - 0.4); } else run(0.4, L - 0.4);
    yield;
  }
  { const L = Math.hypot(d[0] - b[0], d[1] - b[1]), w = Math.atan2(-(d[1] - b[1]), d[0] - b[0]), x = (b[0] + d[0]) / 2 - Math.sin(w) * 0.4, z = (b[1] + d[1]) / 2 - Math.cos(w) * 0.4; k.place(x, land.at(x, z), z, w, () => { k.lod(0); k.box(0, -0.2, 0, L - 0.6, 2.7, 0.1, "#b9b2a4"); k.lod(1); for (let i = 0; i < Math.floor(L / 0.45); i++) for (const s of [-1, 1]) k.box(-L / 2 + 0.5 + i * 0.45, -0.1, s * 0.07, 0.2, 2.55, 0.06, "#a9a294"); k.solid(0, 0, L - 0.6, 0.2, 0, 2.5); }); }
  // the tank, its gun towards the street and the house, its plate at its feet
  k.place(cx + 0.6, land.at(cx, cz) + 0.04, cz + 0.8, yaw + Math.PI + 0.32, () => t55(k), 1.0);
  k.place((a[0] + e[0]) / 2 * 0.62 + cx * 0.38 - 2, land.at(cx, cz) + 0.03, (a[1] + e[1]) / 2 * 0.62 + cz * 0.38 + 0.4, yaw + Math.PI, () => { k.lod(1); k.box(0, 0, 0, 0.08, 0.5, 0.08, "#4a4d50"); k.box(0, 0.42, 0, 1.12, 0.62, 0.05, "#4a4d50"); k.sign(0, 0.46, 0.06, 1.04, 0.54, { ar: "دبابة تي-٥٥", en: "T-55 TANK", style: "plate", bg: "#efe8da", fg: "#3a2a18" }, { night: 0.3 }); k.solid(0, 0, 0.6, 0.3, 0, 0.8); });
  hang(k, life, "browse", (a[0] + e[0]) / 2 * 0.7 + cx * 0.3, (a[1] + e[1]) / 2 * 0.7 + cz * 0.3, yaw, 3, 1.4, land.at(cx, cz));
  k.place(b[0] + 1.6 * Math.cos(yaw) + 1.2 * Math.sin(-yaw), land.at(...b), b[1] - 1.8, yaw, () => { k.lod(0); k.cyl(0, -0.2, 0, 0.09, 5.4, "#9aa0a3", { seg: 6, top: 0.06, caps: false }); k.box(0, 5.1, 0.4, 0.2, 0.12, 0.8, "#c5c8c9"); k.box(0, 5.06, 0.5, 0.16, 0.05, 0.5, "#fff0cf", { night: 1 }); k.lampLight(life.lamps, 0, 5, 0.5); k.solid(0, 0, 0.2, 0.2, 0, 5); });
  const P = new Planting(k, land, 55), t: P2 = [d[0] - 1.4 * Math.cos(yaw) - 1.3 * Math.sin(yaw), d[1] + 1.4 * Math.sin(yaw) - 1.3 * Math.cos(yaw)];
  P.one(t[0], t[1], "garden", 4.6, 0.3);
}

/** a leafy garden shrub about `r` across the middle, dotted with crimson flowers (hibiscus, bougainvillea) */
function inFlower(k: Kit, x: number, y: number, z: number, r: number, seed: number): void {
  const R = rng(seed);
  k.lod(1);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + R(), o = i ? r * 0.55 : 0, h = r * (i ? 0.55 + R() * 0.35 : 0.95), q = r * (i ? 0.62 : 0.8), bx = x + Math.sin(a) * o, bz = z + Math.cos(a) * o;
    k.ball(bx, y + h, bz, q, ["#4f6f37", "#5b7a3a", "#567839", "#6b8245"][i]!, { seg: 9, grain: "leaf" });
    k.lod(0);
    for (let n = 0; n < 11; n++) {
      const b = R() * TAU, e = Math.asin(R() * 0.95), c = Math.cos(e) * q;
      k.ball(bx + Math.sin(b) * c, y + h + Math.sin(e) * q, bz + Math.cos(b) * c, 0.045 + R() * 0.03, ["#b0324c", "#c2447a", "#a82a40"][n % 3]!, { seg: 5 });
    }
    k.lod(1);
  }
}

// ---- the Tareq Rajab Museum ----------------------------------------------------------------------------------

/** a round (or pointed) arch's edge, from its right foot over to its left, `r` half its width */
function archPts(r: number, y: number, n: number, pointed = 0): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * i / n, x = Math.cos(a) * r;
    // (pointed: two arcs of a wider circle, meeting on the middle line)
    if (pointed) { const R = r * (1 + pointed), cx = x >= 0 ? r - R : R - r; out.push([x, y + Math.sqrt(Math.max(0, R * R - (x - cx) ** 2))]); } else out.push([x, y + Math.sin(a) * r]);
  }
  return out;
}

/** a wall's face with an arched opening in it, x0 … x1 by y0 … y1 at z, and the reveal back to z - deep */
function archWall(k: Kit, x0: number, x1: number, y0: number, y1: number, z: number, cx: number, r: number, spring: number, deep: number, col: string, inner: string, pointed = 0, n = 12): void {
  const e = archPts(r, spring, n, pointed);
  k.quad([x0, y0, z], [cx - r, y0, z], [cx - r, y1, z], [x0, y1, z], col, CUT); k.quad([cx + r, y0, z], [x1, y0, z], [x1, y1, z], [cx + r, y1, z], col, CUT);
  for (let i = 0; i < n; i++) { const p = e[i]!, q = e[i + 1]!; k.quad([cx + q[0], q[1], z], [cx + p[0], p[1], z], [cx + p[0], y1, z], [cx + q[0], y1, z], col, CUT); k.quad([cx + p[0], p[1], z - deep], [cx + p[0], p[1], z], [cx + q[0], q[1], z], [cx + q[0], q[1], z - deep], inner, { both: true }); }
  for (const s of [-1, 1]) k.quad([cx + s * r, y0, z - deep], [cx + s * r, y0, z], [cx + s * r, spring, z], [cx + s * r, spring, z - deep], inner, { both: true });
}

/** what fills an arch: a panel to its shape */
function archPanel(k: Kit, cx: number, y0: number, z: number, r: number, spring: number, col: string, o: Parameters<Kit["quad"]>[5], pointed = 0, n = 12): void {
  const e = archPts(r, spring, n, pointed);
  k.quad([cx - r, y0, z], [cx + r, y0, z], [cx + r, spring, z], [cx - r, spring, z], col, o);
  for (let i = 0; i < n; i++) k.tri([cx, spring, z], [cx + e[i]![0], e[i]![1], z], [cx + e[i + 1]![0], e[i + 1]![1], z], col, o);
}

/** a pierced screen: diamonds of stone or bronze over w × h */
function lattice(k: Kit, x: number, y: number, z: number, w: number, h: number, cell: number, col: string, t = 0.05, inside?: (u: number, v: number) => boolean): void {
  const nx = Math.max(1, Math.round(w / cell)), ny = Math.max(1, Math.round(h / cell)), a = w / nx, b = h / ny;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const u = x + (i + 0.5) * a, v = y + (j + 0.5) * b;
    if (inside && !inside(u, v)) continue;
    for (const s of [-1, 1]) { const p: V3 = [u - a / 2, v - s * b / 2, z], q: V3 = [u + a / 2, v + s * b / 2, z]; k.quad([p[0], p[1] - t * 0.7, z], [q[0], q[1] - t * 0.7, z], [q[0], q[1] + t * 0.7, z], [p[0], p[1] + t * 0.7, z], col); }
  }
}

/** a black iron wall lantern */
function lantern(k: Kit, life: SiteCtx["life"], x: number, y: number, z: number): void {
  k.lod(1);
  k.box(x, y - 0.35, z + 0.03, 0.09, 0.5, 0.06, "#232425"); k.beam(x, y - 0.2, z + 0.05, x, y - 0.12, z + 0.24, 0.035, "#232425");
  k.cyl(x, y - 0.12, z + 0.24, 0.075, 0.3, "#ffe9b8", { seg: 6, top: 0.12, night: 1 }); k.cyl(x, y + 0.18, z + 0.24, 0.15, 0.14, "#232425", { seg: 6, top: 0.02 }); k.cyl(x, y - 0.2, z + 0.24, 0.03, 0.08, "#232425", { seg: 5, top: 0.08 });
  k.lampLight(life.lamps, x, y, z + 0.35);
}

export function* tareqRajab(k: Kit, c: SiteCtx): Gen {
  const life = c.life, land = new Land(c, { edge: c.site.poly!, cell: 6 });
  yield* land.make();
  yield* land.draw(k, (x, z) => (Math.floor(x / 6) + Math.floor(z / 6)) % 2 ? "#d3c9b4" : "#cec3ad");
  const { x: CX, z: CZ, yaw: A } = TAREQ_AT, own = (x: number, z: number): P2 => [CX + x * Math.cos(A) + z * Math.sin(A), CZ - x * Math.sin(A) + z * Math.cos(A)], g = (x: number, z: number) => land.at(...own(x, z)), P = new Planting(k, land, 1980);
  const Y = Math.max(g(-9, 5), g(14, 5), g(14, -11), g(-9, -11)) + 0.05, W = "#f0ebdf", W2 = "#e6dfcf", HONEY = "#dfcca4", HONEY2 = "#d3bd92", TILE = "#2f5a47", TILE2 = "#35644f", WOOD = "#4a2c1a", BRONZE = "#8a6a3a", IRON = "#33251a";
  const frame = (fn: () => void, up = 0) => { k.patch(CX, CZ); k.place(CX, Y + up, CZ, A, fn); }, E = -7.4;
  // (its front is +z here, towards the street; +x is the right hand of whoever stands before it)

  // ---- the house -------------------------------------------------------------------------------------------------
  frame(() => {
    const x0 = -9.6, x1 = 14.4, z0 = -4.2, z1 = 4.6, H = 10.2;
    k.lod(0);
    k.box((x0 + x1) / 2, -0.7, (z0 + z1) / 2, x1 - x0 + 0.5, 1.3, z1 - z0 + 0.5, HONEY2, CUT);
    k.box((x0 + x1) / 2, 0.6, (z0 + z1) / 2, x1 - x0, H - 0.6, z1 - z0, HONEY, CUT);
    // the string courses, the upper floor carried out a little on its brackets
    k.box((x0 + x1) / 2, 6.0, z1 + 0.18, x1 - x0 + 0.7, 0.34, 0.5, HONEY2, CUT); k.box((x0 + x1) / 2, 6.34, z1 + 0.1, x1 - x0 + 0.4, H - 6.34, 0.3, "#e4d2ac", CUT); k.box((x0 + x1) / 2, 9.0, z1 + 0.27, x1 - x0 + 0.6, 0.16, 0.14, HONEY2, CUT); k.box((x0 + x1) / 2, 7.72, z1 + 0.27, x1 - x0 + 0.6, 0.14, 0.14, HONEY2, CUT);
    // the green hipped roof, its ridge along the street, its eaves out over the walls
    const ex0 = x0 - 0.9, ex1 = x1 + 0.9, ez0 = z0 - 0.8, ez1 = z1 + 1.1, t = H + 2.3, q = (ez1 - ez0) / 2, rows = 5;
    for (let i = 0; i < rows; i++) {
      const a = i / rows, b = (i + 1) / rows, y = (s: number) => H + 0.06 + (t - H) * s, col = i % 2 ? TILE : TILE2;
      k.quad([ex0 + q * a, y(a), ez1 - q * a], [ex1 - q * a, y(a), ez1 - q * a], [ex1 - q * b, y(b), ez1 - q * b], [ex0 + q * b, y(b), ez1 - q * b], col); k.quad([ex1 - q * a, y(a), ez0 + q * a], [ex0 + q * a, y(a), ez0 + q * a], [ex0 + q * b, y(b), ez0 + q * b], [ex1 - q * b, y(b), ez0 + q * b], col);
      k.quad([ex1 - q * a, y(a), ez1 - q * a], [ex1 - q * a, y(a), ez0 + q * a], [ex1 - q * b, y(b), ez0 + q * b], [ex1 - q * b, y(b), ez1 - q * b], col); k.quad([ex0 + q * a, y(a), ez0 + q * a], [ex0 + q * a, y(a), ez1 - q * a], [ex0 + q * b, y(b), ez1 - q * b], [ex0 + q * b, y(b), ez0 + q * b], col);
    }
    k.quad([ex0, H + 0.02, ez0], [ex1, H + 0.02, ez0], [ex1, H + 0.02, ez1], [ex0, H + 0.02, ez1], "#b9a47c", { both: true }); k.box((ex0 + ex1) / 2, H - 0.12, ez1 - 0.06, ex1 - ex0, 0.2, 0.12, TILE);
    // the garden side, lower, its paler roof falling away
    k.box(1.6, -0.7, -8, 21, 7.7, 7.6, HONEY, CUT); k.quad([-9.5, 7, -4.2], [-9.5, 6.5, -12.1], [12.7, 6.5, -12.1], [12.7, 7, -4.2], "#8fc2b0", { both: true }); k.quad([-9.5, 7.6, -4.22], [12.7, 7.6, -4.22], [12.7, 6.7, -12.1], [-9.5, 6.7, -12.1], "#9accbb", { both: true });
    k.box(-3.4, H + 0.1, 1.8, 4.4, 2.6, 4, "#eee8da"); k.box(-3.4, H + 2.7, 1.8, 4.7, 0.16, 4.3, "#dcd3c0");
    k.solid((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0 + 0.4, -0.7, H); k.solid(1.6, -8, 21, 7.6, -0.7, 7);
    k.lod(1);
    k.cyl(-8.6, H + 0.2, -2, 0.04, 3.4, "#8a8f92", { seg: 4, caps: false }); for (let i = 0; i < 4; i++) k.box(-8.6, H + 1.6 + i * 0.5, -2, 0.9 - i * 0.15, 0.03, 0.03, "#8a8f92");
  });
  yield;
  frame(() => {
    const z1 = 4.6, H = 10.2;
    // the tower of the tall window, standing out of the front right of the door
    const bx = -4.3, bw = 1.65, bz = z1 + 0.95;
    k.lod(0);
    for (const s of [-1, 1]) k.quad([bx + s * bw, 0, z1], [bx + s * bw, 0, bz], [bx + s * bw, H + 0.9, bz], [bx + s * bw, H + 0.9, z1], "#e4d2ac", { both: true });
    archWall(k, bx - bw, bx + bw, 0, H + 0.9, bz, bx, 0.92, 8.0, 0.35, "#e4d2ac", HONEY2, 0, 12);
    archPanel(k, bx, 2.6, bz - 0.33, 0.92, 8.0, "#8c9aa0", { gloss: 0.7, night: 0.7 }, 0, 12); k.quad([bx - 0.92, 0, bz - 0.33], [bx + 0.92, 0, bz - 0.33], [bx + 0.92, 2.6, bz - 0.33], [bx - 0.92, 2.6, bz - 0.33], HONEY2);
    k.box(bx, H + 0.9, z1 + 0.4, bw * 2 + 0.3, 0.3, 1.7, HONEY2, CUT); k.box(bx, 9.35, bz + 0.05, bw * 2 + 0.24, 0.3, 0.24, HONEY2, CUT); k.solid(bx, z1 + 0.5, bw * 2, 1, 0, H + 0.9);
    k.lod(1);
    for (let i = 0; i <= 4; i++) k.box(bx - 0.88 + i * 0.44, 2.6, bz - 0.29, 0.05, i === 0 || i === 4 ? 5.4 : 6.1, 0.06, IRON); for (let y = 2.6; y < 8.6; y += 0.52) k.box(bx, y, bz - 0.29, 1.8, 0.05, 0.06, IRON);
    // the band of lattice under the eaves, each side of it
    k.lod(1);
    for (const [a, b] of [[-9.5, bx - bw - 0.1], [bx + bw + 0.1, 14.3]] as const) { k.quad([a, 7.9, z1 + 0.262], [b, 7.9, z1 + 0.262], [b, 8.98, z1 + 0.262], [a, 8.98, z1 + 0.262], "#a08a66", { night: 0.15 }); lattice(k, a, 7.9, z1 + 0.28, b - a, 1.08, 0.36, "#efe2c4", 0.06); }
  });
  yield;
  frame(() => {
    const z1 = 4.6;
    // the oriel of carved dark timber, and the small windows
    k.lod(0);
    k.box(1.6, 3.7, z1 + 0.62, 4.2, 2.5, 1.2, WOOD); k.box(1.6, 6.2, z1 + 0.7, 4.7, 0.2, 1.6, "#3a2214"); k.box(1.6, 3.4, z1 + 0.62, 4.4, 0.3, 1.3, "#3a2214");
    k.quad([-0.5, 3.4, z1 + 1.2], [3.7, 3.4, z1 + 1.2], [3.2, 2.7, z1], [0, 2.7, z1], "#3a2214", { both: true });
    k.lod(1);
    for (let i = 0; i < 5; i++) { k.quad([-0.35 + i * 0.8, 4.2, z1 + 1.23], [0.33 + i * 0.8, 4.2, z1 + 1.23], [0.33 + i * 0.8, 5.9, z1 + 1.23], [-0.35 + i * 0.8, 5.9, z1 + 1.23], "#c99a52", { night: 0.55 }); lattice(k, -0.35 + i * 0.8, 4.2, z1 + 1.245, 0.68, 1.7, 0.23, "#2e1a0f", 0.035); }
    for (let i = 0; i < 9; i++) k.box(-0.3 + i * 0.475, 2.98, z1 + 0.95, 0.1, 0.45, 0.5, "#5a3822");
    k.lod(0);
    for (const [x, y, w, h] of [[-0.9, 4.0, 0.9, 1.4], [6.4, 3.9, 1.3, 1.8], [9.6, 3.9, 1.3, 1.8], [12.6, 3.9, 1.3, 1.8], [6.4, 6.6, 1.1, 0.9], [9.6, 6.6, 1.1, 0.9], [12.6, 6.6, 1.1, 0.9], [-8, 6.6, 1.0, 0.9]] as const) { const z = y > 6.4 ? z1 + 0.27 : z1 + 0.02; k.box(x, y - 0.12, z, w + 0.4, h + 0.3, 0.16, HONEY2, CUT); k.quad([x - w / 2, y, z + 0.1], [x + w / 2, y, z + 0.1], [x + w / 2, y + h, z + 0.1], [x - w / 2, y + h, z + 0.1], "#4b5a60", { gloss: 0.7, night: 0.55 }); }
    for (const [x, y] of [[6.4, 0.9], [9.6, 0.9], [12.6, 0.9]] as const) { k.box(x, y - 0.1, z1 + 0.02, 1.8, 2.1, 0.16, HONEY2, CUT); k.quad([x - 0.7, y, z1 + 0.12], [x + 0.7, y, z1 + 0.12], [x + 0.7, y + 1.8, z1 + 0.12], [x - 0.7, y + 1.8, z1 + 0.12], "#4b5a60", { gloss: 0.7, night: 0.5 }); }
    for (const [x, z, yaw] of [[14.42, -1.6, Math.PI / 2], [14.42, 2, Math.PI / 2], [-9.62, -1.6, -Math.PI / 2], [-9.62, 1.6, -Math.PI / 2]] as const) for (const y of [1, 4, 6.9]) k.place(x, y, z, yaw, () => { k.box(0, -0.1, 0, 1.6, 1.9, 0.14, HONEY2, CUT); k.quad([-0.6, 0, 0.09], [0.6, 0, 0.09], [0.6, 1.6, 0.09], [-0.6, 1.6, 0.09], "#4b5a60", { gloss: 0.7, night: 0.5 }); });
    for (let i = 0; i < 5; i++) k.place(-6.4 + i * 4, 1, -11.83, Math.PI, () => { for (const y of [0, 3]) { k.box(0, y - 0.1, 0, 1.7, 2, 0.14, HONEY2, CUT); k.quad([-0.65, y, 0.09], [0.65, y, 0.09], [0.65, y + 1.7, 0.09], [-0.65, y + 1.7, 0.09], "#4b5a60", { gloss: 0.7, night: 0.5 }); } });
    // the low stone range right of the entrance, its two little white domes
    k.box(0.2, -0.7, 6.6, 5, 3.7, 3.6, "#d6c6a2", CUT); k.box(0.2, 3, 6.6, 5.2, 0.2, 3.8, HONEY2, CUT); for (const [x, z, r] of [[-0.9, 6.7, 1.0], [1.5, 6.9, 0.75]] as const) { k.cyl(x, 3.2, z, r, 0.3, "#e9e2d2", { seg: 12 }); k.ball(x, 3.5, z, r, "#efe9db", { seg: 12, from: 0, to: 0.5, squash: 0.85 }); k.cyl(x, 3.5 + r * 0.82, z, 0.05, 0.35, "#b9a47c", { seg: 5, top: 0.01 }); }
    k.solid(0.2, 6.6, 5, 3.6, -0.7, 3.2);
  });
  yield;

  // ---- the entrance: white stone, five openings under arches ------------------------------------------------------------
  frame(() => {
    const zf = 10.6, zb = 4.6, F = 0.48, T = 3.95 + F, C = 4.95 + F, hw = 4.95, cw = 1.78, zc = zf + 0.22;
    k.lod(0);
    // its floor, its three steps the width of the front, the two low walls the benches stand by
    k.box(E, -0.7, (zf + zb) / 2 + 0.4, hw * 2 + 0.3, 0.7 + F, zf - zb + 1.5, "#ddd5c4"); k.solid(E, (zf + zb) / 2 + 0.4, hw * 2 + 0.3, zf - zb + 1.5, -0.7, F);
    for (let i = 0; i < 3; i++) { const y = F - 0.16 * (i + 1), z = zf + 1.15 + i * 0.42; k.box(E, -0.7, z + 0.21, 7.4 + i * 0.3, 0.7 + y, 0.42, i % 2 ? "#e0d8c8" : "#d6cdbb"); k.solid(E, z + 0.21, 7.4 + i * 0.3, 0.42, -0.7, y); }
    // the wings' fronts: two arches each, a pierced fanlight over bronze lattice doors
    for (const s of [-1, 1]) {
      const a = s > 0 ? E + cw : E - hw, b = s > 0 ? E + hw : E - cw, m = (a + b) / 2;
      for (const [i, x] of [E + s * 2.62, E + s * 4.12].entries()) {
        const L0 = s > 0 ? (i ? E + 3.37 : a) : (i ? a : E - 3.37), L1 = s > 0 ? (i ? b : E + 3.37) : (i ? E - 3.37 : b);
        archWall(k, L0, L1, F, T, zf, x, 0.55, F + 2.15, 0.28, W, W2);
        archPanel(k, x, F, zf - 0.27, 0.55, F + 2.15, "#2a1c12", { gloss: 0.3, night: 0.3 }, 0, 10);
        k.lod(1);
        lattice(k, x - 0.5, F + 0.12, zf - 0.25, 1.0, 1.95, 0.25, BRONZE, 0.035); k.box(x, F + 2.1, zf - 0.23, 1.1, 0.09, 0.07, IRON); k.box(x, F, zf - 0.23, 0.05, 2.15, 0.07, IRON);
        lattice(k, x - 0.5, F + 2.2, zf - 0.24, 1.0, 0.5, 0.17, "#d9c08a", 0.03, (u, v) => Math.hypot(u - x, v - F - 2.15) < 0.47);
        for (let j = 0; j < 10; j++) { const A0 = Math.PI * j / 10, A1 = Math.PI * (j + 1) / 10, q = (t: number, r: number): V3 => [x + Math.cos(t) * r, F + 2.15 + Math.sin(t) * r, zf + 0.012]; k.quad(q(A1, 0.55), q(A0, 0.55), q(A0, 0.66), q(A1, 0.66), "#d9d0bd"); }
        k.lod(0);
      }
      k.quad([s > 0 ? b : a, F, s > 0 ? zf : zb], [s > 0 ? b : a, F, s > 0 ? zb : zf], [s > 0 ? b : a, T, s > 0 ? zb : zf], [s > 0 ? b : a, T, s > 0 ? zf : zb], W2);
      k.quad([a, T, zf], [b, T, zf], [b, T, zb], [a, T, zb], "#e9e3d5"); k.box(m, T, zf - 0.12, b - a + (s > 0 ? 0.1 : 0.1), 0.14, 0.36, "#f7f3ea");
      k.solid(m, (zf + zb) / 2, b - a, zf - zb, F, T);
      lantern(k, life, E + s * 3.37, F + 2.5, zf); lantern(k, life, E + s * 4.86, F + 2.5, zf); if (s > 0) k.sign(E + 2.0, F + 1.55, zf + 0.03, 0.26, 0.2, { en: "22", style: "plate", bg: "#2b2b2b", fg: "#e0b45a" });
    }
    // the middle: taller, a frame let into it, the pointed arch in that, the carved door, the screen, the name
    k.lod(0);
    archWall(k, E - cw, E + cw, F, C, zc, E, 1.18, F + 2.35, 0.6, W, "#dfd7c6", 0.45, 14);
    archPanel(k, E, F, zc - 0.58, 1.18, F + 2.35, "#e9e2d2", {}, 0.45, 14);
    for (const s of [-1, 1]) k.quad([E + s * cw, F, s > 0 ? zc : zb], [E + s * cw, F, s > 0 ? zb : zc], [E + s * cw, C, s > 0 ? zb : zc], [E + s * cw, C, s > 0 ? zc : zb], W2);
    k.quad([E - cw, C, zc], [E + cw, C, zc], [E + cw, C, zb], [E - cw, C, zb], "#e9e3d5"); k.box(E, C, zc - 0.14, cw * 2 + 0.12, 0.13, 0.4, "#f7f3ea"); k.solid(E, (zc + zb) / 2 - 0.3, cw * 2, zc - zb - 0.6, F, C); for (const s of [-1, 1]) k.solid(E + s * 1.48, zc - 0.3, 0.6, 0.6, F, C);
    for (const [x, y, w, h] of [[E - 1.42, F, 0.07, 4.02], [E + 1.42, F, 0.07, 4.02], [E, F + 4.0, 2.9, 0.07]] as const) k.box(x, y, zc + 0.02, w, h, 0.06, "#dbd2bf");
    // the door: dark timber, its posts and lintel carved, bosses and rings
    k.box(E, F, zc - 0.5, 1.72, 2.55, 0.14, IRON); k.box(E, F + 2.16, zc - 0.42, 1.95, 0.42, 0.2, WOOD); k.box(E, F + 2.58, zc - 0.4, 2.1, 0.1, 0.26, "#3a2214"); for (const s of [-1, 1]) { k.box(E + s * 0.82, F, zc - 0.42, 0.22, 2.2, 0.18, WOOD); k.box(E + s * 0.36, F + 0.05, zc - 0.42, 0.66, 2.05, 0.06, "#6b3d22"); }
    k.lod(1);
    for (const s of [-1, 1]) { for (let j = 0; j < 5; j++) { k.box(E + s * 0.36, F + 0.16 + j * 0.4, zc - 0.385, 0.6, 0.05, 0.04, "#2e1a0f"); for (const q of [-0.2, 0, 0.2]) k.cyl(E + s * 0.36 + q, F + 0.36 + j * 0.4, zc - 0.39, 0.03, 0.05, BRONZE, { axis: "z", seg: 6 }); } k.cyl(E + s * 0.14, F + 1.1, zc - 0.38, 0.085, 0.03, "#c9a25f", { axis: "z", seg: 8 }); for (let j = 0; j < 8; j++) k.box(E + s * 0.82, F + 0.12 + j * 0.26, zc - 0.32, 0.14, 0.14, 0.03, "#7a4a2a"); }
    k.box(E, F, zc - 0.38, 0.06, 2.15, 0.06, "#2e1a0f"); for (let j = 0; j < 9; j++) k.box(E - 0.84 + j * 0.21, F + 2.26, zc - 0.31, 0.12, 0.2, 0.03, "#7a4a2a");
    // (over the door: the museum's name in dark letters, the square of pierced stone)
    k.sign(E, F + 2.92, zc - 0.5, 1.86, 0.42, { ar: "متحف طارق", style: "shop", bg: "#e9e2d2", fg: "#4a2c1a" }, { night: 0.25, thick: 0.03 });
    k.box(E, F + 3.2, zc - 0.55, 0.62, 0.62, 0.05, "#a39a86"); lattice(k, E - 0.27, F + 3.24, zc - 0.515, 0.54, 0.54, 0.18, "#f7f3ea", 0.035);
    k.sign(E, C - 0.36, zc + 0.02, 2.7, 0.3, { en: "TAREQ RAJAB MUSEUM", style: "shop", bg: "#f0ebdf", fg: "#b08a34" }, { night: 0.35, thick: 0.03 });
    // the dome that shows over it, the flags
    k.lod(0); k.ball(E, C - 0.1, zb + 2.2, 1.2, "#e9e2d2", { seg: 12, from: 0, to: 0.5, squash: 0.7 });
    k.place(E, C + 0.1, zc - 0.5, 0, () => { k.cyl(0, 0, 0, 0.035, 2.6, "#e6e6e2", { seg: 5, caps: false }); k.flag(0, 2.5, 0, 1.25, 0.04); });
    for (const s of [-1, 1]) k.place(E + s * 3.4, T + 0.1, zf - 0.4, 0, () => { k.cyl(0, 0, 0, 0.03, 2.2, "#e6e6e2", { seg: 5, caps: false }); k.lod(1); const f: V3[] = [[0.03, 2.15, 0], [0.32, 1.95, 0.08], [0.42, 1.2, 0.04], [0.3, 0.65, -0.05], [0.03, 0.8, 0]]; for (let i = 1; i < 4; i++) k.tri(f[0]!, f[i + 1]!, f[i]!, "#c4202a", { both: true }); for (const y of [1.75, 1.45, 1.15]) for (const q of [-0.012, 0.012]) k.beam(0.1, y, 0.03 + q * 4, 0.3, y - 0.1, 0.06 + q * 4, 0.03, "#f6f3ec"); k.lod(0); });
    hang(k, life, "enter", E, zf + 0.7, Math.PI, 4, 1, F); hang(k, life, "chat", E + 2.6, zf + 4.6, Math.PI, 3, 1.3); hang(k, life, "browse", E - 2.4, zf + 4, Math.PI, 3, 1.4);
    for (const s of [-1, 1]) k.place(E + s * 4.7, 0.03, zf + 2.9, 0, () => bench(k, life, "#4a2c1e"));
  });
  yield;

  // ---- the forecourt, the garden walls, the trees -----------------------------------------------------------------------------
  const court = [own(-15, 11.6), own(-15, 19.8), own(-0.2, 19.8), own(-0.2, 11.6)];
  yield* slabs(k, land, { ring: court, yaw: A }, ["#ded6c4", "#d2c8b2", "#e3dbc9"], 0.03, 1.1, 1.1, 0.6);
  P.shape([own(-15.4, 4), own(-15.4, 20), own(0, 20), own(0, 4)], 0.2); P.shape([own(-10, -12.2), own(-10, 9), own(15, 9), own(15, -12.2)], 0.2);
  // (the wall: along the street from the forecourt round to the west side; stone, a coping, piers)
  const wall: P2[] = [own(0.4, 19.7), own(9.4, 19.7), own(16.5, 17.4), own(18.5, 14), own(20.1, 4), own(20.4, -4.8), own(19.6, -11.9), own(-15.2, -11.9), own(-15.2, 11)];
  for (let i = 0; i + 1 < wall.length; i++) {
    const a = wall[i]!, b = wall[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, h = i < 5 ? 1.75 : 2.3;
    k.patch(mx, mz);
    k.place(mx, Math.min(land.at(...a), land.at(...b)), mz, yaw, () => { k.lod(0); k.box(0, -0.4, 0, L, h + 0.4, 0.28, HONEY, CUT); k.box(0, h, 0, L, 0.12, 0.4, HONEY2, CUT); const n = Math.max(1, Math.round(L / 3.4)); for (let j = 0; j < n; j++) { const x = -L / 2 + L * j / n; k.box(x, -0.4, 0, 0.5, h + 0.75, 0.5, HONEY2, CUT); if (i < 5) { k.lod(1); lattice(k, x + 0.4, h + 0.12, 0, L / n - 0.8, 0.5, 0.28, "#e9dcbc", 0.05); k.box(x + L / n / 2, h + 0.62, 0, L / n - 0.5, 0.08, 0.14, HONEY2, CUT); k.lod(0); } } k.solid(0, 0, L, 0.4, -0.4, h + 0.6); });
    if (i % 3 === 2) yield;
  }
  { const p = own(0.4, 19.7); k.place(p[0], land.at(...p), p[1], A, () => { k.lod(0); k.box(0, -0.3, 0, 0.6, 2.6, 0.6, HONEY2, CUT); k.box(0, 2.3, 0, 0.3, 0.4, 0.3, "#ffe9b8", { night: 1 }); k.box(0, 2.7, 0, 0.5, 0.08, 0.5, "#232425"); k.lampLight(life.lamps, 0, 2.6, 0); k.solid(0, 0, 0.6, 0.6, 0, 2.7); }); }
  // planting: the frangipani left of the door, the old trees along both streets, climbers on the right
  const gz = (r: readonly P2[]) => r.map(([x, z]) => own(x, z));
  yield* bed(k, land, gz([[1, 11], [1, 18.8], [9, 18.8], [15.6, 16.6], [17.4, 13], [16, 6], [3.4, 9.6]]), ["#53722f", "#648238", "#4a682c", "#7a8f45"], { gap: 1.4, h: 0.7, soil: "#6f6547" });
  yield* bed(k, land, gz([[-14.8, 5.4], [-14.8, 10.4], [-12.9, 10.4], [-12.9, 5.4]]), ["#5c7a35", "#526f31", "#6d8a42"], { gap: 0.7, h: 0.35 });
  for (const [i, [x, z]] of ([[-13.9, 6.4], [-13.7, 7.9], [-14, 9.4]] as const).entries()) { const q = own(x, z); inFlower(k, q[0], g(x, z), q[1], 0.5 + (i % 2) * 0.1, 40 + i); }
  for (const [x, z, h, kd] of [[-13.4, 12.6, 4.2, "garden"], [2.6, 13.6, 6.8, "shade"], [6.8, 16.2, 7.4, "shade"], [11.4, 14.6, 7.8, "tamarisk"], [15.4, 12.4, 7, "shade"], [17.4, 7.4, 7.6, "tamarisk"], [17.6, 1.6, 7.2, "shade"], [17.8, -4.4, 6.8, "garden"], [17, -9.6, 7, "shade"], [9.4, 11.4, 6.6, "date"], [4.4, 17.6, 6.2, "garden"]] as const) { const p = own(x, z); if (land.inside(...p) > 0.8) P.one(p[0], p[1], kd, h, 0.05, 1); }
}
