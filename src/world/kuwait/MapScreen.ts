import type { KuwaitMap, Place } from "./KuwaitMap";
import { declutter, isArabic, mapShows, type LabelBox, type PlaceName, type Tier } from "../real/places";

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
    const picked = i.places[this.pick];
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
    this.list.querySelectorAll("button").forEach((b, k) => b.classList.toggle("on", k === this.pick));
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
