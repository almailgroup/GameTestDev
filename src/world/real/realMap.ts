/**
 * Real-size Kuwait's map screen (Tab, or the controller's View button) and what the mini map shows of
 * the sites: the default game's MapScreen over the country's own ground (the terrain grid: desert by
 * its rises, the sea by its depth, a finer picture of the city and its suburbs), with the overview's
 * highways and main roads, the borders, every landmark and site marked where it stands, and the list
 * of places to go (each landmark's arrival, then the towns).
 *
 * As on a web map: the coast drawn from OpenStreetMap's coastline (sharp at any zoom), the roads as
 * smooth lines with round joins, cased, wider as you zoom in and coloured by their class, the
 * highways' route numbers in shields along them and the big roads' names along them close in, and
 * the place names (places.ts) coming in as you zoom: the cities, the towns, then the suburbs, the
 * areas and the landmarks. © OpenStreetMap contributors, in the corner.
 */
import { AIRFIELD } from "./airfield/data";
import { FIELD_BOX, fieldRows } from "./airfield/near";
import { KIND_WORDS } from "../kuwait/mapPad";
import type { KuwaitMap } from "../kuwait/KuwaitMap";
import { MAP_ONLY, Placed, siteMarks, type MapMark } from "../kuwait/mapMarks";
import { destPin, youArrow } from "../kuwait/mapDraw";
import { MapScreen, type MapView } from "../kuwait/MapScreen";
import type { MapSpot } from "../../playground/ui/menuModel";
import { toWorld } from "./geo";
import { withCoasts } from "./mapBeyond";
import { declutter, nameKey, type LabelBox, type PlaceName } from "./places";
import type { RoadClass } from "./types";
import { footCentre, footprint, footRadius, sitePoint, type Site, type SiteKind } from "./sites";
import type { RealOverview } from "./tiles";

export interface MapPlace {
  name: string;
  x: number;
  z: number;
  /** which way you face on arriving */
  heading: number;
  /** stand exactly there (an island, a pier), not beside the nearest road */
  exact: boolean;
  site: Site | null;
}

/** the kinds of site, in the list's order, and their colour on the maps */
export const KIND_COLOUR: Record<SiteKind, string> = {
  tower: "#3f6fd8", landmark: "#d23b3b", heritage: "#b8732e", park: "#2f9a4e", sport: "#8a4fc8", coast: "#1f8fb0", island: "#14a3a3", desert: "#c7922f", oil: "#4a4a4a", border: "#6b6b6b", roadside: "#e0761c",
};
const ORDER: SiteKind[] = ["landmark", "tower", "heritage", "park", "coast", "sport", "island", "desert", "oil", "border", "roadside"];

/**
 * Where you're put down coming to each listed site: its own spot if it has one, else just off its
 * footprint on whichever side is dry land (`heightAt`: the ground), facing it.
 */
export function mapPlaces(sites: readonly Site[], heightAt: ((x: number, z: number) => number) | null = null): MapPlace[] {
  const out: MapPlace[] = [];
  for (const kind of ORDER) for (const s of sites) {
    if (s.kind !== kind || s.listed === false) continue;
    const [cx, cz] = footCentre(s), [w, d, ox = 0, oz = 0] = s.foot;
    let at: [number, number] | null = s.spot ? sitePoint(s, s.spot[0], s.spot[1]) : null;
    if (!at) {
      const sides: [number, number][] = [[ox, oz + d / 2 + 14], [ox + w / 2 + 14, oz], [ox - w / 2 - 14, oz], [ox, oz - d / 2 - 14]];
      for (const [u, v] of sides) { const p = sitePoint(s, u, v); if (!heightAt || heightAt(p[0], p[1]) > 0.5) { at = p; break; } }
      at ??= sitePoint(s, ...sides[0]!);
    }
    out.push({ name: s.name, x: at[0], z: at[1], heading: Math.atan2(cx - at[0], cz - at[1]), exact: !!s.spot, site: s });
  }
  return out;
}

export interface RealMapOptions {
  stage: HTMLElement;
  /** the country's own ground (the terrain grid) and whether a point's abroad */
  heightAt(x: number, z: number): number;
  abroadAt(x: number, z: number): boolean;
  /** the terrain grid's square */
  bounds: { x0: number; z0: number; x1: number; z1: number };
  borders: readonly [number, number][][];
  overview: RealOverview | null;
  sites: readonly Site[];
  /** the towns and the like, after the sites */
  towns: readonly { name: string; x: number; z: number }[];
  go(p: MapPlace): void;
  resolution?: number;
  /** the place names (places.ts: the places' and the landmarks') */
  names?: readonly PlaceName[];
  /** the land's outline (map.json): the coast drawn from it */
  land?: { rings: number[][]; holes: number[][] } | null;
  /** the parks' and the farms' outlines (map.json) */
  green?: { parks: number[][]; farms: number[][] } | null;
  /** the street tiles as the index lists them, [i, j, bytes, roads]: where there are many roads the land's painted as built-up */
  built?: readonly (readonly number[])[];
}

/** the marks on real-size Kuwait's map: the sites', and the few places it marks that aren't sites (the airport, the ports, the farms) */
export function realMarks(sites: readonly Site[]): MapMark[] {
  const extra = MAP_ONLY.filter(m => !sites.some(s => s.id === m[0])).map(([id, kind, name, lat, lon]): MapMark => { const [x, z] = toWorld(lat, lon); return { id, kind, name, label: id === "airport" ? "Kuwait Airport" : name, x, z, rank: id === "airport" || id.startsWith("farm") ? 0 : 1 }; });
  return [...siteMarks(sites, footCentre), ...extra];
}

/**
 * Which land is over the border, for the map's colours: outside the line the borders draw (closed
 * out to sea in the east; north of the bay the mainland east of Bubiyan is Iraq's), and not on an
 * island (the islands in these waters are all Kuwait's). `land`: the land's rings, the mainland the
 * biggest.
 */
export function abroadFrom(borders: readonly (readonly [number, number][])[], land: readonly (readonly number[])[]): ((x: number, z: number) => boolean) | null {
  const line = [...borders].sort((a, b) => b.length - a.length)[0];
  if (!line || line.length < 3 || land.length < 1) return null;
  // (south end first)
  const pts = line[0]![1] > line[line.length - 1]![1] ? [...line] : [...line].reverse(), south = pts[0]!, north = pts[pts.length - 1]!;
  const poly: (readonly [number, number])[] = [...pts, [20000, north[1]], [20000, -45000], [4e5, -45000], [4e5, south[1]]];
  const inPoly = (x: number, z: number) => {
    let inside = false;
    for (let k = 0, j = poly.length - 1; k < poly.length; j = k++) { const a = poly[k]!, b = poly[j]!; if ((a[1] > z) !== (b[1] > z) && x < a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])) inside = !inside; }
    return inside;
  };
  const box = (r: readonly number[]) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let k = 0; k < r.length; k += 2) { x0 = Math.min(x0, r[k]!); x1 = Math.max(x1, r[k]!); z0 = Math.min(z0, r[k + 1]!); z1 = Math.max(z1, r[k + 1]!); } return { r, x0, x1, z0, z1 }; };
  const boxes = land.map(box).sort((a, b) => (b.x1 - b.x0) * (b.z1 - b.z0) - (a.x1 - a.x0) * (a.z1 - a.z0)), islands = boxes.slice(1);
  const onIsland = (x: number, z: number) => islands.some(({ r, x0, x1, z0, z1 }) => {
    if (x < x0 || x > x1 || z < z0 || z > z1) return false;
    let inside = false;
    for (let k = 0, j = r.length - 2; k < r.length; j = k, k += 2) if ((r[k + 1]! > z) !== (r[j + 1]! > z) && x < r[k]! + (r[j]! - r[k]!) * (z - r[k + 1]!) / (r[j + 1]! - r[k + 1]!)) inside = !inside;
    return inside;
  });
  return (x, z) => !inPoly(x, z) && !onIsland(x, z);
}

/** how built-up the land is, 0 to 1, from the street tiles' road counts: each tile with its neighbours', smooth between the tiles' middles */
export function builtFrom(tiles: readonly (readonly number[])[], tile = 1000): (x: number, z: number) => number {
  const raw = new Map<number, number>(), n = new Map<number, number>();
  for (const [i, j, , roads] of tiles) { const t = Math.min(1, Math.max(0, ((roads ?? 0) - 30) / 190)); if (t > 0) raw.set(i! * 4096 + j!, t); }
  // (a lone tile of tracks in the desert fades out; a town's tiles hold together)
  for (const key of raw.keys()) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const k = key + a * 4096 + b;
    if (n.has(k)) continue;
    let sum = 0;
    for (let c = -1; c <= 1; c++) for (let d = -1; d <= 1; d++) sum += (raw.get(k + c * 4096 + d) ?? 0) * (c || d ? 1 : 2);
    n.set(k, sum / 10);
  }
  const at = (i: number, j: number) => n.get(i * 4096 + j) ?? 0;
  return (x, z) => {
    const fx = x / tile - 0.5, fz = z / tile - 0.5, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

/** each road class on the map: its width (m, drawn no thinner than `min` px nor wider than `max`), the zoom it shows to (m a pixel), its fill and its edge */
const ROAD_STYLE: Partial<Record<RoadClass, { m: number; min: number; max: number; upTo: number; fill: string; edge: string }>> = {
  // (the streets only close in, white with a quiet edge; the main roads pale gold; the motorways a warm orange with a firm casing)
  tertiary: { m: 9, min: 0.7, max: 7, upTo: 18, fill: "#ffffff", edge: "rgba(146,134,116,0.5)" },
  secondary: { m: 12, min: 0.9, max: 8.5, upTo: 48, fill: "#fffdf6", edge: "rgba(140,126,102,0.6)" },
  primary_link: { m: 7, min: 0.8, max: 6, upTo: 30, fill: "#fdebb0", edge: "rgba(160,128,62,0.65)" },
  primary: { m: 15, min: 1.1, max: 10, upTo: 140, fill: "#fdebb0", edge: "rgba(160,128,62,0.65)" },
  trunk_link: { m: 8, min: 0.9, max: 6.5, upTo: 40, fill: "#f9cd72", edge: "rgba(158,108,34,0.75)" },
  trunk: { m: 20, min: 1.5, max: 12, upTo: Infinity, fill: "#f9cd72", edge: "rgba(158,108,34,0.75)" },
  motorway_link: { m: 8, min: 0.9, max: 6.5, upTo: 40, fill: "#f4a84e", edge: "rgba(142,82,20,0.82)" },
  motorway: { m: 24, min: 1.9, max: 13, upTo: Infinity, fill: "#f4a84e", edge: "rgba(142,82,20,0.82)" },
};
/** drawn in this order (the smaller under the bigger) */
const ROAD_ORDER: RoadClass[] = ["tertiary", "secondary", "primary_link", "primary", "trunk_link", "trunk", "motorway_link", "motorway"];

/** the country's box: its borders, the islands off its coast, and sea enough beside them for its name */
function countryBox(borders: readonly (readonly (readonly [number, number])[])[]): { x0: number; z0: number; x1: number; z1: number } {
  const b = { x0: -1000, z0: -1000, x1: 74000, z1: 1000 };
  for (const l of borders) for (const [x, z] of l) { b.x0 = Math.min(b.x0, x); b.z0 = Math.min(b.z0, z); b.z1 = Math.max(b.z1, z); }
  return b;
}

/** the menu's little map: the mini map's greys, how many metres of country it shows along its longer side */
const QUIET = { sea: "#263746", land: "#59626b", park: "#5c7466", road: "rgba(255,255,255,0.62)", main: "#ffffff", reach: 9000 };

/** A map screen for real-size Kuwait (see MapScreen for what it does), and a picture of the country round a spot for the menu. */
export function realMapScreen(o: RealMapOptions): { screen: MapScreen; places: MapPlace[]; picture: (c: HTMLCanvasElement, at: MapSpot, dpr: number) => void } {
  const places = [...mapPlaces(o.sites, o.heightAt), ...o.towns.map(t => ({ name: t.name, x: t.x, z: t.z, heading: 0, exact: false, site: null }))];
  const { x0, z0, x1, z1 } = o.bounds, size = Math.max(x1 - x0, z1 - z0);
  // (the land's colours go by the border's line, where the coast is known: not every empty tile of desert is abroad)
  const over = o.land ? abroadFrom(o.borders, o.land.rings) : null;
  // (the coast's distance from its height: near enough for the picture's soft edge)
  const like = (X0: number, Z0: number, S: number) => ({
    info: {
      x0: X0, z0: Z0, sea: 0, cell: 200, n: Math.ceil(S / 200), shrink: 1, places: places.map(p => ({ name: p.name, x: p.x, z: p.z })), borders: o.borders,
      labels: [{ name: "KUWAIT", x: -20000, z: 30000 }, { name: "IRAQ", x: -60000, z: -110000 }, { name: "SAUDI ARABIA", x: -60000, z: 140000 }, { name: "Persian Gulf", x: 52000, z: 13000, west: 0 }],
    },
    size: S,
    heightAt: (x: number, z: number) => o.heightAt(x, z),
    coastAt: (x: number, z: number) => Math.max(-150, Math.min(150, o.heightAt(x, z) * 40)),
    abroadAt: (x: number, z: number) => (over ? over(x, z) : o.abroadAt(x, z)),
  }) as unknown as KuwaitMap;
  const byName = new Map(places.map(p => [p.name, p]));
  const roads = (o.overview?.roads ?? []).filter(r => r.pts.length >= 2);
  // (each class's roads as one path, in world metres: drawn at any zoom with no rebuilding)
  const paths = new Map<RoadClass, Path2D>();
  for (const r of roads) {
    if (!ROAD_STYLE[r.cls]) continue;
    let p = paths.get(r.cls);
    if (!p) paths.set(r.cls, p = new Path2D());
    r.pts.forEach(([x, z], k) => (k ? p.lineTo(x, z) : p.moveTo(x, z)));
  }
  // the marks: an icon for every site of the list (their names are written beside them)
  const marks = realMarks(o.sites), marked = new Set(marks.map(m => m.name));
  // the names: the places', and the towns of the list that aren't among them or by a mark
  const mapNames: PlaceName[] = (o.names ?? []).filter(n => !(n.tier === 5 && marked.has(n.en)));
  for (const t of o.towns) {
    if (!o.names || mapNames.some(n => nameKey(n.en) === nameKey(t.name) && Math.hypot(n.x - t.x, n.z - t.z) < 4000) || marks.some(m => Math.hypot(m.x - t.x, m.z - t.z) < 1500)) continue;
    mapNames.push({ en: t.name, ar: "", x: t.x, z: t.z, tier: 5, kind: "landmark", pop: 0, dot: "#d23b3b" });
  }
  const screen = new MapScreen(o.stage, like(x0, z0, size), (x, z, name) => {
    // (a place of the list where it is; a name or a spot picked on the map, as itself)
    const p = byName.get(name);
    o.go(p && p.x === x && p.z === z ? p : { name, x, z, heading: 0, exact: false, site: null });
  }, like(-9000, -7000, 26000), {
    resolution: o.resolution ?? 1536, maxScale: 220, whole: countryBox(o.borders), scaleLabel: l => `${l} (real size)`,
    landAt: (x, z) => o.heightAt(x, z) > 0.3 && !o.abroadAt(x, z),
    names: mapNames, land: o.land && { ...o.land, rings: withCoasts(o.land.rings) }, credit: "© OpenStreetMap contributors", marks, green: o.green ?? null, ...(o.built ? { builtAt: builtFrom(o.built) } : {}),
    overlay: function* (g, at, scale, view) {
      // the roads: every class's edge, then every class's fill, the smaller first (as one path a class, in world metres)
      g.save();
      const k = view.dpr / scale;
      g.setTransform(k, 0, 0, k, view.dpr * view.W / 2 - view.cx * k, view.dpr * view.H / 2 - view.cz * k);
      g.lineCap = g.lineJoin = "round";
      if (scale < 60) drawField(g, scale, "rgba(176,174,170,0.8)", "#8b8d92", "#63666c");
      const shown = ROAD_ORDER.filter(c => scale <= ROAD_STYLE[c]!.upTo && paths.has(c));
      const px = (c: RoadClass) => { const st = ROAD_STYLE[c]!; return Math.min(st.max, Math.max(st.min, st.m / scale)); };
      for (const pass of [0, 1]) for (const c of shown) {
        const st = ROAD_STYLE[c]!, w = px(c);
        // (the edge only where the road's wide enough for one to read)
        if (pass === 0 && w < 1.6) continue;
        g.strokeStyle = pass === 0 ? st.edge : st.fill;
        g.lineWidth = (pass === 0 ? w + (c === "motorway" || c === "trunk" ? 2.2 : 1.6) : w) * scale;
        g.stroke(paths.get(c)!);
        yield;
      }
      g.restore();
      // the sites' ground, where it's big enough to see
      for (const s of o.sites) {
        if (footRadius(s) / scale < 2.5) continue;
        // (a quiet plot under its icon: the parks' green, the rest a warm stone)
        g.fillStyle = s.kind === "park" ? "rgba(140,196,120,0.55)" : s.kind === "coast" || s.kind === "island" ? "rgba(240,228,196,0.5)" : "rgba(178,150,122,0.3)";
        g.beginPath();
        footprint(s).forEach(([x, z], k) => { const [sx, sy] = at(x, z); if (k) g.lineTo(sx, sy); else g.moveTo(sx, sy); });
        g.closePath();
        g.fill();
      }
    },
    labels: (g, at, scale, view, taken) => roadLabels(g, at, scale, view, taken, roads),
  });
  // (a site's kind on its card; a town's comes from the map's own names)
  screen.what = i => KIND_WORDS[places[i]?.site?.kind ?? ""] ?? "";

  let ground: { land: Path2D | null; parks: Path2D } | null = null;
  const rings = (l: readonly (readonly number[])[]) => { const p = new Path2D(); for (const r of l) { for (let k = 0; k < r.length; k += 2) if (k) p.lineTo(r[k]!, r[k + 1]!); else p.moveTo(r[k]!, r[k + 1]!); p.closePath(); } return p; };
  const picture = (c: HTMLCanvasElement, at: MapSpot, dpr: number): void => {
    const g = c.getContext("2d")!, W = c.width / dpr, H = c.height / dpr, scale = QUIET.reach / Math.max(W, H), k = dpr / scale;
    ground ??= { land: o.land ? rings([...withCoasts(o.land.rings), ...o.land.holes]) : null, parks: rings(o.green?.parks ?? []) };
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = ground.land ? QUIET.sea : QUIET.land;
    g.fillRect(0, 0, c.width, c.height);
    g.setTransform(k, 0, 0, k, c.width / 2 - at.x * k, c.height / 2 - at.z * k);
    if (ground.land) { g.fillStyle = QUIET.land; g.fill(ground.land); }
    g.fillStyle = QUIET.park;
    g.fill(ground.parks);
    g.lineCap = g.lineJoin = "round";
    for (const cls of ROAD_ORDER) {
      const st = ROAD_STYLE[cls]!, p = paths.get(cls), main = cls === "motorway" || cls === "trunk";
      if (!p || scale > st.upTo) continue;
      g.strokeStyle = main ? QUIET.main : QUIET.road;
      g.lineWidth = Math.min(st.max, Math.max(st.min, st.m / scale)) * scale * (main ? 1 : 0.7);
      g.stroke(p);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the names, the more important first, none over another nor over the spot
    g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    const near = mapNames.filter(n => n.en && n.tier > 0 && n.tier < 4 && Math.abs(n.x - at.x) / scale < W / 2 && Math.abs(n.z - at.z) / scale < H / 2).sort((a, b) => a.tier - b.tier || b.pop - a.pop).slice(0, 40);
    const boxes = near.map((n): LabelBox => { g.font = font(n); const w = g.measureText(n.en).width / 2 + 3, x = W / 2 + (n.x - at.x) / scale, y = H / 2 + (n.z - at.z) / scale; return { x0: x - w, y0: y - 8, x1: x + w, y1: y + 8 }; });
    const you: LabelBox = { x0: W / 2 - 22, y0: H / 2 - 22, x1: W / 2 + 22, y1: H / 2 + 22 };
    for (const i of declutter(boxes, 5, 40, [you, { x0: W - 190, y0: H - 20, x1: W, y1: H }])) {
      const b = boxes[i]!, n = near[i]!;
      if (b.x0 < 4 || b.x1 > W - 4 || b.y0 < 4 || b.y1 > H - 4) continue;
      g.font = font(n);
      g.strokeStyle = "rgba(24,32,40,0.8)"; g.lineWidth = 3.5;
      g.strokeText(n.en, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
      g.fillStyle = "#fff";
      g.fillText(n.en, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
    }
    if (at.view) {
      // (a view: which way it looks, a wedge of light from the spot)
      const a = Math.PI / 2 - at.heading, R = Math.min(W, H) * 0.32, glow = g.createRadialGradient(W / 2, H / 2, 4, W / 2, H / 2, R);
      glow.addColorStop(0, "rgba(63,224,255,0.75)"); glow.addColorStop(1, "rgba(63,224,255,0)");
      g.fillStyle = glow;
      g.beginPath(); g.moveTo(W / 2, H / 2); g.arc(W / 2, H / 2, R, a - 0.45, a + 0.45); g.closePath(); g.fill();
      g.fillStyle = "#3fe0ff"; g.strokeStyle = "#fff"; g.lineWidth = 2.5;
      g.beginPath(); g.arc(W / 2, H / 2, 7, 0, Math.PI * 2); g.fill(); g.stroke();
    } else {
      if (screen.dest) destPin(g, W / 2 + (screen.dest.x - at.x) / scale, H / 2 + (screen.dest.z - at.z) / scale);
      youArrow(g, W / 2, H / 2, Math.PI - at.heading);
    }
    g.font = "500 10.5px system-ui, sans-serif"; g.textAlign = "right"; g.fillStyle = "rgba(255,255,255,0.75)";
    g.fillText("© OpenStreetMap contributors", W - 8, H - 10);
  };
  return { screen, places, picture };
}
const font = (n: PlaceName): string => `${n.tier === 1 ? "700 15px" : n.tier === 2 ? "650 13px" : "550 12px"} system-ui, -apple-system, "Segoe UI", sans-serif`;

/** each site as the mini map draws it (twenty times a second: worked out once) */
const MINI = new WeakMap<Site, { cx: number; cz: number; R: number; foot: Path2D | null }>();

let field: { apron: Path2D; taxi: Path2D; runs: Path2D } | null = null;
/** the airport's aprons, taxiways and runways, in world metres (`scale`: metres a pixel) */
function drawField(g: CanvasRenderingContext2D, scale: number, apron: string, taxi: string, runway: string): void {
  if (!field) {
    field = { apron: new Path2D(), taxi: new Path2D(), runs: new Path2D() };
    for (const [x, z, w, d] of fieldRows()) field.apron.rect(x, z, w, d);
    for (const t of AIRFIELD.taxiways) for (let k = 0; k + 1 < t.pts.length; k += 2) if (k) field.taxi.lineTo(t.pts[k]!, t.pts[k + 1]!); else field.taxi.moveTo(t.pts[k]!, t.pts[k + 1]!);
    for (const r of AIRFIELD.runways) { field.runs.moveTo(r.a[0]!, r.a[1]!); field.runs.lineTo(r.b[0]!, r.b[1]!); }
  }
  g.save();
  g.fillStyle = apron;
  g.fill(field.apron);
  g.lineCap = g.lineJoin = "round";
  g.strokeStyle = taxi; g.lineWidth = Math.max(24, scale * 0.8); g.stroke(field.taxi);
  g.lineCap = "butt";
  g.strokeStyle = runway; g.lineWidth = Math.max(55, scale * 2); g.stroke(field.runs);
  g.restore();
}

/** the sites on the mini map: their ground, and a dot with a letter for the landmarks (in world metres) */
export function drawSitesMini(g: CanvasRenderingContext2D, sites: readonly Site[], x: number, z: number, reach: number, s: number): void {
  if (x + reach > FIELD_BOX.x0 && x - reach < FIELD_BOX.x1 && z + reach > FIELD_BOX.z0 && z - reach < FIELD_BOX.z1) drawField(g, 1 / s, "rgba(150,156,164,0.35)", "rgba(190,196,204,0.5)", "rgba(222,226,232,0.75)");
  for (const site of sites) {
    let on = MINI.get(site);
    if (!on) { const [cx, cz] = footCentre(site); MINI.set(site, on = { cx, cz, R: footRadius(site), foot: null }); }
    const { cx, cz, R } = on;
    if (Math.abs(cx - x) > reach + R || Math.abs(cz - z) > reach + R) continue;
    if (!on.foot) { const p = on.foot = new Path2D(); footprint(site).forEach(([px, pz], k) => (k ? p.lineTo(px, pz) : p.moveTo(px, pz))); p.closePath(); }
    g.fillStyle = KIND_COLOUR[site.kind] + "66";
    g.fill(on.foot);
    g.fillStyle = KIND_COLOUR[site.kind];
    g.strokeStyle = "rgba(255,255,255,0.9)";
    g.lineWidth = 1.5 / s;
    g.beginPath(); g.arc(cx, cz, 4 / s, 0, Math.PI * 2); g.fill(); g.stroke();
  }
}

/**
 * The roads' route numbers in shields along the highways (every few hundred pixels) and, close in,
 * the big roads' names along them (on a straight enough stretch, turned to read left to right),
 * each where it overlaps nothing drawn already (`taken`, the place names first).
 */
function roadLabels(g: CanvasRenderingContext2D, at: (x: number, z: number) => [number, number], scale: number, view: MapView, taken: LabelBox[], roads: RealOverview["roads"]): void {
  const { W, H } = view;
  const off = (x: number, y: number) => x < -40 || y < -40 || x > W + 40 || y > H + 40;
  // (what's drawn already, on a grid: each shield and name asks only round itself)
  const placed = new Placed();
  for (const t of taken) placed.add(t);
  const fits = (b: LabelBox) => !placed.hits(b, 2);
  const take = (b: LabelBox) => { taken.push(b); placed.add(b); };
  g.textBaseline = "middle";
  g.textAlign = "center";
  // the route numbers: the motorways' and trunk roads' (and the primaries' close in)
  if (scale <= 140) {
    const seen = new Map<string, [number, number][]>();
    g.font = "700 10.5px system-ui, sans-serif";
    for (const r of roads) {
      const big = r.cls === "motorway" || r.cls === "trunk";
      if (!r.ref || !(big || (r.cls === "primary" && scale <= 18))) continue;
      const ref = r.ref.split(";")[0]!.trim();
      if (!ref || ref.length > 6) continue;
      const every = big ? 260 : 320;
      let run = every * 0.5, [px, py] = at(...r.pts[0]!);
      for (let k = 1; k < r.pts.length; k++) {
        const [qx, qy] = at(...r.pts[k]!), L = Math.hypot(qx - px, qy - py);
        run += L;
        if (run >= every && !off(qx, qy)) {
          const w = Math.max(18, g.measureText(ref).width + 9), b: LabelBox = { x0: qx - w / 2, y0: qy - 8, x1: qx + w / 2, y1: qy + 8 };
          const near = seen.get(ref)?.some(([sx, sy]) => Math.hypot(sx - qx, sy - qy) < 200);
          if (!near && fits(b)) {
            take(b);
            (seen.get(ref) ?? seen.set(ref, []).get(ref)!).push([qx, qy]);
            g.fillStyle = r.cls === "motorway" ? "#2a63c0" : r.cls === "trunk" ? "#2c8656" : "#ffffff";
            g.strokeStyle = r.cls === "primary" ? "rgba(120,100,60,0.9)" : "#ffffff";
            g.lineWidth = 1.5;
            // a shield: square shoulders, drawn in to a point under the number
            g.beginPath();
            g.moveTo(b.x0 + 3, b.y0); g.lineTo(b.x1 - 3, b.y0); g.quadraticCurveTo(b.x1, b.y0, b.x1, b.y0 + 3); g.lineTo(b.x1, b.y0 + 9);
            g.quadraticCurveTo(b.x1, b.y1 - 1, qx, b.y1 + 2); g.quadraticCurveTo(b.x0, b.y1 - 1, b.x0, b.y0 + 9); g.lineTo(b.x0, b.y0 + 3); g.quadraticCurveTo(b.x0, b.y0, b.x0 + 3, b.y0);
            g.closePath(); g.stroke(); g.fill();
            g.fillStyle = r.cls === "primary" ? "#4a3b1c" : "#ffffff";
            g.fillText(ref, qx, qy);
            run = 0;
          }
        }
        px = qx; py = qy;
      }
    }
  }
  // the names along the big roads, close in
  if (scale <= 6) {
    const seen = new Map<string, [number, number][]>();
    g.font = "600 11px system-ui, sans-serif";
    g.lineJoin = "round";
    for (const r of roads) {
      if (!r.name || !(r.cls === "motorway" || r.cls === "trunk" || r.cls === "primary" || (r.cls === "secondary" && scale <= 3.5) || (r.cls === "tertiary" && scale <= 2))) continue;
      const w = g.measureText(r.name).width;
      // the longest straight piece in view that the name fits along
      let best: { x: number; y: number; a: number; L: number } | null = null;
      for (let k = 1; k < r.pts.length; k++) {
        const [ax, ay] = at(...r.pts[k - 1]!), [bx, by] = at(...r.pts[k]!), L = Math.hypot(bx - ax, by - ay);
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        if (L < w + 24 || off(mx, my) || (best && best.L >= L)) continue;
        let a = Math.atan2(by - ay, bx - ax);
        if (a > Math.PI / 2) a -= Math.PI; else if (a < -Math.PI / 2) a += Math.PI;
        best = { x: mx, y: my, a, L };
      }
      if (!best) continue;
      const c = Math.abs(Math.cos(best.a)), sn = Math.abs(Math.sin(best.a)), hw = (w * c + 13 * sn) / 2, hh = (w * sn + 13 * c) / 2;
      const b: LabelBox = { x0: best.x - hw, y0: best.y - hh, x1: best.x + hw, y1: best.y + hh };
      if (seen.get(r.name)?.some(([sx, sy]) => Math.hypot(sx - best!.x, sy - best!.y) < 260) || !fits(b)) continue;
      take(b);
      (seen.get(r.name) ?? seen.set(r.name, []).get(r.name)!).push([best.x, best.y]);
      g.save();
      g.translate(best.x, best.y);
      g.rotate(best.a);
      g.lineWidth = 3; g.strokeStyle = "rgba(255,255,255,0.92)";
      g.strokeText(r.name, 0, 0.5);
      g.fillStyle = "#62513a";
      g.fillText(r.name, 0, 0.5);
      g.restore();
    }
  }
  g.textAlign = "start";
}
