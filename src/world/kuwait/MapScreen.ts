import type { KuwaitMap, Place } from "./KuwaitMap";

/**
 * The map screen (Tab, or the controller's View button): Kuwait from above, with the marked places
 * and where you are. Drag to move it, scroll to zoom, click a mark (or the list) to go there, or click
 * anywhere on land to go to that spot. On a controller, the D-pad picks a place and A goes there.
 */
export class MapScreen {
  private readonly el: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly list: HTMLDivElement;
  private readonly note: HTMLDivElement;
  private readonly picture: HTMLCanvasElement;
  open = false;
  /** the centre of the view (world x, z) and metres per screen pixel */
  private cx = 0;
  private cz = 0;
  private scale = 6;
  private drag: { x: number; y: number; moved: boolean } | null = null;
  private pick = 0;
  /** where you are and which way you face, for the arrow */
  you = { x: 0, z: 0, heading: 0 };

  constructor(stage: HTMLElement, private readonly map: KuwaitMap, private readonly go: (x: number, z: number, name: string) => void) {
    this.el = document.createElement("div");
    this.el.className = "mapscreen";
    this.el.innerHTML = `<canvas></canvas><div class="mapside"><h2>Kuwait</h2><div class="maplist"></div><p class="maphelp">Click a place or anywhere on land to go there · drag to move · scroll to zoom · Tab to close</p></div><div class="mapnote"></div>`;
    stage.appendChild(this.el);
    this.canvas = this.el.querySelector("canvas")!;
    this.list = this.el.querySelector(".maplist")!;
    this.note = this.el.querySelector(".mapnote")!;
    this.picture = this.paint();
    map.info.places.forEach((p, i) => {
      const b = document.createElement("button");
      b.textContent = p.name;
      if (p.note) b.title = p.note;
      b.onclick = () => this.goTo(p);
      b.onmouseenter = () => { this.pick = i; this.draw(); };
      this.list.appendChild(b);
    });
    this.canvas.addEventListener("pointerdown", e => { this.drag = { x: e.clientX, y: e.clientY, moved: false }; this.canvas.setPointerCapture(e.pointerId); });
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
    this.canvas.addEventListener("wheel", e => {
      e.preventDefault();
      const [wx, wz] = this.toWorld(e.offsetX, e.offsetY);
      this.scale = Math.min(14, Math.max(0.6, this.scale * Math.exp(e.deltaY * 0.0015)));
      const [ax, az] = this.toWorld(e.offsetX, e.offsetY);
      this.cx += wx - ax; this.cz += wz - az;
      this.draw();
    }, { passive: false });
    window.addEventListener("resize", () => this.open && this.draw());
  }

  toggle(): void {
    this.open = !this.open;
    this.el.classList.toggle("show", this.open);
    if (this.open) {
      // centred on you
      this.cx = this.you.x; this.cz = this.you.z;
      this.scale = Math.max(2.5, Math.min(14, 4800 / Math.max(300, this.canvas.clientHeight)));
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

  private goTo(p: Place): void {
    this.go(p.x, p.z, p.name);
    this.toggle();
  }

  private click(sx: number, sy: number): void {
    // a mark first
    for (const p of this.map.info.places) {
      const [px, py] = this.toScreen(p.x, p.z);
      if (Math.hypot(px - sx, py - sy) < 14) return this.goTo(p);
    }
    const [x, z] = this.toWorld(sx, sy);
    if (!this.landAt(x, z)) return this.say("You can't go there (sea, or over the border)");
    this.go(x, z, "the spot you picked");
    this.toggle();
  }

  /** in the country, on dry land */
  private landAt(x: number, z: number): boolean {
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

  /** the map's picture: sea by depth, the country's sand, the land over the border greyed */
  private paint(): HTMLCanvasElement {
    const { n, sea } = this.map.info;
    const m = this.map;
    const step = 2, w = n / step;
    const c = document.createElement("canvas");
    c.width = c.height = w;
    const g = c.getContext("2d")!;
    const img = g.createImageData(w, w);
    this.abroad = new Uint8Array(n * n);
    // abroad: land the physics walls off (its solid is well above its ground); worked out from the
    // map's own rule: outside the outline and nearer the land border than the coast
    const solid = this.map.solidAbove;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (solid?.[k] && m.coast[k]! > 0) this.abroad[k] = 1;
    }
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      const k = j * step * n + i * step, o = (j * w + i) * 4;
      const d = m.coast[k]!, h = m.height[k]!;
      let r: number, gg: number, b: number;
      if (d <= 0) {
        const depth = Math.min(1, (sea - h) / 14);
        r = 70 - 58 * depth; gg = 190 - 115 * depth; b = 190 - 60 * depth;
      } else {
        const lift = Math.min(1, Math.max(0, h / 10));
        r = 222 - 30 * lift; gg = 200 - 36 * lift; b = 152 - 30 * lift;
        if (d < 25) { r += 14; gg += 14; b += 14; }
        if (this.abroad[k]) { r = r * 0.62 + 40; gg = gg * 0.62 + 40; b = b * 0.62 + 40; }
      }
      img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  draw(): void {
    const cv = this.canvas, dpr = devicePixelRatio;
    const W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // (the open sea round the picture, the same blue as its deep water)
    g.fillStyle = "rgb(12,75,130)";
    g.fillRect(0, 0, W, H);
    const i = this.map.info, size = i.cell * (i.n - 1);
    const [ax, ay] = this.toScreen(i.x0, i.z0);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.picture, ax, ay, size / this.scale, size / this.scale);
    // the coast, drawn crisp
    g.strokeStyle = "rgba(255,255,255,0.55)";
    g.lineWidth = 1;
    for (const loop of i.coast) {
      g.beginPath();
      loop.forEach(([x, z], k) => { const [sx, sy] = this.toScreen(x, z); if (k) g.lineTo(sx, sy); else g.moveTo(sx, sy); });
      g.stroke();
    }
    // the land border, dashed
    g.strokeStyle = "rgba(120,40,40,0.8)";
    g.setLineDash([6, 4]);
    g.lineWidth = 1.5;
    g.beginPath();
    let last: [number, number] | null = null;
    for (const [x, z] of i.border) {
      const p = this.toScreen(x, z);
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) * this.scale < 700) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]);
      last = p;
    }
    g.stroke();
    g.setLineDash([]);
    // places
    g.font = "600 13px system-ui, sans-serif";
    g.textBaseline = "middle";
    const taken: [number, number, number, number][] = [];
    i.places.forEach((p, k) => {
      const [sx, sy] = this.toScreen(p.x, p.z);
      const on = k === this.pick;
      g.fillStyle = p.name === "Playground" ? "#e86a33" : "#1d2b36";
      g.beginPath(); g.arc(sx, sy, on ? 7 : 5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke();
      // a name only where it doesn't overlap one already drawn (all show when zoomed in, or picked)
      const w = g.measureText(p.name).width, box: [number, number, number, number] = [sx + 8, sy - 9, sx + 12 + w, sy + 9];
      if (!on && taken.some(t => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) return;
      taken.push(box);
      g.lineWidth = 3; g.strokeStyle = "rgba(255,255,255,0.85)";
      g.strokeText(p.name, sx + 10, sy);
      g.fillStyle = "#14202a";
      g.fillText(p.name, sx + 10, sy);
    });
    // you
    const [yx, yy] = this.toScreen(this.you.x, this.you.z);
    g.save();
    g.translate(yx, yy);
    g.rotate(Math.PI - this.you.heading);
    g.fillStyle = "#2f7df6"; g.strokeStyle = "#fff"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8); g.closePath(); g.fill(); g.stroke();
    g.restore();
    // scale bar
    const bar = 500 / this.scale;
    g.fillStyle = "rgba(255,255,255,0.9)";
    g.fillRect(20, H - 30, bar, 4);
    g.font = "12px system-ui, sans-serif";
    g.fillText(`500 m in the game (20 km in Kuwait)`, 20, H - 42);
    this.list.querySelectorAll("button").forEach((b, k) => b.classList.toggle("on", k === this.pick));
  }
}
