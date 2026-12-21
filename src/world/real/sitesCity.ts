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
];
