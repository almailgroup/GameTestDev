import * as THREE from "three";
import { PROP_SPOTS } from "../env/propSpots";
import type { Hangout } from "../kuwait/metro/hangouts";
import type { Metro } from "../kuwait/metro/Metro";
import type { Road } from "../traffic/roads";
import { Pockets, type PocketDef, type PocketLife, type Spec } from "./Pockets";
import { roadClass, stripRoads, type RoadClass } from "./rhythm";
import { fromLatLon, onLifeSite, PLACE, REAL, type LifeSite } from "./sites";
import { Cups, type Sip } from "./Sip";
import { Wildlife, type Ground, type P2 } from "./Wildlife";

/**
 * The city's ambient life, put together: the social pockets (Pockets), the cups in people's hands
 * (Cups), the animals (Wildlife), and which roads are the café strips (for the traffic's late-night
 * rush). Built once the city and the country are; `update` each frame after the crowd's.
 */

/** the city's ground, as the life layer asks it */
export interface CityProbes {
  /** room to stand (CityLife.clear) */
  clear(x: number, z: number): boolean;
  /** on (or within r of) a road people walk beside */
  onRoad(x: number, z: number, r: number): boolean;
  floor(x: number, z: number): number;
  /** metres in from the coast (negative: out to sea) */
  coast(x: number, z: number): number;
  /** inside the city's ground */
  contains(x: number, z: number): boolean;
  sea: number;
}

/** the country's ground */
export interface CountryProbes {
  height(x: number, z: number): number;
  /** dry land in Kuwait, `m` metres in from the coast */
  land(x: number, z: number, m: number): boolean;
  onRoad(x: number, z: number, r: number): boolean;
}

export interface LifeOptions {
  mobile?: boolean;
  metro?: (Pick<Metro, "lifePlaces" | "hangouts"> & { placeSites?: Metro["placeSites"] }) | null;
  city?: CityProbes | null;
  country?: CountryProbes | null;
  /** the crowd's director, for the pockets' seats */
  life?: PocketLife | null;
  /** the ezbas' pens out in the country (x, z) */
  pens?: P2[];
}

const hash = (x: number, z: number, salt = 0) => {
  let t = (Math.floor(x * 7.3) * 73856093) ^ (Math.floor(z * 7.3) * 19349663) ^ (salt * 83492791);
  t = Math.imul(t ^ (t >>> 16), 0x85ebca6b); t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35);
  return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
};

/** a piece's own (lx, lz) in the world: +z its own front */
const local = (p: { x: number; z: number; yaw: number }, lx: number, lz: number): P2 => {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return [p.x + lx * c + lz * s, p.z - lx * s + lz * c];
};

/** Which of `roads` are commercial strips (shops, cafés and drive-thrus along them), as a class for the traffic. */
export function classifyRoads(roads: Road[], hangouts: Hangout[]): (road: Road) => RoadClass {
  const strip = stripRoads(roads, hangouts.filter(h => h.kind === "queue" || h.kind === "browse"));
  const map = new Map<Road, RoadClass>();
  roads.forEach((r, i) => map.set(r, roadClass(r, strip[i])));
  return r => map.get(r) ?? roadClass(r);
}

export class Life {
  readonly pockets: Pockets | null;
  readonly wildlife: Wildlife;
  readonly cups: Cups;
  private readonly seen = new Set<string>();
  /** the parks the city built itself (Metro.placeSites): their lawns' picnic spots, now the pockets' */
  private readonly built: { name: string; lawns: { x: number; z: number; heading: number }[] }[] = [];

  constructor(scene: THREE.Scene, private readonly o: LifeOptions, crowdSize = 40) {
    const city = o.city ?? null;
    this.cups = new Cups(scene, crowdSize);
    this.wildlife = new Wildlife(scene, { mobile: o.mobile });
    // the pockets: on the city's ground, their seats handed to the crowd
    if (city && o.life) {
      this.adopt();
      const busy = grid((o.metro?.hangouts ?? []).filter(h => !h.shut));
      this.pockets = new Pockets(scene, {
        clear: (x, z) => city.contains(x, z) && city.coast(x, z) > 1.5 && city.floor(x, z) > city.sea + 0.05 && city.clear(x, z),
        onRoad: (x, z, r) => city.onRoad(x, z, r),
        floor: (x, z) => city.floor(x, z),
        busy: (x, z, r) => busy(x, z, r),
      }, o.life, o.mobile);
    } else this.pockets = null;
    if (city) this.plan(city);
    this.herds();
  }

  /** The pockets and the animals of the city: from the pieces Metro built, and the named places (registered or stood in for). */
  private plan(city: CityProbes): void {
    const pk = this.pockets, wild = this.wildlife, places = this.o.metro?.lifePlaces ?? [];
    const onLand = (m: number) => (x: number, z: number) => city.contains(x, z) && city.coast(x, z) > m;
    // (dry: on the land the map has, and above the water, which a marina's basin cuts into it)
    const stand: Ground = { ok: (x, z) => onLand(1.5)(x, z) && city.floor(x, z) > city.sea + 0.05 && !city.onRoad(x, z, 0.5) && city.clear(x, z), floor: (x, z) => city.floor(x, z), sea: city.sea };
    // (gulls stand on the sea wall and the shore: dry, but near the water)
    const shore: Ground = { ...stand, ok: (x, z) => city.coast(x, z) < 9 && stand.ok(x, z) };
    // strays: round the dumpsters (some of them) and the co-ops' car parks
    for (const s of PROP_SPOTS.list) {
      if (s.kind !== "dumpster" || !city.contains(s.x, s.z)) continue;
      const h = hash(s.x, s.z, 1);
      if (h > 0.42) continue;
      wild.add({ kind: "strays", x: s.x, z: s.z, r: 5, ground: stand, cats: h < 0.12 ? 2 : 1, seed: Math.floor(h * 1e6) });
    }
    places.forEach((p, i) => {
      if (p.kind === "coop") {
        const [x, z] = local(p, 0, p.d / 2 - 7);
        wild.add({ kind: "strays", x, z, r: 14, ground: stand, cats: 2 + (i % 3), seed: 900 + i });
      }
      if (p.kind === "corniche" && i % 3 === 0) {
        const [x, z] = local(p, 0, -6.5), over = local(p, 0, -70);
        wild.add({ kind: "gulls", x, z, r: 22, ground: shore, gulls: 4 + (i % 3), over, seed: 1200 + i });
      }
      if (p.kind === "waterfront") {
        const [x, z] = local(p, 0, -p.d / 2 + 4), over = local(p, 0, -p.d / 2 - 45);
        wild.add({ kind: "gulls", x, z, r: 30, ground: shore, gulls: 6, over, seed: 1300 + i });
      }
    });
    if (!pk) { this.sites(city, shore); return; }
    let seed = 50;
    for (const p of places) {
      const def = (name: string, specs: Spec[]): PocketDef => ({ name, x: p.x, z: p.z, yaw: p.yaw, specs, seed: seed++ });
      // Souk Al-Mubarakiya: tea at the stalls' tables, and people standing talking over a glass
      if (p.kind === "souq") pk.add(def(PLACE.souq, [
        { kind: "cafe", n: 7, box: [-p.w / 2 - 12, p.w / 2 + 12, -p.d / 2 - 12, p.d / 2 + 12], does: "souq", tea: 0.85 },
        { kind: "chat", n: 4, box: [-p.w / 2 - 6, p.w / 2 + 6, -p.d / 2 - 6, p.d / 2 + 6], does: "souq", tea: 0.6, room: 3 },
      ]));
      // the Corniche: families on the grass by the beach after sunset, groups on the promenade, a café table by a kiosk
      if (p.kind === "corniche") pk.add(def(PLACE.corniche, [
        { kind: "picnic", n: 2, box: [-p.w / 2 + 4, p.w / 2 - 4, -18, -10], does: "picnic", tea: 0.7, grass: true },
        { kind: "chat", n: 2, box: [-p.w / 2 + 5, p.w / 2 - 5, -3.5, 3.5], does: "promenade", tea: 0.4, room: 3 },
        { kind: "cafe", n: 1, box: [-p.w / 2 + 6, p.w / 2 - 6, 2.5, 5.5], does: "cafe", tea: 0.5 },
      ]));
      // the Marina Crescent: café terraces round the marina, people walking and talking
      if (p.kind === "waterfront") pk.add(def(PLACE.marina, [
        { kind: "cafe", n: 10, box: [-p.w / 2 + 8, p.w / 2 - 8, -p.d / 2 + 9, -p.d / 2 + 22], does: "cafe", tea: 0.35 },
        { kind: "chat", n: 4, box: [-p.w / 2 + 8, p.w / 2 - 8, -p.d / 2 + 8, -p.d / 2 + 24], does: "promenade", tea: 0.3, room: 3 },
        { kind: "stroll", n: 1, box: [-p.w / 2 + 10, p.w / 2 - 10, -p.d / 2 + 10, -p.d / 2 + 20], does: "promenade", room: 6 },
      ]));
    }
    this.sites(city, shore);
  }

  /**
   * The parks the city lays out itself (Al Shaheed Park, Green Island: Metro.placeSites): their open
   * lawns' picnic spots (a ring of people talking with a seat beside it) become the pockets' picnics
   * (a rug, a dallah, chairs, set out after sunset), and their café terraces' seats get a cup.
   */
  private adopt(): void {
    const m = this.o.metro;
    for (const name of [PLACE.shaheed, PLACE.green]) {
      const r = m?.placeSites?.[name];
      if (!m || !r) continue;
      const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
      const mine = m.hangouts.filter(h => {
        const dx = h.x - r.x, dz = h.z - r.z;
        return Math.abs(dx * c - dz * s) <= r.w / 2 && Math.abs(dx * s + dz * c) <= r.d / 2;
      });
      const lawns: { x: number; z: number; heading: number }[] = [];
      for (const h of mine) {
        if (h.kind === "chat" && h.r >= 1.5 && h.room >= 4) {
          h.shut = true;
          for (const o of mine) if (o.kind === "sit" && Math.abs(o.r - 1) < 0.05 && (o.x - h.x) ** 2 + (o.z - h.z) ** 2 < 4.2 ** 2) o.shut = true;
          lawns.push({ x: h.x, z: h.z, heading: h.heading });
        } else if (h.kind === "sit" && h.r <= 0.55 && h.room <= 1) {
          h.does = "cafe";
          h.cup = hash(h.x, h.z, 5) < 0.4 ? "tea" : "coffee";
        }
      }
      this.built.push({ name, lawns });
    }
  }

  /** The named places: each one its builder registers (now or later), and until then the life layer's own stand-in. */
  private sites(city: CityProbes, shore: Ground): void {
    const pk = this.pockets, wild = this.wildlife;
    // (stand-ins: Souq Sharq's cafés and gulls where it really is; Al Shaheed Park's picnics on whatever
    // open ground is there; Green Island's gulls on the shore nearest where it really is)
    const sharq = fromLatLon(...REAL[PLACE.sharq]!), shaheed = fromLatLon(...REAL[PLACE.shaheed]!), green = fromLatLon(...REAL[PLACE.green]!);
    pk?.add({ name: PLACE.sharq, x: sharq[0], z: sharq[1], yaw: 0, seed: 71, stand: true, specs: [
      { kind: "cafe", n: 7, box: [-45, 45, -45, 45], does: "cafe", tea: 0.4 },
      { kind: "chat", n: 3, box: [-40, 40, -40, 40], does: "promenade", tea: 0.3, room: 3 },
    ] });
    const built = (name: string) => this.built.find(b => b.name === name);
    if (!built(PLACE.shaheed)) pk?.add({ name: PLACE.shaheed, x: shaheed[0], z: shaheed[1], yaw: 0.6, seed: 72, stand: true, specs: parkSpecs(70, true) });
    // (the city's own parks: a family's rug out on each of their lawns, where the park left room for one)
    for (const b of this.built) b.lawns.forEach((l, i) => pk?.add({
      name: b.name, x: l.x, z: l.z, yaw: l.heading, seed: 400 + this.built.indexOf(b) * 40 + i,
      specs: [{ kind: "picnic", n: 1, box: [-1.5, 1.5, -1.5, 1.5], does: "picnic", tea: 0.7, grass: false }],
    }));
    const sea = (x: number, z: number): P2 => {
      for (let r = 30; r <= 260; r += 20) for (let a = 0; a < 16; a++) {
        const px = x + Math.sin(a / 16 * 6.283) * r, pz = z + Math.cos(a / 16 * 6.283) * r;
        if (city.coast(px, pz) < -25) return [px, pz];
      }
      return [x, z - 80];
    };
    const coastNear = (x: number, z: number): P2 | null => {
      for (let r = 0; r <= 400; r += 12) for (let a = 0; a < (r ? 24 : 1); a++) {
        const px = x + Math.sin(a / 24 * 6.283) * r, pz = z + Math.cos(a / 24 * 6.283) * r, c = city.coast(px, pz);
        if (c > 1 && c < 6) return [px, pz];
      }
      return null;
    };
    const gulls = (name: string, x: number, z: number, n: number, seed: number) => {
      const at = coastNear(x, z);
      if (at) wild.add({ kind: "gulls", x: at[0], z: at[1], r: 30, ground: shore, gulls: n, over: sea(at[0], at[1]), seed });
      this.seen.add(name);
    };
    gulls(PLACE.sharq, sharq[0], sharq[1], 9, 81);
    let greenStand = true;
    // the builders' own: their pockets in place of the stand-ins
    onLifeSite(s => {
      if (!city.contains(s.x, s.z)) return;
      pk?.replace(s.name);
      if (s.name === PLACE.green) greenStand = false;
      const specs = siteSpecs(s);
      if (specs.length) pk?.add({ name: s.name, x: s.x, z: s.z, yaw: s.yaw ?? 0, specs, seed: 100 + Math.floor(hash(s.x, s.z) * 1000) });
      if (s.gulls || s.name === PLACE.green) gulls(`${s.name}@${s.x}`, s.x, s.z, 10, 90 + Math.floor(hash(s.x, s.z, 2) * 100));
    });
    // (Green Island's gulls on its own shore when the city built it, else on the shore nearest where it really is)
    const gi = this.o.metro?.placeSites?.[PLACE.green];
    if (gi && greenStand) gulls(PLACE.green, gi.x, gi.z, 12, 82);
    else if (greenStand) gulls(PLACE.green, green[0], green[1], 10, 82);
  }

  /** the herds outside the ezbas' pens, in the desert */
  private herds(): void {
    const c = this.o.country;
    if (!c) return;
    const ground: Ground = { ok: (x, z) => c.land(x, z, 3) && !c.onRoad(x, z, 5), floor: (x, z) => c.height(x, z) };
    (this.o.pens ?? []).forEach(([x, z], i) => {
      // grazing outside the fence, on the side clear of the track
      let best: P2 | null = null, most = -1;
      for (let a = 0; a < 8; a++) {
        const t = a / 8 * Math.PI * 2, hx = x + Math.sin(t) * 62, hz = z + Math.cos(t) * 62;
        let n = 0;
        for (let k = 0; k < 9; k++) if (ground.ok(hx + Math.sin(k * 0.7) * 22 * (k / 9), hz + Math.cos(k * 0.7) * 22 * (k / 9))) n++;
        if (n > most) { most = n; best = [hx, hz]; }
      }
      if (!best || most < 5) return;
      const kind = (200 + i) % 3;
      this.wildlife.add({ kind: "herd", x: best[0], z: best[1], r: 34, ground, camels: kind === 1 ? 0 : 4 + (i % 3), sheep: kind === 0 ? 0 : 9 + (i % 4), keepOut: [x, z, 30], seed: 300 + i });
    });
  }

  /** Each frame, after the crowd: the pockets, the cups and the animals. */
  update(dt: number, camera: THREE.Camera, focus: THREE.Vector3, hour: number, heat: number, people: Iterable<{ sip?: Sip; cup?: "coffee" | "tea" | "water"; away?: boolean }>, inCity: boolean): void {
    if (inCity) this.pockets?.update(camera, focus, hour, heat);
    else if (this.pockets) this.pockets.group.visible = false;
    if (this.pockets && inCity) this.pockets.group.visible = true;
    this.cups.update(people);
    this.wildlife.update(dt, focus, camera);
  }
}

/** a park's plan: picnics on its lawns, people walking and talking (`grass`: lay grass patches, the ground having none) */
function parkSpecs(r: number, grass: boolean): Spec[] {
  return [
    { kind: "picnic", n: 7, box: [-r, r, -r * 0.6, r * 0.6], does: "picnic", tea: 0.7, grass },
    { kind: "chat", n: 3, box: [-r, r, -r * 0.6, r * 0.6], does: "promenade", tea: 0.3, room: 3 },
    { kind: "stroll", n: 1, box: [-r * 0.5, r * 0.5, -r * 0.3, r * 0.3], does: "promenade", room: 6 },
  ];
}

/** what a registered place holds, by what goes on there (or its name) */
function siteSpecs(s: LifeSite): Spec[] {
  const r = Math.max(12, s.r), does = s.does ?? (s.name === PLACE.shaheed || s.name === PLACE.green ? { picnic: 1, promenade: 1 } : s.name === PLACE.souq || s.name === PLACE.sharq || s.name === PLACE.marina ? { cafe: 1 } : {});
  const out: Spec[] = [], n = (w: number | undefined, k: number) => Math.round((w ?? 0) * k * Math.min(2, r / 50));
  if (does.picnic) out.push({ kind: "picnic", n: Math.max(1, n(does.picnic, 6)), box: [-r, r, -r, r], does: "picnic", tea: 0.7, grass: !s.lawn });
  if (does.cafe) out.push({ kind: "cafe", n: Math.max(1, n(does.cafe, 7)), box: [-r, r, -r, r], does: "cafe", tea: 0.4 });
  if (does.souq) out.push({ kind: "cafe", n: Math.max(1, n(does.souq, 6)), box: [-r, r, -r, r], does: "souq", tea: 0.85 });
  if (does.promenade) {
    out.push({ kind: "chat", n: Math.max(1, n(does.promenade, 3)), box: [-r, r, -r, r], does: "promenade", tea: 0.3, room: 3 });
    out.push({ kind: "stroll", n: 1, box: [-r * 0.6, r * 0.6, -r * 0.6, r * 0.6], does: "promenade", room: 6 });
  }
  return out;
}

/** is someone else's place (a hangout) within r of a point? */
function grid(list: Hangout[]): (x: number, z: number, r: number) => boolean {
  const CELL = 16, cells = new Map<number, Hangout[]>();
  const key = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096);
  for (const h of list) {
    const k = key(Math.floor(h.x / CELL), Math.floor(h.z / CELL));
    (cells.get(k) ?? cells.set(k, []).get(k)!).push(h);
  }
  return (x, z, r) => {
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
      for (const h of cells.get(key(cx, cz)) ?? []) if ((h.x - x) ** 2 + (h.z - z) ** 2 < r * r) return true;
    }
    return false;
  };
}
