import { CarMesh, PART, type LampSpot, type Look, type V3 } from "./carMesh";
import type { Lod } from "./carBody";

/**
 * The open vehicles (no body to loft: carDesigns.ts has the closed ones), made of rounded parts at
 * the same four levels of detail as the cars: the food-delivery scooter with its insulated box, the
 * winter camps' quad bikes and the side-by-side dune buggies, each with its rider (or `empty`).
 * The same frame as every vehicle (front +z, +x its left, the wheels on y = 0); their wheels are
 * drawn apart (wheels.ts), where vehicles.ts lists them.
 */
export interface OpenShape { key: string; paint: string; lods: CarMesh[] }

const TRIM = "#232427", DARK = "#2a2c30", RUBBER = "#18191b", CHROME = "#b9bec2";
const lens = (color: string, part: number, gloss = 0.85): Look => ({ color, part: part as Look["part"], gloss });

/** how finely round things are made at each level */
const SEG = [12, 8, 6, 4];
const K = (lod: Lod) => (lod === 0 ? 2 : 1);

/** A rounded block (as `CarMesh.rbox`), plainer further off: a plain box (unless it is turned: then its rounding in one step). */
function rb(m: CarMesh, lod: Lod, c: V3, h: V3, r: number, l: Look, o: { yaw?: number; pitch?: number; roll?: number; k?: number } = {}): void {
  if (lod >= 2 && !o.pitch && !o.yaw && !o.roll) { m.box(c, h, l); return; }
  m.rbox(c, h, r, l, lod >= 2 ? { ...o, k: 1 } : o);
}

/** A ball (a head, a helmet): centre, radii across, up and along. */
function ball(m: CarMesh, c: V3, r: V3, l: Look, lod: Lod): void {
  const n = lod === 0 ? 5 : lod === 1 ? 4 : 3, v0 = m.vertCount, prof: [number, number][] = [];
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI; prof.push([Math.max(1e-4, Math.cos(a)), Math.sin(a)]); }
  m.lathe([0, 0, 0], [0, 1, 0], prof, SEG[lod]!, l);
  for (let i = v0; i < m.vertCount; i++) {
    const x = m.pos[i * 3]!, y = m.pos[i * 3 + 1]!, z = m.pos[i * 3 + 2]!;
    m.pos[i * 3] = c[0] + x * r[0]; m.pos[i * 3 + 1] = c[1] + y * r[1]; m.pos[i * 3 + 2] = c[2] + z * r[2];
    const nx = m.nor[i * 3]! / r[0], ny = m.nor[i * 3 + 1]! / r[1], nz = m.nor[i * 3 + 2]! / r[2], k = Math.hypot(nx, ny, nz) || 1;
    m.nor[i * 3] = nx / k; m.nor[i * 3 + 1] = ny / k; m.nor[i * 3 + 2] = nz / k;
  }
}

/** a lamp: a small rounded lens facing `dir` (z ±1), and its glow */
function lamp(m: CarMesh, p: V3, h: V3, color: string, part: number, dir: 1 | -1, size: number, lod: Lod): void {
  rb(m, lod, p, h, Math.min(h[0], h[1], h[2]) * 0.9, lens(color, part), { k: 1 });
  m.lamps.push({ p: [p[0], p[1], p[2] + dir * (h[2] + 0.01)], dir: [0, 0, dir], size, part: part as LampSpot["part"] });
}

/**
 * Someone sitting astride or in a seat: hips at (x, y, z), hands on the bars or the wheel at (±hx,
 * hy, hz), feet at (±fx, fy, fz); a helmet, or (`wrap`) a ghutra wound round against the dust.
 */
function rider(m: CarMesh, lod: Lod, o: { x?: number; y: number; z: number; jacket: string; head: string; hx: number; hy: number; hz: number; fx: number; fy: number; fz: number; wrap?: boolean }): void {
  const x = o.x ?? 0, j: Look = { color: o.jacket }, legs: Look = { color: "#3a3f47" }, seg = lod === 0 ? 8 : lod === 1 ? 6 : 4;
  // the torso, leaning a little forward, and the hips on the seat
  rb(m, lod, [x, o.y + 0.3, o.z + 0.03], [0.19, 0.27, 0.12], 0.08, j, { k: K(lod), pitch: 0.15 });
  rb(m, lod, [x, o.y + 0.04, o.z], [0.17, 0.08, 0.14], 0.06, legs, { k: 1 });
  // the head: a helmet with its dark visor, or a wrapped ghutra over a face
  const hc: V3 = [x, o.y + 0.75, o.z + 0.08];
  if (o.wrap) {
    ball(m, [hc[0], hc[1] - 0.02, hc[2] + 0.02], [0.1, 0.12, 0.11], { color: "#b8865f" }, lod);
    ball(m, [hc[0], hc[1] + 0.03, hc[2] - 0.01], [0.125, 0.12, 0.125], { color: o.head }, lod);
  } else {
    ball(m, hc, [0.14, 0.15, 0.15], { color: o.head, gloss: 0.6 }, lod);
    if (lod < 3) rb(m, lod, [x, hc[1] - 0.005, hc[2] + 0.115], [0.095, 0.045, 0.04], 0.035, { color: "#101418", part: PART.GLASS }, { k: 1, pitch: -0.2 });
  }
  if (lod === 3) return;
  for (const s of [1, -1]) {
    // the arms to the bars, the legs bent to the feet
    const sh: V3 = [x + s * 0.2, o.y + 0.5, o.z + 0.06], hand: V3 = [x + s * o.hx, o.hy, o.hz];
    const el: V3 = [(sh[0] + hand[0]) / 2 + s * 0.06, (sh[1] + hand[1]) / 2 - 0.08, (sh[2] + hand[2]) / 2];
    m.tube([sh, el, hand], 0.05, j, seg);
    if (lod < 2) ball(m, hand, [0.045, 0.045, 0.045], { color: "#3b2f27" }, lod);
    const hip: V3 = [x + s * 0.1, o.y + 0.04, o.z + 0.06], foot: V3 = [x + s * o.fx, o.fy + 0.05, o.fz];
    const knee: V3 = [x + s * (o.fx + 0.04), Math.max(hip[1], foot[1]) + 0.12, (hip[2] + foot[2]) / 2 + 0.14];
    m.tube([hip, knee, foot], 0.07, legs, seg);
    if (lod < 2) rb(m, lod, [foot[0], foot[1] - 0.02, foot[2] + 0.04], [0.05, 0.035, 0.11], 0.03, { color: "#1c1d20" }, { k: 1 });
  }
}

const BOX_COLOUR = ["#d0241f", "#f07a12", "#1f9a52", "#f2c414"];

/** The food-delivery scooter: a step-through in white or black, a rider in the company's colours, the big insulated box behind. */
function scooter(m: CarMesh, variant: number, lod: Lod, empty: boolean): void {
  const c = BOX_COLOUR[variant % 4]!, body: Look = { color: variant % 2 ? "#2a2c30" : "#e4e2dc", part: PART.PAINT }, k = K(lod), seg = SEG[lod]!;
  // the fork and the steering column, the front mudguard
  m.tube([[0, 0.24, 0.66], [0, 0.62, 0.58], [0, 1.0, 0.5]], 0.03, { color: CHROME, part: PART.CHROME }, lod === 0 ? 8 : 4);
  rb(m, lod, [0, 0.52, 0.67], [0.07, 0.03, 0.2], 0.025, body, { k: 1, pitch: 0.2 });
  // the leg shield, the footboard, the body under the seat and the seat
  rb(m, lod, [0, 0.68, 0.52], [0.19, 0.34, 0.05], 0.05, body, { k, pitch: -0.25 });
  rb(m, lod, [0, 0.3, 0.03], [0.17, 0.04, 0.36], 0.03, { color: TRIM }, { k: 1 });
  rb(m, lod, [0, 0.56, -0.5], [0.17, 0.22, 0.42], lod < 2 ? 0.13 : 0.08, body, { k });
  rb(m, lod, [0, 0.8, -0.38], [0.14, 0.04, 0.3], 0.035, { color: "#16171a" }, { k: 1 });
  // the handlebars with their grips, the headlamp on the column, the tail lamp
  m.tube([[-0.32, 1.04, 0.47], [0, 1.02, 0.5], [0.32, 1.04, 0.47]], 0.018, { color: DARK }, lod === 0 ? 6 : 4);
  rb(m, lod, [0, 1.0, 0.53], [0.1, 0.06, 0.07], 0.04, body, { k: 1 });
  lamp(m, [0, 0.92, 0.62], [0.06, 0.05, 0.03], "#f6f4ec", PART.HEAD, 1, 0.28, lod);
  lamp(m, [0, 0.64, -0.94], [0.07, 0.035, 0.02], "#8a0d10", PART.TAIL, -1, 0.22, lod);
  if (lod < 2) {
    for (const s of [1, -1]) {
      m.tube([[s * 0.32, 1.04, 0.47], [s * 0.4, 1.04, 0.46]], 0.024, { color: RUBBER }, 6);
      m.tube([[s * 0.2, 1.03, 0.48], [s * 0.27, 1.25, 0.47]], 0.008, { color: DARK }, 4);
      rb(m, lod, [s * 0.28, 1.27, 0.47], [0.045, 0.03, 0.01], 0.01, { color: "#9fb0bd", part: PART.CHROME, gloss: 0.98 }, { k: 1 });
    }
    m.lathe([0, 0.2, -0.25], [1, 0, 0], [[0.05, -0.05], [0.05, 0.05]], seg, { color: "#5a5e62", gloss: 0.4 });
  }
  // the box on its rack, its lid, its band of colour
  rb(m, lod, [0, 0.82, -0.84], [0.06, 0.02, 0.18], 0.01, { color: DARK }, { k: 1 });
  rb(m, lod, [0, 1.08, -0.84], [0.27, 0.25, 0.25], 0.035, { color: c }, { k });
  rb(m, lod, [0, 1.34, -0.84], [0.275, 0.025, 0.26], 0.02, { color: "#f3f1ea" }, { k: 1 });
  if (lod < 2) for (const s of [1, -1]) m.panel([s * 0.272, 1.06, -0.84], [0, 0, s], [0, 1, 0], 0.16, 0.08, 0.03, { color: "#f3f1ea" }, 2);
  if (!empty) rider(m, lod, { y: 0.8, z: -0.22, jacket: c, head: variant % 2 ? "#e9e7e0" : "#26282c", hx: 0.29, hy: 1.06, hz: 0.45, fx: 0.15, fy: 0.33, fz: 0.22 });
}

const TOY = ["#c8201e", "#f0c020", "#2456a8"];

/** The quad bike of the winter camps: its fenders and racks, the seat over the tank, a rider in a ghutra. */
function quad(m: CarMesh, variant: number, lod: Lod, empty: boolean): void {
  const c: Look = { color: TOY[variant % 3]!, part: PART.PAINT }, k = K(lod), dark: Look = { color: DARK };
  // the frame and the swing arm, the engine under the seat
  rb(m, lod, [0, 0.36, 0], [0.2, 0.13, 0.72], 0.06, { color: TRIM }, { k: 1 });
  rb(m, lod, [0, 0.5, -0.05], [0.17, 0.12, 0.22], 0.05, { color: "#55595d", gloss: 0.4 }, { k: 1 });
  // the fenders over the wheels, front and back, rounded down over them
  for (const z of [0.62, -0.58]) {
    rb(m, lod, [0, 0.62, z], [0.52, 0.06, 0.33], lod < 2 ? 0.06 : 0.03, c, { k });
    if (lod < 3) for (const s of [1, -1]) rb(m, lod, [s * 0.44, 0.55, z + Math.sign(z) * 0.28], [0.15, 0.09, 0.04], 0.03, c, { k: 1, pitch: Math.sign(z) * 0.5 });
  }
  // the tank and the seat on it
  rb(m, lod, [0, 0.78, 0.2], [0.21, 0.15, 0.24], 0.1, c, { k });
  rb(m, lod, [0, 0.8, -0.3], [0.17, 0.07, 0.34], 0.05, { color: "#1f1f22" }, { k: 1 });
  // the racks of tube, front and back; the bars; the lamps in the front fender, the tail lamp
  if (lod < 3) for (const [z, w] of [[0.6, 0.42], [-0.62, 0.46]] as const) {
    m.tube([[-w, 0.72, z - 0.22], [-w, 0.72, z + 0.22], [w, 0.72, z + 0.22], [w, 0.72, z - 0.22], [-w, 0.72, z - 0.22]], 0.016, dark, 4);
    if (lod === 0) for (let i = -1; i <= 1; i++) m.tube([[i * w * 0.5, 0.72, z - 0.22], [i * w * 0.5, 0.72, z + 0.22]], 0.012, dark, 4);
  }
  m.tube([[0, 0.86, 0.38], [0, 1.08, 0.24]], 0.025, dark, lod === 0 ? 6 : 4);
  m.tube([[-0.38, 1.12, 0.2], [0, 1.08, 0.24], [0.38, 1.12, 0.2]], 0.02, dark, lod === 0 ? 6 : 4);
  if (lod < 2) for (const s of [1, -1]) m.tube([[s * 0.38, 1.12, 0.2], [s * 0.46, 1.12, 0.19]], 0.026, { color: RUBBER }, 6);
  for (const s of [1, -1]) lamp(m, [s * 0.18, 0.66, 0.93], [0.07, 0.04, 0.02], "#f6f4ec", PART.HEAD, 1, 0.26, lod);
  lamp(m, [0, 0.6, -0.92], [0.08, 0.03, 0.02], "#8a0d10", PART.TAIL, -1, 0.2, lod);
  // the bumper bar in front
  if (lod < 3) m.tube([[-0.3, 0.45, 0.96], [0, 0.42, 1.0], [0.3, 0.45, 0.96]], 0.025, dark, 4);
  if (!empty) {
    rider(m, lod, { y: 0.84, z: -0.3, jacket: "#e9e6dc", head: "#eeeae0", hx: 0.36, hy: 1.12, hz: 0.2, fx: 0.32, fy: 0.42, fz: 0.08, wrap: true });
    if (lod < 3) rb(m, lod, [0, 1.66, -0.26], [0.13, 0.03, 0.14], 0.02, { color: "#b8322c" }, { k: 1 });
  }
}

/** The side-by-side dune buggy: long-travel wheels, a roll cage, its two seats, a whip with a flag and a light on it. */
function buggy(m: CarMesh, variant: number, lod: Lod, empty: boolean): void {
  const col = ["#c8201e", "#7fbf2a", "#f1efe8"][variant % 3]!, c: Look = { color: col, part: PART.PAINT }, k = K(lod);
  const tube: Look = { color: "#2a2c30", gloss: 0.3 }, seg = lod === 0 ? 8 : lod === 1 ? 6 : 4;
  // the tub: the floor pan, the nose over the front wheels, the back over the engine
  rb(m, lod, [0, 0.5, -0.25], [0.6, 0.12, 0.75], 0.05, { color: TRIM }, { k: 1 });
  rb(m, lod, [0, 0.74, 1.05], [0.56, 0.18, 0.46], lod < 2 ? 0.12 : 0.06, c, { k, pitch: 0.12 });
  rb(m, lod, [0, 0.78, -1.22], [0.56, 0.2, 0.32], lod < 2 ? 0.1 : 0.05, c, { k });
  // the side panels between them, the dash
  for (const s of [1, -1]) rb(m, lod, [s * 0.6, 0.66, -0.25], [0.025, 0.16, 0.62], 0.02, c, { k: 1 });
  rb(m, lod, [0, 0.88, 0.55], [0.52, 0.1, 0.08], 0.04, { color: "#1f1f22" }, { k: 1 });
  // the seats
  for (const s of [1, -1]) {
    rb(m, lod, [s * 0.28, 0.7, -0.45], [0.2, 0.06, 0.2], 0.05, { color: "#1f1f22" }, { k: 1 });
    rb(m, lod, [s * 0.28, 1.0, -0.66], [0.2, 0.28, 0.06], 0.06, { color: "#1f1f22" }, { k: 1, pitch: -0.15 });
  }
  // the cage: the screen pillars, the roof rails, the back stays, the cross bars; its roof
  const cage: V3[][] = [];
  for (const s of [1, -1]) cage.push([[s * 0.58, 0.9, 0.5], [s * 0.54, 1.8, 0.08], [s * 0.54, 1.8, -0.82], [s * 0.58, 0.96, -1.2]]);
  cage.push([[-0.54, 1.8, 0.08], [0.54, 1.8, 0.08]], [[-0.54, 1.8, -0.82], [0.54, 1.8, -0.82]], [[-0.58, 1.2, -0.95], [0.58, 1.2, -0.95]]);
  for (const p of cage) m.tube(p, 0.032, tube, seg);
  rb(m, lod, [0, 1.84, -0.37], [0.56, 0.012, 0.47], 0.01, c, { k: 1 });
  // the wheel on its column, the lamps, the tail lamps
  if (lod < 3) {
    m.tube([[0.28, 0.85, 0.5], [0.28, 1.0, 0.25]], 0.02, tube, 4);
    m.lathe([0.28, 1.02, 0.22], [0, 0.6, -0.8], [[0.16, -0.015], [0.18, 0], [0.16, 0.015]], lod === 0 ? 14 : 8, { color: RUBBER });
  }
  for (const s of [1, -1]) lamp(m, [s * 0.32, 0.72, 1.5], [0.1, 0.05, 0.02], "#f6f4ec", PART.HEAD, 1, 0.3, lod);
  for (const s of [1, -1]) lamp(m, [s * 0.36, 0.84, -1.55], [0.07, 0.04, 0.02], "#8a0d10", PART.TAIL, -1, 0.22, lod);
  if (lod < 3) m.tube([[-0.6, 0.55, 1.56], [0, 0.52, 1.6], [0.6, 0.55, 1.56]], 0.035, tube, 4);
  // the whip: a lit pole and its flag
  if (lod < 3) {
    m.tube([[-0.5, 1.0, -1.05], [-0.5, 3.0, -1.14]], 0.018, lens("#ff5a36", PART.SIGN, 0.4), 4);
    m.look({ color: "#1e8a4c" });
    m.tri([-0.5, 3.0, -1.14], [-0.5, 2.7, -1.14], [-0.5, 2.85, -1.52]);
    m.tri([-0.5, 3.0, -1.14], [-0.5, 2.85, -1.52], [-0.5, 2.7, -1.14]);
  }
  if (!empty) rider(m, lod, { x: 0.28, y: 0.74, z: -0.45, jacket: "#e9e6dc", head: col === "#f1efe8" ? "#2456a8" : "#f1efe8", hx: 0.12, hy: 1.02, hz: 0.24, fx: 0.12, fy: 0.5, fz: 0.75 });
}

const BUILD: Record<string, { paint: (v: number) => string; build: (m: CarMesh, v: number, lod: Lod, empty: boolean) => void }> = {
  scooter: { paint: v => (v % 2 ? "#2a2c30" : "#e4e2dc"), build: scooter },
  quad: { paint: v => TOY[v % 3]!, build: quad },
  buggy: { paint: v => ["#c8201e", "#7fbf2a", "#f1efe8"][v % 3]!, build: buggy },
};

/** An open vehicle's shapes at the four levels of detail, or null for a kind that isn't one. */
export function openShape(kind: string, variant: number, empty: boolean): OpenShape | null {
  const b = BUILD[kind];
  if (!b) return null;
  const lods = ([0, 1, 2, 3] as Lod[]).map(l => { const m = new CarMesh(); b.build(m, variant, l, empty); return m; });
  return { key: `${kind}/${variant}/${empty ? 0 : 1}`, paint: b.paint(variant), lods };
}
