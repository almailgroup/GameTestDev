/**
 * The small pictures of the cars in the phone (public/assets/phone/cars/<id>.webp), taken of the game's
 * own models in its own viewer (cars.html on a development server):
 *
 *     PORT=5181 node tools/build-car-pictures.mjs [id …]
 *
 * Each file is two pictures, one over the other: the car in white, cut out; and how much of each spot
 * is paint (white: all of it), so the phone can show any car in the colour it's sold in with one small
 * file a model (src/engine/phone/apps/cars/picture.ts). The colours the models come in themselves are
 * written beside them, in own.json. Playwright's needed (its path in PLAYWRIGHT, if it isn't installed here).
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)("playwright");
const OUT = "public/assets/phone/cars/", W = 400, H = 200, QUALITY = 0.72;
const models = JSON.parse(readFileSync("src/world/traffic/catalog.json", "utf8")).models, ids = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const own = existsSync(`${OUT}own.json`) ? JSON.parse(readFileSync(`${OUT}own.json`, "utf8")) : {};
const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"] });
const page = await (await b.newContext({ viewport: { width: W * 2, height: H * 2 } })).newPage();
/** the car in one of its paints, on a ground of one colour: its pixels */
async function take(id, v, grounds) {
  // (from the front and a little above, the same for all: a small car is smaller than a big one)
  await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5181}/cars.html?kind=${id}&rig=1&v=${v}&az=38&el=9&fov=20&dist=15.500&drl=0`, { waitUntil: "load", timeout: 180000 });
  await page.waitForFunction(() => window.__ready, null, { timeout: 180000 });
  return page.evaluate(([grounds, W, H]) => {
    const s = window.__scene, out = [];
    s.traverse(o => { if (o.geometry?.type === "PlaneGeometry" && o.geometry.parameters.width === 400) o.visible = false; });
    s.fog = null;
    for (const g of grounds) {
      s.background.set(g);
      window.__view("");
      const c = document.createElement("canvas"); c.width = W; c.height = H;
      const d = c.getContext("2d"); d.imageSmoothingQuality = "high"; d.drawImage(document.querySelector("canvas"), 0, 0, W, H);
      out.push(Array.from(d.getImageData(0, 0, W, H).data));
    }
    return out;
  }, [grounds, W, H]);
}
for (const m of models) {
  if (ids.length && !ids.includes(m.id)) continue;
  const t0 = Date.now(), [onWhite, onBlack] = await take(m.id, m.recolour ? 1 : 0, ["#ffffff", "#000000"]), dark = m.recolour ? (await take(m.id, 6, ["#000000"]))[0] : null, self = m.recolour ? (await take(m.id, 0, ["#000000"]))[0] : null;
  const { url, colour } = await page.evaluate(([onWhite, onBlack, dark, self, W, H, q]) => {
    const c = document.createElement("canvas"); c.width = W; c.height = H * 2;
    const g = c.getContext("2d"), pic = g.createImageData(W, H), mask = g.createImageData(W, H), sum = [0, 0, 0]; let n = 0;
    for (let i = 0; i < W * H * 4; i += 4) {
      const a = Math.max(0, Math.min(1, 1 - ((onWhite[i] - onBlack[i]) + (onWhite[i + 1] - onBlack[i + 1]) + (onWhite[i + 2] - onBlack[i + 2])) / 765));
      for (let k = 0; k < 3; k++) pic.data[i + k] = a > 0.02 ? Math.min(255, onBlack[i + k] / a) : 0;
      pic.data[i + 3] = a * 255;
      if (!dark) continue;
      // (white paint against black: where they differ, and by how much of what's there, it's paint)
      const w = onBlack[i] + onBlack[i + 1] + onBlack[i + 2], d = dark[i] + dark[i + 1] + dark[i + 2], p = w > 40 ? Math.max(0, Math.min(1, (w - d) / w / 0.72)) : 0;
      mask.data[i] = mask.data[i + 1] = mask.data[i + 2] = p * 255; mask.data[i + 3] = 255;
      if (p > 0.85 && a > 0.98 && w > 330) { n++; for (let k = 0; k < 3; k++) sum[k] += Math.min(1.1, self[i + k] / Math.max(1, onBlack[i + k])); }
    }
    g.putImageData(pic, 0, 0); g.putImageData(mask, 0, H);
    return { url: c.toDataURL("image/webp", q), colour: n > 50 ? sum.map(v => +(v / n).toFixed(3)) : null };
  }, [onWhite, onBlack, dark, self, W, H, QUALITY]);
  const bytes = Buffer.from(url.split(",")[1], "base64");
  writeFileSync(`${OUT}${m.id}.webp`, bytes);
  if (colour) own[m.id] = colour; else delete own[m.id];
  writeFileSync(`${OUT}own.json`, `${JSON.stringify(own)}\n`);
  console.log(m.id, bytes.length, colour?.join(" ") ?? "as it is", `${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
await b.close();
