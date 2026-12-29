import * as THREE from "three";
import type { InnerView } from "./innerView";
import { FXAAShader } from "three/examples/jsm/shaders/FXAAShader.js";
import { SMAABlendShader, SMAAEdgesShader, SMAAWeightsShader } from "three/examples/jsm/shaders/SMAAShader.js";
import type { AA, Upscale } from "./graphics";
import { Lens } from "./lens";
import { LENS, LENS_GATHER, LENS_HALF, LENS_VERT } from "./lensShaders";
import { COPY, EASU, RCAS, SHARP, TRIANGLE } from "./upscaleShaders";

/**
 * How the scene gets to the screen. Two routes:
 *
 * - straight: drawn on the canvas, as ever; nothing else exists or runs. What the game does unless asked.
 * - by way of a target: the scene is drawn into a picture of its own, a few full-screen passes smooth its edges
 *   (FXAA, SMAA) and enlarge it (one pass, or FSR 1's two), and the last one draws on the canvas. At the wheel the
 *   lens (lens.ts: depth of field, movement) comes before them, reading the depth the scene was drawn with.
 *
 * With nothing enlarging it the canvas has the scene's size and the browser stretches it over the page. With an
 * upscale the canvas stays at the screen's own size, and only the scene's picture is smaller.
 */

/** what's asked for */
export interface Picture {
  /** (multisampling is the canvas's own, settled as it's made: nothing to do for it here) */
  aa: AA;
  upscale: Upscale;
  /** 0 … 1 */
  sharpness: number;
  /** by way of a target even with nothing to do to it (to see that it makes no difference) */
  viaTarget?: boolean;
  /** through the lens (`setLens`) */
  lens?: boolean;
}

export type PassName = "lens-half" | "lens-gather" | "lens" | "fxaa" | "smaa-edges" | "smaa-weights" | "smaa-blend" | "sharp" | "easu" | "rcas" | "copy";

export interface Sizes {
  /** the canvas's pixels per CSS pixel */
  canvasRatio: number;
  /** the scene's picture, and the canvas, pixels */
  render: [number, number];
  display: [number, number];
}

export const routeFor = (p: Picture): "straight" | "target" =>
  (p.upscale === "off" && (p.aa === "off" || p.aa === "msaa") && !p.viaTarget && !p.lens ? "straight" : "target");

/** `css`: the window, CSS pixels; `top`: the canvas's pixels per CSS pixel at its best; `ratio`: the scene's */
export function sizesFor(css: readonly [number, number], top: number, ratio: number, p: Picture): Sizes {
  // (rounded as three.js rounds the canvas)
  const at = (r: number): [number, number] => [Math.max(1, Math.floor(css[0] * r)), Math.max(1, Math.floor(css[1] * r))];
  const canvasRatio = p.upscale === "off" ? ratio : top;
  return { canvasRatio, render: at(ratio), display: at(canvasRatio) };
}

const LENS_PASSES = ["lens-half", "lens-gather", "lens"] as const;

/** What's done after the scene, in order; the last one draws on the canvas. */
export function passesFor(p: Picture, s: Pick<Sizes, "render" | "display">): PassName[] {
  if (routeFor(p) === "straight") return [];
  const l: PassName[] = p.lens ? [...LENS_PASSES] : [];
  l.push(...(p.aa === "fxaa" ? ["fxaa"] : p.aa === "smaa" ? ["smaa-edges", "smaa-weights", "smaa-blend"] : []) as PassName[]);
  const whole = s.render[0] === s.display[0] && s.render[1] === s.display[1], sharpen = p.sharpness > 0;
  if (p.upscale === "fsr1") {
    if (!whole) l.push("easu");
    if (sharpen) l.push("rcas");
  } else if (p.upscale === "sharp") {
    if (sharpen) l.push("sharp");
    else if (!whole) l.push("copy");
  }
  return l.length ? l : ["copy"];
}

type TargetName = "scene" | "half" | "soft" | "lensed" | "edges" | "weights" | "smooth" | "large";
/** bytes a pixel (the scene's with its depth) */
const BYTES: Record<TargetName, number> = { scene: 8, half: 4, soft: 4, lensed: 4, edges: 2, weights: 4, smooth: 4, large: 4 };
/** where each pass draws, when it isn't the last */
const INTO: Record<PassName, TargetName | null> = { "lens-half": "half", "lens-gather": "soft", lens: "lensed", fxaa: "smooth", "smaa-edges": "edges", "smaa-weights": "weights", "smaa-blend": "smooth", easu: "large", sharp: null, rcas: null, copy: null };
/** what's drawn beside the picture, for a later pass: the next one's still about the picture itself */
const ASIDE: ReadonlySet<PassName> = new Set(["lens-half", "lens-gather", "smaa-edges", "smaa-weights"]);

/** the targets a list of passes needs */
function targetsFor(passes: readonly PassName[]): TargetName[] {
  return passes.length ? ["scene", ...passes.slice(0, -1).map(n => INTO[n]!)] : [];
}

/** the size of one */
function sizeOf(n: TargetName, s: Pick<Sizes, "render" | "display">): [number, number] {
  return n === "large" ? s.display : n === "half" || n === "soft" ? [Math.ceil(s.render[0] / 2), Math.ceil(s.render[1] / 2)] : s.render;
}

/**
 * How often each of the scene's pixels is sampled at its edges: with the lens it isn't drawn on the canvas, whose own
 * multisampling is lost, so the target has as much (half on a very large picture: it'd take a third of a gigabyte).
 */
export const samplesFor = (p: Picture, s: Pick<Sizes, "render">): number => (p.lens && p.aa === "msaa" ? (s.render[0] * s.render[1] > 5e6 ? 2 : 4) : 0);

/** what they take of the graphics card's memory */
export function targetBytes(p: Picture, s: Sizes): number {
  return targetsFor(passesFor(p, s)).reduce((sum, n) => { const [w, h] = sizeOf(n, s); return sum + w * h * (BYTES[n] + (n === "scene" ? 8 * samplesFor(p, s) : 0)); }, 0);
}

const pipelines = new WeakMap<THREE.WebGLRenderer, FramePipeline>();

/** The size the game's own view is drawn at, pixels: the canvas's, or the scene's picture's where that's smaller. */
export function mainViewSize(renderer: THREE.WebGLRenderer, into: THREE.Vector2): THREE.Vector2 {
  const p = pipelines.get(renderer);
  return p ? into.set(...p.sizes.render) : renderer.getDrawingBufferSize(into);
}

/** Is what's being drawn right now the game's own view (not a picture for something in it)? */
export function isMainView(renderer: THREE.WebGLRenderer): boolean {
  const t = renderer.getRenderTarget();
  return !t || t === pipelines.get(renderer)?.scene;
}

/** three.js's shaders pass the scene's alpha on, and the page would show through the canvas where that's under 1: opaque */
const opaque = (src: string): string => src.replace(/gl_FragColor = ([^;]+);/, "gl_FragColor = vec4( ( $1 ).rgb, 1.0 );");

/** as three.js has it FXAA blurs every small thing in full: lettering and far lamps go soft (NVIDIA's own setting is three quarters) */
export const gentler = (src: string): string => src.replace("_SubpixelBlending = 1.0;", "_SubpixelBlending = 0.75;");

export class FramePipeline {
  sizes: Sizes;
  passes: PassName[] = [];
  /** what the lens does, once it's `on` */
  readonly lens = new Lens();
  private lensNow: "off" | "ready" | "on" = "off";
  private css: [number, number];
  private ratio: number;
  private readonly targets = new Map<TargetName, THREE.WebGLRenderTarget>();
  private readonly materials = new Map<PassName, THREE.ShaderMaterial>();
  /** SMAA's two look-up pictures, once they've loaded */
  private tables: { area: THREE.Texture; search: THREE.Texture } | null = null;
  private asked = false;
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  // (a plain camera: the triangle's given in the screen's own coordinates)
  private readonly camera = new THREE.Camera();

  /** `top`: the canvas's pixels per CSS pixel at its best */
  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly top: number, private picture: Picture) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    // (three.js's own shaders read it)
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.mesh = new THREE.Mesh(g);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    const size = renderer.getSize(new THREE.Vector2());
    this.css = [size.x, size.y];
    this.ratio = renderer.getPixelRatio();
    this.sizes = sizesFor(this.css, top, this.ratio, picture);
    pipelines.set(renderer, this);
    this.settle();
  }

  /** what the scene's drawn into; null: the canvas */
  get scene(): THREE.WebGLRenderTarget | null { return this.targets.get("scene") ?? null; }
  /** how many pixels high the scene's drawn: what's sized in pixels goes by it */
  get renderHeight(): number { return this.sizes.render[1]; }

  set(picture: Picture): void { this.picture = picture; this.settle(); }

  /** The lens over the picture: on; off; or off with all it needs kept, so it comes on without a hitch. */
  setLens(to: "off" | "ready" | "on"): void {
    if (to === this.lensNow) return;
    this.lensNow = to;
    this.lens.cut();
    this.settle();
  }

  /** Have the lens's shaders made (while the game loads: not as you first get into a car). */
  warmLens(): void { for (const n of LENS_PASSES) this.make(n); }

  /** the scene's pixels per CSS pixel */
  setRatio(ratio: number): void { if (ratio !== this.ratio) { this.ratio = ratio; this.settle(); } }

  /** the window's size, CSS pixels */
  setSize(w: number, h: number): void {
    this.css = [w, h];
    this.renderer.setSize(w, h);
    this.settle();
  }

  /** Everything made to fit what's asked for: at once, not in the first frame that needs it. */
  private settle(): void {
    const { renderer } = this;
    if (this.picture.aa === "smaa" && !this.tables) this.loadTables();
    // (unsmoothed for the moment it takes SMAA's pictures to load)
    const p = { ...this.picture, lens: this.lensNow === "on", ...(this.picture.aa === "smaa" && !this.tables ? { aa: "off" as const } : {}) };
    this.sizes = sizesFor(this.css, this.top, this.ratio, p);
    if (renderer.getPixelRatio() !== this.sizes.canvasRatio) renderer.setPixelRatio(this.sizes.canvasRatio);
    this.passes = passesFor(p, this.sizes);
    const need = targetsFor(this.passes), lens = this.lensNow !== "off", samples = samplesFor({ ...p, lens }, this.sizes);
    if (this.lensNow === "ready") for (const n of ["scene", "half", "soft"] as const) if (!need.includes(n)) need.push(n);
    for (const [n, t] of this.targets) if (!need.includes(n) || (n === "scene" && (!!t.depthTexture !== lens || t.samples !== samples))) { t.depthTexture?.dispose(); t.dispose(); this.targets.delete(n); }
    for (const n of need) {
      const [w, h] = sizeOf(n, this.sizes);
      let t = this.targets.get(n);
      if (!t) this.targets.set(n, t = makeTarget(n, n === "scene" && lens, n === "scene" ? samples : 0));
      t.setSize(w, h);
      renderer.initRenderTarget(t);
    }
    for (const n of this.passes) this.make(n);
    // (the counts are the whole frame's: three.js would start them anew with each pass)
    renderer.info.autoReset = !this.passes.length;
  }

  private make(n: PassName): void {
    if (this.materials.has(n)) return;
    this.materials.set(n, makePass(n));
    this.mesh.material = this.materials.get(n)!;
    this.renderer.compile(this.mesh, this.camera);
  }

  /** The look-up pictures are inside three.js's own SMAA pass: one's made for them. */
  private loadTables(): void {
    if (this.asked) return;
    this.asked = true;
    void import("three/examples/jsm/postprocessing/SMAAPass.js").then(async ({ SMAAPass }) => {
      const { _areaTexture: area, _searchTexture: search } = new SMAAPass() as unknown as { _areaTexture: THREE.Texture; _searchTexture: THREE.Texture };
      await Promise.all([area, search].map(t => (t.image as HTMLImageElement).decode()));
      area.needsUpdate = search.needsUpdate = true;
      this.tables = { area, search };
      this.settle();
    }).catch(e => { this.asked = false; console.warn("SMAA's pictures didn't load: edges stay as they are", e); });
  }

  /** `inside`: what's right round the eye, drawn over the world by itself (the lens's blur goes by the world's depth, and is to be off with it) */
  render(scene: THREE.Scene, camera: THREE.Camera, inside: InnerView | null = null): void {
    const { renderer, passes } = this;
    if (!passes.length && !inside) { renderer.render(scene, camera); return; }
    inside?.before();
    renderer.info.autoReset = false;
    renderer.info.reset();
    renderer.setRenderTarget(this.scene);
    this.drawScene(scene, camera);
    inside?.draw(renderer, scene, camera as THREE.PerspectiveCamera);
    if (!passes.length) { renderer.info.autoReset = true; return; }
    let from = this.scene!;
    passes.forEach((name, i) => {
      const last = i === passes.length - 1, to = last ? null : this.targets.get(INTO[name]!)!;
      this.feed(name, from);
      this.mesh.material = this.materials.get(name)!;
      renderer.setRenderTarget(to);
      renderer.render(this.mesh, this.camera);
      if (to && !ASIDE.has(name)) from = to;
    });
    renderer.setRenderTarget(null);
  }

  private drawScene(scene: THREE.Scene, camera: THREE.Camera): void {
    const { renderer } = this, less = this.ratio / this.sizes.canvasRatio;
    if (less === 1) { renderer.render(scene, camera); return; }
    // (three.js sizes its own points by the canvas's pixels, and the scene has fewer)
    const draw = renderer.renderBufferDirect;
    renderer.renderBufferDirect = (cam, of, geometry, material, object, group) => {
      const m = material as THREE.PointsMaterial, size = m.isPointsMaterial ? m.size : 0;
      if (size) m.size = size * less;
      draw.call(renderer, cam, of, geometry, material, object, group);
      if (size) m.size = size;
    };
    try { renderer.render(scene, camera); } finally { renderer.renderBufferDirect = draw; }
  }

  /** a pass's numbers: `from`, the picture it works on */
  private feed(name: PassName, from: THREE.WebGLRenderTarget): void {
    const u = this.materials.get(name)!.uniforms;
    if (name === "lens-half" || name === "lens-gather" || name === "lens") { this.feedLens(name, u, from); return; }
    const { width: w, height: h } = from, [W, H] = this.sizes.display;
    u.resolution?.value.set(1 / w, 1 / h);
    u.uRect?.value.set(0, 0, w - 1, h - 1);
    u.uScale?.value.set(w / W, h / H, 0, 0);
    u.uMap?.value.set(1 / W, 1 / H, 0, 0);
    u.uBox?.value.set(0.5 / w, 0.5 / h, 1 - 0.5 / w, 1 - 0.5 / h);
    // (a whole texel of the small picture: one of the screen's pixels is less, and hardly sharpened)
    u.uStep?.value.set(1 / w, 1 / h);
    if (u.uSharp) u.uSharp.value = this.picture.sharpness;
    if (u.uSrc) u.uSrc.value = from.texture;
    else if (name === "smaa-weights") { u.tDiffuse!.value = this.targets.get("edges")!.texture; u.tArea!.value = this.tables!.area; u.tSearch!.value = this.tables!.search; }
    else if (name === "smaa-blend") { u.tColor!.value = from.texture; u.tDiffuse!.value = this.targets.get("weights")!.texture; }
    else u.tDiffuse!.value = from.texture;
  }

  private feedLens(name: PassName, u: Record<string, THREE.IUniform>, from: THREE.WebGLRenderTarget): void {
    const l = this.lens, { width: w, height: h } = from, k = h / 1000, half = this.targets.get("half")!;
    u.uDepth!.value = this.scene!.depthTexture;
    u.uView!.value = l.view; u.uFocus!.value = l.focus; u.uBack!.value = l.back; u.uShutter!.value = l.shutter; u.uSky!.value = l.sky;
    u.uBox!.value = l.boxes; u.uBoxes!.value = l.count;
    u.uBlur!.value.set(l.near * k, l.far * k, l.longest * k, Math.max(0.5, l.near * k, l.far * k));
    u.uSrc!.value = name === "lens-gather" ? half.texture : from.texture;
    u.uPx!.value.set(1 / w, 1 / h);
    u.uHalfPx?.value.set(1 / half.width, 1 / half.height);
    u.uTaps?.value.set(l.taps[0], l.taps[1]);
    if (name !== "lens") return;
    u.uSoft!.value = this.targets.get("soft")!.texture;
    u.uHeat!.value.set(l.heat * k, l.over, l.time, k);
    u.uUp!.value = l.up;
  }

  dispose(): void {
    for (const t of this.targets.values()) { t.depthTexture?.dispose(); t.dispose(); }
    for (const m of this.materials.values()) m.dispose();
    this.targets.clear();
    this.materials.clear();
    this.tables?.area.dispose();
    this.tables?.search.dispose();
    this.mesh.geometry.dispose();
    this.renderer.info.autoReset = true;
    pipelines.delete(this.renderer);
  }
}

function makeTarget(name: TargetName, depth = false, samples = 0): THREE.WebGLRenderTarget {
  const t = new THREE.WebGLRenderTarget(1, 1, { samples, depthBuffer: name === "scene", stencilBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  t.texture.name = `frame ${name}`;
  if (name === "edges") t.texture.format = THREE.RGFormat;
  if (name === "scene") {
    // Drawn into exactly as the canvas is: three.js has every material tone-map and encode its colours for the
    // screen when it draws on the canvas, or into a target with this mark (it's a headset's: an inner matter of three.js,
    // so a new version of it is to be checked with `?route=target`). So fog, sky and blending look the same, no shader's
    // made twice, and eight bits a colour are enough. (RGBA8 by name: otherwise the card would encode them once more.)
    (t as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    t.texture.colorSpace = THREE.SRGBColorSpace;
    t.texture.internalFormat = "RGBA8";
    // (as fine as the canvas's own depth; read as it is, never between two pixels)
    if (depth) { t.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType); t.depthTexture.name = "frame depth"; }
  }
  return t;
}

function makePass(name: PassName): THREE.ShaderMaterial {
  const plain = { depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false } as const;
  const ported = (s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string; defines?: Record<string, unknown> }, last = false) => new THREE.ShaderMaterial({
    ...plain, defines: { ...s.defines }, uniforms: THREE.UniformsUtils.clone(s.uniforms), vertexShader: s.vertexShader, fragmentShader: last ? opaque(s.fragmentShader) : s.fragmentShader,
  });
  const own = (fragmentShader: string, uniforms: Record<string, unknown>, defines: Record<string, unknown> = {}, vertexShader = TRIANGLE) => new THREE.RawShaderMaterial({
    ...plain, glslVersion: THREE.GLSL3, vertexShader, fragmentShader, defines, uniforms: Object.fromEntries(["uSrc", ...Object.keys(uniforms)].map(k => [k, { value: uniforms[k] ?? null }])),
  });
  const v2 = () => new THREE.Vector2(), v4 = () => new THREE.Vector4();
  // (a step of a level or two in the night sky isn't an edge to sharpen)
  const spare = { SPARE_GRADIENTS: 1 };
  const lens = (fragmentShader: string, more: Record<string, unknown> = {}) => own(fragmentShader, { uDepth: null, uView: v4(), uFocus: v4(), uBlur: v4(), uBack: new THREE.Matrix4(), uShutter: 0, uSky: 0, uBox: null, uBoxes: 0, uPx: v2(), ...more }, {}, LENS_VERT);
  switch (name) {
    case "lens-half": return lens(LENS_HALF);
    case "lens-gather": return lens(LENS_GATHER, { uHalfPx: v2(), uTaps: v2() });
    case "lens": return lens(LENS, { uSoft: null, uHalfPx: v2(), uHeat: v4(), uUp: new THREE.Vector3() });
    case "fxaa": return ported({ ...FXAAShader, fragmentShader: gentler(FXAAShader.fragmentShader) }, true);
    case "smaa-edges": return ported(SMAAEdgesShader);
    case "smaa-weights": return ported(SMAAWeightsShader);
    case "smaa-blend": return ported(SMAABlendShader, true);
    case "easu": return own(EASU, { uScale: v4(), uRect: v4() });
    case "rcas": return own(RCAS, { uRect: v4(), uSharp: 1 }, spare);
    case "sharp": return own(SHARP, { uMap: v4(), uBox: v4(), uStep: v2(), uSharp: 1 }, spare);
    case "copy": return own(COPY, { uMap: v4() });
  }
}
