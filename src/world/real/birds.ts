/**
 * The birds that stand about real-size Kuwait's wild places, drawn with the Kit in a few dozen triangles
 * each: the waders of the Jahra Pools (greater flamingos, grey herons, white egrets, black-winged stilts,
 * the coots on the water) and the terns and gulls of Kubbar. Each stands with its feet at the frame's 0,
 * looking along +x; how it stands (feeding, asleep on one leg, looking about) is in its seed.
 */
import { rng, type Kit } from "../kit/Kit";
import { linear } from "./siteShapes";

type V3 = [number, number, number];

/** a bird's body: a smooth drop along +x from (x, y, 0), `len` long, `h` high, `w` wide, its tail end dropped by `sag`; `back` its colour above, `belly` below */
export function drop(k: Kit, x: number, y: number, len: number, h: number, w: number, sag: number, back: string, belly: string): void {
  const S: [number, number][] = [[-0.5, 0.02], [-0.3, 0.55], [0.02, 1], [0.32, 0.8], [0.5, 0.18]], N = 6;
  const P: number[] = [], C: number[] = [], Q: number[] = [], F: number[] = [], I: number[] = [], up = linear(back), dn = linear(belly);
  for (const [t, r] of S) for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2 + 0.5, ny = Math.cos(a), nz = Math.sin(a), c = ny > -0.2 ? up : dn;
    P.push(x + t * len, y + ny * h / 2 * r + (t < 0 ? t * 2 * sag : 0), nz * w / 2 * r);
    Q.push(t * 0.5, ny, nz); C.push(...c); F.push(0, 0);
  }
  for (let s = 0; s + 1 < S.length; s++) for (let i = 0; i < N; i++) {
    const a = s * N + i, b = s * N + (i + 1) % N, c = a + N, d = b + N;
    I.push(a, b, c, b, d, c);
  }
  k.mesh(P, Q, C, F, I);
}

/** a line of thin rods through points (a neck, a leg) */
function rods(k: Kit, pts: readonly V3[], t: number, col: string): void {
  for (let i = 0; i + 1 < pts.length; i++) k.beam(...pts[i]!, ...pts[i + 1]!, t, col);
}

export interface Wader {
  /** how high the belly is, m; the body's length */
  leg: number;
  body: number;
  /** the neck's reach, m, and its thickness */
  neck: number;
  thick: number;
  back: string;
  belly: string;
  neckCol: string;
  legCol: string;
  bill: string;
  /** the bill's length, m, and is it a flamingo's (bent down)? */
  billLen: number;
  bent?: boolean;
}
const FLAMINGO: Wader = { leg: 0.72, body: 0.62, neck: 0.72, thick: 0.055, back: "#f2c9c6", belly: "#f6dcd6", neckCol: "#f4d3cd", legCol: "#d8707c", bill: "#e58a94", billLen: 0.12, bent: true };
const YOUNG: Wader = { ...FLAMINGO, back: "#c9bdb2", belly: "#d8cfc4", neckCol: "#cfc4b8", legCol: "#6f6a66", bill: "#9a948c" };
const HERON: Wader = { leg: 0.42, body: 0.6, neck: 0.5, thick: 0.06, back: "#8a949c", belly: "#d4d6d4", neckCol: "#d9d9d4", legCol: "#8a7a52", bill: "#d9a441", billLen: 0.15 };
const EGRET: Wader = { leg: 0.36, body: 0.46, neck: 0.42, thick: 0.045, back: "#fbfbf8", belly: "#f4f4f0", neckCol: "#fbfbf8", legCol: "#26282a", bill: "#e0b13a", billLen: 0.11 };
const STILT: Wader = { leg: 0.22, body: 0.26, neck: 0.14, thick: 0.035, back: "#1d1f22", belly: "#f6f6f2", neckCol: "#f6f6f2", legCol: "#e0566a", bill: "#1a1a1a", billLen: 0.07 };
export const WADERS = { flamingo: FLAMINGO, young: YOUNG, heron: HERON, egret: EGRET, stilt: STILT } as const;

/** a wading bird; `far`: its body is drawn from farther off too (the big ones, seen across the water) */
export function wader(k: Kit, b: Wader, seed: number, far = true): void {
  const r = rng(seed * 7919 + 13), q = r(), L = b.body, y = b.leg + L * 0.22, chest = L * 0.42;
  k.lod(far ? 1 : 2);
  drop(k, 0, y, L, L * 0.46, L * 0.4, 0.1, b.back, b.belly);
  k.lod(2);
  if (b.bent) k.box(-L * 0.36, y - L * 0.06, 0, L * 0.3, L * 0.13, L * 0.3, "#d85c6c");
  // legs: one tucked up on a sleeper
  const step = (r() - 0.5) * 0.18;
  rods(k, [[0, y - 0.05, 0.05], [step, 0, 0.05]], b.thick * 0.55, b.legCol);
  if (q > 0.2) rods(k, [[0, y - 0.05, -0.05], [-step * 1.4, 0, -0.05]], b.thick * 0.55, b.legCol);
  const N = b.neck;
  let head: V3, dx = 1, dy = -0.12;
  if (q < 0.2) {
    // (asleep, the head laid back)
    head = [L * 0.05, y + L * 0.3, 0.02];
    rods(k, [[chest, y + L * 0.05, 0], [chest + N * 0.18, y + N * 0.3, 0], head], b.thick, b.neckCol);
    dx = -1; dy = -0.2;
  } else if (q < 0.62 && b.neck > 0.3) {
    // (feeding: the head down at the water)
    head = [chest + N * 0.5, 0.16, 0];
    rods(k, [[chest, y + L * 0.04, 0], [chest + N * 0.32, y + N * 0.12, 0], [chest + N * 0.48, y - N * 0.35, 0], head], b.thick, b.neckCol);
    dx = b.bent ? -0.4 : 0.6; dy = -0.8;
  } else {
    const up = 0.8 + r() * 0.2;
    head = [chest + N * 0.3, y + N * up, 0];
    rods(k, [[chest, y + L * 0.04, 0], [chest + N * 0.3, y + N * 0.28, 0], [chest + N * 0.12, y + N * up * 0.7, 0], head], b.thick, b.neckCol);
  }
  k.box(head[0], head[1] - b.thick * 0.7, 0, b.thick * 2, b.thick * 1.5, b.thick * 1.3, b.neckCol);
  const tip: V3 = [head[0] + dx * (b.thick + b.billLen * 0.7), head[1] + dy * b.billLen * 0.8, head[2]];
  rods(k, [head, tip], b.thick * 0.5, b.bill);
  if (b.bent) rods(k, [tip, [tip[0] + dx * 0.02, tip[1] - 0.06, tip[2]]], b.thick * 0.5, "#23211f");
}

/** a coot (or a duck: `duck`) sitting on the water, the water's face at the frame's 0 */
export function coot(k: Kit, seed: number, duck = false): void {
  const r = rng(seed * 3571 + 5), hen = r() < 0.4, back = duck ? hen ? "#8a7355" : "#b9b6ae" : "#24272b", belly = duck ? "#8f7c62" : "#1b1d20";
  k.lod(2);
  drop(k, 0, 0.05, 0.4, 0.2, 0.2, -0.05, back, belly);
  rods(k, [[0.15, 0.08, 0], [0.2, 0.22, 0]], 0.07, duck && !hen ? "#2f5a3c" : back);
  k.box(0.21, 0.19, 0, 0.1, 0.08, 0.07, duck && !hen ? "#2f5a3c" : back);
  k.box(0.28, 0.2, 0, 0.07, 0.03, 0.03, duck ? "#c9a24a" : "#f4f2ea");
}

/** a tern (a black cap, a red bill, short legs, a forked tail) or a gull, standing on the sand */
export function tern(k: Kit, seed: number, gull = false): void {
  const r = rng(seed * 104729 + 3), z = gull ? 1.45 : 1, grey = gull ? "#a9b0b5" : "#c3c9cd";
  k.place(0, 0, 0, 0, () => {
    k.lod(2);
    drop(k, 0, 0.16, 0.34, 0.14, 0.13, 0.02, grey, "#fbfbf8");
    k.box(0.02, 0, 0.03, 0.015, 0.1, 0.015, gull ? "#d9b04a" : "#d2482f");
    k.box(-0.01, 0, -0.03, 0.015, 0.1, 0.015, gull ? "#d9b04a" : "#d2482f");
    k.tri([-0.12, 0.17, 0.03], [-0.34, 0.15, 0.03], [-0.12, 0.17, -0.03], gull ? "#2b2d30" : "#eef0f0", { both: true });
    const h = 0.25 + r() * 0.03;
    rods(k, [[0.13, 0.18, 0], [0.17, h, 0]], 0.055, "#fbfbf8");
    k.box(0.18, h - 0.03, 0, 0.09, 0.05, 0.06, "#fbfbf8");
    if (!gull) k.box(0.17, h + 0.015, 0, 0.1, 0.022, 0.062, "#17181a");
    rods(k, [[0.22, h, 0], [0.31, h - 0.02, 0]], 0.02, gull ? "#d9a63a" : "#d8462c");
  }, z);
}
