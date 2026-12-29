/**
 * Paints the airliners' pictures in a browser: tools/fleet/liveries.html draws an airline's paint on each of its types, as
 * tools/fleet/shapes.mjs lays it out. Three sizes of each: whole for close by, half of it, and 1024 across for far off.
 *
 *   node tools/build-plane-liveries.cjs public/assets/planes [type-airline,...]
 *
 * With a model (the DC-10 as it came), the freighter's instead (tools/plane-liveries.html):
 *
 *   node tools/build-plane-liveries.cjs public/assets/planes <model.glb>
 *
 * Needs Playwright with its Chromium.
 */
const { chromium } = require("playwright");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const [, , out, what] = process.argv, repo = path.resolve(__dirname, ".."), model = what?.endsWith(".glb") ? what : null;
const TYPE = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".glb": "model/gltf-binary" };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split("?")[0]), f = u === "/model.glb" ? model ?? "" : path.join(repo, u);
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TYPE[path.extname(f)] ?? "application/octet-stream" }); r.end(d); });
}).listen(0, "127.0.0.1", async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"], ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1" } } : {}) });
  const p = await b.newPage(), save = (name, url) => { const bytes = Buffer.from(url.split(",")[1], "base64"); fs.writeFileSync(path.join(out, `${name}.webp`), bytes); return `${Math.round(bytes.length / 1024)}`; };
  p.on("pageerror", e => console.log("ERR", e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/tools/${model ? "plane-liveries" : "fleet/liveries"}.html`);
  await p.waitForFunction(() => window.paint, null, { timeout: 60000 });
  if (model) for (const [size, tail] of [[2048, ""], [1024, "-mid"], [1024, "-far"]]) console.log("dc10-fedex", size, save(`dc10-fedex${tail}`, await p.evaluate(size => window.paint("fedex", size), size)), "KB");
  else for (const [type, id] of await p.evaluate(() => window.jobs)) {
    if (what && !what.split(",").includes(`${type}-${id}`)) continue;
    const kb = [], W = type === "a320" ? 3072 : 4096; for (const [size, tail] of [[W, ""], [W / 2, "-mid"], [1024, "-far"]]) kb.push(save(`${type}-${id}${tail}`, (await p.evaluate(a => window.paint(...a), [type, id, size]))[0]));
    console.log(type, id, kb.join(" + "), "KB");
  }
  await b.close(); srv.close();
});
