/**
 * Real-size Kuwait: the shore fields (shore.ts) of the WINDOW × WINDOW tiles round the focus, for the shaders:
 * one texture array, a layer a tile (tile (i, j) in layer (i mod W) + W (j mod W), W the window: a tile that stays
 * in the window as it moves keeps its layer, a tile coming in takes the one the tile it replaces had),
 * and each layer's state. The ground's material and the sea read the same uniforms.
 */
import * as THREE from "three";
import { TILE, tileKey } from "./geo";
import { WINDOW } from "./shore";

export interface ShoreUniforms {
  shoreTex: { value: THREE.DataArrayTexture };
  shoreSlots: { value: Float32Array };
  shoreOrigin: { value: THREE.Vector2 };
  shoreN: { value: number };
}

/** what a grid gives the atlas (GroundGrid's) */
export interface FieldGrid { i: number; j: number; shore: Uint8Array | null; shoreN: number; coast: Float32Array }

export class ShoreAtlas {
  readonly uniforms: ShoreUniforms;
  private readonly data: Uint8Array;
  private readonly owner: (string | null)[] = new Array(WINDOW * WINDOW).fill(null);
  private ti0 = NaN;
  private tj0 = NaN;

  constructor(readonly n: number) {
    const V = n + 1, L = WINDOW * WINDOW;
    this.data = new Uint8Array(V * V * 2 * L).fill(128);
    const tex = new THREE.DataArrayTexture(this.data, V, V, L);
    tex.format = THREE.RGFormat;
    tex.type = THREE.UnsignedByteType;
    tex.magFilter = tex.minFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.unpackAlignment = 1;
    tex.needsUpdate = true;
    this.uniforms = { shoreTex: { value: tex }, shoreSlots: { value: new Float32Array(L) }, shoreOrigin: { value: new THREE.Vector2(1e9, 1e9) }, shoreN: { value: n } };
  }

  /** the window's corner tile */
  get origin(): [number, number] { return [this.ti0, this.tj0]; }

  private slotOf(i: number, j: number): number {
    return (((i % WINDOW) + WINDOW) % WINDOW) + WINDOW * (((j % WINDOW) + WINDOW) % WINDOW);
  }

  /** the window from (ti0, tj0): a layer whose tile's left it is cleared, and filled again from `gridOf` if that has it */
  recentre(ti0: number, tj0: number, gridOf: (i: number, j: number) => FieldGrid | null): void {
    this.ti0 = ti0; this.tj0 = tj0;
    this.uniforms.shoreOrigin.value.set(ti0 * TILE, tj0 * TILE);
    for (let b = 0; b < WINDOW; b++) for (let a = 0; a < WINDOW; a++) {
      const i = ti0 + a, j = tj0 + b, s = this.slotOf(i, j), k = tileKey(i, j);
      if (this.owner[s] === k) continue;
      this.owner[s] = null;
      this.uniforms.shoreSlots.value[s] = 0;
      const g = gridOf(i, j);
      if (g) this.write(g);
    }
  }

  /** (the graphics card's lost everything it had: every layer again, not only the ones written since) */
  resend(): void {
    const tex = this.uniforms.shoreTex.value;
    for (let s = 0; s < WINDOW * WINDOW; s++) tex.addLayerUpdate(s);
    tex.needsUpdate = true;
  }

  /** a tile's field into its layer (if the tile's in the window): true if it was */
  write(g: FieldGrid): boolean {
    if (Number.isNaN(this.ti0) || g.i < this.ti0 || g.j < this.tj0 || g.i >= this.ti0 + WINDOW || g.j >= this.tj0 + WINDOW) return false;
    const s = this.slotOf(g.i, g.j), k = tileKey(g.i, g.j);
    if (this.owner[s] === k && this.uniforms.shoreSlots.value[s] !== 0) return true;
    this.owner[s] = k;
    if (g.shore && g.shoreN === this.n) {
      const V = this.n + 1, tex = this.uniforms.shoreTex.value;
      this.data.set(g.shore, s * V * V * 2);
      tex.addLayerUpdate(s);
      tex.needsUpdate = true;
      this.uniforms.shoreSlots.value[s] = 1;
    } else {
      // (no shore near: all land or all sea, as its coast grid says)
      this.uniforms.shoreSlots.value[s] = g.coast[16 * 33 + 16]! >= 0 ? 2 : 3;
    }
    return true;
  }

  dispose(): void { this.uniforms.shoreTex.value.dispose(); }
}
