/**
 * The picture a speed camera takes of you: the scene drawn once more, small, from the camera's place
 * through a long lens, as the flash goes off; read back without waiting for it, made black and white a few
 * rows a frame, captioned, and slid in at the side of the view for a few seconds with what it'll cost.
 */
import * as THREE from "three";
import type { WatchingCamera } from "./cameras";

export interface Caught {
  camera: WatchingCamera;
  /** how fast, km/h */
  speed: number;
  /** the fine for it, and the visit's so far with it, KD */
  fine: number;
  count: number;
  total: number;
  /** the car: its middle, how long it is, its plate */
  car: { x: number; y: number; z: number; length: number; plate: string };
  /** the hour (0 … 24) */
  hour: number;
}

const W = 512, H = 320;
/** the card's time on screen, s */
const STAY = 7;

/** "17:04:31" */
export const clock = (hour: number): string => {
  const s = Math.floor(((hour % 24) + 24) % 24 * 3600), two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
};

export class CameraPicture {
  private readonly lens = new THREE.PerspectiveCamera(20, W / H, 0.5, 320);
  private target: THREE.WebGLRenderTarget | null = null;
  private busy: { c: Caught; px: Uint8Array; got: boolean; row: number; image: ImageData | null } | null = null;
  private readonly el = document.createElement("div");
  private readonly canvas = document.createElement("canvas");
  private readonly text = document.createElement("div");
  private left = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, stage: HTMLElement) {
    this.el.className = "camera-shot";
    this.el.setAttribute("role", "status");
    this.el.hidden = true;
    this.canvas.width = W; this.canvas.height = H;
    this.el.append(this.canvas, this.text);
    stage.append(this.el);
  }

  /** Take it (the scene's as it stood last frame: nothing's worked out anew). One at a time. */
  take(c: Caught, from: THREE.Vector3): void {
    if (this.busy) return;
    const { renderer, scene, lens } = this;
    if (!this.target) {
      const t = this.target = new THREE.WebGLRenderTarget(W, H, { depthBuffer: true, stencilBuffer: false, generateMipmaps: false });
      // (drawn into as the canvas is, so no shader's made again for it: engine/core/pipeline.ts says how)
      (t as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
      t.texture.colorSpace = THREE.SRGBColorSpace;
      t.texture.internalFormat = "RGBA8";
    }
    lens.position.copy(from);
    const d = Math.hypot(c.car.x - from.x, c.car.z - from.z);
    lens.fov = THREE.MathUtils.radToDeg(2 * Math.atan(c.car.length * 0.44 / Math.max(6, d)));
    lens.lookAt(c.car.x, c.car.y + 0.85, c.car.z);
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld(true);
    const was = renderer.getRenderTarget(), auto = scene.matrixWorldAutoUpdate, shadows = renderer.shadowMap.autoUpdate, due = renderer.shadowMap.needsUpdate;
    scene.matrixWorldAutoUpdate = false;
    renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, lens);
    renderer.setRenderTarget(was);
    scene.matrixWorldAutoUpdate = auto;
    renderer.shadowMap.autoUpdate = shadows;
    renderer.shadowMap.needsUpdate = due;
    const b: NonNullable<CameraPicture["busy"]> = this.busy = { c, px: new Uint8Array(W * H * 4), got: false, row: 0, image: null };
    renderer.readRenderTargetPixelsAsync(this.target, 0, 0, W, H, b.px).then(() => { b.got = true; }, () => { if (this.busy === b) this.busy = null; });
  }

  /** once a frame: the picture made up a little at a time; the card away when its time's up (or `away`: something's over the game) */
  update(dt: number, away: boolean): void {
    if (this.left > 0) {
      this.left -= dt;
      if (away) this.left = Math.min(this.left, 0.01);
      if (this.left <= 0) this.el.classList.remove("in");
    }
    const b = this.busy;
    if (!b?.got) return;
    const g = this.canvas.getContext("2d");
    if (!g) { this.busy = null; return; }
    b.image ??= g.createImageData(W, H);
    grade(b.px, b.image.data, W, H, b.row, b.row += 64);
    if (b.row < H) return;
    g.putImageData(b.image, 0, 0);
    this.busy = null;
    this.caption(g, b.c);
    this.show(b.c);
  }

  /** the line the camera prints on it */
  private caption(g: CanvasRenderingContext2D, c: Caught): void {
    g.fillStyle = "#000"; g.fillRect(0, H - 40, W, 40);
    g.fillStyle = "#e9ecea"; g.textBaseline = "middle"; g.textAlign = "left";
    g.font = "600 21px ui-monospace, Menlo, Consolas, monospace";
    g.fillText(`${clock(c.hour)}  ${c.speed} km/h`, 12, H - 19);
    g.textAlign = "right";
    g.fillText(`LIMIT ${c.camera.limit}  #${String(c.camera.id % 10000).padStart(4, "0")}`, W - 12, H - 19);
    // (the box round the car the radar held on to)
    g.strokeStyle = "rgb(255 255 255 / 0.75)"; g.lineWidth = 2;
    const x = W * 0.2, y = H * 0.16, w = W * 0.6, h = H * 0.62, k = 20;
    g.beginPath();
    for (const [a, q, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]] as const) { g.moveTo(a + sx * k, q); g.lineTo(a, q); g.lineTo(a, q + sy * k); }
    g.stroke();
  }

  private show(c: Caught): void {
    const row = (cls: string, ...parts: (string | HTMLElement)[]) => { const d = document.createElement("div"); d.className = cls; d.append(...parts); return d; };
    const bold = (t: string) => { const b = document.createElement("b"); b.textContent = t; return b; };
    const { road } = c.camera, ar = document.createElement("span");
    ar.lang = "ar"; ar.dir = "rtl"; ar.textContent = road.ar;
    const both = document.createElement("span");
    both.className = "shot-both";
    both.append(" · ", ar);
    this.text.replaceChildren(
      row("shot-top", bold(`${c.speed} km/h`), ` in a ${c.camera.limit}`, row("shot-fine", `KD ${c.fine}`)),
      row("shot-where", road.en || (road.ar ? "" : "Speed camera"), ...(!road.ar ? [] : road.en ? [both] : [ar.cloneNode(true) as HTMLElement])),
      row("shot-sum", `Plate ${c.car.plate}`, c.count > 1 ? ` · ${c.count} fines this visit, KD ${c.total}` : " · first fine this visit"),
    );
    this.el.hidden = false;
    void this.el.offsetWidth;
    this.el.classList.add("in");
    this.left = STAY;
  }
}

/** some rows of a picture read back (its foot first) made black and white, as such a camera's is: hard, a little grainy, its corners darker */
export function grade(from: Uint8Array, to: Uint8ClampedArray, w: number, h: number, r0: number, r1: number): void {
  for (let y = r0; y < Math.min(h, r1); y++) {
    const v = y / h - 0.5;
    for (let x = 0; x < w; x++) {
      const a = ((h - 1 - y) * w + x) * 4, b = (y * w + x) * 4, u = x / w - 0.5;
      let l = (from[a]! * 0.35 + from[a + 1]! * 0.52 + from[a + 2]! * 0.13) / 255;
      l = l * l * (3 - 2 * l) * 0.55 + l * 0.52 + 0.015;
      l *= 1.06 - 0.75 * (u * u + v * v);
      const n = (((x * 73856093) ^ (y * 19349663)) >>> 7 & 31) / 31 - 0.5;
      l = l * 255 + n * 12 - (y & 1 ? 4 : 0);
      to[b] = l * 0.98; to[b + 1] = l; to[b + 2] = l * 0.99; to[b + 3] = 255;
    }
  }
}
