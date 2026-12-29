/**
 * Haircuts and beards as numbers, for groom.ts to grow: at each place of a head, how far in from the edge of the cut
 * it is, how thick the hair stands there, and which way it's combed. Places are given on the kit's own head (metres,
 * as the body rests: the ears at y 1.633, z 0.003, the crown at 1.744, the chin's front at z 0.13), whoever's head it
 * really is, so a cheek line runs the same on every face.
 */
type V3 = [number, number, number];
export interface Place { x: number; y: number; z: number; /** 1 their left, -1 their right */ side: number; /** the way the skin faces */ n: V3; /** how much the skin's paint has growing there, 0 … 1 */ scalp: number; beard: number; tache: number }
export interface Lay { /** m; less than 0: outside it */ edge: number; /** m */ thick: number; way: V3; /** how much of it there is, 0 … 1 (thinning hair) */ full: number }
/** what's one man's own in a style: how long he wears it (-1 … 1), the side it's parted on, how far his hairline has gone back, how thin it is on top and how old he is (0 … 1) */
export interface Vary { long: number; part: 1 | -1; back: number; thin: number; pale: number; /** a hairline: how low across the forehead, how round at the temples, how much of a peak in the middle, 0 … 1 */ low: number; round: number; peak: number; /** a child's: lower and softer, and full at the sides, 0 … 1 */ young?: number }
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
  /** how far apart the strays are, m, and the fine hairs along its line (0: none) */
  strays: number; wisps: number;
  /** how uneven its line is, m; how many times the combing is evened out; how deep the mass is furrowed (a share of its thickness); how much one lock differs from the next in tone */
  ragged: number; even: number; furrow: number; mixed: number;
  /** a lock's waves: how far it swings, how long a wave is, m, how much of that is up and down, how many more points it takes; and what its strands are like (0 straight, 1 wavy, 2 curly, 3 coiled) */
  curl: { by: number; each: number; up: number; more: number; strands: number };
  /** an eyebrow */
  brow?: boolean;
  /** how much of the skin there is painted with short hair, 0 … 1: under it and where it's faded out */
  cover(p: Place): number;
  /** the same where its finest hairs aren't drawn one by one (a phone, and further off): the paint is all there is to soften its line */
  soft?(p: Place): number;
  /** m: thinner than this it's cropped to an even nap, with no locks */
  nap: number;
  /** how coarse the mass is, times what the distance asks for */
  coarse: number;
  /** what share of the thickness the mass fills, and how much it leaves free for the locks above it where hair is thick, m */
  mass: number; free: number;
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
  /** cropped: tufts of a few triangles each, one over the next all over the head like the nap of a cloth, not locks in layers */
  tuft?: boolean;
  /** the short hairs lying on the skin below it, where it's faded out: near by they are there, and the paint under them is only their shade */
  stubble?: Style;
  /** let down over the neck: falls.ts goes on from it */
  down?: boolean;
  /** how far to a side it's parted down to the skin, m */
  part?: number;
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

const STRAIGHT = { by: 0, each: 1, up: 0, more: 0, strands: 0 };

/** the cheek line a barber shaves: how high it runs, from the sideburn forward to the corner of the mouth */
const CHEEK = [[0.030, 1.650], [0.044, 1.622], [0.060, 1.607], [0.085, 1.5985], [0.108, 1.600], [0.120, 1.606]] as const;

/** how much a place is the upper lip's */
const onLip = (x: number, y: number, z: number): number => (z < 0.09 ? 0 : ease(1.591, 1.597, y) * ease(0.037, 0.028, Math.abs(x)));

/** how much a place is the cheek's, where a beard starts */
const cheek = (p: V3): number => ease(1.582, 1.594, p[1]) * ease(0.026, 0.034, Math.abs(p[0]));

/** a full beard, combed down, trimmed to a shape: `by` how thick (1: 20 mm at the chin) */
const fullBeard = (by: number, more: Partial<Style> = {}): Style => ({
  lay(p, out) {
    const ax = Math.abs(p.x), front = ease(0.07, 0.118, p.z), lip = onLip(p.x, p.y, p.z);
    // (outside the lips, below the cheek line, and as far down the neck as it grows: round the mouth the skin's paint is too coarse to say)
    const k = Math.hypot(ax / 0.0262, (p.y - 1.5895) / 0.0086), mouth = ((k - 1) * k) / Math.max(1, Math.hypot(ax / 0.0262 ** 2, (p.y - 1.5895) / 0.0086 ** 2)), round = ease(0.092, 0.102, p.z) * ease(1.548, 1.556, p.y);
    const beard = Math.min(mix((p.beard - 0.3) * 0.014, 0.012, round), (along(CHEEK, p.z) - p.y) * 0.85, p.z > 0.09 ? mouth : 1);
    // the lip's own: from its border up to the nose, out to where it joins the beard
    const tache = p.z < 0.09 ? -1 : Math.min(p.y - 1.5963 + 0.0025 * Math.min(1, ax / 0.028) ** 2, 1.6095 + 0.0015 * ease(0.016, 0.022, ax) - 0.42 * Math.max(0, ax - 0.022) - p.y, (0.041 - ax) * 0.7) * 1.25;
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
  gap: 0.0085, apart: p => mix(mix(0.75, 1, ease(1.62, 1.59, p[1])), 0.42, onLip(...p)) * mix(1, 0.72, ease(0.095, 0.115, p[2]) * ease(1.578, 1.568, p[1])),
  // (the chin and the moustache first, the sides last)
  pale: p => 0.16 * ease(0.05, 0.02, Math.abs(p[0])) * ease(1.585, 1.57, p[1]) + 0.06 * onLip(...p),
  // (short stiff hair, every one its own way: hardly any shine, least of all on the lip, where it would lie across a face like tape)
  shine: p => mix(0.7, 0.25, onLip(...p)),
  strays: 0.034, wisps: 0.0046, nap: 0, ragged: 0.0012, even: 0, furrow: 0.30, mixed: 0.10, curl: STRAIGHT,
  cover: p => ease(0.25, 0.6, Math.max(p.beard, p.tache)),
  coarse: 0.75, mass: 0.62, free: 0.004, // (the cheek's line fades in from the skin; the lip's and the jaw's are solid)
  rim: p => { const c = cheek(p); return [mix(0.4, 0, c), mix(0.006, 0.010, c)]; }, taper: p => { const c = cheek(p); return [mix(1, 0.12, c), mix(0.010, 0.017, c)]; }, bunch: 95, loose: 0.18, stiff: 70, up: 1.3, past: 0.0004, over: p => mix(0.0012, 0.001, ease(0.095, 0.105, p[2]) * ease(1.562, 1.572, p[1])),
  twist: 0.9, tip: 0.22, side: 0.45, end: 0.24, own: 0.6, ...more,
});


// ---- a man's head of hair --------------------------------------------------------------------------

/** a place as angles, times how far a head goes for them, m: round from the front, and up */
const flat = (x: number, y: number, z: number): [number, number] => [Math.atan2(Math.abs(x), z) * 0.08, Math.atan2(y - 1.62, Math.hypot(x, z - 0.01)) * 0.1];
/** a man's hairline: across the forehead, round a square corner at the temple, back a little, forward again to the temple's point, and in to the sideburn in front of the ear */
const LINE = ([[0, 1.7165, 0.083], [0.018, 1.7175, 0.081], [0.033, 1.7170, 0.0765], [0.0455, 1.712, 0.069], [0.0515, 1.704, 0.0632], [0.0555, 1.694, 0.0590], [0.0575, 1.684, 0.0580], [0.0595, 1.674, 0.0602], [0.0605, 1.666, 0.0596], [0.0625, 1.657, 0.0532], [0.0645, 1.647, 0.0446], [0.0655, 1.636, 0.0392], [0.066, 1.620, 0.0376], [0.0665, 1.604, 0.0366]] as const).map(([x, y, z]) => flat(x, y, z));
/** and how far down it grows behind that: over the ear, behind it, and across the neck, by how far forward */
const UNDER = [[-0.075, 1.586], [-0.045, 1.588], [-0.026, 1.597], [-0.015, 1.612], [-0.008, 1.640], [0.022, 1.6455], [0.026, 1.640], [0.029, 1.6135], [0.04, 1.6135]] as const;

/**
 * Somebody's own hairline, one side of it: across a forehead lower or higher (`low`), straight or rounded down to the
 * temples (`round`), with a peak in its middle or none; and gone back (`back`), first at the temples and least in the
 * middle. No two sides of a head are quite alike. As angles, like LINE.
 */
const lines = new WeakMap<Vary, [number, number][][]>();
function lineOf(v: Vary): [number, number][][] {
  let l = lines.get(v);
  if (!l) lines.set(v, (l = [1, -1].map(side => {
    const all: [number, number][] = [], n = LINE.length;
    for (let i = 0; i + 1 < n; i++) for (const t of i < 5 ? [0, 1 / 3, 2 / 3] : [0]) {
      // (a bend, not corners: through each point and on the way to the next but one)
      const at = (k: number) => LINE[Math.min(n - 1, Math.abs(k))]!, sx = (k: number) => (k < 0 ? -at(k)[0] : at(k)[0]), way = (a: number, b: number, c: number, d: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
      const x = way(sx(i - 1), sx(i), sx(i + 1), sx(i + 2)), y = way(at(i - 1)[1], at(i)[1], at(i + 1)[1], at(i + 2)[1]);
      const top = ease(0.066, 0.083, y), gone = v.back * ease(0, 0.04, x) * ease(0.062, 0.045, x), bow = ease(0.010, 0.050, x) * ease(0.0635, 0.055, x);
      // (and at the temples nearer to the face)
      const fore = (0.004 + 0.005 * v.round) * ease(0.040, 0.056, x) * ease(0.052, 0.068, y) * (1 - v.back);
      all.push([x - fore, y - top * (0.0120 + 0.0095 * v.low + 0.006 * v.round * bow * (1 - v.back) + 0.006 * v.peak * (1 - 0.7 * v.back) * Math.exp(-((x / 0.0085) ** 2)) + 0.0012 * Math.sin(x * 190 + side * 1.3 + v.low * 20)) + v.back * 0.010 * ease(0.06, 0.04, x) + gone * 0.019]);
    }
    all.push(LINE[n - 1]!);
    return all;
  })));
  return l;
}

/** how far behind a hairline (as angles) a place is, m; less than 0: on the face */
function behind(p: Place, line: readonly (readonly [number, number])[]): number {
  const [a, h] = flat(p.x, p.y, p.z);
  let near = 1, inside = 0, high = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [x0, y0] = line[i]!, [x1, y1] = line[i + 1]!, ex = x1 - x0, ey = y1 - y0, t = Math.min(1, Math.max(0, ((a - x0) * ex + (h - y0) * ey) / (ex * ex + ey * ey))), l = Math.hypot(a - x0 - ex * t, h - y0 - ey * t);
    near = Math.min(near, l); high = Math.max(high, y0);
    // (is the line above it, seen from the face's side)
    if (y0 > h !== y1 > h) { if (a < x0 + ((h - y0) / ey) * ex) inside ^= 1; }
  }
  if (h > high) inside = 0;
  return inside ? -near : near;
}
/** how far in from where hair grows a place is, m (less than 0: outside) */
function grows(p: Place, v: Vary): number {
  if (p.y < 1.575 || (p.z > 0.01 && p.y < 1.606)) return -0.02;
  let d = 1;
  if (p.z > 0.01) d = behind(p, lineOf(v)[p.x < 0 ? 1 : 0]!);
  // (not in the ear)
  if (Math.abs(p.x) > 0.05) d = Math.min(d, (Math.hypot((p.y - 1.629) / 0.019, (p.z - 0.004 - (p.y - 1.629) * 0.15) / 0.011) - 1) * 0.011, p.y - along(UNDER, p.z));
  else if (p.z < 0) d = Math.min(d, p.y - along(UNDER, p.z));
  return d;
}

/** how much a place is the top of the head, 0 … 1, not a side of it */
const upper = (p: { y: number; z: number }, low = 1.700): number => ease(low, low + 0.028, p.y + 0.5 * Math.max(0, p.z - 0.055));
/** how much a place is the forehead's hairline, 0 … 1 */
const front = (p: V3): number => ease(0.045, 0.07, p[2]) * ease(1.664, 1.690, p[1]);
const nape = (p: V3): number => ease(-0.01, -0.04, p[2]) * ease(1.67, 1.64, p[1]);
/** the whorl hair grows round, at the back of the top */
const WHORL: V3 = [0.012, 1.738, -0.047];
/** out from the whorl, turning as it leaves it */
const fromWhorl = (p: Place, part: number, turn = 0.8): V3 => {
  const d: V3 = [p.x - WHORL[0] * part, p.y - WHORL[1], p.z - WHORL[2]], l = Math.hypot(...d) || 1, k = (turn * part * 0.02) / (0.02 + l);
  return [d[0] / l + (p.n[1] * d[2] - p.n[2] * d[1]) / l * k, d[1] / l, d[2] / l + (p.n[0] * d[1] - p.n[1] * d[0]) / l * k];
};
const down = (p: Place): V3 => [0, -1, -0.45 * ease(-0.05, 0.03, p.z) + 0.25 * ease(1.66, 1.64, p.y) * ease(0.02, 0.03, p.z)];

interface Cut {
  /** faded: where the hair starts to have any depth, how high it has all of it, and how much stubble is left at the bottom, 0 … 1 */
  fade: readonly [number, number, number];
  /** how thick at the sides, m; on top; which way it's combed there; how much a place is the top */
  side: number; top(p: Place): number; way(p: Place): V3; upper?(p: Place): number;
  /** how much of it there is */
  full?(p: Place): number;
  /** a lock's length on top beyond what its thickness asks, m */
  more: number;
  style?: Partial<Style>;
}
/** a haircut from what a barber would ask */
/** where a cut is faded out, short hairs: `low` is where the hair has no more depth, `much` how much of them there is */
const stubble = (low: (x: number, z: number) => number, much: (p: Place) => number, base: Omit<Style, "cover" | "lay">): Style => ({
  ...base, tuft: true, stubble: undefined,
  lay(p, out) {
    const y = low(p.x, p.z), at = much(p);
    out.edge = at > 0.05 && (p.z < 0.012 || p.scalp > 0.2) ? Math.min(0.02, (at - 0.05) * 0.03, (y + 0.012 - p.y) * 0.9) : -0.01; out.thick = 0.0016; out.way = down(p); out.full = Math.min(1, at * 1.15);
  },
  cover: () => 0, long: () => 0.0055, wide: () => 0.0050, gap: 0.0043, apart: () => 1, shine: () => 0.3, strays: 0, wisps: 0, nap: 0, ragged: 0.002, even: 6, furrow: 0, mixed: 0.1, curl: STRAIGHT, mass: 1, coarse: 1.5, shade: 0.55,
  rim: () => [0.3, 0.008], taper: () => [0.8, 0.001], loose: 0.35, up: 0.4, past: 0.002, over: () => 0.004, twist: 0.1, tip: 0.8, side: 0.7, end: 0.5, own: 0.3,
});

function cut(v: Vary, o: Cut): Style {
  const up = o.upper ?? upper, soft = ease(0.8, 0.4, o.fade[2]);
  // (down the neck it tapers: lowest in the middle, round at the corners behind the ears)
  const low = (x: number, z: number) => o.fade[0] - 0.010 * ease(-0.02, -0.07, z) + ease(-0.015, -0.045, z) * mix(-0.005, 0.013, ease(0.014, 0.050, Math.abs(x)));
  const cover = (p: Place): number => {
    const e = grows(p, v), y = low(p.x, p.z);
    // (on the forehead not under its first hairs: it would show there as a dark band)
    return 0.9 * mix(ease(-0.001, 0.016, e), Math.max(ease(0.004, 0.018, e), 0.42 * ease(-0.005, 0.002, e)), front([p.x, p.y, p.z])) * mix(o.fade[2] * ease(y - 0.038, y - 0.004, p.y), 1, ease(y - 0.02, y + 0.008, p.y)) * mix(1, ease(1.592, 1.620, p.y), ease(0.01, -0.02, p.z)) * (o.full ? o.full(p) : 1);
  };
  const all: Style = {
    lay(p, out) {
      const e = grows(p, v), y = low(p.x, p.z), k = up(p), side = mix(0.0014, o.side, ease(y, o.fade[1], p.y));
      out.edge = Math.min(e, (p.y - y) * 0.9);
      out.thick = mix(side, o.top(p), k);
      const a = down(p), b = o.way(p), c = k * (1 - 0.6 * ease(-0.03, -0.07, p.z));
      out.way = [mix(a[0], b[0], c), mix(a[1], b[1], c), mix(a[2], b[2], c)];
      out.full = o.full ? o.full(p) : 1;
    },
    cover,
    long: (p, t) => 0.018 + t * 1.8 + o.more * up({ x: p[0], y: p[1], z: p[2] } as Place),
    wide: p => mix(0.0080, 0.0100, upper({ y: p[1], z: p[2] })) * mix(1, 0.78, v.pale),
    gap: 0.0125, apart: p => mix(0.72, 0.9, upper({ y: p[1], z: p[2] })),
    // (the temples first, the top last)
    pale: p => 0.14 * ease(1.70, 1.655, p[1]) * ease(-0.03, 0.02, p[2]) - 0.08 * ease(1.70, 1.73, p[1]),
    shine: p => mix(0.6, 0.85, ease(1.69, 1.72, p[1])) * mix(1, 0.55, front(p)),
    strays: 0.03, wisps: 0.0036, nap: 0.0036, ragged: 0.0035, even: 14, furrow: 0.42, mixed: 0.09, curl: STRAIGHT,
    coarse: 0.85, mass: 0.72, free: 0.0030,
    rim: p => [0, mix(mix(0.010, 0.022, Math.max(nape(p), soft * ease(0.035, 0.02, p[2]))), 0.011, front(p))],
    taper: p => { const f = front(p); return [mix(0.12, 0.1, f), mix(mix(0.016, 0.028, Math.max(nape(p), soft * ease(0.035, 0.02, p[2]))), 0.034, f)]; },
    bunch: 70, loose: 0.3, stiff: 45, up: 1.2, past: 0.0018, over: p => mix(0.002, 0.005, ease(1.61, 1.64, p[1])),
    twist: 0.6, tip: 0.35, side: mix(0.52, 0.32, v.pale), end: mix(0.28, 0.1, v.pale), own: mix(0.8, 0.45, v.pale), ...o.style,
  };
  all.stubble = stubble(low, cover, all);
  return all;
}

/** how far across a parting is, m; with how deep a line it leaves */
const PART = 0.034;
const parted = (p: Place, v: Vary, at = PART): number => Math.exp(-(((p.x * v.part - at) / 0.0042) ** 2)) * ease(-0.045, -0.015, p.z);

/** short at the sides, long enough on top to stand up off the forehead and lie across from a parting */
const sidePart = (v: Vary): Style => cut(v, {
  fade: [1.622, 1.692, 0.55], side: 0.0088 + 0.002 * v.long, more: 0.034,
  top: p => mix(mix(0.016, 0.030, ease(-0.05, 0.065, p.z)) * (1 + 0.22 * v.long), 0.012, ease(PART - 0.004, PART + 0.006, p.x * v.part)) * (1 - 0.72 * parted(p, v)),
  way: p => {
    if (p.x * v.part > PART + 0.001) return [0.8 * v.part, -0.3, -0.45];
    // (up and back off the forehead, and only then across)
    const quiff = ease(0.018, 0.004, grows(p, v)) * ease(0.045, 0.07, p.z);
    return [-mix(1, 0.4, quiff) * v.part, mix(0.1, 0.7, quiff), mix(mix(-0.42, -1.1, quiff), -0.62, ease(0.03, -0.04, p.z))];
  },
});

/** combed straight back off the forehead: `high` how thick at the front, m; `wet`: lying flat and shiny */
const back = (v: Vary, high: number, wet: boolean): Style => cut(v, {
  fade: wet ? [1.616, 1.680, 0.7] : [1.628, 1.700, 0.45], side: wet ? 0.0085 : 0.0065, more: 0.045,
  top: p => mix(wet ? 0.011 : 0.014, high * (1 + 0.2 * v.long), ease(-0.04, 0.07, p.z)),
  // (a quiff goes up before it goes back, and a little to the side)
  way: p => { const up = ease(0.022, 0.004, grows(p, v)) * ease(0.045, 0.07, p.z); return [p.x * 3 - 0.18 * v.part * (wet ? 0.3 : 1), mix(0.05, wet ? 0.5 : 1.3, up), -1]; },
  style: wet ? { shine: () => 1, loose: 0.12, past: 0.0012, furrow: 0.24, bunch: 95, taper: p => { const f = front(p); return [mix(0.14, 0.2, f), mix(mix(0.016, 0.026, nape(p)), 0.02, f)]; } } : { loose: 0.34 },
});

/** forward over the forehead: from the whorl to a fringe */
const fringe = (v: Vary, o: { side: number; top: number; low: number; fade: readonly [number, number, number]; aside?: number; curl?: Style["curl"]; loose?: number }): Style => cut(v, {
  fade: o.fade, side: o.side, more: 0.028 + o.low,
  top: p => mix(0.016, o.top, ease(-0.05, 0.05, p.z)) * (1 + 0.2 * v.long),
  way: p => { const d = fromWhorl(p, v.part), f = ease(0.0, 0.06, p.z); return [d[0] * mix(1, 0.4, f) - (o.aside ?? 0.35) * v.part * f, d[1], d[2] + 0.4 * f]; },
  // (it hangs over its own line as far as the fringe is long)
  style: { over: p => mix(mix(0.002, 0.006, ease(1.61, 1.64, p[1])), o.low, front(p)), shine: p => mix(mix(0.6, 0.85, ease(1.69, 1.72, p[1])), 0.22, front(p)), taper: p => { const f = front(p); return [mix(0.12, 0.42, f), mix(mix(0.016, 0.026, nape(p)), 0.02, f)]; }, loose: o.loose ?? 0.3, ...(o.curl ? { curl: o.curl } : {}) },
});

/** cut to one length all over with a machine, by how long that is, m */
const cropped = (v: Vary, high: number, fade: readonly [number, number, number], more: Partial<Style> = {}): Style => cut(v, {
  fade, side: high * 0.8, more: 0.004, top: () => high, way: p => fromWhorl(p, v.part),
  style: { tuft: true, nap: 0.0004, strays: 0.05, wisps: 0.004, furrow: 0.2, mass: 0.6, coarse: 1.05, loose: 0.7, shine: () => 0.35, long: (_, t) => 0.006 + t * 1.3, wide: () => 0.0052, gap: 0.0085, apart: () => 0.5, own: 0.9, taper: p => { const f = front(p); return [mix(0.12, 0.5, f), mix(0.022, 0.012, f)]; }, ...more },
});

const WAVY = { by: 0.0024, each: 0.030, up: 0.5, more: 3, strands: 1 }, CURLY = { by: 0.0042, each: 0.021, up: 0.9, more: 6, strands: 2 }, COILED = { by: 0.0022, each: 0.011, up: 1, more: 2, strands: 3 };
/** curls: out from the head every way more than along it, clumped, each its own spiral */
const curls = (v: Vary, o: { side: number; top: number; fade: readonly [number, number, number]; curl: Style["curl"]; ball?: boolean }): Style => cut(v, {
  fade: o.fade, side: o.side, more: o.ball ? 0 : 0.012,
  top: p => o.top * (1 + 0.2 * v.long) * (o.ball ? 1 : mix(0.75, 1, ease(-0.06, 0.05, p.z))),
  ...(o.ball ? { upper: p => ease(1.66, 1.71, p.y + 0.10 * Math.max(0, p.z - 0.06)) } : {}),
  way: p => {
    const d = fromWhorl(p, v.part, 1.4), x = 0.5 * Math.sin(p.z * 90), z = 0.5 * Math.sin(p.x * 80 + p.y * 60);
    // (coils stand up off a forehead: combed over its edge they were cut there, and the front was bare)
    const k = o.curl === COILED ? 0.75 * ease(0.045, 0.010, grows(p, v)) * ease(0.02, 0.05, p.z) : 0;
    return [mix(d[0], p.x * 8, k) + x, mix(d[1], 1, k), mix(d[2], -0.5, k) + z];
  },
  style: {
    curl: o.curl, even: 1, loose: 1.3, up: o.curl === COILED ? 0.5 : 0.8, past: 0.0035, mass: o.curl === COILED ? 0.86 : 0.76, shade: o.curl === COILED ? 0.6 : 1, free: o.ball ? 0.0032 : o.curl === COILED ? 0.0026 : 0.0040, coarse: o.curl === COILED ? 0.74 : 0.86, furrow: o.curl === COILED ? 0.34 : 0.4, bunch: o.curl === COILED ? 62 : 55, twist: 2.2, shine: () => (o.curl === COILED ? 0.14 : 0.75),
    long: (_, t) => (o.curl === COILED ? 0.014 + t * 0.3 : 0.030 + t * 0.5), wide: () => (o.ball ? 0.0115 : o.curl === COILED ? 0.0066 : 0.0075), apart: p => (o.curl === COILED ? 0.62 : mix(1.05, 0.72, ease(1.70, 1.725, p[1] + 0.2 * Math.max(0, p[2] - 0.04)))), strays: o.curl === COILED ? 0.02 : 0.03, own: o.curl === COILED ? 0.3 : 0.95,
    taper: p => { const f = front(p); return o.ball ? [mix(0.10, 0.06, f), mix(0.026, 0.050, f)] : [mix(0.12, 0.2, f), mix(0.018, 0.026, f)]; }, over: p => mix(0.002, o.curl === COILED ? 0.003 : 0.006, front(p)), wisps: 0.0044, ...(o.curl === COILED ? { side: 0.30, end: 0.12, tip: 0.6 } : {}),
  },
});

/** the top gone: a horseshoe of it left round the sides and the back, and a shadow of the rest */
const horseshoe = (v: Vary): Style => {
  const s = cut(v, { fade: [1.616, 1.668, 0.7], side: 0.0062 + 0.002 * v.long, more: 0, top: () => 0.004, way: down, style: { pale: () => 0.05, wisps: 0.0042, strays: 0.05 } });
  // (how far below the bald part's edge a place is: lower at the temples, higher at the back)
  const below = (p: Place): number => mix(1.690, 1.698, ease(0.02, -0.05, p.z)) - 0.008 * v.thin + 0.05 * Math.max(0, -p.z - 0.05) + 0.0045 * Math.sin(p.x * 70 + p.z * 110 + 9 * v.part) * Math.sin(p.z * 47 + 1.3) - p.y;
  return { ...s, lay(p, out) { s.lay(p, out); const b = below(p); out.edge = Math.min(out.edge, b); out.full = ease(-0.002, 0.026, b); }, cover: p => s.cover(p) * mix(0.05, 1, ease(-0.012, 0.014, below(p))), rim: () => [0, 0.013], taper: () => [0.12, 0.018] };
};
/** gone thin: a high forehead, the scalp showing through on top and at the crown, what's left combed back or across */
const thinning = (v: Vary): Style => {
  const w: Vary = { ...v, back: 0.75 + 0.35 * v.back }, crown = (p: Place): number => ease(0.050, 0.018, Math.hypot(p.x, (p.y - 1.735) * 0.8, p.z + 0.035));
  return cut(w, {
    fade: [1.616, 1.680, 0.7], side: 0.0075, more: 0.02, top: p => mix(0.007, 0.010, ease(-0.05, 0.06, p.z)), full: p => 1 - upper(p) * mix(0.32, 0.62, Math.max(crown(p), 0.5 * v.thin)),
    way: p => [-0.5 * v.part + p.x * 2, 0, -1], style: { furrow: 0.12, past: 0.0012, loose: 0.16 },
  });
};
/** long enough to cover the ears and lie on the neck: `mid`: parted in the middle */
const longer = (v: Vary, mid: boolean): Style => {
  const at = mid ? 0.002 : 0.030, s = cut(v, {
    fade: [1.60, 1.64, 1], side: 0.014 + 0.003 * v.long, more: 0.05,
    top: p => 0.019 * (1 + 0.2 * v.long) * (1 - 0.6 * parted(p, v, at)),
    way: p => { const s = p.x * v.part > at ? v.part : -v.part, up = ease(0.022, 0.004, grows(p, v)) * ease(0.045, 0.07, p.z); return [s, mix(-0.1, 0.5, up), mix(-0.5, -0.9, up)]; },
    style: {
      curl: WAVY, loose: 0.22, over: p => mix(0.012, 0.004, front(p)), rim: p => [mix(0.3, 0, front(p)), 0.010], wide: () => 0.0098, gap: 0.0135,
      taper: p => { const f = front(p); return [mix(0.5, 0.14, f), mix(0.014, 0.03, f)]; },
    },
  });
  // (over the top of the ear and down behind it)
  return { ...s, lay(p, out) { s.lay(p, out); if (p.z < 0.02 && p.z > -0.03 && p.y > 1.632) { out.edge = Math.max(out.edge, Math.min(p.y - 1.632, 0.03)); out.thick = Math.max(out.thick, 0.011); } } };
};

// ---- a woman's: how it lies on her head; what hangs from there is falls.ts's ------------------------

/** round the ears, how far off them, m */
const offEar = (p: Place): number => (Math.abs(p.x) > 0.05 ? (Math.hypot((p.y - 1.629) / 0.019, (p.z - 0.004 - (p.y - 1.629) * 0.15) / 0.011) - 1) * 0.011 : 1);
/** inside her neck: from the middle of a head some of that is seen first */
const throat = (p: Place): boolean => p.y < 1.630 && p.z > -0.040 && Math.abs(p.x) < 0.040;
/** a woman's hairline: high in the middle of the forehead, round, bending down to the temples with no corner, and in to a fine point in front of the ear */
const ROUND = ([[0, 1.7160, 0.0835], [0.013, 1.7153, 0.0820], [0.025, 1.7125, 0.0790], [0.036, 1.7075, 0.0745], [0.0450, 1.7000, 0.0690], [0.0515, 1.6900, 0.0640], [0.0555, 1.6790, 0.0605], [0.0585, 1.6680, 0.0575], [0.0605, 1.6570, 0.0520], [0.0625, 1.6460, 0.0445], [0.0640, 1.6360, 0.0385], [0.0650, 1.6260, 0.0350]] as const).map(([x, y, z]) => flat(x, y, z));
const hers = new WeakMap<Vary, [number, number][][]>();
/** hers alone: up to a finger's breadth lower than another's (a girl's lower still, and nearer in at the temples), rounder or flatter across, with a little peak or none; no two sides quite alike */
const roundOf = (v: Vary): [number, number][][] => {
  let l = hers.get(v);
  if (!l) hers.set(v, (l = [1, -1].map(side => ROUND.map(([x, y]): [number, number] => { const top = ease(0.050, 0.072, y), young = v.young ?? 0; return [x - (0.003 * v.round + 0.0035 * young) * (1 - top) * ease(0.030, 0.050, y), y - top * (0.0070 + 0.0095 * v.low + 0.0030 * young + 0.004 * v.round * ease(0.008, 0.05, x) + 0.0035 * v.peak * Math.exp(-((x / 0.010) ** 2)) + 0.0009 * Math.sin(x * 170 + side * 1.4 + v.low * 20))]; }))));
  return l;
};
/** in from the line a woman's hair starts at, m: over the face hers alone, down the neck lowest a little to either side of the middle */
const herLine = (p: Place, v: Vary): number => {
  if (throat(p)) return -1;
  const x = Math.abs(p.x), back = ease(0.004, -0.018, p.z);
  const nape = 1.592 - 0.012 * v.round - 0.006 * Math.exp(-(((x - 0.022) / 0.011) ** 2)) + 0.45 * Math.max(0, x - 0.034) + 0.22 * Math.max(0, p.z + 0.055);
  const face = back < 1 ? Math.min(p.z > 0.01 ? behind(p, roundOf(v)[p.x < 0 ? 1 : 0]!) : 0.012, p.y > 1.655 ? 1 : Math.min((p.y - 1.622 - 0.006 * v.round) * 0.8, 0.052 + 0.5 * (p.y - 1.655) - p.z)) : 0;
  return Math.min(offEar(p), back > 0 ? mix(face, (p.y - nape) * 0.9, back) : face);
};
/** how much of it there is, so far in from its line: a few fine hairs at first with the skin between them, and all of it two finger's breadths on */
const sparse = (e: number, far = 0.020): number => mix(0.10, 1, ease(0, far, e));
/** the finest short hairs along a hairline that hair is combed off (`line`: how far in from it), thinning out over it onto the skin: without them a hairline is an edge */
const fringed = (all: Style, line: (p: Place) => number): Style => ({
  ...all, stubble: { ...stubble(() => 0, () => 1, all), lay(p, out) {
    all.lay(p, out);
    const e = throat(p) ? -1 : line(p);
    out.edge = Math.min(e + 0.006, 0.024 - e); out.thick = 0.0013; out.full = 0.62 * ease(-0.004, 0.016, e);
  }, rim: () => [1, 0.001] },
});
/** a cut on her line, `low` m down over the forehead */
const onHer = (v: Vary, s: Style, low = 0): Style => {
  const line = (p: Place) => { const e = herLine(p, v); return low ? e + low * front([p.x, p.y, p.z]) * ease(-low * 1.3, 0, e) : e; };
  const painted = (p: Place, from: number, to: number) => 0.85 * ease(from, to, herLine(p, v)) * mix(1, ease(1.575, 1.600, p.y), ease(0.01, -0.02, p.z));
  return fringed({ ...s, lay(p, out) { s.lay(p, out); out.edge = line(p); out.full *= sparse(out.edge, (low ? 0.010 : 0.020) * (1 - 0.35 * (v.young ?? 0))); }, ragged: 0.002, cover: p => painted(p, 0.001, 0.020), soft: p => painted(p, -0.007, 0.008) }, line);
};

/** a number of a place's own, 0 … 1: no two locks beside each other are of one width */
const some = (p: V3): number => { const s = Math.sin(p[0] * 9301.7 + p[1] * 4931.3 + p[2] * 7129.9) * 43758.5453; return s - Math.floor(s); };
/** where a ponytail is tied, a plait starts, a bun sits: on the kit's own (his) head, as everything here */
export const TIES = { pony: [0, 1.690, -0.088], braid: [0, 1.622, -0.088], bun: [0, 1.668, -0.096], bunch: [0.066, 1.678, -0.036], plaits: [0.058, 1.628, -0.052] } as const satisfies Record<string, V3>;
/** combed off the face to where it's tied (`to`) */
const drawn = (v: Vary, to: readonly [number, number, number], thick: number): Style => {
  // (tied on both sides: each half to its own, from a parting all the way down the middle)
  const two = to[0] > 0, middle = (p: Place, wide: number) => (two ? Math.exp(-((p.x / wide) ** 2)) : 0);
  const s = onHer(v, cut(v, { fade: [1.55, 1.56, 1], side: thick, more: 0.05, top: () => thick, way: () => [0, 0, -1], style: {
    furrow: 0.2, bunch: 80, loose: 0.08, past: 0.0008, mass: 0.92, free: 0.0013, shine: () => 0.95, strays: 0.036, up: 1, own: 0.5, even: 6, shade: 0.7,
    wide: p => 0.0115 * mix(0.45, 1.5, some(p)), gap: 0.0145, apart: () => 1, taper: () => [0.12, 0.030], rim: () => [1, 0.001], over: () => 0.004,
  } }));
  return { ...s, lay(p, out) {
    s.lay(p, out);
    const d: V3 = [(two && p.x < 0 ? -to[0] : to[0]) - p.x, to[1] - p.y, to[2] - p.z], far = Math.hypot(d[0], d[1], d[2]), up = upper(p);
    out.way = [d[0] / far, d[1] / far, d[2] / far];
    // (loosely: it stands up over the crown behind the line, and full at the temples, where a tight one would leave a man's crop to be seen from the front; gathered in at the tie)
    out.thick = thick * (1 + 0.15 * v.long) * mix(1.05 + 0.5 * (v.young ?? 0), 2.15, up * ease(0.095, 0.045, p.z) * mix(1, 0.8, ease(-0.03, -0.07, p.z))) * mix(0.8, 1, ease(0.01, 0.04, far)) * (1 - 0.4 * (two ? 0 : parted(p, v, 0.014) * up * ease(-0.02, 0.03, p.z))) * (1 - 0.65 * middle(p, 0.0045));
  }, ...(two ? { cover: (p: Place) => s.cover(p) * (1 - 0.8 * middle(p, 0.0022)) } : {}) };
};
/** let down from a parting `at` m to one side, over the ears */
const loose = (v: Vary, at: number, thick: number, more: Partial<Style> = {}): Style => {
  const s = drawn(v, [0, 1.6, 0], thick), line = (p: Place) => (p.y < 1.634 ? -0.02 : Math.min(behind(p, roundOf(v)[p.x < 0 ? 1 : 0]!), p.y - 1.634));
  const painted = (p: Place, from: number, to: number, wide = 0.0125) => 0.85 * (p.z > 0.01 ? ease(from, to, line(p)) : 1) * ease(1.600, 1.625, p.y) * (1 - 0.95 * Math.exp(-(((p.x * v.part - at) / wide) ** 2)) * ease(-0.050, -0.030, p.z));
  return fringed({ ...s, lay(p, out) {
    // (over the ears it goes on: it hangs there; and from the parting it falls over the corners of the forehead)
    const over = Math.abs(p.x) > 0.045 ? Math.min(0.036 - p.z, p.y - 1.606) * 0.8 : -1, e = Math.max(p.z > 0.01 ? line(p) : (p.scalp - 0.42) * 0.022, over);
    const side = p.x * v.part > at ? v.part : -v.part, k = upper(p), round = Math.atan2(p.x, 0.01 - p.z), apart = parted(p, v, at);
    // (it goes over into what hangs here higher, there lower, lock by lock: all round at one height that was the brim of a cap)
    out.edge = e - 0.018 * (0.5 + 0.3 * Math.sin(round * 19 + 9 * v.long) + 0.2 * Math.sin(round * 37 + 7 * v.low)) * ease(0.035, 0.015, p.z) * ease(1.655, 1.625, p.y);
    out.full = p.z > 0.045 ? sparse(e, 0.015) : 1;
    out.thick = thick * (1 + 0.15 * v.long) * mix(1.25 + 0.4 * (v.young ?? 0), mix(1.25, 1.9, Math.exp(-((p.x / 0.045) ** 2))) * mix(0.7, 1, ease(0.085, 0.035, p.z)), k) * (1 - 0.6 * mix(0.4, 1, ease(-0.01, 0.05, p.z)) * apart * k);
    // (to either side from the parting, and round from where that ends at the crown)
    const x = p.x - at * v.part, z = Math.min(0, p.z + 0.035), l = Math.hypot(x, z) || 1, far = ease(0, -0.012, z);
    out.way = [mix(side, x / l, far) * k, mix(-1, -0.35, k), mix(mix(-0.12, -0.18 * ease(0.09, 0.04, p.z), k), z / l * k, far)];
  }, down: true, part: at * v.part, shade: 0.5, even: 3, taper: p => [mix(0.6, 0.15, front(p)), mix(0.012, 0.026, front(p))], over: p => mix(0.012, 0.0015, ease(0.02, 0.05, p[2])),
  // (along the parting the scalp is to be seen)
  cover: p => painted(p, 0.001, 0.018), soft: p => painted(p, -0.007, 0.007, 0.007), ...more },
  // (over the face: round the ears it hangs)
  p => (p.z > 0.045 ? line(p) : -1));
};

/** by the names look.ts gives them (the kit's own piece of the name isn't drawn) */
export const SCALPS: Record<string, (v: Vary) => Style> = {
  hair_b: sidePart,
  hair_quiff: v => back(v, 0.036, false),
  hair_slick: v => back(v, 0.016, true),
  hair_fringe: v => fringe(v, { side: 0.0085, top: 0.020, low: 0.012, fade: [1.622, 1.690, 0.5] }),
  hair_mop: v => fringe(v, { side: 0.0125, top: 0.030, low: 0.016, fade: [1.606, 1.655, 1], aside: 0.7, curl: WAVY, loose: 0.45 }),
  hair_crop: v => fringe(v, { side: 0.0050, top: 0.0125, low: 0.004, fade: [1.632, 1.700, 0.55], aside: 0.15, loose: 0.4 }),
  hair_fade: v => cropped(v, 0.0085 + 0.002 * v.long, [1.652, 1.712, 0.25]),
  // (a machine's shortest: stubble a finger can feel, tuft by tuft, the scalp's shade between)
  hair_buzz: v => { const s = cropped(v, 0.0052 + 0.0006 * v.long, [1.618, 1.67, 0.75], { strays: 9, long: () => 0.0085, wide: () => 0.0042, apart: () => 0.47, shine: () => 0.2, mass: 0.35, up: 0.8 }); return { ...s, cover: p => 0.85 * s.cover(p) }; },
  hair_wavy: v => fringe(v, { side: 0.0105, top: 0.027, low: 0.003, fade: [1.614, 1.670, 0.8], aside: 1.0, curl: WAVY, loose: 0.4 }),
  hair_curls: v => curls(v, { side: 0.0095, top: 0.027, fade: [1.625, 1.700, 0.5], curl: CURLY }),
  hair_curls_long: v => curls(v, { side: 0.020, top: 0.034, fade: [1.605, 1.645, 1], curl: CURLY }),
  hair_tight: v => curls(v, { side: 0.0048, top: 0.0085, fade: [1.640, 1.700, 0.45], curl: COILED }),
  hair_afro: v => curls(v, { side: 0.028, top: 0.042, fade: [1.612, 1.665, 0.9], curl: COILED, ball: true }),
  hair_top: v => curls(v, { side: 0.0045, top: 0.030, fade: [1.660, 1.705, 0.25], curl: COILED }),
  // (shaved: only its shadow)
  hair_shaved: v => ({ ...cropped(v, 0.001, [1.60, 1.62, 1], { mass: 0, nap: 1, wisps: 0, strays: 9 }), stubble: undefined, cover: p => 0.5 * ease(0, 0.018, grows(p, v)) * mix(1, ease(1.592, 1.620, p.y), ease(0.01, -0.02, p.z)) }),
  hair_bald: horseshoe,
  hair_thin: thinning,
  hair_long_m: v => longer(v, false),
  hair_middle: v => longer(v, true),
  hair_sides: v => cropped(v, 0.0062, [1.622, 1.680, 0.6]),
  // hers
  hair_pixie: v => ({ ...onHer(v, fringe(v, { side: 0.0125, top: 0.022, low: 0.010, fade: [1.590, 1.640, 1], aside: 0.9, loose: 0.24 }), 0.004), coarse: 0.95 }),
  // (evenly lit: a tuft darker than the round it lies on was a hole in it)
  hair_cloud: v => ({ ...onHer(v, curls(v, { side: 0.038, top: 0.050, fade: [1.600, 1.650, 1], curl: COILED, ball: true }), 0.004), shade: 0.45, mixed: 0.05, own: 0.2 }),
  // (what a shayla laid loosely leaves to be seen: combed flat under it, back from the brow)
  hair_under: v => { const s = drawn(v, [0, 1.66, -0.09], 0.0040); return { ...s, stubble: { ...s.stubble!, lay(p, out) { s.stubble!.lay(p, out); if (p.z < 0.02) out.edge = -1; } }, strays: 0.02, past: 0, free: 0.0006, up: 0.3, over: () => 0.002, lay(p, out) { s.lay(p, out); out.thick = Math.min(out.thick, mix(0.0032, 0.0062, ease(0.045, 0.075, p.z))); } }; },
  // (off the forehead up and back: combed over its edge the curls were cut there, and the front of it was bare)
  hair_ringlets: v => { const s = onHer(v, curls(v, { side: 0.028, top: 0.034, fade: [1.590, 1.630, 1], curl: CURLY }), 0.004); return { ...s, lay(p, out) { s.lay(p, out); const k = 0.85 * ease(0.050, 0.015, out.edge) * ease(0.01, 0.04, p.z); out.way = [mix(out.way[0], p.x * 9, k), mix(out.way[1], 1, k), mix(out.way[2], -0.4, k)]; } }; },
  hair_pony: v => drawn(v, TIES.pony, 0.0105), hair_braid: v => drawn(v, TIES.braid, 0.0105), hair_bun: v => drawn(v, TIES.bun, 0.0105),
  // (little girls': in two, over the ears or behind them)
  hair_bunches: v => drawn(v, TIES.bunch, 0.0095), hair_plaits: v => drawn(v, TIES.plaits, 0.0095),
  hair_long: v => loose(v, 0.002, 0.0115), hair_wave: v => loose(v, 0.022, 0.0140, { curl: WAVY, loose: 0.2 }), hair_bob: v => loose(v, 0.018, 0.0140),
};

/** only some of a full beard: `where` how far in from the edge of that a place is, m */
const partOf = (whole: Style, where: (p: Place) => number, more: Partial<Style> = {}): Style => ({ ...whole, lay(p, out) { whole.lay(p, out); out.edge = Math.min(out.edge, where(p)); out.thick *= mix(0.45, 1, ease(0, 0.008, out.edge)); }, cover: p => whole.cover(p) * ease(-0.004, 0.006, where(p)), ...more });
const lipOnly = (p: Place): number => (p.z < 0.085 ? -0.02 : Math.min(p.y - 1.5930 + 0.12 * Math.max(0, Math.abs(p.x) - 0.024), 0.0355 - Math.abs(p.x)));
/** round the mouth and on the chin */
const chinOnly = (p: Place): number => (p.z < 0.075 ? -0.02 : mix(0.033, 0.028, ease(1.58, 1.555, p.y)) - Math.abs(p.x));
/** down the jaw's edge in a band, none on the lip */
const jawOnly = (p: Place): number => Math.min(p.y > 1.594 && p.z > 0.085 ? -0.02 : 1, mix(1.578, 1.668, ease(0.085, 0.028, p.z)) - p.y);

export const BEARDS: Record<string, (v: Vary) => Style> = {
  beard_full: v => fullBeard(1.05 + 0.12 * v.long),
  beard_long: v => fullBeard(1.55 + 0.2 * v.long, { long: (p, t) => mix(0.016 + t * 1.6, 0.014, onLip(...p)), past: 0.0015, loose: 0.3 }),
  beard_short: v => fullBeard(0.55 + 0.1 * v.long, { long: (p, t) => mix(0.007 + t * 1.2, 0.010, onLip(...p)), loose: 0.12 }),
  beard_tache: v => partOf(fullBeard(1.0 + 0.2 * v.long), lipOnly),
  beard_goatee: v => partOf(fullBeard(0.75 + 0.12 * v.long), chinOnly),
  beard_strap: v => partOf(fullBeard(0.6 + 0.1 * v.long), jawOnly),
};

/** an eyebrow's middle, by how far out it is: how high it runs, how far it reaches to either side of that, m; the first shape, and what the second adds */
const BROW = [[0.007, 1.6612], [0.014, 1.6643], [0.022, 1.6678], [0.031, 1.6690], [0.039, 1.6680], [0.046, 1.6655], [0.054, 1.6610]] as const, BROAD = [[0.006, 0.0016], [0.014, 0.0026], [0.030, 0.0024], [0.045, 0.0014], [0.054, 0.0005]] as const, SECOND = [[0.007, 0.0045], [0.022, 0.0030], [0.034, 0.0020], [0.045, 0.0002]] as const;
/** eyebrows: `much` how strong, `second` which of the two painted shapes they lie on */
export const brows = (much: number, second: boolean, v: Vary): Style => ({
  lay(p, out) {
    const ax = Math.abs(p.x), mid = along(BROW, ax) + (second ? along(SECOND, ax) : 0);
    out.edge = p.z < 0.07 ? -0.02 : Math.min(along(BROAD, ax) * mix(0.85, 1.1, much) - Math.abs(p.y - mid), ax - 0.0085, 0.0535 - ax);
    out.thick = 0.0022 + 0.0008 * v.long;
    // (up at the inner end, then out along it, and down with the tail)
    out.way = [p.side * mix(0.35, 1, ease(0.008, 0.020, ax)), mix(mix(1, 0.35, ease(0.008, 0.022, ax)), -0.5, ease(0.030, 0.046, ax)) + (mid - p.y) * 60, 0];
  },
  cover: () => 0, brow: true,
  long: () => 0.0075 + 0.001 * v.long, wide: () => 0.0020, gap: 0.0025, apart: () => 1.05 - 0.15 * much, pale: () => 0, shine: () => 0.25,
  strays: 9, wisps: 0, ragged: 0, even: 0, furrow: 0, mixed: 0.2, curl: STRAIGHT, nap: 0, coarse: 1, mass: 0, free: 0, rim: () => [1, 0.001], taper: () => [0.8, 0.003],
  bunch: 1, loose: 0.7, stiff: 60, up: 1.4, past: 0.002, over: () => 0.0012, twist: 0.5, tip: 0.4, side: 0.3, end: 0.15, own: 0.3,
});
