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

/** the sandy tracks to the hides, off the reserve's own round (which the streets draw): their middle lines (the reserve's own metres) */
export const HIDE_TRACKS: readonly P2[][] = [
  [[-11, 607], [0, 574], [1, 544], [8, 487], [21, 446], [30, 422]],
  [[-143, 623], [-172, 577], [-195, 544], [-207, 527], [-215, 497], [-212, 455], [-201, 424]],
];
/** half a track's width, m */
export const TRACK_HALF = 2.2;
/** clear ground (x, z, radius): round the hides and their views over the water, where the cars turn */
export const HIDE_PADS: readonly [number, number, number][] = [
  [0, -4, 15], [11, 6, 7],
  [-199, 413, 15], [-186, 398, 9], [19, 447, 14], [6, 440, 9],
  [464, 62, 13], [440, 77, 8],
];

/** a wild class of ground, beyond the cover files' own (cover.ts COVER_CLASSES): a reed marsh and its pools; salt scrub with bushes; the same grown close */
export type WildClass = "marsh" | "bush" | "thicket";

const at = (r: readonly P2[], o: readonly [number, number] = RESERVE): P2[] => r.map(([x, z]) => [x + o[0], z + o[1]]);
/** the reed beds' ground: within the reserve's own round */
const BEDS = at([[-893, 515], [-737, 691], [284, 567], [505, 520], [700, 470], [1180, 443], [1211, 298], [1086, -178], [951, -343], [930, -612], [763, -637], [97, -509], [-70, -343], [-403, -178], [-549, 70], [-820, 422]]);
/** the salt flats between the motorway and the bay, the reserve in them */
const FLATS = at([[-2403, 223], [-1757, 567], [-1237, 836], [-924, 1001], [-674, 1115], [-549, 1043], [-362, 1063], [-257, 1249], [97, 1477], [284, 1684], [5846, 1684], [5846, -3983], [-2403, -3983]]);
const KUBBAR = toWorld(29.07187, 48.4926);
const KUBBAR_LIGHT = toWorld(29.07201, 48.49248);
/** Kubbar's scrub, inside its beaches (x, z from the light tower; short of -158, where the next tile starts, which has no ground cover: it would end there in a ruled line) */
const KUBBAR_SCRUB = ringOf(at([[-117, -120], [-65, -139], [-13, -148], [75, -135], [106, -104], [158, -89], [171, -26], [200, 15], [179, 62], [143, 108], [96, 155], [44, 176], [-29, 178], [-81, 165], [-124, 136], [-141, 112], [-134, 84], [-147, 52], [-142, 24], [-149, -6], [-139, -34], [-146, -62], [-132, -98]], KUBBAR_LIGHT));
/**
 * The least the bare ground stands at (x, z): Kubbar's low round rise and the shallows about it. The
 * height grid's points are 200 m apart, and only four of them are on the island: without this it's a
 * square step with the sea's floor cutting into it.
 */
export function islandRise(x: number, z: number): number {
  const u = x - KUBBAR_LIGHT[0] - 14, v = z - KUBBAR_LIGHT[1] - 18;
  if (Math.abs(u) > 480 || Math.abs(v) > 480) return -Infinity;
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

export interface Ring { p: P2[]; x0: number; z0: number; x1: number; z1: number }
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
  if (u < -260 || u > 520 || v < -40 || v > 660) return false;
  for (const [a, b, q] of HIDE_PADS) if (Math.hypot(u - a, v - b) < q + r) return true;
  return onLines(HIDE_TRACKS, u, v, TRACK_HALF + r);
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

/** the tiles (i, j) that any of this touches (the rest are left as their file has them) */
export function wildTile(i: number, j: number): boolean {
  const x0 = i * 1000 - 16, z0 = j * 1000 - 16, x1 = x0 + 1032, z1 = z0 + 1032;
  const over = (a: number, b: number, c: number, d: number) => a < x1 && c > x0 && b < z1 && d > z0;
  return over(flats.x0, flats.z0, flats.x1, flats.z1) || over(...FAILAKA) || over(KUBBAR[0] - 320, KUBBAR[1] - 320, KUBBAR[0] + 320, KUBBAR[1] + 320);
}

/** What a cell of the cover really is, its middle at (x, z) (world): its class as the file has it, by name, or the right one. */
export function wildClass(cls: string, x: number, z: number): string {
  const green = cls === "trees" || cls === "crop" || cls === "grass";
  if (x > FAILAKA[0] && x < FAILAKA[2] && z > FAILAKA[1] && z < FAILAKA[3]) return cls === "crop" || cls === "grass" ? "scrub" : cls;
  if (Math.hypot(x - KUBBAR[0], z - KUBBAR[1]) < 320) {
    if (!inRing(KUBBAR_SCRUB, x, z) || bareGround(x, z, 3)) return "sand";
    // (a dark belt of bushes behind the beach on every side but the reef's; within it dry scrub in drifts, with bare sand between)
    const u = x - KUBBAR_LIGHT[0], v = z - KUBBAR_LIGHT[1], n = Math.sin(u * 0.043 + 2 * Math.sin(v * 0.021)) + Math.sin(v * 0.057 + 1.7 * Math.sin(u * 0.033 + 2)) + 0.7 * Math.sin((u + v) * 0.11);
    if (ringEdge(KUBBAR_SCRUB, x, z) < 30 && u - v > -190 && u * 0.6 + v < 130) return n < -1.6 ? "bush" : "thicket";
    return n > 1.25 ? "thicket" : n < -1.7 ? "scrub" : "bush";
  }
  if (!inRing(flats, x, z)) return cls;
  const w = openWater(x, z);
  if (w > 0) return "marsh";
  if (bareGround(x, z, 2)) return "sand";
  if (inRing(beds, x, z)) return green || cls === "wet" || w > -10 ? "marsh" : cls === "scrub" ? "bush" : cls;
  return cls === "trees" || cls === "crop" ? "bush" : cls === "grass" ? "scrub" : cls;
}
