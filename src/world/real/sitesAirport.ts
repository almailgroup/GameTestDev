/**
 * Kuwait International Airport's buildings: where they stand and their outlines (spread into the table in
 * sites.ts; built by siteAirport.ts). The outlines are OpenStreetMap's, world metres (x east, z south of
 * the map's origin); each site stands square to the compass, so its own x and z are the world's, from its
 * origin. The runways, taxiways, aprons and Terminal 2's roads are airfield/Airfield.ts's.
 */
import { M_PER_LAT, M_PER_LON, ORIGIN } from "./geo";
import type { P2, SiteDef } from "./sites";

const flat = (...v: number[]): P2[] => Array.from({ length: v.length / 2 }, (_, i) => [v[i * 2]!, v[i * 2 + 1]!]);
const area = (r: readonly P2[]): number => r.reduce((s, [x, z], i) => { const [a, b] = r[(i + 1) % r.length]!; return s + x * b - a * z; }, 0) / 2;

/** Terminal 1 (way 164163780): the hall, the wings either side, the arms and the long pier */
export const T1: P2[] = flat(-550, 14566, -535, 14559, -465, 14528, -444, 14517, -438, 14529, -444, 14546, -441, 14552, -438, 14560, -429, 14579, -426, 14574, -407, 14613, -400, 14595, -394, 14608, -384, 14598, -386, 14594, -381, 14591, -373, 14572, -360, 14566, -336, 14619, -316, 14633, -331, 14674, -320, 14678, -311, 14698, -346, 14715, -355, 14741, -358, 14747, -367, 14744, -369, 14749, -357, 14812, -339, 14846, -341, 14849, -340, 14851, -305, 14924, -283, 14967, -254, 15027, -282, 15040, -289, 15035, -338, 14922, -346, 14902, -363, 14864, -369, 14861, -387, 14824, -429, 14774, -432, 14782, -465, 14771, -487, 14780, -499, 14786, -508, 14766, -504, 14755, -540, 14740, -545, 14738, -541, 14730, -545, 14728, -538, 14713, -568, 14663, -556, 14658, -514, 14679, -522, 14658, -495, 14664, -519, 14616, -512, 14618, -527, 14584, -544, 14578);
/** the covered car park before it, under its tents: its corners, the hall's side last */
export const T1_PARK: P2[] = flat(-615, 14452, -506, 14402, -464, 14496, -573, 14545);
export const T5: P2[] = flat(-204, 14580, -236, 14511, -295, 14539, -272, 14589, -262, 14607);
/** Terminal 5's own car park, over the road from it: its far side first, then the front to the terminal (from the satellite picture) */
export const T5_PARK: P2[] = flat(-341, 14431, -299, 14412, -272.5, 14486, -315, 14507);
/** Terminal 2 (way 729333405): three wings round its middle; from the tip of the north one's seaward corner, clockwise */
export const T2: P2[] = flat(765, 17008, 837, 16976, 884, 17053, 1041, 17272, 1126, 17357, 1188, 17407, 1261, 17447, 1376, 17490, 1501, 17524, 1671, 17573, 1669, 17641, 1494, 17652, 1358, 17667, 1239, 17683, 1152, 17717, 1078, 17754, 984, 17810, 861, 17945, 794, 18012, 734, 18074, 679, 18030, 716, 17957, 758, 17867, 817, 17754, 866, 17593, 881, 17474, 880, 17390, 844, 17266, 794, 17094);
export const T2_MID: P2 = [1047, 17572];
/** Terminal 4 (way 509505110) */
export const T4: P2[] = flat(-1273, 13473, -1400, 13202, -1543, 13269, -1416, 13540);
/** Terminal 3 (way 164164293): the general aviation one */
export const T3: P2[] = flat(847, 16190, 892, 16169, 900, 16186, 903, 16185, 927, 16238, 924, 16239, 940, 16272, 910, 16286, 902, 16269, 887, 16276, 878, 16256, 868, 16261, 862, 16247, 852, 16252, 844, 16234, 854, 16229, 848, 16216, 858, 16212);
/** the state's own pavilion (ways 1218154662 and 1218142044): the hall, and the round salon at its corner */
export const VIP: P2[] = flat(44, 14070, -34, 14103, -63, 14036, 15, 14002);
export const VIP_ROUND: [x: number, z: number, r: number] = [37, 14031, 14.5];
export const CONTROL: P2 = [-1078, 17792];
/** the hangars, in the two groups they stand in */
export const HANGARS_NORTH: P2[][] = [
  flat(122, 14585, 207, 14544, 278, 14693, 191, 14732), flat(-18, 14627, 45, 14772, -56, 14818, -125, 14674), flat(-81, 14788, -44, 14864, -95, 14885, -130, 14811), flat(57, 14325, 152, 14285, 225, 14444, 127, 14488),
];
export const HANGARS_EAST: P2[][] = [
  flat(945, 16254, 958, 16282, 1080, 16225, 1066, 16197), flat(581, 15869, 593, 15896, 676, 15859, 663, 15831), flat(543, 15496, 587, 15477, 555, 15404, 511, 15424), flat(500, 15386, 537, 15371, 506, 15301, 471, 15316),
  flat(424, 15235, 487, 15263, 445, 15167, 405, 15185), flat(415, 15082, 431, 15121, 528, 15078, 512, 15040), flat(237, 15156, 251, 15190, 156, 15229, 142, 15196),
];
/** the two rows of small hangars set back one from the next */
export const HANGARS_STEP: P2[][] = [
  flat(836, 15811, 843, 15793, 834, 15791, 839, 15776, 825, 15771, 830, 15756, 817, 15751, 821, 15737, 807, 15732, 813, 15717, 798, 15712, 803, 15697, 781, 15690, 776, 15706, 790, 15711, 785, 15726, 800, 15731, 795, 15745, 809, 15750, 804, 15765, 818, 15770, 812, 15786, 822, 15789, 815, 15804),
  flat(796, 15828, 804, 15808, 790, 15802, 795, 15788, 780, 15782, 787, 15768, 772, 15763, 777, 15748, 763, 15743, 769, 15729, 754, 15723, 759, 15709, 743, 15704, 736, 15724, 750, 15728, 745, 15743, 759, 15749, 754, 15763, 768, 15768, 763, 15783, 777, 15788, 772, 15803, 785, 15809, 780, 15822),
];

/** the hull of some points, anticlockwise from above */
function hull(p: readonly P2[]): P2[] {
  const s = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = (q: P2[]): P2[] => { const o: P2[] = []; for (const c of q) { while (o.length > 1 && (o[o.length - 1]![0] - o[o.length - 2]![0]) * (c[1] - o[o.length - 2]![1]) - (o[o.length - 1]![1] - o[o.length - 2]![1]) * (c[0] - o[o.length - 2]![0]) <= 0) o.pop(); o.push(c); } o.pop(); return o; };
  return [...half(s), ...half(s.reverse())];
}

function site(id: string, name: string, at: P2, height: number, ring: readonly P2[], o: Partial<SiteDef> = {}): SiteDef {
  const own = ring.map(([x, z]): P2 => [x - at[0], z - at[1]]), poly = area(own) < 0 ? own : own.reverse();
  const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  return { id, name, lat: ORIGIN.lat - at[1] / M_PER_LAT, lon: ORIGIN.lon + at[0] / M_PER_LON, rot: 0, height, build: id, scale: 1, foot: [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2], poly, kind: "landmark", ...o };
}

export const AIRPORT_SITES: SiteDef[] = [
  site("airport", "Kuwait International Airport", [-440, 14640], 30, [...T1_PARK.slice(0, 3), [-438, 14529], [-360, 14566], [-311, 14698], [-346, 14715], [-369, 14749], [-339, 14846], [-254, 15027], [-289, 15040], [-346, 14902], [-429, 14780], [-499, 14786], [-568, 14663], [-550, 14566], T1_PARK[3]!], { spot: [-130, 25], reach: 60 }),
  site("airport5", "Terminal 5 (airport)", [-245, 14560], 25, T5, { listed: false, reach: 95 }),
  site("airport5park", "Terminal 5 car park (airport)", [-307, 14459], 22, T5_PARK, { listed: false }),
  site("airport2", "Terminal 2 (airport)", T2_MID, 40, T2, { spot: [90, 183], reach: 560 }),
  site("airport4", "Terminal 4 (airport)", [-1408, 13371], 26, T4, { spot: [95, -30], reach: 320 }),
  site("airport3", "Terminal 3 (airport)", [890, 16225], 25, T3, { listed: false }),
  site("airportvip", "Amiri Terminal", [-5, 14050], 25, hull([...VIP, [51, 14031], [44, 14018]]), { listed: false }),
  site("airporttower", "Airport control tower", CONTROL, 70, flat(-1104, 17766, -1104, 17818, -1052, 17818, -1052, 17766), { listed: false, kind: "tower" }),
  site("hangarsnorth", "Airport hangars", [80, 14590], 28, hull(HANGARS_NORTH.flat()), { listed: false, overlay: true }),
  site("hangarseast", "Airport hangars", [660, 15640], 25, hull([...HANGARS_EAST, ...HANGARS_STEP].flat()), { listed: false, overlay: true }),
];
