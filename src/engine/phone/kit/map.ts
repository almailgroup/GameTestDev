import * as THREE from "three";
import { Pic, type Brush, type Ink } from "../screen/brush";
import { FEEL, Scroller, Spring } from "../screen/motion";
import { Node, type Host, type Kept, type Look } from "./node";
import { theme } from "./theme";
import { lineOf, rtl, say, type Words } from "./words";

/** a place in the world, m: x east, z south */
export type Spot = readonly [number, number];
/** Draw the ground from (x0, z0) to (x1, z1) on a canvas `px` square. */
export type Ground = (g: CanvasRenderingContext2D, x0: number, z0: number, x1: number, z1: number, px: number, dark: boolean) => void | Iterator<unknown>;

/** a place's name on it: shown from `far` metres across the map, no nearer than `near`; the ones first in the list win */
export interface MapName { x: number; z: number; text: Words; far: number; near?: number; sea?: boolean }

export interface MapLook extends Look {
  ground: Ground;
  /** what's in the middle, and how many metres across, when it's first shown */
  middle: Spot; across: number;
  /** the closest and furthest it goes, metres across */
  near?: number; far?: number;
  /** how far its middle can be moved: least x and z, most x and z (not said: as far as you like) */
  within?: readonly [number, number, number, number];
  /** things on it: a node (a face, a spot; with `on`, it can be pressed, and the highlight goes from one to the next) at a place that may move; `foot`: its foot is at the place, not its middle */
  pins?: readonly { at: Spot | (() => Spot); node: Node; foot?: boolean }[];
  /** you, and the way you face (radians, 0 north) */
  you?: () => { x: number; z: number; turn: number } | null;
  /** a way drawn on it */
  way?: readonly Spot[];
  names?: readonly MapName[];
  /** a small button in its corner (back to you): the right stick's press, too */
  corner?: Node;
}

const TILE = 512;
interface Tile { pic: Pic; used: number }
/** the ground's tiles: each drawn once, one a frame at most, the ones not seen for longest dropped */
class Tiles {
  private readonly all = new Map<string, Tile>();
  private frame = 0;
  private made = false;
  constructor(private readonly ground: Ground, private readonly dark: boolean) {}
  tick(): void { this.frame++; this.made = false; }
  get(level: number, i: number, j: number, make: boolean): Pic | null {
    const k = `${level}/${i}/${j}`;
    let t = this.all.get(k);
    if (!t) {
      if (!make || this.made || typeof document === "undefined") return null;
      // (one at a time, a few milliseconds of it a frame; one that's gone out of the picture is let go of)
      let m = this.making;
      if (m && m.k !== k) { if (m.asked >= this.frame - 1) return null; m = null; }
      if (!m) {
        const c = document.createElement("canvas"), s = 2 ** level;
        c.width = c.height = TILE;
        m = { k, c, asked: 0, it: this.ground(c.getContext("2d")!, i * s, j * s, (i + 1) * s, (j + 1) * s, TILE, this.dark) ?? null };
        this.making = m;
      }
      m.asked = this.frame; this.made = true;
      if (m.it) for (const t0 = performance.now(); ;) { if (m.it.next().done) break; if (performance.now() - t0 > 3) return null; }
      this.making = null;
      const pic = new Pic(), x = new THREE.CanvasTexture(m.c);
      x.colorSpace = THREE.NoColorSpace;
      x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter;
      pic.texture = x; pic.ready = true;
      this.all.set(k, (t = { pic, used: 0 }));
      if (this.all.size > 28) { let old = "", least = Infinity; for (const [q, v] of this.all) if (v.used < least && q !== k) { least = v.used; old = q; } this.all.get(old)?.pic.dispose(); this.all.delete(old); }
    }
    t.used = this.frame;
    return t.pic;
  }
  private making: { k: string; c: HTMLCanvasElement; it: Iterator<unknown> | null; asked: number } | null = null;
  dispose(): void { for (const t of this.all.values()) t.pic.dispose(); this.all.clear(); }

  /** one lot for all the maps of a ground: what one page has drawn another needn't; and the last ground's let go of */
  private static had: { ground: Ground; dark: boolean; tiles: Tiles } | null = null;
  static of(ground: Ground, dark: boolean): Tiles {
    if (Tiles.had?.ground !== ground || Tiles.had.dark !== dark) { Tiles.had?.tiles.dispose(); Tiles.had = { ground, dark, tiles: new Tiles(ground, dark) }; }
    return Tiles.had.tiles;
  }
}

/** where a map's looking, kept by its page */
export interface Look2 { x: Scroller; z: Scroller; zoom: Spring; tiles: Tiles; shown?: { key: string; on: MapName[] } }
/** the names' size; and where a light edge is laid round them, so that they're read over roads */
const SMALL = 17, ROUND = [[-1.2, 0], [1.2, 0], [0, -1.2], [0, 1.2]] as const;

/** A map to move with a finger, the mouse and its wheel, or the right stick, and zoom with two fingers, the wheel or the triggers. */
export class MapView extends Node {
  private s: Look2 | null = null;
  private lastYou = 0;
  constructor(private readonly m: MapLook) {
    super({ clip: true, ...m }, [...(m.pins ?? []).map(p => p.node), ...(m.corner ? [m.corner] : [])]);
  }
  /** its corner's button, pressed: true if there's one */
  home(): boolean { const on = this.m.corner?.look.on; on?.(); return !!on; }
  get cornered(): boolean { return !!this.m.corner; }
  protected override get needsKept(): boolean { return true; }
  protected override settle(): void {
    const k = this.kept as Kept & { map?: Look2 };
    if (!k.map) {
      const free = () => { const s = new Scroller(); s.min = -1e9; s.max = 1e9; s.size = 1e9; return s; };
      k.map = { x: free(), z: free(), zoom: new Spring(Math.log2(this.m.across), FEEL.slide, 0.002), tiles: Tiles.of(this.m.ground, theme.dark) };
      const e = this.m.within;
      if (e) { k.map.x.min = e[0]; k.map.z.min = e[1]; k.map.x.max = e[2]; k.map.z.max = e[3]; }
      k.map.x.jump(this.m.middle[0]); k.map.z.jump(this.m.middle[1]);
    }
    k.map.tiles = Tiles.of(this.m.ground, theme.dark);
    this.s = k.map;
  }
  override fit(max: number, _fill: boolean, tall?: number): void {
    this.w = this.look.w ?? max; this.h = tall ?? this.look.h ?? max;
    for (const p of this.m.pins ?? []) p.node.fit(this.w, false);
    const c = this.m.corner;
    if (c) { c.fit(this.w, false); c.x = rtl() ? 10 : this.w - c.w - 10; c.y = this.h - c.h - 10; }
  }
  /** metres a point */
  private get scale(): number { return 2 ** this.s!.zoom.x / this.w; }

  // ---- moved -------------------------------------------------------------------------------------------
  /** by a finger: points (a scroller's in metres here, so a throw goes on as far whatever the zoom) */
  pan(dx: number, dy: number): void { const k = this.scale, s = this.s!; s.x.jump(s.x.x - dx * k); s.z.jump(s.z.x - dy * k); }
  throw(vx: number, vy: number): void { const k = this.scale, s = this.s!; if (Math.hypot(vx, vy) < 40) return; s.x.release(-vx * k); s.z.release(-vy * k); }
  drive(vx: number, vy: number): void { const k = this.scale, s = this.s!; s.x.drive(vx * k); s.z.drive(vy * k); }
  /** closer by `by` doublings, about a point of it (its middle, if not said); `now`: at once */
  closer(by: number, px = this.w / 2, py = this.h / 2, now = false): void {
    const s = this.s!, was = s.zoom.to, to = Math.max(Math.log2(this.m.near ?? 150), Math.min(Math.log2(this.m.far ?? 120000), was - by));
    if (to === was) return;
    const dk = (2 ** was - 2 ** to) / this.w, dx = (px - this.w / 2) * dk, dz = (py - this.h / 2) * dk;
    if (now) { s.zoom.set(to); s.x.jump(s.x.x + dx); s.z.jump(s.z.x + dz); }
    else { s.zoom.to = to; if (dx || dz) { s.x.glide(s.x.goal + dx); s.z.glide(s.z.goal + dz); } }
  }
  /** where it's looking, or on its way to */
  get at(): { x: number; z: number; across: number } { const s = this.s!; return { x: s.x.goal, z: s.z.goal, across: 2 ** s.zoom.to }; }
  /** Look at a place (and from how far, metres across). */
  look_(at: Spot, across?: number): void { const s = this.s!; s.x.glide(at[0]); s.z.glide(at[1]); if (across) s.zoom.to = Math.log2(across); }
  /** the highlight's on one of its pins: it's brought in from the edges */
  show(n: Node): void {
    const p = this.m.pins?.find(q => q.node === n), s = this.s;
    if (!p || !s) return;
    const at = typeof p.at === "function" ? p.at() : p.at, x = Math.abs(at[0] - s.x.x) / this.scale, y = Math.abs(at[1] - s.z.x) / this.scale;
    if (x > this.w * 0.32 || y > this.h * 0.3) this.look_(at);
  }

  private trace(b: Brush, way: readonly Spot[], x0: number, z0: number, k: number, t: number, ink: Ink): void {
    for (let i = 1; i < way.length; i++) b.line((way[i - 1]![0] - x0) / k, (way[i - 1]![1] - z0) / k, (way[i]![0] - x0) / k, (way[i]![1] - z0) / k, t, ink);
  }

  /** The names there's room for (which they are is settled once for a zoom, so that none comes and goes as the map's moved). */
  private write(b: Brush, names: readonly MapName[], x0: number, z0: number, k: number): void {
    const across = 2 ** (Math.round(Math.log2(k * this.w) * 3) / 3), key = `${across}|${say(names[0]?.text ?? "")}`, k1 = across / this.w;
    if (this.s!.shown?.key !== key) {
      const on: MapName[] = [], at: number[] = [];
      for (const n of names) {
        if (across > n.far || across < (n.near ?? 0)) continue;
        // (about how wide it is: hundreds of them measured to the point would hold a frame up)
        const w = say(n.text).length * 4.5 + 8, x = n.x / k1, y = n.z / k1;
        let free = true;
        for (let i = 0; i < at.length && free; i += 3) if (Math.abs(at[i]! - x) < at[i + 2]! + w && Math.abs(at[i + 1]! - y) < 30) free = false;
        if (free) { on.push(n); at.push(x, y, w); }
      }
      this.s!.shown = { key, on };
    }
    const ground = theme.dark ? 0x15191fc0 : 0xffffffd0, sea = theme.dark ? 0x6fa3c8ff : 0x3a7ea8ff, ink = theme.dark ? 0xc9ced8ff : 0x4c535eff;
    for (const n of this.s!.shown.on) {
      const x = (n.x - x0) / k, y = (n.z - z0) / k;
      if (x < -90 || y < -20 || x > this.w + 90 || y > this.h + 20) continue;
      const m = lineOf(say(n.text), SMALL, 650), l = x - m.w / 2, t = y - SMALL * 0.64;
      if (!n.sea) for (const [dx, dy] of ROUND) b.mark(m, l + dx, t + dy, ground);
      b.mark(m, l, t, n.sea ? sea : ink);
    }
  }

  protected override inside(b: Brush, host: Host): void {
    const s = this.s!, k = this.scale, { w, h } = this;
    // (its own springs: stepped by the page's clock)
    const dt = Math.max(0, Math.min(0.1, host.now - (this.kept!.mark || host.now)));
    this.kept!.mark = host.now;
    const a = s.x.step(dt), c = s.z.step(dt), d = s.zoom.step(dt);
    if (a || c || d) host.stir();
    b.box(0, 0, w, h, this.look.r ?? 0, theme.dark ? 0x15191fff : 0xe9ecefff);
    const x0 = s.x.x - (w / 2) * k, z0 = s.z.x - (h / 2) * k;
    // the ground at the size that's sharp, over whatever there is of it coarser
    s.tiles.tick();
    const fine = Math.max(4, Math.ceil(Math.log2((k * TILE) / Math.max(1, b.scale)) + 0.15));
    for (let l = fine + 2; l >= fine; l -= 2) {
      const size = 2 ** l;
      for (let j = Math.floor(z0 / size); j <= Math.floor((z0 + h * k) / size); j++) for (let i = Math.floor(x0 / size); i <= Math.floor((x0 + w * k) / size); i++) {
        const p = s.tiles.get(l, i, j, true);
        if (p) b.patch(p, (i * size - x0) / k, (j * size - z0) / k, size / k, size / k, 0, 0, 1, 1);
        else host.stir();
      }
    }
    if (this.m.names) this.write(b, this.m.names, x0, z0, k);
    if (this.m.way) { this.trace(b, this.m.way, x0, z0, k, 9, theme.dark ? 0x0b1a33ff : 0xffffffff); this.trace(b, this.m.way, x0, z0, k, 6, theme.accent); }
    for (const p of this.m.pins ?? []) {
      const at = typeof p.at === "function" ? p.at() : p.at, n = p.node, x = (at[0] - x0) / k - n.w / 2, y = (at[1] - z0) / k - (p.foot ? n.h : n.h / 2);
      if (Math.abs(x - n.x) > 0.05 || Math.abs(y - n.y) > 0.05) host.stir();
      n.x = x; n.y = y;
    }
    super.inside(b, host);
    const you = this.m.you?.();
    if (you) {
      const x = (you.x - x0) / k, y = (you.z - z0) / k, sum = x + y * 3 + you.turn;
      if (Math.abs(sum - this.lastYou) > 0.02) host.stir();
      this.lastYou = sum;
      b.shadow(x - 13, y - 11, 26, 26, 13, 5, 0x00000050);
      b.box(x - 13, y - 13, 26, 26, 13, 0xffffffff);
      b.box(x - 9.5, y - 9.5, 19, 19, 9.5, 0x1b77f2ff);
      const s1 = Math.sin(you.turn), c1 = -Math.cos(you.turn);
      b.line(x + s1 * 17, y + c1 * 17, x + s1 * 19, y + c1 * 19, 7, 0x1b77f2ff);
    }
  }
}
export const map = (look: MapLook): MapView => new MapView(look);
