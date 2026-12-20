import type { Kit } from "../kit/Kit";
import * as H from "../kit/lib/heritage";
import * as props from "../kit/lib/props";
import { parked } from "../traffic/vehicles";
import { KuwaitMap } from "./KuwaitMap";
import { isleHeight, shoreAt, type Isle } from "./isles";
import { W, type P2 } from "./country/layout";
import { at as along, nearest, type Plan } from "./country/plan";
import type { CountrySite, SiteSpot } from "./country/Country";

/**
 * Where the heritage pieces (kit/lib/heritage) go: the real places, by their latitude and
 * longitude, put into the city's ground (4 times smaller than life) or the country's (40 times
 * smaller), and how each one faces (its street, or the sea). The old town's three (the National
 * Museum, Sadu House, the Sharq fish market) settle in among its landmarks; the rest are the
 * country's sites, built before its towns so the towns grow round them. Kubbar is an island of
 * its own (see isles). References: docs/heritage.md.
 */

const M_LON = 97078.75140714366, M_LAT = 110600;
/** a real place in the city's ground (as tools/kuwait/build_city.py lays it) */
export const cityAt = (lat: number, lon: number): P2 => [14375 + ((lon - 47.985) * M_LON + 2400) / 4, -550 + ((29.36 - lat) * M_LAT + 4100) / 4];
/** a real place in the country (its survey 40 times smaller than life, laid out 10 times larger: see layout) */
export const countryAt = (lat: number, lon: number): P2 => W((lon - 47.8) * M_LON / 40, (29.22 - lat) * M_LAT / 40);

/** the old town's heritage marks (OpenStreetMap), settled among its landmarks (see landmarkSites) */
export const CITY_MARKS: Record<string, P2> = {
  museum: cityAt(29.37331, 47.96683),
  sadu: cityAt(29.37468, 47.96724),
  fishmarket: cityAt(29.38666, 47.97898),
};

/** the real places out in the country: latitude, longitude */
export const PLACES = {
  redFort: [29.3481, 47.68], reserve: [29.3632, 47.6959], qurain: [29.19697, 48.07053],
  murouj: [29.2596, 48.0219], golf: [29.259, 48.0269], boulevard: [29.3317, 48.0743], rasAlArd: [29.346, 48.0981],
  kout: [29.08007, 48.14185], fishFahaheel: [29.08037, 48.14315], exhibition: [29.0784, 48.0858],
  khiran: [28.668, 48.385], kubbar: [29.07187, 48.4926],
} as const satisfies Record<string, readonly [number, number]>;
export const real = (n: keyof typeof PLACES) => countryAt(PLACES[n][0], PLACES[n][1]);

/** Kubbar Island: 375 m across in life, a ring of sand on its reef about 95 m across here */
export const KUBBAR: Isle = { name: "Kubbar", x: real("kubbar")[0], z: real("kubbar")[1], r: 47, top: 1.6, shelf: 150, deep: 2.5, seed: 3.1 };

/** Before the country's ground is shaped: its sites' ground made level, and Kubbar raised from the sea. */
export function levelHeritage(): void {
  for (const n of ["redFort", "reserve", "qurain", "murouj", "golf", "boulevard", "exhibition"] as const) {
    const [x, z] = real(n);
    // (wide enough for the site to have moved over a little to where it fits)
    KuwaitMap.pads.push([x, z, n === "boulevard" ? 260 : n === "golf" ? 210 : n === "reserve" || n === "murouj" ? 170 : n === "redFort" || n === "exhibition" ? 130 : 80]);
  }
  if (!KuwaitMap.isles.includes(KUBBAR)) KuwaitMap.isles.push(KUBBAR);
}

// ---- where to try ------------------------------------------------------------------------------------

/** anything that knows how far a point is from the coast (m: + on land) */
type Coast = { coastAt(x: number, z: number): number; heightAt?(x: number, z: number): number; info?: { sea: number } };
type Try = { x: number; z: number; yaw: number | null };

/** the place itself, then rings round it further and further out (each facing its nearest road) */
function* around(x: number, z: number, reach = 320, step = 10): Generator<Try> {
  yield { x, z, yaw: null };
  for (let r = step; r <= reach; r += step) {
    const n = Math.max(8, Math.round(r * 2 * Math.PI / step));
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; yield { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r, yaw: null }; }
  }
}

/** the way inland at (x, z): a unit step up the distance to the coast */
function inland(map: Coast, x: number, z: number): P2 {
  const e = 30, gx = map.coastAt(x + e, z) - map.coastAt(x - e, z), gz = map.coastAt(x, z + e) - map.coastAt(x, z - e), g = Math.hypot(gx, gz) || 1;
  return [gx / g, gz / g];
}

/**
 * Along the shore near (x, z), either way: lots whose sea side lies `inset` m in from the coast,
 * turned to face the sea (their +z; with `back`, their −z).
 */
export function* byShore(map: Coast, x: number, z: number, d: number, inset = 9, back = false, reach = 420): Generator<Try> {
  const want = inset + d / 2;
  // (onto the line where the lot's middle would be)
  const settle = (px: number, pz: number): Try | null => {
    for (let i = 0; i < 40; i++) {
      const c = map.coastAt(px, pz), [nx, nz] = inland(map, px, pz);
      if (Math.abs(c - want) < 1.5) {
        // (the coast's traced from the satellite picture, but the ground at it can still be under
        // the sea for a way in: on in until the lot's sea side stands out of the water)
        if (map.heightAt && map.info) for (let q = 0; q < 75 && map.heightAt(px - nx * d / 2, pz - nz * d / 2) < map.info.sea + 0.3; q++) { px += nx * 4; pz += nz * 4; }
        const yaw = Math.atan2(-nx, -nz);
        return { x: px, z: pz, yaw: back ? yaw + Math.PI : yaw };
      }
      const step = Math.max(-40, Math.min(40, want - c));
      px += nx * step; pz += nz * step;
    }
    return null;
  };
  const home = settle(x, z);
  if (!home) return;
  yield home;
  const [nx, nz] = inland(map, home.x, home.z), tx = nz, tz = -nx;
  for (let o = 12; o <= reach; o += 12) for (const s of [1, -1]) {
    const t = settle(home.x + tx * o * s, home.z + tz * o * s);
    if (t) yield t;
  }
}

/** beside a planned road near (x, z): lots `off` m off its edge, facing it, either side, further and further along */
function* byRoad(plan: Plan, id: string, x: number, z: number, off: number, reach = 600): Generator<Try> {
  const w = plan.ways.find(q => q.id === id);
  if (!w) return;
  const len = [0];
  for (let i = 1; i < w.pts.length; i++) len.push(len[i - 1]! + Math.hypot(w.pts[i]![0] - w.pts[i - 1]![0], w.pts[i]![1] - w.pts[i - 1]![1]));
  const n = nearest(w.pts, x, z), o = w.half + (w.median ? 8.4 : 3) + off;
  for (let ds = 0; ds <= reach; ds += 20) for (const sg of ds ? [1, -1] : [1]) for (const side of [1, -1]) {
    const [px, pz, dx, dz] = along(w.pts, len, n.s + ds * sg);
    const fx = dz * side, fz = -dx * side;
    yield { x: px - fx * o, z: pz - fz * o, yaw: Math.atan2(fx, fz) };
  }
}

/** how far the water runs out from a frame's (0, 0, z) along its +z before it's `deep` metres under: m */
function outTo(k: Kit, map: Coast, z: number, max: number, dir = 1): number {
  const p = k.toWorld(0, 0, z), yaw = k.yaw, fx = Math.sin(yaw) * dir, fz = Math.cos(yaw) * dir;
  let s = 0;
  const shallow = (x: number, z: number) => (map.heightAt && map.info ? map.heightAt(x, z) > map.info.sea - 1.4 : map.coastAt(x, z) > -26);
  while (s < max && shallow(p.x + fx * s, p.z + fz * s)) s += 2;
  return Math.max(12, s);
}

/**
 * the shore under a waterfront site made up into a quay: a slab of stone to the frame's ground
 * (`y` over the sea's `sea`), its face a sea wall down into the water, solid all over
 */
function quay(k: Kit, w: number, d: number, y: number, sea: number): void {
  const h = y - sea + 2.5;
  if (h <= 2.6) return;
  k.lod(0);
  k.box(0, -h, 0, w, h - 0.01, d, "#cdbf9f");
  k.solid(0, 0, w, d, -h, 0);
}

const spot = (name: string, lx: number, lz: number, turn: number): SiteSpot => ({ name, lx, lz, turn });

// ---- the country's sites -------------------------------------------------------------------------------

/** The heritage sites out in the country, in the order they're to be put down (see Country). */
export function heritageCountry(map: KuwaitMap, plan: Plan): CountrySite[] {
  const sea = map.info.sea, out: CountrySite[] = [];
  const add = (s: CountrySite) => out.push(s);
  {
    const [x, z] = real("redFort");
    add({ name: "Red Fort", w: 72, d: 92, at: () => around(x, z), spot: spot("Red Fort (Jahra)", 0, 46 + 14, Math.PI), build: (k, o) => H.redFort(k, o) });
  }
  {
    const [x, z] = real("reserve");
    add({ name: "Jahra Pools Reserve", w: 150, d: 110, at: () => around(x, z, 400, 14), spot: spot("Jahra Pools Reserve", -75 + 12, 55 + 10, Math.PI), build: (k, o) => H.jahraReserve(k, 150, 110, 19, o) });
  }
  {
    const [x, z] = real("kout");
    add({
      name: "Al Kout", w: 140, d: 72, floor: sea + 1.1, at: () => byShore(map, x, z, 72, 9), spot: spot("Al Kout waterfront (Fahaheel)", 0, 22, 0),
      build: (k, o, y) => { quay(k, 140, 72, y, sea); H.alKout(k, 140, 72, 33, o); },
    });
  }
  {
    const [x, z] = real("fishFahaheel");
    add({
      name: "Fahaheel fish market", w: 56, d: 24, floor: sea + 1.1, at: () => byShore(map, x, z, 24, 9), spot: spot("Fahaheel fish market", -14, -12 + 3, 0),
      build: (k, o, y) => {
        quay(k, 56, 24, y, sea);
        const pier = outTo(k, map, 12, 70);
        k.place(-6, 0, 0, 0, () => H.fishMarket(k, 44, 22, pier, sea - y, 1958, o));
        // a karak stall at the end of the hall, facing the boats
        k.place(22, 0, -2, 0, () => H.karakStall(k, 81, o));
        // the dhow marina: dhows riding at anchor off the pier
        k.lod(1);
        for (let i = 0; i < 4; i++) k.place(-6 + (i % 2 ? 22 : -22) + i * 3, sea - y - 0.5, 11 + Math.min(pier, 40) + 10 + i * 9, 1.2 + i * 0.7, () => props.dhow(k));
      },
    });
  }
  {
    const [x, z] = real("exhibition");
    add({ name: "Oil exhibition", w: 84, d: 64, at: () => around(x, z, 360), spot: spot("Ahmad Al-Jaber Oil & Gas Exhibition", 0, 32 + 12, Math.PI), build: (k, o) => H.oilExhibition(k, 84, 64, o) });
  }
  {
    const [x, z] = real("khiran");
    add({ name: "Khiran canals", w: 150, d: 120, floor: sea + 0.9, at: () => byShore(map, x, z, 120, 7, false, 900), spot: spot("Khiran canals (Sea City)", 0, -60 + 4, 0), build: (k, o, y) => { quay(k, 150, 120, y, sea); H.khiranCanals(k, 150, 120, 51, o); } });
  }
  {
    const [x, z] = real("qurain");
    add({ name: "Qurain Martyrs Museum", w: 34, d: 30, at: () => around(x, z), spot: spot("Al-Qurain Martyrs Museum", 0, 15 + 9, Math.PI), build: (k, o) => H.qurainMuseum(k, 34, 30, 1991, o) });
  }
  {
    const [x, z] = real("boulevard");
    add({ name: "Boulevard Park", w: 180, d: 130, at: () => around(x, z, 420, 14), spot: spot("Boulevard Park (Salmiya)", 0, 65 + 10, Math.PI), build: (k, o) => H.boulevardPark(k, 180, 130, 77, o) });
  }
  {
    const [x, z] = real("murouj");
    add({ name: "Murouj", w: 120, d: 80, at: () => around(x, z, 360, 12), spot: spot("Murouj", 0, 40 + 10, Math.PI), build: (k, o) => H.murouj(k, 120, 80, 21, o) });
    const [gx, gz] = real("golf");
    add({ name: "Sahara Golf", w: 200, d: 120, at: () => around(gx, gz, 420, 14), build: (k, o) => H.golf(k, 200, 120, 22, o) });
  }
  {
    const [x, z] = real("rasAlArd");
    add({
      name: "Ras Al Ard Sea Club", w: 60, d: 36, floor: sea + 1.1, at: () => byShore(map, x, z, 36, 8, true), spot: spot("Ras Al-Ard Sea Club", 0, 18 + 9, Math.PI),
      build: (k, o, y) => {
        quay(k, 60, 36, y, sea);
        H.seaClub(k, 60, 36, { ar: "نادي رأس الأرض البحري", en: "Ras Al-Ard Sea Club" }, 41, o);
        k.place(-14, 0, -18, 0, () => H.jetty(k, outTo(k, map, 0, 46, -1), 3, sea - y, 3, 42, o));
      },
    });
  }
  {
    // on the road out to Mutla Ridge: a karak stall on the shoulder, and the cars pulled up at it
    const [x, z] = W(-398, -480);
    add({
      name: "Karak on the Mutla road", w: 22, d: 9, at: () => byRoad(plan, "r80", x, z, 4.5), spot: spot("Karak stall (Mutla Road)", 0, 4.5 + 3, Math.PI),
      build: (k, o) => {
        k.place(-5, 0, -1, 0, () => H.karakStall(k, 80, o));
        k.lod(1);
        k.place(3.5, 0, 0.5, 0.12, () => parked(k, "suv", 0));
        k.place(7.8, 0, 0.8, -0.1, () => parked(k, "pickup", 0));
      },
    });
  }
  // Kubbar: the island's own ground, its lighthouse and jetty, boats round it (put down as it is, out at sea)
  add({
    name: "Kubbar", w: KUBBAR.r * 2, d: KUBBAR.r * 2, force: true, at: () => [{ x: KUBBAR.x, z: KUBBAR.z, yaw: 0 }],
    spot: spot("Kubbar Island", -KUBBAR.r * 0.55, 0, Math.PI / 2),
    build: (k, o, y) => k.place(0, -y, 0, 0, () => H.kubbar(k, (lx, lz) => isleHeight(KUBBAR, KUBBAR.x + lx, KUBBAR.z + lz, sea), a => shoreAt(KUBBAR, a), KUBBAR.r, sea, 7, o)),
  });
  return out;
}
