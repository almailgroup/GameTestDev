import type { KuwaitMap, Place } from "./KuwaitMap";

/**
 * The map screen (Tab, or the controller's View button): Kuwait and its neighbours drawn from the
 * game's own map (desert shaded by its rises, the sea by its depth), with the borders, the marked
 * places and where you are. Drag to move it, scroll to zoom; click a mark (or the list), or anywhere on
 * land, to make it where you're going (the mini map then shows the way) or to go there at once. On a
 * controller, the D-pad picks a place, A goes there and X makes it where you're going.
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
  overlay?: (g: CanvasRenderingContext2D, toScreen: (x: number, z: number) => [number, number], scale: number) => void;
  /** the scale bar's words for a length */
  scaleLabel?: (length: string) => string;
}

export class MapScreen {
  private readonly el: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly list: HTMLDivElement;
  private readonly note: HTMLDivElement;
  private readonly picture: CanvasImageSource;
  /** Kuwait City's own ground, drawn finer over its square (in the same colours, so no edge shows) */
  private readonly detail: { map: KuwaitMap; picture: CanvasImageSource | null } | null;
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
    this.picture = this.paint(map, opts.resolution ?? 2048);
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
    this.canvas.addEventListener("pointerdown", e => { if (e.button !== 0) return; this.drag = { x: e.clientX, y: e.clientY, moved: false }; this.canvas.setPointerCapture(e.pointerId); });
    this.canvas.addEventListener("pointermove", e => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) this.drag.moved = true;
      if (!this.drag.moved) return;
      this.cx -= dx * this.scale; this.cz -= dy * this.scale;
      this.drag.x = e.clientX; this.drag.y = e.clientY;
      this.draw();
    });
    this.canvas.addEventListener("pointerup", e => {
      const d = this.drag;
      this.drag = null;
      if (d && !d.moved) this.click(e.offsetX, e.offsetY);
    });
    this.canvas.addEventListener("pointercancel", () => { this.drag = null; });
    this.canvas.addEventListener("wheel", e => {
      e.preventDefault();
      const [wx, wz] = this.toWorld(e.offsetX, e.offsetY);
      this.scale = Math.min(this.opts.maxScale ?? MAX_SCALE, Math.max(0.6, this.scale * Math.exp(e.deltaY * 0.0015)));
      const [ax, az] = this.toWorld(e.offsetX, e.offsetY);
      this.cx += wx - ax; this.cz += wz - az;
      this.draw();
    }, { passive: false });
    window.addEventListener("resize", () => this.open && this.draw());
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
    // a mark first
    for (const p of this.map.info.places) {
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
   */
  private paint(m: KuwaitMap, W: number): HTMLCanvasElement {
    const { x0, z0, sea } = m.info;
    const px = m.size / W;
    const c = document.createElement("canvas");
    c.width = c.height = W;
    const g = c.getContext("2d")!;
    const img = g.createImageData(W, W);
    const mix = (a: number[], b: number[], t: number) => a.map((v, k) => v + (b[k]! - v) * t);
    const ss = (a: number, b: number, t: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = x0 + (i + 0.5) * px, z = z0 + (j + 0.5) * px;
      const d = m.coastAt(x, z), h = m.heightAt(x, z);
      // land: sand, lit by its slope, paler on the beach; greyer over the borders
      const e = 6;
      // (the slope within the map's own square: the city's picture is drawn into the country's, and its edge mustn't read as a slope)
      const xa = Math.max(x0, x - e), xb = Math.min(x0 + m.size, x + e), za = Math.max(z0, z - e), zb = Math.min(z0 + m.size, z + e);
      const sx = (m.heightAt(xb, z) - m.heightAt(xa, z)) / (xb - xa), sz = (m.heightAt(x, zb) - m.heightAt(x, za)) / (zb - za);
      const light = Math.max(-1, Math.min(1, (sx + sz) * -9));
      let land = [222, 196, 150];
      land = mix(land, [205, 176, 128], ss(0, 9, h));
      land = land.map(v => v * (1 + 0.14 * light));
      if (d < 30) land = mix(land, [238, 222, 186], 0.6 * (1 - d / 30));
      if (m.abroadAt(x, z)) land = mix(land, [196, 186, 168], 0.45);
      // sea: shallows to deep
      const depth = Math.max(0, sea - h);
      let water = mix([92, 190, 190], [30, 122, 158], ss(0.2, 4, depth));
      water = mix(water, [22, 70, 118], ss(4, 17, depth));
      // a smooth coast: blend over about a pixel either side of where the distance crosses zero
      const t = ss(-px, px, d);
      const col = mix(water, land, t);
      const o = (j * W + i) * 4;
      img.data[o] = col[0]!; img.data[o + 1] = col[1]!; img.data[o + 2] = col[2]!; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  /** abroad: land the physics walls off (its solid is well above its ground), not the sea */
  private findAbroad(): void {
    const { n } = this.map.info;
    this.abroad = new Uint8Array(n * n);
    for (let k = 0; k < n * n; k++) if (this.map.solidAbove[k] && this.map.coast[k]! > 0) this.abroad[k] = 1;
  }

  draw(): void {
    const cv = this.canvas, dpr = devicePixelRatio;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // (round the picture: the Gulf's deep blue)
    g.fillStyle = "rgb(22,70,118)";
    g.fillRect(0, 0, W, H);
    const i = this.map.info, size = this.map.size;
    const [ax, ay] = this.toScreen(i.x0, i.z0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(this.picture, ax, ay, size / this.scale, size / this.scale);
    if (this.detail) {
      const m = this.detail.map, [dx, dy] = this.toScreen(m.info.x0, m.info.z0);
      g.drawImage(this.detail.picture ??= this.paint(m, 1024), dx, dy, m.size / this.scale, m.size / this.scale);
    }
    // the land borders: a soft dark line under a dashed white one
    const line = (pts: [number, number][]) => { g.beginPath(); pts.forEach(([x, z], k) => { const [sx, sy] = this.toScreen(x, z); if (k) g.lineTo(sx, sy); else g.moveTo(sx, sy); }); g.stroke(); };
    g.lineJoin = "round";
    g.strokeStyle = "rgba(40,25,10,0.45)"; g.lineWidth = 3.5;
    for (const b of i.borders) line(b);
    g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 1.4; g.setLineDash([7, 5]);
    for (const b of i.borders) line(b);
    g.setLineDash([]);
    this.opts.overlay?.(g, (x, z) => this.toScreen(x, z), this.scale);
    // country and sea names
    g.textAlign = "center"; g.textBaseline = "middle";
    for (const l of i.labels) {
      const [sx, sy] = this.toScreen(l.x, l.z);
      const sea = l.name === "Arabian Gulf";
      g.font = sea ? "italic 500 16px Georgia, serif" : `700 ${l.name === "KUWAIT" ? 20 : 16}px system-ui, sans-serif`;
      (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = sea ? "1px" : "5px";
      g.lineWidth = 3; g.strokeStyle = sea ? "rgba(5,30,60,0.55)" : "rgba(60,40,15,0.5)";
      g.strokeText(l.name, sx, sy);
      g.fillStyle = sea ? "rgba(200,225,245,0.95)" : "rgba(255,250,240,0.95)";
      g.fillText(l.name, sx, sy);
    }
    (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
    g.textAlign = "start";
    // places
    g.font = "600 13px system-ui, sans-serif";
    g.textBaseline = "middle";
    // (names keep clear of every mark, not only of other names)
    const taken: [number, number, number, number][] = i.places.map(p => { const [x, y] = this.toScreen(p.x, p.z); return [x - 7, y - 7, x + 7, y + 7]; });
    i.places.forEach((p, k) => {
      const [sx, sy] = this.toScreen(p.x, p.z);
      const on = k === this.pick;
      g.fillStyle = p.name === "Kuwait City" ? "#e86a33" : "#d23b3b";
      g.beginPath(); g.arc(sx, sy, on ? 7 : 5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke();
      // a name only where it doesn't overlap one already drawn (all show when zoomed in, or picked)
      const w = g.measureText(p.name).width, box: [number, number, number, number] = [sx + 8, sy - 9, sx + 12 + w, sy + 9];
      if (!on && taken.some(t => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) return;
      taken.push(box);
      g.lineWidth = 3.5; g.strokeStyle = "rgba(20,15,8,0.7)";
      g.strokeText(p.name, sx + 10, sy);
      g.fillStyle = "#fff";
      g.fillText(p.name, sx + 10, sy);
    });
    // where you're going
    if (this.dest) {
      const [dx, dy] = this.toScreen(this.dest.x, this.dest.z);
      g.fillStyle = "rgb(255,214,120)"; g.strokeStyle = "rgba(30,30,30,0.75)"; g.lineWidth = 2;
      g.beginPath(); g.arc(dx, dy, 7, 0, Math.PI * 2); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(dx, dy - 7); g.lineTo(dx, dy - 22); g.stroke();
    }
    // you
    const [yx, yy] = this.toScreen(this.you.x, this.you.z);
    g.save();
    g.translate(yx, yy);
    g.rotate(Math.PI - this.you.heading);
    g.fillStyle = "#2f7df6"; g.strokeStyle = "#fff"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath(); g.fill(); g.stroke();
    g.restore();
    // scale bar: a round length, at least 60 pixels long
    const metres = [100, 250, 500, 1000, 2500, 5000, 10000, 25000].find(m => m / this.scale >= 60) ?? 25000, bar = metres / this.scale;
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
    this.list.querySelectorAll("button").forEach((b, k) => b.classList.toggle("on", k === this.pick));
  }
}
