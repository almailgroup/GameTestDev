/**
 * Kuwait's roadside signs and speed cameras as things you could walk up to (signMesh.ts's `Part`s): each
 * made once, close (`near`: the folded rims, the channels across a plate's back, its clamps and bolts,
 * the truss's walkway and lamps) and plain (the same outline, sizes and colours, without what's under a
 * pixel from the distance it's shown at).
 *
 * How they're made is from photographs of the real ones: aluminium plates with a folded edge, on
 * galvanised tubes with a cap, set in concrete; the overhead signs on white lattice gantries, or on a
 * tube with two arms where only the right-hand lanes have one; panels of aluminium planks, blue for the
 * country's ordinary roads and green for its motorways; the speed cameras a tall round-ended head
 * behind black glass, on a slim square column by the city's roads and on a galvanised pole by the
 * motorways.
 */
import type { RoadSignShape } from "../../kit/roadSigns";
import { inset, Kind, PartMaker, rounded, type Look, type Part, type V2, type V3 } from "./signMesh";
import { SIGN_ART, SIGN_FIELDS, type SignId } from "./signArt";

const ZINC: Look = { col: "#a3a8ab", rough: 0.5, metal: 0.62 };
const ALU: Look = { col: "#b4b8ba", rough: 0.4, metal: 0.72 };
const STEEL: Look = { col: "#8b9195", rough: 0.42, metal: 0.7 };
const CONC: Look = { col: "#b3aa9a", rough: 0.95 };
const WHITE: Look = { col: "#d9dad6", rough: 0.5 };
const DARK: Look = { col: "#24272a", rough: 0.6 };

/** the retroreflective sheeting's own colours */
export const SHEET = { blue: "#084da6", green: "#00795a", yellow: "#f0b400", black: "#101113", white: "#f2f2ec" } as const;
const faceLook = (col: string, kind: number): Look => ({ col, rough: 0.38, kind });

/** the overhead signs: their panels' foot over the road, their height, how far apart, m */
export const PANEL = { y: 6.0, h: 3.0, gap: 0.3, most: 6.2 } as const;
/** the street name plates */
export const NAME = { w: 1.2, h: 0.4, y: 2.42, out: 0.09 } as const;
/** the plate under a limit sign before a camera */
export const NOTE = { w: 0.9, h: 0.42 } as const;

/** a sign's outline, anticlockwise from its front, its foot at y = 0 */
export function outlineOf(shape: RoadSignShape, w: number, h: number, near: boolean): V2[] {
  const a = w / 2;
  switch (shape) {
    case "round": { const n = near ? 32 : 16; return Array.from({ length: n }, (_, i) => { const t = i / n * Math.PI * 2; return [Math.cos(t) * a, h / 2 + Math.sin(t) * h / 2] as V2; }); }
    case "octagon": { const r = 1 / Math.cos(Math.PI / 8); return Array.from({ length: 8 }, (_, i) => { const t = (i + 0.5) / 8 * Math.PI * 2; return [Math.cos(t) * a * r, h / 2 + Math.sin(t) * h / 2 * r] as V2; }); }
    // (the drawn triangle's own rounded points: its box is the picture's)
    case "triangle": return tri(w, h, near).map(([x, y]) => [x, y] as V2);
    case "give-way": return tri(w, h, near).map(([x, y]) => [-x, h - y] as V2);
    case "rect": return rounded([[-a, 0], [a, 0], [a, h], [-a, h]], Math.min(w, h) * 0.05, near ? 4 : 1);
  }
}
/** a triangle with points rounded by r that fills a box w × h, its foot at 0 */
function tri(w: number, h: number, near: boolean): V2[] {
  const r = w * 0.058, base = w + 2 * r * (Math.sqrt(3) - 1), high = h + r;
  return rounded([[-base / 2, 0], [base / 2, 0], [0, high]], r, near ? 6 : 2);
}

const uvIn = (id: SignId, w: number, h: number) => { const s = SIGN_ART[id]; return (x: number, y: number): V2 => [(s.x + (x / w + 0.5) * s.pw) / SIGN_FIELDS.w, 1 - (s.y + (1 - y / h) * s.ph) / SIGN_FIELDS.h]; };
const whole = (w: number, h: number) => (x: number, y: number): V2 => [x / w + 0.5, y / h];

/**
 * A plate of sheet aluminium, its foot at y = 0 and its face at z = 0: a rounded lip round the face, the
 * edge folded back, and behind, the hollow of its back with two channels across it.
 */
function plate(m: PartMaker, out: V2[], h: number, near: boolean, face: Look, at: (x: number, y: number) => V2, slot = 255, deep = 0.024): void {
  if (!near) {
    m.sheet(out, 0, face, false, at, slot);
    m.sheet(out, -deep, ALU, true);
    m.band(out, 0, 0, -deep, 0, ALU);
    return;
  }
  const lip = 0.0025;
  m.sheet(inset(out, lip), 0, face, false, at, slot);
  m.band(out, 0, lip, -lip, 0, ALU);
  m.band(out, -lip, 0, -deep, 0, ALU);
  m.band(out, -deep, 0, -deep, 0.014, ALU);
  m.band(out, -0.004, 0.014, -deep, 0.014, ALU, true);
  m.sheet(inset(out, 0.014), -0.004, ALU, true);
  void h;
}

/** how wide an outline is at a height */
function wideAt(out: readonly V2[], y: number): number {
  let lo = 0, hi = 0;
  out.forEach((p, i) => { const q = out[(i + 1) % out.length]!; if ((p[1] > y) !== (q[1] > y)) { const x = p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]); lo = Math.min(lo, x); hi = Math.max(hi, x); } });
  return hi - lo;
}

/** the channels across a plate's back and the clamps that hold them to a tube of radius r whose axis is `back` behind the face */
function mount(m: PartMaker, out: V2[], y0: number, h: number, r: number, back: number): void {
  for (const f of h < 0.35 ? [0.5] : [0.24, 0.76]) {
    const y = y0 + h * f, w = Math.max(0.16, wideAt(out, h * f) * 0.84), z = -0.026;
    // (a channel: its web to the plate, two flanges back)
    m.box(0, y - 0.021, z, w, 0.042, 0.005, ALU);
    for (const s of [-1, 1]) m.box(0, y + s * 0.019 - 0.002, z - 0.011, w, 0.004, 0.018, ALU);
    // (the band round the tube, its ears, its bolts)
    m.in(0, 0, -back, 0, () => {
      m.tube(0, y - 0.02, 0, r + 0.005, r + 0.005, 0.04, 14, STEEL, { caps: 2 });
      for (const s of [-1, 1]) {
        m.box(s * (r + 0.018), y - 0.02, r * 0.5, 0.03, 0.04, 0.012, STEEL);
        m.tube(s * (r + 0.02), y, r * 0.5 - 0.016, 0.0085, 0.0085, 0.03, 6, STEEL, { axis: "z", caps: 2 });
      }
    });
  }
}

/** a round galvanised post `h` high: its cap, its collar, and its concrete in the ground (deep enough for a verge that falls away) */
function tubePost(m: PartMaker, r: number, h: number, near: boolean, foot = 0.17): void {
  m.tube(0, -0.6, 0, r, r, 0.6 + h, near ? 14 : 6, ZINC, { caps: near ? 0 : 1 });
  if (!near) return;
  m.tube(0, h - 0.03, 0, r + 0.004, r + 0.004, 0.034, 14, DARK, { caps: 0 });
  m.dome(0, h + 0.004, 0, r + 0.004, 0.018, 14, DARK);
  m.tube(0, -0.6, 0, foot, foot, 0.615, 12, CONC, { caps: 0 });
  m.tube(0, 0.015, 0, foot, r, 0.022, 12, CONC, { caps: 0 });
}

/** `signs` on a post, top down, facing +z: the lowest one's foot `clear` m up; `note`: a lettered plate under them (its slot 0) */
export function postPart(signs: readonly SignId[], scale: number, clear: number, near: boolean, note = false): Part {
  const m = new PartMaker(), r = scale > 1.2 ? 0.0445 : 0.038, back = r + 0.036, gap = 0.05;
  const hs = signs.map(id => SIGN_ART[id].h * scale), nh = NOTE.h * scale;
  let y = clear + hs.reduce((a, b) => a + b, 0) + gap * (signs.length - 1) + (note ? nh + gap : 0);
  tubePost(m, r, y - 0.06, near);
  const hang = (out: V2[], h: number, face: Look, at: (x: number, y: number) => V2, slot = 255) => {
    y -= h;
    m.in(0, y, back, 0, () => {
      plate(m, out, h, near, face, at, slot);
      if (near) mount(m, out, 0, h, r, back);
      else m.box(0, h * 0.2, -0.024 - (back - r - 0.024) / 2, 0.1, h * 0.6, back - r - 0.02, STEEL);
    });
    y -= gap;
  };
  signs.forEach((id, i) => {
    const s = SIGN_ART[id], w = s.w * scale, h = hs[i]!;
    hang(outlineOf(s.shape, w, h, near), h, faceLook(s.ground ? SHEET[s.ground] : SHEET.black, id === "warn-signals" ? Kind.FieldGreen : Kind.Field), uvIn(id, w, h));
  });
  if (note) { const w = NOTE.w * scale; hang(outlineOf("rect", w, nh, near), nh, faceLook(SHEET.blue, Kind.Letter), whole(w, nh), 0); }
  return m.done();
}

/** a street name plate flagged out along +x from its post, lettered on both sides (slot 0) */
export function namePart(near: boolean): Part {
  const m = new PartMaker(), r = 0.038, { w, h, y } = NAME, x = r + NAME.out + w / 2 - 0.05, t = 0.014;
  tubePost(m, r, y + h + 0.1, near);
  const out = outlineOf("rect", w, h, near), face = faceLook(SHEET.blue, Kind.Letter);
  for (const yaw of [0, Math.PI]) m.in(x, y, 0, yaw, () => {
    m.in(0, 0, t, 0, () => {
      m.sheet(near ? inset(out, 0.004) : out, 0, face, false, whole(w, h), 0);
      if (near) m.band(out, 0, 0.004, -0.004, 0, ALU);
      m.band(out, near ? -0.004 : 0, 0, -t, 0, ALU);
    });
  });
  // (held top and bottom by a bracket off the post)
  if (near) for (const f of [0.13, 0.87]) {
    m.tube(0, y + h * f - 0.022, 0, r + 0.005, r + 0.005, 0.044, 14, STEEL, { caps: 2 });
    for (const s of [-1, 1]) {
      m.box(r + 0.07, y + h * f - 0.016, s * (t + 0.004), 0.15, 0.032, 0.007, STEEL);
      for (const q of [0.075, 0.12]) m.tube(r + q, y + h * f, s > 0 ? t + 0.007 : -t - 0.014, 0.007, 0.007, 0.007, 6, STEEL, { axis: "z", caps: 2 });
    }
  } else m.box(r + 0.03, y + h * 0.1, 0, 0.09, h * 0.8, 0.03, STEEL);
  return m.done();
}

/** a panel of an overhead sign, its foot at y = 0, its face at z = 0: planks of aluminium 30 cm high, posts down its back */
function panel(m: PartMaker, w: number, h: number, near: boolean, green: boolean, slot: number): void {
  const out = outlineOf("rect", w, h, near), t = 0.05;
  m.sheet(near ? inset(out, 0.006) : out, 0, { ...faceLook(green ? SHEET.green : SHEET.blue, Kind.Letter), glow: 0.32 }, false, whole(w, h), slot);
  if (near) m.band(out, 0, 0.006, -0.006, 0, ALU);
  m.band(out, near ? -0.006 : 0, 0, -t, 0, ALU);
  m.sheet(out, -t, ALU, true);
  const n = Math.max(2, Math.round(w / 1.5));
  for (let i = 0; i < n; i++) m.box((i + 0.5) / n * w - w / 2, 0.08, -t - 0.05, 0.09, h - 0.16, 0.1, ZINC);
  if (!near) return;
  for (let y = 0.3; y < h - 0.1; y += 0.3) m.box(0, y - 0.012, -t - 0.008, w - 0.06, 0.024, 0.016, ALU);
}

/** a sign lamp on an arm out in front, shining up at a panel: at (x, y), the arm from z0 to z1 */
function lamp(m: PartMaker, x: number, y: number, z0: number, z1: number): void {
  m.bar([x, y + 0.03, z0], [x, y, z1], 0.05, WHITE);
  m.in(x, y - 0.02, z1, 0, () => {
    m.box(0, 0, 0, 0.62, 0.09, 0.2, WHITE);
    m.quad([-0.27, 0.0905, 0.08], [0.27, 0.0905, 0.08], [0.27, 0.0905, -0.08], [-0.27, 0.0905, -0.08], { col: "#fff4dc", rough: 0.3, kind: Kind.Lamp, glow: 1 });
  });
}

/** a base plate with its bolts, on a plinth of concrete whose top is `y` up and which goes down into the verge */
function plinth(m: PartMaker, x: number, z: number, w: number, d: number, y: number, bw: number, bd: number, near: boolean): void {
  m.box(x, -2, z, w, 2 + y, d, CONC, "b");
  if (!near) return;
  m.box(x, y, z, bw, 0.03, bd, STEEL, "b");
  for (const i of [-1, 1]) for (const j of [-1, 1]) m.tube(x + i * (bw / 2 - 0.05), y + 0.03, z + j * (bd / 2 - 0.05), 0.018, 0.018, 0.045, 6, STEEL);
}

/**
 * An overhead sign over the whole carriageway, which runs along z: a lattice beam, two of its legs
 * either side `off` from the middle, a walkway along its back with a rail, and lamps under the panels.
 * `xs`: each panel's middle and width, and whether it's green.
 */
export function gantryPart(off: number, xs: readonly { x: number; w: number; green: boolean }[], near: boolean): Part {
  const m = new PartMaker(), lo = 6.75, hi = 8.15, zf = 0.6, L = 2 * off;
  // the legs: two posts each, leaning in to the beam, laced together
  for (const s of [-1, 1]) {
    const foot = 0.95, X = s * off;
    for (const z of [-1, 1]) m.bar([X, 0.35, z * foot], [X, hi + 0.1, z * zf], 0.2, WHITE, 0.2, true);
    const n = 5, at = (i: number, z: number): V3 => { const f = i / n; return [X, 0.55 + f * (lo - 0.6), z * (foot + (zf - foot) * (0.03 + f * 0.83))]; };
    for (let i = 0; i < n; i++) {
      m.bar(at(i, i % 2 ? 1 : -1), at(i + 1, i % 2 ? -1 : 1), 0.08, WHITE);
      if (near) m.bar(at(i, -1), at(i, 1), 0.07, WHITE);
    }
    plinth(m, X, 0, 0.8, 2.7, 0.35, 0.42, 2.4, near);
  }
  // the beam: four chords, uprights and diagonals on its faces, and across
  const n = Math.max(4, Math.round(L / 1.6)), at = (i: number) => -off + i * L / n;
  for (const y of [lo, hi]) for (const z of [-zf, zf]) m.bar([-off, y, z], [off, y, z], 0.13, WHITE);
  for (const z of [-zf, zf]) for (let i = 0; i <= n; i++) {
    m.bar([at(i), lo, z], [at(i), hi, z], 0.07, WHITE);
    if (i < n && (near || z > 0)) m.bar([at(i), i % 2 ? hi : lo, z], [at(i + 1), i % 2 ? lo : hi, z], 0.055, WHITE);
  }
  for (const y of [lo, hi]) for (let i = 0; i <= n; i += near ? 1 : 2) m.bar([at(i), y, -zf], [at(i), y, zf], 0.06, WHITE);
  // the walkway along the back, and its rail
  const w0 = -zf - 0.05, w1 = -zf - 0.75;
  if (near) {
    m.box(0, lo - 0.02, (w0 + w1) / 2, L - 0.6, 0.05, 0.7, { col: "#777d80", rough: 0.7, metal: 0.4 });
    for (const y of [0.55, 1.08]) m.bar([-off + 0.3, lo + y, w1], [off - 0.3, lo + y, w1], 0.045, WHITE, 0.045, true);
    for (let i = 0; i <= n; i++) m.bar([Math.max(-off + 0.3, Math.min(off - 0.3, at(i))), lo, w1], [Math.max(-off + 0.3, Math.min(off - 0.3, at(i))), lo + 1.08, w1], 0.045, WHITE);
    // (the ladder up its right-hand leg)
    for (const s of [-1, 1]) m.bar([off + 0.24, 1.9, w1 / 2 + s * 0.2 - 0.1], [off + 0.24, lo + 1, w1 / 2 + s * 0.2 - 0.1], 0.04, ZINC);
    for (let y = 2.1; y < lo + 0.9; y += 0.32) m.bar([off + 0.24, y, w1 / 2 - 0.3], [off + 0.24, y, w1 / 2 + 0.1], 0.025, ZINC);
  } else m.box(0, lo - 0.02, (w0 + w1) / 2, L - 0.6, 0.05, 0.7, { col: "#777d80", rough: 0.7, metal: 0.4 });
  // the panels, hung on the beam's front, and their lamps
  xs.forEach((p, i) => {
    m.in(p.x, PANEL.y, zf + 0.24, 0, () => panel(m, p.w, PANEL.h, near, p.green, i));
    if (near) for (const u of p.w > 3.4 ? [-0.27, 0.27] : [0]) lamp(m, p.x + u * p.w, PANEL.y - 0.14, zf, zf + 1.35);
  });
  return m.done();
}

/** an overhead sign on one post at `off` to the right of the carriageway's middle, over its right-hand lanes: a tapered tube, two arms, the panel's middle at x, its width w */
export function cantileverPart(off: number, x: number, w: number, green: boolean, near: boolean): Part {
  const m = new PartMaker(), ys = [6.75, 8.25], xa = x - w / 2 + 0.25;
  m.tube(off, 0.35, 0, 0.26, 0.19, 8.45, near ? 16 : 8, ZINC, { caps: 1 });
  plinth(m, off, 0, 1.3, 1.3, 0.35, 0.8, 0.8, near);
  for (const y of ys) {
    m.bar([off - 0.1, y, 0], [xa, y + 0.06, 0], 0.17, ZINC, 0.24, true);
    if (near) { m.tube(off, y - 0.2, 0, 0.245, 0.245, 0.4, 16, ZINC, { caps: 2 }); m.box(off - 0.34, y - 0.2, 0, 0.04, 0.4, 0.36, STEEL); m.box(off - 0.385, y - 0.2, 0, 0.04, 0.4, 0.36, STEEL); }
  }
  if (near) {
    // (stiffeners at its foot, a hand hole and its cover)
    for (let i = 0; i < 4; i++) m.in(off, 0.38, 0, i * Math.PI / 2, () => m.box(0, 0, 0.3, 0.02, 0.24, 0.12, ZINC));
    m.box(off, 0.95, 0.252, 0.13, 0.34, 0.02, ZINC);
    for (const u of w > 3.4 ? [-0.27, 0.27] : [0]) { lamp(m, x + u * w, PANEL.y - 0.14, 0.12, 1.45); m.bar([x + u * w, PANEL.y - 0.11, 0.12], [x + u * w, ys[0]!, 0.1], 0.05, ZINC); }
  }
  m.in(x, PANEL.y, 0.3, 0, () => panel(m, w, PANEL.h, near, green, 0));
  return m.done();
}

/** where a camera's things are, from its foot: its lens, its flash, and how far down the road its line is (the road its frame's −z runs along: the traffic comes at +z) */
export const CAMERA = {
  column: { lens: [0, 3.16, 0.27] as V3, flash: [0, 2.9, 0.27] as V3, high: 3.45 },
  pole: { lens: [0, 4.65, 0.4] as V3, flash: [0, 4.39, 0.4] as V3, high: 4.95 },
} as const;
export type CameraKind = keyof typeof CAMERA;

/** a round-ended outline w × h, its middle at 0 */
const oblong = (w: number, h: number, n: number): V2[] => {
  const r = w / 2, d = h / 2 - r, out: V2[] = [];
  for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; out.push([Math.cos(a) * r, d + Math.sin(a) * r]); }
  for (let i = 0; i <= n; i++) { const a = Math.PI + i / n * Math.PI; out.push([Math.cos(a) * r, -d + Math.sin(a) * r]); }
  return out;
};

const ring = (w: number, n: number): V2[] => Array.from({ length: n * 2 }, (_, i) => { const a = i / n * Math.PI; return [Math.cos(a) * w / 2, Math.sin(a) * w / 2] as V2; });

/** a camera's head, its middle at (0, y, z): a drum with round ends lying front to back, its front black glass in a pale ring, with the lens, the flash and the radar behind */
function head(m: PartMaker, y: number, z: number, near: boolean): void {
  const shell: Look = { col: "#d3d7d6", rough: 0.36 }, W = 0.52, H = 0.92, D = 0.44, n = near ? 18 : 5, out = oblong(W, H, n), f = z + D / 2;
  const up = (o: V2[], k: number): V2[] => o.map(p => [p[0], p[1] + k] as V2);
  const O = up(out, y);
  m.band(O, f - 0.02, 0, f - D + 0.05, 0, shell);
  m.band(O, f - D + 0.05, 0, f - D, 0.05, shell);
  m.sheet(inset(O, 0.05), f - D, shell, true);
  m.band(O, f, 0.02, f - 0.02, 0, shell);
  if (!near) {
    m.band(O, f, 0.07, f, 0.02, shell);
    m.sheet(inset(O, 0.07), f, { col: "#0b0d0f", rough: 0.12, kind: Kind.Glass });
  } else {
    // (the ring, the dark gap behind it, the black front set in)
    m.band(O, f, 0.05, f, 0.02, shell);
    m.band(O, f - 0.035, 0.05, f, 0.05, DARK, true);
    m.sheet(inset(O, 0.05), f - 0.035, DARK);
    m.band(O, f - 0.004, 0.066, f - 0.035, 0.062, shell);
    m.band(O, f - 0.004, 0.09, f - 0.004, 0.066, shell);
    m.sheet(inset(O, 0.09), f - 0.004, { col: "#0b0d0f", rough: 0.1, kind: Kind.Glass });
    const at = (r: V2[], h: number, d: number, l: Look) => m.sheet(up(r, y + h), f + d, l);
    // the lens: its bezel, its glass, the ring of light in it
    m.band(up(ring(0.2, 12), y + 0.19), f + 0.012, 0.012, f - 0.004, 0, DARK);
    at(oblong(0.176, 0.1761, 12), 0.19, 0.012, DARK);
    at(ring(0.13, 12), 0.19, 0.014, { col: "#1d2a3f", rough: 0.05, kind: Kind.Glass });
    at(ring(0.06, 8), 0.19, 0.016, { col: "#3d3a66", rough: 0.04, kind: Kind.Glass });
    // the flash: a pale lamp behind ribbed glass
    m.box(0, y - 0.1, f + 0.002, 0.2, 0.15, 0.012, { col: "#c7ccd0", rough: 0.25, metal: 0.3 });
    m.box(0, y - 0.085, f + 0.0065, 0.165, 0.12, 0.007, { col: "#e9edf0", rough: 0.08, kind: Kind.Glass });
    for (let i = 1; i < 6; i++) m.box(0, y - 0.085 + i * 0.02, f + 0.0105, 0.165, 0.003, 0.003, { col: "#b9c0c4", rough: 0.2 });
    // the radar's window
    at(oblong(0.1, 0.2, 8).map(([x, q]) => [-q, x] as V2), -0.24, 0.001, { col: "#2b3133", rough: 0.3 });
    // (screws round the back, a lock, the lid's seam)
    m.band(up(oblong(W + 0.006, H + 0.006, n), y), f - 0.15, 0, f - 0.158, 0, { ...shell, col: "#aeb4b4" });
    m.tube(0, y - 0.12, f - D - 0.008, 0.018, 0.018, 0.01, 8, STEEL, { axis: "z", caps: 2 });
  }
}

/** A speed camera, looking towards +z: on its own square column (the city's), or on a galvanised pole (the motorways'). */
export function cameraPart(kind: CameraKind, near: boolean): Part {
  const m = new PartMaker(), shell: Look = { col: "#c9cdcc", rough: 0.42 };
  if (kind === "column") {
    const top = 2.22;
    head(m, 2.97, 0.05, near);
    // (the neck, widening down into the column)
    const neck = (y: number, w: number, d: number): V3[] => [[-w / 2, y, d / 2], [w / 2, y, d / 2], [w / 2, y, -d / 2], [-w / 2, y, -d / 2]];
    const a = neck(top, 0.34, 0.28), b = neck(2.62, 0.3, 0.24);
    for (let i = 0; i < 4; i++) m.quad(a[i]!, a[(i + 1) % 4]!, b[(i + 1) % 4]!, b[i]!, shell);
    m.box(0, 0.05, 0, 0.34, top - 0.05, 0.28, shell, "b");
    if (near) {
      m.box(0, top - 0.006, 0, 0.346, 0.008, 0.286, { col: "#8b9091", rough: 0.6 });
      // (the ribbed strip up its sides, its door, the lock)
      for (const s of [-1, 1]) for (let i = 0; i < 22; i++) m.box(s * 0.171, 0.35 + i * 0.08, 0.05, 0.006, 0.05, 0.07, { col: "#8f9596", rough: 0.6 });
      m.box(0, 0.3, 0.141, 0.26, 0.62, 0.005, { col: "#bcc1c0", rough: 0.45 });
      m.tube(0.1, 0.6, 0.143, 0.014, 0.014, 0.008, 8, STEEL, { axis: "z" });
      m.box(0, 1.62, 0.1415, 0.2, 0.08, 0.004, { col: "#0d4c9e", rough: 0.4 });
    }
    m.box(0, 0.02, 0, 0.5, 0.035, 0.44, STEEL, "b");
    if (near) for (const i of [-1, 1]) for (const j of [-1, 1]) m.tube(i * 0.21, 0.055, j * 0.18, 0.014, 0.014, 0.03, 6, STEEL);
    m.box(0, -0.8, 0, 0.72, 0.82, 0.66, CONC, "b");
  } else {
    head(m, 4.46, 0.18, near);
    m.tube(0, 0.05, 0, 0.095, 0.075, 4.8, near ? 14 : 7, ZINC, { caps: near ? 0 : 1 });
    if (near) {
      m.dome(0, 4.85, 0, 0.08, 0.04, 14, DARK);
      for (const y of [4.2, 4.72]) m.tube(0, y - 0.03, 0, 0.092, 0.092, 0.06, 14, STEEL, { caps: 2 });
      // (its power's box, low on the pole, and the pipe up to it)
      m.box(0, 1.25, -0.17, 0.32, 0.5, 0.18, { col: "#c2c6c5", rough: 0.45 });
      m.box(0, 1.28, -0.262, 0.27, 0.44, 0.006, { col: "#b4b9b8", rough: 0.45 });
      m.tube(0.09, 1.7, -0.06, 0.014, 0.014, 2.4, 6, DARK, { caps: 0 });
      for (let i = 0; i < 3; i++) m.tube(0, 0.62 + i * 0.3, 0, 0.0945, 0.0945, 0.15, 14, { col: "#e0b31f", rough: 0.4 }, { caps: 0 });
    } else m.box(0, 1.25, -0.17, 0.32, 0.5, 0.18, { col: "#c2c6c5", rough: 0.45 });
    plinth(m, 0, 0, 0.6, 0.6, 0.05, 0.36, 0.36, near);
  }
  return m.done();
}
