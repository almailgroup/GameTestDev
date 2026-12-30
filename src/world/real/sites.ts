/**
 * Real-size Kuwait's landmarks and sites: where each of the hand-built pieces (the Kuwait Towers, Al
 * Hamra, the skyline's towers, the Grand Mosque, the souqs, the museums, the parks, the stadiums,
 * Failaka's old town, the desert camps, the oil fields, the border posts…) really stands, which way
 * it faces, how tall it really is and which builder makes it (siteBuilders.ts). Pure data and
 * geometry (no three.js): the tests, the map screen and the building worker's suppression read it.
 *
 * Positions are OpenStreetMap's (© OpenStreetMap contributors, ODbL): a named building's outline,
 * its middle and its turn from the smallest rectangle round it (assets-src/maps/real/), else a
 * landmark's node, else the place as the small world has it (kuwait/heritage.ts PLACES, the
 * outskirts' survey marks); see docs/landmarks.md and docs/heritage.md for the pieces themselves.
 *
 * Each site has a footprint (a turned rectangle, in real metres along its own axes): the ground the
 * piece covers. The streets keep off it (tests/realsites.test.ts checks every one against the street
 * tiles), and the OSM outlines and generated lots there are left out of the buildings (see
 * `suppression`), so the hand-built piece stands there in their place.
 */
import { moreCamps, surveyedCamp } from "./camps";
import { toWorld, TILE } from "./geo";
import { CITY_SITES } from "./sitesCity";
import { EXTRA_SITE_DEFS, GREEN_HULL } from "./sitesExtra";
import { NUWAISEEB_SITES } from "./infra/border";
import { PARK_SITES } from "./sitesParks";
import { SOUTH_SITES } from "./sitesSouth";
import { AIRPORT_SITES } from "./sitesAirport";
import { BASE_SITES, RANGE_SITE } from "./military/base/sites";

export type P2 = [number, number];

/** what kind of thing it is (the map's colour, and how far off it's drawn) */
export type SiteKind = "tower" | "landmark" | "heritage" | "park" | "sport" | "coast" | "island" | "desert" | "oil" | "border" | "roadside";

export interface SiteDef {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** the piece's turn (the Kit's: 0 its front, +z, faces south, 90 east, 180 north, −90 west), degrees */
  rot: number;
  /** its real height, m (to the tip of a spire, the top of a dome) */
  height: number;
  /** the builder (siteBuilders.ts) */
  build: string;
  /** how many real metres a metre of the builder's is (the landmarks and the skyline are drawn at six tenths: 1 / 0.6) */
  scale: number;
  /** the lot the builder's given, in its own metres (for the builders that take one) */
  w?: number;
  d?: number;
  /** the ground it covers, real metres along its own x and z, and its middle from its origin (own x, z) */
  foot: [w: number, d: number, ox?: number, oz?: number];
  /** the ferry's pier: how long it runs out to sea from the terminal's back (along its −z), m */
  pier?: number;
  /** ... and the ferry's way from its end out of the harbour to open water, metres of the site's own axes */
  pierOut?: readonly P2[];
  /** its ground's outline, if it isn't the footprint's rectangle: own x, z from its origin, real metres (anticlockwise from above) */
  poly?: P2[];
  /** where you're put down coming here: own x, z from its origin, real metres (default: the nearest road's edge) */
  spot?: P2;
  /** on the map screen's list (default: yes) */
  listed?: boolean;
  /** its own ground isn't flat enough to stand on as it is: the lowest of its footprint (default: the middle's) */
  low?: boolean;
  /** how far its pieces may reach past its footprint, m (a bridge over a road to another site) */
  reach?: number;
  /** the radius of its round plaza or lawn about its origin where that's wider than its footprint, m: the service roads are cut back off it too (siteStreets.ts) */
  plaza?: number;
  /** drawn over the ground as it is, the town left standing on it (no buildings left out, the streets crossing it): the Sea City's canals */
  overlay?: boolean;
  /** a building of the map's off its footprint that's left out with it: its own x, z and how far round, real metres (the Grand Mosque's minaret, an outline of its own behind the prayer hall, which its builder draws itself) */
  clear?: [x: number, z: number, r: number];
  /** a seed for the builder's randomness */
  seed?: number;
  kind: SiteKind;
}

/** a resolved site: in the world */
export interface Site extends SiteDef {
  x: number;
  z: number;
  /** rot, radians */
  yaw: number;
}

const S6 = 1 / 0.6;

/**
 * Al Shaheed Park's ground (OpenStreetMap's outline of it, way 1451022213), across its length in its
 * own frame: [z, x west, x east], real metres, along its length from its west end (the way
 * places.shaheedPark takes it).
 */
export const SHAHEED_STRIP: [number, number, number][] = [[-500, -64, 60], [-480, -71, 130], [-440, -81, 146], [-400, -91, 140], [-360, -101, 133], [-320, -111, 126], [-280, -118, 120], [-240, -126, 113], [-200, -134, 107], [-160, -141, 100], [-120, -149, 93], [-80, -149, 87], [-40, -149, 81], [0, -149, 79], [40, -149, 77], [80, -149, 74], [120, -149, 72], [160, -143, 70], [200, -137, 77], [240, -131, 86], [280, -123, 95], [320, -111, 104], [360, -98, 114], [400, -84, 123], [440, -69, 132], [480, -47, 108], [510, -25, 50]];
const stripPoly = (s: readonly (readonly [number, number, number])[]): P2[] => [...s.map(([z, a]) => [a, z] as P2), ...s.slice().reverse().map(([z, , b]) => [b, z] as P2)];
/** a tower of the skyline (kit/lib/skyline, at six tenths), set square to the compass, on its plaza */
const tower = (id: string, name: string, lat: number, lon: number, height: number, foot: number, fd = foot, oz = 0, rot = 0): SiteDef =>
  ({ id, name, lat, lon, rot, height, build: id, scale: S6, foot: [foot * S6, fd * S6, 0, oz * S6], kind: "tower" });

/**
 * Every site, by hand. (The outskirts' camps, pens and oil fields and the border posts are added by
 * `allSites` from where the small world puts them.)
 */
export const SITE_DEFS: SiteDef[] = [
  // ---- the old town's landmarks (kit/lib/landmarks, at six tenths: built 1 / 0.6 larger) ----------
  // (the three towers on their plaza at the point of Dasman, the main tower at the origin)
  { id: "towers", name: "Kuwait Towers", lat: 29.38968, lon: 48.0032, rot: -27, height: 187, build: "towers", scale: S6, foot: [130, 130, -10, 16], plaza: 55 * S6, spot: [-20, 85], kind: "landmark" },
  { id: "hamra", name: "Al Hamra Tower", lat: 29.37923, lon: 47.99309, rot: 0, height: 413, build: "hamra", scale: S6, foot: [66, 66, 6, 0], kind: "tower" },
  { id: "liberation", name: "Liberation Tower", lat: 29.36824, lon: 47.975, rot: 0, height: 372, build: "liberation", scale: S6, foot: [76, 82, 0, 4], kind: "tower" },
  { id: "mosque", name: "Grand Mosque", lat: 29.37936, lon: 47.97507, rot: 41.7, height: 74, build: "mosque", scale: S6, w: 66, d: 52, foot: [112, 90], clear: [-44.6, -78.2, 6], kind: "landmark" },
  { id: "assembly", name: "National Assembly", lat: 29.36993, lon: 47.96363, rot: 234.3, height: 30, build: "assembly", scale: S6, w: 120, d: 80, foot: [204, 136], kind: "landmark" },
  { id: "souq", name: "Souq Al-Mubarakiya", lat: 29.374516, lon: 47.973475, rot: 12.1, height: 8, build: "souq", scale: 1, w: 240, d: 113, foot: [242, 114, 0, 1.3], kind: "heritage" },
  { id: "sharq", name: "Souq Sharq", lat: 29.38953, lon: 47.98087, rot: 37, height: 18, build: "sharq", scale: S6, w: 100, d: 44, foot: [170, 76], kind: "landmark" },
  // ---- the skyline: the towers of Sharq, Mirqab and Qibla (kit/lib/skyline) -------------------------
  tower("nbk", "NBK Tower", 29.37788, 47.99187, 300, 36),
  tower("arraya", "Arraya Tower", 29.37649, 47.99047, 300, 31),
  // (Al Assima Tower is drawn over its own outline, with Assima Mall: sitesCity.ts)
  tower("kipco", "KIPCO Tower", 29.3759, 47.98689, 240, 42, 28),
  tower("crystal", "Crystal Tower", 29.37677, 47.97757, 240, 28),
  tower("cbk", "Central Bank of Kuwait", 29.37963, 47.97824, 230, 52, 40, 2, -16),
  tower("kia", "Kuwait Investment Authority Tower", 29.38274, 47.97894, 220, 33),
  tower("tijaria", "Al Tijaria Tower", 29.37014, 47.99236, 218, 36),
  tower("alshaya", "Burj Alshaya", 29.36228, 47.98085, 205, 64, 32),
  tower("awadi", "Dar Al Awadi", 29.38178, 47.98712, 171, 33, 22),
  tower("jon", "Al Jon Tower", 29.3707, 47.97415, 160, 24),
  tower("panasonic", "Panasonic Tower", 29.36241, 47.96407, 167, 26),
  { id: "jacc", name: "Sheikh Jaber Al-Ahmad Cultural Centre", lat: 29.36072, lon: 47.95681, rot: 0, height: 30, build: "jacc", scale: S6, w: 90, d: 50, foot: [150, 84], kind: "landmark" },
  // ---- the malls, and the city's sites added with them (sitesCity.ts) --------------------------------
  ...CITY_SITES,
  // ---- the heritage on the Gulf Road (kit/lib/heritage) ---------------------------------------------
  { id: "museum", name: "Kuwait National Museum", lat: 29.37332, lon: 47.96685, rot: 42, height: 20, build: "museum", scale: 1, foot: [172, 168, -22, -20], kind: "heritage" },
  { id: "sadu", name: "Sadu House", lat: 29.37441, lon: 47.96722, rot: 37.7, height: 8, build: "sadu", scale: 1, foot: [74, 70, 1, 0], kind: "heritage" },
  { id: "fishmarket", name: "Sharq fish market", lat: 29.38665, lon: 47.979, rot: 123, height: 10, build: "fishmarket", scale: S6, w: 50, d: 24, foot: [84, 40], kind: "heritage" },
  // ---- the parks and the places (kit/lib/places) --------------------------------------------------
  { id: "shaheed", name: "Al Shaheed Park", lat: 29.36076, lon: 47.98048, rot: 97.7, height: 12, build: "shaheed", scale: 1, foot: [300, 1010], poly: stripPoly(SHAHEED_STRIP), spot: [-60, -470], kind: "park" },
  { id: "green", name: "Green Island", lat: 29.36494, lon: 48.02759, rot: 0, height: 35, build: "green", scale: 1, foot: [456, 458, 30, -8], poly: GREEN_HULL, spot: [-215, 60], kind: "park" },
  { id: "ascc", name: "Sheikh Abdullah Al Salem Cultural Centre", lat: 29.34361, lon: 48.04061, rot: 60, height: 30, build: "ascc", scale: 1, foot: [290, 300, 40, 25], kind: "landmark" },
  { id: "science", name: "The Scientific Center", lat: 29.34956, lon: 48.08902, rot: -163.9, height: 26, build: "science", scale: 1, foot: [370, 110, -18, 15], kind: "landmark" },
  { id: "ferry-salmiya", name: "Ferry to Failaka (Ras Salmiya)", lat: 29.3511, lon: 48.0957, rot: 15, height: 10, build: "ferrySalmiya", scale: 1, foot: [26, 20], pier: 64, spot: [0, 14], kind: "coast" },
  { id: "jaber", name: "Jaber Al-Ahmad International Stadium", lat: 29.27147, lon: 47.91877, rot: 175.8, height: 40, build: "stadiumJaber", scale: 1.5, foot: [280, 230], kind: "sport" },
  { id: "sadaqa", name: "Al-Sadaqua Walsalam Stadium", lat: 29.32902, lon: 47.98767, rot: 109, height: 22, build: "stadiumClub", scale: 1.3, foot: [200, 158], kind: "sport" },
  { id: "watertowers", name: "Kuwait Water Towers", lat: 29.32955, lon: 47.98465, rot: 16, height: 62, build: "waterTowers", scale: S6, foot: [180, 160], kind: "landmark" },
  { id: "shaab", name: "Al-Sha'ab Sea Club", lat: 29.34306, lon: 48.04966, rot: -31, height: 8, build: "seaClubShaab", scale: 1, foot: [60, 36], kind: "coast" },
  // ---- out in the country (kit/lib/heritage) --------------------------------------------------------
  { id: "redfort", name: "Red Fort (Jahra)", lat: 29.34813, lon: 47.6798, rot: 219.2, height: 10, build: "redFort", scale: 1, foot: [74, 94], kind: "heritage" },
  // the Jahra Pools (siteNature.ts, wildLand.ts): the main pool from the bird hide on it, the southern pools, the salt lagoon, the visitors' yard
  { id: "reserve", name: "Jahra Pools Reserve", lat: 29.364425, lon: 47.692737, rot: 0, height: 8, build: "reserve", scale: 1, foot: [460, 560, -60, -20], spot: [12, 3.5], overlay: true, kind: "park" },
  { id: "reserve-south", name: "Jahra Pools Reserve (the southern pools)", lat: 29.361441, lon: 47.691913, rot: 0, height: 4, build: "reserveSouth", scale: 1, foot: [440, 560], reach: 420, overlay: true, listed: false, kind: "park" },
  { id: "reserve-east", name: "Jahra Pools Reserve (the salt lagoon)", lat: 29.363069, lon: 47.699948, rot: 0, height: 4, build: "reserveEast", scale: 1, foot: [800, 420], overlay: true, listed: false, kind: "park" },
  { id: "reserve-centre", name: "Jahra Reserve visitor centre", lat: 29.356723, lon: 47.691662, rot: 0, height: 6, build: "reserveCentre", scale: 1, foot: [71, 62], poly: [[-30.5, 8.2], [0, 14], [25, 18.5], [30.2, 19.4], [32.2, 9], [33.2, 6.2], [36.2, 1.4], [39, -1.2], [39.5, -28.2], [27.9, -32], [5.6, -38], [-20.3, -41.7]], spot: [6, -26], kind: "park" },
  { id: "reserve-lodge", name: "Jahra Reserve offices", lat: 29.356739, lon: 47.692453, rot: 0, height: 6, build: "reserveLodge", scale: 1, foot: [63, 124, 4, -30], poly: [[-24, 14.5], [-21.5, 29], [-2, 32], [7, 24], [20, -8], [36, -55], [36, -92], [-10, -92], [-18, -60], [-26, -32], [-26.5, -2]], listed: false, kind: "park" },
  ...PARK_SITES,
  { id: "rasalard", name: "Ras Al-Ard Sea Club", lat: 29.346, lon: 48.0981, rot: -70, height: 8, build: "seaClubRas", scale: 1, foot: [60, 36], kind: "coast" },
  ...SOUTH_SITES,
  ...AIRPORT_SITES,
  // ---- Al-Bariq Air Base (military/base: made up, on empty desert) ----
  ...BASE_SITES, RANGE_SITE,
  { id: "khiran", name: "Khiran canals (Sea City)", lat: 28.668, lon: 48.385, rot: 0, height: 10, build: "khiran", scale: 1, foot: [150, 120], kind: "coast" },
  { id: "kubbar", name: "Kubbar Island", lat: 29.07201, lon: 48.49248, rot: 0, height: 27, build: "kubbar", scale: 1, foot: [40, 40, -3, 2], spot: [-84, 36], low: true, kind: "island" },
  // ---- Failaka Island's old town at Az-Zour, and its pier (kit/lib/places) ---------------------------
  { id: "ferry-failaka", name: "Failaka ferry pier", lat: 29.430761, lon: 48.269636, rot: 131.05, height: 10, build: "ferryFailaka", scale: 1, foot: [60, 110, 0, -55], poly: [[34, 25.5], [23.8, 10.6], [5.6, 7.2], [-2, 45.4], [28.6, 51.2]], pier: 111, pierOut: [[0, -190], [8, -225], [31, -268], [62, -325], [85, -430]], spot: [-1.9, 12], kind: "island" },
  { id: "failaka-village", name: "Failaka Heritage Village", lat: 29.441061, lon: 48.281574, rot: -15.1, height: 10, build: "failakaVillage", scale: 1, foot: [420, 560, 0, -126], poly: [[-116.5, -198], [-116.5, -153], [-68.5, -153], [-68.5, -99], [-116.5, -99], [-116.5, 196], [113.5, 199.4], [119, -198]], spot: [-86, -126], kind: "island" },
  { id: "ikaros", name: "Ikaros temple and fort (Failaka)", lat: 29.430607, lon: 48.279362, rot: 9, height: 4, build: "ikaros", scale: 1, foot: [98, 114, -5.6, 9.6], spot: [12.5, 7.5], low: true, kind: "island" },
  { id: "dilmun", name: "Dilmun palace and temples (Failaka)", lat: 29.429477, lon: 48.275985, rot: 0, height: 5, build: "dilmun", scale: 1, foot: [58, 70, 0, 4], spot: [2.5, 31], low: true, kind: "island" },
  { id: "tell-saad", name: "Tell Sa'ad (Failaka)", lat: 29.429018, lon: 48.271633, rot: 0, height: 5, build: "tellSaad", scale: 1, foot: [148, 136], poly: [[-10.6, -67.5], [-73, -8.6], [25.5, 67.6], [73.4, 23.2]], spot: [16, 14], listed: false, low: true, kind: "island" },
];

// ---- the outskirts: where the small world puts its camps, pens and oil fields -----------------------

/** a point of the small world's survey (40 times smaller than life: tools/kuwait/build_kuwait.py) as a latitude and longitude */
export function surveyLatLon(x: number, z: number): [number, number] {
  const KM_LON = 111.32 * Math.cos(29.3 * Math.PI / 180), KM_LAT = 110.6;
  return [29.22 - z * 40 / 1000 / KM_LAT, 47.8 + x * 40 / 1000 / KM_LON];
}
/** (the same survey marks as kuwait/Outskirts.ts: CAMPS, PENS, FIELDS) */
const CAMPS: P2[] = [[-250, -655], [-560, -230], [-720, 120], [-40, 60], [170, 240], [420, 1010], [880, 830], [240, -920], [-380, -1300], [-900, -600], [640, 1380], [-150, 760]];
const PENS: P2[] = [[60, 330], [130, 395], [-120, -120], [230, 1280], [-460, 420], [520, 150]];
const FIELDS: { name: string; at: P2; wells: number }[] = [
  { name: "Burgan", at: [520, 560], wells: 9 }, { name: "Magwa", at: [560, 330], wells: 5 }, { name: "Minagish", at: [-640, 560], wells: 5 },
  { name: "Raudhatain", at: [40, -1680], wells: 6 }, { name: "Sabriya", at: [330, -1420], wells: 5 },
];
/** a nudge for the marks that land on a road or a farm's wall in the real world, real metres east and south */
const NUDGE: Record<string, P2> = { "field-burgan": [0, -68], "field-raudhatain": [0, -28] };

function outskirts(): SiteDef[] {
  const out: SiteDef[] = [];
  const add = (d: Omit<SiteDef, "lat" | "lon">, at: P2) => {
    const [lat, lon] = surveyLatLon(at[0], at[1]), n = NUDGE[d.id];
    out.push({ ...d, lat: lat - (n ? n[1] / 110600 : 0), lon: lon + (n ? n[0] / 97078.75140714366 : 0) });
  };
  CAMPS.forEach((c, i) => out.push(surveyedCamp(i, ...surveyLatLon(c[0], c[1]))));
  out.push(...moreCamps());
  PENS.forEach((c, i) => add({ id: `pens${i + 1}`, name: i === 0 ? "Camel pens (Kabd)" : `Camel and sheep pens ${i + 1}`, rot: (i * 61) % 360, height: 4, build: "ezba", scale: 1, w: 45, d: 35, foot: [46, 36], spot: [30, 30], seed: 200 + i, listed: i === 0, kind: "desert" }, c));
  FIELDS.forEach((f, i) => add({ id: `field-${f.name.toLowerCase()}`, name: `${f.name} oil field`, rot: (i * 73) % 360, height: 70, build: "oilField", scale: 1, w: 160, d: 110, foot: [162, 112], spot: [95, 70], seed: f.wells, kind: "oil" }, f.at));
  return out;
}

// ---- the border posts: where a highway leaves the country --------------------------------------------

/**
 * A border post on each motorway or trunk road that crosses the land border: on it, 80 m inside,
 * square to it (the posts stand over the road, so they're the one kind of site that may).
 */
/** the open crossing's middle, from the carriageway its post is measured from, m: the highway's median */
export const OPEN_MID = 9.4;
export function borderSites(roads: readonly { cls: string; name?: string; pts: P2[] }[], borders: readonly P2[][]): SiteDef[] {
  const out: SiteDef[] = [];
  const NAMES: [number, number, string][] = [[30.0, 47.75, "Abdali"], [28.55, 48.4, "Nuwaiseeb"], [29.1, 46.55, "Salmi"]];
  for (const r of roads) {
    if (r.cls !== "motorway" && r.cls !== "trunk") continue;
    for (let k = 0; k + 1 < r.pts.length; k++) for (const b of borders.slice(0, 1)) for (let q = 0; q + 1 < b.length; q++) {
      const t = segCross(r.pts[k]!, r.pts[k + 1]!, b[q]!, b[q + 1]!);
      if (t === null) continue;
      const [ax, az] = r.pts[k]!, [bx, bz] = r.pts[k + 1]!, L = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / L, dz = (bz - az) / L;
      const cx = ax + (bx - ax) * t, cz = az + (bz - az) * t;
      // (inside: the way the road comes from, if that's the end of it nearer the middle of Kuwait)
      const s = Math.hypot(ax - 0, az - 0) < Math.hypot(bx, bz) ? -1 : 1;
      const x = cx + dx * 80 * s, z = cz + dz * 80 * s, lat = 29.3727 - z / 110600, lon = 47.9758 + x / 97078.75140714366;
      const near = NAMES.reduce((a, n) => (Math.hypot(n[0] - lat, n[1] - lon) < Math.hypot(a[0] - lat, a[1] - lon) ? n : a));
      const id = `border-${near[2].toLowerCase()}`;
      if (out.some(o => o.id === id || Math.hypot(toWorld(o.lat, o.lon)[0] - x, toWorld(o.lat, o.lon)[1] - z) < 400)) continue;
      out.push({ id, name: `${near[2]} border`, lat, lon, rot: Math.atan2(dx, dz) * 180 / Math.PI, height: 12, build: "borderPost", scale: 1, w: 40, foot: [40, 26], spot: [26, 40 * s], kind: "border", ...(near[2] === "Abdali" ? { build: "borderOpen", w: 42, foot: [46, 26, OPEN_MID, 0] as const, spot: [-14, 40 * s] as const } : {}) });
    }
  }
  return out;
}

function segCross(a: P2, b: P2, c: P2, d: P2): number | null {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

// ---- in the world -----------------------------------------------------------------------------------

export function resolve(d: SiteDef): Site {
  const [x, z] = toWorld(d.lat, d.lon);
  return { ...d, x, z, yaw: d.rot * Math.PI / 180 };
}

/** every site (the border posts too, given the overview's roads and the borders) */
export function allSites(roads: readonly { cls: string; name?: string; pts: P2[] }[] = [], borders: readonly P2[][] = []): Site[] {
  return [...SITE_DEFS, ...EXTRA_SITE_DEFS, ...outskirts(), ...NUWAISEEB_SITES, ...borderSites(roads, borders).filter(b => !NUWAISEEB_SITES.some(n => n.id === b.id))].map(resolve);
}

/** a point of a site's own frame (real metres), in the world */
export function sitePoint(s: Site, u: number, v: number): P2 {
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
  return [s.x + u * c + v * n, s.z - u * n + v * c];
}

/** a site's footprint, grown by `grow`: its four corners in the world (anticlockwise from above) */
export function footprint(s: Site, grow = 0): P2[] {
  if (s.poly) return growPoly(s.poly, grow).map(([u, v]) => sitePoint(s, u, v));
  const [w, d, ox = 0, oz = 0] = s.foot, hw = w / 2 + grow, hd = d / 2 + grow;
  return [sitePoint(s, ox + hw, oz + hd), sitePoint(s, ox + hw, oz - hd), sitePoint(s, ox - hw, oz - hd), sitePoint(s, ox - hw, oz + hd)];
}

/** the footprint's middle, in the world */
export function footCentre(s: Site): P2 {
  return sitePoint(s, s.foot[2] ?? 0, s.foot[3] ?? 0);
}

/** where one stands before a site who comes from there: just off its footprint, or where they are if that's as near */
export function approach(s: Site, from: P2): P2 {
  const [cx, cz] = footCentre(s), far = Math.hypot(cx - from[0], cz - from[1]), at = (d: number): P2 => [from[0] + (cx - from[0]) * d / far, from[1] + (cz - from[1]) * d / far];
  let d = 0;
  while (d + 2 < far && !onFoot(s, ...at(d + 2), 12)) d += 2;
  return d < 24 ? from : at(d);
}

/** how far the footprint reaches from its middle, m */
export function footRadius(s: Site): number {
  return Math.hypot(s.foot[0], s.foot[1]) / 2;
}

/** a polygon pushed out by `by` (each point away from its middle: near enough for the shapes here) */
function growPoly(p: readonly P2[], by: number): P2[] {
  if (!by) return p.slice();
  const cx = p.reduce((a, q) => a + q[0], 0) / p.length, cz = p.reduce((a, q) => a + q[1], 0) / p.length;
  return p.map(([x, z]) => { const d = Math.hypot(x - cx, z - cz) || 1; return [x + (x - cx) / d * by, z + (z - cz) / d * by] as P2; });
}

/** is (x, z) on the footprint (grown by `grow`)? */
export function onFoot(s: Site, x: number, z: number, grow = 0): boolean {
  // (an outline: in it, or within `grow` of its edge; pushing a concave outline out from its middle would twist it)
  if (s.poly) {
    const p = footprint(s);
    if (!grow) return inPoly(x, z, p);
    const d = edgeDist(x, z, p);
    return grow > 0 ? inPoly(x, z, p) || d <= grow : inPoly(x, z, p) && d >= -grow;
  }
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), [cx, cz] = footCentre(s), dx = x - cx, dz = z - cz;
  return Math.abs(dx * c - dz * n) <= s.foot[0] / 2 + grow && Math.abs(dx * n + dz * c) <= s.foot[1] / 2 + grow;
}

/** how far (x, z) is from a polygon's nearest edge */
export function edgeDist(x: number, z: number, r: readonly P2[]): number {
  let d = Infinity;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
    const [xa, za] = r[b]!, ex = r[a]![0] - xa, ez = r[a]![1] - za, L2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((x - xa) * ex + (z - za) * ez) / L2));
    d = Math.min(d, Math.hypot(x - xa - ex * t, z - za - ez * t));
  }
  return d;
}

/** where you're put down at a site, and which way you face (towards it) */
export function arrival(s: Site): { x: number; z: number; heading: number } | null {
  if (!s.spot) return null;
  const [x, z] = sitePoint(s, s.spot[0], s.spot[1]), [cx, cz] = footCentre(s);
  return { x, z, heading: Math.atan2(cx - x, cz - z) };
}

/** a ferry site's pier, as the ferry wants it (its deck's height `top` is put right once it's built on the ground) */
export function pierOf(s: Site): { x: number; z: number; dir: P2; len: number; top: number; name: string; out?: P2[] } | null {
  if (!s.pier) return null;
  const [x, z] = sitePoint(s, 0, -9);
  return { x, z, dir: [-Math.sin(s.yaw), -Math.cos(s.yaw)], len: s.pier, top: 1.4, name: s.kind === "island" ? "Failaka" : "Ras Salmiya", ...(s.pierOut ? { out: s.pierOut.map(([u, v]) => sitePoint(s, u, v)) } : {}) };
}

// ---- the buildings left out where a site stands -------------------------------------------------------

/** how far round a footprint the buildings are cleared too, m (a lot's wall mustn't stand against a landmark) */
export const CLEAR_GROW = 3;

/**
 * The footprints over tile (i, j) whose buildings are left out, packed for the building worker:
 * count, then each polygon's point count and points (x, z). Null if none.
 */
/** (`more`: other ground nothing stands on, as polygons: the airfield) */
export function suppression(sites: readonly Site[], i: number, j: number, more: readonly P2[][] = []): Float32Array | null {
  // (a tile's buildings reach a little past its edges: a site just over the edge may stand on one of them)
  const M = 250, x0 = i * TILE - M, z0 = j * TILE - M, T = TILE + 2 * M, polys: P2[][] = [];
  const add = (p: P2[]): void => { if (!(p.every(q => q[0] < x0) || p.every(q => q[0] > x0 + T) || p.every(q => q[1] < z0) || p.every(q => q[1] > z0 + T))) polys.push(p); };
  for (const s of sites) {
    if (s.kind === "border" || s.overlay) continue;
    add(footprint(s, CLEAR_GROW));
    if (s.clear) { const [u, v, r] = s.clear; add(Array.from({ length: 8 }, (_, a) => sitePoint(s, u + Math.sin(a * Math.PI / 4) * r, v + Math.cos(a * Math.PI / 4) * r))); }
  }
  for (const p of more) add(p);
  if (!polys.length) return null;
  const a = new Float32Array(1 + polys.reduce((n, p) => n + 1 + p.length * 2, 0));
  let o = 0;
  a[o++] = polys.length;
  for (const p of polys) { a[o++] = p.length; for (const [x, z] of p) { a[o++] = x; a[o++] = z; } }
  return a;
}

export function unpackPolys(a: Float32Array): P2[][] {
  const out: P2[][] = [];
  let o = 1;
  for (let k = 0, n = a[0]!; k < n; k++) {
    const m = a[o++]!, p: P2[] = [];
    for (let q = 0; q < m; q++, o += 2) p.push([a[o]!, a[o + 1]!]);
    out.push(p);
  }
  return out;
}

export function inPoly(x: number, z: number, r: readonly P2[]): boolean {
  let c = false;
  for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
    const [xa, za] = r[a]!, [xb, zb] = r[b]!;
    if ((za > z) !== (zb > z) && x < ((xb - xa) * (z - za)) / (zb - za) + xa) c = !c;
  }
  return c;
}

/** does the segment a–b cross or lie in the polygon? */
export function segInPoly(a: P2, b: P2, r: readonly P2[]): boolean {
  if (inPoly(a[0], a[1], r) || inPoly(b[0], b[1], r)) return true;
  for (let i = 0, ii = r.length - 1; i < r.length; ii = i++) if (segCross(a, b, r[ii]!, r[i]!) !== null) return true;
  return false;
}

/** the roads (pieces of street tiles) that run over a site's footprint, kerb included */
export function roadsOnFoot<R extends { cls: string; pts: P2[]; width: number; bridge?: boolean; tunnel?: boolean }>(s: Site, roads: Iterable<R>, grow = 0): R[] {
  const out: R[] = [], [cx, cz] = footCentre(s), reach = footRadius(s) + grow + 40;
  for (const r of roads) {
    if (r.tunnel) continue;
    const poly = footprint(s, grow + r.width / 2);
    for (let k = 0; k + 1 < r.pts.length; k++) {
      const a = r.pts[k]!, b = r.pts[k + 1]!;
      if (Math.min(a[0], b[0]) > cx + reach || Math.max(a[0], b[0]) < cx - reach || Math.min(a[1], b[1]) > cz + reach || Math.max(a[1], b[1]) < cz - reach) continue;
      if (segInPoly(a, b, poly)) { out.push(r); break; }
    }
  }
  return out;
}

/** do two polygons overlap (a corner of one in the other, or two edges crossing)? */
export function polysOverlap(a: readonly P2[], b: readonly P2[]): boolean {
  if (a.length < 3 || b.length < 3) return false;
  if (a.some(p => inPoly(p[0], p[1], b)) || b.some(p => inPoly(p[0], p[1], a))) return true;
  for (let i = 0, ii = a.length - 1; i < a.length; ii = i++) for (let j = 0, jj = b.length - 1; j < b.length; jj = j++) {
    if (segCross(a[ii]!, a[i]!, b[jj]!, b[j]!) !== null) return true;
  }
  return false;
}

/** the buildings that stay: those whose outline and lot keep off every polygon (and how many went) */
export function keepClear<B extends { ring: P2[]; lot: P2[] | null }>(buildings: B[], polys: readonly P2[][]): { kept: B[]; removed: number } {
  if (!polys.length) return { kept: buildings, removed: 0 };
  const boxes = polys.map(p => bbox(p));
  const kept: B[] = [];
  let removed = 0;
  for (const b of buildings) {
    let hit = false;
    for (let k = 0; k < polys.length && !hit; k++) {
      const box = boxes[k]!;
      for (const r of [b.ring, b.lot]) {
        if (!r || r.length < 3) continue;
        const rb = bbox(r);
        if (rb[0] > box[2] || rb[2] < box[0] || rb[1] > box[3] || rb[3] < box[1]) continue;
        if (polysOverlap(r, polys[k]!)) { hit = true; break; }
      }
    }
    if (hit) removed++; else kept.push(b);
  }
  return { kept, removed };
}

function bbox(r: readonly P2[]): [number, number, number, number] {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return [x0, z0, x1, z1];
}
