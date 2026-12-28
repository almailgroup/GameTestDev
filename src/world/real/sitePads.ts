/**
 * Where the ground is levelled for a site to stand on. The country's own ground rolls by half a metre or
 * a metre under a forecourt or a stadium's concourse, and what's built there is flat: its paving went
 * under the ground on one side and hung over it on the other, and what stood on it was up to its knees.
 * As a builder would, the ground is graded level over the site's plot first, and eased back to its own
 * shape round it. (Parks and palace grounds that are laid to the ground's fall aren't here.)
 *
 * Pure (no three.js, no list of the sites): the ground's worker reads it. tests/grounding.test.ts holds
 * each to its site, where it stands and the height it stands at.
 */

/** a plot: its site (`site:part`: a part of its grounds), its middle (world), its turn (degrees), half its width and depth, how round its corners are, and its height, m */
export type Pad = readonly [id: string, x: number, z: number, turn: number, hw: number, hd: number, round: number, y: number];
export const PADS: readonly Pad[] = [
  ["towers", 2660.0, -1878.0, -27.0, 91.7, 91.7, 91.7, 0.87],
  ["mosque", -70.9, -736.6, 41.7, 56.0, 45.0, 0, 4.41],
  ["assembly", -1181.4, 306.4, 234.3, 102.0, 68.0, 0, 3.03],
  ["sharq", 492.2, -1861.4, 37.0, 85.0, 38.0, 0, 0.44],
  ["arraya", 1424.1, -419.2, 0.0, 25.8, 25.8, 0, 6.84],
  ["kipco", 1076.6, -353.9, 0.0, 35.0, 23.3, 0, 6.83],
  ["cbk", 236.0, -763.3, -16.0, 43.3, 33.3, 0, 5.34],
  ["kia", 304.8, -1110.4, 0.0, 27.5, 27.5, 0, 3.26],
  ["alshaya", 490.2, 1152.5, 0.0, 53.3, 26.7, 0, 9.40],
  ["jacc", -1843.5, 1325.0, 0.0, 75.0, 42.0, 0, 2.97],
  ["fanar", 9533.5, 3503.0, 0.0, 72.5, 59.0, 0, 4.17],
  ["museum", -898.6, -68.7, 42.0, 86.0, 84.0, 0, 2.89],
  ["sadu", -832.1, -189.7, 37.7, 37.0, 35.0, 0, 2.75],
  ["fishmarket", 310.7, -1542.9, 123.0, 42.0, 20.0, 0, 0.84],
  ["ascc", 6333.3, 3195.2, 60.0, 145.0, 150.0, 0, 4.07],
  ["science", 11004.4, 2539.9, -163.9, 185.0, 55.0, 0, 1.90],
  ["jaber", -5536.4, 11196.0, 175.8, 140.0, 115.0, 0, 24.73],
  ["sadaqa", 1152.3, 4831.0, 109.0, 100.0, 79.0, 0, 15.81],
  ["watertowers", 859.1, 4772.4, 16.0, 134.0, 104.0, 0, 15.70],
  ["shaab", 7170.2, 3278.2, -31.0, 30.0, 18.0, 0, 1.95],
  ["rasalard", 11872.7, 2953.0, -70.0, 30.0, 18.0, 0, 0.42],
  ["khiran", 39724.6, 77939.8, 0.0, 75.0, 60.0, 0, 5.57],
  ["moma", 740.0, -1305.6, 223.3, 20.5, 33.5, 0, 4.07],
  ["dickson", 233.1, -1219.8, 217.3, 23.5, 25.0, 0, 1.54],
  ["fountain", -1660.0, 1197.8, -6.0, 35.0, 64.0, 0, 3.58],
  ["messila", 11034.0, 11786.1, 0.0, 65.0, 50.0, 0, 2.55],
  ["camp1", -27066.4, -9309.4, 0.0, 29.0, 25.0, 0, 74.36],
  ["camp2", -39465.0, 7690.0, 47.0, 24.0, 23.0, 0, 45.24],
  ["camp3", -45864.4, 21688.5, 94.0, 26.0, 22.0, 0, 75.77],
  ["camp4", -18665.2, 19287.1, 141.0, 20.5, 19.0, 0, 43.74],
  ["camp5", -10266.7, 26486.7, 188.0, 34.0, 30.0, 0, 57.33],
  ["camp6", -268.0, 57287.5, 235.0, 20.5, 19.0, 0, 65.85],
  ["camp7", 18131.6, 50089.0, 282.0, 24.0, 23.0, 0, 17.14],
  ["camp8", -7467.5, -19909.6, 329.0, 29.0, 25.0, 0, 11.35],
  ["camp9", -32265.9, -35109.5, 16.0, 26.0, 22.0, 0, 77.94],
  ["camp10", -53064.6, -7110.4, 63.0, 20.5, 19.0, 0, 87.87],
  ["camp11", 8535.4, 72088.0, 110.0, 20.5, 19.0, 0, 65.75],
  ["camp12", -23065.6, 47286.8, 157.0, 26.0, 22.0, 0, 110.06],
  ["camp13", -29467.0, -6628.0, 7.0, 34.0, 30.0, 0, 87.19],
  ["camp14", -29313.4, -6943.1, 43.0, 20.5, 19.0, 0, 85.23],
  ["camp15", -29258.4, -6713.3, 31.0, 29.0, 25.0, 0, 86.70],
  ["camp16", -29272.5, -7041.6, 17.0, 26.0, 22.0, 0, 84.52],
  ["camp17", -4056.8, -23154.2, -39.0, 20.5, 19.0, 0, 15.35],
  ["camp18", -4197.0, -23460.5, -52.0, 24.0, 23.0, 0, 15.58],
  ["camp19", -3938.5, -23209.9, -65.0, 26.0, 22.0, 0, 15.28],
  ["camp20", 3483.7, -27192.3, 118.0, 29.0, 25.0, 0, 18.55],
  ["camp21", 3319.4, -27453.0, 154.0, 20.5, 19.0, 0, 19.20],
  ["camp22", 17845.3, 57420.6, 168.0, 34.0, 30.0, 0, 27.20],
  ["camp23", 17906.3, 57564.9, 170.0, 24.0, 23.0, 0, 27.48],
  ["camp24", 17969.7, 57685.4, 75.0, 20.5, 19.0, 0, 27.19],
  ["camp25", 18108.5, 57735.8, 112.0, 29.0, 25.0, 0, 27.24],
  ["camp26", -50334.2, -1225.1, -136.0, 26.0, 22.0, 0, 84.97],
  ["camp27", -50195.5, -1264.1, -149.0, 20.5, 19.0, 0, 85.51],
  ["camp28", -77076.0, 12389.9, -72.0, 24.0, 23.0, 0, 140.18],
  ["camp29", -19860.3, 28091.3, 69.0, 20.5, 19.0, 0, 66.34],
  ["camp30", -20861.5, -25799.3, 182.0, 26.0, 22.0, 0, 46.77],
  ["camp31", -20656.3, -25646.7, 170.0, 20.5, 19.0, 0, 46.04],
  ["camp32", -27983.0, -4883.2, 62.0, 24.0, 23.0, 0, 80.67],
  ["pens1", -14666.4, 30088.6, 0.0, 23.0, 18.0, 0, 66.15],
  ["pens2", -11866.4, 32688.6, 61.0, 23.0, 18.0, 0, 70.41],
  ["pens3", -21866.4, 12088.6, 122.0, 23.0, 18.0, 0, 30.00],
  ["pens4", -7866.4, 68088.6, 183.0, 23.0, 18.0, 0, 95.62],
  ["pens5", -35466.4, 33688.6, 244.0, 23.0, 18.0, 0, 92.63],
  ["pens6", 3733.6, 22888.6, 305.0, 23.0, 18.0, 0, 43.16],
  ["field-burgan", 3733.6, 39220.6, 0.0, 81.0, 56.0, 0, 43.75],
  ["field-magwa", 5333.6, 30088.6, 73.0, 81.0, 56.0, 0, 57.00],
  ["field-minagish", -42666.4, 39288.6, 146.0, 81.0, 56.0, 0, 114.17],
  ["field-raudhatain", -15466.4, -50339.4, 219.0, 81.0, 56.0, 0, 55.03],
  ["field-sabriya", -3866.4, -39911.4, 292.0, 81.0, 56.0, 0, 36.91],
  // (parts of the parks: Al Shaheed's lake, and the plaza under its canopy)
  ["shaheed1:lake", 1719.2, 482.4, -11.5, 29.7, 59.4, 0, 7.61],
  ["shaheed:canopy", 151.0, 1348.6, 97.7, 62.1, 88.5, 0, 9.12],
];
/** how far round a plot the ground takes to come back to its own shape, m */
export const PAD_EASE = 12;
/** ... and how far from the water it's left as the shore has it, m */
const SHORE = 12;

/** the plots that reach a box of the world */
export const padsOver = (x0: number, z0: number, x1: number, z1: number): Pad[] => PADS.filter(([, x, z, , hw, hd]) => { const r = Math.hypot(hw, hd) + PAD_EASE; return x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1; });

/** the ground's height at (x, z) (its own: `h`), levelled where a plot has it; `coast`: how far inland it is */
export function levelled(pads: readonly Pad[], x: number, z: number, h: number, coast: number): number {
  for (const [, px, pz, turn, hw, hd, round, y] of pads) {
    const a = turn * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = x - px, dz = z - pz;
    const u = Math.max(0, Math.abs(dx * c - dz * s) - hw + round), v = Math.max(0, Math.abs(dx * s + dz * c) - hd + round), off = Math.hypot(u, v) - round;
    if (off >= PAD_EASE) continue;
    h += (y - h) * (1 - ease(off / PAD_EASE)) * ease((coast - 2) / SHORE);
  }
  return h;
}
const ease = (t: number): number => { const q = Math.min(1, Math.max(0, t)); return q * q * (3 - 2 * q); };
