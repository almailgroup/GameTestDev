import "./mapScreen.css";
import "./mapControls.css";
import type { Device } from "../../engine/core/Input";
import { padIconFor, padKind, type PadKind } from "../../playground/ui/padIcons";
import { isArabic, mapShows, nameKey, type LabelBox, type PlaceName, type Tier } from "../real/places";
import type { KuwaitMap, Place } from "./KuwaitMap";
import { borders, compass, countryName, credit, destPin, isSea, MAP, rgb, scaleBar, seaName, viewSpot, youArrow } from "./mapDraw";
import { MapGround, type Bound } from "./mapGround";
import { SEA_TILT, seaSize } from "./mapSea";
import { artFor } from "./mapIconArt";
import { drawPlaceIcon, iconKinds } from "./mapIcons";
import { besideYou, GROUPS, groupOf, iconReach, layout, placeMark, type MapMark, type MarkIn, type NameIn } from "./mapMarks";
import { ease, farText, HOLD, KIND_WORDS, magnet, mapHints, mapWish, PAN_SPEED, REACH, ZOOM_RATE, type MapInput } from "./mapPad";

/**
 * The map screen (Tab, or the controller's View button): Kuwait and its neighbours drawn from the
 * game's own map (desert shaded by its rises, the sea by its depth), with the borders, the marked
 * places and where you are, and the way along the roads to where you're going.
 *
 * A controller: the left stick moves the view under a crosshair in the middle, the triggers zoom
 * (right in, left out; so does the right stick, up and down), and A (Cross) makes what the
 * crosshair's on where you're going: a place's icon, which it leans onto when near, or the bare
 * spot. A again there clears it. X (Square) held goes there at once, the D-pad steps through the
 * list, LB and RB (L1, R1) through its groups, the left stick pressed unfolds the legend, the right
 * one comes back to where you are, B (Circle) closes. The keys do the same: WASD or the arrows,
 * + and −, Enter, G held, Q and E, L, C, Escape. The mouse drags and scrolls; a click on an icon (or a name, or the list) picks it, a click on open land makes that where you're
 * going. A finger drags, two pinch, a tap picks an icon or a spot. What's picked has a card: its
 * icon and names, what it is, how far, and the buttons. `control` reads the game's input each frame the
 * map's open; everything eases, and the map's drawn again only while something moves, at the
 * screen's own pixel density.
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
 * The ground, the roads and the borders are kept as pictures (mapGround.ts): a redraw stamps one
 * and draws the way, the names and the icons over it. The side list, its filter and the legend are
 * see-through grey panels over the map; the bar of hints is a strip under it.
 */
/** the furthest out the map zooms, metres a pixel (the whole country in view) */
const MAX_SCALE = 90;

/** what another world's map screen does differently (real-size Kuwait's: world/real/realMap.ts) */
export interface SpotFor { title: string; why(x: number, z: number): string | null; pick(x: number, z: number): void; shade: { picture: CanvasImageSource; x0: number; z0: number; x1: number; z1: number } }
export interface MapScreenOptions {
  /** the picture's size, pixels across (2048) */
  resolution?: number;
  /** the furthest out it zooms, metres a pixel */
  maxScale?: number;
  /** ... or as far as this (the country, world x and z) is all in view, on a small screen: further than `maxScale` if need be */
  whole?: { x0: number; z0: number; x1: number; z1: number };
  /** somewhere you can go (default: in the country, on dry land, by the map's own walls) */
  landAt?: (x: number, z: number) => boolean;
  /** drawn over the land and the borders, under the marks (a generator gives way between its parts: the ground's painted a little at a time) */
  overlay?: (g: CanvasRenderingContext2D, toScreen: (x: number, z: number) => [number, number], scale: number, view: MapView) => Iterable<unknown> | void;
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

/** something picked that isn't a place of the list: a name on the map, a spot, where you're going */
interface Spot { x: number; z: number; name: string; ar?: string; what?: string; note?: string; /** its icon, for one that has a mark: its number among them, else its kind */ mark?: number; kind?: string }

/** the buttons on the picture and on the card (24 × 24, drawn in lines) */
const GLYPH = {
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  minus: '<path d="M5.5 12h13"/>',
  locate: '<circle cx="12" cy="12" r="6.3"/><circle cx="12" cy="12" r="1.9" fill="currentColor" stroke="none"/><path d="M12 2.6v3.1M12 18.3v3.1M2.6 12h3.1M18.3 12h3.1"/>',
  cross: '<path d="M7 7l10 10M17 7L7 17"/>',
};
/** a controller's buttons that are the map's (any of them pressed: the controller's in hand) */
const MAP_BUTTONS = ["A", "B", "X", "Y", "LB", "RB", "LS", "RS", "Up", "Down", "Left", "Right"] as const;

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
  /** the names and the icons drawn last, to click (an icon's: its mark's number) */
  private hits: { box: LabelBox; p: PlaceName; mark: number }[] = [];
  /** the marks whose icons were drawn last, and where on the map each stood: the ones the crosshair and a click can take */
  private icons: { m: number; x: number; z: number }[] = [];
  private nameIns: NameIn[] = [];
  /** the places marked with an icon: each with its name's lines and their size, its number in the list (−1: not of it), and what picking it offers */
  private readonly marks: (MarkIn & { lines: string[]; p: PlaceName; place: number; spot: Spot })[] = [];
  private readonly markByName = new Map<string, number>();
  /** the parks and the farms, as paths in world metres */
  private readonly green: { parks: Path2D; farms: Path2D } | null = null;
  /** the ground, the roads and the borders, kept as pictures */
  private readonly ground: MapGround;
  /** this draw is a frame of the view on the move: the ground needn't be sharp yet */
  private live = false;
  /** the list's filter: a group of places ("": all) */
  private group = "";
  private readonly chips = new Map<string, HTMLElement>();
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
  /** the size of the picture being drawn, when it's another canvas' (drawInto) */
  private size: [number, number] | null = null;
  private drag: { x: number; y: number; moved: boolean } | null = null;
  /** the place picked: its number in the list (`map.info.places`), −1 for none. Its card shows */
  picked = -1;
  /** where the crosshair points (with the mouse: the pointer; a finger: its last tap), world x and z */
  cursor = { x: 0, z: 0 };
  /** fly over the map instead (hover mode) */
  onHover?: () => void;
  /** where you are and which way you face, for the arrow */
  you = { x: 0, z: 0, heading: 0 };
  /** where you're going, if anywhere (marked on the map) */
  dest: { x: number; z: number; name: string } | null = null;
  /** a place or spot picked: where you're going now (null: nowhere) */
  onDestination?: (d: { x: number; z: number; name: string } | null) => void;
  /** the way to where you're going along the roads, from where you are (the mini map's own) */
  wayTo?: () => { pts: [number, number][]; length: number } | null;
  /** what a place of the list is, in a word or two ("Tower", "Park") */
  what?: (place: number) => string;
  private readonly pop: HTMLDivElement;
  private readonly hints = document.createElement("div");
  private readonly going = document.createElement("div");
  private readonly help: HTMLElement | null;
  private readonly rows: HTMLButtonElement[] = [];
  /** on a phone: the card docks in a corner, and there's no bar of hints */
  private readonly touchUi: boolean;
  /**
   * A spot's being picked for something other than going there (the HIMARS' target): `ok` says whether it'll do, `why` what's said if
   * it won't, `shade` what's drawn over the land that won't (its square in the world), `pick` has it, and the map shuts.
   */
  private spotFor: SpotFor | null = null;
  /** marks over the map that come and go (where rockets are going) */
  marksNow: (() => readonly { x: number; z: number; /** (it's in the air there now) */ flying?: boolean; /** another player: their name */ player?: string }[]) | null = null;
  /** something picked that isn't of the list */
  private spot: Spot | null = null;
  /** the crosshair's out (a controller or the keys move the view under it); else the mouse or a finger points */
  private cross = false;
  /** the middle of what the list leaves clear, from the canvas' own (screen pixels): where the crosshair is, and where a place comes to */
  private readonly mid = { x: 0, y: 0 };
  /** how much of the canvas is clear, across and down */
  private room: [number, number] = [0, 0];
  /** the landmarks standing a little aside of their places, and how far (px) */
  private aside = new Map<MapMark, [number, number]>();
  /** the game's input, while the map's open: what's held as it shuts isn't the game's */
  private from: MapInput | null = null;
  /** how far the crosshair leans off the middle, onto the mark it's on (screen pixels) */
  private readonly lean = { x: 0, y: 0 };
  /** how far the crosshair has opened round an icon it's on (0 … 1) */
  private grip = 0;
  /** what's asked of the view (mapPad's wish; how long ago, s) and how fast it's going: pixels and zooms a second */
  private readonly wish = { x: 0, y: 0, zoom: 0, age: 0 };
  private readonly vel = { x: 0, y: 0, zoom: 0 };
  /** what was already pushed or pulled when the map came up: the game's still, until it's let go */
  private readonly stale = { move: false, zoom: false };
  /** the view on its way to a place: from, to, how far through (0 … 1) and how long it takes, s */
  private glide: { x0: number; z0: number; x1: number; z1: number; t: number; T: number } | null = null;
  /** going there at once: what's holding (a controller's button, a key, the card's button), and for how long, s */
  private holder: "pad" | "key" | "card" | null = null;
  private held = 0;
  private filled = 0;
  /** the way to where you're going, as a path in world metres, and its length */
  private way: { path: Path2D; length: number } | null = null;
  /** what's in hand (the hints are its), and whose buttons a controller's are */
  private device: Device = "keyboard";
  private padKind: PadKind = "xbox";
  /** just opened: the device is whatever the game used last */
  private fresh = true;
  /** B or Escape was pressed: it shuts on the next frame */
  private shutting = false;
  private hintKey = "";
  private clearKey = "";
  private cardKey = "";
  private cardSize: [number, number] = [0, 0];
  /** when the last frame of movement was drawn, ms (0: nothing was moving) */
  private last = 0;
  /** the icons shown have changed: the crosshair looks again at what's under it */
  private look = false;
  /** something's changed that the next frame must draw */
  private dirty = false;

  constructor(stage: HTMLElement, private readonly map: KuwaitMap, private readonly go: (x: number, z: number, name: string) => void, city: KuwaitMap | null = null, private readonly opts: MapScreenOptions = {}) {
    this.el = document.createElement("div");
    this.el.className = "mapscreen";
    this.el.innerHTML = `<canvas></canvas><div class="mapside"><h2>Map</h2><div class="maplist"></div><button class="maphover"></button><p class="maphelp">Click a place or anywhere on land to set your destination or go there · drag to move · scroll to zoom · Tab to close</p></div><div class="mapnote"></div><div class="mappicking"></div>`;
    stage.appendChild(this.el);
    this.canvas = this.el.querySelector("canvas")!;
    this.list = this.el.querySelector(".maplist")!;
    this.note = this.el.querySelector(".mapnote")!;
    this.help = this.el.querySelector(".maphelp");
    this.side = this.el.querySelector(".mapside")!;
    this.pop = document.createElement("div");
    this.pop.className = "mappick";
    this.touchUi = document.body.classList.contains("touch-ui");
    this.chrome();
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
      this.nameIns = this.names.map(n => ({ x: n.p.x, z: n.p.z, tier: n.p.tier, w: n.w, h: n.h, dot: !!n.p.dot, big: n.p.tier === 2 && n.p.pop >= 150000 }));
    }
    this.mark(opts.marks ?? map.info.places.map(placeMark));
    // (a name an icon carries already isn't written twice)
    this.names.forEach(({ p }, k) => {
      const key = nameKey(p.en), twin = key && p.tier > 1 ? this.marks.findIndex(({ mark: m }) => (nameKey(m.label) === key || nameKey(m.name) === key) && Math.hypot(m.x - p.x, m.z - p.z) < 6000) : -1;
      if (twin >= 0) this.nameIns[k]!.twin = twin;
    });
    // (painted the first time the map's opened: nothing more to do while the game starts)
    this.detail = city ? { map: city, picture: null } : null;
    (this.el.querySelector(".maphover") as HTMLButtonElement).onclick = () => this.onHover?.();
    if (!opts.landAt) this.findAbroad();
    map.info.places.forEach((p, i) => {
      const b = document.createElement("button");
      b.textContent = p.name;
      if (p.note) b.title = p.note;
      b.onclick = () => this.pickPlace(i);
      this.rows.push(b);
      this.list.appendChild(b);
    });
    this.canvas.addEventListener("pointerdown", e => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      this.pointing(e.pointerType === "touch" ? "touch" : "keyboard");
      this.touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      this.canvas.setPointerCapture(e.pointerId);
      if (this.touches.size === 2) this.startPinch();
      else this.drag = { x: e.clientX, y: e.clientY, moved: false };
    });
    this.canvas.addEventListener("pointermove", e => {
      const t = this.touches.get(e.pointerId);
      if (!t) { if (e.pointerType === "mouse") this.hover(e.offsetX, e.offsetY); return; }
      t.x = e.offsetX; t.y = e.offsetY;
      if (this.pinch && this.touches.size >= 2) {
        // (two fingers: the map scales with their spread, the point between them stays under them)
        const [a, b] = [...this.touches.values()] as [{ x: number; y: number }, { x: number; y: number }];
        const d = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        this.aim = null;
        this.scale = this.clampScale(this.pinch.scale * this.pinch.d / d);
        const [wx, wz] = this.toWorld(mx, my);
        this.cx += this.pinch.wx - wx; this.cz += this.pinch.wz - wz;
        this.clampView();
        if (this.drag) this.drag.moved = true;
        this.redraw();
        return;
      }
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) this.drag.moved = true;
      if (!this.drag.moved) return;
      this.cx -= dx * this.scale; this.cz -= dy * this.scale;
      this.clampView();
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
      if (d && !d.moved && !cancel) this.click(e.offsetX, e.offsetY, e.pointerType === "touch");
    };
    this.canvas.addEventListener("pointerup", e => up(e, false));
    this.canvas.addEventListener("pointercancel", e => up(e, true));
    this.canvas.addEventListener("wheel", e => {
      e.preventDefault();
      // (eased: each notch sets where the zoom's going, about the pointer)
      this.pointing("keyboard");
      const from = this.aim?.scale ?? this.scale;
      this.aim = { scale: this.clampScale(from * Math.exp(e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0018))), sx: e.offsetX, sy: e.offsetY };
      this.redraw();
    }, { passive: false });
    window.addEventListener("resize", () => { if (this.open) this.draw(); });
    // (a button clicked doesn't keep the keys: Enter is the map's, not the button's again)
    this.el.addEventListener("mousedown", e => e.preventDefault());
    const { x0, z0 } = map.info, S = map.size, N = Math.min(1024, opts.resolution ?? 1024);
    this.ground = new MapGround((g, v) => this.paintGround(g, v), { cx: x0 + S / 2, cz: z0 + S / 2, scale: S / N, W: N, H: N, dpr: 1 }, rgb(MAP.seaDeep));
    this.dress();
  }

  /** The marks: each one's name as it's written on the map (a long one on two lines), measured once, and what a click on it offers (the list's place of that name, where it has one). */
  private mark(marks: readonly MapMark[]): void {
    const g = document.createElement("canvas").getContext("2d")!;
    g.font = `600 ${MARK_FONT}px ${NAME_FONT}`;
    const listed = new Map<string, number>();
    this.map.info.places.forEach((p, i) => { if (!listed.has(p.name)) listed.set(p.name, i); });
    for (const mark of marks) {
      let lines = [mark.label];
      if (mark.label.length > 17 && mark.label.includes(" ")) {
        // (broken at the space nearest its middle)
        const mid = mark.label.length / 2;
        let cut = -1;
        for (let k = 0; k < mark.label.length; k++) if (mark.label[k] === " " && (cut < 0 || Math.abs(k - mid) < Math.abs(cut - mid))) cut = k;
        lines = [mark.label.slice(0, cut), mark.label.slice(cut + 1)];
      }
      const place = listed.get(mark.name) ?? -1, { x, z } = this.map.info.places[place] ?? mark, n = this.marks.length;
      this.marks.push({
        mark, lines, place, w: Math.max(...lines.map(l => g.measureText(l).width)) + 4, h: lines.length * MARK_LINE + 2,
        p: { en: mark.name, ar: "", x, z, tier: 5, kind: "landmark", pop: 0 }, spot: { x, z, name: mark.name, what: KIND_WORDS[mark.kind] ?? "", mark: n },
      });
      if (!this.markByName.has(mark.name)) this.markByName.set(mark.name, n);
    }
  }

  /** the mark of a place of the list (one of its own if the map marks it, else by what it's called) */
  private markOf(p: Place): MapMark { return this.marks[this.markByName.get(p.name) ?? -1]?.mark ?? placeMark(p); }

  /**
   * The panels over the map: the side list gets its filter (a chip for each group of places it
   * has), a button that folds it away and an icon on every line; the legend sits folded in the
   * corner. Their little pictures are drawn the first time the map's opened.
   */
  private dress(): void {
    this.el.classList.add("mapglass");
    const places = this.map.info.places;
    const chips = document.createElement("div");
    chips.className = "mapchips";
    const has = new Set(places.map(p => { const m = this.markOf(p); return groupOf(m.id, m.kind); }));
    const chip = (id: string, label: string) => {
      const b = document.createElement("button");
      b.className = id === this.group ? "mapchip on" : "mapchip";
      b.textContent = label;
      b.onclick = () => this.filter(id);
      this.chips.set(id, b);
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
    for (const b of this.rows) { const c = document.createElement("canvas"); c.className = "mapicon"; b.prepend(c); }
    this.legend = document.createElement("div");
    this.legend.className = "maplegend";
    const head = document.createElement("button");
    head.className = "maplegend-head";
    head.textContent = "Legend";
    head.onclick = () => this.toggleLegend();
    const body = document.createElement("div");
    body.className = "maplegend-body";
    this.legend.append(head, body);
    // (the panels lie over the picture, in its box: the bar of hints is clear of them)
    this.canvas.parentElement!.append(this.side, this.legend, this.pop, this.note);
  }

  /** the list, and the icons on the map, of one group of places only ("": all) */
  private filter(id: string): void {
    this.group = id;
    for (const [k, c] of this.chips) c.classList.toggle("on", k === id);
    this.chips.get(id)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    this.rows.forEach((l, k) => { const m = this.markOf(this.map.info.places[k]!); l.hidden = !!id && groupOf(m.id, m.kind) !== id; });
    if (this.open) this.redraw();
  }

  /** the next group of the list (+1) or the one before (−1) */
  private nextGroup(dir: number): void {
    const ids = [...this.chips.keys()];
    this.filter(ids[(ids.indexOf(this.group) + dir + ids.length) % ids.length]!);
  }

  /** the legend, unfolded or folded away (its pictures drawn the first time it's unfolded) */
  toggleLegend(): void {
    const body = this.legend.querySelector(".maplegend-body") as HTMLElement;
    if (!body.childElementCount) {
      // the kinds of place this map marks, then its lines
      const kinds = new Set(this.marks.map(m => m.mark.kind)), drawn = new Set(this.marks.map(m => artFor(m.mark.id, m.mark.kind)));
      for (const k of iconKinds()) {
        // (by the drawing too: a mall or a mosque is only a "landmark" by its kind)
        if (!kinds.has(k.kind) && !drawn.has(artFor("", k.kind))) continue;
        const item = document.createElement("span"), c = document.createElement("canvas");
        c.className = "mapicon";
        item.append(c, k.label);
        body.appendChild(item);
        this.iconInto(c, k.like ?? "", k.kind);
      }
      for (const [cls, label] of [["motorway", "Motorway"], ["main", "Main road"], ["street", "Street"], ["border", "Border"]] as const) {
        if (cls !== "border" && !this.opts.overlay) continue;
        const item = document.createElement("span"), key = document.createElement("i");
        key.className = `mapkey mapkey-${cls}`;
        item.append(key, label);
        body.appendChild(item);
      }
    }
    // (on a phone it and the card want the same corner: the one last asked for has it)
    if (this.legend.classList.toggle("open") && this.touchUi) this.select(-1, null);
  }

  /** a small icon drawn into a canvas of a panel, `S` pixels across, at the screen's pixel density; false if there's no drawing for it */
  private iconInto(c: HTMLCanvasElement, id: string, kind: string, S = 24): boolean {
    const dpr = devicePixelRatio;
    c.width = c.height = Math.round(S * dpr);
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return drawPlaceIcon(g, id, kind, S / 2, S / 2, S * 0.84, { picked: false, dest: false });
  }

  private clampScale(s: number): number { return Math.min(this.furthest(), Math.max(0.6, s)); }

  /** the furthest out it goes on this screen: all of the country in what's clear */
  private furthest(): number {
    const most = this.opts.maxScale ?? MAX_SCALE, c = this.opts.whole, [w, h] = this.room;
    return c && w > 0 && h > 0 ? Math.max(most, 1.04 * Math.max((c.x1 - c.x0) / w, (c.z1 - c.z0) / h)) : most;
  }

  /** the view's middle kept on the map: it never runs off an edge */
  private clampView(): void {
    const { x0, z0 } = this.map.info, s = this.map.size;
    this.cx = Math.min(x0 + s, Math.max(x0, this.cx));
    this.cz = Math.min(z0 + s, Math.max(z0, this.cz));
  }

  /** the view now: its middle (world x, z) and metres a pixel */
  get view(): { cx: number; cz: number; scale: number } { return { cx: this.cx, cz: this.cz, scale: this.scale }; }

  /** The parts round the picture: the canvas in its own box over the bar of hints, the zoom and "where am I" buttons on it. */
  private chrome(): void {
    const main = document.createElement("div"), view = document.createElement("div"), tools = document.createElement("div");
    main.className = "mapmain"; view.className = "mapview"; tools.className = "maptools";
    this.hints.className = "maphints";
    this.el.insertBefore(main, this.canvas);
    view.append(this.canvas, tools);
    main.append(view, this.hints);
    const tool = (title: string, glyph: string, act: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.title = title;
      b.setAttribute("aria-label", title);
      b.innerHTML = `<svg viewBox="0 0 24 24">${glyph}</svg>`;
      b.onclick = () => { this.pointing(this.touchUi ? "touch" : "keyboard"); act(); };
      tools.appendChild(b);
    };
    tool("Zoom in", GLYPH.plus, () => this.zoomBy(0.5));
    tool("Zoom out", GLYPH.minus, () => this.zoomBy(2));
    tool("Where am I", GLYPH.locate, () => this.locate());
    // where you're going, over the list: the view goes to it at a click, and it's cleared from here too
    this.going.className = "mapgoing";
    this.going.hidden = true;
    const to = document.createElement("button"), clear = document.createElement("button");
    to.type = clear.type = "button";
    to.className = "mapgoing-to";
    to.onclick = () => { if (!this.dest) return; this.pickDest(); const s = this.subject()!, at = this.at(s); this.glideTo(at.x, at.z); };
    clear.className = "mapgoing-clear";
    clear.title = "Clear destination";
    clear.setAttribute("aria-label", clear.title);
    clear.innerHTML = `<svg viewBox="0 0 24 24">${GLYPH.cross}</svg>`;
    clear.onclick = () => { if (this.spot && this.isDest(this.spot)) this.spot = null; this.setDest(null); };
    this.going.append(to, clear);
    this.list.parentElement?.insertBefore(this.going, this.list);
  }

  /** where you're going and how far by road (or as the crow flies), over the list */
  private showGoing(): void {
    const d = this.dest, to = this.going.firstElementChild;
    this.going.hidden = !d;
    if (!d || !to) return;
    to.textContent = "";
    for (const [tag, text] of [["small", "Going to"], ["b", d.name], ["span", this.way ? `${farText(this.way.length)} by road` : `${farText(Math.hypot(d.x - this.you.x, d.z - this.you.z))} away`]] as const) to.appendChild(document.createElement(tag)).textContent = text;
  }

  private startPinch(): void {
    const [a, b] = [...this.touches.values()] as [{ x: number; y: number }, { x: number; y: number }];
    const [wx, wz] = this.toWorld((a.x + b.x) / 2, (a.y + b.y) / 2);
    this.pinch = { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), scale: this.scale, wx, wz };
    if (this.drag) this.drag.moved = true;
  }

  /** draw on the next frame (once, however many moves come before it) */
  private redraw(): void {
    this.dirty = true;
    this.wake();
  }

  /** The next frame carries the view's movement on, and draws if anything moved or changed; so does each one after while anything's still moving. */
  private wake(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(now => {
      this.frame = 0;
      if (!this.open) return;
      // (the first frame of a movement: taken as a sixtieth; a long gap between frames: as a twentieth)
      const moving = this.advance(this.last ? Math.min(0.05, Math.max(0.001, (now - this.last) / 1000)) : 1 / 60);
      if (!this.open) return;
      this.last = moving ? now : 0;
      // (the next picture of the ground is painted between the frames of the move)
      const ready = this.ground.work(moving ? 4 : 10);
      if (moving || (ready && this.ground.loose) || this.dirty) { this.dirty = false; this.live = true; this.draw(); this.live = false; }
      if (moving || this.ground.busy) this.wake();
    });
  }

  /** the scale changed to `to`, the point of the screen at (sx, sy) staying where it is */
  private zoomAbout(to: number, sx: number, sy: number): void {
    const [wx, wz] = this.toWorld(sx, sy), from = this.scale;
    this.scale = to;
    const [nx, nz] = this.toWorld(sx, sy);
    this.cx += wx - nx; this.cz += wz - nz;
    // (on the way out to the whole country the view comes round to its middle)
    const c = this.opts.whole, most = this.furthest(), near = Math.max(from, most / 2);
    if (c && to > near && !(this.cross && this.subject())) {
      const k = near >= most ? 1 : Math.log(to / near) / Math.log(most / near);
      this.cx += ((c.x0 + c.x1) / 2 - this.mid.x * to - this.cx) * k; this.cz += ((c.z0 + c.z1) / 2 - this.mid.y * to - this.cz) * k;
    }
    this.clampView();
  }

  /**
   * One frame of the view's movement, `dt` s: the zoom and the stick's push eased up to speed and
   * back down, a glide carried on, the crosshair drawn to the mark it's near, a held button counted.
   * True while anything's still moving.
   */
  private advance(dt: number): boolean {
    const w = this.wish, v = this.vel;
    const hw = this.canvas.width / 2 / devicePixelRatio, hh = this.canvas.height / 2 / devicePixelRatio, mx = hw + this.mid.x, my = hh + this.mid.y;
    // (the game stopped asking: nothing's held any more)
    if ((w.age += dt) > 0.3) w.x = w.y = w.zoom = 0;
    let moved = false;
    // the triggers' zoom, about the crosshair: what it's on stays under it
    v.zoom = ease(v.zoom, w.zoom * ZOOM_RATE, dt);
    if (!w.zoom && Math.abs(v.zoom) < 0.02) v.zoom = 0;
    if (v.zoom) {
      this.aim = null;
      const to = this.clampScale(this.scale * Math.exp(-v.zoom * dt));
      // (at either end it stops)
      if (to === this.scale) v.zoom = 0;
      else {
        const s = this.cross ? this.subject() : null, p = s && this.at(s), [sx, sy] = p ? this.toScreen(p.x, p.z) : [mx, my];
        // (a place left off the screen isn't what it's on)
        if (Math.hypot(sx - mx, sy - my) < REACH * 2) this.zoomAbout(to, sx, sy); else this.zoomAbout(to, mx, my);
        moved = true;
      }
    }
    // the wheel's, the pinch's and the buttons' zoom: eased to where they put it, about where they are
    const a = this.aim;
    if (a) {
      const k = Math.log(a.scale / this.scale);
      const to = Math.abs(k) < 0.004 ? a.scale : this.scale * Math.exp(k * (1 - Math.exp(-dt * 20)));
      this.zoomAbout(to, a.sx, a.sy);
      if (to === a.scale) this.aim = null;
      moved = true;
    }
    // the stick's and the keys' push, in screen pixels a second: the same to the eye at any zoom
    const top = PAN_SPEED * 2 * Math.min(hw, hh);
    v.x = ease(v.x, w.x * top, dt); v.y = ease(v.y, w.y * top, dt);
    if (!w.x && !w.y && Math.hypot(v.x, v.y) < 3) v.x = v.y = 0;
    if (v.x || v.y) {
      this.glide = null;
      const ox = this.cx, oz = this.cz, x = ox + v.x * this.scale * dt, z = oz + v.y * this.scale * dt;
      this.cx = x; this.cz = z;
      this.clampView();
      // (at the map's edge it stops dead: no speed kept to carry on with)
      if (this.cx !== x) v.x = 0;
      if (this.cz !== z) v.y = 0;
      if (this.cx !== ox || this.cz !== oz) moved = true;
    }
    // on its way to a place: eased out of where it was and into where it's going
    const gl = this.glide;
    if (gl) {
      gl.t = Math.min(1, gl.t + dt / gl.T);
      const k = gl.t * gl.t * (3 - 2 * gl.t);
      const [x1, z1] = this.centred(gl.x1, gl.z1);
      this.cx = gl.x0 + (x1 - gl.x0) * k; this.cz = gl.z0 + (z1 - gl.z0) * k;
      if (gl.t >= 1) this.glide = null;
      moved = true;
    }
    // what the crosshair's on now (not while a place just picked is still on its way to it)
    if (this.cross && (moved || this.look) && !this.glide) { this.look = false; this.aimAt(); }
    // the crosshair leans onto it
    const s = this.cross ? this.subject() : null;
    let lx = 0, ly = 0;
    if (s) { const [sx, sy] = this.onScreen(s); lx = sx - mx; ly = sy - my; }
    // (far off, the view not there yet: it waits in the middle)
    if (Math.hypot(lx, ly) > REACH * 2) lx = ly = 0;
    const k = 1 - Math.exp(-dt * 18);
    this.lean.x += (lx - this.lean.x) * k; this.lean.y += (ly - this.lean.y) * k;
    // (and opens round it: the icon stays in sight)
    const open = s && this.hasIcon(s) ? 1 : 0;
    this.grip += (open - this.grip) * k;
    const leaning = Math.hypot(lx - this.lean.x, ly - this.lean.y) > 0.4 || (this.cross && Math.abs(open - this.grip) > 0.02);
    if (!leaning) { this.lean.x = lx; this.lean.y = ly; this.grip = open; }
    if (this.cross) { if (s) { const at = this.at(s); this.cursor.x = at.x; this.cursor.z = at.z; } else [this.cursor.x, this.cursor.z] = this.toWorld(mx, my); }
    // going there at once, once it's been held long enough
    if (this.holder) {
      this.held += dt;
      if (this.held >= HOLD) {
        this.goNow();
        if (!this.open) return false;
        // (there's no going there: the ring round the crosshair goes)
        this.dirty = true;
      }
    } else if (this.held) { this.held = 0; this.dirty = true; }
    // (the card's own button fills as the ring does)
    const filled = Math.round(100 * Math.min(1, this.held / HOLD));
    if (filled !== this.filled) this.pop.style.setProperty("--held", `${this.filled = filled}%`);
    return moved || leaning || !!this.holder || !!this.aim || !!this.glide || v.x !== 0 || v.y !== 0 || v.zoom !== 0;
  }

  toggle(): void {
    const open = !this.open;
    if (!open) { this.spotFor = null; this.el.classList.remove("picking"); }
    // (shut while it's put straight: nothing's moving, held or picked, either way)
    this.open = false;
    this.aim = this.glide = this.holder = null;
    this.held = this.last = 0;
    this.shutting = false;
    this.vel.x = this.vel.y = this.vel.zoom = this.wish.x = this.wish.y = this.wish.zoom = this.lean.x = this.lean.y = this.grip = 0;
    this.touches.clear();
    this.pinch = this.drag = null;
    this.cross = false;
    this.select(-1, null);
    this.el.classList.toggle("show", open);
    document.body.classList.toggle("map-open", open);
    this.aside.clear();
    // (shut: nothing kept, nothing waiting; what's still pushed or pulled was the map's, not the game's, unless it was the game's before)
    if (!open) {
      this.from?.spend(this.stale.move ? [] : ["LS", "RS"], this.stale.zoom ? [] : ["LT", "RT"]);
      this.from = null;
      this.canvas.width = this.canvas.height = 0;
      return this.ground.drop();
    }
    // (the mouse back, if the game had it: the map is clicked)
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.fresh = true;
    // where you are, and some 14 km round you (scroll out for the whole country)
    this.measure();
    const w = Math.max(300, this.room[0]), h = Math.max(300, this.room[1]);
    this.scale = Math.max(14000 / w, 9000 / h);
    this.cursor.x = this.you.x; this.cursor.z = this.you.z;
    [this.cx, this.cz] = this.centred(this.you.x, this.you.z);
    this.findWay();
    this.showGoing();
    this.open = true;
    this.draw();
  }

  /**
   * Each frame the map's open, from the game's input (after its `poll`). The left stick, WASD or
   * the arrows move the view; the triggers, the right stick up and down, + and − zoom it. A or
   * Enter makes what the crosshair's on where you're going (there already: clears it); X or G held
   * goes there at once; the D-pad steps through the list, LB and RB or Q and E through its groups;
   * the left stick pressed or L unfolds the legend; the right stick pressed, C or Home comes back
   * to where you are; B or Escape closes. (Y, View and Tab are the game's: hover mode, and the
   * map's own button.)
   */
  control(input: MapInput): void {
    if (!this.open) return;
    this.from = input;
    // (shut on the frame after the press: the game behind never sees the button that shut it)
    if (this.shutting) return this.toggle();
    const w = mapWish(input);
    const pad = w.pad || MAP_BUTTONS.some(b => input.padTapped(b)), keys = w.keys;
    if (this.fresh) {
      this.fresh = false;
      this.inHand(input.lastDevice, input.padId);
      this.stale.move = !!(w.x || w.y); this.stale.zoom = !!w.zoom;
    }
    // (a stick pushed or a trigger pulled as the map came up, driving or walking, isn't the map's until it's let go)
    if (this.stale.move) { if (w.x || w.y) w.x = w.y = 0; else this.stale.move = false; }
    if (this.stale.zoom) { if (w.zoom) w.zoom = 0; else this.stale.zoom = false; }
    if (pad) this.inHand("controller", input.padId);
    else if (keys) this.inHand("keyboard", null);
    // (the controller switched off or pulled out: back to what's there)
    else if (this.device === "controller" && !input.padId && input.lastDevice !== "controller") this.pointing(this.touchUi ? "touch" : input.lastDevice);
    // (a controller in hand, or the keys moving the view: the crosshair's out, and on whatever's under it once it's moved)
    if ((pad || keys || this.device === "controller") && !this.cross) {
      this.cross = true;
      // (it's in the middle from this frame on: A in the same one means there, not where the mouse was)
      [this.cursor.x, this.cursor.z] = this.middle();
      if (pad || keys) this.aimAt();
      this.redraw();
    }
    this.wish.x = w.x; this.wish.y = w.y; this.wish.zoom = w.zoom; this.wish.age = 0;
    if (input.padTapped("Right") || input.padTapped("Down")) this.step(1);
    if (input.padTapped("Left") || input.padTapped("Up")) this.step(-1);
    if (input.padTapped("A") || input.tapped("Enter") || input.tapped("NumpadEnter")) this.confirm();
    if (input.padTapped("RS") || input.tapped("KeyC") || input.tapped("Home")) this.locate();
    if (input.padTapped("RB") || input.tapped("KeyE")) this.nextGroup(1);
    if (input.padTapped("LB") || input.tapped("KeyQ")) this.nextGroup(-1);
    if (input.padTapped("LS") || input.tapped("KeyL")) this.toggleLegend();
    // going there at once: held from a press made here (not one still down from before the map came up)
    if (input.padTapped("X")) this.holder = "pad";
    else if (input.tapped("KeyG")) this.holder = "key";
    if ((this.holder === "pad" && !input.padHeld("X")) || (this.holder === "key" && !input.keyHeld("KeyG"))) this.holder = null;
    if (input.tapped("Escape") || input.padTapped("B")) { this.shutting = true; return; }
    if (w.x || w.y || w.zoom || this.holder) this.wake();
  }

  /** what's in hand now: the hints and the card's buttons are its (`id`: a controller's, to tell whose buttons) */
  private inHand(device: Device, id: string | null): void {
    const kind = id === null ? this.padKind : padKind(id);
    if (device === this.device && kind === this.padKind) return;
    this.device = device; this.padKind = kind;
    this.showHints();
    this.showCard();
    if (this.open) this.redraw();
  }

  /** the mouse or a finger on the map: it points now, not the crosshair */
  private pointing(device: Device): void {
    this.glide = null;
    this.inHand(device, null);
    if (!this.cross) return;
    this.cross = false;
    this.redraw();
  }

  /** the mouse over the map: where it points, and a hand over anything it could pick */
  private hover(sx: number, sy: number): void {
    // (while the crosshair's up the place it's on stays the crosshair's)
    if (!this.cross) [this.cursor.x, this.cursor.z] = this.toWorld(sx, sy);
    const m = this.iconAt(sx, sy, 17), hit = m >= 0 ? this.marks[m]!.p : this.hitAt(sx, sy)?.p;
    this.canvas.style.cursor = hit ? "pointer" : "";
    // (its name, for an icon with no room for one beside it)
    const title = hit && hit.tier === 5 ? hit.en : "";
    if (this.canvas.title !== title) this.canvas.title = title;
  }

  /** the bar of hints along the bottom, for what's in hand (and the list's own line of help, on a touch screen) */
  private showHints(): void {
    const s = this.subject(), clear = !!s && this.isDest(s);
    const device = this.touchUi && this.device !== "controller" ? "touch" : this.device;
    const key = `${device}|${this.padKind}|${clear}|${!!this.spotFor}`;
    if (key === this.hintKey) return;
    this.hintKey = key;
    const icon = (b: string) => (device === "controller" ? padIconFor(b, this.padKind) : `<kbd>${b}</kbd>`);
    // (the list's button is the same thing as the bar's: the same words and the same key)
    this.el.querySelector(".maphover")!.innerHTML = `<span>Fly over the map</span>${device === "touch" ? "" : icon(device === "controller" ? "Y" : "O")}`;
    this.hints.innerHTML = mapHints(device, clear, !!this.spotFor).map(([buttons, does]) => `<span class="maphint">${buttons.map(icon).join("")}<span>${does}</span></span>`).join("");
    this.hints.hidden = device === "touch";
    if (this.help) {
      this.help.hidden = device !== "touch";
      this.help.textContent = "Tap a place, or anywhere on land, then Set as destination · drag to move · pinch to zoom";
    }
    // (if the bar's another height so is the picture: drawn to its new size at once)
    if (!this.open) return;
    if (Math.round(this.canvas.clientHeight * devicePixelRatio) !== this.canvas.height) this.draw(); else this.redraw();
  }

  /** controller: the D-pad picks the next place of the list (+1) or the one before (−1), the view gliding to it */
  step(dir: number): void {
    const n = this.map.info.places.length;
    let i = this.picked < 0 && dir < 0 ? n : this.picked;
    // (past the ones the list's filter leaves out)
    for (let k = 0; k < n; k++) if (!this.rows[i = (i + dir + n) % n]!.hidden) return this.pickPlace(i);
  }

  /** what's picked: a place of the list, else a name, a spot or where you're going */
  private subject(): Spot | null { return this.map.info.places[this.picked] ?? this.spot; }

  /** the mark of what's picked: its icon on the map (none: a bare spot, a name, a place with no icon of its own) */
  private iconOf(s: Spot): (typeof this.marks)[number] | undefined { return this.marks[(s === this.spot ? s.mark : this.markByName.get(s.name)) ?? -1]; }

  /** is it shown by an icon? (a place of the list always is, while it's picked) */
  private hasIcon(s: Spot): boolean { return this.picked >= 0 || !!this.iconOf(s); }

  /** where on the map it's shown: its icon, if it has one (you arrive at its door, which may be a way off) */
  private at(s: Spot): { x: number; z: number } { return this.iconOf(s)?.mark ?? s; }

  /** where its icon (or the spot) is on the screen: beside your arrow, not under it */
  private onScreen(s: Spot): [number, number] {
    const m = this.iconOf(s)?.mark, [ax, ay] = (m && this.aside.get(m)) ?? [0, 0], at = m ?? s, [tx, ty] = this.toScreen(at.x, at.z), x = tx + ax, y = ty + ay;
    return this.hasIcon(s) ? besideYou(x, y, iconReach(ICON, true), this.toScreen(this.you.x, this.you.z)) : [x, y];
  }

  /** where you're going, picked: its place of the list, its mark, or the bare spot */
  private pickDest(): void {
    const d = this.dest;
    if (!d) return;
    const i = this.map.info.places.findIndex(p => this.isDest(p));
    if (i >= 0) return this.select(i, null);
    const m = this.marks.find(m => this.isDest(m.p));
    this.select(-1, m?.spot ?? (this.spot && this.isDest(this.spot) ? this.spot : { ...d }));
  }

  private isDest(s: { x: number; z: number }): boolean {
    return !!this.dest && Math.abs(this.dest.x - s.x) < 0.5 && Math.abs(this.dest.z - s.z) < 0.5;
  }

  /** a place of the list (−1: none) or something else picked: the list shows it, its card comes up */
  private select(place: number, spot: Spot | null): void {
    if ((place >= 0 || spot) && this.touchUi) this.legend.classList.remove("open");
    if (place !== this.picked) {
      this.picked = place;
      this.rows.forEach((b, k) => b.classList.toggle("on", k === place));
      this.rows[place]?.scrollIntoView?.({ block: "nearest" });
    }
    this.spot = place >= 0 ? null : spot;
    this.showCard();
    this.showHints();
    if (this.open) this.redraw();
  }

  /** a place of the list picked; the view glides to it */
  private pickPlace(i: number, glide = true): void {
    const p = this.map.info.places[i];
    if (!p) return;
    this.select(i, null);
    const at = this.at(p);
    // (an upright phone's card takes the top of the picture: the place comes to rest under it)
    if (glide) this.glideTo(at.x, at.z - (this.touchUi && this.canvas.clientWidth < 640 ? 44 * this.scale : 0));
  }

  /** a mark picked by its icon: its place of the list, or itself */
  private pickMark(m: number): void {
    const { place, spot } = this.marks[m]!;
    if (place >= 0) this.select(place, null); else this.select(-1, spot);
  }

  private glideTo(x: number, z: number): void {
    const [cx, cz] = this.centred(x, z), px = Math.hypot(cx - this.cx, cz - this.cz) / this.scale;
    if (px < 1) return;
    this.vel.x = this.vel.y = 0;
    // (longer the further it is, but never long)
    this.glide = { x0: this.cx, z0: this.cz, x1: x, z1: z, t: 0, T: 0.28 + Math.min(0.42, px / 3000) };
    this.redraw();
  }

  /** back to where you are */
  private locate(): void { this.glideTo(this.you.x, this.you.z); }

  /** the buttons' zoom: in (a half) or out (double), eased, about the middle */
  private zoomBy(k: number): void {
    this.aim = { scale: this.clampScale((this.aim?.scale ?? this.scale) * k), sx: this.canvas.clientWidth / 2 + this.mid.x, sy: this.canvas.clientHeight / 2 + this.mid.y };
    this.redraw();
  }

  /** What the crosshair's on: the nearest icon within reach of the middle, or where you're going if that's nearer. */
  private aimAt(): void {
    const s = this.subject(), held = s ? this.iconOf(s) : undefined, d = this.dest, [mx, mz] = this.middle();
    // (what's picked is shown even with no icon of its own: it's held on to like the rest)
    const own = s && !held && this.picked >= 0 ? [s] : [], n = this.icons.length;
    // (each where it's drawn, and where it is: beside your arrow the two are a little apart)
    // (one that's moved aside for its neighbours is where it's drawn: another may be on its spot)
    const shown = [...this.icons, ...this.icons.map(c => { const m = this.marks[c.m]!; return m !== held && this.aside.has(m.mark) ? c : m.mark; }), ...own], heldAt = held ? this.icons.findIndex(c => this.marks[c.m] === held) : -1;
    const i = magnet(shown, mx, mz, this.scale, REACH, own.length ? shown.length - 1 : heldAt < 0 ? -1 : n + heldAt), near = shown[i];
    if (d) {
      const far = Math.hypot(d.x - mx, d.z - mz);
      if (far <= REACH * this.scale && (!near || far < Math.hypot(near.x - mx, near.z - mz))) { if (!s || !this.isDest(s)) this.pickDest(); return; }
    }
    if (!near) { if (s) this.select(-1, null); return; }
    if (near !== s && i % n !== heldAt) this.pickMark(this.icons[i % n]!.m);
  }

  private setDest(d: { x: number; z: number; name: string } | null): void {
    this.dest = d;
    this.onDestination?.(d);
    this.findWay();
    this.showGoing();
    this.showCard();
    this.showHints();
    this.redraw();
  }

  /** the way to where you're going, asked for once (when it's set, and when the map comes up) */
  private findWay(): void {
    const w = this.dest ? this.wayTo?.() ?? null : null;
    this.way = null;
    if (!w || w.pts.length < 2) return;
    const path = new Path2D();
    w.pts.forEach(([x, z], k) => (k ? path.lineTo(x, z) : path.moveTo(x, z)));
    this.way = { path, length: w.length };
  }

  /** a spot on the map as somewhere to go (null: sea, or over the border), named for the nearest place if one's near */
  private spotAt(x: number, z: number): Spot | null {
    if (!this.landAt(x, z)) return null;
    let near: PlaceName | null = null, nd = 3000;
    for (const { p } of this.names) {
      if (p.tier < 1 || p.tier > 4) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < nd) { nd = d; near = p; }
    }
    return { x, z, name: near ? `Near ${near.en || near.ar}` : "The spot you picked", what: "A spot on the map" };
  }

  /**
   * A, Enter or the card's button: what's picked (or, with nothing picked, the spot the crosshair
   * or the mouse is on) is where you're going; if it already is, it's cleared.
   */
  private confirm(): void {
    if (this.spotFor) return this.take(this.cursor.x, this.cursor.z);
    const s = this.subject();
    if (s) {
      if (!this.isDest(s)) return this.setDest({ x: s.x, z: s.z, name: s.name });
      // (the pin itself was what's picked: with it gone there's nothing to show)
      if (this.picked < 0) this.spot = null;
      return this.setDest(null);
    }
    const at = this.spotAt(this.cursor.x, this.cursor.z);
    if (!at) return this.say("You can't go there (sea, or over the border)");
    // (under the crosshair it stays picked: A again clears it; the mouse has moved on)
    if (this.cross) this.spot = at;
    this.setDest({ x: at.x, z: at.z, name: at.name });
    if (!this.cross) this.say(`Destination: ${at.name}`);
  }

  /** held long enough: there at once (a tester's way round the country) */
  private goNow(): void {
    if (this.spotFor) { this.holder = null; this.held = 0; return; }
    const s = this.subject() ?? this.spotAt(this.cursor.x, this.cursor.z);
    this.holder = null;
    this.held = 0;
    if (!s) return this.say("You can't go there (sea, or over the border)");
    this.go(s.x, s.z, s.name);
    this.toggle();
  }

  /** a place of the list's Arabic name and what it is, where the map's names know (the same name, close by) */
  private known(place: number): { ar: string; what: string } {
    const p: Place = this.map.info.places[place]!, key = nameKey(p.name);
    const n = this.names.find(n => nameKey(n.p.en) === key && Math.hypot(n.p.x - p.x, n.p.z - p.z) < 4000)?.p;
    return { ar: n?.en ? n.ar : "", what: this.what?.(place) || (n && KIND_WORDS[n.kind]) || (KIND_WORDS[this.markOf(p).kind] ?? "") };
  }

  /**
   * The picked place's card: its icon, its name (and its Arabic one), what it is and how far off, the button
   * that makes it where you're going (or clears it) and the one to hold to go there at once.
   */
  private showCard(): void {
    const s = this.subject(), pop = this.pop;
    if (!s) { this.cardKey = ""; pop.classList.remove("show"); return; }
    const going = this.isDest(s), far = going && this.way ? `${farText(this.way.length)} by road` : `${farText(Math.hypot(s.x - this.you.x, s.z - this.you.z))} away`;
    const device = this.touchUi && this.device !== "controller" ? "touch" : this.device;
    const key = [this.picked, s.x, s.z, s.name, going, far, device, this.padKind].join("|");
    pop.classList.add("show");
    if (key === this.cardKey) return;
    this.cardKey = key;
    const { ar, what } = this.picked >= 0 ? this.known(this.picked) : { ar: s.ar ?? "", what: s.what ?? "" };
    pop.textContent = "";
    pop.classList.toggle("dock", this.touchUi);
    // (its icon, or the pin for a bare spot, beside its names)
    const head = document.createElement("div"), names = document.createElement("div"), pic = document.createElement("canvas");
    head.className = "mappick-head";
    pic.className = "mapicon";
    const m = this.picked >= 0 ? this.markOf(this.map.info.places[this.picked]!) : this.iconOf(s)?.mark;
    if (!this.iconInto(pic, m?.id ?? "", m?.kind ?? s.kind ?? "", 44)) destPin(pic.getContext("2d")!, 22, 37);
    head.append(pic, names);
    pop.appendChild(head);
    const line = (cls: string, text: string, to: HTMLElement = names) => {
      const e = document.createElement("div");
      e.className = cls;
      e.textContent = text;
      to.appendChild(e);
      return e;
    };
    line("mappick-name", s.name);
    if (ar) line("mappick-ar", ar).setAttribute("lang", "ar");
    line("mappick-what", [going ? "Your destination" : what, far].filter(Boolean).join(" · "));
    if (s.note) line("mappick-note", s.note, pop);
    const icon = (b: string, k: string) => (device === "controller" ? padIconFor(b, this.padKind) : device === "keyboard" ? `<kbd>${k}</kbd>` : "");
    const button = (cls: string, html: string, label: string) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = cls;
      b.innerHTML = html;
      b.appendChild(document.createElement("span")).textContent = label;
      pop.appendChild(b);
      return b;
    };
    button(going ? "mappick-clear" : "mappick-go", icon("A", "Enter"), going ? "Clear destination" : "Set as destination").onclick = () => this.confirm();
    // (held, so it can't happen by a slip: the same count as the controller's button)
    const now = button("mappick-now", icon("X", "G"), "Hold to go there now");
    now.addEventListener("pointerdown", e => { if (e.pointerType !== "mouse" || e.button === 0) { this.holder = "card"; this.wake(); } });
    for (const t of ["pointerup", "pointercancel", "pointerleave"]) now.addEventListener(t, () => { if (this.holder === "card") this.holder = null; });
    this.cardSize = [pop.offsetWidth || 220, pop.offsetHeight || 140];
  }

  /** which side of what's picked its card goes: the right unless there's no room (`W`: as far as the list), and how far off (clear of an icon's ring) */
  private cardSide(s: Spot, W: number): { side: 1 | -1; gap: number } {
    const gap = this.hasIcon(s) ? 40 : 24;
    return { side: this.onScreen(s)[0] + gap + this.cardSize[0] <= W - 8 ? 1 : -1, gap };
  }

  /** the card beside what it's about (on a phone it's docked in its corner by the styles) */
  private placeCard(W: number, H: number): void {
    const s = this.subject(), pop = this.pop;
    if (!s || this.touchUi) return;
    const [sx, sy] = this.onScreen(s), [w, h] = this.cardSize, { side, gap } = this.cardSide(s, W);
    // (gone while what it's about is out of view)
    const x = side > 0 ? sx + gap : sx - gap - w, y = Math.min(Math.max(8, sy - 30), Math.max(8, H - h - 8));
    pop.style.visibility = sx < -20 || sy < -20 || sx > W + 20 || sy > H + 20 ? "hidden" : "";
    pop.style.transform = `translate(${Math.round(Math.max(8, x))}px, ${Math.round(y)}px)`;
  }

  /** the mark whose icon is within `r` pixels of a point of the screen: the nearest (−1: none) */
  private iconAt(sx: number, sy: number, r: number): number {
    const [x, z] = this.toWorld(sx, sy);
    return this.icons[magnet(this.icons, x, z, this.scale, r)]?.m ?? -1;
  }

  /** the name (a place's, or an icon's) on the map at a point of the screen */
  private hitAt(sx: number, sy: number): { p: PlaceName; mark: number } | null {
    return this.hits.find(({ box }) => sx >= box.x0 && sx <= box.x1 && sy >= box.y0 && sy <= box.y1) ?? null;
  }

  /** where the foot of the pin stands: on the spot, or on top of its icon's ring if it would hide the icon */
  private pinAt(d: { x: number; z: number; name: string }): [number, number] {
    const [x, y] = this.toScreen(d.x, d.z), m = this.markByName.get(d.name);
    if (m === undefined || !this.isDest(this.marks[m]!.p)) return [x, y];
    const mark = this.marks[m]!.mark, [ax, ay] = this.aside.get(mark) ?? [0, 0], [tx, ty] = this.toScreen(mark.x, mark.z), mx = tx + ax, my = ty + ay, [ix, iy] = besideYou(mx, my, iconReach(ICON, true), this.toScreen(this.you.x, this.you.z));
    return Math.hypot(x - mx, y - my) < 34 ? [ix, iy - 24] : [x, y];
  }

  /**
   * A click or a tap on the map: an icon, where you're going or a name is picked (its card comes
   * up). Open land: a tap picks the spot (the card has the button), a click makes it where you're
   * going straight away.
   */
  private click(sx: number, sy: number, touch: boolean): void {
    const [x, z] = this.toWorld(sx, sy);
    this.cursor.x = x; this.cursor.z = z;
    if (this.spotFor) return this.take(x, z);
    const icon = this.iconAt(sx, sy, touch ? 24 : 17);
    if (icon >= 0) return this.pickMark(icon);
    if (this.dest) { const [dx, dy] = this.pinAt(this.dest); if (Math.hypot(dx - sx, dy - 14 - sy) < (touch ? 28 : 19)) return this.pickDest(); }
    const hit = this.hitAt(sx, sy);
    if (hit && hit.mark >= 0) return this.pickMark(hit.mark);
    if (hit) {
      // (a name that's a place of the list is that place: you arrive where its list puts you)
      const n = hit.p, key = nameKey(n.en), i = this.map.info.places.findIndex(p => nameKey(p.name) === key && Math.hypot(p.x - n.x, p.z - n.z) < 4000);
      return i >= 0 ? this.pickPlace(i, false) : this.select(-1, { x: n.x, z: n.z, name: n.en || n.ar, ar: n.en ? n.ar : "", what: KIND_WORDS[n.kind] ?? "", kind: /island|islet/.test(n.kind) ? "island" : "town" });
    }
    const at = this.spotAt(x, z);
    if (!at) { this.select(-1, null); return this.say("You can't go there (sea, or over the border)"); }
    if (touch) return this.select(-1, at);
    this.select(-1, null);
    this.setDest({ x: at.x, z: at.z, name: at.name });
    this.say(`Destination: ${at.name}${this.way ? ` · ${farText(this.way.length)} by road` : ""}`);
  }

  /** Open it for a spot to be picked (see `spotFor`). */
  pickSpot(o: SpotFor): void {
    if (!this.open) this.toggle(); this.spotFor = o; this.el.classList.add("picking"); this.el.querySelector(".mappicking")!.textContent = o.title;
    // (the whole country, as far as there's room for it)
    this.scale = this.furthest(); this.clampView(); this.showHints(); this.redraw();
  }
  private take(x: number, z: number): void {
    const o = this.spotFor!, no = o.why(x, z); if (no) return this.say(no); this.toggle(); o.pick(x, z);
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
    const [W, H] = this.size ?? this.ownSize();
    return [W / 2 + (x - this.cx) / this.scale, H / 2 + (z - this.cz) / this.scale];
  }
  private toWorld(sx: number, sy: number): [number, number] {
    const [W, H] = this.size ?? this.ownSize();
    return [this.cx + (sx - W / 2) * this.scale, this.cz + (sy - H / 2) * this.scale];
  }
  private ownSize(): [number, number] { return [this.canvas.width / devicePixelRatio, this.canvas.height / devicePixelRatio]; }

  /** the middle of what's clear, in the world: under the crosshair */
  private middle(): [number, number] { return [this.cx + this.mid.x * this.scale, this.cz + this.mid.y * this.scale]; }
  /** where the canvas' middle must be for (x, z) to be in the middle of what's clear */
  private centred(x: number, z: number): [number, number] { return [x - this.mid.x * this.scale, z - this.mid.y * this.scale]; }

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
        // (the country's picture fades into the plain sea and land round it: its square never shows)
        const out = m === this.map ? 1 - ss(0, 12000, Math.min(x - x0, z - z0, x0 + m.size - x, z0 + m.size - z)) : 0;
        if (out > 0) { water = mix(water, MAP.seaDeep, out); land = mix(land, MAP.beyond, out * ab); }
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
   * (its roads), drawn for a view `v` into `g`, giving way between its parts.
   */
  private *paintGround(g: CanvasRenderingContext2D, v: MapView): Generator<void> {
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
      yield;
      g.save();
      world();
      g.lineJoin = "round";
      g.strokeStyle = "rgba(150,214,226,0.2)";
      g.lineWidth = Math.min(26, Math.max(9, 900 / v.scale)) * v.scale;
      g.stroke(this.landPath);
      g.strokeStyle = "rgba(190,234,238,0.3)";
      g.lineWidth = Math.min(10, Math.max(4, 300 / v.scale)) * v.scale;
      g.stroke(this.landPath);
      yield;
      g.clip(this.landPath);
      screen();
      // (past the picture's own square: plain land over the borders, not the sea's blue)
      g.fillStyle = rgb(MAP.beyond);
      g.fillRect(0, 0, W, H);
      pictures("land");
      world();
      yield;
      if (this.green) {
        g.fillStyle = MAP.farm; g.fill(this.green.farms);
        g.fillStyle = MAP.park; g.fill(this.green.parks);
      }
      yield;
      // (a paler beach along the inside of the shore)
      g.strokeStyle = "rgba(248,238,212,0.6)";
      g.lineWidth = Math.max(3, 50 / v.scale) * v.scale;
      g.stroke(this.landPath);
      g.restore();
      yield;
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
    yield;
    const parts = this.opts.overlay?.(g, at, v.scale, v);
    if (parts) for (const _ of parts) yield;
    screen();
  }

  /** Where the view's bound while it's moving, for the ground's next picture: a glide's or a zoom's end, or a little way along the stick's push. */
  private bound(v: MapView): Bound {
    const gl = this.glide, a = this.aim, w = this.vel;
    if (gl) { const [cx, cz] = this.centred(gl.x1, gl.z1); return { cx, cz, scale: v.scale, fixed: true }; }
    if (a) { const [x, z] = this.toWorld(a.sx, a.sy); return { cx: x - (a.sx - v.W / 2) * a.scale, cz: z - (a.sy - v.H / 2) * a.scale, scale: a.scale, fixed: true }; }
    if (w.x || w.y || w.zoom) {
      const ahead = Math.min(0.3, 120 / Math.max(1, Math.hypot(w.x, w.y))) * v.scale;
      return { cx: v.cx + w.x * ahead, cz: v.cz + w.y * ahead, scale: this.clampScale(v.scale * Math.exp(-w.zoom * 0.2)), fixed: false };
    }
    return { cx: v.cx, cz: v.cz, scale: v.scale, fixed: !this.drag?.moved && !this.pinch };
  }

  /** how much of the canvas the side list covers, along its right edge or (a narrow screen) its bottom, and the box it lies over (folded: its title's) */
  private covered(W: number, H: number): { right: number; bottom: number; box: LabelBox | null } {
    const s = this.side.getBoundingClientRect?.(), c = this.canvas.getBoundingClientRect?.();
    if (!s || !c || !s.width || !s.height) return { right: 0, bottom: 0, box: null };
    const left = s.left - c.left, top = s.top - c.top, box = { x0: left - 4, y0: top - 4, x1: left + s.width + 4, y1: top + s.height + 4 };
    // (folded it's only a title: in the corner, or on a narrow screen a strip along the bottom)
    if (this.side.classList.contains("folded")) return { right: 0, bottom: s.width > W * 0.7 && top > H * 0.5 ? H - top : 0, box };
    // (to the screen's edge: nothing's written in the sliver past it)
    if (left > W * 0.4) return { right: W - left, bottom: 0, box: { x0: left - 4, y0: 0, x1: W, y1: H } };
    if (top > H * 0.3) return { right: 0, bottom: H - top, box: { x0: 0, y0: top - 4, x1: W, y1: H } };
    return { right: 0, bottom: 0, box };
  }

  /** what the list leaves clear of the canvas: how big, and where its middle is */
  private measure(W = this.canvas.clientWidth, H = this.canvas.clientHeight): ReturnType<MapScreen["covered"]> {
    const c = this.covered(W, H);
    this.mid.x = -c.right / 2; this.mid.y = -c.bottom / 2;
    this.room = [W - c.right, H - c.bottom];
    return c;
  }

  /** The sea's name, painted on the water: always at its own spot, as big as the zoom makes it (mapSea.ts). */
  private drawSea(g: Ctx, l: { name: string; x: number; z: number }): void {
    const { size, alpha } = seaSize(this.scale, this.map.info.shrink);
    if (alpha <= 0) return;
    g.save();
    g.globalAlpha = alpha;
    seaName(g, l.name, ...this.toScreen(l.x, l.z), size, SEA_TILT);
    g.restore();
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
      this.rows.forEach((b, k) => { const m = this.markOf(i.places[k]!), c = b.querySelector("canvas"); if (c) this.iconInto(c, m.id, m.kind); });
    }
    this.ground.draw(g, view, this.live ? this.bound(view) : null);
    if (this.spotFor) { const s = this.spotFor.shade, [ax, ay] = this.toScreen(s.x0, s.z0), [bx, by] = this.toScreen(s.x1, s.z1); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.imageSmoothingEnabled = this.scale > 60; g.drawImage(s.picture, ax, ay, bx - ax, by - ay); g.imageSmoothingEnabled = true; g.fillStyle = "rgba(18,20,24,0.588)"; g.fillRect(-9, -9, 9e3, ay + 9); g.fillRect(-9, by, 9e3, 9e3); g.fillRect(-9, ay, ax + 9, by - ay); g.fillRect(bx, ay, 9e3, by - ay); }
    this.drawWay(g, W, H, dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const clear = this.measure(W, H), foot = H - clear.bottom;
    // (the legend's tab, over the scale bar, and the round buttons keep clear of the list too)
    this.keepClear(clear.right, clear.bottom);
    // (nothing's written under the list or the round buttons, nor on a touch screen under the row of buttons along the top)
    const taken: LabelBox[] = clear.box ? [clear.box] : [];
    const edge = W - clear.right, left = this.legend.offsetLeft || 12, touch = this.touchUi;
    taken.push({ x0: edge - 66, y0: foot - (touch ? 204 : 174), x1: edge, y1: foot - 26 });
    if (touch) taken.push({ x0: W - 330, y0: 0, x1: W, y1: W < 640 ? 78 : 50 });
    // (the compass, the scale bar, the legend's tab and the credit, in the corners)
    const north = 37, cx = W - clear.right - 10;
    const corners: LabelBox[] = [{ x0: left - 4, y0: north - 29, x1: left + 54, y1: north + 29 }, { x0: left - 4, y0: foot - 100, x1: left + 98, y1: foot - 56 }, { x0: left - 4, y0: foot - 56, x1: left + 238, y1: foot }];
    if (this.opts.credit) corners.push({ x0: cx - 190, y0: foot - 26, x1: cx, y1: foot });
    // (on a touch screen what's picked has its card docked in a corner)
    const card: LabelBox | null = touch && this.subject() ? { x0: 0, y0: 0, x1: this.pop.offsetLeft + this.cardSize[0] + 6, y1: this.pop.offsetTop + this.cardSize[1] + 6 } : null;
    // country and sea names
    for (const l of i.labels) {
      if (isSea(l.name)) { this.drawSea(g, l); continue; }
      const [sx, sy] = this.toScreen(l.x, l.z);
      if (sx < -400 || sx > W + 400 || sy < -200 || sy > H + 200) continue;
      // (not half under the scale bar)
      if (sx - 100 < left + 238 && Math.abs(sy - (foot - 36)) < 50) continue;
      else taken.push(countryName(g, l.name, sx, sy, l.name === "KUWAIT"));
    }
    // you (the icons stand beside you, the names keep off), and where you're going: kept clear
    const [yx, yy] = this.toScreen(this.you.x, this.you.z);
    const dest = this.dest ? this.pinAt(this.dest) : null;
    if (dest) taken.push({ x0: dest[0] - 11, y0: dest[1] - 30, x1: dest[0] + 11, y1: dest[1] + 4 });
    taken.push(...corners);
    if (card) taken.push(card);
    this.drawLabels(g, W, H, taken, [yx, yy]);
    taken.push({ x0: yx - 19, y0: yy - 19, x1: yx + 19, y1: yy + 19 });
    this.opts.labels?.(g, (x, z) => this.toScreen(x, z), this.scale, view, taken);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (dest) destPin(g, dest[0], dest[1]);
    for (const m of this.marksNow?.() ?? []) { const [mx, my] = this.toScreen(m.x, m.z); if (m.player) { g.save(); g.fillStyle = "#3f9a1f"; g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.beginPath(); g.arc(mx, my, 6.5, 0, 7); g.fill(); g.stroke(); g.font = "600 13px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.lineWidth = 3.5; g.strokeText(m.player, mx, my - 12); g.fillStyle = "#26292d"; g.fillText(m.player, mx, my - 12); g.restore(); continue; } if (m.flying) { g.fillStyle = "#ff3b24"; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(mx, my, 6, 0, 7); g.fill(); g.stroke(); continue; } g.beginPath(); for (const [w, c] of [[4.5, "rgba(20,20,20,0.75)"], [2.2, "#ff5b3a"]] as const) { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); g.arc(mx, my, 9, 0, 7); g.moveTo(mx - 14, my); g.lineTo(mx - 4, my); g.moveTo(mx + 4, my); g.lineTo(mx + 14, my); g.moveTo(mx, my - 14); g.lineTo(mx, my - 4); g.moveTo(mx, my + 4); g.lineTo(mx, my + 14); g.stroke(); } }
    youArrow(g, yx, yy, Math.PI - this.you.heading);
    // (on a phone the card docks where the compass is)
    if (!touch || !this.subject()) compass(g, left + 25, north);
    // scale bar: a round length, at least 60 pixels long
    const metres = [50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000].find(m => m / this.scale >= 60) ?? 25000, bar = metres / this.scale;
    const say = (m: number) => (m >= 1000 ? `${m / 1000} km` : `${m} m`);
    scaleBar(g, left + 12, foot - 22, bar, this.opts.scaleLabel ? this.opts.scaleLabel(say(metres)) : `${say(metres)} in the game (${say(metres * i.shrink)} in Kuwait)`);
    if (this.opts.credit) credit(g, this.opts.credit, cx, foot - 14);
    this.drawChrome(g, edge);
    // (the rest of the ground is painted between frames)
    if (this.open && this.ground.busy) this.wake();
  }

  /**
   * The same map, drawn once into another canvas (its size set already, `dpr` its pixels to one of
   * the page's): the country round `at`, `scale` metres a pixel, with its ground, roads, names and
   * icons as here, and you, or a view's spot and which way it looks. This screen's own view is left as
   * it was.
   */
  drawInto(c: HTMLCanvasElement, at: { x: number; z: number; heading: number; view: boolean }, dpr: number, scale: number): void {
    const g = c.getContext("2d")! as Ctx, W = c.width / dpr, H = c.height / dpr;
    const was = { cx: this.cx, cz: this.cz, scale: this.scale, size: this.size, cross: this.cross, picked: this.picked, spot: this.spot, group: this.group, hits: this.hits, icons: this.icons, aside: this.aside, you: this.you };
    Object.assign(this, { cx: at.x, cz: at.z, scale, size: [W, H], cross: false, picked: -1, spot: null, group: "", aside: new Map() });
    if (!at.view) this.you = { x: at.x, z: at.z, heading: at.heading };
    try {
      const v: MapView = { cx: at.x, cz: at.z, scale, W, H, dpr }, parts = this.paintGround(g, v);
      while (!parts.next().done);
      this.drawWay(g, W, H, dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const you: [number, number] = [W / 2, H / 2], taken: LabelBox[] = [];
      if (this.opts.credit) taken.push({ x0: W - 196, y0: H - 26, x1: W, y1: H });
      for (const l of this.map.info.labels) if (isSea(l.name)) this.drawSea(g, l);
      const dest = this.dest ? this.pinAt(this.dest) : null;
      if (dest) taken.push({ x0: dest[0] - 11, y0: dest[1] - 30, x1: dest[0] + 11, y1: dest[1] + 4 });
      this.drawLabels(g, W, H, taken, you);
      taken.push({ x0: you[0] - 19, y0: you[1] - 19, x1: you[0] + 19, y1: you[1] + 19 });
      this.opts.labels?.(g, (x, z) => this.toScreen(x, z), scale, v, taken);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (dest) destPin(g, dest[0], dest[1]);
      if (at.view) viewSpot(g, you[0], you[1], Math.PI / 2 - at.heading, Math.min(W, H) * 0.32);
      else youArrow(g, you[0], you[1], Math.PI - at.heading);
      if (this.opts.credit) credit(g, this.opts.credit, W - 10, H - 14);
    } finally { Object.assign(this, was); }
  }

  /** what the list covers of the picture's right and bottom, told to the styles (only when it's changed) */
  private keepClear(right: number, bottom: number): void {
    const key = `${right}|${bottom}`;
    if (key === this.clearKey) return;
    this.clearKey = key;
    this.el.style.setProperty("--map-clear-right", `${right}px`);
    this.el.style.setProperty("--map-clear-bottom", `${bottom}px`);
  }

  /**
   * The icons and the place names in view at this zoom, the more important first, each where it
   * overlaps nothing drawn already (`taken`; theirs are added): an icon with its name beside it,
   * a place's name in English over the Arabic, dark with a white halo, the governorates in spaced
   * capitals. The place picked, and the one you're going to, always show, ringed. A click on any
   * of them offers it (`hits`).
   */
  private drawLabels(g: Ctx, W: number, H: number, taken: LabelBox[], you: [number, number]): void {
    const s = this.subject(), pm = s ? this.iconOf(s)?.mark : undefined, dn = this.dest ? this.marks[this.markByName.get(this.dest.name) ?? -1] : undefined, dm = dn && this.isDest(dn.p) ? dn.mark : undefined;
    // (a place of the list with no icon on the map gets one while it's picked: room's kept for it)
    const lone = this.picked >= 0 && !pm ? this.map.info.places[this.picked]! : null, [lx, ly] = lone ? this.onScreen(lone) : [0, 0];
    if (lone) taken.push({ x0: lx - 26, y0: ly - 26, x1: lx + 26, y1: ly + 26 });
    const forced = new Set<MapMark>();
    if (pm) forced.add(pm);
    if (dm) forced.add(dm);
    const group = this.group;
    const lay = layout({ cx: this.cx, cz: this.cz, scale: this.scale, W, H }, this.nameIns, this.marks, {
      size: ICON, taken, forced, you, shows: mapShows,
      aside: this.aside,
      // (the picked one's name is on its card: beside it, or on a phone, where it's written here too unless the crosshair would lie over it)
      ...(pm && (!this.touchUi || this.cross) ? { quiet: pm } : {}), ...(group ? { only: (m: MapMark) => groupOf(m.id, m.kind) === group } : {}),
    });
    this.hits = [];
    const were = this.icons;
    this.aside = new Map(lay.icons.filter(ic => ic.dx || ic.dy).map(ic => [this.marks[ic.i]!.mark, [ic.dx, ic.dy]]));
    this.icons = lay.icons.map(ic => { const [x, z] = this.toWorld(ic.x, ic.y); return { m: ic.i, x, z }; });
    // (another icon came up or went: it may be under the crosshair)
    if (this.cross && (were.length !== this.icons.length || were.some((w, k) => w.m !== this.icons[k]!.m))) { this.look = true; this.wake(); }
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
      this.hits.push({ box, p: e.p, mark: ic.i });
    }
    for (const k of lay.names) {
      const n = this.names[k.i]!, p = n.p, st = NAME_STYLE[p.tier], { sx, sy, box } = k;
      taken.push(box);
      this.hits.push({ box, p, mark: -1 });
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
    if (lone) { const m = this.markOf(lone); drawPlaceIcon(g, m.id, m.kind, lx, ly, ICON, { picked: true, dest: false }); }
    g.direction = "ltr";
    g.letterSpacing = "0px";
    g.textAlign = "start";
  }

  /** The way to where you're going: along the roads a blue line edged white, over the roads and under the names; as the crow flies, dashed, where no roads join. */
  private drawWay(g: CanvasRenderingContext2D, W: number, H: number, dpr: number): void {
    const d = this.dest;
    if (!d) return;
    g.save();
    g.lineCap = g.lineJoin = "round";
    if (this.way) {
      // (world metres in, the canvas' pixels out)
      const k = dpr / this.scale;
      g.setTransform(k, 0, 0, k, dpr * W / 2 - this.cx * k, dpr * H / 2 - this.cz * k);
      g.strokeStyle = "rgba(255,255,255,0.95)"; g.lineWidth = 7 * this.scale;
      g.stroke(this.way.path);
      g.strokeStyle = "#2f7df6"; g.lineWidth = 4 * this.scale;
      g.stroke(this.way.path);
    } else {
      const [ax, ay] = this.toScreen(this.you.x, this.you.z), [bx, by] = this.toScreen(d.x, d.z);
      g.strokeStyle = "rgba(47,125,246,0.9)"; g.lineWidth = 2.5; g.setLineDash([2, 7]);
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    }
    g.restore();
  }

  /**
   * Over everything else: a ring round what's picked (an icon has its own) and a tick towards its
   * card, the crosshair (a controller's or the keys': in the middle, leaning onto an icon it's near
   * and opening round it), and round it, or
   * round what's picked, the ring that fills while going there is held. The card's put beside its
   * place.
   */
  private drawChrome(g: CanvasRenderingContext2D, edge: number): void {
    const dpr = devicePixelRatio, W = this.canvas.width / dpr, H = this.canvas.height / dpr, s = this.subject();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineCap = "round";
    // (each line twice: dark under white, to read on sand and on sea)
    const twice = (path: () => void, w: number) => {
      g.strokeStyle = "rgba(15,22,30,0.6)"; g.lineWidth = w + 2.2; path(); g.stroke();
      g.strokeStyle = "#fff"; g.lineWidth = w; path(); g.stroke();
    };
    let hx = W / 2 + this.mid.x + this.lean.x, hy = H / 2 + this.mid.y + this.lean.y;
    const icon = !!s && this.hasIcon(s);
    let open = icon ? 1 : 0;
    if (s) {
      const [sx, sy] = this.onScreen(s), { side, gap } = this.cardSide(s, edge), r = icon ? 27 : 12;
      twice(() => {
        g.beginPath();
        if (!icon) g.arc(sx, sy, r, 0, Math.PI * 2);
        if (!this.touchUi) { g.moveTo(sx + r * side, sy); g.lineTo(sx + (gap - 1) * side, sy); }
      }, 1.8);
      if (!this.cross) { hx = sx; hy = sy; }
    }
    if (this.cross) {
      open = this.grip;
      const a = 6 + 24 * open;
      twice(() => { g.beginPath(); for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { g.moveTo(hx + ux * a, hy + uy * a); g.lineTo(hx + ux * (a + 9), hy + uy * (a + 9)); } }, 2);
      if (open < 0.5) {
        g.fillStyle = "#fff"; g.strokeStyle = "rgba(15,22,30,0.6)"; g.lineWidth = 1.1;
        g.beginPath(); g.arc(hx, hy, 1.8, 0, Math.PI * 2); g.fill(); g.stroke();
      }
    }
    if (this.held > 0 && (this.cross || s)) {
      g.strokeStyle = "rgba(15,22,30,0.45)"; g.lineWidth = 6.5;
      g.beginPath(); g.arc(hx, hy, 21 + 24 * open, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = "#ffd678"; g.lineWidth = 4;
      g.beginPath(); g.arc(hx, hy, 21 + 24 * open, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, this.held / HOLD)); g.stroke();
    }
    g.lineCap = "butt";
    this.placeCard(edge, H);
  }
}
