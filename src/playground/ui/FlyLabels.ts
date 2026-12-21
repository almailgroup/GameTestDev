import * as THREE from "three";
import { declutter, flyAlpha, type LabelBox, type PlaceName, type Tier } from "../../world/real/places";

/**
 * The place names floating over the ground in hover mode, as on a web map's 3D view: the cities
 * bigger and bolder, the suburbs and areas smaller, the landmarks with a dot of their kind's colour,
 * each in English with its Arabic name under it where it has one. Written as HTML over the game's
 * canvas (the browser's own text: the Arabic joined and right to left as it should be), each name
 * kept at its place's point projected through the camera every frame.
 *
 * Which show (world/real/places.ts): the governorates only from high up, the cities from anywhere,
 * the towns further the higher you are, the suburbs and landmarks lower down, faded towards the
 * edge of their reach; then, most important first, a name only where it overlaps none already
 * shown. A name that's showing keeps its place before one that isn't, so they don't flicker as you
 * fly, and each fades in and out. Nothing behind the camera, nothing cut off at the screen's edge;
 * at most `max` at once (fewer on a phone).
 */

/** each tier's text: the English and the Arabic sizes, px, and how far over the ground it floats, m */
const STYLE: Record<Tier, { en: number; ar: number; weight: number; lift: number }> = {
  0: { en: 15, ar: 13, weight: 600, lift: 0 },
  1: { en: 22, ar: 17, weight: 800, lift: 150 },
  2: { en: 18, ar: 15, weight: 700, lift: 90 },
  3: { en: 15, ar: 13, weight: 600, lift: 50 },
  4: { en: 13, ar: 12, weight: 600, lift: 30 },
  5: { en: 13, ar: 12, weight: 600, lift: 25 },
};
const FONT = `system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Arabic", "Geeza Pro", Tahoma, sans-serif`;

interface Item {
  p: PlaceName;
  /** the point it floats at */
  at: THREE.Vector3;
  el: HTMLDivElement | null;
  w: number;
  h: number;
  alpha: number;
  /** on the screen this frame (px) */
  sx: number;
  sy: number;
  inFront: boolean;
}

export class FlyLabels {
  readonly el: HTMLDivElement;
  /** shown at all (L, in hover mode) */
  enabled = true;
  private readonly items: Item[];
  private readonly scale: number;
  private readonly max: number;
  private readonly v = new THREE.Vector3();
  private shown = false;

  constructor(stage: HTMLElement, places: readonly PlaceName[], groundAt: (x: number, z: number) => number, o: { mobile?: boolean; max?: number } = {}) {
    this.el = document.createElement("div");
    this.el.className = "flylabels";
    stage.appendChild(this.el);
    this.scale = o.mobile ? 0.86 : 1;
    this.max = o.max ?? (o.mobile ? 22 : 48);
    const g = document.createElement("canvas").getContext("2d")!;
    const width = (t: string, px: number, wt: number) => { g.font = `${wt} ${px}px ${FONT}`; return g.measureText(t).width; };
    this.items = places.map(p => {
      const s = STYLE[p.tier], k = this.scale;
      const top = p.en || p.ar, sub = p.en ? p.ar : "";
      let w = width(p.tier === 0 ? top.toUpperCase() : top, s.en * k, s.weight) * (p.tier === 0 ? 1.12 : 1);
      if (sub) w = Math.max(w, width(sub, s.ar * k, 500));
      if (p.dot) w += 14 * k;
      const h = (s.en + (sub ? s.ar + 2 : 0)) * k * 1.2;
      const y = Math.max(0, groundAt(p.x, p.z)) + (p.tier === 5 ? (p.height ?? 10) + s.lift : s.lift);
      return { p, at: new THREE.Vector3(p.x, y, p.z), el: null, w: w + 6, h: h + 2, alpha: 0, sx: 0, sy: 0, inFront: false };
    });
  }

  private make(it: Item): HTMLDivElement {
    const p = it.p, d = document.createElement("div");
    d.className = `flylabel fl${p.tier}${this.scale < 1 ? " small" : ""}`;
    if (p.dot) {
      const i = document.createElement("i");
      i.style.background = p.dot;
      d.appendChild(i);
    }
    const t = document.createElement("div");
    const b = document.createElement("b");
    b.textContent = p.en || p.ar;
    if (!p.en) { b.lang = "ar"; b.dir = "rtl"; }
    t.appendChild(b);
    if (p.en && p.ar) {
      const s = document.createElement("span");
      s.lang = "ar"; s.dir = "rtl";
      s.textContent = p.ar;
      t.appendChild(s);
    }
    d.appendChild(t);
    this.el.appendChild(d);
    return d;
  }

  /** each frame, after the camera's placed: `active` while flying */
  update(camera: THREE.PerspectiveCamera, dt: number, active: boolean, groundY: number): void {
    const on = active && this.enabled;
    if (!on) {
      if (this.shown) { for (const it of this.items) { it.alpha = 0; if (it.el) it.el.style.display = "none"; } this.shown = false; }
      return;
    }
    this.shown = true;
    camera.updateMatrixWorld();
    const W = this.el.clientWidth || window.innerWidth, H = this.el.clientHeight || window.innerHeight;
    const cx = camera.position.x, cz = camera.position.z, alt = Math.max(0, camera.position.y - groundY);
    const view = camera.matrixWorldInverse, proj = camera.projectionMatrix;
    // the names that could show, where they'd be
    const cands: { it: Item; want: number; d: number }[] = [];
    for (const it of this.items) {
      it.inFront = false;
      const d = Math.hypot(it.p.x - cx, it.p.z - cz);
      const want = flyAlpha(it.p.tier, d, alt, it.p.height);
      if (want <= 0.02 && it.alpha <= 0.01) continue;
      const v = this.v.copy(it.at).applyMatrix4(view);
      if (v.z > -1) continue;
      v.applyMatrix4(proj);
      const sx = (v.x + 1) / 2 * W, sy = (1 - v.y) / 2 * H;
      if (sx < -it.w || sx > W + it.w || sy < -it.h || sy > H + it.h) continue;
      it.sx = sx; it.sy = sy; it.inFront = true;
      // (only a name wholly on the screen comes in: one going off the edge fades where it is, not cut in half)
      const x0 = it.p.dot ? sx - 7 * this.scale : sx - it.w / 2;
      if (want > 0.02 && x0 >= 2 && x0 + it.w <= W - 2 && sy - it.h / 2 >= 2 && sy + it.h / 2 <= H - 2) cands.push({ it, want, d });
    }
    // most important first; of a tier, the ones showing before the ones that aren't (no flicker), then the nearer
    cands.sort((a, b) => a.it.p.tier - b.it.p.tier || Number(b.it.alpha > 0.35) - Number(a.it.alpha > 0.35) || a.d - b.d);
    const boxes: LabelBox[] = cands.map(({ it }) => {
      const x0 = it.p.dot ? it.sx - 7 * this.scale : it.sx - it.w / 2;
      return { x0, y0: it.sy - it.h / 2, x1: x0 + it.w, y1: it.sy + it.h / 2 };
    });
    const keep = new Set(declutter(boxes, 6, this.max).map(i => cands[i]!.it));
    const target = new Map(cands.map(c => [c.it, keep.has(c.it) ? c.want : 0]));
    const ease = 1 - Math.exp(-dt * 7);
    for (const it of this.items) {
      const t = it.inFront ? target.get(it) ?? 0 : 0;
      it.alpha = it.inFront ? it.alpha + (t - it.alpha) * ease : 0;
      if (it.alpha < 0.01) {
        it.alpha = 0;
        if (it.el && it.el.style.display !== "none") it.el.style.display = "none";
        continue;
      }
      const el = it.el ??= this.make(it);
      if (el.style.display === "none") el.style.display = "";
      el.style.opacity = it.alpha.toFixed(3);
      el.style.transform = `translate3d(${it.sx.toFixed(1)}px, ${it.sy.toFixed(1)}px, 0)`;
    }
  }

  /** how many show now */
  get count(): number { return this.items.reduce((n, it) => n + (it.alpha > 0 ? 1 : 0), 0); }
}
