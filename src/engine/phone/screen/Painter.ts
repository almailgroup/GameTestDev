import * as THREE from "three";
import type { Brush, Ink, Pic } from "./brush";
import { Mark } from "./brush";
import { BLUR_FRAG, BLUR_VERT, FRAG, GLYPH_PAGES, KIND, PICTURES, STRIDE, VERT } from "./shader";

/** pieces a batch holds */
const ROOM = 420;
/** a page of stencils, pixels */
const PAGE_W = 1024, PAGE_H = 2048;
/** how long a frame may spend on new stencils, ms (at least one is always done): the rest come the next frame */
const BUDGET = 1.4;
/** (a few are always drawn, however slow the clock says it's going) */
const LEAST = 4;

/** One draw call: up to `ROOM` pieces, and the pictures they use. */
class Batch {
  readonly data = new Float32Array(ROOM * STRIDE);
  readonly pics: (THREE.Texture | null)[] = Array.from({ length: PICTURES }, () => null);
  n = 0; used = 0;
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  private readonly range = { start: 0, count: 0 };

  constructor(square: THREE.BufferAttribute, index: THREE.BufferAttribute, shared: Record<string, THREE.IUniform>) {
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(index);
    g.setAttribute("corner", square);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, STRIDE, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    ["aRect", "aUv", "aInk", "aInk2", "aShape", "aClip", "aMore"].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    const m = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, transparent: true, toneMapped: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...shared, ...Object.fromEntries(this.pics.map((_, i) => [`uPic${i}`, { value: null }])) },
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = this.mesh.matrixWorldAutoUpdate = false;
    this.mesh.visible = false;
  }
  start(): void { this.n = this.used = 0; }
  /** the picture's place among this batch's, or -1 when there's none left */
  slot(t: THREE.Texture): number {
    for (let i = 0; i < this.used; i++) if (this.pics[i] === t) return i;
    if (this.used === PICTURES) return -1;
    this.pics[this.used] = t;
    return this.used++;
  }
  ready(blank: THREE.Texture): void {
    for (let i = 0; i < PICTURES; i++) this.mesh.material.uniforms[`uPic${i}`]!.value = i < this.used ? this.pics[i] : blank;
    this.range.count = this.n * STRIDE;
    this.buffer.updateRanges.length = 0;
    this.buffer.updateRanges.push(this.range);
    this.buffer.needsUpdate = true;
    this.mesh.geometry.instanceCount = this.n;
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

/**
 * Draws the phone's screen on the graphics card, whole, every frame anything on it moves: pieces are
 * gathered into batches (`shader.ts`) and drawn into a target. Lettering and line icons are drawn once
 * with canvas, at just the size they're shown, and kept in pages of stencils.
 */
export class Painter implements Brush {
  scale = 2;
  /** stencils that didn't fit in this frame's time: there's more to draw next frame */
  owing = false;
  /** counts, for the tests and the readout */
  readonly stats = { pieces: 0, draws: 0, marks: 0, ms: 0 };

  private readonly square = new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2);
  // (round the other way: y runs down the screen, up the graphics card's)
  private readonly index = new THREE.BufferAttribute(new Uint16Array([0, 2, 1, 0, 3, 2]), 1);
  private readonly size = new THREE.Vector2(1, 1);
  private readonly pages: THREE.DataTexture[] = [];
  private readonly shared: Record<string, THREE.IUniform>;
  private readonly batches: Batch[] = [];
  /** the next batch to use: they take turns, so none is filled while the card may still be reading it */
  private turn = 0;
  private batch: Batch;
  private readonly waiting: Batch[] = [];
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly blank: THREE.DataTexture;
  private target: THREE.WebGLRenderTarget | null = null;

  // ---- where things are: pixels = at + points * k -----------------------------------------------
  private ox = 0; private oy = 0; private k = 1; private a = 1;
  private cx0 = 0; private cy0 = 0; private cx1 = 1e6; private cy1 = 1e6; private cr = 0;
  private readonly kept = new Float64Array(9 * 32);
  private depth = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.blank.needsUpdate = true;
    for (let i = 0; i < GLYPH_PAGES; i++) this.pages.push(this.newPage());
    this.shared = { uSize: { value: this.size }, uBlur: { value: this.blank }, ...Object.fromEntries(this.pages.map((t, i) => [`uPage${i}`, { value: t }])) };
    this.scene.matrixAutoUpdate = this.scene.matrixWorldAutoUpdate = false;
    this.camera.matrixAutoUpdate = this.camera.matrixWorldAutoUpdate = false;
    for (let i = 0; i < 4; i++) this.addBatch();
    this.batch = this.batches[0]!;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.soft = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: BLUR_VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, uniforms: { uSrc: { value: null }, uStep: { value: new THREE.Vector2() }, uWide: { value: 0 } } }));
    this.soft.frustumCulled = false;
    this.soft.matrixAutoUpdate = this.soft.matrixWorldAutoUpdate = false;
  }

  private addBatch(): Batch {
    const b = new Batch(this.square, this.index, this.shared);
    this.batches.push(b);
    this.scene.add(b.mesh);
    return b;
  }

  // ---- a picture, from start to end -------------------------------------------------------------

  /** Start drawing into `to`, `scale` pixels a point. */
  begin(to: THREE.WebGLRenderTarget, scale: number): void {
    this.target = to;
    this.scale = scale;
    this.size.set(to.width, to.height);
    this.ox = this.oy = this.depth = 0; this.k = scale; this.a = 1;
    this.cx0 = this.cy0 = this.cr = 0; this.cx1 = to.width; this.cy1 = to.height;
    this.fresh = true;
    this.nextBatch();
  }
  private fresh = true;

  /** A new frame: time again for new stencils. */
  frame(): void { this.owing = false; this.spent = 0; this.made = 0; this.stats.pieces = this.stats.draws = this.stats.marks = 0; this.clock++; }

  end(): void { this.flush(true); this.target = null; }

  private nextBatch(): void {
    const b = this.batches[this.turn]!;
    if (this.waiting.includes(b)) { this.batch = this.addBatch(); this.turn = 0; }
    else { this.batch = b; this.turn = (this.turn + 1) % this.batches.length; }
    this.batch.start();
    this.waiting.push(this.batch);
  }

  /** Draw what's been gathered. `last`: the target's smaller copies are made too. */
  private flush(last: boolean): void {
    const r = this.renderer, to = this.target!;
    let order = 0;
    for (const b of this.waiting) {
      if (!b.n) continue;
      b.ready(this.blank);
      b.mesh.visible = true;
      b.mesh.renderOrder = order++;
      this.stats.pieces += b.n;
      this.stats.draws++;
    }
    const was = r.getRenderTarget(), auto = r.autoClear, mips = to.texture.minFilter === THREE.LinearMipmapLinearFilter;
    r.autoClear = this.fresh;
    // (three.js makes the smaller copies after every draw into it: only wanted after the last)
    to.texture.generateMipmaps = mips && last;
    r.setRenderTarget(to);
    if (this.fresh) { r.clearColor(); r.autoClear = false; this.fresh = false; }
    r.render(this.scene, this.camera);
    r.setRenderTarget(was);
    r.autoClear = auto;
    to.texture.generateMipmaps = mips;
    for (const b of this.waiting) b.mesh.visible = false;
    this.waiting.length = 0;
    if (!last) this.nextBatch();
  }

  // ---- the blurred background --------------------------------------------------------------------
  private readonly soft: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>;
  private small: THREE.WebGLRenderTarget[] = [];

  /** Take what's been drawn so far, small and soft, for `frost` to show. */
  soften(): void {
    const to = this.target!;
    this.flush(false);
    const w = Math.max(1, to.width >> 2), h = Math.max(1, to.height >> 2);
    if (!this.small.length) for (let i = 0; i < 3; i++) this.small.push(new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, generateMipmaps: false }));
    const [a, b, c] = this.small as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
    if (a.width !== w || a.height !== h) { a.setSize(w, h); b.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); c.setSize(b.width, b.height); }
    this.pass(to, a, 1 / to.width, 1 / to.height, 0);
    this.pass(a, b, 0.5 / a.width, 0.5 / a.height, 0);
    this.pass(b, c, 1 / b.width, 0, 1);
    this.pass(c, b, 0, 1 / b.height, 1);
    this.shared.uBlur!.value = b.texture;
  }
  private pass(from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, x: number, y: number, wide: number): void {
    const u = this.soft.material.uniforms, r = this.renderer, was = r.getRenderTarget();
    u.uSrc!.value = from.texture; u.uStep!.value.set(x, y); u.uWide!.value = wide;
    r.setRenderTarget(to);
    r.render(this.soft, this.camera);
    r.setRenderTarget(was);
    this.stats.draws++;
  }

  // ---- the state ----------------------------------------------------------------------------------
  save(): void {
    const s = this.kept, i = this.depth++ * 9;
    s[i] = this.ox; s[i + 1] = this.oy; s[i + 2] = this.k; s[i + 3] = this.a; s[i + 4] = this.cx0; s[i + 5] = this.cy0; s[i + 6] = this.cx1; s[i + 7] = this.cy1; s[i + 8] = this.cr;
  }
  restore(): void {
    const s = this.kept, i = --this.depth * 9;
    this.ox = s[i]!; this.oy = s[i + 1]!; this.k = s[i + 2]!; this.a = s[i + 3]!; this.cx0 = s[i + 4]!; this.cy0 = s[i + 5]!; this.cx1 = s[i + 6]!; this.cy1 = s[i + 7]!; this.cr = s[i + 8]!;
  }
  move(x: number, y: number): void { this.ox += x * this.k; this.oy += y * this.k; }
  zoom(k: number, x: number, y: number): void { this.ox += x * this.k * (1 - k); this.oy += y * this.k * (1 - k); this.k *= k; }
  dim(a: number): void { this.a *= a; }
  clip(x: number, y: number, w: number, h: number, r = 0): void {
    const x0 = this.ox + x * this.k, y0 = this.oy + y * this.k, x1 = x0 + w * this.k, y1 = y0 + h * this.k;
    // (the round corners are the last box's: a square one within it leaves them be)
    if (r || x0 > this.cx0 || y0 > this.cy0 || x1 < this.cx1 || y1 < this.cy1) this.cr = r ? r * this.k : x0 > this.cx0 + this.cr * 0.3 || y0 > this.cy0 + this.cr * 0.3 || y1 < this.cy1 - this.cr * 0.3 ? 0 : this.cr;
    this.cx0 = Math.max(this.cx0, x0); this.cy0 = Math.max(this.cy0, y0); this.cx1 = Math.min(this.cx1, x1); this.cy1 = Math.min(this.cy1, y1);
  }
  seen(x: number, y: number, w: number, h: number): boolean {
    const x0 = this.ox + x * this.k, y0 = this.oy + y * this.k;
    return this.a > 0.003 && x0 < this.cx1 && y0 < this.cy1 && x0 + w * this.k > this.cx0 && y0 + h * this.k > this.cy0;
  }

  // ---- the pieces ---------------------------------------------------------------------------------
  private put(kind: number, x: number, y: number, w: number, h: number, r: number, soft: number, tex: number, ink: Ink, ink2: Ink, turn: number, p0: number, p1: number, u0 = 0, v0 = 0, u1 = 1, v1 = 1): void {
    if (this.batch.n === ROOM) this.nextBatch();
    const b = this.batch, d = b.data, i = b.n++ * STRIDE, a = this.a / 255;
    d[i] = x; d[i + 1] = y; d[i + 2] = w; d[i + 3] = h;
    d[i + 4] = u0; d[i + 5] = v0; d[i + 6] = u1; d[i + 7] = v1;
    d[i + 8] = (ink >>> 24) / 255; d[i + 9] = ((ink >>> 16) & 255) / 255; d[i + 10] = ((ink >>> 8) & 255) / 255; d[i + 11] = kind === KIND.blur ? (ink & 255) / 255 : (ink & 255) * a;
    d[i + 12] = (ink2 >>> 24) / 255; d[i + 13] = ((ink2 >>> 16) & 255) / 255; d[i + 14] = ((ink2 >>> 8) & 255) / 255; d[i + 15] = (ink2 & 255) * a;
    d[i + 16] = r; d[i + 17] = soft; d[i + 18] = kind; d[i + 19] = tex;
    d[i + 20] = this.cx0; d[i + 21] = this.cy0; d[i + 22] = this.cx1; d[i + 23] = this.cy1;
    d[i + 24] = this.cr; d[i + 25] = turn; d[i + 26] = p0; d[i + 27] = p1;
  }
  private shape(kind: number, x: number, y: number, w: number, h: number, r: number, soft: number, ink: Ink, ink2: Ink, p0: number, p1: number): void {
    if (w <= 0 || h <= 0 || !this.seen(x - soft * 1.6, y - soft * 1.6, w + soft * 3.2, h + soft * 3.2)) return;
    const k = this.k;
    this.put(kind, this.ox + x * k, this.oy + y * k, w * k, h * k, r * k, soft * k, 0, ink, ink2, 0, p0, p1);
  }
  box(x: number, y: number, w: number, h: number, r: number, ink: Ink): void { if (ink & 255) this.shape(KIND.box, x, y, w, h, r, 0, ink, 0, 0, 0); }
  blend(x: number, y: number, w: number, h: number, r: number, from: Ink, to: Ink, dx: number, dy: number): void { this.shape(KIND.box, x, y, w, h, r, 0, from, to, dx, dy); }
  edge(x: number, y: number, w: number, h: number, r: number, t: number, ink: Ink): void { if (ink & 255) this.shape(KIND.edge, x, y, w, h, r, Math.max(t, 1 / this.k), ink, 0, 0, 0); }
  shadow(x: number, y: number, w: number, h: number, r: number, soft: number, ink: Ink): void { this.shape(KIND.shadow, x, y, w, h, r, soft, ink, 0, 0, 0); }
  frost(x: number, y: number, w: number, h: number, r: number, tint: Ink, k = 1): void { this.shape(KIND.blur, x, y, w, h, r, 0, tint, Math.round(255 * k), 0, 0); }
  arc(x: number, y: number, d: number, t: number, from: number, sweep: number, ink: Ink): void { if (sweep > 0.001) this.shape(KIND.arc, x, y, d, d, 0, t, ink, 0, from, Math.min(sweep, 6.2831)); }

  line(x0: number, y0: number, x1: number, y1: number, t: number, ink: Ink): void {
    const x = Math.min(x0, x1) - t, y = Math.min(y0, y1) - t;
    if (!this.seen(x, y, Math.abs(x1 - x0) + t * 2, Math.abs(y1 - y0) + t * 2)) return;
    const k = this.k, w = (Math.hypot(x1 - x0, y1 - y0) + t) * k, h = t * k;
    this.put(KIND.box, this.ox + ((x0 + x1) / 2) * k - w / 2, this.oy + ((y0 + y1) / 2) * k - h / 2, w, h, h / 2, 0, 0, ink, 0, Math.atan2(y1 - y0, x1 - x0), 0, 0);
  }

  picture(p: Pic, x: number, y: number, w: number, h: number, r = 0, alpha = 1, zoom = 1, turn = 0): void {
    // (the middle of it that has the box's shape)
    const want = w / h, u = Math.min(1, want / p.ratio) / zoom / 2, v = Math.min(1, p.ratio / want) / zoom / 2;
    this.pic(p, x, y, w, h, r, alpha, turn, 0.5 - u, 0.5 - v, 0.5 + u, 0.5 + v);
  }
  patch(p: Pic, x: number, y: number, w: number, h: number, u0: number, v0: number, u1: number, v1: number, alpha = 1): void { this.pic(p, x, y, w, h, 0, alpha, 0, u0, v0, u1, v1); }
  private pic(p: Pic, x: number, y: number, w: number, h: number, r: number, alpha: number, turn: number, u0: number, v0: number, u1: number, v1: number): void {
    if (!p.texture || !p.ready || !this.seen(x, y, w, h)) return;
    let slot = this.batch.slot(p.texture);
    if (slot < 0) { this.nextBatch(); slot = this.batch.slot(p.texture); }
    const k = this.k, up = p.texture.flipY || (p.texture as { isRenderTargetTexture?: boolean }).isRenderTargetTexture;
    this.put(KIND.picture, this.ox + x * k, this.oy + y * k, w * k, h * k, r * k, 0, slot, (0xffffff00 | Math.round(alpha * 255)) >>> 0, 0, turn, p.premultiplied ? 1 : 0, 0, p.mirrored ? 1 - u0 : u0, up ? 1 - v0 : v0, p.mirrored ? 1 - u1 : u1, up ? 1 - v1 : v1);
  }

  // ---- stencils -----------------------------------------------------------------------------------
  private canvas: HTMLCanvasElement | null = null;
  private g: CanvasRenderingContext2D | null = null;
  private page = 0; private shelfX = 0; private shelfY = 0; private shelfH = 0;
  /** each page's age: a stencil made before its page was cleared isn't there any more */
  private readonly born = new Array<number>(GLYPH_PAGES).fill(0);
  /** the frame each page was last drawn from */
  private readonly drawn = new Array<number>(GLYPH_PAGES).fill(-1);
  private clock = 0;
  private spent = 0; private made = 0;
  private get full(): boolean { return this.spent > BUDGET && this.made >= LEAST; }

  mark(m: Mark, x: number, y: number, ink: Ink, k = 1, turn = 0): boolean {
    if (!this.seen(x - m.over, y - m.over, m.w * k + m.over * 2, m.h * k + m.over * 2)) return true;
    if (!this.has(m)) {
      if (this.full) { this.owing = true; return false; }
      this.make(m);
    }
    const s = this.k * k, grown = s / m.at, over = Math.round(m.over * m.at);
    let px = this.ox + x * this.k - over * grown, py = this.oy + y * this.k - over * grown;
    // (at its own size: on whole pixels, so it's as sharp as it was drawn)
    if (Math.abs(grown - 1) < 1e-4 && !turn) { px = Math.round(px); py = Math.round(py); }
    this.drawn[m.page] = this.clock;
    this.put(KIND.glyph, px, py, m.pw * grown, m.ph * grown, 0, 0, m.page, ink, 0, turn, 0, 0, m.u0, m.v0, m.u1, m.v1);
    return true;
  }
  private has(m: Mark): boolean { return m.page >= 0 && m.born === this.born[m.page] && (m.at === this.scale || Math.abs(m.at / this.scale - 1) < 0.001); }

  /** Draw a stencil ahead of its being needed; false when this frame's time is up. */
  ahead(m: Mark): boolean {
    if (this.has(m)) return true;
    if (this.full) return false;
    this.make(m);
    return true;
  }

  private make(m: Mark): void {
    const t0 = performance.now(), s = this.scale, over = Math.round(m.over * s);
    const w = Math.min(PAGE_W, Math.ceil(m.w * s) + over * 2), h = Math.min(PAGE_H, Math.ceil(m.h * s) + over * 2);
    if (this.shelfX + w > PAGE_W) { this.shelfX = 0; this.shelfY += this.shelfH + 1; this.shelfH = 0; }
    if (this.shelfY + h > PAGE_H) this.turnPage();
    const x = this.shelfX, y = this.shelfY;
    this.shelfX += w + 1;
    this.shelfH = Math.max(this.shelfH, h);
    if (!this.canvas) { this.canvas = document.createElement("canvas"); this.canvas.width = 512; this.canvas.height = 128; }
    const c = this.canvas;
    if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); this.g = null; }
    // (kept in the computer's own memory: it's sent on at once, and never shown itself)
    const g = this.g ??= c.getContext("2d", { willReadFrequently: true })!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.setTransform(s, 0, 0, s, over, over);
    g.fillStyle = g.strokeStyle = "#fff";
    // (whatever it's drawn with is put back: the next one starts afresh)
    g.save();
    m.draw(g);
    g.restore();
    const gl = this.renderer.getContext() as WebGL2RenderingContext, st = this.renderer.state as unknown as { activeTexture(u?: number): void; bindTexture(t: number, x: unknown): void; pixelStorei?(n: number, v: number | boolean): void };
    const store = (n: number, v: number | boolean) => { if (st.pixelStorei) st.pixelStorei(n, v); else gl.pixelStorei(n, v as number); };
    st.activeTexture(gl.TEXTURE0);
    st.bindTexture(gl.TEXTURE_2D, (this.renderer.properties.get(this.pages[this.page]!) as { __webglTexture: WebGLTexture }).__webglTexture);
    store(gl.UNPACK_FLIP_Y_WEBGL, false);
    store(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    store(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RED, gl.UNSIGNED_BYTE, c);
    m.page = this.page; m.born = this.born[this.page]!; m.at = s;
    m.u0 = x / PAGE_W; m.v0 = y / PAGE_H; m.u1 = (x + w) / PAGE_W; m.v1 = (y + h) / PAGE_H; m.pw = w; m.ph = h;
    this.stats.marks++;
    const ms = performance.now() - t0;
    this.stats.ms += ms;
    this.spent += ms; this.made++;
  }

  /** The next page of stencils, wiped: what was on it is drawn again if it's still wanted. */
  private turnPage(): void {
    this.page = (this.page + 1) % GLYPH_PAGES;
    // (something gathered this frame is from it: drawn first)
    if (this.drawn[this.page] === this.clock && this.target) this.flush(false);
    this.born[this.page]!++;
    this.shelfX = this.shelfY = this.shelfH = 0;
  }

  private newPage(): THREE.DataTexture {
    const t = new THREE.DataTexture(new Uint8Array(PAGE_W * PAGE_H), PAGE_W, PAGE_H, THREE.RedFormat, THREE.UnsignedByteType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    this.renderer.initTexture(t);
    return t;
  }

  /** Get the shader made (as the game loads, not as the phone first comes out). */
  compile(): void {
    const v = this.batches[0]!.mesh;
    v.visible = true;
    this.renderer.compile(v, this.camera);
    v.visible = false;
    this.renderer.compile(this.soft, this.camera);
  }

  /** The graphics card lost everything: the stencils are drawn again as they're wanted. */
  lost(): void {
    for (let i = 0; i < GLYPH_PAGES; i++) { this.pages[i]!.dispose(); this.pages[i] = this.newPage(); this.shared[`uPage${i}`]!.value = this.pages[i]; this.born[i]!++; }
    this.page = this.shelfX = this.shelfY = this.shelfH = 0;
  }

  /** bytes on the graphics card */
  get bytes(): number { return GLYPH_PAGES * PAGE_W * PAGE_H + this.small.reduce((n, t) => n + t.width * t.height * 4, 0) + this.batches.length * ROOM * STRIDE * 4; }

  dispose(): void {
    for (const t of this.pages) t.dispose();
    for (const t of this.small) t.dispose();
    for (const b of this.batches) b.dispose();
    this.soft.geometry.dispose();
    this.soft.material.dispose();
    this.blank.dispose();
    this.small = [];
  }
}
