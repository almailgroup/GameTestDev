/**
 * The southern landmarks' places and ground (spread into the table in sites.ts; built by siteSouth.ts,
 * siteSeif.ts and siteAhmadi.ts). Positions, turns and outlines are the real ones: OpenStreetMap's where
 * it has them, else read off the satellite picture in the site's own frame. Outlines run anticlockwise as
 * seen from above, own x and z, metres.
 */
import type { P2, SiteDef } from "./sites";

// ---- Al Kout, Fahaheel ---------------------------------------------------------------------------------

/** the waterfront's origin (everything of Al Kout's is set out from it) */
const KOUT = { lat: 29.0803, lon: 48.1418 };
/** the north wing's turn, and how far the south wing turns off it */
export const KOUT_ROT = 30.3;
export const SOUTH_WING_YAW = -7.5 * Math.PI / 180;
/** the south wing's own origin: 14.7 m along the north wing's z */
const WING = { lat: KOUT.lat - 14.7 * Math.cos(KOUT_ROT * Math.PI / 180) / 110600, lon: KOUT.lon + 14.7 * Math.sin(KOUT_ROT * Math.PI / 180) / 97078.75140714366 };

/** the big pool (the north wing's frame) */
export const KOUT_POOL: P2[] = [[-10.5, -38.6], [-20, -2.8], [81.6, 13.3], [88.7, -27.7]];
/** its dancing jets: [x, z, height, place in the dance], a ring of them and the S that runs off it towards the weir, one tall one in the ring's middle */
export const KOUT_JETS: [number, number, number, number][] = [
  ...Array.from({ length: 28 }, (_, i): [number, number, number, number] => { const a = i / 28 * Math.PI * 2; return [50 + Math.sin(a) * 9, -12.5 + Math.cos(a) * 9, 10.9, i / 28]; }),
  [50, -12.5, 19.5, 0.25],
  ...Array.from({ length: 24 }, (_, i): [number, number, number, number] => { const t = i / 23, x = 40 - t * 45; return [x, -12.5 - 5.5 * Math.sin(t * Math.PI * 2), 8.6 + 2.3 * t, t]; }),
];
/** the court, its two wings and the quays (not the south wing's sea end: that's the fish market's) */
const KOUT_GROUND: P2[] = [[-88, -59], [-88, 3], [-82.6, 3.8], [91.2, 26.7], [103.6, 28.3], [113.6, -37.4], [126, -37.4], [133, -25], [146, -24], [152, -35], [150, -57], [150, -114.2], [5, -107.3], [-30, -104.4], [-64, -104.4]];
const WING_GROUND: P2[] = [[-82.6, 0.1], [-82.6, 52.4], [91.9, 52.4], [91.9, 0.1]];
/** the fish market: the hall, the quay round it, the apron at the end of the quay road (the south wing's frame) */
const FISH_GROUND: P2[] = [[92, 0.4], [92, 54.6], [120, 54.6], [120, 77], [158, 77], [158, 0.4]];
/** the mall over the road (OpenStreetMap, way 167494074; its frame the world's), and the hotel at its corner (way 310339966) */
export const KOUT_MALL: P2[] = [[-187.5, 106.9], [-189.3, 100.9], [-195.1, 95.7], [-204.1, 96.3], [-398.5, 195.6], [-356.8, 244], [-368.4, 274.2], [-309.2, 306.4], [-269.6, 328.6], [-203.2, 364.6], [-195, 364.4], [-186, 229.3], [-173.5, 229.5], [-166.7, 224.6], [-166.7, 215.2], [-175.6, 201.7], [-179.3, 170.8], [-179.8, 167.2], [-180.5, 162.4]];
const MALL_GROUND: P2[] = [...KOUT_MALL.slice(0, 5), [-448.6, 218.2], [-433.7, 244.1], [-422.4, 238], [-412.8, 241.1], [-405.7, 248.4], [-383.5, 267], ...KOUT_MALL.slice(6)].map(([x, z]): P2 => (z > 229 && z < 365 && x > -196 && x < -185 ? [x - 0.4, z] : [x, z]));

/** a round outline */
const round = (x: number, z: number, r: number): P2[] => Array.from({ length: 12 }, (_, i) => { const a = i / 12 * Math.PI * 2; return [x + Math.sin(a) * r, z + Math.cos(a) * r] as P2; });
/** the round pavilion the mall's bridge comes down in */
const BRIDGE_END: P2[] = round(-85, 92, 9.4);

const KOUT_SITES: SiteDef[] = [
  { id: "kout", name: "Al Kout waterfront (Fahaheel)", ...KOUT, rot: KOUT_ROT, height: 24, build: "koutFront", scale: 1, foot: [240, 143, 32, -43], poly: KOUT_GROUND, spot: [-91.5, -21], kind: "coast" },
  { id: "kout-wing", name: "Al Kout, the south wing", ...WING, rot: KOUT_ROT - 7.5, height: 22, build: "koutWing", scale: 1, foot: [174.5, 52.3, 4.7, 26.2], poly: WING_GROUND, listed: false, kind: "coast" },
  { id: "fahaheel-fish", name: "Fahaheel fish market", ...WING, rot: KOUT_ROT - 7.5, height: 14, build: "koutFish", scale: 1, foot: [66, 77, 125, 38.6], poly: FISH_GROUND, spot: [86, 68], kind: "coast" },
  { id: "kout-marina", name: "Al Kout Marina", ...KOUT, rot: 0, height: 12, build: "koutMarina", scale: 1, foot: [20, 20, -87, -170], kind: "coast" },
  { id: "kout-mall", name: "Al Kout Mall", ...KOUT, rot: 0, height: 60, build: "koutMall", scale: 1, foot: [282, 269, -307.6, 230.2], poly: MALL_GROUND, spot: [-162, 184], kind: "landmark" },
  { id: "kout-bridge", name: "Al Kout Mall's bridge", ...KOUT, rot: 0, height: 12, build: "koutBridge", scale: 1, foot: [18.8, 18.8, -85, 92], poly: BRIDGE_END, reach: 110, listed: false, kind: "landmark" },
];

// ---- Seif Palace ------------------------------------------------------------------------------------------------

/** the clock tower's foot: everything of the palace's is set out from it, x along the Gulf Road */
const SEIF = { lat: 29.38037, lon: 47.9726, rot: 38.6 };
/** the old palace and the lawns before it, down to the road's pavement */
export const SEIF_GROUND: P2[] = [[-96, -36], [-96, 53.5], [-80, 55], [-68, 59], [-40, 63], [-20, 66.5], [0, 70], [20, 71], [40, 70.5], [60, 68.5], [80, 65], [97, 61.5], [112, 56.5], [114, -36]];
/** the new palace on the reclaimed ground behind it: north, middle, west */
export const SEIF_NORTH: P2[] = [[-96, -258], [-96, -36], [114, -36], [113, -104], [97, -122], [70, -138], [64, -152], [60, -205], [57, -262]];
export const SEIF_MID: P2[] = [[-170, -186], [-170, 54.5], [-140, 53.5], [-96, 53.5], [-96, -258], [-116, -254], [-120, -234], [-155, -190]];
export const SEIF_WEST: P2[] = [[-446, -152], [-446, 60], [-330, 60], [-326, 57], [-200, 57], [-170, 54.5], [-170, -186], [-241, -187], [-257, -196], [-268, -212], [-283, -199], [-338, -204], [-345, -186], [-360, -168]];
/** the edge of the palace harbour, east to west (basins.ts has its water) */
export const SEIF_SHORE: P2[] = [[55, -281], [41, -277], [-109, -266], [-116, -262], [-117, -234], [-155, -187], [-241, -189], [-257, -198], [-266, -216], [-281, -201], [-338, -206], [-348, -206], [-348, -188], [-363, -169], [-446, -163]];
/** Seif Square's island, in the palace's frame */
export const SEIF_ISLAND: P2[] = [[-25.6, 104], [-24, 111.4], [-6.7, 127.2], [5.8, 132.1], [24.2, 133.9], [41, 132], [52, 127], [62.2, 116], [65.3, 103.3], [62.9, 94.5], [55.9, 88.9], [50, 86.1], [22.1, 87.4], [-4, 85.7], [-18, 90.4], [-23.5, 97.4]];

const SEIF_SITES: SiteDef[] = [
  { id: "seif", name: "Seif Palace", ...SEIF, height: 42, build: "seifOld", scale: 1, foot: [210, 107, 9, 17.5], poly: SEIF_GROUND, spot: [-2.4, 118.5], kind: "landmark" },
  { id: "seif-north", name: "Seif Palace, the new palace", ...SEIF, height: 21, build: "seifNorth", scale: 1, foot: [210, 226, 9, -149], poly: SEIF_NORTH, listed: false, kind: "coast" },
  { id: "seif-mid", name: "Seif Palace, the middle block", ...SEIF, height: 15, build: "seifMid", scale: 1, foot: [74, 312.5, -133, -101.8], poly: SEIF_MID, listed: false, kind: "coast" },
  { id: "seif-west", name: "Seif Palace, the western gardens", ...SEIF, height: 24, build: "seifWest", scale: 1, foot: [276, 272, -308, -76], poly: SEIF_WEST, listed: false, kind: "coast" },
  { id: "seif-square", name: "Seif Square", ...SEIF, height: 8, build: "seifSquare", scale: 1, foot: [90.9, 48.2, 19.85, 109.8], poly: SEIF_ISLAND, listed: false, kind: "landmark" },
];

// ---- Al Ahmadi ------------------------------------------------------------------------------------------------------

/** the oil town, set out from the middle of one of its green roundabouts: x east, z south */
const AHMADI = { lat: 29.09761, lon: 48.06744, rot: 0 };
/** a house on its real outline (OpenStreetMap's): its turn in degrees, where its middle is, its two sides */
type Home = [turn: number, x: number, z: number, w: number, d: number];
/** three blocks of company houses round that roundabout (the ground between the streets, 4 m back from their edges) */
export const AHMADI_BLOCKS: Record<string, { poly: P2[]; houses: Home[] }> = {
  ahmadi: {
    poly: [[23.3, -2.5], [22.3, 7.5], [18.3, 16], [19.3, 28.5], [48.8, 113], [84.3, 246], [97.3, 306], [102.8, 317.5], [107.8, 343.5], [210.3, 335], [200.8, 289], [167.3, 157], [151.3, 102.5], [106.8, -31]],
    houses: [[11, 123.7, 310.3, 10.2, 23.2], [22, 54.7, 14, 23.2, 10], [19, 68.5, 83.8, 12.2, 22.8], [18, 84.1, 162.5, 12.5, 24.8], [17, 99.1, 197.7, 12.5, 24.5], [15, 109.1, 234.5, 10.8, 23], [13, 119.2, 271.6, 11, 23.5], [19, 89.7, -0.3, 9.2, 23.2], [19, 112.9, 50, 9.5, 22.5], [20, 121.8, 87.1, 8.8, 22.8], [82, 141.3, 162, 22.8, 12], [16, 156.7, 206, 11.8, 25], [16, 170.4, 252, 12.4, 27.4], [16, 178.9, 285.1, 13.5, 23.5], [17, 183.9, 318.2, 23, 10.8]],
  },
  "ahmadi-north": {
    poly: [[164.3, -69], [146.3, -111], [130.3, -158], [128.8, -157.5], [129.8, -150.5], [124.3, -145], [63.8, -131], [42.8, -132.5], [23.3, -130], [14.3, -126], [-11.7, -108], [-44.2, -95.5], [-4.2, -33.5], [15.8, -17]],
    houses: [[20, 129, -86.8, 11.8, 28], [17, -6.6, -81.2, 8.8, 22.8], [15, 12.5, -48, 11, 23.2], [20, 97.5, -124, 9, 23.2]],
  },
  "ahmadi-west": {
    poly: [[-19.2, 14.5], [-86.7, 40], [-81.7, 92.5], [-74.7, 100], [-60.7, 134], [30.3, 109.5], [5.3, 39], [-3.7, 26.5]],
    houses: [[87, -64.1, 63.2, 10.2, 24.5], [21, -50.8, 114.9, 13.8, 29.2], [29, -15, 46.3, 9.5, 25], [19, -1.6, 107, 19.5, 16.5]],
  },
};
/** the exhibition's ground (its frame x east, z south; the building's outline OpenStreetMap's way 1585407246, grown to the drive round it), its court and the first of its walk */
export const EXHIBITION_GROUND: P2[] = [[-21.5, -44.4], [-37.5, -50.3], [-54.5, -50.3], [-70.5, -44.4], [-83.5, -33.5], [-92, -18.8], [-95, -2], [-92, 14.8], [-83.5, 29.5], [-70.5, 40.4], [-54.5, 46.3], [-37.5, 46.3], [-21.5, 40.4], [-9.6, 30.8], [4, 24], [17, 18], [23.5, 3], [28.4, -2.2], [35.2, -4.8], [54, -3.3], [67.5, -2.2], [67.5, -20.4], [57, -19.2], [49, -17.8], [43, -16.7], [36, -16.7], [33, -17.2], [29.6, -21.6], [19.7, -39.2], [4, -44], [-10, -44.6]];
/** the walk beyond the car park's middle drive, to the roundabout at the gate */
export const EXHIBITION_WALK: P2[] = [[78.7, -22.6], [78.7, -9.5], [100, -11.1], [119, -12.5], [126, -14.8], [128, -18.6], [128, -25.6], [124, -28.6], [100, -25.6]];

const EXHIBITION = { lat: 29.09542, lon: 48.07594, rot: 0 };
const AHMADI_SITES: SiteDef[] = [
  { id: "exhibition", name: "Ahmad Al-Jaber Oil & Gas Exhibition", ...EXHIBITION, height: 23, build: "exhibition", scale: 1, foot: [163, 92, -13.5, 0], poly: EXHIBITION_GROUND, spot: [64, -13.2], kind: "heritage" },
  { id: "exhibition-walk", name: "The exhibition's walk and car park", ...EXHIBITION, height: 8, build: "exhibitionWalk", scale: 1, foot: [49.3, 19.1, 103.35, -19.05], poly: EXHIBITION_WALK, reach: 110, listed: false, kind: "landmark" },
  { id: "ahmadi", name: "Al Ahmadi, the oil town's old houses", ...AHMADI, height: 9, build: "ahmadiBlock", scale: 1, foot: [192, 374.5, 114.3, 156.3], poly: AHMADI_BLOCKS.ahmadi!.poly, spot: [42.2, -11.6], kind: "heritage" },
  { id: "ahmadi-north", name: "Al Ahmadi, the block north of the roundabout", ...AHMADI, height: 9, build: "ahmadiBlock", scale: 1, foot: [208.5, 141, 60, -87.5], poly: AHMADI_BLOCKS["ahmadi-north"]!.poly, listed: false, kind: "heritage" },
  { id: "ahmadi-west", name: "Al Ahmadi, the block west of the roundabout", ...AHMADI, height: 9, build: "ahmadiBlock", scale: 1, foot: [117, 119.5, -28.2, 74.3], poly: AHMADI_BLOCKS["ahmadi-west"]!.poly, listed: false, kind: "heritage" },
  // (its roundabouts, each at its own place)
  ...([[0, 0], [-209.3, 77], [-408.3, 151], [-332.3, 396], [-124.3, 376]] as P2[]).map(([x, z], i): SiteDef => ({ id: `ahmadi-circle-${i + 1}`, name: "A green roundabout in Al Ahmadi", lat: AHMADI.lat - z / 110600, lon: AHMADI.lon + x / 97078.75140714366, rot: 0, height: 9, build: "ahmadiCircle", scale: 1, foot: [17, 17], poly: round(0, 0, 8.7), listed: false, kind: "heritage" })),
];

export const SOUTH_SITES: SiteDef[] = [...KOUT_SITES, ...SEIF_SITES, ...AHMADI_SITES];
