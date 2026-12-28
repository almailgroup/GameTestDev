/**
 * Haircuts and beards as numbers, for groom.ts to grow: at each place of a head, how far in from the edge of the cut
 * it is, how thick the hair stands there, and which way it's combed. Places are given on the kit's own head (metres,
 * as the body rests: the ears at y 1.633, z 0.003, the crown at 1.744, the chin's front at z 0.13), whoever's head it
 * really is, so a cheek line runs the same on every face.
 */
type V3 = [number, number, number];
export interface Place { x: number; y: number; z: number; /** 1 their left, -1 their right */ side: number; /** the way the skin faces */ n: V3; /** how much the skin's paint has growing there, 0 … 1 */ scalp: number; beard: number; tache: number }
export interface Lay { /** m; less than 0: outside it */ edge: number; /** m */ thick: number; way: V3 }
export interface Style {
  lay(p: Place, out: Lay): void;
  /** how long a lock is, from a place, m (`thick`: how thick it stands there) */
  long(p: V3, thick: number): number;
  wide(p: V3): number;
  /** how far apart locks of a layer start, m, and how much more or less at a place */
  gap: number;
  apart(p: V3): number;
  /** where it goes grey first (more than 0) and last (less) */
  pale(p: V3): number;
  /** how much of a shine it has, 0 … 1 */
  shine(p: V3): number;
  /** how far apart the strays are, m */
  strays: number;
  /** m: thinner than this it's cropped to an even nap, with no locks */
  nap: number;
  /** how coarse the mass is, times what the distance asks for */
  coarse: number;
  /** what share of the thickness the mass fills */
  mass: number;
  /** how full of strands it is at the very edge, and how far in till it's solid, m */
  rim(p: V3): readonly [number, number];
  /** what share of its thickness it has at the very edge, and how far in till it has it all, m */
  taper(p: V3): readonly [number, number];
  /** bunches a metre; how far a lock strays from the combing by itself, radians; how much it turns in by at the most, radians a metre; how far along it's up at its layer (times the thickness there) */
  bunch: number; loose: number; stiff: number; up: number;
  /** how far out of the shape a lock may stand before it's cut, m: a trim's neatness */
  past: number;
  /** how far past the edge a tip may hang at a place, m */
  over(p: V3): number;
  /** a lock's twist from root to tip, radians; its width at the tip; how full of strands its sides and its end are; how much of its light is by its own shape */
  twist: number; tip: number; side: number; end: number; own: number;
  /** how far a lock winds to either side on its way, m (0: straight) */
  curl: number;
  /** how far the whole of it bulges out and in, curl by curl, m */
  lump?: number;
  /** how deep the shade between its locks is, times the usual */
  shade?: number;
}

const ease = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** a line through points, by its first number */
const along = (line: readonly (readonly [number, number])[], x: number): number => {
  if (x <= line[0]![0]) return line[0]![1];
  for (let i = 1; i < line.length; i++) if (x <= line[i]![0]) { const [a, p] = line[i - 1]!, [b, q] = line[i]!; return mix(p, q, ease(a, b, x)); }
  return line[line.length - 1]![1];
};

/** the cheek line a barber shaves: how high it runs, from the sideburn forward to the corner of the mouth */
const CHEEK = [[0.030, 1.650], [0.044, 1.622], [0.060, 1.607], [0.085, 1.5985], [0.108, 1.600], [0.120, 1.606]] as const;

/** how much a place is the upper lip's */
const onLip = (x: number, y: number, z: number): number => (z < 0.09 ? 0 : ease(1.591, 1.597, y) * ease(0.037, 0.028, Math.abs(x)));

/** a full beard, combed down, trimmed to a shape: `by` how thick (1: 20 mm at the chin) */
const fullBeard = (by: number, more: Partial<Style> = {}): Style => ({
  lay(p, out) {
    const ax = Math.abs(p.x), front = ease(0.07, 0.118, p.z), lip = onLip(p.x, p.y, p.z);
    // (outside the lips, below the cheek line, and as far down the neck as it grows: round the mouth the skin's paint is too coarse to say)
    const k = Math.hypot(ax / 0.0262, (p.y - 1.5895) / 0.0086), mouth = ((k - 1) * k) / Math.max(1, Math.hypot(ax / 0.0262 ** 2, (p.y - 1.5895) / 0.0086 ** 2)), round = ease(0.092, 0.102, p.z) * ease(1.548, 1.556, p.y);
    const beard = Math.min(mix((p.beard - 0.3) * 0.014, 0.012, round), (along(CHEEK, p.z) - p.y) * 0.85, p.z > 0.09 ? mouth : 1);
    // the lip's own: from its border up to the nose, out to where it joins the beard
    const tache = p.z < 0.09 ? -1 : Math.min(p.y - 1.5970 + 0.0025 * Math.min(1, ax / 0.028) ** 2, 1.6095 + 0.0015 * ease(0.016, 0.022, ax) - 0.42 * Math.max(0, ax - 0.022) - p.y, (0.041 - ax) * 0.7) * 1.25;
    // (one runs into the other, with no gap between; and it stops short of the ear)
    const both = Math.max(0, 0.009 - Math.abs(beard - tache));
    out.edge = Math.min(Math.max(beard, tache) + both * both * 28, p.y > 1.596 ? p.z - 0.0245 : 1);
    const low = ease(1.606, 1.574, p.y), chin = ease(0.045, 0.012, ax) * ease(0.095, 0.12, p.z), under = ease(-0.45, -0.85, p.n[1]);
    let t = mix(0.0045, 0.0125, low) + 0.0065 * chin * low - 0.004 * under * (1 - chin);
    // (it slopes up from its edge, slowest under the lower lip, or it would stand over the mouth like a shelf)
    t *= mix(0.3, 1, ease(0, 0.010, out.edge)) * mix(1, mix(0.3, 1, ease(0, 0.022, mouth)), round * (1 - lip));
    out.thick = mix(t, 0.0068 * mix(1, 0.5, ease(0.014, 0.032, ax)) * mix(0.5, 1, ease(0, 0.004, out.edge)), lip) * by;
    // down the cheeks and a little forward, off the chin; the moustache out from its middle and down
    out.way = [p.side * 0.10 * front, -1, mix(0.18, 0.30, front)];
    if (lip > 0) { const m = ease(0, 0.005, ax) * p.side; const end = ease(0.018, 0.032, ax); out.way = [mix(out.way[0], m * mix(1, 0.45, end), lip), mix(-1, -mix(mix(1, 0.55, ease(0, 0.010, ax)), 1, end), lip), mix(out.way[2], 0, lip)]; }
  },
  long: (p, t) => mix(0.009 + t * 1.35, 0.013, onLip(...p)),
  wide: p => mix(mix(0.0050, 0.0080, ease(1.61, 1.57, p[1])), 0.0042, onLip(...p)),
  gap: 0.0085, apart: p => mix(mix(0.75, 1, ease(1.62, 1.59, p[1])), 0.42, onLip(...p)),
  // (the chin and the moustache first, the sides last)
  pale: p => 0.16 * ease(0.05, 0.02, Math.abs(p[0])) * ease(1.585, 1.57, p[1]) + 0.06 * onLip(...p),
  // (short stiff hair, every one its own way: hardly any shine, least of all on the lip, where it would lie across a face like tape)
  shine: p => mix(0.7, 0.25, onLip(...p)),
  strays: 0.032, nap: 0,
  coarse: 0.75, mass: 0.55, rim: () => [0.4, 0.006], taper: () => [1, 0.01], bunch: 95, loose: 0.24, stiff: 70, up: 1.3, past: 0.0006, over: p => mix(0.002, 0.001, ease(0.095, 0.105, p[2]) * ease(1.562, 1.572, p[1])),
  twist: 0.9, tip: 0.55, side: 0.36, end: 0.2, own: 0.28, curl: 0, ...more,
});

/** how much a place is the forehead's hairline, 0 … 1, not a side's */
const front = (p: V3): number => ease(0.035, 0.065, p[2]) * ease(1.665, 1.69, p[1]);

export const nape = (p: V3): number => ease(-0.01, -0.04, p[2]) * ease(1.67, 1.64, p[1]);

/** the parting's place across the head, m to their left */
const PART = 0.034;

/** cut short, faded down the sides, long enough on top to stand up off the forehead and lie across from a parting */
const sidePart = (high: number, more: Partial<Style> = {}): Style => ({
  lay(p, out) {
    const top = ease(1.700, 1.728, p.y + 0.10 * Math.max(0, p.z - 0.06)), back = ease(-0.02, -0.06, p.z), left = ease(PART - 0.004, PART + 0.006, p.x);
    // (not in the ear)
    out.edge = Math.min((p.scalp - 0.42) * 0.022, Math.abs(p.x) > 0.05 ? (Math.hypot((p.y - 1.629) / 0.019, (p.z - 0.004 - (p.y - 1.629) * 0.15) / 0.011) - 1) * 0.011 : 1, p.y < 1.642 && p.z > 0 ? p.z - 0.029 : 1);
    const sides = mix(0.0022, 0.0095, ease(1.635, 1.700, p.y));
    const crest = mix(0.016, 0.030, ease(-0.05, 0.065, p.z)) * high;
    let t = mix(sides, mix(crest, 0.012, left), top);
    // (down to the skin's own line at the parting)
    t *= 1 - 0.72 * Math.exp(-(((p.x - PART) / 0.0042) ** 2)) * top * ease(-0.045, -0.015, p.z);
    out.thick = t;
    const s: V3 = [0, -1, -0.5 * ease(-0.05, 0.03, p.z)];
    // (up and back off the forehead, and only then across)
    const quiff = ease(0.018, 0.004, out.edge) * ease(0.045, 0.07, p.z);
    const over: V3 = left > 0.5 ? [0.8, -0.3, -0.45] : [mix(-1, -0.4, quiff), mix(0.1, 0.7, quiff), mix(mix(-0.42, -1.1, quiff), -0.62, ease(0.03, -0.04, p.z))];
    const k = top * (1 - 0.75 * back);
    out.way = [mix(s[0], over[0], k), mix(s[1], over[1], k), mix(s[2], over[2], k)];
  },
  long: (p, t) => 0.013 + t * 1.6 + 0.034 * ease(1.700, 1.728, p[1] + 0.10 * Math.max(0, p[2] - 0.06)),
  wide: p => mix(0.0058, 0.0125, ease(1.69, 1.725, p[1])),
  gap: 0.0125, apart: p => mix(0.62, 0.86, ease(1.69, 1.72, p[1])),
  // (the temples first, the top last)
  pale: p => 0.08 * ease(1.70, 1.66, p[1]) - 0.06 * ease(1.70, 1.73, p[1]),
  shine: p => mix(0.6, 0.85, ease(1.69, 1.72, p[1])),
  strays: 0.026, nap: 0.0048,
  coarse: 1, mass: 0.8,
  // (off the forehead it lies back close to the head for its first centimetres; over the ears and down the nape it's faded out to stubble)
  rim: p => { const f = front(p), n = nape(p); return [mix(mix(0.2, 0.05, n), 0.42, f), mix(mix(0.011, 0.024, n), 0.007, f)]; },
  taper: p => { const f = front(p); return [mix(0.25, 0.1, f), mix(mix(0.014, 0.024, nape(p)), 0.036, f)]; },
  bunch: 55, loose: 0.26, stiff: 30, up: 1.2, past: 0.0035, over: p => mix(0.002, 0.006, ease(1.61, 1.64, p[1])),
  twist: 0.8, tip: 0.5, side: 0.36, end: 0.2, own: 0.3, curl: 0, ...more,
});

/** how much a place is the top of the head, 0 … 1: the sides are below it, a little lower the further back */
const onTop = (y: number, z: number): number => ease(1.694, 1.726, y + 0.10 * Math.max(0, z - 0.06));
/** how far a place is from an ear, m (less than 0: in it) */
const offEar = (x: number, y: number, z: number): number => (Math.abs(x) > 0.05 ? (Math.hypot((y - 1.629) / 0.019, (z - 0.004 - (y - 1.629) * 0.15) / 0.011) - 1) * 0.011 : 1);
/** in from the line hair starts at: where the skin's paint has it, round the ears and behind the sideburns */
const lineOf = (p: Place): number => Math.min((p.scalp - 0.42) * 0.022, offEar(p.x, p.y, p.z), p.y < 1.642 && p.z > 0 ? p.z - 0.029 : 1);
const turn = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

interface Cut {
  /** how thick it stands on top at the front, over the crown and at the back of that, and on the sides just over the ear and at their top, m */
  front: number; crown: number; back: number; low: number; high: number;
  /** which way it's combed on top (`e`: how far in from the edge) */
  way(p: Place, e: number): V3;
  /** how long locks are on top, m, and on the sides */
  top: number; side: number;
  /** how low it starts to thin out down the sides */
  fade?: number;
}
/** a man's haircut: sides combed down and back, a top combed its own way */
const cutOf = (c: Cut, more: Partial<Style> = {}): Style => ({
  lay(p, out) {
    const k = onTop(p.y, p.z);
    out.edge = lineOf(p);
    const crest = p.z > 0 ? mix(c.crown, c.front, ease(0.01, 0.07, p.z)) : mix(c.crown, c.back, ease(0, -0.07, p.z));
    out.thick = mix(mix(c.low, c.high, ease(c.fade ?? 1.635, 1.702, p.y)), crest, k);
    out.way = turn([0, -1, -0.5 * ease(-0.05, 0.03, p.z)], c.way(p, out.edge), k);
  },
  long: (p, t) => mix(c.side, c.top, onTop(p[1], p[2])) + t * 0.6,
  wide: p => mix(0.0058, 0.011, ease(1.69, 1.725, p[1])),
  gap: 0.0125, apart: p => mix(0.66, 0.9, ease(1.69, 1.72, p[1])),
  pale: p => 0.08 * ease(1.70, 1.66, p[1]) - 0.06 * ease(1.70, 1.73, p[1]),
  shine: p => mix(0.5, 0.75, ease(1.69, 1.72, p[1])),
  strays: 0.03, nap: 0.0042, coarse: 1, mass: 0.8,
  rim: p => { const f = front(p), n = nape(p); return [mix(mix(0.2, 0.05, n), 0.4, f), mix(mix(0.011, 0.024, n), 0.007, f)]; },
  taper: p => { const f = front(p); return [mix(0.25, 0.15, f), mix(mix(0.014, 0.024, nape(p)), 0.02, f)]; },
  bunch: 60, loose: 0.3, stiff: 34, up: 1.2, past: 0.003, over: p => mix(0.002, 0.006, ease(1.61, 1.64, p[1])),
  twist: 0.8, tip: 0.5, side: 0.36, end: 0.2, own: 0.3, curl: 0, ...more,
});

/** a man gone bald on top: what's left of it round the back and over the ears, cut close */
/** a cut whose front lies this far down over the forehead, m */
const down = (by: number, s: Style): Style => ({ ...s, lay(p, out) { s.lay(p, out); out.edge += by * front([p.x, p.y, p.z]) * ease(-by * 1.3, 0, out.edge); } });

const bald = (): Style => {
  const s = cutOf({ front: 0.003, crown: 0.003, back: 0.005, low: 0.0025, high: 0.0055, way: () => [0, -1, -0.4], top: 0.012, side: 0.014 });
  return { ...s, lay(p, out) { s.lay(p, out); out.edge = Math.min(out.edge, 1.692 + 0.012 * ease(0, -0.07, p.z) - p.y, mix(1, -0.02, ease(0.022, 0.034, p.z))); if (p.z < -0.02) out.edge = Math.max(out.edge, Math.min((p.y - 1.624) * 0.9, 1.704 - p.y, 0.055 - Math.abs(p.x))); out.thick = 0.0052 * ease(1.62, 1.65, p.y) + 0.0008; }, nap: 0.0035, rim: () => [0.03, 0.016], taper: () => [0.1, 0.018] };
};

/** in small curls: the locks wind as they go, and stand off every way */
const curly = (by: number, tight: number, more: Partial<Style> = {}): Style => cutOf(
  { front: 0.026 * by, crown: 0.024 * by, back: 0.021 * by, low: 0.005 * by, high: 0.015 * by, way: p => [p.side * 0.5 * ease(0, 0.03, Math.abs(p.x)), -0.15, p.z > 0.02 ? 0.8 : -0.7], top: 0.034 * by, side: 0.022 * by },
  { curl: tight, loose: 1.1, up: 1.9, past: 0.006, twist: 2.4, bunch: 95, mass: 0.72, wide: () => 0.0085, gap: 0.0105, apart: () => 0.9, shine: () => 0.45, own: 0.55, tip: 0.75, strays: 0.02, ...more });

/** hair grown out all round, close-coiled: an even cloud of it */
const cloud = (r: number, more: Partial<Style> = {}): Style => {
  const s = curly(1, 0.0035);
  return {
    ...s, lay(p, out) {
      s.lay(p, out);
      const low = ease(1.60, 1.69, p.y);
      out.thick = r * mix(0.35, 1, low) * mix(1, 0.72, front([p.x, p.y, p.z]) * ease(0.02, 0, out.edge));
      out.way = [p.side * 0.6 * ease(0, 0.03, Math.abs(p.x)), mix(-0.5, 0.5, low), p.z > 0.02 ? 0.4 : -0.5];
    },
    long: () => 0.026 + r * 0.35, wide: () => 0.0095, gap: 0.0125, mass: 0.86, up: 0.5, past: 0.010, over: p => mix(0.002, 0.012, ease(1.65, 1.68, p[1])), bunch: 105, coarse: 0.72, lump: 0.0045, strays: 0.013, curl: 0.0045, loose: 2.6, taper: () => [0.3, 0.02], rim: () => [0.35, 0.007], ...more,
  };
};

/** cropped to the skin, close-coiled: a nap, with hardly a lock in it */
const nap = (thick: number): Style => cutOf({ front: thick, crown: thick, back: thick, low: thick * 0.5, high: thick * 0.9, way: () => [0, -0.2, 1], top: 0.008, side: 0.007 },
  { nap: 0.0075, bunch: 190, rim: p => [mix(0.12, 0.4, front(p)), mix(0.016, 0.006, front(p))], taper: () => [0.35, 0.008], shine: () => 0.25, coarse: 1.05, strays: 0.05, past: 0.0008, curl: 0.0015 });

/** a beard round the mouth only, or a moustache alone, or a line along the jaw: what of a full one is left */
const shaved = (keep: (p: Place) => number, by: number, more: Partial<Style> = {}): Style => {
  const s = fullBeard(by);
  return { ...s, lay(p, out) { s.lay(p, out); const e = Math.min(out.edge, keep(p)); out.thick *= mix(0.45, 1, ease(0, 0.006, e)); out.edge = e; }, ...more };
};
const round = (p: Place): number => (p.z < 0.07 ? -1 : (0.0325 + 0.004 * ease(1.585, 1.56, p.y) - Math.abs(p.x)) * 0.8);
const lipOnly = (p: Place): number => (p.z < 0.085 ? -1 : Math.min(p.y - 1.5925 + 0.10 * Math.max(0, Math.abs(p.x) - 0.018), 0.036 - Math.abs(p.x)));
const jawOnly = (p: Place): number => Math.min((1.5745 + 0.030 * ease(0.09, 0.03, p.z) - p.y) * 0.9 + 0.012 * ease(0.055, 0.035, p.z), 1.594 - p.y + 2 * ease(0.09, 0.05, p.z));

// ---- women's: how it lies on the head; what hangs from there is falls.ts's

/** combed off the face to where it's tied (`to`), or down from a parting to its sides */
const drawn = (to: V3, thick: number, more: Partial<Style> = {}): Style => cutOf({ front: thick, crown: thick, back: thick, low: thick * 0.7, high: thick, way: () => [0, 0, -1], top: 0.07, side: 0.055 }, {
  lay(p, out) {
    out.edge = lineOf(p);
    const d: V3 = [to[0] - p.x, to[1] - p.y, to[2] - p.z], far = Math.hypot(d[0], d[1], d[2]);
    out.way = [d[0] / far, d[1] / far, d[2] / far];
    // (a little fuller over the crown than at the temples, and gathered in at the tie)
    // (drawn back loosely: it stands up over the crown behind the line, from a parting, and full at the temples, where a tight
    // one would leave a man's crop to be seen from the front)
    const up = onTop(p.y, p.z), line = Math.exp(-(((p.x - 0.014) / 0.004) ** 2)) * up * ease(-0.02, 0.03, p.z);
    out.thick = thick * mix(1.05, 1.75, up * ease(0.105, 0.06, p.z)) * mix(0.8, 1, ease(0.01, 0.04, far)) * (1 - 0.6 * line);
  },
  loose: 0.10, bunch: 48, wide: () => 0.012, gap: 0.016, apart: () => 1, shine: () => 0.95, nap: 0, past: 0.0016, strays: 0.036, mass: 0.82, up: 1, own: 0.35,
  taper: () => [0.25, 0.022], rim: () => [0.35, 0.009], over: () => 0.004, shade: 0.55, ...more,
});
/** let down from a parting `at` m to one side, over the ears */
const parted = (at: number, thick: number, more: Partial<Style> = {}): Style => ({
  ...drawn([0, 1.6, 0], thick), lay(p, out) {
    // (over the ears it goes on: it hangs there)
    const over = Math.min(0.036 - p.z, p.y - 1.606) * 0.8;
    out.edge = Math.max(Math.min((p.scalp - 0.42) * 0.022, p.y < 1.642 && p.z > 0.03 ? 0.05 - p.z : 1), Math.abs(p.x) > 0.045 ? over : -1);
    const s = p.x > at ? 1 : -1, k = onTop(p.y, p.z), line = Math.exp(-(((p.x - at) / 0.005) ** 2)) * k * ease(-0.05, -0.01, p.z);
    out.thick = thick * mix(1.25, 1, k) * (1 - 0.7 * line);
    out.way = turn([0, -1, -0.12], [s, -0.35, -0.30 * ease(0.09, 0.04, p.z)], k);
  },
  taper: p => [mix(0.6, 0.35, front(p)), 0.012], over: p => mix(0.012, 0.0035, front(p)), ...more,
});

/** where a ponytail is tied, a plait starts, a bun sits: on the kit's own (his) head, as everything here */
export const TIES = { pony: [0, 1.690, -0.088], braid: [0, 1.622, -0.088], bun: [0, 1.668, -0.096] } as const satisfies Record<string, V3>;

/** by the names the pieces had (look.ts gives them out) */
export const SCALPS: Record<string, Style> = {
  hair_b: sidePart(1),
  hair_quiff: cutOf({ front: 0.036, crown: 0.020, back: 0.012, low: 0.0018, high: 0.0085, way: (p, e) => { const q = ease(0.022, 0.004, e) * ease(0.045, 0.07, p.z); return [-0.25 * (1 - q), mix(0.05, 0.9, q), -1]; }, top: 0.055, side: 0.016 }, { shine: () => 0.8, taper: p => [mix(0.25, 0.1, front(p)), mix(0.018, 0.034, front(p))] }),
  hair_slick: cutOf({ front: 0.014, crown: 0.012, back: 0.012, low: 0.006, high: 0.009, way: p => [p.x * 3, 0.25 * ease(0.03, 0.08, p.z), -1], top: 0.06, side: 0.034 }, { loose: 0.09, shine: () => 1, bunch: 44, past: 0.0014, strays: 0.045, taper: () => [0.2, 0.026], nap: 0.003 }),
  hair_crop: cutOf({ front: 0.013, crown: 0.011, back: 0.009, low: 0.0022, high: 0.0062, way: p => [0.35 * p.side * ease(0.01, 0.04, Math.abs(p.x)), -0.1, 1], top: 0.020, side: 0.012 }, { loose: 0.55, up: 1.5, nap: 0.0038, wide: p => mix(0.0056, 0.008, onTop(p[1], p[2])), gap: 0.0108 }),
  // (combed forward, it covers the top of the forehead as one: grown from the hairline and hung over it, one lock in ten
  // got past the edge, and from a few steps off that was a black mark on the brow; nor may a tip hang far past it)
  hair_fringe: down(0.013, cutOf({ front: 0.019, crown: 0.019, back: 0.016, low: 0.0055, high: 0.0125, way: p => [0.30 * ease(-0.02, 0.05, p.z), -0.3, 1], top: 0.055, side: 0.026 }, { loose: 0.22, shine: () => 0.95, over: p => mix(0.004, 0.0035, front(p)), taper: p => [mix(0.3, 0.6, front(p)), 0.014], rim: p => [mix(0.2, 0.55, front(p)), 0.008], nap: 0.003, stiff: 26 })),
  hair_mop: down(0.010, cutOf({ front: 0.030, crown: 0.027, back: 0.024, low: 0.010, high: 0.020, way: p => [-0.7 + 0.5 * ease(0, 0.05, p.x), -0.2, 0.6], top: 0.060, side: 0.036 }, { loose: 0.7, up: 1.6, curl: 0.0029, shine: () => 0.7, over: p => mix(0.010, 0.006, front(p)), taper: p => [mix(0.4, 0.6, front(p)), 0.012], nap: 0, past: 0.006, strays: 0.02 })),
  hair_fade: cutOf({ front: 0.015, crown: 0.012, back: 0.009, low: 0.0008, high: 0.0036, fade: 1.655, way: p => [-0.35, 0.15 * ease(0.05, 0.08, p.z), 0.55], top: 0.022, side: 0.009 }, { loose: 0.45, up: 1.6, nap: 0.0046, wide: () => 0.0075, gap: 0.0108, rim: p => [mix(0.02, 0.4, front(p)), mix(0.034, 0.007, front(p))], taper: p => [mix(0.05, 0.3, front(p)), mix(0.036, 0.012, front(p))] }),
  hair_sides: cutOf({ front: 0.007, crown: 0.006, back: 0.008, low: 0.003, high: 0.0085, way: () => [0, -0.2, -1], top: 0.02, side: 0.016 }, { nap: 0.0035 }),
  hair_bald: bald(),
  hair_tight: nap(0.0055), hair_curls: curly(1, 0.0042), hair_afro: cloud(0.034),
  hair_pixie: down(0.012, cutOf({ front: 0.020, crown: 0.022, back: 0.015, low: 0.007, high: 0.014, way: p => [-0.9, -0.25, mix(-0.5, 0.7, ease(0.0, 0.05, p.z))], top: 0.055, side: 0.030 }, { shine: () => 0.95, loose: 0.24, over: p => mix(0.008, 0.004, front(p)), taper: p => [mix(0.4, 0.5, front(p)), 0.014], nap: 0, rim: () => [0.35, 0.008] })),
  hair_cloud: cloud(0.050),
  // (a woman's hairline lies lower than his, and round: over his own she had a man's brow)
  hair_pony: down(0.007, drawn([...TIES.pony], 0.0105)), hair_braid: down(0.007, drawn([...TIES.braid], 0.0105)), hair_bun: down(0.007, drawn([...TIES.bun], 0.0105)),
  hair_long: parted(0.0, 0.0115), hair_wave: parted(0.022, 0.0140, { curl: 0.0028, loose: 0.2 }), hair_bob: parted(0.018, 0.0140),
};
export const BEARDS: Record<string, Style> = {
  beard_full: fullBeard(1.05), beard_short: fullBeard(0.7),
  beard_goatee: shaved(round, 0.8), beard_tache: shaved(lipOnly, 1.15, { rim: () => [0.5, 0.004] }), beard_strap: shaved(jawOnly, 0.62),
};

/** one person's own way of wearing it, from 0 … 1 numbers of theirs: the parting on this side or that, a little more of it or less, neater or not */
export function theirs(s: Style, flip: boolean, much: number, neat: number): Style {
  const x = flip ? -1 : 1, at = (p: V3): V3 => (flip ? [-p[0], p[1], p[2]] : p), by = 0.8 + 0.42 * much, wild = 0.7 + 0.7 * neat;
  return {
    ...s, loose: s.loose * wild, past: s.past * wild, bunch: s.bunch * (1.15 - 0.3 * much),
    lay(p, out) { s.lay(flip ? { ...p, x: -p.x, side: -p.side, n: [-p.n[0], p.n[1], p.n[2]] } : p, out); out.thick *= by; out.way[0] *= x; },
    long: (p, t) => s.long(at(p), t / by) * (0.9 + 0.2 * much), wide: p => s.wide(at(p)), apart: p => s.apart(at(p)), pale: p => s.pale(at(p)), shine: p => s.shine(at(p)), rim: p => s.rim(at(p)), taper: p => s.taper(at(p)), over: p => s.over(at(p)),
  };
}
