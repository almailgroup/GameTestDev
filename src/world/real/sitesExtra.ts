/**
 * Real-size Kuwait's further landmarks: the museums and heritage houses of the Gulf Road and Hawalli,
 * the 1970s brutalist souqs of the old town, the zoo, the musical fountain, the clubs and marinas of
 * the Salmiya shore, the Kuwait Sports Club's stadium, and out in the country the Sabah Al-Ahmad
 * reserve's gate and the overlook on Mutla Ridge. The same table as sites.ts's SITE_DEFS (each
 * builder is in siteBuildersExtra.ts); added to it by `allSites`.
 *
 * Positions are OpenStreetMap's (© OpenStreetMap contributors, ODbL): the named building's outline
 * where it has one (its middle and the turn of the smallest rectangle round it), else the museum's
 * or attraction's node, checked against the satellite picture of the place (the dhows in the
 * Maritime Museum's yard, the fountain's pool in the Cultural Centre's garden, the marinas'
 * breakwaters); see docs/heritage.md for the pieces themselves and their references.
 */
import type { P2, SiteDef } from "./sites";
import { SEA_CITY_AT, SEA_CITY_MAIN, SEA_CITY_WATER } from "./seaCityWater";
import { P1_EDGE } from "./shaheedData";

/** the zoo's ground in Omariya: OSM way 167443095's outline, eased in off the streets round it (the motorway's ramp at its north-east corner, Street 103 down its west side; own x, z, real metres) */
const ZOO: P2[] = [[148, 180], [148, -128], [118, -180], [-146, -180], [-146, 20], [-122, 180]];
/** the stadium's ground: its OSM outline's rectangle, its north-west corner cut where Suwais Street turns by it */
const KSC: P2[] = [[107, 77], [107, -77], [-107, -77], [-107, 45], [-75, 77]];
/** a flat [x, z, x, z, …] outline as points, anticlockwise from above as a footprint is */
function ringOf(f: readonly number[]): P2[] {
  const p: P2[] = [];
  for (let i = 0; i + 1 < f.length; i += 2) p.push([f[i]!, f[i + 1]!]);
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[i]!, r = p[(i + 1) % p.length]!; a += q[0] * r[1] - r[0] * q[1]; }
  return a < 0 ? p.reverse() : p;
}
/** the musical fountain's pool, a bean in the garden (own x, z from its middle, m) */
export const FOUNTAIN_POOL: P2[] = [[-4, -52], [10, -50], [20, -40], [22, -26], [16, -12], [12, 2], [18, 16], [24, 30], [22, 44], [12, 54], [-4, 58], [-18, 52], [-26, 38], [-26, 18], [-22, 0], [-20, -18], [-18, -36], [-14, -48]];

/**
 * Green Island as OpenStreetMap's coastline has it (ways 169998310, 169995327; own x east, z south from
 * its middle, real metres): the island itself, a round of gardens on the beach's end open on the east
 * to its lagoon (its west side is where it joins the shore); the crescent of beach across the lagoon;
 * and the hull of both, the site's ground.
 */
export const GREEN_BODY: P2[] = [[-152, 129], [-142, 142], [-129, 156], [-110, 172], [-86, 189], [-60, 202], [-31, 211], [1, 217], [32, 220], [65, 219], [97, 210], [128, 199], [164, 179], [170, 172], [174, 164], [174, 156], [161, 141], [160, 137], [160, 133], [157, 126], [152, 122], [141, 113], [131, 109], [119, 108], [108, 111], [91, 116], [86, 116], [83, 113], [80, 103], [76, 93], [72, 87], [66, 83], [58, 81], [48, 80], [19, 78], [10, 76], [3, 73], [-2, 66], [-4, 60], [-2, 50], [3, 38], [13, 20], [16, 9], [18, -3], [35, 4], [43, -16], [22, -24], [18, -16], [13, -18], [9, -27], [4, -32], [-29, -47], [-36, -52], [-40, -58], [-42, -66], [-42, -74], [-39, -82], [-34, -88], [-26, -94], [12, -111], [24, -118], [30, -125], [35, -135], [36, -143], [35, -154], [26, -166], [25, -170], [24, -174], [19, -179], [15, -181], [10, -185], [14, -197], [4, -217], [-3, -226], [-14, -231], [-28, -234], [-40, -232], [-56, -226], [-76, -215], [-95, -202], [-109, -192], [-117, -187], [-133, -172], [-148, -156], [-160, -138], [-171, -119], [-181, -95], [-188, -75], [-194, -55], [-197, -38], [-197, 0], [-190, 50], [-175, 100]];
export const GREEN_ARM: P2[] = [[60, -237], [48, -237], [41, -234], [32, -227], [26, -217], [24, -207], [26, -198], [30, -186], [30, -180], [33, -173], [39, -168], [55, -163], [66, -162], [82, -161], [103, -157], [120, -147], [135, -132], [145, -115], [149, -93], [148, -73], [148, -58], [154, -47], [174, -26], [184, -13], [187, 3], [185, 44], [182, 58], [171, 72], [161, 80], [158, 87], [158, 94], [160, 106], [162, 114], [164, 122], [168, 128], [176, 131], [187, 136], [193, 138], [200, 138], [207, 135], [218, 120], [229, 100], [239, 79], [249, 53], [255, 23], [258, -10], [257, -40], [250, -71], [239, -104], [224, -130], [206, -155], [182, -179], [156, -200], [123, -219], [89, -231]];
export const GREEN_HULL: P2[] = [[-197, -38], [-194, -55], [-188, -75], [-181, -95], [-171, -119], [-160, -138], [-148, -156], [-133, -172], [-117, -187], [-76, -215], [-56, -226], [-40, -232], [-28, -234], [48, -237], [60, -237], [89, -231], [123, -219], [156, -200], [182, -179], [206, -155], [224, -130], [239, -104], [250, -71], [257, -40], [258, -10], [255, 23], [249, 53], [239, 79], [229, 100], [218, 120], [207, 135], [164, 179], [128, 199], [97, 210], [65, 219], [32, 220], [1, 217], [-31, 211], [-60, 202], [-86, 189], [-110, 172], [-129, 156], [-142, 142], [-175, 100], [-190, 50], [-197, 0]];

export const EXTRA_SITE_DEFS: SiteDef[] = [
  // ---- the museums and heritage houses on the Gulf Road ----------------------------------------------
  // the old American Mission hospital (1911–13), Dar al-Athar al-Islamiyyah's cultural centre: OSM node 5287919839, its compound from the satellite picture
  { id: "amricani", name: "Amricani Cultural Centre (Dar al-Athar al-Islamiyyah)", lat: 29.36791, lon: 47.96234, rot: 224, height: 12, build: "amricani", scale: 1, foot: [80, 62], kind: "heritage" },
  // the dhows dry-docked in the Maritime Museum's yard in Sharq (node 11416948069; the yard from the satellite picture)
  { id: "maritime", name: "Kuwait Maritime Museum", lat: 29.38556, lon: 47.98264, rot: 30, height: 26, build: "maritime", scale: 1, foot: [52, 72], spot: [34, 0], kind: "heritage" },
  // the old Sharqiya school (1938), the Museum of Modern Art: OSM node 11416947970, the building's outline
  { id: "moma", name: "Museum of Modern Art", lat: 29.384505, lon: 47.983423, rot: 223.3, height: 9, build: "moma", scale: 1, foot: [41, 67], kind: "heritage" },
  // Dickson House, the British Political Agency (1870s), opposite the old harbour: OSM node 5284499021, the house's outline
  { id: "dickson", name: "Dickson House Cultural Centre", lat: 29.383729, lon: 47.978201, rot: 217.3, height: 12, build: "dickson", scale: 1, foot: [47, 50], kind: "heritage" },
  // ---- Hawalli and Qadsiya --------------------------------------------------------------------------
  // Lidia Al-Qattan's house of mirrors in Qadsiya (block 9, street 94): OSM node 11406200169, the house beside it
  { id: "mirror", name: "Mirror House (Qadsiya)", lat: 29.34713, lon: 48.00978, rot: 30, height: 11, build: "mirror", scale: 1, foot: [30, 26], kind: "heritage" },
  // Bait Al-Othman, the Al-Othman family's 1940s house and its museums: OSM node 5810327558, the block it fills
  { id: "othman", name: "Bait Al-Othman Museum", lat: 29.34063, lon: 48.01362, rot: -160, height: 12, build: "othman", scale: 1, foot: [92, 68], kind: "heritage" },
  // ---- the brutalist souqs of the 1970s (their OSM outlines) ----------------------------------------------
  { id: "souq-kuwait", name: "Souq Al-Kuwait", lat: 29.375741, lon: 47.975894, rot: 41.7, height: 24, build: "souqBlock", scale: 1, w: 92, d: 62, foot: [94, 64], seed: 3, kind: "landmark" },
  { id: "souq-maseel", name: "Souq Al-Maseel", lat: 29.371303, lon: 47.975834, rot: 48.9, height: 24, build: "souqBlock", scale: 1, w: 101, d: 58, foot: [103, 60], seed: 6, kind: "landmark" },
  { id: "souq-watiya", name: "Souq Al-Wataniya", lat: 29.362312, lon: 47.962954, rot: 131, height: 24, build: "souqBlock", scale: 1, w: 80, d: 73, foot: [81, 75], seed: 9, kind: "landmark" },
  // ---- parks and places -----------------------------------------------------------------------------------
  // the Kuwait Zoo in Omariya, by the airport road (OSM way 167443095)
  { id: "zoo", name: "Kuwait Zoo", lat: 29.30037, lon: 47.96109, rot: 0, height: 14, build: "zoo", scale: 1, foot: [296, 360], poly: ZOO, spot: [160, -20], kind: "park" },
  // the musical fountain in the Sheikh Jaber Al-Ahmad Cultural Centre's garden (OSM node 6220434341; the pool from the satellite picture)
  { id: "fountain", name: "Musical Fountain", lat: 29.36187, lon: 47.9587, rot: -6, height: 30, build: "fountain", scale: 1, foot: [70, 128], spot: [40, 0], kind: "park" },
  // Messila Water Village beside the Jumeirah Messilah hotel (not in OSM: its pools from the satellite picture)
  { id: "messila", name: "Messila Water Village", lat: 29.26609, lon: 48.08946, rot: 0, height: 15, build: "messila", scale: 1, foot: [130, 100, 0, -5], spot: [-20, 56], kind: "park" },
  // the Kuwait Sports Club's stadium in Kaifan (OSM way 69306378): the track, the covered main stand on its west side
  { id: "ksc", name: "Al Kuwait Sports Club Stadium", lat: 29.342748, lon: 47.952219, rot: 108.1, height: 40, build: "stadiumKsc", scale: 1, foot: [214, 154], poly: KSC, kind: "sport" },
  // the yacht club on the big marina at Shaab, Salmiya (OSM's marina way 167072387): the clubhouse at the root of its breakwater, the pontoons out over the water
  { id: "yacht", name: "Kuwait Yacht Club", lat: 29.34258, lon: 48.05072, rot: 160, height: 10, build: "yachtClub", scale: 1, foot: [56, 34], kind: "coast" },
  // ---- the south: Sabah Al-Ahmad Sea City and Al Khiran ----------------------------------------------
  // the canals OSM has as water (seaCityWater.ts), which the coastline, and so the ground, leaves out: drawn over the ground, the town left as it is
  { id: "seacity", name: "Sabah Al-Ahmad Sea City", lat: SEA_CITY_AT.lat, lon: SEA_CITY_AT.lon, rot: 0, height: 3, build: "seaCity", scale: 1, foot: [6950, 11790], poly: ringOf(SEA_CITY_WATER[SEA_CITY_MAIN]![0]!), spot: [1406, -3122], overlay: true, kind: "coast" },
  // ---- out in the country ------------------------------------------------------------------------------------
  // the Sabah Al-Ahmad Natural Reserve's gate, off the Subiya road (the reserve's gate, N 29°31.489′ E 47°49.064′)
  { id: "sabah-reserve", name: "Sabah Al-Ahmad Natural Reserve", lat: 29.52466, lon: 47.81871, rot: -144, height: 9, build: "sabahReserve", scale: 1, foot: [70, 44], spot: [0, 40], kind: "park" },
  // the overlook on Mutla Ridge, by its observation tower (OSM node 2576921202), over the bay and Jahra
  { id: "mutla", name: "Mutla Ridge overlook", lat: 29.41677, lon: 47.68807, rot: 45, height: 18, build: "mutla", scale: 1, foot: [40, 30], spot: [0, -26], low: true, kind: "desert" },
  // Al Shaheed Park's first phase, the museums' (by Dasman), on its OSM boundary (relation 18067178); the site "shaheed" is its third, Al Soor Gardens
  { id: "shaheed1", name: "Al Shaheed Park (museums)", lat: 29.370427, lon: 47.993995, rot: -11.5, height: 12, build: "shaheedMuseums", scale: 1, foot: [432, 1162, -55, 45], poly: P1_EDGE, spot: [-30, 600], kind: "park" },
  // the causeway's navigation span, on the pylon OSM marks between the carriageways (causeway.ts); u runs over the main span, south-west
  { id: "causeway", name: "Sheikh Jaber Causeway", lat: 29.4341441, lon: 47.9638029, rot: -128.41, height: 150, build: "causewaySpan", scale: 1, foot: [290, 44, 55, 0], overlay: true, listed: false, kind: "landmark" },
];
