/**
 * The words on real-size Kuwait's roadside signs: the overhead signs (Arabic over English, the route's
 * number in its shield, the arrow), the street name plates and the note under a limit sign before a
 * speed camera, drawn into one picture a tile, white on nothing: the plate's own colour is under it
 * (signMaterial.ts), so a letter takes one byte a texel and there's room for a picture sharp enough to
 * read from the kerb. Made when the tile comes near, freed when it goes.
 *
 * The letters: Almarai Bold for the Arabic (from the studio that drew the Gulf's road signs' Arabic) and
 * Overpass Bold for the English (the road signs' own kind of letter), both under the SIL Open Font
 * License (public/assets/signs/CREDITS.md). The browser shapes and joins the Arabic.
 */
import * as THREE from "three";
import type { Panel } from "./data";

export type PageItem =
  | { kind: "panel"; panel: Panel; aspect: number }
  | { kind: "plate"; ar: string; en: string; aspect: number }
  | { kind: "note"; aspect: number };

/** how many px high each kind is drawn, and how wide the picture: a computer's, a phone's */
export const PAGE = {
  desktop: { w: 2048, panel: 256, plate: 112, note: 112 },
  phone: { w: 1024, panel: 160, plate: 72, note: 72 },
} as const;
type Size = { w: number; panel: number; plate: number; note: number };
/** the tallest picture made; and the empty edge round each face (so none shows in another's from afar), px */
const MOST = 2048, EDGE = 4;
/** the words on the note under a limit sign before a camera */
export const NOTE_TEXT = { ar: "الطريق مراقب بالرادار", en: "SPEED CAMERA" } as const;

/** where each item goes (u0, v0, u1, v1), and the picture's size, px: laid out before anything's drawn */
export function layoutPage(items: readonly PageItem[], size: Size = PAGE.desktop): { rects: [number, number, number, number][]; boxes: [number, number, number, number][]; w: number; h: number } {
  for (let k = 1; ; k *= 0.8) {
    let x = 0, y = 0, row = 0;
    const boxes: [number, number, number, number][] = [];
    for (const it of items) {
      const h = Math.round(size[it.kind] * k), w = Math.max(16, Math.min(size.w - 2 * EDGE, Math.round(h * it.aspect)));
      if (x + w + 2 * EDGE > size.w) { x = 0; y += row; row = 0; }
      boxes.push([x + EDGE, y + EDGE, w, h]);
      x += w + 2 * EDGE;
      row = Math.max(row, h + 2 * EDGE);
    }
    const H = Math.max(4, Math.ceil((y + row) / 4) * 4);
    if (H > MOST && k > 0.2) continue;
    return { boxes, w: size.w, h: H, rects: boxes.map(([a, b, w, h]) => [a / size.w, 1 - (b + h) / H, (a + w) / size.w, 1 - b / H]) };
  }
}

// ---- the letters ---------------------------------------------------------------------------------------

const AR = '"Sign Arabic", "Noto Kufi Arabic", "Geeza Pro", "Segoe UI", Tahoma, Arial, sans-serif';
const EN = '"Sign Latin", "Helvetica Neue", Arial, sans-serif';
let fonts: "none" | "coming" | "there" = "none";

/** Have the letters fetched; true once they're there (or won't come: the system's own, then). */
export function lettersReady(): boolean {
  if (fonts === "none") {
    fonts = "coming";
    if (typeof document === "undefined" || typeof FontFace === "undefined") { fonts = "there"; return true; }
    const at = `${import.meta.env.BASE_URL}assets/signs/fonts/`;
    const get = (name: string, file: string) => new FontFace(name, `url(${at}${file}) format("woff2")`, { weight: "700" }).load().then(f => { document.fonts.add(f); }, () => {});
    const done = () => { fonts = "there"; };
    void Promise.all([get("Sign Arabic", "almarai-arabic-700-normal.woff2"), get("Sign Latin", "overpass-latin-700-normal.woff2")]).then(done);
    setTimeout(done, 6000);
  }
  return fonts === "there";
}

type G = CanvasRenderingContext2D;

/** words in the middle of (cx, cy), at most `room` wide and `tall` high: squeezed a little, then on two lines, then smaller */
function words(g: G, text: string, cx: number, cy: number, px: number, room: number, tall: number, font: string): void {
  const set = (s: number) => { g.font = `700 ${s}px ${font}`; };
  set(px);
  let lines = [text], w = g.measureText(text).width;
  if (w * 0.84 > room && text.includes(" ")) {
    // (broken where the halves are nearest alike)
    const parts = text.split(" ");
    let best = Infinity;
    for (let i = 1; i < parts.length; i++) {
      const a = parts.slice(0, i).join(" ").replace(/ \/$/, ""), b = parts.slice(i).join(" ").replace(/^\/ /, ""), m = Math.max(g.measureText(a).width, g.measureText(b).width);
      if (m < best) { best = m; lines = [a, b]; }
    }
    const s = Math.min(px, tall / 2.05);
    // (only if it's any bigger that way than small on one line)
    if (Math.min(1, room / (best * s / px * 0.84)) * s > px * room / (w * 0.84)) { px = s; set(px); w = Math.max(...lines.map(l => g.measureText(l).width)); }
    else lines = [text];
  }
  const squeeze = Math.max(0.84, Math.min(1, room / w));
  if (w * squeeze > room) { px *= room / (w * squeeze); set(px); }
  lines.forEach((l, i) => {
    g.save();
    g.translate(cx, cy + (i - (lines.length - 1) / 2) * px * 1.02);
    g.scale(squeeze, 1);
    g.fillText(l, 0, 0);
    g.restore();
  });
}

/** a road sign's arrow, its middle at (cx, cy), `s` long: straight up, or (`turn`, radians) turned to the right */
function arrow(g: G, cx: number, cy: number, s: number, turn: number): void {
  const w = s * 0.4, sh = s * 0.105, hh = s * 0.36;
  g.save();
  g.translate(cx, cy);
  g.rotate(turn);
  g.beginPath();
  g.moveTo(0, -s / 2);
  g.lineTo(w, -s / 2 + hh);
  g.lineTo(w, -s / 2 + hh + s * 0.19);
  g.lineTo(sh, -s / 2 + s * 0.23);
  g.lineTo(sh, s / 2);
  g.lineTo(-sh, s / 2);
  g.lineTo(-sh, -s / 2 + s * 0.23);
  g.lineTo(-w, -s / 2 + hh + s * 0.19);
  g.lineTo(-w, -s / 2 + hh);
  g.closePath();
  g.fill();
  g.restore();
}

const ON = "#fff", OFF = "#000";

function drawPanel(g: G, w: number, h: number, [ar, en, ref, dir]: Panel): void {
  // (the white line round it, in from the edge)
  g.strokeStyle = ON; g.lineWidth = h * 0.022;
  g.beginPath(); g.roundRect(h * 0.035, h * 0.035, w - h * 0.07, h * 0.93, h * 0.06); g.stroke();
  // the arrow and the route's shield in a column: on the right for the way off, on the left for the way on
  const colW = h * 0.48, right = dir === 1, cx = right ? w - h * 0.09 - colW / 2 : h * 0.09 + colW / 2;
  const s = ref ? h * 0.42 : h * 0.52;
  arrow(g, cx, ref ? h * 0.31 : h * 0.5, s, right ? Math.PI / 4 : 0);
  if (ref) {
    const bw = h * 0.4, bh = h * 0.32, y = h * 0.575;
    g.beginPath(); g.roundRect(cx - bw / 2, y, bw, bh, h * 0.055); g.fill();
    g.fillStyle = OFF;
    g.direction = "rtl"; words(g, "طريق", cx, y + bh * 0.24, h * 0.1, bw * 0.8, h * 0.1, AR);
    g.direction = "ltr"; words(g, ref, cx, y + bh * 0.68, h * 0.185, bw * 0.86, h * 0.18, EN);
    g.fillStyle = ON;
  }
  const x0 = right ? h * 0.1 : h * 0.1 + colW, x1 = right ? w - h * 0.1 - colW : w - h * 0.1, mid = (x0 + x1) / 2, room = x1 - x0 - h * 0.04;
  if (ar) { g.direction = "rtl"; words(g, ar, mid, h * (en ? 0.335 : 0.5), h * 0.35, room, h * 0.42, AR); }
  if (en) { g.direction = "ltr"; words(g, en, mid, h * (ar ? 0.73 : 0.52), h * 0.245, room, h * 0.35, EN); }
}

function drawPlate(g: G, w: number, h: number, ar: string, en: string): void {
  g.strokeStyle = ON; g.lineWidth = h * 0.03;
  g.beginPath(); g.roundRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9, h * 0.07); g.stroke();
  const both = !!ar && !!en, room = w - h * 0.28;
  if (ar) { g.direction = "rtl"; words(g, ar, w / 2, h * (both ? 0.35 : 0.5), h * (both ? 0.39 : 0.5), room, h * (both ? 0.42 : 0.7), AR); }
  if (en) { g.direction = "ltr"; words(g, en, w / 2, h * (both ? 0.745 : 0.53), h * (both ? 0.265 : 0.42), room, h * (both ? 0.3 : 0.7), EN); }
}

/** a camera's outline and two lines of words */
function drawNote(g: G, w: number, h: number): void {
  g.strokeStyle = ON; g.lineWidth = h * 0.03;
  g.beginPath(); g.roundRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9, h * 0.07); g.stroke();
  const x = h * 0.17, y = h * 0.34, bw = h * 0.42, bh = h * 0.34;
  g.beginPath(); g.roundRect(x, y, bw, bh, h * 0.05); g.roundRect(x + bw * 0.3, y - h * 0.08, bw * 0.4, h * 0.12, h * 0.03); g.fill();
  g.fillStyle = OFF;
  g.beginPath(); g.arc(x + bw / 2, y + bh / 2, h * 0.115, 0, 7); g.fill();
  g.fillStyle = ON;
  g.beginPath(); g.arc(x + bw / 2, y + bh / 2, h * 0.065, 0, 7); g.fill();
  const x0 = x + bw + h * 0.08, x1 = w - h * 0.14, mid = (x0 + x1) / 2;
  g.direction = "rtl"; words(g, NOTE_TEXT.ar, mid, h * 0.36, h * 0.3, x1 - x0, h * 0.5, AR);
  g.direction = "ltr"; words(g, NOTE_TEXT.en, mid, h * 0.77, h * 0.19, x1 - x0, h * 0.22, EN);
}

/** a tile's picture: every item drawn, one a step (no texture where there's no canvas: the tests) */
export function* drawPage(items: readonly PageItem[], mobile: boolean): Generator<void, { texture: THREE.DataTexture | null; rects: [number, number, number, number][] }, unknown> {
  const lay = layoutPage(items, mobile ? PAGE.phone : PAGE.desktop);
  if (typeof document === "undefined" || !items.length) return { texture: null, rects: lay.rects };
  const data = new Uint8Array(lay.w * lay.h);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(...lay.boxes.map(b => b[2])); canvas.height = Math.max(...lay.boxes.map(b => b[3]));
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return { texture: null, rects: lay.rects };
  g.textAlign = "center"; g.textBaseline = "middle";
  for (const [i, it] of items.entries()) {
    yield;
    const [x, y, w, h] = lay.boxes[i]!;
    g.fillStyle = OFF; g.fillRect(0, 0, w, h);
    g.fillStyle = ON;
    if (it.kind === "panel") drawPanel(g, w, h, it.panel);
    else if (it.kind === "plate") drawPlate(g, w, h, it.ar, it.en);
    else drawNote(g, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    // (the picture's first row is its foot)
    for (let r = 0; r < h; r++) { const to = (lay.h - 1 - y - r) * lay.w + x; for (let c = 0; c < w; c++) data[to + c] = px[(r * w + c) * 4]!; }
  }
  const texture = new THREE.DataTexture(data, lay.w, lay.h, THREE.RedFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = mobile ? 4 : 8;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return { texture, rects: lay.rects };
}
