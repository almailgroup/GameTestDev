import * as THREE from "three";

/**
 * Everything written or drawn on the flight deck's panels that doesn't change: names over switches, scales, frames, the small
 * screens' pages, all on one picture, and the flat pieces that carry it in one shape. Our own work: plain system names,
 * nobody's mark. By day it's paint, lit as the panel round it; after dark whatever's bright in it is lit from behind.
 */
export type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
/** its middle, the way its writing runs, and the way up (unit) */
export interface Spot { at: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3 }
const SIDE = 1024;

export class Legends {
  readonly canvas = document.createElement("canvas");
  readonly texture: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private readonly free: { x: number; y: number; w: number; h: number }[] = [{ x: 0, y: 0, w: SIDE, h: SIDE }];
  private readonly had = new Map<string, readonly [number, number, number, number]>();
  private readonly pos: number[] = []; private readonly uv: number[] = []; private readonly nor: number[] = []; private readonly lit: number[] = [];

  /** `k`: the picture's size against 1024 (a phone's is half) */
  constructor(k = 1) {
    this.canvas.width = this.canvas.height = SIDE * k; this.g = this.canvas.getContext("2d")!; this.g.scale(k, k);
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 8;
  }
  /** room for a piece on the picture: the free corner it fits most closely */
  private room(w: number, h: number): readonly [number, number] {
    let best = -1, least = Infinity; this.free.forEach((f, i) => { const s = Math.min(f.w - w, f.h - h); if (f.w >= w && f.h >= h && s < least) { least = s; best = i; } });
    if (best < 0) throw new Error(`no room on the panels' picture for ${w} × ${h}`);
    const f = this.free.splice(best, 1)[0]!, across = f.w - w < f.h - h;
    this.free.push(across ? { x: f.x + w, y: f.y, w: f.w - w, h } : { x: f.x + w, y: f.y, w: f.w - w, h: f.h }, across ? { x: f.x, y: f.y + h, w: f.w, h: f.h - h } : { x: f.x, y: f.y + h, w, h: f.h - h });
    return [f.x, f.y];
  }
  /** A piece `w` × `h` m at `s`, `fine` px a metre, drawn by `draw` (once for each `key`); `lit` 1: a screen, bright by itself; 0: paint. */
  put(key: string, w: number, h: number, fine: number, s: Spot, draw: Draw, lit: 0 | 1 = 0): void {
    let r = this.had.get(key);
    if (!r) {
      const W = Math.ceil(w * fine), H = Math.ceil(h * fine), [x, y] = this.room(W + 4, H + 4), g = this.g; r = [x + 2, y + 2, W, H]; this.had.set(key, r);
      g.save(); g.translate(x + 2, y + 2); g.beginPath(); g.rect(-2, -2, W + 4, H + 4); g.clip(); g.textAlign = "center"; g.textBaseline = "middle"; draw(g, W, H); g.restore();
    }
    const n = new THREE.Vector3().crossVectors(s.right, s.up);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) {
      this.pos.push(s.at.x + s.right.x * a * w / 2 + s.up.x * b * h / 2, s.at.y + s.right.y * a * w / 2 + s.up.y * b * h / 2, s.at.z + s.right.z * a * w / 2 + s.up.z * b * h / 2);
      this.uv.push((r[0] + (a + 1) / 2 * r[2]) / SIDE, 1 - (r[1] + (1 - b) / 2 * r[3]) / SIDE); this.nor.push(n.x, n.y, n.z); this.lit.push(lit);
    }
  }
  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute("aLit", new THREE.Float32BufferAttribute(this.lit, 1));
    this.texture.needsUpdate = true; return g;
  }
}
/** lettering as on a panel */
export const letters = (px: number, w = 600): string => `${w} ${px}px "Segoe UI", Roboto, Arial, sans-serif`;
