import * as THREE from "three";
import { Kit, rng, type KitSolid } from "../../kit/Kit";
import { Clearance, limitSign, speedLimit, type RoadSignId } from "../../kit/roadSigns";
import * as props from "../../kit/lib/props";
import * as homes from "../../kit/lib/homes";
import * as shops from "../../kit/lib/commerce";
import * as industry from "../../kit/lib/industry";
import * as desert from "../../kit/lib/desert";
import * as marks from "../../kit/lib/landmarks";
import * as sky from "../../kit/lib/skyline";
import * as heritage from "../../kit/lib/heritage";
import { parked, VEHICLES } from "../../traffic/vehicles";
import type { Road } from "../../traffic/roads";
import { RoadGrid } from "../../traffic/roadnet";
import { STOP_LINE, type SignalHead, type SignalPoint } from "../../traffic/signals";
import type { KuwaitMap } from "../KuwaitMap";
import { along, crossings, distanceTo, Ground, lengths, type P2 } from "./Ground";
import type { Hangout } from "./hangouts";
import type { Site } from "../landmarkSites";
import { bearing, CENTRE, CORE, Net, polar, RING_R, ringName, type Artery } from "./net";
import { buildPlaces, clubStadium, type PierSpot, type Rect } from "./places";

/**
 * Greater Kuwait City, built round the old town's real streets: the Ring Roads and the radial
 * highways, and between them the districts as Kuwait zones them — numbered residential blocks of
 * walled villas (each with its mosque, pocket park and corner grocery), a co-op centre for each
 * district, the apartment-and-shop streets of Hawalli and Salmiya, Shuwaikh's industrial grid,
 * the ministries and towers on the old town's edge, the Gulf Road's corniche, and the causeway.
 */

const ASPHALT = "#47474a", ASPHALT_OLD = "#55534f", PAVING = "#c9c1b0", SHOULDER = "#c2ab80", WHITE = "#e9e7df", YELLOW = "#e0b526";
/**
 * The ground's layers, lowest first: sand shoulders, side streets, collectors, highways, paint,
 * paving. Where two overlap the higher one shows, so a side street can run in under the road it
 * meets and a shoulder can run under everything.
 */
/** the sandy verge either side of a side street, where cars park and bins stand, m */
const VERGE = 2.5;
const SAND_Y = 0.012, STREET_Y = 0.016, MAIN_Y = 0.018, ROAD_Y = 0.02, PAINT_Y = 0.03, PAVE_Y = 0.045;
const DEG = Math.PI / 180;
/** the old town's towers, by the name of the site settled for each (see landmarkSites, skylineMarks) */
const SKYLINE: [string, (k: Kit) => void][] = [
  ["nbk", sky.nbkTower], ["arraya", sky.arrayaTower], ["assima", sky.assimaTower], ["kipco", sky.kipcoTower],
  ["crystal", sky.crystalTower], ["cbk", sky.centralBank], ["kia", sky.kiaTower], ["tijaria", sky.tijariaTower],
  ["alshaya", sky.burjAlshaya], ["awadi", sky.darAlAwadi], ["jon", sky.alJonTower], ["panasonic", sky.panasonicTower],
];
/** an opening in a highway's median is this long either side of its middle, m */
const U_GAP = 9;
type Zone = "homes" | "shops" | "industry";

/** a rectangle of ground to build on: centred (cx, cz), its own z pointing out from the centre */
interface Block { cx: number; cz: number; yaw: number; w: number; d: number; zone: Zone; no: number; district: string }

export interface MetroSpot { name: string; x: number; z: number; heading: number }

export class Metro {
  readonly group = new THREE.Group();
  /** the roads traffic can drive */
  readonly roads: Road[] = [];
  /** where the causeway's deck reaches the edge of what's built here, which way it's going, and its height */
  causewayEnd: { at: P2; dir: P2; y: number } | null = null;
  /** the street lamps' heads: x, y, z */
  readonly lamps: [number, number, number][] = [];
  /** the stadiums' floodlights' heads: x, y, z */
  readonly floods: [number, number, number][] = [];
  /** the parks, cultural hubs and hangouts, where each went (see places.ts), and the ferry's pier */
  readonly placeSites: Record<string, Rect> = {};
  ferryPier: PierSpot | null = null;
  private readonly club = {};
  /** places worth going to */
  readonly spots: MetroSpot[] = [];
  /** where people gather (see Hangout) */
  readonly hangouts: Hangout[] = [];
  /** the pieces the city's life fills in (world/life): each one's middle, heading and lot (w along its x, d its z) */
  readonly lifePlaces: { kind: "coop" | "corniche" | "waterfront" | "souq"; x: number; z: number; yaw: number; w: number; d: number }[] = [];
  /** the crossings with traffic lights: the centre of each */
  readonly signals: SignalPoint[] = [];
  /** every signal pole stood at them (its lamps are drawn live: see SignalLamps) */
  readonly signalHeads: SignalHead[] = [];
  /** the openings in the highways' medians where traffic turns back: the middle of each */
  readonly uturns: SignalPoint[] = [];
  readonly kit: Kit;
  readonly net: Net;
  private readonly ground: Ground;
  private readonly solids = new Map<string, KitSolid[]>();
  private readonly blocks: Block[] = [];
  /** side streets, laid at the end (see finish) */
  private readonly minor: { id: number; colour: string; block: Block; paint: boolean; verge: number }[] = [];
  private readonly strips: { host: number; pts: P2[]; offset: number; width: number; y: number; colour: string; from: number; to: number; dash: number; gap: number; cuts: [number, number][] | null }[] = [];
  /** what's settled once every road's known, before the strips are laid (where a median opens), and what's built after */
  private readonly plans: (() => void)[] = [];
  private readonly later: (() => void)[] = [];
  private grid!: RoadGrid;
  /** where a street ends in a turning circle */
  readonly culs: P2[] = [];
  /** every solid placed, kept for the layout checker (development only) */
  readonly kept: KitSolid[] = [];
  private blockNo = 0;
  /** whether Jabriya's Tareq Rajab Museum is in yet */
  private tareq = false;
  /** the room the street furniture takes beside the roads, and the road signs, put up last of all (see roadSign) */
  private readonly room = new Clearance();
  private readonly signing: (() => void)[] = [];
  /** where a side street comes out onto a road: its end, the way out, its half width, and what it meets */
  private readonly mouths: { road: number; x: number; z: number; dx: number; dz: number; half: number; meets: Road["kind"]; dead: boolean }[] = [];
  /** every road-sign post: where it stands, the way its front faces, and its signs (front, then back) */
  readonly signPosts: { x: number; z: number; yaw: number; signs: RoadSignId[] }[] = [];
  private readonly cars = VEHICLES.filter(v => ["suv", "pickup", "sedan", "van"].includes(v.name));

  constructor(scene: THREE.Scene, private readonly map: KuwaitMap, addSolids: (list: KitSolid[]) => void, landmarks: Record<string, Site> | null = null, keep = false, oldRoads: Road[] = []) {
    this.group.name = "metro";
    this.ground = new Ground("metro-ground", keep);
    this.net = new Net(map);
    this.kit = new Kit("metro", s => {
      const key = `${Math.floor(s.x / 96)},${Math.floor(s.z / 96)}`;
      (this.solids.get(key) ?? this.solids.set(key, []).get(key)!).push(s);
    });
    if (landmarks) this.oldTown(landmarks);
    this.arteries();
    this.districts();
    this.oldTownEdge();
    this.places();
    this.beyondTheRings();
    this.coast();
    this.causeway();
    this.finish(oldRoads);
    this.group.add(this.ground.build(), this.kit.build());
    scene.add(this.group);
    for (const list of this.solids.values()) { addSolids(list); if (keep) this.kept.push(...list); }
    this.solids.clear();
  }

  get triangles(): number { return this.kit.triangles + this.ground.triangles; }
  update(eye: THREE.Vector3): void { this.kit.update(eye); }

  // ---- helpers -------------------------------------------------------------------------------------

  /** build something at a place in the world: +z of what's built points along (dx, dz) */
  private at(x: number, z: number, dx: number, dz: number, build: () => void, y = 0): void {
    this.kit.place(x, y, z, Math.atan2(dx, dz), build);
  }

  /** a block's own point, in the world */
  private out(b: Block, lx: number, lz: number): P2 {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    return [b.cx + lx * c + lz * s, b.cz - lx * s + lz * c];
  }

  /** build something in a block: at its own (lx, lz), turned by `turn` from the block's own heading */
  private put(b: Block, lx: number, lz: number, turn: number, build: () => void): void {
    const [x, z] = this.out(b, lx, lz);
    this.kit.place(x, 0, z, b.yaw + turn, build);
  }

  /** mark somewhere people gather, at the frame being built's own (lx, lz), facing `turn` from its heading */
  private hang(kind: Hangout["kind"], lx: number, lz: number, turn = 0, room = 1, r = 1.2): void {
    const p = this.kit.toWorld(lx, 0, lz);
    this.hangouts.push({ kind, x: p.x, y: p.y, z: p.z, heading: this.kit.yaw + turn, r, room });
  }

  /** note the piece being built for the city's life (see `places`) */
  private mark(kind: Metro["lifePlaces"][number]["kind"], w: number, d: number): void {
    const p = this.kit.toWorld(0, 0, 0);
    this.lifePlaces.push({ kind, x: p.x, z: p.z, yaw: this.kit.yaw, w, d });
  }

  /** the people a piece draws, by what it is (each in the piece's own frame: its front is +z) */
  private life = {
    shelter: () => { this.hang("wait", 0, 1.7, 0, 3, 1.6); this.hang("sit", -0.6, 0.35, 0, 1); },
    mosque: (d: number) => { this.hang("chat", 2.5, d / 2 + 1.5, 0, 3, 1.1); this.hang("wait", -3, d / 2 + 1, 0, 2, 1.5); },
    park: (w: number, d: number) => { this.hang("stroll", 0, 0, 0, 4, Math.min(w, d) / 2 - 3); this.hang("chat", w / 4, d / 4, 0, 2, 0.9); },
    baqala: (d: number) => { this.hang("browse", 1.5, d / 2 - 1.2, Math.PI, 2, 1.2); },
    coffee: (d: number) => { this.hang("chat", 2.2, d / 2 - 2.2, 0, 3, 0.9); this.hang("queue", -2.5, d / 2 - 3.6, Math.PI, 2); this.hang("wait", -0.5, d / 2 + 0.6, 0, 2, 1.4); },
    shawarma: () => { this.hang("queue", 0, 2.6, Math.PI, 4); this.hang("chat", 2.4, 4.4, 0, 2, 0.8); },
    grill: () => { this.hang("chat", -2, 5.6, 0, 3, 1); this.hang("wait", 3.5, 5.6, Math.PI, 2, 1.2); },
    shops: (n: number) => { for (let i = 0; i < n; i += 2) this.hang("browse", (i - (n - 1) / 2) * 6, 6.9, Math.PI, 2, 1.3); this.hang("stroll", 0, 7.6, 0, Math.ceil(n / 2), n * 3 - 2); },
    coop: (w: number, d: number) => { this.mark("coop", w, d); this.hang("stroll", 0, d / 2 - 12, 0, 6, Math.min(w / 2 - 6, 26)); this.hang("chat", -6, -d / 2 + 31, 0, 3, 1); this.hang("wait", 5, -d / 2 + 30.5, 0, 3, 2); this.hang("queue", w / 2 - 14, d / 2 - 9, Math.PI, 2); },
    souq: (w: number, d: number) => { this.hang("stroll", 0, d / 2 - 2.2, 0, 5, w / 2 - 4); for (const x of [-w / 4, 0, w / 4]) this.hang("browse", x, d / 2 - 3.4, Math.PI, 2, 1.2); },
    alley: (len: number) => { this.hang("stroll", 0, 0, 0, 5, len / 2 - 2); for (const x of [-len / 3, 0, len / 3]) { this.hang("browse", x, 0.7, Math.PI, 1, 0.6); this.hang("browse", x + 4, -0.7, 0, 1, 0.6); } },
    hub: (w: number, d: number) => { for (let i = -2; i <= 2; i++) this.hang("wait", i * w / 6, -d / 2 + 15.5, 0, 4, 2.4); this.hang("queue", w / 2 - 12, -d / 2 + 13, Math.PI, 4); this.hang("stroll", 0, -d / 2 + 9, 0, 8, w / 2 - 8); },
    mall: (d: number) => { this.hang("stroll", 0, d / 2 - 30, 0, 8, 24); this.hang("chat", 7, d / 2 - 27, 0, 3, 1); this.hang("wait", -8, d / 2 - 27.5, 0, 3, 2); },
    waterfront: (w: number, d: number) => { this.mark("waterfront", w, d); this.hang("stroll", 0, -d / 2 + 15, 0, 8, w / 2 - 12); this.hang("chat", -w / 5, -d / 2 + 14, 0, 3, 1); this.hang("wait", w / 5, -d / 2 + 12.5, Math.PI, 3, 2); },
    corniche: (len: number) => { this.mark("corniche", len, 14); this.hang("stroll", 0, 0, 0, 3, len / 2 - 3); this.hang("wait", len / 4, -4.6, Math.PI, 2, 1.6); },
    fuel: (d: number) => { this.hang("browse", -8, -d / 2 + 9.6, Math.PI, 1, 1); },
  };

  private car(rnd: () => number): () => void {
    const r = rnd();
    const kind = this.cars[r < 0.48 ? 0 : r < 0.66 ? 1 : r < 0.92 ? 2 : 3] ?? this.cars[0]!;
    // (most are white)
    const variant = rnd() < 0.55 ? 0 : Math.floor(rnd() * kind.variants);
    return () => parked(this.kit, kind.name, variant);
  }

  private road(pts: P2[], width: number, lanes: number, kind: Road["kind"], speed: number, name?: string, oneWay = false): number {
    this.roads.push({ pts, width, lanes, oneWay, kind, speed, y: ROAD_Y, name });
    return this.roads.length - 1;
  }

  /**
   * a band beside road `host` (a pavement, a painted kerb), laid later with gaps wherever another
   * road comes in, and over the stretches in `cuts` (from, to: a list that may be filled in later)
   */
  private strip(host: number, pts: P2[], offset: number, width: number, y: number, colour: string, from = 0, to = Infinity, dash = 0, gap = 0, cuts: [number, number][] | null = null): void {
    this.strips.push({ host, pts, offset, width, y, colour, from, to, dash, gap, cuts });
  }

  /**
   * Is the ground clear of other roads at these points beside road `host`? Each point is (metres to
   * the right of the way (dx, dz) goes, metres on along it) from (x, z).
   */
  private free(host: number, x: number, z: number, dx: number, dz: number, at: P2[], margin: number): boolean {
    return at.every(([u, v]) => this.grid.on(x - dz * u + dx * v, z + dx * u + dz * v, margin, host) < 0);
  }

  /** something of the street furniture stands here, taking a circle of ground `r` across */
  private stand(x: number, z: number, r: number): void { this.room.mark(x, z, r); }

  /**
   * A post of road signs `u` metres to the right of the way (dx, dz) goes from (x, z): its signs face
   * back along that way (`face` 1, to the traffic coming that way) or along it (−1); `rear` on its
   * back. Only on open land, off every road's asphalt, and clear of all the furniture; whether it
   * went up.
   */
  private roadSign(x: number, z: number, dx: number, dz: number, u: number, face: 1 | -1, signs: RoadSignId[], o: { rear?: (RoadSignId | null)[]; scale?: number; clear?: number; margin?: number; median?: number } = {}): boolean {
    const px = x - dz * u, pz = z + dx * u, r = 0.45 * (o.scale ?? 1);
    // (`median`: the road whose median it stands on)
    if (this.grid.on(px, pz, o.margin ?? 0.5, o.median ?? -1) >= 0 || !this.net.land(px, pz, 1, false) || !this.room.take(px, pz, r)) return false;
    const k = this.kit;
    this.at(px, pz, -dx * face, -dz * face, () => { k.lod((o.scale ?? 1) > 1.1 ? 1 : 2); props.signPost(k, signs, o); });
    this.signPosts.push({ x: px, z: pz, yaw: Math.atan2(-dx * face, -dz * face), signs: [...signs, ...(o.rear ?? []).filter((r): r is RoadSignId => !!r)] });
    return true;
  }

  /**
   * Once every road's known: side streets run on into the road they meet, pavements and painted
   * kerbs are laid with a gap at every road's mouth, and the street furniture goes in clear of them.
   */
  private finish(old: Road[]): void {
    const g = this.ground;
    this.grid = new RoadGrid(this.roads);
    const mine = new Set(this.minor.map(m => m.id));
    for (const m of this.minor) {
      const r = this.roads[m.id]!;
      const dead: P2[] = [];
      for (const end of [0, 1]) {
        const i = end ? r.pts.length - 1 : 0, e = r.pts[i]!, q = r.pts[end ? i - 1 : 1]!;
        const l = Math.hypot(e[0] - q[0], e[1] - q[1]) || 1, ux = (e[0] - q[0]) / l, uz = (e[1] - q[1]) / l;
        const hit = this.grid.cast(e[0], e[1], ux, uz, -14, 80, k => !mine.has(k));
        let ok = !!hit;
        if (hit) {
          // (on to just inside the other road's edge: over open ground all the way, and through no other block)
          const t = hit.t - (this.roads[hit.road]!.width / 2 - 1.2) / Math.max(0.4, hit.sin);
          for (let d = 2; d < t && ok; d += 3) {
            const x = e[0] + ux * d, z = e[1] + uz * d;
            ok = this.net.land(x, z, 3, false) && !this.blocks.some(o => o !== m.block && this.inside(o, x, z, 1));
          }
          if (ok) {
            r.pts[i] = [e[0] + ux * t, e[1] + uz * t];
            this.mouths.push({ road: m.id, x: r.pts[i]![0], z: r.pts[i]![1], dx: ux, dz: uz, half: r.width / 2, meets: this.roads[hit.road]!.kind, dead: false });
          }
        }
        if (!ok) {
          // nothing to meet: back to the block's edge, and a circle to turn in
          let back = 0;
          while (back < 12 && !this.net.land(e[0] - ux * back, e[1] - uz * back, 9, false)) back += 2;
          r.pts[i] = [e[0] - ux * back, e[1] - uz * back];
          dead.push(r.pts[i]!);
          this.mouths.push({ road: m.id, x: r.pts[i]![0], z: r.pts[i]![1], dx: ux, dz: uz, half: r.width / 2, meets: "street", dead: true });
        }
      }
      g.ribbon(r.pts, r.width, STREET_Y, m.colour);
      // the sandy kerbs either side
      for (const side of [-1, 1]) g.ribbon(r.pts, m.verge, SAND_Y, SHOULDER, side * (r.width / 2 + m.verge / 2));
      this.culs.push(...dead);
      for (const [x, z] of dead) { g.disc(x, z, r.width / 2 + 3, STREET_Y, m.colour); g.disc(x, z, r.width / 2 + 4.2, SAND_Y, SHOULDER, r.width / 2 + 3); }
      if (m.paint) { const total = lengths(r.pts)[r.pts.length - 1]!; g.dashes(r.pts, 0, PAINT_Y, 3, 5, 0.15, WHITE, [[0, r.width], [total - r.width, 1e9]]); }
    }
    // the pavements and painted kerbs, stopping wherever another road (the old town's too) comes in
    this.grid = new RoadGrid([...this.roads, ...old]);
    for (const f of this.plans) f();
    this.plans.length = 0;
    for (const st of this.strips) {
      const len = lengths(st.pts), total = Math.min(st.to, len[len.length - 1]!), STEP = 0.5;
      let s0 = -1;
      for (let s = st.from; ; s += STEP) {
        const last = s >= total, at = Math.min(s, total);
        const [x, z, dx, dz] = along(st.pts, len, at);
        const shut = st.cuts?.some(([a, b]) => at > a && at < b) || [st.offset - st.width / 2, st.offset, st.offset + st.width / 2].some(o => this.grid.on(x - dz * o, z + dx * o, 0.3, st.host) >= 0);
        if (!shut && s0 < 0) s0 = at;
        if ((shut || last) && s0 >= 0) {
          const e = shut ? at - STEP : at;
          if (e - s0 > 0.7) {
            if (st.dash) g.dashes(st.pts, st.offset, st.y, st.dash, st.gap, st.width, st.colour, [[0, s0], [e, 1e9]]);
            else g.ribbon(st.pts, st.width, st.y, st.colour, st.offset, s0, e);
          }
          s0 = -1;
        }
        if (last) break;
      }
    }
    for (const f of this.later) f();
    this.later.length = 0;
    this.strips.length = 0;
    for (const f of this.signing) f();
    this.signing.length = 0;
    this.sideStreetSigns();
  }

  /** is (x, z) inside a block (grown by `m` metres)? */
  private inside(b: Block, x: number, z: number, m: number): boolean {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.cx, dz = z - b.cz;
    return Math.abs(dx * c - dz * s) < b.w / 2 + m && Math.abs(dx * s + dz * c) < b.d / 2 + m;
  }

  // ---- the ring roads and the radial highways ------------------------------------------------------

  private arteries(): void {
    const k = this.kit, g = this.ground, all = this.net.all;
    for (const a of all) {
      const len = lengths(a.pts), total = len[len.length - 1]!, h = a.half;
      const id = this.road(a.pts, h * 2, 3, "highway", a.kind === "coast" ? 12 : 15, a.en);
      // where it crosses the others: no paint there, and the signs stand before it
      const cross: { s: number; other: Artery }[] = [];
      for (const o of all) if (o !== a) for (const s of crossings(a.pts, o.pts)) cross.push({ s, other: o });
      const skip = cross.map(c => [c.s - 26, c.s + 26] as [number, number]).sort((p, q) => p[0] - q[0]);
      // (the stretches between the crossings)
      const open: [number, number][] = [];
      let was = 0;
      for (const [s0, s1] of skip) { if (s0 > was + 1) open.push([was, s0]); was = Math.max(was, s1); }
      if (total > was + 1) open.push([was, total]);
      // where the median opens for traffic to turn back (metres along: settled once every road's known), and the gaps that leaves in it
      const turns: number[] = [], gaps: [number, number][] = [];
      this.plans.push(() => this.openings(id, a, cross.map(c => c.s), turns, gaps));
      g.ribbon(a.pts, h * 2, ROAD_Y, ASPHALT);
      for (const side of [-1, 1]) {
        // a sand shoulder, and on it the sidewalk (which stops wherever another road comes in)
        g.ribbon(a.pts, 8.4, SAND_Y, SHOULDER, side * (h + 4.2));
        this.strip(id, a.pts, side * (h + 1.6), 3.2, PAVE_Y, PAVING);
        // the paint, between the crossings (and broken wherever a lesser road comes in over it)
        for (const [s0, s1] of open) {
          this.strip(id, a.pts, side * (h - 0.5), 0.18, PAINT_Y, WHITE, s0, s1);
          this.strip(id, a.pts, side * (h / 3 + 0.4), 0.16, PAINT_Y, WHITE, s0, s1, 3, 6);
          this.strip(id, a.pts, side * (2 * h / 3 + 0.2), 0.16, PAINT_Y, WHITE, s0, s1, 3, 6);
          this.strip(id, a.pts, side * 1.45, 0.18, PAINT_Y, YELLOW, s0, s1, 0, 0, gaps);
          // the kerb's paint: yellow and black along the median, red and white where stopping's forbidden near a crossing
          this.strip(id, a.pts, side * 1.15, 0.2, PAINT_Y + 0.02, "#e3bb2c", s0, s1, 1, 1, gaps);
        }
        for (const c of cross) {
          this.strip(id, a.pts, side * (h + 0.1), 0.22, PAVE_Y + 0.01, "#c9392c", Math.max(0, c.s - 60), c.s - 14, 1, 1);
          this.strip(id, a.pts, side * (h + 0.1), 0.22, PAVE_Y + 0.01, "#c9392c", c.s + 14, Math.min(total, c.s + 60), 1, 1);
        }
      }
      // the median
      for (const [s0, s1] of open) this.strip(id, a.pts, 0, 2.2, PAVE_Y + 0.02, "#3a3a3c", Math.max(0, s0 - 8), Math.min(total, s1 + 8), 0, 0, gaps);
      // (two crossings this close make one junction: nothing is painted or stands in the stretch between them)
      const inner = (c: { s: number; other: Artery }, s: number) => cross.some(c2 => c2 !== c && Math.abs(c2.s - c.s) < c.other.half + c2.other.half + 2 * STOP_LINE + 8
        && (s - c.s) * (c2.s - c.s) > 0 && Math.abs(s - c.s) < Math.abs(c2.s - c.s) + c2.other.half + 2);
      // at each crossing: a stop line and a zebra on the way in, either way
      for (const c of cross) for (const dir of [-1, 1]) {
        const o = c.other.half;
        if (inner(c, c.s + dir * (o + STOP_LINE))) continue;
        const [zx, zz, zdx, zdz] = along(a.pts, len, c.s + dir * (o + 5.5));
        if (c.s + dir * (o + 9) < 2 || c.s + dir * (o + 9) > total - 2) continue;
        g.dashes([[zx - zdz * (h - 0.6), zz + zdx * (h - 0.6)], [zx + zdz * (h - 0.6), zz - zdx * (h - 0.6)]], 0, PAINT_Y, 0.6, 0.6, 3, WHITE);
        const [sx, sz, sdx, sdz] = along(a.pts, len, c.s + dir * (o + STOP_LINE));
        // (the stop line's on the side traffic comes in on: the right of the way it's going)
        const r = -dir;
        g.ribbon([[sx - sdz * r * 1.6, sz + sdx * r * 1.6], [sx - sdz * r * (h - 0.6), sz + sdx * r * (h - 0.6)]], 0.45, PAINT_Y, WHITE);
      }
      const rnd = rng(1000 + a.no);
      this.signing.push(() => this.arterySigns(a, id, cross, open, inner));
      // the furniture goes in once every road's known, so none of it stands in a side road's mouth
      this.later.push(() => {
        for (let s = 12; s < total - 8; s += 44) {
          if (skip.some(([s0, s1]) => s > s0 - 4 && s < s1 + 4)) continue;
          const [x, z, dx, dz] = along(a.pts, len, s);
          this.stand(x, z, 0.5);
          this.at(x, z, dx, dz, () => {
            k.lod(1);
            props.highwayLamp(k);
            this.lamps.push([x - dz * 2.5, 11.4, z + dx * 2.5], [x + dz * 2.5, 11.4, z - dx * 2.5]);
            const r = rnd();
            // (what stands on the median between this lamp and the next: none of it where a crossing or the road's end is, or where the median opens)
            if (s < 20 || s + 61 > total || skip.some(([s0, s1]) => s + 41 > s0 && s + 3 < s1) || turns.some(u => u > s && u < s + 44)) return;
            // (a straight run of barrier or hedge only where the road's straight enough to hold it)
            const [ex, ez] = along(a.pts, len, s + 39), bend = Math.abs((ex - x) * -dz + (ez - z) * dx);
            if (r < 0.45 && bend < 0.5) k.place(0, 0, 22, Math.PI / 2, () => props.jersey(k, 34));
            // (one road in three is lined with Washingtonia fan palms, close by)
            else if (r < 0.8 || bend >= 0.5) for (const zz of [12, 30]) k.place(0, 0, zz, 0, () => props.datePalm(k, 6 + rnd() * 3, Math.floor(rnd() * 1e6), a.no % 3 === 1 ? "fan" : "date"));
            else k.place(0, 0, 22, Math.PI / 2, () => props.hedge(k, 30));
          });
        }
        // signs over the road before each crossing, lights at it, and its name at the corner
        for (const c of cross) {
          const town = { ar: "مدينة الكويت", en: "Kuwait City" };
          for (const dir of [-1, 1]) {
            const s = c.s + dir * 74;
            if (s < 20 || s > total - 20) continue;
            const [x, z, dx, dz] = along(a.pts, len, s);
            // (it faces the traffic coming at the crossing)
            if (!this.free(id, x, z, dx, dz, [[-h - 2.5, 0], [h + 2.5, 0]], 1.2)) continue;
            for (const u of [-h - 2.5, h + 2.5]) this.stand(x - dz * u, z + dx * u, 1.1);
            this.at(x, z, dx * dir, dz * dir, () => props.gantry(k, h * 2 + 5, [{ ar: c.other.ar, en: `${c.other.en}${c.other.kind === "ring" ? "" : `  ${c.other.no}`}` }, a.kind === "ring" ? town : { ar: a.ar, en: `${a.en}  ${a.no}` }]));
          }
          const [x, z, dx, dz] = along(a.pts, len, c.s);
          if (!this.signals.some(p => Math.hypot(p.x - x, p.z - z) < 3)) this.signals.push({ x, z });
          // the lights: for the traffic going each way, a pole on the right-hand kerb beyond the
          // crossing, facing it (a little further on where the roads cross at a slant; or at its
          // own stop line, where the road ends at the crossing or the far kerb is another road's)
          const o = c.other.half;
          for (const dir of [-1, 1]) {
            if (c.s - dir * 30 < 0 || c.s - dir * 30 > total) continue;
            for (const s of [c.s + dir * (o + 10.5), c.s + dir * (o + 16.5), c.s + dir * (o + 22.5), c.s - dir * (o + STOP_LINE + 1.2), c.s - dir * (o + STOP_LINE + 7.2)]) {
              if (s < 1 || s > total - 1 || inner(c, s)) continue;
              const [lx, lz, ldx, ldz] = along(a.pts, len, s);
              const px = lx - ldz * dir * (h + 1), pz = lz + ldx * dir * (h + 1);
              if (!this.free(id, lx, lz, ldx, ldz, [[dir * (h + 1), 0]], 1.5) || !this.net.land(px, pz, 1, false)) continue;
              this.at(px, pz, -ldx * dir, -ldz * dir, () => { k.lod(1); props.trafficLight(k); });
              this.stand(px, pz, 0.6);
              this.signalHeads.push({ x: px, y: 0, z: pz, yaw: Math.atan2(-ldx * dir, -ldz * dir), jx: x, jz: z });
              break;
            }
          }
          this.at(x - dz * (h + 2.2) + dx * (c.other.half + 3), z + dx * (h + 2.2) + dz * (c.other.half + 3), dx, dz, () => { k.lod(2); props.streetSign(k, { ar: a.ar, en: a.en, style: "street", bg: "#12683a" }, "green"); });
          this.stand(x - dz * (h + 2.2) + dx * (c.other.half + 3), z + dx * (h + 2.2) + dz * (c.other.half + 3), 0.9);
        }
        // where the median opens: its two rounded ends, a sign on each, and arrows in the inside lane before it
        for (const u of turns) {
          for (const e of [-1, 1]) {
            const [nx, nz, ndx, ndz] = along(a.pts, len, u + e * U_GAP);
            g.disc(nx, nz, 1.1, PAVE_Y + 0.02, "#3a3a3c", 0, 12);
            g.disc(nx, nz, 1.27, PAINT_Y + 0.02, "#e3bb2c", 1.07, 12);
            const [px, pz] = along(a.pts, len, u + e * (U_GAP + 1.8));
            // (it faces the traffic that's coming up to the opening on its own side)
            this.at(px, pz, ndx * e, ndz * e, () => props.uTurnSign(k));
            this.stand(px, pz, 0.6);
            this.signPosts.push({ x: px, z: pz, yaw: Math.atan2(ndx * e, ndz * e), signs: ["u-turn", "keep-right"] });
            for (const back of [24, 47]) {
              const [ax, az, adx, adz] = along(a.pts, len, u + e * back);
              // (that traffic's going the other way along the points from where it stands: −e)
              this.turnArrow(id, ax, az, -adx * e, -adz * e, (h / 3 + 1.85) / 2);
            }
          }
        }
        // along the way: speed cameras, footbridges, bus shelters
        for (let s = 150, i = 0; s < total - 80; s += 210, i++) {
          if (skip.some(([s0, s1]) => s > s0 - 50 && s < s1 + 50)) continue;
          const [x, z, dx, dz] = along(a.pts, len, s);
          if (i % 3 === 0) {
            // (a footbridge's stairs come down beside the road: both feet need clear ground)
            if (this.free(id, x, z, dx, dz, [[-h - 4.6, 0], [-h - 4.6, 4.5], [-h - 4.6, 8.4], [h + 4.6, 0], [h + 4.6, 4.5], [h + 4.6, 8.4]], 1.6)) {
              this.at(x, z, dx, dz, () => props.footbridge(k, h * 2 + 7));
              for (const u of [-h - 4.6, h + 4.6]) for (const v of [0, 4.5, 8.4]) this.stand(x - dz * u + dx * v, z + dx * u + dz * v, 2.2);
            }
          } else if (i % 3 === 1 && this.free(id, x, z, dx, dz, [[h + 1.3, 0]], 0.8)) {
            this.at(x - dz * (h + 1.3), z + dx * (h + 1.3), -dx, -dz, () => { k.lod(1); props.speedCamera(k); });
            this.stand(x - dz * (h + 1.3), z + dx * (h + 1.3), 0.7);
          }
          for (const side of [-1, 1]) {
            const [bx, bz, bdx, bdz] = along(a.pts, len, s + 40 * side);
            if (!this.free(id, bx, bz, bdx, bdz, [[side * (h + 4.3), -2.6], [side * (h + 4.3), 0], [side * (h + 4.3), 2.6]], 1.8)) continue;
            this.at(bx - bdz * side * (h + 4.3), bz + bdx * side * (h + 4.3), bdz * side, -bdx * side, () => { k.lod(1); props.busShelter(k); this.life.shelter(); });
            this.stand(bx - bdz * side * (h + 4.3), bz + bdx * side * (h + 4.3), 3.4);
          }
        }
      });
    }
    this.soor();
  }

  /**
   * An artery's road signs. On the way out of each crossing, its speed limit (and again every 700 m
   * or so); on the way in, "traffic signals ahead", and a pedestrian crossing's sign at the zebra;
   * on each nose of the median by a crossing, "keep right" to the traffic leaving the crossing and,
   * on its back, "no U-turn" to the traffic coming up to it (it turns back at the median's openings).
   * (t: the way the traffic's going, 1 along the road's points; its signs stand on its right,
   * facing it.)
   */
  private arterySigns(a: Artery, id: number, cross: { s: number; other: Artery }[], open: [number, number][], inner: (c: { s: number; other: Artery }, s: number) => boolean): void {
    const len = lengths(a.pts), total = len[len.length - 1]!, h = a.half, BIG = 1.33;
    const limit = limitSign(speedLimit(a.kind === "ring" ? { kind: "ring", no: a.no } : { kind: a.kind }));
    const side = (s: number, t: 1 | -1, signs: RoadSignId[], u = h + 1.1) => {
      if (s < 6 || s > total - 6) return false;
      const [x, z, dx, dz] = along(a.pts, len, s);
      return this.roadSign(x, z, dx, dz, t * u, t, signs, { scale: BIG });
    };
    const clearOf = (s: number, m: number) => !cross.some(c => Math.abs(c.s - s) < c.other.half + m);
    for (const c of cross) for (const t of [-1, 1] as const) {
      const o = c.other.half, out = c.s + t * (o + 46), near = c.s - t * (o + 150);
      if (!inner(c, out) && clearOf(out, 30)) side(out, t, [limit]);
      if (cross.every(c2 => c2 === c || Math.abs(c2.s - near) > c2.other.half + 60)) side(near, t, ["warn-signals"]);
      // (the zebra on the way in: where it's painted, see arteries)
      if (!inner(c, c.s - t * (o + STOP_LINE)) && c.s - t * (o + 9) > 2 && c.s - t * (o + 9) < total - 2) side(c.s - t * (o + 5.5), t, ["crossing"], h + 0.9);
    }
    for (const [s0, s1] of open) {
      for (let s = s0 + 320; s < s1 - 200; s += 700) for (const t of [-1, 1] as const) side(s + t * 20, t, [limit]);
      // the median's noses (where it starts again past a crossing; the median runs 8 m into the stretch's ends)
      for (const [at, t] of [[s0 - 8, 1], [s1 + 8, -1]] as const) {
        if (at < 10 || at > total - 10) continue;
        const [x, z, dx, dz] = along(a.pts, len, at + t * 0.9);
        this.roadSign(x, z, dx, dz, 0, t, ["keep-right"], { rear: ["no-u-turn"], clear: 1.2, median: id });
      }
    }
  }

  /** a main street's limit, 60, at each end on the way in */
  private mainSigns(line: P2[], half: number): void {
    const len = lengths(line), total = len[len.length - 1]!;
    for (const [s, t] of [[24, 1], [total - 24, -1]] as const) {
      const [x, z, dx, dz] = along(line, len, s);
      this.roadSign(x, z, dx, dz, t * (half + 1.0), t, [limitSign(speedLimit({ kind: "main" }))]);
    }
  }

  /**
   * A collector's signs, on one of its two halves (`first`: the half from the inner ring out to the
   * roundabout): coming up to the roundabout, its warning and then at the way in "give way" under
   * the roundabout's own sign; at the ring road, "turn right" and "give way"; and its limit, 60,
   * coming off the ring.
   */
  private collectorSigns(part: P2[], half: number, first: boolean): void {
    const len = lengths(part), pl = len[len.length - 1]!, u = half + 1.0;
    const at = (s: number, t: 1 | -1, signs: RoadSignId[]) => {
      if (s < 4 || s > pl - 4) return;
      const [x, z, dx, dz] = along(part, len, s);
      this.roadSign(x, z, dx, dz, t * u, t, signs);
    };
    // (t to the roundabout: along the first half's points, back along the second's)
    const tr: 1 | -1 = first ? 1 : -1, end = (d: number) => (first ? pl - d : d), start = (d: number) => (first ? d : pl - d);
    at(end(7), tr, ["roundabout", "give-way"]);
    if (pl > 70) at(end(40), tr, ["warn-roundabout"]);
    // (the ring road's median lets it turn only right)
    at(start(9), (-tr) as 1 | -1, ["turn-right", "give-way"]);
    if (pl > 60) at(start(18), tr, [limitSign(speedLimit({ kind: "main" }))]);
  }

  /**
   * Where the side streets come out: "give way" onto a main road or a highway (and onto a divided
   * highway, "turn right" over it: there's no way across its median), "stop" where one street meets
   * another; into the street, the blocks' limit, 45, where it's the block's cross street, and "no
   * through road" where it ends in a turning circle.
   */
  private sideStreetSigns(): void {
    for (const m of this.mouths) {
      if (m.dead) continue;
      const deadEnd = this.mouths.some(o => o.road === m.road && o.dead);
      const name = this.roads[m.road]!.name ?? "";
      const out: RoadSignId[] = m.meets === "street" ? ["stop"] : m.meets === "highway" ? ["turn-right", "give-way"] : ["give-way"];
      const ex = m.x - m.dx * 5, ez = m.z - m.dz * 5;
      this.roadSign(ex, ez, m.dx, m.dz, m.half + 1.3, 1, out);
      const into: RoadSignId[] = [];
      if (name === "Cross Street" || name === "Co-op Street") into.push(limitSign(speedLimit({ kind: "street" })));
      if (deadEnd) into.push("no-through-road");
      if (into.length) this.roadSign(m.x - m.dx * 8, m.z - m.dz * 8, m.dx, m.dz, -(m.half + 1.3), -1, into);
    }
  }

  /**
   * Choose where a highway's median opens for traffic to turn back: every 450 … 700 m or so, 120 m
   * or more from any crossing, where the road runs straight and no other road comes in. Each is
   * midway between two of the median's lamps. Fills `turns` (metres along) and `gaps` (the
   * stretches of median left out).
   */
  private openings(id: number, a: Artery, crossings: number[], turns: number[], gaps: [number, number][]): void {
    const len = lengths(a.pts), total = len[len.length - 1]!, h = a.half;
    const ok = (u: number): boolean => {
      if (u < 80 || u > total - 80) return false;
      const [x, z, dx, dz] = along(a.pts, len, u), p = along(a.pts, len, u - 45), q = along(a.pts, len, u + 45);
      if (p[2] * q[2] + p[3] * q[3] < 0.985) return false;
      const at: P2[] = [];
      for (let v = -30; v <= 30; v += 5) at.push([-h - 2, v], [h + 2, v]);
      return this.free(id, x, z, dx, dz, at, 1.5);
    };
    // (a road that just stops counts as a crossing a little way past its end)
    const knots = [-40, ...crossings, total + 40].sort((p, q) => p - q);
    for (let i = 1; i < knots.length; i++) {
      const s0 = knots[i - 1]!, s1 = knots[i]!, n = Math.max(1, Math.round((s1 - s0) / 575));
      for (let j = 0; j < n; j++) {
        // the nearest good place to the middle of its share of the stretch (the lamps stand every 44 m from 12)
        const want = s0 + (s1 - s0) * (j + 0.5) / n, reach = (s1 - s0) / (2 * n);
        let best = NaN;
        for (let u = 34 + 44 * Math.ceil((Math.max(s0 + 120, want - reach) - 34) / 44); u <= Math.min(s1 - 120, want + reach); u += 44) {
          if (!(Math.abs(u - want) >= Math.abs(best - want)) && ok(u)) best = u;
        }
        if (best !== best) continue;
        turns.push(best);
        gaps.push([best - U_GAP, best + U_GAP]);
        const [x, z] = along(a.pts, len, best);
        this.uturns.push({ x, z });
      }
    }
  }

  /** A turn-back arrow painted on the road at (x, z) for traffic going (dx, dz), `out` metres to the right of that line: up, round to the left, and back. */
  private turnArrow(host: number, x: number, z: number, dx: number, dz: number, out: number): void {
    const cx = x - dz * out, cz = z + dx * out;
    if (this.grid.on(cx, cz, 1, host) >= 0) return;
    // (u: metres to the left of the lane's middle; v: metres on along it)
    const p = (u: number, v: number): P2 => [cx + dz * u + dx * v * 1.25, cz - dx * u + dz * v * 1.25];
    const q = (a: P2, b: P2, c: P2, d: P2) => this.ground.quad(a, b, c, d, PAINT_Y, WHITE);
    q(p(-0.6, -2.4), p(-0.3, -2.4), p(-0.3, 1.2), p(-0.6, 1.2));
    for (let i = 0; i < 4; i++) {
      const a0 = i / 4 * Math.PI, a1 = (i + 1) / 4 * Math.PI;
      const r = (t: number, rr: number): P2 => p(-Math.cos(t) * rr, 1.2 + Math.sin(t) * rr * 0.8);
      q(r(a0, 0.3), r(a0, 0.6), r(a1, 0.6), r(a1, 0.3));
    }
    q(p(0.3, 0.5), p(0.6, 0.5), p(0.6, 1.2), p(0.3, 1.2));
    q(p(-0.1, 0.5), p(1, 0.5), p(0.45, -0.7), p(0.45, -0.7));
  }

  /**
   * Al-Soor Street, along the line of the old town's wall: the old town's own streets come out
   * onto it, and the radial highways set off across it.
   */
  private soor(): void {
    const g = this.ground, k = this.kit, Z = CORE.z1 + 6.5, HALF = 6.5;
    let run: P2[] = [], best: P2[] = [];
    for (let x = CORE.x0 + 4; x <= CORE.x1 - 4; x += 12) {
      if (this.net.land(x, Z, 9, false) && this.net.land(x, Z + 9, 4, false)) run.push([x, Z]);
      else { if (run.length > best.length) best = run; run = []; }
    }
    if (run.length > best.length) best = run;
    if (best.length < 4) return;
    // (on at each end to the highway beyond: the Jahra Road in the west, the Gulf Road in the east)
    const grid = new RoadGrid(this.roads);
    const line: P2[] = [best[0]!, best[best.length - 1]!];
    for (const [i, ux] of [[0, -1], [1, 1]] as const) {
      const e = line[i]!, hit = grid.cast(e[0], e[1], ux, 0, 0, 420, () => true);
      if (!hit) continue;
      const t = hit.t - (this.roads[hit.road]!.width / 2 - 1.2) / Math.max(0.4, hit.sin);
      let ok = true;
      for (let d = 0; d < t && ok; d += 6) ok = this.net.land(e[0] + ux * d, Z, 6, false);
      if (ok) line[i] = [e[0] + ux * t, Z];
    }
    const total = line[1]![0] - line[0]![0];
    const id = this.road(line, HALF * 2, 1, "main", 9, "Al-Soor Street");
    g.ribbon(line, HALF * 2, MAIN_Y, ASPHALT);
    this.strip(id, line, 0, 0.15, PAINT_Y, WHITE, 0, total, 3, 5);
    // (the pavement's on the new town's side: the old town's own ground is on the other)
    this.strip(id, line, HALF + 1.3, 2.6, PAVE_Y, PAVING);
    this.strip(id, line, HALF - 0.12, 0.22, PAVE_Y + 0.01, "#e3bb2c", 0, total, 1, 1);
    this.eastStreet(line[1]![0] > CORE.x1 + 14 ? Z : NaN);
    this.later.push(() => {
      for (let s = 16; s < total - 8; s += 34) {
        const x = line[0]![0] + s;
        if (!this.free(id, x, Z, 1, 0, [[HALF + 0.8, 0]], 0.9)) continue;
        this.at(x, Z + HALF + 0.8, 0, -1, () => { k.lod(1); props.streetLamp(k); });
        this.stand(x, Z + HALF + 0.8, 0.4);
        this.lamps.push([x, 7.6, Z + HALF - 0.8]);
      }
      this.at(line[0]![0] + 30, Z + HALF + 2.2, 0, 1, () => { k.lod(2); props.streetSign(k, { ar: "شارع السور", en: "Al-Soor Street", style: "street", bg: "#12683a" }, "green"); });
      this.stand(line[0]![0] + 30, Z + HALF + 2.2, 0.9);
    });
    this.signing.push(() => this.mainSigns(line, HALF));
  }

  /**
   * The street down the old town's eastern edge: the old town's own roads that reach that edge come
   * out onto it, and it runs down to Al-Soor Street (at `soorZ`), crossing the Gulf Road's start.
   */
  private eastStreet(soorZ: number): void {
    if (!Number.isFinite(soorZ)) return;
    const g = this.ground, k = this.kit, X = CORE.x1 + 6.5, HALF = 6.5;
    let z0 = soorZ - 5.3;
    while (z0 > 190 && this.net.land(X, z0 - 6, 8, false) && this.net.land(X + 9, z0 - 6, 3, false)) z0 -= 6;
    z0 = Math.max(z0, 200);
    if (soorZ - z0 < 60) return;
    const line: P2[] = [[X, z0], [X, soorZ - 5.3]], total = line[1]![1] - line[0]![1];
    const id = this.road(line, HALF * 2, 1, "main", 9, "Bneid Al-Gar Street");
    g.ribbon(line, HALF * 2, MAIN_Y, ASPHALT);
    g.disc(X, z0, HALF + 2.5, MAIN_Y, ASPHALT);
    this.culs.push([X, z0]);
    this.strip(id, line, 0, 0.15, PAINT_Y, WHITE, 4, total - 4, 3, 5);
    // (the pavement's on the side away from the old town: going south, that's the left)
    this.strip(id, line, -(HALF + 1.3), 2.6, PAVE_Y, PAVING, 6, total);
    this.strip(id, line, -(HALF - 0.12), 0.22, PAVE_Y + 0.01, "#e3bb2c", 6, total, 1, 1);
    this.signing.push(() => this.mainSigns(line, HALF));
    this.later.push(() => {
      for (let s = 20; s < total - 8; s += 34) {
        const z = z0 + s;
        if (!this.free(id, X, z, 0, 1, [[-(HALF + 0.8), 0]], 0.9)) continue;
        this.at(X + HALF + 0.8, z, -1, 0, () => { k.lod(1); props.streetLamp(k); });
        this.stand(X + HALF + 0.8, z, 0.4);
        this.lamps.push([X + HALF - 0.8, 7.6, z]);
      }
    });
  }

  // ---- the districts ---------------------------------------------------------------------------

  /** what's built between two rings on a bearing */
  private zone(deg: number, band: number): [Zone, string] {
    if (deg < -38.8) return ["industry", band < 3 ? "Shuwaikh Industrial" : "Al-Rai"];
    if (deg < -20.3) return ["homes", ["Kaifan", "Khaldiya", "Yarmouk", "Qortuba", "Surra"][band] ?? "Surra"];
    if (deg < 11.6) return ["homes", ["Shamiya", "Faiha", "Rawda", "Adailiya", "Jabriya"][band] ?? "Jabriya"];
    if (deg < 35.3) return band < 2 ? ["homes", band ? "Nuzha" : "Daiya"] : ["shops", "Hawalli"];
    return ["shops", "Salmiya"];
  }

  private districts(): void {
    const net = this.net, lines = [net.jahra.pts, net.gulf.pts];
    const edges = [-48, -38.8, -20.3, 11.6, 35.3].map(d => d * DEG);
    for (let band = 0; band < RING_R.length - 1; band++) {
      const ra = RING_R[band]!, rb = RING_R[band + 1]!, rm = (ra + rb) / 2;
      const free = (a: number) => net.land(...polar(rm, a), 30) && net.land(...polar(ra + 20, a), 14) && net.land(...polar(rb - 20, a), 14) && lines.every(l => distanceTo(l, ...polar(rm, a)) > 60);
      // the sectors between the radials, and the open ones either side as far as the land goes
      let lo = edges[0]!, hi = edges[edges.length - 1]!;
      while (lo > -115 * DEG && free(lo - 2 * DEG)) lo -= DEG;
      while (hi < 115 * DEG && free(hi + 2 * DEG)) hi += DEG;
      const bounds = [lo, ...edges, hi];
      for (let j = 0; j < bounds.length - 1; j++) {
        const a0 = bounds[j]! + (j === 0 ? 8 : 22) / rm, a1 = bounds[j + 1]! - (j === bounds.length - 2 ? 8 : 22) / rm;
        if (a1 - a0 < 110 / rm) continue;
        const n = Math.max(1, Math.round((a1 - a0) * rm / 235)), step = (a1 - a0) / n;
        const centre = Math.floor(n / 2);
        for (let i = 0; i < n; i++) {
          const mid = a0 + step * (i + 0.5);
          const [zone, district] = this.zone(mid / DEG, band);
          // the collector road between this block and the next
          if (i > 0) this.collector(a0 + step * i, ra, rb, band * 100 + j * 10 + i);
          const rin = ra + 19;
          let w = 2 * rin * Math.tan(step / 2 - 11 / rin), block: Block | null = null;
          for (let tries = 0; tries < 5 && !block; tries++, w *= 0.84) {
            const d = Math.sqrt((rb - 19) ** 2 - (w / 2) ** 2) - rin;
            if (w < 70 || d < 60) break;
            const [cx, cz] = polar(rin + d / 2, mid);
            const b: Block = { cx, cz, yaw: mid, w, d, zone, no: 0, district };
            const ok = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].every(([sx, sz]) => {
              const [x, z] = this.out(b, sx! * w / 2, sz! * d / 2);
              return net.land(x, z, 8) && lines.every(l => distanceTo(l, x, z) > 24);
            });
            if (ok) block = b;
          }
          if (!block) continue;
          block.no = ++this.blockNo;
          this.blocks.push(block);
          const seed = 7000 + band * 977 + j * 131 + i * 17;
          // each district's middle block is its centre: the co-op, the fuel station, the drive-thru
          if (zone !== "industry" && i === centre && (band === 1 || band === 3)) this.centre(block, seed);
          else if (zone === "homes") { if (!clubStadium(this.placeHost(), { x: block.cx, z: block.cz, yaw: block.yaw, w: block.w, d: block.d, district }, this.club)) this.homes(block, seed); }
          else if (zone === "shops") this.shops(block, seed);
          else this.industry(block, seed);
        }
      }
    }
    const first = (z: Zone, name: string, d?: string) => {
      const b = this.blocks.find(q => q.zone === z && (!d || q.district === d));
      if (b) { const [x, zz] = this.out(b, 0, 0); this.spots.push({ name, x, z: zz, heading: b.yaw }); }
    };
    first("homes", "A villa block (Faiha)", "Faiha");
    first("shops", "Hawalli", "Hawalli");
    first("shops", "Salmiya", "Salmiya");
    first("industry", "Shuwaikh Industrial");
  }

  /** a collector road between two rings on a bearing, with a roundabout half-way */
  private collector(a: number, ra: number, rb: number, seed: number): void {
    const k = this.kit, g = this.ground;
    // (it runs a little way in under the ring road at each end, so the two join without a seam)
    const p0 = polar(ra + 11, a), p1 = polar(rb - 11, a), mid = polar((ra + rb) / 2, a);
    if (![p0, p1, mid].every(p => this.net.land(p[0], p[1], 10))) return;
    const dx = Math.sin(a), dz = Math.cos(a), R = 15, HALF = 6.5;
    const line: P2[] = [p0, p1], len = lengths(line), total = len[1]!, sm = total / 2;
    for (const [s0, s1] of [[0, sm - R + 2], [sm + R - 2, total]] as const) {
      const part: P2[] = [[p0[0] + dx * s0, p0[1] + dz * s0], [p0[0] + dx * s1, p0[1] + dz * s1]], pl = s1 - s0;
      const id = this.road(part, HALF * 2, 1, "main", 9);
      g.ribbon(part, HALF * 2, MAIN_Y, ASPHALT);
      // (the paint and the pavements stop short of the roundabout, and of the ring road)
      const from = s0 === 0 ? 2 : 6, to = s0 === 0 ? pl - 6 : pl - 2;
      this.strip(id, part, 0, 0.15, PAINT_Y, WHITE, from + 3, to - 3, 3, 5);
      for (const side of [-1, 1]) {
        g.ribbon(part, 5, SAND_Y, SHOULDER, side * (HALF + 2.5), from, to);
        this.strip(id, part, side * (HALF + 1.3), 2.6, PAVE_Y, PAVING, from, to);
        this.strip(id, part, side * (HALF - 0.12), 0.22, PAVE_Y + 0.01, side > 0 ? "#e3bb2c" : "#1c1c1e", from, to, 1, 1);
      }
      this.later.push(() => {
        for (let s = from + 12; s < to - 6; s += 30) {
          const side = Math.round((s0 + s) / 30) % 2 ? 1 : -1;
          const cx = part[0]![0] + dx * s, cz = part[0]![1] + dz * s;
          // (the lamp stands on the pavement's kerb; a side street's mouth has no kerb to stand on)
          if (!this.free(id, cx, cz, dx, dz, [[side * (HALF + 0.8), 0]], 1)) continue;
          const lx = cx - dz * side * (HALF + 0.8), lz = cz + dx * side * (HALF + 0.8);
          this.at(lx, lz, dz * side, -dx * side, () => { k.lod(1); props.streetLamp(k); });
          this.stand(lx, lz, 0.4);
          this.lamps.push([lx + dz * side * 1.6, 7.6, lz - dx * side * 1.6]);
        }
        const bs = s0 === 0 ? 11 : pl - 11, bx = part[0]![0] + dx * bs, bz = part[0]![1] + dz * bs;
        if (this.free(id, bx, bz, dx, dz, [[HALF + 4, -2.6], [HALF + 4, 0], [HALF + 4, 2.6]], 1.8)) {
          this.at(bx - dz * (HALF + 4), bz + dx * (HALF + 4), dz, -dx, () => { k.lod(1); props.busShelter(k); this.life.shelter(); });
          this.stand(bx - dz * (HALF + 4), bz + dx * (HALF + 4), 3.4);
        }
      });
      this.signing.push(() => this.collectorSigns(part, HALF, s0 === 0));
    }
    // the dawar: a ring of asphalt round an island, traffic going anticlockwise
    g.disc(mid[0], mid[1], R, MAIN_Y, ASPHALT, 6.5);
    const round: P2[] = [];
    for (let t = 0; t <= 32; t++) round.push([mid[0] + Math.sin(t / 32 * Math.PI * 2) * (R + 1.3), mid[1] + Math.cos(t / 32 * Math.PI * 2) * (R + 1.3)]);
    this.strip(-1, round, 0, 2.6, PAVE_Y, PAVING);
    g.disc(mid[0], mid[1], 7.1, PAINT_Y + 0.02, "#e3bb2c", 6.6, 24);
    const kinds = ["fountain", "sculpture", "grass"] as const;
    this.at(mid[0], mid[1], dx, dz, () => props.roundaboutIsland(k, 6.5, kinds[seed % 3]!, seed));
    for (const half of [0, 1]) {
      const arc: P2[] = [];
      for (let t = 0; t <= 8; t++) {
        // (from the bearing we came in on, round the island's right-hand side)
        const th = a + (half ? 0 : Math.PI) - (t / 8) * Math.PI;
        arc.push([mid[0] + Math.sin(th) * 10.8, mid[1] + Math.cos(th) * 10.8]);
      }
      this.road(arc, 7, 1, "main", 6, undefined, true);
    }
  }

  /** the strips a block's cut into (lots back to back, a street between strips), and the lots along them */
  private plan(b: Block, street: number, lot: number, strip: number) {
    const nS = Math.max(1, Math.round((b.d + street) / (strip + street)));
    const sd = (b.d - (nS - 1) * street) / nS;
    const half = b.w / 2 - street / 2, nL = Math.max(1, Math.floor(half / lot));
    return { nS, sd, lotD: sd / 2, nL, lotW: half / nL };
  }

  /**
   * a block's streets: between the strips, and one across the middle; lit, signed, binned. `street`
   * is the whole way between the lots: the asphalt, and a sandy verge either side that cars park on.
   */
  private streets(b: Block, street: number, nS: number, sd: number, seed: number, colour = ASPHALT): void {
    const k = this.kit, rnd = rng(seed);
    // (laid once every road's known: each end runs on into the road it meets, or closes in a turning circle)
    const lay = (a: P2, c: P2, name: string) => {
      const line: P2[] = [this.out(b, a[0], a[1]), this.out(b, c[0], c[1])];
      this.minor.push({ id: this.road(line, street - 2 * VERGE, 1, "street", 6, name), colour, block: b, paint: false, verge: VERGE });
    };
    for (let s = 0; s < nS - 1; s++) {
      const z = -b.d / 2 + (s + 1) * sd + s * street + street / 2;
      lay([-b.w / 2 - 10, z], [b.w / 2 + 10, z], `Street ${s + 1}`);
      for (let x = -b.w / 2 + 12; x < b.w / 2 - 8; x += 31) {
        if (Math.abs(x) < street) continue;
        const side = Math.round(x / 31) % 2 ? 1 : -1;
        this.put(b, x, z + side * (street / 2 - 0.1), side > 0 ? Math.PI : 0, () => { k.lod(1); props.streetLamp(k); });
        const [wx, wz] = this.out(b, x, z + side * (street / 2 - 1.6));
        this.lamps.push([wx, 7.6, wz]);
        this.stand(...this.out(b, x, z + side * (street / 2 - 0.1)), 0.4);
        if (Math.abs(x + 9) < street) continue;
        if (rnd() < 0.3) { this.put(b, x + 9, z - side * (street / 2 - 0.9), Math.PI / 2, () => { k.lod(2); props.dumpster(k, rnd() < 0.6 ? "green" : "yellow"); }); this.stand(...this.out(b, x + 9, z - side * (street / 2 - 0.9)), 1.3); }
        else if (rnd() < 0.12) { this.put(b, x + 9, z - side * (street / 2 + 0.2), 0, () => { k.lod(2); (rnd() < 0.5 ? props.junctionBox : props.telecomCabinet)(k); }); this.stand(...this.out(b, x + 9, z - side * (street / 2 + 0.2)), 0.8); }
      }
      // where it crosses the cross street: "stop", either way
      const cross = (street - 2 * VERGE) / 2, zl = z;
      this.signing.push(() => {
        for (const e of [-1, 1]) {
          const [x, wz] = this.out(b, e * (cross + 2.2), zl), [x1, z1] = this.out(b, e * (cross + 3.2), zl);
          this.roadSign(x, wz, x - x1, wz - z1, street / 2 - VERGE + 1.3, 1, ["stop"]);
        }
      });
      const sign = STREETS[(b.no * 3 + s) % STREETS.length]!;
      this.put(b, street / 2 + 0.6, z - street / 2 - 0.6, 0, () => { k.lod(2); props.streetSign(k, { ...sign, style: "street" }, "blue"); });
      this.stand(...this.out(b, street / 2 + 0.6, z - street / 2 - 0.6), 0.9);
    }
    lay([0, -b.d / 2 - 5], [0, b.d / 2 + 5], "Cross Street");
    const tag = BLOCKS[b.no % BLOCKS.length]!;
    this.put(b, -b.w / 2 - 1.5, -b.d / 2 - 1.5, Math.PI, () => { k.lod(2); props.streetSign(k, { ...tag, style: "street" }, "blue"); });
    this.stand(...this.out(b, -b.w / 2 - 1.5, -b.d / 2 - 1.5), 0.9);
  }

  /** a residential block: walled villas on tight sandy streets, with its mosque, pocket park, grocery and substation */
  private homes(b: Block, seed: number): void {
    const k = this.kit, rnd = rng(seed), ST = 7 + 2 * VERGE;
    const { nS, sd, lotD, nL, lotW } = this.plan(b, ST, 19, 46);
    this.streets(b, ST, nS, sd, seed, ASPHALT_OLD);
    const mid = Math.floor(nS / 2), civic = rnd() < 0.9 && nL >= 3;
    for (let s = 0; s < nS; s++) {
      const z0 = -b.d / 2 + s * (sd + ST);
      if (civic && s === mid) {
        // the block's own mosque and pocket park, either side of the cross street
        this.put(b, ST / 2 + lotW, z0 + sd / 2, 0, () => { const d = Math.min(34, sd - 2); homes.neighbourhoodMosque(k, Math.min(34, lotW * 2 - 2), d, seed + 1); this.life.mosque(d); });
        // (in Jabriya, the first block's park is the garden of the Tareq Rajab Museum)
        if (b.district === "Jabriya" && !this.tareq) {
          this.tareq = true;
          this.put(b, -ST / 2 - lotW, z0 + sd / 2, 0, () => heritage.tareqRajab(k, lotW * 2 - 2, sd - 2, 1980, this));
          const [x, z] = this.out(b, 0, z0 + sd / 2);
          this.spots.push({ name: "Tareq Rajab Museum (Jabriya)", x, z, heading: b.yaw - Math.PI / 2 });
        } else this.put(b, -ST / 2 - lotW, z0 + sd / 2, 0, () => { homes.pocketPark(k, lotW * 2 - 2, sd - 2, seed + 2); this.life.park(lotW * 2 - 2, sd - 2); });
      }
      for (const sx of [-1, 1]) for (let i = 0; i < nL; i++) {
        if (civic && s === mid && i < 2) continue;
        const x = sx * (ST / 2 + (i + 0.5) * lotW);
        for (const row of [0, 1]) {
          const z = z0 + lotD * (row + 0.5), turn = row ? 0 : Math.PI, corner = i === nL - 1;
          const ls = seed + s * 1000 + i * 37 + row * 7 + (sx > 0 ? 500 : 0);
          // the corner grocery, and the substation on another corner
          if (corner && s === 0 && row === 0 && sx > 0 && rnd() < 0.9) {
            this.put(b, x, z, turn, () => { k.place(lotW / 2 - 6, 0, lotD / 2 - 5, 0, () => { homes.baqala(k, 10, 8, ls); this.life.baqala(8); }); k.place(-lotW / 2 + 3, 0, lotD / 2 - 2, 0, () => { k.lod(2); props.dumpster(k, "green"); }); k.place(-3, 0, 2, 0.5, () => props.datePalm(k, 7, ls)); });
            continue;
          }
          if (corner && s === nS - 1 && row === 1 && sx < 0) {
            this.put(b, x, z, turn, () => { k.place(-lotW / 2 + 4, 0, lotD / 2 - 3.5, 0, () => homes.substation(k)); k.place(4, 0, lotD / 2 - 2, 0, () => { k.lod(2); props.telecomCabinet(k); }); k.place(2, 0, -2, 0, () => props.shadeTree(k, ls)); });
            continue;
          }
          this.put(b, x, z, turn, () => {
            homes.villa(k, lotW - 0.5, lotD - 0.3, ls);
            // a car or two left outside the wall
            if (rnd() < 0.5) k.place((rnd() - 0.5) * (lotW - 7), 0, lotD / 2 + 1.25, Math.PI / 2, this.car(rnd));
          });
        }
      }
    }
  }

  /** an apartment-and-shop block: 6 to 12 storeys over ground-floor shops, parking on the sand in front */
  private shops(b: Block, seed: number): void {
    const k = this.kit, rnd = rng(seed), ST = 9 + 2 * VERGE;
    const { nS, sd, lotD, nL, lotW } = this.plan(b, ST, 29, 54);
    this.streets(b, ST, nS, sd, seed);
    const souq = b.district === "Hawalli" && b.no % 3 === 0;
    for (let s = 0; s < nS; s++) {
      const z0 = -b.d / 2 + s * (sd + ST);
      if (souq && s === 0 && nL >= 2) this.put(b, ST / 2 + lotW, z0 + sd / 2, 0, () => { const w = Math.min(72, lotW * 2 - 4), d = Math.min(46, sd - 4); shops.brutalistSouq(k, w, d, seed); this.life.souq(w, d); });
      for (const sx of [-1, 1]) for (let i = 0; i < nL; i++) {
        if (souq && s === 0 && sx > 0 && i < 2) continue;
        const x = sx * (ST / 2 + (i + 0.5) * lotW);
        for (const row of [0, 1]) {
          const z = z0 + lotD * (row + 0.5), turn = row ? 0 : Math.PI, ls = seed + s * 1000 + i * 37 + row * 7 + (sx > 0 ? 500 : 0), r = rnd();
          this.put(b, x, z, turn, () => {
            // (a strip of sand in front: the parking)
            const w = lotW - 3, d = lotD - 6.5;
            if (r < 0.66) k.place(0, 0, -3, 0, () => homes.apartmentBlock(k, w, d, 6 + Math.floor(rnd() * 7), ls));
            else if (r < 0.8) k.place(0, 0, lotD / 2 - 6.5 - 4.5, 0, () => { const n = Math.max(2, Math.floor(w / 6)); shops.shopRow(k, n, ls); this.life.shops(n); });
            else if (r < 0.87) k.place(0, 0, -2, 0, () => { shops.coffeeShop(k, Math.min(14, w), 11, ls); this.life.coffee(11); k.place(-w / 2 + 3, 0, -8, 0, () => props.shadeTree(k, ls)); });
            else if (r < 0.93) k.place(0, 0, 0, 0, () => { k.place(-5, 0, 2, 0, () => { shops.shawarmaStand(k, ls); this.life.shawarma(); }); k.place(5, 0, -4, 0, () => { shops.grillSeating(k, ls); this.life.grill(); }); });
            else if (r < 0.97) k.place(0, 0, -2, 0, () => { homes.baqala(k, 10, 8, ls); this.life.baqala(8); });
            else k.place(0, 0, -2, 0, () => { const d = Math.min(30, lotD - 3); homes.neighbourhoodMosque(k, Math.min(30, w), d, ls); this.life.mosque(d); });
            // angle parking on the sandy shoulder
            for (let c = -w / 2 + 2; c < w / 2 - 1; c += 3.1) if (rnd() < 0.55) k.place(c, 0, lotD / 2 - 2.6, 0.5, this.car(rnd));
          });
        }
      }
    }
  }

  /** an industrial block: garages, tyre shops, warehouses and yards on wide dusty roads */
  private industry(b: Block, seed: number): void {
    const k = this.kit, rnd = rng(seed), ST = 11 + 2 * VERGE;
    const { nS, sd, lotD, nL, lotW } = this.plan(b, ST, 37, 62);
    this.streets(b, ST, nS, sd, seed, ASPHALT_OLD);
    for (let s = 0; s < nS; s++) {
      const z0 = -b.d / 2 + s * (sd + ST);
      for (const sx of [-1, 1]) for (let i = 0; i < nL; i++) {
        const x = sx * (ST / 2 + (i + 0.5) * lotW);
        for (const row of [0, 1]) {
          const z = z0 + lotD * (row + 0.5), turn = row ? 0 : Math.PI, ls = seed + s * 1000 + i * 37 + row * 7 + (sx > 0 ? 500 : 0), r = rnd();
          const w = lotW - 3, d = lotD - 3;
          this.put(b, x, z, turn, () => {
            if (r < 0.3) industry.garage(k, w, d, ls);
            else if (r < 0.42) industry.tireShop(k, w, d, ls);
            else if (r < 0.64) industry.warehouse(k, w, d, ls);
            else if (r < 0.74) industry.lumberYard(k, w, d, ls);
            else if (r < 0.9) {
              industry.vacantLot(k, w, d, ls);
              // heavy plant stood on the empty ground
              const plant = [industry.excavator, industry.wheelLoader, industry.dumpTruck, industry.containerStack];
              k.place(-w / 4, 0, -d / 5, rnd() * 6, () => plant[Math.floor(rnd() * plant.length)]!(k, ls));
              if (rnd() < 0.5) k.place(w / 4, 0, d / 5, rnd() * 6, () => (rnd() < 0.5 ? desert.waterTanker(k) : industry.forklift(k)));
            } else industry.constructionSite(k, w, d, ls);
            if (rnd() < 0.4) k.place((rnd() - 0.5) * (w - 6), 0, lotD / 2 + 0.4, Math.PI / 2, this.car(rnd));
          });
        }
      }
    }
  }

  /** a district's centre: the co-op with its strip of shops, the fuel station, the drive-thru, a mosque and a park */
  private centre(b: Block, seed: number): void {
    const k = this.kit, ST = 9;
    const line: P2[] = [this.out(b, -b.w / 2 - 10, 0), this.out(b, b.w / 2 + 10, 0)];
    this.minor.push({ id: this.road(line, ST, 1, "street", 6, "Co-op Street"), colour: ASPHALT, block: b, paint: true, verge: 1.4 });
    const hd = b.d / 2 - ST / 2, cw = Math.min(96, b.w * 0.56);
    // the inner half: the co-op and the fuel station, facing the street
    this.put(b, -b.w / 2 + cw / 2 + 2, -ST / 2 - hd / 2, 0, () => { shops.coopComplex(k, cw, hd - 3, seed); this.life.coop(cw, hd - 3); });
    const gw = Math.min(46, b.w - cw - 8);
    if (gw > 34) this.put(b, b.w / 2 - gw / 2 - 2, -ST / 2 - 18, 0, () => { shops.gasStation(k, gw, 33, seed % 3); this.life.fuel(33); });
    // the outer half, facing back at it
    let x = -b.w / 2 + 17;
    this.put(b, x, ST / 2 + 14, Math.PI, () => shops.driveThru(k, 30, 24, seed + 1));
    x += 36;
    this.put(b, x, ST / 2 + 8, Math.PI, () => { shops.coffeeShop(k, 13, 11, seed + 2); this.life.coffee(11); });
    x += 17;
    this.put(b, x, ST / 2 + 5, Math.PI, () => { shops.shawarmaStand(k, seed + 3); this.life.shawarma(); });
    this.put(b, x, ST / 2 + 16, Math.PI, () => { shops.grillSeating(k, seed + 3); this.life.grill(); });
    x += 28;
    if (x + 17 < b.w / 2) this.put(b, x, ST / 2 + 18, Math.PI, () => { homes.neighbourhoodMosque(k, 32, 32, seed + 4); this.life.mosque(32); });
    x += 38;
    if (x + 16 < b.w / 2) this.put(b, x, ST / 2 + 16, Math.PI, () => { homes.pocketPark(k, 30, 26, seed + 5); this.life.park(30, 26); });
    this.put(b, b.w / 2 - 5, hd - 2, 0, () => homes.substation(k));
    const [sx, sz] = this.out(b, 0, 0);
    if (!this.spots.some(s => s.name.startsWith("Co-op"))) this.spots.push({ name: `Co-op centre (${b.district})`, x: sx, z: sz, heading: b.yaw });
  }

  // ---- special places ----------------------------------------------------------------------------

  /** is anything claimed within `r` of (x, z)? (a district's block, or one of the places) */
  private claimed(x: number, z: number, r: number): boolean {
    return this.blocks.some(b => this.inside(b, x, z, r));
  }

  /** what the parks, hubs and stadiums are given to build with (see places.ts) */
  private placeHost() {
    const taken: Rect[] = this.blocks.map(b => ({ x: b.cx, z: b.cz, yaw: b.yaw, w: b.w, d: b.d }));
    return {
      kit: this.kit, map: this.map, net: this.net, roads: this.roads, taken, spots: this.spots,
      life: { lamps: this.lamps, floods: this.floods, hangouts: this.hangouts },
      solidsNear: (x: number, z: number, r: number) => {
        const out: KitSolid[] = [];
        for (let i = Math.floor((x - r) / 96); i <= Math.floor((x + r) / 96); i++) for (let j = Math.floor((z - r) / 96); j <= Math.floor((z + r) / 96); j++) out.push(...(this.solids.get(`${i},${j}`) ?? []));
        return out;
      },
      claim: (r: Rect, name: string) => {
        taken.push(r);
        this.blocks.push({ cx: r.x, cz: r.z, yaw: r.yaw, w: r.w, d: r.d, zone: "shops", no: 0, district: name });
      },
    };
  }

  /** Al Shaheed Park, Green Island, the Cultural Centre, the Scientific Center and the ferry, the big stadium */
  private places(): void {
    const built = buildPlaces(this.placeHost());
    Object.assign(this.placeSites, built.sites);
    this.ferryPier = built.pier;
  }

  /** the old town's landmarks, on the ground settled for each (see settleLandmarks), and the old market's alleys */
  private oldTown(L: Record<string, Site>): void {
    const k = this.kit, Y = 0.16;
    const at = (name: string, build: (s: Site) => void) => { const s = L[name]; if (s) k.place(s.x, Y, s.z, s.yaw, () => build(s)); };
    at("towers", () => marks.kuwaitTowers(k));
    at("hamra", () => marks.alHamra(k));
    at("liberation", () => marks.liberationTower(k));
    at("mosque", s => { marks.grandMosque(k, s.w, s.d); this.life.mosque(s.d); });
    at("seif", s => marks.seifPalace(k, s.w, s.d));
    at("assembly", s => marks.nationalAssembly(k, s.w, s.d));
    // the skyline's towers (see kit/lib/skyline), and Souq Sharq with its marina if there's sea in front
    for (const [name, build] of SKYLINE) at(name, () => build(k));
    at("sharq", s => marks.souqSharq(k, s.w, s.d, this.map.coastAt(s.x + Math.sin(s.yaw) * (s.d / 2 + 30), s.z + Math.cos(s.yaw) * (s.d / 2 + 30)) < -8));
    // Souk Al-Mubarakiya: shaded alleys of stalls, and the grills at their end
    at("souq", s => {
      this.mark("souq", s.w, s.d);
      for (let i = 0; i < 4; i++) k.place(-6, 0, -16.5 + i * 11, 0, () => { shops.souqAlley(k, 40, 90 + i); this.life.alley(40); });
      k.place(22, 0, -10, -Math.PI / 2, () => { shops.grillSeating(k, 95); this.life.grill(); });
      k.place(22, 0, 8, -Math.PI / 2, () => { shops.shawarmaStand(k, 96); this.life.shawarma(); });
      this.spots.push({ name: "Mubarakiya's alleys", x: s.x - 30, z: s.z - 11, heading: Math.PI / 2 });
    });
    // the heritage on the Gulf Road: the National Museum, Sadu House beside it, the Sharq fish market and its pier
    const front = (s: Site, name: string, f = 1) => this.spots.push({ name, x: s.x + Math.sin(s.yaw) * f * (s.d / 2 + 8), z: s.z + Math.cos(s.yaw) * f * (s.d / 2 + 8), heading: s.yaw + (f > 0 ? Math.PI : 0) });
    at("museum", s => { heritage.nationalMuseum(k, s.w, s.d, this); front(s, "Kuwait National Museum"); });
    at("sadu", s => { heritage.saduHouse(k, s.w, s.d, this); front(s, "Sadu House"); });
    at("fishmarket", s => {
      // (its front's on the sea: the pier runs out till the water's deep enough for the dhows)
      const p = k.toWorld(0, 0, s.d / 2), fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
      let pier = 0;
      while (pier < 44 && this.map.coastAt(p.x + fx * pier, p.z + fz * pier) > -18) pier += 2;
      k.place(-6, 0, 0, 0, () => heritage.fishMarket(k, s.w - 12, s.d - 2, Math.max(14, pier), this.map.info.sea - Y, 1961, this));
      k.place(s.w / 2 - 4, 0, -2, 0, () => heritage.karakStall(k, 62, this));
      front(s, "Sharq fish market", -1);
    });
  }

  /** between the old town's edge and the Second Ring: ministries, towers, the bus hub, a concrete souq */
  private oldTownEdge(): void {
    const k = this.kit, x0 = CENTRE[0];
    const site = (dx: number, w: number, d: number, build: () => void) => {
      const z = 578 + d / 2;
      if ([[-w / 2, -d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, d / 2]].every(([a, c]) => this.net.land(x0 + dx + a!, z + c!, 6) && Math.hypot(dx + a!, z + c! - CENTRE[1]) < RING_R[0]! - 17)) k.place(x0 + dx, 0, z, 0, build);
    };
    site(-168, 68, 44, () => { shops.brutalistSouq(k, 68, 44, 31); this.life.souq(68, 44); });
    site(-62, 88, 48, () => { shops.busHub(k, 88, 48, 32); this.life.hub(88, 48); });
    site(48, 54, 40, () => homes.ministry(k, 54, 40, 7, 33));
    site(184, 30, 28, () => homes.glassTower(k, 30, 28, 34, 34));
    site(228, 28, 26, () => homes.glassTower(k, 28, 26, 26, 35));
    site(-286, 28, 26, () => homes.glassTower(k, 28, 26, 30, 36));
    site(-330, 34, 24, () => homes.ministry(k, 34, 24, 5, 37));
    site(122, 90, 50, () => sky.jacc(k, 90, 50));
    this.spots.push({ name: "Bus station", x: x0 - 62, z: 640, heading: 0 });
  }

  /** past the Seventh Ring: the water towers, the mega mall, the last fuel before the desert, the first camps */
  private beyondTheRings(): void {
    const k = this.kit;
    const site = (r: number, deg: number, w: number, d: number, build: () => void, name?: string) => {
      const a = deg * DEG, [x, z] = polar(r, a);
      const b: Block = { cx: x, cz: z, yaw: a, w, d, zone: "homes", no: 0, district: "" };
      const fits = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([sx, sz]) => this.net.land(...this.out(b, sx! * w / 2, sz! * d / 2), 8)) && this.net.all.every(l => distanceTo(l.pts, x, z) > l.half + Math.min(w, d) / 2) && !this.claimed(x, z, Math.max(w, d) / 2);
      if (!fits) return;
      this.put(b, 0, 0, Math.PI, build);
      if (name) this.spots.push({ name, x: x - Math.sin(a) * (d / 2 + 8), z: z - Math.cos(a) * (d / 2 + 8), heading: a });
    };
    site(1990, -33, 180, 110, () => { shops.megaMall(k, 180, 110, 51); this.life.mall(110); }, "The mall");
    site(1915, -52, 128, 118, () => marks.waterTowers(k, 6, 52), "Water towers");
    site(1910, 50, 128, 118, () => marks.waterTowers(k, 6, 54));
    site(1960, 4, 128, 118, () => marks.waterTowers(k, 9, 3));
    site(2080, -12, 100, 90, () => marks.waterTowers(k, 4, 2));
    site(1870, -14, 46, 34, () => shops.gasStation(k, 44, 32, 1));
    site(1870, 22, 46, 34, () => shops.gasStation(k, 44, 32, 2));
    site(2010, 36, 54, 44, () => desert.camp(k, 50, 40, 54), "Desert camp");
    site(2075, 44, 54, 44, () => desert.camp(k, 50, 40, 55));
    site(1960, 60, 50, 40, () => desert.ezba(k, 45, 35, 56));
    site(2120, -44, 60, 50, () => industry.constructionSite(k, 56, 46, 57));
    // scrub and stones on the open sand
    const rnd = rng(58);
    for (let i = 0; i < 260; i++) {
      const [x, z] = polar(1830 + rnd() * 420, (-62 + rnd() * 130) * DEG);
      if (!this.net.land(x, z, 12) || this.net.all.some(l => distanceTo(l.pts, x, z) < l.half + 8) || this.claimed(x, z, 3)) continue;
      k.place(x, 0, z, rnd() * 6, () => { k.lod(1); (rnd() < 0.8 ? desert.scrub : desert.rocks)(k, i); });
    }
  }

  /** the Gulf Road's seaward side: the corniche, the beach and its boats, and a waterfront mall */
  private coast(): void {
    const k = this.kit, a = this.net.gulf, len = lengths(a.pts), total = len[len.length - 1]!, rnd = rng(61);
    let mall = false, karak = 0;
    // the sea clubs: at the stretches nearest where the Sha'ab Sea Club and the Yacht Club are
    const clubs = [
      { at: [15921, 696], name: { ar: "نادي الشعب البحري", en: "Al-Sha'ab Sea Club" } },
      { at: [16091, 751], name: { ar: "نادي اليخوت", en: "Yacht Club" } },
    ].map(c => {
      let best = 0, least = Infinity;
      for (let s = 30, i = 0; s < total - 30; s += 60, i++) { const [x, z] = along(a.pts, len, s); const d = Math.hypot(x - c.at[0]!, z - c.at[1]!); if (d < least) { least = d; best = i; } }
      return { ...c, i: best };
    });
    for (let s = 30, i = 0; s < total - 30; s += 60, i++) {
      const [x, z, dx, dz] = along(a.pts, len, s);
      // which side's the sea
      const side = this.map.coastAt(x - dz * 40, z + dx * 40) < this.map.coastAt(x + dz * 40, z - dx * 40) ? 1 : -1;
      const sx = -dz * side, sz = dx * side;
      const reach = this.map.coastAt(x + sx * (a.half + 12), z + sz * (a.half + 12));
      if (reach < 6 || this.claimed(x + sx * (a.half + 30), z + sz * (a.half + 30), 50)) continue;
      const club = clubs.find(c => c.i === i);
      if (club && reach > 14) {
        // its street front on the Gulf Road, its back on the beach, a jetty out from it
        const d = Math.min(42, Math.max(26, reach + 6)), u = a.half + 4 + d / 2;
        const at: P2[] = [];
        for (const du of [-d / 2, 0, d / 2]) for (let v = -29; v <= 29; v += 14.5) at.push([side * (u + du), v]);
        // (once every road's known: not across one that comes in from that side)
        this.later.push(() => {
          if (!this.free(-1, x, z, dx, dz, at, 1)) return;
          this.at(x + sx * u, z + sz * u, -sx, -sz, () => {
            heritage.seaClub(k, 58, d, club.name, 70 + i, this);
            let len = 14;
            while (len < 46 && this.map.coastAt(x + sx * (u + d / 2 + len), z + sz * (u + d / 2 + len)) > -16) len += 2;
            k.place(-16, 0, -d / 2, 0, () => heritage.jetty(k, len, 3, this.map.info.sea, 3, 71 + i, this));
          });
          this.spots.push({ name: club.name.en, x: x - sx * (a.half + 6), z: z - sz * (a.half + 6), heading: Math.atan2(sx, sz) });
          // (no road sign in front of its gate wall)
          for (let v = -29; v <= 29; v += 4) this.room.mark(x + sx * (a.half + 5) + dx * v, z + sz * (a.half + 5) + dz * v, 1.6);
        });
        continue;
      }
      // (the promenade's sea side is its own −z)
      // (the promenade goes in once every road's known: not across one that comes in from that side)
      this.later.push(() => {
        const own = this.roads.findIndex(r => r.name === a.en), at: P2[] = [];
        for (const u of [a.half + 3.5, a.half + 10, a.half + 16.5]) for (let v = -30; v <= 30; v += 10) at.push([side * u, v]);
        if (this.free(own, x, z, dx, dz, at, 1)) this.at(x + sx * (a.half + 10), z + sz * (a.half + 10), -sx, -sz, () => { marks.corniche(k, 60, 600 + i); this.life.corniche(60); });
      });
      if (!mall && reach > 44 && s > total * 0.35 && !clubs.some(c => Math.abs(c.i - i) < 2)) {
        mall = true;
        this.at(x + sx * (a.half + 62), z + sz * (a.half + 62), -sx, -sz, () => { shops.waterfrontMall(k, 130, 66, 62); this.life.waterfront(130, 66); });
        this.spots.push({ name: "Waterfront mall", x: x + sx * (a.half + 20), z: z + sz * (a.half + 20), heading: Math.atan2(sx, sz) });
        continue;
      }
      // the beach beyond
      const beach = (off: number, along_: number, build: () => void, yaw = 0) => {
        const bx = x + sx * off + dx * along_, bz = z + sz * off + dz * along_;
        if (this.map.coastAt(bx, bz) > 2) k.place(bx, this.map.heightAt(bx, bz), bz, Math.atan2(-sx, -sz) + yaw, build);
      };
      // a karak stall on the sand every few hundred metres, its stools out facing the sea
      const tea = i % 5 === 3 && this.map.coastAt(x + sx * (a.half + 22), z + sz * (a.half + 22)) > 6;
      if (tea) {
        beach(a.half + 22, 0, () => heritage.karakStall(k, 90 + i, this), Math.PI);
        if (!karak++) this.spots.push({ name: "Karak stall (Gulf Road)", x: x + sx * (a.half + 4), z: z + sz * (a.half + 4), heading: Math.atan2(sx, sz) });
      }
      for (let j = 0; j < 4; j++) { const v = -24 + j * 16 + rnd() * 5; if (!(tea && Math.abs(v) < 8)) beach(a.half + 22 + rnd() * 8, v, () => { k.lod(1); props.beachUmbrella(k, rnd() < 0.5 ? "wood" : "plastic"); }); }
      if (i % 4 === 1) beach(a.half + 28, 0, () => { k.lod(1); props.volleyballNet(k); });
      if (i % 3 === 0) beach(a.half + 30, 14, () => { k.lod(1); props.fishingBoat(k, i); }, rnd() * 2);
      if (i % 5 === 2) beach(Math.min(reach + a.half + 9, a.half + 40), 0, () => props.tetrapods(k, 50, i), 0);
      // a dhow riding at anchor off the beach
      if (i % 4 === 2) {
        const off = a.half + reach + 46, bx = x + sx * off, bz = z + sz * off;
        if (this.map.coastAt(bx, bz) < -14) k.place(bx, this.map.info.sea - 0.5, bz, rnd() * 6, () => props.dhow(k));
      }
    }
    const [x, z] = along(a.pts, len, total * 0.3);
    this.spots.push({ name: "Corniche", x, z, heading: 0 });
  }

  /** the bridge across the bay: up a ramp from the Jahra Road and out over the sea */
  private causeway(): void {
    const k = this.kit, g = this.ground;
    // (the Jahra Road's town end turns onto it: a flat stretch round the bend, then the ramp)
    const from = this.net.jahra.pts[0] ?? [14375, 470], dir: P2 = [-0.78, -0.626], H = 18, RAMP = 170, SPAN = 160, N = 6, OFF = 26;
    const start: P2 = [from[0] + dir[0] * OFF, from[1] + dir[1] * OFF];
    const yawX = Math.atan2(-dir[1], dir[0]);
    const pts: P2[] = [], ys: number[] = [];
    // the ramp: a bank of sand under a rising road (and steps of solid ground under that)
    for (let s = 0; s < RAMP; s += 2.5) {
      const y0 = H * (s / RAMP), x = start[0] + dir[0] * (s + 1.25), z = start[1] + dir[1] * (s + 1.25);
      k.place(x, 0, z, yawX, () => k.solid(0, 0, 2.5, 28, -3, y0));
    }
    k.place(start[0], 0, start[1], yawX, () => {
      k.quad([0, 0.02, 14], [RAMP, H, 14], [RAMP, H, -14], [0, 0.02, -14], ASPHALT);
      for (const side of [-1, 1]) {
        k.quad([0, 0, side * 14], [RAMP, H, side * 14], [RAMP, -2, side * 34], [0, -2, side * 16], "#c5ad82", { both: true });
        k.quad([0, 0.02 + 0.9, side * 14], [RAMP, H + 0.9, side * 14], [RAMP, H, side * 14], [0, 0.02, side * 14], "#b9b2a4", { both: true });
      }
    });
    g.ribbon([from, start], 28, ROAD_Y, ASPHALT);
    g.disc(from[0], from[1], 14, ROAD_Y, ASPHALT);
    for (let i = 0; i < N; i++) {
      const s = RAMP + SPAN * (i + 0.5);
      k.place(start[0] + dir[0] * s, 0, start[1] + dir[1] * s, yawX, () => marks.causewaySpan(k, SPAN));
    }
    const ps = RAMP + SPAN * 3;
    k.place(start[0] + dir[0] * ps, 0, start[1] + dir[1] * ps, yawX, () => marks.causewayPylon(k));
    // (where the deck ends here it carries on, out of the city's ground, to Subiya)
    const end = RAMP + SPAN * N;
    this.causewayEnd = { at: [start[0] + dir[0] * end, start[1] + dir[1] * end], dir, y: H };
    pts.push(from);
    ys.push(ROAD_Y);
    for (let s = 0; s <= end - 10; s += 20) {
      pts.push([start[0] + dir[0] * s, start[1] + dir[1] * s]);
      ys.push(s <= 0 ? ROAD_Y : s < RAMP ? H * (s / RAMP) : H);
    }
    pts.push(this.causewayEnd.at);
    ys.push(H);
    this.roads.push({ pts, ys, width: 24, lanes: 2, oneWay: false, kind: "highway", speed: 15, name: "Causeway" });
    this.spots.push({ name: "Causeway", x: start[0] - dir[0] * 8, z: start[1] - dir[1] * 8, heading: Math.atan2(dir[0], dir[1]) });
    void bearing; void ringName;
  }
}

const STREETS = Array.from({ length: 8 }, (_, i) => ({ ar: `شارع ${["١", "٢", "٣", "٤", "٥", "٦", "٧", "٨"][i]}`, en: `Street ${i + 1}` }));
const BLOCKS = Array.from({ length: 9 }, (_, i) => ({ ar: `قطعة ${["١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"][i]}`, en: `Block ${i + 1}` }));
