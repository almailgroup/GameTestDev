import "./mapScreen.css";
import type { KuwaitMap, Place } from "./KuwaitMap";
import { isArabic, mapShows, type LabelBox, type PlaceName, type Tier } from "../real/places";
import { borders, compass, countryName, credit, destPin, isSea, MAP, rgb, scaleBar, seaName, youArrow } from "./mapDraw";
import { drawPlaceIcon, iconKinds } from "./mapIcons";
import { GROUPS, groupOf, layout, placeMark, type MapMark, type MarkIn, type NameIn } from "./mapMarks";

/**
 * The map screen (Tab, or the controller's View button): Kuwait and its neighbours drawn from the
 * game's own map (desert shaded by its rises, the sea by its depth), with the borders, the marked
 * places and where you are. Drag to move it, scroll to zoom; click a mark (or the list), or anywhere on
 * land, to make it where you're going (the mini map then shows the way) or to go there at once. On a
 * controller, the D-pad picks a place, A goes there and X makes it where you're going. On a touch
 * screen, pinch to zoom. The zoom eases to where the wheel or the pinch puts it, and the map's drawn
 * at the screen's own pixel density.
 *
 * Given the land's outline (`land`, the real-size world's coastline), the coast is drawn from it:
 * the sea's picture, then the land's clipped to the outline (anti-aliased), so the shore is a sharp
 * smooth line at any zoom, not the height grid's steps. Given place names (`names`), they're drawn
 * as on a web map: the governorates and cities from far out, the towns, then the suburbs, the areas
 * and the landmarks as you zoom in, each in English with its Arabic name under it, and none over a
 * more important one (world/real/places.ts).
 *
 * The places to go are marked with small pictures (mapIcons.ts): the best known from far out, the
 * rest as you come in, their names beside them, none over another or over a name (mapMarks.ts).
 * The ground, the roads and the borders are kept as one picture a little wider than the view: a
 * redraw that only slides it, or changes what's picked, stamps that picture and draws the names
 * and icons over it; a zoom stretches it for the moment and it's drawn sharp again once the zoom
 * rests. The side list, its filter and the legend are see-through grey panels over the map.
 */
/** the furthest out the map zooms, metres a pixel (the whole country in view) */
const MAX_SCALE = 90;

/** what another world's map screen does differently (real-size Kuwait's: world/real/realMap.ts) */
export interface MapScreenOptions {
  /** the picture's size, pixels across (2048) */
  resolution?: number;
  /** the furthest out it zooms, metres a pixel */
  maxScale?: number;
  /** somewhere you can go (default: in the country, on dry land, by the map's own walls) */
  landAt?: (x: number, z: number) => boolean;
  /** drawn over the land and the borders, under the marks */
  overlay?: (g: CanvasRenderingContext2D, toScreen: (x: number, z: number) => [number, number], scale: number, view: MapView) => void;
  /** the scale bar's words for a length */
  scaleLabel?: (length: string) => string;
  /** the place names (with them, a mark's own name shows only while it's picked) */
  names?: readonly PlaceName[];
  /** the land's outline: rings of world x, z (flat), and the holes in them */
  land?: { rings: readonly (readonly number[])[]; holes: readonly (readonly number[])[] } | null;
  /** the green on the land: the parks' and the farms' outlines, rings of world x, z (flat) */
  green?: { parks: readonly (readonly number[])[]; farms: readonly (readonly number[])[] } | null;
  /** how built-up the land is at a point, 0 to 1: the towns are painted a touch darker */
  builtAt?: (x: number, z: number) => number;
  /** the places marked with an icon (default: every place of the list, by what it's called) */
  marks?: readonly MapMark[];
  /** drawn after the names, kept clear of them (`taken`: the names' boxes, add yours): the road numbers and names */
  labels?: (g: CanvasRenderingContext2D, toScreen: (x: number, z: number) => [number, number], scale: number, view: MapView, taken: LabelBox[]) => void;
  /** a credit, in the corner */
  credit?: string;
}

/** the view as drawn: its middle (world x, z), metres a pixel, the canvas' size (CSS pixels) and density */
export interface MapView { cx: number; cz: number; scale: number; W: number; H: number; dpr: number }

/** each tier's names on the map: the English and Arabic sizes (px), weight, colour */
const NAME_STYLE: Record<Tier, { en: number; ar: number; weight: number; colour: string }> = {
  0: { en: 12.5, ar: 12, weight: 650, colour: "#8a6740" },
  1: { en: 17, ar: 14, weight: 800, colour: "#23212b" },
  2: { en: 14.5, ar: 12.5, weight: 700, colour: "#2c2a35" },
  3: { en: 12.5, ar: 11, weight: 600, colour: "#3b3944" },
  4: { en: 11, ar: 10, weight: 600, colour: "#5a5750" },
  5: { en: 11.5, ar: 10.5, weight: 600, colour: "#2c2a35" },
};
/** the governorates' capitals are spaced this wide */
const WIDE = "3.5px";
/** an icon's size on the map, and its name's letters (CSS px) */
const ICON = 30, MARK_FONT = 11.5, MARK_LINE = 13.5;
/** how far the kept picture of the ground reaches past the view on every side, and the most pixels it may hold */
const GROUND_MARGIN = 112, GROUND_PIXELS = 12e6;
const NAME_FONT = `system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Arabic", "Geeza Pro", Tahoma, sans-serif`;
type Ctx = CanvasRenderingContext2D & { letterSpacing: string };

/** a map's picture: the land's colours, and the sea's (null: one picture, the coast in it) */
interface Picture { land: HTMLCanvasElement; sea: HTMLCanvasElement | null }

export class MapScreen {
  private readonly el: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly list: HTMLDivElement;
  private readonly note: HTMLDivElement;
  private readonly picture: Picture;
  /** Kuwait City's own ground, drawn finer over its square (in the same colours, so no edge shows) */
  private readonly detail: { map: KuwaitMap; picture: Picture | null } | null;
  /** the land's outline as a path in world metres (null: the pictures' own coast) */
  private readonly landPath: Path2D | null = null;
  /** the names, most important first, and their sizes (measured once) */
  private readonly names: { p: PlaceName; w: number; h: number }[] = [];
  /** the names drawn last, to click */
  private hits: { box: LabelBox; p: PlaceName }[] = [];
  private nameIns: NameIn[] = [];
  /** the places marked with an icon: each with its name's lines and their size, and what a click on it offers */
  private readonly marks: (MarkIn & { lines: string[]; p: PlaceName })[] = [];
  private readonly markByName = new Map<string, MapMark>();
  /** the parks and the farms, as paths in world metres */
  private readonly green: { parks: Path2D; farms: Path2D } | null = null;
  /** the ground, the roads and the borders as last drawn: a picture wider than the view, and the view it was drawn for */
  private ground: { canvas: HTMLCanvasElement; cx: number; cz: number; scale: number; W: number; H: number; dpr: number } | null = null;
  /** a redraw waiting for a zoom to rest (the ground was stretched), and the redraw that draws it sharp */
  private settle = 0;
  private sharp = false;
  /** the list's filter: a group of places ("": all) */
  private group = "";
  private side!: HTMLElement;
  private legend!: HTMLElement;
  private dressed = false;
  /** where the zoom's easing to (and the screen point it zooms about) */
  private aim: { scale: number; sx: number; sy: number } | null = null;
  private frame = 0;
  private readonly touches = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; scale: number; wx: number; wz: number } | null = null;
  open = false;
  /** the centre of the view (world x, z) and metres per screen pixel */
  private cx = 0;
  private cz = 0;
  private scale = 6;
  private drag: { x: number; y: number; moved: boolean } | null = null;
  private pick = 0;
  /** fly over the map instead (hover mode) */
  onHover?: () => void;
  /** where you are and which way you face, for the arrow */
  you = { x: 0, z: 0, heading: 0 };
  /** where you're going, if anywhere (marked on the map) */
  dest: { x: number; z: number; name: string } | null = null;
  /** a place or spot picked: where you're going now (null: nowhere) */
  onDestination?: (d: { x: number; z: number; name: string } | null) => void;
  private readonly pop: HTMLDivElement;

  constructor(stage: HTMLElement, private readonly map: KuwaitMap, private readonly go: (x: number, z: number, name: string) => void, city: KuwaitMap | null = null, private readonly opts: MapScreenOptions = {}) {
    this.el = document.createElement("div");
    this.el.className = "mapscreen";
    this.el.innerHTML = `<canvas></canvas><div class="mapside"><h2>Kuwait</h2><div class="maplist"></div><button class="maphover">Hover over the map <kbd>O</kbd></button><p class="maphelp">Click a place or anywhere on land to set your destination or go there · drag to move · scroll to zoom · Tab to close</p></div><div class="mapnote"></div>`;
    stage.appendChild(this.el);
    this.canvas = this.el.querySelector("canvas")!;
    this.list = this.el.querySelector(".maplist")!;
    this.note = this.el.querySelector(".mapnote")!;
    this.pop = document.createElement("div");
    this.pop.className = "mappick";
    this.el.appendChild(this.pop);
    if (opts.land) {
      const path = new Path2D();
      for (const r of [...opts.land.rings, ...opts.land.holes]) {
        for (let k = 0; k < r.length; k += 2) if (k) path.lineTo(r[k]!, r[k + 1]!); else path.moveTo(r[k]!, r[k + 1]!);
        path.closePath();
      }
      this.landPath = path;
    }
    if (opts.green) {
      const rings = (l: readonly (readonly number[])[]) => { const path = new Path2D(); for (const r of l) { for (let k = 0; k < r.length; k += 2) if (k) path.lineTo(r[k]!, r[k + 1]!); else path.moveTo(r[k]!, r[k + 1]!); path.closePath(); } return path; };
      this.green = { parks: rings(opts.green.parks), farms: rings(opts.green.farms) };
    }
    this.picture = this.paint(map, opts.resolution ?? 2048);
    if (opts.names) {
      const g = document.createElement("canvas").getContext("2d") as Ctx;
      const order = [...opts.names].sort((a, b) => a.tier - b.tier || b.pop - a.pop);
      for (const p of order) {
        const st = NAME_STYLE[p.tier], top = p.en || p.ar, sub = p.en ? p.ar : "";
        g.font = `${st.weight} ${st.en}px ${NAME_FONT}`;
        g.letterSpacing = p.tier === 0 ? WIDE : "0px";
        let w = g.measureText(p.tier === 0 ? top.toUpperCase() : top).width;
        if (sub) { g.font = `500 ${st.ar}px ${NAME_FONT}`; g.letterSpacing = "0px"; w = Math.max(w, g.measureText(sub).width); }
        if (p.dot) w += 10;
        this.names.push({ p, w: w + 4, h: (st.en + (sub ? st.ar + 2 : 0)) * 1.15 + 2 });
      }
      this.nameIns = this.names.map(n => ({ x: n.p.x, z: n.p.z, tier: n.p.tier, w: n.w, h: n.h, dot: !!n.p.dot }));
    }
    this.mark(opts.marks ?? map.info.places.map(placeMark));
    // (painted the first time the map's opened: nothing more to do while the game starts)
    this.detail = city ? { map: city, picture: null } : null;
    (this.el.querySelector(".maphover") as HTMLButtonElement).onclick = () => this.onHover?.();
    if (!opts.landAt) this.findAbroad();
    map.info.places.forEach((p, i) => {
      const b = document.createElement("button");
      b.textContent = p.name;
      if (p.note) b.title = p.note;
      b.onclick = () => { this.pick = i; this.cx = p.x; this.cz = p.z; this.draw(); const [sx, sy] = this.toScreen(p.x, p.z); this.offer(p.x, p.z, p.name, sx, sy); };
      b.onmouseenter = () => { this.pick = i; this.draw(); };
      this.list.appendChild(b);
    });
    this.canvas.addEventListener("pointerdown", e => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      this.touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      this.canvas.setPointerCapture(e.pointerId);
      if (this.touches.size === 2) this.startPinch();
      else this.drag = { x: e.clientX, y: e.clientY, moved: false };
    });
    this.canvas.addEventListener("pointermove", e => {
      const t = this.touches.get(e.pointerId);
      if (!t) return;
      t.x = e.offsetX; t.y = e.offsetY;
      if (this.pinch && this.touches.size >= 2) {
        // (two fingers: the map scales with their spread, the point between them stays under them)
        const [a, b] = [...this.touches.values()] as [{ x: number; y: number }, { x: number; y: number }];
        const d = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        this.aim = null;
        this.scale = this.clampScale(this.pinch.scale * this.pinch.d / d);
        const [wx, wz] = this.toWorld(mx, my);
        this.cx += this.pinch.wx - wx; this.cz += this.pinch.wz - wz;
        if (this.drag) this.drag.moved = true;
        this.redraw();
        return;
      }
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) this.drag.moved = true;
      if (!this.drag.moved) return;
      this.cx -= dx * this.scale; this.cz -= dy * this.scale;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
      this.redraw();
    });
    const up = (e: PointerEvent, cancel: boolean) => {
      if (!this.touches.delete(e.pointerId)) return;
      if (this.pinch) {
        // (one finger left: it drags on from where it is, no jump, and no click)
        if (this.touches.size < 2) this.pinch = null;
        const rest = [...this.touches.values()][0];
        this.drag = rest ? { x: e.clientX - (e.offsetX - rest.x), y: e.clientY - (e.offsetY - rest.y), moved: true } : null;
        return;
      }
      const d = this.drag;
      this.drag = null;
      if (d && !d.moved && !cancel) this.click(e.offsetX, e.offsetY);
    };
    this.canvas.addEventListener("pointerup", e => up(e, false));
    this.canvas.addEventListener("pointercancel", e => up(e, true));
    this.canvas.addEventListener("wheel", e => {
      e.preventDefault();
      // (eased: each notch sets where the zoom's going, about the pointer)
      const from = this.aim?.scale ?? this.scale;
      this.aim = { scale: this.clampScale(from * Math.exp(e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0018))), sx: e.offsetX, sy: e.offsetY };
      this.redraw();
    }, { passive: false });
    window.addEventListener("resize", () => this.open && this.draw());
    this.dress();
  }

  /** The marks: each one's name as it's written on the map (a long one on two lines), measured once, and what a click on it offers (the list's place of that name, where it has one). */
  private mark(marks: readonly MapMark[]): void {
    const g = document.createElement("canvas").getContext("2d")!;
    g.font = `600 ${MARK_FONT}px ${NAME_FONT}`;
    const listed = new Map(this.map.info.places.map(p => [p.name, p]));
    for (const mark of marks) {
      let lines = [mark.label];
      if (mark.label.length > 17 && mark.label.includes(" ")) {
        // (broken at the space nearest its middle)
        const mid = mark.label.length / 2;
        let cut = -1;
        for (let k = 0; k < mark.label.length; k++) if (mark.label[k] === " " && (cut < 0 || Math.abs(k - mid) < Math.abs(cut - mid))) cut = k;
        lines = [mark.label.slice(0, cut), mark.label.slice(cut + 1)];
      }
      const at = listed.get(mark.name) ?? mark;
      this.marks.push({ mark, lines, w: Math.max(...lines.map(l => g.measureText(l).width)) + 4, h: lines.length * MARK_LINE + 2, p: { en: mark.name, ar: "", x: at.x, z: at.z, tier: 5, kind: "landmark", pop: 0 } });
      if (!this.markByName.has(mark.name)) this.markByName.set(mark.name, mark);
    }
  }

  /** the mark of a place of the list (one of its own if the map marks it, else by what it's called) */
  private markOf(p: Place): MapMark { return this.markByName.get(p.name) ?? placeMark(p); }

  /**
   * The panels over the map: the side list gets its filter (a chip for each group of places it
   * has), a button that folds it away and an icon on every line; the legend sits folded in the
   * corner. Their little pictures are drawn the first time the map's opened.
   */
  private dress(): void {
    this.el.classList.add("mapglass");
    this.side = this.el.querySelector(".mapside") as HTMLElement;
    const places = this.map.info.places, buttons = [...this.list.querySelectorAll("button")];
    const chips = document.createElement("div");
    chips.className = "mapchips";
    const has = new Set(places.map(p => { const m = this.markOf(p); return groupOf(m.id, m.kind); }));
    const chip = (id: string, label: string) => {
      const b = document.createElement("button");
      b.className = id === this.group ? "mapchip on" : "mapchip";
      b.textContent = label;
      b.onclick = () => {
        this.group = id;
        chips.querySelectorAll("button").forEach(c => c.classList.toggle("on", c === b));
        buttons.forEach((l, k) => { const m = this.markOf(places[k]!); l.hidden = !!id && groupOf(m.id, m.kind) !== id; });
        this.draw();
      };
      chips.appendChild(b);
    };
    chip("", "All");
    for (const gr of GROUPS) if (has.has(gr.id)) chip(gr.id, gr.label);
    this.side.insertBefore(chips, this.list);
    const fold = document.createElement("button");
    fold.className = "mapfold";
    fold.title = "Fold the list away";
    fold.onclick = () => { this.side.classList.toggle("folded"); this.draw(); };
    this.side.querySelector("h2")?.appendChild(fold);
    for (const b of buttons) { const c = document.createElement("canvas"); c.className = "mapicon"; b.prepend(c); }
    this.legend = document.createElement("div");
    this.legend.className = "maplegend";
    const head = document.createElement("button");
    head.className = "maplegend-head";
    head.textContent = "Legend";
    head.onclick = () => this.toggleLegend();
    const body = document.createElement("div");
    body.className = "maplegend-body";
    this.legend.append(head, body);
    this.el.appendChild(this.legend);
  }

  /** the legend, unfolded or folded away (its pictures drawn the first time it's unfolded) */
  toggleLegend(): void {
    const body = this.legend.querySelector(".maplegend-body") as HTMLElement;
    if (!body.childElementCount) {
      // the kinds of place this map marks, then its lines
      const kinds = new Set(this.marks.map(m => m.mark.kind));
      for (const k of iconKinds()) {
        if (!kinds.has(k.kind)) continue;
        const item = document.createElement("span"), c = document.createElement("canvas");
        c.className = "mapicon";
        item.append(c, k.label);
        body.appendChild(item);
        this.iconInto(c, "", k.kind);
      }
      for (const [cls, label] of [["motorway", "Motorway"], ["main", "Main road"], ["street", "Street"], ["border", "Border"]] as const) {
        if (cls !== "border" && !this.opts.overlay) continue;
        const item = document.createElement("span"), key = document.createElement("i");
        key.className = `mapkey mapkey-${cls}`;
        item.append(key, label);
        body.appendChild(item);
      }
    }
    this.legend.classList.toggle("open");
  }

  /** a small icon drawn into a canvas of a panel, at the screen's pixel density */
  private iconInto(c: HTMLCanvasElement, id: string, kind: string): void {
    const S = 24, dpr = devicePixelRatio;
    c.width = c.height = Math.round(S * dpr);
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPlaceIcon(g, id, kind, S / 2, S / 2, 20, { picked: false, dest: false });
  }

  private clampScale(s: number): number { return Math.min(this.opts.maxScale ?? MAX_SCALE, Math.max(0.6, s)); }

  private startPinch(): void {
    const [a, b] = [...this.touches.values()] as [{ x: number; y: number }, { x: number; y: number }];
    const [wx, wz] = this.toWorld((a.x + b.x) / 2, (a.y + b.y) / 2);
    this.pinch = { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), scale: this.scale, wx, wz };
    if (this.drag) this.drag.moved = true;
  }

  /** draw on the next frame (once, however many moves come before it), easing the zoom on */
  private redraw(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.open) return;
      const a = this.aim;
      if (a) {
        const [wx, wz] = this.toWorld(a.sx, a.sy);
        const k = Math.log(a.scale / this.scale);
        this.scale = Math.abs(k) < 0.004 ? a.scale : this.scale * Math.exp(k * 0.28);
        if (this.scale === a.scale) this.aim = null;
        const [nx, nz] = this.toWorld(a.sx, a.sy);
        this.cx += wx - nx; this.cz += wz - nz;
      }
      this.draw();
      if (this.aim) this.redraw();
    });
  }

  toggle(): void {
    this.open = !this.open;
    this.pop.classList.remove("show");
    this.el.classList.toggle("show", this.open);
    if (this.open) {
      // (the mouse back, if the game had it: the map is clicked)
      if (document.pointerLockElement) document.exitPointerLock?.();
      // where you are, and some 14 km round you (scroll out for the whole country)
      const h = Math.max(300, this.canvas.clientHeight), w = Math.max(300, this.canvas.clientWidth);
      this.aim = null;
      this.scale = Math.max(14000 / w, 9000 / h);
      this.cx = this.you.x; this.cz = this.you.z;
      this.draw();
    } else {
      // (closed: nothing kept, nothing waiting)
      clearTimeout(this.settle);
      this.ground = null;
    }
  }

  /** controller: D-pad picks a place (-1 / +1), A goes there */
  step(dir: number): void {
    const n = this.map.info.places.length;
    this.pick = (this.pick + dir + n) % n;
    const p = this.map.info.places[this.pick]!;
    this.cx = p.x; this.cz = p.z;
    this.draw();
  }
  choose(): void { this.goTo(this.map.info.places[this.pick]!); }
  /** controller: the place picked is where you're going */
  chooseDestination(): void {
    const p = this.map.info.places[this.pick]!;
    this.setDest({ x: p.x, z: p.z, name: p.name });
    this.toggle();
  }

  private setDest(d: { x: number; z: number; name: string } | null): void {
    this.dest = d;
    this.onDestination?.(d);
  }

  /** A spot picked: go there now, or make it where you're going (a little card beside it). */
  private offer(x: number, z: number, name: string, sx: number, sy: number): void {
    const pop = this.pop;
    pop.innerHTML = "";
    const title = document.createElement("div");
    title.className = "mappick-name";
    title.textContent = name;
    pop.appendChild(title);
    const button = (label: string, cls: string, act: () => void) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.className = cls;
      b.onclick = e => { e.stopPropagation(); pop.classList.remove("show"); act(); };
      pop.appendChild(b);
    };
    button("Set destination", "mappick-go", () => { this.setDest({ x, z, name }); this.toggle(); });
    button("Go there now", "", () => { this.go(x, z, name); this.toggle(); });
    if (this.dest) button("Clear destination", "", () => { this.setDest(null); this.draw(); });
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    pop.style.left = `${Math.min(Math.max(8, sx + 12), W - 190)}px`;
    pop.style.top = `${Math.min(Math.max(8, sy - 20), H - 150)}px`;
    pop.classList.add("show");
  }

  private goTo(p: Place): void {
    this.go(p.x, p.z, p.name);
    this.toggle();
  }

  private click(sx: number, sy: number): void {
    if (this.pop.classList.contains("show")) { this.pop.classList.remove("show"); return; }
    // a name on the map
    for (const { box, p } of this.hits) {
      if (sx >= box.x0 && sx <= box.x1 && sy >= box.y0 && sy <= box.y1) {
        const [px, py] = this.toScreen(p.x, p.z);
        return this.offer(p.x, p.z, p.en || p.ar, px, py);
      }
    }
    // a mark first
    if (!this.names.length) for (const p of this.map.info.places) {
      const [px, py] = this.toScreen(p.x, p.z);
      if (Math.hypot(px - sx, py - sy) < 14) return this.offer(p.x, p.z, p.name, px, py);
    }
    const [x, z] = this.toWorld(sx, sy);
    if (!this.landAt(x, z)) return this.say("You can't go there (sea, or over the border)");
    this.offer(x, z, "The spot you picked", sx, sy);
  }

  /** in the country, on dry land */
  private landAt(x: number, z: number): boolean {
    if (this.opts.landAt) return this.opts.landAt(x, z);
    const m = this.map, i = m.info;
    const fx = Math.round((x - i.x0) / i.cell), fz = Math.round((z - i.z0) / i.cell);
    if (fx < 0 || fz < 0 || fx >= i.n || fz >= i.n) return false;
    return m.coastAt(x, z) > 6 && !this.abroad[fz * i.n + fx];
  }

  private abroad!: Uint8Array;

  private say(t: string): void {
    this.note.textContent = t;
    this.note.classList.add("show");
    setTimeout(() => this.note.classList.remove("show"), 1800);
  }

  private toScreen(x: number, z: number): [number, number] {
    return [this.canvas.width / 2 / devicePixelRatio + (x - this.cx) / this.scale, this.canvas.height / 2 / devicePixelRatio + (z - this.cz) / this.scale];
  }
  private toWorld(sx: number, sy: number): [number, number] {
    return [this.cx + (sx - this.canvas.width / 2 / devicePixelRatio) * this.scale, this.cz + (sy - this.canvas.height / 2 / devicePixelRatio) * this.scale];
  }

  /**
   * A map's picture, from the game's own ground: desert sand shaded by its rises (lit from the
   * north-west), paler beaches, the land over the borders a little greyer, and the sea from
   * turquoise shallows to deep blue, `W` pixels across its square. The coast is smoothed from its
   * distance so it's a clean curve. (The colours come from the heights, the depths and the distance
   * to the coast alone: the city's ground and the country's meet at the same ones, so drawn the same
   * way they meet without an edge.)
   *
   * With the land's outline (`landPath`) it's two pictures: the land's colours everywhere and the
   * sea's everywhere, the outline choosing between them as they're drawn. (Then the land's slopes
   * are read from a metre and a half up, so the height grid's own coast leaves no line, and the
   * greyer land over the borders comes from a coarse grid of the border's side, blended, so it
   * doesn't step at its tiles.)
   */
  private paint(m: KuwaitMap, W: number): Picture {
    const { x0, z0, sea } = m.info;
    const px = m.size / W, split = !!this.landPath;
    const canvas = () => { const c = document.createElement("canvas"); c.width = c.height = W; return c; };
    const cl = canvas(), cs = split ? canvas() : null;
    const gl = cl.getContext("2d")!, gs = cs?.getContext("2d") ?? null;
    const img = gl.createImageData(W, W), simg = gs ? gs.createImageData(W, W) : null;
    const mix = (a: readonly number[], b: readonly number[], t: number) => a.map((v, k) => v + (b[k]! - v) * t);
    const ss = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
    // (the border's side, on a coarse grid, for the blend)
    const AC = 400, an = Math.ceil(m.size / AC) + 2;
    let abroad: Float32Array | null = null;
    if (split) {
      abroad = new Float32Array(an * an);
      for (let j = 0; j < an; j++) for (let i = 0; i < an; i++) abroad[j * an + i] = m.abroadAt(x0 + (i - 0.5) * AC, z0 + (j - 0.5) * AC) ? 1 : 0;
    }
    const abroadAt = (x: number, z: number): number => {
      if (!abroad) return m.abroadAt(x, z) ? 1 : 0;
      const fx = Math.min(an - 1.001, Math.max(0, (x - x0) / AC + 0.5)), fz = Math.min(an - 1.001, Math.max(0, (z - z0) / AC + 0.5));
      const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * an + i;
      return (abroad[o]! * (1 - u) + abroad[o + 1]! * u) * (1 - v) + (abroad[o + an]! * (1 - u) + abroad[o + an + 1]! * u) * v;
    };
    const hAt = split ? (x: number, z: number) => Math.max(1.5, m.heightAt(x, z)) : (x: number, z: number) => m.heightAt(x, z);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = x0 + (i + 0.5) * px, z = z0 + (j + 0.5) * px;
      const d = split ? 1e3 : m.coastAt(x, z), h = m.heightAt(x, z);
      // land: sand, lit by its slope, paler on the beach; greyer over the borders
      const e = split ? 50 : 6;
      // (the slope within the map's own square: the city's picture is drawn into the country's, and its edge mustn't read as a slope)
      const xa = Math.max(x0, x - e), xb = Math.min(x0 + m.size, x + e), za = Math.max(z0, z - e), zb = Math.min(z0 + m.size, z + e);
      const sx = (hAt(xb, z) - hAt(xa, z)) / (xb - xa), sz = (hAt(x, zb) - hAt(x, za)) / (zb - za);
      const light = Math.max(-1, Math.min(1, (sx + sz) * -9));
      // (warm sand, a shade deeper on the higher ground inland)
      let land = mix(MAP.sand, MAP.sandHigh, ss(0, split ? 160 : 9, h));
      land = land.map(v => v * (1 + 0.12 * light));
      if (d < 30) land = mix(land, MAP.beach, 0.6 * (1 - d / 30));
      const ab = abroadAt(x, z);
      // (the towns a touch darker; the land over the borders paler and greyer, so the country stands out)
      const bu = ab < 1 && this.opts.builtAt ? this.opts.builtAt(x, z) : 0;
      if (bu > 0) land = mix(land, MAP.built, 0.75 * bu * (1 - ab));
      if (ab > 0) land = mix(land, MAP.abroad, 0.7 * ab);
      // sea: shallows to deep
      // (under the outline's sea where the grid has land, a little deeper than nothing: no bright patches in the harbours)
      const depth = Math.max(split ? 2.2 : 0, sea - h);
      let water = mix(MAP.seaShallow, MAP.seaMid, ss(0.2, 4, depth));
      water = mix(water, MAP.seaDeep, ss(4, 17, depth));
      const o = (j * W + i) * 4;
      if (simg) {
        img.data[o] = land[0]!; img.data[o + 1] = land[1]!; img.data[o + 2] = land[2]!; img.data[o + 3] = 255;
        simg.data[o] = water[0]!; simg.data[o + 1] = water[1]!; simg.data[o + 2] = water[2]!; simg.data[o + 3] = 255;
        continue;
      }
      // a smooth coast: blend over about a pixel either side of where the distance crosses zero
      const t = ss(-px, px, d);
      const col = mix(water, land, t);
      img.data[o] = col[0]!; img.data[o + 1] = col[1]!; img.data[o + 2] = col[2]!; img.data[o + 3] = 255;
    }
    gl.putImageData(img, 0, 0);
    if (gs && simg) gs.putImageData(simg, 0, 0);
    return { land: cl, sea: cs };
  }

  /** abroad: land the physics walls off (its solid is well above its ground), not the sea */
  private findAbroad(): void {
    const { n } = this.map.info;
    this.abroad = new Uint8Array(n * n);
    for (let k = 0; k < n * n; k++) if (this.map.solidAbove[k] && this.map.coast[k]! > 0) this.abroad[k] = 1;
  }

  /**
   * The ground under everything else: the sea by its depth, the shallows along the shore, the land
   * inside its outline with its parks and farms, the beach, the borders, and what the world adds
   * (its roads), drawn for a view `v` into `g`.
   */
  private paintGround(g: CanvasRenderingContext2D, v: MapView): void {
    const { W, H, dpr } = v, i = this.map.info, size = this.map.size;
    const at = (x: number, z: number): [number, number] => [W / 2 + (x - v.cx) / v.scale, H / 2 + (z - v.cz) / v.scale];
    const screen = () => g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // (world metres in, the canvas' pixels out)
    const world = () => { const k = dpr / v.scale; g.setTransform(k, 0, 0, k, dpr * W / 2 - v.cx * k, dpr * H / 2 - v.cz * k); };
    screen();
    // (round the picture: the open sea's deep blue)
    g.fillStyle = rgb(MAP.seaDeep);
    g.fillRect(0, 0, W, H);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    const pictures = (which: "land" | "sea") => {
      const [ax, ay] = at(i.x0, i.z0);
      g.drawImage(this.picture[which] ?? this.picture.land, ax, ay, size / v.scale, size / v.scale);
      if (this.detail) {
        const m = this.detail.map, [dx, dy] = at(m.info.x0, m.info.z0);
        const pic = this.detail.picture ??= this.paint(m, 1024);
        g.drawImage(pic[which] ?? pic.land, dx, dy, m.size / v.scale, m.size / v.scale);
      }
    };
    if (this.landPath) {
      // the sea, a paler band of shallows hugging the shore, then the land inside its outline
      pictures("sea");
      g.save();
      world();
      g.lineJoin = "round";
      g.strokeStyle = "rgba(150,214,226,0.2)";
      g.lineWidth = Math.min(26, Math.max(9, 900 / v.scale)) * v.scale;
      g.stroke(this.landPath);
      g.strokeStyle = "rgba(190,234,238,0.3)";
      g.lineWidth = Math.min(10, Math.max(4, 300 / v.scale)) * v.scale;
      g.stroke(this.landPath);
      g.clip(this.landPath);
      screen();
      pictures("land");
      world();
      if (this.green) {
        g.fillStyle = MAP.farm; g.fill(this.green.farms);
        g.fillStyle = MAP.park; g.fill(this.green.parks);
      }
      // (a paler beach along the inside of the shore)
      g.strokeStyle = "rgba(248,238,212,0.6)";
      g.lineWidth = Math.max(3, 50 / v.scale) * v.scale;
      g.stroke(this.landPath);
      g.restore();
      // the shore itself: a fine line, so the coast is crisp at any zoom
      g.save();
      world();
      g.lineJoin = "round";
      g.strokeStyle = "rgba(88,128,150,0.6)";
      g.lineWidth = 1 * v.scale;
      g.stroke(this.landPath);
      g.restore();
      screen();
    } else pictures("land");
    borders(g, i.borders, at);
    this.opts.overlay?.(g, at, v.scale, v);
    screen();
  }

  /**
   * The ground in the view: its kept picture slid to where the view is now, or stretched while a
   * zoom's under way (and drawn sharp once it rests), else drawn anew a margin wider than the view.
   */
  private drawGround(g: CanvasRenderingContext2D, v: MapView): void {
    const bw = v.W + 2 * GROUND_MARGIN, bh = v.H + 2 * GROUND_MARGIN;
    // (a very big screen's is kept a little coarser than the screen)
    const dpr = Math.min(v.dpr, Math.sqrt(GROUND_PIXELS / (bw * bh)));
    clearTimeout(this.settle);
    let b = this.ground;
    if (b && b.W === bw && b.H === bh && b.dpr === dpr) {
      const r = b.scale / v.scale, x0 = v.W / 2 + (b.cx - v.cx) / v.scale - bw * r / 2, y0 = v.H / 2 + (b.cz - v.cz) / v.scale - bh * r / 2;
      const covers = x0 <= 0 && y0 <= 0 && x0 + bw * r >= v.W && y0 + bh * r >= v.H, exact = Math.abs(r - 1) < 1e-6;
      if (covers && exact) { g.drawImage(b.canvas, Math.round(x0 * v.dpr) / v.dpr, Math.round(y0 * v.dpr) / v.dpr, bw, bh); return; }
      if (covers && !this.sharp && r > 0.72 && r < 1.4) {
        g.drawImage(b.canvas, x0, y0, bw * r, bh * r);
        this.settle = window.setTimeout(() => { if (!this.open) return; this.sharp = true; this.draw(); this.sharp = false; }, 120);
        return;
      }
    }
    if (!b || b.W !== bw || b.H !== bh || b.dpr !== dpr) {
      const canvas = b?.canvas ?? document.createElement("canvas");
      canvas.width = Math.round(bw * dpr); canvas.height = Math.round(bh * dpr);
      b = this.ground = { canvas, cx: 0, cz: 0, scale: 1, W: bw, H: bh, dpr };
    }
    b.cx = v.cx; b.cz = v.cz; b.scale = v.scale;
    this.paintGround(b.canvas.getContext("2d")!, { cx: v.cx, cz: v.cz, scale: v.scale, W: bw, H: bh, dpr });
    g.drawImage(b.canvas, -GROUND_MARGIN, -GROUND_MARGIN, bw, bh);
  }

  /** how much of the canvas the side list covers, along its right edge or (a narrow screen) its bottom, and the box it lies over (folded: its title's) */
  private covered(W: number, H: number): { right: number; bottom: number; box: LabelBox | null } {
    const s = this.side.getBoundingClientRect?.(), c = this.canvas.getBoundingClientRect?.();
    if (!s || !c || !s.width || !s.height) return { right: 0, bottom: 0, box: null };
    const left = s.left - c.left, top = s.top - c.top, box = { x0: left - 4, y0: top - 4, x1: left + s.width + 4, y1: top + s.height + 4 };
    if (this.side.classList.contains("folded")) return { right: 0, bottom: 0, box };
    // (to the screen's edge: nothing's written in the sliver past it)
    if (left > W * 0.4) return { right: W - left, bottom: 0, box: { x0: left - 4, y0: 0, x1: W, y1: H } };
    if (top > H * 0.3) return { right: 0, bottom: H - top, box: { x0: 0, y0: top - 4, x1: W, y1: H } };
    return { right: 0, bottom: 0, box };
  }

  /**
   * Where the sea's name is written, across: where it belongs (`sx`), or slid west out from under
   * the list (`edge`: the list's left side) when it would run under it and there's water further
   * west for the whole of it.
   */
  private seaX(sx: number, sy: number, edge: number): number {
    const half = 132;
    if (sx + half <= edge || sx - half >= edge) return sx;
    const to = edge - half;
    // (its west end sits a little lower: the name climbs eastwards)
    for (const [x, y] of [[to - half, sy + 26], [to - half * 0.5, sy + 12], [to, sy]] as const) if (this.landAt(...this.toWorld(x, y))) return sx;
    return to;
  }

  draw(): void {
    const cv = this.canvas, dpr = devicePixelRatio;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext("2d")! as Ctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const i = this.map.info;
    const view: MapView = { cx: this.cx, cz: this.cz, scale: this.scale, W, H, dpr };
    if (!this.dressed) {
      // (the list's little pictures, the first time the map's seen)
      this.dressed = true;
      this.list.querySelectorAll("button").forEach((b, k) => { const m = this.markOf(i.places[k]!), c = b.querySelector("canvas"); if (c) this.iconInto(c, m.id, m.kind); });
    }
    this.drawGround(g, view);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const clear = this.covered(W, H), foot = H - clear.bottom;
    // (the legend's tab sits over the scale bar, wherever the list leaves that)
    const tab = `${clear.bottom + 62}px`;
    if (this.legend.style.bottom !== tab) this.legend.style.bottom = tab;
    // (nothing's written under the list, nor on a touch screen under the row of buttons along the top)
    const taken: LabelBox[] = clear.box ? [clear.box] : [];
    const touch = !!this.el.closest?.(".touch-ui"), upright = touch && W < 640;
    // (held upright those buttons fill the width, in two rows)
    if (touch) taken.push({ x0: upright ? 0 : W * 0.26, y0: 0, x1: W, y1: upright ? 78 : 50 });
    // country and sea names
    for (const l of i.labels) {
      const [sx, sy] = this.toScreen(l.x, l.z);
      if (sx < -400 || sx > W + 400 || sy < -200 || sy > H + 200) continue;
      if (isSea(l.name)) taken.push(...seaName(g, l.name, this.seaX(sx, sy, W - clear.right - 12), sy));
      else taken.push(countryName(g, l.name, sx, sy, l.name === "KUWAIT"));
    }
    // you, and where you're going: kept clear of the names
    const [yx, yy] = this.toScreen(this.you.x, this.you.z);
    taken.push({ x0: yx - 19, y0: yy - 19, x1: yx + 19, y1: yy + 19 });
    const dest = this.dest ? this.toScreen(this.dest.x, this.dest.z) : null;
    if (dest) taken.push({ x0: dest[0] - 11, y0: dest[1] - 30, x1: dest[0] + 11, y1: dest[1] + 4 });
    // (and the compass, the scale bar, the legend's tab and the credit, in the corners)
    const north = upright ? 112 : 37;
    taken.push({ x0: 8, y0: north - 29, x1: 66, y1: north + 29 }, { x0: 8, y0: foot - 100, x1: 110, y1: foot - 56 }, { x0: 8, y0: foot - 56, x1: 250, y1: foot });
    const cx = W - clear.right - 10;
    if (this.opts.credit) taken.push({ x0: cx - 190, y0: foot - 26, x1: cx, y1: foot });
    this.drawLabels(g, W, H, taken);
    this.opts.labels?.(g, (x, z) => this.toScreen(x, z), this.scale, view, taken);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (dest) destPin(g, dest[0], dest[1]);
    youArrow(g, yx, yy, Math.PI - this.you.heading);
    compass(g, 37, north);
    // scale bar: a round length, at least 60 pixels long
    const metres = [50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000].find(m => m / this.scale >= 60) ?? 25000, bar = metres / this.scale;
    const say = (m: number) => (m >= 1000 ? `${m / 1000} km` : `${m} m`);
    scaleBar(g, 24, foot - 22, bar, this.opts.scaleLabel ? this.opts.scaleLabel(say(metres)) : `${say(metres)} in the game (${say(metres * i.shrink)} in Kuwait)`);
    if (this.opts.credit) credit(g, this.opts.credit, cx, foot - 14);
    this.list.querySelectorAll("button").forEach((b, k) => b.classList.toggle("on", k === this.pick));
  }

  /**
   * The icons and the place names in view at this zoom, the more important first, each where it
   * overlaps nothing drawn already (`taken`; theirs are added): an icon with its name beside it,
   * a place's name in English over the Arabic, dark with a white halo, the governorates in spaced
   * capitals. The place picked, and the one you're going to, always show, ringed. A click on any
   * of them offers it (`hits`).
   */
  private drawLabels(g: Ctx, W: number, H: number, taken: LabelBox[]): void {
    const picked = this.map.info.places[this.pick];
    const pm = picked ? this.markByName.get(picked.name) : undefined, dm = this.dest ? this.markByName.get(this.dest.name) : undefined;
    const forced = new Set<MapMark>();
    if (pm) forced.add(pm);
    if (dm) forced.add(dm);
    const group = this.group;
    const lay = layout({ cx: this.cx, cz: this.cz, scale: this.scale, W, H }, this.nameIns, this.marks, {
      size: ICON, taken, forced, shows: mapShows, ...(group ? { only: (m: MapMark) => groupOf(m.id, m.kind) === group } : {}),
    });
    this.hits = [];
    g.textBaseline = "middle";
    g.lineJoin = "round";
    const text = (t: string, x: number, y: number, font: string, colour: string, spacing: string) => {
      g.font = font;
      g.letterSpacing = spacing;
      g.direction = isArabic(t) ? "rtl" : "ltr";
      // (left and centre are the page's, not the line's: an Arabic line sits where an English one would)
      g.lineWidth = 3.2; g.strokeStyle = "rgba(255,255,255,0.94)";
      g.strokeText(t, x, y);
      g.fillStyle = colour;
      g.fillText(t, x, y);
    };
    for (const ic of lay.icons) {
      const e = this.marks[ic.i]!, m = e.mark;
      drawPlaceIcon(g, m.id, m.kind, ic.x, ic.y, ICON, { picked: m === pm, dest: m === dm && m !== pm });
      taken.push(ic.box);
      let box = ic.box;
      if (ic.label) {
        const l = ic.label, y0 = l.y - (e.lines.length - 1) * MARK_LINE / 2;
        g.textAlign = l.align;
        e.lines.forEach((t, k) => text(t, l.x, y0 + k * MARK_LINE, `600 ${MARK_FONT}px ${NAME_FONT}`, NAME_STYLE[5].colour, "0px"));
        taken.push(l.box);
        box = { x0: Math.min(box.x0, l.box.x0), y0: Math.min(box.y0, l.box.y0), x1: Math.max(box.x1, l.box.x1), y1: Math.max(box.y1, l.box.y1) };
      }
      this.hits.push({ box, p: e.p });
    }
    for (const k of lay.names) {
      const n = this.names[k.i]!, p = n.p, st = NAME_STYLE[p.tier], { sx, sy, box } = k;
      taken.push(box);
      this.hits.push({ box, p });
      const top = p.en || p.ar, sub = p.en ? p.ar : "";
      const lineH = st.en * 1.15, y1 = sub ? sy - (st.ar * 1.15 + 2) / 2 : sy, x = p.dot ? sx + 7 : sx;
      g.textAlign = p.dot ? "left" : "center";
      if (p.dot) {
        g.fillStyle = p.dot; g.strokeStyle = "#fff"; g.lineWidth = 1.6;
        g.beginPath(); g.arc(sx, y1, 4, 0, Math.PI * 2); g.fill(); g.stroke();
      }
      text(p.tier === 0 ? top.toUpperCase() : top, x, y1, `${st.weight} ${st.en}px ${NAME_FONT}`, p.dot ?? st.colour, p.tier === 0 ? WIDE : "0px");
      if (sub) text(sub, x, y1 + lineH / 2 + st.ar * 0.575 + 2, `500 ${st.ar}px ${NAME_FONT}`, st.colour, "0px");
    }
    // a place picked that the map has no icon for: a ringed dot and its name
    if (picked && !pm) {
      const [sx, sy] = this.toScreen(picked.x, picked.z);
      g.fillStyle = "#2f7df6"; g.strokeStyle = "#fff"; g.lineWidth = 2.4;
      g.beginPath(); g.arc(sx, sy, 7, 0, Math.PI * 2); g.fill(); g.stroke();
      g.textAlign = "left";
      text(picked.name, sx + 12, sy, `700 13px ${NAME_FONT}`, NAME_STYLE[1].colour, "0px");
      taken.push({ x0: sx - 8, y0: sy - 9, x1: sx + 16 + g.measureText(picked.name).width, y1: sy + 9 });
    }
    g.direction = "ltr";
    g.letterSpacing = "0px";
    g.textAlign = "start";
  }
}
