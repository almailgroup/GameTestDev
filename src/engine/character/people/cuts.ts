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
  /** how far apart the strays are, m */
  strays: number;
  /** where the mass's strands lie in their picture, m: across them, along them */
  uv(p: V3): [number, number];
  /** how coarse the mass is, times what the distance asks for */
  coarse: number;
  /** what share of the thickness the mass fills; how full of strands it is at the very edge, and how far in till it's solid, m */
  mass: number; thin: number; rim: number;
  /** bunches a metre; how far a lock strays from the combing by itself, radians; how much it turns in by at the most, radians a metre; how far along it's up at its layer (times the thickness there) */
  bunch: number; loose: number; stiff: number; up: number;
  /** how far past the edge a tip may hang, m */
  over: number;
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
    const mouth = (Math.hypot(ax / 0.0275, (p.y - 1.589) / 0.0088) - 1) * 0.0088, round = ease(0.092, 0.102, p.z) * ease(1.548, 1.556, p.y);
    const beard = Math.min(mix((p.beard - 0.3) * 0.014, 0.012, round), (along(CHEEK, p.z) - p.y) * 0.85, p.z > 0.09 ? mouth : 1);
    // the lip's own: from its border up to the nose, out to where it joins the beard
    const tache = p.z < 0.09 ? -1 : Math.min(p.y - 1.5985 + 0.004 * (ax / 0.025) ** 2, 1.6125 - 0.42 * Math.max(0, ax - 0.018) - p.y, (0.041 - ax) * 0.7) * 1.25;
    out.edge = Math.max(beard, tache);
    const low = ease(1.606, 1.574, p.y), chin = ease(0.045, 0.012, ax) * ease(0.095, 0.12, p.z), under = ease(-0.45, -0.85, p.n[1]);
    let t = mix(0.0045, 0.0125, low) + 0.0065 * chin * low - 0.004 * under * (1 - chin);
    t *= mix(0.3, 1, ease(0, 0.010, out.edge));
    // (short under the lower lip, or it would stand over the mouth)
    t *= mix(1, 0.5, ease(0.028, 0.018, ax) * ease(1.571, 1.581, p.y) * (1 - lip));
    out.thick = mix(t, 0.0068 * mix(0.5, 1, ease(0, 0.004, out.edge)), lip) * by;
    // down the cheeks and a little forward, off the chin; the moustache out from its middle and down
    out.way = [p.side * 0.10 * front, -1, mix(0.18, 0.30, front)];
    if (lip > 0) { const m = ease(0, 0.005, ax) * p.side; out.way = [mix(out.way[0], m * 1.0, lip), mix(-1, -mix(1, 0.55, ease(0, 0.010, ax)), lip), mix(out.way[2], 0, lip)]; }
  },
  long: (p, t) => mix(0.009 + t * 1.7, 0.015, onLip(...p)),
  wide: p => mix(mix(0.0050, 0.0080, ease(1.61, 1.57, p[1])), 0.0042, onLip(...p)),
  gap: 0.0085, apart: p => mix(mix(0.75, 1, ease(1.62, 1.59, p[1])), 0.42, onLip(...p)),
  strays: 0.018, uv: p => [0.4 + p[0] * 0.6 + p[2], 1.8 - p[1]],
  coarse: 0.75, mass: 0.55, thin: 0.4, rim: 0.005, bunch: 95, loose: 0.3, stiff: 28, up: 1.3, over: 0.004,
  twist: 0.9, tip: 0.55, side: 0.36, end: 0.2, own: 0.28, ...more,
});

/** the parting's place across the head, m to their left */
const PART = 0.034;

/** cut short, faded down the sides, long enough on top to stand up off the forehead and lie across from a parting */
const sidePart = (high: number, more: Partial<Style> = {}): Style => ({
  lay(p, out) {
    const top = ease(1.700, 1.728, p.y + 0.10 * Math.max(0, p.z - 0.06)), back = ease(-0.02, -0.06, p.z), left = ease(PART - 0.004, PART + 0.006, p.x);
    // (not in the ear)
    out.edge = Math.abs(p.x) > 0.064 && p.y > 1.59 && p.y < 1.632 && p.z > -0.008 && p.z < 0.020 ? -0.02 : (p.scalp - 0.42) * 0.022;
    const sides = mix(0.0022, 0.0095, ease(1.635, 1.700, p.y));
    const crest = mix(0.016, 0.030, ease(-0.05, 0.065, p.z)) * high;
    let t = mix(sides, mix(crest, 0.012, left), top);
    // (down to the skin's own line at the parting)
    t *= 1 - 0.72 * Math.exp(-(((p.x - PART) / 0.0042) ** 2)) * top * ease(-0.045, -0.015, p.z);
    out.thick = t * mix(0.45, 1, ease(0, 0.007, out.edge));
    const s: V3 = [0, -1, -0.5 * ease(-0.05, 0.03, p.z)];
    const over: V3 = left > 0.5 ? [0.8, -0.3, -0.45] : [-1, 0.1, mix(mix(-0.42, -1.1, ease(0.014, 0.003, out.edge)), -0.62, ease(0.03, -0.04, p.z))];
    const k = top * (1 - 0.75 * back);
    out.way = [mix(s[0], over[0], k), mix(s[1], over[1], k), mix(s[2], over[2], k)];
  },
  long: (p, t) => 0.013 + t * 1.6 + 0.034 * ease(1.700, 1.728, p[1] + 0.10 * Math.max(0, p[2] - 0.06)),
  wide: p => mix(0.0058, 0.0125, ease(1.69, 1.725, p[1])),
  gap: 0.0125, apart: p => mix(0.8, 1, ease(1.69, 1.72, p[1])),
  strays: 0.026, uv: p => [0.4 + p[2] - p[0] * 0.8, 1.9 - p[1] - p[0] * 0.6 - p[2] * 0.5],
  coarse: 1, mass: 0.7, thin: 0.2, rim: 0.007, bunch: 55, loose: 0.26, stiff: 30, up: 1.2, over: 0.006,
  twist: 0.8, tip: 0.5, side: 0.36, end: 0.2, own: 0.3, ...more,
});

/** by the names the pieces had (look.ts gives them out) */
export const SCALPS: Record<string, Style> = { hair_b: sidePart(1) };
export const BEARDS_: Record<string, Style> = { beard_full: fullBeard(1.05), beard_short: fullBeard(0.8) };
