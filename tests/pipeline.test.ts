import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { FXAAShader } from "three/examples/jsm/shaders/FXAAShader.js";
import { SMAABlendShader } from "three/examples/jsm/shaders/SMAAShader.js";
import { FramePipeline, gentler, isMainView, mainViewSize, passesFor, routeFor, sizesFor, targetBytes, type Picture } from "../src/engine/core/pipeline";
import type { AA, Upscale } from "../src/engine/core/graphics";

const pic = (aa: AA, upscale: Upscale, sharpness = 0.85, viaTarget = false): Picture => ({ aa, upscale, sharpness, viaTarget });
const passes = (p: Picture, scale: number) => passesFor(p, sizesFor([1000, 500], 2, 2 * scale, p));

describe("the way to the screen", () => {
  it("is straight unless there's something to do after the scene", () => {
    for (const aa of ["off", "msaa", "fxaa", "smaa"] as const) for (const up of ["off", "sharp", "fsr1"] as const)
      expect(routeFor(pic(aa, up)), `${aa} ${up}`).toBe(up === "off" && (aa === "off" || aa === "msaa") ? "straight" : "target");
    expect(routeFor(pic("off", "off", 1, true))).toBe("target");
  });

  it("has these passes, and no more", () => {
    const smaa = ["smaa-edges", "smaa-weights", "smaa-blend"];
    expect(passes(pic("off", "off"), 0.67)).toEqual([]);
    expect(passes(pic("msaa", "off"), 1)).toEqual([]);
    expect(passes(pic("off", "off", 1, true), 1)).toEqual(["copy"]);
    for (const s of [0.5, 1]) {
      expect(passes(pic("fxaa", "off"), s)).toEqual(["fxaa"]);
      expect(passes(pic("smaa", "off"), s)).toEqual(smaa);
      expect(passes(pic("off", "sharp"), s)).toEqual(["sharp"]);
      expect(passes(pic("fxaa", "sharp"), s)).toEqual(["fxaa", "sharp"]);
      expect(passes(pic("smaa", "sharp"), s)).toEqual([...smaa, "sharp"]);
      const fsr = s === 1 ? ["rcas"] : ["easu", "rcas"];
      expect(passes(pic("off", "fsr1"), s)).toEqual(fsr);
      expect(passes(pic("fxaa", "fsr1"), s)).toEqual(["fxaa", ...fsr]);
      expect(passes(pic("smaa", "fsr1"), s)).toEqual([...smaa, ...fsr]);
    }
    // no sharpness: that pass is left out
    expect(passes(pic("off", "fsr1", 0), 0.67)).toEqual(["easu"]);
    expect(passes(pic("fxaa", "fsr1", 0), 1)).toEqual(["fxaa"]);
    expect(passes(pic("fxaa", "sharp", 0), 1)).toEqual(["fxaa"]);
    expect(passes(pic("fxaa", "sharp", 0), 0.67)).toEqual(["fxaa", "copy"]);
    expect(passes(pic("off", "fsr1", 0), 1)).toEqual(["copy"]);
  });

  it("draws the scene as large as its scale says, and the canvas as large as the upscale needs", () => {
    const at = (css: [number, number], top: number, scale: number, up: Upscale) => sizesFor(css, top, top * scale, pic("off", up));
    expect(at([1280, 720], 2, 1, "off")).toEqual({ canvasRatio: 2, render: [2560, 1440], display: [2560, 1440] });
    expect(at([1280, 720], 2, 0.5, "off")).toEqual({ canvasRatio: 1, render: [1280, 720], display: [1280, 720] });
    expect(at([1280, 720], 2, 0.77, "fsr1")).toEqual({ canvasRatio: 2, render: [1971, 1108], display: [2560, 1440] });
    expect(at([1280, 720], 2, 0.67, "sharp")).toEqual({ canvasRatio: 2, render: [1715, 964], display: [2560, 1440] });
    expect(at([393, 852], 3, 1, "fsr1")).toEqual({ canvasRatio: 3, render: [1179, 2556], display: [1179, 2556] });
    expect(at([393, 852], 3, 0.67, "sharp").render).toEqual([789, 1712]);
    expect(at([393, 852], 3, 0.5, "off").display).toEqual([589, 1278]);
    expect(at([0, 0], 2, 0.5, "fsr1").render).toEqual([1, 1]);
  });

  it("takes as much memory as was reckoned", () => {
    // (the design's table, megabytes)
    const mb = (css: [number, number], top: number, scale: number, aa: AA, up: Upscale) => { const p = pic(aa, up); return Math.round(targetBytes(p, sizesFor(css, top, top * scale, p)) / 2 ** 20); };
    const phone: [number, number] = [393, 852], hd: [number, number] = [960, 540];
    expect(mb(phone, 3, 1, "off", "off")).toBe(0);
    expect(mb(phone, 3, 1, "fxaa", "off")).toBe(23);
    expect(mb(phone, 3, 1, "smaa", "off")).toBe(40);
    expect(mb(phone, 3, 0.67, "off", "sharp")).toBe(10);
    expect(mb(phone, 3, 0.67, "off", "fsr1")).toBe(22);
    expect(mb(phone, 3, 0.67, "smaa", "fsr1")).toBe(35);
    // (at the full size there's nothing to enlarge, and nothing to hold it)
    expect(mb(phone, 3, 1, "smaa", "fsr1")).toBe(52);
    expect(mb(hd, 2, 0.67, "smaa", "fsr1")).toBe(24);
    expect(mb(hd, 2, 1, "fxaa", "off")).toBe(16);
  });
});

describe("what's borrowed from three.js", () => {
  it("SMAA's look-up pictures are where they were", async () => {
    vi.stubGlobal("Image", class { src = ""; });
    try {
      const { SMAAPass } = await import("three/examples/jsm/postprocessing/SMAAPass.js");
      const p = new SMAAPass() as unknown as Record<string, THREE.Texture>;
      for (const k of ["_areaTexture", "_searchTexture"]) { expect(p[k]?.isTexture, k).toBe(true); expect((p[k]!.image as { src: string }).src).toMatch(/^data:image\/png/); }
    } finally { vi.unstubAllGlobals(); }
  });
  it("its last passes write their colour in one place (made opaque there)", () => {
    for (const s of [FXAAShader, SMAABlendShader]) expect(s.fragmentShader.match(/gl_FragColor = [^;]+;/g)).toHaveLength(1);
    expect(gentler(FXAAShader.fragmentShader)).not.toBe(FXAAShader.fragmentShader);
  });
});

/** a renderer that notes what it's asked to draw, and where */
function fake() {
  let target: THREE.WebGLRenderTarget | null = null, ratio = 1, w = 300, h = 150;
  const drawn: { what: string; to: string; size: [number, number] }[] = [], points: number[] = [];
  const r = {
    info: { autoReset: true, resets: 0, reset() { this.resets++; } },
    getSize: (v: THREE.Vector2) => v.set(w, h), getPixelRatio: () => ratio, setPixelRatio: (k: number) => { ratio = k; }, setSize: (a: number, b: number) => { w = a; h = b; },
    getDrawingBufferSize: (v: THREE.Vector2) => v.set(w * ratio, h * ratio).floor(),
    getRenderTarget: () => target, setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { target = t; }, initRenderTarget: () => {}, compile: () => {},
    renderBufferDirect: (_c: unknown, _s: unknown, _g: unknown, m: THREE.PointsMaterial) => { points.push(m.size); },
    render(o: THREE.Object3D) {
      drawn.push({ what: (o as THREE.Scene).isScene ? "scene" : (o as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.fragmentShader.length.toString(), to: target?.texture.name ?? "canvas", size: target ? [target.width, target.height] : [Math.floor(w * ratio), Math.floor(h * ratio)] });
      if ((o as THREE.Scene).isScene) { seen.main = isMainView(real); this.renderBufferDirect(null, null, null, new THREE.PointsMaterial({ size: 10 })); }
    },
  };
  const real = r as unknown as THREE.WebGLRenderer, seen = { main: false };
  return { r: real, drawn, points, seen, info: r.info };
}

describe("the frame", () => {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), v = new THREE.Vector2();

  it("on the straight way is three.js's own call and nothing else", () => {
    const f = fake(), p = new FramePipeline(f.r, 2, pic("msaa", "off"));
    p.setRatio(1.5); p.setSize(1000, 500);
    const draw = f.r.renderBufferDirect;
    p.render(scene, cam);
    expect(f.drawn).toEqual([{ what: "scene", to: "canvas", size: [1500, 750] }]);
    expect([p.scene, f.info.autoReset, f.info.resets, f.seen.main, p.renderHeight]).toEqual([null, true, 0, true, 750]);
    expect(f.r.renderBufferDirect).toBe(draw);
    expect(mainViewSize(f.r, v).toArray()).toEqual([1500, 750]);
  });

  it("enlarged: the scene small, the canvas whole, and what asks for the view's size is told the scene's", () => {
    const f = fake(), p = new FramePipeline(f.r, 2, pic("fxaa", "fsr1"));
    p.setRatio(1); p.setSize(1000, 500);
    p.render(scene, cam);
    expect(f.drawn.map(d => [d.to, d.size])).toEqual([["frame scene", [1000, 500]], ["frame smooth", [1000, 500]], ["frame large", [2000, 1000]], ["canvas", [2000, 1000]]]);
    expect([f.seen.main, p.renderHeight, f.info.autoReset, f.info.resets]).toEqual([true, 500, false, 1]);
    expect(mainViewSize(f.r, v).toArray()).toEqual([1000, 500]);
    // (three.js's own points, sized by the canvas's pixels, are made to fit the scene's)
    expect(f.points).toEqual([5]);
    // another picture's target isn't the game's own view
    f.r.setRenderTarget(new THREE.WebGLRenderTarget(4, 4) as THREE.WebGLRenderTarget<THREE.Texture>);
    expect(isMainView(f.r)).toBe(false);
    f.r.setRenderTarget(null);
    // and back: nothing's left of it
    const gone = vi.fn();
    p.scene!.addEventListener("dispose", gone);
    p.set(pic("off", "off"));
    expect(gone).toHaveBeenCalled();
    expect([p.scene, f.info.autoReset, f.r.getPixelRatio()]).toEqual([null, true, 1]);
  });
});
