/**
 * Real-size Kuwait's Nuwaiseeb border post, on the coast road (Route 40, King Fahad Bin Abdul Aziz
 * Road) where it leaves for Saudi Arabia: where OpenStreetMap has it (the post's ground, way
 * 1456475679; its barriers, nodes 1154416129/31/33 and 1706765074; its canopies, the `building=roof`
 * ways 334010590, 334010609, 956121009, 956121010; © OpenStreetMap contributors, ODbL).
 *
 * Two sites (sites.ts puts them with the others; siteBuilders.ts's BUILDERS takes these builders):
 * the post itself, the passport canopies over both carriageways with the office between them, and
 * behind it, towards Saudi Arabia, the inspection yard's canopies. Neither has a vehicle in it: the
 * lorries' bays in the park by the post are left as spots in the infrastructure's data
 * (RealInfra.spots()), for the game's vehicle catalog.
 *
 * Both are drawn in a frame turned square to the road (its v along the road, u across it, east
 * carriageway at u ≈ +40, west at u ≈ −50).
 */
import type { Kit } from "../../kit/Kit";
import * as props from "../../kit/lib/props";
import type { SiteDef } from "../sites";
import type { SiteCtx } from "../siteBuilders";

const C = { x: 40214, z: 91727 };
/** the road's heading through the post (its frame's +v), degrees */
export const NUWAISEEB_ROT = 41.35;
const YAW = NUWAISEEB_ROT * Math.PI / 180, CO = Math.cos(YAW), SI = Math.sin(YAW);

/** a point of the post's frame as a latitude and longitude */
function latLon(u: number, v: number): [number, number] {
  const x = C.x + u * CO + v * SI, z = C.z - u * SI + v * CO;
  return [29.3727 - z / 110600, 47.9758 + x / 97078.75140714366];
}

/** where the yard's frame sits in the post's (towards Saudi Arabia: −v) */
const YARD_V = -132;

export const NUWAISEEB_SITES: SiteDef[] = [
  {
    id: "border-nuwaiseeb", name: "Nuwaiseeb border", ...ll(0, 0), rot: NUWAISEEB_ROT, height: 10, build: "nuwaiseebPost", scale: 1,
    foot: [178, 36, -5, -4], spot: [-4, 22], kind: "border",
  },
  {
    id: "border-nuwaiseeb-yard", name: "Nuwaiseeb border inspection yard", ...ll(0, YARD_V), rot: NUWAISEEB_ROT, height: 11, build: "nuwaiseebYard", scale: 1,
    foot: [178, 68, -5, 0], listed: false, kind: "border",
  },
];

function ll(u: number, v: number): { lat: number; lon: number } {
  const [lat, lon] = latLon(u, v);
  return { lat, lon };
}

// ---- the builders -----------------------------------------------------------------------------------

const WHITE = "#ece8df", GREEN = "#1f7a3c", KERB = "#d6d1c4", GLASS = "#4f6b7c";

/**
 * A canopy over the lanes, u0 … u1 across, v0 … v1 along, its underside at `h`: columns only on its
 * islands (never on a carriageway), a booth on each island with its lift barrier (up: the lanes are
 * open), lights under it, the post's name on both faces.
 */
function canopy(k: Kit, c: SiteCtx, u0: number, u1: number, v0: number, v1: number, h: number, sign: boolean, booths = true): void {
  const w = u1 - u0, d = v1 - v0, um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  k.lod(0);
  k.box(um, h, vm, w, 1.3, d, WHITE);
  k.box(um, h + 0.15, v1 + 0.02, w, 0.7, 0.06, GREEN);
  k.box(um, h + 0.15, v0 - 0.02, w, 0.7, 0.06, GREEN);
  k.box(um, h + 1.3, vm, w - 0.6, 0.25, d - 0.6, "#cfcac0");
  // (the islands: wherever across it is clear of the roads, every 6.5 m)
  const road = (u: number) => c.onRoad(u, v0 + 1, 0.9) || c.onRoad(u, vm, 0.9) || c.onRoad(u, v1 - 1, 0.9);
  const islands: number[] = [];
  for (let u = u0 + 1.2; u <= u1 - 1.2; u += 6.5) if (!road(u)) islands.push(u);
  for (const u of islands) {
    k.lod(0);
    for (const v of [v0 + 1.4, v1 - 1.4]) { k.box(u, 0, v, 0.7, h, 0.7, "#dedad2"); k.solid(u, v, 0.7, 0.7, 0, h); }
    if (!booths) continue;
    k.lod(1);
    k.box(u, 0, vm, 1.8, 0.25, d - 1, KERB);
    k.solid(u, vm, 1.8, d - 1, 0, 0.25);
    k.box(u, 0.25, vm, 1.5, 2.5, 2.6, "#e4dfd3");
    k.box(u, 1.2, vm, 1.56, 1.0, 2.0, GLASS, { gloss: 0.7 });
    k.box(u, 2.75, vm, 1.9, 0.18, 3.0, GREEN);
    k.solid(u, vm, 1.5, 2.6, 0, 2.75);
    // (the lift barriers, raised: one at each end of the island, swung up over the lane to its east)
    k.lod(2);
    for (const [v, s] of [[v1 - 0.8, 1], [v0 + 0.8, -1]] as const) {
      k.box(u + 0.45, 0.25, v, 0.35, 1.0, 0.35, "#c8102e");
      k.beam(u + 0.45, 1.1, v, u + 0.45 + 1.1, 1.1 + 3.6, v + s * 0.05, 0.1, "#f2f2ee");
      k.beam(u + 0.45 + 0.4, 1.1 + 1.3, v, u + 0.45 + 0.75, 1.1 + 2.5, v, 0.11, "#c8102e");
    }
    k.box(u, 0.25, v1 - 2.2, 0.5, 0.9, 0.5, "#e8c22c");
  }
  // (lights under it)
  k.lod(2);
  for (let u = u0 + 3; u < u1 - 2; u += 6) for (let v = v0 + 2.5; v < v1 - 2; v += 5) k.box(u, h - 0.06, v, 1.6, 0.06, 0.6, "#fffbe8", { night: 1 });
  if (sign) {
    k.lod(1);
    const text = { ar: "منفذ النويصيب", en: "Nuwaiseeb Border Post", style: "highway" as const };
    k.sign(um, h + 1.6, v1 + 0.1, Math.min(30, w - 6), 2.4, text);
    k.sign(um, h + 1.6, v0 - 0.1, Math.min(30, w - 6), 2.4, text, { yaw: Math.PI });
  }
}

/** a two-storey office on its own ground in the middle: the first of the spots that's off the roads */
function office(k: Kit, c: SiteCtx, spots: [number, number][], w: number, d: number): [number, number] | null {
  for (const [u, v] of spots) {
    let ok = true;
    for (const a of [-0.5, 0, 0.5]) for (const b of [-0.5, 0, 0.5]) if (c.onRoad(u + a * w, v + b * d, 2)) ok = false;
    if (!ok) continue;
    k.lod(0);
    k.box(u, 0, v, w, 8.2, d, "#e3ddcf");
    k.box(u, 8.2, v, w + 0.6, 0.6, d + 0.6, WHITE);
    k.box(u, 8.8, v, w - 4, 0.5, d - 4, GREEN);
    k.solid(u, v, w, d, 0, 8.8);
    k.lod(1);
    for (const fz of [-1, 1]) for (let x = -w / 2 + 2.5; x < w / 2 - 2; x += 3.4) for (const y of [1.2, 4.9]) k.box(u + x, y, v + fz * (d / 2 + 0.02), 2.2, 1.7, 0.06, GLASS, { gloss: 0.7, night: 0.5 });
    k.box(u, 0, v + d / 2 + 2, 8, 3.6, 4, "#d6d0c2");
    k.box(u, 3.6, v + d / 2 + 2, 9, 0.3, 4.6, GREEN);
    return [u, v];
  }
  return null;
}

export const NUWAISEEB_BUILDERS: Record<string, (k: Kit, c: SiteCtx) => void> = {
  /** the passport canopies over both carriageways (OSM's roofs), the office and flags between them */
  nuwaiseebPost: (k, c) => {
    canopy(k, c, 17.6, 75.6, -12.5, 0.6, 7.4, true);
    canopy(k, c, -86, -23, -12, 5, 7.4, true);
    const at = office(k, c, [[-3, -4], [-3, -14], [-3, 6]], 26, 11);
    // (the flags: in a row before the office, or on the island if there's no office)
    const [fu, fv] = at ? [at[0], at[1] + 12] : [-3, 0];
    for (const du of [-6, 0, 6]) if (!c.onRoad(fu + du, fv, 1)) k.place(fu + du, 0, fv, 0, () => props.flagpole(k, du ? 12 : 15));
  },
  /** the inspection yard towards Saudi Arabia: the lorries' big shed (east) and the cars' canopy (west) */
  nuwaiseebYard: (k, c) => {
    // (in the post's frame these are at v −162 … −102 and −129 … −114)
    // (each cut back a little off the buildings beside them, which stay: the posts clear none)
    canopy(k, c, 24, 75.1, -162 - YARD_V, -102.5 - YARD_V, 9, false, false);
    canopy(k, c, -85, -24.3, -129 - YARD_V, -117.5 - YARD_V, 7.4, false);
    // (the shed's inspection bays: low kerbs either side of each lane under it)
    k.lod(2);
    for (let u = 28; u < 74; u += 8) if (!c.onRoad(u, 0, 1.2)) { k.box(u, 0, 0, 0.6, 0.3, 52, KERB); k.solid(u, 0, 0.6, 52, 0, 0.3); }
  },
};
