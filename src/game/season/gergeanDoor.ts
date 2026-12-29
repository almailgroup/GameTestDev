import type { Kit } from "../../world/kit/Kit";
import { HUES, crescent, fanous } from "../../world/real/season/shapes";
import { LIGHTS, SWEETS } from "./gergeanPlan";

/**
 * A house's door dressed for Gergean: a slim frame of lights over it with paper pennants and little lanterns, two tin
 * lanterns on the ground, and beside it a table with a bright cloth and what's handed out: nuts and sweets in
 * baskets, the small tied bags made up for the children. All our own; no words on any of it.
 */
const WOOD = "#7a5636", BRASS = "#b98d3c", WIRE = "#3b372f", WARM = "#ffd58c";
/** sadu's own colours and brighter ones: a cloth, its band, and the pennants' */
const CLOTHS: readonly (readonly [string, string, string])[] = [
  ["#8e1f2f", "#e8c15a", "#f2e6cf"], ["#1f5f6b", "#f0b84a", "#f4ead6"], ["#5a2a6e", "#e9a53d", "#f3dfe6"], ["#24603a", "#e4bd55", "#f1ead2"], ["#b5482a", "#2f6f7d", "#f6e3bd"],
];
/** sweets in their wrappers, and nuts: pistachios, almonds, walnuts, hazelnuts, dried figs */
const WRAPPED = ["#d9364a", "#f2b632", "#3f9b57", "#3a78b8", "#e77fa3", "#f3f0e6"], NUTS = ["#c9b27a", "#a9713f", "#c79a63", "#8b5a34", "#b78f6b"];

/** a small sum of its own for each thing on it, so no two doors' are laid out the same */
const rnd = (look: number) => { let s = (look + 1) * 7919; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

/** The whole of it: the door's step at the origin, out from the house +z, the table to `side` along x. `y`: how much higher or lower the ground is at the two feet and at the table than at the step. */
export function gergeanDoor(k: Kit, look: number, side: 1 | -1, y: readonly [number, number, number] = [0, 0, 0]): void {
  const r = rnd(look), [cloth, band, pale] = CLOTHS[look % CLOTHS.length]!, [a, b, line] = HUES[Math.floor(look / 5) % HUES.length]!, U = LIGHTS.u, H = LIGHTS.high;
  for (const [i, s] of [-1, 1].entries()) {
    const g = y[i]!;
    k.box(s * U, g, LIGHTS.v, 0.34, 0.05, 0.26, WOOD); k.beam(s * U, g + 0.04, LIGHTS.v, s * U, H, LIGHTS.v, 0.045, WOOD);
    k.beam(s * U, g + 0.3, LIGHTS.v + 0.03, s * U, H, LIGHTS.v + 0.03, 0.016, line, { night: 1 });
  }
  // the bow over the door: pointed, or round, or low; bulbs along it, pennants under it, never the same row of colours
  const way = look % 3, N = 16, up = [0.62, 0.5, 0.34][way]!, at = (i: number): [number, number] => { const u = -1 + 2 * i / N; return [u * U, H + up * (way === 0 ? (1 - Math.abs(u) ** 1.5) ** 0.75 : 1 - u * u)]; };
  for (let i = 0; i < N; i++) {
    const [ax, ay] = at(i), [bx, by] = at(i + 1);
    k.beam(ax, ay, LIGHTS.v, bx, by, LIGHTS.v, 0.035, WOOD); k.beam(ax, ay + 0.03, LIGHTS.v + 0.015, bx, by + 0.03, LIGHTS.v + 0.015, 0.016, WARM, { night: 1 });
    // (a pennant hung from a string from foot to foot across)
    const t = (i + 0.5) / N * 2 - 1, y0 = H - 0.1 - 0.16 * (1 - t * t), w = 0.052;
    k.tri([t * U - w, y0, LIGHTS.v + 0.02], [t * U + w, y0, LIGHTS.v + 0.02], [t * U, y0 - 0.15, LIGHTS.v + 0.02], [cloth, band, pale, a, b][Math.floor(r() * 5)]!, { both: true, night: 0.12 });
    const s0 = i / N * 2 - 1, s1 = (i + 1) / N * 2 - 1; k.beam(s0 * U, H - 0.1 - 0.16 * (1 - s0 * s0), LIGHTS.v + 0.02, s1 * U, H - 0.1 - 0.16 * (1 - s1 * s1), LIGHTS.v + 0.02, 0.007, WIRE);
  }
  crescent(k, 0, H + up + 0.2, 0.19, WARM, a, look % 2 ? 0.55 : Math.PI - 0.55);
  k.beam(0, H + up, LIGHTS.v, 0, H + up + 0.06, 0, 0.012, WIRE);
  // two tin lanterns on the ground by its feet, one at the table's side small, one tall
  k.place(-side * (U + 0.32), y[side > 0 ? 0 : 1]!, LIGHTS.v + 0.16, r() * 1.2, () => fanous(k, a, b), 0.62);
  k.place(-side * (U + 0.02), y[side > 0 ? 0 : 1]! + 0.05, LIGHTS.v + 0.3, r() * 1.2, () => fanous(k, b, a), 0.34);
  // ---- the table
  k.place(side * SWEETS.u, y[2]!, SWEETS.v, 0, () => {
    const { long: L, deep: D, top: T } = SWEETS, w = L / 2, d = D / 2;
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(x * (w - 0.06), 0, z * (d - 0.06), 0.045, T - 0.03, 0.045, WOOD);
    k.box(0, T - 0.03, 0, L, 0.03, D, WOOD);
    // (the cloth: over the top, down in front and at the ends, a woven band round its hem)
    k.box(0, T, 0, L + 0.03, 0.008, D + 0.03, cloth);
    const drop = 0.44, hem = T - drop, fall = (x0: number, z0: number, x1: number, z1: number) => {
      k.quad([x0, T + 0.004, z0], [x1, T + 0.004, z1], [x1 * 1.015, hem + 0.11, z1 * 1.02], [x0 * 1.015, hem + 0.11, z0 * 1.02], cloth, { both: true });
      k.quad([x0 * 1.015, hem + 0.11, z0 * 1.02], [x1 * 1.015, hem + 0.11, z1 * 1.02], [x1 * 1.02, hem, z1 * 1.03], [x0 * 1.02, hem, z0 * 1.03], band, { both: true });
      const l = Math.hypot(x1 - x0, z1 - z0), n = Math.round(l / 0.115), nx = (z1 - z0) / l, nz = -(x1 - x0) / l, o = (nx * (x0 + x1) + nz * (z0 + z1)) < 0 ? -1 : 1;
      for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = (x0 + (x1 - x0) * t) * 1.02 + nx * o * 0.004, z = (z0 + (z1 - z0) * t) * 1.027 + nz * o * 0.004, tx = (x1 - x0) / l * 0.035, tz = (z1 - z0) / l * 0.035, m = hem + 0.055; k.quad([x - tx, m, z - tz], [x, m + 0.036, z], [x + tx, m, z + tz], [x, m - 0.036, z], i % 2 ? pale : cloth, { both: true }); }
    };
    const W = w + 0.016, Z = d + 0.016;
    fall(-W, Z, W, Z); fall(W, Z, W, -Z); fall(-W, -Z, -W, Z);
    const y0 = T + 0.008;
    // three baskets, the biggest where it falls: nuts, sweets, nuts and sweets
    const first = Math.floor(r() * 3);
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 0.33 + (r() - 0.5) * 0.03, z = -0.07 + (r() - 0.5) * 0.06, R = i === first ? 0.135 : 0.112;
      k.cyl(x, y0, z, R * 0.78, 0.085, "#b98a52", { top: R, seg: 10, caps: false }); k.cyl(x, y0 + 0.08, z, R * 1.05, 0.018, "#8f6236", { seg: 10 });
      k.cyl(x, y0 + 0.06, z, R * 0.93, 0.022, NUTS[(look + i) % NUTS.length]!, { seg: 10 });
      const sweet = (i + look) % 3 > 0;
      for (let q = 0; q < 17; q++) { const t = q * 2.4 + r(), o = Math.sqrt((q + 0.4) / 17) * R * 0.84, s = sweet ? 0.03 : 0.022; k.place(x + Math.cos(t) * o, y0 + 0.082 + (1 - o / R) * 0.032, z + Math.sin(t) * o, r() * 3, () => { k.box(0, 0, 0, s * 1.25, s * 0.62, s * 0.8, sweet ? WRAPPED[Math.floor(r() * 6)]! : NUTS[Math.floor(r() * 5)]!); }); }
    }
    // the little bags made up for them, tied at the neck, in a row along the front
    for (let i = 0; i < 6; i++) { const x = -0.44 + i * 0.165 + (r() - 0.5) * 0.03, z = 0.19 + (r() - 0.5) * 0.05, c = [cloth, band, a, b, "#d9364a"][Math.floor(r() * 5)]!; k.cyl(x, y0, z, 0.036, 0.055, c, { top: 0.03, seg: 7 }); k.cyl(x, y0 + 0.055, z, 0.013, 0.014, BRASS, { seg: 6 }); k.cyl(x, y0 + 0.068, z, 0.012, 0.03, c, { top: 0.03, seg: 7, caps: false }); }
    k.place(-side * 0.5, y0, -0.16, r(), () => fanous(k, a, b), 0.27);
  });
}
