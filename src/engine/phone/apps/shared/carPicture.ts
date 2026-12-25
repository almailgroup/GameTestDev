import * as THREE from "three";
import { catalogModel, paintOf } from "../../../../world/traffic/catalog";
import { art, col, icon, Pic, type Look, type Node, type View } from "../../kit/index";

/**
 * A small picture of one of the game's cars, in the paint it's in. One file a model (about 10 KB,
 * fetched when it's first wanted: tools/build-car-pictures.mjs takes them of the models themselves):
 * the car in white over the shape of its paint, coloured here once and kept.
 */
const BASE = `${import.meta.env?.BASE_URL ?? "/"}assets/phone/cars/`, W = 400, H = 200, KEEP = 26;
const made = new Map<string, Pic>();
type Own = Record<string, [number, number, number]>;
/** the colours the models come in themselves, as what's to be made of white */
let own: Promise<Own> | null = null;

/** (one at a time, with a breath between: a page of cars never holds a frame up) */
let line: Promise<unknown> = Promise.resolve();
const inLine = (run: () => Promise<void>): Promise<void> => { const p = line.then(() => new Promise(r => setTimeout(r, 0))).then(run); line = p.catch(() => {}); return p; };

async function load(pic: Pic, model: string, variant: number): Promise<void> {
  const img = new Image();
  img.src = `${BASE}${model}.webp`;
  const [colours] = await Promise.all([(own ??= fetch(`${BASE}own.json`).then(r => r.json() as Promise<Own>).catch((): Own => ({}))), img.decode()]);
  const c = document.createElement("canvas"), m = catalogModel(model);
  c.width = W; c.height = H * 2;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  if (m?.recolour) {
    const paint = paintOf(m, variant), n = paint ? parseInt(paint.slice(1), 16) : 0;
    // (they were taken in the first white of the paints)
    const k = paint ? [(n >> 16) / 0xee, ((n >> 8) & 255) / 0xed, (n & 255) / 0xe8] : colours[model] ?? [1, 1, 1];
    const d = g.getImageData(0, 0, W, H * 2), p = d.data, half = W * H * 4;
    for (let i = 0; i < half; i += 4) {
      const a = p[half + i]! / 255;
      if (a < 0.02 || !p[i + 3]) continue;
      // (dark paint shines too: a little of the brightest of the white's stays)
      const top = Math.max(0, p[i + 1]! - 200) * 0.35 * a;
      for (let q = 0; q < 3; q++) p[i + q] = Math.min(255, p[i + q]! * (1 + a * (k[q]! - 1)) + top * (1 - Math.min(1, k[q]!)));
    }
    g.putImageData(d, 0, 0);
  }
  const out = document.createElement("canvas");
  out.width = W; out.height = H;
  out.getContext("2d")!.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  pic.texture = t; pic.ratio = W / H; pic.ready = true;
}

/** `h` high, as wide as its place allows, the car in the middle; a plain outline till it's in. */
export function carPicture(view: View, model: string, variant: number, look: Look & { h: number }): Node {
  const k = `${model}|${variant}`;
  let pic = made.get(k);
  if (pic) { made.delete(k); made.set(k, pic); }
  else {
    made.set(k, (pic = new Pic()));
    if (made.size > KEEP) { const [old, p] = made.entries().next().value!; p.dispose(); made.delete(old); }
    if (typeof Image !== "undefined") { const mine = pic; void inLine(() => load(mine, model, variant)).then(() => { if (made.get(k) === mine) view.refresh(); else mine.dispose(); }, () => { made.delete(k); }); }
  }
  const p = pic;
  if (!p.ready) return col({ align: "center", spread: "center", ...look }, icon("car", "faint", Math.min(56, look.h * 0.6)));
  return art(look, (b, w, h) => { if (!p.ready) return; const tall = Math.min(h, w / 2); b.picture(p, (w - tall * 2) / 2, (h - tall) / 2, tall * 2, tall); });
}
