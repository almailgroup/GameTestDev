import type { Dye } from "./cloth";
import type { Weave } from "./weaves";

/**
 * How a winter camp (mukhayam) is laid out: what's pitched where, where its people sit, what lights it. Made from a kind and
 * a seed, the same every time, so the camp that's drawn (build.ts, in a worker) and the one that's lived in
 * (game/camp/CampLife.ts) are one.
 *
 * Metres, about the middle of the plot; the gate's on +z. A turn (`yaw`) is about y, 0 facing +z, as the Kit's.
 *
 * Pure: no three.js.
 */
export type P2 = readonly [number, number];
/**
 * - `friends`: some young men's: a tent or two, a big fire, the pickup, a net.
 * - `family`: two diwaniya tents, one the men's and one the women's, the sleeping tents, a kitchen, the children's things.
 * - `hair`: round a long black house of hair, woven bands and all, with small white tents behind it.
 * - `hire`: let by the night: tents in two rows either side of a court, a pitch, cabins, a lit gate with its name on.
 * - `yard`: three tents about a court roofed with bulbs, screened by shade net, a porta-cabin for the kitchen.
 */
export type CampKind = "friends" | "family" | "hair" | "hire" | "yard";
export type Fence = "tin" | "net" | "link" | "berm" | "cloth" | "none";

export interface Tent {
  /** `pole`: canvas on a frame, a peak or two; `hair`: a black house of hair, open along its front; `bell`: round, one pole */
  kind: "pole" | "hair" | "bell";
  use: "sit" | "women" | "sleep" | "cook";
  x: number; z: number; yaw: number;
  /** across its front and back from it, m; its walls' height and its peak's */
  w: number; d: number; wall: number; top: number;
  /** poles that hold its ridge */
  peaks: number;
  /** how wide its door is (0: laced shut) and how far off its middle; an awning out over it, m deep */
  door: number; off: number; awning: number;
  /** its canvas, its trim, the lining and what's on the floor */
  canvas: Dye; trim: Weave; lining: Dye; band: Weave; floor: Dye; rug: Weave; cover: Weave;
  /** what's in it */
  tv: boolean; heat: "coals" | "heater" | "none"; game: "carrom" | "cards" | "none"; lit: boolean;
  seed: number;
}
/** a place to sit: its middle, which way you face, how high the seat is off the ground */
export interface CampSeat { x: number; z: number; yaw: number; high: number; on: "cushion" | "chair" | "log"; /** the tent it's in (its place in `tents`), or −1: round the fire */ tent: number }
export interface Fire { x: number; z: number; /** how wide the hearth is, m */ r: number; kind: "bricks" | "stones" | "drum" | "pit" }
export interface Thing { what: "tank" | "toilets" | "generator" | "wood" | "net" | "goals" | "swings" | "slide" | "grill" | "dish" | "cabin" | "floodlight" | "flag" | "gas" | "jugs" | "line" | "sign" | "tyres" | "mat" | "rides" | "trampoline" | "trailer"; x: number; z: number; yaw: number; w?: number; d?: number; dye?: Dye; n?: number }
export interface Car { x: number; z: number; yaw: number; what: "suv" | "pickup"; paint?: string }
/** a buggy or a quad for hire, stood by its camp's gate */
export interface Ride { x: number; z: number; yaw: number; what: "buggy" | "quad"; paint: number }
export interface CampPlan {
  kind: CampKind; seed: number;
  /** the plot inside the fence */
  w: number; d: number;
  fence: Fence; fenceDye: Dye;
  /** the gate's middle along the front, and how wide */
  gate: number; gap: number;
  tents: Tent[]; seats: CampSeat[]; fire: Fire; things: Thing[]; cars: Car[];
  /** the poles bulbs hang from, and which pairs they're strung between */
  poles: P2[]; strings: [number, number][];
  /** its name over the gate */
  name: { ar: string; en: string };
  /** where the host pours the tea (by the coals), and where the children play */
  tea: { x: number; z: number; yaw: number }; play: P2;
  /** what it hires out, in a row outside the fence (most have none), and where whoever sees to them stands */
  rides: Ride[]; keeper: { x: number; z: number; yaw: number };
  /** whether it's a men's gathering, or a family's */
  who: "men" | "family";
}

/** the plot, and the ground it takes with what stands outside its fence: [w, d, and that ground's middle off the plot's] */
export const SIZES: Record<CampKind, { w: number; d: number; foot: readonly [number, number, number, number] }> = {
  friends: { w: 27, d: 24, foot: [41, 38, 0, 2] },
  family: { w: 44, d: 36, foot: [58, 50, 0, 2] },
  hair: { w: 38, d: 30, foot: [52, 44, 0, 2] },
  hire: { w: 54, d: 46, foot: [68, 60, 0, 2] },
  yard: { w: 34, d: 32, foot: [48, 46, 0, 2] },
};

type Rnd = () => number;
/** the same small generator the Kit has (kept here: this file's read by the game without it) */
export function seeded(seed: number): Rnd { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = <T>(r: Rnd, a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
const span = (r: Rnd, a: number, b: number): number => a + (b - a) * r();
/** a spot of a tent's own (across, forward of its middle), on the plot */
export const inTent = (t: { x: number; z: number; yaw: number }, u: number, v: number): [number, number] => { const c = Math.cos(t.yaw), s = Math.sin(t.yaw); return [t.x + u * c + v * s, t.z - u * s + v * c]; };

/** which tent (its place in `tents`) the plan's (x, z) is in, or −1 */
export function tentAt(p: CampPlan, x: number, z: number): number {
  return p.tents.findIndex(t => { const c = Math.cos(t.yaw), s = Math.sin(t.yaw), dx = x - t.x, dz = z - t.z; return Math.abs(dx * c - dz * s) < t.w / 2 && Math.abs(dx * s + dz * c) < t.d / 2; });
}

/** where a tent's lamps hang (its own metres) */
export function lampsOf(t: Tent): (readonly [x: number, y: number, z: number, k: number])[] {
  if (!t.lit) return [];
  if (t.kind === "bell") return [[0, t.top - 0.75, 0, 1.4]];
  const n = Math.max(1, Math.round(t.w / 5)), y = t.kind === "hair" ? t.top - 0.55 : t.wall + 0.35;
  return Array.from({ length: n }, (_, i) => [((i + 0.5) / n - 0.5) * t.w * 0.86, y, t.kind === "hair" ? 0.15 : 0, 2.1] as const);
}
/** the bulbs along the sign over the gate, off its middle */
export const signBulbs = (p: CampPlan): number[] => Array.from({ length: 13 }, (_, i) => (i / 12 - 0.5) * p.gap);
/** the bulbs by the buggies for hire: over the table, and along the posts behind them (the thing's own metres) */
export const rideBulbs = (t: { w?: number; n?: number }): [number, number, number][] => [[0, 2.22, 0.1], ...[0.22, 0.42, 0.62, 0.82].map((k): [number, number, number] => [(t.n ?? 1) * (1.2 + (t.w! - 1.2) * k), 2.35 - 0.3 * Math.sin(k * Math.PI), -1.15])];
/** Every bare bulb of a camp's, all of which glow alike after dark: its strings', its sign's, and the ones hung in its tents (the plan's metres). */
export function bulbsOf(p: CampPlan): [number, number, number][] {
  const out = stringsOf(p).bulbs, turned = (t: { x: number; z: number; yaw: number }, x: number, y: number, z: number): void => { const c = Math.cos(t.yaw), s = Math.sin(t.yaw); out.push([t.x + x * c + z * s, y, t.z - x * s + z * c]); };
  for (const t of p.things) if (t.what === "rides") { for (const [x, y, z] of rideBulbs(t)) turned(t, x, y, z); } else if (t.what === "sign") for (const x of signBulbs(p)) turned(t, x, 3.7, 0); else if (t.what === "cabin") turned(t, 0, 2.5, (t.d ?? 2.5) / 2 + 0.3);
  for (const t of p.tents) if (t.door > 0) for (const [x, y, z] of lampsOf(t)) turned(t, x, y, z);
  return out;
}

/** the strings of bulbs: each pole's top, and every bulb on each string between two of them (the plan's metres; the same each time) */
export function stringsOf(p: CampPlan): { tops: [number, number, number][]; bulbs: [number, number, number][] } {
  const r = seeded(p.seed * 29 + 11), H = p.kind === "hire" ? 4 : 3.3, tops = p.poles.map(([x, z]) => [x + span(r, -0.08, 0.08), H + span(r, -0.2, 0.2), z] as [number, number, number]), bulbs: [number, number, number][] = [];
  for (const [i, j] of p.strings) {
    const a = tops[i]!, b = tops[j]!, { n, sag } = stringOf(a, b);
    for (let k = 1; k < n; k++) { const t = k / n; bulbs.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t) - 0.07, a[2] + (b[2] - a[2]) * t]); }
  }
  return { tops, bulbs };
}
/** a string from a to b: how many spaces between its bulbs, and how far it hangs down in the middle */
export function stringOf(a: readonly number[], b: readonly number[]): { n: number; sag: number } {
  const L = Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);
  return { n: Math.max(2, Math.round(L / 1.05)), sag: 0.045 * L };
}

/** where the light in a tent comes from for somebody at the plan's (x, z): by its middle, over them or as near as its lamps hang */
export function lampBy(t: Tent, x: number, z: number): [number, number] {
  const u = (x - t.x) * Math.cos(t.yaw) - (z - t.z) * Math.sin(t.yaw), most = t.w * 0.36;
  return inTent(t, Math.max(-most, Math.min(most, u)), 0);
}

/** made up: no family's, and no real camp's */
const NAMES: readonly { ar: string; en: string }[] = [
  { ar: "مخيم نجوم الشتاء", en: "Winter Stars Camp" }, { ar: "مخيم ليالي البر", en: "Desert Nights Camp" }, { ar: "مخيم الوسم", en: "Al-Wasm Camp" }, { ar: "مخيم ضي القمر", en: "Moonlight Camp" },
  { ar: "مخيم العرفج", en: "Arfaj Camp" }, { ar: "مخيم الدوة", en: "The Brazier Camp" }, { ar: "مخيم شبة نار", en: "Fireside Camp" }, { ar: "مخيم السحاب", en: "Clouds Camp" },
  { ar: "مخيم النوير", en: "Al-Nuwair Camp" }, { ar: "مخيم كشتة", en: "Kashta Camp" }, { ar: "مخيم سهيل", en: "Suhail Camp" }, { ar: "مخيم الخزامى", en: "Khuzama Camp" }, { ar: "مخيم الدهناء", en: "Dahna Camp" }, { ar: "مخيم الرمال البيضاء", en: "White Sands Camp" }, { ar: "مخيم الهيل", en: "Cardamom Camp" }, { ar: "مخيم المسايير", en: "The Visitors' Camp" }, { ar: "مخيم الثريا", en: "Thurayya Camp" }, { ar: "مخيم الرمث", en: "Al-Rimth Camp" }, { ar: "مخيم ربيع البر", en: "Desert Spring Camp" }, { ar: "مخيم الجمر", en: "Embers Camp" }, { ar: "مخيم السدو", en: "Sadu Camp" }, { ar: "مخيم الشمال", en: "North Wind Camp" }, { ar: "مخيم الغضا", en: "Ghadha Camp" }, { ar: "مخيم الفقع", en: "Desert Truffle Camp" }, { ar: "مخيم البشت", en: "The Bisht Camp" },
];

const RUGS: readonly Weave[] = ["persian", "stripes", "kilim"], COVERS: readonly Weave[] = ["cushion", "saduA", "velvet", "saduB", "kilim"];

/** seats along the back and the sides of a sitting tent, the door left clear: where its mattresses are, too */
export interface Bench { x: number; z: number; w: number; d: number; yaw: number; seats: number }
export const SEAT = { deep: 0.78, high: 0.16, wide: 0.86 } as const;
export function benches(t: Tent): Bench[] {
  if (t.use !== "sit" && t.use !== "women") return [];
  const D = SEAT.deep, gap = t.kind === "hair" ? 0.35 : 0.28, W = t.w - gap * 2, back = -t.d / 2 + gap + D / 2, out: Bench[] = [];
  // (along the back; the TV or the stores have a corner of it)
  const store = t.tv || t.kind === "hair" ? 1.5 : 0, L = W - store;
  out.push({ x: -store / 2, z: back, w: L, d: D, yaw: 0, seats: Math.floor(L / SEAT.wide) });
  // (down the sides, as far as leaves the front open)
  const side = Math.min(t.d - gap * 2 - D - (t.kind === "hair" ? 0.9 : 1.3), 3.6);
  if (side > 1.6) for (const s of [-1, 1]) {
    if (s > 0 && store) continue;
    out.push({ x: s * (W / 2 - D / 2), z: back + D / 2 + side / 2 + 0.02, w: side, d: D, yaw: -s * Math.PI / 2, seats: Math.floor(side / SEAT.wide) });
  }
  return out;
}
/** where in a sitting tent the coals or the heater are (its own metres) */
export const hearthOf = (t: Tent): P2 => t.kind === "hair" ? [t.w * 0.08, -0.1] : [t.off * 0.4, t.d * 0.06];

function seatsOf(p: CampPlan, r: Rnd): CampSeat[] {
  const out: CampSeat[] = [];
  p.tents.forEach((t, i) => {
    for (const b of benches(t)) for (let n = 0; n < b.seats; n++) {
      const u = (n + 0.5) / b.seats * b.w - b.w / 2, c = Math.cos(b.yaw), s = Math.sin(b.yaw), [x, z] = inTent(t, b.x + u * c + 0.02 * s, b.z - u * s + 0.02 * c);
      out.push({ x, z, yaw: t.yaw + b.yaw, high: SEAT.high + 0.05, on: "cushion", tent: i });
    }
  });
  // round the fire: chairs most of the way, a gap or two in the ring to walk in by
  const f = p.fire, n = p.kind === "hire" ? 12 : p.kind === "friends" ? 7 : 9, R = f.r + (p.kind === "hire" ? 2.1 : 1.65), a0 = r() * 6.28;
  for (let i = 0; i < n; i++) {
    if (i === 0 || (n > 8 && i === Math.floor(n / 2))) continue;
    const a = a0 + (i / n) * Math.PI * 2 + span(r, -0.07, 0.07), q = R + span(r, -0.12, 0.22), low = p.kind === "hair" ? r() < 0.55 : r() < 0.22;
    out.push({ x: f.x + Math.sin(a) * q, z: f.z + Math.cos(a) * q, yaw: a + Math.PI + span(r, -0.12, 0.12), high: low ? 0.2 : 0.43, on: low ? "cushion" : "chair", tent: -1 });
  }
  return out;
}

export function campPlan(kind: CampKind, seed: number): CampPlan {
  const r = seeded(seed * 7919 + kind.length * 101), { w, d } = SIZES[kind], flip = r() < 0.5 ? -1 : 1;
  const canvas = pick(r, ["white", "white", "cream", "plain", "sand"] as const), trim = pick(r, ["band", "saduA", "saduB"] as const), lining = pick(r, ["yellow", "cream", "yellow", "white", "sand"] as const), floor = pick(r, ["cream", "wine", "sand", "green", "steel"] as const);
  const own = { canvas, trim, lining, band: pick(r, ["band", "saduA", "band"] as const), floor } as const;
  const tent = (o: Partial<Tent> & Pick<Tent, "use" | "x" | "z" | "yaw" | "w" | "d">): Tent => ({
    kind: "pole", wall: 1.95, top: 3.1 + Math.min(o.w, o.d) * 0.12, peaks: o.w > 8.5 ? 2 : 1, door: 1.5, off: 0, awning: 0, ...own, rug: pick(r, RUGS), cover: pick(r, COVERS),
    tv: false, heat: "none", game: "none", lit: true, seed: Math.floor(r() * 1e6), ...o,
  });
  // (a tent is pitched by eye, never quite square)
  const j = () => span(r, -0.05, 0.05), F = (x: number) => x * flip, back = -d / 2;
  const p: CampPlan = {
    kind, seed, w, d, fence: "none", fenceDye: "plain", gate: 0, gap: 4.6, tents: [], seats: [], fire: { x: 0, z: 0, r: 0.6, kind: "bricks" }, things: [], cars: [], poles: [], strings: [],
    name: NAMES[(seed * 5) % NAMES.length]!, tea: { x: 0, z: 0, yaw: 0 }, play: [0, 0], rides: [], keeper: { x: 0, z: 0, yaw: 0 }, who: "family",
  };
  const thing = (what: Thing["what"], x: number, z: number, yaw = 0, o: Partial<Thing> = {}) => { p.things.push({ what, x, z, yaw, ...o }); };
  const sleep = (x: number, z: number, yaw: number, o: Partial<Tent> = {}) => p.tents.push(tent({ use: "sleep", x, z, yaw: yaw + j(), w: span(r, 3.6, 4.6), d: span(r, 3.8, 4.8), wall: 1.75, door: r() < 0.6 ? 1.1 : 0, lit: r() < 0.55, ...o }));
  const paints = ["#eceae2", "#3a3b3e", "#b8a988", "#8f9498", "#5c2b2b", "#24384c", "#eceae2"] as const;
  const cars = (n: number, x: number, z: number, step: number, yaw: number) => { for (let i = 0; i < n; i++) p.cars.push({ x: x + step * i + span(r, -0.2, 0.2), z: z + span(r, -0.7, 0.7), yaw: yaw + span(r, -0.12, 0.12) + (r() < 0.3 ? Math.PI : 0), what: r() < 0.62 ? "suv" : "pickup", paint: pick(r, paints) }); };

  if (kind === "friends") {
    p.who = "men"; p.fence = pick(r, ["berm", "net", "berm", "none"]); p.gate = F(5);
    const hair = r() < 0.35;
    p.tents.push(hair
      ? tent({ kind: "hair", use: "sit", x: F(-3.2), z: back + 4.6, yaw: j(), w: 9.4, d: 4.4, wall: 1.75, top: 2.55, peaks: 3, door: 8, heat: "coals", game: "cards", rug: "stripes" })
      : tent({ use: "sit", x: F(-3.4), z: back + 5, yaw: j(), w: span(r, 6.2, 7.6), d: span(r, 5, 5.8), door: 3.2, awning: r() < 0.6 ? 2.4 : 0, heat: r() < 0.5 ? "coals" : "heater", tv: r() < 0.7, game: "carrom" }));
    sleep(F(6.6), back + 4.4, F(-0.12));
    if (r() < 0.5) p.tents.push(tent({ kind: "bell", use: "sleep", x: F(9.3), z: back + 10, yaw: F(-1.2), w: 3.9, d: 3.9, wall: 0.9, top: 2.7, door: 1, lit: r() < 0.5 }));
    p.fire = { x: F(-1.6), z: 2.6, r: 0.72, kind: pick(r, ["pit", "stones", "bricks", "drum"]) };
    p.play = [F(-7), 7];
    if (r() < 0.65) thing("net", F(-6.4), 8.6, 0, { w: 8 }); else thing("goals", F(-6), 8.2, 0, { w: 9 });
    thing("wood", F(3.6), 5.6, 0.4); thing("grill", F(4), -1.4, 0.2); thing("jugs", F(1.9), back + 3.4); thing("toilets", F(11.2), back + 2.2, F(-1.57), { dye: pick(r, ["sky", "green", "plain"]) });
    cars(2, F(9), 6.4, F(3.1), F(0.25)); thing("trailer", F(10.6), 1.2, F(1.5));
    p.poles = [[F(-8), -2], [F(3.2), -2.4], [F(6), 5.4], [F(-7), 6]];
    p.strings = [[0, 1], [1, 2], [2, 3], [3, 0]];
  } else if (kind === "family") {
    p.fence = pick(r, ["tin", "tin", "cloth", "net"]); p.gate = F(8);
    p.tents.push(tent({ use: "sit", x: F(-9.5), z: back + 6.2, yaw: j(), w: span(r, 9.4, 10.6), d: span(r, 6, 6.8), top: 4, wall: 2.05, door: 3.4, awning: r() < 0.7 ? 2.6 : 0, tv: true, heat: "coals", game: pick(r, ["carrom", "cards"]) }));
    p.tents.push(tent({ use: "women", x: F(4.8), z: back + 6, yaw: j(), w: span(r, 8.8, 9.8), d: span(r, 5.6, 6.2), top: 3.9, wall: 2.05, door: 2.2, lining: pick(r, ["wine", "cream", "white"]), heat: "heater", rug: "persian" }));
    sleep(F(-17.6), -3.4, F(1.57)); sleep(F(-17.8), 2.6, F(1.57)); if (r() < 0.75) sleep(F(-17.6), 8.6, F(1.57));
    p.tents.push(tent({ use: "cook", x: F(14.8), z: back + 4.6, yaw: F(-0.1), w: 4.4, d: 3.8, wall: 1.9, door: 2.2, canvas: "sand" }));
    p.fire = { x: F(-3.4), z: 1.8, r: 0.78, kind: pick(r, ["bricks", "bricks", "stones"]) };
    p.play = [F(6.6), 6.2];
    thing(pick(r, ["swings", "swings", "trampoline"]), F(9.4), 2, F(-0.3)); thing(r() < 0.5 ? "slide" : "trampoline", F(3.6), 11.6, F(0.4)); if (r() < 0.6) thing("net", F(-9), 11.6, 0, { w: 8.4 });
    thing("wood", F(-9.6), 4.4, F(0.2)); thing("grill", F(11), back + 9.6, F(-0.3), { n: 2 }); thing("jugs", F(12.2), back + 3.4); thing("gas", F(17.4), back + 5.2);
    thing("toilets", F(19), back + 11.6, F(-1.57), { n: 2, dye: pick(r, ["sky", "plain", "green"]) }); thing("dish", F(-16.9), back + 2, F(0.4)); thing("line", F(-18.4), 13.4, F(0.2), { w: 5 }); thing("flag", F(12.8), d / 2 - 2.4);
    cars(3, F(12.4), 11.8, F(3.2), F(0.1));
    p.poles = [[F(-13.6), -3.6], [F(-2.4), -4.6], [F(9), -4], [F(13), 3.8], [F(1.8), 7.6], [F(-12.6), 7]];
    p.strings = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [1, 4]];
  } else if (kind === "hair") {
    p.who = r() < 0.5 ? "men" : "family"; p.fence = pick(r, ["berm", "none", "berm"]); p.gate = F(-5); p.gap = 5.4;
    p.tents.push(tent({ kind: "hair", use: "sit", x: F(-2.6), z: back + 7, yaw: j(), w: span(r, 14, 17), d: 5.2, wall: 1.8, top: 2.85, peaks: 4, door: 13, heat: "coals", game: "none", rug: "stripes", cover: pick(r, ["cushion", "saduA", "saduB"]), floor: "wine" }));
    for (let i = 0, n = 2 + Math.floor(r() * 2); i < n; i++) p.tents.push(tent({ kind: r() < 0.6 ? "bell" : "pole", use: "sleep", x: F(13.4 - i * 0.7), z: back + 6 + i * 6.2, yaw: F(-1.45) + j() * 3, w: 4.2, d: 4.2, wall: 1.1 + (r() < 0.4 ? 0.6 : 0), top: 2.9, door: 1.1, lit: r() < 0.5 }));
    p.tents.push(tent({ use: "cook", x: F(-15), z: back + 7.4, yaw: F(0.5), w: 3.6, d: 3.2, wall: 1.8, door: 1.8, canvas: "sand", lit: true }));
    p.fire = { x: F(-3), z: 1.6, r: 0.85, kind: "stones" };
    p.play = [F(4), 8.4];
    thing("wood", F(-9.4), 3.2, F(0.5)); thing("mat", F(-3), 1.6, 0, { w: 6.6, d: 6.2 }); thing("jugs", F(7.2), back + 6); thing("grill", F(-12.6), back + 11, F(0.6)); thing("tyres", F(-5), d / 2 + 0.4, 0, { w: 5.4 }); thing("flag", F(7.4), d / 2 - 4);
    thing("toilets", F(15.6), back + 2.2, F(-1.2), { dye: "sand" });
    cars(2, F(8.2), 9.6, F(3.3), F(-0.2));
    p.poles = [[F(-11.4), -1.6], [F(5.4), -1.8], [F(6.4), 6.2], [F(-10), 6.6]];
    p.strings = [[0, 1], [1, 2], [3, 0]];
  } else if (kind === "hire") {
    p.fence = pick(r, ["tin", "cloth", "tin"]); p.gate = 0; p.gap = 6;
    p.tents.push(tent({ use: "sit", x: 0, z: back + 7, yaw: 0, w: 15, d: 7.4, top: 4.7, wall: 2.25, peaks: 3, door: 4.4, awning: 3, tv: true, heat: "coals", game: "carrom" }));
    p.tents.push(tent({ use: "women", x: F(-19.4), z: back + 12.4, yaw: F(1.57), w: 9, d: 6, top: 4, wall: 2.1, door: 2.4, lining: "wine", heat: "heater" }));
    for (let i = 0; i < 4; i++) p.tents.push(tent({ use: "sleep", x: F(20.2), z: back + 9 + i * 6.3, yaw: F(-1.57), w: 4.8, d: 4.6, wall: 1.85, door: 1.2, lit: i !== 2, canvas: own.canvas }));
    for (let i = 0; i < 2; i++) p.tents.push(tent({ use: "sleep", x: F(-20.4), z: back + 22 + i * 6.3, yaw: F(1.57), w: 4.8, d: 4.6, wall: 1.85, door: 1.2, lit: r() < 0.7 }));
    p.fire = { x: 0, z: -4.4, r: 1.05, kind: "bricks" };
    p.play = [F(7.4), 2.4];
    thing("net", F(-7.4), 9.6, 0, { w: 9 }); thing("goals", F(6.6), 12.4, 0, { w: 12 }); thing("swings", F(11.4), -2.8, F(-0.4)); thing("slide", F(11.6), 3.6, F(-1.2));
    thing("cabin", F(-21.4), back + 3.4, F(1.57), { w: 5.6, d: 2.6 }); thing("toilets", F(19.6), back + 3, F(-1.57), { n: 3, dye: "plain" }); thing("grill", F(-12), back + 5.4, F(0.5), { n: 2 }); thing("wood", F(-5.6), -6.4, F(0.3)); thing("jugs", F(9.4), back + 3.2); thing("dish", F(-10.4), back + 2.2);
    thing("sign", 0, d / 2); thing("floodlight", F(-15.4), 9.6, F(1)); thing("floodlight", F(15.2), 12.6, F(-1)); thing("flag", F(-6), d / 2 - 1.6);
    p.poles = [[F(-9), -9.6], [F(9), -9.6], [F(9), 0.6], [F(-9), 0.6], [F(-9), 16], [F(3.4), 18.4], [F(-3.4), 18.4]];
    p.strings = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3], [3, 6], [2, 5]];
    cars(3, F(13.2), 18, F(3.4), 0.05);
  } else {
    p.who = r() < 0.4 ? "men" : "family"; p.fence = pick(r, ["net", "link", "cloth"]); p.gate = F(-9); p.gap = 4.8;
    p.tents.push(tent({ use: "sit", x: F(3.6), z: back + 5.4, yaw: j(), w: span(r, 7.8, 9.2), d: 5.8, top: 3.8, wall: 2, door: 4.2, awning: 2.6, tv: r() < 0.8, heat: "coals", game: pick(r, ["carrom", "cards", "none"]) }));
    p.tents.push(tent({ use: "women", x: F(11.8), z: 2.6, yaw: F(-1.57) + j(), w: 7, d: 5, door: 2, heat: "heater", lining: "cream" }));
    p.tents.push(r() < 0.5 ? tent({ kind: "hair", use: "sit", x: F(-10.6), z: 0.4, yaw: F(1.57) + j(), w: 8.6, d: 4.2, wall: 1.7, top: 2.5, peaks: 3, door: 7.4, heat: "none", rug: "stripes", floor: "wine" }) : tent({ use: "sleep", x: F(-12), z: 0.6, yaw: F(1.57) + j(), w: 6, d: 4.4, door: 1.4 }));
    sleep(F(-11.4), back + 4, F(0.6));
    p.fire = { x: F(1.4), z: 0.8, r: 0.7, kind: pick(r, ["bricks", "drum", "bricks"]) };
    p.play = [F(3), 9.6];
    thing("cabin", F(-3.8), back + 2.6, 0, { w: 4.4, d: 2.4 }); thing("toilets", F(14.6), back + 3, F(-1.57), { n: 2, dye: pick(r, ["plain", "sky"]) }); thing("grill", F(-5.6), back + 6, 0.1); thing("wood", F(-4.4), 3.6, F(-0.3)); thing("jugs", F(-2), back + 4.5); thing("trampoline", F(10.6), 11.4); thing("dish", F(9.6), back + 2);
    if (r() < 0.6) thing("goals", F(1.2), 11.2, 0, { w: 9 }); else thing("net", F(1), 11.4, 0, { w: 8 });
    cars(2, F(-15), 9.6, F(2.7), F(0.04));
    p.poles = [[F(-5.6), -4.6], [F(8.2), -4.4], [F(7.6), 6.4], [F(-6), 6.6], [F(1.2), 7.6]];
    p.strings = [[0, 1], [1, 2], [2, 4], [4, 3], [3, 0], [0, 2], [1, 3]];
  }
  if (p.fence === "net") p.fenceDye = pick(r, ["green", "forest", "sand", "green"]);
  else if (p.fence === "tin") p.fenceDye = pick(r, ["plain", "grey", "plain", "sky"]);
  else if (p.fence === "cloth") p.fenceDye = pick(r, ["cream", "white", "sand"]);
  // outside: what's noisy, and what a lorry must reach
  const side = kind === "hire" ? -flip : flip;
  thing("generator", side * (w / 2 + 4.2), span(r, -d * 0.2, d * 0.1), span(r, -0.3, 0.3)); thing("tank", side * (w / 2 + 3.6), back + 3.4, 0, { n: r() < 0.4 ? 2 : 1 });
  if (kind === "hire") cars(2, F(-14), d / 2 + 5, F(-3.4), 0); else if (r() < 0.7) cars(1, p.gate - F(8), d / 2 + 4.6, 0, 1.4);
  // the ones let by the night, and a yard here and there, have buggies and quads out in front, on the side away from the parked cars
  if (kind === "hire" || (kind === "yard" && seed % 2 === 0)) {
    const at = p.gate + flip * (p.gap / 2 + 2.6), z = d / 2 + 4.4, row = kind === "hire" ? ["buggy", "quad", "quad", "buggy", "quad"] as const : ["quad", "buggy", "quad", "quad"] as const;
    let x = at + flip * 2.4;
    row.forEach((what, i) => { const half = what === "buggy" ? 1.35 : 1; x += flip * half; p.rides.push({ x, z: z + ((seed * 7 + i * 5) % 4) * 0.12, yaw: (((seed + i * 3) % 5) - 2) * 0.035, what, paint: (seed + i * (what === "buggy" ? 2 : 1)) % 6 }); x += flip * half; });
    thing("rides", at, z - 1, 0, { w: Math.abs(x - at), n: flip });
    p.keeper = { x: at - flip * 0.1, z: z + 0.35, yaw: 0 };
  }
  p.seats = seatsOf(p, r);
  // the host sits on his heels by the coals of the first sitting tent, his back to a side, not to his guests
  const t = p.tents[0]!, [hx, hz] = hearthOf(t), [x, z] = inTent(t, hx + 1.05, hz + 0.1);
  p.tea = { x, z, yaw: t.yaw - Math.PI / 2 };
  return p;
}
