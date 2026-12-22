/**
 * A canvas for tests: a 2D context that keeps what's drawn on it (the boxes of every fill, stroke,
 * text and picture, in the canvas' own pixels) and can write it out as an SVG picture, so drawing
 * code can be checked, and looked at, with no browser. It knows the part of the 2D context the map
 * and its icons use: paths, Path2D, transforms, clips, dashes, text, gradients, pictures of other
 * canvases and pixels put straight in.
 */
type M = [number, number, number, number, number, number];
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const r2 = (v: number) => Math.round(v * 100) / 100;

export interface Box { x0: number; y0: number; x1: number; y1: number }
/** one thing drawn: what, and the box it covers (canvas pixels) */
export interface Op extends Box { kind: "fill" | "stroke" | "text" | "image"; text?: string; source?: unknown }

/** a path's commands in its own space */
class Cmds {
  d = "";
  pts: number[] = [];
  private has = false;
  private sx = 0; private sy = 0; private cx = 0; private cy = 0;
  move(x: number, y: number): void { this.d += `M${r2(x)} ${r2(y)}`; this.pts.push(x, y); this.has = true; this.sx = this.cx = x; this.sy = this.cy = y; }
  line(x: number, y: number): void { if (!this.has) return this.move(x, y); this.d += `L${r2(x)} ${r2(y)}`; this.pts.push(x, y); this.cx = x; this.cy = y; }
  cubic(a: number, b: number, c: number, d: number, x: number, y: number): void {
    if (!this.has) this.move(a, b);
    this.d += `C${r2(a)} ${r2(b)} ${r2(c)} ${r2(d)} ${r2(x)} ${r2(y)}`;
    // (the curve stays inside its control points: near enough for a box)
    this.pts.push(a, b, c, d, x, y); this.cx = x; this.cy = y;
  }
  quad(a: number, b: number, x: number, y: number): void {
    if (!this.has) this.move(a, b);
    this.cubic(this.cx + (a - this.cx) * 2 / 3, this.cy + (b - this.cy) * 2 / 3, x + (a - x) * 2 / 3, y + (b - y) * 2 / 3, x, y);
  }
  close(): void { if (this.has) { this.d += "Z"; this.cx = this.sx; this.cy = this.sy; } }
}

/** the path-building half of a context or a Path2D: every point goes through `at` first */
class PathBuilder {
  protected cmds = new Cmds();
  protected at(x: number, y: number): [number, number] { return [x, y]; }
  moveTo(x: number, y: number): void { this.cmds.move(...this.at(x, y)); }
  lineTo(x: number, y: number): void { this.cmds.line(...this.at(x, y)); }
  closePath(): void { this.cmds.close(); }
  bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number): void { this.cmds.cubic(...this.at(a, b), ...this.at(c, d), ...this.at(x, y)); }
  quadraticCurveTo(a: number, b: number, x: number, y: number): void { this.cmds.quad(...this.at(a, b), ...this.at(x, y)); }
  rect(x: number, y: number, w: number, h: number): void { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
  roundRect(x: number, y: number, w: number, h: number, radii: number | number[] = 0): void {
    const r = Math.min(Array.isArray(radii) ? radii[0] ?? 0 : radii, Math.abs(w) / 2, Math.abs(h) / 2);
    if (!(r > 0)) return this.rect(x, y, w, h);
    this.moveTo(x + r, y); this.lineTo(x + w - r, y); this.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
    this.lineTo(x + w, y + h - r); this.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    this.lineTo(x + r, y + h); this.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    this.lineTo(x, y + r); this.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5); this.closePath();
  }
  arc(cx: number, cy: number, r: number, a0: number, a1: number, ccw = false): void { this.ellipse(cx, cy, r, r, 0, a0, a1, ccw); }
  ellipse(cx: number, cy: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw = false): void {
    const T = Math.PI * 2;
    let sweep = a1 - a0;
    if (!ccw) { if (sweep >= T) sweep = T; else if (sweep < 0) sweep = ((sweep % T) + T) % T; }
    else if (sweep <= -T) sweep = -T; else if (sweep > 0) sweep = ((sweep % T) - T) % T;
    const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9)), step = sweep / n, k = 4 / 3 * Math.tan(step / 4);
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const p = (a: number, da: number): [number, number] => {
      // a point on the ellipse at angle a, pushed `da` along its tangent
      const ux = Math.cos(a) - da * Math.sin(a), uy = Math.sin(a) + da * Math.cos(a);
      return [cx + ux * rx * cr - uy * ry * sr, cy + ux * rx * sr + uy * ry * cr];
    };
    this.lineTo(...p(a0, 0));
    for (let i = 0; i < n; i++) { const a = a0 + step * i, b = a + step; this.bezierCurveTo(...p(a, k), ...p(b, -k), ...p(b, 0)); }
  }
}

export class FakePath2D extends PathBuilder {
  get d(): string { return this.cmds.d; }
  get pts(): number[] { return this.cmds.pts; }
}

class Gradient {
  stops: [number, string][] = [];
  constructor(readonly kind: "linear" | "radial", readonly at: number[]) {}
  addColorStop(o: number, c: string): void { this.stops.push([o, c]); }
}

interface State {
  m: M; fillStyle: string | Gradient; strokeStyle: string | Gradient; lineWidth: number; lineCap: string; lineJoin: string; dash: number[]; globalAlpha: number;
  font: string; textAlign: string; textBaseline: string; letterSpacing: string; direction: string; clip: string;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
let ids = 0;

/** how wide a line of text is, about (no fonts here: an average letter of the size and weight) */
export function textWidth(text: string, font: string, spacing = 0): number {
  const f = parseFont(font);
  let w = 0;
  for (const ch of text) w += /[\u0600-\u06ff]/.test(ch) ? 0.5 : /[ilI.,'·:;|!]/.test(ch) ? 0.3 : /[mwMW]/.test(ch) ? 0.86 : /[A-Z0-9]/.test(ch) ? 0.66 : ch === " " ? 0.3 : 0.56;
  return w * f.size * (f.weight >= 600 ? 1.04 : 1) + spacing * [...text].length;
}
function parseFont(font: string): { italic: boolean; weight: number; size: number; serif: boolean } {
  const m = /(italic\s+)?(?:(\d{3}|bold|normal)\s+)?([\d.]+)px\s+(.*)/.exec(font);
  const w = m?.[2];
  return { italic: !!m?.[1], weight: w === "bold" ? 700 : w && w !== "normal" ? Number(w) : 400, size: Number(m?.[3] ?? 10), serif: /^\s*"?(Georgia|Times|serif)/.test(m?.[4] ?? "") };
}

export class SvgCtx extends PathBuilder {
  private s: State = { m: [1, 0, 0, 1, 0, 0], fillStyle: "#000", strokeStyle: "#000", lineWidth: 1, lineCap: "butt", lineJoin: "miter", dash: [], globalAlpha: 1, font: "10px sans-serif", textAlign: "start", textBaseline: "alphabetic", letterSpacing: "0px", direction: "ltr", clip: "" };
  private readonly stack: State[] = [];
  /** the picture so far, as SVG elements, and what it needs defined */
  out: string[] = [];
  defs: string[] = [];
  /** everything drawn, in order */
  ops: Op[] = [];
  /** the canvases whose pixels were drawn in (their pictures are put in when the SVG is written) */
  readonly pictures = new Set<SvgCanvas>();
  imageSmoothingEnabled = true;
  imageSmoothingQuality = "low";
  shadowBlur = 0; shadowColor = ""; shadowOffsetX = 0; shadowOffsetY = 0; filter = "none"; globalCompositeOperation = "source-over"; miterLimit = 10;
  constructor(readonly canvas: SvgCanvas) { super(); }

  // ---- state ----
  get fillStyle(): string | Gradient { return this.s.fillStyle; } set fillStyle(v: string | Gradient) { this.s.fillStyle = v; }
  get strokeStyle(): string | Gradient { return this.s.strokeStyle; } set strokeStyle(v: string | Gradient) { this.s.strokeStyle = v; }
  get lineWidth(): number { return this.s.lineWidth; } set lineWidth(v: number) { this.s.lineWidth = v; }
  get lineCap(): string { return this.s.lineCap; } set lineCap(v: string) { this.s.lineCap = v; }
  get lineJoin(): string { return this.s.lineJoin; } set lineJoin(v: string) { this.s.lineJoin = v; }
  get globalAlpha(): number { return this.s.globalAlpha; } set globalAlpha(v: number) { this.s.globalAlpha = v; }
  get font(): string { return this.s.font; } set font(v: string) { this.s.font = v; }
  get textAlign(): string { return this.s.textAlign; } set textAlign(v: string) { this.s.textAlign = v; }
  get textBaseline(): string { return this.s.textBaseline; } set textBaseline(v: string) { this.s.textBaseline = v; }
  get letterSpacing(): string { return this.s.letterSpacing; } set letterSpacing(v: string) { this.s.letterSpacing = v; }
  get direction(): string { return this.s.direction; } set direction(v: string) { this.s.direction = v; }
  setLineDash(d: number[]): void { this.s.dash = d.slice(); }
  getLineDash(): number[] { return this.s.dash.slice(); }
  save(): void { this.stack.push({ ...this.s, m: [...this.s.m] as M, dash: this.s.dash.slice() }); }
  restore(): void { const s = this.stack.pop(); if (s) this.s = s; }
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void { this.s.m = [a, b, c, d, e, f]; }
  resetTransform(): void { this.s.m = [1, 0, 0, 1, 0, 0]; }
  getTransform(): { a: number; b: number; c: number; d: number; e: number; f: number } { const [a, b, c, d, e, f] = this.s.m; return { a, b, c, d, e, f }; }
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void { this.s.m = mul(this.s.m, [a, b, c, d, e, f]); }
  translate(x: number, y: number): void { this.transform(1, 0, 0, 1, x, y); }
  scale(x: number, y: number): void { this.transform(x, 0, 0, y, 0, 0); }
  rotate(a: number): void { this.transform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0); }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): Gradient { return new Gradient("linear", [x0, y0, x1, y1]); }
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): Gradient { return new Gradient("radial", [x0, y0, r0, x1, y1, r1]); }

  // ---- paths ----
  protected override at(x: number, y: number): [number, number] { const m = this.s.m; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  beginPath(): void { this.cmds = new Cmds(); }
  private matrix(): string { return `matrix(${this.s.m.map(v => +v.toFixed(5)).join(" ")})`; }
  private zoom(): number { const m = this.s.m; return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); }
  private paint(v: string | Gradient): string {
    if (typeof v === "string") return esc(v);
    const id = `g${ids++}`, stops = v.stops.map(([o, c]) => `<stop offset="${o}" stop-color="${esc(c)}"/>`).join(""), a = v.at;
    this.defs.push(v.kind === "linear"
      ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" gradientTransform="${this.matrix()}" x1="${a[0]}" y1="${a[1]}" x2="${a[2]}" y2="${a[3]}">${stops}</linearGradient>`
      : `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" gradientTransform="${this.matrix()}" fx="${a[0]}" fy="${a[1]}" fr="${a[2]}" cx="${a[3]}" cy="${a[4]}" r="${a[5]}">${stops}</radialGradient>`);
    return `url(#${id})`;
  }
  private common(): string { return (this.s.globalAlpha < 1 ? ` opacity="${r2(this.s.globalAlpha)}"` : "") + (this.s.clip ? ` clip-path="url(#${this.s.clip})"` : ""); }
  private strokeAttrs(width: number): string {
    return ` stroke-width="${+width.toFixed(4)}" stroke-linecap="${this.s.lineCap}" stroke-linejoin="${this.s.lineJoin}"` + (this.s.dash.length ? ` stroke-dasharray="${this.s.dash.map(v => +(v * width / this.s.lineWidth).toFixed(4)).join(" ")}"` : "");
  }
  /** the box of some points (through a matrix), grown by `grow` */
  private box(pts: number[], m: M | null, grow: number): Box {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (let k = 0; k + 1 < pts.length; k += 2) {
      const x = m ? m[0] * pts[k]! + m[2] * pts[k + 1]! + m[4] : pts[k]!, y = m ? m[1] * pts[k]! + m[3] * pts[k + 1]! + m[5] : pts[k + 1]!;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
    }
    return { x0: b.x0 - grow, y0: b.y0 - grow, x1: b.x1 + grow, y1: b.y1 + grow };
  }
  fill(a?: FakePath2D | string, _rule?: string): void {
    const path = a instanceof FakePath2D ? a : null;
    const d = path ? path.d : this.cmds.d;
    if (!d) return;
    this.out.push(`<path d="${d}"${path ? ` transform="${this.matrix()}"` : ""} fill="${this.paint(this.s.fillStyle)}" fill-rule="${a === "evenodd" || _rule === "evenodd" ? "evenodd" : "nonzero"}"${this.common()}/>`);
    this.ops.push({ kind: "fill", ...this.box(path ? path.pts : this.cmds.pts, path ? this.s.m : null, 0) });
  }
  stroke(path?: FakePath2D): void {
    const d = path ? path.d : this.cmds.d;
    if (!d) return;
    const w = path ? this.s.lineWidth : this.s.lineWidth * this.zoom();
    this.out.push(`<path d="${d}"${path ? ` transform="${this.matrix()}"` : ""} fill="none" stroke="${this.paint(this.s.strokeStyle)}"${this.strokeAttrs(w)}${this.common()}/>`);
    this.ops.push({ kind: "stroke", ...this.box(path ? path.pts : this.cmds.pts, path ? this.s.m : null, this.s.lineWidth * this.zoom() / 2) });
  }
  clip(path?: FakePath2D): void {
    const id = `c${ids++}`, d = path ? path.d : this.cmds.d;
    this.defs.push(`<clipPath id="${id}"${this.s.clip ? ` clip-path="url(#${this.s.clip})"` : ""}><path d="${d}"${path ? ` transform="${this.matrix()}"` : ""}/></clipPath>`);
    this.s.clip = id;
  }
  fillRect(x: number, y: number, w: number, h: number): void { const keep = this.cmds; this.beginPath(); this.rect(x, y, w, h); this.fill(); this.cmds = keep; }
  strokeRect(x: number, y: number, w: number, h: number): void { const keep = this.cmds; this.beginPath(); this.rect(x, y, w, h); this.stroke(); this.cmds = keep; }
  clearRect(x: number, y: number, w: number, h: number): void {
    // (the whole canvas wiped: start again)
    if (x <= 0 && y <= 0 && w >= this.canvas.width && h >= this.canvas.height && this.s.m[0] === 1 && this.s.m[3] === 1) { this.out = []; this.ops = []; this.canvas.pixels = null; }
  }

  // ---- text ----
  measureText(t: string): { width: number } { return { width: textWidth(t, this.s.font, parseFloat(this.s.letterSpacing) || 0) }; }
  private text(t: string, x: number, y: number, stroke: boolean): void {
    const f = parseFont(this.s.font), sp = parseFloat(this.s.letterSpacing) || 0, w = textWidth(t, this.s.font, sp);
    const al = this.s.textAlign, anchor = al === "center" ? "middle" : al === "right" || al === "end" ? "end" : "start";
    const dy = this.s.textBaseline === "middle" ? f.size * 0.35 : this.s.textBaseline === "top" || this.s.textBaseline === "hanging" ? f.size * 0.8 : this.s.textBaseline === "bottom" ? -f.size * 0.2 : 0;
    const paintAttr = stroke ? `fill="none" stroke="${this.paint(this.s.strokeStyle)}"${this.strokeAttrs(this.s.lineWidth)}` : `fill="${this.paint(this.s.fillStyle)}"`;
    this.out.push(`<text transform="${this.matrix()}" x="${r2(x)}" y="${r2(y + dy)}" font-family="${f.serif ? "DejaVu Serif, serif" : "Inter, DejaVu Sans, sans-serif"}" font-size="${f.size}" font-weight="${f.weight}"${f.italic ? ` font-style="italic"` : ""}${sp ? ` letter-spacing="${sp}"` : ""} text-anchor="${anchor}" ${paintAttr}${this.common()}>${esc(t)}</text>`);
    const x0 = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x, grow = stroke ? this.s.lineWidth / 2 : 0;
    this.ops.push({ kind: "text", text: t, ...this.box([x0 - grow, y + dy - f.size * 0.8 - grow, x0 + w + grow, y + dy + f.size * 0.25 + grow, x0 - grow, y + dy + f.size * 0.25 + grow, x0 + w + grow, y + dy - f.size * 0.8 - grow], this.s.m, 0) });
  }
  fillText(t: string, x: number, y: number): void { this.text(t, x, y, false); }
  strokeText(t: string, x: number, y: number): void { this.text(t, x, y, true); }

  // ---- pictures ----
  createImageData(w: number, h: number): { width: number; height: number; data: Uint8ClampedArray } { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  getImageData(_x: number, _y: number, w: number, h: number): { width: number; height: number; data: Uint8ClampedArray } { return this.createImageData(w, h); }
  putImageData(img: { width: number; height: number; data: Uint8ClampedArray }): void { this.canvas.pixels = img; }
  drawImage(src: SvgCanvas, ...a: number[]): void {
    const [dx, dy, dw, dh] = a.length >= 8 ? [a[4]!, a[5]!, a[6]!, a[7]!] : [a[0]!, a[1]!, a[2] ?? src.width, a[3] ?? src.height];
    const [sx, sy, sw, sh] = a.length >= 8 ? [a[0]!, a[1]!, a[2]!, a[3]!] : [0, 0, src.width, src.height];
    this.pictures.add(src);
    // (a mark the writer swaps for the canvas' own picture)
    this.out.push(`<svg x="${r2(dx)}" y="${r2(dy)}" width="${r2(dw)}" height="${r2(dh)}" viewBox="${sx} ${sy} ${sw} ${sh}" preserveAspectRatio="none" transform="${this.matrix()}" data-canvas="${src.id}"${this.common()}></svg>`);
    this.ops.push({ kind: "image", source: src, ...this.box([dx, dy, dx + dw, dy + dh, dx, dy + dh, dx + dw, dy], this.s.m, 0) });
  }
}

export class SvgCanvas {
  readonly id = ids++;
  width = 300;
  height = 150;
  clientWidth = 0;
  clientHeight = 0;
  /** pixels put straight in (the map's painted pictures) */
  pixels: { width: number; height: number; data: Uint8ClampedArray } | null = null;
  private ctx: SvgCtx | null = null;
  readonly style: Record<string, string> = {};
  constructor(w = 300, h = 150) { this.width = w; this.height = h; }
  getContext(_kind?: string): SvgCtx { return this.ctx ??= new SvgCtx(this); }
  /** everything drawn on it so far, in order */
  get ops(): Op[] { return this.ctx?.ops ?? []; }

  /** what's inside, as SVG elements (its pixels first, then what was drawn over them) */
  private async inner(png: (px: NonNullable<SvgCanvas["pixels"]>) => Promise<string>, defs: string[], depth = 0): Promise<string> {
    let body = "";
    if (this.pixels) body += `<image width="${this.pixels.width}" height="${this.pixels.height}" href="${await png(this.pixels)}"/>`;
    if (!this.ctx) return body;
    defs.push(...this.ctx.defs);
    const byId = new Map([...this.ctx.pictures].map(c => [String(c.id), c]));
    for (const el of this.ctx.out) {
      const m = /^<svg ([^>]*) transform="([^"]*)" data-canvas="(\d+)"([^>]*)><\/svg>$/.exec(el);
      if (!m) { body += el; continue; }
      const src = byId.get(m[3]!);
      body += `<g transform="${m[2]}"${m[4]}><svg ${m[1]}>${src && depth < 4 ? await src.inner(png, defs, depth + 1) : ""}</svg></g>`;
    }
    return body;
  }

  /** the canvas as an SVG picture (`png`: pixels to a data address, for the painted pictures) */
  async toSvg(png: (px: NonNullable<SvgCanvas["pixels"]>) => Promise<string> = async () => "", background = ""): Promise<string> {
    const defs: string[] = [], body = await this.inner(png, defs);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.width}" height="${this.height}" viewBox="0 0 ${this.width} ${this.height}"><defs>${defs.join("")}</defs>${background ? `<rect width="100%" height="100%" fill="${background}"/>` : ""}${body}</svg>`;
  }
}
