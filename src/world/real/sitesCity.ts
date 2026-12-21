/**
 * Real-size Kuwait's malls (and the city's sites added with them), as sites.ts's table has them:
 * where each stands, its real outline and height. Pure data (no three.js), read by sites.ts.
 *
 * The malls are drawn over their outlines, not a rectangle: OpenStreetMap's where it has one (The
 * Avenues, way 164140967; the Marina Crescent, way 165441456; © OpenStreetMap contributors, ODbL,
 * simplified to a metre), else traced from the satellite (Marina Mall, which the map has only as
 * the car parks round it). Each is given here in world metres (geo.ts) and turned into the site's
 * own frame, which for these is the world's, unturned (rot 0), its origin the outline's middle.
 */
import { toLatLon } from "./geo";
import type { P2, SiteDef } from "./sites";

/** The Avenues, Al Rai (OpenStreetMap's outline), world x, z */
export const AVENUES_RING: P2[] = [[-4505, 7709], [-4509, 7726], [-4513, 7726], [-4518, 7745], [-4514, 7746], [-4519, 7763], [-4491, 7772], [-4478, 7778], [-4435, 7784], [-4436, 7796], [-4513, 7801], [-4505, 7868], [-4467, 7868], [-4467, 7889], [-4347, 7884], [-4347, 7856], [-4165, 7850], [-4167, 7833], [-4137, 7832], [-4140, 7847], [-4083, 7859], [-4081, 7846], [-4005, 7862], [-3997, 7841], [-3926, 7828], [-3905, 7854], [-3803, 7840], [-3793, 7833], [-3796, 7822], [-3775, 7818], [-3768, 7830], [-3663, 7815], [-3666, 7796], [-3648, 7792], [-3641, 7817], [-3600, 7808], [-3596, 7819], [-3478, 7791], [-3474, 7806], [-3461, 7804], [-3465, 7788], [-3402, 7775], [-3397, 7798], [-3349, 7788], [-3358, 7741], [-3324, 7733], [-3313, 7786], [-3265, 7775], [-3221, 7738], [-3117, 7596], [-3098, 7547], [-3130, 7415], [-3251, 7437], [-3244, 7462], [-3331, 7480], [-3330, 7492], [-3375, 7500], [-3380, 7483], [-3391, 7485], [-3557, 7522], [-3551, 7542], [-3626, 7558], [-3635, 7515], [-3767, 7543], [-3753, 7602], [-3814, 7614], [-3827, 7549], [-3988, 7583], [-3957, 7717], [-3972, 7721], [-3999, 7602], [-4137, 7615], [-4448, 7684], [-4444, 7708], [-4434, 7721], [-4455, 7715], [-4492, 7709], [-4492, 7712]];

/** Marina Mall, Salmiya (traced from the satellite: its walls, short of the drives round it), world x, z */
export const MARINA_MALL_RING: P2[] = [[8668, 3548], [8780, 3548], [8792, 3640], [8792, 3700], [8800, 3845], [8754, 3888], [8705, 3893], [8698, 3800], [8672, 3700], [8658, 3600], [8648, 3572]];

/** the Marina Crescent (OpenStreetMap's outline), world x, z */
export const CRESCENT_RING: P2[] = [[8639, 3408], [8627, 3434], [8646, 3441], [8647, 3438], [8658, 3439], [8674, 3438], [8676, 3446], [8686, 3444], [8708, 3438], [8706, 3429], [8719, 3423], [8726, 3417], [8737, 3406], [8729, 3400], [8735, 3393], [8740, 3381], [8749, 3385], [8753, 3371], [8754, 3363], [8753, 3350], [8748, 3349], [8747, 3341], [8743, 3328], [8747, 3326], [8734, 3306], [8725, 3297], [8721, 3301], [8712, 3296], [8702, 3313], [8718, 3328], [8724, 3341], [8726, 3347], [8727, 3361], [8724, 3375], [8729, 3378], [8725, 3385], [8720, 3391], [8716, 3388], [8713, 3393], [8703, 3400], [8690, 3407], [8675, 3410], [8662, 3412], [8656, 3412]];

/** the glazed bridge over the Gulf Road, from the Crescent to the mall (OpenStreetMap's way 553683294), world x, z */
export const MARINA_BRIDGE: [P2, P2] = [[8708, 3444], [8708, 3546]];
/** the yacht basin the Crescent wraps round, world x, z */
export const MARINA_BASIN: P2 = [8580, 3370];
/** the basin's finger pontoons (shore.bin's piers there, from OpenStreetMap), root to tip, world x, z: the yachts lie off them */
export const MARINA_FINGERS: [P2, P2][] = [[[8637, 3323], [8626, 3376]], [[8594, 3315], [8578, 3389]], [[8550, 3306], [8534, 3388]], [[8500, 3294], [8478, 3396]], [[8437, 3282], [8428, 3338]]];

/** 360 Mall, South Surra (OpenStreetMap's outline of it, there tagged as its car park), and its extension to the east */
export const MALL360_RING: P2[] = [[1578, 11708], [1603, 11719], [1632, 11723], [1660, 11718], [1685, 11705], [1706, 11686], [1720, 11661], [1727, 11634], [1725, 11606], [1715, 11579], [1721, 11554], [1723, 11555], [1726, 11534], [1691, 11529], [1691, 11533], [1618, 11522], [1617, 11532], [1601, 11530], [1603, 11520], [1598, 11520], [1596, 11531], [1594, 11530], [1576, 11626], [1555, 11622], [1549, 11669], [1585, 11679]];
export const MALL360X_RING: P2[] = [[1915, 11622], [1930, 11598], [1959, 11568], [1993, 11552], [2034, 11549], [2254, 11551], [2248, 11681], [2244, 11683], [2247, 11709], [2246, 11719], [2242, 11730], [2239, 11734], [2228, 11743], [2228, 11746], [2217, 11750], [2206, 11749], [2201, 11747], [2195, 11742], [2198, 11739], [2194, 11734], [2191, 11712], [2194, 11696], [2199, 11688], [2205, 11683], [2209, 11677], [2208, 11664], [2194, 11659], [2168, 11653], [2145, 11651], [2131, 11653], [2115, 11658], [2104, 11664], [2084, 11679], [2079, 11687], [2075, 11703], [2071, 11716], [2059, 11731], [2030, 11750], [1993, 11751], [1970, 11747], [1935, 11721], [1917, 11693], [1911, 11667], [1911, 11643]];
/** Al Assima Tower, Qibla: its slender curved plan (OpenStreetMap's outline, way 1281193542, its corners rounded) */
export const ASSIMA_TOWER_RING: P2[] = [[1020.6, -93.5], [1028.5, -94.4], [1034.8, -95.1], [1039.5, -95.5], [1042.7, -95.6], [1044.2, -95.6], [1047.0, -95.1], [1049.3, -94.2], [1051.9, -92.4], [1053.5, -91.2], [1055.3, -89.7], [1058.3, -86.9], [1062.5, -82.9], [1067.9, -77.6], [1074.6, -71.1], [1079.5, -65.9], [1082.5, -62.1], [1083.8, -59.7], [1081.4, -57.3], [1078.4, -55.5], [1074.0, -53.5], [1068.5, -51.0], [1063.9, -49.2], [1060.4, -47.9], [1058.0, -47.1], [1055.2, -46.9], [1052.2, -47.6], [1050.7, -48.3], [1047.8, -50.7], [1043.5, -54.9], [1037.9, -60.8], [1030.9, -68.5], [1025.0, -74.8], [1020.0, -79.6], [1016.2, -83.1], [1013.4, -85.1], [1011.2, -86.9], [1009.6, -88.3], [1008.6, -89.5], [1007.9, -91.0], [1010.5, -92.2], [1014.6, -92.8]];
/** Assima Mall, Qibla (OpenStreetMap's outline), its glazed street winding through it */
export const ASSIMA_MALL_RING: P2[] = [[1014, -113], [964, -136], [967, -144], [1025, -191], [1050, -200], [1063, -199], [1073, -194], [1111, -163], [1118, -161], [1123, -163], [1128, -166], [1150, -201], [1157, -207], [1160, -208], [1210, -194], [1196, -93], [1192, -72], [1190, -65], [1187, -62], [1178, -57], [1165, -52], [1151, -48], [1146, -47], [1140, -49], [1037, -127], [1029, -123]];
export const ASSIMA_STREET: P2[] = [[985, -140], [1030, -168], [1070, -170], [1105, -145], [1135, -130], [1168, -118], [1185, -95]];
/** Al Fanar and The Cube, Salmiya; Kuwait Magic Mall, Abu Halifa; Boursa Kuwait, Sharq (OpenStreetMap's outlines; Al Fanar's east wall a few metres in, off the lane beside it) */
export const FANAR_RING: P2[] = [[9466, 3480], [9581, 3444], [9606, 3518], [9489, 3562], [9461, 3487]];
export const CUBE_RING: P2[] = [[9788, 3214], [9857, 3189], [9891, 3284], [9783, 3322], [9766, 3270], [9802, 3257]];
export const MAGIC_RING: P2[] = [[15153, 26306], [15236, 26290], [15252, 26378], [15225, 26384], [15246, 26491], [15192, 26502]];
export const BOURSA_RING: P2[] = [[-17, -598], [9, -617], [62, -549], [16, -514], [-21, -560]];
/** Al Arabiya Tower, Sharq (OpenStreetMap's outline: 150 m) */
export const ARABIYA_RING: P2[] = [[948, -953], [959, -932], [975, -942], [975, -956], [966, -957]];

/** a site drawn over its outline (world x, z): at the outline's middle, unturned, its footprint the outline's box */
function ringSite(d: Omit<SiteDef, "lat" | "lon" | "rot" | "foot" | "poly" | "scale">, ring: readonly P2[]): SiteDef {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, [lat, lon] = toLatLon(cx, cz);
  return { ...d, lat, lon, rot: 0, scale: 1, foot: [x1 - x0, z1 - z0], poly: ring.map(([x, z]) => [x - cx, z - cz] as P2) };
}

/** the world point of a ring site's own (u, v) (its frame is the world's, unturned) */
export const ringOrigin = (ring: readonly P2[]): P2 => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return [(x0 + x1) / 2, (z0 + z1) / 2];
};

/** the malls */
export const CITY_SITES: SiteDef[] = [
  ringSite({ id: "avenues", name: "The Avenues", height: 46, build: "avenues", kind: "landmark" }, AVENUES_RING),
  ringSite({ id: "marina-mall", name: "Marina Mall", height: 34, build: "marinaMall", kind: "landmark" }, MARINA_MALL_RING),
  // (its bridge reaches over the Gulf Road to the mall)
  ringSite({ id: "marina-crescent", name: "Marina Crescent", height: 14, build: "marinaCrescent", kind: "landmark", reach: 130, listed: false }, CRESCENT_RING),
  ringSite({ id: "mall360", name: "360 Mall", height: 36, build: "mall360", kind: "landmark" }, MALL360_RING),
  ringSite({ id: "mall360x", name: "360 Mall (extension)", height: 42, build: "mall360x", kind: "landmark", listed: false }, MALL360X_RING),
  ringSite({ id: "assima", name: "Al Assima Tower", height: 302, build: "assima", kind: "tower" }, ASSIMA_TOWER_RING),
  ringSite({ id: "assima-mall", name: "Assima Mall", height: 45, build: "assimaMall", kind: "landmark" }, ASSIMA_MALL_RING),
  ringSite({ id: "fanar", name: "Al Fanar Mall", height: 26, build: "fanar", kind: "landmark" }, FANAR_RING),
  ringSite({ id: "cube", name: "The Cube Mall", height: 24, build: "cube", kind: "landmark" }, CUBE_RING),
  ringSite({ id: "magic", name: "Kuwait Magic Mall", height: 22, build: "magic", kind: "landmark" }, MAGIC_RING),
  ringSite({ id: "boursa", name: "Boursa Kuwait", height: 40, build: "boursa", kind: "landmark" }, BOURSA_RING),
  ringSite({ id: "arabiya", name: "Al Arabiya Tower", height: 150, build: "arabiya", kind: "tower" }, ARABIYA_RING),
];
