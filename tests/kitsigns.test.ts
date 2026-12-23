// new signs sent to the graphics card alone, not the whole picture they're drawn in (kit/Kit.ts SignAtlas.send)
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { Kit } from "../src/world/kit/Kit";

describe("the signs' picture", () => {
  beforeAll(() => {
    const ctx: object = new Proxy({}, { get: (_t, k) => (k === "canvas" ? undefined : () => ({ width: 10 })), set: () => true });
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) });
  });
  afterAll(() => { vi.unstubAllGlobals(); });

  it("goes whole the first time, then only the part with new signs, once they've all been drawn", () => {
    const sent: { x: number; y: number; w: number; h: number }[] = [], on = new Map<object, { __version: number }>();
    let whole = 0;
    const renderer = {
      initTexture: (t: THREE.Texture) => { whole++; on.set(t, { __version: t.version }); },
      properties: { has: (t: object) => on.has(t), get: (t: object) => on.get(t) },
      copyTextureToTexture: (src: THREE.Texture, _to: THREE.Texture, _r: null, at: THREE.Vector2) => { const c = src.image as { width: number; height: number }; sent.push({ x: at.x, y: at.y, w: c.width, h: c.height }); },
    } as unknown as THREE.WebGLRenderer;
    let tex!: THREE.Texture;
    const uvs = (en: string) => {
      const k = new Kit("t");
      k.sign(0, 0, 0, 2, 0.5, { en });
      const m = (k.build().children as THREE.Mesh[]).find(c => c.geometry.getAttribute("uv"))!, g = m.geometry.getAttribute("uv");
      tex = (m.material as THREE.MeshStandardMaterial).map!;
      const u = [...g.array].filter((_, i) => i % 2 === 0), v = [...g.array].filter((_, i) => i % 2 === 1);
      return { x0: Math.min(...u) * 2048, x1: Math.max(...u) * 2048, y0: Math.min(...v) * 4096, y1: Math.max(...v) * 4096 };
    };
    // (before anything's drawn with it: whole, and once)
    uvs("one");
    Kit.sendSigns(renderer);
    Kit.sendSigns(renderer);
    expect(sent).toEqual([]);
    expect(whole).toBe(1);
    expect(on.has(tex)).toBe(true);
    const was = tex.version, a = uvs("two");
    Kit.sendSigns(renderer);
    const b = uvs("three");
    Kit.sendSigns(renderer);
    // (still being drawn: not yet)
    expect(sent).toEqual([]);
    Kit.sendSigns(renderer);
    Kit.sendSigns(renderer);
    expect(tex.version).toBe(was);
    expect(whole).toBe(1);
    expect(sent.length).toBe(1);
    const r = sent[0]!;
    for (const q of [a, b]) {
      expect(q.x0).toBeGreaterThanOrEqual(r.x - 0.01); expect(q.x1).toBeLessThanOrEqual(r.x + r.w + 0.01);
      expect(q.y0).toBeGreaterThanOrEqual(r.y - 0.01); expect(q.y1).toBeLessThanOrEqual(r.y + r.h + 0.01);
    }
    expect(r.w * r.h).toBeLessThan(2048 * 130);
    // (one that's been drawn before is there already)
    uvs("two");
    Kit.sendSigns(renderer); Kit.sendSigns(renderer);
    expect(sent.length).toBe(1);
  });
});
