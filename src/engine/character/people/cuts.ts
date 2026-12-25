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
  twist: 0.9, tip: 0.55, side: 0.36, end: 0.2, own: 0.28, ...more,
});

/** how much a place is the forehead's hairline, 0 … 1, not a side's */
const front = (p: V3): number => ease(0.035, 0.065, p[2]) * ease(1.665, 1.69, p[1]);

const nape = (p: V3): number => ease(-0.01, -0.04, p[2]) * ease(1.67, 1.64, p[1]);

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
  twist: 0.8, tip: 0.5, side: 0.36, end: 0.2, own: 0.3, ...more,
});

/** by the names the pieces had (look.ts gives them out) */
export const SCALPS: Record<string, Style> = { hair_b: sidePart(1) };
export const BEARDS: Record<string, Style> = { beard_full: fullBeard(1.05), beard_short: fullBeard(0.8) };
