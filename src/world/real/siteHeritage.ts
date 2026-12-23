/**
 * Heritage houses on their real plans (the satellite picture and OpenStreetMap for the ground plan):
 *
 * - Sadu House (Bait Al-Sadu, 1936) on the Gulf Road by the National Museum: the old coastal house of
 *   rooms round three courtyards (the palm court, the garden court, the small inner court), its
 *   gypsum-plastered walls, the parapets of pointed merlons, the carved wooden door on the street, the
 *   upper room (the "kashk") over the entrance, the riwaq of columns along the palm court, and the
 *   woven Sadu hung on its walls and on the loom in the court.
 *
 * Frames: u (the Kit's x) along the street, v (z) back from it; the street front at −v.
 */
import { rng, type Kit } from "../kit/Kit";
import { saduBand } from "../kit/lib/heritage";
import type { SiteCtx } from "./siteBuilders";
import { hang, lamp, palm, tree } from "./siteBuildersExtra";

const PLASTER = "#e2d3b6", PLASTER_SHADE = "#d3c2a2", WOOD = "#5b3a22", WOOD_LIGHT = "#8a6240", SADU_RED = "#9e2228", SADU_WHITE = "#efe6d4";

/** a run of pointed merlons along the top of a wall from (ax, az) to (bx, bz) at height y, `t` thick */
function merlons(k: Kit, ax: number, az: number, bx: number, bz: number, y: number, t = 0.6): void {
  const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 1.4));
  k.place((ax + bx) / 2, y, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), () => {
    k.box(0, 0, 0, L, 0.35, t, PLASTER);
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + (i + 0.5) * L / n;
      for (const s of [-1, 1]) k.tri([x - 0.42, 0.35, s * t / 2], [x + 0.42, 0.35, s * t / 2], [x, 1.05, s * t / 2], PLASTER, { both: true });
    }
  });
}

/** a window on the face looking −z at (x, z): its wooden shutters and the gypsum frame over it */
function win(k: Kit, x: number, z: number, y: number, s: 1 | -1 = -1): void {
  k.box(x, y + 1.0, z + s * 0.02, 1.3, 1.6, 0.08, "#3a2618", { night: 0.4 });
  k.box(x, y + 0.9, z + s * 0.1, 1.6, 0.12, 0.22, WOOD_LIGHT);
  k.box(x, y + 2.7, z + s * 0.08, 1.7, 0.4, 0.16, "#efe5d0");
}

/** a door on the face looking −z at (x, z): `w` wide, its wooden leaves under a carved gypsum arch */
function door(k: Kit, x: number, z: number, y: number, w: number, h: number, s: 1 | -1 = -1): void {
  k.box(x, y, z + s * 0.04, w, h, 0.1, WOOD);
  k.box(x, y + h, z + s * 0.08, w + 0.9, 0.6, 0.18, "#efe5d0");
  for (const e of [-1, 1]) k.box(x + e * (w / 2 + 0.25), y, z + s * 0.08, 0.4, h, 0.18, "#efe5d0");
  // (the studs on the leaves)
  for (let i = 0; i < 4; i++) for (const e of [-1, 1]) k.box(x + e * w / 4, y + 0.6 + i * (h - 1) / 3, z + s * 0.1, 0.12, 0.12, 0.05, "#c9a24a");
}

export function* saduHouseReal(k: Kit, c: SiteCtx): Generator<void, void, unknown> {
  const rnd = rng(1936), y = c.ground(0, 0), H = 5.6;
  // the courts: the palm court (west), the garden court (east), the small inner court (north-east)
  const courts: [number, number, number, number][] = [[-28, -5, -16, 14], [10, 32, 4, 30], [12, 32, -28, -10]];
  // ---- the rooms: the house's mass, cut round its courts (bands along v, runs along u) ----------------
  k.lod(0);
  const bands: [number, number, [number, number][]][] = [
    [-34, -28, [[-34, 36]]],
    [-28, -16, [[-34, 12], [32, 36]]],
    [-16, -10, [[-34, -28], [-5, 12], [32, 36]]],
    [-10, 4, [[-34, -28], [-5, 36]]],
    [4, 14, [[-34, -28], [-5, 10], [32, 36]]],
    [14, 30, [[-34, 10], [32, 36]]],
    [30, 34, [[-34, 36]]],
  ];
  for (const [z0, z1, runs] of bands) for (const [x0, x1] of runs) {
    k.box((x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0, H, z1 - z0, (x0 + z0) & 4 ? PLASTER : PLASTER_SHADE);
    k.solid((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0, y + H);
  }
  // the courts' floors (beaten earth and stone)
  for (const [x0, x1, z0, z1] of courts) k.quad([x0, y + 0.04, z1], [x1, y + 0.04, z1], [x1, y + 0.04, z0], [x0, y + 0.04, z0], "#d9ccb2");
  // the upper room over the entrance
  k.box(3.5, y + H, -26, 17, 3.8, 12, PLASTER);
  k.solid(3.5, -26, 17, 12, y + H, y + H + 3.8);
  yield;
  // ---- the parapets, all round the roofs and the courts -------------------------------------------
  k.lod(1);
  merlons(k, -34, -34, 36, -34, y + H);
  merlons(k, -34, 34, 36, 34, y + H);
  merlons(k, -34, -34, -34, 34, y + H);
  merlons(k, 36, -34, 36, 34, y + H);
  for (const [x0, x1, z0, z1] of courts) {
    merlons(k, x0, z0, x1, z0, y + H, 0.4); merlons(k, x0, z1, x1, z1, y + H, 0.4);
    merlons(k, x0, z0, x0, z1, y + H, 0.4); merlons(k, x1, z0, x1, z1, y + H, 0.4);
  }
  merlons(k, -5, -32, 12, -32, y + H + 3.8, 0.5);
  // ---- the street front: the carved door, the windows, the name, the Sadu over the door ------------------
  k.lod(1);
  door(k, 0, -34, y, 2.4, 3.4);
  for (const x of [-28, -21, -14, -7, 9, 16, 23, 30]) win(k, x, -34, y);
  for (const x of [-1, 4, 9]) win(k, x, -32, y + H + 0.9);
  k.place(0, y, -34.12, Math.PI, () => {
    k.sign(0, 4.3, 0, 5.4, 0.9, { ar: "بيت السدو", en: "Sadu House", style: "plate", bg: SADU_RED, fg: SADU_WHITE }, { night: 0.35 });
    saduBand(k, -20, -2.6, 4.2, 0.7, 0);
    saduBand(k, 2.6, 20, 4.2, 0.7, 0);
  });
  lamp(k, c.life, -2.4, -35.2, 2.8, c.ground(-2.4, -35.2));
  lamp(k, c.life, 2.4, -35.2, 2.8, c.ground(2.4, -35.2));
  hang(k, c.life, "browse", 0, -37, Math.PI, 3, 1.6, y);
  yield;
  // ---- the courts: doors and windows round them, the riwaq, the Sadu hung up, the loom ---------------
  k.lod(1);
  for (const [x0, x1, z0, z1] of courts) {
    // (a door in the middle of each side, windows either side of it)
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    door(k, mx, z0, y, 1.5, 2.6, 1);
    door(k, mx, z1, y, 1.5, 2.6, -1);
    for (const e of [-1, 1]) { win(k, mx + e * (x1 - x0) * 0.3, z0, y, 1); win(k, mx + e * (x1 - x0) * 0.3, z1, y, -1); }
    k.place(x0, y, mz, -Math.PI / 2, () => saduBand(k, -2.4, 2.4, 1.0, 1.8, -0.02));
    k.place(x1, y, mz, Math.PI / 2, () => saduBand(k, -2.4, 2.4, 1.0, 1.8, -0.02));
  }
  // the riwaq along the palm court's north side: a shaded walk on wooden columns
  k.box(-16.5, y + 3.3, -13.2, 23, 0.35, 5.6, PLASTER_SHADE);
  for (let x = -27.5; x <= -5.5; x += 2.75) k.cyl(x, y, -10.6, 0.16, 3.3, WOOD_LIGHT, { seg: 6 });
  k.solid(-16.5, -13.2, 23, 5.6, y + 3.3, y + 3.65);
  // the courts' palms and trees
  palm(k, -18, 2, 9, 1936, y);
  palm(k, -10, 9, 7.5, 1937, y);
  tree(k, 22, 18, 4242, "garden", y);
  tree(k, 26, 10, 4343, "shade", y);
  tree(k, 22, -19, 4444, "garden", y);
  // the ground loom in the palm court: its stakes, the warp, the woven strip
  k.lod(2);
  k.place(-20, y, -2, 0.2, () => {
    for (const s of [-1, 1]) for (const e of [-1, 1]) k.box(s * 0.35, 0, e * 3, 0.08, 0.35, 0.08, WOOD);
    k.quad([-0.31, 0.12, 3], [0.31, 0.12, 3], [0.31, 0.12, -3], [-0.31, 0.12, -3], "#e8dcc2");
    k.quad([-0.3, 0.125, 2], [0.3, 0.125, 2], [0.3, 0.125, -0.4], [-0.3, 0.125, -0.4], SADU_RED);
    k.box(0.9, 0, 0, 0.4, 0.4, 0.4, "#c9b89a");
  });
  // cushions along the walls of the majlis court
  for (let i = 0; i < 5; i++) k.box(14 + i * 3.6, y, 28.6, 3.2, 0.45, 0.9, rnd() < 0.5 ? SADU_RED : "#6d3a2a");
  hang(k, c.life, "sit", 21, 27, Math.PI, 4, 2, y);
  hang(k, c.life, "browse", -18, -2, 0, 3, 3, y);
  hang(k, c.life, "chat", 22, -19, 0, 3, 2, y);
}
