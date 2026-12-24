/**
 * Paints the airliners' pictures (tools/plane-liveries.html, in a browser): one for each airline, 2048
 * across for close by and 512 for far off.
 *
 *   node tools/build-plane-liveries.cjs <model.glb> public/assets/planes [airline,...]
 *
 * Needs Playwright with its Chromium.
 */
const { chromium } = require("playwright");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const [, , model, out, only] = process.argv, repo = path.resolve(__dirname, "..");
const TYPE = { ".js": "text/javascript", ".html": "text/html", ".glb": "model/gltf-binary" };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split("?")[0]), f = u === "/model.glb" ? model : path.join(repo, u);
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPE[path.extname(f)] ?? "application/octet-stream" }); r.end(d); });
}).listen(0, "127.0.0.1", async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"], ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1" } } : {}) });
  const p = await b.newPage();
  p.on("pageerror", e => console.log("ERR", e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/tools/plane-liveries.html`);
  await p.waitForFunction(() => window.paint, null, { timeout: 60000 });
  for (const id of only ? only.split(",") : await p.evaluate(() => window.airlines)) {
    for (const [size, tail] of [[2048, ""], [512, "-far"]]) {
      const url = await p.evaluate(([id, size]) => window.paint(id, size), [id, size]);
      const bytes = Buffer.from(url.split(",")[1], "base64");
      fs.writeFileSync(path.join(out, `${id}${tail}.webp`), bytes);
      console.log(id, size, `${Math.round(bytes.length / 1024)} KB`);
    }
  }
  if (process.env.LOOK) for (const id of await p.evaluate(() => window.airlines)) fs.writeFileSync(path.join(process.env.LOOK, `look-${id}.webp`), Buffer.from((await p.evaluate(id => window.look(id), id)).split(",")[1], "base64"));
  await b.close(); srv.close();
});
