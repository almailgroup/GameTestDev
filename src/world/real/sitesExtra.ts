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

/** the zoo's ground in Omariya: OSM way 167443095's outline, eased in off the streets round it (the motorway's ramp at its north-east corner, Street 103 down its west side; own x, z, real metres) */
const ZOO: P2[] = [[148, 180], [148, -128], [118, -180], [-146, -180], [-146, 20], [-122, 180]];
/** the stadium's ground: its OSM outline's rectangle, its north-west corner cut where Suwais Street turns by it */
const KSC: P2[] = [[107, 77], [107, -77], [-107, -77], [-107, 45], [-75, 77]];
/** the musical fountain's pool, a bean in the garden (own x, z from its middle, m) */
export const FOUNTAIN_POOL: P2[] = [[-4, -52], [10, -50], [20, -40], [22, -26], [16, -12], [12, 2], [18, 16], [24, 30], [22, 44], [12, 54], [-4, 58], [-18, 52], [-26, 38], [-26, 18], [-22, 0], [-20, -18], [-18, -36], [-14, -48]];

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
  // the Kuwait Sports Club's stadium in Kaifan (OSM way 69306378): the track, the covered main stand on its west side
  { id: "ksc", name: "Al Kuwait Sports Club Stadium", lat: 29.342748, lon: 47.952219, rot: 108.1, height: 40, build: "stadiumKsc", scale: 1, foot: [214, 154], poly: KSC, kind: "sport" },
  // the yacht club on the big marina at Shaab, Salmiya (OSM's marina way 167072387): the clubhouse at the root of its breakwater, the pontoons out over the water
  { id: "yacht", name: "Kuwait Yacht Club", lat: 29.34258, lon: 48.05072, rot: 160, height: 10, build: "yachtClub", scale: 1, foot: [56, 34], kind: "coast" },
  // ---- out in the country ------------------------------------------------------------------------------------
  // the Sabah Al-Ahmad Natural Reserve's gate, off the Subiya road (the reserve's gate, N 29°31.489′ E 47°49.064′)
  { id: "sabah-reserve", name: "Sabah Al-Ahmad Natural Reserve", lat: 29.52466, lon: 47.81871, rot: -144, height: 9, build: "sabahReserve", scale: 1, foot: [70, 44], spot: [0, 40], kind: "park" },
  // the overlook on Mutla Ridge, by its observation tower (OSM node 2576921202), over the bay and Jahra
  { id: "mutla", name: "Mutla Ridge overlook", lat: 29.41677, lon: 47.68807, rot: 45, height: 18, build: "mutla", scale: 1, foot: [40, 30], spot: [0, -26], low: true, kind: "desert" },
];
