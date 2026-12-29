import * as THREE from "three";
import { personFor, type DressName } from "../../engine/character/people/look";
import type { SeatAt } from "../../engine/character/seat";
import type { Player } from "../../engine/player/Player";
import type { Crowd } from "../../playground/crowd/Crowd";
import type { FootMap } from "../../playground/crowd/footmap";
import { Kit } from "../../world/kit/Kit";
import { isRamadan } from "../../world/life/season";
import { SEAT_FWD } from "../../engine/character/seat";
import type { Extra } from "../services/live/extras";
import { T, type Text } from "../services/text";
import { iftarTable, STRING_H } from "./iftarTable";
import { BACK, outOf, seated, seatOf, setsTables, stageAt, TABLE, tableAt, type Stage, type TableSpot } from "./iftarPlan";

/**
 * Sunset in Ramadan, by the mosque nearest you that sets tables out: they're laid in the afternoon, people sit
 * down at them one by one, and wait; the street's all but empty and nobody lifts a thing. Then the call,
 * and everybody has a date and a mouthful of water, and in a little while they get up and go in to pray.
 *
 * There's a place for you if you want one, before sunset or after; when it's time you're handed dates and
 * water like everybody else. Nobody minds if you've had something already: that's your own affair.
 */
type Prompt = (key: string, p: { text: Text; at: () => { x: number; z: number }; r: number; act: () => void } | null) => void;
export interface Door { x: number; y: number; z: number; heading: number }
export interface IftarWorld {
  scene: THREE.Scene; crowd: Crowd; player: Player; foot: FootMap & { posts(l: Iterable<{ x: number; z: number; y: number; r?: number; h?: number }>): unknown; remove(p: never): void };
  /** the mosques' doors about */
  doors: () => Iterable<Door>;
  /** is the street round (x, z) in, solid things and all? */
  ready: (x: number, z: number) => boolean;
  height: (x: number, z: number) => number | null;
  taken: (x: number, z: number) => boolean;
  /** every door within `r` m, and where people stand about: none has a table before it */
  openings: (x: number, z: number, r: number) => { x: number; z: number }[];
  come: (at: { x: number; z: number }, face: number, women: boolean) => Extra | null;
  /** off to the mosque with them */
  pray: (w: Crowd["people"][number]) => boolean;
  /** could you see something come or go at (x, z)? */
  seen: (x: number, z: number) => boolean;
  tell: (who: "you" | "them", t: Text) => void;
  prompt: Prompt;
  /** dates and water: had */
  ate: () => void;
  solids: { addBoxes(b: { size: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; yaw: number }[], o?: { friction?: number }): unknown; remove(b: never): void } | null;
  lamps: { addGroup(key: string, flat: ArrayLike<number>, ground: () => number, kind: "deck", glow: boolean): void; removeGroup(key: string): void } | null;
  clock: { readonly timeOfDay: number; readonly dayMinutes: number };
  mobile: boolean;
}
const NEAR = 120, GONE = 170;
const SIT = T("Sit at the table", "اقعد على السفرة"), DATES = T("Take dates and water", "خذ تمر وماي");
const WELCOME = [T("Welcome. There's a place for you: sit with us.", "حياك الله، مكانك موجود، اقعد ويانا"), T("Come and break the fast with us.", "تفضل افطر ويانا"), T("Welcome, welcome. Not long now.", "يا هلا، ما بقى شي")];
const NOW = [T("Dates first. Please.", "التمر أول، تفضل"), T("In God's name. Help yourself.", "بسم الله، تفضل"), T("Water, dates. Eat, eat.", "ماي وتمر، سم سم")];
const BLESSED = [T("A blessed month to you.", "مبارك عليك الشهر"), T("May God accept it from us all.", "تقبل الله"), T("Come again tomorrow.", "لا تقطعنا، باجر بعد")];
const MEN: readonly DressName[] = ["dishdashaBare", "dishdashaCap", "shirt", "dishdashaShemagh", "teeJeans", "dishdasha"];

interface Guest { i: number; e: Extra | null; wait: number; date: number; drank: boolean; /** on their feet when they should be sat, s */ up: number; /** on their way out from the bench, s */ out: number }
interface Laid { spot: TableSpot; y: number; look: number; mesh: THREE.Mesh; body: unknown; posts: unknown; key: string; guests: Guest[] }

export class Iftar {
  private at: { door: Door; tables: Laid[] } | null = null;
  private look = 0;
  private step = 0;
  private round = 0;
  private greeted = false;
  private wished = false;
  private fed = false;
  /** dates and water are held out to him: the button's for them, not for getting up */
  offering = false;
  private readonly none = new Map<string, number>();
  private readonly shapes = new Map<number, THREE.BufferGeometry>();
  stage: Stage = "away";
  constructor(private readonly o: IftarWorld) {}

  /** for the tests and the console */
  get tables(): readonly { x: number; z: number; yaw: number; guests: number }[] { return this.at?.tables.map(t => ({ ...t.spot, guests: t.guests.filter(g => g.e?.here).length })) ?? []; }
  private get secs(): number { return (this.o.clock.dayMinutes || 1440) * 2.5; }

  /** a free place at a table within `r` m of (x, z) */
  seat(x: number, z: number, r: number): (SeatAt & { text: Text }) | null {
    if (!this.at || this.stage === "away") return null;
    let best: (SeatAt & { text: Text }) | null = null, d = r;
    for (const t of this.at.tables) for (let i = 0; i < 8; i++) {
      const s = seatOf(t.spot, i), q = Math.hypot(s.x - x, s.z - z);
      if (q >= d || t.guests.some(g => g.i === i && g.e) || this.o.crowd.people.some(w => !w.away && Math.hypot(w.c.root.position.x - s.x, w.c.root.position.z - s.z) < 0.42)) continue;
      d = q; best = { x: s.x, y: t.y, z: s.z, yaw: s.yaw, tight: true, back: BACK, text: SIT };
    }
    return best;
  }

  /** Is that a table's top or a bench's, or over one? (he doesn't climb those, nor vault over them: Player.unclimbed; and `by` that much more round them he neither jumps nor swings at anybody) */
  over(x: number, z: number, by = 0): boolean {
    return !!this.at?.tables.some(({ spot: t }) => { const c = Math.cos(t.yaw), s = Math.sin(t.yaw), dx = x - t.x, dz = z - t.z; return Math.abs(dx * c - dz * s) < TABLE.long / 2 + 0.5 + by && Math.abs(dx * s + dz * c) < TABLE.bench + 1 + by; });
  }

  update(dt: number, free: boolean): void {
    if (!isRamadan()) { if (this.at) this.away(); return; }
    if ((this.step += dt) < 0.15) return;
    const step = this.step, { clock, player } = this.o, p = player.character.root.position;
    this.step = 0;
    this.stage = stageAt(clock.timeOfDay, this.secs);
    if ((this.look -= step) <= 0) { this.look = 1; this.find(p); }
    const a = this.at;
    if (!a) return;
    const near = Math.min(...a.tables.map(t => Math.hypot(t.spot.x - p.x, t.spot.z - p.z)));
    a.tables.forEach((t, n) => this.fill(t, n, step));
    if (this.stage === "waiting" || this.stage === "eating") this.company(a.tables, step);
    this.host(a.tables, near, p, free);
  }

  /** The nearest mosque that has tables out, and a place found for them. */
  private find(p: { x: number; z: number }): void {
    const a = this.at, off = a ? Math.hypot(a.door.x - p.x, a.door.z - p.z) : Infinity;
    if (a && (off > GONE || this.stage === "away") && (off > GONE || !a.tables.some(t => this.o.seen(t.spot.x, t.spot.z)))) { this.away(); return; }
    if (a || this.stage === "away") return;
    let best: Door | null = null, d = NEAR;
    for (const q of this.o.doors()) {
      const k = Math.hypot(q.x - p.x, q.z - p.z);
      if (k >= d || !setsTables(q.x, q.z) || (this.none.get(this.name(q)) ?? 0) > 3 || !this.o.ready(q.x, q.z)) continue;
      d = k; best = q;
    }
    if (!best) return;
    const door = best, { foot, height, taken } = this.o, ways = this.o.openings(door.x, door.z, 20), g = { gap: (x: number, z: number) => foot.gap(x, z), height, taken: (x: number, z: number) => ways.some(w => Math.hypot(w.x - x, w.z - z) < 2.3) || taken(x, z) }, spots: TableSpot[] = [];
    for (let n = 0; n < (this.o.mobile ? 1 : 2); n++) { const s = tableAt(door, g, spots); if (s) spots.push(s); }
    // (not before your eyes: as you come round the corner, or look away)
    if (spots.some(s => Math.hypot(s.x - p.x, s.z - p.z) < 6 || (Math.hypot(s.x - p.x, s.z - p.z) < 90 && this.o.seen(s.x, s.z)))) return;
    if (!spots.length) { this.none.set(this.name(door), (this.none.get(this.name(door)) ?? 0) + 1); return; }
    this.at = { door, tables: spots.map((s, n) => this.lay(s, door, n)) };
    this.greeted = this.wished = this.fed = false;
  }
  private name(d: { x: number; z: number }): string { return `${Math.round(d.x)} ${Math.round(d.z)}`; }

  private lay(spot: TableSpot, door: Door, n: number): Laid {
    const { scene, foot, solids, lamps, height, mobile } = this.o, look = Math.abs(Math.round(door.x * 3 + door.z * 7) + n * 5) % 8, y = height(spot.x, spot.z)!, c = Math.cos(spot.yaw), s = Math.sin(spot.yaw);
    let g = this.shapes.get(look);
    if (!g) { this.shapes.set(look, g = Kit.geometry(k => iftarTable(k, look))); g.computeBoundingSphere(); }
    const mesh = new THREE.Mesh(g, Kit.material());
    mesh.position.set(spot.x, y, spot.z); mesh.rotation.y = spot.yaw; mesh.name = "a table set for iftar"; mesh.castShadow = !mobile; mesh.receiveShadow = true;
    scene.add(mesh);
    const along = (u: number, v: number): [number, number] => [spot.x + u * c + v * s, spot.z - u * s + v * c], posts: { x: number; z: number; y: number; r: number; h: number }[] = [];
    for (const v of [-TABLE.bench, -0.2, 0.2, TABLE.bench]) for (let u = -1.5; u <= 1.51; u += 0.3) { const [x, z] = along(u, v); posts.push({ x, z, y, r: 0.17, h: 1.2 }); }
    for (const u of [-1, 1]) { const [x, z] = along(u * (TABLE.long / 2 + 0.34), 0); posts.push({ x, z, y, r: 0.12, h: 2.5 }); }
    const box = (u: number, v: number, w: number, h: number, d: number) => { const [x, z] = along(u, v); return { size: { x: w, y: h, z: d }, pos: { x, y: y + h / 2, z }, yaw: spot.yaw }; };
    // (the benches a little higher than they look: at their own height you'd walk up over one and along the table)
    const body = solids?.addBoxes([box(0, 0, TABLE.long, 0.75, TABLE.deep), box(0, -TABLE.bench, TABLE.long - 0.1, 0.7, 0.32), box(0, TABLE.bench, TABLE.long - 0.1, 0.7, 0.32), ...[-1, 1].map(u => box(u * (TABLE.long / 2 + 0.34), 0, 0.06, 2.5, 0.06))], { friction: 0.6 }) ?? null;
    const key = `iftar ${this.name(spot)}`;
    lamps?.addGroup(key, [spot.x, y + STRING_H, spot.z], () => y, "deck", false);
    // (who comes: no two places filled in the same order at two tables, one left for you near the end)
    const order = [2, 5, 3, 4, 0, 7, 1].map(i => (n ? 7 - i : i)), most = mobile ? 4 : n ? 4 : 6;
    return { spot, y, look, mesh, body, posts: foot.posts(posts), key, guests: order.slice(0, most).map((i, k) => ({ i, e: null, wait: k * 0.4, date: 1 + ((k * 7 + look) % 5) * 0.7, drank: false, up: 0, out: -1 })) };
  }

  /** All of it put away, and whoever's still there on their way. */
  private away(): void {
    for (const t of this.at?.tables ?? []) {
      for (const g of t.guests) this.home(g);
      this.o.scene.remove(t.mesh);
      if (t.body) this.o.solids?.remove(t.body as never);
      this.o.foot.remove(t.posts as never);
      this.o.lamps?.removeGroup(t.key);
    }
    this.at = null;
    this.o.prompt("iftar", null); this.offering = false;
  }
  private home(g: Guest, pray = false): void {
    if (!g.e) return;
    if (g.e.here) { g.e.w.cup = undefined; g.e.w.eyes = undefined; g.e.w.gaze = undefined; g.e.release(); if (pray) this.o.pray(g.e.w); }
    g.e = null;
  }

  /** Who should be sat there by now, and isn't yet; and off with them when they've eaten. */
  private fill(t: Laid, n: number, dt: number): void {
    const { clock } = this.o, st = this.stage, want = seated(clock.timeOfDay, this.secs, t.guests.length);
    for (const [k, g] of t.guests.entries()) {
      if (g.e && !g.e.here) { g.e = null; g.wait = 4; }
      if (g.e) {
        if (st === "after") { this.getUp(t, g, dt); }
        else if (st === "eating") this.breaks(t, g, dt);
        else g.wait = 0.4 + outOf(t.spot, g.i).turn * 1.9 + ((k * 7 + t.look) % 5) * 0.5;
        // (up for something: somebody wanted to shake hands. Down again after)
        if (st !== "after") { if (g.e.w.seat || g.e.busy) g.up = 0; else if ((g.up += dt) > 1.2) { g.up = 0; this.sitAt(t, g, g.e); } }
        continue;
      }
      if (k >= want || (g.wait -= dt) > 0) continue;
      const s = seatOf(t.spot, g.i);
      // (nobody comes out of the air: they're there as you come, or while you look elsewhere)
      if (this.o.seen(s.x, s.z)) { g.wait = 1; continue; }
      const e = this.o.come({ x: s.x, z: s.z }, s.yaw, false);
      if (!e) { g.wait = 2.5; return; }
      g.e = e; g.wait = 1 + k * 0.5; g.out = -1; g.drank = false; g.date = 1 + ((k * 7 + t.look) % 5) * 0.7;
      const w = e.w;
      w.c.wear(personFor(t.look * 977 + n * 131 + g.i * 17 + 5, { dress: MEN[(t.look + k * 5 + n) % MEN.length]!, winter: false }).look);
      w.fidget = 0;
      this.sitAt(t, g, e);
      return;
    }
  }
  /** They've eaten: up, out from between the bench and the table by its nearer end, and in to pray. */
  private getUp(t: Laid, g: Guest, dt: number): void {
    const w = g.e!.w, o = outOf(t.spot, g.i);
    if (g.out < 0) {
      if ((g.wait -= dt) > 0 || g.e!.busy) return;
      g.out = 0; w.table = undefined; w.cup = undefined; w.eyes = w.gaze = undefined;
      this.o.crowd.through(w, o.x, o.z);
    } else if ((g.out += dt) > 9 || Math.hypot(w.c.root.position.x - o.x, w.c.root.position.z - o.z) < 0.3) this.home(g, true);
  }
  private sitAt(t: Laid, g: Guest, e: Extra): void {
    const s = seatOf(t.spot, g.i), fwd = SEAT_FWD * e.w.c.scale;
    this.o.crowd.place(e.w, s.x + Math.sin(s.yaw) * fwd, s.z + Math.cos(s.yaw) * fwd, s.yaw, t.y, "same");
    e.w.table = { top: t.y + TABLE.top, edge: TABLE.bench - TABLE.deep / 2 + 0.01 - fwd };
    e.sit(s.yaw);
  }
  /** The call: a date first, then water. */
  private breaks(t: Laid, g: Guest, dt: number): void {
    if ((g.date -= dt) > 0) return;
    const w = g.e!.w, m = this.o.crowd.mannersOf(w);
    if (!g.drank) { g.drank = true; g.date = 2.4; w.eyes = undefined; w.gaze = new THREE.Vector3(t.spot.x, t.y + 0.75, t.spot.z); m.start("give", 1.5); return; }
    if (!w.cup) { w.cup = "water"; w.gaze = undefined; }
    g.date = 5;
  }

  /** Waiting, a word now and then; eating, not many. */
  private company(tables: Laid[], dt: number): void {
    if ((this.round -= dt) > 0) return;
    this.round = 4 + Math.random() * 5;
    for (const t of tables) {
      const sat = t.guests.filter(g => g.e?.here && !g.e.busy);
      if (sat.length < 2) continue;
      const s = sat[Math.floor(Math.random() * sat.length)]!, m = this.o.crowd.mannersOf(s.e!.w);
      for (const q of sat) { const w = q.e!.w; w.gaze = undefined; w.eyes = q === s ? sat[(sat.indexOf(s) + 1) % sat.length]!.e!.w : Math.random() < 0.6 ? s.e!.w : undefined; if (q !== s && Math.random() < 0.3) this.o.crowd.mannersOf(w).nod(); }
      if (!m.busy) m.speak(this.stage === "waiting" ? this.round * 0.6 : 1.6);
    }
  }

  /** You, among them. */
  private host(tables: Laid[], near: number, p: THREE.Vector3, free: boolean): void {
    const { player, prompt, tell, crowd } = this.o, st = this.stage, who = tables.flatMap(t => t.guests).filter(g => g.e?.here).sort((a, b) => Math.hypot(a.e!.x - p.x, a.e!.z - p.z) - Math.hypot(b.e!.x - p.x, b.e!.z - p.z))[0]?.e, n = tables[0]!.look;
    if (near > GONE / 2) this.greeted = false;
    if (who && near < 6 && !this.greeted && st === "waiting") { this.greeted = true; crowd.mannersOf(who.w).start("heart", 1.7); crowd.mannersOf(who.w).nod(1.2); who.w.eyes = undefined; who.w.gaze = p.clone().setY(p.y + 1.4); tell("them", WELCOME[n % WELCOME.length]!); }
    const offer = free && !this.fed && near < 2.6 && (st === "eating" || st === "after") && player.cupLeft === 0;
    this.offering = offer;
    prompt("iftar", offer ? { text: DATES, at: () => p, r: 3, act: () => {
      prompt("iftar", null);
      if (!player.takeCup(3)) return;
      this.fed = true; player.manners.start("give", 0.9); this.o.ate();
      if (who) { crowd.mannersOf(who.w).nod(); tell("them", NOW[(n + 1) % NOW.length]!); }
    } } : null);
    if (this.fed && !this.wished && near > 7) { this.wished = true; if (who) tell("them", BLESSED[n % BLESSED.length]!); }
  }
  dispose(): void { if (this.at) this.away(); for (const g of this.shapes.values()) g.dispose(); }
}
