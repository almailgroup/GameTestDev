/**
 * What the terminal is furnished with, made as the houses' and shops' things are (../interiors/items.ts: a
 * thing's own frame is X across it, +Z its front, its origin on the floor in the middle of its back edge):
 * check-in desks, kiosks, security lanes, passport booths, carousels, gate desks, seats with sockets, shops'
 * fronts, a dhow under sail. Nothing here moves: belts, steps, trays' bags and doors are movers.ts's.
 */
import { Layer } from "../blocks/textures";
import { dallah, mabkhara, plant, type Item } from "../interiors/items";
import { mat, Pat, pic, type Mat, type Mesher } from "../interiors/mesher";

/** surfaces of the terminal's own, after the houses' patterns (materials.ts draws them) */
export const FLOOR = 40 as Pat, LIGHTS = 41 as Pat, BELT = 42 as Pat, COFFER = 44 as Pat, SEA = 45 as Pat, FLOOR_HIGH = 46 as Pat, BOARDS = 43 as Pat;
export const STONE = mat("#94897a", Layer.Plain, 0.9, 0, FLOOR), DARK_STONE = mat("#7d7364", Layer.Plain, 0.95, 0, FLOOR), WHITE_STONE = mat("#c2bcae", Layer.Plain, 0.95, 0, FLOOR);
export const TIMBER = mat("#a8794c", Layer.Wood, 0.25), OAK = mat("#c79f6c", Layer.Wood, 0.25), SLATS = mat("#8a5c35", Layer.Plain, 0.15, 0, BOARDS), WALNUT = mat("#5d3d26", Layer.Wood, 0.35);
export const CREAM = mat("#e9e2d3", Layer.Plain, 0.1), WHITE = mat("#f2f0ea", Layer.Plain, 0.4), GREY = mat("#8d9296", Layer.Plain, 0.4), CHAR = mat("#2b2e33", Layer.Plain, 0.4), BLACK = mat("#16171a", Layer.Plain, 0.6);
export const STEEL = mat("#b7bcbf", Layer.Plain, 0.8), BRONZE = mat("#9c7a42", Layer.Plain, 0.75), GOLD = mat("#c9a552", Layer.Plain, 0.85), TEAL = mat("#125a63", Layer.Plain, 0.45), TEAL_SOFT = mat("#2f7f86", Layer.Weave), SAND = mat("#cdb48a", Layer.Weave), RUST = mat("#8c3b2c", Layer.Weave), NAVY = mat("#1c2f4a", Layer.Weave);
export const SADU = pic(Layer.Sadu, 0.1), GLASSY = mat("#a9c4cc", Layer.Plain, 0.9), GLOW = mat("#fff2dc", Layer.Plain, 0, 0.95), SCREEN = mat("#1e4f86", Layer.Plain, 0.6, 0.75), RED = mat("#a8231f", Layer.Plain, 0.4), GREEN = mat("#1d7a4c", Layer.Plain, 0.4);
const MOVING = mat("#2a2c30", Layer.Plain, 0.2, 0, BELT);
type R = () => number;

/** a strip of light: along x */
export const strip = (m: Mesher, x: number, y: number, z: number, w: number, d: number, h = 0.03): void => m.box(x, y, z, w, h, d, GLOW, { under: true });
/** a barrier's post, and the strap from one to the next */
export function posts(m: Mesher, pts: readonly (readonly [number, number])[]): void {
  for (const [k, p] of pts.entries()) {
    m.cyl(p[0], 0, p[1], 0.16, 0.15, 0.03, 10, CHAR); m.cyl(p[0], 0.03, p[1], 0.028, 0.028, 0.92, 6, STEEL);
    const q = pts[k + 1];
    if (q) { m.box((p[0] + q[0]) / 2, 0.86, (p[1] + q[1]) / 2, Math.abs(q[0] - p[0]) || 0.012, 0.055, Math.abs(q[1] - p[1]) || 0.012, TEAL, { under: true, skip: "" }); }
  }
}

/** one check-in place: a desk with its screen and scale, and the short belt beside it that hands the bag to the long one behind. The clerk stands behind (z < 0.9), the traveller before it */
export function checkin(c: Mat): Item {
  return {
    w: 2.6, d: 1.5, h: 1.25, solid: [{ x: -0.6, z: 1.05, w: 1.35, d: 0.8, h: 1.12 }, { x: 0.68, z: 0.75, w: 1.15, d: 1.5, h: 0.42 }],
    spots: [{ kind: "desk", x: -0.6, z: 0.2, yaw: 0 }, { kind: "counter", x: -0.5, z: 1.95, yaw: Math.PI }],
    draw: m => {
      m.box(-0.6, 0, 1.12, 1.3, 1.02, 0.55, WHITE, { front: c }); m.box(-0.6, 1.02, 1.1, 1.38, 0.05, 0.66, TIMBER, { under: true });
      m.box(-0.6, 0.06, 1.405, 1.3, 0.04, 0.02, GLOW); m.box(-0.6, 0.72, 0.62, 1.3, 0.04, 0.5, WHITE, { under: true });
      m.box(-0.3, 1.07, 1.0, 0.5, 0.33, 0.04, CHAR, { front: CHAR }); m.box(-0.3, 1.09, 0.975, 0.45, 0.28, 0.01, SCREEN); m.box(-0.95, 1.07, 1.15, 0.2, 0.12, 0.16, CHAR);
      // (the scale and its belt)
      m.box(0.68, 0, 0.75, 1.1, 0.3, 1.46, STEEL, { skip: "t" }); m.quad([0.22, 0.31, 1.44], [1.14, 0.31, 1.44], [1.14, 0.31, 0.04], [0.22, 0.31, 0.04], MOVING, [0, 0, 0.92, 0, 0.92, 1.4, 0, 1.4]);
      for (const s of [-1, 1]) m.box(0.68 + s * 0.51, 0.3, 0.75, 0.08, 0.14, 1.46, STEEL);
      m.box(0.68, 0.44, 1.46, 0.3, 0.12, 0.03, CHAR, { front: mat("#7df0c0", Layer.Plain, 0, 0.6) });
    },
  };
}
/** where you check in by yourself */
export const kiosk = (c: Mat): Item => ({
  w: 0.62, d: 0.5, h: 1.62, spots: [{ kind: "counter", x: 0, z: 1.02, yaw: Math.PI }], solid: [{ x: 0, z: 0.25, w: 0.6, d: 0.46, h: 1.6 }],
  draw: m => {
    m.box(0, 0, 0.25, 0.6, 0.05, 0.48, CHAR); m.box(0, 0.05, 0.22, 0.44, 0.95, 0.3, WHITE); m.box(0, 0.05, 0.375, 0.44, 0.95, 0.012, c); m.box(0, 0.62, 0.39, 0.26, 0.05, 0.02, BLACK); m.box(0, 0.84, 0.39, 0.3, 0.03, 0.02, GLOW);
    m.quad([-0.27, 1.0, 0.42], [0.27, 1.0, 0.42], [0.27, 1.58, 0.24], [-0.27, 1.58, 0.24], CHAR); m.quad([-0.24, 1.03, 0.419], [0.24, 1.03, 0.419], [0.24, 1.54, 0.263], [-0.24, 1.54, 0.263], SCREEN);
    m.quad([0.27, 1.0, 0.2], [-0.27, 1.0, 0.2], [-0.27, 1.58, 0.2], [0.27, 1.58, 0.2], WHITE); m.box(0, 0.98, 0.3, 0.54, 0.03, 0.22, WHITE);
  },
});
/** a hand's bag wrapped in film: the turntable and its mast */
export const wrapper = (): Item => ({ w: 2.4, d: 1.4, h: 2, spots: [{ kind: "desk", x: 0.8, z: 0.7, yaw: -Math.PI / 2 }, { kind: "counter", x: -0.2, z: 1.9, yaw: Math.PI }], solid: [{ x: -0.35, z: 0.65, w: 1.5, d: 1.2, h: 1 }], draw: m => {
  m.box(-0.35, 0, 0.65, 1.5, 0.3, 1.2, TEAL); m.cyl(-0.25, 0.3, 0.72, 0.46, 0.46, 0.04, 16, STEEL); m.box(-0.95, 0.3, 0.5, 0.16, 1.6, 0.2, STEEL); m.cyl(-0.78, 0.5, 0.5, 0.09, 0.09, 0.62, 10, GLASSY); m.box(-0.25, 0.34, 0.72, 0.42, 0.62, 0.26, mat("#7a2f3b", Layer.Plain, 0.7));
} });

/** a security lane along +x (15 m): rollers and trays, the scanner's tunnel, the arch beside it, rollers again; the lane's walkway is on its +z side */
export const LANE = 15;
export function lane(): Item {
  return {
    w: LANE, d: 3.6, h: 2.4,
    solid: [{ x: 0, z: 0.7, w: LANE, d: 1.0, h: 0.95 }, { x: 0.4, z: 0.7, w: 2.6, d: 1.3, h: 1.65 }, { x: 0.4, z: 1.72, w: 0.6, d: 0.5, h: 2.3 }, { x: 0.4, z: 3.2, w: 0.6, d: 0.5, h: 2.3 }],
    spots: [{ kind: "desk", x: 0.4, z: -0.2, yaw: 0 }, { kind: "desk", x: 2.2, z: 3.35, yaw: -Math.PI / 2 }],
    draw: m => {
      for (const [a, b] of [[-LANE / 2, -0.9], [1.7, LANE / 2]] as const) {
        const c = (a + b) / 2, w = b - a;
        m.box(c, 0.62, 0.7, w, 0.1, 0.9, STEEL, { under: true }); m.quad([a, 0.725, 1.08], [b, 0.725, 1.08], [b, 0.725, 0.32], [a, 0.725, 0.32], MOVING, [0, 0, 0, w, 0.76, w, 0.76, 0]);
        for (const z of [0.26, 1.14]) m.box(c, 0.7, z, w, 0.09, 0.05, STEEL, { under: true });
        for (let x = a + 0.4; x < b; x += 1.7) for (const z of [0.35, 1.05]) m.box(x, 0, z, 0.06, 0.62, 0.06, CHAR, { skip: "t" });
      }
      // (the scanner)
      m.box(0.4, 0, 0.7, 2.6, 0.62, 1.3, WHITE); m.box(0.4, 1.2, 0.7, 2.6, 0.46, 1.3, WHITE, { under: true }); for (const s of [-1, 1]) m.box(0.4, 0.62, 0.7 + s * 0.58, 2.6, 0.58, 0.14, WHITE);
      for (const s of [-1, 1]) m.box(0.4 + s * 1.302, 0.66, 0.7, 0.01, 0.52, 1.0, BLACK); m.box(0.4, 1.3, 1.36, 1.8, 0.1, 0.012, TEAL); m.box(-0.5, 1.5, 1.362, 0.2, 0.05, 0.012, mat("#58e08a", Layer.Plain, 0, 0.9));
      m.box(0.4, 1.0, -0.35, 0.9, 0.05, 0.5, WHITE, { under: true }); m.box(0.4, 1.05, -0.2, 0.7, 0.42, 0.05, CHAR); m.box(0.4, 1.09, -0.23, 0.62, 0.34, 0.01, mat("#c7772e", Layer.Plain, 0, 0.5));
      // (the arch)
      for (const z of [1.72, 3.2]) m.box(0.4, 0, z, 0.6, 2.2, 0.22, WHITE); m.box(0.4, 2.1, 2.46, 0.6, 0.26, 1.7, WHITE, { under: true }); m.box(0.09, 2.17, 2.46, 0.01, 0.1, 0.5, mat("#58e08a", Layer.Plain, 0, 0.9));
      // (a stack of trays at the start)
      for (let k = 0; k < 6; k++) m.box(-LANE / 2 - 0.35, 0.2 + k * 0.09, 0.7, 0.44, 0.07, 0.62, k % 2 ? GREY : mat("#6e757a", Layer.Plain, 0.4), { under: true }); m.box(-LANE / 2 - 0.35, 0, 0.7, 0.5, 0.2, 0.68, CHAR);
    },
  };
}
/** a passport officer's booth: glass on the traveller's side; the traveller stands at +z, and goes on along +x */
export function booth(c: Mat): Item {
  return {
    w: 2.4, d: 2.2, h: 2.5, solid: [{ x: 0, z: 1.1, w: 2.3, d: 2.1, h: 2.4 }],
    spots: [{ kind: "desk", x: 0, z: 0.8, yaw: 0 }, { kind: "counter", x: 0.1, z: 2.72, yaw: Math.PI }],
    draw: m => {
      m.box(0, 0, 1.95, 2.3, 1.05, 0.24, WHITE, { front: c }); m.box(0, 1.05, 1.98, 2.36, 0.05, 0.46, TIMBER, { under: true }); m.box(0, 0.08, 2.075, 2.3, 0.04, 0.02, GLOW);
      for (const s of [-1, 1]) { m.box(s * 1.12, 0, 1.0, 0.08, 1.05, 2.0, WHITE); m.box(s * 1.12, 1.05, 2.02, 0.07, 1.25, 0.07, STEEL); m.box(s * 1.12, 1.05, 0.05, 0.07, 1.25, 0.07, STEEL); }
      m.box(0, 2.3, 1.05, 2.5, 0.2, 2.2, CREAM, { under: true, front: c }); m.box(0, 2.27, 1.1, 1.4, 0.03, 0.2, GLOW, { under: true });
      m.box(-0.45, 1.1, 1.75, 0.46, 0.3, 0.04, CHAR); m.box(-0.45, 1.12, 1.728, 0.42, 0.26, 0.008, SCREEN); m.box(0.55, 1.1, 2.05, 0.18, 0.14, 0.16, CHAR); m.cyl(0.9, 1.1, 2.1, 0.02, 0.02, 0.34, 6, CHAR); m.ball(0.9, 1.47, 2.1, 0.045, BLACK, 8);
    },
  };
}
/** gates that open by themselves for a passport or a boarding card: the lane between two of them is the gap at their +x side */
export const egate = (): Item => ({ w: 0.3, d: 1.7, h: 1.05, solid: [{ x: 0, z: 0.85, w: 0.28, d: 1.7, h: 1.0 }], draw: m => {
  m.box(0, 0, 0.85, 0.26, 0.96, 1.68, WHITE); m.box(0, 0.96, 0.85, 0.28, 0.04, 1.7, STEEL, { under: true }); m.quad([-0.1, 1.003, 1.6], [0.1, 1.003, 1.6], [0.1, 1.003, 1.25], [-0.1, 1.003, 1.25], SCREEN); m.box(0, 0.5, 1.694, 0.12, 0.12, 0.01, mat("#58e08a", Layer.Plain, 0, 0.9));
} });
/** a baggage carousel's plinth, its long axis along x: the belt goes round it (movers.ts) */
export function carousel(L: number, W: number): Item {
  return { w: L, d: W, h: 1.4, solid: [{ x: 0, z: W / 2, w: L - 0.2, d: W - 0.2, h: 0.55 }], draw: m => {
    const r = W / 2, n = 12, inner = 1.55, ring = (d: number, y0: number, y1: number, d1: number, c: Mat, uv = false): void => {
      const P: [number, number][] = [], Q: [number, number][] = [];
      for (const [cx, a0] of [[L / 2 - r, -Math.PI / 2], [-L / 2 + r, Math.PI / 2]] as const) for (let k = 0; k <= n; k++) { const a = a0 + Math.PI * k / n; P.push([cx + Math.cos(a) * (r - d), r + Math.sin(a) * (r - d)]); Q.push([cx + Math.cos(a) * (r - d1), r + Math.sin(a) * (r - d1)]); }
      let s = 0;
      for (let k = 0; k < P.length; k++) { const j = (k + 1) % P.length, a = P[k]!, b = P[j]!, e = Q[j]!, f = Q[k]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]); m.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [f[0], y1, f[1]], [e[0], y1, e[1]], c, uv ? [0, s + l, 0, s, 1, s, 1, s + l] : null); s += l; }
    };
    ring(0, 0, 0.42, 0, STEEL); ring(0, 0.42, 0.42, 0.14, STEEL); ring(0.14, 0.4, 0.52, inner - 0.1, MOVING, true); ring(inner - 0.1, 0.5, 0.95, inner + 0.15, WHITE); ring(inner + 0.15, 0.95, 0.95, r * 0.999, CHAR);
  } };
}
/** the desk at a gate, two places side by side, its flight on a screen over it (signs) */
export function gateDesk(c: Mat): Item {
  return { w: 3.4, d: 1.3, h: 1.2, solid: [{ x: 0, z: 0.95, w: 3.4, d: 0.6, h: 1.12 }], spots: [{ kind: "desk", x: -0.75, z: 0.3, yaw: 0 }, { kind: "desk", x: 0.75, z: 0.3, yaw: 0 }, { kind: "counter", x: -0.75, z: 1.8, yaw: Math.PI }], draw: m => {
    m.box(0, 0, 1.0, 3.4, 1.05, 0.45, WHITE, { front: c }); m.box(0, 1.05, 0.95, 3.5, 0.05, 0.62, TIMBER, { under: true }); m.box(0, 0.06, 1.235, 3.4, 0.04, 0.02, GLOW);
    for (const s of [-1, 1]) { m.box(s * 0.75, 1.1, 0.85, 0.5, 0.33, 0.04, CHAR); m.box(s * 0.75, 1.12, 0.825, 0.45, 0.28, 0.01, SCREEN); }
  } };
}
/** a run of seats back to back, a table with sockets between each few (`n` seats a side); every other run's another colour */
export function seats(n: number, c: Mat, both = true): Item {
  const p = 0.62, w = n * p + 0.4, d = both ? 1.5 : 0.78;
  const at = (k: number): number => (k - (n - 1) / 2) * p;
  return {
    w, d, h: 0.88, solid: [{ x: 0, z: d / 2, w: n * p + 0.1, d: d - 0.1, h: 0.62 }],
    spots: Array.from({ length: n * (both ? 2 : 1) }, (_, k) => k < n ? { kind: "seat" as const, x: at(k), z: d - 0.28, yaw: 0 } : { kind: "seat" as const, x: at(k - n), z: 0.28, yaw: Math.PI }),
    draw: m => {
      m.box(0, 0.3, d / 2, w - 0.2, 0.06, 0.08, CHAR, { under: true });
      for (const x of [-w / 2 + 0.35, 0, w / 2 - 0.35]) { m.box(x, 0, d / 2, 0.07, 0.3, 0.07, CHAR); m.box(x, 0, d / 2, 0.08, 0.035, d - 0.25, CHAR); }
      for (const s of both ? [1, -1] : [1]) {
        const z = both ? d / 2 + s * 0.12 : 0.14, f = (q: number): number => z + s * q;
        for (let k = 0; k < n; k++) {
          const x = at(k), W = 0.55;
          if (m.lite) { m.box(x, 0.36, f(0.32), W, 0.1, 0.5, c); m.box(x, 0.46, f(0.03), W, 0.42, 0.07, c); }
          else { m.soft(x, 0.36, f(0.32), W, 0.12, 0.52, c, 0.04); m.soft(x, 0.46, f(0.05), W, 0.42, 0.1, c, 0.035); }
        }
        for (let k = 0; k <= n; k += 1) { const x = (k - n / 2) * p; m.box(x, 0.6, f(0.32), 0.05, 0.03, 0.42, STEEL, { under: true }); m.box(x, 0.36, f(0.5), 0.03, 0.24, 0.03, STEEL, { skip: "t" }); }
      }
    },
  };
}
/** where a phone's charged, standing: a slim table with sockets, a light over it */
export const charger = (): Item => ({ w: 2, d: 0.6, h: 1.1, solid: [{ x: 0, z: 0.3, w: 2, d: 0.5, h: 1.05 }], spots: [{ kind: "browse", x: -0.6, z: 1.0, yaw: Math.PI }, { kind: "browse", x: 0.6, z: 1.0, yaw: Math.PI }], draw: m => { m.box(0, 1.0, 0.3, 2, 0.06, 0.56, TIMBER, { under: true }); for (const s of [-1, 1]) m.box(s * 0.85, 0, 0.3, 0.08, 1, 0.4, CHAR); m.box(0, 1.06, 0.3, 1.5, 0.1, 0.1, CHAR); for (let k = 0; k < 6; k++) for (const s of [-1, 1]) m.box(-0.62 + k * 0.25, 1.085, 0.3 + s * 0.052, 0.07, 0.05, 0.006, k % 2 ? GLOW : WHITE); } });
/** a row of luggage trolleys pushed into one another, along x */
export const trolleys = (n: number): Item => ({ w: 0.95 + n * 0.24, d: 0.62, h: 1.05, solid: [{ x: 0, z: 0.31, w: 0.9 + n * 0.24, d: 0.6, h: 1 }], draw: m => { for (let k = 0; k < n; k++) m.at(-0.12 * (n - 1) + k * 0.24, 0, 0.31, Math.PI / 2, () => trolley(m)); } });
/** one luggage trolley, pushed towards +z: its handle at the back */
export function trolley(m: Mesher): void {
  for (const s of [-1, 1]) { m.bar([s * 0.26, 0.17, 0.42], [s * 0.2, 0.17, -0.42], 0.03, STEEL); m.bar([s * 0.24, 0.17, -0.4], [s * 0.24, 1.0, -0.52], 0.03, STEEL); m.box(s * 0.24, 0, -0.36, 0.035, 0.12, 0.12, BLACK); }
  m.box(0, 0, 0.36, 0.035, 0.12, 0.12, BLACK); m.box(0, 0.17, 0, 0.44, 0.02, 0.8, STEEL, { under: true }); m.bar([-0.26, 1.0, -0.52], [0.26, 1.0, -0.52], 0.045, TEAL); m.box(0, 0.72, -0.44, 0.44, 0.2, 0.1, STEEL); m.box(0, 0.45, -0.435, 0.46, 0.03, 0.02, STEEL);
}
export const bin3 = (): Item => ({ w: 1.2, d: 0.42, h: 1.05, draw: m => { for (let k = 0; k < 3; k++) { m.box((k - 1) * 0.4, 0, 0.21, 0.38, 1.0, 0.4, STEEL, { front: [CHAR, TEAL, OAK][k]! }); m.box((k - 1) * 0.4, 0.78, 0.415, 0.24, 0.1, 0.01, BLACK); } } });
/** a planter: a long stone trough with palms and leaves */
export const planter = (r: R, w: number): Item => { const a = plant(r, 2.6), b = plant(r, 1.5); return { w, d: 1.1, h: 3, solid: [{ x: 0, z: 0.55, w, d: 1.1, h: 0.62 }], draw: m => { m.box(0, 0, 0.55, w, 0.5, 1.1, mat("#cfc4b0", Layer.Marble, 0.5)); m.box(0, 0.5, 0.55, w - 0.12, 0.03, 0.98, mat("#5b4630", Layer.Plain)); for (let x = -w / 2 + 0.7, k = 0; x < w / 2 - 0.3; x += 1.25, k++) m.at(x, 0.4, k % 2 ? 0.3 : 0.15, k, () => (k % 2 ? b : a).draw(m)); } }; };
/** an information desk, round: two clerks inside it */
export const roundDesk = (c: Mat): Item => ({ w: 5, d: 5, h: 1.15, solid: [0, 1, 2, 3, 4, 5, 6, 7].map(k => { const a = k * Math.PI / 4; return { x: Math.sin(a) * 2.05, z: 2.5 + Math.cos(a) * 2.05, w: k % 2 ? 1.0 : k % 4 ? 0.7 : 1.75, d: k % 2 ? 1.0 : k % 4 ? 1.75 : 0.7, h: 1.12 }; }), spots: [{ kind: "desk", x: 0, z: 3.3, yaw: 0 }, { kind: "desk", x: 0, z: 1.7, yaw: Math.PI }, { kind: "counter", x: 0, z: 5.35, yaw: Math.PI }, { kind: "counter", x: 0, z: -0.35, yaw: 0 }], draw: m => {
  const n = m.lite ? 16 : 28;
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2, b = (k + 1) / n * Math.PI * 2, P = (t: number, q: number, y: number): number[] => [Math.sin(t) * q, y, 2.5 + Math.cos(t) * q];
    m.quad(P(a, 2.4, 0.1), P(b, 2.4, 0.1), P(b, 2.4, 1.05), P(a, 2.4, 1.05), c, [a * 2.4, 0, b * 2.4, 0, b * 2.4, 0.95, a * 2.4, 0.95]); m.quad(P(b, 1.75, 0), P(a, 1.75, 0), P(a, 1.75, 1.05), P(b, 1.75, 1.05), WHITE);
    m.quad(P(a, 2.5, 1.09), P(b, 2.5, 1.09), P(b, 1.7, 1.09), P(a, 1.7, 1.09), OAK); m.quad(P(a, 2.5, 1.03), P(b, 2.5, 1.03), P(b, 2.5, 1.09), P(a, 2.5, 1.09), OAK); m.quad(P(a, 2.36, 0), P(b, 2.36, 0), P(b, 2.36, 0.1), P(a, 2.36, 0.1), GLOW);
  }
} });
/** a lounge seat for two, low and round-backed */
export const settee = (c: Mat, w = 1.7): Item => ({ w, d: 0.9, h: 0.8, solid: [{ x: 0, z: 0.45, w, d: 0.88, h: 0.6 }], spots: [{ kind: "seat", x: -w / 4, z: 0.55, yaw: 0 }, { kind: "seat", x: w / 4, z: 0.55, yaw: 0 }], draw: m => { for (const s of [-1, 1]) for (const z of [0.12, 0.78]) m.cyl(s * (w / 2 - 0.12), 0, z, 0.015, 0.03, 0.16, 6, BRONZE, false); m.puff(0, 0.14, 0.48, w, 0.3, 0.86, c, 0.22); m.puff(0, 0.36, 0.13, w, 0.46, 0.24, c, 0.3); for (const s of [-1, 1]) m.puff(s * (w / 2 - 0.09), 0.3, 0.45, 0.18, 0.32, 0.8, c, 0.3); } });
/** the welcome: a Sadu-dressed corner with coffee pots on a brass tray, dates, an incense burner */
export const welcome = (): Item => ({ w: 2.6, d: 1.1, h: 1.9, solid: [{ x: 0, z: 0.5, w: 2.6, d: 1, h: 0.95 }], spots: [{ kind: "desk", x: 0, z: -0.45, yaw: 0 }, { kind: "browse", x: 0, z: 1.6, yaw: Math.PI }], draw: m => {
  m.box(0, 0, 0.5, 2.5, 0.86, 0.9, WALNUT, { front: SADU }); m.box(0, 0.86, 0.5, 2.62, 0.05, 1.02, OAK, { under: true }); m.cyl(-0.5, 0.91, 0.5, 0.36, 0.38, 0.02, 18, GOLD); dallah(m, -0.62, 0.93, 0.5); dallah(m, -0.36, 0.93, 0.42); for (let k = 0; k < 7; k++) m.cyl(-0.75 + (k % 4) * 0.13, 0.93, 0.68 + (k > 3 ? 0.1 : 0), 0.025, 0.035, 0.05, 8, WHITE); mabkhara(m, 0.95, 0.91, 0.5);
  m.cyl(0.35, 0.91, 0.5, 0.2, 0.26, 0.05, 14, GOLD); for (let k = 0; k < (m.lite ? 7 : 22); k++) { const a = k * 2.4, q = 0.19 * Math.sqrt(k / 22); m.ball(0.35 + Math.cos(a) * q, 0.955 + 0.05 * (1 - k / 22), 0.5 + Math.sin(a) * q, 0.028, mat(k % 3 ? "#4a2412" : "#6b3a1c", Layer.Plain, 0.5), 5); }
} });
/** things for children: a soft floor, arches, a little dhow to climb in */
export const playground = (): Item => ({ w: 9, d: 7, h: 2.2, solid: [{ x: -1.5, z: 2.6, w: 3.4, d: 1.3, h: 0.7 }, { x: 2.6, z: 4.6, w: 0.9, d: 0.9, h: 0.5 }, { x: 3.2, z: 1.6, w: 0.9, d: 0.9, h: 0.8 }], spots: [{ kind: "browse", x: 0.6, z: 5.2, yaw: 2.4 }, { kind: "browse", x: -3.4, z: 4.6, yaw: 1.2 }, { kind: "browse", x: 1.2, z: 1.8, yaw: -1.5 }], draw: m => {
  for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { const c = ["#3d8f96", "#e2b65a", "#d9765a", "#8fbf9a", "#e9e2d3"][(i * 3 + j * 2) % 5]!; m.quad([i - 4.5, 0.02, j + 1], [i - 3.5, 0.02, j + 1], [i - 3.5, 0.02, j], [i - 4.5, 0.02, j], mat(c, Layer.Weave)); }
  m.at(-1.5, 0, 2.6, 0, () => boat(m, 3.2, 0.9, 0.6, OAK, true));
  m.puff(2.6, 0, 4.6, 0.9, 0.5, 0.9, mat("#e2b65a", Layer.Weave), 0.5); m.puff(3.2, 0, 1.6, 0.9, 0.8, 0.9, mat("#3d8f96", Layer.Weave), 0.5);
} });
/** a dhow's hull along x, `L` long, with its mast and its slanted sail */
export function boat(m: Mesher, L: number, w: number, h: number, c: Mat, sail: boolean): void {
  const n = m.lite ? 8 : 16, half = (t: number): number => w / 2 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 0.9) / 1.12, 3)), 0.8), top = (t: number): number => h * (1 + 0.9 * Math.pow(Math.abs(t - 0.45) * 1.8, 2.2)), keel = (t: number): number => h * 0.55 * Math.pow(t, 6);
  for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
    const a = k / n, b = (k + 1) / n, X = (t: number): number => (t - 0.5) * L, wa = half(a), wb = half(b);
    for (const [p, q, f, g] of [[0, 0.55, 0.12, 0.8], [0.55, 1, 0.8, 1]] as const) {
      const Y = (t: number, u: number): number => keel(t) + (top(t) - keel(t)) * u, A = [X(a), Y(a, p), s * wa * f], B = [X(b), Y(b, p), s * wb * f], D = [X(b), Y(b, q), s * wb * g], E = [X(a), Y(a, q), s * wa * g];
      if (s > 0) m.quad(A, B, D, E, c); else m.quad(B, A, E, D, c);
    }
    const y = (t: number): number => top(t) - 0.001;
    m.bar([X(a), y(a), s * wa], [X(b), y(b), s * wb], 0.05 * Math.max(1, h), WALNUT);
    if (s > 0) m.quad([X(a), y(a) - h * 0.25, wa * 0.95], [X(b), y(b) - h * 0.25, wb * 0.95], [X(b), y(b) - h * 0.25, -wb * 0.95], [X(a), y(a) - h * 0.25, -wa * 0.95], OAK);
  }
  if (!sail) return;
  const H = L * 0.95;
  m.bar([L * 0.08, h * 0.4, 0], [L * 0.03, H, 0], 0.03 * L * 0.6, WALNUT); m.bar([L * 0.48, h * 1.6, 0], [-L * 0.34, H * 1.18, 0], 0.02 * L * 0.6, WALNUT);
  const q = 8;
  for (let k = 0; k < q; k++) { const a = k / q, b = (k + 1) / q, P = (t: number): number[] => [L * (0.48 - 0.82 * t), h * 1.6 + (H * 1.18 - h * 1.6) * t, 0], Q = (t: number): number[] => [-L * 0.42 + L * 0.08 * t, h * 1.5 + (H * 1.18 - h * 1.5) * t * t, w * 0.55 * Math.sin(Math.PI * t) + 0.02]; m.quad(P(a), P(b), Q(b), Q(a), mat("#efe6d2", Layer.Weave)); }
}
/** a string of great pearls hanging from the roof: `n` of them, down `h` */
export function pearls(m: Mesher, n: number, h: number, r: R): void {
  const c = mat("#f3efe6", Layer.Plain, 1, 0.12);
  for (let k = 0; k < n; k++) { const a = k * 2.39996, q = 3.6 * Math.sqrt((k + 0.5) / n), x = Math.cos(a) * q, z = Math.sin(a) * q, y = -h * (0.35 + 0.65 * r()), s = 0.1 + 0.2 * r() * r(); m.bar([x, 0, z], [x, y, z], 0.012, STEEL); m.ball(x, y, z, s, c, m.lite ? 7 : 10); }
}
/** a shop's front along x, `w` wide and `h` high, open in the middle: piers, a lit band for its name (signs) */
export function shopfront(m: Mesher, w: number, h: number, open: number, c: Mat): void {
  const s = (w - open) / 2;
  for (const q of [-1, 1]) { m.box(q * (w / 2 - s / 2), 0, 0, s, 0.4, 0.22, c); m.box(q * (w / 2 - 0.12), 0.4, 0, 0.24, h - 1.2, 0.24, c); m.box(q * (open / 2 + 0.05), 0.4, 0, 0.1, h - 1.2, 0.16, BRONZE); }
  m.box(0, h - 0.8, 0, w, 0.8, 0.3, c, { under: true }); m.box(0, h - 0.84, 0.05, w - 0.3, 0.04, 0.06, GLOW, { under: true });
}
/** an open lift's shaft front: steel doors in a stone frame */
export const liftFront = (c: Mat): Item => ({ w: 2.6, d: 0.4, h: 3, solid: [{ x: 0, z: 0.1, w: 2.6, d: 0.3, h: 3 }], draw: m => { m.box(0, 0, 0.1, 2.6, 2.9, 0.3, c); m.box(-0.47, 0.02, 0.26, 0.92, 2.15, 0.03, STEEL); m.box(0.47, 0.02, 0.26, 0.92, 2.15, 0.03, STEEL); m.box(1.15, 1.1, 0.26, 0.12, 0.2, 0.02, CHAR, { front: GLOW }); m.box(0, 2.35, 0.26, 0.5, 0.18, 0.02, CHAR, { front: mat("#e8962e", Layer.Plain, 0, 0.8) }); } });
/** a rail of glass with a timber top, along x */
export function railing(m: Mesher, w: number, y = 0): void {
  m.box(0, y, 0, w, 0.12, 0.12, STEEL); m.box(0, y + 1.06, 0, w, 0.06, 0.1, TIMBER, { under: true });
  for (let k = 0; k <= Math.round(w / 1.6); k++) m.box(-w / 2 + k * w / Math.max(1, Math.round(w / 1.6)), y + 0.12, 0, 0.03, 0.94, 0.05, STEEL);
}
