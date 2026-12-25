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
const list = models.filter(m => !ids.length || ids.includes(m.id));
// (one page for them all: the first car brings the light and the camera, and each takes its place. From the front and a little above, all from as far: a small car's smaller than a big one)
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5181}/cars.html?kind=${list[0].id}&rig=1&az=38&el=9&fov=11.8&dist=15.5&drl=0`, { waitUntil: "load", timeout: 300000 });
await page.waitForFunction(() => window.__ready, null, { timeout: 300000 });
for (const m of list) {
  const t0 = Date.now(), { url, colour } = await page.evaluate(async ([id, recolour, W, H, q]) => {
    const [{ loadModel, loadNear }, { vehicleKind }, { buildRig }] = await Promise.all(["modelCars", "vehicles", "vehicleRig"].map(f => import(`/src/world/traffic/${f}.ts`))), s = window.__scene;
    await loadModel(id); await loadNear(id);
    s.fog = null;
    s.traverse(o => { if (o.isMesh || o.isPoints || o.isSprite) o.visible = false; });
    /** the car in one of its paints, on a ground of one colour: its pixels */
    const take = (v, grounds) => {
      const rig = buildRig(vehicleKind(id), v), out = [];
      s.add(rig.root); rig.root.updateMatrixWorld(true);
      for (const g of grounds) {
        s.background.set(g); window.__view("");
        const c = document.createElement("canvas"); c.width = W; c.height = H;
        const d = c.getContext("2d"); d.imageSmoothingQuality = "high"; d.drawImage(document.querySelector("canvas"), 0, 0, W, H);
        out.push(d.getImageData(0, 0, W, H).data);
      }
      s.remove(rig.root);
      return out;
    };
    const [onWhite, onBlack] = take(recolour ? 1 : 0, ["#ffffff", "#000000"]), dark = recolour ? take(6, ["#000000"])[0] : null, self = recolour ? take(0, ["#000000"])[0] : null;
    const pic = new ImageData(W, H), mask = new ImageData(W, H), sum = [0, 0, 0]; let n = 0, x0 = W, x1 = 0, y1 = 0;
    for (let i = 0; i < W * H * 4; i += 4) {
      const a = Math.max(0, Math.min(1, 1 - ((onWhite[i] - onBlack[i]) + (onWhite[i + 1] - onBlack[i + 1]) + (onWhite[i + 2] - onBlack[i + 2])) / 765));
      for (let k = 0; k < 3; k++) pic.data[i + k] = a > 0.02 ? Math.min(255, onBlack[i + k] / a) : 0;
      pic.data[i + 3] = a * 255;
      if (a > 0.1) { const x = (i / 4) % W, y = Math.floor(i / 4 / W); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      if (!dark) continue;
      // (white paint against black: where they differ, and by how much of what's there, it's paint)
      const w = onBlack[i] + onBlack[i + 1] + onBlack[i + 2], d = dark[i] + dark[i + 1] + dark[i + 2], p = w > 40 ? Math.max(0, Math.min(1, (w - d) / w / 0.72)) : 0;
      mask.data[i] = mask.data[i + 1] = mask.data[i + 2] = p * 255; mask.data[i + 3] = 255;
      if (p > 0.85 && a > 0.98 && w > 330) { n++; for (let k = 0; k < 3; k++) sum[k] += Math.min(1.1, self[i + k] / Math.max(1, onBlack[i + k])); }
    }
    // (in the middle, all standing on one line)
    const c = document.createElement("canvas"), g = c.getContext("2d"), one = document.createElement("canvas"), h = one.getContext("2d"), dx = Math.round((W - x0 - x1) / 2), dy = H - 6 - y1;
    c.width = one.width = W; c.height = H * 2; one.height = H;
    h.putImageData(pic, 0, 0); g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.drawImage(one, dx, dy); g.restore();
    h.putImageData(mask, 0, 0); g.fillRect(0, H, W, H); g.save(); g.beginPath(); g.rect(0, H, W, H); g.clip(); g.drawImage(one, dx, H + dy); g.restore();
    return { url: c.toDataURL("image/webp", q), colour: n > 50 ? sum.map(v => +(v / n).toFixed(3)) : null };
  }, [m.id, m.recolour, W, H, QUALITY]);
  const bytes = Buffer.from(url.split(",")[1], "base64");
  writeFileSync(`${OUT}${m.id}.webp`, bytes);
  if (colour) own[m.id] = colour; else delete own[m.id];
  writeFileSync(`${OUT}own.json`, `${JSON.stringify(own)}\n`);
  console.log(m.id, bytes.length, colour?.join(" ") ?? "as it is", `${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
await b.close();
