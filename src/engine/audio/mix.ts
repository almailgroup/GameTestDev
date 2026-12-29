/**
 * The soundscape's mix: how loud each bed and each sound in the world is, and from which side, for
 * where the listener is, which way they face, the hour and the weather. Pure numbers (no Web Audio),
 * so the tests can ask what's heard at the souq at 8 pm or on the dunes in a dust storm.
 *
 * Levels are 0 … 1 (before the player's own volume); `pan` is −1 left … 1 right; `tone` 0 … 1 is
 * how bright a sound is (its filter: far away, a highway or a generator is only its low rumble).
 */

/** a sound's source: how far it is (m; Infinity if there's none), and where */
export interface Source { d: number; x: number; z: number }

export interface Hearing {
  /** the hour, 0 … 24 */
  hour: number;
  /** seconds, steadily counting (gusts, a generator going on and off) */
  t: number;
  /** the wind, m/s (Environment's weather: 11 winter, 16 clear, 34 a dust storm), and which way it blows (toward +x, +z) */
  wind: number;
  windX: number;
  windZ: number;
  /** blowing dust 0 … 1 */
  dust: number;
  /** how hard it's raining, 0 … 1 */
  rain: number;
  /** 0 open desert … 1 in the city (or a town) */
  urban: number;
  /** the listener's height over the ground, m (a hover camera high up hears the ground less) */
  alt: number;
  /** the listener, and the way it faces along the ground (a unit vector) */
  lx: number;
  lz: number;
  fx: number;
  fz: number;
  /** the nearest highway or ring road, and the nearest main road (Gulf Road), points on them */
  highway: Source;
  main: Source;
  /** the moving vehicles close by: their summed loudness (see `carEnergy`), and their middle, weighted by it */
  cars: { energy: number; x: number; z: number };
  /** the coast: d is how far inland (− out at sea), x z a point toward the water */
  sea: Source;
  /** how commercial it is round here, 0 … 1 (cafés, shops, co-ops, queues) */
  commercial: number;
  /** people sat talking close by, out in the desert round a camp's fire or in its tents, 0 … 1 */
  company: number;
  /** 0 on foot … 1 in a car: nobody's talk is heard in one */
  driving: number;
  /** the souq's two nearest alleys, its grill, the nearest camp's fire pit and generator (`gen` numbers that one) */
  chatter: [Source, Source];
  grill: Source;
  fire: Source;
  generator: Source;
  gen: number;
  /** how far the nearest gull of a flock out at sea is, m (none: not given) */
  flock?: number;
}

export interface Voice { gain: number; pan: number; tone: number }

export interface Mix {
  /** wind over concrete in the city, over sand out of it (tone: 0 the city's low rush … 1 the desert's sandy hiss) */
  wind: Voice;
  /** the thin whistle of wind over the dunes (tone: its pitch) */
  whistle: Voice;
  /** the distant tyre hum of the ring roads and highways */
  roar: Voice;
  /** the tyres of the cars going by close */
  hiss: Voice;
  /** the city's own sound, loudest at night along the commercial strips, far off and dull among the houses (tone: how clear it is: only its low rumble in a car) */
  city: Voice;
  /** people talking round about: on foot, where there's a crowd of them */
  talk: Voice;
  /** Souq Al-Mubarakiya: talk in two alleys at once, the grill sizzling */
  chatterA: Voice;
  chatterB: Voice;
  grill: Voice;
  /** waves lapping at the seawall (or the beach) */
  waves: Voice;
  /** a camp's diesel generator, now and then, and its fire pit crackling */
  generator: Voice;
  fire: Voice;
  /** birds in the gardens and trees, at dawn and before sunset; gulls by the sea, by day; crickets at night, away from the middle of town */
  birds: Voice;
  gulls: Voice;
  crickets: Voice;
  /** the rain all round, and drumming on a roof just overhead (a car's) */
  rain: Voice;
  roof: Voice;
}

export const VOICES = ["wind", "whistle", "roar", "hiss", "city", "talk", "chatterA", "chatterB", "grill", "waves", "generator", "fire", "birds", "gulls", "crickets", "rain", "roof"] as const satisfies readonly (keyof Mix)[];

export function emptyMix(): Mix {
  const v = (): Voice => ({ gain: 0, pan: 0, tone: 0 });
  return { wind: v(), whistle: v(), roar: v(), hiss: v(), city: v(), talk: v(), chatterA: v(), chatterB: v(), grill: v(), waves: v(), generator: v(), fire: v(), birds: v(), gulls: v(), crickets: v(), rain: v(), roof: v() };
}

export function emptyHearing(): Hearing {
  const s = (): Source => ({ d: Infinity, x: 0, z: 0 });
  return {
    hour: 12, t: 0, wind: 16, windX: 1, windZ: 0, dust: 0, rain: 0, urban: 1, alt: 1.7, lx: 0, lz: 0, fx: 0, fz: -1,
    highway: s(), main: s(), cars: { energy: 0, x: 0, z: 0 }, sea: s(), commercial: 0, company: 0, driving: 0,
    chatter: [s(), s()], grill: s(), fire: s(), generator: s(), gen: 0,
  };
}

// ---- the day -----------------------------------------------------------------------------------

type Curve = readonly (readonly [hour: number, level: number])[];

/** A level through the day: straight between the given hours (0 … 24, in order; it wraps round midnight). */
export function daily(points: Curve, hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 1; i < points.length; i++) {
    const [h1, v1] = points[i]!, [h0, v0] = points[i - 1]!;
    if (h <= h1) return h1 > h0 ? v0 + (v1 - v0) * (h - h0) / (h1 - h0) : v1;
  }
  return points[points.length - 1]![1];
}

/**
 * Kuwait's day, as heard. Traffic: the morning rush to work and school (6:30–8:30), a lull in the
 * midday heat, the second rush as the ministries let out (13:30–15:00), a busy evening, and the late
 * night still lively (the drive-thrus and cafés, 21:00–01:00) before the quiet hours. The city's
 * hum: low before dawn, up through the day; the commercial strips' own hum peaks late at night.
 */
export const DAY = {
  traffic: [[0, 0.62], [1.5, 0.38], [3, 0.16], [4.5, 0.1], [5.5, 0.25], [6.5, 0.8], [7.3, 1], [8.5, 0.82], [10, 0.6], [11.5, 0.42], [12.7, 0.48], [13.6, 0.95], [14.4, 1], [15.5, 0.7], [17, 0.72], [19, 0.85], [21, 0.82], [23, 0.75], [24, 0.62]],
  cityBase: [[0, 0.55], [2, 0.38], [3.5, 0.18], [4.5, 0.08], [5.5, 0.1], [7, 0.4], [12, 0.45], [14, 0.4], [17, 0.5], [19, 0.6], [21, 0.65], [23, 0.62], [24, 0.55]],
  strips: [[0, 0.9], [1, 0.75], [2.5, 0.32], [4, 0.04], [6, 0.04], [9, 0.2], [13, 0.25], [16, 0.3], [18, 0.55], [20, 0.85], [22, 1], [23.5, 0.95], [24, 0.9]],
  /** the souq: mornings, a quiet afternoon (shops shut in the heat), busiest in the evening */
  souq: [[0, 0.35], [1, 0.15], [2, 0.04], [7, 0.04], [9, 0.5], [11, 0.75], [12.5, 0.6], [14, 0.3], [16, 0.5], [18, 0.9], [20, 1], [22, 0.9], [23.5, 0.55], [24, 0.35]],
  /** its grill: lunch, then from the evening on */
  grill: [[0, 0.4], [1, 0.1], [2, 0], [10, 0], [11.5, 0.5], [13.5, 0.7], [15, 0.3], [17, 0.6], [19, 0.9], [21, 1], [23, 0.8], [24, 0.4]],
  /** the camps' fire pits: lit at dusk, burning down after midnight, embers by morning */
  fire: [[0, 1], [2, 0.8], [3.5, 0.3], [5, 0.12], [7, 0.04], [9, 0], [16, 0], [17, 0.35], [18, 0.9], [19, 1], [24, 1]],
  /** how likely a camp's generator is running (the lights and heaters at night; now and then by day) */
  generator: [[0, 0.9], [3, 0.7], [5, 0.4], [7, 0.3], [12, 0.3], [16, 0.45], [17.5, 0.85], [19, 0.95], [24, 0.9]],
  /** the birds: loudest at first light, silent in the heat and the dark, back before sunset */
  birds: [[0, 0], [4.3, 0], [5.2, 0.9], [6.5, 1], [8.5, 0.5], [10.5, 0], [15.3, 0], [16.5, 0.55], [17.6, 0.7], [18.4, 0], [24, 0]],
  gulls: [[0, 0], [5, 0], [6, 0.9], [9, 0.7], [13, 0.45], [16, 0.8], [18, 0.7], [18.8, 0], [24, 0]],
  crickets: [[0, 0.9], [3.5, 0.8], [5, 0], [18.2, 0], [19.3, 0.8], [21, 1], [24, 0.9]],
  /** the wind: calm before dawn, strongest in the afternoon */
  wind: [[0, 0.62], [4, 0.5], [6, 0.55], [9, 0.8], [13, 1], [16, 1], [18, 0.82], [21, 0.68], [24, 0.62]],
} satisfies Record<string, Curve>;

// ---- distance and direction ----------------------------------------------------------------------

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smoothstep = (x: number, a: number, b: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** How loud a source is `d` away: full within `ref`, falling as ref/d past it, and gone by `max`. */
export function falloff(d: number, ref: number, max: number): number {
  if (!(d < max)) return 0;
  return (ref / Math.max(ref, d)) * (1 - smoothstep(d, max * 0.55, max));
}

/** Which side (x, z) is heard from: −1 left … 1 right of the way the listener faces, `width` at most (close up, from all round). */
export function panOf(h: Hearing, x: number, z: number, width = 0.85): number {
  const dx = x - h.lx, dz = z - h.lz, d = Math.hypot(dx, dz);
  if (d < 1e-3) return 0;
  // (the listener's right: its forward turned a quarter clockwise seen from above)
  const side = (dx * -h.fz + dz * h.fx) / d;
  return side * width * smoothstep(d, 0.5, 6);
}

/** A vehicle's share of the nearby tyre noise: its speed (m/s) squared, falling with distance. */
export function carEnergy(speed: number, d: number): number {
  const g = falloff(d, 8, 140);
  return (speed / 16) ** 2 * g * g;
}

/** A steady pseudo-random number 0 … 1 for (a, b). */
export function hash01(a: number, b: number): number {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Whether camp generator `id` is running at `t` seconds, `hour`: it runs a few minutes at a time, more likely at night. */
export function generatorOn(id: number, t: number, hour: number): boolean {
  const span = 150, k = Math.floor((t + id * 37) / span);
  return hash01(id, k) < daily(DAY.generator, hour);
}

/** The wind's gusting, 0.45 … 1.15, slowly (a few seconds a gust). */
export function gust(t: number): number {
  return 0.8 + 0.22 * Math.sin(0.31 * t) * Math.sin(0.093 * t + 1) + 0.13 * Math.sin(0.77 * t + 2) + 0.06 * Math.sin(1.9 * t + 0.4);
}

// ---- the mix -----------------------------------------------------------------------------------

/** how busy with people it must be before they're heard talking (`commercial`), and when it's a full crowd */
const CROWD = { from: 0.4, full: 0.95 };

/** The mix for what's heard (written into `out`, which is returned: nothing is made anew). */
export function mixAt(h: Hearing, out: Mix): Mix {
  const hour = h.hour, desert = 1 - clamp01(h.urban);
  // (from high up the ground's sounds fade: the near ones soon, the city and the highways later; the wind grows)
  const nearGround = 1 - smoothstep(h.alt, 25, 250), farGround = 1 - smoothstep(h.alt, 150, 1500), aloft = smoothstep(h.alt, 20, 400);
  const g = gust(h.t), windN = clamp01((h.wind - 4) / 30 + 0.2 * h.dust), diurnal = daily(DAY.wind, hour);

  // the wind: soft over the city's concrete, fuller over the open sand, strong in a dust storm; it's heard from upwind
  const wl = Math.hypot(h.windX, h.windZ) || 1;
  const upX = h.lx - h.windX / wl * 50, upZ = h.lz - h.windZ / wl * 50;
  set(out.wind, Math.min(0.95, (0.1 + 0.55 * windN) * diurnal * g * (0.55 + 0.45 * desert) + 0.3 * aloft * (0.5 + windN)), panOf(h, upX, upZ, 0.35), clamp01(desert * 0.8 + 0.3 * h.dust + 0.15 * (g - 0.8)));
  // and its whistle over the dunes, only out in the open and only when it blows
  set(out.whistle, desert * smoothstep(windN * g * diurnal, 0.08, 0.6) * 0.22 * (0.7 + 0.3 * nearGround), panOf(h, upX, upZ, 0.5), clamp01((g - 0.45) / 0.7));

  // the highways' hum, carried far (more so in the quiet of the night), and Gulf Road's nearer
  const rush = daily(DAY.traffic, hour);
  const gh = falloff(h.highway.d, 60, 1800), gm = 0.5 * falloff(h.main.d, 25, 520);
  const far = h.highway.d < Infinity || h.main.d < Infinity;
  const from = gh >= gm ? h.highway : h.main;
  set(out.roar, far ? 0.6 * rush * Math.hypot(gh, gm) * farGround : 0, far ? panOf(h, from.x, from.z, 0.6) : 0, 1 - smoothstep(Math.min(h.highway.d, h.main.d * 2), 30, 900));
  // the cars going by, from where they are
  set(out.hiss, 0.5 * Math.min(1, Math.sqrt(h.cars.energy)) * nearGround, h.cars.energy > 0 ? panOf(h, h.cars.x, h.cars.z, 0.8) : 0, clamp01(Math.sqrt(h.cars.energy)));

  // the city's hum: down before dawn; at night strongest where the cafés and shops are
  const city = 0.55 * daily(DAY.cityBase, hour) + 0.75 * clamp01(h.commercial) * daily(DAY.strips, hour);
  const afoot = 1 - clamp01(h.driving), shops = clamp01(h.commercial);
  set(out.city, 0.3 * clamp01(h.urban) * farGround * clamp01(city) * (0.45 + 0.55 * afoot), 0, afoot * (0.12 + 0.88 * shops));
  // people's talk: a crowd's, not a passer-by's, and never from in a car
  // (a camp's, a few of them, low: under the fire)
  set(out.talk, afoot * nearGround * Math.max(0.34 * smoothstep(shops, CROWD.from, CROWD.full), 0.13 * clamp01(h.company)), 0, 0);

  // the souq: two alleys talking at once, the grill
  const souq = daily(DAY.souq, hour) * nearGround * afoot;
  const a = h.chatter[0], b = h.chatter[1];
  set(out.chatterA, 0.8 * souq * falloff(a.d, 12, 230), panOf(h, a.x, a.z), 0);
  set(out.chatterB, 0.65 * souq * falloff(b.d, 12, 230), panOf(h, b.x, b.z), 0);
  set(out.grill, 0.6 * daily(DAY.grill, hour) * nearGround * falloff(h.grill.d, 5, 85), panOf(h, h.grill.x, h.grill.z), 0);

  // the sea: lapping at the seawall within a couple of hundred metres of it, livelier in a wind; out on the water, all round
  const sd = h.sea.d, onSea = sd < 0;
  const sea = onSea ? 0.75 * (1 - smoothstep(-sd, 40, 700)) : falloff(sd, 14, 200);
  set(out.waves, 0.7 * sea * (0.7 + 0.5 * windN) * nearGround, onSea ? 0 : panOf(h, h.sea.x, h.sea.z, 0.55), 0);

  // the camps: a generator now and then, the fire pit from dusk
  const gen = generatorOn(h.gen, h.t, hour) ? 1 : 0;
  set(out.generator, 0.45 * gen * falloff(h.generator.d, 15, 700) * nearGround, panOf(h, h.generator.x, h.generator.z, 0.7), 1 - smoothstep(h.generator.d, 15, 500));
  set(out.fire, 0.75 * daily(DAY.fire, hour) * falloff(h.fire.d, 6, 75) * nearGround, panOf(h, h.fire.x, h.fire.z), 0);

  // the rain: all round out in it; from in a car, drumming on its roof instead
  const wet = Math.sqrt(clamp01(h.rain)), inCar = clamp01(h.driving);
  set(out.rain, 0.55 * wet * (1 - 0.7 * inCar) * (1 - 0.5 * aloft), 0, 0);
  set(out.roof, 0.4 * wet * inCar, 0, 0);

  // the animals: quiet in a strong wind and in the rain, and under a busy street's noise
  const calm = (1 - 0.8 * smoothstep(windN, 0.35, 0.9)) * (1 - 0.95 * wet);
  set(out.birds, onSea ? 0 : 0.26 * daily(DAY.birds, hour) * calm * nearGround * clamp01(h.urban * 1.2) * (1 - 0.6 * shops), 0, 0);
  set(out.gulls, 0.34 * daily(DAY.gulls, hour) * calm * (1 - smoothstep(h.alt, 80, 400)) * Math.max(onSea ? 1 - smoothstep(-sd, 150, 1500) : 1 - smoothstep(sd, 40, 260), 1 - smoothstep(h.flock ?? 1e9, 15, 190)), onSea ? 0 : panOf(h, h.sea.x, h.sea.z, 0.4), 0);
  set(out.crickets, onSea ? 0 : 0.2 * daily(DAY.crickets, hour) * calm * nearGround * (1 - 0.75 * clamp01(h.urban) * (0.4 + 0.6 * shops)), 0, 0);
  return out;
}

function set(v: Voice, gain: number, pan: number, tone: number): void {
  v.gain = gain > 1e-4 ? gain : 0;
  v.pan = pan;
  v.tone = tone;
}
