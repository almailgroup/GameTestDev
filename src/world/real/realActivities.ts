/**
 * Real-size Kuwait's activities, laid on its own data: the driving challenges (playground/challenges:
 * the Gulf Road Loop, the Causeway Run, the Mutla Ridge Trail), the photo viewpoints (the Kuwait
 * Towers' sphere, the Liberation Tower's deck, Al Shaheed Park, the Mutla overlook) and the desert
 * camps where the quads and buggies wait, at the landmarks' real places (sites.ts).
 *
 * The courses find their roads by name, as the small world names them; OpenStreetMap names Kuwait's
 * ring roads and motorways after people and gives the old names as route numbers, so the overview's
 * roads are named here by their numbers too (`aliasRoads`).
 */
import type { Road } from "../traffic/roads";
import type { MapMarks } from "../../playground/challenges/routes";
import type { Sites, ViewpointWorld } from "../../playground/photo/viewpoints";
import { toWorld } from "./geo";
import { footCentre, sitePoint, type Site } from "./sites";
import type { RealOverview } from "./tiles";

/** the small world's road names, by the real roads' route numbers (and, for the causeway, its two halves) */
const BY_REF: Record<string, string> = { "1": "1st Ring Road", "2": "2nd Ring Road", "3": "3rd Ring Road", "4": "4th Ring Road", "5": "5th Ring Road", "6": "6th Ring Road", "40": "King Fahd Road", "60": "Causeway" };

/**
 * The overview's main roads, as the courses look them up: renamed where the small world calls them
 * otherwise, and cut into pieces of 400 m at most (the router files each road under every 100 m
 * square its bounds cover: a motorway the length of the country would be half a million); the
 * renamed ones' points every 20 m (where two meet is found from their points).
 */
export function aliasRoads(roads: readonly Road[], overview: RealOverview | null): Road[] {
  const src = (overview?.roads ?? []).filter(r => r.pts.length >= 2), out: Road[] = [];
  roads.forEach((r, i) => {
    const o = src[i], ref = o?.ref?.split(";")[0];
    if (r.kind === "street") return;
    let name = r.name;
    if (ref && BY_REF[ref] && (o!.cls === "motorway" || o!.cls === "trunk" || o!.cls === "primary")) name = BY_REF[ref];
    // (the causeway over the bay itself: the stretch past the Shuwaikh approach, with no route number)
    else if (!ref && /^Sheikh Jaber al-Ahmad al-Sabah Causeway$/i.test(r.name ?? "")) name = "Sheikh Jaber Causeway";
    const fine = name !== r.name || name === "Arabian Gulf Street";
    let pts: [number, number][] = r.pts;
    if (fine) {
      pts = [r.pts[0]!];
      for (let k = 1; k < r.pts.length; k++) {
        const [ax, az] = r.pts[k - 1]!, [bx, bz] = r.pts[k]!, n = Math.ceil(Math.hypot(bx - ax, bz - az) / 20);
        for (let q = 1; q <= n; q++) pts.push([ax + (bx - ax) * q / n, az + (bz - az) * q / n]);
      }
    }
    let piece: [number, number][] = [pts[0]!], len = 0;
    for (let k = 1; k < pts.length; k++) {
      len += Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]);
      piece.push(pts[k]!);
      if (len >= 400 || k === pts.length - 1) { out.push({ ...r, name, pts: piece }); piece = [pts[k]!]; len = 0; }
    }
  });
  return out;
}

export interface RealActivityWorld {
  roads: Road[];
  marks: MapMarks;
  sites: Sites;
  viewpointWorld: ViewpointWorld;
  camps: { x: number; z: number }[];
}

/** what the challenges and viewpoints need, from the sites and the roads (`height`: the ground) */
export function realActivityWorld(sites: readonly Site[], roads: readonly Road[], overview: RealOverview | null, height: (x: number, z: number) => number): RealActivityWorld {
  const named = aliasRoads(roads, overview);
  const byId = (id: string) => sites.find(s => s.id === id);
  const spots: MapMarks["spots"] = [];
  const spot = (name: string, x: number, z: number, heading: number) => spots.push({ name, x, y: height(x, z), z, heading });
  // the Gulf Road by the towers (the loop's start: heading west along the corniche), the towers' plaza
  {
    const [x, z] = toWorld(29.3895, 48.001);
    spot("Gulf Road", x, z, -Math.PI / 2);
  }
  const towers = byId("towers"), hamra = byId("hamra"), lib = byId("liberation"), assembly = byId("assembly"), camp = byId("camp1"), shaheed = byId("shaheed");
  if (towers?.spot) { const [x, z] = sitePoint(towers, towers.spot[0], towers.spot[1]); spot("Kuwait Towers", x, z, Math.atan2(towers.x - x, towers.z - z)); }
  if (lib) { const [x, z] = sitePoint(lib, 0, 60); spot("Liberation Tower", x, z, Math.PI); }
  if (camp?.spot) { const [x, z] = sitePoint(camp, camp.spot[0], camp.spot[1]); spot("Desert camp (Mutla Ridge)", x, z, Math.atan2(camp.x - x, camp.z - z)); }
  // the causeway's Shuwaikh end: the south end of its approach, facing along it
  {
    const ap = named.filter(r => r.name === "Causeway");
    let best: { x: number; z: number; heading: number } | null = null;
    for (const r of ap) for (const k of [0, r.pts.length - 1]) {
      const [x, z] = r.pts[k]!, [nx, nz] = r.pts[k === 0 ? 1 : k - 1]!;
      if (!best || z > best.z) best = { x, z, heading: Math.atan2(nx - x, nz - z) };
    }
    if (best) spot("Causeway", best.x, best.z, best.heading);
  }
  const [rx, rz] = toWorld(29.46, 47.72);
  const marks: MapMarks = { spots, places: [{ name: "Jal Az-Zor ridge", x: rx, z: rz }], marks: assembly ? { assembly: [assembly.x, assembly.z] } : null };
  const vs: Sites = {};
  if (towers) vs.towers = { x: towers.x, z: towers.z, yaw: towers.yaw };
  if (hamra) vs.hamra = { x: hamra.x, z: hamra.z };
  if (lib) vs.liberation = { x: lib.x, z: lib.z };
  // (the park's lawns: a third of the way along from its west end; the city seen from Mutla: the skyline)
  const park = shaheed ? sitePoint(shaheed, -40, -180) : [0, 0] as [number, number];
  const city = hamra ? footCentre(hamra) : [0, 0] as [number, number];
  const camps = sites.filter(s => s.build === "camp").map(s => ({ x: s.x, z: s.z }));
  return { roads: named, marks, sites: vs, viewpointWorld: { scale: 1 / 0.6, shaheed: park, city, base: 0.05 }, camps };
}
