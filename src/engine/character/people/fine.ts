import * as THREE from "three";
import { fetchRetry } from "../../../world/real/fetchRetry";
import type { KitTextures } from "./kit";

/** Where the clothes' pictures are in the larger ones a computer has (header.fine): places in texels, x, y, wide, high, in
 * the kit's own picture (`from` texels) and then in that one (`size`), and how many planes the garment's own file has. */
export interface FineAbout {
  from: [number, number];
  size: [number, number];
  /** how far each garment's file goes on past its place, texels */
  edge: number;
  at: Record<string, number[]>;
}

/** as near as somebody is (as the levels of detail count it) when their clothes are fetched in full */
export const FINE_WITHIN = 9;
/** how many are put in place at once */
const AT_ONCE = 6;

/**
 * The clothes' pictures in full, on a computer: the kit comes with all of them at half that size, and each garment's own
 * is fetched the first time somebody near wears it and laid over its place in the shared pictures. The places don't
 * change, so nothing jumps: it only comes into focus. One picture is touched a frame, its smaller sizes made once for all
 * that came.
 */
export class FinePictures {
  /** those here, to be put into each of the three pictures */
  private readonly due: { tile: string; planes: THREE.Texture[]; left: number }[] = [];
  private readonly asked = new Set<string>();
  private frame = -1;
  private turn = 0;
  /** the pictures as they were when they were last added to (a graphics card that lost them has them again without) */
  private versions = "";
  private again = 0;
  private coming = 0;

  constructor(private readonly about: FineAbout, private readonly pictures: Pick<KitTextures, "colour" | "normal" | "mask">, private readonly url: (tile: string) => string) {}

  /** somebody near wears these */
  want(tiles: Iterable<string>): void {
    for (const t of tiles) if (this.about.at[t]?.[8] && !this.asked.has(t)) { this.asked.add(t); void this.fetch(t); }
  }

  /** some are still coming, or not in place yet */
  get busy(): boolean {
    return this.coming > 0 || this.due.length > 0;
  }

  private async fetch(tile: string): Promise<void> {
    this.coming++;
    const [, , , , , , w, h, n] = this.about.at[tile]! as [number, number, number, number, number, number, number, number, number], e = 2 * this.about.edge;
    try {
      const r = await fetchRetry(this.url(tile));
      if (!r.ok) throw new Error(`${r.status} ${tile}`);
      const as = { premultiplyAlpha: "none", colorSpaceConversion: "none" } as const, all = await createImageBitmap(await r.blob(), as);
      const planes = await Promise.all(Array.from({ length: n }, (_, i) => createImageBitmap(all, 0, i * (h + e), w + e, h + e, as)));
      all.close();
      this.due.push({ tile, left: 0b111, planes: planes.map(image => { const t = new THREE.Texture(image); t.flipY = false; return t; }) });
    } catch (err) {
      // (they stay as they were: right, only softer)
      console.warn("people's clothes:", err);
    }
    this.coming--;
  }

  /** what has come is put in place (called as people are drawn; it does something once a frame at most) */
  put(renderer: THREE.WebGLRenderer): void {
    const frame = renderer.info.render.frame;
    if (frame === this.frame) return;
    this.frame = frame;
    const { colour, normal, mask } = this.pictures, into = [normal, colour, mask] as const, now = into.map(t => t.version).join();
    if (now !== this.versions) {
      // (new pictures: all that was laid over the old ones is fetched again, once they've had time to come)
      if (this.versions) this.again = performance.now() + 3000;
      this.versions = now;
    }
    if (this.again && performance.now() > this.again) { this.again = 0; const all = [...this.asked]; this.asked.clear(); this.want(all); }
    if (!this.due.length) return;
    const which = this.turn++ % 3, to = into[which]!, bit = 1 << which;
    const some = this.due.filter(d => d.left & bit).slice(0, AT_ONCE), here = some.filter(d => d.planes[which]);
    here.forEach((d, i) => {
      const [, , , , x, y] = this.about.at[d.tile]!;
      to.generateMipmaps = i === here.length - 1;
      renderer.copyTextureToTexture(d.planes[which]!, to, null, new THREE.Vector2(x! - this.about.edge, y! - this.about.edge));
    });
    to.generateMipmaps = true;
    for (const d of some) {
      d.left &= ~bit;
      if (d.left) continue;
      for (const t of d.planes) (t.image as ImageBitmap).close();
      this.due.splice(this.due.indexOf(d), 1);
    }
  }
}
