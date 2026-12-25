import * as THREE from "three";
import { Pic } from "./screen/brush";

/** A photo taken with the phone: small for the lists, and whole (packed, and unpacked only while it's looked at). */
export class Photo {
  readonly small = new Pic();
  readonly whole = new Pic();
  private packed: Blob | null = null;
  constructor(private canvas: HTMLCanvasElement) {
    this.small.ratio = this.whole.ratio = canvas.width / canvas.height;
    const c = document.createElement("canvas"), k = Math.min(1, 240 / canvas.width);
    c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k);
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(canvas, 0, 0, c.width, c.height);
    dress(this.small, c);
    canvas.toBlob?.(b => { this.packed = b; }, "image/jpeg", 0.9);
  }
  /** It's looked at: unpacked if it has to be; `then`: it's ready. */
  open(then: () => void): void {
    if (this.whole.ready) return;
    if (!this.packed) { dress(this.whole, this.canvas); then(); return; }
    void createImageBitmap(this.packed, { imageOrientation: "flipY" }).then(m => { dress(this.whole, m); then(); });
  }
  /** Not looked at any more. */
  close(): void { this.whole.dispose(); }
  /** the picture as a file, for whoever keeps it */
  get file(): Blob | null { return this.packed; }
  dispose(): void { this.small.dispose(); this.whole.dispose(); this.packed = null; }
}
function dress(p: Pic, from: HTMLCanvasElement | ImageBitmap): void {
  const t = new THREE.Texture(from as HTMLCanvasElement);
  t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  if (typeof ImageBitmap !== "undefined" && from instanceof ImageBitmap) { t.flipY = false; t.onUpdate = () => { from.close(); t.onUpdate = null; }; }
  t.needsUpdate = true;
  p.texture = t; p.ratio = from.width / from.height; p.ready = true;
}
