/**
 * Real-size Kuwait's photo viewpoints (playground/photo: the Kuwait Towers' sphere, the Liberation
 * Tower's deck, Al Shaheed Park, the Mutla overlook), at the landmarks' real places (sites.ts).
 */
import type { Sites, ViewpointWorld, ViewWorld } from "../../playground/photo/viewpoints";
import { toWorld } from "./geo";
import { footCentre, sitePoint, type Site } from "./sites";

export interface RealActivityWorld {
  marks: Pick<ViewWorld, "spots" | "places">;
  sites: Sites;
  viewpointWorld: ViewpointWorld;
}

/** what the viewpoints need, from the sites (`height`: the ground) */
export function realActivityWorld(sites: readonly Site[], height: (x: number, z: number) => number): RealActivityWorld {
  const byId = (id: string) => sites.find(s => s.id === id);
  const spots: ViewWorld["spots"] = [];
  const spot = (name: string, x: number, z: number, heading: number) => spots.push({ name, x, y: height(x, z), z, heading });
  const towers = byId("towers"), hamra = byId("hamra"), lib = byId("liberation"), camp = byId("camp1"), shaheed = byId("shaheed");
  if (towers?.spot) { const [x, z] = sitePoint(towers, towers.spot[0], towers.spot[1]); spot("Kuwait Towers", x, z, Math.atan2(towers.x - x, towers.z - z)); }
  if (lib) { const [x, z] = sitePoint(lib, 0, 60); spot("Liberation Tower", x, z, Math.PI); }
  if (camp?.spot) { const [x, z] = sitePoint(camp, camp.spot[0], camp.spot[1]); spot("Desert camp (Mutla Ridge)", x, z, Math.atan2(camp.x - x, camp.z - z)); }
  const [rx, rz] = toWorld(29.46, 47.72);
  const vs: Sites = {};
  if (towers) vs.towers = { x: towers.x, z: towers.z, yaw: towers.yaw };
  if (hamra) vs.hamra = { x: hamra.x, z: hamra.z };
  if (lib) vs.liberation = { x: lib.x, z: lib.z };
  // (the park's lawns: a third of the way along from its west end; the city seen from Mutla: the skyline)
  const park = shaheed ? sitePoint(shaheed, -40, -180) : [0, 0] as [number, number];
  const city = hamra ? footCentre(hamra) : [0, 0] as [number, number];
  return { marks: { spots, places: [{ name: "Jal Az-Zor ridge", x: rx, z: rz }] }, sites: vs, viewpointWorld: { scale: 1 / 0.6, shaheed: park, city, base: 0.05, mutla: toWorld(29.4233, 47.6997) } };
}
