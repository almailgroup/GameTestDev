/**
 * Real-size Kuwait's wild ground, put right where the satellite's land cover (cover.ts) names it wrongly:
 * - the Jahra Pools Reserve (kuwaitbirds.org, BirdLife's 250 ha): the pools, and the beds of common reed
 *   (Phragmites) round them that ESA WorldCover calls "trees" and "crops", so that a date palm grove was
 *   planted on them; the salt flats round the reserve, with their low bushes and tamarisks;
 * - Failaka's open ground and Kubbar's middle: salt scrub, not lawns and fields.
 *
 * Pure (no three.js): the ground's cover, the planting (flora/plan.ts, in its worker) and the landmarks'
 * builders (siteNature.ts) all read it, so that the reeds stand where the water ends. The outlines are our
 * own, a few dozen corners each, laid out from looking at the place from above.
 */
import { toWorld } from "./geo";
import { DUNE_FIELDS, dunesAt } from "./dunes";

export type P2 = [number, number];

/** where the bird hide on the main pool stands: the reserve's own origin (metres, x east, z south) */
export const RESERVE = toWorld(29.364425, 47.692737);
/** the Jahra Pools' own origin's latitude and longitude (the landmark stands there) */
export const RESERVE_AT = [29.364425, 47.692737] as const;

/** the open water, each pool's edge (the reserve's own metres; the first is the main one) */
const EDGES: Record<string, P2[]> = {
  main: [[97, -265], [105, -225], [100, -174], [77, -162], [57, -157], [51, -125], [38, -110], [39, -82], [54, -70], [37, -36], [21, -19], [9, -3], [-10, 6], [-39, 27], [-74, 39], [-114, 75], [-163, 99], [-183, 119], [-198, 154], [-221, 180], [-241, 197], [-244, 160], [-218, 145], [-207, 108], [-166, 91], [-160, 56], [-131, 68], [-126, 28], [-152, 19], [-152, -18], [-166, -30], [-152, -59], [-114, -70], [-68, -73], [-56, -110], [-47, -133], [-4, -150], [16, -139], [28, -145], [22, -174], [48, -196], [42, -211], [28, -217], [25, -234], [42, -228], [77, -228], [89, -245]],
  south: [[-4, 168], [31, 188], [49, 229], [37, 252], [13, 254], [10, 234], [-16, 229], [-27, 240], [-16, 257], [-39, 275], [-68, 286], [-73, 303], [-99, 312], [-102, 338], [-94, 349], [-108, 364], [-99, 381], [-68, 385], [-50, 372], [-27, 372], [-16, 401], [13, 412], [16, 441], [2, 453], [-18, 450], [-27, 433], [-56, 427], [-71, 433], [-91, 418], [-108, 401], [-137, 407], [-172, 401], [-189, 398], [-183, 358], [-163, 318], [-137, 286], [-123, 269], [-99, 263], [-94, 240], [-56, 211], [-39, 188], [-16, 180]],
  west: [[-156, 180], [-114, 168], [-85, 163], [-71, 168], [-91, 191], [-120, 211], [-149, 232], [-157, 211]],
  dark: [[-222, 221], [-201, 206], [-198, 226], [-204, 269], [-227, 298], [-233, 318], [-247, 306], [-273, 300], [-261, 280], [-244, 272], [-247, 240], [-229, 236]],
  reedy: [[-279, 430], [-250, 410], [-244, 427], [-253, 456], [-267, 467], [-282, 450]],
  east1: [[347, -18], [389, -21], [392, -1], [372, 19], [353, 7]],
  east2: [[369, 85], [389, 84], [388, 97], [376, 107], [366, 101]],
  east3: [[386, 125], [418, 117], [418, 137], [395, 154], [380, 148]],
  east4: [[453, 82], [488, 68], [505, 76], [499, 97], [471, 114], [450, 111]],
  deep: [[100, 441], [141, 433], [146, 447], [123, 464], [100, 456]],
  far: [[-476, 608], [-424, 573], [-372, 598], [-382, 630], [-434, 618]],
  lagoon: [[795, 132], [867, 122], [951, 153], [1024, 215], [1076, 288], [1117, 370], [1065, 370], [1013, 319], [930, 308], [888, 329], [826, 257], [815, 184]],
};
/** the reedy islets standing in the main pool */
const ISLETS: P2[][] = [
  [[-94, -7], [-73, -24], [-39, -27], [-28, -1], [-39, 14], [-73, 16], [-94, 5]],
  [[-134, -47], [-120, -59], [-115, -41], [-128, -34]],
];

/** corners cut twice over: a shore's smooth line */
export function smoothRing(ring: readonly P2[], times = 2): P2[] {
  let r = ring as P2[];
  for (let t = 0; t < times; t++) {
    const o: P2[] = [];
    r.forEach((a, i) => { const b = r[(i + 1) % r.length]!; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); });
    r = o;
  }
  return r;
}

/** the pools' edges as they're drawn and planted to, by name (the reserve's own metres) */
export const POOLS: Readonly<Record<string, P2[]>> = Object.fromEntries(Object.entries(EDGES).map(([k, r]) => [k, smoothRing(r)]));
export const POOL_ISLETS: readonly P2[][] = ISLETS.map(r => smoothRing(r));

/**
 * The sandy tracks off the reserve's own round (which the streets draw), their middle lines (the reserve's
 * own metres): the two to the southern hides; the pair of banks that run the height of the beds, east of the
 * main pool and on south past the southern ones, with a ditch between them; the branch off the western one to
 * the south pool's east hide, and its spur north up the pool's shore.
 */
export const HIDE_TRACKS: readonly P2[][] = [
  [[-11, 607], [0, 574], [1, 544], [8, 487], [21, 446], [30, 422]],
  [[-143, 623], [-172, 577], [-195, 544], [-207, 527], [-215, 497], [-212, 455], [-201, 424]],
  [[150, -56], [152, -40], [160, 10], [168, 60], [176, 110], [184, 165], [194, 220], [203, 280], [212, 335], [221, 395], [230, 445], [240, 490], [252, 530], [275, 548], [302, 565]],
  [[151, -300], [153, -250], [160, -200], [166, -150], [176, -100], [187, -50], [196, 0], [206, 50], [216, 100], [225, 150], [232, 210], [243, 260], [252, 320], [260, 375], [270, 430], [282, 490], [293, 535], [302, 565]],
  [[184, 165], [175, 178], [160, 215], [143, 255], [125, 300], [108, 335], [90, 365], [70, 385], [42, 393], [35, 402], [30, 422]],
  [[42, 393], [45, 345], [52, 320]],
];
/** half a track's width, m */
export const TRACK_HALF = 2.2;
/** the ditch between the pair of banks, its middle line, and half its width */
export const DITCH: readonly P2[] = [[170, -56], [178, 5], [187, 55], [196, 105], [205, 158], [213, 215], [223, 270], [232, 328], [241, 385], [250, 438], [261, 490], [272, 526]];
export const DITCH_HALF = 2.4;
/** the salt flat along the east of them, dry and white, and half its width */
export const SALT_PAN: readonly P2[] = [[265, -55], [272, 0], [280, 60], [290, 130], [297, 180], [308, 240], [322, 290], [333, 340], [338, 400], [343, 430], [365, 450], [400, 470], [420, 485]];
export const SALT_HALF = 7;
/** clear ground (x, z, radius): round the hides and their views over the water, where the cars turn */
export const HIDE_PADS: readonly [number, number, number][] = [
  [0, -4, 6], [4, 2, 5], [11, 5, 4.5],
  [-199, 413, 15], [-186, 398, 9], [19, 447, 14], [6, 440, 9],
  [464, 62, 13], [440, 77, 8],
];

/** a wild class of ground, beyond the cover files' own (cover.ts COVER_CLASSES): a reed marsh and its pools; salt scrub with bushes; the same grown close */
export type WildClass = "marsh" | "bush" | "thicket";

const at = (r: readonly P2[], o: readonly [number, number] = RESERVE): P2[] => r.map(([x, z]) => [x + o[0], z + o[1]]);
/** the reed beds' ground: within the reserve's own round */
const BEDS = at([[-893, 515], [-737, 691], [284, 567], [505, 520], [700, 470], [1180, 443], [1211, 298], [1086, -178], [951, -343], [930, -612], [763, -637], [97, -509], [-70, -343], [-403, -178], [-549, 70], [-820, 422]]);
/** the salt flats between the two motorways and the bay, the reserve in them (Jahra's farms and gardens are over the road from them) */
const FLATS = at([[-2371, -565], [-2071, -105], [-1745, 335], [-1425, 640], [-1101, 815], [-804, 960], [-640, 1040], [-549, 1043], [-362, 1063], [-257, 1249], [97, 1477], [284, 1684], [1080, 2035], [2380, 2185], [3780, 1935], [4379, 1285], [5079, 585], [5579, 235], [5846, 185], [5846, -1515], [3479, -1515], [2479, -3715], [79, -3915], [-521, -3635], [-1521, -2385], [-2371, -1315]]);
const KUBBAR = toWorld(29.07187, 48.4926);
const KUBBAR_LIGHT = toWorld(29.07201, 48.49248);
/** Kubbar's scrub, inside its beaches (x, z from the light tower; short of -158, where the next tile starts, which has no ground cover: it would end there in a ruled line) */
const KUBBAR_SCRUB = ringOf(at([[-117, -120], [-65, -139], [-13, -148], [75, -135], [106, -104], [158, -89], [171, -26], [200, 15], [179, 62], [143, 108], [96, 155], [44, 176], [-29, 178], [-81, 165], [-124, 136], [-141, 112], [-134, 84], [-147, 52], [-142, 24], [-149, -6], [-139, -34], [-146, -62], [-132, -98]], KUBBAR_LIGHT));
/**
 * The least the bare ground stands at (x, z): Kubbar's low round rise and the shallows about it. The
 * height grid's points are 200 m apart, and only four of them are on the island: without this it's a
 * square step with the sea's floor cutting into it. And the hollows of Failaka's, filled.
 */
export function islandRise(x: number, z: number): number {
  const u = x - KUBBAR_LIGHT[0] - 14, v = z - KUBBAR_LIGHT[1] - 18;
  if (Math.abs(u) > 480 || Math.abs(v) > 480) {
    for (const [a, b, r] of HOLLOWS) if (Math.abs(x - a) < r && Math.abs(z - b) < r && Math.hypot(x - a, z - b) < r) return 0.35;
    return -Infinity;
  }
  const r = Math.hypot(u, v), knoll = 0.35 * Math.sin(u * 0.031 + 1) * Math.sin(v * 0.027) * Math.max(0, 1 - r / 170);
  return r > 480 ? -Infinity : 2.7 + knoll - 1.8 * (r / 170) ** 2 - Math.max(0, r - 235) * 0.12;
}
/** the tracks worn over it: the light and its hut to the landing beach, round by the helipad, and east */
export const KUBBAR_TRACKS: readonly (readonly P2[])[] = [
  [[-15, 6], [-47, 19], [-88, 37], [-137, 58], [-166, 62]],
  [[-124, 66], [-97, 83], [-65, 95], [-29, 107], [-9, 109], [22, 118]],
  [[-9, 109], [-2, 89], [12, 71], [30, 46], [36, 40]],
  [[4, 9], [36, 40], [70, 53], [111, 69], [142, 75]],
];
/** the bare ground in it: the light and its hut, the helipad, where the tracks meet */
const KUBBAR_BARE: readonly [number, number, number][] = [[-4, 0, 13], [-14, 8, 9], [35.5, 123.6, 13.5], [-9, 109, 5], [36, 40, 5]];
/** Failaka, shore to shore (x0, z0, x1, z1) */
const FAILAKA: readonly [number, number, number, number] = [27000, -10500, 41500, -1500];

/**
 * The fenced plot west of Failaka's Ikaros temple: an old orchard on the map, low scrub with not a palm or a
 * house on it in fact (the infrastructure's tool took it for a farm; world x, z)
 */
const SCRUB_PLOT = ringOf([[29353.4, -6394.7], [29388.4, -6322.7], [29424.4, -6339.7], [29391.4, -6405.7]]);
/** is (x, z) on that plot, or within `r` m of its fence? */
export function scrubPlot(x: number, z: number, r = 0): boolean {
  if (x < SCRUB_PLOT.x0 - r || x > SCRUB_PLOT.x1 + r || z < SCRUB_PLOT.z0 - r || z > SCRUB_PLOT.z1 + r) return false;
  return inRing(SCRUB_PLOT, x, z) || r > 0 && ringEdge(SCRUB_PLOT, x, z) < r;
}
/**
 * Two hollows of Failaka's in the height grid (x, z, radius): below the sea though they're far enough
 * inland that nothing says "shore", so the sea stood in them
 */
const HOLLOWS: readonly (readonly [number, number, number])[] = [[29364, -6336, 85], [31430, -6530, 65]];

export interface Ring { p: P2[]; x0: number; z0: number; x1: number; z1: number }
/** is (x, z) on Failaka (or off its shore)? */
export const onFailaka = (x: number, z: number): boolean => x > FAILAKA[0] && x < FAILAKA[2] && z > FAILAKA[1] && z < FAILAKA[3];

export function ringOf(p: P2[]): Ring {
  const xs = p.map(q => q[0]), zs = p.map(q => q[1]);
  return { p, x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
}
/** is (x, z) in the ring? */
export function inRing(r: Ring, x: number, z: number): boolean {
  if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) return false;
  let c = false;
  const p = r.p;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!, b = p[j]!;
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
/** how far (x, z) is from the ring's own line */
export function ringEdge(r: Ring, x: number, z: number): number {
  let best = Infinity;
  const p = r.p;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!, b = p[(i + 1) % p.length]!, ex = b[0] - a[0], ez = b[1] - a[1];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, Math.hypot(x - a[0] - t * ex, z - a[1] - t * ez));
  }
  return best;
}
const beds = ringOf(BEDS), flats = ringOf(FLATS);
const water: Ring[] = Object.values(POOLS).map(r => ringOf(at(r)));
const islets: Ring[] = POOL_ISLETS.map(r => ringOf(at(r)));

/** the pools in the world, for the planting along their edges */
export const POOL_RINGS: readonly Ring[] = [...water, ...islets];

/** Failaka's Heritage Village: where its frame stands (sites.ts), and its lake's edge in it (u, v), clockwise from above */
export const VILLAGE_AT = [29.441061, 48.281574, -15.1] as const;
export const VILLAGE_LAKE: readonly P2[] = smoothRing([[25, -68], [33, -76], [47, -73], [61, -78], [78, -74], [92, -75], [97, -66], [94, -46], [98, -24], [93, -3], [96, 21], [99, 46], [94, 71], [96, 96], [99, 119], [93, 143], [97, 164], [92, 182], [79, 186], [63, 180], [47, 187], [32, 182], [25, 170], [29, 148], [24, 128], [24, 104], [29, 80], [24, 56], [23, 34], [23, 6], [28, -16], [24, -36], [24, -52]], 1);
const VILLAGE = toWorld(VILLAGE_AT[0], VILLAGE_AT[1]), TURN = [Math.cos(VILLAGE_AT[2] * Math.PI / 180), Math.sin(VILLAGE_AT[2] * Math.PI / 180)] as const;
const lakeRing = ringOf(VILLAGE_LAKE.map(([u, v]) => [VILLAGE[0] + u * TURN[0] + v * TURN[1], VILLAGE[1] - u * TURN[1] + v * TURN[0]]));
/** how deep the village's lake is dug, and the reserve's pools, m */
const LAKE_DEEP = 0.95, POOL_DEEP = 0.2;
/**
 * How far the ground is dug down at (x, z) (world) for water to stand in: the reserve's pools, wading deep,
 * their bottoms falling away from the edge; the Heritage Village's lake, chest deep.
 */
export function dug(x: number, z: number): number {
  if (x > lakeRing.x0 && x < lakeRing.x1 && z > lakeRing.z0 && z < lakeRing.z1) return inRing(lakeRing, x, z) ? LAKE_DEEP * ease(ringEdge(lakeRing, x, z) / 8) : 0;
  if (x < RESERVE[0] - 500 || x > RESERVE[0] + 1130 || z < RESERVE[1] - 280 || z > RESERVE[1] + 640) return 0;
  const w = openWater(x, z);
  return w > 0 ? POOL_DEEP * ease(w / 6) : 0;
}
const ease = (t: number): number => { const q = Math.min(1, Math.max(0, t)); return q * q * (3 - 2 * q); };

/** the open water at (x, z) (world): how far in from its edge, m (−: how far out; −Infinity: no pool near) */
export function openWater(x: number, z: number): number {
  let best = -Infinity;
  for (const r of water) {
    if (x < r.x0 - 12 || x > r.x1 + 12 || z < r.z0 - 12 || z > r.z1 + 12) continue;
    const d = ringEdge(r, x, z);
    best = Math.max(best, inRing(r, x, z) ? d : -d);
  }
  if (best > 0) for (const r of islets) {
    if (x < r.x0 - 60 || x > r.x1 + 60 || z < r.z0 - 60 || z > r.z1 + 60) continue;
    const d = ringEdge(r, x, z);
    best = Math.min(best, inRing(r, x, z) ? -d : d);
  }
  return best;
}

/** ground kept bare at (x, z) (world): the reserve's, on a track to a hide or by one, within `r` of it; Kubbar's, round the light and the helipad */
export function bareGround(x: number, z: number, r = 0): boolean {
  if (x > KUBBAR_LIGHT[0] - 300) {
    const u = x - KUBBAR_LIGHT[0], v = z - KUBBAR_LIGHT[1];
    return KUBBAR_BARE.some(([a, b, q]) => Math.hypot(u - a, v - b) < q + r) || onLines(KUBBAR_TRACKS, u, v, 1.7 + r);
  }
  const u = x - RESERVE[0], v = z - RESERVE[1];
  if (u < -260 || u > 520 || v < -340 || v > 660) return false;
  for (const [a, b, q] of HIDE_PADS) if (Math.hypot(u - a, v - b) < q + r) return true;
  return onLines(HIDE_TRACKS, u, v, TRACK_HALF + r) || u > 160 && (onLines([DITCH], u, v, DITCH_HALF + r * 0.5) || onLines([SALT_PAN], u, v, SALT_HALF + r * 0.7));
}
/** is (u, v) within `r` of one of the lines? */
function onLines(lines: readonly (readonly P2[])[], u: number, v: number, r: number): boolean {
  for (const t of lines) for (let i = 0; i + 1 < t.length; i++) {
    const a = t[i]!, b = t[i + 1]!, ex = b[0] - a[0], ez = b[1] - a[1], k = Math.min(1, Math.max(0, ((u - a[0]) * ex + (v - a[1]) * ez) / (ex * ex + ez * ez)));
    if (Math.hypot(u - a[0] - k * ex, v - a[1] - k * ez) < r) return true;
  }
  return false;
}

/** is a service road here (world) packed sand, not asphalt? (the reserve's own round, and what turns off it) */
export function sandTrack(x: number, z: number): boolean {
  const u = x - RESERVE[0], v = z - RESERVE[1];
  return u > -900 && u < 1300 && v > -650 && v < (u > -100 && u < 60 ? 600 : 700);
}

/** how far past a field of dunes nothing's grown, m */
const DUNES_BARE = 90;
/** the tiles (i, j) that any of this touches (the rest are left as their file has them) */
export function wildTile(i: number, j: number): boolean {
  const x0 = i * 1000 - 16, z0 = j * 1000 - 16, x1 = x0 + 1032, z1 = z0 + 1032;
  const over = (a: number, b: number, c: number, d: number) => a < x1 && c > x0 && b < z1 && d > z0;
  return over(flats.x0, flats.z0, flats.x1, flats.z1) || over(...FAILAKA) || DUNE_FIELDS.some(f => over(f.x - f.r - DUNES_BARE, f.z - f.r - DUNES_BARE, f.x + f.r + DUNES_BARE, f.z + f.r + DUNES_BARE)) || over(KUBBAR[0] - 320, KUBBAR[1] - 320, KUBBAR[0] + 320, KUBBAR[1] + 320);
}

/**
 * How far the ground at (x, z) (world) is wild, 0 … 1: what green there is on it is salt scrub's dull olive,
 * nobody's lawn or field. The islands all over; on the mainland the flats round the reserve, coming in over
 * their outermost 90 m, so that no line shows where the farms' and gardens' own green begins.
 */
export function wildShare(x: number, z: number): number {
  if (onFailaka(x, z)) return 1;
  if (Math.hypot(x - KUBBAR[0], z - KUBBAR[1]) < 320) return 1;
  return inRing(flats, x, z) ? Math.min(1, ringEdge(flats, x, z) / 90) : 0;
}

/** What a cell of the cover really is, its middle at (x, z) (world): its class as the file has it, by name, or the right one. */
export function wildClass(cls: string, x: number, z: number): string {
  const green = cls === "trees" || cls === "crop" || cls === "grass";
  if (onFailaka(x, z)) return scrubPlot(x, z) ? "bush" : cls === "crop" || cls === "grass" ? "scrub" : cls;
  if (Math.hypot(x - KUBBAR[0], z - KUBBAR[1]) < 320) {
    if (!inRing(KUBBAR_SCRUB, x, z) || bareGround(x, z, 3)) return "sand";
    // (a dark belt of bushes behind the beach on every side but the reef's; within it dry scrub in drifts, with bare sand between)
    const u = x - KUBBAR_LIGHT[0], v = z - KUBBAR_LIGHT[1], n = Math.sin(u * 0.043 + 2 * Math.sin(v * 0.021)) + Math.sin(v * 0.057 + 1.7 * Math.sin(u * 0.033 + 2)) + 0.7 * Math.sin((u + v) * 0.11);
    if (ringEdge(KUBBAR_SCRUB, x, z) < 30 && u - v > -190 && u * 0.6 + v < 130) return n < -1.6 ? "bush" : "thicket";
    return n > 0.75 ? "thicket" : n < -2 ? "scrub" : "bush";
  }
  // (blown sand's bare, whatever the picture from space took it for, and nobody farms right up to it)
  if (green) for (const f of DUNE_FIELDS) if (Math.hypot(x - f.x, z - f.z) < f.r + DUNES_BARE) return dunesAt(x, z).share > 0 ? "sand" : "scrub";
  if (!inRing(flats, x, z)) return cls;
  const w = openWater(x, z);
  // (the pools' own bottoms bare mud, the reeds only along their edges)
  if (w > 9) return "wet";
  if (w > 0) return "marsh";
  if (bareGround(x, z, 2)) return "sand";
  if (inRing(beds, x, z)) return green || cls === "wet" || w > -10 ? "marsh" : cls === "scrub" ? "bush" : cls;
  return cls === "trees" || cls === "crop" ? "bush" : cls === "grass" ? "scrub" : cls;
}
