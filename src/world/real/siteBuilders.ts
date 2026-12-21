/**
 * Real-size Kuwait's landmarks and sites, built: for each of sites.ts's `build` keys, the default
 * game's own pieces (kit/lib/landmarks, skyline, heritage, places, desert, commerce, props) put
 * together as the small world puts them together (kuwait/metro/Metro.ts's old town, metro/places.ts,
 * kuwait/heritage.ts, Failaka.ts, Outskirts.ts, country/Country.ts's border posts), here on the real
 * ground at the real place.
 *
 * A builder draws in the site's own frame (sites.ts: its middle at 0, its front along +z), in its own
 * metres: the frame is scaled by the site's `scale` (the landmarks and the skyline were drawn at six
 * tenths of life: they're built 1 / 0.6 larger, real size). What it needs of the ground it asks `c`,
 * in the same frame and metres.
 */
import { Kit, rng } from "../kit/Kit";
import * as marks from "../kit/lib/landmarks";
import * as sky from "../kit/lib/skyline";
import * as H from "../kit/lib/heritage";
import * as places from "../kit/lib/places";
import * as desert from "../kit/lib/desert";
import * as shops from "../kit/lib/commerce";
import * as props from "../kit/lib/props";
import * as malls from "../kit/lib/malls";
import type { Life } from "../kit/lib/places";
import { GREEN_EDGE, SHAHEED_STRIP, sitePoint, type P2, type Site } from "./sites";
import { ASSIMA_STREET, MARINA_BASIN, MARINA_BRIDGE, MARINA_FINGERS } from "./sitesCity";

/** what a builder may ask of where it's building, in the site's own frame and metres */
export interface SiteCtx {
  site: Site;
  /** the ground's height at a point, over the frame's 0 */
  ground(u: number, v: number): number;
  /** the sea's height, over the frame's 0 */
  sea: number;
  /** how far a point is from the coast (+ land, − sea), real metres */
  coast(u: number, v: number): number;
  /** is a point on a road (within r real metres of one)? */
  onRoad(u: number, v: number, r: number): boolean;
  /** the lamps, floodlights and the places people gather (world) */
  life: Life;
  /** a ferry site's pier deck height (world), once the builder's set it */
  pierTop?: number;
}

/** a site's builder: all at once, or (a generator) a part at a time, stopping after each part so a big site's spread over a few frames */
type Builder = (k: Kit, c: SiteCtx) => void | Generator<void, void, unknown>;
const TAU = Math.PI * 2;

/** how far the water runs out from (u, v) along the frame's heading `a` before it's deep (coast below `deep`), m of the frame */
function outTo(c: SiteCtx, u: number, v: number, a: number, max: number, deep = -18): number {
  let s = 0;
  while (s < max && c.coast(u + Math.sin(a) * s, v + Math.cos(a) * s) > deep) s += 2;
  return s;
}

const SKYLINE: Record<string, (k: Kit) => void> = {
  nbk: sky.nbkTower, arraya: sky.arrayaTower, kipco: sky.kipcoTower, crystal: sky.crystalTower, cbk: sky.centralBank,
  kia: sky.kiaTower, tijaria: sky.tijariaTower, alshaya: sky.burjAlshaya, awadi: sky.darAlAwadi, jon: sky.alJonTower, panasonic: sky.panasonicTower,
};

/** the camps, pens and fields' things left about outside, on the ground and off the roads */
function about(k: Kit, c: SiteCtx, u: number, v: number, yaw: number, build: () => void): void {
  if (c.onRoad(u, v, 6) || c.coast(u, v) < 20) return;
  k.place(u, c.ground(u, v), v, yaw, build);
}

/** Failaka's heritage village: lanes of courtyard houses round a small square with its mosque (as Failaka.ts has it) */
function failakaVillage(k: Kit, c: SiteCtx): void {
  const rnd = rng(1990), life = c.life, vr = 62;
  const dry = (u: number, v: number, m = 6) => c.coast(u, v) > m && c.ground(u, v) > c.sea + 0.35;
  k.lod(0);
  k.quad([-14, 0.03, 12], [14, 0.03, 12], [14, 0.03, -12], [-14, 0.03, -12], "#d9c19a");
  k.place(0, 0, -19, 0, () => places.mudMosque(k, life));
  k.place(-8, 0, 4, 0.3, () => places.diwaniyaShade(k, life));
  k.place(8, 0, 6, 0, () => {
    k.lod(1);
    k.cyl(0, 0, 0, 1.3, 0.9, "#b8946a", { seg: 10 });
    k.solid(0, 0, 2.4, 2.4, 0, 0.9);
    for (const s of [-1, 1]) k.beam(s * 1.1, 0.9, 0, s * 1.1, 2.6, 0, 0.14, "#6b4a30");
    k.beam(-1.2, 2.6, 0, 1.2, 2.6, 0, 0.14, "#6b4a30");
  });
  for (const [x, z] of [[-12, -8], [12, -9], [11, 10], [-12, 10]] as const) k.place(x, 0, z, 0, () => props.datePalm(k, 6 + rnd() * 2, Math.floor(rnd() * 1e6)));
  { const p = k.toWorld(0, 0, 0); life.hangouts.push({ kind: "stroll", x: p.x, y: p.y, z: p.z, heading: 0, r: 10, room: 6 }); }
  let n = 0;
  for (let row = -2; row <= 2; row++) for (let col = -3; col <= 3; col++) {
    if (Math.abs(row) <= 1 && Math.abs(col) <= 1) continue;
    const w = 11 + rnd() * 5, d = 10 + rnd() * 4, x = col * 19 + (rnd() - 0.5) * 2, z = row * 20 + (rnd() - 0.5) * 2;
    if (Math.hypot(x, z) > vr - 8) continue;
    if (![[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([a, b]) => dry(x + a! * w / 2, z + b! * d / 2, 10))) continue;
    k.place(x, c.ground(x, z), z, row > 0 ? Math.PI : row < 0 ? 0 : col > 0 ? -Math.PI / 2 : Math.PI / 2, () => places.mudHouse(k, w, d, 4000 + n++, life));
  }
  for (const [x, z] of [[-10, -12], [10, -12], [-10, 12], [10, 12], [0, 30], [0, -30], [-30, 0], [30, 0]] as const) {
    if (!dry(x, z, 8)) continue;
    k.lod(1);
    k.beam(x, 0, z, x, 3.4, z, 0.12, "#3b3e42");
    k.box(x, 3.2, z, 0.45, 0.55, 0.45, "#ffd27a", { night: 1 });
    k.lampLight(life.lamps, x, 3.5, z);
  }
  k.lod(0);
  k.place(0, 0, 14, 0, () => k.sign(0, 0.4, 0, 6, 1, { ar: "قرية فيلكا التراثية", en: "Failaka Heritage Village", style: "plate", bg: "#6b4a30", fg: "#f4ead8" }, { double: true }));
  // houses broken since 1990, out past the village, and the beach below it
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * TAU + 0.4, d = vr + 25 + rnd() * 40, x = Math.sin(a) * d, z = Math.cos(a) * d;
    if (dry(x, z, 10)) k.place(x, c.ground(x, z), z, rnd() * 6, () => places.brokenHouse(k, 10 + rnd() * 4, 8 + rnd() * 3, 80 + i));
  }
}

/** a ferry's end: the terminal, and the pier from its back out over the water (as places.ts lays them) */
function ferryEnd(name: { ar: string; en: string }): Builder {
  return (k, c) => {
    const len = c.site.pier ?? 60;
    // (the deck a little over the sea, or over the shore where that's higher)
    const top = Math.max(c.sea + 1.4, c.ground(0, -9) + 0.15);
    c.pierTop = top;
    k.place(0, 0, 0, 0, () => places.ferryTerminal(k, c.life, () => 0.5));
    k.place(0, 0, -9, Math.PI, () => places.ferryPier(k, len, 7, top, c.life, name));
  };
}

function seaClub(name: { ar: string; en: string }, seed: number): Builder {
  return (k, c) => {
    H.seaClub(k, 60, 36, name, seed, c.life);
    const jet = outTo(c, -14, -18, Math.PI, 46, -10);
    if (jet > 8 && jet < 46) k.place(-14, 0, -18, 0, () => H.jetty(k, jet + 6, 3, c.sea, 3, seed + 1, c.life));
  };
}

function camp(seed: number, i: number): Builder {
  return (k, c) => {
    desert.camp(k, 50, 40, seed);
    const rnd = rng(seed * 7 + 1);
    for (let j = 0; j < 3; j++) about(k, c, 34 + j * 3, (rnd() - 0.5) * 30, rnd() * 6, () => (rnd() < 0.5 ? desert.quadBike(k, ["#c8102e", "#f2c62a", "#1d6fb8", "#2f8f4e"][j % 4]!) : desert.buggy(k, ["#f28c28", "#1d6fb8", "#c8102e"][j % 3]!)));
    if (i % 3 === 0) about(k, c, -36, 8, rnd() * 6, () => desert.waterTanker(k));
  };
}

const BUILDERS: Record<string, Builder> = {
  // ---- the old town's landmarks --------------------------------------------------------------------
  towers: k => marks.kuwaitTowers(k),
  hamra: k => marks.alHamra(k),
  liberation: k => marks.liberationTower(k),
  mosque: (k, c) => marks.grandMosque(k, c.site.w!, c.site.d!),
  seif: (k, c) => marks.seifPalace(k, c.site.w!, c.site.d!),
  assembly: (k, c) => marks.nationalAssembly(k, c.site.w!, c.site.d!),
  sharq: (k, c) => marks.souqSharq(k, c.site.w!, c.site.d!, c.coast(0, c.site.d! / 2 + 30) < -8),
  jacc: k => sky.jacc(k, 90, 50),
  // Souk Al-Mubarakiya: rows of shaded alleys of stalls, the grills and the shawarma at their end
  *souq(k, c) {
    for (const x of [-42, 0]) for (let i = 0; i < 6; i++) { k.place(x, 0, -27.5 + i * 11, 0, () => { shops.souqAlley(k, 40, 90 + i + (x ? 0 : 10)); }); yield; }
    k.place(34, 0, -10, -Math.PI / 2, () => shops.grillSeating(k, 95));
    k.place(34, 0, 8, -Math.PI / 2, () => shops.shawarmaStand(k, 96));
    for (let i = 0; i < 6; i++) { const p = k.toWorld(-21, 0, -27.5 + i * 11); c.life.hangouts.push({ kind: "browse", x: p.x, y: p.y, z: p.z, heading: Math.PI / 2, r: 18, room: 6 }); }
  },
  // (over its own outline, stepping in as it climbs to the sloping crown, as built; Assima Mall is a site of its own, beside it)
  assima: (k, c) => malls.steppedTower(k, c.site.poly!, c.ground, 290, { seed: 2023, glass: "#5b8199", tiers: [[0.58, 0], [0.8, 1.6], [0.93, 3.2], [1, 4.6]], fall: 24, high: 1, mast: 12, sparkle: 360 }),
  // ---- the malls (kit/lib/malls: drawn over their outlines, in the world's frame) -----------------------
  *avenues(k, c) { yield* malls.avenuesSteps(k, c.site.poly!, c.site.x, c.site.z, c.ground, c.life); },
  marinaMall: (k, c) => malls.marinaMall(k, c.site.poly!, c.site.x, c.site.z, c.ground, c.life),
  marinaCrescent: (k, c) => {
    const s = c.site, at = (p: P2): P2 => [p[0] - s.x, p[1] - s.z];
    malls.marinaCrescent(k, s.poly!, s.x, s.z, c.ground, c.life, MARINA_BASIN);
    // the bridge over the Gulf Road to the mall, its floor clear over the road's highest point under it
    const [a, b] = MARINA_BRIDGE.map(at) as [P2, P2];
    let top = 0;
    for (let t = 0; t <= 1; t += 0.05) top = Math.max(top, c.ground(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t));
    malls.marinaBridge(k, a, b, top + 7.5, c.ground, (u, v) => !c.onRoad(u, v, 2.5));
    // the yachts in their berths, both sides of each finger pontoon (where it's water)
    const rnd = rng(2004), spots: [number, number, number][] = [];
    for (const [r0, r1] of MARINA_FINGERS) {
      const [ax, az] = at(r0), [bx, bz] = at(r1), L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
      for (let t = 8; t < L - 3; t += 6.5) for (const sd of [-1, 1]) {
        if (rnd() < 0.22) continue;
        const off = 2 + 8 + rnd() * 2, x = ax + dx * t - dz * off * sd, z = az + dz * t + dx * off * sd;
        if (c.coast(x, z) < -4) spots.push([x, z, Math.atan2(-dz * sd, dx * sd) + (rnd() - 0.5) * 0.06]);
      }
    }
    malls.moored(k, spots, c.sea, 2004);
  },
  mall360: (k, c) => malls.mallBlock(k, c.site.poly!, c.ground, c.life, { h: 24, name: { ar: "مجمع 360", en: "360 Mall" }, seed: 360, dome: 20, domeAt: [1645 - c.site.x, 11655 - c.site.z], green: true, vault: false, doors: 4 }),
  mall360x: (k, c) => malls.mallBlock(k, c.site.poly!, c.ground, c.life, { h: 22, name: { ar: "مجمع 360", en: "360 Mall" }, seed: 361, dome: 30, domeAt: [1985 - c.site.x, 11700 - c.site.z], green: true, vaults: [[[1945 - c.site.x, 11600 - c.site.z], [2235 - c.site.x, 11600 - c.site.z], 40]], doors: 3 }),
  assimaMall: (k, c) => {
    const at = (p: P2): P2 => [p[0] - c.site.x, p[1] - c.site.z], st = ASSIMA_STREET.map(at);
    malls.mallBlock(k, c.site.poly!, c.ground, c.life, { h: 34, name: { ar: "مجمع العاصمة", en: "Assima Mall" }, seed: 2023, stone: "#d9d2c4", vaults: st.slice(1).map((b, i) => [st[i]!, b, 26] as [P2, P2, number]), doors: 4 });
  },
  fanar: (k, c) => malls.mallBlock(k, c.site.poly!, c.ground, c.life, { h: 22, name: { ar: "مجمع الفنار", en: "Al Fanar Mall" }, seed: 1999, dome: 12, doors: 3 }),
  cube: (k, c) => malls.mallBlock(k, c.site.poly!, c.ground, c.life, { h: 20, name: { ar: "ذا كيوب مول", en: "The Cube Mall" }, seed: 2016, stone: "#e9e7e2", doors: 3 }),
  magic: (k, c) => malls.mallBlock(k, c.site.poly!, c.ground, c.life, { h: 18, name: { ar: "مجمع الكويت ماجيك", en: "Kuwait Magic Mall" }, seed: 2015, dome: 10, doors: 3 }),
  boursa: (k, c) => malls.mallBlock(k, c.site.poly!, c.ground, c.life, { h: 38, name: { ar: "بورصة الكويت", en: "Boursa Kuwait" }, seed: 1983, stone: "#cdbb98", vault: false, doors: 2 }),
  arabiya: (k, c) => malls.ringTower(k, c.site.poly!, c.ground, 150, { seed: 2009, glass: "#4f7f97", taper: 2, mast: 10, podium: 8, sparkle: 140 }),
  // ---- the heritage on the Gulf Road ---------------------------------------------------------------
  museum: (k, c) => H.nationalMuseum(k, 72, 58, c.life),
  sadu: (k, c) => H.saduHouse(k, 22, 20, c.life),
  fishmarket: (k, c) => {
    const s = c.site, pier = Math.max(14, outTo(c, -6, s.d! / 2, 0, 44));
    k.place(-6, 0, 0, 0, () => H.fishMarket(k, s.w! - 12, s.d! - 2, pier, c.sea, 1961, c.life));
    k.place(s.w! / 2 - 4, 0, -2, 0, () => H.karakStall(k, 62, c.life));
  },
  // ---- the parks and places ------------------------------------------------------------------------
  *shaheed(k, c) { yield* k.steps(0, 0.12, 0, 0, places.shaheedParkSteps(k, SHAHEED_STRIP, c.life, 965)); },
  green: (k, c) => {
    const N = GREEN_EDGE.length;
    const edge = (a: number) => {
      const f = ((a / TAU) % 1 + 1) % 1 * N, i = Math.floor(f) % N, t = f - Math.floor(f);
      return GREEN_EDGE[i]! + (GREEN_EDGE[(i + 1) % N]! - GREEN_EDGE[i]!) * t;
    };
    // (the amphitheatre looks north, out over the Gulf; the bridge, if the island's cut off, to the shore south)
    places.greenIsland(k, edge, Math.PI, 0, c.life, 1988);
    const len = 26, d0 = edge(0) - 4;
    if (c.coast(0, d0 + len / 2) < 0) k.place(0, 0, d0 + len / 2, 0, () => places.islandBridge(k, len, c.life));
  },
  ascc: (k, c) => places.culturalCentre(k, 150, 88, c.life, 2018),
  science: (k, c) => {
    // (its boardwalk reaches out behind it over the water)
    const deck = Math.max(7, Math.min(24, outTo(c, 0, -23, Math.PI, 40, -1) + 6));
    places.scientificCenter(k, 104, 46, deck, c.life, 2000);
  },
  ferrySalmiya: ferryEnd({ ar: "عبارة فيلكا", en: "Ferry to Failaka" }),
  ferryFailaka: ferryEnd({ ar: "عبارة الكويت", en: "Ferry to Kuwait City" }),
  stadiumJaber: (k, c) => places.stadium(k, { L: 184, W: 150, depth: 24, height: 26, roof: true, track: true, seats: ["#1f5fa8", "#2f7fc8"], name: { ar: "استاد جابر الأحمد الدولي", en: "Jaber Al-Ahmad International Stadium" } }, c.life),
  stadiumClub: (k, c) => places.stadium(k, { L: 150, W: 118, depth: 18, height: 17, roof: false, track: false, seats: ["#e8a317", "#f2c94c"], name: { ar: "استاد الصداقة والسلام", en: "Al-Sadaqua Walsalam Stadium" } }, c.life),
  // the water towers of Mushrif: groups of the blue-striped mushrooms
  waterTowers: k => { k.place(-26, 0, 0, 0, () => marks.waterTowers(k, 6, 52)); k.place(36, 0, 6, 0, () => marks.waterTowers(k, 3, 2)); },
  tareq: (k, c) => H.tareqRajab(k, 30, 36, 1980, c.life),
  seaClubShaab: seaClub({ ar: "نادي الشعب البحري", en: "Al-Sha'ab Sea Club" }, 70),
  seaClubRas: seaClub({ ar: "نادي رأس الأرض البحري", en: "Ras Al-Ard Sea Club" }, 41),
  // ---- out in the country --------------------------------------------------------------------------
  redFort: (k, c) => H.redFort(k, c.life),
  reserve: (k, c) => H.jahraReserve(k, 150, 110, 19, c.life),
  qurain: (k, c) => H.qurainMuseum(k, 34, 30, 1991, c.life),
  boulevard: (k, c) => H.boulevardPark(k, 180, 130, 77, c.life),
  murouj: (k, c) => H.murouj(k, 120, 80, 21, c.life),
  golf: (k, c) => H.golf(k, 200, 120, 22, c.life),
  kout: (k, c) => H.alKout(k, 140, 72, 33, c.life),
  fishFahaheel: (k, c) => {
    const pier = Math.max(12, outTo(c, -6, 12, 0, 70, -26));
    k.place(-6, 0, 0, 0, () => H.fishMarket(k, 44, 22, pier, c.sea, 1958, c.life));
    k.place(22, 0, -2, 0, () => H.karakStall(k, 81, c.life));
    k.lod(1);
    for (let i = 0; i < 4; i++) k.place(-6 + (i % 2 ? 22 : -22) + i * 3, c.sea - 0.5, 11 + Math.min(pier, 40) + 10 + i * 9, 1.2 + i * 0.7, () => props.dhow(k));
  },
  exhibition: (k, c) => H.oilExhibition(k, 84, 64, c.life),
  khiran: (k, c) => H.khiranCanals(k, 150, 120, 51, c.life),
  // Kubbar: the island's own ground (over what the terrain has of it), its lighthouse, jetty and boats
  kubbar: (k, c) => {
    const R = 170, shore = (a: number) => R * (1 + 0.12 * Math.sin(2 * a + 1) + 0.05 * Math.sin(5 * a));
    const height = (x: number, z: number) => {
      const a = Math.atan2(x, z), f = Math.hypot(x, z) / shore(a);
      return Math.max(c.sea + 2.6 * (1 - f * f) - 0.4, Math.min(c.ground(x, z), c.sea + 3) + 0.05);
    };
    H.kubbar(k, height, shore, R, c.sea, 7, c.life);
  },
  // ---- Failaka ---------------------------------------------------------------------------------------
  failakaVillage,
  ikaros: (k, c) => { places.fortRuins(k, 62, 77); places.greekTemple(k, 78, c.life); },
  dilmun: (k, c) => places.dilmunFootings(k, 30, 24, 79, c.life),
  // ---- the desert --------------------------------------------------------------------------------------
  oilField: (k, c) => {
    const s = c.site, wells = s.seed ?? 5, rnd = rng(400 + wells);
    desert.gatheringCentre(k, 160, 110, 400 + wells);
    for (let i = 0; i < wells; i++) {
      const a = i / wells * TAU + rnd(), r = 170 + rnd() * 260, wx = Math.sin(a) * r, wz = Math.cos(a) * r;
      about(k, c, wx, wz, rnd() * 6, () => (i % 3 === 0 ? desert.pumpjack(k, i) : desert.wellhead(k, i)));
      if (i % 4 === 1) { const h = 44 + rnd() * 26; about(k, c, wx + 60, wz + 30, 0, () => desert.flareStack(k, h)); }
    }
  },
  ezba: (k, c) => {
    const seed = c.site.seed ?? 200, rnd = rng(seed);
    desert.ezba(k, 45, 35, seed);
    for (let j = 0; j < 4; j++) about(k, c, (rnd() - 0.5) * 120, 40 + rnd() * 60, rnd() * 6, () => { k.lod(1); desert.camel(k, seed * 10 + j); });
  },
  // a border post over the highway: the canopy across it, the booths, the flags (as Country.ts has it)
  borderPost: (k, c) => {
    const W = c.site.w ?? 40, h = (W - 8) / 2, name = c.site.name.replace(/ border$/, "");
    const ar: Record<string, string> = { Abdali: "العبدلي", Nuwaiseeb: "النويصيب", Salmi: "السالمي" };
    k.lod(0);
    k.box(0, 7.2, 0, W, 1.2, 24, "#e9e4d8");
    k.box(0, 8.4, 0, W, 0.5, 24, "#1f7a3c");
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box(sx * (W / 2 - 0.6), 0, sz * 10, 1, 7.2, 1, "#d8d2c4"); k.solid(sx * (W / 2 - 0.6), sz * 10, 1, 1, 0, 7.2); }
    k.sign(0, 9.8, 12.1, 30, 2.6, { ar: `منفذ ${ar[name] ?? name}`, en: `${name} Border Post`, style: "highway" });
    k.lod(1);
    for (const lx of [-h + 3.2, -1.8, 1.8, h - 3.2]) { k.box(lx, 0, 0, 1.6, 2.6, 3, "#d6d0c2"); k.box(lx, 2.6, 0, 2, 0.2, 3.4, "#1f7a3c"); k.solid(lx, 0, 1.6, 3, 0, 2.6); }
    k.lod(2);
    for (const lx of [-h + 3.2, 1.8]) k.box(lx + 2.2, 1, 6, 3.6, 0.12, 0.12, "#c8102e");
    for (const sx of [-1, 1]) k.place(sx * (W / 2 + 3), 0, 14, 0, () => props.flagpole(k, 12));
    void c;
  },
  ...Object.fromEntries(Object.entries(SKYLINE).map(([id, b]) => [id, (k: Kit) => b(k)])),
};

/** the builder for a site (null: none by that name) */
export function builderOf(s: Site): Builder | null {
  if (s.build === "camp") return camp(s.seed ?? 100, Number(s.id.replace(/\D/g, "")) - 1);
  return BUILDERS[s.build] ?? null;
}

/** every builder's key (for the tests) */
export const BUILDER_KEYS = [...Object.keys(BUILDERS), "camp"];

/** a point of the site's own frame, in the builder's metres, in the world */
export function framePoint(s: Site, u: number, v: number): [number, number] {
  return sitePoint(s, u * s.scale, v * s.scale);
}
