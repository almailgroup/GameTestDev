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
const KOUT_GROUND: P2[] = [[-88, -59], [-88, 3], [-82.6, 3.8], [91.2, 26.7], [103.6, 28.3], [113.6, -37.4], [126, -37.4], [133, -25], [146, -23.5], [156.2, -30], [156.2, -57.2], [151.8, -57.2], [151.8, -116], [5, -109], [-10, -108.2], [-34, -107.9], [-34, -104.4], [-64, -104.4], [-64, -59]];
/** the walk along its north quay: two floors level with the terrace (their wall clear of the bank under them), west to east and round the building's sea end */
export const NORTH_QUAY: P2[][] = [[[-10, -108], [-10, -103.6], [151.6, -103.6], [151.6, -115.8], [5, -108.8]], [[143.4, -103.6], [143.4, -57], [151.6, -57], [151.6, -103.6]]];
/** the terrace over the little harbour: how far over the sea */
export const KOUT_LANDING = 2.42;
const WING_GROUND: P2[] = [[-90.5, 0.3], [-88.4, 52.4], [91.9, 52.4], [91.9, 0.1], [-82.6, 0.1]];
/** the fish market: the hall, the quay round it, the apron at the end of the quay road (the south wing's frame) */
const FISH_GROUND: P2[] = [[92, 0.4], [92, 54.4], [120, 54.4], [120, 65.6], [62, 64.4], [61.4, 79.8], [157.8, 79.8], [157.8, 46.7], [168.8, 46.7], [170.7, 30], [172.2, 12], [174.2, -4], [177.2, -20], [177.2, -43.6], [156.2, -43.6], [156.2, 0.4]];
/** how far south the quay comes before the hall's doors */
export const FISH_FRONT = 54.2;
/** its quays, one level: before the hall on the pool's side; along the doors; the sea end; the strip by the water; the arm out to the north */
export const FISH_QUAY: P2[][] = [
  [[92, 0.42], [92, 8], [152, 8], [152, 0.42]], [[92, 52], [92, FISH_FRONT], [120, FISH_FRONT], [120, 52]], [[152, 0.42], [152, 52], [157.6, 52], [157.6, 0.42]],
  [[120, 52], [120, 79.6], [157.6, 79.6], [157.6, 52]], [[61.6, 71.4], [61.6, 79.6], [120, 79.6], [120, 71.4]],
  [[156.4, -43.4], [156.4, 0.42], [157.6, 0.42], [157.6, 46.5], [168.6, 46.5], [170.5, 30], [172, 12], [174, -4], [177, -20], [177, -43.4]],
];
/** the mall over the road (OpenStreetMap, way 167494074; its frame the world's), and the hotel at its corner (way 310339966) */
export const KOUT_MALL: P2[] = [[-187.5, 106.9], [-189.3, 100.9], [-195.1, 95.7], [-204.1, 96.3], [-398.5, 195.6], [-356.8, 244], [-368.4, 274.2], [-309.2, 306.4], [-269.6, 328.6], [-203.2, 364.6], [-195, 364.4], [-186, 229.3], [-173.5, 229.5], [-166.7, 224.6], [-166.7, 215.2], [-175.6, 201.7], [-179.3, 170.8], [-179.8, 167.2], [-180.5, 162.4]];
const MALL_GROUND: P2[] = [...KOUT_MALL.slice(0, 5), [-448.6, 218.2], [-433.7, 244.1], [-422.4, 238], [-412.8, 241.1], [-405.7, 248.4], [-383.5, 267], ...KOUT_MALL.slice(6)].map(([x, z]): P2 => (z > 229 && z < 365 && x > -196 && x < -185 ? [x - 0.4, z] : [x, z]));

/**
 * The two big car parks either side of the waterfront, as islands between the map's own lanes (which stay
 * the streets' and are the aisles): each a rectangle from the middle of one end to the middle of the other,
 * so wide, its corners cut; east and south of the waterfront's origin, metres.
 */
export const KOUT_PARKS: { a: P2; b: P2; w: number }[] = [
  { a: [-157.4, -216], b: [-140.9, -163], w: 14.8 }, { a: [-139.4, -157], b: [-115.1, -79], w: 14 }, { a: [-140.5, -226], b: [-123.3, -170], w: 15.2 }, { a: [-120.7, -161.5], b: [-97.9, -87.5], w: 15.2 },
  { a: [-62.9, 137.5], b: [-0.3, 262], w: 13.2 }, { a: [-43.8, 129.5], b: [16.9, 255], w: 16 }, { a: [-26.5, 121], b: [35.4, 247], w: 15.2 }, { a: [-7.9, 110], b: [57.4, 239.5], w: 19.6 },
];
/** a car park island's outline */
export const parkRing = ({ a, b, w }: { a: P2; b: P2; w: number }, r = 3.2): P2[] => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, h = w / 2, at = (s: number, q: number): P2 => [a[0] + dx * s + dz * q, a[1] + dz * s - dx * q];
  return [at(r, -h), at(L - r, -h), at(L, r - h), at(L, h - r), at(L - r, h), at(r, h), at(0, h - r), at(0, r - h)];
};
/** the two walks by the water beside them: the lane each runs along (north to south), how far off its middle the ground runs from and to */
export const KOUT_WALKS = {
  north: { a: [-130.6, -227.5] as P2, b: [-90.3, -96.5] as P2, from: 1.8, to: 18.2 },
  south: { a: [12.6, 120.3] as P2, b: [63, 219.4] as P2, from: 3.1, to: 20.6 },
};
/** a point `s` along one of them and `q` off it, to the water's side */
export const walkPoint = (l: { a: P2; b: P2 }, s: number, q: number): P2 => { const L = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]), dx = (l.b[0] - l.a[0]) / L, dz = (l.b[1] - l.a[1]) / L; return [l.a[0] + dx * s + dz * q, l.a[1] + dz * s - dx * q]; };
const walkRing = (l: { a: P2; b: P2; from: number; to: number }): P2[] => { const L = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]); return [walkPoint(l, 0, l.from), walkPoint(l, L, l.from), walkPoint(l, L, l.to), walkPoint(l, 0, l.to)]; };
/** the north one's ground runs on past the lane's end to the north quay's steps (the drive down to the quay on its other side) */
export const KOUT_WALK_N: P2[] = [...walkRing(KOUT_WALKS.north).slice(0, 2), [-87.4, -92.7], [-71.4, -90.3], [-67.6, -89.5], [-63.4, -88.9], ...walkRing(KOUT_WALKS.north).slice(2)];
const KOUT_WALK_S = walkRing(KOUT_WALKS.south);
/** the long lawn between the north car park's outer lane and the main road's pavement */
export const KOUT_LAWN: P2[] = [[-152.3, -146], [-149.8, -126], [-147.2, -100], [-146.8, -61], [-134.6, -61], [-131.7, -69], [-129.3, -77], [-131.2, -84.5], [-150.4, -145]];
/** and on south from it, between the drive before the mall and the main road, to the foot of the bridge */
export const KOUT_LAWN_S: P2[] = [[-147, -56], [-147, 3], [-144.4, 10], [-141.2, 17.5], [-138, 25], [-134.6, 31], [-128.6, 38.6], [-121.4, 48.6], [-117.6, 57], [-117.4, 75], [-113.6, 81.6], [-97, 81.6], [-86.6, 74], [-89, 63], [-94.6, 51], [-100.6, 39.4], [-106.4, 27.6], [-112.4, 15.4], [-118.4, 4], [-124.4, -4.6], [-129.4, -14.4], [-133.4, -24.4], [-137, -34], [-139.2, -42], [-138.4, -56]];
/** the garden on the landward side of the north wing (the north wing's frame) */
export const KOUT_GARDEN: P2[] = [[-85, -99], [-88, -92], [-88, -59.4], [-64, -59.4], [-64, -104.4], [-80, -104.4]];

/** the marina, east and south of the waterfront's origin: the walk along the shore (north to south, ending under Al Kout's quay), its three pontoons (from the walk out), the gate pavilion's middle and turn, and its floor's and the walks' heights over the sea */
export const MARINA = {
  walk: [[-97.2, -239.2], [-94.2, -229.7], [-82, -191.9], [-69.8, -153.9], [-51.9, -98.7]] as P2[],
  pontoons: [[[-68.4, -154.6], [54.9, -216.6]], [[-80.6, -192.6], [31.8, -249.1]], [[-92.8, -230.4], [9.5, -283.3]]] as [P2, P2][],
  gate: [-89.6, -180.8] as P2, gateYaw: 1.8797, floor: 2.5, deck: 1.0,
};
/** the gate's ground: its floor, and the step up from the bank */
const MARINA_GROUND: P2[] = [[-13.6, -7.1], [-13.6, 6.3], [13.6, 6.3], [13.6, -7.1]].map(([x, z]): P2 => { const n = Math.sin(MARINA.gateYaw), q = Math.cos(MARINA.gateYaw); return [MARINA.gate[0] + x! * q + z! * n, MARINA.gate[1] - x! * n + z! * q]; });
/** the box round an outline, as a site's `foot` */
const footOf = (p: readonly P2[]): [number, number, number, number] => { const u = p.map(q => q[0]), v = p.map(q => q[1]), a = Math.min(...u), b = Math.max(...u), d = Math.min(...v), e = Math.max(...v); return [b - a, e - d, (a + b) / 2, (d + e) / 2]; };

/** a round outline */
const round = (x: number, z: number, r: number): P2[] => Array.from({ length: 12 }, (_, i) => { const a = i / 12 * Math.PI * 2; return [x + Math.sin(a) * r, z + Math.cos(a) * r] as P2; });
/** the round pavilion the mall's bridge comes down in */
const BRIDGE_END: P2[] = round(-85, 92, 9.4);

const KOUT_SITES: SiteDef[] = [
  { id: "kout", name: "Al Kout waterfront (Fahaheel)", ...KOUT, rot: KOUT_ROT, height: 24, build: "koutFront", scale: 1, foot: [244.2, 144.3, 34.1, -43.85], poly: KOUT_GROUND, spot: [-91.5, -21], kind: "coast" },
  { id: "kout-wing", name: "Al Kout, the south wing", ...WING, rot: KOUT_ROT - 7.5, height: 22, build: "koutWing", scale: 1, foot: [182.4, 52.3, 0.7, 26.25], poly: WING_GROUND, listed: false, kind: "coast" },
  { id: "fahaheel-fish", name: "Fahaheel fish market", ...WING, rot: KOUT_ROT - 7.5, height: 14, build: "koutFish", scale: 1, foot: [115.8, 123.4, 119.3, 18.1], poly: FISH_GROUND, spot: [86, 65.6], kind: "coast" },
  { id: "kout-marina", name: "Al Kout Marina", ...KOUT, rot: 0, height: 12, build: "koutMarina", scale: 1, foot: footOf(MARINA_GROUND), poly: MARINA_GROUND, kind: "coast" },
  // (the car parks and the walks lie between the map's own lanes and beside them: `overlay` leaves those as they are)
  { id: "kout-garden", name: "Al Kout, the garden by the north wing", ...KOUT, rot: KOUT_ROT, height: 9, build: "koutGarden", scale: 1, foot: footOf(KOUT_GARDEN), poly: KOUT_GARDEN, listed: false, kind: "landmark" },
  { id: "kout-lawn", name: "Al Kout, the lawn by the road", ...KOUT, rot: 0, height: 9, build: "koutLawn", scale: 1, foot: footOf(KOUT_LAWN), poly: KOUT_LAWN, overlay: true, listed: false, kind: "landmark" },
  { id: "kout-lawn-s", name: "Al Kout, the gardens before the mall", ...KOUT, rot: 0, height: 9, build: "koutLawn", scale: 1, foot: footOf(KOUT_LAWN_S), poly: KOUT_LAWN_S, overlay: true, listed: false, kind: "landmark" },
  { id: "kout-walk-n", name: "Al Kout, the walk by the marina", ...KOUT, rot: 0, height: 9, build: "koutWalkN", scale: 1, foot: footOf(KOUT_WALK_N), poly: KOUT_WALK_N, overlay: true, listed: false, kind: "landmark" },
  { id: "kout-walk-s", name: "Al Kout, the walk by the fishing harbour", ...KOUT, rot: 0, height: 9, build: "koutWalkS", scale: 1, foot: footOf(KOUT_WALK_S), poly: KOUT_WALK_S, overlay: true, listed: false, kind: "landmark" },
  ...KOUT_PARKS.map((p, i): SiteDef => { const r = parkRing(p); return { id: `kout-park-${i + 1}`, name: "Al Kout's car park", ...KOUT, rot: 0, height: 9, build: "koutPark", scale: 1, foot: footOf(r), poly: r, overlay: true, listed: false, kind: "landmark" }; }),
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
export const SEIF_WEST: P2[] = [[-339.5, -203.9], [-339.5, 60], [-330, 60], [-326, 57], [-200, 57], [-170, 54.5], [-170, -186], [-241, -187], [-257, -196], [-268, -212], [-283, -199], [-338, -204]];
export const SEIF_COURT: P2[] = [[-446, -152], [-446, 60], [-339.5, 60], [-339.5, -203.9], [-345, -186], [-360, -168]];
/** the edge of the palace harbour, east to west (basins.ts has its water) */
export const SEIF_SHORE: P2[] = [[55, -281], [41, -277], [-109, -266], [-116, -262], [-117, -234], [-155, -187], [-241, -189], [-257, -198], [-266, -216], [-281, -201], [-338, -206], [-348, -206], [-348, -188], [-363, -169], [-446, -163]];
/** Seif Square's island, in the palace's frame */
export const SEIF_ISLAND: P2[] = [[-25.6, 104], [-24, 111.4], [-6.7, 127.2], [5.8, 132.1], [24.2, 133.9], [41, 132], [52, 127], [62.2, 116], [65.3, 103.3], [62.9, 94.5], [55.9, 88.9], [50, 86.1], [22.1, 87.4], [-4, 85.7], [-18, 90.4], [-23.5, 97.4]];

const SEIF_SITES: SiteDef[] = [
  { id: "seif", name: "Seif Palace", ...SEIF, height: 42, build: "seifOld", scale: 1, foot: [210, 107, 9, 17.5], poly: SEIF_GROUND, spot: [-2.4, 118.5], kind: "landmark" },
  { id: "seif-north", name: "Seif Palace, the new palace", ...SEIF, height: 21, build: "seifNorth", scale: 1, foot: [210, 226, 9, -149], poly: SEIF_NORTH, listed: false, kind: "coast" },
  { id: "seif-mid", name: "Seif Palace, the middle block", ...SEIF, height: 15, build: "seifMid", scale: 1, foot: [74, 312.5, -133, -101.8], poly: SEIF_MID, listed: false, kind: "coast" },
  { id: "seif-west", name: "Seif Palace, the western gardens", ...SEIF, height: 24, build: "seifWest", scale: 1, foot: [169.5, 272, -254.75, -76], poly: SEIF_WEST, listed: false, kind: "coast" },
  { id: "seif-court", name: "Seif Palace, the west court", ...SEIF, height: 13, build: "seifCourt", scale: 1, foot: [106.5, 263.9, -392.75, -71.95], poly: SEIF_COURT, listed: false, kind: "coast" },
  { id: "seif-square", name: "Seif Square", ...SEIF, height: 8, build: "seifSquare", scale: 1, foot: [90.9, 48.2, 19.85, 109.8], poly: SEIF_ISLAND, listed: false, kind: "landmark" },
];

// ---- Al Ahmadi ------------------------------------------------------------------------------------------------------

/** the oil town, set out from the middle of one of its green roundabouts: x east, z south */
const AHMADI = { lat: 29.09761, lon: 48.06744, rot: 0 };
/** a house on its real outline (OpenStreetMap's): its turn in degrees, where its middle is, its two sides */
type Home = [turn: number, x: number, z: number, w: number, d: number];
/**
 * The blocks of company houses between the town's five green roundabouts (the ground between the streets, 4 m
 * back from their edges): their houses; a bent house's other arm (`arms`); the company's hall round its court
 * and its car park (as the satellite picture has them: their turn and middle).
 */
export const AHMADI_BLOCKS: Record<string, { poly: P2[]; houses: Home[]; arms?: Home[]; hall?: [turn: number, x: number, z: number]; cars?: [turn: number, x: number, z: number] }> = {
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
  "ahmadi-court": {
    poly: [[-188.2, 78], [-194.7, 91.5], [-168.2, 173], [-125.7, 161.5], [-121.2, 163], [-117.7, 167.5], [-118.7, 174.5], [-124.2, 178.5], [-163.2, 189.5], [-120.7, 354], [-97.7, 362], [-17.7, 355.5], [-31.7, 278], [-43.7, 229], [-61.2, 181.5], [-69.2, 181.5], [-120.7, 197.5], [-126.7, 197.5], [-132.2, 192], [-131.2, 185], [-126.2, 181], [-65.7, 163.5], [-57.7, 162.5], [-65.2, 150.5], [-70.7, 148], [-77.2, 141], [-88.2, 111], [-94.7, 104], [-98.2, 97], [-99.7, 83.5], [-112.7, 85], [-118.7, 83], [-123.7, 78], [-132.7, 57]],
    houses: [[18, -100, 142.9, 12.5, 26], [13, -45.3, 327.7, 25.2, 20], [13, -41.4, 344.7, 25.2, 14.9], [20, -165.8, 96.7, 13.3, 32.1], [20, -147.8, 150.1, 12.8, 27.5]], hall: [14, -95, 222], cars: [14, -92, 292],
  },
  "ahmadi-mid": {
    poly: [[-54.7, 164.5], [-49.7, 168.5], [-44.7, 176.5], [-28.7, 219], [-15.2, 274], [-0.7, 354], [86.3, 346], [81.8, 321], [82.3, 310.5], [70.8, 258.5], [35.3, 126], [-57.7, 151], [-56.3, 159]],
    houses: [[16, -33.1, 157.3, 29.2, 19], [12, 2.9, 279.8, 13.3, 29.5], [13, 18.6, 334.2, 13.2, 31.8], [17, 21.2, 153.4, 13.8, 29.8], [17, 32.8, 190.6, 12, 28.7], [16, 41.6, 239.9, 13.1, 23.5], [61, 59.1, 291.1, 12.7, 28.9]], arms: [[16, -24.5, 171, 9.2, 12.2]],
  },
  "ahmadi-south": {
    poly: [[-242.3, 97.8], [-388.7, 152], [-394.2, 164], [-350.7, 290], [-342.7, 317], [-332.7, 367], [-328.2, 373.5], [-322.2, 375.5], [-316.7, 380], [-297.7, 383], [-234.2, 376.5], [-248.7, 307.5], [-295.2, 314.5], [-300.7, 309.5], [-308.2, 292], [-306.7, 287.5], [-299.7, 283.5], [-292.7, 287.5], [-287.7, 297], [-252.2, 290.5], [-265.7, 231], [-264.2, 225], [-257.2, 221], [-252.7, 222.5], [-242.3, 215]],
    houses: [[22, -258.8, 185.9, 23.4, 11.5], [19, -302.6, 222.2, 11.8, 45.5], [17, -285.2, 282.8, 16.3, 28.8], [14, -270.4, 335.2, 15, 30.3], [22, -366.7, 176.3, 12.7, 24.4], [19, -350.7, 224.7, 13.8, 28.1], [18, -336.8, 275.2, 14.8, 42.4], [16, -321.9, 314.2, 12.2, 23.9], [14, -310.2, 355.6, 11.7, 23.4]],
  },
  "ahmadi-lane": {
    poly: [[-222.7, 90.5], [-241.7, 97.6], [-241.7, 215], [-248.7, 228], [-217.2, 375], [-157.2, 369], [-146.2, 365.5], [-138.2, 358.5], [-153.2, 294], [-182.7, 182.5], [-210.7, 96]],
    houses: [[39, -218.1, 266.9, 12.8, 25.3], [39, -208.2, 309.8, 13.3, 26], [39, -197.9, 352.7, 12.7, 24], [18, -220, 130.6, 11.3, 23], [37, -200.4, 198.7, 11.6, 23.6], [37, -187.1, 255.3, 12.7, 28.6], [38, -177.6, 297.8, 12.1, 23.2], [39, -164.5, 341.7, 11.7, 24.4]],
  },
  "ahmadi-hill": {
    poly: [[-328.3, -155], [-279.7, -90.5], [-256.2, -51.5], [-224.7, 12], [-209.2, 55], [-199.7, 56.5], [-192.7, 63], [-24.2, -0.5], [-23.2, -9], [-19.7, -14], [-24.2, -35.5], [-59.7, -90.5], [-95.7, -79.5], [-83.2, -40.5], [-86.2, -31.5], [-92.7, -24.5], [-99.7, -23.5], [-104.2, -27], [-105.2, -34], [-100.7, -42.5], [-112.2, -73.5], [-112.7, -85], [-108.7, -90.5], [-100.2, -96.5], [-70.2, -105], [-82.2, -120], [-107.7, -141.5], [-119.7, -138.5], [-165.2, -117.5], [-193.2, -107], [-199.2, -107], [-203.7, -110.5], [-204.7, -117.5], [-241.3, -155]],
    houses: [[35, -271.2, -124, 17, 35.8], [31, -253.2, -84.1, 33.2, 15.8], [23, -206.4, -15.7, 20.3, 18.9], [66, -184.9, 33.1, 25, 15.2], [33, -128.1, -118.4, 11.6, 24], [15, -77.6, -72, 9.5, 22.8], [66, -38.5, -21.2, 24.6, 19.3]], arms: [[31, -252.5, -100.6, 14.2, 14.4]],
  },
};
/**
 * The verges of the streets that run into those roundabouts, on the sides the blocks don't take: the strip
 * between the pavement and the villas' walls, along its middle (1: room for a hedge; 0: trees only, a gate
 * or a wall close by).
 */
const AHMADI_VERGES: [hedge: 0 | 1, ...line: P2[]][][] = [
  [[1, [-391.4, 136.5], [-376.2, 130.7]], [0, [-376.2, 130.7], [-373.4, 129.6]], [0, [-349.7, 120.7], [-345.9, 119.2]], [1, [-345.9, 119.2], [-321.2, 109.9]], [1, [-291.6, 98.9], [-274.7, 92.7]], [0, [-274.7, 92.7], [-271.9, 91.7]], [0, [-257.5, 86.4], [-253.7, 84.9]], [1, [-253.7, 84.9], [-228.4, 75.6]]],
  [[1, [-361.5, 312.7], [-372.5, 276.4], [-388.7, 229.3]]],
  [[0, [-136.7, 395.3], [-149.8, 389], [-148.3, 389.5], [-150.4, 389]], [1, [-150.4, 389], [-160.5, 386.3]], [1, [-159.6, 386.4], [-166.7, 387.1]], [0, [-166.7, 387.1], [-169.8, 387.3]], [0, [-186, 388.9], [-190, 389.3]], [1, [-190, 389.3], [-255.2, 395.5]], [0, [-255.2, 395.5], [-258.2, 395.8]], [0, [-272.3, 397.1], [-276.4, 397.5]], [1, [-276.4, 397.5], [-293.5, 399.2]], [0, [-293.5, 399.2], [-298.6, 399.6]], [0, [-297.3, 399.3], [-307.8, 405], [-316.8, 411.7]]],
  [[1, [-518, 438], [-458.2, 426.2]], [0, [-458.2, 426.2], [-455.2, 425.7]], [0, [-441.2, 423.2], [-437.3, 422.4]], [1, [-437.3, 422.4], [-366.6, 409.7], [-356.8, 410.7]], [1, [-358.1, 410.2], [-347.6, 414.4]]],
  [[1, [-351.7, 381.4], [-360.3, 388.8]], [1, [-359.3, 388.3], [-369.8, 393.4], [-463.1, 410.2]]],
  [[0, [-50.2, 375.2], [-37.1, 374.1]], [0, [-18, 372.5], [-14, 372.1]], [1, [-14, 372.1], [14.1, 369.6]], [0, [14.1, 369.6], [17.1, 369.3]], [1, [31, 368], [48, 366.5]], [0, [48, 366.5], [51.1, 366.2]], [0, [85.1, 363.1], [89.1, 362.7]], [1, [89.1, 362.7], [96.1, 362.1]], [1, [104.4, 361.1], [221.6, 351], [242.8, 348.5]], [0, [242.8, 348.5], [245.8, 348.2]], [1, [267.6, 345.8], [318.9, 341]]],
  [[0, [-250.6, -3], [-252.4, -6.7]], [1, [-252.4, -6.7], [-265.8, -33.9]], [0, [-265.8, -33.9], [-267.1, -36.6]], [0, [-275.1, -51], [-292.7, -79.6], [-295.9, -83.8]], [1, [-295.9, -83.8], [-322.5, -119.3]], [1, [-331.1, -130.8], [-356, -165], [-360.1, -171.6]]],
  [[1, [-53.3, -109], [-65, -124.6]], [1, [-76.7, -136.1], [-130.3, -179.9]], [0, [-130.3, -179.9], [-132.7, -181.8]], [0, [-145.8, -190.3], [-148.4, -191.7]], [1, [-148.4, -191.7], [-223.9, -231.9]]],
  [[1, [-321.8, 110.9], [-339.2, 65.1]], [0, [-346.1, 50.4], [-356.1, 29.2]], [1, [-356.1, 29.2], [-358.2, 24.6], [-357.6, 25.7], [-365.2, 14.7]], [0, [-365.2, 14.7], [-370.5, 7.2]], [0, [-378.6, -4], [-381.6, -8.1]], [1, [-381.6, -8.1], [-395.8, -27.3]], [0, [-395.8, -27.3], [-399.9, -32.2]], [0, [-408.8, -42.6], [-416.9, -52]], [1, [-416.9, -52], [-430.7, -68.2]]],
  [[1, [-408.7, 130.7], [-428.3, 82.5], [-435.1, 68.7]], [0, [-444, 52.4], [-445.4, 49.7]], [1, [-445.4, 49.7], [-455.1, 32.2], [-462.6, 22.3]], [1, [-463.8, 20.7], [-472.5, 9.4]], [0, [-472.5, 9.4], [-483, -4.3]], [1, [-484.2, -5.9], [-496.6, -22.1]], [1, [-498.4, -24.5], [-503.4, -30.9]], [0, [-505.2, -33.4], [-512.7, -43]], [1, [-512.7, -43], [-523.8, -57.5]], [1, [-525, -59.2], [-546, -87]]],
  [[1, [-423.4, 137.5], [-428.6, 124.1]], [1, [-429, 123.3], [-432.8, 113.9]], [1, [-434, 111.1], [-437.8, 101.7]], [1, [-438.6, 99.8], [-442, 91.4]], [1, [-449, 77], [-469.8, 39.3]], [1, [-471, 37.7], [-476, 31.3]], [0, [-476, 31.3], [-490.2, 12.7]], [0, [-491.4, 11.1], [-497.6, 3.1]], [0, [-503.8, -5], [-529.8, -38.9]], [0, [-534.7, -45.3], [-536.6, -47.7]], [1, [-536.6, -47.7], [-558.6, -76.7]]],
  [[1, [227.5, 335.1], [220.6, 302.2]], [1, [217.3, 288], [202.2, 227.3]], [0, [202.2, 227.3], [201.4, 224.4]], [0, [198.3, 211.6], [197.3, 207.7]], [1, [197.3, 207.7], [190.2, 179.3]]],
  [[1, [181.2, -71.6], [197, -59]], [1, [198.5, -57.7], [212, -47]], [1, [213.5, -45.7], [226.9, -35]], [1, [228.5, -33.7], [237.2, -26.8], [245.1, -17.8], [250.4, -7.3]]],
];
/** a line widened to a band `w` either side */
function bandOf(l: readonly P2[], w: number): P2[] {
  const at = (i: number, s: number): P2 => { const a = l[Math.max(0, i - 1)]!, b = l[Math.min(l.length - 1, i + 1)]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [Math.round((l[i]![0] - s * w * (b[1] - a[1]) / L) * 10) / 10, Math.round((l[i]![1] + s * w * (b[0] - a[0]) / L) * 10) / 10]; };
  return [...l.map((_, i) => at(i, 1)), ...l.map((_, i) => at(l.length - 1 - i, -1))];
}
/** (one line right along a verge, its short jogs left out) */
const vergeLine = (v: [0 | 1, ...P2[]][]): P2[] => v.flatMap(r => r.slice(1) as P2[]).filter((p, i, a) => !i || i === a.length - 1 || Math.hypot(p[0] - a[i - 1]![0], p[1] - a[i - 1]![1]) > 5);
export const AHMADI_VERGE: Record<string, [hedge: 0 | 1, ...line: P2[]][]> = Object.fromEntries(AHMADI_VERGES.map((v, i) => [`ahmadi-street-${i + 1}`, v]));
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
  { id: "ahmadi-court", name: "Al Ahmadi, the block of the company's hall", ...AHMADI, height: 9, build: "ahmadiBlock", scale: 1, foot: footOf(AHMADI_BLOCKS["ahmadi-court"]!.poly), poly: AHMADI_BLOCKS["ahmadi-court"]!.poly, listed: false, kind: "heritage" },
  { id: "ahmadi-mid", name: "Al Ahmadi, the block south of the roundabout", ...AHMADI, height: 9, build: "ahmadiBlock", scale: 1, foot: footOf(AHMADI_BLOCKS["ahmadi-mid"]!.poly), poly: AHMADI_BLOCKS["ahmadi-mid"]!.poly, listed: false, kind: "heritage" },
  { id: "ahmadi-south", name: "Al Ahmadi, the block between the four roundabouts", ...AHMADI, height: 9, build: "ahmadiBlock", scale: 1, foot: footOf(AHMADI_BLOCKS["ahmadi-south"]!.poly), poly: AHMADI_BLOCKS["ahmadi-south"]!.poly, listed: false, kind: "heritage" },
  { id: "ahmadi-lane", name: "Al Ahmadi, the block by the lane between the roundabouts", ...AHMADI, height: 9, build: "ahmadiBlock", scale: 1, foot: footOf(AHMADI_BLOCKS["ahmadi-lane"]!.poly), poly: AHMADI_BLOCKS["ahmadi-lane"]!.poly, listed: false, kind: "heritage" },
  { id: "ahmadi-hill", name: "Al Ahmadi, the block north-west of the roundabout", ...AHMADI, height: 9, build: "ahmadiBlock", scale: 1, foot: footOf(AHMADI_BLOCKS["ahmadi-hill"]!.poly), poly: AHMADI_BLOCKS["ahmadi-hill"]!.poly, listed: false, kind: "heritage" },
  // (the trees and hedges down the other sides of the streets that meet at the roundabouts)
  ...Object.entries(AHMADI_VERGE).map(([id, v]): SiteDef => { const r = bandOf(vergeLine(v), 1.5); return { id, name: "A street of trees in Al Ahmadi", ...AHMADI, height: 9, build: "ahmadiVerge", scale: 1, foot: footOf(r), poly: r, overlay: true, listed: false, kind: "heritage" }; }),
  // (its roundabouts, each at its own place)
  ...([[0, 0], [-209.3, 77], [-408.3, 151], [-332.3, 396], [-124.3, 376]] as P2[]).map(([x, z], i): SiteDef => ({ id: `ahmadi-circle-${i + 1}`, name: "A green roundabout in Al Ahmadi", lat: AHMADI.lat - z / 110600, lon: AHMADI.lon + x / 97078.75140714366, rot: 0, height: 9, build: "ahmadiCircle", scale: 1, foot: [17, 17], poly: round(0, 0, 8.7), listed: false, kind: "heritage" })),
];

export const SOUTH_SITES: SiteDef[] = [...KOUT_SITES, ...SEIF_SITES, ...AHMADI_SITES];
