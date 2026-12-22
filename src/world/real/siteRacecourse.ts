/**
 * The Hunting and Equestrian Club's racecourse beside Murouj, and the Sahara golf course inside its
 * loop (Peter Harradine's, 2005: eighteen holes of grass, 6,700 yards, floodlit): the brown earth
 * track, its harrowed stripes and white running rails, the start's straight up along Murouj's walk;
 * the fairways as islands of green in the sand, their bunkers and flags, two long lakes, beds of
 * scrub, the three water tanks. Its shape is drawn by eye from the satellite picture (the map has
 * only the track's edges); how the ground rolls isn't known, so it lies nearly flat.
 */
import { rng, type Kit } from "../kit/Kit";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { hang } from "./siteBuildersExtra";
import { along, aside, clump, drape, draping, ellipse, jet, Land, offsetRing, Planting, polyDist, ribbon, rounded, water } from "./parkLand";
import { floodMast } from "./parkProps";
import { lawnTint } from "./siteBoulevard";
import { solidWall } from "./siteShaheed2";
import { RACE_EDGE } from "./siteParksData";

type Gen = Generator<void, void, unknown>;
const SAND = "#d9c39a", EARTH = "#a97c50", TURF = ["#5f8a3e", "#688f42", "#587f3a", "#739746"];

/** the track's inner rail */
const INNER: P2[] = [[96, 475], [89, 631], [89, 734], [93, 812], [111, 859], [143, 890], [184, 913], [236, 918], [273, 913], [309, 895], [361, 859], [424, 812], [497, 778], [538, 755], [574, 724], [592, 677], [595, 620], [585, 569], [559, 517], [528, 460], [497, 408], [455, 330], [434, 295], [393, 227], [351, 155], [309, 93], [278, 62], [247, 49], [226, 46], [184, 51], [153, 67], [127, 88], [106, 116], [99, 145], [97, 196]];

/** the fairways and greens, each a lawn in the sand */
const LAWNS: P2[][] = [
  [[114, 227], [106, 300], [97, 320], [101, 429], [132, 438], [150, 424], [153, 377], [135, 330], [126, 310], [122, 269], [158, 253], [166, 227], [169, 196], [164, 145], [174, 113], [189, 111], [179, 62], [150, 72], [119, 100], [106, 129]],
  [[210, 129], [231, 145], [247, 186], [257, 227], [278, 269], [278, 315], [288, 330], [304, 372], [327, 389], [361, 377], [354, 351], [340, 330], [322, 295], [312, 258], [304, 217], [283, 176], [283, 145], [273, 108], [252, 77], [242, 51], [200, 72], [184, 63], [194, 111]],
  [[179, 212], [189, 227], [210, 233], [226, 240], [239, 240], [243, 217], [229, 207], [226, 181], [210, 169], [195, 176], [187, 196]],
  [[163, 310], [156, 351], [158, 382], [183, 387], [184, 418], [158, 449], [150, 475], [153, 512], [161, 527], [179, 536], [195, 535], [221, 542], [257, 538], [278, 522], [273, 473], [252, 478], [216, 481], [217, 455], [229, 418], [236, 336], [236, 315], [243, 279], [239, 252], [210, 274]],
  [[335, 238], [346, 279], [348, 330], [367, 346], [385, 367], [382, 403], [393, 416], [419, 418], [442, 403], [439, 372], [424, 330], [421, 321], [419, 279], [403, 253], [372, 238], [367, 212], [356, 191], [340, 189], [327, 196]],
  [[260, 455], [277, 468], [309, 444], [312, 413], [299, 398], [278, 400], [257, 426]],
  [[96, 685], [111, 694], [132, 688], [145, 677], [135, 657], [144, 637], [201, 610], [210, 593], [247, 590], [249, 569], [236, 559], [200, 569], [148, 589], [117, 615], [93, 646]],
  [[179, 677], [197, 697], [224, 694], [234, 676], [256, 676], [281, 670], [296, 649], [314, 647], [331, 657], [351, 647], [411, 636], [411, 626], [393, 629], [361, 621], [342, 625], [318, 606], [296, 608], [279, 621], [252, 632], [200, 659]],
  [[340, 551], [359, 568], [388, 573], [414, 590], [424, 584], [403, 548], [382, 530], [361, 530], [336, 548]],
  [[422, 644], [422, 657], [414, 677], [445, 690], [471, 683], [489, 662], [481, 641], [445, 626], [420, 626]],
  [[471, 517], [492, 563], [494, 610], [502, 651], [518, 693], [512, 719], [528, 739], [554, 742], [544, 695], [579, 698], [579, 672], [564, 631], [559, 589], [549, 569], [533, 538], [520, 517], [518, 481], [481, 475], [452, 486]],
  [[92, 786], [98, 822], [117, 853], [148, 859], [163, 843], [200, 838], [242, 825], [278, 840], [393, 817], [416, 809], [413, 781], [372, 778], [309, 786], [252, 789], [179, 796], [184, 776], [252, 765], [299, 758], [340, 734], [372, 732], [403, 739], [416, 734], [413, 683], [393, 678], [351, 689], [325, 702], [288, 707], [247, 733], [200, 737], [153, 737], [101, 739], [92, 755]],
  [[150, 884], [189, 905], [221, 905], [262, 897], [309, 890], [327, 877], [320, 859], [299, 848], [252, 856], [184, 869], [158, 866], [127, 866]],
];

/** the two lakes between them */
const LAKES: P2[][] = [
  [[154, 669], [172, 669], [198, 648], [225, 633], [251, 623], [276, 613], [293, 600], [320, 598], [340, 616], [362, 613], [393, 621], [408, 616], [407, 597], [387, 582], [354, 576], [334, 560], [320, 564], [300, 560], [279, 571], [257, 602], [236, 600], [213, 601], [202, 617], [156, 642], [148, 654]],
  [[207, 722], [221, 727], [240, 722], [261, 704], [287, 699], [319, 693], [340, 680], [371, 680], [386, 670], [411, 658], [414, 648], [404, 644], [393, 654], [352, 656], [330, 666], [314, 656], [301, 658], [285, 677], [259, 683], [238, 685], [228, 703], [202, 705]],
];

/** the bunkers: x, z, half lengths */
const BUNKERS: [number, number, number, number][] = [[166, 111, 6, 4], [131, 133, 4, 6], [238, 111, 8, 4], [188, 209, 3, 6], [221, 204, 3, 5], [152, 260, 2, 4], [387, 274, 6, 7], [317, 310, 4, 7], [361, 300, 4, 6], [156, 359, 5, 7], [184, 346, 8, 9], [123, 356, 3, 4], [175, 486, 10, 5], [200, 488, 2, 5], [259, 440, 4, 6], [290, 444, 6, 4], [413, 369, 5, 10], [370, 545, 7, 4], [106, 654, 6, 6], [131, 659, 2, 6], [445, 646, 6, 5], [538, 589, 5, 4], [544, 607, 4, 4], [541, 659, 5, 8], [148, 786, 6, 7], [161, 833, 8, 5], [288, 864, 9, 5], [247, 890, 14, 4], [278, 892, 5, 4]];

/** the holes' flags */
const FLAGS: P2[] = [[158, 93], [229, 93], [208, 214], [109, 506], [283, 429], [411, 387], [359, 563], [106, 672], [460, 664], [557, 677], [127, 815], [288, 877], [174, 512]];

/** the beds of scrub planted in the sand: x, z, half lengths */
const SCRUB: [number, number, number, number][] = [[106, 217, 4, 21], [106, 274, 4, 23], [223, 152, 14, 6], [288, 134, 7, 8], [304, 191, 9, 11], [351, 170, 7, 10], [374, 220, 7, 6], [132, 88, 26, 4], [210, 56, 26, 5], [158, 447, 11, 18], [145, 543, 14, 31], [169, 724, 23, 9], [413, 444, 23, 28], [499, 465, 12, 10], [476, 553, 18, 28], [413, 548, 9, 9], [549, 553, 15, 16], [576, 631, 10, 26], [486, 677, 23, 16], [481, 755, 26, 15], [416, 828, 29, 11], [226, 848, 15, 9], [132, 610, 13, 11], [406, 690, 13, 5]];

/** a running rail: white, one bar on slim posts, low enough to jump, too high to step */
function* rail(k: Kit, land: Land, line: readonly P2[]): Gen {
  const q = along(line, 7, 0, 0);
  for (let i = 0; i + 1 < q.length; i++) {
    const a = q[i]!, b = q[i + 1]!, ya = land.at(a.x, a.z), yb = land.at(b.x, b.z);
    k.patch(a.x, a.z);
    k.lod(1);
    k.box(a.x, ya - 0.2, a.z, 0.08, 1.25, 0.08, "#f4f4ef", { yaw: a.a });
    for (const [h, t] of [[1.08, 0.07], [0.62, 0.03]] as const) k.quad([a.x, ya + h - t, a.z], [b.x, yb + h - t, b.z], [b.x, yb + h + t, b.z], [a.x, ya + h + t, a.z], "#f6f6f2", { both: true });
    solidWall(k, [a.x, a.z], [b.x, b.z], Math.min(ya, yb), Math.min(ya, yb) + 1.12, 0.12);
    if (i % 24 === 23) yield;
  }
}

export function* racecourse(k: Kit, c: SiteCtx): Gen {
  const life = c.life, land = new Land(c, { edge: RACE_EDGE, cell: 14, waters: LAKES.map(ring => ({ ring, flat: 5, slope: 0.03 })) });
  yield* land.make();
  const at = (x: number, z: number) => land.at(x, z), P = new Planting(k, land, 2005);
  // where its floodlights stand (it's played, and raced, at night): along the fairways' edges, and the track's inner side,
  // clear of the lawns, the lakes, the scrub, the tanks. Chosen before anything's drawn: the ground is drawn lit by them
  for (const l of LAWNS) P.shape(l, 1);
  for (const w of land.waters) P.shape(w.ring, 3);
  for (const x of [257, 268.5, 281]) P.disc(x, 354, 6.5);
  yield;
  const masts: [number, number, number][] = [], stand = (x: number, z: number, yaw: number): void => {
    if (masts.length > 37 || masts.some(m => Math.hypot(m[0] - x, m[1] - z) < 60) || !P.ok(x, z, 0.5) || SCRUB.some(([u, v, a, b]) => Math.hypot((x - u) / (a + 1.5), (z - v) / (b + 1.5)) < 1)) return;
    masts.push([x, z, yaw]); P.disc(x, z, 1.5);
  };
  for (const [i, l] of LAWNS.entries()) { for (const q of along([...offsetRing(l, 3.2), offsetRing(l, 3.2)[0]!], 34)) stand(q.x, q.z, q.a - Math.PI / 2); if (i % 2) yield; }
  for (const q of along([...offsetRing(INNER, -4), offsetRing(INNER, -4)[0]!], 70)) stand(q.x, q.z, q.a + Math.PI / 2);
  // how much of their light falls on a point (0 … 1): each a wide pool, two or three of them over most of the grass
  const glow = (x: number, z: number): number => { let g = 0.1; for (const [u, v] of masts) { const d = ((x - u) ** 2 + (z - v) ** 2) / (82 * 82); if (d < 1) g += 0.85 * (1 - d) * (1 - d); } return Math.min(1, g); };
  yield;
  yield* land.draw(k, lawnTint([SAND, "#d3bc92", "#dec9a2"], 2), "sand", (x, z) => 0.55 * glow(x, z));
  const put = (x: number, z: number, yaw: number, fn: () => void, up = 0.05): void => { k.patch(x, z); k.place(x, at(x, z) + up, z, yaw, fn); };

  // ---- the track: brown earth between its rails, harrowed in long stripes ---------------------------------------------
  // (drawn as what's between the outline and the inner rail: a strip from each length of the rail out to the edge)
  const inner = rounded(INNER, true), n = inner.length, mid = (i: number): [P2, P2, number] => {
    const a = inner[(i + n - 1) % n]!, b = inner[(i + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]), o: P2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    return [inner[i]!, o, 29];
  };
  const out: P2[] = Array.from({ length: n }, (_, i) => { const [p, o, w] = mid(i); let t = w; while (t > 6 && land.inside(p[0] + o[0] * t, p[1] + o[1] * t) < 1.2) t -= 0.5; return [p[0] + o[0] * t, p[1] + o[1] * t]; });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, f = (p: P2, q: P2, t: number): P2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], L = Math.hypot(inner[i]![0] - inner[j]![0], inner[i]![1] - inner[j]![1]), m = Math.max(1, Math.round(L / 14));
    for (let e = 0; e < m; e++) {
      const a = f(inner[i]!, inner[j]!, e / m), b = f(inner[i]!, inner[j]!, (e + 1) / m), d = f(out[i]!, out[j]!, (e + 1) / m), g = f(out[i]!, out[j]!, e / m);
      const lights = 0.7 * glow((a[0] + g[0]) / 2, (a[1] + g[1]) / 2);
      k.patch(a[0], a[1]); k.lod(0);
      for (const [s, t, col] of [[0.02, 0.2, "#b38658"], [0.2, 0.36, "#a3754a"], [0.36, 0.52, "#b78b5d"], [0.52, 0.7, "#a87b4f"], [0.7, 0.86, "#b18457"], [0.86, 1, "#9f7248"]] as const) {
        const q = [f(a, g, s), f(b, d, s), f(b, d, t), f(a, g, t)].map(p => [p[0], at(p[0], p[1]) + 0.06, p[1]] as [number, number, number]);
        k.quad(q[3]!, q[2]!, q[1]!, q[0]!, col, { grain: "sand", night: lights });
      }
    }
    if (i % 5 === 4) yield;
  }
  // the straights that run into it: the start's, up beside Murouj, and the two short ones at the south
  for (const [l, w] of [[[[90, -258], [89, -200], [87.5, -100], [86, 0], [84.5, 60], [83, 118]], 18], [[[630, 632], [655, 680], [684, 728]], 17], [[[72, 852], [50, 842], [33, 838]], 14]] as [P2[], number][]) {
    k.patch(l[0]![0], l[0]![1]); ribbon(k, land, l, w, EARTH, { lift: 0.085, grain: "sand" });
    for (const s of [-0.28, 0.02, 0.3]) ribbon(k, land, aside(l, s * w), w * 0.12, "#b78b5d", { lift: 0.1, grain: "sand" });
    yield;
  }
  yield* rail(k, land, [...INNER, INNER[0]!]);
  // (the outer rail; it's open to the start's straight, where Murouj's own rail runs, and to the two short ones)
  const off = offsetRing(RACE_EDGE, -0.9), run: P2[][] = [[]];
  for (const [x, z] of off) { if ((x < 78 && z > -250 && z < 345) || (x > 628 && z > 655) || x < 44) run.push([]); else run[run.length - 1]!.push([x, z]); }
  for (const r of run) if (r.length > 1) yield* rail(k, land, r);

  // ---- the course: lawns in the sand, water, bunkers, flags --------------------------------------------------------------
  for (const [i, l] of LAWNS.entries()) { const r = rounded(l, true); k.patch(r[0]![0], r[0]![1]); yield* draping(k, land, r, lawnTint(TURF, i), 0.05 + (i % 3) * 0.004, false, glow); yield; }
  for (const w of land.waters) { yield* water(k, land, w, { shore: "#e4d6b4", wide: 0.8 }); yield; }
  for (const [x, z, h] of [[232, 671, 1.6], [298, 660, 1.4], [366, 655, 1.4]] as const) { const w = land.waters[1]!; if (polyDist(x, z, w.ring) < -2) { k.patch(x, z); k.lod(1); jet(k, x, w.y, z, h, 0.3); } }
  for (const [i, [x, z, a, b]] of BUNKERS.entries()) {
    k.patch(x, z); drape(k, land, ellipse(x, z, a, b, 10, i), "#e9dab6", 0.075, false, (u, v) => 0.65 * glow(u, v));
    k.lod(1); ribbon(k, land, ellipse(x, z, a + 0.3, b + 0.3, 10, i), 0.5, "#4f7434", { closed: true, lift: 0.09, walk: false });
    if (i % 4 === 3) yield;
  }
  for (const [i, [x, z]] of FLAGS.entries()) {
    k.patch(x, z); drape(k, land, ellipse(x, z, 9, 7.5, 12, i), "#7da352", 0.07, false, glow);
    put(x, z, i * 1.3, () => { k.lod(1); k.cyl(0, 0, 0, 0.02, 2.3, "#f5f5f0", { seg: 4, caps: false }); k.tri([0.02, 2.28, 0], [0.62, 2.05, 0.04], [0.02, 1.82, 0], i % 2 ? "#d23a2c" : "#e8c33a", { both: true }); }, 0.07);
    if (i % 3 === 0) hang(k, life, "chat", x + 2.5, z + 1.5, i * 1.3, 3, 1.2, at(x, z) + 0.07);
    if (i % 5 === 4) yield;
  }
  // the scrub in its beds, rows of it; the palms and thorn trees by the water and between the fairways
  const q = rng(2005);
  for (const [i, [x, z, a, b]] of SCRUB.entries()) {
    const m = Math.min(26, Math.round(a * b / 11));
    k.patch(x, z); k.lod(1);
    for (let j = 0; j < m; j++) { const u = x + (q() * 2 - 1) * a, v = z + (q() * 2 - 1) * b * (1 - 0.3 * Math.abs((u - x) / a)), s = 0.7 + q() * 0.7; if (P.ok(u, v, 0.6)) clump(k, u, at(u, v), v, s, 0.6 + q() * 0.7, "#5b6a35", "#74803f"); }
    if (i % 3 === 2) yield;
  }
  yield* P.wood(52, 14, ["tamarisk", "date", "garden", "shade"], [4.5, 7], [[110, 160], [175, 60], [330, 90], [440, 330], [500, 440], [575, 660], [530, 740], [300, 880], [120, 840], [98, 600], [98, 330], [240, 560], [420, 560]]);
  // the three round tanks
  for (const x of [257, 268.5, 281]) put(x, 354, 0, () => { k.lod(0); k.cyl(0, -0.3, 0, 5.2, 2.9, "#c9cbc6", { seg: 14 }); k.ball(0, 2.6, 0, 5.2, "#b9bfbd", { seg: 14, from: 0, to: 0.5, squash: 0.32 }); k.solid(0, 0, 8.6, 8.6, 0, 4); });
  // its floodlights, where they were given their places
  for (const [i, [x, z, yaw]] of masts.entries()) { put(x, z, yaw, () => floodMast(k, life, 16)); if (i % 8 === 7) yield; }
}
