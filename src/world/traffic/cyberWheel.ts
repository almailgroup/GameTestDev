import { CarMesh, PART, type Look, type V3 } from "./carMesh";

/**
 * The Cybertruck's wheel, built (its model's is a few flat slabs): a 35-inch all-terrain tyre (blocks
 * across its tread and over its shoulders) on a dark alloy rim, under the flat aero cover with its
 * seven facets, the rim and the brake disc showing in the slots between them.
 *
 * Its own frame: the axle along x, its outside towards +x; `inside`, `outside` how far it reaches
 * each way from its middle.
 */

const TYRE: Look = { color: "#1a1b1d", part: PART.BAKED, gloss: 0.03 }, WALL: Look = { color: "#1f2022", part: PART.BAKED, gloss: 0.05 }, GROOVE: Look = { color: "#0f1011", part: PART.BAKED };
const RIM: Look = { color: "#5d6165", part: PART.CHROME, gloss: 0.6 }, COVER: Look = { color: "#2b2d30", part: PART.BAKED, gloss: 0.42 }, EDGE: Look = { color: "#1c1e20", part: PART.BAKED, gloss: 0.3 };
const DISC: Look = { color: "#6e7276", part: PART.CHROME, gloss: 0.5 }, DARK: Look = { color: "#0c0d0e", part: PART.BAKED };

/** how fine: steps round, tread blocks round, whether its slots go down to a brake disc */
const FINE = { rig: { round: 84, blocks: 28, deep: true }, near: { round: 42, blocks: 21, deep: true }, mid: { round: 18, blocks: 0, deep: false }, far: { round: 12, blocks: 0, deep: false } } as const;
export type CyberWheelLevel = keyof typeof FINE;

const at = (x: number, r: number, a: number): V3 => [x, Math.cos(a) * r, Math.sin(a) * r];

export function cyberWheel(level: CyberWheelLevel, R: number, outside: number, inside: number): CarMesh {
  const { round, blocks, deep } = FINE[level], m = new CarMesh(), TAU = Math.PI * 2;
  const rim = R * 0.655, w = (outside - inside) / 2, mid = (outside + inside) / 2, X = (u: number) => mid + u * w;
  /** rings of corners round the axle, [across (−1 … 1), radius] each, skinned outwards; `tall(k, i)`: how far a ring's corner stands out at that step round */
  const rings = (prof: readonly (readonly [number, number])[], look: (k: number, i: number) => Look, tall: (k: number, i: number) => number = () => 0) => {
    const P = prof.map(([u, r], k) => Array.from({ length: round }, (_, i): V3 => at(X(u), r + tall(k, i), (i / round) * TAU)));
    m.grid(P, look, { wrap: true, flip: true });
  };
  // ---- the tyre: from its outer bead over the wall, across the tread, down the inner wall
  if (level === "far") rings([[0.86, rim], [1, R * 0.87], [0.8, R], [-0.8, R], [-0.86, rim]], () => TYRE);
  else if (!blocks) rings([[0.86, rim], [0.98, R * 0.78], [0.97, R * 0.9], [0.78, R], [-0.78, R], [-0.97, R * 0.9], [-0.86, rim]], k => (k < 2 ? WALL : TYRE));
  else {
    const step = round / blocks, d = 0.014;
    // (the blocks: every other row of them half a step on; the shoulders' stand out over the wall)
    const up = (i: number, off: number) => (((i / step + off) % 1) < 0.62 ? 0 : -d);
    const prof = [[0.86, rim], [0.95, R * 0.75], [1, R * 0.83], [0.99, R * 0.91], [0.86, R * 0.985], [0.55, R], [0.5, R - d], [0.42, R], [0.05, R], [0, R - d], [-0.05, R], [-0.42, R], [-0.5, R - d], [-0.55, R], [-0.86, R * 0.985], [-0.98, R * 0.9], [-0.86, rim]] as const;
    rings(prof, (k, i) => (k < 2 ? WALL : k === 5 || k === 6 || k === 8 || k === 9 || k === 11 || k === 12 || up(i, k > 6 && k < 11 ? 0.5 : 0) < 0 ? GROOVE : TYRE), (k, i) => (k >= 3 && k <= 5 || k >= 13 && k <= 15 ? up(i, 0) * (k === 3 || k === 15 ? 0.7 : 1) : k === 7 || k === 8 || k === 10 || k === 11 ? up(i, 0.5) : 0));
  }
  // ---- the back, closed: no daylight through it
  const back = Array.from({ length: Math.min(round, 21) }, (_, i, a = Math.min(round, 21)) => at(X(-0.8), rim, (i / a) * TAU));
  m.cap(back, [-1, 0, 0], DARK);
  // ---- the rim's lip, and what's in the slots
  const face = X(0.8);
  if (level === "far") { m.cap(Array.from({ length: round }, (_, i) => at(X(0.86), rim, (i / round) * TAU)), [1, 0, 0], COVER); return m; }
  rings(deep ? [[0.62, rim * 0.93], [0.86, rim * 0.965], [0.88, rim * 1.005]] : [[0.45, rim * 0.95], [0.88, rim * 1.005]], () => RIM);
  if (deep) {
    if (level === "rig") rings([[-0.1, rim * 0.93], [0.62, rim * 0.93]], () => DARK);
    m.cap(Array.from({ length: 21 }, (_, i) => at(X(-0.1), rim * 0.95, (i / 21) * TAU)), [1, 0, 0], DARK);
    m.cap(Array.from({ length: 21 }, (_, i) => at(X(0), rim * 0.74, (i / 21) * TAU)), [1, 0, 0], DISC);
  } else m.cap(Array.from({ length: 14 }, (_, i) => at(X(0.45), rim * 0.95, (i / 14) * TAU)), [1, 0, 0], DARK);
  // ---- the cover: seven facets from the middle out over the lip, each a little proud at its spine
  const turn = TAU / 7, thick = 0.022, inR = rim * 0.27, outR = rim * 1.02;
  for (let k = 0; k < 7; k++) {
    const a = k * turn, f = (r: number, da: number, x = face): V3 => at(x, r, a + da);
    const A = f(inR, -turn * 0.5), B = f(outR * 0.72, -turn * 0.27), C = f(outR, -turn * 0.36), D = f(outR, turn * 0.36), E = f(outR * 0.72, turn * 0.27), G = f(inR, turn * 0.5);
    const O = f(inR, 0, face + 0.008), S = f(outR, 0, face + 0.002);
    m.look(COVER);
    m.tri(O, A, B); m.quad(O, B, C, S); m.quad(O, S, D, E); m.tri(O, E, G);
    m.look(EDGE);
    const down = (p: V3): V3 => [p[0] - thick, p[1], p[2]];
    for (const [p, q] of [[A, B], [B, C], [C, S], [S, D], [D, E], [E, G]] as const) m.quad(q, p, down(p), down(q));
  }
  // its middle: a plain seven-sided cap
  const cap = Array.from({ length: 7 }, (_, i) => at(face + 0.006, inR * 1.04, (i + 0.5) * turn));
  m.cap(cap, [1, 0, 0], COVER);
  m.look(EDGE);
  for (let i = 0; i < 7; i++) { const p = cap[i]!, q = cap[(i + 1) % 7]!; m.quad(q, p, [face - 0.004, p[1], p[2]], [face - 0.004, q[1], q[2]]); }
  return m;
}
