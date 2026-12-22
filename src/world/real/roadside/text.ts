/**
 * The lettered faces of real-size Kuwait's roadside signs: the overhead signs' green panels (Arabic over
 * English, the route's number, the arrow) and the street name plates (green on the main roads, blue on
 * the streets), drawn into one picture a tile, and the quads that show them.
 *
 * Why not the Kit's sign picture: that one's shared by the whole game and never lets go of a sign, and
 * the country's thousands of street names and exit panels would fill it. A tile's picture is made when
 * the tile comes near and freed when it goes.
 *
 * The quads carry the Kit's attributes (colour, `aFx` glow) and are drawn with the Kit's sign material
 * made over for the picture (`lit(…, { kit: true })`): fog, the clouds' shade and the night glow as on
 * every other sign.
 */
import * as THREE from "three";
import { lit } from "../../env/shared";
import type { Panel } from "./data";

export type PageItem =
  | { kind: "panel"; panel: Panel; aspect: number }
  | { kind: "plate"; ar: string; en: string; main: boolean; aspect: number };

const PANEL_H = 128, PLATE_H = 56, PAGE_W = 1024;
const GREEN = "#0f6a3a", BLUE = "#1c4f9c";
const AR_FONT = '"Noto Kufi Arabic", "Noto Sans Arabic", "Geeza Pro", "Segoe UI", Tahoma, Arial, sans-serif';
const EN_FONT = '"Helvetica Neue", Arial, sans-serif';

/** where each item went (u0, v0, u1, v1) and the page's size, px: laid out before anything's drawn */
export function layoutPage(items: readonly PageItem[], width = PAGE_W): { rects: [number, number, number, number][]; boxes: [number, number, number, number][]; w: number; h: number } {
  let x = 0, y = 0, row = 0;
  const px: [number, number][] = [], sizes: [number, number][] = [];
  for (const it of items) {
    const h = it.kind === "panel" ? PANEL_H : PLATE_H, w = Math.max(32, Math.min(width - 4, Math.round(h * it.aspect)));
    if (x + w + 2 > width) { x = 0; y += row + 2; row = 0; }
    px.push([x + 1, y + 1]);
    sizes.push([w, h]);
    x += w + 2;
    row = Math.max(row, h);
  }
  const H = Math.max(4, Math.ceil((y + row + 2) / 4) * 4);
  const rects = px.map(([x0, y0], i): [number, number, number, number] => {
    const [w, h] = sizes[i]!;
    return [x0 / width, 1 - (y0 + h) / H, (x0 + w) / width, 1 - y0 / H];
  });
  return { rects, boxes: px.map(([a, b], i) => [a, b, sizes[i]![0], sizes[i]![1]]), w: width, h: H };
}

function fit(g: CanvasRenderingContext2D, text: string, px: number, room: number, font: (s: number) => string): void {
  g.font = font(px);
  const wide = g.measureText(text).width;
  if (wide > room) g.font = font(Math.max(9, Math.floor(px * room / wide)));
}

/** an arrow, white: straight up (0) or up and off to the right (1), its middle at (cx, cy), `s` high */
function arrow(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, kind: 0 | 1): void {
  g.save();
  g.translate(cx, cy);
  if (kind === 1) g.rotate(Math.PI / 4);
  g.fillStyle = "#ffffff";
  g.beginPath();
  const hw = s * 0.32, sh = s * 0.11;
  g.moveTo(0, -s / 2);
  g.lineTo(hw, -s / 2 + hw);
  g.lineTo(sh, -s / 2 + hw);
  g.lineTo(sh, s / 2);
  g.lineTo(-sh, s / 2);
  g.lineTo(-sh, -s / 2 + hw);
  g.lineTo(-hw, -s / 2 + hw);
  g.closePath();
  g.fill();
  g.restore();
}

function drawPanel(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, [ar, en, ref, dir]: Panel): void {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = GREEN;
  g.fillRect(x, y, w, h);
  g.strokeStyle = "#ffffff"; g.lineWidth = 4;
  g.beginPath(); g.roundRect(x + 5, y + 5, w - 10, h - 10, 8); g.stroke();
  // (the route's number: a white shield on the left; the arrow along the bottom, under the words)
  let left = x + 12;
  const right = x + w - 12, arrowH = h * 0.26;
  if (ref) {
    const bw = Math.min(w * 0.26, h * 0.55), bh = h * 0.36, by = y + h * 0.18;
    g.fillStyle = "#ffffff";
    g.beginPath(); g.roundRect(left, by, bw, bh, 6); g.fill();
    g.strokeStyle = "#13202b"; g.lineWidth = 3;
    g.beginPath(); g.roundRect(left + 4, by + 4, bw - 8, bh - 8, 4); g.stroke();
    g.fillStyle = "#13202b"; g.textAlign = "center"; g.textBaseline = "middle";
    fit(g, ref, Math.round(bh * 0.62), bw - 12, s => `700 ${s}px ${EN_FONT}`);
    g.fillText(ref, left + bw / 2, by + bh / 2 + 1);
    left += bw + 10;
  }
  const mid = (left + right) / 2, room = right - left;
  g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle";
  const textH = h - arrowH - 14;
  if (ar) { g.direction = "rtl"; fit(g, ar, Math.round(textH * 0.4), room, s => `700 ${s}px ${AR_FONT}`); g.fillText(ar, mid, y + 10 + textH * (en ? 0.3 : 0.5)); }
  if (en) { g.direction = "ltr"; fit(g, en, Math.round(textH * 0.3), room, s => `600 ${s}px ${EN_FONT}`); g.fillText(en, mid, y + 10 + textH * (ar ? 0.76 : 0.5)); }
  arrow(g, dir === 1 ? x + w - 12 - arrowH * 0.8 : x + w / 2, y + h - 10 - arrowH / 2, arrowH, dir);
  g.restore();
}

function drawPlate(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ar: string, en: string, main: boolean): void {
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = main ? GREEN : BLUE;
  g.fillRect(x, y, w, h);
  g.strokeStyle = "#ffffff"; g.lineWidth = 2.5;
  g.strokeRect(x + 3, y + 3, w - 6, h - 6);
  g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle";
  const both = !!ar && !!en, room = w - 14;
  if (ar) { g.direction = "rtl"; fit(g, ar, Math.round(h * (both ? 0.36 : 0.5)), room, s => `700 ${s}px ${AR_FONT}`); g.fillText(ar, x + w / 2, y + h * (both ? 0.33 : 0.52)); }
  if (en) { g.direction = "ltr"; fit(g, en, Math.round(h * (both ? 0.27 : 0.42)), room, s => `600 ${s}px ${EN_FONT}`); g.fillText(en, x + w / 2, y + h * (both ? 0.74 : 0.52)); }
  g.restore();
}

/** a tile's picture: every item drawn, one a step, as a texture (null where there's no canvas: the tests) */
export function* drawPage(items: readonly PageItem[]): Generator<void, { texture: THREE.CanvasTexture | null; rects: [number, number, number, number][] }, unknown> {
  const lay = layoutPage(items);
  if (typeof document === "undefined" || !items.length) return { texture: null, rects: lay.rects };
  const canvas = document.createElement("canvas");
  canvas.width = lay.w; canvas.height = lay.h;
  const g = canvas.getContext("2d");
  if (!g) return { texture: null, rects: lay.rects };
  for (const [i, it] of items.entries()) {
    yield;
    const [x, y, w, h] = lay.boxes[i]!;
    if (it.kind === "panel") drawPanel(g, x, y, w, h, it.panel);
    else drawPlate(g, x, y, w, h, it.ar, it.en, it.main);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, rects: lay.rects };
}

/** the material a tile's picture is drawn with (the Kit's sign material, made over for it) */
export function pageMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  return lit(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.6, metalness: 0 }), { kit: true });
}

/**
 * The lettered quads, in a frame of the world each (the Kit's: its +z turned by `yaw` to (sin, cos)),
 * corners relative to `origin` (the tile's corner): one mesh when done.
 */
export class Quads {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];
  constructor(private readonly origin: readonly [number, number]) {}

  get count(): number { return this.idx.length / 6; }

  /**
   * A face `w` × `h`, its bottom middle at (lx, ly, lz) of the frame at (x, y, z) turned `yaw`, facing
   * the frame's +z (`back`: −z, read from behind)
   */
  add(x: number, y: number, z: number, yaw: number, lx: number, ly: number, lz: number, w: number, h: number, r: readonly [number, number, number, number], back = false): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), i = this.pos.length / 3, f = back ? -1 : 1;
    const put = (u: number, v: number) => {
      const px = lx + u, py = ly + v;
      this.pos.push(x + px * c + lz * s - this.origin[0], y + py, z - px * s + lz * c - this.origin[1]);
      this.nor.push(s * f, 0, c * f);
    };
    const [u0, v0, u1, v1] = r, hw = w / 2;
    if (!back) { put(-hw, 0); put(hw, 0); put(hw, h); put(-hw, h); }
    else { put(hw, 0); put(-hw, 0); put(-hw, h); put(hw, h); }
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  /** the mesh (glowing a little at night: `night` of the Kit's 0 … 1) */
  mesh(material: THREE.Material, night = 0.3): THREE.Mesh | null {
    const n = this.pos.length / 3;
    if (!n) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(n * 3).fill(255), 3, true));
    const fx = new Uint8Array(n * 2);
    for (let k = 0; k < n; k++) fx[k * 2] = Math.round(0.5 * Math.min(1, night) * 255);
    g.setAttribute("aFx", new THREE.BufferAttribute(fx, 2, true));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.position.set(this.origin[0], 0, this.origin[1]);
    m.receiveShadow = true;
    return m;
  }
}
