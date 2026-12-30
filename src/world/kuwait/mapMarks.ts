/**
 * The marks on the map screen: which places get an icon, how famous each is (the dozen best
 * known show from far out, the rest as you come in), the groups the side list is sorted into, and
 * where the icons and the names go so that none lies over another: the more important first, each
 * kept only where it's clear of everything already placed, an icon's name beside it (to its
 * right, else its left, else under it, else left off). Pure data and arithmetic (no DOM): the tests
 * lay out real views with it.
 */
import type { LabelBox, Tier } from "../real/places";
import { artFor } from "./mapIconArt";

export interface MapMark {
  /** a site's id, or a name's own */
  id: string;
  /** a site's kind, or a drawing's ("town", "airport") */
  kind: string;
  /** its full name (the list's, and what you're told on going there) */
  name: string;
  /** its name on the map (shorter) */
  label: string;
  x: number;
  z: number;
  /** how famous: 0 shows from anywhere, 1 from the city's scale, 2 close in, 3 closest */
  rank: 0 | 1 | 2 | 3;
}

/** what a site must have to be marked (world/real/sites.ts's Site has them) */
export interface Markable { id: string; name: string; kind: string; listed?: boolean }

/** the best known, seen with the whole country in view */
const RANK0 = new Set(["towers", "failaka-village", "kubbar", "causeway", "mutla", "airport", "redfort", "field-burgan", "seacity", "kout", "border-abdali", "border-nuwaiseeb", "border-salmi", "farm-wafra", "farm-abdali", "sabah-reserve", "airbase", "range"]);
/** ... and the next, the better known first: seen with the city in view */
const RANK1 = new Set(["seif", "mosque", "liberation", "assembly", "souq", "hamra", "sharq", "jacc", "science", "shaheed", "green", "avenues", "watertowers", "jaber", "museum", "ascc", "mall360", "marina-mall",
  "port-shuwaikh", "port-shuaiba", "port-doha", "field-magwa", "field-minagish", "field-raudhatain", "field-sabriya", "reserve", "khiran", "ferry-salmiya", "ferry-failaka", "zoo", "camp1", "pens1", "exhibition", "ahmadi"]);

/** where each comes among its rank: the better known gets the room first */
const FAME = new Map([...RANK0, ...RANK1].map((id, k) => [id, k * 0.06]));
const fameOf = (id: string): number => FAME.get(id) ?? 3.5;

/** places the map marks that aren't sites of the game: [id, kind, name, latitude, longitude] */
export const MAP_ONLY: readonly [id: string, kind: string, name: string, lat: number, lon: number][] = [
  ["airport", "airport", "Kuwait International Airport", 29.2405, 47.9712],
  ["port-shuwaikh", "port", "Shuwaikh Port", 29.3522, 47.9268],
  ["port-shuaiba", "port", "Shuaiba Port", 29.0372, 48.1626],
  ["port-doha", "port", "Doha Port", 29.3806, 47.8003],
  ["farm-wafra", "farm", "Wafra farms", 28.5936, 48.0672],
  ["farm-abdali", "farm", "Abdali farms", 30.0282, 47.7176],
];

const rankOf = (id: string, listed: boolean): MapMark["rank"] => (RANK0.has(id) ? 0 : RANK1.has(id) ? 1 : listed ? 2 : 3);

/** the names written on the map where a site's own is long, or says more than the map needs */
const LABEL: Record<string, string> = {
  "failaka-village": "Failaka Island", mutla: "Mutla Ridge", kout: "Al Kout", seacity: "Sabah Al-Ahmad Sea City", "sabah-reserve": "Sabah Al-Ahmad Reserve",
  jacc: "JACC Opera House", ascc: "Abdullah Al-Salem Centre", causeway: "Sheikh Jaber Causeway", science: "Scientific Center", assembly: "National Assembly",
};

/** a name without what's in brackets after it ("Red Fort (Jahra)": "Red Fort") */
const short = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, "");

/**
 * The sites worth a mark: every one on the list, the causeway, and (closest in) the fuel stations
 * and the other desert camps and pens; `at` gives where each stands. Two marks never share a name on the map: the
 * second keeps its full one.
 */
export function siteMarks<S extends Markable>(sites: readonly S[], at: (s: S) => [number, number]): MapMark[] {
  const out: MapMark[] = [], used = new Set<string>();
  for (const s of sites) {
    const listed = s.listed !== false, fuel = !listed && s.kind === "roadside";
    if (!listed && !fuel && s.id !== "causeway" && !/^(camp|pens)\d/.test(s.id)) continue;
    if (!artFor(s.id, s.kind)) continue;
    const [x, z] = at(s);
    // (a fuel station's pump says what it is: no name by it)
    let label = fuel ? "" : LABEL[s.id] ?? short(s.name);
    if (label && used.has(label)) label = s.name;
    used.add(label);
    out.push({ id: s.id, kind: s.kind, name: s.name, label, x, z, rank: rankOf(s.id, listed || s.id === "causeway") });
  }
  return out;
}

/** what a place of the small map is, from its name: [a test of the name, id, kind] */
const BY_NAME: [RegExp, string, string][] = [
  [/kuwait towers/i, "towers", "landmark"], [/liberation/i, "liberation", "tower"], [/hamra/i, "hamra", "tower"], [/grand mosque/i, "mosque", "landmark"],
  [/seif/i, "seif", "landmark"], [/assembly/i, "assembly", "landmark"], [/cultural centre/i, "jacc", "landmark"], [/mubarakiya/i, "souq", "heritage"],
  [/souq sharq/i, "sharq", "landmark"], [/scientific/i, "science", "landmark"], [/shaheed/i, "shaheed", "park"], [/green island/i, "green", "park"],
  [/avenues/i, "avenues", "landmark"], [/water towers/i, "watertowers", "landmark"], [/stadium/i, "stadium", "sport"], [/red fort/i, "redfort", "heritage"],
  [/fish/i, "fishmarket", "heritage"], [/museum/i, "museum", "heritage"], [/sadu|house/i, "sadu", "heritage"], [/ferry/i, "ferry-pier", "coast"],
  [/heritage village/i, "failaka-village", "island"], [/ikaros|ruins|temple|dilmun/i, "ikaros", "island"], [/kubbar/i, "kubbar", "island"],
  [/ridge/i, "mutla", "desert"], [/beach|corniche/i, "beach", "beach"], [/marina|sea club|yacht/i, "yacht", "coast"], [/mall|crescent/i, "mall", "mall"],
  [/souq|souk|market/i, "market", "market"], [/park|garden/i, "park", "park"], [/island/i, "island", "island"], [/airport/i, "airport", "airport"],
  [/camp/i, "camp", "desert"], [/oil|field/i, "field", "oil"], [/border/i, "border", "border"], [/^kuwait city$/i, "city", "city"],
  [/^(wafra|abdali)$/i, "farm", "farm"], [/khiran/i, "khiran", "coast"],
];

/** a mark for a place known only by its name (the small map's): a landmark by what it's called, else a town */
export function placeMark(p: { name: string; x: number; z: number; id?: string; kind?: string }): MapMark {
  const hit = BY_NAME.find(b => b[0].test(p.name));
  const id = p.id ?? hit?.[1] ?? "town", kind = p.kind ?? hit?.[2] ?? "town";
  return { id, kind, name: p.name, label: short(p.name), x: p.x, z: p.z, rank: kind === "town" || kind === "city" || RANK0.has(id) ? 0 : 1 };
}

/** whether a mark of a rank shows at `scale` metres a pixel */
export function markShows(rank: number, scale: number): boolean {
  return rank <= 0 || scale <= (rank === 1 ? 75 : rank === 2 ? 24 : 10);
}

/** the side list's groups, and the kinds of place in each */
export const GROUPS: readonly { id: string; label: string; kinds: readonly string[] }[] = [
  { id: "landmark", label: "Landmarks", kinds: ["landmark", "mosque", "airport", "port"] },
  { id: "tower", label: "Towers", kinds: ["tower"] },
  { id: "heritage", label: "Heritage", kinds: ["heritage", "museum", "ruins"] },
  { id: "shop", label: "Shopping", kinds: ["mall", "market"] },
  { id: "park", label: "Parks", kinds: ["park", "farm"] },
  { id: "sea", label: "Sea", kinds: ["coast", "island", "beach", "ferry"] },
  { id: "sport", label: "Sport", kinds: ["sport"] },
  { id: "desert", label: "Desert", kinds: ["desert", "oil", "border", "roadside"] },
  { id: "town", label: "Towns", kinds: ["town", "city"] },
];
/** the malls and souqs among the landmarks (their kind says only "landmark") */
const SHOPS = new Set(["mall", "market", "souq", "avenues", "kout", "fish"]);

/** the group a place is listed under */
export function groupOf(id: string, kind: string): string {
  const a = artFor(id, kind) ?? "";
  if (SHOPS.has(a) && (kind === "landmark" || kind === "heritage" || kind === "coast")) return "shop";
  return GROUPS.find(g => g.kinds.includes(kind))?.id ?? "town";
}

// ---- where everything goes --------------------------------------------------------------------------

/** boxes already placed, on a grid of cells: a new one asks only the cells it covers */
export class Placed {
  private readonly grid = new Map<number, LabelBox[]>();
  constructor(private readonly cell = 96) {}
  private cells(b: LabelBox, pad: number, f: (l: LabelBox[] | undefined, k: number) => boolean | void): boolean {
    const C = this.cell;
    for (let i = Math.floor((b.x0 - pad) / C); i <= Math.floor((b.x1 + pad) / C); i++)
      for (let j = Math.floor((b.y0 - pad) / C); j <= Math.floor((b.y1 + pad) / C); j++) { const k = i * 65536 + j; if (f(this.grid.get(k), k) === true) return true; }
    return false;
  }
  add(b: LabelBox): void { this.cells(b, 0, (l, k) => { if (l) l.push(b); else this.grid.set(k, [b]); }); }
  /** does `b`, `pad` pixels round it, lie over one placed? */
  hits(b: LabelBox, pad = 0): boolean { return this.cells(b, pad, l => !!l?.some(o => b.x0 - pad < o.x1 && b.x1 + pad > o.x0 && b.y0 - pad < o.y1 && b.y1 + pad > o.y0)); }
}

export interface LayoutView { cx: number; cz: number; scale: number; W: number; H: number }
/**
 * A name to place: where it is, how important, its size on the screen, whether it sits beside a dot
 * (not centred), whether it's one of the big towns (written before the landmarks), and the mark that
 * carries the same name (its number, −1: none; it's written only where the mark's own isn't).
 */
export interface NameIn { x: number; z: number; tier: Tier; w: number; h: number; dot?: boolean; big?: boolean; twin?: number }
/** a mark to place, and its name's size on the screen */
export interface MarkIn { mark: MapMark; w: number; h: number }
export interface IconOut { i: number; x: number; y: number; size: number; /** how far it reaches from its middle (a ringed one: its disc) */ reach: number; box: LabelBox; label: { x: number; y: number; align: "left" | "right" | "center"; box: LabelBox } | null; /** how far it was moved aside to be clear of its neighbours (px) */ dx: number; dy: number }
export interface NameOut { i: number; sx: number; sy: number; box: LabelBox }

/** how much room the arrow that is you takes, from its middle (px) */
const ARROW = 16;
/**
 * An icon at (x, y), `reach` wide from its middle, where you're standing (`you`): moved off you the
 * way it lies, just far enough that your arrow doesn't cover it. Else where it is.
 */
export function besideYou(x: number, y: number, reach: number, you: readonly [number, number] | undefined): [number, number] {
  if (!you) return [x, y];
  const dx = x - you[0], dy = y - you[1], d = Math.hypot(dx, dy), room = reach + ARROW;
  if (d >= room) return [x, y];
  // (right on it: it stands above you)
  return d < 1 ? [you[0], you[1] - room] : [you[0] + dx / d * room, you[1] + dy / d * room];
}
/** a mark's icon on the screen: its size, and how far it reaches (`ringed`: bigger, on a disc) */
export const iconReach = (size: number, ringed: boolean): number => (ringed ? size * 1.25 * 0.7 : size / 2);

/** a landmark crowded by a better known one moves aside, this far at the most (px); the ways it's tried, the nearest first */
const ASIDE: [number, number][] = [[0, 0]];
for (const r of [8, 15, 22]) for (const [ux, uy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]] as const) ASIDE.push([ux * r, uy * r]);

/** whether a tier's names show at a zoom (places.ts's mapShows, passed in so this stays free of it) */
type Shows = (tier: Tier, scale: number) => boolean;

/**
 * Lay out a view: the icons and the names that show at this zoom, the more important first (the
 * cities, the famous icons, the big towns, the next icons, the towns, …), each where it lies over
 * nothing placed before it or already `taken`. A city's name covers a wide area: it's written where
 * it hides the fewest landmarks, near its middle; and a landmark moves aside a little for another. `forced` marks (the one picked, the one you're going to) always
 * show, a quarter bigger; `only` leaves out the rest of the marks (the list's filter); `you`: where
 * you are, which the icons stand beside and the names keep off; `quiet`: a mark whose name isn't wanted.
 */
export function layout(view: LayoutView, names: readonly NameIn[], marks: readonly MarkIn[], o: {
  size: number; taken?: readonly LabelBox[]; forced?: ReadonlySet<MapMark>; you?: readonly [number, number]; quiet?: MapMark; /** how far aside the forced ones were already standing: they stay there */ aside?: ReadonlyMap<MapMark, readonly [number, number]>; only?: (m: MapMark) => boolean; shows: Shows;
}): { icons: IconOut[]; names: NameOut[] } {
  const { cx, cz, scale, W, H } = view, placed = new Placed();
  for (const t of o.taken ?? []) placed.add(t);
  const me = o.you, blocked = (b: LabelBox, pad: number) => placed.hits(b, pad) || (!!me && b.x0 < me[0] + 20 && b.x1 > me[0] - 20 && b.y0 < me[1] + 20 && b.y1 > me[1] - 20);
  const sx = (x: number) => W / 2 + (x - cx) / scale, sy = (z: number) => H / 2 + (z - cz) / scale;
  type Cand = { pri: number; icon?: number; name?: number; labelOf?: number };
  const cands: Cand[] = [], icons: IconOut[] = [], out: NameOut[] = [], iconAt = new Map<number, IconOut>();
  // (the landmarks a city's name would rather not cover, and how much)
  const known: { x: number; y: number; w: number }[] = [];
  marks.forEach((m, i) => {
    const forced = o.forced?.has(m.mark) ?? false;
    if (!forced && (!markShows(m.mark.rank, scale) || (o.only && !o.only(m.mark)))) return;
    if (m.mark.rank < 2) known.push({ x: sx(m.mark.x), y: sy(m.mark.z), w: m.mark.rank ? 1 : 3 });
    const [ax, ay] = (forced && o.aside?.get(m.mark)) || [0, 0];
    const s = o.size * (forced ? 1.25 : 1), [x, y] = besideYou(sx(m.mark.x) + ax, sy(m.mark.z) + ay, iconReach(o.size, forced), me);
    if (x < -s || x > W + s || y < -s || y > H + s) return;
    if (forced) {
      // (ringed: its disc is wider than the picture)
      const reach = iconReach(o.size, true), box = { x0: x - reach, y0: y - reach, x1: x + reach, y1: y + reach }, ic = { i, x, y, size: s, reach, box, label: null, dx: ax, dy: ay };
      placed.add(box); icons.push(ic); iconAt.set(i, ic);
      if (m.mark !== o.quiet) cands.push({ pri: -1, labelOf: i });
      return;
    }
    const pri = m.mark.rank * 10 + fameOf(m.mark.id);
    cands.push({ pri, icon: i }, { pri: pri + 5, labelOf: i });
  });
  names.forEach((n, i) => {
    if (!o.shows(n.tier, scale)) return;
    const x = sx(n.x), y = sy(n.z);
    if (x < -n.w || x > W + n.w || y < -n.h || y > H + n.h) return;
    const pri = n.tier === 1 ? -0.5 : n.tier === 0 ? 9 : n.big ? 4 : n.tier === 2 ? 14 : n.tier === 3 ? 24 : 34;
    cands.push({ pri: (n.twin ?? -1) >= 0 ? Math.max(pri, marks[n.twin!]!.mark.rank * 10 + 9) : pri, name: i });
  });
  // (a stable sort: among equals, the order given, which is the more important first)
  cands.sort((a, b) => a.pri - b.pri);
  for (const c of cands) {
    if (c.icon !== undefined) {
      const m = marks[c.icon]!, s = o.size;
      // (only the well known are worth moving for: the rest wait for a closer look)
      for (const [dx, dy] of m.mark.rank < 2 ? ASIDE : ASIDE.slice(0, 1)) {
        const [x, y] = besideYou(sx(m.mark.x) + dx, sy(m.mark.z) + dy, s / 2, me);
        const box = { x0: x - s / 2 - 1, y0: y - s / 2 - 1, x1: x + s / 2 + 1, y1: y + s / 2 + 1 };
        if (placed.hits(box, 2)) continue;
        const ic = { i: c.icon, x, y, size: s, reach: s / 2, box, label: null, dx, dy };
        placed.add(box); icons.push(ic); iconAt.set(c.icon, ic);
        break;
      }
    } else if (c.labelOf !== undefined) {
      const ic = iconAt.get(c.labelOf);
      if (!ic) continue;
      const { w, h } = marks[c.labelOf]!, r = ic.reach + 3;
      const tries: IconOut["label"][] = [
        { x: ic.x + r, y: ic.y, align: "left", box: { x0: ic.x + r, y0: ic.y - h / 2, x1: ic.x + r + w, y1: ic.y + h / 2 } },
        { x: ic.x - r, y: ic.y, align: "right", box: { x0: ic.x - r - w, y0: ic.y - h / 2, x1: ic.x - r, y1: ic.y + h / 2 } },
        { x: ic.x, y: ic.y + r + h / 2, align: "center", box: { x0: ic.x - w / 2, y0: ic.y + r, x1: ic.x + w / 2, y1: ic.y + r + h } },
      ];
      // (a forced mark's name shows whatever's under it)
      const fit = tries.find(t => !blocked(t!.box, 2)) ?? (c.pri < 0 ? tries[0] : null);
      if (fit) { placed.add(fit.box); ic.label = fit; }
    } else {
      const n = names[c.name!]!;
      if (iconAt.get(n.twin ?? -1)?.label) continue;
      const at = (dx: number, dy: number) => { const x = sx(n.x) + dx, y = sy(n.z) + dy, x0 = n.dot ? x - 5 : x - n.w / 2; return { x, y, box: { x0, y0: y - n.h / 2, x1: x0 + n.w, y1: y + n.h / 2 } }; };
      let spots = [at(0, 0)];
      if (n.tier === 1 || n.big) {
        // (round about its middle: the fewest landmarks under it, then the nearest)
        const half = o.size / 2 + 2, near = known.filter(k => Math.abs(k.x - sx(n.x)) < n.w * 1.5 + half && Math.abs(k.y - sy(n.z)) < n.h * 2 + half + 20), all: { cost: number; at: (typeof spots)[number] }[] = [];
        for (const fy of [0, -0.6, 0.6, -1.2, 1.2, -1.7, 1.7]) for (const fx of [0, -0.35, 0.35, -0.7, 0.7]) {
          const a = at(fx * n.w, fy * n.h), b = a.box;
          // (aside costs more far out, where it's kilometres: the name mustn't seem another town's)
          const d = Math.hypot(fx * n.w, fy * n.h);
          let cost = d / 45 * (1 + Math.max(0, d * scale - 2000) / 8000);
          for (const k of near) if (k.x + half > b.x0 && k.x - half < b.x1 && k.y + half > b.y0 && k.y - half < b.y1) cost += k.w;
          all.push({ cost, at: a });
        }
        spots = all.sort((a, b) => a.cost - b.cost).map(a => a.at);
      }
      const fit = spots.find(a => !blocked(a.box, 3));
      if (!fit) continue;
      placed.add(fit.box);
      out.push({ i: c.name!, sx: fit.x, sy: fit.y, box: fit.box });
    }
  }
  return { icons, names: out };
}
