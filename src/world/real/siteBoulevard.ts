/**
 * Boulevard Park in Salmiya, on its real ground plan (siteParksData.ts, from OpenStreetMap, and the
 * satellite picture for what the map hasn't got): the lake with its fountain and the promenade round
 * it, the dining village's hipped terracotta roofs along its north shore, the round restaurant on
 * its island and the arched bridge to it, the spiral garden's mound, the two garden lakes, the
 * playgrounds, the hedge maze, the cricket oval with its stand, the open-air theatre by the round
 * pond, the pitches and clubs of the west end. (The shopping building beside it is siteBoulevardMall.ts.)
 */
import { rng, type Kit } from "../kit/Kit";
import { inPoly, type P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { hang } from "./siteBuildersExtra";
import { BLVD_EDGE, BLVD_LAKE, BLVD_MAZE, BLVD_PATHS } from "./siteParksData";
import { along, deck, drape, draping, ellipse, fill, floor, jet, Land, offsetRing, onLand, Planting, polyDist, pts, ribbon, rounded, TAU, water, type V3 } from "./parkLand";
import { doorPair, frontedBox } from "./parkFronts";
import { bed, bench, LEAF, block, flagPole, floodMast, goal, hipPavilion, hipRoof, pergola, playHouse, railing, seesaw, shade, swings, table, twinLamp, type Name } from "./parkProps";

type Gen = Generator<void, void, unknown>;
const GRASS = ["#6b9145", "#648a40", "#729a4a", "#5f843d", "#7a9a50"], PATH = "#cfb898", PLAZA = "#d9c5a4", SAND = "#e3d3ab", TILE = "#c8694a", CREAM = "#ecdfc4", TIMBER = "#6d3b26";

/** the lawns' colours, drifting over tens of metres */
export function lawnTint(cols: readonly string[], seed = 0): (x: number, z: number) => string {
  return (x, z) => {
    const q = Math.sin(x * 0.047 + seed) + Math.sin(z * 0.061 + x * 0.013 + seed * 2.3) + 0.6 * Math.sin((x + z) * 0.11 + seed);
    return cols[Math.max(0, Math.min(cols.length - 1, Math.floor((q + 2.6) / 5.2 * cols.length)))]!;
  };
}

/** a hipped pavilion's restaurants' names (made up) */
const TABLES: Name[] = [
  { ar: "مقهى البحيرة", en: "LAKE CAFE" }, { ar: "بيت الشواء", en: "GRILL HOUSE" }, { ar: "مطعم الشرفة", en: "THE TERRACE" }, { ar: "بيت السمك", en: "FISH HOUSE" },
  { ar: "حلويات البستان", en: "GARDEN SWEETS" }, { ar: "مطعم النخيل", en: "PALMS" }, { ar: "قهوة العصر", en: "ASR COFFEE" },
  { ar: "مخبز الضفة", en: "SHORE BAKERY" }, { ar: "مطعم الجسر", en: "THE BRIDGE" },
];

/** curved rows of seats round (x, z), stepping up outwards, from angle a0 to a1 (0: +x, turning towards +z), and the slope behind them */
export function bowl(k: Kit, c: SiteCtx, x: number, z: number, y: number, r0: number, rows: number, tread: number, rise: number, a0: number, a1: number, seat: string, step: string, seg = 14, ways: readonly number[] = []): void {
  const at = (r: number, a: number, h: number): V3 => [x + Math.cos(a) * r, h, z + Math.sin(a) * r];
  k.lod(0);
  for (let i = 0; i < rows; i++) for (let s = 0; s < seg; s++) {
    const p = a0 + (a1 - a0) * s / seg, q = a0 + (a1 - a0) * (s + 1) / seg, r = r0 + i * tread, h0 = y + i * rise, h = h0 + rise;
    k.quad(at(r, p, h0 - (i ? 0 : 0.5)), at(r, q, h0 - (i ? 0 : 0.5)), at(r, q, h), at(r, p, h), step, { both: true });
    // (its seat's stone in front, the walk behind it)
    deck(k, c, at(r, p, h), at(r, q, h), at(r + tread * 0.45, q, h), at(r + tread * 0.45, p, h), seat);
    deck(k, c, at(r + tread * 0.45, p, h), at(r + tread * 0.45, q, h), at(r + tread, q, h), at(r + tread, p, h), step);
    floor(k, c, at(r, p, h0), at(r, p, h), at(r, q, h)); floor(k, c, at(r, p, h0), at(r, q, h), at(r, q, h0));
  }
  // the back wall (but for the `ways` in from behind), and its two ends
  const R = r0 + rows * tread, top = y + rows * rise;
  for (let s = 0; s < seg; s++) {
    if (ways.includes(s)) continue;
    const p = a0 + (a1 - a0) * s / seg, q = a0 + (a1 - a0) * (s + 1) / seg, m = (p + q) / 2, L = R * Math.abs(q - p);
    k.quad(at(R, q, y - 0.8), at(R, p, y - 0.8), at(R, p, top + 0.9), at(R, q, top + 0.9), step, { both: true });
    k.solid(x + Math.cos(m) * (R + 0.12), z + Math.sin(m) * (R + 0.12), L, 0.3, y - 0.8, top + 0.9, -m + Math.PI / 2);
  }
  for (const a of [a0, a1]) for (let i = 0; i < rows; i++) k.quad(at(r0 + i * tread, a, y - 0.8), at(r0 + (i + 1) * tread, a, y - 0.8), at(r0 + (i + 1) * tread, a, y + (i + 1) * rise), at(r0 + i * tread, a, y + (i + 1) * rise), step, { both: true });
}

/** a disc lying on the land */
export const disc = (x: number, z: number, r: number, n = 20): P2[] => ellipse(x, z, r, r, n);
/** a rectangle, turned by `a` (yaw) */
export function rect(x: number, z: number, w: number, d: number, a = 0): P2[] {
  const c = Math.cos(a), s = Math.sin(a);
  return ([[-1, -1], [-1, 1], [1, 1], [1, -1]] as const).map(([i, j]) => { const u = i * w / 2, v = j * d / 2; return [x + u * c + v * s, z - u * s + v * c] as P2; });
}

/** a pitch's markings: white lines a hand wide */
function markings(k: Kit, land: Land, ls: readonly P2[][], col = "#eef2ea", w = 0.14, lift = 0.075): void {
  for (const l of ls) ribbon(k, land, l, w, col, { lift, walk: false, fine: 3 });
}

function* football(k: Kit, land: Land, x0: number, z0: number, x1: number, z1: number): Gen {
  const w = x1 - x0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, d = z1 - z0;
  k.patch(cx, cz);
  yield* draping(k, land, [[x0, z0], [x0, z1], [x1, z1], [x1, z0]], (_x, z) => Math.floor((z - z0) / 8) % 2 ? "#3f7a39" : "#468340", 0.05, false);
  yield;
  k.patch(cx, cz);
  const box = (a: number, b: number, c: number, e: number): P2[] => [[a, b], [a, e], [c, e], [c, b], [a, b]], pw = w * 0.56, pd = d * 0.16;
  k.lod(1);
  markings(k, land, [box(x0 + 2, z0 + 2, x1 - 2, z1 - 2), [[x0 + 2, cz], [x1 - 2, cz]], [...ellipse(cx, cz, 7, 7, 20), [cx + 7, cz]], box(cx - pw / 2, z0 + 2, cx + pw / 2, z0 + 2 + pd), box(cx - pw / 2, z1 - 2 - pd, cx + pw / 2, z1 - 2)]);
  k.place(cx, land.at(cx, z0 + 2) + 0.05, z0 + 2, 0, () => goal(k, 7));
  k.place(cx, land.at(cx, z1 - 2) + 0.05, z1 - 2, Math.PI, () => goal(k, 7));
}

/** a chain-link fence along a line: posts, a rail top and bottom, a thin mesh */
export function fence(k: Kit, land: Land, line: readonly P2[], h: number, col = "#6f7c74"): void {
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 9)), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    for (let j = 0; j < n; j++) {
      const p = [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n] as P2, q = [a[0] + (b[0] - a[0]) * (j + 1) / n, a[1] + (b[1] - a[1]) * (j + 1) / n] as P2, y = land.at(...p), y1 = land.at(...q);
      k.lod(1);
      k.box(p[0], y, p[1], 0.09, h, 0.09, col);
      for (const e of [h, 0.16, h * 0.5]) { if (e === h * 0.5) k.lod(2); k.quad([p[0], y + e - 0.03, p[1]], [q[0], y1 + e - 0.03, q[1]], [q[0], y1 + e + 0.03, q[1]], [p[0], y + e + 0.03, p[1]], col, { both: true }); }
    }
    const y = Math.min(land.at(...a), land.at(...b));
    k.solid((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, L, 0.12, y - 0.3, y + h, yaw);
  }
}

/** a glazed front already drawn `w` wide at `z`, `h` to its head: its mullions, a rail at the doors' head, its pairs of doors */
function paned(k: Kit, w: number, h: number, z: number, col: string, y = 0.03, doors: readonly number[] = [0]): void {
  const n = Math.max(2, Math.round(w / 2.6));
  k.lod(1);
  k.box(0, 2.5, z, w, 0.09, 0.1, col);
  for (let i = 0; i <= n; i++) { const x = -w / 2 + w * i / n; if (!doors.some(d => Math.abs(d - x) < 1.1)) k.box(x, y, z, 0.09, h - y, 0.12, col, { sat: true }); }
  for (const d of doors) k.place(d, y, z + 0.04, 0, () => doorPair(k, 2.48 - y, col));
  k.lod(0);
}

export function* boulevardPark(k: Kit, c: SiteCtx): Gen {
  const life = c.life, lakeRing = BLVD_LAKE;
  const pondA: P2[] = [[1, 52], [2, 62], [6, 70], [15, 75.5], [28, 76.5], [37, 74], [41, 66], [41.5, 52], [36, 42], [27, 38.5], [14, 40], [5, 45]];
  const pondB: P2[] = [[50.5, 52], [51.5, 66], [56, 65], [61, 59.5], [69, 54.5], [80, 52.5], [87, 53], [85, 47], [77, 42], [66, 41.5], [56, 44]];
  const pondC: P2[] = [[-158, -72], [-156, -63], [-148, -61], [-138, -61], [-131, -56], [-128, -48], [-128.5, -42], [-118, -42], [-110, -46], [-112, -56], [-106, -64], [-102, -72], [-104, -82], [-110, -90], [-120, -95], [-131, -97], [-143, -94], [-152, -86], [-157, -79]];
  const pondD: P2[] = [[-213, -58], [-205, -53.5], [-190, -53], [-177, -57], [-172, -61], [-179, -67], [-190, -70.5], [-203, -69], [-210, -64]];
  // the hills: the spiral garden's, and the lawns' slow swells (level where something's played on them)
  const flatAt = (x: number, z: number): number => {
    let f = 1;
    for (const [a, b, r] of [[-3, -70, 88], [-284, -145, 78], [-206, -125, 66], [172, 228, 48], [130, -50, 40], [-158, -146, 26], [148, -91, 32], [-145, -50, 84], [232, 66, 88]] as const) f = Math.min(f, Math.max(0, (Math.hypot(x - a, z - b) - r) / 16));
    return f;
  };
  const bump = (x: number, z: number): number => {
    const d = Math.hypot(x - 103, z - 155), hill = d < 40 ? 2.3 * (0.5 + 0.5 * Math.cos(d / 40 * Math.PI)) : 0;
    return hill + Math.max(0, 0.45 * Math.sin(x * 0.035 + 1) * Math.sin(z * 0.043) + 0.12) * flatAt(x, z);
  };
  const land = new Land(c, { edge: BLVD_EDGE, cell: 10, bump, waters: [{ ring: lakeRing, flat: 9, slope: 0.075 }, { ring: pondA, flat: 4 }, { ring: pondB, flat: 4 }, { ring: pondC, flat: 7 }, { ring: pondD, flat: 2 }] });
  yield* land.make();
  yield* land.draw(k, lawnTint(GRASS));
  const at = (x: number, z: number) => land.at(x, z), P = new Planting(k, land, 7701);
  // (the few things in the far north-east corner are drawn with their neighbours: a patch of their own would be draws for nothing)
  const patch = P.patch = (x: number, z: number): void => k.patch(x, x > 90 ? Math.max(z, -112) : z);
  const put = (x: number, z: number, yaw: number, fn: () => void, up = 0.05): void => { patch(x, z); k.place(x, at(x, z) + up, z, yaw, fn); };

  // ---- the footways ------------------------------------------------------------------------------
  const ways = BLVD_PATHS.map(pts), wide = new Set([0, 1, 2]), LOOP = 15, gates: [number, number, number, number][] = [];
  for (let i = 0; i < ways.length; i++) {
    const w = ways[i]!, W = wide.has(i) ? 3.6 : 3;
    for (const r of onLand(land, w, W * 0.55)) {
      k.patch(r[0]![0], r[0]![1]); ribbon(k, land, rounded(r), W, PATH, { lift: 0.092 + (i % 5) * 0.003, close: 0.01, border: i === LOOP || wide.has(i) ? "#a98f70" : undefined });
      // (where it comes to the park's edge it's a way in: a stone sill across it and a pier each side, lit)
      for (const [e, q] of [[r[0]!, r[1]!], [r[r.length - 1]!, r[r.length - 2]!]] as const) if (land.inside(...e) < W * 0.55 + 0.5 && Math.hypot(e[0] - q[0], e[1] - q[1]) > 0.5 && !gates.some(g => Math.hypot(g[0] - e[0], g[1] - e[1]) < 14)) gates.push([e[0], e[1], Math.atan2(e[0] - q[0], e[1] - q[1]), W]);
    }
    P.line(w, W + 1.2);
    if (i % 3 === 2) yield;
  }
  for (const [x, z, a, W] of gates) put(x, z, a, () => {
    k.lod(0);
    k.box(0, 0.03, -0.1, W + 0.2, 0.03, 0.5, "#b9a98e", { sat: true });
    for (const s of [-1, 1]) { k.box(s * (W / 2 + 0.36), -0.3, -0.1, 0.5, 1.55, 0.5, "#dcceb0", { sat: true }); k.solid(s * (W / 2 + 0.36), -0.1, 0.5, 0.5, 0, 1.3); k.box(s * (W / 2 + 0.36), 1.25, -0.1, 0.62, 0.1, 0.62, "#c2b190", { sat: true }); }
    k.lod(1); k.box(-W / 2 - 0.36, 1.35, -0.1, 0.26, 0.3, 0.26, "#fff0cf", { night: 1, sat: true }); k.lampLight(life.lamps, -W / 2 - 0.36, 1.7, -0.1);
  });
  yield;
  // the promenade round the lake, broad and paved, its stone coping, and the village's plaza
  k.patch(230, 60);
  const PROM: P2[] = [[161, 91], [163.5, 72], [166, 58], [174, 50.5], [186, 46], [200, 45.5], [214, 48], [232, 53], [252, 61], [268, 72], [282, 86], [294, 103], [302, 121], [306, 139], [309.5, 160], [310, 178], [304, 176], [303, 162], [300.4, 151], [297.6, 139], [295.6, 130.5], [291.6, 120.5], [285.6, 109.5], [277.6, 97.4], [268.5, 87.4], [258.4, 78.4], [248.4, 71.4], [235.3, 65.4], [222.2, 60.4], [210.1, 55.4], [198, 53.4], [189.8, 54.4], [179.6, 59.5], [173.4, 66], [173.4, 70.2], [176.4, 75.2], [177.4, 81], [175.4, 86.6], [169.8, 90.4]];
  drape(k, land, PROM, (x, z) => (Math.floor(x / 8) + Math.floor(z / 8)) % 2 ? PLAZA : "#d2bc99", 0.028);
  // (and on up between the village's houses, to their back walls)
  const yards: P2[] = [[158, 41], [176, 31], [197, 29.5], [219, 33.2], [244.5, 40], [265.5, 51.6], [285, 69], [299, 88], [308.5, 107.5], [310, 121.5], [302.4, 122.4], [293.6, 103.6], [281.4, 86.6], [267.4, 72.8], [251.4, 62], [231.8, 54], [213.8, 49], [200, 46.6], [186.4, 47.1], [174.8, 51.4], [167, 58.6], [159.5, 58]];
  yield* draping(k, land, yards, (x, z) => (Math.floor((x + 3) / 7) + Math.floor(z / 7)) % 2 ? "#d8c4a2" : "#cfb893", 0.05);
  P.shape(yards, -0.5);
  yield;
  ribbon(k, land, offsetRing(lakeRing, 3.2).slice(2, -1), 4.4, PLAZA, { lift: 0.066, close: 0.008, border: "#b39a78" });
  P.shape(offsetRing(lakeRing, 6), 0.5);
  yield* water(k, land, land.waters[0]!, { shore: "#d5c7ab", wide: 1 });
  for (const i of [1, 2, 3, 4]) { const w = land.waters[i]!; yield* water(k, land, w, { deep: i === 4 ? "#4f8f7a" : "#2c6a55", shallow: "#578f78", rocks: i === 4 ? 0 : 8, wide: 0.7, shore: "#c4b496" }); P.shape(w.ring, 2); }
  yield;

  // ---- the dining village --------------------------------------------------------------------------
  // (nine houses in one curve round the lake's north end, their roofs joined by low ones over the gaps)
  const village: [number, number, number, number, number][] = [[155.5, 80, 16, 12, Math.PI / 2], [153.5, 52, 14, 12, 1.15], [177, 35.5, 19, 12, 0.3], [218, 38, 20, 12, -0.2], [242.5, 44.5, 19, 12, -0.4], [263, 56.5, 18.5, 12, -0.6], [281.5, 73, 18, 12, -0.82], [295, 91.5, 16.5, 12, -1], [303.5, 110.5, 15.5, 12, -1.19]];
  for (const [i, [x, z, w, d, yaw]] of village.entries()) {
    // (its floor clear of the highest of the ground it stands on)
    const c0 = Math.cos(yaw), s0 = Math.sin(yaw);
    let high = at(x, z);
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const u = a / 6 * (w + 1), v = b / 6 * (d + 1); high = Math.max(high, at(x + u * c0 + v * s0, z - u * s0 + v * c0)); }
    put(x, z, yaw, () => {
      hipPavilion(k, life, w, d, { wall: CREAM, roof: i % 3 === 1 ? "#c16243" : TILE, timber: TIMBER, name: TABLES[i], sign: { bg: i % 2 ? "#4a2f1d" : "#2f4a3c", fg: "#f7ecd2" } });
      // the kitchen's yard behind, walled, its plant inside
      k.lod(0);
      k.box(0, 0, -d / 2 - 2.6, w * 0.8, 2.3, 0.2, "#d8c9a8"); for (const s of [-1, 1]) k.box(s * w * 0.4, 0, -d / 2 - 1.3, 0.2, 2.3, 2.6, "#d8c9a8");
      k.solid(0, -d / 2 - 1.3, w * 0.8, 2.8, 0, 2.3);
      k.lod(1);
      for (let q = 0; q < 3; q++) k.box(-w * 0.25 + q * w * 0.22, 0, -d / 2 - 1.3, 1.4, 1.7, 1.2, "#c9c9c4");
      // the terrace in front: two rows of tables under parasols
      const n = Math.floor(w / 3.6);
      for (let r = 0; r < 2; r++) for (let q = 0; q < n; q++) if (r ? q % 2 === i % 2 : (q + i) % 4 !== 3) k.place((q - (n - 1) / 2) * 3.5, 0.03, d / 2 + 2.2 + r * 3, q, () => table(k, life, r ? 3 : 4, i % 2 ? "#8a5a38" : "#3d4a44", r === 0 ? ["#efe6d2", "#b4472f", "#efe6d2", "#2f6a5c"][i % 4]! : undefined));
      hang(k, life, "queue", w * 0.2, d / 2 + 0.6, Math.PI, 2, 1, 0.12);
    }, Math.max(0.05, high - at(x, z) - 0.08));
    P.shape(rect(x, z, w + 4, d + 14, yaw), 0.5);
    yield;
  }
  // the low tiled roofs that join one house to the next, tables under them; one of them stands over the path in from the car park
  for (const [i, j, bare] of [[0, 1, 0], [1, 2, 1], [2, 3, 0], [3, 4, 1], [4, 5, 0], [5, 6, 1], [6, 7, 0], [7, 8, 1]] as const) {
    const end = (h: number, s: number): P2 => { const [x, z, w, , a] = village[h]!; return [x + s * Math.cos(a) * w * 0.5, z - s * Math.sin(a) * w * 0.5]; };
    const a = end(i, i < 1 ? 1 : 1), b = end(j, -1), L = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, n = Math.max(1, Math.round(L / 6.5));
    // (its floor level with the highest of the ground under it, a step down where that falls away)
    const yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    let top = -Infinity;
    for (let u = -4; u <= 4; u++) for (const v of [-3.3, -1.6, 0, 1.6, 3.3]) top = Math.max(top, at(x + Math.cos(yaw) * u * L / 8 + Math.sin(yaw) * v, z - Math.sin(yaw) * u * L / 8 + Math.cos(yaw) * v));
    put(x, z, yaw, () => {
      k.lod(0);
      k.box(0, -0.6, 0, L, 0.64, 6.6, "#cbb795", { grain: "slab" });
      hipRoof(k, 0, 0, L - 0.2, 5.2, 3.05, 1.25, 0.7, i % 2 ? "#c16243" : TILE);
      for (const s of [-1, 1]) for (let q = 0; q <= n; q++) { const u = -L / 2 + 0.7 + (L - 1.4) * q / n; k.box(u, 0.04, s * 2.4, 0.2, 2.95, 0.2, TIMBER, { sat: true }); k.solid(u, s * 2.4, 0.25, 0.25, 0, 3); }
      k.solid(0, 0, L, 6.6, -0.4, 0.04);
      k.lod(1); k.box(0, 2.62, 0, 0.36, 0.26, 0.36, "#fff0cf", { night: 1, sat: true }); k.lampLight(life.lamps, 0, 2.6, 0);
      if (!bare) for (let q = 0; q < n; q++) k.place(-L / 2 + L * (q + 0.5) / n, 0.04, 0, q, () => table(k, life, 4, "#8a5a38"));
    }, top - at(x, z) + 0.022 + i * 0.004);
    P.disc(x, z, 4);
  }
  yield;
  // the pale teal hall behind them, by the car park: its doors on the path along its north side, the lawn's edge walk
  put(236.5, 29.6, Math.PI - 0.447, () => {
    k.lod(0);
    k.box(0, -0.4, 1.9, 15, 0.46, 11.8, "#cfc3a8", { grain: "slab" }); k.solid(0, 1.9, 15, 11.8, -0.4, 0.06);
    k.place(0, 0.06, 0, 0, () => {
      frontedBox(k, 14, 8, 3.9, { wall: "#e3e9e4", frame: "#4d5f60", room: "lobby", wide: 9.6, high: 3.1, deep: 2.8, doors: [-2.5, 2.5], head: 2.4, back: "#d9cfb6", life });
      k.roof(0, 3.9, 0, 9.2, 2, 15.2, "#a9c8c8", { yaw: Math.PI / 2 });
      // a flat canopy over the doors on four posts; windows on its other three sides, the back door
      k.box(0, 3, 5.2, 10.4, 0.18, 2.6, "#a9c8c8"); for (const q of [-4.8, -1.6, 1.6, 4.8]) { k.box(q, 0, 6.2, 0.14, 3, 0.14, "#4d5f60", { sat: true }); k.solid(q, 6.2, 0.2, 0.2, 0, 3); }
      const pane = (x: number, z: number, yaw: number, w: number): void => k.place(x, 0, z, yaw, () => { k.box(0, 1, 0, w + 0.2, 1.7, 0.1, "#f3f1e8"); k.quad([-w / 2, 1.1, 0.07], [w / 2, 1.1, 0.07], [w / 2, 2.6, 0.07], [-w / 2, 2.6, 0.07], "#6d8c96", { gloss: 0.8, night: 0.6 }); k.lod(1); k.box(0, 1.1, 0.08, 0.06, 1.5, 0.06, "#4d5f60"); k.lod(0); });
      for (const q of [-4.6, -1.6, 1.6]) pane(q, -4, Math.PI, 1.8); pane(7, -2, Math.PI / 2, 2); pane(-7, -2, -Math.PI / 2, 2);
      k.place(5, 0, -4.06, Math.PI, () => { k.box(0, 0, 0, 1.2, 2.3, 0.1, "#6a7f80"); k.lod(2); k.box(0.42, 1, 0.08, 0.05, 0.3, 0.05, "#d9dcdc", { gloss: 0.8 }); });
      k.lampLight(life.lamps, -3.2, 2.9, 5); k.lampLight(life.lamps, 3.2, 2.9, 5);
    });
  }, 0.065);
  P.shape(rect(236.5, 29.6, 16, 17, -0.447));
  yield;

  // ---- the island restaurant and its bridge ------------------------------------------------------------
  const lw = land.waters[0]!, IX = 268, IZ = 145, dy = lw.y + lw.rim + 0.25;
  k.patch(IX, IZ);
  k.place(IX, 0, IZ, 0, () => {
    const R = 21, N = 28, wallC = "#dccaa6", ang = (i: number) => i / N * TAU, p = (r: number, a: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];
    // (the bridge comes in from the east: a gap there)
    const gate = (i: number) => i < 2 || i > N - 3;
    k.lod(0);
    for (let i = 0; i < N; i++) {
      const a = ang(i), b = ang(i + 1), m = (a + b) / 2, L = R * TAU / N, open = gate(i);
      k.quad(p(R, b, lw.y - 0.4), p(R, a, lw.y - 0.4), p(R, a, dy), p(R, b, dy), wallC);
      deck(k, c, [0, dy, 0], p(R, a, dy), p(R, b, dy), [0, dy, 0], "#d9c7a5");
      if (!open) {
        // its parapet, capped, and somebody's not to walk off it
        k.quad(p(R, b, dy), p(R, a, dy), p(R, a, dy + 0.9), p(R, b, dy + 0.9), wallC, { both: true });
        k.quad(p(R + 0.18, b, dy + 0.9), p(R + 0.18, a, dy + 0.9), p(R - 0.22, a, dy + 0.9), p(R - 0.22, b, dy + 0.9), "#efe3c8", { both: true });
        k.solid(Math.cos(m) * R, Math.sin(m) * R, L, 0.3, dy - 0.5, dy + 0.95, -m + Math.PI / 2);
        // the ring of dining rooms: glass to the lake, a wall on the court
        k.quad(p(18.6, b, dy), p(18.6, a, dy), p(18.6, a, dy + 2.9), p(18.6, b, dy + 2.9), "#8db1ba", { gloss: 0.8, night: 0.75 });
        k.quad(p(13.4, a, dy), p(13.4, b, dy), p(13.4, b, dy + 3.6), p(13.4, a, dy + 3.6), CREAM, { night: 0.2 });
        // (on the court: a pair of doors to every fourth room, windows to the rest)
        k.place(Math.cos(m) * 13.27, dy, Math.sin(m) * 13.27, Math.atan2(-Math.cos(m), -Math.sin(m)), () => {
          if (i % 5 === 4) { k.quad([-0.95, 0, 0], [0.95, 0, 0], [0.95, 2.4, 0], [-0.95, 2.4, 0], "#6d8c96", { gloss: 0.8, night: 0.8 }); doorPair(k, 2.5, TIMBER); }
          else { k.quad([-0.85, 0.85, 0], [0.85, 0.85, 0], [0.85, 2.35, 0], [-0.85, 2.35, 0], "#7d9ba6", { gloss: 0.8, night: 0.8 }); k.lod(1); k.box(0, 0.75, 0.02, 1.9, 0.1, 0.16, TIMBER); k.box(0, 2.35, 0.02, 1.9, 0.1, 0.12, TIMBER); k.box(0, 0.85, 0.02, 0.07, 1.5, 0.08, TIMBER); }
          k.lod(0);
        });
        k.solid(Math.cos(m) * 16, Math.sin(m) * 16, 16 * TAU / N, 5, dy, dy + 3.2, -m + Math.PI / 2);
      }
      // the ring roof, tiled, its eave over the walk
      k.quad(p(20.4, b, dy + 3), p(20.4, a, dy + 3), p(16.6, a, dy + 4.9), p(16.6, b, dy + 4.9), i % 2 ? TILE : "#c26446");
      k.quad(p(13.1, a, dy + 3.5), p(13.1, b, dy + 3.5), p(16.6, b, dy + 4.9), p(16.6, a, dy + 4.9), i % 2 ? "#bd6042" : TILE);
      k.quad(p(20.4, a, dy + 2.88), p(20.4, b, dy + 2.88), p(13.1, b, dy + 2.95), p(13.1, a, dy + 2.95), "#8c6a4c", { night: 0.15 });
      k.quad(p(20.4, b, dy + 2.88), p(20.4, a, dy + 2.88), p(20.4, a, dy + 3), p(20.4, b, dy + 3), TIMBER);
      k.lod(1);
      const q = p(19.9, a, dy); k.box(q[0], dy, q[2], 0.18, 2.95, 0.18, TIMBER, { yaw: -a });
      k.lod(0);
    }
    // the court: its kiosk under a tiled hip, tables, two palms
    k.place(-1, dy, 0, 0.3, () => { k.lod(0); for (const [x, z] of [[-2.4, -2.4], [2.4, -2.4], [2.4, 2.4], [-2.4, 2.4]] as const) { k.box(x, 0, z, 0.25, 3, 0.25, TIMBER); k.solid(x, z, 0.3, 0.3, 0, 3); } hipRoof(k, 0, 0, 5, 5, 3, 1.8, 0.8, TILE); k.box(0, 0, 0, 2.6, 1.05, 2.6, "#8c5a3c"); k.solid(0, 0, 2.6, 2.6, 0, 1.05); });
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.5; if (Math.cos(a) < 0.75) k.place(Math.cos(a) * 8.8, dy, Math.sin(a) * 8.8, i, () => table(k, life, 4, "#8a5a38", "#efe6d2")); }
    for (let i = 0; i < 4; i++) { const a = 0.9 + i * 1.45; k.lampLight(life.lamps, Math.cos(a) * 11, dy + 3, Math.sin(a) * 11); k.lod(1); k.box(Math.cos(a) * 11, dy, Math.sin(a) * 11, 0.14, 2.8, 0.14, "#3b3f44"); k.box(Math.cos(a) * 11, dy + 2.8, Math.sin(a) * 11, 0.34, 0.45, 0.34, "#fff0cf", { night: 1 }); }
    hang(k, life, "enter", 14.5, 5.2, -2.2, 3, 1, dy);
  });
  P.disc(IX, IZ, 23);
  yield;
  // the bridge: three arches of warm stone over the water, from the island's gate to the shore: its walls end at the lake's
  // edge, and it opens on the promenade, which goes by before it
  k.patch(294, 144);
  k.place(294, 0, 144, 0, () => {
    const L = 11.2, x0 = -L / 2, W = 4.6, y1 = land.at(299.6, 144) + 0.09, n = 12, stone = "#d6b98a", N = 3;
    const top = (x: number) => { const t = (x - x0) / L; return dy + 0.015 + (y1 - dy - 0.015) * t + Math.sin(t * Math.PI) * 0.5; };
    k.lod(0);
    for (let i = 0; i < n; i++) {
      const a = x0 + L * i / n, b = x0 + L * (i + 1) / n;
      deck(k, c, [a, top(a), -W / 2], [a, top(a), W / 2], [b, top(b), W / 2], [b, top(b), -W / 2], "#cfb78f");
      // a side is the wall over its arches
      const span = L / N, soff = (x: number) => { const t = ((x - x0) % span + span) % span / span, r = Math.min(1, Math.abs(t - 0.5) / 0.4); return r >= 1 ? lw.y - 0.4 : lw.y + 0.15 + Math.sqrt(1 - r * r) * (dy - lw.y + 0.05); };
      for (const s of [-1, 1]) {
        for (let q = 0; q < 4; q++) { const u = a + (b - a) * q / 4, v = a + (b - a) * (q + 1) / 4; k.quad([u, Math.min(soff(u + 1e-3), top(u) - 0.15), s * W / 2], [v, Math.min(soff(v - 1e-3), top(v) - 0.15), s * W / 2], [v, top(v) + 0.95, s * W / 2], [u, top(u) + 0.95, s * W / 2], stone, { both: true }); }
        k.quad([a, top(a) + 0.95, s * W / 2 - 0.16], [a, top(a) + 0.95, s * W / 2 + 0.16], [b, top(b) + 0.95, s * W / 2 + 0.16], [b, top(b) + 0.95, s * W / 2 - 0.16], "#ecdcba", { both: true });
        k.solid((a + b) / 2, s * W / 2, L / n + 0.05, 0.3, Math.min(top(a), top(b)) - 0.6, Math.max(top(a), top(b)) + 0.95);
      }
    }
    for (const s of [-1, 1]) for (const x of [-L / 2 + 0.6, L / 2 - 0.3]) { k.box(x, top(x) - 0.2, s * W / 2, 0.55, 1.7, 0.55, stone); k.solid(x, s * W / 2, 0.55, 0.55, top(x) - 0.5, top(x) + 1.5); k.box(x, top(x) + 1.5, s * W / 2, 0.34, 0.45, 0.34, "#fff0cf", { night: 1 }); k.lampLight(life.lamps, x, top(x) + 1.7, s * W / 2); }
  });
  P.shape(rect(296, 144, 18, 9), 0.5);
  // on across the promenade, a paved way to the path round the park
  { const l: P2[] = [[304.2, 144], [316, 143.6], [336.4, 143.2]]; k.patch(320, 144); ribbon(k, land, l, 3.6, PLAZA, { lift: 0.052, border: "#a98f70" }); P.line(l, 5); }

  // ---- the gazebo on the water, the fountain ----------------------------------------------------------
  const gy = lw.y + lw.rim + 0.06;
  k.patch(191, 167);
  k.place(191, 0, 167, 0, () => {
    const O = ellipse(0, 0, 4.6, 4.6, 8, 0.39);
    k.lod(0);
    fill(k, O, gy, "#9a6a48", { walk: c });
    for (let i = 0; i < 8; i++) {
      const a = O[i]!, b = O[(i + 1) % 8]!, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as P2, L = Math.hypot(b[0] - a[0], b[1] - a[1]), west = m[0] < -3.4, yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      k.quad([a[0], lw.y - 0.3, a[1]], [b[0], lw.y - 0.3, b[1]], [b[0], gy, b[1]], [a[0], gy, a[1]], "#6d4a33", { both: true });
      k.box(a[0] * 0.95, gy, a[1] * 0.95, 0.18, 2.7, 0.18, TIMBER); k.solid(a[0] * 0.95, a[1] * 0.95, 0.2, 0.2, gy, gy + 2.7);
      k.tri([0, gy + 4.9, 0], [b[0] * 1.22, gy + 2.55, b[1] * 1.22], [a[0] * 1.22, gy + 2.55, a[1] * 1.22], i % 2 ? TILE : "#c05d41", { both: true });
      if (!west) k.place(m[0] * 0.95, gy, m[1] * 0.95, yaw, () => railing(k, L * 0.92, TIMBER, 1));
    }
    k.lampLight(life.lamps, 0, gy + 2.7, 0); k.box(0, gy + 2.55, 0, 0.4, 0.3, 0.4, "#fff0cf", { night: 1 });
    hang(k, life, "chat", 0, 0, 0, 3, 1.4, gy);
    // the boards out to it from the shore
    deck(k, c, [-10.5, gy, -1.1], [-10.5, gy, 1.1], [-4, gy, 1.1], [-4, gy, -1.1], "#8f6244");
    for (const s of [-1, 1]) k.place(-7, gy, s * 1.05, 0, () => railing(k, 6, TIMBER, 1));
  });
  k.patch(242, 219);
  k.place(242, lw.y, 219, 0, () => {
    const O = ellipse(0, 0, 15, 15, 8, 0.39);
    k.lod(0);
    for (let i = 0; i < 8; i++) {
      const a = O[i]!, b = O[(i + 1) % 8]!;
      k.beam(a[0], 0.12, a[1], b[0], 0.12, b[1], 0.3, "#aeb9b2");
      k.cyl(a[0], -0.2, a[1], 1.9, 0.5, "#b9c2bb", { seg: 8 }); jet(k, a[0], 0.3, a[1], 3.4);
    }
    k.cyl(0, -0.2, 0, 2.2, 0.55, "#b9c2bb", { seg: 10 });
    jet(k, 0, 0.35, 0, 11, 0.45);
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; jet(k, Math.cos(a) * 1.5, 0.33, Math.sin(a) * 1.5, 5); }
    k.lampLight(life.lamps, 0, 1.2, 0);
  });
  yield;

  // ---- benches and lamps by the lake, the timber bridge over its creek, the pergola -------------------------
  // (at the paving's outer edge; by the village, whose tables have that, along the water; none before the bridge or the south gate)
  const shore = offsetRing(lakeRing, 3.2), loop = [...shore.slice(2), ...shore.slice(0, 2)];
  for (const [i, q] of along(loop, 17).entries()) {
    if (Math.hypot(q.x - 301, q.z - 144) < 6 || Math.hypot(q.x - 178, q.z - 163) < 5 || Math.abs(q.x - 231) < 13 && q.z > 270) continue;
    let nx = Math.cos(q.a), nz = -Math.sin(q.a);
    if (polyDist(q.x + nx, q.z + nz, lakeRing) < polyDist(q.x - nx, q.z - nz, lakeRing)) { nx = -nx; nz = -nz; }
    const village = q.x > 166 && q.z < 126;
    let out = village ? -1.5 : i % 2 ? 1.9 : 2.35;
    if (!village) while (out < 9 && inPoly(q.x + nx * (out + 0.3), q.z + nz * (out + 0.3), PROM)) out += 0.3;
    const x = q.x + nx * out, z = q.z + nz * out;
    if (i % 2) put(x, z, Math.atan2(-nx, -nz), () => bench(k, life)); else put(x, z, q.a, () => twinLamp(k, life));
    P.disc(x, z, 1);
    if (i % 8 === 7) yield;
  }
  // two lamps at the south gate's sides
  for (const x of [213, 251]) put(x, 296, 0, () => twinLamp(k, life));
  put(165.5, 95.2, 0.45, () => {
    const L = 9, y0 = 0, n = 6, up = (x: number) => 0.55 * Math.sin((x / L + 0.5) * Math.PI);
    k.lod(0);
    for (let i = 0; i < n; i++) { const a = -L / 2 + L * i / n, b = -L / 2 + L * (i + 1) / n; deck(k, c, [-1.5, y0 + up(a), a], [-1.5, y0 + up(b), b], [1.5, y0 + up(b), b], [1.5, y0 + up(a), a], "#6a3423", { }); for (const s of [-1, 1]) { k.beam(s * 1.45, up(a) + 1, a, s * 1.45, up(b) + 1, b, 0.09, "#5a2a1c"); k.beam(s * 1.45, up(a) + 0.5, a, s * 1.45, up(b) + 0.5, b, 0.06, "#5a2a1c"); k.box(s * 1.45, up(a) - 0.3, a, 0.12, 1.35, 0.12, "#5a2a1c"); } }
    for (const s of [-1, 1]) k.solid(s * 1.45, 0, 0.12, L, 0, 1.5);
  });
  put(271.5, 256, 1.35, () => pergola(k, 15, 3.4, 2.9));
  P.shape(rect(271.5, 256, 17, 5, 1.35));
  // the two garden lakes' causeway, railed, and the little rock island with its pavilion
  for (const s of [-1, 1]) put(46 + s * 1.9, 60, Math.PI / 2 + 0.05, () => railing(k, 21, "#5a2a1c", 1));
  const pa = land.waters[1]!;
  k.patch(30, 48);
  k.place(30, pa.y, 48, 0, () => {
    k.lod(0);
    for (const [x, z, r] of [[-3, 1, 2.6], [1, -1, 3.1], [3.4, 2, 2.2], [0, 3, 2.4]] as const) k.ball(x, -0.4, z, r, "#c3b397", { seg: 7, from: 0, to: 0.6, squash: 0.6 });
    for (const [x, z] of [[-1.4, -1.2], [1.4, -1.2], [1.4, 1.2], [-1.4, 1.2]] as const) k.box(x, 1, z, 0.16, 2.6, 0.16, "#efe8d8");
    hipRoof(k, 0, 0, 3, 3, 3.5, 1.1, 0.5, TILE);
    k.solid(0, 0, 7, 6, 0, 1.2);
    jet(k, -9, 0, 9, 3.6);
  });
  yield;

  // ---- the spiral garden: its hill's low hedges, a ring of flowers, trees on top -------------------------------
  k.patch(103, 155);
  drape(k, land, ellipse(103, 155, 9, 9, 16), "#8a6f4c", 0.05, false);
  const r2 = rng(377);
  for (let i = 0; i < 26; i++) { const a = i / 26 * TAU, r = 29; if (i % 6 !== 5) put(103 + Math.cos(a) * r, 155 + Math.sin(a) * r, -a, () => { k.lod(1); k.box(0, 0, 0, 1.1, 0.5, 5.4, i % 2 ? "#5c7a3c" : "#668645", LEAF); k.place(0, 0.44, 0, 0, () => bed(k, 0.98, 5.1, 0.24, [["#a8476f", "#c4698f", "#5c7a3c"], ["#c08f3c", "#d3a951", "#668645"], ["#c3c8bc", "#aab59a", "#5c7a3c"]][i % 3]!, r2, 0)); }, 0); }
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, r = 5 + (i % 2) * 2.6; P.one(103 + Math.cos(a) * r, 155 + Math.sin(a) * r, i % 3 ? "garden" : "date", 5.5 + (i % 3), 0.3, 1.4); }
  // the crescent of seats beside it
  drape(k, land, [[133.5, 130], [131, 141], [132, 153], [137, 163], [143, 160.5], [147.5, 150], [148.4, 138], [146.5, 127], [140.5, 121.5]], SAND, 0.054);
  for (let i = 0; i < 6; i++) { const a = -0.7 + i * 0.28; put(146 - Math.cos(a) * 12, 143 + Math.sin(a) * 18, Math.PI / 2 - a * 0.6, () => block(k, life, 2.4, 0.7, "#d9cdb8")); }
  P.shape([[133.5, 130], [131, 141], [132, 153], [137, 163], [143, 160.5], [147.5, 150], [148.4, 138], [146.5, 127], [140.5, 121.5]]);
  yield;

  // ---- the big playground, by the lake --------------------------------------------------------------------
  const sandA: P2[] = [[152, 214], [150, 232], [152, 250], [162, 260], [172, 257], [184, 250], [190, 238], [190, 224], [185, 212], [174, 204.5], [162, 205]];
  k.patch(172, 230);
  drape(k, land, sandA, SAND, 0.056); drape(k, land, ellipse(157, 224, 5, 7.5, 14), "#9aa0a2", 0.075, false);
  ribbon(k, land, offsetRing(sandA, 0.2), 0.4, "#c9b48c", { closed: true, lift: 0.11, walk: false });
  const bright: [string, string, string][] = [["#c8402f", "#2f6fb5", "#e08a2c"], ["#2f8f5b", "#e0b52c", "#c8402f"]];
  put(174, 219, 0.5, () => playHouse(k, bright[0]!)); put(168, 243, -1.2, () => playHouse(k, bright[1]!));
  put(182, 233, 1.3, () => swings(k, "#2f6fb5")); put(163, 214, 0.4, () => swings(k, "#c8402f")); put(177, 246, 0.2, () => seesaw(k, "#e0b52c", "#c8402f")); put(160, 236, 2, () => seesaw(k, "#2f8f5b", "#2f6fb5"));
  put(155, 252, 0.7, () => { k.lod(0); k.ball(0, 0, 0, 4.2, "#f0efea", { seg: 10, from: 0, to: 0.5, squash: 0.75 }); k.solid(0, 0, 6, 6, 0, 3); });
  for (const [x, z] of [[168, 230], [180, 222], [158, 243]] as const) { const p = k.toWorld(x, at(x, z), z); life.hangouts.push({ kind: "stroll", what: "park", x: p.x, y: p.y, z: p.z, heading: 0, r: 7, room: 4 }); }
  P.shape(sandA, 1);
  // the red play train, on the lawn by the sand
  put(153, 266, 0.95, () => { k.lod(0); k.cyl(0, 1.0, 1.4, 0.75, 2.6, "#c33b2e", { axis: "z", seg: 10 }); k.box(0, 0.9, 0.3, 1.9, 2.3, 1.9, "#c33b2e"); k.box(0, 3.2, 0.3, 2.3, 0.16, 2.3, "#2b2b2d"); k.cyl(0, 1.7, 3.4, 0.22, 1.1, "#2b2b2d", { seg: 8, top: 0.34 }); k.box(0, 0.52, -1.6, 1.3, 0.3, 10.6, "#2b2b2d"); k.box(0, 1.75, -0.66, 1.2, 0.9, 0.04, "#22282b"); for (const s of [-1, 1]) k.box(s * 0.96, 2.05, 0.3, 0.04, 0.85, 1.2, "#22282b"); for (const q of [-3, -6]) { k.box(0, 1.8, q, 1.6, 0.02, 2.3, "#3a2f2a"); for (const u of [-0.7, 0.7]) k.box(0, 1.8, q + u, 1.7, 0.4, 0.12, "#f0e3c4"); k.box(0, 0.8, q, 1.9, 1, 2.6, q === -3 ? "#e0a32c" : "#2f6fb5"); } k.lod(1); for (const z of [3, 1.4, -0.2, -2.2, -3.9, -5.2, -6.9]) for (const s of [-1, 1]) k.cyl(s * 0.98 - (s < 0 ? 0.1 : 0), 0.42, z, 0.42, 0.1, "#26282a", { axis: "x", seg: 10 }); k.solid(0, -1.6, 2, 11, 0, 2.2); });
  P.shape(rect(153, 266, 4, 14, 0.95));
  yield;

  // ---- the maze and the north playground --------------------------------------------------------------------
  const maze = BLVD_MAZE.map(pts), gone = (x: number, z: number): boolean => maze.some(l => { for (let i = 0; i + 1 < l.length; i++) { const a = l[i]!, b = l[i + 1]!, ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1))); if (Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t) < 0.95) return true; } return false; });
  k.patch(148, -91);
  drape(k, land, offsetRing(ellipse(148, -91, 26, 16, 20, 0.42), 0), "#c9b28c", 0.05);
  // (each run of hedge between two gaps is one long box, clipped level: it's there from the air too)
  let hedges = 0, seen = 0;
  const done: P2[] = [];
  for (const l of maze) for (const s of [-1, 1]) for (let i = 0; i + 1 < l.length; i++) {
    const a = l[i]!, b = l[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 1.5)), nx = -(b[1] - a[1]) / (L || 1) * s * 1.35, nz = (b[0] - a[0]) / (L || 1) * s * 1.35;
    if (L < 0.8) continue;
    const at1 = (q: number): P2 => [a[0] + (b[0] - a[0]) * q / n + nx, a[1] + (b[1] - a[1]) * q / n + nz], mine: P2[] = [];
    let from = -1;
    for (let q = 0; q <= n; q++) {
      const [x, z] = at1(q + 0.5), good = q < n && !gone(x, z) && !done.some(([u, v]) => Math.hypot(u - x, v - z) < 0.75);
      if (++seen % 30 === 0) yield;
      if (good) { mine.push([x, z]); if (from < 0) from = q; continue; }
      if (from < 0) continue;
      const u = at1(from), v = at1(q), w = Math.hypot(v[0] - u[0], v[1] - u[1]) + 0.25;
      put((u[0] + v[0]) / 2, (u[1] + v[1]) / 2, Math.atan2(-(b[1] - a[1]), b[0] - a[0]), () => { k.lod(0); k.box(0, 0, 0, w, 1.72 + (hedges % 5) * 0.02, 0.75 - (hedges % 3) * 0.02, hedges % 3 ? "#4f7034" : "#5a7c3b", { grain: "leaf", sat: true }); k.solid(0, 0, w, 0.7, 0, 1.75); }, 0);
      hedges++; from = -1;
    }
    done.push(...mine);
  }
  P.shape(ellipse(148, -91, 28, 18, 16, 0.42));
  const sandB: P2[] = [[112, -66], [112, -54], [116, -44], [122, -38], [122, -26], [128, -18], [140, -20], [146, -32], [143, -44], [148, -54], [146, -64], [138, -71], [126, -72]];
  k.patch(130, -48);
  drape(k, land, sandB, SAND, 0.056);
  put(128, -60, 2.6, () => playHouse(k, ["#e08a2c", "#2f8f5b", "#2f6fb5"])); put(139, -58, 0.7, () => swings(k, "#c8402f")); put(133, -30, 1.8, () => playHouse(k, ["#2f6fb5", "#c8402f", "#e0b52c"])); put(126, -44, 0, () => seesaw(k, "#c8402f", "#2f6fb5"));
  put(120, -60, 0.4, () => shade(k, 7, 3.4, "#d9ccb0"));
  hang(k, life, "stroll", 130, -48, 0, 6, 14, at(130, -48));
  P.shape(sandB, 1);
  yield;

  // ---- the cricket oval --------------------------------------------------------------------------------------
  const oval = ellipse(-3, -70, 69.5, 69.5, 48);
  k.patch(-3, -70);
  yield* draping(k, land, oval, (x, z) => (Math.floor((x + 200) / 10) + Math.floor((z + 300) / 10)) % 2 ? "#4b8a40" : "#518f45", 0.05, false);
  yield;
  k.lod(0);
  ribbon(k, land, ellipse(-3, -70, 67.5, 67.5, 48), 0.35, "#f2f3ee", { closed: true, lift: 0.099, walk: false });
  ribbon(k, land, ellipse(-3, -70, 70, 70, 48), 1.1, "#cfc8b8", { closed: true, lift: 0.075 });
  drape(k, land, rect(-2, -72, 24, 12), "#c9825c", 0.072, false);
  drape(k, land, rect(-2, -72, 20.4, 3), "#d9b98c", 0.088, false);
  k.lod(1);
  for (const s of [-1, 1]) put(-2 + s * 10.06, -72, 0, () => { k.lod(1); for (const q of [-0.11, 0, 0.11]) k.box(0, 0, q, 0.04, 0.72, 0.04, "#e8d7ae"); });
  P.shape(oval, 3);
  // the stand on its east side, the sight screen, the pavilion
  k.patch(72, -72);
  { // (a round of steps from the rope up: the grandstand's curve is the oval's)
    const y = at(66, -72) - 0.1;
    bowl(k, c, -3, -70, y, 71.2, 7, 1.5, 0.42, -0.62, 0.5, "#d8cdb8", "#bfb39c", 16);
    P.shape([[54, -122], [66, -36], [66, -26], [90, -28], [92, -120], [70, -128]], 0.5);
    for (let i = 0; i < 12; i++) { const a = -0.5 + (i * 0.37) % 0.9, r = 71.4 + (i % 5) * 1.5, p = k.toWorld(-3 + Math.cos(a) * r, y + (i % 5 + 1) * 0.42, -70 + Math.sin(a) * r); life.hangouts.push({ kind: "sit", what: "park", x: p.x, y: p.y, z: p.z, heading: k.yaw + Math.atan2(-Math.cos(a), -Math.sin(a)), r: 0.6, room: 1 }); }
  }
  put(-79, -68, Math.PI / 2, () => { k.lod(0); k.box(0, -0.3, 0, 24, 5.3, 9, "#dfe9e6"); k.roof(0, 5, 0, 10.4, 1.6, 25, "#a3c9c6", { yaw: Math.PI / 2 }); k.quad([-11, 0.3, 4.56], [11, 0.3, 4.56], [11, 3.3, 4.56], [-11, 3.3, 4.56], "#7ea2ab", { gloss: 0.8, night: 0.4 }); paned(k, 22, 3.3, 4.6, "#4d5f60"); k.solid(0, 0, 24, 9, 0, 6); });
  P.shape(rect(-79, -68, 11, 26));
  put(-8, -150, 0, () => { k.lod(0); k.box(0, -0.3, 0, 22, 4.2, 9, "#f0ece2"); k.box(0, 3.9, 1.2, 23, 0.3, 12.4, "#e2dccd"); for (let i = -3; i <= 3; i++) k.box(i * 3.4, 0, 6.9, 0.25, 3.9, 0.25, "#f0ece2"); k.quad([-9.5, 0.6, 4.56], [9.5, 0.6, 4.56], [9.5, 3.1, 4.56], [-9.5, 3.1, 4.56], "#7ea2ab", { gloss: 0.8, night: 0.5 }); paned(k, 19, 3.1, 4.6, "#4a4f52", 0.14); k.box(0, 0, 5.8, 23, 0.14, 3, "#cbbda0"); k.solid(0, 0, 22, 9, 0, 4.2); hang(k, life, "chat", 3, 5.9, 0, 3, 1.2, 0.14); });
  P.shape(rect(-8, -148, 24, 14));
  for (const [x, z] of [[-60, -128], [56, -130], [64, -14], [-62, -10]] as const) { put(x, z, Math.atan2(-3 - x, -70 - z), () => floodMast(k, life, 20)); P.disc(x, z, 2); }
  yield;

  // ---- the open-air theatre and the round pond ------------------------------------------------------------------
  const sy = at(-143, -49);
  k.patch(-145, -40);
  bowl(k, c, -150, -62, at(-150, -30) - 0.1, 28, 12, 2.7, 0.33, 1.12, 2.68, "#ddd2ba", "#c6b99f", 16);
  yield;
  k.place(-143, sy, -48, 0, () => {
    k.lod(0);
    k.cyl(0, -0.5, 0, 12.4, 1, "#d8c9ab", { seg: 24 });
    k.solid(0, 0, 21, 14, -0.5, 0.5); k.solid(0, 0, 14, 21, -0.5, 0.5);
    // the white tent over the stage: two peaks, its skirt pulled down to six masts
    const rim: V3[] = [[-8, 4.2, 3], [-2, 5.2, 7], [6, 5.2, 6], [9, 4.2, 0], [5, 3.6, -6], [-5, 3.6, -6]], a: V3 = [-2.6, 8.4, 0], b: V3 = [3.4, 7.8, 0];
    for (let i = 0; i < 6; i++) { const p = rim[i]!, q = rim[(i + 1) % 6]!, t = i < 2 || i > 4 ? a : b; k.tri(t, p, q, "#f4f3ee", { both: true, night: 0.25 }); if (i === 1 || i === 4) k.tri(a, i === 1 ? q : p, b, "#eceae3", { both: true, night: 0.25 }); }
    for (const p of rim) { k.cyl(p[0], 0.5, p[2], 0.1, p[1] - 0.5, "#c9cdcf", { seg: 6 }); k.solid(p[0], p[2], 0.25, 0.25, 0.5, p[1]); }
    for (const p of [a, b]) k.cyl(p[0], 0.5, p[2], 0.14, p[1] - 0.4, "#c9cdcf", { seg: 6 });
    k.lampLight(life.lamps, 0, 6, 0);
    hang(k, life, "chat", 0, 2, 0, 3, 1.5, 0.5);
  });
  P.disc(-143, -48, 14); P.shape([[-122, -34], [-119, 2], [-150, 4], [-190, -8], [-212, -36], [-178, -48], [-160, -42]], 2);
  drape(k, land, [[-214, -36], [-196, -16], [-176, -2], [-150, 4], [-119, 2], [-119, 8], [-112, 16], [-150, -4], [-190, -27]], "#e4ded0", 0.05);
  k.patch(-130, -70);
  { const y = land.waters[3]!.y; jet(k, -130, y, -78, 7, 0.4); for (let i = 0; i < 5; i++) jet(k, -130 + Math.cos(i * TAU / 5) * 4, y, -78 + Math.sin(i * TAU / 5) * 4, 3); }
  const sandC: P2[] = [[-126, -120], [-123, -112], [-114, -107], [-106, -109], [-103, -118], [-109, -126], [-119, -127]];
  k.patch(-115, -117); drape(k, land, sandC, SAND, 0.055); P.shape(sandC, 1);
  put(-114, -118, 0.8, () => playHouse(k, ["#c8402f", "#e0b52c", "#2f6fb5"]));
  yield;

  // ---- the west end: pitches, courts, clubs ----------------------------------------------------------------------
  yield* football(k, land, -313.7, -189.5, -255.5, -102); yield;
  yield* football(k, land, -233.5, -174, -179.8, -77); yield;
  for (const [a, b, d, e] of [[-315.5, -191.5, -253.5, -100], [-235.5, -176, -178, -75]] as const) { fence(k, land, [[a, b], [a, e], [d, e], [d, b + 12]], 4.5); fence(k, land, [[a, b], [d - 8, b]], 4.5); P.shape([[a, b], [a, e], [d, e], [d, b]], 1); for (const [x, z] of [[a - 1, b + 14], [d + 1.2, b + 14], [a - 1, e - 14], [d + 1.2, e - 14]] as const) put(x, z, Math.atan2((a + d) / 2 - x, (b + e) / 2 - z), () => floodMast(k, life, 15)); yield; }
  k.patch(-158, -146);
  drape(k, land, rect(-158.5, -146.5, 35, 31), "#5f86a6", 0.05); drape(k, land, rect(-158.5, -146.5, 28, 15), "#3f6f9a", 0.068, false);
  markings(k, land, [[...rect(-158.5, -146.5, 28, 15), rect(-158.5, -146.5, 28, 15)[0]!], [[-158.5, -154], [-158.5, -139]], [...ellipse(-158.5, -146.5, 1.8, 1.8, 14), [-156.7, -146.5]]], "#f0f3f4", 0.12, 0.085);
  for (const s of [-1, 1]) put(-158.5 + s * 14.8, -146.5, -s * Math.PI / 2, () => { k.lod(1); k.cyl(0, 0, 0, 0.12, 3.2, "#5a6064", { seg: 6 }); k.beam(0, 3, 0, 0, 3.3, 1.1, 0.1, "#5a6064"); k.box(0, 2.9, 1.15, 1.8, 1.1, 0.06, "#f3f3ef"); k.cyl(0, 3.05, 1.45, 0.24, 0.05, "#d9632b", { seg: 8, caps: false }); k.solid(0, 0, 0.3, 0.3, 0, 3.2); });
  P.shape(rect(-158.5, -146.5, 35, 31), 1);
  for (const [x, z, w, d] of [[-291.4, -72, 9.4, 26], [-268.6, -73, 24, 12]] as const) { k.patch(x, z); drape(k, land, rect(x, z, w + 4, d + 4), "#a8b98a", 0.05); drape(k, land, rect(x, z, Math.min(w, 24), Math.min(d, 24)), "#7fa27a", 0.066, false); k.lod(1); markings(k, land, [[...rect(x, z, w - 3, d - 3), rect(x, z, w - 3, d - 3)[0]!]]); put(x, z, w > d ? Math.PI / 2 : 0, () => { k.lod(1); k.box(0, 0, 0, Math.min(w, d), 0.95, 0.05, "#e9ece6"); k.solid(0, 0, Math.min(w, d), 0.1, 0, 0.95); }); P.shape(rect(x, z, w + 4, d + 4), 1); }
  yield;
  // the health club: two white wings round its blue-roofed court
  put(-368, -92, 0.05, () => { k.lod(0); k.box(0, -0.3, 0, 31, 8.6, 25, "#e9e6dd"); k.box(0, 8.3, 0, 27, 2.8, 14, "#d5d2c9"); for (const h of [1.2, 4.6]) k.box(0, h, 0, 31.2, 2.1, 25.2, "#7391a0", { gloss: 0.7, night: 0.5 }); k.lod(1); for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) k.box(i * 3.6, 0, s * 12.7, 0.4, 8.3, 0.4, "#f2efe6", { sat: true }); k.solid(0, 0, 31, 25.8, 0, 8.3); });
  put(-364, -64, 0.05, () => { k.lod(0); k.box(0, -0.3, 0, 32, 7, 27, "#dedbd2"); k.box(0, 6.7, 0, 24, 0.5, 17, "#3466c4", { gloss: 0.5 }); for (const s of [-1, 1]) k.box(0, 6.7, s * 11.6, 32, 1.2, 2.5, "#eceae2"); k.solid(0, 0, 32, 27, 0, 7.2); hang(k, life, "enter", 17, 0, -Math.PI / 2, 3); k.box(16.1, 0.2, 0, 0.2, 5.4, 14, "#6f97a6", { gloss: 0.8, night: 0.6 }); k.place(0, 0, 0, Math.PI / 2, () => paned(k, 14, 5.4, 16.24, "#4a5257", 0.05)); });
  put(-364, -41, 0.05, () => { k.lod(0); k.box(0, -0.3, 0, 27, 6.6, 17, "#e9e6dd"); k.box(0, 1.3, 0, 27.2, 2, 17.2, "#7391a0", { gloss: 0.7, night: 0.5 }); k.solid(0, 0, 27, 17, 0, 6.3); });
  P.shape([[-386, -108], [-386, -30], [-348, -30], [-348, -108]], 2);
  yield;
  // the bowling and squash hall, under its curved wing
  put(-222, -212, -0.09, () => {
    k.lod(0);
    k.box(0, -0.4, 0, 54, 10.4, 27, "#d9d6cd"); k.box(0, 10, 3, 54.6, 0.5, 21, "#b9bbb8"); k.box(0, 10, 15.6, 54.6, 0.6, 5.4, "#f2f1ec");
    k.quad([-25, 0.4, 13.56], [25, 0.4, 13.56], [25, 6.2, 13.56], [-25, 6.2, 13.56], "#6c8b99", { gloss: 0.8, night: 0.55 }); paned(k, 50, 6.2, 13.6, "#50585c", 0.1, [-13.2, 0, 13.2]);
    for (let i = 0; i < 12; i++) { k.box(-24.2 + i * 4.4, 0, 17.6, 0.45, 10, 0.45, "#f2f1ec", { sat: true }); k.solid(-24.2 + i * 4.4, 17.6, 0.5, 0.5, 0, 10); }
    k.solid(0, 0, 54, 27, 0, 10);
    // the wing: a curved front behind the hall, its white roof edge
    const N = 14, R = 40, p = (a: number, r: number, y: number): V3 => [Math.sin(a) * r, y, 16 - Math.cos(a) * r];
    for (let i = 0; i < N; i++) {
      const a = -1.02 + 2.04 * i / N, b = -1.02 + 2.04 * (i + 1) / N, m = (a + b) / 2;
      k.quad(p(b, R, -0.4), p(a, R, -0.4), p(a, R, 8.4), p(b, R, 8.4), i % 2 ? "#5f7d8c" : "#54707e", { gloss: 0.75, night: 0.45 });
      k.quad(p(b, R + 2.4, 8.4), p(a, R + 2.4, 8.4), p(a, R + 2.4, 9.5), p(b, R + 2.4, 9.5), "#f2f1ec");
      k.quad(p(a, R + 2.4, 9.5), p(a, 27, 9.5), p(b, 27, 9.5), p(b, R + 2.4, 9.5), "#a9aeae", { both: true });
      k.quad(p(a, R + 2.4, 8.4), p(b, R + 2.4, 8.4), p(b, R, 8.4), p(a, R, 8.4), "#e4e2da", { both: true });
      k.solid(Math.sin(m) * 34, 16 - Math.cos(m) * 34, R * 2.04 / N + 0.4, 12, 0, 9.5, -m);
    }
  });
  P.shape([[-270, -196], [-190, -190], [-188, -240], [-215, -256], [-250, -248], [-272, -220]], 2);
  for (const [z, d] of [[-150, 28], [-116, 22]] as const) { put(-328.5, z, 0, () => { k.lod(0); k.box(0, -0.3, 0, 11, 5, d, "#e4ebe8"); k.box(0, 4.7, 0, 12.4, 0.4, d + 1.4, "#9cc7c5"); k.box(5.55, 0.7, 0, 0.1, 2.4, d * 0.8, "#7ea2ab", { gloss: 0.8, night: 0.5 }); k.solid(0, 0, 11, d, 0, 5); }); P.shape(rect(-328.5, z, 12, d + 2)); }
  yield;

  // ---- the south-west gardens and the entrance ---------------------------------------------------------------------
  k.patch(-10, 130);
  drape(k, land, [[-1, 77], [5, 100], [3.5, 135], [7, 172], [14, 188], [22, 186], [16, 160], [11, 130], [11, 98], [10, 80]], "#c79c78", 0.062);
  for (const [x, z, r, a] of [[-35, 118, 6, 0.4], [-14, 126, 7, 0.1], [-13, 138, 5, 0.6], [-6, 150, 3, 1.2]] as const) { drape(k, land, rect(x, z, r * 1.7, r * 1.7, a), "#c79c78", 0.068 + r * 0.001); put(x, z, a, () => { k.lod(1); k.box(0, 0, 0, 2.6, 0.55, 2.6, "#d9cdb8"); k.box(0, 0.55, 0, 2.2, 0.5, 2.2, "#5f7d3f", LEAF); k.solid(0, 0, 2.6, 2.6, 0, 0.6); }); put(x + r * 0.62, z, a - Math.PI / 2, () => bench(k, life)); P.disc(x, z, r * 1.2); }
  put(-10, 167, 0.5, () => { k.lod(0); k.box(0, -0.3, 0, 13, 4.3, 11, "#c9c4b6"); k.box(0, 4, 0, 13.6, 0.3, 11.6, "#e6e0d2"); k.box(0, 4.3, -1, 6, 1.3, 4, "#d8d6cf"); k.quad([-3, 0.1, 5.56], [3, 0.1, 5.56], [3, 2.7, 5.56], [-3, 2.7, 5.56], "#7ea2ab", { gloss: 0.8, night: 0.6 }); paned(k, 6, 2.7, 5.6, "#4a4f52"); k.solid(0, 0, 13, 11, 0, 4.3); });
  P.shape(rect(-10, 167, 15, 13, 0.5)); P.shape([[-1, 77], [5, 100], [3.5, 135], [7, 172], [14, 188], [22, 186], [16, 160], [11, 130], [11, 98], [10, 80]], 0.4);
  // the pale pavilion at the south walk, the flags and the name at the lake's south gate
  put(119, 252, 0.7, () => { k.lod(0); k.box(0, -0.3, 0, 15, 4.3, 8, "#dfe9e6"); k.roof(0, 4, 0, 9.4, 1.6, 16.4, "#a3c9c6", { yaw: Math.PI / 2 }); k.quad([-6, 0.2, 4.06], [6, 0.2, 4.06], [6, 2.9, 4.06], [-6, 2.9, 4.06], "#7ea2ab", { gloss: 0.8, night: 0.6 }); paned(k, 12, 2.9, 4.1, "#4d5f60"); k.solid(0, 0, 15, 8, 0, 4.4); hang(k, life, "queue", 0, 4.6, Math.PI, 3); });
  P.shape(rect(119, 252, 16, 11, 0.7));
  k.patch(230, 305);
  drape(k, land, [[198, 292], [214, 317], [236, 322], [256, 300], [259, 280], [250, 283.6], [236, 288], [222, 287]], (x, z) => (Math.floor(x / 8) + Math.floor(z / 8)) % 2 ? "#cda781" : "#d6b492", 0.058);
  put(231, 312, 0, () => { k.lod(0); k.box(0, 0, 0, 9, 1.1, 0.9, "#e2d4b8"); k.sign(0, 0.18, 0.47, 7.6, 0.8, { ar: "حديقة البوليفارد", en: "BOULEVARD PARK", style: "shop", bg: "#e2d4b8", fg: "#5a3a22" }, { night: 0.5, yaw: 0 }); k.sign(0, 0.18, -0.47, 7.6, 0.8, { ar: "حديقة البوليفارد", en: "BOULEVARD PARK", style: "shop", bg: "#e2d4b8", fg: "#5a3a22" }, { night: 0.5, yaw: Math.PI }); k.solid(0, 0, 9, 0.9, 0, 1.1); });
  for (const s of [-1, 0, 1]) put(231 + s * 7, 316.5, 0, () => flagPole(k, 9));
  P.shape([[198, 292], [214, 317], [236, 322], [256, 300], [259, 280], [236, 288]], -3);
  yield;

  // ---- lamps along the paths, people about, planting -------------------------------------------------------------------
  let lit = 0;
  for (const [i, w] of ways.entries()) {
    for (const q of along(rounded(w), 32, i % 2 ? 2.3 : -2.3, 12)) if (land.inside(q.x, q.z) > 2 && P.ok(q.x, q.z, 0.2) && Math.hypot(q.x - 231, q.z - 292) > 17 && ++lit < 72) { put(q.x, q.z, q.a, () => twinLamp(k, life, 4.2)); P.disc(q.x, q.z, 0.8); if (lit % 10 === 0) yield; }
  }
  for (const [x, z, r] of [[90, 78, 10], [55, 100, 8], [-20, 20, 10], [150, 172, 8], [-90, -20, 9], [20, -160, 8], [95, -30, 8], [330, 110, 10], [40, 170, 9]] as const) hang(k, life, "stroll", x, z, 0, 4, r, at(x, z));
  yield;
  // the lawns left open
  for (const [x, z, r] of [[88, 88, 22], [120, 195, 13], [103, 155, 30], [60, 78, 10], [20, 20, 11]] as const) P.disc(x, z, r);
  // palms along the promenade and round the village, then the wood
  yield* P.row(offsetRing(lakeRing, 8.2).filter(([x, z]) => !(x > 168 && z < 78)), 11, "date", 7.5);
  yield* P.row([[262, 30], [300, 52], [340, 76], [374, 96]], 12, "date", 7);
  yield* P.row([[172, 296], [150, 280], [122, 258], [90, 232], [55, 200]], 13, "date", 7);
  yield* P.row(ways[0]!, 14, "garden", 6);
  yield* P.wood(110, 7.5, ["shade", "tamarisk", "garden", "shade"], [5.5, 8.5], [[-180, -190], [-104, -194], [-28, -166], [60, -156], [176, -102], [170, 0], [60, 40], [-40, 60], [-250, -56], [-250, -70], [-170, -72]]);
  yield* P.wood(86, 6.5, ["garden", "shade", "date"], [5, 8], [[10, 76], [18, 186], [60, 200], [140, 266], [200, 300], [256, 296], [200, 200], [150, 120], [150, 20], [60, 20]]);
  yield* P.wood(44, 6.5, ["shade", "garden", "date"], [5, 7.5], [[300, 52], [308, 200], [362, 148], [378, 96]]);
  yield* P.wood(62, 7, ["tamarisk", "shade", "garden"], [6, 9], [[-416, -88], [-416, -46], [-262, -60], [-240, -80], [-240, -200], [-262, -248], [-322, -198], [-345, -168]]);
  // the park's little buggy, left by a path
  put(150, 186, 1.2, () => { k.lod(1); k.box(0, 0.35, 0, 1.2, 0.5, 2.4, "#e9e7df"); k.box(0, 1.85, 0, 1.3, 0.08, 2.1, "#e9e7df"); for (const [x, z] of [[-0.5, -0.9], [0.5, -0.9], [0.5, 0.9], [-0.5, 0.9]] as const) { k.box(x, 0.85, z, 0.05, 1, 0.05, "#444"); k.cyl(x - 0.08, 0.24, z, 0.24, 0.16, "#26282a", { axis: "x", seg: 8 }); } k.box(0, 0.85, -0.3, 1.1, 0.16, 0.5, "#2f4a3c"); k.solid(0, 0, 1.3, 2.4, 0, 1.9); });
}
