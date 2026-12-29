/**
 * Who comes to a house's diwaniya: the host, the son (or the nephew) who pours, the eldest, the regulars, each the
 * same man for good, with his own name, years, clothes, way of sitting and habits; and when each of them comes and
 * goes on a given evening. All of it from the house's own number (keepers.ts), nothing kept or looked up. Nobody
 * here is anybody: they go by their kunya, "Bu Salem", the father of Salem, as men do in Kuwait; the women by theirs.
 */
import { rng } from "../blocks/mesh";
import { eveningOf, keepsNight, type Keeper, type Sort } from "./keepers";

export type Role = "host" | "pours" | "eldest" | "regular" | "guest";
/** what they'd wear (the people's own dresses, engine/character/people/dresses.ts) */
export type Wears = "dishdasha" | "dishdashaShemagh" | "dishdashaCap" | "dishdashaBare" | "bisht" | "teeJeans" | "shirt" | "polo" | "sweater" | "sport" | "abaya" | "abayaOpen" | "abayaColour";
export interface Person {
  /** his number in the house, and the seed for all the rest about him */
  n: number; seed: number;
  role: Role;
  woman: boolean;
  years: number;
  name: { en: string; ar: string };
  wears: Wears;
  /** sat on a cushion: how his legs are folded, and which way round */
  way: "crossed" | "knee" | "side"; flip: boolean;
  /** 0 … 1: how much of the talk is his; how readily he laughs */
  talks: number; laughs: number;
}
/** an evening of his: from when till when he's there (hours, past 24 after midnight) */
export interface Stay { who: Person; from: number; to: number }

const FIRST: readonly (readonly [string, string])[] = [["Salem", "سالم"], ["Khalid", "خالد"], ["Fahad", "فهد"], ["Yousef", "يوسف"], ["Nasser", "ناصر"], ["Bader", "بدر"], ["Hamad", "حمد"], ["Meshal", "مشعل"], ["Abdullah", "عبدالله"], ["Saud", "سعود"], ["Talal", "طلال"], ["Ibrahim", "إبراهيم"], ["Majed", "ماجد"], ["Faisal", "فيصل"], ["Ali", "علي"], ["Hussain", "حسين"], ["Jassim", "جاسم"], ["Mubarak", "مبارك"], ["Rashid", "راشد"], ["Adel", "عادل"], ["Waleed", "وليد"], ["Anwar", "أنور"], ["Dawood", "داود"], ["Marzouq", "مرزوق"], ["Ahmad", "أحمد"], ["Humoud", "حمود"], ["Zaid", "زيد"], ["Osama", "أسامة"], ["Ghanim", "غانم"], ["Sulaiman", "سليمان"], ["Mishari", "مشاري"], ["Tareq", "طارق"]];

/** how old they are in each sort of room, from … to (the eldest's another ten or twenty on) */
const YEARS: Record<Sort, readonly [number, number]> = { sadu: [30, 62], grand: [32, 60], young: [20, 29], books: [34, 66], sea: [36, 68], hunt: [26, 54], oud: [30, 58], club: [22, 44], elders: [58, 76], tent: [26, 56] };
const pick = <T,>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length) % a.length]!;

function wears(r: () => number, sort: Sort, years: number, woman: boolean, role: Role): Wears {
  if (woman) return pick(r, years > 52 ? ["abaya", "abaya", "abayaColour"] as const : ["abaya", "abayaOpen", "abayaColour", "abayaOpen"] as const);
  if (role === "eldest" && (sort === "grand" || sort === "elders" || sort === "books") && r() < 0.6) return "bisht";
  if (sort === "young") return pick(r, ["teeJeans", "dishdashaBare", "sweater", "polo", "dishdashaCap", "sport", "teeJeans", "dishdashaBare"] as const);
  if (sort === "club") return pick(r, ["dishdashaBare", "polo", "dishdashaCap", "sweater", "dishdasha", "dishdashaBare"] as const);
  if (role === "pours") return pick(r, ["dishdashaBare", "dishdashaCap"] as const);
  if (role === "host") return pick(r, ["dishdasha", "dishdashaShemagh", "dishdashaCap", "dishdasha"] as const);
  return pick(r, sort === "hunt" || sort === "sadu" || sort === "tent" ? ["dishdashaShemagh", "dishdashaShemagh", "dishdasha", "dishdashaCap", "dishdashaBare"] as const : ["dishdasha", "dishdasha", "dishdashaShemagh", "dishdashaBare", "dishdashaCap", r() < 0.4 ? "shirt" : "dishdasha"] as const);
}

const known = new Map<number, Person[]>();
/** All who ever come: the host first, whoever pours, the eldest, then the rest, those who come most first. */
export function companyOf(k: Keeper): Person[] {
  let l = known.get(k.keeps);
  if (l) return l;
  l = [];
  const r = rng(k.seed * 53 + 11), [lo, hi] = YEARS[k.sort], n = Math.max(5, k.guests + 4) + 6, start = Math.floor(r() * FIRST.length), step = pick(r, [3, 5, 7, 9, 11, 13]);
  for (let i = 0; i < n; i++) {
    const role: Role = i === 0 ? "host" : i === 1 ? "pours" : i === 2 ? "eldest" : i < 3 + Math.ceil(k.guests * 0.55) ? "regular" : "guest";
    const host = l[0]?.years ?? 0, own = lo + r() * (hi - lo);
    // (the host's no boy, but in the young men's; his son's old enough to pour; the eldest is older than anybody)
    const years = Math.round(role === "host" ? Math.max(own, lo + (hi - lo) * 0.35) : role === "pours" ? (k.sort === "young" ? 19 + r() * 4 : 17 + r() * 9) : role === "eldest" ? Math.min(82, Math.max(host + 4, hi + 2 + r() * (k.sort === "young" ? 3 : 12))) : own);
    const name = FIRST[(start + i * step) % FIRST.length]!, mother = k.women;
    // (the young go by their own names among themselves)
    const plain = role === "pours" || years < 25;
    l.push({ n: i, seed: (k.seed * 7919 + i * 104729) >>> 0, role, woman: k.women, years, name: plain ? (mother ? pickGirl(r) : { en: name[0], ar: name[1] }) : mother ? { en: `Um ${name[0]}`, ar: `أم ${name[1]}` } : { en: `Bu ${name[0]}`, ar: `بو ${name[1]}` },
      wears: wears(r, k.sort, years, k.women, role), way: k.women ? (r() < 0.7 ? "side" : "crossed") : years > 60 ? (r() < 0.75 ? "crossed" : "knee") : r() < 0.55 ? "crossed" : "knee", flip: r() < 0.5, talks: 0.25 + r() * 0.75, laughs: r() });
  }
  if (known.size > 400) known.clear();
  known.set(k.keeps, l);
  return l;
}
const GIRLS: readonly (readonly [string, string])[] = [["Noura", "نورة"], ["Dana", "دانة"], ["Sara", "سارة"], ["Hessa", "حصة"], ["Fatma", "فاطمة"], ["Latifa", "لطيفة"], ["Munira", "منيرة"], ["Shaikha", "شيخة"]];
const pickGirl = (r: () => number): Person["name"] => { const g = pick(r, GIRLS); return { en: g[0], ar: g[1] }; };

/**
 * An evening's comings and goings (`week`: which one, a number that goes up; the same evening's always the same):
 * the host and whoever pours are there throughout; the eldest comes early and leaves before the last; the others
 * over the first hour or so, a few later on, and each goes when he's had enough.
 */
export function eveningOfThem(k: Keeper, day: number, week = 0, more = 0): Stay[] {
  const all = companyOf(k), r = rng((k.seed * 17 + day * 7 + week * 131 + 3) >>> 0), out: Stay[] = [], long = k.to - k.from;
  let room = k.guests - 2 + more;
  for (const who of all) {
    const a = r(), b = r(), c = r();
    if (who.role === "host" || who.role === "pours") { out.push({ who, from: k.from - 0.2, to: k.to }); continue; }
    if (room <= 0 || c > (who.role === "eldest" ? 0.94 : who.role === "regular" ? 0.88 : 0.6)) continue;
    room--;
    const late = who.role === "guest" && a > 0.5, from = who.role === "eldest" ? k.from + 0.05 + a * 0.3 : late ? k.from + long * (0.3 + 0.3 * a) : k.from + 0.03 + a * a * Math.min(1.3, long * 0.4);
    const to = who.role === "eldest" ? k.to - 0.5 - b * 0.8 : Math.min(k.to - 0.02 - b * 0.3, Math.max(from + 0.7, k.to - 0.05 - b * b * long * 0.5));
    out.push({ who, from, to });
  }
  return out;
}
/** who's there at an hour of a day (none: it isn't one of its evenings, or it's over) */
export function thereAt(k: Keeper, weekday: number, hour: number, week = 0): Person[] {
  const e = eveningOf(weekday, hour);
  if (!keepsNight(k.nights, e.day) || e.hour < k.from || e.hour > k.to) return [];
  return eveningOfThem(k, e.day, week).filter(s => e.hour >= s.from && e.hour < s.to).map(s => s.who);
}

/** how far from the head of the room the company sits, m: near enough to talk across */
const TOGETHER = 6;
/** how many more there's room for, by how many can sit: a big hall has more of them */
export const moreFor = (seats: number): number => Math.max(0, Math.min(5, Math.floor((seats - 12) / 3)));

/** a place to sit, in the room's own terms */
export interface Place { x: number; z: number; yaw: number; tag?: string }
/**
 * Who sits where: the places in the order they're taken. The head of the room, the middle of the side that looks at
 * the door, is the eldest's; the others sit down from there, close together but with a place left here and there;
 * the host near the door, to see who comes; whoever pours nearest the coffee. `door`: where one comes in.
 */
export function seating(places: readonly Place[], door: { x: number; z: number }, coffee: { x: number; z: number } | null, seed: number): { eldest: number; host: number; pours: number; rest: number[] } {
  const r = rng(seed * 19 + 1), n = places.length, d = places.map(p => Math.hypot(p.x - door.x, p.z - door.z)), far = Math.max(1, ...d), left = new Set<number>();
  for (let i = 0; i < n; i++) if (places[i]!.tag !== "cards") left.add(i);
  if (left.size < 5) for (let i = 0; i < n; i++) left.add(i);
  const best = (score: (i: number) => number): number => { let b = -1, s = -Infinity; for (const i of left) { const q = score(i); if (q > s) { s = q; b = i; } } if (b >= 0) left.delete(b); return b; };
  // (the head of the room: the far end of it from the door, and looking at who comes in)
  const looks = (i: number): number => { const p = places[i]!; return (Math.sin(p.yaw) * (door.x - p.x) + Math.cos(p.yaw) * (door.z - p.z)) / Math.max(0.3, d[i]!); };
  const eldest = best(i => (d[i]! > 0.75 * far ? 3 : 0) + d[i]! / far + looks(i) * 2);
  // (the host's by the door, whoever pours by the coffee; but in a long hall not off by themselves: the company's all at the one end)
  const e = places[Math.max(0, eldest)]!, off = (i: number): number => Math.max(0, Math.hypot(places[i]!.x - e.x, places[i]!.z - e.z) - TOGETHER);
  const host = best(i => -Math.abs(d[i]! - 2.4) / far + looks(i) * 0.1 - off(i) * 0.6 - (d[i]! > d[eldest]! ? 1 : 0));
  const pours = best(i => (coffee ? -Math.hypot(places[i]!.x - coffee.x, places[i]!.z - coffee.z) : -d[i]!) - off(i) * 2);
  // out from the head of the room, some of them left empty (the place by the eldest is: it's a guest's)
  const h = e, by = [...left].map(i => ({ i, s: Math.hypot(places[i]!.x - h.x, places[i]!.z - h.z) + r() * (far > 8 ? 0.8 : 1.6) + (places[i]!.tag === "cards" ? 50 : 0) })).sort((a, b) => a.s - b.s).map(q => q.i);
  const beside = by.findIndex(i => Math.hypot(places[i]!.x - h.x, places[i]!.z - h.z) < 1.05), kept = beside >= 0 ? by.splice(beside, 1) : [];
  const rest: number[] = [], later: number[] = [];
  by.forEach((i, k) => (k % 4 === 3 ? later : rest).push(i));
  return { eldest, host, pours, rest: [...rest, ...later, ...kept] };
}

/** where whoever pours can stand to hand somebody sitting his cup: how far round from straight before him, and how far off, the best first */
export const HANDING: readonly (readonly [number, number])[] = [1, 1.05, 1.1, 1.15, 1.2, 1.3, 1.4, 1.5].flatMap(d => [0, 0.2, 0.4, 0.6, 0.75, 0.9, 1, 1.1, 1.25, 1.4].flatMap(a => (a ? [[a, d], [-a, d]] : [[a, d]]) as [number, number][]))
  .sort((p, q) => far(p) - far(q));
function far([a, d]: readonly [number, number]): number { return Math.abs(a) * 0.3 + Math.abs(d - 1.05) * 1.6; }
/** where somebody would stand to hand him it, on ground that can be got to from the door (null: there's no room to) */
export function handing(grid: { same(ax: number, az: number, bx: number, bz: number): boolean }, door: { x: number; z: number }, s: { x: number; z: number; yaw: number; low: boolean }): [number, number] | null {
  // (from where he sits on it, a hand's breadth forward of the seat's own point)
  const bx = s.x + Math.sin(s.yaw) * ON_IT, bz = s.z + Math.cos(s.yaw) * ON_IT;
  for (const [a, d] of HANDING) { const l = d + (s.low ? 0.12 : 0), x = bx + Math.sin(s.yaw + a) * l, z = bz + Math.cos(s.yaw + a) * l; if (grid.same(door.x, door.z, x, z)) return [x, z]; }
  return null;
}
const ON_IT = 0.16;
/** Is a place one of the company's own: can he get up off it and walk away, and be handed a cup in it? (The very corner of two sofas, a table before it, isn't.) */
export function goodPlace(grid: { same(ax: number, az: number, bx: number, bz: number): boolean; on(x: number, z: number): number }, door: { x: number; z: number }, s: { x: number; z: number; yaw: number; low: boolean }): boolean {
  const at = grid.on(door.x, door.z);
  return at > 0 && grid.on(s.x + Math.sin(s.yaw) * ON_IT, s.z + Math.cos(s.yaw) * ON_IT) === at && !!handing(grid, door, s);
}
/** Would the street door's leaf, standing open into the room, be through the knees of whoever sat here? */
export function byLeaf(d: { x: number; z: number; nx: number; nz: number; w: number }, s: { x: number; z: number; yaw: number }): boolean {
  for (const side of [-1, 1]) for (let i = 0; i <= 6; i++) {
    const o = -(i / 6) * (d.w / 2 + 0.08), a = side * (d.w / 2 - 0.02), x = d.x - d.nz * a + d.nx * o - s.x, z = d.z + d.nx * a + d.nz * o - s.z, f = x * Math.sin(s.yaw) + z * Math.cos(s.yaw), l = x * Math.cos(s.yaw) - z * Math.sin(s.yaw);
    if (f > -0.35 && f < 0.95 && Math.abs(l) < 0.36) return true;
  }
  return false;
}
