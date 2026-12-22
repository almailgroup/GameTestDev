import "./mapControls.css";
import type { Device } from "../../engine/core/Input";
import { padIconFor, padKind, type PadKind } from "../../playground/ui/padIcons";
import { nameKey } from "../real/places";
import { ease, farText, HOLD, KIND_WORDS, magnet, mapHints, mapWish, PAN_SPEED, REACH, ZOOM_RATE, type MapInput } from "./mapPad";
import type { KuwaitMap, Place } from "./KuwaitMap";
import { declutter, isArabic, mapShows, type LabelBox, type PlaceName, type Tier } from "../real/places";

/**
 * The map screen (Tab, or the controller's View button): Kuwait and its neighbours drawn from the
 * game's own map (desert shaded by its rises, the sea by its depth), with the borders, the marked
 * places and where you are, and the way along the roads to where you're going.
 *
 * A controller: the left stick moves the view under a crosshair in the middle, the triggers zoom
 * (right in, left out; so does the right stick, up and down), and A (Cross) makes what the
 * crosshair's on where you're going: a place's mark, which it leans onto when near, or the bare
 * spot. A again there clears it. X (Square) held goes there at once, the D-pad steps through the
 * list, the right stick pressed comes back to where you are, B (Circle) closes. The keys do the
 * same: WASD or the arrows, + and −, Enter, G held, C, Escape. The mouse drags and scrolls; a
 * click on a mark (or a name, or the list) picks it, a click on open land makes that where you're
 * going. A finger drags, two pinch, a tap picks a mark or a spot. What's picked has a card: its
 * names, what it is, how far, and the buttons. `control` reads the game's input each frame the
 * map's open; everything eases, and the map's drawn again only while something moves, at the
 * screen's own pixel density.
 *
 * Given the land's outline (`land`, the real-size world's coastline), the coast is drawn from it:
 * the sea's picture, then the land's clipped to the outline (anti-aliased), so the shore is a sharp
 * smooth line at any zoom, not the height grid's steps. Given place names (`names`), they're drawn
 * as on a web map: the governorates and cities from far out, the towns, then the suburbs, the areas
 * and the landmarks as you zoom in, each in English with its Arabic name under it, and none over a
 * more important one (world/real/places.ts).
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
  /** drawn after the names, kept clear of them (`taken`: the names' boxes, add yours): the road numbers and names */
  labels?: (g: CanvasRenderingContext2D, toScreen: (x: number, z: number) => [number, number], scale: number, view: MapView, taken: LabelBox[]) => void;
  /** a credit, in the corner */
  credit?: string;
}

/** the view as drawn: its middle (world x, z), metres a pixel, the canvas' size (CSS pixels) and density */
export interface MapView { cx: number; cz: number; scale: number; W: number; H: number; dpr: number }

/** something picked that isn't a place of the list: a name on the map, a spot, where you're going */
interface Spot { x: number; z: number; name: string; ar?: string; what?: string; note?: string }

/** the buttons on the picture and on the card (24 × 24, drawn in lines) */
const GLYPH = {
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  minus: '<path d="M5.5 12h13"/>',
  locate: '<circle cx="12" cy="12" r="6.3"/><circle cx="12" cy="12" r="1.9" fill="currentColor" stroke="none"/><path d="M12 2.6v3.1M12 18.3v3.1M2.6 12h3.1M18.3 12h3.1"/>',
  cross: '<path d="M7 7l10 10M17 7L7 17"/>',
};
/** a controller's buttons that are the map's (any of them pressed: the controller's in hand) */
const MAP_BUTTONS = ["A", "B", "X", "Y", "RS", "Up", "Down", "Left", "Right"] as const;

/** each tier's names on the map: the English and Arabic sizes (px), weight, colour */
const NAME_STYLE: Record<Tier, { en: number; ar: number; weight: number; colour: string }> = {
  0: { en: 13, ar: 12, weight: 600, colour: "#7a5a36" },
  1: { en: 17, ar: 14, weight: 800, colour: "#1f1f1f" },
  2: { en: 14.5, ar: 12.5, weight: 700, colour: "#2b2b2b" },
  3: { en: 12.5, ar: 11, weight: 600, colour: "#3a3a3a" },
  4: { en: 11, ar: 10, weight: 600, colour: "#55524c" },
  5: { en: 11.5, ar: 10.5, weight: 600, colour: "#333" },
};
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
  /** something picked that isn't of the list */
  private spot: Spot | null = null;
  /** the crosshair's out (a controller or the keys move the view under it); else the mouse or a finger points */
  private cross = false;
  /** how far the crosshair leans off the middle, onto the mark it's on (screen pixels) */
  private readonly lean = { x: 0, y: 0 };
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
  private cardKey = "";
  private cardSize: [number, number] = [0, 0];
  /** when the last frame of movement was drawn, ms (0: nothing was moving) */
  private last = 0;
  /** something's changed that the next frame must draw */
  private dirty = false;

  constructor(stage: HTMLElement, private readonly map: KuwaitMap, private readonly go: (x: number, z: number, name: string) => void, city: KuwaitMap | null = null, private readonly opts: MapScreenOptions = {}) {
    this.el = document.createElement("div");
    this.el.className = "mapscreen";
    this.el.innerHTML = `<canvas></canvas><div class="mapside"><h2>Kuwait</h2><div class="maplist"></div><button class="maphover">Hover over the map <kbd>O</kbd></button><p class="maphelp">Click a place or anywhere on land to set your destination or go there · drag to move · scroll to zoom · Tab to close</p></div><div class="mapnote"></div>`;
    stage.appendChild(this.el);
    this.canvas = this.el.querySelector("canvas")!;
    this.list = this.el.querySelector(".maplist")!;
    this.note = this.el.querySelector(".mapnote")!;
    this.help = this.el.querySelector(".maphelp");
    this.pop = document.createElement("div");
    this.pop.className = "mappick";
    this.el.appendChild(this.pop);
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
    this.picture = this.paint(map, opts.resolution ?? 2048);
    if (opts.names) {
      const g = document.createElement("canvas").getContext("2d") as Ctx;
      const order = [...opts.names].sort((a, b) => a.tier - b.tier || b.pop - a.pop);
      for (const p of order) {
        const st = NAME_STYLE[p.tier], top = p.en || p.ar, sub = p.en ? p.ar : "";
        g.font = `${st.weight} ${st.en}px ${NAME_FONT}`;
        g.letterSpacing = p.tier === 0 ? "2px" : "0px";
        let w = g.measureText(p.tier === 0 ? top.toUpperCase() : top).width;
        if (sub) { g.font = `500 ${st.ar}px ${NAME_FONT}`; g.letterSpacing = "0px"; w = Math.max(w, g.measureText(sub).width); }
        if (p.dot) w += 10;
        this.names.push({ p, w: w + 4, h: (st.en + (sub ? st.ar + 2 : 0)) * 1.15 + 2 });
      }
    }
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
    window.addEventListener("resize", () => this.open && this.draw());
  }

  private clampScale(s: number): number { return Math.min(this.opts.maxScale ?? MAX_SCALE, Math.max(0.6, s)); }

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
    to.onclick = () => { const d = this.dest; if (d) { this.select(-1, { ...d }); this.glideTo(d.x, d.z); } };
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
      if (moving || this.dirty) { this.dirty = false; this.draw(); }
      if (moving) this.wake();
    });
  }

  /** the scale changed to `to`, the point of the screen at (sx, sy) staying where it is */
  private zoomAbout(to: number, sx: number, sy: number): void {
    const [wx, wz] = this.toWorld(sx, sy);
    this.scale = to;
    const [nx, nz] = this.toWorld(sx, sy);
    this.cx += wx - nx; this.cz += wz - nz;
    this.clampView();
  }

  /**
   * One frame of the view's movement, `dt` s: the zoom and the stick's push eased up to speed and
   * back down, a glide carried on, the crosshair drawn to the mark it's near, a held button counted.
   * True while anything's still moving.
   */
  private advance(dt: number): boolean {
    const w = this.wish, v = this.vel;
    const mx = this.canvas.width / 2 / devicePixelRatio, my = this.canvas.height / 2 / devicePixelRatio;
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
      else { this.zoomAbout(to, mx + this.lean.x, my + this.lean.y); moved = true; }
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
    const top = PAN_SPEED * 2 * Math.min(mx, my);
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
      this.cx = gl.x0 + (gl.x1 - gl.x0) * k; this.cz = gl.z0 + (gl.z1 - gl.z0) * k;
      if (gl.t >= 1) this.glide = null;
      moved = true;
    }
    // what the crosshair's on now (not while a place just picked is still on its way to it)
    if (this.cross && moved && !this.glide) this.aimAt();
    // the crosshair leans onto it
    const s = this.cross ? this.subject() : null;
    let lx = 0, ly = 0;
    if (s) { const [sx, sy] = this.toScreen(s.x, s.z); lx = sx - mx; ly = sy - my; }
    // (far off, the view not there yet: it waits in the middle)
    if (Math.hypot(lx, ly) > REACH * 2) lx = ly = 0;
    const k = 1 - Math.exp(-dt * 18);
    this.lean.x += (lx - this.lean.x) * k; this.lean.y += (ly - this.lean.y) * k;
    const leaning = Math.hypot(lx - this.lean.x, ly - this.lean.y) > 0.4;
    if (!leaning) { this.lean.x = lx; this.lean.y = ly; }
    if (this.cross) { this.cursor.x = s ? s.x : this.cx; this.cursor.z = s ? s.z : this.cz; }
    // going there at once, once it's been held long enough
    if (this.holder) {
      this.held += dt;
      if (this.held >= HOLD) { this.goNow(); return false; }
    } else if (this.held) { this.held = 0; this.dirty = true; }
    // (the card's own button fills as the ring does)
    const filled = Math.round(100 * Math.min(1, this.held / HOLD));
    if (filled !== this.filled) this.pop.style.setProperty("--held", `${this.filled = filled}%`);
    return moved || leaning || !!this.holder || !!this.aim || !!this.glide || v.x !== 0 || v.y !== 0 || v.zoom !== 0;
  }

  toggle(): void {
    const open = !this.open;
    // (shut while it's put straight: nothing's moving, held or picked, either way)
    this.open = false;
    this.aim = this.glide = this.holder = null;
    this.held = this.last = 0;
    this.shutting = false;
    this.vel.x = this.vel.y = this.vel.zoom = this.wish.x = this.wish.y = this.wish.zoom = this.lean.x = this.lean.y = 0;
    this.touches.clear();
    this.pinch = this.drag = null;
    this.cross = false;
    this.select(-1, null);
    this.el.classList.toggle("show", open);
    if (!open) return;
    // (the mouse back, if the game had it: the map is clicked)
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.fresh = true;
    // where you are, and some 14 km round you (scroll out for the whole country)
    const h = Math.max(300, this.canvas.clientHeight), w = Math.max(300, this.canvas.clientWidth);
    this.scale = Math.max(14000 / w, 9000 / h);
    this.cx = this.cursor.x = this.you.x; this.cz = this.cursor.z = this.you.z;
    this.findWay();
    this.showGoing();
    this.open = true;
    this.draw();
  }

  /**
   * Each frame the map's open, from the game's input (after its `poll`). The left stick, WASD or
   * the arrows move the view; the triggers, the right stick up and down, + and − zoom it. A or
   * Enter makes what the crosshair's on where you're going (there already: clears it); X or G held
   * goes there at once; the D-pad steps through the list; the right stick pressed, C or Home comes
   * back to where you are; B or Escape closes. (Y, View and Tab are the game's: hover mode, and the
   * map's own button.)
   */
  control(input: MapInput): void {
    if (!this.open) return;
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
    if (pad) this.inHand("controller", this.device === "controller" ? null : input.padId);
    else if (keys) this.inHand("keyboard", null);
    // (a controller in hand, or the keys moving the view: the crosshair's out, and on whatever's under it once it's moved)
    if ((pad || keys || this.device === "controller") && !this.cross) { this.cross = true; if (pad || keys) this.aimAt(); this.redraw(); }
    this.wish.x = w.x; this.wish.y = w.y; this.wish.zoom = w.zoom; this.wish.age = 0;
    if (input.padTapped("Right") || input.padTapped("Down")) this.step(1);
    if (input.padTapped("Left") || input.padTapped("Up")) this.step(-1);
    if (input.padTapped("A") || input.tapped("Enter") || input.tapped("NumpadEnter")) this.confirm();
    if (input.padTapped("RS") || input.tapped("KeyC") || input.tapped("Home")) this.locate();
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
    if (this.cross) return;
    [this.cursor.x, this.cursor.z] = this.toWorld(sx, sy);
    this.canvas.style.cursor = this.markAt(sx, sy, 14) >= 0 || this.nameAt(sx, sy) ? "pointer" : "";
  }

  /** the bar of hints along the bottom, for what's in hand (and the list's own line of help, on a touch screen) */
  private showHints(): void {
    const s = this.subject(), clear = !!s && this.isDest(s);
    const device = this.touchUi && this.device !== "controller" ? "touch" : this.device;
    const key = `${device}|${this.padKind}|${clear}`;
    if (key === this.hintKey) return;
    this.hintKey = key;
    const icon = (b: string) => (device === "controller" ? padIconFor(b, this.padKind) : `<kbd>${b}</kbd>`);
    this.hints.innerHTML = mapHints(device, clear).map(([buttons, does]) => `<span class="maphint">${buttons.map(icon).join("")}<span>${does}</span></span>`).join("");
    this.hints.hidden = device === "touch";
    if (this.help) {
      this.help.hidden = device !== "touch";
      this.help.textContent = "Tap a place, or anywhere on land, then Set as destination · drag to move · pinch to zoom";
    }
    // (the bar's height is the picture's loss: drawn to its new size at once)
    if (this.open) this.draw();
  }

  /** controller: D-pad picks the next place of the list (+1) or the one before (−1), the view gliding to it */
  step(dir: number): void {
    const n = this.map.info.places.length;
    if (n) this.pickPlace(this.picked < 0 ? (dir > 0 ? 0 : n - 1) : (this.picked + dir + n) % n);
  }

  /** what's picked: a place of the list, else a name, a spot or where you're going */
  private subject(): Spot | null { return this.map.info.places[this.picked] ?? this.spot; }

  private isDest(s: { x: number; z: number }): boolean {
    return !!this.dest && Math.abs(this.dest.x - s.x) < 0.5 && Math.abs(this.dest.z - s.z) < 0.5;
  }

  /** a place of the list (−1: none) or something else picked: the list shows it, its card comes up */
  private select(place: number, spot: Spot | null): void {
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
    if (glide) this.glideTo(p.x, p.z);
  }

  private glideTo(x: number, z: number): void {
    const px = Math.hypot(x - this.cx, z - this.cz) / this.scale;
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
    this.aim = { scale: this.clampScale((this.aim?.scale ?? this.scale) * k), sx: this.canvas.clientWidth / 2, sy: this.canvas.clientHeight / 2 };
    this.redraw();
  }

  /** What the crosshair's on: the nearest mark of the list within reach of the middle, or where you're going if that's nearer. */
  private aimAt(): void {
    const places = this.map.info.places, d = this.dest;
    let i = magnet(places, this.cx, this.cz, this.scale, REACH, this.picked), spot: Spot | null = null;
    if (d && !(i >= 0 && this.isDest(places[i]!))) {
      const far = Math.hypot(d.x - this.cx, d.z - this.cz), near = i >= 0 ? Math.hypot(places[i]!.x - this.cx, places[i]!.z - this.cz) : Infinity;
      if (far <= REACH * this.scale && far < near) { i = -1; spot = this.spot && this.isDest(this.spot) ? this.spot : { ...d }; }
    }
    if (i !== this.picked || spot !== this.spot) this.select(i, spot);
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
    return { ar: n?.en ? n.ar : "", what: this.what?.(place) || (n ? KIND_WORDS[n.kind] ?? "" : "") };
  }

  /**
   * The picked place's card: its name (and its Arabic one), what it is and how far off, the button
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
    const line = (cls: string, text: string) => {
      const e = document.createElement("div");
      e.className = cls;
      e.textContent = text;
      pop.appendChild(e);
      return e;
    };
    line("mappick-name", s.name);
    if (ar) line("mappick-ar", ar).setAttribute("lang", "ar");
    line("mappick-what", [going ? "Your destination" : what, far].filter(Boolean).join(" · "));
    if (s.note) line("mappick-note", s.note);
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

  /** the card beside what it's about (on a phone it's docked in its corner by the styles) */
  private placeCard(W: number, H: number): void {
    const s = this.subject(), pop = this.pop;
    if (!s || this.touchUi) return;
    const [sx, sy] = this.toScreen(s.x, s.z), [w, h] = this.cardSize;
    // (to the right of it unless there's no room; gone while what it's about is out of view)
    const x = sx + 24 + w <= W - 8 ? sx + 24 : sx - 24 - w, y = Math.min(Math.max(8, sy - 30), Math.max(8, H - h - 8));
    pop.style.visibility = sx < -20 || sy < -20 || sx > W + 20 || sy > H + 20 ? "hidden" : "";
    pop.style.transform = `translate(${Math.round(Math.max(8, x))}px, ${Math.round(y)}px)`;
  }

  /** the place of the list whose mark is within `r` pixels of a point of the screen: the nearest (−1: none) */
  private markAt(sx: number, sy: number, r: number): number {
    const [x, z] = this.toWorld(sx, sy);
    return magnet(this.map.info.places, x, z, this.scale, r);
  }

  /** the name on the map at a point of the screen */
  private nameAt(sx: number, sy: number): PlaceName | null {
    for (const { box, p } of this.hits) if (sx >= box.x0 && sx <= box.x1 && sy >= box.y0 && sy <= box.y1) return p;
    return null;
  }

  /**
   * A click or a tap on the map: a mark, where you're going or a name is picked (its card comes
   * up). Open land: a tap picks the spot (the card has the button), a click makes it where you're
   * going straight away.
   */
  private click(sx: number, sy: number, touch: boolean): void {
    const [x, z] = this.toWorld(sx, sy);
    this.cursor.x = x; this.cursor.z = z;
    const hit = this.markAt(sx, sy, touch ? 24 : 14);
    if (hit >= 0) return this.pickPlace(hit, false);
    const d = this.dest;
    if (d) { const [dx, dy] = this.toScreen(d.x, d.z); if (Math.hypot(dx - sx, dy - 8 - sy) < (touch ? 26 : 17)) return this.select(-1, { ...d }); }
    const n = this.nameAt(sx, sy);
    if (n) {
      // (a name that's a place of the list is that place: you arrive where its list puts you)
      const key = nameKey(n.en), i = this.map.info.places.findIndex(p => nameKey(p.name) === key && Math.hypot(p.x - n.x, p.z - n.z) < 4000);
      return i >= 0 ? this.pickPlace(i, false) : this.select(-1, { x: n.x, z: n.z, name: n.en || n.ar, ar: n.en ? n.ar : "", what: KIND_WORDS[n.kind] ?? "" });
    }
    const at = this.spotAt(x, z);
    if (!at) { this.select(-1, null); return this.say("You can't go there (sea, or over the border)"); }
    if (touch) return this.select(-1, at);
    this.select(-1, null);
    this.setDest({ x: at.x, z: at.z, name: at.name });
    this.say(`Destination: ${at.name}${this.way ? ` · ${farText(this.way.length)} by road` : ""}`);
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
    const mix = (a: number[], b: number[], t: number) => a.map((v, k) => v + (b[k]! - v) * t);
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
      let land = [222, 196, 150];
      land = mix(land, [205, 176, 128], ss(0, 9, h));
      land = land.map(v => v * (1 + 0.14 * light));
      if (d < 30) land = mix(land, [238, 222, 186], 0.6 * (1 - d / 30));
      const ab = abroadAt(x, z);
      if (ab > 0) land = mix(land, [196, 186, 168], 0.45 * ab);
      // sea: shallows to deep
      // (under the outline's sea where the grid has land, a little deeper than nothing: no bright patches in the harbours)
      const depth = Math.max(split ? 2.2 : 0, sea - h);
      let water = mix([92, 190, 190], [30, 122, 158], ss(0.2, 4, depth));
      water = mix(water, [22, 70, 118], ss(4, 17, depth));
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

  /** the world drawn into the canvas' pixels: world metres in, device pixels out */
  private worldTransform(g: CanvasRenderingContext2D, W: number, H: number, dpr: number): void {
    const k = dpr / this.scale;
    g.setTransform(k, 0, 0, k, dpr * W / 2 - this.cx * k, dpr * H / 2 - this.cz * k);
  }

  draw(): void {
    const cv = this.canvas, dpr = devicePixelRatio;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext("2d")! as Ctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // (round the picture: the Gulf's deep blue)
    g.fillStyle = "rgb(22,70,118)";
    g.fillRect(0, 0, W, H);
    const i = this.map.info, size = this.map.size;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    const pictures = (which: "land" | "sea") => {
      const [ax, ay] = this.toScreen(i.x0, i.z0);
      g.drawImage(this.picture[which] ?? this.picture.land, ax, ay, size / this.scale, size / this.scale);
      if (this.detail) {
        const m = this.detail.map, [dx, dy] = this.toScreen(m.info.x0, m.info.z0);
        const pic = this.detail.picture ??= this.paint(m, 1024);
        g.drawImage(pic[which] ?? pic.land, dx, dy, m.size / this.scale, m.size / this.scale);
      }
    };
    const view: MapView = { cx: this.cx, cz: this.cz, scale: this.scale, W, H, dpr };
    if (this.landPath) {
      // the sea, then the land inside its outline, then the shore's line
      pictures("sea");
      g.save();
      this.worldTransform(g, W, H, dpr);
      g.clip(this.landPath);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      pictures("land");
      // (a paler beach along the inside of the shore)
      this.worldTransform(g, W, H, dpr);
      g.lineJoin = "round";
      g.strokeStyle = "rgba(240,226,190,0.55)";
      g.lineWidth = Math.max(3, 50 / this.scale) * this.scale;
      g.stroke(this.landPath);
      g.restore();
      g.save();
      this.worldTransform(g, W, H, dpr);
      g.lineJoin = "round";
      g.strokeStyle = "rgba(240,232,210,0.55)";
      g.lineWidth = 1.2 * this.scale;
      g.stroke(this.landPath);
      g.restore();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else pictures("land");
    // the land borders: a soft dark line under a dashed white one
    const line = (pts: [number, number][]) => { g.beginPath(); pts.forEach(([x, z], k) => { const [sx, sy] = this.toScreen(x, z); if (k) g.lineTo(sx, sy); else g.moveTo(sx, sy); }); g.stroke(); };
    g.lineJoin = "round"; g.lineCap = "round";
    g.strokeStyle = "rgba(40,25,10,0.45)"; g.lineWidth = 3.5;
    for (const b of i.borders) line(b);
    g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 1.4; g.setLineDash([7, 5]);
    for (const b of i.borders) line(b);
    g.setLineDash([]);
    g.lineCap = "butt";
    this.opts.overlay?.(g, (x, z) => this.toScreen(x, z), this.scale, view);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawWay(g, W, H, dpr);
    // country and sea names
    g.textAlign = "center"; g.textBaseline = "middle";
    const taken: LabelBox[] = [];
    for (const l of i.labels) {
      const [sx, sy] = this.toScreen(l.x, l.z);
      const sea = l.name === "Arabian Gulf";
      g.font = sea ? "italic 500 16px Georgia, serif" : `700 ${l.name === "KUWAIT" ? 20 : 16}px system-ui, sans-serif`;
      g.letterSpacing = sea ? "1px" : "5px";
      g.lineWidth = 3; g.strokeStyle = sea ? "rgba(5,30,60,0.55)" : "rgba(60,40,15,0.5)";
      g.strokeText(l.name, sx, sy);
      g.fillStyle = sea ? "rgba(200,225,245,0.95)" : "rgba(255,250,240,0.95)";
      g.fillText(l.name, sx, sy);
      const w = g.measureText(l.name).width;
      taken.push({ x0: sx - w / 2, y0: sy - 11, x1: sx + w / 2, y1: sy + 11 });
    }
    g.letterSpacing = "0px";
    g.textAlign = "start";
    // you, and where you're going: kept clear of the names
    const [yx, yy] = this.toScreen(this.you.x, this.you.z);
    taken.push({ x0: yx - 11, y0: yy - 12, x1: yx + 11, y1: yy + 10 });
    if (this.dest) { const [dx, dy] = this.toScreen(this.dest.x, this.dest.z); taken.push({ x0: dx - 8, y0: dy - 23, x1: dx + 8, y1: dy + 8 }); }
    // (and the scale bar and the credit, in the corners)
    taken.push({ x0: 14, y0: H - 66, x1: 200, y1: H - 34 });
    if (this.opts.credit) taken.push({ x0: W - 190, y0: H - 24, x1: W, y1: H });
    if (this.names.length) this.drawNames(g, W, H, taken);
    // places
    g.font = "600 13px system-ui, sans-serif";
    g.textBaseline = "middle";
    // (names keep clear of every mark, not only of other names)
    const marks = this.names.length ? [] : i.places;
    if (!this.names.length) for (const p of marks) { const [x, y] = this.toScreen(p.x, p.z); taken.push({ x0: x - 7, y0: y - 7, x1: x + 7, y1: y + 7 }); }
    const picked = i.places[this.picked];
    marks.concat(this.names.length && picked ? [picked] : []).forEach(p => {
      const [sx, sy] = this.toScreen(p.x, p.z);
      const on = p === picked;
      g.fillStyle = p.name === "Kuwait City" ? "#e86a33" : "#d23b3b";
      g.beginPath(); g.arc(sx, sy, on ? 7 : 5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke();
      // a name only where it doesn't overlap one already drawn (all show when zoomed in, or picked)
      const w = g.measureText(p.name).width, box: LabelBox = { x0: sx + 8, y0: sy - 9, x1: sx + 12 + w, y1: sy + 9 };
      if (!on && taken.some(t => box.x0 < t.x1 && box.x1 > t.x0 && box.y0 < t.y1 && box.y1 > t.y0)) return;
      taken.push(box);
      g.lineWidth = 3.5; g.strokeStyle = "rgba(20,15,8,0.7)";
      g.strokeText(p.name, sx + 10, sy);
      g.fillStyle = "#fff";
      g.fillText(p.name, sx + 10, sy);
    });
    this.opts.labels?.(g, (x, z) => this.toScreen(x, z), this.scale, view, taken);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // where you're going
    if (this.dest) {
      const [dx, dy] = this.toScreen(this.dest.x, this.dest.z);
      g.fillStyle = "rgb(255,214,120)"; g.strokeStyle = "rgba(30,30,30,0.75)"; g.lineWidth = 2;
      g.beginPath(); g.arc(dx, dy, 7, 0, Math.PI * 2); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(dx, dy - 7); g.lineTo(dx, dy - 22); g.stroke();
    }
    // you
    g.save();
    g.translate(yx, yy);
    g.rotate(Math.PI - this.you.heading);
    g.fillStyle = "#2f7df6"; g.strokeStyle = "#fff"; g.lineWidth = 2; g.lineJoin = "round";
    g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath(); g.fill(); g.stroke();
    g.restore();
    // scale bar: a round length, at least 60 pixels long
    const metres = [50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000].find(m => m / this.scale >= 60) ?? 25000, bar = metres / this.scale;
    const say = (m: number) => (m >= 1000 ? `${m / 1000} km` : `${m} m`);
    const label = this.opts.scaleLabel ? this.opts.scaleLabel(say(metres)) : `${say(metres)} in the game (${say(metres * i.shrink)} in Kuwait)`;
    g.fillStyle = "rgba(0,0,0,0.35)";
    g.fillRect(18, H - 46, bar + 4, 8);
    g.fillStyle = "rgba(255,255,255,0.95)";
    g.fillRect(20, H - 44, bar, 4);
    g.font = "600 12px system-ui, sans-serif";
    g.lineWidth = 3; g.strokeStyle = "rgba(0,0,0,0.5)";
    g.strokeText(label, 20, H - 56);
    g.fillText(label, 20, H - 56);
    // the credit
    if (this.opts.credit) {
      g.font = "500 11px system-ui, sans-serif";
      const w = g.measureText(this.opts.credit).width;
      g.fillStyle = "rgba(255,255,255,0.72)";
      g.beginPath(); g.roundRect(W - w - 16, H - 22, w + 10, 17, 4); g.fill();
      g.fillStyle = "#333"; g.textBaseline = "middle";
      g.fillText(this.opts.credit, W - w - 11, H - 13);
    }
    this.drawChrome(g);
  }

  /** The way to where you're going: along the roads a blue line edged white, over the roads and under the names; as the crow flies, dashed, where no roads join. */
  private drawWay(g: CanvasRenderingContext2D, W: number, H: number, dpr: number): void {
    const d = this.dest;
    if (!d) return;
    g.save();
    g.lineCap = g.lineJoin = "round";
    if (this.way) {
      this.worldTransform(g, W, H, dpr);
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
   * Over everything else: a ring round what's picked and a tick towards its card, the crosshair
   * (a controller's or the keys': in the middle, leaning onto a mark it's near), and round it, or
   * round what's picked, the ring that fills while going there is held. The card's put beside its
   * place.
   */
  private drawChrome(g: CanvasRenderingContext2D): void {
    const dpr = devicePixelRatio, W = this.canvas.width / dpr, H = this.canvas.height / dpr, s = this.subject();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineCap = "round";
    // (each line twice: dark under white, to read on sand and on sea)
    const twice = (path: () => void, w: number) => {
      g.strokeStyle = "rgba(15,22,30,0.6)"; g.lineWidth = w + 2.2; path(); g.stroke();
      g.strokeStyle = "#fff"; g.lineWidth = w; path(); g.stroke();
    };
    let hx = W / 2 + this.lean.x, hy = H / 2 + this.lean.y;
    if (s) {
      const [sx, sy] = this.toScreen(s.x, s.z), [w] = this.cardSize, side = sx + 24 + w <= W - 8 ? 1 : -1;
      twice(() => { g.beginPath(); g.arc(sx, sy, 12, 0, Math.PI * 2); if (!this.touchUi) { g.moveTo(sx + 12 * side, sy); g.lineTo(sx + 23 * side, sy); } }, 1.8);
      if (!this.cross) { hx = sx; hy = sy; }
    }
    if (this.cross) {
      twice(() => { g.beginPath(); for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { g.moveTo(hx + ux * 6, hy + uy * 6); g.lineTo(hx + ux * 15, hy + uy * 15); } }, 2);
      g.fillStyle = "#fff"; g.strokeStyle = "rgba(15,22,30,0.6)"; g.lineWidth = 1.1;
      g.beginPath(); g.arc(hx, hy, 1.8, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    if (this.held > 0 && (this.cross || s)) {
      g.strokeStyle = "rgba(15,22,30,0.45)"; g.lineWidth = 6.5;
      g.beginPath(); g.arc(hx, hy, 21, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = "#ffd678"; g.lineWidth = 4;
      g.beginPath(); g.arc(hx, hy, 21, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, this.held / HOLD)); g.stroke();
    }
    g.lineCap = "butt";
    this.placeCard(W, H);
  }

  /**
   * The place names in view at this zoom, most important first, each where it overlaps none drawn
   * already (`taken`; theirs are added): the English over the Arabic, dark with a white halo, the
   * governorates spaced capitals, the landmarks beside a dot of their kind's colour.
   */
  private drawNames(g: Ctx, W: number, H: number, taken: LabelBox[]): void {
    const cands: { n: { p: PlaceName; w: number; h: number }; sx: number; sy: number }[] = [], boxes: LabelBox[] = [];
    for (const n of this.names) {
      if (!mapShows(n.p.tier, this.scale)) continue;
      const [sx, sy] = this.toScreen(n.p.x, n.p.z);
      if (sx < -n.w || sx > W + n.w || sy < -n.h || sy > H + n.h) continue;
      const x0 = n.p.dot ? sx - 5 : sx - n.w / 2;
      cands.push({ n, sx, sy });
      boxes.push({ x0, y0: sy - n.h / 2, x1: x0 + n.w, y1: sy + n.h / 2 });
    }
    const keep = declutter(boxes, 3, Infinity, taken);
    this.hits = [];
    g.textBaseline = "middle";
    g.lineJoin = "round";
    for (const k of keep) {
      const { n, sx, sy } = cands[k]!, p = n.p, st = NAME_STYLE[p.tier], box = boxes[k]!;
      taken.push(box);
      this.hits.push({ box, p });
      const top = p.en || p.ar, sub = p.en ? p.ar : "";
      const lineH = st.en * 1.15, y1 = sub ? sy - (st.ar * 1.15 + 2) / 2 : sy, x = p.dot ? sx + 7 : sx;
      g.textAlign = p.dot ? "left" : "center";
      if (p.dot) {
        g.fillStyle = p.dot; g.strokeStyle = "#fff"; g.lineWidth = 1.6;
        g.beginPath(); g.arc(sx, y1, 4, 0, Math.PI * 2); g.fill(); g.stroke();
      }
      const text = (t: string, y: number, font: string, colour: string, spacing: string) => {
        g.font = font;
        g.letterSpacing = spacing;
        g.direction = isArabic(t) ? "rtl" : "ltr";
        // (left and centre are the page's, not the line's: an Arabic line sits where an English one would)
        const tx = x;
        g.lineWidth = 3.2; g.strokeStyle = "rgba(255,255,255,0.92)";
        g.strokeText(t, tx, y);
        g.fillStyle = colour;
        g.fillText(t, tx, y);
      };
      text(p.tier === 0 ? top.toUpperCase() : top, y1, `${st.weight} ${st.en}px ${NAME_FONT}`, p.dot ?? st.colour, p.tier === 0 ? "2px" : "0px");
      if (sub) text(sub, y1 + lineH / 2 + st.ar * 0.575 + 2, `500 ${st.ar}px ${NAME_FONT}`, st.colour, "0px");
    }
    g.direction = "ltr";
    g.letterSpacing = "0px";
    g.textAlign = "start";
  }
}
