import type { Road } from "../../traffic/roads";
import { W, type P2 } from "./layout";

/**
 * Kuwait's roads outside the city, as a plan: which highways leave the city and where they go,
 * the roads between the towns, where the towns lie along them, and the tracks out to the camps,
 * pens and oil fields. Nothing is drawn here: the plan says where the ground must be made ready
 * (before the country's ground is shaped) and `Country` builds from it afterwards.
 *
 * Places are written as the survey has them (see `layout`) and laid in the world from there.
 */

/** what the plan needs to know about the ground */
export interface Probe { coastAt(x: number, z: number): number; abroadAt(x: number, z: number): boolean }
/** where one of the city's highways reaches the city's edge, and which way it's going there */
export interface Exit { en: string; at: P2; dir: P2; half: number; y?: number }
export type End = "city" | "join" | "border" | "close" | "open";

export interface Way {
  id: string; en: string; ar: string; no?: number;
  kind: Road["kind"];
  /** half the carriageway, m; a highway has a median down the middle and three lanes each way */
  half: number; median: boolean; lanes: number; speed: number;
  pts: P2[];
  /** a bridge's deck: its height at each point (roads on the ground have none) */
  ys?: number[];
  a: End; b: End;
}
export interface Junction { x: number; z: number; ways: [number, number]; s: [number, number]; tee: boolean; signal: boolean }
export interface TownPlan {
  name: string; ar: string; x: number; z: number; r: number;
  /** the road it's built along (an index into `ways`), and the stretch of it, m along */
  way: number; s0: number; s1: number;
  /** which sides of that road it's built on: -1 left, 1 right */
  sides: number[];
  kind: "town" | "port" | "oil" | "farm" | "resort" | "border" | "seafront";
  seed: number;
}
export interface Plan {
  ways: Way[]; junctions: Junction[]; towns: TownPlan[];
  /** openings in a highway's median where traffic can turn back: the way, and how far along */
  uturns: { way: number; s: number; x: number; z: number }[];
  /** the country's border posts: where, and which way the road leaves the country */
  borders: { name: string; ar: string; x: number; z: number; dir: P2; way: number }[];
  airport: { x: number; z: number; dir: P2 } | null;
  /** the causeway's landfall: where its deck comes down to the ground */
  bridge: { way: number; ramp: number; height: number } | null;
}

const lens = (pts: P2[]): number[] => { const o = [0]; for (let i = 1; i < pts.length; i++) o.push(o[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])); return o; };
export function at(pts: P2[], len: number[], s: number): [number, number, number, number] {
  s = Math.max(0, Math.min(len[len.length - 1]!, s));
  let i = 1;
  while (i < pts.length - 1 && len[i]! < s) i++;
  const a = pts[i - 1]!, b = pts[i]!, l = len[i]! - len[i - 1]! || 1, t = (s - len[i - 1]!) / l;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l];
}
/** the point of a line nearest (x, z): how far along, how far off, and the point */
export function nearest(pts: P2[], x: number, z: number): { s: number; d: number; x: number; z: number } {
  const len = lens(pts);
  let best = { s: 0, d: Infinity, x: pts[0]![0], z: pts[0]![1] };
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]!, dx = pts[i]![0] - ax, dz = pts[i]![1] - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { s: len[i - 1]! + t * Math.sqrt(l2), d, x: px, z: pz };
  }
  return best;
}

/** a smooth line through the given points (Catmull-Rom), with a point every `step` metres or so */
export function curve(c: P2[], step = 24): P2[] {
  if (c.length < 3) { const l = Math.hypot(c[1]![0] - c[0]![0], c[1]![1] - c[0]![1]), n = Math.max(1, Math.round(l / step)); return Array.from({ length: n + 1 }, (_, i) => [c[0]![0] + (c[1]![0] - c[0]![0]) * i / n, c[0]![1] + (c[1]![1] - c[0]![1]) * i / n] as P2); }
  const fine: P2[] = [];
  for (let i = 0; i < c.length - 1; i++) {
    const p0 = c[Math.max(0, i - 1)]!, p1 = c[i]!, p2 = c[i + 1]!, p3 = c[Math.min(c.length - 1, i + 2)]!;
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 6));
    for (let q = 0; q < n; q++) {
      const t = q / n, t2 = t * t, t3 = t2 * t;
      fine.push([0, 1].map(k => 0.5 * (2 * p1[k]! + (p2[k]! - p0[k]!) * t + (2 * p0[k]! - 5 * p1[k]! + 4 * p2[k]! - p3[k]!) * t2 + (3 * p1[k]! - p0[k]! - 3 * p2[k]! + p3[k]!) * t3)) as P2);
    }
  }
  fine.push(c[c.length - 1]!);
  // (evenly spaced along it)
  const len = lens(fine), total = len[len.length - 1]!, n = Math.max(1, Math.round(total / step)), out: P2[] = [];
  for (let i = 0; i <= n; i++) { const p = at(fine, len, total * i / n); out.push([p[0], p[1]]); }
  return out;
}

interface Spec {
  id: string; en: string; ar: string; no?: number;
  /** H: a divided highway, M: a two-lane road, T: a desert track */
  cls: "H" | "M" | "T";
  half?: number;
  /** the way through, on the survey */
  c: [number, number][];
  /** the city highway it carries on from, by name */
  from?: string;
  /** the roads its ends run into */
  joinA?: string; joinB?: string;
  /** it ends at the country's border */
  border?: { name: string; ar: string };
  close?: boolean;
}

/** the roads, as the survey has them: Kuwait's real routes, drawn simply */
const ROADS: Spec[] = [
  { id: "r80", en: "Jahra Road", ar: "طريق الجهراء", no: 80, cls: "H", half: 13, from: "Jahra Road",
    c: [[258, -305], [236, -280], [200, -262], [150, -247], [100, -244], [50, -255], [0, -285], [-80, -300], [-180, -304], [-262, -318], [-330, -352], [-400, -372], [-410, -440], [-395, -520], [-350, -700], [-300, -900], [-250, -1200], [-190, -1600], [-140, -1950], [-121, -2101], [-116, -2260]],
    border: { name: "Abdali", ar: "العبدلي" } },
  { id: "r70", en: "Salmi Road", ar: "طريق السالمي", no: 70, cls: "M", joinA: "r80",
    c: [[-400, -372], [-600, -330], [-1000, -200], [-1500, -50], [-2000, 100], [-2500, 260], [-2900, 400]], border: { name: "Salmi", ar: "السالمي" } },
  { id: "r40", en: "King Fahd Road", ar: "طريق الملك فهد", no: 40, cls: "H", half: 14, from: "King Fahd Road",
    c: [[495, -200], [505, -140], [520, -60], [560, 120], [600, 300], [615, 420], [650, 560], [700, 680], [820, 900], [980, 1150], [1110, 1380], [1180, 1580], [1215, 1720], [1270, 1880], [1300, 1990]],
    border: { name: "Nuwaiseeb", ar: "النويصيب" } },
  { id: "r30", en: "Fahaheel Expressway", ar: "طريق الفحيحيل السريع", no: 30, cls: "H", half: 14, from: "Fahaheel Expressway", joinB: "r40",
    c: [[598, -228], [628, -105], [650, 0], [680, 150], [715, 280], [742, 380], [755, 470], [740, 570], [700, 680]] },
  { id: "gulf", en: "Arabian Gulf Street", ar: "شارع الخليج العربي", no: 25, cls: "H", half: 11, from: "Arabian Gulf Street", joinB: "r30",
    c: [[660, -316], [682, -292], [690, -240], [690, -150], [695, -100], [704, -40], [708, 40], [700, 100], [680, 150]] },
  { id: "r50", en: "Riyadh Street", ar: "شارع الرياض", no: 50, cls: "H", half: 14, from: "Riyadh Street",
    c: [[362, -215], [350, -150], [352, -80], [352, -50], [345, 40]], joinB: "kabd" },
  { id: "r55", en: "Airport Road", ar: "طريق المطار", no: 55, cls: "H", half: 14, from: "Airport Road", joinB: "r50",
    c: [[280, -232], [262, -170], [280, -100], [320, -62], [352, -50]] },
  { id: "r60", en: "Ghazali Road", ar: "طريق الغزالي", no: 60, cls: "H", half: 14, from: "Ghazali Road", joinB: "ring",
    c: [[252, -262], [225, -225], [190, -193]] },
  { id: "ring", en: "Southern Ring Road", ar: "الطريق الدائري الجنوبي", cls: "M", joinA: "r80", joinB: "gulf",
    c: [[80, -248], [82, -228], [120, -212], [190, -193], [262, -170], [350, -150], [505, -140], [628, -105], [695, -100]] },
  { id: "kabd", en: "Kabd Road", ar: "طريق كبد", no: 604, cls: "M", joinB: "wafra",
    c: [[345, 40], [330, 120], [250, 260], [190, 330], [200, 700], [260, 1100], [310, 1480], [318, 1570]] },
  { id: "wafra", en: "Wafra Road", ar: "طريق الوفرة", no: 306, cls: "M", joinA: "r40", close: true,
    c: [[980, 1150], [800, 1290], [600, 1440], [430, 1550], [318, 1570], [296, 1612]] },
  { id: "khiran", en: "Khiran Road", ar: "طريق الخيران", cls: "M", joinA: "r40", close: true,
    c: [[1215, 1720], [1290, 1712], [1352, 1700], [1385, 1690]] },
  { id: "ahmadi", en: "Ahmadi Road", ar: "طريق الأحمدي", cls: "M", joinA: "r40", close: true,
    c: [[615, 420], [650, 405], [689, 395], [742, 380], [770, 375], [790, 372]] },
  { id: "subiya", en: "Subiya Road", ar: "طريق الصبية", no: 801, cls: "M", joinA: "r80", close: true,
    c: [[-410, -440], [-320, -478], [-250, -520], [-170, -575], [-90, -640], [-20, -715], [70, -790], [170, -862], [221, -896], [270, -925], [318, -948], [350, -975], [400, -990]] },
  { id: "jahraSt", en: "Jahra Main Street", ar: "شارع الجهراء الرئيسي", cls: "M", joinA: "r80", close: true,
    c: [[-296, -335], [-306, -305], [-316, -262], [-326, -230], [-336, -200]] },
  { id: "abdaliSt", en: "Abdali Street", ar: "شارع العبدلي", cls: "M", joinA: "r80", close: true,
    c: [[-128, -2050], [-100, -2046], [-78, -2040]] },
];

/** the towns: where (on the survey), which road they're built along, how long a stretch of it */
const TOWNS: { name: string; ar: string; at: [number, number]; way: string; length: number; kind: TownPlan["kind"] }[] = [
  { name: "Jahra", ar: "الجهراء", at: [-316, -268], way: "jahraSt", length: 980, kind: "town" },
  { name: "Fahaheel", ar: "الفحيحيل", at: [768, 376], way: "ahmadi", length: 360, kind: "port" },
  { name: "Ahmadi", ar: "الأحمدي", at: [678, 398], way: "ahmadi", length: 540, kind: "oil" },
  { name: "Salmiya", ar: "السالمية", at: [686, -262], way: "gulf", length: 640, kind: "seafront" },
  { name: "Wafra", ar: "الوفرة", at: [340, 1566], way: "wafra", length: 380, kind: "farm" },
  { name: "Khiran", ar: "الخيران", at: [1340, 1702], way: "khiran", length: 300, kind: "resort" },
  { name: "Abdali", ar: "العبدلي", at: [-102, -2046], way: "abdaliSt", length: 330, kind: "border" },
  { name: "Subiya", ar: "الصبية", at: [372, -982], way: "subiya", length: 330, kind: "town" },
];

/**
 * Plan the country's roads from where the city's highways reach its edge. `sites` are the camps,
 * pens and oil fields a track should lead to. Roads that would end in the sea or over the border
 * are cut back to the land.
 */
export function planCountry(map: Probe, exits: Exit[], sites: { name: string; x: number; z: number; r: number }[] = []): Plan {
  const ways: Way[] = [], borders: Plan["borders"] = [];
  const land = (x: number, z: number, m = 20) => map.coastAt(x, z) > m && !map.abroadAt(x, z);
  const byId = (id: string) => ways.findIndex(w => w.id === id);
  const specOf = new Map<string, Spec>();
  for (const sp of ROADS) {
    let c: P2[] = sp.c.map(([x, z]) => W(x, z));
    let a: End = sp.joinA ? "join" : "open", b: End = sp.joinB ? "join" : sp.close ? "close" : "open";
    const exit = sp.from ? exits.find(e => e.en === sp.from) : undefined;
    if (sp.from) {
      if (!exit) continue;
      // (it leaves the city the way the city's road was going)
      c = [exit.at, [exit.at[0] + exit.dir[0] * 140, exit.at[1] + exit.dir[1] * 140], ...c];
      a = "city";
    }
    let pts = curve(c);
    if (sp.border) {
      // (as far as the border: back from the first point that's over it, or in the sea)
      let end = pts.length;
      for (let i = Math.floor(pts.length / 2); i < pts.length; i++) if (!land(pts[i]![0], pts[i]![1], 30)) { end = i; break; }
      pts = pts.slice(0, Math.max(2, end - 4));
      b = "border";
    }
    const half = sp.half ?? (sp.cls === "H" ? 14 : sp.cls === "M" ? 5.5 : 2.6);
    ways.push({ id: sp.id, en: sp.en, ar: sp.ar, no: sp.no, kind: sp.cls === "H" ? "highway" : sp.cls === "M" ? "main" : "track", half, median: sp.cls === "H", lanes: sp.cls === "H" ? 3 : 1, speed: sp.cls === "H" ? 17 : 13, pts, a, b });
    specOf.set(sp.id, sp);
    if (sp.border) {
      const n = pts.length, p = pts[n - 1]!, q = pts[n - 2]!, l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
      borders.push({ ...sp.border, x: p[0], z: p[1], dir: [(p[0] - q[0]) / l, (p[1] - q[1]) / l], way: ways.length - 1 });
    }
  }
  // each end that joins another road ends exactly on that road's middle
  for (const w of ways) {
    const sp = specOf.get(w.id)!;
    for (const [end, id] of [["a", sp.joinA], ["b", sp.joinB]] as const) {
      const host = id ? ways[byId(id)] : undefined;
      if (!host) { if (id) w[end] = "close"; continue; }
      const i = end === "a" ? 0 : w.pts.length - 1, p = nearest(host.pts, w.pts[i]![0], w.pts[i]![1]);
      w.pts[i] = [p.x, p.z];
    }
  }

  // the causeway: on from where the city's deck ends, a long curve north over the bay to the Subiya road
  let bridge: Plan["bridge"] = null;
  const cw = exits.find(e => e.en === "Causeway"), sub = ways[byId("subiya")];
  if (cw && sub) {
    // (the landfall: on the Subiya road's middle, so the causeway's traffic turns onto it)
    const land0 = W(232, -918), onSub = nearest(sub.pts, land0[0], land0[1]);
    const SPAN = 160, H = cw.y ?? 18, target: P2 = [onSub.x, onSub.z], RAMP = 170;
    const pts: P2[] = [cw.at];
    let [x, z] = cw.at, heading = Math.atan2(cw.dir[0], cw.dir[1]);
    for (let i = 0; i < 120; i++) {
      // (turning a little at each pier until it points at the landfall, then straight on)
      let turn = Math.atan2(target[0] - x, target[1] - z) - heading;
      while (turn > Math.PI) turn -= 2 * Math.PI;
      while (turn < -Math.PI) turn += 2 * Math.PI;
      heading += Math.max(-0.06, Math.min(0.06, turn));
      if (Math.hypot(target[0] - x, target[1] - z) < SPAN + RAMP + 30 && Math.abs(turn) < 0.02) break;
      x += Math.sin(heading) * SPAN; z += Math.cos(heading) * SPAN;
      pts.push([x, z]);
    }
    // the last stretch: straight at the landfall, the deck coming down a ramp onto the land
    const left = Math.hypot(target[0] - x, target[1] - z), ux = (target[0] - x) / left, uz = (target[1] - z) / left;
    if (left > RAMP + 20) pts.push([target[0] - ux * RAMP, target[1] - uz * RAMP]);
    pts.push(target);
    const ys = pts.map((_, i) => (i < pts.length - 1 ? H : 0));
    ways.push({ id: "causeway", en: "Sheikh Jaber Causeway", ar: "جسر الشيخ جابر", kind: "highway", half: 12, median: false, lanes: 2, speed: 17, pts, ys, a: "city", b: "join" });
    bridge = { way: ways.length - 1, ramp: RAMP, height: H };
  }

  // the chalets' road: off the King Fahd Road, down the southern shore behind the chalets, and back
  const r40 = ways[byId("r40")];
  if (r40) {
    const shore: P2[] = [];
    const [, zA] = W(0, 950), [xE, zB] = W(1520, 1340), [xW] = W(400, 0);
    for (let z = zA; z < zB; z += 260) {
      let x = xE;
      while (x > xW && map.coastAt(x, z) < 40) x -= 8;
      if (x <= xW || !land(x, z, 20)) continue;
      const e = 80, gx = map.coastAt(x + e, z) - map.coastAt(x - e, z), gz = map.coastAt(x, z + e) - map.coastAt(x, z - e), g = Math.hypot(gx, gz) || 1;
      shore.push([x + gx / g * 62, z + gz / g * 62]);
    }
    if (shore.length > 4) {
      const a = nearest(r40.pts, shore[0]![0] - 600, shore[0]![1] - 300), b = nearest(r40.pts, shore[shore.length - 1]![0] - 600, shore[shore.length - 1]![1] + 300);
      ways.push({ id: "chalets", en: "Chalets Road", ar: "طريق الشاليهات", kind: "main", half: 4.5, median: false, lanes: 1, speed: 11, pts: curve([[a.x, a.z], ...shore, [b.x, b.z]]), a: "join", b: "join" });
    }
  }

  // tracks: from each camp, pen and oil field to the nearest road, if it can get there over land
  const made = ways.length;
  for (const s of sites) {
    let best: ReturnType<typeof nearest> | null = null;
    for (let i = 0; i < made; i++) {
      if (ways[i]!.ys) continue;
      const p = nearest(ways[i]!.pts, s.x, s.z);
      if (!best || p.d < best.d) best = p;
    }
    if (!best || best.d > 4200 || best.d < s.r + 30) continue;
    const ux = (best.x - s.x) / best.d, uz = (best.z - s.z) / best.d, from: P2 = [s.x + ux * s.r, s.z + uz * s.r];
    const pts = curve([from, [best.x, best.z]], 30);
    if (pts.some(p => !land(p[0], p[1], 10))) continue;
    ways.push({ id: `track ${s.name}`, en: "", ar: "", kind: "track", half: 2.6, median: false, lanes: 1, speed: 7, pts, a: "close", b: "join" });
  }

  // where the roads meet
  const junctions: Junction[] = [];
  const cross = (a: P2[], b: P2[]): { sa: number; sb: number; x: number; z: number }[] => {
    const la = lens(a), lb = lens(b), out: { sa: number; sb: number; x: number; z: number }[] = [];
    for (let i = 1; i < a.length; i++) {
      const [x1, z1] = a[i - 1]!, [x2, z2] = a[i]!;
      for (let j = 1; j < b.length; j++) {
        const [x3, z3] = b[j - 1]!, [x4, z4] = b[j]!;
        if (Math.max(x1, x2) < Math.min(x3, x4) - 1 || Math.min(x1, x2) > Math.max(x3, x4) + 1 || Math.max(z1, z2) < Math.min(z3, z4) - 1 || Math.min(z1, z2) > Math.max(z3, z4) + 1) continue;
        const d = (x2 - x1) * (z4 - z3) - (z2 - z1) * (x4 - x3);
        if (Math.abs(d) < 1e-9) continue;
        const t = ((x3 - x1) * (z4 - z3) - (z3 - z1) * (x4 - x3)) / d, u = ((x3 - x1) * (z2 - z1) - (z3 - z1) * (x2 - x1)) / d;
        if (t < -1e-4 || t > 1 + 1e-4 || u < -1e-4 || u > 1 + 1e-4) continue;
        const sa = la[i - 1]! + t * (la[i]! - la[i - 1]!), sb = lb[j - 1]! + u * (lb[j]! - lb[j - 1]!);
        if (!out.some(o => Math.abs(o.sa - sa) < 4)) out.push({ sa, sb, x: x1 + (x2 - x1) * t, z: z1 + (z2 - z1) * t });
      }
    }
    return out;
  };
  for (let i = 0; i < ways.length; i++) for (let j = i + 1; j < ways.length; j++) {
    const A = ways[i]!, B = ways[j]!;
    // (a bridge passes over what's under it, and meets only what its ends meet)
    if (A.kind === "track" && B.kind === "track") continue;
    const ta = lens(A.pts).pop()!, tb = lens(B.pts).pop()!;
    for (const c of cross(A.pts, B.pts)) {
      const endA = c.sa < 2 || c.sa > ta - 2, endB = c.sb < 2 || c.sb > tb - 2;
      if ((A.ys && !endA) || (B.ys && !endB)) continue;
      const big = A.kind === "highway" || B.kind === "highway", small = A.kind === "track" || B.kind === "track";
      junctions.push({ x: c.x, z: c.z, ways: [i, j], s: [c.sa, c.sb], tee: endA || endB, signal: big && !small && !A.ys && !B.ys });
    }
  }

  // the towns, each along its stretch of road
  const towns: TownPlan[] = [];
  TOWNS.forEach((t, i) => {
    const w = byId(t.way);
    if (w < 0) return;
    const [x, z] = W(t.at[0], t.at[1]), p = nearest(ways[w]!.pts, x, z), total = lens(ways[w]!.pts).pop()!;
    const s0 = Math.max(30, p.s - t.length / 2), s1 = Math.min(total - 12, p.s + t.length / 2);
    const sides = [-1, 1].filter(side => {
      // (only on the side that has land for it)
      const [mx, mz, dx, dz] = at(ways[w]!.pts, lens(ways[w]!.pts), (s0 + s1) / 2);
      return land(mx - dz * side * 110, mz + dx * side * 110, 50);
    });
    if (sides.length) towns.push({ name: t.name, ar: t.ar, x: p.x, z: p.z, r: (s1 - s0) / 2 + 130, way: w, s0, s1, sides, kind: t.kind, seed: 9000 + i * 131 });
  });

  // where a highway's traffic can turn back: openings in the median, well clear of the junctions
  const uturns: Plan["uturns"] = [];
  ways.forEach((w, i) => {
    if (!w.median) return;
    const len = lens(w.pts), total = len[len.length - 1]!;
    const busy = junctions.filter(j => j.ways.includes(i)).map(j => j.s[j.ways.indexOf(i)]!);
    for (let s = 420; s < total - 300; s += 1150) {
      if (busy.some(b => Math.abs(b - s) < 220)) continue;
      const [x, z] = at(w.pts, len, s);
      uturns.push({ way: i, s, x, z });
    }
  });

  // the airport: beside the Riyadh Street's end, south of the city
  const r50 = ways[byId("r50")];
  let airport: Plan["airport"] = null;
  if (r50) {
    const [x, z] = W(352, -20), p = nearest(r50.pts, x, z), [, , dx, dz] = at(r50.pts, lens(r50.pts), p.s);
    airport = { x: p.x, z: p.z, dir: [dx, dz] };
  }
  return { ways, junctions, towns, uturns, borders, airport, bridge };
}

/** The plan's roads as traffic drives them. */
export function roadsOf(plan: Plan): Road[] {
  return plan.ways.map(w => ({ pts: w.pts, width: w.half * 2, lanes: w.lanes, oneWay: false, kind: w.kind, speed: w.speed, ys: w.ys, name: w.en || undefined }));
}

/** the city's highways that carry on into the country, by the names the city gives them */
const OUT = ["Jahra Road", "Ghazali Road", "Airport Road", "Riyadh Street", "King Fahd Road", "Fahaheel Expressway", "Arabian Gulf Street"];

/**
 * Where the city's highways reach the edge of its ground (the square x0, z0, x1, z1): for each, its
 * end nearer the edge and which way it's going there; and where the causeway's deck ends.
 */
export function cityExits(roads: Road[], square: [number, number, number, number], causeway: { at: P2; dir: P2; y: number } | null): Exit[] {
  const [x0, z0, x1, z1] = square, edge = (p: P2) => Math.min(p[0] - x0, x1 - p[0], p[1] - z0, z1 - p[1]);
  const out: Exit[] = [];
  for (const en of OUT) {
    const r = roads.find(q => q.name === en);
    if (!r || r.pts.length < 2) continue;
    const a = r.pts[0]!, b = r.pts[r.pts.length - 1]!, last = edge(b) <= edge(a);
    const p = last ? b : a, q = last ? r.pts[r.pts.length - 2]! : r.pts[1]!, l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
    out.push({ en, at: p, dir: [(p[0] - q[0]) / l, (p[1] - q[1]) / l], half: r.width / 2 });
  }
  if (causeway) out.push({ en: "Causeway", at: causeway.at, dir: causeway.dir, half: 12, y: causeway.y });
  return out;
}
